import { parse as parseYaml } from 'yaml';
import { build } from '../pipeline.ts';
import { fetchSubscription, setFetchProxy } from '../fetch/subfetch.ts';
import { parseText } from '../parsers/index.ts';
import type { ProxyNode } from '../parsers/types.ts';
import type { KV } from '../store/kv.ts';
import { deleteConfig, getConfig, listConfigs, saveConfig, validateConfig, type ConfigEntry } from '../store/configs.ts';
import { getPreset, listPresets, newId, resolveShort, savePreset, saveShort, type PresetInput } from '../store/presets.ts';
import { renderUi } from './ui.ts';
import { getSettings, putSettings, getSources, putSources, type Settings } from '../store/settings.ts';
import { toSurge, toQuanX, toLoon, toSurfboard, toQuantumult, supportedCount } from '../render/clients.ts';
import { applyNaming } from '../render/naming.ts';
import { DEFAULT_SINGBOX, DEFAULT_MIHOMO } from '../render/defaults.ts';

export type Env = { KV: KV; ASSETS?: unknown; FETCH_PROXY?: string; ACCESS_TOKEN?: string; SUB_UPDATE_INTERVAL?: string; SUB_NAME?: string; ADMIN_TOKEN?: string; TG_TOKEN?: string; TG_ID?: string };

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' };

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data, null, 2), { status, headers: JSON_HEADERS });
}

function splitSources(raw: string): string[] {
  return raw.split(/[\n\r]+/).map((s) => s.trim()).filter(Boolean);
}

