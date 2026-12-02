import type { ParseResult, ProxyNode } from './types.ts';
import { b64Decode, parseQuery, toInt, asString, unquote } from './util.ts';
import { splitUri, stripBrackets } from './uri.ts';

export function parse(data: string): ParseResult {
  const p = splitUri(data);
  if (!p) return null;

  // 兼容两种写法：base64(netloc) 与明文 user:pass@host:port
  let netloc = p.netloc.split('&')[0];
  try {
    const decoded = b64Decode(netloc);
    if (decoded.includes('@') || decoded.includes(':') || decoded.includes('.')) netloc = decoded;
  } catch {
    /* 明文写法，保持原样 */
  }

  const at = netloc.lastIndexOf('@');
  const cred = at >= 0 ? netloc.slice(0, at) : '';
  const hostPart = at >= 0 ? netloc.slice(at + 1) : netloc;
  const hp = hostPart.split(/:(?=[^:]*$)/);
  if (hp.length < 2) return null;

  const node: ProxyNode = {
    tag: unquote(p.fragment) || `${stripBrackets(hp[0])}:${toInt(hp[1])}`,
    type: 'http',
    server: stripBrackets(hp[0]),
    server_port: toInt(hp[1]),
  };

  const query = parseQuery(p.query);
  const sni = asString(query.sni);
  if (sni) node.tls = { enabled: false, server_name: sni };
  if (cred) {
    const sep = cred.indexOf(':');
    const dec = (v: string) => {
      try {
        return decodeURIComponent(v);
      } catch {
        return v;
      }
    };
    node.username = dec(sep >= 0 ? cred.slice(0, sep) : cred);
    if (sep >= 0) node.password = dec(cred.slice(sep + 1));
  }
  return node;
}
