import { handleRequest } from './server/router.ts';
import { CloudflareKV } from './store/kv.ts';

export default {
  async fetch(request: Request, env: { SUBKIT_KV: never; FETCH_PROXY?: string; SUB_NAME?: string; ADMIN_PATH?: string; PANEL_SALT?: string }): Promise<Response> {
    return handleRequest(request, {
      KV: new CloudflareKV(env.SUBKIT_KV),
      FETCH_PROXY: env.FETCH_PROXY,
      SUB_NAME: env.SUB_NAME,
      ADMIN_PATH: env.ADMIN_PATH,
      PANEL_SALT: env.PANEL_SALT,
    });
  },
};
