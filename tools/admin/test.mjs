// node tools/admin/test.mjs — 관리 서버 검사. 프로젝트를 임시 폴더에 복사해 돌리므로 실제 data/ 는 건드리지 않는다.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { fitColliders } from './fit.js';
import { LIMITS, roomFor } from '../../js/data.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// 닿는 모양 자동 맞춤: 공 하나짜리 메시 → 그 공, 눈사람 → 1~16개로 잘 겹침
const sphere = (c, r, out = []) => { const n = 16, P = (a, b) => { const t = (a / n) * Math.PI, f = (b / n) * Math.PI; return [c[0] + r * Math.sin(t) * Math.cos(f), c[1] + r * Math.cos(t), c[2] + r * Math.sin(t) * Math.sin(f)]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < 2 * n; j++) { const q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]; out.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]); } return out; };
{
  const one = fitColliders(new Float32Array(sphere([0, 0, 0], 0.6)), LIMITS.collider);
  assert.equal(one.colliders.length, 1); assert.equal(one.colliders[0].type, 'ball'); assert(Math.abs(one.colliders[0].r - 0.6) < 0.05, JSON.stringify(one));
  const snow = fitColliders(new Float32Array(sphere([0, 0.45, 0], 0.35, sphere([0, -0.3, 0], 0.45))), LIMITS.collider);
  assert(snow.colliders.length >= 2 && snow.colliders.length <= 16 && snow.score > 0.8, JSON.stringify(snow));
  console.log('  ✓ 닿는 모양 자동 맞춤');
}
const PROJECT = path.resolve(HERE, '..', '..');
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'monstercrane-admin-test-'));
const root = path.join(tmp, 'project');
for (const dir of ['js', 'data', 'test', 'lib/rapier']) await fs.cp(path.join(PROJECT, dir), path.join(root, dir), { recursive: true });
for (const dir of ['.backup', '.trash', '.staging']) await fs.rm(path.join(root, 'data', dir), { recursive: true, force: true }); // 실제로 저장한 기록이 섞이면 개수 검사가 어긋난다
await fs.writeFile(path.join(root, 'index.html'), '<!doctype html><title>game</title>');
for (const dir of ['blender', 'tools/admin', '한글']) await fs.mkdir(path.join(root, dir), { recursive: true });
await fs.copyFile(path.join(PROJECT, 'blender', 'index.html'), path.join(root, 'blender', 'index.html'));
await fs.copyFile(path.join(PROJECT, 'tools', 'admin', 'server.mjs'), path.join(root, 'tools', 'admin', 'server.mjs'));
await fs.writeFile(path.join(root, '한글', '그림 1.txt'), '안녕');
await fs.writeFile(path.join(root, '.env'), 'SECRET=1');
await fs.writeFile(path.join(root, 'client_secret_x.json'), '{}');
await fs.mkdir(path.join(root, 'graft'), { recursive: true });
await fs.writeFile(path.join(root, 'graft', 'card.md'), 'x');
await fs.writeFile(path.join(tmp, 'outside.txt'), 'outside');
await fs.symlink(path.join(tmp, 'outside.txt'), path.join(root, 'leak.txt'));
await fs.symlink(tmp, path.join(root, 'models'), 'dir'); // models/ 가 프로젝트 밖을 가리키는 경우

const server = spawn(process.execPath, [path.join(HERE, 'server.mjs'), '--root', root, '--port', '0', '--trial-timeout', '120'], { stdio: ['ignore', 'pipe', 'inherit'] });
const base = await new Promise((done, fail) => {
  let out = '';
  server.stdout.on('data', (c) => { out += c; const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)/); if (m) done(m[0]); });
  server.on('exit', () => fail(new Error('서버가 켜지지 않음')));
});
const port = new URL(base).port;
let passed = 0;
const ok = (label) => { passed++; console.log('  ✓ ' + label); };

