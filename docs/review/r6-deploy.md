# R6 部署产物与运行时限制审查

范围：`Dockerfile`、`docker-compose.yml`、`wrangler.toml`、`api/index.ts`、`src/worker.ts`、`src/dev-server.ts`、`.github/workflows/deploy.yml`、`package.json`。
只读审查，未改任何产物文件。

## 验证基线（实跑）

| 项 | 命令 | 结果 |
|---|---|---|
| Workers 打包 | `wrangler deploy --dry-run --outdir /tmp/r6-dist` | **349.76 KiB / gzip 82.23 KiB**，绑定仅 `SUBKIT_KV`，无警告 |
| 去掉 `nodejs_compat` | 同上，临时 config 无 flag | 仍可构建，但告警 `node:fs/promises` 未解析（来自 `src/store/kv.ts`） |
| CPU 预算实测 | `parseText` + `build` 合成节点 | 100 节点 parse 2.7ms；**500 节点 9.4ms**；2000 节点 23.7ms（渲染另计 0.6–3.3ms） |
| Vercel handler 模拟 | `import handler` + mock req/res | `/api/health` 无 token→401；GET 带 body→**TypeError 未捕获**；数组型 header 可用 |
| 单元测试 | `node --test tests/server.test.ts` | 17/17 通过（基线未回归） |
| `docker build` | — | **本机无 docker CLI，未能执行**，Dockerfile 结论均为静态推断 |

---

## P0

### P0-1 Workers 的 CPU / subrequest 预算和实现量级不匹配，免费计划下大订阅必然失败（1102 超出资源）

- 证据（实测）：`parseText` 100 节点 2.7ms、**500 节点 9.4ms**、2000 节点 23.7ms（本机 V8，仅解析，未含 detect/base64/YAML stringify/btoa）。
- 免费计划 CPU 上限 **10ms/次调用**：一个 500 节点的订阅光解析就吃掉全部预算，2000 节点直接超 2 倍以上。
- subrequest 上限 **50/次**（免费）：`src/fetch/subfetch.ts:5-9` 有 4 个 `CLIENT_UA` + 1 个 `BROWSER_UA`，`retries ?? 2` → 单源最多 **10 次 fetch**（`:74` 每次重试 `continue` 都真发请求）。5 个源 = 50 次已达上限，再叠加 `viaConverter`（1 次）与 Telegram `notify`（1 次）即超。
- `wrangler.toml` 既未声明 `[limits] cpu_ms`，也没有任何节点数/源数规模约束，`SUB_PUBLIC_URL` 场景下还会额外打外部转换器。
- 建议修复：① `wrangler.toml` 加 `[limits] cpu_ms = 30000`（paid 生效）或在 README 明确"仅支持 paid 计划 + 单次 ≤200 节点"；② 把 UA 序列缩到 2 个、`retries` 降到 1，并在 `collectNodes` 里对 `remote.length` 设上限（如 8）；③ 订阅结果做 30–60s KV 短缓存，避免每次请求全量重算（当前零缓存）。

### P0-2 Vercel 入口缺路由配置，除 `/api/index` 外全部路径 404；且 GET 带 body 会抛出未捕获 TypeError

- 证据：仓库内 `git ls-files` 无 `vercel.json`、无 `.vercel/`。Vercel 只按文件系统 + `vercel.json` 路由，`api/index.ts` 只响应 `/api/index`，而入口处理的 `/sub`、`/admin`、`/raw`、`/<token>` 全部没有 rewrite → 部署后管理台与订阅地址都是 404。
- 证据（实跑 mock）：`GET /api/health` 带 body 时 `new Request(url,{method:'GET',body})` 抛 `TypeError: Request with GET/HEAD method cannot have body`，该行在 `api/index.ts` 的 `try` 之外 → 未捕获，Vercel 侧是 `FUNCTION_INVOCATION_FAILED` 500。
- 对照：`src/dev-server.ts:31` 有 `body && req.method !== 'GET' && req.method !== 'HEAD'` 保护，`api/index.ts` 漏了。
- 建议修复：补 `vercel.json`，`{"rewrites":[{"source":"/(.*)","destination":"/api/index"}]}`；`api/index.ts` 对 GET/HEAD 不传 body，并把整个 handler 包进 `try/catch` 返回 500 JSON。

