# 解析层审查报告（src/parsers）

审查人：rev-parsers（只读审查，未改动任何源码）
参考实现：`~/Code/sing-box-subscribe/parsers/*.py`（Python 原版）

## 审查范围与文件清单

| 文件 | 行数 | 说明 |
| --- | --- | --- |
| `src/parsers/types.ts` | 58 | IR 类型定义（ProxyNode / Tls / Transport / ParseOutput） |
| `src/parsers/util.ts` | 87 | `genName` / `unquote` / `b64Decode` / `tryB64Decode` / `parseQuery` / `asString` / `getProtocol` / `toInt` |
| `src/parsers/uri.ts` | 33 | `splitUri` / `splitList` / `firstInt` / `stripBrackets` / `mergePathIntoNetloc` |
| `src/parsers/index.ts` | 59 | 协议分发表 `parsers` / `getParser` / `parseLine` / `parseText` |
| `src/parsers/vmess.ts` | 150 | vmess（base64 JSON 与 `?query` 两种形式） |
| `src/parsers/vless.ts` | 115 | vless（含 reality / ws / grpc / mux） |
| `src/parsers/trojan.ts` | 63 | trojan |
| `src/parsers/hysteria2.ts` | 45 | hysteria2（含端口跳跃、obfs） |
| `src/parsers/hysteria.ts` | 28 | hysteria v1 |
| `src/parsers/anytls.ts` | 27 | anytls |
| `src/parsers/tuic.ts` | 43 | tuic v5 |
| `src/parsers/ss.ts` | 196 | shadowsocks（含 obfs / v2ray-plugin / shadow-tls / smux，返回 tuple） |
| `src/parsers/wg.ts` | 53 | wireguard |
| `src/parsers/socks.ts` | 46 | socks5 |
| `src/parsers/http.ts` | 29 | http |
| `src/parsers/https.ts` | 34 | https |
| `tests/corpus.txt` | 20 行 | 语料（vmess 2 / vless 3 / trojan 2 / hysteria2 2 / anytls 2 / tuic 2 / ss 3 / wg 1 / socks 1 / http 1 / hysteria 1） |
| `tests/parsers.test.ts` | 34 行 | 4 个用例 |
| `scripts/parity.ts` + `scripts/ref_parse.py` | 35 + 24 | 与 Python 版的逐行对照脚本（**不在 CI 里**） |

参照实现清单：`vmess.py`、`vless.py`、`trojan.py`、`hysteria2.py`、`hysteria.py`、`anytls.py`、`tuic.py`、`ss.py`、`wg.py`、`socks.py`、`http.py`、`https.py`、`tool.py`（`b64Decode`/`genName`）。

环境与方法：
- Node v26.8.2（TS 直接 type-strip 运行），Python 3.9。
- 基线：`npm test` 26/26 通过；`npm run parity` → `一致 20/20`（语料内与 Python 完全一致）。
- 语料外另造 **217 条用例**：97 条手工边界用例（59 条通用 + 25 条专项 + 13 条 http/https）+ 120 条随机 uuid 的 vless 稳健性用例。用同一份用例驱动 TS 与 Python 两个解析器，逐条 diff（结果：97 条手工用例中 **23 条节点级不一致**，120 条随机 uuid 用例 **0 条不一致**）。脚手架放在 `/tmp/subkit-rev/`（`cases*.jsonl` / `mine*.ts` / `ref*.py` / `diff*.py`），未写入仓库。
- 下文「证据」中的命令均可在仓库根目录直接复现。

## 结论速览

| 级别 | 条数 | 主要内容 |
| --- | --- | --- |
| P0 | 2 | NaN 端口/复用参数写进配置；shadow-tls detour 重命名后错指 |
| P1 | 4 | vmess `?query` 形式全丢；孤立 `%` 丢整行；ss 明文 userinfo 含 `/` 丢整行；socks base64 凭据错位 |
| P2 | 11 | IPv6 方括号、http 恒开 TLS、缺端口取到 1、wg 地址拼接、无 SNI 兜底不一致、静默吞异常、BOM 等 |
| P3 | 7 | 类型标注、死代码、朴素匹配、重复 query 契约、语料与测试覆盖 |

语料内 20 条全部与 Python 一致，说明**逐字段翻译做得相当忠实**；问题集中在语料覆盖不到的形式与"翻译时 Python 语义被改变"的地方（`b64Decode` 返回类型、Python 用异常当控制流）。

---

## 逐条发现

### P0 `toInt()` 返回 NaN 被直接写进节点字段，最终序列化成 `null`，生成的配置无法被 sing-box 加载

- 位置：`src/parsers/util.ts:76-87`（`toInt` 无 fallback 时返回 NaN）；调用点 `src/parsers/vmess.ts:81`（`server_port: toInt(item.port)`）、`src/parsers/vmess.ts:140-143`、`src/parsers/ss.ts:120-123`、`src/parsers/vless.ts:104-108`、`src/parsers/trojan.ts:54-57`、`src/parsers/anytls.ts:15`
- 现象：vmess JSON 缺 `port`、或 `protocol=smux` 但没给 `max-streams/max-connections/min-streams` 时，节点里出现 `server_port: NaN`、`max_connections: NaN`、`min_streams: NaN`。`JSON.stringify` 把 NaN 变成 `null`，于是 sing-box 配置里出现 `"server_port": null` / `"max_connections": null`，内核会因字段类型不对拒绝加载整份配置——**一个坏节点废掉整份订阅**。mihomo 侧幸好在 `src/render/mihomo.ts:65` 有 `!base.port` 的防御，会把这个节点**静默丢掉**（实测 `proxies: []`），代价是用户莫名少节点而不是报错。
- 证据：
  ```bash
  node --input-type=module -e "
  import { parseLine } from './src/parsers/index.ts';
  const b64=(s)=>Buffer.from(s).toString('base64');
  const J=(o)=>b64(JSON.stringify(o));
  console.log(JSON.stringify(parseLine('vmess://'+J({v:'2',ps:'NOPORT',add:'1.2.3.4',id:'22222222-2222-4222-8222-222222222222'}))));
  console.log(JSON.stringify(parseLine('ss://'+b64('aes-256-gcm:pw3')+'@3.3.4.5:8388?protocol=smux#MUX')));
  "
  ```
  ```
  [{"tag":"NOPORT","type":"vmess","server":"1.2.3.4","server_port":null,...}]
  [{"tag":"MUX","type":"shadowsocks","server":"3.3.4.5","server_port":8388,"method":"aes-256-gcm","password":"pw3",
    "multiplex":{"enabled":true,"protocol":"smux","max_connections":null,"min_streams":null}}]
  ```
  经 `buildSingbox` 渲染后 outbound 原样保留 `"server_port": null`（已实测）；`buildMihomo` 则因 `mihomo.ts:65` 的 `!base.port` 把这个节点整体丢掉，`proxies` 变成 `[]`（已实测）。
  对照 Python：`int(item.get('port'))` / `smux_dict['max-connections']` 抛异常，该行整体被判为不可解析（`ref_parse.py` 记为 `[]`），**坏行不会污染整份配置**。
  说明：sing-box 的具体报错文案**未起内核验证**，但 `server_port` 被反序列化成 `null` 无法映射到 `uint16` 是确定的。
