// 관리 화면(서버 없음). 저장 전 값(draft)을 고치고, 같은 검사(js/data.js)로 칸 옆에 고칠 곳을 보이고,
// 이 브라우저의 IndexedDB 에 바꾼 항목만 저장한다(js/custom.js). 게임은 그 브라우저에서만 저장한 설정으로 열린다.
import { ELEMENTS, ID_PATTERN, LIMITS, isRare, parseBackdrops, parseGame, parseMachines, parseMonsters, roomFor } from '../js/data.js';
import { NO_MODEL, SPECIES, colliders as shapesOf } from '../js/dolls.js';
import { dollModels, dropParts, loadDolls } from '../js/models.js';
import { FORMAT, clearSaved, diff, filesOf, isEmpty, merge, readSaved, writeSaved } from '../js/custom.js';
import { LIMIT, checkUpload, machineInfo } from './checks.js';
import { formatJson, zip } from './zip.js';
import { Viewer, autoPlace, loadModel, placement, trianglesOf } from './viewer.js';
import { fitColliders } from './fit.js';

const $ = (id) => document.getElementById(id);
const FILES = ['game', 'monsters', 'machines', 'backdrops'];
const LABEL = { game: '게임', monsters: '몬스터', machines: '기계', backdrops: '배경' };
const GAME_DEFAULT = { version: 1, default: 'code' }; // data/game.json 이 없을 때(옛 저장 기록 포함)
const S = { staged: new Map(), blobs: new Map(), savedFiles: {}, base: {}, hasSaved: false, machineInfo: {}, version: 'code', saved: {}, draft: {}, files: {}, sel: {}, tab: 'game', lang: 'ko', stage: 'model', bthumbs: new Map(), sizes: {}, errors: {}, scenes: new Map(), info: {}, thumbs: new Map(), shape: -1, overlay: true, trial: null, flow: {} };
const clone = (v) => structuredClone(v);
const r3 = (x) => Math.round(x * 1000) / 1000;

// ── 도우미 ─────────────────────────────────────────
const PROPS = new Set(['value', 'checked', 'disabled', 'open', 'textContent', 'htmlFor', 'selected', 'indeterminate']);
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((x) => x != null && x !== false));
  return el;
}
let uid = 0;
const nextId = () => `f${++uid}`;

