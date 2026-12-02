# R12 渲染层审查（sing-box / mihomo / 5 种文本客户端）

- 范围：只读 `src/render/{singbox,mihomo,clients,naming,yaml,version,defaults}.ts`、`src/pipeline.ts`、`src/server/subscribe.ts`；未改动任何源码，无 git 写、无 npm install。
- 内核：预置 1.11.15、1.14.6；现场下载 1.12.16、1.13.10、1.15.0-alpha.16（darwin/arm64，各自 `sing-box version` 自证）；mihomo `Meta v1.19.34`。
- 复现脚本：`/tmp/r12/t1..t14.ts`（node v26 直跑 `.ts`），产物 `/tmp/r12/gen*`、`/tmp/r12/mh`、`/tmp/r12/ext`。
- 校验方式：`sing-box check -c`（5 个版本各用同版本二进制）+ `sing-box run`（运行时依赖检查）+ `/tmp/m -d /tmp/r12/mh-home -t -f`（mihomo `-t`）。

## 版本能力矩阵（同一份 20 节点语料，默认模板）

```
node /tmp/r12/t1.ts
1.11 servers0= {"tag":"dns_local","address":"local"}  endpoints=1  types=…,vmess,vless,trojan,hysteria2,tuic,ss,socks,http,hysteria
1.15 servers0= {"type":"local","tag":"dns_local"}     ddr="dns_local"  endpoints=1  types=…,anytls,…
$ for v in 1.11 1.12 1.13 1.14 1.15; do sing-box-$v check -c gen/v$v.json; echo $?; done
0 0 0 0 0
```

结论：**默认路径 5 个版本全部 `check` 通过**；DNS 形态（legacy/typed）、`route.default_domain_resolver`、wireguard → `endpoints` 的迁移在 1.11–1.15 均正确；1.11 正确裁掉 `anytls`（17 个节点 outbound + 1 endpoint；1.15 是 19 + 1）。另做 6 类模板变体 × 5 版本 = 30 份（typed/legacy/fakeip 前置/dhcp/带端口/无 DNS），**20 通过 10 失败**：5 份 fakeip 排首（模板自身缺默认解析器，代码未拦，见 P3）、1 份 dhcp、4 份带端口（条目 3/4）。

## 其余逐项实测（通过项，仅列结论）

- mihomo 模板合并/重名去重：模板自带 `proxies` 保留并参与去重，组引用同步（`mh/03`：`HK`→`HK 2`/`HK 3`），`-t` rc=0；`proxies: []`（全部节点不支持）`-t` 也 rc=0，不再是 P0。
- ss 插件：`obfs-local`→`plugin: obfs {mode,host}`；`v2ray-plugin` 裸标志 `tls`→`true`、`mux=4`→`true`，`-t` rc=0。
- hysteria2：`ports`/`obfs-password`/`up`/`down` 均落盘（只取首段见 P3）；wireguard：`private-key/public-key/pre-shared-key/reserved/ip/ipv6/mtu` 齐全，`-t` rc=0。
- `https`→`type: http + tls: true`、`http` 不加 tls，`-t` rc=0；`socks`→`socks5`、`tuic`/`anytls` 透传 `sni` 均 rc=0。
- 文本客户端：`supportedCount` 与真实行数逐条相等（surge 18 / surfboard 17 / loon 13 / quanx 10 / quantumult 7）；传输门控生效——`surge` 保留 vless+grpc、丢弃 trojan+grpc，`surfboard` 两者都丢（保留 httpupgrade），`quanx/loon` 只留 ws。
- 极端输入：600 节点 5 ms / 113 KB，5 个内核 `check` 全过 + mihomo `-t` 过；只有 wireguard（节点只出现在 `endpoints`，组里引用 endpoint tag 合法）；只有 IPv6（`server: "2001:db8::1"` 正确加引号）；全部协议不支持 → 文本格式空串（上层 422）、mihomo `proxies: []`。

### P0 mihomo：节点名等于 `DIRECT` / `REJECT` 时整份配置被拒，用户一条节点都拿不到

```bash
node /tmp/r12/t8b.ts   # 4 个节点，tag 直接叫 PROXY / DIRECT / REJECT / AUTO
mh names: ["PROXY 2","DIRECT","REJECT","AUTO 2"]
/tmp/m -d /tmp/r12/mh-home -t -f /tmp/r12/mh/10-reserved-names.yaml; echo $?
1
level=error msg="proxy DIRECT is the duplicate name"   configuration file … test failed
```
生成器只把「分组名 + 模板 proxies 名」塞进 `seen`（mihomo.ts:234），没有把 mihomo 内置策略 `DIRECT/REJECT/REJECT-DROP/PASS` 计入，`PROXY`/`AUTO` 被改成 `PROXY 2`/`AUTO 2` 而 `DIRECT`/`REJECT` 原样落盘，与内置同名 → 内核拒绝加载整份配置。建议：`seen` 预置 `['DIRECT','REJECT','REJECT-DROP','PASS','GLOBAL','COMPATIBLE']`，并复用 `finalName` 同步 `proxy-groups` 引用（现有映射已覆盖这条路径）。

