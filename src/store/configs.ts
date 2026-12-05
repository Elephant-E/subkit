import { parse as parseYaml } from 'yaml';
import type { KV } from './kv.ts';
import { newId, withLock } from './kv.ts';

import { CLIENT_KINDS, isClientKind, type ClientKind } from '../shared/clients.ts';

export const CONFIG_KINDS = CLIENT_KINDS;
export type ConfigKind = ClientKind;
export const isConfigKind = isClientKind;

export type ConfigEntry = {
  id: string;
  name: string;
  core: ConfigKind;
  content: string;
  createdAt: string;
  updatedAt: string;
};

export type ConfigSummary = Omit<ConfigEntry, 'content'> & { size: number };

const PREFIX = 'config:';
const META_PREFIX = 'config-meta:';

export class ConfigNotFoundError extends Error {}

export function validateYamlConfig(content: string): { ok: boolean; message?: string } {
  const text = content.trim();
  if (!text) return { ok: false, message: '内容为空' };
  try {
    const parsed = parseYaml(text);
    if (!parsed || typeof parsed !== 'object') return { ok: false, message: 'YAML 顶层必须是对象' };
    return { ok: true };
  } catch (err) {
    return { ok: false, message: `不是合法 YAML: ${(err as Error).message}` };
  }
}

export function validateTextConfig(content: string): { ok: boolean; message?: string } {
  const text = content.trim();
  if (!text) return { ok: false, message: '内容为空' };
  if (text.length > 200_000) return { ok: false, message: '内容过大' };
  return { ok: true };
}

export function validateConfig(content: string): { ok: boolean; message?: string } {
  const text = content.trim();
  if (!text) return { ok: false, message: '内容为空' };
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object') return { ok: false, message: 'JSON 顶层必须是对象' };
    return { ok: true };
  } catch (err) {
    return { ok: false, message: `不是合法 JSON: ${(err as Error).message}` };
  }
}

function summarize(entry: ConfigEntry): ConfigSummary {
  const { content, ...rest } = entry;
  return { ...rest, size: content ? content.length : 0 };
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

async function writeConfig(
  kv: KV,
  input: { id?: string; name: string; core: ConfigKind; content: string },
  now: string,
): Promise<ConfigEntry> {
  const existing = input.id ? await getConfig(kv, input.id) : null;
  if (input.id && !existing) throw new ConfigNotFoundError('配置不存在');
  const entry: ConfigEntry = {
    id: existing?.id ?? newId(),
    name: input.name,
    core: input.core,
    content: input.content,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await kv.put(`${PREFIX}${entry.id}`, JSON.stringify(entry));
  await kv.put(`${META_PREFIX}${entry.id}`, JSON.stringify(summarize(entry)));
  return entry;
}

export async function saveConfig(
  kv: KV,
  input: { id?: string; name: string; core: ConfigKind; content: string },
): Promise<ConfigEntry> {
  const now = new Date().toISOString();
  if (input.id) return withLock(`config:${input.id}`, () => writeConfig(kv, input, now));
  return writeConfig(kv, input, now);
}

/** 按名称取模板（同一客户端类型内名称唯一）。 */
export async function findConfigByName(kv: KV, core: ConfigKind, name: string): Promise<ConfigEntry | null> {
  const target = name.trim().toLowerCase();
  if (!target) return null;
  const all = await listConfigs(kv);
  const hit = all.find((c) => c.core === core && c.name.trim().toLowerCase() === target);
  if (!hit) return null;
  return getConfig(kv, hit.id);
}

export async function deleteConfig(kv: KV, id: string): Promise<void> {
  await kv.delete(`${PREFIX}${id}`);
  await kv.delete(`${META_PREFIX}${id}`);
}

export async function listConfigs(kv: KV): Promise<ConfigSummary[]> {
  const keys = await kv.list(META_PREFIX);
  const out: ConfigSummary[] = [];
  for (const key of keys) {
    const raw = await kv.get(key);
    if (!raw) continue;
    try {
      out.push(JSON.parse(raw) as ConfigSummary);
    } catch {
      out.push({ id: key.slice(META_PREFIX.length), name: '(损坏)', core: 'singbox', createdAt: '', updatedAt: '', size: 0 });
    }
  }
  return out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}
