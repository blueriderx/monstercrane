// 물리 시뮬레이션. 화면·DOM을 모른다(test/sim.mjs가 node에서 그대로 돌린다).
import RAPIER from '../lib/rapier/rapier.mjs';
import { colliders } from './dolls.js';

/** wasm: 파일 내용. 브라우저에서는 비워 두면 받아 온다. */
export const initPhysics = (wasm = fetch(new URL('../lib/rapier/rapier.wasm', import.meta.url))) => RAPIER.init(wasm);
export const DT = 1 / 120;
const G = 24;

// 충돌 그룹: 상위 16비트 소속, 하위 16비트 상대
const WALL = 1, DOLL = 2, CLAW = 4;
const group = (mine, others) => (mine << 16) | others;

// 집게 치수(배율 1). 발가락 마디는 허브 중심축에서의 거리 r, 높이 y로 적은 '다문' 자세.
export const CLAW_SHAPE = {
  points: [[0.24, -0.2], [0.72, -0.62], [0.74, -1.12], [0.3, -1.56]], // 첫 점이 경첩
  radius: 0.055,
  tip: 0.085,
  angles: [Math.PI / 2, -Math.PI / 6, (-Math.PI * 5) / 6], // 하나는 뒤, 둘은 앞 양옆
  open: 0.42,
  cableTop: 0.32, // 허브 중심에서 케이블이 묶인 높이
};
const FRICTION = 0.55; // 발가락. 낮출수록 들었다가 잘 놓친다
const { cableTop } = CLAW_SHAPE;

// 흔들기: 기계가 밀린 거리 = pull·G·T²·P(t/T). P는 다항식이라 같은 씨앗이면 어느 브라우저에서나 끝자리까지 같다(+ - * /, sqrt만 쓴다).
// P = u²(1-u)⁴(0.3-u)(0.6-u): 시작과 끝에서 위치·속도가 0이고 갈수록 작아지며 1.5번 왕복한다. 가속도 P''의 최댓값을 1로 맞춘다.
export const SHAKE = { time: 0.8, weak: 1.2, strong: 2 }; // time: 걸리는 초(x √s), weak~strong: 가장 센 가속도(G 배수)의 범위
const polyMul = (a, b) => { const out = Array(a.length + b.length - 1).fill(0); a.forEach((x, i) => b.forEach((y, j) => { out[i + j] += x * y; })); return out; };
const poly = (c, u) => c.reduceRight((n, k) => n * u + k, 0);
const SWING = [[0, 0, 1], [1, -1], [1, -1], [1, -1], [1, -1], [0.3, -1], [0.6, -1]].reduce(polyMul);
const SWING2 = SWING.slice(2).map((c, i) => c * (i + 2) * (i + 1));
const SWING_PEAK = Array.from({ length: 401 }, (_, i) => Math.abs(poly(SWING2, i / 400))).reduce((a, b) => (a > b ? a : b));

function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 구멍 자리(앞쪽 왼편). 렌더링도 같은 값을 쓴다. */
export function chuteOf(m) {
  const size = 2.05 * m.s;
  // deep: 인형 나오는 곳 바닥, won: 이 아래로 내려오면 뽑은 것
  return { size, wall: 0.95 * m.s, deep: 3.5 * m.s, won: 1.9 * m.s, x: -m.w / 2 + size / 2, z: m.d / 2 - size / 2 };
}

export class Sim {
  #respawn = [];
  #shakeAt; // 흔들기 시작 뒤 지난 초. 쉬는 때 undefined
  #shakeDir;
  #shakePull;
  #shakeRand; // 흔들기 전용. 판의 난수열과 따로 두어야 흔들지 않은 판이 그대로다

