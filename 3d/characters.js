// =====================================================================
// شخصیت‌های سه‌بعدی، هم‌شکل با کاراکترهای بازی دوبعدی
// هاچ: کلاه زنبوری زرد با نوار مشکی، موی قهوه‌ای، چشم آبی، شال قرمز، دستکش سفید
// زنبور سرخ: بدن نارنجی‌قرمز با نوار مشکی، چشم‌های سرخ درخشان، آرواره‌ی سفید
// همه رو به +Z ساخته می‌شوند. هندسه‌ها و متریال‌ها بین همه مشترک‌اند.
// =====================================================================
import * as THREE from 'three';

const G = {
  sphere: new THREE.SphereGeometry(1, 20, 14),
  sphereLo: new THREE.SphereGeometry(1, 10, 8),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 8),
  cone: new THREE.ConeGeometry(1, 1, 10),
  wing: (() => { // بال با رگه‌ها (شکل قطره)
    const s = new THREE.Shape();
    s.moveTo(0, 0); s.bezierCurveTo(.35, .25, 1.0, .35, 1.05, .05); s.bezierCurveTo(1.05, -.25, .45, -.3, 0, 0);
    return new THREE.ShapeGeometry(s, 16);
  })(),
  hood: new THREE.SphereGeometry(1, 22, 16, 0, Math.PI * 2, 0, Math.PI * .62),
  capsule: new THREE.CapsuleGeometry(.46, .72, 6, 18),
};
export const SHARED = new Set(Object.values(G));

const matCache = {};
export function mat(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (!matCache[key]) { matCache[key] = new THREE.MeshStandardMaterial({ color, roughness: .6, ...o }); SHARED.add(matCache[key]); }
  return matCache[key];
}
const M = {
  white: mat('#ffffff', { roughness: .25 }),
  black: mat('#120c0a', { roughness: .2 }),
  mouth: mat('#8a2323'),
  cheek: mat('#ff8fa3', { transparent: true, opacity: .7 }),
  leg: mat('#24170c'),
  gold: mat('#ffd34d', { metalness: .7, roughness: .25 }),
  glove: mat('#fbfbfb', { roughness: .5 }),
};

function mesh(geo, material, sx = 1, sy = sx, sz = sx) {
  const m = new THREE.Mesh(geo, material); m.scale.set(sx, sy, sz); m.castShadow = true; return m;
}

