# R15 系统级功能回归（服务端 + 订阅输出）

- 基线 commit：`b6d27d4e14034f984dbd4c2f2f28c3a770b34c60`（2026-12-02 14:11:21 +0800）
- `src/**` SHA-256（`find src -type f | sort | xargs shasum -a 256 | shasum -a 256`）：`098ec64f41cfb06d26527636a36e9e3a0dc17a5d203548ed48569d9b1447b9ac`
- 运行：`PORT=8895 DATA_DIR=/tmp/sys15 ADMIN_TOKEN=adm node src/dev-server.ts`；内核 `/tmp/sing-box-1.14.6-darwin-arm64/sing-box`、`/tmp/sing-box-1.11.15-darwin-arm64/sing-box`、`/tmp/m`（mihomo）
- 约束：只读 `src`，未执行 git 写与 npm install。

## 1. 订阅八格式

命令：`T=$(cat /tmp/newtoken15); curl -s -D h -o o "http://127.0.0.1:8895/sub?token=$T&<flag>"`，8 个 flag 各取一次。

结果（HTTP / `x-subkit-nodes` / `x-subkit-skipped`）：

| flag | clash | sb | surge | loon | quanx | surfboard | quantumult | sub |
|---|---|---|---|---|---|---|---|---|
| HTTP | 200 | 200 | 200 | 200 | 200 | 200 | 200 | 200 |
| nodes | 18 | 17 | 16 | 12 | 8 | 15 | 6 | 16 |
| skipped | 0 | 1 | 2 | 6 | 10 | 3 | 12 | 2 |

八项均 200，且 `nodes+skipped=18`（去重后节点数），Content-Type 分别为 yaml/json/text。真内核：`sing-box check -c f2-sb.out` → exit 0；`/tmp/m -t -f f2-clash.out -d /tmp/m15` → `configuration ... test is successful`。

结论：八格式全部可用，sing-box/mihomo 产物通过真实内核校验，跳过计数与各客户端能力一致。

## 2. sing-box 五档版本

命令：逐档 `PUT /api/settings {"defaultVersion":"1.11"…}`，再 `GET /sub?token=$T&sb`，用 1.11 内核校 1.11、1.14.6 内核校 1.12–1.15：`sing-box check -c v-<ver>.json`。

结果：`v=1.11/1.12/1.13/1.14/1.15` 全部 HTTP 200、响应头 `x-subkit-version` 等于目标版本、`check` 均 exit 0（5/5）。格式分支生效：1.11 的 `dns.servers[0]={"tag":"dns_local","address":"local"}`，1.12+ 为 `{"type":"local","tag":"dns_local"}`。

结论：五档版本产物均通过对应真实内核校验。

## 3. 密钥轮换

命令：`POST /api/token`（带管理 cookie）→ `new=u5odoq5f7xpv`；再分别请求 `?token=tk15`、`?token=bogus`、`?token=$new`、`/?token=wrongadm`。

结果：旧 token `401`、错误 token `401`、新 token `200`；错误管理口令 `/?token=wrongadm` 返回 `404`（管理入口按伪装语义隐藏，非 401）。

结论：轮换即时生效，旧订阅密钥立即失效；订阅侧错误密钥 401，管理侧错误口令 404 符合现有设计。

## 4. 源管理与 120s 缓存

命令：`PUT /api/sources {"sources":["http://127.0.0.1:8896/good"]}` → 两次 `GET /api/nodes`，源站 `/stats` 计数；再加 `bad`（HTTP 500）与 `empty`（200 空体）；最后 `PUT []`。

结果：
- 增加/删除均成功（`items` 原样返回；删空后 `items=[]`，手动节点仍在）。
- 缓存：两次 `/api/nodes` 后源站计数 `{"hits":1}` → `{"hits":1}`，第二次未回源（120s 缓存命中）。
- 失败记录：`/api/nodes` → `failed:[".../bad",".../empty"]`；`/api/status` 的 `sourceStatus`：`bad {nodes:0,ok:false,error:null}`、`empty {nodes:0,ok:false,error:null}`、`good {nodes:3,ok:true}`。失败源 `error=null`，HTTP 状态等细节只存在于未暴露的 `collectNodes.detail`（P2 可观测性缺口，不影响 failed 记录）。

结论：源增删、单源失败标记、120s 缓存均符合要求。

## 5. 节点管理

命令：`GET /api/nodes`；`PUT /api/settings {"disabledNodes":["vmess|1.2.3.4|443|HK"]}`；对比 `?clash`、`?sb`。

结果：
- 手动节点：`total=18, enabled=18, origins=["manual"]`，`sources=[]` 时订阅仍 200（manualNodes 可独立出订阅）。
- 加回源后 `total=19, origins=["127.0.0.1:8896","manual"]`，源节点 `origin` 为源 host（如 `SRC2`）。
- 禁用后 `/api/nodes` `enabled=17`；`?clash` 的 `x-subkit-nodes` 18→17、正文 proxies 18→17；`?sb` 为 `nodes=16, skipped=1`，`16+1=17`，正文出站 16，自洽。恢复 `disabledNodes:[]` 后回到 18/17。

