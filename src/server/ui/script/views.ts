/* 前端脚本片段：views */
export const PART = `  ['subs', 'sources', 'nodes', 'configs', 'settings'].forEach((v) => $('view-' + v).classList.toggle('hide', v !== view));
  document.querySelectorAll('aside nav button').forEach((b) => {
    b.classList.toggle('on', b.dataset.view === view);
  });
  if (view === 'configs') loadConfigs();
  if (view === 'subs') { loadSubs(); loadOverview(); }
  if (view === 'sources') { loadSubs(); loadSources(); }
  if (view === 'nodes') loadNodes();
  if (view === 'settings') loadSettings();
}
document.querySelectorAll('aside nav button').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));


function fmtBytes(n) {
  if (!n) return '0';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i += 1; }
  return v.toFixed(v >= 100 ? 0 : 1) + ' ' + units[i];
}

let CLIENTS = [];
const targets = () => [['', '自适应'], ['sub', '通用']].concat(CLIENTS.map((c) => [c.param, c.label]));

function renderStatePill(enabled) {
  const el = document.getElementById('ov-state');
  if (!el) return;
  el.textContent = enabled ? '已开启' : '已关闭';
}

function renderLinks() {
  const s = state.settings;
  const seg = s.token || '';
  const host = document.getElementById('urls');
  const rows = targets().map((t) => {
    const url = seg ? location.origin + '/sub?token=' + encodeURIComponent(seg) + (t[0] ? '&' + t[0] : '') : '';
    return '<div class="row"><span class="k">' + t[1] + '</span><span class="v">' +
      (url || '—') + '</span><button class="btn link" aria-label="复制 ' + esc(t[1]) + ' 订阅链接" data-copy="' + t[0] + '" data-url="' + esc(url) + '">复制</button></div>';
  });
  host.innerHTML = rows.join('');
  const copyUrl = async (url, btn) => {
    if (!url) { toast('订阅未开启', true); return; }
    await navigator.clipboard.writeText(url);
    if (btn) {
      const t = btn.textContent;
      btn.textContent = '已复制';
      setTimeout(() => { btn.textContent = t; }, 1000);
    } else {
      toast('已复制');
    }
  };
  host.querySelectorAll('.row').forEach((row) => {
    const btn = row.querySelector('[data-copy]');
    row.addEventListener('click', (e) => {
      if (e.target === btn) return;
      copyUrl(btn.dataset.url, null);
    });
  });
  host.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => copyUrl(b.dataset.url, b)));
  renderStatePill(s.enabled);
  $('enabled').checked = s.enabled;
  host.querySelectorAll('.row').forEach((el) => el.classList.toggle('off', !s.enabled));
}

async function loadOverview() {
  const [status, nodes] = await Promise.all([api('/api/status'), api('/api/nodes')]);
  if (!status || !nodes) return;

  const clients = nodes.clients || {};
  const total = nodes.enabled || 1;
  const bound = status.bound || {};
  const matrix = CLIENTS.map((meta) => [meta.label, clients[meta.kind] || 0, meta.kind]);
  document.getElementById('client-total').textContent = '共 ' + (nodes.enabled || 0) + ' 个启用节点';
  if ((nodes.enabled || 0) === 0) {
    document.getElementById('client-matrix').innerHTML = '<div class="empty">没有节点</div>';
    document.getElementById('type-chips').innerHTML = '';
    document.getElementById('type-total').textContent = '';
    document.getElementById('ov-nodes').textContent = '0';
    document.getElementById('ov-sources').textContent = String(status.sources ?? 0);
    document.getElementById('ov-failed').textContent = String((status.sourceStatus || []).filter((x) => !x.ok).length);
    renderStatePill(status.enabled);
    return;
  }
  document.getElementById('client-matrix').innerHTML = matrix.map(([name, n, kind]) => {
    const pct = total > 0 ? Math.round((n / total) * 100) : 0;
    const tpl = bound[kind] ? '' : '<span class="tag-warn">未配置模板</span>';
    return '<div class="mrow"><span class="k">' + name + '</span><progress max="100" value="' + pct + '"></progress><span class="n">' + n + '</span>' + tpl + '</div>';
  }).join('');

  const byType = {};
  (nodes.items || []).filter((n) => !n.disabled).forEach((n) => { byType[n.type] = (byType[n.type] || 0) + 1; });
  const entries = Object.entries(byType).sort((a, b) => b[1] - a[1]);
  document.getElementById('type-total').textContent = entries.length + ' 种协议';
  document.getElementById('type-chips').innerHTML = entries.map(([k, v]) => '<span class="chip">' + k + '<b>' + v + '</b></span>').join('') || '<span class="empty">没有节点</span>';
  document.getElementById('ov-nodes').textContent = String(nodes.enabled ?? 0);
  document.getElementById('ov-sources').textContent = String(status.sources ?? 0);
  document.getElementById('ov-failed').textContent = String((status.sourceStatus || []).filter((x) => !x.ok).length);
  renderStatePill(status.enabled);
  const latest = (status.sourceStatus || []).map((x) => x.updatedAt).sort().pop();
  document.getElementById('ov-updated').textContent = latest ? '更新于 ' + new Date(latest).toLocaleString() : '';
}

async function loadSubs() {
  const [sRes, srcRes] = await Promise.all([fetch('/api/settings'), fetch('/api/sources')]);
  state.settings = (await sRes.json()).item;
  state.sources = ((await srcRes.json()).items || []);
  renderLinks();
}

async function loadSources() {
  const [srcRes, stRes] = await Promise.all([fetch('/api/sources'), fetch('/api/status')]);
  const items = ((await srcRes.json()).items || []);
  const st = await stRes.json();
  state.sources = items;
  const byHost = {};
  ((st.sourceStatus) || []).forEach((x) => { byHost[x.host] = x; });
  const tbody = document.getElementById('source-body');
  document.getElementById('src-count').textContent = items.length + ' 个';
  if (items.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty">没有源</td></tr>';
    return;
  }
  tbody.innerHTML = items.map((url, i) => {
    let host = url;
    try { const u = new URL(url); host = u.host + u.pathname; } catch { /* 原样 */ }
    const st2 = byHost[host] || {};
    const used = (st2.upload || 0) + (st2.download || 0);
    const traffic = st2.total ? fmtBytes(used) + ' / ' + fmtBytes(st2.total) : used ? fmtBytes(used) : '—';
    const expire = st2.expire ? new Date(st2.expire * 1000).toLocaleDateString() : '—';
    const when = st2.updatedAt ? new Date(st2.updatedAt).toLocaleString() : '—';
    const badgeTitle = st2.error ? ' title="' + esc(st2.error) + '"' : '';
    const badge = st2.host
      ? (st2.ok ? '<span class="st ok"' + badgeTitle + '>正常</span>' : '<span class="st bad"' + badgeTitle + '>失败</span>')
      : '<span class="st">未拉取</span>';
    return '<tr><td class="mono" title="' + esc(url) + '">' + esc(host) + '</td><td class="mono">' + esc(traffic) +
      '</td><td class="mono">' + esc(expire) + '</td><td class="mono">' + esc(String(st2.nodes ?? '—')) +
      '</td><td class="mono">' + esc(when) + '</td><td>' + badge +
      '</td><td class="r"><button class="btn link" data-test-src="' + i + '">测试</button> ' +
      '<button class="btn link danger" data-del-src="' + i + '">删除</button></td></tr>';
  }).join('');
  tbody.querySelectorAll('[data-test-src]').forEach((b) => b.addEventListener('click', async () => {
    const url = state.sources[Number(b.dataset.testSrc)];
    if (!url) return;
    b.disabled = true;
    b.textContent = '测试中';
    const data = await api('/api/source-test', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) });
    b.disabled = false;
    b.textContent = '测试';
    if (!data) return;
    if (data.ok) toast('可用：' + data.nodes + ' 个节点 · ' + data.format);
    else toast((data.stage === 'target' ? '目标不可用：' : '抓取失败：') + (data.message || '未知原因'), true, 8000);
  }));

  tbody.querySelectorAll('[data-del-src]').forEach((b) => b.addEventListener('click', async () => {
    const idx = Number(b.dataset.delSrc);
    const next = state.sources.slice();
    const removed = next.splice(idx, 1)[0];
    if (!confirm('删除该源？' + String.fromCharCode(10) + removed)) return;
    const data = await api('/api/sources', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sources: next }) });
    if (!data) return;
    toast('已删除');
    loadSources();
    loadOverview();
  }));
}

let lastFocused = null;
`;
