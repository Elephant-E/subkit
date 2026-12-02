# r20 · 收敛确认（只报回归与 P0/P1）

**pin**：`56a443e6ac34f95ca123e8b664f4d4899345a9f4`（chore: 三个入口透传限流/通知变量，README 校正 cookie 公式与 PANEL_SALT）
**`src/**` sha256**：`f3692643e1b4c28950c8cea97897e4669b8b459fe6ea1e5f15ca0917bb603fa6`
复现：`find src -name '*.ts' | sort | xargs shasum -a 256 | shasum -a 256`（52 个 `.ts`，`src` 下无其它类型文件，故与全量同值）
**工作区**：`git status --porcelain src/` 空；全程只读 `src`，临时脚本/产物在 `/tmp/`，无 git 写、无 npm install。
**环境**：`PORT=8886 ADMIN_PATH=panel ALLOW_PRIVATE_SOURCES=1 DATA_DIR=/tmp/r20-<rand> node src/dev-server.ts`；对照实例 `8872`（不配 `ALLOW_PRIVATE_SOURCES`）、`8873`（不配 `ADMIN_PATH`）；源靶站 `127.0.0.1:8870`；内核 sing-box `1.14.6` / `1.11.15`、mihomo `1.19.34`；token=`tk20`；cookie 用 `curl -c` 取。

## 1 门禁：全绿

| 门禁 | 命令 | 实测 |
|---|---|---|
| 单测 | `node --test tests/*.test.ts` | `tests 114 / pass 114 / fail 0`，exit 0 |
| 类型 | `npx tsc --noEmit` | 无输出，exit 0 |
| 一致性 | `node scripts/parity.ts` | `一致 20/20`，exit 0 |

（相对 r19 的 113 只多 1 条：`scenario.test.ts` 新增 shadow-tls 用例，无删改用例、无 skipped。）

## 2 shadow-tls 专项（上轮 P1）：两种写法端到端已通

A = `ss://<b64(aes-256-gcm:stpw)>@13.13.13.13:8388?shadow-tls=<b64({"version":3,"password":"stpass","host":"st.example.com"})>#ST1`
B = `ss://<b64(aes-256-gcm:stpw)>@13.13.13.13:8389?plugin=shadow-tls;host=st.example.com;password=stpass;version=3#ST2`（各建 1 条手动节点）

| 断言 | 实测 | 结论 |
|---|---|---|
| `&sb` → `sing-box check` 1.14 | exit **0** | ✅ 上轮 B（`plugin not found: shadow-tls`）已消失 |
| `&sb` → `sing-box check` 1.11 | exit **0** | ✅ `shadowtls` min=1.11，两版都出独立 outbound |
| `&clash` → `mihomo -t` | exit **0**（`test is successful`） | ✅ 上轮 A 已消失 |
| `plugin-opts.host` 有值 | 两条均 `{host:"st.example.com", password:"stpass", version:3}` | ✅ |
| `/api/nodes` 无 `*_shadowtls` | `total 2`、`items=ST1,ST2`，响应体不含 `_shadowtls` | ✅ |
| `x-subkit-nodes` 不数伴生 | 纯 st 2 条 → **2**（非 4）；混合集 5 主+2 伴生 → **5** | ✅ |
| `&sub` 输出这两条 | base64 2 行：`ss://…@13.13.13.13:8388#ST1` / `:8389#ST2` | ✅ |
| 上轮 C：detour 节点掉组 | mihomo `PROXY.proxies=["ST1","ST2"]`；sing-box `PROXY.outbounds` 含 `stA`/`stB` | ✅ `nameByTag` 兜底生效 |
| 上轮 D：纯 st 集合 422 | 纯 st 与混合集 `&sub`/`&clash`/`&sb` 全 200 | ✅ |
| 混合集内核复检 | 114/111 `check` exit 0、`mihomo -t` exit 0 | ✅ |

## 3 签名 cookie（无盐公式）：与 README 一致

| 场景 | 实测 |
|---|---|
| 无 cookie `GET /api/nodes` | **401** |
| `subkit_panel=panel`（路径词当值） | **401** |
| `subkit_panel=sha256(':panel:subkit-panel')[:32]=3aec2500…5410` | **200** |
| `/panel` 下发 | `set-cookie: subkit_panel=3aec250041aba66537598f6052c95410; HttpOnly; SameSite=Lax`，与上式逐字相同 ✅ |
| README:16 | 已改为 `sha256(':${ADMIN_PATH}:subkit-panel')` 前 32 位，并补 `PANEL_SALT` 说明 ✅ |

