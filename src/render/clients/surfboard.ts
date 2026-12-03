import type { ProxyNode } from '../../parsers/types.ts';
import { surgeProxy } from './surge.ts';

/** Surfboard 与 Surge 的代理行语法一致。 */
export function surfboardProxy(node: ProxyNode): string | null {
  return surgeProxy(node);
}
