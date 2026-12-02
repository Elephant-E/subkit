# R8 — 客户端格式「保真度」审查

范围：`src/render/clients.ts`（Surge / Surfboard / Quantumult X / Loon / Quantumult）、`src/render/mihomo.ts`、`src/render/singbox.ts`。
方法：逐参数对照官方文档；并用 `/tmp/m -t`（Mihomo Meta v1.19.34）与 `/tmp/sing-box-1.14.6-darwin-arm64/sing-box check` 实跑校验。
结论标记：**对** / **错** / **缺**（缺＝文档支持但代码未输出）。P0 阻断、P1 静默失真、P2 兼容性、P3 整洁。

## 摘要表

标记：`对` / `缺`（文档支持但未输出）/ `错`（输出与文档矛盾）/ `—`（该端不支持，返回 null 属正确）

| 协议 / 能力 | Surge | Surfboard | QuanX | Loon | Quantumult（遗留） |
| --- | --- | --- | --- | --- | --- |
| ss 基本 | 对 | 对 | 对 | 对 | 对 |
| ss + simple-obfs | 对（缺 `obfs-uri`） | 对（缺 `obfs-uri`） | 缺 | 错（用 `obfs=`，应为 `obfs-name=`） | 缺 |
| ss + v2ray-plugin | 错（静默降级） | 错 | 错 | 错 | 错 |
| ss 2022 方法 | 对（应白名单） | 对（应白名单） | 错（不支持仍输出） | 对 | 错 |
| vmess ws/tls/sni/alterId | 对 | 对 | 对 | 对 | 对 |
| vmess gRPC | 错（不支持，静默变 tcp） | 错 | 错（退化 `over-tls`） | 错（无 `transport`） | — |
| vless REALITY | 对 | 对 | 错（退化 `over-tls`） | 对 | — |
| vless gRPC | 对 | 对 | 错 | 错 | — |
| vless httpupgrade | 对 | 对 | 错 | 错（退化为 `transport=tcp`） | — |
| vless `flow` | 对 | 对 | 缺（QX 无此能力） | 对 | — |
| trojan sni/skip-cert-verify | 对 | 对 | 对 | 对（`tls-name` 兼容） | 对 |
| trojan + ws | 对 | 对 | — | 错（丢 ws） | — |
| hysteria2 | 对（缺 `port-hopping`） | 对（缺 `port-hopping`） | 错（不支持仍输出） | 对（缺 `server-ports`） | — |
| tuic | 对（`alpn` 未引号） | 对（`alpn` 未引号） | — | — | — |
| wireguard | 缺（无 `dns-server`、只取 1 个 peer） | 错（`dns-server` 为必填） | — | 缺（无单行形式） | — |
| anytls | 对 | 对 | — | — | — |

## 明细

### P1 1. ss 插件被静默降级成裸 ss，且 2022 方法无白名单

