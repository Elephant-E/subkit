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
  --code-bg:#f7f9fb;--side-bg:#fafbfc;--err:#c0392b;
}
body.dark{
  --bg:#111214;--panel:#17181b;--panel-2:#1e2024;--line:#33363c;--line-2:#26282d;
  --text:#eceef1;--text-2:#a8aeb8;--text-3:#7e848f;--accent:#6d9bff;
  --btn:#e9ebef;--btn-hover:#d8dbe1;--btn-text:#111418;
  --code-bg:#16171a;--side-bg:#141519;--err:#ff8b80;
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
aside nav button{background:none;border:0;color:var(--text-2);text-align:left;padding:7px 10px;font-size:13px;cursor:pointer;border-radius:5px}
aside nav button:hover{background:var(--panel-2);color:var(--text)}
aside nav button.on{background:var(--panel-2);color:var(--text)}
main{flex:1;min-width:0;padding:18px 22px 24px;display:flex;flex-direction:column}
.bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px}
.sp{flex:1}
label{font-size:12px;color:var(--text-3);white-space:nowrap}
input[type=text],select,textarea{background:var(--panel);border:1px solid var(--line);border-radius:5px;
  color:var(--text);font-size:13px;padding:7px 9px;outline:none;font-family:inherit}
input[type=text]:focus,select:focus,textarea:focus{border-color:var(--accent)}
select{cursor:pointer;appearance:none;-webkit-appearance:none;padding-right:24px;
  background-image:linear-gradient(45deg,transparent 50%,var(--text-3) 50%),linear-gradient(135deg,var(--text-3) 50%,transparent 50%);
  background-position:calc(100% - 14px) 51%,calc(100% - 9px) 51%;background-size:5px 5px,5px 5px;background-repeat:no-repeat}
button.primary{background:var(--btn);border:1px solid var(--btn);color:var(--btn-text);padding:7px 14px;border-radius:5px;font-size:13px;cursor:pointer}
button.primary:hover{background:var(--btn-hover);border-color:var(--btn-hover)}
button.primary:disabled{opacity:.5;cursor:default}
button.ghost{background:var(--panel);border:1px solid var(--line);color:var(--text-2);padding:7px 12px;border-radius:5px;font-size:13px;cursor:pointer}
button.ghost:hover{border-color:var(--text-3);color:var(--text)}
button.txt{background:none;border:0;color:var(--text-2);font-size:12px;cursor:pointer;padding:0}
button.txt:hover{color:var(--text)}
button.txt.danger:hover{color:var(--err)}
textarea{width:100%;flex:1;min-height:120px;resize:none;color:var(--text);background:var(--code-bg);
  font-family:"SF Mono","Fira Code",ui-monospace,monospace;font-size:12.5px;line-height:1.8}
