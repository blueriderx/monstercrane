// 화면 조립: 입력 → 시뮬레이션 → 그리기, 점수·도감·창.
import * as audio from './audio.js';
import { MACHINES, MONSTERS, VERSIONS, applyData, dropMonster, isRare, loadData, loadGame, parseGame } from './data.js';
import { T, chooseLang, lang } from './lang.js';
import { dollModels, loadDolls, loadNear } from './models.js';
import { hasShape, plushMesh } from './plush.js';
import { load, parseSave, store } from './save.js';
import { Sim, initPhysics } from './sim.js';

const $ = (id) => document.getElementById(id);
const ui = $('ui'), canvas = $('view');
/** 관리 화면이 같은 출처에서 품고 있을 때만 미리보기다. 링크로 열면 보통 게임이 된다. */
const query = new URLSearchParams(location.search), preview = query.has('preview') && parent !== window && (() => { try { return parent.location.origin === location.origin; } catch { return false; } })();
// 관리 화면에서 이 브라우저에 저장한 설정(js/custom.js). 표시가 없으면 아무것도 더 받지 않는다. 깨졌으면 원래 설정으로 연다
const marked = !preview && (() => { try { return !!localStorage.getItem('monstercrane.custom'); } catch { return false; } })();
const custom = marked ? await import('./custom.js').then((m) => m.customReader()).catch((e) => { console.warn('저장한 설정을 쓰지 않고 원래 설정으로 엽니다.', e); return null; }) : null;
let game = await loadGame(custom ?? undefined);
// 주소의 ?version=(blender/ 입구도 이것을 붙여 보낸다) → data/game.json의 기본값. 정해질 때까지는 어느 버전이든 같은 '불 켜는 중' 화면이다
const version = VERSIONS.find((v) => v === query.get('version')) ?? game.default;
const save = preview ? { ...parseSave(null), seenHelp: true } : load(version), still = matchMedia('(prefers-reduced-motion: reduce)');
const keep = () => { if (!preview) store(save, version); };
let stage, reveal, sim, machine, loading = false; // loading: 모델을 받는 동안 게임 시간을 멈춘다

// ── 상태 문구 ─────────────────────────────────────────
const text = (el, v) => { if (el.textContent !== String(v)) el.textContent = v; };
const say = (v) => text($('status'), v);
let toastTimer;
function toast(v) { text($('toast'), v); $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 2600); }

const met = () => MONSTERS.filter((k) => save.found[k.id]).length;
function refreshHud() {
  $('machineBtn').hidden = !game.choose;
  text($('scoreNum'), save.score.toLocaleString(lang));
  text($('dexCount'), `${met()}/${MONSTERS.length}`);
  $('soundBtn').classList.toggle('mute', !save.sfx);
  $('soundBtn').setAttribute('aria-label', save.sfx ? T.soundOff : T.soundOn);
  $('soundBtn').title = $('soundBtn').getAttribute('aria-label');
  text($('insetLabel'), stage.view.top ? T.frontView : T.topView);
  for (const el of document.querySelectorAll('.shake')) el.hidden = !machine?.shakes; // 0이면 단추·키 안내·도움말 문구가 모두 없다
}

