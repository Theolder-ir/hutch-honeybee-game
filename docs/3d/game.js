// =====================================================================
//  ماجراهای هاچ زنبور عسل - نسخه‌ی سه‌بعدی (Three.js)
//  ساختار فایل:
//   ۱. تنظیمات (CONFIG)           ۷. به‌روزرسانی بازیکن و انیمیشن‌ها
//   ۲. صحنه، دوربین، رندرر         ۸. هوش مصنوعی زنبورهای سرخ
//   ۳. ساخت محیط (چمنزار، کندو)    ۹. برخوردها، شهد، نیش
//   ۴. بارگذاری مدل‌ها (GLTF)      ۱۰. HUD و صفحه‌ها
//   ۵. مدیریت صدا                  ۱۱. حلقه‌ی اصلی بازی
//   ۶. ورودی‌ها (کیبورد/لمس)
// =====================================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// =====================================================================
// ۱. تنظیمات - فایل‌های خودتان را اینجا معرفی کنید
// =====================================================================
const CONFIG = {
  // مسیر مدل‌های سه‌بعدی (.glb یا .gltf). خالی = استفاده از مدل ساده‌ی جایگزین
  // مثال: hutch: 'models/hutch.glb'
  MODELS: {
    hutch: '',
    hornet: '',
    hutchScale: 1,   // اگر مدل شما بزرگ/کوچک است این عدد را تغییر دهید
    hornetScale: 1,
  },
  // مسیر فایل‌های صوتی (.mp3/.wav). خالی = صدای ساخته‌شده با Web Audio
  // مثال: buzz: 'sounds/buzz.mp3'
  AUDIO: {
    buzz: '',      // صدای وزوز بال (لوپ)
    collect: '',   // صدای جمع‌کردن شهد
    talk: '',      // صدای صحبت هاچ
    sting: '',     // صدای نیش
    hurt: '',      // صدای آسیب
    music: '',     // موسیقی پس‌زمینه (اختیاری، لوپ)
  },
  PLAYER: { speed: 9, minHeight: 1.2, maxHeight: 4.5, invulnTime: 1.5, stingCooldown: 0.6, stingRange: 3.5, hitRadius: 1.2 },
  HORNET: { speed: 4.2, chaseSpeed: 6.2, chaseRange: 10 },
  WORLD_SIZE: 70, // نیمی از طول زمین بازی
};

// مراحل بازی: برای افزودن مرحله‌ی جدید یک شیء به این آرایه اضافه کنید
const LEVELS = [
  { name: 'مرحله ۱: کندوی ویران‌شده', nectar: 15, hornets: 5 },
  { name: 'مرحله ۲: جنگل تاریک', nectar: 20, hornets: 8 },
];

// =====================================================================
// ۲. صحنه، دوربین و رندرر
// =====================================================================
const container = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9ad8ff);
scene.fog = new THREE.Fog(0x9ad8ff, 35, 110);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 300);
camera.position.set(0, 6, -10);