// بافت نواری بدن (کش می‌شود تا برای هر رنگ فقط یک بار ساخته شود)
const texCache = {};
function stripeTex(c1, c2, n) {
  const k = c1 + c2 + n; if (texCache[k]) return texCache[k];
  const cv = document.createElement('canvas'); cv.width = 16; cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = c1; g.fillRect(0, 0, 16, 128);
  const top = 26, bot = 108, h = (bot - top) / (n * 2 - 1);
  for (let i = 0; i < n; i++) { g.fillStyle = c2; g.fillRect(0, top + i * 2 * h, 16, h); }
  // کمی پرز و سایه‌روشن برای حس کرکی
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * .08})`; g.fillRect(Math.random() * 16, Math.random() * 128, 1, 2); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  texCache[k] = t; SHARED.add(t); return t;
}
const bodyMats = {};
function bodyMat(c1, c2, n) {
  const k = c1 + c2 + n;
  if (!bodyMats[k]) { bodyMats[k] = new THREE.MeshStandardMaterial({ map: stripeTex(c1, c2, n), roughness: .75 }); SHARED.add(bodyMats[k]); }
  return bodyMats[k];
}
const wingMats = {};
function wingMat(color) {
  if (!wingMats[color]) {
    // بافت بال با رگه‌های ظریف
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64; const g = cv.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = 'rgba(40,60,70,.55)'; g.lineWidth = 1.2;
    for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(0, 32); g.quadraticCurveTo(30, 32 - 20 + i * 10, 64, 14 + i * 9); g.stroke(); }
    const t = new THREE.CanvasTexture(cv); SHARED.add(t);
    wingMats[color] = new THREE.MeshStandardMaterial({ color, map: t, transparent: true, opacity: .5, side: THREE.DoubleSide, roughness: .1, metalness: .2, depthWrite: false });
    SHARED.add(wingMats[color]);
  }
  return wingMats[color];
}

// ---------- صورت انیمه‌ای: چشم بزرگ، عنبیه‌ی رنگی، برق چشم ----------
function face(head, r, o = {}) {
  const eyes = [];
  const er = o.eyeSize || .34;
  const iris = o.glowEyes ? mat(o.iris || '#ff2a1a', { emissive: '#ff1a00', emissiveIntensity: 1.6 }) : mat(o.iris || '#5b3a1e', { roughness: .2 });
  for (const s of [-1, 1]) {
    const eg = new THREE.Group(); eg.position.set(s * r * .36, r * .12, r * .8);
    eg.add(mesh(G.sphere, M.white, r * er * .82, r * er * 1.08, r * er * .7));
    const ir = mesh(G.sphere, iris, r * er * .56, r * er * .74, r * er * .4); ir.position.z = r * er * .42; eg.add(ir);
    if (!o.glowEyes) { const p = mesh(G.sphereLo, M.black, r * er * .28, r * er * .38, r * er * .2); p.position.z = r * er * .62; eg.add(p); }
    const sh = mesh(G.sphereLo, M.white, r * er * .16); sh.position.set(-s * r * er * .18, r * er * .28, r * er * .72); eg.add(sh);
    head.add(eg); eyes.push(eg);
    if (o.angry) {
      const b = mesh(G.cyl, M.black, r * .07, r * .46, r * .07);
      b.rotation.z = Math.PI / 2 + s * .55; b.position.set(s * r * .36, r * .5, r * .86); head.add(b);
    }
    if (o.brows) {
      const b = mesh(G.sphereLo, mat('#ffffff'), r * .24, r * .09, r * .12);
      b.rotation.z = -s * .25; b.position.set(s * r * .38, r * .52, r * .82); head.add(b);
    }
    if (o.cheeks !== false && !o.angry) {
      const c = mesh(G.sphereLo, M.cheek, r * .13, r * .07, r * .04); c.position.set(s * r * .58, -r * .2, r * .76); head.add(c);
    }
    if (o.glasses) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * er * .95, r * .03, 6, 18), M.gold);
      ring.position.set(s * r * .36, r * .12, r * (.8 + er * .75)); head.add(ring);
    }
    if (o.mustache) {
      const m = mesh(G.sphereLo, mat('#ffffff'), r * .3, r * .1, r * .12); m.rotation.z = s * .35; m.position.set(s * r * .2, -r * .3, r * .9); head.add(m);
    }
  }
  const mouth = mesh(G.sphereLo, M.mouth, r * .16, r * .06, r * .08);
  mouth.position.set(0, -r * .4, r * .9); head.add(mouth);
  return { eyes, mouth };
}

function antennae(head, r, tip, base = r * 1.0) {
  for (const s of [-1, 1]) {
    const a = mesh(G.cyl, M.leg, .022, r * 1.1, .022);
    a.position.set(s * r * .3, base + r * .3, -r * .05); a.rotation.set(-.3, 0, -s * .35); head.add(a);
    const b = mesh(G.sphereLo, mat(tip, { roughness: .35 }), r * .17); b.position.set(s * r * .5, base + r * .8, -r * .22); head.add(b);
  }
}

// ---------- زنبورها (با صورت انسانی مثل کارتون یا صورت زنبوری) ----------
export function makeBee(o = {}) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const body = new THREE.Mesh(G.capsule, bodyMat(o.c1 || '#ffc928', o.c2 || '#2b1c0e', o.stripes || 3));
  body.rotation.x = Math.PI / 2; body.position.z = -.25; body.castShadow = true; inner.add(body);
  const st = mesh(G.cone, M.black, o.bigSting ? .15 : .08, o.bigSting ? .6 : .3, o.bigSting ? .15 : .08);
  st.rotation.x = -Math.PI / 2; st.position.z = -1.15; inner.add(st);

  const r = .46;
  const hg = new THREE.Group(); hg.position.set(0, .28, .72); inner.add(hg);
  hg.add(mesh(G.sphere, mat(o.skin || o.head || '#ffd84a', { roughness: .55 }), r));
  const f = face(hg, r, { angry: o.angry, brows: o.brows, glasses: o.glasses, eyeSize: o.eyeSize || .38, iris: o.iris, glowEyes: o.glowEyes, mustache: o.mustache, cheeks: o.cheeks });

  if (o.hood) { // کلاه زنبوری زرد با نوار مشکی، مثل هاچ
    const hgp = new THREE.Group(); hgp.rotation.x = -.95; hgp.scale.setScalar(r * 1.12); hg.add(hgp);
    hgp.add(mesh(G.hood, mat(o.hoodColor || '#ffcb1f', { roughness: .7, side: THREE.DoubleSide })));
    const band = new THREE.Mesh(new THREE.TorusGeometry(.95, .1, 8, 32), mat('#1d140c'));
    band.rotation.x = Math.PI / 2; band.position.y = .32; hgp.add(band);
  }
  if (o.hair) { // موی جلوی پیشانی و کنار صورت
    const hm = mat(o.hair, { roughness: .8 });
    for (let i = 0; i < 7; i++) {
      const t = (i / 6 - .5) * 1.7;
      const tuft = mesh(G.cone, hm, r * .24, r * .6, r * .2);
      tuft.position.set(Math.sin(t) * r * .78, r * .58 - Math.abs(t) * r * .18, Math.cos(t) * r * .78);
      tuft.rotation.set(Math.PI - .6, 0, t * .6);
      hg.add(tuft);
    }
    for (const s of [-1, 1]) { const side = mesh(G.sphereLo, hm, r * .22, r * .45, r * .22); side.position.set(s * r * .9, -r * .02, r * .3); hg.add(side); }
    if (o.longHair) {
      for (const s of [-1, 0, 1]) { const lh = mesh(G.sphere, hm, r * .45, r * 1.1, r * .4); lh.position.set(s * r * .62, -r * .35, -r * .45); hg.add(lh); }
    }
  }
  if (!o.noAntennae) antennae(hg, r, o.antTip || '#ffd21f', o.hood ? r * .95 : r * .85);

  // بال‌ها: جفت جلو و عقب با رگه
  const wings = [];
  const wm = wingMat(o.wingColor || '#e3f6ff');
  const ws = o.wingScale || 1;
  for (const s of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(s * .2, .44, -.02); inner.add(piv);
    const w = new THREE.Mesh(G.wing, wm); w.rotation.x = -Math.PI / 2; w.scale.set(1.15 * ws * s, .9 * ws, 1); w.rotation.z = s * .35; piv.add(w);
    const w2 = new THREE.Mesh(G.wing, wm); w2.rotation.x = -Math.PI / 2; w2.scale.set(.75 * ws * s, .6 * ws, 1); w2.rotation.z = s * .9; w2.position.z = -.18; piv.add(w2);
    piv.userData.side = s; wings.push(piv);
  }
  // پاها
  for (const z of [-.4, -.1, .2]) for (const s of [-1, 1]) {
    const l = mesh(G.cyl, o.boots ? mat(o.boots) : M.leg, .04, .45, .04); l.position.set(s * .26, -.46, z); l.rotation.z = s * .45; inner.add(l);
  }
  // دست‌ها با دستکش سفید (برای شخصیت‌های کارتونی)
  if (o.gloves) for (const s of [-1, 1]) {
    const arm = mesh(G.cyl, mat(o.c1 || '#ffc928'), .07, .42, .07); arm.position.set(s * .42, -.05, .45); arm.rotation.set(.9, 0, s * .5); inner.add(arm);
    const hand = mesh(G.sphereLo, M.glove, .12); hand.position.set(s * .52, -.18, .63); inner.add(hand);
  }
  if (o.scarf) {
    const sc = new THREE.Mesh(new THREE.TorusGeometry(.33, .08, 8, 18), mat(o.scarf, { roughness: .8 })); sc.rotation.x = Math.PI / 2; sc.position.set(0, -.02, .42); inner.add(sc);
    const tail = mesh(G.cone, mat(o.scarf, { roughness: .8 }), .12, .4, .05); tail.rotation.set(-2.2, 0, .3); tail.position.set(.12, -.05, .1); inner.add(tail);
  }
  if (o.crown) {
    const c = new THREE.Group(); c.position.set(0, r * 1.05, 0); hg.add(c);
    c.add(new THREE.Mesh(new THREE.CylinderGeometry(.19, .23, .13, 14, 1, true), new THREE.MeshStandardMaterial({ color: '#ffd34d', metalness: .8, roughness: .2, side: THREE.DoubleSide })));
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; const sp = mesh(G.cone, M.gold, .045, .15, .045); sp.position.set(Math.sin(a) * .2, .13, Math.cos(a) * .2); c.add(sp); }
    const gem = mesh(G.sphereLo, mat('#e0245e', { roughness: .1, emissive: '#600010' }), .05); gem.position.set(0, .02, .22); c.add(gem);
  }
  if (o.cape) {
    const cape = new THREE.Mesh(new THREE.ConeGeometry(.5, .7, 18, 1, true), mat(o.cape, { side: THREE.DoubleSide, roughness: .8 }));
    cape.position.set(0, .05, .1); cape.rotation.x = -1.1; inner.add(cape);
  }
  if (o.helmet) {
    const h = new THREE.Mesh(new THREE.SphereGeometry(r * 1.12, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2.1), mat('#b8c2cc', { metalness: .8, roughness: .25 }));
    h.position.set(0, r * .12, -.04); hg.add(h);
    const sp = new THREE.Group(); sp.position.set(.55, -.1, .55); sp.rotation.x = .25; inner.add(sp);
    sp.add(mesh(G.cyl, mat('#7a5230'), .035, 2.3, .035));
    const tip = mesh(G.cone, mat('#d9e1e8', { metalness: .9, roughness: .2 }), .08, .3, .08); tip.position.y = 1.28; sp.add(tip);
  }
  if (o.cane) {
    const c = new THREE.Group(); c.position.set(.55, -.25, .5); inner.add(c);
    c.add(mesh(G.cyl, mat('#8b5a2b'), .035, 1.3, .035));
    const top = new THREE.Mesh(new THREE.TorusGeometry(.11, .035, 6, 12, Math.PI), mat('#8b5a2b')); top.position.set(-.11, .65, 0); c.add(top);
  }
  if (o.pack) {
    const p = mesh(new THREE.BoxGeometry(1, 1, 1), mat('#8a5a2a'), .42, .36, .3); p.position.set(0, .48, -.5); inner.add(p);
  }
  if (o.mandibles) for (const s of [-1, 1]) {
    const m = mesh(G.cone, mat('#f4efe6'), .05, .2, .05); m.rotation.set(Math.PI * .85, 0, s * .4); m.position.set(s * .12, -.4, .38); hg.add(m);
  }
  if (o.horns) for (const s of [-1, 1]) {
    const m = mesh(G.cone, mat('#5a1408'), .06, .22, .06); m.rotation.z = -s * .5; m.position.set(s * .3, r * .9, .05); hg.add(m);
  }
  g.scale.setScalar(o.scale || 1);
  return { group: g, inner, wings, mouth: f.mouth, eyes: f.eyes, flies: true, height: o.height ?? 1.5 };
}

// ---------- مورچه (قهوه‌ای سرخ، دستمال سبز) ----------
export function makeAnt() {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const m = mat('#a8492a', { roughness: .45 });
  const ab = mesh(G.sphere, m, .5, .42, .62); ab.position.set(0, .55, -.8); inner.add(ab);
  const th = mesh(G.sphere, m, .26, .26, .32); th.position.set(0, .55, -.1); inner.add(th);
  const hg = new THREE.Group(); hg.position.set(0, .82, .45); inner.add(hg);
  hg.add(mesh(G.sphere, m, .4));
  const f = face(hg, .4, { eyeSize: .36, iris: '#4a2a10' });
  antennae(hg, .4, '#6b2a12');
  const band = new THREE.Mesh(new THREE.TorusGeometry(.3, .06, 6, 16), mat('#3c9a3c')); band.rotation.x = Math.PI / 2; band.position.set(0, .62, .2); inner.add(band);
  const legs = [];
  for (const z of [-.35, -.1, .15]) for (const s of [-1, 1]) {
    const l = mesh(G.cyl, mat('#7a3218'), .04, .85, .04); l.position.set(s * .38, .32, z); l.rotation.z = s * 1.0; inner.add(l); legs.push(l);
  }
  return { group: g, inner, wings: [], legs, mouth: f.mouth, eyes: f.eyes, flies: false, height: 0 };
}

// ---------- کرم کوچولو (سبز با خال زرد) ----------
export function makeCaterpillar() {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const segs = [];
  for (let i = 0; i < 6; i++) {
    const s = mesh(G.sphere, mat(i % 2 ? '#86d93f' : '#6cc72f', { roughness: .5 }), .3 - i * .015);
    s.position.set(0, .3, -i * .42); inner.add(s); segs.push(s);
    for (const sd of [-1, 1]) { const dot = mesh(G.sphereLo, mat('#ffe14d'), .055); dot.position.set(sd * .2, .5 - i * .01, -i * .42); inner.add(dot); segs.push(dot); }
  }
  const hg = new THREE.Group(); hg.position.set(0, .48, .42); inner.add(hg);
  hg.add(mesh(G.sphere, mat('#8fe04f', { roughness: .5 }), .38));
  const f = face(hg, .38, { eyeSize: .42, iris: '#2f6fd0' });
  antennae(hg, .3, '#ff8a2a');
  return { group: g, inner, wings: [], segs, mouth: f.mouth, eyes: f.eyes, flies: false, height: 0, crawl: true };
}

// ---------- پرنده (آبی آسمانی، شکم کرم) ----------
export function makeBird() {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const blue = mat('#5fb0ea', { roughness: .6 });
  const bb = mesh(G.sphere, blue, .6, .58, .7); bb.position.set(0, .65, 0); inner.add(bb);
  const belly = mesh(G.sphere, mat('#fff1d6'), .46, .44, .45); belly.position.set(0, .55, .28); inner.add(belly);
  const hg = new THREE.Group(); hg.position.set(0, 1.18, .42); inner.add(hg);
  hg.add(mesh(G.sphere, blue, .44));
  const f = face(hg, .44, { eyeSize: .34, iris: '#2a6ad0' });
  const beak = mesh(G.cone, mat('#ff9f1c'), .12, .3, .12); beak.rotation.x = Math.PI / 2; beak.position.set(0, -.12, .5); hg.add(beak);
  f.mouth.position.set(0, -.25, .42);
  const tuft = mesh(G.cone, blue, .08, .3, .08); tuft.position.set(0, .48, 0); tuft.rotation.x = -.4; hg.add(tuft);
  const tail = mesh(G.cone, mat('#3f8fcf'), .25, .6, .1); tail.rotation.x = -Math.PI / 2 - .4; tail.position.set(0, .8, -.8); inner.add(tail);
  const wings = [];
  for (const s of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(s * .5, .82, 0); inner.add(piv);
    const w = mesh(G.sphere, mat('#3f8fcf'), .55, .1, .35); w.position.x = s * .45; piv.add(w);
    piv.userData.side = s; wings.push(piv);
  }
  for (const s of [-1, 1]) { const l = mesh(G.cyl, mat('#ff9f1c'), .04, .4, .04); l.position.set(s * .2, .15, 0); inner.add(l); }
  return { group: g, inner, wings, mouth: f.mouth, eyes: f.eyes, flies: true, height: 0, bird: true };
}

// ---------- سوسک ----------
export function makeBeetle(color = '#3fae5a') {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const shell = new THREE.Mesh(new THREE.SphereGeometry(.6, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(color, { roughness: .2, metalness: .35 }));
  shell.scale.set(1, .85, 1.25); shell.position.y = .3; shell.castShadow = true; inner.add(shell);
  const line = mesh(G.cyl, M.black, .02, 1.45, .02); line.rotation.x = Math.PI / 2; line.position.set(0, .8, -.02); line.scale.y = 1.4; inner.add(line);
  const hg = new THREE.Group(); hg.position.set(0, .45, .75); inner.add(hg);
  hg.add(mesh(G.sphere, mat('#2a2420'), .34));
  const f = face(hg, .34, { eyeSize: .42, iris: '#3a2a1a' });
  antennae(hg, .3, '#222');
  const legs = [];
  for (const z of [-.35, 0, .35]) for (const s of [-1, 1]) {
    const l = mesh(G.cyl, M.leg, .04, .6, .04); l.position.set(s * .6, .2, z); l.rotation.z = s * 1.1; inner.add(l); legs.push(l);
  }
  return { group: g, inner, wings: [], legs, mouth: f.mouth, eyes: f.eyes, flies: false, height: 0 };
}

// ---------- کارخانه‌ی شخصیت: هم‌شکل با تصاویر بازی ----------
export function makeChar(kind, opts = {}) {
  switch (kind) {
    case 'hutch': return makeBee({ c1: '#ffcb1f', c2: '#1d140c', skin: '#ffe2c6', hood: true, hair: '#7a4a24', iris: '#3b82d6', eyeSize: .44, scarf: '#e0352b', gloves: true, boots: '#e8b21a', antTip: '#ffd21f', scale: .9 });
    case 'mother': return makeBee({ c1: '#ffc21f', c2: '#2a1a0c', skin: '#ffe4cc', hood: true, hair: '#8a4f28', longHair: true, iris: '#3b82d6', crown: true, cape: '#b9a2e0', gloves: true, scale: 1.3, wingScale: 1.15, eyeSize: .4 });
    case 'oldbee': return makeBee({ c1: '#efdc96', c2: '#6a5338', skin: '#f6e3a8', brows: true, mustache: true, cane: true, glasses: true, gloves: true, iris: '#5b3a1e', scale: 1.05 });
    case 'guard': return makeBee({ c1: '#ffc21f', c2: '#1d140c', skin: '#ffe0c2', hair: '#6a3f1e', helmet: true, scarf: '#d8342a', gloves: true, iris: '#3b6fc0', scale: 1.15 });
    case 'leader': return makeBee({ c1: '#ffc23d', c2: '#2a1a0c', skin: '#f6d3b0', hood: true, hair: '#2e2018', pack: true, scarf: '#2f7fd8', gloves: true, iris: '#5b3a1e', scale: 1.1 });
    case 'hornet': return makeBee({ c1: '#d4471a', c2: '#160c08', head: '#b7361a', angry: true, glowEyes: true, mandibles: true, horns: true, wingColor: '#c9a48a', bigSting: true, antTip: '#6a1a08', cheeks: false, stripes: 3, scale: 1.05 });
    case 'ant': return makeAnt();
    case 'caterpillar': return makeCaterpillar();
    case 'bird': return makeBird();
    case 'beetle': return makeBeetle(opts.color);
    default: return makeBee({ c1: '#ffcb1f', c2: '#1d140c', skin: '#ffe2c6', hood: true, hair: '#f2c94c', scarf: '#3aa84a', gloves: true, iris: '#3b82d6', scale: .95 });
  }
}
