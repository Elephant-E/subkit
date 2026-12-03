# subkit

节点聚合 + 模板分发的订阅服务：把多个订阅源、手动节点聚合成一份，按客户端各自的模板输出订阅。

平台只做三件事：**收节点、套模板、给链接**。分组、规则、策略全部写在模板里，平台不参与管理。

## 入口

```
管理页   https://<域名>/<ADMIN_PATH>          例：/panel
订阅     https://<域名>/sub?token=<订阅密钥>   按 UA 自适应
```

`ADMIN_PATH` 由部署方设置（3–32 位字母数字/下划线/短横线），**建议存成 secret**，这样仓库里看不到入口。

打开管理页会下发 `subkit_panel` cookie（`sha256(':${ADMIN_PATH}:subkit-panel')` 前 32 位，路径词即凭证），`/api/*` 只认这个 cookie。未配置或非法 `ADMIN_PATH` 时管理页 404、`/api/*` 503（fail-closed）。

## 订阅链接

| 链接 | 输出 |
|---|---|
| `/sub?token=K` | **自适应**：按 UA 判断客户端；该客户端未绑模板时退回 base64 |
| `/sub?token=K&sub` | **通用**：base64 节点链接列表（不依赖模板，总是可用） |
| `/sub?token=K&clash` | Clash / mihomo YAML（需绑 mihomo 模板） |
| `/sub?token=K&sb` | sing-box JSON（需绑 sing-box 模板） |
| `/sub?token=K&surge` `&loon` `&quanx` `&surfboard` `&quantumult` | 对应客户端完整配置（需绑同类模板） |

未绑模板时显式请求该格式返回 **409**，提示去「模板」页创建。

`&target=` 也可显式指定（`clash`/`singbox`/`base64`/…），与上面的简写等价。

### sing-box 版本

```
/sub?token=K&sb              模板里的版本（默认 1.15）
/sub?token=K&sb&ver=1.11     强制按 1.11 渲染（DNS legacy、去掉 1.12+ 字段）
/sub?token=K               自适应链接会从 UA 嗅探版本
```

优先级：**`?ver=` → UA → 模板**。UA 支持 `SFA/1.11.0`、`SFI (sing-box 1.14.7; …)`、`sing-box 1.15`、`karing 1.12` 等写法，低于 1.11 按 1.11、高于 1.15 按 1.15。非法 `ver` 返回 400。

## 模板

每个客户端一类模板，互不影响：`sing-box / mihomo / Surge / Loon / Quantumult X / Surfboard / Quantumult`。

- sing-box / mihomo 用 `{all}`（节点 tag 列表）占位
- 文本客户端用 `{nodes}`（节点行）、`{names}`（节点名）、`{group}`（分组名）、`{rules}`（默认规则行）、`{wg}`（WireGuard 段）
- 只有 sing-box 有版本概念（1.11–1.15 影响 DNS 写法、anytls、wireguard endpoints）
- 新建时自动填入该类型骨架；内容支持实时校验（JSON/YAML 报行列号）与一键格式化

## 节点

- **来源两种**：订阅源（面板去抓）＋ 手动节点（直接存链接，不经过抓取）
- 手动节点支持粘贴 base64 / URI 列表 / Clash YAML / sing-box JSON，或用「导入文件」选择同类文件
- 订阅输出统一命名：`🇭🇰 香港 01`（国旗 + 地区 + 两位序号），认不出地区保留原名并补序号
- 面板按国家/地区分组（60 个地区），组标题整行可点折叠，右侧开关可整组启用/禁用；「其他」固定排最后
- 机场塞进订阅的「官网 / 剩余流量 / 到期 / 客服 / 群组」等条目自动丢弃，不计入节点数

## 抓取

- 按客户端 UA 轮换抓取，兼容只认特定 UA 的机场
- 支持 Anubis 工作量证明（难度过高会提示配代理）
- 源内容缓存 120 秒，失败时可用 30 分钟内的旧缓存兜底
- 「设置 → 抓取」可填 `?url=` 形式的中转前缀；「源」页每行有「测试」按钮，直接给出节点数或失败原因（DNS/连接/证书/HTTP 状态/Anubis）

## API

公开：`GET /api/health`、`GET /app.js`、`GET /app.css`、`GET /sub`、`GET /<ADMIN_PATH>`

需要 cookie：

```
GET    /api/clients                客户端元数据
GET    /api/nodes?refresh=1        聚合节点（含地区、各客户端可导入数）
GET    /api/status                 源状态、开关、更新间隔
GET PUT  /api/settings             订阅密钥/开关/流量/伪装/抓取代理/模板绑定/手动节点
GET PUT  /api/sources              订阅源列表
GET POST /api/configs              模板列表 / 新建
GET PUT DELETE /api/configs/:id    模板详情 / 修改 / 删除（删除会同步解绑）
GET    /api/skeleton?kind=         某类型骨架
POST   /api/validate               校验内容（JSON/YAML，带行列号）
POST   /api/format                 格式化内容
POST   /api/parse                  解析粘贴文本（返回节点摘要 + 可导入链接）
POST   /api/source-test            单源诊断（stage: target/fetch/done + 原因）
```

## 环境变量

| 变量 | 说明 |
|---|---|
| `ADMIN_PATH` | 必填，管理页路径词；建议 `wrangler secret put ADMIN_PATH` |

存储支持 Cloudflare KV / Upstash / 本地文件 / 内存四种后端（`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` 仅在选 Upstash 时需要）。

自托管（`node src/dev-server.ts`）另有 `PORT`、`DATA_DIR`；本地开发自动允许内网订阅源并跳过目标 DNS 校验，线上入口不会。

## 安全约束

- 订阅源只允许公网 `http(s)`，抓取不跟随 3xx（防内网探测），DNS 解析失败按不可用处理
- 伪装 `target`、redirect/proxy 目标同样过公网校验（含 IPv6 私网）
- 模板渲染前清洗节点字段控制字符，占位符单次扫描替换，输出上限 4MB
- 页面只引用 `/app.js`、`/app.css`，无内联脚本/样式（CSP `script-src 'self'`）；管理接口 `no-store` + `nosniff`
- 订阅限流 60 次/分，管理接口鉴权失败限流 10 次/分

## 开发

```bash
npm install
ADMIN_PATH=panel node src/dev-server.ts     # 本地起服务（自动放行内网源）
node --test tests/*.test.ts                    # 测试
npx tsc --noEmit                               # 类型检查
node scripts/parity.ts                         # 与原项目解析结果比对
```

Node 26 直接运行 `.ts`（类型擦除），无构建步骤；运行时依赖只有 `yaml`。