### P1 sing-box：分组被裁空且模板无 `direct` 时，fallback 指向「第一个别的 outbound」，与引用它的 selector 互指成环 → 启动即崩

```bash
node /tmp/r12/t14.ts    # 模板 outbounds=[urltest AUTO ['{all}'], selector PROXY ['AUTO']]，节点全是 anytls，目标 1.11
1.11 [["AUTO",["PROXY"]],["PROXY",["AUTO"]]] final= PROXY      # AUTO 被裁空 → fallback=PROXY → 环
$ sing-box-1.11.15 check -c gen3/V_cycle-1.11.json; echo $?     # check 不查环
0
$ sing-box-1.11.15 run -c gen3/cycle-manual.json               # 等价手写配置，运行时才炸
FATAL[0000] start service: circular outbound dependency: A -> B -> A     # 1.14 同样：create service: circular …
```
`singbox.ts:243-250` 的 `templateOutbounds.find((o) => o !== group && o.tag)` 只避开自己，没避开「引用了自己」的兄弟组；`check` 在 1.11 不校验环、1.15 才校验，所以线上表现为「装了不启动」。触发面比想象大：目标版本裁掉某协议（如 1.11 的 anytls）、或模板 `filter` 把某组清空。建议：fallback 只认 `type: direct` 的出口；没有就按「引用闭包」判定——若候选组（或它引用的组）引用了当前组，则连同下游一起丢弃并同步 `route.final`/`route.rules[].outbound`。

### P1 sing-box 1.12+：legacy DNS 的 `quic:///tcp:///tls://host:port` 迁移时不拆端口，1.12 报 `invalid server address`，1.13–1.15 报 `missing domain resolver`

```bash
node /tmp/r12/t2.ts    # 模板 servers: h3://1.1.1.1/dns-query, quic://1.1.1.1:853, tcp://1.1.1.1:53, local
1.15 servers[1]= {"tag":"dns_quic","type":"quic","server":"1.1.1.1:853"}
$ sing-box-1.12.16 check -c gen2/E_legacy_mixed-1.12.json
FATAL initialize DNS server[1]: invalid server address: [1.1.1.1:853]:853     # 又补了一次默认端口
$ sing-box-1.14.6 check -c gen2/E_legacy_mixed-1.14.json
FATAL initialize DNS server[1]: missing domain resolver for domain server address
```
`toTypedServer`（singbox.ts:94-100）把 `host:port` 整串塞进 `server`，typed 形态要求 `server` 与 `server_port` 分离。带端口的旧模板（`tls://1.1.1.1:853`、`tcp://8.8.8.8:53` 都很常见）升级内核后整份配置废。建议：用 `new URL(address)` 或按「最后一个 `:` 且不是 IPv6 括号」拆 `server_port`，并补单元用例。

### P1 sing-box 1.11：typed `dhcp` DNS 被静默丢弃，`dns.final` 仍指向它 → `default dns server not found`

```bash
node /tmp/r12/t2.ts    # 模板 servers: {type:dhcp,interface:en0}, {type:local}；final: dns_dhcp
1.11 dns= {"servers":[{"tag":"dns_local","address":"local"}],"final":"dns_dhcp"}   # dhcp 消失，final 悬空
$ sing-box-1.11.15 check -c gen2/D_dhcp-1.11.json
FATAL initialize router: default dns server not found: dns_dhcp
```
`toLegacyAddress`（singbox.ts:56-76）只认有 `server` 字段的类型，`dhcp`（靠 `interface`）返回 null 后被 `continue`，但 `dns.final` 未跟着修。建议：legacy 侧补 `dhcp://<interface>` 映射；任何 server 被丢弃时统一做一次「final/address_resolver 悬空引用修复」。

### P1 占位符：只实现 `{all}`，未知占位符（含 `{tags}`）静默丢弃 → 组里只剩 `DIRECT`，节点全丢而流量直连

