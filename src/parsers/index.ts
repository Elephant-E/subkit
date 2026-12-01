import type { ParseOutput, ProxyNode } from './types.ts';
import { getProtocol } from './util.ts';
import * as vmess from './vmess.ts';
import * as vless from './vless.ts';
import * as trojan from './trojan.ts';
import * as hysteria2 from './hysteria2.ts';
import * as anytls from './anytls.ts';
import * as tuic from './tuic.ts';
import * as ss from './ss.ts';
import * as wg from './wg.ts';
import * as socks from './socks.ts';
import * as http from './http.ts';
import * as https from './https.ts';
import * as hysteria from './hysteria.ts';

type Parser = (uri: string) => ParseOutput;

export const parsers: Record<string, Parser> = {
  vmess: vmess.parse,
  vless: vless.parse,
  trojan: trojan.parse,
  hysteria2: hysteria2.parse,
  anytls: anytls.parse,
  tuic: tuic.parse,
  ss: ss.parse as Parser,
  wg: wg.parse,
  socks: socks.parse,
  http: http.parse,
  https: https.parse,
  hysteria: hysteria.parse,
};

export function getParser(uri: string): Parser | null {
  const proto = getProtocol(uri);
  if (!proto) return null;
  return parsers[proto] ?? null;
}

export function parseLine(uri: string): ProxyNode[] {
  const parser = getParser(uri);
  if (!parser) return [];
  try {
    const out = parser(uri);
    if (!out) return [];
    return Array.isArray(out) ? out : [out];
  } catch {
    return [];
  }
}

export function parseText(text: string): ProxyNode[] {
  const out: ProxyNode[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    out.push(...parseLine(line));
  }
  return out;
}
