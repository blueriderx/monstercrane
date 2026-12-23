// GLB 읽기. 추가한 몬스터·기계·배경과 blender 버전의 인형이 여기를 거친다.
// 코드 버전에 GLB를 쓰는 항목이 없으면 GLTFLoader도 모델 파일도 받지 않는다.
import * as THREE from 'three';
import { NO_MODEL } from './dolls.js';

const LANES = 5, AGAIN = [500, 1500]; // 한꺼번에 받는 수(간단한 서버는 20개를 몰아 받으면 연결을 끊는다), 다시 받기까지 쉬는 시간(ms)
const waiting = [];
let loader, busy = 0;
async function inLane(job) {
  if (busy < LANES) busy++; else await new Promise((go) => waiting.push(go));
  try { return await job(); } finally { if (waiting.length) waiting.shift()(); else busy--; }
}
/** 파일이 정말 없는가. 연결이 끊긴 것과 구별한다. */
const isMissing = (e) => e.response?.status === 404;
/**
 * 파일 하나를 읽어 scene을 돌려준다. 404가 아닌 실패는 잠깐 쉬고 두 번 더 받아 본다.
 * fresh면 브라우저가 기억한 옛 파일을 쓰지 않는다(미리보기용). onBytes(이 파일에서 받은 바이트)
 */
export async function loadGlb(file, fresh = false, onBytes = () => {}) {
  const blob = file.startsWith('blob:'), url = blob ? file : new URL(`../${file}`, import.meta.url).href;
  for (let turn = 0; ; turn++) {
    onBytes(0);
    try {
      return (await inLane(async () => {
        loader ??= new (await Promise.all([import('../lib/three/loaders/GLTFLoader.js'), import('../lib/three/utils/BufferGeometryUtils.js'), import('../lib/three/utils/SkeletonUtils.js')]))[0].GLTFLoader(); // 뒤 둘은 앞엣것이 쓰는 파일. 차례로 받지 않게 같이 부른다
        loader.setRequestHeader(fresh && !blob ? { 'Cache-Control': 'no-cache' } : {});
        return loader.loadAsync(url, (e) => onBytes(e.loaded));
      })).scene;
    } catch (e) {
      if (isMissing(e) || turn === AGAIN.length) throw e;
      await new Promise((go) => setTimeout(go, AGAIN[turn]));
    }
  }
}

/** 몬스터 id → { key, parts: [{ geometry, material, fur }] }. plush.js의 plushMesh가 여기 있는 종은 코드 모양 대신 쓴다. */
export const dollModels = new Map();
const coming = new Map(); // 받고 있는 종: id → { key, parts: 약속 }

/** 정수로 줄인 값(KHR_mesh_quantization)을 Float32로 푼다. 정수 배열에 자리를 구워 넣으면 값이 잘린다. */
function unpack(from) {
  const n = from.itemSize, out = new Float32Array(from.count * n);
  for (let i = 0; i < out.length; i++) out[i] = from.getComponent(Math.floor(i / n), i % n); // 정규화된 값은 여기서 풀린다
  return new THREE.BufferAttribute(out, n);
}
/** 메시마다 자리를 geometry에 구워 넣고, 인형 좌표(얼굴 +z, 위 +y, 키 약 1.6)로 맞춘다. */
function partsOf(scene, { scale = 1, rotate = [0, 0, 0], offset = [0, 0, 0], fur }) {
  const parts = [], turn = new THREE.Matrix4().compose(new THREE.Vector3(...offset), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotate.map(THREE.MathUtils.degToRad))), new THREE.Vector3().setScalar(scale));
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const geometry = o.geometry.clone();
    for (const name of ['position', 'normal', 'tangent']) { const from = geometry.attributes[name]; if (from && !(from.array instanceof Float32Array)) geometry.setAttribute(name, unpack(from)); }
    geometry.applyMatrix4(turn.clone().multiply(o.matrixWorld));
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    parts.push({ geometry, material: [o.material].flat()[0] });
  });
  if (!parts.length) throw new Error('메시가 없는 파일');
  // 정점 속성 _FUR(털 길이 0~1)가 있으면 그 값대로 심는다. 없으면 재질 이름이 fur인 곳에만, 그런 이름도 없으면 전체에 심는다
  const named = parts.some((q) => q.material.name === 'fur');
  for (const q of parts) { const long = q.geometry.attributes._fur; q.fur = !!fur && (long ? long.array.some((v) => v > 0) : !named || q.material.name === 'fur'); }
  return parts;
}

/**
 * 목록에서 모델이 필요한 종만 받는다. progress(끝난 수, 전체, 받은 바이트), arrived(id): 한 종이 도착할 때마다
 * 추가한 몬스터가 실패하면 그 id를 돌려준다. blender 버전의 기본 몬스터는 실패하면 코드 모양으로 남는다.
 * 파일이 없던 것(404)만 기억하고, 연결 문제로 못 받은 것은 다음에 불릴 때 다시 받아 본다.
 */
export async function loadDolls(list, { version, fresh = false, progress = () => {}, arrived = () => {} } = {}) {
  const failed = [], jobs = [...new Set(list)].map((k) => ({ id: k.id, custom: !!k.model, model: k.model ?? (version === 'blender' && !NO_MODEL.has(k.id) ? { file: `models/dolls/${k.id}.glb`, fur: true } : null) }))
    .filter(({ id, model }) => model && dollModels.get(id)?.key !== JSON.stringify(model));
  let done = 0;
  const got = new Map(), tell = () => progress(done, jobs.length, [...got.values()].reduce((a, b) => a + b, 0));
  await Promise.all(jobs.map(async ({ id, custom, model }) => {
    const key = JSON.stringify(model);
    // 같은 종을 두 곳에서 부르면(뒤에서 받는 중에 도감을 열면) 한 번만 받는다
    if (coming.get(id)?.key !== key) coming.set(id, { key, parts: loadGlb(model.file, fresh, (n) => { got.set(id, n); tell(); }).then((scene) => partsOf(scene, model)) });
    const { parts } = coming.get(id);
    try {
      const made = await parts;
      if (dollModels.get(id)?.parts !== made) { dropDoll(id); dollModels.set(id, { key, parts: made }); }
      arrived(id);
    } catch (e) {
      if (custom) { failed.push(id); console.warn(`모델을 읽지 못해 ${id}을(를) 뺐어요: ${e.message}`); } else { dollModels.set(id, { key: isMissing(e) ? key : null, parts: null }); console.info(`Blender 모델을 받지 못해 코드 모양으로 둔 몬스터: ${id}`); }
    }
    if (coming.get(id)?.parts === parts) coming.delete(id);
    done++; tell();
  }));
  return failed;
}
/** 뽑은 인형을 크게 보여 줄 확대용 모델(models/dolls/<id>_near.glb). 없으면 null. 쓴 쪽이 dropParts로 치운다. */
export async function loadNear({ id, model }, { version, fresh = false } = {}) {
  if (version !== 'blender' || model || !dollModels.get(id)?.parts) return null;
  try { return partsOf(await loadGlb(`models/dolls/${id}_near.glb`, fresh), { fur: true }); } catch { return null; }
}
export function dropParts(parts) {
  for (const { geometry, material } of parts ?? []) { geometry.dispose(); for (const map of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) material[map]?.dispose(); material.dispose(); }
}
function dropDoll(id) {
  dropParts(dollModels.get(id)?.parts);
  dollModels.delete(id);
}
