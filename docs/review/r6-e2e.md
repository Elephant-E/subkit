# r6 端到端行为审查（真实请求矩阵）

范围：`src/server/router.ts` 的实际 HTTP 行为（只读源码，未改动任何源码）。
方式：`PORT=8899 DATA_DIR=/tmp/e2e-data ADMIN_TOKEN=adm node src/dev-server.ts` 起真实服务，全程 curl 实打实发请求；结束后 kill。
基线：6 条节点源（取 `tests/corpus.txt` 前 6 行 vmess/vless），`enabled=true / token=tok123 / guestToken=guest1`；伪装测试的对外目标用 `example.com`、`httpbin.org`；KV 脏数据直接写 `/tmp/e2e-data/<base64url(key)>.json` 制造。
行号锚定审查时工作树（`src/server/router.ts` 649 行；期间并发改动可能带来 ±2 行偏移，以函数名/代码片段为准）。结论分布：P0 0 条、P1 4 条、P2 7 条、P3 1 条（含成组的低危项）。**无一例可未授权读取节点或进入管理页**；问题集中在"状态码/响应头契约不一致"与"脏数据、坏模板的失败方式"。

## 1. 鉴权与路由状态码矩阵

| 请求 | 无凭据 | 错 token | 正确 token(cookie/query) |
|---|---|---|---|
| `GET /api/health` | 401 | 401 | 200 `{"ok":true}` |
| `GET /api/configs` | 401 | 401 | 200 |
| `GET /admin` | 401 + 登录页(687B) | 401 登录页 | 200 26.8KB + `set-cookie: subkit_admin=adm; HttpOnly; SameSite=Lax; Max-Age=604800` |
| `GET /sub` | 401 | 401 | 200（8 种 target 全通） |
| `GET /<token>`、`/guest1` | 401/404 | 404 明文 | 200（路径 token 生效） |
| `GET /raw` | 401 | 401 | 200 base64 |
| `GET /` | 404 明文 | 404 | 404（四种伪装下均如此，见 P1-2） |

## 2. 订阅行为

`/sub?token=tok123` 加 `?clash/?sb/?sub/?surge/?quanx/?loon/?surfboard/?quantumult` 全部 200，`content-type` 分别为 `text/yaml`、`application/json`、`text/plain`、5 种 `text/plain`；UA 驱动（`clash.meta`→yaml、`sing-box`→json、`Surge`→conf、`curl/8`→默认 singbox）与"query 优先于 UA"（`-A clash.meta&surge` → conf）均符合预期；`x-subkit-nodes: 6 / x-subkit-skipped: 0` 正确；无 traffic 时 `subscription-userinfo` 自动省略，配了 100GB/12.5GB 时为 `upload=0; download=13421772800; total=107374182400; expire=1000000000`。

## 3. 伪装（未知路径）

`off` → 404 `not found`；`nginx` → 200 516B 假 nginx 页；`redirect` → 302 + `location: https://example.com/x`；`proxy` → 透传上游（`example.com/nope` → 404 + 上游 HTML，带 `content-security-policy: sandbox; default-src 'none'; …`、`nosniff`、`no-store`）。SSRF 面：`127.0.0.1`、`localhost.`、`[::ffff:127.0.0.1]` 三种目标均 502 `bad target`（r5 的绕过已修好）。

## 4. 管理 API

配置 CRUD（POST/GET/PUT/DELETE + 404/400）主链路正常；`PATCH /api/configs` → 405 JSON；`PUT /api/configs`（无 id）→ 405。settings `PUT` 非 JSON → 400；sources 非数组 → 400。

## 5. 响应头一致性

订阅成功响应稳定带 `cache-control: no-store` + `x-content-type-options: nosniff` + `content-disposition` + `profile-update-interval: 12` + `profile-web-page-url`；`/admin` 带 CSP/XFO/referrer-policy。错误响应（401/403/404/422/429）与 `nginx` 伪装页则基本裸头。

## 6. 异常路径

畸形 cookie → 500（P1-3）；超大 body → 413（P2-6，入口闸门已生效）；KV 脏数据 → 列表整体 500 或静默回退默认值（P2-5）。

