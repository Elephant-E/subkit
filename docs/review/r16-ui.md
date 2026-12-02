# UI 终审（r16-ui）：r15 的 3 条 P1 是否真修好 + 回归

Pin：主测 commit `ca5cbef`（fix(ui): chips 溢出、窄屏列裁剪、表高、触控区与 a11y、刷新真正回源），
`src/server/ui.ts` sha256 `2e3349f5c1ddc47cd41fff538715c181704729f54aa2dc6059cbb5d71a55eaf1`（1033 行）。
中途仓库 HEAD 前进到 `2fd52a7`→`39bcfbd`（chore: 清除死常量、去重 429、开 noUnusedLocals 等），`ui.ts` 只改了两处 `.grid2`（去重复定义、gap 12→16），sha256 变为 `514462f7ae18e74f1e87a90c85903634e3027266b369117f109457d312cb9a65`；**下列全部测量在新 HEAD（`39bcfbd`，`router.ts` sha256 `e0268a3b…`）上重跑过一遍，结论两版通用**，`ui.ts` 只读未改。

运行：`PORT=8891 DATA_DIR=/tmp/ui16-* ADMIN_TOKEN=adm node src/dev-server.ts` → `http://127.0.0.1:8891/?token=adm`（8891 未被占用；8896/8899/8901 全程未碰）。
数据：订阅已开启；2 条本地静态源（`127.0.0.1:8811` → 44 行 / `127.0.0.1:8812` → 40 行，共 10 种协议 SS/VMess/VLESS/Trojan/Hysteria2/TUIC/WireGuard/HTTP/SOCKS/AnyTLS）→ 解析出 **81 节点**（0 失败源）；4 条手动节点（ss / vmess / vless+tls / hysteria2）；2 个模板：`生产配置 Sing`（singbox 1.15）、`生产配置 Mihomo`（mihomo），已分别绑定 `singboxConfigId`/`mihomoConfigId`。
视口 1440×900 / 1024×768 / 390×844；方法：Playwright `setViewportSize` + `getBoundingClientRect`/`scrollWidth`/`getComputedStyle` + 真实 Tab/点击/`performance.getEntriesByType('resource')` 记网络，非目测。截图 20 张存 `docs/screenshots/r16/`。

## 逐条复核（本轮清单）

