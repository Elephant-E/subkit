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

test('Surge 语法符合官方参数形式', async () => {
  const { toSurge } = await import('../src/render/clients.ts');
  const nodes = [
    { type: 'socks', tag: 'S5', server: '1.1.1.1', server_port: 1080, username: 'u', password: 'p' },
    { type: 'shadowsocks', tag: 'SS', server: '1.2.3.4', server_port: 8388, method: 'aes-256-gcm', password: 'pw' },
    { type: 'anytls', tag: 'AT', server: '5.5.5.5', server_port: 443, password: 'pw' },
  ] as never[];
  const text = toSurge(nodes);
  assert.ok(text.includes('S5 = socks5, 1.1.1.1, 1080, u, p'));
  assert.ok(text.includes('SS = ss, 1.2.3.4, 8388, encrypt-method=aes-256-gcm, password=pw'));
  assert.ok(text.includes('AT = anytls, 5.5.5.5, 443, password=pw'));
  assert.ok(text.includes('[Proxy Group]'));
});

test('Surge 输出 wireguard 段与 reality 字段', async () => {
  const { toSurge } = await import('../src/render/clients.ts');
  const wg = {
    type: 'wireguard', tag: 'WG', address: ['10.0.0.2/32'], private_key: 'priv=',
    peers: [{ address: '1.2.3.4', port: 51820, public_key: 'pub=' }], mtu: 1280,
  } as never;
  const text = toSurge([wg]);
  assert.ok(text.includes('WG = wireguard, section-name=WG'));
  assert.ok(text.includes('[WireGuard WG]'));
  assert.ok(text.includes('peer = (public-key = pub=, allowed-ips = "0.0.0.0/0, ::/0", endpoint = 1.2.3.4:51820)'));

  const vless = {
    type: 'vless', tag: 'VL', server: '9.9.9.9', server_port: 443, uuid: 'u1',
    tls: { enabled: true, server_name: 'www.apple.com', reality: { public_key: 'PBK', short_id: 'ab' } },
  } as never;
  const line = toSurge([vless]).split('\n')[1];
  assert.ok(line.includes('reality-public-key=PBK'));
  assert.ok(line.includes('reality-short-id=ab'));
});

test('mihomo 合并模板自带 proxies 并保证分组非空', async () => {
  const { buildMihomo } = await import('../src/render/mihomo.ts');
  const tpl = {
    proxies: [{ name: 'MYSTATIC', type: 'socks5', server: '1.1.1.1', port: 1080 }],
    'proxy-groups': [{ name: 'P', type: 'select', proxies: ['MYSTATIC'] }],
    rules: ['MATCH,P'],
  } as never;
  const out = buildMihomo(tpl, { main: [] });
  const names = (out.proxies as { name: string }[]).map((p) => p.name);
  assert.ok(names.includes('MYSTATIC'));
  assert.ok((out['proxy-groups'] as { proxies: string[] }[])[0].proxies.length > 0);
});

test('Surfboard 输出 wireguard 段', async () => {
  const { toSurfboard } = await import('../src/render/clients.ts');
  const wg = {
    type: 'wireguard', tag: 'WG', address: ['10.0.0.2/32'], private_key: 'pk',
    peers: [{ address: '1.2.3.4', port: 51820, public_key: 'pub' }], mtu: 1280,
  } as never;
  const text = toSurfboard([wg]);
  assert.ok(text.includes('[WireGuard WG]'));
  assert.ok(text.includes('WG = wireguard, section-name=WG'));
});

test('http 不强制 TLS，https 才开', async () => {
  const { parseLine } = await import('../src/parsers/index.ts');
  const b = (t: string) => Buffer.from(t).toString('base64');
  assert.equal(parseLine(`http://${b('u:p@1.2.3.4:8080')}`)[0].tls, undefined);
  assert.equal(parseLine(`https://${b('u:p@1.2.3.4:8443')}`)[0].tls?.enabled, true);
});
