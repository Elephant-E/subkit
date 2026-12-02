# r18 · 功能正确性复核（ee10e768）

**pin**：`ee10e7682a40fa4ad18f8cf6818ab65b40d98af1`（复核开始时为 `6765cec`；期间落地的 `ee10e76` 只改 `src/server/ui/script.ts`+`styles.ts`，`server/**`/`parsers/**`/`render/**` 零改动，故行为结论对两 commit 均成立）
**`src/**` sha256（52 个 `.ts` 合并，@ee10e768）**：`6f6616d8efea7b4cac409635d466d5c4d90f647191c79880ef4579df863cd610`
复现：`find src -name '*.ts' | sort | xargs shasum -a 256 | shasum -a 256`
**工作区**：`git status --porcelain` 对 `src/**` 无输出（仅他人 `?? docs/review/r18-ui.md`、`?? docs/screenshots/r18/`）；全程只读 `src`，脚本放 `/tmp/r18-code-src/`。
**环境**：`PORT=8888 ADMIN_PATH=panel ALLOW_PRIVATE_SOURCES=1 DATA_DIR=/tmp/r18-code-data node src/dev-server.ts`；源靶站 `:8870`（本地，供 uri-list/Clash/sing-box JSON/50 源）；内核 `/tmp/sing-box-1.11.15-darwin-arm64/sing-box`、`.../1.14.6...`、mihomo `v1.19.34`（`/tmp/m2`）。数据集：13 条 URI（解析出 14 节点，含 shadowtls 伴生节点），7 类模板各 1 份并全部绑定，token=`tk18`。

## 1. 订阅矩阵（7 模板 × 8 参数 × 8 UA）——**通过，1 处计数偏差**
命令：7 类模板各 `POST /api/configs` + `PUT /api/settings {bindings}` 全绑定后，逐个 `curl -H 'user-agent: curl' '/sub?token=tk18&<参数>'`；自适应用 8 种 UA 重放。数据集 6 节点（ss/vmess/vless+tls/trojan/hysteria2/wireguard）。

| 显式参数 | 状态 | content-type | `x-subkit-nodes` |
|---|---|---|---|
| `&sub` | 200 | text/plain; charset=utf-8 | 5（wg 无 toUri，正文 5 行） |
| `&clash` | 200 | text/yaml; charset=utf-8 | 6（正文 proxies 6） |
| `&sb` | 200 | application/json; charset=utf-8 | **5（正文 5 outbound + 1 endpoint = 6）** |
| `&surge` / `&loon` / `&surfboard` | 200 | text/plain; charset=utf-8 | 6 / 6 / 6（正文同） |
| `&quanx` | 200 | text/plain; charset=utf-8 | 4（hy2/wg 不支持） |
| `&quantumult` | 200 | text/plain; charset=utf-8 | 3（vless/hy2/wg 不支持） |