// ── 기계 ─────────────────────────────────────────────
/** 느린 연결에서도 움직이는 것이 보이게 받은 용량을 같이 적는다. */
function fetching(what, bytes) { $('boot').hidden = false; $('bulbs').hidden = true; text($('bootText'), `${what} · ${(bytes / 1e6).toFixed(1)}MB`); }
/** 받는 안내를 거둔다. 아직 첫 장면이 없으면 '불 켜는 중'으로 되돌려 빈 화면이 나오지 않게 한다. */
function booting() { $('boot').hidden = !ui.hidden; $('bulbs').hidden = false; text($('bootText'), T.boot); }
/** 코드 모양이 없는 추가 몬스터의 모델을 기다린다. 읽지 못한 종은 이번 판에서 빼고, 뺀 것이 있으면 true. 받는 동안 진행을 보인다. */
async function ready(list) {
  loading = true;
  try { const failed = await loadDolls(list.filter((k) => k.model), { version, fresh: preview, progress: (n, all, bytes) => n < all && fetching(T.loadingDolls(n, all), bytes) }); for (const id of failed) { dropMonster(id); pictures.delete(id); } return failed.length > 0; } finally { loading = false; booting(); }
}
const arrived = []; // GLB가 도착해 갈아입을 차례를 기다리는 종
/** 나머지는 코드 모양으로 먼저 놀고, 이 판에 든 종부터 뒤에서 받아 바꾼다. */
const dressUp = (list) => loadDolls(list, { version, fresh: preview, arrived: (id) => stage.compile(plushMesh(list.find((k) => k.id === id), stage.skins)).then(() => arrived.push(id)) });
const firstMachine = (id = game.machine) => MACHINES.find((m) => m.id === id) ?? MACHINES[0];
let opening = 0;
async function openMachine(next) {
  const turn = ++opening, late = () => turn !== opening; // 그사이 다른 기계를 골랐다
  let filled;
  do {
    filled?.dispose();
    if (!next.species.length) throw new Error('noModels');
    filled = new Sim(next, (Math.random() * 2 ** 31) | 0);
  } while (await ready(filled.dolls.map((k) => k.species)) && !late());
  if (late()) return filled.dispose();
  loading = true;
  if (next !== machine) stage.loadCabinet(next, version, preview);
  await Promise.all([stage.setBackdrop(next.look, preview), document.fonts.load('40px "Jua"', next.sign)]);
  if (late()) return filled.dispose();
  sim?.dispose();
  sim = filled;
  if (next !== machine) stage.setMachine(next); else stage.clearDolls();
  machine = next;
  // 쏟아지는 첫 1.6초는 미리 돌려 두어 그만큼 빨리 놀게 한다. 움직임을 줄인 사람에게는 전부 생략한다
  while (sim.state === 'filling' && (still.matches || sim.t < 1.6)) sim.step();
  sim.events = sim.events.filter((e) => e.type !== 'bump'); // 밀린 부딪는 소리가 한꺼번에 나지 않게
  await stage.prepare(sim);
  if (late()) return;
  loading = false;
  dressUp(sim.dolls.map((k) => k.species));
  Object.assign(stage.view, { goalZoom: 0, goalDip: 0 });
  $('toast').classList.remove('on');
  refreshHud();
}

// ── 뽑기 성공 ─────────────────────────────────────────
const queue = [];
let wait = 0, guard = 0;
/** 집계와 저장을 먼저 끝낸 뒤 연출을 예약한다. */
function award(species) {
  const from = save.score;
  save.score += machine.points;
  save.found[species.id] = (save.found[species.id] ?? 0) + 1;
  keep();
  refreshHud();
  queue.push({ species, from, count: save.found[species.id], near: loadNear(species, { version, fresh: preview }) }); // 봉투가 열리기 전에 받아 두려고 지금 시작한다
  if (queue.length === 1 && !$('result').open) wait = 0.9; // 나오는 곳에 떨어지는 모습까지 보이고
}

