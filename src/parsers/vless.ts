import type { ParseResult, ProxyNode } from './types.ts';
import { b64Decode, genName, parseQuery, toInt, asString, unquote } from './util.ts';
import { splitUri } from './uri.ts';

export function parse(data: string): ParseResult {
  const parts = splitUri(data);
  if (!parts) return null;

  let netloc: string;
  try {
    netloc = b64Decode(parts.netloc);
  } catch {
    netloc = parts.netloc;
  }

  const at = netloc.split('@');
  if (at.length < 2) return null;
  const hostPort = at[1].split(/:(?=[^:]*$)/);
  if (hostPort.length < 2 || !/^\d+$/.test(hostPort[1])) return null;

  const server = hostPort[0].replace(/[[\]]/g, '');
  const serverPort = Number.parseInt(hostPort[1], 10);

  const q = parseQuery(parts.query);

  const remarksRaw = asString(q.remarks) || parts.fragment;
  let tag: string;
  try {
    tag = unquote(remarksRaw);
  } catch {
    tag = remarksRaw;
  }
  if (!tag) tag = `${genName()}_vless`;

  const node: ProxyNode = {
    tag,
    type: 'vless',
    server,
    server_port: serverPort,
    uuid: at[0].split(/:(?=[^:]*$)/).slice(-1)[0],
    packet_encoding: asString(q.packetEncoding, 'xudp') || 'xudp',
  };

  const security = asString(q.security);
  if (!['None', 'none', ''].includes(security) || asString(q.tls) === '1') {
    node.tls = { enabled: true, insecure: false, server_name: '' };
    if (asString(q.allowInsecure) === '1') node.tls.insecure = true;
    node.tls.server_name = asString(q.sni) || asString(q.peer);
    if (node.tls.server_name === 'None') node.tls.server_name = '';
    if (security === 'reality' || asString(q.pbk)) {
      const pbk = asString(q.pbk).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
      node.tls.reality = { enabled: true, public_key: pbk };
      const sid = q.sid;
      if (typeof sid === 'string' && sid.trim().toLowerCase() !== 'none') {
        node.tls.reality.short_id = sid;
      }
      node.tls.utls = { enabled: true };
      if (asString(q.fp)) node.tls.utls = { enabled: true, fingerprint: asString(q.fp) };
    }
  }

  const flow = asString(q.flow);
  if (flow && node.tls?.enabled) node.flow = flow;

  const type = asString(q.type);
  const obfs = asString(q.obfs);

  const buildWs = (hostValue: string) => {
    const rawPath = asString(q.path, '/') || '/';
    const m = rawPath.match(/\?ed=(\d+)$/);
    const transport: Record<string, unknown> = {
      type: 'ws',
      path: m ? rawPath.split('?ed=')[0] : rawPath,
      headers: { Host: hostValue },
    };
    if (m) {
      transport.early_data_header_name = 'Sec-WebSocket-Protocol';
      transport.max_early_data = Number.parseInt(rawPath.split('?ed=')[1], 10);
    }
    return transport as ProxyNode['transport'];
  };

  if (type) {
    if (type === 'http') {
      node.transport = { type: 'http' };
    } else if (type === 'ws') {
      const host = q.host === undefined && asString(q.sni) === 'None' ? '' : asString(q.host, asString(q.sni));
      node.transport = buildWs(host);
      const headers = (node.transport as { headers?: Record<string, string> }).headers;
      if (node.tls && !node.tls.server_name && headers?.Host) {
        node.tls.server_name = headers.Host;
      }
    } else if (type === 'grpc') {
      node.transport = { type: 'grpc', service_name: asString(q.serviceName) };
    } else if (type === 'httpupgrade') {
      const host = asString(q.host, asString(q.sni));
      node.transport = {
        type: 'httpupgrade',
        path: asString(q.path, '/') || '/',
        headers: host ? { Host: host } : {},
      };
    }
  } else if (obfs === 'websocket') {
    const host = q.obfsParam === undefined && asString(q.sni) === 'None' ? '' : asString(q.peer, asString(q.obfsParam));
    node.transport = buildWs(host);
    const wsHeaders = (node.transport as { headers?: Record<string, string> }).headers;
    if (node.tls && !node.tls.server_name && wsHeaders?.Host) {
      node.tls.server_name = wsHeaders.Host;
    }
  }

  const proto = asString(q.protocol);
  if (proto === 'smux' || proto === 'yamux' || proto === 'h2mux') {
    const mux: NonNullable<ProxyNode['multiplex']> = { enabled: true, protocol: proto };
    if (asString(q['max-streams'])) {
      mux.max_streams = toInt(q['max-streams']);
    } else {
      mux.max_connections = toInt(q['max-connections']);
      mux.min_streams = toInt(q['min-streams']);
    }
    if (asString(q.padding) === 'True') mux.padding = true;
    node.multiplex = mux;
  }

  return node;
}
