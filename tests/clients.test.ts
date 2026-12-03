import { test } from 'node:test';
import assert from 'node:assert';
import { toSurge, toQuanX, toLoon, toSurfboard, toQuantumult, supportedCount } from '../src/render/clients/index.ts';

const ss = { type: 'shadowsocks', tag: 'SS', server: '1.2.3.4', server_port: 8388, method: 'aes-256-gcm', password: 'pw' } as never;
const vmessWs = {
  type: 'vmess', tag: 'VM', server: '5.6.7.8', server_port: 443, uuid: 'u-1',
  tls: { enabled: true, server_name: 'a.com' }, transport: { type: 'ws', path: '/ws', headers: { Host: 'a.com' } },
} as never;
const trojan = { type: 'trojan', tag: 'TR', server: '9.9.9.9', server_port: 8443, password: 'pw2', tls: { enabled: true, server_name: 'b.com' } } as never;
const hy2 = { type: 'hysteria2', tag: 'HY', server: '3.3.3.3', server_port: 443, password: 'pw', down_mbps: 100, obfs: { type: 'salamander', password: 'ob' }, tls: { enabled: true, server_name: 'c.com' } } as never;
const vlessReality = {
  type: 'vless', tag: 'VL', server: '4.4.4.4', server_port: 443, uuid: 'u-2',
  tls: { enabled: true, server_name: 'www.apple.com', reality: { public_key: 'PBK', short_id: 'ab' } },
} as never;
const tuic = { type: 'tuic', tag: 'TU', server: '6.6.6.6', server_port: 443, uuid: 'u-3', password: 'pw', tls: { enabled: true, alpn: ['h3'] } } as never;
const socks = { type: 'socks', tag: 'S5', server: '7.7.7.7', server_port: 1080, username: 'u', password: 'p' } as never;
const http = { type: 'http', tag: 'HT', server: '8.8.8.8', server_port: 8080 } as never;
const wg = {
  type: 'wireguard', tag: 'WG', address: ['10.0.0.2/32'], private_key: 'pk',
  peers: [{ address: '1.1.1.1', port: 51820, public_key: 'pub' }], mtu: 1280,
} as never;
const grpc = { type: 'vless', tag: 'GR', server: '2.2.2.2', server_port: 443, uuid: 'u-4', tls: { enabled: true }, transport: { type: 'grpc', service_name: 'svc' } } as never;

test('Surge：各协议语法', () => {
  const text = toSurge([ss, vmessWs, trojan, hy2, vlessReality, tuic, socks, http, grpc, wg]);
  assert.ok(text.includes('SS = ss, 1.2.3.4, 8388, encrypt-method=aes-256-gcm, password=pw'));
  assert.ok(text.includes('VM = vmess, 5.6.7.8, 443, username=u-1'));
  assert.ok(text.includes('ws=true') && text.includes('ws-headers=Host:a.com'));
  assert.ok(text.includes('TR = trojan, 9.9.9.9, 8443, password=pw2'));
  assert.ok(text.includes('salamander-password=ob'));
  assert.ok(text.includes('reality-public-key=PBK') && text.includes('reality-short-id=ab'));
  assert.ok(text.includes('TU = tuic-v5, 6.6.6.6, 443, uuid=u-3, password=pw'));
  assert.ok(text.includes('S5 = socks5, 7.7.7.7, 1080, u, p'));
  assert.ok(text.includes('HT = http, 8.8.8.8, 8080'));
  assert.ok(text.includes('grpc=true, grpc-service-name=svc'));
  assert.ok(text.includes('WG = wireguard, section-name=WG'));
  assert.ok(text.includes('[WireGuard WG]'));
  assert.ok(text.includes('[Proxy Group]') && text.includes('[Rule]'));
});