结论：数量、来源标注、禁用过滤与 `x-subkit-*` 头自洽。

## 6. 模板绑定

命令：`POST /api/configs` 建 `r15-mihomo`（`mixed-port: 17890`、`external-controller: 127.0.0.1:19090`、`proxy-groups: [{all}]`），`PUT /api/settings {"mihomoConfigId":id}`，`GET /sub?token=$T&clash`；随后 `DELETE /api/configs/{id}` 再取订阅。

结果：绑定后响应正文首行为 `mixed-port: 17890`（模板生效），`x-subkit-nodes:18`，`/tmp/m -t` → `test is successful`。删除模板后 `?clash` → `404`，正文 `configuration not found`（`ConfigNotFoundError`），未静默回退默认模板；解绑后恢复 200。

结论：mihomo 模板绑定生效，模板被删后订阅 404 硬失败，符合要求。

## 7. 限流

先重启 dev server 清空内存计数，避免前面回归请求污染窗口。

订阅：连续 61 次 `GET /sub?token=$T&clash` → `200×60，429×1`，首次 429 为第 61 次；429 响应含 `retry-after: 60`、`cache-control: no-store`。

登录：连续 11 次 `GET /?token=wrong` → `404×10，429×1`，首次 429 为第 11 次；`retry-after: 60`。

结论：订阅 60/分、登录 10/分及 Retry-After 均正确。

## 8. 伪装模式

命令：`PUT /api/settings {"mask":{"mode":…}}` 后请求 `/` 或 `/foo`。

结果：
- `nginx`：`GET /foo` → 200，`<title>Welcome to nginx!`；`GET /` → 200（同伪装页）。
- `redirect` + `https://example.com`：`GET /x` → 302，`location: https://example.com/`。
- `proxy` + `https://example.com`：`GET /` → 200，回源 HTML，CSP `sandbox; default-src 'none'; img-src *; style-src 'unsafe-inline'`。
- `off`：`GET /` 未登录 → 404。

结论：nginx/302/反代三种状态码正确，关闭伪装时未登录根路径 404。

## 9. 安全

无 cookie 访问矩阵：

| 路径 | GET /api/settings | configs | sources | nodes | status | unknown | POST token | POST build |
|---|---|---|---|---|---|---|---|---|
| 状态 | 401 | 401 | 401 | **200** | **200** | 401 | 401 | 401 |

`GET /api/nodes` 未鉴权即返回 18 条节点 `key/tag/server/port/origin`（样例 `vmess|1.2.3.4|443|HK`）；`GET /api/status` 未鉴权返回源状态与最近请求日志。

CSP：响应头 `default-src 'none'; script-src 'nonce-f3e5398e3163495c'; style-src 'nonce-…'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`；HTML 中 script/style 的 nonce 与头一致（`nonce="f3e5398e3163495c"`），`style=` 计数 0、`on*=` 计数 0、`unsafe-inline` 0。

SSRF：`PUT /api/settings` 的 `mask.target` 设 `http://127.0.0.1:8896/`、`http://localhost/`、`http://169.254.169.254/latest/meta-data/`、`http://[::1]/`、`http://2130706433/`、`file:///etc/passwd` 均返回 400（`mask.target 只能是公网 http(s) 地址`）。

结论：CSP/无内联/SSRF 均合格；但 `/api/nodes`、`/api/status` 鉴权缺失，是本次唯一 P1（见结论）。

## 10. 一致性

- `node --test tests/*.test.ts` → `tests 109 / pass 109 / fail 0`，exit 0。
- `npx tsc --noEmit` → 无输出，exit 0。
- `node scripts/parity.ts` → `一致 20/20`，exit 0（仅 Python urllib3 的 NotOpenSSLWarning）。

结论：单元/类型/解析一致性三套检查全绿。

## 结论

仍有 1 个 P1、0 个 P0：`GET /api/nodes` 与 `GET /api/status` 在无 cookie 时返回 200，违反“/api/* 必须 401”，根因是 `src/server/router.ts` 把 `/api/nodes`、`/api/status`、鉴权闸门、token/settings/sources 逻辑重复粘贴了 2–4 份，前置副本位于鉴权之前（`HEAD~1` 已存在，非本次 UI 提交引入）。除此以外，八格式、五档版本真内核校验、密钥轮换、源与缓存、节点禁用、模板绑定/删除 404、订阅与登录限流、三种伪装、CSP/SSRF、`node --test`/`tsc`/`parity` 全部通过。建议先删除 `router.ts` 重复块并把 `/api/nodes`、`/api/status` 移到统一鉴权之后，补一条“无 cookie 访问全部 /api/* 均 401”的回归测试；失败源 `error=null` 属 P2 可观测性小问题。
