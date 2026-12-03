import { parse as parseYaml } from 'yaml';
import { build } from '../pipeline.ts';
import { textError } from './http.ts';
import type { ProxyNode } from '../parsers/types.ts';
import { ConfigNotFoundError, getConfig, type ConfigEntry, type ConfigKind } from '../store/configs.ts';
import type { Settings } from '../store/settings.ts';
import { clientBlocks, renderClientTemplate, toSurge, toQuanX, toLoon, toSurfboard, toQuantumult } from '../render/clients/index.ts';
import { applyNaming } from '../render/naming.ts';
import { toUris } from '../render/to-uri.ts';
import { filterDisabled, nodeKey } from '../render/node-key.ts';
import type { Env } from './env.ts';
import { collectNodes } from './nodes.ts';
import { b64, EXT, FILE_BASE, LABEL, targetFromQuery, targetFromUA } from './targets.ts';
import { parseText } from '../parsers/index.ts';

const MASK_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** 伪装页：非订阅路径返回一个 nginx 欢迎页。 */
export function maskPage(env: Env): string {
  const name = (env.SUB_NAME ?? 'subkit').replace(/[<>&"']/g, '');
  return `<!doctype html><html><head><meta charset="utf-8"/><title>Welcome to nginx!</title>
<meta http-equiv="Content-Security-Policy" content="${MASK_CSP}"/></head>
<body style="width:35em;margin:0 auto;font-family:Tahoma,Verdana,Arial,sans-serif">
<h1>Welcome to nginx!</h1>
<p>If you see this page, the nginx web server is successfully installed and working. Further configuration is required.</p>
<p>For online documentation and support please refer to <a href="http://nginx.org/">nginx.org</a>.</p>
<hr/><p><em>Thank you for using ${name}.</em></p></body></html>`;
}

export function userinfoOf(settings: Settings): string | null {
  const t = settings.traffic;
  if (!t || (!t.total && !t.used && !t.expire)) return null;
  const gb = 1024 * 1024 * 1024;
  const total = Math.round((t.total ?? 0) * gb);
  const used = Math.round((t.used ?? 0) * gb);
  const expire = t.expire ?? 0;
  return `upload=0; download=${used}; total=${total}; expire=${expire}`;
}

export async function notify(env: Env, text: string): Promise<void> {
  if (!env.TG_TOKEN || !env.TG_ID) return;
  try {
    await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TG_ID, text, parse_mode: 'HTML', disable_web_page_preview: true }),
    });
  } catch {
    /* ignore */
  }
}

export async function pickConfigByCore(
  env: Env,
  bound: { bindings?: Record<string, string> },
  core: ConfigKind,
): Promise<ConfigEntry | null> {
  const id = bound.bindings?.[core];
  if (!id) return null;
  const config = await getConfig(env.KV, id);
  if (!config) throw new ConfigNotFoundError('绑定的模板不存在');
  return config.core === core ? config : null;
}

/** 只接受已绑定的模板：没有模板就不会走到这里（上层 409）。 */
export function buildInputFor(config: ConfigEntry, kind: ConfigKind, nodes: ProxyNode[], version?: string) {
  const core: 'singbox' | 'mihomo' = kind === 'mihomo' ? 'mihomo' : 'singbox';
  return {
    core,
    version: config.version || version || '1.15',
    nodes,
    singboxTemplate: core === 'singbox' ? (JSON.parse(config.content) as Record<string, unknown>) : undefined,
    mihomoTemplate: core === 'mihomo' ? (parseYaml(config.content) as never) : undefined,
  };
}

