// 관리 서버: 이 컴퓨터(127.0.0.1)에서만 켜는, 의존성 없는 node 서버.
// node tools/admin/server.mjs [--root <프로젝트 폴더>] [--port <번호>]
// 프로젝트 파일(게임 미리보기용)과 /admin/ 관리 화면을 제공하고, data/*.json·모델·배경 그림을 저장한다.
// 값 검사는 게임과 같은 js/data.js 를 쓴다. 규칙은 doc/관리화면_설계.md "안전".
import http from 'node:http';
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const ADMIN_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = fss.realpathSync(path.resolve(arg('--root', path.join(ADMIN_DIR, '..', '..'))));
const PORT_WANTED = Number(arg('--port', 5178)); // 게임·점검 화면·관리 화면을 한 서버에서. --port 는 테스트용
const TOKEN = crypto.randomBytes(24).toString('hex');
const TRIAL_LIMIT_MS = Number(arg('--trial-timeout', 300)) * 1000;

const MB = 1024 * 1024;
const LIMIT = { model: 20 * MB, image: 10 * MB, json: 4 * MB };
const WARN = { bytes: 5 * MB, triangles: 50000 };
const DATA = ['monsters', 'machines', 'backdrops', 'game'];
const PARSER = { monsters: 'parseMonsters', machines: 'parseMachines', backdrops: 'parseBackdrops', game: 'parseGame' };
const BACKUP_DIR = 'data/.backup', TRASH_DIR = 'data/.trash', STAGE_DIR = 'data/.staging';
const KEEP = 50; // 저장 기록·휴지통은 최근 이만큼만 둔다
// 기계 모델에 꼭 있어야 하는 노드(js/scene.js 의 #wearShell 과 같은 목록)
const MACHINE_NODES = ['cabinet', 'floor', 'roof', 'rails', 'bridge', 'trolley', 'lever', 'button', 'claw_body', 'claw_finger_0', 'claw_finger_1', 'claw_finger_2'];
// 올린 파일이 놓이는 곳. 경로는 언제나 이 표와 id 로만 만든다.
const UPLOAD = {
  monster: { dir: 'models/custom', exts: ['glb'] },
  machine: { dir: 'models/machine/custom', exts: ['glb'] },
  backdrop: { dir: 'assets/backdrop', exts: ['webp', 'jpg', 'png', 'glb'] },
};
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.gif': 'image/gif', '.ico': 'image/x-icon', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.map': 'application/json; charset=utf-8' };
const SECRET = /^(\.env.*|.*\.(pem|key|p12|pfx|crt)|client_secret.*|.*credential.*|.*secret.*|id_rsa.*|id_ed25519.*)$/i;
const BLOCKED_TOP = new Set(['graft', 'node_modules']);

const SENT = Symbol('sent');
class Fail extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } }

// ── 경로 ─────────────────────────────────────────────
/** 프로젝트 안의 상대 경로 → 절대 경로. 실제 위치(심볼릭 링크 따라감)가 프로젝트 밖이면 거절. */
async function inside(rel, { mustExist = true } = {}) {
  if (typeof rel !== 'string' || !rel || rel.includes('\0') || path.isAbsolute(rel)) throw new Fail(400, '잘못된 경로');
  const abs = path.resolve(ROOT, rel);
  if (abs !== ROOT && !abs.startsWith(ROOT + path.sep)) throw new Fail(403, '프로젝트 밖 경로');
  // 존재하는 가장 가까운 조상까지 실제 경로로 확인한다
  let probe = abs;
  for (;;) {
    try {
      const real = await fs.realpath(probe);
      if (real !== ROOT && !real.startsWith(ROOT + path.sep)) throw new Fail(403, '프로젝트 밖으로 이어진 링크');
      break;
    } catch (e) {
      if (e instanceof Fail) throw e;
      if (mustExist && probe === abs) throw new Fail(404, '없는 파일');
      probe = path.dirname(probe);
    }
  }
  return abs;
}

function staticAllowed(rel) {
  const parts = rel.split('/');
  if (parts.some((p) => !p || p.startsWith('.') || p === '..')) return false;
  if (BLOCKED_TOP.has(parts[0])) return false;
  return !SECRET.test(parts.at(-1));
}

/** 폴더를 만든다. 한 단계씩 경로 검사(링크 이탈 포함)를 먼저 하고 만든다. */
async function makeDir(absDir) {
  const rel = path.relative(ROOT, absDir);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Fail(403, '프로젝트 밖에는 쓰지 않습니다');
  let cur = ROOT;
  for (const part of rel.split(path.sep).filter(Boolean)) {
    cur = path.join(cur, part);
    await inside(path.relative(ROOT, cur), { mustExist: false });
    await fs.mkdir(cur).catch((e) => { if (e.code !== 'EEXIST') throw e; });
  }
  await inside(rel || '.');
}

