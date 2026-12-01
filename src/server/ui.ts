export function renderUi(): string {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>subkit</title>
<style>
:root{
  --bg:#0a0a0c; --side:#0e0e11; --panel:#131316; --panel-2:#18181c;
  --line:#26262c; --line-soft:#1d1d22;
  --text:#f1f2f4; --text-2:#a5a9b2; --text-3:#71757f;
  --accent:#5b8cff; --accent-soft:rgba(91,140,255,.12);
  --ok:#3ecf8e; --warn:#e2b04a; --err:#f0616d;
}
*{margin:0;padding:0;box-sizing:border-box}
body{background:var(--bg);color:var(--text);font-size:15px;line-height:1.7;
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
  -webkit-font-smoothing:antialiased}
.shell{display:flex;min-height:100vh}
.side{width:228px;flex:none;background:var(--side);border-right:1px solid var(--line-soft);
  padding:28px 0;position:sticky;top:0;height:100vh;display:flex;flex-direction:column}
.brand{padding:0 22px 30px;display:flex;flex-direction:column;gap:3px}
.brand strong{font-size:17px;font-weight:650;letter-spacing:-.01em;line-height:1.2}
.brand span{font-size:11.5px;color:var(--text-3);letter-spacing:.02em;white-space:nowrap}
.side nav{display:flex;flex-direction:column;gap:2px;padding:0 12px}
.side nav button{background:none;border:0;color:var(--text-2);text-align:left;padding:10px 12px;
  font-size:14px;cursor:pointer;border-radius:8px;transition:.15s}
.side nav button:hover{background:#131418;color:var(--text)}
.side nav button.on{background:#15171c;color:#fff;box-shadow:inset 2px 0 0 var(--accent)}
.side .foot{padding:0 22px;margin-top:auto;font-size:12px;color:var(--text-3);line-height:1.8}
.main{flex:1;min-width:0;padding:40px 48px 80px;max-width:1220px}
.head{margin-bottom:28px}
.head h1{font-size:24px;font-weight:650;letter-spacing:-.01em}
.head p{color:var(--text-2);font-size:14px;margin-top:8px;max-width:760px}
.grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:24px;align-items:start}
@media(max-width:1100px){.grid{grid-template-columns:1fr}}
.card{background:var(--panel);border:1px solid var(--line-soft);border-radius:12px;padding:24px}
.card h3{font-size:13px;font-weight:600;color:var(--text-2);margin-bottom:20px;letter-spacing:.02em}
label{display:block;font-size:13px;font-weight:500;color:var(--text-2);margin-bottom:8px}
.field{margin-bottom:24px}
.hint{color:var(--text-3);font-size:13px;line-height:1.7}
.hint.warn{color:var(--warn)}
input[type=text],select,textarea{width:100%;background:var(--panel-2);border:1px solid var(--line);border-radius:8px;
  color:var(--text);font-size:14.5px;padding:11px 13px;outline:none;transition:.15s;font-family:inherit}
input[type=text]:focus,select:focus,textarea:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
select{appearance:none;-webkit-appearance:none;cursor:pointer;
  background-image:linear-gradient(45deg,transparent 50%,var(--text-3) 50%),linear-gradient(135deg,var(--text-3) 50%,transparent 50%);
  background-position:calc(100% - 18px) 50%,calc(100% - 13px) 50%;background-size:5px 5px,5px 5px;background-repeat:no-repeat}
select option{background:#17171b;color:var(--text)}
textarea{min-height:160px;resize:vertical;font-family:"SF Mono","Fira Code",ui-monospace,monospace;font-size:12.5px;line-height:1.85}
button.solid{background:var(--accent);color:#fff;border:0;padding:11px 20px;border-radius:8px;font-size:14px;font-weight:600;cursor:pointer;transition:.15s}
button.solid:hover{filter:brightness(1.08)}
button.solid:disabled{opacity:.35;cursor:default;filter:none}
button.plain{background:var(--panel-2);border:1px solid var(--line);color:var(--text-2);padding:10px 16px;border-radius:8px;font-size:14px;cursor:pointer;transition:.15s}
button.plain:hover{border-color:#3a3a44;color:var(--text)}
button.link{background:none;border:0;color:var(--accent);font-size:13px;cursor:pointer;padding:0}
button.link:hover{text-decoration:underline;text-underline-offset:3px}
button.danger{background:none;border:0;color:var(--text-3);font-size:13px;cursor:pointer;padding:0}
button.danger:hover{color:var(--err)}
.actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
pre{background:#0c0c0f;border:1px solid var(--line-soft);border-radius:8px;padding:16px;max-height:440px;overflow:auto;
  font-family:"SF Mono","Fira Code",ui-monospace,monospace;font-size:12.5px;line-height:1.8;color:#d6d9e0;white-space:pre-wrap;word-break:break-all}
.stat{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px}
.stat span{font-size:12.5px;color:var(--text-2);background:var(--panel-2);border:1px solid var(--line-soft);padding:4px 10px;border-radius:6px}
.stat b{color:var(--text);font-weight:600}
.chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:16px}
.chip{font-size:12px;color:var(--text-2);background:var(--panel-2);border:1px solid var(--line-soft);padding:3px 10px;border-radius:999px}
.chip em{font-style:normal;color:var(--text);font-weight:600;margin-left:4px}
table{width:100%;border-collapse:collapse}
th{text-align:left;font-size:12px;font-weight:500;color:var(--text-3);padding:0 14px 12px 0;border-bottom:1px solid var(--line)}
td{padding:13px 14px 13px 0;border-bottom:1px solid var(--line-soft);font-size:14px;vertical-align:middle;color:var(--text-2)}
tbody tr:hover td{background:#15151a}
td.name{color:var(--text);font-weight:500}
td.dim{color:var(--text-3);font-size:13px}
td.right{text-align:right;white-space:nowrap}
.empty{border:1px dashed var(--line);border-radius:10px;padding:40px;text-align:center;color:var(--text-3);font-size:14px}
.empty b{display:block;color:var(--text-2);margin-bottom:8px;font-size:15px}
.hide{display:none}
.mono{font-family:"SF Mono","Fira Code",ui-monospace,monospace}
.previewlist{max-height:240px;overflow:auto;border:1px solid var(--line-soft);border-radius:8px;margin-bottom:16px}
.previewlist .r{display:flex;gap:12px;padding:9px 12px;border-bottom:1px solid var(--line-soft);font-size:13px}
.previewlist .r:last-child{border-bottom:0}
.previewlist .r .n{color:var(--text);min-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.previewlist .r .t{color:var(--text-3);font-family:"SF Mono",ui-monospace,monospace;font-size:12px}
#status{font-size:13px;color:var(--text-2)}
</style></head>
<body>
<div class="shell">
  <aside class="side">
    <div class="brand"><strong>subkit</strong><span>订阅管理台</span></div>
    <nav>
      <button data-view="gen" class="on">生成配置</button>
      <button data-view="configs">配置模板</button>
      <button data-view="presets">预设与订阅</button>
      <button data-view="about">使用说明</button>
    </nav>
    <div class="foot">先有配置，再生成<br/>默认不内置任何模板</div>
  </aside>

  <main class="main">
    <section id="view-gen">
      <div class="head">
        <h1>生成配置</h1>
        <p>选择一份模板，把订阅链接或节点链接放进去，生成 sing-box / mihomo 配置。</p>
      </div>
      <div class="grid">
        <div class="card">
          <h3>输入</h3>
          <div class="field">
            <label>配置模板</label>
            <select id="gen-config"></select>
            <div class="hint" id="gen-config-hint" style="margin-top:10px"></div>
          </div>
          <div class="field">
            <label>备用配置（可选，另一种内核）</label>
            <select id="gen-alt-config"></select>
            <div class="hint" style="margin-top:8px">填了之后，同一个订阅地址会按客户端 UA 自动返回对应格式：Clash 系拿 YAML，sing-box 系拿 JSON。</div>
          </div>
          <div class="field">
            <label>订阅源 / 节点</label>
            <textarea id="sources" placeholder="每行一条，可以混着放：&#10;https://example.com/sub&#10;ss://...&#10;vmess://...&#10;也可以直接粘贴整份 Clash YAML / sing-box JSON"></textarea>
            <div class="actions" style="margin-top:10px">
              <button class="link" id="pick-file">从文件导入</button>
              <input type="file" id="file" class="hide" accept=".txt,.yaml,.yml,.json,.conf"/>
              <span class="hint" id="src-count"></span>
            </div>
          </div>
          <div class="actions">
            <button class="solid" id="run">生成</button>
            <button class="plain" id="save-preset">保存为预设</button>
            <span class="hint" id="status"></span>
          </div>
        </div>

        <div class="card" id="result">
          <h3>输出</h3>
          <div id="result-empty" class="hint">还没有生成。左边填好内容后点「生成」。</div>
          <div id="result-body" class="hide">
            <div class="stat" id="stats"></div>
            <div class="chips" id="chips"></div>
            <div class="previewlist" id="preview"></div>
            <div class="actions" style="margin:16px 0">
              <button class="plain" id="copy">复制</button>
              <button class="plain" id="download">下载</button>
            </div>
            <pre id="output"></pre>
          </div>
        </div>
      </div>
    </section>

    <section id="view-configs" class="hide">
      <div class="head">
        <h1>配置模板</h1>
        <p>模板决定输出结构（DNS、入站、分组、规则）。默认没有任何模板，需要自己新建或导入。</p>
      </div>
      <div class="actions" style="margin-bottom:20px">
        <button class="solid" id="new-config">新建配置</button>
        <span class="hint">支持 sing-box JSON 与 mihomo YAML</span>
      </div>
      <div id="config-list"></div>
    </section>

    <section id="view-config-edit" class="hide">
      <div class="head"><h1 id="edit-title">新建配置</h1><p>粘贴完整模板内容，保存后会出现在「生成配置」的下拉里。</p></div>
      <div class="card" style="max-width:760px">
        <div class="field"><label>名称</label><input type="text" id="edit-name" placeholder="例如：家里 · sing-box 1.15"/></div>
        <div class="grid" style="grid-template-columns:1fr 1fr;gap:20px">
          <div class="field"><label>内核</label>
            <select id="edit-core"><option value="singbox">sing-box</option><option value="mihomo">mihomo</option></select>
          </div>
          <div class="field" id="version-field"><label>sing-box 版本</label>
            <select id="edit-version">
              <option value="1.15">1.15</option>
              <option value="1.14">1.14</option>
              <option value="1.13">1.13</option>
              <option value="1.12">1.12</option>
              <option value="1.11">1.11</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label>模板内容</label>
          <textarea id="edit-content" style="min-height:240px" placeholder="粘贴完整模板 JSON / YAML"></textarea>
          <div class="actions" style="margin-top:10px"><button class="link" id="edit-import">从文件导入</button><input type="file" id="edit-file" class="hide" accept=".txt,.yaml,.yml,.json"/></div>
        </div>
        <div class="actions">
          <button class="solid" id="edit-save">保存</button>
          <button class="plain" id="edit-cancel">取消</button>
          <span class="hint" id="edit-status"></span>
        </div>
      </div>
    </section>

    <section id="view-presets" class="hide">
      <div class="head">
        <h1>预设与订阅</h1>
        <p>把「配置 + 订阅源」存成预设，得到的 /s/&lt;code&gt; 可以直接填到客户端里当订阅地址。同一个地址会自动按客户端 UA 返回对应格式，也可以加参数强制：<span class="mono">?clash</span> / <span class="mono">?sb</span> / <span class="mono">?sub</span>（base64）。</p>
      </div>
      <div id="preset-list"></div>
    </section>

    <section id="view-about" class="hide">
      <div class="head"><h1>使用说明</h1></div>
      <div class="card" style="max-width:820px">
        <h3>三步</h3>
        <div class="hint" style="line-height:2.1">
          1 · 打开「配置模板」→ 新建配置，粘贴一份 sing-box JSON 或 mihomo YAML，填名称保存。<br/>
          2 · 回「生成配置」，选中刚建的模板，在订阅源里填入订阅链接或节点链接，点生成。<br/>
          3 · 需要长期订阅就点「保存为预设」，复制 /s/&lt;code&gt; 填进客户端。
        </div>
        <h3 style="margin-top:28px">支持的输入</h3>
        <div class="hint" style="line-height:2.1">
          订阅链接（自动按客户端 UA 探测格式）、单条或多条节点分享链接、Clash YAML、sing-box JSON、base64 列表；也可从文件导入。
        </div>
        <h3 style="margin-top:28px">版本差异</h3>
        <div class="hint" style="line-height:2.1">
          sing-box 1.11 用旧版 DNS 写法，1.12 起改用新写法；anytls 需要 1.12+，生成时会按模板里的版本号自动过滤。
        </div>
      </div>
    </section>
  </main>
</div>
<script>
const $ = (id) => document.getElementById(id);
const NL = String.fromCharCode(10);
let state = { configs: [], presets: [], editingId: null, output: '' };

function show(view) {
  ['gen', 'configs', 'config-edit', 'presets', 'about'].forEach((v) => {
    $('view-' + v).classList.toggle('hide', v !== view);
  });
  document.querySelectorAll('.side nav button').forEach((b) => {
    b.classList.toggle('on', b.dataset.view === view || (view === 'config-edit' && b.dataset.view === 'configs'));
  });
  if (view === 'configs' || view === 'gen') loadConfigs();
  if (view === 'presets') loadPresets();
}

document.querySelectorAll('.side nav button').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));

function sources() { return $('sources').value.trim(); }

function updateCount() {
  const n = sources().split(NL).map((x) => x.trim()).filter(Boolean).length;
  $('src-count').textContent = n ? String(n) + ' 条' : '';
}

$('sources').addEventListener('input', updateCount);
$('pick-file').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  $('sources').value = [$('sources').value, await f.text()].filter(Boolean).join(NL);
  updateCount();
  $('status').textContent = '已导入 ' + f.name;
});

async function loadConfigs() {
  const res = await fetch('/api/configs');
  const data = await res.json();
  state.configs = data.items || [];

  const sel = $('gen-config');
  sel.innerHTML = state.configs.length
    ? state.configs.map((c) => '<option value="' + c.id + '">' + c.name + ' · ' + c.core + (c.version ? ' ' + c.version : '') + '</option>').join('')
    : '<option value="">（还没有配置）</option>';
  const alt = $('gen-alt-config');
  alt.innerHTML = '<option value="">（不使用）</option>' + state.configs
    .map((c) => '<option value="' + c.id + '">' + c.name + ' · ' + c.core + '</option>').join('');

  $('gen-config-hint').innerHTML = state.configs.length
    ? '模板决定输出结构；要改结构去「配置模板」。'
    : '<span class="warn">还没有配置。请先到「配置模板」新建或导入一份，再回来生成。</span>';
  $('run').disabled = state.configs.length === 0;

  const list = $('config-list');
  if (!state.configs.length) {
    list.innerHTML = '<div class="empty"><b>还没有配置模板</b>点上面的「新建配置」，粘贴一份 sing-box JSON 或 mihomo YAML。</div>';
    return;
  }
  list.innerHTML = '<table><thead><tr><th>名称</th><th>内核</th><th>版本</th><th>更新时间</th><th class="right">操作</th></tr></thead><tbody>' +
    state.configs.map((c) =>
      '<tr><td class="name">' + c.name + '</td><td class="dim">' + c.core + '</td><td class="dim">' + (c.version || '-') + '</td>' +
      '<td class="dim">' + (c.updatedAt || '').slice(0, 19).replace('T', ' ') + '</td>' +
      '<td class="right"><button class="link" data-edit="' + c.id + '">编辑</button> &nbsp; <button class="danger" data-del="' + c.id + '">删除</button></td></tr>'
    ).join('') + '</tbody></table>';

  list.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => openEditor(b.dataset.edit)));
  list.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('删除该配置？引用它的预设将无法生成。')) return;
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
  $('version-field').classList.toggle('hide', $('edit-core').value === 'mihomo');
  show('config-edit');
}

