import type { ParseResult, ProxyNode } from './types.ts';
import { b64Decode, genName, toInt, unquote } from './util.ts';
import { splitUri, stripBrackets } from './uri.ts';
import * as http from './http.ts';

export function parse(data: string): ParseResult {
  const p = splitUri(data);
  if (!p) return null;

  // 标准 URL 写法 https://user:pass@host:port#tag 直接按 http 解析后补 TLS
  if (p.netloc.includes('@') && !p.netloc.includes('/')) {
    const base = http.parse(data.replace(/^https:\/\//, 'http://'));
    if (base && !Array.isArray(base)) {
      const node = base as ProxyNode;
      node.tls = { enabled: true, insecure: true, ...(node.tls ?? {}) };
      if (!p.fragment) node.tag = `${node.server}:${node.server_port}`;
      return node;
    }
  }

  let remark: string[];
  try {
    remark = b64Decode(p.netloc + p.path).split('/#');
  } catch {
    remark = (p.netloc + p.path).split('/#');
  }

  const head = remark[0];
  const netlocParts = head.split('@');
  const hostPart = netlocParts[netlocParts.length - 1];
  const hp = hostPart.split(/:(?=[^:]*$)/);
  if (hp.length < 2) return null;

  const node: ProxyNode = {
    tag: remark.length > 1 ? unquote(remark[1]) : `${genName()}_http`,
    type: 'http',
    server: stripBrackets(hp[0]),
    server_port: toInt(hp[1]),
    tls: { enabled: true, insecure: true },
  };
  if ((head.match(/@/g) ?? []).length === 2) {
    node.username = netlocParts[0].split(':')[0];
    node.password = netlocParts[0].split(':')[1];
  }
  return node;
}