/** 임시 파일에 쓰고 바꿔치기한다. 대상이 링크면 거절. */
async function atomicWrite(abs, bytes) {
  await makeDir(path.dirname(abs));
  try { if ((await fs.lstat(abs)).isSymbolicLink()) throw new Fail(403, '링크 파일에는 쓰지 않습니다'); } catch (e) { if (e instanceof Fail) throw e; }
  const tmp = `${abs}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const fh = await fs.open(tmp, 'wx');
  try { await fh.writeFile(bytes); await fh.sync(); } finally { await fh.close(); }
  try { await fs.rename(tmp, abs); } catch (e) { await fs.rm(tmp, { force: true }); throw e; }
}

const stamp = () => { const d = new Date(), p = (n, w = 2) => String(n).padStart(w, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}`; }; // 이 컴퓨터 시각
const exists = (abs) => fs.lstat(abs).then(() => true, () => false);

/** 휴지통으로 옮긴다. 이름에 원래 자리를 담아 되돌릴 수 있게 한다. */
async function toTrash(rel) {
  const from = await inside(rel);
  const name = `${stamp()}__${rel.replaceAll('/', '__')}`;
  const to = await inside(path.join(TRASH_DIR, name), { mustExist: false });
  await makeDir(path.dirname(to));
  await fs.rename(from, to);
  await prune();
  return name;
}

// ── 데이터 ───────────────────────────────────────────
const dataRel = (name) => `data/${name}.json`;
/** 기존 파일처럼 항목 하나를 한 줄로 쓴다(커밋 차이가 항목 단위로 보이게). */
const format = (value) => Buffer.from('{\n' + Object.entries(value).map(([k, v]) => `  ${JSON.stringify(k)}: ${Array.isArray(v) ? `[\n${v.map((x) => '    ' + JSON.stringify(x)).join(',\n')}\n  ]` : JSON.stringify(v)}`).join(',\n') + '\n}\n');
const versionOf = (bytes) => (bytes ? crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16) : 'none');

async function readData(name) {
  const bytes = await fs.readFile(path.join(ROOT, dataRel(name))).catch(() => null);
  let value = null, broken = null;
  if (bytes) try { value = JSON.parse(bytes.toString('utf8')); } catch (e) { broken = e.message; }
  return { value, version: versionOf(bytes), broken };
}

let dataModule = null, dataStamp = 0;
/** js/data.js 를 불러온다. 고쳐지면 다시 읽는다. */
async function checker() {
  const file = path.join(ROOT, 'js', 'data.js');
  const st = await fs.stat(file).catch(() => null);
  if (!st) throw new Fail(503, '검사 모듈 js/data.js 가 아직 없습니다. 게임 쪽 작업이 끝난 뒤 다시 시도하세요.');
  if (!dataModule || st.mtimeMs !== dataStamp) { dataModule = await import(`${pathToFileURL(file).href}?v=${st.mtimeMs}`); dataStamp = st.mtimeMs; }
  return dataModule;
}

/** js/data.js 검사 + 이 컴퓨터에서만 볼 수 있는 것(가리킨 파일이 실제로 있는지). */
// others: 함께 보는 다른 파일 값(시험할 때 저장 전 값). 없으면 저장된 값.
async function validate(name, value, others = {}, staged = new Map()) {
  const mod = await checker();
  const get = async (n) => others[n] ?? (await readData(n)).value;
  const ids = (list) => (Array.isArray(list) ? list.map((x) => x?.id) : []);
  const { errors = [] } = name === 'machines'
    ? mod.parseMachines(structuredClone(value), ids((await get('monsters'))?.monsters))
    : mod[PARSER[name]](structuredClone(value));
  const out = [...errors];
  // 경로 꼴은 data.js 가 본다. 여기서는 그 파일이 실제로 있는지만.
  const want = async (id, field, rel) => {
    if (typeof rel !== 'string' || staged.has(rel)) return;
    try { await inside(rel); } catch { out.push({ id, field, message: `${rel} 파일이 없어요. 파일을 다시 올려 주세요.` }); }
  };
  if (name === 'monsters') for (const m of value?.monsters ?? []) await want(m?.id, 'model', m?.model?.file);
  if (name === 'machines') {
    const looks = ids((await get('backdrops'))?.backdrops);
    for (const m of value?.machines ?? []) {
      const glb = typeof m?.model === 'string' && m.model !== 'code'; // "code" 는 항상 코드 기계
      if (glb) await want(m?.id, 'model', m?.model);
      if (glb) {
        const info = await machineInfoOf(m.model, staged).catch(() => null);
        const why = info && machineProblem(info, m);
        if (why) out.push({ id: m.id, field: 'model', message: why });
      }
      if (typeof m?.backdrop === 'string' && !looks.includes(m.backdrop)) out.push({ id: m.id, field: 'backdrop', message: '없는 배경이에요. 배경을 다시 골라 주세요.' });
    }
    const start = (await get('game'))?.machine; // 시작 기계는 끌 수 없다
    if (typeof start === 'string' && !(value?.machines ?? []).some((m) => m?.id === start && m.enabled !== false)) out.push({ id: start, field: 'enabled', message: '게임의 시작 기계라 끌 수 없어요. 게임 탭에서 시작 기계를 먼저 바꿔 주세요.' });
  }
  if (name === 'game') {
    const on = ((await get('machines'))?.machines ?? []).filter((m) => m?.enabled !== false).map((m) => m.id);
    if (value?.machine !== undefined && !on.includes(value.machine)) out.push({ id: null, field: 'machine', message: '켜진 기계 중에서 시작 기계를 골라 주세요.' });
    if (value?.choose !== undefined && typeof value.choose !== 'boolean') out.push({ id: null, field: 'choose', message: '기계 바꾸기는 켜기나 끄기여야 해요.' });
  }
  if (name === 'backdrops') {
    for (const b of value?.backdrops ?? []) if (b?.type !== 'builtin') await want(b?.id, 'file', b?.file);
    const keep = ids(value?.backdrops);
    for (const m of (await get('machines'))?.machines ?? []) if (!keep.includes(m?.backdrop)) out.push({ id: m.backdrop, field: 'id', message: `기계 "${m.name}"이 쓰는 배경이라 지울 수 없어요. 그 기계의 배경을 먼저 바꿔 주세요.` });
  }
  return out;
}