- 自适应 8/8 → 200：`clash`→yaml、`sing-box`→json、`Surge`/`Loon`/`Surfboard`/`Quantumult X`/`Quantumult`→各自 conf、未知 UA→base64（`n=5`）；目标未绑模板时自动回退 base64（实测 unbind surge 后 Surge UA → 200 `text/plain`+`subkit.txt`）。
- 7 类模板正文均实际套用：surge/loon 以 `[Proxy]` 开头、quanx `[server_local]`、surfboard `[General]`、quantumult `[server]`，无 `{nodes}`/`{names}` 残留；clash/sb 均可 JSON/YAML 解析。
- **未绑定显式请求 409**：`GET /sub?token=tk18&surge` → `409 Conflict`，body `未绑定 Surge 模板：请到「模板」页新建该类型的模板并开启绑定`。
- **P2（§1 内发现）**：Surge/Surfboard 默认骨架（`defaults.ts:54/57`）没有 `{wg}` 占位符，而 `clients.ts:119` 会输出 `wg1 = wireguard, section-name=wg1`；实测正文只有该代理行、无 `[WireGuard wg1]` 段（`clientBlocks.wg` 被丢弃），Surge/Surfboard 端会引用不存在的 section。Loon 的 WG 为内联写法，正常。
- 结论：状态码/content-type/回退语义符合 README；两处偏差是 sing-box `x-subkit-nodes` 少算 WireGuard endpoint、默认文本骨架缺 `{wg}`。
## 2. 真内核校验——**六协议通过；全量集暴露 shadow-tls P1**
同一批 6 节点（ss / vmess / vless+tls / trojan / hysteria2 / wireguard）绑定 `sb-1.11`/`sb-1.14` 后取 `GET /sub?token=tk18&sb`，落盘 `fv-1.11.json`/`fv-1.14.json`：
```
/tmp/sing-box-1.11.15-darwin-arm64/sing-box check -c fv-1.11.json  → exit 0
/tmp/sing-box-1.14.6-darwin-arm64/sing-box  check -c fv-1.14.json   → exit 0
/tmp/m2 -t -f fv-six.yaml -d /tmp/.../mihomo-data                   → exit 0（test is successful）
```
- 六类节点在 1.11/1.14/ mihomo 三内核均合法；`ss` 含 2022 方法、`vless` 为 tls+ws、wireguard 已转 `endpoints`。
- **全量 14 节点集（含 `?shadow-tls=<b64>`）mihomo 失败**：`proxy 12: ss 13.13.13.13:8388 initialize shadow-tls-plugin error: '' has unset fields: host`，exit 1。根因见 §6-1：`ss.ts:186` 用 `slice(start+10)` 切出 `=<b64>`，前导 `=` 被 `b64Decode` 当空串 ⇒ password/host/version 全丢；把同一 URI 改为 `?shadow-tls;<b64>` 后 mihomo exit 0、sing-box 输出 `version:3,password:stpass,server_name:st.example.com`，确认根因。sing-box 对空 password 仍 `check` 通过（运行时才会失败），故只有 mihomo 报错。
- 结论：要求的六协议内核校验全部通过；但只要订阅含标准 `?shadow-tls=` 写法，mihomo 整份配置被拒。
## 3. 版本差异（1.11 vs 1.15）——**传递正确，WG 无版本差**
同一 14 节点集分别绑 `sb-1.11`/`sb-1.15`（`version` 字段），响应头 `x-subkit-version` 分别为 `1.11`/`1.15`：
| 观测 | 1.11 | 1.15 |
|---|---|---|
| DNS servers[0] | `{"tag":"dns_local","address":"local"}`；远端 `address:"https://1.1.1.1"`+`address_resolver` | `{"type":"local","tag":"dns_local"}`；远端 `type:"https"`,`server:"1.1.1.1"` |
| route | 无 `default_domain_resolver` | `default_domain_resolver:"dns_local"` |
| anytls | **outbounds 无 anytls**（`isTypeSupported('1.11')=false`） | 有 `anytls1` |
| wireguard | `endpoints` 1 条 | `endpoints` 1 条（结构相同） |
| `x-subkit-nodes`/skipped | 12 / 2 | 13 / 1 |
- `diff <(json.tool vd-1.11.json) <(json.tool vd-1.15.json)` 只差上表 + 随机 http tag；1.11 输出用 1.11.15 `check`、1.14/1.15 同构输出用 1.14.6 `check` 均 exit 0 ⇒ 1.11 内核接受 endpoint 写法，"1.11 vs 1.15 的 wireguard endpoint 差异"实际不存在（1.11 起已是 endpoint）。
- 例外（P3）：`&clash` 也返回 `x-subkit-version: 1.15`，但 mihomo 模板无版本概念，该头对 Clash 无意义且易误导。
## 4. base64 语义——**四种输入均符合预期**
| 源/手动 | 命令 | 结果 |
|---|---|---|
| 源=uri-list（3 链接）+2 手动 | `GET /sub?token=tk18&sub` | 200，解码 5 行：前 3 行与源原文逐字节相同，后 2 行为手动节点序列化；头 `x-subkit-nodes:5` |
| 源=Clash YAML +1 手动 | 同上 | 200，2 行均为序列化链接（`ss://…@5.5.5.5:8388#clash-one` + vless） |
| 源=sing-box JSON、无手动 | 同上 | 200，1 行 `ss://…@6.6.6.6:8388#sb-one` |
| 无源无手动 / 源为空文件 | 同上 | **422**，body `no nodes`（不进入 200 空 base64） |
- 结论：链接列表沿用原链接、JSON/Clash 重新序列化、空节点 422 三条语义正确；序列化覆盖 ss/vmess/vless/trojan/hysteria2/tuic/anytls/socks/http，未覆盖 hysteria(v1) 与 wireguard（头里以 `x-subkit-skipped` 暴露，不计入正文）。
## 5. 节点禁用——**渲染格式 -1 正确；base64 源链接绕过禁用（P1）**
`PUT /api/settings {"disabledNodes":["shadowsocks|1.1.1.1|8388|ss1"]}`（6 节点集，ss1 为手动节点），前后各格式节点数：
| 格式 | 前 | 后 | 头 `x-subkit-nodes`=正文? |
|---|---|---|---|
| sub | 5 | 4 | 是 |
| clash | 6 | 5 | 是（proxies 5） |
| sb | 5 | 4 | **否：正文 5（4 outbound+1 endpoint）** |
| surge/loon/surfboard | 6 | 5 | 是 |
| quanx / quantumult | 4 / 3 | 3 / 2 | 是 |
- 渲染类格式禁用语义正确；sb 的 1 个偏差是 §2/§5 同一条 endpoint 计数 bug（`pipeline.ts:68` 只数 `outbounds`，`endpoints` 未计入）。
- **base64 + 源为链接列表时禁用失效**：源 `:8870/uri.txt` 4 条链接，禁用其中 `ss-one` 后 `GET /sub?token=tk18&sub` 仍返回 4 行（`x-subkit-nodes:4`、`skipped:0`），而 `GET /api/nodes` 的 `enabled` 已为 3。根因：`subscribe.ts:127-183` 收集的 `links` 是原始行，base64 分支 `Array.from(new Set([...links,...manualUris]))` 未过 `filterDisabled`；用户禁用的节点仍被分发。
## 6. 13 类协议解析——**13/13 解析出节点，多数正确、4 类有语义错误**
命令：逐条 `POST /api/parse {"text":"<URI>"}`（`/tmp/r18-code-src/parse13.mjs`）。结果（type / server / port）：
`ss→shadowsocks 1.1.1.1:8388`；`vmess→vmess 2.2.2.2:443`；`vless→vless 3.3.3.3:443`；`trojan→trojan 4.4.4.4:443`；`hysteria2→hysteria2 5.5.5.5:443`；`wireguard→wireguard ""/0（peer 6.6.6.6:51820）`；`tuic→tuic 7.7.7.7:443`；`anytls→anytls 8.8.8.8:443`；`socks→socks 9.9.9.9:1080`；`http→http 10.10.10.10:8080`；`https→http 11.11.11.11:8443`；`hysteria→hysteria 12.12.12.12:443`；`shadowtls→shadowsocks+shadowtls（2 节点，第二 13.13.13.13:8388）`。
- **P1：`ss://…?shadow-tls=<b64>` 丢全部插件参数**（`ss.ts:186` 切出 `=<b64>`）：`{version:1,password:"",tls.server_name:""}`；`?shadow-tls;<b64>` 形式才得 `version:3/password:stpass/host:st.example.com`。`tests/parsers.test.ts` 只断言"2 个节点"故未拦住；后果见 §2（mihomo 整份配置被拒）。
- **P1：`https://user:pass@host:port#name` 丢用户名/密码且忽略 fragment**（`https.ts:9-25`）：实测 tag 每次请求随机（`L3UeTJsX_http`/`Tew7le38_http`），无 `username/password`；`disabledNodes` 因此失效（存 `http|11.11.11.11|8443|6pXvJn5q_http` 后下一次 `enabled` 仍 1、tag 变 `zylelleO_http`）。
- **P2：`trojan` 的 `type=ws` 只有在带 `host` 时才建 transport**（`trojan.ts:37-47`）：`trojan://pw@1.2.3.4:443?type=ws&path=/ws#t` 输出无 `transport`，实际退化为裸 TCP。
- **P2/P3**：`hysteria2?mport=20000-30000` 未解析（只认 `host:443,20000-30000` 逗号式，`hysteria2.ts:32`），`server_ports` 缺失，`to-uri.ts:118` 的 mport 永远不触发；`http://<b64(user:pass)>@host` 的 userinfo 不解码（`http.ts`，username 存成 base64 串，再被 toUri 二次编码）；WireGuard 的 `/api/parse`/`/api/nodes` 把 server/port 显示为空（实际在 `peers[0]`）。
## 7. KV 语义——**键格式/TTL/meta 一致；2 个 P3 残留**
- `status:src:`：4 个源写入 4 个键 `status:src:<sha256[0:16]>`；记录含 `key/host/nodes/ok/error/updatedAt`，实测 uri 源 `nodes:4,ok:true`、空源 `nodes:0,ok:false,error:"fetch failed"`。`/api/status.sourceStatus` 可读回。
- `subcache` TTL（`CACHE_TTL_MS=120_000`）：首次 `/sub` 抓源 1 次并写 `subcache:<sha256[0:24]>`；2 秒内重放命中缓存（源计数不增、`ts` 不变）；把缓存 `ts` 改到 121 秒前再请求 → 重新抓取（正文由 3 变 4 行、`ts` 更新）；`/api/nodes?refresh=1` 绕过缓存直接抓取。
- `config-meta:` 与 `config:`：11 份模板逐份比对 `name/core/version/createdAt/updatedAt/size==content.length` 且 meta 不含 content → **11/11 一致**；`PUT` 保留 `createdAt` 并刷新 `updatedAt`/`size`；`DELETE` 同时删两键并自动解绑（实测 `unbound:["surge"]`）。
- P3：`status:src:` 在源被移除后不清理（`/api/status` 54 条 vs 实际 50 源）；空源错误记成通用 `fetch failed` 而非 `no nodes parsed`，面板无法区分"抓取失败"与"内容为空"。
## 8. 性能边界——**均通过，无超时/413**
| 场景 | 命令/构造 | 结果 |
|---|---|---|
| 50 源（各 3 节点） | `PUT /api/sources` 50 条 `:8870/many/N.txt` → `/sub?token=tk18&sb` | 冷 200/**47ms**/32,446B/`n=150`；热 200/**19ms**；`/api/nodes?refresh=1` total 150/failed 0；51 源时 150+1 failed（命中 `MAX_SOURCES=50` 上限） |
| 500 手动节点 | `PUT /api/settings` 500 条唯一 ss URI | PUT **2ms**；`&sub` 200/17ms/32,228B/`n=500`；`&sb` 200/16ms/104,504B/`n=500`；`&surge` 200/11ms/38,118B/`n=500` |
| 50KB 模板 | surge 模板 52,163B（1400 条 DOMAIN-SUFFIX） | 200/**2ms**/52,815B/`n=6`，无占位符残留 |
| 上限 | `MAX_NODES=500`、`MAX_SOURCES=50`、4MB 渲染上限 | 500/50 恰好通过，51 源按设计 failed；未触发 413 |
## 9. 结论
**P0=0；P1=3**（shadow-tls 参数全丢导致 mihomo 拒绝整份配置、base64 源链接绕过 `disabledNodes`、https URI 丢认证且 tag 每次随机）。另有 4 个 P2（sing-box `x-subkit-nodes` 漏计 WireGuard endpoint、Surge/Surfboard 默认骨架缺 `{wg}` 段、trojan ws 无 host 丢 transport、hysteria2 `mport` 未解析）与 3 个 P3（Clash 响应带 `x-subkit-version`、status 键不清理、http base64 凭据/`/api/nodes` WG 展示）。这三条 P1 都直接产生"能下发但连不上/禁用仍下发"的错误结果，故**当前不宜收敛，修掉 3 个 P1 并复跑 §1/§2/§5 后可收敛**。
