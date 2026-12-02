# rf-sec：重构前的安全与运行时正确性复核

**pin**：`f121bd9dbee8e7cab483d7bb91131057ba62827a`（working tree clean，复核期间未改动 `src/**`）
**运行时**：Node v26.8.2 / `yaml@2.9.1` / wrangler `compatibility_date = 2026-07-09`
**源码快照**：48 个 `.ts`，`find src -name '*.ts' | sort | xargs shasum -a 256` 的清单文件 sha256 = `be7306844e2b3ee6af4e3909b942bddd59113356ea8b41b6e3ed569634fe1450`
- 抽查：`router.ts` `c1039d03`、`subscribe.ts` `0fd72fd1`、`clients.ts` `c8f1ace7`、`subfetch.ts` `c660b989`、`settings.ts` `6dae99d2`（完整 64 位值可用清单文件复核）

> 结论先行见文末三句。每条给「结论 / 证据 / 重构建议」。

## 0. 实测环境与方法

- 基线：`node --test tests/*.test.ts` → **116 pass / 0 fail**（925ms），说明以下问题全部不在现有测试覆盖内。
- 起了 5 个 `node src/dev-server.ts`（`FileKV` + 临时 `DATA_DIR`，端口 8791-8795）做黑盒；逻辑层另写 `/tmp/*.ts` 直接 import `src/**` 做白盒。**未改任何 `src/**`**。
- 关键结论都附了可复现命令；下文 `:8791` 即 `http://127.0.0.1:8791`，`$T` 指 `curl -s -H 'cookie: subkit_panel=panel' :8794/api/settings | jq -r .item.token`。

## 1. 鉴权边界

**结论：`ADMIN_PATH` 未配置（或清洗后为空）时 `/api/*` 完全裸奔（P0）；cookie 值就是路径词、无签名，在「知道路径即管理员」的威胁模型下不算额外提权，但它让凭证变成常数——不可轮换、不可吊销。**

`router.ts:106` 的门是 `if (path.startsWith('/api/') && adminSeg)`，`adminSeg` 为空即整段短路（仅 `/api/health` 本就免鉴权且只回 `{ok:true}`，无泄露）：

```
$ curl -o /dev/null -w '%{http_code}\n' :8791/api/settings                 → 200
$ curl -X PUT -d '{"groupName":"PWNED"}' :8791/api/settings                 → 200，回显 PWNED
$ curl -X POST :8791/api/token                                             → 200，直接换发订阅 token
$ ADMIN_PATH=秘密 …; curl -o /dev/null -w '%{http_code}\n' :8793/api/settings → 200  ← 配了等于没配
```

最后一行是**容易踩的坑**：`router.ts:84` 用 `replace(/[^A-Za-z0-9_-]/g,'')` 清洗路径词，设成中文/纯符号（`ADMIN_PATH=秘密` 很自然）清洗后为空串，直接退化成上一条 P0，且无任何告警。

cookie：`subkit_panel=panel; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`（`router.ts:95`），值 = `encodeURIComponent(adminSeg)`，`:111-113` 只做字符串相等——**不必访问面板页，凭已知路径词直接伪造即可**：

```
$ curl -o /dev/null -w '%{http_code}\n' -H 'cookie: subkit_panel=panel' :8792/api/settings → 200
$ curl -o /dev/null -w '%{http_code}\n' :8792/api/settings                                  → 401
```

所以 README「必须先访问过管理页才能用 API」是假的。三个实际损失：无法吊销/轮换（改路径是唯一手段）、值恒定（同站同名 cookie 可覆盖，且非 `__Host-` 前缀）、未来加第二因子无挂点。另有 `ADMIN_TOKEN` 在 `env.ts:12`/`worker.ts:14`/`api/index.ts:53` 一路传递但 **router 从未读取**——部署方设了会以为有口令保护，实际零效果。
**建议**：① `adminSeg` 为空 → 管理页与 `/api/*` 一律 404，启动时对「清洗后为空」硬失败；② cookie 改 HMAC 或直接去掉，只留 `Authorization`；③ 删掉或真正实现 `ADMIN_TOKEN`。

## 2. 订阅端点

**结论：`?token=` 是唯一入口（`/<token>` 路径式已不存在，README 仍在宣传）；错误/缺失 token 响应逐字节一致、不泄露存在性；缺模板 409、`&sub`→base64、无参自适应均符合预期；限流在 `TRUST_PROXY=1` 下被 `X-Forwarded-For` 任意绕过（P1）。**

