// =====================================================================
// هاچ زنبور عسل: سفر زنبور کوچک (نسخه‌ی سه‌بعدی با Three.js)
// فایل اصلی: صحنه، دنیا، کنترل، دوربین، دشمن‌ها، مرحله‌ها و رابط کاربری
// =====================================================================
import * as THREE from 'three';
import { LEVELS, ENV, SPEAKERS } from './levels.js';
import { AudioSys } from './audio.js';
import { makeChar, mat, SHARED } from './characters.js';

// ---------- تنظیمات ----------
const CONFIG = {
  speed: 9,            // سرعت پرواز هاچ
  worldR: 58,          // شعاع محدوده‌ی بازی
  maxHearts: 3,
  stingCooldown: .45,
  stingRange: 2.8,
  hornetSpeed: 4.6,
  hutchModel: '',      // اختیاری: مسیر فایل GLB هاچ، مثل 'models/hutch.glb'
};

// ---------- ابزارها ----------
const $ = (id) => document.getElementById(id);
const fa = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
const d2 = (a, b) => { const bx = Array.isArray(b) ? b[0] : b.x, bz = Array.isArray(b) ? b[1] : b.z; return Math.hypot(a.x - bx, a.z - bz); };

window.addEventListener('error', (e) => { const el = $('err'); el.style.display = 'block'; el.textContent = 'Error: ' + e.message; });

// ---------- ارتفاع زمین ----------
function groundH(x, z) {
  let h = Math.sin(x * .09) * Math.cos(z * .08) * .45 + Math.sin(x * .23 + z * .17) * .18;
  const r = Math.hypot(x, z);
  if (r > CONFIG.worldR) h += Math.pow(r - CONFIG.worldR, 1.5) * .3;
  return h;
}

// =====================================================================
// رندرر، صحنه، نور و دوربین
// =====================================================================
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
$('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, .1, 500);
const hemi = new THREE.HemisphereLight('#ffffff', '#557733', 1.1);
const sun = new THREE.DirectionalLight('#ffffff', 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 140 });
sun.shadow.bias = -.0005;
scene.add(hemi, sun, sun.target);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// =====================================================================
// وضعیت بازی
// =====================================================================
const S = {
  level: 0, hearts: 3, points: 0, paused: true, dialog: null, inv: 0, stingCd: 0, time: 0,
  runId: 0, waiters: [], step: null, collected: 0, broken: 0, surviveT: 0, surviveMax: 0, spawnT: 0,
  cold: 0, thunderT: 8, wind: new THREE.Vector3(), env: ENV.meadow, camYaw: 0, dragUntil: 0,
};
let levelGroup = null, npcs = {}, props = {}, items = [], hornets = [], breakables = [], obstacles = [];
let particles = [], lanterns = [], rainPts = null, decoFlies = null, clouds = [], sky = null;
let unlocked = 1;
try { unlocked = Math.max(1, +localStorage.getItem('hutch3d_unlocked') || 1); } catch (e) { /* ذخیره در دسترس نیست */ }

// ---------- هاچ ----------
const hutch = makeChar('hutch');
scene.add(hutch.group);
const P = { pos: new THREE.Vector3(0, 0, 8), vel: new THREE.Vector3(), yaw: 0, bank: 0, lunge: 0 };

if (CONFIG.hutchModel) {
  import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => {
    new GLTFLoader().load(CONFIG.hutchModel, (gltf) => {
      hutch.inner.children.forEach((c) => (c.visible = false));
      gltf.scene.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      hutch.inner.add(gltf.scene);
    });
  });
}

// ---------- نشانگرها: فلش هدف، حلقه‌ی مقصد، علامت تعجب ----------
const arrow = new THREE.Group();
{
  const m = new THREE.MeshBasicMaterial({ color: '#ffd400', transparent: true, opacity: .9 });
  const c = new THREE.Mesh(new THREE.ConeGeometry(.22, .6, 10), m); c.rotation.x = Math.PI / 2; c.position.z = .9; arrow.add(c);
}
scene.add(arrow);
const targetRing = new THREE.Group();
{
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.1, 40), new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: .8, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = .15; targetRing.add(ring);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.5, 1.6, 14, 20, 1, true), new THREE.MeshBasicMaterial({ color: '#fff3a0', transparent: true, opacity: .18, side: THREE.DoubleSide, depthWrite: false }));
  beam.position.y = 7; targetRing.add(beam);
}
scene.add(targetRing);
const talkMark = new THREE.Group();
{
  const m = new THREE.MeshBasicMaterial({ color: '#ffcc00' });
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(.13, .08, .6, 8), m); bar.position.y = .45; talkMark.add(bar);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(.12, 8, 6), m); talkMark.add(dot);
}
scene.add(talkMark);

// =====================================================================
// ساخت دنیا
// =====================================================================
function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.geometry && !SHARED.has(o.geometry)) o.geometry.dispose();
    if (o.material) {
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      ms.forEach((m) => { if (!SHARED.has(m)) { if (m.map) m.map.dispose(); m.dispose(); } });
    }
  });
}

function skyTexture(top, bottom) {
  const cv = document.createElement('canvas'); cv.width = 4; cv.height = 256;
  const g = cv.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, top); gr.addColorStop(.55, bottom); gr.addColorStop(1, bottom);
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3(), tmpE = new THREE.Euler();
const tmpC = new THREE.Color();
function setInst(im, i, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) {
  tmpP.set(x, y, z); tmpE.set(rx, ry, rz); tmpQ.setFromEuler(tmpE); tmpS.set(sx, sy, sz);
  tmpM.compose(tmpP, tmpQ, tmpS); im.setMatrixAt(i, tmpM);
}

// نقاط تصادفی که به وسایل صحنه نزدیک نباشند
function scatter(n, minR, maxR, avoid, gap = 0) {
  const out = []; let tries = 0;
  while (out.length < n && tries < n * 20) {
    tries++;
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(rand(minR * minR, maxR * maxR));
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (avoid.some((p) => Math.hypot(p[0] - x, p[1] - z) < (p[2] || 6) + gap)) continue;
    out.push([x, z]);
  }
  return out;
}

