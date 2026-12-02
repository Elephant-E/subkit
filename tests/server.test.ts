import { test, beforeEach } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { handleRequest, resetRateLimit } from '../src/server/router.ts';
import { sha256Hex } from '../src/server/auth.ts';
import { MemoryKV } from '../src/store/kv.ts';

let kv = new MemoryKV();
const ADMIN = 'test-admin';
const ADMIN_HASH = await sha256Hex(ADMIN);
const env = { get KV() { return kv; }, ADMIN_TOKEN: ADMIN };
const corpus = readFileSync(new URL('./corpus.txt', import.meta.url), 'utf8');

const SB_TEMPLATE = JSON.stringify({
  outbounds: [
    { type: 'selector', tag: 'PROXY', outbounds: ['{all}'] },
    { type: 'direct', tag: 'DIRECT' },
  ],
});

const MH_TEMPLATE = 'mixed-port: 7899\nmode: rule\nproxy-groups:\n  - name: PROXY\n    type: select\n    proxies: ["{all}"]\nrules:\n  - MATCH,PROXY\n';

function req(path: string, init?: RequestInit) {
  const headers = new Headers(init?.headers ?? {});
  headers.set('cookie', `subkit_admin=${ADMIN_HASH}`);
  return new Request(`http://localhost${path}`, { ...init, headers });
}

beforeEach(async () => {
  kv = new MemoryKV();
  resetRateLimit();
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

test('根路径默认 404，/admin 不存在', async () => {
  const root = await handleRequest(req('/'), env);
  assert.equal(root.status, 404);
  assert.equal((await handleRequest(req('/admin'), env)).status, 404);
  assert.equal((await handleRequest(req('/setup'), env)).status, 404, '没有 key 不允许初始化');
  assert.equal((await handleRequest(req(`/setup?key=${ADMIN}`), env)).status, 200);
});

test('ADMIN_TOKEN + 自定义路径后需要密码', async () => {
  const guarded = { KV: kv, ADMIN_TOKEN: 'adm1n' };
  const cookieHeader = { 'content-type': 'application/json', cookie: `subkit_admin=${await sha256Hex('adm1n')}` };
  await handleRequest(
    new Request('http://localhost/api/settings', { method: 'PUT', headers: cookieHeader, body: JSON.stringify({ adminPath: 'panel' }) }),
    guarded,
  );
  assert.equal((await handleRequest(req('/panel'), guarded)).status, 401);
  assert.equal((await handleRequest(req('/api/settings'), guarded)).status, 401);

  const ok = await handleRequest(req('/panel?token=adm1n'), guarded);
  assert.equal(ok.status, 302);
  assert.ok((ok.headers.get('set-cookie') || '').includes('subkit_admin'));
  assert.ok(!(ok.headers.get('location') || '').includes('token='));

  const withCookie = new Request('http://localhost/panel', { headers: { cookie: `subkit_admin=${await sha256Hex('adm1n')}` } });
  assert.equal((await handleRequest(withCookie, guarded)).status, 200);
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

test('订阅地址按 UA 返回不同内核格式', async () => {
  const sb = await createConfig('双内核-sb', SB_TEMPLATE, 'singbox');
  const mh = await createConfig('双内核-mh', MH_TEMPLATE, 'mihomo');
  await handleRequest(
    req('/api/settings', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ singboxConfigId: sb.id, mihomoConfigId: mh.id }),
    }),
    env,
  );
  await handleRequest(
    req('/api/sources', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sources: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A'] }),
    }),
    env,
  );
  const token = (await (await handleRequest(req('/api/settings'), env)).json()).item.token;

  const clash = await handleRequest(req(`/?token=${token}`, { headers: { 'user-agent': 'clash-verge/v2.0.0' } }), env);
  assert.ok((clash.headers.get('content-type') || '').includes('yaml'));

  const sbox = await handleRequest(req(`/?token=${token}`, { headers: { 'user-agent': 'SFM/1.11.0 (sing-box 1.11.0)' } }), env);
  assert.ok((sbox.headers.get('content-type') || '').includes('json'));
});

