import type { ProxyNode } from '../../parsers/types.ts';
import type { AnyObj } from './proxy.ts';

/** shadow-tls 在 mihomo 里没有独立类型，折叠成 ss 的 plugin-opts。 */
export function foldShadowTls(nodes: ProxyNode[]): ProxyNode[] {
  const byTag = new Map<string, ProxyNode>();
  for (const n of nodes) byTag.set(String(n.tag), n);
  const out: ProxyNode[] = [];
  for (const node of nodes) {
    if (node.type === 'shadowtls') continue;
    const detour = typeof node.detour === 'string' ? node.detour : '';
    const st = detour ? byTag.get(detour) : undefined;
    if (st && st.type === 'shadowtls') {
      const opts: AnyObj = {
        host: st.tls?.server_name ?? '',
        password: st.password ?? '',
        version: Number(st.version ?? 1),
      };
      out.push({
        ...node,
        server: st.server,
        server_port: st.server_port,
        plugin: 'shadow-tls',
        plugin_opts: Object.entries(opts)
          .filter(([, v]) => v !== '' && v !== 0)
          .map(([k, v]) => `${k}=${v}`)
          .join(';'),
        detour: undefined,
      } as ProxyNode);
      continue;
    }
    out.push(node);
  }
  return out;
}
