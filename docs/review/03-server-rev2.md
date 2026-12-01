# 服务 / 存储 / 鉴权 / 安全 — 独立复核（rev2）

对象：`src/server/router.ts`、`src/server/ui.ts`、`src/store/*.ts`、`src/dev-server.ts`、`src/worker.ts`、`api/index.ts`、`wrangler.toml`。
方式：只读 + 进程内直调 `handleRequest(request, env)`（不起服务、不改 src），UI 侧用真实浏览器（Playwright）验证。
本文件是 rev2 独立复核稿（lead 已确认写在此路径）。结论以 **16:39:14 快照** 为准：`router.ts 47797a20`、`ui.ts b14e66d0`、`settings.ts f7033303`、`kv.ts ae5eb596`、`upstash.ts 013d9c0e`、`api/index.ts f6018eab`、`dev-server.ts 2e53bdb7`。

## 审查期间已被并行修掉（复核通过，不再计入问题）

| 原问题 | 复核证据 |
|---|---|
| `ADMIN_TOKEN` 未设时 `adminOk` 直接放行 | 已改 `return false`；实测 `/admin` → 503「管理页已禁用」、`/api/settings` 无 cookie → 401；dev-server 会临时生成 token 并打印 |
| `/raw` 在 token 为空时免鉴权 | 已改 `!!qToken && …`；实测默认态 `/raw` → 401 |
| `handleRequest` 无 try/catch（异常打死进程） | 已加 catch（但见 P1-4：改成回显内部 message） |
| dev-server / api 读 body 未包 try（半截上传崩溃） | 已加 catch，仍无大小上限（见 P1-8） |
| proxy 模式无内网拦截 | 已加 `isPrivateHost`（IPv4 生效，IPv6 仍可绕过，见 P1-3） |
| 配置表格 XSS | `loadConfigs` 已用 `esc()`（下拉框漏了，见 P1-6） |
| 三入口 env 漏传 | `worker.ts:11-14`、`api/index.ts:35-40` 已补齐 `ADMIN_TOKEN/TG_*` |

## lead 两个提问的答复

- **(a) `enabled=true` 且 `token=""` 时 `/sub` 免鉴权：是。** `allowed = !settings.token || …`（`router.ts:555`）在空 token 时整体短路。但 API 单次 PUT 造不出该状态（`putSettings` 会自动补 `newId(12)`），只能来自旧版本数据 / 手工导入 KV / 并发 PUT 交错。实测 KV 直写后 `GET /sub` → 200 免凭据拿到完整订阅；`GET /raw` → 401（已修）。
- **(b) token 恰为 `admin` 时 `/admin` 未被路径入口劫持，方向相反**：`/admin` 在 `:503` 先匹配、`pathToken` 在 `:548` 才判断，所以是**订阅入口 `/<token>` 被管理页吃掉**（`GET /admin?sb` → 401 登录页）。

---

## 发现

### P1-1 `token` 为空串即视为「无需鉴权」：`/sub` fail-open

**位置**：`src/server/router.ts:551-561`（`allowed = !settings.token || qToken === settings.token || …`）、`src/store/settings.ts:19`（`DEFAULT_SETTINGS = { enabled:false, token:'' }`）

**现象**：鉴权写成「token 非空才校验」，空 token 等于关闭校验。KV 中若是 `{enabled:true, token:""}`，`/sub`、`/sub?sb` 全部无需凭据返回完整节点；`pathToken` 同样把空 token 当合法。已在 `guestToken` 上修掉 `!!` 判定，但 `!settings.token` 这条短路还在。
**证据**：
```js
// KV: sources=[ss://…@1.2.3.4:8388], settings={enabled:true,token:'',guestToken:''}
F1 GET /sub     -> 200 { "log": { "level": "warn" …   ← 无任何凭据
F1 GET /sub?sb  -> 200 { "log": { "level": "warn" …
F1 GET /raw     -> 401 unauthorized                    ← 已修，/sub 未修
```
**建议修复（最小改法）**：`router.ts:555` 删除 `!settings.token ||`，改为 fail-closed `const need = settings.token || settings.guestToken; if (!need) return 503;`；`settings.ts:32` 侧把「enabled 且 token 为空」视为配置损坏，直接返回 503 提示重新生成，而不是放行。

