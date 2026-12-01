import type { ProxyNode } from '../parsers/types.ts';

type AnyObj = Record<string, any>;

const n = (v: unknown) => (v === undefined || v === null ? '' : String(v));
const safeName = (v: unknown) => n(v).replace(/[,;#\r\n]+/g, ' ').replace(/\s+/g, ' ').trim() || 'node';
const quoteName = (v: unknown) => `"${n(v).replace(/["\\]/g, '\\$&')}"`;
const g = (o: AnyObj | undefined, key: string) => (o ? o[key] : undefined);

function transport(node: ProxyNode): AnyObj | undefined {
  return node.transport as AnyObj | undefined;
}

function tls(node: ProxyNode): AnyObj | undefined {
  return node.tls as AnyObj | undefined;
}

function surgeProxy(node: ProxyNode): string | null {
  const tag = safeName(node.tag);
  const server = n(node.server);
  const port = n(node.server_port);
  const t = transport(node);
  const s = tls(node);

  switch (node.type) {
    case 'shadowsocks': {
      let line = `${tag} = ss, ${server}, ${port}, encrypt-method=${n(node.method)}, password=${n(node.password)}`;
      if (node.plugin === 'obfs-local') {
        const opts = String(node.plugin_opts ?? '');
        const mode = /obfs=([^;]+)/.exec(opts)?.[1];
        const host = /obfs-host=([^;]+)/.exec(opts)?.[1];
        if (mode) line += `, obfs=${mode}`;
        if (host) line += `, obfs-host=${host}`;
      }
      return line;
    }
    case 'vmess': {
      const parts = [`${tag} = vmess, ${server}, ${port}, username=${n(node.uuid)}`];
      if (t?.type === 'ws') {
        parts.push('ws=true', `ws-path=${n(t.path) || '/'}`);
        const host = g(t as AnyObj, 'headers')?.Host;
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
        const host = g(t as AnyObj, 'headers')?.Host;
        if (host) parts.push(`ws-headers=Host:${host}`);
      }
      return parts.join(', ');
    }
    case 'hysteria2': {
      const parts = [`${tag} = hysteria2, ${server}, ${port}, password=${n(node.password)}`];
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
        const host = g(t as AnyObj, 'headers')?.Host;
        if (host) parts.push(`ws-headers=Host:${host}`);
      }
      return parts.join(', ');
    }
    case 'tuic': {
      const parts = [`${tag} = tuic, ${server}, ${port}, token=${n(node.password)}`];
      if (node.alpn) parts.push(`alpn=${[].concat(node.alpn as never).join(',')}`);
      if (s?.server_name) parts.push(`sni=${n(s.server_name)}`);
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

function quanxProxy(node: ProxyNode): string | null {
  const tag = safeName(node.tag);
  const host = `${n(node.server)}:${n(node.server_port)}`;
  const t = transport(node);
  const s = tls(node);

  switch (node.type) {
    case 'shadowsocks':
      return `shadowsocks=${host}, method=${n(node.method)}, password=${n(node.password)}, tag=${tag}`;
    case 'vmess': {
      const parts = [`vmess=${host}`, 'method=chacha20-poly1305', `password=${n(node.uuid)}`];
      if (t?.type === 'ws') {
        parts.push('obfs=ws', `obfs-uri=${n(t.path) || '/'}`);
        const h = g(t as AnyObj, 'headers')?.Host;
        if (h) parts.push(`obfs-host=${h}`);
      }
      if (s?.enabled) {
        parts.push('obfs=over-tls', `obfs-host=${n(s.server_name)}`, 'tls-verification=true');
      }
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
      const parts = [`vless=${host}`, 'method=none', `password=${n(node.uuid)}`];
      if (t?.type === 'ws') {
        parts.push(`obfs=${s?.enabled ? 'wss' : 'ws'}`, `obfs-uri=${n(t.path) || '/'}`);
        const h = g(t as AnyObj, 'headers')?.Host;
        if (h) parts.push(`obfs-host=${h}`);
      } else if (s?.enabled) {
        parts.push('obfs=over-tls', `obfs-host=${n(s.server_name)}`);
      }
      parts.push('fast-open=false', `tag=${tag}`);
      return parts.join(', ');
    }
    case 'hysteria2': {
      const parts = [`hysteria2=${host}`, `password=${n(node.password)}`, 'udp-relay=true'];
      const obfs = node.obfs as AnyObj | undefined;
      if (obfs?.password) parts.push(`salamander-password=${n(obfs.password)}`);
      parts.push(`tag=${tag}`);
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

function loonProxy(node: ProxyNode): string | null {
  const tag = safeName(node.tag);
  const server = n(node.server);
  const port = n(node.server_port);
  const t = transport(node);
  const s = tls(node);

  switch (node.type) {
    case 'shadowsocks':
      return `${tag} = Shadowsocks,${server},${port},${n(node.method)},"${n(node.password)}"`;
    case 'vmess': {
      const parts = [`${tag} = vmess,${server},${port},aes-128-gcm,"${n(node.uuid)}"`];
      if (t?.type === 'ws') {
        parts.push('transport=ws', `path=${n(t.path) || '/'}`);
        const h = g(t as AnyObj, 'headers')?.Host;
        if (h) parts.push(`host=${h}`);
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
        const h = g(t as AnyObj, 'headers')?.Host;
        if (h) parts.push(`host=${h}`);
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
      if (s?.server_name) parts.push(`tls-name=${n(s.server_name)}`);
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

type Format = 'surge' | 'quanx' | 'loon' | 'surfboard' | 'quantumult';

function surfboardProxy(node: ProxyNode): string | null {
  const base = surgeProxy(node);
  if (!base) return null;
  return base;
}

function quantumultProxy(node: ProxyNode): string | null {
  const tag = safeName(node.tag);
  const server = n(node.server);
  const port = n(node.server_port);
  const t = transport(node);
  const s = tls(node);

  switch (node.type) {
    case 'shadowsocks':
      return `${tag} = shadowsocks, ${server}, ${port}, ${n(node.method)}, "${n(node.password)}"`;
    case 'vmess': {
      const parts = [`${tag} = vmess, ${server}, ${port}, chacha20-ietf-poly1305, "${n(node.uuid)}"`];
      if (s?.enabled) parts.push(`over-tls=true, tls-host=${n(s.server_name)}`);
      if (t?.type === 'ws') {
        parts.push('obfs=ws', `obfs-path=${n(t.path) || '/'}`);
        const h = g(t as AnyObj, 'headers')?.Host;
        if (h) parts.push(`obfs-header=Host:${h}`);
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

function wgSection(node: ProxyNode): string {
  const tag = n(node.tag);
  const peers = (node.peers ?? []) as AnyObj[];
  const peer = peers[0] ?? {};
  const addrs = Array.isArray(node.address) ? (node.address as string[]) : [];
  const v4 = addrs.find((a) => !a.includes(':')) ?? addrs[0] ?? '';
  const v6 = addrs.find((a) => a.includes(':'));
  const lines = [`[WireGuard ${tag}]`, `private-key = ${n(node.private_key)}`, `self-ip = ${v4.split('/')[0]}`];
  if (v6) lines.push(`self-ip-v6 = ${v6.split('/')[0]}`);
  lines.push(`mtu = ${n(node.mtu) || 1280}`);
  const parts = [
    `public-key = ${n(peer.public_key)}`,
    'allowed-ips = "0.0.0.0/0, ::/0"',
    `endpoint = ${n(peer.address)}:${n(peer.port)}`,
  ];
  if (peer['pre_shared_key']) parts.push(`preshared-key = ${n(peer['pre_shared_key'])}`);
  lines.push(`peer = (${parts.join(', ')})`, '');
  return lines.join('\n');
}

function build(nodes: ProxyNode[], group: string, fn: (n: ProxyNode) => string | null, format: Format): string {
  const lines: string[] = [];
  const names: string[] = [];
  const sections: string[] = [];
  for (const node of nodes) {
    const line = fn(node);
    if (!line) continue;
    lines.push(line);
    names.push(safeName(node.tag));
    if (node.type === 'wireguard') sections.push(wgSection(node));
  }
  if (names.length === 0) return '';

  if (format === 'surfboard') {
    return [
      '[General]',
      'loglevel = notify',
      'bypass-system = true',
      'skip-proxy = 127.0.0.1, 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12, localhost, *.local',
      'dns-server = system, 223.5.5.5, 119.29.29.29',
      '[Proxy]',
      ...lines,
      '[Proxy Group]',
      `${group} = select, ${names.join(', ')}`,
      ...(sections.length ? ['', ...sections] : []),
      '[Rule]',
      'FINAL,' + group,
      '',
    ].join('\n');
  }

  if (format === 'quantumult') {
    return [
      '[server]',
      ...lines,
      '[policy]',
      `${group} = static, ${names.join(', ')}`,
      '[filter]',
      `FINAL,${group}`,
      '',
    ].join('\n');
  }

  if (format === 'quanx') {
    return [
      '[server_local]',
      ...lines,
      '[policy]',
      `static=${group}, ${names.join(', ')}`,
      '[filter_local]',
      `final, ${group}`,
      '',
    ].join('\n');
  }

  return [
    '[Proxy]',
    ...lines,
    '[Proxy Group]',
    `${group} = select, ${names.join(', ')}`,
    ...(sections.length ? ['', ...sections] : []),
    '[Rule]',
    `FINAL,${group}`,
    '',
  ].join('\n');
}

const RENDERERS: Record<Format, (n: ProxyNode) => string | null> = {
  surge: surgeProxy,
  surfboard: surfboardProxy,
  quanx: quanxProxy,
  loon: loonProxy,
  quantumult: quantumultProxy,
};

export function supportedCount(format: Format, nodes: ProxyNode[]): number {
  return nodes.filter((n) => RENDERERS[format](n) !== null).length;
}

export function toSurge(nodes: ProxyNode[], group = 'PROXY'): string {
  return build(nodes, group, surgeProxy, 'surge');
}

export function toQuanX(nodes: ProxyNode[], group = 'PROXY'): string {
  return build(nodes, group, quanxProxy, 'quanx');
}

export function toLoon(nodes: ProxyNode[], group = 'PROXY'): string {
  return build(nodes, group, loonProxy, 'loon');
}

export function toSurfboard(nodes: ProxyNode[], group = 'PROXY'): string {
  return build(nodes, group, surfboardProxy, 'surfboard');
}

export function toQuantumult(nodes: ProxyNode[], group = 'PROXY'): string {
  return build(nodes, group, quantumultProxy, 'quantumult');
}
