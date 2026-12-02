import type { ParseResult, ProxyNode } from './types.ts';
import { b64Decode, genName, parseQuery, toInt, asString } from './util.ts';

export function parse(data: string): ParseResult {
  const info = data.slice(8);
  if (!info || info.trim() === '') return null;

  if (info.includes('?')) {
    const [main, search = ''] = info.split('?');
    const q = parseQuery(search.split('#')[0]);
    const [cred, hostPart = ''] = main.split('@');
    let credDecoded = cred;
    try {
      credDecoded = b64Decode(cred);
    } catch {
      credDecoded = cred;
    }
    const hostPort = hostPart.split(':');
    const credHead = credDecoded;
    const node: ProxyNode = {
      tag: asString(q.remarks) || `${genName()}_vmess`,
      type: 'vmess',
      server: hostPort[0],
      server_port: toInt(hostPort[1]),
      uuid: credHead.split(':').slice(-1)[0],
      security: credHead.includes(':') ? credHead.split(':')[0] : 'auto',
      alter_id: toInt(q.alterId ?? '0', 0),
      packet_encoding: 'xudp',
    };
    const tlsParam = asString(q.tls);
    if (tlsParam !== '' || asString(q.security) === 'tls') {
      node.tls = {
        enabled: true,
        insecure: true,
        server_name: asString(q.peer),
      };
      const sni = asString(q.sni);
      if (sni) {
        node.tls.server_name = sni;
        node.tls.utls = { enabled: true, fingerprint: asString(q.fp, 'chrome') || 'chrome' };
      }
    }
    if (asString(q.obfs) === 'websocket' || asString(q.type) === 'ws') {
      const rawPath = asString(q.path, '/') || '/';
      node.transport = {
        type: 'ws',
        path: rawPath.split('?ed=')[0],
        headers: { Host: asString(q.host) },
      };
      const obfsParam = asString(q.obfsParam);
      if (obfsParam) {
        try {
          const j = JSON.parse(obfsParam) as { Host?: string };
          node.transport.headers = { Host: j.Host || asString(q.host) };
        } catch {
        }
      }
    }
    return node;
  }

  let proxyStr: string;
  try {
    proxyStr = b64Decode(info);
  } catch {
    return null;
  }

  let item: Record<string, unknown>;
  try {
    item = JSON.parse(proxyStr) as Record<string, unknown>;
  } catch {
    return null;
  }

  const ps = typeof item.ps === 'string' ? item.ps.trim() : '';
  const scy = item.scy === 'http' || item.scy === undefined || item.scy === null ? 'auto' : String(item.scy);
  const node: ProxyNode = {
    tag: ps || `${genName()}_vmess`,
    type: 'vmess',
    server: String(item.add ?? ''),
    server_port: toInt(item.port),
    uuid: String(item.id ?? ''),
    security: scy,
    alter_id: toInt(item.aid ? String(item.aid) : '0', 0),
    packet_encoding: 'xudp',
  };
  if (node.security === 'gun') node.security = 'auto';

  const tlsField = item.tls;
  if (typeof tlsField === 'string' && tlsField !== '' && tlsField !== 'none') {
    const net = String(item.net ?? '');
    node.tls = {
      enabled: true,
      insecure: true,
      server_name: net !== 'h2' && net !== 'http' ? String(item.host ?? '') : '',
    };
    if (item.verify_cert === false) node.tls.insecure = false;
    if (item.sni) node.tls.server_name = String(item.sni);
    if (item.fp) node.tls.utls = { enabled: true, fingerprint: String(item.fp) };
  }

  const net = item.net ? String(item.net) : '';
  if (net === 'h2' || net === 'http') {
    const transport: Record<string, unknown> = { type: 'http' };
    if (item.headers) transport.headers = item.headers;
    if (item.host) transport.host = item.host;
    if (item.path) {
      if (typeof item.path === 'string') {
        transport.path = item.path.split('?')[0];
      } else if (Array.isArray(item.path)) {
        transport.method = 'GET';
        transport.path = item.path[0];
      }
    }
    node.transport = transport as ProxyNode['transport'];
  } else if (net === 'ws') {
    let transport: Record<string, unknown> = { type: 'ws' };
    if (item.host) {
      transport = { type: 'ws', headers: { Host: String(item.host) } };
    }
    if (item.path && typeof item.path === 'string') {
      const m = item.path.match(/\?ed=(\d+)$/);
      transport.path = m ? item.path.split('?ed=')[0] : item.path;
      if (m) {
        transport.early_data_header_name = 'Sec-WebSocket-Protocol';
        transport.max_early_data = toInt(item.path.split('?ed=')[1]);
      }
    }
    node.transport = transport as ProxyNode['transport'];
  } else if (net === 'quic') {
    node.transport = { type: 'quic' };
  } else if (net === 'grpc') {
    node.transport = { type: 'grpc', service_name: String(item.path ?? '') };
  } else if (net === 'httpupgrade') {
    const host = item.host ? String(item.host) : '';
    node.transport = {
      type: 'httpupgrade',
      path: item.path ? String(item.path) : '/',
      headers: host ? { Host: host } : {},
    };
  }

  const proto = String(item.protocol ?? '');
  if (proto === 'smux' || proto === 'yamux' || proto === 'h2mux') {
    const mux: NonNullable<ProxyNode['multiplex']> = { enabled: true, protocol: proto };
    if (item.max_streams) {
      mux.max_streams = toInt(item.max_streams);
    } else {
      mux.max_connections = toInt(item.max_connections);
      mux.min_streams = toInt(item.min_streams);
    }
    if (item.padding === true) mux.padding = true;
    node.multiplex = mux;
  }

  return node;
}
