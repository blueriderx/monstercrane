// 소리: 효과음(샘플+합성)과 직접 작곡한 배경음악. 첫 조작 뒤 start()를 불러야 소리가 난다.
const FILES = ['button', 'close', 'touch', 'bump', 'chute', 'held', 'slip', 'tick', 'shake', 'tear', 'win', 'rare', 'newfriend', 'point'];
const MUSIC_LEVEL = 0.2, SFX_LEVEL = 0.75;

let ctx, master, meter, musicBus, duckBus, sfxBus, motor, noise;
const buffers = {}, playing = {};
const on = { music: true, sfx: true };
export const calls = {}; // 이름별 재생 횟수(점검용)

export function start() {
  if (ctx) { if (ctx.state === 'suspended' && !document.hidden) ctx.resume(); return; }
  const Ctx = window.AudioContext ?? window.webkitAudioContext;
  if (!Ctx) return;
  ctx = new Ctx();
  const gain = (value, to) => { const g = ctx.createGain(); g.gain.value = value; g.connect(to); return g; };
  meter = ctx.createAnalyser(); meter.fftSize = 2048; meter.connect(ctx.destination);
  master = ctx.createDynamicsCompressor(); // 겹쳐도 깨지지 않게 눌러 준다
  master.threshold.value = -10; master.ratio.value = 12; master.attack.value = 0.003; master.release.value = 0.2;
  master.connect(gain(0.8, meter));
  musicBus = gain(on.music ? MUSIC_LEVEL : 0, master); duckBus = gain(1, musicBus);
  sfxBus = gain(on.sfx ? SFX_LEVEL : 0, master);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  loadAll();
  startMotor();
  nextTime = ctx.currentTime + 0.15;
  setInterval(schedule, 90);
  document.addEventListener('visibilitychange', () => (document.hidden ? ctx.suspend() : ctx.resume()));
}

async function loadAll() { // 하나씩: 작은 서버에 한꺼번에 몰리지 않게
  for (const name of FILES) {
    try { buffers[name] = await ctx.decodeAudioData(await (await fetch(new URL(`../assets/sfx/${name}.mp3`, import.meta.url))).arrayBuffer()); } catch { /* 소리 하나가 빠져도 게임은 계속된다 */ }
  }
}

const fade = (param, value, t = 0.08) => { param.cancelScheduledValues(ctx.currentTime); param.setTargetAtTime(value, ctx.currentTime, t); };
export function setMusic(v) { on.music = v; if (ctx) fade(musicBus.gain, v ? MUSIC_LEVEL : 0, 0.05); }
export function setSfx(v) { on.sfx = v; if (ctx) fade(sfxBus.gain, v ? SFX_LEVEL : 0, 0.02); }
/** 팡파르 동안 배경음악을 낮춘다. */
export function duck(v) { if (ctx) fade(duckBus.gain, v ? 0.3 : 1, v ? 0.12 : 0.6); }

export function play(name, { gain = 1, rate = 1, limit = 3 } = {}) {
  calls[name] = (calls[name] ?? 0) + 1;
  if (!ctx || !on.sfx || !buffers[name] || (playing[name] ?? 0) >= limit) return;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buffers[name]; src.playbackRate.value = rate; g.gain.value = gain;
  src.connect(g).connect(sfxBus);
  playing[name] = (playing[name] ?? 0) + 1;
  src.onended = () => { playing[name]--; };
  src.start();
}

/** 집게 모터: 톱니파 둘과 바람 소리를 늘 돌려 두고 크기와 높이만 바꾼다. */
function startMotor() {
  const g = ctx.createGain(), f = ctx.createBiquadFilter(), a = ctx.createOscillator(), b = ctx.createOscillator(), n = ctx.createBufferSource(), ng = ctx.createGain();
  g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 620; a.type = 'sawtooth'; b.type = 'square'; a.frequency.value = 70; b.frequency.value = 141; ng.gain.value = 0.25;
  n.buffer = noise; n.loop = true;
  a.connect(f); b.connect(f); n.connect(ng).connect(f); f.connect(g).connect(sfxBus);
  a.start(); b.start(); n.start();
  motor = { g, a, b, f };
}
/** level 0~1: 이동 빠르기. pitch: 1 이동, 1보다 크면 감아올림, 작으면 풀어 내림. */
export function motorSpeed(level, pitch = 1) {
  if (!ctx) return;
  if (level > 0.05 && !(motor.level > 0.05)) calls.motor = (calls.motor ?? 0) + 1;
  motor.level = level;
  const t = ctx.currentTime;
  motor.g.gain.setTargetAtTime(level * 0.1, t, 0.03);
  motor.a.frequency.setTargetAtTime((58 + 34 * level) * pitch, t, 0.05);
  motor.b.frequency.setTargetAtTime((117 + 68 * level) * pitch, t, 0.05);
}

/** 봉투가 열리는 순간: 짧은 바람 소리와 올라가는 음. */
export function pop(rare) {
  calls.pop = (calls.pop ?? 0) + 1;
  if (!ctx) return;
  const t = ctx.currentTime, n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  n.buffer = noise; f.type = 'bandpass'; f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(5200, t + 0.25);
  g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
  n.connect(f).connect(g).connect(sfxBus); n.start(t); n.stop(t + 0.42);
  (rare ? [72, 76, 79, 83, 86, 88, 91, 95] : [72, 76, 79, 84]).forEach((m, i) => voice(sfxBus, 'triangle', m, t + 0.03 + i * 0.07, 0.5, 0.2));
}

