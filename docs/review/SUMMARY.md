# subkit 全面审查汇总

审查方式：5 个并行审查员（解析层 / 渲染层 / 服务与安全 / 抓取层 / 工程化）+ 2 份独立复核 + 负责人补审。
共 8 份报告、167 条发现：P0 8 条、P1 49 条、P2 66 条、P3 44 条。

| 报告 | P0 | P1 | P2 | P3 |
|---|---|---|---|---|
| 00-lead.md（负责人） | 0 | 2 | 5 | 2 |
| 01-parsers.md + rev2 | 2 | 6 | 15 | 9 |
| 02-render.md | 1 | 5 | 4 | 2 |
| 03-server.md + rev2 | 3 | 17 | 16 | 9 |
| 04-fetch.md | 2 | 7 | 10 | 7 |
| 05-engineering.md | 0 | 17 | 18 | 8 |

## 已修复（本轮）

### 崩溃 / 全站不可用
- `detect()` 遇含 `%` 响应体抛 URIError → 整条接口 500（04 P0-1）：`tryBase64` 加兜底
- 超时只覆盖响应头，慢速 body 永久挂起（04 P0-2）：body 读取并入同一 AbortController
- `resp.text()` 抛错击穿 `Promise.all`（04 P1-2）：并入 try，计入 attempts
- dev-server 半截上传打死进程（03 P0-2）：body 读取 try/catch → 400
- 顶层无错误边界（03 P1-4）：`handleRequest` 包 try/catch，回显改为通用 `internal error`

### 安全
- 默认零鉴权（03 P0-1）：未配 `ADMIN_TOKEN` 时 `/admin` 返回 503，`/api/*` 401；dev-server 自动生成并打印
- `/raw` 免鉴权泄露全部节点链接（03 P1）：改为必须携带主/访客 token
- `mask=proxy` 可绕过成 SSRF（03 P1）：补 IPv6/映射地址/ULA 判定、`redirect:'manual'`、5s 超时、2MiB 上限、`..` 拒绝、方法与 `HEAD` 对齐
- 配置名/选项注入 XSS（03 P1）：`esc()` 覆盖表格与下拉框
- 响应头（00-lead）：`cache-control: no-store`、`x-frame-options: DENY`、`referrer-policy`、`nosniff`、下载文件名去重复前缀
- `PUT /api/settings` 零校验导致管理员自锁（03 P1-5）：字段类型/枚举/数值范围校验
- `/s/:code`、`/sub/:id` 绕过总开关（03 P1-2）：受 `enabled` 约束

### 数据正确性
- 去重键过粗（04 P1-1）：`type|server|port`
- mihomo 分组引用原始 tag、重命名后成孤儿（02 P1）：维护 tag→最终名映射，实测 orphan 0
- YAML 未转义 ` #` / `:` / 数字样式（02 P0）：重写 `NEEDS_QUOTE`，`HK #1`、`1e5`、`null` 均正确往返，`mihomo -t` 通过
- 文本格式节点名含逗号/井号破坏行（02 P1）：渲染前净化，含引号转义
- `unquote` 孤立 `%` 整行丢（01 P1）：兜底原文
- vmess `?query` 形式全丢（01 P1）：改手工切分，不再依赖 `new URL`
- query 大小写敏感（01-rev2 P2）：保留原键并补小写别名（不破坏 camelCase 参数）
- ss IPv6 未剥方括号（01 P2）：`stripBrackets`
- vless flow 无 TLS 也写入且值被改写（01-rev2 P1）：仅 TLS/REALITY 且保留原值
- 非法端口/空 server 节点进入配置（01 P0-1）：`parseLine` 统一校验，wireguard/detour 例外
- 并发抓取（00-lead）：`Promise.all` 替代串行
- base64 输出对 base64/uri-list 源为空（00-lead）：补链接提取
- CloudflareKV `list` 不分页（03 P1-7）：cursor 翻页

## 未修（按优先级，均已在报告里给出复现与方案）

### P0 级
- 无：本轮 P0 全部处理。渲染层 `filter` 语义与 1.11 DNS 兼容见下。

### P1 级
1. **1.11 目标版本未真正改写 DNS**（02 P1）：`version.ts` 的 `dnsFormat` 无消费者，1.15 模板直接喂 1.11 会被拒。需按版本重写 `dns.servers`。
2. **sing-box `filter` 不支持 `types`，空 keywords 让 exclude 全删**（02 P1）。
3. **mihomo 传输层字段**（02 P1 / 04 P1-4）：`h2-opts.host` 需数组、`httpupgrade` 丢失、`quic` 未映射；`from-mihomo` 的 `network: h2` 读错 opts。
4. **ss 插件/凭据细节**（04 P1-5 / 01 P1）：`v2ray-plugin` 丢弃、socks 无 padding base64 凭据错位、明文 userinfo 含 `/` 时整行丢。
5. **wireguard 字段错位**（04 P1-6）：`from-mihomo` 的 peers 原样透传，两渲染器取不到。
6. **sing-box outbound 数组被误判 clash-yaml**（04 P1-7）：应识别 `server_port`。
7. **shadow-tls `detour` 拼字符串**（01 P0-2）：改名后不断链，需按 tag 映射重写。
8. **解析器 `toInt` NaN 进节点**（01 P0-1）：本轮加了出口校验兜底，根因仍在各解析器。

### P2/P3 级（择要）
- KV 并发写无 CAS、Upstash 401 时假成功、FileKV 键归一化撞键
- 无速率限制、订阅结果无短缓存、`/api/health` 未鉴权
- 测试共享 MemoryKV 导致「26/26 全绿」依赖顺序（05 P1）；覆盖率行 76% / 分支 60%
- 无 tsc 类型检查、CI 只跑 test+deploy、`tsconfig.json` 未入库
- presets/`/s/:code` 整套 API 已无 UI 使用，属死代码
- README 与实现多处不一致（用例数、Loon wireguard、去重口径、API 表）

## 当前验证基线
- `node --test`：26/26
- `node scripts/parity.ts`：一致 20/20
- `sing-box 1.14.6 check`：通过；`mihomo -t`：通过（含 `HK #1` 之类恶意名）
- 响应：`cache-control: no-store`、`x-subkit-nodes` / `x-subkit-skipped`

## 第三轮重构（已修）

- mihomo 覆盖模板自带 proxies → 改为合并；分组被过滤清空时回退 `DIRECT`
- `clients.ts` 分组列表改用净化后的名字（此前节点行净化、分组仍用原名，引用断裂）
- Surfboard 补 `[WireGuard]` 段；QuanX `tag=` 净化；Loon REALITY 改用 `public-key`/`short-id`；Surge/Surfboard hysteria2 补 `salamander-password`
- `http://` 不再强制 TLS（Python 版旧行为，对拍已加白名单）
- presets 死代码整块移除：`/api/presets`、`/s/:code`、`/sub/:id`、`store/presets.ts`，`newId` 迁到 `store/kv.ts`
- ss 明文 userinfo 含 `/` 时不再整行丢弃
- 回归用例新增 3 条（mihomo 模板代理合并、Surfboard wireguard 段、http 不强制 TLS）

## 第四轮重构（本地未提交）

- Surge：`tuic` → `tuic-v5, uuid=…, password=…`；VLESS 补 gRPC（`grpc=true, grpc-service-name=`）
- mihomo：补 `quic-opts`、WS `max-early-data` / `early-data-header-name`；模板自带 proxies 合并（前一轮）
- YAML：控制字符转义；sing-box 单组被过滤清空时整组移除
- 命名：双字母码改为独立大写词块匹配（`my node` 不再误判），新增 CN 规则，重名去重改集合判重
- 解析：scheme 大小写归一（`VLESS://`/`HY2://`）、tuic tag 解码与端口校验、hysteria/hysteria2 端口校验、ss 明文 userinfo 含 `/`、ss shadow-tls 参数非法时退化为普通 ss
- 渲染：未知占位符 `{typo}` 不再静默退化成 DIRECT；移除 `keepFilter` 与 `tailcat` 死条目
- 存储：`putSettings` 进程内串行锁；新增 store 测试
- 测试：从 26 → 52 条；覆盖率 行 86% / 分支 66% / 函数 88%

## 第五轮 review ↔ 重构（本地未提交）

报告：`r5-parsers-fetch.md`（12）、`r5-render.md`（12）、`r5-server.md`（12）、`r5-store-eng.md`（12）。

