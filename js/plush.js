// 종 데이터 → 봉제인형 메시. 부품을 거리장으로 이어 붙이고, 얼굴·패치·박음질은 그 표면에 투영한다.
// 천 느낌은 아래쪽 재질에서: 짧은 털(껍질 여러 겹), 자수실, 펠트, 새틴을 정점값 aSurf = [털, 거칠기, 천 종류, 빛남]으로 가른다.
import * as THREE from 'three';
import { dollModels } from './models.js';

const BLEND = 0.14, blendOf = (part) => part.k ?? (part.hard ? 0.05 : BLEND);
const color = new THREE.Color();
const rgb = (c, k = 1) => { color.set(c); return [color.r * k, color.g * k, color.b * k]; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };

/** 부품의 거리 함수(dist)와 표면 격자(mesh). */
function compile(part) {
  if (part.kind === 'cone' || part.kind === 'crystal') {
    const axis = sub(part.b, part.a), h = Math.hypot(...axis), u = norm(axis);
    const v = norm(cross(cross(u, Math.abs(u[2]) > 0.95 ? [0, 1, 0] : [0, 0, 1]), u)), w = cross(u, v); // v: 납작해지는 방향
    const { ra, rb } = part, f = part.flat ?? 1, b = (ra - rb) / h, a = Math.sqrt(Math.max(0, 1 - b * b));
    const [ax, ay, az] = part.a, [ux, uy, uz] = u, [vx, vy, vz] = v, [wx, wy, wz] = w;
    const dist = (x, y, z) => {
      x -= ax; y -= ay; z -= az;
      const pv = (x * vx + y * vy + z * vz) / f, pw = x * wx + y * wy + z * wz, qx = Math.sqrt(pv * pv + pw * pw), qy = x * ux + y * uy + z * uz, k = a * qy - b * qx;
      const d = k < 0 ? Math.sqrt(qx * qx + qy * qy) - ra : k > a * h ? Math.sqrt(qx * qx + (qy - h) ** 2) - rb : a * qx + b * qy - ra;
      return d * (0.5 + f / 2);
    };
    // 아래 반구 → 옆면 → 위 반구를 잇는 윤곽을 돌린다. 옆면에도 줄을 넣어야 이음매가 매끈하다
    const mesh = (seg) => {
      const cap = Math.max(4, Math.round(seg / 4)), side = Math.max(2, Math.round((h / (Math.PI * (ra + rb))) * seg)), t = Math.asin(Math.max(-1, Math.min(1, b)));
      const arc = (r, from, to, o) => Array.from({ length: cap + 1 }, (_, i) => { const g = from + ((to - from) * i) / cap; return [Math.cos(g) * r, Math.sin(g) * r + o]; });
      const lo = arc(ra, -Math.PI / 2, t, 0), hi = arc(rb, t, Math.PI / 2, h), [p, q] = [lo.at(-1), hi[0]];
      const line = [...lo, ...Array.from({ length: side - 1 }, (_, i) => [0, 1].map((k) => p[k] + ((q[k] - p[k]) * (i + 1)) / side)), ...hi];
      return { rows: line.length, pts: line.flatMap(([r, y]) => circle(seg, (g) => part.a.map((o, i) => o + w[i] * Math.cos(g) * r + u[i] * y + v[i] * Math.sin(g) * r * f))) };
    };
    return { part, dist, mesh, center: part.a.map((o, i) => (o + part.b[i]) / 2), bound: h / 2 + Math.max(ra, rb), size: Math.max(ra, h / 3) };
  }
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...(part.rot ?? [0, 0, 0]))).elements;
  const [X, Y, Z] = [[m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]], [a, b, c] = part.r, e = part.round, [px, py, pz] = part.p;
  const local = (x, y, z) => { const p = [x - part.p[0], y - part.p[1], z - part.p[2]]; return [dot(p, X), dot(p, Y), dot(p, Z)]; };
  const inside = (q, r) => Math.hypot(...q.map((v) => Math.max(v, 0))) + Math.min(Math.max(...q), 0) - r;
  const dist = {
    ball: (x, y, z) => {
      x -= px; y -= py; z -= pz;
      const i = (x * X[0] + y * X[1] + z * X[2]) / a, j = (x * Y[0] + y * Y[1] + z * Y[2]) / b, k = (x * Z[0] + y * Z[1] + z * Z[2]) / c;
      const k0 = Math.sqrt(i * i + j * j + k * k), k1 = Math.sqrt((i / a) ** 2 + (j / b) ** 2 + (k / c) ** 2);
      return k1 ? (k0 * (k0 - 1)) / k1 : -Math.min(a, b, c);
    },
    box: (x, y, z) => { const q = local(x, y, z); return inside([Math.abs(q[0]) - a + e, Math.abs(q[1]) - b + e, Math.abs(q[2]) - c + e], e); },
    cyl: (x, y, z) => { const q = local(x, y, z); return inside([Math.hypot(q[0], q[1]) - a + e, Math.abs(q[2]) - c + e], e); },
  }[part.kind];
  const gauge = { ball: () => 1, box: (d) => Math.max(...d.map(Math.abs)), cyl: (d) => Math.max(Math.hypot(d[0], d[1]), Math.abs(d[2])) }[part.kind];
  const mesh = (seg) => {
    const rows = Math.round(seg * 0.6);
    return { rows: rows + 1, pts: Array.from({ length: rows + 1 }, (_, j) => (j / rows - 0.5) * Math.PI).flatMap((e2) => circle(seg, (g) => {
      const d = [Math.cos(e2) * Math.cos(g), Math.sin(e2), Math.cos(e2) * Math.sin(g)], k = gauge(d);
      return part.p.map((o, i) => o + (X[i] * d[0] * a + Y[i] * d[1] * b + Z[i] * d[2] * c) / k);
    })) };
  };
  return { part, dist, mesh, center: part.p, bound: Math.hypot(a, b, c), size: Math.max(a, b, c) };
}

const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
/** 섞이는 부품은 매끈하게, 덧댄(solo) 부품은 그대로 합친 거리장. */
function fieldOf(list) {
  return (x, y, z) => {
    let soft = 9, solo = 9;
    for (const c of list) { const d = c.dist(x, y, z); if (c.part.solo) solo = Math.min(solo, d); else soft = soft === 9 ? d : smin(soft, d, blendOf(c.part)); }
    return Math.min(soft, solo);
  };
}
function gradient(f, [x, y, z]) {
  const e = 0.004, a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e);
  return [(a - b - c + d) / (4 * e), (-a - b + c + d) / (4 * e), (-a + b - c + d) / (4 * e)];
}
/** 거리장이 level이 되는 곳까지 끌어당긴다. */
function snap(f, p, level, steps = 5) {
  for (let i = 0; i < steps; i++) {
    const g = gradient(f, p), gap = f(...p) - level;
    if (Math.abs(gap) < 0.0005) break;
    const len = Math.hypot(...g) || 1, k = Math.max(-0.05, Math.min(0.05, gap / Math.max(len, 0.25))) / len;
    p = [p[0] - g[0] * k, p[1] - g[1] * k, p[2] - g[2] * k];
  }
  return p;
}

