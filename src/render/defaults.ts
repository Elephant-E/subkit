export const DEFAULT_SINGBOX: Record<string, unknown> = {
  log: { level: 'warn' },
  dns: {
    servers: [{ type: 'local', tag: 'dns_local' }],
    final: 'dns_local',
  },
  inbounds: [
    {
      type: 'tun',
      tag: 'tun-in',
      address: ['172.19.0.1/30'],
      auto_route: true,
      strict_route: true,
    },
  ],
  outbounds: [
    { type: 'selector', tag: 'PROXY', outbounds: ['{all}'], default: 'AUTO' },
    {
      type: 'urltest',
      tag: 'AUTO',
      outbounds: ['{all}'],
      url: 'https://www.gstatic.com/generate_204',
      interval: '5m',
    },
    { type: 'direct', tag: 'DIRECT' },
  ],
  route: {
    rules: [{ ip_is_private: true, outbound: 'DIRECT' }],
    final: 'PROXY',
    auto_detect_interface: true,
  },
};

export const DEFAULT_MIHOMO: Record<string, unknown> = {
  'mixed-port': 7890,
  'allow-lan': false,
  mode: 'rule',
  'log-level': 'info',
  'proxy-groups': [
    { name: 'PROXY', type: 'select', proxies: ['AUTO'] },
    { name: 'AUTO', type: 'url-test', url: 'https://www.gstatic.com/generate_204', interval: 300, proxies: ['{all}'] },
  ],
  rules: ['GEOIP,LAN,DIRECT,no-resolve', 'GEOIP,CN,DIRECT', 'MATCH,PROXY'],
};

/** 新建模板时的骨架文本（按类型），含占位符。 */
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
