# r8 · API 契约 / 并发 / KV 一致性 / 安全复核

只读审查 `src/**`，未改代码、未动 git、未 npm install。测试手段：进程内 `handleRequest`（可控 KV 桩）+ 本地 dev server（`:8899`）+ 裸 socket。
测试版本（审查期间源码在活动修改，结论以此 sha1 为准，2026-12-02 09:31）：
`router.ts 5298fe31`、`ui.ts e3b8ae13`、`kv.ts db4c815d`、`file-kv.ts fa9c5432`、`upstash.ts 4300e77d`、`configs.ts 3e8d6e82`、`settings.ts 664319bd`。
复现脚本全部是 runnable 的 `.r8/*.mjs`（matrix / auth / ratelimit / ssrf / trunc / kvmatrix / kvscale / cfgsize / conflict / builds / conc-mem / lost / src-race）。

结论分布：**P0 0 · P1 7 · P2 3 · P3 2**。

### P1 方法矩阵：405 缺 `Allow`，未知 `/api` 路径报 405 而非 404，`/sub` 与 `/admin` 不校验方法
命令：`node .r8/matrix.mjs`（44 个 方法×端点 组合，ADMIN cookie）
```
GET     /api/unknown      405  ct=application/json  allow=-  {"ok":false,"message":"method not allowed"}
OPTIONS /api/configs      405  ct=application/json  allow=-  {"ok":false,"message":"method not allowed"}
POST    /sub?token=...    422  ct=text/plain         allow=-  no nodes        ← 应 405
OPTIONS /sub?token=...    422  ct=text/plain         allow=-  no nodes        ← 应 405/204
POST    /admin            200  ct=text/html          allow=-  <!doctype html>  ← 任意方法放行
POST    /api/configs      200  ct=application/json  allow=-  {"ok":true,...}   ← 无 201/Location
DELETE  /api/configs/nope 200  {"ok":true}           ← 而 GET/PUT 同一 id 是 404
OPTIONS /api/health       200  {"ok":true}           ← 与其它 OPTIONS 不一致
```
建议：405 统一补 `Allow`（RFC 7231 §6.5.5）；未知 `/api/*` 返回 404（现在 401/405 混用，未认证 401、认证后 405，还形成存在性 oracle）；订阅与 `/admin` 先判方法，仅 GET/HEAD 放行；POST 创建返回 201 + `Location`。

### P1 错误契约分裂：同一类失败三种错误体，409 被当成"任何写失败"，且回显内部错误
命令：`node .r8/conflict.mjs`、`node .r8/builds.mjs`、curl 413
```
A 配置 KV 写失败        -> 409 {"message":"KV 写入失败: quota exceeded"}  ← 应 5xx，且泄露底层错误
B 设置版本冲突          -> 500 {"message":"internal error"}              ← 同类冲突是 500，与 A 不一致
C 请求体 >2MB           -> 413 text/plain "payload too large"            ← 非 JSON 契约（dev-server 层）
D /api/build content:123 -> 500 internal error                           ← 类型错误应 400（body.content.trim 抛）
E /api/build core:"bogus" -> 200（静默当 singbox）                        ← 应 400
F /api/build inline mihomo YAML -> 400 "不是合法 JSON"                    ← 应走 validateYamlConfig
```
错误体三种形状：`/api/*` → JSON `{ok,message}`；`/sub` `/raw` → 纯文本 `no nodes|unauthorized|too many requests`；未知路径 → `not found`。
建议：定义 `{ok:false,code,message}` 并覆盖 400/404/405/409/429/5xx；写失败用 500/503 且不回显 `err.message`；`handleBuild` 按 `body.core` 选 YAML/JSON 校验并做类型守卫；订阅侧保留纯文本但在 README 声明为契约的一部分。