```bash
node /tmp/r12/t3.ts    # 模板 selector PROXY ['{tags}','DIRECT']、urltest AUTO ['{foo}']
R_placeholder_unknown 1.15 {"final":"PROXY","outs":[["PROXY",["DIRECT"]],["AUTO",["DIRECT"]],…]}
$ sing-box-1.15 check -c gen3/R_placeholder_unknown-1.15.json; echo $?   # 语法合法，但没有任何代理节点
0
$ grep -rn "tags" src/render/ | wc -l
0
```
`singbox.ts:215` 只把 `all` 与「字面组键」当已知，其余 `continue` 静默跳过（mihomo.ts:260 同构）。后果不是报错而是「配置有效但全部直连」——对用户是隐私事故，且 5 个文本客户端格式没有占位符概念，行为无法对齐。建议：`{tags}` 明确实现为「所有组键」；未知占位符改为抛错或写 `log.warn` + `x-subkit-warn` 头，至少让组内只剩 `DIRECT` 这件事可被观测。

### P2 文本客户端（QuanX）：重名去重按「字符串首处替换」改名，名字若与行内更早字段同名就改错字段，`tag=` 反而没改

```bash
node /tmp/r12/t5.ts    # 两个节点 tag 都叫 ws（vmess+ws）
[server_local]
vmess=1.1.1.1:443, …, obfs=wss, obfs-uri=/ws, …, tag=ws
vmess=2.2.2.2:443, …, obfs=ws 2, obfs-uri=/ws, …, tag=ws     # 传输层被改名，tag 没改
[policy]
static=PROXY, ws, ws 2                                        # 引用了不存在的 ws 2
```
`clients.ts:386` 用 `raw.replace(baseName, finalName)` 做整行替换：Surge/Loon/Quantumult 的名字在行首所以碰巧正确，QuanX 的 `[server_local]` 行名字在末尾 `tag=`，首次命中落在 `obfs=ws`。触发需两个条件同时成立：①两个 tag 清洗（`safeName` 去掉 `,;#`、合并空白）后同形——`applyNaming` 只按原 tag 去重，拦不住（实测 `Node #1`/`Node 1` 原样通过）；②名字是行内更早字段的子串（`ws`/`tls`/密码/`obfs-uri` 路径）。概率不高但一旦命中就是「策略指向不存在的节点 + 非法传输值」。建议：把名字作为结构化参数传给渲染函数（如 `fn(node, finalName)`），禁止事后 replace；顺带删掉未使用的 `quoteName`。

### P2 Surge / Surfboard：重名 WireGuard 节点的 `section-name` 不跟着改，两个节点共用第一段密钥与 IP

```bash
node /tmp/r12/t5.ts    # 两个 tag 都叫 WG 的 wireguard 节点
[Proxy]
WG = wireguard, section-name=WG
WG 2 = wireguard, section-name=WG        # ← 应为 WG 2
[WireGuard WG 2]
private-key = priv2 …                    # 未被任何策略引用的孤儿段
```
同上是 `replace` 只替换首处（行首名字）导致，WireGuard 节点的名字恰好总在行首，所以只有「清洗后同形」一个条件即可触发（同 P2 上一条的 ①）。后果比 QuanX 更隐蔽：连接「WG 2」时实际用第一台的私钥/self-ip/endpoint，等于节点错位。建议同上（结构化名字），并在 `wgSection` 与策略行使用同一个 `finalName`。

### P2 mihomo：REALITY `public-key` 只去 padding、不做 base64→base64url 归一，std base64 订阅整份 `-t` 失败

```bash
# mihomo 只接受 urlsafe 无 padding（43 字符）
$ /tmp/m -t -f mh/reality-url.yaml;    echo $?   # public-key: mFsIue_A5Ush… → 0
$ /tmp/m -t -f mh/reality-std.yaml;    echo $?   # public-key: mFsIue/A5Ush…= → 1  invalid REALITY public key
$ /tmp/m -t -f mh/08-transport.yaml;   echo $?   # 由 toMihomoProxy 渲染，std key → 1
1  level=error msg="proxy 4: invalid REALITY public key"
```
`mihomo.ts:58` 的 `.replace(/=+$/,'')` 对 urlsafe key 正确，但 `+`/`/` 未换 `-`/`_`；一个坏节点就让 mihomo 拒绝整份配置（不是丢单节点）。建议：`replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')`，并对 43 字符做长度校验，不合法就丢节点而不是污染全量。

### P2 YAML：`NEEDS_QUOTE` 漏了 YAML 1.2 的 `0o` 八进制，`0o17` 与 `15` 归一成同名 → mihomo `duplicate name`