class Builder {
  pos = []; nor = []; col = []; surf = []; idx = [];
  /** c·surf는 전체에 하나 또는 정점마다 하나. 면 방향은 법선에 맞춰 바로잡는다. */
  add(points, normals, index, c, surf) {
    const base = this.pos.length / 3;
    const each = (v, i) => (Array.isArray(v[0]) ? v[i] : v);
    points.forEach((p, i) => { this.pos.push(...p); this.nor.push(...normals[i]); this.col.push(...each(c, i)); this.surf.push(...each(surf, i)); });
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, d] = [index[i], index[i + 1], index[i + 2]], face = cross(sub(points[b], points[a]), sub(points[d], points[a]));
      const sum = [0, 1, 2].map((k) => normals[a][k] + normals[b][k] + normals[d][k]);
      if (dot(face, sum) < 0) this.idx.push(base + a, base + d, base + b); else this.idx.push(base + a, base + b, base + d);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    for (const [name, data, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['aSurf', this.surf, 4]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, n));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

const FUR = 0.03; // 털 길이(배율 1)
const PLUSH = 0, FELTED = 1, SEWN = 2, SATIN = 3; // 천 종류
const FUZZ = [1, 1, PLUSH, 0], FELT = [0, 1, FELTED, 0], SMOOTH = [0, 0.62, SATIN, 0], ICE = [0, 0.55, SATIN, 0.06], GOLD = [0, 0.5, SATIN, 0.08];
const BEAD = [0, 0.6, SEWN, 0], THREAD = [0, 0.7, SEWN, 0], CANDY = [0, 0.55, SATIN, 0.08], SHINE = [0, 0.6, SEWN, 0.35];
/** 솜이 고르지 않은 만큼의 울퉁불퉁함. */
const lumps = ([x, y, z]) => 0.006 * (Math.sin(x * 9 + 1.3 * Math.sin(y * 7)) * Math.sin(y * 8 + 2) + Math.sin(z * 9 + x * 4 + 1) * Math.sin(y * 11 + z * 3));

function addPart(out, me, all, detail) {
  const { part } = me;
  if (part.kind === 'crystal') return addCrystal(out, part);
  const near = all.filter((o) => Math.hypot(...sub(o.center, me.center)) < o.bound + me.bound + BLEND);
  const blended = near.filter((o) => !o.part.solo), f = part.solo ? me.dist : fieldOf(blended);
  const same = blended.filter((o) => o.part.color === part.color), other = part.solo ? [] : blended.filter((o) => o.part.color !== part.color);
  const rest = near.filter((o) => o !== me), nearest = (list, p) => list.reduce((m, o) => Math.min(m, o.dist(p[0], p[1], p[2])), 9);
  // 꼭 겹치는 자리(꼬리 마디 등)는 나중 부품이 위로 오게 해서 두 색이 얼룩지지 않게 한다
  const rival = (p) => other.reduce((m, o) => Math.min(m, o.dist(p[0], p[1], p[2]) + (o.order < me.order ? 0.01 : -0.01)), 9);
  const seg = Math.round(Math.min(26, 9 + me.size * 34) * detail), { rows, pts } = me.mesh(seg), nor = [], index = [], shade = [], surf = [];
  const cloth = part.metal ? GOLD : part.candy ? CANDY : part.felt ? FELT : part.hard ? SMOOTH : FUZZ, tint = rgb(part.color), wide = detail > 1 ? 0.045 : 0.065;
  // 봉제선을 만드는 상대: 다른 부위. 한 덩어리로 꿰맨 마디끼리는 빼고, 얹은 부품은 맞닿은 곳만 본다
  const apart = near.filter((o) => o !== me && (part.chain === undefined || o.part.chain !== part.chain) && !(part.hard && o.part.hard && !part.solo));
  pts.forEach((p, i) => {
    let under = 0; // 다른 색 천 밑으로 들어간 깊이
    if (part.kind !== 'ball') p = snap(me.dist, p, 0);
    if (!part.solo && nearest(rest, p) > -0.12) {
      p = snap(f, p, 0);
      // 다른 색 부품 쪽으로 넘어간 만큼 서서히 가라앉혀, 두 천이 정확히 경계선에서 만나게 한다
      const over = rival(p) - nearest(same, p);
      if (over < 0) { p = snap(f, p, Math.max(-0.035, over * 0.8)); under = Math.min(1, -over / 0.025); }
    }
    const n = norm(gradient(f, p)), own = me.dist(p[0], p[1], p[2]);
    // 부위가 만나는 골: 살짝 눌려 들어가고, 어둡고, 털이 짧다
    const seam = Math.max(0, 1 - Math.abs(nearest(apart, p) - Math.max(own, 0)) / wide) ** 1.5, push = lumps(p) * Math.min(1, me.size * 3) - 0.02 * seam;
    // 겨드랑이·목·발가락 사이처럼 둘러싸인 곳일수록 어둡다
    const hidden = [0.07, 0.2].reduce((m, r) => m + Math.max(0, 1 - Math.max(0, nearest(near, p.map((v, k) => v + n[k] * r))) / r), 0) / 2;
    pts[i] = p.map((v, k) => v + n[k] * push);
    nor.push(n);
    shade.push(tint.map((v) => v * (1 - 0.4 * seam) * (1 - 0.6 * hidden)));
    surf.push([cloth[0] * (1 - 0.55 * seam) * (1 - under), cloth[1], cloth[2], cloth[3]]);
  });
  for (let j = 0; j < rows - 1; j++) for (let k = 0; k < seg; k++) { const o = j * seg, n = (k + 1) % seg; index.push(o + k, o + n, o + k + seg, o + n, o + n + seg, o + k + seg); }
  out.add(pts, nor, index, shade, surf);
}

/** 육각 결정: 면마다 각진 법선. */
function addCrystal(out, part) {
  const u = norm(sub(part.b, part.a)), v = norm(cross(u, [0.3, 0.1, 1])), w = cross(u, v), h = Math.hypot(...sub(part.b, part.a)) + part.rb;
  const at = (t, x, y) => part.a.map((o, k) => o + u[k] * h * t + v[k] * x + w[k] * y);
  const ringAt = (t, r) => Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2; return at(t, Math.cos(a) * r, Math.sin(a) * r); });
  const lo = ringAt(0, part.ra * 0.92), hi = ringAt(0.7, part.ra), tip = at(1, part.ra * 0.15, 0), core = at(0.4, 0, 0);
  const tri = (a, b, c, k) => { let n = norm(cross(sub(b, a), sub(c, a))); if (dot(n, sub(a, core)) < 0) n = n.map((x) => -x); out.add([a, b, c], [n, n, n], [0, 1, 2], rgb(part.color, k), ICE); };
  for (let i = 0; i < 6; i++) { const j = (i + 1) % 6, k = [1, 0.86, 1.1, 0.92, 1.14, 0.8][i]; tri(lo[i], lo[j], hi[j], k); tri(lo[i], hi[j], hi[i], k); tri(hi[i], hi[j], tip, k * 1.22); }
}