$('edit-core').addEventListener('change', () => {
  $('version-field').classList.toggle('hide', $('edit-core').value === 'mihomo');
});

$('new-config').addEventListener('click', () => openEditor(null));
$('edit-cancel').addEventListener('click', () => show('configs'));
$('edit-import').addEventListener('click', () => $('edit-file').click());
$('edit-file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  $('edit-content').value = await f.text();
  $('edit-status').textContent = '已导入 ' + f.name;
});

$('edit-save').addEventListener('click', async () => {
  const payload = {
    name: $('edit-name').value.trim(),
    core: $('edit-core').value,
    version: $('edit-version').value.trim(),
    content: $('edit-content').value,
  };
  if (!payload.name) { $('edit-status').textContent = '请填名称'; return; }
  const res = await fetch(state.editingId ? '/api/configs/' + state.editingId : '/api/configs', {
    method: state.editingId ? 'PUT' : 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!data.ok) { $('edit-status').textContent = data.message || '保存失败'; return; }
  show('configs');
});

$('run').addEventListener('click', async () => {
  const btn = $('run');
  btn.disabled = true;
  $('status').textContent = '生成中…';
  try {
    const res = await fetch('/api/build', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ configId: $('gen-config').value, sources: sources() }),
    });
    const data = await res.json();
    if (!data.ok) {
      let msg = data.message || '失败';
      if (data.failedSources && data.failedSources.length) {
        msg += '（' + data.failedSources.length + ' 个订阅源拉取失败，可能是对方拦截了数据中心 IP，可改用节点链接或在服务端配置 FETCH_PROXY）';
      }
      $('status').textContent = msg;
      return;
    }
    state.output = data.output || '';
    $('result-empty').classList.add('hide');
    $('result-body').classList.remove('hide');
    $('output').textContent = state.output;
    $('stats').innerHTML = '<span>内核 <b>' + data.core + '</b></span>' +
      (data.version ? '<span>版本 <b>' + data.version + '</b></span>' : '') +
      '<span>节点 <b>' + data.nodeCount + '</b></span>' +
      (data.failedSources && data.failedSources.length ? '<span style="color:#b48a3a">失败源 ' + data.failedSources.length + '</span>' : '');
    $('chips').innerHTML = Object.entries(data.byType || {}).map(([k, v]) => '<span class="chip">' + k + ' ' + v + '</span>').join('');
    $('preview').innerHTML = (data.preview || []).slice(0, 30).map((n) =>
      '<div class="r"><span class="n">' + n.tag + '</span><span class="t">' + n.type + ' · ' + n.server + '</span></div>').join('');
    $('status').textContent = '完成';
  } catch (err) {
    $('status').textContent = err.message;
  } finally {
    btn.disabled = state.configs.length === 0;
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
  if (!configId) { $('status').textContent = '还没有配置'; return; }
  const name = prompt('预设名称');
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
  $('status').textContent = data.ok ? '已保存：/s/' + data.short : (data.message || '保存失败');
});

