import { test } from 'node:test';
import assert from 'node:assert';
import { parseLine } from '../src/parsers/index.ts';
import { unifyNames } from '../src/render/naming.ts';
import { buildSingbox } from '../src/render/singbox/index.ts';
import { buildMihomo } from '../src/render/mihomo/index.ts';
import { clientBlocks, renderClientTemplate, toSurge, toLoon, toQuanX, toSurfboard, toQuantumult, supportedCount } from '../src/render/clients/index.ts';
import { MemoryKV } from '../src/store/kv.ts';
import { getSettings, putSettings } from '../src/store/settings.ts';
import { saveConfig } from '../src/store/configs.ts';
import { TEST_SINGBOX, TEST_SINGBOX_LEGACY, TEST_MIHOMO } from './fixtures/templates.ts';
import type { ProxyNode } from '../src/parsers/types.ts';

const KEY16 = Buffer.alloc(16, 7).toString('base64');
const LINKS = [
  'ss://YWVzLTI1Ni1nY206cGFzczE@hk1.example.com:8388#%F0%9F%87%AD%F0%9F%87%B0%20%E9%A6%99%E6%B8%AF%2001',
  'ss://YWVzLTI1Ni1nY206cGFzczI@hk2.example.com:8388?plugin=obfs-local;obfs=http;obfs-host=cdn.example.com#%E9%A6%99%E6%B8%AF%2002',
  `ss://2022-blake3-aes-128-gcm:${encodeURIComponent(KEY16)}@sg1.example.com:8389#%E6%96%B0%E5%8A%A0%E5%9D%A1%2001`,
  'vmess://' + Buffer.from(JSON.stringify({ v: '2', ps: '日本 01', add: 'jp1.example.com', port: '443', id: '11111111-1111-4111-8111-111111111111', aid: '0', net: 'ws', path: '/ws', host: 'jp1.example.com', tls: 'tls', sni: 'jp1.example.com' })).toString('base64'),
  'vmess://' + Buffer.from(JSON.stringify({ v: '2', ps: '日本 02', add: 'jp2.example.com', port: '443', id: '22222222-2222-4222-8222-222222222222', aid: '0', net: 'grpc', path: 'grpc-svc', tls: 'tls', sni: 'jp2.example.com' })).toString('base64'),
  'vless://33333333-3333-4333-8333-333333333333@us1.example.com:443?encryption=none&security=reality&sni=www.apple.com&fp=chrome&pbk=abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG&sid=0123&flow=xtls-rprx-vision#%E7%BE%8E%E5%9B%BD%2001',
  'vless://44444444-4444-4444-8444-444444444444@us2.example.com:443?encryption=none&security=tls&sni=us2.example.com&type=grpc&serviceName=svc#%E7%BE%8E%E5%9B%BD%2002',
  'vless://55555555-5555-4555-8555-555555555555@us3.example.com:443?encryption=none&security=tls&type=httpupgrade&path=%2Fup&host=us3.example.com#%E7%BE%8E%E5%9B%BD%2003',
  'trojan://pw-trojan@de1.example.com:443?sni=de1.example.com#%E5%BE%B7%E5%9B%BD%2001',
  'hysteria2://pw-hy2@kr1.example.com:8443?sni=kr1.example.com&obfs=salamander&obfs-password=ob#%E9%9F%A9%E5%9B%BD%2001',
  'tuic://66666666-6666-4666-8666-666666666666:pw-tuic@tw1.example.com:8443?alpn=h3&sni=tw1.example.com#%E5%8F%B0%E6%B9%BE%2001',
  'anytls://pw-any@uk1.example.com:443?sni=uk1.example.com#%E8%8B%B1%E5%9B%BD%2001',
  'socks://dXNlcjpwYXNz@fr1.example.com:1080#%E6%B3%95%E5%9B%BD%2001',
  'http://user:pass@nl1.example.com:8080#%E8%8D%B7%E5%85%B0%2001',
];

function buildAll(): ProxyNode[] {
  const nodes: ProxyNode[] = [];
  for (const link of LINKS) nodes.push(...parseLine(link));
  return unifyNames(nodes);
}

