# r19 · 收敛确认（只报回归与未修 P0/P1）

**pin**：`4510f6ae76a02dac3016fb4e0039086281b13bde`（style(ui): sticky 表头…）
**`src/**` sha256**：`0d3dd5e592f5bd11cb398cd9f62d0c0acc9afe2e2a50472c1f5b69e7da50c8b0`
复现：`find src -name '*.ts' | sort | xargs shasum -a 256 | shasum -a 256`（52 个 `.ts`；全文件同值）
**工作区**：`git status --porcelain` 对 `src/**` 无输出；全程只读 `src`，脚本在 `/tmp/r19-src/`，无 git 写、无 npm install。
**环境**：`PORT=8887 ADMIN_PATH=panel ALLOW_PRIVATE_SOURCES=1 DATA_DIR=/tmp/r19-<rand> node src/dev-server.ts`；对照实例 `8871`（不配 `ADMIN_PATH`）、`8872`（不配 `ALLOW_PRIVATE_SOURCES`）；源靶站 `127.0.0.1:8870`；内核 `/tmp/sing-box-1.14.6-darwin-arm64/sing-box`、mihomo `/tmp/m2`（v1.19.34）；token=`tk19`。Playwright 未用，全部 curl + `node --test` + 真内核。

（骨架已落盘，分节追加）

## 1 回归面：全绿，无新增死代码

| 门禁 | 命令 | 实测 |
|---|---|---|
| 单测 | `node --test tests/*.test.ts` | `tests 113 / pass 113 / fail 0`，exit 0 |
| 类型 | `npx tsc --noEmit` | 无输出，exit 0 |
| 一致性 | `node scripts/parity.ts` | `一致 20/20`，exit 0 |
| 死代码 | 全 `src` 导出函数/常量反向引用扫描 | 零引用 **0** 个（`getParser`/`parseUserinfo`/`CLIENT_UA` 等仅导出但本文件内有用，非死代码） |

（`git diff 1d80351..HEAD -- tests/ scripts/` 为空 ⇒ 113 与 r18 同期同数；`rf-arch` 的 116 早于 `8dadd14` 的鉴权改造，与近两轮无关。）

## 2 上两轮修复：8 项里 7 项仍在，`shadow-tls` 仍坏

| # | 断言 | 命令/观测 | 结论 |
|---|---|---|---|
| 1 | `ADMIN_PATH` 未配置 → `/api/*` 503 | 8871 `GET /api/settings` → **503** `ADMIN_PATH 未配置或不合法…`；`/api/health` 200；`/panel` 404 | ✅ 在 |
| 2 | `subkit_panel=<路径词>` → 401 | 无 cookie **401**；`subkit_panel=deadbeef…` **401**；`/panel` 下发 `sha256(":panel:subkit-panel")[0:32]=3aec2500…` → 200 | ✅ 在 |
| 3 | 订阅源内网被拒 | 8872（无 `ALLOW_PRIVATE_SOURCES`）3 源 = `127.0.0.1:8887`、`10.0.0.5`、`localhost:8887` → `total 0 / failed 3`，`error:"blocked: 非公网地址"` | ✅ 在 |
| 4 | `headers.Host` 带换行不插入新行 | vmess `host="good.example.com\r\nX-Injected: pwned"` → clash 单行 `Host: "good.example.com\r\nX-Injected: pwned"`；YAML 解析为**单值**、无 `X-Injected` 键/行；`mihomo -t` **exit 0** | ✅ 在 |
| 5 | shadow-tls 解析出 `plugin-opts` 且 `mihomo -t` 通过 | 见 §6-P1：`?shadow-tls=<b64>` → `plugin-opts: {version: 1}`、`mihomo -t` **exit 1** | ❌ **P1 仍在** |
| 6 | `https://user:pass@host#tag` 保认证 | `/api/parse` → `tag:"mytag"`（两次调用稳定）、`username:"user"`、`password:"pass"`；clash `username/password/tls:true` | ✅ 在 |
| 7 | base64 禁用节点被剔除 | 源 `uri.txt` 4 节点，禁 `shadowsocks\|1.1.1.1\|8388\|src1` → `x-subkit-nodes` **4→3**，正文 3 行、`src1` 消失、`/api/nodes` enabled 3/4 | ✅ 在 |
| 8 | `DELETE /api/configs` 同步解绑 | DELETE mihomo 模板 → `{"unbound":["mihomo"]}`，`bindings.mihomo` 消失，`/sub?clash` → **409** | ✅ 在 |

