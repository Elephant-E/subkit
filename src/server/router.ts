import { parse as parseYaml } from 'yaml';
import { build } from '../pipeline.ts';
import { fetchSubscription, setFetchProxy } from '../fetch/subfetch.ts';
import { parseText } from '../parsers/index.ts';
import type { ProxyNode } from '../parsers/types.ts';
import type { KV } from '../store/kv.ts';
import { deleteConfig, getConfig, listConfigs, saveConfig, validateConfig, type ConfigEntry } from '../store/configs.ts';
import { getPreset, listPresets, newId, resolveShort, savePreset, saveShort, type PresetInput } from '../store/presets.ts';
import { renderUi } from './ui.ts';

export type Env = { KV: KV; ASSETS?: unknown; FETCH_PROXY?: string };

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' };

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data, null, 2), { status, headers: JSON_HEADERS });
}

function splitSources(raw: string): string[] {
  return raw.split(/[\n\r]+/).map((s) => s.trim()).filter(Boolean);
}

async function collectNodes(sources: string[]): Promise<{ nodes: ProxyNode[]; failed: string[]; detail: unknown[] }> {
  const nodes: ProxyNode[] = [];
  const failed: string[] = [];
  const detail: unknown[] = [];
  for (const src of sources) {
    if (!/^https?:\/\//i.test(src)) {
      nodes.push(...parseText(src));
      continue;
    }
    const r = await fetchSubscription(src, { verbose: false });
    if (!r.ok) {
      failed.push(src);
      detail.push({ url: src, attempts: r.attempts, error: r.error });
      continue;
    }
    if (r.nodes.length === 0 && parseText(r.text).length === 0) {
      failed.push(src);
      detail.push({ url: src, fmt: r.fmt, size: r.text.length, attempts: r.attempts });
      continue;
    }
    nodes.push(...(r.nodes.length > 0 ? r.nodes : parseText(r.text)));
  }
  return { nodes, failed, detail };
}

function templateOf(config: ConfigEntry): unknown {
  if (config.core === 'mihomo') return parseYaml(config.content);
  return JSON.parse(config.content);
}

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
    const body = (await request.json()) as Partial<ConfigEntry>;
    if (!body.name) return json({ ok: false, message: 'name 必填' }, 400);
    if (typeof body.content !== 'string') return json({ ok: false, message: 'content 必填' }, 400);
    const check = validateConfig(body.content);
    if (!check.ok && body.core !== 'mihomo') return json({ ok: false, message: check.message }, 400);
    const core = body.core === 'mihomo' ? 'mihomo' : 'singbox';
    const allowed = ['1.11', '1.12', '1.13', '1.14', '1.15'];
    const version = core === 'singbox' ? (allowed.includes(String(body.version)) ? String(body.version) : '1.15') : undefined;
    const item = await saveConfig(env.KV, {
      id,
      name: body.name,
      core,
      version,
      content: body.content,
    });
    return json({ ok: true, item });
  }
  return json({ ok: false, message: 'method not allowed' }, 405);
}

async function handleBuild(request: Request, env: Env): Promise<Response> {
  const body = (await request.json()) as {
    core?: 'singbox' | 'mihomo';
    configId?: string;
    content?: string;
    sources?: string;
    groupName?: string;
  };

  let config: ConfigEntry | null = null;
  if (body.configId) {
    config = await getConfig(env.KV, body.configId);
    if (!config) return json({ ok: false, message: '配置不存在' }, 404);
  } else if (body.content && body.content.trim()) {
    const check = validateConfig(body.content);
    if (!check.ok) return json({ ok: false, message: check.message }, 400);
    config = {
      id: 'inline',
      name: 'inline',
      core: body.core === 'mihomo' ? 'mihomo' : 'singbox',
      version: '',
      content: body.content,
      createdAt: '',
      updatedAt: '',
    };
  } else {
    return json({ ok: false, message: '还没有配置，请先新建或导入一份' }, 400);
  }

  const { nodes, failed, detail } = await collectNodes(splitSources(body.sources ?? ''));
  if (nodes.length === 0) return json({ ok: false, message: '没有解析到任何节点', failedSources: failed, failedDetail: detail }, 400);

  let out;
  try {
    out = await build({
      core: config.core,
      version: config.version || undefined,
      nodes,
      singboxTemplate: config.core === 'singbox' ? (JSON.parse(config.content) as Record<string, unknown>) : undefined,
      mihomoTemplate: config.core === 'mihomo' ? (parseYaml(config.content) as never) : undefined,
    });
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
    output: config.core === 'mihomo' ? out.yaml : out.json,
  });
}

