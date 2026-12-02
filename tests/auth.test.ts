import { test } from 'node:test';
import assert from 'node:assert';
import { sha256Hex, timingSafeEqual, adminOk, adminTokenOf, authEnabled } from '../src/server/auth.ts';
import { json, textError, methodNotAllowed } from '../src/server/http.ts';
import { assertPublicTarget, isPrivateHost } from '../src/server/subscribe.ts';
import { MemoryKV } from '../src/store/kv.ts';

test('sha256 与常量时间比较', async () => {
  const a = await sha256Hex('hello');
  const b = await sha256Hex('hello');
  const c = await sha256Hex('hellp');
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(a.length, 64);
  assert.ok(timingSafeEqual(a, b));
  assert.ok(!timingSafeEqual(a, c));
  assert.ok(!timingSafeEqual(a, a.slice(0, 10)));
});

test('鉴权是可选开关：仅当设置 ADMIN_TOKEN 时生效', async () => {
  const kv = new MemoryKV();
  const off = { KV: kv };
  assert.equal(authEnabled(off), false);
  const anon = new Request('http://x/admin');
  assert.equal(await adminOk(anon, off, new URL('http://x/admin'), {}, true), false);

  const on = { KV: kv, ADMIN_TOKEN: 'envpass' };
  assert.equal(authEnabled(on), true);
  assert.equal(authEnabled({ KV: kv }, { adminTokenHash: 'x' }), true);
  assert.equal(await adminTokenOf(on), await sha256Hex('envpass'));

  const hashed = await sha256Hex('envpass');
  const withCookie = new Request('http://x/admin', { headers: { cookie: `subkit_admin=${hashed}` } });
  assert.equal(await adminOk(withCookie, on, new URL('http://x/admin'), {}), true);

  const plain = new Request('http://x/admin', { headers: { cookie: 'subkit_admin=envpass' } });
  assert.equal(await adminOk(plain, on, new URL('http://x/admin'), {}), false);

  const anon2 = new Request('http://x/admin');
  assert.equal(await adminOk(anon2, on, new URL('http://x/admin?token=envpass'), {}, true), true);
  assert.equal(await adminOk(anon2, on, new URL('http://x/admin?token=envpass'), {}, false), false);
});

test('统一响应助手', async () => {
  const ok = json({ ok: true });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  assert.equal(ok.headers.get('x-content-type-options'), 'nosniff');

  const err = textError(403, 'nope');
  assert.equal(err.status, 403);
  assert.ok((err.headers.get('content-type') || '').includes('text/plain'));

  const m = methodNotAllowed('GET, PUT');
  assert.equal(m.status, 405);
  assert.equal(m.headers.get('allow'), 'GET, PUT');
});

test('SSRF：字面量与域名判定', async () => {
  assert.equal(isPrivateHost('127.0.0.1'), true);
  assert.equal(isPrivateHost('10.0.0.1'), true);
  assert.equal(isPrivateHost('198.18.0.1'), true);
  assert.equal(isPrivateHost('8.8.8.8'), false);
  assert.equal(isPrivateHost('a.nip.io'), true);

  assert.equal(await assertPublicTarget('http://169.254.169.254/latest'), false);
  assert.equal(await assertPublicTarget('javascript:alert(1)'), false);
  assert.equal(await assertPublicTarget('file:///etc/passwd'), false);
  assert.equal(await assertPublicTarget('not a url'), false);
});
