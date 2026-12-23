// 게임 데이터(data/*.json) 읽기와 검사. 게임·테스트·관리 화면이 함께 쓴다.
// parse* 는 DOM·three·파일을 모르는 순수 함수다. 잘못된 항목만 빼고 이유를 errors에 남긴다.
import { SPECIES as BUILTIN } from './dolls.js';

export const ELEMENTS = ['불', '물', '풀', '전기', '얼음', '바위', '바람', '소리', '달', '별'];
export const ID_PATTERN = /^[a-z][a-z0-9-]{1,31}$/;
export const VERSIONS = ['code', 'blender'];
const range = (min, max, step) => ({ min, max, step });
/** 숫자 칸의 최소·최대·간격, 글자 칸의 최대 길이. */
export const LIMITS = {
  monster: { weight: range(0.05, 5, 0.05), grab: range(0.5, 2, 0.05) }, // grab: 추가 몬스터가 잡히는 정도. 0.5 어려움, 1 보통, 2 쉬움
  model: { scale: range(0.01, 100, 0.01), rotate: range(-180, 180, 1), offset: range(-3, 3, 0.01) }, // rotate는 도(°)
  collider: { p: range(-1.5, 1.5, 0.01), r: range(0.03, 1.2, 0.01), count: range(1, 16, 1) },
  machine: { s: range(0.5, 2, 0.01), count: range(1, 80, 1), points: range(1, 1000, 1), w: range(4, 14, 0.1), d: range(3, 10, 0.1), h: range(4, 12, 0.1), grip: range(0.02, 1, 0.01) },
  kinds: range(1, 20, 1), // 한 판에 나오는 몬스터 종류의 최대
  turnSeconds: range(5, 120, 1),
  shakes: range(0, 5, 1), // 한 판에 기계를 흔들 수 있는 횟수. 0이면 끔
  light: { strength: range(0.1, 3, 0.05) },
  text: { name: 12, note: 80, sign: 12, backdropName: 20 },
  resultUrl: 300,
  en: { name: 18, note: 110, sign: 18 }, // 영어는 같은 뜻이라도 길다
};
/** 유리 상자는 인형·집게 크기(s)의 이 배수보다 커야 구멍과 집게가 들어간다. */
export const ROOM = { w: 5.5, d: 4.2, h: 5 };
/** 더미 꼭대기가 올라간 집게의 발끝보다 0.5s쯤 아래에 머무는 인형 수. 더미 높이는 실제로 쌓아 재서 2.5 x 수 x s³ / 바닥 + 1.65s로 맞췄다. */
export const roomFor = ({ w, d, h, s }) => Math.max(1, Math.floor(((w * d - (2.05 * s) ** 2) * (h - 4.4 * s)) / (2.5 * s ** 3)));

