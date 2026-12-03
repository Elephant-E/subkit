import { test } from 'node:test';
import assert from 'node:assert';
import { targetFromQuery, targetFromUA, LABEL, EXT } from '../src/server/targets.ts';

const q = (s: string) => targetFromQuery(new URL(`https://x/sub?${s}`));

test('查询参数 → 目标格式', () => {
  assert.equal(q('clash'), 'mihomo');
  assert.equal(q('sb'), 'singbox');
  assert.equal(q('sub'), 'base64');
  assert.equal(q('surge'), 'surge');
  assert.equal(q('loon'), 'loon');
  assert.equal(q('quanx'), 'quanx');
  assert.equal(q('surfboard'), 'surfboard');
  assert.equal(q('quantumult'), 'quantumult');
  assert.equal(q('target=clash'), 'mihomo');
  assert.equal(q('nothing=1'), null);
});

test('UA → 目标格式', () => {
  assert.equal(targetFromUA('clash-verge/v2.0.0'), 'mihomo');
  assert.equal(targetFromUA('SFM/1.11.0 (sing-box 1.11.0)'), 'singbox');
  assert.equal(targetFromUA('Surge/5.8'), 'surge');
  assert.equal(targetFromUA('Loon/3.2'), 'loon');
  assert.equal(targetFromUA('Quantumult X/1.4'), 'quanx');
  assert.equal(targetFromUA('Surfboard/2.0'), 'surfboard');
  assert.equal(targetFromUA('Quantumult/1.0'), 'quantumult');
  assert.equal(targetFromUA('Mozilla/5.0'), null);
});

test('每种格式都有扩展名与显示名', () => {
  for (const t of ['singbox', 'mihomo', 'base64', 'surge', 'loon', 'quanx', 'surfboard', 'quantumult'] as const) {
    assert.ok(EXT[t], `${t} 缺扩展名`);
  }
  assert.equal(LABEL.base64, '通用');
  assert.equal(LABEL.mihomo, 'Clash');
});

test('UA 里嗅探 sing-box 版本', async () => {
  const { versionFromUA } = await import('../src/server/version-select.ts');
  assert.equal(versionFromUA('SFI/1.12.3 (sing-box 1.12.3)'), '1.12');
  assert.equal(versionFromUA('SFA/1.11.0'), '1.11');
  assert.equal(versionFromUA('SFA/1.10.2'), '1.11');
  assert.equal(versionFromUA('sing-box 1.14.0'), '1.14');
  assert.equal(versionFromUA('SFM/1.20.0'), '1.15');
  assert.equal(versionFromUA('Mozilla/5.0'), null);
});

test('UA 版本匹配覆盖各家写法（含括号形式）', async () => {
  const { versionFromUA } = await import('../src/server/version-select.ts');
  assert.equal(versionFromUA('SFI (sing-box 1.14.7; language zh-Hans_HK)'), '1.14');
  assert.equal(versionFromUA('SFM (1.13.9)'), '1.13');
  assert.equal(versionFromUA('SFA (sing-box 1.11.0; language zh-Hans)'), '1.11');
  assert.equal(versionFromUA('karing 1.12.0'), '1.12');
  assert.equal(versionFromUA('Go-http-client/2.0'), null);
});

test('版本优先级：参数 > UA > 模板', async () => {
  const { selectVersion } = await import('../src/server/version-select.ts');
  const u = (s: string) => new URL(`https://x/sub${s}`);
  const ua = 'SFI (sing-box 1.14.7; language zh-Hans_HK)';

  assert.deepEqual(selectVersion({ target: 'singbox', url: u('?ver=1.11'), ua, adaptive: true }), { ok: true, version: '1.11' });
  assert.deepEqual(selectVersion({ target: 'singbox', url: u(''), ua, adaptive: true }), { ok: true, version: '1.14' });
  assert.deepEqual(selectVersion({ target: 'singbox', url: u(''), ua, adaptive: false, templateVersion: '1.12' }), { ok: true, version: '1.12' });
  assert.deepEqual(selectVersion({ target: 'base64', url: u('?ver=1.11'), ua, adaptive: true }), { ok: true });
  assert.equal(selectVersion({ target: 'singbox', url: u('?ver=9.9'), ua, adaptive: true }).ok, false);
});
