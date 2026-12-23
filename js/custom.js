// 관리 화면에서 이 브라우저에 저장한 설정. main.js 는 localStorage 표시가 있을 때만 이 파일을 부른다.
// 바꾼 항목만 IndexedDB 에 두고 공개 데이터 위에 덮는다. 손대지 않은 항목은 공개본이 바뀌면 새 값을 따른다.
import { parseBackdrops, parseGame, parseMachines, parseMonsters } from './data.js';

export const MARK = 'monstercrane.custom'; // main.js 도 이 이름을 본다
export const FORMAT = 1;
export const NAMES = ['game', 'monsters', 'machines', 'backdrops'];
const DB = 'monstercrane-custom', STORE = 'kv', KEY = 'saved';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** base 에서 edited 로 바뀐 것만: 위 칸(top·drop)과 id 별 항목(items, 지운 것은 null). */
export function diff(name, base, edited) {
  const out = { top: {}, drop: [], items: {} };
  for (const k of Object.keys(edited ?? {})) if (k !== name && !same(base?.[k], edited[k])) out.top[k] = edited[k];
  for (const k of Object.keys(base ?? {})) if (k !== name && !(k in (edited ?? {}))) out.drop.push(k);
  const news = edited?.[name], olds = base?.[name] ?? [];
  if (Array.isArray(news)) {
    for (const x of news) { const o = olds.find((y) => y?.id === x.id); if (!o || !same(o, x)) out.items[x.id] = x; }
    for (const o of olds) if (!news.some((x) => x.id === o?.id)) out.items[o.id] = null;
  }
  return out;
}
export const isEmpty = (d) => !d || (!Object.keys(d.top).length && !d.drop.length && !Object.keys(d.items).length);

/** 공개 데이터(base) 위에 바꾼 것(d)을 덮는다. 새 항목은 끝에 붙는다. */
export function merge(name, base, d) {
  if (!d) return base;
  const out = { ...base, ...d.top };
  for (const k of d.drop) delete out[k];
  if (Array.isArray(base?.[name]) || Object.keys(d.items).length) {
    const list = (base?.[name] ?? []).filter((x) => d.items[x.id] !== null).map((x) => d.items[x.id] ?? x);
    for (const [id, x] of Object.entries(d.items)) if (x && !list.some((y) => y.id === id)) list.push(x);
    out[name] = list;
  }
  return out;
}

/** 데이터가 가리키는 파일 경로들. */
export function filesOf(data) {
  const out = new Set();
  for (const m of data.monsters?.monsters ?? []) if (typeof m?.model?.file === 'string') out.add(m.model.file);
  for (const m of data.machines?.machines ?? []) if (typeof m?.model === 'string' && m.model !== 'code') out.add(m.model);
  for (const b of data.backdrops?.backdrops ?? []) if (typeof b?.file === 'string') out.add(b.file);
  return out;
}

/** 공개 데이터 + 저장한 것 → 게임이 읽을 데이터. 올린 파일은 urlOf(경로, Blob)로 바꾼다. 검사에 걸리면 errors 가 찬다. */
export function combine(base, saved, urlOf) {
  if (saved?.format !== FORMAT || typeof saved.changes !== 'object' || !saved.changes) return { data: null, errors: [{ message: '저장한 설정의 형식이 달라요' }] };
  const data = {};
  for (const n of NAMES) data[n] = structuredClone(merge(n, base[n], saved.changes[n]));
  const url = (p) => (typeof p === 'string' && saved.files?.[p] instanceof Blob ? urlOf(p, saved.files[p]) : p);
  for (const m of data.monsters?.monsters ?? []) if (m?.model) m.model.file = url(m.model.file);
  for (const m of data.machines?.machines ?? []) if (m?.model) m.model = url(m.model);
  for (const b of data.backdrops?.backdrops ?? []) if (b?.file) b.file = url(b.file);
  const monsters = parseMonsters(data.monsters, { preview: true });
  const errors = [...monsters.errors, ...parseMachines(data.machines, monsters.value?.monsters.map((k) => k.id) ?? [], { preview: true }).errors, ...parseBackdrops(data.backdrops, { preview: true }).errors, ...(data.game ? parseGame(data.game).errors : [])];
  if (!monsters.value) errors.push({ message: '몬스터 설정을 읽지 못했어요' });
  return { data, errors };
}

// ── IndexedDB ──
function open() {
  return new Promise((done, fail) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => done(r.result);
    r.onerror = () => fail(r.error);
    r.onblocked = () => fail(new Error('blocked'));
  });
}
async function run(mode, fn) {
  const db = await open();
  try {
    return await new Promise((done, fail) => {
      const t = db.transaction(STORE, mode), req = fn(t.objectStore(STORE));
      t.oncomplete = () => done(req.result);
      t.onerror = t.onabort = () => fail(t.error ?? new Error('aborted'));
    });
  } finally { db.close(); }
}
/** { format, changes: { 이름: diff }, files: { 경로: Blob } } 또는 undefined */
export const readSaved = () => run('readonly', (s) => s.get(KEY));
/** 쓰기가 끝난 뒤에 표시를 단다(반쯤 쓴 것을 게임이 읽지 않게). */
export async function writeSaved(saved) { await run('readwrite', (s) => s.put(saved, KEY)); localStorage.setItem(MARK, String(FORMAT)); }
/** 표시부터 뗀다. */
export async function clearSaved() { localStorage.removeItem(MARK); await run('readwrite', (s) => s.delete(KEY)); }

const fetchBase = async (name) => {
  const r = await fetch(new URL(`../data/${name}.json`, import.meta.url), { cache: 'no-cache' });
  if (!r.ok) { if (name === 'game') return null; throw new Error('dataMissing'); }
  return r.json();
};

/** 게임용 read(이름). 저장한 설정이 깨졌거나 검사에 걸리면 던진다(main.js 가 원래 설정으로 연다). */
export async function customReader() {
  const saved = await readSaved();
  const base = Object.fromEntries(await Promise.all(NAMES.map(async (n) => [n, await fetchBase(n)])));
  const { data, errors } = combine(base, saved, (_, blob) => URL.createObjectURL(blob));
  if (errors.length) throw new Error(`저장한 설정에 문제가 있어요: ${errors.slice(0, 3).map((e) => [e.id, e.field, e.message].filter(Boolean).join(' / ')).join(', ')}`);
  return async (name) => data[name];
}
