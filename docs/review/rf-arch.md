# rf-arch · 重构债务清点（去补丁 / 去兼容层 / 去死代码 / 去重复定义）

## 0. Pin 与门禁

- **commit**：`f121bd9dbee8e7cab483d7bb91131057ba62827a`（`git status --porcelain` 对 `src/**` 无输出，仅新增 `docs/review/*.md`）
- **`src/**` sha256**（45 文件合并）：`906657846584169a4278e99a2c4c91f054ee56a625c65c4ce5fe12f5588a2cfe`
  复现：`find src -type f -print0 | sort -z | xargs -0 shasum -a 256 | awk '{print $1}' | shasum -a 256`
- **门禁**：`tsc --noEmit` → exit 0，无输出；`node --test tests/*.test.ts` → tests 116 / pass 116 / fail 0。
- **规模**：45 个 `.ts` / 6824 行。`ui.ts` 1299 / `subscribe.ts` 527 / `clients.ts` 525 / `router.ts` 368 / `singbox.ts` 355 / `mihomo.ts` 332。

## 1. 兼容双轨

**1.1 `singboxConfigId` / `mihomoConfigId` 与 `bindings` 并存**
- 现状：`store/settings.ts:8-9` 与 `:10` 是同一事实的两份存储；`settings.ts:111-113` 两条写路径都保留。读侧三条分支：`subscribe.ts:388-390`（`bindings[core] ?? legacy`）、`router.ts:228-232`（`/api/status.bound` 把两者合并）、`ui.ts:935-940`（`isBound` 同样的回退）。实测：先 PUT legacy、再 PUT bindings，最终 `singboxConfigId=ewitj7vb` 与 `bindings={singbox:'ewitj7vb'}` **同时落库**。
- 为什么是债务：①同一事实两份真相，任一处漏改就会"绑了但没绑"；②`ui.ts:974` 的「使用中」标签和 `ui.ts:990` 删除前的占用判断**只看 legacy id**——用 bindings 绑定的模板既没有标签、删除时也不提示、也不清 `bindings[core]`，删完订阅从 409 变成 404（`pickConfigByCore` 抛 `ConfigNotFoundError`）。这是双轨已经在制造的活 bug，不是理论风险。
- 干净做法：`Settings` 只留 `bindings: Record<ConfigKind, string>`，删掉两个 legacy 字段与 `mergeBindings` 之外的所有分支；在 `getSettings()` 做一次性 normalize（legacy → bindings、清字段、立即 `kv.put`），迁移后 `router.ts:230-231`、`subscribe.ts:389-390`、`ui.ts:936-939,974,990` 的回退代码整段删除。

**1.2 `settings.version`**
- 现状：`settings.ts:7` 声明，唯一用途在 `:152,156-157`——写后读回比对做乐观并发（`withLock` 之外的第二层）。全仓无其它读点；`GET /api/settings` 把它原样返回给客户端。
- 为什么是债务：它是内部 CAS 实现细节，却成了对外契约字段（UI 不读、语义未文档化）；真正的互斥已由 `withLock('settings')` 提供，只有多实例 Kafka-style 竞争才需要它。
- 干净做法：单实例语义下删字段与 `:156-157` 的读回；要多实例就用显式 `revision` + `If-Match` 请求头，且**不**写进 `item`。

**1.3 `status.ts` 里旧的 userinfo 键**
- 现状：`status.ts:3-8` 的 `Userinfo` 与 `:11-25` 的分号解析器，唯一调用点是 `:62` `saveSourceStatus`，结果又摊平进 `SourceStatus:27-38` 的同名字段；订阅头则由 `subscribe.ts:360-368` `userinfoOf()` **另造一份**（`upload=0; download=used; ...`，upload 硬编码 0）。
- 为什么是债务：解析器（吃上游头）与生成器（吐下游头）各写一半、字段集合靠人肉对齐；`SourceStatus.key:28` 只在 KV key 里用，UI 一律按 `host` 关联（`ui.ts:746`），是死字段。
- 干净做法：抽一个 `Traffic {upload,download,total,expire}` 类型，`parseUserinfo` 与 `userinfoOf` 同住一个模块（如 `render/traffic.ts`）且共用字段表；`SourceStatus` 直接内联该类型并删 `key`。