```
$ curl -o /dev/null -w '%{http_code}\n' ":8794/sub?token=$T"    → 200
$ curl -o /dev/null -w '%{http_code}\n' ":8794/sub/$T"          → 404   # 路径式不存在
$ curl -o /dev/null -w '%{http_code}\n' ":8794/$T?sb"           → 404   # README 主推入口失效
$ curl … ":8794/sub?token=WRONG" → 401 "unauthorized"；":8794/sub" → 401 "unauthorized"
$ diff <(grep -iv ^date o1.h) <(grep -iv ^date o2.h) → 完全一致（状态/体/头）
```

`isSub` 只认 `/sub` 与 `/sub/`（`:290`），`allowed = !settings.token || qToken === settings.token`（`:298`）。**`!settings.token` 这个分支要收紧**：token 为空即对所有人放行，现在只靠「`enabled:true` 强制补 token」（`settings.ts:150`）兜着，一旦有人手工改 KV 就是静默降级为无鉴权。格式面实测：`&sub`→200 base64；UA=clash 但未绑 mihomo 模板→**静默回退 base64**（`:450-452`，客户端拿到一堆无法识别的文本而非报错，属可用性取舍，重构要写明）；`&surge`/`&sb` 未绑模板→409 且文案正确；`&auto` 不被 `targetFromQuery` 的 flags 识别，等价无参自适应。

限流（`RATE_LIMIT_SUB=60`/60s，键 `ip|sub`）：固定 XFF → 第 61 次起 `429 429 429`；轮换 XFF → 全 200；`cf-connecting-ip` 优先级最高、同样可伪造。`clientIp()`（`:55-65`）在 `trustProxy` 时无条件信任三个头，而 `wrangler.toml` **默认就写 `TRUST_PROXY="1"`**。反向的坑：`trustProxy` 为假时恒返回 `'local'`（`:64`），**全世界共用一个桶**，任意人 61 req/min 就能打死所有人的订阅入口。另 `limits.admin` 只赋值（`:31`）、`rateLimited` 只在 `/sub` 调用（`:300`）——**管理 API 完全没有限流**。

## 3. SSRF

**结论：`assertPublicTarget` 本身可用（IPv4 内网/回环/元数据/`file://` 全拦），但抓取链路上几乎没调用它；`fetch` 默认跟随 302 → 一次跳转即打进内网（P0）。IPv6 压缩形式 `[fc::1]`/`[fe8::1]` 绕过（P1）。DNS 校验是 TOCTOU + 全 fail-open（P1）。**

调用面（`grep -rn assertPublicTarget src/`）：**只有 `router.ts:265`（写 `mask.target`）、`:314`/`:318`（redirect/proxy）**。`/api/sources` PUT（`:276-287`）、`/api/build` 的 `sources`（`build.ts:58`）、`collectNodes()` 自身**一个门都没有**。

实测一 · 跳转穿透（`fetch` 默认 `redirect:'follow'`，第二跳永不复查）：

```
8796 → 302 Location: http://127.0.0.1:8797/secret；8797 → "trojan://INTERNAL-PWN@127.0.0.1:9999#INTERNAL-NODE"
collectNodes(['http://127.0.0.1:8796/r'])
→ assertPublicTarget(src)=false（本该拦），fetchSubscription ok=true status=200
→ 拿到 "INTERNAL-SECRET-FROM-127.0.0.1:8797…"，节点数 1：tag=INTERNAL-NODE server=127.0.0.1 port=9999
```

即便把校验补到源 URL 上也没用：`subfetch.ts:85/141` 没传 `redirect`，必须 `redirect:'manual'` + 逐跳复查（并防跳转环）。

实测二 · IPv6 压缩形式缺口（`subscribe.ts:121-127` 的正则假设 4 位十六进制组）：`[fc::1]`/`[fd::1]`/`[fe8::1]`/`[ff02::1]` 全判 `false`（放行），而 `[fc00::1]`/`[fe80::1]`/`[::1]` 正确拦。不是纸面问题——`mask.target` 写 `http://[fc::1]:8797/` **通过校验并被持久化**，`http://127.0.0.1:8797/` 则正确 400：

```
http://127.0.0.1:8797/  => 400 mask.target 只能是公网 http(s) 地址
http://[fc::1]:8797/    => 200（已写入 settings.mask.target）
```