/** 게임 폴더 기준 경로 → 주소(로컬이든 공개 주소의 하위 경로든). */
const at = (p) => new URL(`../${p}`, import.meta.url).href;
const MIME = { glb: 'model/gltf-binary', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

// ── 올린 파일(저장 전에는 이 창의 메모리에만) ──────────────────
/** 파일을 검사한다. 통과하면 { file(데이터에 적을 경로), blob, warnings, machine, triangles, bytes }. */
async function upload(kind, id, file) {
  if (file.size > LIMIT.model) throw new Error(`파일이 너무 큽니다. ${LIMIT.model / 1024 / 1024}MB 까지 올릴 수 있습니다.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const up = checkUpload({ kind, id, name: file.name }, bytes, ID_PATTERN);
  return { ...up, blob: new Blob([bytes], { type: MIME[up.ext] }), bytes: bytes.length };
}
/** 올린 파일을 기억하고, 미리보기에 쓸 blob: 주소를 만든다. */
function stage(up) {
  const old = S.blobs.get(up.file);
  if (old) URL.revokeObjectURL(old);
  S.staged.set(up.file, up.blob);
  S.blobs.set(up.file, URL.createObjectURL(up.blob));
}
/** 파일 경로 → 지금 보여 줄 주소(저장 전이면 blob:). */
const urlOf = (file) => S.blobs.get(file) ?? file;
/** 미리보기용 사본: 저장 전 파일 경로를 blob: 주소로 바꾼다. */
function withBlobs(file, value) {
  const v = clone(value);
  if (file === 'monsters') for (const m of v.monsters) if (m.model) m.model.file = urlOf(m.model.file);
  if (file === 'machines') for (const m of v.machines) if (m.model) m.model = urlOf(m.model);
  if (file === 'backdrops') for (const b of v.backdrops) if (b.file) b.file = urlOf(b.file);
  return v;
}
const anyDirty = () => FILES.some(isDirty) || S.staged.size > 0;
let leaving = false; // "처음으로"가 새로 고칠 때는 묻지 않는다

let toastTimer;
function toast(text, bad = false, ms = 5200) {
  const t = $('toast');
  t.textContent = text; t.className = bad ? 'bad' : ''; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

function confirmBox(title, text, ok) {
  const d = $('confirm');
  $('confirmTitle').textContent = title; $('confirmText').textContent = text; $('confirmOk').textContent = ok;
  d.returnValue = '';
  d.showModal();
  return new Promise((done) => d.addEventListener('close', () => done(d.returnValue === 'ok'), { once: true }));
}

// ── 검사와 저장 안 한 변경 ─────────────────────────────
const items = (file) => S.draft[file]?.[file] ?? [];
const find = (file, id) => items(file).find((x) => x.id === id);
const isDirty = (f) => JSON.stringify(S.draft[f]) !== JSON.stringify(S.saved[f]);
const isBuiltin = (id) => SPECIES.some((k) => k.id === id);

function check() {
  const ids = items('monsters').map((x) => x.id), looks = items('backdrops').map((x) => x.id);
  S.errors = {
    monsters: parseMonsters(S.draft.monsters).errors,
    machines: [...parseMachines(S.draft.machines, ids).errors, ...items('machines').filter((m) => !looks.includes(m.backdrop)).map((m) => ({ id: m.id, field: 'backdrop', message: '없는 배경이에요. 배경을 다시 골라 주세요' }))],
    backdrops: parseBackdrops(S.draft.backdrops).errors,
    game: parseGame(S.draft.game).errors,
  };
  // 시작 기계는 켜진 기계여야 한다(checks.js 가 브라우저에서 같은 것을 본다)
  const start = S.draft.game?.machine, on = items('machines').filter((m) => m.enabled !== false).map((m) => m.id);
  if (start !== undefined && !on.includes(start)) {
    S.errors.game.push({ id: null, field: 'machine', message: '켜진 기계 중에서 시작 기계를 골라 주세요' });
    if (find('machines', start)) S.errors.machines.push({ id: start, field: 'enabled', message: '게임의 시작 기계라 끌 수 없어요. 게임 탭에서 시작 기계를 먼저 바꿔 주세요' });
  }
  for (const m of items('machines')) { const why = m.model && m.model !== 'code' && machineProblem(S.machineInfo[m.model], m); if (why) S.errors.machines.push({ id: m.id, field: 'model', message: why }); }
}

/** 게임(js/scene.js)이 기계 모델을 버리는 조건. 저장할 때 checks.js 가 브라우저에서 같은 조건을 본다. */
function machineProblem(info, m) {
  if (!info) return null;
  if (info.missing?.length) return `꼭 필요한 부품(노드) ${info.missing.join(', ')} 이(가) 없어요. MACHINE.md 의 이름 규칙대로 다시 내보내세요`;
  if (!info.floor) return '바닥(floor) 노드에 모양이 없어 안쪽 크기를 잴 수 없어요';
  const [fw, fd] = info.floor;
  if (Math.abs(fw - m.w) > m.w * 0.03 || Math.abs(fd - m.d) > m.d * 0.03) return `모델 바닥(가로 ${fw} × 깊이 ${fd})이 안쪽 크기(${m.w} × ${m.d})와 3% 넘게 달라요. "크기와 기계 모델(고급)"의 안쪽 가로·깊이를 모델에 맞추세요`;
  return null;
}
async function learnMachine(file) {
  if (!file || file === 'code' || S.machineInfo[file]) return;
  try {
    const blob = S.staged.get(file) ?? S.savedFiles[file];
    const buf = blob ? await blob.arrayBuffer() : await (await fetch(at(file))).arrayBuffer();
    S.machineInfo[file] = machineInfo(new Uint8Array(buf)); changed({ list: false });
  } catch { /* 못 읽으면 게임이 코드 기계로 남긴다 */ }
}
const errorsOf = (file, id) => (S.errors[file] ?? []).filter((e) => e.id === id);
const fieldErrors = (file, id, field) => errorsOf(file, id).filter((e) => e.field === field || e.field?.startsWith(field + '.'));

function paintErrors() {
  for (const box of $('editCol').querySelectorAll('[data-field]')) {
    const list = fieldErrors(box.dataset.file, box.dataset.id === '' ? null : box.dataset.id, box.dataset.field);
    box.classList.toggle('bad', list.length > 0);
    const err = box.querySelector(':scope > .err');
    if (err) err.textContent = list.length ? '고칠 곳: ' + [...new Set(list.map((e) => e.message))].join(' / ') : '';
    if (list.length) { const fold = box.closest('details'); if (fold) fold.open = true; } // 접힌 고급 항목 속 오류도 보이게
  }
}

function paintDirty() {
  const dirty = FILES.filter(isDirty), parts = [...dirty.map((f) => LABEL[f]), ...(S.staged.size ? [`올린 파일 ${S.staged.size}개`] : [])];
  $('dirty').textContent = parts.length ? `저장 안 한 변경: ${parts.join(', ')}` : '바뀐 것 없음';
  $('dirty').classList.toggle('on', parts.length > 0);
  $('save').disabled = !parts.length;
  $('reset').hidden = !S.hasSaved;
  for (const f of FILES) {
    const tab = $(`tab-${f}`);
    tab.querySelector('.mark')?.remove();
    if (isDirty(f)) tab.append(h('span', { class: 'mark', title: '저장 안 한 변경' }, h('span', { class: 'sr' }, ' (저장 안 함)')));
  }
}

/** 값을 바꾼 뒤 부른다. */
function changed({ list = true, preview = true } = {}) {
  check(); paintErrors(); paintDirty();
  if (list) renderList();
  if (preview) schedulePreview();
}

// ── 입력칸 ─────────────────────────────────────────
/** 칸 묶음: 라벨·입력·설명·고칠 곳. */
function field(file, id, key, label, control, hint) {
  const err = nextId();
  const ctl = control instanceof Element ? control : control[0];
  for (const el of [ctl, ...ctl.querySelectorAll?.('input,select,textarea') ?? []]) if (el.matches?.('input,select,textarea')) el.setAttribute('aria-describedby', err);
  return h('div', { class: 'field', 'data-file': file, 'data-id': id ?? '', 'data-field': key },
    h(ctl.matches?.('input,select,textarea') ? 'label' : 'span', { class: 'label', htmlFor: ctl.id || null }, label),
    control, hint && h('p', { class: 'hint' }, hint), h('p', { class: 'err', id: err, 'aria-live': 'polite' }));
}

/** 영어 칸: obj.en[key]. 비우면 그 키를, 다 비면 en 자체를 지워 데이터에 빈 값이 남지 않게. */
function enText(obj, key, max, multi = false) {
  return h(multi ? 'textarea' : 'input', { id: nextId(), type: multi ? null : 'text', lang: 'en', spellcheck: 'true', value: obj.en?.[key] ?? '', maxlength: max * 2, oninput: (e) => {
    const v = e.target.value;
    if (v.trim()) (obj.en ??= {})[key] = v;
    else if (obj.en) { delete obj.en[key]; if (!Object.keys(obj.en).length) delete obj.en; }
    changed();
  } });
}
const enMax = (key) => LIMITS.en?.[key] ?? LIMITS.text[key] * 2; // 영어 길이 한계는 data.js 가 정하면 그것을

function text(obj, key, max, multi = false, after = () => changed()) {
  return h(multi ? 'textarea' : 'input', { id: nextId(), type: multi ? null : 'text', value: obj[key] ?? '', maxlength: max * 2, oninput: (e) => { obj[key] = e.target.value; after(); } });
}

/** 슬라이더 + 숫자칸. 같은 값을 둘이 함께 보인다. */
function slider(obj, key, { min, max, step, def }, after = () => changed()) {
  const id = nextId();
  const num = h('input', { type: 'number', id, min, max, step, value: obj[key] ?? def ?? '' });
  const range = h('input', { type: 'range', min, max, step, value: obj[key] ?? def ?? min, 'aria-hidden': 'true', tabindex: '-1' });
  const set = (v, from) => { obj[key] = v === '' ? null : Number(v); if (from !== num) num.value = v; if (from !== range && v !== '') range.value = v; after(); };
  num.addEventListener('input', () => set(num.value, num));
  range.addEventListener('input', () => set(range.value, range));
  const box = h('div', { class: 'slider' }, range, num);
  box.id = id + '-box';
  return [box, num];
}
const sliderField = (file, id, obj, key, label, limit, hint, after) => { const [box, num] = slider(obj, key, limit, after); const f = field(file, id, key, label, box, hint); f.querySelector('.label').replaceWith(h('label', { class: 'label', htmlFor: num.id }, label)); return f; };

function numberInput(obj, key, { min, max, step }, label, after = () => changed()) {
  return h('input', { type: 'number', min, max, step, value: obj[key] ?? '', 'aria-label': label, oninput: (e) => { obj[key] = e.target.value === '' ? null : Number(e.target.value); after(); } });
}

function check1(obj, key, label, after = () => changed()) {
  return h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: obj[key] !== false, onchange: (e) => { obj[key] = e.target.checked; after(); } }), label);
}

function colorInput(obj, key, label, after = () => changed()) {
  return h('label', {}, label, h('input', { type: 'color', value: obj[key] ?? '#ffffff', oninput: (e) => { obj[key] = e.target.value; after(); } }));
}

function dropZone(label, sub, accept, onFile) {
  const input = h('input', { type: 'file', accept, onchange: (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) onFile(f); } });
  const zone = h('label', { class: 'drop' }, input, h('b', {}, label), h('span', {}, sub));
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) onFile(f); });
  return zone;
}

/** 파일 이름에서 id 를 만든다. 영어가 아니면 앞말-번호. */
function newId(name, prefix, taken) {
  const base = name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-+$/g, '').slice(0, 24);
  let id = ID_PATTERN.test(base) ? base : prefix;
  for (let n = 2; taken.includes(id) || !ID_PATTERN.test(id); n++) id = `${ID_PATTERN.test(base) ? base : prefix}-${n}`;
  return id;
}

// ── 집기 난이도(추가 몬스터만) ─────────────────────────
const GRABS = [{ label: '어려움', v: 0.7 }, { label: '보통', v: 1 }, { label: '쉬움', v: 1.5 }];
const grabTier = (g = 1) => (g < 0.85 ? '어려움' : g > 1.15 ? '쉬움' : '보통');
function grabBlock(m) {
  const limit = { ...LIMITS.monster.grab, def: 1 };
  const segBox = h('div', { class: 'seg', role: 'group', 'aria-label': '집기 난이도 고르기' });
  const tierText = h('span', { class: 'note' });
  const paint = () => { segBox.replaceChildren(...GRABS.map((t) => h('button', { type: 'button', 'aria-pressed': grabTier(m.grab) === t.label ? 'true' : 'false', onclick: () => { m.grab = t.v; box.querySelectorAll('input').forEach((i) => { i.value = t.v; }); paint(); changed(); } }, t.label))); tierText.textContent = ` 지금: ${grabTier(m.grab)} (${m.grab ?? 1})`; };
  const box = sliderField('monsters', m.id, m, 'grab', '집기 난이도 숫자', limit, '0.5 가 가장 어렵고 2 가 가장 쉬워요. 1 이 보통. 바꾼 뒤 게임 미리보기에서 뽑아 보세요.', () => { paint(); changed(); });
  box.id = 'grabBox';
  paint();
  return h('div', { class: 'block' }, h('h3', {}, '집기 난이도'),
    h('p', { class: 'lead' }, '집게에 얼마나 잘 잡히는지예요. 쉬움 쪽으로 옮기면 덜 미끄러져요.'),
    h('div', { class: 'field' }, segBox, tierText), box);
}
const goGrab = () => { const b = $('grabBox'); b?.scrollIntoView({ block: 'center' }); b?.querySelector('input[type=number]')?.focus(); };

// ── 등장 비중 ───────────────────────────────────────
const TIERS = [{ key: 'common', label: '보통', w: 1 }, { key: 'some', label: '가끔', w: 0.6 }, { key: 'rare', label: '아주 드묾', w: 0.3 }];
const tierOf = (w) => (w >= 0.8 ? TIERS[0] : w >= 0.5 ? TIERS[1] : TIERS[2]);
const chip = (w) => { const t = tierOf(w); return h('span', { class: `chip ${t.key}` }, t.label); };

function odds(m) {
  const on = items('monsters').filter((x) => x.enabled !== false && typeof x.weight === 'number');
  const total = on.reduce((s, x) => s + x.weight, 0);
  if (m.enabled === false) return h('p', { class: 'odds' }, '꺼 두어서 기계에 나오지 않아요.');
  const p = total ? m.weight / total : 0, mid = items('machines').find((x) => x.id === 'mid') ?? items('machines')[0];
  return h('p', { class: 'odds' }, '인형 하나가 이 몬스터일 확률 ', h('b', {}, `${(p * 100).toFixed(1)}%`),
    ` (켜진 몬스터 ${on.length}종 기준)`, mid && !mid.monsters ? `. ${mid.name} 기계 ${mid.count}마리 중 평균 ${(p * mid.count).toFixed(1)}마리.` : '.',
    isRare(m) ? ' 도감에는 희귀로 표시돼요.' : '');
}

// ── 화면 그리기 ─────────────────────────────────────
function setTab(tab) {
  S.tab = tab;
  history.replaceState(null, '', '#' + tab);
  for (const b of document.querySelectorAll('#tabs [role="tab"]')) { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; }
  $('panel').setAttribute('aria-labelledby', `tab-${tab}`);
  $('panel').classList.toggle('game', tab === 'game');
  $('listCol').hidden = tab === 'game';
  if (tab !== 'game' && !S.sel[tab]) S.sel[tab] = items(tab)[0]?.id;
  S.stage = tab === 'monsters' ? S.stage : 'game';
  render();
}

function render() {
  renderList(); renderEditor(); renderStage();
}

function renderList() {
  const tab = S.tab, col = $('listCol');
  if (tab === 'game') return;
  const scroll = col.scrollTop, focused = document.activeElement?.dataset?.pick;
  // 끌어다 놓는 칸은 다시 그리지 않고 같은 것을 쓴다(목록이 바뀌는 중에 놓아도 놓치지 않게)
  S.zones ??= { monsters: dropZone('몬스터 모델 추가', 'GLB 파일을 끌어다 놓거나 눌러서 고르기', '.glb', addMonster), backdrops: dropZone('배경 추가', '그림(webp·jpg·png) 또는 GLB', '.webp,.jpg,.jpeg,.png,.glb', addBackdrop) };
  const add = S.zones[tab];
  const rows = items(tab).map((x) => {
    const bad = errorsOf(tab, x.id).length;
    const pic = tab === 'monsters' ? (S.thumbs.get(x.id) ? h('img', { src: S.thumbs.get(x.id), alt: '' }) : h('span', { class: 'swatch', style: `background:${SPECIES.find((k) => k.id === x.id)?.tint ?? '#cdeee6'}` }))
      : tab === 'machines' ? h('span', { class: 'swatch', style: `background:linear-gradient(${x.colors?.roof} 0 30%, ${x.colors?.body} 30% 100%)` })
      : h('span', { class: 'swatch', style: x.type === 'builtin' ? `background:linear-gradient(${x.colors?.awning} 0 25%, ${x.colors?.wall} 25% 70%, ${x.colors?.floor} 70%)` : x.type === 'image' ? `background:url('${S.blobs.get(x.file) ?? at(x.file)}') center/cover` : 'background:#3a1b4d' });
    const sub = tab === 'monsters' ? [x.element, ' ', chip(x.weight)] : tab === 'machines' ? `${x.count}마리 · ${x.points}점` : { builtin: '기본 배경', image: '그림', glb: '3D 배경' }[x.type];
    return h('li', { class: x.enabled === false ? 'off' : '' }, h('button', { type: 'button', 'data-pick': x.id, 'aria-current': S.sel[tab] === x.id ? 'true' : 'false', onclick: () => select(x.id) },
      pic, h('span', {}, h('span', { class: 'name' }, x.name || '(이름 없음)'), h('span', { class: 'sub' }, sub, x.enabled === false ? ' · 꺼 둠' : '')),
      bad ? h('span', { class: 'err' }, `고칠 곳 ${bad}`) : ''));
  });
  col.replaceChildren(add ?? '', h('div', { class: 'listHead' }, h('h2', {}, LABEL[tab]), h('span', {}, `${items(tab).length}개`)), h('ul', { class: 'items' }, rows));
  col.scrollTop = scroll;
  if (focused) col.querySelector(`[data-pick="${focused}"]`)?.focus();
}

function select(id) { S.sel[S.tab] = id; S.shape = -1; render(); }

function renderEditor() {
  if (S.tab === 'game') { $('editCol').replaceChildren(...gameEditor().flat().filter(Boolean)); paintErrors(); return; }
  const x = find(S.tab, S.sel[S.tab]), col = $('editCol');
  if (!x) { col.replaceChildren(h('p', { class: 'note' }, S.tab === 'monsters' ? '왼쪽에 GLB 를 끌어다 놓아 몬스터를 추가하세요.' : '고를 항목이 없어요.')); return; }
  col.replaceChildren(...({ monsters: monsterEditor, machines: machineEditor, backdrops: backdropEditor }[S.tab])(x).flat().filter(Boolean));
  paintErrors();
}

// ── 게임(버전·시작 기계) ─────────────────────────────
const VNAME = { code: '코드 버전', blender: 'Blender 버전' };
const mb = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}MB` : `${Math.round(n / 1e3)}KB`);
const startMachine = () => { const on = items('machines').filter((m) => m.enabled !== false); return (on.find((m) => m.id === S.draft.game?.machine) ?? on[0])?.id; };

/** 그 버전으로 열 때 받는 모델 파일 합계와 준비된 인형 수(게임의 js/models.js·scene.js 와 같은 규칙). */
function versionStats(v) {
  const sz = S.sizes, files = new Set();
  const mons = items('monsters').filter((m) => m.enabled !== false && (!m.versions || m.versions.includes(v)));
  const builtin = mons.filter((m) => !m.model), ready = v === 'blender' ? builtin.filter((m) => `models/dolls/${m.id}.glb` in sz) : builtin;
  for (const m of mons) if (m.model) files.add(m.model.file);
  if (v === 'blender') for (const m of ready) files.add(`models/dolls/${m.id}.glb`);
  for (const mc of items('machines').filter((x) => x.enabled !== false)) {
    const f = mc.model === 'code' ? null : mc.model ?? (v === 'blender' ? `models/machine/${mc.id}.glb` : null);
    if (f && f in sz) files.add(f);
    const b = find('backdrops', mc.backdrop);
    if (b?.type === 'glb') files.add(b.file);
  }
  return { bytes: [...files].reduce((a, f) => a + (sz[f] ?? 0), 0), ready, builtin, custom: mons.length - builtin.length };
}

/** Blender 인형 그림. 게임 담당의 GLB 를 잠깐 불러 찍고 바로 치운다(몬스터 탭 그림은 코드 모양 그대로). */
async function makeBlenderThumbs(list) {
  for (const m of list) {
    if (S.bthumbs.has(m.id)) continue;
    try {
      await loadDolls([{ id: m.id }], { version: 'blender' });
      thumbs.showPlush({ ...SPECIES.find((k) => k.id === m.id), ...m });
      S.bthumbs.set(m.id, thumbs.snapshot());
    } catch { S.bthumbs.set(m.id, null); }
    dropParts(dollModels.get(m.id)?.parts); dollModels.delete(m.id);
  }
  if (S.tab === 'game') renderEditor();
}

function gameEditor() {
  const g = S.draft.game, pub = S.saved.game?.default ?? 'code', F = 'game';
  const card = (v) => {
    const st = versionStats(v), chosen = g.default === v;
    const faces = v === 'code' ? st.builtin.slice(0, 3).map((m) => S.thumbs.get(m.id)) : st.ready.slice(0, 3).map((m) => S.bthumbs.get(m.id));
    if (v === 'blender' && st.ready.slice(0, 3).some((m) => !S.bthumbs.has(m.id))) queueMicrotask(() => makeBlenderThumbs(st.ready.slice(0, 3)));
    return h('article', { class: `vcard${chosen ? ' on' : ''}`, 'aria-label': VNAME[v] },
      h('div', { class: 'vhead' }, h('h3', {}, VNAME[v]),
        pub === v ? h('span', { class: 'chip common' }, '지금 쓰는 버전') : '',
        chosen && pub !== v ? h('span', { class: 'chip some' }, '저장하면 이걸로 바뀌어요') : ''),
      h('div', { class: 'faces' }, faces.length ? faces.map((src) => (src ? h('img', { src, alt: '' }) : h('span', { class: 'swatch' }))) : h('span', { class: 'note' }, 'Blender 인형이 아직 없어요')),
      h('ul', { class: 'vfacts' },
        h('li', {}, `받는 모델 파일 ${st.bytes ? mb(st.bytes) : '없음'}`, h('span', { class: 'note' }, ' (켜진 기계·몬스터 합계)')),
        h('li', {}, v === 'code' ? `코드로 그린 인형 ${st.builtin.length}종` : `Blender 인형 ${st.ready.length}/${st.builtin.length}${st.ready.length < st.builtin.length ? ', 없는 인형은 코드 모양으로 나와요' : ''}`),
        st.custom ? h('li', {}, `추가한 몬스터 ${st.custom}종(두 버전 모두 GLB)`) : '',
        h('li', {}, v === 'code' ? '기계: 코드로 지은 기계' : '기계: Blender 기계(없으면 코드 기계)')),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: chosen ? 'btn' : 'ghost', 'aria-pressed': chosen ? 'true' : 'false', onclick: () => { g.default = v; S.version = v; changed(); renderEditor(); renderStage(); } }, chosen ? '게임에 쓰는 중' : '게임에 쓰기'),
        h('button', { type: 'button', class: 'ghost', 'aria-pressed': S.version === v ? 'true' : 'false', onclick: () => { S.version = v; renderStage(); renderEditor(); } }, S.version === v ? '미리보기에 보이는 중' : '미리보기로 보기')));
  };
  const on = items('machines').filter((m) => m.enabled !== false), start = startMachine();
  const machines = h('div', { class: 'mcards', role: 'radiogroup', 'aria-label': '시작 기계' }, on.map((mc) => h('button', { type: 'button', role: 'radio', class: 'mcard', 'aria-checked': mc.id === start ? 'true' : 'false',
    onclick: () => { g.machine = mc.id; changed(); renderEditor(); } },
  h('span', { class: 'swatch', style: `background:linear-gradient(${mc.colors.roof} 0 30%, ${mc.colors.body} 30%)` }), h('b', {}, mc.name), h('span', { class: 'note' }, `${mc.count}마리 · ${mc.points}점`))));
  const choose = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: g.choose !== false, onchange: (e) => { g.choose = e.target.checked; changed(); renderEditor(); } }), '플레이어가 기계를 바꿀 수 있게');
  return [
    h('div', { class: 'editHead' }, h('div', {}, h('h2', {}, '게임'), h('p', {}, '게임을 열었을 때 무엇을 보여 줄지 정해요. 저장하면 이 브라우저의 게임에 바로 쓰여요.'))),
    h('div', { class: 'block' }, h('h3', {}, '보여 줄 버전'),
      h('div', { class: 'field', 'data-file': F, 'data-id': '', 'data-field': 'default' }, h('div', { class: 'vcards' }, card('code'), card('blender')), h('p', { class: 'err', 'aria-live': 'polite' })),
      h('p', { class: 'note' }, '점수와 도감은 버전마다 따로 저장돼요. 버전을 바꾸면 플레이어는 그 버전의 도감으로 이어서 해요. 주소 끝에 ?version=code 나 /blender/ 를 붙이면 언제든 다른 버전으로 들어갈 수 있어요.')),
    h('div', { class: 'block' }, h('h3', {}, '시작 기계'),
      h('div', { class: 'field', 'data-file': F, 'data-id': '', 'data-field': 'machine' }, machines, h('p', { class: 'hint' }, '처음 열 때 이 기계로 시작해요. 켜진 기계만 고를 수 있어요(기계 탭의 "게임에 보이기").'), h('p', { class: 'err', 'aria-live': 'polite' }))),
    h('div', { class: 'block' }, h('h3', {}, '기계 바꾸기'),
      h('div', { class: 'field', 'data-file': F, 'data-id': '', 'data-field': 'choose' }, choose,
        h('p', { class: 'hint' }, g.choose === false ? '꺼져 있어요. 게임에서 "기계 바꾸기" 단추와 다른 버전 링크가 사라지고, 여기서 정한 시작 기계와 버전으로만 놀아요.' : '켜져 있어요. 플레이어가 "기계 바꾸기"로 켜진 기계를 고르고, 다른 버전으로도 갈 수 있어요.'),
        h('p', { class: 'err', 'aria-live': 'polite' }))),
    h('div', { class: 'block' }, h('h3', {}, '결과를 받는 주소'),
      field(F, null, 'result', '결과를 받는 서버 주소 (비워 두면 혼자 하는 게임)', h('input', { id: nextId(), type: 'url', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', placeholder: 'https://', value: g.result?.url ?? '', maxlength: LIMITS.resultUrl ?? 300,
        oninput: (e) => { const url = e.target.value.trim(); if (url) g.result = { url }; else delete g.result; changed(); } }),
      '아직 준비 중이라 저장만 되고, 게임이 결과를 보내지는 않아요. 누구나 볼 수 있으니 비밀번호나 열쇠를 넣지 마세요.')),
    h('div', { class: 'block' }, h('h3', {}, '배포용 파일 내려받기'),
      h('p', { class: 'lead' }, '저장은 이 브라우저에만 쓰여요. 모두에게 보이게 하려면 지금 설정(data/*.json)과 올린 모델·그림을 내려받아 게임 폴더에 풀고 올리세요. 폴더 구조 그대로 들어 있어요.'),
      h('button', { type: 'button', class: 'btn', onclick: download }, '설정 파일 내려받기 (.zip)')),
  ];
}

