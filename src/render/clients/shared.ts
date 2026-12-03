import type { ProxyNode } from '../../parsers/types.ts';

export type AnyObj = Record<string, any>;
export type Format = 'surge' | 'quanx' | 'loon' | 'surfboard' | 'quantumult';

const CTRL = /[\u0000-\u001f\u007f]+/g;
export const n = (v: unknown) => (v === undefined || v === null ? '' : String(v).replace(CTRL, ' '));
export const safeName = (v: unknown) => n(v).replace(/[,;#\r\n]+/g, ' ').replace(/\s+/g, ' ').trim() || 'node';
export const g = (o: AnyObj | undefined, key: string) => (o ? o[key] : undefined);

export function transport(node: ProxyNode): AnyObj | undefined {
  return node.transport as AnyObj | undefined;
}

export function tls(node: ProxyNode): AnyObj | undefined {
  return node.tls as AnyObj | undefined;
}

export function wgSection(node: ProxyNode): string {
  const tag = n(node.tag);
  const peers = (node.peers ?? []) as AnyObj[];
  const addrs = Array.isArray(node.address) ? (node.address as string[]) : [];
  const v4 = addrs.find((a) => !a.includes(':')) ?? addrs[0] ?? '';
  const v6 = addrs.find((a) => a.includes(':'));
  const lines = [`[WireGuard ${tag}]`, `private-key = ${n(node.private_key)}`, `self-ip = ${v4.split('/')[0]}`];
  if (v6) lines.push(`self-ip-v6 = ${v6.split('/')[0]}`);
  lines.push(`mtu = ${n(node.mtu) || 1280}`);
  lines.push('dns-server = 1.1.1.1, 8.8.8.8');
  for (const p of peers) {
    const parts = [
      `public-key = ${n(p.public_key)}`,
      'allowed-ips = "0.0.0.0/0, ::/0"',
      `endpoint = ${n(p.address)}:${n(p.port)}`,
    ];
    if (p['pre_shared_key']) parts.push(`preshared-key = ${n(p['pre_shared_key'])}`);
    lines.push(`peer = (${parts.join(', ')})`);
  }
  lines.push('');
  return lines.join('\n');
}

const TRANSPORT_BY_FORMAT: Record<Format, string[]> = {
  surge: ['ws', 'grpc', 'http', 'httpupgrade'],
  surfboard: ['ws', 'http', 'httpupgrade'],
  quanx: ['ws'],
  loon: ['ws'],
  quantumult: ['ws'],
};

export function transportAllowed(format: Format, node: ProxyNode): boolean {
  const t = (node.transport as { type?: string } | undefined)?.type;
  if (!t) return true;
  if (format === 'surge' && t === 'grpc' && node.type !== 'vless') return false;
  return TRANSPORT_BY_FORMAT[format].includes(t);
}

export function renameLine(format: Format, line: string, from: string, to: string): string {
  const esc = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (format === 'quanx') return line.replace(new RegExp(`(tag=)${esc}\\s*$`), `$1${to}`);
  return line.replace(new RegExp(`^${esc}(?=\\s*=)`), to);
}

export type ClientBlocks = {
  nodes: string;
  names: string;
  group: string;
  rules: string;
  wg: string;
  count: number;
};

export function collect(nodes: ProxyNode[], fn: (n: ProxyNode) => string | null, format: Format) {
  const lines: string[] = [];
  const names: string[] = [];
  const sections: string[] = [];
  const usedNames = new Set<string>();
  for (const node of nodes) {
    // 文本客户端没有 shadow-tls 表达方式，跳过（避免退化成连不通的普通 ss）
    if (node.detour) continue;
    if (!transportAllowed(format, node)) continue;
    const raw = fn(node);
    if (!raw) continue;
    const baseName = safeName(node.tag);
    let finalName = baseName;
    let i = 2;
    while (usedNames.has(finalName)) {
      finalName = `${baseName} ${i}`;
      i += 1;
    }
    usedNames.add(finalName);
    const line = finalName === baseName ? raw : renameLine(format, raw, baseName, finalName);
    lines.push(line);
    names.push(finalName);
    if (node.type === 'wireguard') sections.push(wgSection({ ...node, tag: finalName }));
  }
  return { lines, names, sections };
}

/** 取出各客户端模板可用的片段，供「每个客户端各自模板」替换占位符。 */
export function collectBlocks(
  format: Format,
  nodes: ProxyNode[],
  group: string,
  renderer: (n: ProxyNode) => string | null,
): ClientBlocks {
  const fn = renderer;
  const { lines, names, sections } = collect(nodes, fn, format);
  const rules = format === 'quanx' ? `final, ${group}` : `FINAL,${group}`;
  return {
    nodes: lines.join('\n'),
    names: names.join(', '),
    group,
    rules,
    wg: sections.join('\n'),
    count: names.length,
  };
}

/** 用占位符渲染客户端模板：{nodes} {names} {group} {rules} {wg} */
const TOKEN_RE = /\{(nodes|names|group|rules|wg)\}/g;
export const MAX_RENDERED_BYTES = 4 * 1024 * 1024; // 4MB（按 UTF-8 字节计）

/** 单次扫描替换占位符：用函数替换，节点内容不会被当作替换串解释，也不会二次展开。 */
export function renderClientTemplate(template: string, blocks: ClientBlocks): string {
  const map: Record<string, string> = {
    nodes: blocks.nodes,
    names: blocks.names,
    group: blocks.group,
    rules: blocks.rules,
    wg: blocks.wg,
  };
  const out = template.replace(TOKEN_RE, (_m, key: string) => map[key] ?? '');
  const bytes = new TextEncoder().encode(out).length;
  if (bytes > MAX_RENDERED_BYTES) {
    const err = new Error('模板渲染结果超过 4MB，请精简模板或减少节点');
    (err as Error & { code?: string }).code = 'TOO_LARGE';
    throw err;
  }
  return out;
}

export function build(nodes: ProxyNode[], group: string, fn: (n: ProxyNode) => string | null, format: Format): string {
  const { lines, names, sections } = collect(nodes, fn, format);
  if (names.length === 0) return '';

  if (format === 'surfboard') {
    return [
      '[General]',
      'loglevel = notify',
      'bypass-system = true',
      'skip-proxy = 127.0.0.1, 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12, localhost, *.local',
      'dns-server = system, 223.5.5.5, 119.29.29.29',
      '[Proxy]',
      ...lines,
      '[Proxy Group]',
      `${group} = select, ${names.join(', ')}`,
      ...(sections.length ? ['', ...sections] : []),
      '[Rule]',
      'FINAL,' + group,
      '',
    ].join('\n');
  }

  if (format === 'quantumult') {
    return [
      '[server]',
      ...lines,
      '[policy]',
      `${group} = static, ${names.join(', ')}`,
      '[filter]',
      `FINAL,${group}`,
      '',
    ].join('\n');
  }

  if (format === 'quanx') {
    return [
      '[server_local]',
      ...lines,
      '[policy]',
      `static=${group}, ${names.join(', ')}`,
      '[filter_local]',
      `final, ${group}`,
      '',
    ].join('\n');
  }

  return [
    '[Proxy]',
    ...lines,
    '[Proxy Group]',
    `${group} = select, ${names.join(', ')}`,
    ...(sections.length ? ['', ...sections] : []),
    '[Rule]',
    `FINAL,${group}`,
    '',
  ].join('\n');
}
