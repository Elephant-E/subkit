/** 客户端元数据：命名、订阅参数、输出目标的唯一来源。 */

export type ClientKind = 'singbox' | 'mihomo' | 'surge' | 'loon' | 'quanx' | 'surfboard' | 'quantumult';

export type ClientMeta = {
  kind: ClientKind;
  label: string;
  param: string;
  target: string;
};

export const CLIENTS: ClientMeta[] = [
  { kind: 'mihomo', label: 'Clash', param: 'clash', target: 'mihomo' },
  { kind: 'singbox', label: 'sing-box', param: 'sb', target: 'singbox' },
  { kind: 'surge', label: 'Surge', param: 'surge', target: 'surge' },
  { kind: 'loon', label: 'Loon', param: 'loon', target: 'loon' },
  { kind: 'quanx', label: 'Quantumult X', param: 'quanx', target: 'quanx' },
  { kind: 'surfboard', label: 'Surfboard', param: 'surfboard', target: 'surfboard' },
  { kind: 'quantumult', label: 'Quantumult', param: 'quantumult', target: 'quantumult' },
];

export const CLIENT_KINDS: ClientKind[] = CLIENTS.map((c) => c.kind);
export const KIND_LABEL: Record<string, string> = Object.fromEntries(CLIENTS.map((c) => [c.kind, c.label]));

export function isClientKind(value: unknown): value is ClientKind {
  return typeof value === 'string' && (CLIENT_KINDS as string[]).includes(value);
}
