// =====================================================================
// ساخت شخصیت‌ها با شکل‌های ساده‌ی Three.js (بدون فایل مدل)
// هاچ، ملکه، زنبور پیر، نگهبان، زنبور مسافر، زنبور سرخ، مورچه،
// کرم کوچولو، پرنده و سوسک‌ها. همه رو به +Z (جلو) ساخته می‌شوند.
// =====================================================================
import * as THREE from 'three';

const G = {
  sphere: new THREE.SphereGeometry(1, 18, 14),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 8),
  cone: new THREE.ConeGeometry(1, 1, 10),
  wing: new THREE.CircleGeometry(1, 22),
};
export const SHARED = new Set(Object.values(G));

const matCache = {};
export function mat(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (!matCache[key]) { matCache[key] = new THREE.MeshStandardMaterial({ color, roughness: .6, ...o }); SHARED.add(matCache[key]); }
  return matCache[key];
}
const M = {
  white: mat('#ffffff', { roughness: .3 }),
  black: mat('#141010', { roughness: .3 }),
  mouth: mat('#7a1f1f'),
  cheek: mat('#ff8fa3', { transparent: true, opacity: .75 }),
  leg: mat('#2a1c10'),
  gold: mat('#ffd34d', { metalness: .6, roughness: .3 }),
};

function mesh(geo, material, sx = 1, sy = sx, sz = sx) {
  const m = new THREE.Mesh(geo, material); m.scale.set(sx, sy, sz); m.castShadow = true; return m;
}

function stripeTex(c1, c2, n) {
  const cv = document.createElement('canvas'); cv.width = 8; cv.height = 128;
  const g = cv.getContext('2d');
  // نوارها فقط در وسط بدن؛ دو سر بدن رنگ اصلی
  g.fillStyle = c1; g.fillRect(0, 0, 8, 128);
  const top = 30, bot = 104, h = (bot - top) / (n * 2 - 1);
  for (let i = 0; i < n; i++) { g.fillStyle = c2; g.fillRect(0, top + i * 2 * h, 8, h); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------- صورت: چشم‌ها، مردمک، برق چشم، دهان، لپ ----------
function face(head, r, o = {}) {
  const eyes = [];
  const er = o.eyeSize || .34;
  for (const s of [-1, 1]) {
    const eg = new THREE.Group(); eg.position.set(s * r * .4, r * .22, r * .78);
    eg.add(mesh(G.sphere, M.white, r * er));
    const p = mesh(G.sphere, M.black, r * er * .55); p.position.z = r * er * .6; eg.add(p);
    const sh = mesh(G.sphere, M.white, r * er * .18); sh.position.set(s * -r * .05, r * .07, r * er * 1.02); eg.add(sh);
    head.add(eg); eyes.push(eg);
    if (o.angry) {
      const b = mesh(G.cyl, M.black, r * .06, r * .42, r * .06);
      b.rotation.z = Math.PI / 2 + s * .5; b.position.set(s * r * .4, r * .58, r * .82); head.add(b);
    }
    if (o.brows) {
      const b = mesh(G.sphere, mat('#ffffff'), r * .22, r * .08, r * .1);
      b.rotation.z = -s * .25; b.position.set(s * r * .42, r * .62, r * .78); head.add(b);
    }
    if (o.cheeks !== false && !o.angry) {
      const c = mesh(G.sphere, M.cheek, r * .13, r * .08, r * .05); c.position.set(s * r * .62, -r * .12, r * .72); head.add(c);
    }
    if (o.glasses) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * er * 1.05, r * .03, 6, 16), M.gold);
      ring.position.set(s * r * .4, r * .22, r * (.78 + er * .9)); head.add(ring);
    }
  }
  const mouth = mesh(G.sphere, M.mouth, r * .2, r * .07, r * .1);
  mouth.position.set(0, -r * .28, r * .93); head.add(mouth);
  return { eyes, mouth };
}