**1.4 `targetFromQuery` 的别名表**
- 现状：`subscribe.ts:313-337` 是**两张**映射——`:315-323` 的 `map`（24 个别名，含 `clash.meta`/`quantumult x`）与 `:325-334` 的 `flags` 短路表（18 个裸参数）。两表已经漂移：`surf` 只在 flags、`b64` 只在 flags、`clash.meta` 只在 map。`sub`/`v2ray`/`v2rayn`/`shadowrocket`/`nekobox` 全部折叠到 `base64`。
- 为什么是债务：新增一个客户端要在两处各改一次，且历史别名（`v2ray`、`nekobox`）没有任何淘汰依据；`?sub` 与 `?target=base64` 语义重叠。
- 干净做法：合并成单一 `ALIAS: Record<string, Target>`（flags 形式由该表派生，即"表里有 key 且请求带该参数"），只保留有真实 UA/客户端证据的别名，其余移进 README 的"兼容别名"表；`?sub` 继续留作 `base64` 的唯一短名。

**1.5 订阅同时支持 `?token=` 与路径式**
- 现状：`router.ts:290` 只认 `path === '/sub'`，路径式 `/<token>?clash` 早已不存在（`/whatever` 走 `:355` 404 或 mask）。但 `subscribe.ts:433` 与 `:473` 仍写 `token: searchParams.get('token') ? 'query' : 'path'`——`:298` 的 token 校验保证走到这里必有 token，`'path'` 分支**不可达**。`README.md:5-14` 仍以路径式为主推格式。
- 为什么是债务：影子分支让日志字段说谎（`RequestLog.token` 永远 `'query'`），且新人按 README 构造路径式链接会 404。
- 干净做法：删三元表达式，`RequestLog` 去掉该字段；README 改成 `?token=`；若确实要恢复路径式，是在 `router.ts` 加显式 `/<token>` 路由 + 用例，而不是留一条访问不到的分支。

## 2. 死代码

**2.1 `/api/token`（`router.ts:247-252`）**
- 现状：`ui.ts` 里 `grep -c 'api/token'` = 0——轮换已改由 `ui.ts:906-925` 用 `PUT /api/settings{token}` 完成（并在 `:914-920` 做二次确认）。全仓唯一消费者是 `tests/e2e-branches.test.ts:147-166`。
- 为什么是债务：一条只为测试存在的产品路由，且与 `PUT /api/settings` 的 token 语义重复（`newId(12)` 两处各写一次）。`{kind}` 参数在 `:249` 完全被忽略。
- 干净做法：删 `router.ts:247-252`（顺带删 `router.ts:1` 仅为它存在的 `newId` import），把 e2e 用例改写成 `PUT /api/settings {token:'new'}` → 旧 token 401 / 新 token 200。

**2.2 `/api/build`（`router.ts:242-245` + `routes/build.ts` 全 94 行 + `splitSources`）**
- 现状：UI 无任何入口（预览已删，`ui.ts` 无 `api/build`）。消费者：`tests/server.test.ts:155,316`、`tests/e2e-branches.test.ts:116`、`README.md:95`。它同时是 `defaultVersion`、`DEFAULT_SINGBOX`/`DEFAULT_MIHOMO` 在 HTTP 侧**唯一还活着的**消费者。
- 为什么是债务：一条已下线的产品路由被三处测试当"生成能力"的替身来测；而且它自身已经坏了——实测 `POST /api/build {configId: <surge 模板>, sources:'ss://…'}` → `400 {"message":"Unexpected token 'P', \"[Proxy]\\n{no\"... is not valid JSON"}`（`routes/build.ts:69-75` 把 `config.core='surge'` 喂给 `buildInputFor`，后者在 `subscribe.ts:398` 静默收窄成 `'singbox'` 再 `JSON.parse`），还把内部异常文本回显给客户端。
- 干净做法：删 `router.ts:242-245`、`routes/build.ts` 整个文件；把其中仍有价值的断言（去重指纹、`x-subkit-version`、YAML/JSON 选择）迁到 `/sub?token=…&target=…` 的端到端用例（`serveSubscription` 已覆盖同一条管线）。预览若回归，复用订阅管线，不许再长第二条。

