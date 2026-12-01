# 负责人自查（并行小组之外的补充）

范围：UX、线上行为、响应头、性能基线。小组分别覆盖解析层、渲染层、服务/安全、抓取层、工程化。

## 已修复

### P1 订阅响应无缓存控制，可能被中间缓存
- 位置：src/server/router.ts serveSubscription
- 现象：响应只有 content-type / content-disposition，没有 cache-control
- 修复：加 `cache-control: no-store` 与 `x-content-type-options: nosniff`

### P2 管理页缺安全头
- 位置：src/server/router.ts `/admin`
- 现象：无 X-Frame-Options / Referrer-Policy，可被 iframe 嵌套
- 修复：加 `x-frame-options: DENY`、`referrer-policy: no-referrer`、`x-content-type-options: nosniff`、`cache-control: no-store`

### P2 下载文件名重复前缀
- 位置：src/server/router.ts NAMES 常量
- 现象：`content-disposition` 生成 `subkit-subkit.json`
- 修复：改为 `${SUB_NAME}.${ext}`

### P1 去重键过粗会误删节点
- 位置：src/server/router.ts dedupeNodes
- 现象：仅按 `server:port` 去重，同机器上 ss 与 trojan 共用 443 时会被合并掉一个
- 修复：键改为 `type|server|port`

### P2 订阅抓取串行，多源时延叠加
- 位置：src/server/router.ts collectNodes
- 现象：for-await 依次拉取，N 个订阅 = 时延求和
- 修复：改为 Promise.all 并发（本地 3 次请求 0.025–0.035s 基线）

### P2 base64 输出在非 uri-list 订阅源下为空
- 位置：src/server/router.ts collectNodes
- 现象：订阅返回 base64/明文时没有把链接收集进 links
- 修复：`fmt` 为 `uri-list`/`base64` 时按行提取 `xxx://` 链接

## 观察（待决策，未改）

### P2 base64 输出对 Clash/YAML 源仍为空
远程订阅若只给 Clash YAML，IR 无法回写成分享链接，`?sub` 会返回空串。
彻底解决需要「IR → URI 导出器」（ss/vmess/trojan/vless/hysteria2/tuic 各写一遍）。

### P3 缺少速率限制
`/sub` 与 `/raw` 无频控，被刷时会持续触发上游订阅拉取。

### P3 无订阅结果缓存
每次请求都重新拉上游；可在 KV 里做 30–60s 短缓存（需权衡实时性）。

## 性能基线（本机，20 条语料 / 9 个去重节点）
- `/sub?sb` 三次：0.035s / 0.025s / 0.027s
- 纯解析 + 渲染，无网络时为毫秒级；真实耗时主要在拉订阅
