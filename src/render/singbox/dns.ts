import { ConfigError } from '../errors.ts';
import type { SingboxVersion } from '../version.ts';

type AnyObj = Record<string, unknown>;

/** 1.11 用 legacy DNS 语法（address），1.12+ 用 typed（type）。平台只校验，不改写。 */
function isLegacyDns(version: SingboxVersion): boolean {
  return version === '1.11';
}

export function validateDns(config: AnyObj, version: SingboxVersion): void {
  const dns = config.dns as AnyObj | undefined;
  if (!dns) return;
  const servers = dns.servers as AnyObj[] | undefined;
  if (!Array.isArray(servers)) return;

  const legacy = isLegacyDns(version);
  const problems: string[] = [];

  servers.forEach((s, i) => {
    const hasType = typeof s.type === 'string';
    const hasAddress = typeof s.address === 'string';
    if (legacy) {
      if (hasType) problems.push(`dns.servers[${i}].type（1.11 只认 address）`);
      if (!hasType && !hasAddress) problems.push(`dns.servers[${i}] 缺少 address`);
    } else {
      if (hasAddress) problems.push(`dns.servers[${i}].address（1.12+ 只认 type）`);
      if (!hasType && !hasAddress) problems.push(`dns.servers[${i}] 缺少 type`);
    }
  });

  if (legacy && dns.fakeip !== undefined) {
    // legacy 版本的 fakeip 段在 dns.fakeip，允许存在
  }
  if (!legacy && dns.fakeip !== undefined) {
    problems.push('dns.fakeip（1.12+ 的 fakeip 写在 dns.servers 里）');
  }

  const rules = dns.rules as AnyObj[] | undefined;
  if (Array.isArray(rules)) {
    rules.forEach((rule, i) => {
      if (legacy) {
        if ('server' in rule) problems.push(`dns.rules[${i}].server（1.11 只认 outbound）`);
        if ('action' in rule) problems.push(`dns.rules[${i}].action（1.11 不支持）`);
      } else {
        if ('outbound' in rule) problems.push(`dns.rules[${i}].outbound（1.12+ 只认 server）`);
      }
    });
  }

  const finalTag = dns.final;
  if (typeof finalTag === 'string' && !servers.some((s) => s.tag === finalTag)) {
    problems.push(`dns.final 指向不存在的服务器「${finalTag}」`);
  }

  if (problems.length > 0) {
    throw new ConfigError(
      'dns_not_supported_by_version',
      `这份 DNS 配置不能用于 sing-box ${version}：${problems.join('、')}。请按该版本语法改写配置`,
    );
  }
}
