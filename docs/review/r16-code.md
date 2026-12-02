# r16 · 代码质量与结构复核（残留与重复）

范围 `src/**`（只读）。工作目录 `/Users/xiangchengjie/DSH/subkit`。日期 2026-12-02。

## 0. 基线（pin）

- **commit**：`ca5cbef4` 起，复核中途被 `2fd52a7`「统一伪装/订阅错误响应头，清理未使用 import」覆盖 → **final pin `2fd52a71667fc32736fc91a5b7b49ac69fca8a3e`**。该 commit 在我读完 `router.ts` 后落地（改 `router.ts` 14 行、`subscribe.ts` 2 行），恰好修掉初稿两条（`ADMIN_COOKIE` 空 import、与 `textError()` 并列的裸 `new Response('…',{status})`）；**下文行号与结论均已按 2fd52a7 重核**。
- **`src/**` sha256**：@2fd52a7 = `04a077176aae5d12b90ef088c03c5312914596fa30181ce42d44cbd4e84a87a4`（@ca5cbef4 = `e1116ccd…5fd3aa4`）。复现：`find src -name '*.ts' | sort | xargs shasum -a 256 | shasum -a 256`
- **工作区**：`git status --porcelain` → 仅 `M docs/review/r16-code.md`、`?? docs/review/r16-ui.md`（另一 reviewer 产物）、`?? docs/screenshots/r16/`；`src/**` 无未提交改动。
- **规模**：45 个 `.ts`，6215 行。`ui.ts` 1033 / `subscribe.ts` 500 / `clients.ts` 488 / `router.ts` 339。

## 1. 门禁结果：三道全绿
```
$ node --test tests/*.test.ts   → tests 110 / pass 110 / fail 0    (exit 0)
$ npx tsc --noEmit              → 无输出                            (exit 0)
$ node scripts/parity.ts        → 一致 20/20                        (exit 0)
```
额外跑 `--experimental-test-coverage`：全仓 **行 90.76% / 分支 70.02% / 函数 91.88%**。它比"绿"更能定位残留——`status.ts` 的 `saveUserinfo`/`readUserinfo` 逐行未覆盖（P2-4），证明是真死代码而非漏测。

## 2. 重复代码 / 重复路由

**正向结论**：`router.ts` 的 9 个 `path === '/api/…'` 各只出现 1 次（`grep -o "path === '/api[^']*'" | sort | uniq -c` 全为 1）；`serveSubscription`（`subscribe.ts:408`）与 `maskPage`（`:84`）各仅 1 处定义；`ui.ts` 的 12 个 `function` 无重名。重复只在下面两处。

### P1-1 router.ts 与 subscribe.ts 各存一份同值常量，router 侧是纯死代码（并含 26 行空白残留）
`src/server/router.ts:20`、`:326` 对照 `src/server/subscribe.ts:30-31`
```
$ grep -n "URI_RE\|WILDCARD_DNS" src/server/router.ts src/server/subscribe.ts
router.ts:20:    const URI_RE = /^[a-z][a-z0-9+.-]*:\/\//i;                ← 仅定义
router.ts:326:   const WILDCARD_DNS = /(nip\.io|…|localtest\.me)$/i;       ← 仅定义
subscribe.ts:30: const WILDCARD_DNS = /(nip\.io|…|localtest\.me)$/i;       ← :117 使用
subscribe.ts:31: const URI_RE = /^[a-z][a-z0-9+.-]*:\/\//i;                ← :289 使用
```
正则**逐字符相同**，router 侧两处各只有 1 次出现（即定义处），`tsc --noUnusedLocals` 亦报 TS6133：这是把域名/URI 判定从 router 搬到 subscribe 的搬移残留，一份在用一份空转。危害是"改一处漏一处"——动 `WILDCARD_DNS` 白名单时易只改 subscribe 而误以为 router 生效。同批搬移还留下 3 处 ≥3 行空洞（`:16-19`、`:21-36` 十六行正卡在 `URI_RE` 之后、`:85-90`），全文 50 行纯空白 / 339 行（14.7%）。**建议**：删 `:20`、`:326` 并压掉三段空洞；若需复用则在 `subscribe.ts` 顶部 `export`（或新建 `server/targets.ts`）供 router import。

