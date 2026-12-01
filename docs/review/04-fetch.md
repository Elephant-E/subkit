# 04 · 订阅抓取与格式识别层 深度审查

- 审查对象：`src/fetch/subfetch.ts`、`src/fetch/detect.ts`、`src/transform/from-mihomo.ts`，以及调用方 `src/server/router.ts` 的 `collectNodes` / `dedupeNodes`
- 代码基线：工作区当前状态（`git status` 显示 `src/server/router.ts` 有未提交修改、`tsconfig.json` 未跟踪，审查按工作区实际内容进行）
- 运行环境：Node v26.8.2（原生 TS 直跑，与 `npm test` 一致）；部署目标 Cloudflare Workers，`wrangler.toml` 中 `compatibility_date = "2026-07-09"`、`compatibility_flags = ["nodejs_compat"]`
- 审查方式：只读静态审查 + 本地可执行探针（Node 原生 `http`/`net` 起真实服务器，直接调用 `detect()` / `fromMihomoConfig()` / `fetchSubscription()` / `handleRequest()`）
- 约束遵守：未修改 `src/`、未执行 `git` 写操作、未 `npm install`；本次只新增本文件
- 探针脚本放在 `/tmp/subkit-probe/e1.mjs … e13.mjs`（临时文件，未入库）。需要复跑时按各条「证据」里的 heredoc 重建即可，导入路径指向本仓库

---

## 覆盖清单

| # | 审查点 | 结论 | 条目 |
|---|---|---|---|
| 1 | UA 链顺序 / 命中判定 / 失败重试 | 顺序与命中判定可用；`retries` 只对网络异常生效，对 5xx/403 不生效；失败路径 `attempts` 为空、`error` 丢 cause → 不可诊断 | P2-1、P3-2 |
| 2 | host 级 UA 缓存正确性与污染风险 | 键为 `URL.host`（含端口、不含协议、大小写已归一）；无上限、无 TTL、无负缓存；**用户传入的私有 UA 会被写进全局缓存并泄漏给其他请求** | P2-3 |
| 3 | AbortController 覆盖范围 | **没有覆盖响应体**：`clearTimeout` 在 `fetch` 返回后立即执行，`await resp.text()` 无任何超时 → 慢速 body 永久挂起 | P0-2 |
| 4 | 超时值 / 并发上限 | 单次 30s × 5 UA × 2 次尝试 = 单源最坏 300s，且无全局 deadline；`Promise.all` 无并发闸门，单源消耗 5~10 subrequest | P2-2 |
| 5 | detect 误判（HTML 嵌 JSON、伪 Clash、超大、二进制、gzip） | **文本含 `%` 直接抛 URIError 打崩整个请求**；sing-box outbound 数组被误判为 clash-yaml；`ssr://`/`snell://` 声明但不认识；二进制/无头 gzip 不嗅探 | P0-1、P1-7、P2-5、P2-6 |
| 6 | from-mihomo 字段映射 | `network: h2` 传输整体丢失、`network: http` 读错 opts、`v2ray-plugin` 丢弃、wireguard 字段错位、未知协议静默丢弃 | P1-3 ~ P1-6、P2-8、P2-9 |
| 7 | 节点去重（丢节点路径） | **按 `type` + `server` + `server_port` 去重，同机同端口不同参数（ws path/uuid）的节点被折叠** | P1-1 |
| 8 | 响应体读取异常 | `resp.text()` 抛错未捕获 → 整条 `/api/build`、`/sub` 500 | P1-2 |
| 9 | FETCH_PROXY 前缀拼接 | `encodeURIComponent` 用法正确；但前缀无格式校验，失败时无法区分「代理挂了」与「源站挂了」 | P2-7 |
| 10 | Workers 环境限制 | `User-Agent` 可设（文档级证据，未部署验证）；6 并发连接 / 50 subrequest 硬墙 / 无 subrequest 时长上限，代码均未适配 | P2-2、P2-4、P3-1、见「Workers 限制核对」 |

> 说明：凡标注 **未验证** 的结论只给出文档或代码依据，未在本机实测（主要是需要真实部署到 Workers 才能观测的部分）。

---

### P0-1 `detect()` 遇到含 `%` 的 200 响应体直接抛 URIError，整条请求 500

**位置**：`src/fetch/detect.ts:35`（`tryBase64` 内 `decodeURIComponent` 在 try 之外），放大器 `src/fetch/subfetch.ts:91`（`const d = detect(text)` 无 try/catch）→ `src/server/router.ts:60-65`（`Promise.all` 直接把异常抛给上层）

**现象**：`detect()` 在走到 base64 兜底分支时，先执行 `decodeURIComponent(text.trim())`，这一步在 `try` 块**外面**。任何非法百分号序列（裸 `%`、`%zz`、`%E4` 截断）都会抛 `URIError: URI malformed`。该异常一路穿过 `fetchSubscription` → `collectNodes` → `handleBuild`，整个请求 500；在 Workers 下就是 `Worker threw exception` / 1101。

订阅源返回「额度用尽」「100% 流量已用完」这类纯文本提示页、或返回二进制（PNG/gzip/HTML 片段）时**极容易命中**，因为二进制里 `0x25` 就是 `%`。

**证据**：

```bash
cd /Users/xiangchengjie/DSH/subkit
node --input-type=module -e "import {detect} from './src/fetch/detect.ts'; console.log(detect('Error: quota 100% exceeded').fmt)"
```
```
file:///Users/xiangchengjie/DSH/subkit/src/fetch/detect.ts:35
  const s = decodeURIComponent(text.trim());
            ^
URIError: URI malformed
    at decodeURIComponent (<anonymous>)
```

端到端（真实 HTTP 服务器返回 `200 + "Error: quota 100% exceeded"`，走 `POST /api/build`）：

```
--- A) 订阅返回纯文本含 % ---
UNCAUGHT -> URIError URI malformed （Workers 下即 500/1101，dev-server 下 500 internal error）
```

二进制同样中招（`/tmp/subkit-probe/e5.mjs` 第 7 项）：

```
--- 6) 二进制 PNG ---
THROW URIError URI malformed
--- 7) detect() 直接吃二进制（含 0x25 = "%"）---
THROW URIError URI malformed
```

