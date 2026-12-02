# 管理界面 UI/UX 复审（r13-ui）

审查对象：`src/server/ui.ts`（603 行内联 SPA）、`src/server/router.ts` 的 `/?token=` 登录、`/api/*` 契约与 CSP。
运行方式：`PORT=8898 DATA_DIR=/tmp/ui13 ADMIN_TOKEN=adm node src/dev-server.ts` → `http://127.0.0.1:8898/?token=adm`（302 到 `/`）。
视口：1440×900 / 768×1024 / 390×844，全部结论用 Playwright 实测，截图存 `docs/screenshots/r13/`。

## 覆盖清单

实测环境：`PORT=8898 DATA_DIR=/tmp/ui13 ADMIN_TOKEN=adm`，登录 `/?token=adm` → **302 到 `/`**，回写 `subkit_admin`（HttpOnly/SameSite=Lax/Max-Age=604800），后续 `/api/*` 全部 200。首次加载 3 个视图**零 console 报错、零 CSP 违规**。

| # | 待查点 | 结论 | 条目 |
|---|---|---|---|
| 1 | 首次可用性 | 登录 302 正常，三视图均渲染；无 JS 报错、无 CSP 拦截 | — |
| 2 | 设置页 | 12 个字段（访问 3 / 命名 3 / 流量 3 / 伪装 2 / 默认版本 1）；「分组名」对 sing-box/mihomo 完全失效；清空密码=静默轮换 | P1-1、P2-3 |
| 3 | 订阅页 | 粘贴/保存/预览/开关/复制/访客链接均可用；`/<token>?clash`、`?sb`、`?sub` 与后端路由一致（均 200、`x-subkit-version` 命中） | P1-2 |
| 4 | 模板页 | 新建/编辑/删除/绑定/使用中标签/删除自动解绑全部通过；版本列对 mihomo 为「-」 | P2-6、P3-10 |
| 5 | 响应式 | 390 与 768 **均无横向溢出**（r7 的 `.bind` 溢出已修）；但面板高度规则被 flex 覆盖、触控区 21px | P2-9 |
| 6 | 可访问性 | label 关联、对比度（5.7–16:1）已达标；开关焦点不可见、4 个「复制」同名、0 个 aria-live | P2-7、P2-8 |
| 7 | 一致性 | 「配置/模板」两套叫法并存；空态无 CTA；失败反馈只覆盖一半路径 | P2-5、P3-10 |
| 8 | 安全 | CSP 严格 nonce、**无 unsafe-inline**、无内联 `style=`/`onclick=`；innerHTML 拼接点均 `esc()` 除 `data-id` | P3-10 |

## 问题清单

### P1-1 清空「主密码/访客密码」即静默轮换 token，全部已分发订阅地址立刻 404，界面只说「已保存」

**位置**：`src/server/ui.ts:482-500`（`#save-settings` 全量 PUT）、`src/store/settings.ts:90-91`（`str(input.token) ?? cur.token`，空串是合法 string）、`src/store/settings.ts:113-114`（enabled 时重新 `newId`）

**现象**：设置页把 token 当成普通文本框，保存时**整体覆盖**。作者清空输入框（或首屏 `GET /api/settings` 失败后字段为空）再点保存，服务端把空串当新 token，随后因 `enabled` 为真静默生成一个新 token —— 旧订阅地址立即失效，客户端全部拉不到配置。整个过程只有 1.5s 的「已保存」，无二次确认、无「旧链接将失效」提示、无回显新 token。同一路径也允许把主密码改成任意值（如 `a`），等于把订阅入口降级为弱路径。

**证据**：Playwright 驱动 UI 把 `#set-token` 清空后保存 —— 前 `token=yw7s870mvht8` → 后 `token=vmdu98nua8nl`，`#set-msg` 文案 `已保存`，`GET /yw7s870mvht8?sb` 返回 **404**；清空访客密码同样从 `8mgdab0em5` → `9sizdntub5`。

