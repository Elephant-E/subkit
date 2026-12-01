# 渲染层代码审查（src/render/* 、pipeline.ts、tests/render.test.ts）

审查人：rev2-render ｜ 树：tree-cef4034e0a80a0ef ｜ 角色：只读审查

**方法**：所有结论均喂给本地二进制校验。mihomo = `/tmp/m`（Meta v1.19.34），`-t -d /tmp -f <cfg>`；sing-box = `/tmp/sing-box-1.14.6-darwin-arm64/sing-box` 与 `/tmp/sing-box-1.11.15-darwin-arm64/sing-box`，`check -c <cfg>`；节点取 `tests/corpus.txt` 经 `parseText` 解析（20 条）。发现按 P0→P3 排列。

> **第二轮独立审查（rev-render）见文末「第二轮：16:45 快照复核」。** 该轮在 `src/render/{yaml,mihomo,clients,naming}.ts` 被并发修改后重新取快照复验，除复核上文诸条外另有 14 条新增/回归发现（含 3 条新的 P0）。两轮结论请合并阅读，严重度冲突处已注明。

### P0 YAML 序列化未转义 ` #`、换行与数字字面量，真实订阅会导致内核启动失败

- 位置：`src/render/yaml.ts:4-12`（`NEEDS_QUOTE` 与 `scalar()`）；影响面 `src/render/mihomo.ts` → `pipeline.ts` 的 mihomo 输出
- 现象：`NEEDS_QUOTE` 只匹配 `[:#]\s`（`#` 后必须有空白）和行首特殊字符，因此 (a) 值里出现 ` #`（空格+井号，YAML 行内注释）不转义 → 该值被截断；(b) 含 `\n`/`\t` 的值不转义 → 直接吐出原始换行，整份 YAML 语法错误；(c) `1e5`/`0x10` 这类"非纯数字但能解析成数字"的字符串不命中 `/^[\d.+-]+$/` → 被解析成数字。
- 证据：
  ```
  # 用仓库自带 yaml 库做 toYaml → parse 往返（41 个恶意值，5 个失败）
  $ node /tmp/rev2/yamlrt.mjs
  MISMATCH "a #b" -> got "a"     | MISMATCH "x #" -> got "x"
  MISMATCH "1e5" -> got 100000   | MISMATCH "0x10" -> got 16
  PARSE-ERR "a\nb" -> Implicit map keys need to be followed by map values at line 2

  # 端到端：两条真实风格名（🇭🇰 HK #1 / 🇭🇰 HK #2）都被截成 🇭🇰 HK → 内核报重复名
  $ node /tmp/rev2/hash.mjs && /tmp/m -t -d /tmp -f /tmp/rev2/mihomo-hash.yaml
  level=error msg="proxy 🇭🇰 HK is the duplicate name"   → test failed
  ```
- 建议修复：`scalar()` 改为"除非能证明安全，一律双引号 + `JSON.stringify`"（保留 `^[A-Za-z_][A-Za-z0-9_.-]*$` 之类白名单才走裸值），并把 `#`、`\n`、`\t`、`:`、数字样式统一纳入 `NEEDS_QUOTE`；补一条"toYaml→yaml.parse 往返等价"的属性测试。

### P1 mihomo 分组用「原始 tag」比对「已重命名 name」，同名节点被挤出所有分组

- 位置：`src/render/mihomo.ts:210-218` 与 `src/render/mihomo.ts:233`
- 现象：第 210-218 行对重名节点逐个改名（`HK` → `HK 2`），但第 233 行判断是否可入组时用的是 `proxies.some(p => p.name === node.tag)`，拿**未改名**的 `node.tag` 去和**已改名**的 `p.name` 比。第二个同名节点因此永远 `false`，被静默丢出所有分组——它存在于 `proxies:` 里却没有任何组能选中。
- 证据：
  ```
  $ node -e "const {parse}=require('./node_modules/yaml');const c=parse(fs.readFileSync('/tmp/rev2/mihomo.yaml','utf8'));..."
  proxies: 20 reachable: 19
  orphaned: [ 'HK 2' ]          # corpus 第 1 条 vmess 与第 19 条 http 都叫 HK
  # 同一份数据走 sing-box 分支是正常的：PROXY/AUTO 列表里含 "HK 2"
  ```
- 建议修复：在把 node 交给分组解析之前先建立 `原始 tag → 最终 name` 的映射（或直接在 `resolved` 阶段使用与 `proxies` 同源的 `proxy.name`），不要复用 `node.tag`。

### P1 sing-box 版本能力表 `dnsFormat` 完全没接线，指定 1.11 会产出 1.11 拒绝的配置

- 位置：`src/render/version.ts:3-21` + `src/render/singbox.ts:55`（`cap` 只用到了 `wireguardEndpoint`）
- 现象：能力表声明 1.11 是 `dnsFormat: 'legacy'`，但 `buildSingbox` 从未读取该字段做迁移，`DEFAULT_SINGBOX`（`src/render/defaults.ts:3-6`）写死新格式 `servers:[{type:'local'}]`。于是"target=singbox&ver=1.11"输出的配置被 1.11 直接拒收。`tunAddressField` 同样是死字段（全表恒为 `'address'`）。
- 证据：
  ```
  $ /tmp/sing-box-1.11.15-darwin-arm64/sing-box check -c /tmp/rev2/sb-1.11.json
  FATAL decode config: dns.servers[0].type: json: unknown field "type"

  # 手改成 legacy 后 1.11 通过、1.14 反而拒收（证明这是个真实的版本分叉）
  $ /tmp/sing-box-1.11.15-darwin-arm64/sing-box check -c sb-1.11-legacy.json   → 通过
  $ /tmp/sing-box-1.14.6-darwin-arm64/sing-box check -c sb-1.11-legacy.json
  FATAL ... legacy DNS server formats are deprecated in sing-box 1.12.0 and removed in sing-box 1.14.0
  ```
- 建议修复：`cap.dnsFormat === 'legacy'` 时把 `dns.servers` 转成 `{address:'local',tag}` 形态（`local` 以外的类型如 `udp`/`tls` 同步映射），或干脆去掉 `dnsFormat` 字段、在 UI 上禁止 1.11 选项，避免"声明支持但产物不可用"。

### P1 `filter` 不支持 `types`，且 keywords 为空时 include/exclude 语义相反，模板一写就把节点全删

- 位置：`src/render/singbox.ts:19-35`（`matches`/`applyFilters`）、`src/render/mihomo.ts:231`
- 现象：sing-box 官方 filter 支持 `{action, keywords, types}` 三件套。本实现只认 `keywords`，并且 `keywords.length === 0` 时直接 `return filter.action === 'include'`：include 返回 true（全留），exclude 返回 false（**全删**）。因此模板写 `filter:[{action:'exclude', types:['vless']}]`（合法 sing-box 配置）或写 `filter:[{action:'exclude', for:['main']}]`，都会把该组所有节点清空，只剩 fallback。
- 证据：
  ```
  $ node /tmp/rev2/edge.mjs
  filter types-only exclude -> P.outbounds.length = 1        # 期望 20 条里排除 vless，实际只剩 fallback DIRECT
  filter exclude-no-keywords -> P.outbounds = ["DIRECT"]
  ```
- 建议修复：`types` 参与匹配（`types.includes(node.type)`），并把"keywords 与 types 都为空"的 filter 视为无效条件直接跳过（既不保留全部也不删除全部），避免把空条件反转为全删。

### P1 五个客户端格式都不转义节点名，含逗号 / `#` / 引号的名字直接破坏整份配置

- 位置：`src/render/clients.ts:315-355`（`build()` 的 `names.push(n(node.tag))`）及各 `*Proxy()` 的 `const tag = n(node.tag)`
- 现象：节点名原样拼进 `A = ss, server, port, ...` 的行首与 `PROXY = select, a, b, c` 的分组列表，没有引号、没有逗号转义、没有非法字符校验。逗号会让分组列表被切碎，`#` 在 Surge/Loon 里是行注释（新行被整行吃掉），QuanX/Quantumult 的 `password=`、`tag=` 也没有引号。
- 证据：
  ```
  $ node /tmp/rev2/clients.mjs
  [Proxy]
  HK, 01 = ss, 1.2.3.4, 8388, encrypt-method=aes-256-gcm, password=pw,with,commas
  SG #3 = ss, 1.2.3.4, 8388, ...          ← # 之后整行被当注释，节点丢失
  [Proxy Group]
  PROXY = select, HK, 01, SG #3, US "quoted", A=B     ← "HK, 01" 被切成两个成员
  [server_local]                          ← QuanX
  shadowsocks=1.2.3.4:8388, method=aes-256-gcm, password=pw,with,commas, tag=HK, 01
  ```
