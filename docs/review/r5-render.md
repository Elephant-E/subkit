# R5 渲染层与各客户端格式审查

范围：`src/render/{singbox,mihomo,clients,naming,yaml,version,defaults}.ts`、`src/pipeline.ts`（只读，未改任何源码）
环境：node v26.8.2；mihomo `/tmp/m -t -d /tmp -f <file>`；sing-box 1.14.6 / 1.11.15 `check -c`
样例：`tests/corpus.txt` → 20 节点（vmess/vless/trojan/hy2/anytls/tuic/ss/wg/socks/http/hysteria）；生成脚本在 `/tmp/r5r/`

## 1. sing-box 版本适配（singbox.ts / version.ts / defaults.ts）

### P1 adaptDns 只做「新→旧」单向转换，旧式 DNS 模板配 1.14/1.15 内核直接 FATAL
位置：`src/render/singbox.ts:adaptDns`（只在 `cap.dnsFormat === 'legacy'` 分支处理，无上行分支）
现象：用户自带模板（`dns.servers[].address` 写法，1.12 之前的存量格式）+ `version:1.15` 时原样透传，内核解码阶段就拒绝整份配置。这是「老模板 + 新内核」最常见的组合，失败点在生成侧而不是用户侧。
证据：
```
$ node -e '…buildSingbox(legacyTpl,{main:nodes},{version:"1.15"})'
$ sing-box-1.14.6 check -c v1-legacy-tpl-1.15.json
FATAL decode config at v1-legacy-tpl-1.15.json: dns.servers[0]: legacy DNS server formats
      are deprecated in sing-box 1.12.0 and removed in sing-box 1.14.0
```
建议修复：补 `legacy → typed` 上行（`address:"tls://1.1.1.1"` → `{type:'tls',server:'1.1.1.1'}`，`local/fakeip/dhcp` 各自映射），无法映射时抛可读错误，而不是产出坏配置。

### P1 1.11 下 fakeip 服务器字段错位，必然产出非法配置
位置：`src/render/singbox.ts:toLegacyAddress` 的 `type === 'fakeip'` 分支（把 `inet4_range/inet6_range` 塞回 server 项）
现象：legacy 服务器项只认 `tag/address/address_resolver/...`，fakeip 区间属于顶层 `dns.fakeip`。因此只要模板用了 fakeip，「指定 1.11」= 100% 校验失败。
证据：
```
$ sing-box-1.11.15 check -c b-111-typed-adapted.json
FATAL decode config at b-111-typed-adapted.json: dns.servers[0].inet4_range: json: unknown field "inet4_range"
# 正确写法（区间提到顶层）可过：
$ sing-box-1.11.15 check -c a3.json   → (无输出，通过)
```
建议修复：legacy 分支把区间写到 `dns.fakeip = {enabled:true, inet4_range, inet6_range}`，server 项只留 `{tag, address:'fakeip'}`。

### P1 空数据源会把整份配置做成不可用：分组被丢弃、`route.final` 悬空
位置：`src/render/singbox.ts` 空分组回退段（`if (resolved.length === 0) { … dropGroups.push(group) }`）+ `src/pipeline.ts:loadNodes`（抓取失败/解析为空时 `return []`）
现象：模板组没有 direct 出站时，0 节点（抓取失败、过滤全空、脏订阅）会把该组从 `outbounds` 删掉且不回填，`route.final` 仍指向它 → 1.14+ 内核 FATAL。用户看到的是「内核报错」而非「订阅为空」。mihomo 侧同一场景会回退成 `[{name:'PROXY',type:'select',proxies:['DIRECT']}]` 且 `-t` 通过（实测 `m-empty.yaml` → test is successful），两侧策略不一致。
证据：
```
$ sing-box-1.14.6 check -c v4-empty-nodirect-1.15.json
FATAL default outbound not found: PROXY
# 同配置 1.11.15 不报错（校验宽松）→ 假通过，容易漏测
```
建议修复：`resolved.length === 0` 时优先 `['DIRECT']`；模板无 direct 则自动补 `{type:'direct',tag:'DIRECT'}` 并改写 `route.final`；`pipeline` 在 `nodes.length === 0` 时抛 `EMPTY_SUBSCRIPTION`。