### P1-2 429 限流响应块两份逐字节相同，且绕开 `http.ts` 统一出口（附 302 / retry-after 不齐）
`src/server/router.ts:105-108` 与 `:265-268`
```
$ diff <(sed -n '105,108p' r.ts | sed 's/^ *//') <(sed -n '265,268p' r.ts | sed 's/^ *//')  → 无差异
两处头部字面量完全一致：'retry-after':'60', 'cache-control':'no-store', 'x-content-type-options':'nosniff'
```
这是 `src/server/` 里**仅剩的两个裸 `new Response(` 文本响应**（`grep -rn "new Response('" src/server/` → 2 条，都在此）。`http.ts` 的 `json()`/`textError()`/`methodNotAllowed()` 已统一保证 4xx/5xx 的 `no-store`+`nosniff`（核对无误：401/403/404/405/422 全覆盖，`build.ts`/`configs.ts` 无裸写）；限流这条独立拷贝一份，一旦有人改 `textError` 的缓存策略就会漏掉 429。同批两处边角不齐：`retry-after` 写死 `'60'` 而 `:50` 的窗口可配（`RATE_LIMIT_WINDOW=30` 时客户端多等一倍）；`:113` 的 302 缺 `nosniff`、`:282` 的 `Response.redirect` 完全无头部。**建议**：`http.ts` 增 `tooManyRequests(retryAfter?)`（由 `limits.windowMs/1000` 计算）与 `redirectTo(location, extra)`；之后 `src/server/` 再无裸文本 `Response`，可用一条 grep 做 CI 断言。

## 3. 死代码

`grep -rn "TODO\|FIXME\|XXX\|HACK" src/` → **0 处**；无"永远为真"的判断。

### P2-3 `tsc` 门禁对未使用符号完全失明，已积累 11 处
`tsconfig.json` 未开 `noUnusedLocals` / `noUnusedParameters`
```
$ npx tsc --noEmit                                                   → exit 0（全绿）
$ npx tsc --noEmit --noUnusedLocals --noUnusedParameters | grep -c "error TS"  → 11
anubis.ts(58,3) 'ch' / wg.ts(2,19) 'parseQuery' / clients.ts(7,7) 'quoteName' / clients.ts(338,9) 'peer'
router.ts(1,22) 'KV' / router.ts(11,1) 'build' / router.ts(20,7) 'URI_RE' / router.ts(326,7) 'WILDCARD_DNS'
status.ts(63,7) 'host' / subscribe.ts(84,36) 'url'(形参) / subscribe.ts(416,25) 'userinfo'
```
脚本化编辑最典型的沉淀物：`router.ts:11` 的 `import { build }` 与 `:1` 的 `type KV` 都是逻辑下沉到 `subscribe.ts`/`routes/*` 后的空 import。**门禁全绿是因为门禁没开这一项**——比 11 处残留更值得修的是这个盲区。**建议**：`tsconfig.json` 加 `"noUnusedLocals": true, "noUnusedParameters": true`，11 处一次清零（保留形参加 `_` 前缀），此后 CI 自动挡住同类残留。

### P2-4 `readUserinfo` / `saveUserinfo` 整链是死代码，且 `userinfo` 在订阅出口被静默丢弃
`src/server/status.ts:28`、`:38`；`src/server/subscribe.ts:416`、`:446`
```
$ grep -rn "saveUserinfo\|readUserinfo" src/ tests/ scripts/ api/
status.ts:28:export async function saveUserinfo(...)   ← 仅定义，无调用点
status.ts:38:export async function readUserinfo(...)   ← 仅定义，无调用点
覆盖率印证：status.ts 未覆盖行 = 29-36（saveUserinfo 全体）、39-45（readUserinfo 全体）
```
咬合点是 `subscribe.ts:416`：`const { nodes, links, userinfo, dropped } = await collectNodes(…)`，`userinfo` 解构后再无引用（TS6133 亦确认）；`subscription-userinfo` 头改由 `userinfoOf(settings)` 提供（`:446`，注释写明"只展示面板里手动配置的流量"）。即**上游订阅源的真实流量被采集、解析，然后为 0 个消费者服务**——是有意设计还是重构断链，代码里没有结论，是最需 owner 拍板的一条。**建议**：二选一。(a) 确为设计 → 删两个函数（连带无人用的 `Userinfo`/`USERINFO_KEY`），并从 `:416` 解构去掉 `userinfo`；(b) 本意是对外透出 → 在 `:446` 合并 `userinfo` 与 `userinfoOf(settings)` 并补测试。两条路都会抬升 `status.ts` 覆盖率。

