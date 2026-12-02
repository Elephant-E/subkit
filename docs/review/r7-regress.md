# r7 回归验证（最近两轮修复）

只读 `src`、逐条实测。基线：`node --test` 64/64 通过；真机内核 `sing-box 1.11.15 / 1.14.6 check`、`mihomo -t`、`wrangler deploy --dry-run`。
三态结论：**修好了** / **没修好** / **修出新问题**。

## 逐条结论
### P0 修好了 · 1. from-mihomo.toTls 隐式 TLS（trojan/hysteria2/tuic/anytls）

命令（`node /tmp/r7/t1.ts`，mihomo proxies → IR → 双内核渲染）：

```
$ node /tmp/r7/t1.ts
IR:  trojan-implicit {"enabled":true,"server_name":"trojan.example.com","insecure":true,"alpn":["h2","http/1.1"]}
     hy2/tuic/anytls-implicit 同形（server_name + insecure + alpn 三件齐全，各带自己的 sni）
sing-box: trojan/hysteria2/tuic/anytls 四个 outbound 的 tls 字段与 IR 完全一致
mihomo:  trojan → tls:true + servername + skip-cert-verify + alpn；hy2/tuic/anytls → 另带 sni
```

四个隐式 TLS 协议（trojan/hysteria2/tuic/anytls）的 sni/alpn/skip-cert-verify 全部保留，sing-box 与 mihomo 两侧都带上了；与 hysteria、vmess+vless 显式 TLS 路径一致。建议：补一条 transform 用例锁住这 4 个协议（当前 `tests/transform.test.ts` 只覆盖了 hysteria/tuic/anytls 的部分字段）。

### P0 修好了 · 2. adaptDns 双向 + 1.11 fakeip + 1.12+ default_domain_resolver（本机内核真跑）

```
$ node /tmp/r7/t2.ts
A. typed 模板 -> 1.11: servers=[{dns_local,address:local},{dns_remote,address:https://1.1.1.1,detour:DIRECT,address_resolver:dns_local},
   {fakeip,address:fakeip}] final=dns_remote fakeip:{enabled:true,inet4_range:198.18.0.0/15,inet6_range:fc00::/18}
   route.default_domain_resolver: undefined
B. legacy 模板 -> 1.15: servers=[{dns_local,type:local},{dns_remote,type:https,server:1.1.1.1,path:/dns-query,detour:DIRECT},
   {fakeip,type:fakeip,inet4_range:198.18.0.0/15}] final=dns_remote   route.default_domain_resolver: dns_local
C. 显式 resolver 保留: dns_local      D. 1.11 输出再降级（幂等）: 与 A 完全一致
$ sing-box(1.11.15) check -c a11.json -> exit=0     # 1.15 typed 模板降级
$ sing-box(1.14.6) check -c b15.json  -> exit=0     # 1.11 legacy 模板升级
$ sing-box(1.14.6) check -c a11.json  -> FATAL legacy DNS fakeip options are deprecated in 1.12.0 and removed in 1.14.0
```

双向都过真机内核：1.15 模板喂 1.11 会被改写为 `address` 形式并把 fakeip 迁到 `dns.fakeip`；1.11 模板喂 1.15 会被改写为 `type` 形式并补 `route.default_domain_resolver`（显式配置不被覆盖，重复降级幂等）。**一处遗留**：1.11 侧 `https://1.1.1.1` 未带 `/dns-query` 路径（1.11 默认补，内核通过），可接受但建议与 `toTypedServer` 的 path 处理对齐。

### P2 修出新问题 · 3. 空数据源 / 分组被过滤空 时 route.final 与 outbounds 合法性

