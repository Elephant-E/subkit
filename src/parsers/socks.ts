import type { ParseResult, ProxyNode } from './types.ts';
import { b64Decode, genName, toInt, unquote } from './util.ts';
import { splitUri, stripBrackets } from './uri.ts';

export function parse(data: string): ParseResult {
  const p = splitUri(data);
  if (!p) return null;

  const netlocFull = p.path ? p.netloc + p.path : p.netloc;
  const node: ProxyNode = {
    tag: unquote(p.fragment) || `${genName()}_socks`,
    type: 'socks',
    version: '5',
    udp_over_tcp: {},
  };

  let netloc: string;
  try {
    netloc = b64Decode(netlocFull);
  } catch {
    netloc = netlocFull;
  }

  const setHost = (raw: string) => {
    const hp = raw.split(/:(?=[^:]*$)/);
    if (hp.length < 2) return false;
    node.server = stripBrackets(hp[0]);
    node.server_port = toInt(hp[1]);
    return true;
  };

  if (netloc.includes('@')) {
    const parts = netloc.split('@');
    if (!setHost(parts[1])) return null;
    node.username = parts[0].split(':')[0];
    node.password = parts[0].split(':')[1];
  } else if (netlocFull.includes('@')) {
    const parts = netlocFull.split('@');
    if (!setHost(parts[1])) return null;
    node.username = netloc.split(':')[0];
    node.password = netloc.split(':')[1];
  } else {
    if (!setHost(netloc)) return null;
  }
  return node;
}
