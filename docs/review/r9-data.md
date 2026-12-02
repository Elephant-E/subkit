# r9 · 数据一致性 / 规模专项审查

只读审查 `src/**`，未改业务代码、未动 git、未安装依赖。手段：进程内 `handleRequest`（可计数 KV 桩）+ 本地 dev server `:8891`（FileKV）+ 真内核校验（mihomo Meta v1.19.34、sing-box 1.14.6 / 1.11.15）。
源码快照 sha1（2026-12-02 09:41，全程未变）：`router.ts 0e479e90`、`configs.ts 9fb0d2b3`、`settings.ts bd929056`、`kv.ts db4c815d`、`file-kv.ts 8bdf2041`、`upstash.ts 4300e77d`、`singbox.ts 6eef4043`、`mihomo.ts d75b6d21`、`version.ts 402411a2`、`pipeline.ts 0ac6fd59`。
复现脚本：`.r9/*.mjs`。

### P2 配置列表已索引化：120 条 = 1 次 KV 读 / 27KB / 不含正文；回退路径 N+1，坏 id 语义分裂
命令：`node .r9/cfgs.mjs`（120 条、正文 4.4KB，CountingKV 计数）
```
seeded=120 contentBytes=4484
list status=200 bytes=26923 gets=1 listCalls=0 getBytes=18971      ← 走 config-index，单次 get
items=120 hasContentField=false sampleKeys=core,createdAt,id,name,size,updatedAt,version
one  status=200 bytes=4816 gets=1 hasContent=true                  ← 正文只在单条查询里
GET 不存在 id      -> 404 {"ok":false,"message":"不存在"}
GET /api/configs/  -> 200 {"ok":true,"items":[…26923B…]}            ← 空 id 退化成列表
GET %2e%2e%2fsettings -> 404 | %00 -> 404 | 4096 字符 -> 404 | a/b -> 404
PUT missing -> 404 {"配置不存在"} | DELETE missing -> 200 {"ok":true}
```
索引缺失回退（`.r9/idx.mjs`）：25 条配置 → `gets=26 list=1 getBytes≈18.2KB`，并顺手重建索引。
200 条规模：列表 `44123B`、index 值 `31043B`；一次新建 = 1 次读 + 2 次写（config + 整个 index）。
问题：`size` 取 `content.length`（字符非字节）；无分页（1000 条约 220KB）；`/api/configs/` 空 id 当列表；DELETE 不存在返回 200。
建议：`size` 用 `Buffer.byteLength`；列表加 `?limit/offset`；空 id 404；DELETE 不存在 404；index 超过阈值（如 256KB）改分片。

### P1 订阅规模：501 与 800 节点输出逐字节相同，`x-subkit-truncated` 恒为 "0"，截断量没有进入 `skipped`
命令：`node .r9/scale.mjs` 与边界脚本
```
n=499 -> bytes=140097 rendered=499 hdr={"n":"499","s":"0"}
n=501 -> bytes=140377 rendered=500 hdr={"n":"500","s":"0","t":"0"}
n=800 -> bytes=140377 rendered=500 hdr={"n":"500","s":"0","t":"0"}   ← 300 条静默丢失，头里看不到
800 base64 -> 200 bytes=299680 解码 800 行 hdr={"n":"500","s":"0","t":"0"}   ← 头说 500，正文 800
800 surge  -> 200 bytes=42116 bodyNodes=500 hdr 同上
kernel n=500 singbox=OK mihomo=OK | n=800 singbox=OK mihomo=OK        ← 真内核：截断后仍合法
```
原因：`router.ts:96-97` 先 `slice(0, MAX_NODES)`，`router.ts:350` 再算 `named.length - MAX_NODES`，恒为 0；`links` 完全不受 `MAX_NODES` 约束。
所以"输出合法性"没问题（500/800 都能被 mihomo 与 sing-box 1.14.6 加载），问题是**不可观测**：订阅者少 300 个节点，头却报告零截断。
建议：在 slice 前算 `unique.length - MAX_NODES` 写入 `x-subkit-truncated`，并把差值计入 `x-subkit-skipped`；base64 也套上限；或支持 `?limit=`。

