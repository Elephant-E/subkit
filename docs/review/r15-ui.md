# UI 复核（r15-ui）：r14 的问题是否真修好 + 新回归

审查对象：`src/server/ui.ts`（内联 SPA，1004 行）+ 五页（仪表盘 / 源 / 节点 / 模板 / 设置）。
Pin：commit `b6d27d4`（fix(ui): 术语统一为模板、模板列表卡头与时间格式、复制按钮定宽、编辑框高度），
`src/server/ui.ts` sha256 `fc5e15fdf46a399c7b405db25a40ea9f49ce669a8aaa41bbdb0df98eaef4b2f0`（实测前后一致；期间仓库 HEAD 前进到 `865dfcf`（router 去重），但 `ui.ts` 内容未变，复核结论对 `b6d27d4` 与 `865dfcf` 同时成立）。
运行：`PORT=8893 DATA_DIR=/tmp/ui15 ADMIN_TOKEN=adm node src/dev-server.ts` → `http://127.0.0.1:8893/?token=adm`
（**8896 被别的进程抢先监听了 127.0.0.1，返回伪造的订阅文本，故改用 8893**；空态用 8894 + `/tmp/ui15-empty`）。
数据：订阅开启、2 条本地静态源（8801→40 条 / 8802→44 条，10 种协议）+ 手动节点（ss/vmess/vless+tls/hysteria2）；首轮测量 **88 行**（截图为 88 行时），自动保存用例后 87 行；2 个模板（singbox 1.15 / mihomo）各绑内核。
视口 1440×900 / 1024×768 / 390×844；方法：Playwright 取 `getBoundingClientRect`/`scrollWidth`/`getComputedStyle`/真实 Tab 与点击，非目测。截图 33 张存 `docs/screenshots/r15/`。

## 逐条复核

r14 报告共 17 条（P0-1、P1-1~3、P2-1~7、P3-1~6），按下面 7 组归并实测后逐条结论是：
**已修 6 条**（P0-1、P1-3、P2-2、P2-5、P3-2、P3-6）、**部分已修 3 条**（P1-1、P1-2、P3-4）、**未修 8 条**（P1 无、P2-1 设置页仍是 115/175/363 三种输入宽、P2-3 长名仍无 `title`、P2-4 仍无 busy、「刷新状态」仍假、P2-6 仍无可访问名与焦点陷阱、P2-7 触控区仍 56×22、P3-1 两卡仍等高 279px（body 229 vs 48）、P3-3 复制按钮仍在 x=1341、P3-5 `.grid2` 仍定义两次）。
下面表格是分组证据，问题清单只列本轮新引入/仍需处理的部分（≤8 条）。

| # | 待复核项 | 结论 | 实测证据 |
|---|---|---|---|
| 1 | P0 节点页标题栏 1024/390 塌陷、`全部禁用` 可达 | **已修** | 1024：header 70px（折两行）、`h1` 37×29 单行、`#node-count` 61×24 单行、`全部禁用` x256→334 在视口内；390：header 110px（三行）、`h1` 33×26、`全部禁用` 12→90、`全部启用` 277→355 均在视口内，**真实点击 390 下 `全部禁用` 成功**（计数 87/87→0/87，toast「已全部禁用」），`全部启用` 复原 87/87 |
| 2 | P1 1024/390 三表列可达、横向滚动吞列 | **部分修（源/节点仍坏）** | 390 节点表 `scrollW 362 = clientW`、名称/协议/启用三列全在视口（开关 x331→365）；390 模板表 0 溢出；但 **390 源表 426 vs 362（溢 64）**，操作列 x=363、删除按钮 x373→429 出界；**1024 节点表 802 vs 740（溢 62）**，启用开关 x1013→1047 越过容器右界 997，须横滚 62px 才可见 |
| 3 | P1 节点表行密度 | **部分修** | 行高 **48→43px**（`td{font-size:12.5px;padding:8px 12px}` 生效），520px 容器可见 **11→12 行**；但 `.table-wrap` 仍写死 `max-height:520px`（未采纳 `calc(100vh-320px)`），1440×900 下表格下方空 69px |
| 4 | P1 空态是否合理 | **基本已修** | 仪表盘空态 **0 条进度条**（`.mrow` 数 0，`#client-matrix` 99px，文案「还没有节点，先去「源」页添加订阅」）；模板「还没有模板，点右上角「新建」」+ 卡头「0 个」；源「还没有源，点右上角「添加」」；节点仍只有「没有节点」（无 CTA）；预览空框文案改为「点右上角「生成」…」但仍占 200px |
| 5 | P2 术语/卡头/复制宽度/时间格式 | **已修** | 导航与标题统一为 **仪表盘/源/节点/模板/设置**，编辑页「新建模板/编辑模板」；模板列表新增 card-head「模板列表 **2 个**」；复制按钮定宽 **56px**（8 个全是 56，无抖动）；时间全部本地时区：源「2026/12/2 14:34:04」、模板「2026/12/2 14:25:20」、概览「更新于 2026/12/2 14:33:55」（`getTimezoneOffset=-480`，三者同基准） |
| 6 | 五页×三档 console/pageerror/溢出/弹窗/焦点/toast | **无新增报错，焦点只剩文本框偏弱** | 15 个组合：`document.scrollWidth-clientWidth` **全部 0**、`pageerror` **0**、`console.error` **0**；空态实例同样 0/0；toast 正常（93×37 底部居中）；真实 Tab 取样：按钮/select 得 3px currentColor 环、checkbox 2px `#7aa2ff`、**开关（`input:focus-visible+.track`）得 `0 0 0 3px #1b2740` + `1px #7aa2ff` 可见环**、仅文本输入仍是 accent-soft 淡光晕（与 r14 持平） |
| 7 | 回归重点：新增按钮/弹窗是否都能用 | **6 项全部可用** | 添加源弹窗：开→焦点入 `#add-input`→添加成功（toast「已添加 1 条」、行数 2→3）→删除（confirm「删除该源？<url>」+「已删除」）；节点自动保存：输入后 900ms 触发 `PUT /api/settings` 并刷新计数；密钥轮换：confirm→`POST /api/token`→新 12 位 token；模板绑定保存：「已保存绑定」；预览生成：`POST /api/build`→32515 字符 + stats「singbox 1.15 · 87 节点 · …」；导入文件：filechooser 打开→内容灌入→保存「模板已保存」→删除成功 |