let blend = 0, scoreTimer;
function showReveal() {
  const win = queue.shift(), { species } = win, rare = isRare(species), dialog = $('result');
  sim.collect();
  releaseInput();
  stage.view.goalDip = 0;
  $('card').hidden = true; $('skip').hidden = false; $('live').textContent = '';
  dialog.showModal();
  blend = 0;
  audio.duck(true); audio.motorSpeed(0);
  let shakes = 0;
  clearInterval(scoreTimer);
  scoreTimer = setInterval(() => { if (reveal.phase === 'shake' && !still.matches) audio.play('shake', { rate: 0.9 + 0.12 * shakes++, gain: 0.9 }); }, 330);
  reveal.open(species, still.matches, (phase) => {
    if (phase === 'open') { audio.play('tear'); audio.pop(rare); }
    if (phase === 'show') audio.play(rare ? 'rare' : 'win');
    if (phase === 'result') showCard(win, rare);
  }, win.near);
}
function showCard({ species, from, count }, rare) {
  clearInterval(scoreTimer);
  const fresh = count === 1, stars = rare ? 3 : 1;
  $('cardNew').className = 'tag'; $('cardNew').style.setProperty('--c', fresh ? '#d93c22' : '#6b5478'); text($('cardNew'), fresh ? T.fresh : T.nth(count));
  $('cardElement').className = 'tag'; $('cardElement').style.setProperty('--c', species.ink); text($('cardElement'), T.elements[species.element]);
  text($('cardName'), species.name);
  $('cardStars').innerHTML = '★'.repeat(stars) + `<i>${'★'.repeat(3 - stars)}</i>`;
  $('cardStars').setAttribute('role', 'img'); $('cardStars').setAttribute('aria-label', T.stars(stars));
  text($('cardNote'), species.note);
  text($('cardGain'), `+${T.gain(machine.points)}`);
  $('skip').hidden = true; $('card').hidden = false;
  $('live').textContent = T.live(species.name, T.elements[species.element], rare, count, machine.points, from + machine.points);
  if (fresh) audio.play('newfriend', { gain: 0.8 });
  // 점수가 올라간다
  const steps = still.matches ? 1 : 10; let k = 0;
  const tick = () => { k++; text($('cardTotal'), Math.round(from + (machine.points * k) / steps).toLocaleString(lang)); if (steps > 1) audio.play('point', { rate: 0.8 + k * 0.06, gain: 0.5 }); if (k >= steps) clearInterval(scoreTimer); };
  text($('cardTotal'), from.toLocaleString(lang));
  scoreTimer = setInterval(tick, 70);
  guard = performance.now() + 450;
  $('again').focus({ preventScroll: true });
}
function closeReveal(then) {
  if (!reveal.done || performance.now() < guard) return;
  clearInterval(scoreTimer);
  reveal.close(); $('result').close();
  audio.duck(false);
  guard = performance.now() + 400; // 연타가 다음 하강으로 새지 않게
  wait = 0;
  canvas.focus?.();
  then?.();
}
$('result').addEventListener('pointerdown', () => { if (!reveal.done) { reveal.skip(); } });
$('result').addEventListener('keydown', (e) => { if (!reveal.done && [' ', 'Enter'].includes(e.key) && !e.repeat) { e.preventDefault(); reveal.skip(); } });
$('result').addEventListener('cancel', (e) => { e.preventDefault(); if (reveal.done) closeReveal(); else reveal.skip(); });
$('again').addEventListener('click', () => closeReveal());
$('toDex').addEventListener('click', () => closeReveal(openDex));

// ── 도감·기계 고르기 ───────────────────────────────────
const pictures = new Map();
/** 도감 그림은 처음 필요할 때 실제 모델로 찍어 둔다. */
function shoot(list) {
  const model = (k) => dollModels.get(k.id)?.parts, rest = list.filter((k) => hasShape(k) && (!pictures.has(k.id) || pictures.get(k.id).model !== model(k))); // 못 받았던 모델이 나중에 오면 다시 찍는다
  if (rest.length) stage.portraits(320, rest, (k) => { const c = document.createElement('canvas'); c.model = model(k); pictures.set(k.id, c); return c; });
}
const picture = (id, size) => { const c = document.createElement('canvas'); c.width = c.height = 320; const g = c.getContext('2d'), shot = pictures.get(id); if (shot) g.drawImage(shot, 0, 0, 320, 320); else { g.font = '400 200px "Jua"'; g.textAlign = 'center'; g.fillText('?', 160, 230); } /* 아직 받지 않은 추가 몬스터 */ if (size) c.style.width = `${size}px`; return c; };
const make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
/** 있는 모양으로 바로 열고, 뽑은 적 있는 종의 모델은 오는 대로 그림을 바꾼다. */
async function openDex() {
  releaseInput();
  fillDex();
  openDialog($('dex'));
  const lost = await loadDolls(MONSTERS.filter((k) => save.found[k.id]), { version, fresh: preview, arrived: (id) => { arrived.push(id); if ($('dex').open) fillDex(); } });
  for (const id of lost) dropMonster(id);
  if (lost.length) { fillDex(); refreshHud(); }
}
function fillDex() {
  shoot(MONSTERS);
  $('dexList').replaceChildren(...MONSTERS.map((k) => {
    const n = save.found[k.id], tags = [make('span', { className: 'tag', textContent: T.elements[k.element], style: `--c:${k.ink}` })];
    if (isRare(k)) tags.push(' ', make('span', { className: 'tag rare', textContent: T.rare }));
    const pic = picture(k.id); pic.setAttribute('aria-hidden', 'true');
    return make('li', { className: n ? '' : 'no' }, pic, make('b', { textContent: n ? k.name : T.unmet }), ...tags, make('p', { textContent: n ? `${k.note} ${T.caught(n)}` : '' }));
  }));
  text($('dexSum'), T.dexSum(MONSTERS.length, met()));
}
const POSTER = ['kkubeok', 'tteukkeum', 'kkongbeom']; // 기계마다 가격표에 붙는 인형
async function openMachines() {
  const several = MACHINES.filter((m) => m.species.length).length > 1; // 하나뿐이면 다른 버전 링크만 남는다
  $('priceList').hidden = !several; text($('machinesTitle'), several ? T.machines : T.versions);
  const faces = MACHINES.map((m, i) => m.species.find((k) => k.id === POSTER[i]) ?? m.species[0]).filter(Boolean);
  await ready(faces);
  shoot(faces);
  $('priceList').replaceChildren(...MACHINES.filter((m) => m.species.length).map((m) => {
    const b = make('button', { type: 'button' }, make('span', { className: 'pic' }, picture((faces.find((k) => k.id === POSTER[MACHINES.indexOf(m)] && m.species.includes(k)) ?? m.species[0]).id, Math.max(40, Math.min(86, 62 * m.s)))),
      make('span', {}, make('strong', { textContent: m.name }), make('small', { textContent: T.inside(m.count) })), make('em', { textContent: T.gain(m.points) }));
    b.setAttribute('aria-pressed', m === machine);
    b.addEventListener('click', () => { $('machines').close(); if (m !== machine) openMachine(m).catch(broken); });
    return b;
  }));
  openDialog($('machines'));
}
function openDialog(d) { releaseInput(); d.showModal(); }
for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click', () => b.closest('dialog').close());
$('help').addEventListener('close', () => { save.seenHelp = true; keep(); });
for (const b of $('langs').children) { b.setAttribute('aria-pressed', b.lang === lang); b.addEventListener('click', () => { if (b.lang !== lang) chooseLang(b.lang); }); }
$('dexBtn').addEventListener('click', openDex);
$('helpBtn').addEventListener('click', () => openDialog($('help')));
$('machineBtn').addEventListener('click', () => { if (['ready', 'filling'].includes(sim.state)) openMachines(); else toast(T.busy); });

