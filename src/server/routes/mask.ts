import { getSettings } from '../../store/settings.ts';
import { maskPage } from '../serve.ts';
import { assertPublicTarget } from '../ssrf.ts';
import { textError } from '../http.ts';
import type { Env } from '../env.ts';

export async function handleMask(request: Request, env: Env, url: URL, path: string): Promise<Response> {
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