- 建议修复：统一做 `sanitizeName()`——把 `,` `#` `=` `"` 换成全角或 `-`，或对 Surge/Loon 用双引号包裹（Surge 支持 `"name"` 形式）、对 QuanX 的 password 加引号；写入前用 `supportedCount` 之外再加一次"名称合法性"校验，非法名自动改名并记录。

### P1 mihomo 传输层映射错误：`h2-opts.host` 传字符串被内核拒收，httpupgrade/quic/early-data 静默丢失

- 位置：`src/render/mihomo.ts:7-29`（`transportToMihomo`）
- 现象：(a) 把 v2ray 的 `net=http` 直接写成 `network: http`，同时塞 `h2-opts`——mihomo 里 `http` 与 `h2` 是两个不同 network，且 `h2-opts.host` 必须是**数组**，代码传的是字符串 → 整份配置被内核拒收；(b) `httpupgrade` 传输没有任何分支，节点退化成 tcp（连不上）；(c) `quic` 写成 `network: quic`（mihomo 无此值，静默忽略 → 退化 tcp）；(d) `ws` 的 `early_data_header_name`/`max_early_data` 丢弃，0-RTT 失效。
- 证据：
  ```
  $ node /tmp/rev2/tr.mjs && /tmp/m -t -d /tmp -f /tmp/rev2/mihomo-tr.yaml
  - name: HTTPTR
    network: http
    h2-opts:
      host: h.com          # 应为 host: [h.com] 且 network: h2
  - name: HUP                # httpupgrade 节点——transport 整段消失
  level=error msg="proxy 0: 'h2-opts.host' is not a slice"
  configuration file /tmp/rev2/mihomo-tr.yaml test failed
  ```
- 建议修复：`http` → `network: h2` + `h2-opts.host: [host]`；`quic` 明确拒绝并剔除该节点（不要输出无效 network）；`httpupgrade` 补 `network: httpupgrade` 分支；ws 补 `max-early-data`/`early-data-header-name`。同时把 `-t` 校验接进 CI（本地已有 `/tmp/m`，见文末建议）。

### P2 naming 的双字母国别码裸匹配造成大面积误判，且去重算法会生成重复 tag

- 位置：`src/render/naming.ts:3-32`（`FLAGS`）、`src/render/naming.ts:50-61`（`used` 映射）
- 现象：
  1. `hk/tw/jp/us/uk/id/it/in/de/fr/...` 这些两字母码没有词边界，任何包含该子串的英文单词都会命中，而且**列表顺序决定误判结果**（`us` 在 `russia` 里、`in` 在 `china` 里、`de` 在 `sweden` 里、`it` 在 `unit` 里）。
  2. 去重只记录"加后缀前"的 tag：`used.set(tag, ...)` 之后才拼 `${seen+1}`，导致"生成的 X 2"与"真实存在的 X 2"撞车，输出重复 tag。
- 证据：
  ```
  $ node /tmp/rev2/naming.mjs
  russia→🇺🇸(/us/)  britain→🇮🇳(/in/)  china→🇮🇳(/in/，优先于 ch 瑞士)  sweden→🇩🇪(/de/)
  austria→🇺🇸(/us/)  estonia→🇪🇸(/es/)  idle-1→🇮🇩(/id/)  unit-test→🇮🇹(/it/)
  --- duplicate handling ---
  [ 'X', 'X', 'X 2' ]        -> [ 'X', 'X 2', 'X 2' ]     # 重复 tag，下游会报 duplicate name
  [ 'Y','Y','Y','Y 2','Y 2' ]-> [ 'Y','Y 2','Y 3','Y 2','Y 2 2' ]
  ```
- 建议修复：两字母码改成词边界/独立 token 匹配（`(^|[^a-z])(us|uk|id)(?![a-z])`）并只作为"低置信度"兜底放在中文关键词之后；去重改为"先算出最终名，再查 `Set` 循环递增"，并额外校验结果不与任何既有 tag 冲突。

### P2 mihomo ss 插件裸标志位被丢弃，`v2ray-plugin` 静默降级为明文

- 位置：`src/render/mihomo.ts:48-56`（`ssPluginOpts`）、`src/render/mihomo.ts:99-102`
- 现象：`ssPluginOpts` 只解析 `k=v`，遇到 `;` 分隔的裸标志（`tls`、`mux`）因 `indexOf('=') === -1` 直接 `continue` 丢弃。`v2ray-plugin` 的 `tls` 是布尔开关，丢掉后插件走 ws 明文——`-t` 不报错，属于最危险的一类静默降级。
- 证据：
  ```
  # 输入 plugin_opts = "mode=websocket;host=a.com;path=/x;tls"
  $ node /tmp/rev2/ssplugin.mjs && /tmp/m -t -d /tmp -f /tmp/rev2/mihomo-v2plugin.yaml
    plugin: v2ray-plugin
    plugin-opts:
      mode: websocket
      host: a.com
      path: /x          # tls 消失
  configuration file ... test is successful   ← 校验通过但语义已错
  ```
- 建议修复：裸标志解析成 `true` 并做类型归一（`tls`→布尔、`mux`→布尔、`mode`/`host`/`path`→字符串），必要时按插件白名单映射，未知键直接报错而不是丢掉。

### P2 客户端渲染硬编码 vmess 加密方式，QuanX 还输出重复 `obfs` 键导致 ws 被覆盖

- 位置：`src/render/clients.ts:122-133`（quanx vmess）、`src/render/clients.ts:189-202`（loon vmess）
- 现象：QuanX 固定 `method=chacha20-poly1305`、Loon 固定 `aes-128-gcm` 且 `alterId=0`，完全忽略 `node.security`/`node.alter_id`；节点若是 `security=none` 或 `alterId=64` 就会连不上。且 ws+tls 同时存在时先 push `obfs=ws` 再 push `obfs=over-tls`，同一个键出现两次。
- 证据：
  ```
  $ node /tmp/rev2/qx.mjs            # corpus 第 1 条 = vmess + ws + tls
  vmess=1.2.3.4:443, method=chacha20-poly1305, password=1111..., obfs=ws, obfs-uri=/ws,
    obfs-host=a.com, obfs=over-tls, obfs-host=a.com, tls-verification=true, fast-open=false, tag=HK
  #   ^ 硬编码   ^ obfs 重复   ^ obfs-host 重复；supportedCount: surge19 quanx14 loon14 qtl8 / 20
  ```
- 建议修复：`method`/`alterId` 取自 `node.security`/`node.alter_id`（缺省才回落）；ws+tls 场景只输出一次 `obfs=wss` 并单次 `obfs-host`；`supportedCount` 目前把"渲染成功"等同于"能连通"，建议区分"渲染成功/字段降级"。

### P2 分组解析的两处静默降级：fallback 硬编码 `DIRECT`，默认模板的 `default` 指向非候选

- 位置：`src/render/singbox.ts:106`、`src/render/defaults.ts:17-25`
- 现象：(a) 分组解析为空时写死 `[directItem?.tag ?? 'DIRECT']`，模板里没有 direct outbound 时产出的配置被内核拒绝（`-t` 直接 FATAL）；(b) `DEFAULT_SINGBOX` 的 selector `PROXY` 只有 `outbounds:['{all}']`，却写 `default:'AUTO'`——`{all}` 只展开节点桶，`AUTO` 并不在候选列表里，`-t` 不报错但选择器默认项悬空、用户也无法切到 AUTO。
- 证据：
  ```
  $ /tmp/sing-box-1.14.6-darwin-arm64/sing-box check -c /tmp/rev2/sb-nodirect.json
  FATAL dependency[DIRECT] not found for outbound[P]

  # DEFAULT_SINGBOX 产物
  $ node -e "...sb-1.15.json..."
  1.15 PROXY 候选含 AUTO: false     # 但 default 是 "AUTO"
  ```
