# 重构后管理面板 UI/行为复核（r17-ui）

Pin：`118c9f1`（fix(ui): .hide 加 !important 修正版本字段在非 sing-box 类型下仍显示；类型下拉改用共享元数据），
只读 `src`，无 git 写、无 npm install。HEAD 轮内未移动，`git status` 干净。

UI 三文件 sha256（pin 时刻，轮内未变）：

- `src/server/ui/index.ts` `c4dafd9e6a38d092815531943dd25ac9970a2ab630e972a423eda3e1f348747e`（234 行）
- `src/server/ui/script.ts` `42d961b232cab12770bca435406b4ecba5b67cd78ebd9225e6b630c6b537f0b7`（806 行）
- `src/server/ui/styles.ts` `d916f6c3327d3cf2df1c5e6f59f299888681d7c28b6ef931378112bb526dea55`（252 行）

运行：`PORT=8890 ADMIN_PATH=panel ALLOW_PRIVATE_SOURCES=1 DATA_DIR=/tmp/r17-ui/data node src/dev-server.ts`
→ `http://127.0.0.1:8890/panel`（8890 专用；8899/8901/8902/8904 全程未碰）。
数据：订阅开启（开关点击，token 自动生成 `lhxayxc8yyqj`）；2 条本地静态源（`127.0.0.1:8111` → 3 节点 base64 / `127.0.0.1:8112` → 2 节点 uri-list，带 `Subscription-Userinfo`）；手动 3 条节点（ss / vmess / trojan）→ 共 **7 节点**。
视口 1440×900 / 1024×768 / 390×844；方法：Playwright 真实点击/键入 + `getBoundingClientRect`/`getComputedStyle`/`scrollWidth` + `pageerror` + `console.error`（Node 侧 `page.on`）两路捕获 + DOM 直接读数，非目测。截图存 `docs/screenshots/r17/`（31 张）。

> 环境备注：本轮 dev-server 先后被外部 `SIGTERM` 打断 5 次（非应用自身退出，`/tmp/r17-ui/server.log` 只有正常 listen 行），已用看门狗脚本自动拉起并逐批复核数据（`/tmp/r17-ui/data` 未损坏：结束时 7 模板 / 7 类绑定 / 7 节点 / token `lhxayxc8yyqj`）；期间共享 Playwright 浏览器曾被并发会话切到 `127.0.0.1:8904`，故所有测量均改为独立 `browser.newContext()` 并在每次断言前用 `location.href` 校验目标站点。

## 逐项实测（本轮清单 1–7）