async function handlePresets(request: Request, env: Env, id?: string): Promise<Response> {
  if (request.method === 'GET' && !id) return json({ ok: true, items: await listPresets(env.KV) });
  if (request.method === 'GET' && id) {
    const item = await getPreset(env.KV, id);
    return item ? json({ ok: true, item }) : json({ ok: false, message: '不存在' }, 404);
  }
  if (request.method === 'DELETE' && id) {
    await env.KV.delete(`preset:${id}`);
    return json({ ok: true });
  }
  if (request.method === 'POST' && !id) {
    const body = (await request.json()) as Partial<PresetInput>;
    if (!body.name || !Array.isArray(body.sources) || !body.configId) {
      return json({ ok: false, message: 'name / sources / configId 必填' }, 400);
    }
    const config = await getConfig(env.KV, body.configId);
    if (!config) return json({ ok: false, message: '配置不存在' }, 404);
    const code = newId(6);
    const preset = await savePreset(env.KV, {
      name: body.name,
      core: config.core,
      version: config.version,
      sources: body.sources,
      configId: body.configId,
      altConfigId: body.altConfigId,
      groupName: body.groupName,
      short: code,
    });
    await saveShort(env.KV, code, preset.id);
    return json({ ok: true, item: preset, short: code });
  }
  return json({ ok: false, message: 'method not allowed' }, 405);
}

const CLASH_UA = /clash|mihomo|stash|verge|flclash|clashx|clashmi/i;
const SINGBOX_UA = /sing-?box|sfa|sfi|sfm|karing|hiddify/i;

async function pickConfigByUA(env: Env, preset: { configId: string; altConfigId?: string }, request: Request): Promise<ConfigEntry | null> {
  const primary = await getConfig(env.KV, preset.configId);
  const alt = preset.altConfigId ? await getConfig(env.KV, preset.altConfigId) : null;
  const ua = request.headers.get('user-agent') ?? '';

  if (CLASH_UA.test(ua)) {
    if (primary?.core === 'mihomo') return primary;
    if (alt?.core === 'mihomo') return alt;
    return primary ?? alt;
  }
  if (SINGBOX_UA.test(ua)) {
    if (primary?.core === 'singbox') return primary;
    if (alt?.core === 'singbox') return alt;
    return primary ?? alt;
  }
  return primary ?? alt;
}

async function buildByPreset(env: Env, presetId: string, request: Request): Promise<Response> {
  const preset = await getPreset(env.KV, presetId);
  if (!preset) return new Response('not found', { status: 404 });
  const config = await pickConfigByUA(env, preset, request);
  if (!config) return new Response('config not found', { status: 404 });

  const { nodes } = await collectNodes(preset.sources);
  if (nodes.length === 0) return new Response('no nodes', { status: 422 });

  const out = await build({
    core: config.core,
    version: config.version || undefined,
    nodes,
    singboxTemplate: config.core === 'singbox' ? (JSON.parse(config.content) as Record<string, unknown>) : undefined,
    mihomoTemplate: config.core === 'mihomo' ? (parseYaml(config.content) as never) : undefined,
  });

  const bodyText = config.core === 'mihomo' ? (out.yaml ?? '') : (out.json ?? '');
  return new Response(bodyText, {
    headers: { 'content-type': config.core === 'mihomo' ? 'text/yaml; charset=utf-8' : 'application/json; charset=utf-8' },
  });
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  setFetchProxy(env.FETCH_PROXY);
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === '/' || path === '/index.html') {
    return new Response(renderUi(), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
  if (path === '/api/health') return json({ ok: true, time: new Date().toISOString() });

  if (path === '/api/configs' || path.startsWith('/api/configs/')) {
    const id = path.startsWith('/api/configs/') ? path.split('/').pop() : undefined;
    return handleConfigs(request, env, id);
  }
  if (path === '/api/build' && request.method === 'POST') return handleBuild(request, env);

  if (path === '/api/presets' || path.startsWith('/api/presets/')) {
    const id = path.startsWith('/api/presets/') ? path.split('/').pop() : undefined;
    return handlePresets(request, env, id);
  }

  const legacy = path.match(/^\/config\/(.+)$/);
  if (legacy) {
    const configId = url.searchParams.get('config');
    if (!configId) return json({ ok: false, message: '需要在 URL 上带 ?config=<配置ID>' }, 400);
    const raw = decodeURIComponent(legacy[1]);
    const config = await getConfig(env.KV, configId);
    if (!config) return json({ ok: false, message: '配置不存在' }, 404);
    const { nodes } = await collectNodes([raw]);
    const out = await build({
      core: config.core,
      version: config.version || undefined,
      nodes,
      singboxTemplate: config.core === 'singbox' ? (JSON.parse(config.content) as Record<string, unknown>) : undefined,
      mihomoTemplate: config.core === 'mihomo' ? (parseYaml(config.content) as never) : undefined,
    });
    return new Response(out.json ?? '', { headers: { 'content-type': 'application/json; charset=utf-8' } });
  }

  const sub = path.match(/^\/sub\/([a-z0-9]+)$/);
  if (sub) return buildByPreset(env, sub[1], request);

  const short = path.match(/^\/s\/([a-z0-9]+)$/);
  if (short) {
    const presetId = await resolveShort(env.KV, short[1]);
    if (!presetId) return new Response('not found', { status: 404 });
    return buildByPreset(env, presetId, request);
  }

  return new Response('not found', { status: 404 });
}
