// subkit router
import { listSourceStatus } from './status.ts';
import { renderUi } from './ui/index.ts';
import { UI_CSS } from './ui/styles.ts';
import { UI_SCRIPT } from './ui/script.ts';
import type { Env } from './env.ts';
import { handleConfigs } from './routes/configs.ts';
import { getSettings, publicSettings, putSettings, getSources, putSources } from '../store/settings.ts';
import { assertPublicTarget, collectNodes, maskPage, serveSubscription, setAllowPrivateSources } from './subscribe.ts';
import { setDnsCheckEnabled } from './ssrf.ts';
import { CLIENTS } from '../shared/clients.ts';
import { detect } from '../fetch/detect.ts';
import { parseText } from '../parsers/index.ts';
import { formatConfigText, validateConfigText } from '../store/config-validate.ts';
import { isConfigKind } from '../store/configs.ts';
import { TEMPLATE_SKELETONS } from '../render/defaults.ts';
import { nodeKey } from '../render/node-key.ts';
import { supportedCount } from '../render/clients.ts';
import { json, methodNotAllowed, textError } from './http.ts';
import { ConfigNotFoundError } from '../store/configs.ts';
import { panelCookieValue, parseAdminPath, readCookie, timingSafeEqual } from './secure.ts';

const hits = new Map<string, { n: number; ts: number }>();
let trustProxy = false;

let limits = { sub: 60, admin: 10, windowMs: 60_000 };

function applyLimits(env: Env): void {
  const int = (v: string | undefined, d: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : d;
  };
  limits = {
    sub: int(env.RATE_LIMIT_SUB, 60),
    admin: int(env.RATE_LIMIT_ADMIN, 10),
    windowMs: int(env.RATE_LIMIT_WINDOW, 60) * 1000,
  };
}

function rateLimited(key: string, limit: number, windowMs = limits.windowMs): boolean {
  const now = Date.now();
  const cur = hits.get(key);
  if (!cur || now - cur.ts > windowMs) {
    if (hits.size > 5000) {
      const oldest = [...hits.entries()].sort((a, b) => a[1].ts - b[1].ts).slice(0, 1000);
      for (const [k] of oldest) hits.delete(k);
    }
    hits.set(key, { n: 1, ts: now });
    return false;
  }
  cur.n += 1;
  return cur.n > limit;
}

export function resetRateLimit(): void {
  hits.clear();
}

function clientIp(request: Request): string {
  // CF 边缘注入的头无法被客户端伪造；X-Forwarded-For 只在显式开启 TRUST_PROXY 时使用
  const cf = request.headers.get('cf-connecting-ip');
  if (cf) return cf.trim();
  if (trustProxy) {
    const real = request.headers.get('x-real-ip');
    if (real) return real.trim();
    const xff = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
    if (xff) return xff;
  }
  return 'local';
}