## 4. 编辑残留（脚本化修改的指纹）

### P2-5 `subscribe.ts` 三处残留：`await await` ×2、写后即弃的 header、4 段同构日志块 + 手写三元链
`src/server/subscribe.ts:467`、`:481`、`:461/465`、`:419/467/481/490`、`:471-476`
```
$ grep -rn "await await" src/
subscribe.ts:467:    await await recordRequest({ ...logBase, at: …, nodes: list.length, … }, env.KV);
subscribe.ts:481:    await await recordRequest({ ...logBase, at: …, nodes: ok, … }, env.KV);
        ↑ 语法合法（await 一个已 await 的值）、运行期无害，但同文件 :490 是正常单 await
:461    headers['x-subkit-skipped'] = '0';
:465    headers['x-subkit-skipped'] = String(Math.max(0, named.length - list.length));  ← 必执行
```
`:461` 的 `'0'` 在任何路径上都到不了响应，属无效赋值，还会让人误以为 base64 分支不做跳过统计。同函数内 4 处 `recordRequest`（`:419/467/481/490`）都把 `at:`/`ms:` 现算、`skipped: Math.max(0, named.length - X)` 这条不变式抄 3 遍；紧接着 `:471-476` 是 5 个客户端的手写三元链，与 `render/clients.ts` 的 `supportedCount` 各自维护同一份 `surge|quanx|loon|surfboard|quantumult` 清单，靠人肉同步。**建议**：去掉两处重复 `await`、删 `:461`；抽 `logSubscription(logBase, started, nodes, total, kv)` 替换 4 处；客户端派发改 `Record<ClientTarget, (nodes, group) => string>` 表驱动，与 `supportedCount` 共用一张表。均为零风险清理，建议与 P1-1 同批提交。

## 5. 类型安全

全仓 `grep -rn "as any" src/` → **0 处**（`index.ts:7` 的 `import * as anytls` 是误匹配）。逃逸集中在 9 处 `as unknown as` / `as never`。

### P2-6 三处 `as never` 关掉模板→构建整链校验；`detect.ts` 两条同类支路一条消毒一条不消毒
`subscribe.ts:402`、`:403`、`pipeline.ts:61`；`fetch/detect.ts:79` vs `:93`
```
subscribe.ts:402  ? (parseYaml(tpl) as never)      :403  : (DEFAULT_MIHOMO as never)
pipeline.ts:61    yaml: toYaml(config as never)
detect.ts:79      .map((o) => o as unknown as ProxyNode);               ← 数组形态：未消毒、无 .filter 兜底
detect.ts:93      .map((o) => sanitizeNode(o as unknown as ProxyNode))  ← outbounds 形态：过消毒
```
`as never` 可赋给任意类型 = 此处不检查。它出现在**用户上传 YAML 模板**（`config.content`）流进渲染器的路径上：`parseYaml` 返回 `unknown`，断成 `never` 后 `buildMihomo()`/`toYaml()` 入参形同 `any`；当前不会崩（`render*.test.ts` 覆盖主形态），但模板结构漂移（`proxies` 变对象、`proxy-groups` 缺 `name`）时 tsc 不预警，只能靠运行期 500。`detect.ts` 两条支路把**外部下载 JSON** 断成 `ProxyNode`，一条消毒一条放行——`:79` 可让 `server_port:"1e5"`、`server:[]` 脏值流到渲染器（`render/*.ts` 大量 `String()/Number()` 直拼）。**附**：`ss.ts:178-179` 是全仓**唯一**相邻重复行（`awk 'prev==$0'` 扫 `src/**` 只此一处），幂等无害但是编辑指纹；同文件 `:57` 用 `server: null as unknown as string` 造占位符（`:178` 的 `String(node.server ?? '')` 会归一成 `''`，功能安全，但破坏 `ProxyNode.server: string` 契约）。`anubis.ts:50` 的 `getSetCookie` 探测属合理用法，保留。**建议**：`MihomoTemplate` 定义为 `Record<string, unknown>`，在 `buildMihomo()` 入口做一次带友好报错的结构断言，删掉三个 `as never`；`detect.ts:79` 改成与 `:93` 完全对称、两支路抽成内部 `toNodes(rows)`；删 `ss.ts:179`，`:57` 改 `server: ''`。