async function backup(name) {
  const abs = path.join(ROOT, dataRel(name));
  if (!(await exists(abs))) return null;
  const file = `${name}-${stamp()}.json`;
  await atomicWrite(await inside(path.join(BACKUP_DIR, file), { mustExist: false }), await fs.readFile(abs));
  await prune();
  return file;
}

/** 저장 기록과 휴지통을 각각 최근 KEEP 개만 남긴다(화면이 지울 차례를 미리 보여 준다). */
async function prune() {
  const { backups, trash } = await history();
  for (const [dir, items] of [[BACKUP_DIR, backups], [TRASH_DIR, trash]]) for (const { name } of items.slice(KEEP)) await fs.rm(await inside(`${dir}/${name}`), { force: true });
}

// 저장 순서를 하나로 줄 세운다(같은 파일에 두 요청이 겹쳐 확인과 쓰기 사이가 벌어지지 않게).
let queue = Promise.resolve();
const serial = (fn) => { const run = queue.then(fn, fn); queue = run.catch(() => {}); return run; };

/** 바뀐 파일 여러 개를 함께 검사하고, 모두 통과해야 한꺼번에 쓴다. changes: { 이름: { value, version } }, staged: 임시 자리에 올린 파일 이름들 */
async function saveData(changes = {}, stagedNames = []) {
  const names = Object.keys(changes);
  if ((!names.length && !stagedNames.length) || names.some((n) => !DATA.includes(n))) throw new Fail(400, '저장할 설정 이름이 잘못됐습니다.');
  const staged = await stagedMap(stagedNames);
  for (const name of names) {
    const cur = await readData(name);
    if (changes[name]?.version !== cur.version) throw new Fail(409, '다른 창에서 먼저 저장했어요. 이 창의 변경은 저장하지 않았습니다. 새로 불러온 뒤 다시 고쳐 주세요.', { name, version: cur.version });
  }
  const others = Object.fromEntries(names.map((n) => [n, changes[n].value]));
  const errors = [];
  for (const name of names) errors.push(...(await validate(name, changes[name].value, others, staged)).map((e) => ({ file: name, ...e })));
  if (errors.length) throw new Fail(422, '고칠 곳이 있어 저장하지 않았어요.', { errors });
  const files = [];
  for (const [rel, abs] of staged) files.push({ file: rel, replaced: await commitStaged(rel, abs) }); // 파일을 먼저 제자리에, 그다음 설정
  const out = { files };
  for (const name of names) {
    const bytes = format(changes[name].value);
    const saved = await backup(name);
    await atomicWrite(path.join(ROOT, dataRel(name)), bytes);
    out[name] = { version: versionOf(bytes), backup: saved };
  }
  return out;
}

// ── 올린 파일 검사 ─────────────────────────────────────
function sniff(buf) {
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'glTF') return 'glb';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

