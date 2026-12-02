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
const logs: RequestLog[] = [];

export function recordRequest(entry: RequestLog): void {
  logs.unshift(entry);
  if (logs.length > MAX_LOGS) logs.length = MAX_LOGS;
}

export function recentRequests(limit = 30): RequestLog[] {
  return logs.slice(0, Math.max(1, Math.min(MAX_LOGS, limit)));
}
