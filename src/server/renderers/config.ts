import { build } from '../../pipeline.ts';
import { LABEL } from '../targets.ts';
import { buildInputFor, pickConfigByCore } from '../serve-support.ts';
import { textError } from '../http.ts';
import type { Renderer } from './types.ts';

type WrittenConfig = {
  outbounds?: Array<{ server?: string; type?: string }>;
  endpoints?: unknown[];
};

/** sing-box / mihomo：整份配置（JSON / YAML）。 */
export const renderConfig: Renderer<'singbox' | 'mihomo'> = async ({ env, settings, target, named, version: override }) => {
  const config = await pickConfigByCore(env, settings, target);
  if (!config) {
    return textError(409, `未绑定 ${LABEL[target] ?? target} 模板：请到「模板」页新建该类型的模板并开启绑定`);
  }

  const version = override || config.version || '1.15';
  const out = await build(buildInputFor(config, target, named, version));

  // 节点数按实际写进配置的条目统计：sing-box 还要算上 endpoints 里的 wireguard
  const cfg = out.config as WrittenConfig | undefined;
  const written = target === 'singbox' && cfg
    ? (cfg.outbounds ?? []).filter((o) => o.server && o.type !== 'shadowtls').length + (cfg.endpoints ?? []).length
    : out.written;

  return {
    body: target === 'mihomo' ? (out.yaml ?? '') : (out.json ?? ''),
    contentType: target === 'mihomo' ? 'text/yaml; charset=utf-8' : 'application/json; charset=utf-8',
    nodes: written,
    skipped: Math.max(0, named.length - written),
    extraHeaders: { 'x-subkit-version': version },
  };
};
