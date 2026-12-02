# R5 审查报告：解析层 + 抓取层 + Clash 转换

> 审查员：r5-parse ｜ 只读审查（未改 src、未跑 git 写、未装依赖）｜ 范围：`src/parsers/*.ts`、`src/fetch/{subfetch,detect}.ts`、`src/transform/from-mihomo.ts`、`tests/corpus.txt`
> 分级：P0 = 成规模错连/丢节点（阻断）；P1 = 明确逻辑缺陷；P2 = 边界与健壮性；P3 = 可维护性
> 环境：Node v26.8.2（原生 TS 执行）；探针脚本置于 `/tmp/r5/*.mjs`，仓库内文件零改动。

### P0-1 `from-mihomo` 对「隐式 TLS」协议整体丢 TLS 参数（SNI/alpn/skip-cert-verify/指纹）
位置：`src/transform/from-mihomo.ts:6`（`if (!p.tls) return undefined`）、调用点 `:112 :126 :131 :141 :149`
现象：clash 里 `trojan/hysteria/hysteria2/tuic/anytls` 的 TLS 是**协议隐含**的，通常无 `tls:` 字段；`toTls` 以 `p.tls` 为开关，故 `sni/servername`、`alpn`、`skip-cert-verify`、`client-fingerprint`、`reality-opts` 全不读，`?? { enabled: true }` 只补了空开关。渲染层只透传 `tls.server_name`（`src/render/mihomo.ts:140,154,163`），无「从 ws Host 反推 SNI」兜底 → 错误一路进最终配置。
证据：
```
$ node /tmp/r5/p10.mjs      # 输入 clash: trojan{sni:cdn.example.com,alpn:[h2,http/1.1],skip-cert-verify:true,client-fingerprint:chrome} + tuic{sni,alpn:[h3]}
转换后: {"tag":"HK-trojan",...,"tls":{"enabled":true}} / {"tag":"HK-tuic",...,"tls":{"enabled":true}}
渲染后 proxies: {"name":"HK-trojan",...,"tls":true} / {"name":"HK-tuic",...,"tls":true}
URI 路径对照:   {"name":"HK-trojan",...,"tls":true,"servername":"cdn.example.com","skip-cert-verify":true,"alpn":["h2","http/1.1"],"client-fingerprint":"chrome"}
```
影响：CDN 节点无 SNI → 握手对 IP 取证书 → 证书不匹配/RST；tuic 丢 `alpn:['h3']` 直接连不上。**同一批节点走 clash 源与走 URI 源结果不一致**，是解析/转换链唯一成规模的错连缺陷。
建议：`toTls(p, implicit)` 对上述五类协议忽略 `p.tls` 开关直接解析 sni/alpn/skip-cert-verify/fp；补「clash → 节点 → 两内核渲染」的 SNI 往返断言。

### P1-2 缺 userinfo 的 `anytls://` / `hysteria2://` 把「端口号」当密码
位置：`src/parsers/anytls.ts:16`、`src/parsers/hysteria2.ts:25`
现象：密码取 `netloc.split('@')[0]` 最后一段；无 `@` 时该段就是 `host:port`，取到的是**端口号**，`password:"443"` 被当合法凭据写入配置并通过出口校验。`hysteria2` 还会被 `asString(q.auth)` 抢先，供应商改用 `?auth=` 时密码位仍是端口。
证据：
```
$ node /tmp/r5/p7.mjs
anytls://1.2.3.4:443?sni=a.com#A        → {"password":"443","tls":{...,"server_name":"a.com"}}
hysteria2://1.2.3.4:443?sni=a.com#H2NP  → {"password":"443",...}
```
影响：「链接缺密码」被伪造成「密码是 443」，节点看着可用、实际认证失败，排查完全被误导。
建议：无 `@` 时 `password` 置空并由 `isValid` 拒收（缺凭据的节点不该进配置）；有 `@` 才从 userinfo 取末段。

### P1-3 双层 base64 订阅静默变成 0 节点（`detect` 只解一层就宣布成功）
位置：`src/fetch/detect.ts:112-120`（`text: decoded` 用的是本层结果）、`src/pipeline.ts:37-38`
现象：递归两次时内层返回 `{fmt:'base64',text:'trojan://...'}`，外层却用自己的 `decoded`（**仍是 base64**）覆盖 `text`，`fmt` 仍是 `base64`（在 `USABLE` 内）→ `fetchSubscription` 返回 `ok:true` 不再换 UA；`pipeline` 对这段 base64 跑 `parseText` → 0 节点。
证据：
```
$ node /tmp/r5/p4.mjs
# 嵌套 1 层 base64: fmt=base64 text.nodes=0 pipeline.nodes=1
# 嵌套 2 层 base64: fmt=base64 text.nodes=0 pipeline.nodes=0
# 嵌套 3 层 base64: fmt=unknown  text.nodes=0 pipeline.nodes=0
```
影响：`depth<2` 声称支持两层，实际只有一层落地；套壳面板的订阅返回空配置且 `ok:true`，`fmt` 显示 base64 更像成功。`text` 与 `fmt` 语义错位也会污染调试接口。
建议：递归结果若为 `base64` 就继续透传 `inner.text`，让 `text` 恒为可直接 `parseText` 的明文；补双层用例。

