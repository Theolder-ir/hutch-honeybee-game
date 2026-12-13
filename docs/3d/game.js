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

// تصاویر کاراکترها (هم‌شکل با بازی دوبعدی) برای کادر گفتگو و منو
const PORTRAIT = { hutch: 'hutch', mother: 'mother', guard: 'guard', ant: 'ant', cat: 'caterpillar', bird: 'bird', beetle: 'beetle', beetle2: 'beetle2', bee: 'workerbee', old: 'oldbee', leader: 'leader' };
const img = (k) => `assets/${k}.png`;
Object.values(PORTRAIT).forEach((k) => { const i = new Image(); i.src = img(k); }); // پیش‌بارگذاری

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
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false });
// کیفیت پویا: اگر گوشی کند باشد، وضوح خودکار پایین می‌آید تا بازی روان بماند
const PERF = { maxPR: Math.min(window.devicePixelRatio, 2), pr: Math.min(window.devicePixelRatio, 1.5), acc: 0, frames: 0, low: false };
renderer.setPixelRatio(PERF.pr);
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
Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 120 });
sun.shadow.bias = -.0004; sun.shadow.normalBias = .03;
// یکنواخت مشترک زمان برای تکان خوردن علف، گل و برگ‌ها در باد
const WIND = { uTime: { value: 0 }, uStrength: { value: .12 } };
function addSway(material, amount = 1, useUvY = true) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = WIND.uTime; sh.uniforms.uStrength = WIND.uStrength;
    sh.vertexShader = 'uniform float uTime; uniform float uStrength;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 ip = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
      #else
        vec2 ip = vec2(0.0);
      #endif
      float hgt = ${useUvY ? 'uv.y' : 'clamp(position.y, 0.0, 1.0)'};
      float w = sin(uTime * 1.7 + ip.x * .21 + ip.y * .17) + .45 * sin(uTime * 3.1 + ip.x * .5);
      transformed.x += w * uStrength * ${amount.toFixed(2)} * hgt * hgt;
      transformed.z += .5 * w * uStrength * ${amount.toFixed(2)} * hgt * hgt;`);
  };
  material.customProgramCacheKey = () => 'sway' + amount + useUvY;
  return material;
}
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
  partLife.fill(0); for (let i = 0; i < PART_N; i++) partPos[i * 3 + 1] = -999;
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
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, map: groundDetail(L.env === 'forest' ? 'forest' : (E.night || L.env === 'dry' || L.env === 'dusty') ? 'rocky' : 'grass') }));
  ground.receiveShadow = true; levelGroup.add(ground);

  // نقاطی که باید خالی بمانند
  const avoid = [[L.start[0], L.start[1], 6]];
  L.props.forEach((p) => avoid.push([p.at[0], p.at[1], p.type === 'hive' ? 5 : 4]));
  L.npcs.forEach((n) => avoid.push([n.at[0], n.at[1], 3]));
  L.steps.forEach((s) => { if (s.to) avoid.push([s.to[0], s.to[1], 4]); });

  // علف: دسته‌های تیغه‌ای که در باد تکان می‌خورند
  {
    const n = Math.round(E.grassCount * (PERF.low ? 1.2 : 2.2));
    const pts = scatter(n, 0, CONFIG.worldR + 4, [], 0);
    const gm = addSway(new THREE.MeshStandardMaterial({ roughness: .85, side: THREE.DoubleSide, vertexColors: true }), 1.3);
    const im = new THREE.InstancedMesh(GRASS_GEO, gm, pts.length);
    const gc = new THREE.Color(E.grass);
    pts.forEach(([x, z], i) => {
      const s = rand(.7, 1.5);
      setInst(im, i, x, groundH(x, z) - .05, z, s, s * rand(.8, 1.3), s, rand(0, 6));
      im.setColorAt(i, tmpC.copy(gc).offsetHSL(rand(-.03, .03), rand(-.05, .05), rand(-.09, .07)));
    });
    im.receiveShadow = true; levelGroup.add(im);
  }

  // گل‌ها
  addFlowers(scatter(E.flowers, 2, CONFIG.worldR, avoid, -2), E.flowerColors);

  // درخت‌ها
  const treePts = scatter(E.trees, 8, CONFIG.worldR - 2, avoid, 1);
  addTrees(treePts, L.env === 'forest');
  if (L.env === 'forest' || L.env === 'storm') addForestFloor(avoid, L.env === 'forest');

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

  // ابرها: یک InstancedMesh که آرام می‌چرخد (بدون هزینه‌ی هر فریم)
  if (E.clouds) {
    const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#dfe9f5', emissiveIntensity: .35, fog: false }), 12 * 6);
    let k = 0;
    for (let i = 0; i < 12; i++) {
      const a = rand(0, 6.28), r = rand(90, 170), cx = Math.cos(a) * r, cz = Math.sin(a) * r, cy = rand(45, 65);
      for (let j = 0; j < 6; j++) { const sc = rand(4, 8); setInst(im, k++, cx + (j - 2.5) * 5 + rand(-1, 1), cy + rand(-1.5, 1.5), cz + rand(-3, 3), sc * 1.3, sc * .7, sc); }
    }
    levelGroup.add(im); clouds.push(im);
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
    decoFlies = new THREE.Points(fg, new THREE.PointsMaterial({ color: E.night ? '#d8ff6a' : '#fff4c0', size: E.night ? .18 : .1, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false }));
    decoFlies.userData.base = fp.slice(); levelGroup.add(decoFlies);
  }

  // باران: خط‌های مورب، هندسه‌ی ثابت که فقط جابه‌جا می‌شود (بدون محاسبه‌ی هر قطره در هر فریم)
  if (E.rain) {
    const rp = [];
    for (let i = 0; i < 1800; i++) { const x = rand(-30, 30), y = rand(0, 28), z = rand(-30, 30); rp.push(x, y, z, x + .12, y - .9, z + .05); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    const rm = new THREE.LineBasicMaterial({ color: '#cfe0f5', transparent: true, opacity: .45, depthWrite: false });
    rainPts = new THREE.Group();
    const a1 = new THREE.LineSegments(rg, rm), a2 = new THREE.LineSegments(rg, rm); a2.position.y = 28;
    a1.frustumCulled = a2.frustumCulled = false;
    rainPts.add(a1, a2); levelGroup.add(rainPts);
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

// ---------- منابع مشترک طبیعت (یک بار ساخته می‌شوند) ----------
function canvasTex(w, h, draw, repeat) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  SHARED.add(t); return t;
}
const BARK = canvasTex(64, 256, (g, w, h) => {
  g.fillStyle = '#7a5a3c'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(${30 + Math.random() * 30},${20 + Math.random() * 20},10,${.25 + Math.random() * .4})`; const x = Math.random() * w; g.fillRect(x, 0, 1 + Math.random() * 3, h); }
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,240,210,${Math.random() * .12})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 4 + Math.random() * 10); }
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(80,120,50,${Math.random() * .35})`; g.fillRect(Math.random() * w, h * .7 + Math.random() * h * .3, 4, 6); }
}, [2, 3]);
const groundTexCache = {};
function groundDetail(kind) {
  if (groundTexCache[kind]) return groundTexCache[kind];
  groundTexCache[kind] = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const v = 150 + Math.random() * 105; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    if (kind === 'forest') {
      // برگ‌های خشک روی زمین جنگل
      for (let i = 0; i < 260; i++) {
        g.save(); g.translate(Math.random() * w, Math.random() * h); g.rotate(Math.random() * 6.28);
        const c = [[200, 140, 70], [170, 110, 50], [120, 140, 60], [150, 90, 50]][i % 4];
        g.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},.75)`; g.beginPath(); g.ellipse(0, 0, 3 + Math.random() * 4, 1.5 + Math.random() * 2, 0, 0, 6.28); g.fill(); g.restore();
      }
    }
    if (kind === 'rocky') for (let i = 0; i < 160; i++) { const v = 110 + Math.random() * 120; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 0, 6.28); g.fill(); }
  }, [36, 36]);
  return groundTexCache[kind];
}
// دسته‌ی علف: ۵ تیغه‌ی باریک و خمیده در یک هندسه (uv.y = ارتفاع برای باد)
const GRASS_GEO = (() => {
  const pos = [], uv = [], col = [], idx = []; let v = 0;
  for (let b = 0; b < 5; b++) {
    const a = b / 5 * Math.PI * 2 + Math.random(), r = Math.random() * .12, h = .45 + Math.random() * .45, lean = .15 + Math.random() * .2;
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r, dx = Math.cos(a + 1.57) * .035, dz = Math.sin(a + 1.57) * .035;
    for (let k = 0; k <= 3; k++) {
      const t = k / 3, wdt = 1 - t * .92, off = lean * t * t;
      for (const sd of [-1, 1]) {
        pos.push(bx + dx * sd * wdt + Math.cos(a) * off, h * t, bz + dz * sd * wdt + Math.sin(a) * off);
        uv.push(sd < 0 ? 0 : 1, t); const sh = .55 + t * .55; col.push(sh, sh, sh);
      }
      if (k < 3) { const q = v + k * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
    v += 8;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  SHARED.add(g); return g;
})();
// تاج درخت ناهموار و طبیعی (چند نوع)
const CANOPY = [0, 1, 2].map((seed) => {
  const g = new THREE.IcosahedronGeometry(1, 2); const p = g.attributes.position;
  const nrm = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    nrm.setXYZ(i, x, y, z); // نرمال نرم (کروی) تا تاج درخت صاف و طبیعی سایه بخورد
    const n = 1 + .16 * Math.sin(x * 5 + seed * 3) * Math.cos(z * 4.3 + seed) + .1 * Math.sin(y * 7 + x * 3 + seed * 2) + (Math.random() - .5) * .06;
    p.setXYZ(i, x * n, y * n * .85, z * n);
  }
  SHARED.add(g); return g;
});
const LEAF_TEX = canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 420; i++) { const v = 150 + Math.random() * 105; g.fillStyle = `rgba(${v},${v},${v},.8)`; g.save(); g.translate(Math.random() * w, Math.random() * h); g.rotate(Math.random() * 6.28); g.beginPath(); g.ellipse(0, 0, 5, 2.2, 0, 0, 6.28); g.fill(); g.restore(); }
}, [3, 3]);