textarea::placeholder{color:var(--text-3)}
.links{border:1px solid var(--line);border-radius:5px;background:var(--code-bg);margin:10px 0}
.links .row{display:flex;align-items:center;gap:10px;padding:7px 10px;border-bottom:1px solid var(--line-2)}
.links .row:last-child{border-bottom:0}
.links .k{width:64px;color:var(--text-3);font-size:12px;flex:none}
.links .v{flex:1;min-width:0;font-family:"SF Mono",ui-monospace,monospace;font-size:12px;
  color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
pre{background:var(--code-bg);border:1px solid var(--line);border-radius:5px;padding:10px;
  flex:1;min-height:120px;overflow:auto;font-family:"SF Mono","Fira Code",ui-monospace,monospace;
  font-size:12px;line-height:1.75;color:var(--text);white-space:pre-wrap;word-break:break-all}
pre.err{color:var(--err);border-color:var(--err)}
table{width:100%;border-collapse:collapse;font-size:13px}
th{text-align:left;font-weight:400;color:var(--text-3);font-size:12px;padding:0 10px 7px 0;border-bottom:1px solid var(--line)}
td{padding:8px 10px 8px 0;border-bottom:1px solid var(--line-2);color:var(--text-2)}
td.n{color:var(--text)}
td.r{text-align:right;white-space:nowrap}
.mono{font-family:"SF Mono",ui-monospace,monospace;font-size:12px}
.empty{color:var(--text-3);font-size:13px;padding:16px 0}
.hide{display:none}
.form{max-width:620px}
.form .f{margin-bottom:12px}
.form .f label{display:block;margin-bottom:5px}
.form input[type=text],.form select{width:100%}
.form textarea{height:260px;flex:none}
.row2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.stats{color:var(--text-3);font-size:12px}
.stats b{color:var(--text);font-weight:500}
</style></head>
<body>
<div class="app">
  <aside>
    <div class="brand">subkit</div>
    <nav>
      <button data-view="subs" class="on">订阅</button>
      <button data-view="configs">配置</button>
    </nav>
    <div class="sidefoot"><button class="themebtn" id="theme">深色</button></div>
  </aside>

  <main>
    <section id="view-subs">
      <div class="bar">
        <label>订阅</label>
        <select id="sub-select" style="min-width:200px"></select>
        <button class="txt" id="new-sub">新建</button>
        <button class="txt danger" id="del-sub">删除</button>
        <span class="sp"></span>
        <span class="stats" id="stats"></span>
        <button class="primary" id="save">保存</button>
      </div>

      <div class="bar">
        <label>模板</label>
        <select id="sub-config" style="min-width:180px"></select>
        <label id="alt-label">另一内核</label>
        <select id="sub-alt" style="min-width:160px"></select>
        <span class="sp"></span>
        <button class="txt" id="preview">预览</button>
        <button class="txt" id="pick">导入节点</button>
        <input type="file" id="file" class="hide" accept=".txt,.yaml,.yml,.json,.conf"/>
      </div>

      <textarea id="sources" placeholder="https://example.com/sub&#10;ss://...&#10;vmess://..."></textarea>

      <div class="links" id="links">
        <div class="row"><span class="k">Clash</span><span class="v mono" id="link-clash"></span><button class="txt" data-copy="clash">复制</button></div>
        <div class="row"><span class="k">sing-box</span><span class="v mono" id="link-sb"></span><button class="txt" data-copy="sb">复制</button></div>
        <div class="row"><span class="k">通用</span><span class="v mono" id="link-sub"></span><button class="txt" data-copy="sub">复制</button></div>
      </div>

      <pre id="output" class="hide"></pre>
    </section>

    <section id="view-configs" class="hide">
      <div class="bar"><label>配置</label><span class="sp"></span><button class="ghost" id="new-config">新建</button></div>
      <div id="config-list"></div>
    </section>

    <section id="view-config-edit" class="hide">
      <div class="bar"><label id="edit-title">新建配置</label><span class="sp"></span>
        <button class="primary" id="edit-save">保存</button>
        <button class="ghost" id="edit-cancel">取消</button>
      </div>
      <div class="form">
        <div class="f"><label>名称</label><input type="text" id="edit-name"/></div>
        <div class="row2">
          <div class="f"><label>内核</label><select id="edit-core"><option value="singbox">sing-box</option><option value="mihomo">mihomo</option></select></div>
          <div class="f" id="version-field"><label>版本</label>
            <select id="edit-version">
              <option value="1.15">1.15</option><option value="1.14">1.14</option>
              <option value="1.13">1.13</option><option value="1.12">1.12</option><option value="1.11">1.11</option>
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
  </main>
</div>
<script>
const $ = (id) => document.getElementById(id);
const NL = String.fromCharCode(10);
let state = { subs: [], configs: [], current: null, editingId: null };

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

function linksOf(code) {
  const base = location.origin + '/s/' + code;
  $('link-clash').textContent = base + '?clash';
  $('link-sb').textContent = base + '?sb';
  $('link-sub').textContent = base + '?sub';
}

document.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
  const key = b.dataset.copy;
  if (!state.current) return;
  const base = location.origin + '/s/' + state.current.short;
  await navigator.clipboard.writeText(base + '?' + key);
  b.textContent = '已复制';
  setTimeout(() => { b.textContent = '复制'; }, 1200);
}));

