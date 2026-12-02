import { newId, type KV } from '../store/kv.ts';
import { listSourceStatus, recentRequests } from './status.ts';
import { renderUi } from './ui.ts';
import type { Env } from './env.ts';
import { handleBuild } from './routes/build.ts';
import { handleConfigs } from './routes/configs.ts';
import { getSettings, putSettings, getSources, putSources } from '../store/settings.ts';
import { assertPublicTarget, collectNodes, maskPage, serveSubscription } from './subscribe.ts';
import { nodeKey } from '../render/node-key.ts';
import { supportedCount } from '../render/clients.ts';
import { build } from '../pipeline.ts';
import { json, methodNotAllowed, textError } from './http.ts';
import { ConfigNotFoundError } from '../store/configs.ts';
import { timingSafeEqual } from './auth.ts';
import { ADMIN_COOKIE, adminCookie, adminHash, adminOk, sha256Hex } from './auth.ts';




const URI_RE = /^[a-z][a-z0-9+.-]*:\/\//i;
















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
    if (hits.size > 5000) hits.clear();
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
  if (trustProxy) {
    const cf = request.headers.get('cf-connecting-ip');
    if (cf) return cf.trim();
    const real = request.headers.get('x-real-ip');
    if (real) return real.trim();
    const xff = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
    if (xff) return xff;
  }
  return 'local';
}

function clientKey(request: Request, family: string): string {
  return `${clientIp(request)}|${family}`;
}






