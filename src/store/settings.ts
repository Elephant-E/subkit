import type { KV } from './kv.ts';
import { newId } from './presets.ts';

export type Settings = {
  enabled: boolean;
  token: string;
  guestToken?: string;
  singboxConfigId?: string;
  mihomoConfigId?: string;
  groupName?: string;
  mask?: { mode: 'off' | 'nginx' | 'redirect' | 'proxy'; target?: string };
  naming?: { emoji?: boolean; prefix?: boolean; sort?: boolean };
  traffic?: { total?: number; used?: number; expire?: number };
  subapi?: string;
};

const SETTINGS_KEY = 'settings';
const SOURCES_KEY = 'sources';

const DEFAULT_SETTINGS: Settings = { enabled: false, token: '' };

export async function getSettings(kv: KV): Promise<Settings> {
  const raw = await kv.get(SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Settings) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function str(v: unknown, max = 200): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t.length > max ? t.slice(0, max) : t;
}

function num(v: unknown): number | undefined {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 1e9) : undefined;
}

export async function putSettings(kv: KV, input: Partial<Settings>): Promise<Settings> {
  const cur = await getSettings(kv);
  const maskMode = ['off', 'nginx', 'redirect', 'proxy'].includes(String((input.mask as Settings['mask'])?.mode))
    ? ((input.mask ?? {}) as { mode?: string }).mode as 'off' | 'nginx' | 'redirect' | 'proxy'
    : cur.mask?.mode ?? 'off';
  const naming = (input.naming ?? {}) as Settings['naming'];
  const trafficIn = (input.traffic ?? {}) as Settings['traffic'];
  const next: Settings = {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : cur.enabled,
    token: str(input.token) ?? cur.token,
    guestToken: str(input.guestToken) ?? cur.guestToken,
    singboxConfigId: input.singboxConfigId !== undefined ? str(input.singboxConfigId) : cur.singboxConfigId,
    mihomoConfigId: input.mihomoConfigId !== undefined ? str(input.mihomoConfigId) : cur.mihomoConfigId,
    groupName: str(input.groupName, 60) ?? cur.groupName,
    mask: { mode: maskMode as 'off' | 'nginx' | 'redirect' | 'proxy', target: str((input.mask as Settings['mask'])?.target, 300) ?? cur.mask?.target ?? '' },
    naming: {
      emoji: typeof naming?.emoji === 'boolean' ? naming.emoji : cur.naming?.emoji ?? false,
      prefix: typeof naming?.prefix === 'boolean' ? naming.prefix : cur.naming?.prefix ?? false,
      sort: typeof naming?.sort === 'boolean' ? naming.sort : cur.naming?.sort ?? false,
    },
    traffic: {
      total: num(trafficIn?.total) ?? cur.traffic?.total ?? 0,
      used: num(trafficIn?.used) ?? cur.traffic?.used ?? 0,
      expire: num(trafficIn?.expire) ?? cur.traffic?.expire ?? 0,
    },
    subapi: str(input.subapi, 300) ?? cur.subapi,
  };
  if (next.enabled && !next.token) next.token = newId(12);
  if (next.enabled && !next.guestToken) next.guestToken = newId(10);
  await kv.put(SETTINGS_KEY, JSON.stringify(next));
  return next;
}

export async function getSources(kv: KV): Promise<string[]> {
  const raw = await kv.get(SOURCES_KEY);
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as { sources?: string[] };
    return Array.isArray(data.sources) ? data.sources : [];
  } catch {
    return [];
  }
}

export async function putSources(kv: KV, sources: string[]): Promise<string[]> {
  await kv.put(SOURCES_KEY, JSON.stringify({ sources }));
  return sources;
}