实测三 · DNS 门 TOCTOU 且 fail-open：`resolvesPrivate()` 查 Cloudflare DoH（本机实测可达，`lvh.me → 127.0.0.1` 被正确判私网），但 (1) 查完由**系统解析器再解析一次** → TTL=0 域名可重绑定；(2) `:70-72` `catch { return false }`，DoH 超时/被墙时**所有域名一律放行**；(3) `:44` 对含 `:` 或点分四段的 host 直接 return false，纯域名才走 DNS。

`file://`/`gopher://` 现由 `/^https?:$/` 拦住，但**源抓取路径没有这道关**，只是 `fetch` 在 Node/Workers 里本就拒绝这两种 scheme——重构若给源加「本地文件/相对路径」支持会立刻成立。`FETCH_PROXY`（`subfetch.ts:31-34`）`prefix + encodeURIComponent(url)`，**prefix 与最终目标都不校验**，且它可由 `settings.fetchProxy`（任意管理员可写）提供，其响应体直接进 `detect()`/`parseText()` → 谁能返回节点被完全外包。**建议**：源 URL 与每一跳过同一把关；DNS 结果钉住（连解析出的 IP + `Host` 头）而非再解析；`FETCH_PROXY` 白名单化。

## 4. 模板注入

**结论：不是代码执行，但有三个真问题——节点字段里的 `$&`/`$'` 被 `String.replace` 当替换模式解释（单条订阅即可复制整份模板，配置注入 + 内存放大，实测抛 `RangeError` 打出 500）；节点名里的 `{names}`/`{group}` 被后续 pass 二次展开；节点 `server` 里的 `\n` 直接拼进 Surge 配置行（P0/P1）。**

根因 `clients.ts:428-435`——把节点数据当**替换串**喂给 `String.replace`，而 `$&`＝整个匹配、`$'`＝匹配点之后的全部文本；5 个 pass 串联，后一个 pass 会扫到前一个注入的文本：

```
模板 65 字节：
节点名 "X$&Y"   → "X{nodes}Y = trojan, 1.2.3.4, 443, password=p"     （$& 变字面 {nodes}）
节点名 "Z$'W"   → Z 之后被塞进整份模板尾部，凭空多出 "W = trojan, …" 并重复 [Group]/[Rule]
节点名 "{names}" → "PROXY = select, {names}, B"（被下一 pass 二次展开，自我指代）
```

即**一条恶意订阅就能往用户生成的 Surge/Loon/QuanX 配置里插入任意行**。放大是线性的、随「节点数 × 模板长度」：

```
模板 0.059 MB：1 节点 0.11 MB(2.0x)；10 → 0.63 MB(11x)；50 → 2.92 MB(51x)
500 节点（MAX_NODES）× 50 KB 模板 → RangeError: Invalid string length（500）
```

`MAX_NODES=500`（`pipeline.ts:11`）只截节点数、**不限制输出字节**，而 `/sub` 无鉴权即可触发（订阅源中毒即可）。

换行注入更直接——`server` 完全没过 `safeName`，`surgeProxy` 直接 `${server}` 拼接：

```
node.server = "1.2.3.4\n[Rule]\nFINAL,DIRECT"  →  HK = trojan, 1.2.3.4 ⏎ [Rule] ⏎ FINAL,DIRECT, 443, password=p
```

`sanitizeNode`（`parsers/sanitize.ts`）只删 4 个字段名、**不做字符层清洗**；`safeName` 只用于 `tag` 且只删 `,;#\r\n`，`server`/`password`/`sni`/`ws-path` 全部裸拼。sing-box 侧走 `JSON.stringify`、mihomo 侧走自研 `toYaml`（`render/yaml.ts` 的 `NEEDS_QUOTE` 用 `JSON.stringify` 转义，实测安全）——**只有「每客户端模板」这条新链路是裸字符串拼接**，正是本次重构刚加的功能，属回归。

## 5. 存储

**结论：键空间是「无命名空间的扁平 KV」，前缀分组本身不冲突；问题是三类无界增长 + 跨实例丢更新。**

键：`settings`、`sources`（**裸词、无前缀**）、`config:<id>`、`config-meta:<id>`、`status:src:<hash36>`、`status:logs`、`subcache:<12hex>`——`config:` 与 `config-meta:` 不互为前缀、`status:src:` 不含 `status:logs`，**无碰撞**。`id` 直拼（`configs.ts:66/91`）：`FileKV` 会 base64url 后落盘（`file-kv.ts:15`）→ 无穿越；`CloudflareKV` 原样当键 → `id` 无长度/字符校验，仅管理员可写。

