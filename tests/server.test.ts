import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { handleRequest } from '../src/server/router.ts';
import { MemoryKV } from '../src/store/kv.ts';

const kv = new MemoryKV();
const env = { KV: kv };
const corpus = readFileSync(new URL('./corpus.txt', import.meta.url), 'utf8');

const SB_TEMPLATE = JSON.stringify({
  outbounds: [
    { type: 'selector', tag: 'PROXY', outbounds: ['{all}'] },
    { type: 'direct', tag: 'DIRECT' },
  ],
});

function req(path: string, init?: RequestInit) {
  return new Request(`http://localhost${path}`, init);
}

async function createConfig(name = 'c1', content = SB_TEMPLATE, core = 'singbox') {
  const res = await handleRequest(
    req('/api/configs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, core, version: '1.15', content }),
    }),
    env,
  );
  return (await res.json()).item;
}

test('首页返回 HTML', async () => {
  const res = await handleRequest(req('/'), env);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes('subkit'));
});

test('默认没有任何配置', async () => {
  const res = await handleRequest(req('/api/configs'), env);
  const data = await res.json();
  assert.deepEqual(data.items, []);
});

test('没有配置时生成被拒绝', async () => {
  const res = await handleRequest(
    req('/api/build', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sources: 'ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A' }),
    }),
    env,
  );
  const data = await res.json();
  assert.equal(data.ok, false);
  assert.ok(String(data.message).includes('配置'));
});

test('配置 CRUD 与生成', async () => {
  const created = await createConfig();
  assert.ok(created.id);

  const upd = await handleRequest(
    req(`/api/configs/${created.id}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'renamed', core: 'singbox', version: '1.15', content: SB_TEMPLATE }),
    }),
    env,
  );
  assert.equal((await upd.json()).item.name, 'renamed');

  const build = await handleRequest(
    req('/api/build', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ configId: created.id, sources: corpus }),
    }),
    env,
  );
  const out = await build.json();
  assert.equal(out.ok, true);
  assert.ok(out.nodeCount > 0);

  const del = await handleRequest(req(`/api/configs/${created.id}`, { method: 'DELETE' }), env);
  assert.equal(del.status, 200);
  const after = await handleRequest(req(`/api/configs/${created.id}`), env);
  assert.equal(after.status, 404);
});

test('预设与短链订阅', async () => {
  const config = await createConfig('preset-cfg');
  const create = await handleRequest(
    req('/api/presets', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'p1', configId: config.id, sources: corpus.split('\n').slice(0, 3) }),
    }),
    env,
  );
  const created = await create.json();
  assert.equal(created.ok, true);
  const short = created.short;

  const sub = await handleRequest(req(`/s/${short}`), env);
  assert.equal(sub.status, 200);
  assert.ok((await sub.text()).includes('"outbounds"'));

  const del = await handleRequest(req(`/api/presets/${created.item.id}`, { method: 'DELETE' }), env);
  assert.equal(del.status, 200);
});

test('订阅地址按 UA 返回不同内核格式', async () => {
  const sb = await createConfig('双内核-sb', SB_TEMPLATE, 'singbox');
  const alt = await createConfig('双内核-mh', 'mixed-port: 7899\nmode: rule\nproxy-groups:\n  - name: PROXY\n    type: select\n    proxies: [\"{all}\"]\nrules:\n  - MATCH,PROXY\n', 'mihomo');
  const create = await handleRequest(
    req('/api/presets', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'ua', configId: sb.id, altConfigId: alt.id, sources: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A'] }),
    }),
    env,
  );
  const short = (await create.json()).short;

  const clash = await handleRequest(req(`/s/${short}`, { headers: { 'user-agent': 'clash-verge/v2.0.0' } }), env);
  assert.ok((clash.headers.get('content-type') || '').includes('yaml'));

  const sbox = await handleRequest(req(`/s/${short}`, { headers: { 'user-agent': 'SFM/1.11.0 (sing-box 1.11.0)' } }), env);
  assert.ok((sbox.headers.get('content-type') || '').includes('json'));
});

test('旧路径需要 config 参数', async () => {
  const res = await handleRequest(req('/config/ss%3A%2F%2FYWVzLTI1Ni1nY206cGFzczE%401.2.3.4%3A8388%23A'), env);
  assert.equal(res.status, 400);
});

test('未知路径 404', async () => {
  const res = await handleRequest(req('/nope'), env);
  assert.equal(res.status, 404);
});
