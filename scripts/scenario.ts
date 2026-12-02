import { writeFileSync, mkdirSync } from 'node:fs';
import { parseLine } from '../src/parsers/index.ts';
import { applyNaming } from '../src/render/naming.ts';
import { buildSingbox } from '../src/render/singbox.ts';
import { buildMihomo } from '../src/render/mihomo.ts';
import { toSurge, toLoon, toQuanX, toSurfboard, toQuantumult, supportedCount } from '../src/render/clients.ts';
import { toYaml } from '../src/render/yaml.ts';
import { DEFAULT_SINGBOX, DEFAULT_MIHOMO } from '../src/render/defaults.ts';
import type { ProxyNode } from '../src/parsers/types.ts';

// 模拟一份真实机场订阅：多协议、多地区、emoji 名称、含 gRPC/REALITY/WS
const links = [
  'ss://YWVzLTI1Ni1nY206cGFzczE@hk1.example.com:8388#%F0%9F%87%AD%F0%9F%87%B0%20%E9%A6%99%E6%B8%AF%2001',
  'ss://YWVzLTI1Ni1nY206cGFzczI@hk2.example.com:8388?plugin=obfs-local;obfs=http;obfs-host=cdn.example.com#%E9%A6%99%E6%B8%AF%2002',
  `ss://2022-blake3-aes-128-gcm:${encodeURIComponent(Buffer.alloc(16, 7).toString('base64'))}@sg1.example.com:8389#%F0%9F%87%B8%F0%9F%87%AC%20%E6%96%B0%E5%8A%A0%E5%9D%A1%2001`,
  'vmess://' + Buffer.from(JSON.stringify({ v: '2', ps: '🇯🇵 日本 01', add: 'jp1.example.com', port: '443', id: '11111111-1111-4111-8111-111111111111', aid: '0', net: 'ws', path: '/ws', host: 'jp1.example.com', tls: 'tls', sni: 'jp1.example.com' })).toString('base64'),
  'vmess://' + Buffer.from(JSON.stringify({ v: '2', ps: '🇯🇵 日本 02', add: 'jp2.example.com', port: '443', id: '22222222-2222-4222-8222-222222222222', aid: '0', net: 'grpc', path: 'grpc-svc', tls: 'tls', sni: 'jp2.example.com' })).toString('base64'),
  'vless://33333333-3333-4333-8333-333333333333@us1.example.com:443?encryption=none&security=reality&sni=www.apple.com&fp=chrome&pbk=abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG&sid=0123&type=tcp&flow=xtls-rprx-vision#%F0%9F%87%BA%F0%9F%87%B8%20%E7%BE%8E%E5%9B%BD%2001',
  'vless://44444444-4444-4444-8444-444444444444@us2.example.com:443?encryption=none&security=tls&sni=us2.example.com&type=grpc&serviceName=svc#%E7%BE%8E%E5%9B%BD%2002',
  'vless://55555555-5555-4555-8555-555555555555@us3.example.com:443?encryption=none&security=tls&type=httpupgrade&path=%2Fup&host=us3.example.com#%E7%BE%8E%E5%9B%BD%2003',
  'trojan://pw-trojan@de1.example.com:443?sni=de1.example.com#%F0%9F%87%A9%F0%9F%87%AA%20%E5%BE%B7%E5%9B%BD%2001',
  'hysteria2://pw-hy2@kr1.example.com:8443?sni=kr1.example.com&obfs=salamander&obfs-password=ob#%F0%9F%87%B0%F0%9F%87%B7%20%E9%9F%A9%E5%9B%BD%2001',
  'tuic://66666666-6666-4666-8666-666666666666:pw-tuic@tw1.example.com:8443?alpn=h3&sni=tw1.example.com#%E5%8F%B0%E6%B9%BE%2001',
  'anytls://pw-any@uk1.example.com:443?sni=uk1.example.com#%E8%8B%B1%E5%9B%BD%2001',
  'socks://dXNlcjpwYXNz@fr1.example.com:1080#%E6%B3%95%E5%9B%BD%2001',
  'http://user:pass@nl1.example.com:8080#%E8%8D%B7%E5%85%B0%2001',
];

const nodes: ProxyNode[] = [];
for (const link of links) nodes.push(...parseLine(link));
const named = applyNaming(nodes, { emoji: true, prefix: false, mask: null });
const groups = { main: named };

mkdirSync('out/scenario', { recursive: true });
writeFileSync('out/scenario/nodes.json', JSON.stringify(named.map((n) => ({ tag: n.tag, type: n.type })), null, 2));

for (const version of ['1.11', '1.12', '1.13', '1.14', '1.15'] as const) {
  const cfg = buildSingbox(structuredClone(DEFAULT_SINGBOX), groups, { version });
  writeFileSync(`out/scenario/singbox-${version}.json`, JSON.stringify(cfg, null, 2));
}
writeFileSync('out/scenario/mihomo.yaml', toYaml(buildMihomo(structuredClone(DEFAULT_MIHOMO), groups) as never));
writeFileSync('out/scenario/surge.conf', toSurge(named, 'PROXY'));
writeFileSync('out/scenario/loon.conf', toLoon(named, 'PROXY'));
writeFileSync('out/scenario/quanx.conf', toQuanX(named, 'PROXY'));
writeFileSync('out/scenario/surfboard.conf', toSurfboard(named, 'PROXY'));
writeFileSync('out/scenario/quantumult.conf', toQuantumult(named, 'PROXY'));

const summary = {
  nodes: named.length,
  byType: named.reduce<Record<string, number>>((acc, n) => ({ ...acc, [n.type]: (acc[n.type] ?? 0) + 1 }), {}),
  supported: {
    surge: supportedCount('surge', named),
    loon: supportedCount('loon', named),
    quanx: supportedCount('quanx', named),
    surfboard: supportedCount('surfboard', named),
    quantumult: supportedCount('quantumult', named),
  },
};
writeFileSync('out/scenario/summary.json', JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
