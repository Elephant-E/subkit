import type { ProxyNode } from '../parsers/types.ts';
import { formatPortsHyphen, parsePorts } from '../shared/ports.ts';

const anyObj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

function b64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function q(pairs: [string, unknown][]): string {
  const out = pairs
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(Array.isArray(v) ? v.join(',') : String(v))}`);
  return out.length ? `?${out.join('&')}` : '';
}

function hostOf(node: ProxyNode): string {
  const server = String(node.server ?? '');
  return server.includes(':') && !server.startsWith('[') ? `[${server}]` : server;
}

function tlsParams(node: ProxyNode): [string, unknown][] {
  const tls = anyObj(node.tls);
  const reality = anyObj(tls.reality);
  const pairs: [string, unknown][] = [];
  if (tls.enabled) pairs.push(['security', reality.enabled ? 'reality' : 'tls']);
  if (tls.server_name) pairs.push(['sni', tls.server_name]);
  if (tls.alpn) pairs.push(['alpn', tls.alpn]);
  if (tls.insecure) pairs.push(['allowInsecure', '1']);
  if (reality.enabled) {
    if (reality.public_key) pairs.push(['pbk', reality.public_key]);
    if (reality.short_id) pairs.push(['sid', reality.short_id]);
    const utls = anyObj(tls.utls);
    if (utls.fingerprint) pairs.push(['fp', utls.fingerprint]);
  }
  return pairs;
}

function transportParams(node: ProxyNode): [string, unknown][] {
  const t = anyObj(node.transport);
  const pairs: [string, unknown][] = [];
  const type = String(t.type ?? '');
  if (type === 'ws' || type === 'httpupgrade') {
    pairs.push(['type', type === 'ws' ? 'ws' : 'httpupgrade']);
    if (t.path) pairs.push(['path', t.path]);
    const headers = anyObj(t.headers);
    if (headers.Host) pairs.push(['host', headers.Host]);
  } else if (type === 'grpc') {
    pairs.push(['type', 'grpc']);
    if (t.service_name) pairs.push(['serviceName', t.service_name]);
  } else if (type === 'http') {
    pairs.push(['type', 'http']);
    if (t.path) pairs.push(['path', t.path]);
    const headers = anyObj(t.headers);
    if (headers.Host) pairs.push(['host', headers.Host]);
  }
  return pairs;
}

export function toUri(node: ProxyNode): string | null {
  const tag = encodeURIComponent(String(node.tag ?? ''));
  const host = hostOf(node);
  const port = Number(node.server_port ?? 0);
  if (!host || !port) return null;

  switch (node.type) {
    case 'shadowsocks': {
      const method = String(node.method ?? '');
      if (!method) return null;
      const cred = b64(`${method}:${String(node.password ?? '')}`);
      let link = `ss://${cred}@${host}:${port}`;
      if (node.plugin === 'obfs-local') {
        const opts = String(node.plugin_opts ?? '');
        link += `/?plugin=${encodeURIComponent(`obfs-local;${opts}`)}`;
      } else if (node.plugin === 'v2ray-plugin') {
        link += `/?plugin=${encodeURIComponent(`v2ray-plugin;${String(node.plugin_opts ?? '')}`)}`;
      }
      return `${link}#${tag}`;
    }
    case 'vmess': {
      const t = anyObj(node.transport);
      const tls = anyObj(node.tls);
      const payload = {
        v: '2',
        ps: String(node.tag ?? ''),
        add: String(node.server ?? ''),
        port: String(port),
        id: String(node.uuid ?? ''),
        aid: String(node.alter_id ?? 0),
        scy: String(node.security ?? 'auto'),
        net: String(t.type ?? 'tcp'),
        type: 'none',
        host: String(anyObj(t.headers).Host ?? ''),
        path: String(t.path ?? t.service_name ?? ''),
        tls: tls.enabled ? 'tls' : '',
        sni: String(tls.server_name ?? ''),
      };
      return `vmess://${b64(JSON.stringify(payload))}`;
    }
    case 'vless': {
      const params = [...tlsParams(node), ...transportParams(node)];
      if (node.flow) params.push(['flow', node.flow]);
      return `vless://${String(node.uuid ?? '')}@${host}:${port}${q([['encryption', 'none'], ...params])}#${tag}`;
    }
    case 'trojan': {
      const params = [...tlsParams(node), ...transportParams(node)];
      return `trojan://${encodeURIComponent(String(node.password ?? ''))}@${host}:${port}${q(params)}#${tag}`;
    }
    case 'hysteria2': {
      const params = [...tlsParams(node)];
      const obfs = anyObj(node.obfs);
      if (obfs.type) params.push(['obfs', obfs.type]);
      if (obfs.password) params.push(['obfs-password', obfs.password]);
      if (node.up_mbps) params.push(['up', node.up_mbps]);
      if (node.down_mbps) params.push(['down', node.down_mbps]);
      if (node.server_ports !== undefined) {
        const parsed = parsePorts(node.server_ports);
        if (parsed.ok && parsed.ranges.length > 0) params.push(['mport', formatPortsHyphen(parsed.ranges)]);
      }
      return `hysteria2://${encodeURIComponent(String(node.password ?? ''))}@${host}:${port}${q(params)}#${tag}`;
    }
    case 'tuic': {
      const params = [...tlsParams(node)];
      if (node.congestion_control) params.push(['congestion_control', node.congestion_control]);
      if (node['udp_relay_mode']) params.push(['udp_relay_mode', node['udp_relay_mode']]);
      return `tuic://${String(node.uuid ?? '')}:${encodeURIComponent(String(node.password ?? ''))}@${host}:${port}${q(params)}#${tag}`;
    }
    case 'anytls': {
      const params = [...tlsParams(node)];
      return `anytls://${encodeURIComponent(String(node.password ?? ''))}@${host}:${port}${q(params)}#${tag}`;
    }
    case 'socks': {
      const cred = node.username ? `${String(node.username)}:${String(node.password ?? '')}` : '';
      const auth = cred ? `${b64(cred)}@` : '';
      return `socks://${auth}${host}:${port}#${tag}`;
    }
    case 'http': {
      const cred = node.username ? `${String(node.username)}:${String(node.password ?? '')}` : '';
      const auth = cred ? `${b64(cred)}@` : '';
      return `http://${auth}${host}:${port}#${tag}`;
    }
    default:
      return null;
  }
}

export function toUris(nodes: ProxyNode[]): string[] {
  // shadow-tls 的 host/password/version 在伴生节点上，序列化主机节点时要回填
  const byTag = new Map<string, ProxyNode>();
  for (const n of nodes) byTag.set(String(n.tag), n);
  const out: string[] = [];
  for (const node of nodes) {
    if (node.type === 'shadowtls') continue;
    let uri = toUri(node);
    if (!uri) continue;
    const companion = node.detour ? byTag.get(String(node.detour)) : undefined;
    if (node.type === 'shadowsocks' && companion?.type === 'shadowtls' && !uri.includes('shadow-tls')) {
      const payload = b64(JSON.stringify({
        host: companion.tls?.server_name ?? '',
        password: companion.password ?? '',
        version: Number(companion.version ?? 3),
      }));
      uri = uri.replace('#', `?shadow-tls=${payload}#`);
    }
    out.push(uri);
  }
  return out;
}
