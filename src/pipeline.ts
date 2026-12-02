import { fetchSubscription, type FetchOptions } from './fetch/subfetch.ts';
import { parseText } from './parsers/index.ts';
import type { ProxyNode } from './parsers/types.ts';
import { buildSingbox } from './render/singbox.ts';
import { buildMihomo, DEFAULT_MIHOMO_TEMPLATE, type MihomoTemplate } from './render/mihomo.ts';
import { toYaml } from './render/yaml.ts';
import { parseVersion, type SingboxVersion } from './render/version.ts';

export type Core = 'singbox' | 'mihomo';

export const MAX_NODES = 500;

export type BuildInput = {
  nodes?: ProxyNode[];
  url?: string;
  text?: string;
  core: Core;
  version?: string | SingboxVersion;
  singboxTemplate?: Record<string, unknown>;
  mihomoTemplate?: MihomoTemplate;
  groupName?: string;
};

export type BuildOutput = {
  core: Core;
  version?: string;
  nodes: ProxyNode[];
  written: number;
  config: unknown;
  yaml?: string;
  json?: string;
};

async function loadNodes(input: BuildInput, fetchOptions?: FetchOptions): Promise<ProxyNode[]> {
  if (input.nodes) return input.nodes;
  if (input.text) return parseText(input.text);
  if (!input.url) return [];
  const r = await fetchSubscription(input.url, fetchOptions);
  if (!r.ok) return [];
  if (r.nodes.length > 0) return r.nodes;
  return parseText(r.text);
}

const META_KEYS = ['origin'];

function stripMeta(list: ProxyNode[]): ProxyNode[] {
  return list.map((node) => {
    const copy = { ...node };
    for (const key of META_KEYS) delete (copy as Record<string, unknown>)[key];
    return copy;
  });
}

export async function build(input: BuildInput, fetchOptions?: FetchOptions): Promise<BuildOutput> {
  const nodes = stripMeta(await loadNodes(input, fetchOptions));
  const group = input.groupName ?? 'main';
  const groups = { [group]: nodes };

  if (input.core === 'mihomo') {
    const config = buildMihomo(input.mihomoTemplate ?? DEFAULT_MIHOMO_TEMPLATE, groups);
    return { core: 'mihomo', nodes, written: (config.proxies ?? []).length, config, yaml: toYaml(config as never) };
  }

  if (!input.singboxTemplate) throw new Error('sing-box 需要提供模板');
  const version = parseVersion(String(input.version ?? '1.15'));
  const config = buildSingbox(input.singboxTemplate, groups, { version });
  const skipTypes = new Set(['selector', 'urltest', 'direct', 'block', 'dns']);
  const written = ((config.outbounds ?? []) as { type?: string }[]).filter((o) => !skipTypes.has(String(o.type))).length;
  return { core: 'singbox', version, nodes, written, config, json: JSON.stringify(config, null, 2) };
}