function dedupeNodes(nodes: ProxyNode[]): ProxyNode[] {
  const seen = new Set<string>();
  const out: ProxyNode[] = [];
  for (const n of nodes) {
    const key = `${n.type}|${n.server}|${n.server_port}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(n);
  }
  return out;
}

const URI_RE = /^[a-z][a-z0-9+.-]*:\/\//i;

async function collectNodes(
  sources: string[],
): Promise<{ nodes: ProxyNode[]; failed: string[]; detail: unknown[]; userinfo?: string | null; links: string[] }> {
  const nodes: ProxyNode[] = [];
  const links: string[] = [];
  const failed: string[] = [];
  const detail: unknown[] = [];
  let userinfo: string | null = null;

  const remote: string[] = [];
  for (const src of sources) {
    if (/^https?:\/\//i.test(src)) {
      remote.push(src);
      continue;
    }
    nodes.push(...parseText(src));
    links.push(...src.split(/\r?\n/).map((x) => x.trim()).filter(Boolean));
  }

  const results = await Promise.all(
    remote.map(async (src) => {
      const r = await fetchSubscription(src, { verbose: false });
      return { src, r };
    }),
  );

  for (const { src, r } of results) {
    if (!r.ok) {
      failed.push(src);
      detail.push({ url: src, attempts: r.attempts, error: r.error });
      continue;
    }
    if (r.userinfo && !userinfo) userinfo = r.userinfo;
    const parsed = r.nodes.length > 0 ? r.nodes : parseText(r.text);
    if (parsed.length === 0) {
      failed.push(src);
      detail.push({ url: src, fmt: r.fmt, size: r.text.length, attempts: r.attempts });
      continue;
    }
    nodes.push(...parsed);
    if (r.fmt === 'uri-list' || r.fmt === 'base64') {
      links.push(...r.text.split(/\r?\n/).map((x) => x.trim()).filter((x) => x && URI_RE.test(x)));
    }
  }

  return { nodes: dedupeNodes(nodes), failed, detail, userinfo, links };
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
  };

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
    const check = validateConfig(body.content);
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
  if (request.method === 'PUT' && id) {
    const existing = await getPreset(env.KV, id);
    if (!existing) return json({ ok: false, message: '不存在' }, 404);
    const body = (await request.json()) as Partial<PresetInput>;
    const configId = 'configId' in body ? (body.configId || undefined) : existing.configId;
    const config = configId ? await getConfig(env.KV, configId) : null;
    if (configId && !config) return json({ ok: false, message: '配置不存在' }, 400);
    const updated = {
      ...existing,
      name: body.name ?? existing.name,
      core: config ? config.core : 'singbox',
      version: config ? config.version : '1.15',
      sources: body.sources ?? existing.sources,
      configId,
      altConfigId: body.altConfigId ?? existing.altConfigId,
      groupName: body.groupName ?? existing.groupName,
    };
    await env.KV.put(`preset:${id}`, JSON.stringify(updated));
    return json({ ok: true, item: updated });
  }
  if (request.method === 'POST' && !id) {
    const body = (await request.json()) as Partial<PresetInput>;
    if (!body.name || !Array.isArray(body.sources)) {
      return json({ ok: false, message: 'name / sources 必填' }, 400);
    }
    const config = body.configId ? await getConfig(env.KV, body.configId) : null;
    if (body.configId && !config) return json({ ok: false, message: '配置不存在' }, 404);
    const code = newId(6);
    const preset = await savePreset(env.KV, {
      name: body.name,
      core: config ? config.core : 'singbox',
      version: config ? config.version : '1.15',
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

async function pickConfigByCore(
  env: Env,
  bound: { singboxConfigId?: string; mihomoConfigId?: string },
  core: 'singbox' | 'mihomo',
): Promise<ConfigEntry | null> {
  const id = core === 'mihomo' ? bound.mihomoConfigId : bound.singboxConfigId;
  if (!id) return null;
  const config = await getConfig(env.KV, id);
  return config && config.core === core ? config : null;
}

function buildInputFor(config: ConfigEntry | null, core: 'singbox' | 'mihomo', nodes: ProxyNode[], version?: string) {
  const tpl = config ? config.content : null;
  return {
    core,
    version: config?.version || version || '1.15',
    nodes,
    singboxTemplate:
      core === 'singbox'
        ? tpl
          ? (JSON.parse(tpl) as Record<string, unknown>)
          : DEFAULT_SINGBOX
        : undefined,
    mihomoTemplate:
      core === 'mihomo'
        ? tpl
          ? (parseYaml(tpl) as never)
          : (DEFAULT_MIHOMO as never)
        : undefined,
  };
}

type Target = 'singbox' | 'mihomo' | 'base64' | 'surge' | 'quanx' | 'loon' | 'surfboard' | 'quantumult';

function targetFromQuery(url: URL): Target | null {
  const t = (url.searchParams.get('target') ?? '').toLowerCase();
  const map: Record<string, Target> = {
    clash: 'mihomo', mihomo: 'mihomo', 'clash.meta': 'mihomo',
    singbox: 'singbox', 'sing-box': 'singbox', sb: 'singbox',
    base64: 'base64', sub: 'base64', v2ray: 'base64',
    surge: 'surge', quanx: 'quanx', 'quantumult x': 'quanx', loon: 'loon',
    surfboard: 'surfboard', quantumult: 'quantumult',
    stash: 'mihomo', hiddify: 'singbox', karing: 'singbox',
    v2rayn: 'base64', shadowrocket: 'base64', nekobox: 'base64',
  };
  if (map[t]) return map[t];
  const flags: [string, Target][] = [
    ['clash', 'mihomo'], ['mihomo', 'mihomo'],
    ['singbox', 'singbox'], ['sb', 'singbox'],
    ['sub', 'base64'], ['b64', 'base64'], ['base64', 'base64'],
    ['surge', 'surge'], ['quanx', 'quanx'], ['loon', 'loon'],
    ['surfboard', 'surfboard'], ['surf', 'surfboard'],
    ['quantumult', 'quantumult'],
    ['stash', 'mihomo'], ['hiddify', 'singbox'], ['karing', 'singbox'],
    ['v2rayn', 'base64'], ['shadowrocket', 'base64'], ['nekobox', 'base64'],
  ];
  for (const [key, target] of flags) if (url.searchParams.has(key)) return target;
  return null;
}

function targetFromUA(ua: string): Target | null {
  if (CLASH_UA.test(ua)) return 'mihomo';
  if (SINGBOX_UA.test(ua)) return 'singbox';
  if (/surge/i.test(ua)) return 'surge';
  if (/surfboard/i.test(ua)) return 'surfboard';
  if (/quantumult\s*x|quanx/i.test(ua)) return 'quanx';
  if (/quantumult/i.test(ua)) return 'quantumult';
  if (/loon/i.test(ua)) return 'loon';
  if (/stash/i.test(ua)) return 'mihomo';
  if (/hiddify|karing/i.test(ua)) return 'singbox';
  if (/nekobox|v2ray|shadowrocket/i.test(ua)) return 'base64';
  return null;
}

function b64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function userinfoOf(settings: Settings): string | null {
  const t = settings.traffic;
  if (!t || (!t.total && !t.used && !t.expire)) return null;
  const gb = 1024 * 1024 * 1024;
  const total = Math.round((t.total ?? 0) * gb);
  const used = Math.round((t.used ?? 0) * gb);
  const expire = t.expire ?? 0;
  return `upload=0; download=${used}; total=${total}; expire=${expire}`;
}

async function notify(env: Env, text: string): Promise<void> {
  if (!env.TG_TOKEN || !env.TG_ID) return;
  try {
    await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TG_ID, text, parse_mode: 'HTML', disable_web_page_preview: true }),
    });
  } catch {
    /* ignore */
  }
}

const EXT: Record<Target, string> = {
  singbox: 'json', mihomo: 'yaml', base64: 'txt',
  surge: 'conf', quanx: 'conf', loon: 'conf',
  surfboard: 'conf', quantumult: 'conf',
};

async function serveSubscription(
  env: Env,
  request: Request,
  url: URL,
  settings: Settings,
  sources: string[],
): Promise<Response> {
  const { nodes, links, userinfo } = await collectNodes(sources);
  if (nodes.length === 0) {
    void notify(env, `#订阅失败 ${url.pathname}\n没有解析到节点`);
    return new Response('no nodes', { status: 422 });
  }

  const ua = request.headers.get('user-agent') ?? '';
  const target = targetFromQuery(url) ?? targetFromUA(ua) ?? 'singbox';
  const named = applyNaming(nodes, settings.naming ?? {});
  const group = settings.groupName || 'PROXY';

  const headers: Record<string, string> = {
    'profile-update-interval': String(env.SUB_UPDATE_INTERVAL ?? '12'),
    'profile-web-page-url': url.origin,
    'content-disposition': `attachment; filename*=utf-8''${encodeURIComponent(`${env.SUB_NAME ?? 'subkit'}.${EXT[target]}`)}`,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  };
  const info = userinfoOf(settings) ?? userinfo;
  if (info) headers['subscription-userinfo'] = info;

  if (settings.subapi && target !== 'base64') {
    const remote = await viaConverter(env, url, settings, target, request.headers.get('user-agent') ?? '');
    if (remote) return remote;
  }

  if (target === 'base64') {
    void notify(env, `#获取订阅 ${url.pathname}\n格式 base64 · ${named.length} 节点`);
    return new Response(b64(links.join('\n')), { headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } });
  }

  if (target === 'surge' || target === 'quanx' || target === 'loon' || target === 'surfboard' || target === 'quantumult') {
    const text =
      target === 'surge' ? toSurge(named, group) :
      target === 'quanx' ? toQuanX(named, group) :
      target === 'loon' ? toLoon(named, group) :
      target === 'surfboard' ? toSurfboard(named, group) : toQuantumult(named, group);
    if (!text) return new Response('unsupported nodes for ' + target, { status: 422 });
    const ok = supportedCount(target, named);
    headers['x-subkit-nodes'] = String(ok);
    headers['x-subkit-skipped'] = String(named.length - ok);
    void notify(env, `#获取订阅 ${url.pathname}\n格式 ${target} · ${ok}/${named.length} 节点`);
    return new Response(text, { headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } });
  }

  const config = await pickConfigByCore(env, settings, target);
  const out = await build(buildInputFor(config, target, named));
  const body = target === 'mihomo' ? (out.yaml ?? '') : (out.json ?? '');
  void notify(env, `#获取订阅 ${url.pathname}\n格式 ${target} · ${named.length} 节点`);
  return new Response(body, {
    headers: { ...headers, 'content-type': target === 'mihomo' ? 'text/yaml; charset=utf-8' : 'application/json; charset=utf-8' },
  });
}