  /** machine: data.js의 MACHINES 하나(크기·species·turnSeconds). */
  constructor(machine, seed = 1) {
    this.m = machine;
    this.rand = rng(seed);
    this.#shakeRand = rng(seed ^ 0x5bd1e995);
    this.chute = chuteOf(machine);
    this.input = { x: 0, z: 0 };
    this.events = []; // {type, ...} — 읽는 쪽이 비운다
    this.dolls = [];
    this.tray = []; // 나오는 곳에 도착한 인형. collect()로 치운다
    this.acc = 0;
    this.nextId = 1;
    const s = machine.s;
    this.reach = { minX: -machine.w / 2 + 0.98 * s, maxX: machine.w / 2 - 0.98 * s, minZ: -machine.d / 2 + 1.12 * s, maxZ: machine.d / 2 - 0.75 * s };
    this.topLen = 0.35 * s;
    this.car = { x: 0, z: 0, vx: 0, vz: 0 };
    this.len = this.topLen;
    this.sway = { x: 0, z: 0 }; // 흔들기로 기계가 밀린 거리. 화면이 기계를 이만큼 옮겨 그린다
    this.shakesLeft = this.m.shakes;

    this.world = new RAPIER.World({ x: 0, y: -G, z: 0 });
    this.world.timestep = DT;
    this.world.numSolverIterations = 6;
    this.#buildCabinet();
    this.#buildClaw();
    this.#fill();
  }

