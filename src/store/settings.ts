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

export async function putSettings(kv: KV, input: Partial<Settings>): Promise<Settings> {
  const cur = await getSettings(kv);
  const next: Settings = {
    enabled: input.enabled ?? cur.enabled,
    token: input.token ?? cur.token,
    guestToken: input.guestToken !== undefined ? input.guestToken : cur.guestToken,
    singboxConfigId: input.singboxConfigId !== undefined ? input.singboxConfigId : cur.singboxConfigId,
    mihomoConfigId: input.mihomoConfigId !== undefined ? input.mihomoConfigId : cur.mihomoConfigId,
    groupName: input.groupName ?? cur.groupName,
    mask: input.mask !== undefined ? input.mask : cur.mask,
    naming: input.naming !== undefined ? input.naming : cur.naming,
    traffic: input.traffic !== undefined ? input.traffic : cur.traffic,
    subapi: input.subapi !== undefined ? input.subapi : cur.subapi,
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