### P2 两处「静默语义改写」：删掉合法的 `dns.final`、detour 改名按下标错位
位置：`adaptDns` 末尾 `delete dns.final`；组装填段的 `list.forEach((node, i) => { const final = finals[i]; … renameMap.set(…) })`
现象：(1) `final` 在 1.11 legacy 格式里合法，删掉后内核按「第一个服务器」兜底，若首个是 `fakeip` 则全部 DNS 落到 fakeip——能过校验、行为全变。(2) `finals` 是 `isTypeSupported` 过滤后的数组，`list` 是原始数组，版本丢弃节点后下标错位，实测把 `detour:'TW'` 渲染成指向自己的 `detour:B`；内核不校验 detour 目标，问题留到运行时（自环）。
证据：
```
$ sing-box-1.11.15 check -c a2.json        → (无输出，通过)    # a2 的 dns 只有 servers+final，说明 final 合法
$ node … buildSingbox(typed,{version:"1.11"}) → dns 键仅剩 servers，final 已消失
# 输入 A(vless)/TW(anytls)/B(vless,detour="TW")，version=1.11：
P:selector | DIRECT:direct | A:vless | B:vless detour=B
$ sing-box-1.11.15 check -c c-111-detour.json  → 通过（错配未被拦截）
```
建议修复：不删 `final`（仅当目标 tag 转换后消失才重写）；renameMap 改为「节点对象 → 新名」或直接复用去重时得到的 `oldTag→newTag`，并在 detour 目标被过滤时清空该字段。

## 2. mihomo 渲染（mihomo.ts）

### P1 `type: https` 原样落盘，一个坏节点让整份配置 `-t` 失败
位置：`src/render/mihomo.ts:toMihomoProxy` 的 `case 'http': case 'https':`（沿用 `node.type`，只改了 `shadowsocks → ss`）
现象：解析层会把 `https://` 订阅行产出 `type:'https'`，而 mihomo 的 proxy type 枚举里没有 `https`。渲染层不是跳过该节点，而是整份 YAML 失败。
证据：
```
$ cat m-HTTPS.yaml → {"name":"HTTPS","type":"https","server":"1.1.1.10","port":443,"username":"u",…}
$ /tmp/m -t -d /tmp -f m-HTTPS.yaml
level=error msg="proxy 0: unsupport proxy type: https"
configuration file /tmp/r5r/m-HTTPS.yaml test failed
# 混在大配置里同样整份失败：level=error msg="proxy 11: unsupport proxy type: https"
```
建议修复：`case 'https'` 显式映射 `type:'http' + tls:true + servername`；并对未知 type 统一「warn 后 return null」。

### P2 模板自带 `proxies` 不参与重名去重，撞名即 `-t` 失败
位置：`src/render/mihomo.ts:buildMihomo` 的 `const seen = new Set(…groupTpl0.map(g => g.name))`（只装了分组名）
现象：`config.proxies = [...tplProxies, ...proxies]`，模板已有 `HK` 而订阅也有 `HK` 时输出两条同名 proxy，mihomo 拒绝加载。模板 proxies 目前是「既不算 `{all}` 候选、也不参与去重」的半吊子状态。
证据：
```
proxies: [ 'HK', 'HK' ]        group: [ 'HK' ]
$ /tmp/m -t -d /tmp -f m-dup.yaml
level=error msg="proxy HK is the duplicate name"      → test failed
```
建议修复：`seen` 初始化并入 `(template.proxies ?? []).map(p => p.name)`；明确模板 proxies 是否计入 `{all}`。

