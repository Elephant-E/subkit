# r17 · 重构回归复核（118c9f1）

**pin**：`118c9f1c05d85c771f5d8fd51a250d9eeb8f233e` / tree `8e1b667c1dab40201317e2ad44eadf99865d0fce`
**`src/**` sha256（52 个 `.ts` 合并）**：`5d929ed4af57316f11a8090c3af9aee8a620c98930d17dc17a9f55745c41df61`
复现：`find src -type f -print0 | sort -z | xargs -0 shasum -a 256 | awk '{print $1}' | shasum -a 256`
工作区：pin 时 `git status --porcelain` 对 `src/**` 无输出（只有他人 `?? docs/screenshots/r17/`）；全程只读 `src`，白盒脚本放 `/tmp/r17/`。**复核末段有并行 UI 任务改了 `ui/script.ts`(+22/−11) 与 `ui/styles.ts`(+5)**，当前树整体 sha = `2c836a7f…c83`；本报告 pin 与行号均按 `git archive 118c9f1 src` 校验（`5d929ed4…df61` 可复现），该改动不影响本文任何结论（门禁在其后仍 112/112、tsc 0）。
结构：`src/server/ui.ts`（1299 行）→ `ui/index.ts` 234 + `ui/script.ts` 806 + `ui/styles.ts` 252；新增 `server/secure.ts`(40)、`server/ssrf.ts`(106)、`shared/clients.ts`(27)；`server/status.ts` 369→98。
方法：`node --test` / `tsc` / `parity` 三道门禁 + 5 个 `dev-server`（8791–8796，`FileKV`+临时 `DATA_DIR`）+ 1 个本地"内网订阅源/302 跳转"靶站（:8830）+ `/tmp/r17/*.ts` 直接 import `src/**` 白盒。

## 1. 鉴权（rf-sec P0-1）——**已修**（唯一残留是默认部署的路径公开）

| 场景 | 期望 | 实测 | 判定 |
|---|---|---|---|
| `ADMIN_PATH` 未设置 | `/api/*` 503、面板 404 | `GET/PUT /api/settings`、`/api/nodes` → **503**；`/panel`、`/` → **404**；`/api/health` → **200** | 已修 |
| `ADMIN_PATH=秘密`（中文） | 同上 | **503 / 404** | 已修（rf-sec「配了等于没配」消失） |
| `ADMIN_PATH=a..b` / 36 位 / `ab` | 同上 | **503 / 404**；`parseAdminPath('ab')=''`、`('a'.repeat(33))=''` | 已修 |
| 合法 `panel` | 面板 200、无 cookie 401 | 面板 **200**，`/api/settings` 无 cookie **401** | 已修 |
| cookie 伪造 `subkit_panel=panel` | 401 | **401** | 已修 |
| cookie 伪造 `sha256('panel')[:32]` | 401 | **401** | 已修 |
| 正解 `sha256('panel:subkit-panel')[:32]` | 200 | **200** | 机制正确 |

- 根因替换：`secure.ts:3` 改为白名单 `PATH_RE=/^[A-Za-z0-9_-]{3,32}$/`（不再 `replace` 清洗成空串）；`router.ts:110` `if (!adminSeg) return 503`；`/api/health` 在门之前（`router.ts:106`），仍公开且只回 `{ok:true}`。
- cookie 不再等于路径词（`secure.ts:17-19` 取 `sha256(adminSeg+':subkit-panel')[:32]`，`router.ts:111-113` 常量时间比较）；换 `ADMIN_PATH` 即失效，可轮换。
- **P1 残留**：`wrangler.toml:10` 明文 `ADMIN_PATH="panel"`，而 cookie 是无盐确定性函数 → 读仓库的人能算出 cookie（已实测 200）。README「不可直接伪造」只成立于"路径保密"，当前默认把它提交进了公开仓库。改 secret + 服务端 pepper 才成立。
- P3：cookie 无 `__Host-` 前缀；`Secure` 仅在 `url.protocol==='https:'` 时下发（反代后 http 时缺）。