① `status:src:` 用 **32 位多项式哈希**（`status.ts:42-46`）：实测 40 万条 URL 命中 3 组碰撞（`token=1n` 与 `token=30` 撞同一键 → 两源状态互相覆盖）。源少概率低，但设计上无上界。② `settings` 解析失败时**每次读取都写一份备份**（`settings.ts:35`）：把 `settings` 写成坏 JSON 后，5 次**未鉴权** `GET /sub` 产生 5 个新键（`ls /tmp/sk-corrupt | wc -l` → 6）→ 公开端点无界写 KV。③ `subcache:`/`status:src:` **永不过期、永不删除**（`KV.put` 接口连 TTL 参数都没有，`kv.ts:2`）：换一次源 URL 就永久多 2 个键（6 个不同源 → 6+6 个键，值最大 8 MB）。

并发丢更新（实测）：两个 dev-server 共用同一 `DATA_DIR`（模拟两 isolate），并发 `PUT /api/settings` 各改一字段，三轮中一轮**只落地一个字段、另一个 200 却丢失**（`version=1 groupName=FROM-8801 traffic.total=0`）。`withLock`（`kv.ts:83`）是**进程内** Map；`mergeWrite` 只比 `version !== cur.version+1`，两个并发写算出同一个 `next.version`、读回都等于自己 → 都报成功（`settings.ts:152-157`）。同理 `newId(8)` 作配置 id 无冲突检测。

## 6. 响应头

**结论：常规安全头齐全且基本正确（CSP nonce 真生效、nosniff/no-store 全覆盖、`content-disposition` 注入已被 `encodeURIComponent` 挡住）；唯一遗留是 `profile-web-page-url` 反射 `Host`。**

面板页实测：`content-security-policy: default-src 'none'; script-src 'nonce-…'; style-src 'nonce-…'; connect-src 'self'; …`，且 `<script${n}>`/`<style${n}>`（`ui.ts:8/478`）都带 nonce，`grep -c 'style="' ui.ts` = **0**、无内联事件（`tests/ui-script.test.ts` 也守着）→ CSP 是有效的，不是装饰。
`/sub` 头：`cache-control: no-store`、`x-content-type-options: nosniff`、`content-disposition: attachment; filename*=utf-8''…`。`json()`/`textError()`/`methodNotAllowed()`/`tooMany()` 均带 `no-store` + `nosniff`。

**注入测试**：`SUB_NAME='evil"\r\nX-Injected: 1;fn'` → 实际下发 `filename*=utf-8''evil%22%0D%0AX-Injected%3A%201%3Bfn.txt`，独立 `x-injected` 头行数 = **0**。因为 `encodeURIComponent` 覆盖整个文件名（`subscribe.ts:459`），换行/引号/分号全被百分号编码，**这条安全**（但依赖 `filename*` 分支，未来若加 `filename=` 回退必须重新字符串化校验）。
`profile-web-page-url: http://evil.example`（`subscribe.ts:457` 取 `url.origin`，dev-server 从 `Host` 构造 URL）→ Host 反射。`no-store` 下不可缓存投毒，但把伪造 URL 塞给了客户端 App，建议改为固定配置项或校验 `Host`。

## 7. 依赖与 Node 26

**结论：`yaml@2.9.1` 是当前最新，且本身就是两个相关 DoS 的修复版本，无已知未修问题；Node 26 直接跑 `.ts` 在本仓库可用（`tsc --noEmit` 通过、116 测试通过、无非可擦除语法），剩余风险在「无运行时类型校验」而非语法。**
- `yaml@2.9.1`（`package-lock.json` lockfileVersion 3 精确锁定）。CVE-2026-33532（深层嵌套栈溢出，<2.8.3 受影响）与「merge 别名递归 DoS」（2.0.0–2.9.0 受影响，**2.9.1 修复**）均不适用；Snyk 对 2.9.1 记为 no direct vulnerabilities。代码里 6 处 `parseYaml` 全用默认选项（未开 `merge`）。实测防护仍在：billion-laughs → `YAMLParseError: Excessive alias count…`（7 ms）；5 万层 `[[[…]]]` → `YAMLParseError: Maximum call stack size exceeded`；`detect()` 的 `try/catch` 全捕获（`detect.ts:63-70`），不会把非 `YAMLParseError` 漏成 500，`config-validate.ts:76-90` 也是 `YAMLParseError` 分支 + 兜底分支，写法正确。
- 但**解析成本**是另一回事：8.13 MB Clash YAML 单次 `detect()` 实测 **2622 ms CPU**；这条路径在未鉴权的 `/sub` 上、且对 50 个源逐个执行（`subscribe.ts:239-245` 命中缓存后**仍要重新 `detect`+`parseText`**，缓存只存原文不存节点）→ CPU 放大 50×。
- Node 26 跑 TS：`node src/dev-server.ts` 与 `node --test tests/*.test.ts` 均直接可用；`engines` 写 `>=22.18`，与 `--experimental-strip-types` 转正的时间线一致。风险点：(1) 只做**类型擦除**，`enum`/`namespace`/构造函数参数属性/`import =` 一律直接语法报错——已扫描，当前代码 0 处，但重构时若引入会立刻炸；(2) 不读 `tsconfig` 的 `paths`/`moduleResolution`，将来加别名会「tsc 过、node 不过」；(3) 运行时零类型校验，`body` 全靠 `request.json()` + 手写 `typeof` 把关（`build.ts:14-29` 是范例，`router.ts:260-272` 则直接把 `body` 摊给 `putSettings`）——重构需统一 schema 层；(4) 交叉版本差异：`@types/node@22.9.0` 对 Node 26 新 API 无类型。

