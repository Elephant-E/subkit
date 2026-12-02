# r10 收敛回归验证（第四~九轮 P0/P1 + 首次访问设置口令）

方法：只读 `src`、不改实现；用 `/tmp/m`（Mihomo Meta v1.19.34）、`/tmp/sing-box-1.11.15`、`/tmp/sing-box-1.14.6` 真跑内核；HTTP 层 `handleRequest` 直调 + `node src/dev-server.ts` 起本地服务双路径。三态：**已修** / **未修** / **修出新问题**。

## 0. 基线

- `node --test tests/*.test.ts` → `tests 69 / pass 69 / fail 0`。
- 验收快照：`sha256(src/**/*.ts)` 聚合 = `4d9174bcd1924b6617f841146ef639fdcf0908e2ad492c90414bae7d0df4ccf2`（2026-12-02 10:06:41，本轮结束时未再变动）。关键文件：`router.ts f4688162`、`subscribe.ts 372142d7`、`server/http.ts 7fc5b16f`、`clients.ts 20e138fd`、`singbox.ts 93a65760`、`from-mihomo.ts eb20fac0`。
- 期间有两次并发改动：10:03–10:05 拆出 `server/http.ts`、`subscribe.ts` 本地补 `WILDCARD_DNS`；10:05:35–10:06:13 落盘 dns.rules 迁移、wireguard、httpupgrade 三项修复——**都在本节记录的同一快照内**。§4 于 10:04 测到的是修复前状态，10:09 已在最终快照上复测（下文为复测结果）。
- 本机无 1.15 二进制，1.15 目标一律用 1.14.6 校验（失败信息自带版本语义）。复现脚本：`.r10/{s1-setup,s2-auth,s3-sub,s3b,s4-render,s4b,s4c-wg,s4d-final,s5b-mask,s5c,s5d,s5e,s6-data,s7-consist}.mjs`。

## 1. 首次访问设置口令 —— **已修**

`rm -rf /tmp/r10-fresh; node .r10/s1-setup.mjs`（真起 dev-server，`DATA_DIR=/tmp/r10-fresh`，不设 `ADMIN_TOKEN`）
```
1) GET /admin（全新目录）-> 200 setup页=true csp=script-src 'nonce-…'
2) GET /api/settings（无 cookie）-> 401 {"ok":false,"message":"unauthorized"}
3) POST /api/setup {token:"abc"} -> 400 口令至少 4 位
4) POST /api/setup {token:"subkit2026"} -> 200 {"ok":true} set-cookie=subkit_admin=…; HttpOnly; SameSite=Lax; Max-Age=604800
5) GET /admin（带 cookie）-> 200 控制台=true 登录页=false    6) GET /admin（无 cookie）-> 401 登录页=true
7) POST /api/setup（已初始化）-> 409 已初始化，请直接登录      9) KV 落盘 adminToken=subkit2026 version=1
10) 重启后 GET /admin（无 cookie）-> 401 登录页=true         11) 重启后 POST /api/setup -> 409
```
`/api/health` 免鉴权 200；口令落 KV 后重启仍生效、setup 不可重放。**无缺陷。**

## 2. ADMIN_TOKEN 优先级与 token 通道 —— **已修**

`node .r10/s2-auth.mjs`（KV `adminToken=kvpass`，`env.ADMIN_TOKEN=envpass`）
```
1) /admin cookie=envpass -> 200 控制台=true   2) /admin cookie=kvpass -> 401   # 环境变量优先
3) /admin?token=envpass（无 cookie）-> 302 loc=/admin setcookie=subkit_admin=envpass
4) /admin?token=envpass&x=1 -> 302 loc=/admin?x=1                            # 只删 token，其余查询保留
5) /admin?token=kvpass -> 401   6) /api/settings?token=envpass -> 401        # /api/* 不接受 ?token=
7) /api/settings cookie=envpass -> 200   8) POST /api/setup（env 已配置）-> 409
9) ADMIN_TOKEN 未设, cookie=kvpass -> 200   10) ADMIN_TOKEN 未设, cookie=envpass -> 401
```
`?token=` 只在 `/admin` 生效且用完即 302 剥离（不进地址栏/日志），`/api/*` 必须 cookie。**无缺陷。**

## 3. 订阅：8 种 target / UA / 开关 / 限流 / 四头自洽 —— **已修**