- 建议修复：fallback 改为"取模板里任意可用出口（direct > selector > 第一条）"，取不到就把该分组剔除并告警；`DEFAULT_SINGBOX` 的 `PROXY.outbounds` 显式写成 `['AUTO','{all}']`（模板本就支持字面量项），并给 `default` 加"必须 ∈ 候选列表"的断言。

### P3 version.ts 静默回落与死条目：未知版本被当成 1.15，mihomo 完全忽略版本

- 位置：`src/render/version.ts:23-38`、`src/render/mihomo.ts:200-201`（`void version`）
- 现象：`parseVersion` 一旦正则匹配不到表内键就回落 `'1.15'`，于是 `1.9.0`/`1.10`/`2.0`/`abc` 全部被当成最新版 1.15 渲染——给旧内核发的是一份新格式配置。`TYPE_MIN` 里 `shadowtls:'1.11'` 低于表内最低键，永远不会过滤（死条目）；`isTypeSupported` 用 `Number('1.11')` 浮点比较，未来出现 `1.9`/`1.20` 这类键时会判错。mihomo 侧则 `void version`，任何版本差异（如 anytls 需 mihomo≥1.19）都不做能力判断。
- 证据：
  ```
  $ node /tmp/rev2/qx.mjs
  "1.9.0" -> 1.15    "1.10" -> 1.15    "2.0" -> 1.15    "abc" -> 1.15   "1.11.15" -> 1.11
  $ grep -n "void version" src/render/mihomo.ts   →  201:  void version;
  # 真实二进制确认 anytls 的能力分叉确实存在：
  $ sing-box-1.11.15 check -c any.json → FATAL outbounds[0]: unknown outbound type: anytls
  $ sing-box-1.14.6  check -c any.json → 通过
  ```
- 建议修复：未知/过低版本应报错或显式标注 `unknown`（不要冒充 1.15）；`TYPE_MIN` 改成按 (major,minor) 数值对比较并删掉无效条目；mihomo 侧补一张最小能力表（至少 anytls / hysteria2 obfs / tuic）。

### P3 渲染测试只覆盖 5 条 happy path，弱断言正好放过了上面的 P0/P1

- 位置：`tests/render.test.ts:19-83`
- 现象：全部用例都用 `tests/corpus.txt` 这一份"干净"数据：没有含空格/逗号/`#`/换行的节点名、没有 `plugin_opts` 裸标志、没有 `httpupgrade`/`quic` 传输、没有 1.11 目标版本、没有 YAML 往返校验。`mihomo 输出可序列化且节点数匹配` 只断言 `proxies.length === nodes.length`，因此"HK 2 成为孤儿节点"这类真问题被放过；5 个客户端格式一个都没有用真实客户端/官方语法校验（本地确实拿不到 Surge/Loon，但至少应做行数与字段快照）。
- 证据：
  ```
  $ node -e "..."   # 同一份 corpus 跑现有断言全部通过，但
  proxies: 20 reachable: 19 orphaned: [ 'HK 2' ]     # 现有断言看不见
  $ node --test tests/render.test.ts   # 6 passed（改动前基线）
  ```
- 建议修复：新增三组用例——(1) 恶意命名（`,`/`#`/`"`/`\n`/`1e5`）走 clients 与 yaml 的往返断言；(2) 每个生成产物落盘后调用本地二进制（`mihomo -t`、`sing-box check` 1.11 与 1.14 各一次）作为集成测试；(3) 断言"每个 proxy 至少被一个分组引用"以及"文件内无重复 name"。

---

## 整体评价

渲染层骨架清晰（占位符 `{group}` 展开、`for` 分桶、按版本过滤类型、wireguard→endpoints 迁移这几块都做对了），方向与 CF-Workers-SUB 一致，且用真实二进制校验时主干路径（sing-box 1.14.6 / mihomo 1.19.34）都能通过。
但"能通过 `-t`"和"语义正确"之间存在大量缺口：YAML 转义与 mihomo 分组改名这两处是**只要订阅里出现常见的 `#1` 命名或同名节点就会炸**的 P0/P1；而 transport/plugin/early-data 这类字段丢失则是最难发现的静默降级，用户只会觉得"某个节点连不上"。
建议优先修 P0/P1 五条（yaml 转义、mihomo 分组改名、dnsFormat 接线、filter types、客户端命名转义），并把 `mihomo -t` + 双版本 `sing-box check` 接进 `npm run parity`，否则后续每条协议改动都缺少回归保护。

**复现脚本**（本次审查用，全部在 `/tmp/rev2/`）：`gen.mjs`（生成各版本配置）、`yamlrt.mjs`（YAML 往返）、`clients.mjs`（恶意命名）、`naming.mjs`（emoji/去重）、`edge.mjs`（filter/fallback）、`tr.mjs`（传输层）、`ssplugin.mjs`（插件选项）。

---

# 第二轮：16:45 快照复核（rev-render，独立完成）

> 审查时 `src/` 正被其他成员并发修改（`yaml.ts` 16:42、`mihomo.ts`/`clients.ts`/`naming.ts` 16:43:54）。为保证可复现，本文所有结论都基于 **2026-12-01 16:45:21 的工作树快照**（副本 `/tmp/rv/snap/`），行号以该快照为准。
> 快照 sha256：`clients.ts 17456f4f`、`mihomo.ts efc66f70`、`naming.ts 0d2c4f51`、`singbox.ts 45dbcd56`、`version.ts 5a86e686`、`yaml.ts 26b763d2`、`defaults.ts 47f19fb0`、`pipeline.ts 91f5c7ca`、`tests/render.test.ts 3b3095c6`。
> 与上文（rev2-render，16:39）相比，`yaml`/`mihomo`/`clients`/`naming` 四文件已改动：**YAML 转义、mihomo 组名撞名 已修复**；**mihomo 跨组同名的修复引入新错误**，`clients.ts` 新增的 `safeName()` 与分组列表拼接不一致，形成新的 P1。

## 覆盖清单

| 范围 | 内容 |
|---|---|
| 代码 | `src/render/singbox.ts`（占位符/过滤/改名/wireguard endpoint/版本闸门）、`mihomo.ts`（协议字段/分组/版本）、`clients.ts`（Surge、Surfboard、QuanX、Loon、Quantumult 五种语法）、`naming.ts`、`version.ts`、`defaults.ts`、`yaml.ts`、`src/pipeline.ts`、`tests/render.test.ts`、`tests/corpus.txt` |
| 二进制校验 | sing-box `1.11.15` / `1.14.6` 的 `check`；mihomo `v1.19.34` 的 `-t -d /tmp/rv/mhome -f`；`node --test tests/render.test.ts`（6 passed） |
| 官方语法比对 | Surge Manual（`policies/hysteria2.html`、`tuic.html`、`vless.html`、`wireguard.html`，2026 版）；Loon 官方示例 `Loon0x00/LoonExampleConfig/Nodes/ExampleNodes.list`（更新日期 2026.09.11） |
| **未验证** | Quantumult X / Quantumult / Surfboard 官方语法页本次不可达（`web_fetch` ECONNRESET），仅按现有代码与常识判断，相关条目已标「未验证」；本机未安装任何 GUI 客户端（`findApps Surge/Loon/Quantumult/Surfboard` 均为空），故无真机校验 |
| 复现脚本 | `/tmp/rv/*.ts`（`gen2/sb3/sb4/m2/m3/y2/n2/probe*.py`），产物 `/tmp/rv/s2-*`、`s3-*`、`m2-*`、`m3-*` |

## 复核结论（对上文各条的复验）

- **仍存在**：yaml 之外的 `dnsFormat` 未接线（P0，见下）、`filter` 不支持 `types` 且空条件把组清空（P1）、`mihomo` 传输层 `h2-opts.host` 非数组（P1）、`ssPluginOpts` 裸标志丢弃（P2）、`naming` 去重撞车（P2）、QuanX/Loon vmess 硬编码 method（P2）、`DEFAULT_SINGBOX.default='AUTO'` 悬空（P2）、`parseVersion` 静默回落 1.15（P2）、测试只覆盖 happy path（P3）。
- **已修复**：`yaml.ts` 的 `#`/换行/布尔/数字转义（本轮用 11 个恶意名 + `mihomo -t` 复验通过）；`mihomo.ts` 的「原始 tag 比已改名 name」孤儿节点（改用 `finalName` 映射，corpus 20 条全部可达）。
- **严重度修正**：`singbox` 空组 fallback 硬编码 `DIRECT`（上文 P2）实测是 **FATAL、配置直接不可用**，本轮改判 **P0**；`parseVersion` 静默回落（上文 P3）会让 1.9/1.10 用户拿到新格式配置，本轮提到 P2。