test('查询参数可覆盖格式并带订阅响应头', async () => {
  const sb = await createConfig('ov-sb', SB_TEMPLATE, 'singbox');
  const mh = await createConfig('ov-mh', MH_TEMPLATE, 'mihomo');
  await handleRequest(
    req('/api/settings', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ singboxConfigId: sb.id, mihomoConfigId: mh.id }),
    }),
    env,
  );
  await handleRequest(
    req('/api/sources', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sources: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A'] }),
    }),
    env,
  );
  const token = (await (await handleRequest(req('/api/settings'), env)).json()).item.token;

  const forced = await handleRequest(req(`/?token=${token}&clash`, { headers: { 'user-agent': 'Mozilla/5.0' } }), env);
  assert.ok((forced.headers.get('content-type') || '').includes('yaml'));
  assert.ok(forced.headers.get('profile-update-interval'));
  assert.ok(forced.headers.get('content-disposition'));

  const b64res = await handleRequest(req(`/?token=${token}&sub`), env);
  const decoded = Buffer.from(await b64res.text(), 'base64').toString('utf8');
  assert.ok(decoded.includes('ss://YWVzLTI1Ni1nY206cGFzczE'));
});

test('访客 token 只读可用，密码错误拒绝', async () => {
  await handleRequest(
    req('/api/sources', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sources: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A'] }),
    }),
    env,
  );
  const item = (await (await handleRequest(req('/api/settings'), env)).json()).item;
  assert.ok(item.token && item.guestToken);

  assert.equal((await handleRequest(req(`/?token=${item.token}&sb`), env)).status, 200);
  assert.equal((await handleRequest(req(`/?token=${item.guestToken}&sb`), env)).status, 200);
  assert.equal((await handleRequest(req('/?token=nope'), env)).status, 404);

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
  const surge = await (await handleRequest(req(`/?token=${token}&surge`), env)).text();
  assert.ok(surge.includes('[Proxy]'));
  assert.ok(surge.includes('= ss, 1.2.3.4, 8388'));

  const quanx = await (await handleRequest(req(`/?token=${token}&quanx`), env)).text();
  assert.ok(quanx.includes('[server_local]'));
  assert.ok(quanx.includes('shadowsocks=1.2.3.4:8388'));

  const loon = await (await handleRequest(req(`/?token=${token}&loon`), env)).text();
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
  const surf = await (await handleRequest(req(`/?token=${token}&surfboard`), env)).text();
  assert.ok(surf.includes('[General]'));
  assert.ok(surf.includes('[Proxy]'));

  const quan = await (await handleRequest(req(`/?token=${token}&quantumult`), env)).text();
  assert.ok(quan.includes('[server]'));

  const byUA = await handleRequest(req(`/?token=${token}`, { headers: { 'user-agent': 'Surfboard/1.0' } }), env);
  assert.ok((await byUA.text()).includes('[General]'));

  const stash = await handleRequest(req(`/?token=${token}`, { headers: { 'user-agent': 'Stash/2.4' } }), env);
  assert.ok((stash.headers.get('content-type') || '').includes('yaml'));

  const hiddify = await handleRequest(req(`/?token=${token}`, { headers: { 'user-agent': 'Hiddify/2.0' } }), env);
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

test('去重按完整指纹：同机同端口不同凭据都保留', async () => {
  const cfg = await createConfig('dup-cfg');
  const build = await handleRequest(
    req('/api/build', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        configId: cfg.id,
        sources: 'ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A\nss://YWVzLTI1Ni1nY206cGFzczI@1.2.3.4:8388#B\nss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A2',
      }),
    }),
    env,
  );
  const out = await build.json();
  assert.equal(out.nodeCount, 2, '不同密码应保留两个，完全重复的应合并');
});

test('未绑定 mihomo 模板时用内置默认结构', async () => {
  const sb = await createConfig('fb-sb', SB_TEMPLATE, 'singbox');
  await handleRequest(
    req('/api/settings', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ singboxConfigId: sb.id, mihomoConfigId: '' }),
    }),
    env,
  );
  await handleRequest(
    req('/api/sources', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sources: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A'] }),
    }),
    env,
  );
  const token = (await (await handleRequest(req('/api/settings'), env)).json()).item.token;
  const res = await handleRequest(req(`/?token=${token}&clash`), env);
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
  const seeded = (await (await handleRequest(req('/api/settings'), env)).json()).item;
  const off = await handleRequest(req(`/?token=${seeded.token}`), env);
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

  const denied = await handleRequest(req('/?token=bad'), env);
  assert.equal(denied.status, 404);

  const clash = await handleRequest(req(`/?token=${token}&clash`), env);
  assert.equal(clash.status, 200);
  assert.ok((clash.headers.get('content-type') || '').includes('yaml'));

  const sb = await handleRequest(req(`/?token=${token}&sb`), env);
  assert.equal(sb.status, 200);
  assert.ok((sb.headers.get('content-type') || '').includes('json'));

  const b64res = await handleRequest(req(`/?token=${token}&sub`), env);
  const decoded = Buffer.from(await b64res.text(), 'base64').toString('utf8');
  assert.ok(decoded.includes('ss://'));
});