  #buildCabinet() {
    const { w, d, h, s } = this.m, { size, wall, x, z } = this.chute, t = 0.5;
    const fixed = (hx, hy, hz, px, py, pz, friction) => this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(px, py, pz).setFriction(friction).setCollisionGroups(group(WALL, DOLL | CLAW)));
    const pit = this.chute.deep;
    // 바깥 유리벽: 구멍 아래까지 이어진다
    for (const sx of [-1, 1]) fixed(t, (h + pit) / 2, d / 2 + 2 * t, sx * (w / 2 + t), (h - pit) / 2, 0, 0.15);
    for (const sz of [-1, 1]) fixed(w / 2 + 2 * t, (h + pit) / 2, t, 0, (h - pit) / 2, sz * (d / 2 + t), 0.15);
    // 바닥 두 판이 구멍만 비우고 덮는다
    const right = w - size, back = d - size;
    fixed(right / 2, pit / 2, d / 2, w / 2 - right / 2, -pit / 2, 0, 0.8);
    fixed(size / 2, pit / 2, back / 2, x, -pit / 2, -d / 2 + back / 2, 0.8);
    fixed(size / 2, t, size / 2, x, -pit - t, z, 0.8); // 나오는 곳 바닥
    // 투명 칸막이
    const th = 0.05 * s;
    fixed(th, wall / 2, size / 2, x + size / 2, wall / 2, z, 0.1);
    fixed(size / 2, wall / 2, th, x, wall / 2, z - size / 2, 0.1);
  }

  #buildClaw() {
    const { s, h } = this.m, S = CLAW_SHAPE, [hr, hy] = S.points[0], groups = group(CLAW, DOLL | WALL);
    const y0 = h - this.topLen - cableTop * s;
    const col = (body, desc, mass, friction) => this.world.createCollider(desc.setMass(mass).setFriction(friction).setRestitution(0).setCollisionGroups(groups), body);
    this.hub = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, y0, 0).setAngularDamping(1).setCanSleep(false).setCcdEnabled(true));
    this.hubMass = 7 * s ** 3;
    col(this.hub, RAPIER.ColliderDesc.roundCylinder(0.16 * s, 0.24 * s, 0.06 * s), this.hubMass, 0.3);
    this.fingers = S.angles.map((a) => {
      const c = Math.cos(a), n = -Math.sin(a); // 90도 = 화면 뒤(-z)
      const hinge = { x: c * hr * s, y: hy * s, z: n * hr * s };
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(hinge.x, y0 + hinge.y, hinge.z)
        .setAngularDamping(2).setGravityScale(0).setCanSleep(false).setCcdEnabled(true)); // 발가락은 무게중심이 경첩보다 바깥이라, 제 무게만으로 grip보다 세게 오므라든다. 무게를 빼야 grip이 쥐는 힘이 된다
      const local = S.points.map(([r, y]) => [c * (r - hr) * s, (y - hy) * s, n * (r - hr) * s]);
      for (let i = 0; i < 3; i++) col(body, capsule(local[i], local[i + 1], S.radius * s), 0.22 * s ** 3, FRICTION);
      col(body, RAPIER.ColliderDesc.ball(S.tip * s).setTranslation(...local[3]), 0.1 * s ** 3, FRICTION);
      // 축 방향: 각도 +면 발가락이 바깥으로 벌어진다
      const joint = this.world.createImpulseJoint(RAPIER.JointData.revolute(hinge, { x: 0, y: 0, z: 0 }, { x: -n, y: 0, z: c }), this.hub, body, true);
      joint.setContactsEnabled(false);
      joint.setLimits(-0.17, S.open + 0.08);
      joint.configureMotorModel(RAPIER.MotorModel.ForceBased);
      return { body, joint };
    });
    this.#setGrip(true);
  }

  /** 발가락 모터: 벌림은 위치 유지, 오므림은 최대 토크가 정해진 스프링. */
  #setGrip(open) {
    const u = this.m.s ** 4;
    for (const { joint } of this.fingers) {
      joint.setMotorMaxForce((open ? 60 : 26 * this.m.grip) * u);
      joint.configureMotorPosition(open ? CLAW_SHAPE.open : -0.3, (open ? 160 : 90) * u, (open ? 12 : 9) * u);
    }
  }

  /**
   * 이번 판에 나올 [종, 비중]을 kinds개까지 고른다. 섞은 종을 비중만큼의 길이로 늘어놓고 같은 간격으로 kinds번 찍는다.
   * 찍힌 자리마다 같은 확률로 인형이 나오므로, 여러 판을 모으면 종마다 나오는 비율이 비중과 똑같다(희귀종이 흔해지지 않는다).
   */
  #choose() {
    const { species, kinds } = this.m;
    if (species.length <= kinds) return species.map((k) => [k, k.weight]);
    const step = species.reduce((n, k) => n + k.weight, 0) / kinds, out = [];
    let at = this.rand() * step, end = 0;
    for (const [, k] of species.map((k) => [this.rand(), k]).sort((a, b) => a[0] - b[0])) for (end += k.weight; at < end && out.length < kinds; at += step) out.push([k, 1]);
    return out;
  }

  #pick(list) {
    let r = this.rand() * list.reduce((n, [, weight]) => n + weight, 0);
    return (list.find(([, weight]) => (r -= weight) < 0) ?? list[0])[0];
  }

  #fill() {
    this.#setState('filling');
    const { w, d, s, count } = this.m, cell = 1.55 * s;
    const nx = Math.floor((w - 0.2 * s) / cell), nz = Math.floor((d - 0.2 * s) / cell), slots = [];
    for (let layer = 0; slots.length < count; layer++) {
      const row = [];
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x = (i - (nx - 1) / 2) * cell, z = (j - (nz - 1) / 2) * cell;
        if (x - 0.8 * s < this.chute.x + this.chute.size / 2 && z + 0.8 * s > this.chute.z - this.chute.size / 2) continue;
        row.push([x, (1.1 + layer * 1.8) * s, z, this.rand()]);
      }
      slots.push(...row.sort((a, b) => a[3] - b[3]));
    }
    const mix = this.#choose();
    for (let i = 0; i < count; i++) this.#addDoll(this.#pick(mix), slots[i]);
  }

  #addDoll(species, [x, y, z]) {
    const s = this.m.s, r = this.rand;
    // 대체로 앞을 보되 제각각 기울어진 자세
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z)
      .setRotation(euler((r() - 0.5) * 1.2, (r() - 0.5) * 2.6, (r() - 0.5) * 1.2))
      .setLinearDamping(0.15).setAngularDamping(1.4).setSoftCcdPrediction(0.15 * s));
    const scale = (v) => v.map((n) => n * s);
    const descs = colliders(species).map((c) => {
      if (c.type === 'capsule') return capsule(scale(c.a), scale(c.b), c.r * s);
      if (c.type === 'ball') return RAPIER.ColliderDesc.ball(c.r * s).setTranslation(...scale(c.p));
      const e = c.round * s, [hx, hy, hz] = scale(c.r), q = euler(...(c.rot ?? [0, 0, 0]));
      return (c.type === 'box'
        ? RAPIER.ColliderDesc.roundCuboid(hx - e, hy - e, hz - e, e).setRotation(q)
        : RAPIER.ColliderDesc.roundCylinder(hz - e, hx - e, e).setRotation(mul(q, euler(Math.PI / 2, 0, 0)))).setTranslation(...scale(c.p));
    });
    // 종마다 부피가 달라도 무게는 같게 한다. heft: 너무 쉬운 종만 무겁게.
    // grab(추가 몬스터): 매끈한 모양은 걸릴 데가 없어 미끄러지므로 마찰을 기본의 두 배로 두고, 값에 따라 마찰과 무게를 함께 바꾼다
    const { grab, heft = grab ? 1 / grab : 1 } = species, friction = grab ? 1.6 * grab : 0.8;
    for (const desc of descs) this.world.createCollider(desc.setDensity(1).setFriction(friction).setRestitution(0.02).setCollisionGroups(group(DOLL, DOLL | WALL | CLAW)), body);
    body.recomputeMassPropertiesFromColliders();
    const k = (s ** 3 * heft) / body.mass();
    for (let i = 0; i < body.numColliders(); i++) body.collider(i).setDensity(k);
    body.recomputeMassPropertiesFromColliders();
    this.dolls.push({ id: this.nextId++, species, body, stuck: 0, v: { x: 0, y: 0, z: 0 } });
  }

  #setState(name) {
    this.state = name;
    this.t = 0;
    // 채우는 동안 집게는 인형과 부딪히지 않는다. 떨어지던 인형이 걸리면 공짜 당첨이 된다
    if (name === 'filling' || name === 'ready') for (const { body } of [{ body: this.hub }, ...this.fingers]) for (let i = 0; i < body.numColliders(); i++) body.collider(i).setCollisionGroups(group(CLAW, name === 'filling' ? WALL : DOLL | WALL));
    if (name === 'lower') this.collect(); // 나오는 곳은 다음 판을 시작할 때 비운다
    if (name === 'ready') { this.timeLeft = this.m.turnSeconds; this.turnWins = 0; this.lifted = this.timing = this.touched = false; this.shakesLeft = this.m.shakes; }
    this.events.push({ type: 'state', state: name });
  }

  collect() { for (const { body } of this.tray.splice(0)) this.world.removeRigidBody(body); }

  drop() {
    if (this.state !== 'ready') return false;
    this.#setState('lower');
    return true;
  }

  /** 기계를 흔든다. 방향(360도)과 힘은 흔들기 난수열이 정해 플레이어가 미리 알 수 없다. 조준하는 동안 한 판에 shakes번, 흔드는 중에는 안 된다. */
  shake() {
    if (this.state !== 'ready' || this.shakesLeft <= 0 || this.#shakeAt !== undefined) return false;
    const r = this.#shakeRand;
    let x, z, n;
    do { x = 2 * r() - 1; z = 2 * r() - 1; n = x * x + z * z; } while (n > 1 || n < 0.01); // 원 안의 점(sin/cos 없이)
    n = Math.sqrt(n);
    const power = r();
    this.#shakeDir = { x: x / n, z: z / n };
    this.#shakePull = SHAKE.weak + (SHAKE.strong - SHAKE.weak) * power;
    this.#shakeAt = 0;
    this.shakesLeft--;
    this.timing = true; // 레버를 움직인 것처럼 시간이 흐른다
    this.events.push({ type: 'shake', power });
    return true;
  }

  /** 기계 가속도의 반대로 움직이는 몸 모두에 관성력을 준다. 유리 상자는 그대로 두고 안을 미는 것과 같다. */
  #shake() {
    if (this.#shakeAt === undefined) return;
    const T = SHAKE.time * Math.sqrt(this.m.s), u = (this.#shakeAt += DT) / T, dir = this.#shakeDir;
    if (u >= 1) { this.#shakeAt = undefined; this.sway = { x: 0, z: 0 }; return; }
    const pull = this.#shakePull * G / SWING_PEAK, x = pull * T * T * poly(SWING, u), a = pull * poly(SWING2, u);
    this.sway = { x: x * dir.x, z: x * dir.z };
    for (const body of [this.hub, ...this.fingers.map((f) => f.body), ...this.dolls.map((d) => d.body)]) {
      const k = -body.mass() * a * DT; // 질량 비례라 배율 s의 s³ 규칙을 그대로 따른다
      body.applyImpulse({ x: k * dir.x, y: 0, z: k * dir.z }, true);
    }
  }

  /** 실제 경과 시간을 넣으면 고정 간격으로 나눠 돈다. 탭 복귀처럼 긴 공백은 버린다. */
  advance(seconds) {
    this.acc += Math.min(seconds, 0.05); // 20fps 아래에서는 게임이 느려질 뿐 계산이 밀리지 않는다
    while (this.acc >= DT) { this.step(); this.acc -= DT; }
  }

  step() {
    this.t += DT;
    this.#control();
    this.#shake();
    this.#cable();
    this.world.step();
    this.#watchDolls();
  }

  #moveCar(tx, tz, max) {
    const c = this.car, a = 9 * DT;
    const gx = tx - c.vx, gz = tz - c.vz, g = Math.hypot(gx, gz), k = g > a ? a / g : 1;
    c.vx += gx * k; c.vz += gz * k;
    const v = Math.hypot(c.vx, c.vz);
    if (v > max) { c.vx *= max / v; c.vz *= max / v; }
    const r = this.reach, x = c.x + c.vx * DT, z = c.z + c.vz * DT;
    c.x = Math.min(r.maxX, Math.max(r.minX, x)); if (c.x !== x) c.vx = 0;
    c.z = Math.min(r.maxZ, Math.max(r.minZ, z)); if (c.z !== z) c.vz = 0;
  }

  /** 목적지로 가며 감속. 도착하면 true. */
  #goTo(x, z, speed) {
    const dx = x - this.car.x, dz = z - this.car.z, dist = Math.hypot(dx, dz);
    const k = Math.min(speed, dist * 3.2) / (dist || 1);
    this.#moveCar(dx * k, dz * k, speed);
    return dist < 0.03;
  }

  #control() {
    const { s, h } = this.m, hub = this.hub.translation();
    switch (this.state) {
      case 'filling':
        if ((this.t > 1.2 && this.dolls.every(({ body }) => speed(body) < 0.35)) || this.t > 5) this.#setState('ready');
        break;
      case 'ready': {
        const max = 1.3 + 1.3 * s, i = this.input, n = Math.max(1, Math.hypot(i.x, i.z));
        this.#moveCar((i.x / n) * max, (i.z / n) * max, max);
        if (i.x || i.z) this.timing = true; // 처음 움직일 때부터 잰다
        if (this.timing) this.timeLeft = Math.max(0, this.timeLeft - DT);
        if (this.timeLeft === 0) this.drop();
        break;
      }
      case 'lower': {
        this.#moveCar(0, 0, 9);
        if (this.t < 0.35) break; // 흔들림이 잦아들 틈
        const slack = this.len - (h - (hub.y + cableTop * s));
        if (slack > 0.08 * s && !this.touched) { this.touched = true; this.events.push({ type: 'touch' }); }
        if (slack < 0.25 * s) this.len += Math.min(3.4, (this.t - 0.35) * 8) * Math.sqrt(s) * DT;
        // 케이블이 느슨한데 더 안 내려가면 = 집게가 인형이나 바닥에 얹혔다
        if ((slack > 0.12 * s && Math.abs(this.hub.linvel().y) < 0.25) || hub.y < 1.35 * s || this.t > 6) { this.#setState('close'); this.#setGrip(false); }
        break;
      }
      case 'close':
        if (this.t > 1) this.#setState('lift');
        break;
      case 'lift':
        this.len = Math.max(this.topLen, this.len - 2.1 * Math.sqrt(s) * DT);
        if (this.len === this.topLen && this.t > 0.4) this.#setState('carry');
        break;
      case 'carry':
        if (this.#goTo(this.chute.x, this.chute.z, 1.5 * Math.sqrt(s) + 0.5) && this.arrivedAt === undefined) this.arrivedAt = this.t;
        if (this.t - this.arrivedAt > 0.45) { this.arrivedAt = undefined; this.#setState('release'); this.#setGrip(true); }
        break;
      case 'release': {
        const falling = this.dolls.some(({ body }) => this.#overChute(body.translation()));
        if (this.t > 1.1 && (!falling || this.t > 6)) {
          this.events.push({ type: 'result', wins: this.turnWins, lifted: this.lifted });
          if (this.dolls.length) this.#setState('ready');
          else { this.events.push({ type: 'refill' }); this.#fill(); }
        }
        break;
      }
    }
    // 들려 올라간 인형을 도중에 놓쳤는지
    if (this.state === 'lift' || this.state === 'carry') {
      const has = !!this.held();
      if (has && !this.holding && this.t > 0.5) { this.lifted = true; this.events.push({ type: 'held' }); }
      if (!has && this.holding) this.events.push({ type: 'slip' });
      if (this.t > 0.5 || this.state === 'carry') this.holding = has;
    } else this.holding = false;
  }

  /** 케이블(당기기만 하는 스프링)과 허브 자세 복원. */
  #cable() {
    const { s, h } = this.m, hub = this.hub, m = this.hubMass, p = hub.translation(), v = hub.linvel(), q = hub.rotation(), w = hub.angvel();
    hub.resetForces(true); hub.resetTorques(true);
    const top = rotate(q, 0, cableTop * s, 0);
    const dx = this.car.x - (p.x + top.x), dy = h - (p.y + top.y), dz = this.car.z - (p.z + top.z), dist = Math.hypot(dx, dy, dz) || 1e-6;
    const stretch = dist - this.len;
    if (stretch > 0) {
      const out = -(v.x * dx + v.y * dy + v.z * dz) / dist; // 멀어지는 속도
      const f = Math.max(0, m * (1100 * stretch + 38 * out));
      hub.addForceAtPoint({ x: (f * dx) / dist, y: (f * dy) / dist, z: (f * dz) / dist }, { x: p.x + top.x, y: p.y + top.y, z: p.z + top.z }, true);
    }
    // 가로 흔들림은 남기되 금세 잦아들게
    const drag = m * 3.2;
    hub.addForce({ x: drag * (this.car.vx - v.x), y: 0, z: drag * (this.car.vz - v.z) }, true);
    const K = m * s * s * 60, C = m * s * s * 5, sg = q.w < 0 ? -2 : 2;
    hub.addTorque({ x: -K * sg * q.x - C * w.x, y: -K * sg * q.y - C * w.y, z: -K * sg * q.z - C * w.z }, true);
  }

  #overChute({ x, z }) {
    const c = this.chute;
    return Math.abs(x - c.x) < c.size / 2 && Math.abs(z - c.z) < c.size / 2;
  }

  #watchDolls() {
    const { w, d, h, s } = this.m;
    this.dolls = this.dolls.filter((doll) => {
      const { body } = doll, p = body.translation(), over = this.#overChute(p);
      if (over && p.y < -this.chute.won) {
        if (this.state === 'filling') { this.world.removeRigidBody(body); this.#respawn.push(doll.species); return false; } // 채우다 빠진 건 다시 넣는다
        this.tray.push(doll);
        this.turnWins++;
        this.events.push({ type: 'win', id: doll.id, species: doll.species });
        return false;
      }
      const ceiling = h + (this.state === 'filling' ? 30 : 0.5);
      if (!(Math.abs(p.x) < w / 2 + 0.2 && Math.abs(p.z) < d / 2 + 0.2 && p.y < ceiling && p.y > -this.chute.deep)) this.#putBack(body);
      // 속도가 한 걸음에 확 바뀌면 부딪힌 것(효과음용)
      const v = body.linvel(), hit = Math.hypot(v.x - doll.v.x, v.y - doll.v.y + G * DT, v.z - doll.v.z);
      if (hit > 1.4) this.events.push({ type: 'bump', power: hit });
      doll.v = v;
      // 칸막이에 걸치거나 집게·천장에 얹힌 채 멈춘 인형은 톡 쳐서 푼다
      const perched = p.y > -s && (over || p.y > h - 1.6 * s);
      doll.stuck = perched && this.state !== 'carry' && this.state !== 'lift' && speed(body) < 0.4 * s ? doll.stuck + DT : 0;
      if (doll.stuck > 1) {
        doll.stuck = 0;
        const k = body.mass() * 2.2, ox = over ? this.chute.x - p.x : -p.x, oz = over ? this.chute.z - p.z : -p.z, n = Math.hypot(ox, oz) || 1;
        body.applyImpulse({ x: (ox / n) * k, y: k * 0.9, z: (oz / n) * k }, true);
        body.applyTorqueImpulse({ x: k * 0.1 * s, y: 0, z: k * 0.1 * s }, true);
      }
      return true;
    });
    for (const species of this.#respawn.splice(0)) this.#addDoll(species, [w / 4, h * 0.6, -d / 4]);
  }

  #putBack(body) {
    const zero = { x: 0, y: 0, z: 0 };
    body.setTranslation({ x: this.m.w / 4, y: this.m.h * 0.55, z: -this.m.d / 4 }, true);
    body.setRotation({ ...zero, w: 1 }, true);
    body.setLinvel(zero, true);
    body.setAngvel(zero, true);
  }

  /** 집게 안에 들려 있는 인형. */
  held() {
    const p = this.hub.translation(), s = this.m.s;
    return this.dolls.find(({ body }) => {
      const q = body.translation();
      return Math.hypot(q.x - p.x, q.z - p.z) < 0.9 * s && q.y > p.y - 2 * s && q.y < p.y;
    });
  }

  /** 집게 바로 아래 첫 표면(조준 표시용). */
  aim() {
    const p = this.hub.translation();
    const hit = this.world.castRayAndGetNormal(new RAPIER.Ray(p, { x: 0, y: -1, z: 0 }), 30, true, undefined, group(CLAW, WALL | DOLL));
    return hit && { x: p.x, y: p.y - hit.timeOfImpact, z: p.z, normal: hit.normal };
  }

  dispose() { this.world.free(); }
}

const speed = (b) => { const v = b.linvel(), w = b.angvel(); return Math.hypot(v.x, v.y, v.z) + 0.3 * Math.hypot(w.x, w.y, w.z); };

function capsule(a, b, r) {
  const d = b.map((v, i) => v - a[i]), len = Math.hypot(...d);
  return RAPIER.ColliderDesc.capsule(len / 2, r).setTranslation(...a.map((v, i) => (v + b[i]) / 2)).setRotation(fromUp(...d.map((v) => v / len)));
}
/** +y를 단위벡터로 돌리는 회전. */
function fromUp(x, y, z) {
  if (y < -0.9999) return { x: 1, y: 0, z: 0, w: 0 };
  const n = Math.hypot(z, x, 1 + y);
  return { x: z / n, y: 0, z: -x / n, w: (1 + y) / n };
}
function euler(x, y, z) { // XYZ (three.js 기본과 같다)
  const [a, b, c] = [x, y, z].map((v) => Math.cos(v / 2)), [i, j, k] = [x, y, z].map((v) => Math.sin(v / 2));
  return { x: i * b * c + a * j * k, y: a * j * c - i * b * k, z: a * b * k + i * j * c, w: a * b * c - i * j * k };
}
function mul(a, b) {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}
function rotate(q, x, y, z) {
  const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  return { x: x + q.w * tx + q.y * tz - q.z * ty, y: y + q.w * ty + q.z * tx - q.x * tz, z: z + q.w * tz + q.x * ty - q.y * tx };
}
