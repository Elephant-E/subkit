# r10 · 结构 / 架构审查（router.ts 拆分出 auth.ts / subscribe.ts 之后）

范围：只读 `src/**`，未改代码、未动 git、未 `npm install`。证据全部来自本机可重跑命令：`node --test tests/*.test.ts`、`node --input-type=module` 进程内 import + `MemoryKV`/桩 KV、`/tmp/race.mjs` 并发交错桩、`globalThis.fetch` 桩。
规模：`router 468` · `ui 601` · `subscribe 379` · `auth 84` 行；`server/` 合计 1532 行，router 仍占 31%。
审查快照（**工作树已被并行任务改动，结论绑定以下 sha1**）：`router.ts 7279f361`（HEAD 602 行 → 468 行，拆分净减 134 行）· `auth.ts da652b46`（新增）· `subscribe.ts 8f2b892b`（新增）· `ui.ts 53522e11`。
测试现状：**69 pass / 0 fail**（346ms）。全绿，但对下文 P0 的 3 处 ReferenceError、`isPrivateHost`、空订阅、远端 base64 路径**零覆盖**。
结论分布：**P0×2 · P1×3 · P2×2 · P3×1**，共 8 条。拆分方向正确，但"只搬函数、没搬依赖与状态"留下了 3 处运行时炸点 + 2 处静默功能失效。

### P0 1. subscribe.ts 有 3 个裸引用：函数搬走了，它依赖的模块级符号没搬

**位置** `src/server/subscribe.ts:60`（`WILDCARD_DNS`）· `:148`（`URI_RE`）· `:276`（`textError`）；唯一定义处是 `router.ts:455` / `:43` / `:31`，subscribe 侧既未 import 也未本地声明。
**现象** 拆分把 `isPrivateHost` / `collectNodes` / `serveSubscription` 挪进 subscribe.ts，却把它们的依赖（两个模块级常量 + 一个响应助手）留在 router.ts。type stripping 擦掉 `import type` 且从不校验标识符，于是三处引用只在运行期炸；其中两处被 `try/catch` 吞成"参数非法"，一处直接 500。
**证据**（逐条实测，可重跑）
```
node --input-type=module -e "import('./src/server/subscribe.ts').then(s=>s.isPrivateHost('1.2.3.4'))"
  → ReferenceError: WILDCARD_DNS is not defined                     # isPrivateHost 整个不可用
PUT /api/settings {"subapi":"https://sub.example.com"}              → 400 "subapi 不是合法 URL"
PUT /api/settings {"mask":{"mode":"redirect","target":"https://example.com/"}}
                                                                    → 400 "mask.target 不是合法 URL"
GET /sub?token=tok（源为空）→ 500 {"ok":false,"message":"internal error"}   # :276 textError undefined
globalThis.fetch 桩返回 base64 订阅体 → collectNodes 抛 ReferenceError: URI_RE is not defined
```
前两条是**静默功能失效**：公网 URL 被判"非法"，`subapi`/`mask.target` 在面板里怎么填都存不进去（router.ts:309/321 的 `catch` 把 ReferenceError 当 URL 解析失败）；第三条意味着远端 base64/uri-list 订阅（多数机场默认格式）会让 `/sub`、`/raw`、`/api/build` 三条链路一起 500。
**建议**（顺序即风险递增）
1. 新建 `src/server/http.ts`：`json()` / `textError()` / `html()`；subscribe/auth/router 改 import → 修掉 `textError`。
2. 新建 `src/server/net.ts`：`WILDCARD_DNS` + `isPrivateHost()` + `clientIp()`（见 P1-4）→ 修掉 `WILDCARD_DNS`。
3. `URI_RE` 提到已有模块 `src/parsers/uri.ts`，导出 `isUri()`，subscribe.ts 改调用 → 修掉 `URI_RE`。
4. 补 3 条回归测试：空源 `/sub` 断言 422 且 body 为 `no nodes`；`deps.fetch` 桩返回 base64 体断言 `/sub` 200；`PUT /api/settings {subapi:'https://example.com'}` 断言 200。

### P0 2. 类型门禁形同虚设：tsc 跑不起来 + 重复的 `type Target`

