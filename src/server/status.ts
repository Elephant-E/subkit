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

export async function listSourceStatus(kv: KV): Promise<SourceStatus[]> {
  try {
    const keys = await kv.list(SRC_PREFIX);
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

