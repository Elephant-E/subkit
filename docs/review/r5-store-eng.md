# R5 审查：存储层 / 测试 / 工程化 / 文档

范围：`src/store/*.ts`、`tests/*.ts`、`scripts/*`、`package.json`、`tsconfig.json`、`.github/workflows/deploy.yml`、`README.md`。
基线：Node v26.8.2；`node --test tests/*.test.ts` → **55→59 passed / 0 failed**（审查期间并行新增用例；59 为本轮复跑值，连跑 5 次稳定、无 Date/random/端口依赖）；`--test-randomize --test-random-seed=42` 55/55；`--experimental-test-coverage` → `all files 86.60% line / 66.12% branch`。
注：审查期间 `src/store/settings.ts` 于 17:21 被并行重构改动（新增 `version` + 重试），下文行号以 md5 `1e38422…` 为准。

| 维度 | 结论 | 级别 |
|---|---|---|
| KV 四实现一致性 | `FileKV` 破坏 `list()` 契约，`UpstashKV` 用 `KEYS`，`CloudflareKV` 不分页 | P1/P2 |
| 并发安全 | `withLock` 仅进程内；`putSettings` 的"版本校验"不是 CAS；`saveConfig` 完全无锁 | P1 |
| 测试 | 55 例全绿，但 `CloudflareKV` 零加载、坏数据/重试分支全未测 | P1 |
| CI | typecheck 是 `continue-on-error`=没门禁；无覆盖率/体积阈值 | P1 |
| README / 死代码 | 用例数、`/sub/:id`、`ACCESS_TOKEN`、鉴权语义与实现相反；`Env`/`ASSETS` 无消费者 | P2/P3 |

---

### P1 `FileKV.list()` 返回的不是原键；键归一化还会让不同键互相覆盖

位置：`src/store/kv.ts:71-74`（`path()`）、`kv.ts:100-112`（`list()`）

现象：`path()` 把键里所有非 `[a-zA-Z0-9._-]` 替换成 `_`，但 `list()` 直接把文件名去掉 `.json` 当键返回 → 返回的是**归一化后的键**。`KV` 接口（`kv.ts:1-6`）未约定这一点，另外三个实现都返回原键。

证据（`node /tmp/sim/s1.ts`、`s1b.ts`）：

```
put 'config:a1'/'config:a-1' → list("config:") = ["config_a-1","config_a1"]   ← 冒号变下划线
put('config:a:b','COLON') 再 put('config:a_b','UNDERSCORE') → 磁盘只剩 config_a_b.json
  get('config:a:b') = "UNDERSCORE"  ← 前一次写被静默覆盖（' -_' 保留，只撞被替换字符）
```

现在没炸是巧合：`newId()` 只产 `[a-z0-9]`，且 `listConfigs()` 恰好"再归一化一次"读回文件。一旦引入 slug/自定义 id/短链码就静默串号。

修复：文件名改 `Buffer.from(key).toString('base64url')`（或 JSON 体内存 `__k` 并由 `list()` 反查），或在 `KV` 接口注释里明确"键须匹配 `[a-zA-Z0-9._-]`"并在 `saveConfig`/`putSources` 侧断言。

### P1 损坏或不可读的 settings 被静默当默认值，并在下一次写入被固化（token 永久丢失）

位置：`src/store/settings.ts:23-31`（`getSettings` 全量 catch）、`kv.ts:76-83`（`FileKV.get` 吞一切异常）、`settings.ts:50-97`（读-改-写）

现象：`getSettings` 对 `JSON.parse` 失败直接返回 `{enabled:false, token:''}`，与"键不存在"不可区分；`FileKV.get` 把 `EACCES`/`EIO`/`EISDIR` 与 `ENOENT` 一起吞成 `null`。而 `writeSettings` 把这份"默认值"当 `cur`，合并后**整对象覆盖写回** → 一次读失败 = 一次全量重置。

证据（`node /tmp/sim/s4.ts`，FileKV + 截断的 settings.json）：

```
[0] 正常 token = 9iqvec8uda06          version = 1
[1] 截断后 getSettings = {"enabled":false,"token":""}          ← 原 token 已不可见
[2] 之后一次 putSettings({groupName}) 落盘 = {enabled:false,token:"",groupName:"GP",…,version:1}
    → 原 token / guestToken 永久丢失: true / true
```

触发路径不是人为：`FileKV.put` 直接 `fs.writeFile` 覆盖（`kv.ts:88`），无 tmp+rename、无 fsync，OOM/容器 kill/磁盘满会天然留下截断文件。CF/Upstash 侧相反——读失败抛到 500。同一份代码"坏数据"的后果在四种存储上是「静默清空」或「500」二选一。

