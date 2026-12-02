# 管理界面 UI/UX 审查（r7-ui）

审查对象：`src/server/ui.ts`（510 行内联 SPA）与 `src/server/router.ts` 的 `/admin`、`/api/*` 契约。
运行方式：`PORT=8899 DATA_DIR=/tmp/ui-data ADMIN_TOKEN=adm node src/dev-server.ts` → `http://127.0.0.1:8899/admin?token=adm`；视口 1440×900 / 768×1024 / 390×844，全部结论用 Playwright 实测。
截图：`docs/screenshots/r7/{subs-1440,configs-390,configs-768}.png`。

## 覆盖清单

| # | 待查点 | 结论 | 条目 |
|---|---|---|---|
| 1 | 信息架构与文案 | 节点/源/配置/模板四词混用，「保存节点」存的是源，访客链接无处可取 | P1-4、P2-5、P2-10 |
| 2 | 状态反馈 | 失败零提示、开关状态与服务器分叉、反馈位置错位 | P1-1、P1-4、P2-6 |
| 3 | 表单校验与危险操作 | 非法数字静默归零；删「使用中」模板不校验；取消丢改动 | P1-2、P1-3、P2-7、P2-8 |
| 4 | 响应式 | 390 上 `.bind` 溢出 18px、表格操作列不可达、触控区 21–28px；768 正常 | P2-9 |
| 5 | 可访问性 | 开关无名称无焦点、0 个 aria-live、次要文字 3.77:1 | P2-11 |
| 6 | 首屏与空态 | token 为空时展示会失效的 `/sub?clash`；空态无 CTA | P3-12 |
| 7 | XSS/注入 | 配置名已正确转义，未见可利用注入；`data-*` 拼接与 unsafe-inline 是残留风险 | P3-12 |

## 问题清单

### P1-1 请求失败时零反馈，且开关的 UI 状态会与服务器分叉

**位置**：`src/server/ui.ts:358-365`（`#enabled` change）、`src/server/ui.ts:410-428`（`#save-settings`）、`src/server/ui.ts:306-311`

**现象**：所有写操作都是裸 `await fetch(...)` + 裸 `.json()`，没有 `try/catch`、没有 `res.ok` 判断、没有 `disabled`/loading 态。网络或 5xx 失败时 Promise 直接 reject，处理函数中断，页面上**不出现任何提示**；而复选框的勾选状态已经先被浏览器改掉，于是「显示已开启、实际未开启」。

**证据**（Playwright 拦 `**/api/**` 全部 abort 后操作）：`{"toggleFail":{"pill":"未开启","toggle":true,"anyErrorText":null},"saveFail":{"msg":"","body":null}}` —— 勾选框已是 on、状态徽章仍是「未开启」、`#set-msg` 始终为空。控制台同时抛 `TypeError: Failed to fetch at … :350:21`。同理 `$('save')`、`$('save-bind')`、`$('edit-save')`、`$('preview')`、`loadConfigs()/loadSubs()` 均无失败分支——页面停在上一次数据上，用户无法区分「没改动」和「没保存成功」。

**建议修复**：抽一个 `api(path, init)` 包装：`try/catch` + `res.ok` 检查 + 统一错误文案；失败时**回滚控件状态**（`$('enabled').checked = !$('enabled').checked`）而不是留下假状态；保存类按钮在请求期间 `disabled` 并改文案为「保存中…」。

### P1-2 删除「使用中」的模板不做任何校验，留下悬空绑定，订阅立刻不可用

**位置**：`src/server/ui.ts:448-452`（删除 handler）、`src/server/ui.ts:455-465`（绑定保存）、`src/store/settings.ts:75-76`；服务端 `src/server/router.ts` 的 `pickConfigByCore` 无存在性兜底

**现象**：列表里明明标了「使用中」标签，删除时仍只弹 `confirm('删除？')`；删除后 `settings.singboxConfigId` 不被清理，下一次生成订阅即 404。而订阅页只显示一句「配置不存在」，既不说哪个配置、也不提示去配置页修复。

