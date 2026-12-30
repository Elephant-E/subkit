import { test } from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parsePorts, formatPorts, toSingboxServerPorts } from '../src/shared/ports.ts';
import { parseLine } from '../src/parsers/index.ts';
import { sanitizeNode } from '../src/parsers/sanitize.ts';
import { detect } from '../src/fetch/detect.ts';
import { fromMihomoProxy } from '../src/transform/from-mihomo/index.ts';
import { toMihomoProxy } from '../src/render/mihomo/proxy.ts';
import { buildMihomo } from '../src/render/mihomo/index.ts';
import { buildSingbox } from '../src/render/singbox/index.ts';
import { toYaml } from '../src/render/yaml.ts';
import { toSurge, toSurfboard, toLoon } from '../src/render/clients/index.ts';
import { toUri } from '../src/render/to-uri.ts';
import { TEST_SINGBOX, TEST_MIHOMO } from './fixtures/templates.ts';
import type { ProxyNode } from '../src/parsers/types.ts';

const hyUri = (query: string, hostPort = 'example.com:4997') => `hysteria2://pw@${hostPort}?sni=example.com&${query}#HK%2001`;

function parseOne(uri: string): ProxyNode {
  const nodes = parseLine(uri);
  assert.equal(nodes.length, 1, `应解析出 1 个节点: ${uri}`);
  return nodes[0];
}

test('parsePorts：单端口 / 区间 / 冒号 / 列表 / 空格', () => {
  assert.deepEqual(parsePorts('443'), { ok: true, ranges: [{ start: 443, end: 443 }] });
  assert.deepEqual(parsePorts('4000-4999'), { ok: true, ranges: [{ start: 4000, end: 4999 }] });
  assert.deepEqual(parsePorts('4000:4999'), { ok: true, ranges: [{ start: 4000, end: 4999 }] });
  assert.deepEqual(parsePorts('80,443,8000-9000'), {
    ok: true,
    ranges: [{ start: 80, end: 80 }, { start: 443, end: 443 }, { start: 8000, end: 9000 }],
  });
  assert.deepEqual(parsePorts(' 80 , 443 '), {
    ok: true,
    ranges: [{ start: 80, end: 80 }, { start: 443, end: 443 }],
  });
  assert.deepEqual(parsePorts(['4000:4999', '5000']), {
    ok: true,
    ranges: [{ start: 4000, end: 4999 }, { start: 5000, end: 5000 }],
  });
  assert.deepEqual(parsePorts([{ start: 443, end: 443 }]), { ok: true, ranges: [{ start: 443, end: 443 }] });
});

test('parsePorts：顺序 / 重复 / 边界', () => {
  assert.deepEqual(parsePorts('9000-9100,80,80-90,9000-9100'), {
    ok: true,
    ranges: [{ start: 80, end: 80 }, { start: 80, end: 90 }, { start: 9000, end: 9100 }],
  });
  assert.deepEqual(parsePorts('1'), { ok: true, ranges: [{ start: 1, end: 1 }] });
  assert.deepEqual(parsePorts('65535'), { ok: true, ranges: [{ start: 65535, end: 65535 }] });
  assert.deepEqual(parsePorts('65535-65535'), { ok: true, ranges: [{ start: 65535, end: 65535 }] });
  assert.deepEqual(parsePorts('1-65535'), { ok: true, ranges: [{ start: 1, end: 65535 }] });
});

test('parsePorts：越界 / 反向 / 非法字符一律拒绝', () => {
  for (const bad of ['0', '65536', '1-65536', '0-10', '5000-4000', '4000:3999', 'abc', '80-', '-90', '80--90', '80:90:100', '', '   ', '80,abc', '80,0']) {
    const r = parsePorts(bad);
    assert.equal(r.ok, false, `应拒绝: ${JSON.stringify(bad)}`);
  }
  assert.equal(parsePorts(undefined).ok, false);
  assert.equal(parsePorts({}).ok, false);
});

test('序列化：连字符（mihomo / URI）与冒号（sing-box）互不串用，且可往返', () => {
  const ranges = [{ start: 80, end: 80 }, { start: 443, end: 443 }, { start: 8000, end: 9000 }];
  const hyphen = formatPorts(ranges);
  assert.equal(hyphen, '80,443,8000-9000');
  assert.deepEqual(toSingboxServerPorts(ranges), ['80', '443', '8000:9000']);

  const backFromHyphen = parsePorts(hyphen);
  assert.ok(backFromHyphen.ok);
  assert.deepEqual(backFromHyphen.ranges, ranges);

  const backFromColon = parsePorts(toSingboxServerPorts(ranges).join(','));
  assert.ok(backFromColon.ok);
  assert.deepEqual(backFromColon.ranges, ranges);
});