---

## 本轮新增发现

### P0 mihomo 产出覆盖模板自带 `proxies`，引用它的分组让整份配置被拒

- 位置：`src/render/mihomo.ts:247`（`config.proxies = proxies`），分组解析在 `mihomo.ts:223-245`
- 现象：模板里用户自己写的代理（机场直连、私有 ss、`DIRECT` 之外的静态节点）在最后一行被整体替换掉，只剩本次抓取到的节点；而分组模板里对它的引用（`proxies: ['MYSTATIC', '{all}']`）原样保留 → 内核加载失败。sing-box 分支是 `[...templateOutbounds, ...allNodes]` 追加，行为不对称。
- 证据：
  ```
  模板 proxies: [{name: MYSTATIC, ...}]，groups={main:[n1]}
  $ node /tmp/rv/m3.ts && /tmp/m -t -d /tmp/rv/mhome -f /tmp/rv/m3-tplproxies.yaml
  proxies:            # MYSTATIC 消失
    - name: n1
  proxy-groups[0].proxies: [MYSTATIC, n1]
  level=error msg="proxy group[0]: P: 'MYSTATIC' not found"
  configuration file /tmp/rv/m3-tplproxies.yaml test failed
  ```
- 建议修复：改为 `config.proxies = [...(template.proxies ?? []), ...proxies]`，并把模板 proxies 的名字一起放进 `seen` 参与改名，避免与抓取节点撞名；分组解析阶段再校验每个成员 ∈ `proxies ∪ 组名`，否则删掉并告警。

### P0 mihomo 分组过滤后为空时输出 `proxies: []`，内核拒绝启动（sing-box 侧有 fallback，mihomo 没有）

- 位置：`src/render/mihomo.ts:243-245`
- 现象：组模板里 `filter` 把所有节点排除后（比如模板给 `AUTO` 写了 `action:'include', keywords:['香港']`，而本次订阅没有香港节点），`group.proxies` 被赋成空数组。mihomo 认为「`use` 或 `proxies` 二者必须有一个」，整份配置 `test failed`。sing-box 同场景有 `[directItem?.tag ?? 'DIRECT']` 兜底，mihomo 完全没有。
- 证据：
  ```
  组模板：[{name:'PROXY', type:'select', proxies:['{all}'], filter:[{action:'include', keywords:['zzz']}]}]
  $ node /tmp/rv/m2.ts && /tmp/m -t -d /tmp/rv/mhome -f /tmp/rv/m2-empty.yaml
  proxy-groups:
    - name: PROXY
      proxies: []
  level=error msg="proxy group[0]: PROXY: `use` or `proxies` missing"
  configuration file /tmp/rv/m2-empty.yaml test failed
  ```
- 建议修复：`resolved.length === 0` 时（a）若模板存在 `DIRECT`/`REJECT` 或 `type:'select'` 的其他组，用其名字兜底；（b）否则删掉该组并同步把引用它的规则改写为 `DIRECT`；（c）空组一律记一条 `x-subkit-warn` 响应头，不要让用户拿到一份打不开的配置。

### P0 mihomo：`ss` + `v2ray-plugin` 的 `tls` 被写成字符串 `"true"`，内核整份拒收（每份配置都含该节点即全废）

- 位置：`src/render/mihomo.ts:99-102`（`plugin-opts = ssPluginOpts(...)`）与 `mihomo.ts:48-56`（不区分类型，全部落成字符串）
- 现象：分享链接 `plugin=v2ray-plugin;...;tls=true` 经 `ssPluginOpts` 变成 `{"tls": "true"}`，`toYaml` 又因为 `"true"` 命中布尔样式而加引号，于是 mihomo 拿到 `string`，而 `plugin-opts.tls` 是 `bool` → 单节点初始化失败即整份配置失败。这与上文「裸标志 `;tls` 被丢弃」是同一处代码的两个方向：一个是静默降级，一个是硬失败。
- 证据：
  ```
  输入 plugin_opts = "mode=websocket;host=a.com;path=/;tls=true"
  $ node /tmp/rv/gen2.ts  # 走 toMihomoProxy + toYaml
    plugin: v2ray-plugin
    plugin-opts: {mode: websocket, host: a.com, path: /, tls: "true"}
  $ /tmp/m -t -d /tmp/rv/mhome -f /tmp/rv/ssplugin.yaml
  level=error msg="proxy 0: ss 1.1.1.1:8388 initialize v2ray-plugin error: 'tls' expected type 'bool', got unconvertible type 'string'"
  configuration file /tmp/rv/ssplugin.yaml test failed
  # 对照组（同输入但裸标志 `;tls`）：tls 字段整个消失，-t 通过但语义错（明文 ws）
  ```
- 建议修复：按插件白名单做类型归一（`v2ray-plugin`：`mode/host/path` string，`tls/mux` bool，`mux` 数值；`obfs`：`mode/host` string），裸标志 → `true`；未知键要么丢弃要么告警，绝不透传字符串。

### P0 sing-box：目标 1.11 仍然输出 typed DNS，1.11 直接拒收（`dnsFormat` 至今未接线）

- 位置：`src/render/version.ts:9-15`（能力表声明 1.11 = legacy）、`src/render/singbox.ts:53-56`（`cap` 只用了 `wireguardEndpoint`）、`src/render/defaults.ts:3-6`（默认模板写死 `{type:'local'}`）
- 现象：与上文 P1 同一条根因，本轮在 16:45 快照上复验**未修**，并按「生成非法配置」定为 P0：UI 明确提供 1.11 下拉项（`README` 「版本兼容」表也承诺 1.11 用 legacy），实际产物 1.11 打不开。`capability.tunAddressField` 同样是死字段。
- 证据：
  ```
  $ node /tmp/rv/sb3.ts     # DEFAULT_SINGBOX + corpus，version=1.11/1.12/1.15
  $ /tmp/sing-box-1.11.15-darwin-arm64/sing-box check -c /tmp/rv/s3-1.11.json
  FATAL[0000] decode config at /tmp/rv/s3-1.11.json: dns.servers[0].type: json: unknown field "type"
  $ /tmp/sing-box-1.14.6-darwin-arm64/sing-box check -c /tmp/rv/s3-1.11.json   → 通过
  # 手改 legacy（{tag,address:'local'}）后反转：
  $ sing-box-1.11.15 check sb-1.11-legacy.json → 通过
  $ sing-box-1.14.6  check sb-1.11-legacy.json → FATAL legacy DNS server formats ... removed in sing-box 1.14.0
  ```
- 建议修复：`buildSingbox` 里按 `cap.dnsFormat` 做双向迁移（typed `{type:'local'}` ↔ legacy `{address:'local'}`，并处理 `udp/tls/quic/h3` 等类型与 `detour` 的映射）；迁移函数单独导出并加「1.11 产物必须能被 1.11 校验」的集成测试。若短期不实现，至少把 1.11 从版本下拉里去掉。

### P0 sing-box：分组被过滤空且模板无 `direct` 出口时，fallback 硬编码 `DIRECT` 生成不可用配置

- 位置：`src/render/singbox.ts:106`（`resolved.length > 0 ? resolved : [String(directItem?.tag ?? 'DIRECT')]`）
- 现象：模板只要没定义 `type:'direct'`（极简模板常见），任何把分组清空的 filter（包括上文那条「空 keywords 的 exclude 反转」）都会写出一个指向不存在标签的 selector。上文本条判 P2，实测内核 `FATAL`、配置完全不可用，故本轮判 P0。
- 证据：
  ```
  $ node /tmp/rv/sb2.ts   # 模板只有 selector + filter:include ['zzz']
  $ /tmp/sing-box-1.14.6-darwin-arm64/sing-box check -c /tmp/rv/sbA.json
  FATAL[0000] dependency[DIRECT] not found for outbound[PROXY]
  ```