function antennae(head, r, tip = '#222') {
  for (const s of [-1, 1]) {
    const a = mesh(G.cyl, M.leg, .025, r * 1.0, .025);
    a.position.set(s * r * .32, r * 1.1, r * .1); a.rotation.set(-.35, 0, -s * .4); head.add(a);
    const b = mesh(G.sphere, mat(tip), r * .16); b.position.set(s * r * .52, r * 1.55, -r * .08); head.add(b);
  }
}

// ---------- زنبورها ----------
export function makeBee(o = {}) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const bodyMat = new THREE.MeshStandardMaterial({ map: stripeTex(o.c1 || '#ffc928', o.c2 || '#2b1c0e', o.stripes || 3), roughness: .5 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.46, .72, 6, 16), bodyMat);
  body.rotation.x = Math.PI / 2; body.position.z = -.2; body.castShadow = true; inner.add(body);
  const st = mesh(G.cone, M.black, o.bigSting ? .14 : .09, o.bigSting ? .55 : .32, o.bigSting ? .14 : .09);
  st.rotation.x = -Math.PI / 2; st.position.z = -1.12; inner.add(st);
  const hg = new THREE.Group(); hg.position.set(0, .2, .72); inner.add(hg);
  const hm = mesh(G.sphere, mat(o.head || '#ffd84a', { roughness: .5 }), .46); hg.add(hm);
  const f = face(hg, .46, { angry: o.angry, brows: o.brows, glasses: o.glasses, eyeSize: o.eyeSize || .36 });
  antennae(hg, .46, o.antTip || '#2a1c10');
  // بال‌ها
  const wings = [];
  const wm = new THREE.MeshStandardMaterial({ color: o.wingColor || '#e6f7ff', transparent: true, opacity: .55, side: THREE.DoubleSide, roughness: .1, metalness: .1 });
  for (const s of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(s * .2, .42, -.05); inner.add(piv);
    const w = new THREE.Mesh(G.wing, wm); w.rotation.x = -Math.PI / 2; w.scale.set(.62 * (o.wingScale || 1), .38 * (o.wingScale || 1), 1);
    w.position.set(s * .6 * (o.wingScale || 1), 0, -.12); piv.add(w);
    const w2 = new THREE.Mesh(G.wing, wm); w2.rotation.x = -Math.PI / 2; w2.scale.set(.42, .24, 1);
    w2.position.set(s * .45, -.03, -.45); piv.add(w2);
    piv.userData.side = s; wings.push(piv);
  }
  // پاها
  for (const z of [-.35, 0, .3]) for (const s of [-1, 1]) {
    const l = mesh(G.cyl, M.leg, .035, .45, .035); l.position.set(s * .28, -.45, z); l.rotation.z = s * .5; inner.add(l);
  }
  // لوازم ویژه
  if (o.crown) {
    const c = new THREE.Group(); c.position.set(0, .42, -.02); hg.add(c);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(.22, .26, .14, 14, 1, true), new THREE.MeshStandardMaterial({ color: '#ffd34d', metalness: .7, roughness: .25, side: THREE.DoubleSide }));
    c.add(ring);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const sp = mesh(G.cone, M.gold, .05, .16, .05); sp.position.set(Math.sin(a) * .22, .14, Math.cos(a) * .22); c.add(sp); }
    const gem = mesh(G.sphere, mat('#e0245e', { roughness: .2 }), .055); gem.position.set(0, .02, .26); c.add(gem);
  }
  if (o.helmet) {
    const h = new THREE.Mesh(new THREE.SphereGeometry(.5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2.2), mat('#9aa6b2', { metalness: .7, roughness: .3 }));
    h.position.set(0, .08, -.05); hg.add(h);
    const sp = new THREE.Group(); sp.position.set(.6, -.1, .4); inner.add(sp);
    sp.add(mesh(G.cyl, mat('#7a5230'), .04, 2.2, .04));
    const tip = mesh(G.cone, mat('#c9d2da', { metalness: .8 }), .09, .3, .09); tip.position.y = 1.2; sp.add(tip);
  }
  if (o.cane) {
    const c = new THREE.Group(); c.position.set(.55, -.2, .45); inner.add(c);
    c.add(mesh(G.cyl, mat('#8b5a2b'), .04, 1.3, .04));
    const top = new THREE.Mesh(new THREE.TorusGeometry(.12, .04, 6, 12, Math.PI), mat('#8b5a2b')); top.position.set(-.12, .65, 0); c.add(top);
  }
  if (o.pack) {
    const p = mesh(new THREE.BoxGeometry(1, 1, 1), mat('#8a5a2a'), .4, .35, .3); p.position.set(0, .5, -.45); inner.add(p);
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(.38, .07, 6, 16), mat('#2f8ae0')); scarf.rotation.x = Math.PI / 2; scarf.position.set(0, .05, .45); inner.add(scarf);
  }
  if (o.scarf) {
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(.36, .07, 6, 16), mat(o.scarf)); scarf.rotation.x = Math.PI / 2; scarf.position.set(0, .02, .42); inner.add(scarf);
  }
  g.scale.setScalar(o.scale || 1);
  return { group: g, inner, wings, mouth: f.mouth, eyes: f.eyes, flies: true, height: o.height ?? 1.5 };
}

