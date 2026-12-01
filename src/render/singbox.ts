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
  keepFilter?: boolean;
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
  if (!filters || filters.length === 0) return nodes;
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

export function adaptDns(config: AnyObj, version: SingboxVersion): void {
  const cap = capability(version);
  const dns = config.dns as AnyObj | undefined;
  if (!dns) return;
  const servers = dns.servers as AnyObj[] | undefined;
  if (!Array.isArray(servers)) return;
  if (cap.dnsFormat === 'legacy') {
    const converted: AnyObj[] = [];
    const resolverTag = servers.find((s) => s.tag)?.tag;
    for (const s of servers) {
      if (s.type === 'local' || s.type === 'fakeip') {
        converted.push(toLegacyAddress(s) ?? s);
        continue;
      }
      let item = toLegacyAddress(s);
      if (!item) continue;
      if (resolverTag && s.tag !== resolverTag) item.address_resolver = resolverTag;
      converted.push(item);
    }
    dns.servers = converted;
    delete dns.final;
  }
}

export function buildSingbox(template: AnyObj, groups: GroupMap, options: BuildOptions = {}): AnyObj {
  const version = parseVersion(typeof options.version === 'string' ? options.version : options.version);
  const cap = capability(version);
  const config = structuredClone(template) as AnyObj;
  adaptDns(config, version);

  const templateOutbounds = (config.outbounds ?? []) as AnyObj[];
  const directItem = templateOutbounds.find((o) => o.type === 'direct');
  const reserved = new Set(templateOutbounds.map((o) => String(o.tag ?? '')));
  const resolvedGroups: GroupMap = {};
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
        const bucket = key === 'all' ? Object.keys(resolvedGroups) : [key];
        for (const k of bucket) {
          const nodes = applyFilters(resolvedGroups[k] ?? [], group.filter as Filter[], k);
          for (const node of nodes) {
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
      const fallback = directItem?.tag ?? templateOutbounds.find((o) => o.tag !== group.tag)?.tag;
      group.outbounds = fallback ? [String(fallback)] : resolved;
    } else {
      group.outbounds = resolved;
    }
    if (!options.keepFilter) delete group.filter;
  }

  config.outbounds = [...templateOutbounds, ...allNodes];

  if (cap.wireguardEndpoint) {
    const wg = (config.outbounds as AnyObj[]).filter((o) => o.type === 'wireguard');
    if (wg.length > 0) {
      const endpoints = wg.map((item) => {
        const ep = { ...item } as AnyObj;
        if ('local_address' in ep) {
          ep.address = ep.local_address;
          delete ep.local_address;
        }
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
        return ep;
      });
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