### P2/P3 shadowsocks 插件参数与带宽字段：类型不做转换、必填子项缺失即整份失败
位置：`ssPluginOpts()` + `case 'shadowsocks'` 的 obfs/v2ray-plugin 分支 + hysteria/hysteria2 的 `base.up = String(node.up_mbps)`
现象：(a) `if ('tls' in opts) { opts.tls = true; delete opts[''] }` 是死代码——`ssPluginOpts` 只接受 `k=v`，裸 `tls` 段被 `i<=0` 丢掉，v2ray-plugin 的 TLS 静默变明文 ws；(b) 其余键一律保留字符串，`mux=4` 变 `"4"` 而 mihomo 要求 bool，整份 `-t` 失败；(c) `plugin=obfs-local` 但 opts 为空时输出 `plugin-opts:{}`，同样整份失败；(d) `up_mbps:10` 输出 `"10"`，而 mihomo 文档形式是 `"30 Mbps"`，`-t` 不校验 → 带宽静默差 6 个数量级；(e) `if (typeof proxy.dialer === 'string' …)` 与 `detour` 改名逻辑无人产出对应字段，是死代码。
证据：
```
## V2RAY_TLS {"plugin":"v2ray-plugin","plugin-opts":{"host":"a.com","mode":"websocket","mux":"4"}}  ← 无 tls
level=error msg="proxy 0: ss 1.1.1.5:8388 initialize v2ray-plugin error: 'mux' expected type 'bool', got unconvertible type 'string'"
## SS_PLUGIN_OPTS_EMPTY {"plugin":"obfs","plugin-opts":{}}
level=error msg="proxy 0: ss 1.1.1.4:8388 obfs mode error: "
## HY2 {…,"obfs":"salamander","obfs-password":"x","up":"10","down":"100"}   → -t 通过，单位可疑
```
建议修复：`ssPluginOpts` 返回 `{flags:Set, kv}`，对 `tls/mux/fast-open` 等已知 bool 键做转换、未知键丢弃并 warn；obfs 缺 `mode` 时默认 `http` 或降级为裸 ss；带宽输出带单位 `"${up} Mbps"`；删死代码。

## 3. yaml.ts

### P2 标量判型只覆盖了「引号模式」，YAML 1.1 隐式类型漏网，往返改变类型与值
位置：`src/render/yaml.ts:NEEDS_QUOTE` 与 `scalar()` 的 `/^[\d.+-]+$/` 兜底
现象：`NEEDS_QUOTE` 只盖 `true/false/null/数字/0x`，漏掉 `.inf`/`.nan`/`0b101`/`1_000`/`yes|no|on|off|y|n`；数字走 `String(v)` 产生指数形式（`1e+21`、`1e-7`），YAML 1.1 解析器（mihomo 用 go-yaml v3，同族）把前一类当 bool/float、后一类当字符串；另外 `JSON.stringify` 不转义 U+2028/U+2029，而 YAML 1.1 视为换行，节点名里的该字符会被折叠成空格。
证据：
```
k13: .inf   k14: .nan   k15: 0b101   k16: 1_000   k31: yes   k35: Y
num: {a: 1e+21, b: 1e-7, f: 1.2345678901234568e+29}
$ python3 -c "yaml.safe_load(open('yaml-rt.yaml'))"
  k13=float inf, k14=float nan, k15=5(int), k16=1000(int), k31=True, k35=True
  num.a='1e+21'(str), num.b='1e-7'(str)                ← 数字变字符串
$ node -e "YAML.parse('a: \"x\\u2028y\"')"  → "x y"     ← 分隔符被折叠
```
建议修复：改用白名单式「安全 plain」判定（`/^[A-Za-z0-9_.\-\/]+$/`、不以 `.`/`-` 开头、不在 1.1 隐式类型表内），其余一律双引号；数字按十进制展开，并对 `|v|≥1e16` 或 `<1e-6` 强制字符串化；`JSON.stringify` 结果补 `.replace(/\u2028/g,'\\u2028')`。

## 4. 客户端格式（clients.ts）

### P1 完全没有重名处理：语料里两个 `HK` 产出两条同名策略，分组重复引用
位置：`src/render/clients.ts:build()`（`lines.push`、`names.push(safeName(...))`，无 `seen`）
现象：`singbox.ts` 有 `dedupeTags`、`mihomo.ts` 有 `seen`，只有客户端分支没有；同名策略在 Surge/Loon/QuanX 里会互相覆盖或整份拒绝，组引用也会重复。语料（含 2 个 `HK`）实测即复现，不需要构造恶意输入。
证据：
```
$ node -e "…toSurge(nodes)" > c-surge.txt
2:HK = vmess, 1.2.3.4, 443, username=1111…, ws=true, …
20:HK = http, 1.2.3.4, 8080
22:PROXY = select, HK, WS, … SK, HK               ← 组内 HK 出现两次（Loon 同）
```
建议修复：`build()` 维护 `seen`（保留集含组名 `group`），重名加 ` 2` 后缀；组引用必须使用同一份重命名结果（现在只靠 `safeName` 隐式一致，脆弱）。

