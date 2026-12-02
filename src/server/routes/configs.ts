import {
  CONFIG_KINDS,
  ConfigNotFoundError,
  deleteConfig,
  getConfig,
  isConfigKind,
  listConfigs,
  saveConfig,
  validateTextConfig,
  validateConfig,
  validateYamlConfig,
  type ConfigEntry,
} from '../../store/configs.ts';
import { json, methodNotAllowed } from '../http.ts';
import { getSettings, putSettings } from '../../store/settings.ts';
import type { Env } from '../env.ts';

export async function handleConfigs(request: Request, env: Env, id?: string): Promise<Response> {
  if (request.method === 'GET' && !id) return json({ ok: true, items: await listConfigs(env.KV) });
  if (request.method === 'GET' && id) {
    const item = await getConfig(env.KV, id);
    return item ? json({ ok: true, item }) : json({ ok: false, message: '不存在' }, 404);
  }
  if (request.method === 'DELETE' && id) {
    if (!(await getConfig(env.KV, id))) return json({ ok: false, message: '不存在' }, 404);
    await deleteConfig(env.KV, id);
    // 同步解绑，避免订阅变成「模板不存在」的 404
    const settings = await getSettings(env.KV);
    const bound = Object.entries(settings.bindings ?? {}).filter(([, v]) => v === id).map(([k]) => k);
    if (bound.length > 0) {
      await putSettings(env.KV, { bindings: Object.fromEntries(bound.map((k) => [k, ''])) });
    }
    return json({ ok: true, unbound: bound });
  }
  if ((request.method === 'POST' && !id) || (request.method === 'PUT' && id)) {
    const body = await request.json().catch(() => null) as Partial<ConfigEntry> | null;
    if (!body) return json({ ok: false, message: 'body 必须是 JSON' }, 400);
    if (typeof body.name !== 'string' || !body.name.trim()) {
      return json({ ok: false, message: 'name 必填且必须是字符串' }, 400);
    }
    if (body.name.trim().length > 60) return json({ ok: false, message: 'name 最长 60 字符' }, 400);
    if (typeof body.content !== 'string') return json({ ok: false, message: 'content 必须是字符串' }, 400);
    if (body.core !== undefined && !isConfigKind(body.core)) {
      return json({ ok: false, message: 'core 只能是 ' + CONFIG_KINDS.join(' / ') }, 400);
    }
    const core = body.core ?? 'singbox';
    const check =
      core === 'mihomo' ? validateYamlConfig(body.content)
        : core === 'singbox' ? validateConfig(body.content)
          : validateTextConfig(body.content);
    if (!check.ok) return json({ ok: false, message: check.message }, 400);
    const allowed = ['1.11', '1.12', '1.13', '1.14', '1.15'];
    // 只有 sing-box 的版本会影响输出；其余类型不存版本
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
