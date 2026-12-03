import { CLIENTS } from '../../shared/clients.ts';
import { getSettings, publicSettings, putSettings, getSources, putSources } from '../../store/settings.ts';
import { formatConfigText, validateConfigText } from '../../store/config-validate.ts';
import { isConfigKind } from '../../store/configs.ts';
import { TEMPLATE_SKELETONS } from '../../render/defaults.ts';
import { supportedCount } from '../../render/clients/index.ts';
import { nodeKey } from '../../render/node-key.ts';
import { detect } from '../../fetch/detect.ts';
import { parseText } from '../../parsers/index.ts';
import { collectNodes } from '../nodes.ts';
import { listSourceStatus } from '../status.ts';
import { assertPublicTarget } from '../ssrf.ts';
import { handleConfigs } from './configs.ts';
import { json, methodNotAllowed } from '../http.ts';
import type { Env } from '../env.ts';

/** 管理 API（调用前已完成鉴权）。返回 null 表示不是 /api/* 路径。 */
export async function handleApi(request: Request, env: Env, url: URL, path: string): Promise<Response | null> {
  if (path === '/api/skeleton') {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const kind = url.searchParams.get('kind') ?? 'singbox';
    const content = TEMPLATE_SKELETONS[kind] ?? TEMPLATE_SKELETONS.singbox;
    return json({ ok: true, kind, content });
  }

  if (path === '/api/validate') {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    const body = (await request.json().catch(() => null)) as { core?: unknown; content?: unknown } | null;
    if (!body || typeof body.content !== 'string') return json({ ok: false, message: 'content 必须是字符串' }, 400);
    const core = isConfigKind(body.core) ? body.core : 'singbox';
    const text = body.content;
    if (!text.trim()) return json({ ok: true, empty: true, message: '内容为空' });
    const result = validateConfigText(core, text);
    return json({ core, ...result });
  }

  if (path === '/api/format') {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    const body = (await request.json().catch(() => null)) as { core?: unknown; content?: unknown } | null;
    if (!body || typeof body.content !== 'string') return json({ ok: false, message: 'content 必须是字符串' }, 400);
    const core = isConfigKind(body.core) ? body.core : 'singbox';
    const out = formatConfigText(core, body.content);
    if (!out.ok) return json({ ok: false, core, error: out.error });
    return json({ ok: true, core, content: out.content });
  }

  if (path === '/api/parse') {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    const body = (await request.json().catch(() => null)) as { text?: unknown } | null;
    if (!body || typeof body.text !== 'string') return json({ ok: false, message: 'text 必须是字符串' }, 400);
    const raw = body.text.slice(0, 200_000);
    const detected = detect(raw);
    const parsed = detected.nodes.length > 0 ? detected.nodes : parseText(detected.text || raw);
    const isUriLike = detected.fmt === 'uri-list' || detected.fmt === 'base64' || detected.fmt === 'unknown';
    const source = detected.fmt === 'base64' && detected.text ? detected.text : raw;
    const lines = isUriLike ? source.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : [];
    const invalid = isUriLike ? lines.filter((line) => parseText(line).length === 0) : [];
    return json({
      ok: true,
      format: detected.fmt,
      count: parsed.length,
      invalid: invalid.slice(0, 20),
      nodes: parsed.slice(0, 30).map((n) => ({
        tag: String(n.tag ?? ''),
        type: String(n.type ?? ''),
        server: String(n.server ?? ''),
        port: Number(n.server_port ?? 0),
      })),
    });
  }

  if (path === '/api/clients') {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    return json({ ok: true, items: CLIENTS });
  }

  if (path === '/api/nodes') {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const settingsNow = await getSettings(env.KV);
    const sources = await getSources(env.KV);
    const proxy = (env.FETCH_PROXY ?? '').trim() || (settingsNow.fetchProxy ?? '').trim() || null;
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
        server: String(n.server ?? ''),
        port: Number(n.server_port ?? 0),
        origin: String((n as { origin?: string }).origin ?? ''),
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
    const [sourceStatus, sources] = await Promise.all([listSourceStatus(env.KV), getSources(env.KV)]);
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

  if (path === '/api/configs' || path.startsWith('/api/configs/')) {
    if (path === '/api/configs/') path = '/api/configs';
    const id = path.startsWith('/api/configs/') ? path.split('/').pop() : undefined;
    return handleConfigs(request, env, id);
  }
  if (path === '/api/settings') {
    if (request.method === 'GET') return json({ ok: true, item: publicSettings(await getSettings(env.KV)) });
    if (request.method !== 'PUT') {
      return methodNotAllowed('GET, PUT');
    }
    if (request.method === 'PUT') {
      const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body) return json({ ok: false, message: 'body 必须是 JSON' }, 400);
      const mask = body.mask as { target?: unknown } | undefined;
      if (mask && typeof mask.target === 'string' && mask.target.trim()) {
        try {
          if (!(await assertPublicTarget(mask.target))) {
            return json({ ok: false, message: 'mask.target 只能是公网 http(s) 地址' }, 400);
          }
        } catch {
          return json({ ok: false, message: 'mask.target 不是合法 URL' }, 400);
        }
      }
      return json({ ok: true, item: publicSettings(await putSettings(env.KV, body)) });
    }
  }

  if (path === '/api/sources') {
    if (request.method === 'GET') return json({ ok: true, items: await getSources(env.KV) });
    if (request.method !== 'PUT') {
      return methodNotAllowed('GET, PUT');
    }
    if (request.method === 'PUT') {
      const body = (await request.json().catch(() => null)) as { sources?: unknown } | null;
      if (!body || !Array.isArray(body.sources)) return json({ ok: false, message: 'sources 必须是数组' }, 400);
      const sources = body.sources.filter((x): x is string => typeof x === 'string' && x.trim() !== '');
      return json({ ok: true, items: await putSources(env.KV, sources) });
    }
  }
  return null;
}
