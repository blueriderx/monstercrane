// 뽑기 성공 연출: 종이 뽑기 봉투가 흔들리다 열리고, 뽑은 인형의 실제 모델이 나온다.
import * as THREE from 'three';
import { isRare } from './data.js';
import { T } from './lang.js';
import { dropParts } from './models.js';
import { FUR_LAYER, aimSpot, paintDoll, plushMesh } from './plush.js';
import { FONT, disposeTree } from './scene.js';

/** 속성별 색(배경, 햇살, 입자)과 입자 모양. */
const ELEMENTS = {
  불: ['#f58a4b', '#ffb067', ['#ffe05a', '#ff5a2c', '#ffffff'], 'flame'],
  물: ['#4d9be8', '#7dbdf6', ['#d8f8ff', '#ffffff', '#1f5fc0'], 'drop'],
  풀: ['#79bf52', '#a3dc74', ['#2b7f42', '#e6f7a8', '#ffffff'], 'leaf'],
  전기: ['#f7c62d', '#ffe06a', ['#d63a7c', '#ffffff', '#2a2b60'], 'bolt'],
  얼음: ['#7fcfe6', '#b2eaf6', ['#ffffff', '#a68fe2', '#e9fbff'], 'flake'],
  바위: ['#c9a071', '#e2c196', ['#5f6778', '#b9674a', '#fff6e2'], 'stone'],
  바람: ['#5cc3e0', '#93e0ef', ['#ffffff', '#ff6a55', '#ffcf3f'], 'swirl'],
  소리: ['#38a899', '#6fcfbd', ['#ffc93d', '#fff4dc', '#e0503a'], 'note'],
  달: ['#6b6fd0', '#959af0', ['#ffd54a', '#ffffff', '#f27f9d'], 'moon'],
  별: ['#f58fb0', '#ffc0d2', ['#ffd54a', '#ffffff', '#7fd6f5'], 'star'],
};
const FOIL = ['#ff7f6b', '#ffcf3f', '#8edb8a', '#6fcbe8', '#f79ac0']; // 희귀: 무지개 은박 딱지

function shapeOf(kind) {
  const s = new THREE.Shape(), poly = (pts) => { pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath(); };
  const petal = (n, r0, r1) => poly(Array.from({ length: n * 2 }, (_, i) => { const a = (i / n) * Math.PI + Math.PI / 2, r = i % 2 ? r1 : r0; return [Math.cos(a) * r, Math.sin(a) * r]; }));
  ({
    flame: () => { s.moveTo(0, 1); s.bezierCurveTo(0.2, 0.4, 0.8, 0.2, 0.62, -0.4); s.bezierCurveTo(0.45, -1, -0.45, -1, -0.62, -0.4); s.bezierCurveTo(-0.7, 0, -0.35, 0.1, -0.3, 0.45); s.bezierCurveTo(-0.1, 0.4, -0.05, 0.7, 0, 1); },
    drop: () => { s.moveTo(0, 1); s.bezierCurveTo(0.15, 0.5, 0.65, 0.1, 0.65, -0.35); s.absarc(0, -0.35, 0.65, 0, Math.PI, true); s.bezierCurveTo(-0.65, 0.1, -0.15, 0.5, 0, 1); },
    leaf: () => { s.moveTo(0, 1); s.quadraticCurveTo(0.9, 0.1, 0, -1); s.quadraticCurveTo(-0.9, 0.1, 0, 1); },
    bolt: () => poly([[0.3, 1], [-0.6, -0.1], [-0.05, -0.1], [-0.3, -1], [0.6, 0.2], [0.05, 0.2]]),
    flake: () => petal(6, 1, 0.32),
    star: () => petal(5, 1, 0.45),
    stone: () => poly([[-0.8, -0.3], [-0.4, 0.6], [0.35, 0.7], [0.85, 0.1], [0.5, -0.6], [-0.4, -0.7]]),
    swirl: () => { s.moveTo(-1, -0.1); s.bezierCurveTo(-0.4, 0.7, 0.3, -0.5, 1, 0.2); s.lineTo(1, -0.1); s.bezierCurveTo(0.3, -0.8, -0.4, 0.4, -1, -0.4); s.closePath(); },
    note: () => { s.absellipse(-0.25, -0.6, 0.42, 0.32, 0, Math.PI * 2); s.moveTo(0.1, -0.6); s.lineTo(0.1, 0.9); s.quadraticCurveTo(0.7, 0.7, 0.7, 0.1); s.lineTo(0.5, 0.1); s.quadraticCurveTo(0.45, 0.4, 0.28, 0.45); s.lineTo(0.28, -0.6); },
    moon: () => { s.absarc(0, 0, 0.9, 0.9, Math.PI * 2 - 0.9, false); s.absarc(0.55, 0, 0.71, -1.65, 1.65, true); },
  })[kind]();
  return new THREE.ShapeGeometry(s, 8);
}