const FILES = {
  monster: /^models\/custom\/[a-z0-9][a-z0-9_-]*\.glb$/,
  machine: /^models\/machine\/(custom\/)?[a-z0-9][a-z0-9_-]*\.glb$/,
  image: /^assets\/backdrop\/[a-z0-9][a-z0-9_-]*\.(webp|jpg|png)$/,
  glb: /^assets\/backdrop\/[a-z0-9][a-z0-9_-]*\.glb$/,
};
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** 한 항목의 칸을 읽으며 문제를 모은다. */
function reader(raw, id, errors) {
  const bad = (field, message) => { errors.push({ id, field, message }); return undefined; };
  const number = (v, { min, max, step }, field) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) return bad(field, `${min}부터 ${max} 사이 숫자여야 해요`);
    return step === 1 && !Number.isInteger(v) ? bad(field, '소수점 없는 수여야 해요') : v;
  };
  return {
    bad, number,
    num: (key, limit, field = key) => number(raw[key], limit, field),
    text: (key, max, empty = false) => {
      const v = typeof raw[key] === 'string' ? raw[key].trim() : null;
      if (v === null || (!v && !empty)) return bad(key, '글자를 넣어 주세요');
      return [...v].length > max ? bad(key, `${max}자까지 넣을 수 있어요`) : v;
    },
    /** 선택 항목 en: { en: { 채운 칸만 } }. 없거나 모두 비었으면 {}라서 그 칸은 한국어가 대신한다. */
    en: (keys) => {
      if (raw.en === undefined || raw.en === null) return {};
      if (!isObject(raw.en)) { bad('en', '영어 문구를 읽을 수 없어요'); return {}; }
      const out = {};
      for (const key of keys) {
        const v = raw.en[key] ?? '';
        if (typeof v !== 'string') bad(`en.${key}`, '글자를 넣어 주세요');
        else if ([...v.trim()].length > LIMITS.en[key]) bad(`en.${key}`, `영어는 ${LIMITS.en[key]}자까지 넣을 수 있어요`);
        else if (v.trim()) out[key] = v.trim();
      }
      return Object.keys(out).length ? { en: out } : {};
    },
    vec: (v, limit, field) => (Array.isArray(v) && v.length === 3 ? v.map((n) => number(n, limit, field)) : bad(field, '숫자 세 개가 필요해요')),
    flag: (key, fallback) => (raw[key] === undefined ? fallback : typeof raw[key] === 'boolean' ? raw[key] : bad(key, '켜기나 끄기여야 해요')),
    file: (v, kind, preview) => (typeof v === 'string' && (FILES[kind].test(v) || (preview && v.startsWith('blob:'))) ? v : bad(kind === 'image' || kind === 'glb' ? 'file' : 'model', '쓸 수 없는 파일 경로예요')),
    colors: (keys) => Object.fromEntries(keys.map((k) => [k, /^#[0-9a-f]{6}$/i.test(raw.colors?.[k]) ? raw.colors[k] : bad(`colors.${k}`, '#rrggbb 꼴의 색이어야 해요')])),
  };
}

/** 목록 하나를 훑는다. read(원본, 도우미)가 만든 값은 문제가 하나도 없을 때만 남는다. */
function parseList(raw, key, read) {
  const errors = [], list = [], seen = new Set();
  if (!isObject(raw) || raw.version !== 1 || !Array.isArray(raw[key])) return { value: null, errors: [{ id: null, field: null, message: `${key} 데이터 파일을 읽을 수 없어요` }] };
  for (const item of raw[key]) {
    const id = isObject(item) && typeof item.id === 'string' ? item.id : null, before = errors.length;
    if (!id || !ID_PATTERN.test(id)) { errors.push({ id, field: 'id', message: '아이디는 영어 소문자로 시작하고 소문자·숫자·붙임표만 2~32자여야 해요' }); continue; }
    if (seen.has(id)) { errors.push({ id, field: 'id', message: '같은 아이디가 이미 있어요' }); continue; }
    seen.add(id);
    const value = read(item, reader(item, id, errors));
    if (errors.length === before) list.push(value);
  }
  return { value: { version: 1, [key]: list }, errors };
}

const isBuiltin = (id) => BUILTIN.some((k) => k.id === id);

/** preview: 아직 저장하지 않은 파일(blob: 주소)도 받는다. */
export function parseMonsters(raw, { preview = false } = {}) {
  return parseList(raw, 'monsters', (m, r) => {
    const out = { id: m.id, name: r.text('name', LIMITS.text.name), element: ELEMENTS.includes(m.element) ? m.element : r.bad('element', '속성을 골라 주세요'), note: r.text('note', LIMITS.text.note, true), weight: r.num('weight', LIMITS.monster.weight), enabled: r.flag('enabled', true), ...r.en(['name', 'note']) };
    if (m.versions !== undefined) out.versions = Array.isArray(m.versions) && m.versions.length && m.versions.every((v) => VERSIONS.includes(v)) ? [...new Set(m.versions)] : r.bad('versions', '나올 버전을 하나 이상 골라 주세요');
    if (m.model === undefined || m.model === null) { if (!isBuiltin(m.id)) r.bad('model', '모델 파일이 필요해요'); return out; }
    if (isBuiltin(m.id)) { r.bad('id', '기본 몬스터가 쓰는 아이디예요'); return out; }
    if (!isObject(m.model)) { r.bad('model', '모델 설정을 읽을 수 없어요'); return out; }
    out.model = { file: r.file(m.model.file, 'monster', preview), scale: r.number(m.model.scale ?? 1, LIMITS.model.scale, 'model.scale'), rotate: r.vec(m.model.rotate ?? [0, 0, 0], LIMITS.model.rotate, 'model.rotate'), offset: r.vec(m.model.offset ?? [0, 0, 0], LIMITS.model.offset, 'model.offset'), fur: m.model.fur === true };
    out.grab = r.number(m.grab ?? 1, LIMITS.monster.grab, 'grab');
    const { count, p, r: radius } = LIMITS.collider;
    if (!Array.isArray(m.colliders) || m.colliders.length < count.min || m.colliders.length > count.max) { r.bad('colliders', `충돌 모양은 ${count.min}개에서 ${count.max}개까지예요`); return out; }
    out.colliders = m.colliders.map((c, i) => {
      const at = `colliders.${i}`;
      if (c?.type === 'ball') return { type: 'ball', p: r.vec(c.p, p, at), r: r.number(c.r, radius, at) };
      if (c?.type !== 'capsule') return r.bad(at, '충돌 모양은 공이나 캡슐이어야 해요');
      const q = { type: 'capsule', a: r.vec(c.a, p, at), b: r.vec(c.b, p, at), r: r.number(c.r, radius, at) };
      if (q.a && q.b && Math.hypot(...q.a.map((v, k) => v - q.b[k])) < 0.01) r.bad(at, '캡슐의 두 끝이 같은 자리예요');
      return q;
    });
    return out;
  });
}

export function parseMachines(raw, monsterIds, { preview = false } = {}) {
  const errors = [], out = parseList(raw, 'machines', (m, r) => {
    const L = LIMITS.machine, v = { id: m.id, name: r.text('name', LIMITS.text.name), enabled: r.flag('enabled', true), ...r.en(['name', 'sign']) };
    for (const key of Object.keys(L)) v[key] = r.num(key, L[key]);
    v.kinds = m.kinds === undefined ? 9 : r.num('kinds', LIMITS.kinds);
    for (const [key, k] of Object.entries(ROOM)) if (v[key] < k * v.s) r.bad(key, `인형 크기 ${v.s}에는 ${(k * v.s).toFixed(1)} 이상이어야 해요`);
    const most = roomFor(v);
    if (v.count > most) r.bad('count', `이 크기에는 ${most}마리까지 들어가요`);
    v.backdrop = typeof m.backdrop === 'string' && ID_PATTERN.test(m.backdrop) ? m.backdrop : r.bad('backdrop', '배경을 골라 주세요');
    v.sign = r.text('sign', LIMITS.text.sign);
    v.colors = r.colors(['body', 'roof', 'panel']);
    v.monsters = null;
    if (m.monsters !== undefined && m.monsters !== null) {
      if (!Array.isArray(m.monsters)) r.bad('monsters', '나올 몬스터 목록을 읽을 수 없어요');
      else {
        v.monsters = [...new Set(m.monsters)].filter((id) => monsterIds.includes(id));
        for (const id of m.monsters) if (!monsterIds.includes(id)) errors.push({ id: m.id, field: 'monsters', message: `없는 몬스터를 뺐어요: ${id}` }); // 기계는 남긴다
        if (!v.monsters.length) r.bad('monsters', '나올 몬스터를 하나 이상 골라 주세요');
      }
    }
    v.model = m.model === undefined || m.model === null ? null : m.model === 'code' ? 'code' : r.file(m.model, 'machine', preview);
    return v;
  });
  if (out.value) {
    const top = reader(raw, null, errors), seconds = top.num('turnSeconds', LIMITS.turnSeconds), shakes = raw.shakes === undefined ? 2 : top.num('shakes', LIMITS.shakes);
    out.value = { version: 1, turnSeconds: seconds ?? 30, shakes: shakes ?? 2, machines: out.value.machines };
  }
  return { value: out.value, errors: [...out.errors, ...errors] };
}

export function parseBackdrops(raw, { preview = false } = {}) {
  return parseList(raw, 'backdrops', (b, r) => {
    const out = { id: b.id, name: r.text('name', LIMITS.text.backdropName), type: b.type };
    if (b.type === 'builtin') out.colors = r.colors(['wall', 'floor', 'awning']);
    else if (b.type === 'image' || b.type === 'glb') out.file = r.file(b.file, b.type, preview);
    else r.bad('type', '배경 종류를 골라 주세요');
    if (b.light !== undefined) out.light = { color: /^#[0-9a-f]{6}$/i.test(b.light?.color) ? b.light.color : r.bad('light.color', '#rrggbb 꼴의 색이어야 해요'), strength: r.number(b.light?.strength, LIMITS.light.strength, 'light.strength') };
    return out;
  });
}

const GAME = { version: 1, default: 'code', machine: 'mid', choose: false, result: { url: '' } };
/** 처음 열 버전·기계와, 플레이어가 그것을 바꿀 수 있는지. 틀린 칸은 그 칸만 처음 값으로 둔다. */
export function parseGame(raw) {
  if (!isObject(raw) || raw.version !== 1) return { value: null, errors: [{ id: null, field: null, message: 'game 데이터 파일을 읽을 수 없어요' }] };
  const errors = [], r = reader(raw, null, errors);
  const version = VERSIONS.includes(raw.default) ? raw.default : r.bad('default', '기본 버전은 code나 blender여야 해요');
  const machine = typeof raw.machine === 'string' && ID_PATTERN.test(raw.machine) ? raw.machine : r.bad('machine', '처음 열 기계를 골라 주세요');
  return { value: { version: 1, default: version ?? GAME.default, machine: machine ?? GAME.machine, choose: r.flag('choose', GAME.choose) ?? GAME.choose, result: { url: resultUrl(raw.result, r) } }, errors };
}
/** 결과를 받는 주소비면 혼자 하는 게임. https만, 개발용 http://localhost·127.0.0.1은 예외. 누구나 보는 값이라 사용자 이름·비밀번호가 든 주소는 받지 않는다. */
function resultUrl(raw, r) {
  if (raw === undefined) return '';
  const url = isObject(raw) ? raw.url ?? '' : null;
  if (url === '') return '';
  let u = null;
  try { u = typeof url === 'string' && url.length <= LIMITS.resultUrl ? new URL(url) : null; } catch { /* 아래에서 알린다 */ }
  if (!u) return r.bad('result.url', `${LIMITS.resultUrl}자 안의 https:// 주소여야 해요`) ?? '';
  if (u.username || u.password) return r.bad('result.url', '주소에 사용자 이름이나 비밀번호를 넣지 마세요') ?? '';
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))) return r.bad('result.url', 'https:// 로 시작하는 주소여야 해요(개발용 http://localhost 는 돼요)') ?? '';
  return url;
}

