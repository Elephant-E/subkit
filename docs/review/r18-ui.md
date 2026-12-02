# 第 2 轮 UI 审核：模板分组列表与整体设计一致性（r18-ui）

Pin：`1d80351`（fix: 第2轮功能复核）。`git diff ee10e76..1d80351 -- src/server/ui/` 为空 ⇒ UI 三文件内容即 `ee10e76`（「模板表列改用类名控制显隐」）。只读 `src`，无 git 写、无 npm install。轮内 HEAD 由 `6765cec` 前进到 `1d80351`（非本 agent 提交），下列 sha256 为实测期间实际被服务的内容，全程未变：

- `index.ts` `c4dafd9e6a38d092815531943dd25ac9970a2ab630e972a423eda3e1f348747e`（234 行）· `script.ts` `5a2cd85b20638dfe350319765e2b722f718fcdbde985e6f3eb7b6a870f988d6a`（819 行）· `styles.ts` `d08cc6467000d6e4384ff8e0b5a5b4acb8be31cef77cdbcf5a7fc39e8ef868db`（259 行），均在 `src/server/ui/` 下

运行：`PORT=8889 ADMIN_PATH=panel ALLOW_PRIVATE_SOURCES=1 DATA_DIR=/tmp/r18ui-23228/data node src/dev-server.ts` → `http://127.0.0.1:8889/panel`（8889 专用，8899/8901/8902/8904/8905/8888 全程未碰）。
数据：订阅开启 token `uwzj7j4loyom`；6 模板 = Clash×2（主/备用）、sing-box×1（1.15）、Surge、Quantumult X、Loon 各 1；绑定 mihomo=主-Clash、singbox=主-sing-box；1 条本地源（`127.0.0.1:8123`，3 节点 + `Subscription-Userinfo`）+ 1 条手动节点 → 4 个启用节点。临时数据（8 个批量模板、超长名称模板、长名节点、20 条源）只在用例内造并删净，结束时回到 6 模板 / 2 绑定 / 4 节点。
视口 1440×900 / 1024×768 / 390×844；方法：Playwright（独立 `chromium.launch`，不共用 MCP 浏览器）+ `getBoundingClientRect`/`getComputedStyle`/`scrollWidth` + 真实键盘 Tab 与鼠标 + `pageerror`/`console.error` 双路捕获；截图 `docs/screenshots/r18/`。dev-server 轮内被外部 `SIGTERM` 杀死 1 次（日志只有正常 listen 行），已重启并复核数据未变。

## 1. 模板分组列表（新）：层级 / 行高 / 列宽 / 对齐 / 间距 / 空分组

**结论：通过**——分组行与数据行层级清晰、行高列宽与节点页同尺、表头与单元格文字零错位、分组间距上疏下密、空分组不渲染。

| 检查点 | 实测 | 判定 |
|---|---|---|
| 分组集合 | 6 模板 → 5 段：`CLASH 2 个 使用中`、`SING-BOX 1 个 使用中`、`SURGE 1 个`、`LOON 1 个`、`QUANTUMULT X 1 个`；Surfboard/Quantumult 无行 | ✅ 空分组不显示 |
| 分组行样式 | 12px/600 + uppercase + `letter-spacing:.72px` + `--text-2`；计数 11.5px `--text-3`；`使用中` = `.tag` 蓝 pill 11px | ✅ 与数据行（12.5px/500 白）区分清楚 |
| 行高 | 数据行 **43.8px**（= 节点页 43.8）；分组行 37.8（首）/43.8 | ✅ 与其它页同尺 |
| 列宽 | 名称 369.1 / 版本 96 / 更新 467.5 / 使用 84 / 操作 139.5（表宽 1156） | ⚠️ 更新列占 40%，见 R18-3 |
| 列对齐 | 表头文字 x = 单元格文字 x：名称 269、版本 809.1、更新 905.1、使用 1201.5；开关 x=1201.5=使用列+12 | ✅ 零错位 |
| 分组间距 | 上一数据行底→标签顶 **19.5px**；标签底→本组首行顶 **9.3px** | ✅ 上 19.5 / 下 9.3 |
| 版本列条件 | 有 sing-box → `名称 版本 更新 使用 (空)`，sing-box 行 `1.15` 其余空；删掉唯一 sing-box → `名称 更新 使用 (空)`，`colspan` 5→4 | ✅ 整列消失 |
| 折行 | 390 宽分组行 `nameLines=1`、`colSpan=5`，无错位 | ✅ |