**证据**：删除时捕获到 `confirms: ["删除？"]`（无名称、无「使用中」提醒、无后果）；删完 `bindingAfterDelete: {"sb":"qkrck79l"}` 说明 settings 仍指向已删 id；随即生成订阅得到 `previewOut: "配置不存在"`、`previewClass: "err"`。且删除后列表里「使用中」标签消失，用户在配置页完全看不出有一条绑定已经悬空。

**建议修复**：删除前查 `settings.singboxConfigId/mihomoConfigId`，命中则阻止或明确提示「该模板正在被 sing-box 使用，删除后将回退到内置结构」并在同一事务里解绑；confirm 文案带上配置名；订阅页错误文案改为「绑定的配置已不存在，请到「配置」页重新选择」。

### P1-3 清空主密码会静默轮换 token（已分发链接全部失效），且设置页保存后不回填服务端结果

**位置**：`src/server/ui.ts:396`（回填）、`src/server/ui.ts:410-420`（提交）、`src/store/settings.ts:91`（`if (next.enabled && !next.token) next.token = newId(12)`）

**现象**：`主密码（可编辑节点）` 是普通 `input type=text` 明文显示；把它清空再保存，服务端会**悄悄生成一个新 token**，所有已经发给客户端的订阅地址立即 401，页面上没有任何警告、没有二次确认，也没有「旧链接将失效」的提示。更糟的是保存后表单不按服务端返回值回填，输入框保持为空，用户以为「密码已清空」。

**证据**：`{"beforeToken":"v9ftnty6dgb2","afterToken":"uw5sh3f3ssdh","regenerated":true,"fieldShows":"","warningShown":false,"guestUnchanged":true}` —— 清空后保存即换 token，输入框仍为空、页面无任何警告；随后访问旧链接 `http://127.0.0.1:8899/v9ftnty6dgb2?clash` 返回 401。

**建议修复**：token/guestToken 改为只读展示 + 「重新生成」按钮（二次确认，并明示「所有已分发订阅链接将失效」）；保存成功后用 `data.item` 重新填充全部输入框（`set-token`、`set-total`…），而不是只更新 `state`。

### P1-4 「保存节点」的结果写进「预览」面板；部分订阅源失败在成功路径被静默丢弃

**位置**：`src/server/ui.ts:349-356`（保存结果走 `setOut`）、`src/server/ui.ts:367-384`（成功分支忽略 `failedSources`）

**现象**：两个问题叠在一起。① 点右上角「保存节点」，确认信息被写进右侧「预览」的 `<pre>`，还会**覆盖上一次的生成结果**——反馈出现在离按钮最远、语义完全不同的区域。② 生成成功后只显示 `core/version/N 节点/byType`，`data.failedSources` 只在错误分支才被读；只要有节点解析成功，失败源就永久不可见。

**证据**：点「保存节点」后 `{previewText:"已保存 3 条节点", stats:"", visibleWhere:{x:821,y:239}}`（按钮在 x≈1365，反馈跑到最右侧面板）；3 个源中 1 个不可达（`https://127.0.0.1:1/…`）时只得到 `{stats:"singbox 1.15 · 1 节点 · shadowsocks 1"}`，无任何失败提示。用户会以为「全部源都正常，只是节点少」，实际是某个机场订阅拉取失败了。

**建议修复**：保存反馈放到页头 `#state` 旁（或全局 toast），成功也可能是 warning 态；`stats` 同一行追加「· 1 个源失败」并可展开 `failedDetail`；预览区只在「生成」时写入。

### P2-5 术语不统一：节点 / 订阅源 / 配置 / 模板 混用

**位置**：`src/server/ui.ts:136-144`（导航）、`src/server/ui.ts:152-156`、`src/server/ui.ts:169-175`、`src/server/ui.ts:194`

**现象**：同一个对象在不同位置叫不同名字，同一个名字在不同位置指不同对象：

