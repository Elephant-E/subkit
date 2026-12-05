import { ConfigError } from '../errors.ts';
import { capability, type SingboxVersion } from '../version.ts';

type AnyObj = Record<string, unknown>;

function toLegacyAddress(server: AnyObj): AnyObj | null {
  const tag = server.tag;
  const type = String(server.type ?? '');
  const out: AnyObj = { tag };
  if (type === 'local') return { ...out, address: 'local', detour: server.detour };
  if (type === 'fakeip') return { ...out, address: 'fakeip', inet4_range: server.inet4_range, inet6_range: server.inet6_range };
  const host = String(server.server ?? '');
  if (!host) return null;
  const PREFIX: Record<string, string> = {
    udp: '', tcp: 'tcp://', tls: 'tls://', https: 'https://', quic: 'quic://', h3: 'h3://',
  };
  const prefix = PREFIX[type];
  if (prefix === undefined) return null;
  let addr = `${prefix}${host}${server.path ? `/${String(server.path).replace(/^\//, '')}` : ''}`;
  if (server.address) addr = String(server.address);
  if (server.detour) out.detour = server.detour;
  return { ...out, address: addr };
}

function toTypedServer(server: AnyObj, fakeip: AnyObj | undefined): AnyObj | null {
  if (server.type) return server;
  const address = String(server.address ?? '');
  if (!address) return null;
  const rest: AnyObj = {};
  if (server.detour) rest.detour = server.detour;
  if (address === 'local') return { tag: server.tag, type: 'local', ...rest };
  if (address === 'fakeip') {
    return {
      tag: server.tag, type: 'fakeip',
      inet4_range: server.inet4_range ?? fakeip?.inet4_range,
      inet6_range: server.inet6_range ?? fakeip?.inet6_range,
      ...rest,
    };
  }
  const m = address.match(/^(?:(udp|tcp|tls|https|quic|h3):\/\/)?(.+)$/);
  if (!m) return null;
  const type = m[1] ?? 'udp';
  const rest2 = m[2];
  const slash = rest2.indexOf('/');
  const hostport = slash === -1 ? rest2 : rest2.slice(0, slash);
  const path = slash === -1 ? undefined : rest2.slice(slash + 1);
  const portMatch = hostport.match(/^(.*):(\d+)$/);
  const out: AnyObj = { tag: server.tag, type, server: portMatch ? portMatch[1] : hostport, ...rest };
  if (portMatch) out.server_port = Number(portMatch[2]);
  if (path) out.path = path;
  return out;
}

/** 只做「同一含义的两种写法」之间的语法映射；版本表达不了的一律报错。 */
export function adaptDns(config: AnyObj, version: SingboxVersion): void {
  const cap = capability(version);
  const dns = config.dns as AnyObj | undefined;
  if (!dns) return;
  const servers = dns.servers as AnyObj[] | undefined;
  if (!Array.isArray(servers)) return;

  if (cap.dnsFormat === 'legacy') {
    const fakeip: AnyObj = {};
    const converted: AnyObj[] = [];
    for (const s of servers) {
      if (!s.type && s.address === 'fakeip') {
        if (s.inet4_range) fakeip.inet4_range = s.inet4_range;
        if (s.inet6_range) fakeip.inet6_range = s.inet6_range;
        converted.push({ tag: s.tag, address: 'fakeip' });
        continue;
      }
      if (!s.type && s.address) { converted.push(s); continue; }
      if (s.type === 'fakeip') {
        if (s.inet4_range) fakeip.inet4_range = s.inet4_range;
        if (s.inet6_range) fakeip.inet6_range = s.inet6_range;
        converted.push({ tag: s.tag, address: 'fakeip' });
        continue;
      }
      const item = toLegacyAddress(s);
      if (!item) {
        throw new ConfigError(
          'unsupported_dns_type',
          `dns.servers 里的 "${String(s.type)}" 无法用 sing-box ${version} 的语法表达（需要更高版本，或改用该版本支持的写法）`,
        );
      }
      converted.push(item);
    }
    const rules = dns.rules as AnyObj[] | undefined;
    if (Array.isArray(rules)) {
      for (const rule of rules) {
        if ('server' in rule || 'action' in rule) {
          throw new ConfigError(
            'unsupported_dns_rule',
            `dns.rules 使用了 sing-box ${version} 不支持的写法（server/action）：该版本只认 outbound 字段`,
          );
        }
      }
    }
    dns.servers = converted;
    if (Object.keys(fakeip).length > 0) dns.fakeip = { enabled: true, ...fakeip };
    return;
  }

  const fakeipCfg = dns.fakeip as AnyObj | undefined;
  const typed: AnyObj[] = [];
  for (const s of servers) {
    const item = toTypedServer(s, fakeipCfg);
    if (!item) {
      throw new ConfigError('unsupported_dns_type', `dns.servers 里有一条无法识别的写法：${JSON.stringify(s)}`);
    }
    typed.push(item);
  }
  dns.servers = typed;
  delete dns.fakeip;

  const rules = dns.rules as AnyObj[] | undefined;
  if (Array.isArray(rules)) {
    dns.rules = rules.map((rule) => {
      const next = { ...rule };
      if ('outbound' in next) {
        next.server = next.outbound;
        delete next.outbound;
      }
      return next;
    });
  }

  if (typeof dns.final === 'string' && !typed.some((x) => x.tag === dns.final)) {
    throw new ConfigError('dangling_dns_final', `dns.final 指向不存在的 DNS 服务器「${String(dns.final)}」`);
  }
}
