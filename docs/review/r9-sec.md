# r9 · 安全专项复核（8 项实测）

只读 `src/**`：未改一行代码、未动 git、未 `npm install`。全部结论来自本机实测（进程内 `handleRequest` + `MemoryKV` 桩、本地 dev server `:8901`、裸 http 受害者服务 `:8898/:8897`、Playwright 真实浏览器）。脚本在 `.r9/sec/*.mjs`（`auth-matrix` `admin-token` `ssrf` `ssrf-blocklist` `ratelimit` `leak` `input` `input2`），可重跑。

审查版本（sha1）：`ui.ts e3b8ae13` · `settings.ts bd929056` · `kv.ts db4c815d` · `dev-server.ts d6203c41` 全程未变；
`router.ts` 初版 `0e479e90` → 终版 `d52fa472`、`configs.ts` `9fb0d2b3` → `029d72a3`（他人同期仍在改 src）；8 个脚本在两版各跑一遍、输出逐行一致，结论对两版同时成立。

三态分布：**已修 4 · 仍存 6 · 新问题 3**（逐条计数，无一项全绿）；严重度 P2×4 · P3×4，无 P0/P1 遗留。

**已修**：#1 三令牌互不提权 / #2 `?token=` 收敛到 `/admin` / #5 `cf-connecting-ip` 纳入 `TRUST_PROXY` / #3 `//host` 跳站（共 4 处 r8 P1 复验通过）。
**仍存**：#1 订阅侧无方法约束、#2 token 留在 URL、#3 DNS 名与保留网段、#5 代理头仍可伪造且 `/admin` 无限流、#6 Host 污染与 path token 外泄、#7 build 类型错误仍 500。
**新问题**：#8 lock `engines` 漂移 + 2 个 extraneous 包；#6 `redirect` 模式可 302 到内网；#4 meta refresh 绕过 CSP 导航离开。

### P2 1. 鉴权矩阵：三令牌互不提权（已修），订阅侧仍无方法约束

命令：`node .r9/sec/auth-matrix.mjs`（15 路径 × 7 凭证，`MemoryKV` 桩）
```
path             无凭证  cookie=ADMIN  ?token=ADMIN  Bearer  ?token=MAIN  ?token=GUEST
/admin            401     200           200           401     401          401
/api/settings     401     200           401           401     401          401   ← ?token= 已不适用 /api
/api/health       200     200           200           200     200          200   ← 公开
/api/unknown      401     404           401           401     401          401   ← 存在性 oracle
/sub              401     401           401           401     200          200
/MAINTOK          200     200           200           200     200          200   ← 路径即凭证
/raw              401     401           401           401     200          200
/unknown          404     404           404           404     404          404
```
开关关闭（`enabled=false`）：`/sub` `/MAINTOK` `/raw` 全部 403，`/api/*` 不受影响；`ADMIN_TOKEN` 未配置时 `/admin` 503、`/api/*` 401。**已修**：`/admin` 非 GET/HEAD 返回 405 + `Allow`（r8 P1）；三条凭证（ADMIN/主 token/访客 token）无交叉提权；`Bearer` 不支持（401）是文档缺口而非漏洞。**仍存**：`/sub` `/<token>` `/raw` 不校验方法，`POST/PUT/DELETE /sub?token=…` 一律 200 并完整渲染订阅（`DELETE /raw` 也 200）；未认证 `/api/unknown` 401 vs 已认证 404，形成路径存在性 oracle。**新问题**：`/api/health` 无凭证无限流（为 Dockerfile HEALTHCHECK 服务，可接受）。
建议：订阅三入口先判方法（仅 GET/HEAD，其余 405+`Allow`）；`/api/*` 未知路径在鉴权前一律 404；`/api/health` 返回固定短体并计入限流。

### P2 2. 管理 token 通道：`?token=` 只对 `/admin` 生效（已修），但 token 仍留在 URL 且 cookie 存明文口令