**2.3 默认模板三兄弟（`defaults.ts:1-44` / `mihomo.ts:232`）**
- 现状：`DEFAULT_SINGBOX` 经 `subscribe.ts:10,408` 进 `buildInputFor` 兜底，但 `serveSubscription:510-513` 先 `pickConfigByCore`、拿不到就 409，走到 `buildInputFor` 时 `config` 必非 null → 恒走 `JSON.parse(tpl)`，**DEFAULT 分支在生产不可达**，另一入口就是已死的 `/api/build`；其余消费者只有 `tests/scenario.test.ts:11,54,93` 与 `scripts/scenario.ts:8,38`。`DEFAULT_MIHOMO` 的旧债"两份内容不同的模板"**已合并**——`mihomo.ts:232` 现在只是 `= DEFAULT_MIHOMO as MihomoTemplate` 的同引用别名，剩下的是多余导出名与 `pipeline.ts:60` 那个 HTTP 侧不可达的 `?? DEFAULT_MIHOMO_TEMPLATE`。
- 为什么是债务：一颗带 `dns/tun/route` 的"内置模板"躺在一个总被 config 覆盖的分支里，读者会以为存在"无模板也能出订阅"的产品能力（`tests/server.test.ts:330` 甚至为此写了用例）；别名 + `as` 断言让"默认模板到底哪份生效"要看三处才能回答。
- 干净做法：删 `DEFAULT_SINGBOX` 与 `buildInputFor` 兜底、删 `DEFAULT_MIHOMO_TEMPLATE` 别名，`pipeline.ts` 直接 `import { DEFAULT_MIHOMO }` 并去掉 `??`，断言改成 `defaults.ts` 里一次性 `satisfies`（同时消掉 `as never`/`as MihomoTemplate`）；测试/脚本改用内联 fixture 模板。

**2.4 `settings.defaultVersion`**
- 现状：声明 `settings.ts:15`、校验 `:129-131`（白名单 1.11–1.15）、唯一读点 `routes/build.ts:50,72`（死路由）。UI 无输入项——`ui.ts:1019` 只有 per-config 的 `edit-version`；订阅实际用 `config.version`（`subscribe.ts:514`）。
- 为什么是债务：一个用户永远改不到、改了对订阅也没影响、只能通过手写 API 设置的字段。
- 干净做法：随 2.2 一起删字段与校验分支；若产品需要"全局默认版本"，定义为 `render/version.ts` 的常量 + UI 只读展示。

**2.5 `src/server/auth.ts` 是否删干净**
- 现状：**文件已删干净**（`find src -type f` 无 `auth.ts`，`grep -rn 'server/auth' src` 无命中）。但 `ADMIN_TOKEN` 管道还在：`env.ts:12`、`worker.ts:5,14`、`dev-server.ts:45`、`api/index.ts:53`、`docker-compose.yml:8`、`README.md:29,107`。真正的门禁只有 `ADMIN_PATH` + `subkit_panel` cookie（`router.ts:84-117`）。
- 为什么是债务：`Env.ADMIN_TOKEN` 是个恒被透传、永不读取的字段——tsc 不报（`Env` 是结构类型），是最典型的"删了一半"残留；`docker-compose.yml:8` 还把它设成 `${ADMIN_TOKEN:?请先设置}`，未知情用户必须提供一个无用变量才能起容器。
- 干净做法：删 `env.ts:12` 及四处透传、删 compose 的必填、删 README 两段；只留 `ADMIN_PATH`。

**2.6 `status.ts` 里没人读的字段与整套日志持久化**
- 现状：`ui.ts` 中 `grep -c '\.logs'` = 0、`grep -c '\.ip'` = 0。于是 `RequestLog.ip:104` 恒 `''`（`subscribe.ts:436,474` 写死空串）、`.token` 恒 `'query'`；`persist()`（`:129-146`）每 5s 把 60 条写进 KV 的 `status:logs`，`recentRequests()`（`:148-167`）再把进程内 buffer 与 KV 记录去重合并——结果没有任何界面或接口消费者。`SourceStatus.key:28` 亦无读者（UI 按 `host` 关联）。
- 为什么是债务：写放大（每次订阅一次 KV 写）+ 一套 70 行的合并/去重算法，只为喂一个没人看的 `/api/status.logs`。
- 干净做法：删 `RequestLog.ip`/`.token`、删 `persist`/`PERSIST_*`/`LOGS_KEY` 与 `recentRequests` 的 KV 分支（只留进程内 ring buffer 60 条供调试）、`/api/status` 去掉 `logs` 字段；`SourceStatus` 去掉 `key`。若确实要审计日志，改为显式的 `/api/logs` + UI 表格，而不是半成品。

## 3. 重复定义

