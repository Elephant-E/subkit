/* 管理面板前端脚本（独立文件）。__CLIENTS__ 在渲染时替换为客户端元数据。 */
export const UI_SCRIPT = `
const $ = (id) => document.getElementById(id);
const NL = String.fromCharCode(10);

const SEL_CHEVRON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>';

function closeAllSelects(except) {
  document.querySelectorAll('.sel.open').forEach((el) => {
    if (el !== except) {
      el.classList.remove('open');
      const pop = el.querySelector('.sel-pop');
      if (pop) pop.classList.add('hide');
    }
  });
}

function enhanceSelect(sel) {
  if (!sel || sel.dataset.enhanced) return;
  sel.dataset.enhanced = '1';
  const wrap = document.createElement('div');
  wrap.className = 'sel';
  sel.parentNode.insertBefore(wrap, sel);
  wrap.appendChild(sel);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sel-btn';
  btn.setAttribute('aria-haspopup', 'listbox');
  const label = document.createElement('span');
  label.className = 'sel-label';
  btn.innerHTML = SEL_CHEVRON;
  btn.insertBefore(label, btn.firstChild);
  const pop = document.createElement('div');
  pop.className = 'sel-pop hide';
  pop.setAttribute('role', 'listbox');
  wrap.appendChild(btn);
  wrap.appendChild(pop);

  const rebuild = () => {
    pop.innerHTML = Array.from(sel.options).map((o, i) =>
      '<button type="button" role="option" class="sel-opt' + (o.selected ? ' on' : '') + '" data-i="' + i + '">' + esc(o.textContent) + '</button>').join('');
    const cur = sel.options[sel.selectedIndex];
    label.textContent = cur ? cur.textContent : '';
  };
  rebuild();
  sel.refreshCustom = rebuild;

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = wrap.classList.contains('open');
    closeAllSelects(wrap);
    if (!isOpen) {
      wrap.classList.remove('sel-up');
      wrap.classList.add('open');
      pop.classList.remove('hide');
      const rect = btn.getBoundingClientRect();
      const popH = Math.min(pop.scrollHeight + 8, 272);
      const viewportH = window.innerHeight || document.documentElement.clientHeight;
      const spaceBelow = viewportH - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const flipUp = spaceBelow < popH && spaceAbove > spaceBelow;
      wrap.classList.toggle('sel-up', flipUp);
      wrap.classList.toggle('sel-down-tight', !flipUp && spaceBelow < popH);
      // 横向贴边：按左右可容纳空间选择对齐方式，溢出更小的一侧优先
      const viewportW = window.innerWidth || document.documentElement.clientWidth;
      const popW = Math.min(Math.max(pop.scrollWidth, btn.offsetWidth), viewportW - 32);
      const overflowLeftAnchor = Math.max(0, rect.left + popW - (viewportW - 8));
      const overflowRightAnchor = Math.max(0, popW - rect.right + 8);
      const useRight = overflowRightAnchor < overflowLeftAnchor;
      wrap.classList.toggle('sel-end', useRight);
      pop.classList.toggle('sel-narrow', useRight ? overflowRightAnchor > 0 : overflowLeftAnchor > 0);
    } else {
      wrap.classList.remove('open', 'sel-up', 'sel-down-tight', 'sel-end');
      pop.classList.remove('sel-narrow');
      pop.classList.add('hide');
    }
  });
  pop.addEventListener('click', (e) => {
    const opt = e.target.closest('.sel-opt');
    if (!opt) return;
    sel.selectedIndex = Number(opt.dataset.i);
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    wrap.classList.remove('open');
    pop.classList.add('hide');
    rebuild();
    btn.focus();
  });
  sel.addEventListener('change', rebuild);
}

function enhanceAllSelects() {
  document.querySelectorAll('select:not([data-enhanced])').forEach(enhanceSelect);
}

function refreshSelects() {
  document.querySelectorAll('select[data-enhanced]').forEach((sel) => { if (sel.refreshCustom) sel.refreshCustom(); });
}

function toast(msg, isErr, duration) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.className = 'toast show' + (isErr ? ' err' : '');
  clearTimeout(el.__t);
  const ms = typeof duration === 'number' ? duration : Math.min(6000, 2200 + String(msg).length * 40);
  el.__t = setTimeout(() => { el.className = 'toast'; }, ms);
}

async function api(path, init) {
  try {
    const res = await fetch(path, init);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      toast(data.message || ('请求失败 ' + res.status), true);
      return null;
    }
    return data;
  } catch (err) {
    toast('网络错误：' + (err && err.message ? err.message : '未知'), true);
    return null;
  }
}
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let state = { configs: [], nodes: [], settings: { enabled: false, token: '', disabledNodes: [] }, editingId: null };

function show(view) {
  ['subs', 'sources', 'nodes', 'configs', 'settings'].forEach((v) => $('view-' + v).classList.toggle('hide', v !== view));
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
    const badge = st2.host ? (st2.ok ? '<span class="st ok">正常</span>' : '<span class="st bad">失败</span>') : '<span class="st">未拉取</span>';
    return '<tr><td class="mono" title="' + esc(url) + '">' + esc(host) + '</td><td class="mono">' + esc(traffic) +
      '</td><td class="mono">' + esc(expire) + '</td><td class="mono">' + esc(String(st2.nodes ?? '—')) +
      '</td><td class="mono">' + esc(when) + '</td><td>' + badge +
      '</td><td class="r"><button class="btn link danger" data-del-src="' + i + '">删除</button></td></tr>';
  }).join('');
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
let editLastFocused = null;

function modalFocusables() {
  return Array.from(document.querySelectorAll('#add-modal button, #add-modal textarea'));
}

function openAddModal() {
  const modal = document.getElementById('add-modal');
  lastFocused = document.activeElement;
  const mainEl = document.querySelector('main');
  if (mainEl) mainEl.setAttribute('inert', '');
  modal.classList.remove('hide');
  const input = document.getElementById('add-input');
  input.value = '';
  input.focus();
  modal.addEventListener('keydown', trapFocus);
}

function trapFocus(e) {
  if (e.key !== 'Tab') return;
  const items = modalFocusables();
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

function closeAddModal() {
  const modal = document.getElementById('add-modal');
  modal.removeEventListener('keydown', trapFocus);
  modal.classList.add('hide');
  const mainEl = document.querySelector('main');
  if (mainEl) mainEl.removeAttribute('inert');
  if (lastFocused && lastFocused.focus) lastFocused.focus();
}

$('add-source').addEventListener('click', openAddModal);
$('add-cancel').addEventListener('click', closeAddModal);
document.getElementById('add-modal').addEventListener('click', (e) => {
  if (e.target && e.target.id === 'add-modal') closeAddModal();
});
document.getElementById('edit-modal').addEventListener('click', (e) => {
  if (e.target && e.target.id === 'edit-modal') closeEditModal();
});
document.addEventListener('click', () => closeAllSelects());
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  closeAllSelects();
  closeAddModal();
  const em = document.getElementById('edit-modal');
  if (em && !em.classList.contains('hide')) closeEditModal();
});

$('add-confirm').addEventListener('click', async () => {
  const raw = document.getElementById('add-input').value || '';
  const urls = raw.split(new RegExp('[' + String.fromCharCode(10, 13) + ']+')).map((x) => x.trim())
    .filter((x) => x.indexOf('http://') === 0 || x.indexOf('https://') === 0);
  if (urls.length === 0) { toast('没有识别到订阅链接', true); return; }
  const next = [...(state.sources || []), ...urls];
  const data = await api('/api/sources', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sources: next }) });
  if (!data) return;
  closeAddModal();
  toast('已添加 ' + urls.length + ' 条，正在拉取节点…');
  const fetched = await api('/api/nodes?refresh=1');
  await Promise.all([loadSources(), loadOverview()]);
  await loadNodes();
  if (fetched) toast('已添加 ' + urls.length + ' 条，解析 ' + fetched.enabled + ' 个节点');
});

$('refresh-src').addEventListener('click', async () => {
  toast('正在刷新…');
  const data = await api('/api/nodes?refresh=1');
  if (data) await loadSources();
  await loadOverview();
  if (data) toast('已刷新 ' + data.total + ' 个节点');
});

$('enabled').addEventListener('change', async () => {
  const data = await api('/api/settings', {
    method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled: $('enabled').checked }),
  });
  if (!data) { $('enabled').checked = state.settings.enabled; return; }
  state.settings = data.item;
  renderLinks();
  toast(state.settings.enabled ? '已开启订阅' : '已关闭订阅');
});

$('pick').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  const text = await f.text();
  const urls = text.split(new RegExp('[' + String.fromCharCode(10, 13) + ']+')).map((x) => x.trim())
    .filter((x) => x.indexOf('http://') === 0 || x.indexOf('https://') === 0);
  if (urls.length === 0) { toast('文件里没有订阅链接', true); return; }
  const data = await api('/api/sources', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sources: [...(state.sources || []), ...urls] }) });
  if (!data) return;
  toast('已导入 ' + urls.length + ' 条，正在拉取节点…');
  const fetched = await api('/api/nodes?refresh=1');
  await loadSources();
  await loadNodes();
  if (fetched) toast('已导入 ' + urls.length + ' 条，解析 ' + fetched.enabled + ' 个节点');
});

async function loadSettings() {
  const s = (await (await fetch('/api/settings')).json()).item;
  state.settings = s;
  $('set-token').value = s.token || '';
  $('set-emoji').checked = !!(s.naming && s.naming.emoji);
  $('set-prefix').checked = !!(s.naming && s.naming.prefix);
  $('set-sort').checked = !!(s.naming && s.naming.sort);
  $('set-total').value = s.traffic && s.traffic.total ? String(s.traffic.total) : '';
  $('set-used').value = s.traffic && s.traffic.used ? String(s.traffic.used) : '';
  $('set-expire').value = s.traffic && s.traffic.expire ? String(s.traffic.expire) : '';
  $('set-mask').value = (s.mask && s.mask.mode) || 'off';
  $('set-mask-target').value = (s.mask && s.mask.target) || '';
  $('set-fetch-proxy').value = s.fetchProxy || '';
  $('set-update-interval').value = s.updateInterval || 6;
}

$('save-settings').addEventListener('click', async () => {
  const num = (v) => { const n = Number(String(v).trim()); return Number.isFinite(n) && n > 0 ? n : 0; };
  const body = {
    token: $('set-token').value.trim(),
    naming: { emoji: $('set-emoji').checked, prefix: $('set-prefix').checked, sort: $('set-sort').checked },
    traffic: { total: num($('set-total').value), used: num($('set-used').value), expire: num($('set-expire').value) },
    mask: { mode: $('set-mask').value, target: $('set-mask-target').value.trim() },
    fetchProxy: $('set-fetch-proxy').value.trim(),
    updateInterval: Number($('set-update-interval').value) || 6,
  };
  const before = state.settings || {};
  const tokenChanged = body.token !== (before.token || '');
  if (tokenChanged) {
    const msg = body.token
      ? '更换主密码后旧订阅地址立即失效，继续？'
      : '清空主密码会重新生成，旧订阅地址立即失效，继续？';
    if (!confirm(msg)) return;
  }
  const data = await api('/api/settings', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!data) return;
  state.settings = data.item;
  $('set-token').value = data.item.token || '';
  toast('设置已保存');
  renderLinks();
});

const kindLabel = (kind) => (CLIENTS.find((c) => c.kind === kind) || {}).label || kind;

function isBound(c) {
  return (state.settings.bindings || {})[c.core] === c.id;
}


function useCell(c) {
  const on = isBound(c);
  return '<td class="r"><label class="switch" aria-label="使用 ' + esc(c.name) + '">' +
    '<input type="checkbox" data-bind="' + esc(c.id) + '" data-core="' + esc(c.core) + '"' + (on ? ' checked' : '') +
    '/><span class="track"></span></label></td>';
}

async function bindConfig(id, core, on) {
  const patch = { bindings: { [core]: on ? id : '' } };
  const data = await api('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch) });
  if (!data) return false;
  state.settings = data.item;
  toast(on ? '已绑定 ' + (kindLabel(core) || core) + ' 模板' : '已取消 ' + (kindLabel(core) || core) + ' 绑定');
  return true;
}

async function loadConfigs() {
  const [cRes, sRes] = await Promise.all([fetch('/api/configs'), fetch('/api/settings')]);
  state.configs = (await cRes.json()).items || [];
  state.settings = (await sRes.json()).item;
  const list = $('config-list');
  const countEl = document.getElementById('config-count');
  if (countEl) countEl.textContent = state.configs.length + ' 个';
  if (!state.configs.length) { list.innerHTML = '<div class="empty">没有模板</div>'; return; }
  const hasSingbox = state.configs.some((c) => c.core === 'singbox');
  const order = CLIENTS.map((m) => m.kind);
  const sortKey = (c) => {
    const i = order.indexOf(c.core);
    return i < 0 ? order.length : i;
  };
  const sorted = state.configs.slice().sort((a, b) => sortKey(a) - sortKey(b) || a.name.localeCompare(b.name));

  const head = '<tr><th>名称</th>' + (hasSingbox ? '<th class="col-version">版本</th>' : '') +
    '<th class="col-updated">更新</th><th class="col-use">使用</th><th class="col-act"></th></tr>';
  const rows = [];
  let lastKind = null;
  for (const c of sorted) {
    if (c.core !== lastKind) {
      lastKind = c.core;
      const bound = (state.settings.bindings || {})[c.core] ? '<span class="tag">使用中</span>' : '';
      rows.push('<tr class="tpl-section"><td colspan="' + (hasSingbox ? 5 : 4) + '">' +
        '<span class="tpl-section-name">' + esc(kindLabel(c.core) || c.core) + '</span>' +
        '<span class="tpl-section-count">' + state.configs.filter((x) => x.core === c.core).length + ' 个</span>' + bound + '</td></tr>');
    }
    rows.push('<tr><td class="n">' + esc(c.name) + '</td>' +
      (hasSingbox ? '<td class="mono col-version">' + esc(c.core === 'singbox' ? (c.version || '-') : '') + '</td>' : '') +
      '<td class="mono col-updated">' + (c.updatedAt ? new Date(c.updatedAt).toLocaleString('zh-CN', { hour12: false }) : '-') + '</td>' +
      useCell(c) +
      '<td class="r col-act"><button class="btn link" data-edit="' + esc(c.id) + '">编辑</button> ' +
      '<button class="btn link danger" data-del="' + esc(c.id) + '" data-name="' + esc(c.name) + '">删除</button></td></tr>');
  }
  list.innerHTML = '<table class="tpl-table"><thead>' + head + '</thead><tbody>' + rows.join('') + '</tbody></table>';
  list.querySelectorAll('[data-bind]').forEach((el) => el.addEventListener('change', async () => {
    const ok = await bindConfig(el.dataset.bind, el.dataset.core, el.checked);
    if (!ok) { el.checked = !el.checked; return; }
    loadConfigs();
    loadOverview();
  }));
  list.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => openEditor(b.dataset.edit)));
  list.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.del;
    const boundKind = Object.entries(state.settings.bindings || {}).find(([, v]) => v === id)?.[0] || '';
    const bound = boundKind !== '';
    const label = b.dataset.name || '该模板';
    const ask = bound ? '「' + label + '」正在使用中，删除后订阅会失效，继续？' : '删除「' + label + '」？';
    if (!confirm(ask)) return;
    const ok = await api('/api/configs/' + id, { method: 'DELETE' });
    if (!ok) return;
    if (bound) {
      await api('/api/settings', {
        method: 'PUT', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ bindings: { [boundKind]: '' } }),
      });
      toast('已删除并解除绑定');
    } else {
      toast('已删除');
    }
    loadConfigs();
  }));
}

async function openEditor(id) {
  state.editingId = id || null;
  $('edit-title').textContent = id ? '编辑模板' : '新建模板';
  if (id) {
    const c = (await (await fetch('/api/configs/' + id)).json()).item;
    $('edit-name').value = c.name; $('edit-core').value = c.core;
    $('edit-content').value = c.content;
    if (c.version) $('edit-version').value = c.version;
  } else {
    $('edit-name').value = ''; $('edit-core').value = 'singbox';
    $('edit-content').value = '';
    $('edit-content').dataset.skeleton = '1';
    fillSkeleton('singbox');
  }
  syncVersionField();
  editDirty = false;
  editLastFocused = document.activeElement;
  const mainEl = document.querySelector('main');
  if (mainEl) mainEl.setAttribute('inert', '');
  document.getElementById('edit-modal').classList.remove('hide');
  enhanceAllSelects();
  document.getElementById('edit-name').focus();
}

let editDirty = false;

function closeEditModal(force) {
  if (!force && editDirty && !confirm('放弃未保存的修改？')) return false;
  editDirty = false;
  document.getElementById('edit-modal').classList.add('hide');
  const mainEl = document.querySelector('main');
  if (mainEl) mainEl.removeAttribute('inert');
  if (editLastFocused && editLastFocused.focus) editLastFocused.focus();
  return true;
}

const SB_VERSIONS = [['1.15', '1.15'], ['1.14', '1.14'], ['1.13', '1.13'], ['1.12', '1.12'], ['1.11', '1.11']];

function syncVersionField() {
  const isSingbox = $('edit-core').value === 'singbox';
  const sel = $('edit-version');
  if (isSingbox && sel.options.length !== SB_VERSIONS.length) {
    sel.innerHTML = SB_VERSIONS.map(([v, label]) => '<option value="' + v + '">' + label + '</option>').join('');
    if (sel.refreshCustom) sel.refreshCustom();
  }
  $('version-field').classList.toggle('hide', !isSingbox);
  if (!isSingbox) { const b = document.getElementById('edit-validate'); if (b) b.textContent = ''; }
}

async function fillSkeleton(kind) {
  const ta = $('edit-content');
  try {
    const res = await fetch('/api/skeleton?kind=' + encodeURIComponent(kind));
    const data = await res.json();
    if (data && data.ok) {
      ta.value = data.content;
      ta.dataset.skeleton = '1';
      validateContent();
    }
  } catch {
    /* 留空让用户自己写 */
  }
}

let validateTimer = null;

async function validateContent() {
  const box = document.getElementById('edit-validate');
  const content = $('edit-content').value;
  if (!box) return;
  box.textContent = '';
  if (!content.trim()) return;
  let data = null;
  try {
    const res = await fetch('/api/validate', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ core: $('edit-core').value, content }),
    });
    data = await res.json();
  } catch {
    box.textContent = '校验请求失败';
    return;
  }
  if (!data) { box.textContent = '校验请求失败'; return; }
  if (!data.ok) {
    const loc = data.error && data.error.line ? '第 ' + data.error.line + ' 行' + (data.error.column ? ' 第 ' + data.error.column + ' 列' : '') + '：' : '';
    box.textContent = loc + ((data.error && data.error.message) || '格式有误');
  }
}

$('new-config').addEventListener('click', () => openEditor(null));
$('edit-core').addEventListener('change', () => {
  const ta = $('edit-content');
  const kind = $('edit-core').value;
  if (!ta.value.trim() || ta.dataset.skeleton === '1') fillSkeleton(kind);
  syncVersionField();
});
$('edit-content').addEventListener('input', () => { $('edit-content').dataset.skeleton = '0'; editDirty = true; });
$('edit-format').addEventListener('click', async () => {
  const ta = $('edit-content');
  if (!ta.value.trim()) { toast('内容为空', true); return; }
  let data = null;
  try {
    const res = await fetch('/api/format', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ core: $('edit-core').value, content: ta.value }),
    });
    data = await res.json();
  } catch {
    toast('格式化请求失败', true);
    return;
  }
  if (!data || !data.ok) {
    const e = (data && data.error) || {};
    const loc = e.line ? '第 ' + e.line + ' 行' + (e.column ? ' 第 ' + e.column + ' 列' : '') + '：' : '';
    const box = document.getElementById('edit-validate');
    if (box) box.textContent = loc + (e.message || '格式有误，无法格式化');
    return;
  }
  ta.value = data.content;
  toast($('edit-core').value === 'mihomo' ? '已格式化为 YAML' : '已格式化为 JSON');
  validateContent();
});

$('edit-content').addEventListener('input', () => {
  clearTimeout(validateTimer);
  validateTimer = setTimeout(validateContent, 500);
});
$('edit-name').addEventListener('input', () => { editDirty = true; });
$('edit-cancel').addEventListener('click', () => { closeEditModal(); });
$('edit-import').addEventListener('click', () => $('edit-file').click());
$('edit-file').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0];
  if (f) $('edit-content').value = await f.text();
});
$('edit-save').addEventListener('click', async () => {
  const payload = { name: $('edit-name').value.trim(), core: $('edit-core').value,
    version: $('edit-core').value === 'singbox' ? $('edit-version').value : undefined,
    content: $('edit-content').value };
  if (!payload.name) { alert('缺名称'); return; }
  const data = await api(state.editingId ? '/api/configs/' + state.editingId : '/api/configs', {
    method: state.editingId ? 'PUT' : 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
  });
  if (!data) return;
  toast('模板已保存');
  closeEditModal(true);
  show('configs');
  loadConfigs();
  loadOverview();
});

async function saveDisabled(list) {
  const data = await api('/api/settings', {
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

function renderNodes() {
  const q = (document.getElementById('node-search').value || '').trim().toLowerCase();
  const type = document.getElementById('node-type').value;
  const origin = document.getElementById('node-origin').value;
  const list = (state.nodes || []).filter((n) =>
    (!origin || n.origin === origin) && (!type || n.type === type) &&
    (!q || n.tag.toLowerCase().includes(q) || n.server.toLowerCase().includes(q) || n.type.includes(q)));
  document.getElementById('node-count').textContent = list.filter((n) => !n.disabled).length + ' / ' + (state.nodes || []).length;
  const byType = {};
  list.forEach((n) => { byType[n.type] = (byType[n.type] || 0) + 1; });
  document.getElementById('node-meta').textContent = Object.entries(byType).map(([k, v]) => k + ' ' + v).join(' · ');
  const body = document.getElementById('node-body');
  if (list.length === 0) {
    body.innerHTML = '<tr><td colspan="7" class="empty">没有节点</td></tr>';
    return;
  }
  body.innerHTML = list.map((n) =>
    '<tr><td class="n" title="' + esc(n.tag) + '">' + esc(n.tag) + '</td><td>' + esc(n.type) + '</td><td class="mono" title="' + esc(n.server) + '">' + esc(n.server) +
    '</td><td class="mono">' + esc(String(n.port)) + '</td><td>' + esc(n.transport || '-') + '</td>' +
    '<td class="mono">' + esc(n.origin || '-') + '</td>' +
    '<td class="r"><label class="switch" aria-label="启用 ' + esc(n.tag) + '"><input type="checkbox" data-node="' + esc(n.key) + '" aria-label="启用 ' + esc(n.tag) + '"' + (n.disabled ? '' : ' checked') +
    '/><span class="track"></span></label></td></tr>').join('');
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
