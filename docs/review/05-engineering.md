# 工程化 / 测试 / 文档 / 构建 审查

范围：`package.json`、`tsconfig.json`、`wrangler.toml`、`Dockerfile`、`docker-compose.yml`、`.github/workflows/deploy.yml`、`tests/*.ts`（26 个用例）、`scripts/parity.ts`、`scripts/ref_parse.py`、`README.md`、git 历史。
基线：`HEAD = 9b5d931`，工作区另有未提交修改（`src/server/router.ts`、`src/fetch/detect.ts`、`src/fetch/subfetch.ts`；`git status` 亦显示 `?? tsconfig.json`、`?? docs/review/`）。报告以**审查时刻的工作区**为准（覆盖率数字即该时刻快照）；因并行修改，行号会漂移，正文同时给函数名/片段名以便定位。
本机工具：node v26.8.2、wrangler 4.100.0。未改 `src`、未提交、未 `npm install`。

用到的命令：

```bash
npm test                                             # 26/26 通过
node --test --experimental-test-coverage tests/*.test.ts
node --test --test-randomize --test-random-seed=42 tests/server.test.ts
node --test --test-name-pattern='surge / quanx / loon 输出' tests/server.test.ts
npm run parity                                       # 一致 20/20
wrangler deploy --dry-run --outdir /tmp/dcX          # 329.53 KiB / gzip 76.89 KiB
```

---

## 1. 测试覆盖盲区

全量覆盖率（`--experimental-test-coverage`）：**行 76.39% / 分支 60.38% / 函数 78.82%**。逐文件缺口如下（只列薄弱项）：

| 文件 | 行 | 分支 | 函数 | 未覆盖要点 |
|---|---|---|---|---|
| `src/transform/from-mihomo.ts` | 5.84% | 100% | **0%** | 整文件（Clash → IR） |
| `src/fetch/detect.ts` | 25.44% | 100% | **0%** | 格式探测全链路 |
| `src/fetch/subfetch.ts` | 70.40% | 47.37% | 80% | 重试 / 换 UA / 失败返回 |
| `src/parsers/https.ts` | 14.71% | 100% | **0%** | 整个 parse |
| `src/parsers/vmess.ts` | 46.00% | 25.93% | 100% | 9-59、104-115、131-147 |
| `src/store/kv.ts` | 57.52% | 77.78% | **25%** | CloudflareKV / FileKV 全部 |
| `src/render/clients.ts` | 61.31% | 52.63% | 100% | loon/quanx/quantumult 大半分支 |
| `src/parsers/ss.ts` | 64.29% | 44.12% | 100% | 74-110、114-127（插件/UOT） |
| `src/server/router.ts` | 79.12% | 71.83% | 86.21% | 错误分支、`/raw`、`viaConverter` |
| `src/store/upstash.ts` | 未加载 | — | — | 0 覆盖（只在 `api/index.ts` 用） |
| `src/worker.ts` / `dev-server.ts` / `api/index.ts` | 未加载 | — | — | 入口装配 0 覆盖 |

### P1 Clash 订阅导入（`transform/from-mihomo.ts`）几乎零覆盖

- 位置：`src/transform/from-mihomo.ts`（154 行全文件）、`src/fetch/detect.ts`
- 现象：`from-mihomo.ts` 行覆盖 5.84%、函数覆盖 0%；`detect.ts` 25.44%、函数覆盖 0%。这两个文件是"粘贴 Clash YAML / JSON / base64 订阅"的唯一入口，属主功能路径，却只被间接 import（`router → subfetch → detect`），没有任何用例直接驱动。
- 证据：覆盖报告 `from-mihomo.ts | 5.84 | 100.00 | 0.00 | 5-23 25-42 45-144 147-154`、`detect.ts | 25.44 | 100.00 | 0.00 | 26-32 34-54 56-89 92-114`；`grep -rn "from-mihomo\|detect" tests/` 无命中（只有 `render.test.ts`/`server.test.ts`）。
- 建议修复：新增 `tests/detect.test.ts`：覆盖 uri-list、base64（含双层嵌套）、clash-yaml（`proxies`）、singbox-json（`outbounds`）、HTML、unknown 六类输入；`from-mihomo` 再按协议表驱动（ss+obfs/v2ray-plugin、vmess ws+tls、vless reality、trojan、hysteria2 obfs、tuic、wireguard、未知 type 返回 `null`）。

### P1 抓取层只测到"函数被 import"，重试/UA 回退/失败分支全裸

- 位置：`src/fetch/subfetch.ts:54-108`
- 现象：行 70.40%，未覆盖 50-51、80-88、95-116、120-123 —— 即"非 200 分支""解析失败后换下一个 UA""体积上限""最终失败返回"全部没有用例；`collectNodes` 的远程分支（`router.ts` 76-83）也未覆盖。多源并发、失败明细、`Subscription-Userinfo` 透传都建立在这层上。
- 证据：覆盖报告 `subfetch.ts | 70.40 | 47.37 | 80.00 | 50-51 80-88 95-116 120-123`；`server.test.ts` 全部用例的 sources 都是本地 `ss://` 链接，从未出现 `http(s)` 源。
- 建议修复：给 `fetchSubscription` 注入 `fetchImpl`（或使用 `node --experimental-test-module-mocks`，本机 `node --help` 已列出该 flag），断言：200+可用格式、200+HTML（应继续换 UA）、404、`AbortError` 超时、第二次 UA 命中、`subscription-userinfo` 透传。

### P2 文本客户端渲染器分支大面积未测（loon / quanx / quantumult 一半以上）

