type Scalar = string | number | boolean | null;
type Value = Scalar | Value[] | { [k: string]: Value };

const NEEDS_QUOTE = /[\s:#,\[\]{}&*!|>'\"%@`\x00-\x1f\x7f]|^$|^(?:y|yes|n|no|on|off|true|false|null|~|[+-]?\.inf|\.nan|-?0b[01]+|-?0x[0-9a-f]+|-?0o[0-7]+|-?\d[\d_]*(?:\.\d+)?(?:[eE][-+]?\d+)?)$/i;

function scalar(v: Scalar): string {
  if (v === null) return 'null';
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  const s = String(v);
  if (s.trim() !== s || NEEDS_QUOTE.test(s) || /^[\d.+-]+$/.test(s)) return JSON.stringify(s);
  return s;
}

function dump(value: Value, indent: number): string {
  const pad = ' '.repeat(indent);
  if (Array.isArray(value)) {
    if (value.length === 0) return ' []';
    return value
      .map((item) => {
        if (item !== null && typeof item === 'object') {
          const body = dump(item, indent + 2).replace(/^\n/, '');
          return `\n${pad}- ${body.trimStart()}`;
        }
        return `\n${pad}- ${scalar(item as Scalar)}`;
      })
      .join('');
  }
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value);
    if (keys.length === 0) return ' {}';
    return keys
      .map((k) => {
        const v = (value as Record<string, Value>)[k];
        const key = scalar(k as unknown as Scalar);
        if (v !== null && typeof v === 'object') return `\n${pad}${key}:${dump(v, indent + 2)}`;
        return `\n${pad}${key}: ${scalar(v as Scalar)}`;
      })
      .join('');
  }
  return ` ${scalar(value as Scalar)}`;
}

export function toYaml(value: Value): string {
  return `${dump(value, 0).replace(/^\n/, '')}\n`;
}
