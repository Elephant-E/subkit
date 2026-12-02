# r12 — 服务端 / API / 安全 全面审查

审查范围：`src/server/{router,subscribe,http,env,auth,ui}.ts`、`src/server/routes/{configs,build}.ts`、`src/store/{kv,configs,settings}.ts`、`src/dev-server.ts`。
方法：源码通读 + 本地起服务实测（`PORT=8899 DATA_DIR=/tmp/r12data ADMIN_TOKEN=supersecret123 node src/dev-server.ts`）+ `node --test tests/server.test.ts`。
基准提交：`2e96936 refactor: 去 legacy 分支，拆出 env/routes 模块`（行号均针对该提交）。
约束：`src` 只读；未执行 `npm install`（无 typescript，`tsc --noEmit` 不可用，类型问题靠源码比对）。`node --test tests/server.test.ts` → 20 pass / 0 fail。

约定：P0 = 可被未授权者利用导致接管/数据泄露；P1 = 明确安全缺口或会丢数据；P2 = 健壮性/一致性问题；P3 = 代码质量。

---

## 结论速览

无 P0。2 条 P1：`/?token=` 登录零限流（可在线爆破唯一管理凭据）、`config-index` 跨进程/跨 isolate 读改写丢更新（实测 21 条配置只列出 14 条，并产生 7 条幽灵项）。其余 9 条 P2/P3。

---

## 详单

### P2 路由矩阵基本自洽，但 HEAD 支持与 `Allow` 头三处不一致

```
$ for p in / /api/health /api/configs /api/settings /x; do curl -o/dev/null -w "%{http_code} $p\n" $B$p; done   # 无 cookie
404 /   200 /api/health   401 /api/configs   401 /api/settings   404 /x
$ curl -I -H "$C" $B/api/configs   → 405 (allow: GET, POST, PUT, DELETE)
$ curl -I -H "$C" $B/             → 302 / 200（`/` 分支显式放行 HEAD）
```
矩阵本身正确：未认证 `/api/*` 一律 401（含不存在的 `/api/whatever`，fail-closed）、未知路径 404、`/` 未登录 404 伪装、无 `ADMIN_TOKEN` 时全站只剩 `/api/health`。
缺陷：HTTP 规范要求 HEAD ≡ GET，但 `handleConfigs`/`/api/settings`/`/api/sources` 只判 `=== 'GET'`，HEAD 落到 405 且 `Allow` 不含 HEAD（`/` 和 `/<token>` 却写的是 `GET, HEAD`）。
修复：`http.ts` 加 `isRead(request) = method==='GET'||method==='HEAD'`，`Allow` 统一含 HEAD；`/api/health` 与 `/` 的 `Allow` 用同一常量。

### P1 `/?token=` 登录无任何限流，唯一管理凭据可在线爆破

```
$ for i in $(seq 1 100); do curl -o/dev/null -w "%{http_code}\n" "$B/?token=guess$i"; done | sort | uniq -c
 100 404            # 零 429、零延迟、零锁定
$ for i in $(seq 1 70); do curl -o/dev/null -w "%{http_code}\n" "$B/$TOKEN"; done | sort | uniq -c
  58 422 / 12 429   # 订阅面有限流（60/min），管理面完全没有
```
`rateLimited()` 只有 `family='sub'` 一个调用点；`route()` 里 `?token=` 分支、`/api/*` 全都不计桶、不记日志、失败次数不上报。`timingSafeEqual` 只是等时比较，不构成限速。
修复：`?token=` 分支复用 `rateLimited(clientKey(req,'admin'), 10, 15*60_000)`，超限返回 429 + `Retry-After`；连续失败计入同一桶并在响应体里保持 404 形状（不要暴露"密码错"）。

### P2 鉴权链路达成设计要求，但两处逻辑是死代码

```
$ curl -i "$B/?token=supersecret123&tab=configs&x=1" → 302, location: /?tab=configs&x=1
  set-cookie: subkit_admin=b2563c...; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800
$ curl -i "$B/?token=nope" → 404；$ curl -H "cookie: subkit_admin=deadbeef" $B/api/settings → 401
```
cookie=SHA-256(ADMIN_TOKEN)、7 天、HttpOnly+SameSite=Lax、https 才加 Secure，`?token=` 被剥离且保留其余查询参数——均符合要求。
两处死代码：`subscribe.ts` 订阅分支里 `allowed = ... || pathToken`，而该分支只在 `pathToken` 为真时进入，故紧随其后的 `if (!allowed) return textError(401)` **永不可达**；另外 `settings.token` 允许含 `/`（实测存 `a/b` 后 `/a/b` 永远 404），`seg.includes('/')` 直接把这类 token 变成不可用配置。
修复：删掉不可达的 401；`putSettings` 对 token 加 `/^[A-Za-z0-9_-]{8,64}$/` 校验，并在 UI 提示"不可包含 /"。