### 已修
- **P0** `from-mihomo.toTls` 对隐式 TLS 协议丢参数 → trojan/hysteria/hysteria2/tuic/anytls 现在完整带上 sni/alpn/skip-cert-verify
- **P0** `mask=proxy` 绕过（`localhost.`、`[::ffff:7f00:1]`）→ 尾点归一、IPv4 映射地址与十进制 IP 解析
- **P1** `adaptDns` 单向 → 双向（旧模板喂 1.15 也合法）；1.11 fakeip 字段迁到 `dns.fakeip`；1.12+ 自动补 `route.default_domain_resolver`
- **P1** 空数据源导致 `route.final` 悬空 → 丢弃分组时同步修正引用与 final
- **P1** 订阅代理响应可被同源利用 → CSP sandbox + `no-store` + `nosniff`
- **P1** SUBAPI 用请求 Host 拼 `/raw` 泄露主 token → 必须显式配置 `SUB_PUBLIC_URL` 才启用
- **P1** `redirect` 允许 `javascript:` → 只允许 http(s)
- **P1** 非 JSON body → 400；`sources` 非数组 → 400（不再静默清空）
- **P1** mihomo `type: https` 原样输出 → 映射为 http+tls；模板自带代理参与去重
- **P1** 文本客户端重名节点 → 自动加序号，分组引用同步
- **P1** 双层 base64 返回 `ok` 但 0 节点 → 内层不可用则判 unknown
- **P1** anytls/hysteria2 缺凭据时把端口当密码 → 直接丢弃
- **P1** wireguard 出口校验（端口范围、公钥必填）
- **P1** body 体积只信 content-length → 读后二次校验
- **P1** FileKV 键归一化撞键 / list 返回非原键 → base64url 文件名 + tmp+rename 原子写
- **P1** settings 坏数据被静默覆盖 → 先备份 `settings:corrupt:<ts>`；CAS 冲突改为抛错而非假成功
- **P1** `saveConfig` 无锁、PUT 未知 id 静默新建 → 加锁 + 404/409
- **P1** CI 门禁是假的 → 去掉 `continue-on-error`，typecheck 用 `npx -y typescript@5.6.3`
- **P2** YAML 布尔/特殊数值（yes/Y/.inf/.nan/0b101/1_000/1e21）按字符串输出；命名去控制字符；三字母代码（USA/KOR/JPN/HKG/SGP）识别；QuanX vmess 双 `obfs` 键

### 仍待处理
- Loon/Surge 对 httpupgrade/gRPC 的传输表达（官方文档缺依据）
- `supportedCount` 仍是"能出多少行"而非"客户端真能导入多少"
- 覆盖率 86% 行 / 66% 分支，`CloudflareKV`、`UpstashKV` 仍无测试桩

## 第六轮（端到端 + 部署）— 本地未提交

报告：`r6-deploy.md`（13 条）、`r6-e2e.md`（进行中）。

### 已修
- **P0** `SUB_PUBLIC_URL` 未进 `Env` 类型、三个入口都没透传 → SUBAPI 是死代码；现已贯通（并作为启用外部转换的前提）
- **P0** Vercel 缺 `vercel.json` → 所有路径 404；已补重写规则；`api/index.ts` 补 GET/HEAD 无 body 保护与 2MB 上限
- **P0** Docker 以 root 跑 dev-server、无 `.dockerignore`、compose 没 `ADMIN_TOKEN`（每次重启换 token）→ 非 root 用户、`.dockerignore`、`ADMIN_TOKEN` 必填、HEALTHCHECK、`SIGTERM` 优雅退出
- **P1** `nodejs_compat` 仅为 `process.env.SB_DET` 与 FileKV 而存在 → 拆出 `store/file-kv.ts`、`SB_DET` 改 `globalThis`，实测去掉 `compatibility_flags` 仍可打包
- **P1** Workers CPU/subrequest 预算 → 节点数上限 500（超出截断并回 `x-subkit-truncated`）
- **P1** `/api/health` 在鉴权门后，容器探针拿不到 → 改为免鉴权（仅返回 `{ok:true}`）
- **P2** `concurrency.cancel-in-progress` 会杀掉正在进行的发布 → 仅 PR 取消；`tsconfig` 覆盖 `api/`、`scripts/`；`wrangler.toml` 开 `[observability]`

### r6-e2e 追加修复
- `/raw` 补 `enabled` 闸门（关闭时 403）
- 伪装对根路径 `/` 生效（原先在 mask 逻辑之前就 404 了）
- 畸形 cookie 不再 500（`decodeURIComponent` 容错）
- `/api/*` 未匹配方法统一 405 JSON，不再落进伪装分支；`POST /api/build` 非 JSON → 400
- 限流移到鉴权之后；代理透传 `Location`；配置列表不再回传模板正文（改为 `size` 摘要）

## 第七轮（修复回归 + UI/UX）— 本地未提交

报告：`r7-regress.md`（12 条）、`r7-ui.md`（12 条）。

### 回归验证结果（r7-regress）
11 项确认修好；4 项「修出新问题」已全部处理：
- **P1** Clash 形态 wireguard → sing-box endpoints 残留 `server`/`server_port`、`peers: []` → 已改为先用旧字段构造 peer，再清理顶层字段，空 peer 直接丢弃；实测 1.14 `check` 通过
- **P1** 文本客户端 wireguard 段头仍用原始 tag（`[WireGuard WG #1, 主]`）导致 `section-name` 引用断裂 → 段头改用与代理行一致的最终名
- **P2** `x-subkit-truncated` 恰好 500 个节点时误报 → 改为 `> MAX_NODES` 才标记，并返回 `truncated` 布尔
- **P2** `validateYamlConfig` 误杀 `mixed-port + rules` 这类合法 mihomo 模板 → 放宽为「可解析且顶层是对象」
- **P3** `-.inf` / `+.inf` 未加引号 → 补正

### UI/UX（r7-ui）
- **P1** 全站 `fetch` 无错误处理（失败零反馈）→ 统一 `api()` 包装 + 底部 toast；开关失败自动回滚
- **P1** 删除「使用中」的模板留下悬空绑定 → 删除前提示后果，删除后自动解绑
- **P1** 清空主密码会静默轮换 token → 二次确认 + 保存后回填 + 明确提示旧地址失效
- **P1** 保存反馈写进预览面板、部分源失败被吞 → 改为 toast，预览里显示「失败源 N」
- **P2** 术语混乱（配置/模板、保存节点/订阅源）→ 导航与按钮统一
- **P2** 失效绑定显示成「默认」→ 下拉里显示「（已失效）」
- **P2** 危险操作确认过弱 → 删除模板/取消编辑/清空密码都有明确文案
- **P2** 访客链接无处可取 → 订阅卡片新增「访客」一行
- **P2** 390px 横向溢出、触控区过小 → `.bind` 单列、移动端隐藏次要列、提高 `--text-3` 对比度、加 `:focus-visible` 环
- 复核结论：XSS 防护有效（`<img onerror>`、`"><svg onload>` 均被转义），残留风险是 CSP 的 `unsafe-inline`

## 第八轮（进行中）

- **安全**：CSP 脚本改用 per-request nonce（`script-src 'nonce-…'`），样式保留 `unsafe-inline`（页面大量 style 属性）
- **限流**：`X-Forwarded-For` 不再无条件信任，只有 `TRUST_PROXY=1` 时才读 `x-real-ip`/`x-forwarded-for`；`cf-connecting-ip` 优先
- **功能**：新增「默认版本」设置，未绑定 sing-box 模板时按它生成（实测选 1.11 → legacy DNS → 1.11 内核 check 通过）

### r8-proto 修复
- **P1** QuanX 输出不存在的 `hysteria2=` → 直接不输出（计入 skipped）；QuanX 也不输出 wireguard
- **P1** vless REALITY 公钥带 padding 会让 sing-box 报 `illegal base64` → 解析时去 padding（与 mihomo 渲染一致），对拍加公钥归一
- **P1** mihomo 的 `plugin-opts` 丢裸标志（`tls`/`mux`）→ 现在支持 `key` 与 `key=value` 两种写法，`tls`/`mux` 转布尔
- **P1** 传输层不支持时静默降级（vmess+gRPC 在 Surge、vless+gRPC 在 Loon、httpupgrade 在 QuanX）→ 改为跳过节点，`supportedCount` 与输出同源
- **P1** mihomo 重名去重错位（按 tag 做键）→ 改用节点对象做键，实测 `dup/dup 2` 组内引用正确、无孤儿
- **P2** Loon：ss 用 `obfs-name=`、trojan 支持 ws、新增 wireguard 单行形式；Surge wireguard 段补 `dns-server` 且支持多 peer；mihomo hysteria2 补 `ports`

### r8-api 修复
- **P1** FileKV 固定 `.tmp` 名导致并发写互相覆盖（实测 20 并发 → 5 成功 95 次 500）→ 改为随机后缀；`putSources` 加锁；实测 50 并发写同一批键无异常
- **P1** mask 反代可用 `//host` 拼接跳出目标域（SSRF）→ 拒绝 `//`、`://` 与 `..`，并按 origin 校验
- **P1** `ADMIN_TOKEN` 可走 `?token=` 调 `/api/*`（密钥进日志）→ 该通道仅限 `/admin`，`/api/*` 必须 cookie
- **P1** 转发头可伪造绕过限流 → 默认不信任任何转发头，`TRUST_PROXY=1` 才读 `cf-connecting-ip`/`x-real-ip`/`xff`
- **P1** 方法矩阵混乱 → `POST /admin` 405、`/api/unknown` 404、`settings/sources` 405 带 `Allow`
- **P2** inline mihomo 模板被当成 JSON 校验 → 按内核选 YAML 校验；`core` 非法值 400；`content` 非字符串 400
- **P2** 登录页/nginx 伪装页缺安全头 → 统一补 `no-store`/`nosniff`/`XFO`/`no-referrer`
- **P2** `x-subkit-truncated` 原为上限值 → 改为实际丢弃数量

### r8-api 追加修复
- **P1** `/api/configs` 列表 O(n) 逐条读（101 条配置 = 101 次 KV 读，Workers 免费层直接超 subrequest）→ 新增 `config-index` 摘要索引，增删时维护，缺失时回退全量扫描并重建；实测列表只读 ≤2 次
- **P1** 坏数据配置 `GET /api/configs/:id` 500 → `getConfig` 解析失败返回 null → 404
- **P2** `x-subkit-nodes/skipped` 只覆盖 5 种文本格式 → base64/sing-box/mihomo 也统一返回（sing-box/mihomo 按实际写出节点数计）