function buildLevel(L) {
  if (levelGroup) { scene.remove(levelGroup); disposeTree(levelGroup); }
  levelGroup = new THREE.Group(); scene.add(levelGroup);
  npcs = {}; props = {}; items = []; hornets = []; breakables = []; obstacles = []; particles = []; lanterns = []; clouds = [];
  rainPts = null; decoFlies = null;
  const E = S.env = ENV[L.env];

  // آسمان و مه
  sky = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 16), new THREE.MeshBasicMaterial({ map: skyTexture(E.sky[0], E.sky[1]), side: THREE.BackSide, fog: false, depthWrite: false }));
  levelGroup.add(sky);
  scene.fog = new THREE.Fog(E.fog, E.fogNear, E.fogFar);
  hemi.color.set(E.night ? '#6a7cc8' : '#ffffff'); hemi.groundColor.set(E.ground2); hemi.intensity = E.hemi;
  sun.color.set(E.sunColor); sun.intensity = E.sun;

  // زمین با رنگ‌های متنوع
  const geo = new THREE.PlaneGeometry(240, 240, 120, 120); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, cols = [];
  const c1 = new THREE.Color(E.ground), c2 = new THREE.Color(E.ground2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, groundH(x, z));
    const n = (Math.sin(x * .15) * Math.cos(z * .13) + Math.sin(x * .41 + z * .37) * .5) * .5 + .5;
    tmpC.copy(c1).lerp(c2, clamp(n, 0, 1)); cols.push(tmpC.r, tmpC.g, tmpC.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 }));
  ground.receiveShadow = true; levelGroup.add(ground);

  // نقاطی که باید خالی بمانند
  const avoid = [[L.start[0], L.start[1], 6]];
  L.props.forEach((p) => avoid.push([p.at[0], p.at[1], p.type === 'hive' ? 5 : 4]));
  L.npcs.forEach((n) => avoid.push([n.at[0], n.at[1], 3]));
  L.steps.forEach((s) => { if (s.to) avoid.push([s.to[0], s.to[1], 4]); });

  // علف
  {
    const pts = scatter(E.grassCount, 0, CONFIG.worldR + 4, [], 0);
    const im = new THREE.InstancedMesh(new THREE.ConeGeometry(.07, .7, 4), new THREE.MeshStandardMaterial({ roughness: .9 }), pts.length);
    const gc = new THREE.Color(E.grass);
    pts.forEach(([x, z], i) => {
      const s = rand(.6, 1.4);
      setInst(im, i, x, groundH(x, z) + .3 * s, z, s, s, s, rand(0, 6), rand(-.2, .2), rand(-.2, .2));
      im.setColorAt(i, tmpC.copy(gc).offsetHSL(rand(-.03, .03), 0, rand(-.08, .08)));
    });
    levelGroup.add(im);
  }

  // گل‌ها
  addFlowers(scatter(E.flowers, 2, CONFIG.worldR, avoid, -2), E.flowerColors);

  // درخت‌ها
  const treePts = scatter(E.trees, 8, CONFIG.worldR - 2, avoid, 1);
  addTrees(treePts, L.env === 'forest');

  // سنگ‌ها
  {
    const pts = scatter(E.rocks, 5, CONFIG.worldR + 2, avoid, 0);
    const im = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: E.night ? '#59606a' : '#9a958c', roughness: .9, flatShading: true }), pts.length);
    pts.forEach(([x, z], i) => { const s = rand(.3, E.night ? 1.6 : 1.0); setInst(im, i, x, groundH(x, z) + s * .3, z, s * rand(.8, 1.3), s * rand(.6, 1), s, rand(0, 6), rand(0, 1)); if (s > 1.1) obstacles.push({ x, z, r: s }); });
    im.castShadow = true; im.receiveShadow = true; levelGroup.add(im);
  }

  // لبه‌ی دنیا: بوته‌ها یا کوه‌ها
  if (E.edge === 'mountains') {
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2 + rand(-.1, .1), r = rand(78, 95), h = rand(18, 34);
      const m = new THREE.Mesh(new THREE.ConeGeometry(rand(12, 20), h, 7), new THREE.MeshStandardMaterial({ color: E.night ? '#2b3242' : '#7d9a86', flatShading: true, roughness: 1 }));
      m.position.set(Math.cos(a) * r, h / 2 - 2, Math.sin(a) * r); levelGroup.add(m);
      if (!E.night) { const cap = new THREE.Mesh(new THREE.ConeGeometry(4, 5, 7), mat('#ffffff', { flatShading: true })); cap.position.set(m.position.x, h - 4.5, m.position.z); cap.scale.setScalar(h / 30); levelGroup.add(cap); }
    }
  }
  {
    const n = 160, im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ flatShading: true, roughness: .9 }), n);
    const bc = new THREE.Color(E.night ? '#24402c' : E.grass);
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, r = CONFIG.worldR + rand(2, 9), x = Math.cos(a) * r, z = Math.sin(a) * r, s = rand(2, 4);
      setInst(im, i, x, groundH(x, z) + s * .4, z, s, s * .8, s);
      im.setColorAt(i, tmpC.copy(bc).offsetHSL(0, 0, rand(-.12, .02)));
    }
    levelGroup.add(im);
  }

  // ابرها
  if (E.clouds) for (let i = 0; i < 9; i++) {
    const c = new THREE.Group();
    for (let j = 0; j < 5; j++) { const s = new THREE.Mesh(new THREE.SphereGeometry(rand(3, 5), 10, 8), mat('#ffffff', { roughness: 1 })); s.position.set(j * 3 - 6, rand(-1, 1), rand(-2, 2)); c.add(s); }
    c.position.set(rand(-120, 120), rand(40, 55), rand(-120, 120)); levelGroup.add(c); clouds.push(c);
  }
  // ستاره‌ها و کرم‌های شب‌تاب تزئینی
  if (E.night) {
    const sp = []; for (let i = 0; i < 500; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(250); v.y = Math.abs(v.y) + 20; sp.push(v.x, v.y, v.z); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    levelGroup.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 1.2, fog: false })));
  }
  if (E.night || L.env === 'forest') {
    const fp = []; for (let i = 0; i < 160; i++) fp.push(rand(-50, 50), rand(.5, 4), rand(-50, 50));
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
    decoFlies = new THREE.Points(fg, new THREE.PointsMaterial({ color: '#d8ff6a', size: .18, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false }));
    decoFlies.userData.base = fp.slice(); levelGroup.add(decoFlies);
  }

  // باران
  if (E.rain) {
    const rp = []; for (let i = 0; i < 2200; i++) rp.push(rand(-35, 35), rand(0, 30), rand(-35, 35));
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    rainPts = new THREE.Points(rg, new THREE.PointsMaterial({ color: '#cfe3ff', size: .12, transparent: true, opacity: .7, depthWrite: false }));
    levelGroup.add(rainPts);
  }

  // وسایل صحنه و شخصیت‌ها
  L.props.forEach(addProp);
  L.npcs.forEach((n) => {
    const c = makeChar(n.kind, n);
    c.id = n.id; c.home = new THREE.Vector3(n.at[0], 0, n.at[1]); c.wander = !!n.wander; c.trapped = !!n.trapped;
    c.group.position.set(n.at[0], groundH(n.at[0], n.at[1]) + (c.height || 0), n.at[1]);
    c.group.rotation.y = Math.atan2(L.start[0] - n.at[0], L.start[1] - n.at[1]);
    c.wTarget = c.home.clone(); c.blink = rand(1, 4); c.phase = rand(0, 6);
    levelGroup.add(c.group); npcs[n.id] = c;
  });
}

function addFlowers(pts, colors) {
  const n = pts.length; if (!n) return;
  const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(.03, .04, 1, 5), mat('#3f8f2a'), n);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(.28, 10, 6), new THREE.MeshStandardMaterial({ roughness: .55 }), n);
  const cents = new THREE.InstancedMesh(new THREE.SphereGeometry(.11, 8, 6), mat('#ffa000', { roughness: .5 }), n);
  pts.forEach(([x, z], i) => {
    const h = rand(.45, 1.0), y = groundH(x, z), s = rand(.8, 1.35);
    setInst(stems, i, x, y + h / 2, z, 1, h, 1);
    setInst(heads, i, x, y + h, z, s, .28 * s, s);
    setInst(cents, i, x, y + h + .06 * s, z, s, .6 * s, s);
    heads.setColorAt(i, tmpC.set(colors[i % colors.length]));
  });
  levelGroup.add(stems, heads, cents);
}

function addTrees(pts, tall) {
  const n = pts.length; if (!n) return;
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.28, .45, 1, 7), mat('#6b4a2b', { roughness: .9 }), n);
  const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ flatShading: true, roughness: .85 }), n * 3);
  const base = new THREE.Color(S.env.night ? '#2c4a32' : (tall ? '#2f7a3a' : '#4aa046'));
  pts.forEach(([x, z], i) => {
    const s = rand(.9, tall ? 1.8 : 1.4), y = groundH(x, z), th = (tall ? 5 : 3.2) * s;
    setInst(trunks, i, x, y + th / 2, z, s, th, s);
    for (let k = 0; k < 3; k++) {
      const r = (1.5 + k * .2) * s * (tall ? 1.2 : 1);
      setInst(leaves, i * 3 + k, x + rand(-.8, .8) * s, y + th + k * .9 * s - .3, z + rand(-.8, .8) * s, r, r * .85, r, rand(0, 6));
      leaves.setColorAt(i * 3 + k, tmpC.copy(base).offsetHSL(rand(-.03, .03), 0, rand(-.08, .08)));
    }
    obstacles.push({ x, z, r: .7 * s + .3 });
  });
  trunks.castShadow = leaves.castShadow = true; leaves.receiveShadow = true;
  levelGroup.add(trunks, leaves);
}