### P0-3 Docker 以 `src/dev-server.ts` 作生产入口：无请求体上限、无优雅退出、无健康检查，compose 还缺 `ADMIN_TOKEN`

- 证据：`Dockerfile` 最后一行 `CMD ["node", "src/dev-server.ts"]`，文件自身命名与日志（`subkit dev server`）都表明是开发用服务器。
- 无请求体上限：`src/dev-server.ts:19` 直接 `for await (const chunk of req) chunks.push(...)` 累加到内存，`/api/build` 可被一个超大 POST 打到 OOM；对比 `src/fetch/subfetch.ts:69` 对上游响应有 8MB 上限，入站方向完全没有。
- 无优雅退出：`grep -rn "SIGTERM|SIGINT|process.on" src/` 无结果，`docker compose down` 在 10s 后 SIGKILL，进行中的 KV 写（`FileKV` tmp+rename）与订阅生成被硬切。
- 无健康检查：`docker-compose.yml` 无 `healthcheck`，`Dockerfile` 无 `HEALTHCHECK`，`restart: unless-stopped` 只能靠进程存活判断——handler 内部 500 时容器仍显示 healthy。
- compose 无 `ADMIN_TOKEN`：`src/dev-server.ts:8-12` 每次启动生成随机 token 打到 stdout，导致 (a) token 进入容器日志，(b) 每次重启旧 cookie 与已发链接失效，(c) compose 未声明必填。
- 建议修复：抽出 `src/server/app.ts` 供三种入口复用；Docker 专用 entry 加 `content-length` 上限（如 4MB）+ 流式计数、`SIGTERM` → `server.close()` + 超时兜底、`GET /healthz` 免鉴权只报进程存活；compose 改 `ADMIN_TOKEN: ${ADMIN_TOKEN:?ADMIN_TOKEN required}`，并加 `healthcheck: ["CMD","node","-e","fetch('http://127.0.0.1:8787/healthz')..."]`。

---

## P1

### P1-1 `SUB_PUBLIC_URL` 三个入口全部漏传 + `Env` 类型无此字段：SUBAPI 永久失效，且 typecheck 必然报错

- 证据：`src/server/router.ts:371` 读 `env.SUB_PUBLIC_URL`，但 `Env` 定义（`:14`）里没有该字段 → strict 下是 `TS2339`；（本机无 typescript，因禁用 npm install 未能实跑 `tsc`，但字段缺失是可静态确定的。）
- 证据：`src/worker.ts:5` 的 env 类型无该字段、`src/dev-server.ts:36-43` 与 `api/index.ts:43-51` 的透传列表也没有 → `viaConverter` 的 `if (!base || !publicUrl) return null` 永远命中。
- 后果：第五轮"SUBAPI 必须显式配置 `SUB_PUBLIC_URL` 才启用"的修复实际上把功能做成了死代码；同时 `Typecheck` 步骤一旦真正跑起来就是红的，这正是 CI 门禁长期未生效的旁证。
- 建议修复：`Env` 加 `SUB_PUBLIC_URL?: string`，三个入口都透传；加一条 `handleRequest` 级测试断言"配了 subapi 但没配 publicUrl 时走本地渲染"。

### P1-2 Vercel 无 Upstash 时 `MemoryKV` 静默降级：管理台显示"保存成功"，冷启动全部丢失

