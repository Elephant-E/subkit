import type { ProxyNode } from '../../parsers/types.ts';
import { n, safeName, g, transport, tls } from './shared.ts';
import type { AnyObj } from './shared.ts';

export function quantumultProxy(node: ProxyNode): string | null {
  const tag = safeName(node.tag);
  const server = n(node.server);
  const port = n(node.server_port);
  const t = transport(node);
  const s = tls(node);

  switch (node.type) {
    case 'shadowsocks':
      if (String(node.method ?? '').startsWith('2022-')) return null;
      return `${tag} = shadowsocks, ${server}, ${port}, ${n(node.method)}, "${n(node.password)}"`;
    case 'vmess': {
      const parts = [`${tag} = vmess, ${server}, ${port}, chacha20-ietf-poly1305, "${n(node.uuid)}"`];
      if (s?.enabled) parts.push(`over-tls=true, tls-host=${n(s.server_name)}`);
      if (t?.type === 'ws') {
        parts.push('obfs=ws', `obfs-path=${n(t.path) || '/'}`);
        const h = n(g(t as AnyObj, 'headers')?.Host);
        if (h) parts.push(`obfs-header=Host:${n(h)}`);
      }
      return parts.join(', ');
    }
    case 'trojan':
      return `${tag} = trojan, ${server}, ${port}, "${n(node.password)}", over-tls=true, tls-host=${n(s?.server_name)}`;
    case 'socks':
      return `${tag} = socks5, ${server}, ${port}, "${n(g(node, 'username'))}", "${n(g(node, 'password'))}"`;
    default:
      return null;
  }
}
