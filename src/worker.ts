import { handleRequest } from './server/router.ts';
import { CloudflareKV } from './store/kv.ts';

export default {
  async fetch(request: Request, env: { SUBKIT_KV: never; FETCH_PROXY?: string }): Promise<Response> {
    return handleRequest(request, { KV: new CloudflareKV(env.SUBKIT_KV), FETCH_PROXY: env.FETCH_PROXY });
  },
};
