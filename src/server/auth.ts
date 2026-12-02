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

export function authEnabled(env: Env, settings?: { adminTokenHash?: string }): boolean {
  return Boolean((env.ADMIN_TOKEN ?? '').trim() || (settings?.adminTokenHash ?? '').trim());
}

export async function adminTokenOf(env: Env, settings?: { adminTokenHash?: string }): Promise<string> {
  const fromEnv = (env.ADMIN_TOKEN ?? '').trim();
  if (fromEnv) return sha256Hex(fromEnv);
  return (settings?.adminTokenHash ?? '').trim();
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

export async function adminOk(
  request: Request,
  env: Env,
  url: URL,
  settings: { adminTokenHash?: string },
  allowQuery = false,
): Promise<boolean> {
  const expected = await adminTokenOf(env, settings);
  if (!expected) return false;
  const cookie = cookieOf(request, ADMIN_COOKIE);
  if (cookie && timingSafeEqual(cookie, expected)) return true;
  if (allowQuery) {
    const token = url.searchParams.get('token') ?? '';
    if (token && timingSafeEqual(await sha256Hex(token), expected)) return true;
  }
  return false;
}

export function loginPage(action = '/setup'): Response {
  const nonce = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const html = `<!doctype html><html><head><meta charset="utf-8"/><title>subkit</title>
<style nonce="${nonce}">body{margin:0;height:100vh;display:grid;place-items:center;background:#0c0c0e;color:#f0f0f2;
font:13.5px -apple-system,"PingFang SC",sans-serif}form{display:flex;gap:8px}
input{background:#191a1d;border:1px solid #33343a;border-radius:7px;color:#f0f0f2;padding:7px 10px;outline:none}
input:focus{border-color:#2f4370}button{background:#f0f0f2;color:#0c0c0e;border:0;border-radius:7px;padding:7px 14px;font-weight:600;cursor:pointer}</style>
</head><body><form method="get" action="${action}">
<input name="token" type="password" placeholder="访问密码" autofocus/><button>进入</button></form></body></html>`;
  return new Response(html, {
    status: 401,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': `default-src 'none'; style-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'`,
      'cache-control': 'no-store',
      'x-frame-options': 'DENY',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    },
  });
}

export function setupKey(env: Env): string {
  return (env.SETUP_KEY ?? '').trim() || (env.ADMIN_TOKEN ?? '').trim();
}

export function setupAllowed(env: Env, provided: string | null): boolean {
  const key = setupKey(env);
  if (!key) return false;
  return timingSafeEqual(provided ?? '', key);
}

export function setupPage(action: string, key: string): Response {
  const nonce = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const html = `<!doctype html><html><head><meta charset="utf-8"/><title>subkit 初始化</title>
<style nonce="${nonce}">body{margin:0;height:100vh;display:grid;place-items:center;background:#0c0c0e;color:#f0f0f2;
font:13.5px -apple-system,"PingFang SC",sans-serif}form{display:flex;flex-direction:column;gap:10px;width:280px}
label{font-size:12px;color:#8f8f9a}input{background:#191a1d;border:1px solid #33343a;border-radius:7px;color:#f0f0f2;padding:8px 10px;outline:none}
input:focus{border-color:#2f4370}button{background:#f0f0f2;color:#0c0c0e;border:0;border-radius:7px;padding:8px 14px;font-weight:600;cursor:pointer}</style>
</head><body><form id="f">
<label>访问口令（至少 4 位）</label><input id="t" type="password" autofocus/>
<label>管理路径（字母/数字/-/_，≥2 位）</label><input id="p" type="text" placeholder="my-panel"/>
<button>完成</button></form>
<script nonce="${nonce}">
document.getElementById('f').addEventListener('submit', async (e) => {
  e.preventDefault();
  const token = document.getElementById('t').value.trim();
  const path = document.getElementById('p').value.trim();
  const res = await fetch('${action}', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, path, key: ${JSON.stringify(key)} }) });
  const data = await res.json();
  if (data.ok) location.href = data.path || '/admin';
  else alert(data.message || '设置失败');
});
</script></body></html>`;
  return new Response(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'`,
      'cache-control': 'no-store',
      'x-frame-options': 'DENY',
      'x-content-type-options': 'nosniff',
    },
  });
}