// ---------- وسایل خاص صحنه ----------
function makeHive(s = 1) {
  const g = new THREE.Group(); const m = mat('#f2b632', { roughness: .55 });
  const rings = [1.6, 2.1, 2.4, 2.45, 2.25, 1.85, 1.2];
  rings.forEach((r, i) => { const t = new THREE.Mesh(new THREE.TorusGeometry(r, .5, 10, 28), m); t.rotation.x = Math.PI / 2; t.position.y = .5 + i * .75; t.castShadow = t.receiveShadow = true; g.add(t); });
  const core = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.2, 5, 20), m); core.position.y = 2.7; g.add(core);
  const top = new THREE.Mesh(new THREE.SphereGeometry(.9, 14, 10), m); top.position.y = 5.6; g.add(top);
  const door = new THREE.Mesh(new THREE.CircleGeometry(.6, 20), mat('#2a1500')); door.position.set(0, 1.5, 2.88); g.add(door);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(.62, .1, 6, 20), mat('#c98b16')); lip.position.copy(door.position); g.add(lip);
  g.scale.setScalar(s); return g;
}
function makeLeafShelter() {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(.12, .18, 3, 6), mat('#4d8a2a')); stem.position.y = 1.5; g.add(stem);
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10), mat('#58b33c', { side: THREE.DoubleSide }));
  leaf.scale.set(2.6, .14, 3.6); leaf.position.set(0, 3.1, .6); leaf.rotation.x = .25; leaf.castShadow = true; g.add(leaf);
  const vein = new THREE.Mesh(new THREE.BoxGeometry(.08, .05, 6.4), mat('#3f8a26')); vein.position.set(0, 3.25, .6); vein.rotation.x = .25; g.add(vein);
  return g;
}
function makeNest() {
  const g = new THREE.Group();
  const c = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.8, 18), mat('#a87a45', { roughness: 1 })); c.position.y = .9; c.castShadow = c.receiveShadow = true; g.add(c);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(.4, 14), mat('#2a1a0a')); hole.position.set(0, .9, 1.25); hole.rotation.x = -.6; g.add(hole);
  return g;
}
function makeSeed() {
  const g = new THREE.Group();
  const s = new THREE.Mesh(new THREE.SphereGeometry(.8, 18, 14), mat('#8a5a2b', { roughness: .5 })); s.scale.set(1, .85, 1.3); s.castShadow = true; g.add(s);
  const st = new THREE.Mesh(new THREE.TorusGeometry(.7, .06, 6, 20), mat('#c79a5a')); st.scale.set(1, 1.3, 1); g.add(st);
  g.userData.lift = .7; return g;
}
function makeBigTree() {
  const g = new THREE.Group(); const bark = mat('#6b4a2b', { roughness: .9 });
  const t = new THREE.Mesh(new THREE.CylinderGeometry(.6, .9, 7, 10), bark); t.position.y = 3.5; t.castShadow = true; g.add(t);
  const b = new THREE.Mesh(new THREE.CylinderGeometry(.18, .3, 3.2, 8), bark); b.rotation.x = Math.PI / 2 - .3; b.position.set(0, 2.6, 1.6); g.add(b);
  const lf = new THREE.Mesh(new THREE.SphereGeometry(.7, 10, 8), mat('#6fcf45')); lf.scale.set(1, .3, 1.4); lf.position.set(0, 3.1, 3.1); g.add(lf);
  for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(new THREE.IcosahedronGeometry(2.4, 1), mat('#3d8a3f', { flatShading: true })); f.position.set(rand(-1.4, 1.4), 7.5 + k * .6, rand(-1.4, 1.4)); f.castShadow = true; g.add(f); }
  return g;
}
function makeHollow() {
  const g = new THREE.Group(); const bark = mat('#5e3f22', { roughness: 1 });
  const t = new THREE.Mesh(new THREE.CylinderGeometry(2, 2.6, 8, 16), bark); t.position.y = 4; t.castShadow = true; g.add(t);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(1.1, 20), mat('#120a04')); hole.scale.y = 1.5; hole.position.set(0, 2, 2.42); hole.rotation.x = -.07; g.add(hole);
  for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(new THREE.IcosahedronGeometry(3.2, 1), mat('#355f33', { flatShading: true })); f.position.set(rand(-2, 2), 9 + k * .7, rand(-2, 2)); g.add(f); }
  return g;
}
function makePond(r) {
  const g = new THREE.Group();
  const w = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshStandardMaterial({ color: '#7a6a3a', roughness: .15, metalness: .2, transparent: true, opacity: .85 }));
  w.rotation.x = -Math.PI / 2; w.position.y = .12; g.add(w); g.userData.water = w;
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; const s = new THREE.Mesh(new THREE.DodecahedronGeometry(rand(.25, .45), 0), mat('#8c8478', { flatShading: true })); s.position.set(Math.cos(a) * r, .15, Math.sin(a) * r); g.add(s); }
  return g;
}
function makeStone() {
  const g = new THREE.Group();
  const s = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4, 0), mat('#8d877d', { flatShading: true, roughness: .9 })); s.position.y = 1; s.castShadow = true; g.add(s);
  const wet = new THREE.Mesh(new THREE.CircleGeometry(2.6, 20), mat('#6b5233', { roughness: .3 })); wet.rotation.x = -Math.PI / 2; wet.position.y = .06; g.add(wet);
  return g;
}
function makeVine() {
  const g = new THREE.Group();
  for (let k = 0; k < 2; k++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(.55, .09, 6, 16), mat('#2f7d32', { roughness: .7 }));
    t.rotation.set(rand(0, 3), rand(0, 3), 0); t.position.y = .7 + k * .3; g.add(t);
  }
  for (let k = 0; k < 4; k++) { const l = new THREE.Mesh(new THREE.SphereGeometry(.18, 8, 6), mat('#4caf50')); l.scale.set(1, .3, 1.6); l.position.set(rand(-.5, .5), rand(.4, 1.2), rand(-.5, .5)); g.add(l); }
  return g;
}
function makeLantern() {
  const g = new THREE.Group();
  const flies = new THREE.Group(); g.add(flies);
  for (let i = 0; i < 10; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(.09, 6, 4), new THREE.MeshBasicMaterial({ color: '#e4ff7a' })); f.userData.a = rand(0, 6); f.userData.r = rand(.4, 1.2); f.userData.h = rand(1, 2.6); flies.add(f); }
  const light = new THREE.PointLight('#d6ff7a', 7, 16, 1.2); light.position.y = 1.8; g.add(light);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(.6, 12, 8), new THREE.MeshBasicMaterial({ color: '#eaff9a', transparent: true, opacity: .25, depthWrite: false })); glow.position.y = 1.8; g.add(glow);
  g.userData.flies = flies; return g;
}
function makeGate() {
  const g = new THREE.Group(); const bark = mat('#6b4a2b');
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.5, .7, 6, 8), bark); p.position.set(s * 3, 3, 0); p.castShadow = true; g.add(p); }
  const arch = new THREE.Mesh(new THREE.TorusGeometry(3, .45, 8, 20, Math.PI), mat('#3f8a3f', { flatShading: true })); arch.position.y = 6; g.add(arch);
  return g;
}
function makeCave() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(4, 0), mat('#4a505a', { flatShading: true })); r.position.set(s * 4.2, 3, -2); r.scale.set(1, 1.5, 1); g.add(r); }
  const top = new THREE.Mesh(new THREE.DodecahedronGeometry(4.5, 0), mat('#555b66', { flatShading: true })); top.position.set(0, 7, -2.5); g.add(top);
  const glow = new THREE.PointLight('#ffb35a', 6, 12, 1.2); glow.position.set(0, 1.5, 0); g.add(glow);
  g.userData.warm = true; return g;
}
function makeWhitePatch() {
  const g = new THREE.Group(); const pts = [];
  for (let i = 0; i < 70; i++) { const a = rand(0, 6.28), r = Math.sqrt(Math.random()) * 6; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
  const n = pts.length;
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(.34, 10, 6), mat('#ffffff', { roughness: .5 }), n);
  const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(.03, .04, 1, 5), mat('#3f8f2a'), n);
  const cents = new THREE.InstancedMesh(new THREE.SphereGeometry(.12, 8, 6), mat('#ffc400'), n);
  pts.forEach(([x, z], i) => { const h = rand(.6, 1.2); setInst(stems, i, x, h / 2, z, 1, h, 1); setInst(heads, i, x, h, z, 1, .28, 1); setInst(cents, i, x, h + .07, z, 1, .6, 1); });
  g.add(stems, heads, cents); return g;
}