### P1-2 `/s/:code` 与 `/sub/:presetId` 绕过总开关与主密码，短码 6 位且无频控

**位置**：`src/server/router.ts:455-464`（`buildByPreset` 内部硬造 `{enabled:true, token:''}`）、`:582-590`（`/sub/:id`、`/s/:code`）、`src/store/presets.ts:19-24`（`newId(6)`，字符集 32 ≈ 1e9）

**现象**：短链完全不看 `settings.enabled` 与主 token。关掉总开关、设了主密码，只要拿到/枚举到 6 位短码或预设 id 就能拉完整订阅，且这两条路径无频控、无审计。`/sub/:id` 用 preset.id、`/s/:code` 用短码，两套标识语义混用。
**证据**：
```js
// settings={enabled:false,token:'MASTER'}; POST /api/presets -> short=ec3qyk id=f6neit4c
H1 /sub                 -> 403 subscription disabled   ← 总开关生效
H1 /sub?token=MASTER    -> 403 subscription disabled   ← 主密码生效
H2 /s/ec3qyk            -> 200 { "log": … }            ← 绕过
H2 /sub/f6neit4c        -> 200 { "log": … }            ← 绕过
```
**建议修复（最小改法）**：`buildByPreset`（`:458`）改读真实 settings 并 `if (!s.enabled) return 403`（短码仍作独立凭据）；`newId(6)` → `newId(12)`；对 `/s/*`、`/sub/*` 加每 IP 每分钟计数。

### P1-3 `mask.mode=proxy`：`isPrivateHost` 只认点分四段 IPv4，IPv6 回环直接放行；路径透传 + 方法降级 + 无超时/大小上限

**位置**：`src/server/router.ts:596-618`（proxy 分支）、`:620-631`（`isPrivateHost`）、`:591`（redirect 开放跳转）

**现象**：`isPrivateHost` 用 `^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$` 判断，**`[::1]`、`[::ffff:127.0.0.1]` 一律放行**；再叠加任意 path 透传（`/../../etc/passwd` → 上游收到 `/etc/passwd`）、方法被降级为 GET、`fetch` 默认跟随 302、`arrayBuffer()` 全量入内存且无超时/大小上限，仍构成完整 SSRF/内存 DoS 面。
**证据**（本机在 `::1` 起回显上游，target 指向它）：
```js
G3 GET  /latest/meta-data/  -> 200 {"secret":"INTERNAL","method":"GET","path":"/latest/meta-data/"}
G3 POST /anything           -> 200 {"secret":"INTERNAL","method":"GET","path":"/anything"}     ← POST 降级为 GET
G3 GET  /../../etc/passwd   -> 200 {"secret":"INTERNAL","method":"GET","path":"/etc/passwd"}   ← 路径穿越
G3 target=http://127.0.0.1:1（IPv4 对照）-> 502 bad target                                     ← 只拦了 IPv4
```
**建议修复（最小改法）**：`isPrivateHost` 先 `host.replace(/^\[|\]$/g,'')`，用 `net.isIP()` 分 IPv6 分支（`::1`/`fc00::/7`/`fe80::/10`/`::ffff:` 映射回 IPv4 再判）；`fetch` 加 `redirect:'manual'` + `AbortSignal.timeout(5000)`；`path` 用 `new URL(path,target)` 并拒绝含 `..`/`%2f` 的段；响应超 2 MiB 直接 502。

### P1-4 错误边界只做到「不崩溃」：异常变 500 且回显内部 message，未授权即可触发