修复：`getSettings` 区分「不存在」与「解析失败」（后者抛 `CorruptSettings`，路由返回 503 且**不写回**）；`FileKV.get` 只把 `ENOENT` 转 `null`；`FileKV.put` 改 `writeFile(tmp)` + `rename`（同目录 rename 原子）。

### P1 `putSettings` 的"版本读回校验"不是 CAS：双写同版本都自认成功，重试耗尽后静默丢写

位置：`src/store/settings.ts:44-58`（重试）、`settings.ts:90-96`（`version` + 读回比较）

现象：实现是「读 `cur` → `next.version = cur.version+1` → `put` → 再 `get` 比版本号」，而 **KV 接口没有原子的 compare-and-swap**，所以：

1. 两实例同时读到 `version=0`、都写 `version=1`，两次读回**都是 1** → 都自认成功，后到者整对象覆盖先到者；
2. 重试 3 次仍失败时返回 `last ?? getSettings(kv)` = "存储长什么样就返回什么样"，**用户的修改被丢弃而调用方拿到 200**。

证据（`/tmp/sim/s2.ts` 两份模块副本=两实例共享 FileKV；`s6.ts` 注入竞争写）：

```
[两实例] 最终 settings = {"token":"tokA","groupName":"from-A",…,"naming":{"emoji":false,…},"version":1}
  → naming 丢失 = true              ← A、B 都写 version 1，B 的 naming 被覆盖，双方都返回成功
[s6] put 次数 = 3；putSettings 返回 = {"enabled":true,"token":"tok-other","version":6}
  → 用户的 groupName 未保存，却拿到 200 + 一份"看起来成功"的对象: true
```

`version` 还会**倒退**：坏数据被折成默认值时 `version` 缺失，下次写算出 1（见上条 `"version":1`），版本不单调则校验彻底失效。

修复：重试耗尽**抛 409**（让前端提示重试）而不是返回假成功对象；真 CAS 交给存储层（Durable Object / Upstash `SET NX`+`MULTI` / 本地 `flock`），或把 settings 拆成"每字段一键"避免整对象覆盖。

### P2 `withLock` 的有效边界：只有"单进程内、同键、串行"，且 Map 条目永远清不掉

位置：`src/store/kv.ts:124-136`

- 锁是模块级 `const locks = new Map()`，**只在单进程/单 isolate 内有效**；CF Workers 起多 isolate、Vercel/Node 可多实例 → 跨实例完全无效（`s2.ts` 即边界证明）。
- 清理条件写错：`locks.set(key, chained)` 存的是**派生 promise**，比较却用 `locks.get(key) === run`，恒为 false → 条目永不删除（每键一条永久 promise 链）。
- `prev.then(fn, fn)` 无超时：`fn` 一卡（Upstash 无超时，见下条），**该键后续请求永久排队**且无告警。
- 锁键是常量 `'settings'`，与 `kv` 实例无关；`putSources`/`saveConfig` 不在锁内 → 跨键不变量零原子性。

修复：改名 `withProcessLock` 并注释写清边界；修 `===`（存 `run` 本身或自增 token）；给 `fn` 加 `Promise.race` 超时。

### P1 `saveConfig` 完全没有锁与版本判定；PUT 一个不存在的 id 会静默新建另一条

位置：`src/store/configs.ts:27-44`、`src/server/router.ts:108-119`

现象：`saveConfig` = 「读 existing → 拼 entry → 整对象 `put`」，无 `withLock`（该文件第 2 行 import 了 `withLock` 却**从未使用**，死导入）、无 `If-Match`/版本字段，`updatedAt` 只由本地时钟决定。后果：① 两人同时编辑同一配置，后者整对象覆盖前者，`name`/`content`/`version` 一起被换，无冲突提示；② `input.id` 不存在时 `getConfig` 返回 `null` → 走 `newId()`，**忽略调用方 id 凭空建新配置**并返回 200（PUT 应 404）；③ `deleteConfig` 与 `saveConfig` 并发，被删配置可能"复活"。

证据（`node /tmp/sim/s3.ts`）：

```
[4] 并发两次 update 后: {"name":"B","content":"{\"b\":2}","version":"1.19"}  ← A 的 name/version 全丢，两者都 200
[3] delete 与 update 并发后 getConfig = null(已删除)                       ← 顺序决定结果
```