### P2 传输层在三个客户端里静默降级：httpupgrade / gRPC / REALITY 被吞，QuanX 还重叠 `obfs`
位置：`surgeProxy` 的 `case 'vless'`（只判 ws/grpc，无 httpupgrade）、`loonProxy` vmess/vless（无 grpc 分支，且 `if (t?.type !== 'ws' && t?.type !== 'grpc') parts.push('transport=tcp')`）、`quanxProxy` vmess（ws 分支后又 `parts.push('obfs=over-tls', …)`）、`quanxProxy` vless（无 REALITY 参数）
现象：全是「能导入、连不上」的静默错误，用户侧表现为「节点全红但客户端不报错」。Surge 官方 VLESS 文档要求 httpupgrade 写 `ws=true, ws-http-upgrade=true`、gRPC 写 `grpc=true, grpc-service-name=`、REALITY 写 `reality-public-key/-short-id`（`<https://manual.nssurge.com/policies/vless.md>`）；QuanX 同一行两个 `obfs=` 按键取值后者胜，`ws over tls` 被改成纯 over-tls，CDN 节点必挂（同函数 vless 分支已正确写 `obfs=wss`，说明是遗漏）。
证据：
```
Loon : GRPC = VLESS,9.9.9.9,443,"3333…",transport=tcp,over-tls=true,sni=g.com    ← gRPC→tcp
Loon : TR   = trojan,2.3.4.5,8443,"pw2",over-tls=true,tls-name=t.com            ← 源为 gRPC，全丢
QuanX: vless=9.9.9.9:443, …, obfs=over-tls, obfs-host=g.com                     ← gRPC 丢失
QuanX: vless=5.6.7.8:8443, …, obfs=over-tls, obfs-host=www.apple.com            ← REALITY 丢失
QuanX: vmess=1.2.3.4:443, …, obfs=ws, obfs-uri=/ws, obfs-host=a.com, obfs=over-tls, obfs-host=a.com, tls-verification=true
Surge: UPG = vless, 1.1.1.1, 443, username=u, tls=true, sni=a.com      ← 源为 httpupgrade，落成 RAW
Loon : UPG = VLESS,1.1.1.1,443,"u",transport=tcp,over-tls=true,sni=a.com
```
建议修复：每个客户端建 `transport → 参数集` 显式映射，缺项时**返回 null 丢弃节点**而不是落成 RAW/TCP（当前 `supportedCount` 也会高估：surge/surfboard 19、quanx/loon 14、quantumult 8，均未扣除传输丢失）；QuanX 的 `obfs` 按 `wss / ws / over-tls` 三选一写入。

### P2 参数级细节：alpn 多值未加引号、socks5-tls 不分、Surfboard 全量继承 Surge
位置：`surgeProxy` `case 'tuic'` 的 `alpn=${[…].join(',')}`、`case 'socks'` 的 `kind='socks5'`、`surfboardProxy`（三行，直接 `return surgeProxy(node)`）、`wgSection()` 用原始 `node.tag` 而 `[Proxy]` 用 `safeName(tag)`
现象：(a) Surge 参数以逗号分隔，官方 TLS 页要求多值 alpn「quote the value」，`alpn=h3,h2` 会被拆成 `alpn=h3` + 无键参数；(b) `tls.enabled` 的 SOCKS5 应写 `socks5-tls`（官方类型表有独立项），当前输出 `socks5` 且不带任何 TLS 参数；(c) Surfboard 是 Surge 兼容子集，`reality-public-key`/`tuic-v5`/`anytls`/`flow=` 原样透传大概率整行报错；(d) 节点名含 `,`/`#` 时 `section-name=safeName` 与 `[WireGuard 原名]` 失配，且 `safeName` 会把 `a,b` 与 `a;b` 都压成 `a b` 造成新撞名（叠加 P1 无去重）。
证据：`KR = tuic-v5, …, alpn=h3, sni=a.com`；`WG = wireguard, section-name=WG` vs `[WireGuard WG]`；官方类型表含 `socks5-tls`（<https://manual.nssurge.com/policies/overview.html>）
建议修复：多值一律 `alpn="h3,h2"`；`socks + tls` → `socks5-tls`；Surfboard 走「协议/参数白名单」过滤；`wgSection` 统一用 `safeName`。

