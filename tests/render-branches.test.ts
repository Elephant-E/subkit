import { test } from 'node:test';
import assert from 'node:assert';
import { adaptDns, buildSingbox } from '../src/render/singbox/index.ts';
import { buildMihomo } from '../src/render/mihomo/index.ts';
import { toSurge, toQuanX, supportedCount } from '../src/render/clients/index.ts';
import { unifyNames } from '../src/render/naming.ts';
import { parseVersion, capability } from '../src/render/version.ts';

const ss = { tag: 'A', type: 'shadowsocks', server: '1.1.1.1', server_port: 8388, method: 'aes-256-gcm', password: 'p' };
const tpl = { outbounds: [{ type: 'selector', tag: 'P', outbounds: ['{all}'] }, { type: 'direct', tag: 'D' }], route: { final: 'P' } };

test('版本能力表', () => {
  assert.equal(capability('1.11').dnsFormat, 'legacy');
  assert.equal(capability('1.12').dnsFormat, 'typed');
  assert.equal(capability('1.15').dnsFormat, 'typed');
  assert.equal(parseVersion(undefined), null);
  assert.equal(parseVersion('1.12'), '1.12');
  assert.equal(parseVersion('9.9'), null);
  assert.equal(parseVersion('sing-box 1.11.7'), '1.11');
});

test('DNS 迁移：legacy→typed 与 typed→legacy', () => {
  const legacy = { dns: { servers: [{ tag: 'a', address: 'quic://1.1.1.1:853' }, { tag: 'b', address: 'local' }, { tag: 'c', address: 'fakeip', inet4_range: '198.19.0.0/16' }], final: 'a' } };
  adaptDns(legacy, '1.14');
  assert.deepEqual(legacy.dns.servers[0], { tag: 'a', type: 'quic', server: '1.1.1.1', server_port: 853 });
  assert.equal(legacy.dns.servers[1].type, 'local');
  assert.equal(legacy.dns.servers[2].type, 'fakeip');

  // 1.11 表达不了 typed dhcp：直接丢弃，不改成 local、也不替用户重指 final
  const typed = { dns: { servers: [{ tag: 'a', type: 'dhcp' }, { tag: 'b', type: 'local' }], final: 'a', fakeip: { enabled: true, inet4_range: '198.19.0.0/16' } } };
  adaptDns(typed, '1.11');
  assert.equal(typed.dns.servers.length, 1);
  assert.equal(typed.dns.servers[0].tag, 'b');
  assert.equal(typed.dns.final, 'a');
  assert.equal(typed.dns.fakeip.enabled, true);
});

test('版本裁剪：1.11 去掉 anytls/shadowtls 并计数', () => {
  const nodes = [ss, { tag: 'B', type: 'anytls', server: 'a', server_port: 443, password: 'p' }, { tag: 'C', type: 'shadowtls', server: 'b', server_port: 443, password: 'p' }];
  const old = buildSingbox(structuredClone(tpl), { main: nodes as never }, { version: '1.11' });
  assert.equal(old.outbounds.filter((o: { type: string }) => o.type === 'anytls').length, 0);
  const modern = buildSingbox(structuredClone(tpl), { main: nodes as never }, { version: '1.15' });
  assert.equal(modern.outbounds.filter((o: { type: string }) => o.type === 'anytls').length, 1);
});

test('空分组与未知占位符；wireguard 转 endpoints', () => {
  const empty = buildSingbox(structuredClone(tpl), { main: [] }, { version: '1.15' });
  const proxy = empty.outbounds.find((o: { tag: string }) => o.tag === 'P') as { outbounds: string[] };
  assert.deepEqual(proxy.outbounds, ['D'], '空分组回退到 DIRECT，不引用其它分组');

  const unknown = buildSingbox({ outbounds: [{ type: 'selector', tag: 'P', outbounds: ['{nope}'] }], route: { final: 'P' } }, { main: [ss] as never }, { version: '1.15' });
  assert.deepEqual(unknown.outbounds[0].outbounds, ['A']);

  const wg = { tag: 'W', type: 'wireguard', address: ['10.0.0.2/32'], private_key: 'k', peers: [{ address: 'h', port: 1, public_key: 'p' }] };
  const withWg = buildSingbox(structuredClone(tpl), { main: [wg] as never }, { version: '1.15' });
  assert.ok(Array.isArray(withWg.endpoints));
  assert.equal(withWg.endpoints[0].peers[0].allowed_ips[0], '0.0.0.0/0');
});

