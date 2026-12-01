import { handleRequest } from '../src/server/router.ts';
import { MemoryKV } from '../src/store/kv.ts';
import { UpstashKV } from '../src/store/upstash.ts';
import type { KV } from '../src/store/kv.ts';

const fallback = new MemoryKV();

function store(): KV {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return new UpstashKV(url, token);
  return fallback;
}

export default async function handler(req: any, res: any): Promise<void> {
  const proto = req.headers['x-forwarded-proto'] ?? 'https';
  const url = new URL(req.url, `${proto}://${req.headers.host ?? 'localhost'}`);
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);

  const request = new Request(url.toString(), {
    method: req.method,
    headers: req.headers as Record<string, string>,
    body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
  });

  const response = await handleRequest(request, { KV: store() });
  res.statusCode = response.status;
  response.headers.forEach((v, k) => res.setHeader(k, v));
  res.end(Buffer.from(await response.arrayBuffer()));
}
