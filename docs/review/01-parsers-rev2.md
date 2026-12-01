# 解析层审查（rev2 · 独立复核 + 增量发现）

审查人：rev2-parsers（只读，未改动 `src/`，未执行 git/npm install）
环境：Node v26.8.2（type-strip 直跑 TS）、Python 3.9（参考实现 `~/Code/sing-box-subscribe/parsers/*.py`）

## 与本目录既有报告的边界

`docs/review/01-parsers.md`（440 行）已由并行运行的 `rev-parsers` 写完，覆盖 12 条 P0/P1/P2。为避免覆盖同事成果，**本文件不复述其结论**，只做两件事：

1. 对其 4 条高优结论做**独立复现**（换用例、换命令、并与 Python 逐条对撞），标注"确认/修正"；
2. 只写它**未覆盖**的 8 条（`vless flow`、`ss shadow-tls` 无兜底、`b64Decode` 双静默、`tuic` tag 不解码、query 键大小写、scheme 大小写、vless uuid 取尾冒号、`firstInt` 语义外溢）。

所有证据命令均可在仓库根目录直接复现（除标注 `/tmp/tN.mjs` 的探针脚本，其内容即下方用例数组）。

## 一、对既有结论的独立复核

| 既有结论 | 我的复核 | 判定 |
| --- | --- | --- |
| vmess `?query` 形式全丢（其 P1） | 换 4 条用例，全部 `[]`；`new URL(...).pathname === ""` | **确认** |
| `unquote` 孤立 `%` 丢整行（其 P1） | `trojan://pw@1.2.3.4:443#100%` → `[]`；Python → `tag:"100%"` | **确认**（且 vless 同款用例存活） |
| ss IPv6 未 `stripBrackets`（其 P2） | `server:"[2001:db8::1]"`；vless/trojan/socks/tuic/anytls/wg/http 均裸地址 | **确认** |
| 缺端口 anytls/hysteria2 取到 `1`（其 P2） | 两条都 `server_port:1`；`vless`/`tuic`/`socks` 则正确 `return null` | **确认**，并补充：同一 `firstInt` 语义还在 `hysteria.ts:17`、`ss.ts:166` 外溢 |

## 二、增量发现

### P1 `vless` 的 `flow` 无条件写入且在无 TLS 时也写，产出内核必拒的 outbound

**位置**：`src/parsers/vless.ts:44-45`

**现象**：`if (asString(q.flow)) node.flow = 'xtls-rprx-vision';` 有两个问题：
1. **不看 TLS**：`?type=tcp&security=none&flow=xtls-rprx-vision` 也写入 `flow`。mihomo/clash 校验要求 `flow` 必须与 `tls: true` 并存，否则**整份配置加载失败**（一个坏节点废掉整份订阅，与既有报告 P0 同级别的爆炸半径）。
2. **值被丢弃**：无论传入什么（`xtls-rprx-vision-udp443` 等），一律改写成 `xtls-rprx-vision`，UDP 443 语义静默丢失。

**证据**：

```
$ node /tmp/t5.mjs
vless://u@1.2.3.4:443?type=tcp&security=none&flow=xtls-rprx-vision
  => [{"tag":"F",...,"server_port":443,"uuid":"u","packet_encoding":"xudp","flow":"xtls-rprx-vision"}]   ← 无 tls 字段
vless://u@1.2.3.4:443?type=tcp&security=reality&pbk=k&sni=a.com&flow=xtls-rprx-vision-udp443
  => [...,"flow":"xtls-rprx-vision",...]                                                              ← udp443 被吞
```

下游影响（跨层，供 render 审查参考）：`grep -c flow src/render/singbox.ts` → `0`，即 sing-box 渲染**完全不透传** `flow`，vision/reality 节点的 flow 在 sing-box 侧恒丢失；`src/render/mihomo.ts:78` 则原样透传，于是"非法 flow 只毒害 mihomo"。

**建议修复**：`flow` 仅在 `node.tls?.enabled` 为真时写入；原值透传（`node.flow = asString(q.flow)`），需要归一化时映射 `vision`/`vision-udp443` 两个白名单值，未知值丢弃并记一次 warn。

### P1 `ss` 的 shadow-tls 段 `b64Decode` 无 try/catch，已解析成功的凭据随异常一起蒸发

**位置**：`src/parsers/ss.ts:169-190`（关键行为在 `:173` `const raw = b64Decode(seg.split('#')[0]);`）

**现象**：`?shadow-tls=<b64>` 的载荷不是合法 base64 时抛 `TypeError`，而此处**没有任何兜底**（同文件 `:129-133`、`:143-146` 都有），异常直达 `index.ts:46` 的 `catch { return [] }`。此时 method/password/server/port 其实已经解析完成，却因为一个可选插件的载荷损坏而**整条节点连同 tag 一起被丢弃**——用户看到的是"节点消失"，不是"插件失效"。

**证据**：

```
$ node /tmp/t3.mjs
ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388?shadow-tls=notb64!!#ST  =>  []
```