function voice(bus, type, midi, t, len, vol, cut) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = 440 * 2 ** ((midi - 69) / 12);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  if (cut) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; o.connect(f).connect(g); } else o.connect(g);
  g.connect(bus); o.start(t); o.stop(t + len + 0.02);
}
function hit(t, freq, len, vol) {
  const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  n.buffer = noise; f.type = 'highpass'; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
  n.connect(f).connect(g).connect(duckBus); n.start(t, Math.random() * 0.5); n.stop(t + len);
}

// ── 배경음악: 자작곡, C장조 112bpm, A A' B A'' 32마디 ─────────────────
// 가락은 마디마다 '음:박' 나열(r = 쉼), 화음은 마디마다 하나.
const A = ['G4:.5 C5:.5 E5:1 D5:.5 C5:.5 A4:1', 'C5:1.5 A4:.5 E4:1 r:1', 'F4:.5 A4:.5 C5:1 D5:.5 C5:.5 A4:1', 'B4:1.5 D5:.5 G4:1 r:1', 'G4:.5 C5:.5 E5:1 G5:.5 E5:.5 D5:1', 'E5:.5 D5:.5 B4:1 G#4:1 B4:1', 'A4:.5 C5:.5 F5:1 E5:.5 D5:.5 B4:1', 'C5:2 r:.5 G4:.5 A4:.5 B4:.5'];
const B = ['C5:1 A4:.5 C5:.5 F5:1.5 E5:.5', 'D5:1 B4:.5 D5:.5 G5:2', 'E5:.5 G5:.5 E5:.5 B4:.5 D5:2', 'C5:.5 E5:.5 C5:.5 A4:.5 r:2', 'D5:1 F5:.5 D5:.5 A4:1.5 C5:.5', 'B4:1 D5:.5 B4:.5 G4:2', 'E5:.5 r:.5 E5:.5 D5:.5 C5:1 G4:1', 'A4:.5 B4:.5 D5:1 F5:1 D5:1'];
const CA = ['C', 'Am', 'F', 'G', 'C', 'E', 'F', 'C'], CB = ['F', 'G', 'Em', 'Am', 'Dm', 'G', 'C', 'G'];
const SONG = [[A, CA, 'pluck'], [A, CA, 'bell'], [B, CB, 'reed'], [A, CA, 'both']].flatMap(([tune, chords, tone]) => tune.map((bar, i) => ({ bar, chord: chords[i], tone })));
const CHORDS = { C: [48, 64, 67, 72], Am: [45, 64, 69, 72], F: [41, 65, 69, 72], G: [43, 62, 67, 71], E: [40, 64, 68, 71], Em: [40, 64, 67, 71], Dm: [38, 62, 65, 69] };
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, BEAT = 60 / 112;
const midi = (n) => STEP[n[0]] + (n[1] === '#' ? 1 : 0) + 12 * (Number(n.at(-1)) + 1);
let nextTime = 0, bar = 0;

function schedule() {
  if (ctx.state !== 'running') return; // 멈춘 동안은 시계도 멈춰 있어 그대로 이어진다
  if (nextTime < ctx.currentTime) nextTime = ctx.currentTime + 0.05; // 화면이 오래 멎었으면 지난 마디를 몰아 치지 않는다
  while (nextTime < ctx.currentTime + 0.5) { if (on.music) playBar(SONG[bar % SONG.length], nextTime, bar % 8 === 7); nextTime += BEAT * 4; bar++; }
}
function playBar({ bar: tune, chord, tone }, t0, last) {
  const [root, ...tones] = CHORDS[chord], swing = (b) => t0 + (b + (b % 1 === 0.5 ? 0.06 : 0)) * BEAT;
  let at = 0;
  for (const item of tune.split(' ')) {
    const [n, l] = item.split(':'), len = Number(l);
    if (n !== 'r') {
      const m = midi(n), t = swing(at), hold = len * BEAT;
      if (tone === 'pluck' || tone === 'both') voice(duckBus, 'triangle', m, t, Math.min(0.7, hold + 0.25), 0.42);
      if (tone === 'bell' || tone === 'both') { voice(duckBus, 'sine', m + 12, t, 0.75, 0.2); voice(duckBus, 'sine', m + 24, t, 0.25, 0.07); }
      if (tone === 'reed') voice(duckBus, 'sawtooth', m, t, hold + 0.12, 0.22, 1500);
    }
    at += len;
  }
  for (const [b, m] of [[0, root], [2, root + 7], [3.5, root + 12]]) voice(duckBus, 'triangle', m, swing(b), 0.42, 0.5, 700);
  for (const b of [0.5, 1.5, 2.5, 3.5]) tones.forEach((m, i) => voice(duckBus, 'triangle', m, swing(b) + i * 0.012, 0.2, 0.13)); // 뒷박 우쿨렐레
  for (let b = 0; b < 4; b += 0.5) hit(swing(b), 7000, 0.05, b % 1 ? 0.13 : 0.06);
  for (const b of last ? [1, 3, 3.5] : [1, 3]) hit(swing(b), 2200, 0.09, 0.2);
}

/** 점검용: 지금 나가는 소리의 최대·실효 크기. */
export function level() {
  if (!ctx) return null;
  const d = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(d);
  return { state: ctx.state, peak: d.reduce((m, v) => Math.max(m, Math.abs(v)), 0), rms: Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length), loaded: Object.keys(buffers).length, bar };
}
