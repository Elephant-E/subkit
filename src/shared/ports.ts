/** Hysteria2 端口跳跃：结构化区间，各客户端输出时各自序列化。 */
export type PortRange = { start: number; end: number };

export type ParsedPorts = { ok: true; ranges: PortRange[] } | { ok: false; error: string };

const PORT_MIN = 1;
const PORT_MAX = 65535;

function isRange(v: unknown): v is PortRange {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return Number.isInteger(r.start) && Number.isInteger(r.end);
}

function parseToken(token: string): PortRange | string {
  const t = token.trim();
  if (!t) return '空的端口段';
  const m = /^(\d+)(?:[-:](\d+))?$/.exec(t);
  if (!m) return `非法字符：${t}`;
  const start = Number(m[1]);
  const end = m[2] === undefined ? start : Number(m[2]);
  if (start < PORT_MIN || start > PORT_MAX || end < PORT_MIN || end > PORT_MAX) return `端口越界：${t}`;
  if (start > end) return `起始端口大于结束端口：${t}`;
  return { start, end };
}

/** 排好序、去重后的规范区间列表。 */
function normalize(ranges: PortRange[]): PortRange[] {
  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
  const out: PortRange[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && last.start === r.start && last.end === r.end) continue;
    out.push({ start: r.start, end: r.end });
  }
  return out;
}

/**
 * 解析端口跳跃写法（输入兼容）：
 * 443 · 4000-4999 · 4000:4999 · 80,443,8000-9000 · 带空格 · string[] · 已结构化的 PortRange[]
 */
export function parsePorts(input: unknown): ParsedPorts {
  if (input === undefined || input === null) return { ok: false, error: '没有端口数据' };

  if (Array.isArray(input)) {
    if (input.length > 0 && input.every(isRange)) return { ok: true, ranges: normalize(input as PortRange[]) };
    const joined = input.map((x) => String(x).trim()).filter((x) => x !== '').join(',');
    return parsePorts(joined);
  }

  if (typeof input !== 'string' && typeof input !== 'number') return { ok: false, error: '不支持的端口写法' };

  const text = String(input);
  const tokens = text.split(',').map((x) => x.trim()).filter((x) => x !== '');
  if (tokens.length === 0) return { ok: false, error: '空的端口数据' };

  const ranges: PortRange[] = [];
  for (const token of tokens) {
    const one = parseToken(token);
    if (typeof one === 'string') return { ok: false, error: one };
    ranges.push(one);
  }
  return { ok: true, ranges: normalize(ranges) };
}

/** 连字符区间；列表分隔符由目标客户端决定（逗号：mihomo / URI / Loon；分号：Surge / Surfboard）。 */
export function formatPorts(ranges: PortRange[], separator = ','): string {
  return ranges.map((r) => (r.start === r.end ? String(r.start) : `${r.start}-${r.end}`)).join(separator);
}

/** sing-box `server_ports`：数组，区间用冒号。 */
export function toSingboxServerPorts(ranges: PortRange[]): string[] {
  return ranges.map((r) => (r.start === r.end ? String(r.start) : `${r.start}:${r.end}`));
}