| # | 清单项 | 结论 | 实测证据 |
|---|---|---|---|
| 1 | 模板弹窗：版本字段真消失 / 骨架随类型 / 校验行内 | **版本字段已修，行内校验整条失效** | 初建 sing-box：`#version-field` class `field`、`display:flex`、`rect 53×354`；切 Clash / Surge / Quantumult X 三次均为 class `field hide`、`display:none`、`rect 0×0`；切回 sing-box 回到 `53`。骨架随类型切换（内容长度与头 46 字符）：singbox `166 {"log":{…` / mihomo `121 mixed-port: 7890` / surge `73 [Proxy]{nodes}` / quanx `81 [server_local]`（`r17-04-modal-singbox-1440.png`）。**行内错误：键入路径 0 次生效**（`r17-18-typing-no-inline-error-1440.png` → `#edit-validate` 空、`rect h=0`）；只有「格式化」路径行内报错：`#edit-validate` 高 **19px**、文本 `Unexpected token ',', "{"log": ,}" is not valid JSON`（另一例带行列 `第 1 行 第 28 列：Expected ',' or '}' after property value`），且**全程未创建 #toast 元素**（`r17-05b-format-inline-error-1440.png`）。见 R17-1 |
| 2 | 模板列表：版本列条件出现 / 「使用」互斥 / 删除在用模板 | **前两项通过，删除按钮完全点不动** | 有 sing-box 时表头 `名称 版本 更新 使用`，singbox 行版本 `1.15`、其余 `-`；删掉 2 个 sing-box 模板（API DELETE 200/200）后表头变 `名称 更新 使用`，版本列整列消失（`r17-16-configs-no-singbox-1440.png`）。互斥：绑定「模板-sing-box-2」后 `模板-sing-box-1.15` 自动 `checked=false`，7 类 checked 恒为 7，`bindings` 每类恰 1 个 id（`r17-07-configs-exclusive-1440.png`）。删除：点「删除」抛 `ReferenceError: label is not defined`，`confirm` 不弹、无 DELETE、列表 8→8 不变（`r17-08-delete-click-noop-1440.png`），`已删除并解除绑定` 提示分支不可达。见 R17-2 |
| 3 | 仪表盘：标题右侧只有开关 / 第 4 格普通粗体 / 未配置模板 / 链接顺序 / 整行复制 | **五项全部符合** | `#view-subs header` 子节点 `["H1","LABEL.switch"]`，`.pill` **0** 个；概览 4 格，第 4 格为 `<b id="ov-state">` `20px/600`、背景 `rgba(0,0,0,0)`（非 pill）；解绑 Quantumult 后该行出现 `span.tag-warn`「未配置模板」，其余 6 行无，重新绑定后消失（`r17-09`）；链接 **9 行**顺序实测 = 自适应 / 通用 / Clash / sing-box / Surge / Loon / Quantumult X / Surfboard / Quantumult；每行 `cursor:pointer`，点行内 `.v` → toast「已复制到剪贴板」，剪贴板实测 = `http://127.0.0.1:8890/sub?token=…&clash`（`r17-10-dash-row-copy-1440.png`） |
| 4 | 订阅链接行为（curl，token `lhxayxc8yyqj`） | **路由与 409 正确，base64 少节点** | A 无参+UA `clash-verge/1.7.1`（已绑）→ 200 `text/yaml` 1723B（mihomo 配置）；B 无参+UA `Quantumult/1.0.0`（未绑）→ 200 `text/plain` 752B **base64**（自适应退化成立）；C 无参+UA `curl/8.4` → 200 base64 752B；D `&sub` → 200 base64 752B；E `&clash` → 200 yaml 1723B；F `&sb` → 200 `application/json` 2870B；G `&surge` → 200 809B；H `&quanx` → 200 784B；I `&quantumult`（未绑）→ **409**「未绑定 Quantumult 模板…」。完整性：clash 97 行含 `proxies/proxy-groups/rules`、`x-subkit-nodes: 7`、`x-subkit-version: 1.15`；sb `outbounds 8`（7 节点 + selector）；surge 含 `[Proxy]/[Proxy Group]/[Rule]`；**base64 仅 5 行 / `x-subkit-nodes: 5`、`x-subkit-skipped: 2`** → 见 R17-3 |
| 5 | 下拉组件（开/关、Esc、点外部、贴底、贴右） | **前四项通过，贴右不夹取** | 关闭态 `.sel-pop.hide` `display:none`；点 `.sel-btn` → `sel open`、pop 742–880 可见（`r17-11`）；Esc → 回 `sel`+`hide`；点外部（700,120）→ 同样关闭；视口 780 时贴底打开 `#set-mask` → class `sel open sel-up`，pop 562–700 位于按钮（top 706）**之上**且未出视口（`r17-12-select-flip-up-780.png`）。贴右：390 宽自然数据 pop 全在视口内（`#node-type` 12–123、`#node-origin` 116–228，溢出 0）；超长选项强制溢出时 pop 358 宽、右溢 **84px** 且未加 `sel-end`（`r17-13-select-390-rightalign.png`）→ 见 R17-5。附：`.sel-btn` 无 `aria-expanded`，`role=listbox` 有但 `aria-activedescendant` 无 |
| 6 | 三档视口（1440/1024/390）× 五页：console 错误 / 页面横向溢出 / 表格列可达 | **全 0** | 15 个组合：`documentElement.scrollWidth-clientWidth` **0**、`#view-*` 自身 `scrollWidth-clientWidth` **0**、`.table-wrap` 溢出 **0**；表头单元格无越界（窄屏隐藏列 rect `0-0`）：源表 1440 `操作 1285-1413`、390 `操作 283-375`；节点表 390 `启用 285-375`；模板表 390 `名称 13-240`、操作 `240-375`。`console.error`+`pageerror` 15/15 组合 **0 条**（`r17-14-*-{1440,1024,390}.png`）；但**一旦在模板弹窗里输入**即每次键入抛 1 条 `ReferenceError: validateTimer is not defined`（R17-1），静态扫描捕捉不到 |
| 7 | 关键交互：加源立即拉取 / 粘贴识别 / 保存设置 / 保存模板 | **全部正常** | 加源：`#add-confirm` 后立即 `GET /api/nodes?refresh=1`，toast「已添加 2 条，解析 5 个节点」，源表 2 行均为「正常」且带 `6.0 GB / 100 GB`、到期 `2027/1/1`（`r17-02-sources-1440.png`）。粘贴手动节点：450ms 后 toast「识别 3 个节点（uri-list）：手工-SS、手工-WS、手工-TR」，900ms 自动保存 + 点「保存」toast「已保存 3 条节点」，计数 5/5→7/7（`r17-03-nodes-1440.png`）。保存设置：toast「设置已保存」，`updateInterval 12`、`naming.emoji true` 落库、token 不变（`r17-15`）。保存模板：7 类各存一次，7/7 均 toast「模板已保存」并按类型正确落 `core`（`r17-06-configs-bound-1440.png`）；非法内容保存 → toast「不是合法 JSON: …」且弹窗不关（`r17-19`） |

## 发现的问题

