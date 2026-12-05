import type { ProxyNode } from '../../parsers/types.ts';
import { isTypeSupported, LATEST, parseVersion, type SingboxVersion } from '../version.ts';
import { ConfigError } from '../errors.ts';
import { validateDns } from './dns.ts';

export { validateDns } from './dns.ts';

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

/** 1.12 引入的字段：目标版本更低时直接报错，不替用户删配置。 */
const NEW_IN_1_12 = ['http_clients'] as const;

function validateVersionFields(config: AnyObj, version: SingboxVersion): void {
  if (Number(version) >= 1.12) return;
  const hits: string[] = [];
  for (const key of NEW_IN_1_12) if (key in config) hits.push(key);
  const route = config.route as AnyObj | undefined;
  if (route) {
    if ('default_http_client' in route) hits.push('route.default_http_client');
    if ('default_domain_resolver' in route) hits.push('route.default_domain_resolver');
    for (const [i, set] of ((route.rule_set as AnyObj[] | undefined) ?? []).entries()) {
      if ('http_client' in set) hits.push(`route.rule_set[${i}].http_client`);
    }
  }
  if (hits.length > 0) {
    throw new ConfigError(
      'unsupported_version_field',
      `sing-box ${version} 不支持这些字段：${hits.join('、')}（需要 ≥1.12）。请改写配置，或改用支持该版本的订阅链接`,
    );
  }
}

/** 节点级渲染：1.12+ 的 wireguard 节点写成 endpoints 条目。 */
function toWireguardEndpoint(node: AnyObj): AnyObj | null {
  const ep: AnyObj = { ...node };
  if ('local_address' in ep) {
    ep.address = ep.local_address;
    delete ep.local_address;
  }
  delete ep.server;
  delete ep.server_port;
  const peers = ((ep.peers ?? []) as AnyObj[]).map((p) => {
    const np: AnyObj = { ...p };
    if ('server' in np) {
      np.address = np.server;
      delete np.server;
    }
    if ('server_port' in np) {
      np.port = np.server_port;
      delete np.server_port;
    }
    return np.allowed_ips ? np : { ...np, allowed_ips: ['0.0.0.0/0', '::/0'] };
  });
  ep.peers = peers;
  delete ep.public_key;
  return peers.length === 0 ? null : ep;
}

export function buildSingbox(template: AnyObj, groups: GroupMap, options: BuildOptions = {}): AnyObj {
  const version = parseVersion(typeof options.version === 'string' ? options.version : undefined) ?? LATEST;
  const config = structuredClone(template) as AnyObj;
  validateVersionFields(config, version);
  validateDns(config, version);

  const templateOutbounds = (config.outbounds ?? []) as AnyObj[];

  // 模板（用户配置）里的 wireguard/endpoints 写法必须与版本一致：平台不搬运，只报错
  if (Number(version) >= 1.12 && templateOutbounds.some((o) => o.type === 'wireguard')) {
    throw new ConfigError(
      'wireguard_endpoint_required',
      `模板里的 wireguard 必须写在 endpoints 里（sing-box ${version} 不支持放在 outbounds）`,
    );
  }
  if (Number(version) < 1.12 && Array.isArray(config.endpoints) && (config.endpoints as unknown[]).length > 0) {
    throw new ConfigError('endpoints_unsupported', `sing-box ${version} 没有 endpoints，请把 wireguard 写在 outbounds`);
  }

  const groupTags = new Set<string>();
  for (const list of Object.values(groups)) for (const n of list) groupTags.add(String(n.tag));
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
      throw new ConfigError(
        'empty_group',
        `出站分组「${String(group.tag)}」没有任何可用节点：请检查占位符与节点过滤条件`,
      );
    }
    group.outbounds = resolved;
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
  const nodeOutbounds: AnyObj[] = [];
  const nodeEndpoints: AnyObj[] = [];
  for (const n of aliveNodes) {
    if (n.type !== 'wireguard' || Number(version) < 1.12) {
      nodeOutbounds.push(n as AnyObj);
      continue;
    }
    const ep = toWireguardEndpoint(n as AnyObj);
    if (ep) nodeEndpoints.push(ep);
  }
  config.outbounds = [...keptOutbounds, ...nodeOutbounds];
  if (nodeEndpoints.length > 0) {
    config.endpoints = [...((config.endpoints as AnyObj[] | undefined) ?? []), ...nodeEndpoints];
  }
  if ((config.outbounds as AnyObj[]).length === 0) {
    throw new ConfigError('empty_outbounds', '模板与节点组合后没有任何出站，请检查模板占位符与节点过滤');
  }

  const route = config.route as AnyObj | undefined;
  if (route && typeof route.final === 'string') {
    const tags = new Set<string>([
      ...(config.outbounds as AnyObj[]).map((o) => String(o.tag ?? '')),
      ...(config.endpoints as AnyObj[] | undefined ?? []).map((o) => String(o.tag ?? '')),
    ]);
    if (!tags.has(route.final)) {
      throw new ConfigError('dangling_final', `route.final 指向不存在的出站「${route.final}」`);
    }
  }


  return config;
}