/** GLB 머리와 JSON 조각을 읽어 외부 참조·압축·삼각형 수를 본다. */
function glbJson(buf) {
  const bad = (m) => { throw new Fail(422, m); };
  if (buf.length < 20 || buf.readUInt32LE(4) !== 2) bad('glTF 2.0 GLB 가 아닙니다. Blender 에서 glTF 2.0(.glb)로 내보내세요.');
  const len = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== 0x4e4f534a || 20 + len > buf.length) bad('GLB 안의 정보 조각을 읽지 못했습니다.');
  try { return JSON.parse(buf.toString('utf8', 20, 20 + len)); } catch { bad('GLB 안의 정보 조각이 깨졌습니다.'); }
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
export function machineInfo(buf) {
  const gltf = glbJson(buf), nodes = gltf.nodes ?? [], world = [];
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

/** 게임(js/scene.js)이 기계 모델을 버리는 조건을 쉬운 말로. 문제 없으면 null. */
function machineProblem({ missing, floor }, m) {
  if (missing.length) return `기계 모델에 꼭 필요한 부품(노드) ${missing.join(', ')} 이(가) 없어요. tools/blender/MACHINE.md 의 이름 규칙대로 Blender 에서 이름을 붙여 다시 내보내세요.`;
  if (!floor) return '기계 모델의 바닥(floor) 노드에 모양이 없어 안쪽 크기를 잴 수 없어요.';
  if (typeof m?.w === 'number' && typeof m?.d === 'number' && (Math.abs(floor[0] - m.w) > m.w * 0.03 || Math.abs(floor[1] - m.d) > m.d * 0.03))
    return `모델 바닥 크기(가로 ${floor[0]} × 깊이 ${floor[1]})가 이 기계의 안쪽 크기(${m.w} × ${m.d})와 3% 넘게 달라요. "크기와 기계 모델(고급)"의 안쪽 가로·깊이를 모델에 맞추거나, 모델을 이 크기로 다시 만드세요.`;
  return null;
}

async function machineInfoOf(rel, staged = new Map()) {
  return machineInfo(await fs.readFile(staged.get(rel) ?? (await inside(rel))));
}

export function inspectGlb(buf) {
  const bad = (m) => { throw new Fail(422, m); };
  if (buf.length < 20 || buf.readUInt32LE(8) !== buf.length) bad('GLB 파일이 잘렸습니다. 다시 내보내세요.');
  const gltf = glbJson(buf);
  for (const kind of ['buffers', 'images']) for (const item of gltf[kind] ?? []) {
    if (item.uri != null && !String(item.uri).startsWith('data:')) bad(`다른 파일(${String(item.uri).slice(0, 60)})을 가리키는 GLB 입니다. Blender 내보내기에서 형식을 "glTF Binary (.glb)"로 골라 텍스처까지 한 파일에 담으세요.`);
  }
  const need = gltf.extensionsRequired ?? [];
  if (need.some((e) => /draco|meshopt/i.test(e))) bad('압축된 GLB 는 게임이 읽지 못합니다. Blender 내보내기에서 압축(Compression)을 끄세요.');
  let triangles = 0;
  for (const mesh of gltf.meshes ?? []) for (const p of mesh.primitives ?? []) {
    if ((p.mode ?? 4) !== 4) continue;
    const acc = gltf.accessors?.[p.indices ?? p.attributes?.POSITION];
    triangles += Math.floor((acc?.count ?? 0) / 3);
  }
  if (!triangles) bad('GLB 안에 보이는 모양(메시)이 없습니다.');
  return { triangles };
}

async function readBody(req, max) {
  const declared = Number(req.headers['content-length'] ?? 0);
  if (declared > max) { req.resume(); throw new Fail(413, `파일이 너무 큽니다. ${Math.round(max / MB)}MB 까지 올릴 수 있습니다.`); }
  const chunks = []; let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > max) { req.destroy(); throw new Fail(413, `파일이 너무 큽니다. ${Math.round(max / MB)}MB 까지 올릴 수 있습니다.`); }
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

async function readJson(req) {
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) throw new Fail(415, 'JSON 으로 보내야 합니다.');
  try { return JSON.parse((await readBody(req, LIMIT.json)).toString('utf8')); } catch (e) { if (e instanceof Fail) throw e; throw new Fail(400, 'JSON 이 깨졌습니다.'); }
}

async function idPattern() {
  try { return (await checker()).ID_PATTERN; } catch { return /^[a-z][a-z0-9-]{1,31}$/; } // 설계 문서의 id 규칙
}

