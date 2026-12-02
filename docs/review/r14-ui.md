# 管理台 UI/UX 全面复审（r14-ui）

审查对象：`src/server/ui.ts`（内联 SPA，964 行）+ 五页（仪表盘 / 源 / 节点 / 配置（模板）/ 设置）。
Pin：commit `ec2a11a`（style(ui): 统一设计标尺），`src/server/ui.ts` sha256 `2855d1348e5d8a7f…`，实测前后两次校验一致（单次运行内完成全部截图与度量，无版本漂移）。
运行：`PORT=8897 DATA_DIR=/tmp/ui14b ADMIN_TOKEN=adm node src/dev-server.ts` → `http://127.0.0.1:8897/?token=adm`（302 → `/`）。空态另起 `/tmp/ui14b-empty` 全新数据目录。
数据：订阅已开启、2 个源（本地静态站 8899/8900 各返回 40/44 条 URI）+ 4 条手动节点（ss / vmess / vless+tls / hysteria2）= **88 行节点**、3 个模板。
视口：1440×900 / 1024×768 / 390×844，三档 × 五页 **console 报错 0、pageerror 0**。截图 41 张存 `docs/screenshots/r14/`。
度量方式：Playwright + `getBoundingClientRect`/`getComputedStyle`/`scrollWidth` 直接取值，非目测。

## 覆盖与结论

| # | 待查项 | 结论 | 关键证据 | 条目 |
|---|---|---|---|---|
| 1 | 视觉节奏 | 有问题 | 1440 下 `main` 18/24/22、`.view` gap 16、`card-head` 12/16、body 14/16 已成套；但 `.grid2` 在同一文件里被定义两次（gap 14 / 12），圆角 7/8/10 三套，模板页表格卡连 `card-head` 都没有 | P3-1、P3-5 |
| 2 | 字号层级 | 基本没问题 | 实测 9 档：19 / 16 / 14.5 / 13.5 / 13 / 12.5 / 12 / 11.5 / 11；**无 11px 以下**（最小 11px，仅 `.tag`/`.st`）；但表格行内 名称 13.5px 与 `.mono` 服务器 12px 同排混排 | P3-6 |
| 3 | 表格密度 | 有问题 | 88 行 × 48px，`.table-wrap` 520px 只显示 **11 行**；表头 `position:sticky` 实测生效（滚动 400px 后 th top 仍 338）；长地址 21 处被省略号截断且**无 title** | P1-2、P2-3 |
| 4 | 表单 | 有问题 | 同一页出现 **115 / 175 / 363 px** 三种输入宽度（密钥 / 流量三项 / 其余），模板绑定 select 560px；label→控件间距 6px 合理 | P2-1 |
| 5 | 交互反馈 | 有问题 | toast 实测 93×37 居中底部可见、复制成功写入剪贴板；但按钮无 loading（`disabled=false`、`aria-busy=null`）、复制后按钮 34→47px 抖动、「刷新状态」不刷新 | P2-4 |
| 6 | 空状态 | 有问题 | 四页都有文案（"还没有源，点右上角「添加」"/"没有节点"/"无配置"），但仪表盘空态渲染 7 条 0% 进度条（229px 高）、预览空态是 200px 空框 + 一个"—" | P1-3 |
| 7 | 移动端 390 | 有问题（页面级无横向溢出） | `document.scrollWidth=390`（三档全部无页面级溢出）；但 `.view` 内部 `scrollWidth` 648/467/399 vs 366；弹窗 359×285 @x16 正常；表格 549 vs 362 | P0-1、P1-1 |
| 8 | 一致性 | 有问题 | 「配置 / 模板 / 订阅主体」三名并存，"源 / 订阅源 / 订阅"三名并存；同一时间在不同页显示 **2026/12/2 13:59:34（本地）** 与 **2026-12-02 05:50（UTC）** | P2-2、P3-2 |
| 9 | 可访问性 | 有问题 | 对比度全部 ≥5.7:1（th 5.7 / td 7.2 / body 17.2）；但开关焦点环不可见、primary 按钮白底白环、8 个同名「复制」、弹窗无焦点陷阱 | P2-5、P2-6、P2-7 |

## 发现问题

### P0-1 节点页标题栏在 1024/390 塌陷，主操作被挤出视口

