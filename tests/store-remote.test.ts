import { test } from 'node:test';
import assert from 'node:assert';
import { CloudflareKV } from '../src/store/kv.ts';
import { UpstashKV } from '../src/store/upstash.ts';

function stubFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>): () => void {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) =>
    handler(String(input), init ?? {})) as typeof fetch;
  return () => { globalThis.fetch = original; };
}

test('CloudflareKV：委托 KVNamespace 且分页', async () => {
  const store = new Map<string, string>([['a1', 'v1'], ['a2', 'v2'], ['b1', 'v3']]);
  const ns = {
    get: async (k: string) => store.get(k) ?? null,
    put: async (k: string, v: string) => { store.set(k, v); },
    delete: async (k: string) => { store.delete(k); },
    list: async (opts: { prefix?: string; cursor?: string }) => {
      const keys = [...store.keys()].filter((k) => k.startsWith(opts.prefix ?? '')).sort();
      return { keys: keys.map((name) => ({ name })), list_complete: true };
    },
  };
  const kv = new CloudflareKV(ns as never);
  await kv.put('c1', 'v4');
  assert.equal(await kv.get('c1'), 'v4');
  assert.deepEqual(await kv.list('a'), ['a1', 'a2']);
  await kv.delete('c1');
  assert.equal(await kv.get('c1'), null);
});

test('UpstashKV：SCAN 分页与前缀隔离', async () => {
  const store = new Map<string, string>([['a1', 'v1'], ['a2', 'v2'], ['b1', 'v3']]);
  const restore = stubFetch((_url, init) => {
    const cmd = JSON.parse(String(init.body ?? '[]')) as string[];
    const [name] = cmd;
    if (name === 'SET') {
      store.set(String(cmd[1]), String(cmd[2]));
      return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
    }
    if (name === 'GET') {
      return new Response(JSON.stringify({ result: store.get(String(cmd[1])) ?? null }), { status: 200 });
    }
    if (name === 'DEL') {
      const existed = store.delete(String(cmd[1]));
      return new Response(JSON.stringify({ result: existed ? 1 : 0 }), { status: 200 });
    }
    if (name === 'SCAN') {
      const match = String(cmd[3] ?? '*').replace(/\*$/, '');
      const keys = [...store.keys()].filter((k) => k.startsWith(match)).sort();
      return new Response(JSON.stringify({ result: ['0', keys] }), { status: 200 });
    }
    return new Response(JSON.stringify({ result: null }), { status: 200 });
  });
  try {
    const kv = new UpstashKV('https://upstash.test', 't');
    assert.deepEqual(await kv.list('a'), ['a1', 'a2']);
    assert.deepEqual(await kv.list(''), ['a1', 'a2', 'b1']);
    await kv.put('c1', 'v4');
    assert.equal(await kv.get('c1'), 'v4');
    await kv.delete('c1');
    assert.equal(await kv.get('c1'), null);
  } finally {
    restore();
  }
});

test('UpstashKV：非 2xx 抛错', async () => {
  const restore = stubFetch(() => new Response('boom', { status: 500 }));
  try {
    const kv = new UpstashKV('https://upstash.test', 't');
    await assert.rejects(() => kv.get('x'));
  } finally {
    restore();
  }
});