// نورها: نور آسمان + نور خورشید با سایه
scene.add(new THREE.HemisphereLight(0xffffff, 0x5a8a3a, 1.1));
const sun = new THREE.DirectionalLight(0xfff2cc, 1.8);
sun.position.set(30, 50, 20);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 150 });
scene.add(sun, sun.target);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// =====================================================================
// ۳. ساخت محیط: زمین، گل‌های دیزی، تپه‌ها، کندوی ویران
// =====================================================================
function buildWorld() {
  // زمین با تغییر رنگ ملایم (Vertex Colors)
  const S = CONFIG.WORLD_SIZE * 2.4;
  const g = new THREE.PlaneGeometry(S, S, 80, 80);
  g.rotateX(-Math.PI / 2);
  const colors = [], c = new THREE.Color();
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    // تپه‌های کوچک در لبه‌ها
    const d = Math.hypot(x, z);
    const hill = d > CONFIG.WORLD_SIZE ? (d - CONFIG.WORLD_SIZE) * 0.25 : 0;
    pos.setY(i, Math.sin(x * 0.15) * Math.cos(z * 0.12) * 0.25 + hill);
    c.setHSL(0.27 + Math.random() * 0.04, 0.55, 0.38 + Math.random() * 0.08);
    colors.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  const ground = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
  ground.receiveShadow = true;
  scene.add(ground);

  // گل‌های دیزی با InstancedMesh (سبک برای موبایل)
  const N = 320;
  const stemGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.8, 5); stemGeo.translate(0, 0.4, 0);
  const petalGeo = new THREE.CircleGeometry(0.38, 12); petalGeo.rotateX(-Math.PI / 2); petalGeo.translate(0, 0.82, 0);
  const centerGeo = new THREE.SphereGeometry(0.12, 8, 6); centerGeo.translate(0, 0.86, 0);
  const stems = new THREE.InstancedMesh(stemGeo, new THREE.MeshLambertMaterial({ color: 0x3f8f2f }), N);
  const petals = new THREE.InstancedMesh(petalGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), N);
  const centers = new THREE.InstancedMesh(centerGeo, new THREE.MeshLambertMaterial({ color: 0xffc81e }), N);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    const r = 6 + Math.random() * CONFIG.WORLD_SIZE, a = Math.random() * Math.PI * 2;
    p.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    const k = 0.7 + Math.random() * 0.9; s.set(k, k, k);
    q.setFromEuler(new THREE.Euler((Math.random() - .5) * .2, Math.random() * 6, (Math.random() - .5) * .2));
    m.compose(p, q, s);
    stems.setMatrixAt(i, m); petals.setMatrixAt(i, m); centers.setMatrixAt(i, m);
  }
  scene.add(stems, petals, centers);

  // درخت‌های ساده در اطراف
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2, r = CONFIG.WORLD_SIZE + 6 + Math.random() * 8;
    const t = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, 4), new THREE.MeshLambertMaterial({ color: 0x7a5230 }));
    trunk.position.y = 2;
    const top = new THREE.Mesh(new THREE.SphereGeometry(2.6, 10, 8), new THREE.MeshLambertMaterial({ color: 0x2f7d32 }));
    top.position.y = 5.2;
    t.add(trunk, top); t.position.set(Math.cos(a) * r, 2, Math.sin(a) * r);
    trunk.castShadow = top.castShadow = true;
    scene.add(t);
  }

  // کندوی ویران‌شده در مرکز: منشورهای شش‌ضلعی کج و افتاده
  const hive = new THREE.Group();
  const hexGeo = new THREE.CylinderGeometry(0.9, 0.9, 1.2, 6);
  const mats = [0x9c6b2f, 0xc28a3a, 0x7a4f22].map(col => new THREE.MeshLambertMaterial({ color: col }));
  for (let i = 0; i < 22; i++) {
    const h = new THREE.Mesh(hexGeo, mats[i % 3]);
    const a = Math.random() * Math.PI * 2, r = Math.random() * 3.5;
    h.position.set(Math.cos(a) * r, 0.5 + Math.random() * (i < 8 ? 2.5 : 0.6), Math.sin(a) * r);
    h.rotation.set(Math.random() * 1.4, Math.random() * 3, Math.random() * 1.4);
    h.scale.setScalar(0.6 + Math.random() * 0.7);
    h.castShadow = true;
    hive.add(h);
  }
  scene.add(hive);
}

// =====================================================================
// ۴. مدل‌ها: بارگذار GLTF + مدل‌های جایگزین ساده
// =====================================================================
const loader = new GLTFLoader();
const mixers = []; // میکسرهای انیمیشن مدل‌های GLB

/**
 * بارگذاری کاراکتر. اگر path خالی بود یا خطا داد، fallbackFn اجرا می‌شود.
 * خروجی: { root, rig }  -  rig شامل wings / eyelids / mouth برای انیمیشن کدی است.
 * اگر مدل GLB شما انیمیشن‌هایی با نام 'fly' یا 'idle' دارد، خودکار پخش می‌شوند.
 * اگر مدل شما بال/پلک/دهان جداگانه دارد، نام mesh آن‌ها را در Blender
 * Wing_L / Wing_R / Eyelid / Mouth بگذارید تا کد خودکار پیدایشان کند.
 */
