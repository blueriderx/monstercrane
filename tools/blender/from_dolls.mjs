// js/dolls.js 의 한 종(parts·patches·face)을 Blender 종 파일 초안으로 바꾼다. 초안일 뿐: 조각 묶기·이름·결정 모양은 사람이 다듬는다.
//   node tools/blender/from_dolls.mjs <id>            → 표준 출력
//   node tools/blender/from_dolls.mjs <id> --write    → tools/blender/<id>.py (이미 있으면 멈춘다)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPECIES } from '../../js/dolls.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const [id, flag] = process.argv.slice(2);
const sp = SPECIES.find((s) => s.id === id);
if (!sp) { console.error(`종 없음: ${id}. 있는 것: ${SPECIES.map((s) => s.id).join(' ')}`); process.exit(1); }

const n = (v) => +v.toFixed(3);
const v3 = (v) => `(${v.map(n).join(', ')})`;
const sub = (a, b) => a.map((x, i) => x - b[i]);
const len = (v) => Math.hypot(...v);
const MOUTHS = { cat: 'cat', smile: 'smile', grin: 'smile', wide: 'smile', corners: 'smile', smirk: 'smile', open: 'open', oh: 'open', yawn: 'open', shout: 'open', frown: 'pout' };

const panels = [], hard = [], notes = [];
let lo = Infinity, hi = -Infinity;
sp.parts.forEach((q, i) => {
  const name = `p${i}_${q.kind}`;
  const ext = q.kind === 'ball' || q.kind === 'box' || q.kind === 'cyl' ? [q.p[1] - q.r[1], q.p[1] + q.r[1]]
    : [Math.min(q.a[1] - q.ra, q.b[1] - q.rb), Math.max(q.a[1] + q.ra, q.b[1] + q.rb)];
  if (!q.soft) { lo = Math.min(lo, ext[0]); hi = Math.max(hi, ext[1]); }
  const flags = ['solo', 'felt', 'hard', 'soft', 'chain'].filter((k) => q[k]);
  const tag = flags.length ? `  # ${flags.join(', ')}` : '';
  if (q.kind === 'crystal' || ((q.felt || q.hard) && q.kind === 'cone')) {          // 딱딱한 장식 → hard (충돌체: soft 가 아니면 있음)
    const d = sub(q.b, q.a);
    hard.push(`    dict(shape='crystal', color='${q.color}', at=(${v3(q.a)}, ${v3(d.map((x) => x / len(d)))}, ${n(len(d) * 1.1)}, ${n(Math.max(q.ra, q.rb) * 0.7)}, 0.3)),${tag}`);
    return;
  }
  const prim = q.kind === 'cone' ? `('C', ${v3(q.a)}, ${v3(q.b)}, ${n(q.ra)}, ${n(q.rb)}, ${q.flat ?? 1})`
    : q.kind === 'box' ? `('B', ${v3(q.p)}, ${v3(q.r)}, ${n(q.round ?? 0.05)}, ${v3(q.rot ?? [0, 0, 0])})`
    : q.kind === 'cyl' ? `('Y', ${v3(q.p)}, ${n(q.r[0])}, ${n(q.r[2])}, ${n(q.round ?? 0.05)}, ${v3(q.rot ?? [0, 0, 0])})`
    : `('E', ${v3(q.p)}, ${v3(q.r)})`;
  panels.push(`        '${name}': dict(color='${q.color}', prims=[${prim}]),${tag}`);
});

const f = sp.face || {}, e = f.eyes;
const face = [];
for (const p of sp.patches || []) face.push(`    D.put(D.ell(${n(p.at[0])}, ${n(p.at[1])}, ${n(p.r[0])}, ${n(p.r[1])}), '${p.color}', emb=False)   # 무늬 천`);
if (e) face.push(`    for sx in (1, -1): D.eye(sx * ${n(e.x)}, ${n(e.y)}, w=${n(e.r * 0.95)}, h=${n(e.r * 1.05 * (e.shape?.[1] ?? 1))}, tilt=sx * ${n(e.tilt ?? 0)}, sx=sx, iris=L.iris('${e.iris ?? '#3a6fb0'}'))`);
if (f.nose) face.push(`    D.nose(0, ${n(f.nose.y)}${f.nose.color ? `, color='${f.nose.color}'` : ''})`);
if (f.mouth) face.push(`    D.mouth('${MOUTHS[f.mouth.type] ?? 'smile'}', 0, ${n(f.mouth.y)})   # 원본 '${f.mouth.type}', 폭 ${f.mouth.w}`);
const extra = Object.keys(f).filter((k) => !['eyes', 'nose', 'mouth'].includes(k));
if (extra.length) face.push(`    # 원본 얼굴의 다른 항목: ${extra.map((k) => `${k}=${JSON.stringify(f[k])}`).join(' ')}`);

// 얼굴 조각 어림: 눈 높이를 품는 가장 큰 타원체
const balls = sp.parts.map((q, i) => [q, i]).filter(([q]) => q.kind === 'ball' && !q.soft && !q.hard && e && Math.abs(q.p[1] - e.y) < q.r[1]);
balls.sort((a, b) => b[0].r[0] * b[0].r[1] * b[0].r[2] - a[0].r[0] * a[0].r[1] * a[0].r[2]);
const head = balls.length ? `p${balls[0][1]}_ball` : '';
const inside = (q, x, y) => ((x - q.p[0]) / q.r[0]) ** 2 + ((y - q.p[1]) / q.r[1]) ** 2 < 1;
const facePanels = balls.filter(([q]) => [e.x, -e.x, 0].some((x) => inside(q, x, e.y))).map(([, i]) => `'p${i}_ball'`).join(', ');   // 눈이 걸치는 조각 전부
const tpl = readFileSync(join(HERE, 'species_template.py'), 'utf8');
const out = tpl
  .replace(/^"""[\s\S]*?"""\n/, `"""${id}: js/dolls.js 에서 뽑은 초안(from_dolls.mjs). 사용법은 README.md "한 종 만드는 순서".\n${notes.length ? `  근사한 곳: ${notes.join('; ')}\n` : ''}"""\n`)
  .replace("id='new_id'", `id='${id}'`)
  .replace(/back_seam=\[[^\]]*\],/, `back_seam=[${head ? `'${head}'` : ''}],`)
  .replace(/face_panels=\[[^\]]*\],[^\n]*/, `face_panels=[${facePanels}],   # 얼굴 조각(어림). 주둥이 조각이 따로 있으면 더한다`)
  .replace(/height=\([^)]*\),[^\n]*/, `height=(${n(lo)}, ${n(hi)}),          # 부품에서 어림한 값: test/model.html 의 코드 버전 바운딩 박스 y 로 고친다`)
  .replace(/    panels=\{[\s\S]*?\n    \},\n/, `    panels={\n${panels.join('\n')}\n    },\n`)
  .replace(/    hard=\[[\s\S]*?\n    \],\n/, `    hard=[\n${hard.join('\n')}\n    ],\n`)
  .replace(/    D = L\.Decal\(\)[^\n]*\n[\s\S]*?    return D\n/, `    D = L.Decal()   # cz·radius: 머리 중심 z·반지름에 맞춘다\n${face.join('\n')}\n    return D\n`);

if (flag === '--write') {
  const path = join(HERE, `${id}.py`);
  if (existsSync(path)) { console.error(`이미 있음: ${path}`); process.exit(1); }
  writeFileSync(path, out); console.log(`썼음: tools/blender/${id}.py`);
} else process.stdout.write(out);
