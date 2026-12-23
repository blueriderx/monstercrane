// 화면 조립: 입력 → 시뮬레이션 → 그리기, 점수·도감·창.
import * as audio from './audio.js';
import { MACHINES, MONSTERS, VERSIONS, applyData, dropMonster, isRare, loadData, loadGame, parseGame } from './data.js';
import { dollModels, loadDolls, loadNear } from './models.js';
import { load, parseSave, store } from './save.js';
import { Sim, initPhysics } from './sim.js';

const $ = (id) => document.getElementById(id);
const ui = $('ui'), canvas = $('view');
/** 관리 화면이 같은 출처에서 품고 있을 때만 미리보기다. 링크로 열면 보통 게임이 된다. */
const query = new URLSearchParams(location.search), preview = query.has('preview') && parent !== window && (() => { try { return parent.location.origin === location.origin; } catch { return false; } })();
let game = await loadGame();
// 주소의 ?version= → blender/ 입구 → data/game.json의 기본값. 정해질 때까지는 어느 버전이든 같은 '불 켜는 중' 화면이다
const version = VERSIONS.find((v) => v === query.get('version')) ?? (document.documentElement.dataset.version === 'blender' ? 'blender' : game.default);
const save = preview ? { ...parseSave(null), seenHelp: true } : load(version), still = matchMedia('(prefers-reduced-motion: reduce)');
const keep = () => { if (!preview) store(save, version); };
let stage, reveal, sim, machine, loading = false; // loading: 모델을 받는 동안 게임 시간을 멈춘다

// ── 상태 문구 ─────────────────────────────────────────
const SAY = { filling: '인형을 채우고 있어요', ready: '레버로 자리를 잡아요', lower: '집게가 내려가요', close: '꼭 붙잡는 중', lift: '살살 올리는 중', carry: '구멍으로 옮기는 중', release: '집게를 여는 중' };
const text = (el, v) => { if (el.textContent !== String(v)) el.textContent = v; };
const say = (v) => text($('status'), v);
let toastTimer;
function toast(v) { text($('toast'), v); $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 2600); }

const met = () => MONSTERS.filter((k) => save.found[k.id]).length;
function refreshHud() {
  text($('machineName'), machine.name);
  $('machineBtn').hidden = !game.choose;
  text($('scoreNum'), save.score.toLocaleString('ko-KR'));
  text($('dexCount'), `${met()}/${MONSTERS.length}`);
  for (const [id, key, name] of [['musicBtn', 'music', '배경음악'], ['sfxBtn', 'sfx', '효과음']]) {
    $(id).setAttribute('aria-pressed', save[key]);
    $(id).setAttribute('aria-label', name);
    $(id).title = `${name} ${save[key] ? '끄기' : '켜기'}`;
  }
  const v = stage.view;
  for (const b of $('views').querySelectorAll('[data-yaw]')) b.setAttribute('aria-pressed', !v.top && Math.abs(v.goalYaw - b.dataset.yaw) < 0.05);
  $('zoomBtn').setAttribute('aria-pressed', v.goalZoom > 0);
  text($('insetLabel'), v.top ? '앞에서 보기' : '위에서 보기');
}