/** 저장한 설정 전체 + 올린 파일을 무압축 zip 으로. */
async function download() {
  if (anyDirty()) return toast('저장하지 않은 변경이 있어요. 먼저 "저장하기"를 누른 뒤 내려받으세요.', true, 8000);
  const enc = new TextEncoder(), list = FILES.map((f) => ({ name: `data/${f}.json`, bytes: enc.encode(formatJson(S.saved[f])) }));
  for (const [name, blob] of Object.entries(S.savedFiles)) list.push({ name, bytes: new Uint8Array(await blob.arrayBuffer()) });
  const a = h('a', { href: URL.createObjectURL(new Blob([zip(list)], { type: 'application/zip' })), download: 'monstercrane-settings.zip' });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast(`내려받았어요: 설정 ${FILES.length}개${list.length > FILES.length ? `, 올린 파일 ${list.length - FILES.length}개` : ''}.`);
}

// ── 몬스터 ─────────────────────────────────────────
function monsterEditor(m) {
  const custom = !!m.model, F = 'monsters', flow = (S.flow[m.id] ??= {});
  const versions = h('div', { class: 'checks' }, ['code', 'blender'].map((v) => h('label', { class: 'check' },
    h('input', { type: 'checkbox', checked: !m.versions || m.versions.includes(v), onchange: (e) => {
      const now = new Set(m.versions ?? ['code', 'blender']); e.target.checked ? now.add(v) : now.delete(v);
      if (now.size === 2) delete m.versions; else m.versions = [...now];
      changed();
    } }), v === 'code' ? '코드 버전' : 'Blender 버전')));
  const element = h('select', { id: nextId(), onchange: (e) => { m.element = e.target.value; changed(); } }, ELEMENTS.map((el) => h('option', { value: el, selected: m.element === el }, el)));
  const oddsBox = h('div', {}, odds(m));
  const segBox = h('div', { class: 'seg', role: 'group', 'aria-label': '등장 비중 고르기' });
  let weightField;
  const afterWeight = () => { segBox.replaceChildren(...seg()); oddsBox.replaceChildren(odds(m)); changed(); };
  const seg = () => TIERS.map((t) => h('button', { type: 'button', 'aria-pressed': tierOf(m.weight).key === t.key ? 'true' : 'false', onclick: () => { m.weight = t.w; weightField.querySelectorAll('input').forEach((i) => { i.value = t.w; }); afterWeight(); } }, t.label));
  segBox.append(...seg());
  weightField = sliderField(F, m.id, m, 'weight', '등장 비중 숫자', LIMITS.monster.weight, '1 이 보통. 0.5 아래는 희귀예요.', afterWeight);

  const steps = custom && h('ol', { class: 'steps', 'aria-label': '추가 순서' },
    [['파일 올리기', true], ['크기 맞추기', true], ['정면 확인', flow.front], ['닿는 모양 맞추기', m.colliders?.length > 0], ['이름·속성', !fieldErrors(F, m.id, 'name').length && !fieldErrors(F, m.id, 'element').length], ['저장', !isDirty('monsters') && S.saved.monsters?.monsters.some((k) => k.id === m.id)]]
      .map(([t, done]) => h('li', { class: done ? 'done' : '' }, t, done ? h('span', { class: 'sr' }, ' (끝남)') : '')));

  return [
    h('div', { class: 'editHead' }, S.thumbs.get(m.id) ? h('img', { src: S.thumbs.get(m.id), alt: '' }) : h('span', { class: 'swatch' }),
      h('div', {}, h('h2', {}, m.name || '(이름 없음)'), h('p', {}, custom ? `추가한 몬스터 · ${m.id}` : `기본 몬스터 · ${m.id} · 모양은 바꿀 수 없고 끄기만 할 수 있어요`))),
    steps,
    custom && modelBlock(m),
    shapeBlock(m),
    h('div', { class: 'block' }, h('h3', {}, '이름과 설명'),
      field(F, m.id, 'name', '이름', text(m, 'name', LIMITS.text.name, false, () => { changed(); $('editCol').querySelector('.editHead h2').textContent = m.name || '(이름 없음)'; }), `${LIMITS.text.name}자까지`),
      field(F, m.id, 'element', '속성', element),
      field(F, m.id, 'note', '도감 설명', text(m, 'note', LIMITS.text.note, true), `${LIMITS.text.note}자까지. 비워 둬도 돼요.`),
      field(F, m.id, 'en.name', '영어 이름', enText(m, 'name', enMax('name')), '외국어 사용자에게 보여요. 비워 두면 한국어 이름이 나와요.'),
      field(F, m.id, 'en.note', '영어 설명', enText(m, 'note', enMax('note'), true), '비워 두면 한국어 설명이 나와요.'),
      field(F, m.id, 'enabled', '기계에 넣기', check1(m, 'enabled', '켜기', () => { oddsBox.replaceChildren(odds(m)); changed(); })),
      field(F, m.id, 'versions', '나오는 게임', versions, '두 버전에 모두 나오게 하려면 둘 다 켜 두세요.')),
    h('div', { class: 'block' }, h('h3', {}, '얼마나 자주 나오나'),
      h('div', { class: 'field' }, segBox, oddsBox),
      h('details', {}, h('summary', {}, '비중을 숫자로 정하기'), weightField)),
    custom && grabBlock(m),
    custom && h('div', { class: 'block' }, h('h3', {}, '지우기'),
      h('p', { class: 'lead' }, '목록에서 빼요. 저장하면 이 브라우저에서 모델 파일도 지워요. "처음으로"를 누르면 원래 몬스터는 다시 나와요.'),
      h('button', { type: 'button', class: 'danger', onclick: () => removeMonster(m) }, '이 몬스터 지우기')),
  ];
}

