import type { ProxyNode } from '../../parsers/types.ts';

type AnyObj = Record<string, unknown>;

export function toTls(p: AnyObj, assumeTls = false): ProxyNode['tls'] | undefined {
  const hasTlsFields =
    p.tls !== undefined ||
    p.servername !== undefined ||
    p.sni !== undefined ||
    p['server-name'] !== undefined ||
    p.alpn !== undefined ||
    p['skip-cert-verify'] !== undefined ||
    p['client-fingerprint'] !== undefined ||
    p['reality-opts'] !== undefined;
  if (!hasTlsFields && !assumeTls) return undefined;
  const tls: NonNullable<ProxyNode['tls']> = { enabled: assumeTls ? p.tls !== false : Boolean(p.tls) || p['reality-opts'] !== undefined };
  const sni = (p.servername ?? p.sni ?? p['server-name']) as string | undefined;
  if (sni) tls.server_name = sni;
  if (p['skip-cert-verify']) tls.insecure = true;
  if (Array.isArray(p.alpn)) tls.alpn = p.alpn as string[];
  const fp = p['client-fingerprint'] as string | undefined;
  if (fp) tls.utls = { enabled: true, fingerprint: fp };
  const reality = p['reality-opts'] as AnyObj | undefined;
  if (reality) {
    tls.reality = {
      enabled: true,
      public_key: String(reality['public-key'] ?? ''),
      ...(reality['short-id'] ? { short_id: String(reality['short-id']) } : {}),
    };
  }
  return tls;
}
