/* 前端脚本片段：nodes */
export const PART = `  const data = await api('/api/settings', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ disabledNodes: list }),
  });
  if (!data) return null;
  state.settings = data.item;
  return data.item;
}

async function loadNodes() {
  const data = await api('/api/nodes');
  if (!data) return;
  state.nodes = data.items || [];
  const manual = document.getElementById('manual-nodes');
  if (manual && !manual.dataset.touched) manual.value = (state.settings.manualNodes || []).join(NL);
  const types = Array.from(new Set(state.nodes.map((n) => n.type))).sort();
  const origins = Array.from(new Set(state.nodes.map((n) => n.origin).filter(Boolean))).sort();
  const osel = document.getElementById('node-origin');
  const ocur = osel.value;
  osel.innerHTML = '<option value="">全部来源</option>' + origins.map((o) => '<option value="' + esc(o) + '">' + esc(o) + '</option>').join('');
  osel.value = ocur;
  const sel = document.getElementById('node-type');
  const cur = sel.value;
  sel.innerHTML = '<option value="">全部协议</option>' + types.map((t) => '<option value="' + esc(t) + '">' + esc(t) + '</option>').join('');
  sel.value = cur;
  refreshSelects();
  renderNodes();
}

const COLLAPSED = new Set();

function renderNodes() {
  const q = (document.getElementById('node-search').value || '').trim().toLowerCase();
  const type = document.getElementById('node-type').value;
  const origin = document.getElementById('node-origin').value;
  const all = state.nodes || [];
  const list = all.filter((n) =>
    (!origin || n.origin === origin) && (!type || n.type === type) &&
    (!q || n.tag.toLowerCase().includes(q) || n.server.toLowerCase().includes(q) || n.type.includes(q)));
  document.getElementById('node-count').textContent = all.filter((n) => !n.disabled).length + ' / ' + all.length;

  const byType = {};
  all.forEach((n) => { byType[n.type] = (byType[n.type] || 0) + 1; });
  document.getElementById('node-meta').textContent = Object.entries(byType).map(([k, v]) => k + ' ' + v).join(' · ');

  const body = document.getElementById('node-body');
  if (list.length === 0) {
    body.innerHTML = '<div class="empty">没有节点</div>';
    return;
  }

  const groups = new Map();
  list.forEach((n) => {
    const key = n.country || '其他';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(n);
  });

  const ordered = Array.from(groups.entries()).sort((a, b) => {
    if (a[0] === '其他') return 1;
    if (b[0] === '其他') return -1;
    return b[1].length - a[1].length;
  });

  body.innerHTML = ordered.map(([country, nodes]) => {
    const flag = nodes[0].flag || '';
    const on = nodes.filter((n) => !n.disabled).length;
    const allOn = on === nodes.length;
    const collapsed = COLLAPSED.has(country);
    const rows = nodes.map((n) =>
      '<div class="grp-row node-cols' + (n.disabled ? ' off' : '') + '">' +
      '<span class="cell-name" title="' + esc(n.tag) + '">' + esc(n.tag) + '</span>' +
      '<span>' + esc(n.type) + '</span>' +
      '<span class="mono" title="' + esc(n.server) + '">' + esc(n.server) + '</span>' +
      '<span class="mono">' + esc(String(n.port)) + '</span>' +
      '<span>' + esc(n.transport || '-') + '</span>' +
      '<span class="mono">' + esc(n.origin || '-') + '</span>' +
      '<span class="r"><label class="switch"><input type="checkbox" data-node="' + esc(n.key) + '" aria-label="启用 ' + esc(n.tag) + '"' +
      (n.disabled ? '' : ' checked') + '/><span class="track"></span></label></span></div>').join('');

    return '<section class="grp' + (collapsed ? ' collapsed' : '') + '" data-country="' + esc(country) + '">' +
      '<div class="grp-head">' +
      '<div class="grp-toggle" data-collapse="' + esc(country) + '" role="button" tabindex="0" aria-expanded="' + String(!collapsed) + '">' +
      '<span class="chev"></span><span class="grp-flag">' + esc(flag || '·') + '</span>' +
      '<span class="grp-name">' + esc(country) + '</span><span class="grp-count">' + on + '/' + nodes.length + '</span></div>' +
      '<span class="sp"></span>' +
      '<label class="switch"><input type="checkbox" data-grp="' + esc(country) + '"' + (allOn ? ' checked' : '') +
      ' aria-label="启用 ' + esc(country) + ' 组"/><span class="track"></span></label></div>' +
      '<div class="grp-body">' + rows + '</div></section>';
  }).join('');

  body.querySelectorAll('[data-node]').forEach((el) => el.addEventListener('change', async () => {
    const key = el.dataset.node;
    const disabled = new Set((state.settings.disabledNodes || []));
    if (el.checked) disabled.delete(key); else disabled.add(key);
    const item = await saveDisabled(Array.from(disabled));
    if (!item) { el.checked = !el.checked; return; }
    const node = state.nodes.find((x) => x.key === key);
    if (node) node.disabled = !el.checked;
    renderNodes();
  }));

  body.querySelectorAll('[data-grp]').forEach((el) => el.addEventListener('change', async () => {
    const country = el.dataset.grp;
    const nodes = (state.nodes || []).filter((n) => (n.country || '其他') === country);
    const disabled = new Set((state.settings.disabledNodes || []));
    if (el.checked) nodes.forEach((n) => disabled.delete(n.key));
    else nodes.forEach((n) => disabled.add(n.key));
    const item = await saveDisabled(Array.from(disabled));
    if (!item) { el.checked = !el.checked; return; }
    nodes.forEach((n) => { n.disabled = !el.checked; });
    toast((el.checked ? '已启用 ' : '已禁用 ') + country + '（' + nodes.length + ' 个）');
    renderNodes();
  }));

  body.querySelectorAll('.grp-head').forEach((head) => {
    const country = head.querySelector('[data-collapse]').dataset.collapse;
    const toggle = () => {
      if (COLLAPSED.has(country)) COLLAPSED.delete(country); else COLLAPSED.add(country);
      renderNodes();
    };
    head.addEventListener('click', (e) => {
      if (e.target.closest('.switch')) return;
      toggle();
    });
    head.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (e.target.closest('.switch')) return;
      e.preventDefault();
      toggle();
    });
  });
}

let manualTimer = null;

async function saveManual(silent) {
  const list = (document.getElementById('manual-nodes').value || '').split(NL).map((x) => x.trim()).filter(Boolean);
  const data = await api('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ manualNodes: list }) });
  if (!data) return;
  state.settings = data.item;
  if (!silent) toast('已保存 ' + list.length + ' 条节点');
  loadNodes();
  loadOverview();
}

$('pick-node-file').addEventListener('click', () => $('node-file').click());
$('node-file').addEventListener('change', async (e) => {
  const input = e.target;
  const f = input.files && input.files[0];
  if (!f) return;
  const text = await f.text();
  input.value = '';
  const data = await api('/api/parse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
  if (!data) return;
  if (!data.count) { toast('文件里没有可识别的节点', true); return; }
  const box = $('manual-nodes');
  const existing = box.value.split(NL).map((x) => x.trim()).filter(Boolean);
  const merged = Array.from(new Set([...existing, ...(data.uris || [])]));
  box.value = merged.join(NL);
  toast('已导入 ' + data.exported + ' 个节点，记得点保存');
});

let parseTimer = null;

let lastParseToast = '';

function parseToast(msg, isErr) {
  if (msg === lastParseToast) return;
  lastParseToast = msg;
  toast(msg, isErr, 4000);
}

async function previewManual(text) {
  if (!text.trim()) { lastParseToast = ''; return; }
  let data = null;
  try {
    const res = await fetch('/api/parse', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    data = await res.json();
  } catch {
    parseToast('解析请求失败', true);
    return;
  }
  if (!data) { parseToast('解析请求失败', true); return; }
  if (data.count === 0) {
    parseToast('没有解析出节点' + (data.invalid && data.invalid.length ? '，无法识别：' + data.invalid[0].slice(0, 40) : ''), true);
    return;
  }
  const names = (data.nodes || []).map((n) => n.tag).slice(0, 6).join('、');
  const more = data.count > 6 ? ' 等 ' + data.count + ' 个' : '';
  parseToast('识别 ' + data.count + ' 个节点（' + data.format + '）：' + names + more +
    (data.invalid && data.invalid.length ? '；另有 ' + data.invalid.length + ' 行未识别' : ''));
}

document.getElementById('manual-nodes').addEventListener('input', () => {
  const el = document.getElementById('manual-nodes');
  el.dataset.touched = '1';
  const text = el.value;
  clearTimeout(manualTimer);
  manualTimer = setTimeout(() => { saveManual(true); }, 900);
  clearTimeout(parseTimer);
  parseTimer = setTimeout(() => { previewManual(text); }, 450);
});

document.getElementById('save-manual').addEventListener('click', () => saveManual(false));

document.getElementById('node-search').addEventListener('input', renderNodes);
document.getElementById('node-type').addEventListener('change', renderNodes);
document.getElementById('node-origin').addEventListener('change', renderNodes);
document.getElementById('node-enable-all').addEventListener('click', async () => {
  if (!confirm('启用全部节点？')) return;
  const item = await saveDisabled([]);
  if (item) { (state.nodes || []).forEach((n) => { n.disabled = false; }); renderNodes(); toast('已全部启用'); }
});
document.getElementById('node-disable-all').addEventListener('click', async () => {
  if (!confirm('禁用全部节点？订阅将没有可用节点')) return;
  const item = await saveDisabled((state.nodes || []).map((n) => n.key));
  if (item) { (state.nodes || []).forEach((n) => { n.disabled = true; }); renderNodes(); toast('已全部禁用'); }
});

async function boot() {
  try {
    const res = await fetch('/api/clients');
    const data = await res.json();
    CLIENTS = Array.isArray(data.items) ? data.items : [];
  } catch {
    CLIENTS = [];
  }
  const kindSel = document.getElementById('edit-core');
  if (kindSel) kindSel.innerHTML = CLIENTS.map((c) => '<option value="' + c.kind + '">' + c.label + '</option>').join('');
  enhanceAllSelects();
  loadSubs();
  loadSources();
  loadOverview();
  loadNodes();
}

boot();
`;