- 位置：`src/render/clients.ts`（行 61.31% / 分支 52.63%）
- 现象：未覆盖 `96-100、123-134、136-173、190-253、277-291`；现有用例只断言 3 条 Surge 行 + wg 段 + reality 字段。Loon 的 wireguard 缺口（见 6.2）正是这一层没有表驱动用例的直接后果。
- 证据：覆盖报告 clients.ts 未覆盖行清单；`render.test.ts:51-83` 只有 2 个 Surge 用例，`server.test.ts:203-250` 只断言 `[Proxy]`/`[server_local]` 之类标记存在。
- 建议修复：表驱动（节点类型 × 5 种格式）断言支持矩阵，并同时断言 `supportedCount()` 与 `x-subkit-skipped`，让"README 协议表 == 代码能力"由测试保证。

### P2 存储层三个实现基本没测（CloudflareKV/FileKV 0%，UpstashKV 未加载）

- 位置：`src/store/kv.ts:35-113`、`src/store/upstash.ts`（39 行）
- 现象：`kv.ts` 行 57.52%、函数 25%，只有 `MemoryKV` 被隐式覆盖；`UpstashKV` 连覆盖报告都没进——它只被 `api/index.ts` 引用，而 `api/` 既不在 `tests/` 也不在 `tsconfig` 的 include 里。
- 证据：覆盖报告 `kv.ts | 57.52 | 77.78 | 25.00 | 39-40 43-44 ... 101-112`；报告无 upstash 行；`tsconfig.json` `include: ["src/**/*.ts"]`。
- 建议修复：CloudflareKV 用 `{get,put,delete,list}` 桩测前缀查询与排序；FileKV 用临时目录测 key 转义（`:`→`_`）与 list 前缀过滤；UpstashKV 用假 `fetch` 测 `GET/SET/DEL/KEYS` 与 `result` 解包。

### P2 路由错误分支集中未覆盖，其中数条已确认是真 bug

- 位置：`src/server/router.ts`（405、inline content、0 节点 400、build 抛错、preset GET/PUT、notify、`viaConverter`、`/raw`、proxy 伪装）
- 现象：行 79.12%、分支 71.83%；未覆盖 122/235（405）、143-154（inline content 生成）、158-159（0 节点 400）、166-167（build 抛错）、187-213（preset GET-by-id / PUT）、334-342（notify）、412-453（`viaConverter` 整函数）、564-570（`/raw`）、591-600（proxy 伪装）。
- 证据：覆盖报告 router.ts 未覆盖行清单；`/raw` 与 `subapi` 两条路径本机可跑（见 6.9、3.4），却无用例。
- 建议修复：每个 handler 至少"正常 + 一个错误分支"；优先补 `/raw`（涉及鉴权）、`viaConverter`（失败必须回退内置渲染）、`notify`（配 mock fetch 断言 URL/body）。

### P3 三个入口文件 0 覆盖

- 位置：`src/worker.ts`（15 行）、`src/dev-server.ts`（38 行）、`api/index.ts`（34 行）
- 现象：都不在任何用例的 import 图中。`worker.ts` 的 env→Env 装配、`api/index.ts` 的 Vercel 适配（读体、header 透传、`res.end`）无人验证；后者还用了 `req: any, res: any`。
- 证据：覆盖报告中没有这三个文件；`grep -rn "worker\|api/index" tests/` 无命中。
- 建议修复：把装配抽成 `envFrom(rawEnv)` 纯函数并单测；Vercel 适配用假 req/res 走一次 200 与 401。

优先级（投入产出）：`from-mihomo + detect` → `subfetch` 失败路径 → `/raw` / `viaConverter`（安全与回退）→ `clients` 支持矩阵 → 存储实现 → 入口装配。

---

## 2. 测试是否共享状态

### P1 `tests/server.test.ts` 16 个用例共享模块级 MemoryKV 与 settings，顺序敏感（打乱即红）

- 位置：`tests/server.test.ts:7-8`（`const kv = new MemoryKV(); const env = { KV: kv };`），全文件复用
- 现象：单文件内共享同一 KV 和同一份 `settings`，用例按声明顺序串行执行时全绿；一旦顺序变化或只跑单个用例就失败。**"26/26 通过"目前依赖声明顺序，不能作为回归护栏。**
- 证据：
  - `node --test --test-name-pattern='surge / quanx / loon 输出' tests/server.test.ts` → `tests 1 / pass 0 / fail 1`（该用例依赖前面"访客 token"用例把 `enabled` 打开并留下 token）。
  - `node --test --test-randomize --test-random-seed=42 tests/server.test.ts` → `tests 16 / pass 13 / fail 3`（'默认没有任何配置'、'surge / quanx / loon 输出'、'Surfboard / Quantumult 与客户端 UA 识别'）；seed=1 挂 2 个，seed=7 挂 1 个。
  - 顺序执行：`npm test` → `tests 26 / pass 26`。
- 建议修复：每个用例内部建 KV（`test.beforeEach` 里重建，或工厂 `makeEnv()`），"需要已开启订阅"的用例自己 `PUT /api/settings`，不要吃前一个用例的副作用。

### P1 三个用例把"空 KV / 默认 settings"当隐含前置

