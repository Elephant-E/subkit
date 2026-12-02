# subkit

多协议、多内核的订阅与配置管理台。

管理页在**根路径**，用 `?token=` 登录；订阅用**路径里的 token**（与原项目一致）：

```
管理页   /?token=<ADMIN_TOKEN>     → 登录一次写 cookie，之后直接访问 /
订阅     /<订阅密钥>?clash          → Clash YAML
订阅     /<订阅密钥>?sb             → sing-box JSON
订阅     /<订阅密钥>?surge|loon|quanx|surfboard|quantumult
订阅     /<订阅密钥>                → 按 UA 自动选格式
```

`ADMIN_TOKEN` 只能由部署方在后台设置（Cloudflare secret），网页上没有任何初始化入口；没设置时管理页 404、`/api/*` 401。

```
ADMIN_PATH = panel     # 入口 [域名]/panel
```

没配 `ADMIN_PATH` 时管理页不存在（404）。打开该路径会下发一个 `subkit_panel` cookie，`/api/*` 只认这个 cookie——所以光知道 `/api/settings` 打不开，必须先访问过管理页。

```
ADMIN_PATH  = panel          # 管理页路径：[域名]/panel
```

两者都没配时，管理页与 `/api/*` 不存在（404），任何人都无法打开或修改。

想加保护就在部署时设环境变量 `ADMIN_TOKEN`：设了之后 `/admin` 与 `/api/*` 都要口令（`/admin?token=…` 登录一次写 cookie，之后免密）。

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
src/server/      路由分发（router）、鉴权（auth）、订阅生成（subscribe）、Web UI
tests/           单元测试与对拍语料
```

## 本地开发

```bash
npm install
npm run dev          # http://127.0.0.1:8787
npm test             # 59 个用例
npm run parity       # 与 Python 版解析器对拍（需原仓库在 ~/Code/sing-box-subscribe）
npm run typecheck    # tsc --noEmit（需本地装 typescript）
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
ADMIN_TOKEN=你的密码 docker compose up -d --build   # http://127.0.0.1:8787，数据在 ./data
```

镜像以非 root 运行、带 HEALTHCHECK、入站 body 上限 2MB，`SIGTERM` 优雅退出。

### Vercel

`vercel.json` 已把所有路径重写到 `api/index.ts`。要持久化，需配置 `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`；未配置时用内存存储，实例重启即失效。

## API

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 健康检查（免鉴权，仅返回 ok） |
| GET/POST | `/api/configs` | 配置列表 / 新建 |
| GET/PUT/DELETE | `/api/configs/:id` | 配置详情 / 更新 / 删除 |
| POST | `/api/build` | `{configId, sources}` → 配置文本 |
| GET/PUT | `/api/settings` | 开关、访问密码、绑定模板 |
| GET/PUT | `/api/sources` | 节点 / 订阅源列表 |
| GET | `/<token>?clash\|sb\|sub` | 订阅地址（60 次/分限流） |
| GET | `/sub/:id` | 按预设生成订阅 |
| GET | `/s/:code` | 短链订阅（按 UA 自动选 sing-box / mihomo / base64，可用 `?clash` `?sb` `?sub` 强制） |

## 环境变量

| 变量 | 作用 |
|---|---|
| `ADMIN_TOKEN` | 管理页口令（secret，只能后台设置） |
| `SUB_NAME` / `SUB_UPDATE_INTERVAL` | 订阅文件名与更新间隔 |
| `FETCH_PROXY` | 拉取订阅的转发前缀 |
| `TG_TOKEN` / `TG_ID` | Telegram 通知 |

## 订阅端点行为

- **格式协商**：Clash 系 UA → mihomo YAML；sing-box 系 UA → sing-box JSON；其他或 `?sub` → base64 链接列表
- **强制格式**：`?clash` / `?mihomo` / `?singbox` / `?sb` / `?sub` / `?target=`
- **响应头**：`Profile-Update-Interval`、`Profile-web-page-url`、`Content-Disposition`（文件名取 `SUB_NAME`），上游有流量信息时透传 `Subscription-Userinfo`
- **去重**：按 `server:port` 去重
- **访问保护**：订阅密钥即 `?token=` 或路径段，可在设置页更换/轮换

## 去重规则

按 `type|server|port` 去重，同机同端口不同协议都会保留。

## 版本兼容

| sing-box | DNS 写法 | wireguard |
|---|---|---|
| 1.11 | legacy（`address`） | endpoints |
| 1.12 ~ 1.15 | 新写法（`type`） | endpoints |

`anytls` 需要 1.12+，渲染时按目标版本自动过滤。