**建议**：token 改为「只读展示 + 单独『重置』按钮（带确认）」；`putSettings` 对 `token === ''` 视为「保持原值」而不是写入空串；保存成功后在订阅页高亮「地址已变更，请重新分发」。

### P1-2 「预览」不是真实订阅的镜像：固定 singbox、忽略「默认版本」与 mihomo 绑定；失败后状态条永久停在「...」

**位置**：`src/server/ui.ts:439-457`（`#preview` 只发 `{sources}`，不带 core/configId）、`src/server/routes/build.ts:31-36`、`src/server/subscribe.ts:368`（真实订阅用 `config?.version || settings.defaultVersion`）

**现象**：预览按钮没有内核切换，`/api/build` 在 `core` 缺省时永远走 `singboxConfigId`，版本回落到硬编码 `1.15`。于是「设置 → 默认版本」和「模板 → mihomo 绑定」都不会体现在预览里：用户按预览验收的是 A，真实分发出去的是 B。另外预览失败分支不清 `#stats`，`...` 会一直挂在「节点」卡头（截图中可见「节点 ...」）。

**证据**：只绑定 mihomo 模板 + 默认版本 1.13，`POST /api/build {sources}` → `{"core":"singbox","version":"1.15"}`；而真实订阅 `GET /<token>?sb` 响应头 `x-subkit-version: 1.13`、`?clash` 返回的是 mihomo YAML。失败态：`statsAfterFail: "..."`、`preClassAfterFail: ""`（无错误样式），见 `docs/screenshots/r13/r13-subs-768.png` 卡头「节点 ...」。

**建议**：预览加「内核」下拉（默认跟随已绑定模板），把 `core/configId` 传给 `/api/build`，版本取 `settings.defaultVersion`；失败时 `stats=''` 并复用 `setOut(msg, true)`。

### P2-3 「分组名」对 sing-box / mihomo 完全无效，是一个看起来能改、实际改不动的字段

**位置**：`src/server/ui.ts:272`（`#set-group`）、`src/server/subscribe.ts:332` 与 `:370`（`group` 只传给 `toSurge/toQuanX/toLoon/...`，`buildInputFor(config,target,named,version)` 不带 `groupName`）、`src/server/subscribe.ts:295`、`src/pipeline.ts:46`（`input.groupName ?? 'main'`）

**现象**：设置页把它写成通用项「分组名」，占位符 `PROXY`，但只有 surge/loon/quanx/surfboard/quantumult 五个「客户端格式」出口会用；两个主内核的分组名取自模板本身（`DEFAULT_SINGBOX`/`DEFAULT_MIHOMO` 里写死 `PROXY`/`AUTO`）。改了以后订阅产物看不出任何变化，属于「已失去意义」的字段。

**证据**：设置 `groupName=NODES` 后 `GET /<token>?sb` → outbounds 仍是 `PROXY(selector)/AUTO(urltest)`；`?clash` → `proxy-groups: PROXY/AUTO`。仅 `?surge` 等格式受影响。

**建议**：文案改为「分组名（仅 surge/loon/quanx 等客户端格式）」并放到这些格式的说明里；或让 `buildInputFor` 透传 `groupName` 并让内核渲染优先用它，二者取其一，别留半生效字段。

### P2-4 「节点命名」三个开关塌成竖排，整行 1018px 都可点，易误触

**位置**：`src/server/ui.ts:277`（`<div class="bar bar-lg">`）、`src/server/ui.ts:110`/`:122`（只剩 `.bar-lg{gap:18px}`，`.bar` 这个类在 CSS 里已不存在）

**现象**：改工具类时把 `.bar{display:flex;...}` 删了只剩 `.bar-lg{gap:18px}`。`gap` 只对 flex/grid 生效，`display:block` 的 `div` 下三个 `.check`（`display:flex`）各自独占一行、宽度撑满整行 —— 复选框标签把「国旗 emoji / 序号前缀 / 按名称排序」竖排三行，且因为 `<label>` 全宽，点右半屏空白也会切换勾选，误操作风险高。视觉上明显与「流量显示」的 `grid2` 两列风格断裂。

