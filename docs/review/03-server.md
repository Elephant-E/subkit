# 服务 / 存储 / 鉴权 / 安全 审查（03-server）

审查对象：`src/server/router.ts`（全部路由）、`src/server/ui.ts`（内联前端）、`src/store/{kv,settings,presets,configs,upstash}.ts`、`src/dev-server.ts`、`src/worker.ts`、`api/index.ts`、`wrangler.toml`（另参考 `Dockerfile`/`docker-compose.yml`/`README.md` 以判断默认部署形态）。

审查快照（并行修改期间，以指纹为准）：

```
f2c79cfd4c6cbe83…  src/server/router.ts   2026-12-01 16:29:04  (613 行)
7117c712e376080a…  src/server/ui.ts       2026-12-01 16:13     (509 行)
95f5dd5d496f8980…  src/store/configs.ts
fddf2889eafcae1a…  src/store/kv.ts
39fd9a7d90c9be28…  src/store/presets.ts
5d39e0e883825327…  src/store/settings.ts
856c9e72c74f03b3…  src/store/upstash.ts
f72f4c3b98202890…  src/dev-server.ts
84388ecf091e2705…  src/worker.ts
2d84d43aa49a65b5…  api/index.ts
```

说明：审查过程中 `router.ts` 被并行小组改过一次（加 `cache-control: no-store`、安全头、去重键、并发抓取等）。报告行号基于上面的快照，改动前已复核；**`00-lead.md` 已记录的修复项不再重复计入问题，文中仅在相关条目里标注「仍存在的缺口」**。

所有结论均以实际执行验证，验证方式统一为：

```bash
# 进程内路由/存储直调（无需起服务）
node --input-type=module -e "const {handleRequest}=await import('./src/server/router.ts'); …"
# 或
node src/dev-server.ts + curl
# UI 侧用真实浏览器（Playwright）注入验证
```

---

## 覆盖清单（对应任务 8 条）

| # | 待查点 | 结论 | 条目 |
|---|---|---|---|
| 1 | 路由顺序与冲突（`/admin`、`/api/*`、`/<token>`、`/sub/:code`、`/s/:code`、未知路径伪装） | 有五处互相误伤：token=`admin` 使 `/<token>` 入口失效；token=`raw` 使 `/raw` 失效；含 `/`、空格、`%` 的 token 路径入口全部 404；`/s/:code`、`/sub/:id` 绕过 enabled/鉴权；`/api/*` 未处理方法穿透到伪装分支 | P0-1、P1-2、P1-9、P2-11、P2-12 |
| 2 | 鉴权：cookie 属性、时机攻击、token 为空、guestToken 边界、`/raw` 是否泄露 | 默认（`ADMIN_TOKEN` 未设）管理 API 全开且**明文回显 token/guestToken**；`/raw` 在 token 为空或 guestToken 为空串时**无鉴权泄露全部节点**；cookie 值即 ADMIN_TOKEN 原文、无轮换；比较非常量时间 | P0-1、P1-1、P3-3、P3-4 |
| 3 | proxy 伪装是否变成开放代理 / SSRF | 是「任意路径 + 任意 query 转发到固定主机」，路径可穿越（`/..%2f`），无超时/无大小上限/方法强制 GET；配合默认开放的管理 API 即构成 SSRF；`redirect` 模式为开放跳转 | P1-3 |
| 4 | KV：key 设计、并发写、TTL、list 全量、Upstash/File 差异 | 读-改-写丢更新；list 不翻页（CF 1000 上限静默截断）/Upstash 用 `KEYS`；FileKV key 归一化碰撞；Upstash 错误被吞（写成功假象）；无 TTL、无键前缀版本 | P1-8、P2-1、P2-2、P2-3、P2-4 |
| 5 | 错误处理：无 try/catch、JSON 失败、超大 body、fetch 异常 | 全部裸抛：非 JSON body、畸形 Cookie（未授权可触发）、KV 坏数据、坏 YAML 模板 → 500 并回显原始错误；Node 入口一个半截上传直接杀死进程 | P0-2、P1-4、P2-9 |
| 6 | 输入校验：`PUT /api/settings` 任意字段 | 无任何 schema 校验：mask.mode 任意值、traffic 可为负数/字符串、mask 可为字符串、token 可为数字（→ 全员 401 自锁）、configId 可指向不存在的配置；且嵌套对象整体替换会丢字段 | P1-6、P2-5、P2-10 |
| 7 | 响应头：cache-control、CORS、安全头 | 订阅与管理页已由并行修复加上 `no-store`/安全头（复核通过）；仍缺：`/raw`、`/api/*`、422/401/403、伪装页无缓存头，订阅无 `Vary: User-Agent`，无 CORS 策略、无 CSP | P2-6、P3-7 |
| 8 | UI 内联脚本 XSS、confirm/prompt | 配置名直接拼进 `innerHTML`，实测可执行任意 JS（默认部署任何人可写入）；删除用阻塞式 `confirm`、失败用 `alert`，剪贴板依赖安全上下文 | P1-7、P3-6 |

优先级定义：P0 越权 / 数据丢失 / 崩溃；P1 安全问题或功能错误；P2 边界；P3 整洁。

---

## P0（越权 / 数据丢失 / 崩溃）

### P0-1 未设 `ADMIN_TOKEN` 时管理 API 完全开放，且明文回显订阅 token 与访客 token

**位置**：`src/server/router.ts:479`（`adminOk`）、`src/server/router.ts:520`（`/api/*` 门禁）、`src/server/router.ts:531`（`GET /api/settings` 返回 `token`/`guestToken`）、`docker-compose.yml:1-11`、`README.md:97`

**现象**：`adminOk()` 第一行 `if (!env.ADMIN_TOKEN) return true;` —— 只要没配环境变量，`/admin` 与**全部 `/api/*` 写接口**（改设置、改订阅源、删配置、建预设）对公网匿名开放。而默认部署形态（`docker compose up`、`wrangler` 未执行 `secret put`、Vercel）恰好都没有配。更严重的是 `GET /api/settings` 把 `token`、`guestToken` 原样返回，攻击者一步即可拿到订阅地址 → 拿到全部节点凭据。

**证据**：

```bash
$ curl -s http://127.0.0.1:8897/api/settings     # 未设 ADMIN_TOKEN，无任何 cookie
{ "ok": true, "item": { "enabled": false, "token": "" } }

$ curl -s -X PUT -H 'content-type: application/json' -d '{"enabled":true}' \
    http://127.0.0.1:8897/api/settings
{ "ok": true, "item": { "enabled": true, "token": "xfhsn8dhntm6", "guestToken": "ajzk3u5r4u" } }

# 同一台机器上继续匿名改配置（无需任何凭据）
$ curl -s -X PUT -H 'content-type: application/json' \
    -d '{"mask":{"mode":"proxy","target":"http://169.254.169.254"}}' \
    http://127.0.0.1:8897/api/settings
{ "ok": true, "item": { …, "mask": { "mode": "proxy", "target": "http://169.254.169.254" } } }
```

`docker-compose.yml` 未设 `ADMIN_TOKEN`，且把 8787 发布到宿主机；`README.md:97` 也写明「可选，不设则不校验」。

**建议修复**：
1. 缺省安全：`ADMIN_TOKEN` 为空时**拒绝** `/api/*` 与 `/admin`（或首次启动生成随机 token 打印到日志 + 写 KV），而不是全放行；至少启动时打印显式告警。
2. `GET /api/settings` 不回显明文 token（改为 `tokenSet: true` + 掩码 `xfhs****`，需要时提供单独的「重新生成」操作）。
3. docker-compose 增加必填 `ADMIN_TOKEN`（`${ADMIN_TOKEN:?}`），README 把「可选」改为「建议必填」。