test('真实机场形态：全部链接都能解析且名称已解码', () => {
  const nodes = buildAll();
  assert.equal(nodes.length, 14);
  for (const n of nodes) {
    assert.ok(!n.tag.includes('%'), `名称不应残留百分号编码: ${n.tag}`);
    assert.ok(n.server && n.server_port, `${n.tag} 缺 server/port`);
  }
  const types = new Set(nodes.map((n) => n.type));
  for (const t of ['shadowsocks', 'vmess', 'vless', 'trojan', 'hysteria2', 'tuic', 'anytls', 'socks', 'http']) {
    assert.ok(types.has(t), `缺少协议 ${t}`);
  }
});

test('真实机场形态：五个 sing-box 版本都能产出结构合法的配置', () => {
  const nodes = buildAll();
  for (const version of ['1.11', '1.12', '1.13', '1.14', '1.15'] as const) {
    const tpl = version === '1.11' ? TEST_SINGBOX_LEGACY : TEST_SINGBOX;
    const cfg = buildSingbox(structuredClone(tpl), { main: nodes }, { version });
    const tags = new Set((cfg.outbounds as { tag: string }[]).map((o) => o.tag));
    const final = (cfg.route as { final?: string }).final;
    if (final) assert.ok(tags.has(final), `${version} 的 route.final 悬空`);
    for (const ob of cfg.outbounds as { tag: string; outbounds?: string[] }[]) {
      for (const ref of ob.outbounds ?? []) {
        assert.ok(tags.has(ref) || ['DIRECT', 'REJECT'].includes(ref), `${version}: ${ob.tag} 引用了不存在的 ${ref}`);
      }
    }
  }
  // 写法与版本不匹配就报错，平台不做转换
  assert.throws(() => buildSingbox(structuredClone(TEST_SINGBOX_LEGACY), { main: nodes }, { version: '1.15' }), /dns_not_supported_by_version/);
  assert.throws(() => buildSingbox(structuredClone(TEST_SINGBOX), { main: nodes }, { version: '1.11' }), /dns_not_supported_by_version/);
});

test('真实机场形态：mihomo 与文本客户端不出现编码名称、计数自洽', () => {
  const nodes = buildAll();
  const mihomo = buildMihomo(structuredClone(TEST_MIHOMO), { main: nodes });
  const names = (mihomo.proxies ?? []).map((p: { name: string }) => p.name);
  assert.equal(new Set(names).size, names.length, 'mihomo 代理名不应重复');
  for (const n of nodes) assert.ok(!n.tag.includes('%'));

  const formats = [
    ['surge', toSurge(nodes, 'PROXY')],
    ['loon', toLoon(nodes, 'PROXY')],
    ['quanx', toQuanX(nodes, 'PROXY')],
    ['surfboard', toSurfboard(nodes, 'PROXY')],
    ['quantumult', toQuantumult(nodes, 'PROXY')],
  ] as const;
  for (const [format, text] of formats) {
    assert.ok(!text.includes('%E'), `${format} 输出含百分号编码名称`);
    const count = supportedCount(format, nodes);
    assert.ok(count > 0 && count <= nodes.length, `${format} 计数异常: ${count}`);
  }
});

test('ss2022 只在 sing-box/mihomo 输出，文本客户端跳过', () => {
  const nodes = buildAll();
  const ss2022 = nodes.find((n) => String(n.method ?? '').startsWith('2022-'));
  assert.ok(ss2022, '应解析出 ss2022 节点');
  assert.equal(supportedCount('surge', [ss2022]), 0);
  assert.equal(supportedCount('loon', [ss2022]), 0);
  const cfg = buildSingbox(structuredClone(TEST_SINGBOX), { main: [ss2022] }, { version: '1.15' });
  assert.ok((cfg.outbounds as { type: string }[]).some((o) => o.type === 'shadowsocks'));
});

test('REALITY 节点在 QuanX 被跳过，在 Surge/Loon 保留', () => {
  const nodes = buildAll();
  const reality = nodes.find((n) => n.tls?.reality?.enabled);
  assert.ok(reality);
  assert.equal(supportedCount('quanx', [reality]), 0);
  assert.equal(supportedCount('surge', [reality]), 1);
  assert.equal(supportedCount('loon', [reality]), 1);
});