- 建议修复：`toInt` 语义改成分离的两个函数——`toIntOr(v, fallback)` 与 `toIntStrict(v): number | null`；凡是要写进节点的端口/分片数，`Number.isFinite` 不过就整体 `return null`（宁可丢这一行，也不要产出非法字段）。`server_port` 另加 1–65535 范围校验。

### P0 shadow-tls 的 `detour` 是拼接出来的 tag 字符串，节点重名被改名后 detour 仍指向旧 tag，流量会串到别人的落地

- 位置：`src/parsers/ss.ts:175`（`node.detour = \`${node.tag}_shadowtls\``）与 `src/parsers/ss.ts:177`（`tag: String(node.detour)`）
- 现象：`ss://...?shadow-tls=...` 会返回 `[ss节点, shadowtls节点]` 一对，两者靠"tag 字符串 + 后缀 `_shadowtls`"关联。下游改名的三处（`src/render/singbox.ts:41-55` 的 `dedupeTags`、`:66-77` 的分组内改名、`src/render/naming.ts:50-61` 的 `applyNaming`）都只改 `tag`，不改 `detour`。订阅里只要有两条同名 shadow-tls 节点（同名节点在真实机场订阅里非常常见），第二条 ss 就会 detour 到**第一条**的 shadowtls 落地。
- 证据：两个同名 `#ST` 的 shadow-tls 节点过 `buildSingbox`：
  ```bash
  node --input-type=module -e "
  import { parseLine } from './src/parsers/index.ts';
  import { buildSingbox } from './src/render/singbox.ts';
  import { DEFAULT_SINGBOX } from './src/render/defaults.ts';
  const b64=(s)=>Buffer.from(s).toString('base64');
  const box=Buffer.from(JSON.stringify({version:'1',password:'pw',host:'a.com'})).toString('base64');
  const nodes=[...parseLine('ss://'+b64('aes-256-gcm:pw1')+'@1.2.3.4:8388?shadow-tls='+encodeURIComponent(box)+'#ST'),
               ...parseLine('ss://'+b64('aes-256-gcm:pw2')+'@2.3.4.5:8388?shadow-tls='+encodeURIComponent(box)+'#ST')];
  const cfg=buildSingbox(structuredClone(DEFAULT_SINGBOX), {main:nodes}, {version:'1.15'});
  console.log(JSON.stringify(cfg.outbounds.filter(o=>o.type==='shadowsocks'||o.type==='shadowtls').map(o=>({tag:o.tag,detour:o.detour,server:o.server}))));
  "
  ```
  ```json
  [{"tag":"ST","detour":"ST_shadowtls"},
   {"tag":"ST_shadowtls","server":"1.2.3.4"},
   {"tag":"ST 2","detour":"ST_shadowtls"},      ← 应为 ST_shadowtls 2
   {"tag":"ST_shadowtls 2","server":"2.3.4.5"}]
  ```
- 建议修复：解析层不要用字符串编码引用关系。最小改动：`ss.ts` 给被 detour 的节点打一个结构化引用字段（如 `detour_ref` 存"同批次序号"），由 render 在改名后重算 `detour`；或在 render 的改名逻辑里同步遍历所有节点的 `detour` 做映射（`old tag → new tag`）。修 render 更省事，但契约要在 `types.ts` 里写清楚（见 P3 类型条目）。

### P1 vmess 的 `vmess://<cred>@host:port?query` 与 `vmess://<b64>?query` 形式 100% 解析失败，整行被静默丢弃

- 位置：`src/parsers/vmess.ts:8-17`
- 现象：走 `info.includes('?')` 分支时用 `new URL('vmess://' + info)` 解析。对非特殊 scheme，URL 解析器把 `info` 里的 `cred@host:port` 当成 **授权部分**处理——`username/password/host/port` 拿走了凭据和地址，`pathname` 变成空串（或只剩下 `?` 之后被误当路径的内容）。于是 `b64Decode(serverInfo.pathname)` 得 `''`，`''.split('@')` 得 `['']`，`pathParts[1]` 为 `undefined` → `pathParts[1].split(':')` 抛 `TypeError` → 被 `parseLine` 静默吞掉。
- 证据：
  ```bash
  node --input-type=module -e "
  const u=new URL('vmess://auto:11111111-1111-4111-8111-111111111111@1.2.3.4:443?remarks=abc');
  console.log(JSON.stringify({user:u.username,host:u.host,pathname:u.pathname,search:u.search}));
  "
  ```
  → `{"user":"auto","host":"1.2.3.4:443","pathname":"","search":"?remarks=abc"}`
  ```bash
  node --input-type=module -e "
  import { parseLine } from './src/parsers/index.ts';
  const b64=(s)=>Buffer.from(s).toString('base64');
  console.log(JSON.stringify(parseLine('vmess://'+b64('auto:11111111-1111-4111-8111-111111111111')+'@1.2.3.4:443?remarks=abc&obfs=websocket&path=/ws&host=a.com')));
  "
  ```
  → `[]`（异常路径实测为 `TypeError: Cannot read properties of undefined (reading 'split')`）
  对照 Python（`vmess.py:8-17` 用 `urlparse(info)`，info 不含 `//`，所以整段落在 `path` 上，再 `b64Decode` 失败后走 `split('@')` 回退）：
  ```json
  [{"tag":"abc","type":"vmess","server":"1.2.3.4","server_port":443,
    "uuid":"11111111-1111-4111-8111-111111111111","security":"auto","alter_id":0,
    "packet_encoding":"xudp","transport":{"type":"ws","path":"/ws","headers":{"Host":"a.com"}}}]
  ```
