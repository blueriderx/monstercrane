// 올린 파일 검사(GLB·그림). DOM 을 쓰지 않아 node 시험에서도 돈다. 틀리면 message 가 쉬운 말인 Error 를 던진다.

const MB = 1024 * 1024;
export const LIMIT = { model: 20 * MB, image: 10 * MB };
export const WARN = { bytes: 5 * MB, triangles: 50000 };
// 올린 파일이 데이터에서 가리키는 경로. 경로는 언제나 이 표와 id 로만 만든다(js/data.js 의 파일 경로 규칙과 같다).
export const UPLOAD = {
  monster: { dir: 'models/custom', exts: ['glb'] },
  machine: { dir: 'models/machine/custom', exts: ['glb'] },
  backdrop: { dir: 'assets/backdrop', exts: ['webp', 'jpg', 'png', 'glb'] },
};
// 기계 모델에 꼭 있어야 하는 노드(js/scene.js 의 #wearShell 과 같은 목록)
export const MACHINE_NODES = ['cabinet', 'floor', 'roof', 'rails', 'bridge', 'trolley', 'lever', 'button', 'claw_body', 'claw_finger_0', 'claw_finger_1', 'claw_finger_2'];

const fail = (message) => { throw new Error(message); };
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const latin = (b, from, to) => String.fromCharCode(...b.subarray(from, to));

/** 내용으로 본 형식. 이름의 확장자는 믿지 않는다. */
export function sniff(b) {
  if (b.length >= 12 && latin(b, 0, 4) === 'glTF') return 'glb';
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)) return 'png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length >= 12 && latin(b, 0, 4) === 'RIFF' && latin(b, 8, 12) === 'WEBP') return 'webp';
  return null;
}

function glbJson(b) {
  const v = view(b);
  if (b.length < 20 || v.getUint32(4, true) !== 2) fail('glTF 2.0 GLB 가 아닙니다. Blender 에서 glTF 2.0(.glb)로 내보내세요.');
  const len = v.getUint32(12, true);
  if (v.getUint32(16, true) !== 0x4e4f534a || 20 + len > b.length) fail('GLB 안의 정보 조각을 읽지 못했습니다.');
  try { return JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + len))); } catch { return fail('GLB 안의 정보 조각이 깨졌습니다.'); }
}

/** 외부 참조·압축·삼각형 수. */
export function inspectGlb(b) {
  if (b.length < 20 || view(b).getUint32(8, true) !== b.length) fail('GLB 파일이 잘렸습니다. 다시 내보내세요.');
  const gltf = glbJson(b);
  for (const kind of ['buffers', 'images']) for (const item of gltf[kind] ?? []) {
    if (item.uri != null && !String(item.uri).startsWith('data:')) fail(`다른 파일(${String(item.uri).slice(0, 60)})을 가리키는 GLB 입니다. Blender 내보내기에서 형식을 "glTF Binary (.glb)"로 골라 텍스처까지 한 파일에 담으세요.`);
  }
  if ((gltf.extensionsRequired ?? []).some((e) => /draco|meshopt/i.test(e))) fail('압축된 GLB 는 게임이 읽지 못합니다. Blender 내보내기에서 압축(Compression)을 끄세요.');
  let triangles = 0;
  for (const mesh of gltf.meshes ?? []) for (const p of mesh.primitives ?? []) {
    if ((p.mode ?? 4) !== 4) continue;
    triangles += Math.floor((gltf.accessors?.[p.indices ?? p.attributes?.POSITION]?.count ?? 0) / 3);
  }
  if (!triangles) fail('GLB 안에 보이는 모양(메시)이 없습니다.');
  return { triangles };
}

// 4x4 열 우선 행렬(glTF 와 같다)
const mat4 = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
function trs([tx, ty, tz] = [0, 0, 0], [x, y, z, w] = [0, 0, 0, 1], [sx, sy, sz] = [1, 1, 1]) {
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
}
const three = (name) => String(name ?? '').replace(/\s/g, '_').replace(/[[\].:/]/g, ''); // three.js 가 노드 이름을 고치는 규칙

