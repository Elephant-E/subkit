import { DEFAULT_MIHOMO } from './defaults.ts';
import type { ProxyNode } from '../parsers/types.ts';
import type { Filter } from './singbox.ts';
import { applyFilters } from './singbox.ts';

type AnyObj = Record<string, unknown>;

function transportToMihomo(node: ProxyNode, out: AnyObj): void {
  const t = node.transport as AnyObj | undefined;
  if (!t) return;
  if (t.type === 'ws') {
    out.network = 'ws';
    const wsOpts: AnyObj = {};
    if (t.path) wsOpts.path = t.path;
    const headers = t.headers as Record<string, string> | undefined;
    if (headers && headers.Host) wsOpts.headers = { Host: headers.Host };
    if (t.max_early_data) {
      wsOpts['max-early-data'] = t.max_early_data;
      wsOpts['early-data-header-name'] = t.early_data_header_name ?? 'Sec-WebSocket-Protocol';
    }
    if (Object.keys(wsOpts).length > 0) out['ws-opts'] = wsOpts;
  } else if (t.type === 'grpc') {
    out.network = 'grpc';
    out['grpc-opts'] = { 'grpc-service-name': t.service_name ?? '' };
  } else if (t.type === 'http') {
    out.network = 'h2';
    const h2: AnyObj = {};
    if (t.host) h2.host = [String(t.host)];
    if (t.path) h2.path = String(t.path);
    if (Object.keys(h2).length > 0) out['h2-opts'] = h2;
  } else if (t.type === 'httpupgrade') {
    out.network = 'ws';
    const up: AnyObj = { 'v2ray-http-upgrade': true };
    if (t.path) up.path = String(t.path);
    const headers = t.headers as Record<string, string> | undefined;
    if (headers && headers.Host) up.headers = { Host: headers.Host };
    out['ws-opts'] = up;
  } else if (t.type === 'quic') {
    out.network = 'quic';
    const q: AnyObj = {};
    if (t.security) q.security = t.security;
    if (t.key) q.key = t.key;
    if (Object.keys(q).length > 0) out['quic-opts'] = q;
  }
}

function tlsToMihomo(node: ProxyNode, out: AnyObj): void {
  const tls = node.tls;
  if (!tls || !tls.enabled) return;
  out.tls = true;
  if (tls.server_name) out.servername = tls.server_name;
  if (tls.insecure) out['skip-cert-verify'] = true;
  if (tls.alpn) out.alpn = tls.alpn;
  const fp = tls.utls?.fingerprint;
  if (fp) out['client-fingerprint'] = fp;
  if (tls.reality?.enabled) {
    out['reality-opts'] = {
      'public-key': String(tls.reality.public_key ?? '').replace(/=+$/, ''),
      ...(tls.reality.short_id ? { 'short-id': tls.reality.short_id } : {}),
    };
  }
}

function ssPluginOpts(raw: string): AnyObj {
  const out: AnyObj = {};
  for (const seg of raw.split(';')) {
    const item = seg.trim();
    if (!item) continue;
    const i = item.indexOf('=');
    if (i < 0) {
      out[item] = true;
      continue;
    }
    out[item.slice(0, i)] = item.slice(i + 1);
  }
  return out;
}