try {
  const html = await (await fetch(`${base}/admin/`)).text();
  const token = html.match(/name="admin-token" content="([0-9a-f]{48})"/)?.[1];
  assert(token, '관리 화면에 토큰이 들어 있어야 함');
  const H = { 'x-admin-token': token, origin: base, 'content-type': 'application/json' };
  const call = async (method, url, body, headers = H) => {
    const r = await fetch(base + url, { method, headers, body: body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  // fetch 는 Host 를 못 바꾸므로 http 모듈로 보낸다
  const raw = (headers, method = 'GET', url = '/api/state') => new Promise((done) => {
    import('node:http').then(({ request }) => { const q = request({ host: '127.0.0.1', port, path: url, method, headers }, (r) => { r.resume(); done(r.statusCode); }); q.end(); });
  });

  // ── 출입 ──
  assert.equal((await call('GET', '/api/state', undefined, {})).status, 401); ok('토큰 없음 거절');
  assert.equal((await call('GET', '/api/state', undefined, { 'x-admin-token': 'f'.repeat(48) })).status, 401); ok('틀린 토큰 거절');
  assert.equal(await raw({ host: 'evil.example:' + port, 'x-admin-token': token }), 421); ok('위조 Host 거절');
  assert.equal(await raw({ host: `127.0.0.1:${port}`, origin: 'http://evil.example', 'x-admin-token': token, 'content-type': 'application/json' }, 'POST', '/api/save'), 403); ok('위조 Origin 거절');
  assert.equal((await call('POST', '/api/save', { changes: {} }, { 'x-admin-token': token, 'content-type': 'application/json' })).status, 403); ok('Origin 없는 변경 거절');

  // ── 한 서버: 게임은 /, Blender 는 /blender/, 관리는 /admin/ ──
  for (const p of ['/', '/index.html', '/blender/']) {
    const r = await fetch(base + p);
    assert.equal(r.status, 200, p);
    const text = await r.text();
    assert(!text.includes(token) && !/admin-token/.test(text), `게임 HTML 에 관리 토큰이 없어야 함: ${p}`);
  }
  assert.match(await (await fetch(base + '/')).text(), /<title>game<\/title>/);
  let red = await fetch(base + '/blender', { redirect: 'manual' });
  assert.equal(red.status, 301); assert.equal(red.headers.get('location'), '/blender/');
  red = await fetch(base + '/admin', { redirect: 'manual' });
  assert.equal(red.headers.get('location'), '/admin/');
  const ko = await fetch(base + '/' + encodeURIComponent('한글') + '/' + encodeURIComponent('그림 1.txt'));
  assert.equal(ko.status, 200); assert.equal(await ko.text(), '안녕');
  const js = await fetch(base + '/js/data.js');
  assert.match(js.headers.get('content-type'), /javascript/);
  assert.equal((await fetch(base + '/js/data.js', { headers: { 'if-modified-since': js.headers.get('last-modified') } })).status, 304);
  ok('게임이 / 에서 열림, 게임 HTML 에 토큰 없음, 폴더·한글 이름·다시 받기');
  for (const host of [`127.0.0.1:${port}`, `localhost:${port}`]) assert.equal(await raw({ host }, 'GET', '/index.html'), 200, host);
  for (const host of [`example.com:${port}`, `127.0.0.1:1`, `localhost`, `0.0.0.0:${port}`]) assert.equal(await raw({ host }, 'GET', '/index.html'), 421, host);
  assert.equal(await raw({ host: `localhost:${port}`, origin: `http://localhost:${port}`, 'x-admin-token': token, 'content-type': 'application/json' }, 'POST', '/api/save'), 400, 'localhost 출처도 받음(빈 저장이라 400)');
  ok('localhost 와 127.0.0.1 모두 허용, 다른 Host 거절');

  // ── 정적 파일 ──
  const get = async (p) => (await fetch(base + p)).status;
  assert.equal(await get('/index.html'), 200);
  for (const p of ['/.env', '/client_secret_x.json', '/graft/card.md', '/leak.txt', '/%2e%2e/outside.txt', '/data/.backup/x.json', '/admin/server.mjs', '/tools/admin/server.mjs', '/admin/README.md', '/js/../../outside.txt']) assert.equal(await get(p), 404, p);
  ok('점 파일·비밀·graft·링크 이탈·서버 소스 막음');
  for (const url of ['/admin/', '/index.html', '/api/state', '/.env']) {
    const r = await fetch(base + url, { headers: { 'x-admin-token': token } });
    assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN', url);
    assert.equal(r.headers.get('content-security-policy'), "frame-ancestors 'self'", url);
  }
  ok('다른 사이트의 iframe 에 못 들어감(클릭재킹 막기)');

  // ── 저장과 되돌리기 ──
  let state = (await call('GET', '/api/state')).body;
  assert(state.checker, 'js/data.js 를 읽어야 함');
  const original = await fs.readFile(path.join(root, 'data/machines.json'), 'utf8');
  const machines = structuredClone(state.machines.value);
  machines.machines[1].sign = '시험 간판';
  let r = await call('POST', '/api/save', { changes: { machines: { value: machines, version: state.machines.version } } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'data/machines.json'), 'utf8')).machines[1].sign, '시험 간판');
  ok('정상 저장');

  r = await call('POST', '/api/save', { changes: { machines: { value: machines, version: state.machines.version } } });
  assert.equal(r.status, 409); ok('옛 버전으로 저장하면 충돌(뒤 창이 앞 저장을 덮지 않음)');

  state = (await call('GET', '/api/state')).body;
  const before = await fs.readFile(path.join(root, 'data/machines.json'), 'utf8');
  for (const bad of [(m) => { m.machines[0].count = 0; }, (m) => { m.machines[0].colors.body = 'red'; }, (m) => { m.machines[0].backdrop = 'nowhere'; }, (m) => { m.version = 2; }]) {
    const v = structuredClone(state.machines.value); bad(v);
    r = await call('POST', '/api/save', { changes: { machines: { value: v, version: state.machines.version } } });
    assert.equal(r.status, 422, JSON.stringify(v).slice(0, 80));
    assert(r.body.errors.length);
  }
  assert.equal(await fs.readFile(path.join(root, 'data/machines.json'), 'utf8'), before);
  ok('잘못된 값 거절, 파일 그대로');

  const { backups } = (await call('GET', '/api/history')).body;
  assert.equal(backups.length, 1);
  r = await call('POST', '/api/restore', { name: backups[0].name });
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(root, 'data/machines.json'), 'utf8')), JSON.parse(original));
  assert.equal((await call('POST', '/api/restore', { name: '../machines.json' })).status, 400);
  ok('되돌리기');

  // ── 게임 설정(data/game.json) ──
  await fs.rm(path.join(root, 'data/game.json'), { force: true }); // 옛 프로젝트처럼 파일이 없어도
  state = (await call('GET', '/api/state')).body;
  assert.equal(state.game.value, null); assert.equal(state.game.version, 'none');
  r = await call('POST', '/api/save', { changes: { game: { value: { version: 1, default: 'blender', machine: 'mid', choose: false }, version: 'none' } } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'data/game.json'), 'utf8')).default, 'blender');
  const gv = r.body.game.version;
  for (const bad of [{ version: 1, default: 'gold' }, { version: 1, default: 'code', machine: 'nowhere' }, { version: 1, default: 'code', choose: 'yes' }]) assert.equal((await call('POST', '/api/save', { changes: { game: { value: bad, version: gv } } })).status, 422, JSON.stringify(bad));
  state = (await call('GET', '/api/state')).body;
  const off = structuredClone(state.machines.value); off.machines.find((m) => m.id === 'mid').enabled = false;
  r = await call('POST', '/api/save', { changes: { machines: { value: off, version: state.machines.version } } });
  assert.equal(r.status, 422); assert(r.body.errors.some((e) => e.id === 'mid' && e.field === 'enabled'));
  const codeShell = structuredClone(state.machines.value); codeShell.machines[0].model = 'code';
  r = await call('POST', '/api/save', { changes: { machines: { value: codeShell, version: state.machines.version } } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await call('POST', '/api/save', { changes: { game: { value: { version: 1, default: 'code', machine: 'mid', choose: true }, version: gv } } });
  assert.equal(r.status, 200);
  const gameBackup = (await call('GET', '/api/history')).body.backups.find((b) => b.target === 'game');
  assert.equal((await call('POST', '/api/restore', { name: gameBackup.name })).status, 200);
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'data/game.json'), 'utf8')).default, 'blender');
  // ── 영어 이름(en)은 저장·되돌리기에서 그대로 ──
  state = (await call('GET', '/api/state')).body;
  const withEn = structuredClone(state.monsters.value); withEn.monsters[0].en = { name: 'Testy', note: 'A test note.' };
  const mEn = structuredClone(state.machines.value); mEn.machines[0].en = { name: 'Tiny', sign: 'CLAW' };
  mEn.machines[0].kinds = 5;
  r = await call('POST', '/api/save', { changes: { monsters: { value: withEn, version: state.monsters.version }, machines: { value: mEn, version: state.machines.version } } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const enBackup = r.body.monsters.backup;
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(root, 'data/monsters.json'), 'utf8')).monsters[0].en, { name: 'Testy', note: 'A test note.' });
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(root, 'data/machines.json'), 'utf8')).machines[0].en, { name: 'Tiny', sign: 'CLAW' });
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'data/machines.json'), 'utf8')).machines[0].kinds, 5);
  const longEn = structuredClone(withEn); longEn.monsters[0].en = { name: 'x'.repeat(LIMITS.en.name + 1) };
  r = await call('POST', '/api/save', { changes: { monsters: { value: longEn, version: r.body.monsters.version } } });
  assert.equal(r.status, 422); assert(r.body.errors.some((e) => e.field === 'en.name'), JSON.stringify(r.body.errors));
  r = { body: { monsters: { version: (await call('GET', '/api/state')).body.monsters.version } } };
  delete withEn.monsters[0].en;
  r = await call('POST', '/api/save', { changes: { monsters: { value: withEn, version: r.body.monsters.version } } });
  assert.equal(r.status, 200);
  const latest = (await call('GET', '/api/history')).body.backups.find((b) => b.target === 'monsters');
  assert.equal((await call('POST', '/api/restore', { name: latest.name })).status, 200);
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'data/monsters.json'), 'utf8')).monsters[0].en.name, 'Testy', `되돌린 기록 ${latest.name} (${enBackup})`);
  state = (await call('GET', '/api/state')).body;
  const noKinds = structuredClone(state.machines.value); delete noKinds.machines[0].kinds;
  assert.equal((await call('POST', '/api/save', { changes: { machines: { value: noKinds, version: state.machines.version } } })).status, 200);
  const mBack = (await call('GET', '/api/history')).body.backups.find((b) => b.target === 'machines');
  assert.equal((await call('POST', '/api/restore', { name: mBack.name })).status, 200);
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'data/machines.json'), 'utf8')).machines[0].kinds, 5);
  state = (await call('GET', '/api/state')).body;
  const badKinds = structuredClone(state.machines.value); badKinds.machines[0].kinds = LIMITS.kinds.max + 1;
  r = await call('POST', '/api/save', { changes: { machines: { value: badKinds, version: state.machines.version } } });
  assert.equal(r.status, 422); assert(r.body.errors.some((e) => e.field === 'kinds'), JSON.stringify(r.body.errors));
  ok('영어 이름·설명·간판과 한 판 종류 수(kinds)가 저장과 되돌리기에서 남고, 너무 긴 영어는 거절');
  ok('게임 설정: 파일 없이 시작, 버전·시작 기계·기계 바꾸기 검사, 시작 기계 끄기 거절, 코드 기계 고정, 되돌리기');

  // ── 올리기 ──
  const up = (q, buf) => call('POST', '/api/upload?' + new URLSearchParams(q), buf, { 'x-admin-token': token, origin: base, 'content-type': 'application/octet-stream' });
  // models/ 가 밖을 가리키는 링크인 동안은 제자리로 옮기지 못한다
  r = await up({ kind: 'monster', id: 'linkfox', name: 'a.glb' }, glb());
  assert.equal(r.status, 200);
  assert.equal((await call('POST', '/api/save', { staged: [r.body.staged] })).status, 403);
  assert.equal(await fs.readdir(tmp).then((l) => l.includes('custom')), false);
  ok('링크로 프로젝트 밖에 쓰기 막음');
  await fs.rm(path.join(root, 'models'));

  assert.equal((await up({ kind: 'monster', id: '../x', name: 'a.glb' }, glb())).status, 400);
  assert.equal((await up({ kind: 'secret', id: 'abc', name: 'a.glb' }, glb())).status, 400);
  ok('id·종류로 만든 경로만 씀');
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  assert.equal((await up({ kind: 'monster', id: 'testfox', name: 'fox.glb' }, png)).status, 415);
  assert.equal((await up({ kind: 'backdrop', id: 'park', name: 'park.jpg' }, png)).status, 415);
  assert.equal((await up({ kind: 'backdrop', id: 'park', name: 'park.exe' }, png)).status, 415);
  ok('확장자 위장 거절');
  assert.equal((await up({ kind: 'monster', id: 'testfox', name: 'fox.glb' }, Buffer.concat([glb(), Buffer.alloc(20 * 1024 * 1024)]))).status, 413);
  assert.equal((await up({ kind: 'backdrop', id: 'park', name: 'park.png' }, Buffer.concat([png, Buffer.alloc(10 * 1024 * 1024)]))).status, 413);
  ok('크기 초과 거절');
  r = await up({ kind: 'monster', id: 'testfox', name: 'fox.glb' }, glb({ uri: 'fox.bin' }));
  assert.equal(r.status, 422); assert.match(r.body.error, /다른 파일/);
  assert.equal((await up({ kind: 'monster', id: 'testfox', name: 'fox.glb' }, glb({ draco: true }))).status, 422);
  ok('외부 참조·압축 GLB 거절');

  r = await up({ kind: 'monster', id: 'testfox', name: 'Fox Final.GLB' }, glb());
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.file, 'models/custom/testfox.glb');
  assert.equal(r.body.triangles, 1);
  const foxStaged = r.body.staged;
  await assert.rejects(fs.stat(path.join(root, 'models/custom/testfox.glb')), '저장 전에는 제자리에 없음');
  const peek = await fetch(`${base}/api/staged?name=${foxStaged}`, { headers: { 'x-admin-token': token } });
  assert.equal(peek.status, 200); assert.equal(Buffer.from(await peek.arrayBuffer()).toString('latin1', 0, 4), 'glTF');
  assert.equal((await fetch(`${base}/api/staged?name=../../js/data.js`, { headers: { 'x-admin-token': token } })).status, 400);
  r = await up({ kind: 'backdrop', id: 'park', name: 'p.png' }, png);
  assert.equal(r.body.file, 'assets/backdrop/park.png');
  const parkStaged = r.body.staged;
  ok('정상 GLB·그림 올리기 (경로는 서버가 정하고, 저장 전엔 임시 자리)');

  // 몬스터 추가 → 쓰는 동안 삭제 거절 → 빼고 저장 → 휴지통 → 되살리기
  state = (await call('GET', '/api/state')).body;
  const monsters = structuredClone(state.monsters.value);
  monsters.monsters.push({ id: 'testfox', name: '시험여우', element: '불', note: '', weight: 0.3, enabled: true, model: { file: 'models/custom/testfox.glb', scale: 1, rotate: [0, 90, 0], offset: [0, 0, 0] }, colliders: [{ type: 'ball', p: [0, 0, 0], r: 0.5 }] });
  const ghost = structuredClone(monsters); ghost.monsters.at(-1).model.file = 'models/custom/ghost.glb';
  assert.equal((await call('POST', '/api/save', { changes: { monsters: { value: ghost, version: state.monsters.version } }, staged: [foxStaged] })).status, 422);
  assert.equal((await call('POST', '/api/save', { changes: { monsters: { value: monsters, version: state.monsters.version } } })).status, 422, '임시 파일 없이 저장하면 파일 없음');
  r = await call('POST', '/api/save', { changes: { monsters: { value: monsters, version: state.monsters.version } }, staged: [foxStaged] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  await fs.stat(path.join(root, 'models/custom/testfox.glb'));
  ok('없는 파일 가리키면 거절, 저장할 때 임시 파일을 제자리로');
  // 모델 바꾸기: 저장 전에는 게임 파일 그대로, 저장하면 옛 파일은 휴지통
  const before2 = await fs.readFile(path.join(root, 'models/custom/testfox.glb'));
  const two = glb({ extra: true });
  r = await up({ kind: 'monster', id: 'testfox', name: 'fox2.glb' }, two);
  assert.deepEqual(await fs.readFile(path.join(root, 'models/custom/testfox.glb')), before2);
  assert.equal((await call('POST', '/api/save', { staged: [r.body.staged] })).status, 200);
  assert.deepEqual(await fs.readFile(path.join(root, 'models/custom/testfox.glb')), two);
  assert.equal((await call('GET', '/api/history')).body.trash[0].target, 'models/custom/testfox.glb');
  assert.equal((await call('POST', '/api/save', { staged: [r.body.staged] })).status, 410, '이미 옮긴 임시 파일');
  ok('모델 바꾸기는 저장해야 반영, 옛 파일은 휴지통');
  r = { body: { monsters: { version: (await call('GET', '/api/state')).body.monsters.version } } };
  assert.equal((await call('POST', '/api/delete', { kind: 'monster', id: 'testfox' })).status, 409);
  monsters.monsters.pop();
  r = await call('POST', '/api/save', { changes: { monsters: { value: monsters, version: r.body.monsters.version } } });
  assert.equal(r.status, 200);
  r = await call('POST', '/api/delete', { kind: 'monster', id: 'testfox' });
  assert.equal(r.status, 200);
  await assert.rejects(fs.stat(path.join(root, 'models/custom/testfox.glb')));
  const { trash } = (await call('GET', '/api/history')).body;
  assert.equal(trash[0].target, 'models/custom/testfox.glb');
  assert.equal((await call('POST', '/api/untrash', { name: trash[0].name })).status, 200);
  await fs.stat(path.join(root, 'models/custom/testfox.glb'));
  assert.equal((await call('POST', '/api/untrash', { name: '20260101-000000-000__..__..__etc__passwd' })).status, 400);
  ok('쓰는 파일 삭제 거절, 휴지통으로 옮기고 되살리기');

  // 여러 파일을 함께: 새 배경을 만들고 기계가 바로 쓴다
  state = (await call('GET', '/api/state')).body;
  const looks = structuredClone(state.backdrops.value), ms = structuredClone(state.machines.value);
  looks.backdrops.push({ id: 'park', name: '공원', type: 'image', file: 'assets/backdrop/park.png' });
  ms.machines[0].backdrop = 'park';
  r = await call('POST', '/api/save', { changes: { backdrops: { value: looks, version: state.backdrops.version }, machines: { value: ms, version: state.machines.version } }, staged: [parkStaged] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  looks.backdrops.pop();
  r = await call('POST', '/api/save', { changes: { backdrops: { value: looks, version: r.body.backdrops.version } } });
  assert.equal(r.status, 422); ok('여러 파일 함께 저장, 쓰는 배경 삭제 거절');

  // ── 집기 난이도·인형 수 한계(검사는 js/data.js) ──
  state = (await call('GET', '/api/state')).body;
  const hard = structuredClone(state.monsters.value), fox = { id: 'testfox', name: '시험여우', element: '불', note: '', weight: 1, enabled: true, model: { file: 'models/custom/testfox.glb', scale: 1, rotate: [0, 0, 0], offset: [0, 0, 0] }, colliders: [{ type: 'ball', p: [0, 0, 0], r: 0.5 }] };
  hard.monsters.push(fox);
  fox.grab = 3;
  r = await call('POST', '/api/save', { changes: { monsters: { value: hard, version: state.monsters.version } } });
  assert.equal(r.status, 422); assert(r.body.errors.some((e) => e.id === 'testfox' && e.field === 'grab'));
  fox.grab = 1.5;
  assert.equal((await call('POST', '/api/save', { changes: { monsters: { value: hard, version: state.monsters.version } } })).status, 200);
  const crowd = structuredClone(state.machines.value), small = crowd.machines[0];
  small.count = roomFor(small) + 1;
  r = await call('POST', '/api/save', { changes: { machines: { value: crowd, version: state.machines.version } } });
  assert.equal(r.status, 422); assert(r.body.errors.some((e) => e.field === 'count'));
  ok('집기 난이도 범위, 크기에 맞는 인형 수 한계');

  // ── 기계 모델 ──
  r = await up({ kind: 'machine', id: 'mid', name: 'm.glb' }, glb());
  assert.equal(r.status, 422); assert.match(r.body.error, /cabinet/);
  r = await up({ kind: 'machine', id: 'mid', name: 'm.glb' }, machineGlb(8.3, 5.6));
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.deepEqual(r.body.machine.floor, [8.3, 5.6]);
  const okMachine = r.body.staged;
  state = (await call('GET', '/api/state')).body;
  const withModel = structuredClone(state.machines.value);
  withModel.machines[1].model = 'models/machine/custom/mid.glb';
  withModel.machines[1].w = 7.5;
  r = await call('POST', '/api/save', { changes: { machines: { value: withModel, version: state.machines.version } }, staged: [okMachine] });
  assert.equal(r.status, 422); assert.match(JSON.stringify(r.body.errors), /3% 넘게/);
  withModel.machines[1].w = 8.3;
  r = await call('POST', '/api/save', { changes: { machines: { value: withModel, version: state.machines.version } }, staged: [okMachine] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  ok('기계 모델: 빠진 노드 거절, 안쪽 크기 3% 검사');

  // ── 기록은 최근 50개까지 ──
  for (let i = 0; i < 56; i++) await fs.writeFile(path.join(root, 'data/.backup', `machines-20200101-000000-${String(i).padStart(3, '0')}.json`), '{}');
  state = (await call('GET', '/api/state')).body;
  r = await call('POST', '/api/save', { changes: { machines: { value: state.machines.value, version: state.machines.version } } });
  assert.equal(r.status, 200);
  const kept = (await call('GET', '/api/history')).body;
  assert.equal(kept.backups.length, 50); assert.equal(kept.keep, 50);
  assert(!kept.backups.some((b) => b.name === 'machines-20200101-000000-000.json'), '가장 오래된 것부터 지움');
  ok('저장 기록 최근 50개만');

  // ── 집기 시험 ──
  state = (await call('GET', '/api/state')).body;
  r = await call('POST', '/api/trial', { mode: 'machine', id: 'mid', layouts: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await call('POST', '/api/trial', { mode: 'machine', id: 'mid', layouts: 1 })).status, 409);
  r = await call('DELETE', '/api/trial');
  assert.equal(r.body.state, 'cancelled');
  ok('시험은 한 번에 하나, 취소됨');
  assert.equal((await call('POST', '/api/trial', { mode: 'machine', id: 'mid; rm -rf /', layouts: 1 })).status, 400);
  for (const [mode, id] of [['machine', 'rules'], ['machine', 'species'], ['species', 'nobody'], ['species', 'mid']]) assert.equal((await call('POST', '/api/trial', { mode, id, layouts: 1 })).status, 400, `${mode} ${id}`);
  const bad = structuredClone(state.machines.value); bad.machines[1].grip = 9;
  assert.equal((await call('POST', '/api/trial', { mode: 'machine', id: 'mid', layouts: 1, data: { machines: bad } })).status, 422);
  ok('시험 인자·값 검사');
  const changed = structuredClone(state.machines.value); changed.machines[1].grip = 0.3;
  r = await call('POST', '/api/trial', { mode: 'machine', id: 'mid', layouts: 1, data: { machines: changed } });
  assert.equal(r.status, 200);
  const until = Date.now() + 150000;
  do { await new Promise((d) => setTimeout(d, 1000)); r = await call('GET', '/api/trial'); } while (r.body.state === 'running' && Date.now() < until);
  assert.equal(r.body.state, 'done', JSON.stringify(r.body));
  assert(r.body.result.tries > 0);
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'data/machines.json'), 'utf8')).machines[1].grip, state.machines.value.machines[1].grip);
  ok(`저장 전 값으로 시험 (${r.body.result.wins}/${r.body.result.tries}, ${r.body.elapsed.toFixed(0)}초), 파일은 그대로`);

  console.log(`관리 서버 검사 ${passed}개 통과`);
} finally {
  server.kill();
  await fs.rm(tmp, { recursive: true, force: true });
}

/** 필수 노드를 갖춘 기계 GLB. floor 는 w × d 판. */
function machineGlb(w, d) {
  const names = ['cabinet', 'floor', 'roof', 'rails', 'bridge', 'trolley', 'lever', 'button', 'claw_body', 'claw_finger_0', 'claw_finger_1', 'claw_finger_2'];
  return glb({ nodes: names.map((name) => (name === 'floor' ? { name, mesh: 0, scale: [w, 1, d], translation: [-w / 2, 0, -d / 2] } : { name })) });
}

/** 삼각형 하나짜리 GLB(0~1 판). uri 를 주면 바깥 파일을 가리키게 만든다. */
function glb({ uri, draco, extra, nodes } = {}) {
  const bin = Buffer.alloc(36);
  [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((v, i) => bin.writeFloatLE(v, i * 4));
  const json = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: 36, ...(uri && { uri }) }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 1] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: nodes ?? [{ mesh: 0 }], scenes: [{ nodes: (nodes ?? [0]).map((_, i) => i) }], scene: 0, ...(extra && { extras: { v: 2 } }),
    ...(draco && { extensionsUsed: ['KHR_draco_mesh_compression'], extensionsRequired: ['KHR_draco_mesh_compression'] }),
  };
  let j = Buffer.from(JSON.stringify(json));
  j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8);
  const total = 12 + 8 + j.length + 8 + bin.length;
  head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
  jh.writeUInt32LE(j.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, jh, j, bh, bin]);
}
