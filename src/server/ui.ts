export function renderUi(): string {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>subkit</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='%23111113'/><path d='M10 16h12M16 10v12' stroke='%23fff' stroke-width='2.4' stroke-linecap='round'/></svg>"/>
<style>
*{margin:0;padding:0;box-sizing:border-box}
:root{
  --bg:#fff;--side:#fafafa;--card:#fff;--hover:#f4f4f6;
  --border:#e8e8ec;--border-2:#dcdce2;
  --text:#111113;--text-2:#5c5c66;--text-3:#8e8e99;
  --accent:#2563eb;--accent-soft:#eff4ff;--accent-border:#c7d9ff;
  --ok:#0f7b4f;--ok-soft:#e8f6ef;--off:#8e8e99;--off-soft:#f2f2f5;
  --code:#fbfbfc;--shadow:0 1px 2px rgba(16,17,20,.04),0 1px 3px rgba(16,17,20,.03);
  --r:10px;--r-sm:6px;
}
body.dark{
  --bg:#0c0c0e;--side:#111113;--card:#161618;--hover:#1e1e22;
  --border:#26262b;--border-2:#33333a;
  --text:#f2f2f4;--text-2:#a5a5ad;--text-3:#75757f;
  --accent:#6d9bff;--accent-soft:#17233d;--accent-border:#2b3d63;
  --ok:#3ecf8e;--ok-soft:#12271e;--off:#75757f;--off-soft:#1b1b1f;
  --code:#101012;--shadow:none;
}
html,body{height:100%}
body{background:var(--bg);color:var(--text);font-size:13.5px;line-height:1.55;
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
  -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
.app{display:flex;height:100%}
aside{width:212px;flex:none;background:var(--side);border-right:1px solid var(--border);
  padding:16px 12px;display:flex;flex-direction:column;gap:18px}
.brand{font-size:15px;font-weight:650;letter-spacing:-.02em;padding:2px 8px 0}
aside nav{display:flex;flex-direction:column;gap:1px}
aside nav button{display:flex;align-items:center;gap:9px;background:none;border:0;color:var(--text-2);
  padding:6px 8px;border-radius:var(--r-sm);font-size:13.5px;cursor:pointer;text-align:left;transition:background .12s,color .12s}
aside nav button svg{width:15px;height:15px;flex:none;opacity:.75}
aside nav button:hover{background:var(--hover);color:var(--text)}
aside nav button.on{background:var(--card);color:var(--text);box-shadow:var(--shadow);font-weight:550}
aside nav button.on svg{opacity:1;color:var(--accent)}
.sidefoot{margin-top:auto;display:flex;gap:6px;padding:0 4px}
.iconbtn{display:flex;align-items:center;justify-content:center;width:28px;height:28px;background:none;
  border:1px solid transparent;border-radius:var(--r-sm);color:var(--text-3);cursor:pointer}
.iconbtn:hover{background:var(--hover);border-color:var(--border);color:var(--text)}
.iconbtn svg{width:15px;height:15px}

main{flex:1;min-width:0;overflow:auto;padding:28px 32px 40px}
.inner{max-width:940px;margin:0 auto;display:flex;flex-direction:column;gap:16px}
.page{display:flex;align-items:center;gap:12px;margin-bottom:2px}
.page h1{font-size:19px;font-weight:650;letter-spacing:-.02em}
.page .sp{flex:1}
.card{background:var(--card);border:1px solid var(--border);border-radius:var(--r);box-shadow:var(--shadow)}
.card-head{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--border)}
.card-title{font-size:13px;font-weight:600;letter-spacing:-.01em}
.card-head .sp{flex:1}
.card-body{padding:14px 16px}
.meta{color:var(--text-3);font-size:12.5px}

.pill{display:inline-flex;align-items:center;gap:6px;font-size:12px;padding:2px 9px;border-radius:999px;
  border:1px solid var(--border);background:var(--off-soft);color:var(--text-2)}
.pill.on{background:var(--ok-soft);border-color:transparent;color:var(--ok)}
.pill .dot{width:5px;height:5px;border-radius:50%;background:currentColor}

.switch{position:relative;display:inline-flex;align-items:center;cursor:pointer}
.switch input{position:absolute;opacity:0;width:0;height:0}
.switch .track{width:34px;height:20px;border-radius:999px;background:var(--border-2);transition:background .16s;position:relative}
.switch .track:after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;
  background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.2);transition:transform .16s}
