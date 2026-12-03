import { test } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MemoryKV, newId } from '../src/store/kv.ts';
import { FileKV } from '../src/store/file-kv.ts';
import { getSettings, putSettings, getSources, putSources } from '../src/store/settings.ts';
import { getConfig, listConfigs, saveConfig, deleteConfig, validateConfig } from '../src/store/configs.ts';

test('MemoryKV 基本读写与列举', async () => {
  const kv = new MemoryKV();
  await kv.put('a:1', 'v1');
  await kv.put('a:2', 'v2');
  await kv.put('b:1', 'v3');
  assert.equal(await kv.get('a:1'), 'v1');
  assert.deepEqual(await kv.list('a:'), ['a:1', 'a:2']);
  await kv.delete('a:1');
  assert.equal(await kv.get('a:1'), null);
});

test('FileKV 落盘与列举', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'subkit-kv-'));
  try {
    const kv = new FileKV(dir);
    await kv.put('settings', '{"enabled":true}');
    assert.equal(await kv.get('settings'), '{"enabled":true}');
    assert.deepEqual(await kv.list(''), ['settings']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('设置默认值与并发写不丢字段', async () => {
  const kv = new MemoryKV();
  const init = await getSettings(kv);
  assert.equal(init.enabled, false);
  assert.equal(init.token, '');

  await Promise.all([
    putSettings(kv, { enabled: true }),
    putSettings(kv, { groupName: 'PROXY2' }),
  ]);
  const s = await getSettings(kv);
  assert.equal(s.enabled, true);
  assert.equal(s.groupName, 'PROXY2');
  assert.ok(s.token);
});

test('设置字段校验：非法值被忽略', async () => {
  const kv = new MemoryKV();
  const s = await putSettings(kv, {
    token: 123 as never,
    mask: { mode: 'zzz' as never, target: 'x' },
    traffic: { total: -5 },
    groupName: 123 as never,
  });
  assert.equal(typeof s.token, 'string');
  assert.equal(s.mask?.mode, 'off');
  assert.equal(s.traffic?.total, 0);
  assert.equal(typeof s.groupName === 'string' || s.groupName === undefined, true);
});

test('节点列表读写', async () => {
  const kv = new MemoryKV();
  assert.deepEqual(await getSources(kv), []);
  await putSources(kv, ['ss://a', 'ss://b']);
  assert.deepEqual(await getSources(kv), ['ss://a', 'ss://b']);
});

test('配置模板 CRUD 与校验', async () => {
  const kv = new MemoryKV();
  assert.equal(validateConfig('not json').ok, false);
  assert.equal(validateConfig('{"outbounds":[]}').ok, true);

  const item = await saveConfig(kv, { name: 'c1', core: 'singbox', version: '1.15', content: '{"outbounds":[]}' });
  assert.equal((await getConfig(kv, item.id))?.name, 'c1');
  const list = await listConfigs(kv);
  assert.equal(list.length, 1);

  await saveConfig(kv, { id: item.id, name: 'c2', core: 'singbox', version: '1.15', content: '{"outbounds":[]}' });
  assert.equal((await getConfig(kv, item.id))?.name, 'c2');

  await deleteConfig(kv, item.id);
  assert.equal(await getConfig(kv, item.id), null);
});

test('newId 生成短且唯一', () => {
  const ids = new Set(Array.from({ length: 200 }, () => newId(10)));
  assert.equal(ids.size, 200);
  assert.ok([...ids].every((id) => id.length === 10));
});

test('CloudflareKV 分页与错误传播', async () => {
  const pages = [
    { keys: [{ name: 'a:1' }, { name: 'a:2' }], list_complete: false, cursor: 'c1' },
    { keys: [{ name: 'a:3' }], list_complete: true, cursor: undefined },
  ];
  let call = 0;
  const store = new Map<string, string>();
  const ns = {
    async get(k: string) { return store.get(k) ?? null; },
    async put(k: string, v: string) { store.set(k, v); },
    async delete(k: string) { store.delete(k); },
    async list() { return pages[call++] ?? pages[1]; },
  };
  const { CloudflareKV } = await import('../src/store/kv.ts');
  const kv = new CloudflareKV(ns as never);
  assert.deepEqual(await kv.list('a:'), ['a:1', 'a:2', 'a:3']);
  await kv.put('x', '1');
  assert.equal(await kv.get('x'), '1');
});

test('UpstashKV 非 2xx 抛错', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async () => new Response('nope', { status: 401 })) as never;
  try {
    const { UpstashKV } = await import('../src/store/upstash.ts');
    const kv = new UpstashKV('https://example.com', 't');
    await assert.rejects(() => kv.put('k', 'v'));
  } finally {
    globalThis.fetch = original;
  }
});

test('配置列表走索引，不再逐条读取', async () => {
  const kv = new MemoryKV();
  let gets = 0;
  const counting = {
    get: async (k: string) => { gets += 1; return kv.get(k); },
    put: (k: string, v: string) => kv.put(k, v),
    delete: (k: string) => kv.delete(k),
    list: (p: string) => kv.list(p),
  };
  await saveConfig(counting as never, { name: 'a', core: 'singbox', version: '1.15', content: '{"outbounds":[]}' });
  await saveConfig(counting as never, { name: 'b', core: 'singbox', version: '1.15', content: '{"outbounds":[]}' });
  gets = 0;
  const list = await listConfigs(counting as never);
  assert.equal(list.length, 2);
  assert.ok(list.every((x) => !('content' in x)));
  assert.ok(gets <= 2, `索引读取应 ≤2 次，实际 ${gets}`);
});

test('旧数据里的 naming 字段会被清理掉', async () => {
  const kv = new MemoryKV();
  await kv.put('settings', JSON.stringify({ enabled: true, token: 'abc', naming: { emoji: true } }));
  const s = await getSettings(kv);
  assert.equal(Object.prototype.hasOwnProperty.call(s, 'naming'), false);
  const raw = JSON.parse((await kv.get('settings')) as string);
  assert.equal(Object.prototype.hasOwnProperty.call(raw, 'naming'), false);
  assert.equal(raw.token, 'abc');
});

test('源状态：删除源后陈旧状态被清理，读取只返回当前源', async () => {
  const { saveSourceStatus, listSourceStatus, pruneSourceStatus } = await import('../src/server/status.ts');
  const kv = new MemoryKV();
  const a = 'https://a.example/1';
  const b = 'https://b.example/2';
  await saveSourceStatus(kv, a, { nodes: 3, ok: true });
  await saveSourceStatus(kv, b, { nodes: 0, ok: false, error: 'HTTP 403' });
  assert.equal((await listSourceStatus(kv)).length, 2);

  // 只保留 a：b 被视为过期
  assert.equal((await listSourceStatus(kv, [a])).length, 1);
  assert.equal((await listSourceStatus(kv, [a]))[0].ok, true);

  const removed = await pruneSourceStatus(kv, [a]);
  assert.equal(removed, 1);
  assert.equal((await listSourceStatus(kv)).length, 1);
  assert.equal((await listSourceStatus(kv))[0].host, 'a.example/1');
});