async function upload(req, q) {
  const kind = q.get('kind'), id = q.get('id'), slot = UPLOAD[kind];
  if (!slot) throw new Fail(400, '올릴 종류가 잘못됐습니다.');
  if (!id || !(await idPattern()).test(id)) throw new Fail(400, 'id 는 영어 소문자로 시작하고 소문자·숫자·- 만 2~32자로 쓰세요.');
  const declared = String(q.get('name') ?? '').toLowerCase().match(/\.([a-z0-9]+)$/)?.[1]?.replace('jpeg', 'jpg');
  if (!declared || !slot.exts.includes(declared)) throw new Fail(415, `${slot.exts.map((e) => '.' + e).join(', ')} 파일만 올릴 수 있습니다.`);
  const buf = await readBody(req, declared === 'glb' ? LIMIT.model : LIMIT.image);
  const real = sniff(buf);
  if (real !== declared) throw new Fail(415, real ? `이름은 .${declared} 인데 내용은 .${real} 입니다. 원래 형식으로 저장한 파일을 올리세요.` : `.${declared} 파일 내용이 아닙니다.`);
  const warnings = [];
  let triangles = null;
  if (real === 'glb') ({ triangles } = inspectGlb(buf));
  if (buf.length > WARN.bytes) warnings.push(`파일이 ${(buf.length / MB).toFixed(1)}MB 라 휴대폰에서 늦게 뜰 수 있습니다. 텍스처를 1024px 이하로 줄여 보세요.`);
  if (triangles > WARN.triangles) warnings.push(`삼각형이 ${triangles.toLocaleString()}개라 느려질 수 있습니다. Blender 의 Decimate 로 5만 개 아래로 줄여 보세요.`);
  let machine;
  if (kind === 'machine') {
    machine = machineInfo(buf);
    if (machine.missing.length) throw new Fail(422, machineProblem(machine));
  }
  // 저장을 누를 때까지는 임시 자리에 둔다. 게임은 이 파일을 모른다.
  const staged = `${kind}__${id}.${real}`;
  await atomicWrite(await inside(`${STAGE_DIR}/${staged}`, { mustExist: false }), buf);
  return { file: `${slot.dir}/${id}.${real}`, staged, bytes: buf.length, triangles, warnings, machine };
}

const STAGED_NAME = /^(monster|machine|backdrop)__([a-z][a-z0-9-]{1,31})\.(glb|png|jpg|webp)$/;
/** 임시 파일 이름들 → Map(제자리 경로 → 임시 파일 절대 경로). */
async function stagedMap(list) {
  if (!Array.isArray(list)) throw new Fail(400, '올린 파일 목록이 잘못됐습니다.');
  const out = new Map();
  for (const name of list) {
    const m = typeof name === 'string' && name.match(STAGED_NAME);
    if (!m || !UPLOAD[m[1]].exts.includes(m[3])) throw new Fail(400, '올린 파일 이름이 잘못됐습니다.');
    let abs;
    try { abs = await inside(`${STAGE_DIR}/${name}`); } catch { throw new Fail(410, '올려 둔 파일이 없어졌어요(서버를 다시 켜면 비워져요). 파일을 다시 올려 주세요.'); }
    out.set(`${UPLOAD[m[1]].dir}/${m[2]}.${m[3]}`, abs);
  }
  return out;
}

/** 임시 파일을 제자리로. 같은 id 의 옛 파일(다른 형식 포함)은 휴지통으로. */
async function commitStaged(rel, abs) {
  const [, dir, id] = rel.match(/^(.*)\/([^/]+)\.[a-z]+$/), slot = Object.values(UPLOAD).find((u) => u.dir === dir), replaced = [];
  for (const ext of slot.exts) {
    const old = `${dir}/${id}.${ext}`;
    if (await exists(path.join(ROOT, old))) replaced.push(await toTrash(old));
  }
  const to = await inside(rel, { mustExist: false });
  await makeDir(path.dirname(to));
  await inside(path.dirname(rel));
  await fs.rename(abs, to);
  return replaced;
}

/** 지금 저장된 설정이 이 파일을 쓰는지. */
async function referenced(rel) {
  for (const name of DATA) {
    const { value } = await readData(name);
    if (value && JSON.stringify(value).includes(JSON.stringify(rel))) return name;
  }
  return null;
}

async function removeFile({ kind, id }) {
  const slot = UPLOAD[kind];
  if (!slot || typeof id !== 'string' || !(await idPattern()).test(id)) throw new Fail(400, '지울 파일을 알 수 없습니다.');
  const trashed = [];
  for (const ext of slot.exts) {
    const rel = `${slot.dir}/${id}.${ext}`;
    if (!(await exists(path.join(ROOT, rel)))) continue;
    const user = await referenced(rel);
    if (user) throw new Fail(409, `저장된 설정(${user})이 아직 ${rel} 을 씁니다. 먼저 그 항목을 지우고 저장하세요.`);
    trashed.push(await toTrash(rel));
  }
  if (!trashed.length) throw new Fail(404, '지울 파일이 없습니다.');
  return { trashed };
}

// ── 되돌리기 ─────────────────────────────────────────
const BACKUP_NAME = /^(monsters|machines|backdrops|game)-(\d{8}-\d{6}-\d{3})\.json$/;
const TRASH_NAME = /^(\d{8}-\d{6}-\d{3})__(.+)$/;
const list = (rel) => fs.readdir(path.join(ROOT, rel)).catch(() => []);

async function history() {
  const backups = (await list(BACKUP_DIR)).filter((n) => BACKUP_NAME.test(n)).map((n) => { const [, target, time] = n.match(BACKUP_NAME); return { name: n, target, time }; });
  const trash = (await list(TRASH_DIR)).filter((n) => TRASH_NAME.test(n)).map((n) => { const [, time, flat] = n.match(TRASH_NAME); return { name: n, target: flat.replaceAll('__', '/'), time }; });
  const newest = (a, b) => b.time.localeCompare(a.time);
  return { backups: backups.sort(newest), trash: trash.sort(newest), keep: KEEP };
}

