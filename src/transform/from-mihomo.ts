import type { ProxyNode } from '../parsers/types.ts';

type AnyObj = Record<string, unknown>;

function toTls(p: AnyObj, assumeTls = false): ProxyNode['tls'] | undefined {
  const hasTlsFields =
    p.tls !== undefined ||
    p.servername !== undefined ||
    p.sni !== undefined ||
    p['server-name'] !== undefined ||
    p.alpn !== undefined ||
    p['skip-cert-verify'] !== undefined ||
    p['client-fingerprint'] !== undefined ||
    p['reality-opts'] !== undefined;
  if (!hasTlsFields && !assumeTls) return undefined;
  const tls: NonNullable<ProxyNode['tls']> = { enabled: assumeTls ? p.tls !== false : Boolean(p.tls) || p['reality-opts'] !== undefined };
  const sni = (p.servername ?? p.sni ?? p['server-name']) as string | undefined;
  if (sni) tls.server_name = sni;
  if (p['skip-cert-verify']) tls.insecure = true;
  if (Array.isArray(p.alpn)) tls.alpn = p.alpn as string[];
  const fp = p['client-fingerprint'] as string | undefined;
  if (fp) tls.utls = { enabled: true, fingerprint: fp };
  const reality = p['reality-opts'] as AnyObj | undefined;
  if (reality) {
    tls.reality = {
      enabled: true,
      public_key: String(reality['public-key'] ?? ''),
      ...(reality['short-id'] ? { short_id: String(reality['short-id']) } : {}),
    };
  }
  return tls;
}

function toTransport(p: AnyObj): ProxyNode['transport'] | undefined {
  const net = p.network as string | undefined;
  if (net === 'ws') {
    const opts = (p['ws-opts'] ?? {}) as AnyObj;
    const headers = (opts.headers ?? {}) as Record<string, string>;
    return { type: 'ws', path: opts.path ? String(opts.path) : '/', headers };
  }
  if (net === 'grpc') {
    const opts = (p['grpc-opts'] ?? {}) as AnyObj;
    return { type: 'grpc', service_name: String(opts['grpc-service-name'] ?? '') };
  }
  if (net === 'h2') {
    const opts = (p['h2-opts'] ?? {}) as AnyObj;
    const host = Array.isArray(opts.host) ? String(opts.host[0] ?? '') : (opts.host as string | undefined);
    const path = Array.isArray(opts.path) ? String(opts.path[0] ?? '') : (opts.path as string | undefined);
    return { type: 'http', host, path };
  }
  if (net === 'http') {
    const opts = (p['http-opts'] ?? {}) as AnyObj;
    const headers = (opts.headers ?? {}) as Record<string, string | string[]>;
    const hostHeader = headers.Host ?? headers.host;
    const host = Array.isArray(hostHeader) ? String(hostHeader[0]) : (hostHeader as string | undefined);
    const path = Array.isArray(opts.path) ? String(opts.path[0] ?? '') : (opts.path as string | undefined);
    return { type: 'http', host, path };
  }
  if (net === 'httpupgrade') {
    const opts = (p['http-upgrade-opts'] ?? {}) as AnyObj;
    const headers = (opts.headers ?? {}) as Record<string, string>;
    return { type: 'httpupgrade', path: opts.path ? String(opts.path) : '/', headers };
  }
  if (net === 'quic') return { type: 'quic' };
  return undefined;
}