// ── 기계 ─────────────────────────────────────────────
/** 느린 연결에서도 움직이는 것이 보이게 받은 용량을 같이 적는다. */
function fetching(what, bytes) { $('boot').hidden = false; text($('boot'), `${what} · ${(bytes / 1e6).toFixed(1)}MB`); }
/** 쓸 모델을 받는다. 읽지 못한 추가 몬스터는 이번 판에서 뺀다. 받는 동안 진행을 보인다. */
async function ready(list) {
  loading = true;
  try { for (const id of await loadDolls(list, { version, fresh: preview, progress: (n, all, bytes) => fetching(`인형 가져오는 중 ${n}/${all}`, bytes) })) { dropMonster(id); pictures.delete(id); } } finally { loading = false; $('boot').hidden = true; }
}
const firstMachine = (id = game.machine) => MACHINES.find((m) => m.id === id) ?? MACHINES[0];
let opening = 0;
async function openMachine(next) {
  const turn = ++opening;
  await ready(next.species.filter((k) => k.model));
  if (!next.species.length) throw new Error('이 기계에 넣을 몬스터 모델을 하나도 읽지 못했어요. 관리 화면에서 모델을 확인해 주세요.');
  loading = true;
  await Promise.all([stage.setBackdrop(next.look, preview), stage.loadCabinet(next, version, preview, (n) => { if (turn === opening) fetching('기계 가져오는 중', n); }), document.fonts.load('40px "Jua"', next.sign)]);
  if (turn !== opening) return; // 그사이 다른 기계를 골랐다
  const filled = new Sim(next, (Math.random() * 2 ** 31) | 0);
  await ready(filled.dolls.map((k) => k.species));
  if (turn !== opening) return filled.dispose();
  machine = next;
  sim?.dispose();
  sim = filled;
  stage.setMachine(next);
  Object.assign(stage.view, { goalZoom: 0, goalDip: 0 });
  if (still.matches) while (sim.state === 'filling') sim.step(); // 쏟아지는 움직임 생략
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
  $('cardNew').className = 'tag'; $('cardNew').style.setProperty('--c', fresh ? '#d93c22' : '#6b5478'); text($('cardNew'), fresh ? '새 친구!' : `${count}마리째`);
  $('cardElement').className = 'tag'; $('cardElement').style.setProperty('--c', species.ink); text($('cardElement'), species.element);
  text($('cardName'), species.name);
  $('cardStars').innerHTML = '★'.repeat(stars) + `<i>${'★'.repeat(3 - stars)}</i>`;
  $('cardStars').setAttribute('role', 'img'); $('cardStars').setAttribute('aria-label', `별 3개 중 ${stars}개`);
  text($('cardNote'), species.note);
  text($('cardGain'), `+${machine.points}점`);
  $('skip').hidden = true; $('card').hidden = false;
  $('live').textContent = `${species.name}, ${species.element} 속성${rare ? ', 드문 몬스터' : ''}. ${fresh ? '새 친구예요.' : `지금까지 ${count}마리.`} ${machine.points}점을 얻어 모두 ${from + machine.points}점.`;
  if (fresh) audio.play('newfriend', { gain: 0.8 });
  // 점수가 올라간다
  const steps = still.matches ? 1 : 10; let k = 0;
  const tick = () => { k++; text($('cardTotal'), Math.round(from + (machine.points * k) / steps).toLocaleString('ko-KR')); if (steps > 1) audio.play('point', { rate: 0.8 + k * 0.06, gain: 0.5 }); if (k >= steps) clearInterval(scoreTimer); };
  text($('cardTotal'), from.toLocaleString('ko-KR'));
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
  const model = (k) => dollModels.get(k.id)?.parts, rest = list.filter((k) => !pictures.has(k.id) || pictures.get(k.id).model !== model(k)); // 못 받았던 모델이 나중에 오면 다시 찍는다
  if (rest.length) stage.portraits(320, rest, (k) => { const c = document.createElement('canvas'); c.model = model(k); pictures.set(k.id, c); return c; });
}
const picture = (id, size) => { const c = document.createElement('canvas'); c.width = c.height = 320; c.getContext('2d').drawImage(pictures.get(id), 0, 0, 320, 320); if (size) c.style.width = `${size}px`; return c; };
const make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
async function openDex() {
  releaseInput();
  await ready(MONSTERS);
  shoot(MONSTERS);
  $('dexList').replaceChildren(...MONSTERS.map((k) => {
    const n = save.found[k.id], tags = [make('span', { className: 'tag', textContent: k.element, style: `--c:${k.ink}` })];
    if (isRare(k)) tags.push(' ', make('span', { className: 'tag rare', textContent: '드묾' }));
    const pic = picture(k.id); pic.setAttribute('aria-hidden', 'true');
    return make('li', { className: n ? '' : 'no' }, pic, make('b', { textContent: n ? k.name : '아직 못 만남' }), ...tags, make('p', { textContent: n ? `${k.note} (${n}마리)` : '' }));
  }));
  text($('dexSum'), `${MONSTERS.length}종 가운데 ${met()}종을 뽑았어요.`);
  openDialog($('dex'));
}
const POSTER = ['kkubeok', 'tteukkeum', 'kkongbeom']; // 기계마다 가격표에 붙는 인형
async function openMachines() {
  const several = MACHINES.filter((m) => m.species.length).length > 1; // 하나뿐이면 다른 버전 링크만 남는다
  $('priceList').hidden = !several; text($('machinesTitle'), several ? '어떤 기계에서 뽑을까요?' : '다른 인형으로 할까요?');
  const faces = MACHINES.map((m, i) => m.species.find((k) => k.id === POSTER[i]) ?? m.species[0]).filter(Boolean);
  await ready(faces);
  shoot(faces);
  $('priceList').replaceChildren(...MACHINES.filter((m) => m.species.length).map((m) => {
    const b = make('button', { type: 'button' }, make('span', { className: 'pic' }, picture((faces.find((k) => k.id === POSTER[MACHINES.indexOf(m)] && m.species.includes(k)) ?? m.species[0]).id, Math.max(40, Math.min(86, 62 * m.s)))),
      make('span', {}, make('strong', { textContent: m.name }), make('small', { textContent: `${m.count}마리가 들어 있어요` })), make('em', { textContent: `${m.points}점` }));
    b.setAttribute('aria-pressed', m === machine);
    b.addEventListener('click', () => { $('machines').close(); if (m !== machine) openMachine(m).catch(broken); });
    return b;
  }));
  openDialog($('machines'));
}
function openDialog(d) { releaseInput(); d.showModal(); }
for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click', () => b.closest('dialog').close());
$('help').addEventListener('close', () => { save.seenHelp = true; keep(); });
$('dexBtn').addEventListener('click', openDex);
$('helpBtn').addEventListener('click', () => openDialog($('help')));
$('machineBtn').addEventListener('click', () => { if (['ready', 'filling'].includes(sim.state)) openMachines(); else toast('이번 판이 끝나면 바꿀 수 있어요'); });

