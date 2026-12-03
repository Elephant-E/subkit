import type { ProxyNode } from '../../parsers/types.ts';

type AnyObj = Record<string, unknown>;

export function toTransport(p: AnyObj): ProxyNode['transport'] | undefined {
  const net = p.network as string | undefined;
  if (net === 'ws') {
    const opts = (p['ws-opts'] ?? {}) as AnyObj;
    const headers = (opts.headers ?? {}) as Record<string, string>;
    return { type: 'ws', path: opts.path ? String(opts.path) : '/', headers };
  }
  if (net === 'grpc') {
    const opts = (p['grpc-opts'] ?? {}) as AnyObj;
    return { type: 'grpc', service_name: String(opts['grpc-service-name'] ?? '') };
  }
  if (net === 'h2') {
    const opts = (p['h2-opts'] ?? {}) as AnyObj;
    const host = Array.isArray(opts.host) ? String(opts.host[0] ?? '') : (opts.host as string | undefined);
    const path = Array.isArray(opts.path) ? String(opts.path[0] ?? '') : (opts.path as string | undefined);
    return { type: 'http', host, path };
  }
  if (net === 'http') {
    const opts = (p['http-opts'] ?? {}) as AnyObj;
    const headers = (opts.headers ?? {}) as Record<string, string | string[]>;
    const hostHeader = headers.Host ?? headers.host;
    const host = Array.isArray(hostHeader) ? String(hostHeader[0]) : (hostHeader as string | undefined);
    const path = Array.isArray(opts.path) ? String(opts.path[0] ?? '') : (opts.path as string | undefined);
    return { type: 'http', host, path };
  }
  if (net === 'httpupgrade') {
    const opts = (p['http-upgrade-opts'] ?? {}) as AnyObj;
    const headers = (opts.headers ?? {}) as Record<string, string>;
    return { type: 'httpupgrade', path: opts.path ? String(opts.path) : '/', headers };
  }
  if (net === 'quic') return { type: 'quic' };
  return undefined;
}