- 位置：`tests/server.test.ts:56`（'默认没有任何配置'）、`:203`（'surge / quanx / loon 输出'）、`:348`（'未知路径 404'）
- 现象：第一个要求自己是全文件第一个写 KV 的用例；'未知路径 404' 依赖前一个 'nginx 伪装' 用例把 `mask.mode` 复位成 `off`；中间任何用例失败或新增用例都会让失败点漂移。
- 证据：seed=42 时 '默认没有任何配置' 稳定失败（前面的 CRUD 用例已写入 `config:` 键）；'未知路径 404' 断言 `404`，若 nginx 用例中途失败则变为 200。
- 建议修复：显式构造断言前提（新 env + 显式写入 settings），或把互斥的状态类用例拆到独立测试文件（`node --test` 默认按文件隔离进程）。

### P2 生产代码自身也有跨请求共享状态（同进程内互相污染）

- 位置：`src/fetch/subfetch.ts:28-33`（`const uaCache = new Map(); let fetchProxy`）
- 现象：`fetchProxy` 与 `uaCache` 是模块级全局；`router.ts` 每个请求都 `setFetchProxy(env.FETCH_PROXY)` 重写全局；`uaCache` 按 host 保留、无 TTL，只有一个"超过 500 就整体 `clear()`"的粗暴上限（新加的，见工作区未提交改动）——一旦溢出，全部站点缓存同时失效。Workers 单 isolate 复用、dev-server 长驻进程都会受影响（内存增长 + 配置互相覆盖）。
- 证据：代码位置；覆盖报告 50-51 未覆盖，无用例验证该状态机；`setFetchProxy` 只被 router 调用（单点写入，多点读取）。
- 建议修复：改为每请求上下文（`createFetcher({ proxy })`）或随 Env 传递；`uaCache` 加容量上限 + 短 TTL。

---

## 3. 类型安全

### P1 项目实际上没有类型检查：tsconfig 未入库、无 typecheck 脚本、CI 不跑 tsc

- 位置：`tsconfig.json`（**未被 git 跟踪**）、`package.json` scripts、`.github/workflows/deploy.yml:19-21`
- 现象：仓库里没有任何环节执行 tsc；`tsconfig.json` 只 `include: ["src/**/*.ts"]`，`api/`、`tests/`、`scripts/` 不在检查范围；`strict: true` 形同摆设（没人跑）。
- 证据：`git status --porcelain` → `?? tsconfig.json`；`package.json` 只有 `dev/test/parity/deploy` 四个脚本；`deploy.yml` 只有 `npm ci` + `npm test`；`npm ls --depth=0` → `@types/node@26.6.11 extraneous`、`undici-types@8.9.0 extraneous`（不在 package.json/lock，`npm ci` 会删），且 `node_modules/.bin` 只有 `yaml`（无 `tsc`）——即类型检查所需的工具根本没有声明。
- 建议修复：提交 tsconfig；加 `"typecheck": "tsc -p tsconfig.json"`；`include` 扩到 `src/**/*.ts tests/**/*.ts api/**/*.ts scripts/**/*.ts`；devDependencies 显式声明 `typescript`、`@types/node`（+ `@cloudflare/workers-types`）；CI 增 typecheck 步骤。

### P1 `ProxyNode` 的索引签名让字段拼写错误静默通过，已存在真实 bug

- 位置：`src/parsers/types.ts:37-46`（`[key: string]: unknown`）、`src/render/clients.ts:97`（`if (node.alpn) parts.push(...)`）
- 现象：任何字段名都能访问、类型为 `unknown`，错拼不报错。TUIC 的 alpn 实际落在 `node.tls.alpn`，`clients.ts` 读的是顶层 `node.alpn`（永远 undefined），因此 **Surge 输出的 TUIC 行永远没有 `alpn=`**，而 mihomo 输出有。
- 证据：解析 `tuic://uuid-1:pw@1.2.3.4:443?alpn=h3&sni=a.com#TUIC` 后：
  - IR：`{"type":"tuic",...,"tls":{"enabled":true,"alpn":["h3"],"server_name":"a.com"}}`
  - surge：`TUIC = tuic, 1.2.3.4, 443, token=pw, sni=a.com`（无 alpn）
  - mihomo：`{...,"alpn":["h3"],"sni":"a.com",...}`
- 建议修复：改为 `node.tls?.alpn`（一行修 bug）；再逐步收紧 `ProxyNode`——通用字段显式声明，`[key: string]: unknown` 只留给协议扩展位，出口处集中转换，避免"拼错也能编译"。

### P1 `as never` 把模板校验整体关掉，错误推迟到运行时

- 位置：`src/pipeline.ts:48`（`toYaml(config as never)`）、`src/server/router.ts:267-268`（`parseYaml(tpl) as never` / `(DEFAULT_MIHOMO as never)`）
- 现象：`as never` 是最强断言（可赋给任何类型、且不接受任何赋值），等于把 `unknown` 直接塞进 `buildSingbox` / `buildMihomo` 的入参，模板结构无人校验。
- 证据：`grep -rn "as never\|as any" src tests api scripts` 共 8 处，其中 `src` 内 3 处即上述；测试夹具另有 3 处 `as never[]`（`render.test.ts:57/71/79`）让夹具字段错误也静默通过。
- 建议修复：`parseYaml` 结果先过 `isMihomoTemplate()`（`proxies`/`proxy-groups` 是否数组）再进渲染；`toYaml` 入参类型与 `MihomoTemplate` 对齐后去掉断言；测试夹具改用 `satisfies ProxyNode`。

### P1 YAML 模板保存时不校验，订阅时抛异常 → 500

