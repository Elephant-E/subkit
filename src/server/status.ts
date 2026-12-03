import type { KV } from '../store/kv.ts';

export type Userinfo = {
  upload?: number;
  download?: number;
  total?: number;
  expire?: number;
};


export function parseUserinfo(raw: string | null | undefined): Userinfo | null {
  if (!raw) return null;
  const out: Userinfo = {};
  for (const part of raw.split(';')) {
    const [k, v] = part.split('=').map((x) => x?.trim() ?? '');
    if (!k || v === undefined || v === '') continue;
    const n = Number(v);
    if (!Number.isFinite(n)) continue;
    if (k === 'upload') out.upload = n;
    else if (k === 'download') out.download = n;
    else if (k === 'total') out.total = n;
    else if (k === 'expire') out.expire = n;
  }
  return Object.keys(out).length > 0 ? out : null;
}

export type SourceStatus = {
  key: string;
  host: string;
  nodes: number;
  ok: boolean;
  error?: string;
  upload?: number;
  download?: number;
  total?: number;
  expire?: number;
  updatedAt: string;
};

const SRC_PREFIX = 'status:src:';

/** 源状态键：sha256 前 16 hex，避免 32 位哈希撞键。 */
async function srcKey(url: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url));
  const hex = Array.from(new Uint8Array(digest)).slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${SRC_PREFIX}${hex}`;
}

export async function saveSourceStatus(
  kv: KV | undefined,
  url: string,
  value: { nodes: number; ok: boolean; error?: string; userinfo?: string | null },
): Promise<void> {
  if (!kv) return;
  const key = await srcKey(url);
  let host = url;
  try {
    const u = new URL(url);
    host = u.host + u.pathname;
  } catch {
    /* 保持原样 */
  }
  const info = parseUserinfo(value.userinfo) ?? {};
  const record: SourceStatus = {
    key,
    host,
    nodes: value.nodes,
    ok: value.ok,
    error: value.error,
    ...info,
    updatedAt: new Date().toISOString(),
  };
  try {
    await kv.put(key, JSON.stringify(record));
  } catch {
    /* 忽略统计写入失败 */
  }
}

/** 删除已不在订阅源列表里的历史状态（换源/删源后不留幽灵条目）。 */
export async function pruneSourceStatus(kv: KV | undefined, urls: string[]): Promise<number> {
  if (!kv) return 0;
  const keep = new Set(await Promise.all(urls.map((u) => srcKey(u))));
  let removed = 0;
  try {
    for (const key of await kv.list(SRC_PREFIX)) {
      if (keep.has(key)) continue;
      await kv.delete(key);
      removed += 1;
    }
  } catch {
    /* 清理失败不影响主流程 */
  }
  return removed;
}

/** 传入 urls 时只返回这些源的状态，防止已删除源的历史条目混进面板。 */
export async function listSourceStatus(kv: KV, urls?: string[]): Promise<SourceStatus[]> {
  try {
    const keepSet = new Set(urls ? await Promise.all(urls.map((u) => srcKey(u))) : []);
    const all = await kv.list(SRC_PREFIX);
    const keys = urls ? all.filter((k) => keepSet.has(k)) : all;
    const out: SourceStatus[] = [];
    for (const key of keys) {
      const raw = await kv.get(key);
      if (!raw) continue;
      try {
        out.push(JSON.parse(raw) as SourceStatus);
      } catch {
        /* 跳过坏数据 */
      }
    }
    return out.sort((a, b) => a.host.localeCompare(b.host));
  } catch {
    return [];
  }
}

