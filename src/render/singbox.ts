import type { ProxyNode } from '../parsers/types.ts';
import { capability, isTypeSupported, parseVersion, type SingboxVersion } from './version.ts';

export type GroupMap = Record<string, ProxyNode[]>;

export type Filter = {
  action: 'include' | 'exclude';
  keywords?: string[];
  for?: string[];
};

export type BuildOptions = {
  version?: SingboxVersion | string;
  keepFilter?: boolean;
};

type AnyObj = Record<string, unknown>;

function matches(node: ProxyNode, filter: Filter): boolean {
  const keywords = filter.keywords ?? [];
  if (keywords.length === 0) return filter.action === 'include';
  const name = String(node.tag ?? '');
  const hit = keywords.some((k) => k !== '' && name.includes(k));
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

export function buildSingbox(template: AnyObj, groups: GroupMap, options: BuildOptions = {}): AnyObj {
  const version = parseVersion(typeof options.version === 'string' ? options.version : options.version);
  const cap = capability(version);
  const config = structuredClone(template) as AnyObj;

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
  const allNodes: ProxyNode[] = dedupeTags(Object.values(resolvedGroups).flat(), new Set());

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

    group.outbounds = resolved.length > 0 ? resolved : [String(directItem?.tag ?? 'DIRECT')];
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