- 证据：`api/index.ts:8` `const fallback = new MemoryKV()` 模块级单例，`store()` 在 env 缺失时直接返回它，无日志、无告警、无响应头。
- 证据（实跑 mock）：`PUT /api/settings` 返回 `200 {"ok":true,...}`，`GET` 也能读回 → 前端完全看不出数据在内存里。Serverless 实例被回收/扩缩容即丢，多实例之间还彼此不可见。
- 附带：`UpstashKV.list` 用 `KEYS prefix*`（`src/store/upstash.ts:47`）→ O(N) 阻塞式全库扫描；每个 KV 操作一次 HTTP RT，一次订阅请求 `getSettings`+`getSources`+`getConfig` = 3 次 RT，比 Workers 原生绑定慢一个量级。
- 建议修复：缺 env 时启动打 `console.warn` 且写操作返回 503（或响应头 `x-subkit-store: memory` 让 UI 显红条）；Upstash 改 `SCAN` 游标遍历；文档把 Upstash 从"要持久化就配"改成"Vercel 部署必配"。

### P1-3 Dockerfile 静态缺陷：无 `.dockerignore`、`COPY . .` 覆盖已装依赖、Node 版本未锁、以 root 运行

- 证据：仓库无 `.dockerignore`（`ls -a` 只有 Dockerfile / docker-compose.yml）→ `COPY . .` 会把 `.git 2.9M`、`.npm-cache **31M**`、`node_modules 4.2M`、`.data`、`docs`、`tests` 全部打进构建上下文与镜像层。
- 证据：`RUN npm ci` 在前、`COPY . .` 在后 → 宿主的 `node_modules/` 覆盖容器内刚装好的依赖。当前只有 `yaml`（纯 JS）所以侥幸能跑，一旦引入 `node-gyp`/平台二进制依赖就会以宿主 macOS 产物静默污染镜像。
- 证据：`FROM node:22-alpine` 未锁 minor，而入口是直接执行 `.ts` 的 `src/dev-server.ts`，需要 Node ≥22.18（`package.json` engines 已改 `>=22.18`，Dockerfile 未同步）→ 22.18 以下的镜像直接 `Unknown file extension ".ts"`；且无 `USER`，容器以 root 写 `./data`，宿主上留下 root 属主文件。
- 建议修复：加 `.dockerignore`（`node_modules`、`.git`、`.data`、`.npm-cache`、`docs`、`tests`、`dist`、`.wrangler`）；`FROM node:22.18-alpine`；`COPY --chown=node:node` + `USER node` + 预建并 `chown` `/data`；`npm ci --omit=dev` 不再用 `|| npm install` 兜底（会掩盖 lockfile 失配）。

### P1-4 CI 门禁覆盖不全、工具链版本漂移，且 dry-run 结构上拦不住真实的线上故障

- 证据：`tsconfig.json` 的 `include` 只有 `["src/**/*.ts"]` → `api/index.ts`（全 `any` 的 Vercel 入口，也是唯一有真实 bug 的入口）根本不参与类型检查。
- 证据：test job 用 `npx -y typescript@5.6.3`、`npx wrangler@4`（每次联网拉取，registry 抖动即失败，且 workerd 随 major 漂移）；deploy job 用 `cloudflare/wrangler-action@v3` 自带的 wrangler → 同一份代码在两条链路里由不同 workerd 打包，行为不保证一致。
- 证据：`Bundle dry-run` 只证明"能打包"：不校验 `wrangler.toml` 里 `SUBKIT_KV` 的 id 是否属于该账号、不校验 `ADMIN_TOKEN` secret 是否存在。所以"部署成功但 `/admin` 503、订阅 401"这种最常见的线上故障，CI 100% 放行。
- 证据：全流程无 `docker build`/镜像启动冒烟，Dockerfile 处于零门禁状态（本次审查正是靠静态阅读才发现问题）。
- 建议修复：`include` 加 `api/**/*.ts`；typescript/wrangler 落到 devDependencies 并 `npm ci` 安装；dry-run 后加 `wrangler kv namespace list` 校验与部署后 `curl -f "$BASE/api/health?token=$ADMIN_TOKEN"` 冒烟（失败即 job 失败）；加一个 `docker build` + `docker run -e ADMIN_TOKEN=… && curl /healthz` 的 job。

