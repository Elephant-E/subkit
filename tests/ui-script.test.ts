import { test } from 'node:test';
import assert from 'node:assert';
import { renderUi } from '../src/server/ui.ts';

function inlineScript(): string {
  const html = renderUi('test-nonce');
  const m = /<script nonce="test-nonce">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(m, '页面应包含带 nonce 的内联脚本');
  return m[1];
}

test('内联脚本语法合法（防模板转义破坏）', () => {
  const script = inlineScript();
  assert.doesNotThrow(() => new Function(script));
});

test('页面不含内联样式与内联事件', () => {
  const html = renderUi('n');
  assert.equal(/style="/.test(html), false, '不应出现 style="…"');
  assert.equal(/\son[a-z]+=/.test(html), false, '不应出现 on*= 事件属性');
  assert.ok(html.includes('id="view-sources"'));
  assert.ok(html.includes('id="view-nodes"'));
  assert.ok(html.includes('id="overview"'));
});