三处 polish（不影响可用性）：分组标签 x=273 vs 名称 x=269（`tpl-section` 内边距 16px、数据行 12px → **4px 右偏**）；末列表头为空 `<th class="col-act"></th>`（源/节点页都写「操作」）；分组行 hover 变 `rgb(31,32,35)` 但 `cursor:auto`、点击无响应。截图 `r18-01-configs-grouped-1440.png`、`r18-02-section-hover-1440.png`、`r18-15-version-col-on-1440.png`、`r18-16-version-col-off-1440.png`。

## 2. 与其它页对比（源 / 节点 / 模板 / 设置）

**结论：同一套设计语言，核心令牌逐项相同；2 处明确不一致（卡片头高度、表头 sticky），另 1 处列宽分配差异。**

| 令牌 | 源 | 节点 | 模板 | 设置 |
|---|---|---|---|---|
| 页标题 h1 / 卡片标题 / meta | 19px/650 · 13.5px 600 · 12.5px `#8f8f9a` | 同 | 同 | 同 |
| 卡片圆角 / 边框 / 底色 / 视图间距 | 10px · `#26262a` · `#151517` · 16px | 同 | 同 | 同 |
| 卡片头高 / 内边距 | 48 · 12px 16px | **55** | 48 | 48 |
| 表头 th | 12px/500，8px 12px，h34.5 | 同 | 同 | — |
| 单元格 td | 12px mono，8px 12px | 12.5px，8px 12px | 12.5px，8px 12px | — |
| 数据行高 / 按钮高 | 38.5 / 30px | 43.8 / 30px | 43.8 / 30px | — / 30px |

- **不一致 1（R18-1）**：模板表头 `th{position:sticky;top:0}` **完全失效**，源页生效。滚 250px：源页 th 113→**18**（贴视图顶）；模板页 th 113→**−137**（整行滚走）。原因：模板表外层 `#config-list.fill` 带 `overflow:auto`（不滚也成滚动容器），sticky 绑到它永不触发；源/节点用 `.table-wrap{overflow:visible}`，绑到 `.view`。
- **不一致 2（R18-4）**：节点页卡片头 **55px**，其余三页 48px。节点卡头放了 30px 的 `.btn`（保存），源页放的是 `.btn.link`（刷新状态，高 auto）→ 30+24 内边距+1px 下边框=55。
- **列宽分配（R18-3）**：同为「更新」列，源页 249.8px vs 模板页 **467.5px**；模板页名称 369.1 vs 源页 249.8，中段因此留 ~330px 空白。
- 轻微：源页整表 `mono 12px`，节点/模板页首列 sans 12.5px、仅服务器/版本/更新用 mono；源页行高 38.5 与节点/模板 43.8 不同（列内无 21px 控件）。
- 截图：`r18-03-page-{subs,sources,nodes,configs,settings}-1440.png`、`r18-22-sources-sticky-1024.png`、`r18-21-sticky-overlap-1024.png`。

## 3. 模板弹窗：类型切换 / 版本显隐 / 骨架 / 行内错误 / 格式化 / 保存取消

**结论：6 项里 6 项符合设计；唯一不一致是「取消」与「Esc / 遮罩」的确认行为（R18-2）。**

| 检查点 | 实测 |
|---|---|
| 类型切换 / 版本显隐 / 骨架 | 依次点选 7 类（Clash / sing-box / Surge / Loon / Quantumult X / Surfboard / Quantumult），原生 select 值与骨架同步；版本字段：sing-box `field`+`display:flex` rect **354×53.3**，其余 6 类 `field hide`+`display:none` rect **0×0**，切回恢复；骨架长度 singbox 166 `{"log":{…`、mihomo 121 `mixed-port: 7890`、surge/loon 73 `[Proxy]{nodes}`、quanx 81 `[server_local]`、surfboard 102 `[General]`，`dataset.skeleton='1'` |
| 行内错误 | sing-box 键入 `{"log": ,}` 后 500ms：`#edit-validate` = `Unexpected token ',', "{"log": ,}" is not valid JSON`、高 **19.2px**，全程 **0 条 pageerror**（r17 的 `validateTimer` 已修好） |
| 格式化 | 非法：行内红字、不弹 toast、不关窗；合法：2 空格缩进重排、`#edit-validate` 清空（h=0）、toast `已格式化为 JSON` |
| 保存 | 新建 → toast `模板已保存`、关窗、列表即时刷新（SING-BOX 组 1→2）；编辑 → 改名保存 toast `模板已保存`、`bindings.mihomo` 不变、开关仍 checked |
| 取消 / Esc / 遮罩 | 「取消」→ `confirm('放弃未保存的修改？')` 生效；**Esc 与点遮罩（8,8）直接关闭、无确认**（`dialogs=[]`），未保存内容静默丢弃 → R18-2 |
| 焦点/语义 | focus 落 `#edit-name`；`main` 置 `inert`；`role=dialog` + `aria-modal` + `aria-labelledby`；弹窗宽 760 |