// ---------- مورچه ----------
export function makeAnt() {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const m = mat('#b5532a', { roughness: .45 });
  const ab = mesh(G.sphere, m, .5, .42, .62); ab.position.set(0, .55, -.8); inner.add(ab);
  const th = mesh(G.sphere, m, .26, .26, .32); th.position.set(0, .55, -.1); inner.add(th);
  const hg = new THREE.Group(); hg.position.set(0, .8, .45); inner.add(hg);
  hg.add(mesh(G.sphere, m, .4));
  const f = face(hg, .4, { eyeSize: .36 });
  antennae(hg, .4, '#6b2a12');
  const legs = [];
  for (const z of [-.35, -.1, .15]) for (const s of [-1, 1]) {
    const l = mesh(G.cyl, M.leg, .04, .85, .04); l.position.set(s * .38, .32, z); l.rotation.z = s * 1.0; inner.add(l); legs.push(l);
  }
  return { group: g, inner, wings: [], legs, mouth: f.mouth, eyes: f.eyes, flies: false, height: 0 };
}

// ---------- کرم کوچولو ----------
export function makeCaterpillar() {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const segs = [];
  for (let i = 0; i < 6; i++) {
    const s = mesh(G.sphere, mat(i % 2 ? '#7ccf45' : '#5fb534', { roughness: .5 }), .3 - i * .015);
    s.position.set(0, .3, -i * .42); inner.add(s); segs.push(s);
    if (i % 2 === 0) for (const sd of [-1, 1]) { const dot = mesh(G.sphere, mat('#ffe14d'), .06); dot.position.set(sd * .22, .45, -i * .42); inner.add(dot); segs.push(dot); }
  }
  const hg = new THREE.Group(); hg.position.set(0, .45, .42); inner.add(hg);
  hg.add(mesh(G.sphere, mat('#8fdc55', { roughness: .5 }), .38));
  const f = face(hg, .38, { eyeSize: .38 });
  antennae(hg, .3, '#ff7a3c');
  return { group: g, inner, wings: [], segs, mouth: f.mouth, eyes: f.eyes, flies: false, height: 0, crawl: true };
}