- 建议修复：不要用 `new URL` 解析非 http(s) scheme。改为 `const [head, query] = info.split('?')` → `parseQuery(query)`，`head` 再走 `b64Decode` → 失败则 `head.split('@')`；并加 `if (!pathParts[1]) return null` 之类的显式守卫，避免抛异常被上层吞掉。修好后 `?query` 形式（Shadowrocket/部分机场导出的 vmess 老格式）才可解析。

### P1 `unquote()` 直接是 `decodeURIComponent`，fragment 里出现孤立 `%` 就抛 URIError，8 个解析器在 tag 上没有兜底，整行被丢弃

- 位置：`src/parsers/util.ts:16-18`；无保护调用点 `src/parsers/ss.ts:56`、`src/parsers/trojan.ts:20`、`src/parsers/hysteria2.ts:20`、`src/parsers/hysteria.ts:14`、`src/parsers/anytls.ts:12`、`src/parsers/wg.ts:22`、`src/parsers/socks.ts:11`、`src/parsers/https.ts:23`
- 现象：`decodeURIComponent('50%')` 抛 `URIError: URI malformed`，而 tag 是在对象字面量里就地计算的，异常一路上抛到 `index.ts:46` 的 `catch {}`，整行消失。Python 的 `urllib.parse.unquote` 对非法百分号是"原样保留"，不会丢节点。只有 `vless.ts:28-32` 做了 try/catch，其余 8 个协议没有——同一个 `#50%` 在 vless 能活、在 trojan 就死。
- 证据：
  ```bash
  node --input-type=module -e "
  import { parseLine } from './src/parsers/index.ts';
  for (const u of ['ss://YWVzLTI1Ni1nY206cGFzc3dvcmQ@1.2.3.4:8388#50%',
                   'trojan://pw@1.2.3.4:443?sni=a.com#50%',
                   'hysteria2://pw@1.2.3.4:443#50%',
                   'vless://11111111-1111-4111-8111-111111111111@1.2.3.4:443?type=tcp#50%'])
    console.log(u.slice(0,22), '->', JSON.stringify(parseLine(u)));
  "
  ```
  ```
  ss://YWVzLTI1Ni1nY2   -> []
  trojan://pw@1.2.3.4   -> []
  hysteria2://pw@1.2.3  -> []
  vless://11111111-111  -> [{"tag":"50%",...}]   ← vless 因有 try/catch 幸存
  ```
  对照 Python（同样是这 4 条）：前 3 条都能正常解析出 `tag: "50%"`。
- 建议修复：`unquote` 改成不抛版本（`try { decodeURIComponent(s) } catch { return s }`），或在 util 里新增 `safeUnquote` 并全局替换；顺带把 `b64Decode` 里的 `unquote` 也换掉（现在 b64Decode 会因单个 `%` 抛 URIError，把"这条不是 base64"和"这条是 base64 但含坏百分号"混成一种错误）。

### P1 ss 用"能不能 base64 解码"判断 userinfo 是否已编码，因 `b64Decode` 强制 UTF-8 解码而误判，明文 userinfo 含 `/` 时整行丢弃

- 位置：`src/parsers/ss.ts:129-133`（探测）+ `src/parsers/util.ts:20-32`（`b64Decode` 末尾用 `TextDecoder('utf-8', {fatal:true})`）
- 现象：Python 这行只要求"字节能解出来"（`tool.b64Decode(param)` 返回 bytes，**不 decode**），所以对 `aes-256-gcm:pa/ss@...` 这种带非法字符的串，`urlsafe_b64decode` 忽略非法字符后能成功，探测判定"可以解码" → 不截断。TS 版 `b64Decode` 一定解码成字符串，随机的 16 字节几乎必然不是合法 UTF-8 → 抛 `TypeError: The encoded data was not valid for encoding utf-8` → 走 `catch` 把 `param` 在第一个 `/` 处截断 → 接下来的解析全部失败 → `return null`。**即"密码里带 `/`"的明文 ss 链接（以及任何非 base64 userinfo 里带 `/` 的）会被整行丢掉。**
- 证据：
  ```bash
  node --input-type=module -e "
  import { parseLine } from './src/parsers/index.ts';
  console.log(JSON.stringify(parseLine('ss://aes-256-gcm:pa/ss@1.2.3.4:8388#P')));
  "
  ```
  → `[]`
  Python 同一条：`[{"method":"aes-256-gcm","password":"pa/ss","server":"1.2.3.4","server_port":8388,"tag":"P","type":"shadowsocks"}]`
- 建议修复：把"解码成字节"与"解码成文本"拆开——`b64Bytes(input): Uint8Array` 只做 base64→bytes（非法字符过滤策略与 Python 对齐），`b64Decode` 用 `try { new TextDecoder(...).decode(bytes) }`。ss 的探测改用 `b64Bytes` + 长度/字符集判定，别用"文本能否解码"当探针。

### P1 socks 的 base64 userinfo 只解出 host，`username` 保留 base64 原文、`password` 直接丢失（是否踩中取决于 base64 尾部有没有 `=`）

