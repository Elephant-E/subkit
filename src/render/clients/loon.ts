import type { ProxyNode } from '../../parsers/types.ts';
import { n, safeName, g, transport, tls } from './shared.ts';
import type { AnyObj } from './shared.ts';
import { formatPorts } from '../../shared/ports.ts';

export function loonProxy(node: ProxyNode): string | null {
  const tag = safeName(node.tag);
  const server = n(node.server);
  const port = n(node.server_port);
  const t = transport(node);
  const s = tls(node);

  switch (node.type) {
    case 'shadowsocks': {
      if (String(node.method ?? '').startsWith('2022-')) return null;
      const parts = [`${tag} = Shadowsocks,${server},${port},${n(node.method)},"${n(node.password)}"`];
      if (node.plugin === 'obfs-local') {
        const opts = String(node.plugin_opts ?? '');
        const mode = /obfs=([^;]+)/.exec(opts)?.[1];
        const host = n(/obfs-host=([^;]+)/.exec(opts)?.[1]);
        if (mode) parts.push(`obfs-name=${mode}`);
        if (host) parts.push(`obfs-host=${host}`);
      }
      return parts.join(',');
    }
    case 'vmess': {
      const parts = [`${tag} = vmess,${server},${port},aes-128-gcm,"${n(node.uuid)}"`];
      if (t?.type === 'ws') {
        parts.push('transport=ws', `path=${n(t.path) || '/'}`);
        const h = n(g(t as AnyObj, 'headers')?.Host);
        if (h) parts.push(`host=${n(h)}`);
      }
      if (t?.type !== 'ws' && t?.type !== 'grpc') parts.push('transport=tcp');
      parts.push('alterId=0');
      if (s?.enabled) {
        parts.push('over-tls=true', `sni=${n(s.server_name)}`);
        if (s.insecure) parts.push('skip-cert-verify=true');
      }
      return parts.join(',');
    }
    case 'vless': {
      const parts = [`${tag} = VLESS,${server},${port},"${n(node.uuid)}"`];
      if (t?.type === 'ws') {
        parts.push('transport=ws', `path=${n(t.path) || '/'}`);
        const h = n(g(t as AnyObj, 'headers')?.Host);
        if (h) parts.push(`host=${n(h)}`);
      } else {
        parts.push('transport=tcp');
      }
      if (s?.reality && s.reality.public_key) {
        parts.push(`public-key=${n(s.reality.public_key)}`);
        if (s.reality.short_id) parts.push(`short-id=${n(s.reality.short_id)}`);
        if (s.server_name) parts.push(`sni=${n(s.server_name)}`);
        parts.push('over-tls=true');
      } else if (s?.enabled) {
        parts.push('over-tls=true', `sni=${n(s.server_name)}`);
      }
      if (node.flow) parts.push(`flow=${n(node.flow)}`);
      return parts.join(',');
    }
    case 'hysteria2': {
      const parts = [`${tag} = Hysteria2,${server},${port},"${n(node.password)}"`];
      if (node.server_ports?.length) parts.push(`server-ports="${formatPorts(node.server_ports)}"`);
      if (s?.server_name) parts.push(`sni=${n(s.server_name)}`);
      if (s?.insecure) parts.push('skip-cert-verify=true');
      const obfs = node.obfs as AnyObj | undefined;
      if (obfs?.password) parts.push(`salamander-password=${n(obfs.password)}`);
      if (node.down_mbps) parts.push(`download-bandwidth=${n(node.down_mbps)}`);
      parts.push('udp=true');
      return parts.join(',');
    }
    case 'http': {
      const kind = s?.enabled ? 'https' : 'http';
      const parts = [`${tag} = ${kind},${server},${port}`];
      const user = n(g(node, 'username'));
      const pass = n(g(node, 'password'));
      if (user) parts.push(user, `"${pass}"`);
      if (s?.enabled && s.server_name) parts.push(`sni=${n(s.server_name)}`);
      return parts.join(',');
    }
    case 'trojan': {
      const parts = [`${tag} = trojan,${server},${port},"${n(node.password)}"`, 'over-tls=true'];
      if (s?.server_name) parts.push(`sni=${n(s.server_name)}`);
      if (t?.type === 'ws') {
        parts.push('transport=ws', `path=${n(t.path) || '/'}`);
        const h = n(g(t as AnyObj, 'headers')?.Host);
        if (h) parts.push(`host=${n(h)}`);
      }
      return parts.join(',');
    }
    case 'wireguard': {
      const peers = (node.peers ?? []) as AnyObj[];
      const peer = peers[0] ?? {};
      const addrs = Array.isArray(node.address) ? (node.address as string[]) : [];
      const v4 = addrs.find((a) => !a.includes(':')) ?? addrs[0] ?? '';
      if (!v4) return null;
      const parts = [
        `${tag} = wireguard,${n(peer.address)},${n(peer.port) || 51820}`,
        `self-ip=${v4.split('/')[0]}`,
        `private-key=${n(node.private_key)}`,
        `peer-public-key=${n(peer.public_key)}`,
        `mtu=${n(node.mtu) || 1280}`,
      ];
      return parts.join(',');
    }
    case 'socks': {
      const parts = [`${tag} = socks5,${server},${port}`];
      if (g(node, 'username')) parts.push(`"${n(g(node, 'username'))}"`, `"${n(g(node, 'password'))}"`);
      return parts.join(',');
    }
    default:
      return null;
  }
}