命令：`node .r9/sec/admin-token.mjs`
```
GET /admin?token=ADMIN        -> 200  set-cookie=subkit_admin=r9admin; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800（https 下加 ; Secure；无 __Host-）
GET /api/settings?token=ADMIN -> 401  ✅ 不再吃 URL 凭证
PUT /api/settings?token=ADMIN -> 401  ✅
GET /admin（仅 cookie）        -> 200  set-cookie=-（不重复下发）
```
**已修**：`?token=` 的适用范围收敛到 `/admin`（`adminOk(..., allowQuery)` 默认为 false）；cookie 具备 HttpOnly/SameSite=Lax/Path=/，https 下带 Secure，`Max-Age=604800`；`cache-control:no-store` + `referrer-policy:no-referrer` 降低 Referer 泄漏。
**仍存**：① `/admin?token=` 命中后不 302 剥离，口令留在浏览器历史/网关访问日志/书签；② cookie 值就是 `ADMIN_TOKEN` 原文，任何能读 Cookie 头的地方（反代日志、错误上报、扩展）等价拿到管理口令，且无法轮换派生；③ `adminOk` 用 `===` 比较，非 `crypto.timingSafeEqual`（`pathToken`/`qToken` 同理）；④ token 无最小长度/字符集校验，实测 `token:"a"`、`"1"` 直接可用（`.r9/sec/input.mjs`）。
建议：`?token=` 校验通过后 302 到 `/admin` 并 `Set-Cookie`；cookie 存 `HMAC(ADMIN_TOKEN)` 而非原文；三处比较改等时；token/guestToken 强制 ≥16 字符且限定 `[A-Za-z0-9_-]`。

### P3 3. SSRF：`//host` 跳站已修（origin 二次校验生效），残留 DNS 名与保留网段

命令：`node .r9/sec/ssrf.mjs`（受害者 `0.0.0.0:8898` 返回 `VICTIM-SECRET`）
```
--- target 侧（全部拦下）---
http://127.0.0.1:8898  http://localhost:8898  http://2130706433:8898  http://0x7f000001:8898
http://0177.0.0.1:8898 http://127.1:8898      http://127.0.0.1.:8898  http://[::1]:8898
http://[::ffff:127.0.0.1]:8898  http://169.254.169.254/  http://100.100.100.200/latest/
file:///etc/passwd  gopher://127.0.0.1:8898        -> 一律 502 bad target
--- path 侧（target 固定 example.com）---
//127.0.0.1:8898/secret  ///…  /\127.0.0.1:8898/secret  /..%2f..%2fsecret  /http://127.0.0.1:8898/secret -> 400 bad path
/%2f%2f127.0.0.1:8898/secret  /%5c%5c…  /a/../secret  /@127.0.0.1:8898/secret -> 404（example.com 自身路径）
```
**已修**：r8 的 `//host` 绕过被 `startsWith('//')` + `/:\/\//` + `/\.\.|%2e%2e/` 三重前置拦截，且拼接后新增 `reqUrl.origin !== targetUrl.origin → 400`（这是真正的兜底）；`redirect:'manual'` 不跟随上游跳转；响应加 `sandbox; default-src 'none'` CSP；体积上限 2MB。
命令：`node .r9/sec/ssrf-blocklist.mjs`（响应体区分关卡：`bad target` = 私有判定拦下，`bad gateway` = 校验放行仅连接失败）
```
198.18.0.1 / 198.19.255.254 (RFC2544)       -> 502 放行
192.0.2.1 / 198.51.100.1 / 203.0.113.1      -> 502 放行
240.0.0.1 / 255.255.255.255                 -> 502 放行
[64:ff9b::7f00:1] / [64:ff9b::a9fe:a9fe]    -> 502 放行（NAT64→127.0.0.1 / 169.254.169.254）
[2002:7f00:1::]                             -> 502 放行（6to4→127.0.0.1）
127.0.0.1.nip.io                            -> 502 放行（不解析 DNS，纯字面量判定）
```
**仍存**：`isPrivateHost` 只做字符串归一化+网段白名单，不解析 DNS、不含上述保留网段与 NAT64/6to4 前缀——本机 `127.0.0.1.nip.io` 被解析到 `198.18.0.200`（正是未列入黑名单的 RFC2544 段），说明"公网名字 → 内网地址"这条链路完全没有校验。**新问题**：`redirect` 模式 `302` 目标是任意 host（实测 `302 → http://127.0.0.1:8898/secret`），`proxy` 模式把上游 `Location` 原样回传（开放跳转，仅靠 `sandbox` CSP 兜底）。
建议：对 `target` 与 `Location` 都做"解析后按 IP 判定"（含 `::ffff:`、NAT64、6to4），补齐 `198.18/15`、`192.0.2/24`、`198.51.100/24`、`203.0.113/24`、`240/4`、广播地址；`redirect` 目标复用同一校验器。