- 位置：`src/parsers/socks.ts:17-41`
- 现象：`socks://<base64(user:pass)>@host:port` 是机场订阅里很常见的写法。`netlocFull` 含 `@`，`b64Decode(netlocFull)` 会把 `@`/`.`/`:` 剥掉后整体当 base64 解码：**尾部有 `=`** 时，`util.ts:23-27` 的"取第一个 `=` 前的内容再重新补 padding"恰好切出了凭据段，于是能正确解出 `user:pw`；**尾部没有 `=`**（合法且更常见的无 padding 写法）时，整串（含 `1.2.3.4:1080` 的数字）被当成 base64，解出非 UTF-8 字节 → 抛 `TypeError` → 回退到原始串 → `parts[0]` 里没有 `:` → `username` 成了 base64 原文、`password` 是 `undefined`（序列化时被丢掉）。生成的节点"有用户名没密码"，认证必失败，且用户看不出为什么。
- 证据：
  ```bash
  node --input-type=module -e "
  import { parseLine } from './src/parsers/index.ts';
  for (const u of ['socks://dXNlcjpwdw==@1.2.3.4:1080#PADDED',    // base64('user:pw')    有 padding
                   'socks://dXNlcjpwYXNz@1.2.3.4:1080#UNPADDED',  // base64('user:pass')  无 padding
                   'socks://dXNlcjpwYXNzd29yZA==@1.2.3.4:1080#P2' ])
    console.log(u.slice(0,34).padEnd(36), JSON.stringify(parseLine(u)));
  "
  ```
  ```
  socks://dXNlcjpwdw==@1.2.3.4:1080    [{"tag":"PADDED",...,"username":"user","password":"pw"}]
  socks://dXNlcjpwYXNz@1.2.3.4:1080    [{"tag":"UNPADDED",...,"username":"dXNlcjpwYXNz"}]      ← 没有 password
  socks://dXNlcjpwYXNzd29yZA==@...     [{"tag":"P2",...,"username":"user","password":"password"}]
  ```
  对照 Python：三条**全部**抛 `IndexError: list index out of range`（`_netloc[0].split(":")[1]`），该行被判不可解析——两边都错，但 TS 是"静默产出坏节点"，且对 padding 敏感（同一个密码换个客户端导出就时好时坏）。
- 建议修复：先对 `netlocFull.split('@')[0]` 单独试 base64 解码（这一小段没有 `@`/`.`/`:`，不会被剥字符污染），成功且含 `:` 就用解码结果做 `user:pass`，失败再退回原文；并且 `password` 取不到时应整行 `return null`（或按无认证处理），不要留半截凭据。

### P2 缺端口时用 `firstInt`/`toInt` 从 IP 字面量里抠出 `1` 当端口（anytls / hysteria2）

- 位置：`src/parsers/anytls.ts:15`、`src/parsers/hysteria2.ts:23`（`firstInt(...)` 取的是"最后一段里的第一个数字"）
- 现象：`anytls://pw@1.2.3.4?sni=a.com` 没有端口时，最后一段是 `1.2.3.4`，`toInt` 得到 `1`；`hysteria2` 用 `firstInt` 同样得到 `1`。节点带着 `server_port: 1` 进配置，症状是"连不上但配置合法"，比直接丢弃更难排查。Python 的 anytls 在这里抛 `IndexError`（整行丢弃），hysteria2 因为用 `re.search(r'\d+')` 也得到 1（**同样的错误**）。
- 证据：
  ```bash
  node --input-type=module -e "
  import { parseLine } from './src/parsers/index.ts';
  console.log(JSON.stringify(parseLine('anytls://pw@1.2.3.4?sni=a.com#NP')));
  console.log(JSON.stringify(parseLine('hysteria2://pw@1.2.3.4?sni=a.com#NP')));
  "
  ```
  → 两者 `"server_port":1`
- 建议修复：端口必须来自 `:[digits]` 的显式匹配（如 `/^(?:\[[^\]]+\]|[^:]+):(\d+)/`），匹配不到就 `return null`；`firstInt` 只用于 `upmbps=50kbps` 这类"带单位"的字段，别用于端口。

### P2 ss 的 IPv6 没做 `stripBrackets`，`server` 保留方括号 `[::1]`

- 位置：`src/parsers/ss.ts:139`（`node.server = m[2]`）、`src/parsers/ss.ts:163`（`node.server = m[3]`）；对比 `src/parsers/uri.ts:27-29` 的 `stripBrackets`，其余 9 个协议都调了
- 现象：`ss://<cred>@[2001:db8::1]:8388` 得到 `server: "[2001:db8::1]"`。sing-box / mihomo 期望裸地址，带方括号通常会被当成域名去解析而失败。**与 Python 一致（ss.py 也没去括号），但与本文件集里其他 9 个协议的做法不一致**，说明作者本意是去括号，ss 是漏改。
- 证据：
  ```bash
  node --input-type=module -e "
  import { parseLine } from './src/parsers/index.ts';
  const b64=(s)=>Buffer.from(s).toString('base64');
  console.log(JSON.stringify(parseLine('ss://'+b64('aes-256-gcm:pw')+'@[2001:db8::1]:8388#V6')));
  "
  ```
  → `"server":"[2001:db8::1]"`
  对照：同一条换成 `trojan://pw@[2001:db8::1]:443` → `"server":"2001:db8::1"`。
- 建议修复：`ss.ts:139/163` 套一层 `stripBrackets()`。sing-box 是否确实拒绝 `[..]` 形式**未验证**（未起内核），但"同一份代码里 9 个协议都去括号"足以判定这是 bug。

### P2 `http://` 无条件写入 `tls.enabled: true`，明文代理被当成 HTTPS 代理

- 位置：`src/parsers/http.ts:21`、`src/parsers/https.ts:27`
- 现象：`http://` 方案本身表示**明文** HTTP 代理，但两个解析器都输出 `tls: {enabled: true, insecure: true}`。语料第 19 行 `http://MS4yLjMuNDo4MDgw#HK` 走的就是这条路，生成的节点实际会用 TLS 去连一个明文端口。`https.ts` 输出 TLS 是对的，`http.ts` 不对。与 Python 完全一致（`http.py:30-33` 同样恒开），属于"忠实翻译了一个上游 bug"。
- 证据：
  ```bash
  node --input-type=module -e "
  import { parseLine } from './src/parsers/index.ts';
  console.log(JSON.stringify(parseLine('http://MS4yLjMuNDo4MDgw#HK')));
  "
  ```
  → `[{"tag":"HK","type":"http","server":"1.2.3.4","server_port":8080,"tls":{"enabled":true,"insecure":true}}]`
- 建议修复：`http.ts` 不要写 `tls` 字段（或写 `{enabled:false}`）。若要保留与 Python 的一致性，至少加注释说明这是有意兼容；从"生成可用配置"的角度应当去掉。

### P2 明文 `http://user:pass@host:port` / `https://user:pass@host:port` 完全不支持

