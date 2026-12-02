import { test } from 'node:test';
import assert from 'node:assert';
import { handleRequest, resetRateLimit } from '../src/server/router.ts';
import { MemoryKV } from '../src/store/kv.ts';
import { panelCookieValue } from '../src/server/secure.ts';
import { getSettings, putSettings, putSources } from '../src/store/settings.ts';
import { listConfigs, saveConfig } from '../src/store/configs.ts';
import worker from '../src/worker.ts';

const ADMIN = 'adm';

let PANEL_COOKIE = '';

async function req(path: string, init?: RequestInit) {
  if (!PANEL_COOKIE) PANEL_COOKIE = await panelCookieValue('panel');
  const headers = new Headers(init?.headers ?? {});
  if (!headers.has('cookie')) headers.set('cookie', `subkit_panel=${PANEL_COOKIE}`);
  return new Request(`http://localhost${path}`, { ...init, headers });
}

function flakyKV(inner: MemoryKV, failOn: (op: string) => boolean) {
  return {
    get: async (k: string) => { if (failOn('get')) throw new Error('kv get down'); return inner.get(k); },
    put: async (k: string, v: string) => { if (failOn('put')) throw new Error('kv put down'); return inner.put(k, v); },
    delete: async (k: string) => { if (failOn('delete')) throw new Error('kv delete down'); return inner.delete(k); },
    list: async (p: string) => { if (failOn('list')) throw new Error('kv list down'); return inner.list(p); },
  };
}

test('坏 settings 会备份并回落到默认值', async () => {
  const kv = new MemoryKV();
  await kv.put('settings', '{broken');
  const s = await getSettings(kv);
  assert.equal(s.enabled, false);
  const keys = await kv.list('settings:corrupt');
  assert.equal(keys.length, 1);
  // 再读一次不重复写备份
  await getSettings(kv);
  assert.equal((await kv.list('settings:corrupt')).length, 1);
});

test('KV 写失败时 API 返回 500 且不吞错', async () => {
  const inner = new MemoryKV();
  const env = { KV: flakyKV(inner, (op) => op === 'put') as never, ADMIN_PATH: 'panel', ALLOW_PRIVATE_SOURCES: '1', SSRF_DNS_CHECK: '0' };
  const res = await handleRequest(
    await req('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled: true }) }),
    env as never,
  );
  assert.equal(res.status, 500);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('KV 读失败时列表接口 500', async () => {
  const inner = new MemoryKV();
  const env = { KV: flakyKV(inner, (op) => op === 'list') as never, ADMIN_PATH: 'panel', ALLOW_PRIVATE_SOURCES: '1', SSRF_DNS_CHECK: '0' };
  const res = await handleRequest(await req('/api/configs'), env as never);
  assert.equal(res.status, 500);
});

test('配置列表在 meta 损坏时降级', async () => {
  const kv = new MemoryKV();
  await saveConfig(kv, { name: 'x', core: 'singbox', content: '{"outbounds":[]}' });
  await kv.put('config-meta:bad', '{not json');
  const list = await listConfigs(kv);
  assert.ok(list.some((c) => c.name === '(损坏)'));
});

test('限流阈值可配置', async () => {
  resetRateLimit();
  const kv = new MemoryKV();
  const env = { KV: kv, ADMIN_PATH: 'panel', ALLOW_PRIVATE_SOURCES: '1', SSRF_DNS_CHECK: '0', RATE_LIMIT_SUB: '2' };
  await handleRequest(await req('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled: true }) }), env as never);
  await handleRequest(await req('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ manualNodes: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A'] }) }), env as never);
  const item = (await (await handleRequest(await req('/api/settings'), env as never)).json()).item;
  const codes: number[] = [];
  for (let i = 0; i < 4; i += 1) codes.push((await handleRequest(new Request(`http://localhost/sub?token=${item.token}&sub`), env as never)).status);
  assert.deepEqual(codes, [200, 200, 429, 429]);
});

test('Worker 入口透传 env 并能响应', async () => {
  const kv = new MemoryKV();
  const res = await worker.fetch(new Request('http://localhost/api/health'), { SUBKIT_KV: kv as never });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ok, true);
});

test('Worker 入口：绑定不存在时订阅 404', async () => {
  const kv = new MemoryKV();
  await putSettings(kv, { enabled: true, token: 'tok', bindings: { singbox: 'gone' } });
  await putSources(kv, ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A']);
  const res = await worker.fetch(new Request('http://localhost/tok?sb'), { SUBKIT_KV: kv as never });
  assert.equal(res.status, 404);
});
