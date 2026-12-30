import { parse as parseYaml } from 'yaml';
import { fromMihomoConfig } from '../transform/from-mihomo/index.ts';
import { sanitizeNodes } from '../parsers/sanitize.ts';
import type { ProxyNode } from '../parsers/types.ts';

export const FMT_URI = 'uri-list';
export const FMT_BASE64 = 'base64';
export const FMT_CLASH = 'clash-yaml';
export const FMT_SINGBOX = 'singbox-json';
export const FMT_HTML = 'html';
export const FMT_UNKNOWN = 'unknown';

export const USABLE = [FMT_URI, FMT_BASE64, FMT_CLASH, FMT_SINGBOX];

const SCHEMES = [
  'http://',
  'https://',
  'vmess://', 'vless://', 'ss://', 'ssr://', 'trojan://', 'tuic://',
  'hysteria://', 'hysteria2://', 'hy2://', 'anytls://', 'snell://',
  'wg://', 'wireguard://', 'http2://', 'socks://', 'socks5://',
  'http://', 'https://',
];

export type Detected = {
  fmt: string;
  text: string;
  nodes: ProxyNode[];
};

function hasUriLine(text: string): boolean {
  for (const line of text.split(/\r?\n/)) {
    const s = line.trim();
    if (s && SCHEMES.some((p) => s.startsWith(p))) return true;
  }
  return false;
}

function tryBase64(text: string): string | null {
  let s = text.trim();
  try {
    s = decodeURIComponent(s);
  } catch {
    /* 含非法 % 转义，按原文处理 */
  }
  if (!s || s.length < 16) return null;
  const normalized = s.replace(/-/g, '+').replace(/_/g, '/');
  for (const candidate of [normalized, normalized + '='.repeat((4 - (normalized.length % 4)) % 4)]) {
    try {
      const bin = atob(candidate);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      const out = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (out) return out;
    } catch {
      continue;
    }
  }
  return null;
}

function structured(text: string): { fmt: string; nodes: ProxyNode[] } | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    try {
      data = parseYaml(text);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== 'object') return null;

  if (Array.isArray(data)) {
    const rows = data as Record<string, unknown>[];
    if (!(rows.length > 0 && rows.every((x) => x && typeof x === 'object'))) return null;
    if (rows.some((x) => 'server_port' in x)) {
      const nodes = sanitizeNodes(
        rows
          .filter((o) => o.server && o.server_port && !['selector', 'urltest', 'direct', 'block', 'dns'].includes(String(o.type)))
          .map((o) => o as unknown as ProxyNode),
      );
      if (nodes.length > 0) return { fmt: FMT_SINGBOX, nodes };
      return null;
    }
    if (rows.some((x) => 'server' in x || 'type' in x)) {
      return { fmt: FMT_CLASH, nodes: sanitizeNodes(fromMihomoConfig({ proxies: data })) };
    }
    return null;
  }

  const obj = data as Record<string, unknown>;
  if (Array.isArray(obj.outbounds) && obj.outbounds.length > 0) {
    const nodes = sanitizeNodes(
      (obj.outbounds as Record<string, unknown>[])
        .filter((o) => !['selector', 'urltest', 'direct', 'block', 'dns'].includes(String(o.type)))
        .map((o) => o as unknown as ProxyNode),
    ).filter((o) => o.server && o.server_port);
    if (nodes.length > 0) return { fmt: FMT_SINGBOX, nodes };
  }
  if (Array.isArray(obj.proxies) && obj.proxies.length > 0) {
    return { fmt: FMT_CLASH, nodes: sanitizeNodes(fromMihomoConfig(obj)) };
  }
  return null;
}

export function detect(text: string, depth = 0): Detected {
  const body = text.replace(/^\uFEFF/, '').trim();
  if (!body) return { fmt: FMT_UNKNOWN, text, nodes: [] };
  if (body.startsWith('<') || body.slice(0, 15).toLowerCase().startsWith('<!doctype')) {
    return { fmt: FMT_HTML, text: body, nodes: [] };
  }
  if (hasUriLine(body)) {
    return { fmt: FMT_URI, text: body, nodes: [] };
  }

  const s = structured(body);
  if (s) return { fmt: s.fmt, text: body, nodes: s.nodes };

  if (depth < 2) {
    const decoded = tryBase64(body);
    if (decoded) {
      const inner = detect(decoded, depth + 1);
      const usable = USABLE.includes(inner.fmt) && (inner.fmt === FMT_URI || inner.nodes.length > 0);
      if (usable) {
        return { fmt: FMT_BASE64, text: decoded, nodes: inner.nodes };
      }
    }
  }
  return { fmt: FMT_UNKNOWN, text: body, nodes: [] };
}