### r9-data 修复
- **P0** 配置索引并发丢条目（20 并发新建只剩 1 条）→ `writeIndex` 加锁、新建也走 `config:new` 锁；实测 20 并发后索引 20 条
- **P1** 截断不可观测（501 与 800 输出相同、`truncated` 恒 0）→ `collectNodes` 返回 `dropped`，头里写实际丢弃数（实测 800 节点 → `x-subkit-truncated: 300`），base64 链接也按上限截断（解码后 500 行）
- **P1** 去重键过粗会合并不同凭据/不同 ws path 的节点 → 指纹加入 uuid/password/method/transport/SNI/reality key；实测不同密码保留、完全重复才合并
- **P1** 版本三源不一致且无版本响应头 → 新增 `x-subkit-version`
- **P1** Upstash `KEYS` 把前缀当 glob → 改 `SCAN MATCH COUNT` 分页
- **P2** `/api/configs/`（尾斜杠）返回全量列表 → 归一为列表端点；`getConfig` 坏数据返回 404 而非 500

### r9-sec 修复（复核结论：无 P0/P1，只有 P2/P3）
- 订阅三入口（`/sub`、`/<token>`、`/raw`）非 GET/HEAD → 405 + `Allow`
- `/admin?token=` 登录后 **302 到干净 URL**（token 不再留在地址栏/日志）
- 私有网段判定扩展：`198.18/15`、`192.0.2/24`、`198.51.100/24`、`203.0.113/24`、`240/4`、NAT64 `64:ff9b::/96`、6to4 `2002::/16`，并拦截 `nip.io`/`xip.io`/`sslip.io` 等通配 DNS
- mask `redirect` 目标增加公网校验；`mask.target`/`subapi` 一律只接受公网 http(s)（`javascript:`、`file://`、`169.254.169.254` 均 400）
- `POST /api/build` 的 `content`/`sources` 类型与 `core` 枚举校验 → 400（不再 500 或静默按 singbox）
- 429 返回 `Retry-After`；TG 通知不再带请求路径（避免主 token 进消息）
- UI「已失效」选项补 `esc()`


## 交互调整：改为「首次访问设置口令」

- `/admin` 首次访问 → 设置口令页（≥4 位），`POST /api/setup` 写进 KV 并下发 cookie；之后免密进入，无 cookie 才显示登录页
- `ADMIN_TOKEN` 环境变量仍可用，且优先于 KV 口令（便于 CI/运维）
- dev-server 不再自动生成临时口令（之前会覆盖首次设置流程）
- 回归：69/69；实测全新数据目录：首次 200 设置页 → 设置成功 → 带 cookie 200 / 无 cookie 401

## 结构重构（第 10 轮起）

- `src/server/router.ts` 889 行 → 拆分：
  - `src/server/auth.ts`：cookie 解析、管理口令（env 优先 / KV 其次）、登录页、首次设置页
  - `src/server/subscribe.ts`：格式协商、抓取聚合、去重、命名、渲染分发、响应头、mask 页
  - `router.ts` 只保留：路由分发、配置/设置/节点 API、限流、ui 渲染
- 首次访问改为「设置口令」流程（不再依赖环境变量）
- 回归：69/69、对拍 20/20、sing-box 1.14 check 通过、mihomo -t 通过、8 种格式输出正常

### r10-struct 修复（拆分引入的问题）
- **P0** 拆分后 `subscribe.ts` 引用了仍在 router 的 `WILDCARD_DNS` / `URI_RE` / `textError` → 运行时 ReferenceError：`isPrivateHost` 对任何域名抛错（subapi/mask.target 存不进去）、base64 订阅 500。已抽 `src/server/http.ts`（json/textError/methodNotAllowed），常量随函数迁移
- **P0** 类型门禁形同虚设：`Target` 重复声明、`templateOf` 用了未 import 的 `parseYaml`（死代码）→ 已删
- **P1** Clash 形态 wireguard 缺 `allowed_ips` 与公钥（`sing-box` 报 `missing allowed ips`）→ endpoints 补默认 `0.0.0.0/0, ::/0`，`ip` 自动补 `/32`；`fromMihomoProxy` 允许无顶层 server/port（用 peers 或顶层字段补齐）；mihomo `peers:` 形态不再被早退丢弃
- **P1** legacy `dns.rules[].outbound` 未迁移 → 1.12+ 删除该字段（空规则整条移除），1.14 check 通过
- **P1** 解析器丢弃 `httpupgrade` → vless `type=httpupgrade` 与 vmess `net=httpupgrade` 现产出 transport
- **P2** base64 输出未按节点去重（头 17 / 正文 19）→ links 去重后再截断

### r10 收敛轮：最后三项 P1 修复
- **P1 全局可变状态**：`subfetch` 的模块级 `fetchProxy` 改为 `fetchSubscription(url, { proxy })` 显式参数，`collectNodes(sources, proxy)` 从 `env.FETCH_PROXY` 传入；并发请求不再互相清空前缀
- **P1 `TRUST_PROXY` 未接线**：worker / api / dev-server 三入口透传，`wrangler.toml [vars]` 设 `TRUST_PROXY = "1"`（Workers 天然在 CF 后），限流键按真实 IP 分桶
- **P1 默认 mihomo 模板两份且分叉**：`mihomo.ts` 不再自带模板，统一 `DEFAULT_MIHOMO`（补回 GEOIP 规则），`/sub?clash` 与 `build({core:'mihomo'})` 输出一致
- **P1** `/api/configs/` 因 `const path` 被重新赋值导致 500 → 改 `let`，实测 200
- **P2** 405 统一走 `http.ts::methodNotAllowed()`（带 `Allow`）、`/raw` 返回 `x-subkit-truncated`、`data-edit` 值转义

### 收敛判定（第 10 轮）
- 两份第 10 轮报告：`r10-struct.md`（2 P0 / 3 P1）、`r10-regress.md`（0 P0 / 1 P1）→ **全部修复并复核**
- 复核基线：`node --test` 69/69、对拍 20/20、`sing-box 1.14 check` 通过、`mihomo -t` 通过、8 种订阅格式输出正常、`/api/configs/` 200、405 带 `Allow`、限流按 IP 分桶
- 结论：**P0/P1 已清零**；剩余为 P2/P3（CSP 仍允许 inline 样式、cookie 存明文口令、token 比较非常量时间、DNS 解析型 SSRF、`/api/*` 部分方法头、覆盖率约 85%）

## 收尾：P2/P3 清理（全部修复）

- **CSP 去掉 inline 样式**：UI 的 9 处 `style="…"` 改为工具类（`.fill/.scroll/.sec/.bar-lg`），`style-src` 改为 per-request nonce；登录页/首次设置页同样使用 nonce
- **管理口令不再明文**：KV 存 `adminTokenHash`（SHA-256），cookie 存哈希，token 比较改为常量时间比较（`timingSafeEqual`）
- **SSRF 增加 DNS 解析检查**：mask/subapi 目标用 DoH 解析 A 记录并比對私有网段，结果缓存 10 分钟（首次 ~1s，命中 ~25ms）
- **方法矩阵统一**：`/api/*`、`/sub`、`/raw`、`/admin` 的 405 全部走 `methodNotAllowed()`，带 `Allow`
- **测试**：新增 `tests/auth.test.ts`（哈希、常量时间比较、口令优先级、响应助手、SSRF 判定），共 **73 例**；`auth.ts`/`http.ts` 覆盖 100%

## 交互再次调整：默认不需要密码

- `/admin` 与 `/api/*` **默认直接可访问**，不再有首次设置口令页、不再有登录页
- 保护改为**可选开关**：只有部署时设置了 `ADMIN_TOKEN` 才启用登录（哈希存储 + 常量时间比较 + cookie），未设置时全开放
- 删除了 `POST /api/setup`、`setupPage()`、`adminTokenHash` 字段
- 实测：无 `ADMIN_TOKEN` → `/admin` 200、`/api/settings` 200、`/api/setup` 404；设 `ADMIN_TOKEN=secret1` → 无 cookie 401、`?token=` 302

## 根路径订阅（对齐原项目）

- `GET /?token=<主密钥|访客码>&clash|sb|sub|…` 现在直接返回订阅（之前根路径只会 404 或走伪装）
- `/` 未带正确 token 时按「伪装」设置处理（默认 404，可设 nginx / 302 / 反代），与原项目一致
- `/<token>` 保留；`/sub?token=` 别名已删除（去除兼容层）

## 去兼容层（第 11 批）

- 删除 `/sub?token=` 别名（订阅只保留 `/?token=` 与 `/<token>`）
- 删除 `ACCESS_TOKEN` 环境变量（三入口 + Env 类型）
- 删除未使用导出：`mergePathIntoNetloc`、`tryB64Decode`、`SINGBOX_VERSIONS`
- 简化 `adminOk(request, env, url, allowQuery)`（去掉无用 settings 参数）
- 清理 9 处未使用 import（ss/tuic/wg/router）
- 实测：`/?token=&clash` 200 yaml、`/<token>?sb` 200 json、`/sub?token=` 404、`/admin` 200

## 管理入口改为「自定义路径 + 首次访问必设口令」

