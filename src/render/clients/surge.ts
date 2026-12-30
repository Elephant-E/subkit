import type { ProxyNode } from '../../parsers/types.ts';
import { n, safeName, g, transport, tls } from './shared.ts';
import type { AnyObj } from './shared.ts';
import { formatPorts } from '../../shared/ports.ts';

export function surgeProxy(node: ProxyNode): string | null {
  const tag = safeName(node.tag);
  const server = n(node.server);
  const port = n(node.server_port);
  const t = transport(node);
  const s = tls(node);

  switch (node.type) {
    case 'shadowsocks': {
      if (String(node.method ?? '').startsWith('2022-')) return null;
      let line = `${tag} = ss, ${server}, ${port}, encrypt-method=${n(node.method)}, password=${n(node.password)}`;
      if (node.plugin === 'obfs-local') {
        const opts = String(node.plugin_opts ?? '');
        const mode = /obfs=([^;]+)/.exec(opts)?.[1];
        const host = n(/obfs-host=([^;]+)/.exec(opts)?.[1]);
        if (mode) line += `, obfs=${mode}`;
        if (host) line += `, obfs-host=${host}`;
      }
      return line;
    }
    case 'vmess': {
      const parts = [`${tag} = vmess, ${server}, ${port}, username=${n(node.uuid)}`];
      if (t?.type === 'ws') {
        parts.push('ws=true', `ws-path=${n(t.path) || '/'}`);
        const host = n(g(t as AnyObj, 'headers')?.Host);
        if (host) parts.push(`ws-headers=Host:${host}`);
      }
      if (s?.enabled) {
        parts.push('tls=true');
        if (s.server_name) parts.push(`sni=${n(s.server_name)}`);
        if (s.insecure) parts.push('skip-cert-verify=true');
      }
      return parts.join(', ');
    }
    case 'trojan': {
      const parts = [`${tag} = trojan, ${server}, ${port}, password=${n(node.password)}`];
      if (s?.server_name) parts.push(`sni=${n(s.server_name)}`);
      if (s?.insecure) parts.push('skip-cert-verify=true');
      if (t?.type === 'ws') {
        parts.push('ws=true', `ws-path=${n(t.path) || '/'}`);
        const host = n(g(t as AnyObj, 'headers')?.Host);
        if (host) parts.push(`ws-headers=Host:${host}`);
      }
      return parts.join(', ');
    }
    case 'hysteria2': {
      const parts = [`${tag} = hysteria2, ${server}, ${port}, password=${n(node.password)}`];
      if (node.server_ports?.length) parts.push(`port-hopping="${formatPorts(node.server_ports, ';')}"`);
      if (s?.server_name) parts.push(`sni=${n(s.server_name)}`);
      if (s?.insecure) parts.push('skip-cert-verify=true');
      if (node.down_mbps) parts.push(`download-bandwidth=${n(node.down_mbps)}`);
      const obfs = node.obfs as AnyObj | undefined;
      if (obfs?.password) parts.push(`salamander-password=${n(obfs.password)}`);
      return parts.join(', ');
    }
    case 'socks':
    case 'http': {
      const user = n(g(node, 'username'));
      const pass = n(g(node, 'password'));
      const kind = node.type === 'socks' ? 'socks5' : s?.enabled ? 'https' : 'http';
      const parts = [`${tag} = ${kind}, ${server}, ${port}`];
      if (user) parts.push(user);
      if (pass) parts.push(pass);
      if (node.type === 'http' && s?.enabled && s.server_name) parts.push(`sni=${n(s.server_name)}`);
      return parts.join(', ');
    }
    case 'vless': {
      const parts = [`${tag} = vless, ${server}, ${port}, username=${n(node.uuid)}`];
      if (s?.reality && s.reality.public_key) {
        parts.push(`reality-public-key=${n(s.reality.public_key)}`);
        if (s.reality.short_id) parts.push(`reality-short-id=${n(s.reality.short_id)}`);
      } else if (s?.enabled) {
        parts.push('tls=true');
      }
      if (s?.server_name) parts.push(`sni=${n(s.server_name)}`);
      if (node.flow) parts.push(`flow=${n(node.flow)}`);
      if (t?.type === 'ws') {
        parts.push('ws=true', `ws-path=${n(t.path) || '/'}`);
        const host = n(g(t as AnyObj, 'headers')?.Host);
        if (host) parts.push(`ws-headers=Host:${host}`);
      }
      if (t?.type === 'grpc') {
        parts.push('grpc=true', `grpc-service-name=${n(t.service_name)}`);
      }
      if (t?.type === 'httpupgrade') {
        parts.push('ws=true', 'ws-http-upgrade=true', `ws-path=${n(t.path) || '/'}`);
      }
      return parts.join(', ');
    }
    case 'tuic': {
      const parts = [`${tag} = tuic-v5, ${server}, ${port}, uuid=${n(node.uuid)}, password=${n(node.password)}`];
      const alpn = n(s?.alpn ?? (node as AnyObj).alpn);
      if (alpn) parts.push(`alpn=${[].concat(alpn as never).join(',')}`);
      if (s?.server_name) parts.push(`sni=${n(s.server_name)}`);
      if (s?.insecure) parts.push('skip-cert-verify=true');
      return parts.join(', ');
    }
    case 'anytls': {
      const parts = [`${tag} = anytls, ${server}, ${port}, password=${n(node.password)}`];
      if (s?.server_name) parts.push(`sni=${n(s.server_name)}`);
      return parts.join(', ');
    }
    case 'wireguard':
      return `${tag} = wireguard, section-name=${tag}`;
    default:
      return null;
  }
}