## 发现的问题

### R15-1（P1，回归）仪表盘 1024/390 内部横向溢出 401/434px：`#type-chips` 少了 `.chips` 类

- 位置：仪表盘 `.grid2` 的「协议分布」卡；`ui.ts:265` `<div class="body" id="type-chips">`，`ui.ts:589` 用 `join('')` 拼 10 个 `<span class="chip">`
- 证据：390 下 `#view-subs` `scrollWidth 800 vs clientWidth 366`（溢 434），`grid-template-columns` 被算成单轨 `799.797px`；10 个 chip 全部在同一行（`distinctRows=1`，宽 71+116+76+94+74+57+70+81+69+59+padding=799.8）——span 之间**没有空白/换行点**，`.chips{display:flex;flex-wrap:wrap}` 又没挂上去，于是整串不可断行，把网格列撑到 800px。1024 下同因溢 401px，右侧「协议分布」被裁（`r15-subs-1024.png` 里 tro… 截断）；390 下「客户端支持」的 88 计数整块被推到视口外（`r15-subs-390.png`）
- 验证：给 `#type-chips` 加上 `chips` 类后，390 立即 `viewOf 0`、chip 折 3 行、卡宽 800→364（`r15-subs-390-fixed-chips.png`）
- 改法：`<div class="body chips" id="type-chips">`（或 `entries.map(...).join(' ')`），并补 `.grid2{grid-template-columns:repeat(2,minmax(0,1fr))}` 防再次被 min-content 顶开

### R15-2（P1，遗留）390 下源表仍溢出 64px，删除按钮在视口外

- 位置：源页 `#view-sources .table-wrap`（`ui.ts:286` 7 列）
- 证据：390 下 `scrollW 426 vs clientW 362`；可见列 源@13 / 流量@177 / 状态@305 / 操作@363，删除按钮 `x=373..429`（容器右界 375）→ 手机上看不到也点不到删除。根因是 `@media(max-width:620px)` 只隐藏了第 4 列（节点），前两列 `源`（长 URL）+ `流量`（"6.0 GB / 100 GB"）仍不可压缩
- 改法：620 以下再隐第 2 列（流量）或把「源」列 `max-width:44vw;text-overflow:ellipsis`，并把操作列 `position:sticky;right:0`

### R15-3（P1，遗留）1024 下节点表仍溢 62px，`启用` 列初始不可达

- 位置：`#view-nodes` 7 列 + `@media (max-width:1000px)` 的隐藏规则（`ui.ts:139-146`）
- 证据：1024 视口不触发 1000px 断点，表 `802 vs 740`，`启用` 表头 x=1001、开关 x=1013→1047，容器右界 997 → 首屏看不到开关，必须横滚 62px（横滚后名称列左移出界）。断点阈值差 24px 是硬伤
- 改法：把该断点提到 `max-width:1040px`（或与 `--bp` 变量统一），并给 `.table-wrap` 加 `td:last-child{position:sticky;right:0}`

### R15-4（P2，未修）无障碍三处原封不动：同名「复制」、开关无名字、弹窗无焦点管理