test('每个客户端都可以有自己的模板（Surge 覆盖内置结构）', async () => {
  const env = { KV: new MemoryKV(), ADMIN_PATH: 'panel' } as never;
  const kv = (env as unknown as { KV: MemoryKV }).KV;
  await putSettings(kv, { enabled: true, token: 'tk', groupName: '节点选择' });

  const content = '[Proxy]\n{nodes}\n\n[Proxy Group]\n{group} = select, {names}\n\n[Rule]\nDOMAIN-SUFFIX,example.com,{group}\nFINAL,{group}\n';
  const saved = await saveConfig(kv, { name: '自定义 Surge', core: 'surge', content });
  await putSettings(kv, { bindings: { surge: saved.id } });

  const nodes = [
    { type: 'shadowsocks', tag: '香港 01', server: '1.1.1.1', server_port: 8388, method: 'aes-256-gcm', password: 'p' },
    { type: 'trojan', tag: '德国 01', server: 'de.example.com', server_port: 443, password: 'pw', tls: { enabled: true, server_name: 'de.example.com' } },
  ] as never;

  const settings = await getSettings(kv);
  assert.equal(settings.bindings?.surge, saved.id);

  const blocks = clientBlocks('surge', nodes, '节点选择');
  const text = renderClientTemplate(content, blocks);
  assert.match(text, /DOMAIN-SUFFIX,example\.com,节点选择/);
  assert.match(text, /香港 01 = ss, 1\.1\.1\.1, 8388/);
  assert.match(text, /节点选择 = select, 香港 01, 德国 01/);

  // 其它客户端不受影响，仍走内置结构
  assert.match(toLoon(nodes, '节点选择'), /\[Proxy Group\]/);
});

test('shadow-tls 两种写法都解析成 detour + 伴生节点，https URL 保认证', async () => {
  const userinfo = Buffer.from('aes-256-gcm:pass1').toString('base64url');
  const payload = Buffer.from(JSON.stringify({ host: 'st.example.com', password: 'pw', version: 3 })).toString('base64');

  const byQuery = parseLine(`ss://${userinfo}@1.2.3.4:8388?shadow-tls=${payload}#ST1`);
  assert.equal(byQuery.length, 2);
  assert.equal(byQuery[0]?.type, 'shadowsocks');
  assert.equal(byQuery[0]?.detour, 'ST1_shadowtls');
  assert.equal(byQuery[1]?.type, 'shadowtls');
  assert.equal(byQuery[1]?.tls?.server_name, 'st.example.com');
  assert.equal(byQuery[1]?.password, 'pw');

  const byPlugin = parseLine(`ss://${userinfo}@1.2.3.4:8388?plugin=shadow-tls%3Bhost%3Dst.example.com%3Bpassword%3Dpw%3Bversion%3D3#ST2`);
  assert.equal(byPlugin.length, 2);
  assert.equal(byPlugin[1]?.type, 'shadowtls');
  assert.equal(byPlugin[1]?.tls?.server_name, 'st.example.com');

  const web = parseLine('https://user:p%40ss@h.example.com:8443#WEB');
  assert.equal(web[0]?.type, 'http');
  assert.equal(web[0]?.username, 'user');
  assert.equal(web[0]?.password, 'p@ss');
  assert.equal(web[0]?.tag, 'WEB');
});

test('shadow-tls 节点在 sing-box / mihomo 输出里都合法', async () => {
  const userinfo = Buffer.from('aes-256-gcm:pass1').toString('base64url');
  const payload = Buffer.from(JSON.stringify({ host: 'st.example.com', password: 'pw', version: 3 })).toString('base64');
  const parsed = parseLine(`ss://${userinfo}@1.2.3.4:8388?shadow-tls=${payload}#ST`);
  assert.equal(parsed.length, 2);

  const sb = buildSingbox(TEST_SINGBOX as never, { all: parsed } as never, { version: '1.15' }) as {
    outbounds: Array<{ tag: string; type: string; detour?: string }>;
  };
  const ssOut = sb.outbounds.find((o) => o.tag === 'ST');
  const stOut = sb.outbounds.find((o) => o.type === 'shadowtls');
  assert.ok(ssOut && stOut, 'sing-box 应同时输出 ss 与 shadowtls');
  assert.equal(ssOut.detour, stOut.tag);

  const mh = buildMihomo(
    { 'proxy-groups': [{ name: 'PROXY', type: 'select', proxies: ['{all}'] }] } as never,
    { all: parsed } as never,
  ) as { proxies: Array<{ name: string; plugin?: string; 'plugin-opts'?: Record<string, unknown> }> };
  const proxy = mh.proxies.find((p) => p.name === 'ST' && p.plugin === 'shadow-tls');
  assert.ok(proxy, 'mihomo 应输出折叠后的 shadow-tls 代理');
  assert.equal(proxy!['plugin-opts']?.host, 'st.example.com');
});