// ── 표면에 붙는 천 조각 ────────────────────────────────
const circle = (n, fn) => Array.from({ length: n }, (_, i) => fn((i / n) * Math.PI * 2));
const ellipse = (cx, cy, rx, ry, n = rx < 0.035 ? 12 : 22) => circle(n, (a) => [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
const polygon = (pts, per) => pts.flatMap((p, i) => { const q = pts[(i + 1) % pts.length]; return Array.from({ length: per }, (_, k) => [p[0] + ((q[0] - p[0]) * k) / per, p[1] + ((q[1] - p[1]) * k) / per]); });
const SHAPES = { // 중심에서 별꼴로 보이는 윤곽(단위 크기)
  ellipse: () => ellipse(0, 0, 1, 1, 28),
  arch: () => circle(30, (a) => [Math.cos(a), Math.sin(a) < 0 ? Math.max(-0.75, Math.sin(a) * 1.6) : Math.sin(a)]),
  flame: () => circle(36, (a) => { const r = 0.8 + 0.42 * Math.max(0, Math.sin(a)) ** 5 - 0.16 * Math.exp(-(((a - 0.95) / 0.2) ** 2)) + 0.12 * Math.exp(-(((a - 0.6) / 0.18) ** 2)); return [Math.cos(a) * r * 0.95, Math.sin(a) * r]; }),
  diamond: () => polygon([[0.94, 0.06], [0.06, 0.94], [-0.06, 0.94], [-0.94, 0.06], [-0.94, -0.06], [-0.06, -0.94], [0.06, -0.94], [0.94, -0.06]], 4),
  square: () => polygon([[0.85, 0.6], [0.6, 0.85], [-0.6, 0.85], [-0.85, 0.6], [-0.85, -0.6], [-0.6, -0.85], [0.6, -0.85], [0.85, -0.6]], 4),
  star: () => circle(40, (a) => { const t = Math.abs(((((a - Math.PI / 2) / (Math.PI * 0.4)) % 1) + 1) % 1 - 0.5) * 2, r = 0.5 + 0.55 * t ** 1.3; return [Math.cos(a) * r, Math.sin(a) * r]; }),
  moss: () => circle(32, (a) => { const r = 0.86 + 0.14 * Math.cos(a * 5); return [Math.cos(a) * r, Math.sin(a) * r]; }),
};
const LAYER = 0.0075;

function skinOf(parts) {
  const f = fieldOf(parts);
  /** 정면(side 1)·뒷면(-1)에서 쏜 선이 닿는 표면. */
  const hit = (x, y, side = 1) => {
    let z = side * 1.3, best = [9, z];
    for (let i = 0; i < 60; i++) {
      const d = f(x, y, z);
      if (d < best[0]) best = [d, z];
      if (d < 0.0008 || z * side < -1) break;
      z -= side * Math.max(d * 0.8, 0.002);
    }
    const p = [x, y, best[1]];
    return { p, n: norm(gradient(f, p)) };
  };
  const colorAt = (x, y) => { const { p } = hit(x, y); return parts.reduce((a, b) => (b.dist(...p) < a.dist(...p) ? b : a)).part.color; };
  return { hit, colorAt };
}

/** grid: [x, y, 안쪽이면 1 · 가장자리면 0] rows×cols. 가장자리는 표면에 묻어 틈이 안 보이게 한다. */
function addFlat(out, skin, grid, rows, cols, closed, { c, surf = FELT, side = 1, lift = 1, dome }) {
  const out3 = [], pts = grid.map(([x, y, inner]) => {
    const { p, n } = skin.hit(x, y, side);
    let up = inner * (FUR * 0.85 + lift * LAYER) - (1 - inner) * 0.006;
    if (dome) up += dome.h * Math.max(0, 1 - ((x - dome.x) / dome.rx) ** 2 - ((y - dome.y) / dome.ry) ** 2);
    out3.push(n);
    return p.map((v, i) => v + n[i] * up);
  });
  const index = [];
  for (let r = 0; r < rows - 1; r++) for (let k = 0; k < (closed ? cols : cols - 1); k++) {
    const a = r * cols + k, b = r * cols + ((k + 1) % cols);
    index.push(a, b, a + cols, b, b + cols, a + cols);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
  g.setIndex(index); g.computeVertexNormals();
  const n = g.attributes.normal;
  const nor = pts.map((_, i) => { const v = [n.getX(i), n.getY(i), n.getZ(i)]; const m = dot(v, v) < 0.5 ? out3[i] : v; return dot(m, out3[i]) < 0 ? m.map((k) => -k) : m; });
  g.dispose();
  out.add(pts, nor, index, Array.isArray(c) ? c : rgb(c), surf);
}

/** 윤곽을 채운 조각. outline은 절대 좌표. */
function fill(out, skin, outline, opts) {
  const n = outline.length, cx = outline.reduce((s, p) => s + p[0], 0) / n, cy = outline.reduce((s, p) => s + p[1], 0) / n, grid = [];
  const span = Math.max(...outline.map(([x, y]) => Math.hypot(x - cx, y - cy)));
  const rings = span < 0.05 ? [1, 0.9, 0.001] : span < 0.13 ? [1, 0.94, 0.55, 0.001] : [1, 0.95, 0.72, 0.45, 0.2, 0.001];
  rings.forEach((k, i) => outline.forEach(([x, y]) => grid.push([cx + (x - cx) * k, cy + (y - cy) * k, i ? 1 : 0])));
  addFlat(out, skin, grid, rings.length, n, true, opts);
}
/** 길을 따라가는 띠. path: [x, y, 반폭] */
function ribbon(out, skin, path, { sharp, ...opts }) {
  const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)), false, sharp ? 'catmullrom' : 'centripetal', 0.02);
  const n = path.length * 3, grid = [];
  for (let i = 0; i <= n; i++) {
    const p = curve.getPoint(i / n), t = curve.getTangent(i / n), l = Math.hypot(t.x, t.y) || 1, w = Math.max(p.z, 0.001);
    for (const k of [-1, -0.7, 0, 0.7, 1]) grid.push([p.x - (t.y / l) * w * k, p.y + (t.x / l) * w * k, Math.abs(k) === 1 || i === 0 || i === n ? 0 : 1]);
  }
  addFlat(out, skin, grid, n + 1, 5, false, opts);
}
/** 점선 박음질: 마름모 단면의 짧은 실땀. */
function stitches(out, skin, path, c, closed, side = 1, lift = 1.4) {
  const pts = closed ? [...path, path[0]] : path, col = Array.isArray(c) ? c : rgb(c);
  let carry = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1], len = Math.hypot(bx - ax, by - ay) || 1e-6, tx = (bx - ax) / len, ty = (by - ay) / len;
    for (; carry < len; carry += 0.05) {
      const x = ax + tx * carry, y = ay + ty * carry, { p, n } = skin.hit(x, y, side);
      const d = norm(sub(skin.hit(x + tx * 0.03, y + ty * 0.03, side).p, p)), w = norm(cross(n, d));
      const at = (k, s, up) => p.map((v, j) => v + d[j] * k * 0.015 + w[j] * s * 0.0055 + n[j] * (FUR * 0.85 + lift * LAYER + up));
      const v = [at(-1, 0, -0.004), at(0, -1, 0), at(1, 0, -0.004), at(0, 1, 0), at(0, 0, 0.007)];
      out.add(v, v.map(() => n), [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4], col, THREAD);
    }
    carry -= len;
  }
}