async function loadCharacter(path, fallbackFn, scale = 1) {
  if (!path) return fallbackFn();
  try {
    const gltf = await loader.loadAsync(path);
    const root = new THREE.Group();
    gltf.scene.scale.setScalar(scale);
    gltf.scene.traverse(o => { if (o.isMesh) o.castShadow = true; });
    root.add(gltf.scene);
    const rig = { wings: [], eyelids: [], mouth: null, mixer: null };
    gltf.scene.traverse(o => {
      const n = o.name.toLowerCase();
      if (n.includes('wing')) rig.wings.push(o);
      if (n.includes('eyelid')) rig.eyelids.push(o);
      if (n.includes('mouth')) rig.mouth = o;
    });
    if (gltf.animations.length) {
      rig.mixer = new THREE.AnimationMixer(gltf.scene);
      const clip = gltf.animations.find(a => /fly|idle/i.test(a.name)) || gltf.animations[0];
      rig.mixer.clipAction(clip).play();
      mixers.push(rig.mixer);
    }
    return { root, rig };
  } catch (e) {
    console.warn('بارگذاری مدل ناموفق بود، از مدل جایگزین استفاده می‌شود:', path, e);
    return fallbackFn();
  }
}

// بافت راه‌راه با canvas (برای بدن زنبورها)
function stripeTexture(c1, c2, stripes = 6) {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256;
  const ctx = cv.getContext('2d');
  for (let i = 0; i < stripes; i++) { ctx.fillStyle = i % 2 ? c2 : c1; ctx.fillRect(0, (i * 256) / stripes, 64, 256 / stripes); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ساخت بال روی یک محور (pivot) تا بتواند حول ریشه بچرخد
function makeWing(side, color = 0xdff6ff) {
  const pivot = new THREE.Group();
  const w = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8),
    new THREE.MeshPhongMaterial({ color, transparent: true, opacity: 0.55, shininess: 90, side: THREE.DoubleSide }));
  w.scale.set(1, 0.08, 0.55);
  w.position.x = 0.5 * side;
  pivot.add(w);
  pivot.userData.side = side;
  return pivot;
}

// مدل جایگزین هاچ: کپسول راه‌راه + سر + چشم + پلک + دهان + شاخک + کلاه + بال
function createHutchPlaceholder() {
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.45, 0.7, 8, 16),
    new THREE.MeshToonMaterial({ map: stripeTexture('#ffd21f', '#222222') }));
  body.rotation.x = Math.PI / 2; body.castShadow = true;
  // نیش کوچک در انتهای بدن
  const stinger = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.35, 8), new THREE.MeshToonMaterial({ color: 0x333333 }));
  stinger.rotation.x = -Math.PI / 2; stinger.position.z = -0.95;
  // سر
  const head = new THREE.Group(); head.position.set(0, 0.35, 0.75);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.45, 20, 16), new THREE.MeshToonMaterial({ color: 0xffe08a }));
  skull.castShadow = true; head.add(skull);
  const eyelids = [];
  [-1, 1].forEach(sd => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), new THREE.MeshToonMaterial({ color: 0xffffff }));
    eye.position.set(0.17 * sd, 0.08, 0.36);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: 0x111111 }));
    pupil.position.z = 0.1; eye.add(pupil);
    // پلک: نیم‌کره‌ای هم‌رنگ پوست که با scale.y باز و بسته می‌شود
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshToonMaterial({ color: 0xf5c96a }));
    lid.scale.y = 0.05; eye.add(lid); eyelids.push(lid);
    head.add(eye);
  });
  // دهان: بیضی تیره که برای صحبت کردن در محور Y بزرگ و کوچک می‌شود
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), new THREE.MeshBasicMaterial({ color: 0x5a1010 }));
  mouth.position.set(0, -0.15, 0.4); mouth.scale.set(1.4, 0.2, 0.5); head.add(mouth);
  // شاخک‌ها
  [-1, 1].forEach(sd => {
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5), new THREE.MeshBasicMaterial({ color: 0x222222 }));
    ant.position.set(0.15 * sd, 0.55, 0.05); ant.rotation.z = -0.35 * sd;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06), new THREE.MeshBasicMaterial({ color: 0x222222 }));
    tip.position.y = 0.27; ant.add(tip); head.add(ant);
  });
  // کلاه کوچک
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.2, 16), new THREE.MeshToonMaterial({ color: 0x2b6cd6 }));
  hat.position.set(0, 0.42, -0.02); hat.rotation.x = -0.2; head.add(hat);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 20), new THREE.MeshToonMaterial({ color: 0x2b6cd6 }));
  brim.position.set(0, 0.33, 0.04); brim.rotation.x = -0.2; head.add(brim);
  // بال‌ها (دو جفت)
  const wings = [];
  [[-1, 0.15], [1, 0.15], [-1, -0.25], [1, -0.25]].forEach(([sd, z], i) => {
    const w = makeWing(sd); w.position.set(0.25 * sd, 0.45, z);
    if (i > 1) w.scale.setScalar(0.75);
    wings.push(w); root.add(w);
  });
  root.add(body, stinger, head);
  return { root, rig: { wings, eyelids, mouth, mixer: null } };
}