| # | 清单项 | 结论 | 实测证据 |
|---|---|---|---|
| 1 | 仪表盘 `#type-chips` 有 `.chips` 类、1024/390 view 溢出 | **已修** | `className="body chips"`，10 个 `.chip`；`#view-subs` 溢出：1440 **0**、1024 **0**、390 **0**（r15 为 401/434px）；`documentElement.scrollWidth-clientWidth` 三档均为 0，390 下「客户端支持」计数 81 完整可见（`r16-subs-390.png`） |
| 2 | 1024 节点表 740=740、开关右界 <1024、源表删除按钮在容器内 | **已修** | 节点 `.table-wrap` **740/740**（r15 为 802 vs 740）；屏宽 1024 时启用列 `x916..999`、开关 `945→985`，容器右界 997；源表 **740/740**，删除按钮 `929→985`（容器右界 997）；`@media(max-width:1100px)` 生效隐藏端口/传输/来源三列 |
| 3 | 390 五页 view 溢出、开关/源删除/模板编辑删除都在视口内 | **已修** | 五页 `scrollWidth-clientWidth` 全 **0**（360/360 左右）；节点开关 `325→365`、源删除 `309→365`、模板编辑 `250→306`、模板删除 `309→365`，全部 `inView=true`（视口 390）；1024 同样全在视口内 |
| 4 | 表格一屏可见行数（对比 r15 的 12 行） | **口径相同、密度略降** | 行高 **46.8px**（r15 为 43px），thead 36.5，`.table-wrap` 高 `min(640px,62vh)`：1440 容器 558px → **11 整行 + 1 半行**（合计 12，与 r15 口径一致）；1024 容器 476px → 9 整行+1 半行；390 容器 523px → 10 整行+1 半行。按 r15 的 520px 容器折算只有 **10 整行**——行高增加 3.8px 来自开关 `track` 20→24px（触控修复的副作用，见 R16-3） |
| 5 | 交互六项（弹窗 / 自动保存 / 刷新 / 轮换 / 预览 / busy） | **5 项可用，busy 仍缺** | ①**添加源弹窗**：开→焦点入 `#add-input`；Tab 循环 `add-input→add-cancel→add-confirm→add-input`（4 步全 `@in`，不再逃到背景）；Esc 关闭且焦点回 `#add-source`；点遮罩同样关闭并还原焦点；`role=dialog`/`aria-modal=true` ✓。②**节点自动保存**：点开关→`PUT /api/settings`，计数 81/81→80/81，复原→81/81。③**手动节点框**：输入后 1.5s 内 `PUT /api/settings`（真自动保存，实测把 vmess 行改坏后服务端立刻落库）。④**刷新状态**：`GET /api/nodes?refresh=1`，toast「已刷新 81 个节点」（不再假刷新）；服务端缓存绕过实证：改源文件后 `GET /api/nodes` 仍 81（命中缓存），`?refresh=1` 返回 **82**。⑤**密钥轮换**：confirm「轮换主密码后旧链接立即失效，继续？」→`POST /api/token`，`tt9nyx8or0rg`→`hev17r23wavk`，toast「主密码已轮换」。⑥**预览生成**：`POST /api/build`→`#output` **66248 字符**，stats「singbox 1.15 · 81 节点 · shadowsocks 10 · …」。⑦**busy 仍缺**：点「保存」瞬间 `disabled=false`、`aria-busy=null`、`#set-msg` 空串（R15-5 未修） |
| 6 | a11y：`aria-label` 数量 / 长名 `title` / 对比度 | **开关与 title 已修，复制按钮仍未修** | 开关 **81/81** `input[aria-label="启用 <tag>"]` + **81/81** `label[aria-label]`（r15 为 0/0）；长名 `td.n` **81/81** 有 `title`、`td.mono` 服务器列 **80/81**（r15 为 0；本数据域名 ~37 字符在 1440/1024 均未溢出，故只能证明属性在位、无法复现 r15 的 658>399 场景）；**复制按钮 8 个仍 `aria-label=null`/`title=null`，无障碍名全叫「复制」**，尺寸 56×22；对比度（#0c0c0e 底）：正文 16.02、mono 7.2、表头 5.7、`node-meta` 5.7、pill 8.77、`node-count` 7.72 —— 全部 ≥ AA 4.5 |
| 7 | 五页 × 三档 console/pageerror/页面横向溢出 | **全 0** | 15 个组合（`window.onerror` + `unhandledrejection` + 拦截 `console.error` 三路捕获）：error **0**、unhandledrejection **0**、`console.error` **0**、`documentElement.scrollWidth-clientWidth` **0**；另扫 1280/1200/1100/900/768/640/480 七档，`docOv` 均 0 |

## 发现的问题

R15 的三条 P1 全部实测收口（chips 溢出、390 源表、1024 节点表），但**剩下的都是 a11y/触控类 P2/P3，且本轮新增一个 5px 级断点缝隙**：

### R16-1（P2，遗留一半）8 个复制按钮仍无可访问名，R15-4 只修了开关
- 位置：`ui.ts:544` `'<button class="btn link" data-copy="…">复制</button>'`（开关已按建议补 `aria-label`，复制按钮漏了）
- 证据：`document.querySelectorAll('[data-copy]')` 共 8 个，`aria-label` 命中 **0**、`title` 命中 **0**，无障碍名去重后只有 `["复制"]`（8 个同名，读屏无法区分 Clash / sing-box / Surge…）
- 改法：`aria-label="复制 '+t[0]+' 订阅链接"`，并同步 `title`

### R16-2（P2，遗留一半）弹窗键盘闭环补上了，但背景仍未 `inert`
- 位置：`openAddModal()`/`closeAddModal()`（`ui.ts:655-681`）
- 证据：Tab 循环与焦点还原已实测通过，但 `main.inert=false`、`#add-modal` 外仍有 **11–12** 个可见可聚焦元素；屏幕阅读器虚拟光标仍能读到背景导航与 81 个节点开关。原生 `confirm()` 也仍在 4 处破坏性操作上（模板删除「『生产配置 Mihomo』正在使用中…」、源删除带 URL、禁用全部、轮换），与自绘弹窗两套风格
- 改法：`openAddModal` 里 `document.querySelector('main').inert = true`（关闭时复位），`aria-hidden` 同步；confirm 收敛到复用弹窗

