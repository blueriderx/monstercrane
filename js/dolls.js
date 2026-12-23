// 기본 몬스터의 모양. 그림(plush.js)과 충돌체(아래 colliders)가 같은 부품 목록에서 나온다.
// 이름·속성·설명·등장 비중은 data/monsters.json에 있다. 게임은 둘을 합친 data.js의 MONSTERS를 쓴다.
// 좌표: 얼굴 +z, 위 +y, 배율 1일 때 키 약 1.6.
//
// parts: ball(타원체) · cone(양 끝 굵기가 다른 캡슐) · box/cyl(모서리 둥근 상자/z축 원통) · crystal(각기둥 결정)
//   felt: 털 없는 펠트 · solo: 이웃과 매끈하게 섞지 않고 덧댄 천처럼 얹는다 · hard: 털 없는 새틴 천 · k: 이웃과 섞이는 폭 · soft: 충돌체 없음(작은 장식) · firm: 충돌체를 이 비율 길이까지만(끝은 눌리는 솜) · chain: 한 덩어리로 꿰맨 묶음
// patches: 표면에 덧댄 천 · face: 표면에 붙는 자수 얼굴. 좌표는 정면에서 본 x, y.
const ball = (color, p, r, o) => ({ kind: 'ball', color, p, r: Array.isArray(r) ? r : [r, r, r], ...o });
const cone = (color, a, b, ra, rb, o) => ({ kind: 'cone', color, a, b, ra, rb, ...o });
const box = (color, p, r, round, o) => ({ kind: 'box', color, p, r, round, ...o });
const cyl = (color, p, r, h, round, o) => ({ kind: 'cyl', color, p, r: [r, r, h], round, ...o });
const crystal = (color, a, b, ra, o) => ({ kind: 'crystal', color, a, b, ra, rb: ra * 0.45, solo: 1, hard: 1, ...o });
const flip = (v) => v && [-v[0], v[1], v[2]];
const pair = (q) => [q, { ...q, p: flip(q.p), a: flip(q.a), b: flip(q.b), rot: q.rot && [q.rot[0], -q.rot[1], -q.rot[2]] }];
const ring = (n, fn) => Array.from({ length: n }, (_, i) => fn((i / n) * Math.PI * 2, i));
const SOFT = { soft: 1 }, HARD = { hard: 1 };

// ── 새 10종의 도우미: 솜 넣은 덩어리를 k 좁게 이어, 부위마다 눌린 봉제선이 생기게 한다 ──
const STUFFED = 0.055;
const sewn = (parts) => parts.flat().map((q) => ({ k: STUFFED, ...q }));
/** 굽은 꼬리·귀·뿔: 점 [x, y, z, 굵기]를 차례로 잇는다. 색이 모자라면 마지막 색을 이어 쓴다. 한 덩어리라 마디에는 봉제선이 없다. */
let chains = 0;
const chain = (colors, pts, o) => { const id = ++chains; return pts.slice(1).map((b, i) => cone(colors[Math.min(i, colors.length - 1)], pts[i].slice(0, 3), b.slice(0, 3), pts[i][3], b[3], { chain: id, ...o, soft: o?.soft || i >= o?.loose })); }; // loose번째 마디부터는 충돌 없음
const chainPair = (colors, pts, o) => [...chain(colors, pts, o), ...chain(colors, pts.map(([x, y, z, r]) => [-x, y, z, r]), o)];
/** 선 네발: 가슴에서 엉덩이로 비스듬히 뻗어 정면에서도 옆구리와 꼬리가 보인다. */
function standing(color, foot, { chest, hip, rc, rh, leg, floor = -0.74, wide = 0.2 }) {
  const dx = hip[0] - chest[0], dz = hip[2] - chest[2], n = Math.hypot(dx, dz), side = [-dz / n, dx / n];
  return [cone(color, chest, hip, rc, rh), ...[[chest, rc], [hip, rh]].flatMap(([[x, y, z], r]) => [-1, 1].flatMap((s) => {
    const X = x + side[0] * s * wide, Z = z + side[1] * s * wide, mid = (y + floor) / 2 - 0.05;
    return [cone(color, [X, y - r * 0.25, Z], [X, mid, Z], leg * 1.3, leg, SOFT), cone(foot, [X, mid - 0.04, Z], [X, floor, Z + 0.05], leg * 0.98, leg * 1.2, { k: 0.03 })];
  }))];
}
/** 강아지처럼 앉은 네발: 서양배 몸통, 도톰한 허벅지, 가지런한 앞발. */
const sitting = (color, foot) => [
  cone(color, [0, -0.46, -0.12], [0, -0.18, 0], 0.37, 0.25),
  ...pair(ball(color, [0.29, -0.52, 0.02], [0.18, 0.23, 0.27])),
  ...pair(ball(foot, [0.33, -0.74, 0.24], [0.14, 0.1, 0.2])),
  ...pair(cone(color, [0.13, -0.26, 0.16], [0.13, -0.6, 0.25], 0.115, 0.1)),
  ...pair(ball(foot, [0.13, -0.73, 0.31], [0.125, 0.105, 0.155])),
];
const PLAIN = { patches: [], seam: false, label: [0, 0.2] };