**位置** `package.json:15`（`typecheck` 脚本）· `router.ts:17` 与 `:163`（重复 `Target`）· `router.ts:1`（`MAX_NODES` 未用）· `router.ts:1`+`:18`（同一 `pipeline.ts` import 两次）· `router.ts:46-49`（`templateOf` 死代码，内含未 import 的 `parseYaml`）。
**现象** `node --test` 走 Node 原生 type stripping，只剥类型、不做名字校验，`import type` 直接擦除；`npm run typecheck` 需要 tsc，而 `node_modules` 里只有 `yaml`。两道门都开不了，类型级问题只能靠人眼：`router.ts:17` 的 `import { …, type Target }` 与 `:163` 的 `type Target = 'singbox' | …` 是同名重复声明（tsc 应报 TS2300/TS2440）。
**证据**
```
ls node_modules/.bin            → 仅 yaml（无 tsc）→ npm run typecheck 必然失败
grep -rn templateOf src/        → 仅 router.ts:46 一处定义，0 调用者（死代码）
grep -rn TRUST_PROXY src/ api/  → 仅 router.ts:20 声明、:216 读取（见 P1-4）
```
**建议** 1) 先删 `router.ts:163` 重复 `type Target`、删 `:1` 的 `MAX_NODES`、删 `:46-49` 的 `templateOf`、合并 `:1`/`:18` 两条 import。2) `typescript` 加 devDependency，`tsc --noEmit` 接进 CI 与 pre-commit（**本会话禁止 npm install，需 lead 执行**）。3) `tsconfig.json` 加 `noUnusedLocals`/`noUnusedParameters`，未用 import 立即报错。4) type-stripping 跑测试可以保留，但 `tsc --noEmit` 必须是独立 CI job，不能省。

### P1 3. 4 处模块级可变状态把"每请求配置"变成进程全局

**位置** `router.ts:174` `hits` · `:175` `trustProxy` · `:215-216`（每请求重写）；`fetch/subfetch.ts:29` `uaCache` · `:30` `fetchProxy` + `setFetchProxy()`；`store/kv.ts:78` `locks`（`withLock`）。
**现象** `route()` 在**第一个 `await` 之前**写 `setFetchProxy(env.FETCH_PROXY)` 和 `trustProxy = …`，却在若干次 `await getSettings()` **之后**才使用它们（`clientIp()`、`fetchSubscription()` 内部的 `targetOf()`）。同一 isolate/进程内的并发请求因此互相改写对方的配置。
**证据** 并发交错桩（`/tmp/race.mjs`：一个带 `FETCH_PROXY` 的订阅请求 + 一个无关的 `/api/health`（env 无 FETCH_PROXY）同时进行）
```
serial      fetch url : https://proxy.test/?url=https%3A%2F%2Fsub.example.com%2Fx   ← 正确
concurrent  fetch url : https://sub.example.com/x                                  ← 代理前缀被并发请求清空
```
副作用清单：`hits` 在 `size>5000` 时整体 `clear()`，会顺手抹掉所有人的计数；`uaCache` 以 host 为键、无 TTL、上限 500 后整体清空，把租户源站与 UA 偏好沉淀在进程里；`withLock` 只是进程内 Promise 队列，Workers 多 isolate 下对 KV **没有任何互斥力**（`tests/store.test.ts` 的"并发写不丢字段"只在单进程成立，不能当证据）。
**建议**
1. 引入 `Ctx = { env, deps, state }`：`route()` 建一次、显式向下传，`state.trustProxy` / `state.fetchProxy` / `state.uaCache` 取代模块级 let。
2. 删除 `setFetchProxy()`，改 `fetchSubscription(url, { proxy })` 显式传参（默认值在 Ctx 里解析），消除"先写后读"窗口。
3. `uaCache` 移入 `state` 并注入 `now()` 做 30 分钟 TTL，或直接删除（收益不抵跨租户污染风险）。
4. KV 写改乐观并发：`putSettings` 递增 `version` + 写后读回校验重试；真正的跨 isolate 互斥需要 Durable Object 或 D1，`withLock` 只作为"同 isolate 去抖"保留并在注释写明限制。

