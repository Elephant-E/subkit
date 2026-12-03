import type { Env } from './env.ts';

const hits = new Map<string, { n: number; ts: number }>();
let trustProxy = false;
export function setTrustProxy(v: boolean): void { trustProxy = v; }
export const adminLimit = () => limits.admin;
export const subLimit = () => limits.sub;

let limits = { sub: 60, admin: 10, windowMs: 60_000 };

export function applyLimits(env: Env): void {
  const int = (v: string | undefined, d: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : d;
  };
  limits = {
    sub: int(env.RATE_LIMIT_SUB, 60),
    admin: int(env.RATE_LIMIT_ADMIN, 10),
    windowMs: int(env.RATE_LIMIT_WINDOW, 60) * 1000,
  };
}

export function rateLimited(key: string, limit: number, windowMs = limits.windowMs): boolean {
  const now = Date.now();
  const cur = hits.get(key);
  if (!cur || now - cur.ts > windowMs) {
    if (hits.size > 5000) {
      const oldest = [...hits.entries()].sort((a, b) => a[1].ts - b[1].ts).slice(0, 1000);
      for (const [k] of oldest) hits.delete(k);
    }
    hits.set(key, { n: 1, ts: now });
    return false;
  }
  cur.n += 1;
  return cur.n > limit;
}

export function resetRateLimit(): void {
  hits.clear();
}

function clientIp(request: Request): string {
  // CF 边缘注入的头无法被客户端伪造；X-Forwarded-For 只在显式开启 TRUST_PROXY 时使用
  const cf = request.headers.get('cf-connecting-ip');
  if (cf) return cf.trim();
  if (trustProxy) {
    const real = request.headers.get('x-real-ip');
    if (real) return real.trim();
    const xff = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
    if (xff) return xff;
  }
  return 'local';
}

export function tooMany(): Response {
  return new Response('too many requests', {
    status: 429,
    headers: { 'retry-after': '60', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });
}

export function clientKey(request: Request, family: string): string {
  return `${clientIp(request)}|${family}`;
}