- 页面/位置：节点（1024、390）`header.page` 内的 `h1`、`.pill#node-count`、`#node-enable-all`、`#node-disable-all`
- 证据：1024 下 `header.page` 高 **57px**、`h1` 实宽 **31px**（"节点"折两行）；390 下 `h1` 19×57、`#node-count` 35×**60**（"88 / 88" 折三行）；`#node-disable-all` 在 390 下 **x=621**（视口 390），`scrollHeight 50 > height 30` → 文字裁切、按钮完全不可达；`#view-nodes` `scrollWidth 648 vs clientWidth 366`。
- 截图：`r14-nodes-1024.png`、`r14-nodes-390.png`
- 改法：`header.page{flex-wrap:wrap;row-gap:10px}`；`header.page h1{flex:none;white-space:nowrap}`；`.pill{flex:none;white-space:nowrap}`；`.btn{white-space:nowrap;flex:none}`；再补 `@media(max-width:900px){#node-search{order:9;flex:1 1 100%;min-width:0}header.page{gap:8px}}`，把筛选行整体折到第二行。

### P1-1 表格横向滚动吞掉关键列，滚到右边就认不出是哪一行

- 页面/位置：节点（1024、390）、模板（390）、源（390）；`#view-nodes .table-wrap`、`#view-configs #config-list table`、`#view-sources .table-wrap`
- 证据：1024 节点表 **897 vs 容器 740**（溢出 157px），滚到末尾时「名称」整列移出可视区、只剩残字（见截图）；390 节点表 549 vs 362，`启用` 开关在 **x=512**，`switchOnScreen=false` → **手机上无法启停节点**；390 模板表 467 vs 366（编辑/删除不可见）、源表 650 vs 362（状态/删除不可见，`th:nth-child(3/4)` 还被 `@media(max-width:520px)` 隐掉，剩下的列仍溢出）。
- 截图：`r14-table-scrollend-1024.png`、`r14-nodes-390.png`、`r14-configs-390.png`、`r14-sources-390.png`
- 改法：`th,td{padding:10px 12px}`（现 10/16 与 11/16）先把表压窄约 60px；`th:first-child,td:first-child{position:sticky;left:0;z-index:2;background:var(--card)}` 冻结名称列；390 下改 `@media(max-width:560px){thead{display:none}tbody tr{display:grid;grid-template-columns:1fr auto;gap:4px 10px;padding:10px 12px}td{border:0;padding:0;white-space:normal}}` 或保留表格但把「启用」提到名称列右侧。

### P1-2 节点表密度过低：88 行只看到 11 行

- 页面/位置：节点（1440/1024/390）`#view-nodes .table-wrap` + `td`
- 证据：`rowH=48px`、`.table-wrap` 高 520 → `visibleRows=11`，88 行需要翻 8 屏；同样的 520px 若按 40px 行高可显示 13 行。另：`名称` 13.5px（继承 body）与 `.mono` 服务器 12px 同排，行内字号不齐。表头粘性实测通过（`thTop0=thTop1=338`）。
- 截图：`r14-nodes-1440.png`、`r14-sticky-1024.png`
- 改法：`td{padding:8px 12px;font-size:12.5px}`、`th{font-size:11.5px}` → 行高 40；`td.n{font-size:13px}` 保留强调；`.table-wrap{max-height:calc(100vh - 320px);min-height:280px}` 让表格吃满剩余高度而不是固定 520。

### P1-3 空状态说不清"下一步"，仪表盘空态还画了 7 条 0% 进度条

- 页面/位置：仪表盘、模板、节点、源（空数据 `/tmp/ui14b-empty`）；`#client-matrix`、`#type-chips`、`#config-list`、`#node-body`、`#output`
- 证据：空库下 `客户端支持` 卡渲染 7 行全 0 进度条（body 高 **229px**，协议分布只有 48px → 181px 空白）；模板页只有一个 `无配置`（无「新建」引导），节点页只有 `没有节点`（不提示去「源」或下方手动粘贴框）；源页文案最好（`还没有源，点右上角「添加」`，但 390 下「添加」自己折成两行）；预览卡 `—` 撑 200px 空框，点「生成」后报 `订阅源为空`（用错误红样式表达空状态）。
- 截图：`r14-empty-subs-1440.png`、`r14-empty-configs-390.png`、`r14-empty-preview-1440.png`
- 改法：`if (!nodes.enabled) document.getElementById('client-matrix').innerHTML = '<div class="empty">还没有可用节点，先到「源」添加订阅</div>'`；`.empty{padding:34px 16px;line-height:1.7}` 且内嵌 `<a class="btn">` CTA；空态统一用 `.empty`（`--text-3`）而不是 `pre.err` 红色。

### P2-1 设置页同一屏出现三种输入宽度

