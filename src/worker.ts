import { handleRequest } from './server/router.ts';
import { CloudflareKV } from './store/kv.ts';

export default {
  async fetch(request: Request, env: { SUBKIT_KV: never }): Promise<Response> {
    return handleRequest(request, { KV: new CloudflareKV(env.SUBKIT_KV) });
  },
};
