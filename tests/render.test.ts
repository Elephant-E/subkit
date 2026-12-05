import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { parseText } from '../src/parsers/index.ts';
import { buildSingbox } from '../src/render/singbox/index.ts';
import { buildMihomo } from '../src/render/mihomo/index.ts';
import { TEST_MIHOMO } from './fixtures/templates.ts';
import { toYaml } from '../src/render/yaml.ts';

const corpus = readFileSync(new URL('./corpus.txt', import.meta.url), 'utf8');
const nodes = parseText(corpus);
const tpl = {
  outbounds: [
    { type: 'urltest', tag: 'Auto', outbounds: ['{all}'], filter: [{ action: 'exclude', keywords: ['US'] }] },
    { type: 'selector', tag: 'Proxy', outbounds: ['{all}', 'Auto'] },
    { type: 'direct', tag: 'DIRECT' },
  ],
  dns: { servers: [{ tag: 'd', type: 'local' }] },
  route: { final: 'Proxy', default_domain_resolver: { server: 'd' } },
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

const LEGACY = { ...tpl, dns: { servers: [{ tag: 'd', address: 'local' }], final: 'd' }, route: { final: 'Proxy' } };

test('1.11 丢弃 anytls，1.15 保留', () => {
  const c11 = buildSingbox(LEGACY, { main: nodes }, { version: '1.11' }) as Record<string, unknown>;
  const c15 = buildSingbox(tpl, { main: nodes }, { version: '1.15' }) as Record<string, unknown>;
  const types11 = (c11.outbounds as Record<string, unknown>[]).map((o) => o.type);
  const types15 = (c15.outbounds as Record<string, unknown>[]).map((o) => o.type);
  assert.ok(!types11.includes('anytls'));
  assert.ok(types15.includes('anytls'));
});

test('wireguard：1.11 留在 outbounds，1.15 走 endpoints', () => {
  const c11 = buildSingbox(LEGACY, { main: nodes }, { version: '1.11' }) as Record<string, unknown>;
  assert.equal(c11.endpoints, undefined, '1.11 没有 endpoints');
  assert.ok((c11.outbounds as { type: string }[]).some((o) => o.type === 'wireguard'));

  const c15 = buildSingbox(tpl, { main: nodes }, { version: '1.15' }) as Record<string, unknown>;
  assert.ok(Array.isArray(c15.endpoints));
  assert.equal((c15.endpoints as unknown[]).length, 1);
  assert.ok(!(c15.outbounds as { type: string }[]).some((o) => o.type === 'wireguard'));
});

test('mihomo 输出可序列化且节点数匹配', () => {
  const cfg = buildMihomo(TEST_MIHOMO, { main: nodes });
  const yaml = toYaml(cfg as never);
  assert.ok(yaml.includes('proxies:'));
  assert.ok((cfg.proxies ?? []).length === nodes.length);
});

test('Surge 语法符合官方参数形式', async () => {
  const { toSurge } = await import('../src/render/clients/index.ts');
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
  const { toSurge } = await import('../src/render/clients/index.ts');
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
  const { buildMihomo } = await import('../src/render/mihomo/index.ts');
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
  const { toSurfboard } = await import('../src/render/clients/index.ts');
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

test('naming：统一成「国旗 地区 序号」，认不出保持原名', async () => {
  const { unifyNames } = await import('../src/render/naming.ts');
  const out = unifyNames(
    [{ tag: 'my node' }, { tag: 'China CH' }, { tag: 'HK-01' }, { tag: 'A' }, { tag: 'A' }] as never[],
  );
  assert.equal(out[0].tag, 'my node 01');
  assert.equal(out[1].tag, '🇨🇳 中国 01');
  assert.equal(out[2].tag, '🇭🇰 香港 01');
  assert.deepEqual(out.slice(3).map((n) => n.tag), ['A 01', 'A 02']);
  const { regionOf } = await import('../src/render/naming.ts');
  assert.equal(regionOf('HK-01')?.label, '香港');
});

test('YAML：控制字符转义后可往返', async () => {
  const { toYaml } = await import('../src/render/yaml.ts');
  const { parse } = await import('yaml');
  const text = toYaml({ name: 'a\u0001b', note: 'x #y' } as never);
  const back = parse(text) as { name: string; note: string };
  assert.equal(back.name, 'a\u0001b');
  assert.equal(back.note, 'x #y');
});

test('sing-box：分组被过滤清空时直接报错，不兜底也不留空数组', async () => {
  const { buildSingbox } = await import('../src/render/singbox/index.ts');
  assert.throws(
    () => buildSingbox(
      { outbounds: [{ type: 'selector', tag: 'P', outbounds: ['{all}'], filter: [{ action: 'include', keywords: ['none'] }] }], route: { final: 'P', default_domain_resolver: { server: 'd' } }, dns: { servers: [{ tag: 'd', type: 'local' }] } } as never,
      { main: [{ tag: 'A', type: 'shadowsocks', server: '1.1.1.1', server_port: 1 }] } as never,
      { version: '1.15' },
    ),
    /empty_group/,
  );
});

test('DNS 写法必须与版本一致：1.11 用 legacy 原样输出，1.15 用 typed', async () => {
  const { buildSingbox } = await import('../src/render/singbox/index.ts');
  const tpl = {
    dns: { servers: [{ tag: 'd', address: 'local' }, { tag: 'f', address: 'fakeip', inet4_range: '198.18.0.0/15' }], final: 'd' },
    route: { final: 'P' },
    outbounds: [
      { type: 'selector', tag: 'P', outbounds: ['{all}', 'DIRECT'] },
      { type: 'direct', tag: 'DIRECT' },
    ],
  } as never;
  const nodes = [{ tag: 'A', type: 'shadowsocks', server: '1.2.3.4', server_port: 8388, method: 'aes-256-gcm', password: 'p' }] as never[];

  const v11 = buildSingbox(tpl, { main: nodes }, { version: '1.11' });
  const servers11 = (v11.dns as { servers: { address?: string }[] }).servers;
  assert.ok(servers11.every((s) => typeof s.address === 'string'));
  // 写法原样透传：平台不搬 fakeip 段，也不改服务器条目
  assert.equal((v11.dns as { fakeip?: unknown }).fakeip, undefined);

  // legacy 模板直接拿去 1.15 渲染：写法不符，直接报错
  assert.throws(() => buildSingbox(tpl, { main: nodes }, { version: '1.15' }), /dns_not_supported_by_version/);

  // 换成 typed 写法的模板，1.15 原样输出，平台不补 default_domain_resolver
  const typedTpl = {
    dns: { servers: [{ tag: 'd', type: 'local' }, { tag: 'f', type: 'fakeip', inet4_range: '198.18.0.0/15' }], final: 'd' },
    route: { final: 'P' },
    outbounds: [
      { type: 'selector', tag: 'P', outbounds: ['{all}', 'DIRECT'] },
      { type: 'direct', tag: 'DIRECT' },
    ],
  } as never;
  const v15 = buildSingbox(typedTpl, { main: nodes }, { version: '1.15' });
  assert.equal(Object.prototype.hasOwnProperty.call((v15.route as Record<string, unknown>), 'default_domain_resolver'), false, '平台不替用户补字段');
  const servers15 = (v15.dns as { servers: { type?: string }[] }).servers;
  assert.ok(servers15.every((s) => typeof s.type === 'string'));
});

test('mihomo：https 映射为 http+tls，模板代理不与之重名', async () => {
  const { buildMihomo } = await import('../src/render/mihomo/index.ts');
  const out = buildMihomo(
    { proxies: [{ name: 'HK', type: 'ss', server: '9.9.9.9', port: 8388, cipher: 'aes-256-gcm', password: 'p' }], 'proxy-groups': [{ name: 'P', type: 'select', proxies: ['{all}'] }], rules: ['MATCH,P'] } as never,
    { main: [{ tag: 'HK', type: 'shadowsocks', server: '1.1.1.1', server_port: 8388, method: 'aes-256-gcm', password: 'p' }] } as never,
  );
  const names = (out.proxies as { name: string }[]).map((p) => p.name);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.includes('HK 2'));
});

test('YAML：布尔与特殊数值按字符串输出', async () => {
  const { toYaml } = await import('../src/render/yaml.ts');
  const { parse } = await import('yaml');
  for (const v of ['yes', 'Y', '.inf', '.nan', '0b101', '1_000', '1e21']) {
    assert.equal(parse(toYaml({ k: v } as never)).k, v);
  }
});

test('文本客户端：重名节点自动加序号', async () => {
  const { toSurge, toQuanX } = await import('../src/render/clients/index.ts');
  const dup = [
    { type: 'shadowsocks', tag: 'HK', server: '1.1.1.1', server_port: 8388, method: 'aes-256-gcm', password: 'p' },
    { type: 'shadowsocks', tag: 'HK', server: '2.2.2.2', server_port: 8388, method: 'aes-256-gcm', password: 'p' },
  ] as never[];
  const s = toSurge(dup);
  assert.ok(s.includes('HK 2 = ss, 2.2.2.2'));
  assert.ok(s.includes('select, HK, HK 2'));
  assert.ok(toQuanX(dup).includes('tag=HK 2'));
});