`node .r10/s3-sub.mjs` / `node .r10/s3b.mjs`
```
singbox   200 application/json nodes=8 skipped=0 ver=1.15 outbounds=11   mihomo 200 text/yaml nodes=8 skipped=0 ver=1.15
base64    200 text/plain nodes=8 skipped=0   surge 200 nodes=8 skipped=0   quanx 200 nodes=5 skipped=3（anytls 等跳过）
loon      200 nodes=6 skipped=2   surfboard 200 nodes=8 skipped=0   quantumult 200 nodes=4 skipped=4
```
UA 驱动 8 组全对：`ClashMeta/Stash→mihomo(subkit.yaml)`、`Hiddify/Karing→singbox(subkit.json)`、`Surge→surge.conf`、`Quantumult X→quantumult-x.conf`、`Loon→loon.conf`、`Surfboard→surfboard.conf`、`Quantumult→quantumult.conf`、`NekoBox/Shadowrocket→base64(subkit.txt)`。
开关：`enabled=false` 时 `/sub`、`/<token>`、`/raw` 均 403 `subscription disabled`，打开后 200。限流：sub 前 60 次 200、第 61 次 `429 retry-after=60`；raw 前 30 次 200、第 31 次同样 429+Retry-After。`/tok`、`/guest`、`/sub?token=guest` 均 200 并带 `subscription-userinfo`。

800 节点（`vmessLinks(800)`）四头自洽：
```
target    nodes skipped truncated  相加  body节点      ver
singbox   500   0       300        800   500          1.15
mihomo    500   0       300        800   500(proxies)  1.15
surge     500   0       300        800   500(Proxy行)  -
base64    500   0       300        800   500          -
```
`nodes+skipped+truncated=800` 与输入一致，body 实际行数 = `nodes`；`defaultVersion=1.11` 时 `x-subkit-version:1.11` 且正文 DNS 为 legacy（`address` 无 `type`），头与正文同源。
小瑕疵（P3）：`/raw` 同样截断到 500 行但**不返回** `x-subkit-truncated`；文本客户端/base64 不带 `x-subkit-version`（无版本语义，可接受）。

## 4. 渲染：DNS 双向 / wireguard endpoints / 模板合并 / 文本客户端

`node .r10/s4-render.mjs` / `s4c-wg.mjs` / `s4d-final.mjs`；内核 `sing-box check -c`、`/tmp/m -t -d /tmp/r10/mhdir -f`。

### 4.1 1.15(typed) 模板 → 1.11 —— **已修**
```
A1 1.15模板+ver1.11 -> dns.servers 无 type、address=https://1.1.1.1 / 223.5.5.5 ; sb1.11 check: OK
A4 原样 typed DNS 喂 1.11: FAIL dns.servers[0].type: unknown field "type"    # 反证改写确实生效
```

### 4.2 1.11(legacy) 模板 → 1.15 —— **已修（10:06 修复后复测）**
```
A2 dns.rules=[{"server":"remote"}]   # outbound 命中已迁移，旧的 [{outbound:"any",…}] 不再输出
   dns.servers 变 typed(type=https/udp,server=1.1.1.1)；sb1.14 check: OK
   （10:04 修复前同一用例 FAIL：outbound DNS rule item … removed in 1.14.0）
```

### 4.3 wireguard endpoints —— **已修（10:06 修复后复测）**
| 输入形态 | 产出 | 内核 |
|---|---|---|
| Clash 经典 `server/port/public-key/ip:10.0.0.2`（无掩码） | `address:["10.0.0.2/32"]`、公钥带全、`allowed_ips:["0.0.0.0/0","::/0"]`、无残留 outbound | 1.11 OK / 1.14 OK |
| mihomo `peers:[{server,port,public-key,allowed-ips}]`（无顶层 server/port） | IR 节点数=1（早退已移除），peer 字段完整 | 1.14 OK |
| `wg://…?publickey=…&address=10.0.0.4/32` | `address:["10.0.0.4/32"]`+公钥+`allowed_ips` | 1.14 OK |
10:04 修复前的三种失败（`netip.ParsePrefix("10.0.0.2"): no '/'`、`missing allowed ips for peer 0`、peers-only 节点整体消失）均已消失。

### 4.4 mihomo 模板合并与重名 —— **已修**
```
模板 proxies:[TPL] + 节点 dup,dup,TPL -> proxies=["TPL","dup","dup 2","TPL 2"] 组引用=["dup","dup 2","TPL 2","TPL",…] 孤儿=0
/tmp/m -t … c1.yaml -> "configuration file /tmp/r10/c1.yaml test is successful"
```

### 4.5 文本客户端重名与门控（含 httpupgrade）—— **已修（10:06 修复后复测）**
```
输入 dup[ss] dup 2[ss] grpcnode[vmess/grpc] hu[vless/httpupgrade]
surge  count=3 输出 dup/dup 2/hu      quanx count=2（跳过 httpupgrade）      loon count=2（跳过 httpupgrade）
vmess+gRPC 在三者均被跳过；httpupgrade 已能被解析器识别并进入门控判定
```
重名编号、`supportedCount` 与输出行一致。10:04 修复前 `hu` 的 transport 为空（被当裸 TCP 输出），现已带 `type:'httpupgrade'` 并按客户端能力门控。

