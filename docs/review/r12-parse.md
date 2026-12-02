# 解析与抓取层全面审查（r12）

审查人：r12-parse（只读 `src/`，未执行 git 写、未 npm install）
快照：`f3d5c71`（`src/parsers`、`src/fetch`、`src/transform` 自审查开始未变；`src/render`/`src/server` 由其他小组并行改动，跨层结论以当时内容为准）
环境：Node v26.8.2（type-strip 直跑 TS）、Python 3.9.6（参考实现 `~/Code/sing-box-subscribe/parsers/*.py`）
基线：`node --test tests/*.test.ts` → 70 pass / 0 fail；`node scripts/parity.ts` → 一致 20/20

范围：`src/parsers/*`（12 协议 + util/uri）、`src/fetch/{subfetch,detect}.ts`、`src/transform/from-mihomo.ts`、`tests/corpus.txt`；复现：探针脚本在 `/tmp/r12/*.mjs`（下文命令可直接重跑）

## 逐项结论

### P1 超时是「每 UA × 每次重试」计时，最坏 360s，且超时在 attempts 中无任何记录

**位置**：`src/fetch/subfetch.ts:51-52,67-118`（`timeoutMs=30000`、`retries=2`，5 个内置 UA 逐个 for 循环，`setTimeout` 每次 attempt 重建）；`src/server/subscribe.ts:167-174` 用 `Promise.all` 等待全部源。

**现象**：单源超时上限 = UA 数（4 client + 1 browser，命中缓存则 6）× retries × timeoutMs = **300–360s**；`collectNodes` 的 `Promise.all` 会等最慢源，一个挂死源即可把整次订阅拖到 5 分钟以上。更糟的是超时走 `catch { continue }`，`attempts` 不落任何记录，运维只能看到一句 `AbortError`。

**证据**（`node /tmp/r12/e_fetch.mjs`，本地挂起端点，`timeoutMs:250, retries:2`）：

```
6) 超时（timeoutMs=250, retries=2）
  ok=false fmt=unknown nodes=0 ms=3052 reqs=12 uas=6 attempts=[] err=AbortError: This operation was aborted
```

12 次请求 = 6 UA × 2 次重试，耗时 3.05s 正好是 12×250ms；`attempts=[]` 说明超时源在 `detail` 里没有任何 UA/状态可回溯。

### P1 shadow-tls 链路：mihomo 渲染把两个节点全丢，sing-box 保留悬空 detour

**位置**：`src/parsers/ss.ts:182-213`（产出 `[ss(detour=tag_shadowtls), shadowtls]`，且 `delete node.server/server_port`）；`src/render/mihomo.ts:86,110-193`（无 `shadowtls` case，且首行 `!base.server` 直接 `return null`，也不映射 detour）；`src/render/singbox.ts:174-202` 只按 renameMap 重写存在的 detour。

**现象**：一条 `ss?shadow-tls=` 链接解析出 2 个节点，但 mihomo 侧 **0 个** 被保留（ss 无 server、shadowtls 无 case）；若订阅只有 shadow-tls，接口会退化到 `422 no nodes`；混合订阅则静默少节点。sing-box 侧保留节点，但手工/上游产生的悬空 `detour` 会原样输出，内核启动解析 outbound 时会报 detour not found，一个坏节点废掉整份配置。

**证据**（`node /tmp/r12/g2.mjs`）：

```
parsed nodes = 2 [ 'shadowsocks', 'shadowtls' ]
mihomo  kept proxies = 0 []
singbox kept proxies = 2 [{"tag":"ST","type":"shadowsocks",...,"detour":"ST_shadowtls"},
                          {"tag":"ST_shadowtls","type":"shadowtls","server":"1.2.3.4",...}]
--- 悬空 detour 手工构造 ---
mihomo [{"name":"A","type":"ss","server":"1.2.3.4","port":8388,...}]      ← detour 被丢弃
singbox [{"tag":"A","type":"shadowsocks",...,"detour":"NOT_EXIST"}]      ← 悬空引用保留
```

### P2 detect 不识别纯 http/https 代理列表，订阅被判 unknown

**位置**：`src/fetch/detect.ts:14-18` 的 `SCHEMES` 含 `http2://`、`socks5://`，却**没有 `http://` / `https://`**；`http.ts`/`https.ts` 本身是注册过的协议。