### R17-1（P1，重构引入）模板弹窗实时校验整体失效：`validateTimer` 从未声明
- 位置：`src/server/ui/script.ts:638-639`（`clearTimeout(validateTimer); validateTimer = setTimeout(validateContent, 500);`），全文只有这两处出现该名字（`parseTimer`/`manualTimer` 都有 `let` 声明，唯它没有）
- 证据：页面内 `typeof validateTimer === "undefined"`；键入 `{"a":1,}` 等 1.2s 后 `#edit-validate` 文本为空、`rect h=0`，无 toast；每键入一次页面抛 1 条 `Uncaught ReferenceError: validateTimer is not defined`（`r17-18`、`r17-19`）。只有「保存」时才由服务端返回 400 并以 toast 报「不是合法 JSON: …」
- 影响：清单第 1 项「校验错误行内显示」实测不成立；用户写完才在保存时被拒，边写边校验的设计意图丢失
- 改法：`let validateTimer = null;`（与 `manualTimer` 同样式），并顺手在 `syncVersionField` 切类型后补一次 `validateContent()`

### R17-2（P1，重构引入）模板「删除」按钮完全不可用：handler 引用未定义的 `label`
- 位置：`src/server/ui/script.ts:504`（`'「' + label + '」正在使用中…'`），`label` 只存在于 `enhanceSelect()` 的局部作用域，行内已有 `b.dataset.name`
- 证据：点任意模板行「删除」→ `pageerror: label is not defined`，`confirm` 计数 **0**、模板数 **8→8** 不变（`r17-08-delete-click-noop-1440.png`）；同样按钮在“未绑定”模板上同样失效，故不存在“只在绑定态出错”的分支
- 对比：`DELETE /api/configs/:id` 本身正常（200/200），且删除后服务端会自动清掉 `bindings`（删完 2 个 sing-box 模板后 `bindings.singbox` 消失、7→6），`/sub?sb` 返回 409 而非 500
- 改法：`const label = b.dataset.name || '';`

### R17-3（P1）通用（base64）订阅漏掉手动节点：有源站原始链接时不再 union
- 位置：`src/server/subscribe.ts:385-390`（`const list = links.length > 0 ? links : toUris(named);`，`links` 只来自源站，`manualNodes` 不进它）
- 证据：7 个启用节点（5 个来自 2 条源 + 3 条手填，其中 1 条 ss 与源内节点同 key 被合并，故总数为 7）→ `&sub` 输出解 base64 只有 **5 行**，`x-subkit-nodes: 5`、`x-subkit-skipped: 2`；同数据 `&clash` = 7 proxies、`&sb` = 8 outbounds、`&surge`/`&quanx` 也含全部节点 → 只有 base64 一条通道丢节点，且丢的正是面板里手填的节点
- 改法：`const list = [...links, ...toUris(manualNamed)]` 按 `nodeKey` 去重，或直接 `toUris(named)` 并在能保留原始链接时做 map 替换

### R17-4（P2，新）切类型不清旧内容：`.hide` 修好了，但“骨架/合法性”跟着类型漂移
- 位置：`src/server/ui/script.ts:604-608`（`if (!ta.value.trim() || ta.dataset.skeleton === '1') fillSkeleton(kind);`）
- 证据：先键入内容（`dataset.skeleton` 变 `'0'`）再把类型从 sing-box 切到 Surge，文本框仍是 `{ "log": { "level": "inf`（sing-box JSON），`#edit-validate` 被清空，界面上没有任何「内容与类型不匹配」提示；此后只能靠保存时服务端 400 + toast 兜底
- 建议：切类型时若内容判为“非本类型格式”或用户未改过骨架就重填骨架，至少补跑一次 `validateContent()` 并保留错误

### R17-5（P3，新）下拉贴右分支不夹取：两侧都放不下时右侧溢出 84px
- 位置：`src/server/ui/script.ts:66-80`（`overflowLeftAnchor` / `overflowRightAnchor` 比较后只决定是否 `sel-end`，不做 `left` 夹取）
- 证据：390 宽下把 `#node-origin` 末项改成超长文本 → pop 宽 **358**（= `100vw-32` 上限）、`left 116 / right 474`，**右溢 84px**，class 仍为 `sel open`（未加 `sel-end`）；自然数据下 2 个下拉、三档视口均 0 溢出，现实影响局限于超长来源名/协议名
- 建议：决定 `sel-end` 后若仍溢出，把 pop 的 `left` 夹到 `[8, vw-8-popW]`

## 结论

有 **3 条 P1**（R17-1 模板弹窗行内校验全失效、R17-2 模板删除按钮点不动、R17-3 通用订阅丢手动节点），无 P0：三处都不破坏已保存数据，也不影响 Clash / sing-box / Surge / Quantumult X 四类主流输出的完整性。
另 2 条 P2/P3（R17-4 切类型不清旧内容、R17-5 下拉极端宽度不夹取）属体验边界，可随 P1 一起收；`118c9f1` 本轮的「版本字段真消失 + 类型下拉改用共享元数据」确实修好了（`#version-field` rect 53→0→53、7 类标签与 `CLIENTS` 一致）。
可以收敛：两条 P1 各是一行（`let validateTimer = null;` / `const label = b.dataset.name || '';`），第三条改 `links` 与 `manualNodes` 的合并，改完用同一套数据复测第 1、2、4 项即可判定收口。
