import { test } from 'node:test';
import assert from 'node:assert';
import { cookieHeaderFrom, parseChallenge, solveChallenge } from '../src/fetch/anubis.ts';

const PAGE = `<!doctype html><html><body>
<script id="anubis_challenge" type="application/json">{"rules":{"algorithm":"fast","difficulty":2},"challenge":{"id":"abc","randomData":"d4a6","difficulty":2}}</script>
</body></html>`;

test('解析 Anubis 挑战页', () => {
  const ch = parseChallenge(PAGE);
  assert.ok(ch);
  assert.equal(ch?.challengeId, 'abc');
  assert.equal(ch?.difficulty, 2);
  assert.equal(parseChallenge('<html>no challenge</html>'), null);
  assert.equal(parseChallenge('<script id="anubis_challenge" type="application/json">{bad}</script>'), null);
});

test('求解证明并校验前缀', () => {
  const ch = parseChallenge(PAGE);
  assert.ok(ch);
  const sol = solveChallenge(ch as never, 100000);
  assert.ok(sol);
  assert.ok(sol?.hash.startsWith('00'));
  assert.equal(solveChallenge(ch as never, 5), null);
  assert.equal(solveChallenge({ ...ch, difficulty: 9 } as never), null);
});

test('同步 SHA-256 与 Node 实现一致', async () => {
  const { sha256Hex } = await import('../src/fetch/sha256.ts');
  const { createHash } = await import('node:crypto');
  for (const input of ['', 'abc', 'x'.repeat(300)]) {
    assert.equal(sha256Hex(input), createHash('sha256').update(input).digest('hex'));
  }
});

test('Set-Cookie 归一化为请求头', () => {
  const res = new Response('', { headers: { 'set-cookie': 'a=1; Path=/; HttpOnly' } });
  assert.equal(cookieHeaderFrom(res), 'a=1');
  assert.equal(cookieHeaderFrom(new Response('')), '');
});