// مدل جایگزین زنبور سرخ (دشمن)
function createHornetPlaceholder() {
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 0.8, 6, 12),
    new THREE.MeshToonMaterial({ map: stripeTexture('#c4161c', '#1a1a1a', 8) }));
  body.rotation.x = Math.PI / 2; body.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.35, 14, 10), new THREE.MeshToonMaterial({ color: 0x8b0d12 }));
  head.position.set(0, 0.2, 0.75);
  [-1, 1].forEach(sd => { // چشم‌های عصبانی
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffee00 }));
    e.position.set(0.14 * sd, 0.08, 0.28); e.scale.y = 0.55; e.rotation.z = 0.5 * sd; head.add(e);
  });
  const sting = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.5, 8), new THREE.MeshToonMaterial({ color: 0x111111 }));
  sting.rotation.x = -Math.PI / 2; sting.position.z = -1.0;
  const wings = [-1, 1].map(sd => { const w = makeWing(sd, 0xffd0d0); w.position.set(0.2 * sd, 0.4, 0); root.add(w); return w; });
  root.add(body, head, sting);
  return { root, rig: { wings, eyelids: [], mouth: null, mixer: null } };
}

// =====================================================================
// ۵. مدیریت صدا: فایل صوتی (اگر داده شده) یا صدای ساختگی Web Audio
// =====================================================================
class AudioManager {
  constructor(cfg) { this.cfg = cfg; this.ctx = null; this.buffers = {}; this.buzz = null; }

  // باید با اولین لمس/کلیک کاربر صدا زده شود (محدودیت مرورگرها)
  async init() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.6; this.master.connect(this.ctx.destination);
    for (const [k, url] of Object.entries(this.cfg)) {
      if (!url) continue;
      try { const r = await fetch(url); this.buffers[k] = await this.ctx.decodeAudioData(await r.arrayBuffer()); }
      catch (e) { console.warn('فایل صوتی پیدا نشد:', url); }
    }
    this.startBuzz();
    if (this.buffers.music) this.playBuffer('music', true, 0.3);
  }

  playBuffer(name, loop = false, vol = 1) {
    const src = this.ctx.createBufferSource(); src.buffer = this.buffers[name]; src.loop = loop;
    const g = this.ctx.createGain(); g.gain.value = vol; src.connect(g).connect(this.master); src.start();
    return { src, gain: g };
  }

  // صدای وزوز لوپ؛ با setBuzz(0..1) شدتش را تنظیم کنید
  startBuzz() {
    if (this.buffers.buzz) { this.buzz = this.playBuffer('buzz', true, 0); return; }
    const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 180;
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 28;
    const lfoGain = this.ctx.createGain(); lfoGain.gain.value = 25; lfo.connect(lfoGain).connect(o.frequency);
    const filt = this.ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 900;
    const g = this.ctx.createGain(); g.gain.value = 0;
    o.connect(filt).connect(g).connect(this.master); o.start(); lfo.start();
    this.buzz = { src: o, gain: g };
  }
  setBuzz(level) {
    if (!this.buzz) return;
    this.buzz.gain.gain.setTargetAtTime(level * 0.12, this.ctx.currentTime, 0.1);
  }

  // تولید یک بوق کوتاه (برای صداهای ساختگی)
  tone(freq, dur, type = 'sine', vol = 0.3, freqEnd = null, delay = 0) {
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }

  play(name) {
    if (!this.ctx) return;
    if (this.buffers[name]) { this.playBuffer(name); return; }
    switch (name) {
      case 'collect': this.tone(880, 0.12, 'sine', 0.35, 1320); this.tone(1760, 0.2, 'triangle', 0.15, null, 0.08); break;
      case 'talk': for (let i = 0; i < 4; i++) this.tone(300 + Math.random() * 400, 0.07, 'square', 0.08, null, i * 0.09); break;
      case 'sting': this.tone(1200, 0.15, 'sawtooth', 0.2, 300); break;
      case 'hurt': this.tone(220, 0.35, 'square', 0.25, 80); break;
      case 'win': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.3, null, i * 0.15)); break;
      case 'lose': [392, 330, 262].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.3, null, i * 0.25)); break;
    }
  }
}
const audio = new AudioManager(CONFIG.AUDIO);