- 建议修复：兜底顺序「模板里的 direct → REJECT/block → 任一 selector/urltest → 剔除该分组并告警」；`{all}` 展开为空属于正常业务场景（订阅里真没有节点），必须优雅降级而不是赌模板里有 DIRECT。

### P1 mihomo 跨分组的同名节点：`finalName` 以 tag 为键被后写覆盖，两个组都指向同一个节点，另一个成孤儿

- 位置：`src/render/mihomo.ts:206`（`finalName = new Map<string,string>()`）、`219`（`finalName.set(String(node.tag), name)`）、`235-237`（按 `node.tag` 查表）
- 现象：上文修复了「一个组内重名被挤出」的问题，但映射的键是**原始 tag**：两个分组里各有 `tag='X'` 时，第二次 `set` 覆盖第一次，于是 `{g1}` 与 `{g2}` 都解析到 `X 2`（g2 的服务器），`X`（g1 的服务器）留在 `proxies:` 里没有任何组引用。配置 `-t` 通过，属于「校验通过但选到错误服务器」的静默错误。
- 证据：
  ```
  groups={g1:[X@1.1.1.1], g2:[X@2.2.2.2]}
  $ node /tmp/rv/m2.ts && cat /tmp/rv/m2-cross.yaml
  proxy-groups: [ {G1, proxies:["X 2"]}, {G2, proxies:["X 2"]} ]
  proxies:      [ X(1.1.1.1), "X 2"(2.2.2.2) ]      # X 无人引用
  $ /tmp/m -t -d /tmp/rv/mhome -f /tmp/rv/m2-cross.yaml   → test is successful（错得很安静）
  ```
- 建议修复：映射键用「节点对象身份」而非 tag（`Map<ProxyNode, string>`，或在分组解析时就地复用 `proxies` 里同一遍历序的 `proxy.name`）；顺便断言「每个 proxy 至少被一个组引用」。

### P1 客户端五种格式：节点行用 `safeName()` 清洗、分组列表仍用原始 tag，名字不一致导致分组引用不存在的策略

- 位置：`src/render/clients.ts:325`（`names.push(n(node.tag))`）与 `19`/`182`/`269`（节点行 `const tag = safeName(node.tag)`）
- 现象：16:43 新增的 `safeName` 只作用在节点行，`build()` 收集分组名单时用的还是原 tag。名字含 `,`/`;`/`#` 时，`[Proxy]` 里是 `a b = ss, ...`，`[Proxy Group]` 里是 `PROXY = select, a,b, ...` → 组里引用了两个不存在的策略（`a` 和 `b`），Surge/Loon 会报 policy 不存在或静默丢成员。这属于本次改动引入的**回归**。
- 证据：
  ```
  tags = ['a,b', 'c;d e', 'dup', 'dup']，toSurge/toLoon/toQuantumult
  $ node /tmp/rv/gen2.ts && cat /tmp/rv/s2-surge-weird.txt
  [Proxy]
  a b = ss, 1.1.1.1, 8388, encrypt-method=aes-256-gcm, password=p
  c d e = ss, 2.2.2.2, 8388, ...
  [Proxy Group]
  PROXY = select, a,b, c;d e, dup, dup        ← 与 [Proxy] 对不上，且 dup 重复两次
  ```
- 建议修复：`build()` 里 `names.push(safeName(node.tag))`（或直接 `fn()` 返回 `{line,name}`），并统一做去重；`quoteName()`（`clients.ts:7`，目前**定义了但全仓未调用**）要么用起来，要么删掉。

### P1 Quantumult X 完全不处理节点名：逗号/分号直接切碎 `[server_local]` 与 `[policy]`

- 位置：`src/render/clients.ts:116`（`const tag = n(node.tag)`）、`123`/`150`/`165`/`173`（`tag=` 参数）
- 现象：`quanxProxy` 没有采用新增的 `safeName`，`tag=a,b` 里的逗号是 QuanX 的字段分隔符，`tag=c;d e` 的分号也可能被当分隔/注释 → 该节点后续字段被误读，且 `[policy] static=PROXY, a,b, ...` 同样被切碎。QuanX 语法细节（分号是否分隔符）**未验证**，但逗号切断是确定的。
- 证据：
  ```
  $ cat /tmp/rv/s2-quanx-weird.txt
  [server_local]
  shadowsocks=1.1.1.1:8388, method=aes-256-gcm, password=p, tag=a,b
  shadowsocks=2.2.2.2:8388, method=aes-256-gcm, password=p, tag=c;d e
  [policy]
  static=PROXY, a,b, c;d e, dup, dup
  ```
- 建议修复：QuanX 侧同样走 `safeName`（并去掉 `=`、`"`），或对 `tag=`/`password=` 使用引号（QuanX 对 `tag` 是否支持引号**未验证**，稳妥做法是清洗字符）。

### P1 Loon REALITY 参数名错：应为 `public-key` / `short-id`，代码输出 `reality-public-key` / `reality-short-id`

- 位置：`src/render/clients.ts:215-219`
- 现象：`reality-public-key` 是 **Surge** 的参数名；Loon 官方示例（`ExampleNodes.list` 的 `vlessReality` / `anytlsReality` 段）用的是 `public-key=...` 与 `short-id=...`。按当前输出，Loon 会把这两个未知参数忽略，节点退化成「普通 TLS + `flow=xtls-rprx-vision`」→ 握手必然失败（vision 需要 REALITY 或 TLS1.3，且服务端要求 REALITY 认证）。
- 证据：
  ```
  $ node /tmp/rv/q2.ts
  REALITY = VLESS,5.6.7.8,8443,"...",transport=tcp,reality-public-key=rPMA3e...,reality-short-id=abcd,sni=www.apple.com,over-tls=true,flow=xtls-rprx-vision
  # Loon 官方（https://raw.githubusercontent.com/Loon0x00/LoonExampleConfig/master/Nodes/ExampleNodes.list）
  # VLESS Vision + Reality：public-key=服务端 Reality 公钥（Base64URL），short-id=服务端配置的十六进制标识，sni=...
  vlessReality = VLESS,example.com,443,"...",transport=tcp,flow=xtls-rprx-vision,over-tls=true,public-key="...",short-id=0123456789abcdef,sni=www.apple.com,...
  ```
- 建议修复：Loon 分支改用 `public-key=` / `short-id=`；Surge 分支保持 `reality-public-key=` / `reality-short-id=`。两者不要共用一份字段名。

### P1 Surge / Surfboard Hysteria2 丢 Salamander 混淆，开了 obfs 的服务端连不上

- 位置：`src/render/clients.ts:62-68`
- 现象：`hysteria2` 分支只输出 `password/sni/skip-cert-verify/download-bandwidth`，`node.obfs.password` 完全没有落盘。同时 `Surge` 的字段名是 `salamander-password`（Surge Mac 6.4.3+），不是 `obfs`/`obfs-password`。corpus 里 `US` 节点就是 `obfs=salamander&obfs-password=x`，产物无该参数。
- 证据：
  ```
  $ node /tmp/rv/q2.ts
  US = hysteria2, 1.2.3.4, 443, password=pw, sni=a.com, download-bandwidth=100   ← 无 salamander-password
  # Surge Manual /policies/hysteria2.html：
  #   #### salamander-password Mac 6.4.3+  Optional. Enable Salamander obfuscation using the specified password.
  ```
- 建议修复：`if (node.obfs?.type === 'salamander' && node.obfs.password) parts.push('salamander-password=' + ...)`；`port-hopping`/`port-hopping-interval`（IR 里有端口跳跃信息时）一并映射。

### P1 Surge / Surfboard TUIC 用的是 v4 的 `token=`，但 tuic:// 分享链接是 v5，握手必失败

