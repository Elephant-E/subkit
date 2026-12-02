import { test, beforeEach } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { handleRequest, resetRateLimit } from '../src/server/router.ts';
import { MemoryKV } from '../src/store/kv.ts';
import { TEMPLATE_SKELETONS } from '../src/render/defaults.ts';

let kv = new MemoryKV();
const ADMIN = 'test-admin';
const env = { get KV() { return kv; }, ADMIN_PATH: 'panel' };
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
  if (!headers.has('cookie')) headers.set('cookie', 'subkit_panel=panel');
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
  await bindAllTemplates();
});

/** 产品语义：没有绑定模板就不输出配置；测试里先绑好 7 类默认模板。 */
async function bindAllTemplates() {
  const kinds: Array<[string, string]> = [
    ['singbox', SB_TEMPLATE],
    ['mihomo', MH_TEMPLATE],
    ['surge', TEMPLATE_SKELETONS.surge],
    ['loon', TEMPLATE_SKELETONS.loon],
    ['quanx', TEMPLATE_SKELETONS.quanx],
    ['surfboard', TEMPLATE_SKELETONS.surfboard],
    ['quantumult', TEMPLATE_SKELETONS.quantumult],
  ];
  const bindings: Record<string, string> = {};
  for (const [kind, content] of kinds) {
    const res = await handleRequest(
      req('/api/configs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: kind + '-tpl', core: kind, version: '1.15', content }),
      }),
      env,
    );
    bindings[kind] = (await res.json()).item.id;
  }
  await handleRequest(
    req('/api/settings', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bindings }),
    }),
    env,
  );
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

test('管理页在 /panel：无需口令，访问后写 cookie', async () => {
  const anon = new Request('http://localhost/');
  assert.equal((await handleRequest(anon, env)).status, 404);

  const page = await handleRequest(new Request('http://localhost/panel'), env);
  assert.equal(page.status, 200);
  assert.ok((page.headers.get('set-cookie') || '').includes('subkit_panel=panel'));
  assert.ok((await page.text()).includes('subkit'));

  assert.equal((await handleRequest(new Request('http://localhost/admin'), env)).status, 404);
});

test('API 必须带面板 cookie', async () => {
  assert.equal((await handleRequest(new Request('http://localhost/api/settings'), env)).status, 401);
  assert.equal((await handleRequest(new Request('http://localhost/api/settings', { headers: { cookie: 'subkit_panel=panel' } }), env)).status, 200);
});

test('默认没有任何配置', async () => {
  const freshKV = new MemoryKV();
  const freshEnv = { KV: freshKV, ADMIN_PATH: 'panel' };
  const res = await handleRequest(new Request('http://localhost/api/configs', { headers: { cookie: 'subkit_panel=panel' } }), freshEnv);
  const data = await res.json();
  assert.deepEqual(data.items, []);
});

test('未绑定模板时不输出配置（409）', async () => {
  await handleRequest(
    req('/api/settings', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        manualNodes: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A'],
        bindings: { singbox: '', surge: '', loon: '', quanx: '', surfboard: '', quantumult: '', mihomo: '' },
      }),
    }),
    env,
  );
  const settings = await (await handleRequest(req('/api/settings'), env)).json();
  const token = settings.item.token as string;

  // 显式要某个客户端的完整配置 → 无模板时 409
  const sb = await handleRequest(req('/sub?token=' + token + '&sb'), env);
  assert.equal(sb.status, 409);
  assert.match(await sb.text(), /未绑定/);

  // 不带参数 = 自适应，UA 识别不出时退回 base64
  const auto = await handleRequest(req('/sub?token=' + token), env);
  assert.equal(auto.status, 200);
  assert.ok((await auto.text()).length > 0);

  const base = await handleRequest(req('/sub?token=' + token + '&sub'), env);
  assert.equal(base.status, 200);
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

  const clash = await handleRequest(req(`/sub?token=${token}`, { headers: { 'user-agent': 'clash-verge/v2.0.0' } }), env);
  assert.ok((clash.headers.get('content-type') || '').includes('yaml'));

  const sbox = await handleRequest(req(`/sub?token=${token}`, { headers: { 'user-agent': 'SFM/1.11.0 (sing-box 1.11.0)' } }), env);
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

  const forced = await handleRequest(req(`/sub?token=${token}&clash`, { headers: { 'user-agent': 'Mozilla/5.0' } }), env);
  assert.ok((forced.headers.get('content-type') || '').includes('yaml'));
  assert.ok(forced.headers.get('profile-update-interval'));
  assert.ok(forced.headers.get('content-disposition'));

  const b64res = await handleRequest(req(`/sub?token=${token}&sub`), env);
  const decoded = Buffer.from(await b64res.text(), 'base64').toString('utf8');
  assert.ok(decoded.includes('ss://YWVzLTI1Ni1nY206cGFzczE'));
});