---

（下列逐条给出请求、实际、期望、修复建议）

### P1-1 `/raw` 不检查 `enabled`，关闭订阅后仍可整包取走节点链接
请求：
```
curl -X PUT -H 'content-type: application/json' --data '{"enabled":false}' 'http://127.0.0.1:8899/api/settings?token=adm'
curl -i 'http://127.0.0.1:8899/sub?token=tok123&sb'
curl -i 'http://127.0.0.1:8899/raw?token=tok123'
```
实际：`/sub` → 403 `subscription disabled`，`/tok123` → 403（正确）；`/raw` → **200**，body 为 6 条节点链接的 base64（1308B）。
期望：`enabled=false` 是"对外停供"的总闸，`/raw` 属同一数据平面，应 403。
根因：`router.ts:521-532` 的 `/sub` 分支有 `settings.enabled` 判定，`router.ts:534-544` 的 `/raw` 分支只校验 token（复核时两分支行号 521/534，且 `/raw` 至今仍无 enabled 判定）。
建议：`/raw` 前置 `if (!settings.enabled) return 403`；把 enabled + token + 限流抽成一个 `guardSubscription()` 供 `/sub`、`/<token>`、`/raw` 共用，避免下次再漏。

### P1-2 四种伪装下 `/` 恒定 404 明文，伪装页在最该命中的路径上穿帮
请求：
```
curl -i 'http://127.0.0.1:8899/'      # mask=nginx / redirect / proxy / off 各跑一次
```
实际：`nginx` 模式 `/foo` → 200 假 nginx 页，但 `/` → **404 `not found`（9B，text/plain）**；`redirect` 模式 `/foo` → 302，`/` → 404；`proxy` 模式 `/nope` → 404 上游页，`/` → 404 明文。四种模式在 `/` 上表现完全一致。
期望：伪装开启时 `/` 应落到同一伪装分支（nginx 页 / 302 / 代理首页），否则探测者一个 `GET /` 就能区分"subkit"和"nginx"。
根因：`router.ts:464` 的 `if (path === '/' || path === '/index.html') return 404` 位于所有 mask 逻辑（`:545-587`）之前，属短路。
建议：把 `mask` 判定移到根路径短路之前，或在 `/` 分支内 `return maskResponse()`；`/index.html` 同理。

### P1-3 畸形百分号 cookie 直接 500：`/admin`、全部 `/api/*` 一起挂
请求：
```
curl -i -H 'Cookie: subkit_admin=%E0%A4%A' 'http://127.0.0.1:8899/admin'
curl -i -H 'Cookie: subkit_admin=%E0%A4%A' 'http://127.0.0.1:8899/api/health'
```
实际：两者均 **500** `{"ok":false,"message":"internal error"}`。
期望：非法 cookie 段应被忽略（视为未登录 → 401 / 登录页），不应 500。
根因：`router.ts:432-439` `decodeURIComponent(rest.join('='))`（`:436`）未 try；`URIError` 一路冒到 `handleRequest` 的兜底 catch。任何访问者用一个手写 Cookie 就能让管理面全 500（也顺带把 `internal error` 指纹暴露）。
建议：`try { decodeURIComponent } catch { return '' }`；或改用 `URLSearchParams` 解析 cookie 并逐段兜底。

