# r21 · 最终收敛确认（第 5 轮，只报 P0/P1 与回归）

**pin**：`54a88282a7598fb3a383ce9443eaf3f59f0e0f92`（fix: 选择器排除伴生节点、base64 回填 shadow-tls 参数）
**`src/**` sha256**：`ba0b867ce71167f0b5c586117f0eb4ab09c7c79aa38ea0460b833db61257e33e`（52 个 `.ts`；`find src -name '*.ts' | sort | xargs shasum -a 256 | shasum -a 256`；`git status` 空）
**环境**：`PORT=8885 ADMIN_PATH=panel ALLOW_PRIVATE_SOURCES=1 DATA_DIR=/tmp/r21-1016630509 node src/dev-server.ts`；cookie 由 `curl -c` 取（`subkit_panel=3aec250041aba66537598f6052c95410`）；内核 sing-box 1.14.6 / 1.11.15、mihomo 1.19.34；token=`tk21`；只读 `src`，无 git 写、无 npm install。

## 1 门禁：全绿
| 门禁 | 实测 |
|---|---|
| `node --test tests/*.test.ts` | tests 114 / pass 114 / fail 0，exit 0 |
| `npx tsc --noEmit` | 无输出，exit 0 |
| `node scripts/parity.ts` | `一致 20/20`，exit 0 |

## 2 上轮三处修复：全部生效（实测）
节点集 = ST1（`?shadow-tls=<b64>`）+ ST2（`plugin=shadow-tls;host=…;password=…;version=3`）+ PLAIN（普通 ss）。
| 断言 | 实测 | 结论 |
|---|---|---|
| sing-box selector **不含** shadowtls tag | `PROXY = ["ST1","ST2","PLAIN"]`；selector 内 `*_shadowtls` 命中 **0** | ✅ |
| 伴生仍只作 detour | `ST1[shadowsocks]->ST1_shadowtls`、`ST1_shadowtls[shadowtls]` 在 outbounds；模板 `detour: ST1_shadowtls` 的 socks 出站保留且 check 过 | ✅ |
| `&sub` 的 ss 链接带 `?shadow-tls=` | 2/2 条 st 节点带 `?shadow-tls=eyJob3N0…`，PLAIN 不带 | ✅ |
| 回填可无损回环 | src 解析器重解析 → 伴生 `ver=3 pw=stpass sni=st.example.com`，主节点 `detour=ST1_shadowtls/ST2_shadowtls` | ✅ |
| mihomo 分组列真实节点而非 DIRECT | `PROXY=[ST1,ST2,PLAIN]`；过滤组 `STONLY=[ST1,ST2]`；未知键 `{nope}`→`DIRECT`（预期兜底）；`dialer: ST1` 映射真实名 | ✅ |
| 纯 st 集（A/B 各 1 条） | `&sb/&clash/&sub` 全 200，selector `[ST1,ST2]`，`x-subkit-nodes: 2`（非 4） | ✅ |

## 3 端到端内核：全部 exit 0
| 场景 | sing-box 1.14.6 | sing-box 1.11.15 | mihomo -t |
|---|---|---|---|
| 混合集（2 st + 1 plain） | exit 0 | exit 0 | exit 0（`test is successful`） |
| 纯 st 集（两种写法） | exit 0 | exit 0 | exit 0 |
| 自定义分组/链式模板 | exit 0 | exit 0 | exit 0 |
`&clash` 内 `plugin: shadow-tls` + `plugin-opts{host: st.example.com, password: stpass, version: 3}` 两条均在。

## 4 线上核对（https://subkit.cx4096846.workers.dev）
| 路径 | 实测 |
|---|---|
| `/panel` | **200** |
| `/` | **404** |
| `/api/settings`（无 cookie） | **401** |
| `/sub?token=00c8…&sub` | **200**，`x-subkit-nodes: 80`，base64 解码 80 行 |
| `/sub?token=00c8…&clash` | **409** `未绑定 Clash 模板：请到「模板」页…`（线上确实未绑） |
补充：`/nope` 404、`/sub`（无 token）401、错误 token 401、`&sb/&surge/&loon/&quanx` 均 409（线上只绑 base64）。线上 80 条中 shadow-tls 节点 0 条，故第 2 节三处修复线上无法复现，线上只核结构。

## 5 本地其余回归（抽查全过）
8 参数全 200 且 `x-subkit-nodes: 3`、content-type 正确、无 `{all}/{nodes}/{names}` 残留；解绑 clash→409、重绑→200；禁用 ST1→`x-subkit-nodes: 2`、selector `[ST2,PLAIN]`、两内核仍 exit 0；`/api/nodes` total 3 无 `_shadowtls`；HEAD `/sub` 200；UI 页 200/65.9KB。

## 6 新引入 P0/P1：0
两个新提交（`65ed813`、`54a8828`）改动面仅：selector 跳过 shadowtls、to-uri 回填 `?shadow-tls=`、mihomo `nameByTag` 兜底、SSRF DNS 5 分钟缓存 + `SSRF_DNS_CHECK`；逐项实测未见新增 P0/P1，门禁与矩阵无回归。

## 7 残留（P2/P3，均非本轮引入，不阻塞）
- **P2** `SSRF_DNS_CHECK` 只在 `router.ts` 读，`dev-server.ts` 白名单未透传（README 已列）→ dev 侧设了无效；`1.1.1.1` 公网 IP 作 host 时 DoH 空 Answer 被判 `false`（实测 418ms，fail-closed，改前同）；单测全改 `SSRF_DNS_CHECK:'0'`，DNS 路径零覆盖。
- **P2** 模板 `filter` 写成对象 → `applyFilters` TypeError → `&clash` 500 `internal error`（该函数与调用点自 r20 未变，属既有）；写成字符串则被静默忽略（`filter:"ST"` 实测未过滤）。
- **P2** surge/loon 侧 shadow-tls 节点退化为普通 ss（`ST1 = ss, 13.13.13.13, 8388`）。
- **P3** 禁用 ST1 后 `ST1_shadowtls` 出站仍留在 sing-box（无引用、check 通过）。

**结论**：① 门禁 114/114、`tsc` 0、parity 20/20 全绿，8 参数矩阵、禁节点、解绑重绑、鉴权等回归抽查无回退，新提交未引入新 P0/P1。② 上轮三处修复实测全部生效：selector 只剩 `ST1/ST2/PLAIN`（伴生仅被 detour 引用）、`&sub` 两条 st 链接带 `?shadow-tls=` 且可无损回环、mihomo 分组列真实节点名而非 DIRECT，`&sb`（1.14.6/1.11.15）与 `&clash`（mihomo 1.19.34）全 exit 0。③ 因此 **可以收敛：P0 = 0、P1 = 0**，仅余 3 条 P2 与 1 条 P3（均为既有问题，建议进 backlog，不阻塞发布）。
