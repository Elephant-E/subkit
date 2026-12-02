import { handleRequest } from './server/router.ts';
import { CloudflareKV } from './store/kv.ts';

export default {
  async fetch(request: Request, env: { SUBKIT_KV: never; FETCH_PROXY?: string; SUB_UPDATE_INTERVAL?: string; SUB_NAME?: string; ADMIN_TOKEN?: string; TG_TOKEN?: string; TG_ID?: string; TRUST_PROXY?: string; ADMIN_PATH?: string }): Promise<Response> {
    return handleRequest(request, {
      KV: new CloudflareKV(env.SUBKIT_KV),
      FETCH_PROXY: env.FETCH_PROXY,
      SUB_UPDATE_INTERVAL: env.SUB_UPDATE_INTERVAL,
      SUB_NAME: env.SUB_NAME,
      ADMIN_TOKEN: env.ADMIN_TOKEN,
      TG_TOKEN: env.TG_TOKEN,
      TG_ID: env.TG_ID,
      TRUST_PROXY: env.TRUST_PROXY,
      ADMIN_PATH: env.ADMIN_PATH,
    });
  },
};
