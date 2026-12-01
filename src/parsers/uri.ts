import type { UriParts } from './types.ts';

export function splitUri(uri: string): UriParts | null {
  const m = uri.match(/^([^:/?#]+):\/\/([^/?#]*)([^?#]*)(?:\?([^#]*))?(?:#([\s\S]*))?$/);
  if (!m) return null;
  return {
    scheme: m[1],
    netloc: m[2],
    path: m[3] ?? '',
    query: m[4] ?? '',
    fragment: m[5] ?? '',
  };
}

export function splitList(v: string | undefined, fallback = ''): string[] {
  const raw = v === undefined || v === '' ? fallback : v;
  const s = String(raw).replace(/^[{]+/, '').replace(/[}]+$/, '');
  return s.split(',');
}

export function firstInt(s: string): number {
  const m = s.match(/\d+/);
  if (!m) throw new Error(`no digit in ${s}`);
  return Number.parseInt(m[0], 10);
}

export function stripBrackets(s: string): string {
  return s.replace(/[[\]]/g, '');
}

export function mergePathIntoNetloc(parts: UriParts): string {
  return parts.path ? parts.netloc + parts.path : parts.netloc;
}
