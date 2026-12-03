import { TEMPLATE_SKELETONS } from '../../../render/defaults.ts';
import { formatConfigText, validateConfigText } from '../../../store/config-validate.ts';
import { isConfigKind } from '../../../store/configs.ts';
import { fetchSubscription } from '../../../fetch/subfetch.ts';
import { checkTarget } from '../../ssrf.ts';
import { getSettings } from '../../../store/settings.ts';
import { importableUris, ingest } from '../../ingest.ts';
import { json, methodNotAllowed } from '../../http.ts';
import type { Env } from '../../env.ts';

export async function handleTools(request: Request, env: Env, url: URL, path: string): Promise<Response | null> {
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

  if (path === '/api/ua-log') {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const raw = await env.KV.get('diag:ua');
    return json({ ok: true, item: raw ? JSON.parse(raw) : null });
  }

  if (path === '/api/source-test') {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    const body = (await request.json().catch(() => null)) as { url?: unknown } | null;
    const target = typeof body?.url === 'string' ? body.url.trim() : '';
    if (!target) return json({ ok: false, message: 'url 必填' }, 400);
    const gate = await checkTarget(target);
    if (!gate.ok) return json({ ok: false, stage: 'target', message: gate.reason });
    const settings = await getSettings(env.KV);
    const proxy = (settings.fetchProxy ?? '').trim() || null;
    const result = await fetchSubscription(target, { proxy });
    return json({
      ok: result.ok,
      stage: result.ok ? 'done' : 'fetch',
      nodes: result.nodes.length,
      format: result.fmt,
      message: result.ok ? undefined : result.error ?? '抓取失败',
      attempts: result.attempts.slice(-4),
    });
  }

  if (path === '/api/parse') {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    const body = (await request.json().catch(() => null)) as { text?: unknown } | null;
    if (!body || typeof body.text !== 'string') return json({ ok: false, message: 'text 必须是字符串' }, 400);
    const result = ingest(body.text);
    const uris = importableUris(result.nodes);
    return json({
      ok: true,
      format: result.format,
      count: result.nodes.length,
      exported: uris.length,
      invalid: result.invalid.slice(0, 20),
      uris,
      nodes: result.nodes.slice(0, 30).map((n) => ({
        tag: String(n.tag ?? ''),
        type: String(n.type ?? ''),
        server: String(n.server ?? ''),
        port: Number(n.server_port ?? 0),
      })),
    });
  }

  return null;
}