**3.1 客户端类型标签三份**
- 现状：`ui.ts:931-934` `KIND_LABEL`（7 项）、`subscribe.ts:308-311` `LABEL`（8 项，多 `base64:'通用'`）、`ui.ts:634-644` `TARGETS`（9 项，多 `''自适应` 与 `clash`/`sb` 两个查询别名，且不含 `base64`）。三份表的键集合已经不同：`base64` 只在 subscribe，`自适应/clash/sb` 只在 UI。
- 为什么是债务：新增/改名一个客户端要改 3 个文件 4 张表；`ui.ts` 那两张还在内联 JS 字符串里，tsc 完全看不见（改名不会报错）。
- 干净做法：在 `store/configs.ts` 建单一元数据表 `KIND_META: Record<ConfigKind, { label; fileBase; ext; query: string[] }>`，把 `subscribe.ts` 的 `LABEL`/`FILE_BASE`/`EXT` 三张表合并进去；UI 通过 `renderUi()` 注入初始 `state.meta`（或 `GET /api/meta`）取标签，`KIND_LABEL`/`TARGETS` 只留"自适应 + 通用"两个 UI 专属项。

**3.2 目标枚举四套**
- 现状：`subscribe.ts:97` `Target`（8 = 7 + base64）、`configs.ts:6` `CONFIG_KINDS`（7）、`clients.ts:296` `Format`（5）、`pipeline.ts:9` `Core`（2）。互转全靠手写三元：`subscribe.ts:398`（`kind === 'mihomo' ? 'mihomo' : 'singbox'`）、`routes/build.ts:69-71`、`router.ts:198-206`。
- 为什么是债务：四份枚举之间没有类型级约束；`pickConfigByCore(env, settings, target)`（`subscribe.ts:450`）能通过 tsc 纯属巧合——是 `target !== 'base64'` 的收窄让 `Target` 恰好等于 `ConfigKind`。任何一处放宽（比如再给 `Target` 加 `'json'`）就静默退化成 `string`。
- 干净做法：以 `ConfigKind` 为唯一源：`type Target = ConfigKind | 'base64'`、`type ClientFormat = Exclude<ConfigKind,'singbox'|'mihomo'>`（喂 `clients.ts:296`）、`type Engine = Extract<ConfigKind,'singbox'|'mihomo'>`（喂 `pipeline.ts:9` 与 `BuildInput.core`→`engine`）。互转只走显式 `toEngine(kind): Engine | null`，返回 null 就让调用方 400，不要 `?:` 兜底。

**3.3 同名去重四处各写一遍 + 一处真死规则**
- 现状：去重有四套实现——`naming.ts:96-103`（`tag 2` 递增）、`clients.ts:398-403`（`${baseName} ${i}` + `renameLine` 回写）、`singbox.ts:40-45` `dedupeTags(reserved)`（从 reserved 起算）、`mihomo.ts` 入组时另算，分隔符与起始值都不同。另外 `naming.ts:35-40` 是**真死数据**：`:6-34` 已含 HK/TW/JP/SG/US/KR 等宽匹配，`:35-40` 又写 `美国|usa`、`韩国|kor`、`日本|jpn`、`香港|hkg`、`新加坡|sgp`、`台湾|twn`，而 `flagOf:87-91` 是顺序 `for`+`return`，后 6 条永远不可达。
- 为什么是债务：去重改一处必漏三处，同一批节点在 singbox/mihomo/Surge 里得到不同后缀（"同一个节点三个名字"）；`:35-40` 让人误以为窄匹配 `hkg` 在生效，其实被宽匹配提前劫持。
- 干净做法：抽 `src/render/unique.ts` 的 `ensureUnique(items, { reserved, sep, from })`，四处改为调用；删 `naming.ts:35-40`，机场代码若要支持就写进 `CODE_RULES`（`:44-75` 已有 `(?![A-Za-z])` 词边界的正确实现）。

**3.4 `TEMPLATE_SKELETONS` 与实际内置生成不一致**
- 现状：`defaults.ts:47-59`。singbox 骨架 = `{log, outbounds:[selector PROXY {all}]}`（无 `dns`/`tun`/`route`），而"无模板"产物 `DEFAULT_SINGBOX` 有全套；mihomo 骨架 rules 只有 `MATCH,PROXY`，`DEFAULT_MIHOMO` 是三条 GEOIP。5 种文本客户端骨架（`:54-58`）与 `clients.ts:437-493` `build()` 的段顺序基本对齐，但 `[General]` 段内容不同（`DEFAULT` 有 `skip-proxy`/`dns-server`，骨架只留 `loglevel`）。
- 为什么是债务：用户点「新建模板」拿到的默认值 ≠ 系统自己的默认产物，两边都叫"默认"；改渲染器不会同步改骨架，长期必然漂移。
- 干净做法：骨架从默认结构派生而不是手写——`singbox: () => JSON.stringify(pruneForSkeleton(DEFAULT_SINGBOX))`、`mihomo: () => toYaml(DEFAULT_MIHOMO)`、5 种文本客户端由 `clients.ts` 导出一个 `skeletonOf(format)`（复用 `build()` 的段拼装，只是把 `lines` 换成占位符）。

