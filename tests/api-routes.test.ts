import { test, beforeEach } from 'node:test';
import assert from 'node:assert';
import { handleRequest } from '../src/server/router.ts';
import { panelCookieValue } from '../src/server/secure.ts';
import { MemoryKV } from '../src/store/kv.ts';
import { CLIENTS } from '../src/shared/clients.ts';
import './dev-flags.ts';

let kv = new MemoryKV();
const env = { get KV() { return kv; }, ADMIN_PATH: 'panel', ALLOW_PRIVATE_SOURCES: '1', SSRF_DNS_CHECK: '0' };
let cookie = '';

async function req(path: string, init: RequestInit = {}) {
  if (!cookie) cookie = `subkit_panel=${await panelCookieValue('panel')}`;
  const headers = new Headers(init.headers ?? {});
  if (!headers.has('cookie')) headers.set('cookie', cookie);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  return new Request(`http://localhost${path}`, { ...init, headers });
}

const json = async (r: Response) => (await r.json()) as Record<string, never>;

beforeEach(async () => {
  kv = new MemoryKV();
  cookie = '';
  await handleRequest(await req('/api/settings', { method: 'PUT', body: JSON.stringify({ enabled: true, manualNodes: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.1.1.1:8388#A'] }) }), env);
});

test('GET /api/clients 返回全部客户端元数据', async () => {
  const data = await json(await handleRequest(await req('/api/clients'), env));
  assert.equal((data.items as unknown as unknown[]).length, CLIENTS.length);
  const first = (data.items as unknown as { kind: string }[])[0];
  assert.ok(first.kind);
});

test('GET /api/skeleton 每种类型都有骨架', async () => {
  for (const c of CLIENTS) {
    const data = await json(await handleRequest(await req(`/api/skeleton?kind=${c.kind}`), env));
    assert.equal(data.ok, true);
    assert.ok(String(data.content).length > 5, `${c.kind} 骨架为空`);
  }
});

test('POST /api/validate 报错带行列', async () => {
  const ok = await json(await handleRequest(await req('/api/validate', { method: 'POST', body: JSON.stringify({ core: 'singbox', content: '{"outbounds":[]}' }) }), env));
  assert.equal(ok.ok, true);

  const bad = await json(await handleRequest(await req('/api/validate', { method: 'POST', body: JSON.stringify({ core: 'mihomo', content: 'a:\n  - b\n   c: d\n' }) }), env));
  assert.equal(bad.ok, false);
  assert.ok((bad.error as unknown as { line: number }).line >= 1);
});

test('POST /api/format 重排内容', async () => {
  const data = await json(await handleRequest(await req('/api/format', { method: 'POST', body: JSON.stringify({ core: 'singbox', content: '{"outbounds":[]}' }) }), env));
  assert.equal(data.ok, true);
  assert.match(String(data.content), /\n  "outbounds"/);
});

test('GET /api/settings 不回传内部 version 字段', async () => {
  const data = await json(await handleRequest(await req('/api/settings'), env));
  assert.equal((data.item as unknown as Record<string, unknown>).version, undefined);
});

test('GET /api/nodes 与 /api/status 结构', async () => {
  const nodes = await json(await handleRequest(await req('/api/nodes'), env));
  assert.equal(nodes.ok, true);
  assert.ok(Array.isArray(nodes.items));
  assert.equal(typeof nodes.clients, 'object');

  const status = await json(await handleRequest(await req('/api/status'), env));
  assert.equal(status.ok, true);
  assert.ok(Array.isArray(status.sourceStatus));
  assert.equal(typeof status.enabled, 'boolean');
});

test('PUT /api/sources 校验数组', async () => {
  const bad = await handleRequest(await req('/api/sources', { method: 'PUT', body: JSON.stringify({ sources: 'nope' }) }), env);
  assert.equal(bad.status, 400);

  const ok = await handleRequest(await req('/api/sources', { method: 'PUT', body: JSON.stringify({ sources: ['https://example.com/sub'] }) }), env);
  assert.equal(ok.status, 200);
});

test('方法不允许时返回 405', async () => {
  assert.equal((await handleRequest(await req('/api/clients', { method: 'POST' }), env)).status, 405);
  assert.equal((await handleRequest(await req('/api/skeleton', { method: 'DELETE' }), env)).status, 405);
});

test('未知 /api 路径 404，未鉴权 401', async () => {
  assert.equal((await handleRequest(await req('/api/nope'), env)).status, 404);
  const anon = new Request('http://localhost/api/clients');
  assert.equal((await handleRequest(anon, env)).status, 401);
});

test('POST /api/parse 同时返回可导入链接', async () => {
  const yaml = 'proxies:\n  - name: A\n    type: ss\n    server: 1.1.1.1\n    port: 8388\n    cipher: aes-256-gcm\n    password: p\n';
  const data = await json(await handleRequest(await req('/api/parse', { method: 'POST', body: JSON.stringify({ text: yaml }) }), env));
  assert.equal(data.ok, true);
  assert.equal(data.count, 1);
  assert.equal(data.exported, 1);
  assert.match(String((data.uris as unknown as string[])[0]), /^ss:\/\//);

  const jsonCfg = JSON.stringify({ outbounds: [{ type: 'shadowsocks', tag: 'B', server: '2.2.2.2', server_port: 8388, method: 'aes-256-gcm', password: 'p' }] });
  const data2 = await json(await handleRequest(await req('/api/parse', { method: 'POST', body: JSON.stringify({ text: jsonCfg }) }), env));
  assert.equal(data2.count, 1);
});

test('ingest：URI 列表 / base64 / Clash / sing-box 都能统一成节点', async () => {
  const { ingest, importableUris } = await import('../src/server/ingest.ts');
  const uri = 'ss://YWVzLTI1Ni1nY206cGFzczE@1.1.1.1:8388#A';
  assert.equal(ingest(uri).nodes.length, 1);
  assert.equal(ingest(Buffer.from(uri).toString('base64')).nodes.length, 1);
  const clash = 'proxies:\n  - name: B\n    type: ss\n    server: 2.2.2.2\n    port: 8388\n    cipher: aes-256-gcm\n    password: p\n';
  assert.equal(ingest(clash).nodes.length, 1);
  assert.equal(importableUris(ingest(clash).nodes).length, 1);
  assert.equal(ingest('这不是节点').nodes.length, 0);
});

test('按名称选用配置：?sb=名称 命中，未知名称 404', async () => {
  const make = async (name: string) => {
    const r = await json(await handleRequest(await req('/api/configs', {
      method: 'POST',
      body: JSON.stringify({ name, core: 'singbox', content: '{"outbounds":[{"type":"selector","tag":"P","outbounds":["{all}"]},{"type":"direct","tag":"DIRECT"}],"route":{"final":"P"}}' }),
    }), env));
    return (r.item as unknown as { id: string }).id;
  };
  const def = await make('默认');
  const other = await make('公司路由');
  await handleRequest(await req('/api/settings', { method: 'PUT', body: JSON.stringify({ bindings: { singbox: def } }) }), env);
  const token = ((await json(await handleRequest(await req('/api/settings'), env))).item as unknown as { token: string }).token;

  const byDefault = await handleRequest(await req(`/sub?token=${token}&sb`), env);
  assert.equal(byDefault.status, 200);
  assert.ok((await byDefault.text()).includes('"P"'));

  const byName = await handleRequest(await req(`/sub?token=${token}&sb=${encodeURIComponent('公司路由')}`), env);
  assert.equal(byName.status, 200);

  const missing = await handleRequest(await req(`/sub?token=${token}&sb=${encodeURIComponent('不存在')}`), env);
  assert.equal(missing.status, 404);
  assert.ok(other);
});
