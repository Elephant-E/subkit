export function renderUi(): string {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>subkit</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><rect width='16' height='16' fill='%23111'/><rect x='3' y='7' width='10' height='2' fill='%23e8e8ea'/></svg>"/>
<style>
*{margin:0;padding:0;box-sizing:border-box}
:root{
  --bg:#ffffff;--panel:#ffffff;--panel-2:#f2f4f7;--line:#c8ced7;--line-2:#e4e8ee;
  --text:#111418;--text-2:#4c545f;--text-3:#7b8390;--accent:#2f6fed;
  --btn:#1f2328;--btn-hover:#333941;--btn-text:#ffffff;
  --code-bg:#f7f9fb;--side-bg:#fafbfc;
}
body.dark{
  --bg:#111214;--panel:#17181b;--panel-2:#1e2024;--line:#33363c;--line-2:#26282d;
  --text:#eceef1;--text-2:#a8aeb8;--text-3:#7e848f;--accent:#6d9bff;
  --btn:#e9ebef;--btn-hover:#d8dbe1;--btn-text:#111418;
  --code-bg:#16171a;--side-bg:#141519;
}
html{background:var(--bg)}
body{background:var(--bg);color:var(--text);font-size:13px;line-height:1.6;
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
  -webkit-font-smoothing:antialiased}
.app{display:flex;min-height:100vh}
aside{width:168px;flex:none;background:var(--side-bg);border-right:1px solid var(--line-2);padding:18px 0;display:flex;flex-direction:column}
.brand{padding:0 16px 18px;font-size:15px;font-weight:600;letter-spacing:-.01em;color:var(--text)}
.sidefoot{margin-top:auto;padding:0 14px 6px}
.themebtn{width:100%;background:none;border:1px solid var(--line);color:var(--text-2);
  border-radius:5px;padding:5px 8px;font-size:12px;cursor:pointer;text-align:left}
.themebtn:hover{border-color:var(--text-3);color:var(--text)}
aside nav{display:flex;flex-direction:column;padding:0 8px}
aside nav button{background:none;border:0;color:var(--text-2);text-align:left;padding:7px 10px;
  font-size:13px;cursor:pointer;border-radius:5px}
aside nav button:hover{background:var(--panel-2);color:var(--text)}
aside nav button.on{background:var(--panel-2);color:var(--text)}
main{flex:1;min-width:0;padding:20px 24px 40px}
.bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px}
.bar .sp{flex:1}
label{font-size:12px;color:var(--text-3);white-space:nowrap}
input[type=text],select,textarea{background:var(--panel);border:1px solid var(--line);border-radius:5px;
  color:var(--text);font-size:13px;padding:7px 9px;outline:none;font-family:inherit}
input[type=text]:focus,select:focus,textarea:focus{border-color:var(--accent)}
select{cursor:pointer;appearance:none;-webkit-appearance:none;padding-right:24px;
  background-image:linear-gradient(45deg,transparent 50%,var(--text-3) 50%),linear-gradient(135deg,var(--text-3) 50%,transparent 50%);
  background-position:calc(100% - 14px) 51%,calc(100% - 9px) 51%;background-size:5px 5px,5px 5px;background-repeat:no-repeat}
