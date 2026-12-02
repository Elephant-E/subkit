import { parse as parseYaml } from 'yaml';
import type { KV } from './kv.ts';
import { newId, withLock } from './kv.ts';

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

export function validateYamlConfig(content: string): { ok: boolean; message?: string } {
  const text = content.trim();
  if (!text) return { ok: false, message: '内容为空' };
  try {
    const parsed = parseYaml(text);
    if (!parsed || typeof parsed !== 'object') return { ok: false, message: 'YAML 顶层必须是对象' };
    const obj = parsed as Record<string, unknown>;
    void obj;
    return { ok: true };
  } catch (err) {
    return { ok: false, message: `不是合法 YAML: ${(err as Error).message}` };
  }
}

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

export class ConfigNotFoundError extends Error {}

export async function saveConfig(
  kv: KV,
  input: { id?: string; name: string; core: 'singbox' | 'mihomo'; version?: string; content: string },
): Promise<ConfigEntry> {
  const now = new Date().toISOString();
  if (input.id) return withLock(`config:${input.id}`, () => writeConfig(kv, input, now));
  return withLock('config:new', () => writeConfig(kv, input, now));
}

async function writeConfig(kv: KV, input: { id?: string; name: string; core: 'singbox' | 'mihomo'; version?: string; content: string }, now: string): Promise<ConfigEntry> {
  const existing = input.id ? await getConfig(kv, input.id) : null;
  if (input.id && !existing) throw new ConfigNotFoundError('配置不存在');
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
  await writeIndex(kv, entry);
  return entry;
}

export async function getConfig(kv: KV, id: string): Promise<ConfigEntry | null> {
  const raw = await kv.get(`${PREFIX}${id}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ConfigEntry;
  } catch {
    return null;
  }
}

export type ConfigSummary = Omit<ConfigEntry, 'content'> & { size: number };

const INDEX_KEY = 'config-index';

async function readIndex(kv: KV): Promise<ConfigSummary[] | null> {
  const raw = await kv.get(INDEX_KEY);
  if (!raw) return null;
  try {
    const list = JSON.parse(raw) as ConfigSummary[];
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}

function summarize(entry: ConfigEntry): ConfigSummary {
  const { content, ...rest } = entry;
  return { ...rest, size: content ? content.length : 0 };
}

async function writeIndex(kv: KV, entry: ConfigEntry | null, removeId?: string): Promise<void> {
  await withLock(INDEX_KEY, async () => {
    const cur = (await readIndex(kv)) ?? [];
    const next = cur.filter((x) => x.id !== (entry?.id ?? removeId));
    if (entry) next.push(summarize(entry));
    next.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    await kv.put(INDEX_KEY, JSON.stringify(next));
  });
}

export async function listConfigs(kv: KV): Promise<ConfigSummary[]> {
  const indexed = await readIndex(kv);
  if (indexed) return indexed;

  // 索引缺失时回退全量扫描并及时重建
  const keys = await kv.list(PREFIX);
  const out: ConfigSummary[] = [];
  for (const k of keys) {
    const raw = await kv.get(k);
    if (!raw) continue;
    try {
      out.push(summarize(JSON.parse(raw) as ConfigEntry));
    } catch {
      out.push({ id: k.slice(PREFIX.length), name: '(损坏)', core: 'singbox', createdAt: '', updatedAt: '', size: 0 });
    }
  }
  out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  try {
    await kv.put(INDEX_KEY, JSON.stringify(out));
  } catch {
    /* 重建失败不影响读取 */
  }
  return out;
}

export async function deleteConfig(kv: KV, id: string): Promise<void> {
  await kv.delete(`${PREFIX}${id}`);
  await writeIndex(kv, null, id);
}