.switch input:checked+.track{background:var(--ok)}
.switch input:checked+.track:after{transform:translateX(14px)}

.btn{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border-radius:var(--r-sm);
  border:1px solid var(--border-2);background:var(--card);color:var(--text);font-size:13px;cursor:pointer;
  transition:background .12s,border-color .12s}
.btn:hover{background:var(--hover)}
.btn.primary{background:var(--text);border-color:var(--text);color:var(--bg)}
.btn.primary:hover{opacity:.88}
.btn:disabled{opacity:.45;cursor:default}
.btn.link{border:0;background:none;color:var(--text-2);padding:0 4px;height:auto}
.btn.link:hover{color:var(--text);background:none}
.btn.link.danger:hover{color:#d0342c}
.btn svg{width:14px;height:14px}

.field{display:flex;flex-direction:column;gap:5px}
.field>span{font-size:12px;color:var(--text-3)}
input[type=text],select,textarea{background:var(--card);border:1px solid var(--border-2);border-radius:var(--r-sm);
  color:var(--text);font-size:13px;padding:6px 9px;outline:none;font-family:inherit;transition:border-color .12s,box-shadow .12s}
input[type=text]:focus,select:focus,textarea:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
select{cursor:pointer;appearance:none;-webkit-appearance:none;padding-right:26px;
  background-image:linear-gradient(45deg,transparent 50%,var(--text-3) 50%),linear-gradient(135deg,var(--text-3) 50%,transparent 50%);
  background-position:calc(100% - 14px) 52%,calc(100% - 9px) 52%;background-size:4px 4px,4px 4px;background-repeat:no-repeat}
textarea{width:100%;min-height:150px;resize:vertical;background:var(--code);
  font-family:ui-monospace,"SF Mono","Fira Code",monospace;font-size:12.5px;line-height:1.75}
textarea::placeholder{color:var(--text-3)}

.urls{display:flex;flex-direction:column}
.url{display:flex;align-items:center;gap:12px;padding:10px 16px;border-bottom:1px solid var(--border)}
.url:last-child{border-bottom:0}
.url .k{width:66px;flex:none;font-size:12.5px;color:var(--text-2)}
.url .v{flex:1;min-width:0;font-family:ui-monospace,"SF Mono",monospace;font-size:12.5px;
  color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.url.disabled .v{color:var(--text-3)}

pre{margin:0;background:var(--code);border:1px solid var(--border);border-radius:var(--r-sm);padding:12px;
  max-height:340px;overflow:auto;font-family:ui-monospace,"SF Mono","Fira Code",monospace;font-size:12.5px;
  line-height:1.7;color:var(--text);white-space:pre-wrap;word-break:break-all}
pre.err{color:#d0342c;border-color:#f0c4c0;background:#fdf5f4}
body.dark pre.err{color:#ff9a90;border-color:#4d2a27;background:#1b1414}

table{width:100%;border-collapse:collapse}
th{text-align:left;font-size:11.5px;font-weight:500;color:var(--text-3);padding:9px 16px;border-bottom:1px solid var(--border);background:transparent}
td{padding:10px 16px;border-bottom:1px solid var(--border);vertical-align:middle;color:var(--text-2)}
tbody tr:last-child td{border-bottom:0}
tbody tr:hover td{background:var(--hover)}
td.n{color:var(--text);font-weight:500}
td.r{text-align:right;white-space:nowrap}
.mono{font-family:ui-monospace,"SF Mono",monospace;font-size:12px}
.tag{display:inline-block;margin-left:6px;font-size:11px;padding:1px 7px;border-radius:999px;
  background:var(--accent-soft);color:var(--accent);border:1px solid var(--accent-border)}
.empty{padding:28px 16px;text-align:center;color:var(--text-3);font-size:13px}
.hide{display:none}
.bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.bar .sp{flex:1}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.form{max-width:600px;display:flex;flex-direction:column;gap:12px}
.form textarea{height:240px}
</style></head>
<body>
<div class="app">
  <aside>
    <div class="brand">subkit</div>
    <nav>
      <button data-view="subs" class="on">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.5-1.5"/></svg>
        订阅
      </button>
      <button data-view="configs">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>
        配置
      </button>
    </nav>
    <div class="sidefoot">
      <button class="iconbtn" id="theme" title="切换主题">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/></svg>
      </button>
    </div>
  </aside>

  <main>
    <div class="inner">
      <section id="view-subs">
        <div class="page">
          <h1>订阅</h1>
          <span class="pill" id="state"><span class="dot"></span>未开启</span>
          <span class="sp"></span>
          <label class="switch" title="开启后外部可访问">
            <input type="checkbox" id="enabled"/><span class="track"></span>
          </label>
        </div>

        <div class="card" style="margin-bottom:16px">
          <div class="card-head"><span class="card-title">订阅地址</span><span class="sp"></span><span class="meta" id="addr-note">未开启时不可访问</span></div>
          <div class="urls" id="urls">
            <div class="url"><span class="k">Clash</span><span class="v mono" id="link-clash"></span><button class="btn link" data-copy="clash">复制</button></div>
            <div class="url"><span class="k">sing-box</span><span class="v mono" id="link-sb"></span><button class="btn link" data-copy="sb">复制</button></div>
            <div class="url"><span class="k">通用</span><span class="v mono" id="link-sub"></span><button class="btn link" data-copy="sub">复制</button></div>
            <div class="url"><span class="k">访问密码</span>
              <input type="text" id="token" placeholder="留空则不校验" style="flex:1;min-width:0"/>
              <button class="btn" id="save-token">保存</button>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <span class="card-title">节点</span>
            <span class="meta" id="stats"></span>
            <span class="sp"></span>
            <button class="btn" id="pick">导入</button>
            <input type="file" id="file" class="hide" accept=".txt,.yaml,.yml,.json,.conf"/>
            <button class="btn" id="preview">预览</button>
            <button class="btn primary" id="save">保存</button>
          </div>
          <div class="card-body">
            <textarea id="sources" placeholder="https://example.com/sub&#10;ss://...&#10;vmess://..."></textarea>
          </div>
        </div>

        <pre id="output" class="hide" style="margin-top:16px"></pre>
      </section>

      <section id="view-configs" class="hide">
        <div class="page">
          <h1>配置</h1><span class="sp"></span>
          <button class="btn primary" id="new-config">新建</button>
        </div>

        <div class="card" style="margin-bottom:16px">
          <div class="card-head"><span class="card-title">模板</span><span class="meta">未绑定时使用内置默认结构</span><span class="sp"></span>
            <button class="btn" id="save-bind">保存</button>
          </div>
          <div class="card-body grid2">
            <label class="field"><span>sing-box</span><select id="bind-singbox"></select></label>
            <label class="field"><span>mihomo</span><select id="bind-mihomo"></select></label>
          </div>
        </div>

        <div class="card"><div id="config-list"></div></div>
      </section>

      <section id="view-config-edit" class="hide">
        <div class="page">
          <h1 id="edit-title">新建配置</h1><span class="sp"></span>
          <button class="btn" id="edit-cancel">取消</button>
          <button class="btn primary" id="edit-save">保存</button>
        </div>
        <div class="card"><div class="card-body">
          <div class="form">
            <label class="field"><span>名称</span><input type="text" id="edit-name"/></label>
            <div class="grid2">
              <label class="field"><span>内核</span>
                <select id="edit-core"><option value="singbox">sing-box</option><option value="mihomo">mihomo</option></select>
              </label>
              <label class="field" id="version-field"><span>版本</span>
                <select id="edit-version">
                  <option value="1.15">1.15</option><option value="1.14">1.14</option>
                  <option value="1.13">1.13</option><option value="1.12">1.12</option><option value="1.11">1.11</option>
                </select>
              </label>
            </div>
            <label class="field"><span>内容</span><textarea id="edit-content" placeholder="{ }"></textarea></label>
            <div class="bar"><button class="btn" id="edit-import">导入文件</button>
            <input type="file" id="edit-file" class="hide" accept=".txt,.yaml,.yml,.json"/></div>
          </div>
        </div></div>
      </section>
    </div>
  </main>
</div>
<script>
const $ = (id) => document.getElementById(id);
const NL = String.fromCharCode(10);
let state = { configs: [], settings: { enabled: false, token: '' }, editingId: null };

function show(view) {
  ['subs', 'configs', 'config-edit'].forEach((v) => $('view-' + v).classList.toggle('hide', v !== view));
  document.querySelectorAll('aside nav button').forEach((b) => {
    b.classList.toggle('on', b.dataset.view === view || (view === 'config-edit' && b.dataset.view === 'configs'));
  });
  if (view === 'configs') loadConfigs();
  if (view === 'subs') loadSubs();
}
document.querySelectorAll('aside nav button').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));

function setOut(text, isErr) {
  const pre = $('output');
  pre.classList.remove('hide');
  pre.classList.toggle('err', !!isErr);
  pre.textContent = text;
}

function renderLinks() {
  const s = state.settings;
  const q = s.token ? '?token=' + encodeURIComponent(s.token) + '&' : '?';
  const base = location.origin + '/sub' + q;
  $('link-clash').textContent = base + 'clash';
  $('link-sb').textContent = base + 'sb';
  $('link-sub').textContent = base + 'sub';
  $('state').className = 'pill' + (s.enabled ? ' on' : '');
  $('state').innerHTML = '<span class="dot"></span>' + (s.enabled ? '已开启' : '未开启');
  $('addr-note').textContent = s.enabled ? '' : '未开启时不可访问';
  $('enabled').checked = s.enabled;
  document.querySelectorAll('#urls .url').forEach((el) => el.classList.toggle('disabled', !s.enabled));
}

document.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
  const el = $('link-' + b.dataset.copy);
  await navigator.clipboard.writeText(el.textContent);
  const t = b.textContent;
  b.textContent = '已复制';
  setTimeout(() => { b.textContent = t; }, 1200);
}));