```
$ node /tmp/r7/t3.ts
[1] 空源 outbounds: [{"t":"PROXY","o":["DIRECT"]},{"t":"AUTO","o":["DIRECT"]},{"t":"DIRECT"}]  final= PROXY
[2] 过滤空组: [{"t":"PROXY","o":["ss1"]},{"t":"ONLY_JP","o":["DIRECT"]},{"t":"DIRECT"},{"t":"ss1"}] final= ONLY_JP
[5] mihomo 空源 groups: PROXY/AUTO -> ["DIRECT"]  proxies= []
$ sing-box check e1/e2.json -> exit=0 ; mihomo -t m1.yaml -> "test is successful"
$ node /tmp/r7/t3b.ts     # 模板没有 direct 出口时
[7] 无 direct 环形风险: [{"t":"PROXY","o":["ss1","JP"]},{"t":"JP","o":["PROXY"]},{"t":"ss1"}] final= PROXY
$ sing-box check e7.json -> FATAL circular outbound dependency: PROXY -> JP -> PROXY
```

空源、filter 清空组这两种主路径都修好了（`directItem` 在时回退 `DIRECT`，两组都合法，mihomo 空源也过 `-t`）。但回退顺序是「`type: direct` 的出口 → 任意一个别的有 tag 出口」，一旦模板**没有 direct 出口**且存在组间引用（`PROXY = ['{all}','JP']`，`JP` 被 filter 清空），回退目标恰好是引用了 JP 的 PROXY → 自环，真机 `check` 报 `circular outbound dependency`。建议：回退候选排除「outbounds 列表里引用了该组」的出口，或先收窄为 tag 拼写为 `DIRECT/reject/block` 的项，最后才任取。

### P2 修好了 · 4. mihomo 模板自带 proxies 合并 / `type: https` 映射 / 模板重名去重

```
$ node /tmp/r7/t4.ts   # 模板 proxies: TEMPLATE_NODE(ss,9.9.9.9)、hk01(ss,8.8.8.8)；节点: hk01、TEMPLATE_NODE、https-node
proxies: TEMPLATE_NODE(ss,9.9.9.9) / hk01(ss,8.8.8.8)          // 模板自带保留，未被覆盖
         hk01 2(ss,1.1.1.1) / TEMPLATE_NODE 2(trojan,2.2.2.2)   // 与模板重名 -> 顺延
         https-node(type:http, 3.3.3.3:8443, username/password, tls:true, servername:h.test)
groups: PROXY = ["hk01 2","TEMPLATE_NODE 2","https-node","TEMPLATE_NODE","DIRECT"] / AUTO = 前三个
$ mihomo -d /tmp/r7/mid -t -f m4.yaml  -> "test is successful"
```

三项都成立：模板 proxies 被合并而非覆盖、重名顺延且分组引用跟随最终名、`type: https` 映射成 `type: http` + `tls: true` + `servername`（不再原样吐 `https`）。建议：`dedupeTags`/`seen` 目前只对「模板 proxies + proxy-groups 名」去重，模板 `rules`/`sub-rules` 里手写的代理名若与节点重名不会被改写（当前不构成错误，记录备查）。

### P1 修出新问题 · 5. 文本客户端重名去重 + 节点名净化后分组引用一致

```
$ node /tmp/r7/t5.ts   # 4 个节点，含 "HK #1, 高速" ×2、"JP;02\r\nX-Injected: 1"
surge: HK 1 高速 = trojan, 1.2.3.4, 443, password=pw, sni=a.test | HK 1 高速 2 = …sni=b.test
       JP 02 X-Injected: 1 = …sni=c.test | HK 1 高速 3 = vmess, …
       PROXY = select, HK 1 高速, HK 1 高速 2, JP 02 X-Injected: 1, HK 1 高速 3
quanx: … tag=HK 1 高速 / tag=HK 1 高速 2 / tag=JP 02 X-Injected: 1 … static=PROXY, 同序
（surfboard/loon/quantumult 同形，supportedCount 均 4/4）
$ node /tmp/r7/t5b.ts   # 再接两个同名 wireguard 节点 "WG #1, 主"（同一条链的下一段）
WG 1 主 = wireguard, section-name=WG 1 主 ｜ WG 1 主 2 = wireguard, section-name=WG 1 主（去重名没写进 section-name）
[WireGuard WG #1, 主]  ×2   # 段名用原始 tag（含 # 和逗号），且两条节点段名重复
```

