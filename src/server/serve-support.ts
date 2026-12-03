import { parse as parseYaml } from 'yaml';
import { ConfigNotFoundError, getConfig, type ConfigEntry, type ConfigKind } from '../store/configs.ts';
import type { ProxyNode } from '../parsers/types.ts';
import type { Env } from './env.ts';

export async function pickConfigByCore(
  env: Env,
  bound: { bindings?: Record<string, string> },
  core: ConfigKind,
): Promise<ConfigEntry | null> {
  const id = bound.bindings?.[core];
  if (!id) return null;
  const config = await getConfig(env.KV, id);
  if (!config) throw new ConfigNotFoundError('绑定的模板不存在');
  return config.core === core ? config : null;
}

/** 只接受已绑定的模板：没有模板就不会走到这里（上层 409）。 */
export function buildInputFor(config: ConfigEntry, kind: ConfigKind, nodes: ProxyNode[], version?: string) {
  const core: 'singbox' | 'mihomo' = kind === 'mihomo' ? 'mihomo' : 'singbox';
  return {
    core,
    version: version || config.version || '1.15',
    nodes,
    singboxTemplate: core === 'singbox' ? (JSON.parse(config.content) as Record<string, unknown>) : undefined,
    mihomoTemplate: core === 'mihomo' ? (parseYaml(config.content) as never) : undefined,
  };
}