- 管理路径存于 `settings.adminPath`（默认 `admin`），可自定义（字母/数字/`-`/`_`，≥2 位）
- 首次访问（未设口令）访问 `/admin` 或自定义路径 → **必须设置口令**（≥4 位，同时可指定路径），口令以 SHA-256 存 KV、cookie 存哈希
- 设置完成后：旧 `/admin` 立即 404，只有自定义路径可用；无 cookie 401，`?token=` 登录后 302 剥离
- `/api/*` 同样要求鉴权（cookie 或 env `ADMIN_TOKEN`）
- 设置页新增「管理路径」字段，改完需用新地址访问
- 实测：setup 返回 `{"ok":true,"path":"/my-panel"}` → `/admin` 404、`/my-panel` 无 cookie 401 / 带 cookie 200、`/api/configs` 无 cookie 401

## 去掉外部订阅转换

- 删除 `/raw` 路由与 `viaConverter()`（不再把 `url=…/raw?token=<主密钥>` 交给第三方）
- 删除 `settings.subapi`、设置页「外部订阅转换」区块、`SUB_PUBLIC_URL`（Env + 三个入口）
- 渲染全部走内置（sing-box / mihomo / 5 种文本客户端），不再有回退分支
- 回归：72/72、对拍 20/20

### /admin 彻底移除
- 管理入口只存在 `/<自定义路径>`；`adminPath` 未配置时为不可访问
- 首次初始化入口改为 `/setup`（仅当「路径未设」或「口令未设」时可用，初始化后 404）
- 旧版本写进 KV 的 `adminPath: "admin"` 在读取时视为未配置（迁移），避免残留 `/admin`
- 实测线上：`/admin` 404、`/setup` 200、`/` 404、`/api/settings` 401

### 取消网页初始化：管理凭据只能后台注入

- 删除 `/setup`、`POST /api/setup`、`setupPage()`、`SETUP_KEY`
- 管理入口完全由环境变量决定：`ADMIN_PATH`（路径）+ `ADMIN_TOKEN`（口令，secret）
- 两者未配置时：管理页与 `/api/*` 全部 404/401，任何人都无法抢先初始化或修改
- 设置库里的 `adminPath` / `adminTokenHash` 字段一并移除（不再由网页写入）
- 回归 72/72；本地实测 `/admin` 404、无 env 时 `/panel` 404、配 env 后 `/panel` 401→token→200
- `/api/*` 改为 fail-closed：未配置 `ADMIN_TOKEN` 时一律 401（之前是放开的）
- 实测无 env：`/admin` 404、`/panel` 404、`/api/settings` 401、`/api/configs` 401

### 最终形态：只要路径，不要口令

- 删除 `src/server/auth.ts`（cookie 解析、口令哈希、登录页全部移除）与 `ADMIN_TOKEN`
- 管理页入口 = `/${ADMIN_PATH}`；未配置则 404
- 打开管理页会下发 `subkit_panel=<路径>` cookie（HttpOnly），`/api/*` 只认这个 cookie
  - 因此只知道 `/api/settings` 打不到，必须先访问管理页
- 实测：`/admin` 404、`/panel` 200、`/api/settings` 无 cookie 401 / 带 cookie 200、`/` 404
- 测试 70/70、对拍 20/20

### 最终对齐原项目：根路径登录管理，路径 token 拉订阅

- 管理页回到根路径：`/?token=<ADMIN_TOKEN>` 登录（302 到 `/`，写 HttpOnly cookie），`/` 带 cookie 才渲染 UI
- 订阅只保留路径形式：`/<订阅密钥>?clash|sb|sub|surge|loon|quanx|surfboard|quantumult`
- `ADMIN_TOKEN` 只来自环境变量/secret，网页无初始化入口；未设置时 `/` 404、`/api/*` 401
- 移除 `ADMIN_PATH`（不再需要单独路径）
- 实测：`/?token=secret9` 302 → `/` 200 → `/api/settings` 200；`/189hay8ivhj8?clash` 200 yaml、`?sb` 200 json，mihomo/sing-box 校验通过

## 第 12 批：彻底去兼容 + 再拆分

- 删除 sing-box 渲染里「顶层 server/server_port → peers」的 legacy 分支（Clash 形态已由 `from-mihomo` 统一转成 peers）
- 删除 settings 里 `adminPath` 的历史归一逻辑（字段已移除）
- 目录再拆：`src/server/env.ts`（Env 类型）、`src/server/routes/configs.ts`、`src/server/routes/build.ts`
  - `router.ts` 371 → 254 行，仅剩分发、根路径鉴权、订阅入口、mask、限流
- 清理 7 处未使用 import
- 回归：70/70、对拍 20/20、sing-box 1.14 check 通过、mihomo -t 通过

### r12-server 的 2 条 P1 + 关键 P2

- **P1** 管理登录 `?token=` 无限制 → 加 `admin` 限流桶（10 次/分，429 带 `Retry-After`），实测第 10 次起 429
- **P1** `config-index` 跨实例丢更新 → 改为**每条配置一个 `config-meta:<id>`**，列表扫 meta 键，不再有全局读改写窗口；实测 20 并发建号后列表 20 条
- P2 sources 内网地址拒绝（含重定向前校验）、DoH 同时查 A/AAAA 且 NXDOMAIN 视为不可用、`name` 必须为字符串且 ≤60、`validateConfig` 拒绝 `null`、500 统一走 `json()`

### r12-render 的 1 条 P0 + 4 条 P1

- **P0** 节点名恰为 `DIRECT`/`REJECT` 时 mihomo 报重名整份拒绝 → 去重集合预置内置策略名（`DIRECT/REJECT/PASS/GLOBAL/REJECT-DROP/COMPATIBLE`），实测节点变 `DIRECT 2`，`mihomo -t` 通过
- **P1** 组被裁空且模板无 direct 时回退到其它组导致环（`circular outbound dependency`）→ 回退只在 `DIRECT` 里找，找不到就删组并修正 `route.final`
- **P1** legacy `quic://1.1.1.1:853` 迁 typed 未拆端口 → 现在拆 `server` + `server_port`
- **P1** typed `dhcp` 迁 1.11 丢服务器导致 `dns.final` 悬空 → 降级为 `{address:"local"}`；两类迁移后都检查 `dns.final` 是否仍存在
- **P1** 只实现 `{all}`，未知占位符被静默丢弃（组内只剩 DIRECT，流量直连）→ 支持 `{tags}`，未知占位符按「全部节点」处理
- **P2** REALITY 公钥转 base64url（std base64 会让 `mihomo -t` 失败）

### 剩余 P2 清理

- `x-subkit-nodes/skipped` 按**实际写出**统计：`build()` 返回 `written`，mihomo 取 `proxies.length`、sing-box 数非 selector/direct/block 的 outbound；实测 1.11 下 sb=15/skipped=2、mihomo=17/0
- QuanX / Surge / Loon / Surfboard / Quantumult 重名改名改为**按格式定位字段**（`tag=` 结尾 / `name =` 开头），不再误替换 `obfs-host=` 等字段
- YAML 补 `0o` 八进制引号（`0o17` 不再被归一成 15）
- 抓取：5xx 会按重试次数退避重试；8MB 上限改按**字节**（UTF-8）计算
- 新增 `tests/store-remote.test.ts`：`CloudflareKV` 委托与分页、`UpstashKV` SCAN 前缀隔离、非 2xx 抛错
- 指标：测试 73/73、覆盖率 行 87.0% / 分支 65.9% / 函数 91.2%

## 类型门禁真正打开（此前等于没有）

- 发现 `npm run typecheck` 在本地/CI 都跑不起来：没有 `typescript` 与 `@types/node`，`tsconfig` 里 `types: []`
- 已加 `devDependencies: typescript@5.6.3 / @types/node@22.9.0`，`tsconfig.types: ["node"]`，CI 改用 `npm run typecheck`
- 首次真实运行暴露 **95 个类型错误**，全部修完（不是靠 `any` 糊过去）：
  - `ProxyNode.server/server_port` 改为可选（wireguard/shadowtls 无此字段）
  - `Transport` 补 `host`、`httpupgrade.headers`，vless 的 headers 取值加窄化
  - `ss` 端口统一 `toInt`，`naming` 的规则改成 `readonly [RegExp, string]` 元组
  - `mihomo` 的 `dialer` 重映射改用 tag 查找（原实现用 node 作键，类型不符）
  - `dev-server` 重复的 `ADMIN_TOKEN` 键（真实 bug：对象字面量重复属性）
  - `auth`/`subscribe` 的 `Env` 改从 `env.ts` 引入（`router.ts` 已不导出）
- 结果：`tsc --noEmit` **0 error**，测试 73/73、对拍 20/20

### 覆盖率补强（第 13 批）

- 新增 `tests/e2e-branches.test.ts`：伪装四模式（nginx/302/空目标/反代内网→502）、订阅 422/403/404、HEAD/POST 方法、订阅与登录限流、配置 404/坏数据、构建 configId 缺失/内联 YAML/非法 core
- 新增 `tests/render-branches.test.ts`：版本能力表、DNS 双向迁移（quic 端口、fakeip、dhcp 降级）、1.11 裁剪 anytls/shadowtls、空分组回退 DIRECT、未知占位符、wireguard endpoints、mihomo 保留名与重名、客户端不支持计数、命名规则
- 顺带修：`DELETE /api/configs/<不存在>` 之前返回 200，现在 404
- 指标：测试 85/85，覆盖率 行 89.5% / 分支 69.2% / 函数 91.7%，`tsc --noEmit` 0 error

