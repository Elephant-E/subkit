import { parse as parseYaml } from 'yaml';
import { build, MAX_NODES } from '../pipeline.ts';
import { textError } from './http.ts';
import { fetchSubscription } from '../fetch/subfetch.ts';
import { parseText } from '../parsers/index.ts';
import { detect } from '../fetch/detect.ts';
import type { ProxyNode } from '../parsers/types.ts';
import { ConfigNotFoundError, getConfig, type ConfigEntry, type ConfigKind } from '../store/configs.ts';
import type { Settings } from '../store/settings.ts';
import { DEFAULT_SINGBOX, DEFAULT_MIHOMO } from '../render/defaults.ts';
import { clientBlocks, renderClientTemplate, toSurge, toQuanX, toLoon, toSurfboard, toQuantumult } from '../render/clients.ts';
import { applyNaming } from '../render/naming.ts';
import { toUris } from '../render/to-uri.ts';
import { filterDisabled } from '../render/node-key.ts';
import type { Env } from './env.ts';
import type { KV } from '../store/kv.ts';
import { recordRequest, saveSourceStatus } from './status.ts';

const EXT: Record<Target, string> = {
  singbox: 'json', mihomo: 'yaml', base64: 'txt',
  surge: 'conf', quanx: 'conf', loon: 'conf',
  surfboard: 'conf', quantumult: 'conf',
};

const FILE_BASE: Partial<Record<Target, string>> = {
  surge: 'surge', quanx: 'quantumult-x', loon: 'loon',
  surfboard: 'surfboard', quantumult: 'quantumult',
};

const WILDCARD_DNS = /(nip\.io|xip\.io|sslip\.io|traefik\.me|localtest\.me)$/i;
const URI_RE = /^[a-z][a-z0-9+.-]*:\/\//i;
const MAX_SOURCES = 50;
const FETCH_CONCURRENCY = 6;

const CLASH_UA = /clash|mihomo|stash|verge|flclash|clashx|clashmi/i;
const SINGBOX_UA = /sing-?box|sfa|sfi|sfm|karing|hiddify/i;

const DNS_JSON = 'https://cloudflare-dns.com/dns-query';

const dnsCache = new Map<string, { private: boolean; ts: number }>();
const DNS_TTL = 10 * 60 * 1000;

