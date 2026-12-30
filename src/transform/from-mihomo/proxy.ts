import type { ProxyNode } from '../../parsers/types.ts';

type AnyObj = Record<string, unknown>;

import { toTls } from './tls.ts';
import { parsePorts } from '../../shared/ports.ts';
import { toTransport } from './transport.ts';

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
      if (p.ports !== undefined && p.ports !== null && String(p.ports).trim() !== '') {
        const parsed = parsePorts(p.ports);
        if (!parsed.ok) {
          console.warn('[subkit] mihomo hysteria2 ports 非法，跳过节点:', parsed.error);
          return null;
        }
        base.server_ports = parsed.ranges;
      }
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