### P1-4 管理 API 的状态码契约：405/409 是死代码，未知 `/api/*` 会被伪装页吞成 200
请求：
```
curl -i -X POST -H 'content-type: application/json' --data '{}' 'http://127.0.0.1:8899/api/settings?token=adm'
curl -i -X POST -H 'content-type: application/json' --data '{}' 'http://127.0.0.1:8899/api/sources?token=adm'
curl -i 'http://127.0.0.1:8899/api/build?token=adm'
curl -i 'http://127.0.0.1:8899/api/nope?token=adm'        # mask=nginx
curl -i -X POST -H 'content-type: application/json' --data 'x' 'http://127.0.0.1:8899/api/build?token=adm'
```
实际：`POST /api/settings` → **404 text/plain `not found`**；`POST /api/sources` → **404 明文**；`GET /api/build` → **404 明文**；`GET /api/nope`（mask=nginx）→ **200 text/html 假 nginx 页**；`POST /api/build` 非 JSON body → **500**（`request.json().catch(()=>null)` 后直接取 `body.configId`）。对比 `PATCH /api/configs` → 405 JSON（正确）。
期望：`/api/*` 必须始终是 JSON + 正确状态码：方法不允许 405（带 `Allow`）、未知路径 404 JSON、非 JSON body 400 `body 必须是 JSON`，且**永不**落到伪装分支。
根因：`router.ts:497-514` 的 settings/sources 只处理 GET/PUT，没有 fall-through 的 405；`router.ts:495` 只在 `method==='POST'` 时进 build，其余落到 `:545` 的 mask 逻辑；`router.ts:131-137` 缺 null 判断；`router.ts:125` 的 409 分支实际不可达（`saveConfig` 只抛 `ConfigNotFoundError`，`PUT /api/configs/3mymydvj` 改 name/content 返回 200 静默覆盖，无 `If-Match`/版本冲突）。
建议：在 `/api/` 前缀内先断言 `adminOk`，再按"路径 → 允许方法集合"路由，未命中一律 `405 + Allow` / `404 JSON`；mask 逻辑只在非 `/api/`、非 `/admin` 路径生效；`handleBuild` 用 `body ?? {}` 并显式 400；去掉 409 死代码，改用 `If-Match` 或 `updatedAt` 前置条件返回真 409。

### P2-1 伪装 `proxy` 把上游 302 变成"无 Location 的 302"，客户端拿到空跳转
请求：
```
curl -X PUT -H 'content-type: application/json' --data '{"mask":{"mode":"proxy","target":"http://httpbin.org"}}' 'http://127.0.0.1:8899/api/settings?token=adm'
curl -i 'http://127.0.0.1:8899/redirect-to?url=https%3A%2F%2Fexample.com'
```
实际：`302`，`cache-control/no-store`、CSP、`nosniff`、`content-type: text/html` 都在，**没有 `location` 头**，body 0B。
期望：302 必须带 `Location`（伪装代理应像普通反代一样跟随或透传），否则浏览器停在空白页，`redirect`/`proxy` 两种伪装在真实站点上也走不通。
根因：`router.ts:569` `redirect: 'manual'` + `:572-583` 只回填 `content-type/CSP/cache-control/nosniff`，未透传 `location`（有意的白名单式重建，但漏了这一项）。
建议：透传 `location`（并校验协议为 http/https，避免 `javascript:`/`file:`），或对 3xx 显式 `follow` 后再返回 200。

### P2-2 限流：鉴权之前扣配额、按 pathname 分裂计数、`X-Forwarded-For` 可伪造
请求：
```
for i in $(seq 1 70); do curl -s -o /dev/null 'http://127.0.0.1:8899/sub?token=tok123&sb'; done
curl -i 'http://127.0.0.1:8899/sub?token=tok123&sb'                              # 429
curl -i -H 'X-Forwarded-For: 9.9.9.9' 'http://127.0.0.1:8899/sub?token=tok123&sb'  # 200
curl -i 'http://127.0.0.1:8899/sub?token=nope'                                   # 429（不是 401）
curl -i 'http://127.0.0.1:8899/tok123'                                           # 200（另一份配额）
```
实际：第 61 次起 429（前 24 次是同窗口内的历史计数，实测 first429=37）；窗口到期后恢复 200（17:36:32 仍 429 → 17:36:57 恢复）；限流期间**错误 token 也返回 429 而非 401**；`/sub` 与 `/<token>` 各算一份 60/分；`X-Forwarded-For` / `CF-Connecting-IP` 换个值立刻 200。`/raw` 独立 30/分（first429=31）。
期望：配额只该由合法请求消耗、状态码不得覆盖鉴权语义、伪造头不得重置配额、同一 token 的 `/sub` 与 `/<token>` 应共享配额。
根因：`router.ts:520` 在 `enabled`/token 校验之前 `rateLimited()`；`router.ts:425-428` key = `ip|url.pathname`；`:426` 直接信任客户端 `x-forwarded-for`（Cloudflare 上 `cf-connecting-ip` 可信，自建/反代场景两者都可伪）。
建议：先鉴权再限流；key 用 `token|target` 而不是 pathname；仅当请求确实来自可信反代（配置 `TRUST_PROXY=true`）才读 XFF 的最后一段；返回 429 时补 `retry-after`（当前缺失）。