- 位置：`src/parsers/http.ts:10`（`b64Decode(p.netloc.split('&')[0])`，无 try/catch）、`src/parsers/https.ts:10-14`
- 现象：`http.py` 只处理"整段 netloc 是 base64"的形式，明文 userinfo 里 `@`/`:` 让 base64 解码抛异常，http.ts 没有 `try`（靠 `parseLine` 兜底）→ 整行丢弃。而 `http://user:pass@1.2.3.4:8080` 是订阅里最常见的 HTTP 代理由写法之一。
- 证据：
  ```bash
  node --input-type=module -e "
  import { parseLine } from './src/parsers/index.ts';
  console.log(JSON.stringify(parseLine('http://user:pass@1.2.3.4:8080#HP')));
  "
  ```
  → `[]`（实测异常 `TypeError: The encoded data was not valid for encoding utf-8`）；Python 同样 `[]`（`UnicodeDecodeError`）。
- 建议修复：`b64Decode` 失败时回退到"按原文明文解析 netloc"（与 socks/trojan 的处理保持一致），而不是直接放弃整行。

### P2 wg 多个 `ip` 参数被逗号拼成"v4,v6"，第二段 IPv4 会被硬塞 `/128`

- 位置：`src/parsers/wg.ts:15`（多值用 `join(',')`）、`src/parsers/wg.ts:43-47`
- 现象：`?ip=10.0.0.2&ip=10.0.0.3` 被拼成 `10.0.0.2,10.0.0.3`，随后"第一段当 v4、第二段当 v6"，产出 `["10.0.0.2/32","10.0.0.3/128"]`——一个 IPv4 地址被加了 IPv6 前缀长度，配置非法/语义错误。Python 在这里抛 `AttributeError`（list 无 `replace`）→ 整行丢弃。
- 证据：
  ```bash
  node --input-type=module -e "
  import { parseLine } from './src/parsers/index.ts';
  const b64=(s)=>Buffer.from(s).toString('base64');
  console.log(JSON.stringify(parseLine('wg://'+b64('priv')+'@1.2.3.4:51820?publicKey=pk&ip=10.0.0.2&ip=10.0.0.3#WD')));
  "
  ```
  → `"address":["10.0.0.2/32","10.0.0.3/128"]`
- 建议修复：按 `:` 的存在与否判断 v4/v6（而不是看位置）；多个 IPv4 应当都进 `address` 数组；出现多于 2 个或类型不匹配时丢该行。

### P2 wg 缺 `ip`/`address` 时节点没有 `address` 字段，但 peer 里仍写了 `allowed_ips`

- 位置：`src/parsers/wg.ts:42-50`
- 现象：Python 在 `',' in ip_value` 处直接 `TypeError`（`None` 不可迭代）→ 整行丢弃；TS 用 `if (ipValue && ...)` 静默跳过，产出一个**没有本地地址**的 wireguard 节点。sing-box 的 wireguard 出站缺 `address` 会起不来（未起内核验证，按 sing-box 文档 `address` 为必填），等于把"不可解析"变成了"配置非法"。
- 证据：
  ```bash
  node --input-type=module -e "
  import { parseLine } from './src/parsers/index.ts';
  const b64=(s)=>Buffer.from(s).toString('base64');
  console.log(JSON.stringify(parseLine('wg://'+b64('priv')+'@1.2.3.4:51820?publicKey=pk#NOIP')));
  "
  ```
  → `[{"tag":"NOIP","type":"wireguard","private_key":"cHJpdg","peers":[{...}]}]`（无 `address`）
- 建议修复：`address` 缺失时 `return null`。同类：`public_key` 缺失时也应丢弃（现在是 `null`）。

### P2 trojan 密码不做 percent-decode，带特殊字符的密码必然认证失败

- 位置：`src/parsers/trojan.ts:24`（`password: cred`）；对比 `src/parsers/util.ts:16-18` 明明有 `unquote`，但只用在 tag 上
- 现象：`trojan://p%40ss%3Aword@host:443` 得到 `password: "p%40ss%3Aword"`。按 RFC 3986，userinfo 里的 `@`/`:` 必须百分号编码，所以用 `%40`/`%3A` 写密码的链接在理论上很常见（具体客户端的实际编码行为**未逐一验证**）；此时代理会一直 401。Python 同样不解码（`trojan.py:21`），属于继承问题。
- 证据：
  ```bash
  node --input-type=module -e "
  import { parseLine } from './src/parsers/index.ts';
  console.log(JSON.stringify(parseLine('trojan://p%40ss%3Aword@1.2.3.4:443?sni=a.com#SPECIAL')));
  "
  ```
  → `"password":"p%40ss%3Aword"`
- 建议修复：`password: unquote(cred)`（注意 `unquote` 要先修成不抛版本，见 P1 那条）。同样问题见 `src/parsers/vless.ts:40`（uuid 一般无需编码，优先级低）。

### P2 无 `sni` 时各协议的 TLS 兜底策略不一致：hysteria2 会 `insecure=true`，anytls/trojan 留空 `server_name` + 严格校验

- 位置：`src/parsers/hysteria2.ts:32-37`（无 server_name 就删字段并 `insecure = true`）vs `src/parsers/anytls.ts:17`、`src/parsers/trojan.ts:25`（`server_name: ''`、`insecure: false`）
- 现象：`anytls://pw@1.2.3.4:443`（无 sni，很常见）会得到 `tls: {enabled:true, server_name:"", insecure:false}`，内核拿空 SNI + 严格校验去连 IP，证书校验必然失败。hysteria2 的同一场景已经做了正确兜底，说明作者知道该怎么处理，只是没统一。
- 证据：
  ```bash
  node --input-type=module -e "
  import { parseLine } from './src/parsers/index.ts';
  console.log(JSON.stringify(parseLine('anytls://pw@1.2.3.4:443#NOSNI')));
  console.log(JSON.stringify(parseLine('hysteria2://pw@1.2.3.4:443#NOSNI')));
  "
  ```
  ```
  anytls   -> "tls":{"enabled":true,"server_name":"","insecure":false}
  hysteria2-> "tls":{"enabled":true,"insecure":true,"alpn":["h3"]}
  ```