// 소리 단추 하나가 음악과 효과음을 같이 켜고 끈다. 저장값은 두 칸 그대로, 옛 저장에서 다르면 하나라도 켜져 있으면 켠다
const sound = (v) => { save.music = save.sfx = v; audio.setMusic(v); audio.setSfx(v); };
sound(save.music || save.sfx);
$('soundBtn').addEventListener('click', () => { sound(!save.sfx); keep(); refreshHud(); });

// ── 조작 ─────────────────────────────────────────────
const keys = new Set(), stick = { x: 0, y: 0 }; // 화면 기준: 오른쪽 +x, 위 +y
let joyPointer = null, leverPointer = null, turnPointer = null, last;
const setStick = (x, y) => { const n = Math.max(1, Math.hypot(x, y)); stick.x = x / n; stick.y = y / n; $('joy').style.setProperty('--x', `${stick.x * 34}px`); $('joy').style.setProperty('--y', `${-stick.y * 34}px`); };
function releaseInput() { keys.clear(); joyPointer = leverPointer = turnPointer = null; touches.clear(); setStick(0, 0); }

function drop() {
  if (loading || performance.now() < guard || document.querySelector('dialog[open]')) return;
  if (sim.drop()) { stage.press = 1; navigator.vibrate?.(15); }
}
$('drop').addEventListener('click', drop);
function shake() {
  if (loading || document.querySelector('dialog[open]')) return;
  sim.shake(); // 소리·떨림은 'shake' 이벤트에서
}
$('shake').addEventListener('click', shake);

const joyAt = (e) => { const r = $('joy').getBoundingClientRect(); setStick((e.clientX - r.x - r.width / 2) / (r.width * 0.32), -(e.clientY - r.y - r.height / 2) / (r.height * 0.32)); };
$('joy').addEventListener('pointerdown', (e) => { if (joyPointer !== null) return; joyPointer = e.pointerId; $('joy').setPointerCapture(e.pointerId); joyAt(e); });
$('joy').addEventListener('pointermove', (e) => { if (e.pointerId === joyPointer) joyAt(e); });
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) $('joy').addEventListener(type, (e) => { if (e.pointerId === joyPointer) { joyPointer = null; setStick(0, 0); } });