**建议修复**：
1. `detect()` 整体加防线：`try { … } catch { return { fmt: FMT_UNKNOWN, text: body, nodes: [] } }`，任何识别异常都降级为 `unknown`，绝不外抛；
2. `tryBase64` 里把 `decodeURIComponent` 挪进 `try`，并且只在 `/%[0-9a-f]{2}/i.test(s)` 时才解码（base64 字母表本身不含 `%`，解码对 base64 毫无意义，只是给 URL-encoded 的订阅做兼容）；
3. 更根本：先做「像不像 base64」的快速校验（`/^[A-Za-z0-9+/=_\-\s]+$/` + 长度 %4），不通过就别进 `tryBase64`。

---

### P0-2 超时只覆盖到响应头，响应体读取没有超时，慢速 body 会永久挂起

**位置**：`src/fetch/subfetch.ts:71-72`（建 controller + timer）、`:79-81`（`finally { clearTimeout(timer) }`）、`:89`（`await resp.text()`）

**现象**：`fetch()` 只要返回了 `Response`（响应头到达），`finally` 就 `clearTimeout(timer)`，`controller` 再也不会被 abort。随后的 `await resp.text()` 完全裸奔。因此：

- 源站「先回 200 头，再慢慢吐 body / 永不结束」→ `fetchSubscription` 永不返回；
- 由于 `collectNodes` 用 `Promise.all` 等待所有源，**一个这样的源会把整条 `/api/build`、`/sub` 挂死**；
- Workers 官方明确「单个 subrequest 没有时长上限」，runtime 不会替你收尾，只有客户端断开才可能取消。

**证据**（本地服务器 `writeHead(200)` 后写一段就再也不 end，`timeoutMs=300`，外面等比 3000ms）：

```bash
cd /tmp/subkit-probe && node e2.mjs
```
```
--- 4) 超时覆盖 body?(timeoutMs=300) ---
after 3000 ms => false
```
（`false` = 3 秒内既没 resolve 也没 reject，说明 300ms 的 timeout 对 body 阶段完全无效。）

**建议修复**：把「超时」提升为「整轮交换的预算」，不要只包 `fetch`：

```ts
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), timeoutMs);
try {
  const resp = await fetch(target, { headers, signal: controller.signal, redirect: 'follow' });
  if (!resp.ok) { … }
  const text = await resp.text();      // 同一 signal 覆盖 body
  return proceed(text, resp);
} catch (err) { … }
finally { clearTimeout(timer); }
```

配套：`resp.text()` 也要能被打断（undici 会随 signal abort 抛 `AbortError`），并且给整个 `collectNodes` 再加一层总预算（`Promise.all` 外层 race 一个全局 deadline），保证最坏情况有上界。

---

### P1-1 `dedupeNodes` 按 `type|server|port` 去重，同机同端口不同参数的节点被静默折叠

**位置**：`src/server/router.ts:31`（`const key = \`${n.type}|${n.server}|${n.server_port}\``），在 `collectNodes` 出口 `:86` 调用

**现象**：去重键只有三元组，不含 `uuid`/`password`/`ws path`/`grpc service_name`/`sni`/`obfs` 等真正区分节点的字段。而「同一台 CDN 落地、同 443 端口、靠 ws path 或 SNI 区分」是国内机场最常见形态，多个节点会塌成 1 个。这是纯丢失，用户在输出里看不到任何告警（`failedSources` 为空）。

**证据**（3 个 ss 节点，同 `1.2.3.4:443`，密码不同、备注不同）：

```bash
cd /tmp/subkit-probe && node e4.mjs     # 见「B)」段
```
```
--- B) 同 host:port 不同参数的 3 个节点 ---
status 200 nodeCount 1 preview [{"tag":"node-a","type":"shadowsocks","server":"1.2.3.4"}]
```

**建议修复**：换成稳定指纹，覆盖真正决定连接行为的字段，例如

```ts
const key = JSON.stringify([n.type, n.server, n.server_port,
  n.uuid ?? n.password ?? '', n.tls?.server_name ?? '', n.tls?.reality?.public_key ?? '',
  n.transport?.type ?? '', (n.transport as any)?.path ?? (n.transport as any)?.service_name ?? '']);
```

或在 `dedupeNodes` 里返回 `{ nodes, dropped }` 并把 dropped 数带进 `failedDetail`，让丢弃可观测。

---

### P1-2 `resp.text()` 抛错未捕获，一个源 body 中断就 500

**位置**：`src/fetch/subfetch.ts:89`

**现象**：`try/catch` 只包住了 `fetch()`（`:74-78`），`await resp.text()` 在 try 之外。连接中途被 reset、`Content-Length` 与实际不符、body 解压失败时，`text()` 会 reject，异常直接穿出 `fetchSubscription`，整个 `collectNodes` 的 `Promise.all` reject。

**证据**（服务器发 `content-length: 5000` 但只写 1 行就 `socket.destroy()`）：

```bash
cd /tmp/subkit-probe && node e2.mjs
```
```
--- 5) body 中途断开 ---
THROW out of fetchSubscription: TypeError : terminated
```

**建议修复**：把 body 读取并入同一个 try（同 P0-2 的改法），失败时 `attempts.push({ ua, status: resp.status, size: 0, fmt: 'body-error' })` 并 `continue` 到下一个 UA，而不是整请求失败。

---

### P1-3 Clash 未知协议被静默丢弃，既无计数也无告警

**位置**：`src/transform/from-mihomo.ts:141-143`（`default: return null`）、`:146-153`（`fromMihomoConfig` 直接 `if (node) out.push(node)`）

**现象**：`ssr`、`hysteria`（v1）、`snell`、`ssh`、`mieru` 等 mihomo 支持但这里没映射的类型，被 `return null` 丢掉；`fromMihomoConfig` 不做任何统计。由于 `detect` 已经把它判成 `clash-yaml`（`USABLE`），`fetchSubscription` 返回 `ok: true`，路由不会把它记入 `failedSources`。结果：**用户订阅里有 40 个节点，输出 31 个，界面上一切正常**。

**证据**：

```bash
cd /tmp/subkit-probe && node e3.mjs
```
```
### 未知协议 hysteria v1 / snell / ssh: in=3 out=0
### mixed: 3 known + 2 unknown: in=5 out=3
```
端到端（Clash YAML：ss + vless + hysteria + ssh）：

```
--- C) Clash YAML 含未知协议（2 已知 + 2 未知）---
status 200 nodeCount 2 byType {"shadowsocks":1,"vless":1} failed []
```
（`failed: []` —— 没有任何地方提示丢了 2 个。）

