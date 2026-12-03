/* 前端脚本片段：templates */
export const PART = `
const COLLAPSED_TPL = new Set();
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

  const head = document.getElementById('config-head');
  if (head) {
    head.className = 'grp-head-row tpl-cols' + (hasSingbox ? ' with-version' : '');
    head.innerHTML = '<span>名称</span>' + (hasSingbox ? '<span>版本</span>' : '') +
      '<span>更新</span><span class="r">使用</span><span class="r">操作</span>';
  }

  const blocks = [];
  let lastKind = null;
  let rows = [];
  const flush = () => {
    if (!rows.length) return;
    const items = state.configs.filter((x) => x.core === lastKind);
    const bound = (state.settings.bindings || {})[lastKind] ? '<span class="tag">使用中</span>' : '';
    const collapsed = COLLAPSED_TPL.has(lastKind);
    blocks.push('<section class="grp' + (collapsed ? ' collapsed' : '') + '"><div class="grp-head" role="button" tabindex="0" data-collapse-tpl="' + esc(lastKind) + '" aria-expanded="' + String(!collapsed) + '">' +
      '<div class="grp-toggle"><span class="chev"></span>' +
      '<span class="grp-name">' + esc(kindLabel(lastKind) || lastKind) + '</span>' +
      '<span class="grp-count">' + items.length + '</span></div><span class="sp"></span>' + bound + '</div>' +
      '<div class="grp-body">' + rows.join('') + '</div></section>');
    rows = [];
  };

  for (const c of sorted) {
    if (c.core !== lastKind) {
      flush();
      lastKind = c.core;
    }
    const on = isBound(c);
    rows.push('<div class="grp-row tpl-cols' + (hasSingbox ? ' with-version' : '') + '">' +
      '<span class="cell-name">' + esc(c.name) + '</span>' +
      (hasSingbox ? '<span class="mono">' + esc(c.core === 'singbox' ? (c.version || '-') : '') + '</span>' : '') +
      '<span class="mono">' + (c.updatedAt ? new Date(c.updatedAt).toLocaleString('zh-CN', { hour12: false }) : '-') + '</span>' +
      '<span class="r"><label class="switch"><input type="checkbox" data-bind="' + esc(c.id) + '" data-core="' + esc(c.core) + '"' +
      (on ? ' checked' : '') + ' aria-label="使用 ' + esc(c.name) + '"/><span class="track"></span></label></span>' +
      '<span class="r acts"><button class="btn link" data-edit="' + esc(c.id) + '">编辑</button>' +
      '<button class="btn link danger" data-del="' + esc(c.id) + '" data-name="' + esc(c.name) + '">删除</button></span></div>');
  }
  flush();
  list.innerHTML = '<div class="grp-list">' + blocks.join('') + '</div>';

  list.querySelectorAll('[data-collapse-tpl]').forEach((head) => {
    const kind = head.dataset.collapseTpl;
    const toggle = () => {
      if (COLLAPSED_TPL.has(kind)) COLLAPSED_TPL.delete(kind); else COLLAPSED_TPL.add(kind);
      loadConfigs();
    };
    head.addEventListener('click', (e) => { if (!e.target.closest('.switch')) toggle(); });
    head.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('.switch')) { e.preventDefault(); toggle(); }
    });
  });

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
`;