for (const [id, key, set] of [['musicBtn', 'music', audio.setMusic], ['sfxBtn', 'sfx', audio.setSfx]]) {
  set(save[key]);
  $(id).addEventListener('click', () => { save[key] = !save[key]; set(save[key]); keep(); refreshHud(); });
}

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
$('inset').addEventListener('click', swap);
for (const b of $('views').querySelectorAll('[data-yaw]')) b.addEventListener('click', () => { Object.assign(stage.view, { goalYaw: +b.dataset.yaw, goalPitch: 0.2, top: false }); refreshHud(); });
$('zoomBtn').addEventListener('click', () => { stage.view.goalZoom = stage.view.goalZoom > 0 ? 0 : 1; refreshHud(); });

const MOVE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, 1], KeyS: [0, -1] };
addEventListener('keydown', (e) => {
  if (!preview) audio.start();
  if (e.repeat && [' ', 'Enter'].includes(e.key)) return e.preventDefault(); // 누르고 있어도 한 번만
  if (e.ctrlKey || e.metaKey || e.altKey) return keys.clear(); // 맥은 ⌘을 누른 동안 다른 키의 keyup을 보내지 않아 눌린 채로 남는다
  if (document.querySelector('dialog[open]')) return;
  if (MOVE[e.code]) { e.preventDefault(); if (!e.repeat) keys.add(e.code); } // 창이 떠 있을 때부터 눌려 있던 키는 창을 닫아도 집게를 움직이지 않는다
  else if (e.code === 'Space' && !e.target.closest?.('button:not(#drop)')) { e.preventDefault(); $('drop').classList.add('down'); drop(); }
  else if (e.code === 'KeyC') swap();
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
      say(SAY[e.state]);
      if (e.state === 'close') audio.play('close');
      // 들고 와서 놓는 순간 인형 나오는 곳까지 내려다본다
      if (e.state === 'release') stage.view.goalDip = sim.held() && !still.matches ? 1 : 0;
      if (e.state === 'ready' && !queue.length) stage.view.goalDip = 0;
      break;
    case 'touch': audio.play('touch', { gain: 0.9 }); break;
    case 'bump': audio.play('bump', { gain: Math.min(1, e.power / 10) ** 1.4 * 0.8, rate: 1.5 - near * 0.6, limit: 4 }); break;
    case 'held': say('잡았다! 떨어지지 마라'); audio.play('held'); break;
    case 'slip': say('앗, 미끄러졌다'); audio.play('slip'); break;
    case 'win': audio.play('chute'); award(e.species); break;
    case 'result': if (!e.wins) toast(e.lifted ? '들었는데 놓쳤어요. 몸통 한가운데를 더 노려 봐요' : '빈손이에요. 빨간 동그라미를 인형 가운데에 맞춰 봐요'); break;
    case 'refill': toast('다 뽑았어요! 새 인형을 채울게요'); loadDolls(sim.dolls.map((k) => k.species), { version }).then(() => stage.clearDolls()); break; // 처음 나온 종은 모델이 오면 바꿔 그린다
  }
}