---

### P0-2 Node 入口读 body 不在 try 内，一个中断的上传即可杀死进程（未授权 DoS）

**位置**：`src/dev-server.ts:8-18`（`createServer(async (req,res) => { … for await (const chunk of req) … })`，`for await` 在 `try` 之外）、`Dockerfile:9`（默认入口就是 `node src/dev-server.ts`）

**现象**：`createServer` 的 handler 是 `async` 函数，读 body 的 `for await` 在 `try` 之外。客户端上传到一半断开（`ECONNRESET`/`aborted`）时 `for await` 抛出，成为**未捕获的 Promise rejection**，Node ≥15 默认直接终止进程。任何匿名请求都能触发，且 Docker 默认就是这个入口。

**证据**：

```bash
# 起服务
$ PORT=8898 DATA_DIR=/tmp/subkit-data2 ADMIN_TOKEN=adm1n node src/dev-server.ts &
# 发一个声明 Content-Length: 1000000 的 POST，只写 28 字节就 destroy()
$ node -e "const s=require('net').connect(8898,'127.0.0.1',()=>{s.write('POST /api/sources HTTP/1.1\r\nHost: x\r\nContent-Length: 1000000\r\n\r\n{\"sources\":[\"partial');setTimeout(()=>s.destroy(),150)})"

$ curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8898/api/health
000                                   # 连接失败，进程已退出
$ tail -6 /tmp/dev2.log
Error: aborted
    at abortIncoming (node:_http_server:922:17)
  code: 'ECONNRESET'
Node.js v26.8.2                       # 进程已崩溃
```

**建议修复**：
1. 把整个 handler 包进 `try/catch`（含 `for await` 与 `new Request`），错误时返回 400/413，不让异常逃逸。
2. `req.on('error')` 显式处理，读 body 用 `AbortSignal`；同时加 body 上限（见 P2-9）。
3. 进程级兜底 `process.on('unhandledRejection')` 记日志，避免整进程退出（Node 部署下这是单点）。

---

### P0-3 Vercel 入口静默降级到内存 KV（重启即丢全部数据），且丢弃鉴权相关环境变量

**位置**：`api/index.ts:6-13`（`const fallback = new MemoryKV()` + `store()`）、`api/index.ts:27`（`handleRequest(request, { KV: store() })`）

**现象**：
1. 未配 `UPSTASH_REDIS_REST_URL/TOKEN` 时 `store()` 返回模块级 `MemoryKV`：每个 Serverless 实例各自一份，**冷启动/扩容即全部丢失**，且写入仍返回 `ok: true`（假成功），用户以为保存成功。
2. `api/index.ts:27` 只传了 `{ KV }`，`ADMIN_TOKEN`、`SUB_NAME`、`SUB_UPDATE_INTERVAL`、`FETCH_PROXY` **全部没传** → 即使在 Vercel 配了 `ADMIN_TOKEN` 也不生效（回到 P0-1 的完全开放），`FETCH_PROXY` 也不生效。

**证据**：

```js
// 进程 A（等价实例 1）：写入后立刻读，能读到
PUT /api/sources → 200 ; GET /api/sources → {"ok":true,"items":["ss://A@1.1.1.1:1#X"]}
// 进程 B（等价实例 2 / 冷启动）：同一入口、同一 URL
$ node --input-type=module -e "…await handler(mockReq('GET','/api/sources',…), res)…"
新进程 GET /api/sources -> 200 { "ok": true, "items": [] }      # 数据凭空消失

// ADMIN_TOKEN 明明存在，却不生效
process.env.ADMIN_TOKEN = 'should-be-enforced';
GET /api/settings -> 200                                        # 期望 401
```

**建议修复**：
1. 无 Upstash 配置时**直接 500 并给出明确报错**（fail loud），或改用带持久化标记的存储；不要假成功。
2. `api/index.ts` 传入完整 env：`ADMIN_TOKEN`、`SUB_NAME`、`SUB_UPDATE_INTERVAL`、`FETCH_PROXY`、`TG_TOKEN`、`TG_ID`、`ACCESS_TOKEN`。
3. 三个入口（`worker.ts`/`dev-server.ts`/`api/index.ts`）共用同一个 `buildEnv()`，避免再次漏传（见 P3-1 同类问题）。

---

## P1（安全问题 / 功能错误）

### P1-1 `/raw` 存在两条免鉴权通路：token 为空（默认态）与 guestToken 为空串

**位置**：`src/server/router.ts:563-570`

**现象**：
```ts
if (settings.token && qToken !== settings.token && qToken !== settings.guestToken) → 401
```
- `settings.token` 为空（默认 `{enabled:false, token:''}`）时整个判断短路 → `/raw` **不需要任何凭据**就返回全部节点分享链接（base64）。
- `settings.guestToken` 为空串时（`PUT {guestToken:""}`，enabled=false 时不会被自动补齐，见 `settings.ts:47`），`qToken`（缺省 `''`）与 `guestToken` 相等 → **不带 token 参数**即可通过，绕过主 token。
- `/raw` 也不看 `enabled`，与 `/sub` 的行为不一致；返回时也没有任何缓存头（见 P2-6）。

**证据**：

```js
// 默认态（token 为空）
GET /raw -> 200  body(base64 解码) = ss://…@1.2.3.4:8388#SECRET-NODE | vmess://…

// guestToken 置空 + 主 token 有值
settings = {"enabled":false,"token":"MASTERTOKEN","guestToken":""}
GET /raw              -> 200  "ss://…@1.2.3.4:8388#SECRET-NODE"   ← 无需参数
GET /raw?token=wrong  -> 401
GET /sub              -> 403
```

**建议修复**：统一成「`enabled` 必须为真 + 必须提供 token（主/访客二者之一且非空）」；判断改成 `const guest = settings.guestToken || null; const ok = qToken && (qToken === settings.token || qToken === guest)`；`/raw` 与 `/sub` 复用同一个 `authorize()` 函数。

---

### P1-2 短链订阅绕过总开关与鉴权：`/s/:code`、`/sub/:presetId` 不看 `enabled` 也不看 token

**位置**：`src/server/router.ts:577-585`（`buildByPreset`）、`src/server/router.ts:455-465`（内部硬造 `{enabled:true, token:''}` 的 settings）

**现象**：`buildByPreset()` 直接 `serveSubscription(env, request, url, settings, preset.sources)`，用的 settings 是写死的 `{enabled:true, token:''}`。因此**即使把订阅总开关关掉、并设置了主密码**，任何人拿到（或猜到）短码/预设 id 就能拉到完整订阅。6 位短码（字符集 32，`presets.ts:19-24`）约 1e9 空间，无速率限制（P2-7）下可枚举。

**证据**：

```js
enabled=false, token=SECRETTOKEN
  /sub            -> 403 "subscription disabled"     ← 总开关生效
  /s/gdtcea       -> 200 {"outbounds":[…]            ← 绕过
  /sub/y9fnrs2i   -> 200 {"outbounds":[…]            ← 绕过（注意用的是 preset.id，不是短码）
```

**建议修复**：短链作为「独立凭据」是合理设计，但需要：(1) `enabled=false` 时短链也停服（或引入 `preset.enabled`）；(2) 短码长度 ≥ 10 且可轮换；(3) 给 `/s/*`、`/sub/*` 加限流；(4) 文档写清 `/sub/:id` 用预设 id、`/s/:code` 用短码（当前两者混用，见 P2-11）。