### P1 去重键 `type|server|port` 会误合同机不同凭据/传输，且 base64 目标完全不去重
命令：`node .r9/dedupe.mjs`
```
输入 6 条：HK-A/HK-B 仅 uuid 不同；WS-1/WS-2 同 cdn.example.com:443 仅 path+uuid 不同；VLESS/TROJAN 同机同端口
singbox nodes=4 tags=["HK-A","WS-1","VLESS-SAME","TROJAN-SAME"]
mihomo  proxies=4 names 同上
base64  lines=6 hdr={"n":"4","s":"0"}          ← 同一请求，头 4 节点、正文 6 条链接
重复同一链接 ×3 -> base64 lines=3 singboxNodes=1
大小写不同主机 -> 2（未合并）
kernel singbox=OK mihomo=OK
```
`router.ts:36-48` 只比 `type|server|server_port`，`router.ts:66/91` 的 `links` 走原样拼接。机场常见的"同一 CDN 入口 443 + 不同 ws path/uuid"会被并成 1 条，用户凭空少节点且只剩第一条凭据；去重发生在 `applyNaming` 之前，丢的是整条凭据而不是重名。
建议：键改为完整凭据指纹（`type|server|port|uuid/password|network|path|sni`），或直接按原始 URI 去重；让 `links` 复用同一去重结果，保证头/正文一致。

### P2 空数据边界：零节点 422，零可用节点仍 200，绑错 core 静默回退默认模板
命令：`node .r9/edge.mjs`
```
[无节点]        sub=422 "no nodes" | raw=200 bytes=0 ""
[无法解析的源]  sub=422 | raw=200 b64("hello world\nnot a link")   ← /raw 把非 URI 行当节点
[无配置]        200 nodes=1；默认模板内核 singbox=OK mihomo=OK
[绑错 core]     mihomo 配置塞进 singbox 槽 -> 200，输出 ["PROXY","AUTO","DIRECT"]（默认模板），无任何提示
[仅 anytls@1.11] 200 hdr={"n":"1","s":"0"}，实际 outbounds=0（anytls 需 ≥1.12 被过滤）
[仅 wireguard]  200 endpoints=1 / outbounds=selector,urltest,direct，hdr n=1；mihomo proxies=1 wireguard；内核均 OK
[仅 IPv6]       servers=["2001:db8::2","2001:db8::1"]（ss 方括号已剥）；内核均 OK
```
只有"解析不到任何节点"是 422；"解析到了但一个都渲染不出来"仍 200，客户端会导入一份没有节点的配置。绑错 core 时 `pickConfigByCore` 返回 null，静默用内置模板，管理员以为自己的模板生效了。
建议：零可用节点返回 422 或至少 `x-subkit-nodes: 0`；绑错 core 返回明确 4xx/5xx；`/raw` 与 base64 只输出 URI_RE 命中的行（远端路径已过滤，内联没过滤）。

### P1 KV 一致性：正常前缀/删除四实现一致；Upstash 把前缀当 glob、Cloudflare 20 页后静默截断、FileKV 把外来 .json 解成键
命令：`node .r9/kvmatrix.mjs`（MemoryKV / FileKV / Cloudflare 桩 / 本地 Redis 桩，12 个键含 `a?c`、`a*`、`a[b`）
```
MemoryKV     list('a?')=["a?c"]  list('a*')=["a*b"]  list('a[')=["a[b"]  del missing=ok
FileKV       同上；同 key 20 并发 put -> 可解析=true 残留 tmp=0（r8 的固定 .tmp 名已修）
CloudflareKV 同上；25k 键、分页 1000 -> 返回 20000（缺 5000）        ← kv.ts:61 硬编码 20 页
UpstashKV    list('a?')=["a*b","a/b","a:b","a?c","a[b","ab","abc"]  list('a*')=8 条  ← KEYS 当 glob
坏 config JSON   -> getConfig=null；list 显示 "(损坏)"（仅索引缺失时的回退扫描可见）
坏 settings JSON -> 默认值 + settings:corrupt:<ts> 备份；随后 PUT 把 token 写成 ""
FileKV 外来文件  -> list('')=["��m�x,","���"]                        ← 任意 .json 都被当键解码
```
`config:`/`settings` 这两个真实前缀不含 Redis 元字符，所以当前不会误配；但 `list('')` 与将来任何带 `*?[]` 的前缀都会炸。Cloudflare 的 20 页上限对应 2 万键，超出后列表静默少条目且不再重建。
建议：Upstash 改 `SCAN 0 MATCH <prefix>*` + 客户端 `startsWith` 二次过滤，或给所有键加统一 namespace；Cloudflare 循环以 `list_complete` 为终止条件；FileKV 文件名用 `<sha1>.json` 或解码后做 base64url 往返校验；`getConfig` 遇坏 JSON 应记日志而不是静默 null。