截图 `r18-04-modal-singbox-1440.png`、`r18-05-modal-inline-error-1440.png`、`r18-06-modal-format-error-1440.png`、`r18-07-modal-format-ok-1440.png`、`r18-08-after-save-grouped-1440.png`、`r18-09-modal-focus-1440.png`。

## 4. 仪表盘：标题 / 概览 4 格 / 未配置模板 / 链接顺序与整行复制

**结论：5 项全部符合。**

| 检查点 | 实测 |
|---|---|
| 标题右侧 | `#view-subs header.page` 子节点 = `["H1:仪表盘","LABEL.switch"]`，`.pill` 数 **0** |
| 概览 4 格 | 可用节点 4 / 订阅源 1 / 失败源 0 / 状态「已开启」；四个 `<b>` 均 `20px/600`、`background rgba(0,0,0,0)`（第 4 格不是 pill） |
| 未配置模板 | 7 行矩阵中 Clash、sing-box 已绑→无标记；其余 5 行各 1 个 `.tag-warn`「未配置模板」，**恰 5 个**，x 均 741.5 |
| 链接顺序 | 9 行 = 自适应 / 通用 / Clash / sing-box / Surge / Loon / Quantumult X / Surfboard / Quantumult；`.row{cursor:pointer}` |
| 整行复制 | 点行 → toast `已复制到剪贴板`，剪贴板 = `…/sub?token=uwzj7j4loyom&clash`；点按钮 → `复制→已复制`，1s 复原、无 toast |

细节：带 `未配置模板` 的行 29.8px、无标记行 28.8px（同一列表 1px 不齐，R18-6）；0 启用节点时矩阵退化为「还没有节点，先去「源」页添加订阅」。截图 `r18-10-dashboard-1440.png`、`r18-11-copy-feedback-1440.png`、`r18-26-dashboard-zero-1440.png`。

## 5. 三档视口 1440 / 1024 / 390 × 五页

**结论：15 组合控制台 0 错误、0 页面横向溢出；表格列均可达，唯 390+超长名称时模板表内部横滚（R18-5）。**

| 视口 | 源可见列 | 节点可见列 | 模板可见列 | 分组行 |
|---|---|---|---|---|
| 1440 | 源 流量 到期 节点 更新 状态 操作 | 名称 协议 服务器 端口 传输 来源 启用 | 名称 版本 更新 使用 (空) | 5 段单行 |
| 1024 | 源 流量 节点 状态 操作 | 名称 协议 服务器 启用 | 名称 **版本 使用** 操作 | 5 段单行 |
| 390 | 源 状态 操作 | 名称 协议 服务器 启用 | 名称 使用 操作 | `nameLines=1` 未折行 |

- `documentElement.scrollWidth-clientWidth`=**0**、`#view-*` 自身溢出=**0**（15/15）；`console.error`+`pageerror`=**0 条**（15/15，含弹窗、切类型、键入校验在途请求）。
- 1024 关键回归：模板表只隐藏 `更新`，「使用」（绑定开关）与编辑/删除仍可达——`ee10e76` 把 nth-child 换成 `.col-updated/.col-version` 后成立；退回旧规则会在 1024 吃掉「使用」、无 sing-box 时连「操作」一起吃掉，故该提交判定修对。390 终态 6 模板实测：表宽 362 = 可视 362、`listOver=0`、编辑按钮右缘 305.5 < 390（自然数据不溢出，`r18-30-configs-390-final.png`）；`r18-12-*` 15 张为当时的 7 模板（含超长名）状态，其中 `r18-12-configs-390.png` 即 R18-5 的现场。

## 6. 细节：hover / focus 环 / 开关色 / 空状态 / 截断 / 复制反馈

