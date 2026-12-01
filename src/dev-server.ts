import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { handleRequest } from './server/router.ts';
import { FileKV } from './store/kv.ts';

const port = Number(process.env.PORT ?? 8787);
const kv = new FileKV(process.env.DATA_DIR ?? './.data');
const adminToken = process.env.ADMIN_TOKEN ?? randomUUID().replace(/-/g, '').slice(0, 12);
if (!process.env.ADMIN_TOKEN) {
  console.log(`ADMIN_TOKEN 未设置，本次启动临时生成: ${adminToken}`);
  console.log(`管理页: http://127.0.0.1:${port}/admin?token=${adminToken}`);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  let body: Buffer | undefined;
  try {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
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
      ACCESS_TOKEN: process.env.ACCESS_TOKEN,
      SUB_UPDATE_INTERVAL: process.env.SUB_UPDATE_INTERVAL,
      SUB_NAME: process.env.SUB_NAME,
      ADMIN_TOKEN: adminToken,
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
