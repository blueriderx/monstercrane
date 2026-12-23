// 메시 → 집게가 닿는 모양(공·캡슐 1~16개) 자동 맞춤. three·DOM 없이 숫자만 다룬다(test.mjs 가 node 에서 검사).
// 1) 세 방향에서 본 실루엣이 겹치는 칸을 속이 찬 칸으로 본다(구멍 난 메시에도 견딘다).
// 2) 덮이지 않은 곳 중 가장 깊은 자리에 안쪽 공을 놓기를 되풀이하고, 이어진 두 공은 캡슐로 합친다.
// 3) 개수를 주지 않으면 겹침(IoU)이 거의 최고인 가장 적은 개수를 고른다.

const AXES = [[1, 2, 0], [0, 2, 1], [0, 1, 2]]; // [u, v, 쏘는 축]

/** tris: 삼각형마다 9개 숫자(인형 좌표). */
export function solidVoxels(tris, grid = 28) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], tris[i + k]); hi[k] = Math.max(hi[k], tris[i + k]); }
  const h = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / grid || 0.01;
  const n = [0, 1, 2].map((k) => Math.max(1, Math.ceil((hi[k] - lo[k]) / h)));
  const at = (x, y, z) => x + n[0] * (y + n[1] * z);
  const center = (k, i) => lo[k] + (i + 0.5) * h;
  const count = new Uint8Array(n[0] * n[1] * n[2]);
  for (const [u, v, w] of AXES) {
    const span = new Float64Array(n[u] * n[v] * 2).fill(NaN); // 칸마다 [min, max]
    for (let t = 0; t < tris.length; t += 9) {
      const P = [0, 3, 6].map((o) => [tris[t + o], tris[t + o + 1], tris[t + o + 2]]);
      const [au, av, aw] = [P[0][u], P[0][v], P[0][w]], [bu, bv, bw] = [P[1][u], P[1][v], P[1][w]], [cu, cv, cw] = [P[2][u], P[2][v], P[2][w]];
      const det = (bv - cv) * (au - cu) + (cu - bu) * (av - cv);
      if (Math.abs(det) < 1e-12) continue;
      const i0 = Math.max(0, Math.floor((Math.min(au, bu, cu) - lo[u]) / h - 0.5)), i1 = Math.min(n[u] - 1, Math.ceil((Math.max(au, bu, cu) - lo[u]) / h - 0.5));
      const j0 = Math.max(0, Math.floor((Math.min(av, bv, cv) - lo[v]) / h - 0.5)), j1 = Math.min(n[v] - 1, Math.ceil((Math.max(av, bv, cv) - lo[v]) / h - 0.5));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const pu = center(u, i), pv = center(v, j);
        const l1 = ((bv - cv) * (pu - cu) + (cu - bu) * (pv - cv)) / det, l2 = ((cv - av) * (pu - cu) + (au - cu) * (pv - cv)) / det, l3 = 1 - l1 - l2;
        if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
        const d = l1 * aw + l2 * bw + l3 * cw, c = (i + n[u] * j) * 2;
        if (!(span[c] <= d)) span[c] = d;
        if (!(span[c + 1] >= d)) span[c + 1] = d;
      }
    }
    for (let i = 0; i < n[u]; i++) for (let j = 0; j < n[v]; j++) {
      const c = (i + n[u] * j) * 2;
      if (Number.isNaN(span[c])) continue;
      for (let k = 0; k < n[w]; k++) {
        const pw = center(w, k);
        if (pw < span[c] - h / 2 || pw > span[c + 1] + h / 2) continue;
        const q = []; q[u] = i; q[v] = j; q[w] = k;
        count[at(q[0], q[1], q[2])]++;
      }
    }
  }
  const points = [];
  for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) if (count[at(x, y, z)] === 3) points.push([center(0, x), center(1, y), center(2, z)]);
  return { points, h, lo, n, solid: count };
}

