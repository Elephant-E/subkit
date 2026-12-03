import { TEMPLATE_SKELETONS } from '../../../render/defaults.ts';
import { formatConfigText, validateConfigText } from '../../../store/config-validate.ts';
import { isConfigKind } from '../../../store/configs.ts';
import { detect } from '../../../fetch/detect.ts';
import { fetchSubscription } from '../../../fetch/subfetch.ts';
import { checkTarget } from '../../ssrf.ts';
import { getSettings } from '../../../store/settings.ts';
import { parseText } from '../../../parsers/index.ts';
import { toUris } from '../../../render/to-uri.ts';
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

  if (path === '/api/extract') {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    const body = (await request.json().catch(() => null)) as { text?: unknown } | null;
    if (!body || typeof body.text !== 'string') return json({ ok: false, message: 'text 必须是字符串' }, 400);
    const raw = body.text.slice(0, 4 * 1024 * 1024);
    const detected = detect(raw);
    const nodes = detected.nodes.length > 0 ? detected.nodes : parseText(detected.text || raw);
    const uris = toUris(nodes);
    return json({ ok: true, format: detected.fmt, count: nodes.length, exported: uris.length, uris });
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

  return null;
}
