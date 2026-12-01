import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { parseText } from '../src/parsers/index.ts';
import { buildSingbox } from '../src/render/singbox.ts';
import { buildMihomo, DEFAULT_MIHOMO_TEMPLATE } from '../src/render/mihomo.ts';
import { toYaml } from '../src/render/yaml.ts';

const corpus = readFileSync(new URL('./corpus.txt', import.meta.url), 'utf8');
const nodes = parseText(corpus);
const tpl = {
  outbounds: [
    { type: 'urltest', tag: 'Auto', outbounds: ['{all}'], filter: [{ action: 'exclude', keywords: ['US'] }] },
    { type: 'selector', tag: 'Proxy', outbounds: ['{all}', 'Auto'] },
    { type: 'direct', tag: 'DIRECT' },
  ],
};

test('sing-box 分组与过滤生效', () => {
  const cfg = buildSingbox(tpl, { main: nodes }, { version: '1.15' }) as Record<string, unknown>;
  const obs = cfg.outbounds as Record<string, unknown>[];
  const auto = obs.find((o) => o.tag === 'Auto') as { outbounds: string[] };
  const proxy = obs.find((o) => o.tag === 'Proxy') as { outbounds: string[] };
  assert.ok(!auto.outbounds.includes('US'));
  assert.ok(auto.outbounds.length > 0);
  assert.ok(proxy.outbounds.length >= auto.outbounds.length);
});

test('1.11 丢弃 anytls，1.15 保留', () => {
  const c11 = buildSingbox(tpl, { main: nodes }, { version: '1.11' }) as Record<string, unknown>;
  const c15 = buildSingbox(tpl, { main: nodes }, { version: '1.15' }) as Record<string, unknown>;
  const types11 = (c11.outbounds as Record<string, unknown>[]).map((o) => o.type);
  const types15 = (c15.outbounds as Record<string, unknown>[]).map((o) => o.type);
  assert.ok(!types11.includes('anytls'));
  assert.ok(types15.includes('anytls'));
});

test('wireguard 在 1.11+ 走 endpoints', () => {
  const cfg = buildSingbox(tpl, { main: nodes }, { version: '1.11' }) as Record<string, unknown>;
  assert.ok(Array.isArray(cfg.endpoints));
  assert.equal((cfg.endpoints as unknown[]).length, 1);
});

test('mihomo 输出可序列化且节点数匹配', () => {
  const cfg = buildMihomo(DEFAULT_MIHOMO_TEMPLATE, { main: nodes });
  const yaml = toYaml(cfg as never);
  assert.ok(yaml.includes('proxies:'));
  assert.ok((cfg.proxies ?? []).length === nodes.length);
});