const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };
const spring = (v) => (v <= 0 ? 0 : 1 - Math.exp(-6 * v) * Math.cos(9 * v));

export class Reveal {
  constructor(stage) { this.stage = stage; }

  /** 연출을 준비한다. calm이면 흔들림·번쩍임 없이 바로 결과. onPhase('shake'|'open'|'show'|'result')
   *  near: 확대용 모델 약속. 기다리지 않고 기계용으로 시작해, 오면 바꿔 낀다. */
  open(species, calm, onPhase, near) {
    this.close();
    const rare = isRare(species), [back, ray, bits, kind] = ELEMENTS[species.element];
    Object.assign(this, { species, rare, calm, onPhase, t: 0, phase: '', times: calm ? { open: 0, show: 0, result: 0.05 } : rare ? { open: 2.1, show: 2.75, result: 4 } : { open: 1.05, show: 1.45, result: 2.4 } });
    const scene = (this.scene = new THREE.Scene());
    scene.environment = this.stage.scene.environment; scene.environmentIntensity = 0.6;
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
    const sun = new THREE.DirectionalLight('#fff3dc', 2.9); sun.position.set(-3, 5, 6); scene.add(sun);

    // 오린 종이 햇살
    scene.background = new THREE.Color(back);
    this.rays = new THREE.Group(); this.rays.position.z = -5; scene.add(this.rays);
    const n = rare ? 20 : 14;
    for (let i = 0; i < n; i++) {
      if (!rare && i % 2) continue;
      const a = (i / n) * Math.PI * 2, half = Math.PI / n, wedge = new THREE.Shape();
      wedge.moveTo(0, 0); wedge.lineTo(Math.cos(a - half) * 30, Math.sin(a - half) * 30); wedge.lineTo(Math.cos(a + half) * 30, Math.sin(a + half) * 30);
      this.rays.add(new THREE.Mesh(new THREE.ShapeGeometry(wedge), new THREE.MeshBasicMaterial({ color: rare ? FOIL[i % 5] : ray })));
    }
    // 인형 뒤의 딱지: 톱니 테두리 종이 원
    const badge = (r, teeth, depth, color, z) => {
      const s = new THREE.Shape(); for (let i = 0; i <= teeth * 14; i++) { const a = (i / (teeth * 14)) * Math.PI * 2, q = r + Math.abs(Math.cos((a * teeth) / 2)) * depth; i ? s.lineTo(Math.cos(a) * q, Math.sin(a) * q) : s.moveTo(q, 0); }
      const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color })); m.position.z = z; this.badge.add(m);
    };
    this.badge = new THREE.Group(); scene.add(this.badge);
    const pale = '#' + new THREE.Color(ray).lerp(new THREE.Color('#ffffff'), 0.45).getHexString(); // 어느 인형이든 도드라지게
    badge(1.58, 26, 0.1, '#ffffff', -1.6); badge(1.44, 26, 0.09, rare ? '#ffcf3f' : pale, -1.55); if (rare) badge(1.3, 16, 0, '#fff6d8', -1.5);

    // 뽑기 봉투
    this.bag = new THREE.Group(); scene.add(this.bag);
    const paper = new THREE.CanvasTexture(bagCanvas()); paper.colorSpace = THREE.SRGBColorSpace; paper.anisotropy = 8;
    const skin = new THREE.MeshStandardMaterial({ map: paper, roughness: 0.8, side: THREE.DoubleSide }), W = 1.7, H = 2.1;
    const pouch = (front) => { // 가운데가 부푼 종이 한 장
      const g = new THREE.PlaneGeometry(W, H, 24, 28), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i) / (W / 2), y = p.getY(i) / (H / 2); p.setZ(i, (front ? 1 : -1) * 0.34 * Math.max(0, (1 - x ** 4) * (1 - Math.max(0, y) ** 3) * (1 - Math.max(0, -y) ** 6)) + Math.sin(x * 9 + y * 5) * 0.012); }
      g.computeVertexNormals(); return new THREE.Mesh(g, skin);
    };
    this.bag.add(pouch(true), pouch(false));
    const strip = new THREE.Shape(), teeth = 14; strip.moveTo(-W / 2, 0); for (let i = 0; i <= teeth; i++) strip.lineTo(-W / 2 + (i / teeth) * W, 0.34 + (i % 2 ? 0.07 : 0)); strip.lineTo(W / 2, 0);
    this.strip = new THREE.Mesh(new THREE.ShapeGeometry(strip), new THREE.MeshStandardMaterial({ color: '#ffcf26', roughness: 0.7, side: THREE.DoubleSide })); this.strip.position.y = H / 2 - 0.03; this.bag.add(this.strip);
    // 틈새 빛: 색으로 등급을 귀띔한다
    const glow = document.createElement('canvas'); glow.width = glow.height = 128;
    const g2 = glow.getContext('2d'), rad = g2.createRadialGradient(64, 64, 4, 64, 64, 64); rad.addColorStop(0, 'rgba(255,255,255,1)'); rad.addColorStop(0.35, 'rgba(255,255,255,.5)'); rad.addColorStop(1, 'rgba(255,255,255,0)'); g2.fillStyle = rad; g2.fillRect(0, 0, 128, 128);
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(glow), color: rare ? '#ff5f9a' : '#fff3b8', transparent: true, depthWrite: false })); this.glow.position.set(0, H / 2, 0.25); this.bag.add(this.glow);

    // 인형: 종이처럼 까만 실루엣 → 실제 재질
    this.shadowMat = new THREE.MeshBasicMaterial({ color: '#3a1b4d' });
    this.doll = plushMesh(species, this.stage.skins, true); this.doll.visible = false; scene.add(this.doll);
    this.camera.layers.enable(FUR_LAYER);
    near?.then((parts) => {
      if (this.scene !== scene) return dropParts(parts); // 이미 닫았다
      if (!parts) return;
      scene.remove(this.doll);
      this.near = parts;
      this.doll = plushMesh(species, this.stage.skins, true, parts); scene.add(this.doll);
    });

    // 속성 입자와 종이 꽃가루
    const make = (geo, count, colors) => { const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), count); for (let i = 0; i < count; i++) m.setColorAt(i, new THREE.Color(colors[i % colors.length])); m.frustumCulled = false; scene.add(m); return m; };
    const seed = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5; return v - Math.floor(v); };
    this.bits = make(shapeOf(kind), rare ? 46 : 30, rare ? [...bits, ...FOIL] : bits);
    this.paper = calm ? null : make(new THREE.PlaneGeometry(0.1, 0.16), rare ? 130 : 70, FOIL);
    this.seeds = Array.from({ length: 130 }, (_, i) => Array.from({ length: 7 }, (_, k) => seed(i + 1, k + 1)));
    this.flash = document.getElementById('flash');
    this.#enter('shake');
  }

  #enter(phase) { if (this.phase !== phase) { this.phase = phase; this.onPhase(phase); } }

  /** 결과로 건너뛴다. */
  skip() { if (this.t < this.times.result) this.t = this.times.result; }
  get done() { return this.t >= this.times.result; }

  render(dt, rect) {
    this.t += dt;
    const { t, times, camera, calm, rare } = this, W = innerWidth, H = innerHeight;
    if (t >= times.result) this.#enter('result'); else if (t >= times.show) this.#enter('show'); else if (t >= times.open) this.#enter('open');

    // rect 안에 인형이 들어오게 카메라를 맞춘다
    const tan = Math.tan((camera.fov * Math.PI) / 360), need = 3.15, dist = Math.max((need * H) / rect.height, (need * H) / rect.width) / (2 * tan);
    camera.aspect = W / H; camera.position.set(0, 0, dist); camera.far = dist + 12;
    camera.setViewOffset(W, H, W / 2 - (rect.x + rect.width / 2), H / 2 - (rect.y + rect.height / 2), W, H);

    // 1. 봉투 흔들림: 점점 세게
    const build = clamp(t / times.open), opened = t - times.open;
    const beat = Math.sin(t * 17) * (0.5 + 0.5 * Math.sin(t * (rare ? 4.4 : 6)));
    this.bag.visible = !calm && opened < 0.9;
    this.bag.rotation.set(0, beat * 0.12, beat * (0.05 + 0.13 * build));
    this.bag.position.y = -0.15 + Math.abs(beat) * 0.1 * build - 7 * Math.max(0, opened) ** 2;
    this.bag.position.z = 1.4; // 인형은 봉투 뒤에서 솟는다
    this.bag.scale.setScalar(0.8 + 0.1 * smooth(t / 0.25) + 0.05 * build);
    this.glow.scale.set(1.2 + 1.6 * build, 0.3 + 1.5 * build * build, 1);
    this.glow.material.opacity = 0.25 + 0.75 * build;
    if (opened > 0) { this.strip.position.x = opened * 5; this.strip.position.y = 1.02 + opened * 3 - opened * opened * 3; this.strip.rotation.z = -opened * 7; this.glow.visible = false; }

    // 2. 실루엣이 솟고 3. 색이 돌아온다
    const born = t - times.open, shown = t - times.show, d = this.doll;
    d.visible = calm || born > 0;
    const lit = calm || shown > 0;
    paintDoll(d, lit ? null : this.shadowMat);
    d.position.y = calm ? 0 : -0.1 + (1 - spring(born * 1.4)) * -0.9 + Math.sin(t * 1.6) * 0.03 - 0.02;
    const pulse = shown > 0 && !calm ? 1 + 0.16 * Math.exp(-shown * 7) : 1;
    d.scale.setScalar((calm ? 1 : 0.35 + 0.65 * spring(born * 1.6)) * pulse * 1.12);
    d.rotation.set(0.06, calm ? -0.3 : -0.45 + (shown > 0 ? 0.45 * (1 - Math.cos(shown * 0.8)) : born * 2.2 - (times.show - times.open) * 2.2), 0);

    const grow = calm ? 1 : spring(born * 1.3);
    this.badge.scale.setScalar(Math.max(0.001, grow)); this.badge.rotation.z = calm ? 0 : t * 0.12;
    this.rays.rotation.z = calm ? 0 : t * (rare ? 0.16 : 0.08);
    // 번쩍임은 열릴 때 딱 한 번
    this.flash.style.opacity = !calm && shown > 0 && shown < 0.5 ? 0.85 * (1 - shown / 0.5) ** 2 : 0;

    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const spanX = (need * W) / Math.min(rect.width, rect.height) / 2, spanY = (need * H) / Math.min(rect.width, rect.height) / 2;
    for (let i = 0; i < this.bits.count; i++) { // 속성 입자: 천천히 떠오른다
      const [a, b, c, f, g] = this.seeds[i], y = calm ? b : (b + t * (0.05 + 0.06 * c)) % 1;
      p.set((a - 0.5) * 2.3 * spanX, (y - 0.5) * 2.4 * spanY, -1.9 - c * 1.4);
      const near = Math.hypot(p.x, p.y) < 1.7 ? 0.0001 : 1;
      e.set(0, calm ? 0 : Math.sin(t * 1.2 + f * 6) * 0.7, (f - 0.5) * 1.2 + (calm ? 0 : Math.sin(t + g * 6) * 0.3));
      s.setScalar((0.1 + 0.11 * g) * smooth(calm ? 1 : born * 2) * near + 0.0001);
      this.bits.setMatrixAt(i, m.compose(p, q.setFromEuler(e), s));
    }
    this.bits.instanceMatrix.needsUpdate = true;
    if (this.paper) {
      this.paper.visible = shown > 0 && shown < 4;
      for (let i = 0; i < this.paper.count; i++) { // 팡 터졌다가 나풀나풀
        const [a, b, c, f, g, h, k] = this.seeds[i], ang = a * Math.PI * 2, v = 2.2 + 3.4 * b, u = Math.max(0, shown), drag = (1 - Math.exp(-2.6 * u)) / 2.6;
        p.set(Math.cos(ang) * v * drag * 1.5 + Math.sin(u * 3 + f * 6) * 0.1, Math.sin(ang) * v * drag * 1.2 + 1.3 * drag - 0.42 * u * u * (0.5 + c * 0.5), -0.6 + g * 1.5);
        e.set(u * 5 * h + k * 6, u * 6 * k + h * 6, u * 3 * f);
        this.paper.setMatrixAt(i, m.compose(p, q.setFromEuler(e), s.setScalar(1)));
      }
      this.paper.instanceMatrix.needsUpdate = true;
    }
    aimSpot.uAimOn.value = 0; // 기계의 조준 고리가 이 인형에 비치지 않게
    const r = this.stage.renderer;
    r.setViewport(0, 0, W, H); r.clear(); r.render(this.scene, camera);
  }

  close() {
    if (!this.scene) return;
    this.scene.remove(this.doll); // 인형 geometry·재질은 계속 나눠 쓴다
    dropParts(this.near); this.near = null; // 확대용은 이 인형만 쓴다
    this.shadowMat.dispose(); this.flash.style.opacity = 0;
    disposeTree(this.scene);
    this.scene = null;
  }
}

function bagCanvas() {
  const c = document.createElement('canvas'); c.width = 680; c.height = 840;
  const g = c.getContext('2d'), W = c.width, H = c.height;
  g.fillStyle = '#fffaf0'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#58bdb0'; for (let i = 0; i < 7; i += 2) g.fillRect((i * W) / 7, 0, W / 7, H);
  g.fillStyle = '#ffcf26'; g.fillRect(0, 0, W, 70); g.fillRect(0, H - 60, W, 60);
  g.save(); g.translate(W / 2, 320); g.rotate(-0.07);
  g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(-245, -92, 490, 184, 26); g.fill();
  g.fillStyle = '#ea4a2f'; g.beginPath(); g.roundRect(-229, -76, 458, 152, 18); g.fill();
  g.fillStyle = '#fff3c4'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `400 84px ${FONT}`; g.fillText(T.title, 0, 8, 420); g.restore();
  g.fillStyle = '#3a1b4d'; g.textAlign = 'center'; g.font = `400 210px ${FONT}`; g.fillText('?', W / 2, 660);
  return c;
}
