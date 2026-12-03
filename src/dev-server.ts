import { createServer } from 'node:http';
import { handleRequest } from './server/router.ts';
import { setAllowPrivateSources } from './server/nodes.ts';
import { setDnsCheckEnabled } from './server/ssrf.ts';
import { FileKV } from './store/file-kv.ts';

// 本地开发：允许内网订阅源、跳过目标 DNS 校验（线上入口不会调用这两个开关）
setAllowPrivateSources(true);
setDnsCheckEnabled(false);

const port = Number(process.env.PORT ?? 8787);
const kv = new FileKV(process.env.DATA_DIR ?? './.data');
const adminPath = (process.env.ADMIN_PATH ?? '').trim();
console.log(`管理页: http://127.0.0.1:${port}/${adminPath || '（未配置 ADMIN_PATH）'}`);

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  let body: Buffer | undefined;
  try {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += (chunk as Buffer).length;
      if (size > 2 * 1024 * 1024) {
        res.writeHead(413, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('payload too large');
        return;
      }
      chunks.push(chunk as Buffer);
    }
    body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('bad request body');
    return;
  }

  const request = new Request(url.toString(), {
    method: req.method,
    headers: req.headers as Record<string, string>,
    body: body && req.method !== 'GET' && req.method !== 'HEAD' ? body : undefined,
  });

  try {
    const response = await handleRequest(request, {
      KV: kv,
      FETCH_PROXY: process.env.FETCH_PROXY,
      SUB_NAME: process.env.SUB_NAME,
      ADMIN_PATH: process.env.ADMIN_PATH,
      PANEL_SALT: process.env.PANEL_SALT,
    });
    res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
    const buf = Buffer.from(await response.arrayBuffer());
    res.end(buf);
  } catch (err) {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(`internal error: ${(err as Error).message}`);
  }
});

server.listen(port, () => console.log(`subkit dev server: http://127.0.0.1:${port}`));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