- 位置：`src/server/router.ts:104-121`（`if (!check.ok && body.core !== 'mihomo')`）、`src/store/configs.ts:16-25`（`validateConfig` 只做 `JSON.parse`）、`serveSubscription` 内的 `build()` 调用（无 try/catch）
- 现象：mihomo 配置直接跳过校验即可保存；坏 YAML 在订阅请求里 `parseYaml` 抛 `YAMLParseError`，`serveSubscription` 未捕获 → Workers 返回 500（dev-server 被外层 catch 成 500 文本）。
- 证据：本机复现——
  - `POST /api/configs {core:'mihomo', content:': : not yaml ['}` → `status=200 ok=true`
  - 该配置绑定为 `mihomoConfigId` 后 `GET /sub?token=…&clash` → 抛 `YAMLParseError: Nested mappings are not allowed in compact mappings at line 1, column 3`
- 建议修复：mihomo 分支用 `parseYaml` 校验并返回 400；`serveSubscription` 外层包 try/catch，返回 500 + 简短 JSON（不含堆栈）；同时打日志/发 TG。

### P2 请求体解析无保护：非法 JSON → 未捕获 `SyntaxError`

- 位置：`src/server/router.ts` 中 `await request.json()` 的六处（configs 105、build 126、presets 197/215、settings 525、sources 533）
- 现象：非法/空 body 直接抛出，落到路由外层即 500，而语义应为 400；UI 侧无从得知是请求格式问题。
- 证据：`POST /api/configs` body=`{oops` → `THREW SyntaxError: Expected property name or '}' in JSON at position 1`；`PUT /api/settings` body=`nope` → 同样抛。
- 建议修复：抽 `readJson(request): {ok, value}`，失败统一 `json({ok:false,message:'invalid json'},400)`。

### P2 `worker.ts` 的 env 类型是空壳，掩盖了真实依赖

- 位置：`src/worker.ts:5`（`SUBKIT_KV: never`）、`src/server/router.ts:15`（`ASSETS?: unknown`）、`router.ts:15`（`TG_TOKEN/TG_ID` 有声明但入口未装配）
- 现象：`SUBKIT_KV: never` 让 KV 绑定类型无从校对（`CloudflareKV` 构造器要求结构等价类型，任何不匹配只能断言）；`ASSETS` 从未使用；`TG_TOKEN/TG_ID` 在 `Env` 里有、在装配对象里没有（见 6.6）——类型本可以把这类漏配直接报出来。
- 证据：`grep -rn "ASSETS" src` 只有声明；`worker.ts` 装配对象只有 6 个字段，`Env` 有 9 个。
- 建议修复：引 `@cloudflare/workers-types` 用 `KVNamespace`；装配对象改成 `satisfies Env`（缺字段编译期报错）；删 `ASSETS`。

---

## 4. CI

### P1 只有 test + deploy，缺类型检查与 lint

- 位置：`.github/workflows/deploy.yml:19-27`
- 现象：步骤只有 `npm ci` → `npm test` → `wrangler deploy`；仓库无 eslint / biome / prettier / editorconfig 任一配置，也没有 typecheck 脚本（见 3.1）。
- 证据：workflow 全文 27 行；`ls -a | grep -iE "eslint|prettier|biome|editorconfig"` → `(none)`。
- 建议修复：加 `npm run typecheck`；加最小 lint（biome 或至少 `tsc --noEmit` 兜底）；两步都在 deploy 之前。

### P1 部署前没有产物体检（体积/绑定/兼容日期）

- 位置：`deploy.yml:23-27`
- 现象：直接 `wrangler deploy`，没有 `--dry-run` 门禁、不记录体积基线、不校验 KV 绑定，也没有部署后冒烟。本次实测体积健康（见 5.1），但没有回归护栏——一次误引入大依赖就会无声上线。
- 证据：本机 `wrangler deploy --dry-run --outdir /tmp/dcX` → `Total Upload: 329.53 KiB / gzip: 76.89 KiB`；`wrangler.toml` 里 KV `id` 硬编码、无 asses/observability 段。
- 建议修复：部署前跑 `wrangler deploy --dry-run --outdir dist` 并断言 gzip < 阈值（如 1 MiB）；把体积与绑定列表写进 `$GITHUB_STEP_SUMMARY`。

### P2 action 未按 commit SHA 固定，wrangler 版本浮动

- 位置：`deploy.yml:12`（`actions/checkout@v4`）、`:14`（`actions/setup-node@v4`）、`:23`（`cloudflare/wrangler-action@v3`）
- 现象：全部是可移动 tag；`wrangler-action` 未指定 `wranglerVersion`，默认装 latest（本机是 4.100.0，wrangler 自己提示可升 4.169.1）→ 同一份代码在不同时间可能由不同 wrangler 打包。
- 证据：三行 `uses:` 无 SHA；`with:` 段只有 apiToken / accountId / command。
- 建议修复：tag 固定到 SHA（配 dependabot）；显式 `wranglerVersion: 4.100.0`，与本地、README 保持一致。

### P2 缺最小权限、并发控制、部署后校验

- 位置：`deploy.yml` 全局
- 现象：无 `permissions: contents: read`，无 `concurrency`（连推 main 会并发部署互相覆盖），无 environment 审批/保护分支，无部署后 `curl /api/health` 冒烟，无回滚说明。
- 证据：workflow 只有 `on/jobs/steps` 三段。
- 建议修复：加 `permissions` + `concurrency: {group: deploy, cancel-in-progress: true}` + 部署后 health 检查；文档补一句 `wrangler rollback`。

### P3 运行时版本三处不一致