- 建议修复：抽一个 `finalizeTls(tls)`——无 `server_name` 时统一 `delete server_name` + `insecure = true`（或按选项 `tls_verify_default` 统一处理），避免 5 个解析器各写一套。

### P2 `https.ts` 的 `/#` 后 Remark 为空时会产出空 tag

- 位置：`src/parsers/https.ts:23`（`remark.length > 1 ? unquote(remark[1]) : genName...`）
- 现象：`https://<b64("1.2.3.4:443/#")>` → `remark = ["1.2.3.4:443", ""]`，`length > 1` 成立，于是 `unquote('')` = `''` 成了 tag，没有走 `genName` 兜底（其他协议都是 `unquote(frag) || genName...` 的写法）。`buildSingbox` 会生成一个 `tag: ""` 的 outbound，且 `PROXY` 的 outbounds 列表里出现空字符串。
- 证据：
  ```bash
  node --input-type=module -e "
  import { parseLine } from './src/parsers/index.ts';
  import { buildSingbox } from './src/render/singbox.ts';
  import { DEFAULT_SINGBOX } from './src/render/defaults.ts';
  const b64=(s)=>Buffer.from(s).toString('base64');
  const nodes=parseLine('https://'+b64('1.2.3.4:443/#'));
  console.log(JSON.stringify(nodes));
  const cfg=buildSingbox(structuredClone(DEFAULT_SINGBOX), {main:nodes}, {version:'1.15'});
  console.log('tags:', JSON.stringify(cfg.outbounds.map(o=>o.tag)), 'PROXY:', JSON.stringify(cfg.outbounds[0].outbounds));
  "
  ```
  ```
  [{"tag":"","type":"http","server":"1.2.3.4","server_port":443,"tls":{"enabled":true,"insecure":true}}]
  tags: ["PROXY","AUTO","DIRECT",""]  PROXY: [""]
  ```
- 建议修复：写成 `tag: (remark.length > 1 && unquote(remark[1])) || \`${genName()}_http\``。

### P2 `parseLine` 全量 `catch {}` 吞掉所有异常且不留任何痕迹

- 位置：`src/parsers/index.ts:39-49`
- 现象：`parseLine` 对解析器的任何异常都返回 `[]`，既不计数也不记录。上面所有"整行丢弃"的 bug 在线上都表现为"节点莫名少了"，无法定位。`parseText`（`index.ts:51-59`）也不统计丢弃数。
- 证据：本报告中所有 `ts_err`（如 `URIError: URI malformed`、`TypeError: Cannot read properties of undefined`）都被 `parseLine` 转成 `[]`；`npm test` 与线上日志里都看不到。
- 建议修复：`catch (e)` 里至少 `console.warn` 一条"协议 + 截断后的 URI + 错误类型"（注意不要打印完整密码）；或在 `ParseOutput` 层加一个 `{ nodes, dropped: [{line, reason}] }` 的返回结构供上层统计。CI 里可以拿这条断言"语料丢弃数为 0"。

### P2 带 UTF-8 BOM 的首行被丢弃

- 位置：`src/parsers/util.ts:69-74`（`getProtocol` 的 `^(.+?)://`）+ `src/parsers/index.ts:51-59`（`parseText` 只 `trim()`）
- 现象：订阅文件以 `\uFEFFvmess://...` 开头时，BOM 被并进 scheme，`parsers` 查不到 → 首行静默丢弃。`trim()` 不处理 BOM。Python 侧同样（`ref_parse.py` 的 `proto()`），但真实订阅里 BOM 并不罕见。
- 证据：
  ```bash
  node --input-type=module -e "
  import { parseText } from './src/parsers/index.ts';
  console.log(parseText('\uFEFFvless://11111111-1111-4111-8111-111111111111@1.2.3.4:443?type=tcp#BOM').length);
  "
  ```
  → `0`
- 建议修复：`parseText` 里 `line.replace(/^\uFEFF/, '')`，或 `getProtocol` 前先 strip BOM。

### P3 类型标注与真实返回不一致，`ss.parse` 靠 `as Parser` 断言蒙过去

- 位置：`src/parsers/types.ts:48-51`、`src/parsers/index.ts:16-31`（尤其 `:25` `ss.parse as Parser`）、`src/parsers/ss.ts:38/45/140/163/188`
- 现象：
  1. `types.ts:51` 的 `export type Parser = (uri: string) => ParseResult` **是死类型**——全仓库没有任何地方 import 它；`index.ts:16` 自己又定义了 `type Parser = (uri: string) => ParseOutput`。两个同名类型语义不同。
  2. `ss.ts:38` 的真实返回是 `ParseResult | [ProxyNode, ProxyNode]`，与 `types.ts` 的 `Parser` 不兼容，所以 `index.ts:25` 必须写 `ss.parse as Parser`。这个断言让"漏写 tuple 分支"这类错误失去编译期保护。
  3. `ss.ts:45` 用 `server: null as unknown as string` 绕开必填字段，`ss.ts:188` 再 `delete node.server`；按 TS 规则 `delete` 必填属性会报 TS2790。
  4. `ss.ts:140`/`:163` 把 `string` 赋给声明为 `number` 的 `server_port`，按 TS 规则报 TS2322（后来 `:166` 才 `firstInt` 转回来）。
  5. `wg.ts:36` 用 `(node.peers as Record<string, unknown>[])[0]`，因为 `peers` 只存在于索引签名里。
  - 说明：本机未装 `typescript`（`npx tsc` 不可用）、`npm test` 用 node 的 type-strip 也不做类型检查，**上述 3/4/5 的具体 TS 报错号未验证**；1/2 是 grep 事实。
- 证据：`grep -rn "Parser" src/parsers` 只有 `types.ts:51` 的定义与 `index.ts:16/18/33` 的自定义；`grep -c "splitUri\|stripBrackets" src/parsers/ss.ts` = 1（只有 import 行）。
- 建议修复：`types.ts` 删掉 `Parser`，改为 `export type ParseOutput = ProxyNode | ProxyNode[] | null` 并让 `index.ts` 复用它；`server`/`server_port` 在 shadow-tls 场景改为可选（`server?: string`）而不是 `null as unknown as string` + `delete`；`server_port` 解析时先落到局部 `string` 变量再 `firstInt` 赋值。**强烈建议给 CI 加一步 `tsc --noEmit`**（现在 `package.json` 没有任何 typecheck 脚本，`tsconfig.json` 的 `strict: true` 实际上没被执行过）。