对照（同一条去掉 shadow-tls 参数）：`[{"tag":"ST","type":"shadowsocks","server":"1.2.3.4","server_port":8388,"method":"aes-256-gcm","password":"pass1"}]`。

**建议修复**：`:173` 包 try/catch，失败时**降级为普通 ss 节点**（不带 detour、不返回第二个节点），这是"插件坏但主体可用"的正确降级；返回 `[node, shadowTls]` 的契约需要在 `types.ts` 里写清（既有报告 P3 已指出 `ss.parse as Parser` 断言问题）。

### P2 `b64Decode` 有两处"静默吞数据"，不报错也不丢节点，只是结果悄悄变短

**位置**：`src/parsers/util.ts:20-32`（`:22` 非法字符剥离、`:23-27` `=` 之后的截断、`:21` 先过 `unquote`）

**现象**：三个动作迭加，导致"输入非法但输出看起来正常"：
1. `:22` 把 `[^A-Za-z0-9+/=]` 一律删掉 → `...cGFzczE!` 照常解码成功，`!` 消失；
2. `:23-27` 找到第一个 `=` 后**只保留它之前的内容重新补 padding** → `=` 之后的所有字符被丢弃；
3. `:21` 先 `unquote`（= `decodeURIComponent`）→ 输入里有一个裸 `%` 就直接抛 `URIError`，把"不是 base64"和"是 base64 但含坏 %"混成一类错误。

**证据**：

```js
$ node /tmp/t2.mjs
"YWVzLTI1Ni1nY206cGFzczE!"     => "aes-256-gcm:pass1"     // '!' 被静默吃掉
"YWJjZA==YWJj"                => "abcd"                  // '=' 之后的 "YWJj" 被静默丢弃
"YWVzLTI1%Ni1nY206cGFzczE"    => THROW URIError          // 先跑 unquote 的后果
```

**建议修复**：拆成 `b64Bytes()`（只做 alphabet 归一 + padding，非法字符策略显式注释）与 `b64Text()`（`TextDecoder` 解码）；`:21` 的 `unquote` 去掉（base64 alphabet 里没有 `%`，这一步只有害处）；`=` 之后仍有有效字符时视为非法输入而非静默截断。

### P2 `tuic` 的 tag 是全仓库唯一不解码 fragment 的协议

**位置**：`src/parsers/tuic.ts:21`（`tag: p.fragment || ...`）

**现象**：`trojan.ts:20`、`vless.ts:26-29`、`hysteria2.ts:20`、`hysteria.ts:14`、`anytls.ts:12`、`wg.ts:22`、`socks.ts:11` 都写了 `unquote(fragment)`，只有 tuic 直接用原始 fragment。带空格/中文的 tag 会以 `hello%20world` 形式进入配置与分组名。与 Python 一致（`tuic.py:15` 同样），但与本文件集内其余 7 个协议不一致。

**证据**：

```
$ node /tmp/t1.mjs
tuic://u:p@1.2.3.4:443?sni=a.com#hello%20world
  => [{"tag":"hello%20world","type":"tuic",...}]        // TS
$ python3 -c "...tuic.parse(...)"
  => {"tag": "hello%20world", ...}                      // PY：同样未解码（两边一起错）
```

**建议修复**：`unquote(p.fragment) || \`${genName()}_tuic\``。修 `unquote` 为不抛版本后本改动零风险。

### P2 query 键严格大小写敏感，`?SNI=`/`?Path=` 被静默忽略并生成空 Host 的 ws 节点

**位置**：`src/parsers/util.ts:43-55`（`parseQuery`）、受影响的取值点如 `vless.ts:50`、`vless.ts:67`、`vless.ts:85`

**现象**：`URLSearchParams` 的键大小写敏感，`SNI=A.COM` 与 `sni=A.COM` 是两个键；查询时只按小写键取，于是大写键**静默失效**，且不会报"缺少必填"。当 `type=ws` 且取不到 host/sni 时，节点带着 `headers:{Host:""}` 与 `path:"/"` 产出，ws 握手必然失败。

**证据**：

```
$ node /tmp/t5.mjs
vless://u@1.2.3.4:443?type=ws&security=tls&SNI=a.com&Path=%2Fws#T
  => [{"tag":"T",..., "tls":{"enabled":true,"insecure":false,"server_name":""},
       "transport":{"type":"ws","path":"/","headers":{"Host":""}}}]
```

即 `security=tls` 生效了，而 `SNI`、`Path` 全被丢弃。

**建议修复**：`parseQuery` 增加 `{ lowerCaseKeys: true }` 选项（同时保留原始键以兼容 `serviceName`、`idleSessionCheckInterval` 这类驼峰键），或解析前先把键 `toLowerCase()` 建一张别名表；`ws` 分支在 `Host` 为空时应视为无 host（不写空的 `headers`）。

### P2 `vless` 的 uuid 取"最后一个冒号之后"，Python 取"第一个冒号之后"，userinfo 含多冒号时字段值不同