- 位置：`deploy.yml:16`（node 24）、`Dockerfile:1`（`node:22-alpine`）、`package.json` `engines.node: ">=22"`
- 现象：CI 24、镜像 22、engines 允许 22.0；而"直接 `node src/dev-server.ts` 跑 TS"依赖 Node 的类型剥离能力（22.6 引入需 flag，22.18 起默认开启），22.0–22.17 会直接失败。镜像用浮动 tag，能否跑取决于构建当天拉到哪个 patch。
- 证据：`package.json` engines 段；`Dockerfile` 首行；`deploy.yml:16`。
- 建议修复：engines 收到 `>=22.18`（或 `>=24`）并三处统一；Docker 固定到具体 patch（如 `node:22.18-alpine`）。

---

## 5. 包体积

### P3 体积健康，`yaml` 占大头（约 62%），但不构成风险

- 位置：构建产物（`wrangler deploy --dry-run`）
- 现象：总 `329.53 KiB / gzip 76.89 KiB`；其中 `yaml` 单独就 `205.45 KiB / gzip 45.12 KiB`，应用本体约 `124 KiB / gzip 32 KiB`。Workers 免费额度是"压缩后 MiB 级"，余量极大，**不需要为体积做任何取舍**。
- 证据：同一份 `wrangler.toml` 配置下，一个只 `import { parse } from "yaml"` 的空 worker（/tmp 独立工程，软链同一 `node_modules`）dry-run 得 `205.45 KiB / gzip 45.12 KiB`；subkit 全量 `329.53 KiB / gzip 76.89 KiB`。产物 `worker.js` 337208 字节，含 `YAMLParseError` 字样，无 `node:` 导入。
- 建议修复：不必优化。若将来要减，按收益从低到高：① 两处 `parseYaml` 合并成一个入口（`router.ts:90/267` 与 `detect.ts:57` 各 import 一次，同库只会打一次，收益≈0）；② 订阅导入只支持 JSON + Clash 子集，换 `js-yaml`（约 40 KiB）；③ 把 509 行内联 UI（`src/server/ui.ts`，26.7 KB）挪成 `[assets]` 静态资源，worker 只留 API。

### P3 `nodejs_compat` 的必要性值得复核

- 位置：`wrangler.toml:4`
- 现象：worker 产物里没有 `node:fs` / `node:path` / `node:crypto` / `fs/promises` 引用（`dev-server` 的 `node:http`、`FileKV` 的 `node:fs/promises` 不会进 worker bundle），只有 yaml 内部的 `Buffer` 分支可能用到。
- 证据：对 `/tmp/dcX/worker.js` 做字符串探测：`node:fs false / node:path false / node:crypto false / fs/promises false`，`Buffer true`。
- 建议修复：保留也可以（兼容面更稳），但请在 `wrangler.toml` 注释写清原因；若要删，先补一个带 `!binary` YAML 标签的用例验证 Buffer 路径。

---

## 6. README 与实现不一致（逐条核对）

### P1 「npm test # 15 个用例」→ 实际 26

- 位置：`README.md:85`
- 现象：文档写 15 个用例，实际 26 个（parsers 4 + render 6 + server 16）。
- 证据：`npm test` 输出 `ℹ tests 26 / pass 26`。
- 建议修复：改为"26 个用例"，并补一句覆盖率入口 `node --test --experimental-test-coverage tests/*.test.ts`（当前 76.39% 行）。

### P1 Loon 声称支持 wireguard，实际渲染不出

- 位置：`README.md:36`（Loon 行："…socks5、wireguard"）
- 现象：`loonProxy` 无 `wireguard` 分支，返回 `null` → 该节点被计入 `x-subkit-skipped`；若整份订阅只有 wg 节点，`/sub?loon` 直接 422 `unsupported nodes for loon`。
- 证据：`supportedCount('loon',[wg]) === 0`、`toLoon([wg]) === ""`，同节点 `supportedCount('surge',[wg]) === 1`；`server.test.ts:221-223` 的 Loon 用例只覆盖 Shadowsocks。
- 建议修复：按"文档服从实现"删掉 Loon 的 wireguard（Loon 对 wg 支持有限），并补一个 `supportedCount` 表驱动用例防止再次漂移。

### P1 「设置 ADMIN_TOKEN 后 /api/* 都要密码」→ `/api/health` 不需要

- 位置：`README.md:5-6`；`src/server/router.ts:510`（health 分支在 512 的 API 鉴权之前）
- 现象：`/api/health` 在鉴权前返回，带 ADMIN_TOKEN 也公开。
- 证据：`handleRequest(new Request('http://localhost/api/health'), {KV, ADMIN_TOKEN:'x'})` → `status 200`。
- 建议修复：README 注明 health 免鉴权（探活需要），或把 health 挪到鉴权之后并在文档里说明。

### P1 `ACCESS_TOKEN` 是死配置

- 位置：`README.md:131`（"设置 `ACCESS_TOKEN` 后，订阅地址必须带 `?token=`"）；`src/worker.ts:9`、`src/dev-server.ts:24`、`src/server/router.ts:15`
- 现象：`ACCESS_TOKEN` 只是从环境读出塞进 `Env`，router 全程未读；真正生效的是 `settings.token` / `settings.guestToken`（UI 里的"主密码/访客密码"）。照着 README 配 env 的人会以为已经受保护。
- 证据：`grep -rn "ACCESS_TOKEN" src api` 只有 `Env` 声明 + 两处赋值；`server.test.ts:43-54、175-201` 的鉴权用例全部走 `settings.token`。
- 建议修复：二选一——删掉 `ACCESS_TOKEN`（README 同步删），或实现为"`settings.token` 为空时的兜底密码"并在 `/sub`、`/raw`、`/admin` 统一生效。