test('Hysteria2 解析：mport（冒号/连字符/多值）与 host 列表都结构化', () => {
  const byMport = parseOne(hyUri('mport=4000%3A4999'));
  assert.deepEqual(byMport.server_ports, [{ start: 4000, end: 4999 }]);
  assert.equal(byMport.server_port, 4997);

  const byHostList = parseOne('hysteria2://pw@example.com:4997,4000-4999?sni=example.com#HK%2002');
  assert.deepEqual(byHostList.server_ports, [{ start: 4000, end: 4999 }]);
  assert.equal(byHostList.server_port, 4997);

  const multi = parseOne(hyUri('mport=80,443,8000-9000'));
  assert.deepEqual(multi.server_ports, [{ start: 80, end: 80 }, { start: 443, end: 443 }, { start: 8000, end: 9000 }]);

  const plain = parseOne(hyUri(''));
  assert.equal(plain.server_ports, undefined);
});

test('Hysteria2 解析：非法端口跳跃跳过节点，绝不带进输出', () => {
  for (const q of ['mport=5000-4000', 'mport=abc', 'mport=70000', 'mport=0-10']) {
    assert.deepEqual(parseLine(hyUri(q)), [], `应跳过: ${q}`);
  }
  assert.deepEqual(parseLine('hysteria2://pw@example.com:4997,4000-abc?sni=example.com#X'), []);
});

test('Mihomo 输出：ports 一律连字符语法，不再出现冒号范围', () => {
  const node = parseOne(hyUri('mport=4000%3A4999'));
  const proxy = toMihomoProxy(node);
  assert.ok(proxy);
  assert.equal(proxy.ports, '4000-4999');
  assert.equal(proxy.port, 4997);
  assert.equal(/[:]/.test(String(proxy.ports).replace(/^\d+(,\d+)*(-\d+)?$/, '')), false);

  const multi = toMihomoProxy(parseOne(hyUri('mport=80,443,8000-9000')));
  assert.equal(multi.ports, '80,443,8000-9000');

  const plain = toMihomoProxy(parseOne(hyUri('')));
  assert.equal('ports' in plain, false);
});

test('sing-box 输出：server_ports 保持其冒号区间语法', () => {
  const node = parseOne(hyUri('mport=4000%3A4999'));
  const cfg = buildSingbox(TEST_SINGBOX, { main: [node] });
  const out = (cfg.outbounds as Record<string, unknown>[]).find((o) => o.type === 'hysteria2');
  assert.ok(out);
  assert.deepEqual(out.server_ports, ['4000:4999']);

  const multi = buildSingbox(TEST_SINGBOX, { main: [parseOne(hyUri('mport=80,443,8000-9000'))] });
  const out2 = (multi.outbounds as Record<string, unknown>[]).find((o) => o.type === 'hysteria2');
  assert.deepEqual(out2.server_ports, ['80', '443', '8000:9000']);
});

test('Hysteria2 URI / Base64：mport 用连字符并正确编码，不再输出 %3A', () => {
  const node = parseOne(hyUri('mport=4000%3A4999'));
  const uri = String(toUri(node));
  assert.match(uri, /mport=4000-4999/);
  assert.equal(uri.includes('%3A'), false);

  const multi = String(toUri(parseOne(hyUri('mport=80,443,8000-9000'))));
  assert.match(multi, /mport=80%2C443%2C8000-9000/);

  // 再解析一次仍能拿回同样的区间
  const round = parseLine(uri)[0];
  assert.deepEqual(round.server_ports, [{ start: 4000, end: 4999 }]);

  // 单端口节点不产生 mport
  const plain = String(toUri(parseOne(hyUri(''))));
  assert.equal(plain.includes('mport='), false);
});

test('Mihomo 导入：ports（连字符 / 冒号 / 列表）还原为结构化区间', () => {
  const base = { name: 'HY', type: 'hysteria2', server: 'e.com', port: 443, password: 'pw' };
  const a = fromMihomoProxy({ ...base, ports: '4000-4999' });
  assert.deepEqual(a?.server_ports, [{ start: 4000, end: 4999 }]);
  const b = fromMihomoProxy({ ...base, ports: '4000:4999' });
  assert.deepEqual(b?.server_ports, [{ start: 4000, end: 4999 }]);
  const c = fromMihomoProxy({ ...base, ports: '80,443,8000-9000' });
  assert.deepEqual(c?.server_ports, [{ start: 80, end: 80 }, { start: 443, end: 443 }, { start: 8000, end: 9000 }]);
  assert.equal(fromMihomoProxy({ ...base, ports: '5000-4000' }), null);
  assert.equal(fromMihomoProxy({ ...base, ports: 'abc' }), null);
});