### P1-4 出口校验对 wireguard 短路，且只查 `server/server_port`，非法嵌套字段一律放行
位置：`src/parsers/index.ts:39-47`
现象：`if (node.detour) return true` 和 `if (node.type === 'wireguard') return peers.length>0` 都在端口校验**之前**返回；其余协议只看 server 非空 + 端口整数，空 `uuid`/空 `method`/空密码/含 NUL 的 server 全部通过。`from-mihomo` 路径根本不过 `isValid`。
证据：
```
$ node /tmp/r5/p2.mjs
wg://priv@1.2.3.4:0?publicKey=pk&ip=10.0.0.2#x → peers[0].port = 0（放行）;  wg 无 publicKey → public_key:null（放行）
vless://@1.2.3.4:443?type=ws#x                  → "uuid":""（放行）
ss://OnBhc3M@1.2.3.4:8388#x                     → "method":"","password":"pass"（放行）
trojan://pw@1.2.3.4\u0000:443#x                 → "server":"1.2.3.4\u0000"（放行）
$ node /tmp/r5/p5.mjs  → {type:vmess,port:70000} → "server_port":70000（from-mihomo 未校验）
```
影响：这些节点进 `proxies` 后内核 `check`/`-t` 报错，或按 0 端口/空 cipher 变成死节点。此前加过出口校验，但覆盖不全。
建议：wireguard 改为「peers 非空 **且** 每个 peer `address` 非空、`port` 过 `parsePort`」；公共分支按 type 补 `uuid/method/password` 非空；server 加字符集校验拒控制字符；`from-mihomo` 出口也过 `isValid`。

### P1-5 `subfetch` 的 8MB 上限只信 `content-length`，chunked 响应完全不设限
位置：`src/fetch/subfetch.ts:81-87`
现象：仅当 `content-length` 存在且超限才放弃；`len` 为空（chunked / gzip / 流式）时直接 `await resp.text()` 全量读入，读完也不校验长度；超限路径不写 `attempts`。
证据（本地 HTTP 服务）：
```
$ node /tmp/r5/p9.mjs
/chunked-big(9MiB,无 content-length) => ok=false err=undefined attempts=5 (4317ms)   ← 实下 5×9MiB≈45MiB
/cl-big(9MiB,有 content-length)      => ok=false err=body too large: 9437184 attempts=0 (25ms)
```
影响：Workers 内存上限下，几个大源并发即可打爆 isolate；失败还表现为「unknown 且无 error」，`/api` detail 无法解释。
建议：读后补 `if (text.length > MAX_BODY)`；有 `resp.body` 时按 chunk 累加并提前 abort；超限也记一条 attempt（`fmt:'too-large'`）。

### P2-6 `tuic` 的 `disable_sni` 被后一段无条件覆盖，等于从未生效
位置：`src/parsers/tuic.ts:37-43`
现象：先按 `disable_sni` 设一次 server_name，紧接 `if (asString(q.sni) || asString(q.peer))` 又无条件设一遍，`disable_sni=1` 恒被覆盖。
证据：
```
$ node /tmp/r5/p6.mjs
disable_sni=1 → "tls":{"enabled":true,"alpn":["h3"],"insecure":false,"server_name":"a.com"}
disable_sni=0 → 完全相同的输出
```
建议：合并为单一判定，`disable_sni=1` 时既不设 server_name，也不让渲染层补默认 SNI。