button{font-family:inherit}
button.primary{background:var(--btn);border:1px solid var(--btn);color:var(--btn-text);padding:7px 14px;border-radius:5px;font-size:13px;cursor:pointer}
button.primary:hover{background:var(--btn-hover);border-color:var(--btn-hover)}
button.primary:disabled{opacity:.4;cursor:default}
button.ghost{background:var(--panel);border:1px solid var(--line);color:var(--text-2);padding:7px 12px;border-radius:5px;font-size:13px;cursor:pointer}
button.ghost:hover{border-color:var(--text-3);color:var(--text)}
button.ghost:disabled{opacity:.4;cursor:default}
button.txt{background:none;border:0;color:var(--text-2);font-size:12px;cursor:pointer;padding:0}
button.txt:hover{color:var(--text)}
button.txt.danger:hover{color:#d0342c}
.split{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;
  height:calc(100vh - 106px);min-height:320px}
.split>*{min-width:0;min-height:0}
.rightcol{display:flex;flex-direction:column;min-height:0}
.rightcol .outbar{flex:none}
@media(max-width:1000px){.split{grid-template-columns:1fr}}
textarea{width:100%;height:100%;min-height:0;resize:none;color:var(--text);background:var(--code-bg);
  font-family:"SF Mono","Fira Code",ui-monospace,monospace;font-size:12.5px;line-height:1.8}
textarea::placeholder{color:var(--text-3)}
pre{background:var(--code-bg);border:1px solid var(--line);border-radius:5px;padding:10px;
  flex:1;min-height:0;height:auto;overflow:auto;
  font-family:"SF Mono","Fira Code",ui-monospace,monospace;font-size:12px;line-height:1.75;color:var(--text);
  white-space:pre-wrap;word-break:break-all}
.outbar{display:flex;gap:10px;align-items:center;margin-bottom:8px;font-size:12px;color:var(--text-3)}
.outbar b{color:var(--text);font-weight:500}
pre.err{color:#c0392b;border-color:#e2b1ac;background:#fdf4f3}
body.dark pre.err{color:#ff8b80;border-color:#5a3330;background:#1f1716}
table{width:100%;border-collapse:collapse;font-size:13px}
th{text-align:left;font-weight:400;color:var(--text-3);font-size:12px;padding:0 10px 7px 0;border-bottom:1px solid var(--line)}
td{padding:8px 10px 8px 0;border-bottom:1px solid var(--line-2);color:var(--text-2)}
td.n{color:var(--text)}
td.r{text-align:right;white-space:nowrap}
.mono{font-family:"SF Mono",ui-monospace,monospace;font-size:12px}
.empty{color:var(--text-3);font-size:13px;padding:18px 0}
.hide{display:none}
.form{max-width:620px}
.form .f{margin-bottom:12px}
.form .f label{display:block;margin-bottom:5px}
.form input[type=text],.form select{width:100%}
.form textarea{height:280px}
.row2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
</style></head>
<body>
<div class="app">
  <aside>
    <div class="brand">subkit</div>
    <nav>
      <button data-view="gen" class="on">生成</button>
      <button data-view="configs">配置</button>
      <button data-view="presets">预设</button>
    </nav>
    <div class="sidefoot"><button class="themebtn" id="theme">深色</button></div>
  </aside>

  <main>
    <section id="view-gen">
      <div class="bar">
        <label>配置</label>
        <select id="gen-config" style="min-width:220px"></select>
        <label id="alt-label">另一内核</label>
        <select id="gen-alt-config" style="min-width:180px" title="保存预设时一起存下，同一个订阅地址按客户端返回对应格式"></select>
        <span class="sp"></span>
        <span class="outbar" id="status" style="margin:0"></span>
        <button class="primary" id="run">生成</button>
        <button class="ghost" id="save-preset">保存为预设</button>
      </div>
      <div class="split">
        <textarea id="sources" placeholder="https://example.com/sub&#10;ss://...&#10;vmess://..."></textarea>
        <div class="rightcol">
          <div class="outbar">
            <span id="stats"></span>
            <span class="sp" style="flex:1"></span>
            <button class="txt" id="pick-file">导入文件</button>
            <input type="file" id="file" class="hide" accept=".txt,.yaml,.yml,.json,.conf"/>
            <button class="txt" id="copy">复制</button>
            <button class="txt" id="download">下载</button>
          </div>
          <pre id="output"></pre>
        </div>
      </div>
    </section>

    <section id="view-configs" class="hide">
      <div class="bar">
        <label>配置</label>
        <span class="sp"></span>
        <button class="ghost" id="new-config">新建</button>
      </div>
      <div id="config-list"></div>
    </section>

    <section id="view-config-edit" class="hide">
      <div class="bar"><label id="edit-title">新建配置</label><span class="sp"></span>
        <button class="primary" id="edit-save">保存</button>
        <button class="ghost" id="edit-cancel">取消</button>
        <span class="outbar" id="edit-status" style="margin:0"></span>
      </div>
      <div class="form">
        <div class="f"><label>名称</label><input type="text" id="edit-name"/></div>
        <div class="row2">
          <div class="f"><label>内核</label><select id="edit-core"><option value="singbox">sing-box</option><option value="mihomo">mihomo</option></select></div>
          <div class="f" id="version-field"><label>版本</label>
            <select id="edit-version">
              <option value="1.15">1.15</option><option value="1.14">1.14</option>
              <option value="1.13">1.13</option><option value="1.12">1.12</option>
              <option value="1.11">1.11</option>
            </select>
          </div>
        </div>
        <div class="f"><label>内容</label>
          <textarea id="edit-content" placeholder="{ }"></textarea>
          <div style="margin-top:6px"><button class="txt" id="edit-import">导入文件</button>
          <input type="file" id="edit-file" class="hide" accept=".txt,.yaml,.yml,.json"/></div>
        </div>
      </div>
    </section>

    <section id="view-presets" class="hide">
      <div class="bar"><label>预设</label></div>
      <div id="preset-list"></div>
    </section>
  </main>
</div>
<script>
const $ = (id) => document.getElementById(id);
const NL = String.fromCharCode(10);
let state = { configs: [], presets: [], editingId: null, output: '' };

function show(view) {
  ['gen', 'configs', 'config-edit', 'presets'].forEach((v) => {
    $('view-' + v).classList.toggle('hide', v !== view);
  });
  document.querySelectorAll('aside nav button').forEach((b) => {
    b.classList.toggle('on', b.dataset.view === view || (view === 'config-edit' && b.dataset.view === 'configs'));
  });
  if (view === 'configs' || view === 'gen') loadConfigs();
  if (view === 'presets') loadPresets();
}

document.querySelectorAll('aside nav button').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));

function sources() { return $('sources').value.trim(); }

$('gen-config').addEventListener('change', () => loadConfigs());
$('pick-file').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  $('sources').value = [$('sources').value, await f.text()].filter(Boolean).join(NL);
});