### P1 并发（正面结论）：单进程 `withLock` 真串行，400 并发零丢字段
命令：`node .r8/conc-mem.mjs`（20 组 × 20 条并发 `PUT /api/settings`，每条打不同字段）
```
status分布 {"200":400} 耗时 43ms
最终 {"groupName":"G1","subapi":"https://s1.example.com","enabled":true,"naming":{"emoji":true,"prefix":true,"sort":true},
      "traffic":{"total":10,"used":5,"expire":1234},"mask":{"mode":"nginx",...},"token":"tok-main-1","guestToken":"gt-1","version":400}
```
HTTP 层（FileKV + dev server）20 并发 `PUT /api/settings {"groupName":"G<i>"}`：
```
200 ×20  →  groupName=G20  version=26（20 次写入连续递增，无重试/无 500）
```
结论：`kv.ts:83 withLock` 的 promise 链与 `settings.ts:99` 的 version 读回校验在单进程内有效；`PUT /api/configs/:id` 20 并发也是 200×20、last-write-wins、`createdAt` 保留（整体替换，不存在字段级丢失）。**但这只是单进程语义。**

### P1 并发（跨实例）：设置丢更新；FileKV 固定 `.tmp` 名字导致并发写 500 与数据损坏
命令：`node .r8/lost.mjs .r8/d2`（10 个子进程同一时刻各写一个不同字段，共享同一 FileKV 目录，跑 3 回合，模拟多副本）
```
round0 version=8         非200子进程=2 丢失字段=["naming.emoji"]
round1 version=3         非200子进程=8 丢失字段=["naming.emoji"]
round2 version=undefined 非200子进程=5 丢失字段=[groupName,subapi,naming.emoji,naming.sort,traffic.total,traffic.used,traffic.expire,mask.mode,guestToken]
  失败样本: unhandled Error: ENOENT: no such file or directory,
            rename '.r8/d2/c2V0dGluZ3M.json.tmp' -> '.r8/d2/c2V0dGluZ3M.json'
```
`round2 version=undefined` 说明文件已被写成半截 JSON，`getSettings` 走坏数据兜底返回默认值（等于 token/开关全丢）。
同进程内 20 并发 `PUT /api/sources`（`putSources` 没有加锁，`router.ts:556`）：
```
状态分布 {"200":5,"500":95} 非200 95
unhandled Error: ENOENT: rename '.../c291cmNlcw.json.tmp' -> '.../c291cmNlcw.json'
  at FileKV.put (file-kv.ts:37) ← putSources (settings.ts:118) ← route (router.ts:556)
```
建议：`file-kv.ts:35` 改成 `tmp = path + '.' + randomUUID()`（并发写不同 tmp，rename 原子替换）；`putSources` 套 `withLock('sources')`；版本冲突重试耗尽后返回 409 + `Retry-After` 而不是 500；CF KV 无 CAS，多 isolate 场景要靠 Durable Object 或"单键全量 CAS"设计——文档里应写明"单副本"前提。

### P1 限流：`cf-connecting-ip` 无条件下信任 → 轮换即完全绕过；`/sub` 与 `/<token>` 共桶；`/admin`、`/api` 无限流
命令：`node .r8/ratelimit.mjs`（进程内，每段前 `resetRateLimit()`）
```
A /sub 固定IP 65次        {"200":60,"429":5}   首个429=61      ✅ 规则本身对
B XFF 轮换 80次           {"200":60,"429":20}                  ✅ 未绕过：TRUST_PROXY=0 时忽略 XFF，key 退化为 local
C cf-connecting-ip 轮换80 {"200":80}                           ❌ 零限流
E 40次/sub + 40次/MAINTOK {"200":60,"429":20} → 第 21 次 /MAINTOK 起 429（两条入口共桶）
F /admin 错误密码 60次    {"401":60}                           ❌ 无暴力破解限制
G /api/settings 120次     {"200":120}                          ❌ 无限制
H /raw 35次               {"200":30,"429":5}                   ✅
```
HTTP 实测（curl，真实 dev server，限流 60/分）：
```
cf-connecting-ip 轮换 70 次 → 200 200 ... 200（70/70）
cf-connecting-ip 固定 70 次 → 200×60 429×10
```
影响：`clientIp()`（`router.ts:448`）第一优先级就是 `cf-connecting-ip`，在任何非 Cloudflare 入口（dev-server、Docker、裸 node）客户端可任意伪造，限流等于没有；订阅接口每次请求都要拉一遍远端源，被刷即放大成对上游订阅源的压测/探测跳板。
建议：`cf-connecting-ip` 也纳入 `TRUST_PROXY`/显式 `DEPLOY=cf` 门控；`/admin` 登录单独桶（如 10/min/IP）并指数退避；`/api/*` 加写操作桶；429 补 `retry-after`；桶 key 建议 `token|target` 而非仅 pathname。