**建议修复**：`fromMihomoConfig` 返回 `{ nodes, dropped: {type: count} }`（或第二返回值），把 `dropped` 冒泡到 `collectNodes` 的 `failedDetail`；`handleBuild` 响应里加 `warnings: ["2 个节点协议不受支持（hysteria×1, ssh×1）"]`。至少补上 `ssr` / `hysteria`(v1) 两个主流类型（v1 hysteria 的解析器 `src/parsers/hysteria.ts` 已存在，可直接复用 `auth-str`/`obfs`/`up`/`down`/`alpn` 映射）。

---

### P1-4 `network: h2` 传输完全丢失；`network: http` 读错 opts，host/path 也丢

**位置**：`src/transform/from-mihomo.ts:36-39`

```ts
if (net === 'http') {
  const opts = (p['h2-opts'] ?? {}) as AnyObj;   // ← 网络类型 http 却读 h2-opts
  return { type: 'http', host: opts.host as string | undefined, path: opts.path as string | undefined };
}
```

**现象**：mihomo 的约定是 `network: h2` ↔ `h2-opts`，`network: http` ↔ `http-opts`。当前代码：`h2` 落到 `return undefined`（传输整块丢），`http` 用 `h2-opts` 取值（真配置里是 `http-opts`，于是 `host`/`path` 全 undefined，只剩一个裸 `{type:'http'}`）。两类节点都会连不上，且表面上「字段都在」。

另外 `http-opts.headers.Host`（数组）完全没有映射，mihomo 的 `http-opts` 用 `headers` 而不是 `host`。

**证据**：

```bash
cd /tmp/subkit-probe && node e3.mjs
```
```
### h2 传输（mihomo 标准写法 network: h2 + h2-opts）: in=1 out=1
    {"tag":"h2-node","type":"vless",...,"tls":{"enabled":true}}          ← 无 transport
### network: http + http-opts（mihomo 标准写法）: in=1 out=1
    {"tag":"http-node","type":"vless",...,"transport":{"type":"http"}}   ← host/path 丢失
```

**建议修复**：

```ts
if (net === 'h2') {
  const o = (p['h2-opts'] ?? {}) as AnyObj;
  const host = Array.isArray(o.host) ? o.host[0] : (o.host as string | undefined);
  const path = Array.isArray(o.path) ? o.path[0] : (o.path as string | undefined);
  return { type: 'http', host, path };
}
if (net === 'http') {
  const o = (p['http-opts'] ?? {}) as AnyObj;
  const host = Array.isArray(o.host) ? o.host[0] : (o.host as string | undefined);
  const headers = (o.headers ?? {}) as Record<string, string | string[]>;
  return { type: 'http', host, path: Array.isArray(o.path) ? o.path[0] : (o.path as string | undefined), headers: flatten(headers) };
}
```
顺带补 `network: httpupgrade`（`http-upgrade-opts`）——IR 里 `Transport` 已经有这个分支（`src/parsers/types.ts:26`），只是转换层没产出。

---

### P1-5 ss 只映射 `obfs` 一种插件，`v2ray-plugin` 等静默丢弃

**位置**：`src/transform/from-mihomo.ts:59-63`

**现象**：只有 `p.plugin === 'obfs'` 才写 `plugin/plugin_opts`；`v2ray-plugin`（机场最常用的 ws 混淆）、`shadow-tls`、`restls`、`kcptun` 全部丢弃。而渲染层 `src/render/mihomo.ts:96-99` 明明已经支持 `plugin === 'v2ray-plugin'` 回写——**IR 里永远不会出现这个值**，等于该分支是死代码。丢插件后节点会退化成裸 ss 直连，必然失败。

**证据**：

```bash
cd /Users/xiangchengjie/DSH/subkit && node --input-type=module -e "
import {fromMihomoConfig} from './src/transform/from-mihomo.ts';
console.log(JSON.stringify(fromMihomoConfig({proxies:[
 {name:'ssv2',type:'ss',server:'v',port:443,cipher:'aes-128-gcm',password:'p',plugin:'v2ray-plugin','plugin-opts':{mode:'websocket',tls:true}}]})));
"
```
```
[{"tag":"ssv2","type":"shadowsocks","server":"v","server_port":443,"method":"aes-128-gcm","password":"p"}]
```
（`plugin` / `plugin-opts` 全无。）对照：`plugin: obfs` 的往返是正常的（`/tmp/subkit-probe/e11.mjs`，mihomo 侧输出 `plugin: obfs` + `plugin-opts`）。

**建议修复**：按 SIP003 规则统一写 `plugin` + `plugin_opts` 字符串（IR 已是这个约定，`src/render/mihomo.ts:46-53` 的 `ssPluginOpts` 会解析回 map）：

```ts
const pluginMap: Record<string, string> = { obfs: 'obfs-local', 'v2ray-plugin': 'v2ray-plugin', 'shadow-tls': 'shadow-tls', restls: 'restls' };
if (p.plugin) {
  base.plugin = pluginMap[String(p.plugin)] ?? String(p.plugin);
  base.plugin_opts = new URLSearchParams(flattenOpts(p['plugin-opts']).map(([k, v]) => [k, v])).toString().replace(/&/g, ';');
}
```
注意 `v2ray-plugin` 的 `tls: true` 要落成 `tls` 键而不是 `mode`。

---

### P1-6 wireguard 字段整体错位，两个渲染器都取不到值

**位置**：`src/transform/from-mihomo.ts:134-140`（`base.peers = p.peers` 原样透传、`base.address = p.ip` 直接塞字符串）

**现象**：IR 的 wireguard 约定（见 `src/parsers/wg.ts:24-46`）是
`peers: [{ address, port, public_key, allowed_ips, persistent_keepalive_interval }]` + `address: string[]`。
而 Clash 是 `peers: [{ server, port, public-key, allowed-ips }]` + `ip: "10.0.0.2/32"`。当前原样透传，于是：

- `src/render/mihomo.ts:160-162` 读 `peer.address` → 得到 `undefined` → `server: ""` → 输出非法节点；
- `src/render/singbox.ts:122-131` 只做 `server→address`、`server_port→port` 的重命名，`public-key` 仍是横杠命名 → sing-box 不认识；
- `address: "10.0.0.2/32"`（字符串）在两个渲染器里都要求数组（`Array.isArray(node.address)`）→ 本地地址丢失。

**证据**：