- **位置**：[`src/render/clients.ts:26`](/Users/xiangchengjie/DSH/subkit/src/render/clients.ts#L26)（surge）、`:132`（quanx）、`:199`（loon）；`surfboardProxy` 直接复用 `surgeProxy`
- **现状输出**（实跑）：
  ```
  ss-v2ray-tls = ss, 1.2.3.4, 8388, encrypt-method=chacha20-ietf-poly1305, password=pw
  ss-2022 = ss, 1.2.3.4, 8388, encrypt-method=2022-blake3-aes-128-gcm, password=AAAA...
  ```
  v2ray-plugin 的 `mode/tls/host/path` 全丢，节点变成一台「普通 ss」；Loon 侧 `obfs=http;obfs-host=bing.com` 同样全丢。
- **官方要求**：Surge [Shadowsocks](https://manual.nssurge.com/policies/shadowsocks.html) 仅支持 `obfs=http|tls` + `obfs-host` + `obfs-uri`，且 [overview](https://manual.nssurge.com/policies/overview.html) 明示 v2ray-plugin 一类插件**不表达**（导入会被拒）；2022 仅 `2022-blake3-aes-128-gcm` / `-256-gcm`（**无** chacha20 变体）。Surfboard 同款（`2022` 亦仅 aes-128/256）。Loon 用 `obfs-name=http|tls` + `obfs-host` + `obfs-uri`（`obfs=` 是 ShadowsocksR 的参数名）。
- **建议修复**：不支持的 plugin（`v2ray-plugin`、`shadow-tls` 等）在 surge/surfboard/quanx/loon 一律返回 `null`，交给 `supportedCount` 计入 `x-subkit-skipped`，而不是输出一台错节点；Loon 改发 `obfs-name=`；Surge/Surfboard 补 `obfs-uri`；QuanX 补 ss 的 `obfs=wss|ws`；2022 方法按上表做白名单，非白名单回落 `null`。

### P1 2. mihomo 丢 v2ray-plugin 的 `tls` 布尔，静默关掉 TLS

- **位置**：[`src/render/mihomo.ts:63`](/Users/xiangchengjie/DSH/subkit/src/render/mihomo.ts#L63) `ssPluginOpts`（只按 `=` 切分）+ `:114-124`
- **现状输出**（实跑 `/tmp/m -t` **通过**，所以不会报错）：
  ```json
  {"plugin":"v2ray-plugin","plugin-opts":{"mode":"websocket","host":"example.com","path":"/ws"}}
  ```
  `tls` 是裸 flag（`mode=websocket;tls;host=...`），`i <= 0` 时被 `continue` 丢弃；`:118` 的 `if ('tls' in opts)` 永远为假，`:120` 的 `delete opts['']` 是死代码。
- **官方要求**：mihomo `plugin-opts` 中 v2ray-plugin 用 `tls: true` 表示 wss。
- **建议修复**：`ssPluginOpts` 对无 `=` 的段置 `true`（`tls`、`mux` 都是裸 flag）；随后按插件名做字段白名单映射，避免把未知键原样塞进 `plugin-opts`。这条无法靠 `-t` 发现，建议补一条断言 `plugin-opts.tls === true` 的单测。

### P1 3. vmess gRPC 无处可去，且 Surge/Surfboard 从不输出 `encrypt-method`

- **位置**：[`src/render/clients.ts:37`](/Users/xiangchengjie/DSH/subkit/src/render/clients.ts#L37)（surge vmess 分支只认 `ws`）、`:201`（loon）
- **现状输出**（实跑）：
  ```
  vmess-grpc = vmess, a.com, 443, username=uuid-2, tls=true, sni=a.com        # surge/surfboard
  vmess-grpc = vmess,a.com,443,aes-128-gcm,"uuid-2",alterId=0,over-tls=true,sni=a.com   # loon
  vmess=a.com:443, ..., obfs=over-tls, obfs-host=a.com                        # quanx
  ```
  三端都把 gRPC 静默当成 TCP：`grpc-service-name` 消失，连接必失败但格式合法。
- **官方要求**：Surge [VMess](https://manual.nssurge.com/policies/vmess.html) 只有 TCP / WebSocket / HTTPUpgrade，overview 明确「gRPC is supported for **VLESS only**」；Surfboard VMess 同样只有 ws；Loon 示例中 vmess 的 `transport` 仅 `tcp|ws|http`。另外三端都支持 `encrypt-method=aes-128-gcm|chacha20-ietf-poly1305`（默认 `aes-128-gcm`），代码从不输出，`node.security` 被忽略。
- **建议修复**：vmess + `transport=grpc` 在 surge/surfboard/loon 返回 `null`；Surge/Surfboard 分支补 `encrypt-method=${node.security}`；Loon 补 `transport=http` 分支（现在 http 也会掉进 `transport=tcp`）。

### P2 4. QuanX vmess：`method` 硬编码、缺 `udp-relay`、`tls-verification` 位置可疑

- **位置**：[`src/render/clients.ts:134`](/Users/xiangchengjie/DSH/subkit/src/render/clients.ts#L134)
- **现状输出**：
  ```
  vmess=a.com:443, method=chacha20-poly1305, password=uuid-1, obfs=wss, obfs-uri=/ray, obfs-host=a.com, tls-verification=true, fast-open=false, tag=vmess-ws-tls
  ```
  `method` 恒为 `chacha20-poly1305`，`node.security`（可能是 `aes-128-gcm` / `none`）被忽略；`udp-relay` 从不输出（默认 `false`，等于关掉 UDP）。
- **官方要求**：[QX server_local](https://qx.atlucky.me/shi-yong-fang-fa/pei-zhi-wen-jian-xiang-jie/jie-dian/serverlocal-ben-di-jie-dian.md) 的 vmess 段落为 `method=none|aes-128-gcm|chacha20-poly1305`，`obfs=over-tls|ws|wss`，可选 `obfs-host`/`obfs-uri`/`tls13`/`fast-open`/`udp-relay`；`tls-verification` 只在 **http / trojan** 示例中出现，vmess 段没有该字段（且证书校验默认已开）。
- **建议修复**：`method` 取自 `node.security`（缺省 `none`；`obfs=ws|wss` 时才用 AEAD）；补 `udp-relay=true`；`tls-verification` 改为仅在 `tls.insecure === true` 时输出 `tls-verification=false`。

### P1 5. vless REALITY：QuanX 退化为普通 TLS；sing-box 直接拒收带 padding 的公钥

- **位置**：[`src/render/clients.ts:84`](/Users/xiangchengjie/DSH/subkit/src/render/clients.ts#L84)（surge）、`:225`（loon）、`:159`（quanx）；[`src/render/singbox.ts:153`](/Users/xiangchengjie/DSH/subkit/src/render/singbox.ts#L153)（outbound 原样透传）
- **现状输出**：
  ```
  vless-reality = vless, b.com, 443, username=uuid-3, reality-public-key=PUBKEYabc=, reality-short-id=ab12, sni=..., flow=xtls-rprx-vision   # Surge/Surfboard：对
  vless-reality = VLESS,b.com,443,"uuid-3",transport=tcp,public-key=...,short-id=ab12,sni=...,over-tls=true,flow=xtls-rprx-vision          # Loon：对
  vless=b.com:443, ..., obfs=over-tls, obfs-host=www.microsoft.com                                                                        # QuanX：错，REALITY 变普通 TLS
  ```
  sing-box 侧 `tls.reality.public_key` 未去 padding、未转 URL-safe，实测 `sing-box check` 报
  `FATAL initialize outbound[3]: decode public_key: illegal base64 data at input byte 43`。
- **官方要求**：Surge/Surfboard `reality-public-key` 允许标准或 URL-safe Base64、padding 可选，且「REALITY 不需要 `tls=true`」——代码的 `else if` 结构正确；Loon 用 `public-key` / `short-id` + `over-tls=true`，与 [ExampleNodes.list](https://raw.githubusercontent.com/Loon0x00/LoonExampleConfig/master/Nodes/ExampleNodes.list) 的 `vlessReality` 一致；QuanX 的 vless 只有 `obfs=over-tls|http|ws|wss`，**无 REALITY**。sing-box 内部按 raw URL-safe Base64 解码。
- **建议修复**：QuanX 遇 `tls.reality.enabled` 返回 `null`；sing-box 渲染前把 reality 公钥规范化成「base64url 无 padding」（与 `mihomo.ts:57` 的 `.replace(/=+$/,'')` 对齐，并补 `+`→`-`、`/`→`_`）；Surge 建议补 `client-fingerprint`（6.1.0+ 支持，REALITY 场景常需）。

### P1 6. vless gRPC / HTTPUpgrade 在 Loon、QuanX 被静默改成 TCP

- **位置**：[`src/render/clients.ts:216`](/Users/xiangchengjie/DSH/subkit/src/render/clients.ts#L216)（loon vless 的 `else` 分支）、`:159`（quanx vless）
- **现状输出**（实跑）：
  ```
  vless-httpupgrade = VLESS,b.com,443,"uuid-4",transport=tcp,over-tls=true,sni=b.com     # Loon：httpupgrade 变 tcp
  vless=b.com:443, method=none, password=uuid-4, obfs=over-tls, obfs-host=b.com, ...     # QuanX：httpupgrade 变 over-tls
  ```
  Surge/Surfboard 侧 `ws=true, ws-http-upgrade=true, ws-path=/up` 与 `grpc=true, grpc-service-name=gsvc` 均正确。
- **官方要求**：Loon 示例里 VLESS 的 `transport` 只有 `tcp|ws|http`（无 grpc、无 httpupgrade）；QuanX vless 只有 `over-tls|http|ws|wss`。二者都应「不支持」而不是「降级」。
- **建议修复**：Loon/QuanX 的 vless 分支对 `grpc`、`httpupgrade` 返回 `null`；Loon 补 `transport=http`；Surge/Surfboard 保持现状。`flow`：Surge/Loon 已正确，QuanX 无此能力，随节点一起 `null`。

### P2 7. trojan：Loon 丢 ws、Surge 丢 `ws-http-upgrade`

- **位置**：[`src/render/clients.ts:51`](/Users/xiangchengjie/DSH/subkit/src/render/clients.ts#L51)（surge）、`:255`（loon）、`:147`（quanx）
- **现状输出**（实跑）：
  ```
  trojan-ws = trojan, c.com, 443, password=tpw, sni=c.com, skip-cert-verify=true, ws=true, ws-path=/tj, ws-headers=Host:c.com   # Surge/Surfboard：对
  trojan-ws = trojan,c.com,443,"tpw",over-tls=true,tls-name=c.com                                                                 # Loon：错，ws 参数全丢
  trojan=c.com:443, password=tpw, over-tls=true, tls-host=c.com, tag=trojan-ws                                                     # QuanX：对
  ```
- **官方要求**：Surge [Trojan](https://manual.nssurge.com/policies/trojan.html) 的 `ws` / `ws-path` / `ws-headers` 以及 `ws-http-upgrade`（6.0/6.12+）均受支持，`sni`/`skip-cert-verify` 走 TLS 参数——代码这三项正确，但 `transport=httpupgrade` 的 trojan 节点不会带 `ws-http-upgrade`，会静默掉成裸 trojan。Loon 的 `trojan2` 示例为 `transport=ws,path=/,host=cdn.example.com,...`，且文档注「Trojan 目前使用 tcp 或 ws」。
- **建议修复**：Loon trojan 分支补 `transport=ws,path=,host=`；Surge trojan 补 `ws-http-upgrade=true` 分支，而 Surfboard [Trojan](https://getsurfboard.com/docs/profile-format/proxy/external-proxy/trojan/) 的参数表里**没有** `ws-http-upgrade`，其 trojan + httpupgrade 应返回 `null`；Loon 的 `tls-name` 可保留（官方注明「旧 tls-name 仍兼容」），新写建议统一 `sni=`。

### P1 8. hysteria2：QuanX 输出其不存在的协议；端口跳跃三端全缺

- **位置**：[`src/render/clients.ts:171`](/Users/xiangchengjie/DSH/subkit/src/render/clients.ts#L171)（quanx）、`:62`（surge）、`:236`（loon）；[`src/render/mihomo.ts:136`](/Users/xiangchengjie/DSH/subkit/src/render/mihomo.ts#L136)
- **现状输出**（实跑）：
  ```
  hysteria2=d:443, password=hpw, udp-relay=true, salamander-password=obfspw, tag=hy        # QuanX：错，QX 无 hysteria2 类型
  hy2 = hysteria2, d.com, 443, password=hpw, sni=d.com, skip-cert-verify=true, download-bandwidth=200, salamander-password=obfspw   # Surge：缺 port-hopping
  hy2 = Hysteria2,d.com,443,"hpw",sni=d.com,skip-cert-verify=true,salamander-password=obfspw,download-bandwidth=200,udp=true        # Loon：缺 server-ports
  ```
- **官方要求**：QX 支持的类型清单是 Shadowsocks / ShadowsocksR / HTTP(S) / Socks5 / VMess / VLESS / Trojan，**无 hysteria2**。Surge/Surfboard [Hysteria2](https://manual.nssurge.com/policies/hysteria2.html) 有 `port-hopping="1234;5000-6000"` + `port-hopping-interval`；Loon 用 `server-ports="9898,10000-10010"` + `hop-interval`。注意 Surge **没有** `up-bandwidth`（代码只发 `download-bandwidth` 是对的）。`salamander-password` 与 `download-bandwidth` 三端均正确。
- **建议修复**：QuanX 的 hysteria2 返回 `null`；surge/surfboard/loon 补端口跳跃（源字段是 `node.server_ports`）；mihomo 把 `server_ports` 映射为 `ports`（sing-box 侧字段同名，已正确透传）。

### P2 9. tuic：`tuic-v5, uuid=, password=` 正确，但 `alpn` 多值未加引号

- **位置**：[`src/render/clients.ts:106`](/Users/xiangchengjie/DSH/subkit/src/render/clients.ts#L106)
- **现状输出**：`tuic5 = tuic-v5, e.com, 443, uuid=uuid-5, password=tupw, alpn=h3, sni=e.com`（单值 `h3` 合法；若 `alpn=["h3","h2"]` 会输出 `alpn=h3,h2`，逗号在 Surge/Surfboard 里是参数分隔符，会被切成一个陌生 token）。
- **官方要求**：Surge [TUIC](https://manual.nssurge.com/policies/tuic.html) 明确 `tuic-v5` = UUID+password 的 v5，与 `tuic`（v4 token）不可互换——所以 `tuic-v5, uuid=, password=` **是对的**；Surfboard 只支持 v5 且不接受 v4，同样对。`alpn` 默认 `h3`；多值需引号（Surfboard 示例 `alpn=h3`，VLESS 页明确 `alpn="h2,http/1.1"`）。
- **建议修复**：`alpn` 单值裸写、多值加引号（`alpn="${list.join(',')}"`）；顺带补 `port-hopping` / `port-hopping-interval`（两端口径一致）。

### P1 10. wireguard：Surge 段缺 `dns-server`、只取第一个 peer；Loon 单行形式完全未实现

- **位置**：[`src/render/clients.ts:307`](/Users/xiangchengjie/DSH/subkit/src/render/clients.ts#L307)（`wgSection`）、`:118`（surge 策略行）、`:265`（loon `default: return null`）
- **现状输出**（实跑）：
  ```
  wg = wireguard, section-name=wg
  [WireGuard wg]
  private-key = PRIVKEY=
  self-ip = 10.0.0.2
  self-ip-v6 = fd00::2
  mtu = 1420
  peer = (public-key = PUBKEY=, allowed-ips = "0.0.0.0/0, ::/0", endpoint = wg.example.com:51820, preshared-key = PSK=)
  ```
  字段名、`peer = (…)` 括号、`allowed-ips` 加引号都**正确**。问题：① 无 `dns-server`；② `peers[0]` 之外全部丢弃；③ 仅 IPv6 地址时会输出 `self-ip = fd00::2` 并把同一地址重复进 `self-ip-v6`（实跑已复现）；④ IPv6 endpoint 未加 `[]`；⑤ `mtu` 未裁到 576–1420。
- **官方要求**：Surge [WireGuard](https://manual.nssurge.com/policies/wireguard.html) 指明「有 `dns-server` 才是通用代理策略，否则是 peer-to-peer，域名目标无法解析」；`self-ip` 是**裸地址不带前缀**（代码已正确剥离 `/32`）；多 peer 用多条 `peer =` 累积合法。Surfboard [WireGuard](https://getsurfboard.com/docs/profile-format/proxy/external-proxy/wireguard/) 把 `dns-server` 标为 **mandatory=true**，当前输出对其直接不合法。Loon 用单行 `wireguard,interface-ip=…,private-key="…",mtu=…,dns=…,keepalive=…,peers=[{public-key=…,allowed-ips="…",endpoint=…}]`，代码完全没有该分支（`toLoon` 对 wireguard 返回空）。
- **建议修复**：补 `dns-server`（可由模板/设置注入，缺省 `1.1.1.1`）；遍历全部 peers 生成多条 `peer =`；v4/v6 分离取值，取不到 v4 就只写 `self-ip-v6`，绝不回落到 `addrs[0]`；endpoint 在 host 含 `:` 时套上 `[...]`；mtu 做 clamp 到 576–1420；Loon 补单行渲染。

### P2 11. 节点名含引号未转义；mihomo 重名去重后组引用错位

- **位置**：[`src/render/clients.ts:6`](/Users/xiangchengjie/DSH/subkit/src/render/clients.ts#L6) `safeName` / `:343` `raw.replace(...)`；[`src/render/mihomo.ts:251`](/Users/xiangchengjie/DSH/subkit/src/render/mihomo.ts#L251)
- **现状输出**：`weird, name #1 "q"` → 名字变 `weird name 1 "q"`，`,`/`#` 被换成空格（避免破坏格式，这一点是对的），但**裸双引号原样留在行里**：`PROXY = select, …, weird name 1 "q", dup, dup 2`。重名去重实跑结果：
  ```
  mihomo names: ['dup', 'dup 2']   PROXY group: ["dup 2"]        ← 错，"dup" 成孤儿代理
  singbox tags: ['dup', 'dup 2']   PROXY group: ["dup","dup 2"]  ← 对
  clients（surge/loon/quanx/quantumult）：dup / dup 2 都进组    ← 对
  ```
- **官方要求**：Surfboard 明确「Quote node names containing `=` or commas… Inside quoted text, write `\\` for a literal backslash and `\"` for a double quote」；Surge `[Proxy]`/`[Proxy Group]` 同样以逗号分隔，名称含逗号必须加引号。
- **建议修复**：clients 侧统一走已存在但未使用的 `quoteName()`（`:7`），或至少把 `"` 从 `safeName` 的保留字符里也剔除；mihomo 侧把 `finalName` 改为按**节点下标/对象**建键（`Map<ProxyNode,string>`），不要用 `tag` 作键，否则重复 tag 会把前一个节点的引用全部改指到后一个。

### P2 12. 空分组/全不支持是安全的，但 `TRANSPORT_SUPPORT` 与实际输出是两套真相

- **位置**：[`src/render/clients.ts:348`](/Users/xiangchengjie/DSH/subkit/src/render/clients.ts#L348)（`names.length === 0` 返回 `''`）、`:412`（`TRANSPORT_SUPPORT`）、`:420`（`transportOk`）
- **现状输出**：`toSurge([]) === ''`、`toQuanX([仅 hysteria2]) === ''`；router 对空串返回 422 `unsupported nodes for <target>`，**行为正确**。mihomo/singbox 空组回退 `DIRECT`，实跑 `/tmp/m -t` = successful、`sing-box check` = 通过，**也正确**。
- **官方要求**：无对应条款（结构性边界）。真正的缺陷是 `transportOk` 只参与 `supportedCount` 计数、**不参与渲染过滤**，实测两者直接冲突：`supportedCount('loon', [vmess+grpc]) === 0`，但 `toLoon(同一个节点)` 仍然产出 `g = vmess,a,1,aes-128-gcm,"u",alterId=0` 并进了 `PROXY = select, g`；同理 `supportedCount('quanx', [hysteria2])` 返回 1（因为 `quanxProxy` 不为 null），让 `x-subkit-nodes` / `x-subkit-skipped` 头部两边都失真。
- **建议修复**：把「是否支持」收敛成单一函数（`renderer !== null && transportOk(...)`），渲染循环里也用它跳过不支持的节点；这样第 1/3/5/6/8 条的 `null` 改造会自动同时修好计数与 `x-subkit-skipped`。

## 结尾

三条：整体结构（`[Proxy]`/`[Proxy Group]`/`[Rule]`、`[server_local]`、`[WireGuard]` 段、mihomo/sing-box 组回退）是对的，官方核对里 Surge 的 `tuic-v5`、REALITY 的 `else if`、Loon 的 `public-key/short-id`、hysteria2 的 `salamander-password` 都可以直接留用。**真正的风险不是格式非法，而是「格式合法但语义变了」**——ss 的 v2ray-plugin、vmess/vless 的 gRPC 与 httpupgrade、REALITY 在 QuanX、hysteria2 在 QuanX 全部被静默降级成另一种协议，`/tmp/m -t` 和 `sing-box check` 都查不出来，只有实连才会失败。修法上一句话：**不支持就返回 `null` 让节点进 `x-subkit-skipped`，不要伪造一个能解析的错节点**，并把 `transportOk` 并入渲染判定，消灭第二套真相。