**证据**：`getComputedStyle(.bar.bar-lg).display === "block"`；三个子元素 `y=282/301/320`（逐行堆叠）、`w=1018`；见 `docs/screenshots/r13/r13-settings-1440.png`。

**建议**：补回 `.bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}`（或直接用 `grid2`/`.check{width:auto}` 让 label 收缩），label 只包住 `input+文本`，不要占满整行。

### P2-5 失败反馈只覆盖一半路径：加载/预览/设置保存走裸 fetch，只有 console 报错；错误原因被丢弃

**位置**：`src/server/ui.ts:439`（`#preview`）、`:465`（`loadSettings`）、`:482`（`#save-settings` → `:497` 文案）、`:502`（`loadConfigs`）、`:412`（`loadSubs`）、`:558`（`openEditor`）—— 均未包 `api()`

**现象**：r7 加了 `api()` 包装，但只包了 `#save`/`#enabled`/`#save-bind`/删除/`#edit-save`。剩下的读接口与两个写接口仍是裸 `fetch`：网络断/5xx 时 Promise 直接 reject，处理函数中断，页面**无任何提示**（只有 console 里一条未捕获错误），用户以为「点过了就是成功了」。此外 `#save-settings` 用 `data.ok ? '已保存' : '保存失败'` 生成文案，把服务端的 `message` 丢掉 —— 非法 `mask.target` 时用户只知道失败、不知道该改什么。

**证据**：`window.fetch = () => Promise.reject()` 后逐项点击，console 得到 4 条未捕获栈：`HTMLButtonElement.<anonymous> (/:441)`（预览）、`loadSettings (/:464)`、`<anonymous> (/:491)`、`loadConfigs (/:501)`，而页面 toast/`#set-msg` 无对应提示（`setMsg: ""`）。另把 `mask.target` 设为 `http://127.0.0.1/x` 保存 → 接口 400 `{"message":"mask.target 只能是公网 http(s) 地址"}`，UI 仅显示「保存失败」。

**建议**：全部改用 `api()`；`#save-settings` 失败时 toast `data.message`；给 `loadSettings/loadConfigs/loadSubs` 加空态兜底（读取失败时显示「加载失败，重试」而不是保留旧值）。

### P2-6 删除确认缺模板名：`data-name` 从未输出，弹窗字面显示「该模板」

**位置**：`src/server/ui.ts:517`（按钮只输出 `data-edit`/`data-del`）、`src/server/ui.ts:523`（`const label = b.dataset.name || '该模板'`）

**现象**：删除使用中模板时会弹「「该模板」正在使用中，删除后订阅会失效，继续？」—— 书名号里就是占位符本身，读者会以为界面坏了。`data-name` 在列表渲染时没写，`title`/`aria-label` 也没有，所以两个模板、四个按钮（编辑/删除 × 行）在无障碍树上完全无法区分哪一行。

**证据**：`delBtn.dataset.name === undefined`、`title=""`、`aria-label=null`；`confirms: ["「该模板」正在使用中，删除后订阅会失效，继续？"]`。

**建议**：渲染时补 `data-name="'+esc(c.name)+'"`，并把 `aria-label` 写成「删除模板 sb 模板甲」；确认框改为 `confirm('删除「'+name+'」？')`。

### P2-7 「未开启」是默认首屏，但失效态地址对比度只有 2.85:1；390 下 token 被截断

**位置**：`src/server/ui.ts:71`（`.urls .v{color:var(--text-2)}`）+ `:73`（`.urls .row.off .v{color:var(--text-3);opacity:.6}`）、`:374-389`（`renderLinks` 给四行统一加 `.off`）

**现象**：新装/关闭订阅时整块地址被 `opacity:.6` 压暗，`#8f8f9a` 叠在 `#151517` 上的有效对比度掉到 2.85:1（12px 正文要求 4.5:1）。而「使用中但未开启」正是用户最需要看清地址去开启的时刻。手机端 `.urls .v` 用 `ellipsis` 截断，390 下只看到 `http://127.0.0.1:8898/yw7s870m…`，token 尾部不可见，用户无法核对分发的是哪一条链接（只能盲点复制）。

