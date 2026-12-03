import { test } from 'node:test';
import assert from 'node:assert';
import { fromMihomoProxy, fromMihomoConfig } from '../src/transform/from-mihomo/index.ts';
import { detect } from '../src/fetch/detect.ts';

test('Clash → IR：常见协议字段映射', () => {
  const ss = fromMihomoProxy({ name: 'SS', type: 'ss', server: 'a.com', port: 8388, cipher: 'aes-256-gcm', password: 'pw' });
  assert.equal(ss?.type, 'shadowsocks');
  assert.equal(ss?.method, 'aes-256-gcm');

  const vm = fromMihomoProxy({
    name: 'VM', type: 'vmess', server: 'b.com', port: 443, uuid: 'u-1', cipher: 'auto',
    network: 'ws', 'ws-opts': { path: '/ws', headers: { Host: 'h.com' } },
    tls: true, servername: 's.com',
  });
  assert.deepEqual(vm?.transport, { type: 'ws', path: '/ws', headers: { Host: 'h.com' } });
  assert.equal(vm?.tls?.server_name, 's.com');

  const vl = fromMihomoProxy({
    name: 'VL', type: 'vless', server: 'c.com', port: 443, uuid: 'u-2',
    tls: true, 'reality-opts': { 'public-key': 'PBK', 'short-id': 'ab' },
  });
  assert.equal(vl?.tls?.reality?.public_key, 'PBK');
  assert.equal(vl?.tls?.reality?.short_id, 'ab');

  const tr = fromMihomoProxy({ name: 'TR', type: 'trojan', server: 'd.com', port: 443, password: 'pw', tls: true });
  assert.equal(tr?.type, 'trojan');

  const hy = fromMihomoProxy({ name: 'HY', type: 'hysteria2', server: 'e.com', port: 443, password: 'pw', obfs: 'salamander', 'obfs-password': 'k' });
  assert.equal(hy?.type, 'hysteria2');
});

test('Clash → IR：h2 / httpupgrade 传输与 wireguard', () => {
  const h2 = fromMihomoProxy({
    name: 'H2', type: 'vless', server: 'a.com', port: 443, uuid: 'u',
    network: 'h2', 'h2-opts': { host: ['h.com'], path: '/p' },
  });
  assert.deepEqual(h2?.transport, { type: 'http', host: 'h.com', path: '/p' });

  const up = fromMihomoProxy({
    name: 'UP', type: 'vless', server: 'a.com', port: 443, uuid: 'u',
    network: 'httpupgrade', 'http-upgrade-opts': { path: '/up', headers: { Host: 'h.com' } },
  });
  assert.equal(up?.transport?.type, 'httpupgrade');

  const wg = fromMihomoProxy({
    name: 'WG', type: 'wireguard', server: 'w.com', port: 51820, 'private-key': 'pk', ip: '10.0.0.2',
    peers: [{ server: 'p.com', port: 51820, 'public-key': 'pub' }],
  });
  assert.equal((wg?.peers as { address: string }[])[0].address, 'p.com');
  assert.deepEqual(wg?.address, ['10.0.0.2/32']);
});

test('Clash → IR：未知协议与非法端口返回 null', () => {
  assert.equal(fromMihomoProxy({ name: 'X', type: 'ssh', server: 'a.com', port: 22 }), null);
  assert.equal(fromMihomoProxy({ name: 'X', type: 'ss', server: '', port: 0 }), null);
  assert.equal(fromMihomoConfig({ proxies: [] }).length, 0);
});

test('detect：各种输入形态', () => {
  assert.equal(detect('ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A').fmt, 'uri-list');
  assert.equal(detect(Buffer.from('ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A').toString('base64')).fmt, 'base64');
  assert.equal(detect('proxies:\n  - name: A\n    type: ss\n    server: 1.2.3.4\n    port: 8388\n').fmt, 'clash-yaml');
  assert.equal(detect('{"outbounds":[{"type":"shadowsocks","tag":"A","server":"1.2.3.4","server_port":8388,"method":"aes-256-gcm","password":"p"}]}').fmt, 'singbox-json');
  assert.equal(detect('[{"type":"shadowsocks","tag":"A","server":"1.2.3.4","server_port":8388}]').nodes.length, 1);
  assert.equal(detect('<html><body>x</body></html>').fmt, 'html');
  assert.equal(detect('Error: quota 100% exceeded').fmt, 'unknown');
  assert.equal(detect('random text').fmt, 'unknown');
});

test('Clash → IR：hysteria / tuic / anytls / socks / http', () => {
  const hy = fromMihomoProxy({ name: 'H1', type: 'hysteria', server: 'a.com', port: 443, 'auth-str': 'auth', obfs: 'xplus' });
  assert.equal(hy?.type, 'hysteria');
  const tu = fromMihomoProxy({ name: 'TU', type: 'tuic', server: 'b.com', port: 443, uuid: 'u', password: 'p', alpn: ['h3'] });
  assert.equal(tu?.type, 'tuic');
  const an = fromMihomoProxy({ name: 'AN', type: 'anytls', server: 'c.com', port: 443, password: 'p' });
  assert.equal(an?.type, 'anytls');
  const so = fromMihomoProxy({ name: 'S5', type: 'socks5', server: 'd.com', port: 1080, username: 'u', password: 'p' });
  assert.equal(so?.type, 'socks');
  const ht = fromMihomoProxy({ name: 'HT', type: 'http', server: 'e.com', port: 8080, username: 'u', password: 'p' });
  assert.equal(ht?.type, 'http');
});