| 位置 | 文案 | 实际含义 |
|---|---|---|
| 导航 | 配置 | 配置**模板**页（内含「模板绑定」） |
| 订阅页按钮 | 保存节点 | 保存的是**订阅源 URL 列表** |
| 订阅页保存结果 | 已保存 3 条**节点** | 实际是 3 条**源** |
| 节点面板「导入」 | 导入 | 把文件内容**追加进源列表** |
| 预览统计 | 1 **节点** | 这才是真节点 |

**证据**：`#view-subs` 可见文本为 `… 保存节点 Clash http://… 节点 导入 预览 生成 …`——标题叫「节点」的面板里装的是订阅地址；保存后返回「已保存 3 条节点」。另外「配置」页里既叫「配置」又叫「模板」（`新建配置` / `模板绑定` / `编辑配置`），`配置不存在` 的错误让人不知道该去哪个页面。

**建议修复**：固定三层词汇——「订阅源（URL/文件）」「节点（解析结果）」「配置模板」；按钮改「保存订阅源」；计数带量词（「N 个节点」「N 个源」）；配置页标题统一为「配置模板」。

### P2-6 「模板绑定」保存没有任何反馈，且失效绑定被 UI 显示成「默认」

**位置**：`src/server/ui.ts:194-201`（绑定卡片）、`src/server/ui.ts:455-465`（`#save-bind`）、`src/server/ui.ts:333-340`（`configOptions`）

**现象**：`#save-bind` 成功后只 `loadConfigs()`，页面无任何文字变化（只有列表里多出「使用中」标签）；失败也无提示。更严重的是 `configOptions()` 只按现存配置生成选项，当 `settings.singboxConfigId` 指向已删除的 id 时，`<select>` 静默落回第一项「默认」，**界面显示「未绑定」，服务端仍是死 id**。

**证据**：`{"serverSingboxConfigId":"qkrck79l","selectShows":"默认","selectValue":"","toast":false}` —— UI 说「未绑定」，实际每次构建都用那个已不存在的配置 → 订阅 404。

**建议修复**：保存后 toast/内联「已保存」；`configOptions` 在 `selected` 不在列表中时插入 `value=<id> selected` 的「⚠ 已失效」选项，让状态与服务器一致并引导重选。

### P2-7 危险操作确认过弱，且编辑中的改动没有任何丢失保护

**位置**：`src/server/ui.ts:449`（删除确认）、`src/server/ui.ts:350-356`（清空源）、`src/server/ui.ts:488`（`edit-cancel`）

**现象**：三处危险动作都没有像样的确认或恢复手段：

- 删除模板：`confirm('删除？')` —— 不含名称、不提示「使用中」、不提示不可撤销。
- 清空节点：把 textarea 删空再点「保存节点」直接生效，无二次确认、无撤销。
- 编辑配置：改完点「取消」或直接切换左侧导航，草稿无提示丢弃。

**证据**：删除时捕获到的 `confirm` 文案为 `"删除？"`；编辑器填入名称「临时草稿」后点取消，`dialogs: []`（没有任何确认框），返回列表后 `draftInList:false`，`#edit-name` 仍残留旧值（下次「新建」才会被覆盖）。

**建议修复**：确认框带对象名与后果（「删除模板「我的模板」？当前用于 sing-box，删除后订阅将回退到内置结构」）；取消时 `if (dirty) confirm(...)`；对配置正文提供「恢复上次保存」或至少保留草稿。

### P2-8 表单校验缺失：非法数字被静默归零，条件必填不校验

**位置**：`src/server/ui.ts:411`（`num()` 归零）、`src/server/ui.ts:417-419`（traffic/mask）、`src/server/ui.ts:350`（sources 不过滤）