### r13-ui 的 2 条 P1 + 关键 P2

- **P1** 清空主密码会静默轮换 token → 保存前弹确认（「清空会重新生成，旧地址立即失效」），取消则 token 不变；实测确认与不生效
- **P1** 预览不是真实订阅的镜像（恒 singbox/1.15）→ `/api/build` 现在按「已绑定模板 + `defaultVersion`」推断核心与版本；实测绑定 mihomo + 默认 1.13 时预览显示 `mihomo 1.13`、正文为 YAML
- **P2** `.bar` 样式缺失导致开关塌成竖排 → 补回并清理重复 CSS 块
- **P2** 删除确认永远显示「该模板」→ 删除按钮补 `data-name`
- **P2** 预览失败后统计停在「…」→ 改为「预览失败」；设置保存失败显示服务端消息并回填 token
- **P2** toast 无 `aria-live` → 补 `role=status` / `aria-live=polite`

### Workers 配额与限流精确性（第 14 批）

- 抓取源上限 50 条、并发闸门 6（超出直接记为失败源，不再无限并发打爆子请求配额）
- 限流阈值可配置：`RATE_LIMIT_SUB`（默认 60）、`RATE_LIMIT_ADMIN`（默认 10）、`RATE_LIMIT_WINDOW`（默认 60s）
- 订阅绑定的模板被删除时返回 **404**（此前静默回退内置模板，用户以为在用自建模板）
- 500 兜底改用 `json()`（补 `nosniff`/`no-store`）
- 新增 `tests/failure-paths.test.ts`：坏 settings 备份回落、KV 读/写失败 500、meta 损坏降级、限流阈值可配、Worker 入口健康检查、绑定缺失 404
- 指标：测试 92/92，覆盖率 行 89.9% / 分支 70.0% / 函数 92.2%，`tsc` 0 error

### 真实机场形态联调（第 15 批）

用一份模拟真实机场的 14 节点订阅（ss / ss2022 / vmess ws+grpc / vless reality+grpc+httpupgrade / trojan / hysteria2 / tuic / anytls / socks / http）跑通全链路，发现并修复：