### P1 Telegram 通知在三种部署形态下都不会触发

- 位置：`README.md:53`；`src/server/router.ts:332-343`（`notify`）vs `src/worker.ts:5-14`、`src/dev-server.ts:21-28`、`api/index.ts`
- 现象：`notify` 读 `env.TG_TOKEN/TG_ID`，但三个入口都没透传这两个字段 → 第一行就 `return`，README 承诺的"订阅获取/失败通知"永远静默，且没有任何报错。
- 证据：`grep -rn "TG_TOKEN" src api` 只命中 `router.ts:15/333/335`；`worker.ts` / `dev-server.ts` 的 env 装配对象均无该字段。
- 建议修复：三个入口补透传并在 README 补 `wrangler secret put TG_TOKEN`；给 `notify` 加"缺配置不发 / 有配置发且 body 正确"的用例。

### P1 「去重按 server:port」→ 代码已改成 `type|server|port`

- 位置：`README.md:130`；`src/server/router.ts:27-37`（当前键 `` `${n.type}|${n.server}|${n.server_port}` ``，属未提交修改）
- 现象：文档与代码口径不一致；对"同机器同端口不同协议"两种口径结果完全不同（新口径会保留两个节点，旧口径会误删）。
- 证据：`git diff src/server/router.ts` 中该行被改；`server.test.ts:269-284` 的'同名 server:port 去重'用两条同协议（ss）节点，无法区分两种口径。
- 建议修复：README 改成"按 `type + server + port` 去重"，并补一条"同 server:port 的 ss 与 trojan 都保留"的用例锁住新语义。

### P2 API 表缺 `/api/presets` 与 `/raw`

- 位置：`README.md:111-127`
- 现象：实际路由还有 `/api/presets`（GET/POST/PUT/DELETE）与 `/raw`（subconverter 数据源），API 表只列到 `/s/:code`；`/api/health` 也没标"免鉴权"。
- 证据：`router.ts` 路由分支逐条 vs README 表格逐行。
- 建议修复：补齐两行（presets 四方法、`/raw` 的 token 口径）；若按 7.1 删掉 presets，则一并删除文档行。

### P2 「模板决定 DNS 写法」与版本表 DNS 列没有实现

- 位置：`README.md:62`（"sing-box（1.11 ~ 1.15，模板决定 DNS 写法）"）、`README.md:135-139`（DNS 写法列）；`src/render/version.ts:3-15`（`capability.dnsFormat`、`tunAddressField`）
- 现象：`capability()` 只被用于 `wireguardEndpoint`；`dnsFormat`、`tunAddressField`、`SINGBOX_VERSIONS` 全项目零消费者，1.11 的 legacy DNS 重写逻辑不存在，README 与实际能力不符。
- 证据：`grep -rn "dnsFormat\|tunAddressField\|SINGBOX_VERSIONS" src tests api` 只命中 `version.ts` 定义处；`singbox.ts:112` 只读 `cap.wireguardEndpoint`。
- 建议修复：要么实现 1.11 DNS 重写（可仿 `wireguardEndpoint` 的版本分支 + 补用例），要么 README 删掉 DNS 列并删掉死字段（见 7.2）。

### P2 parity 的参考仓库路径硬编码在作者 home

- 位置：`README.md:86`（`~/Code/sing-box-subscribe`）；`scripts/ref_parse.py:2`（`sys.path.insert(0, '/Users/xiangchengjie/Code/sing-box-subscribe')`）
- 现象：文档说"需原仓库在 `~/...`"，脚本里是绝对路径，换机器/CI 直接 import 失败；本机可跑（`一致 20/20`，伴随一条 urllib3 `NotOpenSSLWarning`）。
- 证据：`npm run parity` → `一致 20/20`；`ref_parse.py` 第 2 行硬编码。
- 建议修复：改成 `os.environ.get('REF_REPO', os.path.expanduser('~/Code/sing-box-subscribe'))`；README 注明这是本地可选校验、不进 CI。

### P2 环境变量没有清单，实际生效的比文档多

- 位置：`README.md` 全文 vs `src/worker.ts`、`src/dev-server.ts`、`wrangler.toml`、`Dockerfile`
- 现象：文档提了 `ADMIN_TOKEN`、`ACCESS_TOKEN`、`SUBAPI`、`TG_TOKEN/TG_ID`、`UPSTASH_*`、`SUB_NAME`，但没提 `FETCH_PROXY`（只在 `wrangler.toml` 注释里）、`SUB_UPDATE_INTERVAL`（响应头默认 12）、`PORT` / `DATA_DIR`（`Dockerfile` ENV）。
- 证据：`grep -n "FETCH_PROXY\|SUB_UPDATE_INTERVAL\|PORT\|DATA_DIR" README.md` 无命中；代码均有读取。
- 建议修复：加一张"环境变量"表：变量名 / 作用 / 默认值 / 生效形态（Workers secret、Docker env、Vercel env）。

### P2 `/raw` 不受"订阅开关"约束，README 未提示

