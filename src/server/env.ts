import type { KV } from '../store/kv.ts';

export type Env = {
  KV: KV;
  ASSETS?: unknown;
  FETCH_PROXY?: string;
  SUB_NAME?: string;
  ADMIN_PATH?: string;
  PANEL_SALT?: string;
};
