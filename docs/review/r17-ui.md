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
视口 1440×900 / 1024×768 / 390×844；方法：Playwright 真实点击/键入 + `getBoundingClientRect`/`getComputedStyle`/`scrollWidth` + `console.error`/`onerror`/`unhandledrejection` 三路捕获，非目测。截图存 `docs/screenshots/r17/`。

## 逐项实测（本轮清单 1–7）

（下方逐条追加）

## 发现的问题

（下方逐条追加）

## 结论

（下方逐条追加）
