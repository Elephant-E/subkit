import type { ProxyNode } from '../parsers/types.ts';

export function nodeKey(node: ProxyNode): string {
  const parts = [
    String(node.type ?? ''),
    String(node.server ?? ''),
    String(node.server_port ?? ''),
    String(node.tag ?? ''),
  ];
  return parts.join('|');
}

export function filterDisabled(nodes: ProxyNode[], disabled: string[] | undefined): ProxyNode[] {
  if (!disabled || disabled.length === 0) return nodes;
  const set = new Set(disabled);
  return nodes.filter((n) => !set.has(nodeKey(n)));
}
