// 화면 없이 물리를 돌려 성공률과 불변 조건을 확인한다.
// node test/sim.mjs                      켜진 기계를 모두 돌린 뒤 불변 조건을 본다
// node test/sim.mjs <기계 id> [배치 수]    그 기계만 (배치 하나에 여섯 번 뽑는다)
// node test/sim.mjs species [몬스터 id] [배치 수]   기계를 한 종으로만 채워 종마다 난이도를 본다 (--machine <기계 id>, 기본은 mid)
// node test/sim.mjs rules                불변 조건만
// --data <폴더>  그 폴더의 json으로 시험   --json  결과를 한 줄 JSON으로(성공률이 범위를 벗어나도 실패로 끝내지 않는다)
// --shake  매 판 조준 전에 두 번 흔든다
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { MACHINES, MONSTERS, ELEMENTS, LIMITS, applyData, isRare, loadData, loadGame, parseBackdrops, parseGame, parseMachines, parseMonsters } from '../js/data.js';
import { NO_MODEL, SPECIES } from '../js/dolls.js';
import { TEXT, pickLang } from '../js/lang.js';
import { parseSave } from '../js/save.js';
import { DT, SHAKE, Sim, initPhysics } from '../js/sim.js';

const args = process.argv.slice(2), take = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1]; };
const json = args.includes('--json'); if (json) args.splice(args.indexOf('--json'), 1);
const shaking = args.includes('--shake'); if (shaking) args.splice(args.indexOf('--shake'), 1);
const folder = resolve(take('--data') ?? join(dirname(import.meta.filename), '../data')), home = take('--machine'), version = take('--version'), only = args[0], PER_LAYOUT = 6;
const pass = ['--data', folder, ...(json ? ['--json'] : []), ...(shaking ? ['--shake'] : []), ...(home ? ['--machine', home] : []), ...(version ? ['--version', version] : [])];
const readJson = (name) => JSON.parse(readFileSync(join(folder, `${name}.json`), 'utf8'));
await loadData({ read: readJson, version });
await initPhysics(readFileSync(join(import.meta.dirname, '../lib/rapier/rapier.wasm')));
const say = (text) => { if (!json) console.log(text); };
const results = [];
const together = async (jobs) => { // 동시에 셋까지. 자식의 --json 결과는 모아서 한 줄로 낸다
  const codes = [], next = jobs[Symbol.iterator]();
  await Promise.all([1, 2, 3].map(async () => { for (const job of next) codes.push(await new Promise((done) => {
    const child = spawn(process.execPath, [import.meta.filename, ...job, ...pass], { stdio: ['ignore', json ? 'pipe' : 'inherit', 'inherit'] });
    let out = ''; child.stdout?.on('data', (d) => { out += d; });
    child.on('close', (code) => { if (json && code === 0) results.push(...JSON.parse(out).results); done(code); });
  })); }));
  assert(codes.every((c) => c === 0), '시험 실패');
};
if (!only) await together(MACHINES.map((m) => [m.id]));
if (only === 'species' && !args[1]) await together(MONSTERS.map((k) => ['species', k.id, '4']));

function check(sim) {
  const { w, d, h, s } = sim.m;
  for (const { body, species } of sim.dolls) {
    const p = body.translation();
    assert(Number.isFinite(p.x + p.y + p.z), `${species.id}: NaN 위치`);
    assert(Math.abs(p.x) < w / 2 + 0.2 && Math.abs(p.z) < d / 2 + 0.2 && p.y > -sim.chute.deep && (sim.state === 'filling' || p.y < h + 0.6), `${species.id}: 기계 밖 ${JSON.stringify(p)}`);
  }
  const p = sim.hub.translation();
  assert(Number.isFinite(p.x + p.y + p.z), '집게 NaN');
}

/** ready가 될 때까지 돌리며 이벤트를 모은다. */
function untilReady(sim, limit = 30) {
  const log = [];
  for (let t = 0; t < limit; t += DT) {
    sim.step();
    log.push(...sim.events.splice(0));
    if (Math.round(t / DT) % 12 === 0) check(sim);
    if (sim.state === 'ready') return log;
  }
  assert.fail(`${limit}초 안에 ready로 돌아오지 않음: ${sim.state}`);
}