**位置**：`src/server/router.ts:637-645`（catch 直接把 `message` 写进响应）、`:471-475`（`cookieOf` 的 `decodeURIComponent`）、`:105/126/533/541`（`await request.json()`）、`src/store/{configs,presets}.ts`（`JSON.parse` 无保护）

**现象**：try/catch 兜住了异常（不再打死进程），但把 `err.message` 原样回显、状态码统一 500（客户端输入错应为 400）。畸形 Cookie 在 `adminOk` 里先触发 `decodeURIComponent` → **无凭据即可**打出 500 并泄露实现细节；KV 里一条脏数据会让整个列表接口 500。
**证据**：
```js
F3a PUT /api/settings body="<html>"       -> 500 {"ok":false,"message":"Unexpected token '<', \"<html>\" is…"}
F3b GET /api/settings cookie=%zz（无凭据）-> 500 {"ok":false,"message":"URI malformed"}
F3c POST /api/build sources=[…]           -> 500 {"ok":false,"message":"raw.split is not a function"}
G1  GET /api/configs（KV config:broken='{"oops"') -> 500 {"ok":false,"message":"Expected ':' after property name…"}
```
**建议修复（最小改法）**：catch 只回 `{ok:false,message:'internal error'}` + `console.error(err)`；`cookieOf` 的 `decodeURIComponent` 包 try/catch（坏 cookie 当无 cookie）；封装 `readJson()` 统一 400；`getConfig/getPreset/list*` 的 `JSON.parse` 加 try/catch 跳过坏条目。

### P1-5 `PUT /api/settings` 零校验：`token` 传数字造成全员 401 自锁，traffic 负数 / mask.mode 任意 / configId 不存在均可落库

**位置**：`src/server/router.ts:531-537`（`putSettings(env.KV, body)` 直接透传）、`src/store/settings.ts:32-54`（只做 `??` 覆盖，无类型/范围校验）

**现象**：任意类型都能落库。`token` 传数字后所有比较变成 `'12345' === 12345` → 永假 → **管理员自己被锁在门外，只能清 KV**；`traffic` 负数写入负数 `subscription-userinfo`；`mask.mode='zzz'` 静默失效；`configId` 指向不存在配置时静默回落内置模板（用户以为在用模板）；`enabled:'yes'` 落库为字符串。
**证据**：
```js
F2 {"enabled":true,"token":12345}                  -> 200 item.token=12345（number）
G2 /sub?token=12345 -> 401 ; /12345?sb -> 404 ; /raw?token=12345 -> 401        ← 自锁
F2 {"traffic":{"total":-5,"used":-1,"expire":-9}}  -> 200 ; subscription-userinfo: download=-1073741824; total=-5368709120…
F2 {"mask":{"mode":"zzz"}} -> 200 ；GET /whatever -> 404（静默失效）
F2 {"singboxConfigId":"nope"} -> 200 ；GET /sub?sb -> 200（用的是内置默认模板）
F2 {"enabled":"yes"} -> 200 item.enabled === "yes"
```
**建议修复（最小改法）**：`router.ts:534` 前加 `validateSettings(body)`（手写 30 行）：token/guestToken 必须 string 且匹配 `^[A-Za-z0-9_-]{8,64}$`、两者不得相同；`enabled` 必须 boolean；`mask.mode ∈ off|nginx|redirect|proxy` 且 proxy/redirect 时 target 必须是 http(s) URL；`traffic.*` 非负有限数；`*ConfigId` 必须 `getConfig()` 命中。失败返回 400 + 字段名，不写库。

### P1-6 UI 内联脚本 XSS：`configOptions()` 漏了 `esc()`，浏览器实测 `onerror` 执行

**位置**：`src/server/ui.ts:332-340`（`configOptions` 里 `c.id`/`c.name`/`c.version` 直接拼串）、`:435-436`（写入 `innerHTML`）；对照已修处 `:441-443`（表格已 `esc()`）

