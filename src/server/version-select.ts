/** sing-box 版本选择：显式参数 > 客户端 UA > 模板配置。 */
import type { SingboxVersion } from '../render/version.ts';
import type { Target } from './targets.ts';

const VERSIONS: SingboxVersion[] = ['1.11', '1.12', '1.13', '1.14', '1.15'];

/** `?ver=` / `?version=`；非法值返回 'invalid'。 */
export function versionFromQuery(url: URL): SingboxVersion | null | 'invalid' {
  const raw = (url.searchParams.get('ver') ?? url.searchParams.get('version') ?? '').trim();
  if (!raw) return null;
  const key = raw.match(/(\d+\.\d+)/)?.[1] as SingboxVersion | undefined;
  return key && VERSIONS.includes(key) ? key : 'invalid';
}

/** 从 sing-box 系客户端 UA 嗅探版本；低于 1.11 按 1.11，高于 1.15 按 1.15。 */
export function versionFromUA(ua: string): SingboxVersion | null {
  if (!/(SFA|SFI|SFM|sing-?box|karing|hiddify)/i.test(ua)) return null;
  const m = ua.match(/(?:SFA|SFI|SFM|sing-?box|karing|hiddify)[\s/v(]*(\d+\.\d+)/i) ?? ua.match(/(\d+\.\d+)/);
  if (!m) return null;
  const raw = m[1];
  return VERSIONS.find((v) => Number(v) >= Number(raw)) ?? VERSIONS[VERSIONS.length - 1];
}

export type VersionChoice = { ok: true; version?: SingboxVersion } | { ok: false; message: string };

export function selectVersion(input: {
  target: Target;
  url: URL;
  ua: string;
  adaptive: boolean;
  templateVersion?: string;
}): VersionChoice {
  const explicit = versionFromQuery(input.url);
  if (explicit === 'invalid') return { ok: false, message: 'unsupported sing-box version: use 1.11–1.15' };
  if (input.target !== 'singbox') return { ok: true };

  const fromUA = input.adaptive ? versionFromUA(input.ua) : null;
  const version = explicit ?? fromUA ?? (input.templateVersion as SingboxVersion | undefined);
  return { ok: true, version: version ?? undefined };
}
