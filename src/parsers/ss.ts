import type { ParseResult, ProxyNode } from './types.ts';
import { b64Decode, genName, parseQuery, toInt, unquote } from './util.ts';
import { firstInt, stripBrackets } from './uri.ts';

function parsePluginDict(raw: string): Record<string, string> {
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

function parseShadowTls(raw: string): Record<string, string> {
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

export function parse(data: string): ParseResult | [ProxyNode, ProxyNode] {
  const param0 = data.slice(5);
  if (!param0 || param0.trim() === '') return null;

  const bodyPre = param0.split('#')[0];
  const atPre = bodyPre.lastIndexOf('@');
  if (atPre > 0 && bodyPre.slice(0, atPre).includes('/')) {
    const userinfo = bodyPre.slice(0, atPre);
    const rest = param0.slice(atPre + 1);
    try {
      return parse(`ss://${btoa(userinfo)}@${rest}`);
    } catch {
      /* 落到常规解析 */
    }
  }

  const node: ProxyNode = {
    tag: `${genName()}_shadowsocks`,
    type: 'shadowsocks',
    server: null as unknown as string,
    server_port: 0,
    method: null,
    password: null,
  };

  let param = param0;
  if (param.includes('uot')) node.udp_over_tcp = { enabled: true, version: 2 };

  if (param.includes('#')) {
    const tail = param.slice(param.indexOf('#') + 1);
    if (tail !== '') node.tag = unquote(tail);
    param = param.slice(0, param.indexOf('#'));
  } else if (param.includes('?remarks=')) {
    const tail = param.slice(param.indexOf('?remarks=') + 9);
    if (tail !== '') node.tag = unquote(tail);
    param = param.slice(0, param.indexOf('?remarks='));
  }

  // shadow-tls：SIP003 写法 plugin=shadow-tls;host=..;password=..;version=3
  // 以及 Clash 写法 ?shadow-tls=<base64(json)>
  if (node.plugin === undefined && /(?:^|[?&])plugin=shadow-tls/i.test(param)) {
    const idx = param.search(/plugin=shadow-tls/i);
    const amp = param.indexOf('&', idx);
    const raw = amp > -1 ? param.slice(idx, amp) : param.slice(idx);
    const pd = parsePluginDict(unquote(raw.replace(/^plugin=shadow-tls;?/i, '')));
    node.plugin = 'shadow-tls';
    node.plugin_opts = `host=${pd.host ?? ''};password=${pd.password ?? ''};version=${pd.version ?? '3'}`;
    param = param.slice(0, param.indexOf('?'));
  } else if (node.plugin === undefined && param.includes('shadow-tls=')) {
    const m = /shadow-tls=([^&]+)/.exec(param);
    if (m) {
      try {
        const pd = parsePluginDict(b64Decode(unquote(m[1])));
        node.plugin = 'shadow-tls';
        node.plugin_opts = `host=${pd.host ?? ''};password=${pd.password ?? ''};version=${pd.version ?? '3'}`;
        param = param.slice(0, param.indexOf('?'));
      } catch {
        /* 解不出就忽略 */
      }
    }
  }

  if (param.includes('plugin=obfs-local') || param.includes('plugin=simple-obfs')) {
    const start = param.indexOf('plugin');
    const amp = param.indexOf('&', start);
    const pluginRaw = amp > -1 ? param.slice(start, amp) : param.slice(start);
    param = param.slice(0, param.indexOf('?'));
    node.plugin = 'obfs-local';
    const pd = parsePluginDict(unquote(pluginRaw));
    const host = pd['obfs-host'] ? `obfs-host=${pd['obfs-host']};` : '';
    node.plugin_opts = `obfs=${pd['obfs'] ?? ''};${host}`;
  } else if (param.includes('v2ray-plugin')) {
    const start = param.indexOf('v2ray-plugin');
    const amp = param.indexOf('&', start);
    let plugin = '';
    if (amp > -1) {
      const seg13 = param.slice(start + 13, amp);
      const seg15 = param.slice(start + 15, amp);
      try {
        plugin = b64Decode(seg13);
      } catch {
        plugin = unquote(seg15);
        plugin = JSON.stringify(parsePluginDict(plugin));
      }
    } else {
      const seg13 = param.slice(start + 13);
      const seg15 = param.slice(start + 15);
      try {
        plugin = b64Decode(seg13);
      } catch {
        plugin = unquote(seg15);
        plugin = JSON.stringify(parsePluginDict(plugin));
      }
    }
    param = param.slice(0, param.indexOf('?'));
    node.plugin = 'v2ray-plugin';
    const pd = parsePluginDict(plugin.replace(/true/g, '1').replace(/false/g, '0'));
    const parts = [
      `mode=${pd['mode'] ?? ''};`,
      pd['host'] ? `host=${pd['host']};` : '',
      pd['path'] ? `path=${pd['path']};` : '',
      pd['mux'] === '1' ? `mux=${pd['mux']};` : '',
      pd['headers'] ? `headers=${pd['headers']};` : '',
      pd['fingerprint'] ? `fingerprint=${pd['fingerprint']};` : '',
      pd['skip-cert-verify'] === '1' ? 'skip-cert-verify=true;' : '',
      pd['tls'] === '1' ? 'tls;' : '',
    ];
    node.plugin_opts = parts.join('');
  }

  const dataTail = param0;
  if (dataTail.includes('protocol')) {
    const smuxRaw = dataTail.slice(dataTail.indexOf('protocol'));
    const smuxQuery = parseQuery(smuxRaw.split('#')[0]);
    const mux: NonNullable<ProxyNode['multiplex']> = {
      enabled: true,
      protocol: String(smuxQuery.protocol ?? ''),
    };
    if (smuxQuery['max-streams']) mux.max_streams = toInt(smuxQuery['max-streams']);
    else {
      mux.max_connections = toInt(smuxQuery['max-connections']);
      mux.min_streams = toInt(smuxQuery['min-streams']);
    }
    if (smuxQuery.padding === 'True') mux.padding = true;
    node.multiplex = mux;
  }

  try {
    b64Decode(param.split('?')[0]);
  } catch {
    param = param.split('/')[0].split('?')[0];
  }

  if (param.includes('@')) {
    const m = param.match(/^(.*?)@(.*):(.*)$/);
    if (!m) return null;
    param = m[1];
    node.server = m[2];
    node.server_port = toInt(m[3].split('&')[0]);
    let cred: string | null = null;
    try {
      cred = b64Decode(param);
    } catch {
      cred = null;
    }
    const cm = (cred ?? param).match(/^(.*?):(.*)$/);
    if (!cm) return null;
    node.method = cm[1];
    node.password = cm[2];
  } else {
    let decoded: string;
    try {
      decoded = b64Decode(param);
    } catch {
      return null;
    }
    const m = decoded.match(/^(.*?):(.*)@(.*):(.*)$/);
    if (!m) return null;
    node.method = m[1];
    node.password = m[2];
    node.server = m[3];
    node.server_port = toInt(m[4].split('&')[0]);
  }

  node.server = String(stripBrackets(String(node.server ?? '')));
  node.server = String(stripBrackets(String(node.server ?? '')));
  node.server_port = firstInt(String(node.server_port));

  let shadowTls: ProxyNode | null = null;
  if (dataTail.includes('shadow-tls')) {
    const start = dataTail.indexOf('shadow-tls');
    const amp = dataTail.indexOf('&', start);
    const seg = amp > -1 ? dataTail.slice(start + 10, amp) : dataTail.slice(start + 10);
    let pd: Record<string, string> = {};
    try {
      pd = parseShadowTls(b64Decode(seg.split('#')[0].replace(/^[;:]+/, '')));
    } catch {
      return node;
    }
    node.detour = `${node.tag}_shadowtls`;
    shadowTls = {
      tag: String(node.detour),
      type: 'shadowtls',
      server: String(node.server),
      server_port: Number(node.server_port),
      version: toInt(pd.version ?? '1', 1),
      password: pd.password ?? '',
      tls: { enabled: true, server_name: pd.host ?? '' },
    };
    if (pd.address) shadowTls.server = pd.address;
    if (pd.port) shadowTls.server_port = toInt(pd.port);
    if (pd.fp) shadowTls.tls!.utls = { enabled: true, fingerprint: pd.fp };
    delete node.server;
    delete node.server_port;
  }

  if (typeof node.password === 'string' && node.password.includes('%')) {
    try {
      node.password = decodeURIComponent(node.password);
    } catch {
      /* 保留原值 */
    }
  }
  if (node.method === 'chacha20-poly1305') node.method = 'chacha20-ietf-poly1305';
  else if (node.method === 'xchacha20-poly1305') node.method = 'xchacha20-ietf-poly1305';

  return shadowTls ? [node, shadowTls] : node;
}