**位置**：`src/parsers/vless.ts:40`（`at[0].split(/:(?=[^:]*$)/).slice(-1)[0]`）vs `vless.py:33`（`_netloc[0].split(':', 1)[-1]`）

**现象**：TS 用"末冒号"切分并取尾段，Python 用 `maxsplit=1` 取首个冒号之后的**剩余全部**。`a:b:c@host` 时 TS 得 `c`、Python 得 `b:c`。两者都错（uuid 里不该有冒号），但**取值不同**意味着 parity 脚本在这类输入上会飘。

**证据**：

```
$ node /tmp/t1.mjs      → vless://a:b:c@h.com:443?type=tcp#T => "uuid":"c"
$ python3 (vless.py)    → {"uuid": "b:c", ...}
```

**建议修复**：明确 uuid 不允许含 `:`，`at[0].includes(':')` 时直接 `return null`（比两边各自瞎猜更安全）；若必须容错，按 Python 的 `split(':', 1)[1]` 对齐。

### P3 scheme 大小写不归一，`VLESS://`、`HY2://` 整行丢弃

**位置**：`src/parsers/util.ts:69-74`（`getProtocol`）+ `:62-67`（`PROTOCOL_ALIAS` 全小写键）

**现象**：`VLESS://...` 取出 `VLESS` 后查表失败 → `parseLine` 返回 `[]`；`HY2://...` 同样（别名表里只有 `hy2`）。Python 侧 `main.py:200` 的前缀表也是小写、`startswith` 大小写敏感，所以这是**两边一起丢**，属于继承缺口而非回归。

**证据**：

```
$ node /tmp/t5.mjs
getProtocol('VLESS://u@1.2.3.4:443?type=tcp#T') = "VLESS"   =>  []
getProtocol('HY2://pw@1.2.3.4:443#T')           = "HY2"     =>  []
getProtocol('hy2://pw@1.2.3.4:443#T')           = "hy2"     =>  hysteria2 节点正常
```

**建议修复**：`return PROTOCOL_ALIAS[raw] ?? PROTOCOL_ALIAS[raw.toLowerCase()] ?? raw.toLowerCase()`。一行改动，零风险，建议顺手做。

### P3 `firstInt` 的"抓第一个数字"语义被外溢用到端口，制造了本可避免的错值

**位置**：`src/parsers/uri.ts:21-25`（定义）、误用点 `src/parsers/hysteria2.ts:23`、`src/parsers/hysteria.ts:17`、`src/parsers/ss.ts:166`、`src/parsers/anytls.ts:15`（走 `toInt`）

**现象**：`firstInt` 的合理用途只有 `upmbps=50kbps` / `downmbps=100M` 这类"数字带单位"的字段。用在端口上时，任何缺端口/畸形端口都会**从 IP 字面量或路径里抓出一个数字**当端口（`1.2.3.4` → `1`），而不是报错。`vless.ts:19`、`tuic.ts:17`、`socks.ts:26`、`wg.ts:19` 的 `hostPort.length < 2 → return null` 才是正确姿势。

**证据**：见复核表第 4 行（`anytls`/`hysteria2` 缺端口 → `server_port:1`）；另一类形态是端口带后缀时被**静默截断成合法值**：

```
$ node -e "...parseLine('hysteria://1.2.3.4:1abc?upmbps=10#X')"
=> [{"tag":"X","type":"hysteria","server":"1.2.3.4","server_port":1,...}]   // "1abc" → 1
$ node -e "...parseLine('ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:abc#X')"
=> []                                                                       // 同一语义在 ss 处抛错丢节点
```

同一个"从字符串里抓数字"的语义，在不同协议上一个静默出 1、一个抛错丢行——行为不可预期。

**建议修复**：新增 `parsePort(raw): number | null`（正则 `^(?:\[[^\]]+\]|[^:]+):(\d{1,5})$` + 1–65535 范围校验），端口一律走它；`firstInt` 收窄为 `parseSpeed`。

## 整体评价

解析层是本仓库移植质量最高的模块：12 个协议逐字段对着 `*.py` 翻译，语料 20/20 与 Python 完全对齐，连上游的 `uot` 子串判断、`chacha20-poly1305` 改名这类怪癖都保留了，`splitUri` 一条正则顶掉 `urlparse` 也是干净取舍。真正的系统性缺陷只有一个根因：**Python 用"抛异常"当"这条不合法，丢掉"，而 TS 侧把异常换成 `NaN`/空串/`null` 继续往下拼**，于是"丢弃坏行"退化成"产出坏节点"，威胁面从"少一台机器"升级为"整份配置加载失败"（`toInt` 的 NaN、`flow` 无 TLS、`server_port:1` 都属此类）。优先级建议：先修 `flow` 与 `toInt`/`parsePort` 这组"会污染整份配置"的（P0/P1），再修"整行静默消失"的（vmess `?query`、`unquote` 裸 `%`、ss shadow-tls 兜底），最后再谈与 Python 的 parity——修完这些后要同步更新 `scripts/parity.ts` 白名单，否则"对齐上游"会变成拒绝修 bug 的理由。
