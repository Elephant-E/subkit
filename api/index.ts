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
  const noBody = req.method === 'GET' || req.method === 'HEAD';
  const chunks: Buffer[] = [];
  if (!noBody) {
    try {
      let size = 0;
      for await (const chunk of req) {
        size += (chunk as Buffer).length;
        if (size > 2 * 1024 * 1024) {
          res.statusCode = 413;
          res.end('payload too large');
          return;
        }
        chunks.push(chunk as Buffer);
      }
    } catch {
      res.statusCode = 400;
      res.end('bad request body');
      return;
    }
  }

  const request = new Request(url.toString(), {
    method: req.method,
    headers: req.headers as Record<string, string>,
    body: !noBody && chunks.length > 0 ? Buffer.concat(chunks) : undefined,
  });

  const response = await handleRequest(request, {
    KV: store(),
    FETCH_PROXY: process.env.FETCH_PROXY,
    SUB_UPDATE_INTERVAL: process.env.SUB_UPDATE_INTERVAL,
    SUB_NAME: process.env.SUB_NAME,
    TG_TOKEN: process.env.TG_TOKEN,
    TG_ID: process.env.TG_ID,
    TRUST_PROXY: process.env.TRUST_PROXY,
    ADMIN_PATH: process.env.ADMIN_PATH,
    RATE_LIMIT_SUB: process.env.RATE_LIMIT_SUB,
    RATE_LIMIT_ADMIN: process.env.RATE_LIMIT_ADMIN,
    RATE_LIMIT_WINDOW: process.env.RATE_LIMIT_WINDOW,
    PANEL_SALT: process.env.PANEL_SALT,
  });
  res.statusCode = response.status;
  response.headers.forEach((v, k) => res.setHeader(k, v));
  res.end(Buffer.from(await response.arrayBuffer()));
}