function addPatches(out, skin, patches) {
  for (const { color: c, at: [x, y], r: [rx, ry], shape = 'ellipse', stitch, side = 1, lift = 1 } of patches) {
    const put = ([a, b]) => [x + a * rx, y + b * ry], opts = { c, side, lift };
    if (shape === 'wave') ribbon(out, skin, [-1, -0.6, -0.2, 0.2, 0.6, 1].map((t, i) => [x + t * rx, y + (i % 2 ? ry : -ry) * 0.8, i % 5 ? 0.024 : 0.012]), opts);
    else if (shape === 'bolt') ribbon(out, skin, [[0.5, 1, 0.012], [-0.5, 0.05, 0.05], [0.45, 0.12, 0.05], [-0.4, -1, 0.004]].map(([a, b, w]) => [...put([a, b]), w]), { ...opts, sharp: true });
    else if (shape === 'swirl') ribbon(out, skin, Array.from({ length: 9 }, (_, i) => { const t = i / 8, a = t * Math.PI; return [...put([Math.cos(a) * (1 - t * 0.55) + t * 0.1, Math.sin(a) * (1 - t * 0.55)]), 0.01 + 0.075 * t ** 0.7]; }), opts);
    else {
      const outline = SHAPES[shape]().map(put);
      fill(out, skin, outline, opts);
      if (stitch) stitches(out, skin, outline.map(([a, b]) => [x + (a - x) * 0.87, y + (b - y) * 0.87]), stitch, true, side, lift + 0.4);
    }
  }
}

const INK = '#2a1530';
/** 새 종의 자수 눈: 흰 바탕, 진한 윤곽, 단색 홍채, 동공, 흰 빛점.
 *  shape [너비, 높이], pupil [너비, 높이], cut만큼 위를 비스듬히(tilt) 자른 눈매, lash 속눈썹으로 종마다 다르게 한다. */
