import { clientBlocks, renderClientTemplate, toLoon, toQuanX, toQuantumult, toSurge, toSurfboard } from '../../render/clients/index.ts';
import type { ProxyNode } from '../../parsers/types.ts';
import { LABEL } from '../targets.ts';
import { textError } from '../http.ts';
import { pickConfigByCore } from '../serve-support.ts';
import type { Renderer } from './types.ts';

const BUILDERS: Record<string, (nodes: ProxyNode[], group: string) => string> = {
  surge: toSurge,
  quanx: toQuanX,
  loon: toLoon,
  surfboard: toSurfboard,
  quantumult: toQuantumult,
};

/** Surge / Loon / QuanX / Surfboard / Quantumult：模板占位符替换。 */
export const renderText: Renderer<'surge' | 'loon' | 'quanx' | 'surfboard' | 'quantumult'> = async ({ env, settings, target, named, group }) => {
  const builtin = BUILDERS[target](named, group);
  if (!builtin) return textError(422, 'unsupported nodes for ' + target);

  const config = await pickConfigByCore(env, settings, target);
  if (!config) {
    return textError(409, `未绑定 ${LABEL[target] ?? target} 模板：请到「模板」页新建该类型的模板并开启绑定`);
  }

  const blocks = clientBlocks(target, named, group);
  let text: string;
  try {
    text = renderClientTemplate(config.content, blocks);
  } catch (err) {
    if ((err as { code?: string }).code === 'TOO_LARGE') return textError(413, (err as Error).message);
    throw err;
  }

  return {
    body: text,
    contentType: 'text/plain; charset=utf-8',
    nodes: blocks.count,
    skipped: named.length - blocks.count,
  };
};