// =====================================================================
// ۶. ورودی‌ها: کیبورد، جوی‌استیک لمسی، دکمه‌ی نیش
// =====================================================================
const keys = {};
const input = { x: 0, z: 0, y: 0, sting: false }; // x: چپ/راست ، z: جلو/عقب
window.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'Space' || e.code === 'KeyJ') { input.sting = true; e.preventDefault(); }
});
window.addEventListener('keyup', e => { keys[e.code] = false; });

// جوی‌استیک لمسی
const joy = document.getElementById('joystick'), stick = document.getElementById('stick');
const joyState = { active: false, id: null, x: 0, y: 0 };
function joyMove(t) {
  const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = t.clientX - cx, dy = t.clientY - cy; const max = r.width / 2 - 10, len = Math.hypot(dx, dy);
  if (len > max) { dx *= max / len; dy *= max / len; }
  joyState.x = dx / max; joyState.y = dy / max;
  stick.style.transform = `translate(${dx}px, ${dy}px)`;
}
joy.addEventListener('touchstart', e => { const t = e.changedTouches[0]; joyState.active = true; joyState.id = t.identifier; joyMove(t); e.preventDefault(); }, { passive: false });
joy.addEventListener('touchmove', e => { for (const t of e.changedTouches) if (t.identifier === joyState.id) joyMove(t); e.preventDefault(); }, { passive: false });
const joyEnd = e => { for (const t of e.changedTouches) if (t.identifier === joyState.id) { joyState.active = false; joyState.x = joyState.y = 0; stick.style.transform = ''; } };
joy.addEventListener('touchend', joyEnd); joy.addEventListener('touchcancel', joyEnd);

const stingBtn = document.getElementById('stingBtn');
stingBtn.addEventListener('pointerdown', e => { input.sting = true; e.preventDefault(); });
document.addEventListener('touchmove', e => e.preventDefault(), { passive: false }); // جلوگیری از اسکرول صفحه

function readInput() {
  input.x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  input.z = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  input.y = (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0); // بالا/پایین (اختیاری)
  if (joyState.active) { input.x = joyState.x; input.z = -joyState.y; }
}

// =====================================================================
// وضعیت بازی
// =====================================================================
const state = {
  running: false, levelIndex: 0, collected: 0, total: 0, points: 0, hearts: 3,
  invuln: 0, stingCd: 0, lunge: 0,
  blinkTimer: 2, blinkPhase: 0, talkTime: 0, time: 0,
};
let player = null;        // { root, rig }
const hornets = [];       // { root, rig, target, alive }
const nectars = [];       // Mesh
const particles = [];     // ذرات انفجار
const playerVel = new THREE.Vector3();
let hornetTemplateFn = createHornetPlaceholder;

// =====================================================================
// ۷. به‌روزرسانی بازیکن: حرکت، بال زدن، پلک زدن، صحبت کردن
// =====================================================================
const camForward = new THREE.Vector3(), camRight = new THREE.Vector3(), moveDir = new THREE.Vector3();

