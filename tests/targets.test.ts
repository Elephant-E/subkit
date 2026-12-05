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