**现象**：本轮修复给配置表格加了 `esc()`，但**绑定下拉框 `configOptions()` 没同步**。配置名含 `</option></select><img src=x onerror=…>` 会闭合 `<select>` 并把 `<img>` 插进 DOM，事件真的执行 —— 即「转义修在表格、漏在下拉框」。管理页无 CSP，一旦执行即可同源调用全部 `/api/*`（改订阅源、改 mask 做 SSRF）。
**证据**（Playwright 真实浏览器，dev-server `:8901`，注入 `name=</option></select><img src=x id=pwn2 onerror="window.__xss=2">PWN`）：
```json
{ "xssFlag": 2, "injectedImgInOptionList": true,
  "bindHtmlSnippet": "<option value=\"hdqa82fu\"></option><img src=\"x\" id=\"pwn2\" onerror=\"window.__xss=2\">PWN · 1.15",
  "tableHtmlSnippet": "…<td class=\"n\">&lt;/option&gt;&lt;/select&gt;&lt;img …&gt;PWN</td>…" }
// 同一页面：表格已转义（安全），下拉框未转义（window.__xss=2 已执行）
```
**建议修复（最小改法）**：`configOptions` 里三个字段各自套 `esc()`，或改用 `new Option(text, value)`（天然不解析 HTML）；`renderLinks()`（`:321`）的 `innerHTML` 换 `textContent`。根因治理：`/admin` 加 CSP `default-src 'none'; script-src 'nonce-…'; style-src 'unsafe-inline'; img-src data:`，再漏一处也无法执行。

### P1-7 KV 层一致性问题：CF list 不翻页、Upstash 吞错且用 `KEYS`、FileKV 撞键、读-改-写无 CAS

**位置**：`src/store/kv.ts:54-57`（丢弃 `cursor`）、`:71-74`（FileKV key 归一化）、`src/store/upstash.ts:9-38`、`src/store/settings.ts:32-54`、`src/server/router.ts:194-212`（preset PUT 同样 read-modify-write）

**现象**：四个实现语义不一致且会静默出错：CF 单页上限 1000 key → 第 2 页永不读；Upstash 用 `KEYS`（O(N) 阻塞、生产常禁用）且**不检查 `res.ok`**，401 时 `put` 返回 `undefined`（假成功）、`get` 返回 `null`；FileKV 把 `:`、`/` 都替换成 `_` → 不同 key 写同一文件；并发 `putSettings` 后写者覆盖前者。
**证据**：
```js
F6a CFKV.list（mock 返回 cursor:'C2', list_complete:false）-> ["config:001"]     ← 第二页丢弃
F6b Upstash 401 -> get: null | put: undefined | list: []                          ← 无异常、假成功
F6c Upstash.list 实际命令 -> ["KEYS","config:*"]
F6d FileKV put('config:a/b')+put('config:a_b') -> get('config:a/b')={"w":"under"} | list=["config_a_b"]
F6e 并发 putSettings({groupName:'A'})+({naming:{emoji:true}}) -> {"enabled":false,"token":"","naming":{"emoji":true}}  ← groupName 丢失
```
**建议修复（最小改法）**：`CloudflareKV.list` 循环 `while (cursor)` 到 `list_complete`；`UpstashKV.command` 首行 `if (!res.ok) throw new Error('upstash '+res.status)`，`KEYS` 换 `SCAN`（或维护 `idx:config` Set）；FileKV 用 `encodeURIComponent(key)`；`putSettings` 末尾加「写前重读比对 updatedAt，不一致 409」的最小乐观锁。

### P1-8 两个 Node 入口先全量读 body 再鉴权，且无大小上限

**位置**：`src/dev-server.ts:16-27`、`api/index.ts:19-27`；`api/index.ts:6-13`（MemoryKV 回退）

