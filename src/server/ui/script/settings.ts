/* 前端脚本片段：settings */
export const PART = `let editLastFocused = null;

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
`;