**现象**：只含 http(s) 代理的订阅正文 `hasUriLine` 返回 false，`structured` 也过不了，最终 `fmt=unknown` → `fetchSubscription` 判 `ok=false` → `collectNodes` 记入 `failed`，用户看到「订阅失败」而不是节点。

**证据**（`node /tmp/r12/d_detect.mjs`）：

```
纯链接列表                fmt=uri-list    nodes=0
纯 http 代理列表          fmt=unknown     nodes=0   textLen=63
含注释行的链接列表        fmt=uri-list    nodes=0
ssr 列表（无解析器）      fmt=uri-list    nodes=0
```

`ssr://` 能被识别成 uri-list 却无解析器（`src/parsers/index.ts:18-31` 无 ssr），同样必然落入 `failed`——`SCHEMES` 与实际能力表不一致。

### P2 嵌套 base64 不解（depth 分支形同虚设）

**位置**：`src/fetch/detect.ts:112-121`；门槛 `inner.fmt === FMT_URI || inner.nodes.length > 0` 把内层 `fmt=base64`（nodes 恒 0）判为不可用。

**现象**：`base64(base64(链接))` 这种两层包装（部分机场/转发器会做）落在 `unknown`；代码里的 `depth < 2` 递归因此只能覆盖「一层 base64 包链路/Clash」两种情形。

**证据**（`node /tmp/r12/d_detect.mjs`）：

```
base64(链接)              fmt=base64   nodes=0
base64(Clash)             fmt=base64   nodes=1
base64(base64(链接)) 双层 fmt=unknown  nodes=0
base64^3 三层             fmt=unknown  nodes=0
```

### P2 8MB 上限按「字符数」而非字节，chunked 正文先全量读入再判，且每个 UA 重复下载

**位置**：`src/fetch/subfetch.ts:65,77-88`（`MAX_BODY=8*1024*1024`；`content-length` 分支 `break` 但 `attempts` 不记录；body 分支用 `text.length`）；`82-88` 之后 `break` 只跳出内层 retry，外层 UA 继续重下。

**现象**：① `text.length` 是 UTF-16 码元数，中文正文 8MB 上限实际允许约 24MB UTF-8；② 无 `content-length` 时先 `await resp.text()` 全量缓冲再判断，内存峰值先到；③ 每种 UA 都把同一个超大响应重下 5 遍。

**证据**（`node /tmp/r12/e_fetch.mjs`）：

```
7) 9MB + content-length        ok=false ms=218 reqs=5 uas=5 attempts=[] err=body too large: 9437184
8) 9MB chunked（无 content-length） ok=false ms=174 reqs=5 attempts=[{...size:9437184,fmt:"too-large"} ×5]
9) 9MB 中文（3M 字符, chunked）  ok=false ms=816 reqs=5 attempts=[{...size:3145728,fmt:"unknown"} ×5]
```

第 9 行：9MB 字节的中文只报 `size=3145728`（字符数）；第 7 行 `attempts=[]` 说明 content-length 超限同样不可回溯。

### P2 5xx/4xx 完全不重试，`retries` 只对网络异常生效

**位置**：`src/fetch/subfetch.ts:98-101`（非 200 直接 `break` 出重试循环，转而换下一个 UA）。

**现象**：`retries` 的语义是「网络异常重试次数」，对 HTTP 5xx 一次都不重试；上游抖动 500 时只能靠换 UA「碰运气」，而真正需要重试的恰恰是 5xx。`retries=2` 也不是「重试 2 次」而是「总共 2 次尝试」。

**证据**（`node /tmp/r12/e_fetch.mjs`）：

```
4) 一直 500，retries=3   ok=false reqs=6 attempts=[{ua:"probe-ua",status:500},...,{ua:"Mozilla/...",status:500}]
5) 500 两次后 200（retries=2） ok=true reqs=3   → 靠换 UA 而非重试恢复
6) 超时（retries=2） reqs=12 → 重试只作用于异常分支
```

6 个 UA 各 1 次，`retries=3` 对 500 无任何放大。

### P2 hysteria2 / anytls 缺端口时落成 `server_port: 1`，并被当作合法节点输出