### P1 4. 限流键在生产恒为常量 `local`：`TRUST_PROXY` 从未接线

**位置** `router.ts:193-207`（`clientIp`/`clientKey`）、`:216`；三处入口 `src/worker.ts:5-20`、`api/index.ts`、`src/dev-server.ts:44-54` 的 env 字面量里**都没有** `TRUST_PROXY`；`wrangler.toml` `[vars]` 也没有。
**现象** 生产 `trustProxy` 恒 false → `clientIp()` 恒返回 `'local'` → 限流键恒为 `local|sub`（60/分）、`local|raw`（30/分）→ **全站所有用户共享一个桶**：单个客户端跑满 60 次，全体订阅端同时 429。`Env` 声明了 `TRUST_PROXY` 却无人赋值，测试也没有一处设置它，所以这个退化在测试里永远不可见（`tests/server.test.ts:357` 只证明"单客户端第 62 次拿 429"）。
**证据**
```
grep -rn TRUST_PROXY src/ api/ tests/ wrangler.toml → 仅 router.ts:20（声明）、:216（读取）
grep -rn clientIp src/                             → 仅 router.ts:194 定义、:206 调用
```
**建议** 1) `clientIp()` 默认取 `cf-connecting-ip`（边缘注入、客户端不可伪造），`TRUST_PROXY` 仅决定是否信任自建反代的 `x-real-ip`/`x-forwarded-for`，全取不到时返回 `'unknown'` 而非 `'local'`。2) 限流键扩成 `ip|family|path`，已过 token 校验的请求放宽。3) 三处入口合并为 `buildEnv(source)`（P3 第 2 步），从根上消除"新增 env 字段忘了接线"。

### P1 5. 默认模板仍是两份，且已经行为分叉

**位置** `render/defaults.ts:1-44`（`DEFAULT_SINGBOX`/`DEFAULT_MIHOMO`）vs `render/mihomo.ts:223-233`（`DEFAULT_MIHOMO_TEMPLATE`）。
**现象** 两份 mihomo 默认模板没合并，而且**已经不一样**：`defaults.ts` 的 rules 只有 `MATCH,PROXY`，`mihomo.ts` 的多了 `GEOIP,LAN,DIRECT,no-resolve` 与 `GEOIP,CN,DIRECT`。由于 `subscribe.buildInputFor()` 对 mihomo 恒传 `DEFAULT_MIHOMO`，`pipeline.ts:49` 的 `input.mihomoTemplate ?? DEFAULT_MIHOMO_TEMPLATE` 在 HTTP 侧永远走不到 `??` 右边——那颗"带 GEOIP 分流"的模板对服务是**死模板**，两种入口产出不同的订阅内容。
**证据**
```
build(buildInputFor(null,'mihomo',nodes)).yaml  → '- "MATCH,PROXY"'
build({core:'mihomo',nodes}).yaml               → GEOIP,LAN,DIRECT,no-resolve / GEOIP,CN,DIRECT / MATCH,PROXY
```
**建议** 1) 单一来源：`render/defaults.ts` 导出 `SINGBOX_DEFAULT` 与 `MIHOMO_DEFAULT`，后者显式标注 `MihomoTemplate`（类型取自 mihomo.ts），删除 `mihomo.ts:223-233` 的副本，`pipeline.ts:49` 改 import 它。2) 类型收敛后 `subscribe.ts:260-261` 的 `as never` 可降级为一个 `parseMihomoTemplate(text): MihomoTemplate`。3) 补一条 parity 测试断言"HTTP 与 pipeline 两条路径输出完全一致"，防止再次分叉。

### P2 6. 错误响应三套写法并存：json() / textError() / 裸 Response

