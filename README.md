<div align="center">

<img src="docs/screenshots/dashboard.png" alt="subkit 仪表盘" width="880"/>

# subkit

**节点聚合 + 按客户端模板分发的订阅服务**

[![license](https://img.shields.io/badge/license-MIT-3da639.svg)](#许可)
[![node](https://img.shields.io/badge/node-%E2%89%A522.18-5fa04e.svg)](https://nodejs.org)
[![tests](https://img.shields.io/badge/tests-139%20passing-3da639.svg)](#测试)
[![build](https://img.shields.io/badge/build-none%20%C2%B7%20ts%20strip-8a8f98.svg)](#技术栈)
[![deploy](https://img.shields.io/badge/deploy-workers%20%C2%B7%20docker%20%C2%B7%20vercel-f38020.svg)](#部署)

</div>

---

把多个机场订阅和手动节点聚合成一份，再按每个客户端自己的配置模板输出订阅链接。

平台只做三件事：**收节点、套模板、给链接**。分组、规则、策略全部写在模板里，平台不参与管理。

```
订阅源 ──┐
         ├─→ 聚合去重 → 统一命名 → 过滤伪节点 ─→ 套客户端模板 ─→ /sub?token=…&clash
手动节点 ─┘
```

## 特性

| | |
|---|---|
| **一个链接多种格式** | `/sub?token=K` 按 UA 自适应；`&sub` / `&clash` / `&sb` / `&surge` / `&loon` / `&quanx` / `&surfboard` / `&quantumult` 显式指定 |
| **每客户端独立模板** | 7 类模板互不影响，模板里放各自的规则、分组、DNS；只有 sing-box 带版本（1.11–1.15） |
| **版本自适应** | `?ver=1.11` 显式指定；自适应链接从 UA 嗅探（`SFI (sing-box 1.14.7; …)`）；低版本自动改写 DNS 与 1.12+ 字段 |
| **节点统一命名** | 输出统一成 `🇭🇰 香港 01`；60 个地区识别，认不出保留原名 |
| **按地区分组** | 面板按国家/地区分组，组标题整行折叠，组开关一键启停 |
| **伪节点过滤** | 机场塞进来的「官网 / 剩余流量 / 到期 / 客服 / 群组」自动丢弃 |
| **抓取稳健** | UA 轮换、Anubis 挑战、120 秒缓存 + 30 分钟旧值兜底、可选 `?url=` 中转 |
| **单源诊断** | 源列表逐条「测试」，直接给出节点数或失败原因（DNS / 连接 / 证书 / HTTP 状态） |
| **零构建** | Node 直接跑 `.ts`（类型擦除），运行时依赖只有 `yaml` |

## 界面

| 仪表盘 | 节点 |
|---|---|
| ![仪表盘](docs/screenshots/dashboard.png) | ![节点](docs/screenshots/nodes.png) |

## 部署

### Cloudflare Workers

```bash
git clone https://github.com/Elephant-E/subkit.git && cd subkit
npm install

cp wrangler.example.toml wrangler.toml
# 1. 改 wrangler.toml 里的 name
# 2. 创建 KV：npx wrangler kv namespace create SUBKIT_KV，把返回的 id 填进 wrangler.toml

npx wrangler secret put ADMIN_PATH      # 管理页路径词，例如 my-panel-7f3a
npx wrangler deploy
```

部署完访问 `https://<你的域名>/<ADMIN_PATH>`。

### Docker

```bash
ADMIN_PATH=my-panel-7f3a docker compose up -d
```

数据落在 `./data`（文件 KV），端口 `8787`。

### Vercel

仓库自带 `vercel.json` + `api/index.ts`，导入后配置 `ADMIN_PATH` 环境变量，存储需接 Upstash Redis（`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`）。

### 本地开发

```bash
npm install
ADMIN_PATH=panel node src/dev-server.ts     # http://127.0.0.1:8787/panel
```

本地开发自动放行内网订阅源、跳过目标 DNS 校验；线上入口不会。

## 订阅链接

| 链接 | 输出 |
|---|---|
| `/sub?token=K` | 自适应：按 UA 判断客户端，未绑模板时退回 base64 |
| `/sub?token=K&sub` | 通用：base64 节点链接列表（不依赖模板） |
| `/sub?token=K&clash` | Clash / mihomo YAML |
| `/sub?token=K&sb` | sing-box JSON |
| `/sub?token=K&surge` `&loon` `&quanx` `&surfboard` `&quantumult` | 对应客户端完整配置 |

未绑模板时显式请求该格式返回 **409**，提示去「模板」页创建。`&target=` 与简写等价。

### sing-box 版本

```
/sub?token=K&sb              用模板里的版本（默认 1.15）
/sub?token=K&sb&ver=1.11     强制 1.11：DNS 改 legacy、摘掉 1.12+ 字段
/sub?token=K                自适应链接从 UA 嗅探版本
```

优先级 **`?ver=` → UA → 模板**。UA 支持 `SFA/1.11.0`、`SFI (sing-box 1.14.7; …)`、`sing-box 1.15`、`karing 1.12`；低于 1.11 按 1.11，高于 1.15 按 1.15；非法 `ver` 返回 400。

## 模板

7 类客户端各一份模板：

- **sing-box / mihomo**：`{all}` 展开为节点 tag 列表
- **文本客户端**：`{nodes}` 节点行、`{names}` 节点名、`{group}` 分组名、`{rules}` 默认规则、`{wg}` WireGuard 段
- 只有 sing-box 有版本概念，影响 DNS 写法、`anytls`、wireguard `endpoints`
- 新建时自动填骨架；编辑时实时校验（JSON/YAML 报行列号）并支持一键格式化

## 节点

- **两种来源**：订阅源（面板去抓）＋ 手动节点（直接存链接，不经过抓取）
- 手动节点支持 base64 / URI 列表 / Clash YAML / sing-box JSON，也可「导入文件」
- 订阅输出统一命名 `🇭🇰 香港 01`，同地区自动编号，`detour` 引用同步改名
- 面板按地区分组（60 个地区），组标题整行折叠、组开关批量启停，「其他」固定排最后
- 「官网 / 剩余流量 / 到期 / 客服 / 群组」等伪节点自动丢弃，不计入节点数

## 抓取

- 按客户端 UA 轮换请求，兼容只认特定 UA 的机场
- 支持 Anubis 工作量证明；难度过高会提示配中转
- 源内容缓存 120 秒；源挂掉时用 30 分钟内的旧缓存兜底
- 「设置 → 抓取」可填 `?url=` 形式的中转前缀；「源」页每行「测试」按钮给出单源诊断

## API

公开：`GET /api/health` · `GET /app.js` · `GET /app.css` · `GET /sub` · `GET /<ADMIN_PATH>`

需要面板 cookie：

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/clients` | 客户端元数据 |
| GET | `/api/nodes?refresh=1` | 聚合节点（含地区、各客户端可导入数） |
| GET | `/api/status` | 源状态、开关、更新间隔 |
| GET PUT | `/api/settings` | 订阅密钥 / 开关 / 流量 / 伪装 / 抓取代理 / 模板绑定 / 手动节点 |
| GET PUT | `/api/sources` | 订阅源列表 |
| GET POST | `/api/configs` | 模板列表 / 新建 |
| GET PUT DELETE | `/api/configs/:id` | 模板详情 / 修改 / 删除（同步解绑） |
| GET | `/api/skeleton?kind=` | 某类型骨架 |
| POST | `/api/validate` | 校验内容（JSON/YAML，带行列号） |
| POST | `/api/format` | 格式化内容 |
| POST | `/api/parse` | 解析粘贴文本（节点摘要 + 可导入链接） |
| POST | `/api/source-test` | 单源诊断（`stage`: target / fetch / done） |

## 配置

| 变量 | 说明 |
|---|---|
| `ADMIN_PATH` | **必填**，管理页路径词（3–32 位字母数字/下划线/短横线），建议 `wrangler secret put` |

存储支持 Cloudflare KV / Upstash / 文件 / 内存四种后端；自托管另有 `PORT`、`DATA_DIR`。

## 安全

- 订阅源只允许公网 `http(s)`，抓取不跟随 3xx，DNS 解析失败按不可用处理（防 SSRF）
- 伪装目标、redirect / proxy 目标同样过公网校验（含 IPv6 私网段）
- 模板渲染前清洗控制字符，占位符单次扫描替换，输出上限 4MB
- 页面只引用 `/app.js`、`/app.css`，无内联脚本/样式（CSP `script-src 'self'`）
- 订阅限流 60 次/分；管理接口鉴权失败限流 10 次/分
- 未配置或非法 `ADMIN_PATH` 时管理页 404、`/api/*` 503（fail-closed）

## 技术栈

- **运行时**：Node ≥ 22.18 或 Cloudflare Workers，无构建步骤（直接运行 TypeScript）
- **依赖**：`yaml`（唯一运行时依赖）
- **前端**：原生 DOM + 自定义下拉/开关，`/app.js` 与 `/app.css` 两个静态资源
- **结构**

```
src/
├─ parsers/     17 种分享链接与配置解析
├─ render/      singbox/ · mihomo/ · clients/（5 个文本客户端）· naming · to-uri · version
├─ transform/   Clash → 内部节点
├─ server/      router · rate-limit · ssrf · ingest · nodes · serve + renderers/ · routes/ · ui/
├─ store/       KV 抽象 · settings · sources · configs · config-validate
├─ fetch/       UA 轮换抓取 · 格式识别 · Anubis
└─ shared/      客户端元数据
```

## 测试

```bash
npm test              # 139 个用例（解析 / 渲染 / 服务端 / 存储 / UI 契约）
npm run typecheck     # tsc --noEmit
npm run parity        # 与原项目解析结果比对（20 组）
```

渲染结果用真实内核查过：sing-box 1.11 / 1.14 `check`、mihomo `-t`。

## 许可

[MIT](LICENSE)