## 4. 命名混乱

**4.1 `core` 一个词三种语义**
- 现状：`ConfigEntry.core: ConfigKind`（7 值，`configs.ts:15`）、`BuildInput.core: Core`（2 值，`pipeline.ts:17`）、`pickConfigByCore(core: ConfigKind)`（`subscribe.ts:383-395`，名字叫 core 却收 7 值）、`buildInputFor(config, kind: ConfigKind, …)`（`:397`，参数已经叫 kind 了但内部又收窄成 `core`）。历史上 `core` 只表示 singbox/mihomo，5 种文本客户端进来后语义漂移成"模板类型"。
- 为什么是债务：读者看到 `core: ConfigKind` 会以为只能是 singbox/mihomo，于是 `pickConfigByCore` 里 `config.core === core ? config : null`（`:394`）这种"类型对不上就静默返回 null、上层再报『未绑定』"的补丁式错误处理被当成正常路径。
- 干净做法：`ConfigEntry.core` → `kind: ConfigKind`；`BuildInput.core` → `engine: Engine`；`pickConfigByCore` → `pickBoundConfig(env, settings, kind: ConfigKind)`，类型不符时抛 `ConfigKindMismatchError` 让上层 409 带明确原因，而不是 `return null` 混进"未绑定"。`repo` 内一次性 grep 替换，`core` 这个词只保留在 `Engine`/sing-box 语境。

**4.2 由此产生的真 bug（`/api/build` + 非 singbox/mihomo 模板）**
- 现状：`routes/build.ts:69-75` 把 `config.core`（可能是 `surge`）传给 `buildInputFor`，后者在 `subscribe.ts:398` 把非 mihomo 一律收窄成 `'singbox'`，于是 `:406` 对 `[Proxy]\n{nodes}…` 做 `JSON.parse`。实测返回 400 并把解析器内部文本回显。
- 干净做法：随 §2.2 删除该路由；若保留，`Engine = toEngine(kind)` 为 null 时直接 400 `该模板类型不支持生成 sing-box/mihomo 配置`。

**4.3 `{all}` 占位符一词两引擎**
- 现状：`defaults.ts:17,21`（sing-box 的 `selector/urltest outbounds`）与 `:41`（mihomo 的 `proxies`）共用字面量 `'{all}'`；渲染侧分别由 `singbox.ts:253`（`key === 'all'`）与 mihomo 组解析各自解释。字符串字面量在 3 个文件里散落。
- 干净做法：`src/render/placeholders.ts` 导出 `const GROUP_PLACEHOLDER = '{all}'`（以及 `{nodes}{names}{group}{rules}{wg}` 那五个），两渲染器与 `clients.ts:428-435` 全部 import，禁止字面量。

## 5. 结构：ui.ts 1299 行的拆分方案

**5.1 现状（实测分段）**
- `ui.ts:1-477` 外围 HTML（含 `<style>` 在 `:8-257`，250 行 CSS）；`:478` 起 `<script${n}>`，`:479-1296` 是**818 行**内联 JS（不是 570），`:1297` `</script>`，`:1299` 收尾。
- 为什么是债务：①818 行 JS 在 `String` 模板里，`tsc` **零检查**（改名、拼错、未定义变量都要等浏览器报错）；②全仓唯一的保护是 `tests/ui-script.test.ts:12-15` 的 `new Function(script)`——只验证语法，不验证任何行为；③`esc()`、`fmtBytes()`（`ui.ts:624-632`）、`state` 这些纯函数无法单测；④任何一处引号/反引号写错都会破坏整个页面且没有编译期信号。