### P3 4. XSS：`configOptions` 的"已失效"分支仍不转义，nonce CSP 拦脚本但拦不住 meta refresh

命令：`PUT /api/settings {"singboxConfigId":"\"><svg onload=\"document.title=1\">"}` → Playwright 打开 `/admin?token=…` → 点"配置"
```
#bind-singbox.innerHTML:
<option value="">默认</option><option value=""><svg onload="document.title=1">" selected>（已失效）</svg></option>
svgInDom=1   document.title="subkit"（未执行）
console[error]: Executing inline event handler violates CSP directive 'script-src 'nonce-2f3cd2e1a3574eef''. The action has been blocked. @ :501
```
**已修/有效**：nonce 为每次响应 `crypto.randomUUID()` 派生，`script-src 'nonce-…'` 无 `'unsafe-inline'`/无主机白名单，实测注入的 `onload` 被拦；`default-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'` 齐全，`X-Frame-Options: DENY`+`no-store` 正常。
命令（同一入口换成导航型 payload）：
```
singboxConfigId='"><meta http-equiv=refresh content="0;url=http://example.com/">'
点"配置" → 页面被导航离开：Page Title: Loading https://example.com/     ← CSP 无 navigate-to，meta refresh 不被拦
```
**仍存**：`ui.ts:400/405`（`configOptions`）把 `selected` 直接拼进 `value="…"`，`esc()` 只覆盖了 `c.id`/`c.name`；`singboxConfigId` 经 `str()` 只 trim/截断，任意标记原样入库。同源拼接点还有 `ui.ts:515` 的 `data-edit="' + c.id + '"` 与 `updatedAt`（服务端生成，风险低）。已验证安全：`#state.innerHTML` 为常量、表格 `name/core/version` 走 `esc()`、`preview`/`toast` 用 `textContent`、无 `theme` 切换逻辑（任务里提到的 theme 拼接点当前不存在）。
建议：`configOptions` 里 `selected` 也 `esc()`（并做 id 字符集校验）；表格 `id`/`updatedAt` 一并转义；CSP 增加 `style-src 'nonce-…'` 去掉 `unsafe-inline`，长期可上 Trusted Types——本次正是 CSP 把"可用 XSS"降级成"注入但不可执行"，但它是唯一防线（meta refresh 已证明不是完整边界）。

### P2 5. 限流：`TRUST_PROXY` 门控已修，开启后并非只信 `cf-connecting-ip`，且 `/admin`、`/api` 无限流

命令：`node .r9/sec/ratelimit.mjs`（`/sub` 桶 60/min）
```
--- TRUST_PROXY 关闭 ---
固定本地 IP                  n=100 200×60 429×40 首个429=第61次
轮换 X-Forwarded-For        n=100 200×60 429×40   ← 伪造无效 ✅
轮换 cf-connecting-ip       n=100 200×60 429×40   ← r8 的 P1 已修 ✅
轮换 X-Real-IP              n=100 200×60 429×40
--- TRUST_PROXY=1 ---
固定 cf-connecting-ip       n=100 200×60 429×40
轮换 cf-connecting-ip       n=100 200×100 429×0   ← 完全绕过
轮换 X-Forwarded-For（无 cf） n=100 200×100 429×0   ← 也信 XFF，不只信 cf
轮换 X-Real-IP（无 cf）       n=100 200×100 429×0   ← 也信 X-Real-IP
--- 其它入口 ---
/admin 错误密码 60 次        -> 401×60 429×0        ← 无暴力破解保护
/api/settings 120 次         -> 200×120             ← 无限流
/sub 40 + /<token> 40        -> 200×60 429×20       ← 两条入口共桶
429 响应头: cache-control/content-type/x-content-type-options（无 retry-after）
```
**已修**：`clientIp()` 的 `cf-connecting-ip` 已被 `TRUST_PROXY==='1'` 门控，关闭时一切代理头被忽略、key 退化为 `local`，伪造头零收益。**仍存**：① 开启后优先级是 `cf-connecting-ip → x-real-ip → x-forwarded-for`，任一可伪造即绕过；仅在"前置代理必定覆写这三个头"时成立，文档没有这条前提；② `/admin` 登录、`/api/*` 写操作均无桶；③ 429 无 `Retry-After`；④ `hits` 只在新建窗口时 `clear()`，TTL 过期项不回收。**新问题**：Vercel 入口（`api/index.ts`）根本没传 `TRUST_PROXY`，全站退化为共用 `local` 桶——单个客户端 60 次即可让**所有**访客拿到 429（可用性反噬，与伪造方向相反）。
建议：`TRUST_PROXY` 分档 `off|cf|xff`（`cf` 模式只接受 `cf-connecting-ip`，且校验来源）；`/admin` 单独桶（如 10/min/IP）+ 失败指数退避；`PUT/POST /api/*` 加写桶；429 补 `Retry-After`；`hits` 换成带 TTL 的 LRU。

