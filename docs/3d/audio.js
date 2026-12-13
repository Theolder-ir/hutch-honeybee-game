// =====================================================================
// سیستم صدا: همه‌ی صداها با Web Audio ساخته می‌شوند (بدون فایل)
// - صدای بال زدن هاچ (ویزویز پیوسته که با سرعت تغییر می‌کند)
// - صدای حرف زدن شخصیت‌ها (ویزویز هجایی با زیر و بمی هر شخصیت)
// - موسیقی پس‌زمینه برای هر حال‌وهوا، باران، باد، رعد و افکت‌ها
// اگر خواستی فایل صوتی خودت را بگذاری، مسیرش را در SOUND_FILES بنویس.
// =====================================================================

export const SOUND_FILES = {
  music: '',   // مثلاً 'sounds/music.mp3' (اگر خالی باشد، موسیقی ساختگی پخش می‌شود)
  wing: '',    // مثلاً 'sounds/wing.mp3' (حلقه‌ای)
};

const rand = (a, b) => a + Math.random() * (b - a);

const MOODS = {
  happy:   { root: 392, scale: [0, 2, 4, 7, 9, 12, 14, 16], tempo: 116, wave: 'triangle', vol: .5, pat: [0, 2, 4, 2, 5, null, 4, 2, 3, 4, 5, 7, 4, null, 2, null] },
  tense:   { root: 220, scale: [0, 3, 5, 7, 10, 12, 15, 17], tempo: 138, wave: 'square', vol: .22, pat: [0, null, 0, 3, null, 2, 0, null, 4, null, 3, 2, 0, null, 1, null] },
  mystery: { root: 294, scale: [0, 3, 5, 7, 10, 12, 15, 17], tempo: 88, wave: 'sine', vol: .55, pat: [0, null, 2, null, 4, 3, null, null, 5, null, 4, null, 2, null, null, null] },
  calm:    { root: 349, scale: [0, 2, 4, 7, 9, 12, 14, 16], tempo: 92, wave: 'sine', vol: .6, pat: [0, 2, 4, null, 5, 4, 2, null, 3, null, 2, 1, 0, null, null, null] },
  warm:    { root: 330, scale: [0, 2, 4, 7, 9, 12, 14, 16], tempo: 100, wave: 'triangle', vol: .45, pat: [0, null, 3, 2, null, 4, null, 2, 0, null, 3, null, 4, 5, null, null] },
  night:   { root: 196, scale: [0, 3, 5, 7, 10, 12, 15, 17], tempo: 66, wave: 'sine', vol: .6, pat: [0, null, null, 2, null, null, 4, null, 3, null, null, 1, null, null, null, null] },
  finale:  { root: 392, scale: [0, 2, 4, 7, 9, 12, 14, 16], tempo: 84, wave: 'triangle', vol: .55, pat: [4, 2, 0, 2, 4, 4, 4, null, 2, 2, 2, null, 4, 6, 6, null] },
};

