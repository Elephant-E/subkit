import type { KV } from '../store/kv.ts';
import {
  ConfigNotFoundError,
  deleteConfig,
  getConfig,
  listConfigs,
  saveConfig,
  validateConfig,
  validateYamlConfig,
  type ConfigEntry,
} from '../store/configs.ts';
import { renderUi } from './ui.ts';
import { getSettings, putSettings, getSources, putSources } from '../store/settings.ts';
import { ADMIN_COOKIE, adminOk, adminTokenOf, authEnabled, loginPage, setupAllowed, setupPage, setupKey, sha256Hex } from './auth.ts';
import { assertPublicTarget, b64, buildInputFor, collectNodes, maskPage, serveSubscription } from './subscribe.ts';
import { build } from '../pipeline.ts';
import { json, methodNotAllowed, textError } from './http.ts';

export type Env = { KV: KV; ASSETS?: unknown; FETCH_PROXY?: string; SUB_UPDATE_INTERVAL?: string; SUB_NAME?: string; ADMIN_TOKEN?: string; TG_TOKEN?: string; TG_ID?: string; TRUST_PROXY?: string; SETUP_KEY?: string };

function splitSources(raw: string): string[] {
  return raw.split(/[\n\r]+/).map((s) => s.trim()).filter(Boolean);
}


const URI_RE = /^[a-z][a-z0-9+.-]*:\/\//i;


async function handleConfigs(request: Request, env: Env, id?: string): Promise<Response> {
  if (request.method === 'GET' && !id) return json({ ok: true, items: await listConfigs(env.KV) });
  if (request.method === 'GET' && id) {
    const item = await getConfig(env.KV, id);
    return item ? json({ ok: true, item }) : json({ ok: false, message: '不存在' }, 404);
  }
  if (request.method === 'DELETE' && id) {
    await deleteConfig(env.KV, id);
    return json({ ok: true });
  }
  if ((request.method === 'POST' && !id) || (request.method === 'PUT' && id)) {
    const body = await request.json().catch(() => null) as Partial<ConfigEntry> | null;
    if (!body) return json({ ok: false, message: 'body 必须是 JSON' }, 400);
    if (!body.name) return json({ ok: false, message: 'name 必填' }, 400);
    if (typeof body.content !== 'string') return json({ ok: false, message: 'content 必须是字符串' }, 400);
    if (body.core !== undefined && body.core !== 'singbox' && body.core !== 'mihomo') {
      return json({ ok: false, message: 'core 只能是 singbox 或 mihomo' }, 400);
    }
    const check = body.core === 'mihomo' ? validateYamlConfig(body.content) : validateConfig(body.content);
    if (!check.ok) return json({ ok: false, message: check.message }, 400);
    const core = body.core === 'mihomo' ? 'mihomo' : 'singbox';
    const allowed = ['1.11', '1.12', '1.13', '1.14', '1.15'];
    const version = core === 'singbox' ? (allowed.includes(String(body.version)) ? String(body.version) : '1.15') : undefined;
    try {
      const item = await saveConfig(env.KV, {
        id,
        name: body.name,
        core,
        version,
        content: body.content,
      });
      return json({ ok: true, item });
    } catch (err) {
      if (err instanceof ConfigNotFoundError) return json({ ok: false, message: '配置不存在' }, 404);
      return json({ ok: false, message: (err as Error).message }, 409);
    }
  }
  return methodNotAllowed('GET, POST, PUT, DELETE');
}

