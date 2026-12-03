import type { ProxyNode } from '../../parsers/types.ts';
import { capability, isTypeSupported, LATEST, parseVersion, type SingboxVersion } from '../version.ts';
import { adaptDns } from './dns.ts';

export { adaptDns } from './dns.ts';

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

/** 1.12 引入的字段；目标版本更低时从模板里摘掉，避免产生内核加载失败的配置。 */
const NEW_IN_1_12 = ['http_clients'] as const;

function downgradeForVersion(config: AnyObj, version: SingboxVersion): void {
  if (Number(version) >= 1.12) return;
  for (const key of NEW_IN_1_12) delete config[key];
  const route = config.route as AnyObj | undefined;
  if (route) {
    delete route.default_http_client;
    delete route.default_domain_resolver;
    for (const set of (route.rule_set as AnyObj[] | undefined) ?? []) delete set.http_client;
  }
}

export function buildSingbox(template: AnyObj, groups: GroupMap, options: BuildOptions = {}): AnyObj {
  const version = parseVersion(typeof options.version === 'string' ? options.version : undefined) ?? LATEST;
  const cap = capability(version);
  const config = structuredClone(template) as AnyObj;
  downgradeForVersion(config, version);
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