- 位置：`README.md:52`、`README.md:111-127`；`src/server/router.ts` 的 `/raw` 分支（~564 起）
- 现象：`enabled=false` 时 `/sub` 403，但 `/raw` 仍 200 返回 base64 链接；且 `settings.token` 为空时 `/raw` 连 token 都不需要。README 把它描述成"订阅转换数据源"，读者不会意识到它是个旁路。
- 证据：本机复现——sources 只放 1 条 ss、`PUT /api/settings {enabled:false}` 后 → `/sub?token=` 403，`/raw?token=` 200（返回 base64），`/raw`（无 token）也 200。
- 建议修复：`/raw` 复用 `/sub` 的 gate（至少要求 `enabled` 且 token 匹配），README 写明其鉴权口径。

### P3 三处小口径偏差

- 位置：`README.md:61`（协议清单）、`README.md:4` 与 `README.md:51`、`README.md:129`（Content-Disposition）
- 现象：① 协议清单没提 shadow-tls（ss 带 `shadow-tls` 参数会额外产出一个 `shadowtls` 节点）；② "根路径直接 404"与"未知路径伪装"并存——mask 模式下 `/` 仍硬编码 404（`router.ts:499`，在 mask 分支之前），伪装不覆盖根路径，README 未说明；③ "文件名取 `SUB_NAME`"现在实现为 `` `${SUB_NAME ?? 'subkit'}.${ext}` ``，措辞可对齐。
- 证据：`parsers.test.ts:28-34`（同一 ss 链接返回 2 个节点）；`router.ts` 顶部 `if (path === '/' || path === '/index.html') return 404` 在 mask 逻辑之前；`serveSubscription` 的 `content-disposition` 实测 `subkit.yaml`。
- 建议修复：三处各改一行措辞。

---

## 7. 死代码 / 未使用导出 / 重复实现

### P1 presets + 短链 + altConfigId 是一整套没人用的 API

- 位置：`src/store/presets.ts`（53 行）、`src/server/router.ts:184-236`（`handlePresets`）、`/sub/:id` 与 `/s/:code` 路由、`src/server/ui.ts`（全文无相关调用）
- 现象：UI 只调用 `/api/configs`、`/api/settings`、`/api/sources`、`/api/build`；presets 的 CRUD、短链映射、`altConfigId`（"备用配置"历史包袱）只被测试使用。`altConfigId` 现在也不参与渲染（`buildByPreset` 只用 `preset.configId`）；删除预设有副作用——`short:` 映射不清理，短链变 404 但残留。
- 证据：`grep -n "api/\|/s/\|/sub" src/server/ui.ts` 无 presets / 短链调用；`router.ts` 中 `altConfigId` 只写入不读取；本机复现：`POST /api/presets` 得 `short=wdpb68`，`DELETE /api/presets/<id>` 后 `GET /s/wdpb68` → 404（`short:` 键仍在 KV）。
- 建议修复：要么接进 UI（"我的订阅"列表 + 复制短链），要么整块删除（`presets.ts` + 3 个路由 + 3 个用例 + README API 行）。当前形态下删除更划算：只增加维护面。

### P2 版本能力表有一半字段是死的

- 位置：`src/render/version.ts:3-17`
- 现象：`dnsFormat`、`tunAddressField`、`SINGBOX_VERSIONS` 无消费者（见 6.8）。同时 `router.ts:111` 又硬编码了一份 `['1.11',…,'1.15']` 白名单——正是 `SINGBOX_VERSIONS` 该出现的地方。
- 证据：导出扫描（按"仅定义文件内出现"筛选）把 `SINGBOX_VERSIONS` 列为唯一零引用导出；`dnsFormat`/`tunAddressField` 同样只在定义文件出现。
- 建议修复：删字段，或实现 DNS/tun 版本分支；`router.ts` 的白名单改用 `SINGBOX_VERSIONS`。

### P2 未使用的导出与工具函数

- 位置：`src/parsers/uri.ts:31`（`mergePathIntoNetloc`）、`src/parsers/util.ts:34`（`tryB64Decode`）、`src/server/router.ts:15`（`Env.ASSETS`）
- 现象：三者全仓无调用点（`tryB64Decode` 与 `detect.ts` 内部的 `tryBase64` 功能重叠，是两套 base64 解码实现）。
- 证据：`grep -rn "mergePathIntoNetloc\|tryB64Decode" src tests scripts` 只命中定义行；导出扫描同上。
- 建议修复：删除，或加 `// TODO` 说明保留理由；base64 解码只留一处。

### P2 四份"tag 去重"实现、两套默认模板

- 位置：`src/server/router.ts:27`（`dedupeNodes`）、`src/render/singbox.ts:37`（`dedupeTags`）+ `singbox.ts:63-75`（内联 while）、`src/render/mihomo.ts:206-219`（内联 while）、`src/render/naming.ts:50-62`（`used` Map）
- 现象：五处在解决"同名节点/组名冲突"，规则各不相同（`naming` 用 `tag 2`，`mihomo` 用 `name 2`，`singbox` 从 `reserved` 起算），改一处极易漏。默认模板也有两份且内容不同：`defaults.ts:34` 的 `DEFAULT_MIHOMO`（rules 只有 `MATCH,PROXY`、PROXY 组 proxies 为 `['AUTO']`）vs `mihomo.ts:188` 的 `DEFAULT_MIHOMO_TEMPLATE`（三条 GEOIP 规则、proxies 为 `['{all}']`）。同一份订阅用哪份默认模板，取决于走 `/api/build` 内联还是 `serveSubscription` 兜底。
- 证据：上述行号；`render.test.ts:45` 只测 `DEFAULT_MIHOMO_TEMPLATE`，`DEFAULT_MIHOMO` 无断言。
- 建议修复：抽 `ensureUniqueTags(nodes, reserved, sep)` 统一；默认模板只留一份（router 改为 import `DEFAULT_MIHOMO_TEMPLATE`），顺带消掉 `router.ts:268` 的 `as never`。