function modelBlock(m) {
  const F = 'monsters', info = S.info[m.id], model = m.model;
  const turn = async (axis, deg) => {
    model.rotate = model.rotate.map((v, i) => (i === axis ? ((((v + deg) % 360) + 540) % 360) - 180 : v));
    S.flow[m.id].front = true;
    await refit(m, { place: true });
  };
  const xyz = (key, limit, label) => h('div', { class: 'nums row' }, ['x', 'y', 'z'].map((a, i) => h('label', { class: 'check' }, a,
    h('input', { type: 'number', ...limit, value: model[key][i], 'aria-label': `${label} ${a}`, style: 'width:90px', onchange: (e) => { model[key][i] = Number(e.target.value); refit(m, { shapes: false }); } }))));
  return h('div', { class: 'block', 'data-file': F, 'data-id': m.id, 'data-field': 'model' },
    h('h3', {}, '모델 방향과 크기'),
    h('p', { class: 'lead' }, '키는 자동으로 1.6 에 맞췄어요. 바닥의 노란 화살표 쪽이 정면이에요. 얼굴이 화살표를 보도록 돌리세요.'),
    h('p', { class: 'note' }, `${model.file}${info?.triangles ? ` · 삼각형 ${info.triangles.toLocaleString()}개` : ''}`),
    (info?.warnings ?? []).map((w) => h('p', { class: 'warn' }, w)),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn', onclick: () => turn(1, 90) }, '왼쪽으로 90° 돌리기'),
      h('button', { type: 'button', class: 'btn', onclick: () => turn(1, -90) }, '오른쪽으로 90° 돌리기'),
      h('button', { type: 'button', class: 'ghost', onclick: () => { viewer.front(); S.flow[m.id].front = true; renderEditor(); } }, '정면이 맞아요')),
    h('p', { class: 'err' }),
    h('details', {}, h('summary', {}, '누워 있거나 크기·위치가 이상하면'),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'ghost', onclick: () => turn(0, 90) }, '앞으로 90° 세우기'),
        h('button', { type: 'button', class: 'ghost', onclick: () => turn(0, -90) }, '뒤로 90° 세우기'),
        h('button', { type: 'button', class: 'ghost', onclick: () => refit(m, { place: true }) }, '키 1.6 에 다시 맞추기')),
      h('div', { class: 'field' }, h('span', { class: 'label' }, '배율'), numberInput(model, 'scale', LIMITS.model.scale, '배율', () => refit(m, { shapes: false }))),
      h('div', { class: 'field' }, h('span', { class: 'label' }, '돌림(도)'), xyz('rotate', LIMITS.model.rotate, '돌림')),
      h('div', { class: 'field' }, h('span', { class: 'label' }, '위치'), xyz('offset', LIMITS.model.offset, '위치')),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: model.fur === true, onchange: (e) => { model.fur = e.target.checked; refit(m, { shapes: false }); } }), '털 심기 (재질 이름이 fur 인 곳, 없으면 전체)'),
      h('p', { class: 'hint' }, '배율·돌림·위치를 직접 바꾸면 닿는 모양은 그대로예요. 바꾼 뒤 "자동으로 맞추기"를 다시 누르세요.'),
      h('div', { class: 'row', style: 'margin-top:12px' }, dropZone('모델 파일 바꾸기', '같은 몬스터에 새 GLB 를 올려요. 저장해야 게임에 쓰여요.', '.glb', (f) => replaceModel(m, f)))));
}