function updatePlayer(dt) {
  const P = CONFIG.PLAYER, root = player.root, rig = player.rig;
  // جهت حرکت نسبت به دوربین
  camera.getWorldDirection(camForward); camForward.y = 0; camForward.normalize();
  camRight.crossVectors(camForward, new THREE.Vector3(0, 1, 0)).normalize();
  moveDir.set(0, 0, 0).addScaledVector(camForward, input.z).addScaledVector(camRight, input.x);
  const moving = moveDir.lengthSq() > 0.01;
  if (moveDir.lengthSq() > 1) moveDir.normalize();

  playerVel.lerp(moveDir.clone().multiplyScalar(P.speed), 1 - Math.exp(-8 * dt));
  root.position.addScaledVector(playerVel, dt);
  // ارتفاع پرواز + نوسان ملایم
  root.userData.h = THREE.MathUtils.clamp((root.userData.h ?? 2) + input.y * 3 * dt, P.minHeight, P.maxHeight);
  root.position.y = root.userData.h + Math.sin(state.time * 3) * 0.15;
  // محدود کردن به زمین بازی
  const L = CONFIG.WORLD_SIZE; root.position.x = THREE.MathUtils.clamp(root.position.x, -L, L); root.position.z = THREE.MathUtils.clamp(root.position.z, -L, L);

  // چرخش به سمت حرکت + کج شدن هنگام پیچیدن
  if (moving) {
    const targetYaw = Math.atan2(moveDir.x, moveDir.z);
    let diff = targetYaw - root.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    root.rotation.y += diff * Math.min(1, 10 * dt);
    root.rotation.z = THREE.MathUtils.lerp(root.rotation.z, -diff * 0.6, 0.1);
  } else root.rotation.z = THREE.MathUtils.lerp(root.rotation.z, 0, 0.1);

  // حمله‌ی نیش: هاچ کمی به جلو می‌پرد
  if (state.lunge > 0) { state.lunge -= dt; root.translateZ(dt * 12); }

  // بال زدن (سریع هنگام حرکت، آرام‌تر هنگام ایستادن)
  const flapSpeed = moving ? 45 : 25;
  rig.wings.forEach(w => { w.rotation.z = Math.sin(state.time * flapSpeed) * 0.9 * (w.userData.side || 1); });

  // پلک زدن تصادفی (Idle)
  state.blinkTimer -= dt;
  if (state.blinkTimer <= 0) { state.blinkPhase = 0.15; state.blinkTimer = 2 + Math.random() * 3; }
  if (state.blinkPhase > 0) state.blinkPhase -= dt;
  const lidScale = state.blinkPhase > 0 ? 1 : 0.05;
  rig.eyelids.forEach(l => { l.scale.y = THREE.MathUtils.lerp(l.scale.y, lidScale, 0.5); });

  // صحبت کردن: دهان باز و بسته می‌شود
  if (rig.mouth) {
    if (state.talkTime > 0) { state.talkTime -= dt; rig.mouth.scale.y = 0.3 + Math.abs(Math.sin(state.time * 14)) * 1.1; }
    else rig.mouth.scale.y = THREE.MathUtils.lerp(rig.mouth.scale.y, 0.2, 0.2);
  }

  // چشمک زدن هنگام آسیب‌ناپذیری
  if (state.invuln > 0) { state.invuln -= dt; root.visible = Math.floor(state.time * 15) % 2 === 0; } else root.visible = true;

  audio.setBuzz(moving ? 1 : 0.35);
}

// شروع صحبت هاچ با متن حباب
const bubble = document.getElementById('bubble');
let bubbleTimer = 0;
function startTalking(text, duration = 0.8) {
  state.talkTime = duration; audio.play('talk');
  bubble.textContent = text; bubble.classList.add('show'); bubbleTimer = duration + 0.3;
}
const tmpV = new THREE.Vector3();
function updateBubble(dt) {
  if (bubbleTimer > 0) {
    bubbleTimer -= dt;
    tmpV.copy(player.root.position).add(new THREE.Vector3(0, 1.4, 0)).project(camera);
    bubble.style.left = ((tmpV.x + 1) / 2) * window.innerWidth + 'px';
    bubble.style.top = ((1 - tmpV.y) / 2) * window.innerHeight + 'px';
    if (bubbleTimer <= 0) bubble.classList.remove('show');
  }
}

// دوربین تعقیبی سوم‌شخص
// camYaw: زاویه‌ی دوربین که آرام‌آرام پشت سر هاچ قرار می‌گیرد (هنگام عقب رفتن نمی‌چرخد تا دوربین گیج نشود)
const camOffset = new THREE.Vector3(0, 3.5, -8), camTarget = new THREE.Vector3();
let camYaw = 0;
function updateCamera(dt) {
  if (state.running && input.z >= 0) {
    let d = player.root.rotation.y - camYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    camYaw += d * Math.min(1, 2 * dt);
  }
  const desired = camOffset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), camYaw).add(player.root.position);
  camera.position.lerp(desired, 1 - Math.exp(-4 * dt));
  camTarget.copy(player.root.position).add(new THREE.Vector3(0, 0.8, 0));
  camera.lookAt(camTarget);
  sun.position.copy(player.root.position).add(new THREE.Vector3(30, 50, 20)); sun.target.position.copy(player.root.position);
}

