import type { ParseResult, ProxyNode } from './types.ts';
import { genName, parseQuery, toInt, asString, unquote } from './util.ts';
import { splitUri, splitList, stripBrackets } from './uri.ts';

export function parse(data: string): ParseResult {
  const p = splitUri(data);
  if (!p) return null;

  const netlocFull = p.path ? p.netloc + p.path : p.netloc;
  if (!netlocFull.includes('@')) return null;
  const idx = netlocFull.lastIndexOf('@');
  const cred = netlocFull.slice(0, idx);
  const hostPart = netlocFull.slice(idx + 1);

  const q = parseQuery(p.query);
  const hostPort = hostPart.split(/:(?=[^:]*$)/);
  if (hostPort.length < 2) return null;

  const node: ProxyNode = {
    tag: unquote(p.fragment) || `${genName()}_trojan`,
    type: 'trojan',
    server: stripBrackets(hostPort[0]),
    server_port: toInt(hostPort[1].split('/')[0]),
    password: cred,
    tls: { enabled: true, insecure: false },
  };

  if (asString(q.allowInsecure) === '1') node.tls!.insecure = true;
  if (asString(q.alpn)) node.tls!.alpn = splitList(asString(q.alpn));
  if (asString(q.sni)) node.tls!.server_name = asString(q.sni);
  if (asString(q.fp)) node.tls!.utls = { enabled: true, fingerprint: asString(q.fp) };

  const type = asString(q.type);
  if (type === 'h2') {
    node.transport = { type: 'http', host: asString(q.host, node.server), path: asString(q.path, '/') };
  }
  if (type === 'ws') {
    if (asString(q.host)) {
      const rawPath = asString(q.path, '/') || '/';
      const m = rawPath.match(/\?ed=(\d+)$/);
      node.transport = {
        type: 'ws',
        path: m ? rawPath.split('?ed=')[0] : rawPath,
        headers: { Host: asString(q.host) },
      };
    }
  } else if (type === 'grpc') {
    node.transport = { type: 'grpc', service_name: asString(q.serviceName) };
  }

  const proto = asString(q.protocol);
  if (proto === 'smux' || proto === 'yamux' || proto === 'h2mux') {
    const mux: NonNullable<ProxyNode['multiplex']> = { enabled: true, protocol: proto };
    if (asString(q['max-streams'])) mux.max_streams = toInt(q['max-streams']);
    else {
      mux.max_connections = toInt(q['max-connections']);
      mux.min_streams = toInt(q['min-streams']);
    }
    if (asString(q.padding) === 'True') mux.padding = true;
    node.multiplex = mux;
  }
  return node;
}
