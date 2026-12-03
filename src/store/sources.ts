import type { KV } from './kv.ts';
import { withLock } from './kv.ts';

const SOURCES_KEY = 'sources';

export async function getSources(kv: KV): Promise<string[]> {
  const raw = await kv.get(SOURCES_KEY);
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as { sources?: string[] };
    if (!Array.isArray(data.sources)) return [];
    // 读取时也去重，历史重复项直接收敛
    return Array.from(new Set(data.sources.map((x) => String(x).trim()).filter(Boolean)));
  } catch {
    return [];
  }
}

export async function putSources(kv: KV, sources: string[]): Promise<string[]> {
  return withLock('sources', async () => {
    // 去空白 + 完全相同的链接只留一条，避免重复抓取
    const unique = Array.from(new Set(sources.map((s) => s.trim()).filter(Boolean)));
    await kv.put(SOURCES_KEY, JSON.stringify({ sources: unique }));
    return unique;
  });
}