- **focus 环**：键盘 Tab 后导航、`新建`、`编辑`、`删除` 稳定值均 `2px solid rgb(122,162,255)` + `offset:2px`；开关轨道 `box-shadow 0 0 0 3px rgb(27,39,64)` + `1px solid rgb(122,162,255)`。`.btn{transition:.12s}` 让 outline 也过渡，聚焦后立刻读 computed 会得到 `3px currentColor` 中间态（约 120ms 归位），非缺陷。
- **开关 / hover 态**：开 `rgb(74,222,128)`（36×21，thumb `translateX(15px)`）、关 `#33343a`，与仪表盘开关同色；数据行 hover td 底色 `rgb(31,32,35)`（模板/节点/源一致），分组行同样变色但不可点（R18-6）。
- **空状态**：模板「还没有模板，点右上角「新建」」、源「还没有源，点右上角「添加」」、仪表盘「还没有节点，先去「源」页添加订阅」——同为 `.empty` 26px 12px / 12.5px / `#8f8f9a`，句式统一。
- **长名称**：模板 42 字名把名称列撑到 **540.1px**（`scrollWidth=clientWidth=540`，省略号不触发），并把 `更新` 从 467.5 压到 296.4（列宽随数据漂移）；节点长名 431.6px 时 `scrollWidth 485 > 432` 省略号生效；`td{max-width:280px}` 在 auto 布局下对两者都不起作用。
- 截图 `r18-17-focus-primary-1440.png`、`r18-13-longname-1440.png`、`r18-27-longname-390.png`、`r18-28-longnode-1440.png`、`r18-24-empty-configs-1440.png`、`r18-25-empty-sources-1440.png`。

## 发现的问题

- **R18-1（P2，新）模板表头 sticky 完全失效**：`styles.ts:103`（`th{position:sticky;top:0}`）+ `styles.ts:116`（`.fill{overflow:auto}`）→ `index.ts:129` 的 `#config-list` 成了不滚动的滚动容器。证据：20 行数据滚 250px 后模板页 th 到 −137、源页 th 停在 18。影响：模板多于一屏时失去列标题，与源/节点页体验不一致。改法：`#config-list{overflow:visible}`（或 `.card > .fill{overflow:visible}`）。
- **R18-2（P2，新）Esc / 点遮罩关闭模板弹窗不做确认**：`script.ts:337-343` 直接调 `closeEditModal()`，而「取消」走 `confirm('放弃未保存的修改？')`（`script.ts:654-655`）。证据：无改动/有改动两种情况下按 Esc、点 (8,8) 均 `dialogs=[]` 且弹窗立即消失。影响：大段模板内容误按 Esc 即丢，用户预期与「取消」不一致。改法：Esc/遮罩统一走同一「脏检查」分支（`edit-content` 与名字相对打开时值有变化才 confirm）。
- **R18-3（P2，新）模板表「更新」列过宽且列宽随数据漂移**：`styles.ts:142-144` 只固定版本/使用/操作，名称与更新吃剩余空间（auto 布局按内容分配）。实测 1440：更新 467.5（占 40%，文本左侧对齐后右侧 ~330px 空），源页同内容列只 249.8；出现 42 字长名后名称 369.1→540.1、更新 467.5→296.4。改法：给 `th.col-updated/td.col-updated{width:180px}` 或 `table-layout:fixed` + 名称 `width:auto`。
- **R18-4（P3，新）节点页卡片头 55px vs 其它页 48px**：`index.ts:108` 的 `.card-head` 里放 30px `.btn`（保存），源页放 `.btn.link`。影响：跨页卡片头不等高（仅 7px，肉眼可辨）。改法：统一卡头内按钮样式（`.btn.link`）或 `.card-head .btn{height:28px}`。
- **R18-5（P3，新）390 + 超长模板名时表格内部横滚**：名称列被撑到 540 → 表 471.5px > 可视 362px，`#config-list` 内部横溢 109px，编辑按钮右缘 415 > 390（需横滚才可点）；自然数据下 390 档 0 溢出。改法：`td.n{max-width:200px}` 配合 `table-layout:fixed`，或 `.tpl-table td.n{overflow:hidden;text-overflow:ellipsis}` 在 fixed 布局下生效。
- **R18-6（P3，新）零散细节**：分组标签 4px 右偏（`styles.ts:145` 16px vs 数据行 12px）；末列表头为空未写「操作」；分组行 hover 高亮但不可点（`tbody tr:hover td` 无差别命中）；仪表盘矩阵带 tag 行 29.8px vs 28.8px。

## 结论

本轮无 P0、无 P1：分组列表的层级、行高、列对齐、空分组抑制、版本列条件出现全部达标，1024/390 两档的列可达性经 `ee10e76` 修复后成立，弹窗与仪表盘的功能项 6/6、5/5 通过。
剩余 3 条 P2（R18-1 sticky 失效、R18-2 Esc/遮罩不确认、R18-3 更新列过宽且随数据漂移）与 3 条 P3 均属 polish 级，每条都是 1–2 行 CSS/JS 改动，不动数据、不动协议输出。
可以收敛：建议把 R18-1、R18-2 与 R18-3 一并收掉（合计约 6 行），P3 三项可留到下一轮；若 HEAD 再移动，请先复核上面三个 sha256 是否仍为本轮实测版本。