### P3 死代码与无用导入

- 位置与现象（均 grep 验证）：
  | 位置 | 现象 |
  | --- | --- |
  | `src/parsers/util.ts:34-41` | `tryB64Decode` 全仓库无调用 |
  | `src/parsers/uri.ts:31-33` | `mergePathIntoNetloc` 无调用（各解析器都自己写 `p.netloc + p.path`） |
  | `src/parsers/ss.ts:3` | `splitUri`、`stripBrackets` 导入未使用（只用 `firstInt`） |
  | `src/parsers/wg.ts:2` | `parseQuery` 导入未使用（自己用 `new URLSearchParams` 重写了一遍） |
  | `src/parsers/tuic.ts:2` | `toInt` 导入未使用（只用 `firstInt`） |
  | `src/parsers/ss.ts:27` | `.replace(/\btrue\b/g, 'true')` 是自己替换自己的空操作（Python 那里是 `true→True` 给 `eval` 用，TS 用 `JSON.parse` 不需要） |
- 证据：`grep -rn "tryB64Decode\|mergePathIntoNetloc" src` 只命中定义行；`grep -c "splitUri\|stripBrackets" src/parsers/ss.ts` → 1。
- 建议修复：删掉上述死代码；`wg.ts` 改用 `parseQuery` 并把 `' ' → '+'` 的补偿逻辑挪进 `parseQuery`（否则每个协议都要记一遍这个坑）。

### P3 `genName` 用 `process.env.SB_DET` 做确定性开关，且带模块级可变 `seq`

- 位置：`src/parsers/util.ts:3-14`
- 现象：`let seq = 0` 是模块级状态，Workers 一个 isolate 内跨请求共享（并发下单次请求的 tag 可能不连续）；`process.env.SB_DET` 在 Worker 运行时的可用性依赖 `nodejs_compat`（`wrangler.toml` 里确实开了，但本仓库没有任何地方设置 `SB_DET`，`tests/` 也没设）→ **这个确定性开关目前是死代码**，只在本地手工调试时有用。
- 证据：`grep -rn "SB_DET" src tests scripts` 只命中 `util.ts:5`。
- 建议修复：改成显式参数（`genName(rng?)` 或 `parseText(text, {deterministic:true})`），别读 `process.env`；`seq` 挂到调用方的上下文对象里。

### P3 `ss.ts` 的 v2ray-plugin 两段分支逻辑重复 20 行，`amp > -1` / `else` 只差切片终点

- 位置：`src/parsers/ss.ts:76-95`
- 现象：`if (amp > -1) { ... } else { ... }` 两个分支内部完全相同，只有 `param.slice(start+13, amp)` 与 `param.slice(start+13)` 的差别，可以合并为 `param.slice(start+13, amp > -1 ? amp : undefined)`。同类问题：`:68` 与 `:96` 的 `param.slice(0, param.indexOf('?'))` 在"没有 `?`"时会退化成 `slice(0, -1)`，静默吃掉最后一个字符（Python 侧 `param[:param.find('?')]` 同病，属继承 bug）。
- 建议修复：抽 `sliceBetween(param, start, amp)`；`indexOf('?')` 结果先判 `>= 0`。

### P3 多处用朴素子串/正则做语义判断，容易误触发

- 位置与现象：
  - `src/parsers/ss.ts:52`：`param.includes('uot')` —— 整条 URI（含 tag）任意位置出现 `uot` 就打开 `udp_over_tcp`。`#uot-out` 这类 tag 会误开（实测见下），真实密码 base64 里也可能含 `uot`。
  - `src/parsers/ss.ts:98`：`plugin.replace(/true/g,'1')` 会把 `host=truehost.com` 里的 `true` 也替换掉。
  - `src/parsers/ss.ts:113`：`dataTail.includes('protocol')` 同理，任何含 `protocol` 的串都会进入 smux 分支。
  - 以上三条 Python 侧写法相同（`param.find('uot')` 等），属忠实继承。
- 证据：
  ```bash
  node --input-type=module -e "
  import { parseLine } from './src/parsers/index.ts';
  const b64=(s)=>Buffer.from(s).toString('base64');
  console.log(JSON.stringify(parseLine('ss://'+b64('aes-256-gcm:pw')+'@1.2.3.4:8388#uot-out')));
  "
  ```
  → 节点里出现 `"udp_over_tcp":{"enabled":true,"version":2}`，而这条 URI 并没有 `uot` 插件。
- 建议修复：判断对象限定在 query 段（`parseQuery(p.query)`）而不是整条 URI；`uot` 应匹配 `?uot=1` / `?plugin=...uot...` 这类明确形式。

### P3 重复 query 参数的处理偏离 Python（方向是对的，但需要写进契约）

- 位置：`src/parsers/util.ts:43-60`（`parseQuery` 返回 `string | string[]`，`asString` 取最后一个）
- 现象：`?sni=a.com&sni=b.com` 时 Python 的 `netquery['sni']` 是 **list**，会被直接塞进 `tls.server_name` → 生成非法配置；TS 取最后一个 `"b.com"` → 配置合法。`alpn` 同理（Python 直接 `AttributeError` 崩，TS 取最后一个）。另一例：vmess `"ps": "   "`，Python 产出 **空 tag**，TS 产出 `genName()_vmess`。
- 证据：`?sni=a.com&sni=b.com` 实测：Python `"server_name":["a.com","b.com"]`，TS `"server_name":"b.com"`；`?alpn=h2&alpn=http/1.1` 实测：Python 抛 `AttributeError: 'list' object has no attribute 'strip'`，TS `["http/1.1"]`。
- 建议修复：保持 TS 的行为，但在 `parseQuery` 的注释和 `types.ts` 里明确"多值取最后一个"的契约；`parity.ts` 对这类已知偏差建立白名单，别让它们淹没真正的回归。

### P3 语料与测试覆盖不足，`parity` 脚本不在 CI

