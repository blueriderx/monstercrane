// 문방구 앞 뽑기 기계 장면. 시뮬레이션 상태를 읽어 그리기만 한다.
import * as THREE from 'three';
import { RoomEnvironment } from '../lib/three/RoomEnvironment.js';
import { RoundedBoxGeometry } from '../lib/three/RoundedBoxGeometry.js';
import { T, lang } from './lang.js';
import { loadGlb } from './models.js';
import { FUR_LAYER, aimSpot, dropShape, hasShape, plushMesh, plushSkins, withAim } from './plush.js';
import { CLAW_SHAPE, SHAKE, chuteOf } from './sim.js';

export const FONT = '"Jua"';
const LEMON = '#ffcf26', TOMATO = '#ea4a2f', GRAPE = '#3a1b4d', PAPER = '#fffaf0';
const unitOf = (m) => m.w / 8.3; // 기둥·간판·조작대 같은 부속의 배율(보통 기계가 1)
const ROOF = 1; // 위에서 볼 때 숨기는 레이어

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const seeded = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function tileTexture(color) {
  const rand = seeded(11), { h, s: sat, l } = new THREE.Color(color).getHSL({}, THREE.SRGBColorSpace);
  const t = canvasTexture(1024, 1024, (g, W) => {
    g.fillStyle = '#d9ebe4'; g.fillRect(0, 0, W, W);
    const n = 8, s = W / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      g.fillStyle = `hsl(${h * 360 - 3.5 + rand() * 7} ${sat * 100 - 4.5 + rand() * 9}% ${l * 100 - 4 + rand() * 8}%)`;
      g.beginPath(); g.roundRect(x * s + 4, y * s + 4, s - 8, s - 8, 9); g.fill();
      g.fillStyle = 'rgba(255,255,255,.13)';
      g.beginPath(); g.roundRect(x * s + 11, y * s + 10, s - 22, 9, 5); g.fill();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** 안쪽 뒷판: 오린 종이 햇살과 문방구 물건들. */
function backTexture(ratio) {
  return canvasTexture(Math.round(1216 * ratio), 1216, (g, W, H) => {
    g.fillStyle = '#bfe8de'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#d3f1e8';
    for (let i = 0; i < 16; i += 2) { const a = Math.PI + (i / 16) * Math.PI, b = a + Math.PI / 16; g.beginPath(); g.moveTo(W / 2, H * 0.78); g.lineTo(W / 2 + Math.cos(a) * 2000, H * 0.78 + Math.sin(a) * 2000); g.lineTo(W / 2 + Math.cos(b) * 2000, H * 0.78 + Math.sin(b) * 2000); g.fill(); }
    const put = (x, y, r, draw) => { g.save(); g.translate(x * W, y * H); g.rotate(r); g.shadowColor = 'rgba(40,80,80,.28)'; g.shadowOffsetY = 7; g.shadowBlur = 5; draw(); g.restore(); };
    const rect = (c, x, y, w, h, r = 0) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
    put(0.2, 0.17, -0.5, () => { rect('#ffcf26', -34, -120, 68, 200); g.shadowColor = 'transparent'; rect('#f4a79a', -34, -156, 68, 40, 12); g.fillStyle = '#f6dcb2'; g.beginPath(); g.moveTo(-34, 80); g.lineTo(34, 80); g.lineTo(0, 150); g.fill(); g.fillStyle = GRAPE; g.beginPath(); g.moveTo(-12, 125); g.lineTo(12, 125); g.lineTo(0, 150); g.fill(); });
    put(0.78, 0.2, 0.32, () => { g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(-130, 100); g.lineTo(130, 100); g.lineTo(-130, -140); g.closePath(); g.moveTo(-88, 58); g.lineTo(-88, -44); g.lineTo(22, 58); g.closePath(); g.fill('evenodd'); });
    put(0.5, 0.11, 0.08, () => { rect(TOMATO, -80, -42, 160, 84, 14); g.shadowColor = 'transparent'; rect('#ffffff', -30, -42, 110, 84, 12); });
    put(0.86, 0.47, -0.2, () => { g.strokeStyle = '#4f7fd1'; g.lineWidth = 15; g.beginPath(); g.arc(0, -44, 34, Math.PI, 0); g.lineTo(34, 60); g.arc(8, 60, 26, 0, Math.PI); g.lineTo(-18, -18); g.stroke(); });
    put(0.12, 0.45, 0.25, () => { rect('#f58aa6', -58, -72, 116, 144, 10); g.shadowColor = 'transparent'; rect('#ffffff', -34, -44, 68, 40, 6); });
  });
}

const gridTexture = () => {
  const t = canvasTexture(256, 256, (g, W) => { // 모눈종이
    g.fillStyle = '#fffdf6'; g.fillRect(0, 0, W, W);
    for (let i = 0; i < 4; i++) { g.fillStyle = i ? '#cfe9e2' : '#8fd0c3'; g.fillRect(i * 64, 0, i ? 2 : 4, W); g.fillRect(0, i * 64, W, i ? 2 : 4); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

function textPlane(text, height, { color = GRAPE, back, wide = 0, weight = `400 100px ${FONT}` } = {}) { // back: 글자 뒤 바탕색, wide: 바탕의 최소 폭
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = weight;
  const W = Math.ceil(Math.max(probe.measureText(text).width + 60, (wide * 150) / height));
  const map = canvasTexture(W, 150, (g) => {
    if (back) { g.fillStyle = back; g.beginPath(); g.roundRect(0, 0, W, 150, 26); g.fill(); }
    g.font = weight; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, 80);
    if (back) { g.strokeStyle = color; g.lineWidth = 6; g.lineJoin = 'round'; g.strokeText(text, W / 2, 80); } // 밝은 바탕에 섞여 가늘어 보이지 않게
  });
  return new THREE.Mesh(new THREE.PlaneGeometry((height * W) / 150, height), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.7 }));
}

/** 글자 메시를 숨기고 그 자리에 다른 글자를 단다. 한 메시에 글자가 여럿이라 점마다 가장 가까운 x의 글자로 나눈다. */
function relabel(mesh, list) {
  const { position, normal } = mesh.geometry.attributes, v = new THREE.Vector3(), out = new THREE.Vector3().fromBufferAttribute(normal, 0), side = new THREE.Vector3(1, 0, 0), up = out.clone().cross(side);
  const turn = new THREE.Matrix4().makeBasis(side, up, out), flat = turn.clone().invert(), boxes = list.map(() => new THREE.Box3());
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    const near = list.reduce((a, [, x], k) => (Math.abs(x - v.x) < Math.abs(list[a][1] - v.x) ? k : a), 0);
    boxes[near].expandByPoint(v.applyMatrix4(flat));
  }
  list.forEach(([text, , back], k) => {
    if (boxes[k].isEmpty()) return; // 왕 기계에는 나오는 곳 글자가 없다
    const old = boxes[k].getSize(new THREE.Vector3()), p = textPlane(text, old.y * 1.7, { back, wide: old.x + old.y }); // 글자판 높이는 글자 크기의 1.5배. 바탕은 구운 그림에 남은 옛 글자 그늘을 덮는다
    p.quaternion.setFromRotationMatrix(turn); boxes[k].getCenter(p.position); p.position.z += 0.004; p.position.applyMatrix4(turn);
    mesh.parent.add(p);
  });
  mesh.visible = false;
}

const FOV = 27, TOP_FOV = 9; // 위에서 볼 때는 망원으로 당겨 집게와 조준 자리가 어긋나 보이지 않게

export class Stage {
  constructor(canvas) {
    this.mobile = matchMedia('(pointer: coarse)').matches;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }));
    r.toneMapping = THREE.NeutralToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.autoClear = false;
    this.maxRatio = Math.min(devicePixelRatio, this.mobile ? 1.5 : 2);
    this.ratio = this.maxRatio;

    const scene = (this.scene = new THREE.Scene());
    const pmrem = new THREE.PMREMGenerator(r), room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose(); pmrem.dispose();
    scene.environmentIntensity = 0.5;
    scene.add(new THREE.HemisphereLight('#eaf6ff', '#e8c79a', 0.75));
    const sun = (this.sun = new THREE.DirectionalLight('#fff0cf', 3));
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(this.mobile ? 1024 : 2048);
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);

    this.camera = new THREE.PerspectiveCamera(27, 1, 0.5, 120);
    this.insetCamera = new THREE.PerspectiveCamera(27, 1, 0.5, 120);
    this.view = { yaw: 0, pitch: 0.2, goalYaw: 0, goalPitch: 0.2, zoom: 0, goalZoom: 0, dip: 0, goalDip: 0, top: false }; // zoom: -1 멀리, 0 기본, 1 크게
    this.rect = { x: 0, y: 0, width: 1, height: 1 };

    this.skins = plushSkins();
    this.skins.layers = this.mobile ? 0 : 8;
    this.dollMeshes = new Map();
    this.lever = { x: 0, z: 0 };
    this.press = 0;
    // 작은 창: 따로 그려 두었다가 매 프레임 붙인다(모바일은 드물게 갱신)
    // 화면에 바로 그릴 때와 같은 색(톤 매핑한 sRGB)으로 담는다. 다르게 담으면 three가 재질마다 셰이더를 두 벌 컴파일해 시작이 두 배로 늦다
    this.insetTarget = Object.assign(new THREE.WebGLRenderTarget(4, 4, { colorSpace: THREE.SRGBColorSpace, internalFormat: 'RGBA8', samples: 2 }), { isXRRenderTarget: true });
    this.blit = { scene: new THREE.Scene(), camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
    this.blit.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, uniforms: { map: { value: this.insetTarget.texture } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main() { gl_FragColor = texture2D(map, vUv); }' })));
    this.frame = 0;
  }

  /** 배경을 바꾼다. 그림이나 모델을 못 읽으면 기본 배경으로 대신한다. */
  async setBackdrop(look, fresh) {
    const key = JSON.stringify(look);
    if (key === this.look) return;
    let group, picture = null;
    try {
      if (look.type === 'image') { picture = await new THREE.TextureLoader().loadAsync(look.file.startsWith('blob:') ? look.file : new URL(`../${look.file}${fresh ? `?${Date.now()}` : ''}`, import.meta.url).href); picture.colorSpace = THREE.SRGBColorSpace; picture.matrixAutoUpdate = false; group = this.#groundShade(); }
      if (look.type === 'glb') { group = await loadGlb(look.file, fresh); group.traverse((o) => { if (o.isMesh) o.receiveShadow = true; }); }
    } catch (e) { console.warn(`배경 ${look.id}을(를) 읽지 못해 기본 배경으로 대신했어요: ${e.message}`); }
    const { scene, sun } = this;
    if (this.backdrop) { scene.remove(this.backdrop); disposeTree(this.backdrop); this.picture?.dispose(); }
    this.backdrop = group ?? this.#buildStreet(look.colors ?? { wall: '#31a5a0', floor: '#cbbfae', awning: TOMATO });
    this.picture = picture;
    scene.background = picture ?? new THREE.Color('#a9d8d0');
    scene.add(this.backdrop);
    sun.color.set(look.light?.color ?? '#fff0cf'); sun.intensity = 3 * (look.light?.strength ?? 1);
    scene.environmentIntensity = 0.5 * (look.light?.strength ?? 1);
    this.look = key;
  }

  /** 그림 배경에서 기계가 떠 보이지 않게 바닥 그림자만 받는 판. */
  #groundShade() {
    const g = new THREE.Group(), m = new THREE.Mesh(new THREE.PlaneGeometry(56, 40), new THREE.ShadowMaterial({ opacity: 0.32 }));
    m.rotation.x = -Math.PI / 2; m.position.y = -5.6; m.receiveShadow = true; g.add(m);
    return g;
  }

  /** 배경 그림이 어떤 화면 비율에서도 비거나 늘어나지 않게 가운데를 잘라 채운다. */
  #coverPicture(W, H) {
    if (!this.picture) return;
    const { width, height } = this.picture.image, k = (W / H) / (width / height), sx = Math.min(1, k), sy = Math.min(1, 1 / k);
    const drift = (1 - sx) / 2 + Math.max(-1, Math.min(1, this.view.yaw / 1.25)) * Math.min(0.06, (1 - sx) / 2); // 기계를 돌리면 조금 따라 움직인다
    this.picture.matrix.setUvTransform(drift, (1 - sy) / 2, sx, sy, 0, 0, 0);
  }

  #buildStreet({ wall: wallColor, floor, awning: stripe }) {
    const street = new THREE.Group();
    const wallMap = tileTexture(wallColor); wallMap.repeat.set(8, 4);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(56, 28), new THREE.MeshStandardMaterial({ map: wallMap, roughness: 0.28, envMapIntensity: 0.9 }));
    wall.position.set(0, 8.3, -5.6); wall.receiveShadow = true;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(56, 30), new THREE.MeshStandardMaterial({
      roughness: 0.95,
      map: canvasTexture(1024, 512, (g, W, H) => {
        g.fillStyle = floor; g.fillRect(0, 0, W, H);
        const rand = seeded(5);
        for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${rand() > 0.5 ? '255,250,240' : '90,70,70'},${rand() * 0.14})`; g.fillRect(rand() * W, rand() * H, 2 + rand() * 3, 2 + rand() * 3); }
        g.strokeStyle = '#a3978a'; g.lineWidth = 3; for (let i = 0; i < 10; i++) { g.strokeRect(i * 128 - 64, 0, 128, 170); g.strokeRect(i * 128, 170, 128, 170); g.strokeRect(i * 128 - 64, 340, 128, 172); }
      }),
    }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(0, -5.6, 9.4); ground.receiveShadow = true;
    // 걸레받이와 차양
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(56, 0.9, 0.3), new THREE.MeshStandardMaterial({ color: '#efe6d2', roughness: 0.8 }));
    skirt.position.set(0, -5.15, -5.45); skirt.receiveShadow = true;
    const stripes = canvasTexture(256, 64, (g, W, H) => { g.fillStyle = '#fff8ea'; g.fillRect(0, 0, W, H); g.fillStyle = stripe; g.fillRect(0, 0, W / 2, H); });
    stripes.wrapS = THREE.RepeatWrapping; stripes.repeat.x = 12;
    const cloth = new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.9, side: THREE.DoubleSide });
    const awning = new THREE.Mesh(new THREE.PlaneGeometry(40, 3.6), cloth);
    awning.position.set(0, 12.6, -4.1); awning.rotation.x = -0.95; awning.castShadow = true;
    const scallop = new THREE.Shape(); scallop.moveTo(0, 0); scallop.lineTo(0, -0.5); scallop.absarc(0.83, -0.5, 0.83, Math.PI, 0, false); scallop.lineTo(1.66, 0);
    const hem = new THREE.InstancedMesh(new THREE.ShapeGeometry(scallop, 10), new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), 24);
    for (let i = 0; i < 24; i++) { hem.setMatrixAt(i, new THREE.Matrix4().makeTranslation(-20 + i * 1.667, 11.56, -2.62)); hem.setColorAt(i, new THREE.Color(i % 2 ? '#fff8ea' : stripe)); }
    hem.castShadow = true;
    street.add(wall, ground, skirt, awning, hem, this.#gachaBox('#f26a8d', -9.6), this.#gachaBox('#3f7fd6', -7.1), ...this.#stool(8.3), this.#poster(8.6));
    street.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
    return street;
  }

  /** 벽 앞 동전 뽑기 통. */
  #gachaBox(color, x) {
    const g = new THREE.Group(), paint = new THREE.MeshStandardMaterial({ color, roughness: 0.4 }), white = new THREE.MeshStandardMaterial({ color: PAPER, roughness: 0.5 });
    const add = (geo, mat, px, py, pz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
    add(new RoundedBoxGeometry(2, 2.4, 1.8, 3, 0.14), paint, 0, -4.4, 0);
    add(new RoundedBoxGeometry(2, 0.3, 1.8, 3, 0.1), paint, 0, -1.3, 0);
    add(new RoundedBoxGeometry(1.2, 1.2, 0.12, 2, 0.05), white, 0, -4.1, 0.92);
    add(new THREE.CylinderGeometry(0.34, 0.34, 0.2, 20), new THREE.MeshStandardMaterial({ color: '#c9ced6', roughness: 0.3, metalness: 0.9 }), 0, -4.0, 1.02).rotation.x = Math.PI / 2;
    const glass = add(new RoundedBoxGeometry(1.86, 1.7, 1.66, 3, 0.1), new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: 0.16, roughness: 0.05, depthWrite: false }), 0, -2.3, 0);
    glass.castShadow = false;
    const pills = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.17, 0.12, 4, 10), new THREE.MeshStandardMaterial({ roughness: 0.35 }), 34), rand = seeded(17 + Math.round(x)), m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < 34; i++) {
      m.compose(new THREE.Vector3((rand() - 0.5) * 1.4, -2.92 + Math.floor(i / 12) * 0.36 + rand() * 0.1, (rand() - 0.5) * 1.2), q.setFromEuler(new THREE.Euler(rand() * 6, rand() * 6, 0)), one);
      pills.setMatrixAt(i, m); pills.setColorAt(i, new THREE.Color([LEMON, '#7fd0c4', '#f58aa6', '#8ab4f0', '#ffffff'][i % 5]));
    }
    g.add(pills);
    g.position.set(x, 0, -3.9);
    return g;
  }

  #stool(x) {
    const red = new THREE.MeshStandardMaterial({ color: '#2f6fcf', roughness: 0.45 }), out = [];
    const add = (geo, px, py, pz, rz = 0, rx = 0) => { const m = new THREE.Mesh(geo, red); m.position.set(x + px, py, -2.6 + pz); m.rotation.set(rx, 0, rz); m.castShadow = m.receiveShadow = true; out.push(m); };
    add(new RoundedBoxGeometry(1.9, 0.26, 1.9, 3, 0.12), 0, -3.4, 0);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(new RoundedBoxGeometry(0.3, 2.2, 0.3, 2, 0.08), a * 0.78, -4.5, b * 0.78, a * 0.06, -b * 0.06);
    return out;
  }

  #poster(x) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 4.4), new THREE.MeshStandardMaterial({
      roughness: 0.9,
      map: canvasTexture(512, 660, (g, W, H) => {
        g.fillStyle = '#fffdf6'; g.fillRect(0, 0, W, H);
        g.fillStyle = '#7fd0c4'; g.fillRect(24, 24, W - 48, 210);
        g.fillStyle = GRAPE; g.textAlign = 'center'; g.font = `400 92px ${FONT}`; g.fillText(T.signs.list, W / 2, 165);
        g.textAlign = 'left'; g.font = `400 50px ${FONT}`;
        T.signs.items.forEach((s, i) => { g.strokeStyle = TOMATO; g.lineWidth = 7; g.strokeRect(50, 300 + i * 108, 44, 44); if (i < 2) { g.beginPath(); g.moveTo(56, 318 + i * 108); g.lineTo(72, 336 + i * 108); g.lineTo(104, 290 + i * 108); g.stroke(); } g.fillText(s, 128, 341 + i * 108); });
      }),
    }));
    p.position.set(x, 3.2, -5.56); p.rotation.z = -0.035; p.receiveShadow = true;
    return p;
  }

  /** 기계 모델(GLB)이 있으면 받아 둔다. 다음 setMachine이 입힌다. 없거나 실패하거나 model이 'code'면 코드로 지은 기계 그대로다. */
  async loadCabinet(m, version, fresh) {
    this.shell = null;
    const file = (this.shellFile = m.model === 'code' ? null : m.model ?? (version === 'blender' ? `models/machine/${m.id}.glb` : null));
    if (file) try { const shell = await this.compile(await loadGlb(file, fresh)); if (this.shellFile === file) this.shell = shell; /* 늦게 온 다른 기계 것은 버린다 */ } catch { console.info(`기계 모델 ${file}을 읽지 못해 코드로 지은 기계를 썼어요`); }
  }

  /** 기계를 새로 짓는다. 이전 기계와 인형은 해제한다. */
  setMachine(m) {
    this.clearDolls();
    if (this.cabinet) { this.scene.remove(this.cabinet); disposeTree(this.cabinet); }
    this.m = m;
    const { w, d, h, s } = m, u = unitOf(m), c = (this.chute = chuteOf(m)), G = (this.cabinet = new THREE.Group());
    const mat = (color, roughness = 0.42, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const { body, roof, panel: deckColor } = m.colors, lemon = mat(body, 0.36), tomato = mat(roof, 0.36), paper = mat(deckColor, 0.5), steel = mat('#d5dae2', 0.24, 1), dark = mat('#4b3350', 0.8);
    const add = (geo, material, x, y, z, o = {}) => {
      const mesh = new THREE.Mesh(geo, material); mesh.position.set(x, y, z); mesh.castShadow = o.cast !== false; mesh.receiveShadow = true;
      if (o.roof) mesh.layers.set(ROOF);
      (o.to ?? G).add(mesh); return mesh;
    };
    const slab = (sx, sy, sz, r = 0.09) => new RoundedBoxGeometry(sx, sy, sz, 3, Math.min(r * u, sx / 2.01, sy / 2.01, sz / 2.01));
    const post = 0.34 * u, bottom = -5.6, W = w + post * 2, D = d + post * 2;

    // 유리 상자 기둥과 테
    for (const x of [-1, 1]) for (const z of [-1, 1]) add(slab(post, h + 0.4 * u, post), lemon, x * (w / 2 + post / 2), h / 2, z * (d / 2 + post / 2));
    for (const z of [-1, 1]) add(slab(W, 0.24 * u, post), lemon, 0, -0.12 * u, z * (d / 2 + post / 2));
    for (const x of [-1, 1]) add(slab(post, 0.24 * u, D), lemon, x * (w / 2 + post / 2), -0.12 * u, 0);
    // 바닥 두 판(구멍 자리만 빈다)
    const paperMat = () => { const f = new THREE.MeshStandardMaterial({ map: gridTexture(), roughness: 0.85 }); f.onBeforeCompile = withAim; return f; };
    const floor = (fw, fd, x, z) => { const f = new THREE.Mesh(new THREE.PlaneGeometry(fw, fd), paperMat()); f.material.map.repeat.set(fw / (1.6 * u), fd / (1.6 * u)); f.rotation.x = -Math.PI / 2; f.position.set(x, 0, z); f.receiveShadow = true; G.add(f); };
    floor(w - c.size, d, c.size / 2, 0);
    floor(c.size, d - c.size, c.x, -c.size / 2);
    // 구멍 벽과 인형 나오는 곳
    const well = mat('#5a3d60', 0.85);
    add(new THREE.BoxGeometry(0.06, c.deep, c.size), well, c.x + c.size / 2, -c.deep / 2 - 0.02, c.z);
    add(new THREE.BoxGeometry(c.size, c.deep, 0.06), well, c.x, -c.deep / 2 - 0.02, c.z - c.size / 2);
    add(new THREE.BoxGeometry(0.06, c.deep, c.size), well, c.x - c.size / 2, -c.deep / 2 - 0.02, c.z);
    add(new THREE.BoxGeometry(c.size, 0.06, c.size), mat('#8fd0c3', 0.8), c.x, -c.deep, c.z);
    // 투명 칸막이와 흰 테
    const glass = (o = 0.1) => new THREE.MeshStandardMaterial({ color: '#f2fffd', transparent: true, opacity: o, roughness: 0.04, depthWrite: false, side: THREE.DoubleSide });
    const acrylic = glass(0.2), edge = mat('#ffffff', 0.3);
    add(new THREE.PlaneGeometry(c.size, c.wall), acrylic, c.x + c.size / 2, c.wall / 2, c.z, { cast: false }).rotation.y = Math.PI / 2;
    add(new THREE.PlaneGeometry(c.size, c.wall), acrylic, c.x, c.wall / 2, c.z - c.size / 2, { cast: false });
    const e = 0.07 * u;
    add(new THREE.BoxGeometry(e, e, c.size), edge, c.x + c.size / 2, c.wall, c.z);
    add(new THREE.BoxGeometry(c.size, e, e), edge, c.x, c.wall, c.z - c.size / 2);
    add(new THREE.BoxGeometry(e, c.wall, e), edge, c.x + c.size / 2, c.wall / 2, c.z - c.size / 2);

    // 뒷판
    add(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: backTexture(w / h), roughness: 0.9 }), 0, h / 2, -d / 2, { cast: false });
    add(slab(W, h, 0.12), lemon, 0, h / 2, -d / 2 - 0.1);
    // 유리: 사선 반사 줄무늬만 살짝
    const streak = canvasTexture(256, 256, (g, S) => { g.clearRect(0, 0, S, S); g.fillStyle = 'rgba(255,255,255,.5)'; for (const [x, t] of [[30, 26], [70, 10], [176, 34]]) { g.beginPath(); g.moveTo(x + 60, 0); g.lineTo(x + 60 + t, 0); g.lineTo(x - 60 + t, S); g.lineTo(x - 60, S); g.fill(); } });
    const streaks = new THREE.MeshBasicMaterial({ map: streak, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide });
    const pane = (pw, x, z, ry) => { for (const material of [glass(0.06), streaks]) { const p = add(new THREE.PlaneGeometry(pw, h), material, x, h / 2, z, { cast: false }); p.rotation.y = ry; p.receiveShadow = false; p.renderOrder = 5; } };
    pane(w, 0, d / 2 + post * 0.5, 0); pane(d, -w / 2 - post * 0.5, 0, Math.PI / 2); pane(d, w / 2 + post * 0.5, 0, Math.PI / 2);

    // 몸통: 나오는 곳 창을 비워 두고 앞판을 두른다
    const winTop = -1.45 * u - 0.1, winBottom = -c.deep, winL = c.x - c.size / 2 + 0.1 * s, winR = c.x + c.size / 2 - 0.1 * s, front = d / 2 + post - 0.08;
    const panel = (x0, x1, y0, y1) => add(new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.16), lemon, (x0 + x1) / 2, (y0 + y1) / 2, front);
    panel(-W / 2, W / 2, winTop, -0.1); panel(-W / 2, winL, winBottom, winTop); panel(winR, W / 2, winBottom, winTop); panel(-W / 2, W / 2, bottom + 0.3, winBottom);
    for (const x of [-1, 1]) add(new THREE.BoxGeometry(0.16, -bottom - 0.4, D), lemon, x * (W / 2 - 0.08), (bottom + 0.2) / 2, 0);
    add(slab(W + 0.2 * u, 0.5, D + 0.2 * u), tomato, 0, bottom + 0.25, 0);
    const frame = (x, y, fw, fh, z) => { const t = 0.12 * u; add(slab(fw + t * 2, t, 0.24, 0.05), steel, x, y + fh / 2, z); add(slab(fw + t * 2, t, 0.24, 0.05), steel, x, y - fh / 2, z); for (const k of [-1, 1]) add(slab(t, fh, 0.24, 0.05), steel, x + (k * (fw + t)) / 2, y, z); };
    const winX = (winL + winR) / 2, winY = (winTop + winBottom) / 2;
    frame(winX, winY, winR - winL, winTop - winBottom, front + 0.05);
    add(new THREE.PlaneGeometry(winR - winL, (winTop - winBottom) * 0.46), glass(0.22), winX, winTop - (winTop - winBottom) * 0.23, front + 0.08, { cast: false });
    const say = (text, size, x, y, z, o) => { const t = textPlane(text, size, o); t.position.set(x, y, z); G.add(t); return t; };
    if (winBottom - bottom > 1.1) say(T.signs.chute, 0.4 * u, winX, winBottom - 0.36 * u, front + 0.1);
    // 동전 넣는 곳
    const coinX = w * 0.3, coinY = -2.7 * u;
    add(slab(1.15 * u, 1.35 * u, 0.2), steel, coinX, coinY, front + 0.06);
    add(new THREE.BoxGeometry(0.09 * u, 0.5 * u, 0.06), dark, coinX, coinY + 0.18 * u, front + 0.17);
    say(T.signs.coin, 0.3 * u, coinX, coinY - 0.38 * u, front + 0.18);

    // 앞으로 나온 조작대
    const deck = new THREE.Group(); deck.position.set(0, -0.66 * u, d / 2 + post + 0.95 * u); deck.rotation.x = 0.2; G.add(deck);
    add(slab(W + 0.5 * u, 0.42 * u, 2.1 * u, 0.12), paper, 0, 0, 0, { to: deck });
    add(slab(W + 0.56 * u, 0.13 * u, 2.16 * u, 0.06), steel, 0, -0.17 * u, 0, { to: deck });
    const deckText = (t, x) => { const p = textPlane(t, 0.36 * u); p.rotation.x = -Math.PI / 2; p.position.set(x, 0.216 * u, 0.74 * u); deck.add(p); };
    const lx = 0.35 * u, bx = 2.05 * u;
    add(new THREE.CylinderGeometry(0.5 * u, 0.56 * u, 0.1 * u, 32), steel, lx, 0.24 * u, 0, { to: deck });
    add(new THREE.CylinderGeometry(0.34 * u, 0.34 * u, 0.12 * u, 24), dark, lx, 0.26 * u, 0, { to: deck });
    this.stick = new THREE.Group(); this.stick.position.set(lx, 0.24 * u, 0); deck.add(this.stick);
    add(new THREE.CylinderGeometry(0.075 * u, 0.09 * u, 0.95 * u, 12), steel, 0, 0.46 * u, 0, { to: this.stick });
    add(new THREE.SphereGeometry(0.29 * u, 24, 18), mat(TOMATO, 0.18), 0, 1.05 * u, 0, { to: this.stick });
    add(new THREE.CylinderGeometry(0.52 * u, 0.56 * u, 0.14 * u, 32), steel, bx, 0.25 * u, 0, { to: deck });
    this.button = add(new THREE.CylinderGeometry(0.4 * u, 0.42 * u, 0.3 * u, 32), mat(TOMATO, 0.25), bx, 0.4 * u, 0, { to: deck });
    this.button.userData.y = 0.4 * u;
    deckText(T.signs.move, lx); deckText(T.signs.drop, bx);
    // 마우스로 잡기 쉬운 넉넉한 판정
    const grab = (r, x, y) => { const k = new THREE.Mesh(new THREE.SphereGeometry(r * u, 8, 6), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); k.position.set(x, y * u, 0); deck.add(k); return k; };
    this.grabs = { lever: grab(0.75, lx, 0.8), button: grab(0.62, bx, 0.35) };

    // 지붕과 간판
    const roofY = h + 0.2 * u;
    add(slab(W + 0.24 * u, 0.5 * u, D + 0.24 * u), tomato, 0, roofY + 0.24 * u, 0, { roof: 1 });
    const signH = 1.5 * u, signW = W + 0.1 * u, signY = roofY + 0.5 * u + signH / 2, signZ = d / 2 + post - 0.5 * u;
    add(slab(signW, signH, 1.1 * u, 0.16), lemon, 0, signY, signZ, { roof: 1 });
    const sign = add(new THREE.PlaneGeometry(signW - 0.34 * u, signH - 0.3 * u), new THREE.MeshStandardMaterial({
      roughness: 0.45, emissive: '#ffffff', emissiveIntensity: 0.12,
      map: canvasTexture(Math.round((300 * (signW - 0.34 * u)) / (signH - 0.3 * u)), 300, (g, SW, SH) => {
        g.fillStyle = roof; g.fillRect(0, 0, SW, SH);
        g.fillStyle = 'rgba(255,255,255,.14)'; for (let i = -2; i < SW / 110; i++) { g.beginPath(); g.moveTo(i * 110, SH); g.lineTo(i * 110 + 55, SH); g.lineTo(i * 110 + 155, 0); g.lineTo(i * 110 + 100, 0); g.fill(); }
        g.font = `400 232px ${FONT}`; g.font = `400 ${Math.min(232, (232 * (SW - 90)) / g.measureText(m.sign).width)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
        const [tx, ty] = [SW / 2, SH / 2 + 12];
        g.lineWidth = 40; g.strokeStyle = GRAPE; g.strokeText(m.sign, tx, ty + 8); g.fillStyle = GRAPE; g.fillText(m.sign, tx, ty + 8);
        g.fillStyle = '#fff3c4'; g.fillText(m.sign, tx, ty);
      }),
    }), 0, signY, signZ + 0.56 * u, { roof: 1, cast: false });
    sign.material.emissiveMap = sign.material.map;

    this.#buildClaw(G, add, slab, steel, tomato, mat);
    if (this.shell) this.#wearShell(G, deck, sign.material.map, { cabinet: [[T.signs.chute, winX, deckColor], [T.signs.coin, coinX, deckColor]], deck: [[T.signs.move, lx, '#ffffff'], [T.signs.drop, bx, '#ffffff']] });
    this.scene.add(G);

    const far = Math.max(W, h + 8) * 0.75;
    this.sun.position.set(-w * 0.75, h * 1.05, d * 2.1); this.sun.target.position.set(0, h * 0.22, 0); this.sun.target.updateMatrixWorld();
    Object.assign(this.sun.shadow.camera, { left: -far - 4, right: far + 4, top: far + 3, bottom: -far - 2, near: 1, far: 60 });
    this.sun.shadow.camera.updateProjectionMatrix();
    aimSpot.uAim.value.w = s;
  }

  /**
   * 코드로 지은 겉모양을 기계 모델로 바꿔 입힌다. 판정용 공, 스프링 케이블, 조준 실은 코드 것을 그대로 쓴다.
   * 움직이는 노드는 이름으로 찾는다(규칙: tools/blender/MACHINE.md). body·roof·panel 재질에는 설정한 색을, sign에는 간판 그림을 넣는다.
   * 작은 글자(ink)는 한글 모양 메시라, 다른 언어면 labels({ 노드: [[글자, x, 바탕색]] })로 바꿔 단다.
   */
  #wearShell(G, deck, signMap, labels) {
    const { shell, m } = this; this.shell = null; // 한 번만 입힌다
    const node = (name) => shell.getObjectByName(name);
    const names = ['cabinet', 'floor', 'roof', 'rails', 'bridge', 'trolley', 'lever', 'button', 'claw_body', 'claw_finger_0', 'claw_finger_1', 'claw_finger_2'], missing = names.filter((n) => !node(n));
    const size = missing.length ? null : new THREE.Box3().setFromObject(node('floor')).getSize(new THREE.Vector3());
    if (missing.length || Math.abs(size.x - m.w) > m.w * 0.03 || Math.abs(size.z - m.d) > m.d * 0.03) {
      console.warn(`기계 모델을 쓸 수 없어 코드로 지은 기계를 썼어요: ${missing.length ? `노드 없음 ${missing.join(', ')}` : `안쪽 크기 ${size.x.toFixed(2)}x${size.z.toFixed(2)}가 설정 ${m.w}x${m.d}와 달라요`}`);
      disposeTree(shell);
      return;
    }
    const keep = new Set([this.cable, this.plumb, deck]), drop = (o) => { o.removeFromParent(); disposeTree(o); };
    for (const o of [...G.children]) if (!keep.has(o)) drop(o);
    for (const o of [...deck.children]) if (!Object.values(this.grabs).includes(o)) drop(o);
    if (node('cable')) drop(node('cable'));
    shell.traverse((o) => {
      if (!o.isMesh) return;
      const clear = o.material.transparent;
      o.castShadow = !clear; o.receiveShadow = !clear;
      if (clear) { o.material.depthWrite = false; o.renderOrder = 5; }
      if (m.colors[o.material.name]) o.material.color.set(m.colors[o.material.name]);
      if (o.material.name === 'sign') { Object.assign(o.material, { map: signMap, emissiveMap: signMap, emissiveIntensity: 0.12 }); o.material.color.set('#fff'); o.material.emissive.set('#fff'); }
    });
    if (lang !== 'ko') for (const [name, list] of Object.entries(labels)) node(name)?.traverse((o) => { if (o.isMesh && o.material.name === 'ink') relabel(o, list); });
    node('floor').traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.onBeforeCompile = withAim; } });
    for (const n of ['roof', 'rails', 'bridge', 'trolley']) node(n).traverse((o) => o.layers.set(ROOF));
    this.bridge = node('bridge'); this.trolley = node('trolley'); this.stick = node('lever'); this.hub = node('claw_body');
    this.button = node('button'); this.button.userData.y = this.button.position.y;
    this.fingers = [0, 1, 2].map((i) => node(`claw_finger_${i}`));
    G.add(shell);
  }

  #buildClaw(G, add, slab, steel, tomato, mat) {
    const { w, d, h, s } = this.m, u = unitOf(this.m), S = CLAW_SHAPE;
    // 양옆 레일 위로 가로대가, 가로대 위로 이동대가 움직인다
    for (const x of [-1, 1]) add(slab(0.16 * u, 0.2 * u, d, 0.03), steel, x * (w / 2 - 0.12 * u), h + 0.02 * u, 0, { roof: 1 });
    this.bridge = add(slab(w - 0.1 * u, 0.15 * u, 0.24 * u, 0.04), steel, 0, h + 0.14 * u, 0, { roof: 1 });
    this.trolley = add(slab(0.95 * u, 0.32 * u, 0.7 * u, 0.08), mat(PAPER, 0.4), 0, h + 0.14 * u, 0, { roof: 1 });
    // 스프링 케이블: 매 프레임 곡선을 따라 다시 놓는다
    const N = 220, R = 5, geo = new THREE.BufferGeometry(), index = [];
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * R * 3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * R * 3), 3));
    for (let i = 0; i < N - 1; i++) for (let k = 0; k < R; k++) { const a = i * R + k, b = i * R + ((k + 1) % R); index.push(a, b, a + R, b, b + R, a + R); }
    geo.setIndex(index);
    this.cable = new THREE.Mesh(geo, mat('#6d7480', 0.35, 0.9)); this.cable.frustumCulled = false; this.cable.castShadow = true; this.cable.userData = { N, R };
    G.add(this.cable);
    // 원통 몸체
    this.hub = new THREE.Group(); G.add(this.hub);
    this.plumb = new THREE.Mesh(new THREE.CylinderGeometry(0.017 * s, 0.017 * s, 1, 8), new THREE.MeshBasicMaterial({ color: '#e0301c', transparent: true, depthWrite: false })); G.add(this.plumb);
    const lathe = new THREE.LatheGeometry([[0, 0.32], [0.1, 0.32], [0.12, 0.25], [0.24, 0.22], [0.3, 0.16], [0.3, -0.18], [0.26, -0.23], [0, -0.23]].map(([r, y]) => new THREE.Vector2(r * s, y * s)), 28);
    add(lathe, steel, 0, 0, 0, { to: this.hub });
    add(new THREE.CylinderGeometry(0.308 * s, 0.308 * s, 0.13 * s, 28), tomato, 0, 0.02 * s, 0, { to: this.hub });
    // 굽은 납작 발 셋
    const [hr, hy] = S.points[0], path = new THREE.CatmullRomCurve3(S.points.map(([r, y]) => new THREE.Vector3((r - hr) * s, (y - hy) * s, 0)), false, 'centripetal');
    this.fingers = S.angles.map((a) => {
      const f = new THREE.Group(), arm = new THREE.Group(); f.add(arm); G.add(f);
      arm.rotation.y = a;
      const tube = new THREE.TubeGeometry(path, 26, S.radius * s, 10); tube.scale(1, 1, 1.7);
      add(tube, steel, 0, 0, 0, { to: arm });
      add(new THREE.CylinderGeometry(0.09 * s, 0.09 * s, 0.24 * s, 14), mat('#8b919c', 0.3, 0.9), 0, 0, 0, { to: arm }).rotation.x = Math.PI / 2;
      const tip = S.points[3], pad = add(new THREE.SphereGeometry(S.tip * s, 14, 10), mat(TOMATO, 0.5), (tip[0] - hr) * s, (tip[1] - hy) * s, 0, { to: arm }); pad.scale.z = 1.25;
      return f;
    });
  }

  /** 셰이더를 뒤에서 미리 컴파일한다. 처음 그릴 때 컴파일하면 화면이 1초 넘게 멎는다. */
  compile(root = this.scene) { return this.renderer.compileAsync(root, this.camera, this.scene); }
  /** 첫 장면에 쓸 것을 모두 만들어 둔다. 기계와 인형 하나의 셰이더부터 맡겨, 컴파일되는 동안 나머지 인형 모양을 만든다. */
  async prepare(sim) {
    const early = [this.compile(), this.compile(plushMesh(sim.dolls[0].species, this.skins))];
    this.#sync(sim, 0);
    await Promise.all([...early, this.compile()]);
  }

  /** 뒤늦게 GLB가 온 종만 다음 프레임에 새 모양으로 다시 만든다. */
  changeDoll(id) {
    for (const [n, mesh] of this.dollMeshes) if (mesh.userData.species === id) { this.scene.remove(mesh); this.dollMeshes.delete(n); }
    dropShape(id);
  }

  /** 다음 프레임에 인형 메시를 모두 새로 만든다. */
  clearDolls() {
    for (const mesh of this.dollMeshes.values()) this.scene.remove(mesh); // geometry·material은 종끼리 나눠 쓴다
    this.dollMeshes.clear();
  }

  #sync(sim, dt) {
    // 흔들기: 물리는 기계 기준 좌표라 기계와 그 안의 것을 모두 sway만큼 옮겨 그린다. 집게·실·조준선은 기계(cabinet) 안에 있다
    const { s, h } = this.m, { x: sx, z: sz } = sim.sway, put = (o, b) => { o.position.copy(b.translation()); o.quaternion.copy(b.rotation()); };
    this.cabinet.position.set(sx, 0, sz);
    const live = new Set();
    for (const { id, species, body } of [...sim.dolls, ...sim.tray]) {
      live.add(id);
      let mesh = this.dollMeshes.get(id);
      if (!mesh && !hasShape(species)) continue;
      if (!mesh) { mesh = plushMesh(species, this.skins); mesh.userData.species = species.id; mesh.scale.setScalar(s); this.scene.add(mesh); this.dollMeshes.set(id, mesh); }
      put(mesh, body); mesh.position.x += sx; mesh.position.z += sz;
    }
    for (const [id, mesh] of this.dollMeshes) if (!live.has(id)) { this.scene.remove(mesh); this.dollMeshes.delete(id); }
    put(this.hub, sim.hub);
    sim.fingers.forEach(({ body }, i) => put(this.fingers[i], body));
    this.trolley.position.x = sim.car.x; this.trolley.position.z = this.bridge.position.z = sim.car.z;
    this.#bendCable(new THREE.Vector3(sim.car.x, h, sim.car.z), sim.len);

    const aim = sim.state === 'ready' || (sim.state === 'lower' && sim.t < 0.5) ? sim.aim() : null, on = aimSpot.uAimOn;
    if (aim) aimSpot.uAim.value.set(aim.x + sx, aim.z + sz, aim.y, s); // 재질이 세계 좌표로 그린다
    // 집게에서 조준 표시까지 내려긋는 빨간 실: 앞에서도 앞뒤 거리를 읽게 한다
    this.plumb.visible = on.value > 0.05;
    this.plumb.material.opacity = on.value * 0.55;
    if (aim) { const y = sim.hub.translation().y - 0.3 * s; this.plumb.position.set(aim.x, (y + aim.y) / 2, aim.z); this.plumb.scale.set(1, Math.max(0.01, y - aim.y), 1); }
    on.value += ((aim ? 1 : 0) - on.value) * Math.min(1, dt * 10);

    const i = sim.state === 'ready' ? sim.input : { x: 0, z: 0 };
    this.lever.x += (i.x - this.lever.x) * Math.min(1, dt * 16); this.lever.z += (i.z - this.lever.z) * Math.min(1, dt * 16);
    this.stick.rotation.set(this.lever.z * 0.38, 0, -this.lever.x * 0.38);
    this.press = Math.max(0, this.press - dt * 4);
    this.button.position.y = this.button.userData.y - Math.min(1, this.press * 2) * 0.13 * unitOf(this.m);
  }

  /** 이동대에서 늘어져 몸체의 기운 방향으로 휘어 붙는 스프링. */
  #bendCable(top, len) {
    const s = this.m.s, end = new THREE.Vector3(0, CLAW_SHAPE.cableTop * s, 0).applyQuaternion(this.hub.quaternion).add(this.hub.position);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.hub.quaternion), reach = Math.max(len, top.distanceTo(end)) / 3;
    const curve = new THREE.CubicBezierCurve3(top, top.clone().addScaledVector(new THREE.Vector3(0, -1, 0), reach), end.clone().addScaledVector(up, reach), end);
    const { N, R } = this.cable.userData, pos = this.cable.geometry.attributes.position, nor = this.cable.geometry.attributes.normal;
    const p = new THREE.Vector3(), t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Vector3(), turns = 22 * Math.PI * 2;
    for (let i = 0; i < N; i++) {
      const k = i / (N - 1), g = k * turns;
      curve.getPoint(k, p); curve.getTangent(k, t);
      a.set(1, 0, 0).addScaledVector(t, -t.x).normalize(); b.crossVectors(t, a);
      c.copy(a).multiplyScalar(Math.cos(g)).addScaledVector(b, Math.sin(g)); // 감긴 방향
      for (let j = 0; j < R; j++) {
        const v = (j / R) * Math.PI * 2;
        n.copy(c).multiplyScalar(Math.cos(v)).addScaledVector(t, Math.sin(v));
        q.copy(p).addScaledVector(c, 0.062 * s).addScaledVector(n, 0.02 * s);
        pos.setXYZ(i * R + j, q.x, q.y, q.z); nor.setXYZ(i * R + j, n.x, n.y, n.z);
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;
  }

  resize(rect) {
    const W = innerWidth, H = innerHeight;
    if (this.size?.[0] !== W || this.size[1] !== H || this.size[2] !== this.ratio) {
      this.renderer.setPixelRatio(this.ratio);
      this.renderer.setSize(W, H, false);
      this.size = [W, H, this.ratio];
    }
    this.rect = rect;
  }

  /** 보여 줄 상자가 화면의 rect 안에 딱 들어오도록 거리와 중심을 맞춘다.
   *  below: 자리가 남으면 상자 아래로 이만큼 더 보여 준다. dip: 0→1이면 자리가 모자라도 그 끝까지 내려다본다. */
  frameBox(camera, rect, W, H, { min, max, yaw, pitch, below = 0, dip = 0 }) {
    const mid = min.clone().add(max).multiplyScalar(0.5);
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), up = new THREE.Vector3().crossVectors(dir, right);
    const corners = [];
    for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) { const c = new THREE.Vector3(x, y, z).sub(mid); corners.push([c.dot(right), c.dot(up), c.dot(dir)]); }
    const tan = Math.tan((camera.fov * Math.PI) / 360), px = H / 2 / tan; // 거리 1에서 단위 길이의 픽셀
    const span = (dist) => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y, z] of corners) { const k = px / (dist - z); x0 = Math.min(x0, x * k); x1 = Math.max(x1, x * k); y0 = Math.min(y0, y * k); y1 = Math.max(y1, y * k); } return [x0, x1, y0, y1]; };
    let lo = Math.max(...corners.map((c) => c[2])) + 0.6, hi = 160;
    for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2, [x0, x1, y0, y1] = span(m); if (x1 - x0 > rect.width || y1 - y0 > rect.height) lo = m; else hi = m; }
    const [x0, x1, y0, y1] = span(hi);
    // 화면 y(아래가 +)로 본 상자 가운데의 자리
    let cy = rect.y + rect.height / 2;
    if (below) {
      const v = new THREE.Vector3(mid.x, min.y - below, max.z).sub(mid), foot = -(v.dot(up) * px) / (hi - v.dot(dir)) + (y0 + y1) / 2; // 상자 가운데에서 아래 끝까지
      const top = rect.y + (y1 - y0) / 2, end = rect.y + rect.height; // 상자를 위에 붙였을 때의 cy, rect 아래 끝
      cy = top + Math.max(0, end - top - foot) / 2;
      cy += dip * Math.min(0, end - cy - foot);
    }
    camera.near = Math.max(0.5, hi - 45); camera.far = hi + 60;
    camera.aspect = W / H;
    camera.up.copy(up);
    camera.position.copy(mid).addScaledVector(dir, hi);
    camera.lookAt(mid);
    // 상자 투영의 한가운데가 rect 한가운데로 오게 화면을 민다
    camera.setViewOffset(W, H, W / 2 + (x0 + x1) / 2 - (rect.x + rect.width / 2), H / 2 - (y0 + y1) / 2 - cy, W, H);
    camera.updateMatrixWorld();
  }

  #mainBox() {
    const { w, d, h, s } = this.m, u = unitOf(this.m), V = (x, y, z) => new THREE.Vector3(x, y, z), v = this.view, k = v.zoom;
    if (v.top) return { min: V(-w / 2 - 0.2, 0, -d / 2 - 0.2), max: V(w / 2 + 0.2, 1.5 * s, d / 2 + 0.2), yaw: 0, pitch: Math.PI / 2 - 0.001 };
    // 기본: 기계 몸통 폭을 꽉 채우고 간판부터 유리 바닥까지. 낮은 화면에서는 간판을 덜 보이고 기계를 키운다
    const low = innerHeight < 480, min = V(-w / 2 - 0.4 * u, low ? -0.3 * u : -0.75 * u, -d / 2), max = V(w / 2 + 0.4 * u, h + (low ? 0.75 : 2.2) * u, d / 2 + 0.34 * u);
    const base = { min, max, yaw: v.yaw, pitch: v.pitch, below: Math.max(0, 1 - Math.abs(k)) * (this.chute.deep + 0.62 * u + min.y), dip: v.dip };
    if (k > 0) { // 크게: 집게를 따라간다
      const { x, z } = this.hub.position, focus = V(x * 0.75, h * 0.42, z * 0.6), half = V(w * 0.27, h * 0.4, d * 0.27);
      min.lerp(focus.clone().sub(half), k); max.lerp(focus.add(half), k);
    } else if (k < 0) { min.lerp(V(-w / 2 - 1.5 * u, -5.7, -d / 2), -k); max.lerp(V(w / 2 + 1.5 * u, h + 2.6 * u, d / 2 + 1.5 * u), -k); } // 멀리: 바닥까지 온전한 기계
    return base;
  }

  /** 작은 창의 위에서 보기: 기계 전체는 알아볼 수 없게 작아서 집게 바로 아래만 크게 보인다. 벽 가까이에서는 기계 안쪽에 머문다. */
  #underClaw(aspect) {
    const { w, d, s } = this.m, { x, z } = this.hub.position, hz = Math.min(1.5 * s, d / 2), hx = Math.min(hz * aspect, w / 2);
    const cx = THREE.MathUtils.clamp(x, hx - w / 2, w / 2 - hx), cz = THREE.MathUtils.clamp(z, hz - d / 2, d / 2 - hz);
    return { min: new THREE.Vector3(cx - hx, 0, cz - hz), max: new THREE.Vector3(cx + hx, 1.2 * s, cz + hz), yaw: 0, pitch: Math.PI / 2 - 0.001 };
  }

  /** 흔든 느낌: 기계가 밀리는 거리는 작아서 시점을 power(0~1)에 비례해 잠깐 떨게 한다. 모션 줄이기면 render가 건너뛴다. */
  jolt(power) { this.joltAt = 0; this.joltPower = power; }

  /** 한 프레임. inset: 작은 창의 화면 사각형(없으면 null). */
  render(sim, dt, inset, calm) {
    const v = this.view, W = innerWidth, H = innerHeight, r = this.renderer, ease = calm ? 1 : 1 - Math.exp(-dt * 7);
    v.yaw += (v.goalYaw - v.yaw) * ease; v.pitch += (v.goalPitch - v.pitch) * ease; v.zoom += (v.goalZoom - v.zoom) * ease; v.dip += (v.goalDip - v.dip) * ease;
    this.#sync(sim, dt);
    this.camera.layers.enable(FUR_LAYER); // 작은 창은 털 없이
    const show = (camera, top) => { if (top) camera.layers.disable(ROOF); else camera.layers.enable(ROOF); };
    this.camera.fov = v.top ? TOP_FOV : FOV; this.insetCamera.fov = v.top ? FOV : TOP_FOV;
    this.frameBox(this.camera, this.rect, W, H, this.#mainBox());
    if (this.joltAt !== undefined) {
      const T = SHAKE.time * Math.sqrt(this.m.s), t = (this.joltAt += dt), a = (0.002 + 0.006 * this.joltPower) * (1 - t / T) ** 2 * (this.camera.fov / FOV); // 망원(위에서 보기)이면 같은 각도가 더 크게 보인다
      if (t >= T) this.joltAt = undefined;
      else if (!calm) { this.camera.rotateX(a * Math.sin(t * 44)); this.camera.rotateY(a * Math.sin(t * 57 + 1)); this.camera.updateMatrixWorld(); }
    }
    show(this.camera, v.top);

    if (inset && (!this.mobile || this.frame % 3 === 0 || this.insetTop !== !v.top)) {
      const { w, d, h, s } = this.m, iw = Math.round(inset.width * this.ratio), ih = Math.round(inset.height * this.ratio);
      if (this.insetTarget.width !== iw || this.insetTarget.height !== ih) this.insetTarget.setSize(iw, ih);
      const box = v.top ? { min: new THREE.Vector3(-w / 2, 0, -d / 2), max: new THREE.Vector3(w / 2, h, d / 2), yaw: 0, pitch: 0.2 }
        : this.#underClaw(inset.width / inset.height);
      this.frameBox(this.insetCamera, { x: 0, y: 0, width: inset.width, height: inset.height }, inset.width, inset.height, box);
      if (!v.top) { this.insetCamera.near = this.insetCamera.position.y - (h - 3.6 * s); this.insetCamera.updateProjectionMatrix(); } // 올라가 있는 집게는 바로 아래 인형을 가리니 잘라 낸다
      show(this.insetCamera, !v.top);
      this.#coverPicture(inset.width, inset.height);
      r.setRenderTarget(this.insetTarget); r.clear(); r.render(this.scene, this.insetCamera); r.setRenderTarget(null);
      this.insetTop = !v.top;
      this.insetFresh = true;
    }
    this.frame++;
    r.setViewport(0, 0, W, H);
    this.#coverPicture(W, H);
    r.clear(); r.render(this.scene, this.camera);
    if (inset && this.insetFresh) {
      const y = H - inset.y - inset.height;
      r.setViewport(inset.x, y, inset.width, inset.height); r.setScissor(inset.x, y, inset.width, inset.height); r.setScissorTest(true);
      r.render(this.blit.scene, this.blit.camera);
      r.setScissorTest(false); r.setViewport(0, 0, W, H);
    }
  }

  /** 화면이 버거우면 해상도부터 1.25배까지, 그다음 털 겹을 낮춘다(질감이 이 게임의 인상이라 털은 나중에). */
  adapt(dt) {
    this.slow = (this.slow ?? 0.016) * 0.97 + Math.min(dt, 0.1) * 0.03;
    this.sinceAdapt = (this.sinceAdapt ?? 0) + dt;
    if (this.slow < 0.026 || this.sinceAdapt < 3) return false;
    this.sinceAdapt = 0;
    if (this.ratio > 1.25) this.ratio = Math.max(1.25, this.ratio - 0.25);
    else if (this.skins.layers) { this.skins.layers = this.skins.layers > 4 ? 4 : 0; return false; }
    else if (this.ratio > 1) this.ratio = 1;
    else return false;
    return true;
  }

  /** 화면 좌표가 3D 레버나 버튼 위면 이름을 돌려준다. */
  pick(x, y) {
    if (this.view.top) return null;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.camera);
    return Object.keys(this.grabs).find((k) => ray.intersectObject(this.grabs[k]).length) ?? null;
  }

  /** 도감 그림: 실제 모델을 잠깐 그려 2D 캔버스로 옮긴다. */
  portraits(size, list, make) {
    const r = this.renderer, scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, 1, 0.1, 20), sun = new THREE.DirectionalLight('#fff2da', 2.1);
    scene.environment = this.scene.environment; scene.environmentIntensity = 0.5; sun.position.set(-2, 4, 5); scene.add(sun);
    camera.position.set(0, 0.5, 5.6); camera.lookAt(0, 0.12, 0); camera.layers.enable(FUR_LAYER);
    const on = aimSpot.uAimOn.value, coat = this.skins.layers; aimSpot.uAimOn.value = 0; this.skins.layers = 14;
    r.setPixelRatio(1); r.setSize(size * 2, size * 2, false); r.setViewport(0, 0, size * 2, size * 2); // 두 배로 그려 줄이면 털이 곱다
    for (const species of list) {
      const mesh = plushMesh(species, this.skins); mesh.rotation.y = -0.35; scene.add(mesh);
      r.setClearColor(0x000000, 0); r.clear(); r.render(scene, camera); scene.remove(mesh);
      const c = make(species); c.width = c.height = size; c.getContext('2d').drawImage(r.domElement, 0, 0, size, size);
    }
    aimSpot.uAimOn.value = on; this.skins.layers = coat;
    this.size = null; this.resize(this.rect);
  }
}

export function disposeTree(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [o.material].flat().filter(Boolean)) { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); }
    if (o.isInstancedMesh) o.dispose();
  });
}
