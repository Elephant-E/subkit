import { handleConfigs } from '../configs.ts';
import { handleTools } from './tools.ts';
import { handleNodes } from './nodes.ts';
import { handleSettings } from './settings.ts';
import { json } from '../../http.ts';
import type { Env } from '../../env.ts';

/** 管理 API 分发（鉴权已在 router 完成）。 */
export async function handleApi(request: Request, env: Env, url: URL, path: string): Promise<Response | null> {
  const tools = await handleTools(request, env, url, path);
  if (tools) return tools;

  if (path === '/api/configs' || path.startsWith('/api/configs/')) {
    if (path === '/api/configs/') path = '/api/configs';
    const id = path.startsWith('/api/configs/') ? path.split('/').pop() : undefined;
    return handleConfigs(request, env, id);
  }

  const nodes = await handleNodes(request, env, url, path);
  if (nodes) return nodes;

  const settings = await handleSettings(request, env, path);
  if (settings) return settings;

  if (path.startsWith('/api/')) return json({ ok: false, message: 'not found' }, 404);
  return null;
}