function configOptions(selected, core) {
  const head = '<option value=""' + (!selected ? ' selected' : '') + '>默认</option>';
  const list = core ? state.configs.filter((c) => c.core === core) : state.configs;
  if (!list.length) return head;
  return head + list.map((c) =>
    '<option value="' + c.id + '"' + (c.id === selected ? ' selected' : '') + '>' +
    c.name + ' · ' + c.core + (c.version ? ' ' + c.version : '') + '</option>').join('');
}

async function loadSubs() {
  const [sRes, srcRes] = await Promise.all([fetch('/api/settings'), fetch('/api/sources')]);
  state.settings = (await sRes.json()).item;
  const sources = (await srcRes.json()).items || [];
  $('token').value = state.settings.token || '';
  $('sources').value = sources.join(NL);
  renderLinks();
}

$('save').addEventListener('click', async () => {
  const sources = $('sources').value.split(NL).map((x) => x.trim()).filter(Boolean);
  const res = await fetch('/api/sources', {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sources }),
  });
  const data = await res.json();
  setOut(data.ok ? '已保存 ' + sources.length + ' 条' : (data.message || '失败'), !data.ok);
});

$('enabled').addEventListener('change', async () => {
  const res = await fetch('/api/settings', {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled: $('enabled').checked, token: $('token').value.trim() }),
  });
  state.settings = (await res.json()).item;
  $('token').value = state.settings.token;
  renderLinks();
});