修复：`ConfigEntry` 加 `rev`，`saveConfig` 接受 `expectedRev` 不匹配返 409；未知 id 抛 `NotFound`→404；`saveConfig`/`deleteConfig` 走 `withLock('config:'+id, …)`。

### P2 `CloudflareKV.list()` 没分页，超过 1000 个配置会被静默截断

位置：`src/store/kv.ts:54-57`、`kv.ts:28-33`（`KVNamespaceLike`）

现象：只读 `ns.list({prefix})` 第一页。CF KV 单页上限 1000 键、需 `cursor` 翻页、以 `list_complete` 判结束，全部未处理，`listConfigs()`（`configs.ts:51-59`）因此最多看到 1000 条且无"被截断"标志。**类型层面就抹掉了 `cursor`/`list_complete`**（返回类型写死成 `{ keys: { name: string }[] }`）。证据：`grep -n cursor src/store` → 0 命中。

修复：补 `cursor?/list_complete?` 字段，`do { … } while (!list_complete)`；把"最多 N 条"显式化（`list(prefix, limit?)`）。

### P2 `UpstashKV` 用 `KEYS` 扫全库、无超时与重试、错误不带上下文

位置：`src/store/upstash.ts:37-40`（`KEYS`）、`upstash.ts:12-22`（`command`）

现象：`KEYS <prefix>*` 是 O(N) 全库扫描（大库阻塞、随配置数线性变慢），在请求路径上是公认禁用命令；`fetch` 无 `AbortSignal.timeout`，Upstash 抖动会让 Worker 挂到平台超时（对照 `router.ts:563` 的反代是加了 5s 超时的）；`throw new Error('upstash '+status)` 丢掉响应体，401（token 错）与 429（限流）不可区分。证据：`grep -n "AbortSignal" src/store/upstash.ts` → 0。

修复：改 `SCAN` 游标循环或维护 `config:index`；`command()` 加 `signal: AbortSignal.timeout(5000)`、429/5xx 一次指数退避、错误信息带 `result.error` 与 `status`。

### P1 关键 store 分支零覆盖：生产用的 `CloudflareKV` 从未被加载

位置：`tests/store.test.ts`（7 例，占全量 59 例的 12%）与覆盖率报告

```
configs.ts   | 100.00 | 94.12 | 83.33 |              ← 1 个函数从未调用
kv.ts        |  83.82 | 85.19 | 70.37 | 39-40 43-44 47-48 51-52 55-57 81-82 92-98 110-111
settings.ts  |  94.69 | 86.15 | 100.00 | 29-30 55-56 106-107
all files    |  86.60 | 66.12 | 88.18 |
（upstash.ts 根本不在报告里 = 没有任何测试 import 过它）
```

逐条对上文缺陷：`kv.ts:39-57` 是 `CloudflareKV` 的 get/put/delete/list **全部未执行**（CF 部署走的正是它）；`kv.ts:81-82` 是 `FileKV.get` 的 catch（"读失败→token 丢失"那条路）；`92-98`/`110-111` 是 delete/list 的兜底；`settings.ts:29-30` 是 `getSettings` 解析失败分支；`55-56` 是重试耗尽分支；`106-107` 是 `getSources` 坏数据。`tests/store.test.ts:33` 名为「并发写不丢字段」的用例只在**单进程 + MemoryKV** 下验 `withLock`，给人错觉——多实例丢写、`saveConfig` 丢写、坏数据重置全无用例。

修复：① 用 3 方法的假 `KVNamespace` 为 `CloudflareKV` 建桩、用 `fetch` 打桩覆盖 `UpstashKV` 的命令形状与分页；② 补 4 条坏数据用例（settings 截断→抛错而非默认值；config 截断→`/api/configs` 5xx 而非崩溃；list 目录不存在→空数组；delete 不存在的键→不抛）；③ 补"两实例并发 putSettings→无字段丢失或 409"。

### P1 CI 的门禁是假的：typecheck 被 `continue-on-error` 吞掉，体积/覆盖率/随机序全无阈值

位置：`.github/workflows/deploy.yml:26-33`、`:9-11`、`:20-21,40-46`

