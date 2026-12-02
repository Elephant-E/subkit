import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { parseLine, parseText } from '../src/parsers/index.ts';

const corpus = readFileSync(new URL('./corpus.txt', import.meta.url), 'utf8');

test('语料全部可解析', () => {
  const nodes = parseText(corpus);
  const lines = corpus.split('\n').map((l) => l.trim()).filter(Boolean);
  assert.ok(nodes.length >= lines.length - 1, `nodes=${nodes.length} lines=${lines.length}`);
  assert.ok(nodes.every((n) => n.tag && n.type));
});

test('vmess 解析出 ws + tls', () => {
  const [node] = parseLine(corpus.split('\n')[0]);
  assert.equal(node.type, 'vmess');
  assert.equal(node.transport?.type, 'ws');
  assert.equal(node.tls?.enabled, true);
});

test('ss 的 uot 与插件不炸', () => {
  const nodes = parseText(corpus.split('\n').filter((l) => l.startsWith('ss://')).join('\n'));
  assert.ok(nodes.length >= 2);
  assert.ok(nodes.every((n) => n.type === 'shadowsocks'));
});

test('shadow-tls 返回两个节点', () => {
  const box = Buffer.from(JSON.stringify({ version: '1', password: 'pw', host: 'a.com' })).toString('base64');
  const uri = `ss://YWVzLTI1Ni1nY206cGFzcw@1.2.3.4:8388?shadow-tls=${encodeURIComponent(box)}#ST`;
  const nodes = parseLine(uri);
  assert.equal(nodes.length, 2);
  assert.equal(nodes[1].type, 'shadowtls');
});

test('vless reality 公钥去掉 padding', () => {
  const node = parseLine('vless://u@a.com:443?security=reality&pbk=abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG%3D&sid=ab#R')[0];
  assert.equal(node.tls?.reality?.public_key, 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG');
});
