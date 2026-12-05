import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { renderUi } from '../src/server/ui/index.ts';
import { UI_SCRIPT } from '../src/server/ui/script.ts';
import { UI_CSS } from '../src/server/ui/styles.ts';

test('外部脚本语法合法（防模板转义破坏）', () => {
  assert.doesNotThrow(() => new Function(UI_SCRIPT));
});

test('页面只引用外部资源，没有内联脚本/样式/事件', () => {
  const html = renderUi();
  assert.match(html, /<link rel="stylesheet" href="\/app\.css"\/>/);
  assert.match(html, /<script src="\/app\.js" defer><\/script>/);
  assert.equal(/<script(?![^>]*src=)[^>]*>/.test(html), false, '不应有内联脚本');
  assert.equal(/<style[ >]/.test(html), false, '不应有内联样式');
  assert.equal(/style="/.test(html), false, '不应出现 style="…"');
  assert.equal(/\son[a-z]+=/.test(html), false, '不应出现 on*= 事件属性');
});

test('.hide 必须能压过 .field 等 display 规则', () => {
  assert.match(UI_CSS, /\.hide\{display:none\s*!important\}/);
});

test('样式里不含模板占位符残留', () => {
  assert.equal(UI_SCRIPT.includes('__CLIENTS__'), false);
  assert.equal(UI_CSS.includes('${'), false);
});

test('样式拆分后仍包含各区块（防止拆分丢规则）', () => {
  for (const marker of ['.urls .row{', '.modal-body{', '.modal{', '@media (max-width:1130px)', '.card{', '.btn{']) {
    assert.ok(UI_CSS.includes(marker), `缺少 ${marker}`);
  }
  assert.ok(UI_CSS.length > 12000, 'CSS 长度异常');
});

test('样式括号平衡且关键模块都在（防拆分时丢大括号）', () => {
  let depth = 0;
  for (const ch of UI_CSS) {
    if (ch === '{') depth += 1;
    if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, '出现多余的 }');
  }
  assert.equal(depth, 0, '存在未闭合的 {');
  for (const sel of ['.modal{position:fixed', '.hide{display:none', '.grp-head{', '.grp-row{', '.row-meta{', '.toast{']) {
    assert.ok(UI_CSS.includes(sel), `缺少 ${sel}`);
  }
});
