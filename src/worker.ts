import { handleRequest } from './server/router.ts';
import { CloudflareKV } from './store/kv.ts';

export default {
  async fetch(request: Request, env: { SUBKIT_KV: never; ADMIN_PATH?: string }): Promise<Response> {
    return handleRequest(request, {
      KV: new CloudflareKV(env.SUBKIT_KV),
      ADMIN_PATH: env.ADMIN_PATH,
    });
  },
};
