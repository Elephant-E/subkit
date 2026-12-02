// 解析 Anubis（bot 防护）挑战页并求解 proof-of-work。
// 少部分机场用它对非浏览器 UA 做校验，直接 fetch 会拿到 HTML 挑战页。

export type AnubisChallenge = {
  challengeId: string;
  randomData: string;
  difficulty: number;
  algorithm: string;
};

export function parseChallenge(html: string): AnubisChallenge | null {
  const m = /id="anubis_challenge"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) return null;
  try {
    const data = JSON.parse(m[1]) as {
      rules?: { algorithm?: string; difficulty?: number };
      challenge?: { id?: string; randomData?: string; difficulty?: number };
    };
    const id = data.challenge?.id ?? '';
    const randomData = data.challenge?.randomData ?? '';
    if (!id || !randomData) return null;
    return {
      challengeId: id,
      randomData,
      difficulty: data.challenge?.difficulty ?? data.rules?.difficulty ?? 4,
      algorithm: data.rules?.algorithm ?? 'fast',
    };
  } catch {
    return null;
  }
}

import { sha256Hex } from './sha256.ts';

const MAX_SOLVE_MS = 3000;

export function solveChallenge(ch: AnubisChallenge, maxTries = 200_000): { nonce: number; hash: string } | null {
  if (ch.difficulty > 5) return null; // 太难的不在 Worker 里硬算
  const prefix = '0'.repeat(Math.max(1, Math.min(8, ch.difficulty)));
  const started = Date.now();
  for (let nonce = 0; nonce < maxTries; nonce += 1) {
    const hash = sha256Hex(`${ch.randomData}${nonce}`);
    if (hash.startsWith(prefix)) return { nonce, hash };
    if ((nonce & 0x3ff) === 0 && Date.now() - started > MAX_SOLVE_MS) return null;
  }
  return null;
}

export function cookieHeaderFrom(response: Response): string {
  const anyHeaders = response.headers as unknown as { getSetCookie?: () => string[] };
  const list = typeof anyHeaders.getSetCookie === 'function' ? anyHeaders.getSetCookie() : [];
  const raw = list.length > 0 ? list : (response.headers.get('set-cookie') ? [response.headers.get('set-cookie') as string] : []);
  return raw.map((c) => c.split(';')[0].trim()).filter(Boolean).join('; ');
}

export async function passChallenge(
  baseUrl: string,
  ch: AnubisChallenge,
  solution: { nonce: number; hash: string },
  cookies: string,
  ua: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const origin = new URL(baseUrl).origin;
  const redir = new URL(baseUrl).pathname + new URL(baseUrl).search;
  const url =
    `${origin}/.within.website/x/cmd/anubis/api/pass-challenge` +
    `?response=${encodeURIComponent(solution.hash)}&nonce=${solution.nonce}` +
    `&redir=${encodeURIComponent(redir)}&elapsedTime=${Math.max(1, solution.nonce)}`;
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': ua, ...(cookies ? { cookie: cookies } : {}) },
    redirect: 'manual',
  });
  const extra = cookieHeaderFrom(res);
  const merged = [cookies, extra].filter(Boolean).join('; ');
  return merged || null;
}