function addProp(p) {
  const [x, z] = p.at, y = groundH(x, z); let o;
  switch (p.type) {
    case 'hive': o = makeHive(p.scale || 1); obstacles.push({ x, z, r: 2.6 * (p.scale || 1) }); break;
    case 'leaf': o = makeLeafShelter(); break;
    case 'nest': o = makeNest(); obstacles.push({ x, z, r: 1.6 }); break;
    case 'seed': o = makeSeed(); break;
    case 'tree': o = makeBigTree(); obstacles.push({ x, z, r: 1.1 }); break;
    case 'hollow': o = makeHollow(); obstacles.push({ x, z, r: 2.4 }); break;
    case 'pond': o = makePond(p.r || 3); break;
    case 'stone': o = makeStone(); breakables.push({ obj: o, hp: p.hp || 4, kind: 'stone', onBreak: p.onBreak }); break;
    case 'vine': o = makeVine(); breakables.push({ obj: o, hp: 2, kind: 'vine' }); break;
    case 'lantern': o = makeLantern(); lanterns.push(o); break;
    case 'gate': o = makeGate(); break;
    case 'cave': o = makeCave(); lanterns.push(o); break;
    case 'whitepatch': o = makeWhitePatch(); break;
  }
  o.position.set(x, y + (o.userData.lift || 0), z);
  o.rotation.y = Math.atan2(-x, -z); // رو به مرکز دنیا
  levelGroup.add(o);
  if (p.id) props[p.id] = o;
  return o;
}

// ---------- آیتم‌ها: شهد و شبنم ----------
function makeNectar() {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(.32, 1), new THREE.MeshStandardMaterial({ color: '#ffc21a', emissive: '#ff9d00', emissiveIntensity: .9, roughness: .2, metalness: .3 }));
  g.add(core);
  const halo = new THREE.Mesh(new THREE.SphereGeometry(.55, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffe680', transparent: true, opacity: .22, depthWrite: false }));
  g.add(halo); return g;
}
function makeDew() {
  const g = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color: '#a8e4ff', emissive: '#4fb8ff', emissiveIntensity: .5, transparent: true, opacity: .8, roughness: .05 });
  const b = new THREE.Mesh(new THREE.SphereGeometry(.3, 14, 10), m); g.add(b);
  const t = new THREE.Mesh(new THREE.ConeGeometry(.21, .35, 14), m); t.position.y = .3; g.add(t);
  return g;
}
function spawnItems(kind, n) {
  const avoid = obstacles.map((o) => [o.x, o.z, o.r + 1]);
  avoid.push([P.pos.x, P.pos.z, 5]);
  scatter(n, 4, CONFIG.worldR - 8, avoid).forEach(([x, z]) => {
    const m = kind === 'dew' ? makeDew() : makeNectar();
    const y = groundH(x, z) + 1.5;
    m.position.set(x, y, z); levelGroup.add(m);
    items.push({ mesh: m, kind, base: y, ph: rand(0, 6) });
  });
}

// ---------- ذرات ----------
const partGeo = new THREE.SphereGeometry(.08, 6, 4);
function burst(pos, color, n = 14, speed = 4) {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true });
  for (let i = 0; i < n; i++) {
    const p = new THREE.Mesh(partGeo, m); p.position.copy(pos);
    p.userData.v = new THREE.Vector3(rand(-1, 1), rand(.2, 1.4), rand(-1, 1)).multiplyScalar(speed);
    p.userData.life = rand(.5, .9); levelGroup.add(p); particles.push(p);
  }
}
function fountain(pos) {
  const g = new THREE.Group(); g.position.copy(pos); levelGroup.add(g);
  const pond = makePond(2.2); pond.userData.water.material.color.set('#4fb3ff'); g.add(pond);
  pond.scale.setScalar(.1); g.userData.pond = pond; g.userData.fountain = true; particles.push(g);
}

// =====================================================================
// ورودی: صفحه‌کلید، جوی‌استیک لمسی، کشیدن برای چرخاندن دوربین
// =====================================================================
const keys = new Set();
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');

addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (['Space', 'Enter', 'NumpadEnter'].includes(e.code)) {
    e.preventDefault();
    if (S.dialog) advanceDialog();
    else if (e.code === 'Space') doSting();
  }
  if (e.code === 'KeyJ' && !S.dialog) doSting();
  if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
});
addEventListener('keyup', (e) => keys.delete(e.code));

const joy = { x: 0, y: 0, id: null };
const joyEl = $('joy'), stickEl = $('stick');
joyEl.addEventListener('pointerdown', (e) => { joy.id = e.pointerId; joyEl.setPointerCapture(e.pointerId); joyMove(e); AudioSys.init(); });
joyEl.addEventListener('pointermove', (e) => { if (e.pointerId === joy.id) joyMove(e); });
const joyEnd = (e) => { if (e.pointerId === joy.id) { joy.id = null; joy.x = joy.y = 0; stickEl.style.transform = ''; } };
joyEl.addEventListener('pointerup', joyEnd); joyEl.addEventListener('pointercancel', joyEnd);
function joyMove(e) {
  const r = joyEl.getBoundingClientRect();
  let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  const len = Math.hypot(dx, dy), max = r.width / 2 - 10;
  if (len > max) { dx *= max / len; dy *= max / len; }
  stickEl.style.transform = `translate(${dx}px, ${dy}px)`;
  joy.x = dx / max; joy.y = -dy / max;
}
$('stingBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); AudioSys.init(); if (S.dialog) advanceDialog(); else doSting(); });

// کشیدن انگشت/موس روی صفحه برای چرخاندن دوربین
let drag = null;
renderer.domElement.addEventListener('pointerdown', (e) => { drag = { id: e.pointerId, x: e.clientX }; AudioSys.init(); });
addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  S.camYaw -= (e.clientX - drag.x) * .006; drag.x = e.clientX; S.dragUntil = S.time + 1.2;
});
addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.id) drag = null; });

function readInput() {
  let x = joy.x, y = joy.y;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) y -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
  return { x, y };
}

// =====================================================================
// هاچ: حرکت، نیش، آسیب
// =====================================================================
const fwd = new THREE.Vector3(), right = new THREE.Vector3(), move = new THREE.Vector3();
function updatePlayer(dt) {
  const inp = readInput();
  fwd.set(Math.sin(S.camYaw), 0, Math.cos(S.camYaw));
  right.set(-fwd.z, 0, fwd.x);
  move.set(0, 0, 0).addScaledVector(fwd, inp.y).addScaledVector(right, inp.x);
  const want = move.clone().multiplyScalar(CONFIG.speed);
  P.vel.lerp(want, 1 - Math.exp(-dt * 7));
  if (move.lengthSq() > .01) {
    const h = Math.atan2(move.x, move.z);
    const d = angDiff(h, P.yaw);
    P.yaw += d * Math.min(1, dt * 10);
    P.bank = clamp(-d * .8, -.6, .6);
  } else P.bank *= .9;

  P.pos.addScaledVector(P.vel, dt);
  if (S.env.wind) P.pos.addScaledVector(S.wind, dt);

  // برخورد با موانع و لبه‌ی دنیا
  for (const o of obstacles) {
    const dx = P.pos.x - o.x, dz = P.pos.z - o.z, dd = Math.hypot(dx, dz), min = o.r + .6;
    if (dd < min && dd > .001) { P.pos.x = o.x + dx / dd * min; P.pos.z = o.z + dz / dd * min; }
  }
  const r = Math.hypot(P.pos.x, P.pos.z), R = CONFIG.worldR - 1;
  if (r > R) { P.pos.x *= R / r; P.pos.z *= R / r; }

  const sp = P.vel.length();
  AudioSys.setWing(clamp(sp / CONFIG.speed, 0, 1), true);
}