async function restore({ name }) {
  const m = typeof name === 'string' && name.match(BACKUP_NAME);
  if (!m) throw new Fail(400, '되돌릴 기록 이름이 잘못됐습니다.');
  let value;
  try { value = JSON.parse(await fs.readFile(await inside(`${BACKUP_DIR}/${name}`), 'utf8')); } catch (e) { if (e instanceof Fail) throw e; throw new Fail(422, '기록 파일이 깨져 되돌릴 수 없습니다.'); }
  const errors = await validate(m[1], value);
  if (errors.length) throw new Fail(422, '이 기록은 지금 규칙에 맞지 않아 되돌릴 수 없습니다. (가리키는 파일이 휴지통에 있으면 먼저 그 파일을 되살리세요.)', { errors });
  const saved = await backup(m[1]);
  const bytes = format(value);
  await atomicWrite(path.join(ROOT, dataRel(m[1])), bytes);
  return { target: m[1], version: versionOf(bytes), backup: saved };
}

async function untrash({ name }) {
  const m = typeof name === 'string' && name.match(TRASH_NAME);
  if (!m) throw new Fail(400, '되살릴 파일 이름이 잘못됐습니다.');
  const target = m[2].replaceAll('__', '/');
  const ok = Object.values(UPLOAD).some(({ dir, exts }) => { const r = target.match(/^(.*)\/([a-z][a-z0-9-]{1,31})\.([a-z0-9]+)$/); return r && r[1] === dir && exts.includes(r[3]); });
  if (!ok) throw new Fail(400, '되살릴 수 없는 자리입니다.');
  const to = await inside(target, { mustExist: false });
  if (await exists(to)) throw new Fail(409, `${target} 자리에 이미 파일이 있습니다. 그 파일을 먼저 지우세요.`);
  await makeDir(path.dirname(to));
  await inside(path.dirname(target));
  await fs.rename(await inside(`${TRASH_DIR}/${name}`), to);
  return { file: target };
}

// ── 집기 시험 (test/sim.mjs 를 자식 프로세스로) ─────────────────
let trial = { state: 'idle' };

/** 시험 결과 줄: --json 이면 마지막 JSON 줄, 아니면 "a/b = c%" 를 읽는다. */
function readResult(out) {
  for (const line of out.trim().split('\n').reverse()) {
    try { const j = JSON.parse(line); if (j && typeof j === 'object') return j.results?.[0] ?? j; } catch {}
  }
  const m = out.match(/(\d+)\/(\d+) = (\d+)%/);
  return m ? { wins: +m[1], tries: +m[2], rate: +m[1] / +m[2] } : null;
}