async function viaConverter(
  env: Env,
  url: URL,
  settings: Settings,
  target: Target,
  ua: string,
): Promise<Response | null> {
  const base = (settings.subapi ?? '').replace(/\/$/, '');
  if (!base) return null;
  const map: Record<Target, string> = {
    singbox: 'singbox', mihomo: 'clash', surge: 'surge', quanx: 'quanx',
    loon: 'loon', surfboard: 'surfboard', quantumult: 'quanx', base64: 'mixed',
  };
  const raw = `${url.origin}/raw?token=${encodeURIComponent(settings.token)}`;
  const qs = new URLSearchParams({
    target: map[target],
    url: raw,
    insert: 'false',
    emoji: 'true',
    list: 'false',
    tfo: 'false',
    scv: 'true',
    fdn: 'false',
    sort: 'false',
    new_name: 'true',
  });
  try {
    const res = await fetch(`${base}/sub?${qs.toString()}`, { headers: { 'User-Agent': ua || 'subkit' } });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text.trim()) return null;
    return new Response(text, {
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'profile-update-interval': String(env.SUB_UPDATE_INTERVAL ?? '12'),
        'profile-web-page-url': url.origin,
      },
    });
  } catch {
    return null;
  }
}

async function buildByPreset(env: Env, presetId: string, request: Request, url: URL): Promise<Response> {
  const preset = await getPreset(env.KV, presetId);
  if (!preset) return new Response('not found', { status: 404 });
  const settings: Settings = {
    enabled: true,
    token: '',
    singboxConfigId: preset.core === 'singbox' ? preset.configId : undefined,
    mihomoConfigId: preset.core === 'mihomo' ? preset.configId : undefined,
  };
  return serveSubscription(env, request, url, settings, preset.sources);
}