### P1-5 `concurrency.cancel-in-progress: true` 与 deploy 共用并发组：会打断正在进行的发布

- 证据：`.github/workflows/deploy.yml:11-13` `group: ${{ github.workflow }}-${{ github.ref }}` + `cancel-in-progress: true`，而 deploy 与 test 在同一 workflow 里。
- 后果 A：连续两次 push main，第二次会把第一次**正在 `wrangler deploy` 的 deploy job 直接 kill**——Cloudflare 侧可能停在"上传 version 完成、尚未切流量"的半态，GitHub 侧只留 `cancelled`，不会触发任何失败告警。
- 后果 B：若第二次 push 只是改文档，仍然会白白取消一次本该完成的发布。
- 建议修复：deploy job 单独设 `concurrency: {group: deploy-production, cancel-in-progress: false}`；test 保留取消；deploy 前加 `environment: production` 以便挂审批与环境保护。

### P1-6 可观测性缺口：无 Workers Logs、`/api/health` 语义错位、限流按 isolate 独立、错误被静默吞掉

- 证据：`wrangler.toml` 无 `[observability]` → Workers Logs/metrics 未开，`console.*` 只有 `src/server/router.ts:641` 一处与 subfetch 的 verbose 日志，线上除 `wrangler tail` 外无检索入口。
- 证据：`/api/health`（`router.ts:487`）排在 `:483` 的 `/api/*` 鉴权门之后 → 免鉴权探针拿 401；即便带上 token，返回也是常量 `{ok:true}`，不探 KV、不报 store 类型与版本，反映不了真实可用性。
- 证据：限流 `const hits = new Map()`（`:411`）是模块级 → Workers 每个 isolate 一份、Vercel 每个实例一份，实际阈值是 `60 × isolate 数`；而 Vercel 上 `clientKey` 取 `x-forwarded-for` 可伪造，限流可绕过。
- 证据：`notify()` 的 `catch {}`、`viaConverter()` 的 `catch → null` 全静默；订阅失败调用方只看到 422，无日志、无告警、无 trace id。
- 建议修复：`wrangler.toml` 加 `[observability] enabled = true`；拆 `/healthz`（免鉴权，返回版本/启动时间）与 `/api/health`（KV 读探活 + `store` 类型 + `enabled` 状态）；限流改用 Cloudflare Rate Limiting 规则或 Durable Object；错误日志统一 `console.error(JSON.stringify({reqId, path, err}))` 并接 Sentry。

---

## P2

### P2-1 `nodejs_compat` 只被两处需要，且 `compatibility_date` 已落后 5 个月

- 证据（实跑对比）：去掉 flag 后 dry-run 仍成功，唯一告警是 `The package "node:fs/promises" wasn't found ... Imported from: src/store/kv.ts`——那是 `FileKV` 里的动态 import，Workers 路径永不执行。
- 证据：真正需要 compat 的是 `src/parsers/util.ts:5` 的 `process.env.SB_DET`（`genName` 热路径，无 compat 时 `process` 未定义 → `ReferenceError`），bundle 中确认保留了该字符串（`grep -o "process\.env\.SB_DET" dist/worker.js` 命中）。
- 证据：`crypto.getRandomValues`（`src/store/kv.ts:124`）、`btoa/atob`（`router.ts:270`、`util.ts:46`）、`setTimeout`（`subfetch.ts:74` 超时器）都是 Workers 原生 Web API，不需要 compat；`setTimeout` 在 compat date ≥2023 时可用，此处无风险。
- 证据：`compatibility_date = "2026-07-09"` 合法（今天是 2026-12-01，≤ 当日即可通过校验），但比当前 workerd 落后约 5 个月，意味着新运行时语义不会生效，且没有注释说明为何选这个日期。
- 建议修复：`FileKV` 抽到 `src/store/file-kv.ts`（只被 node 入口 import）、`SB_DET` 改成 `typeof process !== 'undefined' && process.env?.SB_DET`，之后可去掉 `nodejs_compat` 减小冷启动；compat date 跟随 workerd 升级并在 README 记录基线。

