/** sing-box 版本能力表：只声明与基线不同的部分。 */
export const VERSIONS = ['1.11', '1.12', '1.13', '1.14', '1.15'] as const;
export type SingboxVersion = (typeof VERSIONS)[number];

/** 未指定版本时使用的默认版本。 */
export const LATEST: SingboxVersion = '1.15';

export type Capability = {
  dnsFormat: 'legacy' | 'typed';
  wireguardEndpoint: boolean;
  tunAddressField: 'address';
};

/** 1.12 起的基线能力；更早版本在 OVERRIDES 里声明差异。 */
const BASE: Capability = { dnsFormat: 'typed', wireguardEndpoint: true, tunAddressField: 'address' };

const OVERRIDES: Partial<Record<SingboxVersion, Partial<Capability>>> = {
  '1.11': { dnsFormat: 'legacy' },
};

export function capability(version: SingboxVersion): Capability {
  return { ...BASE, ...OVERRIDES[version] };
}

export function isKnownVersion(input: string): input is SingboxVersion {
  return (VERSIONS as readonly string[]).includes(input);
}

/** 从任意含版本号的字符串里解析；无法识别返回 null（由调用方决定默认值）。 */
export function parseVersion(input: string | undefined): SingboxVersion | null {
  const key = (input ?? '').match(/(\d+\.\d+)/)?.[1];
  return key && isKnownVersion(key) ? key : null;
}

/** 每个协议最早支持的版本；不在表里的协议从 1.11 起都支持。 */
const TYPE_MIN: Partial<Record<string, SingboxVersion>> = {
  shadowtls: '1.11',
  anytls: '1.12',
};

export function isTypeSupported(type: string, version: SingboxVersion): boolean {
  const min = TYPE_MIN[type];
  return min ? Number(version) >= Number(min) : true;
}