行内名与分组引用完全一致，`,`/`;`/CRLF 注入被净化、重名自动加序号——本节主目标修好了（surge/surfboard/loon/quanx/quantumult 五份一致）。但同一条链上的 WireGuard 段没跟上：① `wgSection()` 用 `n(node.tag)` 原始名，而代理行用 `safeName()` 后的名字 → `section-name` 指向的段不存在；② 段名里的 `,`/`#` 未净化，Surge/Surfboard 会把它当分隔符。建议：`wgSection` 接受最终名参数（`build()` 里已算出 `finalName`），段头与 `section-name` 共用同一净化+去重结果。

### P1 修好了 · 6. `/raw` enabled 闸门 / 根路径伪装 / 畸形 cookie / `/api/*` 405·400

```
$ PORT=8793 ADMIN_TOKEN=t0ken node src/dev-server.ts   # 用 17:52 快照的新代码
=== /raw 闸门 ===        无 token 401 / 错 token 401 / 对 token 200(dHJvamFuOi8vcHdAMS4yLjMuNDo0NDMjSEs=) / 关闭订阅后 403（/sub 亦 403）
=== 根路径伪装 ===      off / => 404   nginx / => Welcome to nginx![200]   redirect / => 302 -> https://example.com/x
                        javascript: 目标 => bad target[502]   proxy 目标 http://127.0.0.1:8793 => bad target[502]（内网拒）
=== 畸形 cookie ===     subkit_admin=%E0%A4%A  /admin => 401（非 500）    subkit_admin=%zz  /api/settings => 401
=== /api/* 方法 ===     DELETE·POST /api/settings / GET /api/unknown / PATCH /api/configs / DELETE /api/build 全 405
                        POST /api/build 非 JSON => 400   PUT /api/sources {"sources":"x"} => 400
```

六项全部成立：`/raw` 受 `enabled` 闸门约束、根路径参与伪装（原先 `/` 直接 404）、畸形 cookie 走 `decodeURIComponent` 兜底不再 500、`/api/*` 未匹配方法统一 405 JSON 且非 JSON/非数组 body 400。响应统一带 `cache-control: no-store` + `nosniff`。建议：`/raw` 的 401/403/429 目前是纯文本，与其他 JSON 接口风格不一，可接受但不统一。

### P2 修好了（含一处语义提示）· 7. 限流位置 / 阈值 / 429

```
$ curl 循环（同一路径）：
=== A. 未授权不消耗配额 ===   100 次错 token 后正确请求 => 200        # 鉴权在限流之前 ✅
=== B. /sub 与 /<token> 共用桶 ===  60×200 后第 61 次 429；随后 /tok1?sb => 429
=== C. /raw 独立桶(30/min) ===  28×200（含前序 2 次）后 429
=== D. 429 响应 ===  HTTP/1.1 429  content-type: text/plain; cache-control: no-store, nosniff, "too many requests"
$ curl -H "X-Forwarded-For: 9.9.9.9" .../sub => 200   # 换头即换桶（9.9.9.7/8/9 三次均 200）
```

位置（鉴权后）、阈值（sub 60/min、raw 30/min）、429 文本与响应头都符合预期。两点提示：① 新版的桶键是 `ip|家族`（`clientKey(request,'sub'|'raw')`），`/sub` 与 `/<token>` 现在**共用** 60/min，同一 IP 的 mihomo 与 sing-box 客户端会互相吃配额——若无意为之建议按 pathname 细分；② `cf-connecting-ip`/`x-real-ip`/`x-forwarded-for` 全部无条件信任，直连部署时伪造头即可无限重试，建议仅在配置了受信代理时才读 XFF。

### P1 修好了 · 8. FileKV base64url 键 + 原子写 / settings 坏数据备份 / CAS 抛错 / saveConfig 404·409

