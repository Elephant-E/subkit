# subkit

节点聚合 + 模板分发的订阅服务：把多个订阅源/手动节点聚合成一份，按客户端各自的模板输出订阅。

平台只做三件事：**收节点、套模板、给链接**。分组、规则、策略都在模板里，平台不参与管理。

## 入口

```
管理页   https://<域名>/<ADMIN_PATH>          例：/panel
订阅     https://<域名>/sub?token=<订阅密钥>   按 UA 自适应
```

`ADMIN_PATH` 由部署方设置（3–32 位字母数字/下划线/短横线）。**没配置或配置非法时，管理页不存在、`/api/*` 一律 503**，不会裸奔。

打开管理页会下发 `subkit_panel` cookie（值为 `sha256(':${ADMIN_PATH}:subkit-panel')` 的前 32 位；配置 `PANEL_SALT` 后盐值参与计算，仓库泄露也推不出 cookie），`/api/*` 只认这个 cookie。

## 订阅链接

| 链接 | 输出 |
|---|---|
| `/sub?token=K` | **自适应**：按 UA 判断客户端；该客户端未绑模板时退回 base64 |
| `/sub?token=K&sub` | **通用**：base64 节点链接列表（总是可用，不依赖模板） |
| `/sub?token=K&clash` | Clash / mihomo YAML（需绑定 mihomo 模板） |
| `/sub?token=K&sb` | sing-box JSON（需绑定 sing-box 模板） |
| `/sub?token=K&surge` / `&loon` / `&quanx` / `&surfboard` / `&quantumult` | 对应客户端完整配置（需绑定同类模板） |

未绑定模板时显式请求该格式返回 **409**，提示去「模板」页创建。

## 模板

每个客户端一类模板，互不影响：`sing-box / mihomo / Surge / Loon / Quantumult X / Surfboard / Quantumult`。

- sing-box / mihomo 用 `{all}`（节点 tag 列表）占位
- 文本客户端用 `{nodes}`（节点行）、`{names}`（节点名）、`{group}`（分组名）、`{rules}`（默认规则行）、`{wg}`（WireGuard 段）
- 只有 sing-box 有版本概念（1.11–1.15 影响 DNS 写法、anytls、wireguard endpoints）；其它类型无版本
- 新建模板会自动填入该类型的骨架；内容支持实时校验（JSON/YAML 报行列号）与一键格式化

## 环境变量

| 变量 | 说明 |
|---|---|
| `ADMIN_PATH` | 必填，管理页路径词（3–32 位字母数字/下划线/短横线） |
| `PANEL_SALT` | 可选但强烈建议：cookie 计算用盐，泄露路径也无法伪造 cookie |
| `SUB_NAME` | 可选，下载文件名与伪装页署名 |
| `SUB_UPDATE_INTERVAL` | 可选，覆盖 `profile-update-interval`（小时） |
| `FETCH_PROXY` | 可选，抓取订阅源的转发前缀 |
| `TRUST_PROXY` | 可选，设为 `1` 才信任 `X-Real-IP` / `X-Forwarded-For` |
| `ALLOW_PRIVATE_SOURCES` | 仅本地开发：设为 `1` 允许内网订阅源（默认关闭） |
| `SSRF_DNS_CHECK` | 默认 `1`，对目标做 DNS 解析校验；仅测试环境可设 `0` |
| `RATE_LIMIT_SUB` / `RATE_LIMIT_ADMIN` / `RATE_LIMIT_WINDOW` | 可选，限流配置（默认 60/10 次每分钟，三个入口都已透传） |
| `TG_TOKEN` / `TG_ID` | 可选，订阅被拉取时发 Telegram 通知 |

存储支持 Cloudflare KV / Upstash / 本地文件 / 内存四种后端。

## 安全约束

- 订阅源只允许公网 `http(s)`，抓取时不跟随 3xx 跳转（防内网探测）
- 伪装 `target`、redirect/proxy 目标同样过公网校验（含 IPv6 私网、DNS 解析）
- 模板渲染先清洗节点字段中的控制字符，替换为单次扫描，结果上限 4MB
- 页面只引用 `/app.js`、`/app.css` 两个静态资源，无内联脚本/样式（CSP `script-src 'self'`）；管理接口 `no-store` + `nosniff`

## 开发

```bash
npm install
ADMIN_PATH=panel ALLOW_PRIVATE_SOURCES=1 node src/dev-server.ts   # 本地起服务
node --test tests/*.test.ts                                          # 测试
npx tsc --noEmit                                                     # 类型检查
```

节点 26 直接运行 `.ts`（类型擦除），无构建步骤；运行时依赖只有 `yaml`。
