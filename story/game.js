// =====================================================================
// هاچ زنبور عسل — نسخه‌ی داستانی دوبعدی
// یک حلقه‌ی requestAnimationFrame، بوم دوبعدی، رابط کاربری HTML
// =====================================================================
(function () {
  'use strict';
  var DATA = window.HUTCH_DATA, SPEAKERS = DATA.SPEAKERS, KINDS = DATA.KINDS, LEVELS = DATA.LEVELS;
  var AU = window.HAudio;
  var WH = 520, GY = 455, FONT = 'Vazirmatn, Tahoma, "DejaVu Sans", sans-serif';
  var $ = function (id) { return document.getElementById(id); };
  var cv = $('c'), ctx = cv.getContext('2d');
  var W = 960, H = 540, DPR = 1, SC = 1, OY = 0, VW = 960;

  // ---------------- utils ----------------
  var FA = '۰۱۲۳۴۵۶۷۸۹';
  function fa(n) { return String(n).replace(/\d/g, function (d) { return FA[d]; }); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hexA(h, a) { var n = parseInt(h.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }
  function show(id) { $(id).classList.remove('hidden'); }
  function hide(id) { $(id).classList.add('hidden'); }

  // ---------------- assets ----------------
  var ART = ['hutch', 'wasp', 'mother', 'ant', 'caterpillar', 'bird', 'oldbee', 'guard', 'beetle', 'beetle2', 'leader', 'workerbee'];
  var BGS = ['bg_hive', 'bg_forest', 'bg_storm', 'bg_yellow', 'bg_dry', 'bg_valley', 'bg_night', 'bg_home', 'meadow'];
  var IMG = {}, loaded = 0, total = ART.length + BGS.length, ready = false;
  function loadAll(done) {
    function one(name, ext) {
      var im = new Image();
      im.onload = im.onerror = function () { loaded++; $('loadPct').textContent = fa(Math.round(loaded / total * 100)); if (loaded === total) done(); };
      im.src = 'assets/' + name + '.' + ext; IMG[name] = im;
    }
    ART.forEach(function (n) { one(n, 'png'); });
    BGS.forEach(function (n) { one(n, 'jpg'); });
  }
  function makeVariants() {
    // purple beetle for chapter 7 (hue-rotated once)
    var b = IMG.beetle, c = document.createElement('canvas');
    c.width = b.naturalWidth || 1; c.height = b.naturalHeight || 1;
    var x = c.getContext('2d');
    try { x.filter = 'hue-rotate(150deg) saturate(1.2)'; } catch (e) {}
    x.drawImage(b, 0, 0); IMG.beetle3 = c;
  }
  function natW(im) { return im.naturalWidth || im.width; }
  function natH(im) { return im.naturalHeight || im.height; }

  // baked sprites at exact on-screen pixel size
  var BAKE = {};
  function spr(name, h) {
    var key = name + '|' + h, c = BAKE[key];
    if (c) return c;
    var im = IMG[name]; if (!im || !natW(im)) return null;
    var ph = Math.max(2, Math.round(h * SC * DPR)), pw = Math.max(2, Math.round(ph * natW(im) / natH(im)));
    c = document.createElement('canvas'); c.width = pw; c.height = ph;
    var x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, pw, ph);
    c.ww = h * natW(im) / natH(im); // world width
    BAKE[key] = c; return c;
  }
  // draw sprite centred at world x,y with world height h
  function drawSpr(name, x, y, h, flip, rot, sx, sy, alpha) {
    var c = spr(name, h); if (!c) return;
    var w = c.ww;
    ctx.save(); ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    ctx.scale((flip ? -1 : 1) * (sx || 1), sy || 1);
    if (alpha != null) ctx.globalAlpha = alpha;
    ctx.drawImage(c, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  // glow sprite (radial) & light hole
  var GLOW = null, HOLE = null;
  function makeGlow() {
    GLOW = document.createElement('canvas'); GLOW.width = GLOW.height = 128;
    var g = GLOW.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,240,170,1)'); gr.addColorStop(0.25, 'rgba(255,215,90,.55)'); gr.addColorStop(1, 'rgba(255,200,60,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    HOLE = document.createElement('canvas'); HOLE.width = HOLE.height = 128;
    g = HOLE.getContext('2d'); gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.5, 'rgba(0,0,0,.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }
  function glow(x, y, r, a) { ctx.globalAlpha = a; ctx.drawImage(GLOW, x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1; }

  // ---------------- resize ----------------
  var BG = null, MBG = null, SETP = null, STRIP = null, FSTRIP = null, FOG = null, MASK = null, VIG = null;
  function resize() {
    var vw = window.innerWidth, vh = window.innerHeight;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = vw; H = vh;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    SC = Math.min(H / WH, W / 480);
    OY = Math.max(0, (H - WH * SC) * 0.42);
    VW = W / SC;
    BAKE = {};
    BG = null; MBG = null; SETP = null; STRIP = null; FSTRIP = null; FOG = null; MASK = null; VIG = null;
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------------- state ----------------
  var S = {
    mode: 'loading', li: 0, L: null, step: -1, t: 0, hearts: 3, god: false,
    cam: 0, dark: 0, cold: 0, flash: 0, completeT: 0, wind: 0, unlocked: 0, sv: {},
  };
  try { S.unlocked = clamp(parseInt(localStorage.getItem('hutch2d_unlocked') || '0', 10) || 0, 0, 9); } catch (e) {}

  var P = { x: 0, y: 0, vx: 0, vy: 0, kx: 0, ky: 0, face: 1, inv: 0, cool: 0 };
  var props = [], propById = {}, npcs = [], npcById = {}, pickups = [], wasps = [], spiders = [];
  var STINGS = [], PARTS = [], partIdx = 0;
  for (var i0 = 0; i0 < 24; i0++) STINGS.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, life: 0 });
  for (i0 = 0; i0 < 420; i0++) PARTS.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, c: '#fff', s: 3, g: 0, k: 0 });
  var RAIN = new Float32Array(180 * 3);
  var bolt = { t: 0, pts: [], next: 4 };

  function part(x, y, vx, vy, life, c, s, g, k) {
    var p = PARTS[partIdx]; partIdx = (partIdx + 1) % PARTS.length;
    p.on = true; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = life; p.max = life; p.c = c; p.s = s; p.g = g || 0; p.k = k || 0;
  }
  function burst(x, y, n, c, sp, s) { for (var i = 0; i < n; i++) { var a = Math.random() * 6.283, v = rnd(sp * 0.3, sp); part(x, y, Math.cos(a) * v, Math.sin(a) * v, rnd(0.4, 0.9), c, s || 3, 200); } }

  // ---------------- level build ----------------
  function buildLevel(i) {
    S.li = i; var L = S.L = LEVELS[i];
    S.step = -1; S.sv = {}; S.dark = 0; S.cold = L.cold ? 15 : 0; S.flash = 0; S.hearts = 3; S.wind = 0; S.reunion = false; S.completeT = 0;
    P.x = L.start[0]; P.y = L.start[1]; P.vx = P.vy = P.kx = P.ky = 0; P.face = 1; P.inv = 0; P.cool = 0;
    props = []; propById = {}; npcs = []; npcById = {}; pickups = []; wasps = []; spiders = [];
    STINGS.forEach(function (s) { s.on = false; }); PARTS.forEach(function (p) { p.on = false; });
    L.props.forEach(function (d) {
      var p = { type: d.type, id: d.id, x: d.x, y: d.y, s: d.s || 1, r: d.r || 40, hp: d.hp || 1, maxhp: d.hp || 1, broken: false, rot: 0, lit: false, hitT: 0, t: 0, ph: Math.random() * 6 };
      if (p.type === 'seed') p.y = GY - p.r + 6;
      if (p.type === 'stone') p.y = GY - 44;
      props.push(p); if (p.id) propById[p.id] = p;
    });
    L.npcs.forEach(function (d) {
      var K = KINDS[d.kind];
      var n = { id: d.id, kind: d.kind, K: K, h: K.h, x: d.x, y: d.y != null ? d.y : GY - K.h / 2 + 8, hx: d.x, hy: 0, hidden: false,
        wander: !!d.wander, wr: d.r || 220, follow: false, trapped: !!d.trapped, crying: !!d.crying, ph: Math.random() * 6, faceR: K.right, climb: 0, jolt: 0 };
      n.hy = n.y; npcs.push(n); npcById[n.id] = n;
    });
    var homes = L.waspHomes || [];
    for (var k = 0; k < (L.wasps || 0); k++) { var hh = homes[k] || [L.W * (k + 1) / (L.wasps + 1), 220]; wasps.push(newWasp(hh[0], hh[1], 'patrol')); }
    (L.spiders || []).forEach(function (x) { spiders.push({ x: x, len: rnd(170, 250), ph: Math.random() * 6, hp: 2, dead: false, vy: 0, y: 0, hitT: 0, rt: 0 }); });
    for (k = 0; k < RAIN.length; k += 3) { RAIN[k] = Math.random() * 2000; RAIN[k + 1] = Math.random() * 1200; RAIN[k + 2] = rnd(700, 1000); }
    S.cam = clamp(P.x - VW * 0.4, 0, Math.max(0, L.W - VW));
    BG = null; SETP = null; STRIP = null; FSTRIP = null; FOG = null;
    AU.setMood(L.mood);
  }
  function newWasp(x, y, mode) {
    return { x: x, y: y, vx: 0, vy: 0, hp: 2, st: 0, stun: 0, hx: x, hy: y, mode: mode, rot: 0, hitT: 0, ph: Math.random() * 6, dead: false, respawn: 0, flee: false, tgt: Math.random() < 0.5 ? 1 : 0 };
  }

  // ---------------- steps ----------------
  function curStep() { return S.L && S.L.steps[S.step]; }
  function enterStep(i) {
    S.step = i; S.sv = {};
    var st = curStep();
    if (!st) { S.completeT = 0.9; S.mode = 'play'; return; }
    switch (st.type) {
      case 'dialog':
        if (st.release) { var b = npcById[st.release]; if (b) { b.trapped = false; } }
        if (st.reunion) S.reunion = true;
        openDialog(st.lines, function () { enterStep(S.step + 1); });
        break;
      case 'talk': break;
      case 'collect':
        var r = rng(S.li * 97 + i * 13 + 5), a = st.area;
        for (var k = 0; k < st.count; k++) {
          var fx = a[0] + (a[1] - a[0]) * (k + 0.5) / st.count + (r() - 0.5) * 120;
          pickups.push({ kind: st.kind, x: fx, y: a[2] + r() * (a[3] - a[2]), taken: false, ph: r() * 6, hue: Math.floor(r() * 4) });
        }
        S.sv.got = 0;
        break;
      case 'reach':
        S.sv.d0 = Math.max(1, dist(P.x, P.y, st.x, st.y));
        if (st.follow) { var f = npcById[st.follow]; if (f) { f.follow = true; f.trapped = false; } }
        break;
      case 'escort': npcById[st.npc].follow = true; S.sv.d0 = Math.max(1, Math.abs(npcById[st.npc].x - st.x)); break;
      case 'push': S.sv.x0 = propById[st.obj].x; break;
      case 'break': S.sv.n = 0; break;
      case 'survive':
        S.sv.t = st.time; S.sv.spawn = 0.5;
        (st.hide || []).forEach(function (id) { if (npcById[id]) npcById[id].hidden = true; });
        break;
    }
    hudDirty = true;
  }
  function stepDone() {
    var st = curStep();
    if (st && st.type !== 'dialog') { toast('✔ هدف انجام شد'); AU.play('chime'); }
    enterStep(S.step + 1);
  }

  // current objective target (world point) for the arrow
  function target() {
    var st = curStep(); if (!st || S.completeT > 0) return null;
    switch (st.type) {
      case 'talk': var n = npcById[st.npc]; return n && !n.hidden ? { x: n.x, y: n.y - n.h * 0.5 } : null;
      case 'reach': return { x: st.x, y: st.y };
      case 'collect':
        var best = null, bd = 1e9;
        for (var i = 0; i < pickups.length; i++) { var p = pickups[i]; if (p.taken) continue; var d = Math.abs(p.x - P.x) + Math.abs(p.y - P.y) * 0.5; if (d < bd) { bd = d; best = p; } }
        return best ? { x: best.x, y: best.y - 20 } : null;
      case 'escort': var c = npcById[st.npc]; return Math.abs(c.x - P.x) > 420 ? { x: c.x, y: c.y - 40 } : { x: st.x, y: st.y - 70 };
      case 'push': var sd = propById[st.obj]; return { x: P.x > sd.x - 20 ? sd.x - 70 : st.toX, y: P.x > sd.x - 20 ? sd.y : sd.y - 60 };
      case 'break':
        for (var j = 0; j < props.length; j++) { var q = props[j]; if (q.type === st.kind && !q.broken) return { x: q.x, y: q.y }; }
        return null;
      case 'survive': if (st.guard) { var g = npcById[st.guard]; if (Math.abs(g.x - P.x) > 500) return { x: g.x, y: g.y }; } return null;
    }
    return null;
  }
  function progress() {
    var st = curStep(); if (!st) return [1, ''];
    switch (st.type) {
      case 'collect': return [S.sv.got / st.count, fa(S.sv.got) + '/' + fa(st.count)];
      case 'survive': return [1 - S.sv.t / st.time, fa(Math.ceil(S.sv.t)) + ' ثانیه'];
      case 'break':
        var tot = 0, hp = 0, mx = 0;
        props.forEach(function (p) { if (p.type === st.kind) { tot++; hp += p.broken ? 0 : p.hp; mx += p.maxhp; } });
        return [1 - hp / Math.max(1, mx), st.kind === 'vine' ? fa(S.sv.n) + '/' + fa(st.count) : fa(Math.round((1 - hp / Math.max(1, mx)) * 100)) + '٪'];
      case 'push': var sd = propById[st.obj], pr = clamp((sd.x - S.sv.x0) / (st.toX - S.sv.x0), 0, 1); return [pr, fa(Math.round(pr * 100)) + '٪'];
      case 'escort': var c = npcById[st.npc], pe = clamp(1 - (Math.abs(c.x - st.x) - st.r) / S.sv.d0, 0, 1); return [pe, fa(Math.round(pe * 100)) + '٪'];
      case 'reach': var pr2 = clamp(1 - dist(P.x, P.y, st.x, st.y) / S.sv.d0, 0, 1); return [pr2, fa(Math.round(pr2 * 100)) + '٪'];
      case 'talk': return [0, '💬'];
    }
    return [0, ''];
  }
  var STEP_ICON = { talk: '💬', collect: '🌼', reach: '📍', escort: '🐛', push: '🌰', break: '🗡️', survive: '🛡️', dialog: '📖' };

  // ---------------- dialog ----------------
  var D = { on: false, lines: null, i: 0, shown: 0, full: '', cb: null, pitch: 0, blipT: 0 };
  function openDialog(lines, cb) {
    D.on = true; D.lines = lines; D.cb = cb; S.mode = 'dialog';
    show('dlg'); hide('btnSting'); hide('btnTalk');
    setLine(0);
  }
  function setLine(i) {
    D.i = i; var ln = D.lines[i], sp = SPEAKERS[ln[0]] || SPEAKERS.nar;
    D.full = ln[1]; D.shown = 0; D.pitch = sp.pitch; D.blipT = 0;
    var box = $('dlgBox'), img = $('dlgImg');
    box.classList.toggle('left', ln[0] === 'hutch');
    box.classList.toggle('narr', !sp.img);
    $('dlgName').textContent = sp.name;
    if (sp.img) {
      img.style.display = ''; $('dlgIcon').style.display = 'none';
      img.src = 'assets/' + (sp.img === 'beetle3' ? 'beetle' : sp.img) + '.png';
      // hutch (left side) should look right, others (right side) should look left
      var wantRight = ln[0] === 'hutch';
      img.classList.toggle('flip', wantRight !== sp.right);
      img.parentNode.classList.remove('nar');
    } else {
      img.style.display = 'none'; $('dlgIcon').style.display = ''; $('dlgIcon').textContent = sp.icon;
      img.parentNode.classList.add('nar');
    }
    $('dlgText').textContent = '';
    $('dlgCount').textContent = fa(i + 1) + ' / ' + fa(D.lines.length);
    $('dlgNext').classList.add('wait');
  }
  function updDialog(dt) {
    if (!D.on || D.shown >= D.full.length) return;
    var prev = Math.floor(D.shown);
    D.shown = Math.min(D.full.length, D.shown + dt * 42);
    var now = Math.floor(D.shown);
    if (now !== prev) {
      $('dlgText').textContent = D.full.slice(0, now);
      D.blipT -= (now - prev);
      if (D.blipT <= 0) { var ch = D.full.charAt(now - 1); if (ch !== ' ') { AU.blip(D.pitch); D.blipT = 3; } }
    }
    if (D.shown >= D.full.length) $('dlgNext').classList.remove('wait');
  }
  function advance() {
    if (!D.on) return;
    if (D.shown < D.full.length) { D.shown = D.full.length; $('dlgText').textContent = D.full; $('dlgNext').classList.remove('wait'); return; }
    AU.play('click');
    if (D.i + 1 < D.lines.length) setLine(D.i + 1); else closeDialog();
  }
  function closeDialog() {
    D.on = false; hide('dlg'); S.mode = 'play'; touchUI();
    var cb = D.cb; D.cb = null; if (cb) cb();
  }
  function skipDialog() { if (D.on) { AU.play('click'); closeDialog(); } }

  // ---------------- toasts ----------------
  function toast(text, cls) {
    var d = document.createElement('div'); d.className = 'toast' + (cls ? ' ' + cls : ''); d.textContent = text;
    $('toasts').appendChild(d); setTimeout(function () { d.remove(); }, 2300);
  }

  // ---------------- input ----------------
  var keys = {}, stingHeld = false, isTouch = false;
  var joy = { on: false, id: -1, ox: 0, oy: 0, x: 0, y: 0, dx: 0, dy: 0 };
  function gesture() { AU.init(); }
  window.addEventListener('keydown', function (e) {
    gesture(); keys[e.code] = true;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(e.code) >= 0) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') onConfirm();
    else if (e.code === 'Escape' || e.code === 'KeyP') onPause();
    else if (e.code === 'KeyE') tryTalk();
    else if (e.code === 'Space' && S.mode === 'dialog') advance();
  });
  window.addEventListener('keyup', function (e) { keys[e.code] = false; });
  window.addEventListener('blur', function () { keys = {}; stingHeld = false; joy.on = false; });
  function onConfirm() {
    if (S.mode === 'dialog') advance();
    else if (S.mode === 'intro') beginLevel();
    else if (S.mode === 'complete') nextChapter();
    else if (S.mode === 'menu') $('mPlay').click();
    else if (S.mode === 'paused') resume();
    else if (S.mode === 'dead') retry();
  }
  function onPause() {
    if (S.mode === 'play' || S.mode === 'dialog') pause();
    else if (S.mode === 'paused') resume();
    else if (S.mode === 'select' || S.mode === 'help') toMenu();
  }
  cv.addEventListener('pointerdown', function (e) {
    gesture(); if (e.pointerType === 'touch') setTouch();
    if (S.mode !== 'play') return;
    // Keep steering with the same finger until it releases or cancels.
    if (joy.on && e.pointerId !== joy.id) { e.preventDefault(); return; }
    if (e.pointerType === 'mouse' && e.button === 0 && !isTouch) { /* mouse: drag to fly too */ }
    joy.on = true; joy.id = e.pointerId; joy.ox = joy.x = e.clientX; joy.oy = joy.y = e.clientY; joy.dx = joy.dy = 0;
    try { cv.setPointerCapture(e.pointerId); } catch (er) {}
    e.preventDefault();
  });
  cv.addEventListener('pointermove', function (e) {
    if (!joy.on || e.pointerId !== joy.id) return;
    joy.x = e.clientX; joy.y = e.clientY;
    var dx = joy.x - joy.ox, dy = joy.y - joy.oy, d = Math.sqrt(dx * dx + dy * dy), R = 56;
    if (d > R) { joy.ox = joy.x - dx / d * R; joy.oy = joy.y - dy / d * R; d = R; dx = joy.x - joy.ox; dy = joy.y - joy.oy; }
    joy.dx = dx / R; joy.dy = dy / R;
  });
  function joyEnd(e) { if (e.pointerId === joy.id) { joy.on = false; joy.dx = joy.dy = 0; } }
  cv.addEventListener('pointerup', joyEnd); cv.addEventListener('pointercancel', joyEnd);
  function setTouch() { if (!isTouch) { isTouch = true; document.body.classList.add('touch'); touchUI(); } }
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) { isTouch = true; document.body.classList.add('touch'); }
  function touchUI() {
    if (isTouch && S.mode === 'play') show('btnSting'); else hide('btnSting');
  }
  var bs = $('btnSting');
  bs.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); gesture(); stingHeld = true; bs.classList.add('on'); sting(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { bs.addEventListener(ev, function () { stingHeld = false; bs.classList.remove('on'); }); });
  $('btnTalk').addEventListener('pointerdown', function (e) { e.preventDefault(); tryTalk(); });
  $('dlgBox').addEventListener('pointerdown', function (e) { if (e.target.closest('#dlgSkip')) return; e.preventDefault(); gesture(); advance(); });
  $('dlgSkip').addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); skipDialog(); });

  // gamepad
  var gpPrev = [];
  function pollPad() {
    var pads = navigator.getGamepads ? navigator.getGamepads() : null, gp = pads && pads[0];
    if (!gp) return null;
    var b = gp.buttons, pr = function (i) { return b[i] && b[i].pressed; }, ed = function (i) { var v = pr(i), was = gpPrev[i]; gpPrev[i] = v; return v && !was; };
    if (ed(0)) { gesture(); if (S.mode === 'play') sting(); else onConfirm(); }
    if (ed(1)) skipDialog();
    if (ed(9)) onPause();
    var ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    if (pr(14)) ax = -1; if (pr(15)) ax = 1; if (pr(12)) ay = -1; if (pr(13)) ay = 1;
    return { x: Math.abs(ax) > 0.2 ? ax : 0, y: Math.abs(ay) > 0.2 ? ay : 0, fire: pr(0) || pr(7) };
  }

  // ---------------- player actions ----------------
  function sting() {
    if (S.mode !== 'play' || P.cool > 0) return;
    P.cool = 0.26;
    var s = null; for (var i = 0; i < STINGS.length; i++) if (!STINGS[i].on) { s = STINGS[i]; break; }
    if (!s) return;
    var sx = P.x + P.face * 30, sy = P.y + 10, vx = P.face * 640, vy = 0;
    // gentle auto-aim toward the nearest target in front
    var best = 1e9, ty = 0, found = false;
    function cand(x, y) { var dx = (x - sx) * P.face; if (dx < 20 || dx > 560) return; var dy = y - sy; if (Math.abs(dy) > dx * 0.75) return; var d = dx + Math.abs(dy); if (d < best) { best = d; ty = dy / dx; found = true; } }
    for (i = 0; i < wasps.length; i++) if (!wasps[i].dead) cand(wasps[i].x, wasps[i].y);
    for (i = 0; i < spiders.length; i++) if (!spiders[i].dead) cand(spiders[i].x, spiders[i].y);
    var st = curStep();
    if (st && st.type === 'break') for (i = 0; i < props.length; i++) if (props[i].type === st.kind && !props[i].broken) cand(props[i].x, props[i].y);
    if (found) vy = ty * 640;
    s.on = true; s.x = sx; s.y = sy; s.vx = vx; s.vy = vy; s.life = 0.85;
    AU.play('sting');
  }
  function hurt(fromX, fromY) {
    if (P.inv > 0 || S.god) return;
    S.hearts--; P.inv = 1.6; hudDirty = true;
    var dx = P.x - fromX, dy = P.y - fromY, d = Math.sqrt(dx * dx + dy * dy) || 1;
    P.kx = dx / d * 420; P.ky = dy / d * 320;
    AU.play('hurt'); burst(P.x, P.y, 10, '#ff6b81', 220, 3);
    if (S.hearts <= 0) { S.mode = 'dead'; show('scrDead'); touchUI(); }
  }
  function tryTalk() {
    var st = curStep(); if (S.mode !== 'play' || !st || st.type !== 'talk') return;
    var n = npcById[st.npc]; if (n && dist(P.x, P.y, n.x, n.y) < 200) startTalk(st);
  }
  function startTalk(st) { openDialog(st.lines, function () { stepDone(); }); }

  // ---------------- update ----------------
  var hudDirty = true;
  function update(dt) {
    S.t += dt;
    var L = S.L;
    var pad = pollPad();
    if (S.mode === 'dialog') updDialog(dt);
    if (!L || (S.mode !== 'play' && S.mode !== 'dialog')) return;
    var playing = S.mode === 'play';
    var st = curStep();

    // ----- player -----
    if (playing) {
      var ix = 0, iy = 0;
      if (keys.ArrowLeft || keys.KeyA) ix -= 1; if (keys.ArrowRight || keys.KeyD) ix += 1;
      if (keys.ArrowUp || keys.KeyW) iy -= 1; if (keys.ArrowDown || keys.KeyS) iy += 1;
      if (ix || iy) { var m = Math.sqrt(ix * ix + iy * iy); ix /= m; iy /= m; }
      else if (joy.on) { ix = joy.dx; iy = joy.dy; }
      else if (pad) { ix = pad.x; iy = pad.y; }
      var spd = 310;
      P.vx += (ix * spd - P.vx) * Math.min(1, dt * 7);
      P.vy += (iy * spd - P.vy) * Math.min(1, dt * 7);
      if (ix > 0.15) P.face = 1; else if (ix < -0.15) P.face = -1;
      if (stingHeld || keys.Space || (pad && pad.fire)) sting();
    } else { P.vx *= 0.85; P.vy *= 0.85; }
    // wind
    var windV = 0;
    if (L.wind) { S.wind = -70 - Math.max(0, Math.sin(S.t * 0.45) * Math.sin(S.t * 1.3)) * 110; windV = playing ? S.wind : 0; }
    P.x += (P.vx + P.kx + windV) * dt; P.y += (P.vy + P.ky) * dt;
    P.kx *= Math.pow(0.02, dt); P.ky *= Math.pow(0.02, dt);
    P.x = clamp(P.x, 40, L.W - 40); P.y = clamp(P.y, 40, GY + 15);
    P.inv = Math.max(0, P.inv - dt); P.cool = Math.max(0, P.cool - dt);

    // camera
    var tc = P.x - VW * 0.5 + P.face * VW * 0.12;
    S.cam += (tc - S.cam) * Math.min(1, dt * 3.2);
    S.cam = VW >= L.W ? (L.W - VW) / 2 : clamp(S.cam, 0, L.W - VW);

    // ----- npcs -----
    for (var i = 0; i < npcs.length; i++) {
      var n = npcs[i]; if (n.hidden) continue;
      n.jolt = Math.max(0, n.jolt - dt);
      if (n.climb > 0) {
        n.climb = Math.max(0, n.climb - dt);
        var br = propById.branch; var k = 1 - n.climb / 1.6;
        n.x = n.cx0 + (br.x + 150 - n.cx0) * k; n.y = n.cy0 + (222 - n.cy0) * k;
        if (n.climb === 0) { n.hx = n.x; n.hy = n.y; n.onBranch = true; }
      } else if (n.follow && playing) {
        var fx = P.x - P.face * 95, fy = n.K.ground ? GY - n.h / 2 + 8 : P.y + 25;
        var dx = fx - n.x, dy = fy - n.y, d = Math.sqrt(dx * dx + dy * dy);
        var cap = (n.K.ground ? 175 : 330) * dt;
        if (d > 8) { var mv = Math.min(d, cap, d * dt * 3); n.x += dx / d * mv; n.y += dy / d * mv; }
        n.hx = n.x; n.hy = n.y;
      } else if (n.wander) {
        n.ph += dt;
        n.x = n.hx + Math.sin(n.ph * 0.5) * n.wr * 0.6; n.y = n.hy + Math.sin(n.ph * 0.9) * 40;
      }
      if (st && st.type === 'push' && st.helper === n.id) { var sd = propById[st.obj]; n.x += (sd.x - 80 - n.x) * Math.min(1, dt * 5); n.hx = n.x; }
    }

    // ----- pickups -----
    for (i = 0; i < pickups.length; i++) {
      var pk = pickups[i]; if (pk.taken) continue; pk.ph += dt * 3;
      if (playing && dist(pk.x, pk.y, P.x, P.y) < 52) {
        pk.taken = true; S.sv.got = (S.sv.got || 0) + 1; hudDirty = true;
        AU.play(pk.kind === 'dew' ? 'dew' : 'collect'); burst(pk.x, pk.y, 12, pk.kind === 'dew' ? '#9fe3ff' : '#ffd23f', 180, 3);
      }
    }

    // ----- stings -----
    for (i = 0; i < STINGS.length; i++) {
      var s = STINGS[i]; if (!s.on) continue;
      s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
      if (s.life <= 0) { s.on = false; continue; }
      if (Math.random() < 0.5) part(s.x - s.vx * 0.02, s.y, 0, 0, 0.25, 'rgba(255,240,170,.8)', 2);
      for (var j = 0; j < wasps.length && s.on; j++) {
        var w = wasps[j]; if (w.dead || w.flee) continue;
        if (Math.abs(w.x - s.x) < 38 && Math.abs(w.y - s.y) < 28) { s.on = false; hitWasp(w, s.vx > 0 ? 1 : -1); }
      }
      for (j = 0; j < spiders.length && s.on; j++) {
        var sp = spiders[j]; if (sp.dead) continue;
        if (dist(sp.x, sp.y, s.x, s.y) < 32) { s.on = false; sp.hp--; sp.hitT = 0.15; AU.play('hit'); burst(sp.x, sp.y, 6, '#222', 150, 3); if (sp.hp <= 0) { sp.dead = true; sp.vy = -80; sp.rt = 14; AU.play('kill'); } }
      }
      if (s.on && st && st.type === 'break') {
        for (j = 0; j < props.length; j++) {
          var q = props[j]; if (q.type !== st.kind || q.broken) continue;
          var rr = q.type === 'stone' ? 66 : 38;
          if (dist(q.x, q.y, s.x, s.y) < rr) {
            s.on = false; q.hp--; q.hitT = 0.18; hudDirty = true;
            if (q.type === 'stone') { AU.play('crack'); burst(q.x, q.y, 8, '#9a9488', 200, 4); }
            else { AU.play('snap'); burst(q.x, q.y, 6, '#4caf50', 160, 3); }
            if (q.hp <= 0) breakProp(q);
            break;
          }
        }
      }
    }

    // ----- wasps -----
    var surv = st && st.type === 'survive' && playing;
    if (surv) {
      var near = !st.guard || Math.abs(npcById[st.guard].x - P.x) < 600;
      if (near) S.sv.t = Math.max(0, S.sv.t - dt);
      S.sv.far = !near; hudDirty = true;
      S.sv.spawn -= dt;
      var alive = 0; for (i = 0; i < wasps.length; i++) if (!wasps[i].dead && wasps[i].mode === 'swarm' && !wasps[i].flee) alive++;
      if (S.sv.spawn <= 0 && alive < st.max && S.sv.t > 1.5) {
        S.sv.spawn = rnd(0.9, 1.6);
        var side = Math.random() < 0.5 ? -1 : 1, cx = st.guard ? npcById[st.guard].x : P.x;
        var nw = newWasp(clamp(cx + side * (VW * 0.55 + 60), 20, L.W - 20), rnd(70, 380), 'swarm');
        if (!st.guard) nw.tgt = 0;
        wasps.push(nw);
      }
      if (S.sv.t <= 0) {
        for (i = 0; i < wasps.length; i++) if (wasps[i].mode === 'swarm') wasps[i].flee = true;
        stepDone();
      }
    }
    var closest = 1e9;
    for (i = wasps.length - 1; i >= 0; i--) {
      w = wasps[i];
      w.hitT = Math.max(0, w.hitT - dt);
      if (w.dead) {
        w.vy += 700 * dt; w.y += w.vy * dt; w.x += w.vx * dt; w.rot += 9 * dt;
        if (w.y > WH + 120) {
          if (w.mode === 'patrol') { w.respawn -= dt; if (w.respawn <= 0 && Math.abs(P.x - w.hx) > VW * 0.7) { var r2 = newWasp(w.hx, w.hy, 'patrol'); wasps[i] = r2; } }
          else wasps.splice(i, 1);
        }
        continue;
      }
      if (w.flee) { w.y -= 260 * dt; w.x += (w.x < P.x ? -1 : 1) * 200 * dt; if (w.y < -100) wasps.splice(i, 1); continue; }
      if (!playing) continue;
      w.ph += dt;
      var dd = dist(w.x, w.y, P.x, P.y); if (dd < closest) closest = dd;
      if (w.stun > 0) { w.stun -= dt; w.x += w.vx * dt; w.y += w.vy * dt; w.vx *= Math.pow(0.05, dt); w.vy *= Math.pow(0.05, dt); continue; }
      var tx, ty, spd2 = 135;
      if (w.mode === 'swarm') {
        if (st && st.guard && w.tgt === 1) { var gl = npcById[st.guard]; tx = gl.x + Math.sin(w.ph * 1.7) * 90; ty = gl.y + Math.cos(w.ph * 1.3) * 60; }
        else { tx = P.x; ty = P.y; }
        spd2 = 150;
      } else {
        if (dd < 380 && P.inv <= 0.8) { tx = P.x; ty = P.y; }
        else { tx = w.hx + Math.sin(w.ph * 0.7) * 160; ty = w.hy + Math.sin(w.ph * 1.6) * 60; spd2 = 90; }
      }
      var ddx = tx - w.x, ddy = ty - w.y + Math.sin(w.ph * 5) * 30, dl = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
      w.vx += (ddx / dl * spd2 - w.vx) * Math.min(1, dt * 2.5);
      w.vy += (ddy / dl * spd2 - w.vy) * Math.min(1, dt * 2.5);
      w.x += w.vx * dt; w.y += w.vy * dt; w.y = clamp(w.y, 30, GY);
      if (dd < 46) { hurt(w.x, w.y); w.stun = 0.5; w.vx = -(P.x - w.x) / (dd || 1) * 300; w.vy = -(P.y - w.y) / (dd || 1) * 200; }
      // wasps bump into the travelling group in chapter 8
      if (st && st.guard) for (j = 0; j < npcs.length; j++) { var gn = npcs[j]; if (gn.hidden) continue; if (dist(gn.x, gn.y, w.x, w.y) < 50) { gn.jolt = 0.4; w.stun = 0.5; w.vx = (w.x - gn.x) * 5; w.vy = -120; } }
    }
    AU.setWasp(clamp(1 - closest / 650, 0, 1));

    // ----- spiders -----
    for (i = 0; i < spiders.length; i++) {
      sp = spiders[i]; sp.hitT = Math.max(0, sp.hitT - dt);
      if (sp.dead) { sp.vy += 600 * dt; sp.y += sp.vy * dt; if (sp.y > WH + 80) { sp.rt -= dt; if (sp.rt <= 0 && Math.abs(P.x - sp.x) > VW * 0.7) { sp.dead = false; sp.hp = 2; } } continue; }
      sp.ph += dt; sp.y = sp.len + Math.sin(sp.ph * 1.2) * 95;
      if (playing && dist(sp.x, sp.y, P.x, P.y) < 40) hurt(sp.x, sp.y);
    }

    // ----- props anim -----
    for (i = 0; i < props.length; i++) {
      q = props[i]; q.hitT = Math.max(0, q.hitT - dt); q.t += dt;
      if (q.type === 'stone' && q.broken && Math.random() < dt * 40) part(q.x + rnd(-8, 8), GY - 20, rnd(-60, 60), rnd(-420, -300), rnd(0.7, 1.1), Math.random() < 0.5 ? '#8fd8ff' : '#d8f3ff', rnd(2.5, 4.5), 700, 1);
    }

    // ----- step logic -----
    if (playing && st && S.completeT <= 0) {
      switch (st.type) {
        case 'talk':
          var tn = npcById[st.npc];
          if (tn && !tn.hidden && dist(P.x, P.y, tn.x, tn.y) < 125) startTalk(st);
          break;
        case 'collect': if (S.sv.got >= st.count) stepDone(); break;
        case 'reach':
          if (st.light) { var lp = propById[st.light]; if (lp && !lp.lit && dist(P.x, P.y, lp.x, lp.y) < 120) { lp.lit = true; AU.play('light'); burst(lp.x, lp.y, 14, '#fff7a0', 160, 3); } }
          var fo = st.follow ? npcById[st.follow] : null;
          if (dist(P.x, P.y, st.x, st.y) < st.r && (!fo || dist(fo.x, fo.y, st.x, st.y) < st.r + 220)) {
            if (st.light) propById[st.light].lit = true;
            if (fo) { fo.follow = false; fo.hx = fo.x; fo.hy = fo.y; }
            stepDone();
          }
          break;
        case 'escort':
          var cn = npcById[st.npc];
          if (Math.abs(cn.x - st.x) < st.r + 60) {
            cn.follow = false; cn.climb = 1.6; cn.cx0 = cn.x; cn.cy0 = cn.y; cn.crying = false;
            burst(cn.x, cn.y - 30, 10, '#9cff8a', 150, 3);
            stepDone();
          }
          break;
        case 'push':
          var seed = propById[st.obj], rs = seed.r + 30;
          var ex = seed.x - P.x, ey = seed.y - P.y, ed = Math.sqrt(ex * ex + ey * ey) || 1;
          if (Math.abs(ey) < seed.r + 22 && ex > 0 && ex < rs) {
            // pushing from the left: the seed rolls right, Hutch stays behind it
            var need = rs - ex, mvx = Math.min(need, 230 * dt);
            seed.x += mvx; seed.rot += mvx / seed.r; P.x = seed.x - rs;
            if (mvx > 0.5) { if (Math.random() < 0.08) AU.play('push'); if (Math.random() < 0.3) part(seed.x - seed.r * 0.6, GY - 2, rnd(-60, -10), rnd(-60, -20), 0.6, 'rgba(190,150,90,.8)', 4, 120); }
          } else if (ed < rs) {
            var ov = rs - ed; P.x -= ex / ed * ov; P.y -= ey / ed * ov;
          }
          if (seed.x >= st.toX) { seed.x = st.toX; stepDone(); }
          break;
        case 'break':
          if (S.sv.n >= st.count) stepDone();
          break;
      }
    }
    if (S.completeT > 0 && playing) { S.completeT -= dt; if (S.completeT <= 0) levelComplete(); }

    // ----- weather / atmosphere -----
    if (L.dusk && S.step >= 2) { var tgtD = 0.12 + 0.42 * clamp((P.x - 600) / 2400, 0, 1); S.dark += (tgtD - S.dark) * Math.min(1, dt * 1.5); }
    if (L.rain) {
      bolt.next -= dt;
      if (bolt.next <= 0) {
        bolt.next = rnd(4, 9); bolt.t = 0.35; S.flash = 0.8;
        bolt.pts.length = 0; var bx = rnd(W * 0.1, W * 0.9), by = 0;
        while (by < H * 0.55) { bolt.pts.push(bx, by); bx += rnd(-40, 40); by += rnd(20, 50); }
        setTimeout(function () { AU.play('thunder'); }, 250);
      }
      bolt.t = Math.max(0, bolt.t - dt);
      AU.setRain(1, -S.wind / 180);
    }
    S.flash = Math.max(0, S.flash - dt * 2.2);
    if (L.cold && playing && st && st.type === 'reach') {
      var warm = false;
      for (i = 0; i < props.length; i++) { q = props[i]; if (q.type === 'lantern' && dist(q.x, q.y, P.x, P.y) < (q.lit ? 200 : 150)) warm = true; }
      S.cold = clamp(S.cold + (warm ? -38 : 7.5) * dt, 0, 100);
      if (S.cold >= 100) { S.cold = 55; if (!S.god) { hurt(P.x, P.y - 10); } toast('❄️ خیلی سرد است! به نور شب‌تاب‌ها نزدیک شو', 'info'); }
      hudDirty = true;
    }
    if (S.reunion && Math.random() < dt * 6) { var mo = npcById.mother; part(rnd(Math.min(mo.x, P.x) - 40, Math.max(mo.x, P.x) + 40), rnd(P.y - 40, P.y + 40), rnd(-15, 15), rnd(-70, -40), 2.4, '#ff4d7d', 9, -10, 2); }
    if (st && st.type === 'talk' && npcById.cat && npcById.cat.crying && Math.random() < dt * 3) { var cc = npcById.cat; part(cc.x + 18, cc.y - 18, rnd(-30, 30), -40, 0.9, '#7fd0ff', 3.5, 260, 1); }

    // ----- particles -----
    for (i = 0; i < PARTS.length; i++) { var p = PARTS[i]; if (!p.on) continue; p.life -= dt; if (p.life <= 0) { p.on = false; continue; } p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  }
  function hitWasp(w, dir) {
    w.hp--; w.hitT = 0.18;
    if (w.hp <= 0) { w.dead = true; w.vy = -160; w.vx = dir * 120; w.respawn = 10; AU.play('kill'); burst(w.x, w.y, 14, '#ffb703', 240, 3); }
    else { w.stun = 0.6; w.vx = dir * 330; w.vy = -90; AU.play('hit'); burst(w.x, w.y, 7, '#fff3b0', 180, 3); }
  }
  function breakProp(q) {
    q.broken = true; S.sv.n = (S.sv.n || 0) + 1; hudDirty = true;
    if (q.type === 'stone') { AU.play('water'); burst(q.x, q.y, 26, '#8d877c', 320, 5); burst(q.x, GY - 20, 20, '#8fd8ff', 260, 4); }
    else { burst(q.x, q.y, 14, '#5cbf4a', 220, 4); }
  }

  // ---------------- drawing helpers ----------------
  function setWorld() { ctx.setTransform(DPR * SC, 0, 0, DPR * SC, -S.cam * SC * DPR, OY * DPR); }
  function setScreen() { ctx.setTransform(DPR, 0, 0, DPR, 0, 0); }
  function circ(x, y, r, c) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill(); }
  function ell(x, y, rx, ry, c, rot) { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, 6.2832); ctx.fill(); }
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  // background: chapter image scaled to the world's screen height, mirrored-tiled, parallax
  function bakeBg(name, bh, crop, fade) {
    var im = IMG[name], sx0 = crop ? crop[0] : 0, sx1 = crop ? crop[1] : natW(im), sw = sx1 - sx0;
    var ph = Math.min(Math.round(bh * DPR), 1100), pw = Math.round(ph * sw / natH(im));
    var c = document.createElement('canvas'); c.width = pw; c.height = ph;
    var g = c.getContext('2d'); g.drawImage(im, sx0, 0, sw, natH(im), 0, 0, pw, ph);
    if (fade) { // soft right & top edges for a world-anchored set piece
      g.globalCompositeOperation = 'destination-in';
      var gr = g.createLinearGradient(0, 0, pw, 0); gr.addColorStop(0, '#000'); gr.addColorStop(0.62, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, pw, ph);
      if (OY > 2) { gr = g.createLinearGradient(0, 0, 0, ph); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.12, '#000'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, pw, ph); }
    }
    return { name: name, c: c, h: bh, w: bh * sw / natH(im) };
  }
  function tileBg(B, off) {
    var bw = B.w, k0 = Math.floor(off / bw);
    for (var k = k0; ; k++) {
      var x = k * bw - off; if (x > W) break;
      if (k & 1) { ctx.save(); ctx.translate(x + bw, 0); ctx.scale(-1, 1); ctx.drawImage(B.c, 0, 0, bw + 0.5, B.h); ctx.restore(); }
      else ctx.drawImage(B.c, x, 0, bw + 0.5, B.h);
    }
  }
  function drawBg(name, camX, par) {
    var bh = OY + WH * SC;
    if (!BG || BG.name !== name || BG.h !== bh) BG = bakeBg(name, bh, S.L && S.L.bgCrop);
    tileBg(BG, camX * SC * par);
  }
  // grass strips baked once per chapter/resize
  var TW = 900;
  function bakeStrip(L, front) {
    var top = front ? 470 : GY - 70, hgt = WH - top + 10, ph = Math.round(hgt * SC * DPR), pw = Math.round(TW * SC * DPR);
    var c = document.createElement('canvas'); c.width = pw; c.height = ph;
    var g = c.getContext('2d'); g.scale(SC * DPR, SC * DPR); g.translate(0, -top);
    var r = rng(front ? 77 : 11), gc = L.grass;
    function blade(x, base, h, col, lean, wdt) {
      g.fillStyle = col; g.beginPath(); g.moveTo(x - wdt, base); g.quadraticCurveTo(x + lean * 0.4, base - h * 0.6, x + lean, base - h); g.quadraticCurveTo(x + lean * 0.4 + 1, base - h * 0.5, x + wdt, base); g.fill();
    }
    function rep(fn) { for (var o = -TW; o <= TW; o += TW) fn(o); }
    if (!front) {
      var grd = g.createLinearGradient(0, GY - 10, 0, WH + 10); grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(0.35, hexA(gc[0], 0.55)); grd.addColorStop(1, hexA(gc[1], 0.95));
      g.fillStyle = grd; g.beginPath(); g.moveTo(0, WH + 10);
      for (var x = 0; x <= TW; x += 30) g.lineTo(x, GY - 4 + Math.sin(x * 0.02) * 5 + Math.sin(x * 0.007) * 4);
      g.lineTo(TW, WH + 10); g.closePath(); g.fill();
      for (var i = 0; i < 260; i++) { var bx = r() * TW, h = 18 + r() * 46, col = r() < 0.5 ? gc[0] : gc[1], ln = (r() - 0.5) * 22, wd = 2 + r() * 2.5; (function (bx, h, col, ln, wd) { rep(function (o) { blade(bx + o, GY + 12, h, col, ln, wd); }); })(bx, h, col, ln, wd); }
      var nf = Math.round(34 * (L.flowerDensity || 1));
      for (i = 0; i < nf; i++) {
        var fx = r() * TW, fy = GY - 8 - r() * 36, fc = L.flowers[Math.floor(r() * L.flowers.length)], fs = 5 + r() * 4;
        (function (fx, fy, fc, fs) { rep(function (o) {
          var X = fx + o; g.strokeStyle = gc[1]; g.lineWidth = 2; g.beginPath(); g.moveTo(X, GY + 12); g.lineTo(X, fy); g.stroke();
          g.fillStyle = fc; for (var p = 0; p < 5; p++) { g.beginPath(); g.ellipse(X + Math.cos(p * 1.2566) * fs, fy + Math.sin(p * 1.2566) * fs, fs * 0.8, fs * 0.55, p * 1.2566, 0, 6.2832); g.fill(); }
          g.fillStyle = '#f5a400'; g.beginPath(); g.arc(X, fy, fs * 0.5, 0, 6.2832); g.fill();
        }); })(fx, fy, fc, fs);
      }
    } else {
      for (i = 0; i < 70; i++) { var fbx = r() * TW, fh = 26 + r() * 40, fln = (r() - 0.5) * 30; (function (bx, h, ln) { rep(function (o) { blade(bx + o, WH + 10, h, 'rgba(20,50,15,.85)', ln, 3.5); }); })(fbx, fh, fln); }
    }
    return { c: c, top: top, h: hgt };
  }
  function drawStrip(S2, par) {
    var off = S.cam * par, k0 = Math.floor(off / TW);
    for (var k = k0; ; k++) { var x = k * TW - (off - S.cam); if (x - S.cam > VW + 10) break; ctx.drawImage(S2.c, x, S2.top, TW + 1, S2.h); }
  }

  // ---------------- props ----------------
  function drawHive(p) {
    var x = p.x, y = p.y, s = p.s;
    ctx.strokeStyle = '#6b4a2b'; ctx.lineCap = 'round';
    ctx.lineWidth = 20 * s; ctx.beginPath(); ctx.moveTo(x - 320 * s, y - 120 * s); ctx.quadraticCurveTo(x, y - 100 * s, x + 260 * s, y - 150 * s); ctx.stroke();
    ctx.lineWidth = 6 * s; ctx.beginPath(); ctx.moveTo(x, y - 108 * s); ctx.lineTo(x, y - 70 * s); ctx.stroke();
    for (var k = 0; k < 6; k++) circ(x - 250 * s + k * 95 * s, y - 135 * s + Math.sin(k * 2) * 10, 30 * s, k & 1 ? '#5c9a3a' : '#4d8a30');
    var rows = [58, 82, 96, 92, 74, 48];
    for (var i = 0; i < rows.length; i++) {
      var ry = y - 62 * s + i * 25 * s;
      var g = ctx.createLinearGradient(x - rows[i] * s, 0, x + rows[i] * s, 0);
      g.addColorStop(0, '#c98a1b'); g.addColorStop(0.4, '#ffd45a'); g.addColorStop(1, '#b8740e');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, ry, rows[i] * s, 16 * s, 0, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = 'rgba(110,60,0,.55)'; ctx.lineWidth = 2 * s; ctx.stroke();
    }
    ell(x, y + 62 * s, 20 * s, 15 * s, '#3a1f05');
    ell(x, y + 60 * s, 14 * s, 8 * s, '#1a0d02');
  }
  function drawLeaf(p) {
    var x = p.x;
    ctx.strokeStyle = '#3d7a26'; ctx.lineWidth = 10; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x + 150, GY + 10); ctx.quadraticCurveTo(x + 170, GY - 120, x + 90, GY - 165); ctx.stroke();
    ctx.save(); ctx.translate(x - 10, GY - 140); ctx.rotate(0.22);
    var g = ctx.createLinearGradient(0, -70, 0, 60); g.addColorStop(0, '#7fd35a'); g.addColorStop(1, '#2f7a1e');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(110, 0); ctx.bezierCurveTo(60, -80, -120, -70, -190, 30); ctx.bezierCurveTo(-110, 20, 40, 40, 110, 0); ctx.fill();
    ctx.strokeStyle = 'rgba(220,255,190,.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(110, 0); ctx.quadraticCurveTo(-30, -30, -185, 28); ctx.stroke();
    ctx.lineWidth = 1.5; for (var k = 0; k < 6; k++) { var vx = 80 - k * 45; ctx.beginPath(); ctx.moveTo(vx, -10 + k * 3); ctx.lineTo(vx - 30, -45 + k * 5); ctx.stroke(); }
    ctx.restore();
  }
  function drawSeed(p) {
    ell(p.x, GY + 6, p.r * 1.1, 8, 'rgba(0,0,0,.25)');
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    var g = ctx.createRadialGradient(-p.r * 0.3, -p.r * 0.3, 4, 0, 0, p.r * 1.2); g.addColorStop(0, '#d9a066'); g.addColorStop(1, '#6e3f17');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, p.r * 1.1, p.r, 0, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = 'rgba(60,30,5,.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(0, 0, p.r * 0.5, p.r * 0.95, 0, -1.4, 1.4); ctx.stroke();
    ell(-p.r * 0.4, -p.r * 0.45, p.r * 0.25, p.r * 0.14, 'rgba(255,240,210,.5)', -0.5);
    ctx.restore();
  }
  function drawNest(p) {
    var g = ctx.createLinearGradient(0, GY - 80, 0, GY + 10); g.addColorStop(0, '#b98a52'); g.addColorStop(1, '#7a5428');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(p.x, GY + 12, 130, 82, 0, Math.PI, 0); ctx.fill();
    ell(p.x - 20, GY - 22, 28, 20, '#2e1a08');
    for (var k = 0; k < 14; k++) circ(p.x - 100 + (k * 47 % 200), GY - 5 - (k * 29 % 50), 2.5, 'rgba(60,35,10,.6)');
  }
  function drawTree(p) {
    var x = p.x;
    var g = ctx.createLinearGradient(x - 45, 0, x + 45, 0); g.addColorStop(0, '#4a2f17'); g.addColorStop(0.5, '#7a5230'); g.addColorStop(1, '#3d2410');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - 60, GY + 14); ctx.lineTo(x - 36, 40); ctx.lineTo(x + 36, 40); ctx.lineTo(x + 60, GY + 14); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(30,15,5,.5)'; ctx.lineWidth = 3; for (var k = 0; k < 5; k++) { ctx.beginPath(); ctx.moveTo(x - 25 + k * 12, GY); ctx.lineTo(x - 20 + k * 10, 60); ctx.stroke(); }
    ctx.strokeStyle = '#5e3d1f'; ctx.lineWidth = 18; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x + 20, 270); ctx.quadraticCurveTo(x + 110, 250, x + 210, 236); ctx.stroke();
    var lv = ['#2f6b2a', '#3e8a34', '#58a843'];
    for (k = 0; k < 9; k++) circ(x + 120 + (k % 3) * 45, 200 - Math.floor(k / 3) * 26 + (k % 2) * 8, 30, lv[k % 3]);
    for (k = 0; k < 10; k++) circ(x - 120 + (k % 5) * 60, 40 + Math.floor(k / 5) * 40 + (k % 2) * 10, 52, lv[k % 3]);
  }
  function drawGate(p) {
    var x = p.x, gl = ctx.createRadialGradient(x, 300, 10, x, 300, 150); gl.addColorStop(0, 'rgba(255,250,200,.85)'); gl.addColorStop(1, 'rgba(255,250,200,0)');
    ctx.fillStyle = gl; ctx.fillRect(x - 150, 150, 300, 310);
    ctx.strokeStyle = '#3c6e26'; ctx.lineWidth = 22; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - 110, GY + 10); ctx.lineTo(x - 110, 230); ctx.quadraticCurveTo(x, 110, x + 110, 230); ctx.lineTo(x + 110, GY + 10); ctx.stroke();
    for (var k = 0; k < 16; k++) { var a = k / 15; var lx = a < 0.3 ? x - 110 : a > 0.7 ? x + 110 : x - 110 + (a - 0.3) / 0.4 * 220; var ly = a < 0.3 ? GY - a / 0.3 * 230 : a > 0.7 ? 230 + (a - 0.7) / 0.3 * 230 : 230 - Math.sin((a - 0.3) / 0.4 * Math.PI) * 80; ell(lx + (k & 1 ? 14 : -14), ly, 18, 10, k % 3 ? '#5cb043' : '#86d35e', k); }
  }
  function drawBush(p) { var x = p.x; for (var k = 0; k < 9; k++) circ(x - 120 + k * 30, GY - 30 - Math.sin(k * 0.9) * 40 - (k % 2) * 20, 42, k % 2 ? '#2c5a22' : '#3a7029'); ctx.strokeStyle = '#4a3420'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(x - 70, GY - 50); ctx.quadraticCurveTo(x, 330, x + 80, 300); ctx.stroke(); }
  function drawVine(p, idx) {
    if (p.broken) return;
    var shake = p.hitT > 0 ? Math.sin(S.t * 80) * 4 : 0;
    ctx.save(); ctx.translate(p.x + shake, p.y); ctx.rotate([0.6, -0.5, 0.1][idx % 3]);
    ctx.strokeStyle = p.hitT > 0 ? '#c8ff9a' : '#2e7d32'; ctx.lineWidth = 8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-55, 0); ctx.bezierCurveTo(-20, -24, 20, 24, 55, 0); ctx.stroke();
    ctx.strokeStyle = '#66bb6a'; ctx.lineWidth = 3; ctx.stroke();
    ell(-30, -12, 9, 5, '#4caf50', -0.6); ell(30, 10, 9, 5, '#4caf50', 0.6);
    ctx.restore();
    if (curStep() && curStep().type === 'break') { ctx.strokeStyle = 'rgba(255,230,120,' + (0.5 + Math.sin(S.t * 6) * 0.3) + ')'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(p.x, p.y, 34, 0, 6.2832); ctx.stroke(); }
  }
  function drawHollow(p) {
    var x = p.x, g = ctx.createLinearGradient(x - 140, 0, x + 140, 0); g.addColorStop(0, '#3b2614'); g.addColorStop(0.45, '#7a5534'); g.addColorStop(1, '#2e1c0d');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - 170, GY + 14); ctx.quadraticCurveTo(x - 110, GY - 30, x - 110, 300); ctx.lineTo(x - 100, -20); ctx.lineTo(x + 100, -20); ctx.lineTo(x + 110, 300); ctx.quadraticCurveTo(x + 110, GY - 30, x + 170, GY + 14); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(25,12,4,.5)'; ctx.lineWidth = 3; for (var k = 0; k < 7; k++) { ctx.beginPath(); ctx.moveTo(x - 80 + k * 27, GY); ctx.quadraticCurveTo(x - 85 + k * 27 + 10, 200, x - 80 + k * 26, 0); ctx.stroke(); }
    ell(x - 30, 300, 52, 68, '#1c0f05'); ell(x - 30, 300, 40, 56, '#0b0502');
    ctx.strokeStyle = '#5a3c20'; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(x - 30, 300, 52, 68, 0, 0, 6.2832); ctx.stroke();
  }
  function drawPond(p) { ell(p.x, GY + 6, 180, 30, '#6b5232'); ell(p.x, GY + 4, 160, 22, '#8a6d45'); for (var k = 0; k < 3; k++) { ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(p.x - 40 + k * 40, GY + 4, 20 + ((S.t * 15 + k * 10) % 30), 4, 0, 0, 6.2832); ctx.stroke(); } }
  function drawStone(p) {
    ell(p.x, GY + 6, 110, 18, p.broken ? '#4a3a26' : '#5a4630');
    if (p.broken) { ell(p.x, GY + 2, 95 + Math.sin(S.t * 3) * 3, 14, '#5ab8ff'); ell(p.x - 20, GY, 40, 5, 'rgba(255,255,255,.5)'); return; }
    var sh = p.hitT > 0 ? Math.sin(S.t * 90) * 4 : 0;
    ctx.save(); ctx.translate(p.x + sh, p.y);
    var g = ctx.createLinearGradient(0, -60, 0, 50); g.addColorStop(0, '#b9b4aa'); g.addColorStop(1, '#6d685f');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-80, 46); ctx.lineTo(-70, -10); ctx.lineTo(-30, -52); ctx.lineTo(30, -56); ctx.lineTo(76, -16); ctx.lineTo(84, 46); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#4b463f'; ctx.lineWidth = 3; ctx.stroke();
    var dmg = p.maxhp - p.hp; ctx.lineWidth = 2.5;
    if (dmg > 0) { ctx.beginPath(); ctx.moveTo(-10, -50); ctx.lineTo(0, -20); ctx.lineTo(-14, 6); ctx.stroke(); }
    if (dmg > 1) { ctx.beginPath(); ctx.moveTo(40, -40); ctx.lineTo(22, -8); ctx.lineTo(36, 22); ctx.stroke(); }
    if (dmg > 2) { ctx.beginPath(); ctx.moveTo(-60, 0); ctx.lineTo(-30, 14); ctx.lineTo(-38, 40); ctx.stroke(); }
    ctx.restore();
    if (curStep() && curStep().type === 'break') { ctx.strokeStyle = 'rgba(255,230,120,' + (0.5 + Math.sin(S.t * 6) * 0.3) + ')'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, 72, 0, 6.2832); ctx.stroke(); }
  }
  function drawLantern(p) {
    var lit = p.lit, n = lit ? 12 : 6;
    glow(p.x, p.y, lit ? 120 : 60, lit ? 0.55 : 0.3 + Math.sin(S.t * 3 + p.ph) * 0.1);
    for (var k = 0; k < n; k++) {
      var a = S.t * (0.8 + k * 0.07) + k * 1.7, rad = 18 + (k * 13 % 40);
      var fx = p.x + Math.cos(a) * rad, fy = p.y + Math.sin(a * 1.3) * rad * 0.7;
      glow(fx, fy, 10, 0.9); circ(fx, fy, 2.2, '#fffbd0');
    }
  }
  function drawCave(p) {
    var x = p.x, cols = ['#4a5058', '#3d434a', '#565d66'];
    for (var k = 0; k < 9; k++) { var a = Math.PI - k / 8 * Math.PI; ell(x + Math.cos(a) * 120, GY - 30 - Math.sin(a) * 120, 60, 48, cols[k % 3], a); }
    ell(x - 10, GY - 50, 72, 64, '#0b0d12'); ell(x - 10, GY - 30, 60, 40, '#151a22');
    glow(x - 10, GY - 50, 50, 0.15);
  }
  function drawWhite(p) {
    var r = rng(999);
    for (var k = 0; k < 70; k++) {
      var fx = p.x - 260 + r() * 520, fy = GY - 10 - r() * 70, s = 6 + r() * 5;
      ctx.strokeStyle = '#3d8a2a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(fx, GY + 10); ctx.lineTo(fx, fy); ctx.stroke();
      ctx.fillStyle = '#ffffff'; for (var q = 0; q < 6; q++) { ctx.beginPath(); ctx.ellipse(fx + Math.cos(q * 1.047) * s, fy + Math.sin(q * 1.047) * s, s * 0.75, s * 0.4, q * 1.047, 0, 6.2832); ctx.fill(); }
      circ(fx, fy, s * 0.45, '#ffd23f');
    }
  }
  var PROP_DRAW = { hive: drawHive, leaf: drawLeaf, seed: drawSeed, nest: drawNest, tree: drawTree, gate: drawGate, bush: drawBush, hollow: drawHollow, pond: drawPond, stone: drawStone, lantern: drawLantern, cave: drawCave, whitepatch: drawWhite };

  function drawPickup(p) {
    if (p.taken) return;
    var b = Math.sin(p.ph) * 4;
    if (p.kind === 'dew') {
      ell(p.x, p.y + 16, 22, 7, '#4f9a35', 0.3);
      glow(p.x, p.y + b, 26, 0.35);
      ctx.fillStyle = 'rgba(140,215,255,.95)'; ctx.beginPath(); ctx.moveTo(p.x, p.y - 16 + b); ctx.quadraticCurveTo(p.x + 13, p.y + 2 + b, p.x, p.y + 10 + b); ctx.quadraticCurveTo(p.x - 13, p.y + 2 + b, p.x, p.y - 16 + b); ctx.fill();
      circ(p.x - 4, p.y - 2 + b, 3, 'rgba(255,255,255,.85)');
    } else {
      var cols = ['#ff6fa8', '#ffffff', '#c58bff', '#ff8a3d'];
      ctx.strokeStyle = '#3f8a2a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(p.x, p.y + 10); ctx.lineTo(p.x, Math.min(GY + 10, p.y + 120)); ctx.stroke();
      glow(p.x, p.y + b, 34 + Math.sin(p.ph * 2) * 4, 0.5);
      for (var k = 0; k < 6; k++) { var a = k * 1.047 + p.ph * 0.15; ell(p.x + Math.cos(a) * 10, p.y + b + Math.sin(a) * 10, 9, 6, cols[p.hue], a); }
      circ(p.x, p.y + b, 7, '#ffb000'); circ(p.x - 2, p.y - 2 + b, 3, '#fff3b0');
    }
  }
  function drawNpc(n) {
    if (n.hidden) return;
    var bob = n.K.ground ? 0 : Math.sin(S.t * 2.2 + n.ph) * 6;
    var wantRight = P.x > n.x;
    if (n.follow || n.wander) wantRight = n.wander ? Math.cos(n.ph * 0.5) > 0 : P.x > n.x;
    var flip = wantRight !== n.K.right, sq = n.K.ground ? 1 + Math.sin(S.t * 3 + n.ph) * 0.025 : 1;
    var jx = n.jolt > 0 ? Math.sin(S.t * 60) * 5 : 0;
    ell(n.x, GY + 8, n.h * 0.32, 6, 'rgba(0,0,0,.18)');
    drawSpr(n.K.img, n.x + jx, n.y + bob + (1 - sq) * n.h * 0.5, n.h, flip, 0, 1 / sq, sq);
    var st = curStep();
    if (st && st.type === 'talk' && st.npc === n.id && S.mode === 'play') {
      var by = n.y - n.h * 0.62 + Math.sin(S.t * 5) * 4 + bob;
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#e0a800'; ctx.lineWidth = 3;
      rr(n.x - 24, by - 24, 48, 32, 12); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(n.x - 6, by + 8); ctx.lineTo(n.x, by + 18); ctx.lineTo(n.x + 6, by + 8); ctx.fill();
      circ(n.x - 11, by - 8, 4, '#e0a800'); circ(n.x, by - 8, 4, '#e0a800'); circ(n.x + 11, by - 8, 4, '#e0a800');
      var sp = SPEAKERS[{ caterpillar: 'cat', bee: 'bee', oldbee: 'old', beetle3: 'beetle' }[n.kind] || n.kind];
      if (sp) label(sp.name, n.x, by - 36);
    }
  }
  function label(t, x, y) {
    ctx.font = '700 15px ' + FONT; ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var w = ctx.measureText(t).width + 16;
    x = clamp(x, S.cam + w / 2 + 6 / SC, S.cam + VW - w / 2 - 6 / SC);
    ctx.fillStyle = 'rgba(20,12,4,.8)'; rr(x - w / 2, y - 11, w, 22, 9); ctx.fill();
    ctx.fillStyle = '#ffd75e'; ctx.fillText(t, x, y + 1);
  }
  function drawWasp(w) {
    var flip = w.vx > 20; // sprite faces left
    var a = w.hitT > 0 ? 0.55 : 1;
    drawSpr('wasp', w.x, w.y + Math.sin(w.ph * 9) * 2, 48, flip, w.dead ? w.rot : clamp(w.vy * 0.002, -0.3, 0.3) * (flip ? -1 : 1), 1, 1, a);
    if (w.stun > 0 && !w.dead) { for (var k = 0; k < 3; k++) { var aa = S.t * 6 + k * 2.1; circ(w.x + Math.cos(aa) * 20, w.y - 32 + Math.sin(aa) * 6, 3, '#fff3a0'); } }
  }
  function drawSpider(sp) {
    if (sp.y > WH + 60) return;
    ctx.strokeStyle = 'rgba(230,230,240,.6)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(sp.x, 0); ctx.lineTo(sp.x, sp.y - 14); ctx.stroke();
    ctx.save(); ctx.translate(sp.x, sp.y); if (sp.dead) ctx.rotate(S.t * 8);
    ctx.strokeStyle = '#1a1a1a'; ctx.lineWidth = 3;
    for (var k = 0; k < 4; k++) { var lg = Math.sin(S.t * 8 + k) * 3; ctx.beginPath(); ctx.moveTo(-6, -2 + k * 4); ctx.quadraticCurveTo(-22, -14 + k * 8 + lg, -28, 2 + k * 8); ctx.moveTo(6, -2 + k * 4); ctx.quadraticCurveTo(22, -14 + k * 8 - lg, 28, 2 + k * 8); ctx.stroke(); }
    circ(0, 6, 15, sp.hitT > 0 ? '#7a2a2a' : '#2a2230'); circ(0, -10, 10, '#3a3040');
    circ(-4, -12, 3, '#fff'); circ(4, -12, 3, '#fff'); circ(-4, -12, 1.5, '#c00'); circ(4, -12, 1.5, '#c00');
    ctx.restore();
  }
  function drawPlayer() {
    if (P.inv > 0 && Math.floor(P.inv * 14) % 2 === 0) return;
    var flap = Math.sin(S.t * 34), sp = Math.min(1, Math.sqrt(P.vx * P.vx + P.vy * P.vy) / 310);
    var sx = 1 + flap * 0.035 + sp * 0.04, sy = 1 - flap * 0.035;
    var rot = clamp(P.vy * 0.0011, -0.3, 0.3) * P.face + Math.sin(S.t * 3) * 0.03;
    ell(P.x, GY + 8, 26 * (1 - (GY - P.y) / 700), 5, 'rgba(0,0,0,.15)');
    drawSpr('hutch', P.x, P.y + Math.sin(S.t * 6) * 3, 72, P.face < 0, rot, sx, sy);
  }
  function drawParts() {
    for (var i = 0; i < PARTS.length; i++) {
      var p = PARTS[i]; if (!p.on) continue;
      var a = p.life / p.max; ctx.globalAlpha = a;
      if (p.k === 2) { ctx.save(); ctx.translate(p.x, p.y); var s = p.s / 10; ctx.scale(s, s); ctx.fillStyle = p.c; ctx.beginPath(); ctx.moveTo(0, 6); ctx.bezierCurveTo(-12, -2, -8, -12, 0, -6); ctx.bezierCurveTo(8, -12, 12, -2, 0, 6); ctx.fill(); ctx.restore(); }
      else { ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 6.2832); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
  }
  function drawStings() {
    for (var i = 0; i < STINGS.length; i++) {
      var s = STINGS[i]; if (!s.on) continue;
      var a = Math.atan2(s.vy, s.vx);
      ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(a);
      glow(0, 0, 16, 0.6);
      ctx.fillStyle = '#fffbe0'; ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(-9, -4); ctx.lineTo(-9, 4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3a2a10'; ctx.fillRect(-12, -2, 4, 4);
      ctx.restore();
    }
  }

  // objective arrow (screen space)
  function drawArrow() {
    var t = target(); if (!t || S.mode !== 'play') return;
    var sx = (t.x - S.cam) * SC, sy = t.y * SC + OY, m = 46;
    var topM = 120, botM = isTouch ? 130 : 50;
    if (sx > m && sx < W - m && sy > topM - 40 && sy < H - 30) {
      // on screen: bouncing chevron above target
      var by = sy - 50 * SC - 18 - Math.abs(Math.sin(S.t * 4)) * 10;
      ctx.save(); ctx.translate(sx, by); chevron(0, 1); ctx.restore();
      return;
    }
    var cx = W / 2, cy = (topM + H - botM) / 2, dx = sx - cx, dy = sy - cy;
    var kx = dx !== 0 ? ((dx > 0 ? W - m : m) - cx) / dx : 1e9, ky = dy !== 0 ? ((dy > 0 ? H - botM : topM) - cy) / dy : 1e9, k = Math.min(Math.abs(kx), Math.abs(ky));
    var ax = cx + dx * k, ay = cy + dy * k, ang = Math.atan2(dy, dx);
    var pulse = 1 + Math.sin(S.t * 6) * 0.08;
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(ang); ctx.scale(pulse, pulse);
    ctx.shadowColor = 'rgba(255,200,40,.9)'; ctx.shadowBlur = 14;
    ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#5a3a00'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(26, 0); ctx.lineTo(-12, -20); ctx.lineTo(-4, 0); ctx.lineTo(-12, 20); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
    ctx.restore();
    var dm = Math.round(Math.abs(t.x - P.x) / 10);
    ctx.font = '900 13px ' + FONT; ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var lx = ax - Math.cos(ang) * 40, ly = ay - Math.sin(ang) * 30, tx = fa(dm) + ' متر';
    var tw = ctx.measureText(tx).width + 12;
    ctx.fillStyle = 'rgba(20,12,4,.8)'; rr(lx - tw / 2, ly - 10, tw, 20, 8); ctx.fill();
    ctx.fillStyle = '#ffd75e'; ctx.fillText(tx, lx, ly + 1);
  }
  function chevron(x, s) {
    ctx.shadowColor = 'rgba(255,200,40,.9)'; ctx.shadowBlur = 12;
    ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#5a3a00'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x - 16, -12); ctx.lineTo(x + 16, -12); ctx.lineTo(x, 10); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
  }
  function drawJoy() {
    if (!joy.on || S.mode !== 'play') return;
    ctx.globalAlpha = 0.5; circ(joy.ox, joy.oy, 56, 'rgba(0,0,0,.45)');
    ctx.strokeStyle = '#ffd75e'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(joy.ox, joy.oy, 56, 0, 6.2832); ctx.stroke();
    ctx.globalAlpha = 0.85; circ(joy.ox + joy.dx * 56, joy.oy + joy.dy * 56, 26, '#ffd23f'); ctx.globalAlpha = 1;
  }

  // weather & overlays (screen space)
  function drawRain() {
    ctx.strokeStyle = 'rgba(200,220,255,.55)'; ctx.lineWidth = 1.5; ctx.beginPath();
    var slant = S.wind * 0.18, dtv = 1 / 60;
    for (var k = 0; k < RAIN.length; k += 3) {
      RAIN[k + 1] += RAIN[k + 2] * dtv; RAIN[k] += slant * dtv * 5;
      if (RAIN[k + 1] > H) { RAIN[k + 1] = -20; RAIN[k] = Math.random() * (W + 200); }
      if (RAIN[k] < -50) RAIN[k] += W + 200;
      var x = RAIN[k], y = RAIN[k + 1]; ctx.moveTo(x, y); ctx.lineTo(x + slant * 0.12, y + 16);
    }
    ctx.stroke();
    // wind streaks
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 2; ctx.beginPath();
    for (k = 0; k < 6; k++) { var wx = W - ((S.t * (500 + k * 60) + k * 300) % (W + 300)), wy = (k * 97 % (H * 0.7)) + 60; ctx.moveTo(wx, wy); ctx.lineTo(wx + 80, wy - 3); }
    ctx.stroke();
    if (bolt.t > 0) { ctx.strokeStyle = 'rgba(255,255,240,' + (bolt.t * 2.5) + ')'; ctx.lineWidth = 3; ctx.beginPath(); for (k = 0; k < bolt.pts.length; k += 2) { if (k) ctx.lineTo(bolt.pts[k], bolt.pts[k + 1]); else ctx.moveTo(bolt.pts[k], bolt.pts[k + 1]); } ctx.stroke(); }
  }
  function bakeFog() {
    var c = document.createElement('canvas'); c.width = 512; c.height = 256; var g = c.getContext('2d'); var r = rng(5);
    for (var k = 0; k < 26; k++) {
      var rad = 40 + r() * 45, x = r() * 512, y = rad + 4 + r() * (248 - rad * 2);
      for (var o = -512; o <= 512; o += 512) { var gr = g.createRadialGradient(x + o, y, 0, x + o, y, rad); gr.addColorStop(0, 'rgba(190,205,230,.55)'); gr.addColorStop(1, 'rgba(190,205,230,0)'); g.fillStyle = gr; g.fillRect(x + o - rad, y - rad, rad * 2, rad * 2); }
    }
    FOG = c;
  }
  function drawFog(speed, alpha, yOff) {
    if (!FOG) bakeFog();
    var fw = Math.round(W * 1.2), fh = H * 0.7, off = Math.floor((S.cam * SC * 0.6 + S.t * speed) % fw);
    ctx.globalAlpha = alpha;
    for (var x = -off; x < W; x += fw) ctx.drawImage(FOG, x, H * yOff, fw, fh);
    ctx.globalAlpha = 1;
  }
  function drawNight() {
    var mw = Math.ceil(W / 4), mh = Math.ceil(H / 4);
    if (!MASK || MASK.width !== mw || MASK.height !== mh) { MASK = document.createElement('canvas'); MASK.width = mw; MASK.height = mh; }
    var m = MASK.getContext('2d');
    m.globalCompositeOperation = 'source-over'; m.clearRect(0, 0, mw, mh);
    m.fillStyle = 'rgba(2,6,22,.86)'; m.fillRect(0, 0, mw, mh);
    m.globalCompositeOperation = 'destination-out';
    function hole(wx, wy, r) { var x = ((wx - S.cam) * SC) / 4, y = (wy * SC + OY) / 4, rad = r * SC / 4; if (x < -rad || x > mw + rad) return; m.drawImage(HOLE, x - rad, y - rad, rad * 2, rad * 2); }
    hole(P.x, P.y, 150 + Math.sin(S.t * 3) * 5);
    for (var i = 0; i < props.length; i++) { var q = props[i]; if (q.type === 'lantern') hole(q.x, q.y, q.lit ? 240 : 140); if (q.type === 'cave') hole(q.x, GY - 60, 110); }
    setScreen(); ctx.drawImage(MASK, 0, 0, W, H);
  }

  // ---------------- main draw ----------------
  function draw() {
    setScreen();
    ctx.clearRect(0, 0, W, H);
    var L = S.L;
    if (!ready) return;
    if (!L || S.mode === 'menu' || S.mode === 'select' || S.mode === 'help' || S.mode === 'ending' || S.mode === 'loading') {
      // menu backdrop
      var name = S.mode === 'ending' ? 'bg_home' : 'meadow';
      if (!MBG || MBG.name !== name || MBG.h !== H) MBG = bakeBg(name, H);
      tileBg(MBG, S.t * 40);
      ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(0, 0, W, H);
      return;
    }
    drawBg(L.bg, S.cam, 0.35);
    if (BG.h < H) { ctx.fillStyle = L.grass[1]; ctx.fillRect(0, BG.h - 2, W, H - BG.h + 2); }
    setWorld();
    if (!STRIP) { STRIP = bakeStrip(L, false); FSTRIP = bakeStrip(L, true); }
    var x0 = S.cam - 300, x1 = S.cam + VW + 300, i;
    if (L.setPiece) {
      var spc = L.setPiece;
      if (!SETP) SETP = bakeBg(spc.img, WH * SC, [spc.sx0, spc.sx1], true);
      var spw = SETP.w / SC; if (spc.x < x1 && spc.x + spw > x0) ctx.drawImage(SETP.c, spc.x, 0, spw, WH);
    }
    // far props first (big structures)
    for (i = 0; i < props.length; i++) { var q = props[i]; if (q.x < x0 - 300 || q.x > x1 + 300) continue; if (q.type === 'hive' || q.type === 'tree' || q.type === 'hollow' || q.type === 'gate' || q.type === 'cave' || q.type === 'bush') PROP_DRAW[q.type](q); }
    drawStrip(STRIP, 1);
    var vi = 0;
    for (i = 0; i < props.length; i++) { q = props[i]; if (q.x < x0 || q.x > x1) continue; if (q.type === 'vine') drawVine(q, vi++); else if (!(q.type in { hive: 1, tree: 1, hollow: 1, gate: 1, cave: 1, bush: 1 })) PROP_DRAW[q.type](q); }
    for (i = 0; i < pickups.length; i++) if (pickups[i].x > x0 && pickups[i].x < x1) drawPickup(pickups[i]);
    for (i = 0; i < npcs.length; i++) if (npcs[i].x > x0 && npcs[i].x < x1) drawNpc(npcs[i]);
    for (i = 0; i < spiders.length; i++) if (spiders[i].x > x0 && spiders[i].x < x1) drawSpider(spiders[i]);
    for (i = 0; i < wasps.length; i++) if (wasps[i].x > x0 && wasps[i].x < x1) drawWasp(wasps[i]);
    drawPlayer();
    drawStings();
    drawParts();
    drawStrip(FSTRIP, 1);
    // ground under the world (portrait screens): more grass rows, darker toward the bottom
    var gb = OY + WH * SC;
    if (gb < H) {
      for (var gy = 70; gb + (gy - 60) * SC < H; gy += 70) { ctx.save(); ctx.translate(gy * 0.37, gy); drawStrip(FSTRIP, 1); ctx.restore(); }
      setScreen(); var gg = ctx.createLinearGradient(0, gb, 0, H); gg.addColorStop(0, 'rgba(0,0,0,0)'); gg.addColorStop(1, 'rgba(0,0,0,.4)'); ctx.fillStyle = gg; ctx.fillRect(0, gb, W, H - gb);
    }
    setScreen();
    // overlays
    if (L.tint) { ctx.fillStyle = L.tint; ctx.fillRect(0, 0, W, H); }
    if (S.dark > 0.01) { ctx.fillStyle = 'rgba(25,10,45,' + S.dark.toFixed(3) + ')'; ctx.fillRect(0, 0, W, H); }
    if (L.vignette) {
      if (!VIG) { VIG = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75); VIG.addColorStop(0, 'rgba(0,0,0,0)'); VIG.addColorStop(1, 'rgba(0,0,0,' + L.vignette + ')'); }
      ctx.fillStyle = VIG; ctx.fillRect(0, 0, W, H);
    }
    if (L.rain) drawRain();
    if (L.fog) { drawFog(14, 0.45, 0.25); }
    if (L.night) drawNight();
    if (L.fog) { drawFog(26, 0.3, 0.45); }
    if (L.cold && S.cold > 30) {
      var ca = (S.cold - 30) / 70 * 0.6, vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.7);
      vg.addColorStop(0, 'rgba(180,230,255,0)'); vg.addColorStop(1, 'rgba(200,240,255,' + ca.toFixed(3) + ')'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    }
    if (S.flash > 0) { ctx.fillStyle = 'rgba(235,240,255,' + (S.flash * 0.6).toFixed(3) + ')'; ctx.fillRect(0, 0, W, H); }
    drawArrow();
    drawJoy();
  }

  // ---------------- HUD ----------------
  var hudCache = {};
  function setText(id, t) { if (hudCache[id] !== t) { hudCache[id] = t; $(id).textContent = t; } }
  function updHud() {
    if (!S.L) return;
    var st = curStep();
    setText('qch', 'فصل ' + fa(S.li + 1));
    setText('qname', S.L.name);
    var hint = st ? (st.type === 'dialog' ? '...' : st.hint) : 'فصل کامل شد!';
    if (st && st.type === 'survive' && S.sv.far) hint = 'به گروه زنبورها برگرد!';
    setText('qtext', hint || '');
    setText('qicon', st ? (STEP_ICON[st.type] || '🎯') : '⭐');
    var pr = progress();
    var w = Math.round(pr[0] * 100) + '%'; if (hudCache.bar !== w) { hudCache.bar = w; $('qbar').style.width = w; }
    setText('qprog', pr[1]);
    var hs = ''; for (var i = 0; i < 3; i++) hs += i < S.hearts ? '❤️' : '🖤';
    if (hudCache.hearts !== hs) { hudCache.hearts = hs; var h = ''; for (i = 0; i < 3; i++) h += '<span class="' + (i < S.hearts ? '' : 'off') + '">❤️</span>'; $('hearts').innerHTML = h; }
    if (S.L.cold) { show('cold'); var cw = Math.round(S.cold) + '%'; if (hudCache.cold !== cw) { hudCache.cold = cw; $('coldbar').style.width = cw; } } else hide('cold');
    // talk button for touch
    var near = false;
    if (isTouch && S.mode === 'play' && st && st.type === 'talk') { var n = npcById[st.npc]; near = n && dist(P.x, P.y, n.x, n.y) < 200; }
    if (near) show('btnTalk'); else hide('btnTalk');
  }

  // ---------------- screens / flow ----------------
  var SCREENS = ['scrLoading', 'scrMenu', 'scrSelect', 'scrHelp', 'scrIntro', 'scrPause', 'scrComplete', 'scrDead', 'scrEnding'];
  function only(id) { SCREENS.forEach(function (s) { if (s === id) show(s); else hide(s); }); }
  function toMenu() {
    S.mode = 'menu'; S.L = null; D.on = false; hide('dlg'); hide('hud'); only('scrMenu'); touchUI(); hide('btnTalk');
    $('mPlayLbl').textContent = S.unlocked > 0 ? 'ادامه‌ی ماجرا (فصل ' + fa(S.unlocked + 1) + ')' : 'شروع ماجرا';
    $('mMute').textContent = AU.muted ? '🔇 صدا: خاموش' : '🔊 صدا: روشن';
    AU.setMood('menu'); AU.setBuzz(0, false); AU.setWasp(0); AU.setRain(0, 0);
  }
  function openSelect() {
    S.mode = 'select'; only('scrSelect');
    var g = $('chapGrid'); g.innerHTML = '';
    LEVELS.forEach(function (L, i) {
      var b = document.createElement('button'); b.className = 'chap' + (i > S.unlocked ? ' locked' : '');
      b.style.backgroundImage = 'url(assets/' + L.bg + '.jpg)';
      b.innerHTML = '<span class="n">' + fa(i + 1) + '</span><span class="t">' + L.name + '</span>';
      b.addEventListener('click', function () { if (i <= S.unlocked) { AU.play('click'); startLevel(i); } });
      g.appendChild(b);
    });
  }
  function startLevel(i, skipIntro) {
    buildLevel(i);
    hudCache = {}; hudDirty = true;
    show('hud'); D.on = false; hide('dlg');
    $('inCh').textContent = 'فصل ' + fa(i + 1);
    $('inName').textContent = LEVELS[i].name;
    $('inText').textContent = LEVELS[i].intro;
    if (skipIntro) { only(null); beginLevel(); return; }
    S.mode = 'intro'; only('scrIntro'); hide('hud'); touchUI();
  }
  function beginLevel() {
    if (S.mode !== 'intro' && S.step >= 0) return;
    only(null); show('hud'); S.mode = 'play'; touchUI(); AU.play('click');
    enterStep(0);
  }
  function levelComplete() {
    S.mode = 'complete'; touchUI(); hide('btnTalk');
    if (S.li + 1 > S.unlocked && S.li + 1 < LEVELS.length) { S.unlocked = S.li + 1; try { localStorage.setItem('hutch2d_unlocked', String(S.unlocked)); } catch (e) {} }
    try { localStorage.setItem('hutch2d_done_' + S.li, '1'); } catch (e) {}
    $('cTitle').textContent = 'فصل ' + fa(S.li + 1) + ' کامل شد!';
    $('cName').textContent = '«' + S.L.name + '»';
    var last = S.li + 1 >= LEVELS.length;
    $('cNext').innerHTML = (last ? 'پایان داستان ▶' : 'فصل بعد: ' + LEVELS[S.li + 1].name + ' ▶') + ' <kbd>Enter</kbd>';
    only('scrComplete'); AU.play('fanfare'); AU.setBuzz(0, false); AU.setWasp(0);
  }
  function nextChapter() {
    if (S.mode !== 'complete') return;
    if (S.li + 1 >= LEVELS.length) return showEnding();
    startLevel(S.li + 1);
  }
  function showEnding() {
    S.mode = 'ending'; S.L = null; hide('hud'); only('scrEnding'); touchUI(); AU.setMood('ending'); AU.setRain(0, 0);
  }
  var pausedFrom = 'play';
  function pause() {
    if (S.mode !== 'play' && S.mode !== 'dialog') return;
    pausedFrom = S.mode; S.mode = 'paused'; hide('dlg'); only('scrPause'); touchUI(); joy.on = false;
  }
  function resume() {
    if (S.mode !== 'paused') return;
    only(null); S.mode = pausedFrom;
    if (S.mode === 'dialog') show('dlg');
    touchUI();
  }
  function retry() {
    if (S.mode !== 'dead') return;
    S.hearts = 3; P.inv = 2.5; S.cold = Math.min(S.cold, 40); hudDirty = true;
    for (var i = 0; i < wasps.length; i++) if (!wasps[i].dead && dist(wasps[i].x, wasps[i].y, P.x, P.y) < 400) { wasps[i].stun = 1.2; wasps[i].vx = (wasps[i].x < P.x ? -1 : 1) * 400; }
    var st = curStep(); if (st && st.type === 'survive') S.sv.t = st.time;
    only(null); S.mode = 'play'; touchUI();
  }

  function bind(id, fn) { $(id).addEventListener('click', function (e) { gesture(); AU.play('click'); fn(e); }); }
  bind('mPlay', function () { startLevel(S.unlocked); });
  bind('mSelect', openSelect);
  bind('mHelp', function () { S.mode = 'help'; only('scrHelp'); });
  bind('mMute', function () { AU.setMuted(!AU.muted); syncMute(); });
  Array.prototype.forEach.call(document.querySelectorAll('.back'), function (b) { b.addEventListener('click', function () { AU.play('click'); toMenu(); }); });
  bind('inGo', beginLevel);
  bind('pResume', resume);
  bind('pRestart', function () { startLevel(S.li); });
  bind('pMenu', toMenu);
  bind('cNext', nextChapter);
  bind('cMenu', toMenu);
  bind('dRetry', retry);
  bind('dMenu', toMenu);
  bind('eMenu', toMenu);
  bind('btnPause', onPause);
  bind('btnMute', function () { AU.setMuted(!AU.muted); syncMute(); });
  $('dlgNext').addEventListener('click', function (e) { e.stopPropagation(); });
  function syncMute() { $('btnMute').textContent = AU.muted ? '🔇' : '🔊'; $('mMute').textContent = AU.muted ? '🔇 صدا: خاموش' : '🔊 صدا: روشن'; }
  syncMute();
  document.addEventListener('visibilitychange', function () { if (document.hidden && S.mode === 'play') pause(); });

  // ---------------- loop ----------------
  var last = performance.now(), hudT = 0, audT = 0;
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (S.mode === 'paused' || S.mode === 'dead') { S.t += dt; } else update(dt);
    draw();
    hudT -= dt; if ((hudDirty || hudT <= 0) && S.L) { hudDirty = false; hudT = 0.15; updHud(); }
    audT -= dt;
    if (audT <= 0) {
      audT = 0.05;
      var sp = Math.min(1, Math.sqrt(P.vx * P.vx + P.vy * P.vy) / 310);
      AU.setBuzz(sp, !!S.L && (S.mode === 'play' || S.mode === 'dialog'));
      if (!S.L || S.mode !== 'play') AU.setWasp(0);
      if (!S.L || !S.L.rain) AU.setRain(0, 0);
    }
    AU.tick();
    requestAnimationFrame(frame);
  }

  loadAll(function () {
    makeVariants(); makeGlow(); ready = true;
    toMenu();
  });
  requestAnimationFrame(frame);

  // ---------------- debug hook (for automated tests) ----------------
  window.__hutch2d = {
    openLevel: function (i) { startLevel(i); },
    begin: function () { beginLevel(); },
    state: function () {
      var st = curStep();
      return {
        mode: S.mode, level: S.li, step: S.step, steps: S.L ? S.L.steps.length : 0, stepType: st ? st.type : null,
        hearts: S.hearts, player: { x: P.x, y: P.y }, target: target(), cold: S.cold, completeT: S.completeT,
        pickups: pickups.filter(function (p) { return !p.taken; }).map(function (p) { return { x: p.x, y: p.y }; }),
        breakTargets: st && st.type === 'break' ? props.filter(function (p) { return p.type === st.kind && !p.broken; }).map(function (p) { return { x: p.x, y: p.y, hp: p.hp }; }) : [],
        step_data: st ? { npc: st.npc, x: st.x, y: st.y, r: st.r, obj: st.obj, toX: st.toX, follow: st.follow } : null,
        dialog: D.on ? { line: D.i, of: D.lines.length, text: D.full } : null,
        unlocked: S.unlocked,
      };
    },
    skipDialog: skipDialog,
    advance: advance,
    teleport: function (x, y) { P.x = x; P.y = y; P.vx = P.vy = P.kx = P.ky = 0; S.cam = clamp(x - VW * 0.5, 0, Math.max(0, S.L.W - VW)); },
    face: function (f) { P.face = f; },
    sting: function () { P.cool = 0; sting(); },
    setTimer: function (t) { if (S.sv && 't' in S.sv) S.sv.t = t; },
    setProp: function (id, x, y) { var p = propById[id]; if (p) { p.x = x; if (y != null) p.y = y; } },
    setNpc: function (id, x, y) { var n = npcById[id]; if (n) { n.x = x; n.y = y; n.hx = x; n.hy = y; } },
    god: function (b) { S.god = !!b; },
    next: nextChapter,
    toMenu: toMenu,
    openSelect: openSelect,
    pause: pause, resume: resume,
  };
})();