/** 한 번 흔들고 끝날 때까지 돌린다. */
function shakeOut(sim) {
  assert(sim.shake(), 'ready에서 흔들기');
  for (let i = 0; i <= SHAKE.time * Math.sqrt(sim.m.s) / DT + 1; i++) { sim.step(); if (i % 12 === 0) check(sim); }
  assert.deepEqual(sim.sway, { x: 0, z: 0 }, '흔들기가 끝나면 제자리');
}

/** 위에 드러나 있고 집게가 닿는 인형 가운데 가장 높은 것. */
function target(sim, tried) {
  const r = sim.reach, c = sim.chute, s = sim.m.s;
  return sim.dolls.filter(({ id, body }) => {
    const p = body.translation();
    if (tried.has(id) || p.x < r.minX || p.x > r.maxX || p.z < r.minZ || p.z > r.maxZ) return false;
    if (p.x < c.x + c.size / 2 + 0.5 * s && p.z > c.z - c.size / 2 - 0.5 * s) return false;
    return !sim.dolls.some((o) => { const q = o.body.translation(); return o.id !== id && q.y > p.y + 0.35 * s && Math.hypot(q.x - p.x, q.z - p.z) < 0.8 * s; });
  }).sort((a, b) => b.body.translation().y - a.body.translation().y)[0];
}

/** 사람처럼 조이스틱 입력만으로 맞춘 뒤 내린다. */
function aimAt(sim, doll) {
  for (let t = 0; t < 12; t += DT) {
    const p = doll.body.worldCom(), dx = p.x - sim.car.x, dz = p.z - sim.car.z, n = Math.hypot(dx, dz);
    if (n < 0.04) break;
    const k = Math.min(1, n * 2) / n;
    sim.input = { x: dx * k, z: dz * k };
    sim.step();
  }
  sim.input = { x: 0, z: 0 };
  for (let i = 0; i < 40; i++) sim.step();
  assert(sim.drop(), 'ready에서 내리기');
  assert(!sim.drop(), '내려가는 중 다시 눌러도 무시');
}

function trial(m, layouts, label = `${m.id.padEnd(5)} ${m.name}`) {
  let tries = 0, wins = 0, held = 0, slips = 0, slowest = 0;
  const by = {}, started = performance.now();
  let steps = 0;
  for (let seed = 1; seed <= layouts; seed++) {
    const sim = new Sim(m, seed);
    untilReady(sim, 6);
    assert.equal(sim.dolls.length, m.count, '채운 인형 수');
    const tried = new Set();
    for (let i = 0; i < PER_LAYOUT; i++) {
      const before = sim.dolls.length;
      if (shaking) { shakeOut(sim); shakeOut(sim); }
      const doll = target(sim, tried);
      if (!doll) break;
      tried.add(doll.id);
      aimAt(sim, doll);
      const t0 = process.cpuUsage().user, log = untilReady(sim), won = log.filter((e) => e.type === 'win');
      steps++; slowest = Math.max(slowest, (process.cpuUsage().user - t0) / 1000);
      assert.equal(new Set(won.map((e) => e.id)).size, won.length, '같은 인형 중복 집계');
      if (!log.some((e) => e.type === 'refill')) assert.equal(before - sim.dolls.length, won.length, '사라진 인형 수 = 집계 수');
      assert.equal(log.filter((e) => e.type === 'result').length, 1, '한 판에 결과 하나');
      tries++;
      const k = (by[doll.species.id] ??= [0, 0]);
      k[1]++;
      if (won.some((e) => e.id === doll.id)) { wins++; k[0]++; }
      if (log.some((e) => e.type === 'held')) held++;
      if (log.some((e) => e.type === 'slip')) slips++;
    }
    sim.dispose();
  }
  const rate = wins / tries;
  results.push({ machine: m.id, ...(m.species.length === 1 ? { monster: m.species[0].id } : {}), wins, tries, rate, held, slips, slowestMs: Math.round(slowest), by });
  say(`${label}: ${wins}/${tries} = ${(rate * 100).toFixed(0)}%  (들림 ${held}, 도중 놓침 ${slips})  한 판 최장 CPU ${slowest.toFixed(0)}ms, 전체 ${((performance.now() - started) / 1000).toFixed(1)}s`);
  if (Object.keys(by).length > 1) say('      ' + Object.entries(by).map(([id, [w, n]]) => `${id} ${w}/${n}`).join('  '));
  return rate;
}