### P2-3 `Host` 头直通订阅元信息，客户端"打开官网"可被指向任意域名
请求：
```
curl -D - -o /dev/null -H 'Host: evil.example' 'http://127.0.0.1:8899/sub?token=tok123&sb'
```
实际：`profile-web-page-url: http://evil.example`（`content-disposition`、`profile-update-interval: 12` 正常）。
期望：该头会写进 Clash/Shadowrocket 的订阅详情页，必须是配置的固定域名或 `env.SUB_PUBLIC_URL`，不能来自请求。
根因：`router.ts:322` `'profile-web-page-url': url.origin`，`url` 由 `dev-server.ts:23` / `api/index.ts` 用 `req.headers.host` 拼出。
建议：优先 `env.SUB_PUBLIC_URL`，其次 `env.PUBLIC_ORIGIN`，都没有时干脆不发这个头。

### P2-4 校验"只收不报"：坏模板可入库并把整条订阅打成 500，非法枚举/数值静默改写
请求：
```
curl -X POST -H 'content-type: application/json' --data '{"name":"mh","core":"mihomo","content":"a: [unclosed"}' 'http://127.0.0.1:8899/api/configs?token=adm'   # 200 入库
curl -X PUT  -H 'content-type: application/json' --data '{"mihomoConfigId":"68bpovpi"}' 'http://127.0.0.1:8899/api/settings?token=adm'
curl -i 'http://127.0.0.1:8899/sub?token=tok123&clash'      # 500 internal error
curl -i 'http://127.0.0.1:8899/sub?token=tok123&sb'         # 200
curl -X POST -H 'content-type: application/json' --data '{"name":"v","core":"singbox","version":"9.9","content":"{}"}' '…/api/configs?token=adm'   # 200 version→"1.15"
curl -X PUT  -H 'content-type: application/json' --data '{"mask":{"mode":"bogus"},"traffic":{"total":-5,"used":"abc"}}' '…/api/settings?token=adm'  # 200，mode 回退 off、traffic 保留旧值
curl -X PUT  -H 'content-type: application/json' --data '{"sources":["vmess://a",123,null,""]}' '…/api/sources?token=adm'                          # 200 items:["vmess://a"]
```
实际：mihomo 内容完全不做 YAML 校验（`validateConfig` 只 `JSON.parse`，`core==='mihomo'` 时连这条也跳过）；绑定后 `?clash` 抛异常被兜底成 `500 {"ok":false,"message":"internal error"}`，而同一个 token 的 `?sb` 仍 200。其余四项全部 200 返回，且**无任何 warning 字段**：version 静默降级 1.15、mask.mode 静默忽略、traffic 非法值静默丢弃、sources 里的 `123/null/""` 静默删除（且是整表覆盖，前端无感知）。
期望：写入口拒绝非法内容（400 + 具体字段），或在入库时标记 `invalid`；订阅渲染遇到坏模板应回退 `DEFAULT_MIHOMO` 并给出可读错误（5xx 至少带一句原因 + `failedSources`），不能只留 `internal error`。
根因：`router.ts:108-112`（mihomo 跳过校验、version 白名单外静默替换）、`store/configs.ts:16-25`（只判 JSON）、`store/settings.ts:66-92`（枚举/数值 `?? cur.x` 静默回退）、`store/settings.ts:114-117`（sources 只做类型过滤不报错）、`router.ts:203-222` 的 `parseYaml` 在 `try` 之外抛。
建议：mihomo 用 `parseYaml` 试解析后入库；`buildInputFor` 的模板解析包 `try` 并回退默认模板；settings/sources 的输入校验与落库分离，返回 `{ok:true, warnings:[…]}` 让前端提示。