async function handleBuild(request: Request, env: Env): Promise<Response> {
  const body = (await request.json().catch(() => null)) as {
    core?: 'singbox' | 'mihomo';
    configId?: string;
    content?: string;
    sources?: string;
  } | null;
  if (!body) return json({ ok: false, message: 'body 必须是 JSON' }, 400);
  if (body.core !== undefined && body.core !== 'singbox' && body.core !== 'mihomo') {
    return json({ ok: false, message: 'core 只能是 singbox 或 mihomo' }, 400);
  }
  if (body.content !== undefined && typeof body.content !== 'string') {
    return json({ ok: false, message: 'content 必须是字符串' }, 400);
  }
  if (body.sources !== undefined && typeof body.sources !== 'string') {
    return json({ ok: false, message: 'sources 必须是字符串' }, 400);
  }

  let config: ConfigEntry | null = null;
  let effectiveId = body.configId ?? '';
  if (!effectiveId && !body.content) {
    const settings = await getSettings(env.KV);
    effectiveId = (body.core === 'mihomo' ? settings.mihomoConfigId : settings.singboxConfigId) ?? '';
  }
  if (effectiveId) {
    config = await getConfig(env.KV, effectiveId);
    if (!config) return json({ ok: false, message: '配置不存在' }, 404);
  } else if (body.content && body.content.trim()) {
    const check = body.core === 'mihomo' ? validateYamlConfig(body.content) : validateConfig(body.content);
    if (!check.ok) return json({ ok: false, message: check.message }, 400);
    config = {
      id: 'inline',
      name: 'inline',
      core: body.core === 'mihomo' ? 'mihomo' : 'singbox',
      version: '1.15',
      content: body.content,
      createdAt: '',
      updatedAt: '',
    };
  }

  const { nodes, failed, detail } = await collectNodes(splitSources(body.sources ?? ''));
  if (nodes.length === 0) {
    return json({ ok: false, message: '没有解析到任何节点', failedSources: failed, failedDetail: detail }, 400);
  }

  const core = config ? config.core : body.core === 'mihomo' ? 'mihomo' : 'singbox';
  let out;
  try {
    out = await build(buildInputFor(config, core, nodes));
  } catch (err) {
    return json({ ok: false, message: (err as Error).message, failedSources: failed }, 400);
  }

  const byType: Record<string, number> = {};
  for (const n of out.nodes) byType[n.type] = (byType[n.type] ?? 0) + 1;

  return json({
    ok: true,
    core: out.core,
    version: out.version,
    nodeCount: out.nodes.length,
    byType,
    preview: out.nodes.slice(0, 200).map((n) => ({ tag: n.tag, type: n.type, server: n.server })),
    failedSources: failed,
    output: core === 'mihomo' ? out.yaml : out.json,
  });
}













const hits = new Map<string, { n: number; ts: number }>();
let trustProxy = false;

