export const TEMPLATE_SKELETONS: Record<string, string> = {
  singbox: JSON.stringify(
    { log: { level: 'info' }, outbounds: [{ type: 'selector', tag: 'PROXY', outbounds: ['{all}'] }] },
    null,
    2,
  ) + '\n',
  mihomo: 'mixed-port: 7890\nmode: rule\nproxy-groups:\n  - name: PROXY\n    type: select\n    proxies: ["{all}"]\nrules:\n  - MATCH,PROXY\n',
  surge: '[Proxy]\n{nodes}\n\n[Proxy Group]\n{group} = select, {names}\n\n[Rule]\n{rules}\n',
  loon: '[Proxy]\n{nodes}\n\n[Proxy Group]\n{group} = select, {names}\n\n[Rule]\n{rules}\n',
  quanx: '[server_local]\n{nodes}\n\n[policy]\nstatic={group}, {names}\n\n[filter_local]\n{rules}\n',
  surfboard: '[General]\nloglevel = notify\n\n[Proxy]\n{nodes}\n\n[Proxy Group]\n{group} = select, {names}\n\n[Rule]\n{rules}\n',
  quantumult: '[server]\n{nodes}\n\n[policy]\n{group} = static, {names}\n\n[filter]\n{rules}\n',
};