### P2 6. 密钥与日志：`profile-web-page-url` 可被 Host 污染；订阅通知把 path token 送进 Telegram

命令：`curl -D- -o /dev/null -H 'Host: …' "http://127.0.0.1:8901/sub?token=MAINTOK&clash"`
```
正常 Host            -> profile-web-page-url: http://127.0.0.1:8901
Host: evil.example.com   -> profile-web-page-url: http://evil.example.com     ← 被污染
Host: attacker.tld:8443  -> profile-web-page-url: http://attacker.tld:8443
```
命令：`node .r9/sec/leak.mjs`（拦截 `globalThis.fetch`，读取 TG 消息体）
```
/MAINTOK?clash            -> TG 消息 "#获取订阅 /MAINTOK\n格式 mihomo · 3 节点"   ← 主密钥进第三方聊天记录
/GUESTOK?clash -> "#获取订阅 /GUESTOK …"（访客码同样泄漏） · /sub?token=MAINTOK&clash -> "#获取订阅 /sub …"（不泄漏）
POST /api/configs（KV 写失败）-> 409 {"message":"KV 写入失败: quota exceeded (account=abc,key=config:x)"}  ← 回显底层错误
GET /api/configs（KV 读失败）-> 500 {"ok":false,"message":"internal error"}（无 nosniff，内部细节未泄漏）
/sub?token=wrongtoken / /raw?token= -> 401 unauthorized（不回声 token）
```
另外：`src/dev-server.ts:10` 在未设 `ADMIN_TOKEN` 时把**临时管理口令连同 `/admin?token=…` 完整打印到 stdout**（实测 `临时生成: f15166ecb48d`），Docker/CI 日志即泄露；`viaConverter` 把 `url=https://<publicUrl>/raw?token=<主密钥>` 作为查询参数发给第三方转换器（`leak.mjs` 实测），主密钥因此出现在第三方访问日志里；cookie 值即口令明文（见 #2）。**已修**：401/403/429 均不回显 token，500 兜底只给 `internal error`（但缺 `nosniff`）。
建议：`profile-web-page-url` 改用 `SUB_PUBLIC_URL`，或对 `Host` 做白名单/与 `SUB_PUBLIC_URL` 比对后再回显；`notify()` 里对 `url.pathname` 做 token 脱敏（`/<token>` 命中时打码）；409 不回显 `err.message`（改 `code`），统一 `{ok:false,code,message}`；临时口令只写 TTY 或直接拒绝启动；`viaConverter` 改用一次性短期票据而非主密钥。

### P2 7. 输入校验：`/api/configs` 已收紧，`/api/build` 仍能把 500 打出来，`/api/settings` 几乎不校验

