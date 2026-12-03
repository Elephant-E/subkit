import type { ProxyNode } from '../../parsers/types.ts';
import { build, collectBlocks, transportAllowed, type ClientBlocks, type Format } from './shared.ts';
import { surgeProxy } from './surge.ts';
import { quanxProxy } from './quanx.ts';
import { loonProxy } from './loon.ts';
import { surfboardProxy } from './surfboard.ts';
import { quantumultProxy } from './quantumult.ts';

export type { ClientBlocks, Format } from './shared.ts';
export { renderClientTemplate, MAX_RENDERED_BYTES } from './shared.ts';

const RENDERERS: Record<Format, (n: ProxyNode) => string | null> = {
  surge: surgeProxy,
  surfboard: surfboardProxy,
  quanx: quanxProxy,
  loon: loonProxy,
  quantumult: quantumultProxy,
};

export function clientBlocks(format: Format, nodes: ProxyNode[], group: string): ClientBlocks {
  return collectBlocks(format, nodes, group, RENDERERS[format]);
}

export function supportedCount(format: Format, nodes: ProxyNode[]): number {
  return nodes.filter((n) => transportAllowed(format, n) && RENDERERS[format](n) !== null).length;
}

export function toSurge(nodes: ProxyNode[], group = 'PROXY'): string {
  return build(nodes, group, surgeProxy, 'surge');
}

export function toQuanX(nodes: ProxyNode[], group = 'PROXY'): string {
  return build(nodes, group, quanxProxy, 'quanx');
}

export function toLoon(nodes: ProxyNode[], group = 'PROXY'): string {
  return build(nodes, group, loonProxy, 'loon');
}

export function toSurfboard(nodes: ProxyNode[], group = 'PROXY'): string {
  return build(nodes, group, surfboardProxy, 'surfboard');
}

export function toQuantumult(nodes: ProxyNode[], group = 'PROXY'): string {
  return build(nodes, group, quantumultProxy, 'quantumult');
}