function placeHutch(dt) {
  const y = groundH(P.pos.x, P.pos.z) + 1.6 + Math.sin(S.time * 3) * .14;
  P.pos.y = y;
  hutch.group.position.copy(P.pos);
  hutch.group.rotation.y = P.yaw;
  const sp = P.vel.length() / CONFIG.speed;
  hutch.inner.rotation.x = sp * .25 + P.lunge * .5;
  hutch.inner.rotation.z = P.bank;
  hutch.inner.position.z = P.lunge * .6;
  P.lunge = Math.max(0, P.lunge - dt * 4);
  hutch.group.visible = S.inv <= 0 || Math.floor(S.time * 14) % 2 === 0;
  animChar(hutch, dt, 1 + sp, isTyping() && S.dialog.speaker === 'hutch');
}

function doSting() {
  if (S.paused || S.dialog || S.stingCd > 0) return;
  AudioSys.init();
  S.stingCd = CONFIG.stingCooldown; P.lunge = 1;
  AudioSys.sfx('sting');
  const f = new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw));
  const tip = P.pos.clone().addScaledVector(f, 1.4);
  burst(tip, '#fff6a0', 6, 2);
  // زنبورهای سرخ
  for (const h of [...hornets]) {
    const dv = h.group.position.clone().sub(P.pos); dv.y = 0; const dd = dv.length();
    if (dd < CONFIG.stingRange && (dd < 1.5 || dv.normalize().dot(f) > .2)) {
      h.hp--; h.stun = .8; h.kb = dv.normalize().multiplyScalar(14);
      AudioSys.sfx('hit'); burst(h.group.position, '#ff5a2a', 10);
      if (h.hp <= 0) killHornet(h, true);
    }
  }
  // پیچک‌ها و سنگ
  for (const b of [...breakables]) {
    const bp = b.obj.position; const dd = d2(P.pos, bp);
    if (dd < CONFIG.stingRange + .8) {
      b.hp--; b.shake = .3; AudioSys.sfx('hit');
      burst(bp.clone().setY(bp.y + 1), b.kind === 'vine' ? '#4caf50' : '#a09a90', 10);
      if (b.hp <= 0) {
        breakables.splice(breakables.indexOf(b), 1);
        levelGroup.remove(b.obj); S.broken++; addPoints(15); AudioSys.sfx('break');
        burst(bp.clone().setY(bp.y + 1), b.kind === 'vine' ? '#2f7d32' : '#8d877d', 24, 6);
        if (b.onBreak === 'spring') { fountain(bp.clone()); AudioSys.sfx('splash'); }
      }
    }
  }
}

function hurt(from) {
  if (S.inv > 0 || S.paused || S.dialog) return;
  S.hearts--; S.inv = 1.6; updateHUD();
  AudioSys.sfx('hurt');
  const fl = $('flash'); fl.style.opacity = 1; setTimeout(() => (fl.style.opacity = 0), 220);
  if (from) { const kb = P.pos.clone().sub(from).setY(0).normalize().multiplyScalar(10); P.vel.copy(kb); }
  if (S.hearts <= 0) gameOver();
}

function addPoints(n) { S.points += n; updateHUD(); }

// =====================================================================
// زنبورهای سرخ (دشمن)
// =====================================================================
function spawnHornet(far = 22) {
  let x, z, tries = 0;
  do { const a = rand(0, 6.28), r = rand(far, far + 14); x = P.pos.x + Math.cos(a) * r; z = P.pos.z + Math.sin(a) * r; tries++; }
  while (Math.hypot(x, z) > CONFIG.worldR - 4 && tries < 30);
  const rr = Math.hypot(x, z); if (rr > CONFIG.worldR - 4) { x *= (CONFIG.worldR - 4) / rr; z *= (CONFIG.worldR - 4) / rr; }
  const h = makeChar('hornet');
  h.group.position.set(x, groundH(x, z) + 2, z);
  h.hp = 2; h.stun = 0; h.kb = new THREE.Vector3(); h.wa = rand(0, 6.28); h.blink = 2; h.phase = rand(0, 6);
  levelGroup.add(h.group); hornets.push(h);
}
function killHornet(h, byPlayer) {
  hornets.splice(hornets.indexOf(h), 1);
  levelGroup.remove(h.group);
  burst(h.group.position, '#ff7a3a', 22, 6);
  if (byPlayer) { addPoints(10); AudioSys.sfx('pop'); }
}
function updateHornets(dt) {
  let near = 99;
  for (const h of hornets) {
    const p = h.group.position;
    const dv = P.pos.clone().sub(p); dv.y = 0; const dd = dv.length(); near = Math.min(near, dd);
    if (h.stun > 0) {
      h.stun -= dt; p.addScaledVector(h.kb, dt); h.kb.multiplyScalar(.9);
    } else if (dd < 20) {
      dv.normalize();
      // کمی حرکت مارپیچ تا قابل پیش‌بینی نباشند
      const side = new THREE.Vector3(-dv.z, 0, dv.x).multiplyScalar(Math.sin(S.time * 3 + h.phase) * .5);
      p.addScaledVector(dv.add(side).normalize(), CONFIG.hornetSpeed * dt);
      h.group.rotation.y = Math.atan2(P.pos.x - p.x, P.pos.z - p.z);
      if (dd < 1.3) hurt(p);
    } else {
      h.wa += rand(-1, 1) * dt; const v = new THREE.Vector3(Math.sin(h.wa), 0, Math.cos(h.wa));
      p.addScaledVector(v, 2.5 * dt); h.group.rotation.y = h.wa;
      if (Math.hypot(p.x, p.z) > CONFIG.worldR - 3) h.wa += Math.PI;
    }
    p.y = groundH(p.x, p.z) + 1.8 + Math.sin(S.time * 4 + h.phase) * .25;
    animChar(h, dt, 2, false);
  }
  AudioSys.setHornet(hornets.length ? clamp(1 - near / 22, 0, 1) : 0);
}

// =====================================================================
// شخصیت‌ها: انیمیشن (بال، پلک، دهان، پاها) و رفتار
// =====================================================================
function animChar(c, dt, flap = 1, talking = false) {
  const t = S.time + (c.phase || 0);
  c.wings.forEach((w) => {
    const s = w.userData.side;
    if (c.bird) w.rotation.z = s * (c.trapped ? Math.sin(t * 20) * .6 : (c.flying ? Math.sin(t * 14) * .9 : .1));
    else w.rotation.z = s * (.25 + Math.sin(t * 55 * Math.min(flap, 2.5)) * .55);
  });
  c.blink = (c.blink ?? 2) - dt;
  const closing = c.blink < .12;
  if (c.blink < 0) c.blink = rand(2, 5);
  c.eyes.forEach((e) => (e.scale.y = closing ? .1 : 1));
  if (c.mouthBase === undefined) c.mouthBase = c.mouth.scale.y;
  c.mouth.scale.y = talking ? c.mouthBase * (1 + Math.abs(Math.sin(S.time * 19)) * 3.5) : c.mouthBase;
  if (c.legs) c.legs.forEach((l, i) => (l.rotation.x = c.moving ? Math.sin(t * 16 + i) * .5 : 0));
  if (c.segs) c.segs.forEach((s, i) => (s.position.y = (s.userData.y0 ?? (s.userData.y0 = s.position.y)) + (c.moving ? Math.abs(Math.sin(t * 8 - i * .8)) * .12 : 0)));
}

