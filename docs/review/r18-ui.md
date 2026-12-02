# 第 2 轮 UI 审核：模板分组列表与整体设计一致性（r18-ui）

Pin：`6765cec`（fix(sub): base64 在源无可复用链接时回退到节点序列化），只读 `src`，无 git 写、无 npm install，HEAD 轮内未移动。
UI 三文件 sha256（pin 时刻）：
- `src/server/ui/index.ts` `c4dafd9e6a38d092815531943dd25ac9970a2ab630e972a423eda3e1f348747e`（234 行）
- `src/server/ui/script.ts` `87611080d80485151cecae1a90e83c4ba02c450f071a33ca31f94fd5f698ddb0`（819 行）
- `src/server/ui/styles.ts` `679edb20d2c955855a561cb5211c0a538c896f0e1f0a7882d8ea7aab3d6ae6f3`（261 行）

运行：`PORT=8889 ADMIN_PATH=panel ALLOW_PRIVATE_SOURCES=1 DATA_DIR=/tmp/r18ui-23228/data node src/dev-server.ts`
→ `http://127.0.0.1:8889/panel`（8889 专用，8899/8901/8902/8904/8905/8888 全程未碰）。
数据（API 造 + UI 复测）：订阅开启 token `uwzj7j4loyom`；6 个模板 = Clash×2（主/备用）、sing-box×1（1.15）、Surge、Quantumult X、Loon 各 1；绑定 mihomo=主-Clash、singbox=主-sing-box；手动节点 1 条（`手动-SS`）→ 1 个启用节点。
视口 1440×900 / 1024×768 / 390×844；方法：Playwright（独立 `chromium.launch`，不共用 MCP 浏览器）+ `getBoundingClientRect`/`getComputedStyle` + `pageerror`/`console.error` 双路捕获。截图 `docs/screenshots/r18/`。

## 1. 模板分组列表（新）分级 / 行高 / 列宽 / 对齐 / 分组间距 / 空分组

（待填）

## 2. 与其它页对比（源 / 节点 / 模板 / 设置）

（待填）

## 3. 模板弹窗（类型切换 / 版本显隐 / 骨架 / 行内错误 / 格式化 / 保存取消）

（待填）

## 4. 仪表盘（标题 / 概览 4 格 / 未配置模板 / 链接顺序与整行复制）

（待填）

## 5. 三档视口 1440 / 1024 / 390 × 五页

（待填）

## 6. 细节（hover/focus 环 / 开关色 / 空状态 / 截断 / 复制反馈）

（待填）

## 发现的问题

（待填）

## 结论

（待填）
