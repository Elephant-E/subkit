import type { ParseResult, ProxyNode } from './types.ts';
import { b64Decode, genName, parseQuery, toInt, asString } from './util.ts';
import { splitUri, stripBrackets } from './uri.ts';

export function parse(data: string): ParseResult {
  const p = splitUri(data);
  if (!p) return null;

  const netlocQuery = parseQuery(p.netloc);
  const netloc = b64Decode(p.netloc.split('&')[0]);
  const cred = netloc.includes('@') ? netloc.slice(0, netloc.lastIndexOf('@')) : '';
  const hostPart = netloc.includes('@') ? netloc.slice(netloc.lastIndexOf('@') + 1) : netloc;
  const hp = hostPart.split(/:(?=[^:]*$)/);
  if (hp.length < 2) return null;

  const node: ProxyNode = {
    tag: p.fragment || `${genName()}_http`,
    type: 'http',
    server: stripBrackets(hp[0]),
    server_port: toInt(hp[1]),
    tls: { enabled: true, insecure: true },
  };
  if (asString(netlocQuery.sni)) node.tls!.server_name = asString(netlocQuery.sni);
  if (cred) {
    node.username = cred.split(':')[0];
    node.password = cred.split(':')[1];
  }
  return node;
}
