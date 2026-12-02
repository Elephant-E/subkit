import type { ParseResult, ProxyNode } from './types.ts';
import { genName, parseQuery, asString, unquote, firstPort } from './util.ts';
import { splitUri, splitList, stripBrackets } from './uri.ts';

export function parse(data: string): ParseResult {
  const p = splitUri(data);
  if (!p) return null;

  const netloc = p.path ? p.netloc + p.path : p.netloc;
  const idx = netloc.lastIndexOf('@');
  if (idx < 0) return null;
  const cred = netloc.slice(0, idx);
  const hostPart = netloc.slice(idx + 1);

  const q = parseQuery(p.query);
  const hostPort = hostPart.split(/:(?=[^:]*$)/);
  if (hostPort.length < 2) return null;

  const credParts = cred.split(':');
  const port = firstPort(hostPort[1]);
  if (!port) return null;
  const node: ProxyNode = {
    tag: unquote(p.fragment) || `${genName()}_tuic`,
    type: 'tuic',
    server: stripBrackets(hostPort[0]),
    server_port: port,
    uuid: credParts[0],
    password: credParts.length > 1 ? credParts[1] : asString(q.password),
    congestion_control: asString(q.congestion_control, 'bbr') || 'bbr',
    udp_relay_mode: asString(q.udp_relay_mode) || null,
    zero_rtt_handshake: false,
    heartbeat: '10s',
    tls: { enabled: true, alpn: splitList(asString(q.alpn), 'h3'), insecure: false },
  };

  if (asString(q.allow_insecure) === '1') node.tls!.insecure = true;
  const disableSni = asString(q.disable_sni);
  if (disableSni && disableSni !== '1') {
    node.tls!.server_name = asString(q.sni) || asString(q.peer);
  }
  if (asString(q.sni) || asString(q.peer)) {
    node.tls!.server_name = asString(q.sni) || asString(q.peer);
  }
  return node;
}
