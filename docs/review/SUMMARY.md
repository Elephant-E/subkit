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