## 5. 安全：mask / redirect / SSRF / CSP / XSS / settings

`node .r10/s5b-mask.mjs`（真起 dev-server 并预置 KV）、`s5c.mjs`、`s5d.mjs`、`s5e.mjs`。

### 5.0 **P0：`WILDCARD_DNS` 未定义（10:03 前快照，已修）—— 修出新问题**
`subscribe.ts::isPrivateHost` 引用只存在于 `router.ts` 的 `WILDCARD_DNS`，走到该行即抛 `ReferenceError`，被 router 的 try/catch 吞成 400/502：
```
# 重构前
mask.target=https://example.com -> 400 "mask.target 不是合法 URL"   subapi=https://api.example.com -> 400 "不是合法 URL"
mask=redirect target=https://example.com/landing -> 502 bad target
isPrivateHost('example.com'|'1.1.1.1'|'10.0.0.1') -> THROW ReferenceError: WILDCARD_DNS is not defined
# 重构后（subscribe.ts 本地定义常量）
mask.target=https://example.com -> 200   subapi=https://api.example.com -> 200
mask=redirect … -> 302 loc=https://example.com/landing   SSRF 判定 36 例：正确 36，抛异常 0，错判 0
```
影响面：mask（redirect/proxy）与 `subapi` 在任何需要判定的目标上全不可用（安全 fail-closed、功能全废）。**修复已验证生效。**

### 5.1 mask=proxy 路径穿越 —— **已修**
（目标用公网 IP `https://1.1.1.1` 绕开沙箱无外网；路径校验在 fetch 之前）
```
//evil.com/x -> 400 bad path   /..%2f..%2fetc/passwd -> 400 bad path   /x://y -> 400 bad path   /ok -> 301 正常转发
直写 KV target=http://127.0.0.1:9/ -> 502 bad target
```

### 5.2 redirect 内网 / 元数据 —— **已修**
`PUT /api/settings`：`10.0.0.1`、`javascript:alert(1)`、`file:///etc/passwd`、`//evil.com` 全 400；直写 KV 塞 `http://169.254.169.254/latest/meta-data` → `502 bad target`。

### 5.3 SSRF 网段 —— **已修**
36 例全对（0 抛异常、0 错判）：`10/8、127/8、169.254、172.16-31、192.168、100.64/10、198.18/15、192.0.0/24、192.0.2/24、198.51.100/24、203.0.113/24、240/4、0/8、::1、fe80::/10、fc00::/7、64:ff9b::/96、2002::/16、::ffff:127.0.0.1、::ffff:7f00:1、2130706433、localhost.、*.local、nip.io/sslip.io/traefik.me` 判内网；`1.1.1.1、8.8.8.8、2606:4700::1111、example.com、172.15/172.32` 判公网。

### 5.4 CSP nonce 与 XSS —— **已修**
```
CSP=default-src 'none'; script-src 'nonce-6a0f…'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
nonce 页面匹配数=1   无 nonce 的 <script>=0   内联事件属性=0
```
配置名注入 `"><svg onload=alert(1)>`：`POST /api/configs` 200、原文入库、`/api/configs` 原样返回（JSON 安全），`/admin` 首屏**不含**该串（30153 字节，纯客户端渲染）。静态审计：用户字段插值全走 `esc()`、赋值走 `textContent`；唯一例外 `data-edit="${c.id}"`（`newId()` 生成，非用户可控，P3）。防御为「esc + CSP nonce」双保险，`script-src` 无 `unsafe-inline`。

### 5.5 settings 内网 URL —— **已修**
`subapi`/`mask.target` 指向 `192.168/169.254/localhost/10.x` → 400；公网 https → 200。

## 6. 数据：索引并发 / sources 并发 / 坏配置 / 尾斜杠

