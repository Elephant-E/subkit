import type { ProxyNode } from '../parsers/types.ts';
import { capability, isTypeSupported, parseVersion, type SingboxVersion } from './version.ts';

export type GroupMap = Record<string, ProxyNode[]>;

export type Filter = {
  action: 'include' | 'exclude';
  keywords?: string[];
  types?: string[];
  for?: string[];
};

export type BuildOptions = {
  version?: SingboxVersion | string;
};

type AnyObj = Record<string, unknown>;

function matches(node: ProxyNode, filter: Filter): boolean {
  const keywords = (filter.keywords ?? []).filter((k) => k !== '');
  const types = (filter.types ?? []).filter((t) => t !== '');
  if (keywords.length === 0 && types.length === 0) return true;
  const name = String(node.tag ?? '');
  const hit =
    (keywords.length > 0 && keywords.some((k) => name.includes(k))) ||
    (types.length > 0 && types.includes(String(node.type)));
  return filter.action === 'include' ? hit : !hit;
}

export function applyFilters(nodes: ProxyNode[], filters: Filter[] | undefined, group: string): ProxyNode[] {
  if (!Array.isArray(filters) || filters.length === 0) return nodes;
  let current = nodes;
  for (const f of filters) {
    if (f.for && f.for.length > 0 && !f.for.includes(group)) continue;
    current = current.filter((n) => matches(n, f));
  }
  return current;
}

function dedupeTags(nodes: ProxyNode[], reserved: Set<string>): ProxyNode[] {
  const seen = new Set<string>(reserved);
  const out: ProxyNode[] = [];
  for (const n of nodes) {
    let tag = String(n.tag ?? '');
    let i = 2;
    while (seen.has(tag)) {
      tag = `${n.tag} ${i}`;
      i += 1;
    }
    seen.add(tag);
    out.push(tag === n.tag ? n : { ...n, tag });
  }
  return out;
}

