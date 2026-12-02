import { build } from '../../pipeline.ts';
import type { ConfigKind } from '../../store/configs.ts';
import { getConfig, validateConfig, validateYamlConfig, type ConfigEntry } from '../../store/configs.ts';
import { getSettings } from '../../store/settings.ts';
import { buildInputFor, collectNodes } from '../subscribe.ts';
import { json } from '../http.ts';
import type { Env } from '../env.ts';

export function splitSources(raw: string): string[] {
  return raw.split(/[\n\r]+/).map((s) => s.trim()).filter(Boolean);
}

export async function handleBuild(request: Request, env: Env): Promise<Response> {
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
  const settingsNow = await getSettings(env.KV);
  if (!effectiveId && !body.content) {
    const explicit = body.core;
    if (explicit === 'mihomo') effectiveId = settingsNow.mihomoConfigId ?? '';
    else if (explicit === 'singbox') effectiveId = settingsNow.singboxConfigId ?? '';
    else effectiveId = (settingsNow.singboxConfigId || settingsNow.mihomoConfigId || '') as string;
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
      version: (await getSettings(env.KV)).defaultVersion ?? '1.15',
      content: body.content,
      createdAt: '',
      updatedAt: '',
    };
  }

  const proxy = (env.FETCH_PROXY ?? '').trim() || (settingsNow.fetchProxy ?? '').trim() || null;
  const { nodes, failed, detail } = await collectNodes(splitSources(body.sources ?? ''), proxy, env.KV, settingsNow.manualNodes ?? []);
  if (nodes.length === 0) {
    const hint = (detail as { attempts?: { fmt?: string }[] }[]).some((d) =>
      (d.attempts ?? []).some((a) => String(a.fmt ?? '').startsWith('anubis')),
    )
      ? '订阅源有 bot 防护，请在后台配置 FETCH_PROXY 后重试'
      : '没有解析到任何节点';
    return json({ ok: false, message: hint, failedSources: failed, failedDetail: detail }, 400);
  }

  const settingsForBuild = settingsNow;
  const core: ConfigKind = config
    ? config.core
    : body.core === 'mihomo' ? 'mihomo' : 'singbox';
  const version = config?.version || settingsForBuild.defaultVersion || '1.15';
  let out;
  try {
    out = await build(buildInputFor(config, core, nodes, version));
  } catch (err) {
    return json({ ok: false, message: (err as Error).message, failedSources: failed }, 400);
  }

  const byType: Record<string, number> = {};
  for (const n of out.nodes) byType[n.type] = (byType[n.type] ?? 0) + 1;

  return json({
    ok: true,
    core: out.core,
    version: out.version ?? version,
    written: out.written,
    nodeCount: out.nodes.length,
    byType,
    preview: out.nodes.slice(0, 200).map((n) => ({ tag: n.tag, type: n.type, server: n.server })),
    failedSources: failed,
    output: core === 'mihomo' ? out.yaml : out.json,
  });
}