**现象**：入口用 `for await` 把 body 整包拼进 Buffer，**发生在任何鉴权之前**，也没有 `content-length` 限制：匿名者 POST 8 MB（或更大）JSON 到 `/api/sources`，服务端全量接收并原样落盘/驻留内存。另：未配 Upstash 时回退模块级 `MemoryKV`，Serverless 冷启动即丢全部数据且仍返回 `ok:true`。
**证据**：
```bash
node -e "process.stdout.write(JSON.stringify({sources:['x'.repeat(8*1024*1024)]}))" > big.json
curl -s -o /dev/null -w 'status=%{http_code} time=%{time_total}s\n' -X PUT -H 'cookie: subkit_admin=<token>' \
  -H 'content-type: application/json' --data-binary @big.json http://127.0.0.1:8901/api/sources
# status=200 time=0.042s ; .data/sources.json 落盘 8.0M      ← 无 413、无上限
```
**建议修复（最小改法）**：入口先判 `content-length`（>2 MiB 直接 413），读 body 累加字节超阈值即 `req.destroy()`；`readJson()` 再兜一层；`api/index.ts` 未配 Upstash 时返回 503「存储未配置」而非回退 MemoryKV。

### P2-1 路由优先级：token 取 `admin`/`raw` 或含 `/`、空格时互相误伤

**位置**：`src/server/router.ts:503`（`/admin` 先匹配）、`:548-551`（`pathToken`）、`:563-570`（`/raw`）、`src/server/ui.ts:315`（前端 `encodeURIComponent(token)` 拼链接）

**现象**：`/<token>` 是 README 主推入口，但在 `/admin` 之后判断且要求「单段 + 字符串严格相等」：token=`admin` → 订阅入口被管理页吃掉；token=`raw` → `/raw` 被订阅分支抢走（外部转换器拿到渲染好的配置而非链接列表，`subapi` 集成静默失效）；token 含 `/`、空格 → 路径入口 404，UI 用 `encodeURIComponent` 生成的链接同样 404（前后端编码规则不一致）。
**证据**：
```js
F4a token=admin  GET /admin?sb      -> 401 <!doctype html>…（登录页，订阅入口死）
F4b token=raw    GET /raw?token=raw -> 200 { "log": { "level": "warn" … }   ← 本该是 base64 链接列表
F4c token="a/b"  GET /a%2Fb?sb（UI 生成的链接）-> 404 not found
```
**建议修复（最小改法）**：把「单段且等于 token」判断提到 `/admin` 之前，或改显式前缀 `/t/<token>`；保存时拒绝保留字（`admin/api/raw/sub/s/health`）与非 `[A-Za-z0-9_-]` 字符；前后端共用同一个 `subUrl()`（前端 `encodeURIComponent`，后端 `decodeURIComponent(seg)` 后比较）。

### P2-2 `/api/*` 未处理方法穿透到 404/伪装分支（应为 405），`mask=proxy` 时还会被转发上游

**位置**：`src/server/router.ts:531-547`（各 `/api/*` 分支无兜底 return）、`:593-618`（伪装分支）

**现象**：`POST /api/settings`、`DELETE /api/sources`、`GET /api/build` 不命中内层分支后继续往下走：`mask=off` 时表现为 404（语义应为 405）；`mask=proxy` 时被**转发到上游**（`POST /api/settings` → 上游收到 `GET /api/settings`），伪装模式额外扩大攻击面。
**证据**：
```js
F5a POST /api/settings（mask=off）        -> 404 not found
E6  mask=proxy: POST   /api/settings      -> 200 "UPSTREAM method=GET url=/api/settings"
E6  mask=proxy: DELETE /api/settings      -> 200 "UPSTREAM method=GET url=/api/settings"
```
**建议修复（最小改法）**：每个 `/api/*` 分支末尾 `return json({ok:false,message:'method not allowed'},405)`；`/api/` 前缀整体兜底 404，保证任何 `/api/*` 都不落到伪装分支。

### P2-3 Cookie/口令设计偏弱：值即 `ADMIN_TOKEN` 原文、7 天、无登出、GET 表单把密码放 URL、比较非常量时间