function addTallEye(out, skin, { x: ex, y, r, iris, shape = [0.82, 1.12], pupil = [0.5, 0.62], lash, cut = 0, tilt = 0 }, s) {
  const x = ex * s, w = r * shape[0], h = r * shape[1], top = (a, room) => y + h * (1 - 2 * cut + room) + tilt * (a - x) * s;
  const put = (cx, cy, rx, ry, c, lift, room, surf = BEAD) => fill(out, skin, ellipse(cx, cy, rx, ry, 28).map(([a, b]) => [a, cut ? Math.min(b, top(a, room)) : b]), { c, lift, surf });
  put(x + s * w * 0.12, y, w * 1.22, h * 1.12, '#ffffff', 0.6, 0.1);
  put(x, y, w, h, INK, 1.4, 0);
  put(x, y - h * 0.03, w * 0.84, h * 0.86, iris, 2.2, -0.14);
  put(x, y - h * 0.02, w * pupil[0], h * pupil[1], INK, 3, -0.16);
  put(x - w * 0.26, y + h * (0.4 - cut * 1.05), w * 0.32, h * 0.23, '#ffffff', 3.8, -0.1, SHINE);
  put(x + w * 0.28, y - h * 0.5, w * 0.16, h * 0.1, '#ffffff', 3.8, 0, SHINE);
  const lid = (k) => [x + s * w * k, cut ? top(x + s * w * k, 0.04) : y + h * (Math.sqrt(Math.max(0, 1 - Math.min(1, Math.abs(k)) ** 2)) + (k > 0.9 ? (k - 0.9) * (0.7 + tilt) : 0.02))];
  if (!cut && !lash) return;
  const at = cut ? [-0.9, -0.4, 0.4, 0.9, 1.05] : [-0.75, -0.2, 0.4, 0.85, 1.05, 1.25];
  ribbon(out, skin, at.map((k, i) => [...lid(k), i === 0 || i === at.length - 1 ? 0.004 : 0.016]), { c: INK, surf: THREAD, lift: 4.4 });
}
function addEye(out, skin, e, sx) {
  if (e.tall) return addTallEye(out, skin, e, sx);
  const x = e.x * sx, { y, r } = e, w = r * 0.88, h = r * 1.08;
  if (e.closed || (e.wink && sx > 0)) {
    const up = e.closed ? -1 : 1;
    ribbon(out, skin, [-1, -0.55, 0, 0.55, 1].map((t) => [x + t * r * 0.95, y + up * ((1 - t * t) * 0.62 - 0.2) * r, t * t === 1 ? 0.007 : 0.02]), { c: INK, surf: BEAD, lift: 2 });
    return;
  }
  const dome = { x, y, rx: w * 1.2, ry: h * 1.2, h: r * 0.3 }, put = (outline, c, lift, surf = BEAD) => fill(out, skin, outline, { c, lift, surf, dome });
  put(ellipse(x, y, w * 1.2, h * 1.17), e.glow ? '#1b1a4d' : '#ffffff', 1, FELT);
  if (e.wide) { // 휘둥그레: 흰자 넓게, 눈동자 작게
    put(ellipse(x, y, w * 0.72, h * 0.72), e.iris, 2.2);
    put(ellipse(x, y, w * 0.46, h * 0.46), INK, 3.2);
    put(ellipse(x - w * 0.18, y + h * 0.24, w * 0.2, h * 0.2), '#ffffff', 4.2, SHINE);
  } else {
    put(ellipse(x, y, w, h), e.glow ? e.iris : INK, 2.2, e.glow ? SHINE : BEAD);
    if (!e.glow) put(ellipse(x, y - h * 0.24, w * 0.78, h * 0.66), e.iris, 3.2);
    put(ellipse(x, y, w * (e.glow ? 0.34 : 0.5), h * (e.glow ? 0.7 : 0.56)), INK, 4.2);
    if (e.star) put(SHAPES.star().map(([a, b]) => [x + a * w * 0.5, y + h * 0.05 + b * h * 0.5]), '#fff3b0', 5.2, SHINE);
    put(ellipse(x - w * 0.34, y + h * 0.42, w * 0.27, h * 0.25), '#ffffff', 5.6, SHINE);
    put(ellipse(x + w * 0.36, y - h * 0.4, w * 0.13, h * 0.13), '#ffffff', 5.6, SHINE);
  }
  if (e.lid) { // 눈꺼풀: 눈 위쪽을 몸 색 천으로 덮는다
    const W = w * 1.3, H = h * 1.28, slope = (e.tilt ?? 0) * -sx, line = (a) => y + h * (1 - 2 * e.lid) - slope * (a - x);
    const inside = Array.from({ length: 9 }, (_, i) => x + (i / 4 - 1) * W).map((a) => [a, line(a)]).filter(([a, b]) => ((a - x) / W) ** 2 + ((b - y) / H) ** 2 < 1);
    const top = ellipse(x, y, W, H, 48).filter(([a, b]) => b > line(a));
    const outline = [...top, ...inside], cx = outline.reduce((s, p) => s + p[0], 0) / outline.length, cy = outline.reduce((s, p) => s + p[1], 0) / outline.length;
    outline.sort((p, q) => Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(q[1] - cy, q[0] - cx)); // 볼록한 조각이라 각도순이면 윤곽이 된다
    const lid = { ...dome, rx: W, ry: H, h: r * 0.36 };
    fill(out, skin, outline, { c: rgb(e.lidColor ?? skin.colorAt(x, y + h * 1.4), 0.88), lift: 6.6, dome: lid });
    ribbon(out, skin, inside.map(([a, b], i) => [a, b, i === 0 || i === inside.length - 1 ? 0.008 : 0.013]), { c: INK, lift: 7.4, surf: THREAD, dome: lid });
  }
  if (e.lash) for (const k of [0, 1]) ribbon(out, skin, [[x + sx * w * 1.1, y + h * (0.25 - k * 0.35), 0.012], [x + sx * w * 1.5, y + h * (0.5 - k * 0.45), 0.008], [x + sx * w * 1.8, y + h * (0.85 - k * 0.5), 0.003]], { c: INK, surf: THREAD, lift: 2 });
}

function addMouth(out, skin, { type, y, w, fang, color: c = INK }) {
  const line = (pts, thick = 0.0125) => ribbon(out, skin, pts.map(([a, b], i) => [a * w, y + b * w, i === 0 || i === pts.length - 1 ? thick * 0.55 : thick]), { c, surf: THREAD, lift: 1.6 });
  const blob = (outline, col, lift) => fill(out, skin, outline.map(([a, b]) => [a * w, y + b * w]), { c: col, lift });
  const half = (rx, top, bottom, cy = 0) => circle(30, (a) => [Math.cos(a) * rx, cy + Math.sin(a) * (Math.sin(a) > 0 ? top : bottom)]);
  const MOUTH = '#6b1f3a', TONGUE = '#ff858c', TEETH = '#ffffff';
  ({
    smile: () => line([[-1, 0.4], [-0.5, 0], [0, -0.14], [0.5, 0], [1, 0.4]]),
    smirk: () => line([[-0.8, 0], [-0.3, -0.12], [0.3, 0], [1, 0.55]]),
    cat: () => line([[-1.1, 0.3], [-0.85, -0.2], [-0.45, -0.3], [0, 0.25], [0.45, -0.3], [0.85, -0.2], [1.1, 0.3]]),
    frown: () => { line([[-1, -0.35], [-0.5, 0.05], [0, 0.18], [0.5, 0.05], [1, -0.35]]); if (fang) blob(polygon([[0.25, 0.12], [0.72, -0.02], [0.52, -0.5]], 4), TEETH, 2.6); },
    oh: () => { blob(ellipse(0, 0, 0.95, 1.2), MOUTH, 1.6); blob(ellipse(0, -0.45, 0.6, 0.5), TONGUE, 2.6); },
    yawn: () => { blob(ellipse(0, 0, 1.15, 0.72), MOUTH, 1.6); blob(ellipse(0, -0.3, 0.75, 0.34), TONGUE, 2.6); for (const s of [-1, 1]) blob(ellipse(s * 0.55, 0.42, 0.2, 0.2), TEETH, 2.6); },
    wide: () => line([[-1.1, 0.26], [-0.85, 0.05], [-0.4, -0.04], [0, -0.06], [0.4, -0.04], [0.85, 0.05], [1.1, 0.26]]),
    open: () => { blob(half(1, 0.14, 0.85), MOUTH, 1.6); blob(ellipse(0, -0.48, 0.5, 0.26), TONGUE, 2.4); },
    corners: () => { for (const s of [-1, 1]) ribbon(out, skin, [[1, -0.1, 0.007], [1.25, 0.02, 0.0135], [1.45, 0.3, 0.006]].map(([a, b, k]) => [s * a * w, y + b * w, k]), { c, surf: THREAD, lift: 1.6 }); },
    grin: () => { blob(half(1, 0.12, 0.72), MOUTH, 1.6); blob(half(0.8, 0.09, 0.2, -0.02), TEETH, 2.6); },
    shout: () => { blob(half(1, 0.22, 0.95), MOUTH, 1.6); blob(half(0.78, 0.13, 0.16, 0.02), TEETH, 2.6); blob(ellipse(0, -0.58, 0.52, 0.27), TONGUE, 2.6); },
  })[type]();
  if (fang && type !== 'frown') for (const s of [-1, 1]) blob([[-0.17, 0.02], [0, 0.05], [0.17, 0.02], [0.1, -0.2], [0, -0.42], [-0.1, -0.2]].map(([a, b]) => [a + s * (type === 'cat' ? 0.62 : 0.55), b - (type === 'cat' ? 0.22 : 0)]), TEETH, 2.8);
}