function updateNPCs(dt) {
  for (const id in npcs) {
    const c = npcs[id]; if (c.hidden) continue;
    const p = c.group.position;
    const talking = !!S.dialog && S.dialog.speakerChar === c;
    let target = null, speed = 0;
    if (c.follow) {
      const back = new THREE.Vector3(Math.sin(P.yaw), 0, Math.cos(P.yaw)).multiplyScalar(-2.4);
      const dd = d2(p, P.pos);
      if (c.crawl && dd > 9) { target = null; c.lost = true; }
      else { c.lost = false; target = P.pos.clone().add(back); speed = c.crawl ? 5.2 : 8.5; }
    } else if (c.helperOf) {
      const sp = props[c.helperOf].position;
      const away = sp.clone().sub(P.pos).setY(0).normalize();
      target = sp.clone().addScaledVector(away, -1.6).add(new THREE.Vector3(-away.z, 0, away.x).multiplyScalar(1.3)); speed = 6;
    } else if (c.wander && !c.trapped) {
      if (d2(p, c.wTarget) < 1) c.wTarget.set(c.home.x + rand(-7, 7), 0, c.home.z + rand(-7, 7));
      target = c.wTarget; speed = 2.2;
    }
    c.moving = false;
    if (target && !talking) {
      const dv = target.clone().sub(p); dv.y = 0; const dd = dv.length();
      if (dd > .4) { p.addScaledVector(dv.normalize(), Math.min(speed * dt, dd)); c.group.rotation.y = Math.atan2(dv.x, dv.z); c.moving = true; }
    }
    // در گفتگو یا نزدیکی، رو به هاچ
    if ((talking || (!c.moving && d2(p, P.pos) < 6)) && !c.trapped) {
      const a = Math.atan2(P.pos.x - p.x, P.pos.z - p.z);
      c.group.rotation.y += angDiff(a, c.group.rotation.y) * Math.min(1, dt * 5);
    }
    const fly = c.flies && !(c.bird && !c.flying);
    p.y = groundH(p.x, p.z) + (fly ? (c.bird ? 1.6 : c.height) + Math.sin(S.time * 2.5 + c.phase) * .15 : 0);
    if (c.bird) c.flying = !c.trapped && (c.follow || c.moving);
    animChar(c, dt, 1, talking && isTyping());
  }
}

// =====================================================================
// گفتگو با تایپ تدریجی و صدای ویزویز
// =====================================================================
const isTyping = () => !!S.dialog && S.dialog.shown < S.dialog.full.length;
function playDialog(lines) {
  return new Promise((res) => {
    S.dialog = { lines, i: -1, res, shown: 0, full: '', speaker: null, speakerChar: null };
    advanceDialog(true);
  });
}
function advanceDialog(first = false) {
  const D = S.dialog; if (!D) return;
  if (!first && D.shown < D.full.length) { D.shown = D.full.length; return; }
  D.i++;
  if (D.i >= D.lines.length) {
    S.dialog = null; $('dialog').classList.remove('show');
    D.res(); return;
  }
  const [who, text] = D.lines[D.i];
  const sp = SPEAKERS[who] || SPEAKERS.nar;
  D.speaker = who; D.full = text; D.shown = 0;
  D.speakerChar = who === 'hutch' ? hutch : (npcs[who] || Object.values(npcs).find((c) => c.id === who) || null);
  $('dName').textContent = sp.name; $('dPortrait').textContent = sp.icon;
  $('dPortrait').style.background = who === 'nar' ? '#e8dcc0' : '#ffd84a';
  $('dText').textContent = '';
  $('dialog').classList.add('show');
  AudioSys.talk(sp.pitch, Math.min(2.6, text.length * .035));
  if (who === 'bird') AudioSys.sfx('chirp');
}
$('dialog').addEventListener('pointerdown', (e) => { e.stopPropagation(); AudioSys.init(); advanceDialog(); });
function updateDialog(dt) {
  const D = S.dialog; if (!D) return;
  if (D.shown < D.full.length) {
    D.shown = Math.min(D.full.length, D.shown + dt * 38);
    $('dText').textContent = D.full.slice(0, Math.floor(D.shown));
  }
}

// =====================================================================
// موتور مرحله‌ها
// =====================================================================
function waitUntil(pred) { return new Promise((res) => S.waiters.push({ pred, res })); }

async function runLevel(idx) {
  const id = ++S.runId;
  const L = LEVELS[idx];
  for (const st of L.steps) {
    if (id !== S.runId) return;
    await runStep(st, id);
  }
  if (id !== S.runId) return;
  levelComplete();
}

async function runStep(st, id) {
  S.step = st;
  (st.hide || []).forEach((n) => { if (npcs[n]) { npcs[n].hidden = true; npcs[n].group.visible = false; } });
  if (st.release && npcs[st.release]) { npcs[st.release].trapped = false; AudioSys.sfx('chirp'); }
  if (st.follow && npcs[st.follow]) npcs[st.follow].follow = true;
  setObjective(st);
  switch (st.type) {
    case 'dialog':
      await playDialog(st.lines); break;
    case 'talk': {
      const n = npcs[st.npc];
      await waitUntil(() => d2(P.pos, n.group.position) < 3.6);
      if (id !== S.runId) return;
      P.vel.set(0, 0, 0);
      await playDialog(st.lines); break;
    }
    case 'collect':
      S.collected = 0; spawnItems(st.kind || 'nectar', st.count);
      await waitUntil(() => S.collected >= st.count); break;
    case 'reach':
      await waitUntil(() => d2(P.pos, st.to) < (st.r || 3)); break;
    case 'escort': {
      const n = npcs[st.npc]; n.follow = true;
      await waitUntil(() => d2(n.group.position, st.to) < (st.r || 3));
      n.follow = false; n.home.copy(n.group.position); break;
    }
    case 'push': {
      if (st.helper && npcs[st.helper]) npcs[st.helper].helperOf = st.obj;
      await waitUntil(() => d2(props[st.obj].position, st.to) < (st.r || 2.5));
      if (st.helper && npcs[st.helper]) { npcs[st.helper].helperOf = null; npcs[st.helper].home.copy(npcs[st.helper].group.position); }
      break;
    }
    case 'break':
      S.broken = 0; await waitUntil(() => S.broken >= st.count); break;
    case 'survive':
      S.surviveT = st.time; S.surviveMax = st.max || 4; S.spawnT = 0;
      await waitUntil(() => S.surviveT <= 0);
      S.surviveMax = 0;
      [...hornets].forEach((h) => killHornet(h, false));
      break;
  }
  if (id !== S.runId) return;
  if (st.follow && npcs[st.follow]) npcs[st.follow].follow = false;
  if (st.type !== 'dialog') { addPoints(20); AudioSys.sfx('step'); }
}

function stepTarget() {
  const st = S.step; if (!st || S.paused) return null;
  switch (st.type) {
    case 'talk': return npcs[st.npc]?.group.position;
    case 'collect': {
      let best = null, bd = 1e9;
      for (const it of items) { const dd = d2(P.pos, it.mesh.position); if (dd < bd) { bd = dd; best = it.mesh.position; } }
      return best;
    }
    case 'reach': return new THREE.Vector3(st.to[0], groundH(st.to[0], st.to[1]), st.to[1]);
    case 'escort': {
      const n = npcs[st.npc];
      return (d2(P.pos, n.group.position) > 7) ? n.group.position : new THREE.Vector3(st.to[0], groundH(st.to[0], st.to[1]), st.to[1]);
    }
    case 'push': {
      const s = props[st.obj].position;
      return d2(P.pos, s) > 5 ? s : new THREE.Vector3(st.to[0], groundH(st.to[0], st.to[1]), st.to[1]);
    }
    case 'break': {
      let best = null, bd = 1e9;
      for (const b of breakables) { const dd = d2(P.pos, b.obj.position); if (dd < bd) { bd = dd; best = b.obj.position; } }
      return best;
    }
  }
  return null;
}