1. **typecheck 不算门禁**：`deploy.yml:30` 的 `continue-on-error: true` 让 tsc 失败也照样进 `npm test` 和 `deploy`。且它先 `npm i --no-save typescript@5.6.3` 现装 —— `package.json` 无 `devDependencies`、`node_modules` 里也没有 typescript，本地 `npm run typecheck` 直接不可用（README:87 那句"需先装 typescript"就是这个事实）。CI 与本地 TS 版本不同源。
2. **没有体积门禁**：`npx wrangler@4 deploy --dry-run --outdir dist` 只构建，既不解析产物大小也不与 Workers 上限比较，产物暴涨静默通过。
3. **wrangler 未锁版本**：CI 用浮动的 `wrangler@4`，`package.json` 的 `deploy` 脚本是裸 `wrangler deploy`（依赖全局安装）；lockfile 里只有 `yaml`，`npm ci` 管不到这两处。
4. **测试门禁过窄**：只有默认序 `npm test`。注意 **`node --test --experimental-test-coverage` 默认不会因覆盖率低而失败**，必须显式 `--test-coverage-lines/branches` 才成为门禁。
5. **action 未按 SHA 固定**：`actions/checkout@v4`、`setup-node@v4`、`cloudflare/wrangler-action@v3` 均为可变 major tag；`permissions: contents: read` 是加分项。
6. **并发组会取消发布**：`concurrency: group: <workflow>-<ref>` + `cancel-in-progress: true` 对 `main` 生效 → 连续两次合并会把正在跑的 `deploy` 取消（wrangler 可能已上传一半）。两个 job 也都没有 `timeout-minutes`（默认 6h）。

证据：`deploy.yml` 全文 50 行；本地三种跑法均不设退出码——默认序 59/59、随机序 55/55、覆盖率 `86.60%/66.12%` 仍 `fail 0`。

修复：typescript 落 `devDependencies` 并**删 `continue-on-error`**；`npm test` 改 `node --test --test-randomize --test-random-seed=42 --experimental-test-coverage --test-coverage-lines=85 --test-coverage-branches=65 tests/*.test.ts`；dry-run 后断言 `dist/` gzip < 3MiB；action 改 `@<sha> # v4.x`；`deploy` job 覆盖 `concurrency: {group: deploy-main, cancel-in-progress: false}` 并加 `timeout-minutes: 15`。

### P2 `engines.node >= 22` 与"直接执行 .ts"不匹配；`tsconfig` 不覆盖 tests/scripts

位置：`package.json:11-13`、`package.json:8-9`、`tsconfig.json:13`

1. 全项目直接 `node xxx.ts`，依赖 type stripping：Node 22.6 才随 `--experimental-strip-types` 引入，22.18/23.6 之后才默认开启。`engines: ">=22"` 允许 22.0–22.17，这些版本上 `npm test`/`npm run dev` 直接报错；CI 用 `node-version: 24`（`deploy.yml:23`）所以从未暴露。
2. `include` 只有 `src/**/*.ts`，`tests/`、`scripts/`、`api/` 不在类型检查内。测试里已出现 `token: 123 as never`、`mask: { mode: 'zzz' as never }`（`tests/store.test.ts:54`）这种绕类型写法，`api/index.ts` 则是 `req: any, res: any`。

证据：`node -v` = v26.8.2；`ls node_modules` → `@types undici-types yaml`（无 typescript）；`package.json` 无 `devDependencies`。

修复：`engines.node` 收到 `">=22.18"`（或 `>=24` 与 CI 对齐）；`include` 加 `tests/**`、`scripts/**`、`api/**`，配 `types: ["node"]`，把 `typescript`+`@types/node` 落 `devDependencies`。

### P2 README 与实现多处不一致（用例数、端点、鉴权语义、去重键、环境变量）

位置：`README.md:75,85,98,124-125,132-133`

| # | README | 实现事实 | 影响 |
|---|---|---|---|
| 1 | `:85` `npm test # 26 个用例` | 实测 **55→59 例**（现：store 7 + clients 6 + parsers 4 + render 16 + server 17 + transform 9） | 数字已无意义 |
| 2 | `:124` `GET /sub/:id`、`:125` `GET /s/:code` | `router.ts:504` 只认 `path === '/sub'`；全仓 `grep "'/s/"` 0 命中；`/sub/x` 的 seg 含 `/` → `pathToken=false` → mask/404 | 两个端点根本不存在 |
| 3 | `:133` "设置 `ACCESS_TOKEN` 后订阅须带 `?token=`" | `ACCESS_TOKEN` 只在 `Env` 类型（`router.ts:14`）与三入口透传出现，**从不被读取**；真闸门是 `settings.enabled` + `settings.token/guestToken`（`router.ts:504-515`） | 照文档配置完全无效 |
| 4 | `:98` "`ADMIN_TOKEN` …（不设则不校验）" | 不设时 `adminOk` 恒 false → `/api/*` 全 **401**、`/admin` **503**（`router.ts:431,456-458,473-475`）；本地 `dev-server.ts:8-11` 自动生成临时 token 并打印（README 未提） | 描述方向相反（实际 fail-closed） |
| 5 | `:132` 去重"按 `server:port`" | `router.ts:30` 实为 `` `${type}|${server}|${server_port}` `` | 同 host:port 不同协议不去重 |
| 6 | `:75` `src/store/ KV 抽象、配置与预设` | 预设已在 `dccd80c` 删除，store 只剩 kv/configs/settings/upstash | 指向不存在的概念 |
| 7 | 环境变量一节缺失 | `Env` 有 9 个字段，README 只写 `ADMIN_TOKEN`/`TG_*`/`UPSTASH_*`；`PORT`、`DATA_DIR`（`dev-server.ts:6-7`）、`SUB_NAME`、`SUB_UPDATE_INTERVAL`、`FETCH_PROXY` 均无文档 | 部署无从得知可调项 |