const clampZoom = (z) => Math.max(-1, Math.min(1, z));
const touches = new Map(); // 두 손가락 확대
let spread = 0;
const gap = () => { const [a, b] = [...touches.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch') { touches.set(e.pointerId, [e.clientX, e.clientY]); if (touches.size === 2) { spread = gap(); turnPointer = null; canvas.setPointerCapture(e.pointerId); return; } }
  const what = stage.pick(e.clientX, e.clientY);
  last = [e.clientX, e.clientY];
  if (what === 'button') return drop();
  canvas.setPointerCapture(e.pointerId);
  if (what === 'lever' && joyPointer === null) leverPointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
  else if (turnPointer === null) turnPointer = e.pointerId;
});
canvas.addEventListener('pointermove', (e) => {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (touches.size === 2) { const g = gap(); stage.view.goalZoom = clampZoom(stage.view.goalZoom + ((g - spread) / Math.min(innerWidth, innerHeight)) * 2.2); spread = g; refreshHud(); return; }
  if (leverPointer?.id === e.pointerId) setStick((e.clientX - leverPointer.x) / 46, -(e.clientY - leverPointer.y) / 46);
  else if (turnPointer === e.pointerId) {
    const v = stage.view;
    if (!v.top) { v.goalYaw = Math.max(-1.25, Math.min(1.25, v.goalYaw - (e.clientX - last[0]) * 0.006)); v.goalPitch = Math.max(0.03, Math.min(1.0, v.goalPitch + (e.clientY - last[1]) * 0.004)); refreshHud(); }
    last = [e.clientX, e.clientY];
  } else if (e.pointerType === 'mouse') canvas.className = stage.pick(e.clientX, e.clientY) ?? '';
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, (e) => {
  touches.delete(e.pointerId);
  if (leverPointer?.id === e.pointerId) { leverPointer = null; setStick(0, 0); }
  if (turnPointer === e.pointerId) turnPointer = null;
});
canvas.addEventListener('wheel', (e) => { e.preventDefault(); stage.view.goalZoom = clampZoom(stage.view.goalZoom - e.deltaY * 0.002); refreshHud(); }, { passive: false });

const swap = () => { const v = stage.view; v.top = !v.top; refreshHud(); };
const turn = (d) => { const v = stage.view; if (!v.top) v.goalYaw = Math.max(-1.25, Math.min(1.25, v.goalYaw + d)); };
// 배경을 두 번 누르면 처음 방향·크기로. 캔버스는 touch-action: none이라 브라우저의 두 번 눌러 확대와 겹치지 않는다
let tap = null, press = null;
canvas.addEventListener('pointerdown', (e) => { press = { x: e.clientX, y: e.clientY, t: e.timeStamp }; });
canvas.addEventListener('pointerup', (e) => {
  const calm = press && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 10 && e.timeStamp - press.t < 300 && touches.size === 0 && !stage.pick(e.clientX, e.clientY);
  if (calm && tap && e.timeStamp - tap.t < 350 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 30) { Object.assign(stage.view, { goalYaw: 0, goalPitch: 0.2, goalZoom: 0 }); tap = null; }
  else tap = calm ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null;
});

const MOVE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, 1], KeyS: [0, -1] };
addEventListener('keydown', (e) => {
  if (!preview) audio.start();
  if (e.repeat && [' ', 'Enter'].includes(e.key)) return e.preventDefault(); // 누르고 있어도 한 번만
  if (e.ctrlKey || e.metaKey || e.altKey) return keys.clear(); // 맥은 ⌘을 누른 동안 다른 키의 keyup을 보내지 않아 눌린 채로 남는다
  if (document.querySelector('dialog[open]')) return;
  if (MOVE[e.code]) { e.preventDefault(); if (!e.repeat) keys.add(e.code); } // 창이 떠 있을 때부터 눌려 있던 키는 창을 닫아도 집게를 움직이지 않는다
  else if (e.code === 'Space' && !e.target.closest?.('button:not(#drop)')) { e.preventDefault(); $('drop').classList.add('down'); drop(); }
  else if (e.code === 'KeyC') swap();
  else if (e.code === 'KeyX' && !e.repeat && machine.shakes) shake();
  else if (e.code === 'KeyQ' || e.code === 'KeyE') turn(e.code === 'KeyQ' ? -0.36 : 0.36);
});
addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'Space') $('drop').classList.remove('down'); });
for (const type of ['blur', 'orientationchange']) addEventListener(type, releaseInput);
document.addEventListener('visibilitychange', releaseInput);
if (!preview) for (const type of ['pointerdown', 'pointerup']) addEventListener(type, () => audio.start(), true); // 터치는 손을 뗄 때라야 소리가 허락된다
addEventListener('contextmenu', (e) => { if (!e.target.closest('dialog')) e.preventDefault(); });
document.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; audio.play('button'); if (e.detail && !b.closest('dialog')) b.blur(); }, true); // 마우스로 누른 뒤 스페이스가 그 버튼을 또 누르지 않게