function addTrees(pts, tall) {
  const n = pts.length; if (!n) return;
  const trunkGeo = new THREE.CylinderGeometry(.22, .42, 1, 10, 4);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ map: BARK, roughness: .95, color: S.env.night ? '#6f7a88' : '#ffffff' }), n);
  const roots = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 9, 1, true), new THREE.MeshStandardMaterial({ map: BARK, roughness: .95, side: THREE.DoubleSide }), n);
  const per = 4;
  const leafMat = addSway(new THREE.MeshStandardMaterial({ roughness: .8, map: LEAF_TEX }), .9, false);
  const leaves = CANOPY.map((g) => new THREE.InstancedMesh(g, leafMat, n * per));
  const counts = [0, 0, 0];
  const base = new THREE.Color(S.env.night ? '#2c4a32' : (tall ? '#2e6b33' : '#4a9a44'));
  pts.forEach(([x, z], i) => {
    const s = rand(.9, tall ? 1.7 : 1.35), y = groundH(x, z), th = (tall ? rand(9, 15) : rand(3, 4.2)) * s * (tall ? .75 : 1);
    setInst(trunks, i, x, y + th / 2, z, s * (tall ? 1.6 : 1), th, s * (tall ? 1.6 : 1), rand(0, 6), rand(-.03, .03), rand(-.03, .03));
    setInst(roots, i, x, y + .35 * s, z, s * (tall ? 1.3 : .8), .8 * s, s * (tall ? 1.3 : .8), rand(0, 6));
    for (let k = 0; k < per; k++) {
      const v = (i + k) % 3, im = leaves[v], j = counts[v]++;
      const r = (tall ? rand(2.2, 3.4) : rand(1.3, 1.9)) * s;
      const ang = k / per * 6.28 + rand(-.4, .4), off = k === 0 ? 0 : r * .55;
      setInst(im, j, x + Math.cos(ang) * off, y + th + (k === 0 ? r * .35 : rand(-.4, .2) * r), z + Math.sin(ang) * off, r, r * rand(.75, .95), r, rand(0, 6));
      im.setColorAt(j, tmpC.copy(base).offsetHSL(rand(-.04, .03), rand(-.05, .05), rand(-.08, .08)));
    }
    obstacles.push({ x, z, r: (tall ? .55 : .4) * s + .3 });
  });
  leaves.forEach((im, v) => { im.count = counts[v]; im.castShadow = true; im.receiveShadow = true; levelGroup.add(im); });
  trunks.castShadow = true; trunks.receiveShadow = true; roots.receiveShadow = true;
  levelGroup.add(trunks, roots);
}