async function loadConfigs() {
  const data = await (await fetch('/api/configs')).json();
  state.configs = data.items || [];

  $('gen-config').innerHTML = state.configs.length
    ? state.configs.map((c) => '<option value="' + c.id + '">' + c.name + ' · ' + c.core + (c.version ? ' ' + c.version : '') + '</option>').join('')
    : '<option value="">无配置</option>';
  $('run').disabled = false;
  const altSelect = $('gen-alt-config');
  const primary = state.configs.find((c) => c.id === $('gen-config').value) || state.configs[0];
  const altChoices = state.configs.filter((c) => !primary || c.core !== primary.core);
  altSelect.innerHTML = '<option value="">无</option>' + altChoices
    .map((c) => '<option value="' + c.id + '">' + c.name + ' · ' + c.core + '</option>').join('');
  $('alt-label').classList.toggle('hide', altChoices.length === 0);
  altSelect.classList.toggle('hide', altChoices.length === 0);

  const list = $('config-list');
  if (!state.configs.length) { list.innerHTML = '<div class="empty">无配置</div>'; return; }
  list.innerHTML = '<table><thead><tr><th>名称</th><th>内核</th><th>版本</th><th>更新</th><th class="r"></th></tr></thead><tbody>' +
    state.configs.map((c) =>
      '<tr><td class="n">' + c.name + '</td><td>' + c.core + '</td><td>' + (c.version || '-') + '</td>' +
      '<td class="mono">' + (c.updatedAt || '').slice(0, 16).replace('T', ' ') + '</td>' +
      '<td class="r"><button class="txt" data-edit="' + c.id + '">编辑</button> <button class="txt danger" data-del="' + c.id + '">删除</button></td></tr>'
    ).join('') + '</tbody></table>';

  list.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => openEditor(b.dataset.edit)));
  list.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('删除？')) return;
    await fetch('/api/configs/' + b.dataset.del, { method: 'DELETE' });
    loadConfigs();
  }));
}

async function openEditor(id) {
  state.editingId = id || null;
  $('edit-title').textContent = id ? '编辑配置' : '新建配置';
  $('edit-status').textContent = '';
  if (id) {
    const c = (await (await fetch('/api/configs/' + id)).json()).item;
    $('edit-name').value = c.name;
    $('edit-core').value = c.core;
    $('edit-version').value = c.version || '1.15';
    $('edit-content').value = c.content;
  } else {
    $('edit-name').value = '';
    $('edit-core').value = 'singbox';
    $('edit-version').value = '1.15';
    $('edit-content').value = '';
  }
  syncVersionField();
  show('config-edit');
}

function syncVersionField() {
  $('version-field').classList.toggle('hide', $('edit-core').value === 'mihomo');
}

$('edit-core').addEventListener('change', syncVersionField);
$('new-config').addEventListener('click', () => openEditor(null));
$('edit-cancel').addEventListener('click', () => show('configs'));
$('edit-import').addEventListener('click', () => $('edit-file').click());
$('edit-file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  $('edit-content').value = await f.text();
});