**位置**：`src/parsers/hysteria2.ts:25`（`firstPort`）、`src/parsers/anytls.ts:16`（`toInt`）对 `afterAt` 取 `split(/:(?=[^:]*$)/)` 后取值，主机名 `1.2.3.4` 被抠出 `1`；`src/parsers/index.ts:33-42` 的 `isValid` 只校验 `1..65535`，`1` 通过。

**现象**：`hysteria2://pw@1.2.3.4` / `anytls://pw@1.2.3.4` 产出 `server_port:1` 的节点进入渲染；同批的 vless/trojan/ss/tuic/socks/hysteria 都正确返回 `[]`。这类节点必然连不通，还会占用 tag 与去重键。

**证据**（`node /tmp/r12/a_uri.mjs`）：

```
hysteria2://pw@1.2.3.4 => {"type":"hysteria2","server":"1.2.3.4","port":1}   ← 缺端口落成 1
anytls://pw@1.2.3.4    => {"type":"anytls","server":"1.2.3.4","port":1}
vless://u1@1.2.3.4     => []          tuic://uuid1:pw@1.2.3.4 => []
```

### P2 from-mihomo：hysteria2 的 `up/down: "30 Mbps"` 变成 NaN，带宽字段丢失

**位置**：`src/transform/from-mihomo.ts:143-144`（`Number(p.up)`）；下游 `src/render/mihomo.ts:135-136,152-153` 用 `if (node.up_mbps)` 判断，NaN 为假值直接不写。

**现象**：mihomo 官方写法就是带单位字符串（`up: "30 Mbps"`），`Number("30 Mbps")` → `NaN`；sing-box 输出里出现 `"up_mbps": null`，mihomo 输出里 `up/down` 整行消失，限速配置静默失效。

**证据**（`node /tmp/r12/f_mihomo.mjs`、`node /tmp/r12/f2_yaml.mjs`）：

```
hysteria2 up/down 带单位 => {"up_mbps":null,"down_mbps":null}   （raw = NaN）
hysteria2 up/down 纯数字 => {"up_mbps":30,"down_mbps":200}
--- sing-box --- "up_mbps": null, "down_mbps": null
--- mihomo ---  type/server/port/password/tls/servername/sni（无 up/down）
```

### P2 from-mihomo 两处映射缺口：ss 插件静默丢弃、wireguard 地址与多 peer 失真

**位置**：`src/transform/from-mihomo.ts:83-96`（只认 `obfs`/`v2ray-plugin`）、`193-197`（`map(x => x.includes('/') ? x : x + '/32')` 对所有地址追加 v4 前缀）；`src/render/mihomo.ts:194-200` 只取 `peers[0]`。

**现象**：① Clash 的 `plugin: shadow-tls` / `restls` 不匹配任何分支，`plugin`/`plugin-opts` 整体丢失，节点退化成裸 ss——能渲染但连不通，且不报警；② wireguard 的 IPv6 `ip: fd00::2` 被补成 `fd00::2/32`（应为 /128），mihomo 侧再只取第一个 peer，多 peer 配置丢 peer。

**证据**（`node /tmp/r12/f_mihomo.mjs`、`node /tmp/r12/g_render.mjs`）：

```
ss + shadow-tls 插件 => {"tag":"S3","type":"shadowsocks",...,"password":"p"}      ← 无 plugin 字段
ss + restls 插件     => {"tag":"S4","type":"shadowsocks",...,"password":"p"}      ← 无 plugin 字段
wg ipv6 only         => "address":["fd00::2/32"]                                  ← 应为 /128
sing-box endpoints   => peers: [PUB1, PUB2]（2 个，正确）
mihomo wireguard     => public-key: PUB1 / ip: 10.0.0.2/32（peer2 丢失）
```

### P3 http/https 解析器三类偏差：userinfo 全丢、query 从 netloc 取、tag 不解码

**位置**：`src/parsers/http.ts:9-10`（`parseQuery(p.netloc)` 恒为空、`b64Decode(p.netloc)` 遇 `user:pass@` 必失败）、`http.ts:17`（`tag: p.fragment` 未 `unquote`）；`src/parsers/https.ts:29-32`（仅 `@` 计数为 2 时取凭据）。