```bash
node /tmp/r12/t13.ts   # 两个节点 tag 分别叫 0o17 和 15
  - name: 0o17        # 未加引号 → 被解析成整数 15
  - name: "15"
parsed names: [15,"15"]
$ /tmp/m -t -f mh/13-octal.yaml; echo $?
1  level=error msg="proxy 15 is the duplicate name"
```
`yaml.ts:4` 的 `NEEDS_QUOTE` 已覆盖 `0b`/`0x`/`1e21`/`-.inf`/`yes/no/on/off`，独缺 `0o[0-7]+`。其余 28 组极端标量（控制字符、`#`、`: `、`@`、`%`、首尾空格、emoji、空串、换行、`1_000`、`0123`、`2024-01-01`）经 `yaml` 解析 + mihomo `-t` 全部原值往返，YAML 主体是可靠的。建议：`NEEDS_QUOTE` 补 `0o[0-7]+`，并加一条「同名归一」回归用例。

### P2 `x-subkit-skipped` 对 sing-box / mihomo 恒为 0，与真实输出不一致

```bash
node /tmp/r12/t15b.ts  # 同一份语料，只换目标版本
1.11 x-nodes= 18 x-skipped= 0 nodeOutbounds= 16 +endpoints= 1 anytls= 0   # 实际只落地 17 个节点
1.15 x-nodes= 18 x-skipped= 0 nodeOutbounds= 17 +endpoints= 1 anytls= 1
```
`subscribe.ts:363-364` 用 `out.nodes.length` 算，而 `pipeline.ts:50/56` 回传的是**输入**节点（未经版本裁剪/协议裁剪）。5 种文本格式反而正确（实测 `supportedCount` 与 `[Proxy]`/`[server_local]` 行数逐条相等：18/13/17/10/7）。建议：`build*` 返回实际落地数（sing-box 数 outbound+endpoint，mihomo 数 proxies），header 用它算 skipped。

### P3 其余（不影响可用性）
- `ddr` 盲取 `servers[0].tag`（singbox.ts:268-271）：模板若把 `fakeip` 排第一，`default_domain_resolver` 就指向 fakeip；`check` 不报，但内核语义上 fakeip 不能当解析器（与「fakeip 作默认解析器」被内核拒绝是同一类约束）。建议跳过 `fakeip`/`local` 选第一个真实解析器。
- Loon 也套用 Surge 的 `[WireGuard tag]` 段（clients.ts:435-444 的兜底分支同时服务 surge 与 loon）；Loon 无此段语法，属多余段落，建议只在 `surge|surfboard` 输出。
- 名字以 `[` 开头（如 `[SG] 01 | 2x`）会原样落到行首，`[Proxy]`/`[server_local]` 解析器会当成段头；`safeName` 未处理首字符。
- mihomo hysteria2 `server_ports` 只取 `ports[0]`，`['1000-2000','3000']` 丢第二段；`up/down` 写成字符串 `"50"`，单位语义待确认（`-t` 通过）。
- `buildMihomo(…, version)` 是 `void version`：mihomo 侧无版本门控（EOL 内核会收到 `anytls` 等新协议）。
- 命名（实测通过）：`applyNaming` 的 emoji / 前缀 / 中文映射 / 大写国别码与分组引用始终一致（`node /tmp/r12/t8.ts`：`05 🇭🇰 HK-01`、`03 🇯🇵 日本 东京`、已带旗帜的不重复加、`my node` 不误判）；唯一瑕疵是 `sort+prefix` 的序号取自**原始 tag** 排序，与最终展示顺序无关（纯观感）。
- 分组被清空时的引用完整性：`route.final` 会回退到 `direct`（无 direct 时删除 key，1.11/1.15 均 `check` 通过）；`route.rules[].outbound` 与 `selector.default` 不会被修，但因为「≥2 个出口时组永远会 fallback 而不是被删」，实际不会悬空——代价是语义被悄悄改成 DIRECT/兄弟组（见 P1 占位符与成环两条）。

## 结论

1. 版本能力、wireguard endpoints、`route.default_domain_resolver` 的**正常路径**已经跨 5 个真内核验证通过（30 份矩阵配置里 20 份通过，失败的 10 份全部落在下面 3 条里），渲染层主体不再是「装上就报错」的状态。
2. 但**边界路径仍会整份废配置**：mihomo 保留名（`DIRECT`/`REJECT`）与 REALITY key 编码、sing-box 空组 fallback 成环、legacy DNS 带端口与 `dhcp` 迁移——这四类都由单个节点/单个模板字段触发，且内核是「拒绝整份」而不是「丢一个节点」。
3. **结论：仍有 1 条 P0（mihomo 保留名撞名）与 4 条 P1（空组成环、DNS 端口拆分、dhcp 悬空、占位符静默），P2 5 条（REALITY key 编码、YAML `0o`、`x-subkit-skipped`、QuanX/Surge 改名错位两条）、P3 5 条**；建议 P0 与 4 条 P1 下一轮必修（内核是整份拒绝，不是丢单节点），其余排入 P2 批次。