function addFace(out, skin, { eyes, brows, cheeks, nose, nostrils, mouth }) {
  for (const s of [-1, 1]) {
    if (cheeks) fill(out, skin, ellipse(s * cheeks.x, cheeks.y, cheeks.r * 1.15, cheeks.r * 0.8, 22), { c: cheeks.color });
    addEye(out, skin, eyes, s);
    if (brows) ribbon(out, skin, [-1, 0, 1].map((t) => [s * (eyes.x + t * brows.w), brows.y - t * brows.tilt * brows.w + (1 - t * t) * 0.012, t ? brows.thick * 0.55 : brows.thick]), { c: brows.color, lift: 1.8 });
    if (nostrils) fill(out, skin, ellipse(s * nostrils.x, nostrils.y, nostrils.r, nostrils.r * 1.3, 20), { c: nostrils.color, lift: 1.4 });
  }
  if (nose) fill(out, skin, circle(24, (a) => [Math.cos(a) * nose.r * 1.25 * (1 - 0.22 * Math.max(0, -Math.sin(a))), nose.y + Math.sin(a) * nose.r * 0.85 * (nose.tall ?? 1)]), { c: nose.color, surf: THREAD, lift: 1.4, dome: { x: 0, y: nose.y, rx: nose.r * 1.3, ry: nose.r * (nose.tall ?? 1), h: 0.022 } });
  addMouth(out, skin, mouth);
}

const cache = new Map();
/** 종마다 하나만 만들어 나눠 쓰는 geometry. close는 가챠·도감처럼 크게 볼 때 쓰는 촘촘한 판. */
export function plushGeometry(species, close = false) {
  const key = species.id + close;
  if (cache.has(key)) return cache.get(key);
  const out = new Builder(), all = species.parts.map((q, order) => ({ ...compile(q), order }));
  for (const c of all) addPart(out, c, all, close ? 2 : 1);
  const skin = skinOf(all.filter((c) => !c.part.hard));
  addPatches(out, skin, species.patches);
  addFace(out, skin, species.face);
  for (const { part } of all) if (part.vein) { // 잎맥
    const at = (t) => [0, 1].map((i) => part.a[i] + (part.b[i] - part.a[i]) * t);
    stitches(out, skin, [at(0.5), at(0.92)], part.vein, false);
  }
  // 등 솔기와 천 라벨
  if (species.seam !== false) stitches(out, skin, [[0, 0.36], [0, -0.52]], rgb(species.tint, 0.45), false, -1);
  const [lx, ly] = species.label ?? [0.2, -0.42];
  fill(out, skin, SHAPES.square().map(([a, b]) => [lx + a * 0.085, ly + b * 0.055]), { c: '#ffffff', side: -1, lift: 2 });
  ribbon(out, skin, [-0.045, 0, 0.045].map((d) => [lx + d, ly, 0.014]), { c: '#3a1b4d', side: -1, lift: 3 });
  const g = out.build();
  cache.set(key, g);
  return g;
}
/** GLB가 와서 더 쓰지 않는 코드 모양을 치운다. */
export function dropShape(id) { for (const key of [`${id}false`, `${id}true`]) { cache.get(key)?.dispose(); cache.delete(key); } }
/** 지금 그릴 모양이 있는가. 추가 몬스터는 코드 모양이 없어 GLB가 와야 그린다. */
export const hasShape = (species) => !!(species.parts || dollModels.get(species.id)?.parts);

const N = 256, wrap = (v) => Math.floor(v) & (N - 1);
/** 이어 붙는 높이 지도 → 기울기(rg)와 높이(b). */
function heightTexture(draw) {
  const h = new Float32Array(N * N), px = new Uint8Array(N * N * 4), at = (x, y) => h[wrap(y) * N + wrap(x)];
  let seed = 7;
  draw(() => (seed = (seed * 16807) % 2147483647) / 2147483647, (x, y, v) => { const i = wrap(y) * N + wrap(x); h[i] = Math.max(h[i], v); });
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) px.set([127.5 + (at(x - 1, y) - at(x + 1, y)) * 110, 127.5 + (at(x, y - 1) - at(x, y + 1)) * 110, at(x, y) * 255, 255], (y * N + x) * 4);
  const t = new THREE.DataTexture(px, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
/** 누운 털 가닥: 펠트 결, 그리고 껍질을 안 쓰는 기기의 털 결. */
const lyingHair = () => heightTexture((rand, put) => {
  for (let i = 0; i < 5200; i++) {
    let x = rand() * N, y = rand() * N, a = rand() * 6.28;
    const bend = (rand() - 0.5) * 0.5, tall = 0.4 + rand() * 0.6;
    for (let k = 0; k < 9; k++) {
      const v = tall * Math.sin(((k + 0.5) / 9) * Math.PI);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) put(x + dx, y + dy, v * (dx || dy ? 0.6 : 1));
      x += Math.cos(a); y += Math.sin(a); a += bend;
    }
  }
});
/** 선 털 가닥을 위에서 본 점들. 껍질마다 이 높이보다 낮은 곳만 남긴다. */
const standingHair = () => heightTexture((rand, put) => {
  const n = 56; // 고르게 심되 조금씩 흩는다
  for (let i = 0; i < n * n; i++) {
    const x = ((i % n) + rand() * 1.8) * (N / n), y = (Math.floor(i / n) + rand() * 1.8) * (N / n), tall = 0.45 + rand() * 0.55;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) put(x + dx, y + dy, tall * Math.max(0, 1 - Math.hypot(dx, dy) / 3.4));
  }
});