**现象**：数字框是 `type=text`（`type=number` 更合适，移动端也不弹数字键盘），`num()` 对任何非法值返回 `0`，于是「已保存」但其实什么都没存；保存后又不回填，输入框仍显示原非法文本。`伪装=302 跳转/反向代理` 但「目标地址」为空也能保存成功。订阅源每行不做任何格式校验，`ss://bogus` 这种垃圾行被静默写入。

**证据**：`{"msgNow":"已保存","savedTraffic":{"total":0,"used":0,"expire":0},"inputShows":{"total":"abc","used":"-5","expire":"1735689600abc"},"savedMask":{"mode":"proxy","target":""},"invalidCount":0}` —— 存进去的是 0，框里还是 `abc`，且没有任何 `:invalid` 元素。

**建议修复**：数字用 `type=number inputmode=numeric min=0 step=0.01`；保存前本地校验并高亮字段（`input:invalid` + 内联错误），不要用 `alert`；`mask.mode ∈ {redirect,proxy}` 时 target 必填；保存成功后按服务端返回值回填。

### P2-9 390px 下横向溢出、表格操作列不可达、触控区偏小

**位置**：`src/server/ui.ts:108`（`.bind{grid-template-columns:1fr 1fr}`）、`src/server/ui.ts:116-127`（`@media` 只把 `.grid2` 改成 1fr）、`src/server/ui.ts:202/439`（表格容器）

**现象**：`@media(max-width:860px)` 漏掉了 `.bind`，模板绑定的两列网格不收缩，第二列（mihomo）被挤出视口导致整页横向滚动；配置表格 486px 溢出 366px 的卡片，`编辑/删除` 列默认在视口外，卡片虽有 `overflow:auto` 但没有任何「可横向滚动」的视觉提示。

**证据**（`document.documentElement` 与元素实测）：

```
390: docScrollW=408 clientW=390           // 页面横向滚动 18px，元凶 #bind-mihomo (right=408)
390: table=486 wrapW=366 wrapOverflowX=auto; td.r right=499  // 操作列在 390 视口外
1440: 触控目标 复制33×21  删除33×21  保存节点74×28  开关34×20   // 均 < 44×44
```

截图见 `docs/screenshots/r7/configs-390.png`（mihomo 下拉被裁切、更新列折行成 `202/12-/09:`、编辑删除不可见）与 `configs-768.png`（768px 正常，无溢出）。

**建议修复**：`.bind` 在 860 断点改单列；表格改为窄屏卡片布局，或把操作列 `position:sticky;right:0` 固定在右侧并给容器加滚动阴影；按钮/开关最小 44×44 触控区。

### P2-10 访客（只读）订阅链接在界面上无处可取

**位置**：`src/server/ui.ts:313-324`（`renderLinks` 只用 `s.token`）

**现象**：设置页有「访客密码（只读订阅）」一项，但订阅页三行链接全部用主 token 拼接，全站不出现 guestToken，用户只能自己拼 `/<guestToken>?clash`。

**证据**：`{"guestToken":"whd305ndoh","guestLinkShown":false,"guestMentionOnSubsPage":false}`（在整页 `innerText` 中检索不到该 token，订阅页无「访客」字样）。

**建议修复**：订阅页每行给出「主/只读」两列，或在设置页提供可一键复制的访客链接；顺便说明访客与主密码的差异（只读订阅 vs 可改节点）。

### P2-11 可访问性：开关无名称无焦点、结果区无 aria-live、次要文字对比度不足

**位置**：`src/server/ui.ts:42-48`（`.switch`）、`src/server/ui.ts:80/89`（仅这两处 focus 样式）、`:64/104/110`（`--text-3` 用作文本）

**现象与证据**：