test('sing-box JSON 导入：server_ports 规范为结构化；非法只跳过该节点', () => {
  const cfg = {
    outbounds: [
      { type: 'hysteria2', tag: 'H1', server: 'e.com', server_port: 443, password: 'p', server_ports: ['4000:4999', '5000'] },
      { type: 'hysteria2', tag: 'H2', server: 'e.com', server_port: 443, password: 'p', server_ports: ['5000-4000'] },
      { type: 'direct', tag: 'DIRECT' },
    ],
  };
  const d = detect(JSON.stringify(cfg));
  assert.equal(d.nodes.length, 1);
  assert.equal(d.nodes[0].tag, 'H1');
  assert.deepEqual(d.nodes[0].server_ports, [{ start: 4000, end: 4999 }, { start: 5000, end: 5000 }]);

  const direct = detect(JSON.stringify({ outbounds: [{ type: 'hysteria2', tag: 'H3', server: 'e.com', server_port: 443, password: 'p', server_ports: ['bad'] }] }));
  assert.equal(direct.nodes.length, 0);

  // 重新输出回 sing-box 仍是合法写法
  const out = buildSingbox(TEST_SINGBOX, { main: d.nodes });
  const ob = (out.outbounds as Record<string, unknown>[]).find((o) => o.tag === 'H1');
  assert.deepEqual(ob.server_ports, ['4000:4999', '5000']);
});

test('sanitizeNode：非法 server_ports 返回 null', () => {
  assert.equal(sanitizeNode({ tag: 'x', type: 'hysteria2', server_ports: ['1:2:3'] } as ProxyNode), null);
  const ok = sanitizeNode({ tag: 'x', type: 'hysteria2', server_ports: ['4000:4999'] } as ProxyNode);
  assert.deepEqual(ok?.server_ports, [{ start: 4000, end: 4999 }]);
});

test('非 Hysteria2 节点不受影响（不产生 ports / server_ports）', () => {
  const nodes = parseLine('vmess://' + Buffer.from(JSON.stringify({ v: '2', ps: 'VM', add: 'v.example.com', port: '443', id: '11111111-1111-4111-8111-111111111111', aid: '0', net: 'ws', path: '/ws', host: 'v.example.com', tls: 'tls', sni: 'v.example.com' })).toString('base64'));
  const out = toMihomoProxy(nodes[0]);
  assert.equal('ports' in out, false);
  const cfg = buildSingbox(TEST_SINGBOX, { main: nodes });
  const ob = (cfg.outbounds as Record<string, unknown>[]).find((o) => o.type === 'vmess');
  assert.equal('server_ports' in ob, false);
  const u = String(toUri(nodes[0]));
  assert.equal(u.includes('mport'), false);
});

test('Mihomo 全量生成：节点数不变，ports 无冒号范围，mihomo -t 退出 0', () => {
  const nodes: ProxyNode[] = [
    parseOne(hyUri('mport=4000%3A4999')),
    parseOne(hyUri('mport=21000-21999')),
    parseOne(hyUri('mport=80,443,8000-9000')),
    parseOne('vmess://' + Buffer.from(JSON.stringify({ v: '2', ps: 'VM', add: 'v.example.com', port: '443', id: '11111111-1111-4111-8111-111111111111', aid: '0', net: 'ws', path: '/ws', host: 'v.example.com', tls: 'tls', sni: 'v.example.com' })).toString('base64')),
  ];
  const cfg = buildMihomo(structuredClone(TEST_MIHOMO) as never, { main: nodes });
  const yaml = toYaml(cfg as never);
  assert.equal((cfg.proxies ?? []).length, nodes.length, '节点数不应变化');
  assert.equal(/ports:\s*"?\d+:\d+/.test(yaml), false, 'ports 不得出现冒号范围');
  assert.match(yaml, /ports: "4000-4999"/);
  assert.match(yaml, /ports: "21000-21999"/);

  const bin = process.env.MIHOMO_BIN || 'mihomo';
  const probe = spawnSync(bin, ['-v'], { encoding: 'utf8' });
  if (probe.error || probe.status !== 0) {
    console.warn('[ports.test] 未找到 mihomo 可执行文件，跳过 -t 校验（设 MIHOMO_BIN 指向二进制即可启用）');
    return;
  }
  const dir = mkdtempSync(join(tmpdir(), 'subkit-mh-'));
  try {
    const file = join(dir, 'config.yaml');
    writeFileSync(file, yaml);
    const res = spawnSync(bin, ['-t', '-d', dir, '-f', file], { encoding: 'utf8' });
    assert.equal(res.status, 0, `mihomo -t 失败: ${(res.stderr || res.stdout || '').slice(-400)}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Surge / Surfboard / Loon：端口跳跃按各自语法输出', () => {
  const node = parseOne(hyUri('mport=4000%3A4999'));
  assert.match(toSurge([node]), /port-hopping="4000-4999"/);
  assert.match(toSurfboard([node]), /port-hopping="4000-4999"/);
  assert.match(toLoon([node]), /server-ports="4000-4999"/);

  const multi = parseOne(hyUri('mport=80,443,8000-9000'));
  assert.match(toSurge([multi]), /port-hopping="80;443;8000-9000"/);
  assert.match(toSurfboard([multi]), /port-hopping="80;443;8000-9000"/);
  assert.match(toLoon([multi]), /server-ports="80,443,8000-9000"/);

  const plain = parseOne(hyUri(''));
  assert.equal(toSurge([plain]).includes('port-hopping'), false);
  assert.equal(toSurfboard([plain]).includes('port-hopping'), false);
  assert.equal(toLoon([plain]).includes('server-ports'), false);
});
