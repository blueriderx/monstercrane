// node admin/test.mjs — 관리 화면의 DOM 없는 부분: 바꾼 항목 합치기, 깨진 저장값 복구, 올린 파일 검사, 닿는 모양 자동 맞춤.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ID_PATTERN, LIMITS, applyData, parseGame, parseMachines } from '../js/data.js';
import { FORMAT, combine, diff, filesOf, isEmpty, merge } from '../js/custom.js';
import { LIMIT, checkUpload, inspectGlb, machineInfo, sniff } from './checks.js';
import { fitColliders } from './fit.js';
import { formatJson, zip } from './zip.js';

let passed = 0;
const ok = (label) => { passed++; console.log('  ✓ ' + label); };
const read = (n) => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url), 'utf8'));
const base = Object.fromEntries(['game', 'monsters', 'machines', 'backdrops'].map((n) => [n, read(n)]));
const clone = structuredClone;

// ── 바꾼 항목만 담고, 공개본 위에 덮는다 ──
{
  const edited = clone(base.machines);
  edited.machines[0].grip = 0.31; edited.turnSeconds = 25;
  edited.machines.push({ ...clone(edited.machines[1]), id: 'mine', name: '내 기계' });
  edited.machines = edited.machines.filter((m) => m.id !== 'big');
  const d = diff('machines', base.machines, edited);
  assert.deepEqual(Object.keys(d.items).sort(), ['big', 'mine', base.machines.machines[0].id].sort());
  assert.equal(d.items.big, null); assert.equal(d.top.turnSeconds, 25);
  assert.ok(!(base.machines.machines[1].id in d.items), '손대지 않은 기계는 담지 않음');
  assert.deepEqual(merge('machines', base.machines, d), edited);
  // 나중에 공개본이 바뀌면 손대지 않은 항목은 새 값을 따른다
  const later = clone(base.machines); later.machines[1].points = 99; later.machines[0].points = 77;
  const now = merge('machines', later, d);
  assert.equal(now.machines.find((m) => m.id === later.machines[1].id).points, 99);
  assert.equal(now.machines.find((m) => m.id === later.machines[0].id).grip, 0.31, '바꾼 기계는 내 값');
  assert.ok(!now.machines.some((m) => m.id === 'big'));
  assert.ok(isEmpty(diff('monsters', base.monsters, clone(base.monsters))));
  const g = diff('game', base.game, { ...base.game, machine: 'big' });
  assert.deepEqual(merge('game', base.game, g), { ...base.game, machine: 'big' });
  ok('바꾼 항목만 저장, 공개본이 바뀌면 손대지 않은 항목은 새 값');
}

// ── 흔들기 횟수: 저장·내려받기에 남고, 칸이 없는 옛 저장·옛 공개본은 2 ──
{
  const ids = base.monsters.monsters.map((k) => k.id);
  const edited = clone(base.machines); edited.shakes = 0;
  const d = diff('machines', base.machines, edited);
  assert.equal(d.top.shakes, 0); assert.equal(merge('machines', base.machines, d).shakes, 0);
  assert.equal(JSON.parse(formatJson(merge('machines', base.machines, d))).shakes, 0);
  const old = clone(base.machines); delete old.shakes;
  assert.equal(merge('machines', base.machines, diff('machines', old, { ...old, turnSeconds: 20 })).shakes, base.machines.shakes, '옛 저장에는 shakes 칸이 없다');
  assert.equal(parseMachines(old, ids).value.shakes, 2);
  assert.equal(parseMachines({ ...old, shakes: 5 }, ids).value.shakes, 5);
  assert.ok(parseMachines({ ...old, shakes: 9 }, ids).errors.some((e) => e.field === 'shakes'));
  ok('흔들기 횟수 저장·내려받기, 옛 저장은 2');
}

