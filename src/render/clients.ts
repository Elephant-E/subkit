import type { ProxyNode } from '../parsers/types.ts';

type AnyObj = Record<string, any>;

const n = (v: unknown) => (v === undefined || v === null ? '' : String(v));
const g = (o: AnyObj | undefined, key: string) => (o ? o[key] : undefined);

function transport(node: ProxyNode): AnyObj | undefined {
  return node.transport as AnyObj | undefined;
}

function tls(node: ProxyNode): AnyObj | undefined {
  return node.tls as AnyObj | undefined;
}

function surgeProxy(node: ProxyNode): string | null {
  const tag = n(node.tag);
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
      if (s?.enabled) parts.push('tls=true');
      if (s?.server_name) parts.push(`sni=${n(s.server_name)}`);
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
    default:
      return null;
  }
}

function quanxProxy(node: ProxyNode): string | null {
  const tag = n(node.tag);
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
        parts.push('tls-verification=true', `tls-host=${n(s.server_name)}`);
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
  const tag = n(node.tag);
  const server = n(node.server);
  const port = n(node.server_port);
  const t = transport(node);
  const s = tls(node);

  switch (node.type) {
    case 'shadowsocks':
      return `${tag} = Shadowsocks,${server},${port},${n(node.method)},"${n(node.password)}"`;
    case 'vmess': {
      const parts = [`${tag} = vmess,${server},${port},chacha20-poly1305,"${n(node.uuid)}"`];
      if (s?.enabled) {
        parts.push('over-tls=true', `tls-name=${n(s.server_name)}`);
      }
      if (t?.type === 'ws') {
        parts.push('transport=ws', `path=${n(t.path) || '/'}`);
        const h = g(t as AnyObj, 'headers')?.Host;
        if (h) parts.push(`host=${h}`);
      }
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
  const tag = n(node.tag);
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

function build(nodes: ProxyNode[], group: string, fn: (n: ProxyNode) => string | null, format: Format): string {
  const lines: string[] = [];
  const names: string[] = [];
  for (const node of nodes) {
    const line = fn(node);
    if (!line) continue;
    lines.push(line);
    names.push(n(node.tag));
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