## 6. 状态与并发
```
$ grep -rn "^let \|^const .*= new Map\|^const .*= new Set" src/
router.ts:37 const hits（限流计数）     router.ts:38 let trustProxy ← 请求级配置进模块级
router.ts:40 let limits ← 同上          subscribe.ts:40 const dnsCache（无上限）
util.ts:3 let seq（命名计数器）          status.ts:141 let lastPersist（日志节流）
subfetch.ts:30 const uaCache（>500 clear）  store/kv.ts:81 const locks（按 key 自清理）
ui.ts:495/651/992 state / lastFocused / manualTimer（浏览器内联脚本，非 Workers）
```
### P2-7 限流状态是 isolate 本地 Map 且 `hits.clear()` 可被反向利用；`trustProxy`/`limits` 把请求级配置写进模块作用域
`src/server/router.ts:37`、`:54-64`、`:92-93`
```
:58   if (hits.size > 5000) hits.clear();
:92   trustProxy = String(env.TRUST_PROXY ?? '') === '1';
:93   applyLimits(env);                            // 重新赋值模块级 limits
:97   const adminHashValue = await adminHash(env);  // ← 在此让出，另一请求可重入改写上面两个值
:54   function rateLimited(key, limit, windowMs = limits.windowMs)   // 默认参数在调用时读模块级 limits
```
三个独立问题：(1) `hits` 活在单个 isolate，多 isolate/多 colo 各算各的 → 实际允许速率 ≈ `limit × 活跃 isolate 数`，分布式刷取基本不受约束；(2) 攻击者用 5001 个互不相同 key 打一轮即触发 `hits.clear()`，**所有**受限窗口计数归零后立刻全速——"一个请求换掉全部限流状态"；(3) `route()` 一进来就改模块级 `trustProxy`/`limits` 并随即 `await`，同 isolate 另一请求可在窗口内重入改写，使 `clientIp()`/`rateLimited()` 读到别的请求的值——当前没暴露 bug 只因同 isolate 的 `env` 恒定，属"靠环境恰好不变"而非"靠结构正确"。另 `clientIp()` 在默认 `TRUST_PROXY=0` 下恒返回 `'local'`（所有访客共用一个桶），开启后则完全信任客户端可写的 `cf-connecting-ip`/`x-real-ip`/`x-forwarded-for`。**建议**：`trustProxy`/`limits` 改为 `route()` 局部变量显式下传（`rateLimited` 已有第三形参，去掉默认值即可）；`hits.clear()` 改为按 `ts` 淘汰过期项；要真正全局限流需迁 Durable Object 或带 TTL 的 KV（结构性改动，建议另开任务）。

### P3-8 `dnsCache` 无上限无淘汰；`recordRequest` 的 5s 节流直接丢日志
`subscribe.ts:40-42`、`status.ts:141-150`
```
subscribe.ts:40  const dnsCache = new Map<string, { private: boolean; ts: number }>();
subscribe.ts:41  const DNS_TTL = 10 * 60 * 1000;   // 只判 TTL 不删条目 → hostname 不重复则无界增长
status.ts:148    if (Date.now() - lastPersist < PERSIST_INTERVAL_MS) return;   // 直接 return，不落盘
```
`dnsCache` 与 `uaCache`/`hits` 的差别在于**只有它没有容量纪律**：TTL 只决定"是否复用"，条目永不删除，投喂随机 hostname 即可让单 isolate 内存线性上涨。`recordRequest` 的节流是"5 秒窗口内除首条外全部丢弃"，且 `lastPersist` 是 isolate 本地量 → N 个 isolate 有 N 份窗口，日志既不完整也不可预期（`status.ts` 分支覆盖仅 57.45% 与此相关）。**建议**：`dnsCache` 加与 `hits` 同款 `if (size > 500) clear()`；`recordRequest` 把"丢弃"改成"合并写"，或明确记录丢日志为可接受行为。`ui.ts` 的 `state`/`lastFocused`/`manualTimer` 属浏览器侧，不受 Workers 并发影响，`lastFocused` 是标准焦点还原写法，**无需处理**。

## 7. 可维护性

