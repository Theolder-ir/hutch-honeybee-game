// =====================================================================
// صدا با Web Audio (بدون فایل): ویزویز بال، صدای حرف زدن، موسیقی، افکت‌ها
// =====================================================================
(function () {
  'use strict';
  var A = {
    ctx: null, ok: false,
    muted: false,
    master: null, sfx: null, music: null, amb: null,
    _noise: null,
  };
  try { A.muted = localStorage.getItem('hutch2d_mute') === '1'; } catch (e) {}

  function now() { return A.ctx.currentTime; }

  function harmonicWave(n, tilt, formants) {
    var real = new Float32Array(n), imag = new Float32Array(n);
    for (var k = 1; k < n; k++) {
      var a = 1 / Math.pow(k, tilt);
      if (formants) for (var f = 0; f < formants.length; f++) {
        var c = formants[f][0], g = formants[f][1];
        a *= 1 + g * Math.exp(-Math.pow((k - c) / 1.6, 2));
      }
      // alternate phases a little for a rougher, insect-like timbre
      if (k % 2) imag[k] = a; else real[k] = a * 0.8;
    }
    return A.ctx.createPeriodicWave(real, imag, { disableNormalization: false });
  }

  function noiseBuffer(sec) {
    var len = Math.floor(A.ctx.sampleRate * sec), b = A.ctx.createBuffer(1, len, A.ctx.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  A.init = function () {
    if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { A.ctx = new AC(); } catch (e) { return; }
    var c = A.ctx;
    A.master = c.createGain(); A.master.gain.value = A.muted ? 0 : 0.9;
    var comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    A.master.connect(comp); comp.connect(c.destination);
    A.sfx = c.createGain(); A.sfx.gain.value = 0.8; A.sfx.connect(A.master);
    A.music = c.createGain(); A.music.gain.value = 0.16; A.music.connect(A.master);
    A.amb = c.createGain(); A.amb.gain.value = 0.7; A.amb.connect(A.master);
    A._noise = noiseBuffer(2.5);
    A.waves = {
      bee: harmonicWave(28, 0.85, [[3, 0.9], [7, 0.5]]),
      wasp: harmonicWave(32, 0.55, [[4, 1.2], [9, 0.8]]),
      voice: harmonicWave(16, 1.1, [[2, 1.2], [5, 0.8]]),
    };
    buildBuzz(); buildWasp(); buildRain();
    A.ok = true;
    if (c.state === 'suspended') c.resume();
  };

  // ---------- Hutch wing buzz ----------
  var buzz = null;
  function buildBuzz() {
    var c = A.ctx;
    var osc = c.createOscillator(); osc.setPeriodicWave(A.waves.bee); osc.frequency.value = 220;
    var am = c.createGain(); am.gain.value = 0.75;
    var lfo = c.createOscillator(); lfo.frequency.value = 22; var lfoG = c.createGain(); lfoG.gain.value = 0.25;
    lfo.connect(lfoG); lfoG.connect(am.gain);
    var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = 0.7;
    var out = c.createGain(); out.gain.value = 0;
    osc.connect(am); am.connect(lp); lp.connect(out);
    // air noise
    var ns = c.createBufferSource(); ns.buffer = A._noise; ns.loop = true;
    var bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.9;
    var ng = c.createGain(); ng.gain.value = 0.18;
    ns.connect(bp); bp.connect(ng); ng.connect(am);
    out.connect(A.sfx);
    osc.start(); lfo.start(); ns.start();
    buzz = { osc: osc, lfo: lfo, out: out, lp: lp, jit: 0, jv: 0 };
  }
  // speed: 0..1, active: bool
  A.setBuzz = function (speed, active) {
    if (!A.ok) return;
    var t = now();
    buzz.jv += (Math.random() - 0.5) * 0.6; buzz.jv *= 0.9; buzz.jit = Math.max(-7, Math.min(7, buzz.jit + buzz.jv));
    var f = 208 + 52 * speed + buzz.jit;
    buzz.osc.frequency.setTargetAtTime(f, t, 0.09);
    buzz.lfo.frequency.setTargetAtTime(19 + 9 * speed + buzz.jit * 0.3, t, 0.2);
    buzz.lp.frequency.setTargetAtTime(1800 + 1600 * speed, t, 0.1);
    buzz.out.gain.setTargetAtTime(active ? 0.045 + 0.075 * speed : 0, t, 0.12);
  };

  // ---------- wasp buzz (by distance) ----------
  var wasp = null;
  function buildWasp() {
    var c = A.ctx;
    var osc = c.createOscillator(); osc.setPeriodicWave(A.waves.wasp); osc.frequency.value = 150;
    var osc2 = c.createOscillator(); osc2.setPeriodicWave(A.waves.wasp); osc2.frequency.value = 153;
    var am = c.createGain(); am.gain.value = 0.7;
    var lfo = c.createOscillator(); lfo.frequency.value = 31; var lfoG = c.createGain(); lfoG.gain.value = 0.3;
    lfo.connect(lfoG); lfoG.connect(am.gain);
    var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
    var out = c.createGain(); out.gain.value = 0;
    osc.connect(am); osc2.connect(am); am.connect(lp); lp.connect(out); out.connect(A.sfx);
    osc.start(); osc2.start(); lfo.start();
    wasp = { osc: osc, osc2: osc2, out: out, j: 0 };
  }
  A.setWasp = function (closeness) { // 0..1
    if (!A.ok) return;
    var t = now(); wasp.j += (Math.random() - 0.5) * 3; wasp.j *= 0.95;
    wasp.osc.frequency.setTargetAtTime(148 + wasp.j + closeness * 20, t, 0.08);
    wasp.osc2.frequency.setTargetAtTime(152 + wasp.j * 1.2 + closeness * 22, t, 0.08);
    wasp.out.gain.setTargetAtTime(closeness * closeness * 0.16, t, 0.1);
  };

  // ---------- rain loop ----------
  var rain = null;
  function buildRain() {
    var c = A.ctx;
    var ns = c.createBufferSource(); ns.buffer = A._noise; ns.loop = true;
    var hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
    var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6000;
    var g = c.createGain(); g.gain.value = 0;
    ns.connect(hp); hp.connect(lp); lp.connect(g); g.connect(A.amb); ns.start();
    // wind howl
    var ns2 = c.createBufferSource(); ns2.buffer = A._noise; ns2.loop = true; ns2.playbackRate.value = 0.7;
    var bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 400; bp.Q.value = 3;
    var g2 = c.createGain(); g2.gain.value = 0;
    ns2.connect(bp); bp.connect(g2); g2.connect(A.amb); ns2.start();
    rain = { g: g, wind: g2, bp: bp };
  }
  A.setRain = function (v, wind) {
    if (!A.ok) return; var t = now();
    rain.g.gain.setTargetAtTime(v * 0.12, t, 0.5);
    rain.wind.gain.setTargetAtTime((wind || 0) * 0.12, t, 0.4);
    rain.bp.frequency.setTargetAtTime(300 + (wind || 0) * 500, t, 0.5);
  };

  // ---------- generic tone ----------
  function tone(f, d, type, vol, when, dest, slideTo) {
    var c = A.ctx, t = (when || now());
    var o = c.createOscillator(), g = c.createGain();
    if (type === 'bee') o.setPeriodicWave(A.waves.voice); else o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(dest || A.sfx);
    o.start(t); o.stop(t + d + 0.05);
  }
  function noise(d, ftype, freq, vol, when, q) {
    var c = A.ctx, t = when || now();
    var s = c.createBufferSource(); s.buffer = A._noise;
    var f = c.createBiquadFilter(); f.type = ftype; f.frequency.value = freq; if (q) f.Q.value = q;
    var g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(f); f.connect(g); g.connect(A.sfx);
    s.start(t, Math.random() * 1.5); s.stop(t + d + 0.05);
    return f;
  }

  // ---------- sfx ----------
  A.play = function (name, arg) {
    if (!A.ok || A.muted) return;
    var t = now();
    switch (name) {
      case 'collect': tone(880, 0.12, 'triangle', 0.18, t); tone(1320, 0.18, 'triangle', 0.16, t + 0.07); break;
      case 'dew': tone(1200, 0.1, 'sine', 0.2, t, null, 1800); tone(1600, 0.15, 'sine', 0.12, t + 0.06); break;
      case 'sting': tone(1500, 0.07, 'square', 0.05, t, null, 700); noise(0.05, 'highpass', 3000, 0.08, t); break;
      case 'hit': tone(240, 0.12, 'square', 0.12, t, null, 90); noise(0.08, 'lowpass', 900, 0.25, t); break;
      case 'kill': tone(500, 0.25, 'triangle', 0.14, t, null, 120); break;
      case 'hurt': tone(420, 0.35, 'sawtooth', 0.12, t, null, 110); break;
      case 'push': noise(0.18, 'lowpass', 300, 0.12, t); break;
      case 'crack': noise(0.12, 'bandpass', 1800, 0.3, t, 2); tone(160, 0.15, 'square', 0.08, t); break;
      case 'snap': noise(0.1, 'bandpass', 2500, 0.3, t, 3); tone(700, 0.08, 'triangle', 0.1, t, null, 300); break;
      case 'thunder':
        noise(0.25, 'highpass', 1500, 0.35, t);
        var f = noise(2.8, 'lowpass', 260, 0.9, t + 0.05); f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(90, t + 2.5);
        break;
      case 'chime': [1046.5, 1318.5, 1568].forEach(function (fq, i) { tone(fq, 0.9, 'sine', 0.13, t + i * 0.09); tone(fq * 2, 0.4, 'sine', 0.03, t + i * 0.09); }); break;
      case 'water': for (var i = 0; i < 6; i++) tone(600 + Math.random() * 900, 0.12, 'sine', 0.1, t + i * 0.07, null, 1400 + Math.random() * 600); break;
      case 'click': tone(660, 0.06, 'triangle', 0.1, t); break;
      case 'fanfare':
        [523.25, 659.25, 783.99, 1046.5].forEach(function (fq, i) { tone(fq, 0.32, 'triangle', 0.2, t + i * 0.14); tone(fq / 2, 0.32, 'square', 0.04, t + i * 0.14); });
        tone(1046.5, 1.0, 'triangle', 0.2, t + 0.62); tone(1318.5, 1.0, 'triangle', 0.14, t + 0.62); tone(1568, 1.0, 'triangle', 0.12, t + 0.62);
        break;
      case 'light': tone(988, 0.5, 'sine', 0.12, t); tone(1480, 0.6, 'sine', 0.08, t + 0.1); break;
    }
  };

  // talking blip: pitch factor per speaker
  A.blip = function (pitch) {
    if (!A.ok || A.muted || !pitch) return;
    var t = now(), base = 240 * pitch * (0.85 + Math.random() * 0.35);
    var c = A.ctx, o = c.createOscillator(), g = c.createGain(), bp = c.createBiquadFilter();
    o.setPeriodicWave(A.waves.voice);
    o.frequency.setValueAtTime(base, t); o.frequency.linearRampToValueAtTime(base * (0.9 + Math.random() * 0.25), t + 0.07);
    bp.type = 'bandpass'; bp.frequency.value = 900 + Math.random() * 900; bp.Q.value = 1.2;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    o.connect(bp); bp.connect(g); g.connect(A.sfx); o.start(t); o.stop(t + 0.1);
  };

  // ---------- music ----------
  // scale degrees; -1 = rest. 16 steps of 8th notes per pattern
  var MOODS = {
    happy:   { bpm: 112, root: 60, scale: [0, 2, 4, 7, 9, 12, 14, 16], wave: 'triangle',
               mel: [0, 2, 4, 2, 3, -1, 4, 5, 4, 2, 3, -1, 1, 2, 0, -1,  2, 4, 5, 4, 3, 2, 4, -1, 5, 4, 3, 2, 1, -1, 0, -1], bass: [0, 0, 3, 3, 4, 4, 3, 3] },
    tense:   { bpm: 136, root: 57, scale: [0, 2, 3, 5, 7, 8, 11, 12], wave: 'square',
               mel: [0, -1, 0, 3, -1, 2, 1, -1, 0, -1, 0, 4, -1, 3, 6, -1,  7, -1, 6, 4, -1, 3, 2, -1, 0, 2, 3, -1, 2, 1, 0, -1], bass: [0, 0, 5, 5, 3, 3, 4, 4], vol: 0.45 },
    mystery: { bpm: 88, root: 62, scale: [0, 2, 3, 5, 7, 9, 10, 12], wave: 'sine',
               mel: [0, -1, 2, -1, 4, -1, 3, -1, 2, -1, 5, -1, 4, -1, -1, -1,  3, -1, 2, -1, 0, -1, 1, -1, 2, -1, -1, 4, 3, -1, -1, -1], bass: [0, 0, 6, 6, 5, 5, 4, 4] },
    calm:    { bpm: 96, root: 65, scale: [0, 2, 4, 5, 7, 9, 11, 12], wave: 'triangle',
               mel: [4, -1, 2, 4, 5, -1, 4, -1, 2, -1, 1, 2, 0, -1, -1, -1,  4, -1, 5, 7, 5, -1, 4, -1, 3, -1, 2, 1, 2, -1, -1, -1], bass: [0, 0, 5, 5, 3, 3, 4, 4] },
    warm:    { bpm: 104, root: 55, scale: [0, 2, 4, 5, 7, 9, 10, 12], wave: 'triangle',
               mel: [0, 2, 4, -1, 4, 5, 6, -1, 5, 4, 2, -1, 4, -1, -1, -1,  6, 5, 4, -1, 2, 4, 5, -1, 4, 2, 1, -1, 0, -1, -1, -1], bass: [0, 0, 6, 6, 3, 3, 4, 4] },
    night:   { bpm: 66, root: 64, scale: [0, 2, 3, 5, 7, 8, 10, 12], wave: 'sine',
               mel: [7, -1, -1, 4, -1, -1, 3, -1, 2, -1, -1, -1, 4, -1, -1, -1,  5, -1, -1, 4, -1, -1, 2, -1, 0, -1, -1, -1, -1, -1, -1, -1], bass: [0, 0, 5, 5, 3, 3, 4, 4], vol: 0.8 },
    ending:  { bpm: 100, root: 60, scale: [0, 2, 4, 5, 7, 9, 11, 12], wave: 'triangle',
               mel: [4, 5, 7, -1, 7, 6, 5, 4, 3, 4, 5, -1, 2, -1, -1, -1,  4, 5, 7, -1, 7, 8, 7, 5, 4, 2, 1, 2, 0, -1, -1, -1], bass: [0, 0, 3, 3, 4, 4, 0, 0] },
    menu:    { bpm: 104, root: 62, scale: [0, 2, 4, 7, 9, 12, 14, 16], wave: 'triangle',
               mel: [2, -1, 3, 4, -1, 3, 2, -1, 0, 1, 2, -1, 1, -1, -1, -1,  2, -1, 4, 5, -1, 4, 3, -1, 2, 1, 0, -1, 0, -1, -1, -1], bass: [0, 0, 3, 3, 1, 1, 4, 4] },
  };
  var mus = { mood: null, step: 0, next: 0 };
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  A.setMood = function (m) { if (mus.mood === m) return; mus.mood = m; mus.step = 0; if (A.ok) mus.next = now() + 0.1; };
  A.tick = function () { // call each frame
    if (!A.ok || !mus.mood || A.muted) return;
    var M = MOODS[mus.mood]; if (!M) return;
    var stepDur = 60 / M.bpm / 2, t = now();
    if (mus.next < t - 0.5) mus.next = t + 0.05;
    while (mus.next < t + 0.2) {
      var i = mus.step % M.mel.length, deg = M.mel[i], vol = (M.vol || 1);
      if (deg >= 0) {
        var note = M.root + M.scale[deg % M.scale.length] + (deg >= M.scale.length ? 12 : 0);
        tone(mtof(note), stepDur * 1.7, M.wave, 0.22 * vol, mus.next, A.music);
      }
      if (i % 4 === 0) {
        var b = M.bass[(i / 4) % M.bass.length];
        tone(mtof(M.root - 24 + M.scale[b]), stepDur * 3.6, 'sine', 0.35 * vol, mus.next, A.music);
        if (i % 8 === 0) tone(mtof(M.root - 12 + M.scale[(b + 2) % 8]), stepDur * 3, 'sine', 0.08 * vol, mus.next, A.music);
      }
      mus.next += stepDur; mus.step++;
    }
  };

  A.setMuted = function (m) {
    A.muted = m;
    try { localStorage.setItem('hutch2d_mute', m ? '1' : '0'); } catch (e) {}
    if (A.ok) A.master.gain.setTargetAtTime(m ? 0 : 0.9, now(), 0.05);
  };

  window.HAudio = A;
})();
