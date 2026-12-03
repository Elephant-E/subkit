import type { ProxyNode } from '../../parsers/types.ts';
import { fromMihomoProxy } from './proxy.ts';

export { fromMihomoProxy } from './proxy.ts';

type AnyObj = Record<string, unknown>;

export function fromMihomoConfig(cfg: AnyObj): ProxyNode[] {
  const proxies = (cfg.proxies ?? []) as AnyObj[];
  const out: ProxyNode[] = [];
  for (const p of proxies) {
    const node = fromMihomoProxy(p);
    if (node) out.push(node);
  }
  return out;
}
