import type { ParseResult, ProxyNode } from './types.ts';
import { genName, parseQuery, asString, unquote } from './util.ts';
import { splitUri, splitList, firstInt, stripBrackets } from './uri.ts';
import { firstPort } from './util.ts';

export function parse(data: string): ParseResult {
  const p = splitUri(data);
  if (!p) return null;

  const q = parseQuery(p.query);
  const hp = p.netloc.split(/:(?=[^:]*$)/);
  if (hp.length < 2) return null;

  const node: ProxyNode = {
    tag: unquote(p.fragment) || `${genName()}_hysteria`,
    type: 'hysteria',
    server: stripBrackets(hp[0]),
    server_port: firstPort(hp[1].split(',')[0]) ?? 0,
    up_mbps: firstInt(asString(q.upmbps, '10') || '10'),
    down_mbps: firstInt(asString(q.downmbps, '100') || '100'),
    auth_str: asString(q.auth),
    tls: { enabled: true, server_name: asString(q.sni) || asString(q.peer), insecure: false },
  };
  if (asString(q.alpn)) node.tls!.alpn = splitList(asString(q.alpn));
  if (asString(q.insecure) === '1' || asString(q.allowInsecure) === '1') node.tls!.insecure = true;
  const obfs = asString(q.obfs);
  if (obfs && obfs !== 'none') node.obfs = obfs;
  return node;
}
