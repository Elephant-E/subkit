import type { ParseResult, ProxyNode } from './types.ts';
import { genName, parseQuery, asString, unquote } from './util.ts';
import { splitUri, splitList, firstInt, stripBrackets } from './uri.ts';
import { firstPort } from './util.ts';

export function parse(data: string): ParseResult {
  const p = splitUri(data);
  if (!p) return null;

  const q = parseQuery(p.query);
  if (!p.netloc.includes('@') && !asString(q.auth)) return null;
  const netloc = p.path ? p.netloc + p.path : p.netloc;
  const portsMatch = netloc.match(/,(\d+-\d+)/);

  const afterAt = netloc.split('@').slice(-1)[0];
  const tls: ProxyNode['tls'] = {
    enabled: true,
    server_name: asString(q.sni) || asString(q.peer),
    insecure: false,
  };
  const node: ProxyNode = {
    tag: unquote(p.fragment) || `${genName()}_hysteria2`,
    type: 'hysteria2',
    server: stripBrackets(afterAt.split(/:(?=[^:]*$)/)[0]),
    server_port: firstPort(afterAt.split(/:(?=[^:]*$)/).slice(-1)[0].split(',')[0]) ?? 0,
    password: asString(q.auth) || netloc.split('@')[0].split(/:(?=[^:]*$)/).slice(-1)[0],
    up_mbps: firstInt(asString(q.upmbps, '10') || '10'),
    down_mbps: firstInt(asString(q.downmbps, '100') || '100'),
    tls,
  };

  if (portsMatch) node.server_ports = [portsMatch[1].replace('-', ':')];
  if (!node.server_port) node.server_port = firstPort(portsMatch ? portsMatch[1] : '') ?? 0;
  if (['1', 'true'].includes(asString(q.insecure)) || asString(q.allowInsecure) === '1') tls!.insecure = true;
  if (!tls!.server_name) {
    delete tls!.server_name;
    tls!.insecure = true;
  } else if (tls!.server_name === 'None') {
    delete tls!.server_name;
  }
  tls!.alpn = splitList(asString(q.alpn), 'h3');

  const obfs = asString(q.obfs);
  if (obfs !== '' && obfs !== 'none') {
    node.obfs = { type: obfs, password: asString(q['obfs-password']) };
  }
  return node;
}