const machine = MACHINES.find((m) => m.id === only);
/** 목표 35~65%에, 이만큼 뽑았을 때 우연히 벗어날 수 있는 폭(표준오차 두 배)을 더한 범위. 48회면 21~79%, 96회면 25~75%. */
const near = (rate, tries) => Math.abs(rate - 0.5) < 0.15 + 2 * Math.sqrt(0.25 / tries);
if (machine) { const rate = trial(machine, Number(args[1] ?? 8)), { tries } = results.at(-1); if (rate < 0.3) console.warn(`경고: ${machine.id} 성공률 ${(rate * 100).toFixed(0)}%. 30% 아래면 집게가 약해졌을 수 있다. node test/sim.mjs ${machine.id} 16 으로 다시 재 본다`); assert(json || near(rate, tries), `${machine.id}: ${tries}회 성공률 ${(rate * 100).toFixed(0)}%가 목표 35~65%에서 너무 멀다`); }
else assert([undefined, 'species', 'rules'].includes(only), `없거나 꺼진 기계: ${only}`);
if (only === 'species' && args[1]) {
  const monster = MONSTERS.find((k) => k.id === args[1]), base = MACHINES.find((m) => m.id === (home ?? 'mid')) ?? MACHINES[0];
  assert(monster, `없거나 꺼진 몬스터: ${args[1]}`);
  const rate = trial({ ...base, species: [monster] }, Number(args[2] ?? 8), `${monster.name}${isRare(monster) ? '(희귀)' : ''}`);
  assert(json || rate > 0.15, `${monster.name}: 사실상 못 뽑는다`);
}