function readInput() {
  let { x, y } = stick;
  for (const k of keys) { x += MOVE[k][0]; y += MOVE[k][1]; }
  const yaw = stage.view.top ? 0 : stage.view.yaw, c = Math.cos(yaw), s = Math.sin(yaw);
  sim.input = { x: x * c - y * s, z: -x * s - y * c }; // 보는 방향 기준으로 돌린다
}

// ── 한 프레임 ─────────────────────────────────────────
let lastTick = 0;
function handle(e) {
  const near = 0.55 + 0.45 * Math.min(1, (e.power ?? 0) / 9);
  switch (e.type) {
    case 'state':
      say(T.state[e.state]);
      if (e.state === 'close') audio.play('close');
      // 들고 와서 놓는 순간 인형 나오는 곳까지 내려다본다
      if (e.state === 'release') stage.view.goalDip = sim.held() && !still.matches ? 1 : 0;
      if (e.state === 'ready' && !queue.length) stage.view.goalDip = 0;
      break;
    case 'touch': audio.play('touch', { gain: 0.9 }); break;
    case 'shake': // 센 흔들기일수록 크고 낮게
      audio.play('shake', { gain: 0.45 + 0.55 * e.power, rate: 1.2 - 0.4 * e.power });
      stage.jolt(e.power);
      if (!still.matches) navigator.vibrate?.(Math.round(25 + 45 * e.power));
      break;
    case 'bump': audio.play('bump', { gain: Math.min(1, e.power / 10) ** 1.4 * 0.8, rate: 1.5 - near * 0.6, limit: 4 }); break;
    case 'held': say(T.held); audio.play('held'); break;
    case 'slip': say(T.slip); audio.play('slip'); break;
    case 'win': audio.play('chute'); award(e.species); break;
    case 'result': if (!e.wins) toast(e.lifted ? T.lost : T.empty); break;
    case 'refill': toast(T.refill);
      if (sim.dolls.every((k) => hasShape(k.species))) dressUp(sim.dolls.map((k) => k.species)); else openMachine(machine).catch(broken); // 모델부터 받아야 하는 종이 섞였으면 새로 채운다
      break;
  }
}