### P2-9 `ui.ts` 单体 1033 行：460 行 HTML/CSS + 573 行字符串内联脚本，脚本无法被类型检查（附 `.grid2` 重复声明）
```
行   1-215  <style>（215 行 CSS）        行 216-460  HTML 骨架（245 行）
行 461-1031 <script>（573 行 JS，包在模板字符串里）   行 1  export function renderUi(nonce='')  ← 唯一导出
$ grep -n "^\.grid2" src/server/ui.ts
169:.grid2{display:grid;grid-template-columns:1fr 1fr;gap:14px}
195:.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}   ← 后者生效，14px 静默失效
```
573 行 JS 是**字符串字面量**，`tsc` 完全看不见；唯一护栏是 `tests/ui-script.test.ts` 的 `new Function(script)` 语法检查——拼错属性名、调错签名、`await` 丢错位置，门禁都不会响，只有打开页面点一下才发现。行数已是 `router.ts`(339) 的三倍。CSS 侧 `:169`/`:195` 是唯一一处真重复（其余 `.urls .row`、`aside nav button` 等多次出现都在 `@media` 块内，属响应式覆写）。**建议**（按性价比）：① 把 573 行脚本抽到 `src/server/ui/app.js`，`renderUi()` 只做拼接，`ui-script.test.ts` 改读该文件做 `new Function` 检查 → 1033 行降到 ~460 行，行为不变；② 给脚本加 `@ts-check`（或改 `.ts` 纳入 `tsconfig.include`）换取类型检查；③ 删 `:195`、把 `gap:12px` 并入 `:169`。`router.ts` 结构（9 条路由顺序判断）本身清晰，**不必为拆而拆**；若要减负，优先把 `:277-321` 伪装三态（redirect/proxy/nginx）整体移到 `server/mask.ts`，router 只留一行委派。

## 8. 测试覆盖与门禁

### P3-10 覆盖率 90.76%/70.02% 已不错，但 `TRUST_PROXY` 取值逻辑零覆盖，两种高占比协议偏弱
`src/server/router.ts:70-80`（覆盖率报告标注未覆盖行含 `72-78`）
```
72-78:  if (trustProxy) { cf='cf-connecting-ip'; real='x-real-ip'; xff='x-forwarded-for' }  ← 全未覆盖
:243-244  /api/sources 非 GET/PUT → 405        :274-275  未知 /api/* → 404 兜底        ← 均未覆盖
```
`clientIp()` 是限流分桶唯一输入，`TRUST_PROXY=1` 下完全采信三个客户端可写头，却无任何测试（测试 env 均不设 `TRUST_PROXY`，恒走 `'local'`）→ P2-7 里"伪造头换 key"的风险方向既未被验证也未被否定。其余观察：110 用例/15 文件粒度健康，`e2e-branches`/`failure-paths` 已覆盖伪装三态与上游失败（故 `router.ts:280-321` 无未覆盖行）；最弱处都有原因——`fetch/subfetch.ts` **行 64.86%/分支 30.77%**（未覆盖 `124-165` 正是 UA 轮换 + anubis 挑战重试这条最关键链路）、`parsers/vmess.ts` 50.63%、`parsers/ss.ts` 66.97%、`socks.ts` 74.60%，而 vmess/ss 恰是订阅里占比最高的两种协议；`scripts/parity.ts` 是 20 条固定样本对照，样本小但方向对，是唯一拦"渲染字段漂移"的门禁，建议随 P2-5 的表驱动一起扩样本。**建议**：补 3 条小测试即可消掉最有价值的缺口——(1) `TRUST_PROXY=1` 下带 `cf-connecting-ip` / `x-forwarded-for` 的两请求应分属不同限流桶；(2) 未知 `/api/nope` → 404；(3) `ss` 的 shadow-tls 与 `vmess` 的 `aid` 分支各 1 条。均属改一行断言级别，不涉及重构。

## 结论

**没有 P0**：三道门禁（110/110、tsc、parity 20/20）在 `2fd52a7` 上全绿，`as any` 为 0，无 TODO/FIXME，路由与 `ui.ts` 函数均无重复定义，错误响应的 `no-store`/`nosniff` 已由 `http.ts` 统一保证。**仍有 2 条 P1**，都是"同一事实存在两份"的残留：`router.ts:20/326` 的死常量+26 行空白（P1-1）与重复的 429 块（P1-2），各约 10 行改动、零风险，建议与 P2-3 的 `noUnusedLocals` 开关同批提交，可一次性锁死这类残留。P2 里唯二需要 owner 决策的是 `status.ts` 流量链是否该复活（P2-4）与限流是否要跨 isolate 全局化（P2-7），其余均为可直接清理的债务，不影响当前功能正确性。