### P1 鉴权：cookie/token 双通道可用，但 ADMIN_TOKEN 能走 `?token=` 进 URL/日志；订阅 token 与访客 token 边界正确
命令：`node .r8/auth.mjs`
```
A 无凭证 /api/settings                 401
B /api/settings?token=ADMIN            200    ← URL 即凭证（会进 nginx/CF 访问日志、Referer、浏览器历史）
C /api/configs?token=ADMIN             200
D ?token=主密钥(订阅 token) /api        401    ✅ 订阅 token 不能提权
E ?token=访客码 /api                    401    ✅
F cookie=订阅主密钥 /api                401    ✅
G cookie 漏等号 / H 畸形 %-编码 cookie   401    ✅ 解析健壮
K /GUESTOK?clash 200 · M /raw?token=GUESTOK 200 ✅ 访客仅只读订阅
O 订阅 token 当 ?token= 访问 /admin      401    ✅
P /admin?token=ADMIN → set-cookie: subkit_admin=...; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800（http 无 Secure，符合预期）
```
结论：三条凭证（ADMIN_TOKEN / settings.token / guestToken）没有交叉提权，`SameSite=Lax` 也让跨站 CSRF 基本不可行（Cookie 只在顶层 GET 导航发送，而所有写操作都是 PUT/POST）。
建议：`?token=` 只用于 `/admin` 首次换 cookie，命中后 302 到不带 token 的 `/admin`；`/api/*` 只认 cookie 或 `Authorization: Bearer`；`adminOk` 改等长时间安全比较（`crypto.timingSafeEqual` 或先 hash 再比）。

