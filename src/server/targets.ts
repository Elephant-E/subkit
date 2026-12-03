import { KIND_LABEL } from '../shared/clients.ts';
import type { SingboxVersion } from '../render/version.ts';

export type Target = 'singbox' | 'mihomo' | 'base64' | 'surge' | 'quanx' | 'loon' | 'surfboard' | 'quantumult';

export const EXT: Record<Target, string> = {
  singbox: 'json', mihomo: 'yaml', base64: 'txt',
  surge: 'conf', quanx: 'conf', loon: 'conf',
  surfboard: 'conf', quantumult: 'conf',
};

export const FILE_BASE: Partial<Record<Target, string>> = {
  surge: 'surge', quanx: 'quantumult-x', loon: 'loon',
  surfboard: 'surfboard', quantumult: 'quantumult',
};

const CLASH_UA = /clash|mihomo|stash|verge|flclash|clashx|clashmi/i;
const SINGBOX_UA = /sing-?box|sfa|sfi|sfm|karing|hiddify/i;

export const LABEL: Record<string, string> = { ...KIND_LABEL, base64: '通用' };

const VERSIONS: SingboxVersion[] = ['1.11', '1.12', '1.13', '1.14', '1.15'];

/** `?ver=1.11` / `?version=1.11`：覆盖模板里的 sing-box 版本；非法值返回 'invalid'。 */
export function versionFromQuery(url: URL): SingboxVersion | null | 'invalid' {
  const raw = (url.searchParams.get('ver') ?? url.searchParams.get('version') ?? '').trim();
  if (!raw) return null;
  const m = raw.match(/(\d+\.\d+)/);
  const key = m?.[1] as SingboxVersion | undefined;
  if (!key || !VERSIONS.includes(key)) return 'invalid';
  return key;
}

/** sing-box 系客户端 UA 里的版本号（SFA/1.11.0、SFI/1.12.3、sing-box 1.14…）；低于 1.11 按 1.11 处理。 */
export function versionFromUA(ua: string): SingboxVersion | null {
  const brand = /(SFA|SFI|SFM|sing-?box|karing|hiddify)/i.test(ua);
  if (!brand) return null;
  // 「SFI/1.12.3」「sing-box 1.14.7」直接带版本；「SFM (1.13.9)」这种只取 UA 里第一个版本号
  const m = ua.match(/(?:SFA|SFI|SFM|sing-?box|karing|hiddify)[\s/v(]*([0-9]+\.[0-9]+)/i)
    ?? ua.match(/([0-9]+\.[0-9]+)/);
  if (!m) return null;
  const raw = m[1];
  const supported = VERSIONS.find((v) => Number(v) >= Number(raw));
  return supported ?? VERSIONS[VERSIONS.length - 1];
}

export function targetFromQuery(url: URL): Target | null {
  const t = (url.searchParams.get('target') ?? '').toLowerCase();
  const map: Record<string, Target> = {
    clash: 'mihomo', mihomo: 'mihomo', 'clash.meta': 'mihomo',
    singbox: 'singbox', 'sing-box': 'singbox', sb: 'singbox',
    base64: 'base64', sub: 'base64', v2ray: 'base64',
    surge: 'surge', quanx: 'quanx', 'quantumult x': 'quanx', loon: 'loon',
    surfboard: 'surfboard', quantumult: 'quantumult',
    stash: 'mihomo', hiddify: 'singbox', karing: 'singbox',
    v2rayn: 'base64', shadowrocket: 'base64', nekobox: 'base64',
  };
  if (map[t]) return map[t];
  const flags: [string, Target][] = [
    ['clash', 'mihomo'], ['mihomo', 'mihomo'],
    ['singbox', 'singbox'], ['sb', 'singbox'],
    ['sub', 'base64'], ['b64', 'base64'], ['base64', 'base64'],
    ['surge', 'surge'], ['quanx', 'quanx'], ['loon', 'loon'],
    ['surfboard', 'surfboard'], ['surf', 'surfboard'],
    ['quantumult', 'quantumult'],
    ['stash', 'mihomo'], ['hiddify', 'singbox'], ['karing', 'singbox'],
    ['v2rayn', 'base64'], ['shadowrocket', 'base64'], ['nekobox', 'base64'],
  ];
  for (const [key, target] of flags) if (url.searchParams.has(key)) return target;
  return null;
}

export function targetFromUA(ua: string): Target | null {
  if (CLASH_UA.test(ua)) return 'mihomo';
  if (SINGBOX_UA.test(ua)) return 'singbox';
  if (/surge/i.test(ua)) return 'surge';
  if (/surfboard/i.test(ua)) return 'surfboard';
  if (/quantumult\s*x|quanx/i.test(ua)) return 'quanx';
  if (/quantumult/i.test(ua)) return 'quantumult';
  if (/loon/i.test(ua)) return 'loon';
  if (/stash/i.test(ua)) return 'mihomo';
  if (/hiddify|karing/i.test(ua)) return 'singbox';
  if (/nekobox|v2ray|shadowrocket/i.test(ua)) return 'base64';
  return null;
}

export function b64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}