---

### P1-3 `mask.mode=proxy` 是「任意路径转发器」，路径可穿越，无超时/无大小限制；配合 P0-1 即 SSRF

**位置**：`src/server/router.ts:590-600`、`src/server/router.ts:589`（redirect）

**现象**：
- 转发目标为 `target.replace(/\/$/,'') + path + url.search` —— **`path` 完全由请求方控制**，可任意深、任意段；`new URL()` 会做点段归一，`/%2e%2e/..%2f..%2fetc/passwd` 到达上游变成 `/..%2f..%2fetc/passwd`，上游若二次解码即路径穿越。
- 无主机白名单：target 一旦是内网/元数据地址（`http://169.254.169.254`、`http://127.0.0.1:6379`…），攻击者可用任意路径探测内网服务（实测可探测到上游 200/内容）。
- 方法被强制降级为 GET（`fetch` 未传 method），请求头（Cookie/Authorization）全部丢弃 → 不是完整反代，但足以做「路径扫描 + 读取」。
- `await upstream.arrayBuffer()` 全量入内存、**无超时、无大小上限**；响应只回 `content-type`，状态码透传 → 大型响应可打满 Worker 内存/CPU。
- `mode=redirect` 时 `Response.redirect(target, 302)` 是**开放跳转**（任意路径都 302 到配置的 target），钓鱼可信度提升。

**证据**（本机起了个回显上游，把 target 指过去）：

```js
mask = {mode:'proxy', target:`http://127.0.0.1:62095`}
GET /whatever                              -> 200 "UPSTREAM method=GET url=/whatever cookie=- auth=-"
GET /etc/passwd                            -> 200 "UPSTREAM method=GET url=/etc/passwd …"
GET /api/internal/admin/users?x=1&y=2      -> 200 "UPSTREAM method=GET url=/api/internal/admin/users?x=1&y=2 …"
GET /%2e%2e/..%2f..%2fetc/passwd           -> 200 "UPSTREAM method=GET url=/..%2f..%2fetc/passwd …"

mask = {mode:'proxy'} 时未处理方法也会被转发：
POST   /api/settings -> 200 "UPSTREAM method=GET url=/api/settings …"
DELETE /api/settings -> 200 "UPSTREAM method=GET url=/api/settings …"

