import { getSettings, publicSettings, putSettings, getSources, putSources } from '../../../store/settings.ts';
import { assertPublicTarget } from '../../ssrf.ts';
import { pruneSourceStatus } from '../../status.ts';
import { json, methodNotAllowed } from '../../http.ts';
import type { Env } from '../../env.ts';

export async function handleSettings(request: Request, env: Env, path: string): Promise<Response | null> {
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
      const items = await putSources(env.KV, sources);
      await pruneSourceStatus(env.KV, items);
      return json({ ok: true, items });
    }
  }
  return null;

  return null;
}