### P2-7 `from-mihomo` 的 `ss` 分支缺 `shadow-tls`，插件节点被静默降级为普通 ss
位置：`src/transform/from-mihomo.ts:74-88`（只判 `obfs` / `v2ray-plugin`）
现象：`plugin: shadow-tls` 落不到分支，`plugin`/`plugin_opts` 都不写，产出「无插件」的 shadowsocks：地址端口对、协议少一层，连上即失败。URI 侧 `src/parsers/ss.ts:183-208` 已实现（并额外产出 shadowtls detour 节点），两条入口能力不一致。另：`obfs` 无 opts 写出畸形 `obfs=;`；`v2ray-plugin` 丢 mux/headers/fingerprint/skip-cert-verify，URI 侧还丢裸 `;tls` 标志。
证据：
```
$ node /tmp/r5/p4.mjs
ss shadow-tls  → {"type":"shadowsocks",...}                        ← 无 plugin
ss v2ray-plugin(mux/headers/fp/skip-cert-verify 全给) → "plugin_opts":"mode=websocket;tls;host=a.com;path=/ws"
$ node /tmp/r5/p6.mjs
?plugin=obfs-local → "plugin_opts":"obfs=;"   ← 畸形
?plugin=v2ray-plugin;mode=websocket;host=a.com;path=/ws;tls → "...;path=/ws;"  ← tls 丢（裸 token 被跳过）
```
建议：把 shadowtls 节点生成抽公共函数供两处复用；`plugin_opts` 用非空片段 `join(';')`；`parsePluginDict` 把裸 token 识别为 `key='1'`。

### P2-8 parity「一致 20/20」只证明 happy path —— 换成边界语料立刻 6/18 不一致
位置：`scripts/parity.ts:11`（白名单只有 `http:['tls']`）、`tests/corpus.txt`（20 行全为规范 URI）
现象：语料无 IPv6、无 `%` 标签、无缺端口、无插件、无大写 query、无异常 base64。用同一套 canon 逻辑喂 18 条边界用例（`/tmp/r5/corpus2.txt`，不进仓库）即 6 条不一致：3 条 TS 更正确（IPv6 去方括号、`%` 不产生 `�`、大写 query 能识别 TLS），1 条有意（`flow` 需 TLS），1 条双方退化（shadow-tls 参数非法），1 条 TS 多给 `alpn:['h3','h2']`（tuic 只允许 h3）。
证据：
```
$ node scripts/parity.ts                              → 一致 20/20
$ node /tmp/r5/parity2.mjs /tmp/r5/corpus2.txt
#3 ss@[2001:db8::4]        py:"[2001:db8::4]"  ts:"2001:db8::4"
#5 trojan #%E6%97          py:"\ufffd"          ts:"%E6%97"
#7 vless ?TYPE=WS&SECURITY=TLS  py:无 tls        ts:tls.enabled=true
#8 vless security=none&flow     py:有 flow       ts:无 flow
#11 tuic ?ALPN=h3%2Ch2      py:["h3"]            ts:["h3","h2"]
#17 ss ?plugin=shadow-tls;  py:[]                ts:普通 ss（降级）
差异 6/18
```
结论：20/20 不是「有意白名单对齐」，而是**语料太窄 + 白名单只兜住 1 个字段**。建议把这些边界行并入 `tests/corpus.txt`，Python 侧把 TS 更正的 3 条行为显式加入 `KNOWN` 并注明理由，否则 parity 只在「不出事」时绿。

### P2-9 `detect` 见到 `<` 就判 HTML：包裹在页面里的 payload 全部丢
位置：`src/fetch/detect.ts:102-104`
现象：`body.startsWith('<')` 直接返回 `FMT_HTML`+0 节点，连 `hasUriLine` 都不看；`<?xml ...?>` 也被判 html；`slice(0,15).startsWith('<!doctype')` 与前一条件重复（死判断）。
证据：
```
$ node /tmp/r5/p8.mjs
<html><pre>base64</pre></html>  → fmt=html nodes=0 parsed=0
<html>trojan://pw@1.2.3.4:443#a</html> → fmt=html nodes=0 parsed=0
<?xml version="1.0"?><config><proxies/></config> → fmt=html
$ node /tmp/r5/p3.mjs  <html><script>{"proxies":[vless…]}</script></html> → fmt=html nodes=0
```
影响：博客/贴吧页贴出的订阅、带外壳的网关响应全部拿不到节点，而 `fmt=html` 与「CF 拦截页」同码，日志无法区分两者。
建议：html 分支先尝试在 `<pre>/<code>/<textarea>/<script>` 内提取可解码 payload，失败再回 `FMT_HTML`；用 `just a moment`/`cloudflare` 关键字把「拦截页」与「带壳订阅」分成两种 fmt 便于诊断。