function tooMany(): Response {
  return new Response('too many requests', {
    status: 429,
    headers: { 'retry-after': '60', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });
}

function clientKey(request: Request, family: string): string {
  return `${clientIp(request)}|${family}`;
}

async function route(request: Request, env: Env): Promise<Response> {
  trustProxy = String(env.TRUST_PROXY ?? '') === '1';
  setAllowPrivateSources(String(env.ALLOW_PRIVATE_SOURCES ?? '') === '1');
  setDnsCheckEnabled(String(env.SSRF_DNS_CHECK ?? '1') !== '0');
  applyLimits(env);
  const url = new URL(request.url);
  let path = url.pathname;

  const adminSeg = parseAdminPath(env.ADMIN_PATH);
  const panelSalt = String(env.PANEL_SALT ?? '');
  const isAdmin = adminSeg !== '' && (path === '/' + adminSeg || path === '/' + adminSeg + '/');

  if (isAdmin) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed('GET, HEAD');
    const headers: Record<string, string> = {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-frame-options': 'DENY',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'set-cookie': `subkit_panel=${await panelCookieValue(adminSeg, panelSalt)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${url.protocol === 'https:' ? '; Secure' : ''}`,
    };
    headers['content-security-policy'] =
      "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
      "connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
    return new Response(renderUi(), { headers });
  }

  if (path === '/api/health') return json({ ok: true });

  if (path === '/app.css' || path === '/app.js') {
    const isCss = path.endsWith('.css');
    return new Response(isCss ? UI_CSS : UI_SCRIPT, {
      headers: {
        'content-type': isCss ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8',
        'cache-control': 'no-cache',
        'x-content-type-options': 'nosniff',
      },
    });
  }

  if (path.startsWith('/api/')) {
    // 未配置或非法 ADMIN_PATH 时管理接口整体关闭（fail-closed）
    if (!adminSeg) return json({ ok: false, message: 'ADMIN_PATH 未配置或不合法（需 3–32 位字母数字/下划线/短横线）' }, 503);
    const expected = await panelCookieValue(adminSeg, panelSalt);
    const got = readCookie(request.headers.get('cookie') ?? '', 'subkit_panel');
    if (!timingSafeEqual(got, expected)) {
      if (rateLimited(clientKey(request, 'admin'), limits.admin)) return tooMany();
      return json({ ok: false, message: 'unauthorized' }, 401);
    }
  }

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

  const settings = await getSettings(env.KV);
  const isSub = path === '/sub' || path === '/sub/';

  if (isSub) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return methodNotAllowed('GET, HEAD');
    }
    if (!settings.enabled) return textError(403, 'subscription disabled');
    const qToken = url.searchParams.get('token') ?? '';
    const allowed = !settings.token || qToken === settings.token;
    if (!allowed) return textError(401, 'unauthorized');
    if (rateLimited(clientKey(request, 'sub'), limits.sub)) {
      return tooMany();
    }
    return serveSubscription(env, request, url, settings, await getSources(env.KV));
  }

  if (path.startsWith('/api/')) {
    return json({ ok: false, message: 'not found' }, 404);
  }

  const maskSettings = await getSettings(env.KV);
  const mode = maskSettings.mask?.mode ?? 'off';
  const target = maskSettings.mask?.target ?? '';
  if (mode === 'redirect' && target) {
    if (!(await assertPublicTarget(target))) return textError(502, 'bad target');
    return Response.redirect(new URL(target).toString(), 302);
  }
  if (mode === 'proxy' && target) {
    if (!(await assertPublicTarget(target))) return textError(502, 'bad target');
    if (/\.\.|%2e%2e/i.test(path) || path.startsWith('//') || /:\/\//.test(path)) {
      return textError(400, 'bad path');
    }
    try {
      const targetUrl = new URL(target.replace(/\/$/, '') + '/');
      const reqUrl = new URL(path.replace(/^\/+/, '') + url.search, targetUrl);
      if (reqUrl.origin !== targetUrl.origin) return textError(400, 'bad path');
      const upstream = await fetch(reqUrl.toString(), {
        method: request.method === 'HEAD' ? 'HEAD' : 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
      });
      const buf = await upstream.arrayBuffer();
      if (buf.byteLength > 2 * 1024 * 1024) return textError(502, 'too large');
      const extra: Record<string, string> = {};
      const loc = upstream.headers.get('location');
      if (loc) extra.location = loc;
      return new Response(buf, {
        status: upstream.status,
        headers: {
          ...extra,
          'content-type': upstream.headers.get('content-type') ?? 'text/html; charset=utf-8',
          'content-security-policy': "sandbox; default-src 'none'; img-src *; style-src 'unsafe-inline'",
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        },
      });
    } catch {
      return textError(502, 'bad gateway');
    }
  }
  if (mode === 'nginx') {
    return new Response(maskPage(env), {
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
    });
  }
  return textError(404, 'not found');
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  try {
    return await route(request, env);
  } catch (err) {
    if (err instanceof ConfigNotFoundError) {
      return textError(404, 'configuration not found');
    }
    console.error('unhandled', err);
    return json({ ok: false, message: 'internal error' }, 500);
  }
}