```bash
cd /Users/xiangchengjie/DSH/subkit && node --input-type=module -e "
import {fromMihomoConfig} from './src/transform/from-mihomo.ts';
console.log(JSON.stringify(fromMihomoConfig({proxies:[
 {name:'wg',type:'wireguard',server:'w',port:51820,ip:'10.0.0.2/32','private-key':'k',
  peers:[{server:'w',port:51820,'public-key':'P','allowed-ips':['0.0.0.0/0']}]}]})));
"
```
```
[{"tag":"wg","type":"wireguard","server":"w","server_port":51820,"private_key":"k",
  "peers":[{"server":"w","port":51820,"public-key":"P","allowed-ips":["0.0.0.0/0"]}],
  "address":"10.0.0.2/32"}]
```
（`peers[0].address` 不存在 → mihomo 渲染出 `server: ""`；`address` 是字符串而非数组。）

**建议修复**：显式规范化

```ts
case 'wireguard': {
  base.private_key = p['private-key'];
  base.peers = ((p.peers ?? []) as AnyObj[]).map((peer) => ({
    address: String(peer.server ?? ''),
    port: Number(peer.port ?? 51820),
    public_key: peer['public-key'] ? String(peer['public-key']) : undefined,
    pre_shared_key: peer['pre-shared-key'] ? String(peer['pre-shared-key']) : undefined,
    allowed_ips: (peer['allowed-ips'] as string[]) ?? ['0.0.0.0/0'],
    reserved: peer.reserved,
    persistent_keepalive_interval: 30,
  }));
  const ips = String(p.ip ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    .map((s) => (s.includes('/') ? s : `${s}/32`));
  if (ips.length) base.address = ips;
  if (p.mtu) base.mtu = Number(p.mtu);
  return base;
}
```

---

### P1-7 sing-box outbound **数组**被误判成 clash-yaml，节点全丢

**位置**：`src/fetch/detect.ts:64-70`（数组分支一律 `return { fmt: FMT_CLASH, nodes: fromMihomoConfig({ proxies: data }) }`）

**现象**：判定条件只是「数组、元素是对象、含 `server` 或 `type` 键」。sing-box 的 outbound 数组天然满足（每个都有 `type`），于是被送进 `fromMihomoConfig`；而 `fromMihomoProxy` 只认 `p.port`（`from-mihomo.ts:50`），sing-box 用的是 `server_port` → `server_port = 0` → `:52` 判空全部 `return null`。结果：**fmt 是 `clash-yaml`（USABLE），节点数是 0**，路由侧只看到一个「有内容但解析不出节点」的失败源，无法定位原因。

**证据**：

```bash
cd /tmp/subkit-probe && node e3.mjs
```
```
### 数组形式 sing-box outbounds 传入 detect
   fmt= clash-yaml nodes= 0 []
   包在 {proxies:[...]} 下 fmt= clash-yaml nodes= 0 []
```

**建议修复**：数组分支里做形状判别——元素含 `server_port` 且含 `type` 时走 sing-box 路径（复用 `:73-79` 的逻辑），含 `port` 且含 `name` 时走 Clash 路径；两者都不匹配时返回 `null` 让上层继续 base64 探测，而不是硬判成 Clash。

---

### P2-1 `retries` 只对网络异常生效；5xx/403 不重试，失败侧又丢失全部细节

**位置**：`src/fetch/subfetch.ts:70`（`for i < retries`）、`:76-78`（异常 `continue`）、`:83-86`（非 200 `break`）、`:77`（`lastError = name: message`）

**现象**：
1. 只有 `fetch()` reject 才重试；503/429/403 一律 `break` 换下一个 UA。`retries=2` 语义上像「重试 2 次」，实际是「总共 2 次」，且对服务端错误完全不生效；
2. 异常路径**不写 `attempts`**，所以「全都网络失败」时 `attempts` 是空数组，报告里没有任何 UA/耗时线索；
3. `lastError` 只保留 `err.name: err.message`，undici 的真实原因在 `err.cause` 里（`ECONNREFUSED`/`ENOTFOUND`/`ENETUNREACH`），全被吞掉。

**证据**：

```bash
cd /tmp/subkit-probe && node e2.mjs   # 503 源
```
```
--- 2) 503 ---
attempts= [{"ua":"v2rayN/6.31","status":503,...}, ... 共 5 条] error= undefined
server hit count for /sub-5xx = 5 (UA 链长度 5，若按 retries=2 重试应 >5)
```
```bash
cd /tmp/subkit-probe && node e8.mjs   # 立刻断连的源
```
```
ok= false | attempts 条数 = 0 | error = TypeError: fetch failed
实际建立连接数（≈ subrequest 数）= 10
```
端到端（`https://127.0.0.1:1/none`）：

```
"failedDetail":[{"url":"https://127.0.0.1:1/none","attempts":[],"error":"TypeError: fetch failed"}]
```

**建议修复**：异常分支也 `attempts.push({ ua, status: 0, size: 0, fmt: 'net-error' })`；`lastError` 拼上 `(err.cause as any)?.code`；把 `retries` 改成「额外重试次数」并对 429/502/503/504 做有退避的重试（`setTimeout(300 * 2 ** i)`），对 4xx 恒定失败立即放弃（省 subrequest）。

---

### P2-2 并发无闸门、无全局 deadline，单源消耗 5~10 subrequest

**位置**：`src/server/router.ts:60-65`（`Promise.all(remote.map(...))`）、`:62`（`{ verbose: false }`，不透传任何预算）、`src/fetch/subfetch.ts:55-57`（默认 30s / 2 次）

**现象**：
- 源数量用户可控（`splitSources` 只按行切，无上限），`Promise.all` 一次性全发；
- 每个源要过 5 个 UA，网络失败再 ×2 → **单源最多 10 个 subrequest**；
- 单源最坏耗时 5 UA × 2 次 × 30s = 300s，且（P0-2）body 无超时 → 无上界；
- Workers 免费层 **50 subrequest/请求**、**6 条并发出站连接**是硬墙。10 个坏源就能打满预算，抛 `Too many subrequests`，而该异常又被当成普通网络错误吞进 `lastError`。