$('save-token').addEventListener('click', async () => {
  const res = await fetch('/api/settings', {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled: state.settings.enabled, token: $('token').value.trim() }),
  });
  state.settings = (await res.json()).item;
  $('token').value = state.settings.token;
  renderLinks();
});

$('preview').addEventListener('click', async () => {
  const sources = $('sources').value.trim();
  if (!sources) { setOut('订阅源为空', true); return; }
  $('stats').textContent = '...';
  const res = await fetch('/api/build', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sources }),
  });
  const data = await res.json();
  if (!data.ok) {
    $('stats').textContent = '';
    const extra = data.failedSources && data.failedSources.length ? '（' + data.failedSources.length + ' 个源拉取失败）' : '';
    setOut((data.message || '失败') + extra, true);
    return;
  }
  const chips = Object.entries(data.byType || {}).map(([k, v]) => k + ' ' + v).join(' · ');
  $('stats').innerHTML = data.core + (data.version ? ' ' + data.version : '') + ' · ' + data.nodeCount + ' 个节点' + (chips ? ' · ' + chips : '');
  setOut(data.output || '', false);
});

$('pick').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  $('sources').value = [$('sources').value, await f.text()].filter(Boolean).join(NL);
});

async function loadConfigs() {
  const [cRes, sRes] = await Promise.all([fetch('/api/configs'), fetch('/api/settings')]);
  state.configs = (await cRes.json()).items || [];
  state.settings = (await sRes.json()).item;
  $('bind-singbox').innerHTML = configOptions(state.settings.singboxConfigId || '', 'singbox');
  $('bind-mihomo').innerHTML = configOptions(state.settings.mihomoConfigId || '', 'mihomo');

  const list = $('config-list');
  if (!state.configs.length) { list.innerHTML = '<div class="empty">无配置</div>'; return; }
  list.innerHTML = '<table><thead><tr><th>名称</th><th>内核</th><th>版本</th><th>更新</th><th class="r"></th></tr></thead><tbody>' +
    state.configs.map((c) =>
      '<tr><td class="n">' + c.name +
      (c.id === state.settings.singboxConfigId || c.id === state.settings.mihomoConfigId ? '<span class="tag">使用中</span>' : '') +
      '</td>' +
      '<td>' + c.core + '</td><td>' + (c.version || '-') + '</td>' +
      '<td class="mono">' + (c.updatedAt || '').slice(0, 16).replace('T', ' ') + '</td>' +
      '<td class="r"><button class="btn link" data-edit="' + c.id + '">编辑</button> <button class="btn link danger" data-del="' + c.id + '">删除</button></td></tr>'
    ).join('') + '</tbody></table>';
  list.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => openEditor(b.dataset.edit)));
  list.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('删除？')) return;
    await fetch('/api/configs/' + b.dataset.del, { method: 'DELETE' });
    loadConfigs();
  }));
}