test('Quantumult X：语法与 tag', () => {
  const text = toQuanX([ss, vmessWs, trojan, vlessReality, hy2, http]);
  assert.ok(text.includes('[server_local]'));
  assert.ok(text.includes('shadowsocks=1.2.3.4:8388, method=aes-256-gcm, password=pw, tag=SS'));
  assert.ok(text.includes('obfs=ws') && text.includes('obfs-uri=/ws'));
  assert.ok(text.includes('trojan=9.9.9.9:8443, password=pw2, over-tls=true'));
  assert.ok(text.includes('vless=4.4.4.4:443, method=none'));
  assert.ok(!text.includes('hysteria2='), 'QuanX 不支持 hysteria2，应跳过');
  assert.ok(text.includes('[policy]') && text.includes('[filter_local]'));
});

test('Loon：语法与 REALITY 参数名', () => {
  const text = toLoon([ss, vmessWs, vlessReality, hy2, http, socks]);
  assert.ok(text.includes('SS = Shadowsocks,1.2.3.4,8388,aes-256-gcm,"pw"'));
  assert.ok(text.includes('transport=ws') && text.includes('path=/ws'));
  assert.ok(text.includes('public-key=PBK') && text.includes('short-id=ab'));
  assert.ok(text.includes('Hysteria2,3.3.3.3,443'));
  assert.ok(text.includes('salamander-password=ob'));
  assert.ok(text.includes('https,8.8.8.8,8080') || text.includes('http,8.8.8.8,8080'));
});

test('Surfboard / Quantumult：结构', () => {
  const surf = toSurfboard([ss, wg]);
  assert.ok(surf.includes('[General]') && surf.includes('dns-server'));
  assert.ok(surf.includes('[WireGuard WG]'));

  const quan = toQuantumult([ss, vmessWs, trojan, socks]);
  assert.ok(quan.includes('[server]') && quan.includes('[policy]') && quan.includes('[filter]'));
  assert.ok(quan.includes('HK =') === false);
});

test('节点名含逗号/井号时分组引用保持一致', () => {
  const weird = { type: 'shadowsocks', tag: 'a,b#c', server: '1.2.3.4', server_port: 8388, method: 'aes-256-gcm', password: 'p' } as never;
  for (const text of [toSurge([weird]), toLoon([weird]), toQuanX([weird])]) {
    assert.ok(!/[,]#|#,/.test(text));
    assert.ok(text.includes('a b c'));
  }
});

test('不支持的协议被跳过并可计数', () => {
  const hysteria1 = { type: 'hysteria', tag: 'H1', server: '1.1.1.1', server_port: 443, password: 'p' } as never;
  assert.equal(supportedCount('surge', [ss, hysteria1]), 1);
  assert.equal(supportedCount('quanx', [ss, hysteria1]), 1);
  assert.equal(supportedCount('surge', [ss, wg]), 2);
});

test('传输层不支持的客户端会跳过节点而不是降级', () => {
  const vmessGrpc = {
    type: 'vmess', tag: 'G', server: 'a.com', server_port: 443, uuid: 'u',
    tls: { enabled: true }, transport: { type: 'grpc', service_name: 'svc' },
  } as never;
  const vlessGrpc = { ...(vmessGrpc as Record<string, unknown>), type: 'vless' } as never;
  const up = {
    type: 'vless', tag: 'U', server: 'a.com', server_port: 443, uuid: 'u',
    tls: { enabled: true }, transport: { type: 'httpupgrade', path: '/up' },
  } as never;

  assert.equal(supportedCount('surge', [vmessGrpc]), 0);
  assert.equal(supportedCount('surge', [vlessGrpc]), 1);
  assert.equal(supportedCount('loon', [vlessGrpc]), 0);
  assert.equal(supportedCount('surge', [up]), 1);
  assert.equal(supportedCount('surfboard', [up]), 1);
  assert.equal(supportedCount('quanx', [up]), 0);
});

test('QuanX 不输出 hysteria2 / wireguard', () => {
  const hy2 = { type: 'hysteria2', tag: 'H', server: 'a.com', server_port: 443, password: 'p' } as never;
  const wg = { type: 'wireguard', tag: 'W', address: ['10.0.0.2/32'], private_key: 'k', peers: [{ address: 'a', port: 1, public_key: 'p' }] } as never;
  const text = toQuanX([hy2, wg]);
  assert.ok(!text.includes('hysteria2='));
  assert.equal(supportedCount('quanx', [hy2, wg]), 0);
});
