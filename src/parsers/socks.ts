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

  const setHost = (raw: string) => {
    const hp = raw.split(/:(?=[^:]*$)/);
    if (hp.length < 2) return false;
    node.server = stripBrackets(hp[0]);
    node.server_port = toInt(hp[1]);
    return true;
  };

  let userinfo = '';
  let hostPart = '';
  if (netlocFull.includes('@')) {
    const at = netlocFull.lastIndexOf('@');
    userinfo = netlocFull.slice(0, at);
    hostPart = netlocFull.slice(at + 1);
  } else {
    let decoded = netlocFull;
    try {
      decoded = b64Decode(netlocFull);
    } catch {
      decoded = netlocFull;
    }
    if (decoded.includes('@')) {
      const at = decoded.lastIndexOf('@');
      userinfo = decoded.slice(0, at);
      hostPart = decoded.slice(at + 1);
    } else {
      hostPart = decoded;
    }
  }

  if (!setHost(hostPart)) return null;

  if (userinfo) {
    let cred = userinfo;
    if (!cred.includes(':')) {
      try {
        cred = b64Decode(cred);
      } catch {
        cred = userinfo;
      }
    }
    const colon = cred.indexOf(':');
    node.username = colon >= 0 ? cred.slice(0, colon) : cred;
    node.password = colon >= 0 ? cred.slice(colon + 1) : '';
  }
  return node;
}