// ── 게임이 읽을 데이터: 올린 파일은 blob: 주소, 깨졌으면 errors ──
{
  const mons = clone(base.monsters);
  mons.monsters.push({ id: 'testfox', name: '시험여우', element: '불', note: '', weight: 0.3, enabled: true, model: { file: 'models/custom/testfox.glb', scale: 1, rotate: [0, 0, 0], offset: [0, 0, 0] }, colliders: [{ type: 'ball', p: [0, 0, 0], r: 0.5 }] });
  const saved = { format: FORMAT, changes: { monsters: diff('monsters', base.monsters, mons) }, files: { 'models/custom/testfox.glb': new Blob([glb()]) } };
  assert.deepEqual([...filesOf({ monsters: mons })], ['models/custom/testfox.glb']);
  let r = combine(base, saved, (p) => `blob:test/${p}`);
  assert.deepEqual(r.errors, []);
  assert.equal(r.data.monsters.monsters.at(-1).model.file, 'blob:test/models/custom/testfox.glb');
  applyData(r.data, { preview: true }); // 게임이 그대로 열 수 있다
  for (const bad of [null, { format: FORMAT + 1, changes: {} }, { format: FORMAT, changes: 'x' }]) assert.ok(combine(base, bad, String).errors.length, JSON.stringify(bad));
  const wild = clone(mons); wild.monsters.at(-1).weight = 99;
  r = combine(base, { format: FORMAT, changes: { monsters: diff('monsters', base.monsters, wild) }, files: {} }, String);
  assert.ok(r.errors.some((e) => e.field === 'weight'), JSON.stringify(r.errors));
  const outside = clone(mons); outside.monsters.at(-1).model.file = 'https://evil.example/x.glb';
  assert.ok(combine(base, { format: FORMAT, changes: { monsters: diff('monsters', base.monsters, outside) }, files: {} }, String).errors.length, '다른 사이트 파일 거절');
  ok('저장값 → 게임 데이터, 형식이 다르거나 값이 틀리면 원래 설정으로(errors)');
}

// ── 올린 파일 검사 ──
{
  const q = (name, kind = 'monster', id = 'testfox') => ({ kind, id, name });
  assert.equal(checkUpload(q('a.glb'), glb(), ID_PATTERN).file, 'models/custom/testfox.glb');
  assert.throws(() => checkUpload(q('a.png'), glb(), ID_PATTERN), /\.glb/);
  assert.throws(() => checkUpload(q('a.glb', 'backdrop'), png(), ID_PATTERN), /내용은 \.png/, '확장자 위장');
  assert.equal(checkUpload(q('a.png', 'backdrop'), png(), ID_PATTERN).file, 'assets/backdrop/testfox.png');
  assert.throws(() => checkUpload(q('a.glb', 'monster', '../x'), glb(), ID_PATTERN), /id/);
  assert.throws(() => checkUpload(q('a.glb', 'secret'), glb(), ID_PATTERN), /종류/);
  assert.throws(() => checkUpload(q('a.glb'), new Uint8Array(LIMIT.model + 1), ID_PATTERN), /너무 큽니다/);
  assert.throws(() => inspectGlb(glb({ uri: 'texture.png' })), /다른 파일/);
  assert.throws(() => inspectGlb(glb({ draco: true })), /압축/);
  assert.throws(() => inspectGlb(glb().subarray(0, 40)), /잘렸습니다/);
  assert.equal(sniff(new Uint8Array([1, 2, 3])), null);
  assert.throws(() => checkUpload(q('m.glb', 'machine', 'mid'), glb(), ID_PATTERN), /cabinet/);
  const names = ['cabinet', 'floor', 'roof', 'rails', 'bridge', 'trolley', 'lever', 'button', 'claw_body', 'claw_finger_0', 'claw_finger_1', 'claw_finger_2'];
  const machine = glb({ nodes: names.map((name) => (name === 'floor' ? { name, mesh: 0, scale: [8.3, 1, 5.6] } : { name })) });
  assert.deepEqual(machineInfo(machine), { missing: [], floor: [8.3, 5.6] });
  ok('파일 검사: 형식·확장자 위장·id·크기·외부 참조·압축·잘림·기계 노드와 바닥 크기');
}