- 位置：`src/render/clients.ts:97-102`
- 现象：`tuic://uuid:password@...` 解析出的节点是 TUIC **v5**，而 Surge 的 `tuic` 关键字 + `token=` 表示 **TUIC v4**；v5 必须写 `tuic-v5, ..., uuid=..., password=...`。同时 `if (node.alpn)` 读的是顶层 `alpn`，而 IR 把 ALPN 放在 `tls.alpn`，所以 corpus 里 `alpn=h3` 也丢了（Surge TUIC 默认 h3 恰好掩盖，但自定义 ALPN 时会错）。
- 证据：
  ```
  $ node /tmp/rv/q2.ts
  KR   = tuic, 1.2.3.4, 443, token=pw, sni=a.com
  TUIC = tuic, 1.2.3.4, 443, token=pw2, sni=a.com
  # Surge Manual /policies/tuic.html：
  #   `tuic` — TUIC v4, which authenticates with a token.  `tuic-v5` — TUIC v5, which authenticates with a UUID and password pair.
  #   "The two versions are not interchangeable."
  Proxy-TUIC-v5 = tuic-v5, 192.168.20.6, 443, uuid=..., password=pwd, alpn=h3
  ```
- 建议修复：默认输出 `tuic-v5, <host>, <port>, uuid=<uuid>, password=<password>`，仅当节点确实只有 token 时才用 `tuic, token=`；`alpn` 从 `node.tls?.alpn` 取。

### P1 Surge / Surfboard 的 VLESS gRPC 传输被丢弃，节点退化成 RAW 直连

- 位置：`src/render/clients.ts:80-96`（只有 `ws` 分支，没有 `grpc`）
- 现象：corpus 的 `GRPC` 节点是 `type=grpc&serviceName=svc`，Surge 行里只剩 `tls=true, sni=g.com`，服务端期望 HTTP/2 gRPC 流 → 连不上。Surge 官方 VLESS 文档明确给出 `grpc=true, grpc-service-name=...`（且要求 TLS 或 REALITY）。vmess/trojan 的 gRPC 分支同样缺失（Surge vmess 是否支持 gRPC **未验证**）。
- 证据：
  ```
  $ node /tmp/rv/q2.ts
  GRPC = vless, 9.9.9.9, 443, username=33333333-..., tls=true, sni=g.com      ← 无 grpc=true
  # Surge Manual /policies/vless.html：
  Proxy-gRPC = vless, example.com, 443, username=..., grpc=true, grpc-service-name=mygrpc, tls=true
  ```
- 建议修复：`transport.type === 'grpc'` → `parts.push('grpc=true', 'grpc-service-name=' + service_name)`；`httpupgrade` → `ws=true, ws-http-upgrade=true`；`quic` 明确不支持则返回 `null`（宁可不输出也不要降级）。

### P1 Surfboard 的 WireGuard 只有策略行、没有 `[WireGuard]` 段落，section-name 悬空

- 位置：`src/render/clients.ts:330-345`（surfboard 分支）与 `326`/`371-380`（`sections` 只在最后一个 return 里追加）
- 现象：`surfboardProxy = surgeProxy`，所以 `[Proxy]` 里有 `WG = wireguard, section-name=WG`，但 `build()` 的 surfboard 分支从不输出 `sections`，配置里没有任何 `[WireGuard WG]`。`supportedCount` 也把这条算作「支持」（20 条里 19 条），响应头 `x-subkit-nodes` 虚高。Surfboard 是否支持 wireguard 策略**未验证**（官方文档不可达），但当前产物一定缺段。
- 证据：
  ```
  $ grep -n "WireGuard\|WG" /tmp/rv/s2-surfboard.txt
  23:WG = wireguard, section-name=WG
  27:PROXY = select, HK, ..., WG, SK, HK
  # 全文无 "[WireGuard WG]"；对比 surge 产物第 22-27 行有完整段落
  $ node -e "...supportedCount..." → surfboard 19 / 20
  ```
- 建议修复：surfboard 分支与 surge 共用 `sections` 追加逻辑（若 Surfboard 不支持，就让 `surfboardProxy` 对 wireguard 返回 `null`，并同步修正 `supportedCount` 与 README 的支持表）。

### P1 纯 `http://` 代理被渲染成 TLS 代理（`https` / `tls: true`），必然握手失败

- 位置：`src/render/clients.ts:71-77`（`s?.enabled ? 'https' : 'http'`）、`src/render/mihomo.ts:31-36`（`tlsToMihomo` 无条件采信 IR）；根因在 `src/parsers/http.ts:20` 与 `src/parsers/https.ts:22`（两者都无条件 `tls:{enabled:true, insecure:true}`）
- 现象：`http://MS4yLjMuNDo4MDgw#HK` 这种明文 HTTP 代理被解析成「启用 TLS + 跳过证书校验」，渲染层照抄：Surge 出 `https`、mihomo 出 `tls: true, skip-cert-verify: true`。明文服务端收到 TLS ClientHello → 直接失败。渲染层没有「协议-传输一致性」的自检，所以这类上游错误会原样放大到五种格式。
- 证据：
  ```
  $ node /tmp/rv/gen2.ts && grep -n "= https" /tmp/rv/s2-surge.txt
  HK = https, 1.2.3.4, 8080
  $ cat /tmp/rv/m2-http.yaml | sed -n 10,16p
  - name: H
    type: http
    server: "1.1.1.1"
    port: 8080
    tls: true
    skip-cert-verify: true      # 明文 http 节点
  $ /tmp/m -t ... → test is successful（内核不报错，只是连不上）
  ```
- 建议修复：`http` 方案不设置 `tls`（只 `https://` 方案设置），`insecure` 只从 `insecure=1/allowInsecure=1` 取；渲染层对 `type==='http' && tls.enabled && tls.insecure` 这类组合记告警，便于发现上游解析错误。

### P1 Loon Shadowsocks 的 simple-obfs 被丢弃，开了 obfs 的节点连不上

- 位置：`src/render/clients.ts:189-190`
- 现象：Loon 分支对 `shadowsocks` 只输出 `method`/`password`，`plugin==='obfs-local'` 的 `mode`/`host` 完全不落盘。Loon 官方示例的写法是 `obfs-name=http, obfs-host=..., obfs-uri=...`（注意不是 Surge 的 `obfs=`）。corpus 的 `SSO` 节点产物里没有任何 obfs 参数。
- 证据：
  ```
  $ node /tmp/rv/q2.ts
  SSO = Shadowsocks,1.2.3.4,8388,aes-256-gcm,"pass1"        ← 无 obfs-name/obfs-host
  # Loon 官方：ssObfs1 = Shadowsocks,example.com,80,aes-128-gcm,"password",obfs-name=http,obfs-host=www.microsoft.com,obfs-uri=/,fast-open=true,udp=true
  ```
- 建议修复：Loon 侧解析 `plugin_opts` 的 `obfs`/`obfs-host`，映射成 `obfs-name`/`obfs-host`（`obfs-uri` 可选）；Surge 侧维持 `obfs=`/`obfs-host=`（Surge 语法正确，实测产物与官方一致）。

### P2 占位符只认 `{all}` 与「字面组键」，`{group}` 或多打一个字都静默退化成 DIRECT

- 位置：`src/render/singbox.ts:86-106`（`key === 'all' ? Object.keys(resolvedGroups) : [key]`）、`src/render/mihomo.ts:229-238`（同构）
- 现象：`{group}` 不是「当前分组」的别名，而是「名字叫 group 的分组」；查不到就落到 fallback `DIRECT`，且被排除的节点仍然写进 `outbounds`（成为永远选不到的孤儿）。用户只会看到「订阅生成成功但只有直连」。上文把它描述成「`{group}` 展开做了」，实测并非如此。
- 证据：
  ```
  $ node /tmp/rv/sb4.ts      # groups={main:[n1]}
  all  ["n1"]
  group ["DIRECT"]        ← {group}
  main  ["n1"]
  typo  ["DIRECT"]        ← {mian}
  ```
- 建议修复：显式支持 `{group}`（= 当前分组键，`pipeline.ts:43-46` 里就是唯一的 `group`）与 `{all}`；未知占位符不要静默兜底，抛错/记 `x-subkit-warn`；解析不到任何分组的占位符直接从模板里剔除。

### P2 naming 去重仍会产出重复名（"A / A 2 / A 2"），下游按重复名报错或丢节点

