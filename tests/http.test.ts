import { test } from 'node:test';
import assert from 'node:assert';
import { json, textError, methodNotAllowed } from '../src/server/http.ts';
import { assertPublicTarget, isPrivateHost } from '../src/server/ssrf.ts';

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

test('http/https：base64 凭据与明文凭据都能解析', async () => {
  const { parseLine } = await import('../src/parsers/index.ts');
  const b = (t: string) => Buffer.from(t).toString('base64').replace(/=+$/, '');
  const a = parseLine(`http://${b('u:p@1.2.3.4:8080')}#A`)[0];
  assert.equal(a.server, '1.2.3.4');
  assert.equal(a.username, 'u');
  assert.equal(a.password, 'p');

  const c = parseLine('https://user:pass@example.com:443#B')[0];
  assert.equal(c.server, 'example.com');
  assert.equal(c.username, 'user');
  assert.equal(c.password, 'pass');
  assert.equal(c.tls?.enabled, true);
});