export const AudioSys = {
  ctx: null, muted: false, mood: null,

  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const ctx = this.ctx = new C();
    this.master = ctx.createGain(); this.master.gain.value = .85; this.master.connect(ctx.destination);
    this.musicG = ctx.createGain(); this.musicG.gain.value = .16; this.musicG.connect(this.master);
    this.sfxG = ctx.createGain(); this.sfxG.gain.value = 1; this.sfxG.connect(this.master);

    // بافر نویز سفید برای باران، باد، رعد و نیش
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    this._buildWing();
    this._buildHornetBuzz();
    this.rainG = this._noiseLoop('lowpass', 1400, .7);
    this.windG = this._noiseLoop('bandpass', 380, 1.4);

    this.nextNote = ctx.currentTime + .3; this.beat = 0;
    setInterval(() => this._schedule(), 90);
    if (SOUND_FILES.music) this._loadMusicFile();
  },

  // ---------- بال زدن هاچ: دو اسیلاتور اره‌ای + فیلتر + لرزش سریع ----------
  _buildWing() {
    const ctx = this.ctx;
    this.wingG = ctx.createGain(); this.wingG.gain.value = 0; this.wingG.connect(this.sfxG);
    if (SOUND_FILES.wing) {
      fetch(SOUND_FILES.wing).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(buf => {
        const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(this.wingG); s.start();
        this.wingFile = s;
      }).catch(() => {});
    }
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 560; bp.Q.value = 1.1;
    const trem = ctx.createGain(); trem.gain.value = .55;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 36;
    const lfoG = ctx.createGain(); lfoG.gain.value = .45; lfo.connect(lfoG); lfoG.connect(trem.gain); lfo.start();
    this.wingOsc = [];
    for (const det of [0, 9, -6]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 200; o.detune.value = det;
      o.connect(bp); o.start(); this.wingOsc.push(o);
    }
    bp.connect(trem);
    if (!SOUND_FILES.wing) trem.connect(this.wingG);
  },
  setWing(speed01, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = 175 + speed01 * 95;
    this.wingOsc.forEach(o => o.frequency.setTargetAtTime(f, t, .08));
    this.wingG.gain.setTargetAtTime(active ? .045 + speed01 * .075 : 0, t, .12);
  },

  // ---------- ویزویز تهدیدآمیز زنبورهای سرخ ----------
  _buildHornetBuzz() {
    const ctx = this.ctx;
    this.hornetG = ctx.createGain(); this.hornetG.gain.value = 0; this.hornetG.connect(this.sfxG);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    for (const fr of [118, 121.5]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.connect(f); o.start();
    }
    f.connect(this.hornetG);
  },
  setHornet(p) { if (this.ctx) this.hornetG.gain.setTargetAtTime(p * .09, this.ctx.currentTime, .15); },

  _noiseLoop(type, freq, q) {
    const ctx = this.ctx;
    const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0;
    s.connect(f); f.connect(g); g.connect(this.sfxG); s.start();
    g.filter = f;
    return g;
  },
  setRain(v) { if (this.ctx) this.rainG.gain.setTargetAtTime(v * .22, this.ctx.currentTime, .5); },
  setWind(v) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.windG.gain.setTargetAtTime(v * .25, t, .3);
    this.windG.filter.frequency.setTargetAtTime(300 + v * 500, t, .3);
  },

  // ---------- حرف زدن: هجاهای ویزویزی ----------
  talk(pitch = 1, dur = 1) {
    if (!this.ctx || !pitch) return;
    const ctx = this.ctx;
    let t = ctx.currentTime + .02;
    const end = t + Math.min(dur, 3);
    while (t < end) {
      const syl = rand(.07, .15);
      const base = 210 * pitch;
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(base * rand(.85, 1.3), t);
      o.frequency.linearRampToValueAtTime(base * rand(.8, 1.45), t + syl);
      const vib = ctx.createOscillator(); vib.frequency.value = 48;
      const vg = ctx.createGain(); vg.gain.value = 26 * pitch; vib.connect(vg); vg.connect(o.frequency);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = rand(700, 1900) * Math.sqrt(pitch); f.Q.value = 3.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(.32, t + .015);
      g.gain.exponentialRampToValueAtTime(.001, t + syl);
      o.connect(f); f.connect(g); g.connect(this.sfxG);
      o.start(t); o.stop(t + syl + .02); vib.start(t); vib.stop(t + syl + .02);
      t += syl + rand(.015, .06);
    }
  },

  // ---------- افکت‌ها ----------
  tone(freq, dur, type = 'sine', vol = .3, slide = 0, when = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g); g.connect(this.sfxG); o.start(t); o.stop(t + dur + .05);
  },
  noiseHit(dur, type, freq, vol, when = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfxG); s.start(t, Math.random()); s.stop(t + dur + .05);
  },
  sfx(name) {
    switch (name) {
      case 'collect': this.tone(880, .12, 'triangle', .25); this.tone(1320, .18, 'triangle', .22, 0, .07); break;
      case 'dew': this.tone(1200, .2, 'sine', .25, -500); this.tone(1800, .15, 'sine', .15, 0, .08); break;
      case 'sting': this.noiseHit(.12, 'highpass', 2500, .35); this.tone(700, .15, 'sawtooth', .15, -400); break;
      case 'hit': this.tone(300, .15, 'square', .18, -150); break;
      case 'pop': this.tone(500, .25, 'triangle', .25, 600); this.noiseHit(.2, 'bandpass', 900, .25); break;
      case 'hurt': this.tone(260, .35, 'square', .22, -180); this.noiseHit(.2, 'lowpass', 600, .3); break;
      case 'break': this.noiseHit(.35, 'lowpass', 500, .55); this.tone(140, .3, 'triangle', .3, -60); break;
      case 'thunder': this.noiseHit(2.6, 'lowpass', 260, 1.0); this.noiseHit(1.2, 'lowpass', 900, .35, .05); break;
      case 'chirp': this.tone(2200, .12, 'sine', .2, 900); this.tone(2600, .1, 'sine', .18, 700, .14); break;
      case 'step': [0, 4, 7].forEach((s, i) => this.tone(660 * Math.pow(2, s / 12), .25, 'triangle', .2, 0, i * .08)); break;
      case 'win': [0, 4, 7, 12, 16].forEach((s, i) => this.tone(523 * Math.pow(2, s / 12), .4, 'triangle', .25, 0, i * .11)); break;
      case 'lose': [7, 4, 0, -5].forEach((s, i) => this.tone(392 * Math.pow(2, s / 12), .4, 'triangle', .22, 0, i * .16)); break;
      case 'splash': this.noiseHit(.8, 'bandpass', 1200, .5); this.tone(400, .5, 'sine', .2, 500); break;
    }
  },

  // ---------- موسیقی پس‌زمینه ----------
  setMood(name) { this.mood = MOODS[name] || MOODS.happy; },
  _note(f, t, d, type, vol) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + d);
    o.connect(g); g.connect(this.musicG); o.start(t); o.stop(t + d + .05);
  },
  _schedule() {
    if (!this.ctx || !this.mood || this.musicFile) return;
    const m = this.mood;
    while (this.nextNote < this.ctx.currentTime + .3) {
      const step = 60 / m.tempo / 2;
      const deg = m.pat[this.beat % m.pat.length];
      if (deg !== null && deg !== undefined) this._note(m.root * Math.pow(2, m.scale[deg] / 12), this.nextNote, step * 1.7, m.wave, m.vol);
      if (this.beat % 8 === 0) {
        const bassDeg = [0, 3, 4, 0][Math.floor(this.beat / 8) % 4];
        this._note(m.root / 2 * Math.pow(2, m.scale[bassDeg] / 12), this.nextNote, step * 7, 'sine', m.vol * .9);
      }
      this.beat++; this.nextNote += step;
    }
  },
  _loadMusicFile() {
    const a = new Audio(SOUND_FILES.music); a.loop = true; a.volume = .4;
    a.play().then(() => { this.musicFile = a; }).catch(() => {});
  },

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : .85, this.ctx.currentTime, .05);
    if (this.musicFile) this.musicFile.muted = this.muted;
    return this.muted;
  },
};
