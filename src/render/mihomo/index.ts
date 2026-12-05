import type { ProxyNode } from '../../parsers/types.ts';
import { ConfigError } from '../errors.ts';
import type { Filter } from '../singbox/index.ts';
import { applyFilters } from '../singbox/index.ts';
import { toMihomoProxy, type AnyObj } from './proxy.ts';

export { toMihomoProxy } from './proxy.ts';
import { foldShadowTls } from './fold.ts';

export type MihomoTemplate = {
  proxies?: AnyObj[];
  'proxy-groups'?: AnyObj[];
  rules?: string[];
  [key: string]: unknown;
};

export function buildMihomo(template: MihomoTemplate, groups: Record<string, ProxyNode[]>): MihomoTemplate {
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
        if (key !== 'all' && !(key in groups)) {
          throw new ConfigError('unknown_placeholder', `模板里的占位符「{${key}}」不存在：可用 {all} 或节点分组名`);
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
