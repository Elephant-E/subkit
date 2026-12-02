import type { Env } from './router.ts';

export const ADMIN_COOKIE = 'subkit_admin';

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function timingSafeEqual(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export async function adminHash(env: Env): Promise<string> {
  const token = (env.ADMIN_TOKEN ?? '').trim();
  return token ? sha256Hex(token) : '';
}

export function cookieOf(request: Request, name: string): string {
  const raw = request.headers.get('cookie') ?? '';
  for (const part of raw.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return '';
      }
    }
  }
  return '';
}

export async function adminOk(request: Request, env: Env): Promise<boolean> {
  const expected = await adminHash(env);
  if (!expected) return false;
  const cookie = cookieOf(request, ADMIN_COOKIE);
  return Boolean(cookie) && timingSafeEqual(cookie, expected);
}

export function adminCookie(value: string, url: URL): string {
  return `${ADMIN_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${url.protocol === 'https:' ? '; Secure' : ''}`;
}
