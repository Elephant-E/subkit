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
  const prefix =
    type === 'udp' ? '' :
    type === 'tcp' ? 'tcp://' :
    type === 'tls' ? 'tls://' :
    type === 'https' ? 'https://' :
    type === 'quic' ? 'quic://' :
    type === 'h3' ? 'h3://' :
    server.address ? '' : 'udp://';
  let addr = `${prefix}${host}${server.path ? `/${String(server.path).replace(/^\//, '')}` : ''}`;
  if (server.address) addr = String(server.address);
  if (server.detour) out.detour = server.detour;
  return { ...out, address: addr };
}

function toTypedServer(server: AnyObj, fakeip: AnyObj | undefined): AnyObj | null {
  if (server.type) return server;
  const address = String(server.address ?? '');
  if (!address) return null;
  const out: AnyObj = { tag: server.tag };
  if (address === 'local') return { ...out, type: 'local' };
  if (address === 'fakeip') {
    const v4 = (server.inet4_range as string | undefined) ?? (fakeip?.inet4_range as string | undefined);
    const v6 = (server.inet6_range as string | undefined) ?? (fakeip?.inet6_range as string | undefined);
    return {
      ...out,
      type: 'fakeip',
      ...(v4 ? { inet4_range: v4 } : {}),
      ...(v6 ? { inet6_range: v6 } : {}),
    };
  }
  const m = /^([a-z0-9]+):\/\/(.*)$/i.exec(address);
  const kind = m ? m[1].toLowerCase() : 'udp';
  const rest = m ? m[2] : address;
  const [rawHost, ...pathParts] = rest.split('/');
  out.type = kind === 'tcp' || kind === 'tls' || kind === 'https' || kind === 'quic' || kind === 'h3' ? kind : 'udp';
  const portMatch = /^(.*):(\d+)$/.exec(rawHost);
  out.server = portMatch ? portMatch[1] : rawHost;
  if (portMatch) out.server_port = Number(portMatch[2]);
  if (pathParts.length > 0 && (kind === 'https' || kind === 'h3')) out.path = '/' + pathParts.join('/');
  if (server.detour) out.detour = server.detour;
  return out;
}

export function adaptDns(config: AnyObj, version: SingboxVersion): void {
  const cap = capability(version);
  const dns = config.dns as AnyObj | undefined;
  if (!dns) return;
  const servers = dns.servers as AnyObj[] | undefined;
  if (!Array.isArray(servers)) return;

  if (cap.dnsFormat === 'legacy') {
    const fakeip: AnyObj = {};
    const converted: AnyObj[] = [];
    const resolverTag = servers.find((s) => s.tag)?.tag;
    for (const s of servers) {
      if (!s.type && s.address) {
        if (s.address === 'fakeip') {
          if (s.inet4_range) fakeip.inet4_range = s.inet4_range;
          if (s.inet6_range) fakeip.inet6_range = s.inet6_range;
          converted.push({ tag: s.tag, address: 'fakeip' });
        } else {
          converted.push(s);
        }
        continue;
      }
      if (s.type === 'fakeip') {
        if (s.inet4_range) fakeip.inet4_range = s.inet4_range;
        if (s.inet6_range) fakeip.inet6_range = s.inet6_range;
        converted.push({ tag: s.tag, address: 'fakeip' });
        continue;
      }
      if (s.type === 'dhcp') {
        converted.push({ tag: s.tag, address: 'local' });
        continue;
      }
      const item = toLegacyAddress(s);
      if (!item) continue;
      if (resolverTag && s.tag !== resolverTag && item.address !== 'local') item.address_resolver = resolverTag;
      converted.push(item);
    }
    // typed dhcp 在 1.11 不存在：降级为 local，避免 dns.final 悬空
    const kept = converted.filter((x) => x && x.tag);
    const has = (tag: unknown) => kept.some((x) => x.tag === tag);
    if (dns.final && !has(dns.final)) {
      const local = kept.find((x) => x.address === 'local') ?? kept[0];
      if (local) dns.final = local.tag;
      else delete dns.final;
    }
    dns.servers = kept;
    if (Object.keys(fakeip).length > 0) dns.fakeip = { enabled: true, ...fakeip };
    return;
  }

  const rules = dns.rules as AnyObj[] | undefined;
  if (Array.isArray(rules)) {
    const migrated: AnyObj[] = [];
    for (const rule of rules) {
      const next = { ...rule };
      delete next.outbound;
      delete next.disable_cache;
      if (Object.keys(next).length > 0) migrated.push(next);
    }
    if (migrated.length > 0) dns.rules = migrated;
    else delete dns.rules;
  }

  const fakeipCfg = dns.fakeip as AnyObj | undefined;
  const typed: AnyObj[] = [];
  for (const s of servers) {
    const item = toTypedServer(s, fakeipCfg);
    if (item) typed.push(item);
  }
  dns.servers = typed.filter((x) => x && x.tag);
  const typedServers = dns.servers as AnyObj[];
  if (dns.final && !typedServers.some((x) => x.tag === dns.final)) {
    const first = typedServers[0];
    if (first) dns.final = first.tag;
    else delete dns.final;
  }
  if (fakeipCfg && dns.fakeip) delete dns.fakeip;
}