- 位置：`src/render/naming.ts:58-61`
- 现象：去重只记「加后缀前」的 tag：`used.set(tag, seen+1)` 之后才拼 `${seen+1}`，所以「生成的 `A 2`」与「真实存在的 `A 2`」相撞；`naming` 之后 `clients.ts` 不做二次去重（`build()` 也没有），而 mihomo 侧虽会再改名，但分组是按 `naming` 后的 tag 生成的 → 组内成员找不到。
- 证据：
  ```
  $ node /tmp/rv/n2.ts
  dup:  A | A 2 | A 2
  dup2: A | A 2 | A 2
  tags=HK,HK,'HK 2' (emoji) → ["🇭🇰 HK","🇭🇰 HK 2","🇭🇰 HK 2"]
  ```
- 建议修复：先算最终名再查 `Set` 循环递增（`while (final.has(candidate)) candidate = base + ' ' + (++k)`），并把「已存在的同名」也算进去；函数末尾断言 `new Set(tags).size === tags.length`。

### P2 naming 双字母国别码仍误判普通词（`my node`→🇲🇾、`China CH`→🇨🇭），且缺 CN 规则

- 位置：`src/render/naming.ts:3-32`
- 现象：16:43 把双字母码改成 `\bxx\b` 后，`us/in/au` 类的子串误判已修（`Australia`→🇦🇺、`Finland`/`Server-01` 不再上旗），但词边界挡不住这些情况：`\bmy\b` 命中英文单词 "my"；`\bch\b` 把「China CH」判成瑞士；`\bin\b`/`\bit\b`/`\bde\b` 同样会命中独立单词；并且**表内没有中国/CN 规则**，`\bch\b`（瑞士）会先于任何中文「中国」匹配命中。
- 证据：
  ```
  $ node /tmp/rv/n2.ts
  ["🇭🇰 HK","🇭🇰 HK 2","🇭🇰 HK 2","🇦🇺 Australia","Austria","Server-01","Finland",
   "🇲🇾 my node","🇺🇸 US","🇷🇺 Russia","🇺🇸 Node-us-1","🇨🇭 China CH","🇸🇪 Sweden SE",
   "🇯🇵 Japan JP","🇸🇬 Singapore SG 01","🇮🇳 印度 IN 1","🇺🇸 United States"]
  ```
- 建议修复：中文关键词优先、双字母码只作为「独立 token 且高置信度上下文」兜底（如 `\b(HK|JP|SG)\b` 之外要求 `^\W*` 或与 `01`/`IEPL`/`直连` 等词共现）；补 CN/中国规则并放在 CH 之前；对纯 ASCII 双字母码只匹配全大写。

### P2 YAML 控制字符仍未转义（`\x01` 等），整份配置被内核拒收

- 位置：`src/render/yaml.ts:4`（`NEEDS_QUOTE` 只覆盖 `\s`，不含其它 C0 控制字符）、`yaml.ts:10`
- 现象：`\s` 覆盖空格/`\t`/`\n`，但 `\x00`–`\x08`、`\x0b`、`\x0c`、`\x0e`–`\x1f` 不在其中，会原样写进裸标量 → YAML 语法错误。订阅名里出现控制字符的概率不高，但一旦出现就是整份配置打不开。
- 证据：
  ```
  tag = "a\x01b"
  $ node /tmp/rv/m3.ts && /tmp/m -t -d /tmp/rv/mhome -f /tmp/rv/m3-ctrl.yaml
  proxies: [ {name: a^Ab, ...} ]
  level=error msg="yaml: control characters are not allowed"
  ```
- 建议修复：`scalar()` 的白名单思路反过来——只有 `/^[A-Za-z_][A-Za-z0-9_.\/-]*$/` 且不在布尔/数字样式里才走裸值，其余一律 `JSON.stringify`；这同时能一劳永逸覆盖后续新增的边界字符。

### P2 `keepFilter` 打开时把自定义 `filter` 留在 outbound 里，内核按未知字段拒收

- 位置：`src/render/singbox.ts:107`（`if (!options.keepFilter) delete group.filter`）、`12-15`（`keepFilter?: boolean`）
- 现象：`filter` 是本项目自定义的模板字段，sing-box 的 outbound 结构里没有它。`keepFilter: true` 时它被原样留在输出里 → `decode config ... unknown field "filter"`。目前调用方（`pipeline.ts`、`router.ts`）都没传这个参数，属「开关一打开就炸」的死开关。
- 证据：
  ```
  $ node /tmp/rv/sb2.ts     # buildSingbox(..., {version:'1.14', keepFilter:true})
  $ /tmp/sing-box-1.14.6-darwin-arm64/sing-box check -c /tmp/rv/sbC.json
  FATAL[0000] decode config at /tmp/rv/sbC.json: outbounds[0].filter: json: unknown field "filter"
  ```
- 建议修复：删掉 `keepFilter`；若确实要保留「回写模板」的能力，把它做成独立函数（`applyFilters` 已在 `singbox.ts:27` 导出），不要混进产物。

### P2 mihomo 不参与版本能力判断（`void version`），旧内核会收到它不认识的协议

- 位置：`src/render/mihomo.ts:200-201`、`src/pipeline.ts:46-49`（`buildMihomo(...)` 连 `version` 都没传）
- 现象：`anytls` 需要较新的 mihomo（1.19.34 实测支持，旧版本不支持）、`hysteria2` 的 `obfs` 需要 1.18+，但 mihomo 分支对版本零判断；`version.ts` 能力表也只覆盖 sing-box。用户选了「旧内核」也照样拿到 anytls 段落，表现为「配置能加载但节点全红」或直接 unmarshal 失败。
- 证据：
  ```
  $ grep -n "void version" src/render/mihomo.ts   →  201:  void version;
  $ grep -n "buildMihomo" src/pipeline.ts         →  47:  const config = buildMihomo(input.mihomoTemplate ?? DEFAULT_MIHOMO_TEMPLATE, groups);
  # 本机只有 v1.19.34，旧版本行为未验证；anytls 在 sing-box 是 1.11 明确不支持（check 实测 unknown outbound type: anytls）
  ```
- 建议修复：给 mihomo 建最小能力表（`anytls`/`hysteria2.obfs`/`tuic` 的引入版本），`pipeline.build` 透传版本；`isTypeSupported` 拆成 per-core。

### P3 sing-box `dedupeTags` 是死代码，且传空 `reserved` 容易误导后来者

- 位置：`src/render/singbox.ts:37-51`、`76`（`dedupeTags(Object.values(resolvedGroups).flat(), new Set())`）
- 现象：分组改名（`63-75`）用的是一个跨组共享的 `used` 集合，已经保证了所有 tag 唯一，所以第 76 行传空 `reserved` 的 `dedupeTags` 永远不会触发改名——看起来像「最后一道去重」，实际是空转。真正需要它的是 mihomo 侧的跨组映射（见上文 P1）。
- 证据：
  ```
  # 20 条 corpus：改名在各分组循环内完成，dedupeTags 前后 tags 完全相同（dup.ts / gen.ts 输出对比）
  $ node /tmp/rv/sb3.ts && node -e "cfg=require('/tmp/rv/s3-1.15.json');tags=cfg.outbounds.map(o=>o.tag);console.log(tags.length,new Set(tags).size)"
  23 23
  ```
- 建议修复：删掉这次调用（或把它挪进 mihomo 的分组解析），并在注释里写明「唯一性由分组改名保证」。

### P3 渲染测试 6 条全 happy path，上面每一条 P0/P1 都能通过现有断言

- 位置：`tests/render.test.ts:19-83`
- 现象：`node --test tests/render.test.ts` 6 passed，但同时存在：1.11 DNS 非法、mihomo 空组、模板 proxies 被吞、ss 插件 tls 字符串、跨组同名错映射、五种客户端命名不一致。原因：断言只看字段形状（`includes('reality-public-key=PBK')`）与数量（`proxies.length === nodes.length`），从不落到「产物能否被内核加载」；`filter` 用例还依赖 corpus 里恰好有大写的 `US`（`keywords` 大小写敏感，`'us'` 匹配不到 `'US'`，这条语义也没测）。
- 证据：
  ```
  $ node --test tests/render.test.ts
  ℹ tests 6   ℹ pass 6   ℹ fail 0
  # 同一时刻：
  $ sing-box-1.11.15 check -c s3-1.11.json        → FATAL unknown field "type"
  $ mihomo -t -f m2-empty.yaml                    → `use` or `proxies` missing
  $ mihomo -t -f m3-tplproxies.yaml               → 'MYSTATIC' not found
  $ mihomo -t -f ssplugin.yaml                    → 'tls' expected type 'bool'
  ```