export const SPECIES = [
  { // 불씨 뿔 아기 염소
    id: 'tteukkeum', tint: '#d9502f', ink: '#b83a1c', ...PLAIN,
    parts: sewn([
      standing('#e2593a', '#4b2731', { chest: [-0.02, -0.33, 0.02], hip: [0.27, -0.36, -0.36], rc: 0.27, rh: 0.29, leg: 0.105 }),
      ball('#ffe6c4', [-0.02, -0.28, 0.17], [0.2, 0.22, 0.16]),
      ball('#e2593a', [0, 0.16, 0.16], [0.44, 0.4, 0.37]),
      ball('#ffe6c4', [0, 0, 0.43], [0.23, 0.17, 0.17]),
      cone('#ffe6c4', [0, -0.15, 0.46], [0, -0.34, 0.42], 0.1, 0.035),
      chainPair(['#e2593a'], [[0.36, 0.14, 0.08, 0.1], [0.56, 0.06, 0.08, 0.12], [0.76, -0.06, 0.06, 0.04]], { flat: 0.5 }),
      chainPair(['#4b2731', '#4b2731', '#ff8a1f', '#ffd84a'], [[0.18, 0.44, 0.08, 0.15], [0.27, 0.66, 0.02, 0.145], [0.4, 0.82, -0.05, 0.125], [0.58, 0.9, -0.1, 0.095], [0.72, 0.82, -0.12, 0.035]], HARD),
      cone('#ffe6c4', [0.42, -0.24, -0.58], [0.54, 0, -0.68], 0.12, 0.05),
    ]),
    face: { eyes: { tall: 1, x: 0.215, y: 0.17, r: 0.125, iris: '#ff9a2e', shape: [0.95, 1.05], cut: 0.15, tilt: 0.2 }, nose: { y: 0.05, r: 0.042, color: '#4b2731' }, mouth: { type: 'cat', y: -0.05, w: 0.06 } },
  },
  { // 외뿔 아기 고래
    id: 'cheombeong', tint: '#2b86bd', ink: '#1c6296', ...PLAIN,
    parts: sewn([
      ball('#2f93cb', [0, -0.12, 0.02], [0.55, 0.46, 0.5]),
      ball('#f4f7ee', [0, -0.3, 0.14], [0.46, 0.33, 0.44]),
      chain(['#2f93cb'], [[0.12, -0.2, -0.3, 0.3], [0.42, -0.14, -0.48, 0.19], [0.62, 0.1, -0.48, 0.12]]),
      cone('#1f6da8', [0.6, 0.12, -0.48], [0.42, 0.46, -0.46], 0.09, 0.15, { flat: 0.45 }),
      cone('#1f6da8', [0.62, 0.12, -0.48], [0.86, 0.36, -0.44], 0.09, 0.15, { flat: 0.45 }),
      pair(cone('#1f6da8', [0.46, -0.32, 0.12], [0.74, -0.52, 0.24], 0.1, 0.14, { flat: 0.45 })),
      // 비틀린 뿔: 두 색 천을 번갈아 감았다
      chain(['#ffb38f', '#ff7c5c', '#ffb38f', '#ff7c5c', '#ffb38f'], [[0, 0.28, 0.2, 0.17], [0, 0.42, 0.25, 0.145], [0, 0.56, 0.3, 0.12], [0, 0.7, 0.34, 0.09], [0, 0.82, 0.37, 0.065], [0, 0.94, 0.4, 0.025]], HARD),
    ]),
    face: { eyes: { tall: 1, x: 0.3, y: 0.03, r: 0.1, iris: '#37c0d8', shape: [1, 1], pupil: [0.66, 0.66] }, mouth: { type: 'open', y: -0.09, w: 0.09 } },
  },
  { // 잎사귀 귀 코알라
    id: 'kkubeok', tint: '#a9c765', ink: '#2b7f42', ...PLAIN,
    parts: sewn([
      cone('#cfe08d', [0, -0.5, -0.05], [0, -0.22, -0.02], 0.4, 0.27),
      ball('#fdf8dc', [0, -0.42, 0.18], [0.28, 0.29, 0.22]),
      ball('#cfe08d', [0, 0.16, 0.06], [0.46, 0.39, 0.38]),
      chainPair(['#3a9a4c'], [[0.34, 0.34, 0, 0.12], [0.58, 0.48, -0.02, 0.25], [0.88, 0.66, -0.06, 0.04]], { flat: 0.4 }),
      pair(cone('#9ad765', [0.5, 0.43, 0.1], [0.72, 0.56, 0.075], 0.14, 0.07, { flat: 0.35, solo: 1, soft: 1, hard: 1 })),
      pair(cone('#cfe08d', [0.32, -0.22, 0.06], [0.27, -0.42, 0.33], 0.14, 0.115)),
      pair(ball('#cfe08d', [0.33, -0.64, 0.2], [0.18, 0.18, 0.19])),
      pair(ball('#3a9a4c', [0.34, -0.63, 0.35], [0.115, 0.125, 0.06], { solo: 1, soft: 1, hard: 1 })),
    ]),
    face: { eyes: { tall: 1, x: 0.24, y: 0.16, r: 0.12, iris: '#4fae4a', shape: [0.95, 1], pupil: [0.55, 0.6], cut: 0.29, tilt: -0.2 }, nose: { y: 0.08, r: 0.08, tall: 1.55, color: '#4a3a33' }, mouth: { type: 'smile', y: -0.1, w: 0.06 } },
  },
  { // 부푼 지그재그 꼬리 담비
    id: 'jjareureu', tint: '#b83259', ink: '#a62a50', ...PLAIN,
    parts: sewn([
      standing('#c93c64', '#5a1f3d', { chest: [-0.05, -0.42, 0.1], hip: [0.4, -0.46, -0.4], rc: 0.21, rh: 0.23, leg: 0.095, wide: 0.17 }),
      cone('#c93c64', [-0.04, -0.4, 0.1], [0, -0.02, 0.1], 0.21, 0.2),
      ball('#fff0dc', [-0.02, -0.26, 0.22], [0.16, 0.26, 0.12]),
      ball('#c93c64', [0, 0.2, 0.12], [0.4, 0.31, 0.34]),
      ball('#fff0dc', [0, 0.05, 0.42], [0.2, 0.13, 0.23]),
      pair(ball('#c93c64', [0.33, 0.43, 0.02], [0.13, 0.13, 0.08])),
      pair(ball('#5a1f3d', [0.34, 0.43, 0.09], [0.075, 0.075, 0.05], { solo: 1, soft: 1, hard: 1 })),
      chain(['#c93c64', '#c93c64', '#c93c64', '#ffe9b0'], [[0.4, -0.34, -0.48, 0.13], [0.74, -0.14, -0.46, 0.18], [0.5, 0.14, -0.44, 0.21], [0.8, 0.42, -0.42, 0.2], [0.62, 0.72, -0.4, 0.1]], { k: 0.03 }),
    ]),
    face: { eyes: { tall: 1, x: 0.21, y: 0.22, r: 0.12, iris: '#ffc21f', shape: [1, 0.95], pupil: [0.4, 0.6], cut: 0.2, tilt: 0.36 }, nose: { y: 0.11, r: 0.046, color: '#5a1f3d' }, mouth: { type: 'open', y: 0.03, w: 0.075, fang: 1 } },
  },
  { // 꼬리 끝과 등에 얼음이 맺힌 눈표범 새끼
    id: 'kkongbeom', heft: 1.4, tint: '#a9b6df', ink: '#4f5fae', ...PLAIN,
    parts: sewn([
      sitting('#cfdaf5', '#5f6db3'),
      ball('#f6f8ff', [0, -0.26, 0.15], [0.2, 0.22, 0.15]),
      ball('#cfdaf5', [0, 0.16, 0.12], [0.45, 0.39, 0.37]),
      ball('#f6f8ff', [0, 0.0, 0.41], [0.19, 0.115, 0.12]),
      pair(cone('#5f6db3', [0.27, 0.4, 0.06], [0.42, 0.72, 0.02], 0.17, 0.04, { flat: 0.55 })),
      pair(cone('#ffc9d4', [0.29, 0.44, 0.15], [0.38, 0.61, 0.09], 0.085, 0.03, { flat: 0.5, solo: 1, soft: 1, hard: 1 })),
      // 펠트로 만든 짧고 도톰한 얼음: 등줄기 둘, 꼬리 끝 한 송이
      cone('#7fd3ea', [0, 0.02, -0.22], [0, 0.12, -0.46], 0.15, 0.05, { felt: 1, solo: 1 }),
      cone('#7fd3ea', [0, -0.22, -0.34], [0, -0.14, -0.6], 0.16, 0.05, { felt: 1, solo: 1 }),
      chain(['#cfdaf5', '#cfdaf5', '#5f6db3'], [[-0.1, -0.62, -0.36, 0.13], [-0.46, -0.64, -0.34, 0.14], [-0.7, -0.44, -0.22, 0.145], [-0.72, -0.2, -0.16, 0.12]]),
      cone('#7fd3ea', [-0.72, -0.14, -0.15], [-0.74, 0.24, -0.12], 0.15, 0.05, { felt: 1, solo: 1 }),
      cone('#a9e6f3', [-0.74, -0.14, -0.13], [-0.98, 0.1, -0.08], 0.12, 0.045, { felt: 1, solo: 1, soft: 1 }),
      cone('#a9e6f3', [-0.7, -0.14, -0.13], [-0.52, 0.08, -0.04], 0.11, 0.045, { felt: 1, solo: 1, soft: 1 }),
    ]),
    patches: [{ color: '#5f6db3', at: [0, 0.43], r: [0.045, 0.07] }, { color: '#5f6db3', at: [0.14, 0.4], r: [0.035, 0.052] }, { color: '#5f6db3', at: [-0.14, 0.4], r: [0.035, 0.052] }],
    face: { eyes: { tall: 1, x: 0.22, y: 0.16, r: 0.12, iris: '#3fb9e0', shape: [1, 1.06], pupil: [0.24, 0.74], cut: 0.1, tilt: 0.14 }, nose: { y: 0.06, r: 0.042, color: '#5f6db3' }, mouth: { type: 'cat', y: -0.01, w: 0.055 } },
  },
  { // 조약돌 등 개구리
    id: 'kkureukdol', tint: '#d1943f', ink: '#8a5a22', ...PLAIN,
    parts: sewn([
      ball('#e3a850', [0, -0.34, -0.12], [0.5, 0.38, 0.44]),
      ball('#e3a850', [0, 0, 0.12], [0.55, 0.34, 0.39]),
      ball('#fff0cf', [0, -0.29, 0.22], [0.42, 0.28, 0.31]),
      pair(ball('#e3a850', [0.3, 0.28, 0.14], [0.2, 0.2, 0.19])),
      ball('#737f96', [0.02, 0.28, -0.28], [0.32, 0.25, 0.27], { solo: 1, hard: 1 }),
      ball('#9aa5ba', [0.06, 0.59, -0.26], [0.21, 0.16, 0.19], { solo: 1, hard: 1 }),
      ball('#9aa5ba', [0.4, 0.08, -0.34], [0.21, 0.18, 0.2], { solo: 1, hard: 1 }),
      ball('#565f77', [-0.37, 0.06, -0.34], [0.22, 0.18, 0.2], { solo: 1, hard: 1 }),
      pair(ball('#e3a850', [0.5, -0.44, -0.1], [0.2, 0.27, 0.29])),
      pair(ball('#b8742c', [0.54, -0.71, 0.16], [0.19, 0.095, 0.24])),
      pair(cone('#e3a850', [0.27, -0.42, 0.26], [0.24, -0.62, 0.4], 0.12, 0.1)),
      pair(ball('#b8742c', [0.24, -0.72, 0.46], [0.15, 0.09, 0.16])),
    ]),
    face: { eyes: { tall: 1, x: 0.3, y: 0.3, r: 0.13, iris: '#d0701c', shape: [1.08, 0.92], pupil: [0.72, 0.34], cut: 0.16 }, nostrils: { x: 0.05, y: 0.12, r: 0.014, color: '#8a5a22' }, mouth: { type: 'wide', y: -0.02, w: 0.27 } },
  },
  { // 소용돌이 귀로 떠다니는 토끼
    id: 'sallang', tint: '#5fc4b4', ink: '#17777c', ...PLAIN,
    parts: sewn([
      ball('#93e3d3', [0, 0.06, 0.1], [0.44, 0.39, 0.38]),
      chain(['#93e3d3', '#93e3d3', '#ffffff'], [[0, -0.28, 0, 0.29], [0.05, -0.52, -0.06, 0.21], [0.24, -0.72, -0.16, 0.14], [0.48, -0.66, -0.22, 0.04]]),
      ball('#ffffff', [0, -0.32, 0.15], [0.2, 0.2, 0.16]),
      ball('#ffffff', [0, -0.06, 0.4], [0.19, 0.13, 0.12]),
      pair(cone('#93e3d3', [0.22, -0.26, 0.14], [0.38, -0.36, 0.28], 0.1, 0.095)),
      chainPair(['#93e3d3', '#93e3d3', '#93e3d3', '#93e3d3', '#2f9fa6'], [[0.15, 0.36, 0.04, 0.115], [0.24, 0.68, 0.02, 0.135], [0.46, 0.92, 0, 0.14], [0.76, 0.9, -0.02, 0.135], [0.9, 0.66, -0.02, 0.12], [0.76, 0.46, 0, 0.1], [0.56, 0.52, 0.02, 0.085], [0.58, 0.68, 0.03, 0.05]], { flat: 0.6, k: 0.015, loose: 4 }), // 말린 안쪽까지 단단하면 집게 발에 고리처럼 걸린다
    ]),
    face: { eyes: { tall: 1, x: 0.22, y: 0.08, r: 0.135, iris: '#ef7f8d', shape: [0.74, 1.12], lash: 1, tilt: 0.2 }, nose: { y: -0.02, r: 0.03, color: '#ef7f8d' }, mouth: { type: 'cat', y: -0.075, w: 0.05 } },
  },
  { // 나팔 귀 아기 코끼리
    id: 'ppuuri', tint: '#7f60c4', ink: '#6243ab', ...PLAIN,
    parts: sewn([
      sitting('#9778dc', '#9778dc'),
      ball('#e6dbff', [0, -0.42, 0.13], [0.22, 0.24, 0.17]),
      ball('#9778dc', [0, 0.18, 0.04], [0.44, 0.4, 0.37]),
      chain(['#9778dc'], [[0, 0.06, 0.34, 0.15], [0, -0.13, 0.5, 0.125], [0, -0.17, 0.68, 0.11], [0, 0.02, 0.8, 0.115]]),
      ball('#ffc93d', [0, 0.1, 0.83], [0.1, 0.05, 0.09], { solo: 1, soft: 1, hard: 1 }),
      // 나팔 귀: 가늘게 나와 앞으로 벌어진다
      pair(cone('#9778dc', [0.34, 0.26, -0.06], [0.54, 0.34, -0.02], 0.12, 0.17)),
      pair(ball('#9778dc', [0.63, 0.37, 0.03], [0.33, 0.33, 0.11], { rot: [-0.1, 0.45, 0] })),
      pair(ball('#ffc93d', [0.66, 0.375, 0.1], [0.24, 0.24, 0.08], { rot: [-0.1, 0.45, 0], solo: 1, soft: 1, hard: 1 })),
      pair(ball('#e6dbff', [0.33, -0.74, 0.4], [0.09, 0.07, 0.05], { solo: 1, soft: 1, hard: 1 })),
    ]),
    face: { eyes: { tall: 1, x: 0.23, y: 0.19, r: 0.088, iris: '#ffc93d', shape: [1, 1.05], pupil: [0.7, 0.7] }, mouth: { type: 'corners', y: -0.06, w: 0.16 } },
  },
  { // 초승달 껍질 달팽이
    id: 'choseungpaeng', heft: 1.6, tint: '#39458f', ink: '#343c8c', ...PLAIN, label: [0, -0.1],
    parts: sewn([
      chain(['#4552ab'], [[-0.1, -0.68, -0.5, 0.07], [-0.02, -0.6, -0.16, 0.22], [0, -0.56, 0.12, 0.27], [0, -0.3, 0.16, 0.24], [0, -0.02, 0.12, 0.24]]),
      ball('#cdd3ff', [0, -0.46, 0.27], [0.21, 0.3, 0.16]),
      ball('#4552ab', [0, 0.2, 0.16], [0.42, 0.37, 0.36]),
      chainPair(['#4552ab'], [[0.17, 0.48, 0.12, 0.085], [0.27, 0.74, 0.1, 0.07]]),
      pair(ball('#ffd54a', [0.3, 0.84, 0.1], 0.13, { solo: 1, hard: 1 })),
      // 초승달 껍질과 그 안의 어두운 달
      ball('#8f8ae0', [0.2, 0.0, -0.34], [0.46, 0.46, 0.18]),
      chain(['#ffd54a'], Array.from({ length: 13 }, (_, i) => { const a = -2.3 + (i / 12) * 4.1; return [0.2 + Math.cos(a) * 0.52, Math.sin(a) * 0.52, -0.34, 0.03 + 0.16 * Math.sin((i / 12) * Math.PI)]; }), HARD),
    ]),
    face: { eyes: { tall: 1, x: 0.215, y: 0.2, r: 0.135, iris: '#ffd54a', shape: [1.02, 0.98], pupil: [0.34, 0.42], cut: 0.17, tilt: 0.05 }, mouth: { type: 'cat', y: 0.02, w: 0.055 } },
  },
  { // 별 뿔 사슴
    id: 'byeolrok', tint: '#dcb076', ink: '#a8541f', ...PLAIN,
    parts: sewn([
      standing('#f9dca8', '#e8745a', { chest: [-0.02, -0.28, 0.04], hip: [0.27, -0.32, -0.34], rc: 0.24, rh: 0.27, leg: 0.095, wide: 0.16, floor: -0.78 }),
      ball('#ffffff', [-0.02, -0.22, 0.19], [0.18, 0.22, 0.14]),
      ball('#f9dca8', [0, 0.19, 0.16], [0.42, 0.38, 0.36]),
      ball('#ffffff', [0, 0.04, 0.42], [0.2, 0.15, 0.15]),
      chainPair(['#f9dca8', '#e8745a'], [[0.32, 0.26, 0.04, 0.09], [0.56, 0.32, 0, 0.15], [0.84, 0.36, -0.04, 0.035]], { flat: 0.5 }),
      chainPair(['#c9862f'], [[0.15, 0.5, 0.08, 0.07], [0.27, 0.78, 0.02, 0.06]], HARD),
      pair(ball('#ffd54a', [0.3, 0.92, 0.02], [0.13, 0.13, 0.085], { hard: 1, chain: 'star' })),
      ...[0, 1, 2, 3, 4].map((i) => { const a = (i / 5) * Math.PI * 2 - 0.15; return pair(cone('#ffd54a', [0.3 + Math.sin(a) * 0.07, 0.92 + Math.cos(a) * 0.07, 0.02], [0.3 + Math.sin(a) * 0.23, 0.92 + Math.cos(a) * 0.23, 0.02], 0.1, 0.03, { hard: 1, flat: 0.75, soft: i % 2, chain: 'star' })); }),
      cone('#ffffff', [0.38, -0.18, -0.56], [0.5, 0.06, -0.66], 0.13, 0.05),
    ]),
    patches: [{ color: '#ffd54a', at: [0, 0.44], r: [0.08, 0.08], shape: 'star', lift: 1 }],
    face: { eyes: { tall: 1, x: 0.21, y: 0.19, r: 0.14, iris: '#d9822b', shape: [0.9, 1.05], pupil: [0.62, 0.68], lash: 1, tilt: 0.25 }, nose: { y: 0.1, r: 0.04, color: '#e8745a' }, mouth: { type: 'smile', y: 0, w: 0.045 } },
  },
  // ── 처음 10종 ──
  {
    id: 'morak', tint: '#cf4a2c', ink: '#b83a1c',
    parts: [
      ball('#c94a2d', [0, -0.34, 0], [0.47, 0.4, 0.42]),
      ball('#c94a2d', [0, 0.12, 0], [0.5, 0.4, 0.43]),
      ...pair(cone('#c94a2d', [0.36, -0.22, 0.12], [0.5, -0.36, 0.28], 0.13, 0.12)),
      ...pair(ball('#6d2b26', [0.25, -0.68, 0.14], [0.19, 0.13, 0.25])),
      // 크게 휜 뿔
      ...pair(cone('#f4dfb4', [0.36, 0.24, 0.02], [0.64, 0.36, 0.06], 0.16, 0.13, HARD)),
      ...pair(cone('#f4dfb4', [0.64, 0.36, 0.06], [0.72, 0.62, 0.14], 0.13, 0.09, HARD)),
      ...pair(cone('#d9a866', [0.72, 0.62, 0.14], [0.63, 0.82, 0.22], 0.09, 0.03, HARD)),
      // 굴뚝 연기
      ball('#cfcad6', [0, 0.52, -0.03], [0.2, 0.13, 0.19], { solo: 1 }),
      ball('#f3f0f5', [-0.17, 0.67, 0], [0.17, 0.15, 0.16], { solo: 1 }),
      ball('#f3f0f5', [0.16, 0.7, -0.04], [0.19, 0.17, 0.18], { solo: 1 }),
      ball('#ffffff', [-0.02, 0.86, -0.02], [0.18, 0.16, 0.17], { solo: 1 }),
      ball('#ffffff', [0.17, 1.0, -0.02], 0.09, { solo: 1, soft: 1 }),
    ],
    patches: [
      { color: '#48201f', at: [0, -0.38], r: [0.27, 0.2], shape: 'arch', stitch: '#f4dfb4' },
      { color: '#ff8a1f', at: [0, -0.4], r: [0.18, 0.155], shape: 'flame', lift: 2 },
      { color: '#ffe05a', at: [0, -0.44], r: [0.09, 0.09], shape: 'flame', lift: 3 },
    ],
    face: { eyes: { x: 0.19, y: 0.13, r: 0.09, iris: '#ff8a1f', lid: 0.3, tilt: 0.45 }, brows: { y: 0.27, tilt: -0.5, w: 0.1, color: '#5b2320', thick: 0.026 }, mouth: { type: 'frown', y: -0.05, w: 0.09, fang: 1 }, cheeks: { x: 0.33, y: 0.0, r: 0.055, color: '#ff8b5c' } },
  },
  {
    id: 'pongma', tint: '#3166c4', ink: '#2458b0',
    parts: [
      ball('#3166c4', [0, -0.4, -0.03], [0.44, 0.35, 0.4]),
      ball('#3166c4', [0, 0.14, -0.04], [0.47, 0.38, 0.38]),
      ball('#8cc7f2', [0, -0.01, 0.28], [0.47, 0.25, 0.28]),
      ...pair(ball('#3166c4', [0.38, 0.44, -0.05], [0.13, 0.13, 0.08])),
      ...pair(cone('#3166c4', [0.34, -0.3, 0.1], [0.48, -0.42, 0.28], 0.14, 0.13)),
      ...pair(ball('#1f4691', [0.27, -0.68, 0.2], [0.19, 0.13, 0.24])),
      // 물줄기: 가운데 기둥과 양옆으로 튀는 물방울
      cone('#7fdcf5', [0, 0.44, -0.05], [0, 0.78, -0.05], 0.13, 0.075, HARD),
      ...pair(cone('#7fdcf5', [0.03, 0.62, -0.05], [0.24, 0.84, -0.05], 0.07, 0.06, HARD)),
      ...pair(cone('#7fdcf5', [0.24, 0.84, -0.05], [0.42, 0.8, -0.05], 0.06, 0.05, HARD)),
      ...pair(cone('#d8f8ff', [0.5, 0.58, -0.05], [0.47, 0.78, -0.05], 0.115, 0.035, { candy: 1, ...HARD })),
      cone('#d8f8ff', [0, 0.92, -0.05], [0, 1.13, -0.05], 0.13, 0.035, { candy: 1, ...HARD }),
      cone('#1f4691', [0, -0.4, -0.38], [0, -0.26, -0.6], 0.07, 0.06, SOFT),
    ],
    patches: [
      { color: '#e6f5fd', at: [0, -0.46], r: [0.27, 0.2], stitch: '#8cc7f2' },
      { color: '#8cc7f2', at: [0, -0.46], r: [0.17, 0.05], shape: 'wave', lift: 2 },
    ],
    face: { eyes: { x: 0.2, y: 0.32, r: 0.085, iris: '#46b1ee', lid: 0.5, lidColor: '#3166c4' }, nostrils: { x: 0.15, y: 0.1, r: 0.04, color: '#2a5fae' }, mouth: { type: 'yawn', y: -0.11, w: 0.12 }, cheeks: { x: 0.36, y: 0.0, r: 0.06, color: '#ff8f8a' } },
  },
  {
    id: 'pusil', label: [-0.2, -0.46], tint: '#3d9a4b', ink: '#2b7f42',
    parts: [
      cone('#8d5d3e', [0, -0.52, -0.04], [0, -0.26, -0.03], 0.35, 0.27),
      ball('#e4f0b4', [0, 0.17, 0.06], [0.42, 0.37, 0.34]),
      ...ring(11, (a, i) => cone(i % 2 ? '#2b7f42' : '#7cc142', [Math.sin(a) * 0.28, 0.17 + Math.cos(a) * 0.25, -0.05], [Math.sin(a) * (i % 2 ? 0.72 : 0.78), 0.17 + Math.cos(a) * (i % 2 ? 0.66 : 0.72), -0.16], 0.2, 0.03, { flat: 0.42, vein: i % 2 ? '#7cc142' : '#2b7f42' })),
      ...pair(cone('#8d5d3e', [0.24, -0.34, 0.08], [0.36, -0.46, 0.26], 0.12, 0.115)),
      ...pair(ball('#6b4330', [0.21, -0.74, 0.14], [0.17, 0.12, 0.23])),
      cone('#8d5d3e', [0, -0.56, -0.32], [0.06, -0.36, -0.56], 0.07, 0.055),
      cone('#7cc142', [0.06, -0.36, -0.56], [0.1, -0.06, -0.62], 0.14, 0.03, { flat: 0.55 }),
    ],
    patches: [{ color: '#f1e3c0', at: [0, -0.48], r: [0.19, 0.18], stitch: '#8d5d3e' }],
    face: { eyes: { x: 0.18, y: 0.19, r: 0.095, iris: '#58a83e' }, brows: { y: 0.36, tilt: 0.35, w: 0.06, color: '#6f8f3a', thick: 0.02 }, nose: { y: 0.1, r: 0.045, color: '#6b4330' }, mouth: { type: 'cat', y: 0.035, w: 0.08 }, cheeks: { x: 0.29, y: 0.06, r: 0.06, color: '#f58a6c' } },
  },
  {
    id: 'beontteuk', tint: '#d8407f', ink: '#b32a66',
    parts: [
      cone('#d63a7c', [0, -0.5, 0], [0, -0.26, 0], 0.36, 0.3),
      ball('#d63a7c', [0, 0.14, 0], [0.49, 0.38, 0.4]),
      ...pair(cyl('#2a2b60', [0.5, 0.16, -0.02], 0.25, 0.075, 0.06, { rot: [0, Math.PI / 2, 0] })),
      ...pair(cyl('#ffd93a', [0.57, 0.16, -0.02], 0.14, 0.05, 0.04, { rot: [0, Math.PI / 2, 0], solo: 1, soft: 1 })),
      // 번개 뿔
      cone('#ffd32a', [-0.04, 0.4, 0], [0.2, 0.72, 0], 0.17, 0.11, { flat: 0.62, k: 0.03 }),
      cone('#ffd32a', [0.2, 0.72, 0], [-0.13, 0.78, 0], 0.11, 0.1, { flat: 0.62, k: 0.03 }),
      cone('#ffd32a', [-0.13, 0.78, 0], [0.1, 1.12, 0], 0.1, 0.025, { flat: 0.62, k: 0.03 }),
      ...pair(cone('#d63a7c', [0.28, -0.3, 0.06], [0.44, -0.38, 0.24], 0.125, 0.11)),
      ...pair(ball('#ffd32a', [0.47, -0.4, 0.27], 0.12)),
      ...pair(ball('#2a2b60', [0.22, -0.74, 0.13], [0.18, 0.13, 0.24])),
    ],
    patches: [
      { color: '#ffe9f1', at: [0, -0.46], r: [0.22, 0.21], stitch: '#d63a7c' },
      { color: '#2a2b60', at: [0, -0.46], r: [0.12, 0.15], shape: 'bolt', lift: 2 },
    ],
    face: { eyes: { x: 0.19, y: 0.16, r: 0.1, iris: '#ffc81f', wink: 1 }, brows: { y: 0.34, tilt: 0.15, w: 0.075, color: '#2a2b60', thick: 0.022 }, mouth: { type: 'grin', y: -0.03, w: 0.15 }, cheeks: { x: 0.33, y: 0.03, r: 0.05, color: '#ff8fb8' } },
  },
  {
    id: 'seorideung', tint: '#9d86d8', ink: '#6d57b4',
    parts: [
      ball('#a68fe2', [0, -0.26, -0.16], [0.47, 0.35, 0.5]),
      ball('#a68fe2', [0, 0.0, 0.34], [0.43, 0.37, 0.34]),
      ball('#ece5fc', [0, -0.11, 0.55], [0.25, 0.17, 0.17]),
      ...pair(cone('#6d57b4', [0.33, 0.2, 0.26], [0.55, -0.16, 0.3], 0.1, 0.15, { flat: 0.5, k: 0.05 })), // 처진 귀
      ...pair(ball('#6d57b4', [0.3, -0.56, 0.2], [0.16, 0.17, 0.19])),
      ...pair(ball('#6d57b4', [0.3, -0.56, -0.42], [0.16, 0.17, 0.19])),
      cone('#a68fe2', [0, -0.28, -0.6], [0, -0.12, -0.82], 0.15, 0.06),
      crystal('#49c9e8', [0, 0.0, -0.18], [0, 0.98, -0.3], 0.23),
      ...pair(crystal('#86e2f5', [0.16, 0.0, -0.1], [0.5, 0.66, -0.12], 0.18)),
      crystal('#c9f6fc', [-0.06, 0.05, 0.0], [-0.14, 0.62, 0.1], 0.13),
      ...pair(crystal('#c9f6fc', [0.13, -0.05, -0.42], [0.32, 0.48, -0.66], 0.16)),
    ],
    patches: [],
    face: { eyes: { x: 0.2, y: 0.07, r: 0.09, iris: '#3fc2e6', lid: 0.36, lash: 1 }, nose: { y: -0.05, r: 0.042, color: '#5a4699' }, mouth: { type: 'smirk', y: -0.14, w: 0.075 }, cheeks: { x: 0.33, y: -0.06, r: 0.055, color: '#f59ac4' } },
  },
  {
    id: 'doltap', tint: '#7b7f8c', ink: '#6a5a48',
    parts: [
      ball('#5f6778', [0, -0.47, 0], [0.62, 0.31, 0.5]),
      ball('#dcc9a6', [0, 0.02, 0], [0.5, 0.31, 0.42]),
      ball('#b9674a', [0.03, 0.46, 0], [0.34, 0.2, 0.3]),
      ball('#7d8494', [-0.02, 0.73, 0], [0.2, 0.13, 0.18]),
      // 새싹
      cone('#4d9444', [-0.02, 0.82, 0], [0.02, 0.98, 0], 0.035, 0.03, SOFT),
      cone('#83c74f', [0.02, 0.97, 0], [0.24, 1.08, 0], 0.05, 0.08, { flat: 0.45 }),
      cone('#83c74f', [0.02, 0.97, 0], [-0.17, 1.06, 0], 0.045, 0.065, { flat: 0.45 }),
      ...pair(ball('#8f97a8', [0.58, -0.12, 0.12], [0.17, 0.14, 0.16])),
      ...pair(ball('#434a5a', [0.29, -0.74, 0.18], [0.2, 0.11, 0.23])),
    ],
    patches: [
      { color: '#5d9c4d', at: [0.3, -0.36], r: [0.15, 0.09], shape: 'moss', stitch: '#83c74f' },
      { color: '#737c8f', at: [-0.28, -0.5], r: [0.07, 0.05] },
      { color: '#737c8f', at: [-0.12, -0.6], r: [0.045, 0.03] },
      { color: '#cf8060', at: [-0.12, 0.49], r: [0.05, 0.03] },
      { color: '#cf8060', at: [0.16, 0.45], r: [0.065, 0.04] },
    ],
    face: { eyes: { x: 0.19, y: 0.06, r: 0.085, closed: 1 }, brows: { y: 0.19, tilt: 0.3, w: 0.05, color: '#8c7450', thick: 0.022 }, mouth: { type: 'smile', y: -0.07, w: 0.06 }, cheeks: { x: 0.33, y: -0.03, r: 0.06, color: '#ef8b6d' } },
  },
  {
    id: 'yeondal', label: [0, -0.2], seam: false, tint: '#2f9fcf', ink: '#17719c',
    parts: [
      box('#fdfdf9', [0, 0.16, 0], [0.46, 0.46, 0.2], 0.17, { rot: [0, 0, Math.PI / 4] }),
      // 옆구리 펄럭이
      ...pair(cone('#2fa3da', [0.55, 0.18, -0.02], [0.84, 0.42, -0.12], 0.09, 0.14, { flat: 0.5 })),
      ...pair(cone('#8fd6f3', [0.55, 0.13, -0.02], [0.85, 0.1, -0.12], 0.08, 0.12, { flat: 0.5 })),
      // 꼬리
      cone('#ff6a55', [0, -0.42, 0], [0.16, -0.62, -0.03], 0.12, 0.085),
      cone('#ff6a55', [0.16, -0.62, -0.03], [-0.08, -0.82, -0.08], 0.085, 0.075),
      cone('#ff6a55', [-0.08, -0.82, -0.08], [0.1, -1.0, -0.1], 0.075, 0.05),
      cone('#ffcf3f', [0.18, -0.6, -0.02], [0.4, -0.52, -0.02], 0.045, 0.1, { flat: 0.55 }),
      cone('#ffcf3f', [0.12, -0.62, -0.02], [-0.08, -0.5, 0.03], 0.045, 0.1, { flat: 0.55, soft: 1 }),
      cone('#2fa3da', [0.1, -0.98, -0.1], [0.3, -0.94, -0.1], 0.04, 0.09, { flat: 0.55 }),
      cone('#2fa3da', [0.1, -0.98, -0.1], [-0.08, -1.06, -0.1], 0.04, 0.09, { flat: 0.55 }),
    ],
    patches: [
      { color: '#ff6a55', at: [0, 0.56], r: [0.17, 0.17], shape: 'diamond', stitch: '#ffffff' },
      { color: '#2fa3da', at: [0.4, 0.16], r: [0.17, 0.17], shape: 'diamond', stitch: '#ffffff' },
      { color: '#2fa3da', at: [-0.4, 0.16], r: [0.17, 0.17], shape: 'diamond', stitch: '#ffffff' },
      { color: '#ffcf3f', at: [0, -0.24], r: [0.17, 0.17], shape: 'diamond', stitch: '#ffffff' },
      { color: '#ff6a55', at: [0, 0.16], r: [0.24, 0.24], shape: 'diamond', side: -1, stitch: '#ffffff' },
    ],
    face: { eyes: { x: 0.14, y: 0.23, r: 0.095, iris: '#2fa3da', wide: 1 }, brows: { y: 0.4, tilt: 0.3, w: 0.045, color: '#2d5f86', thick: 0.018 }, mouth: { type: 'oh', y: 0.04, w: 0.05 }, cheeks: { x: 0.2, y: 0.08, r: 0.04, color: '#ff9f90' } },
  },
  {
    id: 'dungdung', tint: '#1f7f74', ink: '#16776d',
    parts: [
      cyl('#16776d', [0, -0.08, 0], 0.6, 0.34, 0.12),
      cyl('#fff4dc', [0, -0.08, 0.3], 0.49, 0.1, 0.08, { solo: 1, soft: 1 }),
      cyl('#fff4dc', [0, -0.08, -0.3], 0.49, 0.1, 0.08, { solo: 1, soft: 1 }),
      ...ring(10, (a) => ball('#ffc93d', [Math.sin(a) * 0.6, -0.08 + Math.cos(a) * 0.6, 0], [0.075, 0.075, 0.075], { solo: 1, soft: 1, hard: 1 })),
      // 북채 뿔
      ...pair(cone('#a9683a', [0.26, 0.4, 0], [0.5, 0.84, 0], 0.075, 0.065, HARD)),
      ...pair(ball('#fff4dc', [0.53, 0.9, 0], [0.18, 0.2, 0.18])),
      ...pair(cone('#e0503a', [0.52, -0.18, 0.1], [0.7, -0.34, 0.26], 0.11, 0.14)),
      ...pair(ball('#e0503a', [0.27, -0.74, 0.12], [0.2, 0.13, 0.27])),
    ],
    patches: [
      { color: '#e0503a', at: [0.0, -0.08], r: [0.24, 0.24], shape: 'swirl', side: -1 },
      { color: '#2a5fb4', at: [0.0, -0.08], r: [-0.24, -0.24], shape: 'swirl', side: -1 },
    ],
    face: { eyes: { x: 0.19, y: 0.07, r: 0.1, iris: '#16776d' }, brows: { y: 0.24, tilt: 0.25, w: 0.07, color: '#16776d', thick: 0.026 }, mouth: { type: 'shout', y: -0.17, w: 0.17 }, cheeks: { x: 0.34, y: -0.08, r: 0.065, color: '#ff8a70' } },
  },
  {
    id: 'bojagwi', tint: '#4a4aa8', ink: '#3d409c',
    parts: [
      ball('#3d409c', [0, 0.14, 0], [0.47, 0.42, 0.43]),
      cone('#3d409c', [0, 0.0, 0], [0, -0.38, 0], 0.41, 0.42),
      ...ring(10, (a, i) => cone(i % 2 ? '#8b80de' : '#3d409c', [Math.sin(a) * 0.32, -0.34, Math.cos(a) * 0.32], [Math.sin(a) * 0.54, -0.7 + (i % 2) * 0.05, Math.cos(a) * 0.54], 0.17, 0.12)),
      // 보자기 매듭
      ...pair(cone('#3d409c', [0.05, 0.56, -0.02], [0.44, 0.74, -0.06], 0.09, 0.17, { flat: 0.5 })),
      ...pair(cone('#f27f9d', [0.2, 0.64, 0.05], [0.43, 0.74, 0.0], 0.05, 0.12, { flat: 0.4, solo: 1, soft: 1 })),
      ball('#8b80de', [0, 0.57, 0], [0.14, 0.12, 0.14]),
      // 초승달
      ...Array.from({ length: 7 }, (_, i) => {
        const at = (k) => { const t = 0.7 + (k / 7) * 4.1; return [0.02 + Math.cos(t) * 0.2, 0.95 + Math.sin(t) * 0.2, 0]; };
        const thick = (k) => 0.02 + 0.075 * Math.sin((k / 7) * Math.PI);
        return cone('#ffd54a', at(i), at(i + 1), thick(i), thick(i + 1), { metal: 1, hard: 1, k: 0.02, soft: i % 2 });
      }),
    ],
    patches: [
      { color: '#62c9b3', at: [0.2, -0.33], r: [0.14, 0.14], shape: 'square', stitch: '#ffffff' },
      { color: '#f27f9d', at: [-0.22, -0.26], r: [0.12, 0.12], shape: 'square', stitch: '#ffffff' },
      { color: '#ffd54a', at: [0, 0.4], r: [0.07, 0.07], shape: 'star', lift: 1 },
      { color: '#62c9b3', at: [-0.1, -0.05], r: [0.16, 0.16], shape: 'square', side: -1, stitch: '#ffffff' },
    ],
    face: { eyes: { x: 0.18, y: 0.12, r: 0.115, iris: '#ffd54a', glow: 1 }, mouth: { type: 'cat', y: -0.05, w: 0.055, color: '#ffe9a8' }, cheeks: { x: 0.33, y: 0.0, r: 0.055, color: '#b06fe0' } },
  },
  {
    id: 'tokbyeol', label: [0.14, -0.47], seam: false, heft: 2.5, tint: '#f0a37e', ink: '#b34a5f',
    parts: [
      ball('#ffd9b8', [0, 0.05, 0], [0.48, 0.45, 0.44]),
      ball('#ffd9b8', [0, -0.42, 0], [0.34, 0.29, 0.31]),
      // 별사탕 돌기: 얼굴과 배는 비운다
      ...Array.from({ length: 26 }, (_, i) => {
        const y = 1 - ((i + 0.5) / 26) * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996 + 0.9;
        return [Math.cos(a) * r, y, Math.sin(a) * r];
      }).filter(([, y, z]) => !(z > 0.42 && y < 0.78 && y > -0.95) && y > -0.8).map(([x, y, z], i) =>
        cone(['#ffffff', '#ff86a6', '#7fd6f5', '#ffd54a'][i % 4], [x * 0.36, 0.05 + y * 0.34, z * 0.34], [x * 0.68, 0.05 + y * 0.66, z * 0.65], 0.16, 0.07, { candy: 1, hard: 1, firm: 0.45 })),
      ...pair(ball('#e8745a', [0.2, -0.66, 0.14], [0.18, 0.12, 0.23])),
      ...pair(cone('#e8745a', [0.34, -0.26, 0.14], [0.5, -0.2, 0.32], 0.1, 0.105)),
      // 별똥 꼬리
      cone('#ffd54a', [0, -0.25, -0.4], [0, -0.02, -0.86], 0.12, 0.03, { metal: 1, hard: 1 }),
    ],
    patches: [{ color: '#ffd54a', at: [0, -0.4], r: [0.14, 0.14], shape: 'star', lift: 2 }],
    face: { eyes: { x: 0.18, y: 0.12, r: 0.115, iris: '#ff7fa0', star: 1 }, mouth: { type: 'grin', y: -0.05, w: 0.08 }, cheeks: { x: 0.31, y: 0.0, r: 0.06, color: '#ff8790' } },
  },
];