if (!only || only === 'rules') {
  const usual = MACHINES.find((m) => m.id === 'mid') ?? MACHINES[0], limit = usual.turnSeconds;
  // 집게 힘이 성공률을 정한다: 0이면 거의 못 뽑는다(발가락 무게나 관절이 대신 쥐고 있지 않은지)
  const limp = trial({ ...usual, grip: 0 }, 4, '      힘 0 (거의 실패해야 한다)'); results.pop();
  assert(limp <= 0.15, `힘 0인데 ${(limp * 100).toFixed(0)}%가 뽑혔다. 힘이 아닌 것이 인형을 들고 있다`);

  // 제한 시간이 지나면 스스로 내려간다
  const sim = new Sim(usual, 99);
  untilReady(sim, 6);
  for (let i = 0; i < 5 / DT; i++) sim.step();
  assert.equal(sim.state, 'ready', '움직이기 전에는 시간이 흐르지 않는다');
  sim.input = { x: 1, z: 0 };
  sim.step();
  sim.input = { x: 0, z: 0 };
  for (let i = 0; i < (limit + 0.1) / DT; i++) sim.step();
  assert.equal(sim.state, 'lower', '시간이 다 되면 자동 하강');
  untilReady(sim);

  // 흔들기: ready에서만, 한 판 shakes번, 흔드는 중에는 안 된다. 같은 씨앗·같은 걸음이면 같은 결과, 인형은 상자 안에 남는다
  const swayAt = (k) => { for (let i = 0; i < 10; i++) k.step(); const { x, z } = k.sway, n = Math.hypot(x, z); return { x: x / n, z: z / n }; };
  const shaken = (seed, wait) => {
    const k = new Sim(usual, seed);
    assert(!k.shake(), '채우는 중에는 못 흔든다');
    untilReady(k, 6);
    for (let i = 0; i < wait; i++) k.step();
    assert.equal(k.shakesLeft, usual.shakes);
    const dirs = [], powers = [];
    for (let j = 0; j < usual.shakes; j++) {
      assert(k.shake(), 'ready에서 흔들기'); assert(!k.shake(), '흔드는 중에는 다시 못 흔든다');
      powers.push(k.events.filter((e) => e.type === 'shake').at(-1).power);
      dirs.push(swayAt(k));
      for (let i = 0; i < 1.2 / DT; i++) { k.step(); if (i % 12 === 0) check(k); }
      assert.deepEqual(k.sway, { x: 0, z: 0 }, '흔들기가 끝나면 제자리');
    }
    assert(k.timing, '흔들면 시간이 흐른다');
    assert(!k.shake() && k.shakesLeft === 0, '한 판에 shakes번까지');
    for (let i = 0; i < 1 / DT; i++) k.step();
    check(k); assert(!k.held(), `흔든 뒤 집게에 인형이 걸렸다(seed ${seed})`);
    assert(powers.every((p) => p >= 0 && p <= 1) && powers[0] !== powers[1], '힘은 0~1, 첫째와 둘째가 다르다');
    assert(Math.abs(dirs[0].x * dirs[1].z - dirs[0].z * dirs[1].x) > 1e-3 || dirs[0].x * dirs[1].x < 0, '첫째와 둘째의 방향이 다르다');
    k.drop(); untilReady(k); assert.equal(k.shakesLeft, usual.shakes, '다음 판에는 다시 채운다');
    const at = k.dolls.map(({ body }) => body.translation());
    k.dispose();
    return [at, powers];
  };
  assert.deepEqual(shaken(5, 30), shaken(5, 30), '같은 씨앗·같은 걸음이면 같은 결과');
  for (let seed = 1; seed <= 3; seed++) shaken(seed, 0);
  { const off = new Sim({ ...usual, shakes: 0 }); untilReady(off, 6); assert(!off.shake(), 'shakes 0이면 끔'); off.dispose(); }
  // 여러 씨앗에서 방향은 사방으로, 힘은 고르게
  const quarter = [0, 0, 0, 0]; let power = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const k = new Sim({ ...usual, count: 0, species: [] }, seed); untilReady(k, 6); k.shake();
    power += k.events.at(-1).power; const { x, z } = swayAt(k); quarter[(x > 0 ? 1 : 0) + (z > 0 ? 2 : 0)]++; k.dispose();
  }
  assert(quarter.every((n) => n > 30) && Math.abs(power / 200 - 0.5) < 0.1, `방향이 한쪽으로 몰린다 ${quarter}, 힘 평균 ${power / 200}`);

  // 채우다가 집게에 걸린 인형 없이 시작한다
  for (let seed = 1000; seed < 1020; seed++) { const k = new Sim(usual, seed); untilReady(k, 6); assert(!k.held(), `시작부터 집게에 인형이 있다(seed ${seed})`); k.dispose(); }

  // 한 판에 kinds종까지만 나오고, 여러 판이면 모든 종이 비중대로 나온다
  const seen = {}, total = usual.species.reduce((n, k) => n + k.weight, 0), rounds = 400;
  for (let seed = 1; seed <= rounds; seed++) {
    const k = new Sim(usual, seed), here = k.dolls.map((o) => o.species.id); k.dispose();
    assert(k.dolls.every((o) => usual.species.includes(o.species)), '원본 종을 그대로 쓴다(희귀 표시가 비중을 본다)');
    assert(new Set(here).size <= usual.kinds, `seed ${seed}: ${new Set(here).size}종`);
    for (const id of here) seen[id] = (seen[id] ?? 0) + 1;
  }
  for (const { id, weight } of usual.species) assert(Math.abs((seen[id] ?? 0) / (rounds * usual.count) / (weight / total) - 1) < 0.5, `${id}: 비중보다 너무 자주 또는 드물게 나온다(${seen[id] ?? 0})`);

  // 구멍에 넣은 인형은 정확히 한 번 집계되고, 다 뽑으면 다시 채운다
  const start = sim.dolls.length;
  sim.drop();
  let won = 0, refilled = false;
  for (let i = 0; i < 90 / DT && !refilled; i++) {
    if (i % 60 === 0 && sim.dolls.length && sim.state !== 'filling') sim.dolls[0].body.setTranslation({ x: sim.chute.x, y: -0.5, z: sim.chute.z }, true);
    if (sim.state === 'ready') sim.drop();
    sim.step();
    for (const e of sim.events.splice(0)) { if (e.type === 'win') { won++; sim.collect(); } // 게임도 성공 화면을 열 때 나오는 곳을 비운다
       if (e.type === 'refill') refilled = true; }
  }
  assert(refilled, '다 뽑으면 다시 채움');
  assert.equal(won, start, '비울 때까지 집계 수 = 인형 수');
  untilReady(sim, 6);
  assert.equal(sim.dolls.length, usual.count);

  // 밖으로 나간 인형과 칸막이에 걸친 인형을 되돌린다
  sim.dolls[0].body.setTranslation({ x: 50, y: 3, z: 0 }, true);
  sim.step(); check(sim);
  // 긴 공백 뒤에도 폭주하지 않는다
  const t = sim.t; sim.advance(3600); assert(sim.t - t <= 0.11);
  sim.dispose();

  // 저장값 복구
  const clean = { score: 0, found: {}, music: true, sfx: true, seenHelp: false };
  for (const bad of [null, '', '{', '[]', '"x"', '{"score":-3,"found":7}', '{"score":1e999,"found":{"NO PE":3,"morak":"a"}}']) assert.deepEqual(parseSave(bad), clean, bad);
  const good = { score: 120, found: { morak: 2, 'gone-friend': 3 }, // 지금 없는 몬스터의 기록도 남긴다
    music: false, sfx: true, seenHelp: true };
  assert.deepEqual(parseSave(JSON.stringify(good)), good);

  // 데이터 검사: 지금 파일은 깨끗하고, 잘못된 항목은 그것만 빠진다
  const raw = readJson('monsters'), ids = raw.monsters.map((k) => k.id), rawMachines = readJson('machines');
  for (const { errors } of [parseMonsters(raw), parseMachines(rawMachines, ids), parseBackdrops(readJson('backdrops'))]) assert.deepEqual(errors, []);
  for (const bad of [null, [], {}, { version: 2, monsters: [] }, { version: 1, monsters: 'x' }]) { const r = parseMonsters(bad); assert.equal(r.value, null); assert.equal(r.errors.length, 1); }
  const custom = { id: 'fox-1', name: '여우', element: '불', note: '', weight: 1, enabled: true, model: { file: 'models/custom/fox-1.glb', fur: true }, colliders: [{ type: 'ball', p: [0, 0, 0], r: 0.4 }] };
  const one = (patch) => parseMonsters({ version: 1, monsters: [{ ...custom, ...patch }] });
  assert.deepEqual(one({}).errors, []);
  assert.equal(one({}).value.monsters[0].grab, 1);
  assert.deepEqual(one({}).value.monsters[0].model, { file: 'models/custom/fox-1.glb', scale: 1, rotate: [0, 0, 0], offset: [0, 0, 0], fur: true });
  for (const patch of [{ id: 'Fox' }, { id: 'morak' }, { name: ' ' }, { element: '독' }, { weight: NaN }, { weight: '1' }, { model: undefined }, { model: { file: '../secret.glb' } }, { model: { file: 'https://example.com/a.glb' } }, { model: { file: 'blob:x' } }, { colliders: [] }, { colliders: [{ type: 'capsule', a: [0, 0, 0], b: [0, 0, 0], r: 0.2 }] }, { colliders: [{ type: 'ball', p: [0, 0], r: 0.2 }] }, { colliders: Array(17).fill(custom.colliders[0]) }, { versions: [] }, { grab: 0 }, { grab: 3 }, { grab: '1' }]) {
    const { value, errors } = one(patch); assert.equal(value.monsters.length, 0, JSON.stringify(patch)); assert(errors.length > 0 && errors.every((e) => /[가-힣]/.test(e.message)));
  }
  // 영어 칸은 선택이다: 없거나 비면 한국어, 틀리면 en.칸 이름으로 알린다
  for (const en of [undefined, null, {}, { name: ' ' }]) assert.equal(one({ en }).value.monsters[0].en, undefined);
  assert.deepEqual(one({ en: { name: ' Foxy ', note: '' } }).value.monsters[0].en, { name: 'Foxy' });
  for (const [en, field] of [[{ name: 'x'.repeat(LIMITS.en.name + 1) }, 'en.name'], [{ note: 3 }, 'en.note'], ['Foxy', 'en']]) assert.deepEqual(one({ en }).errors.map((e) => e.field), [field]);
  assert(raw.monsters.filter((k) => !k.model).every((k) => k.en?.name && (k.en.note || !k.note)), '몬스터에 영어 이름·설명이 없다');
  assert.equal(parseMonsters({ version: 1, monsters: [custom, custom, { ...custom, id: 'fox-2' }] }).value.monsters.length, 2, '겹친 아이디는 하나만');
  const box = (patch, known = ids) => parseMachines({ ...rawMachines, machines: [{ ...rawMachines.machines[0], ...patch }] }, known);
  for (const patch of [{ w: 1 }, { count: 0 }, { count: 1.5 }, { kinds: 0 }, { kinds: 2.5 }, { kinds: 21 }, { s: 2 }, { count: 80, w: 5, d: 4, h: 4.5 }, { count: 75 }, { colors: { body: 'red', roof: '#ffffff', panel: '#ffffff' } }, { monsters: [] }, { monsters: ['nobody'] }, { model: 'models/custom/x.glb' }, { backdrop: null }]) assert.equal(box(patch).value.machines.length, 0, JSON.stringify(patch));
  assert.equal(box({ kinds: undefined }).value.machines[0].kinds, 9);
  const shakesOf = (shakes) => parseMachines({ ...rawMachines, shakes }, ids);
  assert.deepEqual([shakesOf(undefined), shakesOf(0)].map((r) => [r.value.shakes, r.errors.length]), [[2, 0], [0, 0]]);
  for (const bad of [6, -1, 1.5, '2', null]) { const r = shakesOf(bad); assert.equal(r.value.shakes, 2); assert.deepEqual(r.errors.map((e) => e.field), ['shakes'], String(bad)); }
  const partly = box({ monsters: [ids[0], 'nobody'] }); assert.deepEqual(partly.value.machines[0].monsters, [ids[0]]); assert.equal(partly.errors.length, 1);
  assert.equal(parseBackdrops({ version: 1, backdrops: [{ id: 'park', name: '공원', type: 'image', file: 'assets/backdrop/park.webp' }, { id: 'bad', name: '나쁨', type: 'image', file: 'assets/backdrop/x.svg' }] }).value.backdrops.length, 1);
  const names = (lang, en) => { applyData({ monsters: { version: 1, monsters: [{ ...raw.monsters[0], en }] }, machines: rawMachines, backdrops: readJson('backdrops') }, { lang }); return [MONSTERS[0].name, MONSTERS[0].note]; };
  const { name, note } = raw.monsters[0];
  assert.deepEqual(names('ko', { name: 'A', note: 'B' }), [name, note]); assert.deepEqual(names('en', { name: 'A', note: 'B' }), ['A', 'B']); assert.deepEqual(names('en', { name: 'A' }), ['A', note]); assert.deepEqual(names('en'), [name, note]);
  // 게임 설정: 틀린 칸만, 파일이 깨지면 전부 처음 값
  const first = { version: 1, default: 'code', machine: 'mid', choose: false, result: { url: '' } }, set = { version: 1, default: 'blender', machine: 'big', choose: true, result: { url: '' } };
  assert.deepEqual(parseGame(readJson('game')).errors, []);
  assert.deepEqual(parseGame(set), { value: set, errors: [] });
  for (const [key, bad] of [['default', 'Blender'], ['machine', ''], ['machine', 3], ['choose', 'yes']]) { const { value, errors } = parseGame({ ...set, [key]: bad }); assert.deepEqual(value, { ...set, [key]: first[key] }); assert.deepEqual(errors.map((e) => e.field), [key]); }
  const warn = console.warn; console.warn = () => {};
  for (const read of [async () => null, async () => [], async () => ({ version: 2, choose: true }), async () => { throw new Error('404'); }]) assert.deepEqual(await loadGame(read), first);
  console.warn = warn;
  assert.equal(parseMachines({ ...rawMachines, machines: [{ ...rawMachines.machines[0], model: 'code' }] }, ids).value.machines[0].model, 'code');
  // 문구: 두 언어의 키와 꼴이 같고, 영어에 한글이 없고, html이 쓰는 키가 모두 있다
  const shape = (o) => Object.entries(o).map(([k, v]) => (typeof v === 'object' ? [k, shape(v)] : [k, typeof v])).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  assert.deepEqual(shape(TEXT.en), shape(TEXT.ko));
  const plain = (o) => Object.values(o).flatMap((v) => (typeof v === 'object' ? plain(v) : typeof v === 'function' ? v('A', 1, 2, 3, 4, 5) : v));
  assert.deepEqual(plain(TEXT.en).filter((v) => !v.trim() || /[가-힣]/.test(v)), []);
  assert.deepEqual(Object.keys(TEXT.ko.elements), ELEMENTS);
  const root = join(import.meta.dirname, '..'), page = readFileSync(join(root, 'index.html'), 'utf8');
  for (const [, key] of page.matchAll(/data-(?:t|label)="(\w+)"/g)) assert.equal(typeof TEXT.en[key], 'string', `index.html: 없는 문구 ${key}`);
  for (const [asked, saved, first, want] of [['en', 'ko', 'ko-KR', 'en'], ['fr', 'ko', 'en-US', 'ko'], [null, null, 'ko', 'ko'], [null, null, 'ko-KR', 'ko'], [null, 'x', 'kok-IN', 'en'], [null, null, 'ja', 'en'], [null, null, undefined, 'en'], ['constructor', null, 'ko', 'ko']]) assert.equal(pickLang(asked, saved, first), want, `${asked}/${saved}/${first}`);
  // 미리 받기: index.html의 목록 = main.js에서 import를 따라가 닿는 모든 파일. 빠지면 차례로 받느라 느려지고, 남으면 헛받는다
  const reach = new Set(), later = /^lib\/three\/(loaders|utils)\/|^js\/custom\.js$/; // GLB는 놀 수 있게 된 뒤에 받는다. custom.js는 관리 화면에서 저장한 브라우저만 받는다
  const walk = (file) => {
    if (reach.has(file) || later.test(file)) return;
    reach.add(file);
    for (const [, from, dynamic] of readFileSync(join(root, file), 'utf8').matchAll(/^(?:import|export)\b[^'"]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\('([^']+)'\)/gm)) walk(from === 'three' ? 'lib/three/three.module.js' : join(dirname(file), from ?? dynamic));
  };
  walk('js/main.js');
  const listed = [...page.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(listed.toSorted(), [...reach].toSorted(), 'index.html의 modulepreload 목록이 실제 import와 다르다');
  for (const [, file] of page.matchAll(/<link rel="preload" href="([^"]+)"/g)) assert(existsSync(join(root, file)), `미리 받을 파일이 없다: ${file}`);
  // Blender 인형: NO_MODEL에 적힌 종만 파일이 없다
  for (const { id } of SPECIES) for (const file of [`${id}.glb`, `${id}_near.glb`]) assert.equal(existsSync(join(root, 'models/dolls', file)), !NO_MODEL.has(id), NO_MODEL.has(id) ? `${file}이 생겼다. js/dolls.js의 NO_MODEL에서 ${id}를 뺀다` : `${file}이 없다. 아직 없는 인형이면 js/dolls.js의 NO_MODEL에 적는다`);
  // 추가한 모델의 충돌체로도 집힌다
  const fox = new Sim({ ...usual, species: [{ ...custom, colliders: [{ type: 'ball', p: [0, 0.2, 0], r: 0.42 }, { type: 'capsule', a: [0, -0.4, 0], b: [0, -0.1, 0], r: 0.3 }] }] }, 7);
  untilReady(fox, 6); fox.drop(); untilReady(fox); fox.dispose();
  say('불변 조건 통과: 타이머 자동 하강, 흔들기, 1회 집계, 한 판의 종류 수와 비중, 재충전, 이탈 복구, 저장값 복구, 데이터 검사, 두 언어 문구');
}
if (json) console.log(JSON.stringify({ results }));