test('Clash → IR：ws early-data 与 grpc', () => {
  const ws = fromMihomoProxy({
    name: 'W', type: 'vmess', server: 'a.com', port: 443, uuid: 'u',
    network: 'ws', 'ws-opts': { path: '/ws?ed=2048', headers: { Host: 'h.com' } },
  });
  assert.equal(ws?.transport?.type, 'ws');
  const gr = fromMihomoProxy({ name: 'G', type: 'vless', server: 'b.com', port: 443, uuid: 'u', network: 'grpc', 'grpc-opts': { 'grpc-service-name': 'svc' } });
  assert.deepEqual(gr?.transport, { type: 'grpc', service_name: 'svc' });
});

test('mihomo 渲染：gRPC / httpupgrade / quic / early-data', async () => {
  const { toMihomoProxy } = await import('../src/render/mihomo/index.ts');
  const g = toMihomoProxy({ type: 'vless', tag: 'G', server: 'a.com', server_port: 443, uuid: 'u', tls: { enabled: true }, transport: { type: 'grpc', service_name: 'svc' } } as never);
  assert.equal(g?.network, 'grpc');
  assert.equal((g?.['grpc-opts'] as { 'grpc-service-name': string })['grpc-service-name'], 'svc');

  const h = toMihomoProxy({ type: 'vless', tag: 'H', server: 'a.com', server_port: 443, uuid: 'u', tls: { enabled: true }, transport: { type: 'http', host: 'h.com', path: '/p' } } as never);
  assert.equal(h?.network, 'h2');
  assert.deepEqual((h?.['h2-opts'] as { host: string[] }).host, ['h.com']);

  const u = toMihomoProxy({ type: 'vless', tag: 'U', server: 'a.com', server_port: 443, uuid: 'u', tls: { enabled: true }, transport: { type: 'httpupgrade', path: '/up' } } as never);
  assert.equal(u?.network, 'ws');
  assert.equal((u?.['ws-opts'] as { 'v2ray-http-upgrade': boolean })['v2ray-http-upgrade'], true);

  const q = toMihomoProxy({ type: 'vmess', tag: 'Q', server: 'a.com', server_port: 443, uuid: 'u', transport: { type: 'quic', security: 'none', key: 'k' } } as never);
  assert.equal(q?.network, 'quic');
  assert.deepEqual(q?.['quic-opts'], { security: 'none', key: 'k' });
});

test('Clash → IR：ss 插件与 http-opts headers', () => {
  const obfs = fromMihomoProxy({
    name: 'O', type: 'ss', server: 'a.com', port: 8388, cipher: 'aes-256-gcm', password: 'p',
    plugin: 'obfs', 'plugin-opts': { mode: 'http', host: 'h.com' },
  });
  assert.equal(obfs?.plugin, 'obfs-local');
  assert.ok(String(obfs?.plugin_opts).includes('obfs=http'));

  const v2 = fromMihomoProxy({
    name: 'V2', type: 'ss', server: 'a.com', port: 8388, cipher: 'aes-256-gcm', password: 'p',
    plugin: 'v2ray-plugin', 'plugin-opts': { mode: 'websocket', tls: true, host: 'h.com', path: '/ws' },
  });
  assert.equal(v2?.plugin, 'v2ray-plugin');
  assert.ok(String(v2?.plugin_opts).includes('tls'));

  const ht = fromMihomoProxy({
    name: 'HT', type: 'vless', server: 'a.com', port: 80, uuid: 'u',
    network: 'http', 'http-opts': { path: ['/p'], headers: { Host: ['h.com'] } },
  });
  assert.deepEqual(ht?.transport, { type: 'http', host: 'h.com', path: '/p' });
});

test('Clash → IR：缺省字段回退', () => {
  const ssNoPlugin = fromMihomoProxy({ name: 'S', type: 'ss', server: 'a.com', port: 1, password: 'p' });
  assert.equal(ssNoPlugin?.plugin, undefined);

  const vmNoTls = fromMihomoProxy({ name: 'V', type: 'vmess', server: 'a.com', port: 1, uuid: 'u' });
  assert.equal(vmNoTls?.tls, undefined);
  assert.equal(vmNoTls?.alter_id, 0);

  const trNoTls = fromMihomoProxy({ name: 'T', type: 'trojan', server: 'a.com', port: 1, password: 'p' });
  assert.equal(trNoTls?.tls?.enabled, true); // trojan 恒为 TLS

  const hy2NoObfs = fromMihomoProxy({ name: 'H', type: 'hysteria2', server: 'a.com', port: 1, password: 'p' });
  assert.equal(hy2NoObfs?.type, 'hysteria2');

  const wgNoIp = fromMihomoProxy({ name: 'W', type: 'wireguard', server: 'a.com', port: 1, 'private-key': 'k', peers: [] });
  assert.equal(wgNoIp?.address, undefined);
});