**统计** `new Response(` 共 30 处（router 23 / subscribe 5 / auth 2）；`json()` 只有 router 拥有，`textError()` 在 subscribe 里根本不存在（P0-1）。
**仍未统一的点**
| 位置 | 现状 | 问题 |
| --- | --- | --- |
| `router.ts:266-273` | `/api/setup` 成功用 `new Response(JSON.stringify({ok:true}))` 手搓 | 漏 `x-content-type-options`，与 json() 双份维护 |
| `router.ts:88` vs `:296/:332` vs `:222/:352/:373` | 405 有四种形状：`json()` 无 `allow`、手写 header 带 `allow`、纯文本 `method not allowed` | 同一语义四套响应，`Allow` 时有时无 |
| `router.ts:363-367` / `:380-384` | 两个逐字相同的 429 字面量 | 改 `retry-after` 要改两处 |
| `router.ts:400/414/417/421/428/443` | `bad target`/`bad path`/`bad gateway` 裸文本 | 无 `cache-control`、无 `nosniff` |
| `router.ts:463-466` | 兜底 500 复刻 json() | 漏 `nosniff` |
| `subscribe.ts:276`、`:305/:314/:319/:330/:367` | textError（未定义）+ 5 处裸 Response | 文件内无任何响应助手 |
**建议** `http.ts` 只暴露 `json / textError / html / redirect / methodNotAllowed(allow) / tooManyRequests(retryAfter)`；对外响应只允许经这 6 个构造器出；`handleRequest` 的 catch 直接 `return json({ok:false,message:'internal error'},500)`；测试把 4 种 405 收敛成 1 种后统一断言 `allow` 头。

### P2 7. `as never` 4 处 + "同名加序号"循环 5 份（`dedupeNodes` 与 naming 不算重复）

**`as never`（`as any` 为 0 处，这点是好的）**
| 位置 | 掩盖的真实问题 |
| --- | --- |
| `subscribe.ts:260-261` | `parseYaml()` 返回 `unknown`、`DEFAULT_MIHOMO` 是 `Record<string,unknown>`，与 `BuildInput.mihomoTemplate: MihomoTemplate` 不兼容——正是 P1-5 的根因 |
| `pipeline.ts:50` | `toYaml(config as never)`：`BuildOutput.config` 声明成 `unknown`，未定型的类型一路漏到渲染层 |
| `clients.ts:108` | `[].concat(alpn as never)`：`alpn` 实际是 `string \| string[]`，用 never 绕开联合类型 |
**建议** 逐个换正解而非换 `as any`：新增 `parseMihomoTemplate()`；把 `BuildOutput.config` 拆成按 core 的判别联合（`{core:'mihomo';config:MihomoConfig}` / `{core:'singbox';config:SingboxConfig}`）；`toYaml(x: unknown)`。

**重名逻辑** `dedupeNodes`（`subscribe.ts:86-105`）按连接指纹 `type|server|port|uuid|password|method|transport|sni|reality-pk` 删除重复节点，`applyNaming`（`naming.ts:100-110`）的 `used` 集合是"改标签时防撞名"——**职责不同，不构成重复**。真正被抄了 5 份的是那段自增去重循环：`naming.ts:103` · `mihomo.ts:249` · `singbox.ts:45` · `singbox.ts:169` · `clients.ts:380`。
**建议** `render/uniquify.ts` 导出 `uniqueTag(taken: Set<string>, base: string): string`，5 处改调用；`dedupeNodes` 从 server 层移入 `render/`（或 `parsers/`）并改名 `dedupeByFingerprint`，避免与 naming 的"重名=改名"混淆。

### P2 8. 可测试性：副作用未注入，测试盲区正是 P0 的藏身处

**注入面全是全局单例**
- fetch：`subfetch.ts:110`、`subscribe.ts:224`(notify)、`:363`(viaConverter)、`router.ts:422`(mask proxy) → 只能改 `globalThis.fetch`（`tests/store.test.ts:117-124` 正是这么干，还配了 `as never`；并行测试会互相污染）
- 时钟：`router.ts:178` `Date.now()`（限流窗口）、`settings.ts:33`（坏数据备份键）、`subfetch.ts:74` `setTimeout`
- 随机：`router.ts:251`/`auth.ts:73` `crypto.randomUUID()`（CSP nonce）、`parsers/util.ts:11` `Math.random()`、`file-kv.ts:35` tmp 名
**测试对真实时间/随机数的依赖** `tests/server.test.ts:357-364` 连打 62 次真实请求验证 60s 窗口，靠 `resetRateLimit()`（`router.ts:189`，纯为测试存在的生产导出）在 `beforeEach` 清状态；"60 秒后窗口重置"这条分支**从未被测**。随机数只有 nonce 存在性断言，无确定性依赖——这部分是干净的。
**盲区（69 个测试全绿的原因）** 空源 422、远端 base64/uri-list、`isPrivateHost` 全部用例（subapi / mask.target 校验 + redirect/proxy 模式）、mask proxy、429 的 `retry-after` 头。
**建议** 1) `type Deps = { fetch: typeof fetch; now: () => number; uuid: () => string }`，`handleRequest(request, env, deps = REAL)` 注入并沿 Ctx 下传（与 P1-3 同一改动）。2) 用假 `now` 快进 61s 验证窗口重置，替掉 62 次真请求并删除 `resetRateLimit`。3) 用 `deps.fetch` 替代 patch 全局。4) 补 P0-1 的 3 条 + mask 四模式各 1 条。