function shapeBlock(m) {
  const F = 'monsters', custom = !!m.model;
  const list = custom ? m.colliders ?? [] : shapesOf(SPECIES.find((k) => k.id === m.id) ?? { parts: [] });
  const balls = list.filter((q) => q.type === 'ball').length, caps = list.filter((q) => q.type === 'capsule').length, other = list.length - balls - caps;
  const summary = `공 ${balls}개${caps ? `, 캡슐 ${caps}개` : ''}${other ? `, 상자·원통 ${other}개` : ''}${custom && S.info[m.id]?.score ? ` · 겉모습과 ${Math.round(S.info[m.id].score * 100)}% 겹쳐요` : ''}`;
  const overlay = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: S.overlay, onchange: (e) => { S.overlay = e.target.checked; showShapes(m); } }), '겹쳐 보기');
  const box = h('div', { class: 'block', 'data-file': F, 'data-id': m.id, 'data-field': 'colliders' },
    h('h3', {}, '집게가 닿는 모양'),
    h('p', { class: 'lead' }, '집게는 겉모습이 아니라 이 단순한 모양(청록색)을 잡아요. 자동으로 맞추면 대부분 그대로 써도 돼요.'),
    h('p', {}, summary),
    h('div', { class: 'row', style: 'margin-top:8px' }, custom && h('button', { type: 'button', class: 'btn', onclick: () => refit(m, { shapes: true }) }, '자동으로 맞추기'), overlay),
    h('p', { class: 'err' }));
  if (!custom) return box;
  const count = { n: list.length || 6 };
  const rows = list.map((q, i) => {
    const nums = (key, n) => q[key].map((v, k) => h('input', { type: 'number', step: 0.01, value: v, 'aria-label': `${i + 1}번 ${key === 'p' ? '가운데' : key === 'a' ? '한쪽 끝' : '다른 끝'} ${'xyz'[k]}`, oninput: (e) => { q[key][k] = Number(e.target.value); showShapes(m); changed({ list: false }); } }));
    return h('div', { class: 'shape' + (S.shape === i ? ' sel' : '') },
      h('button', { type: 'button', class: 'ghost', 'aria-pressed': S.shape === i ? 'true' : 'false', onclick: () => { S.shape = S.shape === i ? -1 : i; renderEditor(); showShapes(m); } }, `${i + 1} ${q.type === 'ball' ? '공' : '캡슐'}`),
      h('div', { class: 'nums' }, q.type === 'ball' ? nums('p') : [...nums('a'), ...nums('b')],
        h('input', { type: 'number', step: 0.01, min: LIMITS.collider.r.min, max: LIMITS.collider.r.max, value: q.r, 'aria-label': `${i + 1}번 반지름`, title: '반지름', oninput: (e) => { q.r = Number(e.target.value); showShapes(m); changed({ list: false }); } })),
      h('button', { type: 'button', class: 'danger', 'aria-label': `${i + 1}번 모양 빼기`, onclick: () => { m.colliders.splice(i, 1); S.shape = -1; renderEditor(); showShapes(m); changed(); } }, '빼기'));
  });
  box.append(h('details', { open: S.shape >= 0 }, h('summary', {}, '직접 고치기'),
    h('div', { class: 'field' }, h('span', { class: 'label' }, '모양 개수로 다시 맞추기'),
      h('div', { class: 'row' }, h('input', { type: 'number', min: 1, max: LIMITS.collider.count.max, value: count.n, 'aria-label': '모양 개수', style: 'width:90px', oninput: (e) => { count.n = Number(e.target.value); } }),
        h('button', { type: 'button', class: 'ghost', onclick: () => refit(m, { shapes: true, count: Math.max(1, Math.min(16, count.n)) }) }, '이 개수로 맞추기')),
      h('p', { class: 'hint' }, '많을수록 겉모습에 가깝지만 게임이 조금 무거워져요. 1~16개.')),
    h('p', { class: 'hint' }, '번호를 누르면 그 모양이 노랗게 보여요. 숫자는 인형 좌표(키 1.6, 위 +y, 정면 +z)예요.'),
    h('div', { class: 'shapes' }, rows),
    h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { type: 'button', class: 'ghost', disabled: list.length >= 16, onclick: () => { m.colliders.push({ type: 'ball', p: [0, 0, 0], r: 0.3 }); S.shape = m.colliders.length - 1; renderEditor(); showShapes(m); changed(); } }, '공 하나 더하기'))));
  return box;
}

/** 모델을 다시 읽어 그리고, place 면 크기를 다시 맞추고, shapes 면 닿는 모양을 다시 맞춘다. */
async function refit(m, { place = false, shapes = place, count } = {}) {
  const msg = $('stageMsg');
  try {
    let scene = S.scenes.get(m.id);
    if (!scene) { scene = await loadModel(urlOf(m.model.file)); S.scenes.set(m.id, scene); }
    if (place) Object.assign(m.model, autoPlace(scene, m.model.rotate));
    if (shapes) {
      msg.hidden = false; msg.textContent = '집게가 닿는 모양을 맞추는 중…';
      await new Promise((d) => setTimeout(d, 30));
      const fit = fitColliders(trianglesOf(scene, placement(m.model)), LIMITS.collider, { count });
      m.colliders = fit.colliders;
      S.info[m.id] = { ...S.info[m.id], score: fit.score };
      S.shape = -1;
      msg.hidden = true;
    }
    changed();
    if (S.tab === 'monsters' && S.sel.monsters === m.id) { renderEditor(); await showMonster(m); }
  } catch (e) { msg.hidden = false; msg.textContent = `모델을 읽지 못했어요: ${e.message}. 다른 GLB 로 바꿔 보세요.`; }
}

async function addMonster(file) {
  if (!/\.glb$/i.test(file.name)) return toast('GLB 파일만 올릴 수 있어요. Blender 에서 glTF Binary(.glb)로 내보내세요.', true);
  const taken = [...items('monsters').map((x) => x.id), ...SPECIES.map((k) => k.id)];
  const id = newId(file.name, 'monster', taken);
  toast('올리는 중…');
  try {
    const up = await upload('monster', id, file);
    stage(up);
    const scene = await loadModel(urlOf(up.file));
    S.scenes.set(id, scene); S.info[id] = up;
    const name = [...file.name.replace(/\.[^.]+$/, '')].slice(0, LIMITS.text.name).join('');
    const m = { id, name: name || '새 몬스터', element: ELEMENTS[0], note: '', weight: 1, grab: 1, enabled: true, model: { file: up.file, ...autoPlace(scene, [0, 0, 0]), fur: false }, colliders: [] };
    items('monsters').push(m);
    S.sel.monsters = id;
    toast(up.warnings.length ? '올렸어요. 노란 안내를 확인하세요.' : '올렸어요. 정면을 확인하고 이름을 정하세요. 저장해야 게임에 들어가요.');
    render();
    await refit(m, { shapes: true });
  } catch (e) { toast(e.message, true, 9000); }
}