async function startTrial(body) {
  if (trial.state === 'running') throw new Fail(409, '집기 시험이 이미 돌고 있습니다. 끝나거나 취소한 뒤 다시 누르세요.');
  const layouts = Math.max(1, Math.min(8, Math.round(Number(body.layouts) || 3)));
  const pattern = await idPattern();
  if (!pattern.test(String(body.id ?? ''))) throw new Fail(400, '시험할 대상 id 가 잘못됐습니다.');
  // sim.mjs 의 명령어(rules, species…)가 id 로 들어가지 않게, 실제로 있는 것만
  const kind = body.mode === 'species' ? 'monsters' : 'machines';
  const known = (body.data?.[kind] ?? (await readData(kind)).value)?.[kind] ?? [];
  if (!known.some((x) => x?.id === body.id)) throw new Fail(400, '시험할 몬스터·기계를 찾지 못했습니다. 먼저 목록에 추가하세요.');
  const args = body.mode === 'species' ? ['species', body.id, String(layouts)] : body.mode === 'machine' ? [body.id, String(layouts)] : null;
  if (!args) throw new Fail(400, '시험 종류가 잘못됐습니다.');
  // 저장하지 않은 값은 검사한 뒤 임시 폴더에 써서 넘긴다. 빠진 파일은 지금 저장된 것을 쓴다.
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'monstercrane-trial-'));
  try {
    for (const name of DATA) {
      const value = structuredClone(body.data?.[name] ?? (await readData(name)).value);
      if (value == null) continue;
      if (body.data?.[name]) { const errors = await validate(name, value, body.data, await stagedMap(body.staged ?? [])); if (errors.length) throw new Fail(422, '고칠 곳이 있어 시험하지 않았습니다.', { errors }); }
      // 꺼 둔 몬스터·기계도 시험은 할 수 있게 이번 시험에서만 켠다
      const list = value?.[name];
      if (Array.isArray(list)) for (const x of list) if (x?.id === body.id && name === (body.mode === 'species' ? 'monsters' : 'machines')) x.enabled = true;
      await fs.writeFile(path.join(dir, `${name}.json`), JSON.stringify(value));
    }
  } catch (e) { await fs.rm(dir, { recursive: true, force: true }); throw e; }
  const child = spawn(process.execPath, [path.join(ROOT, 'test', 'sim.mjs'), ...args, '--data', dir, '--json'], { cwd: ROOT, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
  const run = { state: 'running', mode: body.mode, id: body.id, layouts, started: Date.now(), out: '', err: '', child };
  trial = run;
  child.stdout.on('data', (c) => { run.out = (run.out + c).slice(-20000); });
  child.stderr.on('data', (c) => { run.err = (run.err + c).slice(-20000); });
  const timer = setTimeout(() => { run.why = 'timeout'; child.kill('SIGKILL'); }, TRIAL_LIMIT_MS);
  const finish = (code) => {
    clearTimeout(timer);
    fs.rm(dir, { recursive: true, force: true });
    if (run.state !== 'running') return;
    run.code = code;
    run.result = readResult(run.out);
    run.state = run.why === 'cancel' ? 'cancelled' : run.why === 'timeout' ? 'timeout' : run.result ? 'done' : 'failed';
    run.ended = Date.now();
  };
  child.on('exit', finish);
  child.on('error', (e) => { run.err += e.message; finish(-1); });
  return trialView();
}

function trialView() {
  const { child, out, err, ...rest } = trial;
  return { ...rest, elapsed: trial.started ? ((trial.ended ?? Date.now()) - trial.started) / 1000 : 0, log: (out ?? '').split('\n').slice(-6).join('\n'), error: trial.state === 'failed' ? (err ?? '').split('\n').filter(Boolean).slice(-4).join('\n') : undefined };
}

function cancelTrial() {
  if (trial.state !== 'running') return trialView();
  trial.why = 'cancel';
  trial.child.kill('SIGKILL');
  Object.assign(trial, { state: 'cancelled', ended: Date.now() });
  return trialView();
}

// ── 요청 ─────────────────────────────────────────────
let port = PORT_WANTED;
const hosts = () => new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
const origins = () => new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}

function tokenOk(req) {
  const t = Buffer.from(String(req.headers['x-admin-token'] ?? ''));
  const want = Buffer.from(TOKEN);
  return t.length === want.length && crypto.timingSafeEqual(t, want);
}

