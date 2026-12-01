export type SingboxVersion = '1.11' | '1.12' | '1.13' | '1.14' | '1.15';

export type Capability = {
  dnsFormat: 'legacy' | 'typed';
  wireguardEndpoint: boolean;
  tunAddressField: 'address';
};

const TABLE: Record<SingboxVersion, Capability> = {
  '1.11': { dnsFormat: 'legacy', wireguardEndpoint: true, tunAddressField: 'address' },
  '1.12': { dnsFormat: 'typed', wireguardEndpoint: true, tunAddressField: 'address' },
  '1.13': { dnsFormat: 'typed', wireguardEndpoint: true, tunAddressField: 'address' },
  '1.14': { dnsFormat: 'typed', wireguardEndpoint: true, tunAddressField: 'address' },
  '1.15': { dnsFormat: 'typed', wireguardEndpoint: true, tunAddressField: 'address' },
};

export const SINGBOX_VERSIONS = Object.keys(TABLE) as SingboxVersion[];

export function capability(v: SingboxVersion): Capability {
  return TABLE[v] ?? TABLE['1.15'];
}

export function parseVersion(input: string | undefined): SingboxVersion {
  const m = (input ?? '').match(/(\d+\.\d+)/);
  const key = m?.[1] as SingboxVersion | undefined;
  return key && key in TABLE ? key : '1.15';
}

const TYPE_MIN: Record<string, SingboxVersion> = {
  shadowtls: '1.11',
  anytls: '1.12',
  tailcat: '1.15',
};

export function isTypeSupported(type: string, version: SingboxVersion): boolean {
  const min = TYPE_MIN[type];
  if (!min) return true;
  return Number(version) >= Number(min);
}