- 页面/位置：设置（1440）；`#set-token`（115px）/ `#set-total|#set-used|#set-expire|#set-mask|#set-mask-target`（175px）/ `#set-group|#set-fetch-proxy|#set-update-interval|#set-version`（363px）；对照模板页 `#bind-singbox` 560px
- 证据：`.form{grid-template-columns:repeat(auto-fill,minmax(300px,1fr))}` 让「一行两项」的 `.grid2` 被切成两半（175），单列项吃满 363；密钥被 `.field>.bar input{flex:1}` 压到 115（12 位 token 刚好塞满，无留白）。分组本身合理（访问/命名/流量/伪装/代理/版本 6 组，`card-head.sec` 48px 一致、label→控件 6px）。
- 截图：`r14-settings-1440.png`
- 改法：`.form{grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:16px 20px}`；`.field>input,.field>select{width:100%;min-width:0}`；密钥行 `#set-token{min-width:220px}`、`.field>.bar{display:grid;grid-template-columns:1fr auto}`；把「到期时间戳」并入 `.grid2` 的 `grid-column:1/-1`，避免 3 项时留孤儿。

### P2-2 同一个界面两套时间格式，且「配置/模板/订阅/源」混叫

- 页面/位置：源 vs 模板、全站导航；`loadSources()` 的 `toLocaleString()` 与 `loadConfigs()` 的 `(c.updatedAt||'').slice(0,16).replace('T',' ')`
- 证据：源页「更新」列实测 `2026/12/2 13:59:34`（本地 +8），模板页「更新」列实测 `2026-12-02 05:50`（原始 UTC 截断）——同一时刻差 8 小时。命名：导航「配置」、页面标题「模板」、编辑页「新建配置」、卡片「模板绑定」、接口 `/api/configs`；另一侧导航「源」、标题「源」、卡片「订阅源」、说明「每行一个订阅」。
- 截图：`r14-sources-1440.png`、`r14-configs-1440.png`
- 改法：统一 `const fmt = (t) => new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(t))`；命名收敛为「源 / 节点 / 模板」三词，`h1` 与 `nav` 同字、`/api/configs` 保持不变但 UI 只用「模板」。

### P2-3 长服务器名被省略号截断后无法查看全文

- 页面/位置：节点（1440/1024）`#node-body td.mono`（第 3 列）
- 证据：88 行中 **21 处** `scrollWidth>clientWidth`（例：`node-4.edge-example-domain-with-a-very-long-…`，406 vs 358），`title` 属性为 `null`；源页第一列反而有 `title`，两页不一致。
- 截图：`r14-nodes-longname-1440.png`
- 改法：渲染时补 `title="'+esc(n.server)+'"`；或 `td:hover{white-space:normal;word-break:break-all;position:relative;z-index:1}`（配合 `td{max-width:280px}` 现状即可换行显示）。

### P2-4 保存/轮换/生成没有 loading 态，「刷新状态」是假刷新

- 页面/位置：设置、模板绑定、源、节点；`#save-settings`、`[data-rotate]`、`#preview`、`#refresh-src`、`#save-manual`
- 证据：点「保存」后实测 `btnDisabled=false`、`aria-busy=null`、`#set-msg` 恒为空串，只有 toast（93×37、`bottom:24px` 居中）承担全部反馈；复制成功把按钮文字换成「已复制」，宽度 **34→47px** 造成行内抖动；`#refresh-src` 只 `toast('正在刷新…')` + 重读本地数据，没有任何请求，用户会以为已回源刷新；轮换/删除用原生 `confirm()`（实测 `confirm:轮换主密码后旧链接立即失效，继续？`），而「添加源」用自绘 modal。
- 截图：`r14-toast-1440.png`、`r14-copy-toast-1440.png`
- 改法：`const busy=(b,on)=>{b.disabled=on;b.setAttribute('aria-busy',String(on));b.style.opacity=on?'.6':'1'}`，请求前后各调一次；复制按钮固定宽度 `.btn.link{min-width:56px;justify-content:center}`；「刷新状态」要么真的 `POST /api/build` 回源，要么改文案为「重新读取」；错误提示定位到字段下方 `#set-msg.error{color:#ff9a90}` 而不是只靠底部 toast。

### P2-5 focus 环三套做法，开关和主按钮等于没有焦点