```
$ node /tmp/r7/t8.ts
读回: ["v:a/b","v:a?b","v:A","v:config:abc","v:中文键","v:a b","v:a+b","v:a=b"]
list("") 原键: ["A","a b","a+b","a/b","a=b","a?b","config:abc","中文键"]   # 8 键 8 文件，无撞键
list("config:") 前缀: ["config:abc"]   覆盖后 a/b: v2 | 剩余 .tmp 文件: []（tmp+rename 原子写）
坏 settings -> 默认值: {"enabled":false,"token":""} | 备份键: ["settings:corrupt:1796118770490"]
CAS 冲突抛错: 设置写入冲突，请重试 | PUT 未知 id 抛 ConfigNotFoundError，未创建任何键
$ node /tmp/r7/t8b.ts   # 经 router
PUT 存在 id: 200 | PUT 未知 id: 404 {"message":"配置不存在"}（singbox 与 mihomo 两支都 404）
写失败(KV throw): 409 {"message":"KV write failed"}
```

四项都落地：`/`、`?`、`+`、`=`、空格、中文键互不撞键且 `list` 还原原键；写入走 `tmp+rename`；坏 settings 先备份再回落默认值；CAS 冲突重试 3 次后抛错而不是假成功；`PUT` 未知 id 不新建并分别回 404/409。提示：CAS 抛错时磁盘上其实已写入本次内容（只是版本被外部改掉），客户端重试会再写一遍——幂等无害，但"报错+已落盘"值得在注释里说明。

### P3 修好了（一处漏网）· 9. YAML 标量往返

```
$ node /tmp/r7/t9.ts   # 48 个标量作节点名（yes/Y/on/off/null/~/.inf/.nan/0b101/0x1f/1_000/1e21/1e5/08/1.0/2024-01-01/HK #1/a: b/a,b/[x]/{y}/*ref/&anchor/!tag/|pipe/>fold/ %/@/`/"q"/'s'/tab/ctl\x01/emoji//空/带空格）
往返: 47/48 一致 | 不一致: "-.inf" -> null | "yes"/"Yes"/"no"/"on"/"off"/"Y"/"N"/"true"/"false"/"null"/"~"/".inf" 均为 string
$ m -d /tmp/r7/mid -t -f scalars-mihomo.yaml -> "test is successful"
$ node /tmp/r7/t9b.ts
"-.inf" => "k: -.inf" -> parsed: number Infinity      "+.inf" => "k: +.inf" -> parsed: number Infinity
".inf"  => "k: \".inf\""  -> parsed: string ".inf"
```

`yes/Y/no/on/off/null/~/.inf/.nan/0b101/0x1f/1_000/1e21/1e5/08` 与控制字符都被加引号并按字符串往返，`mihomo -t` 通过。漏网的是带符号的无穷：`NEEDS_QUOTE` 只覆盖 `\.inf`/`\.nan`，`-.inf`/`+.inf` 原样输出后被解析成 `Infinity`（节点名变浮点，mihomo 侧名字被改写）。建议把 `-?\.inf|-?\.nan` 一并纳入，或直接对 `^[-+]?\.` 开头加引号。

### P1 修好了 · 10. Workers 打包（无 `nodejs_compat`）

```
$ XDG_CONFIG_HOME=/tmp/r7/xdg/config XDG_CACHE_HOME=/tmp/r7/xdg/cache XDG_DATA_HOME=/tmp/r7/xdg/data \
  WRANGLER_SEND_METRICS=false ~/.local/bin/wrangler deploy --dry-run --outdir /tmp/r7d
