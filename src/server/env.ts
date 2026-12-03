import type { KV } from '../store/kv.ts';

export type Env = {
  KV: KV;
  ASSETS?: unknown;
  ADMIN_PATH?: string;
  PANEL_SALT?: string;
};