async function loadConfigs() {
  const data = await (await fetch('/api/configs')).json();
  state.configs = data.items || [];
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

function configOptions(selected) {
  const head = '<option value=""' + (!selected ? ' selected' : '') + '>默认</option>';
  if (!state.configs.length) return head;
  return head + state.configs.map((c) =>
    '<option value="' + c.id + '"' + (c.id === selected ? ' selected' : '') + '>' +
    c.name + ' · ' + c.core + (c.version ? ' ' + c.version : '') + '</option>').join('');
}

function syncAlt() {
  const primary = state.configs.find((c) => c.id === $('sub-config').value);
  const choices = state.configs.filter((c) => !primary || c.core !== primary.core);
  const cur = state.current && state.current.altConfigId;
  $('sub-alt').innerHTML = '<option value="">无</option>' + choices
    .map((c) => '<option value="' + c.id + '"' + (c.id === cur ? ' selected' : '') + '>' + c.name + ' · ' + c.core + '</option>').join('');
  $('alt-label').classList.toggle('hide', choices.length === 0);
  $('sub-alt').classList.toggle('hide', choices.length === 0);
}

async function loadSubs() {
  const [pRes, cRes] = await Promise.all([fetch('/api/presets'), fetch('/api/configs')]);
  state.subs = (await pRes.json()).items || [];
  state.configs = (await cRes.json()).items || [];

  $('sub-select').innerHTML = state.subs.length
    ? state.subs.map((p) => '<option value="' + p.id + '">' + p.name + '</option>').join('')
    : '<option value="">无订阅</option>';

  const target = state.current && state.subs.find((s) => s.id === state.current.id)
    ? state.current.id
    : (state.subs[0] && state.subs[0].id) || '';
  $('sub-select').value = target;
  await selectSub(target);
}

async function selectSub(id) {
  state.current = state.subs.find((s) => s.id === id) || null;
  $('output').classList.add('hide');
  if (!state.current) {
    $('sources').value = '';
    $('sub-config').innerHTML = configOptions('');
    $('sub-config').disabled = !state.configs.length;
    syncAlt();
    linksOf('none');
    $('link-clash').textContent = '';
    $('link-sb').textContent = '';
    $('link-sub').textContent = '';
    return;
  }
  $('sources').value = state.current.sources.join(NL);
  $('sub-config').innerHTML = configOptions(state.current.configId);
  $('sub-config').disabled = false;
  syncAlt();
  linksOf(state.current.short);
}

$('sub-select').addEventListener('change', (e) => selectSub(e.target.value));
$('sub-config').addEventListener('change', syncAlt);

$('new-sub').addEventListener('click', async () => {
  if (!state.configs.length) { show('configs'); return; }
  const name = prompt('订阅名称');
  if (!name) return;
  const res = await fetch('/api/presets', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, configId: $('sub-config').value || state.configs[0].id, sources: [] }),
  });
  const data = await res.json();
  if (!data.ok) { setOut(data.message || '创建失败', true); return; }
  state.current = data.item;
  await loadSubs();
});

$('del-sub').addEventListener('click', async () => {
  if (!state.current) return;
  if (!confirm('删除订阅「' + state.current.name + '」？')) return;
  await fetch('/api/presets/' + state.current.id, { method: 'DELETE' });
  state.current = null;
  await loadSubs();
});

$('save').addEventListener('click', async () => {
  const sources = $('sources').value.split(NL).map((s) => s.trim()).filter(Boolean);
  const configId = $('sub-config').value;
  const body = { sources, configId: configId || undefined, altConfigId: $('sub-alt').value || undefined };

  if (!state.current) {
    const name = prompt('订阅名称');
    if (!name) return;
    const res = await fetch('/api/presets', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, ...body }),
    });
    const data = await res.json();
    if (!data.ok) { setOut(data.message || '失败', true); return; }
    state.current = data.item;
  } else {
    const res = await fetch('/api/presets/' + state.current.id, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!data.ok) { setOut(data.message || '失败', true); return; }
    state.current = data.item;
  }
  await loadSubs();
  setOut('已保存', false);
});

$('preview').addEventListener('click', async () => {
  const configId = $('sub-config').value;
  const sources = $('sources').value.trim();
  if (!sources) { setOut('订阅源为空', true); return; }
  $('stats').textContent = '...';
  const res = await fetch('/api/build', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ configId, sources }),
  });
  const data = await res.json();
  if (!data.ok) {
    $('stats').textContent = '';
    const extra = data.failedSources && data.failedSources.length ? '（' + data.failedSources.length + ' 个源拉取失败）' : '';
    setOut((data.message || '失败') + extra, true);
    return;
  }
  const chips = Object.entries(data.byType || {}).map(([k, v]) => k + ' ' + v).join(' · ');
  $('stats').innerHTML = '<b>' + data.core + '</b>' + (data.version ? ' ' + data.version : '') + ' · 节点 <b>' + data.nodeCount + '</b>' + (chips ? ' · ' + chips : '');
  setOut(data.output || '', false);
});

$('pick').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  $('sources').value = [$('sources').value, await f.text()].filter(Boolean).join(NL);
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
  $('version-field').classList.toggle('hide', $('edit-core').value === 'mihomo');
  show('config-edit');
}

$('new-config').addEventListener('click', () => openEditor(null));
$('edit-core').addEventListener('change', () => $('version-field').classList.toggle('hide', $('edit-core').value === 'mihomo'));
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

const themeBtn = $('theme');
function applyTheme(dark) {
  document.body.classList.toggle('dark', dark);
  themeBtn.textContent = dark ? '浅色' : '深色';
  localStorage.setItem('subkit-theme', dark ? 'dark' : 'light');
}
themeBtn.addEventListener('click', () => applyTheme(!document.body.classList.contains('dark')));
applyTheme(localStorage.getItem('subkit-theme') === 'dark');

loadSubs();
</script>
</body></html>`;
}