const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/** 점과 모양 사이 거리(안쪽이면 0 이하). */
export function inside(q, p) {
  if (q.type === 'ball') return Math.sqrt(d2(p, q.p)) - q.r;
  const ab = q.b.map((x, k) => x - q.a[k]), ap = p.map((x, k) => x - q.a[k]);
  const t = Math.max(0, Math.min(1, (ab[0] * ap[0] + ab[1] * ap[1] + ab[2] * ap[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1)));
  return Math.sqrt(d2(p, q.a.map((x, k) => x + ab[k] * t))) - q.r;
}

/** 모양 목록이 속 찬 칸과 얼마나 겹치는지(0~1). */
export function overlap(shapes, vox) {
  const { lo, h, n, solid } = vox;
  let both = 0, any = 0;
  for (let z = -2; z < n[2] + 2; z++) for (let y = -2; y < n[1] + 2; y++) for (let x = -2; x < n[0] + 2; x++) {
    const inGrid = x >= 0 && y >= 0 && z >= 0 && x < n[0] && y < n[1] && z < n[2];
    const s = inGrid && solid[x + n[0] * (y + n[1] * z)] === 3;
    const p = [lo[0] + (x + 0.5) * h, lo[1] + (y + 0.5) * h, lo[2] + (z + 0.5) * h];
    const u = shapes.some((q) => inside(q, p) <= 0);
    if (s && u) both++;
    if (s || u) any++;
  }
  return any ? both / any : 0;
}

const round = (v) => Math.round(v * 1000) / 1000;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** data.js 의 LIMITS.collider 안으로 넣고 소수 셋째 자리로 자른다. */
function tidy(q, L) {
  const P = (v) => v.map((x) => round(clamp(x, L.p.min, L.p.max)));
  const r = round(clamp(q.r, L.r.min, L.r.max));
  return q.type === 'ball' ? { type: 'ball', p: P(q.p), r } : { type: 'capsule', a: P(q.a), b: P(q.b), r };
}

/** 속 찬 칸마다 가장 가까운 빈 칸까지 거리. */
function depth(vox) {
  const { n, solid, lo, h } = vox, idx = (x, y, z) => x + n[0] * (y + n[1] * z);
  const full = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < n[0] && y < n[1] && z < n[2] && solid[idx(x, y, z)] === 3;
  const cells = [], edge = [];
  for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) {
    if (!full(x, y, z)) continue;
    cells.push([x, y, z]);
    if (!full(x + 1, y, z) || !full(x - 1, y, z) || !full(x, y + 1, z) || !full(x, y - 1, z) || !full(x, y, z + 1) || !full(x, y, z - 1)) edge.push([x, y, z]);
  }
  return cells.map(([x, y, z]) => {
    let best = Infinity;
    for (const e of edge) { const d = (e[0] - x) ** 2 + (e[1] - y) ** 2 + (e[2] - z) ** 2; if (d < best) best = d; }
    return { p: [lo[0] + (x + 0.5) * h, lo[1] + (y + 0.5) * h, lo[2] + (z + 0.5) * h], r: (Math.sqrt(best) + 0.75) * h };
  });
}

/** 덮이지 않은 곳에서 가장 깊은 칸에 안쪽 공을 놓기를 되풀이한다. */
function greedyBalls(cells, max) {
  const balls = [], free = cells.slice();
  while (balls.length < max && free.length) {
    let best = free[0];
    for (const c of free) if (c.r > best.r) best = c;
    balls.push({ type: 'ball', p: best.p, r: best.r });
    for (let i = free.length - 1; i >= 0; i--) if (inside(balls.at(-1), free[i].p) <= 0) free.splice(i, 1);
    if (free.length < cells.length * 0.01) break;
  }
  return balls;
}

/** 이웃한 두 공 사이가 속까지 차 있으면 하나의 캡슐로 바꿔 개수를 아낀다. */
function mergeCapsules(shapes, vox) {
  const score = (list) => overlap(list, vox);
  let cur = shapes, base = score(cur);
  for (let tries = 0; tries < 6; tries++) {
    let done = false;
    for (let i = 0; i < cur.length && !done; i++) for (let j = i + 1; j < cur.length && !done; j++) {
      const A = cur[i], B = cur[j];
      if (A.type !== 'ball' || B.type !== 'ball') continue;
      const r = Math.min(A.r, B.r), dist = Math.sqrt(d2(A.p, B.p));
      if (Math.max(A.r, B.r) > 1.4 * r || dist < 0.6 * r || dist > A.r + B.r + vox.h) continue;
      const cap = { type: 'capsule', a: A.p, b: B.p, r: (A.r + B.r) / 2 };
      const next = cur.filter((_, k) => k !== i && k !== j).concat(cap), s = score(next);
      if (s >= base - 0.004) { cur = next; base = s; done = true; }
    }
    if (!done) break;
  }
  return cur;
}

/** count: 숫자면 그 개수까지, 없으면 자동. limits: data.js 의 LIMITS.collider */
export function fitColliders(tris, limits, { count, grid = 28 } = {}) {
  const vox = solidVoxels(tris, grid);
  if (!vox.points.length) throw new Error('속이 찬 부분을 찾지 못했어요');
  const cells = depth(vox), max = Math.min(limits.count.max, count ?? limits.count.max);
  const balls = greedyBalls(cells, max);
  let pick = balls;
  if (!count) { // 앞에서부터 몇 개면 충분한지
    const scores = balls.map((_, k) => overlap(balls.slice(0, k + 1), vox)), best = Math.max(...scores);
    pick = balls.slice(0, scores.findIndex((s) => s >= best - 0.02) + 1);
  }
  // 안쪽 공은 겉보다 조금 작다. 반지름을 함께 늘려 가장 잘 겹치는 배율을 고른다
  const merged = mergeCapsules(pick, vox);
  let best = { score: -1 };
  for (const f of [1, 1.04, 1.08, 1.12, 1.16, 1.2, 1.25]) {
    const shapes = merged.map((q) => tidy({ ...q, r: q.r * f }, limits)), score = overlap(shapes, vox);
    if (score > best.score) best = { colliders: shapes, score };
  }
  return best;
}