test('订阅端点限流：超过 60 次返回 429', async () => {
  const item = (await (await handleRequest(req('/api/settings'), env)).json()).item;
  let last = 0;
  for (let i = 0; i < 62; i += 1) {
    const res = await handleRequest(req(`/?token=${item.token}&sb`), env);
    last = res.status;
  }
  assert.equal(last, 429);
});

test('未知路径 404', async () => {
  const res = await handleRequest(req('/nope'), env);
  assert.equal(res.status, 404);
});

test('配置列表不回传模板正文', async () => {
  await createConfig('big', JSON.stringify({ outbounds: [], pad: 'x'.repeat(2000) }), 'singbox');
  const list = await (await handleRequest(req('/api/configs'), env)).json();
  assert.ok(list.items.length > 0);
  assert.ok(list.items.every((it: Record<string, unknown>) => !('content' in it)));
  assert.ok(list.items.every((it: Record<string, unknown>) => typeof it.size === 'number'));
});

test('mihomo 模板入库前校验 YAML 结构', async () => {
  const bad = await handleRequest(
    req('/api/configs', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'bad', core: 'mihomo', content: '{{{ not yaml [[' }),
    }),
    env,
  );
  assert.equal(bad.status, 400);

  const ok = await handleRequest(
    req('/api/configs', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'ok', core: 'mihomo', content: 'mixed-port: 7890\nproxy-groups:\n  - name: P\n    type: select\n    proxies: ["{all}"]\n' }),
    }),
    env,
  );
  assert.equal(ok.status, 200);
});

test('首次访问必须先设置口令，之后走自定义路径', async () => {
  const kv = new MemoryKV();
  const open = { KV: kv, SETUP_KEY: 'boot-key' };
  const plain = (path: string, init?: RequestInit) => new Request(`http://localhost${path}`, init);

  assert.equal((await handleRequest(plain('/setup'), open)).status, 404);
  const first = await handleRequest(plain('/setup?key=boot-key'), open);
  assert.equal(first.status, 200);
  assert.ok((await first.text()).includes('访问口令'));

  assert.equal(
    (await handleRequest(plain('/api/setup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 'abc', key: 'boot-key' }) }), open)).status,
    400,
  );

  const setup = await handleRequest(
    plain('/api/setup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 'mypass', path: 'my-panel', key: 'boot-key' }) }),
    open,
  );
  assert.equal(setup.status, 200);
  const data = await setup.json();
  assert.equal(data.path, '/my-panel');
  const cookie = (setup.headers.get('set-cookie') || '').split(';')[0];
  assert.ok(!cookie.includes('mypass'));

  assert.equal((await handleRequest(plain('/my-panel'), open)).status, 401);
  assert.equal((await handleRequest(plain('/my-panel', { headers: { cookie } }), open)).status, 200);
  assert.equal((await handleRequest(plain('/admin'), open)).status, 404);
  assert.equal((await handleRequest(plain('/api/configs'), open)).status, 401);
});


test('端到端契约：根路径伪装、畸形 cookie、API 方法', async () => {
  await handleRequest(
    req('/api/settings', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ enabled: true, mask: { mode: 'nginx' } }),
    }),
    env,
  );
  const root = await handleRequest(new Request('http://localhost/'), env);
  assert.equal(root.status, 200);
  assert.ok((await root.text()).includes('Welcome to nginx'));
  await handleRequest(
    req('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mask: { mode: 'off' } }) }),
    env,
  );

  const badCookie = new Request('http://localhost/setup', { headers: { cookie: 'subkit_admin=%E0%A4%A' } });
  assert.equal((await handleRequest(badCookie, env)).status, 404, '未授权不得进入初始化');

  const badApi = new Request('http://localhost/api/settings', { headers: { cookie: 'subkit_admin=%E0%A4%A' } });
  assert.equal((await handleRequest(badApi, env)).status, 401, '畸形 cookie 不能 500，应回到未授权');

  assert.equal((await handleRequest(req('/api/settings', { method: 'POST' }), env)).status, 405);
  assert.equal((await handleRequest(req('/api/build'), env)).status, 405);
  assert.equal((await handleRequest(req('/api/build', { method: 'POST', body: 'x' }), env)).status, 400);
});