const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
let then = 0, sized = '';
function layout() {
  const key = `${innerWidth}x${innerHeight}`;
  if (key !== sized) { sized = key; stage.layout = null; }
  if (!stage.layout) {
    const frame = $('inset').getBoundingClientRect(), css = getComputedStyle($('inset')), side = parseFloat(css.borderLeftWidth), bottom = parseFloat(css.borderBottomWidth);
    stage.layout = { inset: { x: frame.x + side, y: frame.y + side, width: frame.width - side * 2, height: frame.height - side - bottom } };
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
  const { state, timeLeft, timing } = sim, sec = Math.ceil(timeLeft);
  text($('left'), `${sim.dolls.length}마리`);
  text($('time'), state === 'ready' ? sec : machine.turnSeconds);
  $('drop').style.setProperty('--left', state === 'ready' ? (timeLeft / machine.turnSeconds).toFixed(3) : 0);
  $('drop').setAttribute('aria-disabled', state !== 'ready');
  $('drop').classList.toggle('hurry', state === 'ready' && sec <= 5);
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
  $('boot').textContent = '미리보기 값을 기다리는 중';
  return new Promise((done) => {
    addEventListener('message', async ({ source, origin, data }) => {
      if (source !== parent || origin !== location.origin || data?.type !== 'monstercrane-preview') return;
      try {
        applyData(data, { version, preview: true });
        game = parseGame(data.game).value ?? game;
        if ($('result').open) { clearInterval(scoreTimer); reveal.close(); $('result').close(); }
        document.querySelectorAll('dialog[open]').forEach((d) => d.close());
        queue.length = 0; pictures.clear();
        await openMachine(firstMachine(data.machineId));
        done();
      } catch (e) { loading = false; console.warn(e); $('boot').hidden = false; $('boot').textContent = e.message; }
    });
    parent.postMessage({ type: 'monstercrane-ready' }, location.origin);
  });
}

// ── 시작 ─────────────────────────────────────────────
const broken = (e) => { console.warn(e); fail(/[가-힣]/.test(e.message) ? e.message : '필요한 파일을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.'); };
function fail(message) { $('boot').hidden = true; ui.hidden = true; $('fail').hidden = false; $('failText').textContent = message; }
$('retry').addEventListener('click', () => location.reload());
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fail('그래픽 연결이 끊겼어요. 다시 열면 점수와 도감은 그대로 있어요.'); });

try {
  const [{ Stage }, { Reveal }] = await Promise.all([import('./scene.js'), import('./reveal.js'), preview ? null : loadData({ version }), initPhysics(), document.fonts.load('40px "Jua"', '몬스터')]);
  try { stage = new Stage(canvas); } catch (e) { console.warn(e); throw new Error('이 브라우저에서 3D 화면(WebGL)을 쓸 수 없어요. 하드웨어 가속을 켜거나 다른 브라우저로 열어 주세요.'); }
  reveal = new Reveal(stage);
  $('otherVersion').href = `./?version=${version === 'blender' ? 'code' : 'blender'}`;
  text($('otherVersion'), version === 'blender' ? '처음 버전 인형으로 하기' : 'Blender로 만든 인형으로 하기');
  if (preview) await firstPreview();
  else await openMachine(firstMachine());
  ui.hidden = false;
  $('boot').hidden = true;
  stage.layout = null;
  if (!save.seenHelp) openDialog($('help'));
  requestAnimationFrame(tick);
} catch (e) {
  broken(e);
}

/** 점검용(test\/ 와 콘솔): 살아 있는 상태를 들여다본다. 게임 화면에서는 쓰지 않는다. */
export { sim, stage, reveal, award };