// =====================================================================
// ۸. هوش مصنوعی زنبورهای سرخ: پرسه زدن و تعقیب
// =====================================================================
function randomPoint(minR = 8) {
  const a = Math.random() * Math.PI * 2, r = minR + Math.random() * (CONFIG.WORLD_SIZE - minR);
  return new THREE.Vector3(Math.cos(a) * r, 1.5 + Math.random() * 2.5, Math.sin(a) * r);
}
function updateHornets(dt) {
  const H = CONFIG.HORNET;
  for (const h of hornets) {
    if (!h.alive) continue;
    const dist = h.root.position.distanceTo(player.root.position);
    const chasing = dist < H.chaseRange;
    const goal = chasing ? player.root.position : h.target;
    const dir = goal.clone().sub(h.root.position);
    if (!chasing && dir.length() < 1) h.target = randomPoint();
    dir.normalize();
    h.root.position.addScaledVector(dir, (chasing ? H.chaseSpeed : H.speed) * dt);
    h.root.rotation.y = Math.atan2(dir.x, dir.z);
    h.root.position.y += Math.sin(state.time * 5 + h.phase) * 0.01;
    h.rig.wings.forEach(w => { w.rotation.z = Math.sin(state.time * 55 + h.phase) * 0.9 * (w.userData.side || 1); });
    // برخورد با هاچ
    if (dist < CONFIG.PLAYER.hitRadius + 0.3 && state.invuln <= 0) hurtPlayer(h);
  }
}

function hurtPlayer(h) {
  state.hearts--; state.invuln = CONFIG.PLAYER.invulnTime;
  audio.play('hurt'); startTalking('آخ!', 0.6);
  const push = player.root.position.clone().sub(h.root.position).setY(0).normalize().multiplyScalar(4);
  player.root.position.add(push);
  const f = document.getElementById('flash'); f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 80);
  updateHUD();
  if (state.hearts <= 0) endGame(false);
}

// =====================================================================
// ۹. شهد، نیش، ذرات
// =====================================================================
const nectarGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.18, 6);
const nectarMat = new THREE.MeshStandardMaterial({ color: 0xffc400, emissive: 0xffa000, emissiveIntensity: 0.8, metalness: 0.3, roughness: 0.3 });

function spawnNectar(count) {
  for (let i = 0; i < count; i++) {
    const n = new THREE.Mesh(nectarGeo, nectarMat);
    n.position.copy(randomPoint(4)); n.rotation.x = Math.PI / 2; n.userData.phase = Math.random() * 6; n.userData.baseY = n.position.y;
    scene.add(n); nectars.push(n);
  }
}
function updateNectar(dt) {
  for (let i = nectars.length - 1; i >= 0; i--) {
    const n = nectars[i];
    n.rotation.z += dt * 2; n.position.y = n.userData.baseY + Math.sin(state.time * 2 + n.userData.phase) * 0.3;
    if (n.position.distanceTo(player.root.position) < CONFIG.PLAYER.hitRadius + 0.4) {
      burst(n.position, 0xffd54f, 14);
      scene.remove(n); nectars.splice(i, 1);
      state.collected++; state.points += 10;
      audio.play('collect'); startTalking('یِی!', 0.5);
      updateHUD();
      if (state.collected >= state.total) endGame(true);
    }
  }
}

function doSting() {
  input.sting = false;
  if (state.stingCd > 0 || !state.running) return;
  state.stingCd = CONFIG.PLAYER.stingCooldown; state.lunge = 0.12; audio.play('sting');
  // نزدیک‌ترین دشمن در محدوده
  let best = null, bd = CONFIG.PLAYER.stingRange;
  for (const h of hornets) { if (!h.alive) continue; const d = h.root.position.distanceTo(player.root.position); if (d < bd) { bd = d; best = h; } }
  if (best) {
    best.alive = false; scene.remove(best.root); burst(best.root.position, 0xff3b30, 22);
    state.points += 25; updateHUD();
  }
}

const partGeo = new THREE.SphereGeometry(0.08, 6, 4);
function burst(pos, color, n) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true });
  for (let i = 0; i < n; i++) {
    const p = new THREE.Mesh(partGeo, mat.clone()); p.position.copy(pos);
    p.userData.v = new THREE.Vector3((Math.random() - .5) * 8, Math.random() * 6, (Math.random() - .5) * 8); p.userData.life = 0.7;
    scene.add(p); particles.push(p);
  }
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]; p.userData.life -= dt;
    p.userData.v.y -= 12 * dt; p.position.addScaledVector(p.userData.v, dt); p.material.opacity = p.userData.life / 0.7;
    if (p.userData.life <= 0) { scene.remove(p); particles.splice(i, 1); }
  }
}

