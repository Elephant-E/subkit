import type { KV } from './kv.ts';
import { newId, withLock } from './kv.ts';

export type Settings = {
  enabled: boolean;
  token: string;
  version?: number;
  bindings?: Record<string, string>;
  groupName?: string;
  mask?: { mode: 'off' | 'nginx' | 'redirect' | 'proxy'; target?: string };
  naming?: { emoji?: boolean; prefix?: boolean; sort?: boolean; rename?: string };
  traffic?: { total?: number; used?: number; expire?: number };
  fetchProxy?: string;
  updateInterval?: number;
  disabledNodes?: string[];
  manualNodes?: string[];
};

const SETTINGS_KEY = 'settings';

const DEFAULT_SETTINGS: Settings = { enabled: false, token: '' };

/** 对外返回：去掉内部用于 CAS 的 version 字段。 */
export function publicSettings(settings: Settings): Omit<Settings, 'version'> {
  const { version: _version, ...rest } = settings;
  return rest;
}

export async function getSettings(kv: KV): Promise<Settings> {
  const raw = await kv.get(SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Settings) };
  } catch {
    // 坏数据先备份，避免后续写入把原 token 永久覆盖
    try {
      const backupKey = `${SETTINGS_KEY}:corrupt`;
      if (!(await kv.get(backupKey))) await kv.put(backupKey, raw);
    } catch {
      /* 备份失败不阻断 */
    }
    return { ...DEFAULT_SETTINGS };
  }
}

function str(v: unknown, max = 200): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t.length > max ? t.slice(0, max) : t;
}

function httpUrl(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  if (!t) return '';
  try {
    const u = new URL(t);
    return /^https?:$/.test(u.protocol) ? t.slice(0, 300) : '';
  } catch {
    return '';
  }
}

function plain(v: unknown, max = 60): string | undefined {
  if (typeof v !== 'string') return undefined;
  return v.replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, max);
}

function num(v: unknown): number | undefined {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 1e10) : undefined;
}

function mergeBindings(
  cur: Record<string, string> | undefined,
  input: unknown,
): Record<string, string> | undefined {
  if (input === undefined) return cur;
  if (!input || typeof input !== 'object') return cur;
  const next: Record<string, string> = { ...(cur ?? {}) };
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (typeof v === 'string') {
      if (v) next[k] = v;
      else delete next[k];
    }
  }
  return next;
}

export async function putSettings(kv: KV, input: Partial<Settings>): Promise<Settings> {
  return withLock('settings', () => writeSettings(kv, input));
}

const RETRIES = 3;

async function writeSettings(kv: KV, input: Partial<Settings>): Promise<Settings> {
  for (let attempt = 0; attempt < RETRIES; attempt += 1) {
    const result = await mergeWrite(kv, input);
    if (result) return result;
  }
  throw new Error('设置写入冲突，请重试');
}

async function mergeWrite(kv: KV, input: Partial<Settings>): Promise<Settings | null> {
  const cur = await getSettings(kv);
  const maskMode = ['off', 'nginx', 'redirect', 'proxy'].includes(String((input.mask as Settings['mask'])?.mode))
    ? ((input.mask ?? {}) as { mode?: string }).mode as 'off' | 'nginx' | 'redirect' | 'proxy'
    : cur.mask?.mode ?? 'off';
  const namingIn = (input.naming ?? {}) as NonNullable<Settings['naming']>;
  const naming: Settings['naming'] = {
    emoji: typeof namingIn.emoji === 'boolean' ? namingIn.emoji : undefined,
    prefix: typeof namingIn.prefix === 'boolean' ? namingIn.prefix : undefined,
    sort: typeof namingIn.sort === 'boolean' ? namingIn.sort : undefined,
    rename: typeof namingIn.rename === 'string'
      ? namingIn.rename.slice(0, 8192).split(/\r?\n/).slice(0, 100).join('\n')
      : undefined,
  };
  const trafficIn = (input.traffic ?? {}) as Settings['traffic'];
  const next: Settings = {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : cur.enabled,
    token: str(input.token) ?? cur.token,
    bindings: mergeBindings(cur.bindings, input.bindings),
    groupName: plain(input.groupName, 60) ?? cur.groupName,
    mask: {
      mode: maskMode as 'off' | 'nginx' | 'redirect' | 'proxy',
      target: httpUrl((input.mask as Settings['mask'])?.target) ?? cur.mask?.target ?? '',
    },
    naming: {
      emoji: typeof naming?.emoji === 'boolean' ? naming.emoji : cur.naming?.emoji ?? false,
      prefix: typeof naming?.prefix === 'boolean' ? naming.prefix : cur.naming?.prefix ?? false,
      sort: typeof naming?.sort === 'boolean' ? naming.sort : cur.naming?.sort ?? false,
      rename: typeof naming?.rename === 'string' ? naming.rename : cur.naming?.rename ?? '',
    },
    traffic: {
      total: num(trafficIn?.total) ?? cur.traffic?.total ?? 0,
      used: num(trafficIn?.used) ?? cur.traffic?.used ?? 0,
      expire: num(trafficIn?.expire) ?? cur.traffic?.expire ?? 0,
    },
    manualNodes: Array.isArray(input.manualNodes)
      ? (input.manualNodes as unknown[]).filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length < 2000).slice(0, 500)
      : cur.manualNodes ?? [],
    disabledNodes: Array.isArray(input.disabledNodes)
      ? (input.disabledNodes as unknown[]).filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length < 300).slice(0, 5000)
      : cur.disabledNodes ?? [],
    updateInterval: (() => {
      const n = Number(input.updateInterval);
      if (!Number.isFinite(n) || n <= 0) return cur.updateInterval ?? 6;
      return Math.min(168, Math.max(1, Math.floor(n)));
    })(),
    fetchProxy: (() => {
      const raw = str(input.fetchProxy, 300);
      if (raw === undefined) return cur.fetchProxy ?? '';
      if (!raw) return '';
      return /^https?:\/\//i.test(raw) ? raw : cur.fetchProxy ?? '';
    })(),
  };
  if (next.enabled && !next.token) next.token = newId(12);

  next.version = (cur.version ?? 0) + 1;
  await kv.put(SETTINGS_KEY, JSON.stringify(next));

  // 读回校验：版本被别的实例改动则重试
  const back = await getSettings(kv);
  if (back.version !== next.version) return null;
  return next;
}

export { getSources, putSources } from './sources.ts';
