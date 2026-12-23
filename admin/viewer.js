// 몬스터 모양 보기: 모델과 "집게가 닿는 모양"을 겹쳐 그린다. 끌기·화살표 키로 돌리고 휠로 당긴다.
import * as THREE from 'three';
import { RoomEnvironment } from '../lib/three/RoomEnvironment.js';
import { GLTFLoader } from '../lib/three/loaders/GLTFLoader.js';
import { FUR_LAYER, plushMesh, plushSkins } from '../js/plush.js';

const TEAL = '#2f9d97', LEMON = '#ffcf26';
const loader = new GLTFLoader();
const deg = THREE.MathUtils.degToRad;

/** 게임(js/models.js)과 같은 순서: 위치 · 회전(도, XYZ) · 배율. */
export function placement({ scale = 1, rotate = [0, 0, 0], offset = [0, 0, 0] } = {}) {
  return new THREE.Matrix4().compose(new THREE.Vector3(...offset), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotate.map(deg))), new THREE.Vector3().setScalar(scale));
}

/** 파일을 새로 읽는다(브라우저가 기억한 옛 파일을 쓰지 않게). */
export async function loadModel(file) {
  const res = await fetch(file.startsWith('blob:') ? file : new URL(`../${file}`, import.meta.url), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${file} 을 읽지 못했어요`);
  const gltf = await loader.parseAsync(await res.arrayBuffer(), '');
  gltf.scene.updateMatrixWorld(true);
  return gltf.scene;
}

/** 모델 원본(배치 전)의 모든 삼각형을 matrix 로 옮겨 9개씩 담는다. */
export function trianglesOf(scene, matrix) {
  const out = [], v = new THREE.Vector3(), m = new THREE.Matrix4();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    m.multiplyMatrices(matrix, o.matrixWorld);
    const pos = o.geometry.attributes.position, idx = o.geometry.index;
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m); out.push(v.x, v.y, v.z); }
  });
  return new Float32Array(out);
}

/** 돌린 뒤 크기를 재 키 1.6, 가운데 0 에 맞춘다. */
export function autoPlace(scene, rotate) {
  const box = new THREE.Box3();
  const turn = placement({ rotate });
  scene.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(turn, o.matrixWorld))); } });
  const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const scale = 1.6 / (size.y || 1);
  const r3 = (x) => Math.round(x * 1000) / 1000;
  return { scale: Number(scale.toPrecision(4)), rotate, offset: [r3(-c.x * scale), r3(-c.y * scale), r3(-c.z * scale)] };
}

function shapeMesh(q, material) {
  if (q.type === 'ball') { const m = new THREE.Mesh(new THREE.SphereGeometry(q.r, 24, 16), material); m.position.set(...q.p); return m; }
  if (q.type === 'capsule') {
    const a = new THREE.Vector3(...q.a), b = new THREE.Vector3(...q.b), len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(q.r, len, 8, 20), material);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    if (len > 1e-6) m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    return m;
  }
  // 기본 몬스터의 상자·원통(보기만)
  const [x, y, z] = q.r;
  const m = new THREE.Mesh(q.type === 'box' ? new THREE.BoxGeometry(x * 2, y * 2, z * 2) : new THREE.CylinderGeometry(x, x, z * 2, 20).rotateX(Math.PI / 2), material);
  m.position.set(...q.p);
  if (q.rot) m.rotation.set(...q.rot);
  return m;
}

export class Viewer {
  constructor(canvas) {
    this.canvas = canvas;
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.r.setPixelRatio(Math.min(2, devicePixelRatio));
    this.r.toneMapping = THREE.NeutralToneMapping;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#9fc9c4');
    this.scene.environment = new THREE.PMREMGenerator(this.r).fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.6;
    const sun = new THREE.DirectionalLight('#fff1d6', 2.4); sun.position.set(-3, 5, 6); this.scene.add(sun);
    this.cam = new THREE.PerspectiveCamera(32, 1, 0.05, 50);
    this.cam.layers.enable(FUR_LAYER);
    this.skins = plushSkins();
    // 바닥 원과 정면 화살표
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.2, 48), new THREE.MeshBasicMaterial({ color: '#86b8b2' }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.81; this.scene.add(floor);
    const arrow = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.14, 0), new THREE.Vector2(0.14, 0), new THREE.Vector2(0, 0.22)])), new THREE.MeshBasicMaterial({ color: LEMON }));
    arrow.rotation.x = -Math.PI / 2; arrow.position.set(0, -0.8, 1.0); this.scene.add(arrow);
    this.model = new THREE.Group(); this.scene.add(this.model);
    this.shapes = new THREE.Group(); this.scene.add(this.shapes);
    this.mat = new THREE.MeshBasicMaterial({ color: TEAL, transparent: true, opacity: 0.38, depthWrite: false });
    this.selMat = new THREE.MeshBasicMaterial({ color: LEMON, transparent: true, opacity: 0.6, depthWrite: false });
    this.yaw = 0.5; this.pitch = 0.18; this.dist = 5.8;
    this.#controls();
    new ResizeObserver(() => this.#resize()).observe(canvas);
    const loop = () => { this.r.render(this.scene, this.cam); requestAnimationFrame(loop); };
    loop();
  }

  #controls() {
    const c = this.canvas;
    let drag = null;
    c.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', (e) => { if (!drag) return; this.turn((e.clientX - drag.x) * -0.01, (e.clientY - drag.y) * 0.01); drag = { x: e.clientX, y: e.clientY }; });
    c.addEventListener('pointerup', () => { drag = null; });
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.dist = Math.min(9, Math.max(2.5, this.dist * (1 + e.deltaY * 0.001))); this.#place(); }, { passive: false });
    c.addEventListener('keydown', (e) => {
      const k = { ArrowLeft: [0.15, 0], ArrowRight: [-0.15, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
      if (k) { e.preventDefault(); this.turn(...k); }
    });
  }

  turn(dy, dp) { this.yaw += dy; this.pitch = Math.min(1.3, Math.max(-0.6, this.pitch + dp)); this.#place(); }
  front() { this.yaw = 0; this.pitch = 0.12; this.#place(); }

  #place() {
    const { yaw, pitch, dist } = this;
    this.cam.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
    this.cam.lookAt(0, 0, 0);
  }

  #resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.r.setSize(w, h, false);
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    this.#place();
  }

  // 모델 쪽 geometry 는 js/models.js 가 다시 쓰므로 버리지 않는다
  #clear(group, dispose = false) { for (const o of [...group.children]) { group.remove(o); if (dispose) o.traverse((x) => x.isMesh && x.geometry.dispose()); } }

  /** 게임과 같은 그림(plush.js). 추가한 몬스터는 js/models.js 의 loadDolls 로 먼저 읽어 둔다. */
  showPlush(species) {
    this.#clear(this.model);
    this.model.add(plushMesh(species, this.skins, true));
  }

  showShapes(list, selected = -1, visible = true) {
    this.#clear(this.shapes, true);
    this.shapes.visible = visible;
    list.forEach((q, i) => this.shapes.add(shapeMesh(q, i === selected ? this.selMat : this.mat)));
  }

  /** 지금 모델을 정면에서 본 작은 그림(목록용). */
  snapshot(size = 96) {
    const keep = { yaw: this.yaw, pitch: this.pitch, dist: this.dist, shapes: this.shapes.visible, w: this.canvas.width, h: this.canvas.height, aspect: this.cam.aspect };
    this.shapes.visible = false;
    this.yaw = 0.3; this.pitch = 0.12; this.dist = 4.6;
    this.r.setSize(size, size, false); this.cam.aspect = 1; this.cam.updateProjectionMatrix(); this.#place();
    this.r.render(this.scene, this.cam);
    const url = this.canvas.toDataURL('image/png');
    Object.assign(this, { yaw: keep.yaw, pitch: keep.pitch, dist: keep.dist });
    this.shapes.visible = keep.shapes;
    this.#resize();
    return url;
  }
}
