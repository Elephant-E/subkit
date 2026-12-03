import { CLIENTS } from '../../../shared/clients.ts';
import { getSettings, getSources } from '../../../store/settings.ts';
import { supportedCount } from '../../../render/clients/index.ts';
import { regionOf } from '../../../render/naming.ts';
import { nodeKey } from '../../../render/node-key.ts';
import { collectNodes } from '../../nodes.ts';
import { listSourceStatus } from '../../status.ts';
import { json, methodNotAllowed } from '../../http.ts';
import type { Env } from '../../env.ts';

export async function handleNodes(request: Request, env: Env, url: URL, path: string): Promise<Response | null> {
  if (path === '/api/clients') {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    return json({ ok: true, items: CLIENTS });
  }

  if (path === '/api/nodes') {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const settingsNow = await getSettings(env.KV);
    const sources = await getSources(env.KV);
    const proxy = (settingsNow.fetchProxy ?? '').trim() || null;
    const refresh = url.searchParams.get('refresh') === '1';
    const { nodes, failed } = await collectNodes(sources, proxy, env.KV, settingsNow.manualNodes ?? [], refresh);
    // shadowtls 是 shadow-tls 的伴生节点，不对用户展示/管理
    const visible = nodes.filter((n) => n.type !== 'shadowtls');
    const disabled = new Set(settingsNow.disabledNodes ?? []);
    const items = visible.map((n) => {
      const key = nodeKey(n);
      return {
        key,
        tag: String(n.tag ?? ''),
        type: String(n.type ?? ''),
        country: regionOf(String(n.tag ?? ''))?.label ?? '其他',
        flag: regionOf(String(n.tag ?? ''))?.flag ?? '',
        server: String(n.server ?? ''),
        port: Number(n.server_port ?? 0),
        origin: String(n.origin ?? ''),
        transport: String((n.transport as { type?: string } | undefined)?.type ?? ''),
        tls: Boolean(n.tls?.enabled),
        disabled: disabled.has(key),
      };
    });
    const usable = visible.filter((n) => !disabled.has(nodeKey(n)));
    const clients = {
      singbox: usable.length,
      mihomo: usable.length,
      surge: supportedCount('surge', usable),
      loon: supportedCount('loon', usable),
      quanx: supportedCount('quanx', usable),
      surfboard: supportedCount('surfboard', usable),
      quantumult: supportedCount('quantumult', usable),
    };
    return json({
      ok: true,
      total: items.length,
      enabled: items.filter((i) => !i.disabled).length,
      failed,
      clients,
      items,
    });
  }

  if (path === '/api/status') {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const sources = await getSources(env.KV);
    const sourceStatus = await listSourceStatus(env.KV, sources);
    const settingsNow = await getSettings(env.KV);
    return json({
      ok: true,
      sourceStatus,
      traffic: settingsNow.traffic ?? null,
      sources: sources.length,
      enabled: settingsNow.enabled,
      bound: Object.fromEntries(Object.entries(settingsNow.bindings ?? {}).filter(([, v]) => Boolean(v))),
      updateInterval: settingsNow.updateInterval ?? 6,
    });
  }

  return null;
}