test('mihomo：重名与保留名、空组', () => {
  const nodes = [
    { ...ss, tag: 'DIRECT' },
    { ...ss, tag: 'dup', server: '2.2.2.2' },
    { ...ss, tag: 'dup', server: '3.3.3.3' },
  ];
  const out = buildMihomo({ proxies: [], 'proxy-groups': [{ name: 'P', type: 'select', proxies: ['{all}'] }], rules: ['MATCH,P'] }, { main: nodes as never });
  const names = (out.proxies ?? []).map((p: { name: string }) => p.name);
  assert.deepEqual(names, ['DIRECT 2', 'dup', 'dup 2']);
  assert.deepEqual(out['proxy-groups'][0].proxies, names);
});

test('客户端：不支持的协议返回空与计数', () => {
  const hy2 = { tag: 'H', type: 'hysteria2', server: 'a', server_port: 443, password: 'p' };
  assert.equal(supportedCount('quanx', [hy2 as never]), 0);
  assert.equal(toQuanX([hy2 as never]).trim(), '');
  const wg = { tag: 'W', type: 'wireguard', address: ['10.0.0.2/32'], private_key: 'k', peers: [{ address: 'a', port: 1, public_key: 'p' }] };
  assert.equal(supportedCount('quanx', [wg as never]), 0);
  assert.equal(supportedCount('quanx', [ss as never]), 1);
  assert.ok(toQuanX([ss as never]).includes('shadowsocks=1.1.1.1:8388'));
});

test('命名：统一格式、去控制字符、detour 同步', () => {
  const nodes = [
    { tag: '香港 01', type: 'ss' },
    { tag: '香港 01 影子', type: 'shadowtls' },
    { tag: '香港 01', type: 'ss', detour: '香港 01 影子' },
    { tag: 'bad\u0000name', type: 'ss' },
  ] as never[];
  const out = unifyNames(nodes);
  assert.equal(out[0].tag, '🇭🇰 香港 01');
  assert.equal(out[1].tag, '🇭🇰 香港 02');
  assert.equal((out[2] as { detour?: string }).detour, '🇭🇰 香港 02');
  assert.ok(!String(out[3].tag).includes('\u0000'));
});

test('统一命名不会把自定义字段带进渲染结果', async () => {
  const { unifyNames } = await import('../src/render/naming.ts');
  const out = unifyNames([{ tag: 'HK-01', type: 'ss', server: 'a', server_port: 1 }] as never);
  assert.equal(out[0].tag, '🇭🇰 香港 01');
  assert.equal(Object.prototype.hasOwnProperty.call(out[0], 'country'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(out[0], 'flag'), false);
});

test('目标 1.11 时摘掉 1.12+ 字段', async () => {
  const { buildSingbox } = await import('../src/render/singbox/index.ts');
  const tpl = {
    dns: { servers: [{ tag: 'r', type: 'udp', server: '8.8.8.8' }] },
    http_clients: [{ tag: 'c' }],
    outbounds: [{ type: 'selector', tag: 'PROXY', outbounds: ['{all}'] }],
    route: {
      rule_set: [{ type: 'remote', tag: 'rs', url: 'https://x', http_client: 'c' }],
      default_http_client: 'c',
      default_domain_resolver: 'r',
      final: 'PROXY',
    },
  } as never;
  const nodes = [{ tag: 'A', type: 'shadowsocks', server: '1.1.1.1', server_port: 1, method: 'aes-128-gcm', password: 'p' }] as never[];

  const old = buildSingbox(structuredClone(tpl), { main: nodes }, { version: '1.11' }) as Record<string, never>;
  assert.equal(Object.prototype.hasOwnProperty.call(old, 'http_clients'), false);
  const route = old.route as unknown as Record<string, unknown>;
  assert.equal(Object.prototype.hasOwnProperty.call(route, 'default_http_client'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(route, 'default_domain_resolver'), false);
  assert.equal(Object.prototype.hasOwnProperty.call((route.rule_set as unknown[])[0], 'http_client'), false);

  const modern = buildSingbox(structuredClone(tpl), { main: nodes }, { version: '1.15' }) as Record<string, never>;
  assert.ok(Object.prototype.hasOwnProperty.call(modern, 'http_clients'));
});
