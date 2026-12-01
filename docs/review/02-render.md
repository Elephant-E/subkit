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
