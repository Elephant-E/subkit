import type { KV } from '../store/kv.ts';

export type Userinfo = {
  upload?: number;
  download?: number;
  total?: number;
  expire?: number;
};

const USERINFO_KEY = 'status:userinfo';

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

export async function saveUserinfo(kv: KV, raw: string | null | undefined): Promise<void> {
  const parsed = parseUserinfo(raw);
  if (!parsed) return;
  try {
    await kv.put(USERINFO_KEY, JSON.stringify({ ...parsed, updatedAt: new Date().toISOString(), raw }));
  } catch {
    /* 统计写入失败不影响订阅 */
  }
}

export async function readUserinfo(kv: KV): Promise<(Userinfo & { updatedAt?: string; raw?: string }) | null> {
  try {
    const raw = await kv.get(USERINFO_KEY);
    return raw ? (JSON.parse(raw) as Userinfo & { updatedAt?: string; raw?: string }) : null;
  } catch {
    return null;
  }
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

function srcKey(url: string): string {
  let host = url;
  try {
    const u = new URL(url);
    host = u.host + u.pathname;
  } catch {
    /* 保持原样 */
  }
  let hash = 0;
  for (let i = 0; i < url.length; i += 1) hash = (hash * 31 + url.charCodeAt(i)) >>> 0;
  return `${SRC_PREFIX}${hash.toString(36)}`;
}

export async function saveSourceStatus(
  kv: KV | undefined,
  url: string,
  value: { nodes: number; ok: boolean; error?: string; userinfo?: string | null },
): Promise<void> {
  if (!kv) return;
  const key = srcKey(url);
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

export type RequestLog = {
  at: string;
  format: string;
  token: string;
  nodes: number;
  skipped: number;
  ip: string;
  ua: string;
  ms: number;
};

const MAX_LOGS = 200;
const PERSIST_MAX = 60;
const PERSIST_INTERVAL_MS = 5000;
const LOGS_KEY = 'status:logs';
const logs: RequestLog[] = [];
let lastPersist = 0;
export const recordStats = { calls: 0, persisted: 0, lastError: '' };

export async function recordRequest(entry: RequestLog, kv?: KV): Promise<void> {
  recordStats.calls += 1;
  logs.unshift(entry);
  if (logs.length > MAX_LOGS) logs.length = MAX_LOGS;
  if (!kv) return;
  if (Date.now() - lastPersist < PERSIST_INTERVAL_MS) return;
  lastPersist = Date.now();
  try {
    await persist(kv, entry);
    recordStats.persisted += 1;
  } catch (err) {
    recordStats.lastError = (err as Error).message;
  }
}

async function persist(kv: KV, entry: RequestLog): Promise<void> {
  try {
    const raw = await kv.get(LOGS_KEY);
    let list: RequestLog[] = [];
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as RequestLog[];
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = [];
      }
    }
    list.unshift(entry);
    await kv.put(LOGS_KEY, JSON.stringify(list.slice(0, PERSIST_MAX)));
  } catch {
    /* 日志写入失败忽略 */
  }
}

export async function recentRequests(kv?: KV, limit = 30): Promise<RequestLog[]> {
  const capped = Math.max(1, Math.min(MAX_LOGS, limit));
  if (!kv) return logs.slice(0, capped);
  try {
    const raw = await kv.get(LOGS_KEY);
    const persisted = raw ? (JSON.parse(raw) as RequestLog[]) : [];
    const merged = [...logs, ...persisted].sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const seen = new Set<string>();
    const out: RequestLog[] = [];
    for (const item of merged) {
      const key = `${item.at}|${item.format}|${item.nodes}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
      if (out.length >= capped) break;
    }
    return out;
  } catch {
    return logs.slice(0, capped);
  }
}