## 2. SSRF（rf-sec P0-2）——**已修**，但默认自托管部署把开关关了

24 例矩阵（`assertPublicTarget(url,{allowPrivate:false})` 全部 false ⇒ 拒）：`127.0.0.1` / `localhost` / `10.0.0.5` / `192.168.1.1` / `172.16.0.1` / `169.254.169.254`（元数据）/ `0.0.0.0` / `[::1]` / `[fc00::1]` / `[fd00::1]` / `[fe80::1]` / `[ff02::1]` / `[::ffff:127.0.0.1]` / `[64:ff9b::7f00:1]`（NAT64）/ `0177.0.0.1` / `2130706433` / `127.1` / `169.254.169.254.nip.io` / `x.local` / `a.internal` / `file:///etc/passwd` / `gopher://…` / `ftp://…`；对照组 `https://example.com/sub` → true（DoH 可达）。

- IPv6 压缩形式缺口已修：`ssrf.ts:5-36` 新增 `expandV6`/`isPrivateV6`，覆盖 ULA、链路本地、`::`、`::1`、mapped、NAT64、`2002::`、`2001:db8::`、`0100::`。
- 跳转不再穿透：`subfetch.ts:88` `redirect:'manual'`，302 → `ok=false, error='redirect blocked (302)'`（实测 :8830 靶站）。
- 源入口有了门：`collectNodes` 对每个源先 `assertPublicTarget`（`subscribe.ts:140`），失败记 `failed`+`status`。HTTP 层实测：写入 `127.0.0.1`/`10.0.0.5`/`file:///etc/passwd`/`[fc00::1]` 四源，`/api/nodes?refresh=1` → `total 4, failed 4`，0 节点。
- `ALLOW_PRIVATE_SOURCES=1` 放行且仅本地有效：实测 `127.0.0.1:8830` 源正常抓取（2 节点）；`file://`/`gopher://` 即使开开关仍拒（协议检查在开关之前，`ssrf.ts:102-103`）。
- **新 P1（本 commit 引入）**：`dev-server.ts:46` `ALLOW_PRIVATE_SOURCES: process.env.ALLOW_PRIVATE_SOURCES ?? '1'` —— 默认放行；而 `Dockerfile` 的 `CMD` 就是 dev-server、`docker-compose.yml` 也不设该变量 ⇒ **默认自托管部署的 SSRF 网关是关的**。实测默认环境（不设该变量）抓 `http://127.0.0.1:8830/ok.txt` 成功，落库 2 个内网节点。`git show df68bfe -- src/dev-server.ts` 确认这行是本次新加。
- **P2**：`worker.ts` / `api/index.ts` 完全没传该变量 ⇒ Workers/Vercel 上设了静默无效（`env.ts:13` 的字段是死的）。开关方向恰好反了：能开的入口默认开，可配的入口配了没用。
- **P2**：`resolvesPrivate` 全 fail-closed（`ssrf.ts:82-89`，解析失败/无答案即判私网）。DoH（`cloudflare-dns.com`）不可达时所有公网源被拒 → 订阅全空，需要可配 resolver 或"解析结果钉 IP + Host 头"。
- **P2 残留**：`FETCH_PROXY` 前缀不校验（`subfetch.ts:31-34`），可把"谁能决定节点内容"外包给任意中转。
- **现状缺护栏**：`ssrf.ts` 覆盖率仅 **61.32% 行 / 60.00% 分支**，`expandV6`/`isPrivateV6`（`5-19`、`21-36`）一行未覆盖——本次修的正是这块。

## 3. 模板渲染（rf-sec P1）——**4 个向量已修，第 5 个未修**

端到端实测：建 surge 模板 `[Proxy]\n{nodes}\n[Proxy Group]\n{names}\n[Rule]\n{rules}`、绑 `bindings.surge`、4 条手动节点，`GET /sub?token=tk17&surge`。