mask = {mode:'redirect', target:'https://evil.example/phish'}
GET /anything?next=sub -> 302 location: https://evil.example/phish
```

**建议修复**：
1. `proxy` 模式加 URL 白名单（协议限定 https、主机白名单/正则），并拒绝内网网段（127/8、10/8、172.16/12、192.168/16、169.254/16、::1、fc00::/7）。
2. `path` 必须 `encodeURI` 后再拼，或干脆不透传 path（固定转发到 target 根路径）；禁止 `..`、`%2f`。
3. 加 `AbortSignal.timeout(5000)`、响应 `Content-Length` 上限（如 2 MiB）、透传必要头并用 `redirect:'manual'`。
4. `redirect` 模式校验 target 为绝对 http(s) URL，并在 UI 上提示这是开放跳转。

---

### P1-4 `handleRequest` 没有 try/catch：多种客户端输入直接 500，且错误信息回显给调用方

**位置**：`src/server/router.ts:496`（函数体无 try）、`src/server/router.ts:473`（`decodeURIComponent`）、`src/server/router.ts:105/126/197/215/533/541`（`await request.json()`）、`src/server/router.ts:261-268`（`JSON.parse`/`parseYaml`）、`src/store/{configs,presets}.ts`（`JSON.parse` 无保护）、`src/dev-server.ts:32-35`（把 `err.message` 写回响应体）

**现象**：下列输入全部抛异常 → Worker 侧是 `Worker threw exception`（1101），dev-server 侧返回 500 + **原始错误字符串**（泄露内部实现/版本信息）：
- body 不是 JSON / 空 body；
- **畸形 Cookie**：`cookieOf` 里 `decodeURIComponent(rest.join('='))`，`%zz` 抛 `URIError` —— 这是**未授权可触发**（`/api/*` 门禁里先调 `adminOk`）；
- KV 里任一 config/preset 值损坏 → 整个列表接口 500；
- mihomo 模板 YAML 语法错误 → 订阅接口 500；
- `/api/build` 的 `sources` 传数组 → `splitSources` 里 `raw.split is not a function`。

**证据**：

```bash
$ curl -s -i -H 'Cookie: subkit_admin=%zz' http://127.0.0.1:8896/api/settings | tail -1
internal error: URI malformed                                    # 500，未授权即可触发

$ curl -s -i -H 'Cookie: subkit_admin=adm1n' -X PUT -H 'content-type: application/json' \
    --data '<html>' http://127.0.0.1:8896/api/settings | tail -1
internal error: Unexpected token '<', "<html>" is not valid JSON

$ curl -s -i -H 'Cookie: subkit_admin=adm1n' -X POST -H 'content-type: application/json' \
    --data '{"sources":["ss://…@1.2.3.4:8388#A"]}' http://127.0.0.1:8896/api/build | tail -1
internal error: raw.split is not a function

// 直接调（等价于 Worker 侧）
POST /api/build body=not-json  => THROW SyntaxError: …
GET  /api/configs (KV 里 config:broken='{"oops"') => THROW SyntaxError: Expected ':' after property name…
```

**建议修复**：
1. `handleRequest` 整体 `try/catch`，统一返回 `{ok:false,message:'bad request'}` 且**只记日志不回显内部 message**。
2. 封装 `readJson(request, schema)`：`try { await request.json() } catch { throw new HttpError(400) }` + 字段校验。
3. `cookieOf` 的 `decodeURIComponent` 包 try/catch（坏 cookie 当作无 cookie）。
4. `getConfig`/`getPreset`/`list*` 的 `JSON.parse` 加 try/catch，坏条目跳过并计数（不要让一条脏数据毁掉整个列表）。

---

### P1-5 mihomo 模板完全不做校验（坏 YAML 可保存、订阅时炸），而 inline mihomo 内容反被要求是 JSON

**位置**：`src/server/router.ts:108-109`（`if (!check.ok && body.core !== 'mihomo')` 跳过校验）、`src/server/router.ts:143-144`（inline 无差别按 JSON 校验）、`src/server/router.ts:261-268`（`JSON.parse(tpl)` / `parseYaml(tpl)` 无保护）、`src/server/router.ts:404`（订阅构建无 try/catch）、`src/store/configs.ts:16-25`（`validateConfig` 只会 JSON.parse）

**现象**：`validateConfig` 只认 JSON，于是 mihomo（YAML）分支**整段跳过校验**——任意垃圾字符串都能 200 保存；之后任何客户端请求 `?clash` 时 `parseYaml` 抛错 → 500（P1-4）。反过来，`/api/build` 的 inline content 对 mihomo 也强制 JSON 校验，导致**内联 mihomo 模板无法使用**（功能错误）。

**证据**：

```js
POST /api/configs {core:'mihomo', content:'{{{ not yaml [[['}  -> 200（已保存）
GET  /sub?token=…&clash  -> THROW YAMLParseError: Missing , or : between flow map items at line 1, column 14:
{{{ not yaml [[[
             ^

POST /api/build {core:'mihomo', content:'mixed-port: 7899\nrules:\n  - MATCH,DIRECT\n'}
-> 400 {"ok":false,"message":"不是合法 JSON: Unexpected token 'm', \"mixed-port\"…"}
```

**建议修复**：`validateConfig(content, core)` 分内核校验（mihomo 用 `parseYaml` + 断言是 map；singbox 用 `JSON.parse` + 断言是 object），保存时即报错；`buildInputFor` 的模板解析放到 `try` 里，失败返回 400「模板损坏」而不是 500。

---

### P1-6 `PUT /api/settings` 无字段校验：数值 token 会造成全员 401 自锁，任意值都会落库

**位置**：`src/server/router.ts:530-536`、`src/store/settings.ts:32-50`

**现象**：`putSettings` 只做「有则覆盖」，没有任何类型/范围/枚举校验，`mask`/`naming`/`traffic` 还是**整体替换**（见 P2-5）。已实测可写入：

| 输入 | 结果 |
|---|---|
| `{mask:{mode:'zzz'}}` | 落库；未知路径静默 404（伪装失效，无提示） |
| `{mask:'nginx'}` | 字符串落库；`settings.mask?.mode` 为 undefined → 伪装静默失效 |
| `{traffic:{total:-500,used:-1,expire:-9}}` | 落库；订阅头输出 `download=-1073741824; total=-5368709120; expire=-2` |
| `{traffic:{total:'abc'}}` / `1e400` | 落库为 `"abc"` / `null` |
| `{enabled:'yes'}` | 落库为字符串 `"yes"`（真值） |
| `{token:12345}` | **数字落库 → 之后 `token === seg`（字符串）永假 → 所有人 401** |
| `{singboxConfigId:'does-not-exist'}` | 落库；订阅静默回落默认模板（不报错） |

**证据**：

```js
PUT {"token":12345,"guestToken":999,"enabled":true} -> 200 item.token = 12345
  /sub                 -> 401
  /777?clash           -> 404
  /sub?token=777&clash -> 401
  /raw?token=777       -> 401        ← 管理员自己被锁在门外，只能清 KV 恢复

订阅头（负数流量）：subscription-userinfo = "upload=0; download=-1073741824; total=-5368709120; expire=-2"
```

**建议修复**：引入一层 schema（手写校验即可，无需依赖）：`token` 必须 `string` 且 `1..64`、只允许 `[A-Za-z0-9_-]`；`enabled` 必须 boolean；`mask.mode` ∈ `off|nginx|redirect|proxy`，`proxy/redirect` 时 target 必须是 http(s) URL；`traffic.*` 为非负有限数字；`*ConfigId` 必须 `getConfig` 命中。校验失败返回 400 + 具体字段，不写库。

---

### P1-7 UI 存储型 XSS：配置名直接拼进 `innerHTML`，实测可执行任意脚本

**位置**：`src/server/ui.ts:438-445`（`list.innerHTML = … + c.name + …`）、`src/server/ui.ts:332-339`（`configOptions` 里 `c.name`/`c.version` 同样未转义）、写入侧 `src/server/router.ts:105-111`（name 原样入库）

**现象**：`c.name`、`c.version` 未做 HTML 转义即拼入 `innerHTML`。`name` 来自 `POST/PUT /api/configs`，无任何字符过滤；在默认部署（P0-1）下**匿名即可写入**，管理员一打开「配置」页即执行。因为管理页没有 CSP（P3-7）、脚本全内联，XSS 等价于完全接管管理台（可改订阅源、改 mask 代理做 SSRF）。

**证据**（Playwright 真实浏览器，指向本地 dev-server）：

```js
POST /api/configs  name = '<img src=x id=pwn onerror="window.__xss=1">PWN'
点击侧栏「配置」→ 返回：
{
  "status": 200,
  "storedName": "<img src=x id=pwn onerror=\"window.__xss=1\">PWN",
  "injectedElementCreated": true,      // #config-list img#pwn 被浏览器创建
  "xssFlag": true,                     // onerror 真的执行了
  "tableSnippet": "…<td class=\"n\"><img src=\"x\" id=\"pwn\" onerror=\"window.__xss=1\">PWN</td>…"
}
```

**建议修复**：加 `esc()`（`& < > " '`）并全部改走 `textContent`/`new Option()`；表格用 `createElement` 逐行构建；同时给管理页加 `Content-Security-Policy`（`default-src 'self'; script-src 'self' 'nonce-…'`，把内联脚本改为带 nonce 或外链），这样即使漏转义也难以执行。

---

### P1-8 设置/预设的读-改-写没有并发保护，并发保存互相覆盖（丢配置）

**位置**：`src/store/settings.ts:32-50`（`getSettings` → 改 → `kv.put`）、`src/server/router.ts:194-212`（preset PUT 同样是 read-modify-write）、`src/store/configs.ts:27-44`

**现象**：两个标签页/两个管理员同时保存不同字段，后写者的旧快照会覆盖前者，且**没有版本号/CAS/etag**。KV 本身没有事务，这类丢失无法察觉（返回都是 `ok:true`）。

**证据**：

```js
await Promise.all([
  putSettings(kv, { groupName: 'GROUP-A' }),
  putSettings(kv, { naming: { emoji: true } }),
]);
结果 = {"enabled":false,"token":"","naming":{"emoji":true}}   // groupName 丢了
```

**建议修复**：settings 用单键 CAS（KV 不支持则用「读→算→写前再读一次比对 updatedAt，不一致返回 409」）；或把 settings 拆成细粒度键（`setting:groupName` 等）避免整对象竞争；UI 保存前比对 `updatedAt`，冲突时提示刷新。

---

### P1-9 token 作为路径入口时存在多处互相误伤（路由顺序冲突实测）

**位置**：`src/server/router.ts:503`（`/admin` 先匹配）、`src/server/router.ts:520`（`/api/*` 门禁）、`src/server/router.ts:547-548`（`pathToken`）、`src/server/router.ts:563`（`/raw` 在 token 块之后）、`src/server/ui.ts:315`（前端用 `encodeURIComponent(token)` 拼链接）

**现象**：`/<token>` 是主要入口（README:10），但它的匹配被前面的分支和字符串比较双重挤压：

| token 取值 | 现象（实测，`ADMIN_TOKEN=adm1n`） |
|---|---|
| `admin` | `GET /admin?clash` → **401 登录页**（订阅入口被 `/admin` 抢走，永远拿不到订阅） |
| `raw` | `GET /raw?token=raw` → **200 JSON**（订阅内容，不是 raw 链接）→ 外部转换器（P3-8 的 `subapi`）拿不到链接，`subapi` 集成静默失效 |
| `api` | `GET /api?clash` → 200（能用，纯属 `'/api'` 不以 `/api/` 开头） |
| `a/b`、`a b`、`A B` | `GET /a/b`、`/a%20b` → **404**（`pathToken` 要求 `!seg.includes('/')` 且字符串严格相等，路径里的 `%xx` 不解码），前端 `encodeURIComponent` 生成的链接同样 404 |
| `a%2Fb` | 字面 `/a%2Fb` → 200，但 `encodeURIComponent` 生成的 `/a%252Fb` → 404（前后端编码不一致） |

**证据**：

```
token="admin"  raw-token=401html  encoded-token=401html  sub=200yaml  raw=200plain
token="raw"    raw-token=200json  encoded-token=200yaml  raw=200json
token="a/b"    raw-token=404plain  encoded-token=404plain
token="a%2Fb"  raw-token=200json  encoded-token=404plain
```

**建议修复**：
1. 把 `/<token>` 的解析放到**最前**（在 `/admin`、`/api/*` 之前先判断「单段且等于 token/guestToken」，命中即走订阅），或改为显式前缀 `/t/<token>` 彻底避开命名空间冲突。
2. token 生成限制为 `[A-Za-z0-9_-]{12,}`，并在 UI 保存时校验；对输入 token 做 `decodeURIComponent` 后比较。
3. `pathToken` 判断与前端链接生成共用同一个 `subUrl(token)` 函数，避免编码不一致。
4. 保留字（`admin`、`api`、`raw`、`sub`、`s`、`health`）禁止作为 token 的取值（保存时拒绝）。

---

## P2（边界 / 健壮性）

### P2-1 KV 列表不翻页：CF 1000 条上限静默截断；Upstash 用 `KEYS`；列表接口还回传全部正文

**位置**：`src/store/kv.ts:54-57`（`CloudflareKV.list` 只取一页，忽略 `cursor`/`list_complete`）、`src/store/upstash.ts:35-38`（`KEYS prefix*`）、`src/store/configs.ts:51-59`、`src/store/presets.ts:37-45`（先 list 再逐个 get，N+1）

**现象**：CF KV `list()` 单页最多 1000 key 并返回 `cursor`，实现里直接 `res.keys.map(...)` → 超过 1000 个配置/预设**无提示丢失**；Upstash 用 `KEYS`（O(N) 阻塞，生产 Redis 禁用命令）；`listConfigs` 返回完整 `content`（单值上限 25 MiB），`GET /api/configs` 会把所有模板正文一次性吐给浏览器，配置多时必然超时/超内存。

**证据**：

```js
// 模拟 CF 一页 1000 + cursor
const fakeNS = { list: async () => ({ keys:[{name:'config:001'}], cursor:'CURSOR', list_complete:false }) };
await new CloudflareKV(fakeNS).list('config:')   // -> [ 'config:001' ]（第二页永不读取）
```

**建议修复**：`CloudflareKV.list` 循环 `cursor` 直到 `list_complete`；Upstash 用 `SCAN`（或维护索引 Set `idx:config`）；新增 `GET /api/configs?fields=meta` 只返回 `id/name/core/version/updatedAt`，正文单独 `GET /api/configs/:id` 取。

---

### P2-2 Upstash 错误被静默吞掉：写失败也返回成功

**位置**：`src/store/upstash.ts:12-38`

**现象**：`command()` 不检查 `res.ok`，也不看响应体里的 `error` 字段；`get` 把非 string 一律当 `null`，`put/delete` 返回 `undefined`。于是 **token 写错/额度用尽时，`SET` 失败但接口返回 `ok:true`**（用户以为保存了）；而网络异常反而直接抛（与「静默吞」不一致）。

**证据**：

```js
globalThis.fetch = async () => new Response('{"error":"WRONGPASS invalid or missing auth token"}', {status:401});
await new UpstashKV('https://fake.upstash.io','bad').put('k','v')  // -> undefined，无异常
await ukv.get('k')   // -> null
await ukv.list('config:')  // -> []
globalThis.fetch = async () => { throw new Error('ECONNRESET'); }
await ukv.get('k')   // -> THROW ECONNRESET
```

**建议修复**：`if (!res.ok) throw new Error('upstash ' + res.status)`；解析 `data.error` 并抛出；`command` 加超时与 1 次重试；上层捕获后返回 503「存储不可用」，不要假成功。

---

### P2-3 FileKV 的 key 归一化会碰撞（两个不同 key 写同一文件），且写非原子

**位置**：`src/store/kv.ts:71-74`（`key.replace(/[^a-zA-Z0-9._-]/g,'_')`）、`src/store/kv.ts:85-89`（`writeFile` 非原子）

**现象**：`config:a/b` 与 `config:a_b` 归一化后同名 → 互相覆盖（`:`→`_` 后无法还原）；`list()` 返回的是**归一化后的名字**而不是原始 key（本例返回 `config_a_b`），语义上已经不等价于 KV 语义。`writeFile` 直接覆盖，进程中断会留下半截 JSON（下次读即 P1-4 的解析崩溃）。

**证据**：

```js
put('config:a/b', '{"which":"slash"}'); put('config:a_b', '{"which":"underscore"}');
get('config:a/b')  = {"which":"underscore"}   // 被覆盖
get('config:a_b')  = {"which":"underscore"}
list('config:')    = [ 'config_a_b' ]         // 原始 key 已不可还原
```

**建议修复**：用 `encodeURIComponent(key)`（或 base64url）替代「替换非法字符」；写入走 `writeFile(tmp)` + `rename(tmp, final)` 原子替换；`list` 反解码后返回原始 key。

---

### P2-4 KV 无 TTL、无键空间版本；删除配置/预设会留下悬挂引用与孤儿短链

**位置**：`src/store/settings.ts:17-18`（`settings`/`sources` 无前缀）、`src/server/router.ts:100-103`（删配置）、`src/server/router.ts:190-193`（删预设不清 `short:`）、`src/store/presets.ts:47-53`

**现象**：
- 键：`settings`、`sources`、`config:<id>`、`preset:<id>`、`short:<code>` 混在一起；`settings`/`sources` 没有命名空间前缀，与同 namespace 的其他应用会撞；没有 schema 版本（`v1:`），后续字段演进只能靠 `{...DEFAULT,...parsed}` 兜。
- **无 TTL**：配置正文（可达 25 MiB）永久驻留；临时错误/半成品也不会过期。
- 删预设不删 `short:<code>` → 短链残留（`resolveShort` 拿到已删除 id → 404，长期积累垃圾键）。
- 删配置不清 `settings.singboxConfigId/mihomoConfigId` → 订阅静默回落到内置模板（无任何提示，用户以为还在用模板）。

**证据**：

```js
DELETE /api/presets/<id> -> 200
// KV 中 short:<code> 仍在；GET /s/<code> -> 404（映射指向已删 preset）
DELETE /api/configs/<id> -> 200 ; GET /api/settings 仍返回 singboxConfigId=<已删 id>
GET /sub?token=…&sb -> 200，但用的是 DEFAULT_SINGBOX（静默）
```

**建议修复**：所有键加 `v1:` 前缀；`short:` 与 preset 同生命周期删除（或存 `short → {presetId, createdAt}` 并带 TTL）；删除配置时级联清 settings 绑定并返回受影响项；给 `preset.sources` 之类加合理 TTL/上限。

---

### P2-5 设置局部更新语义错误：`mask`/`naming`/`traffic` 整体替换，局部 PUT 会清空其他字段

**位置**：`src/store/settings.ts:41-43`

**现象**：`mask: input.mask !== undefined ? input.mask : cur.mask` —— 传 `{mask:{mode:'nginx'}}` 会把 `target` 一起清掉；`naming` 传一个字段会清掉另外两个。任何非 UI 客户端（或未来部分更新）都会静默丢配置。

**证据**：

```js
PUT {mask:{mode:'nginx'}} 后 mask = {"mode":"nginx"}          // target 被清空
PUT {naming:{emoji:false}} 后 naming = {"emoji":false}        // prefix/sort 被清空
```

**建议修复**：嵌套对象做浅合并 `{...cur.mask, ...input.mask}`（并配合 P1-6 的字段校验），或干脆定义 PATCH 语义 + 显式 `null` 才删除。

---

### P2-6 缓存/协商头不完整：`/raw`、`/api/*`、错误页、伪装页无缓存头；订阅缺 `Vary: User-Agent`

**位置**：`src/server/router.ts:19-21`（`json()` 无缓存头）、`src/server/router.ts:361`（422 裸 Response）、`src/server/router.ts:566/569`（`/raw` 401 与正文）、`src/server/router.ts:493`（登录页）、`src/server/router.ts:601-602`（伪装页）、`src/server/router.ts:365`（按 UA 选格式）

**现象**：并行修复已给「订阅正文」和 `/admin` 加了 `cache-control: no-store`（已复核，实测存在）；但 `/raw`（同样含全部节点）、`GET /api/settings`（含 token）、422「no nodes」、401/403 文本、nginx 伪装页仍无缓存头。另外订阅正文**按 UA 变化**（`:365` `targetFromUA`）却没有 `Vary: User-Agent`，共享缓存/反代把 clash 结果回给 sing-box 客户端是可能的（`no-store` 只是挡缓存，反代可配置忽略）。

**证据**：

```bash
$ curl -s -D - -o /dev/null http://127.0.0.1:8897/raw
HTTP/1.1 200 OK
content-type: text/plain; charset=utf-8          # 无 cache-control
$ curl -s -D - -o /dev/null http://127.0.0.1:8897/api/settings
HTTP/1.1 200 OK
content-type: application/json; charset=utf-8   # 无 cache-control
$ curl -s -D - -o /dev/null -H "Host: attacker.example" http://127.0.0.1:8898/$TOK?clash | grep -i 'vary'
（无输出：订阅响应没有 Vary）
```

**建议修复**：统一 `json()` 与所有敏感响应加 `cache-control: no-store`；订阅加 `vary: user-agent`；把安全头抽成 `SECURE_HEADERS` 常量在所有出口套用。

---

### P2-7 无任何速率限制：`/admin` 可爆破密码，`/sub`、`/s/*`、`/raw` 可放大上游请求

**位置**：`src/server/router.ts:478-483`（`adminOk`）、`src/server/router.ts:551-570`、`src/fetch/subfetch.ts:55-56,71-72`（`timeoutMs 30000` × `retries 2` × 5 个 UA ≈ 最多 10 次尝试/源）

**现象**：`ADMIN_TOKEN` 一旦采用弱口令即可无成本爆破（无限流、无锁定、无审计）；`/sub` 每次请求都会重新拉全部上游源，最坏 10 次尝试 × 30 s 超时，且 `Promise.all` 无并发上限（源多时触发 CF 子请求上限/CPU 超时）。

**证据**：代码层面 `adminOk` 无计数；`subfetch.ts:71-72` 的 `for (ua of sequence) for (i<retries)` 组合 = 最多 `(4+1+重复 UA 去重)×2` 次请求，单源最坏 300 s。

**建议修复**：登录失败做指数退避 + 可选 KV 计数（IP+分钟窗口）；订阅/raw 加短时缓存（`00-lead.md` 已提到）与并发信号量（≤5）；`fetchSubscription` 的总预算超时（如 20 s）而不是每尝试 30 s。

---

### P2-8 去重键仍过粗：同机同端口不同密码/不同 UUID 的节点会被吞掉

**位置**：`src/server/router.ts:27-37`（键 `type|server|server_port`）

**现象**：并行修复把键从 `server:port` 改成 `type|server|port`，解决了「同机 ss 与 trojan 共用 443 被合并」，但**同类型多用户**场景（同一机场同一入口、不同密码/UUID/SNI）依然会被合并成一个节点 —— 这是订阅聚合的常见情形，等于静默丢节点。

**证据**：

```js
sources = 'ss://…cGFzczE@1.2.3.4:8388#A\nss://…cGFzczI@1.2.3.4:8388#B'   // 仅密码不同
POST /api/build -> nodeCount = 1, preview = [{"tag":"A","type":"shadowsocks","server":"1.2.3.4"}]
```

**建议修复**：去重键纳入凭据指纹（`type|server|port|sha256(password/uuid/sni)` 或直接 `type|server|port|tag`）；或仅在 `server+port+tag` 全同才算重复。

---

### P2-9 请求体无上限：dev-server 先把整包读进内存再鉴权

**位置**：`src/dev-server.ts:10-18`、`api/index.ts:18-25`、`src/server/router.ts:105/126/533/541`（`request.json()`）

**现象**：两个 Node 入口都用 `for await (chunk)` 把 body 全量拼进 Buffer，**在任何鉴权判断之前**；`router.ts` 侧也无 `content-length` 检查。20 MB 实测被完整接收并写入 KV（CF KV 单值上限 25 MiB，超限时表现为 500 而非 413）。大 body 是 P0-2 崩溃的前置条件，也是内存 DoS 的入口。

**证据**：

```bash
$ node -e "process.stdout.write(JSON.stringify({sources:['x'.repeat(20*1024*1024)]}))" > /tmp/big.json
$ curl -s -o /dev/null -w '%{http_code} time=%{time_total}s\n' -X PUT \
    -H 'Cookie: subkit_admin=adm1n' -H 'content-type: application/json' \
    --data-binary @/tmp/big.json http://127.0.0.1:8898/api/sources
200 time=0.098s
$ ls -lh /tmp/subkit-data2/sources.json
-rw-r--r--  20M  /tmp/subkit-data2/sources.json      # 20MB 原样落盘
```

**建议修复**：入口处先看 `content-length` 与累计字节数，超过阈值（如 1 MiB；配置正文可放宽到 5 MiB）立即 `400/413` 并停止读取；`router.ts` 也加一层长度校验（Worker 侧 `request.headers.get('content-length')`）。

---

### P2-10 API 形状不一致导致崩溃：`/api/build` 只要 `sources` 是数组就 500；`/api/sources` 不校验元素类型

**位置**：`src/server/router.ts:156`（`splitSources(body.sources ?? '')`）、`src/server/router.ts:23-25`、`src/server/router.ts:540-543`（`putSources` 直接存数组）、`src/store/settings.ts:63-65`

**现象**：`/api/sources` 存的是**数组**，`/api/build` 要的是**字符串**；把同一份数据直接喂给 `/api/build` 就 500（P1-4）。`/api/sources` 也接受任意元素（数字/对象/null），之后 `/raw`、`/sub` 里 `src.split(...)` 直接 `TypeError`。

**证据**：

```js
POST /api/build {"sources":["ss://…@1.2.3.4:8388#A"]}
  -> THROW TypeError: raw.split is not a function        （HTTP 侧：internal error: raw.split is not a function）

PUT /api/sources {"sources":[123,null,{"a":1}]} -> 200
GET /api/sources -> [123,null,{"a":1}]
GET /raw -> THROW TypeError: text.split is not a function or its return value is not iterable
```

**建议修复**：`/api/build` 接受 `string | string[]`（`Array.isArray ? join('\n') : String(...)`）；`/api/sources` 过滤/拒绝非字符串元素并限制条数与总长度。

---

### P2-11 路由 id 抽取过宽 + 两套短码语义：`/api/configs/<id>/extra` 静默失效、`/sub/:id` 与 `/s/:code` 混用

**位置**：`src/server/router.ts:524-527`、`src/server/router.ts:572-575`（`path.split('/').pop()`）、`src/server/router.ts:577-585`（`/sub/:id` 用 preset.id、`/s/:code` 用短码）

**现象**：`path.split('/').pop()` 不校验段数，`/api/configs/<realId>/extra` 会把 `extra` 当 id → `DELETE` 返回 `200 ok` 但什么都没删（调用方以为删了）；`/api/configs/` 落到 405。订阅侧 `/sub/<presetId>` 与 `/s/<code>` 用的是**不同标识**，传错一律 404（`/sub/<short>` → 404，已实测），文档也未区分。

**证据**：

```js
GET    /api/configs/<id>/extra -> 404        // id 被当作 'extra'
DELETE /api/configs/<id>/extra -> 200        // 假的成功，配置数量不变
GET    /api/configs/           -> 405
GET    /sub/<short>            -> 404 ; GET /sub/<presetId> -> 200
```

**建议修复**：正则锚定 `^/api/configs/([a-z0-9]{8})$`，多余段直接 404；`/sub/:x` 与 `/s/:x` 都先试短码、再试 id（或统一成 `/s/:code` 一种入口），并更新 README 的 API 表。

---

### P2-12 未处理的 HTTP 方法穿透到「伪装」分支（404 或直接被 proxy 转发），而不是 405

**位置**：`src/server/router.ts:530-544`（`if (path === '/api/settings') { if GET … if PUT … }` 没有兜底 return）、`src/server/router.ts:587-602`

**现象**：`POST/DELETE/OPTIONS /api/settings`、`POST /api/sources`、`GET /api/build` 都不命中内层分支，继续往下走到伪装逻辑：`mask=off` 时变成 `404 not found`（应为 405）；`mask=proxy` 时**被转发到上游**（见 P1-3 实测 `POST /api/settings -> 200 UPSTREAM method=GET url=/api/settings`），等于伪装模式额外扩大了攻击面。

**证据**：

```js
mask=off:   POST /api/settings -> 404 ; DELETE /api/settings -> 404 ; OPTIONS /api/settings -> 404 ; GET /api/build -> 404
mask=proxy: POST /api/settings -> 被转发（200，上游收到 /api/settings）
```

**建议修复**：每个 `/api/*` 分支末尾 `return json({ok:false,message:'method not allowed'}, 405)`；且在 `/api/` 前缀整体兜底 404，不让任何 `/api/*` 请求落到伪装分支。

---

## P3（整洁 / 可维护性）

### P3-1 TG 通知在任何入口都没有接线，`notify()` 是死代码；`ACCESS_TOKEN` 未使用

**位置**：`src/server/router.ts:15`（Env 声明）、`src/server/router.ts:332-343`（`notify`）、`src/worker.ts:5-14`、`src/dev-server.ts:21-28`、`api/index.ts:27`

**现象**：三个入口都没传 `TG_TOKEN`/`TG_ID`，`notify()` 第一行即 return —— 线上永远不会发通知（功能存在但不可用）；`ACCESS_TOKEN` 只在类型里出现，无任何读取点。此外 `void notify(...)` 没有 `ctx.waitUntil`，Worker 在响应返回后可能截断请求；`text` 里 `url.pathname` 未做 HTML 转义，Telegram `parse_mode: 'HTML'` 会因路径含 `<` 而失败。

**证据**：`grep -rn "TG_TOKEN\|ACCESS_TOKEN" src api` 只命中声明与 router 内部；`worker.ts:5` 的 env 类型里根本没有 `TG_TOKEN`。

**建议修复**：抽 `buildEnv(env)` 统一映射（含 TG_TOKEN/TG_ID）；Worker 侧用 `ctx.waitUntil(notify(...))`；发送前 `escapeHtml(pathname)`；`ACCESS_TOKEN` 要么实现（管理台访问态）要么删掉。

---

### P3-2 死代码与硬编码：`templateOf` 未被调用、`EXT` 与 `NAMES` 历史残留、`Uri` 拼接未编码

**位置**：`src/server/router.ts:89-92`（`templateOf`）、`src/server/router.ts:345-349`（`EXT`）、`src/server/router.ts:592`（`target + path + search` 字面拼接）

**现象**：`templateOf` 无任何引用（`buildInputFor` 自己解析）；`EXT`/`Upload` 之类命名残留；`target.replace(/\/$/,'') + path` 未编码（见 P1-3）。

**建议修复**：删死代码；统一用 `new URL(path, target)` 拼装并显式 `encodeURI`。

---

### P3-3 Cookie 设计偏弱：值即 ADMIN_TOKEN 原文、7 天、无轮换/无登出、token 走 query

**位置**：`src/server/router.ts:512-515`、`src/server/router.ts:485-494`（登录页 GET 表单）

**现象**：`set-cookie: subkit_admin=<ADMIN_TOKEN 原文>; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`（`Secure` 仅 https 时加，已由并行修复补上）。问题：cookie 里就是长期密码本身（一旦泄漏无法只作废会话）、无撤销/登出、7 天过长、缺 `__Host-` 前缀；登录页是 `method="get"` → **密码进 URL**（浏览器历史、反代日志、Referer）；`ADMIN_TOKEN` 也可直接放在任意 `/api/*` 的 `?token=` 里（同样进日志）。

**证据**：

```bash
$ curl -s -D - -o /dev/null "http://127.0.0.1:8898/admin?token=adm1n" | grep -i set-cookie
set-cookie: subkit_admin=adm1n; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800
```

**建议修复**：改为「登录时用 token 换一个随机会话 id（KV 存 `sess:<id> → exp`，TTL 1 天）+ 登出接口」；登录表单改 POST；`__Host-` 前缀 + `Secure` 强制；`?token=` 仅用于换取 cookie 后 302 到干净 URL。

---

### P3-4 密码比较非常量时间（时机攻击面）

**位置**：`src/server/router.ts:481-482`

**现象**：`token === env.ADMIN_TOKEN` 与 `cookieOf(...) === env.ADMIN_TOKEN` 都是 `===` 字符串比较，长度不同即提前返回。远程可利用性低（需大量样本），但作为「鉴权最后一关」应做定长比较。

**建议修复**：`crypto.subtle.digest` 后逐字节常量时间比较，或 `timingSafeEqual` 等价实现（先 hash 到等长再比）。

---

### P3-5 `maskPage` 把 `SUB_NAME` 未转义拼进 HTML

**位置**：`src/server/router.ts:605-613`

**现象**：`<em>Thank you for using ${name}.</em>`，`name = env.SUB_NAME`；运维若把 `SUB_NAME` 设成含 `<script>` 的串即自伤（XSS 在伪装页）。属运维可控输入，定 P3。

**建议修复**：转义 `& < > " '`（或强制 `SUB_NAME` 只允许 `[A-Za-z0-9 _.-]`）。

---

### P3-6 UI 交互细节：阻塞式 `confirm`/`alert`、剪贴板需安全上下文、保存后不回填新 token

**位置**：`src/server/ui.ts:447-451`（`confirm('删除？')`）、`src/server/ui.ts:496/502`（`alert`）、`src/server/ui.ts:325-330`（`navigator.clipboard`）、`src/server/ui.ts:409-427`（保存设置后只更新 `state.settings`，不回填 `#set-token`/`#set-guest`）、`src/server/ui.ts:341-346` + `312-323`（`loadSubs` 无 401/空值保护）

**现象**：
- 删除只靠 `confirm`，无撤销、无二次确认文案（配置正文一删不可恢复）；`alert` 阻塞主线程；在嵌入式 webview / 被禁弹窗环境下 `confirm` 恒 false（删除永远失败）或恒 true（误删）。
- `navigator.clipboard` 在 `http://`（非 localhost）不可用，复制按钮静默失败（无 catch）。
- 清空主密码框再保存 → 服务端 `putSettings` 因 `enabled && !token` **重新生成一个新 token**，旧订阅地址全部失效，而 UI 不回填新值 → 用户只能再刷新一次才知道新 token（且旧链接已废）。
- `state.settings = (await sRes.json()).item` 若接口返回 401/异常，`item` 为 undefined，`renderLinks()` 里 `s.token` 抛 TypeError，页面白屏（无错误态）。

**证据**（真实浏览器里点击删除按钮会弹出原生 confirm；`window.confirm` 被覆盖时删除行为随之改变）：

```js
// 覆盖 confirm 模拟被禁弹窗环境
window.confirm = () => false;  // 点击删除 → 永远删不掉
window.confirm = () => true;   // 点击删除 → 直接删
```

**建议修复**：删除改成行内二次确认（或可撤销 toast）；`alert` 换成页面内提示；剪贴板加 `try/catch` + `document.execCommand` 兜底；保存设置后用响应里的 `token/guestToken` 回填输入框并高亮「已更新，旧链接失效」；所有 `await res.json()` 前判断 `res.ok` 并渲染错误态。

---

### P3-7 无 CORS 策略、无 CSP：安全头只覆盖了部分出口

**位置**：`src/server/router.ts:19-21`、`src/server/router.ts:503-516`（已加的安全头）、`src/server/ui.ts:2-6`（内联 style/script）

**现象**：并行修复已给 `/admin` 与订阅加了 `x-frame-options`/`nosniff`/`referrer-policy`/`no-store`（复核通过）。仍缺：全部出口的 `X-Content-Type-Options`（`/raw`、`/api/*`、错误页都没有）、CSP（页面脚本全内联，XSS 无法缓解，P1-7 因此可直接执行）、`Permissions-Policy`/HSTS；CORS 完全未定义（同源可用，但外部调用 `/api` 会失败且无明确报错）。

**证据**：

```bash
$ curl -s -D - -o /dev/null http://127.0.0.1:8897/raw | grep -iE 'nosniff|cache-control'   # 无
$ curl -s -D - -o /dev/null http://127.0.0.1:8898/admin?token=adm1n | grep -iE 'content-security'  # 无
```

**建议修复**：抽 `SECURE_HEADERS` 常量套到所有 `new Response`；管理页加 nonce CSP 并把内联 `<script>` 改成 nonce 标记；明确 CORS 策略（默认不放开，文档写清）。

---

### P3-8 信任 Host 头：`profile-web-page-url` 可被伪造；`viaConverter` 用它拼回源地址

**位置**：`src/server/router.ts:371`（`profile-web-page-url: url.origin`）、`src/server/router.ts:425`（`${url.origin}/raw?token=…`）、`src/dev-server.ts:9`、`api/index.ts:16-17`（`new URL(req.url, proto+'://'+req.headers.host)`）

**现象**：Node 入口用 `Host` 头拼 `url.origin`，Worker 侧 `request.url` 也是 Host 派生。`profile-web-page-url` 直接回给客户端（客户端会把它当「订阅主页」展示/打开）→ 可被指向攻击者域名；`viaConverter` 生成的 `url` 参数同样基于它（虽然该 URL 只发给管理员配置的 `subapi`，但会带上 `settings.token`）。

**证据**：

```bash
$ curl -s -D - -o /dev/null -H "Host: attacker.example" "http://127.0.0.1:8898/$TOK?clash" | grep -i profile-web-page-url
profile-web-page-url: http://attacker.example
```

**建议修复**：`profile-web-page-url` 改用配置项（`SUB_WEB_URL`/`PUBLIC_ORIGIN`）而不是请求 Host；`viaConverter` 同理；`x-forwarded-proto` 只信任可信代理。

---

### P3-9 `wrangler.toml` 与环境变量清单不成体系

**位置**：`wrangler.toml:1-12`、`src/server/router.ts:15`

**现象**：`[vars]` 只留注释掉的 `FETCH_PROXY`，其余（`ADMIN_TOKEN`/`SUB_NAME`/`SUB_UPDATE_INTERVAL`/`TG_*`）全靠文档口口相传；`ADMIN_TOKEN` 用 `wrangler secret` 才是正确姿势但未在配置里标注；KV namespace id 明文（非敏感，但换了账号容易残留）。`compatibility_date = "2026-07-09"` 与 `nodejs_compat` 组合下未验证 `node:fs` 相关路径（FileKV 只在 Node 用，无碍）。

**建议修复**：在 README/`wrangler.toml` 注释里列全 secret 清单与含义；CI 里加一条「未设置 ADMIN_TOKEN 时拒绝部署」的检查（呼应 P0-1）。

---

## 已复核的并行修复（不计入问题）

| 修复项 | 复核方式 | 结果 |
|---|---|---|
| 订阅响应 `cache-control: no-store` + `nosniff` | `curl -D -` 订阅正文 | 存在 ✅（但 `/raw`/`/api/*` 仍缺，见 P2-6） |
| `/admin` 的 `x-frame-options`/`referrer-policy`/`no-store` | 同上 | 存在 ✅ |
| 下载文件名 `SUB_NAME.ext`（原 `subkit-subkit.json`） | 代码 `router.ts:372` | 已改 ✅ |
| 去重键 `type\|server\|port` | `POST /api/build` 混合类型同端口 | 修复 ✅（但多用户同端口仍丢节点，见 P2-8） |
| 多源并发抓取（`Promise.all`） | 代码 `router.ts:60-65` | 已改 ✅（但无并发上限，见 P2-7） |
| base64 输出收集 `uri-list`/`base64` 链接 | 代码 `router.ts:81-83` | 已改 ✅ |

---

## 整体评价

**架构面**：单文件路由 + 四个 KV 实现的抽象很轻，代码量小、可读性好，`handleRequest(request, env)` 的签名让「Workers / Node / Serverless」三端复用非常干净，测试（`tests/server.test.ts`）也覆盖了主要路由。但正因为「一个函数顺序 if 到底」，路由语义完全依赖**书写顺序**：`/admin` → `/api/*` → `/<token>` → `/sub` → `/raw` → `/api/presets` → `/sub/:x` → `/s/:x` → 伪装，任何一段的顺序或前缀判断失误都会互相误伤（token=`admin`/`raw` 两个实例已实证）。这是本轮最值得重构的结构性问题。

**安全面**：默认配置（不设 `ADMIN_TOKEN`）等于把「改订阅源、改伪装代理、读 token」全部交给公网，而 `docker-compose.yml` 和 README 的默认路径正是这个状态；再叠加 `/raw` 的两条免鉴权通路、`/s/:code` 绕过总开关、存储型 XSS、伪装 proxy 的任意路径转发，构成一条从「匿名」到「拿到全部节点 + 内网探测」的完整链路。**建议优先级：P0-1（默认鉴权）→ P0-2（进程崩溃）→ P1-1/P1-2（订阅泄露）→ P1-3（proxy/SSRF）→ P1-7（XSS）**。

**健壮性面**：`handleRequest` 没有统一错误边界，导致「客户端输入 → 500 + 错误信息回显」成为常态（畸形 Cookie 这条甚至不需要凭据）；Node 入口读 body 不在 `try` 内，一个中断上传就能杀死整个进程（Docker 部署下是单点）。KV 层则是典型的「单机假设」：读-改-写无 CAS、list 不翻页、FileKV 键碰撞、Upstash 错误吞掉，在多人/多实例场景都会静默出错，最危险的形态是「保存成功但没保存」。

**可维护性面**：`Env` 里声明了却从未接线的 `TG_TOKEN`/`ACCESS_TOKEN`、三个入口各自手工拼 env（已经漏传一次并造成 P0-3）、`templateOf` 死代码、`NAMES`/`EXT` 残留 —— 都是「改了 A 忘了 B」的温床。建议引入 `buildEnv()` 与一层极简 schema 校验（输入校验 + 输出转义），把本轮 33 条里的 12 条一次性消掉。

**一句话结论**：功能完整度不错，但**默认部署的鉴权与错误边界不合格**——先修 3 个 P0 和 5 个 P1（默认鉴权、进程崩溃、`/raw` 与短链越权、proxy SSRF、XSS、输入校验、无 try/catch），再谈 P2/P3 的结构优化。
