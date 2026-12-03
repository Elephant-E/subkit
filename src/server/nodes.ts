import { parseText } from '../parsers/index.ts';
import type { ProxyNode } from '../parsers/types.ts';
import { detect } from '../fetch/detect.ts';
import { MAX_NODES } from '../pipeline.ts';
import { fetchSubscription } from '../fetch/subfetch.ts';
import { saveSourceStatus } from './status.ts';
import { assertPublicTarget } from './ssrf.ts';
import type { KV } from '../store/kv.ts';

const URI_RE = /^[a-z][a-z0-9+.-]*:\/\//i;
const MAX_SOURCES = 50;
const FETCH_CONCURRENCY = 6;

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

/** 本地开发/测试可放行内网源（Workers 上不可达，默认关闭）。 */
let allowPrivateFlag = false;
export function setAllowPrivateSources(v: boolean): void {
  allowPrivateFlag = v;
}

function allowPrivateSources(): boolean {
  return allowPrivateFlag;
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
  const allowPrivate = allowPrivateSources();
  for (const src of sources) {
    if (!(await assertPublicTarget(src, { allowPrivate }))) {
      failed.push(src);
      detail.push({ source: src, error: 'blocked: 只允许公网 http(s) 订阅源' });
      await saveSourceStatus(kv, src, { nodes: 0, ok: false, error: 'blocked: 非公网地址' });
      continue;
    }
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