### P2-2 三个入口的 env 透传各不相同，`ACCESS_TOKEN` 是死变量

- 证据：`Env` 声明了 `ACCESS_TOKEN`（`router.ts:14`），但 router 全文没有任何读取（鉴权走 `settings.token` / `ADMIN_TOKEN`）；`src/worker.ts:9` 与 `src/dev-server.ts:37` 仍在传，纯噪声。
- 证据：三份透传列表本身不一致——`worker.ts` 有 `ACCESS_TOKEN` 无 `SUB_PUBLIC_URL`；`api/index.ts` 有 `TG_TOKEN/TG_ID` 无 `ACCESS_TOKEN/SUB_PUBLIC_URL`；`dev-server.ts` 有 `ACCESS_TOKEN` 无 `TG_*`、无 `SUB_PUBLIC_URL`。
- 建议修复：删掉 `ACCESS_TOKEN`（或真正实现为第二道订阅口令并与 `settings.token` 合并语义）；抽 `envFrom(source)` 统一映射，三入口只调它，配合类型测试保证字段不漏。

### P2-3 部署文档与产物不符，会直接误导运维

- 证据：`README.md:98` 写 "`wrangler secret put ADMIN_TOKEN` # 管理页密码（可选，不设则不校验）"，而实现是未设时 `/admin` 返回 503、`/api/*` 返回 401（`router.ts:462-466`、`:483-485`）。
- 证据：README 的 API 表仍列 `/sub/:id` 与 `/s/:code`，两者在第三轮已整体移除；"去重按 `server:port`" 实际是 `type|server|port`；Docker 段只有一行命令、未提必须设 `ADMIN_TOKEN`；Vercel 段未提需要 `vercel.json` rewrites（见 P0-2）。
- 建议修复：按实现重写三节部署文档 + 一张环境变量表（`ADMIN_TOKEN`/`SUB_PUBLIC_URL`/`SUB_NAME`/`SUB_UPDATE_INTERVAL`/`FETCH_PROXY`/`TG_TOKEN`/`TG_ID`/`UPSTASH_*`），并注明各入口支持哪些。

## P3

### P3-1 进程与容器细节

- `src/dev-server.ts:11` 把 admin token 打进 stdout → 容器日志/CI 日志可读，建议仅非 production 且 TTY 时打印。
- `server.listen` 未设 `headersTimeout` / `requestTimeout`，慢速上传（slowloris）可长期占连接；也未设 `server.maxRequestsPerSocket`。
- HEAD 请求仍写 body（`dev-server.ts:47` 直接 `res.end(buf)`），与 `HEAD` 语义不符（router 里 `mask=proxy` 分支已专门处理 HEAD）。
- `Dockerfile` 未设 `NODE_ENV=production`、未开 `--enable-source-maps`；镜像无 `LABEL`/版本号，回滚时无法确认在跑哪个构建。

## 整体评价

产物层面的三种部署形态都能"跑起来"，但都停在了演示可用而非可运维的档位：Workers 缺观测与规模约束、Vercel 缺路由与持久化护栏、Docker 直接拿 dev-server 当生产入口。
最危险的三个问题彼此独立但同源——都把"能打包/能启动"当成了"能上线"：Vercel 少一个 `vercel.json` 就全站 404，无 Upstash 时管理台还会假装保存成功。
建议的修复顺序是 P0-2（一行配置换可用性）→ P0-3（compose 必填 ADMIN_TOKEN + 请求体上限 + 优雅退出）→ P0-1/P1-4（规模约束与真正的发布门禁），其余 P1/P2 可并入同一次重构。