**5.2 拆分方案（不引构建工具，Node 直接跑 `.ts`）**
- 新建 `src/server/ui/styles.ts`：`export const STYLES = String.raw\`…\``（把 `:9-257` 原样搬入）。**已实测 CSS 段 0 个反引号、0 个反斜杠**，`String.raw` 是最小改动且无需转义。
- 新建 `src/server/ui/script.ts`：`export const SCRIPT = String.raw\`…\``（把 `:479-1296` 原样搬入）。**已实测 JS 段同样 0 反引号、0 反斜杠**（该文件刻意用 `'…' + …` 拼接、`NL = String.fromCharCode(10)` 就是为了躲模板转义），所以可以直接搬。若以后要写模板字面量，改成 `export const SCRIPT = ['line1','line2'].join('\n')` 的数组形式，永绝转义问题。
- 新建 `src/server/ui/markup.ts`：`:1-7` 的 head + `:258-477` 的 body 两段，导出 `HEAD`/`BODY`。
- `src/server/ui/index.ts`：`renderUi(nonce)` 只做拼接 —— `HEAD + `<style nonce>${STYLES}</style>` + BODY + `<script nonce>${SCRIPT}</script>``。保持现有 `<script nonce>`/`<style nonce>` 形态（CSP 要求 `script-src 'nonce-…'; style-src 'nonce-…'`，见 `router.ts:98-100`）。
- 兼容性：`router.ts:3` 的 `import { renderUi } from './ui.ts'` 改为 `'./ui/index.ts'`；Node 22 的 type stripping 对这四个文件都是纯 `export const` + 模板字面量，无 `enum`/namespace，可直接运行。
- 测试适配：`tests/ui-script.test.ts:7` 的 `/<script nonce="test-nonce">([\s\S]*?)<\/script>/` 仍然成立（输出仍是内联脚本），但建议加两条护栏：`assert.ok(SCRIPT.length > 10000)`（防拆分后导出空串）、`assert.ok(!STYLES.includes('<script'))`（防把 CSS 搬进脚本）。
- 落地顺序（每步都是绿门禁可交付）：① 搬 CSS → ② 搬 script → ③ 拆 markup → ④ 把 `esc`/`fmtBytes`/`fmt` 等纯函数挪到 `ui/format.ts` 并补单测 → ⑤ 给 `ui/` 加 `.js` 类型检查路线（可选：把 `ui/format.ts` 之外的脚本保持无类型，但纯函数部分用真 `.ts`）。
- 顺带修掉的表内重复：`ui.ts:693` 读 `status.bound`、`:716` 用 `bound[kind]` 判"未配置模板"——这是 1.1 双轨的第三个消费者；统一 bindings 后改为 `state.bindings[kind]`，`/api/status` 不再需要 `bound` 字段。

## 6. 测试债

**6.1 `bindAllTemplates` 这类"为了过测试而补的脚手架"**
- 现状：`tests/server.test.ts:39`（`beforeEach` 里调用）、`:42-72` 定义：每个用例前先 `POST /api/configs` 建 7 个模板、再 `PUT /api/settings{bindings}` 绑 7 条 —— **15 次 HTTP 请求**换一个前置条件。`tests/e2e-branches.test.ts:26-51` 的 `bindDefaultTemplates` 是它的逐行复制（连 `TEMPLATE_SKELETONS.surge` 等 5 个 fixture 都一样）。注释（`server.test.ts:41`）自己承认："产品语义：没有绑定模板就不输出配置；测试里先绑好 7 类默认模板。"
- 为什么是债务：①前置条件靠 15 次 HTTP 往返建立，任何一条用例失败都可能是脚手架先坏；②它把 `TEMPLATE_SKELETONS`（新建模板用的骨架）当成"内置默认模板"来用——这正是 §3.4 的语义漂移；③`server.test.ts:178,204` 是全仓**唯一还在写 legacy `singboxConfigId/mihomoConfigId` 的地方**，等于用测试把要删的双轨钉死。
- 干净做法：抽 `tests/helpers/seed.ts`：`seedEnv({ kinds })` 直接 `saveConfig(kv, …)` + `putSettings(kv, { bindings })` 写 store（0 次 HTTP），fixture 用 `tests/fixtures/templates/` 下的独立文件而不是 `TEMPLATE_SKELETONS`；把 `singboxConfigId` 写法统一改成 `bindings`。