### R16-3（P3，新回归）开关放大到 40×24 把行高从 43 顶到 46.8，等效 520px 容器少一行
- 位置：`.switch .track{width:40px;height:24px}`（`ui.ts:45`）+ `td{padding:8px 12px}`
- 证据：行高 **46.8px**（r15 43px），thead 36.5；1440 容器 `min(640px,62vh)=558` → 11 整行+1 半行；按 r15 的 520px 容器折算仅 **10** 整行。触控基线（44px）与行密度在同一个 `track` 上互相拉扯
- 改法：`.switch .track{width:38px;height:22px}` 配 `@media(max-width:900px)` 再放到 40×24，或给 `td` 加 `padding:6px 12px` 让行高回到 ~44 同时保 24px 开关

### R16-4（P3，未修）触控区仍偏小；390 下订阅链接整列隐藏
- 证据：`.btn.link` **56×22**、`.track` **40×24** 均 <44px 触控基线；390 下 `.urls .v{display:none}` 实测 `display:none`，仪表盘只剩「Clash / 复制」，用户看不到也核对不了链接（r15-6 原样未动）
- 改法：`@media(max-width:900px){.btn.link{min-height:36px;padding:8px 10px}}`；390 下 `.urls .v` 改单行 `text-overflow:ellipsis`

### R16-5（P3，新回归）1100px 断点差 3px：1101–1105 视口节点表横滚 2–5px
- 证据：`@media(max-width:1100px)` 生效时 816/816；1101 → `scrollWidth-clientWidth=5`、1104 → 2、1108 → 0。即 1101–1105 这 5px 窗口里「启用」列仍要横滚几像素（与 r15 的 1024 差 24px 同类，幅度小得多）
- 改法：断点抬到 `max-width:1112px`，或 `.table-wrap td:last-child{position:sticky;right:0}` 兜底

### R16-6（P3）390 下导航最后一项被裁 23px（`.grid2` 重复定义已在 `39bcfbd` 修掉）
- 证据：`aside nav` 最后一项「设置」`l=348 r=413 > 390`，被裁约 23px、可视面积只剩一半，需横滚 `aside`（`overflow-x:auto`）才能点全；连带 r15 的 P3「`.grid2` 定义两次」在 `39bcfbd` 已合并为一条 `gap:16px`，实测 `document.styleSheets` 里 `.grid2` 只剩 1 条规则（仍无 `minmax(0,1fr)`，chips 修好后暂未复现顶开）
- 改法：620 以下 nav 按钮 `padding` 再收 2px 或允许 `flex-wrap:wrap`；`.grid2` 补 `minmax(0,1fr)` 做兜底

## 截图索引（`docs/screenshots/r16/`，20 张）

五页 × 三档：`r16-{subs,sources,nodes,configs,settings}-{1440,1024,390}.png`；
重点：`r16-nodes-1024.png`（740=740、启用列在容器内）、`r16-nodes-390.png`（名称/协议/启用三列 + 开关）、`r16-sources-390.png`（删除在视口、「流量」列已隐）、`r16-subs-390.png` + `r16-subs-chips-390.png`（chips 折 3 行、0 溢出）、`r16-modal-1440.png`（弹窗 Tab 循环）、`r16-sources-after-add-1440.png`（添加源后 3 行）、`r16-preview-1440.png`（66248 字符）、`r16-nav-390.png`（导航「设置」被裁）。除 `r16-sources-after-add-1440.png` 外均为 `39bcfbd` 上重拍。

## 总评

三条 P1 全部真修好了，不是表面修：`#type-chips` 补 `.chips` 后 1024/390 溢出从 401/434 归零，源表在 390、节点表在 1024 都做到 `scrollWidth=clientWidth`（740/740、362/362），开关、源删除、模板编辑/删除在三档视口全部落在视口内，五页 × 三档 15 个组合的 console.error/pageerror/页面横向溢出一律为 0，本地静态源 + 自动保存/轮换/预览/添加源这些交互全部实测有真实网络请求，连「刷新状态」也真的绕过了服务端缓存（81→82）。
剩余问题都降到了 P2/P3：8 个复制按钮仍无 `aria-label`（R16-1）、弹窗背景未 `inert` 且破坏性操作仍用原生 confirm（R16-2）、开关放大到 24px 把行高顶到 46.8 使等效一屏少一行（R16-3）、触控区 56×22/40×24 与 390 隐藏订阅链接（R16-4）、1101–1105px 差 3px 的横滚缝隙与 390 导航被裁（R16-5/R16-6）。
是否还有 P0/P1：**没有 P0，也没有 P1**——本轮可以按「UI 终审通过」收口；建议把这 6 条并入下一次清理（R16-1/R16-2 属无障碍，最值得优先）。