export function toMihomoProxy(node: ProxyNode): AnyObj | null {
  const base: AnyObj = {
    name: String(node.tag),
    type: node.type === 'shadowsocks' ? 'ss' : node.type,
    server: String(node.server ?? ''),
    port: Number(node.server_port ?? 0),
  };
  if (node.type !== 'wireguard' && (!base.server || !base.port)) return null;

  switch (node.type) {
    case 'vmess': {
      base.uuid = node.uuid;
      base.alterId = Number(node.alter_id ?? 0);
      base.cipher = String(node.security ?? 'auto');
      tlsToMihomo(node, base);
      transportToMihomo(node, base);
      return base;
    }
    case 'vless': {
      base.uuid = node.uuid;
      if (node.flow) base.flow = node.flow;
      tlsToMihomo(node, base);
      transportToMihomo(node, base);
      return base;
    }
    case 'trojan': {
      base.password = node.password;
      tlsToMihomo(node, base);
      transportToMihomo(node, base);
      return base;
    }
    case 'shadowsocks': {
      base.cipher = node.method;
      base.password = node.password;
      if (node.plugin === 'obfs-local') {
        const raw = ssPluginOpts(String(node.plugin_opts ?? ''));
        base.plugin = 'obfs';
        base['plugin-opts'] = {
          ...(raw.obfs ? { mode: raw.obfs } : {}),
          ...(raw['obfs-host'] ? { host: raw['obfs-host'] } : {}),
        };
      } else if (node.plugin === 'shadow-tls') {
        const raw = ssPluginOpts(String(node.plugin_opts ?? ''));
        const opts: AnyObj = {};
        if (raw.host) opts.host = raw.host;
        if (raw.password) opts.password = raw.password;
        if (raw.version) opts.version = Number(raw.version) || 3;
        base.plugin = 'shadow-tls';
        base['plugin-opts'] = opts;
      } else if (node.plugin === 'v2ray-plugin') {
        base.plugin = 'v2ray-plugin';
        const raw = ssPluginOpts(String(node.plugin_opts ?? ''));
        const opts: AnyObj = { ...raw };
        if ('tls' in opts) opts.tls = opts.tls === true || opts.tls === 'true';
        if ('mux' in opts) opts.mux = Number(opts.mux) > 0;
        delete opts[''];
        base['plugin-opts'] = opts;
      }
      return base;
    }
    case 'hysteria': {
      base.type = 'hysteria';
      if (node.auth_str) base['auth-str'] = node.auth_str;
      tlsToMihomo(node, base);
      if (node.up_mbps) base.up = String(node.up_mbps);
      if (node.down_mbps) base.down = String(node.down_mbps);
      if (node.obfs) base.obfs = node.obfs;
      return base;
    }
    case 'hysteria2': {
      base.password = node.password;
      tlsToMihomo(node, base);
      const tls = node.tls;
      if (tls?.server_name) base.sni = tls.server_name;
      if (node.obfs) {
        const obfs = node.obfs as AnyObj;
        base.obfs = obfs.type;
        base['obfs-password'] = obfs.password;
      }
      const ports = (node as AnyObj).server_ports;
      if (Array.isArray(ports) && ports.length > 0) base.ports = String(ports[0]);
      if (node.up_mbps) base.up = String(node.up_mbps);
      if (node.down_mbps) base.down = String(node.down_mbps);
      return base;
    }
    case 'tuic': {
      base.uuid = node.uuid;
      base.password = node.password;
      tlsToMihomo(node, base);
      if (node.tls?.server_name) base.sni = node.tls.server_name;
      if (node.congestion_control) base['congestion-controller'] = node.congestion_control;
      if (node.udp_relay_mode) base['udp-relay-mode'] = node.udp_relay_mode;
      return base;
    }
    case 'anytls': {
      base.password = node.password;
      tlsToMihomo(node, base);
      const tls = node.tls;
      if (tls?.server_name) base.sni = tls.server_name;
      return base;
    }
    case 'socks': {
      base.type = 'socks5';
      if (node.username) base.username = node.username;
      if (node.password) base.password = node.password;
      tlsToMihomo(node, base);
      return base;
    }
    case 'https': {
      base.type = 'http';
      if (node.username) base.username = node.username;
      if (node.password) base.password = node.password;
      base.tls = true;
      if (node.tls?.server_name) base.servername = node.tls.server_name;
      if (node.tls?.insecure) base['skip-cert-verify'] = true;
      return base;
    }
    case 'http': {
      if (node.username) base.username = node.username;
      if (node.password) base.password = node.password;
      tlsToMihomo(node, base);
      return base;
    }
    case 'wireguard': {
      base.type = 'wireguard';
      const peers = (node.peers ?? []) as AnyObj[];
      const peer = peers[0] ?? {};
      base.server = String(peer.address ?? '');
      base.port = Number(peer.port ?? 51820);
      base['private-key'] = node.private_key;
      if (peer.public_key) base['public-key'] = peer.public_key;
      if (peer['pre_shared_key']) base['pre-shared-key'] = peer['pre_shared_key'];
      if (peer.reserved) base.reserved = peer.reserved;
      const addrs = Array.isArray(node.address) ? (node.address as string[]) : [];
      const v4 = addrs.find((a) => !a.includes(':'));
      const v6 = addrs.find((a) => a.includes(':'));
      if (v4) base.ip = v4;
      if (v6) base.ipv6 = v6;
      if (node.mtu) base.mtu = node.mtu;
      return base;
    }
    default:
      return null;
  }
}

