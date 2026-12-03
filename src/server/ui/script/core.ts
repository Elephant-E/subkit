/* 前端脚本片段：core */
export const PART = `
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
`;
