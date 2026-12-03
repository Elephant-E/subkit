import { parseText } from '../../parsers/index.ts';
import { nodeKey } from '../../render/node-key.ts';
import { toUri } from '../../render/to-uri.ts';
import { b64 } from '../targets.ts';
import { textError } from '../http.ts';
import type { Renderer } from './types.ts';

/** 通用订阅：以节点为准，有原始链接就沿用，没有就重新序列化。 */
export const renderBase64: Renderer = async ({ named, links }) => {
  const linkByKey = new Map<string, string>();
  for (const raw of links) {
    for (const n of parseText(raw)) linkByKey.set(nodeKey(n), raw);
  }

  const items: string[] = [];
  const seen = new Set<string>();
  for (const node of named) {
    const uri = linkByKey.get(nodeKey(node)) ?? toUri(node);
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    items.push(uri);
  }
  if (items.length === 0) return textError(422, 'unsupported nodes for base64');

  return {
    body: b64(items.join('\n')),
    contentType: 'text/plain; charset=utf-8',
    nodes: items.length,
    skipped: Math.max(0, named.length - items.length),
  };
};
