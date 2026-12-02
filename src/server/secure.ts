/** 面板鉴权用到的小工具：路径校验、cookie 值、常量时间比较。 */

const PATH_RE = /^[A-Za-z0-9_-]{3,32}$/;

/** 合法才返回路径词；空/非法返回 ''（调用方必须 fail-closed）。 */
export function parseAdminPath(raw: unknown): string {
  const v = String(raw ?? '').trim();
  return PATH_RE.test(v) ? v : '';
}

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function panelCookieValue(adminPath: string, salt = ''): Promise<string> {
  return (await sha256Hex(`${salt}:${adminPath}:subkit-panel`)).slice(0, 32);
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function readCookie(header: string, name: string): string {
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      return '';
    }
  }
  return '';
}