- 页面/位置：全站（设置页 Tab 14 次 + 节点页 Tab 6 次）；`input[type=text]:focus`（吃掉 outline）、`.btn.primary`、`.switch input:focus-visible`
- 证据：真实键盘 Tab 结果——`#save-settings`（白底）拿到 `outline: solid 3px rgb(240,240,242)`（= 自身底色，白环白底，**不可见**）；文本框 `outline: none 3px`（只剩 `box-shadow:0 0 0 3px var(--accent-soft)` 的极淡蓝）；`select` 得到 UA 的 `2px rgb(185,203,248)`；checkbox 得到 `2px #7aa2ff`（正常）；6 行节点开关的 `input` 是 15×15 / `opacity:0`，`.track` 的 `outline` 与 `box-shadow` 全为 `none` → **键盘焦点在开关上完全不可见**（对照 `r14-focus-1440.png`：开关已聚焦但外观无变化）。
- 截图：`r14-focus-1440.png`、`r14-focus-checkbox-1440.png`、`r14-focus-switch-1440.png`
- 改法：`.btn.primary:focus-visible{outline:2px solid #0c0c0e;outline-offset:2px}`；输入框不要 `outline:none`，改 `input:focus-visible{outline:2px solid var(--accent);outline-offset:1px;box-shadow:none}`；开关 `.switch input:focus-visible+.track{box-shadow:0 0 0 3px var(--accent-soft),0 0 0 1px var(--accent)}` 并给 `.switch input{width:34px;height:20px}` 覆盖整块轨道（现在 0 尺寸，指针事件还被 `.track` 拦截）。

### P2-6 可访问名缺失与弹窗焦点管理

- 页面/位置：仪表盘（8 个复制）、节点（88 个开关）、源（添加弹窗）；`#urls [data-copy]`、`#node-body .switch input`、`.modal#add-modal`
- 证据：`ariaSnapshot` 实测 8 行全是 `button "复制"`（无 Clash/sing-box 区分）；节点开关 `<input type="checkbox" data-node=…>` 无 `aria-label`；弹窗有 `role="dialog" aria-modal="true"`、Esc 可关、初焦点进 `#add-input`，但 **Tab 3 次后 activeElement 落到 `body`**（无焦点陷阱），关闭后焦点不回到 `#add-source`，背景未 `inert`。
- 截图：`r14-modal-390.png`
- 改法：`<button aria-label="复制 Clash 订阅链接">`；`<input aria-label="启用节点 {tag}" type="checkbox">`；弹窗打开时 `document.querySelector('main').inert = true`，关闭时还原并把焦点交回触发按钮，`keydown` 里做 `first/last` 焦点循环。

### P2-7 触控区小于 44px，订阅关闭后的链接行对比度只有 2.9:1

- 页面：仪表盘、节点、源、模板（390 尤其明显）
- 位置：`.btn.link`（复制/删除/编辑/刷新）、`.switch .track`、`.urls .row.off .v`
- 证据：实测 `复制 34×22`、`删除 34×22`、`开关 34×20`；`.row.off .v` 为 `--text-3` + `opacity:.6`，合成色 `#5e5e61` on `#151517` ≈ **2.9:1**（其余正文全部 ≥5.7:1：th 5.7、td 7.2、meta 5.7、body 17.2）。
- 截图：`r14-off-1440.png`、`r14-copy-toast-1440.png`
- 改法：`@media(max-width:900px){.btn.link{padding:8px 10px;min-height:36px}.switch .track{width:40px;height:24px}}`（或给 `.switch` 加 `padding:8px;margin:-8px` 扩大命中区）；`.row.off .v{opacity:1;color:#6f6f78}` 并改为删除线/斜体表达禁用态，保持 ≥4.5:1。

### P3-1 仪表盘两卡等高拉伸，协议分布卡空 181px

- 页面：仪表盘（1440/1024）
- 位置：`.grid2`（客户端支持 / 协议分布）
- 证据：两张卡实测均 279px；左侧 `#client-matrix` 229px，右侧 `#type-chips` 只有 48px → 181px 纯空白；`#urls` 卡 361px（8 行 × 45px）也高于内容需要。
- 截图：`r14-subs-1440.png`
- 改法：`.grid2{align-items:start}`（或 `align-content:start`）+ 让右侧卡 `align-self:start`；`#overview .body{padding:14px 16px}` 保持，`.card+.card` 间距继续用 `.view gap 16`。

### P3-2 主操作按钮位置三套，模板表格卡少了 card-head

- 页面：源/模板/设置（header 内）vs 节点/模板绑定（card-head 内）
- 位置：`header.page` 的 `#add-source`、`#new-config`、`#save-settings`；`#save-manual`、`#save-bind`；`#config-list` 外层卡
- 证据：`#view-configs .card` 实测 `cardHeads=[ '模板绑定…保存', null ]` —— 第二张卡（模板列表）没有标题/计数/操作区，表格直接贴在卡片边框里；另外 `<div class="card" class="card fill">` 在 314/323/350 行重复写了 `class` 属性，浏览器丢弃第二个，`fill`/`scroll` 全部失效。
- 截图：`r14-configs-1440.png`、`r14-configs-390.png`
- 改法：统一「页面级主操作放 `header.page`，卡内操作放 `card-head`」；给模板列表补 `<div class="card-head"><span class="card-title">模板</span><span class="meta" id="cfg-count"></span><span class="sp"></span></div>`；把三处改成 `class="card fill"` / `class="card scroll"`。

