import type { ProxyNode } from './types.ts';

// 一些面板会在 sing-box 节点里塞入只对 Clash 有意义的字段，
// sing-box 内核会以 unknown field 直接拒绝整份配置，这里统一剔除。
const LEGACY_FIELDS = ['version', 'network', 'udp', 'udp-over-tcp'];

export function sanitizeNode(node: ProxyNode): ProxyNode {
  for (const key of LEGACY_FIELDS) {
    if (key in node) delete (node as Record<string, unknown>)[key];
  }
  return node;
}

export function sanitizeNodes(nodes: ProxyNode[]): ProxyNode[] {
  return nodes.map(sanitizeNode);
}
