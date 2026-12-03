// subkit router
import { renderUi } from './ui/index.ts';
import { UI_CSS } from './ui/styles.ts';
import { UI_SCRIPT } from './ui/script.ts';
import type { Env } from './env.ts';
import { getSettings, getSources } from '../store/settings.ts';
import { serveSubscription } from './serve.ts';
import { setAllowPrivateSources } from './nodes.ts';
import { setDnsCheckEnabled } from './ssrf.ts';
import { json, methodNotAllowed, textError } from './http.ts';
import { ConfigNotFoundError } from '../store/configs.ts';
import { panelCookieValue, parseAdminPath, readCookie, timingSafeEqual } from './secure.ts';
import { adminLimit, applyLimits, clientKey, rateLimited, setTrustProxy, subLimit, tooMany } from './rate-limit.ts';
export { resetRateLimit } from './rate-limit.ts';
import { handleApi } from './routes/api/index.ts';
import { handleMask } from './routes/mask.ts';


async function route(request: Request, env: Env): Promise<Response> {
  setTrustProxy(String(env.TRUST_PROXY ?? '') === '1');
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
      // 只对鉴权失败计数，已登录的管理请求不受影响
      if (rateLimited(clientKey(request, 'admin'), adminLimit())) return tooMany();
      return json({ ok: false, message: 'unauthorized' }, 401);
    }
  }

  const apiResponse = await handleApi(request, env, url, path);
  if (apiResponse) return apiResponse;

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
    if (rateLimited(clientKey(request, 'sub'), subLimit())) {
      return tooMany();
    }
    return serveSubscription(env, request, url, settings, await getSources(env.KV));
  }

  if (path.startsWith('/api/')) {
    return json({ ok: false, message: 'not found' }, 404);
  }

  return handleMask(request, env, url, path);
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