export async function serveSubscription(
  env: Env,
  request: Request,
  url: URL,
  settings: Settings,
  sources: string[],
): Promise<Response> {
  const proxy = (env.FETCH_PROXY ?? '').trim() || (settings.fetchProxy ?? '').trim() || null;
  const { nodes, links, dropped } = await collectNodes(sources, proxy, env.KV, settings.manualNodes ?? []);
  const usable = filterDisabled(nodes, settings.disabledNodes);
  if (usable.length === 0) {
    void notify(env, '#订阅失败\n没有解析到节点');
    return textError(422, 'no nodes');
  }

  const ua = request.headers.get('user-agent') ?? '';
  const explicit = targetFromQuery(url);
  const fromUA = targetFromUA(ua);
  const adaptive = !explicit;
  let target = explicit ?? fromUA ?? 'base64';
  // 自适应链接：目标客户端没绑模板时退回通用 base64，避免客户端直接报错
  if (adaptive && target !== 'base64' && !(await pickConfigByCore(env, settings, target))) {
    target = 'base64';
  }
  const named = applyNaming(usable, settings.naming ?? {});
  const group = settings.groupName || 'PROXY';

  const headers: Record<string, string> = {
    'profile-update-interval': String(env.SUB_UPDATE_INTERVAL ?? settings.updateInterval ?? 6),
    'profile-web-page-url': url.origin,
    'content-disposition': `attachment; filename*=utf-8''${encodeURIComponent(`${FILE_BASE[target] ?? env.SUB_NAME ?? 'subkit'}.${EXT[target]}`)}`,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  };
  // 外部只展示面板里手动配置的流量；各源真实用量在面板按源展示
  const info = userinfoOf(settings);
  if (info) headers['subscription-userinfo'] = info;
  if (dropped > 0) headers['x-subkit-truncated'] = String(dropped);

  headers['x-subkit-nodes'] = String(named.length);


  if (target === 'base64') {
    headers['x-subkit-skipped'] = '0';
    // 源给的是链接列表时沿用原链接，并补上手动节点；否则把节点重新序列化成链接
    const manualUris = toUris(named.filter((n) => (n as { origin?: string }).origin === 'manual'));
    // 源给的是原始链接时，链接本身不经过节点过滤，需要按禁用列表剔除
    const disabledSet = new Set(settings.disabledNodes ?? []);
    const keptLinks = disabledSet.size === 0 ? links : links.filter((l) => {
      const parsedLink = parseText(l);
      if (parsedLink.length === 0) return true;
      return parsedLink.some((n) => !disabledSet.has(nodeKey(n)));
    });
    const list = keptLinks.length > 0
      ? Array.from(new Set([...keptLinks, ...manualUris]))
      : toUris(named);
    if (list.length === 0) return textError(422, 'unsupported nodes for base64');
    headers['x-subkit-nodes'] = String(list.length);
    headers['x-subkit-skipped'] = String(Math.max(0, named.length - list.length));
    void notify(env, `#获取订阅\n格式 base64 · ${list.length} 节点`);
    return new Response(b64(list.join('\n')), { headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } });
  }

  if (target === 'surge' || target === 'quanx' || target === 'loon' || target === 'surfboard' || target === 'quantumult') {
    const builtin =
      target === 'surge' ? toSurge(named, group) :
      target === 'quanx' ? toQuanX(named, group) :
      target === 'loon' ? toLoon(named, group) :
      target === 'surfboard' ? toSurfboard(named, group) : toQuantumult(named, group);
    if (!builtin) return textError(422, 'unsupported nodes for ' + target);
    const tplConfig = await pickConfigByCore(env, settings, target);
    if (!tplConfig) {
      return textError(409, `未绑定 ${LABEL[target] ?? target} 模板：请到「模板」页新建该类型的模板并开启绑定`);
    }
    const blocks = clientBlocks(target, named, group);
    let text: string;
    try {
      text = renderClientTemplate(tplConfig.content, blocks);
    } catch (err) {
      if ((err as { code?: string }).code === 'TOO_LARGE') return textError(413, (err as Error).message);
      throw err;
    }
    const ok = blocks.count;
    headers['x-subkit-nodes'] = String(ok);
    headers['x-subkit-skipped'] = String(named.length - ok);
    void notify(env, `#获取订阅\n格式 ${target} · ${ok}/${named.length} 节点`);
    return new Response(text, { headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } });
  }

  const config = await pickConfigByCore(env, settings, target);
  if (!config) {
    return textError(409, `未绑定 ${LABEL[target] ?? target} 模板：请到「模板」页新建该类型的模板并开启绑定`);
  }
  const version = config.version || '1.15';
  headers['x-subkit-version'] = version;
  const out = await build(buildInputFor(config, target, named, version));
  // 节点数按"实际写进配置的条目"统计：sing-box 还要算上 endpoints 里的 wireguard
  const cfg = out.config as { outbounds?: Array<{ server?: string; type?: string }>; endpoints?: unknown[] } | undefined;
  const written = target === 'singbox' && cfg
    ? (cfg.outbounds ?? []).filter((o) => o.server && o.type !== 'shadowtls').length + (cfg.endpoints ?? []).length
    : out.written;
  headers['x-subkit-nodes'] = String(written);
  headers['x-subkit-skipped'] = String(Math.max(0, named.length - written));
  const body = target === 'mihomo' ? (out.yaml ?? '') : (out.json ?? '');
  void notify(env, `#获取订阅\n格式 ${target} · ${named.length} 节点`);
  return new Response(body, {
    headers: { ...headers, 'content-type': target === 'mihomo' ? 'text/yaml; charset=utf-8' : 'application/json; charset=utf-8' },
  });
}
