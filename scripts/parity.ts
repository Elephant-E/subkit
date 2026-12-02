import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseLine } from '../src/parsers/index.ts';

const corpus = 'tests/corpus.txt';
const lines = readFileSync(corpus, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
const ref = JSON.parse(execFileSync('python3', ['scripts/ref_parse.py', corpus], { encoding: 'utf8' })) as unknown[][];

const GEN = /^[A-Za-z0-9]{8}_(vmess|vless|trojan|hysteria2|anytls|tuic|shadowsocks|wireguard|socks|http|hysteria)$/;

// 已知的有意差异：http:// 不再强制 TLS（Python 版是 bug）
const KNOWN: Record<string, string[]> = { http: ['tls'] };

function canon(v: unknown, key = ''): unknown {
  if (Array.isArray(v)) return v.map((x) => canon(x));
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const drop = typeof o.type === 'string' ? KNOWN[o.type] ?? [] : [];
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(o).sort()) {
      if (drop.includes(k)) continue;
      out[k] = canon(o[k], k);
    }
    return out;
  }
  if (key === 'tag' && typeof v === 'string' && GEN.test(v)) return '<<gen>>';
  if (key === 'public_key' && typeof v === 'string') return v.replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return v;
}

let fail = 0;
lines.forEach((line, i) => {
  const mine = JSON.stringify(canon(parseLine(line)));
  const theirs = JSON.stringify(canon(ref[i] ?? []));
  if (mine !== theirs) {
    fail += 1;
    console.log(`x #${i + 1} ${line.slice(0, 70)}`);
    console.log('  py:', theirs);
    console.log('  ts:', mine);
  }
});
console.log(fail === 0 ? `一致 ${lines.length}/${lines.length}` : `不一致 ${fail}/${lines.length}`);
process.exit(fail === 0 ? 0 : 1);
