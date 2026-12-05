import { parse as parseYaml } from 'yaml';
import { ConfigNotFoundError, findConfigByName, getConfig, type ConfigEntry, type ConfigKind } from '../store/configs.ts';
import { ConfigError } from '../render/errors.ts';
import type { MihomoTemplate } from '../render/mihomo/index.ts';
import type { ProxyNode } from '../parsers/types.ts';
import type { Env } from './env.ts';

export async function pickConfigByCore(
  env: Env,
  bound: { bindings?: Record<string, string> },
  core: ConfigKind,
  name?: string,
): Promise<ConfigEntry | null> {
  if (name) {
    const found = await findConfigByName(env.KV, core, name);
    if (!found) throw new ConfigNotFoundError(`模板「${name}」不存在`);
    return found;
  }
  const id = bound.bindings?.[core];
  if (!id) return null;
  const config = await getConfig(env.KV, id);
  if (!config) throw new ConfigNotFoundError('绑定的模板不存在');
  return config.core === core ? config : null;
}

/** 只接受已绑定的模板：没有模板就不会走到这里（上层 409）。 */
function parseTemplate(config: ConfigEntry): { singboxTemplate?: Record<string, unknown>; mihomoTemplate?: MihomoTemplate } {
  try {
    if (config.core === 'mihomo') return { mihomoTemplate: parseYaml(config.content) as MihomoTemplate };
    return { singboxTemplate: JSON.parse(config.content) as Record<string, unknown> };
  } catch (err) {
    // 解析不了就无法替换占位符，只能把解析器的原话返回
    throw new ConfigError('template_parse_failed', `模板无法解析：${(err as Error).message}`);
  }
}

export function buildInputFor(config: ConfigEntry, kind: ConfigKind, nodes: ProxyNode[]) {
  const core: 'singbox' | 'mihomo' = kind === 'mihomo' ? 'mihomo' : 'singbox';
  const parsed = parseTemplate(config);
  return { core, nodes, ...parsed };
}
