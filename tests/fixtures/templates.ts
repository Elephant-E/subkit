/** 测试用最小模板（生产不再内置默认模板）。 */
export const TEST_SINGBOX = {
  log: { level: 'info' },
  dns: { servers: [{ tag: 'dns_local', address: 'local' }], final: 'dns_local' },
  outbounds: [{ type: 'selector', tag: 'PROXY', outbounds: ['{all}'] }, { type: 'direct', tag: 'DIRECT' }],
  route: { rules: [], final: 'PROXY' },
} as Record<string, unknown>;

export const TEST_MIHOMO = {
  'mixed-port': 7890,
  'proxy-groups': [{ name: 'PROXY', type: 'select', proxies: ['{all}'] }],
  rules: ['MATCH,PROXY'],
} as Record<string, unknown>;
