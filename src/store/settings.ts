import type { KV } from './kv.ts';
import { newId } from './presets.ts';

export type Settings = {
  enabled: boolean;
  token: string;
  singboxConfigId?: string;
  mihomoConfigId?: string;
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
    singboxConfigId: input.singboxConfigId !== undefined ? input.singboxConfigId : cur.singboxConfigId,
    mihomoConfigId: input.mihomoConfigId !== undefined ? input.mihomoConfigId : cur.mihomoConfigId,
  };
  if (next.enabled && !next.token) next.token = newId(12);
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
