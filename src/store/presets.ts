import type { KV } from './kv.ts';

export type PresetInput = {
  name: string;
  core: 'singbox' | 'mihomo';
  version?: string;
  sources: string[];
  configId: string;
  altConfigId?: string;
  groupName?: string;
  short?: string;
};

export type Preset = PresetInput & { id: string; createdAt: string };

const PREFIX = 'preset:';
const SHORT = 'short:';

export function newId(len = 8): string {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < len; i += 1) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export async function savePreset(kv: KV, input: PresetInput): Promise<Preset> {
  const preset: Preset = { ...input, id: newId(), createdAt: new Date().toISOString() };
  await kv.put(`${PREFIX}${preset.id}`, JSON.stringify(preset));
  return preset;
}

export async function getPreset(kv: KV, id: string): Promise<Preset | null> {
  const raw = await kv.get(`${PREFIX}${id}`);
  return raw ? (JSON.parse(raw) as Preset) : null;
}

export async function listPresets(kv: KV): Promise<Preset[]> {
  const keys = await kv.list(PREFIX);
  const out: Preset[] = [];
  for (const k of keys) {
    const raw = await kv.get(k);
    if (raw) out.push(JSON.parse(raw) as Preset);
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveShort(kv: KV, code: string, presetId: string): Promise<void> {
  await kv.put(`${SHORT}${code}`, presetId);
}

export async function resolveShort(kv: KV, code: string): Promise<string | null> {
  return kv.get(`${SHORT}${code}`);
}
