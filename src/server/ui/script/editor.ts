/* 前端脚本片段：editor */
export const PART = `  state.editingId = id || null;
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
`;