### P2-10 `from-mihomo` 若干分支是死代码或半实现（http-opts / ws early-data / hysteria v1）
位置：`src/transform/from-mihomo.ts:42-49`（http 传输）、`:160-168`（http/https 不调 `toTransport`）、`:25-31`（ws 忽略 early-data）、`:118-128`（hysteria）
证据（`node /tmp/r5/p5.mjs`）：
```
① {type:'http',network:'http','http-opts':{path:['/a'],headers:{Host:['a.com']}}}
   → {"tag":"h","type":"http","server":"1.2.3.4","server_port":8080}          ← http-opts.headers 完全读不到
   （`toTransport` 的 net==='http' 分支只被 vmess/vless/trojan 调用；case http/https 直接 return base）
② ws-opts:{path:'/ws','max-early-data':2048,'early-data-header-name':'Sec-WebSocket-Protocol'}
   → "transport":{"type":"ws","path":"/ws","headers":{"Host":"a.com"}}         ← 两个字段丢（URI 侧 vmess.ts:122-128 支持）
③ {type:'hysteria',auth:'au',obfs:'xplus',up:30,down:100,'skip-cert-verify':true,alpn:['h3']}
   → {"obfs":{"type":"xplus"},"up_mbps":30,"down_mbps":100}                    ← 无 password/无 tls/无 alpn（auth 键不认）
④ hysteria2 的 obfs 只写 {type,password}，`obfs-param` 丢；vmess 端口 70000 原样透传（见 P1-4）
```
建议：`type: http|https` 补 `toTransport`；ws 分支补 early-data 两字段；统一处理 `quic-opts`；hysteria 兼容 `auth`；wg 无 `peers` 时用顶层 `public-key` 组 peer，仍空则 `return null`。

### P2-11 控制字符与空凭据能穿过解析层进入节点
位置：`src/parsers/trojan.ts:22,24`、`src/parsers/util.ts:16-22`（`unquote` 只处理 `%`）、`src/parsers/vless.ts:40`、`src/parsers/ss.ts:161-162`
现象：`unquote` 只做 `decodeURIComponent`，无字符集清洗；`splitUri` 允许任意字节进 netloc/fragment，`\u0000`/`\u001b` 原样进 `tag`/`server`。渲染层虽有 YAML 控制字符转义，但 `server` 带 NUL 会进 JSON/sing-box，内核校验地址即报错。
证据：
```
$ node /tmp/r5/p2.mjs
trojan://pw@1.2.3.4:443#a\u0000b\u001bc → "tag":"a\u0000b\u001bc"
trojan://pw@1.2.3.4\u0000:443#x        → "server":"1.2.3.4\u0000"
$ node /tmp/r5/p3.mjs
'\u0000\u0001{"proxies":[…]}'          → fmt=unknown   ← 开头一个 NUL 就让整份订阅判不出格式
```
建议：`parseLine` 出口统一清洗 tag/server 的 `[\u0000-\u001f\u007f]`，server 额外拒空白与非法字符；`detect` 先剥前导 `[\s\u0000-\u001f\ufeff]` 再判定。

### P3-12 杂项：UA 缓存按 host 全局共享；camelCase 查询键的小写变体覆盖不全
位置：`src/fetch/subfetch.ts:28,59,108-110`；`src/parsers/vless.ts:92,105-111`；`src/parsers/hysteria.ts:21`
① UA 缓存键是 host 而非 URL，同面板不同 token 路径会串味：
```
$ node /tmp/r5/p9.mjs
/ua   → attempts ["v2rayN:403","clash.meta:200:base64"]        ← 学到 clash.meta
/html → attempts ["clash.meta:200:html","v2rayN:200:html",…]   ← 不同路径也用 clash.meta 开局
```
② `parseQuery` 只补 `lower` 别名，`servicename`（全小写）与 `serviceName`（camel）互不认；布尔只认 `'True'`：
```
vless://u@1.2.3.4:443?type=grpc&servicename=svc → "transport":{"type":"grpc","service_name":""}
vless://u@…?protocol=smux&padding=true         → "multiplex":{"max_connections":0,"min_streams":0}
```
③ `hysteria2` 先取 `q.auth` 再取路径段、`hysteria` v1 用 `auth_str`，命名不统一，靠逐个 `asString(q.a) || asString(q.b)` 拼。
建议：`uaCache` 键改 `host+pathname`；`parseQuery` 建 camelCase↔小写双向别名表；布尔统一按 `['1','true','True','yes']` 解析。

## 结论（整体评价）
解析层的骨架已经比较扎实——出口统一校验、scheme 归一、`unquote` 兜底、SS 明文 userinfo 都做过，20 条规范语料能全绿；但健壮性只覆盖 happy path，一换边界输入（明文 http、缺 userinfo、双层 base64、wireguard 非法端口）就成片丢节点或写出死节点，说明校验仍停在「语法像不像」而非「内核能不能用」。抓取层逻辑清楚（UA 轮转 + 按 host 学习 + attempts 可观测），但 8MB 上限只防住了愿意报 `content-length` 的服务端，chunked 大响应能整份读进 Worker，`detect` 对 HTML 外壳与双层 base64 的处理也偏保守。最该先修的是 `from-mihomo.toTls`：它让「同一批节点走 clash 源与走 URI 源结果不一致」，是本范围内唯一会成规模错连的缺陷，其余多为丢字段与静默降级。