export type MihomoTemplate = {
  proxies?: AnyObj[];
  'proxy-groups'?: AnyObj[];
  rules?: string[];
  [key: string]: unknown;
};

export const DEFAULT_MIHOMO_TEMPLATE: MihomoTemplate = DEFAULT_MIHOMO as MihomoTemplate;

function foldShadowTls(nodes: ProxyNode[]): ProxyNode[] {
  const byTag = new Map<string, ProxyNode>();
  for (const n of nodes) byTag.set(String(n.tag), n);
  const out: ProxyNode[] = [];
  for (const node of nodes) {
    if (node.type === 'shadowtls') continue;
    const detour = typeof node.detour === 'string' ? node.detour : '';
    const st = detour ? byTag.get(detour) : undefined;
    if (st && st.type === 'shadowtls') {
      const opts: AnyObj = {
        host: st.tls?.server_name ?? '',
        password: st.password ?? '',
        version: Number(st.version ?? 1),
      };
      out.push({
        ...node,
        server: st.server,
        server_port: st.server_port,
        plugin: 'shadow-tls',
        plugin_opts: Object.entries(opts)
          .filter(([, v]) => v !== '' && v !== 0)
          .map(([k, v]) => `${k}=${v}`)
          .join(';'),
        detour: undefined,
      } as ProxyNode);
      continue;
    }
    out.push(node);
  }
  return out;
}

export function buildMihomo(template: MihomoTemplate, groups: Record<string, ProxyNode[]>, version?: string): MihomoTemplate {
  void version;
  const config = structuredClone(template) as MihomoTemplate;
  const groupTpl0 = (config['proxy-groups'] ?? []) as AnyObj[];
  const nodes = foldShadowTls(Object.values(groups).flat());
  const proxies: AnyObj[] = [];
  const finalName = new Map<ProxyNode, string>();
  // foldShadowTls 会产生新对象，identity 查不到时按 tag 兜底
  const nameByTag = new Map<string, string>();
  const templateProxies = (config.proxies ?? []) as AnyObj[];
  const seen = new Set<string>([
    'DIRECT', 'REJECT', 'PASS', 'GLOBAL', 'REJECT-DROP', 'COMPATIBLE',
    ...groupTpl0.map((g) => String(g.name ?? '')),
  ]);
  for (const p of templateProxies) seen.add(String(p.name ?? ''));
  for (const node of nodes) {
    const proxy = toMihomoProxy(node);
    if (!proxy) continue;
    let name = String(proxy.name);
    let i = 2;
    while (seen.has(name)) {
      name = `${proxy.name} ${i}`;
      i += 1;
    }
    seen.add(name);
    proxy.name = name;
    finalName.set(node, name);
    if (!nameByTag.has(String(node.tag))) nameByTag.set(String(node.tag), name);
    if (typeof proxy.dialer === 'string') {
      const mapped = finalName.get(node) && nameByTag.get(String(proxy.dialer));
      if (mapped) proxy.dialer = mapped;
    }
    proxies.push(proxy);
  }

  const groupTpl = (config['proxy-groups'] ?? []) as AnyObj[];
  for (const group of groupTpl) {
    const list = group.proxies as unknown[] | undefined;
    if (!Array.isArray(list)) continue;
    const resolved: string[] = [];
    for (const entry of list) {
      if (typeof entry === 'string' && entry.startsWith('{') && entry.endsWith('}')) {
        const key = entry.slice(1, -1);
        const known = key === 'all' || key in groups;
        if (!known) {
          if (seen.has(key)) resolved.push(key);
          continue;
        }
        const bucketKeys = key === 'all' ? Object.keys(groups) : [key];
        for (const k of bucketKeys) {
          const filtered = applyFilters(groups[k] ?? [], group.filter as Filter[], k);
          for (const node of filtered) {
            const final = finalName.get(node) ?? nameByTag.get(String(node.tag));
            if (final) resolved.push(final);
          }
        }
      } else if (typeof entry === 'string') {
        resolved.push(entry);
      }
    }
    const finalList = Array.from(new Set(resolved));
    group.proxies = finalList.length > 0 ? finalList : ['DIRECT'];
    if (finalList.length === 0) group.proxies = ['DIRECT'];
    delete group.filter;
  }

  const tplProxies = (config.proxies ?? []) as AnyObj[];
  config.proxies = [...tplProxies, ...proxies];
  return config;
}