/** 집게가 겨눈 자리: 인형·바닥 재질에 직접 그려 굴곡을 따라간다. uAim = x, z, 표면 높이, 배율 */
export const aimSpot = { uAim: { value: new THREE.Vector4() }, uAimOn: { value: 0 } };
export function withAim(shader) {
  Object.assign(shader.uniforms, aimSpot);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uAim; uniform float uAimOn; varying vec3 vWorld;')
    .replace('#include <opaque_fragment>', `float ad = distance(vWorld.xz, uAim.xy) / uAim.w, aOn = uAimOn * smoothstep(uAim.z - 1.1 * uAim.w, uAim.z - 0.5 * uAim.w, vWorld.y);
outgoingLight *= 1.0 - 0.42 * aOn * (1.0 - smoothstep(0.1, 0.62, ad));
outgoingLight = mix(outgoingLight, vec3(1.0), aOn * (1.0 - smoothstep(0.075, 0.085, abs(ad - 0.5))) * 0.9);
outgoingLight = mix(outgoingLight, vec3(0.87, 0.06, 0.03), aOn * max(1.0 - smoothstep(0.038, 0.048, abs(ad - 0.5)), 1.0 - smoothstep(0.05, 0.06, ad)));
#include <opaque_fragment>`);
}

const VARY = 'varying vec4 vSurf; varying vec3 vObj; varying vec3 vObjN;';
/** 물체 좌표에서 세 방향으로 비춰 섞는다(이음매 없음). */
const TRIPLANAR = `uniform sampler2D uFabric; uniform mat3 normalMatrix; ${VARY}
vec3 tw; vec3 bumpOf(sampler2D map, vec3 q, out float height) {
  vec3 fx = texture2D(map, q.zy).xyz, fy = texture2D(map, q.xz).xyz, fz = texture2D(map, q.xy).xyz;
  height = fx.z * tw.x + fy.z * tw.y + fz.z * tw.z;
  return vec3(0.0, fx.y - 0.5, fx.x - 0.5) * tw.x + vec3(fy.x - 0.5, 0.0, fy.y - 0.5) * tw.y + vec3(fz.xy - 0.5, 0.0) * tw.z;
}
void weigh() { tw = pow(abs(normalize(vObjN)), vec3(6.0)); tw /= tw.x + tw.y + tw.z; }
// 손으로 쓸린 자국: 넓고 옅은 얼룩
float brushed(vec3 p) { return sin(p.x * 7.0 + 2.0 * sin(p.y * 5.0 + p.z * 3.0)) * sin(p.y * 6.0 + 1.7 * sin(p.z * 6.0)) * 0.5 + 0.5 * sin(p.z * 11.0 + p.x * 5.0) * sin(p.y * 13.0); }`;
const RIM = `float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.5);`;

/** 모든 인형이 나눠 쓰는 재질 둘. body: 바탕 천, fur: 바탕을 조금씩 키운 껍질 여러 겹에 털끝만 남긴 것. */
export function plushSkins() {
  const lying = { value: lyingHair() }, standing = { value: standingHair() }, uRoot = { value: 1 };
  const body = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, metalness: 0, sheen: 1, sheenRoughness: 0.5, sheenColor: 0xffffff, envMapIntensity: 0.8 });
  body.onBeforeCompile = (s) => {
    withAim(s);
    Object.assign(s.uniforms, { uFabric: lying, uRoot });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aSurf; ${VARY}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf; vObj = position; vObjN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uRoot;\n${TRIPLANAR}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
weigh();
float pile, kind = vSurf.z, isFur = step(kind, 0.5), isFelt = step(abs(kind - 1.0), 0.5), isSewn = step(abs(kind - 2.0), 0.5), isSatin = step(2.5, kind);
vec3 bump = bumpOf(uFabric, vObj * 2.3, pile);
diffuseColor.rgb *= 1.0 + isFur * (0.14 * (pile - 0.45) + 0.05 * brushed(vObj)) * uRoot + isFelt * 0.35 * (pile - 0.45);
diffuseColor.rgb *= mix(1.0, 0.9, isFur * (1.0 - uRoot));
// 자수: 촘촘히 나란한 실. 땀마다 조금씩 어긋난다
float stitch = vObj.y * 105.0 + vObj.x * 22.0, jog = floor(vObj.x * 15.0 + 0.5 * sin(vObj.y * 40.0));
stitch += fract(sin(jog * 12.9) * 437.5) * 0.9;
float near = isSewn * (1.0 - smoothstep(0.25, 0.7, fwidth(vObj.y * 105.0 + vObj.x * 22.0))), thread = fract(stitch) * 2.0 - 1.0;
diffuseColor.rgb *= 1.0 - near * 0.42 * thread * thread;
diffuseColor.rgb += near * 0.05 * (1.0 - thread * thread);
// 새틴: 비스듬한 능직
float twill = (vObj.x + vObj.y + vObj.z * 0.7) * 95.0, weave = isSatin * (1.0 - smoothstep(0.25, 0.7, fwidth(twill)));
diffuseColor.rgb *= 1.0 - weave * 0.1 * (0.5 + 0.5 * sin(twill * 6.2832));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.y;')
      .replace('#include <normal_fragment_maps>', `float soft;
vec3 crumple = bumpOf(uFabric, vObj * 0.16 + 0.3, soft) * 1.1; // 솜 넣은 천의 잔주름
normal = normalize(normal + normalMatrix * (bump * (0.8 * isFur * uRoot + 0.9 * isFelt) + crumple * (isSatin + 0.4 * isFelt) + vec3(0.12, 0.6, 0.0) * thread * near));`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vSurf.w;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
material.sheenColor = mix(diffuseColor.rgb, vec3(1.0), 0.3) * (0.6 * isFur * uRoot + 0.35 * isFelt + 0.3 * isSatin);`);
  };
  const shells = (layers, lod, root, bend, uLayers = { value: layers }, skin) => {
    // 게임 안은 MSAA에 맡겨 털끝을 부드럽게 흩뜨린다
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 0.9, alphaToCoverage: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendEquationAlpha: THREE.MaxEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor }); // 화면 알파는 1로 남겨 뒤 배경색이 새지 않게
    if (skin) { m.vertexColors = !!skin.vertexColors; m.map = skin.map; m.color.copy(skin.color); } // GLB: 바탕 그림의 색을 그대로 물들인 털
    m.userData.uLayers = uLayers;
    m.onBeforeCompile = (s) => {
      withAim(s);
      Object.assign(s.uniforms, { uFabric: standing, uLayers: m.userData.uLayers });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aSurf; uniform float uLayers; varying float vTip; ${VARY}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vSurf = aSurf; vObj = position; vObjN = normal; vTip = (float(gl_InstanceID) + 1.0) / uLayers;
// 결: 끝으로 갈수록 아래로 눕는다
transformed = aSurf.z > 0.5 ? vec3(0.0) : position + (normalize(normal + vec3(0.25 * sin(position.y * 9.0), -0.75, 0.0) * vTip * vTip) * vTip * ${FUR} * aSurf.x);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vTip;\n${TRIPLANAR}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
weigh();
float strand; vec3 bump = bumpOf(uFabric, vObj * vec3(1.0, 0.38, 1.0) * ${lod}, strand); // 세로로 늘여 점이 아니라 가닥으로
float far = smoothstep(0.45, 1.6, min(length(dFdx(vObj)), length(dFdy(vObj))) * ${(56 * lod).toFixed(1)}); // 멀면 털끝 명암을 줄여 자글거리지 않게
diffuseColor.rgb *= mix(mix(${root.toFixed(2)}, 1.04, vTip), 1.0, far) * (1.0 + 0.045 * brushed(vObj));
diffuseColor.rgb *= 1.0 - 0.2 * smoothstep(0.45, 1.0, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b))); // 흰 털이 하얗게 날아가지 않게
diffuseColor.a = clamp(mix(strand + 0.22 - vTip * 0.95, (0.6 - vTip) * 4.0, far) + 0.5, 0.0, 1.0);
diffuseColor.a = clamp((diffuseColor.a - 0.5) / max(fwidth(diffuseColor.a), 0.001) + 0.5, 0.0, 1.0); // three 기본식은 알파가 고른 곳에서 0/0이 되어 털이 뚫린다
if (${skin ? 'vSurf.x < 0.04 || ' : ''}diffuseColor.a <= 0.0) discard;`) // GLB: 털 길이가 0에 닿는 가장자리에서 바탕과 겹쳐 깜빡이지 않게
        .replace('#include <normal_fragment_maps>', `normal = normalize(normal + normalMatrix * bump * ${bend} * (1.0 - far));`)
        .replace('#include <emissivemap_fragment>', `${RIM}\ntotalEmissiveRadiance += mix(diffuseColor.rgb, vec3(1.0), 0.15) * rim * 0.22;`);
    };
    m.customProgramCacheKey = () => `shell${lod}${!!skin}`;
    return m;
  };
  const near = [26, 2.7, 0.9, 0.16], far = [8, 0.8, 0.76, 0.4], fur = shells(...far), furClose = shells(...near), dyed = new Map(); // 게임 거리에서는 굵은 털 뭉치, 크게 볼 때는 가는 털
  return {
    body, fur, furClose,
    /** GLB 재질 그대로, 조준 표시만 더한다. */
    cloth(material) { if (material.onBeforeCompile !== withAim) { material.onBeforeCompile = withAim; material.needsUpdate = true; } return material; },
    /** GLB 재질 색으로 물들인 털. 겹 수는 다른 인형과 함께 움직인다. */
    furOn(material, close) {
      if (!dyed.has(material)) {
        const both = { true: shells(...near, furClose.userData.uLayers, material), false: shells(...far, fur.userData.uLayers, material) };
        both.false.visible = fur.visible;
        dyed.set(material, both);
        material.addEventListener('dispose', () => { both.true.dispose(); both.false.dispose(); dyed.delete(material); });
      }
      return dyed.get(material)[close];
    },
    /** 게임 안 털 겹 수. 0이면 껍질 없이 바탕 결만 쓴다. */
    set layers(n) { fur.userData.uLayers.value = Math.max(1, n); fur.visible = n > 0; for (const m of dyed.values()) m.false.visible = n > 0; uRoot.value = n > 0 ? 0 : 1; for (const [key, g] of coats) if (!key.endsWith('true')) g.instanceCount = Math.max(1, n); },
    get layers() { return fur.visible ? fur.userData.uLayers.value : 0; },
  };
}