// ---------- پرنده ----------
export function makeBird() {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const blue = mat('#4aa3df', { roughness: .5 });
  const bb = mesh(G.sphere, blue, .6, .55, .75); bb.position.set(0, .6, 0); inner.add(bb);
  const belly = mesh(G.sphere, mat('#fff3e0'), .45, .4, .5); belly.position.set(0, .45, .25); inner.add(belly);
  const hg = new THREE.Group(); hg.position.set(0, 1.15, .45); inner.add(hg);
  hg.add(mesh(G.sphere, blue, .42));
  const f = face(hg, .42, { eyeSize: .3 });
  const beak = mesh(G.cone, mat('#ff9f1c'), .12, .3, .12); beak.rotation.x = Math.PI / 2; beak.position.set(0, -.05, .48); hg.add(beak);
  f.mouth.position.set(0, -.18, .4);
  const tail = mesh(G.cone, mat('#2f7fb8'), .25, .6, .1); tail.rotation.x = -Math.PI / 2 - .4; tail.position.set(0, .8, -.8); inner.add(tail);
  const wings = [];
  for (const s of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(s * .5, .8, 0); inner.add(piv);
    const w = mesh(G.sphere, mat('#2f7fb8'), .55, .1, .35); w.position.x = s * .45; piv.add(w);
    piv.userData.side = s; wings.push(piv);
  }
  for (const s of [-1, 1]) { const l = mesh(G.cyl, mat('#ff9f1c'), .04, .4, .04); l.position.set(s * .2, .15, 0); inner.add(l); }
  return { group: g, inner, wings, mouth: f.mouth, eyes: f.eyes, flies: true, height: 0, bird: true };
}

// ---------- سوسک ----------
export function makeBeetle(color = '#3fae5a') {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const shell = new THREE.Mesh(new THREE.SphereGeometry(.6, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(color, { roughness: .25, metalness: .3 }));
  shell.scale.set(1, .85, 1.25); shell.position.y = .3; shell.castShadow = true; inner.add(shell);
  const line = mesh(G.cyl, M.black, .02, 1.45, .02); line.rotation.x = Math.PI / 2; line.position.set(0, .3 + .5, -.02); line.scale.y = 1.4; inner.add(line);
  const hg = new THREE.Group(); hg.position.set(0, .45, .75); inner.add(hg);
  hg.add(mesh(G.sphere, mat('#222'), .33));
  const f = face(hg, .33, { eyeSize: .38 });
  antennae(hg, .3, '#222');
  const legs = [];
  for (const z of [-.35, 0, .35]) for (const s of [-1, 1]) {
    const l = mesh(G.cyl, M.leg, .04, .6, .04); l.position.set(s * .6, .2, z); l.rotation.z = s * 1.1; inner.add(l); legs.push(l);
  }
  return { group: g, inner, wings: [], legs, mouth: f.mouth, eyes: f.eyes, flies: false, height: 0 };
}

// ---------- کارخانه‌ی شخصیت ----------
const BEE_COLORS = ['#ffc928', '#ffb627', '#ffd54a', '#f9b233'];
export function makeChar(kind, opts = {}) {
  switch (kind) {
    case 'hutch': return makeBee({ c1: '#ffcf2e', c2: '#2b1c0e', head: '#ffdd55', antTip: '#ff7a1a', eyeSize: .42, scarf: '#e8432f', scale: .9 });
    case 'mother': return makeBee({ c1: '#ffb52e', c2: '#5a2d0c', head: '#ffd166', crown: true, scale: 1.35, wingScale: 1.2, eyeSize: .34 });
    case 'oldbee': return makeBee({ c1: '#e9d48a', c2: '#5c4a36', head: '#f0dfa0', brows: true, cane: true, glasses: true, scale: 1.05 });
    case 'guard': return makeBee({ c1: '#f2b632', c2: '#3a2410', helmet: true, scale: 1.15 });
    case 'leader': return makeBee({ c1: '#ffc23d', c2: '#3a2410', pack: true, scale: 1.1 });
    case 'hornet': return makeBee({ c1: '#e2481c', c2: '#1a1010', head: '#d43c14', angry: true, wingColor: '#ffd0c0', bigSting: true, stripes: 3, scale: 1.05 });
    case 'ant': return makeAnt();
    case 'caterpillar': return makeCaterpillar();
    case 'bird': return makeBird();
    case 'beetle': return makeBeetle(opts.color);
    default: return makeBee({ c1: BEE_COLORS[Math.floor(Math.random() * BEE_COLORS.length)], scale: .95 + Math.random() * .1 });
  }
}