**证据**：subrequest 计数见 P2-1 的 `e8.mjs` 输出（网络失败源 10 次、HTTP 失败源 5 次）。Workers 限制引自官方文档：Subrequests 免费 50 / 付费默认 10,000；**Simultaneous outgoing connections/request = 6**（[Limits](https://developers.cloudflare.com/workers/platform/limits/)）。

**建议修复**：加一个 `mapLimit(remote, 4, fn)` 小工具（4 < 6，留余量给 KV/其他 fetch），并把预算显式传下去：`fetchSubscription(src, { timeoutMs: 8000, retries: 1 })`；`collectNodes` 外层套整体 deadline（如 20s，超时的源记 `failedSources` 并返回部分结果而不是整体失败）。同时给 `splitSources` 加数量上限（如 30）。

---

### P2-3 UA 缓存：无上限、无 TTL、无负缓存，且会把用户传入的私有 UA 泄漏给其他请求

**位置**：`src/fetch/subfetch.ts:28`（`const uaCache = new Map<string, string>()`）、`:59`（读）、`:95`（`if (host) uaCache.set(host, ua)`）

**现象**：
1. **键语义**：`hostOf` 用 `new URL(url).host` → 含端口、**不含协议**、大小写已由 URL 归一。所以 `http://h/x` 与 `https://h/x` 共用一个键（同主机不同协议的订阅会被错误地串味），端口倒是区分了；
2. **污染**：`uaCache.set` 无条件写，包括来自 `options.uaList` 的**调用方私有 UA**。模块级 Map 在同一 isolate 内跨请求共享 → A 用户的私有 UA 会被当作 B 用户对同一 host 的首选 UA 发出去。同一 host 承载多个不同订阅（`raw.githubusercontent.com`、短链、公共订阅托管）时最明显；
3. **无上限/无 TTL/无负缓存**：`Map` 只增不删，长驻 isolate 里是缓慢内存泄漏；且只缓存成功，坏源每次请求都要重跑整条 5 UA 链。

**证据**：

```bash
cd /tmp/subkit-probe && node e7.mjs
```
```
A) uaList 命中: true UserA-private-UA/9
B) 同 host 的另一个订阅，实际发出的第一个 UA = "UserA-private-UA/9"
   全部请求: ["/b <- UserA-private-UA/9"]
```

**建议修复**：键改为 `scheme + '//' + host`（或直接用 `origin`）；只缓存「默认链」里命中的 UA（`if (!options.uaList) cache.set(...)`）；加容量上限（如 256，超出按插入序淘汰）与 TTL（如 10 分钟）；再补一个短 TTL 的失败标记，避免坏 host 每轮重打 5 次。

---

### P2-4 响应体无大小上限；detect 对大 body 有 5× 重复成本

**位置**：`src/fetch/subfetch.ts:89`（`await resp.text()` 全量入内存）、`:91`（每个 UA 都重新 `detect` 一次同样的 body）

**现象**：
- 没有任何 `Content-Length` 预检或流式截断。Workers 内存上限 128MB，一个 100MB 的「订阅」直接把 isolate 打爆（OOM 后整个 Worker 报 1102）；
- UA 链是「同 body 反复识别」：一个 `unknown` 格式的源会被 `detect` 5 次。2MB 无特征文本单次 `detect` 已 173ms（见下），5 次就是 ~865ms CPU。Workers 免费层 CPU 只有 10ms。

**证据**（`/tmp/subkit-probe/e6.mjs`，Node 26 本机）：

```
明文 uri-list 2000 行 (120KB)                          0.4 ms
明文 uri-list 20000 行 (1239KB)                        1.7 ms
base64 2000 行 (160KB)                              10.4 ms
base64 20000 行 (1652KB)                            78.4 ms
纯文本无特征 2MB                                      173.5 ms
```
（2MB 无特征文本的 173ms 主要花在 `structured()` 里对 2MB 文本跑 YAML 解析——`src/fetch/detect.ts:57`。）

**建议修复**：读取时用 `resp.body` 流式累计，超过 `MAX_BODY`（如 8MB）即 abort 并记 `fmt: 'too-large'`；先看 `content-length` 提前拒绝；`detect` 结果按「本轮 body 的哈希」缓存一次，避免 5 次重复；`structured()` 前加廉价前置条件（`/^\s*[[{]/` 或 `/^\s*(proxies|outbounds)\s*:/m`），不满足就别 YAML 解析整份文本。

---

### P2-5 二进制 / 无 `Content-Encoding` 的 gzip 不嗅探，`Content-Type` 完全没用上

**位置**：`src/fetch/detect.ts:86-108`（纯文本启发）、`src/fetch/subfetch.ts:88-91`（`userinfo` 取了，`content-type` 没取）

**现象**：
- 带 `Content-Encoding: gzip` 的响应由 runtime 自动解压，正常（已验证）；
- 但很多订阅站直接给 `.yaml.gz` 文件（`Content-Type: application/gzip`，**无** `Content-Encoding`）。此时 `resp.text()` 得到乱码 → `detect` 返回 `unknown` → 5 个 UA 各试一遍全失败。代码里没有 magic byte（`1f 8b`）嗅探；
- `Content-Type` 拿都没拿，`text/html` + 长 body 这种明显不是订阅的响应也要走完 5 UA 链。

**证据**：

```bash
cd /tmp/subkit-probe && node e5.mjs
```
```
--- 4) gzip（Content-Encoding 正确）---
ok= true fmt= uri-list nodes= 0 undefined
--- 5) gzip 文件但无 Content-Encoding ---
ok= false fmt= unknown attempts= [[200,"unknown"],[200,"unknown"],[200,"unknown"],[200,"unknown"],[200,"unknown"]]
```

**建议修复**：`resp.arrayBuffer()` 拿字节，先看前两字节：`0x1f 0x8b` → `DecompressionStream('gzip')` 解压后再 `detect`；`0x89 0x50 0x4e 0x47`/`0x50 0x4b` 等直接判 `unknown` 并跳过后续 UA；同时用 `content-type` 做短路（`text/html` 且 body 无节点特征 → 直接放弃这条 UA）。

---

### P2-6 `SCHEMES` 里 `ssr://`、`snell://` 有声明、无解析器

**位置**：`src/fetch/detect.ts:14-18`（`SCHEMES`）对照 `src/parsers/index.ts:21-33`（注册表）与 `src/parsers/util.ts:62-67`（别名表）

**现象**：`SCHEMES` 列了 `ssr://`、`snell://`，但 `parsers` 注册表里没有 `ssr`、`snell`，别名表也没映射。于是含这两种链接的订阅被判成 `uri-list`（USABLE），`parseText` 逐行解析时静默返回 `[]`。混合订阅里这些节点凭空消失，且因为 `fmt` 是 `uri-list`、`nodes` 非空，路由不会把它们记进 `failedSources`。

**证据**：

```bash
cd /tmp/subkit-probe && node e12.mjs
```
```
detect fmt= uri-list
parseText 得到 1 个节点: [ 'ok/shadowsocks' ]
→ 3 行输入，ssr 与 snell 被静默丢弃
```

**建议修复**：`SCHEMES` 与注册表保持单一事实来源——从 `parsers` 的 key 派生 `SCHEMES`（避免今后再加协议时两处不同步）；`parseText` 返回 `{ nodes, unsupported: {proto: count} }` 并冒泡告警。若短期不实现 `ssr`/`snell`，先从 `SCHEMES` 移除（判成 `unknown` 至少会让用户看到「格式不认识」而不是「节点少了」）。

---

### P2-7 FETCH_PROXY：编码用法正确，但前缀无校验、失败不可诊断

**位置**：`src/fetch/subfetch.ts:35-37`（`fetchProxy + encodeURIComponent(url)`）、`:31-33`（`setFetchProxy`）

**现象**：
- `encodeURIComponent(url)` 的用法**正确**——完整 URL（含 `?a=1&b=2`）被整体编码，代理侧 `?url=` 能拿到原始串（已验证）；
- 但前缀不做任何校验/归一：写成 `https://proxy.example/fetch`（缺 `?url=` 或 `/`）会拼出 `.../fetchhttps%3A%2F%2F...`，结果是 404/400，而 `attempts` 里只看到 `http-404`，完全看不出是 FETCH_PROXY 配错了；
- 代理自身故障（502/504）与源站故障在 `attempts`/`error` 里没有任何区分；
- `fetchProxy` 是模块级可变状态，每个请求入口 `handleRequest` 都调一次 `setFetchProxy(env.FETCH_PROXY)`（`src/server/router.ts:495`），并发下靠「env 不变」这个假设兜着。

**证据**：

```bash
cd /tmp/subkit-probe && node e5.mjs
```
```
--- 1) FETCH_PROXY 前缀带 ?url= ---
ok= true fmt= uri-list nodes= 0
代理收到的原始 path = "/proxy?url=https%3A%2F%2Fsub.example.com%2Fapi%3Ftoken%3Da%26x%3D1"

--- 2) 前缀缺分隔符（只写到路径 /proxy）---
ok= false attempts= [{"ua":"v2rayN/6.31","status":404,...},{"ua":"clash.meta","status":404,...}]
代理收到的原始 path = "/proxyhttps%3A%2F%2Fsub.example.com%2Fs%3Fx%3D1"

--- 3) 代理自身 502 ---
ok= false error= undefined attempts= ["http-502","http-502","http-502","http-502","http-502"]
```

**建议修复**：`setFetchProxy` 里做一次结构校验（要求含 `?`+`=` 或 `{url}` 占位符）：支持 `https://p/?url=` 与 `https://p/{url}` 两种风格，不合法直接忽略并记一条 warn（否则一个错字符会让所有订阅 404）；`FetchResult` 增加 `proxied: boolean`，`attempts` 的 `fmt` 在代理模式下标注 `proxy-502`，并在 `failedDetail` 里回显「已启用 FETCH_PROXY，前缀 = …」，让用户一眼分辨是代理还是源站。

---

### P2-8 hysteria2 的 `up`/`down` 直接 `Number()`，"100 Mbps" → NaN → sing-box 输出 `null`

**位置**：`src/transform/from-mihomo.ts:99-100`

**现象**：mihomo 的 `up`/`down` 接受 `"100 Mbps"`、`"1 Gbps"` 这类带单位写法。`Number("100 Mbps")` = `NaN`，IR 里 `up_mbps: NaN`；`JSON.stringify` 把 NaN 变 `null`，于是生成的 sing-box 配置里出现 `"up_mbps": null`（类型非法，sing-box 解析会报错）；mihomo 侧则因为 `if (node.up_mbps)` 为假而静默丢掉带宽提示。

**证据**（`/tmp/subkit-probe/e10.mjs`，Clash 源 `up: '100 Mbps'`）：

```
{
 "tag": "hy2", "type": "hysteria2", ..., "up_mbps": null, "down_mbps": null
}
```

**建议修复**：写个 `parseBandwidth()`：`/^([\d.]+)\s*(bps|kbps|mbps|gbps)?$/i` → 归一为 Mbps，非法则 `undefined`（不是 NaN），并且渲染前统一剔除 `undefined`/`NaN`。

---

### P2-9 reality 缺 `public-key` 时输出空串，生成非法配置

**位置**：`src/transform/from-mihomo.ts:14-21`（`public_key: String(reality['public-key'] ?? '')`）

**现象**：没有 `public-key` 的节（残缺配置、`reality-opts` 只写了 `short-id`）会产出 `reality: { enabled: true, public_key: '' }`，渲染层再写回 `public-key: ""`。mihomo 对空 public-key 会直接报错或导致握手失败，一个坏节点可以拖垮整份配置。

**证据**：

```
clash → IR: {"tls":{"enabled":true,"reality":{"enabled":true,"public_key":"","short_id":"ab"}}}
mihomo 渲染: reality-opts:\n  public-key: ""\n  short-id: ab
```

**建议修复**：`public-key` 为空时不要产出 `reality`（或整节点 `return null` 并计入 dropped）；同理校验 `public_key` 长度（x25519 的 base64url，32 字节 → 43~44 字符）。

---

### P2-10 sing-box 的 wireguard `endpoints` 完全识别不到

**位置**：`src/fetch/detect.ts:73-79`

**现象**：sing-box ≥1.11 把 wireguard 放到顶层 `endpoints`，`outbounds` 里只有 selector。当前只认 `outbounds`，`endpoints` 里的节点全丢；而且过滤条件 `o.server && o.server_port` 本身就会把 wireguard（无 `server` 字段，只有 `peers[].address`）滤掉。

**证据**：

```
### singbox endpoints only → fmt=unknown nodes=0
```

**建议修复**：`structured()` 里同时识别 `obj.endpoints`（`fmt: FMT_SINGBOX`），并把过滤条件从「必须有 server」放宽为「有 server 或（type=wireguard 且 peers 非空）」。

---

### P3-1 UA 链顺序与目标内核无关，且命中即停（可能拿到更差的格式）

**位置**：`src/fetch/subfetch.ts:4-12`、`:62`

**现象**：顺序固定为 `调用方 UA → 缓存 UA → v2rayN → clash.meta → sing-box → Shadowrocket → 浏览器`，与「最终要渲染成 mihomo 还是 sing-box」无关。对同时提供多格式的机场，`v2rayN` 先命中就意味着拿到 base64 uri-list，而不是信息更全的 clash-yaml——而目标内核可能是 mihomo。另外 `BROWSER_UA` 没有配 cookie jar，对「登录页/需要 cookie」的场景帮助有限，只是多打一次。

**证据**（同一源：`v2rayN` → base64，`clash.meta` → clash-yaml；实际只发了 1 个请求就停在 base64）：

```bash
cd /tmp/subkit-probe && node e13.mjs
```
```
目标内核无关，固定顺序 -> 命中 UA = v2rayN/6.31 | fmt = base64
attempts = [["v2rayN/6.31","base64"]]
```

**建议修复**：`fetchSubscription(url, { preferCore: 'mihomo' | 'singbox' })`，把对应 UA 提到队首（`clash.meta` / `sing-box`）；命中 `uri-list` 但响应头暗示有更丰富格式时，可选地把 `clash.meta` 再试一次（有成本，建议做成开关）。

---

### P3-2 `Attempt.size` 是 UTF-16 长度，不是字节

**位置**：`src/fetch/subfetch.ts:92`（`size: text.length`）

**现象**：中文/emoji 内容会低报体积；同名 `size` 在非 200 分支恒为 0，语义不一致，排查「是不是被截断」时会误导。

**证据**：

```bash
cd /tmp/subkit-probe && node e13.mjs
```
```
中文 body: text.length = 46 | Buffer.byteLength = 58
```

**建议修复**：改名 `chars`，或改用 `byteLength`（读 `arrayBuffer` 时本来就有）；非 200 分支记 `content-length` 头值。

---

### P3-3 `verbose` 只有 `console.log`，线上入口把它硬编码关掉；成功路径的尝试链不可观测

**位置**：`src/fetch/subfetch.ts:90`、`:96`、`:103-107`；调用方 `src/server/router.ts:62` 硬编码 `verbose: false`

**现象**：线上无法按需打开诊断（Workers 里 `console.log` 也要手动 tail）。`attempts` 已经结构化了，但只在失败时进 `failedDetail`，成功路径的尝试链完全不可见——排查「为什么这个源走了浏览器 UA」「是不是被 403 挡了」只能靠猜。`pipeline.ts:35` 虽然能把 `fetchOptions` 透传下去，但 `build()` 的唯一调用方（`router.ts:164`）没传第二个参数，这条通道实际是死的。

**证据**：

```bash
cd /Users/xiangchengjie/DSH/subkit && grep -n "verbose" src/fetch/subfetch.ts src/server/router.ts
```
```
src/fetch/subfetch.ts:43:  verbose?: boolean;
src/fetch/subfetch.ts:57:  const verbose = options.verbose ?? false;
src/fetch/subfetch.ts:90:      if (verbose) console.log(`  ${ua} -> ${resp.status} ${text.length}B`);
src/fetch/subfetch.ts:96:        if (verbose) console.log(`fetch ok: ua=${ua} fmt=${d.fmt} ${text.length}B`);
src/fetch/subfetch.ts:103:  if (verbose) {
src/server/router.ts:62:      const r = await fetchSubscription(src, { verbose: false });
```

**建议修复**：`FetchResult` 始终返回 `attempts`；在 `/api/build` 响应里加 `diagnostics`（可被 query 开关控制，如 `?debug=1`）；日志改成结构化 `console.log(JSON.stringify({evt:'fetch', url, ua, status, fmt}))` 便于 Workers Logs 过滤。

---

### P3-4 `setFetchProxy` 是模块级可变状态，每请求写入

**位置**：`src/fetch/subfetch.ts:29-33`、`src/server/router.ts:495`

**现象**：在 Workers 里 `env` 恒定，问题不大；但 `src/dev-server.ts` / 未来多租户场景下，同一进程内并发请求会互相覆盖这个全局量。属于设计味道，不是当前 bug。

**证据**：

```bash
cd /Users/xiangchengjie/DSH/subkit && grep -n "let fetchProxy\|setFetchProxy(env" src/fetch/subfetch.ts src/server/router.ts
```
```
src/fetch/subfetch.ts:29:let fetchProxy: string | null = null;
src/server/router.ts:495:  setFetchProxy(env.FETCH_PROXY);
```
（`handleRequest` 每个请求入口都写一次全局量；`targetOf`/`fetchSubscription` 读的是最后一次写入的值。）

**建议修复**：改成显式参数（`fetchSubscription(url, { proxy })`），或放进 `FetchOptions` 由 `collectNodes` 从 `env` 读一次传入，彻底去掉模块级可变状态。

---

### P3-5 `timeoutMs` / `retries` / `uaList` 三个选项目前没有任何调用方传入

**位置**：`src/fetch/subfetch.ts:39-44` 定义；`src/server/router.ts:62`、`src/pipeline.ts:35` 调用处都不传

**现象**：`uaList` 是死参数（唯一能设置它的路径没被使用），`timeoutMs`/`retries` 实际永远是 30s/2。上面 P2-2、P0-2 的预算问题因此无法通过现有 API 调整。

**证据**：

```bash
cd /Users/xiangchengjie/DSH/subkit && grep -rn "fetchSubscription(" src/ | grep -v "export async function"
```
```
src/pipeline.ts:35:  const r = await fetchSubscription(input.url, fetchOptions);
src/server/router.ts:62:      const r = await fetchSubscription(src, { verbose: false });
```
（`build()` 的唯一调用方 `router.ts:164` 不传 `fetchOptions`，故 `pipeline` 那行实际收到 `undefined`。）

**建议修复**：接上（P2-2 的方案），或删掉死参数避免误导。

---

### P3-6 vmess 的 `packet_encoding` 硬编码 `xudp`

**位置**：`src/transform/from-mihomo.ts:70`

**现象**：mihomo 的 vmess 有 `packet-encoding`（`packetaddr` / `xudp`）与 `xudp: true` 两个来源，这里无视配置一律写 `xudp`。老服务端（无 xudp 支持）可能因此握手失败。

**证据**（源配置写的是 `packet-encoding: packetaddr`）：

```bash
cd /Users/xiangchengjie/DSH/subkit && node --input-type=module -e "
import {fromMihomoConfig} from './src/transform/from-mihomo.ts';
console.log(JSON.stringify(fromMihomoConfig({proxies:[{name:'v',type:'vmess',server:'s',port:443,uuid:'u','packet-encoding':'packetaddr'}]})[0]));
"
```
```
{"tag":"v","type":"vmess","server":"s","server_port":443,"uuid":"u","alter_id":0,"security":"auto","packet_encoding":"xudp"}
```

**建议修复**：`base.packet_encoding = String(p['packet-encoding'] ?? (p.xudp ? 'xudp' : '')) || undefined`，读不到就不写。

---

### P3-7 Clash 字段类型未归一（`password`/`uuid` 可能是数字或布尔）

**位置**：`src/transform/from-mihomo.ts:57-58`、`:67`、`:87`、`:95`、`:105`

**现象**：YAML 里 `password: 12345678` 会解析成 number，IR 原样保留，渲染出的 mihomo YAML 是 `password: 12345678`（int）。Go 侧 `yaml.Unmarshal` 到 string 字段会失败或得到空值，表现为节点静默不可用。`uuid`、`method`、`sni`、`flow` 同理。

**证据**：

```bash
cd /Users/xiangchengjie/DSH/subkit && node --input-type=module -e "
import {fromMihomoConfig} from './src/transform/from-mihomo.ts';
const [n]=fromMihomoConfig({proxies:[{name:'a',type:'trojan',server:'s.example',port:443,password:12345678}]});
console.log('password typeof =', typeof n.password, JSON.stringify(n));
"
```
```
password typeof = number {"tag":"a","type":"trojan","server":"s.example","server_port":443,"password":12345678,"tls":{"enabled":true}}
```

**建议修复**：`password` / `uuid` / `method` / `flow` / `sni` 等一律 `String(...)`，并对 `true`/`false`/`null` 做排除。

---

## 附：Workers 环境限制核对

| 限制 | 官方值 | 代码现状 | 判断 |
|---|---|---|---|
| `User-Agent` 可否设置 | Workers 对请求头限制很少，官方明确「Compared to browsers, Cloudflare Workers imposes very few restrictions on what headers you are allowed to send」（[Request](https://developers.cloudflare.com/workers/runtime-apis/request/)） | `subfetch.ts:75` 直接设 `headers: {'User-Agent': ua}`，与本机 Node 行为一致（`e7.mjs` 实测服务端收到不同 UA） | 可设，**未部署验证**（无法在本机连真实 Workers 复现；建议上线后用 `httpbin.org/headers` 做一次冒烟） |
| 单 subrequest 时长 | 「There is no set time limit on individual subrequests」（[Limits](https://developers.cloudflare.com/workers/platform/limits/)） | 只靠 `AbortController`，且不覆盖 body | **不达标**，见 P0-2：runtime 不会兜底 |
| subrequest 数 | 免费 50 / 付费默认 10,000（可配） | 无预算、无并发闸门，单源 5~10 个 | **不达标**，见 P2-2 |
| 并发出站连接 | 6 条/请求 | `Promise.all` 无上限 | 会被 runtime 排队（不是错误，但尾延迟被拉长且不公平）；建议显式 4，见 P2-2 |
| CPU | 免费 10ms / 付费 5min | 单次 `detect` 2MB 文本 173ms 且每 UA 一次 | **不达标**，见 P2-4 |
| 内存 | 128MB | `resp.text()` 全量，无上限 | 有 OOM 风险，见 P2-4 |
| IP 被拦 | 目标站可能对 Cloudflare 出口 IP 返回 1020/403 | 依赖 UA 链 + `FETCH_PROXY` 兜底 | 处理思路合理；但 1020 是 HTML 200/403，会白白烧掉整条 UA 链（见 P2-5 的 `content-type` 短路建议） |

---

## 整体评价

**这一层能用，但可用性完全建立在「订阅源行为良好」的假设上，且丢节点/挂死两类故障都是静默的。**

- **架构方向正确**：UA 链 + 格式嗅探 + IR 归一 + 单点 `FETCH_PROXY` 的骨架是这类服务的标准解法，`detect` 的「URI → 结构化 → base64 递归」顺序合理，clash→IR 的主干（ss/vmess/vless/trojan/hysteria2/tuic/anytls/socks/http）映射基本完整，`ss` obfs 与 `tls/reality/utls` 的往返在两个内核下都能闭合。IR 抽象（`ProxyNode` + `tls/transport` 子结构）与两个渲染器的契约也基本自洽。
- **但错误处理是硬伤**：两个 P0（`decodeURIComponent` 外抛、超时不覆盖 body）都不是边角情况——前者只需源站回一句带 `%` 的文本，后者只需一次慢速响应，就能让整条 `/api/build` / `/sub` 500 或永久挂起；配上 `Promise.all`，单个坏源会连坐全部源。`resp.text()` 未捕获（P1-2）是同一族的第三个口子。修这三处（合并为「整轮 try + 统一 signal」）成本很低、收益最大，应作为第一优先。
- **丢节点是第二个系统性风险**：`dedupeNodes` 的 `type|server|port` 键（P1-1）、`from-mihomo` 的 `default: null`（P1-3）、`network: h2` 丢传输（P1-4）、`v2ray-plugin` 丢弃（P1-5）、wireguard 字段错位（P1-6）、sing-box 数组误判（P1-7）——六条路径全都「安静地少节点」。当前响应里只有「源级」的 `failedSources`，没有「节点级」的丢弃统计，用户唯一能察觉的方式是数节点个数。**建议这一层统一引入 `dropped/warnings` 通道并暴露到 UI**，这是把这层从「碰运气」变成「可运维」的关键一步。
- **工程化欠缺**：没有整体预算（时间/CPU/subrequest/内存），`attempts` 诊断信息不完整（异常路径全丢、`error` 丢 cause、`size` 语义错），UA 缓存无界且会跨请求串味。这些在本地 Node 下无感，一上 Workers 就会以 1101/1102/`Too many subrequests` 的形式集中爆发——而 `wrangler.toml` 的 `compatibility_date` 已经是 2026 年，runtime 限制一条都没对齐。
- **工作量估计**：P0 两条 + P1 七条约 1~2 天（改 `subfetch` 的 try 结构与去重键、补 `from-mihomo` 的 h2/plugin/wireguard 映射、加 `dropped` 通道）；P2/P3 可以按「先 Workers 预算、后格式嗅探、再整洁度」的顺序迭代。

**未验证项**（明确声明）：Workers 上 `User-Agent` 的真实透传、1020 拦截下的实际表现、5 UA × N 源在真实 Workers 上的 subrequest/CPU 实测值。以上均只给出官方文档或本机等价行为的推断。