## 3 订阅矩阵（7 模板全绑 × 8 显式参数 × 8 UA）——通过

节点集 ss/vmess(ws+tls)/trojan/hysteria2；模板用 `/api/skeleton` 原样建 7 份并全绑。

| 参数 | 状态 | content-type | `x-subkit-nodes` | 其他 |
|---|---|---|---|---|
| `&sub` | 200 | text/plain; charset=utf-8 | 4 | base64 4 行 |
| `&clash` | 200 | text/yaml; charset=utf-8 | 4 | 无 `{all}` 残留 |
| `&sb` | 200 | application/json; charset=utf-8 | 4 | outbounds = PROXY,ss1,vm1,tj1,hy1 |
| `&surge` / `&loon` / `&surfboard` | 200 | text/plain; charset=utf-8 | 4 / 4 / 4 | `[Proxy]`/`[Proxy]`/`[General]` 均在 |
| `&quanx` / `&quantumult` | 200 | text/plain; charset=utf-8 | 3 / 3 | `[server_local]`/`[server]` 均在，无 `{nodes}`/`{names}` 残留 |

8 种 UA 自适应全 200 且 ct/文件名正确：`clash-verge`→yaml+`subkit.yaml`、`sing-box`→json+`subkit.json`、`Surge/Loon/Surfboard`→`*.conf`、`Quantumult X`→`quantumult-x.conf`、`Quantumult`→`quantumult.conf`、`curl`→`subkit.txt`。
未绑：解绑 surge 后 `GET /sub?token=tk19&surge` → **409** `未绑定 Surge 模板：…`。空节点（manualNodes/sources 皆空）→ **422** `no nodes`。

## 4 UI 结构——通过（静态 + 逻辑核对；本轮未用 Playwright）

`curl /panel` 65,908 B：`style=` 属性 **0**、`on{click,change,input,submit}=` **0**、`__CLIENTS__` 残留 **0**（`index.ts:233` 单次替换、`script.ts:1/161` 为占位符）；CSP 头 `nonce-1b4cd2fe14e64e7f` 与 `<style nonce>`/`<script nonce>` **完全一致**，`default-src 'none'`、`frame-ancestors 'none'`。
分组列表（`script.ts:475-497`）：分组行按 `state.configs` 里**实际出现的 core** 生成 ⇒ 分组数 = 有模板的类型数，空类型不渲染分组；`hasSingbox = configs.some(core==='singbox')` 决定表头/单元格是否整列出现（`colspan` 5↔4 同步）。`git diff 1d80351..HEAD -- src/server/ui` 仅 16+/7-（编辑弹窗 dirty 校验 + CSS 列宽/sticky），分组逻辑与 r18-ui 浏览器实测版本一致，无回归。

## 5 README 一致性——3 处不一致

1. **cookie 公式错**（README:16）：写 `sha256(ADMIN_PATH + ':subkit-panel')[0:32]`，实算 `734680fba32dc917ef4768e7d5011a02`；真实 cookie 是 `sha256(':panel:subkit-panel')[0:32]=3aec250041aba66537598f6052c95410`（`secure.ts:18` 模板 `${salt}:${adminPath}:subkit-panel`，多一个前导冒号且受 `PANEL_SALT` 影响）。
2. **环境变量漏项**：`PANEL_SALT`（`env.ts:13`、`dev-server.ts:46`）与 `TG_TOKEN`/`TG_ID`（`subscribe.ts:296-301` 真在用）均未进 README 表；反例是 README:64 示例没提 `DATA_DIR`/`PORT`（`dev-server.ts` 需要）。
3. **`RATE_LIMIT_SUB/ADMIN/WINDOW` 文档可配但实际不可配**（README:49）：`dev-server.ts:38-48` 与 `worker.ts:6-16` 都只转发 8 个键，不含这三个；`router.ts:29-33` 因此永远拿默认 60/10/60。README 里"节点 26"一句也宜改为"Node ≥22.18"（`package.json engines`）。