### P3-3 链接行的「复制」被 flex 推到 1000px 之外

- 页面：仪表盘（1440）
- 位置：`.urls .v`（`flex:1`）与 `.urls .row .btn`
- 证据：行宽 1156，URL 文本实际只占 ~370px，复制按钮实测 **x=1363**，与文本末尾相距约 700px 视觉空档；8 行都是如此，眼睛要在同一行里横跨整屏。
- 截图：`r14-subs-1440.png`
- 改法：`.urls .v{flex:0 1 auto;max-width:min(100%,52ch)}`、`.urls .row .btn{margin-left:auto}` 改为 `margin-left:8px`，或整卡 `#urls{max-width:860px}`；`k` 列 104px 可缩到 88px。

### P3-4 390 下侧栏溢出，品牌名被裁成 "okit"

- 页面：全站（390）
- 位置：`aside`（`overflow-x:auto` 的横向菜单条）+ `.brand`
- 证据：`aside.scrollWidth 437 vs clientWidth 390`（溢出 47px）；截图里品牌被裁成 `okit`（因为焦点/当前项把导航条滚到了右侧），「仪表盘」「节点」「配置」「设置」标签都折成两行、图标与文字错位，最右「设置」只剩齿轮。
- 截图：`r14-nodes-390.png`、`r14-settings-390.png`、`r14-configs-390.png`
- 改法：`@media(max-width:560px){aside{padding:8px 10px;gap:6px}.brand{display:none}aside nav button{padding:8px 10px;font-size:13px;white-space:nowrap}aside nav{overflow-x:auto;scrollbar-width:none}}`；或 390 下改成 `flex:1` 等分的纯图标 tab（`aria-label` 保留文字）。

### P3-5 设计标尺仍有残留：`.grid2` 定义两次、圆角三套

- 页面：全站 CSS
- 位置：`ui.ts` 138 行与 164 行 `.grid2`；圆角 `--r=10px` / `--r-sm=7px` / 写死 `8px`；`.tag|.st{font-size:11px}`
- 证据：`.grid2{gap:14px}` 被后面的 `.grid2{gap:12px}` 覆盖（实测仪表盘 12px、`#view-settings` 也 12px，与 `.view` 的 16px 不同节奏）；`card/ modal 10px`、`btn/input/search 8px`、`textarea/pre 7px`；`.tag`、`.st` 是全站唯一 11px 字号（无 11px 以下，符合要求但已是下限）。
- 截图：`r14-settings-1440.png`、`r14-configs-1440.png`
- 改法：删掉 138 行或 164 行其中一个；`--r-sm:8px` 并把 textarea/pre 也改 8px；`.tag,.st{font-size:11.5px;padding:1px 8px}`。

### P3-6 字号层级有一处倒置：卡片标题比正文还小

- 页面：全站
- 位置：`.card-title`（13px）vs `body`（13.5px）、`.stat b`（20px）vs `h1`（19px）
- 证据：实测 h1 19 / card-title 13 / td 13.5 / meta 12.5 / th 12 / label 11.5；卡片标题比它所统领的表格正文字号更小，扫读时标题不"跳"；统计数字 20px 反而高过页面标题。
- 截图：`r14-subs-1440.png` 对照 `r14-nodes-1440.png`
- 改法：`.card-title{font-size:13.5px;font-weight:600}`、`body{font-size:13.5px}`→保持，`td{font-size:12.5px}` 明确降一级；`.stat b{font-size:18px}`，让比例回到 19 > 13.5 > 12.5 > 11.5 四级。

## 总评

五页在 1440 已经是一套能用的设计语言：间距 12/16、控件高 30、表头 sticky、行高 45–48、正文对比度 5.7–17.2:1 全部实测达标，重构成效是实的。
但响应式只做到了"不横向溢出页面"这一层：1024 与 390 下标题栏塌陷、表格把「启用/编辑/删除」推到可视区外，等于关掉了这两档的核心操作，这是唯一还没收口的硬伤。
是否还有 P0/P1：**有** —— 1 个 P0（节点页标题栏塌陷）+ 3 个 P1（表格关键列不可达、行密度过低、空态无引导），建议先修这 4 条再谈 P2/P3。

