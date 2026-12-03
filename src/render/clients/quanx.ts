import type { ProxyNode } from '../../parsers/types.ts';
import { n, safeName, g, transport, tls } from './shared.ts';
import type { AnyObj } from './shared.ts';

export function quanxProxy(node: ProxyNode): string | null {
  const tag = safeName(node.tag);
  const host = `${n(node.server)}:${n(node.server_port)}`;
  const t = transport(node);
  const s = tls(node);

  switch (node.type) {
    case 'shadowsocks':
      if (String(node.method ?? '').startsWith('2022-')) return null;
      return `shadowsocks=${host}, method=${n(node.method)}, password=${n(node.password)}, tag=${tag}`;
    case 'vmess': {
      const method = String((node as AnyObj).security ?? '').toLowerCase() === 'aes-128-gcm' ? 'aes-128-gcm' : 'chacha20-poly1305';
      const parts = [`vmess=${host}`, `method=${method}`, `password=${n(node.uuid)}`, 'udp-relay=true'];
      if (t?.type === 'ws') {
        parts.push(s?.enabled ? 'obfs=wss' : 'obfs=ws', `obfs-uri=${n(t.path) || '/'}`);
        const h = n(g(t as AnyObj, 'headers')?.Host);
        if (h) parts.push(`obfs-host=${n(h)}`);
      } else if (s?.enabled) {
        parts.push('obfs=over-tls', `obfs-host=${n(s.server_name)}`);
      }
      if (s?.enabled) parts.push('tls-verification=true');
      parts.push('fast-open=false', `tag=${tag}`);
      return parts.join(', ');
    }
    case 'trojan': {
      const parts = [`trojan=${host}`, `password=${n(node.password)}`, 'over-tls=true', `tls-host=${n(s?.server_name)}`];
      parts.push(`tag=${tag}`);
      return parts.join(', ');
    }
    case 'socks': {
      const parts = [`socks5=${host}`];
      if (g(node, 'username')) parts.push(`username=${n(g(node, 'username'))}`);
      if (g(node, 'password')) parts.push(`password=${n(g(node, 'password'))}`);
      parts.push(`tag=${tag}`);
      return parts.join(', ');
    }
    case 'vless': {
      if (s?.reality?.enabled) return null;
      const parts = [`vless=${host}`, 'method=none', `password=${n(node.uuid)}`];
      if (t?.type === 'ws') {
        parts.push(`obfs=${s?.enabled ? 'wss' : 'ws'}`, `obfs-uri=${n(t.path) || '/'}`);
        const h = n(g(t as AnyObj, 'headers')?.Host);
        if (h) parts.push(`obfs-host=${n(h)}`);
      } else if (s?.enabled) {
        parts.push('obfs=over-tls', `obfs-host=${n(s.server_name)}`);
      }
      parts.push('fast-open=false', `tag=${tag}`);
      return parts.join(', ');
    }
    case 'http': {
      const parts = [`${s?.enabled ? 'https' : 'http'}=${host}`];
      if (g(node, 'username')) parts.push(`username=${n(g(node, 'username'))}`);
      if (g(node, 'password')) parts.push(`password=${n(g(node, 'password'))}`);
      if (s?.enabled && s.server_name) parts.push(`tls-host=${n(s.server_name)}`);
      parts.push(`tag=${tag}`);
      return parts.join(', ');
    }
    default:
      return null;
  }
}