async function api(req, res, url) {
  if (!tokenOk(req)) throw new Fail(401, '관리 화면 토큰이 없거나 틀렸습니다. 서버를 다시 켰다면 관리 화면을 새로 고치세요.');
  const route = `${req.method} ${url.pathname}`;
  const q = url.searchParams;
  switch (route) {
    case 'GET /api/state': {
      const out = {};
      for (const name of DATA) out[name] = await readData(name);
      let ready = true;
      try { await checker(); } catch { ready = false; }
      const files = Object.fromEntries(await Promise.all(Object.entries(UPLOAD).map(async ([k, { dir }]) => [k, (await list(dir)).filter((n) => !n.startsWith('.')).map((n) => `${dir}/${n}`)])));
      files.machine.push(...(await list('models/machine')).filter((n) => n.endsWith('.glb')).map((n) => `models/machine/${n}`)); // Blender 버전 기본 기계
      // 게임 버전 카드용: 받는 모델 파일 크기
      const sizes = {};
      for (const dir of ['models/dolls', 'models/machine', 'models/custom', 'models/machine/custom', 'assets/backdrop']) for (const n of await list(dir)) if (n.endsWith('.glb')) { const st = await fs.stat(path.join(ROOT, dir, n)).catch(() => null); if (st?.isFile()) sizes[`${dir}/${n}`] = st.size; }
      return { ...out, checker: ready, files, sizes };
    }
    case 'POST /api/save': { const body = await readJson(req); return serial(() => saveData(body.changes, body.staged ?? [])); }
    case 'GET /api/staged': { // 저장 전 미리보기용으로 임시 파일을 그대로 돌려준다
      const [rel, abs] = [...(await stagedMap([q.get('name')]))][0];
      res.writeHead(200, { 'content-type': MIME[path.extname(rel)] ?? 'application/octet-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      res.end(await fs.readFile(abs));
      return SENT;
    }
    case 'GET /api/machine-model': {
      const staged = q.get('staged') ? await stagedMap([q.get('staged')]) : new Map();
      const rel = q.get('file');
      if (!/^models\/machine\/(custom\/)?[a-z0-9][a-z0-9_-]*\.glb$/.test(rel ?? '')) throw new Fail(400, '기계 모델 경로가 잘못됐습니다.');
      return machineInfoOf(rel, staged);
    }
    case 'POST /api/upload': return serial(() => upload(req, q));
    case 'POST /api/delete': { const body = await readJson(req); return serial(() => removeFile(body)); }
    case 'GET /api/history': return history();
    case 'POST /api/restore': { const body = await readJson(req); return serial(() => restore(body)); }
    case 'POST /api/untrash': { const body = await readJson(req); return serial(() => untrash(body)); }
    case 'POST /api/trial': return startTrial(await readJson(req));
    case 'GET /api/trial': return trialView();
    case 'DELETE /api/trial': return cancelTrial();
  }
  throw new Fail(404, '없는 요청');
}

async function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new Fail(405, '읽기만 됩니다.');
  let rel;
  try { rel = decodeURIComponent(url.pathname).slice(1); } catch { throw new Fail(400, '잘못된 주소'); }
  let base = ROOT;
  if (rel === 'admin') { res.writeHead(301, { location: '/admin/' }); return res.end(); }
  if (rel.startsWith('admin/')) { base = ADMIN_DIR; rel = rel.slice(6); }
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  // 관리 서버 소스와 문서는 내보내지 않는다(/admin/ 으로도, /tools/admin/ 으로도)
  if (!staticAllowed(rel) || (/\.(mjs|md)$/.test(rel) && (base === ADMIN_DIR || rel.startsWith('tools/admin/')))) throw new Fail(404, '없는 파일');
  const abs = path.resolve(base, rel);
  const realBase = await fs.realpath(base);
  let real;
  try { real = await fs.realpath(abs); } catch { throw new Fail(404, '없는 파일'); }
  if (!real.startsWith(realBase + path.sep)) throw new Fail(404, '없는 파일');
  const st = await fs.stat(real);
  if (st.isDirectory()) { res.writeHead(301, { location: url.pathname + '/' + url.search }); return res.end(); } // /blender → /blender/ (python http.server 처럼)
  if (!st.isFile()) throw new Fail(404, '없는 파일');
  const type = MIME[path.extname(real).toLowerCase()] ?? 'application/octet-stream';
  let body = await fs.readFile(real);
  if (base === ADMIN_DIR && rel === 'index.html') body = body.toString('utf8').replace('__ADMIN_TOKEN__', TOKEN);
  // 관리 화면(토큰이 든 쪽)은 저장하지 않게, 나머지는 고친 즉시 다시 받게(no-cache + Last-Modified)
  const head = { 'content-type': type, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
  if (base === ADMIN_DIR) head['cache-control'] = 'no-store';
  else {
    head['cache-control'] = 'no-cache'; head['last-modified'] = st.mtime.toUTCString();
    const since = Date.parse(req.headers['if-modified-since'] ?? '');
    if (since && Math.floor(st.mtimeMs / 1000) * 1000 <= since) { res.writeHead(304, head); return res.end(); }
  }
  res.writeHead(200, head);
  res.end(req.method === 'HEAD' ? undefined : body);
}

const server = http.createServer(async (req, res) => {
  // 다른 사이트가 관리 화면을 투명 iframe 으로 덮어 누르게 하지 못하게(같은 주소의 미리보기 iframe 은 된다)
  res.setHeader('content-security-policy', "frame-ancestors 'self'");
  res.setHeader('x-frame-options', 'SAMEORIGIN');
  try {
    // 다른 이름(DNS 리바인딩)이나 다른 웹페이지에서 온 요청을 막는다
    if (!hosts().has(req.headers.host ?? '')) throw new Fail(421, `http://localhost:${port} 이나 http://127.0.0.1:${port} 주소로 여세요.`);
    const origin = req.headers.origin;
    if (origin && !origins().has(origin)) throw new Fail(403, '다른 사이트에서 온 요청은 받지 않습니다.');
    if (req.method !== 'GET' && req.method !== 'HEAD' && !origin) throw new Fail(403, '출처(Origin) 없는 변경 요청은 받지 않습니다.');
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    if (url.pathname.startsWith('/api/')) { const out = await api(req, res, url); return out === SENT ? undefined : send(res, 200, out); }
    await serveStatic(req, res, url);
  } catch (e) {
    if (!(e instanceof Fail)) console.error(e);
    if (res.headersSent) return res.end();
    const status = e instanceof Fail ? e.status : 500;
    send(res, status, { error: e instanceof Fail ? e.message : '서버 오류: ' + e.message, ...(e.extra ?? {}) });
  }
});

await fs.rm(path.join(ROOT, STAGE_DIR), { recursive: true, force: true }); // 저장하지 않고 닫은 창이 남긴 임시 파일
server.listen(PORT_WANTED, '127.0.0.1', () => {
  port = server.address().port;
  console.log(`게임: http://127.0.0.1:${port}/  (http://localhost:${port}/ 도 됨)`);
  console.log(`Blender 버전: http://127.0.0.1:${port}/blender/`);
  console.log(`관리 화면: http://127.0.0.1:${port}/admin/`);
  console.log(`프로젝트: ${path.basename(ROOT)} · 끄려면 Ctrl+C`);
});
const stop = () => { if (trial.state === 'running') trial.child.kill('SIGKILL'); server.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