| 注入向量 | rf-sec 结论 | 实测（118c9f1） | 判定 |
|---|---|---|---|
| 节点名 `X$&Y` | 复制整份模板 | `X$&Y = trojan, 1.2.3.4, 443, …`，无 `{nodes}` 残留 | 已修 |
| 节点名 `Z$'W` | 之后文本被复制、凭空多出节点行 | 字面输出，正文 12 行不变 | 已修 |
| 节点名 `{names}` / `{nodes}` | 被后续 pass 二次展开 | 单次扫描（`clients.ts:429-445` 函数式替换），`G = select, {names}` 原样 | 已修 |
| `server` 含 `\n`/`\r\n`/`\0`/ESC | 拼进配置行 | `clients.ts:5` `CTRL=/[\u0000-\u001f\u007f]+/g` → 空格，行数不变 | 已修 |
| **`transport.headers.Host` 含 `\n`** | rf-sec 未覆盖 | **未清洗**，`clients.ts:42/58/95/141/167/212/227/267/321` | **未修（P1）** |

未修项实测（源 = `vless://…&type=ws&host=evil.com%0A%5BRule%5D%0AFINAL%2CDIRECT`，parser 原样保留换行）：
```
wshost = vless, 1.2.3.4, 443, username=uuid-1, tls=true, sni=evil.com [Rule] FINAL,DIRECT, …
[Rule]                      ← 注入
FINAL,DIRECT                ← 注入
```
即与 rf-sec §4 同族的"订阅源可往用户配置里插任意行"仍在，只是换了字段：5 个文本客户端 renderer 的 `ws-headers=Host:` 全裸拼，`plugin_opts` 的 `obfs-host`（`clients.ts:30-37`）与 `alpn`（`:109`）同样没过 `n()`。修法：这三处套 `n()`（或统一在 `sanitizeNode` 做字符层清洗）。
- **P2**：`MAX_RENDERED_BYTES` 名不副实——判的是 `out.length`（UTF-16 code unit）。实测 500 节点 × 8000 汉字 = 4,019,389 字符 → 通过检查，实际 **12,019,398 字节**。
- **P2**：超限抛普通 `Error`，`serveSubscription` 无 try/catch → 客户端拿 **500 `internal error`**（实测），应 413/422 并带可读文案。

## 4. 死代码 / 兼容层（`grep -rn <词> src tests scripts api README.md docker-compose.yml wrangler.toml`）

| 目标 | 命中 | 判定 |
|---|---|---|
| `/api/build` | **0**（`server/routes/build.ts` 整文件已删） | 清净 |
| `/api/token` | **0** | 清净 |
| `singboxConfigId` / `mihomoConfigId` | **0** | 清净 |
| `defaultVersion` | **0** | 清净 |
| `recordRequest` / `recentRequests` | **0**（`status.ts` 369→96，改 `saveSourceStatus`/`listSourceStatus`） | 清净 |
| `ADMIN_TOKEN` | src/api **0**（`env.ts`/`worker.ts`/`dev-server.ts`/`api/index.ts` 全清），但 `docker-compose.yml:9` 仍在且是 `${ADMIN_TOKEN:?请先设置}` 必填 | **半残留 P2** |
| `DEFAULT_SINGBOX` | 3 处（`defaults.ts:1`、`subscribe.ts:14/332`、`tests/scenario.test.ts`、`scripts/scenario.ts`） | **未清净** |
| `DEFAULT_MIHOMO_TEMPLATE` | `mihomo.ts:232` 别名 + `pipeline.ts:60` 的 `??` | **未清净** |