**证据**：`offContrast: {raw:5.7, effective:2.85, effRgb:[94,94,102]}`；390 截图 `docs/screenshots/r13/r13-subs-390.png` 四行地址均截断为 `…`。

**建议**：失效态改用「禁用徽章 + 保持 4.5:1 的文字色」，不要用透明度压暗；移动端允许地址换行显示（`white-space:normal;word-break:break-all`）或只露 token 末 4 位 + 「复制」为主操作。

### P2-8 可访问性残留：开关焦点不可见、4 个「复制」同名、0 个 aria-live、触控区 21px

**位置**：`src/server/ui.ts:44`（`.switch input{position:absolute;opacity:0;width:0;height:0}`，`:focus-visible` 只作用于 input 本身）、`:186-189`（四个复制按钮无 `aria-label`）、`:326-337`（toast 无 `role="status"`）、`:163-183`（导航按钮无 `aria-current`）

**现象**：(1) 键盘 Tab 能到「订阅开关」，但焦点画在 0×0 的透明 input 上，`.track` 没有 `:focus-visible` 规则 → **完全看不到焦点在哪**；(2) 四个复制按钮可访问名都是「复制」，屏幕阅读器无法分辨 Clash/sing-box/通用/访客；(3) toast、`#set-msg`、`#stats` 都没有 `aria-live`，保存/失败/节点数为 0 都对读屏静默；(4) `复制/导入/生成` 触控区 33×21px、导航按钮 31px 高，低于 WCAG 2.2 AA 的 24×24 最小目标。

**证据**：`switchFocus: {w:0,h:0,outline:"3px none",activeIsCheckbox:true}`、`trackOutline:"3px none"`、`hasFocusRuleForSwitch:false`；`copyButtons: ["复制|null"×4]`；`ariaLive:0`、`ariaCurrent:0`；`touchTargets: 33×21 / 31 高`（对比度本身已修好：5.7–16.02:1，r7 的 3.77:1 已消失）。

**建议**：`.switch input:focus-visible + .track{outline:2px solid var(--accent);outline-offset:2px}`；复制按钮加 `aria-label="复制 Clash 订阅地址"`；toast 加 `role="status" aria-live="polite"`；导航按钮加 `aria-current="page"`；`.btn.link` 最小高度提到 28–32px。

### P2-9 ≤860px 时 `.panel .body{height:260px}` 被 flex 覆盖：输入框只有 125px，预览卡涨到 1806px

**位置**：`src/server/ui.ts:76`（`.panel .body{flex:1;min-height:0;padding:10px}`）、`:148`（`@media(max-width:860px){ .panel .body{height:260px} }`）

**现象**：单列布局下两个面板都是 `.card{display:flex;flex-direction:column}` 的子项，`flex:1 1 0%` 的 `flex-basis:0` 优先于 `height`，所以媒体查询里的 260px 从未生效。结果：节点输入框在 768/390 下只有 125px（≈6 行），粘贴十几条节点要反复滚动；而右侧预览 `pre` 没有高度上限，内容有多长卡片就多长，768 下预览卡实测 1806px，整页 2334px，上下两块信息量极度失衡。

**证据**：`panelBodyH: [145, 1806]`、`textareaH: 125`、`docH: 2334`（768）；`getComputedStyle(.panel .body) → {height:"145.25px", flex:"1 1 0%", minHeight:"0px"}`；390 下 `textareaH: 125`。横向无溢出（`scrollWidth===innerWidth`，390/768 均通过），r7 的 `.bind` 溢出已修。

**建议**：媒体查询里改成 `.panel .body{flex:0 0 260px;height:260px}`（或 `min-height`+`max-height`）；`pre` 加 `max-height:320px`，让预览内部滚动而不是把页面拉长。

### P3-10 一致性与代码残留（术语、死链、重复属性/CSS、未转义的 `data-id`）

