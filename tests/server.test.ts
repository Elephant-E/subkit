import { test, beforeEach } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { handleRequest } from '../src/server/router.ts';
import { MemoryKV } from '../src/store/kv.ts';

let kv = new MemoryKV();
const ADMIN = 'test-admin';
const env = { get KV() { return kv; }, ADMIN_TOKEN: ADMIN };
const corpus = readFileSync(new URL('./corpus.txt', import.meta.url), 'utf8');

const SB_TEMPLATE = JSON.stringify({
  outbounds: [
    { type: 'selector', tag: 'PROXY', outbounds: ['{all}'] },
    { type: 'direct', tag: 'DIRECT' },
  ],
});

function req(path: string, init?: RequestInit) {
  const headers = new Headers(init?.headers ?? {});
  headers.set('cookie', `subkit_admin=${ADMIN}`);
  return new Request(`http://localhost${path}`, { ...init, headers });
}

beforeEach(async () => {
  kv = new MemoryKV();
  await handleRequest(
    req('/api/settings', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    }),
    env,
  );
});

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

test('根路径不可访问，管理页在 /admin', async () => {
  const root = await handleRequest(req('/'), env);
  assert.equal(root.status, 404);

  const admin = await handleRequest(req('/admin'), env);
  assert.equal(admin.status, 200);
  assert.ok((await admin.text()).includes('subkit'));
});

test('设置 ADMIN_TOKEN 后管理页需要密码', async () => {
  const guarded = { KV: kv, ADMIN_TOKEN: 'adm1n' };
  const denied = await handleRequest(req('/admin'), guarded);
  assert.equal(denied.status, 401);

  const api = await handleRequest(req('/api/settings'), guarded);
  assert.equal(api.status, 401);

  const ok = await handleRequest(req('/admin?token=adm1n'), guarded);
  assert.equal(ok.status, 200);
  assert.ok((ok.headers.get('set-cookie') || '').includes('subkit_admin'));
});

test('默认没有任何配置', async () => {
  const res = await handleRequest(req('/api/configs'), env);
  const data = await res.json();
  assert.deepEqual(data.items, []);
});

test('没有配置时用内置默认模板生成', async () => {
  const res = await handleRequest(
    req('/api/build', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sources: 'ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A' }),
    }),
    env,
  );
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.nodeCount, 1);
  assert.ok(String(data.output).includes('outbounds'));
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

test('查询参数可覆盖格式并带订阅响应头', async () => {
  const sb = await createConfig('ov-sb', SB_TEMPLATE, 'singbox');
  const mh = await createConfig('ov-mh', 'mixed-port: 7899\nmode: rule\nproxy-groups:\n  - name: PROXY\n    type: select\n    proxies: [\"{all}\"]\nrules:\n  - MATCH,PROXY\n', 'mihomo');
  const create = await handleRequest(
    req('/api/presets', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'ov', configId: sb.id, altConfigId: mh.id, sources: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A'] }),
    }),
    env,
  );
  const short = (await create.json()).short;

  const forced = await handleRequest(req(`/s/${short}?clash`, { headers: { 'user-agent': 'Mozilla/5.0' } }), env);
  assert.ok((forced.headers.get('content-type') || '').includes('yaml'));
  assert.ok(forced.headers.get('profile-update-interval'));
  assert.ok(forced.headers.get('content-disposition'));

  const b64res = await handleRequest(req(`/s/${short}?sub`), env);
  const body = await b64res.text();
  const decoded = Buffer.from(body, 'base64').toString('utf8');
  assert.ok(decoded.includes('ss://YWVzLTI1Ni1nY206cGFzczE'));
});

test('访客 token 只读可用，密码错误拒绝', async () => {
  const cfg = await createConfig('guest-cfg');
  await handleRequest(
    req('/api/sources', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sources: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A'] }),
    }),
    env,
  );
  const saved = await handleRequest(
    req('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled: true }) }),
    env,
  );
  const item = (await saved.json()).item;
  assert.ok(item.token && item.guestToken);

  const main = await handleRequest(req(`/sub?token=${item.token}&sb`), env);
  assert.equal(main.status, 200);
  const guest = await handleRequest(req(`/sub?token=${item.guestToken}&sb`), env);
  assert.equal(guest.status, 200);
  const bad = await handleRequest(req('/sub?token=nope'), env);
  assert.equal(bad.status, 401);

  const byPath = await handleRequest(req(`/${item.token}?clash`), env);
  assert.equal(byPath.status, 200);
  assert.ok((byPath.headers.get('content-type') || '').includes('yaml'));
});