## 8. 限流与缓存

**结论：三张内存表的键与容量都可接受（都有修剪），但「键」和「容量」之外的两个前提不成立——(a) 全部是 isolate 本地状态，`wrangler.toml` 默认 `TRUST_PROXY=1` 且 README 承诺「60 次/分」，两者叠加使承诺不可兑现；(b) 唯一的持久缓存 `subcache` 无 TTL、无上限、只存文本不存解析结果。**

| 表 | 键 | 容量策略 | 判定 |
|---|---|---|---|
| `hits`（`router.ts:19`） | `ip\|family` | >5000 时按 ts 剪掉最旧 1000 | 可接受；但只有 `sub` 家族在用，`admin` 桶从未启用 |
| `dnsCache`（`subscribe.ts:40`） | `hostname` | >500 剪到 300，TTL 10 min | 可接受；忽略 DoH 返回的真实 TTL |
| `uaCache`（`subfetch.ts:30`） | `URL.host` | >500 时**整个 clear** | 抖动明显（清空即全体重试）；建议 LRU |
| `subcache`（KV） | `subcache:<sha256 前 12 hex>` | **无** | 无界增长（见 §5） |
| `logs` / `status:logs` | 内存 200 / KV 60 | 有界 | OK，但只反映本 isolate |

isolate 本地性与实际不一致的实证：两个进程共享同一 KV，并发写设置丢更新（§5），证明 `withLock`/`version` 只在本 isolate 内成立；因此 Workers 上 N 个 isolate 的实际订阅限流是 `60 × N`，`/api/status` 的 `logs` 只是「本 isolate 内存 + 最近一次持久化切片」，`uaCache` 也各自为政（每个新 isolate 都要把 6 个 UA 全部重试一遍，正好放大了对源站的请求）。仓库里**没有任何一处**说明这些状态是 isolate 本地的——README 只写「60 次/分限流」，读者会当成全局承诺。

## 结语

1. 重构必须修的 P0：**`ADMIN_PATH` 未配置（或清洗后为空）时 `/api/*` 完全无鉴权**（含换发订阅 token、改写伪装目标），必须改为默认拒绝并在启动时校验；**订阅抓取链路无 SSRF 门且 `fetch` 跟随 302**，一次跳转即可把内网响应变成订阅节点（实测注入 `127.0.0.1` 节点）。
2. 重构必须修的 P1：模板占位符用 `String.replace` 把节点数据当替换串（`$'`/`$&` 复制整份模板、`{names}` 二次展开）且 `server` 字段裸拼换行 → 用户配置文件可被订阅源注入任意行；`TRUST_PROXY=1` 默认开 + 信任 `X-Forwarded-For` 使限流可绕、为假时又全球共用一桶，而管理 API 根本没限流。
3. 重构应一并收掉的 P1/P2：`isPrivateHost` 的 IPv6 压缩形式缺口（`[fc::1]` 已实测通过 `mask.target` 校验）、DNS 校验 TOCTOU 且 fail-open、`settings` 坏数据每次读都写备份 + `subcache` 无 TTL 的无界 KV 增长、跨 isolate 丢更新、以及 README 与代码的整体漂移（`/<token>`、`/sub/:id`、`/s/:code`、`ADMIN_TOKEN` 均已不存在）。