⛅️ wrangler 4.100.0 | Total Upload: 352.06 KiB / gzip: 82.79 KiB
env.SUBKIT_KV (00000000000000000000000000000000)      KV Namespace   # 唯一绑定
--dry-run: exiting now.        exit=0
$ grep -o 'node:[a-z]*' /tmp/r7d/worker.js | wc -l   => 0     # 包里无任何 node: 内建
$ grep -c 'FileKV\|readdir' /tmp/r7d/worker.js        => 0     # file-kv 未进 worker 图
```

`wrangler.toml` 当前没有 `compatibility_flags`，即**在无 `nodejs_compat` 的前提下打包成功**：352.06 KiB / gzip 82.79 KiB、单 `SUBKIT_KV` 绑定、无警告、产物里不含任何 `node:` 内建，`store/file-kv.ts` 已彻底排除在 worker 依赖图外。建议：把这条 `--dry-run` 固定进 CI 的打包 job（现在是 `npx wrangler@4` 每次联网拉包），并断言产物中 `node:` 计数为 0。

### P1 修出新问题 · 11. "修一处漏一处"：新校验是否误杀合法节点

```
$ node /tmp/r7/t11.ts   # 15 种合法形态，看是否被丢弃
hysteria2 auth 参数 OK | hysteria2 端口跳跃 OK | hysteria2 obfs-salamander OK | hysteria2 无 sni OK
anytls OK | tuic v5 OK | trojan ws OK | vless reality OK | ss 2022 OK | ss 明文含斜杠 OK
socks5 base64 OK | vmess ws tls OK | wireguard 单 peer OK | wireguard 多 peer(publicKey×2) OK
shadow-tls 链 OK  shadowsocks(ST) + shadowtls(ST_shadowtls)
$ node /tmp/r7/t11c.ts   # shadow-tls 链 + 命名前缀改名
node: shadowsocks tag="01 ST" detour="02 ST_shadowtls"   node: shadowtls tag="02 ST_shadowtls"
$ sing-box(1.11.15) check st-1.11.json -> 通过    $ sing-box(1.14.6) check st-1.15.json -> 通过
```

**没有误杀**：15 种合法节点全部保留，shadow-tls 链的 `detour` 在前缀改名后仍指向新 tag，两个内核都过。但同一条链上两处漏：
```
$ node /tmp/r7/t11d.ts   # Clash 订阅里带 wireguard（顶层 server/port）
detect fmt: clash-yaml nodes: wireguard/WG-CLASH, shadowsocks/SS-CLASH
endpoints: [{"tag":"WG-CLASH","type":"wireguard","server":"1.2.3.4","server_port":51820,"private_key":"priv","peers":[],"address":["10.0.0.2"]}]
$ sing-box(1.14.6) check wg-clash.json -> FATAL endpoints[0].server: json: unknown field "server"   # 1.11.15 同报
$ sing-box(1.14.6) check wg2.json      -> FATAL decode public key for peer 0: illegal base64（wg://…?publicKey=a&publicKey=b）
```

① **wireguard → endpoint 转换只清 `local_address` 与 peer 的 `server`/`server_port`，没清退出级 `server`/`server_port`**（`singbox.ts:266-301`）。只要订阅里有一个 mihomo/Clash 形态的 wireguard，整份 sing-box 配置被判 `unknown field "server"`，**1.11 与 1.14 都全军覆没**；`from-mihomo` 顶层 server/port 且无 `peers` 时还产出 `peers: []`（无 peer 亦非法）。② `wg://…?publicKey=a&publicKey=b` 被拼成单个 `public_key: "a,b"`，`isValid` 只校验非空 → 无效公钥进配置。

### P2 修出新问题 · 12. `MAX_NODES` 截断 vs `x-subkit-nodes` / `x-subkit-skipped`
```
$ 源里放 500 / 501 / 600（500 trojan + 100 anytls），请求三种 target：
s500 / s501 / s600mix 的 ?surge 均为: x-subkit-nodes: 500  x-subkit-skipped: 0  x-subkit-truncated: 500
         ?sb / ?sub: 只有 x-subkit-truncated: 500（无 nodes/skipped）
$ curl …?sub | base64 -d | wc -l => 599（即 600 条链接，正文没截断）
$ POST /api/build 600 节点 => ok:true nodeCount:500  keys: ok,core,version,nodeCount,byType,preview,failedSources,output
```

