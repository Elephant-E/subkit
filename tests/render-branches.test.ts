import { test } from 'node:test';
import assert from 'node:assert';
import { validateDns, buildSingbox } from '../src/render/singbox/index.ts';
import { buildMihomo } from '../src/render/mihomo/index.ts';
import { toSurge, toQuanX, supportedCount } from '../src/render/clients/index.ts';
import { unifyNames } from '../src/render/naming.ts';
import { parseVersion, capability } from '../src/render/version.ts';

const ss = { tag: 'A', type: 'shadowsocks', server: '1.1.1.1', server_port: 8388, method: 'aes-256-gcm', password: 'p' };
const tpl = { outbounds: [{ type: 'selector', tag: 'P', outbounds: ['{all}'] }, { type: 'direct', tag: 'D' }], route: { final: 'P', default_domain_resolver: { server: 'd' } }, dns: { servers: [{ tag: 'd', type: 'local' }] } };
// 1.11 没有 typed DNS / default_domain_resolver，独立的 legacy 模板
const tpl11 = { outbounds: [{ type: 'selector', tag: 'P', outbounds: ['{all}'] }, { type: 'direct', tag: 'D' }], route: { final: 'P' }, dns: { servers: [{ tag: 'd', address: 'local' }], final: 'd' } };

test('版本能力表', () => {
  assert.equal(capability('1.11').dnsFormat, 'legacy');
  assert.equal(capability('1.12').dnsFormat, 'typed');
  assert.equal(capability('1.15').dnsFormat, 'typed');
  assert.equal(parseVersion(undefined), null);
  assert.equal(parseVersion('1.12'), '1.12');
  assert.equal(parseVersion('9.9'), null);
  assert.equal(parseVersion('sing-box 1.11.7'), '1.11');
});

test('DNS 语法必须与目标版本匹配，平台不改写', () => {
  // 1.14 用 typed 写法：通过
  const typedOk = { dns: { servers: [{ tag: 'a', type: 'quic', server: '1.1.1.1', server_port: 853 }, { tag: 'b', type: 'local' }], final: 'a' } };
  validateDns(typedOk, '1.14');

  // 1.11 用 legacy 写法：通过
  const legacyOk = { dns: { servers: [{ tag: 'a', address: 'quic://1.1.1.1:853' }, { tag: 'b', address: 'local' }], final: 'a' } };
  validateDns(legacyOk, '1.11');

  // 写法与版本不符：报错，不做转换
  assert.throws(() => validateDns({ dns: { servers: [{ tag: 'a', address: 'local' }] } }, '1.14'), /dns_not_supported_by_version/);
  assert.throws(() => validateDns({ dns: { servers: [{ tag: 'a', type: 'local' }] } }, '1.11'), /dns_not_supported_by_version/);
  assert.throws(() => validateDns({ dns: { servers: [{ tag: 'a', type: 'dhcp' }] } }, '1.11'), /dns_not_supported_by_version/);
});

test('版本裁剪：1.11 去掉 anytls/shadowtls 并计数', () => {
  const nodes = [ss, { tag: 'B', type: 'anytls', server: 'a', server_port: 443, password: 'p' }, { tag: 'C', type: 'shadowtls', server: 'b', server_port: 443, password: 'p' }];
  const old = buildSingbox(structuredClone(tpl11), { main: nodes as never }, { version: '1.11' });
  assert.equal(old.outbounds.filter((o: { type: string }) => o.type === 'anytls').length, 0);
  const modern = buildSingbox(structuredClone(tpl), { main: nodes as never }, { version: '1.15' });
  assert.equal(modern.outbounds.filter((o: { type: string }) => o.type === 'anytls').length, 1);
});

test('空分组报错、未知占位符照旧、wireguard 转 endpoints', () => {
  assert.throws(
    () => buildSingbox(structuredClone(tpl), { main: [] }, { version: '1.15' }),
    /empty_group/,
    '空分组不再兜底成 DIRECT，直接报错',
  );

  const unknown = buildSingbox({ outbounds: [{ type: 'selector', tag: 'P', outbounds: ['{nope}'] }], route: { final: 'P', default_domain_resolver: { server: 'd' } }, dns: { servers: [{ tag: 'd', type: 'local' }] } }, { main: [ss] as never }, { version: '1.15' });
  assert.deepEqual(unknown.outbounds[0].outbounds, ['A']);

  const wg = { tag: 'W', type: 'wireguard', address: ['10.0.0.2/32'], private_key: 'k', peers: [{ address: 'h', port: 1, public_key: 'p' }] };
  // 节点里的 wireguard 由平台自己渲染成 endpoints（这是我们的输出，不是改用户配置）
  const modern = buildSingbox(structuredClone(tpl), { main: [wg] as never }, { version: '1.15' }) as { endpoints?: { peers: { allowed_ips: string[] }[] }[] };
  assert.ok(Array.isArray(modern.endpoints));
  assert.equal(modern.endpoints?.[0].peers[0].allowed_ips[0], '0.0.0.0/0');
  // 1.11 没有 endpoints，节点原样留在 outbounds
  const legacy = buildSingbox(structuredClone(tpl11), { main: [wg] as never }, { version: '1.11' }) as { outbounds: { type: string }[] };
  assert.equal(legacy.outbounds.filter((o) => o.type === 'wireguard').length, 1);

  // 用户模板里把 wireguard 写在 outbounds 且目标是 1.15 → 报错，不搬运
  const badTpl = { ...tpl, outbounds: [...tpl.outbounds, wg] };
  assert.throws(() => buildSingbox(structuredClone(badTpl as never), { main: [ss] as never }, { version: '1.15' }), /wireguard_endpoint_required/);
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

  assert.throws(
    () => buildSingbox(structuredClone(tpl), { main: nodes }, { version: '1.11' }),
    /unsupported_version_field/,
    '1.11 不支持的字段直接报错，不再从配置里摘掉',
  );

  const modern = buildSingbox(structuredClone(tpl), { main: nodes }, { version: '1.15' }) as Record<string, never>;
  assert.ok(Object.prototype.hasOwnProperty.call(modern, 'http_clients'));
});

test('配置自身有问题就报错，不替用户修', () => {
  const t15 = { outbounds: [{ type: 'selector', tag: 'P', outbounds: ['{all}'] }], route: { final: 'DIRECT' }, dns: { servers: [{ tag: 'd', type: 'local' }] } };
  // final 指向不存在的出站
  assert.throws(() => buildSingbox(structuredClone(t15), { main: [ss] as never }, { version: '1.15' }), /dangling_final/);

  // 1.11 的 dns.rules 写成了 typed 语法
  const legacyRules = { dns: { servers: [{ tag: 'd', address: 'local' }], rules: [{ server: 'd' }], final: 'd' }, outbounds: [{ type: 'selector', tag: 'P', outbounds: ['{all}'] }], route: { final: 'P' } };
  assert.throws(() => buildSingbox(structuredClone(legacyRules), { main: [ss] as never }, { version: '1.11' }), /dns_not_supported_by_version/);

  // dns.final 指向不存在的服务器
  const badDns = { dns: { servers: [{ tag: 'd', type: 'local' }], final: 'nope' }, outbounds: [{ type: 'selector', tag: 'P', outbounds: ['{all}'] }], route: { final: 'P' } };
  assert.throws(() => buildSingbox(structuredClone(badDns), { main: [ss] as never }, { version: '1.15' }), /dns_not_supported_by_version/);
});
