import type { ProxyNode } from '../parsers/types.ts';

type AnyObj = Record<string, unknown>;

function toTls(p: AnyObj): ProxyNode['tls'] | undefined {
  if (!p.tls) return undefined;
  const tls: NonNullable<ProxyNode['tls']> = { enabled: true };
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
  if (net === 'http') {
    const opts = (p['h2-opts'] ?? {}) as AnyObj;
    return { type: 'http', host: opts.host as string | undefined, path: opts.path as string | undefined };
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
  if (!base.server || !base.server_port) return null;

  switch (type) {
    case 'ss': {
      base.type = 'shadowsocks';
      base.method = p.cipher;
      base.password = p.password;
      if (p.plugin === 'obfs') {
        base.plugin = 'obfs-local';
        const o = (p['plugin-opts'] ?? {}) as AnyObj;
        base.plugin_opts = `obfs=${o.mode ?? ''};${o.host ? `obfs-host=${o.host};` : ''}`;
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
      const tls = toTls(p) ?? { enabled: true };
      base.tls = tls;
      const tr = toTransport(p);
      if (tr) base.transport = tr;
      return base;
    }
    case 'hysteria2': {
      base.password = p.password;
      const tls = toTls(p) ?? { enabled: true };
      base.tls = tls;
      if (p.obfs) base.obfs = { type: p.obfs, password: p['obfs-password'] };
      if (p.up) base.up_mbps = Number(p.up);
      if (p.down) base.down_mbps = Number(p.down);
      return base;
    }
    case 'tuic': {
      base.uuid = p.uuid;
      base.password = p.password;
      const tls = toTls(p) ?? { enabled: true };
      base.tls = tls;
      if (p['congestion-controller']) base.congestion_control = p['congestion-controller'];
      if (p['udp-relay-mode']) base.udp_relay_mode = p['udp-relay-mode'];
      return base;
    }
    case 'anytls': {
      base.password = p.password;
      base.tls = toTls(p) ?? { enabled: true };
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
      base.peers = p.peers;
      if (p.ip) base.address = p.ip;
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