**现象**：① `http://user:pass@1.2.3.4:8080` 与 base64 凭据两种写法都返回 `[]`（合法旧式链接被静默丢弃）；② `?sni=` 永远不生效（读的是 netloc）；③ http 的 `#标签` 保留 `%F0%9F%87%AF...` 原文，而 vless/trojan/ss/hy2/anytls/tuic/wg/socks 都已 `unquote`；④ `https://user:pass@host` 丢掉 username/password。

**证据**（`node /tmp/r12/h_http.mjs`、`node /tmp/r12/a_uri.mjs`）：

```
http://user:pass@1.2.3.4:8080#PLAIN        => []
http://dXNlcjpwYXNz@1.2.3.4:8080#B64UI     => []
http://MS4yLjMuNDo4MDgw?sni=a.com#SNI      => [{"type":"http",...}]            ← 无 tls/sni
http://MS4yLjMuNDo4MDgw#%F0%9F%87%AF...    => tag 原样 "%F0%9F%87%AF%20HTTP..."
```

### P3 与 Python 参考实现对拍：语料 20/20 一致，扩展 20 条 18/20（两处均为 TS 主动改进）

**证据**（`node scripts/parity.ts`；`node /tmp/r12/c_parity.mjs`，扩展用例含 reality+multiplex padding、ws early-data、hysteria2 端口段、tuic、ss 插件/shadow-tls、wg reserved、IPv6 六协议、http/https）：

```
$ node scripts/parity.ts → 一致 20/20
$ node /tmp/r12/c_parity.mjs →
✓ #1 vless reality + flow + grpc + smux + padding=True    ← reality/padding 已被对拍覆盖
x #3 vmess httpupgrade  py: 无 transport   ts: transport{type:httpupgrade,path:/up}
x #20 ss IPv6           py: "[2001:db8::1]" ts: "2001:db8::1"
一致 18/20
```
两处差异都是 TS 单方面增强（Python 无 httpupgrade 分支、ss 未 stripBrackets），不构成回归；但 `tests/corpus.txt` 20 条**不含** httpupgrade、也不含 `padding=`（`grep -c` 均为 0），新特性只被 `tests/transform.test.ts` 的渲染用例间接覆盖，建议补进语料以防回退。

### P3 边界与容错全部通过，仅剩语义瑕疵（空凭据节点、userinfo 编码不统一）
**证据**（`node /tmp/r12/b_tol.mjs`）：

```
ss://### / ss:// / vmess:// / vless://u@:443 / tuic://a@b / http:// / ://x  => 0 nodes（无 throw）
3 好 2 坏                => 3 nodes: ss|A , vless|B , trojan|T
空串 / 空白 / 只有注释 / BOM+链接 => 0 nodes / 0 / 0 / 1 nodes
超长 tag (100KB)         => tag len=102400, 0.57ms
重复 tag                 => 2 nodes，tags=['DUP','DUP']（渲染层去重并 remap detour）
ss shadow-tls            => [ss(detour=ST_shadowtls), shadowtls]，detour 与实际 tag 一致
```

瑕疵：`trojan://@1.2.3.4:443` 产出空 password 节点（`isValid` 不校验凭据）；userinfo 解码不统一——socks 的 `dTpwQHNz` 解出 `p@ss`，而 trojan/vless/hy2/tuic/anytls 的 `p%40ss` 原样保留（上游若做百分号转义就会用错密码，属约定缺失而非硬 bug）。
## 收尾

1. **没有 P0**：12 协议 × 7 类变体、坏链接、整段 base64 夹坏行、100KB tag、空/注释输入均无抛错，`parseLine`/`parseText` 的 `try/catch` 兜底完整，70 条测试全绿，语料 20/20 对拍一致。
2. **仍有 2 个 P1 未修**：抓取超时按 UA×retry 累加（最坏 300–360s 且超时不留 attempts 记录）、shadow-tls 链路在 mihomo 渲染全丢 / sing-box 保留悬空 detour；建议先修这两条，再按 P2 顺序处理 detect 的 http(s) 与嵌套 base64、8MB 上限语义、5xx 不重试、hy2/anytls 端口 1、from-mihomo 的 NaN 与 ss 插件。
3. 其余 P2/P3 均可在不改架构的前提下小步修复；本次审查未修改 `src/`，除本文件外无写入。