// ---------- کف جنگل: سرخس، قارچ، تنه‌ی افتاده، پرتوهای نور ----------
const FERN_TEX = canvasTex(128, 256, (g, w, h) => {
  g.clearRect(0, 0, w, h); g.strokeStyle = '#ffffff'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 6); g.stroke();
  g.fillStyle = '#ffffff';
  for (let y = h - 14; y > 10; y -= 11) {
    const L = (1 - Math.abs((y / h) - .55) * 1.5) * w * .44;
    for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(w / 2 + sd * L / 2, y, L / 2, 4.5, sd * -.25, 0, 6.28); g.fill(); }
  }
});
const FERN_GEO = (() => {
  // سه برگ قوس‌دار چرخیده دور مرکز
  const geos = [];
  for (let k = 0; k < 4; k++) {
    const g = new THREE.PlaneGeometry(.7, 1.6, 1, 5); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + .8) / 1.6; p.setXYZ(i, p.getX(i), t * 1.1, t * t * .9); }
    g.rotateY(k / 4 * Math.PI * 2 + .3); geos.push(g);
  }
  const pos = [], uv = [], idx = []; let off = 0;
  geos.forEach((g) => { pos.push(...g.attributes.position.array); uv.push(...g.attributes.uv.array); g.index.array.forEach((v) => idx.push(v + off)); off += g.attributes.position.count; });
  const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); m.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); m.setIndex(idx); m.computeVertexNormals();
  SHARED.add(m); return m;
})();
const RAY_TEX = canvasTex(32, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,250,210,0)'); gr.addColorStop(.25, 'rgba(255,248,200,.55)'); gr.addColorStop(1, 'rgba(255,248,200,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const gx = g.createLinearGradient(0, 0, w, 0); gx.addColorStop(0, 'rgba(0,0,0,1)'); gx.addColorStop(.5, 'rgba(0,0,0,0)'); gx.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = gx; g.fillRect(0, 0, w, h);
});
function addForestFloor(avoid, dense) {
  // سرخس‌ها
  const fpts = scatter(dense ? 520 : 200, 3, CONFIG.worldR, avoid, -2);
  const fm = addSway(new THREE.MeshStandardMaterial({ map: FERN_TEX, alphaTest: .45, side: THREE.DoubleSide, roughness: .8 }), .6);
  const ferns = new THREE.InstancedMesh(FERN_GEO, fm, fpts.length);
  const fc = new THREE.Color(dense ? '#3d7a35' : '#4c7f3a');
  fpts.forEach(([x, z], i) => { const s = rand(.8, 1.8); setInst(ferns, i, x, groundH(x, z) - .05, z, s, s, s, rand(0, 6)); ferns.setColorAt(i, tmpC.copy(fc).offsetHSL(rand(-.03, .04), 0, rand(-.08, .08))); });
  ferns.receiveShadow = true; levelGroup.add(ferns);
  // قارچ‌ها
  const mpts = scatter(dense ? 140 : 50, 3, CONFIG.worldR, avoid, -2);
  const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(.06, .09, 1, 7), mat('#f2ead8'), mpts.length);
  const caps = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: .5 }), mpts.length);
  const capCols = ['#c0392b', '#b5651d', '#d9a066', '#e74c3c', '#8e5b3a'];
  mpts.forEach(([x, z], i) => { const s = rand(.5, 1.3), y = groundH(x, z), h = .35 * s; setInst(stems, i, x, y + h / 2, z, s, h, s); setInst(caps, i, x, y + h, z, .26 * s, .18 * s, .26 * s); caps.setColorAt(i, tmpC.set(capCols[i % capCols.length])); });
  caps.castShadow = true; levelGroup.add(stems, caps);
  // تنه‌های افتاده‌ی خزه‌گرفته
  const lpts = scatter(dense ? 10 : 5, 10, CONFIG.worldR - 4, avoid, 2);
  const logs = new THREE.InstancedMesh(new THREE.CylinderGeometry(.55, .65, 1, 12), new THREE.MeshStandardMaterial({ map: BARK, roughness: .95, color: '#c7d6b0' }), lpts.length);
  lpts.forEach(([x, z], i) => { const L2 = rand(5, 9), a = rand(0, 6); setInst(logs, i, x, groundH(x, z) + .45, z, 1, L2, 1, a, 0, Math.PI / 2); for (let k = -1; k <= 1; k++) obstacles.push({ x: x + Math.cos(-a) * k * L2 * .33, z: z + Math.sin(-a) * k * L2 * .33, r: .9 }); });
  logs.castShadow = logs.receiveShadow = true; levelGroup.add(logs);
  // پرتوهای نور از لابه‌لای برگ‌ها
  if (dense) {
    const rm = new THREE.MeshBasicMaterial({ map: RAY_TEX, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: .55 });
    const rg = new THREE.PlaneGeometry(3.5, 22);
    for (let i = 0; i < 14; i++) {
      const a = rand(0, 6.28), r = rand(4, CONFIG.worldR - 6), x = Math.cos(a) * r, z = Math.sin(a) * r;
      for (let k = 0; k < 2; k++) { const m = new THREE.Mesh(rg, rm); m.position.set(x, groundH(x, z) + 10, z); m.rotation.set(0, k * Math.PI / 2 + .4, .35); m.renderOrder = 2; levelGroup.add(m); }
    }
  }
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