- **ss 密码含 `%3D` 等百分号编码未解码** → 内核报 `illegal base64 data`（1.11~1.15 与 mihomo 全废）；现在解析时 `decodeURIComponent`
- **http 代理只支持 base64 写法**，明文 `user:pass@host:port` 直接抛错 → 两种写法都支持，且不再抛
- **http 节点名称未解码**（显示 `%E8%8D%B7%E5%85%B0`）→ 统一 `unquote`
- **ss2022 方法在文本客户端输出**（Surge/Loon/QuanX/Surfboard/Quantumult 都不支持）→ 跳过并计入 skipped
- **QuanX/Quantumult 把 REALITY 伪造成 `over-tls`** → 改为跳过（Surge/Loon 仍保留）
- 新增 `scripts/scenario.ts`（生成 out/scenario/* 供人眼与内核校验）与 `tests/scenario.test.ts`（7 组断言：解码、最终 outbound 引用、名称无重复、计数自洽、ss2022/REALITY 的支持矩阵）
- 实测：sing-box 1.11/1.14/1.15 `check` 通过、`mihomo -t` 通过；测试 97/97

### 真实订阅联调（EMOS / Anubis 防护）

用户提供的 `https://emos.1e.lol/c/?token=…` 实测：
- 浏览器 UA → 返回 7KB 的 **Anubis** bot 挑战页（HTML），从 Cloudflare Workers 出口请求时**所有 UA 都被挑战**
- 住宅 IP + `sing-box/1.11.0` UA 可拿到 sing-box JSON（11 个 hysteria2 节点）

处理：
- 新增 `src/fetch/anubis.ts`：解析 `anubis_challenge`、按 difficulty 求 SHA-256 proof-of-work（难度 2 实测 5ms）、走 `pass-challenge` 换 cookie 并重试原地址
- `subfetch` 在检测到挑战页时自动求解一次，成功则按正常流程返回
- `sanitizeNode()`：真实订阅的节点带 `version/network/udp` 等 Clash 专用字段，sing-box 会 `unknown field` 直接拒整份配置 → 入口统一剔除（实测 1.11/1.14 `check` 由 FAIL 变 OK）
- 客户端 UA 顺序调整：`sing-box/1.11.0`、`clash-verge/v2.0.0` 优先
- 新增 `tests/anubis.test.ts`（挑战解析、求解与失败上限、cookie 归一化）

### 真实订阅实测结论（2026-12-02）

- 你的机场 `emos.1e.lol` 前面是 **Anubis** bot 防护：浏览器 UA 拿 7KB 挑战页；从 Cloudflare Workers 出口请求时，Anubis 给出的 **difficulty=6**（住宅 IP 只有 2）
- 已实现挑战求解（同步 SHA-256，难度 2 约 1ms），但难度 6 平均需要 1600 万次哈希，超出 Worker CPU 配额 → 现在会明确提示「订阅源有 bot 防护，请配置 FETCH_PROXY」
- 用住宅 IP + `sing-box/1.11.0` 抓到的真实内容（11 个 hysteria2 节点）跑通全链路，并修掉两个真实缺陷：
  - 节点带 `version: 2` / `network` / `udp` 字段，**sing-box 全版本 `check` 直接 FAIL**（`unknown field "version"`）→ 入口统一剔除
  - hysteria2 端口、salamander obfs、sni 在 Surge/Loon/Surfboard 输出正确；QuanX/Quantumult 不支持 hysteria2，计 0 并计入 skipped

### 抓取代理可配置（替代只读环境变量）

- 新增 `settings.fetchProxy`（设置页可填，形如 `https://proxy/?url=`），`FETCH_PROXY` 环境变量仍优先
- 遇到 Anubis 挑战且难度过高时立即停止尝试（不再对 5 个 UA 反复请求，避免被目标站限流）
- 实测：本地起一个转发桩 `http://127.0.0.1:9911/?url=`，把假订阅地址交给它，订阅输出里出现桩返回的节点，`x-subkit-nodes: 1`

### 第二条真实订阅（yu-wu）联调

- `https://sub.yu-wu.top/sub?token=…` 从 Workers 出口**可直接抓取**（80 个节点：ss 45 / vless 13 / anytls 11 / hysteria2 9 / trojan 1 / vmess 1）
- 5 个 sing-box 版本 `check` 全过、`mihomo -t` 通过；Surge/Surfboard 各 80、Loon 69、QuanX/Quantumult 各 47
- 新问题：源是 JSON/Clash 时没有原始 URI 列表，`?sub`（base64）输出为空 → 新增 `src/render/to-uri.ts`（节点反向序列化成分享链接），base64 目标在没有 links 时自动生成，实测 80 条且回解析成功率 >90%
- 真实订阅内容作为 `tests/fixtures/real-sub.json`（**已脱敏**：域名/密码/uuid 全部替换）

### 订阅内容短期缓存（解决源站限流导致的间歇 422）

- 远程源抓取结果写入 KV（`subcache:<hash>`），TTL 120s；TTL 内直接命中，不再回源
- 回源失败或内容为空时，若存在 30 分钟内的旧缓存则降级使用
- 实测：连续请求从「第二个就可能 422」变为稳定 200；新增单测验证「第二次不回源」

### 更新间隔可配置

- 新增 `settings.updateInterval`（小时，1–168，默认 6），写入 `profile-update-interval` 响应头；`SUB_UPDATE_INTERVAL` 环境变量仍优先
- 设置页新增「客户端更新间隔（小时）」输入框；实测设为 3 → 响应头 `profile-update-interval: 3`

### 一键轮换订阅密钥

- 新增 `POST /api/token`（`{kind:"main"|"guest"}`），返回新密钥并写回设置；非法 kind → 400
- 设置页「主密码 / 访客密码」旁各加一个「轮换」按钮，带确认
- 实测：轮换后旧链接 404、新链接 200；访客密钥独立轮换
- 测试 105/105

### 流量/到期展示 + 最近请求

- `src/server/status.ts`：解析 `Subscription-Userinfo`（upload/download/total/expire），写入 KV `status:userinfo`
- `GET /api/status` 返回流量、到期、最近 40 条请求与当前源数量
- 面板订阅页新增「流量 / 到期」卡片与「最近请求」日志（格式、节点/跳过、耗时、UA）
- 顺带修：设置里 `traffic.expire` 被 1e9 截断（2026 年的时间戳被截成 2001 年）→ 上限提到 1e10
- 实测：面板显示 `35.0 GB / 100 GB`、到期 `2026/9/21`、日志 `12:25:39 mihomo 1/0 2ms curl/8.7.1`

## UI 重构：节点管理独立成页

- 导航新增「节点」：表格展示名称 / 协议 / 服务器 / 端口 / 传输 / 来源 / 启用开关
- 支持关键字搜索（名称、服务器、类型）、按协议过滤、全部启用/全部禁用
- 单个节点可禁用：`settings.disabledNodes`（按 `type|server|port|tag` 指纹），订阅与预览都会排除被禁用的节点
- 新增 `GET /api/nodes`：返回节点清单（含来源 host、是否禁用、启用数）
- 订阅页的「流量/到期」改为**按源**展示（每个源各自的 Subscription-Userinfo、节点数、更新时间），不再把多个源聚合后对外暴露；`subscription-userinfo` 响应头只反映面板里手动配置的流量
- 最近请求日志改为 KV 持久化（5s 节流，保留 60 条），跨 isolate 也能看到
- 测试 106/106

## IA 调整：节点并入订阅工作台（不再单独成页）

- 移除「节点」导航与独立视图；节点表格作为订阅页的一张卡片（搜索 / 协议过滤 / 单节点开关 / 全部启用禁用）
- 订阅页按「链接 → 各源状态 → 源与预览 → 节点 → 最近请求」的自上而下顺序排列，整页可滚动（此前靠视口高度挤压，卡片会重叠）
- 布局修正：`.view` 改为可滚动，`.panels` 不再抢占剩余高度
- 后续按用户要求改回**独立页面**：导航恢复「节点」，页内含来源过滤、协议过滤、搜索、全部启用/禁用、按协议统计

## IA 再调整：仪表盘 / 源 / 节点 三页分工

- **仪表盘**（原「订阅」）：只读概览 —— 订阅状态、可用节点数、源数与失败源、订阅链接、各源状态、最近请求；不再放任何编辑表单
- **源**：唯一编辑源的地方（粘贴/导入、保存、预览输出）
- **节点**：节点管理（搜索、协议/来源过滤、单节点启用、全部启用/禁用、**手动添加节点**并保存）
- 手动节点存于 `settings.manualNodes`，来源标为 `manual`，与源并行参与渲染

### 源状态回到「源」页：每行一个源 + 状态

- 「源」页改为表格：源 | 流量 | 到期 | 节点 | 更新时间 | 状态（正常/失败/未拉取）| 删除
- 顶部可新增源（输入框 + 添加）、导入文件（逐行追加）、刷新状态；预览仍在本页
- 仪表盘不再显示源状态表，只保留概览统计 + 订阅链接 + 最近请求
- 顺带加 `tests/ui-script.test.ts`：用 `new Function` 校验内联脚本语法（这次修掉 3 处模板转义把 `\n`、`\/` 变成真实字符导致的语法错误）

### 订阅路径改为原项目格式：`/sub?token=…`

- 订阅入口改为 `/sub?token=<密钥>`（可加 `&clash|sb|surge|loon|quanx|surfboard|quantumult|sub` 指定格式，不带则按 UA）
- 移除 `/<token>` 路径形式（用户确认原项目用的是 `/sub?token=`）
- 面板链接列表补齐 8 种客户端（Clash/Mihomo、sing-box、Surge、Loon、Quantumult X、Surfboard、Quantumult、Base64），去掉了「管理员/访客」区分，只保留一个订阅密钥
- 「源」页改为点「添加」弹窗（多行粘贴，一次加多条）；「节点」页文案去掉「手动」并支持输入后 900ms 自动保存
- 测试 109/109、tsc 0 error

### 仪表盘重做 + 侧栏比例

- 删除「最近请求」卡片与相关渲染（`/api/status` 的 logs 字段保留但界面不再展示）
- 新增两张卡：**客户端支持**（sing-box / Mihomo / Surge / Loon / QuanX / Surfboard / Quantumult 各自可导入节点数 + 进度条）、**协议分布**（按协议计数 chips）
- `/api/nodes` 增加 `clients` 统计（服务端用真实渲染器计数，不是估算）
- 侧栏 196px → 232px、字号 13.5 → 14.5、内边距增大、图标 15 → 18、圆角 10px
- 订阅链接标签列宽 62 → 118px，避免「Clash / Mihomo」折行

### 仪表盘微调

- 链接标签 `Clash / Mihomo` → `Clash`
- 链接列表保持**单列**（标签 / 地址 / 复制），行高由固定 38px 改为 11px 内边距，主区留白 18/24、卡片间距 16
- 删除「最近请求」后补上「客户端支持」与「协议分布」两张卡（数据来自 `/api/nodes` 的 `clients`）

## UI 统一重构（第 15 批）

- 设计标尺统一：卡片头 `12px 16px`（高 48）、卡片体 `14px 16px`、表格 `th 10/16 + sticky`、`td 11/16 + 省略号`、按钮高 30、输入框高 30、字号 12/12.5/13/19
- 设置页表单改自适应两列（`minmax(300px,1fr)`），密钥 + 轮换按钮同一行，复选框加 `accent-color` 与统一行高
- 预览/普通卡片不再被 `flex:1` 拉成大片空白（`#output` 200–440、手动节点 120）
- 页码标题 18 → 19，视图间距 14 → 16

### r14-ui 的 1 条 P0 + 3 条 P1

- **P0** 节点页标题栏在 1024/390 塌陷（h1 折行、`全部禁用` 跑到视口外）→ `header.page` 允许换行、`h1` 不折行；实测 390 下按钮 x=12 可见
- **P1** 表格横向滚动吞列、手机上开关不可达 → ≤1000px 隐藏次要列（节点页隐藏传输/来源、源页隐藏到期/更新、模板页隐藏版本/更新），≤620px 再隐藏端口/节点数；实测 390 下开关右边界 365 < 390、表格 362=362 无溢出
- **P1** 行密度：`td` 11/16 → 8/12、字号 12.5，行高约 40
- **P1** 空态：没有节点时仪表盘不再画 7 条 0% 进度条，改为「还没有节点，先去源页添加订阅」；预览/模板空态补引导文案
- 其它：`.card-title` 13 → 13.5（修正层级倒置）、开关 focus 环可见、8 个复制按钮加 `aria-label`、源页时间统一 `zh-CN` 本地格式、移动端导航改为横向可滚动且不折行、移动端隐藏链接 URL 只留标签+复制

### r14-ui 的 P2/P3 清理

- 术语统一：导航「配置」→「模板」，编辑页标题「新建/编辑模板」
- 模板列表补 `card-head`（含数量），修掉 `class="card" class="card fill"` 重复属性（第二个 class 被忽略，卡片丢了结构）
- 复制按钮固定最小宽度 56px，消除「复制 → 已复制」的宽度抖动
- 模板列表时间改为 `zh-CN` 本地格式（原先显示 UTC 且被截断）
- 编辑模板的「内容」输入框给固定高度（360 / 最小 220），不再挤成一行

### r15-sys 的 1 条 P1（重复路由绕过鉴权）

- **根因**：早前多次字符串插入把 `/api/health`、`/api/nodes`、`/api/status`、`/api/configs`、`/api/settings`、`/api/sources` 各复制了 2–4 份，其中副本位于鉴权之前 → 未登录可读 `/api/nodes`（泄露节点 server/port/tag）与 `/api/status`
- **修复**：重建 `/api` 分发顺序为 `health（公开）→ 鉴权 → nodes → status → configs → build → token → settings → sources → 404`，每个端点只剩一份
- 实测：未登录 `/api/nodes`、`/api/status`、`/api/settings` 均 401，`/api/health` 200；带 cookie 全部 200
- 顺带：失败源状态补上 `error` 文案（`fetch failed` / `no nodes parsed`），不再为 null
- 新增回归测试：未登录访问 `/api/nodes`、`/api/status`、`/api/settings` 必须 401（测试 110/110）

### r15-ui 的 3 条 P1 + a11y

- **R15-1** 仪表盘 `#type-chips` 少了 `.chips` 类 → 协议 chips 不换行，1024/390 内部横向溢出 401/434px。补类名后 390 折 3 行、卡宽 800→364
- **R15-2** 表格列裁剪不足：1024 节点表 802/740（开关越界）、390 源表 426/362（删除越界）。改为 ≤1100px 隐藏节点「端口/传输/来源」、源「到期/更新」、模板「版本/更新」；≤760px 再隐藏源「流量/节点」、模板「内核」。实测 1024 表 740=740、开关右 985<1024；390 五页 view 溢出全为 0、删除按钮右 365<390
- **R15-3** 表格高度写死 520 → `min(640px, 62vh)`
- **R15-4/7** 开关放大到 40×24、每个开关加 `aria-label="启用 <节点名>"`、复制按钮加 `aria-label`、长名称/服务器加 `title`、模板删除按钮补 `data-name`、弹窗焦点陷阱 + 关闭还原焦点
- **R15-5** 「刷新状态」之前不发请求 → 现在走 `/api/nodes?refresh=1` 绕过 120s 缓存并提示「已刷新 N 个节点」

### r16-code 的 2 条 P1 + 质量债

- **P1** router 里残留的 `URI_RE` / `WILDCARD_DNS` 死常量与 26 行空白 → 删除；429 块两份 → 抽 `tooMany()`
- **P2** 打开 `noUnusedLocals`：清掉 7 处未使用符号（`wg.ts` 的 `parseQuery`、`clients.ts` 的 `quoteName`/重复 `peer`、`router.ts` 的 `KV`/`build`、`status.ts` 的 `host`、`subscribe.ts` 的 `userinfo`）
- **P2** `await await` ×2 修正；`.grid2` 重复定义合并；`dnsCache` / `hits` 超限改为淘汰最旧而不是整体 `clear()`（防 5001 个 key 打清零）
- **P2** `detect.ts` 两条 Clash 分支统一 `sanitizeNodes`
- 门禁：110/110、tsc 0（含 noUnusedLocals）、parity 20/20

### r16-ui（终审）的 P2/P3 清理

- **R16-1** 8 个「复制」按钮补 `aria-label="复制 <客户端> 订阅链接"`
- **R16-2** 打开弹窗时给 `main` 加 `inert`，关闭移除 —— Tab 不再跑到背景
- **R16-3** 开关 40×24 → 36×21、td 8px，行高从 46.8 回到约 44
- **R16-5** 表格列裁剪断点 1100 → 1130px（修正 1101–1105px 时 2–5px 横滚）
- **R16-6** ≤620px 侧栏内边距/字号收紧（390 下「设置」不再被裁）
- 移动端订阅链接改为「标签 + 复制」（隐藏长 URL，避免与标签重叠）
- 门禁：110/110、tsc 0（含 noUnusedLocals）

### 交互调整（第 17 批）

- 订阅链接支持**整行点击复制**（行有 hover 与标题提示，右侧「复制」按钮仍可单独点）
- 「源」页删除预览卡与「生成」按钮（订阅不需要预览/生成），`/api/build` 接口保留
- 「节点」页确认会显示订阅来源的节点（来源列区分 `manual` 与源 host），并修正手动节点输入框：150px 高、等宽 12px、圆角 10、12px 外边距、可纵向拉伸

### 手动节点「粘贴即解析」

- 新增 `POST /api/parse`：自动识别 URI 列表 / base64 / Clash YAML / sing-box JSON，返回节点数、前 30 条（名称/协议/服务器/端口）、无法识别的行
- 节点页输入框下方实时提示：`识别 N 个节点（format）：名称…；另有 M 行无法识别`，无节点时红框提示首个坏行
- 输入 450ms 后解析、900ms 后自动保存，互不干扰
- 实测：URI 1 个 + 1 坏行 / base64 2 个 / Clash 1 个 / 纯垃圾 0 个

### 模板绑定移到列表行内

- 删除独立的「模板绑定」卡片（两个下拉 + 保存按钮）
- 模板列表新增「使用」列：每行一个开关，打开即绑定该内核的模板（同内核互斥），关闭恢复内置模板；绑定的行显示「使用中」标签
- 移除随之无用的 `configOptions`、`save-bind` 处理与下拉渲染
- 实测：点 mh1 开关 → `mihomoConfigId` 写入、toast「已设为 mihomo 模板」、行内显示「使用中」

### 管理入口改回「自定义路径词」，订阅密钥对齐

- 管理入口由 `/?token=` 改为 `/<ADMIN_PATH>`（当前 `panel`）：打开即渲染面板并写 `subkit_panel=<路径>` cookie；`/api/*` 只认这个 cookie
- 根路径 `/` 恢复 404（不再能直接进主页）；`ADMIN_TOKEN`/登录页/cookie 哈希那套全部删除（`src/server/auth.ts` 已移除）
- 三个入口（worker / dev-server / vercel）都透传 `ADMIN_PATH`，`wrangler.toml [vars] ADMIN_PATH = "panel"`
- 订阅密钥改为与旧项目一致的 32 位十六进制

### 表格对齐统一

- `td.r` / `th.r` 由右对齐改为左对齐，三张表（源 / 节点 / 模板）的表头与内容全部左对齐；操作列与启用开关同样靠左

### 新建/编辑模板改为弹窗

- 删除独立的 `view-config-edit` 视图，改为 `#edit-modal`（宽 760，名称/内核/版本两列，内容区整行、可滚动）
- 打开时 `main` 加 `inert`、焦点进名称框；保存后关闭并刷新列表，取消需确认
- 实测：点「新建」→ 弹窗 → 保存 → 模板出现在列表、仍停留在模板页、`inert` 已移除

### 表格真·左对齐

- 每张表尾部加一个 `width:100%` 的占位列（`sp-col`），让所有真实列按内容宽度从左排起，剩余空白留给占位列 —— 之前列宽被平均拉伸，看起来像右对齐
- `td.r/th.r` 已是左对齐；`th` 加 `white-space:nowrap`，避免「传输」被折成两行
- 实测：表头与单元格同一 x 起点（名称 257 / 协议 358 / 服务器 460 …），右侧空白由占位列吸收

### 列表不再限制高度

- `.table-wrap` 由 `max-height:min(640px,62vh);overflow:auto` 改为 `max-height:none;overflow:visible`，表格随行数自然增长，整页由 `.view` 滚动
- 表头 `position:sticky` 仍生效（实测滚动 800px 后 th 与视口顶部齐平）
- 实测 82 行：容器 3624px、无横向溢出

### 设置页重构

- 由「一张长卡片 + 6 个分隔标题」改为 **5 张独立卡片**：订阅 / 节点输出 / 流量展示 / 抓取 / 伪装
- 每张卡头带一句说明（例如「会以 Subscription-Userinfo 返回给客户端，留空则显示源站数据」）
- 字段按语义重新归位：默认版本、更新间隔并入「订阅」；策略组名并入「节点输出」
- 表单三列自适应（每列 ≥300px），长字段跨列

### 表格对齐最终版

- 去掉上一版加的占位列（那会让列挤在左边、右侧大片空白）
- 恢复表格自适应宽度（`width:100%`，列宽随内容分配），`th` 与 `td` 统一 `padding:8px 12px`、全部 `text-align:left`
- 实测每一列：表头文字与单元格文字左边缘完全一致（名称 269/269、协议 411/411、服务器 555/555、端口 863/863、传输 947/947、来源 1015/1015、启用 1180/1180）

### 修复：弹窗无法关闭

- 根因：编辑模板弹窗被放在 `<main>` 内部，而打开时会 `main.setAttribute('inert')` → 弹窗自己也被 inert，取消/保存/输入全部点不动
- 修复：把 `#edit-modal` 移到 `</main>` 之后（与添加源弹窗同级）；补上「点遮罩关闭」「Esc 关闭」，关闭时移除 `inert` 并还原焦点
- 新增回归测试：两个弹窗的 DOM 位置必须在 `</main>` 之后
- 实测：取消 / Esc / 遮罩 三种方式都能关闭；保存可正常创建模板；关闭后 `main.inert` 已移除

### 链接列表顺序

- 「通用 / Base64」改名为「通用」，并移到第一行；其余顺序不变（Clash、sing-box、Surge、Loon、Quantumult X、Surfboard、Quantumult）

### 自建下拉组件（替换系统 select）

- 新增 `.sel` 组件：`sel-btn`（当前值 + 旋转箭头）+ `sel-pop`（深色浮层、选中项高亮、最大 264px 可滚），原 `<select>` 保留在 DOM 里仅作取值
- 运行时自动增强全部 6 处：伪装模式、默认版本、模板弹窗的内核 / 版本、节点页的协议 / 来源筛选；动态选项（协议/来源）用 `refreshSelects()` 重建
- 交互：点按钮开合、点选项写入 `value` 并派发 `change`（原逻辑全部复用）、点外面 / Esc 关闭
- 实测：伪装模式 4 项可选中并回写 `redirect`；默认版本 5 项；节点协议下拉随数据刷新；模板切 mihomo 后版本字段自动隐藏

### 设置语义澄清

- 「默认版本」从设置页移到**模板页**的「内置模板」卡片（版本是模板属性），切换即时保存
- 「客户端更新间隔」改名「订阅更新间隔（小时）· 写入 profile-update-interval，客户端按此周期自动拉取」
- 「策略组名」标签补例子：`PROXY = select, 节点…`，并注明 sing-box / mihomo 用模板里的组名

### 模板内容实时校验 + mihomo 说明

- 新增 `POST /api/validate`（`src/store/config-validate.ts`）：sing-box 走 JSON、mihomo 走 YAML
  - 错误带行列号（JSON 用 position 反算，YAML 用 `YAMLParseError.linePos`）
  - 误把节点链接贴进模板会提示「请到节点页粘贴」
  - 通过时给可选告警：缺 `outbounds` / 缺 `log` / 缺 `proxies` / `proxy-groups` 非数组
- 模板弹窗内容框下方实时提示（500ms 防抖）：绿色「JSON 正常 / YAML 正常」、红色「第 3 行 第 6 列：…」
- 选 mihomo 时提示「mihomo 不区分版本，内容按 Clash / mihomo YAML 解析」，版本字段自动隐藏
- 实测：坏 JSON → 第 3 行第 6 列；坏 YAML → 第 4 行；合法 YAML → 「YAML 正常」

### 模板内容一键格式化

- 新增 `POST /api/format`：sing-box 用 `JSON.stringify(_, null, 2)`，mihomo 用 `yaml.stringify`（2 空格缩进、不折行）
- 模板弹窗加「格式化」按钮：格式化后立即重新校验并提示「已格式化为 JSON / YAML」
- 内容有语法错误时格式化会拒绝，并复用校验的行列号提示

### 每个客户端各自模板（7 类）

- 模板类型扩展为 `singbox / mihomo / surge / loon / quanx / surfboard / quantumult`（`ConfigKind`）
- 绑定关系改为 `settings.bindings: { kind: configId }`，每类互不影响；旧的 `singboxConfigId / mihomoConfigId` 兼容读取
- 文本客户端模板支持占位符：`{nodes}` 节点行、`{names}` 节点名、`{group}` 分组名、`{rules}` 规则行、`{wg}` wireguard 段
- 未绑定则用内置结构；绑定后整份输出换成模板渲染结果
- 新增 `GET /api/skeleton?kind=` 返回该类型骨架（新建模板时自动填入）
- 校验/格式化：sing-box=JSON、mihomo=YAML、文本=占位符检查（缺 `{nodes}` 会告警）
- 实测：绑定自定义 Surge 模板后输出含自定义规则 `DOMAIN-SUFFIX,example.com,节点选择`，Loon 仍用内置结构

### 下拉浮层自动翻转

- 打开时按按钮位置计算：下方空间 < 浮层高度且上方更宽裕 → 加 `.sel-up` 从下方改为上方弹出（箭头同步翻转）
- 上方也不够时给出 `.sel-down-tight`（留给浮层自身滚动，避免超出视口）
- 实测：设置页底部「伪装模式」向上弹（浮层 609–747，按钮底 783）；模板页顶部「版本」向下弹（186–346）

### 设置标签精简

- 「订阅更新间隔（小时）· 写入 profile-update-interval，客户端按此周期自动拉取」→ **更新间隔（小时）**，解释移到卡片副标题「订阅地址、客户端拉取周期」
- 「策略组名 · 文本客户端的策略组标签…」→ **策略组名（文本客户端）**，例子移到卡片副标题
- 「抓取代理（形如 https://proxy/?url=…）」→ **代理地址**，示例留在输入框 placeholder

## 全面重构（rf-arch + rf-sec 复核后）

### 安全

- **鉴权 fail-closed**：`ADMIN_PATH` 未配置/非法（非 3–32 位字母数字下划线短横线）时，管理页 404、`/api/*` 503；cookie 值改为 `sha256(路径词 + ':subkit-panel')` 前 32 位，原值不可伪造
- **SSRF**：新增 `src/server/ssrf.ts`（IPv6 压缩形式、`::1`、`fc00::/7`、`fe80::/10`、`64:ff9b::`、`2002::`、DNS 解析失败一律拒绝）；订阅源、伪装目标、redirect/proxy 全部过闸；抓取 `redirect: 'manual'`，3xx 直接失败
- **模板注入**：`renderClientTemplate` 改为单次扫描 + 函数替换（节点内容不再被当作替换串，`$'`/`$&` 无效），节点字段先剔除控制字符，输出上限 4MB
- **限流**：`cf-connecting-ip` 默认信任、`X-Real-IP`/`XFF` 仅在 `TRUST_PROXY=1` 时使用；管理接口补上限流

### 架构

- 删除 `/api/build`、`/api/token`（无 UI 入口）、`DEFAULT_SINGBOX`/`DEFAULT_MIHOMO` 兜底、`settings.defaultVersion`、请求日志持久化、`ADMIN_TOKEN` 全链路
- 模板绑定收敛为单一真相 `settings.bindings`（去掉 `singboxConfigId`/`mihomoConfigId` 双轨），删除模板会同步解绑
- 新增 `src/shared/clients.ts`：客户端类型/名称/链接参数/输出目标的唯一来源，UI 注入使用，服务端标签共用
- `settings.version` 仅内部 CAS 用，API 响应经 `publicSettings()` 剥离
- `status:src:` 键改 sha256 前 16 hex（原 32 位哈希会撞键）；坏 settings 只备份一份
- `src/server/ui.ts`（1299 行）拆为 `ui/index.ts`(234) + `ui/script.ts`(806) + `ui/styles.ts`(252)
- README 按现状重写

门禁：111/111 测试、tsc 0、parity 20/20；本地冒烟 9 个链接全 200，sing-box / mihomo 真内核校验通过

### 第 1 轮复核修复（r17-code 的 4 条 P1 + 边界）

- **P1** 自托管默认关闭 SSRF 网关 → `dev-server` 不再把 `ALLOW_PRIVATE_SOURCES` 默认设为 1
- **P1** 文本客户端 `headers.Host` / `alpn` / `obfs-host` 未过清洗 → 全部套 `n()`；实测 `host=evil%0A[Rule]%0AFINAL,DIRECT` 输出被压成一行，不再生成新规则行
- **P1** 面板 cookie 无盐可被仓库读者推算 → 新增 `PANEL_SALT`（secret），cookie = sha256(salt:path:subkit-panel)[:32]
- **P1** 仪表盘客户端矩阵硬编码第二份名称表 → 改用注入的 `CLIENTS`
- **P2** `DELETE /api/configs` 服务端同步解绑（不再留「模板不存在」404）；`buildInputFor` 只接受已绑定模板（删掉 `DEFAULT_*` 死兜底）；4MB 上限改按 UTF-8 字节并返回 413；`docker-compose.yml` 去掉 `ADMIN_TOKEN`、改必填 `ADMIN_PATH`
- 模板列表改为**单表按类型分组**：类型名作分组行（大写小字），列宽统一（名称/版本/更新/使用/操作），sing-box 有版本列

### 第 1 轮 UI 复核修复（r17-ui）

- **P1** `validateTimer` 未声明导致模板实时校验整体失效 → 补 `let validateTimer = null`（实测坏 JSON 会出行内报错）
- **P1** 模板删除点不动（`label` 未定义）→ 分组改写时已补 `const label = b.dataset.name`，实测删除成功并自动解绑
- **P1** 通用（base64）订阅在源有原始链接时漏掉手动节点 → 改为 `links ∪ 手动节点 URI` 去重合并，实测手动节点出现在输出里
- **P3** 下拉两侧都放不下时右溢 → 加 `.sel-narrow` 夹取宽度

### 第 2 轮功能复核修复（r18-code）

- **P1** shadow-tls 参数全丢导致 mihomo 校验失败 → ss 解析补 `plugin=shadow-tls;host=…;password=…;version=…` 与 `?shadow-tls=<base64 json>` 两种写法，输出 `plugin-opts`；实测 mihomo `-t` 通过
- **P1** base64 订阅在源给原始链接时绕过禁用 → 按 `disabledNodes` 逐条解析过滤链接（实测禁用后该行消失）
- **P1** 标准 `https://user:pass@host:port#tag` 丢认证且 tag 随机 → 新走 http 解析后补 TLS，userinfo 做 percent-decode，无 tag 时用 `host:port` 兜底
- **P2** sing-box `x-subkit-nodes` 漏算 endpoints 里的 wireguard → 按「outbounds 有 server 的条目 + endpoints 数量」统计

### 第 2 轮 UI 复核修复（r18-ui，均为 P2/P3）

- 模板表头 sticky 失效 → `#config-list.fill{overflow:visible}`（实测滚动 120px 表头不动）
- Esc / 点遮罩关弹窗现在统一走「有改动先确认」，与取消按钮一致（实测 confirm 后按取消停留、确认后关闭）
- 「更新」列固定 190px、名称列 44%，不再随长名称漂移
- 卡片头统一 48px（节点页由 55 收敛）；分组行取消 hover 高亮

### 第 3 轮 P1：shadow-tls 完整修复

- **解析**：两种写法统一成「主节点 + 伴生 shadowtls 节点（detour）」：
  - `?shadow-tls=<base64>`（去前导/尾部 `=` 填充再解）
  - `?plugin=shadow-tls%3Bhost%3D…`（先整段 percent-decode 再按 `;` 拆键值）
- **sing-box**：主 ss 节点保留 server/port，`detour` 指向伴生 `shadowtls` outbound —— 1.11/1.14 内核 `check` 均通过
- **mihomo**：折叠回 `plugin: shadow-tls` + `plugin-opts{host,password,version}`，`mihomo -t` 通过
- `/api/nodes` 隐藏 `shadowtls` 伴生节点（用户只看到真实节点）；`x-subkit-nodes` 统计同样排除伴生节点
- 回归测试：解析两形态 + sing-box detour + mihomo plugin-opts（测试 114）

### 第 4 轮补充修复

- mihomo 分组解析：`foldShadowTls` 产生的新对象导致按 identity 查名失败（`{all}` 退化成 `DIRECT`）→ 改为 identity 优先 + tag 兜底（保留重名去重测试语义）
- SSRF DNS 校验增加 5 分钟缓存与开关 `SSRF_DNS_CHECK`（默认开；本地/测试可关，字面量私网仍拦），修掉测试里 DoH 抖动导致的 302→200 假失败
- `/api/nodes` 过滤 shadowtls 伴生节点、`x-subkit-nodes` 不计伴生节点

### 第 4 轮收尾（r20 的 P2/P3）

- sing-box 选择器不再包含 shadowtls 伴生出站（只能被 detour 引用）
- `&sub` 导出的 ss 链接回填 `?shadow-tls=<b64>`（host/password/version 取自伴生节点），重新导入不会退化成普通 ss

### 收敛后收尾（r21 的 P2）

- SSRF：IP 字面量不再走 DoH（`1.1.1.1` 这类公网 IP 之前会被空 Answer 误判），私网字面量仍拦
- `SSRF_DNS_CHECK` 在 worker / api / dev-server 三个入口都透传

## 清理（去补丁、去冗余文案）

- 卡片/页面里所有说明性 meta 文案删除（订阅、节点命名、流量展示、抓取、伪装、模板列表、节点等），只留标题与计数
- 空态文案精简为「没有源 / 没有节点 / 没有模板」；节点输入框 placeholder 收到一行；去掉整行复制的 title 提示
- 删除 `docs/screenshots/`（11MB）与全部历史 review 报告，`docs/` 只留 SUMMARY
- 生产不再内置任何默认模板：`DEFAULT_SINGBOX` / `DEFAULT_MIHOMO` 移除，`buildInputFor` 只接受已绑定模板；测试改用 `tests/fixtures/templates.ts`
- 删除未使用 helper（`setOut`、`boundName`）、`maskPage` 冗余参数
- 修两处「补丁式」行为：模板 `filter` 写成对象不再 500（非数组直接忽略）；文本客户端对 shadow-tls 节点跳过而不是退化成普通 ss