- 位置：`#urls` 8 个复制按钮、`#node-body` 87 个开关、`#add-modal`
- 证据：8 个按钮 `aria-label=null`、`title=null`，无障碍名全是「复制」；`<input type="checkbox" data-node=…>` 同样 `aria-label=null`（焦点环已修，见上表第 6 项）；弹窗 `main.inert=false`、背景仍有 128 个可聚焦元素，连按 Tab：`add-input → add-cancel → add-confirm → BODY → 背景 button → 背景 nav`（第 4 步就逃出弹窗），Esc 关闭后焦点停在 `BUTTON`（未归还 `#add-source`）；仅 `role=dialog aria-modal=true` 与「初焦点入输入框」两项达标
- 改法：`aria-label="复制 Clash 订阅链接"`、`aria-label="启用节点 "+tag`；打开弹窗时 `main.inert=true` 并在 `keydown` 里做首尾焦点循环，关闭时 `focus()` 回触发按钮

### R15-5（P2，未修）没有 loading/busy；「刷新状态」仍是假刷新；破坏性操作仍用原生 confirm

- 位置：`#save-settings`、`#save-bind`、`[data-rotate]`、`#preview`、`#refresh-src`、`#node-disable-all`
- 证据：点「保存」/「保存绑定」后 `disabled=false`、`aria-busy=null`、`#set-msg` 恒为空串，反馈只有 toast；`#refresh-src` 点击后只发 4 个本地 GET、`/api/build` 命中 **0 次**，toast 永远停在「正在刷新…」；轮换/删除/全禁用/全启用全部是原生 `confirm()`（实测 5 条文案），与自绘「添加源」弹窗两套风格
- 改法：`busy(btn,on)` 置 `disabled+aria-busy`；「刷新状态」改走 `POST /api/build` 或改名「重新读取」；`confirm()` 收敛到复用的自绘确认弹窗

### R15-6（P3）触控区偏小；390 下订阅链接文本被整列隐藏

- 位置：`.btn.link`、`.switch .track`、`@media(max-width:620px){.urls .v{display:none}}`
- 证据：`.btn.link`（复制/编辑/删除）实测 **56×22**，`.track` **34×20**（`input` 15×15 且被 track 遮住，Playwright `click(input)` 直接超时：`<span class="track"> intercepts pointer events`），均 < 44px 触控基线；390 下 `.urls .v` `display:none`，仪表盘只剩「Clash / 复制」，用户看不到也无法核对链接（8 行全部如此）
- 改法：`@media(max-width:900px){.btn.link{min-height:36px;padding:8px 10px}.switch .track{width:40px;height:24px}}`；390 下 `.urls .v` 改为单行 `text-overflow:ellipsis` 保留可见

### R15-7（P3）长服务器名仍不可查全文；模板删除确认用的是占位名

- 位置：`#node-body td.mono`（第 3 列）、`loadConfigs()` 的 `data-del`
- 证据：1440 下 8 个单元格 `scrollWidth>clientWidth`（例 `node-11.edge-example-domain-with-a-very-long…` 658 vs 399），`title` 属性仍为 `null`；点删除时弹窗文案是 **`删除「该模板」？`**（`b.dataset.name` 未赋值），而源页同类弹窗已能显示具体 URL
- 改法：渲染时 `title="'+esc(n.server)+'"`；`data-del` 旁补 `data-name="'+esc(c.name)+'"`

## 截图索引（`docs/screenshots/r15/`，33 张）

五页×三档：`r15-{subs,sources,nodes,configs,settings}-{1440,1024,390}.png`；
重点：`r15-nodes-1024.png`（启用列出界）、`r15-nodes-390.png`（三列全可达）、`r15-nodes-disabledall-390.png`（390 点全禁用成功）、
`r15-subs-390.png`（溢出 434px 裁掉计数）、`r15-subs-390-fixed-chips.png`（加 `.chips` 后 0 溢出）、`r15-sources-390.png`（删除出界）、
`r15-modal-1440.png`、`r15-preview-1440.png`、`r15-configs-after-import-1440.png`、`r15-nodes-longname-1440.png`、`r15-focus-input-1440.png`、`r15-focus-switch-1440.png`（开关键盘焦点环）、
空态：`r15-empty-{subs,sources,nodes,configs,settings}-{1440,390}.png`（8894 全新数据目录）。

## 总评

这一轮把 r14 的 P0 真正收口了：三档视口下节点页标题栏不再塌陷，`全部禁用/启用` 在 390 里可点且实测生效，表格行高降到 43px、空态不再画 0% 进度条，术语/卡头/复制宽度/时间格式四项一致性工作在三个页面都能实测验证，新增的 6 个交互（添加源、自动保存、轮换、绑定、预览、导入）没有一个是坏的。
但响应式只修了「节点表 390」这一格：390 源表溢 64px 让删除按钮出界、1024 节点表溢 62px 让启用列初始不可达，而仪表盘因为 `#type-chips` 漏挂 `.chips` 被撑到 800px，在 1024/390 双双溢出 401/434px 并裁掉「客户端支持」计数——这是本轮唯一的新回归。
是否还有 P0/P1：**没有 P0；有 3 条 P1**（R15-1 仪表盘横向溢出为回归，R15-2 源表 390、R15-3 节点表 1024 为遗留），建议连同 R15-4 的无障碍焦点管理一起排进下一轮。