## 4 订阅矩阵（7 模板全绑 × 8 参数）：通过

节点 ss/vmess(ws+tls)/trojan/hysteria2；7 类模板由 `/api/skeleton` 原样建并全绑。

| 参数 | 状态 | content-type | `x-subkit-nodes` |
|---|---|---|---|
| `&sub` | 200 | text/plain; charset=utf-8 | 4（base64 4 行） |
| `&clash` | 200 | text/yaml; charset=utf-8 | 4（无 `{all}` 残留） |
| `&sb` | 200 | application/json; charset=utf-8 | 4（`PROXY,ss1,vm1,tj1,hy1`） |
| `&surge` / `&loon` / `&surfboard` | 200 / 200 / 200 | text/plain | 4 / 4 / 4（`[Proxy]`/`[Proxy]`/`[General]` 在） |
| `&quanx` / `&quantumult` | 200 / 200 | text/plain | 3 / 3（`[server_local]`/`[server]` 在，无 `{nodes}`/`{names}`） |

未绑 409 抽查 4 项：解绑 surge/loon/quanx/quantumult 后 4 个参数均 **409** `未绑定 X 模板：…`；同期 `clash`/`sb`/`sub` 仍 200。

## 5 入口一致性：通过

- `docker-compose.yml`：`ADMIN_PATH: ${ADMIN_PATH:?请先设置…}`（必填，缺失即启动失败）；`ADMIN_TOKEN` 出现 **0** 次；`ALLOW_PRIVATE_SOURCES: "0"`；`PANEL_SALT: ${PANEL_SALT:-}` 已带。
- `src/dev-server.ts`：只透传 `ALLOW_PRIVATE_SOURCES`，**默认不再放行内网源** —— 8872（不配）拉 `http://127.0.0.1:8870/sub` → `total 0`、`error:"blocked: 非公网地址"`；8886（`=1`）同一源 → `total 6`。另 `RATE_LIMIT_SUB/ADMIN/WINDOW`、`PANEL_SALT` 已补进透传表（`worker.ts`/`api/index.ts` 同步）。
- `src/dev-server.ts` 未配 `ADMIN_PATH`（8873）→ `/api/settings` **503** `ADMIN_PATH 未配置或不合法…`，`/api/health` **200**（fail-closed 未破）。

## 6 上一批修复抽查（防回归）：均在

`headers.Host` 带 `\r\n` → YAML 仍是单标量 `"good.example.com\r\nX-Injected: pwned"`、无注入键、`mihomo -t` exit 0；禁用节点 `x-subkit-nodes` 5→4 且被禁节点不再出现；`DELETE /api/configs`（mihomo）→ `{"unbound":["mihomo"]}` 且 `&clash` 随即 **409**。

## 7 残留（非 P0/P1，仅登记）

- **P2**：`&sub`（base64）实际输出的是**普通 ss 链接**，shadow-tls 的 `plugin=…` 参数在 `to-uri.ts:70-80` 未回写（只覆盖 obfs-local / v2ray-plugin），把导出的链接重新导入会退化成无 shadow-tls 的 ss 节点。节点不再被丢弃（上轮 D 已修），仅参数保真缺失；非回归，clash/sb 两路正确。
- **P3**：sing-box 的 selector 里含伴生 outbound（`stA_shadowtls` 可被直接选中），`check` 不报错，用户选它不通。

**结论**：① 门禁 114/114、`tsc` 0、parity 20/20，上两批修复抽查全在，订阅矩阵与入口一致性全部符合预期，无新回归。② 上轮那条 P1（shadow-tls 两种写法）四个症状 A/B/C/D 已全部消除：`&sb` 在 1.14 与 1.11 均 exit 0、`&clash` `mihomo -t` exit 0 且 `plugin-opts.host` 有值、面板与计数不暴露伴生节点、`&sub` 保住两条节点。③ 因此 **可以收敛**：P0 = 0、P1 = 0（仅余上面 1 条 P2 参数保真与 1 条 P3，建议进 backlog，不阻塞发布）。