- 位置：`tests/corpus.txt`（20 行）、`tests/parsers.test.ts:8-33`、`scripts/parity.ts`、`.github/workflows/deploy.yml`（只有 `npm test`）
- 现象：
  1. 语料只覆盖"标准写法"：**没有**一条 IPv6 字面量、没有一条 vmess `?query` 形式、没有 tag 带孤立 `%`、没有缺端口的链接、没有重复 tag、没有 smux/plugin 组合、没有 shadow-tls（只在 `parsers.test.ts:28-34` 里内联构造一次）—— 本报告 P0/P1 的 6 条问题在语料里全都触发不到。语料里唯一的 base64 socks（`dXNlcjpwdw==`，第 18 行）恰好带 `=` padding，正好绕开了 P1 那条的坏分支，于是"看起来是覆盖到了"。
  2. `tests/parsers.test.ts:11` 的 `assert.ok(nodes.length >= lines.length - 1)` 允许静默丢 1 行；`tests/parsers.test.ts:23-25` 的 ss 用例断言 `>= 2` 而语料里有 3 条 ss —— 丢一条也照样绿。
  3. `npm run parity` 是与 Python 版逐字段对照的唯一手段，但 CI 只跑 `npm test`，所以任何偏离 Python 的改动都不会被拦住（反向也成立：与 Python 一起错的 bug 也拦不住）。
- 证据：`npm test` → `pass 26 / fail 0`；`npm run parity` → `一致 20/20`；而本报告 97 条手工边界用例中有 23 条与 Python 输出不一致（另有 2 条"两边都丢掉但异常类型不同"、4 条"仅异常存在与否不同、节点结果相同"）。
- 建议修复：把 `parity` 与一组"期望值快照"测试并进 CI；`parsers.test.ts` 改为按行断言（每条语料必须有且仅有一个节点），并补上上面列出的 8 类边界用例。

---

## 附：与 Python 参考实现的字段级对照（本轮实测）

| 协议 | 语料(20条) | 语料外不一致 | 主要偏差 |
| --- | --- | --- | --- |
| vmess | 一致 | 6 条 | `?query` 形式全丢（P1，2 条用例）；缺 port → `server_port:null`（P0）；smux 缺 max → `null`（P0）；缺 id → `uuid:""`（P2）；`ps` 全空格 tag 不同（P3，TS 更合理） |
| vless | 一致 | 2 条 | userinfo 多冒号时 uuid 取"最后一个冒号之后"（P2）；重复 `sni` 时 Python 给 list、TS 取最后一个（P3，TS 更合理） |
| trojan | 一致 | 2 条 | tag 带孤立 `%` 整行丢（P1）；重复 `alpn` 时 Python 崩、TS 取最后一个（P3） |
| hysteria2 | 一致 | 2 条 | tag 带孤立 `%` 整行丢（P1）；`obfs` 缺 `obfs-password` 时 Python 崩、TS 补空串（P3） |
| hysteria | 一致 | 1 条 | 端口带后缀 `443x`：Python 崩，TS 宽容取 443（P3） |
| anytls | 一致 | 1 条 | 缺端口 → 取到 IP 首段的 `1`（P2；Python 直接丢该行） |
| tuic | 一致 | 0 条 | —（`disable_sni` 两段逻辑冗余但等价于 Python） |
| ss | 一致 | 3 条 | 明文 userinfo 含 `/` 整行丢（P1）；smux 缺 max → `null`（P0）；tag 带孤立 `%` 整行丢（P1）；另 IPv6 保留方括号（P2，双方一致） |
| wg | 一致 | 2 条 | 缺 `ip` → 无 address（P2）；多 `ip` → 第二段 IPv4 被加 `/128`（P2） |
| socks | 一致 | 1 条 | base64 凭据错位：username=base64 原文、password 丢失（P1） |
| http | 一致 | 0 条 | 明文 userinfo 两边都丢（P2，异常类型不同）；`http://` 恒开 TLS 双方一致（P2） |
| https | 一致 | 3 条 | 空 remark → 空 tag（P2）；decode 失败回退分支是否带 `path` 不同（P3）；URL-safe 无 padding 的 base64 被 TS 多接受一次（P3） |

（"一致"= 该协议在 20 条语料上与 Python 逐字段 JSON 相等；`npm run parity` 输出 `一致 20/20`。上表只统计**节点输出真的不同**的用例，另有 4 条（vless/trojan/hysteria/tuic 缺端口）是"两边都丢、只是 Python 抛异常"和 2 条"两边都丢、异常类型不同"。）

## 整体评价

解析层是这次移植里完成度最高的部分：12 个协议、每字段对着 `*.py` 逐行翻译，语料 20/20 与 Python 完全对齐，连上游那些奇怪写法（`uot` 子串判断、`plugin` 全串匹配、`chacha20-poly1305` 改名）都忠实保留了，`splitUri` 用一条正则顶掉 `urlparse` 也是干净的取舍。真正的问题几乎都出在"Python 的隐式语义在 TS 里被改变"这一处：`tool.b64Decode` 返回 **bytes**（可以不 decode，于是被当作异常探针用），`util.b64Decode` 返回 **字符串**且 fatal 解码，于是 ss 的探测逻辑和 Python 行为分叉；`int()`/`dict[...]` 抛异常被 Python 当成"这条不合法，丢"，`toInt()` 返回 NaN、`delete`/`??` 兜住却被当成"继续拼出半截节点"，最终把"丢弃"变成了"生成非法配置"。最该先修的是 P0 的 NaN 落库与 shadow-tls detour 串线，其次是 vmess `?query` 形式全丢（影响面最大）和 `unquote` 的孤立 `%`；这四条修完，线上"节点莫名少一半"和"配置加载失败"两类投诉基本能消掉。工程上建议立刻补两件事：CI 加 `tsc --noEmit`（`strict: true` 目前形同虚设，`ss.ts` 里字符串赋给 `server_port`、`delete` 必填字段这类错误没人拦），以及把 `npm run parity` 纳入 CI 并用快照测试锁定语料外行为。最后提醒一句：本报告的 P2 中有相当一部分（http 恒开 TLS、IPv6 不剥括号、缺端口取到 1、密码不解码）是**和 Python 一起错**的，修它们会破坏 parity，需要在 `parity.ts` 里显式建白名单，别让"对齐上游"变成拒绝修 bug 的理由。