async function replaceModel(m, file) {
  if (!/\.glb$/i.test(file.name)) return toast('GLB 파일만 올릴 수 있어요.', true);
  try {
    const up = await upload('monster', m.id, file);
    stage(up);
    S.scenes.delete(m.id); S.info[m.id] = up;
    toast('새 모델을 올렸어요. 저장하면 바뀌어요. 그 전에는 게임이 옛 모델을 써요.');
    await refit(m, { place: true });
  } catch (e) { toast(e.message, true, 9000); }
}

async function removeMonster(m) {
  if (!(await confirmBox(`${m.name} 지우기`, '목록에서 빼요. 저장하면 이 브라우저의 게임에서도 빠져요.', '지우기'))) return;
  const list = items('monsters');
  list.splice(list.indexOf(m), 1);
  for (const mc of items('machines')) if (Array.isArray(mc.monsters)) { mc.monsters = mc.monsters.filter((id) => id !== m.id); if (!mc.monsters.length) mc.monsters = null; }
  S.staged.delete(m.model.file); // 저장 전에 올린 것이면 제자리로 옮기지 않는다
  S.sel.monsters = list[0]?.id;
  changed(); render();
}

// ── 3D 보기 ───────────────────────────────────────
const viewer = new Viewer($('viewer'));
const thumbs = new Viewer(h('canvas', { width: 96, height: 96 }));

async function showMonster(m) {
  $('stageMsg').hidden = true;
  try {
    if (m.model) await loadDolls([{ ...m, model: { ...m.model, file: urlOf(m.model.file) } }], { fresh: true });
    const species = { ...SPECIES.find((k) => k.id === m.id), ...m, model: m.model && { ...m.model, file: urlOf(m.model.file) } };
    viewer.showPlush(species);
    showShapes(m);
    if (m.model) {
      thumbs.showPlush(species); S.thumbs.set(m.id, thumbs.snapshot());
      $('editCol').querySelector('.editHead .swatch, .editHead img')?.replaceWith(h('img', { src: S.thumbs.get(m.id), alt: '' }));
      renderList();
    }
  } catch (e) { $('stageMsg').hidden = false; $('stageMsg').textContent = `모델을 보여 주지 못했어요: ${e.message}`; }
}
function showShapes(m) {
  viewer.showShapes(m.model ? m.colliders ?? [] : shapesOf(SPECIES.find((k) => k.id === m.id) ?? { parts: [] }), S.shape, S.overlay);
}

async function makeThumbs() {
  for (const m of items('monsters')) {
    if (S.thumbs.has(m.id)) continue;
    try {
      if (m.model) await loadDolls([{ ...m, model: { ...m.model, file: urlOf(m.model.file) } }]);
      thumbs.showPlush({ ...SPECIES.find((k) => k.id === m.id), ...m });
      S.thumbs.set(m.id, thumbs.snapshot());
    } catch { /* 그림 없이 둔다 */ }
    await new Promise((d) => setTimeout(d, 0));
  }
  if (S.tab === 'game') renderEditor();
  if (S.tab === 'monsters') { renderList(); const img = $('editCol').querySelector('.editHead .swatch'); if (img && S.thumbs.get(S.sel.monsters)) img.replaceWith(h('img', { src: S.thumbs.get(S.sel.monsters), alt: '' })); }
}

// ── 게임 미리보기 ───────────────────────────────────
let gameReady = false, previewTimer;
addEventListener('message', (e) => {
  if (e.source !== $('game').contentWindow || e.origin !== location.origin || e.data?.type !== 'monstercrane-ready') return;
  gameReady = true; sendPreview();
});
function schedulePreview() { clearTimeout(previewTimer); previewTimer = setTimeout(sendPreview, 500); }
function sendPreview() {
  if (!gameReady || $('game').hidden) return;
  const monsters = withBlobs('monsters', S.draft.monsters), machines = withBlobs('machines', S.draft.machines);
  let machineId = S.tab === 'game' ? startMachine() : S.sel.machines ?? machines.machines[0]?.id;
  if (S.tab === 'monsters') { // 이 몬스터만 넣어 본다
    const id = S.sel.monsters;
    for (const k of monsters.monsters) if (k.id === id) { k.enabled = true; delete k.versions; }
    for (const mc of machines.machines) mc.monsters = [id];
  }
  if (S.tab === 'backdrops') { // 고른 배경을 쓰는 기계를 띄운다. 없으면 첫 기계에 잠시 깐다
    const id = S.sel.backdrops, user = machines.machines.find((mc) => mc.backdrop === id && mc.enabled !== false);
    if (user) machineId = user.id; else { const mc = machines.machines.find((x) => x.enabled !== false) ?? machines.machines[0]; mc.backdrop = id; machineId = mc.id; }
  }
  const mc = machines.machines.find((x) => x.id === machineId);
  if (mc) mc.enabled = true;
  $('game').contentWindow.postMessage({ type: 'monstercrane-preview', monsters, machines, backdrops: withBlobs('backdrops', S.draft.backdrops), game: clone(S.draft.game), machineId }, location.origin);
}

function renderStage() {
  const model = S.tab === 'monsters' && S.stage === 'model';
  $('stageSwitch').hidden = S.tab !== 'monsters';
  for (const b of $('stageSwitch').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.stage === S.stage);
  $('viewer').hidden = !model;
  $('game').hidden = model;
  $('versionSwitch').hidden = $('langSwitch').hidden = model;
  for (const b of $('langSwitch').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.lang === S.lang);
  for (const b of $('versionSwitch').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.version === S.version);
  const sel = find('monsters', S.sel.monsters), hidden = S.tab === 'monsters' && sel?.versions && !sel.versions.includes(S.version);
  $('stageHint').textContent = model ? '끌거나 화살표 키로 돌려 보기 · 휠로 당기기'
    : S.tab === 'monsters' ? `저장 전 값으로, 모든 기계에 이 몬스터만 넣었어요.${hidden ? ` 이 몬스터는 ${S.version === 'code' ? '코드' : 'Blender'} 버전에는 안 나오게 해 뒀지만 여기서는 보여 줘요.` : ''}`
    : S.tab === 'game' ? '위 단추는 미리보기만 바꿔요. 게임에 쓸 버전은 왼쪽 "게임에 쓰기"로 정하고 저장해요.'
    : '저장 전 값으로 띄운 실제 게임이에요. 바꾸면 곧 다시 그려요.';
  const src = `../?preview=1&version=${S.version}&lang=${S.lang}`; // lang 은 미리보기에서만, 저장하지 않는다
  if (!model && $('game').getAttribute('src') !== src) { gameReady = false; $('game').src = src; }
  if (model) { const m = find('monsters', S.sel.monsters); if (m) showMonster(m); } else { $('stageMsg').hidden = true; schedulePreview(); }
}
for (const b of $('stageSwitch').querySelectorAll('button')) b.addEventListener('click', () => { S.stage = b.dataset.stage; renderStage(); });
for (const b of $('versionSwitch').querySelectorAll('button')) b.addEventListener('click', () => { S.version = b.dataset.version; renderStage(); });
for (const b of $('langSwitch').querySelectorAll('button')) b.addEventListener('click', () => { S.lang = b.dataset.lang; renderStage(); });