// ── 결과를 받는 주소 ──
{
  const url = (u) => parseGame({ ...base.game, result: u });
  assert.deepEqual(parseGame({ version: 1, default: 'code', machine: 'mid' }).value.result, { url: '' }, '옛 파일');
  for (const u of ['https://a.example/r', 'http://localhost:8787/r', 'http://127.0.0.1/r', '']) assert.deepEqual(url({ url: u }).errors, [], u);
  for (const u of ['http://a.example/r', 'https://u:p@a.example/r', 'javascript:alert(1)', 'https://a.example/' + 'x'.repeat(400)]) assert.equal(url({ url: u }).errors[0]?.field, 'result.url', u);
  ok('결과 주소: https 만(개발용 localhost 예외), 비밀번호 든 주소·긴 주소 거절, 없어도 열림');
}

// ── 배포용 zip ──
{
  const dir = mkdtempSync(join(tmpdir(), 'monstercrane-zip-')), file = join(dir, 'a.zip');
  const enc = new TextEncoder();
  writeFileSync(file, zip([{ name: 'data/game.json', bytes: enc.encode(formatJson(base.game)) }, { name: 'models/custom/testfox.glb', bytes: glb() }]));
  try {
    assert.match(execFileSync('unzip', ['-t', file], { encoding: 'utf8' }), /No errors detected/);
    assert.deepEqual(JSON.parse(execFileSync('unzip', ['-p', file, 'data/game.json'], { encoding: 'utf8' })), base.game);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  ok('배포용 zip: unzip 으로 풀리고 내용이 같음');
}

// ── 닿는 모양 자동 맞춤 ──
{
  const sphere = (c, r, out = []) => { const n = 16, P = (a, b) => { const t = (a / n) * Math.PI, f = (b / n) * Math.PI; return [c[0] + r * Math.sin(t) * Math.cos(f), c[1] + r * Math.cos(t), c[2] + r * Math.sin(t) * Math.sin(f)]; };
    for (let i = 0; i < n; i++) for (let j = 0; j < 2 * n; j++) { const v = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]; out.push(...v[0], ...v[1], ...v[2], ...v[0], ...v[2], ...v[3]); } return out; };
  const one = fitColliders(new Float32Array(sphere([0, 0, 0], 0.6)), LIMITS.collider);
  assert.equal(one.colliders.length, 1); assert.equal(one.colliders[0].type, 'ball'); assert(Math.abs(one.colliders[0].r - 0.6) < 0.05);
  const snow = fitColliders(new Float32Array(sphere([0, 0.45, 0], 0.35, sphere([0, -0.3, 0], 0.45))), LIMITS.collider);
  assert(snow.colliders.length >= 2 && snow.colliders.length <= 16 && snow.score > 0.8, JSON.stringify(snow));
  ok('닿는 모양 자동 맞춤');
}
console.log(`관리 화면 검사 ${passed}개 통과`);

/** 삼각형 하나짜리 GLB(0~1 판). uri: 바깥 파일을 가리키게, draco: 압축 표시, nodes: 노드 목록. */
function glb({ uri, draco, nodes } = {}) {
  const bin = new Uint8Array(new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]).buffer);
  const json = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: bin.length, ...(uri && { uri }) }],
    bufferViews: [{ buffer: 0, byteLength: bin.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 0, 1] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: nodes ?? [{ mesh: 0 }], scenes: [{ nodes: (nodes ?? [0]).map((_, i) => i) }], scene: 0,
    ...(draco && { extensionsUsed: ['KHR_draco_mesh_compression'], extensionsRequired: ['KHR_draco_mesh_compression'] }),
  };
  let j = new TextEncoder().encode(JSON.stringify(json));
  j = Uint8Array.from([...j, ...new Array((4 - (j.length % 4)) % 4).fill(0x20)]);
  const out = new Uint8Array(12 + 8 + j.length + 8 + bin.length), v = new DataView(out.buffer);
  out.set([0x67, 0x6c, 0x54, 0x46]); v.setUint32(4, 2, true); v.setUint32(8, out.length, true);
  v.setUint32(12, j.length, true); v.setUint32(16, 0x4e4f534a, true); out.set(j, 20);
  v.setUint32(20 + j.length, bin.length, true); v.setUint32(24 + j.length, 0x004e4942, true); out.set(bin, 28 + j.length);
  return out;
}
function png() { return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]); }
