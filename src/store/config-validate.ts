import { parse as parseYaml, stringify as stringifyYaml, YAMLParseError } from 'yaml';

export type ValidateResult = {
  ok: boolean;
  error?: { message: string; line?: number; column?: number };
  warnings?: string[];
  summary?: string;
};

function lineCol(text: string, position: number): { line: number; column: number } {
  const upto = text.slice(0, Math.max(0, position));
  const lines = upto.split('\n');
  return { line: lines.length, column: (lines[lines.length - 1]?.length ?? 0) + 1 };
}

const TEXT_KINDS = ['surge', 'loon', 'quanx', 'surfboard', 'quantumult'];

/** 校验模板内容：sing-box 走 JSON，mihomo 走 YAML，文本客户端检查占位符。 */
export function validateConfigText(core: string, text: string): ValidateResult {
  const warnings: string[] = [];

  if (TEXT_KINDS.includes(core)) {
    const warnings: string[] = [];
    const hasNodes = /\{nodes\}/.test(text) || /\{names\}/.test(text);
    if (!hasNodes) warnings.push('模板里没有 {nodes} 或 {names}，节点不会被写入');
    if (!/\{group\}/.test(text)) warnings.push('没有 {group}，分组名不会替换');
    return { ok: true, warnings: warnings.slice(0, 4), summary: text.split('\n').length + ' 行' };
  }

  if (/^\s*(ss|vmess|vless|trojan|hysteria2?|anytls|tuic):\/\//m.test(text)) {
    return {
      ok: false,
      error: { message: '内容看起来是节点链接列表，请到「节点」页粘贴，而不是填在模板里' },
    };
  }

  if (core === 'singbox') {
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch (err) {
      const message = (err as Error).message || 'JSON 解析失败';
      const posMatch = /position (\d+)/.exec(message);
      const pos = posMatch ? Number(posMatch[1]) : -1;
      const lineColMatch = /line (\d+) column (\d+)/.exec(message);
      const loc = lineColMatch
        ? { line: Number(lineColMatch[1]), column: Number(lineColMatch[2]) }
        : pos >= 0
          ? lineCol(text, pos)
          : {};
      return { ok: false, error: { message: message.replace(/ in JSON at position \d+/, ''), ...loc } };
    }
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
      return { ok: false, error: { message: '顶层必须是 JSON 对象 { … }' } };
    }
    const obj = data as Record<string, unknown>;
    const outbounds = obj.outbounds;
    if (!Array.isArray(outbounds)) warnings.push('缺少 outbounds 数组，生成时会使用内置结构');
    else {
      outbounds.forEach((o, i) => {
        if (!o || typeof o !== 'object') warnings.push(`outbounds[${i}] 不是对象`);
        else if (typeof (o as Record<string, unknown>).type !== 'string')
          warnings.push(`outbounds[${i}] 缺少 type`);
      });
    }
    if (typeof obj.log !== 'object' && !('log' in obj)) warnings.push('缺少 log 段（可选）');
    return {
      ok: true,
      warnings: warnings.slice(0, 6),
      summary: JSON.stringify({ outbounds: Array.isArray(outbounds) ? outbounds.length : 0 }),
    };
  }

  // mihomo: YAML
  let data: unknown;
  try {
    data = parseYaml(text);
  } catch (err) {
    if (err instanceof YAMLParseError) {
      const pos = err.linePos?.[0];
      return {
        ok: false,
        error: {
          message: err.message.replace(/ at line \d+, column \d+:?/g, '').trim() || 'YAML 解析失败',
          line: pos?.line,
          column: pos?.col,
        },
      };
    }
    return { ok: false, error: { message: (err as Error).message || 'YAML 解析失败' } };
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return { ok: false, error: { message: '顶层必须是 YAML 映射（key: value）' } };
  }
  const obj = data as Record<string, unknown>;
  if (!('proxies' in obj) && !('proxy-providers' in obj)) warnings.push('没有 proxies，生成时节点会由系统注入');
  const groups = obj['proxy-groups'];
  if (groups !== undefined && !Array.isArray(groups)) warnings.push('proxy-groups 必须是数组');
  if (!('rules' in obj)) warnings.push('没有 rules 段（可选）');
  const proxies = Array.isArray(obj.proxies) ? obj.proxies.length : 0;
  return { ok: true, warnings: warnings.slice(0, 6), summary: JSON.stringify({ proxies, groups: Array.isArray(groups) ? groups.length : 0 }) };
}

/** 格式化模板内容：sing-box 走 JSON 缩进，mihomo 走 YAML 重排。 */
export function formatConfigText(
  core: string,
  text: string,
): { ok: true; content: string } | { ok: false; error: { message: string; line?: number; column?: number } } {
  const check = validateConfigText(core, text);
  if (!check.ok) return { ok: false, error: check.error ?? { message: '格式有误' } };
  if (core !== 'singbox' && core !== 'mihomo') {
    return { ok: true, content: text.trimEnd() + '\n' };
  }
  if (core === 'singbox') {
    const data = JSON.parse(text) as unknown;
    return { ok: true, content: JSON.stringify(data, null, 2) + '\n' };
  }
  const data = parseYaml(text) as unknown;
  return { ok: true, content: stringifyYaml(data, { lineWidth: 0, indent: 2, sortMapEntries: false }) };
}
