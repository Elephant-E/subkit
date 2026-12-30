import type { ParseResult, ProxyNode } from './types.ts';
import { genName, parseQuery, asString, unquote } from './util.ts';
import { splitUri, splitList, firstInt, stripBrackets } from './uri.ts';
import { firstPort } from './util.ts';
import { parsePorts } from '../shared/ports.ts';

export function parse(data: string): ParseResult {
  const p = splitUri(data);
  if (!p) return null;

  const q = parseQuery(p.query);
  if (!p.netloc.includes('@') && !asString(q.auth)) return null;
  const netloc = p.path ? p.netloc + p.path : p.netloc;

  const afterAt = netloc.split('@').slice(-1)[0];
  const hostPort = afterAt.split(/:(?=[^:]*$)/);
  const hostPart = hostPort.length > 1 ? hostPort[0] : afterAt;
  const portSpec = hostPort.length > 1 ? hostPort.slice(1).join(':') : '';
  const portTokens = portSpec.split(',');
  const [firstPortText, ...hopTexts] = portTokens;
  const tls: ProxyNode['tls'] = {
    enabled: true,
    server_name: asString(q.sni) || asString(q.peer),
    insecure: false,
  };
  const node: ProxyNode = {
    tag: unquote(p.fragment) || `${genName()}_hysteria2`,
    type: 'hysteria2',
    server: stripBrackets(hostPart),
    server_port: firstPort(firstPortText ?? '') ?? 0,
    password: asString(q.auth) || netloc.split('@')[0].split(/:(?=[^:]*$)/).slice(-1)[0],
    up_mbps: firstInt(asString(q.upmbps, '10') || '10'),
    down_mbps: firstInt(asString(q.downmbps, '100') || '100'),
    tls,
  };

  const mport = asString(q.mport).trim();
  const hopParts = [...hopTexts, ...(mport ? mport.split(',') : [])].map((x) => x.trim()).filter((x) => x !== '');
  if (hopParts.length > 0) {
    const parsed = parsePorts(hopParts.join(','));
    if (!parsed.ok) {
      console.warn('[hysteria2] 端口跳跃范围非法，跳过节点:', parsed.error);
      return null;
    }
    node.server_ports = parsed.ranges;
    if (!node.server_port) node.server_port = parsed.ranges[0].start;
  }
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