// =====================================================================
// ۱۰. HUD و صفحه‌های شروع / برد / باخت
// =====================================================================
const $ = id => document.getElementById(id);
function updateHUD() {
  $('score').textContent = `${state.collected}/${state.total}`;
  $('points').textContent = state.points;
  $('hearts').textContent = '❤️'.repeat(Math.max(0, state.hearts)) + '🤍'.repeat(Math.max(0, 3 - state.hearts));
  $('levelName').textContent = LEVELS[state.levelIndex].name;
}
function showOverlay(title, text, btn, action) {
  $('ovTitle').textContent = title; $('ovText').innerHTML = text; $('ovBtn').textContent = btn;
  $('ovBtn').onclick = action; $('overlay').classList.add('show');
}
function endGame(won) {
  state.running = false; audio.setBuzz(0);
  const hasNext = won && state.levelIndex < LEVELS.length - 1;
  if (won) {
    audio.play('win');
    showOverlay('آفرین! 🎉', `${LEVELS[state.levelIndex].name} تمام شد<br>امتیاز: ${state.points}`,
      hasNext ? 'مرحله‌ی بعد' : 'بازی دوباره', () => startLevel(hasNext ? state.levelIndex + 1 : 0, !hasNext));
  } else {
    audio.play('lose');
    showOverlay('باختی! 😢', `امتیاز: ${state.points}`, 'دوباره تلاش کن', () => startLevel(state.levelIndex, true));
  }
}

// پاک کردن و ساختن مرحله
function startLevel(index, resetPoints = false) {
  $('overlay').classList.remove('show');
  state.levelIndex = index;
  nectars.forEach(n => scene.remove(n)); nectars.length = 0;
  hornets.forEach(h => scene.remove(h.root)); hornets.length = 0;
  const L = LEVELS[index];
  state.collected = 0; state.total = L.nectar; state.hearts = 3; state.invuln = 0;
  if (resetPoints) state.points = 0;
  spawnNectar(L.nectar);
  for (let i = 0; i < L.hornets; i++) {
    const h = hornetTemplateFn();
    h.root.position.copy(randomPoint(18)); h.target = randomPoint(); h.alive = true; h.phase = Math.random() * 6;
    scene.add(h.root); hornets.push(h);
  }
  player.root.position.set(0, 2, -8); player.root.rotation.set(0, 0, 0); player.root.userData.h = 2; camYaw = 0;
  updateHUD();
  state.running = true;
  startTalking('باید مادرم را پیدا کنم!', 1.4);
}

// =====================================================================
// ۱۱. حلقه‌ی اصلی بازی
// =====================================================================
const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05); // محدود کردن dt برای جلوگیری از پرش
  state.time += dt;
  mixers.forEach(m => m.update(dt));
  if (player) {
    if (state.running) {
      readInput();
      if (input.sting) doSting();
      if (state.stingCd > 0) state.stingCd -= dt;
      $('cool').style.height = (Math.max(0, state.stingCd) / CONFIG.PLAYER.stingCooldown) * 100 + '%';
      updatePlayer(dt); updateHornets(dt); updateNectar(dt);
    }
    updateParticles(dt); updateCamera(dt); updateBubble(dt);
  }
  renderer.render(scene, camera);
}

// =====================================================================
// راه‌اندازی
// =====================================================================
(async function init() {
  buildWorld();
  player = await loadCharacter(CONFIG.MODELS.hutch, createHutchPlaceholder, CONFIG.MODELS.hutchScale);
  scene.add(player.root);
  // اگر مدل زنبور سرخ داده شده، یک بار بارگذاری و برای هر دشمن کلون می‌شود
  if (CONFIG.MODELS.hornet) {
    const base = await loadCharacter(CONFIG.MODELS.hornet, createHornetPlaceholder, CONFIG.MODELS.hornetScale);
    // برای هر دشمن یک کپی از مدل ساخته می‌شود (بال‌هایی با نام wing خودکار پیدا می‌شوند)
    hornetTemplateFn = () => {
      const r = base.root.clone(true), wings = [];
      r.traverse(o => { if (o.name.toLowerCase().includes('wing')) wings.push(o); });
      return { root: r, rig: { wings, eyelids: [], mouth: null } };
    };
  }
  player.root.position.set(0, 2, -8);
  $('loading').remove();
  $('ovBtn').onclick = async () => { await audio.init(); startLevel(0, true); };
  loop();
})();