### P2 限流桶键随 `TRUST_PROXY` 漂移：默认全站一桶，开启后 XFF 可绕过

```
# TRUST_PROXY 未设：clientIp 恒为 'local' → 所有客户端共享一个桶
$ curl -s -X PUT .../api/settings 后串行压订阅 70 次 → 60×422 + 10×429（他人也会被连带限流）
# TRUST_PROXY=1：轮换 X-Forwarded-For
$ for i in $(seq 1 80); do curl -H "x-forwarded-for: 10.0.$((i/250)).$((i%250))" "$B/$T"; done | sort | uniq -c
  80 422          # 80/80 全部放行，限流器完全失效
$ for i in $(seq 1 70); do curl -H "x-forwarded-for: 9.9.9.9" "$B/$T"; done | sort | uniq -c
  60 422 / 10 429 # 固定 IP 时桶正常
```
阈值/`Retry-After` 正确（`retry-after: 60`，窗口 60 000 ms），但：①`TRUST_PROXY` 只在 `=== '1'` 时生效，未开启时退化成**全局单桶**（一个用户打满 60 次会误伤所有订阅者）；②开启后直接信任 `cf-connecting-ip`/`x-real-ip`/`x-forwarded-for` 首个值，若部署不在可信代理之后则可任意伪造绕过；③`hits` Map 无 TTL 清理，只在 `size>5000` 时整体 `clear()`（会把正常计数器一起清空，等于瞬时放开）；④`trustProxy` 是模块级可变全局，在 `route()` 顶部赋值，并发请求间共享。
修复：桶键改用"token 前缀 + IP"，未配置 `TRUST_PROXY` 时按订阅 token 分桶而非 `'local'`；`TRUST_PROXY` 接受 `1|true|yes`；`hits` 按 `ts` 惰性淘汰；`trustProxy` 改为函数入参而非全局。

### P2 `configs` 的 `name` 未校验类型与长度，非字符串/100 KB 名称均可入库

```
$ curl -X POST -d '{"name":123,"content":"{}"}' .../api/configs
{ "ok": true, "item": { "id": "cd98s47q", "name": 123, ... } }
$ curl -X POST -d '{"name":["a"],"content":"{}"}' .../api/configs
{ "ok": true, "item": { "name": [ "a" ], ... } }
$ 100000 字符的 name → HTTP 200，item 回包 100227 字节
$ curl .../api/configs | wc -c   → 206182（28 条配置，仅因一条 100 KB 的 name）
```
`routes/configs.ts:27` 只做 `if (!body.name)`，随后原样写入 `ConfigEntry.name: string`；`validateConfig` 也只看 `JSON.parse` 能否成功（`null` 也放行，见下一条）。类型污染会一路带到 `listConfigs` 的索引和 `esc(c.name)` 的模板拼接。`core`/`version` 校验是完整的，唯独 `name` 裸奔。
修复：`if (typeof body.name !== 'string' || !body.name.trim()) return 400`，并 `name.slice(0, 80)`；`summary.size` 之外再加 `name` 上限，避免索引膨胀。

### P2 `DELETE` 不存在的 id 返回 200，且 `validateConfig` 放过 `null` 导致订阅端 500

```
$ curl -X DELETE .../api/configs/nope        → 200 {"ok":true}      # GET 同 id 是 404、PUT 是 404
$ curl -X POST -d '{"name":"nullc","content":"null"}' .../api/configs → 200 ok（JSON.parse("null") 成功）
$ curl -i "$B/$TOKEN"（把它绑成 singboxConfigId）→ 500
  content-type: application/json; charset=utf-8    ← 注意：没有 x-content-type-options
$ curl -X POST -d '{"configId":"<同上>"}' .../api/build → 400（同一份坏模板，两条路径结论不同）
```
`deleteConfig` 不检查存在性即返回 `ok:true`，与 GET/PUT 的 404 语义矛盾（前端会误以为删成功）。`validateConfig` 缺 `validateYamlConfig` 已有的"顶层必须是对象"判定，`buildInputFor` 里 `JSON.parse('null')` → `singboxTemplate=null` → 订阅端未捕获抛错 → 500 且该响应漏了 `nosniff`。
修复：`deleteConfig` 先 `getConfig` 判空返回 404；`validateConfig` 加 `typeof parsed === 'object' && parsed !== null`；`buildInputFor` 对 `null` 模板回落到 `DEFAULT_SINGBOX` 而不是抛错。

