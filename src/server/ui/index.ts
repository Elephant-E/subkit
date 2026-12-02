import { CLIENTS } from '../../shared/clients.ts';
import { UI_CSS } from './styles.ts';
import { UI_SCRIPT } from './script.ts';

export function renderUi(nonce = ''): string {
  const n = nonce ? ` nonce="${nonce}"` : '';
  return (`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>subkit</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='%23161618'/><path d='M9 16h14M16 9v14' stroke='%23f2f2f4' stroke-width='2.4' stroke-linecap='round'/></svg>"/>
<style${n}>${UI_CSS}</style></head>
<body>
<div class="app">
  <aside>
    <div class="brand">subkit</div>
    <nav>
      <button data-view="subs" class="on">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.5-1.5"/></svg>
        仪表盘
      </button>
      <button data-view="sources">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h10"/><circle cx="19" cy="18" r="2"/></svg>
        源
      </button>
      <button data-view="nodes">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M8.5 6h7M7 8.4l3.4 7.4M17 8.4l-3.4 7.4"/></svg>
        节点
      </button>
      <button data-view="configs">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h6M14 7h6M4 17h10M18 17h2"/><circle cx="12" cy="7" r="2"/><circle cx="16" cy="17" r="2"/></svg>
        模板
      </button>
      <button data-view="settings">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/></svg>
        设置
      </button>
    </nav>
  </aside>

  <main>
    <section id="view-subs" class="view">
      <header class="page">
        <h1>仪表盘</h1>
        <label class="switch" title="开启后外部可访问"><input type="checkbox" id="enabled" aria-label="订阅开关"/><span class="track"></span></label>
      </header>

      <div class="card" id="overview">
        <div class="card-head"><span class="card-title">概览</span><span class="sp"></span><span class="meta" id="ov-updated"></span></div>
        <div class="body bar">
          <div class="stat"><b id="ov-nodes">0</b><span>可用节点</span></div>
          <div class="stat"><b id="ov-sources">0</b><span>订阅源</span></div>
          <div class="stat"><b id="ov-failed">0</b><span>失败源</span></div>
          <div class="stat"><b id="ov-state">—</b><span>订阅状态</span></div>
        </div>
      </div>

      <div class="card urls" id="urls"></div>

      <div class="grid2">
        <div class="card">
          <div class="card-head"><span class="card-title">客户端支持</span><span class="meta" id="client-total"></span></div>
          <div class="body" id="client-matrix"></div>
        </div>
        <div class="card">
          <div class="card-head"><span class="card-title">协议分布</span><span class="meta" id="type-total"></span></div>
          <div class="body chips" id="type-chips"></div>
        </div>
      </div>

    </section>

    <section id="view-sources" class="view hide">
      <header class="page">
        <h1>源</h1>
        <span class="meta">每行一个订阅，状态来自源站的 Subscription-Userinfo</span>
        <span class="sp"></span>
        <button class="btn primary" id="add-source">添加</button>
        <button class="btn" id="pick">导入文件</button>
        <input type="file" id="file" class="hide" accept=".txt,.yaml,.yml,.json,.conf"/>
      </header>

      <div class="card">
        <div class="card-head"><span class="card-title">订阅源</span><span class="meta" id="src-count"></span><span class="sp"></span>
          <button class="btn link" id="refresh-src">刷新状态</button>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>源</th><th>流量</th><th>到期</th><th>节点</th><th>更新</th><th>状态</th><th class="r">操作</th></tr></thead>
          <tbody id="source-body"><tr><td colspan="7" class="empty">还没有源</td></tr></tbody>
        </table></div>
      </div>

    </section>

    <section id="view-nodes" class="view hide">
      <header class="page">
        <h1>节点</h1>
        <span class="pill" id="node-count">0 / 0</span>
        <span class="sp"></span>
        <input type="search" id="node-search" placeholder="搜索名称/服务器/类型" class="search"/>
        <select id="node-type"><option value="">全部协议</option></select>
        <select id="node-origin"><option value="">全部来源</option></select>
        <button class="btn" id="node-enable-all">全部启用</button>
        <button class="btn" id="node-disable-all">全部禁用</button>
      </header>
      <div class="card">
        <div class="card-head"><span class="card-title">节点</span><span class="meta">每行一个节点链接，自动保存</span><span class="sp"></span>
          <button class="btn" id="save-manual">保存</button>
        </div>
        <div class="body tight"><textarea id="manual-nodes" placeholder="ss://…&#10;vmess://…&#10;也可以直接粘贴 base64 / Clash YAML / sing-box JSON"></textarea>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><span class="card-title">节点列表</span><span class="meta" id="node-meta"></span></div>
        <div class="table-wrap"><table>
          <thead><tr><th>名称</th><th>协议</th><th>服务器</th><th>端口</th><th>传输</th><th>来源</th><th class="r">启用</th></tr></thead>
          <tbody id="node-body"><tr><td colspan="7" class="empty">加载中…</td></tr></tbody>
        </table></div>
      </div>
    </section>

    <section id="view-configs" class="view hide">
      <header class="page">
        <h1>模板</h1><span class="sp"></span>
        <button class="btn primary" id="new-config">新建</button>
      </header>
      <div class="card fill">
        <div class="card-head"><span class="card-title">模板列表</span><span class="meta">每个客户端各自的完整配置，绑定后该客户端按模板输出</span><span class="sp"></span><span class="meta" id="config-count"></span></div>
        <div class="fill" id="config-list"></div>
      </div>
    </section>

    <section id="view-settings" class="view hide">
      <header class="page"><h1>设置</h1><span class="sp"></span>
        <span class="meta" id="set-msg"></span>
        <button class="btn primary" id="save-settings">保存</button>
      </header>

      <div class="card">
        <div class="card-head"><span class="card-title">订阅</span><span class="meta">订阅地址、客户端拉取周期</span></div>
        <div class="form">
          <label class="field"><span>订阅密钥</span>
            <div class="bar"><input type="text" id="set-token"/></div>
          </label>
          <label class="field"><span>更新间隔（小时）</span><input type="number" id="set-update-interval" min="1" max="168" placeholder="6"/></label>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><span class="card-title">节点命名</span><span class="meta">影响节点在订阅里的显示名</span></div>
        <div class="form">
          <div class="bar bar-lg full">
            <label class="check"><input type="checkbox" id="set-emoji"/><span>国旗 emoji</span></label>
            <label class="check"><input type="checkbox" id="set-prefix"/><span>序号前缀</span></label>
            <label class="check"><input type="checkbox" id="set-sort"/><span>按名称排序</span></label>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><span class="card-title">流量展示</span><span class="meta">会以 Subscription-Userinfo 返回给客户端，留空则显示源站数据</span></div>
        <div class="form">
          <label class="field"><span>总量（GB）</span><input type="text" id="set-total" placeholder="0"/></label>
          <label class="field"><span>已用（GB）</span><input type="text" id="set-used" placeholder="0"/></label>
          <label class="field"><span>到期时间戳（秒）</span><input type="text" id="set-expire" placeholder="0"/></label>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><span class="card-title">抓取</span><span class="meta">来源被墙或启用 bot 防护时使用，留空直连</span></div>
        <div class="form">
          <label class="field full"><span>代理地址</span><input type="text" id="set-fetch-proxy" placeholder="https://proxy/?url=（留空则直连）"/></label>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><span class="card-title">伪装</span><span class="meta">非订阅路径的响应方式，用于隐藏面板</span></div>
        <div class="form">
          <label class="field"><span>模式</span>
            <select id="set-mask">
              <option value="off">关闭（404）</option>
              <option value="nginx">nginx 欢迎页</option>
              <option value="redirect">302 跳转</option>
              <option value="proxy">反向代理</option>
            </select>
          </label>
          <label class="field"><span>目标地址</span><input type="text" id="set-mask-target" placeholder="https://example.com"/></label>
        </div>
      </div>
    </section>
  </main>

    <div class="modal hide" id="edit-modal" role="dialog" aria-modal="true" aria-labelledby="edit-title">
      <div class="modal-card wide">
        <div class="modal-head"><span id="edit-title">新建模板</span></div>
        <div class="modal-body">
          <div class="form modal-form">
            <label class="field"><span>名称</span><input type="text" id="edit-name"/></label>
            <label class="field"><span>类型</span>
              <select id="edit-core"><option value="singbox">sing-box</option><option value="mihomo">mihomo</option><option value="surge">Surge</option><option value="loon">Loon</option><option value="quanx">Quantumult X</option><option value="surfboard">Surfboard</option><option value="quantumult">Quantumult</option></select>
            </label>
            <label class="field hide" id="version-field"><span>版本</span>
              <select id="edit-version"></select>
            </label>
            <label class="field full"><span>内容</span><textarea id="edit-content" class="tall" placeholder="{ }"></textarea></label>
            <div class="field-error full" id="edit-validate"></div>
            <div class="full"><button class="btn" id="edit-format">格式化</button>
            <button class="btn" id="edit-import">导入文件</button>
            <input type="file" id="edit-file" class="hide" accept=".txt,.yaml,.yml,.json"/></div>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn" id="edit-cancel">取消</button>
          <button class="btn primary" id="edit-save">保存</button>
        </div>
      </div>
    </div>

  <div class="modal hide" id="add-modal" role="dialog" aria-modal="true" aria-labelledby="add-title">
    <div class="modal-card">
      <div class="modal-head" id="add-title">添加订阅源</div>
      <div class="modal-body">
        <textarea id="add-input" placeholder="每行一个订阅链接，例如：&#10;https://example.com/sub?token=xxx"></textarea>
      </div>
      <div class="modal-foot">
        <button class="btn" id="add-cancel">取消</button>
        <button class="btn primary" id="add-confirm">添加</button>
      </div>
    </div>
  </div>
</div>
<script${n}>${UI_SCRIPT}</script>
</body></html>`).replace('__CLIENTS__', JSON.stringify(CLIENTS));
}
