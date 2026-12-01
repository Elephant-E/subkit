import type { ParseResult, ProxyNode } from './types.ts';
import { genName, parseQuery, toInt, unquote } from './util.ts';
import { splitUri, stripBrackets } from './uri.ts';

export function parse(data: string): ParseResult {
  const p = splitUri(data);
  if (!p) return null;

  const grouped: Record<string, string[]> = {};
  for (const [k, v] of new URLSearchParams(p.query)) {
    if (v === '') continue;
    (grouped[k] ??= []).push(v.replace(/ /g, '+'));
  }
  const q: Record<string, string> = {};
  for (const [k, v] of Object.entries(grouped)) q[k] = v.length > 1 ? v.join(',') : v[0];

  const afterAt = p.netloc.split('@').slice(-1)[0];
  const hostPort = afterAt.split(/:(?=[^:]*$)/);
  if (hostPort.length < 2) return null;

  const node: ProxyNode = {
    tag: unquote(p.fragment) || `${genName()}_wireguard`,
    type: 'wireguard',
    private_key: q.privateKey || unquote(p.netloc.split('@')[0]),
    peers: [
      {
        address: stripBrackets(hostPort[0]),
        port: toInt(hostPort[1]),
        public_key: q.publicKey || q.publickey || null,
        allowed_ips: ['0.0.0.0/0'],
        persistent_keepalive_interval: 30,
      },
    ],
  };

  const peer = (node.peers as Record<string, unknown>[])[0];
  if (q.mtu) node.mtu = toInt(q.mtu);
  if (q.reserved) {
    peer.reserved = q.reserved.includes(',') ? q.reserved.split(',').map((v) => toInt(v)) : q.reserved;
  }

  const ipValue = q.ip || q.address;
  if (ipValue && ipValue.includes(',')) {
    let [v4, v6] = ipValue.split(',');
    if (!v4.includes('/')) v4 += '/32';
    if (!v6.includes('/')) v6 += '/128';
    node.address = [v4, v6];
  } else if (ipValue) {
    node.address = [ipValue.includes('/') ? ipValue : `${ipValue}/32`];
  }
  if (q.presharedKey) peer.pre_shared_key = q.presharedKey;
  return node;
}
