/** SSRF 守卫：只允许公网 http(s) 目标；解析失败时按"不可用"处理。 */

const WILDCARD_DNS = /(nip\.io|xip\.io|sslip\.io|traefik\.me|localtest\.me)$/i;

function expandV6(host: string): number[] | null {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h.includes(':')) return null;
  const parts = h.split('::');
  if (parts.length > 2) return null;
  const head = parts[0] ? parts[0].split(':') : [];
  const tail = parts.length === 2 && parts[1] ? parts[1].split(':') : [];
  const missing = 8 - head.length - tail.length;
  if (missing < 0) return null;
  const groups = [...head, ...Array(parts.length === 2 ? missing : 0).fill('0'), ...tail];
  if (groups.length !== 8) return null;
  const nums = groups.map((g) => parseInt(g || '0', 16));
  if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 0xffff)) return null;
  return nums;
}

function isPrivateV6(host: string): boolean {
  const g = expandV6(host);
  if (!g) return false;
  const first = g[0];
  const allZero = g.every((n) => n === 0);
  if (allZero) return true;
  if (g.slice(0, 7).every((n) => n === 0) && g[7] === 1) return true;
  if ((first & 0xfe00) === 0xfc00) return true;
  if ((first & 0xffc0) === 0xfe80) return true;
  if ((first & 0xff00) === 0xff00) return true;
  if (first === 0x0064 && g[1] === 0xff9b) return true;
  if (first === 0x2002) return true;
  if (first === 0x2001 && g[1] === 0x0db8) return true;
  if (first === 0x0100 && g.slice(1, 4).every((n) => n === 0)) return true;
  return false;
}

export function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (WILDCARD_DNS.test(h)) return true;

  const mapped = /^::ffff:(?:(\d{1,3}(?:\.\d{1,3}){3})|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/.exec(h);
  if (mapped) {
    if (mapped[1]) return isPrivateHost(mapped[1]);
    const hi = parseInt(mapped[2], 16);
    const lo = parseInt(mapped[3], 16);
    return isPrivateHost(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }

  if (h.includes(':')) return isPrivateV6(h);

  const dec = /^(\d{8,10})$/.exec(h);
  if (dec) {
    const n = Number(dec[1]);
    if (n <= 0xffffffff) return isPrivateHost(`${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`);
  }

  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 240) return true;
  return false;
}

const dnsCache = new Map<string, { private: boolean; ts: number }>();
const DNS_TTL_MS = 5 * 60_000;

async function resolvesPrivate(host: string): Promise<boolean> {
  const hit = dnsCache.get(host);
  if (hit && Date.now() - hit.ts < DNS_TTL_MS) return hit.private;
  try {
    const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=A`, {
      headers: { accept: 'application/dns-json' },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return true;
    const data = (await res.json()) as { Answer?: Array<{ type: number; data: string }> };
    const answers = (data.Answer ?? []).filter((a) => a.type === 1 || a.type === 28);
    const verdict = answers.length === 0 ? true : answers.some((a) => isPrivateHost(a.data));
    if (dnsCache.size > 500) {
      const oldest = [...dnsCache.entries()].sort((a, b) => a[1].ts - b[1].ts).slice(0, 200);
      for (const [k] of oldest) dnsCache.delete(k);
    }
    dnsCache.set(host, { private: verdict, ts: Date.now() });
    return verdict;
  } catch {
    return true;
  }
}

export type SsrfOptions = { allowPrivate?: boolean };

/** 关闭 DNS 解析校验（仅本地/测试环境；字面量私网地址仍会被拦）。 */
let dnsCheckEnabled = true;
export function setDnsCheckEnabled(v: boolean): void {
  dnsCheckEnabled = v;
}

/** 只允许公网 http(s)；allowPrivate 仅用于本地开发/测试。 */
export async function assertPublicTarget(rawUrl: string, options: SsrfOptions = {}): Promise<boolean> {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(u.protocol)) return false;
  if (options.allowPrivate) return true;
  if (!u.hostname || isPrivateHost(u.hostname)) return false;
  if (!dnsCheckEnabled) return true;
  // IP 字面量已由 isPrivateHost 判定，无需再做 DNS 查询
  if (/^[\d.]+$/.test(u.hostname) || u.hostname.includes(':')) return true;
  return !(await resolvesPrivate(u.hostname));
}