## 6 未修的 P0/P1：P0 = 0；P1 = 1（shadow-tls，比 r18 更宽）

**P1 · shadow-tls（Clash 写法 `?shadow-tls=<b64>`）端到端仍坏，且新增两处症状。** 单节点复现：`ss://<b64(aes-256-gcm:pw)>@13.13.13.13:8388?shadow-tls=<b64({"version":3,"password":"stpass","host":"st.example.com"})>#st`
- A（r18 原句复现，未修）：clash 输出 `plugin-opts: version: 1`，`mihomo -t` **exit 1** `proxy 0: ss 13.13.13.13:8388 initialize shadow-tls-plugin error: '' has unset fields: host`。链路：`ss.ts:210-213` 伴生节点仍 `slice(start+10)` 从 `=…` 起切且只 `replace(/^[;:]+/)`，**`=` 未剥** ⇒ 字典空 ⇒ `version:1/password:''/host:''`；`mihomo.ts:240-258` 折叠时又用伴生节点字段**覆盖**master 已正确的 `plugin_opts`（master 侧 `plugin_opts` 本身已对）。
- B（**新回归**）：同一输入 `sing-box check` **exit 1** `initialize outbound[1]: plugin not found: shadow-tls`——`1d80351` 给 ss 节点补了 `plugin:'shadow-tls'`，sing-box 不支持 ss plugin；r18 对同一输入记录的是 check **exit 0**。
- C（**新发现**）：任何 detour 形态（`=` 与 `;` 都中）的节点**不在任何 proxy-group**：`mihomo.ts:269` 用 `foldShadowTls()` 生成新对象，`:315` 却用 `groups[k]` 里的**原始对象**查 `finalName` ⇒ 查不到被丢。单节点时 `PROXY` 组退化成 `['DIRECT']`；混合集实测 `proxies: plain,st` 而 `group members: plain`（`mihomo -t` exit 0，但 st 不可达）。
- D：`&sub` 静默丢这类节点（`to-uri.ts:64-66` 无 server/port 直接 null）。混合集 `x-subkit-nodes:1` 但 `/api/nodes` enabled=2；只有 shadow-tls 节点时 **422** `unsupported nodes for base64`。
- 唯一可用形态是 SIP003 `?plugin=shadow-tls;host=..;password=..;version=3`（`mihomo -t` exit 0、`&sub` 200），但它同样命中 B（sing-box check 失败）。

**结论**：① 除 shadow-tls 外，回归面（113/113 单测、tsc、parity 20/20、死代码 0）与上两轮 7 项修复全部复验通过，订阅矩阵/UI 结构也与预期一致，可以按"仅剩 1 条 P1"收敛。
② 但 shadow-tls 这条 P1 未修且比 r18 更宽（mihomo 失败 → 新增 sing-box 失败 → 分组与 base64 同时丢节点），只要订阅里出现一个 shadow-tls 节点，整份 mihomo 订阅就 `-t` 失败、该节点在其它输出中消失，因此**不能宣布收敛**。
③ 建议按四条最小修：`ss.ts` 剥掉前导 `=`（与 `;` 同路径）、`mihomo.ts` 折叠保留 master 节点身份与已有 `plugin_opts`、sing-box 侧不输出 `plugin`、`to-uri` 用伴生节点 server 兜底，并补 3 条用例（`=` / `;` / SIP003 × mihomo -t + sub 200）后即可收口。