// ── 게임이 쓰는 살아 있는 목록 ───────────────────────────
/** 이 버전에 켜진 몬스터. 기본 몬스터에는 dolls.js의 모양이 합쳐져 있다. */
export let MONSTERS = [];
/** 켜진 기계. species(나올 몬스터), look(배경), turnSeconds·shakes가 붙어 있다. */
export let MACHINES = [];
export const isRare = (monster) => monster.weight < 0.5;
const INK = { 불: '#b83a1c', 물: '#1c6296', 풀: '#2b7f42', 전기: '#a62a50', 얼음: '#4f5fae', 바위: '#8a5a22', 바람: '#17777c', 소리: '#6243ab', 달: '#343c8c', 별: '#a8541f' };

/** 원본 세 개를 검사해 목록을 채운다. lang이 'en'이면 en에 채운 칸이 한국어를 덮는다. 게임을 열 수 없을 만큼 깨졌으면 lang.js의 문구 키를 던진다. */
export function applyData(raw, { version = 'code', preview = false, lang = 'ko' } = {}) {
  const local = (item) => (lang === 'en' ? { ...item, ...item.en } : item);
  const monsters = parseMonsters(raw.monsters, { preview }), machines = parseMachines(raw.machines, monsters.value?.monsters.map((k) => k.id) ?? [], { preview }), backdrops = parseBackdrops(raw.backdrops, { preview });
  const errors = [...monsters.errors, ...machines.errors, ...backdrops.errors];
  for (const e of errors) console.warn(`데이터: ${[e.id, e.field, e.message].filter(Boolean).join(' / ')}`);
  if (!monsters.value || !machines.value || !backdrops.value?.backdrops.length) throw new Error('dataBroken');
  const list = monsters.value.monsters.filter((k) => k.enabled && (!k.versions || k.versions.includes(version)))
    .map((k) => ({ ink: INK[k.element], tint: INK[k.element], ...BUILTIN.find((b) => b.id === k.id), ...local(k) }));
  const looks = backdrops.value.backdrops, open = machines.value.machines.filter((m) => m.enabled).map((m) => {
    const look = looks.find((b) => b.id === m.backdrop);
    if (!look) console.warn(`데이터: ${m.id} / backdrop / 없는 배경이라 ${looks[0].name}(으)로 바꿨어요`);
    return { ...local(m), turnSeconds: machines.value.turnSeconds, shakes: machines.value.shakes, look: look ?? looks[0], species: list.filter((k) => !m.monsters || m.monsters.includes(k.id)) };
  }).filter((m) => m.species.length || console.warn(`데이터: ${m.id} / 나올 몬스터가 모두 꺼져 있어 뺐어요`));
  if (!open.length) throw new Error('noMachine');
  MONSTERS = list; MACHINES = open;
}
/** 모델을 못 읽은 몬스터를 이번 판에서 뺀다. */
export function dropMonster(id) {
  MONSTERS = MONSTERS.filter((k) => k.id !== id);
  for (const m of MACHINES) m.species = m.species.filter((k) => k.id !== id);
}

const fetchJson = async (name) => {
  const url = new URL(`../data/${name}.json`, import.meta.url);
  const r = await fetch(url, { cache: 'no-cache' }).catch(() => new Promise((ok) => setTimeout(ok, 500)).then(() => fetch(url, { cache: 'no-cache' }))); // 연결이 끊기면 한 번 더. HTTP 오류는 그대로
  if (!r.ok) throw new Error('dataMissing');
  return r.json().catch(() => null); // 깨진 파일은 applyData가 안내한다
};
/** data/game.json. 파일이 없거나 깨졌으면 처음 값으로 연다. */
export async function loadGame(read = fetchJson) {
  const { value, errors } = parseGame(await read('game').catch(() => null));
  for (const e of errors) console.warn(`데이터: ${[e.field, e.message].filter(Boolean).join(' / ')}`);
  return value ?? GAME;
}
/** data/*.json을 읽어 목록을 채운다. node에서는 read(이름)으로 파일을 읽어 넘긴다. */
export async function loadData({ version, lang, read = fetchJson, preview = false } = {}) {
  const [monsters, machines, backdrops] = await Promise.all(['monsters', 'machines', 'backdrops'].map(read));
  applyData({ monsters, machines, backdrops }, { version, lang, preview });
}
