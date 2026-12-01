# subkit

多协议、多内核的订阅与配置管理台。

管理页在 `/admin`，根路径 `/` 直接 404。设置 `ADMIN_TOKEN` 后管理页与 `/api/*` 都要密码（`/admin?token=…`，进入后写 cookie）。

固定订阅地址，改节点不用改地址：

```
/<token>?clash       → mihomo YAML
/<token>?sb          → sing-box JSON
/<token>?sub         → base64 链接列表
/<token>?surge       → Surge
/<token>?quanx       → Quantumult X
/<token>?loon        → Loon
/<token>?surfboard   → Surfboard
/<token>?quantumult  → Quantumult
```

路径本身就是密码（沿用旧项目形态）；`/sub?token=<token>` 作为等价写法保留。

支持的客户端与入口：

| 客户端 | 参数 | UA 识别 |
|---|---|---|
| sing-box / Hiddify / Karing | `?sb` `?singbox` `?hiddify` `?karing` | `sing-box`、`SFA/SFI/SFM` |
| Clash / mihomo / Stash / Verge | `?clash` `?mihomo` `?stash` | `clash`、`mihomo`、`stash` |
| v2rayN / Shadowrocket / NekoBox | `?sub` `?b64` `?v2rayn` `?shadowrocket` `?nekobox` | `v2rayN`、`Shadowrocket` |
| Surge | `?surge` | `Surge` |
| Quantumult X | `?quanx` | `Quantumult X` |
| Quantumult | `?quantumult` | `Quantumult` |
| Loon | `?loon` | `Loon` |
| Surfboard | `?surfboard` `?surf` | `Surfboard` |

各文本格式支持的协议（其余节点自动跳过，数量见响应头 `x-subkit-skipped`）：

| 格式 | 支持 |
|---|---|
| Surge | ss、vmess、vless（含 REALITY）、trojan、hysteria2、tuic、anytls、http(s)、socks5、wireguard（`[WireGuard]` 段） |
| Surfboard | 同 Surge（ss、vmess、vless、trojan、hysteria2、tuic、anytls、http(s)、socks5、wireguard） |
| Quantumult X | ss、vmess、vless、trojan、http(s)、socks5、hysteria2（beta） |
| Loon | ss、vmess、vless（含 REALITY）、trojan、hysteria2、http(s)、socks5 |
| Quantumult | ss、vmess、trojan、socks5 |

语法依据：[Surge 代理总览](https://manual.nssurge.com/policies/overview.html)、[Surge VLESS](https://manual.nssurge.com/policies/vless.html)、[Surge WireGuard](https://manual.nssurge.com/policies/wireguard.html)、[Surfboard [Proxy]](https://getsurfboard.com/docs/profile-format/proxy/)、[Quantumult X server_local](https://qx.atlucky.me/shi-yong-fang-fa/pei-zhi-wen-jian-xiang-jie/jie-dian/serverlocal-ben-di-jie-dian)、[Loon 节点格式](https://raw.githubusercontent.com/Loon0x00/LoonExampleConfig/master/Nodes/ExampleNodes.list)

- 参数别名：`?clash` `?mihomo` `?singbox` `?sb` `?sub` `?b64` `?base64` `?surge` `?quanx` `?loon` `?target=`
- 访客密码：只读订阅，不能进管理页
- 未知路径伪装：关闭(404)、nginx 欢迎页、302 跳转、反向代理
- 节点命名：国旗 emoji、序号前缀、按名称排序
- 流量显示：自定义总量/已用/到期，写入 `Subscription-Userinfo`
- 外部订阅转换：填 `SUBAPI` 后转发给 subconverter（`/raw` 提供数据源），失败自动回退内置渲染
- Telegram 通知：环境变量 `TG_TOKEN`、`TG_ID`

- **默认关闭**：没在页面点「开启」前，`/sub` 一律 403
- 开启时自动生成访问密码，也可自己填；密码不对 401
- 模板分内核各自绑定：sing-box 一个、mihomo 一个；没绑定就用内置默认结构

## 能力

- 解析 12 类协议：vmess、vless、trojan、shadowsocks、hysteria、hysteria2、tuic、anytls、socks、http(s)、wireguard
- 双内核：sing-box（1.11 ~ 1.15，模板决定 DNS 写法）与 mihomo（YAML）
- 配置管理：Web 内新建 / 编辑 / 删除 / 导入（文件或粘贴）；sing-box 版本用下拉选择（1.11 ~ 1.15）
- 输入方式：单个文本框一次粘贴多条（订阅 URL / 节点链接 / YAML / JSON / base64），或从文件导入
- 订阅链接：保存订阅后直接给出 Clash / sing-box / base64 三条地址
- 存储：Cloudflare KV / Upstash / 本地文件 / 内存

## 目录

```
src/parsers/     协议解析（输出统一 IR）
src/render/      sing-box / mihomo 渲染、YAML 序列化、版本能力表
src/fetch/       UA 探测与格式识别
src/transform/   Clash → IR 反向转换
src/store/       KV 抽象、配置与预设
src/server/      路由与 Web UI
tests/           单元测试与对拍语料
```

## 本地开发

```bash
npm install
npm run dev          # http://127.0.0.1:8787
npm test             # 26 个用例
npm run parity       # 与 Python 版解析器对拍（需原仓库在 ~/Code/sing-box-subscribe）
npm run typecheck    # tsc --noEmit（需先装 typescript）
```

本地默认文件存储，数据在 `.data/`。

## 部署

### Cloudflare Workers

```bash
npx wrangler kv namespace create SUBKIT_KV   # 把 id 填进 wrangler.toml
npx wrangler secret put ADMIN_TOKEN          # 管理页密码（可选，不设则不校验）
npm run deploy
```

### Docker

```bash
docker compose up -d --build   # http://127.0.0.1:8787，数据在 ./data
```

### Vercel

构建入口 `api/index.ts`。要持久化配置与预设，需配置 `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`；未配置时用内存存储，实例重启即失效。

## API

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 健康检查 |
| GET/POST | `/api/configs` | 配置列表 / 新建 |
| GET/PUT/DELETE | `/api/configs/:id` | 配置详情 / 更新 / 删除 |
| POST | `/api/build` | `{configId, sources}` → 配置文本 |
| GET/PUT | `/api/settings` | 开关、访问密码、绑定模板 |
| GET/PUT | `/api/sources` | 节点 / 订阅源列表 |
| GET | `/sub?token=…&clash\|sb\|sub` | 固定订阅地址 |
| GET | `/sub/:id` | 按预设生成订阅 |
| GET | `/s/:code` | 短链订阅（按 UA 自动选 sing-box / mihomo / base64，可用 `?clash` `?sb` `?sub` 强制） |

## 订阅端点行为

- **格式协商**：Clash 系 UA → mihomo YAML；sing-box 系 UA → sing-box JSON；其他或 `?sub` → base64 链接列表
- **强制格式**：`?clash` / `?mihomo` / `?singbox` / `?sb` / `?sub` / `?target=`
- **响应头**：`Profile-Update-Interval`、`Profile-web-page-url`、`Content-Disposition`（文件名取 `SUB_NAME`），上游有流量信息时透传 `Subscription-Userinfo`
- **去重**：按 `server:port` 去重
- **访问保护**：设置 `ACCESS_TOKEN` 后，订阅地址必须带 `?token=`

## 版本兼容

| sing-box | DNS 写法 | wireguard |
|---|---|---|
| 1.11 | legacy（`address`） | endpoints |
| 1.12 ~ 1.15 | 新写法（`type`） | endpoints |

`anytls` 需要 1.12+，渲染时按目标版本自动过滤。