$('save-bind').addEventListener('click', async () => {
  const res = await fetch('/api/settings', {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      singboxConfigId: $('bind-singbox').value || '',
      mihomoConfigId: $('bind-mihomo').value || '',
    }),
  });
  state.settings = (await res.json()).item;
  loadConfigs();
});

async function openEditor(id) {
  state.editingId = id || null;
  $('edit-title').textContent = id ? '编辑配置' : '新建配置';
  if (id) {
    const c = (await (await fetch('/api/configs/' + id)).json()).item;
    $('edit-name').value = c.name; $('edit-core').value = c.core;
    $('edit-version').value = c.version || '1.15'; $('edit-content').value = c.content;
  } else {
    $('edit-name').value = ''; $('edit-core').value = 'singbox';
    $('edit-version').value = '1.15'; $('edit-content').value = '';
  }
  syncVersionField();
  show('config-edit');
}

function syncVersionField() {
  $('version-field').classList.toggle('hide', $('edit-core').value === 'mihomo');
}

$('new-config').addEventListener('click', () => openEditor(null));
$('edit-core').addEventListener('change', syncVersionField);
$('edit-cancel').addEventListener('click', () => show('configs'));
$('edit-import').addEventListener('click', () => $('edit-file').click());
$('edit-file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (f) $('edit-content').value = await f.text();
});
$('edit-save').addEventListener('click', async () => {
  const payload = { name: $('edit-name').value.trim(), core: $('edit-core').value,
    version: $('edit-version').value, content: $('edit-content').value };
  if (!payload.name) { alert('缺名称'); return; }
  const res = await fetch(state.editingId ? '/api/configs/' + state.editingId : '/api/configs', {
    method: state.editingId ? 'PUT' : 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!data.ok) { alert(data.message || '保存失败'); return; }
  show('configs');
});

function applyTheme(dark) {
  document.body.classList.toggle('dark', dark);
  localStorage.setItem('subkit-theme', dark ? 'dark' : 'light');
}
$('theme').addEventListener('click', () => applyTheme(!document.body.classList.contains('dark')));
applyTheme(localStorage.getItem('subkit-theme') === 'dark');

loadSubs();
</script>
</body></html>`;
}