function updateStep(dt) {
  const st = S.step; if (!st) return;
  // هل دادن دانه
  if (st.type === 'push') {
    const s = props[st.obj];
    const dv = s.position.clone().sub(P.pos); dv.y = 0; const dd = dv.length();
    if (dd < 2.1 && dd > .01) {
      dv.normalize(); s.position.addScaledVector(dv, 3.6 * dt);
      s.position.y = groundH(s.position.x, s.position.z) + .7;
      s.rotation.x += 3 * dt; s.rotation.y = Math.atan2(dv.x, dv.z);
      const R = CONFIG.worldR - 3, rr = Math.hypot(s.position.x, s.position.z);
      if (rr > R) { s.position.x *= R / rr; s.position.z *= R / rr; }
    }
  }
  if (st.type === 'survive') {
    S.surviveT -= dt; S.spawnT -= dt;
    if (hornets.length < S.surviveMax && S.spawnT <= 0) { spawnHornet(18); S.spawnT = 2.2; }
    $('objective').textContent = `${st.hint} (${fa(Math.ceil(Math.max(0, S.surviveT)))} ثانیه)`;
  }
  if (st.type === 'escort') {
    const n = npcs[st.npc];
    $('objective').textContent = n.lost ? 'آرام‌تر! کرم کوچولو جا ماند؛ برگرد پیشش' : st.hint;
  }
}

function setObjective(st) {
  const el = $('objective');
  if (st.type === 'dialog') { el.style.visibility = 'hidden'; return; }
  el.style.visibility = 'visible';
  let t = st.hint || '';
  if (st.type === 'collect') t += ` (${fa(S.collected || 0)}/${fa(st.count)})`;
  if (st.type === 'break') t += ` (${fa(S.broken || 0)}/${fa(st.count)})`;
  el.textContent = t;
}

// =====================================================================
// به‌روزرسانی آیتم‌ها، شکستنی‌ها، محیط
// =====================================================================
function updateItems(dt) {
  for (const it of [...items]) {
    it.mesh.rotation.y += dt * 2;
    it.mesh.position.y = it.base + Math.sin(S.time * 3 + it.ph) * .2;
    if (it.mesh.position.distanceTo(P.pos) < 1.8) {
      items.splice(items.indexOf(it), 1); levelGroup.remove(it.mesh);
      S.collected++; addPoints(5);
      AudioSys.sfx(it.kind === 'dew' ? 'dew' : 'collect');
      burst(it.mesh.position, it.kind === 'dew' ? '#9fe0ff' : '#ffd23f', 12, 3);
      if (S.step) setObjective(S.step);
    }
  }
  for (const b of breakables) {
    if (b.shake > 0) { b.shake -= dt; b.obj.rotation.z = Math.sin(S.time * 60) * .12 * (b.shake / .3); }
  }
  if (S.step?.type === 'break') setObjective(S.step);
}

function updateEnv(dt) {
  const E = S.env;
  // باد با تندبادهای متغیر
  if (E.wind) {
    const a = S.time * .15, strength = 2.2 + Math.max(0, Math.sin(S.time * .6)) * 3.5;
    S.wind.set(Math.cos(a), 0, Math.sin(a)).multiplyScalar(strength);
    AudioSys.setWind(strength / 6);
  } else AudioSys.setWind(0);
  // باران و رعد
  if (rainPts) {
    const pa = rainPts.geometry.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      let y = pa.getY(i) - 32 * dt;
      if (y < 0) { y = 30; pa.setX(i, P.pos.x + rand(-35, 35)); pa.setZ(i, P.pos.z + rand(-35, 35)); }
      pa.setY(i, y);
    }
    pa.needsUpdate = true;
    AudioSys.setRain(1);
    S.thunderT -= dt;
    if (S.thunderT <= 0) {
      S.thunderT = rand(7, 14);
      const l = $('lightning'); l.style.transition = 'none'; l.style.opacity = .8;
      requestAnimationFrame(() => { l.style.transition = 'opacity .6s'; l.style.opacity = 0; });
      setTimeout(() => AudioSys.sfx('thunder'), rand(200, 900));
    }
  } else AudioSys.setRain(0);
  // سرما در شب
  const cb = $('coldBar');
  if (E.cold && !S.paused && !S.dialog) {
    cb.style.display = 'block';
    const warm = lanterns.some((l) => d2(P.pos, l.position) < 7);
    S.cold = clamp(S.cold + (warm ? -35 : 6.5) * dt, 0, 100);
    $('coldFill').style.width = S.cold + '%';
    if (S.cold >= 100) { S.cold = 45; hurt(null); }
  } else if (!E.cold) cb.style.display = 'none';
  // انیمیشن نورهای شب‌تاب
  lanterns.forEach((l) => {
    const f = l.userData.flies; if (!f) return;
    f.children.forEach((m) => { const a = m.userData.a + S.time * 1.5; m.position.set(Math.cos(a) * m.userData.r, m.userData.h + Math.sin(S.time * 3 + m.userData.a) * .3, Math.sin(a) * m.userData.r); });
  });
  if (decoFlies) {
    const pa = decoFlies.geometry.attributes.position, b = decoFlies.userData.base;
    for (let i = 0; i < pa.count; i++) { pa.setY(i, b[i * 3 + 1] + Math.sin(S.time * 1.5 + i) * .5); pa.setX(i, b[i * 3] + Math.sin(S.time * .7 + i * 2) * .8); }
    pa.needsUpdate = true;
  }
  clouds.forEach((c) => { c.position.x += dt * 1.5; if (c.position.x > 140) c.position.x = -140; });
  // ذرات و فواره
  for (const p of [...particles]) {
    if (p.userData.fountain) {
      const pd = p.userData.pond; if (pd.scale.x < 1) pd.scale.setScalar(Math.min(1, pd.scale.x + dt * .6));
      if (Math.random() < .5) burst(p.position.clone().setY(p.position.y + .3), '#8fd3ff', 1, 3);
      continue;
    }
    p.userData.life -= dt;
    p.userData.v.y -= 9 * dt;
    p.position.addScaledVector(p.userData.v, dt);
    p.material.opacity = clamp(p.userData.life * 2, 0, 1);
    if (p.userData.life <= 0) { levelGroup.remove(p); particles.splice(particles.indexOf(p), 1); }
  }
  // نور خورشید و سایه به دنبال هاچ
  sun.position.set(P.pos.x + 25, P.pos.y + 45, P.pos.z + 18);
  sun.target.position.copy(P.pos);
  if (sky) sky.position.copy(camera.position);
}

function updateMarkers(dt) {
  const t = stepTarget();
  const st = S.step;
  arrow.visible = !!t && !S.dialog;
  if (t) {
    arrow.position.set(P.pos.x, P.pos.y + 2.1, P.pos.z);
    arrow.lookAt(t.x, P.pos.y + 2.1, t.z);
    arrow.children[0].material.opacity = .6 + Math.sin(S.time * 6) * .3;
  }
  const showRing = t && st && ['reach', 'escort', 'push'].includes(st.type) && (st.type === 'reach' || d2(P.pos, t) < 60);
  targetRing.visible = !!showRing && !S.dialog;
  if (showRing) {
    const to = st.to;
    targetRing.position.set(to[0], groundH(to[0], to[1]), to[1]);
    targetRing.rotation.y += dt;
  }
  talkMark.visible = !!(st && st.type === 'talk' && !S.dialog && npcs[st.npc]);
  if (talkMark.visible) {
    const n = npcs[st.npc].group;
    talkMark.position.set(n.position.x, n.position.y + 2.4 * n.scale.y + Math.sin(S.time * 4) * .15, n.position.z);
    talkMark.rotation.y += dt * 2;
  }
}

// ---------- دوربین سوم‌شخص ----------
function updateCamera(dt) {
  const sp = P.vel.length();
  if (sp > 1.5 && S.time > S.dragUntil && !S.paused && !S.dialog) {
    const h = Math.atan2(P.vel.x, P.vel.z);
    const d = angDiff(h, S.camYaw);
    // اگر هاچ برعکس دوربین پرواز کند، دوربین دور خودش نمی‌چرخد
    if (Math.abs(d) < 1.9) S.camYaw += d * Math.min(1, dt * 1.4 * (sp / CONFIG.speed));
  }
  let dist = 7.5, hgt = 3.4;
  if (S.dialog) { dist = 5.5; hgt = 2.4; }
  const f = new THREE.Vector3(Math.sin(S.camYaw), 0, Math.cos(S.camYaw));
  const desired = P.pos.clone().addScaledVector(f, -dist); desired.y = Math.max(P.pos.y + hgt, groundH(desired.x, desired.z) + 1);
  camera.position.lerp(desired, 1 - Math.exp(-dt * 5));
  const look = P.pos.clone().addScaledVector(f, 2); look.y += .8;
  camera.lookAt(look);
}