### P2 SSRF 白名单 fail-open：DoH 无应答/超时即放行，且只查 A 不查 AAAA

```
# 六种 IPv4 变体都被挡（WHATWG URL 归一化 + isPrivateHost 双保险）
$ 对 mask.target 依次 PUT http://127.0.0.1:9000/ localhost 2130706433 127.1 0x7f000001 [::ffff:127.0.0.1] 127.0.0.1.nip.io
400 ×7  { "ok": false, "message": "mask.target 只能是公网 http(s) 地址" }
# 但解析不出结果的主机名一律通过
$ PUT {"mask":{"target":"http://nonexistent-xyz.invalid/"}}   → 200, 2218 ms
$ PUT {"mask":{"target":"http://a.zzz-not-real-12345.com/"}}  → 200,  131 ms
```
`resolvesPrivate()` 的 `catch { return false }` 和 `if (!res.ok) return false` 都是 **fail-open**：DoH 超时(3 s)、非 200、`Answer` 为空 → 判定"非内网"→ `assertPublicTarget` 返回 true。攻击面是"能被解析但 A 记录为空"的域名（含 DNS rebinding 窗口），或干脆制造 DoH 不可用。另外 `resolvesPrivate` 只请求 `&type=A`，**从不查 AAAA**，只有 `AAAA` 记录指向 `::1`/`fd00::/8` 的主机因此完全绕过（`isPrivateHost` 只对字面量形式的 IPv6 生效）。附带：每个新 `mask.target` 都要等一次 DoH（实测 2.2 s），且该检查在 `route()` 里对 proxy/redirect 模式**每次请求**重跑。
修复：`catch`/非 200 改为 `return true`（fail-closed，宁可 502）；同时查 `type=A,type=AAAA`（或 `type=ANY`）并复检每个应答；把 `assertPublicTarget` 的结果按 TTL 缓存到 `mask.target` 上，避免每请求一次 DNS。

### P2 `sources` 无内网校验且跟随重定向，可把内网响应拉进订阅

```
$ PUT .../api/sources {"sources":["http://127.0.0.1:9000/sub.txt"]}   → 200 ok
$ curl -D- "$B/$TOKEN" → 200, x-subkit-nodes: 500, body 149661 B     # 直接打穿到 loopback
# 302 跳转到 loopback 同样被跟随
$ PUT sources ["http://127.0.0.1:9001/anything"]（9001 返回 302 → 127.0.0.1:9000/sub.txt）
$ curl -D- "$B/$TOKEN" → 200, x-subkit-nodes: 500, x-subkit-truncated: 120
```
`fetch/subfetch.ts:75` 直接 `fetch(targetOf(url, options.proxy), ...)`：既不调 `assertPublicTarget`，也没设 `redirect:'manual'`，因此默认跟随最多 20 跳。`FETCH_PROXY` 前缀拼接同样不受任何校验。当前只有 admin 能写 `sources`，风险收敛，但一旦管理 cookie 泄露/被 CSRF，或上游机场被换手到恶意重定向，内网就变成"节点源"。外泄面有限（只有能解析成代理链接的响应才会回给订阅方，否则只回 `failedSources` 里的 size → 盲 SSRF + 长度预言机）。
修复：`collectNodes` 拉远程源前统一走 `assertPublicTarget`（改 fail-closed 后），并强制 `redirect: 'manual'`（或手动校验每跳 `Location`）。

### P2 错误响应形状不统一，500 与 429 漏安全头，nginx 伪装页无 CSP