const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
// 작은 창은 끌어서 옮긴다. 옮긴 자리(창 가운데)는 화면에 대한 비율로 기억한다
const INSET_KEY = 'monstercrane.inset';
let insetAt = null, insetDrag = null;
if (!preview) try { const at = JSON.parse(localStorage.getItem(INSET_KEY)); if (at?.length === 2 && at.every(Number.isFinite)) insetAt = at; } catch { /* 기본 자리에 둔다 */ }
/** 창의 자리를 정하고 그림 그릴 사각형을 돌려준다. 그림은 캔버스에 그려져 다른 칸 밑으로 들어가므로 겹치지 않게 밀어낸다. */
function placeInset() {
  const el = $('inset'); el.style.translate = '';
  const r = rectOf(el), home = { x: r.x, y: r.y };
  if (insetAt) {
    r.x = insetAt[0] * innerWidth - r.width / 2; r.y = insetAt[1] * innerHeight - r.height / 2;
    const inside = () => { r.x = Math.max(4, Math.min(innerWidth - r.width - 4, r.x)); r.y = Math.max(4, Math.min(innerHeight - r.height - 4, r.y)); };
    const others = ['score', 'timer', 'tools', 'joy', 'shake', 'drop', 'keys'].map((id) => rectOf($(id))).filter((o) => o.width);
    inside();
    for (let turn = 0; turn < 4; turn++) for (const o of others) {
      const push = [[o.x - 6 - r.width - r.x, 0], [o.x + o.width + 6 - r.x, 0], [0, o.y - 6 - r.height - r.y], [0, o.y + o.height + 6 - r.y]]; // 왼쪽, 오른쪽, 위, 아래로
      if (push[0][0] >= 0 || push[1][0] <= 0 || push[2][1] >= 0 || push[3][1] <= 0) continue;
      const [dx, dy] = push.filter(([x, y]) => r.x + x >= 0 && r.x + x + r.width <= innerWidth && r.y + y >= 0 && r.y + y + r.height <= innerHeight).sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]))[0] ?? [0, 0];
      r.x += dx; r.y += dy;
    }
    el.style.translate = `${r.x - home.x}px ${r.y - home.y}px`;
  }
  const css = getComputedStyle(el), side = parseFloat(css.borderLeftWidth), bottom = parseFloat(css.borderBottomWidth);
  return { x: r.x + side, y: r.y + side, width: r.width - side * 2, height: r.height - side - bottom };
}
$('inset').addEventListener('pointerdown', (e) => {
  if (e.button || insetDrag?.on) return;
  const r = rectOf($('inset')); $('inset').setPointerCapture(e.pointerId);
  insetDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: r.x + r.width / 2, cy: r.y + r.height / 2, on: true, moved: false };
});
$('inset').addEventListener('pointermove', (e) => {
  if (!insetDrag?.on || insetDrag.id !== e.pointerId) return;
  const dx = e.clientX - insetDrag.x, dy = e.clientY - insetDrag.y;
  if (!insetDrag.moved && Math.hypot(dx, dy) < 8) return; // 손가락의 작은 떨림은 누르기로 친다
  insetDrag.moved = true;
  insetAt = [(insetDrag.cx + dx) / innerWidth, (insetDrag.cy + dy) / innerHeight];
  if (stage.layout) stage.layout.inset = placeInset();
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) $('inset').addEventListener(type, (e) => {
  if (!insetDrag?.on || insetDrag.id !== e.pointerId) return;
  insetDrag.on = false;
  if (insetDrag.moved && !preview) try { localStorage.setItem(INSET_KEY, JSON.stringify(insetAt)); } catch { /* 이번에만 옮긴다 */ }
});
$('inset').addEventListener('click', (e) => { if (!(e.detail && insetDrag?.moved)) swap(); }); // detail 0은 키보드

let then = 0, sized = '', nextDress = 0;
function layout() {
  const key = `${innerWidth}x${innerHeight}`;
  if (key !== sized) { sized = key; stage.layout = null; }
  if (!stage.layout) {
    stage.layout = { inset: placeInset() };
    stage.resize(rectOf($('box')));
  }
}

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, (now - then) / 1000 || 0);
  then = now;
  layout();
  if ($('result').open) {
    if (reveal.done) blend = Math.min(1, blend + dt * 3.2);
    const a = { x: 0, y: innerHeight * 0.04, width: innerWidth, height: innerHeight * 0.88 }, b = rectOf($('show')), k = still.matches ? 1 : 1 - (1 - blend) ** 3;
    reveal.render(dt, Object.fromEntries(Object.keys(a).map((n) => [n, a[n] + (b[n] - a[n]) * k])));
    return;
  }
  // 창이 떠 있는 동안에는 시간이 멈춘다(처음 채우는 모습은 보여 준다)
  if (!loading && (!document.querySelector('dialog[open]') || sim.state === 'filling')) {
    readInput();
    sim.advance(dt);
    for (const e of sim.events.splice(0)) handle(e);
    if (queue.length && (wait -= dt) <= 0) showReveal();
  }
  // 뒤에서 받은 모양으로 갈아입힌다. 기계는 집게가 쉴 때 한 번에, 인형은 한 프레임에 한 종씩
  if (!loading && stage.shell && (sim.state === 'filling' || (sim.state === 'ready' && !sim.timing))) stage.setMachine(machine);
  else if (arrived.length && now > nextDress) { stage.changeDoll(arrived.shift()); nextDress = now + 120; }
  const { state, timeLeft, timing } = sim, sec = Math.ceil(timeLeft);
  text($('time'), state === 'ready' ? sec : '–');
  $('ui').style.setProperty('--left', state === 'ready' ? (timeLeft / machine.turnSeconds).toFixed(3) : 0);
  $('drop').setAttribute('aria-disabled', state !== 'ready');
  if (machine.shakes) {
    const left = sim.shakesLeft; // 판이 시작될 때(ready) 다시 채워진다
    text($('shakes'), left);
    $('shake').setAttribute('aria-disabled', state !== 'ready' || !left || !!(sim.sway.x || sim.sway.z));
    if ($('shake').getAttribute('aria-label') !== T.shakeLeft(left)) $('shake').setAttribute('aria-label', T.shakeLeft(left));
  }
  const clock = state !== 'ready' ? 'off' : timing && sec <= 5 ? 'hurry' : '';
  if ($('timer').className !== clock) $('timer').className = clock;
  if (state === 'ready' && timing && sec <= 5 && sec > 0 && sec !== lastTick) audio.play('tick');
  lastTick = sec;
  const v = sim.hub.linvel(), move = Math.hypot(sim.car.vx, sim.car.vz) / 2.6;
  audio.motorSpeed($('result').open ? 0 : state === 'lower' || state === 'lift' ? Math.min(1, Math.abs(v.y) / 2.4) : Math.min(1, move), state === 'lower' ? 0.75 : state === 'lift' ? 1.35 : 1);
  if (!$('result').open) stage.render(sim, dt, stage.layout.inset, still.matches);
  if (stage.adapt(dt)) stage.layout = null;
}