**6.2 仍在验证已删行为的用例（应删）**
| 用例 | 验证的已删行为 |
|---|---|
| `tests/server.test.ts:330-352`「未绑定 mihomo 模板时用内置默认结构」 | 内置默认模板出订阅（§2.3：生产不可达） |
| `tests/server.test.ts:140-170`「配置 CRUD 与生成」里的 `/api/build`（`:155`） | 预览接口（§2.2：UI 已无入口） |
| `tests/server.test.ts:313-328`「去重按完整指纹」里的 `/api/build`（`:316`） | 同上；顺带该用例失败时会掩盖"去重"这个仍然有效的断言 |
| `tests/server.test.ts:451-470`「端到端契约」里的 `/api/build` 405 断言（`:453`） | 死路由的方法校验 |
| `tests/e2e-branches.test.ts:147-166`「一键轮换订阅密钥」 | `/api/token`（§2.1：UI 已改走 PUT） |
| `tests/e2e-branches.test.ts:115-121`「构建：configId 缺失 / 内联 YAML / 非法 core」 | `/api/build`（且它测的"非法 core→400"正是 §4.2 的坏路径） |
| `tests/e2e-branches.test.ts:243-261`「模板绑定：按内核互斥，取消后回到内置模板」 | 只断言 legacy `singboxConfigId`；标题里的"回到内置模板"已不是产品行为（取消即 409） |

- 干净做法：上表 7 处删除；其中真正有价值的断言迁到订阅端到端：去重指纹 → `/sub?token=…&sub` 解 base64 计数（`tests/scenario` 已有 `nodes+skipped+truncated` 口径），版本头 → `/sub?token=…&sb` 的 `x-subkit-version`，绑定互斥 → 走 `bindings` 并断言 `/api/status.bound`。

**6.3 `scenario.test.ts:106` 的名字与注释仍用旧语义**
- 现状：`test('每个客户端都可以有自己的模板（Surge 覆盖内置结构）')`，`:129` 注释写「其它客户端不受影响，仍走内置结构」，但断言只是 `toLoon()` 直出——"内置结构"这个词对应的产品路径已经不存在（无模板即 409）。
- 干净做法：改名为 `clientBlocks/renderClientTemplate 占位符替换`，`:129` 改成断言 `pickBoundConfig(env, settings, 'loon') === null`（即走 409），让用例名和被测语义对齐。

**6.4 覆盖缺口（实测确认，应补）**
- 三条空白：①「bindings 绑定后删除模板」的清理逻辑无用例（现存 bug：`ui.ts:990-1000` 只清 legacy id，删完 `bindings[core]` 仍指向不存在的 id，订阅从 409 变 404）；②「`/api/build` + 非 singbox/mihomo 的 configId」无用例（实测 400 且回显 `Unexpected token`，§4.2）；③`targetFromQuery` 两张表是否一致无用例（§1.4 已漂移的 `surf`/`clash.meta`）。
- 干净做法：重构前先补这三条（作为"现状即 bug"的护栏），修完再把它们改成断言新行为。

## 7. 其它（部署 / 文档）

**7.1 `README.md` 仍描述旧行为（逐条）**
| 行 | 现状文字 | 实际行为 |
|---|---|---|
| `:5-14` | 管理页在**根路径**、`/?token=<ADMIN_TOKEN>` 登录、订阅用**路径里的 token** | 管理页在 `/<ADMIN_PATH>`（`router.ts:84-85`），无口令登录；订阅只在 `/sub?token=`（`router.ts:290`） |
| `:29,60,57` | "设 `ADMIN_TOKEN`，`/admin?token=…` 写 cookie"、目录树含"鉴权（auth）"、`npm test # 59 个用例` | `ADMIN_TOKEN` 无读取点（§2.5）、`auth.ts` 已删、现 116 例 |
| `:95-99` | `/api/build`、`/<token>?clash`、`/sub/:id`、`/s/:code` 四条 | 只有 `/sub?token=`；`/api/build` 是死路由；后两条从无实现 |
| `:113,120` | 去重"按 `server:port`" / "按 `type\|server\|port`" | `subscribe.ts:146-165` 用 8 字段指纹（含 uuid/password/method/transport/sni/reality key） |

- 干净做法：重写 README 的「入口 / API / 去重 / 环境变量」四段，并在开头加一句"契约以 `router.ts` 的路由表为准"；把 `TEMPLATE_SKELETONS`→`defaults` 的说明也一并纠正。