- 建议修复：三组新用例——(1)「产物过内核」：生成 `1.11/1.14` 两份 sing-box 与一份 mihomo 落盘后调本地二进制（`/tmp/m`、两个 `sing-box`），失败即 fail；(2)「恶意输入」：`,`/`;`/`#`/`"`/`\n`/`\x01`/`True`/`1e5` 走 `toYaml→yaml.parse` 往返 + 五种客户端行数/字段快照；(3)「引用完整性」：断言每个 proxy 至少被一个组引用、文件内无重复 name、每个 `section-name` 都有对应 `[WireGuard]` 段。

---

## 整体评价（第二轮）

渲染层的骨架和「用真实内核校验」的思路是对的：`{all}` 展开、`for` 分桶、按版本过滤类型、wireguard→endpoints 迁移、mihomo 组名去重这几处主干在我的复验里都能通过 1.14.6 / mihomo 1.19.34 的校验，`yaml.ts` 的转义在 16:42 修好后也确实扛住了 `#`/换行/布尔的恶意命名。

但**结构性问题还没解决**：渲染层对「产物是否自洽」几乎没有断言——分组可以引用不存在的 tag（sing-box fallback、mihomo 空组、模板 proxies 被吞、clients 名字不一致）、节点可以存在但无人引用（跨组同名）、字段可以静默降级（gRPC、obfs、REALITY 参数名）。这类问题全部能通过 `-t`/`check` 的一部分甚至全部，只在用户侧表现为「某个节点连不上」或「整份订阅打不开」。本轮五条 P0 里有四条属于这一类，且**三条是 16:42–16:44 修复动作带进来的新回归**（`safeName` 与分组列表不一致、`finalName` 以 tag 为键、`plugin-opts.tls` 字符串化）。

对客户端的判断还有一个方法论问题：Surge / Loon 的语法差异集中在**参数名与版本**上（`reality-public-key` vs `public-key`、`tuic` vs `tuic-v5`、`salamander-password`），而当前实现把五种格式写成五份相似的 switch，同一协议在 Surge 与 Loon 里共用常量，参数名一旦按其中一家写就必然错在另一家。建议把「协议 × 客户端」的字段映射抽成表（键为客户端 + 协议，值为 `{ fieldName, requiredWhen, transform }`），并对 Loon/Surge 各维护一份官方示例做黄金对照测试——这两份官方示例都是公开可拉的（本轮已用 `ExampleNodes.list` 与 Surge Manual 验证出 3 条 P1）。

**建议修复顺序**：①一条「产物自洽性校验器」（引用完整性 + 空组 + 重复名 + `section-name` 对应），先把它接进 `npm test`，它一次能挡住本轮 8 条问题；②按 `dnsFormat` 接线 sing-box 1.11，或直接下掉 1.11 选项；③mihomo 的 `proxies` 追加语义 + 空组兜底 + 插件类型归一；④clients 统一走 `safeName` 并把 Loon/Surge 参数名拆表；⑤命名与 YAML 的边角（去重循环、控制字符、CN 规则）。

**本轮复现产物**：`/tmp/rv/`（`snap/` 16:45 快照、`gen2.ts` 五格式输出、`sb3.ts`/`sb4.ts` 多版本 sing-box、`m2.ts`/`m3.ts` mihomo 边界、`n2.ts` 命名、`y2.ts` YAML 恶意名、`probe*.py` mihomo 字段探测矩阵、产物 `s2-*`/`s3-*`/`m2-*`/`m3-*`/`q3-*`）。

---

## 落盘前复验（16:58，当前工作树）

审查期间其他成员已提交 `7db8e26` / `56b1ae9` / `90f0dc7`，`singbox.ts`(16:48)、`naming.ts`(16:48)、`mihomo.ts`(16:53) 又改了一轮。为便于排期，我在**当前工作树**上把所有 P0/P1 重新跑了一遍（`/tmp/rv/cur/` 快照 + 同名脚本 `cur*.ts`）：

| 上文条目 | 现树状态 | 复验证据（命令 → 结果） |
|---|---|---|
| sing-box 1.11 DNS（P0） | ✅ 已修 | `adaptDns()` 已接线；`s3 → c-sb-1.11.json` 过 1.11 `check`、被 1.14 按 deprecation 拒绝（预期分叉） |
| sing-box 空组 fallback（P0） | ⚠️ 半修 | fallback 改成「direct → 任一其它 outbound」，但模板只有 1 个分组时仍产出 `outbounds: []`：`check -c c-sb-fallback.json` → `FATAL initialize outbound[0]: missing tags` |
| sing-box `filter`（P1 types / 空条件反转） | ✅ 已修 | `types:['vless']` → `["hk-02"]`；`keywords:[]`+`exclude` 不再清空 |
| sing-box `keywords` 大小写 | ❌ 仍在 | `keywords:['us']` 对 tag `US-01` → `["DIRECT"]`（fallback），应大小写无关 |
| mihomo 模板 `proxies` 被吞（P0） | ❌ 仍在 | `mihomo -t -f c-tplproxies.yaml` → `proxy group[0]: P: 'MYSTATIC' not found` |
| mihomo 空组 `proxies: []`（P0） | ❌ 仍在 | `mihomo -t -f c-empty.yaml` → `PROXY: \`use\` or \`proxies\` missing` |
| mihomo ss 插件 `tls` 字符串（P0） | ⚠️ 半修 | `tls=true` → `tls: true`（bool）✅；但裸标志 `;tls` 仍被丢弃（`plugin-opts` 里无 `tls`）→ 静默明文 ws，即上文 P2 仍在 |
| mihomo 跨组同名映射（P1） | ❌ 仍在 | `c-cross.yaml`：G1/G2 都 `["X 2"]`，`X`(1.1.1.1) 无人引用；`-t` 仍 success |
| YAML 控制字符（P2） | ❌ 仍在 | `mihomo -t -f c-ctrl.yaml` → `yaml: control characters are not allowed` |
| naming 去重撞车（P2） | ❌ 仍在 | `applyNaming(A,A,'A 2')` → `A | A 2 | A 2` |
| naming 双字母误判（P2） | ⚠️ 部分 | `my node`→🇲🇾、`China CH`→🇨🇭 仍在；`Australia/Finland/Server-01` 已正确 |
| clients.ts 全部 9 条（P1×6、P2×2） | ❌ 全部仍在 | 文件未改动（sha256 `17456f4f…`，mtime 16:43）：`safeName` 与分组列表不一致、QuanX 无清洗、Loon `reality-public-key`/缺 obfs、Surge `token=`(v4)/缺 salamander/缺 gRPC、Surfboard 缺 `[WireGuard]` 段、http→https |
| `{group}` 占位符（P2） | ❌ 仍在 | `singbox.ts:151` 仍是 `key === 'all' ? ... : [key]` |
| `keepFilter` 死开关（P2） | ❌ 仍在 | `singbox.ts:175` 未变，打开即 `unknown field "filter"` |
| `dedupeTags` 死代码（P3） | ❌ 仍在 | `singbox.ts:135` 仍传 `new Set()` |
| version.ts / mihomo 版本闸门（P2/P3） | ❌ 仍在 | `version.ts` 未改（`tailcat`、`shadowtls` 死条目、unknown→1.15）；`mihomo.ts` 仍 `void version` 且 `pipeline.ts:47` 不传版本 |
| tests/render.test.ts 覆盖（P3） | ❌ 仍在 | 未改动（`3b3095c6…`）；当前 6 条仍全绿，而 `c-empty`/`c-tplproxies`/`c-cross`/`c-ctrl` 四条产物分别失败或语义错 |

**给排期的结论**：P0 只剩 mihomo 三条（模板 proxies 追加语义、空组兜底、跨组同名映射键），P1 集中在 `clients.ts` 一个文件（一处 `safeName` 布线 + 四类参数名/参数缺失，按 Surge/Loon 官方文档可直接改），其余都是边界与整洁项。**建议把 `c-empty` / `c-tplproxies` / `c-cross` / `c-ctrl` 这四个最小复现直接固化成回归用例**——它们分别对应「空组」「模板合并」「同名映射」「YAML 控制字符」四类历史反复出问题的点，且都不依赖网络与客户端真机。
