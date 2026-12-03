/** 把「任何客户端格式的文本」统一解析成节点：URI 列表 / base64 / Clash YAML / sing-box JSON / 订阅 HTML。 */
import { detect } from '../fetch/detect.ts';
import { parseText } from '../parsers/index.ts';
import type { ProxyNode } from '../parsers/types.ts';
import { toUri } from '../render/to-uri.ts';

const MAX_BYTES = 4 * 1024 * 1024;

export type Ingest = {
  format: string;
  nodes: ProxyNode[];
  /** 逐行解析失败的行（仅 URI/base64/未知文本有意义） */
  invalid: string[];
};

export function ingest(raw: string): Ingest {
  const text = raw.slice(0, MAX_BYTES);
  const detected = detect(text);
  const nodes = detected.nodes.length > 0 ? detected.nodes : parseText(detected.text || text);

  const isLineBased = detected.fmt === 'uri-list' || detected.fmt === 'base64' || detected.fmt === 'unknown';
  const source = detected.fmt === 'base64' && detected.text ? detected.text : text;
  const invalid = isLineBased
    ? source.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).filter((line) => parseText(line).length === 0)
    : [];

  return { format: detected.fmt, nodes, invalid };
}

/** 把节点序列化成可再次导入的链接（无法表达的类型会被跳过）。 */
export function importableUris(nodes: ProxyNode[]): string[] {
  const uris: string[] = [];
  for (const node of nodes) {
    const uri = toUri(node);
    if (uri) uris.push(uri);
  }
  return uris;
}
