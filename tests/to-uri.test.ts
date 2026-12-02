import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { detect } from '../src/fetch/detect.ts';
import { toUri, toUris } from '../src/render/to-uri.ts';
import { parseLine } from '../src/parsers/index.ts';
import type { ProxyNode } from '../src/parsers/types.ts';

test('节点 → URI：覆盖真实订阅的 80 个节点并可回解析', () => {
  const nodes = detect(readFileSync(new URL('./fixtures/real-sub.json', import.meta.url), 'utf8')).nodes;
  const uris = toUris(nodes);
  assert.ok(uris.length >= 60, `应生成足够多 URI，实际 ${uris.length}`);
  let parsed = 0;
  for (const uri of uris) {
    const back = parseLine(uri);
    if (back.length > 0) parsed += 1;
  }
  assert.ok(parsed / uris.length > 0.9, `回解析成功率过低：${parsed}/${uris.length}`);
});

test('节点 → URI：各协议字段映射', () => {
  const ss: ProxyNode = { tag: 'S', type: 'shadowsocks', server: '1.1.1.1', server_port: 8388, method: 'aes-256-gcm', password: 'p' };
  assert.match(String(toUri(ss)), /^ss:\/\/[A-Za-z0-9_-]+@1\.1\.1\.1:8388#S$/);

  const vless: ProxyNode = {
    tag: 'V', type: 'vless', server: '2.2.2.2', server_port: 443, uuid: 'u',
    tls: { enabled: true, server_name: 'a.com', reality: { enabled: true, public_key: 'pk', short_id: 'ab' } },
    transport: { type: 'ws', path: '/ws', headers: { Host: 'a.com' } },
  };
  const uri = String(toUri(vless));
  assert.match(uri, /security=reality/);
  assert.match(uri, /pbk=pk/);
  assert.match(uri, /type=ws/);
  assert.match(uri, /path=%2Fws/);

  const hy2: ProxyNode = { tag: 'H', type: 'hysteria2', server: '3.3.3.3', server_port: 8443, password: 'p', obfs: { type: 'salamander', password: 'x' } };
  assert.match(String(toUri(hy2)), /obfs=salamander/);

  const wg: ProxyNode = { tag: 'W', type: 'wireguard', server: '4.4.4.4', server_port: 51820, private_key: 'k' };
  assert.equal(toUri(wg), null);
});
