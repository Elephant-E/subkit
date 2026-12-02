import type { ParseResult, ProxyNode } from './types.ts';
import { genName, parseQuery, toInt, asString, unquote } from './util.ts';
import { splitUri, splitList, stripBrackets } from './uri.ts';

export function parse(data: string): ParseResult {
  const p = splitUri(data);
  if (!p) return null;

  const q = parseQuery(p.query);
  if (!p.netloc.includes('@') && !asString(q.auth)) return null;
  const afterAt = p.netloc.split('@').slice(-1)[0];
  const node: ProxyNode = {
    tag: unquote(p.fragment) || `${genName()}_anytls`,
    type: 'anytls',
    server: stripBrackets(afterAt.split(/:(?=[^:]*$)/)[0]),
    server_port: toInt(afterAt.split(/:(?=[^:]*$)/).slice(-1)[0].split(',')[0]),
    password: asString(q.auth) || p.netloc.split('@')[0].split(/:(?=[^:]*$)/).slice(-1)[0],
    tls: { enabled: true, server_name: asString(q.sni) || asString(q.peer), insecure: false },
  };

  if (asString(q.idleSessionCheckInterval)) node.idle_session_check_interval = `${asString(q.idleSessionCheckInterval)}s`;
  if (asString(q.idleSessionTimeout)) node.idle_session_timeout = `${asString(q.idleSessionTimeout)}s`;
  if (asString(q.minIdleSession)) node.min_idle_session = toInt(q.minIdleSession);
  if (asString(q.fp)) node.tls!.utls = { enabled: true, fingerprint: asString(q.fp) };
  if (asString(q.alpn)) node.tls!.alpn = splitList(asString(q.alpn));
  if (asString(q.insecure) === '1' || asString(q.allowInsecure) === '1') node.tls!.insecure = true;
  return node;
}