// ── 관리 화면 미리보기 ─────────────────────────────────
/** 부모 창이 보낸 값으로 게임을 다시 연다. 첫 값을 받을 때까지 기다린다. */
function firstPreview() {
  text($('bootText'), T.waiting);
  return new Promise((done) => {
    addEventListener('message', async ({ source, origin, data }) => {
      if (source !== parent || origin !== location.origin || data?.type !== 'monstercrane-preview') return;
      try {
        applyData(data, { version, preview: true, lang });
        game = parseGame(data.game).value ?? game;
        if ($('result').open) { clearInterval(scoreTimer); reveal.close(); $('result').close(); }
        document.querySelectorAll('dialog[open]').forEach((d) => d.close());
        queue.length = 0; pictures.clear();
        await openMachine(firstMachine(data.machineId));
        done();
      } catch (e) { loading = false; console.warn(e); $('boot').hidden = false; $('bootText').textContent = T.errors[e.message] ?? e.message; }
    });
    parent.postMessage({ type: 'monstercrane-ready' }, location.origin);
  });
}

// ── 시작 ─────────────────────────────────────────────
const broken = (e) => { console.warn(e); fail(T.errors[e.message] ?? T.errors.files); }; // 우리가 던진 오류의 message는 lang.js errors의 키다
function fail(message) { $('boot').hidden = true; ui.hidden = true; $('fail').hidden = false; $('failText').textContent = message; }
$('retry').addEventListener('click', () => location.reload());
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fail(T.errors.graphics); });

try {
  const rest = Promise.all([preview ? null : (custom ? loadData({ version, lang, read: custom, preview: true }).catch((e) => { console.warn('저장한 설정을 쓰지 않고 원래 설정으로 엽니다.', e); return loadData({ version, lang }); }) : loadData({ version, lang })), initPhysics(), document.fonts.load('40px "Jua"', T.title)]);
  rest.catch(() => {}); // 아래 await rest 에 닿기 전에 거부돼도 Uncaught 가 또 찍히지 않게. 화면은 catch 의 broken 이 띄운다
  const [{ Stage }, { Reveal }] = await Promise.all([import('./scene.js'), import('./reveal.js')]);
  try { stage = new Stage(canvas); } catch (e) { console.warn(e); throw new Error('webgl'); }
  reveal = new Reveal(stage);
  await rest; // 그동안 그래픽 준비를 먼저 해 둔다
  $('otherVersion').href = `./?version=${version === 'blender' ? 'code' : 'blender'}${query.has('lang') ? `&lang=${lang}` : ''}`;
  text($('otherVersion'), version === 'blender' ? T.toCode : T.toBlender);
  if (preview) await firstPreview();
  else await openMachine(firstMachine());
  ui.hidden = false;
  booting();
  const watch = new ResizeObserver(() => { stage.layout = null; }); // 글이 들어와 윗줄 높이가 바뀌면 작은 창 자리도 다시 잰다
  for (const id of ['timer', 'score', 'tools', 'shake']) watch.observe($(id));
  if (!save.seenHelp) openDialog($('help'));
  requestAnimationFrame(tick);
} catch (e) {
  broken(e);
}

/** 점검용(test\/ 와 콘솔): 살아 있는 상태를 들여다본다. 게임 화면에서는 쓰지 않는다. */
export { sim, stage, reveal, award };