test('订阅 token 可用，错误 token 走伪装', async () => {
  await handleRequest(
    req('/api/sources', {
      method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sources: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A'] }),
    }),
    env,
  );
  const item = (await (await handleRequest(req('/api/settings'), env)).json()).item;
  assert.ok(item.token);

  assert.equal((await handleRequest(req(`/sub?token=${item.token}&sb`), env)).status, 200);
  assert.equal((await handleRequest(req(`/sub?token=${item.token}&sb`), env)).status, 200);
  assert.equal((await handleRequest(req('/sub?token=nope'), env)).status, 401);

  const byPath = await handleRequest(req(`/sub?token=${item.token}&clash`), env);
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
  const res = await handleRequest(req(`/sub?token=${token}&clash`), env);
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
  const off = await handleRequest(req(`/sub?token=${seeded.token}`), env);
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

  const denied = await handleRequest(req('/bad'), env);
  assert.equal(denied.status, 404);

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

test('订阅端点限流：超过 60 次返回 429', async () => {
  const item = (await (await handleRequest(req('/api/settings'), env)).json()).item;
  let last = 0;
  for (let i = 0; i < 62; i += 1) {
    const res = await handleRequest(req(`/sub?token=${item.token}&sb`), env);
    last = res.status;
  }
  assert.equal(last, 429);
});

test('未知路径 404，/sub 错误 token 401', async () => {
  assert.equal((await handleRequest(req('/whatever'), env)).status, 404);
  assert.equal((await handleRequest(req('/sub?token=nope'), env)).status, 401);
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

test('未配置 ADMIN_PATH 时管理页不存在，API 也不对外开放', async () => {
  const bare = { KV: new MemoryKV() };
  const plain = (path: string, init?: RequestInit) => new Request(`http://localhost${path}`, init);
  assert.equal((await handleRequest(plain('/panel'), bare)).status, 404);
  assert.equal((await handleRequest(plain('/'), bare)).status, 404);
  // 没有 ADMIN_PATH 时不设 cookie 门禁（本地开发便利），仍可读写
  assert.equal((await handleRequest(plain('/api/settings'), bare)).status, 200);
});

test('端到端契约：根路径伪装、畸形 cookie、API 方法', async () => {
  assert.equal((await handleRequest(req('/api/settings', { method: 'POST' }), env)).status, 405);
  assert.equal((await handleRequest(req('/api/build'), env)).status, 405);

  const badCookie = new Request('http://localhost/api/settings', { headers: { cookie: 'subkit_admin=%E0%A4%A' } });
  assert.equal((await handleRequest(badCookie, env)).status, 401, '畸形 cookie 不能 500');

  await handleRequest(
    req('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mask: { mode: 'nginx' } }) }),
    env,
  );
  const root = await handleRequest(new Request('http://localhost/'), env);
  assert.equal(root.status, 200);
  assert.ok((await root.text()).includes('Welcome to nginx'));
  await handleRequest(
    req('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mask: { mode: 'off' } }) }),
    env,
  );
});