- `DEFAULT_SINGBOX` 为何仍是死分支：`serveSubscription` 先 `pickConfigByCore`，拿不到就 409（`subscribe.ts:404`、`:417`），走到 `buildInputFor` 时 `config` 必非 null ⇒ `subscribe.ts:330-333` 的 `: DEFAULT_SINGBOX` / `: DEFAULT_MIHOMO` 不可达（rf-arch §2.3 未执行）。
- **P2 连带**：`docker-compose.yml` 现在既必填无效的 `ADMIN_TOKEN`、又**不设 `ADMIN_PATH`** ⇒ 按 compose 起容器后管理页 404、`/api/*` 全 503（fail-closed 是对的，但 compose 文件没跟上重构）。
- 其它残留：`status.ts:28` `SourceStatus.key`（无读者）；`pickConfigByCore` 未改名（rf-arch §4.1）；`targetFromQuery` 仍是 `map`+`flags` 两张表（`subscribe.ts:240-260`，`surf` 只在 flags、`clash.meta` 只在 map）。
- **P2 行为缺口（rf-arch §1.1 的活 bug 未修完）**：`deleteConfig` 不解绑。实测 `DELETE /api/configs/<已绑定的 surge 模板>` → `bindings.surge` 仍指向死 id → `GET /sub?…&surge` **404 `configuration not found`**（重构前是 409，现在更误导）。UI 侧靠 `ui/script.ts:502-513` 删除后补 `PUT bindings[kind]=''` 兜住，直接调 API 就会留下悬空绑定。
- `docs/`：`docs/review/` 34 份历史报告仍把 `/api/build`、`/api/token`、`ADMIN_TOKEN` 当现状（`SUMMARY.md:464` 与 `:722` 自相矛盾），且仍无 `docs/review/README.md` 归档索引（rf-arch §7.4 未执行）。**README 已重写且与代码一致**：入口 `/<ADMIN_PATH>`、订阅仅 `?token=`、409 语义、4 条安全约束逐条可复现。

## 5. 新结构 `ui/{index,script,styles}` ——**拆分干净**

- `renderUi` 仍无内联样式/事件：三文件 `grep -c 'style="'` 全 0，无 `on[a-z]+=`；`<style nonce>` / `<script nonce>` 各 1 处，nonce 在 html 里出现 2 次且与响应头一致（实测 `nonce-dd5dcde4232a4c85`，CSP 为 `default-src 'none'; script-src 'nonce-…'; style-src 'nonce-…'`）。
- `__CLIENTS__` 只注入一次且无残留：`renderUi('abc123')` 后 `__CLIENTS__` 计数 **0**，`CLIENTS` JSON 已落在 `const CLIENTS = __CLIENTS__`（`script.ts:158`）。唯一一次替换成立的原因是 `script.ts:1` 那行注释在模板字面量**之外**。
- `tests/ui-script.test.ts` 仍能抓到脚本：`/<script nonce="test-nonce">([\s\S]*?)<\/script>/` 命中 806 行脚本并 `new Function` 通过；另有 3 条护栏（无内联样式/事件、弹窗在 `main` 之外、`.hide{display:none!important}`）随 118c9f1 新增。
- **P2 脆弱点**：`ui/index.ts:233` 用 `.replace('__CLIENTS__', …)`——只替换首个匹配，且是**字符串替换**（`$&`/`$'` 语义）。今天安全（只出现 1 次、JSON 里无 `$`），但脚本里再出现一次就会静默漏替换成语法错误。建议 `replaceAll` + `assert(count===1)`。

## 6. 共享元数据 `src/shared/clients.ts` ——**收敛了一半**

- 已收敛：`CLIENTS` 单一表驱动 `CLIENT_KINDS`/`KIND_LABEL`/`isClientKind`（`shared/clients.ts:18-27`）；`store/configs.ts:6-9` 与 `ui/index.ts:9` 直接复用；`subscribe.ts:237` `LABEL = {...KIND_LABEL, base64:'通用'}`；UI 的订阅链接下拉由注入的 `CLIENTS.map(c=>[c.param,c.label])` 生成（`script.ts:159`）。
- **P1 未收敛（第二处硬编码）**：`ui/script.ts:209-217` 仍手写一份"顺序 + 名称"的客户端矩阵 `['sing-box',…],['Mihomo',…],['Surge',…],['Loon',…],['Quantumult X',…],['Surfboard',…],['Quantumult',…]`。而 `CLIENTS` 里 mihomo 的 label 是 **`Clash`** ⇒ 同一页"客户端支持"写 **Mihomo**、"订阅链接"下拉写 **Clash**（实测 renderUi 产物同时含 `'Mihomo'` 与 `"Clash"`）。应改成 `CLIENTS.map(...)`，连同 `clients.<kind>` 计数一起表驱动。
- 仍在的多份表：`subscribe.ts:23-32` `EXT`/`FILE_BASE`、`:240-260` map+flags、`:268-276` UA 正则；`render/clients.ts:297` `Format` 与 `ConfigKind` 只是恰好同构，无类型级约束。

