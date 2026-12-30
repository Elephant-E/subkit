import type { ProxyNode } from './types.ts';
import { parsePorts } from '../shared/ports.ts';

// 一些面板会在 sing-box 节点里塞入只对 Clash 有意义的字段，
// sing-box 内核会以 unknown field 直接拒绝整份配置，这里统一剔除。
const LEGACY_FIELDS = ['version', 'network', 'udp', 'udp-over-tcp'];

export function sanitizeNode(node: ProxyNode): ProxyNode | null {
  for (const key of LEGACY_FIELDS) {
    if (key in node) delete (node as Record<string, unknown>)[key];
  }
  // 各来源的 server_ports 写法统一成结构化区间；非法就跳过节点了
  if ('server_ports' in node) {
    const parsed = parsePorts(node.server_ports);
    if (!parsed.ok) {
      console.warn('[subkit] server_ports 非法，跳过节点:', parsed.error);
      return null;
    }
    node.server_ports = parsed.ranges;
  }
  return node;
}

export function sanitizeNodes(nodes: ProxyNode[]): ProxyNode[] {
  return nodes.map(sanitizeNode).filter((n): n is ProxyNode => n !== null);
}
