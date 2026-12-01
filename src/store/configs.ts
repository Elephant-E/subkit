import type { KV } from './kv.ts';
import { newId } from './presets.ts';

export type ConfigEntry = {
  id: string;
  name: string;
  core: 'singbox' | 'mihomo';
  version?: string;
  content: string;
  createdAt: string;
  updatedAt: string;
};

const PREFIX = 'config:';

export function validateConfig(content: string): { ok: boolean; message?: string } {
  const text = content.trim();
  if (!text) return { ok: false, message: '内容为空' };
  try {
    JSON.parse(text);
    return { ok: true };
  } catch (err) {
    return { ok: false, message: `不是合法 JSON: ${(err as Error).message}` };
  }
}

export async function saveConfig(
  kv: KV,
  input: { id?: string; name: string; core: 'singbox' | 'mihomo'; version?: string; content: string },
): Promise<ConfigEntry> {
  const now = new Date().toISOString();
  const existing = input.id ? await getConfig(kv, input.id) : null;
  const entry: ConfigEntry = {
    id: existing?.id ?? newId(),
    name: input.name,
    core: input.core,
    version: input.version,
    content: input.content,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await kv.put(`${PREFIX}${entry.id}`, JSON.stringify(entry));
  return entry;
}

export async function getConfig(kv: KV, id: string): Promise<ConfigEntry | null> {
  const raw = await kv.get(`${PREFIX}${id}`);
  return raw ? (JSON.parse(raw) as ConfigEntry) : null;
}

export async function listConfigs(kv: KV): Promise<ConfigEntry[]> {
  const keys = await kv.list(PREFIX);
  const out: ConfigEntry[] = [];
  for (const k of keys) {
    const raw = await kv.get(k);
    if (raw) out.push(JSON.parse(raw) as ConfigEntry);
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function deleteConfig(kv: KV, id: string): Promise<void> {
  await kv.delete(`${PREFIX}${id}`);
}
