export function parsePluginDict(raw: string): Record<string, string> {
  const dict: Record<string, string> = {};
  const text = raw.trim();
  if (text.startsWith('{')) {
    const jsonish = text.replace(/'/g, '"');
    try {
      const o = JSON.parse(jsonish) as Record<string, unknown>;
      for (const [k, v] of Object.entries(o)) dict[k] = String(v);
      return dict;
    } catch {
      return dict;
    }
  }
  for (const pair of text.split(';')) {
    const i = pair.indexOf('=');
    if (i <= 0) continue;
    dict[pair.slice(0, i)] = pair.slice(i + 1);
  }
  return dict;
}

export function parseShadowTls(raw: string): Record<string, string> {
  const jsonish = raw.replace(/\btrue\b/g, 'true').replace(/\bTrue\b/g, 'true').replace(/'/g, '"');
  try {
    const o = JSON.parse(jsonish) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(o)) out[k] = String(v);
    return out;
  } catch {
    return parsePluginDict(raw);
  }
}
