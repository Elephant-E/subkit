import type { KV } from './kv.ts';
import { withLock } from './kv.ts';

const SOURCES_KEY = 'sources';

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
  return withLock('sources', async () => {
    await kv.put(SOURCES_KEY, JSON.stringify({ sources }));
    return sources;
  });
}