```
$ 500: content-type: application/json; charset=utf-8 / cache-control: no-store      ← 缺 nosniff
$ 429: content-type: text/plain;charset=UTF-8 / retry-after: 60                       ← 无空格、无 Allow
$ nginx 伪装页 200: content-type/html + cache-control + nosniff                      ← 无 CSP、无 XFO
$ 400 'bad path' / 'bad target' / 'too large': text/plain 裸文本，与 API 的 {ok,message} 不同构
$ 管理页 200: CSP(default-src 'none'; script-src 'nonce-…'; style-src 'nonce-…'; connect-src 'self';
              img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none') + XFO/nosniff/no-store ✓
```
管理页 CSP 是完整的：实测 `<script nonce>` 1 处、`<style nonce>` 1 处、nonce 值仅 2 次出现，`ui.ts` 内**无** `style="…"` 内联属性、无 `onclick=` 内联处理器（nonce 对属性无效，若存在就会被 CSP 拦死），`c.name/core/version` 都过了 `esc()`，`textContent` 用法也安全 —— 这一项没问题。问题在**其余**响应：三种构造器（`json()` / `textError()` / 裸 `new Response`）并存，导致 400/404/429 在不同分支分别是 JSON、纯文本、无空格 content-type；`handleRequest` 的兜底 500 手写了 headers 但漏了 `x-content-type-options`。
修复：`http.ts` 补 `internalError()` 与 `tooMany()`，全部走 `{...JSON_HEADERS, cache-control, nosniff}`；`textError` 保留但只用于 `/` 的 404 伪装；nginx 伪装页也加一份 `default-src 'none'` 的 CSP（内容全静态，零成本）。

### P1 `withLock` 只在单进程内有效，`config-index` 跨进程读改写会丢条目并留下幽灵项

```
# 同一 DATA_DIR 起两个 dev-server（模拟 2 个 Workers isolate / 2 副本），各建 10 条
$ 20 并发 POST /api/configs → 全部 200
$ curl .../api/configs → index names: 14   real KV entries: 21
  missing from index: ['x1','x10','x15','x16','x17','x4','x8']
# 再对这 14 条并发 DELETE
$ curl .../api/configs → index entries: 7   real KV keys: 7
  GHOST entries (listed in index, KV deleted): 7    GET /api/configs/<ghost> → 404
```
根因：`kv.ts:81` 的 `locks` 是模块级 `Map<string, Promise>`，**仅在同一进程/同一 isolate 内互斥**；而 `writeConfig`（锁 `config:<id>` 或 `config:new`）与 `writeIndex`（锁 `config-index`）是两把独立的锁，`writeIndex` 内部 `readIndex → filter/push → kv.put` 的读改写窗口没有任何跨实例保护。实测后果：7 条配置写进 KV 却不在索引里（UI 看不到、被绑定时静默回落默认模板），以及 7 条索引项对应的 KV 已被删除（列表显示、点开 404）。`wrangler.toml` 的部署目标是 Workers，多 isolate 是常态，这不是理论问题。
单进程内 20 并发增删改是一致的（实测 index/KV 双侧 27=27，零悬挂），说明锁本身没写错，只是作用域不够。
修复：索引改为"每个配置一个 summary key + `kv.list(prefix)` 派生"（放弃集中索引，读取次数从 1 涨到 1 次 list），或给 `config-index` 加 CAS（`version` 字段 + 写后读回校验，`store/settings.ts:116-121` 已有现成范式，直接复用）；至少要保证 `saveConfig`/`deleteConfig` 的正文写入与索引更新在同一把锁内的同一事务里。

### P2 500 节点截断：singbox/mihomo 四头自洽，`target=base64` 不自洽

```
# 620 条唯一链接
$ curl -D- "$B/$TOKEN" → x-subkit-nodes: 500  x-subkit-skipped: 0  x-subkit-truncated: 120
  body outbounds 503 / proxies 500                                      ✓ 500+120=620 自洽
# 620 行 = 300 唯一 + 320 重复
$ curl -D- "$B/$TOKEN?target=base64" → x-subkit-nodes: 300  x-subkit-skipped: 0  （无 truncated）
  解码后 body 行数: 500                                                 ✗ 头说 300，体给 500
```
`collectNodes` 对 `nodes` 做了 `dedupeNodes` + `slice(0,500)`，但对 `links` 只 `slice(0, MAX_NODES)` **从不去重**；`serveSubscription` 的 base64 分支又用 `named.length`（去重后的 300）写 `x-subkit-nodes`，却把 `links`（未去重的 500）当 body 发出去，`x-subkit-skipped` 还硬编码 `'0'`。客户端据 `x-subkit-nodes` 判断"订阅有 300 个节点"却收到 500 条链接，且没有任何头能解释这 200 条差额。
`/api/configs` 的规模是健康的：有索引时 1 次 KV 读（实测 reads=1）；索引缺失时冷重建 31 读 + 1 list + 1 写，之后回到 1 读。列表本身不回传 `content`（实测 `has content key: false`），但会被 `name` 长度放大（见 P2 name 那条）。
修复：`collectNodes` 里 `links` 与 `nodes` 同源去重（去重后再 slice）；base64 分支用 `links.length` 写 `x-subkit-nodes` 并按 `links.length - 去重后长度` 填 `x-subkit-skipped`。