/** 기계 GLB: 빠진 노드와 floor 노드의 가로·깊이(게임이 재는 것과 같은 방법). */
export function machineInfo(b) {
  const gltf = glbJson(b), nodes = gltf.nodes ?? [], world = [];
  const visit = (i, parent) => { world[i] = mat4(parent, nodes[i].matrix ?? trs(nodes[i].translation, nodes[i].rotation, nodes[i].scale)); for (const c of nodes[i].children ?? []) visit(c, world[i]); };
  const kids = new Set(nodes.flatMap((n) => n.children ?? []));
  for (const i of gltf.scenes?.[gltf.scene ?? 0]?.nodes ?? nodes.map((_, i) => i).filter((i) => !kids.has(i))) visit(i, trs());
  const names = nodes.map((n) => three(n.name));
  const missing = MACHINE_NODES.filter((n) => !names.includes(n));
  const at = names.indexOf('floor');
  if (at < 0 || !world[at]) return { missing, floor: null };
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const walk = (i) => {
    const n = nodes[i];
    for (const p of gltf.meshes?.[n.mesh]?.primitives ?? []) {
      const a = gltf.accessors?.[p.attributes?.POSITION];
      if (!a?.min || !a?.max) continue;
      for (let k = 0; k < 8; k++) {
        const v = [k & 1 ? a.max[0] : a.min[0], k & 2 ? a.max[1] : a.min[1], k & 4 ? a.max[2] : a.min[2]], M = world[i];
        for (let r = 0; r < 3; r++) { const x = M[r] * v[0] + M[4 + r] * v[1] + M[8 + r] * v[2] + M[12 + r]; lo[r] = Math.min(lo[r], x); hi[r] = Math.max(hi[r], x); }
      }
    }
    for (const c of n.children ?? []) walk(c);
  };
  walk(at);
  const r3 = (x) => Math.round(x * 1000) / 1000;
  return { missing, floor: Number.isFinite(lo[0]) ? [r3(hi[0] - lo[0]), r3(hi[2] - lo[2])] : null };
}

/** 올린 파일 검사. q = { kind, id, name }. 통과하면 { file(데이터에 적을 경로), ext, triangles, warnings, machine }. */
export function checkUpload(q, bytes, idPattern) {
  const slot = UPLOAD[q.kind];
  if (!slot) fail('올릴 종류가 잘못됐습니다.');
  if (!q.id || !idPattern.test(q.id)) fail('id 는 영어 소문자로 시작하고 소문자·숫자·- 만 2~32자로 쓰세요.');
  const declared = String(q.name ?? '').toLowerCase().match(/\.([a-z0-9]+)$/)?.[1]?.replace('jpeg', 'jpg');
  if (!declared || !slot.exts.includes(declared)) fail(`${slot.exts.map((e) => '.' + e).join(', ')} 파일만 올릴 수 있습니다.`);
  const max = declared === 'glb' ? LIMIT.model : LIMIT.image;
  if (bytes.length > max) fail(`파일이 너무 큽니다. ${max / MB}MB 까지 올릴 수 있습니다.`);
  const real = sniff(bytes);
  if (real !== declared) fail(real ? `이름은 .${declared} 인데 내용은 .${real} 입니다. 원래 형식으로 저장한 파일을 올리세요.` : `.${declared} 파일 내용이 아닙니다.`);
  const warnings = [];
  let triangles = null;
  if (real === 'glb') ({ triangles } = inspectGlb(bytes));
  if (bytes.length > WARN.bytes) warnings.push(`파일이 ${(bytes.length / MB).toFixed(1)}MB 라 휴대폰에서 늦게 뜰 수 있습니다. 텍스처를 1024px 이하로 줄여 보세요.`);
  if (triangles > WARN.triangles) warnings.push(`삼각형이 ${triangles.toLocaleString()}개라 느려질 수 있습니다. Blender 의 Decimate 로 5만 개 아래로 줄여 보세요.`);
  let machine;
  if (q.kind === 'machine') {
    machine = machineInfo(bytes);
    if (machine.missing.length) fail(`기계 모델에 꼭 필요한 부품(노드) ${machine.missing.join(', ')} 이(가) 없어요. tools/blender/MACHINE.md 의 이름 규칙대로 Blender 에서 이름을 붙여 다시 내보내세요.`);
  }
  return { file: `${slot.dir}/${q.id}.${real}`, ext: real, triangles, warnings, machine };
}