$('edit-save').addEventListener('click', async () => {
  const payload = {
    name: $('edit-name').value.trim(),
    core: $('edit-core').value,
    version: $('edit-version').value,
    content: $('edit-content').value,
  };
  if (!payload.name) { $('edit-status').textContent = '缺名称'; return; }
  const res = await fetch(state.editingId ? '/api/configs/' + state.editingId : '/api/configs', {
    method: state.editingId ? 'PUT' : 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!data.ok) { $('edit-status').textContent = data.message || '失败'; return; }
  show('configs');
});

function showError(msg) {
  $('stats').innerHTML = '';
  const pre = $('output');
  pre.classList.add('err');
  pre.textContent = msg;
  $('status').textContent = '';
}

$('run').addEventListener('click', async () => {
  const btn = $('run');
  if (!state.configs.length) { showError('没有配置：先在「配置」里新建一份模板'); return; }
  if (!sources()) { showError('订阅源为空'); return; }
  btn.disabled = true;
  btn.textContent = '生成中';
  $('status').textContent = '';
  try {
    const res = await fetch('/api/build', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ configId: $('gen-config').value, sources: sources() }),
    });
    const data = await res.json();
    if (!data.ok) {
      const extra = data.failedSources && data.failedSources.length ? '（' + data.failedSources.length + ' 个源拉取失败）' : '';
      showError((data.message || '生成失败') + extra);
      return;
    }
    state.output = data.output || '';
    const pre = $('output');
    pre.classList.remove('err');
    pre.textContent = state.output;
    const chips = Object.entries(data.byType || {}).map(([k, v]) => k + ' ' + v).join(' · ');
    $('stats').innerHTML = '<b>' + data.core + '</b>' + (data.version ? ' ' + data.version : '') +
      ' · 节点 <b>' + data.nodeCount + '</b>' + (chips ? ' · ' + chips : '') +
      (data.failedSources && data.failedSources.length ? ' · 失败源 ' + data.failedSources.length : '');
    $('status').textContent = '';
  } catch (err) {
    showError(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '生成';
  }
});

$('copy').addEventListener('click', async () => {
  if (!state.output) return;
  await navigator.clipboard.writeText(state.output);
  $('status').textContent = '已复制';
});

$('download').addEventListener('click', () => {
  if (!state.output) return;
  const cfg = state.configs.find((c) => c.id === $('gen-config').value);
  const blob = new Blob([state.output], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = cfg && cfg.core === 'mihomo' ? 'config.yaml' : 'config.json';
  a.click();
  URL.revokeObjectURL(a.href);
});

$('save-preset').addEventListener('click', async () => {
  const configId = $('gen-config').value;
  if (!configId) { $('status').textContent = '无配置'; return; }
  const name = prompt('名称');
  if (!name) return;
  const res = await fetch('/api/presets', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name,
      configId,
      altConfigId: $('gen-alt-config').value || undefined,
      sources: sources().split(NL).filter(Boolean),
    }),
  });
  const data = await res.json();
  $('status').textContent = data.ok ? '/s/' + data.short : (data.message || '失败');
});

async function loadPresets() {
  const [pRes, cRes] = await Promise.all([fetch('/api/presets'), fetch('/api/configs')]);
  const presets = (await pRes.json()).items || [];
  const configs = (await cRes.json()).items || [];
  const nameOf = {};
  configs.forEach((c) => { nameOf[c.id] = c.name; });

  const list = $('preset-list');
  if (!presets.length) { list.innerHTML = '<div class="empty">无预设</div>'; return; }
  list.innerHTML = '<table><thead><tr><th>名称</th><th>配置</th><th>源</th><th>订阅地址</th><th class="r"></th></tr></thead><tbody>' +
    presets.map((p) =>
      '<tr><td class="n">' + p.name + '</td><td>' + (nameOf[p.configId] || '-') +
      (p.altConfigId ? ' / ' + (nameOf[p.altConfigId] || '-') : '') + '</td>' +
      '<td>' + p.sources.length + '</td>' +
      '<td class="mono">/s/' + (p.short || '') + '</td>' +
      '<td class="r"><button class="txt" data-copy="' + (p.short || '') + '">复制</button> <button class="txt danger" data-del="' + p.id + '">删除</button></td></tr>'
    ).join('') + '</tbody></table>';

  list.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    await navigator.clipboard.writeText(location.origin + '/s/' + b.dataset.copy);
    b.textContent = '已复制';
  }));
  list.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('删除？')) return;
    await fetch('/api/presets/' + b.dataset.del, { method: 'DELETE' });
    loadPresets();
  }));
}

const themeBtn = $('theme');
function applyTheme(dark) {
  document.body.classList.toggle('dark', dark);
  themeBtn.textContent = dark ? '浅色' : '深色';
  localStorage.setItem('subkit-theme', dark ? 'dark' : 'light');
}
themeBtn.addEventListener('click', () => applyTheme(!document.body.classList.contains('dark')));
applyTheme(localStorage.getItem('subkit-theme') === 'dark');

loadConfigs();
</script>
</body></html>`;
}
