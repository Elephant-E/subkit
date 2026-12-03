/* 前端脚本片段：templates */
export const PART = `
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
`;
