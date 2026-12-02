# r16 · 代码质量与结构复核（残留与重复）

> 复核范围：`src/**`（只读）。工作目录 `/Users/xiangchengjie/DSH/subkit`。
> 时间：2026-12-02。门禁工具：`node --test` / `npx tsc --noEmit` / `node scripts/parity.ts`。

## 0. 基线（pin）

| 项 | 值 |
| --- | --- |
| commit | `ca5cbef41fbde73597f55d05944b4a0b9046ccd5` |
| 工作区 | clean（`git status --porcelain` 无输出） |
| `src/**` 全量 sha256（排序后逐行再哈希） | `e1116ccd0b8f154ff4e3035883dfe8ca98adde63f719b687d1eaee8bb5fd3aa4` |
| 文件数 / 总行数 | 45 个 `.ts`，6215 行 |

关键文件行数：`server/router.ts` 339、`server/ui.ts` 1033、`server/subscribe.ts` 500、`render/clients.ts` 488、`render/singbox.ts` 355、`render/mihomo.ts` 332。

逐文件 sha256 见文末附录 A。

## 1. 门禁结果（全部绿）

<!-- GATES -->

## 2. 重复代码 / 重复路由

<!-- DUP -->

## 3. 死代码

<!-- DEAD -->

## 4. 错误处理一致性

<!-- ERR -->

## 5. 类型安全

<!-- TYPES -->

## 6. 状态与并发

<!-- STATE -->

## 7. 可维护性

<!-- MAINT -->

## 8. 测试覆盖与门禁

<!-- TEST -->

## 附录 A：`src/**` sha256

<!-- SHA -->

## 结论

<!-- CONCL -->