export function fromMihomoProxy(p: AnyObj): ProxyNode | null {
  const type = String(p.type ?? '');
  const base: ProxyNode = {
    tag: String(p.name ?? ''),
    type,
    server: String(p.server ?? ''),
    server_port: Number(p.port ?? 0),
  };
  if (type !== 'wireguard' && (!base.server || !base.server_port)) return null;

  switch (type) {
    case 'ss': {
      base.type = 'shadowsocks';
      base.method = p.cipher;
      base.password = p.password;
      if (p.plugin === 'obfs') {
        base.plugin = 'obfs-local';
        const o = (p['plugin-opts'] ?? {}) as AnyObj;
        base.plugin_opts = `obfs=${o.mode ?? ''};${o.host ? `obfs-host=${o.host};` : ''}`;
      } else if (p.plugin === 'v2ray-plugin') {
        base.plugin = 'v2ray-plugin';
        const o = (p['plugin-opts'] ?? {}) as AnyObj;
        const parts: string[] = [];
        if (o.mode) parts.push(`mode=${o.mode}`);
        if (o.tls) parts.push('tls');
        if (o.host) parts.push(`host=${o.host}`);
        if (o.path) parts.push(`path=${o.path}`);
        base.plugin_opts = parts.join(';');
      }
      return base;
    }
    case 'vmess': {
      base.uuid = p.uuid;
      base.alter_id = Number(p.alterId ?? 0);
      base.security = String(p.cipher ?? 'auto');
      base.packet_encoding = 'xudp';
      const tls = toTls(p);
      if (tls) base.tls = tls;
      const tr = toTransport(p);
      if (tr) base.transport = tr;
      return base;
    }
    case 'vless': {
      base.uuid = p.uuid;
      if (p.flow) base.flow = p.flow;
      const tls = toTls(p);
      if (tls) base.tls = tls;
      const tr = toTransport(p);
      if (tr) base.transport = tr;
      return base;
    }
    case 'trojan': {
      base.password = p.password;
      const tls = toTls(p, true) ?? { enabled: true };
      base.tls = tls;
      const tr = toTransport(p);
      if (tr) base.transport = tr;
      return base;
    }
    case 'hysteria': {
      base.type = 'hysteria';
      base.password = p['auth-str'] ?? p['auth_str'] ?? p.password;
      const obfsH = String(p.obfs ?? '');
      if (obfsH) base.obfs = obfsH === 'xplus' ? { type: 'xplus' } : { type: obfsH };
      if (p.up) base.up_mbps = Number(String(p.up).replace(/[^\d.]/g, '')) || undefined;
      if (p.down) base.down_mbps = Number(String(p.down).replace(/[^\d.]/g, '')) || undefined;
      const tls = toTls(p, true);
      if (tls) base.tls = tls;
      return base;
    }
    case 'hysteria2': {
      base.password = p.password;
      const tls = toTls(p, true) ?? { enabled: true };
      base.tls = tls;
      if (p.obfs) base.obfs = { type: p.obfs, password: p['obfs-password'] };
      if (p.up) base.up_mbps = Number(String(p.up).replace(/[^\d.]/g, '')) || undefined;
      if (p.down) base.down_mbps = Number(String(p.down).replace(/[^\d.]/g, '')) || undefined;
      return base;
    }
    case 'tuic': {
      base.uuid = p.uuid;
      base.password = p.password;
      const tls = toTls(p, true) ?? { enabled: true };
      base.tls = tls;
      if (p['congestion-controller']) base.congestion_control = p['congestion-controller'];
      if (p['udp-relay-mode']) base.udp_relay_mode = p['udp-relay-mode'];
      return base;
    }
    case 'anytls': {
      base.password = p.password;
      base.tls = toTls(p, true) ?? { enabled: true };
      return base;
    }
    case 'socks5':
    case 'socks': {
      base.type = 'socks';
      base.version = '5';
      if (p.username) base.username = p.username;
      if (p.password) base.password = p.password;
      return base;
    }
    case 'http':
    case 'https': {
      base.type = 'http';
      if (p.username) base.username = p.username;
      if (p.password) base.password = p.password;
      const tls = toTls(p);
      if (tls) base.tls = tls;
      return base;
    }
    case 'wireguard': {
      base.private_key = p['private-key'];
      const rawPeers = (p.peers ?? []) as AnyObj[];
      if (rawPeers.length === 0 && (p.server || base.server)) {
        rawPeers.push({ server: p.server, port: p.port, 'public-key': p['public-key'] });
      }
      base.peers = rawPeers.map((peer) => {
        const server = String(peer.server ?? p.server ?? '');
        const port = Number(peer.port ?? p.port ?? 51820);
        const out: AnyObj = { address: server, port, public_key: peer['public-key'] };
        if (peer['pre-shared-key']) out['pre_shared_key'] = peer['pre-shared-key'];
        if (peer.reserved) out.reserved = peer.reserved;
        if (peer['allowed-ips']) out.allowed_ips = peer['allowed-ips'];
        return out;
      });
      const ip = p.ip ?? p['self-ip'];
      if (ip) {
        const list = Array.isArray(ip) ? (ip as string[]) : [String(ip)];
        base.address = list.map((x) => (x.includes('/') ? x : `${x}/32`));
      }
      if (p.mtu) base.mtu = p.mtu;
      return base;
    }
    default:
      return null;
  }
}

export function fromMihomoConfig(cfg: AnyObj): ProxyNode[] {
  const proxies = (cfg.proxies ?? []) as AnyObj[];
  const out: ProxyNode[] = [];
  for (const p of proxies) {
    const node = fromMihomoProxy(p);
    if (node) out.push(node);
  }
  return out;
}