**7.2 `wrangler.toml`**
- 现状 `:9-11` 把 `ADMIN_PATH = "panel"` 与 `TRUST_PROXY = "1"` 明文提交（等于把管理入口写进公开仓库，clone 即知 `https://<域名>/panel` 能换到 `subkit_panel` cookie），`RATE_LIMIT_*` 三个已实现变量（`router.ts:29-33`）无示例。→ 做法：两者改 `wrangler secret put`（或 CI 注入），仓库只留注释占位；补 `RATE_LIMIT_SUB/ADMIN/WINDOW` 注释。

**7.3 四份适配器重复同一份 env 映射**
- 现状：`worker.ts:5-16`、`dev-server.ts:39-47`、`api/index.ts:45-55` 各写一遍"宿主 env → `Env`"，字段集合三处不一致（`dev-server` 少 `TG_*`，`worker` 内联了一份 `Env` 的影子定义），且都在透传已死的 `ADMIN_TOKEN`。→ 做法：`env.ts` 增加 `toEnv(raw, kv): Env`，三入口各 1 行调用，`worker.ts` 删影子类型改 `import type { Env }`。

**7.4 `docs/review/` 34 份报告已自相矛盾**
- 现状：`SUMMARY.md:229,261` 写"新增 `src/server/auth.ts`/`tests/auth.test.ts`"，`:319,610` 又写"删除 `src/server/auth.ts`（已移除）"；`:464` 仍描述 `POST /api/token {kind}`（`kind` 已被忽略）；`r16-code.md` 的 pin 是 `2fd52a7`，行号与 `f121bd9` 全面错位（`src` 6215 → 6824 行）。→ 做法：加 `docs/review/README.md` 索引并标注每条结论的 commit，明示"历史归档，勿按行号引用"；以 `rf-arch.md` 为唯一当前基线。

## 8. 结论：重构优先级最高的 5 件事

1. **删掉 `/api/build` 这条死路由，连带清掉它的三个附庸**：`routes/build.ts` 整个文件、`settings.defaultVersion`、`buildInputFor` 里的 `DEFAULT_SINGBOX` 兜底（以及只在测试/脚本里活的 `DEFAULT_MIHOMO` 别名）。一条已下线的产品路由正拖着 3 处死默认值和 7 个把假行为当契约的用例，是"债务复利"最高的一处。
2. **把 `bindings` 做成唯一真相，一次删掉双轨**：`Settings` 去掉 `singboxConfigId`/`mihomoConfigId`，在 `getSettings()` 做一次 legacy→bindings 迁移，随后删掉 `router.ts:228-232`、`subscribe.ts:389-390`、`ui.ts:936-939/974/990` 四处回退分支——顺手修掉"删除 bindings 绑定的模板后订阅变 404"这个现在就在发生的 bug。
3. **枚举与标签收敛到 `ConfigKind` 单一来源**：`Target = ConfigKind | 'base64'`、`ClientFormat = Exclude<…>`、`Engine = Extract<…>`，`KIND_META` 一张表吃掉 `LABEL`/`FILE_BASE`/`EXT`/`KIND_LABEL`/`TARGETS` 五张表，同时把 `core → kind/engine` 改名，让 `pickConfigByCore` 的类型不符不再"静默返回 null"。
4. **拆 `ui.ts`：`ui/styles.ts` + `ui/script.ts` + `ui/markup.ts` + `ui/index.ts`**。818 行 JS 搬出模板字符串后才有资格谈类型与单测（CSS/JS 两段实测 0 反引号 0 反斜杠，`String.raw` 可直接搬、零转义），`renderUi` 退化成四段拼接。
5. **测试先立护栏再动刀**：抽 `tests/helpers/seed.ts` 取代 `bindAllTemplates`/`bindDefaultTemplates` 那 15 次 HTTP 脚手架，删掉 7 处验证已删行为的用例，并补 3 条现状即 bug 的护栏（bindings 删除清理、`/api/build`+文本模板、`targetFromQuery` 两表一致性）；每步都要求 `tsc` exit 0 + 116 例全绿后再进下一步。

这些债务不是并列关系：**第 1、2 项是"删掉不存在的东西"，改完代码量净减、风险最低、收益立刻可见**，应当作为第一轮独立发版；**第 3、5 项互为前提**——不统一枚举就没法安全地删测试，不删测试也没法确认枚举改对了。**第 4 项是唯一"只是搬文件"的机械工作，可以并行交给不碰业务逻辑的人做**，但它必须排在前两项之后，否则会把马上要删的代码一起搬进新文件，白搬一次。做完这五件，`src/**` 才第一次具备"读一遍就能确信没有补丁"的性质，之后再加任何功能都不会长出第六份重复表。