### P3 `targetFromQuery` 里同一批别名写了两遍

- 位置：`src/server/router.ts:275-299`（`map` 与 `flags` 两个数组）
- 现象：`clash/singbox/sb/sub/surge/...` 在 `map`（服务 `?target=`）与 `flags`（服务 `?clash`）中各写一遍，新增别名必须改两处，README 的别名清单是第三处。
- 证据：两处列表逐项对照；`?stash`、`?v2rayn` 等在两边重复出现。
- 建议修复：一张 `Record<alias, Target>` 同时驱动 `?target=x` 与 `?x`。

---

## 8. 依赖最小化

### P2 devDependencies 完全为空，工具链靠"机器上碰巧有"

- 位置：`package.json`
- 现象：`typescript`、`@types/node`、`wrangler` 一个都没声明；`node_modules` 里的 `@types/node@26.6.11` 与 `undici-types@8.9.0` 是 extraneous，而 CI 与 Dockerfile 都跑 `npm ci`（会清掉它们）。谁想补类型检查，第一步就被环境卡住。
- 证据：`npm ls --depth=0` → `@types/node@26.6.11 extraneous`、`undici-types@8.9.0 extraneous`、`yaml@2.9.1`；`package-lock.json` 只锁了 `yaml`；`node_modules/.bin` 只有 `yaml`。
- 建议修复：devDependencies 加 `typescript`、`@types/node`、`wrangler`（固定版本）并提交 lock。

### P2 `npm run deploy` 依赖全局 wrangler，README 却写 `npx`

- 位置：`package.json:12`（`"deploy": "wrangler deploy"`）、`README.md:100`
- 现象：本机能跑是因为 PATH 里有 `~/.local/bin/wrangler`（4.100.0）；干净环境 `npm run deploy` 直接 command not found。README 的 `npx wrangler …` 会临时拉 latest，与 CI（action 默认 latest）不保证同版本。
- 证据：`node_modules/.bin` 无 `wrangler`；`package.json` 无 devDependencies。
- 建议修复：把 wrangler 放进 devDependencies，脚本走本地 bin，README 统一写 `npm run deploy`。

### P3 若干"隐式运行时依赖"没有声明

- 位置：`src/store/kv.ts`（`KVNamespaceLike` 手写形状）、`tsconfig.json` 的 `lib: ["ES2022","DOM","DOM.Iterable"]`（用 DOM 顶替 Workers 的 `fetch`/`btoa`/`structuredClone`）、`src/dev-server.ts`（`node:http`）、`FileKV`（`node:fs/promises`）
- 现象：平台 API 只靠"运行时存在"，类型上靠 DOM lib 凑；没有 `@cloudflare/workers-types`，Workers 专有 API（`KVNamespace`、`ExecutionContext`）都没有类型，`worker.ts` 的 env 只能写成 `never`。
- 证据：`kv.ts:28-33` 手写 `KVNamespaceLike`；`worker.ts:5` `SUBKIT_KV: never`；tsconfig lib 含 DOM。
- 建议修复：加 `@cloudflare/workers-types`，为 worker 单独一份 `tsconfig.worker.json`（不含 DOM lib），让 env 类型真正生效。

### P3 `yaml` 是唯一运行时依赖，选型合理

- 位置：`package.json:17`
- 现象：只有 `yaml ^2.9.1`，三处使用（`router.ts:90/267`、`detect.ts:57`）；体积代价见 5.1。
- 证据：`package.json` dependencies 段；`grep -rn "from 'yaml'" src` 两处 import。
- 建议修复：保持；若要更省见 5.1 的取舍。

---

## 按投入产出排序的改进清单

1. `tests/server.test.ts` 用例级隔离（`makeEnv()` + 每例新建 KV/settings），消掉顺序依赖 —— 成本低，直接让"全绿"变可信（当前随机序必挂 1–3 个）。
2. 提交 `tsconfig.json`、加 `typecheck` 脚本与 CI 步骤，`include` 补 `tests/ api/ scripts/`，devDependencies 声明 `typescript`/`@types/node`/`wrangler` —— 一次配置长期收益，并解锁下面所有类型类修复。
3. 修 `clients.ts:97` 的 `node.alpn` → `node.tls?.alpn`（TUIC alpn 丢失的真 bug），再用表驱动用例把 README 支持矩阵钉死（顺带发现 Loon/wireguard 缺口）。
4. 补 `from-mihomo` + `detect` 用例（现 5.84% / 25.44% 覆盖）——Clash 订阅导入是主路径，现在等于没测。
5. 输入校验统一：`readJson()` + mihomo 走 `parseYaml` 校验 + `serveSubscription` 包 try/catch，把当前的 500 变 400/502。
6. 入口补透传 `TG_TOKEN`/`TG_ID`，处理 `ACCESS_TOKEN`（删或实现），`/raw` 复用 `/sub` 的 gate —— 三处都是"配置了却不生效/生效了却绕过"的静默问题。
7. CI 加 `wrangler deploy --dry-run` 体积门禁 + action SHA 固定 + `wranglerVersion` 固定 + 部署后 health 冒烟。
8. 删 presets/short 整块（或接进 UI）+ 清死字段（`dnsFormat`/`tunAddressField`/`SINGBOX_VERSIONS`/`mergePathIntoNetloc`/`tryB64Decode`）+ 合并 4 份 tag 去重与 2 份默认模板；README 按 6.x 逐条同步。
