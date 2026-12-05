import { test } from 'node:test';
import assert from 'node:assert';
import { buildSingbox } from '../src/render/singbox/index.ts';
import { buildMihomo } from '../src/render/mihomo/index.ts';
import { toSurge, toQuanX, supportedCount } from '../src/render/clients/index.ts';
import { unifyNames } from '../src/render/naming.ts';

const ss = { tag: 'A', type: 'shadowsocks', server: '1.1.1.1', server_port: 8388, method: 'aes-256-gcm', password: 'p' };
const tpl = { outbounds: [{ type: 'selector', tag: 'P', outbounds: ['{all}'] }, { type: 'direct', tag: 'D' }], route: { final: 'P', default_domain_resolver: { server: 'd' } }, dns: { servers: [{ tag: 'd', type: 'local' }] } };

test('空分组/未知占位符报错、wireguard 节点走 endpoints', () => {
  assert.throws(
    () => buildSingbox(structuredClone(tpl), { main: [] }),
    /empty_group/,
    '空分组不再兜底成 DIRECT，直接报错',
  );

  assert.throws(
    () => buildSingbox({ outbounds: [{ type: 'selector', tag: 'P', outbounds: ['{nope}'] }], route: { final: 'P' } } as never, { main: [ss] as never }),
    /unknown_placeholder/,
  );

  const wg = { tag: 'W', type: 'wireguard', address: ['10.0.0.2/32'], private_key: 'k', peers: [{ address: 'h', port: 1, public_key: 'p' }] };
  // 节点里的 wireguard 由平台自己渲染成 endpoints（这是我们的输出，不是改用户配置）
  const modern = buildSingbox(structuredClone(tpl), { main: [wg] as never }) as { endpoints?: { peers: { allowed_ips: string[] }[] }[] };
  assert.ok(Array.isArray(modern.endpoints));
  assert.equal(modern.endpoints?.[0].peers[0].allowed_ips[0], '0.0.0.0/0');
  // 模板里把 wireguard 写在 outbounds → 报错，不搬运
  const badTpl = { ...tpl, outbounds: [...tpl.outbounds, wg] };
  assert.throws(() => buildSingbox(structuredClone(badTpl as never), { main: [ss] as never }), /wireguard_endpoint_required/);
  assert.throws(() => buildSingbox(structuredClone(badTpl as never), { main: [ss] as never }), /wireguard_endpoint_required/);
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

test('配置自身有问题就报错，不替用户修', () => {
  const t = { outbounds: [{ type: 'selector', tag: 'P', outbounds: ['{all}'] }], route: { final: 'DIRECT' } };
  // final 指向不存在的出站
  assert.throws(() => buildSingbox(structuredClone(t), { main: [ss] as never }), /dangling_final/);

  // 占位符写错
  const bad = { outbounds: [{ type: 'selector', tag: 'P', outbounds: ['{nope}'] }] };
  assert.throws(() => buildSingbox(structuredClone(bad), { main: [ss] as never }), /unknown_placeholder/);
});