## 7. 门禁与覆盖

```
node --test tests/*.test.ts   → tests 112 / pass 112 / fail 0      (exit 0)
npx tsc --noEmit              → 无输出                              (exit 0，tsconfig 已开 noUnusedLocals)
node scripts/parity.ts        → 一致 20/20                          (exit 0)
--experimental-test-coverage  → 行 90.97% / 分支 71.50% / 函数 91.30%
```
最弱处：`ssrf.ts` 61.32%/60.00%（`5-19`、`21-36` 全未覆盖）、`router.ts:41-43/60-64`（限流修剪与 `TRUST_PROXY` 分支）、`subscribe.ts:179-190`（缓存/陈旧回退）。

**3 个最该补的测试**：
1. **SSRF 分支矩阵**：`isPrivateHost`/`assertPublicTarget` 覆盖 `[fc00::1]`/`[fd00::1]`/`[fe80::1]`/`[::ffff:127.0.0.1]`/`[64:ff9b::7f00:1]`/`2130706433`/`0177.0.0.1`，外加"`allowPrivate=false` 时 `collectNodes` 把内网源计入 `failed`"。现在 rf-sec 的 P1 修复**没有任何护栏**（该文件 61% 行覆盖，恰好漏掉新写的两个函数）。
2. **`ALLOW_PRIVATE_SOURCES` 语义**：dev-server 未设该变量时必须拒内网源（现状默认放行，实测成功）；worker/api 侧要么接线、要么断言"忽略"。这条测试今天会红，正好锁死 §2 的 P1。
3. **文本客户端注入矩阵**：`tag`/`server`/`password`/`headers.Host`/`plugin_opts`/`alpn` 含 `$&`、`$'`、`{names}`、`\n`、`\r\n`、`\0` 时，`renderClientTemplate` 的换行数必须等于模板行数（现状 `headers.Host` 会多 2 行）；顺带断言 4MB 按字节计、超限回 413/422 而非 500。

## 结语

1. 无 P0；**P1 四条**：①默认自托管（dev-server/Docker）`ALLOW_PRIVATE_SOURCES=1` 把 SSRF 网关关了；②`headers.Host`/`plugin_opts`/`alpn` 未清洗，文本客户端配置仍可被订阅源插行；③`wrangler.toml` 明文 `ADMIN_PATH` + 无盐确定性 cookie ⇒ 仓库读者可算出管理 cookie；④`ui/script.ts:209` 第二份客户端表且 label 与 `shared/clients.ts` 漂移。
2. P2 集中在"重构没跟到边角"：`docker-compose.yml` 仍必填无效 `ADMIN_TOKEN` 且不设 `ADMIN_PATH`（容器默认不可用）、`DEFAULT_SINGBOX`/`DEFAULT_MIHOMO_TEMPLATE` 死兜底、`DELETE /api/configs` 不解绑导致订阅 404、4MB 按字符计且超限 500、`docs/review` 无归档索引。
3. 核心安全面（鉴权 fail-closed、SSRF 目标校验与跳转阻断、`String.replace` 模板注入）经实测**确实修好了**，剩下的是一条同族注入（字段面没扫全）、两个方向反了的默认值、一处重复表，都是 1–10 行级改动加上述 3 条测试即可封口 ⇒ **可以收敛，但需再审一轮**（这四项修完 + 3 条测试落地再宣布收敛）。