async function resolvesPrivate(hostname: string): Promise<boolean> {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.includes(':')) return false;
  const hit = dnsCache.get(hostname);
  if (hit && Date.now() - hit.ts < DNS_TTL) return hit.private;
  try {
    const query = async (type: 'A' | 'AAAA') => {
      const res = await fetch(`${DNS_JSON}?name=${encodeURIComponent(hostname)}&type=${type}`, {
        headers: { accept: 'application/dns-json' },
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { Status?: number; Answer?: { data?: string }[] };
      return { status: data.Status ?? 0, answers: data.Answer ?? [] };
    };
    const [a, aaaa] = await Promise.all([query('A'), query('AAAA')]);
    if (!a && !aaaa) return false;
    const priv = [a, aaaa].some((r) => (r?.answers ?? []).some((x) => typeof x.data === 'string' && isPrivateHost(x.data)));
    if (!priv && a && a.status === 3 && (!aaaa || aaaa.status === 3)) {
      dnsCache.set(hostname, { private: true, ts: Date.now() });
      return true;
    }
    if (dnsCache.size > 500) {
      const oldest = [...dnsCache.entries()].sort((a, b) => a[1].ts - b[1].ts).slice(0, 200);
      for (const [k] of oldest) dnsCache.delete(k);
    }
    dnsCache.set(hostname, { private: priv, ts: Date.now() });
    return priv;
  } catch {
    return false;
  }
}

export async function assertPublicTarget(rawUrl: string): Promise<boolean> {
  try {
    const u = new URL(rawUrl);
    if (!/^https?:$/.test(u.protocol)) return false;
    if (isPrivateHost(u.hostname)) return false;
    if (await resolvesPrivate(u.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

export function maskPage(env: Env, url: URL): string {
  const name = env.SUB_NAME ?? 'subkit';
  return `<!doctype html><html><head><meta charset="utf-8"/><title>Welcome to nginx!</title>
<style>body{width:35em;margin:0 auto;font-family:Tahoma,Verdana,Arial,sans-serif}hr{color:#fff}</style></head>
<body><h1>Welcome to nginx!</h1>
<p>If you see this page, the nginx web server is successfully installed and working. Further configuration is required.</p>
<p>For online documentation and support please refer to <a href="http://nginx.org/">nginx.org</a>.</p>
<hr/><p><em>Thank you for using ${name}.</em></p></body></html>`;
}

export type Target = 'singbox' | 'mihomo' | 'base64' | 'surge' | 'quanx' | 'loon' | 'surfboard' | 'quantumult';

export function isPrivateHost(host: string): boolean {
  let h = host.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (h === 'localhost') return true;
  const mapped = /^::ffff:(?:(\d{1,3}(?:\.\d{1,3}){3})|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/.exec(h);
  if (mapped) {
    if (mapped[1]) {
      h = mapped[1];
    } else {
      const hi = parseInt(mapped[2], 16);
      const lo = parseInt(mapped[3], 16);
      h = `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
    }
  }
  const dec = /^(\d{8,10})$/.exec(h);
  if (dec) {
    const n = Number(dec[1]);
    if (n <= 0xffffffff) {
      h = `${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`;
    }
  }
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (WILDCARD_DNS.test(h)) return true;
  if (h.includes(':')) {
    if (h === '::1' || h === '::') return true;
    if (h.startsWith('64:ff9b:')) return true;
    if (h.startsWith('2002:')) return true;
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
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 192 && b === 0) return true;
  if (a === 192 && b === 0 && Number(m[3]) === 2) return true;
  if (a === 198 && b === 51 && Number(m[3]) === 100) return true;
  if (a === 203 && b === 0 && Number(m[3]) === 113) return true;
  if (a >= 240) return true;
  return false;
}

export function dedupeNodes(nodes: ProxyNode[]): ProxyNode[] {
  const seen = new Set<string>();
  const out: ProxyNode[] = [];
  for (const n of nodes) {
    const t = (n.transport as { type?: string; path?: string; service_name?: string } | undefined) ?? {};
    const key = [
      n.type, n.server, n.server_port,
      (n as { uuid?: string }).uuid ?? '',
      (n as { password?: string }).password ?? '',
      (n as { method?: string }).method ?? '',
      t.type ?? '', t.path ?? t.service_name ?? '',
      n.tls?.server_name ?? '',
      n.tls?.reality?.public_key ?? '',
    ].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(n);
  }
  return out;
}

const CACHE_TTL_MS = 120_000;
const CACHE_STALE_MS = 30 * 60_000;

async function cacheKey(url: string): Promise<string> {
  const data = new TextEncoder().encode(url);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(digest)).slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `subcache:${hex}`;
}

async function readCache(kv: KV | undefined, url: string): Promise<{ text: string; fmt: string; userinfo?: string | null; ts: number } | null> {
  if (!kv) return null;
  try {
    const raw = await kv.get(await cacheKey(url));
    return raw ? (JSON.parse(raw) as { text: string; fmt: string; userinfo?: string | null; ts: number }) : null;
  } catch {
    return null;
  }
}

async function writeCache(kv: KV | undefined, url: string, value: { text: string; fmt: string; userinfo?: string | null }): Promise<void> {
  if (!kv) return;
  try {
    await kv.put(await cacheKey(url), JSON.stringify({ ...value, ts: Date.now() }));
  } catch {
    /* 缓存失败不影响主流程 */
  }
}

export async function collectNodes(
  sources: string[],
  proxy?: string | null,
  kv?: KV,
  manual: string[] = [],
  noCache = false,
): Promise<{ nodes: ProxyNode[]; failed: string[]; detail: unknown[]; userinfo?: string | null; links: string[]; dropped: number }> {
  const nodes: ProxyNode[] = [];
  const links: string[] = [];
  const failed: string[] = [];
  const detail: unknown[] = [];
  let userinfo: string | null = null;

  for (const link of manual) {
    const parsedManual = parseText(link);
    if (parsedManual.length > 0) nodes.push(...parsedManual.map((n) => ({ ...n, origin: 'manual' })));
    else if (link.trim()) links.push(link.trim());
  }

  const remote: string[] = [];
  for (const src of sources) {
    if (/^https?:\/\//i.test(src)) {
      remote.push(src);
      continue;
    }
    nodes.push(...parseText(src).map((n) => ({ ...n, origin: 'inline' })));
    links.push(...src.split(/\r?\n/).map((x) => x.trim()).filter(Boolean));
  }

  // Workers 子请求与并发都有配额：限制源数量并做并发闸门
  const capped = remote.slice(0, MAX_SOURCES);
  if (remote.length > MAX_SOURCES) {
    for (const skipped of remote.slice(MAX_SOURCES)) {
      failed.push(skipped);
      detail.push({ url: skipped, error: `源数量超过上限 ${MAX_SOURCES}` });
    }
  }
  const results: { src: string; r: Awaited<ReturnType<typeof fetchSubscription>> }[] = [];
  for (let i = 0; i < capped.length; i += FETCH_CONCURRENCY) {
    const batch = capped.slice(i, i + FETCH_CONCURRENCY);
    const done = await Promise.all(
      batch.map(async (src) => {
        const cached = noCache ? null : await readCache(kv, src);
        if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
          const cachedDetect = detect(cached.text);
          const nodes = cachedDetect.nodes.length > 0 ? cachedDetect.nodes : parseText(cached.text);
          return {
            src,
            r: { ok: nodes.length > 0, fmt: cached.fmt, text: cached.text, nodes, status: 200, attempts: [], userinfo: cached.userinfo ?? null },
          } as { src: string; r: Awaited<ReturnType<typeof fetchSubscription>> };
        }
        const r = await fetchSubscription(src, { verbose: false, proxy });
        if (r.ok && r.text) await writeCache(kv, src, { text: r.text, fmt: r.fmt, userinfo: r.userinfo });
        if (!r.ok || r.text.length === 0) {
          const stale = cached && Date.now() - cached.ts < CACHE_STALE_MS ? cached : null;
          if (stale) {
            const staleDetect = detect(stale.text);
            const nodes = staleDetect.nodes.length > 0 ? staleDetect.nodes : parseText(stale.text);
            if (nodes.length > 0) {
              return {
                src,
                r: { ok: true, fmt: stale.fmt, text: stale.text, nodes, status: 200, attempts: r.attempts, userinfo: stale.userinfo ?? null },
              } as { src: string; r: Awaited<ReturnType<typeof fetchSubscription>> };
            }
          }
        }
        return { src, r };
      }),
    );
    results.push(...done);
  }

  for (const { src, r } of results) {
    if (!r.ok) {
      failed.push(src);
      detail.push({ url: src, attempts: r.attempts, error: r.error });
      await saveSourceStatus(kv, src, { nodes: 0, ok: false, error: r.error ?? 'fetch failed', userinfo: null });
      continue;
    }
    if (r.userinfo && !userinfo) userinfo = r.userinfo;
    const parsed = r.nodes.length > 0 ? r.nodes : parseText(r.text);
    if (parsed.length === 0) {
      failed.push(src);
      detail.push({ url: src, fmt: r.fmt, size: r.text.length, attempts: r.attempts });
      await saveSourceStatus(kv, src, { nodes: 0, ok: false, error: r.error ?? 'no nodes parsed', userinfo: r.userinfo });
      continue;
    }
    await saveSourceStatus(kv, src, { nodes: parsed.length, ok: true, userinfo: r.userinfo });
    let origin = src;
    try {
      origin = new URL(src).host;
    } catch {
      /* 保持原值 */
    }
    nodes.push(...parsed.map((n) => ({ ...n, origin })));
    if (r.fmt === 'uri-list' || r.fmt === 'base64') {
      links.push(...r.text.split(/\r?\n/).map((x) => x.trim()).filter((x) => x && URI_RE.test(x)));
    }
  }

  const unique = dedupeNodes(nodes);
  const dropped = Math.max(0, unique.length - MAX_NODES);
  return {
    nodes: unique.slice(0, MAX_NODES),
    failed,
    detail,
    userinfo,
    links: links.slice(0, MAX_NODES),
    dropped,
  };
}

const LABEL: Record<string, string> = {
  singbox: 'sing-box', mihomo: 'mihomo', surge: 'Surge', loon: 'Loon',
  quanx: 'Quantumult X', surfboard: 'Surfboard', quantumult: 'Quantumult', base64: '通用',
};

export function targetFromQuery(url: URL): Target | null {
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

export function targetFromUA(ua: string): Target | null {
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

export function b64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function userinfoOf(settings: Settings): string | null {
  const t = settings.traffic;
  if (!t || (!t.total && !t.used && !t.expire)) return null;
  const gb = 1024 * 1024 * 1024;
  const total = Math.round((t.total ?? 0) * gb);
  const used = Math.round((t.used ?? 0) * gb);
  const expire = t.expire ?? 0;
  return `upload=0; download=${used}; total=${total}; expire=${expire}`;
}

export async function notify(env: Env, text: string): Promise<void> {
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

export async function pickConfigByCore(
  env: Env,
  bound: { singboxConfigId?: string; mihomoConfigId?: string; bindings?: Record<string, string> },
  core: ConfigKind,
): Promise<ConfigEntry | null> {
  const id =
    bound.bindings?.[core] ??
    (core === 'mihomo' ? bound.mihomoConfigId : core === 'singbox' ? bound.singboxConfigId : undefined);
  if (!id) return null;
  const config = await getConfig(env.KV, id);
  if (!config) throw new ConfigNotFoundError('绑定的模板不存在');
  return config.core === core ? config : null;
}

export function buildInputFor(config: ConfigEntry | null, kind: ConfigKind, nodes: ProxyNode[], version?: string) {
  const core: 'singbox' | 'mihomo' = kind === 'mihomo' ? 'mihomo' : 'singbox';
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

export async function serveSubscription(
  env: Env,
  request: Request,
  url: URL,
  settings: Settings,
  sources: string[],
): Promise<Response> {
  const proxy = (env.FETCH_PROXY ?? '').trim() || (settings.fetchProxy ?? '').trim() || null;
  const { nodes, links, dropped } = await collectNodes(sources, proxy, env.KV, settings.manualNodes ?? []);
  const usable = filterDisabled(nodes, settings.disabledNodes);
  if (usable.length === 0) {
    await recordRequest({
      at: new Date().toISOString(),
      format: 'failed',
      token: url.searchParams.get('token') ? 'query' : 'path',
      nodes: 0,
      skipped: 0,
      ip: '',
      ua: (request.headers.get('user-agent') ?? '').slice(0, 60),
      ms: 0,
    }, env.KV);
    void notify(env, '#订阅失败\n没有解析到节点');
    return textError(422, 'no nodes');
  }

  const ua = request.headers.get('user-agent') ?? '';
  const explicit = targetFromQuery(url);
  const fromUA = targetFromUA(ua);
  const adaptive = !explicit;
  let target = explicit ?? fromUA ?? 'base64';
  // 自适应链接：目标客户端没绑模板时退回通用 base64，避免客户端直接报错
  if (adaptive && target !== 'base64' && !(await pickConfigByCore(env, settings, target))) {
    target = 'base64';
  }
  const named = applyNaming(usable, settings.naming ?? {});
  const group = settings.groupName || 'PROXY';

  const headers: Record<string, string> = {
    'profile-update-interval': String(env.SUB_UPDATE_INTERVAL ?? settings.updateInterval ?? 6),
    'profile-web-page-url': url.origin,
    'content-disposition': `attachment; filename*=utf-8''${encodeURIComponent(`${FILE_BASE[target] ?? env.SUB_NAME ?? 'subkit'}.${EXT[target]}`)}`,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  };
  // 外部只展示面板里手动配置的流量；各源真实用量在面板按源展示
  const info = userinfoOf(settings);
  if (info) headers['subscription-userinfo'] = info;
  if (dropped > 0) headers['x-subkit-truncated'] = String(dropped);

  headers['x-subkit-nodes'] = String(named.length);

  const started = Date.now();
  const logBase = {
    format: String(target),
    token: url.searchParams.get('token') ? 'query' : 'path',
    ip: '',
    ua: (request.headers.get('user-agent') ?? '').slice(0, 60),
  };

  if (target === 'base64') {
    headers['x-subkit-skipped'] = '0';
    const list = links.length > 0 ? links : toUris(named);
    if (list.length === 0) return textError(422, 'unsupported nodes for base64');
    headers['x-subkit-nodes'] = String(list.length);
    headers['x-subkit-skipped'] = String(Math.max(0, named.length - list.length));
    void notify(env, `#获取订阅\n格式 base64 · ${list.length} 节点`);
    await recordRequest({ ...logBase, at: new Date().toISOString(), nodes: list.length, skipped: Math.max(0, named.length - list.length), ms: Date.now() - started }, env.KV);
    return new Response(b64(list.join('\n')), { headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } });
  }

  if (target === 'surge' || target === 'quanx' || target === 'loon' || target === 'surfboard' || target === 'quantumult') {
    const builtin =
      target === 'surge' ? toSurge(named, group) :
      target === 'quanx' ? toQuanX(named, group) :
      target === 'loon' ? toLoon(named, group) :
      target === 'surfboard' ? toSurfboard(named, group) : toQuantumult(named, group);
    if (!builtin) return textError(422, 'unsupported nodes for ' + target);
    const tplConfig = await pickConfigByCore(env, settings, target);
    if (!tplConfig) {
      return textError(409, `未绑定 ${LABEL[target] ?? target} 模板：请到「模板」页新建该类型的模板并开启绑定`);
    }
    const blocks = clientBlocks(target, named, group);
    const text = renderClientTemplate(tplConfig.content, blocks);
    const ok = blocks.count;
    headers['x-subkit-nodes'] = String(ok);
    headers['x-subkit-skipped'] = String(named.length - ok);
    await recordRequest({ ...logBase, at: new Date().toISOString(), nodes: ok, skipped: named.length - ok, ms: Date.now() - started }, env.KV);
    void notify(env, `#获取订阅\n格式 ${target} · ${ok}/${named.length} 节点`);
    return new Response(text, { headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } });
  }

  const config = await pickConfigByCore(env, settings, target);
  if (!config) {
    return textError(409, `未绑定 ${LABEL[target] ?? target} 模板：请到「模板」页新建该类型的模板并开启绑定`);
  }
  const version = config.version || '1.15';
  headers['x-subkit-version'] = version;
  const out = await build(buildInputFor(config, target, named, version));
  await recordRequest({ ...logBase, at: new Date().toISOString(), nodes: out.written, skipped: Math.max(0, named.length - out.written), ms: Date.now() - started }, env.KV);
  headers['x-subkit-nodes'] = String(out.written);
  headers['x-subkit-skipped'] = String(Math.max(0, named.length - out.written));
  const body = target === 'mihomo' ? (out.yaml ?? '') : (out.json ?? '');
  void notify(env, `#获取订阅\n格式 ${target} · ${named.length} 节点`);
  return new Response(body, {
    headers: { ...headers, 'content-type': target === 'mihomo' ? 'text/yaml; charset=utf-8' : 'application/json; charset=utf-8' },
  });
}


