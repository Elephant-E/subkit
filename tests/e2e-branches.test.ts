import { test, beforeEach } from 'node:test';
import assert from 'node:assert';
import { handleRequest, resetRateLimit } from '../src/server/router.ts';
import { MemoryKV } from '../src/store/kv.ts';
import { TEMPLATE_SKELETONS } from '../src/render/defaults.ts';

const ADMIN = 'admin-pass';
let kv = new MemoryKV();
const env = { get KV() { return kv; }, ADMIN_PATH: 'panel' } as {
  KV: MemoryKV; ADMIN_PATH: string; TRUST_PROXY?: string; SUB_NAME?: string; FETCH_PROXY?: string;
};

function req(path: string, init?: RequestInit) {
  const headers = new Headers(init?.headers ?? {});
  if (!headers.has('cookie')) headers.set('cookie', 'subkit_panel=panel');
  return new Request(`http://localhost${path}`, { ...init, headers });
}

async function setting(patch: Record<string, unknown>) {
  return handleRequest(
    req('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch) }),
    env,
  );
}

async function bindDefaultTemplates() {
  const kinds: Array<[string, string]> = [
    ['singbox', JSON.stringify({ outbounds: [{ type: 'selector', tag: 'PROXY', outbounds: ['{all}'] }] })],
    ['mihomo', ['mixed-port: 7890', 'proxy-groups:', '  - name: PROXY', '    type: select', '    proxies: ["{all}"]', 'rules:', '  - MATCH,PROXY'].join(String.fromCharCode(10)) + String.fromCharCode(10)],
    ['surge', TEMPLATE_SKELETONS.surge],
    ['loon', TEMPLATE_SKELETONS.loon],
    ['quanx', TEMPLATE_SKELETONS.quanx],
    ['surfboard', TEMPLATE_SKELETONS.surfboard],
    ['quantumult', TEMPLATE_SKELETONS.quantumult],
  ];
  const bindings: Record<string, string> = {};
  for (const [kind, content] of kinds) {
    const res = await handleRequest(
      req('/api/configs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: kind, core: kind, content }) }),
      env,
    );
    bindings[kind] = (await res.json()).item.id;
  }
  await setting({ bindings });
}

beforeEach(async () => {
  kv = new MemoryKV();
  resetRateLimit();
  await setting({ enabled: true });
  await bindDefaultTemplates();
});

test('伪装三种模式', async () => {
  await setting({ mask: { mode: 'nginx' } });
  const nginx = await handleRequest(new Request('http://localhost/whatever'), env);
  assert.equal(nginx.status, 200);
  assert.ok((await nginx.text()).includes('nginx'));

  await setting({ mask: { mode: 'redirect', target: 'https://example.com/' } });
  const redirect = await handleRequest(new Request('http://localhost/whatever'), env);
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get('location'), 'https://example.com/');

  await setting({ mask: { mode: 'redirect', target: '' } });
  assert.equal((await handleRequest(new Request('http://localhost/x'), env)).status, 404);

  // 内网目标会被 settings 校验拦下，这里直接写 KV 模拟历史数据
  const cur = (await (await handleRequest(req('/api/settings'), env)).json()).item;
  await kv.put('settings', JSON.stringify({ ...cur, mask: { mode: 'proxy', target: 'http://169.254.169.254' } }));
  assert.equal((await handleRequest(new Request('http://localhost/x'), env)).status, 502);

  await setting({ mask: { mode: 'off' } });
  assert.equal((await handleRequest(new Request('http://localhost/x'), env)).status, 404);
});

test('订阅：无节点 422、关闭 403、错误 token 401、HEAD 可用', async () => {
  const item = (await (await handleRequest(req('/api/settings'), env)).json()).item;
  assert.equal((await handleRequest(new Request(`http://localhost/sub?token=${item.token}&sb`), env)).status, 422);

  await setting({ enabled: false });
  assert.equal((await handleRequest(new Request(`http://localhost/sub?token=${item.token}&sb`), env)).status, 403);
  await setting({ enabled: true });

  assert.equal((await handleRequest(new Request('http://localhost/sub?token=wrong&sb'), env)).status, 401);

  await handleRequest(req('/api/sources', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sources: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A'] }) }), env);
  const head = await handleRequest(new Request(`http://localhost/sub?token=${item.token}&clash`, { method: 'HEAD' }), env);
  assert.equal(head.status, 200);
  assert.equal((await handleRequest(new Request(`http://localhost/sub?token=${item.token}&clash`, { method: 'POST' }), env)).status, 405);
});

test('限流：订阅 60/分', async () => {
  const item = (await (await handleRequest(req('/api/settings'), env)).json()).item;
  await handleRequest(req('/api/sources', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sources: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A'] }) }), env);
  let last = 0;
  for (let i = 0; i < 62; i += 1) last = (await handleRequest(new Request(`http://localhost/sub?token=${item.token}&sb`), env)).status;
  assert.equal(last, 429);


});

test('配置：404/409/400 与坏数据', async () => {
  assert.equal((await handleRequest(req('/api/configs/nope'), env)).status, 404);
  assert.equal((await handleRequest(req('/api/configs/nope', { method: 'DELETE' }), env)).status, 404);

  const made = await (await handleRequest(req('/api/configs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'x', core: 'singbox', content: '{"outbounds":[]}' }) }), env)).json();
  assert.equal((await handleRequest(req(`/api/configs/${made.item.id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'y', core: 'singbox', content: 'null' }) }), env)).status, 400);

  await kv.put(`config:bad`, '{not json');
  const bad = await handleRequest(req('/api/configs/bad'), env);
  assert.equal(bad.status, 404);
});

test('构建：configId 缺失 / 内联 YAML / 非法 core', async () => {
  const post = (body: unknown) => handleRequest(req('/api/build', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), env);
  assert.equal((await post({ configId: 'missing', sources: 'ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A' })).status, 404);
  const inline = await post({ core: 'mihomo', content: 'mixed-port: 7890\nproxy-groups:\n  - name: P\n    type: select\n    proxies: ["{all}"]\n', sources: 'ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A' });
  assert.equal(inline.status, 200);
  assert.equal((await post({ core: 'bogus', sources: '' })).status, 400);
});

test('订阅缓存：重复请求不再回源，源挂掉时用旧缓存', async () => {
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    if (calls.length <= 1) {
      return new Response('ss://YWVzLTI1Ni1nY206cGFzczE@5.5.5.5:8388#Cached', { status: 200 });
    }
    return new Response('', { status: 500 });
  }) as typeof fetch;
  try {
    const item = (await (await handleRequest(req('/api/settings'), env)).json()).item;
    await handleRequest(req('/api/sources', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sources: ['https://cache.test/sub'] }) }), env);
    const first = await handleRequest(new Request(`http://localhost/sub?token=${item.token}&sb`), env);
    assert.equal(first.status, 200);
    const second = await handleRequest(new Request(`http://localhost/sub?token=${item.token}&sb`), env);
    assert.equal(second.status, 200, '第二次应命中缓存');
    assert.equal(calls.filter((u) => u.includes('cache.test')).length, 1, '不应重复回源');
  } finally {
    globalThis.fetch = original;
  }
});

test('一键轮换订阅密钥：旧链接立即失效', async () => {
  const before = (await (await handleRequest(req('/api/settings'), env)).json()).item;
  assert.ok(before.token);
  const rotated = await (await handleRequest(req('/api/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'main' }) }), env)).json();
  assert.equal(rotated.ok, true);
  assert.notEqual(rotated.token, before.token);
  assert.equal(rotated.item.token, rotated.token);

  await handleRequest(req('/api/sources', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sources: ['ss://YWVzLTI1Ni1nY206cGFzczE@1.2.3.4:8388#A'] }) }), env);
  assert.equal((await handleRequest(new Request(`http://localhost/sub?token=${before.token}&sb`), env)).status, 401);
  assert.equal((await handleRequest(new Request(`http://localhost/sub?token=${rotated.token}&sb`), env)).status, 200);

  const again = await (await handleRequest(req('/api/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }), env)).json();
  assert.ok(again.token && again.token !== rotated.token);
  assert.equal(again.item.token, again.token);
});

test('节点管理：列表、来源与禁用后不输出', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response('ss://YWVzLTI1Ni1nY206cGFzczE@10.1.1.1:8388#N1\nss://YWVzLTI1Ni1nY206cGFzczI@10.1.1.2:8388#N2', {
      status: 200,
      headers: { 'subscription-userinfo': 'upload=0; download=0; total=1000; expire=1800000000' },
    })) as typeof fetch;
  try {
    await handleRequest(req('/api/sources', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sources: ['https://nodes.test/sub'] }) }), env);
    const nodes = await (await handleRequest(req('/api/nodes'), env)).json();
    assert.equal(nodes.total, 2);
    assert.equal(nodes.enabled, 2);
    assert.ok(nodes.items.every((n: { origin: string }) => n.origin === 'nodes.test'));

    const key = nodes.items[0].key;
    await handleRequest(req('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ disabledNodes: [key] }) }), env);

    const after = await (await handleRequest(req('/api/nodes'), env)).json();
    assert.equal(after.enabled, 1);
    assert.equal(after.items.filter((n: { disabled: boolean }) => n.disabled).length, 1);

    const item = (await (await handleRequest(req('/api/settings'), env)).json()).item;
    const res = await handleRequest(new Request(`http://localhost/sub?token=${item.token}&clash`), env);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-subkit-nodes'), '1');

    const status = await (await handleRequest(req('/api/status'), env)).json();
    assert.ok(status.sourceStatus.some((s: { host: string }) => s.host.includes('nodes.test')));
  } finally {
    globalThis.fetch = original;
  }
});

test('手动节点：无需源也能出订阅，来源标为 manual', async () => {
  await handleRequest(req('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ manualNodes: ['ss://YWVzLTI1Ni1nY206cGFzczE@7.7.7.7:8388#Manual'] }) }), env);
  await handleRequest(req('/api/sources', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sources: [] }) }), env);

  const nodes = await (await handleRequest(req('/api/nodes'), env)).json();
  assert.equal(nodes.total, 1);
  assert.equal(nodes.items[0].origin, 'manual');

  const item = (await (await handleRequest(req('/api/settings'), env)).json()).item;
  const res = await handleRequest(new Request(`http://localhost/sub?token=${item.token}&surge`), env);
  assert.equal(res.status, 200);
  assert.ok((await res.text()).includes('Manual'));

  await handleRequest(req('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ manualNodes: [] }) }), env);
});

test('未登录不能读 /api/nodes 与 /api/status（防止重复路由绕过鉴权）', async () => {
  const anon = (p: string) => new Request(`http://localhost${p}`);
  assert.equal((await handleRequest(anon('/api/nodes'), env)).status, 401);
  assert.equal((await handleRequest(anon('/api/status'), env)).status, 401);
  assert.equal((await handleRequest(anon('/api/settings'), env)).status, 401);
  assert.equal((await handleRequest(anon('/api/health'), env)).status, 200);
});

test('解析预览接口：URI / base64 / Clash / 垃圾文本', async () => {
  const parse = (text: string) => handleRequest(req('/api/parse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) }), env);

  const uri = await (await parse('ss://YWVzLTI1Ni1nY206cGFzczE@1.1.1.1:8388#A\nbad-line')).json();
  assert.equal(uri.count, 1);
  assert.equal(uri.invalid.length, 1);
  assert.equal(uri.nodes[0].tag, 'A');

  const b64 = Buffer.from('ss://YWVzLTI1Ni1nY206cGFzczE@1.1.1.1:8388#A\nss://YWVzLTI1Ni1nY206cGFzczI@2.2.2.2:8388#B').toString('base64');
  const encoded = await (await parse(b64)).json();
  assert.equal(encoded.count, 2);

  const clash = await (await parse('proxies:\n  - name: Y1\n    type: ss\n    server: 3.3.3.3\n    port: 8388\n    cipher: aes-256-gcm\n    password: p\n')).json();
  assert.equal(clash.format, 'clash-yaml');
  assert.equal(clash.count, 1);
  assert.equal(clash.invalid.length, 0);

  const junk = await (await parse('hello world')).json();
  assert.equal(junk.count, 0);
  assert.equal((await handleRequest(req('/api/parse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}) }), env)).status, 400);
});

test('模板绑定：按内核互斥，取消后回到内置模板', async () => {
  const make = async (name: string, core: 'singbox' | 'mihomo') => {
    const content = core === 'mihomo' ? 'mixed-port: 7890\nproxy-groups:\n  - name: P\n    type: select\n    proxies: ["{all}"]\n' : '{"outbounds":[]}';
    const res = await handleRequest(req('/api/configs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, core, content }) }), env);
    return (await res.json()).item.id as string;
  };
  const a = await make('a', 'singbox');
  const b = await make('b', 'singbox');

  const bind = (id: string) => handleRequest(req('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ singboxConfigId: id }) }), env);
  await bind(a);
  assert.equal((await (await handleRequest(req('/api/settings'), env)).json()).item.singboxConfigId, a);

  await bind(b);
  assert.equal((await (await handleRequest(req('/api/settings'), env)).json()).item.singboxConfigId, b);

  await bind('');
  assert.equal((await (await handleRequest(req('/api/settings'), env)).json()).item.singboxConfigId, '');
});

test('模板内容校验：JSON / YAML 报错带行列，订阅链接被拦', async () => {
  const validate = (core: string, content: string) => handleRequest(req('/api/validate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ core, content }) }), env);

  const good = await (await validate('singbox', '{"outbounds":[{"type":"direct","tag":"d"}]}')).json();
  assert.equal(good.ok, true);

  const badJson = await (await validate('singbox', '{\n  "outbounds": [\n    {,}\n  ]\n}')).json();
  assert.equal(badJson.ok, false);
  assert.equal(badJson.error.line, 3);
  assert.ok(badJson.error.column > 0);

  const badYaml = await (await validate('mihomo', 'mixed-port: 7890\nproxy-groups:\n  - name: P\n   type: select\n')).json();
  assert.equal(badYaml.ok, false);
  assert.ok(badYaml.error.line >= 3);

  const goodYaml = await (await validate('mihomo', 'mixed-port: 7890\nproxies: []\n')).json();
  assert.equal(goodYaml.ok, true);

  const link = await (await validate('singbox', 'ss://YWVzLTI1Ni1nY206cGFzczE@1.1.1.1:8388#A')).json();
  assert.equal(link.ok, false);
  assert.match(link.error.message, /节点/);

  const arr = await (await validate('singbox', '[1,2]')).json();
  assert.equal(arr.ok, false);
});

test('格式化：JSON 缩进 / YAML 重排 / 坏内容报错', async () => {
  const fmt = async (core: string, content: string) =>
    (await (await handleRequest(req('/api/format', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ core, content }) }), env)).json()) as {
      ok: boolean; content?: string; error?: { message: string; line?: number };
    };

  const json = await fmt('singbox', '{"outbounds":[{"type":"direct","tag":"d"}]}');
  assert.equal(json.ok, true);
  assert.match(json.content ?? '', /\n  "outbounds"/);

  const yaml = await fmt('mihomo', 'mixed-port: 7890\nproxies: []\n');
  assert.equal(yaml.ok, true);
  assert.match(yaml.content ?? '', /^mixed-port: 7890/m);

  const bad = await fmt('singbox', '{oops}');
  assert.equal(bad.ok, false);
  assert.ok((bad.error?.line ?? 0) >= 1);
});