function rateLimited(key: string, limit: number, windowMs = 60_000): boolean {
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
  const url = new URL(request.url);
  let path = url.pathname;

  const settingsForAdmin = await getSettings(env.KV);
  const adminPath = (settingsForAdmin.adminPath || '').trim();
  const hasAdminToken = Boolean((env.ADMIN_TOKEN ?? '').trim() || (settingsForAdmin.adminTokenHash ?? '').trim());
  const needsSetup = !adminPath || !hasAdminToken;

  if (path === '/setup' || path === '/setup/') {
    if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed('GET, HEAD');
    const key = url.searchParams.get('key');
    if (!needsSetup || !setupAllowed(env, key)) return textError(404, 'not found');
    return setupPage('/api/setup', setupKey(env));
  }

  if (adminPath && (path === `/${adminPath}` || path === `/${adminPath}/`)) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return methodNotAllowed('GET, HEAD');
    }
    if (!hasAdminToken) return textError(404, 'not found');
    if (!(await adminOk(request, env, url, settingsForAdmin, true))) return loginPage(`/${adminPath}`);

    const expected = await adminTokenOf(env, settingsForAdmin);
    if (url.searchParams.get('token')) {
      const clean = new URL(url.toString());
      clean.searchParams.delete('token');
      return new Response(null, {
        status: 302,
        headers: {
          location: clean.pathname + (clean.search || ''),
          'set-cookie': `${ADMIN_COOKIE}=${encodeURIComponent(expected)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${url.protocol === 'https:' ? '; Secure' : ''}`,
          'cache-control': 'no-store',
        },
      });
    }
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

  if (path === '/api/setup') {
    if (request.method !== 'POST') return methodNotAllowed('POST');
    const current = await getSettings(env.KV);
    const ready = Boolean((current.adminPath ?? '').trim()) && Boolean(await adminTokenOf(env, current));
    if (ready) return json({ ok: false, message: '已初始化，请直接登录' }, 409);
    const body = (await request.json().catch(() => null)) as { token?: unknown; path?: unknown; key?: unknown } | null;
    if (!setupAllowed(env, typeof body?.key === 'string' ? body.key : null)) {
      return json({ ok: false, message: 'not found' }, 404);
    }
    const token = typeof body?.token === 'string' ? body.token.trim() : '';
    if (token.length < 4) return json({ ok: false, message: '口令至少 4 位' }, 400);
    const rawPath = typeof body?.path === 'string' ? body.path.trim() : '';
    const cleanedPath = rawPath.replace(/[^A-Za-z0-9_-]/g, '');
    const finalPath = cleanedPath.length >= 2 ? cleanedPath : 'panel';
    const hash = await sha256Hex(token);
    await putSettings(env.KV, { adminTokenHash: hash, adminPath: finalPath });
    return new Response(JSON.stringify({ ok: true, path: '/' + finalPath }), {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'set-cookie': `${ADMIN_COOKIE}=${encodeURIComponent(hash)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${url.protocol === 'https:' ? '; Secure' : ''}`,
        'cache-control': 'no-store',
      },
    });
  }

  if (path === '/api/health') return json({ ok: true });  if (path === '/api/health') return json({ ok: true });

  if (path.startsWith('/api/')) {
    const st = await getSettings(env.KV);
    if (authEnabled(env, st) && !(await adminOk(request, env, url, st))) {
      return json({ ok: false, message: 'unauthorized' }, 401);
    }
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
  const seg = path.replace(/^\/+|\/+$/g, '');
  const pathToken = seg && !seg.includes('/') && (seg === settings.token || (!!settings.guestToken && seg === settings.guestToken));
  const rootWithToken =
    (path === '/' || path === '') &&
    (() => {
      const t = url.searchParams.get('token') ?? '';
      if (!settings.token) return settings.enabled;
      return t === settings.token || (!!settings.guestToken && t === settings.guestToken);
    })();

  if (rootWithToken) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed('GET, HEAD');
    if (!settings.enabled) return textError(403, 'subscription disabled');
    if (rateLimited(clientKey(request, 'sub'), 60)) {
      return new Response('too many requests', {
        status: 429,
        headers: { 'retry-after': '60', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
      });
    }
    return serveSubscription(env, request, url, settings, await getSources(env.KV));
  }

  if (pathToken) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return methodNotAllowed('GET, HEAD');
    }
    if (!settings.enabled) return textError(403, 'subscription disabled');
    const qToken = url.searchParams.get('token') ?? '';
    const allowed =
      !settings.token ||
      qToken === settings.token ||
      (!!settings.guestToken && qToken === settings.guestToken) ||
      pathToken;
    if (!allowed) return textError(401, 'unauthorized');
    if (rateLimited(clientKey(request, 'sub'), 60)) {
      return new Response('too many requests', {
        status: 429,
        headers: { 'retry-after': '60', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
      });
    }
    return serveSubscription(env, request, url, settings, await getSources(env.KV));
  }

  if (path.startsWith('/api/')) {
    return json({ ok: false, message: 'not found' }, 404);
  }

  const mode = settings.mask?.mode ?? 'off';
  const target = settings.mask?.target ?? '';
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
    console.error('unhandled', err);
    return new Response(JSON.stringify({ ok: false, message: 'internal error' }), {
      status: 500,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
}