async function loadPresets() {
  const [pRes, cRes] = await Promise.all([fetch('/api/presets'), fetch('/api/configs')]);
  const presets = (await pRes.json()).items || [];
  const configs = (await cRes.json()).items || [];
  const nameOf = {};
  configs.forEach((c) => { nameOf[c.id] = c.name; });

  const list = $('preset-list');
  if (!presets.length) {
    list.innerHTML = '<div class="empty"><b>还没有预设</b>去「生成配置」里填好内容，点「保存为预设」。</div>';
    return;
  }
  list.innerHTML = '<table><thead><tr><th>名称</th><th>配置</th><th>源</th><th>订阅地址</th><th class="right">操作</th></tr></thead><tbody>' +
    presets.map((p) =>
      '<tr><td class="name">' + p.name + '</td><td class="dim">' + (nameOf[p.configId] || '(配置已删除)') + '</td>' +
      '<td class="dim">' + p.sources.length + '</td>' +
      '<td class="mono" style="font-size:12px;color:#888">/s/' + (p.short || '') + '</td>' +
      '<td class="right"><button class="link" data-copy="' + (p.short || '') + '">复制</button> &nbsp; <button class="danger" data-del="' + p.id + '">删除</button></td></tr>'
    ).join('') + '</tbody></table>';

  list.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    await navigator.clipboard.writeText(location.origin + '/s/' + b.dataset.copy);
    b.textContent = '已复制';
  }));
  list.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('删除该预设？')) return;
    await fetch('/api/presets/' + b.dataset.del, { method: 'DELETE' });
    loadPresets();
  }));
}

loadConfigs();
</script>
</body></html>`;
}
