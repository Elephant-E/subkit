# UI 终审（r16-ui）：r15 的 3 条 P1 是否真修好 + 回归

Pin：commit `ca5cbef`（fix(ui): chips 溢出、窄屏列裁剪、表高、触控区与 a11y、刷新真正回源），
`src/server/ui.ts` sha256 `2e3349f5c1ddc47cd41fff538715c181704729f54aa2dc6059cbb5d71a55eaf1`（1033 行，实测前后一致）。

运行：`PORT=8891 DATA_DIR=/tmp/ui16-* ADMIN_TOKEN=adm node src/dev-server.ts` → `http://127.0.0.1:8891/?token=adm`（8891 未被占用；8896/8899/8901 全程未碰）。
数据：订阅已开启；2 条本地静态源（`127.0.0.1:8811` → 44 行 / `127.0.0.1:8812` → 40 行，共 10 种协议 SS/VMess/VLESS/Trojan/Hysteria2/TUIC/WireGuard/HTTP/SOCKS/AnyTLS）→ 解析出 **81 节点**（0 失败源）；4 条手动节点（ss / vmess / vless+tls / hysteria2）；2 个模板：`生产配置 Sing`（singbox 1.15）、`生产配置 Mihomo`（mihomo），已分别绑定 `singboxConfigId`/`mihomoConfigId`。
视口 1440×900 / 1024×768 / 390×844；方法：Playwright `setViewportSize` + `getBoundingClientRect`/`scrollWidth`/`getComputedStyle` + 真实 Tab/点击/`performance.getEntriesByType('resource')` 记网络，非目测。截图 17 张存 `docs/screenshots/r16/`。

## 逐条复核（本轮清单）

| # | 清单项 | 结论 | 实测证据 |
|---|---|---|---|
| 1 | 仪表盘 `#type-chips` 有 `.chips` 类、1024/390 view 溢出 | **已修** | `className="body chips"`，10 个 `.chip`；`#view-subs` 溢出：1440 **0**、1024 **0**、390 **0**（r15 为 401/434px）；`documentElement.scrollWidth-clientWidth` 三档均为 0，390 下「客户端支持」计数 81 完整可见（`r16-subs-390.png`） |
| 2 | 1024 节点表 740=740、开关右界 <1024、源表删除按钮在容器内 | **已修** | 节点 `.table-wrap` **740/740**（r15 为 802 vs 740）；屏宽 1024 时启用列 `x916..999`、开关 `945→985`，容器右界 997；源表 **740/740**，删除按钮 `929→985`（容器右界 997）；`@media(max-width:1100px)` 生效隐藏端口/传输/来源三列 |
| 3 | 390 五页 view 溢出、开关/源删除/模板编辑删除都在视口内 | **已修** | 五页 `scrollWidth-clientWidth` 全 **0**（360/360 左右）；节点开关 `325→365`、源删除 `309→365`、模板编辑 `250→306`、模板删除 `309→365`，全部 `inView=true`（视口 390）；1024 同样全在视口内 |
| 4 | 表格一屏可见行数（对比 r15 的 12 行） | **口径相同、密度略降** | 行高 **46.8px**（r15 为 43px），thead 36.5，`.table-wrap` 高 `min(640px,62vh)`：1440 容器 558px → **11 整行 + 1 半行**（合计 12，与 r15 口径一致）；1024 容器 476px → 9 整行+1 半行；390 容器 523px → 10 整行+1 半行。按 r15 的 520px 容器折算只有 **10 整行**——行高增加 3.8px 来自开关 `track` 20→24px（触控修复的副作用，见 R16-3） |

（下略，按批次追加。）