### P3 死代码与重复：一份 `Env` 两个定义（会直接让 `tsc --noEmit` 挂）、一处整行重复、三套响应构造

```
$ grep -n "^import type { Env }\|^export type Env" src/server/*.ts src/server/routes/*.ts
router.ts:3:import type { Env } from './env.ts';      ← 同时
router.ts:13:export type Env = { ... TRUST_PROXY?: string; }   ← 又自己声明一遍（缺 ADMIN_TOKEN）
env.ts:3:export type Env = { ... ADMIN_TOKEN?: string; }
subscribe.ts:12 / auth.ts:1 → 从 router.ts 取；routes/*.ts → 从 env.ts 取（两派）
$ grep -n "path === '/api/health'" src/server/router.ts
114:  if (path === '/api/health') return json({ ok: true });  if (path === '/api/health') return json({ ok: true });
```
- `router.ts` 既 `import type { Env }` 又 `export type Env` = 重复标识符；且本地版本少了 `ADMIN_TOKEN`，`auth.ts:23` 的 `env.ADMIN_TOKEN` 在类型上根本不存在。同一个 `Env` 有两份定义、两组导入路径。环境无 typescript（`npm install` 被禁、`npx tsc` 因 npm 缓存权限失败），故用源码比对给出结论：这是确定的编译错误，不是风格问题。
- 未使用导出/常量：`router.ts:17 URI_RE`、`router.ts:241 WILDCARD_DNS`（与 `subscribe.ts:25` 完全重复且从未被引用）、`subscribe.ts:26` 的同名 `URI_RE`、`resetRateLimit` 仅测试用、`maskPage(env, url)` 的 `url` 参数未使用、`ui.ts` 的 `b.dataset.name` 从未被赋值（删除确认框永远显示"该模板"）。
- 重复结构：路由里 `if (method !== 'PUT') return 405` 之后紧跟 `if (method === 'PUT')`（`router.ts:132/136`、`154/158`）；"重名加序号"两套实现（`render/singbox.ts:46 dedupeTags` 与 `render/mihomo.ts:241` 内联的 `while (seen.has(x)) x = base + ' ' + i++`）；版本白名单三份（`routes/configs.ts:35`、`store/settings.ts:109`、`render/version.ts:1`）；`render/naming.ts:35-40` 六条规则与 `6-11` 重复（永远先命中前一组）；`dev-server.ts:44-45` 与 `router.ts:114` 各有一处整行重复。
修复：删 `router.ts` 的本地 `Env` 与 `import`，全站统一从 `env.ts` 取；删 `URI_RE`/`WILDCARD_DNS`；`dedupeTags` 提到 `render/naming.ts` 复用；版本白名单只留 `render/version.ts` 的 `SINGBOX_VERSIONS` 常量供另外两处 import。

---

## 整体评价

路由与鉴权的骨架是对的：未认证 `/api/*` 一律 401、无 `ADMIN_TOKEN` 时全站只剩 `/api/health`、`?token=` 登录会剥离凭据并种下 HttpOnly/SameSite 的 7 天 cookie、管理页 CSP 的 nonce 覆盖了全部 script/style 且没有内联属性漏网 —— 这一层的设计意图落实得比多数同类项目扎实。

真正的短板集中在"共享状态"和"信任边界"两处：`withLock` 只在单进程内成立，而部署目标是多 isolate 的 Workers，于是配置索引会静默丢条目并长出幽灵项（唯一可复现的数据一致性问题）；`assertPublicTarget` 的 DoH 分支全是 fail-open、只查 A 不查 AAAA，`sources` 更是完全不校验且跟随重定向，把"伪装/反代"这个安全特性变成了内网探测面。

另有一批一致性欠债：管理登录零限流（唯一的 P1 安全缺口）、`name` 不限类型长度、`DELETE` 不存在也返回 200、HEAD 不按 GET 处理、三种错误响应构造器并存导致 500/429 漏安全头、以及 `Env` 类型两份定义让 `tsc --noEmit` 必然失败。

**是否还有 P0/P1：无 P0。P1 两条 ——（1）`/?token=` 登录无任何限流，可在线爆破唯一管理凭据；（2）`config-index` 跨进程/跨 isolate 读改写丢更新，实测 21 条配置只列出 14 条并产生 7 条幽灵索引项。** 这两条修完即可降到无 P1。