/** 부품 목록 → 충돌체 목록(배율 1). {type:'ball',p,r} | {type:'capsule',a,b,r} | {type:'cyl'|'box',p,r,round,rot} */
export function colliders({ parts, colliders: given }) {
  if (given) return given; // 추가한 모델은 data/monsters.json에 적힌 것을 쓴다
  return parts.filter((q) => !q.soft).map((q) => {
    if (q.kind === 'cone' || q.kind === 'crystal') return { type: 'capsule', a: q.a, b: q.firm ? q.a.map((v, i) => v + (q.b[i] - v) * q.firm) : q.b, r: ((q.ra + q.rb) / 2) * (q.flat ? (1 + q.flat) / 2 : 1) };
    if (q.kind !== 'ball') return { type: q.kind, p: q.p, r: q.r, round: q.round, rot: q.rot };
    // 타원체는 가장 긴 축을 따라 눕힌 캡슐
    const long = q.r.indexOf(Math.max(...q.r)), rest = q.r.filter((_, i) => i !== long), r = (rest[0] + rest[1]) / 2, half = q.r[long] - r;
    if (half < 0.03) return { type: 'ball', p: q.p, r };
    const at = (sign) => q.p.map((v, i) => v + (i === long ? sign * half : 0));
    return { type: 'capsule', a: at(-1), b: at(1), r };
  });
}

/** Blender 모델이 아직 없는 기본 몬스터. 없는 파일을 찾지 않게 적어 둔다. 파일과 어긋나면 node test/sim.mjs rules가 알린다. */
export const NO_MODEL = new Set([
  'tteukkeum', 'cheombeong', 'kkubeok', 'jjareureu', 'kkureukdol', 'sallang', 'ppuuri', 'choseungpaeng', 'byeolrok',
  'morak', 'pongma', 'pusil', 'beontteuk', 'seorideung', 'doltap', 'yeondal', 'dungdung', 'bojagwi', 'tokbyeol',
]);