// =====================================================================
// رابط کاربری: HUD، منو، شروع/پایان فصل
// =====================================================================
function updateHUD() {
  $('hearts').textContent = '❤️'.repeat(Math.max(0, S.hearts)) + '🤍'.repeat(Math.max(0, CONFIG.maxHearts - S.hearts));
  $('points').textContent = fa(S.points);
}
function showOverlay(title, html, buttons) {
  $('ovTitle').textContent = title; $('ovText').innerHTML = html;
  const box = $('ovBtns'); box.innerHTML = '';
  buttons.forEach((b) => {
    const el = document.createElement('button'); el.textContent = b.label; if (b.cls) el.className = b.cls;
    el.addEventListener('click', () => { AudioSys.init(); b.fn(); }); box.appendChild(el);
  });
  $('overlay').classList.add('show'); S.paused = true;
}
function hideOverlay() { $('overlay').classList.remove('show'); }

function showMenu() {
  S.runId++; S.waiters = []; S.dialog = null; $('dialog').classList.remove('show');
  const btns = [{ label: unlocked > 1 ? '▶ ادامه‌ی داستان' : '▶ شروع داستان', fn: () => openLevel(Math.min(unlocked, LEVELS.length) - 1) }];
  LEVELS.forEach((L, i) => btns.push({ label: `${fa(L.ch)}. ${L.name}`, cls: 'sec' + (i < unlocked ? '' : ' lock'), fn: () => openLevel(i) }));
  showOverlay('هاچ زنبور عسل: سفر زنبور کوچک',
    'هاچ در روز حمله به کندو از مادرش جدا شده است. با او در ۱۰ فصل سفر کن، به دوستانش کمک کن و مادرش را پیدا کن.<br>' +
    '<span class="small">حرکت: W A S D یا جهت‌ها | نیش: Space یا J | ادامه‌ی گفتگو: Enter<br>موبایل: جوی‌استیک، دکمه‌ی نیش، کشیدن انگشت روی صفحه برای چرخاندن دوربین</span>', btns);
}

function openLevel(i) {
  S.level = i;
  const L = LEVELS[i];
  S.runId++; S.waiters = []; S.dialog = null; S.step = null; $('dialog').classList.remove('show');
  buildLevel(L);
  P.pos.set(L.start[0], 0, L.start[1]); P.vel.set(0, 0, 0);
  P.yaw = Math.atan2(-L.start[0], -L.start[1]); S.camYaw = P.yaw;
  if (Math.hypot(L.start[0], L.start[1]) < 1) { P.yaw = Math.PI; S.camYaw = Math.PI; }
  placeHutch(0);
  camera.position.copy(P.pos).add(new THREE.Vector3(-Math.sin(S.camYaw) * 8, 4, -Math.cos(S.camYaw) * 8));
  S.hearts = CONFIG.maxHearts; S.inv = 0; S.cold = 0; S.surviveMax = 0; updateHUD();
  for (let k = 0; k < L.hornets; k++) spawnHornet(25);
  $('chapter').textContent = `فصل ${fa(L.ch)}: ${L.name}`;
  $('objective').style.visibility = 'hidden';
  AudioSys.setMood(S.env.mood);
  showOverlay(`فصل ${fa(L.ch)} | ${L.name}`, L.intro, [{ label: '🐝 پرواز!', fn: () => { hideOverlay(); S.paused = false; runLevel(i); } }, { label: 'منو', cls: 'sec', fn: showMenu }]);
}

function levelComplete() {
  addPoints(100); AudioSys.sfx('win');
  S.step = null;
  const next = S.level + 1;
  if (next >= LEVELS.length) { finale(); return; }
  unlocked = Math.max(unlocked, next + 1);
  try { localStorage.setItem('hutch3d_unlocked', unlocked); } catch (e) { /* */ }
  showOverlay(`🌼 فصل ${fa(LEVELS[S.level].ch)} تمام شد!`, `امتیاز تو: <b>${fa(S.points)}</b><br>فصل بعد: «${LEVELS[next].name}»`,
    [{ label: 'فصل بعد ▶', fn: () => openLevel(next) }, { label: 'منو', cls: 'sec', fn: showMenu }]);
}
function finale() {
  AudioSys.setMood('finale');
  unlocked = LEVELS.length; try { localStorage.setItem('hutch3d_unlocked', unlocked); } catch (e) { /* */ }
  showOverlay('💛 پایان: خانه‌ای از جنس مهربانی',
    `هاچ مادرش را پیدا کرد. از آن روز، هر وقت زنبور کوچکی راهش را گم می‌کرد، هاچ سفر خودش را به یاد می‌آورد و به کمکش پرواز می‌کرد.<br><br>امتیاز نهایی: <b>${fa(S.points)}</b>`,
    [{ label: 'دوباره از اول', fn: () => { S.points = 0; openLevel(0); } }, { label: 'منو', cls: 'sec', fn: showMenu }]);
}
function gameOver() {
  AudioSys.sfx('lose');
  S.runId++; S.waiters = [];
  showOverlay('اوه! هاچ خسته شد 😢', 'نگران نباش؛ هیچ طوفانی همیشگی نیست. دوباره امتحان کن!',
    [{ label: '↻ دوباره', fn: () => openLevel(S.level) }, { label: 'منو', cls: 'sec', fn: showMenu }]);
}
function togglePause() {
  if ($('overlay').classList.contains('show')) {
    if (S.pausedByUser) { S.pausedByUser = false; hideOverlay(); S.paused = false; }
    return;
  }
  S.pausedByUser = true;
  showOverlay('⏸ توقف', 'بازی متوقف شد.', [
    { label: 'ادامه', fn: () => { S.pausedByUser = false; hideOverlay(); S.paused = false; } },
    { label: 'شروع دوباره‌ی فصل', cls: 'sec', fn: () => { S.pausedByUser = false; openLevel(S.level); } },
    { label: 'منو', cls: 'sec', fn: () => { S.pausedByUser = false; showMenu(); } },
  ]);
}
$('pauseBtn').addEventListener('click', togglePause);
$('muteBtn').addEventListener('click', () => { AudioSys.init(); $('muteBtn').textContent = AudioSys.toggleMute() ? '🔇' : '🔊'; });

// =====================================================================
// حلقه‌ی اصلی
// =====================================================================
const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), .05);
  S.time += dt;
  const active = !S.paused && !S.dialog;
  if (active) {
    updatePlayer(dt);
    updateHornets(dt);
    updateItems(dt);
    updateStep(dt);
    S.stingCd = Math.max(0, S.stingCd - dt);
    S.inv = Math.max(0, S.inv - dt);
    // بررسی شرط‌های انتظار مرحله
    for (const w of [...S.waiters]) if (w.pred()) { S.waiters.splice(S.waiters.indexOf(w), 1); w.res(); }
  } else {
    P.vel.multiplyScalar(.85);
    AudioSys.setWing(.1, !!S.dialog || !$('overlay').classList.contains('show'));
    if (!active) AudioSys.setHornet(0);
  }
  $('cool').style.height = (S.stingCd / CONFIG.stingCooldown * 100) + '%';
  placeHutch(dt);
  updateNPCs(dt);
  updateDialog(dt);
  updateEnv(dt);
  updateMarkers(dt);
  updateCamera(dt);
  renderer.render(scene, camera);
}

// شروع
openLevelPreview();
function openLevelPreview() {
  buildLevel(LEVELS[0]);
  P.pos.set(0, 0, 8); P.yaw = Math.PI; S.camYaw = Math.PI;
  AudioSys.setMood('happy');
  showMenu();
  loop();
}

// ابزار اشکال‌زدایی در کنسول مرورگر
window.__hutch = { S, P, openLevel, LEVELS, npcs: () => npcs, props: () => props, stepTarget, items: () => items, breakables: () => breakables };