### P1 SSRF：mask 反代用 `new URL(path, …)` 拼接，`//host` 可跳到内网；`isPrivateHost` 只挡字面量
命令：`node .r8/ssrf.mjs`（本地受害者 `127.0.0.1:8898` 返回 `VICTIM-SECRET`）
```
基线 正常公网目标            target=http://example.com   path=/index.html              -> 404（真实 example.com）
直接私网                     target=http://127.0.0.1:8898 path=/secret                 -> 502 bad target ✅
十进制 2130706433 / IPv6 映射 / 尾点 127.0.0.1.            path=/secret                 -> 502 bad target ✅（WHATWG URL 先归一化）
路径跳站                     target=http://example.com   path=//127.0.0.1:8898/secret  -> 200 VICTIM-SECRET path=/secret  ❌
三斜杠                       target=http://example.com   path=///127.0.0.1:8898/a/b    -> 200 VICTIM-SECRET path=/a/b    ❌
```
关键：`router.ts` 的 proxy 分支用 `new URL(path + url.search, target + '/')`，`path` 以 `//` 开头时被当成协议相对 URL，直接换掉 host，`isPrivateHost` 只校验了 `target` 而没校验拼接结果。
适配层差异（必须说明）：dev-server 用 `new URL(req.url, base)` 会把前导 `//` 归一化成 host，裸 socket 发 `GET //127.0.0.1:8898/…` 只得到 example.com 的 404；而 `worker.ts:6` 直接把原生 `Request` 交给 `handleRequest`，`new URL(request.url).pathname` 保留 `//`，进程内复现即为上表 200。
附带两处同源缺陷：主机名完全不做 DNS 解析校验（`*.nip.io`/NAT64/重绑定指向回环时 `isPrivateHost` 认为"公网"；本机 DNS 被劫持到 198.18.x，未能实测）；`[64:ff9b::7f00:1]`（NAT64→127.0.0.1）被判公网放行（实测 502 bad gateway 只是路由不可达）。
建议：拼接前把 `path` 归一化（`path.replace(/^\/{2,}/, '/')`），拼完再断言 `u.origin === new URL(target).origin`；对最终 host 做 DNS 解析 + 私网/保留地址判定（含 IPv6、100.64/10、169.254/16、NAT64 前缀）；屏蔽 `//`、`/\`、`%2f%2f` 变体。

### P2 KV 一致性：四种实现语义一致（11 项逐项相同）；差异集中在规模上限与坏数据路径
命令：`node .r8/kvmatrix.mjs`（MemoryKV / FileKV / CloudflareKV(分页桩) / UpstashKV(HTTP 桩)）
```
list("config:")   ["config:AA","config:a","config:b"]   四实现相同（排序一致、前缀不越界、不匹配 configurations）
delete 后 get     null      get 缺失 null     get("") ""       四实现相同
坏 JSON：getConfig 抛 SyntaxError（相同）；listConfigs 返回 name="(损坏)" 条目（相同）
空字符串值        getConfig -> null（相同）
一致性差异检查    空（无差异）
```
实现级差异（API 不可见，但影响规模/健壮性）：
```
[CF] 实际键 25000，list 返回 20000，静默丢 5000（kv.ts:61 固定 i<20 页上限）
[CF] listConfigs 返回 20000 条，无任何截断标志，前端看不到少数据
[UP] list("conf") => [...含 configuration]  ← 前缀被直接拼成 KEYS glob；前缀含 *?[ 时语义会漂移（当前调用点固定 "config:" 无风险）
```
坏数据路径（HTTP 实测，写坏一个 `config:bad` 文件后）：
```
GET /api/configs/bad -> 500 {"ok":false,"message":"internal error"}   ← getConfig 的 JSON.parse 未捕获
GET /api/configs     -> 200，坏条目 name="(损坏)"                      ← 列表容错、详情崩，前端 openEditor 会拿到 undefined
```
建议：`CloudflareKV.list` 触顶时抛错或返回 `{keys,truncated}` 而不是静默；Upstash 用 `SCAN 0 MATCH … COUNT 500` 循环并转义 glob 元字符（`KEYS` 在大库上是阻塞命令）；`getConfig` 包 try/catch，坏数据返回 null（详情给 404/409 而非 500），同时像 `getSettings` 一样先备份原文。

### P2 `/api/configs` 列表：响应体很小，但每次全量读 N 个模板正文（N+1 次 KV）
命令：`node .r8/cfgsize.mjs`（100 个 512KB 模板 + 1 个小模板）
```
写入 100 个 × 512KB 配置耗时 157ms
GET /api/configs -> 200 响应 22.3KB, 条目 101, 耗时 45ms
KV.get 调用次数 = 101（1 次 list + 100 次 get）
list 期间 RSS 增长 9.3MB（真实内容总量 50MB 被读入后丢弃）
首条样例 {"id":"...","name":"probe","core":"singbox","version":"1.15","createdAt":"...","updatedAt":"..."}  ← 不含 content ✅
```
结论：响应体不含 `content`（22KB，安全，无泄漏），但每次列表都把全部正文读进内存再丢弃。CF Workers 免费版 50 subrequest/请求、付费 1000 → 模板数超过 ~50/1000 时列表直接失败（`listConfigs` 无分页、无上限）。
建议：写入时冗余一份 `config-index` 小键（id/name/core/version/size/updatedAt），列表只读小键 + 单次 get；或给 `GET /api/configs?limit=&cursor=` 加分页并设硬上限。

### P2 500 节点截断：`x-subkit-truncated` 值是上限而非丢弃数，base64 正文 600 行却声明截断 500
命令：`node .r8/trunc.mjs`（600 个唯一 `ss://` 节点，`MAX_NODES=500`）
```
mihomo   200 体量=60KB  节点计数=502 个 proxy    | x-subkit-truncated=500  x-subkit-nodes=∅  x-subkit-skipped=∅
base64   200 体量=37KB  节点计数=600 行          | x-subkit-truncated=500  x-subkit-nodes=∅  x-subkit-skipped=∅
singbox  200 体量=101KB 节点计数=501 个 outbound | x-subkit-truncated=500  x-subkit-nodes=∅  x-subkit-skipped=∅
api/build nodeCount=500 preview=200（preview 另有 200 上限，且未标注）
```
四处不自洽：① 头里写的是 `MAX_NODES`（500），不是"丢了 100 条"，也没有总数头，客户端无法区分"恰好 500" 与"被砍"；② base64 分支走 `links`（未截断）→ 头声明截断、正文 600 行，自相矛盾；③ `x-subkit-nodes/skipped` 只在 surge/quanx/loon/surfboard/quantumult 出现，mihomo/singbox/base64 全缺；④ 截断完全静默，响应里没有提示，只在 TG 通知里报 `named.length`。
建议：统一 `x-subkit-total` / `x-subkit-emitted` / `x-subkit-dropped` 三头并对所有格式生效；base64 与 nodes 共用同一计数源；`preview` 截断也要在 JSON 里给 `previewTruncated:true`。

### P3 XSS：注入能进 DOM，但被 CSP nonce 挡住；转义只做了"半套"
命令：`PUT /api/settings {"singboxConfigId":"\"><svg onload=\"document.title=1\">"}` 后切到"配置"页（Playwright 实测）
```
--- bind-singbox.innerHTML ---
<option value="">默认</option><option value="q1t5f455">t1 · 1.15</option>
<option value=""><svg onload="document.title=1">" selected>（已失效）</svg></option>
svgInDom = 1        document.title = "subkit"（未执行）
console: Executing inline event handler violates CSP directive "script-src 'nonce-…'"  ← 被拦
```
根因：`ui.ts:400` / `ui.ts:405` 的"已失效"分支把 `selected` 直接拼进 `value="…"`（`settings.singboxConfigId` 经 `str()` 只做 trim/截断，可存任意字符，实测原样入库）；`ui.ts:515` 的 `data-edit="' + c.id + '"` 也没 `esc()`（id 由 `newId()` 生成，实际风险低）。
建议：`configOptions` 里 `selected` 也走 `esc()`；所有 `innerHTML` 拼接收敛到一个带转义的模板函数；保留 nonce CSP——本次正是它把可用 XSS 降级成"注入但不可执行"。

### P3 响应头缺口：登录页无 CSP/XFO/nosniff，伪装页与 500 无 nosniff
命令：`curl -D- -o /dev/null` 逐端点
```
/admin 200        CSP(default-src 'none'; script-src 'nonce-…'; frame-ancestors 'none') + XFO:DENY + nosniff
                  + referrer-policy:no-referrer + no-store                                   ✅
/admin 401 登录页  只有 content-type: text/html                                              ❌ 可被 iframe 套（无 XFO）、无 CSP/nosniff/no-store
mask nginx 页 200  只有 content-type: text/html                                              ❌ 无 nosniff/CSP；SUB_NAME 直接拼进 HTML（env 注入面）
500 处理            JSON 但无 nosniff                                                         ❌
订阅 200/422/429    nosniff + no-store（+ profile-* / content-disposition）                    ✅
订阅 422「unsupported nodes」  裸 Response，无 nosniff/no-store（同一路径内的例外）            ❌
/api/* 全部          nosniff + no-store，无任何 CORS 头（同源 UI 够用，OPTIONS 仍应 204 而非 405） ✅/⚠
```
另：CSP 里保留 `style-src 'unsafe-inline'`（`ui.ts:8` 的 `<style>` 无 nonce、且 HTML 里有大量 `style=` 属性），是当前唯一被削弱的指令。
建议：抽 `securityHeaders()` 统一注入（https 下加 HSTS）；登录页补 `X-Frame-Options: DENY` + CSP + nosniff + no-store；伪装页与 500 补 nosniff；`<style>` 也加 nonce 后可去掉 `unsafe-inline`。

---

## 整体评价

API 面"能用但不严谨"：方法矩阵、状态码、错误体三处各自为政（405 无 `Allow`、未知 `/api` 报 405、写失败一律 409 且回显内部错误），外部网关或第三方客户端几乎无法按语义区分失败原因，契约文档与实现已经脱节。
并发与存储是当前最该动手的部分：单进程内 `withLock` 校验通过（400 并发零丢字段），但一进多副本就退化为丢更新，FileKV 的固定 `.tmp` 名字更直接造成 20 并发 95% 返回 500 并写出半截 JSON——"单副本"这个前提目前只存在于代码隐含假设里，没有写进 README 也没有防护。
安全上鉴权边界（订阅 token / 访客 token / 管理 cookie 三者互不提权、CSRF 被 SameSite 挡住）是干净的，问题集中在边角：`cf-connecting-ip` 无条件信任让限流失效、mask 反代的 `//` 拼接可打内网、ADMIN_TOKEN 进 URL；好消息是 nonce CSP 已把唯一一处可用 XSS 降级为"注入但不可执行"，说明"统一一层"的思路有效，建议把响应头与错误体也照此收敛。