// ── 기계 ─────────────────────────────────────────
function machineEditor(mc) {
  const F = 'machines', L = LIMITS.machine, root = S.draft.machines;
  const looks = h('select', { id: nextId(), onchange: (e) => { mc.backdrop = e.target.value; changed(); } }, items('backdrops').map((b) => h('option', { value: b.id, selected: mc.backdrop === b.id }, b.name)));
  const pickBox = h('div', { class: 'checks', hidden: !mc.monsters }, items('monsters').map((k) => h('label', { class: 'check' },
    h('input', { type: 'checkbox', checked: !!mc.monsters?.includes(k.id), onchange: (e) => { const set = new Set(mc.monsters ?? []); e.target.checked ? set.add(k.id) : set.delete(k.id); mc.monsters = [...set]; paintKinds(); changed(); } }), k.name)));
  const who = h('div', {}, h('div', { class: 'checks', role: 'radiogroup', 'aria-label': '나올 몬스터' },
    ...[['all', '켜진 몬스터 전부'], ['pick', '골라서']].map(([v, label]) => h('label', { class: 'check' }, h('input', { type: 'radio', name: 'who', value: v, checked: (v === 'pick') === !!mc.monsters, onchange: () => { mc.monsters = v === 'pick' ? items('monsters').filter((k) => k.enabled !== false).map((k) => k.id) : null; pickBox.hidden = v !== 'pick'; pickBox.querySelectorAll('input').forEach((i, n) => { i.checked = !!mc.monsters?.includes(items('monsters')[n].id); }); paintKinds(); changed(); } }), label))), pickBox);
  const models = [...new Set([...(S.files.machine ?? []), ...S.staged.keys()].filter((f) => f.startsWith('models/machine/')).concat(mc.model && mc.model !== 'code' ? [mc.model] : []))];
  learnMachine(mc.model);
  const modelSel = h('select', { id: nextId(), onchange: async (e) => { mc.model = e.target.value || null; changed(); await learnMachine(mc.model); } },
    h('option', { value: '', selected: !mc.model }, '버전에 맞춤 (코드 버전은 코드 기계, Blender 버전은 Blender 기계)'),
    h('option', { value: 'code', selected: mc.model === 'code' }, '코드 기계 (두 버전 모두)'),
    h('optgroup', { label: 'Blender 기계 (두 버전 모두)' }, models.filter((f) => !f.includes('/custom/')).map((f) => h('option', { value: f, selected: mc.model === f }, f.split('/').pop()))),
    h('optgroup', { label: '올린 모델 (두 버전 모두)' }, models.filter((f) => f.includes('/custom/')).map((f) => h('option', { value: f, selected: mc.model === f }, `${f.split('/').pop()}${S.staged.has(f) ? ' (저장 전)' : ''}`))));
  // 인형 수 최댓값은 안쪽 크기로 정해진다(js/data.js roomFor). 넘으면 검사가 칸 옆에 알린다
  const room = () => { const n = roomFor(mc); return Number.isFinite(n) ? Math.min(L.count.max, n) : L.count.max; };
  const countHint = h('span', {});
  const countBox = sliderField(F, mc.id, mc, 'count', '인형 수', { ...L.count, max: room() }, countHint);
  const paintRoom = () => { const most = room(); countHint.textContent = `이 크기에는 ${most}마리까지 들어가요. 많으면 상자가 가득 차 위에 드러난 인형이 늘지만, 휴대폰에서는 느려질 수 있어요.`; countBox.querySelectorAll('input').forEach((i) => { i.max = most; }); };
  const afterSize = () => { paintRoom(); changed(); };
  // 한 판에 들어가는 종류 수(kinds, 기본 9). 고른 몬스터가 더 적으면 그만큼만
  const kindsHint = h('span', {});
  const paintKinds = () => {
    const pool = (mc.monsters ?? items('monsters').filter((k) => k.enabled !== false).map((k) => k.id)).length, want = mc.kinds ?? 9;
    kindsHint.textContent = `판마다 다른 종류가 골라져 들어가서, 여러 판 하면 모두 모을 수 있어요. 적을수록 처음에 빨리 열려요(받을 모델이 적어요).${pool < want ? ` 지금 나올 몬스터가 ${pool}종이라 ${pool}종만 들어가요.` : ''}`;
  };
  const kindsBox = sliderField(F, mc.id, mc, 'kinds', '한 번에 들어가는 종류', { ...(LIMITS.kinds ?? { min: 1, max: 20, step: 1 }), def: 9 }, kindsHint, () => { paintKinds(); changed(); });
  paintKinds();
  paintRoom();
  return [
    h('div', { class: 'editHead' }, h('span', { class: 'swatch', style: `background:linear-gradient(${mc.colors.roof} 0 30%, ${mc.colors.body} 30%)` }), h('div', {}, h('h2', {}, mc.name), h('p', {}, `기계 · ${mc.id}`))),
    h('div', { class: 'block' }, h('h3', {}, '겉모습'),
      field(F, mc.id, 'name', '이름', text(mc, 'name', LIMITS.text.name), '기계 바꾸기 창에 보여요.'),
      field(F, mc.id, 'sign', '간판 글자', text(mc, 'sign', LIMITS.text.sign), `${LIMITS.text.sign}자까지. 짧을수록 크게 보여요.`),
      field(F, mc.id, 'en.name', '영어 이름', enText(mc, 'name', enMax('name')), '외국어 사용자에게 보여요. 비워 두면 한국어 이름이 나와요.'),
      field(F, mc.id, 'en.sign', '영어 간판', enText(mc, 'sign', enMax('sign')), '비워 두면 한국어 간판이 나와요. 짧을수록 크게 보여요.'),
      field(F, mc.id, 'colors', '색', h('div', { class: 'colors' }, colorInput(mc.colors, 'body', '몸통'), colorInput(mc.colors, 'roof', '지붕'), colorInput(mc.colors, 'panel', '판'))),
      field(F, mc.id, 'backdrop', '배경', looks, '배경 탭에서 새 배경을 추가할 수 있어요.'),
      field(F, mc.id, 'model', '기계 모양', modelSel, h('span', {}, '"버전에 맞춤"이 보통이에요. 하나로 고정하면 두 버전 모두 그 모양이 돼요. 노드 이름 규칙은 ', h('a', { href: at('tools/blender/MACHINE.md'), target: '_blank', rel: 'noopener' }, 'MACHINE.md'), ' 를 따르고, 안쪽 크기가 모델과 같아야 해요.')),
      field(F, mc.id, 'enabled', '게임에 보이기', check1(mc, 'enabled', '켜기'), '끄면 기계 바꾸기 목록에서 빠져요.')),
    h('div', { class: 'block' }, h('h3', {}, '인형과 난이도'),
      field(F, mc.id, 'monsters', '나올 몬스터', who),
      countBox,
      kindsBox,
      sliderField(F, mc.id, mc, 'grip', '집게 힘', L.grip, '올리면 들어 올린 인형을 덜 놓쳐 성공률이 올라가요. 바꾼 뒤 게임 미리보기에서 뽑아 보세요.'),
      sliderField(F, mc.id, mc, 'points', '점수', L.points, '한 마리 뽑을 때 받는 점수.'),
      sliderField(F, null, root, 'turnSeconds', '제한 시간(초)', LIMITS.turnSeconds, '모든 기계 공통. 처음 움직인 뒤 이 시간이 지나면 집게가 저절로 내려가요.'),
      sliderField(F, null, root, 'shakes', '한 판에 흔들 수 있는 횟수', { ...LIMITS.shakes, def: 2 }, '모든 기계 공통. 0이면 흔들기 단추가 없어요. 흔들면 제한 시간이 흐르기 시작해요.')),
    h('details', { class: 'block' }, h('summary', {}, '크기와 기계 모델 (고급)'),
      h('p', { class: 'lead' }, '인형·집게 크기를 바꾸면 안쪽 크기도 함께 맞춰야 해요. 맞지 않으면 칸 옆에 알려 줘요.'),
      sliderField(F, mc.id, mc, 's', '인형·집게 크기 배율', L.s, null, afterSize),
      h('div', { class: 'cols' }, sliderField(F, mc.id, mc, 'w', '안쪽 가로', L.w, null, afterSize), sliderField(F, mc.id, mc, 'd', '안쪽 깊이', L.d, null, afterSize), sliderField(F, mc.id, mc, 'h', '안쪽 높이', L.h, null, afterSize)),
      dropZone('기계 모델 올리기', `이 기계(${mc.id})의 모양으로 써요. 필요한 부품 이름은 MACHINE.md 를 보세요`, '.glb', async (f) => {
        try {
          const up = await upload('machine', mc.id, f);
          stage(up);
          S.machineInfo[up.file] = up.machine;
          mc.model = up.file;
          toast(['올렸어요. 미리보기에 바로 보이고, 저장하면 게임에 쓰여요.', ...up.warnings].join(' '), false, 8000);
          changed(); renderEditor();
        } catch (e) { toast(e.message, true, 12000); }
      })),
  ];
}

// ── 배경 ─────────────────────────────────────────
function backdropEditor(b) {
  const F = 'backdrops', users = items('machines').filter((mc) => mc.backdrop === b.id);
  const lightOn = !!b.light;
  const lightBox = h('div', { hidden: !lightOn }, b.light && [h('div', { class: 'colors' }, colorInput(b.light, 'color', '빛 색')), sliderField(F, b.id, b.light, 'strength', '밝기', LIMITS.light.strength)]);
  return [
    h('div', { class: 'editHead' }, h('div', {}, h('h2', {}, b.name), h('p', {}, `${{ builtin: '기본 배경(코드로 그림, 색만 바꿀 수 있어요)', image: '그림 배경', glb: '3D 배경' }[b.type]} · ${b.id}`))),
    h('div', { class: 'block' }, h('h3', {}, '이름과 색'),
      field(F, b.id, 'name', '이름', text(b, 'name', LIMITS.text.backdropName)),
      b.type === 'builtin' && field(F, b.id, 'colors', '색', h('div', { class: 'colors' }, colorInput(b.colors, 'wall', '벽'), colorInput(b.colors, 'floor', '바닥'), colorInput(b.colors, 'awning', '차양'))),
      b.type !== 'builtin' && h('p', { class: 'note' }, `파일: ${b.file}`),
      field(F, b.id, 'light', '빛', h('div', {}, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: lightOn, onchange: (e) => { if (e.target.checked) b.light = { color: '#fff1d6', strength: 1 }; else delete b.light; changed(); renderEditor(); } }), '빛 색과 밝기 바꾸기'), lightBox), '그림과 기계 밝기가 어울리지 않을 때 써요.')),
    h('div', { class: 'block' }, h('h3', {}, '이 배경을 쓰는 기계'),
      h('ul', { class: 'hist' }, items('machines').map((mc) => h('li', {}, h('span', {}, h('span', { class: 'what' }, mc.name), h('span', { class: 'when' }, mc.backdrop === b.id ? ' · 지금 이 배경' : ` · 지금 ${find('backdrops', mc.backdrop)?.name ?? '없는 배경'}`)),
        mc.backdrop === b.id ? h('span', { class: 'chip common' }, '쓰는 중') : h('button', { type: 'button', class: 'ghost', onclick: () => { mc.backdrop = b.id; changed(); renderEditor(); } }, '이 배경으로'))))),
    b.type !== 'builtin' && h('div', { class: 'block' }, h('h3', {}, '지우기'),
      users.length ? h('p', { class: 'lead' }, `${users.map((x) => x.name).join(', ')} 기계가 쓰고 있어 지울 수 없어요. 그 기계의 배경을 먼저 바꾸세요.`) : h('p', { class: 'lead' }, '저장하면 이 브라우저에서 파일도 지워요.'),
      h('button', { type: 'button', class: 'danger', disabled: users.length > 0, onclick: async () => {
        if (!(await confirmBox(`${b.name} 지우기`, '목록에서 빼요. 저장하면 이 브라우저의 게임에서도 빠져요.', '지우기'))) return;
        const list = items('backdrops'); list.splice(list.indexOf(b), 1); S.staged.delete(b.file); S.sel.backdrops = list[0]?.id; changed(); render();
      } }, '이 배경 지우기')),
  ];
}