**位置**：`src/server/router.ts:479-483`（`===` 比较）、`:513-518`（`set-cookie`）、`:487-495`（`loginPage` 用 `method="get"`）

**现象**：会话 cookie 就是长期密码本体，泄漏后无法单独作废；`Max-Age=604800`；无登出/无轮换/无 `__Host-` 前缀；登录表单 GET → 密码进浏览器历史、反代 access log、Referer；`?token=` 还可直接放在任意 `/api/*` URL 上；比较用 `===`（非常量时间，属鉴权最后一关）。
**证据**：
```bash
curl -s -D - -o /dev/null "http://127.0.0.1:8901/admin?token=310ca4657800" | grep -i set-cookie
# set-cookie: subkit_admin=310ca4657800; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800
```
**建议修复（最小改法）**：`/admin?token=` 命中后签发随机 `sess:<id>`（KV 存 TTL 1 天）再 302 到干净 URL；加 `POST /api/logout`；登录表单改 POST；cookie 加 `__Host-` 前缀并强制 `Secure`；`adminOk` 改成「先 `crypto.subtle.digest` 再逐字节比较」的常量时间实现。

### P2-4 边界一致性：`/raw` 不看 `enabled`、`/api/health` 未授权、KV 无 TTL/无版本前缀

**位置**：`src/server/router.ts:563-570`（`/raw` 无 `enabled` 判断）、`:520`（`/api/health` 在门禁之前）、`src/store/settings.ts:17-18`（`settings`/`sources` 裸键）、`src/store/kv.ts`（`put` 无 TTL）

**现象**：`enabled=false` 时 `/sub` 403，但 `/raw?token=` 仍 200（同一份节点数据两个出口策略不一致）；`/api/health` 未鉴权；键名 `settings`/`sources` 与业务前缀混用、无 `v1:` 版本前缀、全程无 TTL（配置正文最长 25 MiB 永久驻留）；删预设不级联删 `short:<code>`、删配置不清 `settings.*ConfigId`（悬挂引用 → 订阅静默回落内置模板）。
**证据**：
```js
H1 enabled=false: /sub?token=MASTER -> 403 subscription disabled
H1 enabled=false: /raw?token=MASTER -> 200 c3M6Ly9ZV1Z6TFRJMU5p…（同一份节点仍可取）
F5c GET /api/health（无凭据）-> 200 {"ok":true,"time":"2026-12-01T08:39:14.920Z"}
```
**建议修复（最小改法）**：`/raw` 首行加 `if (!settings.enabled) return 403`；`/api/health` 只返回 `{ok:true}` 或纳入管理鉴权；键统一加 `v1:` 前缀；`deleteConfig` 级联清绑定、删预设同时删 `short:*`；短链映射与临时计数加 TTL。

---

## 整体评价

本轮最危险的「默认部署零鉴权」「`/raw` 免鉴权」「配置名 XSS」「半截上传打死进程」在审查期间已被并行修掉，说明问题不是「没人发现」而是「修一处漏一处」——同一类缺陷往往在相邻的第二个出口继续存在（`loadConfigs` 修了 `configOptions` 没修、`/raw` 修了 `/sub` 没修、IPv4 拦了 IPv6 没拦）。结构上仍是「一个函数顺序 if 到底 + 四个语义不一致的 KV 实现」，路由语义完全依赖书写顺序、鉴权散落 6 处各自为政，建议先把 `authorize()`、`readJson()`、`buildEnv()`、`validateSettings()` 四个横切点抽出来复用，再谈功能扩展。修复优先级：P1-1/P1-2（订阅鉴权 fail-open 与短链越权，直接泄露节点凭据）→ P1-3（SSRF 绕过）→ P1-4/P1-5（错误回显与设置零校验）→ P1-6（XSS 漏转义）→ P1-7/P1-8（KV 一致性与 body 上限）。