已逐条核对**与实现一致**的部分：`:84` 8787 端口、`:110` Vercel+`UPSTASH_REDIS_REST_*`（`api/index.ts:9-10`）、`:20` `/sub?token=` 与 `/<token>` 双入口、`:127-131` 格式协商与 `Profile-*` 响应头、`:137-142` 版本表（对照 `router.ts:110` 的 allowed 列表）。

修复：用例数不写死或直接删；删 `/sub/:id`、`/s/:code` 两行；`ACCESS_TOKEN` 从 README 与 `Env` 一并删掉（或真接上）；`ADMIN_TOKEN` 改成"不设则管理页与 `/api/*` 全禁用（本地 dev 自动生成并打印）"；补「环境变量」表。

### P3 死代码与无意义导出面

位置：`src/store/configs.ts:2`、`src/server/router.ts:14`、`src/render/version.ts:17` 等

- **未使用导入**：`configs.ts:2` 的 `withLock` 全文件未用（这正是 `saveConfig` 没锁的旁证）。全仓仅此一处（`router.ts` 的 `parse as parseYaml` 是误报，`templateOf` 在用）。
- **无消费者的导出**：`Env`（`router.ts:14`）无人 import，`worker.ts`/`api/index.ts` 各自内联一份字面量类型 —— 三处重复同形，漏字段编译器不叫，`ACCESS_TOKEN`/`ASSETS` 就是这样活下来的（两者本体也从未被读）。
- **只在本文件用却仍 export**（导出面虚胖；全仓 100 个 export 中 30 个属此类，store 内为 0）：`SINGBOX_VERSIONS`、`adaptDns`、`getParser`、`parsePort`、`mergePathIntoNetloc`、`tryB64Decode`。
- `tsconfig.json` 未开 `noUnusedLocals`/`noUnusedParameters`，所以**编译期本可抓到的问题**一直没被抓到；仓库也无 ESLint。

证据：`grep -n withLock src/store/configs.ts` → 仅第 2 行；`grep -rn "env.ACCESS_TOKEN\|env.ASSETS" src` → 0 命中；`grep -n "noUnused" tsconfig.json` → 0 命中。

修复：删 `configs.ts` 的 `withLock` 导入（或按 P1 真用上）；`Env` 收敛一处并由三入口 import；开 `noUnused*`；引入 oxlint/ESLint 让"未使用导入"进门禁。

---

## 按投入产出排序的改进清单

1. **删 `continue-on-error: true` + typescript 落 `devDependencies`**（`deploy.yml:30`）：一行改动就让 typecheck 从装饰变成门禁，成本最低、收益最大。
2. **`getSettings`/`FileKV.get` 停止吞错 + `FileKV.put` 加 tmp+rename**（`settings.ts:26-30`、`kv.ts:76-89`）：消灭本项目最贵的静默数据丢失（已实测：截断一次 → token 永久丢失），约 20 行。
3. **给 `CloudflareKV`/`UpstashKV` 建桩 + 补 4 条坏数据用例**（`tests/store.test.ts`）：把 `kv.ts` 从 83.82% 拉到接近全覆盖，并锁死上面两条修复不回归。
4. **写冲突显式化**（`configs.ts:27-44`、`settings.ts:50-58`）：冲突返 409、PUT 未知 id 返 404，取代"200 + 假成功对象"，不动存储模型。
5. **修 `FileKV` 键归一化**（`kv.ts:71-112`）：文件名改 base64url，消除 `list()` 契约破坏与潜在串号，为自定义 id/短链铺路。
6. **README 对齐 + CI 加覆盖率/体积阈值 + action 固定 SHA**：纯文档与配置改动，风险最低；README 建议一次性重写「环境变量」与「API」两节。