async function addBackdrop(file) {
  const ext = file.name.toLowerCase().match(/\.(webp|jpe?g|png|glb)$/)?.[1];
  if (!ext) return toast('webp·jpg·png 그림이나 GLB 만 올릴 수 있어요.', true);
  const id = newId(file.name, 'backdrop', items('backdrops').map((x) => x.id));
  try {
    const up = await upload('backdrop', id, file);
    stage(up);
    const name = [...file.name.replace(/\.[^.]+$/, '')].slice(0, LIMITS.text.backdropName).join('');
    items('backdrops').push({ id, name: name || '새 배경', type: ext === 'glb' ? 'glb' : 'image', file: up.file });
    S.sel.backdrops = id;
    toast(['올렸어요. "이 배경으로"를 눌러 기계에 깔아 보세요.', ...up.warnings].join(' '));
    changed(); render();
  } catch (e) { toast(e.message, true, 9000); }
}

// ── 불러오기와 저장 ─────────────────────────────────
const NOTICE_BROKEN = '이 브라우저에 저장한 설정을 읽지 못해 원래 설정으로 열었어요. 저장하면 지금 화면의 값으로 바뀌어요.';
/** 공개 데이터 위에 이 브라우저에 저장한 것을 덮어 연다. */
async function load() {
  for (const f of FILES) {
    const r = await fetch(at(`data/${f}.json`), { cache: 'no-cache' });
    if (!r.ok && f === 'game') { S.base.game = clone(GAME_DEFAULT); continue; }
    if (!r.ok) throw new Error(`data/${f}.json 을 받지 못했어요. 인터넷 연결을 확인하고 새로 고치세요.`);
    S.base[f] = await r.json();
  }
  let saved = null;
  try { saved = await readSaved(); } catch { toast('이 브라우저는 저장을 막아 두었어요(사생활 보호 창 등). 고쳐 볼 수는 있지만 저장되지 않아요.', true, 12000); }
  const merged = {};
  if (saved?.format === FORMAT) for (const f of FILES) merged[f] = merge(f, S.base[f], saved.changes?.[f]);
  const broken = saved && (saved.format !== FORMAT || problems(merged).length);
  if (broken) toast(NOTICE_BROKEN, true, 12000);
  S.hasSaved = !!saved;
  S.savedFiles = !broken && saved?.files ? saved.files : {};
  for (const [file, blob] of Object.entries(S.savedFiles)) S.blobs.set(file, URL.createObjectURL(blob));
  for (const f of FILES) { S.saved[f] = clone(saved && !broken ? merged[f] : S.base[f]); S.draft[f] = clone(S.saved[f]); }
  await learnFiles();
  changed({ preview: false });
}
/** 같은 검사(parse*)에 걸린 것들. */
function problems(d) {
  const mons = parseMonsters(d.monsters);
  return [...mons.errors, ...parseMachines(d.machines, (d.monsters?.monsters ?? []).map((x) => x?.id)).errors, ...parseBackdrops(d.backdrops).errors, ...parseGame(d.game).errors];
}
/** 서버가 없어 폴더를 볼 수 없으니, 있을 만한 기계 모델과 인형 모델의 크기를 물어서 안다(버전 카드·기계 모양 고르기용). */
async function learnFiles() {
  const want = [...items('machines').map((mc) => `models/machine/${mc.id}.glb`), ...SPECIES.filter((k) => !NO_MODEL.has(k.id)).map((k) => `models/dolls/${k.id}.glb`)];
  const ask = (f) => fetch(at(f), { method: 'HEAD' }).then((r) => (r.ok ? Number(r.headers.get('content-length')) || 0 : null));
  const sizes = await Promise.all(want.map((f) => ask(f).catch(() => ask(f)).catch(() => null))); // 간단한 서버는 몰아 물으면 가끔 연결을 끊는다
  S.sizes = {};
  want.forEach((f, i) => { if (sizes[i] != null) S.sizes[f] = sizes[i]; });
  for (const [f, blob] of Object.entries(S.savedFiles)) S.sizes[f] = blob.size;
  S.files = { machine: want.filter((f) => f.startsWith('models/machine/') && f in S.sizes).concat(Object.keys(S.savedFiles).filter((f) => f.startsWith('models/machine/'))) };
}

async function save() {
  check();
  const dirty = FILES.filter(isDirty), bad = dirty.flatMap((f) => S.errors[f].map((e) => ({ f, ...e })));
  if (bad.length) {
    toast(`고칠 곳이 ${bad.length}개 있어 저장하지 않았어요. 빨간 칸을 고치세요.`, true);
    const first = bad[0];
    if (S.tab !== first.f) setTab(first.f);
    if (first.id && find(first.f, first.id)) select(first.id);
    $('editCol').querySelector('.field.bad, [data-field].bad')?.scrollIntoView({ block: 'center' });
    $('editCol').querySelector('.bad input, .bad select, .bad textarea')?.focus();
    return;
  }
  $('save').disabled = true;
  try {
    const changes = {}, files = {};
    for (const f of FILES) { const d = diff(f, S.base[f], S.draft[f]); if (!isEmpty(d)) changes[f] = d; }
    for (const file of filesOf(S.draft)) { const blob = S.staged.get(file) ?? S.savedFiles[file]; if (blob) files[file] = blob; } // 쓰지 않게 된 파일은 버린다
    if (Object.keys(changes).length || Object.keys(files).length) await writeSaved({ format: FORMAT, changes, files });
    else await clearSaved();
    S.hasSaved = Object.keys(changes).length > 0 || Object.keys(files).length > 0;
    for (const f of FILES) S.saved[f] = clone(S.draft[f]);
    S.savedFiles = files; S.staged.clear(); // blob: 주소는 그대로 둔다(같은 내용이 이제 저장돼 있다)
    changed({ preview: false });
    renderEditor();
    $('savedNote').hidden = false;
    toast('이 브라우저에 저장했어요. 게임을 열면 바로 쓰여요.', false, 8000);
  } catch (e) {
    toast(e?.name === 'QuotaExceededError' ? '저장 공간이 모자라요. 큰 모델 파일을 빼거나 작게 만들어 다시 저장하세요.' : `저장하지 못했어요. 이 브라우저가 저장을 막았을 수 있어요(사생활 보호 창 등). (${e?.message ?? e})`, true, 12000);
  } finally { paintDirty(); }
}

async function resetAll() {
  if (!(await confirmBox('처음으로', '이 브라우저에 저장한 설정과 올린 파일을 지우고 원래 게임 설정으로 돌아가요. 점수와 도감은 그대로예요.', '처음으로'))) return;
  try { await clearSaved(); } catch (e) { toast(`지우지 못했어요: ${e?.message ?? e}`, true, 9000); return; }
  leaving = true; location.reload();
}

$('save').addEventListener('click', save);
$('reset').addEventListener('click', resetAll);
addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); if (!$('save').disabled) save(); } });
addEventListener('beforeunload', (e) => { if (anyDirty() && !leaving) { e.preventDefault(); e.returnValue = ''; } });

// 탭: 클릭과 화살표 키
const tabs = [...document.querySelectorAll('#tabs [role="tab"]')];
for (const b of tabs) {
  b.addEventListener('click', () => setTab(b.dataset.tab));
  b.addEventListener('keydown', (e) => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const next = tabs[(tabs.indexOf(b) + d + tabs.length) % tabs.length];
    next.focus(); setTab(next.dataset.tab);
  });
}

const tabFromHash = () => (location.hash.slice(1) in LABEL ? location.hash.slice(1) : 'game');
addEventListener('hashchange', () => { if (tabFromHash() !== S.tab) setTab(tabFromHash()); });
try {
  await load();
  setTab(tabFromHash());
  makeThumbs();
} catch (e) {
  $('editCol').replaceChildren(h('p', { class: 'bad-box' }, e.message));
}
