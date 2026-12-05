import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';

/** 只做格式化，不做校验：解析失败时把解析器的报错原样返回。 */
export function formatConfigText(core: string, text: string): { ok: boolean; content?: string; error?: { message: string } } {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, error: { message: '内容为空' } };
  try {
    if (core === 'mihomo') {
      return { ok: true, content: stringifyYaml(parseYaml(trimmed)) };
    }
    if (core === 'singbox') {
      return { ok: true, content: JSON.stringify(JSON.parse(trimmed), null, 2) };
    }
    return { ok: true, content: text };
  } catch (err) {
    return { ok: false, error: { message: (err as Error).message } };
  }
}