test('surge / quanx / loon 输出', async () => {
  const sRes = await handleRequest(req('/api/settings'), env);
  const token = (await sRes.json()).item.token;
  await handleRequest(
    req('/api/sources', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sources: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#HK'] }),
    }),
    env,
  );
  const surge = await (await handleRequest(req(`/sub?token=${token}&surge`), env)).text();
  assert.ok(surge.includes('[Proxy]'));
  assert.ok(surge.includes('= ss, 1.2.3.4, 8388'));

  const quanx = await (await handleRequest(req(`/sub?token=${token}&quanx`), env)).text();
  assert.ok(quanx.includes('[server_local]'));
  assert.ok(quanx.includes('shadowsocks=1.2.3.4:8388'));

  const loon = await (await handleRequest(req(`/sub?token=${token}&loon`), env)).text();
  assert.ok(loon.includes('[Proxy]'));
  assert.ok(loon.includes('Shadowsocks,1.2.3.4,8388'));
});

test('Surfboard / Quantumult 与客户端 UA 识别', async () => {
  const token = (await (await handleRequest(req('/api/settings'), env)).json()).item.token;
  await handleRequest(
    req('/api/sources', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sources: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#HK'] }),
    }),
    env,
  );
  const surf = await (await handleRequest(req(`/sub?token=${token}&surfboard`), env)).text();
  assert.ok(surf.includes('[General]'));
  assert.ok(surf.includes('[Proxy]'));

  const quan = await (await handleRequest(req(`/sub?token=${token}&quantumult`), env)).text();
  assert.ok(quan.includes('[server]'));

  const byUA = await handleRequest(req(`/sub?token=${token}`, { headers: { 'user-agent': 'Surfboard/1.0' } }), env);
  assert.ok((await byUA.text()).includes('[General]'));

  const stash = await handleRequest(req(`/sub?token=${token}`, { headers: { 'user-agent': 'Stash/2.4' } }), env);
  assert.ok((stash.headers.get('content-type') || '').includes('yaml'));

  const hiddify = await handleRequest(req(`/sub?token=${token}`, { headers: { 'user-agent': 'Hiddify/2.0' } }), env);
  assert.ok((hiddify.headers.get('content-type') || '').includes('json'));
});

test('未知路径伪装为 nginx 页', async () => {
  await handleRequest(
    req('/api/settings', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mask: { mode: 'nginx' } }),
    }),
    env,
  );
  const res = await handleRequest(req('/whatever'), env);
  assert.equal(res.status, 200);
  assert.ok((await res.text()).includes('Welcome to nginx'));
  await handleRequest(
    req('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mask: { mode: 'off' } }) }),
    env,
  );
});

test('同名 server:port 去重', async () => {
  const cfg = await createConfig('dup-cfg');
  const build = await handleRequest(
    req('/api/build', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        configId: cfg.id,
        sources: 'ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A\nss://YWVzLTI1Ni1nY206cGFzczI@1.2.3.4:8388#B',
      }),
    }),
    env,
  );
  const out = await build.json();
  assert.equal(out.nodeCount, 1);
});

test('未绑定目标内核时用内置默认模板', async () => {
  const cfg = await createConfig('fb-cfg', SB_TEMPLATE, 'singbox');
  const create = await handleRequest(
    req('/api/presets', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'fb', configId: cfg.id, sources: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A'] }),
    }),
    env,
  );
  const short = (await create.json()).short;
  const res = await handleRequest(req(`/s/${short}?clash`), env);
  assert.ok((res.headers.get('content-type') || '').includes('yaml'));
  const text = await res.text();
  assert.ok(text.includes('proxy-groups'));
  assert.ok(text.includes('proxies'));
});

test('固定订阅地址：默认拒绝、开启后要 token', async () => {
  await handleRequest(
    req('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled: false }) }),
    env,
  );
  const off = await handleRequest(req('/sub'), env);
  assert.equal(off.status, 403);

  await handleRequest(
    req('/api/sources', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sources: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A'] }),
    }),
    env,
  );
  const on = await handleRequest(
    req('/api/settings', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    }),
    env,
  );
  const settingsAfter = (await on.clone().json()).item;
  const token = (await on.json()).item.token;
  assert.ok(token);

  const denied = await handleRequest(req('/sub'), env);
  assert.equal(denied.status, 401);

  const clash = await handleRequest(req(`/sub?token=${token}&clash`), env);
  assert.equal(clash.status, 200);
  assert.ok((clash.headers.get('content-type') || '').includes('yaml'));

  const sb = await handleRequest(req(`/sub?token=${token}&sb`), env);
  assert.equal(sb.status, 200);
  assert.ok((sb.headers.get('content-type') || '').includes('json'));

  const b64res = await handleRequest(req(`/sub?token=${token}&sub`), env);
  const decoded = Buffer.from(await b64res.text(), 'base64').toString('utf8');
  assert.ok(decoded.includes('ss://'));
});

test('未知路径 404', async () => {
  const res = await handleRequest(req('/nope'), env);
  assert.equal(res.status, 404);
});
