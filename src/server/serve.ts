import { textError } from './http.ts';
import type { Settings } from '../store/settings.ts';
import { applyNaming } from '../render/naming.ts';
import { filterDisabled } from '../render/node-key.ts';
import type { Env } from './env.ts';
import { collectNodes } from './nodes.ts';
import { EXT, FILE_BASE, targetFromQuery, targetFromUA, versionFromQuery, versionFromUA } from './targets.ts';
import { RENDERERS } from './renderers/index.ts';
import { pickConfigByCore } from './serve-support.ts';

const MASK_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** 伪装页：非订阅路径返回一个 nginx 欢迎页。 */
export function maskPage(env: Env): string {
  const name = 'subkit';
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

export async function serveSubscription(
  env: Env,
  request: Request,
  url: URL,
  settings: Settings,
  sources: string[],
): Promise<Response> {
  const proxy = (settings.fetchProxy ?? '').trim() || null;
  const { nodes, links, dropped } = await collectNodes(sources, proxy, env.KV, settings.manualNodes ?? []);
  const usable = filterDisabled(nodes, settings.disabledNodes);
  if (usable.length === 0) {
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
    'profile-update-interval': String(settings.updateInterval ?? 6),
    'profile-web-page-url': url.origin,
    'content-disposition': `attachment; filename*=utf-8''${encodeURIComponent(`${FILE_BASE[target] ?? 'subkit'}.${EXT[target]}`)}`,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  };
  // 外部只展示面板里手动配置的流量；各源真实用量在面板按源展示
  const info = userinfoOf(settings);
  if (info) headers['subscription-userinfo'] = info;
  if (dropped > 0) headers['x-subkit-truncated'] = String(dropped);

  headers['x-subkit-nodes'] = String(named.length);


  const wantedVersion = versionFromQuery(url);
  if (wantedVersion === 'invalid') return textError(400, 'unsupported sing-box version: use 1.11–1.15');
  // 优先级：显式 ?ver= → UA 里的版本 → 模板里的版本
  const uaVersion = adaptive ? versionFromUA(ua) : null;
  const version = target === 'singbox' ? (wantedVersion ?? uaVersion ?? undefined) : undefined;

  // 临时诊断：记录 sing-box 系客户端的 UA，便于确认版本嗅探是否命中
  if (/(SFA|SFI|SFM|sing-?box|karing|hiddify)/i.test(ua)) {
    void env.KV.put('diag:ua', JSON.stringify({ ua, version, target, at: Date.now() })).catch(() => undefined);
  }

  const output = await RENDERERS[target]({ env, settings, target, named, links, group, version });
  if (output instanceof Response) return output;

  headers['x-subkit-nodes'] = String(output.nodes);
  headers['x-subkit-skipped'] = String(Math.max(0, output.skipped));
  return new Response(output.body, {
    headers: { ...headers, ...(output.extraHeaders ?? {}), 'content-type': output.contentType },
  });
}