- 开关：`input{opacity:0;width:0;height:0}`，无 `aria-label`/`aria-labelledby`，`<label>` 内文本为空（只有 `title="开启后外部可访问"`）→ 屏幕阅读器拿不到名称，键盘 Tab 到它时 0×0 元素也画不出焦点环；CSS 里只有 `textarea:focus` 与 `input[type=text]/select:focus`，没有 `button:focus-visible`、`.switch input:focus`。
- 反馈不可播报：全站 `document.querySelectorAll('[aria-live]').length === 0`，而「已保存 / 保存失败 / 已复制 / 生成错误」全靠文本节点变化。
- 对比度（自算 WCAG 比值）：`--text-3 #71717a` 在卡片 `#151517` 上 **3.77:1**，在背景 `#0c0c0e` 上 4.04:1 —— 低于 AA 4.5:1，而它正是 `.meta / .field>span / th / .empty` 的颜色；未开启时 URL 行 `color:#71717a;opacity:.6` 叠加后约 **2.2:1**，几乎不可读。
- 导航按钮无 `aria-current`（实测三个都是 `null`），表格 `th.r` 为空表头。

**建议修复**：开关加 `aria-label="开启订阅"` + `:focus-visible` 外环（或给 `.track` 加 `input:focus-visible + .track{outline:…}`）；`#output`/`#set-msg`/`#stats` 加 `aria-live="polite"`；`--text-3` 提到 ≥4.5:1（约 `#8b8b96`）；当前页导航加 `aria-current="page"`。

### P3-12 首屏/空态与注入面复核：占位链接会失效，空态缺少下一步

**位置**：`src/server/ui.ts:316-319`（token 为空时 `base = origin + '/sub?'`）、`src/server/ui.ts:438`（`无配置`）、`:183`（预览 `—`）、`:292`（`esc`）

**现象**：

1. 首次进入（token 未生成）时三行链接显示为 `http://127.0.0.1:8899/sub?clash`；一旦在此页打开开关，服务端立刻生成 token，链接变成 `/uw5sh3f3ssdh?clash`，**之前复制的那条 401**（实测 `/sub?clash` 由 403 变 401）。页面不提示「开启后链接会变」。
2. 空态只有一行「无配置」/一个「—」，既没解释模板是什么，也没有「新建模板」入口（按钮在页头，视线上不挨着）。
3. 预览区在切换视图后保留上一次的 `配置不存在` 红字，回到订阅页仍显示，容易误判为当前状态。
4. **注入面复核结论：未发现可利用的 XSS。** 配置名 `<img src=x onerror="window.__xss1=1">`、`"><svg onload="window.__xss2=1">` 在两个视口下均被 `esc()` 转义（`td.n` 的 `innerHTML` 为 `&lt;img …`，`#config-list` 内 `img/svg` 数量为 0，`window.__xss1/xss2` 仍为 `undefined`）；节点名/预览内容走 `textContent`。**残留风险**：CSP 仍是 `script-src 'unsafe-inline'`，`data-edit="' + c.id + '"`、`(c.updatedAt||'')` 两处拼接未转义（当前依赖服务端生成 uuid/时间戳），今后任何新增的 `innerHTML` 拼接都会直接变成可执行 XSS。

**建议修复**：token 未生成时显示「开启后自动生成专属链接」而不是可复制的 `/sub?clash`；空态加「新建配置模板」按钮与一句说明；切页时清空 `#output`；把 `data-*` 也走 `esc()`，并评估去掉 `'unsafe-inline'`（改用外部脚本或 nonce）。

## 整体评价

整体骨架是对的：单页三视图、暗色高对比底、卡片化分区、URL 复制行和「节点/预览」双栏都很贴合这个产品的实际使用路径，代码用 `esc()` + `textContent` 把注入面收住了，在同类小工具里算克制。真正的短板全在「状态」这一层——保存成功只写在别处、保存失败干脆不写、开关和绑定的 UI 状态能跟服务器各说各话；叠加删模板无校验会直接打断订阅、清空主密码会静默轮换 token、非法数字被悄悄归零，用户对「现在到底是什么状态、刚才那一下有没有生效」没有可靠依据。最后是移动端与可访问性欠账，390px 有 18px 溢出、表格操作列默认不可见、次要文字对比度 3.77:1 且全站没有 aria-live，整体属于「能用但不好用」的水平。