### P2-5 KV 脏数据：一条坏配置让 `/api/configs` 全量 500，排序比较器也能被一条记录打崩
请求：
```
printf 'not-json-here' > /tmp/e2e-data/$(printf 'config:dirty1'|base64 …).json   # 即 <base64url('config:dirty1')>.json
curl -i 'http://127.0.0.1:8899/api/configs?token=adm'          # 500
curl -i 'http://127.0.0.1:8899/api/configs/dirty1?token=adm'   # 500
# 再造两条 updatedAt 类型混乱的记录（config:aaa 为数字、config:zzz 为字符串）
curl -i 'http://127.0.0.1:8899/api/configs?token=adm'          # 500（sort 比较器 TypeError）
```
实际：坏 JSON → 列表与单条都 500（`cache-control: no-store` + `internal error`，信息量为零）；`updatedAt` 为数字时 `b.updatedAt.localeCompare` 抛 `TypeError` 同样 500。对比：settings 坏数据会备份成 `settings:corrupt:<ts>` 并回退默认值（`enabled:false` → `/sub` 403，**失败方向正确**），sources 脏数据回退 `[]`（`/sub` 422 `no nodes`），这两处是好的。
期望：配置读取要像 settings 一样"逐条容错"：坏记录跳过并在响应里带 `skipped:[{id,reason}]`，不能让一条脏数据毁掉整个管理面；`listConfigs` 的排序需要类型守卫。
根因：`store/configs.ts:56-69` 三个 `JSON.parse` 全部无 try；`:68` `b.updatedAt.localeCompare` 无类型检查。
建议：`getConfig/listConfigs` 包 try 并复用 settings 的 `:corrupt:` 备份模式；排序键统一 `String(x.updatedAt ?? '')`。

### P2-6 列表接口回吐完整配置：读一次 `/api/configs` 就下载整包模板（请求体已在入口限到 2MiB）
请求：
```
curl -X POST -H 'content-type: application/json' --data @/tmp/e2e/big.json 'http://127.0.0.1:8899/api/configs?token=adm'  # 5MB → 413 payload too large
curl -o /dev/null -w '%{http_code} %{size_download}B %{time_total}s\n' 'http://127.0.0.1:8899/api/configs?token=adm'      # 200 5244058B 0.023s
```
实际：复核时 `dev-server.ts` 与 `api/index.ts` 已补 2MiB 累计字节闸门，5MB body → **413 `payload too large`**（我首次跑测时该闸门尚未生效，故存量里留了一条 5MB 配置）；但 `GET /api/configs` 仍 200 / **5 244 058B** / 0.023s——列表把每条 `content` 全文带出，条目越多线性放大，而前端列表只用 `id/name/core/version`。413 响应本身也是裸头（无 `cache-control`/`nosniff`）。
期望：列表做字段投影（`content` 只在 `GET /api/configs/:id` 返回），上限降到模板实际需要的量级（如 256KB），413 复用统一错误头。
根因：`router.ts:95`（`listConfigs` 结果直出）与 `store/configs.ts:61-69`；`src/worker.ts` 侧无显式 body 上限，仅靠 CF 平台 100MB。
建议：列表 `items.map(({id,name,core,version,updatedAt})=>({…}))`；`worker.ts` 补同样闸门；`ConfigEntry` 增 `size` 字段供前端提示。