// ---------- ذرات: یک سیستم Points با استخر ثابت (بدون ساخت شیء جدید) ----------
const PART_N = 400;
const partPos = new Float32Array(PART_N * 3), partCol = new Float32Array(PART_N * 3), partVel = new Float32Array(PART_N * 3), partLife = new Float32Array(PART_N), partBase = new Float32Array(PART_N * 3);
let partHead = 0;
const partGeo = new THREE.BufferGeometry();
partGeo.setAttribute('position', new THREE.BufferAttribute(partPos, 3).setUsage(THREE.DynamicDrawUsage));
partGeo.setAttribute('color', new THREE.BufferAttribute(partCol, 3).setUsage(THREE.DynamicDrawUsage));
const partSprite = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.4, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
const partPts = new THREE.Points(partGeo, new THREE.PointsMaterial({ size: .32, map: partSprite, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
partPts.frustumCulled = false; scene.add(partPts);
for (let i = 0; i < PART_N; i++) partPos[i * 3 + 1] = -999;
function burst(pos, color, n = 14, speed = 4) {
  tmpC.set(color);
  for (let k = 0; k < n; k++) {
    const i = partHead; partHead = (partHead + 1) % PART_N;
    partPos[i * 3] = pos.x; partPos[i * 3 + 1] = pos.y; partPos[i * 3 + 2] = pos.z;
    partVel[i * 3] = rand(-1, 1) * speed; partVel[i * 3 + 1] = rand(.2, 1.4) * speed; partVel[i * 3 + 2] = rand(-1, 1) * speed;
    partBase[i * 3] = tmpC.r; partBase[i * 3 + 1] = tmpC.g; partBase[i * 3 + 2] = tmpC.b;
    partLife[i] = rand(.5, .9);
  }
}
function updateParticles(dt) {
  for (let i = 0; i < PART_N; i++) {
    if (partLife[i] <= 0) continue;
    partLife[i] -= dt;
    const j = i * 3;
    partVel[j + 1] -= 9 * dt;
    partPos[j] += partVel[j] * dt; partPos[j + 1] += partVel[j + 1] * dt; partPos[j + 2] += partVel[j + 2] * dt;
    const f = Math.max(0, Math.min(1, partLife[i] * 2)); // محو شدن با تیره شدن رنگ در حالت جمعی
    partCol[j] = partBase[j] * f; partCol[j + 1] = partBase[j + 1] * f; partCol[j + 2] = partBase[j + 2] * f;
    if (partLife[i] <= 0) partPos[j + 1] = -999;
  }
  partGeo.attributes.position.needsUpdate = true; partGeo.attributes.color.needsUpdate = true;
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
  if (['Space', 'Enter', 'NumpadEnter', 'KeyE'].includes(e.code)) {
    e.preventDefault();
    if (S.dialog) advanceDialog();
    else if (e.code === 'Space') doSting();
    else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && $('overlay').classList.contains('show')) { const b = document.querySelector('#ovBtns .gbtn'); if (b) b.click(); }
  }
  if (e.code === 'Tab') { e.preventDefault(); if (S.dialog) skipDialog(); }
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
  const want = _v4.copy(move).multiplyScalar(CONFIG.speed);
  const prevSp = P.vel.length();
  P.vel.lerp(want, 1 - Math.exp(-dt * 7));
  if (P.vel.length() - prevSp > 6 * dt * 7 && S.time - (S.lastWhoosh || 0) > .8) { S.lastWhoosh = S.time; AudioSys.whoosh(.12); }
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
  AudioSys.setWing(clamp(sp / CONFIG.speed, 0, 1), true, P.bank);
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
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
function updateHornets(dt) {
  let near = 99;
  for (const h of hornets) {
    const p = h.group.position;
    const dv = _v1.copy(P.pos).sub(p); dv.y = 0; const dd = dv.length(); near = Math.min(near, dd);
    if (h.stun > 0) {
      h.stun -= dt; p.addScaledVector(h.kb, dt); h.kb.multiplyScalar(.9);
    } else if (dd < 20) {
      dv.normalize();
      // کمی حرکت مارپیچ تا قابل پیش‌بینی نباشند
      const side = _v2.set(-dv.z, 0, dv.x).multiplyScalar(Math.sin(S.time * 3 + h.phase) * .5);
      p.addScaledVector(dv.add(side).normalize(), CONFIG.hornetSpeed * dt);
      h.group.rotation.y = Math.atan2(P.pos.x - p.x, P.pos.z - p.z);
      if (dd < 1.3) hurt(p);
    } else {
      h.wa += rand(-1, 1) * dt; const v = _v2.set(Math.sin(h.wa), 0, Math.cos(h.wa));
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
      const back = _v3.set(Math.sin(P.yaw), 0, Math.cos(P.yaw)).multiplyScalar(-2.4);
      const dd = d2(p, P.pos);
      if (c.crawl && dd > 9) { target = null; c.lost = true; }
      else { c.lost = false; target = _v4.copy(P.pos).add(back); speed = c.crawl ? 5.2 : 8.5; }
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
      const dv = _v1.copy(target).sub(p); dv.y = 0; const dd = dv.length();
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
    S.dialog = null; $('dialog').classList.remove('show'); document.body.classList.remove('cine');
    D.res(); return;
  }
  const [who, text] = D.lines[D.i];
  const sp = SPEAKERS[who] || SPEAKERS.nar;
  D.speaker = who; D.full = text; D.shown = 0;
  D.speakerChar = who === 'hutch' ? hutch : (npcs[who] || Object.values(npcs).find((c) => c.id === who) || null);
  $('dName').textContent = sp.name;
  const port = document.querySelector('.dport');
  if (PORTRAIT[who]) { port.classList.remove('nar'); $('dImg').src = img(PORTRAIT[who]); }
  else { port.classList.add('nar'); $('dEmoji').textContent = sp.icon; }
  $('dText').textContent = '';
  $('nextLbl').textContent = D.i === D.lines.length - 1 ? 'پایان گفتگو' : 'ادامه';
  $('dialog').classList.add('show'); document.body.classList.add('cine');
  AudioSys.talk(sp.pitch, Math.min(2.6, text.length * .035));
  if (who === 'bird') AudioSys.sfx('chirp');
}
function skipDialog() {
  const D = S.dialog; if (!D) return;
  AudioSys.sfx('step');
  S.dialog = null; $('dialog').classList.remove('show'); document.body.classList.remove('cine');
  D.res();
}
$('nextBtn').addEventListener('pointerdown', (e) => { e.stopPropagation(); AudioSys.init(); advanceDialog(); });
$('skipBtn').addEventListener('pointerdown', (e) => { e.stopPropagation(); AudioSys.init(); skipDialog(); });
$('dialog').addEventListener('pointerdown', (e) => { e.stopPropagation(); AudioSys.init(); advanceDialog(); });
function updateDialog(dt) {
  const D = S.dialog; if (!D) return;
  if (D.shown < D.full.length) {
    D.shown = Math.min(D.full.length, D.shown + dt * 38);
    $('dText').textContent = D.full.slice(0, Math.floor(D.shown));
  }
  $('nextBtn').classList.toggle('typing', D.shown < D.full.length);
  $('nextBtn').classList.toggle('pulse', D.shown >= D.full.length);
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
  if (st.type !== 'dialog') { addPoints(20); AudioSys.sfx('step'); toast('هدف انجام شد  +۲۰'); }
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
    setQuest(`${st.hint} (${fa(Math.ceil(Math.max(0, S.surviveT)))} ثانیه)`, 1 - Math.max(0, S.surviveT) / st.time);
  }
  if (st.type === 'escort') {
    const n = npcs[st.npc];
    setQuest(n.lost ? 'آرام‌تر! کرم کوچولو جا ماند؛ برگرد پیشش' : st.hint, -1);
  }
}

let lastObj = '', lastProg = -1;
function setObjective(st) {
  const q = $('quest');
  if (st.type === 'dialog') { q.classList.add('hidden'); return; }
  q.classList.remove('hidden');
  let t = st.hint || '', prog = -1;
  if (st.type === 'collect') { t += ` (${fa(S.collected || 0)}/${fa(st.count)})`; prog = (S.collected || 0) / st.count; }
  if (st.type === 'break') { t += ` (${fa(S.broken || 0)}/${fa(st.count)})`; prog = (S.broken || 0) / st.count; }
  setQuest(t, prog);
}
function setQuest(t, prog) {
  if (t !== lastObj) { $('objective').textContent = t; lastObj = t; }
  if (prog !== lastProg) { lastProg = prog; $('qbar').style.display = prog < 0 ? 'none' : 'block'; if (prog >= 0) $('qfill').style.width = (clamp(prog, 0, 1) * 100) + '%'; }
}
let toastT = 0;
function toast(text) {
  $('toastText').textContent = text; $('toast').classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('show'), 1600);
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
  if (S.step?.type === 'break' && S.broken !== S._lb) { S._lb = S.broken; setObjective(S.step); }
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
    rainPts.position.set(P.pos.x, -((S.time * 26) % 28), P.pos.z);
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
    if (cb.style.display !== 'block') cb.style.display = 'block';
    const warm = lanterns.some((l) => d2(P.pos, l.position) < 7);
    S.cold = clamp(S.cold + (warm ? -35 : 6.5) * dt, 0, 100);
    const cw = Math.round(S.cold); if (cw !== S._cw) { S._cw = cw; $('coldFill').style.width = cw + '%'; }
    if (S.cold >= 100) { S.cold = 45; hurt(null); }
  } else if (!E.cold && cb.style.display !== 'none') cb.style.display = 'none';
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
  clouds.forEach((c) => { c.rotation.y += dt * .004; });
  WIND.uTime.value = S.time; WIND.uStrength.value = E.wind ? .22 + Math.max(0, Math.sin(S.time * .6)) * .25 : .1;
  // فواره‌ی چشمه
  for (const p of particles) {
    const pd = p.userData.pond; if (pd.scale.x < 1) pd.scale.setScalar(Math.min(1, pd.scale.x + dt * .6));
    if (Math.random() < .5) { tmpP.copy(p.position); tmpP.y += .3; burst(tmpP, '#8fd3ff', 1, 3); }
  }
  updateParticles(dt);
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
  const f = _v1.set(Math.sin(S.camYaw), 0, Math.cos(S.camYaw));
  const desired = _v2.copy(P.pos).addScaledVector(f, -dist); desired.y = Math.max(P.pos.y + hgt, groundH(desired.x, desired.z) + 1);
  camera.position.lerp(desired, 1 - Math.exp(-dt * 5));
  const look = _v3.copy(P.pos).addScaledVector(f, 2); look.y += .8;
  camera.lookAt(look);
}

// =====================================================================
// رابط کاربری: HUD، منو، شروع/پایان فصل
// =====================================================================
function updateHUD() {
  let h = ''; for (let i = 0; i < CONFIG.maxHearts; i++) h += `<span class="${i < S.hearts ? '' : 'off'}">❤️</span>`;
  $('hearts').innerHTML = h;
  $('points').textContent = fa(S.points);
}
function showOverlay(title, html, buttons, extra = {}) {
  $('ovTitle').textContent = title; $('ovText').innerHTML = html;
  $('ovHero').innerHTML = (extra.hero || []).map((k, i) => `<img src="${img(k)}" class="${i === (extra.big ?? -1) ? 'big' : ''}" alt="">`).join('');
  const box = $('ovBtns'); box.innerHTML = '';
  buttons.forEach((b, i) => {
    const el = document.createElement('button'); el.className = 'gbtn ' + (b.cls || (i === 0 ? 'gold pulse' : 'dark'));
    el.innerHTML = b.label + (i === 0 && !isTouch ? ' <kbd>Enter</kbd>' : '');
    el.addEventListener('click', () => { AudioSys.init(); AudioSys.sfx('ui'); b.fn(); }); box.appendChild(el);
  });
  const grid = $('ovGrid'); grid.innerHTML = '';
  (extra.grid || []).forEach((g) => {
    const el = document.createElement('button'); el.className = 'chap ' + (g.cls || ''); el.innerHTML = `<b>${g.n}</b>${g.label}`;
    el.addEventListener('click', () => { AudioSys.init(); AudioSys.sfx('ui'); g.fn(); }); grid.appendChild(el);
  });
  $('ovKeys').innerHTML = extra.keys ? (isTouch
    ? '<span>🕹 جوی‌استیک: پرواز</span><span>⚡ دکمه‌ی نیش</span><span>👆 کشیدن روی صفحه: چرخش دوربین</span><span>💬 لمس کادر: ادامه‌ی گفتگو</span>'
    : '<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> پرواز</span><span><kbd>Space</kbd> نیش</span><span><kbd>Enter</kbd>/<kbd>E</kbd> ادامه‌ی گفتگو</span><span><kbd>Tab</kbd> رد کردن گفتگو</span><span><kbd>Esc</kbd> توقف</span><span>🖱 کشیدن: چرخش دوربین</span>') : '';
  $('overlay').classList.add('show'); S.paused = true;
}
function hideOverlay() { $('overlay').classList.remove('show'); }

function showMenu() {
  S.runId++; S.waiters = []; S.dialog = null; $('dialog').classList.remove('show'); document.body.classList.remove('cine');
  const btns = [{ label: unlocked > 1 ? '▶ ادامه‌ی داستان' : '▶ شروع داستان', fn: () => openLevel(Math.min(unlocked, LEVELS.length) - 1) }];
  const grid = LEVELS.map((L, i) => ({ n: fa(L.ch), label: L.name, cls: i < unlocked - 1 ? 'done' : (i < unlocked ? '' : 'lock'), fn: () => openLevel(i) }));
  showOverlay('هاچ زنبور عسل: سفر زنبور کوچک',
    'هاچ در روز حمله‌ی زنبورهای سرخ از مادرش جدا شده است. با او در <b>۱۰ فصل</b> سفر کن، به دوستانش کمک کن و مادرش را پیدا کن.', btns,
    { hero: ['oldbee', 'mother', 'hutch', 'ant', 'bird'], big: 2, grid, keys: true });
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
  $('quest').classList.add('hidden');
  AudioSys.setMood(S.env.mood);
  AudioSys.setAmbient(S.env.night ? 'crickets' : L.env === 'forest' ? 'forest' : (S.env.rain || L.env === 'alarm') ? null : 'birds');
  const hero = ['hutch', ...[...new Set(L.npcs.map((n) => PORTRAIT[n.kind === 'bee' ? 'bee' : n.kind === 'oldbee' ? 'old' : n.kind === 'caterpillar' ? 'cat' : n.kind === 'beetle' ? (n.color && n.color !== '#3fae5a' ? 'beetle2' : 'beetle') : n.kind]).filter(Boolean))].slice(0, 3)];
  if (L.hornets || L.steps.some((s) => s.type === 'survive')) hero.push('wasp');
  showOverlay(`فصل ${fa(L.ch)}  ·  ${L.name}`, L.intro, [{ label: '🐝 پرواز!', fn: () => { hideOverlay(); S.paused = false; runLevel(i); } }, { label: '☰ منو', fn: showMenu }], { hero, big: 0 });
}

function levelComplete() {
  addPoints(100); AudioSys.sfx('win');
  S.step = null;
  const next = S.level + 1;
  if (next >= LEVELS.length) { finale(); return; }
  unlocked = Math.max(unlocked, next + 1);
  try { localStorage.setItem('hutch3d_unlocked', unlocked); } catch (e) { /* */ }
  showOverlay(`🌼 فصل ${fa(LEVELS[S.level].ch)} تمام شد!`, `امتیاز تو: <b>${fa(S.points)}</b><br>فصل بعد: «${LEVELS[next].name}»`,
    [{ label: 'فصل بعد ▶', fn: () => openLevel(next) }, { label: '☰ منو', fn: showMenu }], { hero: ['hutch'] });
}
function finale() {
  AudioSys.setMood('finale');
  unlocked = LEVELS.length; try { localStorage.setItem('hutch3d_unlocked', unlocked); } catch (e) { /* */ }
  showOverlay('💛 پایان: خانه‌ای از جنس مهربانی',
    `هاچ مادرش را پیدا کرد. از آن روز، هر وقت زنبور کوچکی راهش را گم می‌کرد، هاچ سفر خودش را به یاد می‌آورد و به کمکش پرواز می‌کرد.<br><br>امتیاز نهایی: <b>${fa(S.points)}</b>`,
    [{ label: '↻ دوباره از اول', fn: () => { S.points = 0; openLevel(0); } }, { label: '☰ منو', fn: showMenu }], { hero: ['mother', 'hutch'], big: 1 });
}
function gameOver() {
  AudioSys.sfx('lose');
  S.runId++; S.waiters = [];
  showOverlay('اوه! هاچ خسته شد 😢', 'نگران نباش؛ هیچ طوفانی همیشگی نیست. دوباره امتحان کن!',
    [{ label: '↻ دوباره', fn: () => openLevel(S.level) }, { label: '☰ منو', fn: showMenu }], { hero: ['hutch'] });
}
function togglePause() {
  if ($('overlay').classList.contains('show')) {
    if (S.pausedByUser) { S.pausedByUser = false; hideOverlay(); S.paused = false; }
    return;
  }
  S.pausedByUser = true;
  showOverlay('⏸ توقف', `فصل ${fa(LEVELS[S.level].ch)}: ${LEVELS[S.level].name}`, [
    { label: '▶ ادامه', fn: () => { S.pausedByUser = false; hideOverlay(); S.paused = false; } },
    { label: '↻ شروع دوباره‌ی فصل', fn: () => { S.pausedByUser = false; openLevel(S.level); } },
    { label: '☰ منو', fn: () => { S.pausedByUser = false; showMenu(); } },
  ], { keys: true });
}
$('pauseBtn').addEventListener('click', togglePause);
$('muteBtn').addEventListener('click', () => { AudioSys.init(); $('muteBtn').textContent = AudioSys.toggleMute() ? '🔇' : '🔊'; });

// =====================================================================
// حلقه‌ی اصلی
// =====================================================================
// ---------- نقشه‌ی کوچک (هر ۱۰۰ میلی‌ثانیه) ----------
const mm = $('minimap'), mg = mm.getContext('2d'); let mmT = 0;
function drawMinimap(dt) {
  mmT -= dt; if (mmT > 0 || S.paused) return; mmT = .1;
  const W = 120, c = W / 2, sc = c / 34;
  mg.clearRect(0, 0, W, W);
  mg.save(); mg.beginPath(); mg.arc(c, c, c - 1, 0, 6.28); mg.clip();
  mg.translate(c, c); mg.rotate(S.camYaw - Math.PI); // بالای نقشه = جهت دوربین
  const P2 = (x, z) => [-(x - P.pos.x) * sc, -(z - P.pos.z) * sc];
  mg.strokeStyle = 'rgba(255,230,150,.35)'; mg.lineWidth = 2; mg.beginPath(); { const [x, y] = P2(0, 0); mg.arc(x, y, CONFIG.worldR * sc, 0, 6.28); } mg.stroke();
  for (const id in npcs) { const n = npcs[id]; if (n.hidden) continue; const [x, y] = P2(n.group.position.x, n.group.position.z); mg.fillStyle = '#7fd4ff'; mg.beginPath(); mg.arc(x, y, 3, 0, 6.28); mg.fill(); }
  for (const h of hornets) { const [x, y] = P2(h.group.position.x, h.group.position.z); mg.fillStyle = '#ff4a2a'; mg.beginPath(); mg.arc(x, y, 3.2, 0, 6.28); mg.fill(); }
  const t = stepTarget();
  if (t) {
    let [x, y] = P2(t.x, t.z); const d = Math.hypot(x, y), R = c - 9; if (d > R) { x *= R / d; y *= R / d; }
    mg.fillStyle = '#ffd400'; mg.strokeStyle = '#5a3a00'; mg.lineWidth = 1.5; mg.beginPath();
    for (let k = 0; k < 10; k++) { const a = k / 10 * 6.28, r = k % 2 ? 3 : 7; mg.lineTo(x + Math.sin(a) * r, y - Math.cos(a) * r); }
    mg.closePath(); mg.fill(); mg.stroke();
  }
  mg.restore();
  // هاچ در مرکز، رو به جهت پروازش
  mg.save(); mg.translate(c, c); mg.rotate(-(P.yaw - S.camYaw));
  mg.fillStyle = '#ffcb1f'; mg.strokeStyle = '#000'; mg.lineWidth = 1.5; mg.beginPath(); mg.moveTo(0, -8); mg.lineTo(6, 6); mg.lineTo(0, 3); mg.lineTo(-6, 6); mg.closePath(); mg.fill(); mg.stroke();
  mg.restore();
}

// ---------- کیفیت پویا: هر ۲ ثانیه سرعت فریم بررسی می‌شود ----------
function perfTick(raw) {
  if (S.paused) return;
  PERF.acc += raw; PERF.frames++;
  if (PERF.acc < 2) return;
  const fps = PERF.frames / PERF.acc; PERF.acc = 0; PERF.frames = 0; PERF.fps = fps;
  if (fps < 45 && PERF.pr > .75) { PERF.pr = Math.max(.75, PERF.pr - .25); renderer.setPixelRatio(PERF.pr); }
  else if (fps < 36 && !PERF.low) { PERF.low = true; sun.castShadow = false; }
  else if (fps > 58 && PERF.pr < PERF.maxPR) { PERF.pr = Math.min(PERF.maxPR, PERF.pr + .25); renderer.setPixelRatio(PERF.pr); }
}

const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  const raw = clock.getDelta();
  const dt = Math.min(raw, .05);
  perfTick(raw);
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
  const ch = Math.round(S.stingCd / CONFIG.stingCooldown * 20); if (ch !== S._ch) { S._ch = ch; $('cool').style.height = (ch * 5) + '%'; }
  drawMinimap(dt);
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
  updateHUD(); $('quest').classList.add('hidden');
  showMenu();
  loop();
}

