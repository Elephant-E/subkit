# UI 复核（r15-ui）：r14 的 17 条问题是否真修好 + 新回归

审查对象：`src/server/ui.ts`（内联 SPA）+ 五页（仪表盘 / 源 / 节点 / 模板 / 设置）。
Pin：commit `b6d27d4`（fix(ui): 术语统一为模板、模板列表卡头与时间格式、复制按钮定宽、编辑框高度），
`src/server/ui.ts` sha256 `fc5e15fdf46a399c7b405db25a40ea9f49ce669a8aaa41bbdb0df98eaef4b2f0`（1004 行，实测前后一致）。
运行：`PORT=8896 DATA_DIR=/tmp/ui15 ADMIN_TOKEN=adm node src/dev-server.ts` → `http://127.0.0.1:8896/?token=adm`。

（骨架，逐条填写中）
