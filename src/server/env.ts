import type { KV } from '../store/kv.ts';

export type Env = {
  KV: KV;
  ASSETS?: unknown;
  FETCH_PROXY?: string;
  SUB_UPDATE_INTERVAL?: string;
  SUB_NAME?: string;
  TG_TOKEN?: string;
  TG_ID?: string;
  TRUST_PROXY?: string;
  ADMIN_PATH?: string;
  PANEL_SALT?: string;
  ALLOW_PRIVATE_SOURCES?: string;
  SSRF_DNS_CHECK?: string;
  RATE_LIMIT_SUB?: string;
  RATE_LIMIT_ADMIN?: string;
  RATE_LIMIT_WINDOW?: string;
};
