import { handleRequest } from './server/router.ts';
import { CloudflareKV } from './store/kv.ts';

export default {
  async fetch(request: Request, env: { SUBKIT_KV: never; FETCH_PROXY?: string; SUB_UPDATE_INTERVAL?: string; SUB_NAME?: string; TG_TOKEN?: string; TG_ID?: string; TRUST_PROXY?: string; ADMIN_PATH?: string; PANEL_SALT?: string; RATE_LIMIT_SUB?: string; RATE_LIMIT_ADMIN?: string; RATE_LIMIT_WINDOW?: string; SSRF_DNS_CHECK?: string }): Promise<Response> {
    return handleRequest(request, {
      KV: new CloudflareKV(env.SUBKIT_KV),
      FETCH_PROXY: env.FETCH_PROXY,
      SUB_UPDATE_INTERVAL: env.SUB_UPDATE_INTERVAL,
      SUB_NAME: env.SUB_NAME,
      TG_TOKEN: env.TG_TOKEN,
      TG_ID: env.TG_ID,
      TRUST_PROXY: env.TRUST_PROXY,
      ADMIN_PATH: env.ADMIN_PATH,
      RATE_LIMIT_SUB: env.RATE_LIMIT_SUB,
      RATE_LIMIT_ADMIN: env.RATE_LIMIT_ADMIN,
      RATE_LIMIT_WINDOW: env.RATE_LIMIT_WINDOW,
      PANEL_SALT: env.PANEL_SALT,
    });
  },
};
