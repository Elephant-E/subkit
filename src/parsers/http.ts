import type { ParseResult, ProxyNode } from './types.ts';
import { b64Decode, parseQuery, toInt, asString, unquote } from './util.ts';
import { splitUri, stripBrackets } from './uri.ts';

/** 订阅里 http/https 凭据有两种写法：base64(netloc) 与明文 user:pass@host。 */
function decodeBase64Netloc(raw: string): string | null {
  try {
    const decoded = b64Decode(raw);
    return decoded.includes('@') || decoded.includes(':') || decoded.includes('.') ? decoded : null;
  } catch {
    return null;
  }
}

export function parse(data: string): ParseResult {
  const p = splitUri(data);
  if (!p) return null;

  const rawNetloc = p.netloc.split('&')[0];
  const netloc = decodeBase64Netloc(rawNetloc) ?? rawNetloc;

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