function toLegacyAddress(server: AnyObj): AnyObj | null {
  const tag = server.tag;
  const type = String(server.type ?? '');
  const out: AnyObj = { tag };
  if (type === 'local') return { ...out, address: 'local', detour: server.detour };
  if (type === 'fakeip') return { ...out, address: 'fakeip', inet4_range: server.inet4_range, inet6_range: server.inet6_range };
  const host = String(server.server ?? '');
  if (!host) return null;
  const prefix =
    type === 'udp' ? '' :
    type === 'tcp' ? 'tcp://' :
    type === 'tls' ? 'tls://' :
    type === 'https' ? 'https://' :
    type === 'quic' ? 'quic://' :
    type === 'h3' ? 'h3://' :
    server.address ? '' : 'udp://';
  let addr = `${prefix}${host}${server.path ? `/${String(server.path).replace(/^\//, '')}` : ''}`;
  if (server.address) addr = String(server.address);
  if (server.detour) out.detour = server.detour;
  return { ...out, address: addr };
}

function toTypedServer(server: AnyObj, fakeip: AnyObj | undefined): AnyObj | null {
  if (server.type) return server;
  const address = String(server.address ?? '');
  if (!address) return null;
  const out: AnyObj = { tag: server.tag };
  if (address === 'local') return { ...out, type: 'local' };
  if (address === 'fakeip') {
    const v4 = (server.inet4_range as string | undefined) ?? (fakeip?.inet4_range as string | undefined);
    const v6 = (server.inet6_range as string | undefined) ?? (fakeip?.inet6_range as string | undefined);
    return {
      ...out,
      type: 'fakeip',
      ...(v4 ? { inet4_range: v4 } : {}),
      ...(v6 ? { inet6_range: v6 } : {}),
    };
  }
  const m = /^([a-z0-9]+):\/\/(.*)$/i.exec(address);
  const kind = m ? m[1].toLowerCase() : 'udp';
  const rest = m ? m[2] : address;
  const [rawHost, ...pathParts] = rest.split('/');
  out.type = kind === 'tcp' || kind === 'tls' || kind === 'https' || kind === 'quic' || kind === 'h3' ? kind : 'udp';
  const portMatch = /^(.*):(\d+)$/.exec(rawHost);
  out.server = portMatch ? portMatch[1] : rawHost;
  if (portMatch) out.server_port = Number(portMatch[2]);
  if (pathParts.length > 0 && (kind === 'https' || kind === 'h3')) out.path = '/' + pathParts.join('/');
  if (server.detour) out.detour = server.detour;
  return out;
}

export function adaptDns(config: AnyObj, version: SingboxVersion): void {
  const cap = capability(version);
  const dns = config.dns as AnyObj | undefined;
  if (!dns) return;
  const servers = dns.servers as AnyObj[] | undefined;
  if (!Array.isArray(servers)) return;

  if (cap.dnsFormat === 'legacy') {
    const fakeip: AnyObj = {};
    const converted: AnyObj[] = [];
    const resolverTag = servers.find((s) => s.tag)?.tag;
    for (const s of servers) {
      if (!s.type && s.address) {
        if (s.address === 'fakeip') {
          if (s.inet4_range) fakeip.inet4_range = s.inet4_range;
          if (s.inet6_range) fakeip.inet6_range = s.inet6_range;
          converted.push({ tag: s.tag, address: 'fakeip' });
        } else {
          converted.push(s);
        }
        continue;
      }
      if (s.type === 'fakeip') {
        if (s.inet4_range) fakeip.inet4_range = s.inet4_range;
        if (s.inet6_range) fakeip.inet6_range = s.inet6_range;
        converted.push({ tag: s.tag, address: 'fakeip' });
        continue;
      }
      if (s.type === 'dhcp') {
        converted.push({ tag: s.tag, address: 'local' });
        continue;
      }
      const item = toLegacyAddress(s);
      if (!item) continue;
      if (resolverTag && s.tag !== resolverTag && item.address !== 'local') item.address_resolver = resolverTag;
      converted.push(item);
    }
    // typed dhcp 在 1.11 不存在：降级为 local，避免 dns.final 悬空
    const kept = converted.filter((x) => x && x.tag);
    const has = (tag: unknown) => kept.some((x) => x.tag === tag);
    if (dns.final && !has(dns.final)) {
      const local = kept.find((x) => x.address === 'local') ?? kept[0];
      if (local) dns.final = local.tag;
      else delete dns.final;
    }
    dns.servers = kept;
    if (Object.keys(fakeip).length > 0) dns.fakeip = { enabled: true, ...fakeip };
    return;
  }

  const rules = dns.rules as AnyObj[] | undefined;
  if (Array.isArray(rules)) {
    const migrated: AnyObj[] = [];
    for (const rule of rules) {
      const next = { ...rule };
      delete next.outbound;
      delete next.disable_cache;
      if (Object.keys(next).length > 0) migrated.push(next);
    }
    if (migrated.length > 0) dns.rules = migrated;
    else delete dns.rules;
  }

  const fakeipCfg = dns.fakeip as AnyObj | undefined;
  const typed: AnyObj[] = [];
  for (const s of servers) {
    const item = toTypedServer(s, fakeipCfg);
    if (item) typed.push(item);
  }
  dns.servers = typed.filter((x) => x && x.tag);
  const typedServers = dns.servers as AnyObj[];
  if (dns.final && !typedServers.some((x) => x.tag === dns.final)) {
    const first = typedServers[0];
    if (first) dns.final = first.tag;
    else delete dns.final;
  }
  if (fakeipCfg && dns.fakeip) delete dns.fakeip;
}

export function buildSingbox(template: AnyObj, groups: GroupMap, options: BuildOptions = {}): AnyObj {
  const version = parseVersion(typeof options.version === 'string' ? options.version : options.version);
  const cap = capability(version);
  const config = structuredClone(template) as AnyObj;
  adaptDns(config, version);

  const templateOutbounds = (config.outbounds ?? []) as AnyObj[];

  // detour 必须指向真实存在的节点，否则整份配置会被内核拒绝
  const groupTags = new Set<string>();
  for (const list of Object.values(groups)) for (const n of list) groupTags.add(String(n.tag));
  for (const list of Object.values(groups)) {
    for (const node of list) {
      if (!node.detour) continue;
      if (!groupTags.has(String(node.detour))) delete node.detour;
    }
  }
  const directItem = templateOutbounds.find((o) => o.type === 'direct');
  const reserved = new Set(templateOutbounds.map((o) => String(o.tag ?? '')));
  const resolvedGroups: GroupMap = {};
  const dropGroups: AnyObj[] = [];
  const used = new Set(reserved);
  for (const [key, list] of Object.entries(groups)) {
    const supportable = list.filter((node) => isTypeSupported(String(node.type), version));
    resolvedGroups[key] = supportable.map((node) => {
      let tag = String(node.tag);
      let i = 2;
      while (used.has(tag)) {
        tag = `${node.tag} ${i}`;
        i += 1;
      }
      used.add(tag);
      return tag === node.tag ? node : { ...node, tag };
    });
  }
  const renameMap = new Map<string, string>();
  for (const [key, list] of Object.entries(groups)) {
    const finals = resolvedGroups[key] ?? [];
    list.forEach((node, i) => {
      const final = finals[i];
      if (final && String(final.tag) !== String(node.tag)) renameMap.set(String(node.tag), String(final.tag));
    });
  }
  const allNodes: ProxyNode[] = dedupeTags(Object.values(resolvedGroups).flat(), new Set());
  for (const node of allNodes) {
    const target = node.detour ? renameMap.get(String(node.detour)) : undefined;
    if (target) node.detour = target;
  }

  for (const group of templateOutbounds) {
    const list = group.outbounds as unknown[] | undefined;
    if (!Array.isArray(list)) continue;

    const resolved: string[] = [];
    const seen = new Set<string>();

    for (const entry of list) {
      if (typeof entry === 'string' && entry.startsWith('{') && entry.endsWith('}')) {
        const key = entry.slice(1, -1);
        if (reserved.has(key)) {
          if (!seen.has(key)) {
            seen.add(key);
            resolved.push(key);
          }
          continue;
        }
        // 未知占位符按「全部节点」处理，避免组被裁空后流量直连
        const bucket = key === 'all' || key === 'tags' || !(key in resolvedGroups) ? Object.keys(resolvedGroups) : [key];
        for (const k of bucket) {
          const nodes = applyFilters(resolvedGroups[k] ?? [], group.filter as Filter[], k);
          for (const node of nodes) {
            // shadowtls 是伴生出站，只能被 detour 引用，不能出现在选择器里
            if (node.type === 'shadowtls') continue;
            const tag = String(node.tag);
            if (seen.has(tag)) continue;
            seen.add(tag);
            resolved.push(tag);
          }
        }
      } else if (typeof entry === 'string') {
        if (!seen.has(entry)) {
          seen.add(entry);
          resolved.push(entry);
        }
      }
    }

    if (resolved.length === 0) {
      const fallback = directItem?.tag ?? ((group.outbounds ?? []) as unknown[]).find((t) => t === 'DIRECT') as string | undefined;
      if (fallback) {
        group.outbounds = [String(fallback)];
      } else {
        dropGroups.push(group);
        group.outbounds = [];
      }
    } else {
      group.outbounds = resolved;
    }
    delete group.filter;
  }

  const droppedTags = new Set(dropGroups.map((g) => String(g.tag)));
  const keptOutbounds = templateOutbounds
    .filter((o) => !dropGroups.includes(o))
    .map((o) => {
      if (!Array.isArray(o.outbounds)) return o;
      const filtered = (o.outbounds as unknown[]).filter((t) => typeof t !== 'string' || !droppedTags.has(t));
      return filtered.length === (o.outbounds as unknown[]).length ? o : { ...o, outbounds: filtered };
    });
  // 清理没有任何 detour 引用的 shadowtls 伴生出站（例如主节点被禁用后留下的孤儿）
  const referenced = new Set<string>();
  for (const n of allNodes) if (n.detour) referenced.add(String(n.detour));
  const aliveNodes = allNodes.filter((n) => n.type !== 'shadowtls' || referenced.has(String(n.tag)));
  config.outbounds = [...keptOutbounds, ...aliveNodes];
  // 兜底：没有任何出站时补 direct，避免产出空配置
  if ((config.outbounds as AnyObj[]).length === 0) {
    config.outbounds = [{ type: 'direct', tag: 'DIRECT' }];
    const rt = config.route as AnyObj | undefined;
    if (rt) rt.final = 'DIRECT';
  }

  const route = config.route as AnyObj | undefined;
  if (route && cap.dnsFormat === 'typed' && !route.default_domain_resolver) {
    const first = (config.dns as AnyObj | undefined)?.servers as AnyObj[] | undefined;
    const tag = first?.find((x) => typeof x.tag === 'string')?.tag;
    if (tag) route.default_domain_resolver = tag;
  }
  if (route && typeof route.final === 'string' && droppedTags.has(route.final)) {
    const direct = keptOutbounds.find((o) => o.type === 'direct') ?? keptOutbounds[0];
    if (direct) route.final = String(direct.tag);
    else delete route.final;
  }

  if (cap.wireguardEndpoint) {
    const wg = (config.outbounds as AnyObj[]).filter((o) => o.type === 'wireguard');
    if (wg.length > 0) {
      const endpoints: AnyObj[] = [];
      for (const item of wg) {
        const ep = { ...item } as AnyObj;
        if ('local_address' in ep) {
          ep.address = ep.local_address;
          delete ep.local_address;
        }
        delete ep.server;
        delete ep.server_port;

        const peers = (ep.peers ?? []) as AnyObj[];
        ep.peers = peers.map((p) => {
          const np = { ...p };
          if ('server' in np) {
            np.address = np.server;
            delete np.server;
          }
          if ('server_port' in np) {
            np.port = np.server_port;
            delete np.server_port;
          }
          return np;
        });

        ep.peers = (ep.peers as AnyObj[]).map((peer) =>
          peer.allowed_ips ? peer : { ...peer, allowed_ips: ['0.0.0.0/0', '::/0'] },
        );
        delete ep.public_key;
        if ((ep.peers as AnyObj[]).length === 0) continue;
        endpoints.push(ep);
      }
      const next: AnyObj = {};
      for (const [k, v] of Object.entries(config)) {
        if (k === 'outbounds') {
          next[k] = (config.outbounds as AnyObj[]).filter((o) => o.type !== 'wireguard');
          next.endpoints = endpoints;
        } else {
          next[k] = v;
        }
      }
      return next;
    }
  }

  return config;
}