命令：`node .r9/sec/input.mjs`（`PUT /api/settings`，字段逐项）
```
token: 数字 12345            -> 200 忽略（保留旧值）
token: 300 字符              -> 200 静默截断到 200
token: 'a/b?c#d' / '""><img …>' / 'ab\ncd' -> 200 原样入库（无字符集校验）
token: '   '（全空格）        -> 200 静默重新生成 12 位 token ← 现有订阅链接全部失效
groupName: '<script>alert(1)</script>' -> 200 原样入库
mask.target: 'javascript:' / 'file:///etc/passwd' / '127.0.0.1:22' -> 200 入库（用时才 502）
subapi: 'ftp://x' / 'http://169.254.169.254/' -> 200 入库（可把订阅渲染引向内网/元数据）
traffic: -5 -> 忽略；1e12 -> 钳 1e9；'123' -> 123；'abc' -> 忽略（静默，不报错）
enabled:'true' / naming:'x' -> 忽略（类型不符即静默丢弃，不报 400）；{"__proto__":{…}} 未污染 Object.prototype ✅
```
命令：`node .r9/sec/input2.mjs`
```
POST /api/configs 缺 name / content:123 / core:'bogus' -> 400 ✅（r8 的类型校验已补齐）
POST name 200KB / name '<img onerror>'                   -> 200 原样入库（name 无长度/字符集上限）
POST core='mihomo' + JSON 内容                            -> 200（YAML 解析器接受 JSON，可容忍）
POST version:'9.99'                                       -> 200 回落 1.15 ✅
DELETE /api/configs/不存在 -> 200（与 GET/PUT 的 404 不一致，r8 遗留）
GET /api/configs/（空 id）  -> 200 返回列表（应 404/405）
-- POST /api/build --
content: 123 / {a:1}              -> 500 internal error   ← .trim 抛 TypeError（r8-D 未修）
sources: 123 / [...] / {a:1}      -> 500 internal error   ← raw.split 抛 TypeError（新发现）
sources:'not-a-url\nfoo bar'      -> 400 没有解析到任何节点 ✅
core:'bogus' / 'SINGBOX' / 123 / null + 合法节点 -> 200，静默按 singbox 渲染（r8-E 未修）
body: []                          -> 400（数组被当对象，静默兜底）
```
建议：给 `handleBuild` 加类型守卫（`content`/`sources` 必须 string，`core` 白名单，否则 400）；`name` 限长（如 ≤100）并限字符集；`token/guestToken` 正则 + 最小长度，空串不要触发静默轮换（返回 400）；`mask.target`/`subapi` 在写入时校验 scheme 与私网（与 #3 共用校验器）；`DELETE` 不存在 id 返回 404。

### P3 8. 依赖与供应链：只有 1 个运行依赖，lock 有 1 处漂移 + 2 个未声明包

命令：`npm ls --all` / `node -e` 比对 package.json 与 package-lock.json
```
subkit@0.1.0
├─┬ @types/node@26.6.11 extraneous + undici-types@8.9.0 extraneous  ← 均未在 package.json / lock
└── yaml@2.9.1
deps 1  devDeps 0  optional 0  peer 0
lockfileVersion 3 · 根 deps 一致: true · yaml 2.9.1 resolved+integrity 齐全
engines: package.json {"node":">=22.18"} vs lock {"node":">=22"}   ← 漂移
node_modules/yaml 无 dependencies、无 postinstall/install 钩子，仅 bin
```
**已修/良好**：运行依赖收敛到 `yaml` 一个（`^2.9.1`），无传递依赖、无安装脚本、lock 带 integrity，攻击面很小；`Dockerfile` 用 `npm ci --omit=dev` 且以非 root `subkit` 用户运行。**仍存**：① 锁文件 `engines` 与 `package.json` 不同步（`>=22` vs `>=22.18`），`npm ci` 不会报错但说明 lock 是旧版生成的；② 本地 `node_modules` 有 `@types/node`、`undici-types` 两个 extraneous 包，来源不明（测试依赖 `node:test` 不需要它们），锁文件无法复现该环境。**新问题**：CI 里 `actions/checkout@v4`、`cloudflare/wrangler-action@v3` 用浮动 tag，`npx -y typescript@5.6.3`、`npx wrangler@4` 在运行期现装最新版——供应链可控性弱于源码本身（`Dockerfile` 的 `FROM node:22.18-alpine` 亦未 pin digest）。
建议：重新生成 `package-lock.json` 使 engines 同步；清理 extraneous 并查明来源；CI 的 action 与 npx 版本 pin 到 commit/digest；镜像改用 `@sha256:` 摘要。

## 整体评价

八项里鉴权与 SSRF 的改法是"对的方向"：`?token=` 收敛到 `/admin`、`cf-connecting-ip` 纳入 `TRUST_PROXY`、mask 反代补了 `//` 前置拦截与拼接后 origin 断言，这三处 r8 的 P1 都实测复验为已修，且没有引入新的绕过路径。
仍然存留的问题高度同质——**"校验做了一半，边界留在字面量/类型层面"**：SSRF 只查字符串不查解析后的地址、限流只信"开了 TRUST_PROXY"不看具体头、build 只校验了 content 的存在不校验类型、XSS 只转义了 `id/name` 漏了 `selected`，所以每一条都能用一个很普通的输入打穿。
最该先动的三件事：`handleBuild` 的类型守卫（一条 `sources:123` 就能 500）、`/admin` 登录限流（当前可无限撞库）、`profile-web-page-url` 与 `notify()` 的密钥外泄（Host 污染 + path token 进 TG）；CSP 与 `sandbox` 目前是唯一还在兜底的一层，不宜再依赖它兜更多。