### P2-7 响应头一致性：成功路径很整齐，错误路径和伪装页"裸奔"，同一文件三种格式还重名
请求：
```
curl -D - -o /dev/null 'http://127.0.0.1:8899/sub'                      # 401
curl -D - -o /dev/null 'http://127.0.0.1:8899/raw?token=tok123'
curl -D - -o /dev/null 'http://127.0.0.1:8899/admin'                    # 401 登录页
curl -D - -o /dev/null 'http://127.0.0.1:8899/foo'                      # mask=nginx
curl -D - -o /dev/null 'http://127.0.0.1:8899/sub?token=tok123&surge'    # 与 &quanx / &loon / &surfboard / &quantumult 比对
```
实际：
- 401/403/404/422/429 全部只有 `content-type: text/plain;charset=UTF-8`，**无 `cache-control: no-store`**、无 `nosniff`（`/sub` 401、`too many requests`、`no nodes`、`subscription disabled` 实测一致）。
- `/raw` 已有 `no-store` + `nosniff`，但**无 `content-disposition`**、无 `profile-*`（与订阅下载体验不一致）。
- `/admin` 未登录的 401 登录页只带 `content-type`，无 `cache-control`/`nosniff`/`x-frame-options`（已登录页则有全套）。
- `mask=nginx` 的 200 页只有 `content-type`，缺 `nosniff`/`no-store`/`x-frame-options`，与真 nginx（有 `Server`/`ETag`）仍可区分。
- 5 种客户端格式的 `content-disposition` 全是 `filename*=utf-8''subkit.conf`：surge/quanx/loon/surfboard/quantumult 共用一个扩展名，文件名不体现 target，多格式同时下载会互相覆盖。
期望：所有响应统一由 `baseHeaders()` 注入 `no-store` + `nosniff`；下载类响应统一带 `content-disposition`；文件名带 target 后缀（`subkit-surge.conf`、`subkit-quanx.conf`）避免用户多格式同时下载互相覆盖。
根因：`router.ts:320-326` 的 `headers` 只在 `serveSubscription` 内构造，错误分支（`:312/346/520/533/536`）各自 `new Response(...)` 未复用；`router.ts:296-300` 的 `EXT` 就是 5 个 target 共用一个 `conf`。
建议：抽 `commonHeaders()` + `download(target)` 两个小工具，所有出口（含 4xx）统一过一遍；`EXT` 改为 `conf` 之外再拼 target 名。

### P3-1 零碎但值得顺手修的行为差异
- `GET /api/health` 需管理员凭据（无 token → 401）：探针/监控无法用，符合"默认拒绝"但应在 README 明确，或拆出不需要凭据的 `/api/ping`。
- `POST /api/configs` 成功返回 **200** 而非 201，且不返回 `Location`；`405` 响应无 `Allow` 头（`PATCH /api/configs`、`OPTIONS /api/configs` 实测）。
- 管理凭据＝明文口令：cookie `subkit_admin` 的值就是 `ADMIN_TOKEN` 原文（`set-cookie: subkit_admin=adm`），`Max-Age=604800`，服务端无过期/吊销；`/admin` 与 `/api/*` 的失败尝试**完全不限速**（连续错 token 只返回 401）。建议改为 HMAC 会话 cookie（含签发时间）+ 登录失败限速。
- `subscription-userinfo` 把设置里的 `used` 全记到 `download`（`upload=0`），`expire` 直传秒数；客户端显示的上下行比例会失真，建议 settings 增加 `upload` 或明确注释该语义。
- `/raw` 在源全失败时仍 `200` + `base64("vmess://notbase64")`（24B），不校验内容也不给 `content-disposition`，客户端会拿到"空订阅"而非错误。
- `mask=redirect/proxy` 且 `target` 为空时静默退回 404 明文（`{"mode":"redirect","target":""}` → 404 `not found`），配置错误没有任何提示；建议保存时对"非 off 但空 target"返回 400。
- 重复 cookie 名取第一个（`subkit_admin=wrong; subkit_admin=adm` → 401），行为安全但与主流实现（取最后一个）相反，容易在联调时误判。

## 整体评价

这一轮端到端跑下来，主链路（鉴权分支、8 种订阅 target、UA 驱动、伪装四模式、SSRF 防护、配置 CRUD）都是通的，r5 报告里的 `/raw` 免鉴权、`mask=proxy` 内网绕过、订阅 `no-store` 等关键项确认已修好，没有出现可未授权拿到节点或进入管理页的路径。真正扎堆的是"契约层"问题：405/409 是死代码、未知 `/api/*` 会被伪装页吞成 200 HTML、非 JSON body 在 build 上变 500、错误响应缺 `no-store`、`/raw` 不受 `enabled` 约束，这些都不致命但会让客户端和运维反复踩坑。最该优先处理的三件事依次是：`/raw` 补 `enabled` 闸门、把 `/api/*` 从伪装逻辑里彻底隔离并补齐 405/400 语义、给 KV/configs 读取加逐条容错（坏模板和坏记录现在都是以 500 收场）。