async function route(request: Request, env: Env): Promise<Response> {
  trustProxy = String(env.TRUST_PROXY ?? '') === '1';
  applyLimits(env);
  const url = new URL(request.url);
  let path = url.pathname;

  const adminHashValue = await adminHash(env);
  const isRoot = path === '/' || path === '';

  if (isRoot && adminHashValue) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed('GET, HEAD');
    const input = url.searchParams.get('token') ?? '';
    if (input) {
      if (rateLimited(clientKey(request, 'admin'), limits.admin)) {
        return new Response('too many requests', {
          status: 429,
          headers: { 'retry-after': '60', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
        });
      }
      if (!timingSafeEqual(await sha256Hex(input), adminHashValue)) return textError(404, 'not found');
      const clean = new URL(url.toString());
      clean.searchParams.delete('token');
      return new Response(null, {
        status: 302,
        headers: {
          location: clean.pathname + (clean.search || ''),
          'set-cookie': adminCookie(adminHashValue, url),
          'cache-control': 'no-store',
        },
      });
    }
    if (await adminOk(request, env)) {
      const headers: Record<string, string> = {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-frame-options': 'DENY',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
      };
      const nonce = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
      headers['content-security-policy'] =
        `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; ` +
        "connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
      return new Response(renderUi(nonce), { headers });
    }
  }

  if (path === '/api/health') return json({ ok: true });

  if (path === '/api/nodes') {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const settingsNow = await getSettings(env.KV);
    const sources = await getSources(env.KV);
    const proxy = (env.FETCH_PROXY ?? '').trim() || (settingsNow.fetchProxy ?? '').trim() || null;
    const { nodes, failed } = await collectNodes(sources, proxy, env.KV, settingsNow.manualNodes ?? []);
    const disabled = new Set(settingsNow.disabledNodes ?? []);
    const items = nodes.map((n) => {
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
    const usable = nodes.filter((n) => !disabled.has(nodeKey(n)));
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
      logs: await recentRequests(env.KV, 40),
      sources: sources.length,
      enabled: settingsNow.enabled,
      updateInterval: settingsNow.updateInterval ?? 6,
    });
  }  if (path === '/api/health') return json({ ok: true });

  if (path === '/api/nodes') {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const settingsNow = await getSettings(env.KV);
    const sources = await getSources(env.KV);
    const proxy = (env.FETCH_PROXY ?? '').trim() || (settingsNow.fetchProxy ?? '').trim() || null;
    const { nodes, failed } = await collectNodes(sources, proxy, env.KV, settingsNow.manualNodes ?? []);
    const disabled = new Set(settingsNow.disabledNodes ?? []);
    const items = nodes.map((n) => {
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
    const usable = nodes.filter((n) => !disabled.has(nodeKey(n)));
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
      logs: await recentRequests(env.KV, 40),
      sources: sources.length,
      enabled: settingsNow.enabled,
      updateInterval: settingsNow.updateInterval ?? 6,
    });
  }

  if (path.startsWith('/api/') && !(await adminOk(request, env))) {
    return json({ ok: false, message: 'unauthorized' }, 401);
  }

  if (path === '/api/configs' || path.startsWith('/api/configs/')) {
    if (path === '/api/configs/') path = '/api/configs';
    const id = path.startsWith('/api/configs/') ? path.split('/').pop() : undefined;
    return handleConfigs(request, env, id);
  }
  if (path === '/api/build') {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    return handleBuild(request, env);
  }

  if (path === '/api/token') {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    const token = newId(12);
    const item = await putSettings(env.KV, { token, enabled: true });
    return json({ ok: true, token, item });
  }

  if (path === '/api/settings') {
    if (request.method === 'GET') return json({ ok: true, item: await getSettings(env.KV) });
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
      return json({ ok: true, item: await putSettings(env.KV, body) });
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
      return new Response('too many requests', {
        status: 429,
        headers: { 'retry-after': '60', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
      });
    }
    return serveSubscription(env, request, url, settings, await getSources(env.KV));
  }

  if (path === '/api/health')  if (path === '/api/health') return json({ ok: true });

  if (path === '/api/nodes') {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const settingsNow = await getSettings(env.KV);
    const sources = await getSources(env.KV);
    const proxy = (env.FETCH_PROXY ?? '').trim() || (settingsNow.fetchProxy ?? '').trim() || null;
    const { nodes, failed } = await collectNodes(sources, proxy, env.KV, settingsNow.manualNodes ?? []);
    const disabled = new Set(settingsNow.disabledNodes ?? []);
    const items = nodes.map((n) => {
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
    const usable = nodes.filter((n) => !disabled.has(nodeKey(n)));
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
      logs: await recentRequests(env.KV, 40),
      sources: sources.length,
      enabled: settingsNow.enabled,
      updateInterval: settingsNow.updateInterval ?? 6,
    });
  }  if (path === '/api/health') return json({ ok: true });

  if (path === '/api/nodes') {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const settingsNow = await getSettings(env.KV);
    const sources = await getSources(env.KV);
    const proxy = (env.FETCH_PROXY ?? '').trim() || (settingsNow.fetchProxy ?? '').trim() || null;
    const { nodes, failed } = await collectNodes(sources, proxy, env.KV, settingsNow.manualNodes ?? []);
    const disabled = new Set(settingsNow.disabledNodes ?? []);
    const items = nodes.map((n) => {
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
    const usable = nodes.filter((n) => !disabled.has(nodeKey(n)));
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
      logs: await recentRequests(env.KV, 40),
      sources: sources.length,
      enabled: settingsNow.enabled,
      updateInterval: settingsNow.updateInterval ?? 6,
    });
  }

  if (path.startsWith('/api/') && !(await adminOk(request, env))) {
    return json({ ok: false, message: 'unauthorized' }, 401);
  }

  if (path === '/api/configs' || path.startsWith('/api/configs/')) {
    if (path === '/api/configs/') path = '/api/configs';
    const id = path.startsWith('/api/configs/') ? path.split('/').pop() : undefined;
    return handleConfigs(request, env, id);
  }
  if (path === '/api/build') {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    return handleBuild(request, env);
  }

  if (path === '/api/token') {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    const token = newId(12);
    const item = await putSettings(env.KV, { token, enabled: true });
    return json({ ok: true, token, item });
  }

  if (path === '/api/settings') {
    if (request.method === 'GET') return json({ ok: true, item: await getSettings(env.KV) });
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
      return json({ ok: true, item: await putSettings(env.KV, body) });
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

  if (path.startsWith('/api/')) {
    return json({ ok: false, message: 'not found' }, 404);
  }

  const maskSettings = await getSettings(env.KV);
  const mode = maskSettings.mask?.mode ?? 'off';
  const target = maskSettings.mask?.target ?? '';
  if (mode === 'redirect' && target) {
    if (!(await assertPublicTarget(target))) return new Response('bad target', { status: 502 });
    return Response.redirect(new URL(target).toString(), 302);
  }
  if (mode === 'proxy' && target) {
    if (!(await assertPublicTarget(target))) return new Response('bad target', { status: 502 });
    if (/\.\.|%2e%2e/i.test(path) || path.startsWith('//') || /:\/\//.test(path)) {
      return new Response('bad path', { status: 400 });
    }
    try {
      const targetUrl = new URL(target.replace(/\/$/, '') + '/');
      const reqUrl = new URL(path.replace(/^\/+/, '') + url.search, targetUrl);
      if (reqUrl.origin !== targetUrl.origin) return new Response('bad path', { status: 400 });
      const upstream = await fetch(reqUrl.toString(), {
        method: request.method === 'HEAD' ? 'HEAD' : 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
      });
      const buf = await upstream.arrayBuffer();
      if (buf.byteLength > 2 * 1024 * 1024) return new Response('too large', { status: 502 });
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
      return new Response('bad gateway', { status: 502 });
    }
  }
  if (mode === 'nginx') {
    return new Response(maskPage(env, url), {
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
    });
  }
  return textError(404, 'not found');
}


const WILDCARD_DNS = /(nip\.io|xip\.io|sslip\.io|traefik\.me|localtest\.me)$/i;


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
