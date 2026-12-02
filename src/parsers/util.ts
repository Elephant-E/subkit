const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

let seq = 0;
export function genName(length = 8): string {
  if ((globalThis as { __SB_DET?: boolean }).__SB_DET) {
    seq += 1;
    return `det${String(seq).padStart(5, '0')}`.slice(0, length);
  }
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += ALNUM[Math.floor(Math.random() * ALNUM.length)];
  }
  return out;
}

export function unquote(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function firstPort(v: unknown): number | null {
  const head = String(v ?? '').split(/[,\/]/)[0].trim();
  const m = head.match(/^(\d{1,5})/);
  if (!m) return null;
  return parsePort(m[1]);
}

export function parsePort(v: unknown): number | null {
  const n = Number(String(v ?? '').trim());
  if (!Number.isInteger(n) || n < 1 || n > 65535) return null;
  return n;
}

export function b64Decode(input: string): string {
  const raw = unquote(String(input).trim()).replace(/-/g, '+').replace(/_/g, '/');
  let s = raw.replace(/[^A-Za-z0-9+/=]/g, '');
  const eq = s.indexOf('=');
  if (eq >= 0) {
    const head = s.slice(0, eq);
    s = head + '='.repeat((4 - (head.length % 4)) % 4);
  }
  const padded = s + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

export function parseQuery(query: string): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  const params = new URLSearchParams(query);
  const grouped: Record<string, string[]> = {};
  for (const [rawKey, v] of params) {
    if (v === '') continue;
    (grouped[rawKey] ??= []).push(v);
    const lower = rawKey.toLowerCase();
    if (lower !== rawKey && !(lower in grouped)) (grouped[lower] ??= []).push(v);
  }
  for (const [k, v] of Object.entries(grouped)) {
    out[k] = v.length > 1 ? v : v[0];
  }
  return out;
}

export function asString(v: string | string[] | undefined, fallback = ''): string {
  if (v === undefined) return fallback;
  return Array.isArray(v) ? v[v.length - 1] : v;
}

const PROTOCOL_ALIAS: Record<string, string> = {
  hy2: 'hysteria2',
  wireguard: 'wg',
  http2: 'http',
  socks5: 'socks',
};

export function getProtocol(uri: string): string | null {
  const m = uri.match(/^(.+?):\/\//);
  if (!m) return null;
  const raw = m[1].toLowerCase();
  return PROTOCOL_ALIAS[raw] ?? raw;
}

export function toInt(v: unknown, fallback = 0): number {
  const n = Number.parseInt(String(v ?? '').trim(), 10);
  return Number.isFinite(n) ? n : fallback;
}