三处语义错位：① **恰好 500 个也报 `truncated: 500`**（一个都没丢，纯误报）；② 被截断掉的节点不计入 `x-subkit-skipped`（s501 少 1、s600mix 少 100，都显示 `skipped: 0`），`skipped` 现义退化为"截断后集合里渲染不了的数量"；③ `?sub`（base64）正文用未截断的 `links`，会出现"头说截断到 500、正文 600 条"；`/api/build` 完全不回截断信号。建议：`truncated` 只在 `>MAX_NODES` 时出现且值给"丢弃条数"，并把截断量并入 `x-subkit-skipped`（或新增 `x-subkit-dropped`），base64 与 `/api/build` 同步。

## 整体评价
12 条里 8 条判定**修好了**（1/2/4/6/7/8/9/10），0 条"没修好"，4 条**修出新问题**（3/5/11/12），说明最近两轮的主路径修复是实的、且都能被真机内核（sing-box 1.11.15 / 1.14.6、mihomo `-t`、`wrangler --dry-run`）验证通过。问题集中在"边界分支没跟着主干一起改"：WireGuard 这一条链上，段名净化（5）、endpoint 字段清理与 peer 兜底（11）都落后于主干的改名/校验逻辑，而这一类缺陷一旦命中就是整份配置被内核拒绝（不是少一个节点）。建议下一轮只做三件事：wireguard 全链路对齐、回退目标排除引用环、截断/跳过语义一次性定清，然后把这 12 条固化成 `tests/` 里的回归用例（目前只有一部分被用例覆盖）。

## 仍然没修好的项
严格意义上 12 条无"没修好"，但下列缺陷仍在，需下一轮处理：

1. **P1** Clash/mihomo 形态 wireguard → sing-box endpoint 残留 `server`/`server_port`，无 `peers` 时还产出空 peer 列表；1.11/1.14 均 `unknown field "server"`，整份配置作废（第 11 条）；**P1** 文本客户端 WireGuard 段名用原始 tag（含 `,`/`#`、不去重），与 `section-name` 不一致（第 5 条）。
2. **P2** 模板无 `direct` 出口时，被清空组的回退目标可能反过来引用该组 → `circular outbound dependency`（第 3 条）；**P2** `MAX_NODES` 截断语义错位：恰好 500 误报 `truncated`、截断量不进 `skipped`、base64 正文不截断、`/api/build` 无信号（第 12 条）。
3. **P2** 新增 `validateYamlConfig` 要求 `proxies` 或 `proxy-groups`，把 `mixed-port + rules` 这类 mihomo 自己 `-t` 通过的纯 DIRECT 模板判 400（第 11 条附带）；**P2** 限流桶按 `ip|家族` 合并 `/sub` 与 `/<token>`，且无条件信任 `cf-connecting-ip`/`x-real-ip`/`x-forwarded-for`（第 7 条）。
4. **P3** `-.inf`/`+.inf` 未加引号，往返成 `Infinity`（第 9 条）；**P3** `+publicKey` 多值被拼成单个非法公钥（第 11 条）。
5. **可达性提示**：`adaptDns` 已能双向改写，但 `/sub` 未绑定模板时版本恒为 `1.15`，1.11 客户端拿到 typed DNS 仍被拒（`dns.servers[0].type: unknown field "type"`）；建议订阅端点加 `?ver=` 或按 UA 推断。

## 验证快照
验证过程中 `src/server/router.ts`、`src/store/configs.ts` 于 17:48 被并发修改（限流桶改为 `clientKey(request,'sub'|'raw')`、新增 `textError`/`resetRateLimit`/`validateYamlConfig`），此后 `src/server/ui.ts` 也被改（纯 UI，不影响第 1~12 条结论）。第 6~12 条实测基于 17:52 快照：`router.ts 7688d9d2…`、`configs.ts 6776eda2…`、`pipeline.ts 5c2caa85…`、`render/singbox.ts 6a517ff5…`、`render/clients.ts 5966c3da…`、`store/file-kv.ts 33bc2cb4…`（完整 md5 见 `/tmp/r7/snap/md5-1752.txt`）。测试脚本与产物在 `/tmp/r7/`，服务已停。