### P3 9. 规模 / 拆分顺序 / 命名一致性

**router.ts 468 行仍担 6 件事**：鉴权前置与令牌（220-281）、配置 CRUD handler（51-89）、build handler（91-158）、限流+IP（174-207）、订阅/raw 路由（345-389）、mask 四模式（395-451），外加 `json`/`textError`、`Env` 类型、兜底 500。
**拆分顺序（1-3 步同时修掉 P0/P1，先做）**
1. `http.ts`：json/textError/405/429 → 修 P0-1 症状一。
2. `env.ts`：`type Env` + `buildEnv(workerEnv | process.env)` → 解掉 `auth/subscribe → router` 的 type-only 反向依赖，合并 worker/api/dev 三份重复装配（P1-4）。
3. `ctx.ts`：`Ctx { env, deps, state }` → 替掉 `hits`/`trustProxy`/`fetchProxy`（P1-3）。
4. `routes/configs.ts`（51-89）、`routes/build.ts`（91-158）。
5. `routes/sub.ts`：/sub、/raw、令牌解析、限流（345-389）。
6. `mask.ts`（395-451）、`admin.ts`（220-274：页面 + /api/setup + cookie 302）。
7. 路由表化后 router.ts 预期 <90 行。
**命名一致性**
- 动词三套混用：`getSettings/putSettings`（settings.ts）· `getConfig/listConfigs/saveConfig/deleteConfig`（configs.ts）· `getSources/putSources`（却住在 settings.ts）。建议统一 `getX/listX/saveX/deleteX`，源站迁 `store/sources.ts`。**你问的 `loadSubs` 并不存在，现名 `getSources`——命名分歧本身即证据。**
- 同一概念三个函数：`templateOf`（死代码）、`pickConfigByCore`、`buildInputFor`；保留后两个，`pickConfigByCore` 改名 `pickBoundConfig`。
- `Target` 双声明（P0-2）；`maskPage(env,url)`、`notify(env,text)` 把 env 渗进纯渲染/通知函数，建议 `maskPage(name)`、`notify(deps,text)`。
- handler 放置不一致：`handleConfigs/handleBuild` 在 router.ts，`serveSubscription` 在 subscribe.ts；最终应全部住 `routes/`。

**整体评价** 拆分方向对：`auth.ts`/`subscribe.ts` 的职责边界确实立住了，router 从 602 行降到 468 行，`ui.ts` 也彻底独立（0 个 `new Response`）。但这轮是"按函数搬家、没搬依赖和状态"——3 个漏 import 的模块级符号让 `subapi`/`mask.target` 静默失效、空订阅与远端 base64 订阅 500，而 69 个测试全绿，说明用例只覆盖了被搬走函数的 happy path，没有覆盖搬迁边界。真正拖住质量的是两条结构债：**没有可运行的 tsc**（type stripping 让未定义标识符和重复声明在测试里隐形），以及**4 处模块级可变状态**把"每请求配置"变成进程全局（`TRUST_PROXY` 事实上未接线、限流退化成全站共享桶、`FETCH_PROXY` 可被并发请求清空）。建议把 P0-1/P0-2 当发版阻塞，P1-3/P1-4 与 `http.ts`+`env.ts`+`ctx.ts` 三步合并做一轮，再谈 `ui.ts`（601 行）拆分与 `as never` 清理。