## 5. naming.ts

### P2 净化口径与 clients.ts 不一致，控制字符原样进配置；去重映射有损、排序不确定
位置：`src/render/naming.ts:applyNaming`（`String(node.tag ?? '').trim() || \`节点${i+1}\``、`rename.set(String(node.tag), final)`、`list.sort(… localeCompare(…,'zh-Hans-CN'))`）与 `flagOf()`
现象：(a) 只 `trim()`，不剥 `\p{Cc}`/`,;#`，`\x00` 一路进 mihomo YAML 与 Surge 行；而 `clients.ts:safeName` 会剥 `,;#\r\n`，两处规则不同 → 同一节点在「内核格式」与「客户端格式」里名字不同；(b) `rename` 是 `Map<旧名,新名>`，重名节点后者覆盖前者，`detour` 被改成指向「最后一个」；(c) 排序依赖 ICU 的 `zh-Hans-CN` 排序（本机 node 与 Workers 运行时可能不同）且同分项无 tie-break，两份订阅的编号顺序可能漂移；(d) 判定表有误判也有漏判：`Indiana/Indianapolis` 命中 `/india/i` 被标印度旗，而机场常见的 `USA-01`/`KOR-01` 因 `(?![A-Za-z])` 全漏（`HK/JP/US_2` 这类两字母独立词块判定是对的，已有旗帜节点也会被正确跳过）。
证据：
```
applyNaming([{tag:''},{tag:'   '},{tag:'\u0000'}]) → "节点1" , "节点2" , "\u0000"
applyNaming([HK, HK, {tag:'B',detour:'HK'}])       → [["HK",null],["HK 2",null],["B","HK 2"]]
['Indianapolis','Indiana','Chunky','NL-01','US_2'] → 🇮🇳 / 🇮🇳 / 无 / 🇳🇱 / 🇺🇸
['USA-01','KOR-01','HongKong']                     → 无 / 无 / 🇭🇰
```
建议修复：抽共享 `sanitizeName()`（剥 `\p{Cc}`/`,;#"`、折叠空白、限长 64）供 naming 与 clients 共用；`rename` 改成「首个胜出 + 无法唯一定位时清空 detour」；排序加 `{numeric:true}` 后追加原索引 tie-break；补 `USA/UAE/KOR/CHN/JPN` 三字母映射，地名规则加词边界。

## 其他（非阻塞，未单列条目）
`src/pipeline.ts` 的 `parseVersion(String(input.version ?? '1.15'))` 会把 `1.10`/`1.16`/`abc` 静默变成 1.15（`TABLE` 无对应键即回落），用户以为拿到目标版本兼容配置；`buildMihomo(…, version)` 内部 `void version`，mihomo 侧没有任何版本适配，接口形状却暗示支持。建议未知版本显式抛 `UNSUPPORTED_VERSION` 或回带 `versionNote`。

## 整体评价
渲染层主干（1.14/1.15 + 干净模板 + 中规中矩的节点）能过真校验器，设计没有硬伤，说明「字段搬运 + 少量版本开关」的路子是对的；但适配只做到「能编译」——DNS 只有单向降级、fakeip 在 1.11 直接非法、空数据源把配置做成 FATAL，版本矩阵显然没被当成契约测过（1.11 那一列基本没跑）。客户端侧问题更集中：`clients.ts` 是纯字符串拼接，缺「未知能力返回 null」和「重名去重」这两道最基本的闸门，而 transport/REALITY/alpn 依赖各客户端未言明的语法，错一个参数只表现为「节点连不上」，是线上最难反馈的故障。建议下一步把「能力矩阵」（协议 × 客户端 × 内核版本 × 传输方式）抽成一张数据表 + 表驱动测试，让渲染分支、`supportedCount`、空回退策略都从同一张表推导，而不是散落在七个文件的条件判断里。
