import { test } from 'node:test';
import assert from 'node:assert';
import { renderUi } from '../src/server/ui/index.ts';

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

test('弹窗必须位于 main 之外（否则 inert 会把自己锁死）', () => {
  const html = renderUi('n');
  const mainStart = html.indexOf('<main>');
  const mainEnd = html.indexOf('</main>');
  assert.ok(mainStart > 0 && mainEnd > mainStart);
  for (const id of ['edit-modal', 'add-modal']) {
    const pos = html.indexOf(`id="${id}"`);
    assert.ok(pos > 0, `${id} 不存在`);
    assert.ok(pos > mainEnd, `${id} 不能放在 main 内部（inert 会导致无法点击/关闭）`);
  }
});

test('.hide 必须能压过 .field 等 display 规则', () => {
  const html = renderUi('n');
  assert.match(html, /\.hide\{display:none\s*!important\}/, '.hide 需要 !important，否则 .field{display:flex} 会盖掉它');
});