**位置与现象**（逐条）：
- **术语两套**：侧栏叫「配置」(`ui.ts:164`)、页内 H1 叫「模板」(`ui.ts:217`)、编辑器标题叫「新建配置」(`ui.ts:234`)、提示语叫「模板已保存」(`ui.ts:596`)；同一对象四种叫法，r7 提过的「节点/源/订阅」混淆在「配置/模板」上复现。
- **死链**：token 为空且未开启时，三行地址渲染成 `http://127.0.0.1:8898/sub?clash`（`ui.ts:377` 的 `'sub'` 兜底），该路径实测 **404**；访客未生成时行内是「（开启后生成）」，点「复制」会把这段中文占位符写进剪贴板。
- **重复 `class` 属性**：`ui.ts:229` `<div class="card" class="card fill">`、`ui.ts:238`/`265` 同款 —— HTML 只保留第一个，`.fill`（`flex:1;min-height:0;overflow:auto`）永久失效，模板列表与编辑器卡片不再撑满/内滚（实测 `editCardClass:"card"`、720 高视口下编辑器卡仅 511px，底部空出约 200px）。
- **重复 CSS 块**：`ui.ts:107-133` 把 `.fill/.scroll/.sec/.bar-lg/.toast/.toast.show/:focus-visible` 又写了一遍（`.empty` 同时被用作「空态容器」和「pre 空态」两个语义）；`src/server/router.ts:119` 同一行两条 `if (path === '/api/health') return json({ok:true});`。
- **转义不齐**：`ui.ts:514-515` 的 `data-edit="' + c.id + '"` / `data-del="' + c.id + '"` 未过 `esc()`（仓库内 id 由 `newId` 生成，当前不可利用，但破坏了「所有拼接都 esc」的既有约定）；`ui.ts:387` 用 `innerHTML` 写状态徽章（内容为常量，安全，可改 `textContent` + 静态 `<span>`）。
- **其他**：mihomo 模板「版本」列固定显示 `-`（该内核无版本概念，列应隐藏或写「不适用」）；模板空态只有「无配置」四个字，无「新建」CTA；顶栏无登出入口（cookie 7 天有效）；设置页「保存」在页头，最长表单改完要滚回顶部。

**证据**：`navLabel:["订阅","配置","设置"]` vs `h1:"模板"`；`GET /sub?clash → 404`；`dupClassEls:0`（解析器已丢第二个属性）+ `.fill` 类名缺失；`grep -c 'onclick=\|style="' page.html → 0`、CSP 响应头仅 `'nonce-b2f4300f27784243'`（**确认无 unsafe-inline**，与 r7 的隐患不同，此处已收敛）。

**建议**：统一为「模板」（或统一「配置」，与后端 `configs` 对齐）；token 为空时地址行显示「开启后自动生成」并禁用复制；删掉重复 `class` 属性与重复 CSS 块、`router.ts` 重复语句；`data-*` 一并 `esc()`；mihomo 行的版本列合并进「内核」单元格。

## 结论

界面整体已从 r7 的「大面积失效」收敛到「可用但细节粗糙」：`/?token=` 登录 → 302 → 三视图零报错零 CSP 违规，订阅路由 `/<token>?clash|sb|sub` 与展示一致且实测 200，模板 CRUD/绑定/删除自动解绑、开关失败回滚、对比度与横向溢出都已修好，CSP 也确实是严格 nonce 无 unsafe-inline。

**仍有 P1，但只剩两条**：P1-1（清空密码即静默轮换 token、旧分发地址立刻 404 且只提示「已保存」）与 P1-2（预览固定 singbox、忽略默认版本与 mihomo 绑定，用户按预览验收的产物与真实分发不一致），二者都直接影响「发出去的订阅是不是用户以为的那份」，建议本轮修掉。

其余为 P2（分组名半失效、命名开关塌成竖排、错误反馈只覆盖一半、删除确认缺名称、默认态对比度 2.85:1、开关焦点不可见、移动端面板高度失效）与 P3 一致性/残留，不阻塞发布，可排入下一轮打磨；没有 P0。