const ADMIN_COOKIE = 'subkit_admin';

const hits = new Map<string, { n: number; ts: number }>();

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

function clientKey(request: Request, url: URL): string {
  const ip = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for') ?? 'local';
  return `${ip}|${url.pathname}`;
}

function cookieOf(request: Request, name: string): string {
  const raw = request.headers.get('cookie') ?? '';
  for (const part of raw.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return '';
}

function adminOk(request: Request, env: Env, url: URL): boolean {
  if (!env.ADMIN_TOKEN) return false;
  const token = url.searchParams.get('token') ?? '';
  if (token && token === env.ADMIN_TOKEN) return true;
  return cookieOf(request, ADMIN_COOKIE) === env.ADMIN_TOKEN;
}

function loginPage(): Response {
  const html = `<!doctype html><html><head><meta charset="utf-8"/><title>subkit</title>
<style>body{margin:0;height:100vh;display:grid;place-items:center;background:#0c0c0e;color:#f0f0f2;
font:13.5px -apple-system,"PingFang SC",sans-serif}form{display:flex;gap:8px}
input{background:#191a1d;border:1px solid #33343a;border-radius:7px;color:#f0f0f2;padding:7px 10px;outline:none}
input:focus{border-color:#2f4370}button{background:#f0f0f2;color:#0c0c0e;border:0;border-radius:7px;padding:7px 14px;font-weight:600;cursor:pointer}</style>
</head><body><form method="get" action="/admin">
<input name="token" type="password" placeholder="访问密码" autofocus/><button>进入</button></form></body></html>`;
  return new Response(html, { status: 401, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

async function route(request: Request, env: Env): Promise<Response> {
  setFetchProxy(env.FETCH_PROXY);
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === '/' || path === '/index.html') return new Response('not found', { status: 404 });

  if (path === '/admin' || path === '/admin/') {
    if (!env.ADMIN_TOKEN) {
      return new Response('ADMIN_TOKEN 未配置，管理页已禁用', { status: 503 });
    }
    if (!adminOk(request, env, url)) return loginPage();
    const headers: Record<string, string> = {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-frame-options': 'DENY',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    };
    if (env.ADMIN_TOKEN && url.searchParams.get('token')) {
      const secure = url.protocol === 'https:' ? '; Secure' : '';
      headers['set-cookie'] = `${ADMIN_COOKIE}=${encodeURIComponent(env.ADMIN_TOKEN)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secure}`;
    }
    return new Response(renderUi(), { headers });
  }
  if (path.startsWith('/api/') && !adminOk(request, env, url)) {
    return json({ ok: false, message: 'unauthorized' }, 401);
  }

  if (path === '/api/health') return json({ ok: true });

  if (path === '/api/configs' || path.startsWith('/api/configs/')) {
    const id = path.startsWith('/api/configs/') ? path.split('/').pop() : undefined;
    return handleConfigs(request, env, id);
  }
  if (path === '/api/build' && request.method === 'POST') return handleBuild(request, env);

  if (path === '/api/settings') {
    if (request.method === 'GET') return json({ ok: true, item: await getSettings(env.KV) });
    if (request.method === 'PUT') {
      const body = (await request.json()) as Record<string, unknown>;
      return json({ ok: true, item: await putSettings(env.KV, body) });
    }
  }

  if (path === '/api/sources') {
    if (request.method === 'GET') return json({ ok: true, items: await getSources(env.KV) });
    if (request.method === 'PUT') {
      const body = (await request.json()) as { sources?: string[] };
      return json({ ok: true, items: await putSources(env.KV, Array.isArray(body.sources) ? body.sources : []) });
    }
  }

  const settings = await getSettings(env.KV);
  const seg = path.replace(/^\/+|\/+$/g, '');
  const pathToken = seg && !seg.includes('/') && (seg === settings.token || (!!settings.guestToken && seg === settings.guestToken));
  const isSub = path === '/sub' || path === '/sub/';

  if (isSub || pathToken) {
    if (rateLimited(clientKey(request, url), 60)) return new Response('too many requests', { status: 429 });
    if (!settings.enabled) return new Response('subscription disabled', { status: 403 });
    const qToken = url.searchParams.get('token') ?? '';
    const allowed =
      !settings.token ||
      qToken === settings.token ||
      (!!settings.guestToken && qToken === settings.guestToken) ||
      pathToken;
    if (!allowed) return new Response('unauthorized', { status: 401 });
    return serveSubscription(env, request, url, settings, await getSources(env.KV));
  }

  if (path === '/raw') {
    if (rateLimited(clientKey(request, url), 30)) return new Response('too many requests', { status: 429 });
    const qToken = url.searchParams.get('token') ?? '';
    const valid = !!qToken && (qToken === settings.token || (!!settings.guestToken && qToken === settings.guestToken));
    if (!valid) return new Response('unauthorized', { status: 401 });
    const { links } = await collectNodes(await getSources(env.KV));
    return new Response(b64(links.join('\n')), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }

  if (path === '/api/presets' || path.startsWith('/api/presets/')) {
    const id = path.startsWith('/api/presets/') ? path.split('/').pop() : undefined;
    return handlePresets(request, env, id);
  }

  const sub = path.match(/^\/sub\/([a-z0-9]+)$/);
  const short = path.match(/^\/s\/([a-z0-9]+)$/);
  if (sub || short) {
    if (!settings.enabled) return new Response('subscription disabled', { status: 403 });
    if (sub) return buildByPreset(env, sub[1], request, url);
    const presetId = await resolveShort(env.KV, short![1]);
    if (!presetId) return new Response('not found', { status: 404 });
    return buildByPreset(env, presetId, request, url);
  }

  const mode = settings.mask?.mode ?? 'off';
  const target = settings.mask?.target ?? '';
  if (mode === 'redirect' && target) return Response.redirect(target, 302);
  if (mode === 'proxy' && target) {
    let allowed = false;
    try {
      const u = new URL(target);
      allowed = /^https?:$/.test(u.protocol) && !isPrivateHost(u.hostname);
    } catch {
      allowed = false;
    }
    if (!allowed) return new Response('bad target', { status: 502 });
    if (/\.\.|%2e%2e/i.test(path)) return new Response('bad path', { status: 400 });
    try {
      const upstream = await fetch(new URL(path + url.search, target.replace(/\/$/, '') + '/').toString(), {
        method: request.method === 'HEAD' ? 'HEAD' : 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
      });
      const buf = await upstream.arrayBuffer();
      if (buf.byteLength > 2 * 1024 * 1024) return new Response('too large', { status: 502 });
      return new Response(buf, {
        status: upstream.status,
        headers: { 'content-type': upstream.headers.get('content-type') ?? 'text/html; charset=utf-8' },
      });
    } catch {
      return new Response('bad gateway', { status: 502 });
    }
  }
  if (mode === 'nginx') return new Response(maskPage(env, url), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  return new Response('not found', { status: 404 });
}

function isPrivateHost(host: string): boolean {
  let h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h.startsWith('::ffff:')) h = h.slice(7);
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h.includes(':')) {
    if (h === '::1' || h === '::') return true;
    if (/^f[cd][0-9a-f]{2}:/.test(h)) return true;
    if (/^fe[89ab][0-9a-f]:/.test(h)) return true;
    return false;
  }
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function maskPage(env: Env, url: URL): string {
  const name = env.SUB_NAME ?? 'subkit';
  return `<!doctype html><html><head><meta charset="utf-8"/><title>Welcome to nginx!</title>
<style>body{width:35em;margin:0 auto;font-family:Tahoma,Verdana,Arial,sans-serif}hr{color:#fff}</style></head>
<body><h1>Welcome to nginx!</h1>
<p>If you see this page, the nginx web server is successfully installed and working. Further configuration is required.</p>
<p>For online documentation and support please refer to <a href="http://nginx.org/">nginx.org</a>.</p>
<hr/><p><em>Thank you for using ${name}.</em></p></body></html>`;
}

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