`node .r10/s6-data.mjs`
```
索引 20 并发新建: POST 成功=20/20 唯一 id=20 列表条数=20 KV config:*=20 索引键存在=true
索引 20 并发删除: 成功=20/20 列表条数=0 KV=0
sources 10 并发 PUT: 成功=10/10 KV 可解析=true 内容=["https://e.com/9"]；非数组 body -> 400；空数组 -> 200
坏配置: GET 坏 JSON -> 404 不存在；GET 空串 -> 404；列表含坏条目 -> (损坏)/0
尾斜杠: GET /api/configs/ -> 500   ← 未修        GET /api/configs// -> 200
未知 id: PUT -> 404 配置不存在    DELETE -> 200（幂等）
```
- 索引 20 并发新建/删除全对（r9-data P0 已修）；`putSources` 加锁后 10 并发无损坏（已修）；坏配置 404（已修）；单条 GET 返回全文、列表只回 `size`（设计如此）。
- **`GET /api/configs/` → 500（未修 / 修出新问题）**：`const path = url.pathname` 之后又 `if (path === '/api/configs/') path = '/api/configs'`，`Assignment to constant variable` 被顶层 catch 成 500 `internal error`。r9-data 称「尾斜杠归一为列表端点」，实测必 500；而 `/api/configs//` 却 200。（该缺陷在我 09:59 首读版本已存在，非重构引入。）

## 7. 一致性：方法矩阵 / 错误体 / 响应头

`node .r10/s7-consist.mjs`
```
405+Allow: POST/PUT /admin -> "GET, HEAD"; POST /sub、/<token>、/raw -> "GET, HEAD"; POST|DELETE /api/settings|/api/sources -> "GET, PUT"
405 缺 Allow: GET|PUT /api/build, PUT|PATCH /api/configs, POST|PATCH /api/configs/abc, GET|PATCH /api/setup
404: GET|DELETE|POST /api/unknown -> {"ok":false,"message":"not found"}；GET|POST /nope -> 404（伪装分支关闭时）
```
错误体：400/401/404/405/409 全为 `{"ok":false,"message":"…"}`；`/sub` 空节点 422 与 429 为 `text/plain`（`no nodes` / `too many requests`+`Retry-After`），属订阅端点既有设计。
响应头：`/api/settings`、`/api/health`、`/admin`、`/sub`、`/raw`、404 路径均带 `no-store` + `nosniff`（已修）。
遗留 P2/P3：① `/api/build`、`/api/configs`、`/api/setup` 的 405 缺 `Allow`；② `/admin`、`/sub`、`/raw` 的 405 是 text/plain 且缺 `nosniff`（`api/*` 已统一 JSON+nosniff，建议全部改用 `http.ts::methodNotAllowed()`）。

## 8. 结论

### 8.1 仍未修好的项

| # | 级别 | 项 | 证据 |
|---|---|---|---|
| 1 | **P1** | `GET /api/configs/` → 500（`const path` 重赋值 TypeError）；`/api/configs//` 却 200，两者不一致 | §6 |
| 2 | P2 | `/api/build`、`/api/configs`、`/api/setup` 的 405 缺 `Allow`；`/admin`、`/sub`、`/raw` 的 405 为 text/plain 且缺 `nosniff` | §7 |
| 3 | P3 | `/raw` 截断到 500 行但不返回 `x-subkit-truncated`；`data-edit="${c.id}"` 未走 `esc()`（id 非用户可控） | §3/§5 |

已修且复核通过：首次访问设置口令、`ADMIN_TOKEN` 优先级与 `?token=` 302 剥离、8 种 target+UA+开关+限流（含 Retry-After）+四头自洽、1.15↔1.11 双向 DNS（含 `dns.rules` 迁移）、wireguard endpoints（经典/peers/URI 三形态，1.11+1.14 全 OK）、mihomo 模板合并与重名、文本客户端重名与传输层门控（含 httpupgrade）、mask `//`/穿越、redirect 内网、SSRF 36 例、CSP nonce、XSS、settings 内网 URL、索引 20 并发、sources 10 并发、坏配置 404、`no-store`/`nosniff`。

### 8.2 是否可判定收敛

**尚不能判定收敛：仍有 1 项 P1（`/api/configs/` 500）。** P0 = 0：唯一 P0「`WILDCARD_DNS` 未定义导致 mask/settings 全废」出现在 10:03 前快照，已在 `subscribe.ts` 本地定义常量修复并复测通过（mask redirect 302 / proxy 400-502、SSRF 36/36）。

lead 认领的三项（wireguard / 1.11→1.15 dns.rules / httpupgrade）已在 10:06 修复并复测通过，`sing-box 1.11.15 + 1.14.6 check` 与 `mihomo -t` 全部 OK。剩下这一项是单端点 500、无需改数据：把 `router.ts` 的 `path` 改为 `let`（或先归一化再比较）即可；修掉后即为 **0 P0 / 0 P1，可判定收敛**（P2/P3 留待后续）。复测命令：`node .r10/s6-data.mjs`。

验收快照：`sha256(src/**/*.ts)=4d9174bcd1924b6617f841146ef639fdcf0908e2ad492c90414bae7d0df4ccf2`（10:06:41，本轮结束时未再变动）；`node --test` 69/69。
