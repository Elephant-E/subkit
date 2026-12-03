import { detect, USABLE } from './detect.ts';
import { cookieHeaderFrom, parseChallenge, passChallenge, solveChallenge } from './anubis.ts';
import type { ProxyNode } from '../parsers/types.ts';

export const CLIENT_UA = [
  'sing-box/1.11.0',
  'clash-verge/v2.0.0',
  'clash.meta',
  'v2rayN/6.31',
  'Shadowrocket/2.2.62',
];

export const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.5 Safari/605.1.15';

export type Attempt = { ua: string; status: number; size: number; fmt: string };

export type FetchResult = {
  ok: boolean;
  userinfo?: string | null;
  fmt: string;
  text: string;
  nodes: ProxyNode[];
  ua?: string;
  status?: number;
  attempts: Attempt[];
  error?: string;
};

const uaCache = new Map<string, string>();
function targetOf(url: string, proxy?: string | null): string {
  const prefix = proxy && proxy.trim() ? proxy.trim() : '';
  return prefix ? prefix + encodeURIComponent(url) : url;
}

export type FetchOptions = {
  proxy?: string | null;
  timeoutMs?: number;
  totalTimeoutMs?: number;
  retries?: number;
  uaList?: string[];
  verbose?: boolean;
};

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

export async function fetchSubscription(url: string, options: FetchOptions = {}): Promise<FetchResult> {
  const timeoutMs = options.timeoutMs ?? 30000;
  const retries = options.retries ?? 2;
  const verbose = options.verbose ?? false;
  const host = hostOf(url);
  const cached = uaCache.get(host);

  const sequence: string[] = [];
  for (const ua of [...(options.uaList ?? []), ...(cached ? [cached] : []), ...CLIENT_UA, BROWSER_UA]) {
    if (ua && !sequence.includes(ua)) sequence.push(ua);
  }

  const attempts: Attempt[] = [];
  let attemptedSolve = false;
  let lastError: string | undefined;
  const deadline = Date.now() + (options.totalTimeoutMs ?? Math.max(timeoutMs, 20000));

  const MAX_BODY = 8 * 1024 * 1024;

  for (const ua of sequence) {
    for (let i = 0; i < retries; i += 1) {
      if (Date.now() >= deadline) {
        lastError = lastError ?? 'total timeout';
        break;
      }
      const budget = Math.min(timeoutMs, Math.max(1, deadline - Date.now()));
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), budget);
      let resp: Response | undefined;
      let text: string | undefined;
      let userinfo: string | null = null;
      try {
        resp = await fetch(targetOf(url, options.proxy), {
          headers: { 'User-Agent': ua },
          signal: controller.signal,
          redirect: 'manual',
        });
        if (resp.status >= 300 && resp.status < 400) {
          lastError = `redirect blocked (${resp.status})`;
          break;
        }
        if (resp.status === 200) {
          const len = Number(resp.headers.get('content-length') ?? 0);
          if (len && len > MAX_BODY) {
            lastError = `body too large: ${len}`;
            break;
          }
          userinfo = resp.headers.get('subscription-userinfo');
          text = await resp.text();
          const bytes = new TextEncoder().encode(text).length;
          if (bytes > MAX_BODY) {
            lastError = `body too large: ${bytes}`;
            attempts.push({ ua, status: resp.status, size: bytes, fmt: 'too-large' });
            break;
          }
        }
      } catch (err) {
        const e = err as Error & { cause?: { code?: string; message?: string } };
        const cause = e.cause?.code ?? e.cause?.message ?? '';
        const map: Record<string, string> = {
          ENOTFOUND: '域名解析失败',
          EAI_AGAIN: 'DNS 暂时不可用',
          ECONNREFUSED: '连接被拒绝',
          ECONNRESET: '连接被重置',
          ETIMEDOUT: '连接超时',
          UND_ERR_CONNECT_TIMEOUT: '连接超时',
          CERT_HAS_EXPIRED: '证书已过期',
          UNABLE_TO_VERIFY_LEAF_SIGNATURE: '证书校验失败',
        };
        const hint = map[cause] ?? (cause || e.message);
        lastError = `网络错误：${hint}`;
        continue;
      } finally {
        clearTimeout(timer);
      }

      if (!resp) continue;
      if (resp.status !== 200) {
        attempts.push({ ua, status: resp.status, size: 0, fmt: `http-${resp.status}` });
        lastError = lastError ?? `HTTP ${resp.status}`;
        if (resp.status >= 500 && i + 1 < retries) {
          await new Promise((r) => setTimeout(r, 200 * (i + 1)));
          continue;
        }
        break;
      }
      if (text === undefined) continue;

      if (verbose) console.log(`  ${ua} -> ${resp.status} ${text.length}B`);
      const d = detect(text);
      attempts.push({ ua, status: resp.status, size: text.length, fmt: d.fmt });

      if (!USABLE.includes(d.fmt)) {
        const challenge = attemptedSolve ? null : parseChallenge(text);
        if (challenge) {
          attemptedSolve = true;
          const solution = solveChallenge(challenge);
          if (!solution) {
            attempts.push({ ua, status: 0, size: 0, fmt: `anubis-unsolved(d${challenge.difficulty})` });
            lastError = `订阅源启用了 bot 防护（Anubis，难度 ${challenge.difficulty}），请在「设置 → 抓取」里填代理地址后重试`;
            break;
          }
          if (solution) {
            const cookies = await passChallenge(url, challenge, solution, cookieHeaderFrom(resp), ua).catch((e: Error) => {
              attempts.push({ ua, status: 0, size: 0, fmt: `anubis-pass-error:${e.message.slice(0, 40)}` });
              return null;
            });
            if (!cookies) attempts.push({ ua, status: 0, size: 0, fmt: 'anubis-no-cookie' });
            if (cookies) {
              try {
                const retry = await fetch(targetOf(url, options.proxy), {
                  redirect: 'manual',
                  headers: { 'User-Agent': ua, cookie: cookies },
                  signal: AbortSignal.timeout(Math.min(timeoutMs, 15000)),
                });
                const retryText = await retry.text();
                const rd = detect(retryText);
                attempts.push({ ua, status: retry.status, size: retryText.length, fmt: `anubis->${rd.fmt}` });
                if (USABLE.includes(rd.fmt)) {
                  if (host) {
                    if (uaCache.size > 500) uaCache.clear();
                    uaCache.set(host, ua);
                  }
                  return {
                    ok: true, fmt: rd.fmt, text: rd.text, nodes: rd.nodes, ua,
                    status: retry.status, attempts,
                    userinfo: retry.headers.get('subscription-userinfo'),
                  };
                }
              } catch {
                /* 交给下一个 UA */
              }
            }
          }
        }
      }

      if (USABLE.includes(d.fmt)) {
        if (host) {
          if (uaCache.size > 500) uaCache.clear();
          uaCache.set(host, ua);
        }
        if (verbose) console.log(`fetch ok: ua=${ua} fmt=${d.fmt} ${text.length}B`);
        return { ok: true, fmt: d.fmt, text: d.text, nodes: d.nodes, ua, status: resp.status, attempts, userinfo };
      }
      break;
    }
  }

  if (verbose) {
    console.log('fetch failed:');
    for (const a of attempts) console.log(`  ua=${a.ua} status=${a.status} size=${a.size} fmt=${a.fmt}`);
    if (lastError) console.log(`  error=${lastError}`);
  }
  return { ok: false, fmt: 'unknown', text: '', nodes: [], attempts, error: lastError };
}