### P0 并发写配置：20 个并发 POST 全部 200，列表只剩 1 条，19 条配置从管理页消失
命令：`node .r9/conc.mjs`（dev server + FileKV）与 `node .r9/idx.mjs`（MemoryKV，排除文件系统干扰）
```
PUT /api/sources ×20     -> {"200":20} 最终=["vmess://src19"]（整数组覆盖，last-write-wins，无 500）
PUT /api/settings ×20    -> {"200":20} version=20 groupName=G19 traffic.total=18（无丢字段、无 500）
PUT /api/configs/:id ×20 -> {"200":20} name=u19 createdAt 保留（同 id 有 withLock）
POST /api/configs ×20    -> {"200":20} 列表 1->2 丢失索引=19 其中按 id 仍可读=19/19
MemoryKV 复现            -> 列表=1 丢失=19 按id可读=19；index=155B，实际 config 键=20
并发 PUT 5 个不同 id     -> 列表 6 条，其中 4 条仍是旧 name（索引丢更新）
并发 DELETE ×10          -> 列表残留幽灵=9，真实存在=0（删了但还在列表里）
```
根因：`configs.ts:102-107 writeIndex()` 是"读整个 index → 改 → 写回"，而 `saveConfig` 只对**已存在 id** 加锁（`configs.ts:52`），新建/删除完全无锁；索引又是唯一全局键，20 个请求各自基于同一份旧索引写回，最后写入者获胜。
后果：数据其实没坏（20 个 `config:*` 键都在，按 id 仍 200），坏的是索引——管理页看不到、也无法删除，属于"静默丢配置"。FileKV 与 MemoryKV 都能稳定复现，与存储实现无关。
建议：索引读改写放进同一把全局锁（`withLock('config-index')`）；或彻底去掉索引，改用 `kv.list(PREFIX)` + 分页（Cloudflare/Upstash 都支持）；若保留索引，加版本号/CAS 或定期对账（list 与 index 求差集重建）。

### P1 版本三源不一致：`config.version` 压过 `defaultVersion`，客户端 UA 的版本被忽略，响应无版本标识
命令：`node .r9/version.mjs`（模板 = 内置 `DEFAULT_SINGBOX`，真跑 sing-box 1.14.6 与 1.11.15）
```
dv=1.15 UA=1.14 无绑定          -> dns=typed  1.14=OK   1.11=FAIL(unknown field "type")
dv=1.11 UA=1.14 无绑定          -> dns=legacy 1.14=FAIL(legacy DNS removed) 1.11=OK   ← 1.14 客户端直接起不来
cfg.version=1.11 dv=1.15 UA=1.14 -> dns=legacy 1.14=FAIL 1.11=OK    ← 配置版本覆盖了 defaultVersion
cfg.version=1.15 dv=1.11 UA=1.11 -> dns=typed  1.11=FAIL 1.14=OK
anytls: dv=1.11 -> hdrNodes=3 实际 outbounds=2（被过滤）；dv=1.15 -> 3/3
mihomo: dv=1.11 与 1.15 输出逐字节相同（876B），proxies=3 —— version 被 buildMihomo 忽略
所有响应均无 x-singbox-version / x-subkit-version 头
```
`router.ts:223 version: config?.version || version || '1.15'`：优先级是"配置 > 全局默认 > 1.15"，而 `targetFromUA` 只用 UA 选内核、从不解析版本号，因此"管理员设 1.15、客户端是 1.11/1.14"这类组合会拿到对方加载不了的配置，且没有任何提示。
建议：版本优先级改为"客户端 UA/`?ver=` > defaultVersion"，`config.version` 只作为模板能力标注；响应加 `x-subkit-singbox-version`；对 1.12+ 客户端拒绝/自动迁移 legacy DNS；mihomo 侧显式声明 version 不适用；`x-subkit-nodes` 用实际渲染数而非输入数。

**整体评价**：单机、低并发、100 条配置以内，数据面基本自洽——列表不吐正文、订阅输出能被 mihomo 与 sing-box 真内核加载、零节点/仅 v6/仅 wireguard 等极端输入都有合理输出。真正危险的是"静默"：`config-index` 在并发新建/删除下丢条目（P0）、800 节点被砍到 500 却报告零截断、去重按 `type|server|port` 误合同机不同凭据、版本三源各说各话，四种问题都表现为"200 + 看起来正常"的错误结果。建议按索引一致性 → 截断可观测 → 去重键 → 版本协商的顺序修，并给上述每条补一条并发/边界的回归测试。