const coats = new Map();
/** 인형 하나: 바탕 메시 + 털 껍질. close는 크게 볼 때 쓰는 촘촘한 판.
 *  코드 모양과 GLB 모양이 갈리는 곳은 여기 하나다(models.js의 dollModels에 있으면 GLB). model: 가챠의 확대용 모델처럼 따로 받은 것. */
export function plushMesh(species, skins, close = false, model = dollModels.get(species.id)?.parts) {
  const parts = model ?? [{ geometry: plushGeometry(species, close), fur: true }], doll = new THREE.Group();
  for (const { geometry, material, fur } of parts) {
    const mesh = new THREE.Mesh(geometry, material ? skins.cloth(material) : skins.body);
    mesh.castShadow = mesh.receiveShadow = true; doll.add(mesh);
    if (fur) doll.add(coatOf(geometry, material, skins, close));
  }
  return doll;
}
function coatOf(base, material, skins, close) {
  const key = base.uuid + close;
  let coat = coats.get(key);
  if (!coat) {
    const long = base.attributes._fur; // GLB의 털 길이. 없으면 어디나 같은 털
    if (!base.attributes.aSurf) {
      const surf = new Float32Array(base.attributes.position.count * 4);
      for (let i = 0; i < surf.length; i += 4) { surf[i] = long ? THREE.MathUtils.clamp(long.getX(i / 4), 0, 1) : 1; surf[i + 1] = 1; }
      base.setAttribute('aSurf', new THREE.BufferAttribute(surf, 4));
    }
    coat = new THREE.InstancedBufferGeometry();
    coat.index = long ? furryIndex(base) : base.index; Object.assign(coat.attributes, base.attributes);
    if (!base.boundingSphere) base.computeBoundingSphere();
    coat.boundingSphere = base.boundingSphere;
    coat.instanceCount = close ? skins.furClose.userData.uLayers.value : Math.max(1, skins.layers);
    coats.set(key, coat);
    base.addEventListener('dispose', () => { coat.dispose(); coats.delete(key); });
  }
  const fur = new THREE.Mesh(coat, material ? skins.furOn(material, close) : close ? skins.furClose : skins.fur);
  fur.receiveShadow = true; fur.layers.set(FUR_LAYER);
  return fur;
}
/** 털이 있는 삼각형만. 자수·장식까지 겹겹이 그리지 않는다. */
function furryIndex({ index, attributes: { position, aSurf } }) {
  const keep = [], at = (i) => (index ? index.getX(i) : i);
  for (let i = 0; i < (index ?? position).count; i += 3) { const t = [at(i), at(i + 1), at(i + 2)]; if (t.some((v) => aSurf.getX(v) > 0)) keep.push(...t); }
  return new THREE.BufferAttribute(new Uint32Array(keep), 1);
}
/** 인형 전체를 재질 하나로 칠한다(가챠 실루엣). null이면 원래 재질로. */
export function paintDoll(doll, material) {
  for (const m of doll.children) {
    if (m.layers.isEnabled(FUR_LAYER)) m.visible = !material;
    else { m.userData.own ??= m.material; m.material = material ?? m.userData.own; }
  }
}
export const FUR_LAYER = 2; // 작은 창 카메라는 이 레이어를 꺼서 털을 건너뛴다
