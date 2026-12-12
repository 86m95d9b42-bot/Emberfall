'use strict';
/* =========================================================================
   21. SETTINGS, SOUND & MUSIC
   Everything audible is synthesised live with the Web Audio API: filtered
   noise, inharmonic metal partials, plucked strings (Karplus-Strong), FM
   bells and a generated reverb, so nothing is a plain beep. A small
   look-ahead sequencer plays the town tavern tune, dungeon ambience and
   battle music.
   ========================================================================= */

const Settings = {
  data: { master: 0.8, music: 0.55, sfx: 0.85, speed: 1, fastEnemies: false, difficulty: 'normal', keepFloors: true, tips: true, seen: {}, mix: {} },
  load() {
    try {
      const saved = JSON.parse(window.localStorage.getItem('emberfall-settings') || window.localStorage.getItem('wardens-grid-settings') || 'null');
      if (saved && typeof saved === 'object') this.data = { ...this.data, ...saved, seen: { ...(saved.seen || {}) }, mix: saved.mix && typeof saved.mix === 'object' ? saved.mix : {} };
    } catch (e) { /* storage can be unavailable; defaults are fine */ }
  },
  save() {
    try { window.localStorage.setItem('emberfall-settings', JSON.stringify(this.data)); } catch (e) { /* ignore */ }
    Sound.applyVolumes();
  },
  set(key, value) { this.data[key] = value; this.save(); },
  /** Multiplier for animation time: the speed setting, plus a further cut during enemy turns. */
  timeScale() {
    let k = 1 / (this.data.speed || 1);
    if (this.data.fastEnemies && typeof battle !== 'undefined' && battle && battle.active && battle.active.team === 'enemy') k *= 0.45;
    if (typeof Auto !== 'undefined' && Auto.on) k /= Auto.speed;
    return k;
  },
};

const DIFFICULTY = {
  story:  { label: 'Story',  hp: 0.75, dmg: -1, gold: 1,    about: 'Enemies have 25% less health and hit 1 softer.' },
  normal: { label: 'Normal', hp: 1,    dmg: 0,  gold: 1,    about: 'The intended challenge.' },
  hard:   { label: 'Hard',   hp: 1.3,  dmg: 1,  gold: 1.25, about: 'Enemies have 30% more health and hit 1 harder. +25% gold.' },
};
/** The difficulty setting, made harder by each Ascension the party has taken on. */
const difficulty = () => {
  const base = DIFFICULTY[Settings.data.difficulty] || DIFFICULTY.normal;
  const level = (typeof party !== 'undefined' && party && party.ascension) || 0;
  if (!level) return base;
  return { ...base, hp: base.hp * (1 + ASCENSION.hp * level), dmg: base.dmg + ASCENSION.dmg * level, gold: base.gold * (1 + ASCENSION.gold * level) };
};

const Sound = {
  ctx: null, ready: false,
  ksCache: new Map(),

  init() {
    if (this.ctx || CONFIG.headless) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    this.master.connect(comp).connect(ctx.destination);
    this.sfxBus = ctx.createGain(); this.sfxBus.connect(this.master);
    this.musicBus = ctx.createGain();
    const shelf = ctx.createBiquadFilter(); shelf.type = 'highshelf'; shelf.frequency.value = 4500; shelf.gain.value = -9;
    const warm = ctx.createBiquadFilter(); warm.type = 'lowpass'; warm.frequency.value = 9000; warm.Q.value = 0.5;
    this.musicBus.connect(shelf).connect(warm).connect(this.master);
    // A generated stone-hall reverb, shared by everything through a send.
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(2.6, 2.4);
    this.reverbReturn = ctx.createGain(); this.reverbReturn.gain.value = 0.55;
    this.reverb.connect(this.reverbReturn).connect(this.master);
    this.noiseBuf = this.makeNoise();
    this.applyVolumes();
    this.ready = true;
  },

  /** Browsers only allow audio after a click or key press. */
  unlock() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },

  applyVolumes() {
    if (!this.ctx) return;
    const s = Settings.data, t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.master, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(s.sfx, t, 0.05);
    this.musicBus.gain.setTargetAtTime(s.music * 0.8, t, 0.05);
  },

  /** How echoey the world is: big halls below ground, drier in town. */
  setSpace(wet) { if (this.ctx) this.reverbReturn.gain.setTargetAtTime(wet, this.ctx.currentTime, 0.4); },

  impulse(seconds, decay) {
    const rate = this.ctx.sampleRate, len = Math.floor(rate * seconds), buf = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const early = i < rate * 0.08 && Math.random() < 0.004 ? 2 : 1;           // a few early reflections
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay) * early;
      }
    }
    return buf;
  },

  makeNoise() {
    const rate = this.ctx.sampleRate, len = rate * 2, buf = this.ctx.createBuffer(1, len, rate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  },

  /** Route a voice: optional stereo pan and a reverb send. */
  out(node, { pan = 0, rev = 0.25, bus = 'sfx' } = {}) {
    const ctx = this.ctx;
    let tail = node;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); tail.connect(p); tail = p; }
    tail.connect(bus === 'music' ? this.musicBus : this.sfxBus);
    if (rev > 0) { const send = ctx.createGain(); send.gain.value = rev; tail.connect(send).connect(this.reverb); }
  },

  /** Attack/decay envelope on a gain node. */
  env(gain, t, { peak = 0.5, attack = 0.004, hold = 0, release = 0.2, curve = 'exp' } = {}) {
    const g = gain.gain;
    g.setValueAtTime(0.0001, t);
    g.linearRampToValueAtTime(peak, t + attack);
    if (hold) g.setValueAtTime(peak, t + attack + hold);
    if (curve === 'exp') g.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
    else g.linearRampToValueAtTime(0.0001, t + attack + hold + release);
    return t + attack + hold + release;
  },

  /** Filtered noise: hits, whooshes, hiss, rumble, splashes. */
  noise(t, { dur = 0.2, type = 'bandpass', freq = 1200, freqEnd = null, q = 1, gain = 0.4, attack = 0.003, hold = 0, pan = 0, rev = 0.25, bus = 'sfx', rate = 1 } = {}) {
    const ctx = this.ctx, src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.playbackRate.value = rate;
    src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + attack + hold + dur);
    const g = ctx.createGain();
    const end = this.env(g, t, { peak: gain, attack, hold, release: dur });
    src.connect(f).connect(g);
    this.out(g, { pan, rev, bus });
    src.start(t, Math.random() * 1.5); src.stop(end + 0.05);
  },

  /** An oscillator with a pitch glide and optional low-pass. */
  tone(t, { type = 'sine', freq = 440, freqEnd = null, dur = 0.3, gain = 0.3, attack = 0.005, hold = 0, pan = 0, rev = 0.25, bus = 'sfx', lp = null, lpEnd = null, detune = 0, vibrato = 0 } = {}) {
    const ctx = this.ctx, o = ctx.createOscillator();
    o.type = type; o.detune.value = detune;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(10, freqEnd), t + attack + hold + dur);
    let node = o;
    if (vibrato) {
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = 5.5; lg.gain.value = freq * vibrato;
      lfo.connect(lg).connect(o.frequency); lfo.start(t); lfo.stop(t + attack + hold + dur + 0.1);
    }
    if (lp) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2;
      f.frequency.setValueAtTime(lp, t);
      if (lpEnd) f.frequency.exponentialRampToValueAtTime(lpEnd, t + attack + hold + dur);
      node.connect(f); node = f;
    }
    const g = ctx.createGain();
    const end = this.env(g, t, { peak: gain, attack, hold, release: dur });
    node.connect(g);
    this.out(g, { pan, rev, bus });
    o.start(t); o.stop(end + 0.05);
  },

  /** Ringing metal: inharmonic partials that die away at different speeds, plus a scrape. */
  metal(t, { freq = 520, dur = 0.8, gain = 0.22, pan = 0, rev = 0.35 } = {}) {
    for (const [ratio, amp, life] of [[1, 1, 1], [2.76, 0.6, 0.7], [5.4, 0.4, 0.45], [8.93, 0.25, 0.3], [13.3, 0.15, 0.2]]) {
      this.tone(t, { freq: freq * ratio * rand(0.995, 1.005), dur: dur * life, gain: gain * amp, attack: 0.001, pan, rev });
    }
    this.noise(t, { type: 'highpass', freq: 3000, dur: 0.06, gain: gain * 1.2, pan, rev: rev * 0.5 });
  },

  /**
   * Plucked strings, modelled physically (extended Karplus-Strong): a pick or finger
   * excitation shaped by where the string is plucked, a string loop whose damping
   * depends on pitch, and then the instrument's wooden body as resonant filters.
   */
  STRINGS: {
    guitar:    { decay: 4, stretch: 0.55, pick: 0.55, position: 0.2, courses: [0], body: [[98, 5, 2.5], [204, 5, 3], [400, 2.5, 2], [2800, -3, 1]], shelf: [4500, -9], level: 0.85 },
    lute:      { decay: 2.4, stretch: 0.75, pick: 0.2, position: 0.12, courses: [-4, 4], body: [[150, 4, 2.5], [330, 4, 3], [1200, 2, 1.5]], shelf: [6000, -5], level: 1.3 },
    harp:      { decay: 5, stretch: 0.62, pick: 0.72, position: 0.42, courses: [0], body: [[180, 3, 1.5], [600, 1.5, 1]], shelf: [4000, -8], level: 0.56 },
    pizzicato: { decay: 1, stretch: 0.5, pick: 0.6, position: 0.25, courses: [0], body: [[120, 6, 2], [260, 4, 2], [700, 1, 1.5]], shelf: [2200, -12], level: 0.96 },
  },

  stringBuffer(midi, kind, cents) {
    const key = `${kind}:${midi}:${cents}`;
    if (this.ksCache.has(key)) return this.ksCache.get(key);
    const p = this.STRINGS[kind], rate = this.ctx.sampleRate;
    const freq = midiHz(midi) * Math.pow(2, cents / 1200);
    const t60 = Math.min(6, p.decay * Math.pow(220 / freq, 0.45));
    const len = Math.floor(rate * Math.min(t60 * 1.1, 6));
    const S = p.stretch, delay = rate / freq - (1 - S);                 // the loop filter adds (1-S) samples of delay
    const gain = Math.pow(0.001, 1 / (freq * t60));
    const buf = this.ctx.createBuffer(1, len, rate), y = buf.getChannelData(0);
    // excitation: one period of noise, softened by the pick or fingertip, combed by pluck position
    const period = Math.max(2, Math.round(delay)), ex = new Float32Array(period);
    let lp = 0;
    for (let i = 0; i < period; i++) { lp = lp * p.pick + (Math.random() * 2 - 1) * (1 - p.pick); ex[i] = lp; }
    const comb = Math.max(1, Math.round(p.position * period));
    let power = 0;
    for (let i = period - 1; i >= 0; i--) { ex[i] -= i >= comb ? ex[i - comb] : 0; power += ex[i] * ex[i]; }
    const norm = 0.6 / Math.sqrt(power / period || 1);
    for (let i = 0; i < period; i++) ex[i] *= norm;
    const at = n => { if (n < 0) return 0; const i = Math.floor(n), f = n - i; return y[i] * (1 - f) + (i + 1 < y.length ? y[i + 1] : 0) * f; };
    for (let n = 0; n < len; n++) {
      const back = n - delay;
      y[n] = (n < period ? ex[n] : 0) + (back >= 1 ? gain * (S * at(back) + (1 - S) * at(back - 1)) : 0);
    }
    this.ksCache.set(key, buf);
    return buf;
  },

  /** Play a plucked-string instrument: `inst` is guitar, lute, harp or pizzicato. */
  pluck(t, midi, { gain = 0.3, bright = 0.5, inst = null, pan = 0, rev = 0.3, bus = 'sfx' } = {}) {
    const kind = inst || (bright >= 0.85 ? 'harp' : bright <= 0.3 ? 'pizzicato' : bright < 0.6 ? 'guitar' : 'lute');
    const p = this.STRINGS[kind], ctx = this.ctx;
    // the wooden body: a few resonances, and the top end rolled off
    const input = ctx.createGain(); input.gain.value = gain * p.level / p.courses.length;
    let tail = input;
    for (const [f, db, q] of p.body) { const b = ctx.createBiquadFilter(); b.type = 'peaking'; b.frequency.value = f; b.gain.value = db; b.Q.value = q; tail.connect(b); tail = b; }
    const shelf = ctx.createBiquadFilter(); shelf.type = 'highshelf'; shelf.frequency.value = p.shelf[0]; shelf.gain.value = p.shelf[1];
    tail.connect(shelf);
    this.out(shelf, { pan, rev, bus });
    for (const cents of p.courses) {
      const src = ctx.createBufferSource(); src.buffer = this.stringBuffer(midi, kind, cents);
      src.connect(input); src.start(t + (cents > 0 ? 0.004 : 0));
    }
  },

  /** Church or tubular bell: inharmonic partials (hum, prime, tierce, quint, nominal...) that beat slowly and ring on. */
  bellRing(t, freq, { gain = 0.15, dur = 4.5, pan = 0, rev = 0.5, bus = 'sfx' } = {}) {
    const partials = [[0.5, 0.45, 1], [1, 0.6, 0.85], [1.19, 0.5, 0.6], [1.5, 0.25, 0.45], [2, 0.9, 0.5],
                      [2.51, 0.3, 0.3], [2.66, 0.25, 0.25], [3.01, 0.2, 0.2], [4.17, 0.12, 0.12], [5.43, 0.08, 0.08]];
    for (const [ratio, amp, life] of partials) {
      const f = freq * ratio;
      for (const beat of ratio <= 2 ? [-0.35, 0.35] : [0]) {                 // pairs a fraction of a hertz apart: the shimmer
        this.tone(t, { freq: f + beat, dur: dur * life, gain: gain * amp * (ratio <= 2 ? 0.6 : 1), attack: 0.002, pan, rev, bus });
      }
    }
    this.noise(t, { type: 'highpass', freq: 2500, dur: 0.03, gain: gain * 0.6, pan, rev: rev * 0.5, bus });     // the clapper's strike
  },

  /** Music box / celesta: a struck steel tine with a quick metallic overtone and a tiny click. */
  musicBox(t, freq, { gain = 0.12, dur = 1.8, pan = 0, rev = 0.4, bus = 'sfx' } = {}) {
    this.tone(t, { freq, dur, gain, attack: 0.002, pan, rev, bus });
    this.tone(t, { freq: freq + 1.2, dur: dur * 0.8, gain: gain * 0.4, attack: 0.002, pan, rev, bus });
    this.tone(t, { freq: freq * 5.93, dur: 0.18, gain: gain * 0.35, attack: 0.001, pan, rev, bus });
    this.tone(t, { freq: freq * 2, dur: dur * 0.35, gain: gain * 0.15, attack: 0.001, pan, rev, bus });
    this.noise(t, { type: 'highpass', freq: 5000, dur: 0.008, gain: gain * 0.5, pan, rev: 0.1, bus });
  },

  /** Wooden flute: soft harmonics, breath noise, a little pitch scoop and chiff, and vibrato that grows in. */
  flute(t, freq, { len = 0.4, gain = 0.06, pan = 0, rev = 0.35, bus = 'sfx' } = {}) {
    const ctx = this.ctx, end = t + len + 0.15;
    const amp = ctx.createGain(), g = amp.gain;
    g.setValueAtTime(0.0001, t); g.linearRampToValueAtTime(gain, t + 0.06);
    g.linearRampToValueAtTime(gain * 0.85, t + 0.15); g.setValueAtTime(gain * 0.85, t + Math.max(0.15, len));
    g.exponentialRampToValueAtTime(0.0001, end);
    const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = Math.min(6000, freq * 5);
    amp.connect(tone);
    this.out(tone, { pan, rev, bus });
    const vib = ctx.createOscillator(), vibDepth = ctx.createGain();
    vib.frequency.value = rand(4.8, 5.6);
    vibDepth.gain.setValueAtTime(0, t); vibDepth.gain.linearRampToValueAtTime(freq * 0.006, t + Math.min(0.5, len));
    vib.connect(vibDepth); vib.start(t); vib.stop(end);
    for (const [h, a] of [[1, 1], [2, 0.22], [3, 0.07], [4, 0.025]]) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.frequency.setValueAtTime(freq * h * 0.985, t); o.frequency.exponentialRampToValueAtTime(freq * h, t + 0.05);
      const vd = ctx.createGain(); vd.gain.value = h; vibDepth.connect(vd).connect(o.frequency);
      og.gain.value = a; o.connect(og).connect(amp); o.start(t); o.stop(end);
    }
    // breath: noise tuned around the note, and a short airy chiff at the start
    this.noise(t, { type: 'bandpass', freq: freq * 1.02, q: 4, dur: 0.12, hold: Math.max(0, len - 0.05), attack: 0.05, gain: gain * 0.6, pan, rev, bus });
    this.noise(t, { type: 'highpass', freq: 3500, dur: 0.05, gain: gain * 0.5, pan, rev, bus });
  },

  /** Bowed string section: detuned sawtooths with their own vibrato, the bridge and body resonances, and bow hiss. */
  bowed(t, freq, { len = 1, gain = 0.03, attack = 0.25, pan = 0, rev = 0.5, bus = 'sfx' } = {}) {
    const ctx = this.ctx, end = t + len + 0.45;
    const amp = ctx.createGain(), g = amp.gain;
    g.setValueAtTime(0.0001, t); g.linearRampToValueAtTime(gain, t + attack); g.setValueAtTime(gain, t + Math.max(attack, len));
    g.exponentialRampToValueAtTime(0.0001, end);
    let tail = amp;
    for (const [f, db, q] of [[280, 4, 1.5], [1100, 3, 1.2], [2600, 3, 1.5]]) { const b = ctx.createBiquadFilter(); b.type = 'peaking'; b.frequency.value = f; b.gain.value = db; b.Q.value = q; tail.connect(b); tail = b; }
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(5000, freq * 8); lp.Q.value = 0.4;
    tail.connect(lp);
    this.out(lp, { pan, rev, bus });
    for (const cents of [-7, 0, 7]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = cents + rand(-2, 2);
      const v = ctx.createOscillator(), vd = ctx.createGain();
      v.frequency.value = rand(4.8, 6); vd.gain.setValueAtTime(0, t); vd.gain.linearRampToValueAtTime(freq * 0.005, t + 0.4);
      v.connect(vd).connect(o.frequency); v.start(t); v.stop(end);
      const og = ctx.createGain(); og.gain.value = 0.33;
      o.connect(og).connect(amp); o.start(t); o.stop(end);
    }
    this.noise(t, { type: 'bandpass', freq: 2500, q: 1, dur: 0.3, hold: Math.max(0, len - 0.2), attack: attack, gain: gain * 0.25, pan, rev, bus });
  },

  /** French horns: brassy filter that opens with the breath, a small pitch scoop, mellow body. */
  horn(t, freq, { len = 0.6, gain = 0.05, pan = 0, rev = 0.45, bus = 'sfx' } = {}) {
    const ctx = this.ctx, end = t + len + 0.3;
    const amp = ctx.createGain(), g = amp.gain;
    g.setValueAtTime(0.0001, t); g.linearRampToValueAtTime(gain, t + 0.07); g.setValueAtTime(gain * 0.9, t + Math.max(0.1, len));
    g.exponentialRampToValueAtTime(0.0001, end);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.2;
    lp.frequency.setValueAtTime(freq * 1.2, t); lp.frequency.linearRampToValueAtTime(freq * 6, t + 0.08); lp.frequency.linearRampToValueAtTime(freq * 3.5, t + 0.3);
    const formant = ctx.createBiquadFilter(); formant.type = 'peaking'; formant.frequency.value = 450; formant.gain.value = 5; formant.Q.value = 1.4;
    amp.connect(lp).connect(formant);
    this.out(formant, { pan, rev, bus });
    for (const cents of [-5, 5]) {
      for (const [type, a] of [['sawtooth', 0.7], ['square', 0.25]]) {
        const o = ctx.createOscillator(); o.type = type;
        o.frequency.setValueAtTime(freq * Math.pow(2, (cents - 40) / 1200), t); o.frequency.exponentialRampToValueAtTime(freq * Math.pow(2, cents / 1200), t + 0.06);
        const og = ctx.createGain(); og.gain.value = a * 0.5;
        o.connect(og).connect(amp); o.start(t); o.stop(end);
      }
    }
  },

  /** Choir singing "ah": detuned voices with vibrato through three vowel formants. */
  choir(t, freq, { len = 1, gain = 0.04, pan = 0, rev = 0.6, bus = 'sfx' } = {}) {
    const ctx = this.ctx, end = t + len + 0.5;
    const amp = ctx.createGain(), g = amp.gain;
    g.setValueAtTime(0.0001, t); g.linearRampToValueAtTime(gain, t + Math.min(0.35, len * 0.5)); g.setValueAtTime(gain, t + len);
    g.exponentialRampToValueAtTime(0.0001, end);
    const mix = ctx.createGain(); mix.gain.value = 1;
    for (const [f, q, a] of [[730, 7, 1], [1090, 9, 0.55], [2440, 11, 0.3]]) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const bg = ctx.createGain(); bg.gain.value = a * 3;
      amp.connect(bp).connect(bg).connect(mix);
    }
    this.out(mix, { pan, rev, bus });
    for (let i = 0; i < 4; i++) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = rand(-14, 14);
      const v = ctx.createOscillator(), vd = ctx.createGain(); v.frequency.value = rand(4.5, 5.8); vd.gain.value = freq * 0.007;
      v.connect(vd).connect(o.frequency); v.start(t); v.stop(end);
      const og = ctx.createGain(); og.gain.value = 0.25;
      o.connect(og).connect(amp); o.start(t); o.stop(end);
    }
    this.noise(t, { type: 'bandpass', freq: 1200, q: 2, dur: 0.3, hold: Math.max(0, len - 0.3), attack: 0.3, gain: gain * 0.1, pan, rev, bus });
  },

  /** Pipe organ: flue-pipe harmonics, a soft chiff as the pipe speaks, and a gentle tremulant. */
  organ(t, freq, { len = 0.6, gain = 0.05, pan = 0, rev = 0.6, bus = 'sfx' } = {}) {
    const ctx = this.ctx, end = t + len + 0.18;
    const amp = ctx.createGain(), g = amp.gain;
    g.setValueAtTime(0.0001, t); g.linearRampToValueAtTime(gain, t + 0.05); g.setValueAtTime(gain, t + Math.max(0.05, len));
    g.exponentialRampToValueAtTime(0.0001, end);
    const trem = ctx.createGain(); trem.gain.value = 1;
    const lfo = ctx.createOscillator(), ld = ctx.createGain(); lfo.frequency.value = 5.8; ld.gain.value = 0.08;
    lfo.connect(ld).connect(trem.gain); lfo.start(t); lfo.stop(end);
    amp.connect(trem);
    this.out(trem, { pan, rev, bus });
    for (const [h, a] of [[1, 0.6], [2, 0.35], [3, 0.15], [4, 0.1], [6, 0.05]]) {
      const o = ctx.createOscillator(); o.frequency.value = freq * h;
      const og = ctx.createGain(); og.gain.value = a;
      o.connect(og).connect(amp); o.start(t); o.stop(end);
    }
    this.noise(t, { type: 'bandpass', freq: freq * 2, q: 5, dur: 0.06, attack: 0.01, gain: gain * 0.4, pan, rev, bus });
  },

  /** FM bell for magical chimes: two slightly detuned carriers so it rings and shimmers. */
  bell(t, freq, { ratio = 3.5, index = 2, dur = 1.4, gain = 0.15, pan = 0, rev = 0.5, bus = 'sfx' } = {}) {
    const ctx = this.ctx;
    for (const detune of [0, 1.8]) {
      const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
      car.frequency.value = freq + detune; mod.frequency.value = (freq + detune) * ratio;
      mg.gain.setValueAtTime(freq * index, t); mg.gain.exponentialRampToValueAtTime(freq * 0.05, t + dur * 1.4);
      mod.connect(mg).connect(car.frequency);
      car.connect(g);
      const end = this.env(g, t, { peak: gain * 0.6, attack: 0.002, release: dur * 1.6 });
      this.out(g, { pan, rev, bus });
      car.start(t); mod.start(t); car.stop(end + 0.05); mod.stop(end + 0.05);
    }
  },

  /** A body blow: a falling sine thump with a muffled noise smack. */
  thud(t, { freq = 140, dur = 0.25, gain = 0.5, pan = 0, rev = 0.2, bus = 'sfx' } = {}) {
    this.tone(t, { freq, freqEnd: freq * 0.35, dur, gain, attack: 0.002, pan, rev, bus });
    this.noise(t, { type: 'lowpass', freq: 900, freqEnd: 200, dur: dur * 0.6, gain: gain * 0.7, pan, rev, bus });
  },

  /**
   * A skin drum: a membrane that bends down in pitch, two inharmonic overtones that
   * fade first, and a soft felt or hand slap. Low `freq` for bodhrán/taiko, higher for taps.
   */
  drum(t, { freq = 80, dur = 0.6, gain = 0.5, pan = 0, rev = 0.25, bus = 'sfx', slap = 0.3, bright = 1200 } = {}) {
    for (const [ratio, amp, life] of [[1, 1, 1], [1.59, 0.35, 0.45], [2.14, 0.18, 0.3]]) {
      this.tone(t, { freq: freq * ratio * 1.35, freqEnd: freq * ratio, dur: dur * life, gain: gain * amp, attack: 0.003, pan, rev, bus });
    }
    this.noise(t, { type: 'lowpass', freq: bright, freqEnd: bright * 0.3, q: 0.7, dur: 0.05 + dur * 0.08, gain: gain * slap, pan, rev, bus });
  },

  /** Several slightly detuned voices spread across the stereo field: strings, horns, choir-like pads. */
  ensemble(t, freq, { type = 'sawtooth', voices = 3, spread = 12, dur = 1, hold = 0, attack = 0.2, gain = 0.03, lp = 1400, lpEnd = null, rev = 0.5, bus = 'sfx', vibrato = 0.004 } = {}) {
    for (let i = 0; i < voices; i++) {
      const k = voices === 1 ? 0 : i / (voices - 1) * 2 - 1;
      this.tone(t, { type, freq, detune: k * spread + rand(-2, 2), dur, hold, attack, gain: gain / Math.sqrt(voices), lp, lpEnd, pan: k * 0.5, rev, bus, vibrato: vibrato * rand(0.8, 1.2) });
    }
  },

  /** Play a named effect. `x` (board/screen px) pans it left or right. */
  play(name, opts = {}) {
    if (!this.ready || CONFIG.headless) return;
    const fn = SFX[name];
    if (!fn) return;
    const pan = opts.x != null ? clamp((opts.x / 700) * 2 - 1, -1, 1) * 0.6 : 0;
    try { fn(this.ctx.currentTime + 0.01 + (opts.delay || 0), { pan, ...opts }); } catch (e) { /* never let audio break the game */ }
  },
};

const SND = Sound;
const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);
const vary = (v, amount = 0.08) => v * rand(1 - amount, 1 + amount);

/** Sound effects. Each gets the start time and { pan, ... }. Small random variation keeps repeats fresh. */
const SFX = {
  click: (t) => { SND.noise(t, { type: 'bandpass', freq: 2400, q: 3, dur: 0.03, gain: 0.12, rev: 0.05 }); SND.tone(t, { type: 'triangle', freq: 880, freqEnd: 660, dur: 0.05, gain: 0.05, rev: 0.05 }); },
  turn: (t) => { SND.bell(t, 1046, { ratio: 2, index: 0.8, dur: 0.5, gain: 0.05, rev: 0.4 }); },

  // weapons
  swing: (t, o) => SND.noise(t, { type: 'bandpass', freq: vary(700), freqEnd: 2600, q: 1.4, dur: 0.16, attack: 0.04, gain: 0.22, pan: o.pan, rev: 0.1 }),
  blade: (t, o) => {
    SFX.swing(t, o);
    SND.metal(t + 0.11, { freq: vary(1150, 0.1), dur: 0.35, gain: 0.07, pan: o.pan, rev: 0.25 });
    SND.noise(t + 0.11, { type: 'bandpass', freq: 3800, freqEnd: 1800, q: 2, dur: 0.12, gain: 0.25, pan: o.pan });
  },
  blunt: (t, o) => { SFX.swing(t, o); SND.thud(t + 0.12, { freq: vary(110), dur: 0.3, gain: 0.55, pan: o.pan }); SND.noise(t + 0.12, { type: 'bandpass', freq: 500, dur: 0.18, gain: 0.3, pan: o.pan }); },
  bite: (t, o) => { SND.noise(t, { type: 'bandpass', freq: 1800, q: 4, dur: 0.05, gain: 0.25, pan: o.pan }); SND.noise(t + 0.06, { type: 'bandpass', freq: 900, q: 3, dur: 0.12, gain: 0.3, pan: o.pan }); SND.tone(t + 0.04, { type: 'sawtooth', freq: 180, freqEnd: 90, dur: 0.15, gain: 0.08, lp: 900, pan: o.pan }); },
  chill: (t, o) => { SND.noise(t, { type: 'bandpass', freq: 3000, freqEnd: 600, q: 6, dur: 0.5, attack: 0.1, gain: 0.2, pan: o.pan, rev: 0.6 }); SND.tone(t, { type: 'sine', freq: 660, freqEnd: 330, dur: 0.5, gain: 0.06, vibrato: 0.02, pan: o.pan, rev: 0.6 }); },
  bow: (t, o) => {
    SND.tone(t, { type: 'triangle', freq: vary(196, 0.04), freqEnd: 180, dur: 0.22, gain: 0.2, lp: 1800, pan: o.pan });
    SND.noise(t, { type: 'bandpass', freq: 1400, dur: 0.05, gain: 0.25, pan: o.pan, rev: 0.1 });
    SND.noise(t + 0.03, { type: 'highpass', freq: 2500, freqEnd: 5000, dur: 0.25, attack: 0.05, gain: 0.1, pan: o.pan, rev: 0.15 });
  },
  arrowHit: (t, o) => { SND.noise(t, { type: 'bandpass', freq: 1200, q: 2, dur: 0.06, gain: 0.35, pan: o.pan }); SND.thud(t, { freq: 220, dur: 0.1, gain: 0.25, pan: o.pan }); },
  bolt: (t, o) => {
    SND.noise(t, { type: 'bandpass', freq: 600, freqEnd: 3000, q: 3, dur: 0.3, attack: 0.08, gain: 0.25, pan: o.pan, rev: 0.4 });
    SND.tone(t, { type: 'sawtooth', freq: 300, freqEnd: 900, dur: 0.3, gain: 0.06, lp: 2000, pan: o.pan, rev: 0.5 });
    SND.bell(t + 0.05, vary(1320, 0.05), { ratio: 1.41, index: 3, dur: 0.4, gain: 0.05, pan: o.pan });
  },
  shadow: (t, o) => {
    SND.noise(t, { type: 'bandpass', freq: 300, freqEnd: 1200, q: 4, dur: 0.4, attack: 0.1, gain: 0.3, pan: o.pan, rev: 0.6 });
    SND.tone(t, { type: 'sawtooth', freq: 70, freqEnd: 110, dur: 0.45, gain: 0.1, lp: 400, pan: o.pan, rev: 0.5, vibrato: 0.05 });
  },
  thorn: (t, o) => { SND.noise(t, { type: 'bandpass', freq: 2500, freqEnd: 800, q: 2, dur: 0.18, attack: 0.03, gain: 0.25, pan: o.pan }); SND.noise(t + 0.15, { type: 'highpass', freq: 3500, dur: 0.05, gain: 0.3, pan: o.pan }); },
  web: (t, o) => { SND.noise(t, { type: 'bandpass', freq: 1500, q: 1, dur: 0.15, gain: 0.25, pan: o.pan }); SND.noise(t + 0.1, { type: 'lowpass', freq: 800, dur: 0.3, gain: 0.2, pan: o.pan }); },

  // impacts
  hit: (t, o) => {
    const big = o.amount >= 6;
    SND.thud(t, { freq: vary(big ? 95 : 130), dur: big ? 0.35 : 0.22, gain: big ? 0.6 : 0.42, pan: o.pan });
    SND.noise(t, { type: 'bandpass', freq: vary(1600), q: 1.2, dur: 0.08, gain: 0.25, pan: o.pan, rev: 0.15 });
    if (o.armored) SND.metal(t, { freq: vary(700, 0.12), dur: 0.5, gain: 0.09, pan: o.pan });
    if (o.flanked) SND.noise(t + 0.03, { type: 'highpass', freq: 3000, dur: 0.15, gain: 0.25, pan: o.pan });
  },
  burn: (t, o) => { SND.noise(t, { type: 'highpass', freq: 2000, dur: 0.5, attack: 0.05, gain: 0.25, pan: o.pan, rev: 0.2 }); SND.noise(t, { type: 'lowpass', freq: 400, dur: 0.5, gain: 0.35, pan: o.pan }); },
  poison: (t, o) => { for (let i = 0; i < 4; i++) SND.tone(t + i * 0.07, { type: 'sine', freq: vary(300 + i * 90, 0.2), freqEnd: vary(700, 0.2), dur: 0.06, gain: 0.12, pan: o.pan, rev: 0.3 }); },
  heal: (t, o) => { [1047, 1319, 1568, 2093].forEach((f, i) => SND.bell(t + i * 0.06, f, { ratio: 2, index: 1.2, dur: 1, gain: 0.07, pan: o.pan, rev: 0.6 })); SND.noise(t, { type: 'highpass', freq: 5000, dur: 0.6, attack: 0.15, gain: 0.05, pan: o.pan, rev: 0.6 }); },
  death: (t, o) => {
    SND.thud(t + 0.15, { freq: 80, dur: 0.5, gain: 0.55, pan: o.pan, rev: 0.35 });
    SND.tone(t, { type: 'sawtooth', freq: vary(160), freqEnd: 60, dur: 0.5, gain: 0.09, lp: 700, lpEnd: 200, pan: o.pan, rev: 0.4 });
  },
  bones: (t, o) => { for (let i = 0; i < 7; i++) SND.noise(t + i * rand(0.03, 0.07), { type: 'bandpass', freq: rand(1500, 3500), q: 8, dur: 0.05, gain: 0.25, pan: o.pan, rev: 0.3 }); SFX.death(t, o); },
  wail: (t, o) => { SND.tone(t, { type: 'sine', freq: 880, freqEnd: 300, dur: 1.1, attack: 0.1, gain: 0.08, vibrato: 0.04, pan: o.pan, rev: 0.8 }); SND.noise(t, { type: 'bandpass', freq: 1200, freqEnd: 400, q: 5, dur: 1, attack: 0.2, gain: 0.15, pan: o.pan, rev: 0.8 }); },
  burst: (t, o) => { SND.thud(t, { freq: 70, dur: 0.6, gain: 0.7, pan: o.pan, rev: 0.4 }); SND.noise(t, { type: 'lowpass', freq: 1500, freqEnd: 150, dur: 0.7, gain: 0.6, pan: o.pan, rev: 0.4 }); SFX.poison(t + 0.1, o); },
  heroFall: (t, o) => { SFX.death(t, o); SND.bell(t + 0.2, 220, { ratio: 1.5, index: 1, dur: 2, gain: 0.08, rev: 0.8 }); },
  pit: (t, o) => { SND.tone(t, { type: 'sine', freq: 900, freqEnd: 120, dur: 0.6, gain: 0.1, pan: o.pan, rev: 0.5 }); SND.thud(t + 0.6, { freq: 60, dur: 0.4, gain: 0.3, rev: 0.7 }); },
  step: (t, o) => SND.noise(t, { type: 'bandpass', freq: vary({ splash: 900, dirt: 500, wood: 340, metal: 1700 }[o.surface] || 750, 0.15), q: { splash: 1, wood: 4, metal: 7 }[o.surface] || 2, dur: { splash: 0.18, metal: 0.12, wood: 0.09 }[o.surface] || 0.07, gain: o.soft ? 0.08 : 0.16, pan: o.pan, rev: 0.25 }),

  // skills
  fireball: (t, o) => {
    SND.noise(t, { type: 'bandpass', freq: 400, freqEnd: 2000, q: 1, dur: 0.35, attack: 0.15, gain: 0.3, rev: 0.3, pan: o.pan });
    SND.thud(t + 0.4, { freq: 60, dur: 0.8, gain: 0.7, rev: 0.6, pan: o.pan });
    SND.noise(t + 0.4, { type: 'lowpass', freq: 3000, freqEnd: 200, dur: 1.2, gain: 0.6, rev: 0.6, pan: o.pan });
    SND.noise(t + 0.45, { type: 'highpass', freq: 2500, dur: 0.9, gain: 0.15, rev: 0.3, pan: o.pan });
  },
  shieldBash: (t, o) => { SFX.swing(t, o); SND.metal(t + 0.1, { freq: 380, dur: 0.9, gain: 0.16, pan: o.pan }); SND.thud(t + 0.1, { freq: 90, gain: 0.6, pan: o.pan }); },
  volley: (t, o) => { for (let i = 0; i < 4; i++) SFX.bow(t + i * 0.07, o); },
  smite: (t, o) => { [523, 659, 784, 1047].forEach(f => SND.bell(t, f, { ratio: 2.01, index: 1.5, dur: 1.6, gain: 0.07, rev: 0.7 })); SND.metal(t + 0.15, { freq: 900, gain: 0.12, pan: o.pan }); SND.thud(t + 0.15, { freq: 120, gain: 0.5, pan: o.pan }); },
  whirlwind: (t, o) => { for (let i = 0; i < 3; i++) SND.noise(t + i * 0.12, { type: 'bandpass', freq: 500, freqEnd: 2400, q: 1.5, dur: 0.14, attack: 0.04, gain: 0.25, pan: Math.sin(i * 2) * 0.5 }); },
  flurry: (t, o) => { for (let i = 0; i < 3; i++) { SND.thud(t + i * 0.11, { freq: vary(150), dur: 0.12, gain: 0.35, pan: o.pan }); SND.noise(t + i * 0.11, { type: 'bandpass', freq: 1300, dur: 0.05, gain: 0.25, pan: o.pan }); } },
  song: (t, o) => { [62, 66, 69, 74, 78].forEach((m, i) => SND.pluck(t + i * 0.09, m, { gain: 0.22, bright: 0.7, pan: o.pan, rev: 0.5 })); SFX.heal(t + 0.4, o); },
  entangle: (t, o) => { for (let i = 0; i < 6; i++) SND.noise(t + i * 0.06, { type: 'bandpass', freq: rand(600, 1500), q: 2, dur: 0.12, gain: 0.18, pan: o.pan }); SND.tone(t, { type: 'sawtooth', freq: 60, freqEnd: 90, dur: 0.6, gain: 0.08, lp: 300, pan: o.pan }); },
  drain: (t, o) => { SFX.shadow(t, o); SND.tone(t + 0.2, { type: 'sine', freq: 200, freqEnd: 600, dur: 0.6, gain: 0.1, vibrato: 0.06, pan: o.pan, rev: 0.6 }); },
  spikeTrap: (t, o) => { SND.metal(t, { freq: 1400, dur: 0.3, gain: 0.08, pan: o.pan }); SND.noise(t, { type: 'bandpass', freq: 3000, dur: 0.08, gain: 0.2, pan: o.pan }); },
  mend: (t, o) => SFX.heal(t, o),
  talent: (t, o) => { SND.bell(t, 784, { ratio: 3, index: 2, dur: 0.8, gain: 0.08, pan: o.pan }); SFX.swing(t, o); },

  // bosses
  warn: (t) => { SND.tone(t, { type: 'sawtooth', freq: 110, dur: 0.9, attack: 0.15, gain: 0.12, lp: 600, rev: 0.6, vibrato: 0.01 }); SND.tone(t, { type: 'sawtooth', freq: 165, dur: 0.9, attack: 0.15, gain: 0.08, lp: 600, rev: 0.6, detune: 8 }); },
  slam: (t) => { SND.thud(t, { freq: 50, dur: 1.2, gain: 0.9, rev: 0.6 }); SND.noise(t, { type: 'lowpass', freq: 600, freqEnd: 60, dur: 1.4, gain: 0.7, rev: 0.5 }); for (let i = 0; i < 8; i++) SND.noise(t + 0.2 + i * 0.07, { type: 'bandpass', freq: rand(800, 2500), q: 6, dur: 0.06, gain: 0.15 }); },
  roar: (t) => { SND.tone(t, { type: 'sawtooth', freq: 90, freqEnd: 60, dur: 1.1, attack: 0.1, gain: 0.25, lp: 900, lpEnd: 300, rev: 0.6, vibrato: 0.08 }); SND.noise(t, { type: 'bandpass', freq: 500, q: 1.2, dur: 1, attack: 0.1, gain: 0.35, rev: 0.6 }); },

  // dungeon
  bump: () => SND.thud(SND.ctx.currentTime, { freq: 90, dur: 0.18, gain: 0.25, rev: 0.3 }),
  turnStep: (t) => SND.noise(t, { type: 'bandpass', freq: 600, dur: 0.12, attack: 0.03, gain: 0.06, rev: 0.2 }),
  encounter: (t) => { SND.thud(t, { freq: 70, dur: 0.8, gain: 0.8, rev: 0.6 }); SND.tone(t, { type: 'sawtooth', freq: 147, dur: 0.6, attack: 0.02, gain: 0.12, lp: 1400, lpEnd: 300, rev: 0.6 }); SND.tone(t, { type: 'sawtooth', freq: 156, dur: 0.6, attack: 0.02, gain: 0.1, lp: 1400, lpEnd: 300, rev: 0.6 }); },
  chest: (t) => { SND.tone(t, { type: 'sawtooth', freq: 140, freqEnd: 220, dur: 0.4, attack: 0.05, gain: 0.07, lp: 800, vibrato: 0.05, rev: 0.3 }); SFX.coins(t + 0.35); },
  coins: (t) => { for (let i = 0; i < 6; i++) SND.metal(t + i * rand(0.03, 0.06), { freq: rand(2400, 3400), dur: 0.18, gain: 0.03, rev: 0.25 }); },
  key: (t) => { for (let i = 0; i < 3; i++) SND.metal(t + i * 0.08, { freq: rand(1800, 2600), dur: 0.3, gain: 0.04, rev: 0.4 }); },
  unlock: (t) => { SND.noise(t, { type: 'bandpass', freq: 1500, q: 5, dur: 0.05, gain: 0.3 }); SND.noise(t + 0.12, { type: 'bandpass', freq: 900, q: 5, dur: 0.06, gain: 0.35 }); SFX.door(t + 0.3); },
  door: (t) => { SND.tone(t, { type: 'sawtooth', freq: 95, freqEnd: 150, dur: 0.9, attack: 0.1, gain: 0.08, lp: 700, vibrato: 0.12, rev: 0.5 }); SND.thud(t + 0.9, { freq: 80, gain: 0.25, rev: 0.6 }); },
  slide: (t) => { SND.noise(t, { type: 'bandpass', freq: 380, freqEnd: 220, q: 1.5, dur: 0.6, attack: 0.08, gain: 0.35, rev: 0.4, rate: 0.7 }); SND.noise(t, { type: 'lowpass', freq: 900, dur: 0.5, attack: 0.05, gain: 0.12, rev: 0.3 }); SND.thud(t + 0.62, { freq: 95, dur: 0.25, gain: 0.35, rev: 0.4 }); },
  lever: (t) => { SND.thud(t, { freq: 110, dur: 0.2, gain: 0.4, rev: 0.4 }); SND.metal(t, { freq: 420, dur: 0.4, gain: 0.08, rev: 0.4 }); for (let i = 0; i < 4; i++) SND.noise(t + 0.08 + i * 0.05, { type: 'bandpass', freq: 1800, q: 6, dur: 0.03, gain: 0.2 }); },
  gate: (t) => { SND.noise(t, { type: 'lowpass', freq: 400, dur: 1.4, attack: 0.2, gain: 0.45, rev: 0.6, rate: 0.6 }); for (let i = 0; i < 10; i++) SND.metal(t + i * 0.12, { freq: rand(500, 900), dur: 0.25, gain: 0.03, rev: 0.5 }); SND.thud(t + 1.4, { freq: 70, dur: 0.5, gain: 0.5, rev: 0.6 }); },
  secret: (t) => { SND.noise(t, { type: 'lowpass', freq: 500, dur: 1.2, attack: 0.2, gain: 0.5, rev: 0.5, rate: 0.5 }); SND.thud(t + 1.1, { freq: 60, dur: 0.5, gain: 0.5, rev: 0.6 }); },
  fountain: (t) => { for (let i = 0; i < 10; i++) SND.tone(t + i * rand(0.04, 0.09), { freq: rand(900, 1800), freqEnd: rand(1800, 3000), dur: 0.05, gain: 0.05, rev: 0.5 }); SFX.heal(t + 0.2, {}); },
  stairs: (t) => { for (let i = 0; i < 6; i++) SND.noise(t + i * 0.16, { type: 'bandpass', freq: 700 - i * 60, q: 2, dur: 0.08, gain: 0.16 - i * 0.02, rev: 0.6 }); SND.noise(t + 0.3, { type: 'bandpass', freq: 300, freqEnd: 900, dur: 1, attack: 0.4, gain: 0.1, rev: 0.6 }); },
  spikes: (t) => { SND.noise(t, { type: 'highpass', freq: 2500, dur: 0.12, gain: 0.4 }); for (let i = 0; i < 5; i++) SND.metal(t + i * 0.01, { freq: rand(1500, 2500), dur: 0.4, gain: 0.04 }); SND.thud(t, { freq: 120, gain: 0.3 }); },
  dart: (t) => { SND.noise(t, { type: 'bandpass', freq: 2000, freqEnd: 5000, q: 4, dur: 0.1, gain: 0.25 }); SND.noise(t + 0.12, { type: 'bandpass', freq: 1200, dur: 0.05, gain: 0.3 }); },
  gas: (t) => SND.noise(t, { type: 'highpass', freq: 1500, freqEnd: 4000, dur: 1.6, attack: 0.3, gain: 0.25, rev: 0.4 }),
  bell: (t) => { for (let i = 0; i < 3; i++) SND.bell(t + i * 0.35, 660, { ratio: 2.7, index: 4, dur: 1.4, gain: 0.16, rev: 0.7 }); },
  crash: (t) => { SND.noise(t, { type: 'lowpass', freq: 2000, freqEnd: 100, dur: 1, gain: 0.7, rev: 0.6 }); SND.thud(t, { freq: 60, dur: 0.8, gain: 0.8 }); SND.tone(t + 0.2, { freq: 600, freqEnd: 100, dur: 0.8, gain: 0.08, rev: 0.6 }); },
  spot: (t) => { SND.bell(t, 1568, { ratio: 1.5, index: 1, dur: 0.4, gain: 0.06 }); SND.bell(t + 0.08, 2093, { ratio: 1.5, index: 1, dur: 0.5, gain: 0.06 }); },
  blessing: (t) => {
    for (const [m, d] of [[62, 0], [66, 0.05], [69, 0.1], [74, 0.15]]) SND.tone(t + d, { type: 'sawtooth', freq: midiHz(m), dur: 1.6, attack: 0.4, gain: 0.05, lp: 1400, rev: 0.8, vibrato: 0.008, detune: rand(-6, 6) });
    SFX.heal(t + 0.3, {});
  },
  whoosh: (t) => SND.noise(t, { type: 'bandpass', freq: 300, freqEnd: 3000, q: 1, dur: 0.8, attack: 0.3, gain: 0.3, rev: 0.6 }),
  levelUp: (t) => { [62, 66, 69, 74].forEach((m, i) => SND.pluck(t + i * 0.08, m + 12, { gain: 0.25, bright: 0.8, rev: 0.4 })); SND.bell(t + 0.35, midiHz(86), { ratio: 2, index: 1, dur: 1.4, gain: 0.08 }); },
  victory: (t) => {
    const notes = [[62, 0, 0.18], [66, 0.18, 0.18], [69, 0.36, 0.18], [74, 0.54, 0.9]];
    for (const [m, d, len] of notes) for (const det of [-7, 7]) SND.tone(t + d, { type: 'sawtooth', freq: midiHz(m), dur: len, hold: len * 0.4, attack: 0.02, gain: 0.07, lp: 2600, lpEnd: 1200, detune: det, rev: 0.5, bus: 'music' });
    SND.thud(t + 0.54, { freq: 80, dur: 0.6, gain: 0.4, bus: 'music' });
    [74, 78, 81].forEach(m => SND.pluck(t + 0.56, m, { gain: 0.15, bright: 0.8, bus: 'music' }));
  },
  defeat: (t) => {
    [[62, 0], [61, 0.5], [57, 1.0], [50, 1.6]].forEach(([m, d]) => SND.tone(t + d, { type: 'sawtooth', freq: midiHz(m), dur: 0.9, attack: 0.08, gain: 0.07, lp: 900, rev: 0.7, bus: 'music', vibrato: 0.01 }));
    SND.thud(t + 1.6, { freq: 55, dur: 1.5, gain: 0.5, rev: 0.8, bus: 'music' });
  },
};

/* ---- music: a look-ahead sequencer ----
   Each track is made of named parts (melody, bass, drums...). Every part's
   instrument and volume can be changed in the Music Mixer; the choices are
   saved with the settings and used everywhere in the game. */

const Music = {
  track: null, nextTime: 0, step: 0, timer: null, gainNode: null, theme: null, droneGain: null,

  /** Called every frame with the desired track id ('town' | 'dungeon' | 'battle' | 'boss' | null). */
  want(id, theme = null) {
    if (!Sound.ready) return;
    if (id === this.track && theme === this.theme) return;
    this.stop();
    this.track = id; this.theme = theme;
    if (!id) return;
    const ctx = Sound.ctx;
    this.gainNode = ctx.createGain();
    this.gainNode.gain.setValueAtTime(0.0001, ctx.currentTime);
    this.gainNode.gain.linearRampToValueAtTime(id === 'battle' || id === 'boss' ? 0.72 : 1, ctx.currentTime + 1.5);
    this.gainNode.connect(Sound.musicBus);
    this.nextTime = ctx.currentTime + 0.1; this.step = 0;
    if (id === 'dungeon') this.startDrone(this.gainNode, theme);
    this.timer = setInterval(() => this.schedule(), 40);
  },

  /** Start the current track again (after changing something that can't change mid-note, like the drone). */
  restart() { const [id, theme] = [this.track, this.theme]; this.stop(); this.want(id, theme); },

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.gainNode) {
      const g = this.gainNode, t = Sound.ctx.currentTime;
      g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0.0001, t + 0.8);
      setTimeout(() => { try { g.disconnect(); } catch (e) { /* gone */ } }, 1200);
    }
    for (const n of this.drone || []) { try { n.stop(Sound.ctx.currentTime + 1); } catch (e) { /* already stopped */ } }
    this.drone = null; this.droneGain = null; this.gainNode = null; this.track = null;
  },

  schedule() {
    const ctx = Sound.ctx;
    if (!this.gainNode || ctx.state !== 'running') return;
    const track = MUSIC[this.track];
    // Background tabs run this timer as rarely as once a minute while the audio clock keeps going:
    // skip the missed notes instead of building them all at once (a stall and a burst of noise).
    if (this.nextTime < ctx.currentTime) {
      const missed = Math.ceil((ctx.currentTime - this.nextTime) / track.stepTime);
      this.nextTime += missed * track.stepTime;
      this.step += missed;
    }
    while (this.nextTime < ctx.currentTime + 0.2) {
      track.play(this.step, this.nextTime, this);
      this.nextTime += track.stepTime;
      this.step++;
    }
  },

  /** Low-level voices aimed at the current track's fade bus. */
  note(t, kind, midi, opts = {}) {
    const voice = { ...opts, bus: 'music' };
    const saved = Sound.musicBus;
    Sound.musicBus = this.gainNode;
    try {
      if (kind === 'pluck') Sound.pluck(t, midi, voice);
      else if (kind === 'tone') Sound.tone(t, { freq: midiHz(midi), ...voice });
      else if (kind === 'bell') Sound.bell(t, midiHz(midi), voice);
      else if (kind === 'drum') Sound.drum(t, voice);
      else if (kind === 'ensemble') Sound.ensemble(t, midiHz(midi), voice);
      else if (kind === 'noise') Sound.noise(t, voice);
      else if (kind === 'flute') Sound.flute(t, midiHz(midi), { ...voice, len: voice.len || (voice.dur || 0.3) + (voice.hold || 0) });
      else if (['bellRing', 'musicBox', 'bowed', 'horn', 'choir', 'organ'].includes(kind)) Sound[kind](t, midiHz(midi), voice);
    } finally { Sound.musicBus = saved; }
  },

  /** Is this part playing, and how loud? Returns null when muted or not soloed. */
  mix(id) {
    const cfg = mixPart(this.track, id);
    if (!cfg.vol || cfg.type === 'off') return null;
    if (Mixer.open && Mixer.solo && Mixer.solo !== id) return null;
    return cfg;
  },

  /** A melodic part: `base.gain` is the loudness of a plucked lute; `len` the note length in seconds. */
  part(id, t, midi, base) {
    const cfg = this.mix(id);
    if (!cfg) return;
    const inst = INSTRUMENTS[cfg.type];
    if (inst) inst.play(this, t, midi, { pan: 0, rev: 0.3, len: 0.3, ...base, gain: base.gain * cfg.vol * inst.level });
  },

  /** A drum part: `role` is 'low', 'mid' or 'high' within the chosen kit. */
  hit(id, t, role, base) {
    const cfg = this.mix(id);
    if (!cfg) return;
    const kit = DRUM_KITS[cfg.type];
    if (kit) kit.play(this, t, role, { pan: 0, rev: 0.25, dur: 0.5, ...base, gain: base.gain * cfg.vol * (kit.level || 1) });
  },

  /** A part that only has a volume (drips, wind...). Returns the multiplier, or 0. */
  level(id) { const cfg = this.mix(id); return cfg ? cfg.vol : 0; },

  /** A slow, breathing drone for the dungeon, pitched for the floor's theme. */
  startDrone(out, themeId) {
    const cfg = this.mix('drone');
    if (!cfg) return;
    const kind = DRONES[cfg.type] || DRONES.dark;
    const ctx = Sound.ctx, root = { cellars: 38, caves: 36, crypt: 40, flooded: 41, forge: 33 }[themeId] || 38;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = kind.lp; filter.Q.value = 3;
    const lfo = ctx.createOscillator(), lfoGain = ctx.createGain();
    lfo.frequency.value = 0.07; lfoGain.gain.value = kind.lp * 0.55;
    lfo.connect(lfoGain).connect(filter.frequency);
    const g = this.droneGain = ctx.createGain(); g.gain.value = kind.gain * cfg.vol;
    filter.connect(g).connect(out);
    const nodes = [lfo];
    for (const [m, det] of [[root, -9], [root, 7], [root + 7, 3], [root - 12, 0]]) {
      const o = ctx.createOscillator(); o.type = kind.wave; o.frequency.value = midiHz(m); o.detune.value = det;
      if (kind.vibrato) { const v = ctx.createOscillator(), vg = ctx.createGain(); v.frequency.value = rand(4, 5.5); vg.gain.value = 6; v.connect(vg).connect(o.detune); v.start(); nodes.push(v); }
      o.connect(filter); o.start(); nodes.push(o);
    }
    lfo.start();
    this.drone = nodes;
  },
};

/** Instruments a melodic part can use. `level` evens out loudness so switching keeps the balance. */
const INSTRUMENTS = {
  lute:      { name: 'Lute', level: 1, play: (m, t, n, o) => m.note(t, 'pluck', n, { inst: 'lute', gain: o.gain, rev: o.rev, pan: o.pan }) },
  guitar:    { name: 'Guitar', level: 1.1, play: (m, t, n, o) => m.note(t, 'pluck', n, { inst: 'guitar', gain: o.gain, rev: o.rev, pan: o.pan }) },
  harp:      { name: 'Harp', level: 0.95, play: (m, t, n, o) => m.note(t, 'pluck', n, { inst: 'harp', gain: o.gain, rev: o.rev + 0.2, pan: o.pan }) },
  pizzicato: { name: 'Pizzicato', level: 1.1, play: (m, t, n, o) => m.note(t, 'pluck', n, { inst: 'pizzicato', gain: o.gain, rev: o.rev, pan: o.pan }) },
  flute:     { name: 'Flute', level: 0.2, play: (m, t, n, o) => m.note(t, 'flute', n, { gain: o.gain, len: o.len, rev: o.rev + 0.1, pan: o.pan }) },
  strings:   { name: 'Strings', level: 0.49, play: (m, t, n, o) => m.note(t, 'bowed', n, { gain: o.gain, len: o.len, attack: Math.min(0.3, o.len * 0.3), rev: o.rev + 0.2, pan: o.pan }) },
  horn:      { name: 'Horns', level: 0.25, play: (m, t, n, o) => m.note(t, 'horn', n, { gain: o.gain, len: o.len, rev: o.rev + 0.15, pan: o.pan }) },
  choir:     { name: 'Choir', level: 0.62, play: (m, t, n, o) => m.note(t, 'choir', n, { gain: o.gain, len: o.len, rev: o.rev + 0.3, pan: o.pan }) },
  organ:     { name: 'Organ', level: 0.26, play: (m, t, n, o) => m.note(t, 'organ', n, { gain: o.gain, len: o.len, rev: o.rev + 0.2, pan: o.pan }) },
  bell:      { name: 'Bells', level: 0.24, play: (m, t, n, o) => m.note(t, 'bellRing', n, { gain: o.gain, dur: Math.max(3, o.len * 3), rev: o.rev + 0.2, pan: o.pan }) },
  celesta:   { name: 'Music box', level: 0.26, play: (m, t, n, o) => m.note(t, 'musicBox', n + 12, { gain: o.gain, rev: o.rev + 0.15, pan: o.pan }) },
  off:       { name: 'Off', level: 0, play: () => {} },
};

/** Drum kits a drum part can use: three pitches each (low, mid, high). */
const skin = (freqs, slap, bright, decay) => (m, t, role, o) =>
  m.note(t, 'drum', 0, { freq: freqs[role === 'low' ? 0 : role === 'mid' ? 1 : 2], dur: o.dur * decay, gain: o.gain, slap, bright, rev: o.rev, pan: o.pan });
const DRUM_KITS = {
  bodhran: { name: 'Bodhrán', play: skin([62, 78, 118], 0.25, 900, 1) },
  taiko:   { name: 'Taiko', play: skin([46, 60, 88], 0.3, 700, 1.3) },
  tom:     { name: 'Tom drum', play: skin([80, 96, 130], 0.45, 1500, 0.8) },
  hand:    { name: 'Hand drum', play: skin([120, 165, 230], 0.55, 1600, 0.5) },
  muted:   { name: 'Muted', level: 0.8, play: skin([66, 80, 110], 0.12, 500, 0.6) },
  wood:    { name: 'Wood block', level: 0.5, play: (m, t, role, o) => {
    // a hollow block of wood: two resonant modes that die almost at once, and the stick's click
    const f = { low: 420, mid: 560, high: 760 }[role];
    m.note(t, 'tone', 0, { freq: f * 1.02, freqEnd: f, dur: 0.11, gain: o.gain, attack: 0.001, rev: o.rev, pan: o.pan });
    m.note(t, 'tone', 0, { freq: f * 2.72, dur: 0.04, gain: o.gain * 0.35, attack: 0.001, rev: o.rev, pan: o.pan });
    m.note(t, 'noise', 0, { type: 'bandpass', freq: f * 3.5, q: 3, dur: 0.012, gain: o.gain * 0.5, rev: o.rev, pan: o.pan });
  } },
  shaker:  { name: 'Shaker', level: 0.35, play: (m, t, role, o) => {
    // seeds rattling in a gourd: a handful of tiny grains rather than one hiss
    for (let i = 0; i < 7; i++) m.note(t + i * rand(0.008, 0.016), 'noise', 0, { type: 'bandpass', freq: rand(2600, 4200), q: 2.5, dur: 0.02, attack: 0.002, gain: o.gain * rand(0.4, 1), rev: o.rev, pan: o.pan });
  } },
  off:     { name: 'Off', play: () => {} },
};

const DRONES = {
  dark:   { name: 'Dark', wave: 'sawtooth', lp: 260, gain: 0.09 },
  soft:   { name: 'Soft', wave: 'triangle', lp: 500, gain: 0.12 },
  hollow: { name: 'Hollow', wave: 'square', lp: 320, gain: 0.06 },
  choir:  { name: 'Choir', wave: 'sawtooth', lp: 700, gain: 0.05, vibrato: true },
  off:    { name: 'Off', wave: 'sine', lp: 100, gain: 0 },
};

/** Every part of every track: id, label, what kind of choice it offers, and its default. */
const MELODIC = Object.keys(INSTRUMENTS), KITS = Object.keys(DRUM_KITS);
const MIX_PARTS = {
  town: [
    { id: 'melody', name: 'Melody (verses)', kind: 'melodic', type: 'lute' },
    { id: 'melody2', name: 'Melody (chorus)', kind: 'melodic', type: 'flute' },
    { id: 'harmony', name: 'Held harmony', kind: 'melodic', type: 'flute' },
    { id: 'bass', name: 'Bass', kind: 'melodic', type: 'guitar' },
    { id: 'chords', name: 'Chord strum', kind: 'melodic', type: 'guitar' },
    { id: 'drumMain', name: 'Drum: main beat', kind: 'drum', type: 'bodhran' },
    { id: 'drumOff', name: 'Drum: half beat', kind: 'drum', type: 'bodhran' },
    { id: 'drumTaps', name: 'Drum: light taps', kind: 'drum', type: 'bodhran' },
  ],
  dungeon: [
    { id: 'drone', name: 'Drone', kind: 'drone', type: 'dark' },
    { id: 'echoes', name: 'Echoing notes', kind: 'melodic', type: 'lute' },
    { id: 'bells', name: 'Deep bells', kind: 'melodic', type: 'bell' },
    { id: 'drips', name: 'Water drips', kind: 'level' },
    { id: 'rumble', name: 'Rumble', kind: 'level' },
    { id: 'wind', name: 'Distant wind', kind: 'level' },
  ],
  battle: [
    { id: 'drumBig', name: 'Big drum', kind: 'drum', type: 'taiko' },
    { id: 'drumBack', name: 'Backbeat drum', kind: 'drum', type: 'tom' },
    { id: 'drumFill', name: 'Drum fills', kind: 'drum', type: 'taiko' },
    { id: 'bass', name: 'Bass line', kind: 'melodic', type: 'pizzicato' },
    { id: 'sub', name: 'Sub bass', kind: 'level' },
    { id: 'chords', name: 'Chords', kind: 'melodic', type: 'strings' },
    { id: 'horns', name: 'Horn calls', kind: 'melodic', type: 'horn' },
    { id: 'flute', name: 'Flute phrase', kind: 'melodic', type: 'flute' },
  ],
  boss: [
    { id: 'drumBig', name: 'Big drum', kind: 'drum', type: 'taiko' },
    { id: 'drumBack', name: 'Backbeat drum', kind: 'drum', type: 'tom' },
    { id: 'drumFill', name: 'Drum fills', kind: 'drum', type: 'taiko' },
    { id: 'drumTaps', name: 'Extra taps', kind: 'drum', type: 'hand' },
    { id: 'bass', name: 'Bass line', kind: 'melodic', type: 'pizzicato' },
    { id: 'sub', name: 'Sub bass', kind: 'level' },
    { id: 'chords', name: 'Chords', kind: 'melodic', type: 'strings' },
    { id: 'horns', name: 'Horn calls', kind: 'melodic', type: 'horn' },
  ],
};
const partOptions = part => (part.kind === 'melodic' ? MELODIC : part.kind === 'drum' ? KITS : part.kind === 'drone' ? Object.keys(DRONES) : []);
const optionName = (part, type) => (part.kind === 'melodic' ? INSTRUMENTS : part.kind === 'drum' ? DRUM_KITS : DRONES)[type]?.name || '';

/** The saved choice for a part (instrument type and volume 0–2), falling back to its default. */
function mixPart(track, id) {
  const def = (MIX_PARTS[track] || []).find(p => p.id === id) || {};
  const saved = ((Settings.data.mix || {})[track] || {})[id] || {};
  const type = saved.type && partOptions(def).includes(saved.type) ? saved.type : def.type;
  const vol = Number.isFinite(saved.vol) ? clamp(saved.vol, 0, 2) : 1;
  return { type, vol };
}

function setMixPart(track, id, change) {
  const mix = Settings.data.mix = Settings.data.mix || {};
  mix[track] = mix[track] || {};
  mix[track][id] = { ...mixPart(track, id), ...change };
  Settings.save();
}

/* Tavern jig in D dorian, 6/8: two eighth-note phrases (A and B) over an eight-bar progression. */
const TAVERN = {
  chords: [[38, 45, [62, 65, 69]], [36, 43, [60, 64, 67]], [38, 45, [62, 65, 69]], [45, 40, [57, 60, 64]],
           [41, 48, [57, 60, 65]], [36, 43, [60, 64, 67]], [38, 45, [62, 65, 69]], [38, 45, [62, 65, 69]]],
  A: [62, 65, 69, 67, 65, 64, 64, 67, 72, 71, 69, 67, 69, 67, 65, 64, 65, 67, 69, 0, 0, 64, 0, 0,
      65, 69, 72, 74, 72, 69, 67, 72, 76, 74, 72, 71, 72, 69, 65, 64, 62, 61, 62, 0, 0, 62, 0, -1],
  B: [74, 72, 69, 72, 69, 65, 67, 69, 71, 72, 0, 67, 69, 65, 62, 65, 69, 72, 76, 0, 74, 72, 0, 0,
      77, 76, 74, 72, 74, 76, 72, 71, 69, 67, 69, 71, 69, 67, 65, 64, 65, 61, 62, 0, 0, 0, 0, -1],
  // C: a brighter interlude in F major, ending on A major to lead back home
  chordsC: [[41, 48, [57, 60, 65]], [36, 43, [60, 64, 67]], [38, 45, [62, 65, 69]], [45, 40, [57, 60, 64]],
            [34, 41, [58, 62, 65]], [41, 48, [57, 60, 65]], [43, 38, [59, 62, 67]], [45, 40, [57, 61, 64]]],
  C: [69, 0, 72, 77, 0, 76, 72, 0, 67, 64, 0, 67, 69, 0, 74, 72, 0, 69, 72, 71, 69, 64, 0, 0,
      65, 0, 70, 74, 0, 72, 69, 0, 72, 77, 0, 76, 74, 0, 71, 67, 69, 71, 73, 0, 0, 69, 0, -1],
  // the order of the 8-bar sections: A (lute), B (flute), C (lute), A again with lute and flute together
  form: ['A', 'B', 'C', 'A2'],
};

/** How many eighth-notes a melody note lasts (until the next note). */
function heldFor(line, i) { let n = 1; while (i + n < line.length && line[i + n] === 0) n++; return n; }

const MUSIC = {
  town: {
    stepTime: 0.19,
    play(step, t, m) {
      const bar = Math.floor(step / 6) % (TAVERN.form.length * 8), beat = step % 6;
      const section = TAVERN.form[Math.floor(bar / 8)], line = TAVERN[section === 'A2' ? 'A' : section];
      const [root, fifth, chord] = (section === 'C' ? TAVERN.chordsC : TAVERN.chords)[bar % 8];
      const i = (bar % 8) * 6 + beat, note = line[i], len = heldFor(line, i) * 0.19;
      if (note > 0) {
        if (section !== 'B') m.part('melody', t, note, { gain: section === 'A2' ? 0.16 : 0.2, len, rev: 0.25, pan: 0.15 });
        if (section === 'B' || section === 'A2') m.part('melody2', t, note + 12, { gain: section === 'A2' ? 0.15 : 0.2, len: Math.max(0.3, len), rev: 0.25, pan: section === 'A2' ? -0.15 : 0.15 });
      }
      const half = section === 'B' ? 'B' : 'A';
      if (beat === 0) m.part('bass', t, root, { gain: 0.27, len: 0.57, rev: 0.15, pan: -0.1 });
      if (beat === 3) m.part('bass', t, fifth, { gain: 0.2, len: 0.57, rev: 0.15, pan: -0.1 });
      if (beat === 0 || beat === 3) chord.forEach((c, k) => m.part('chords', t + k * 0.018, c - 12, { gain: 0.073, len: 0.57, rev: 0.25, pan: -0.3 }));
      if (beat === 0) m.hit('drumMain', t, 'low', { gain: 0.32, dur: 0.7, rev: 0.2 });
      if (beat === 3) m.hit('drumOff', t, 'mid', { gain: 0.22, dur: 0.45, rev: 0.2 });
      if (beat === 5 || (beat === 2 && bar % 2 === 1)) m.hit('drumTaps', t, 'high', { gain: 0.07, dur: 0.14, rev: 0.15, pan: 0.2 });
      if (half === 'A' && beat === 0 && bar % 2 === 1) m.part('harmony', t, chord[2] + 12, { gain: 0.083, len: 1.14, rev: 0.4, pan: 0.3 });
    },
  },

  dungeon: {
    stepTime: 0.5,
    play(step, t, m) {
      const theme = m.theme, root = { cellars: 62, caves: 60, crypt: 64, flooded: 65, forge: 57 }[theme] || 62;
      const scale = [0, 3, 5, 7, 10, 12, 15];
      if (Math.random() < 0.22) m.part('echoes', t, root + pick(scale), { gain: 0.1, len: 1.5, rev: 0.9, pan: rand(-0.6, 0.6) });
      if (Math.random() < 0.05) m.part('bells', t, root - 12 + pick([0, 7, 12]), { gain: 0.08, len: 1.5, rev: 0.7 });
      const drips = (theme === 'flooded' ? 0.4 : 0.15), dv = m.level('drips');
      if (dv && Math.random() < drips) m.note(t + rand(0, 0.4), 'tone', 0, { freq: rand(1400, 2600), freqEnd: rand(600, 900), dur: 0.08, gain: 0.05 * dv, rev: 0.9, pan: rand(-0.8, 0.8) });
      const rv = m.level('rumble');
      if (rv && Math.random() < (theme === 'forge' ? 0.15 : 0.04)) m.note(t, 'noise', 0, { type: 'lowpass', freq: 160, dur: 2.5, attack: 0.8, gain: 0.25 * rv, rev: 0.5 });
      const wv = m.level('wind');
      if (wv && Math.random() < 0.03) m.note(t, 'noise', 0, { type: 'bandpass', freq: 500, freqEnd: 900, q: 6, dur: 3, attack: 1.2, gain: 0.05 * wv, rev: 0.9, pan: rand(-0.7, 0.7) });
    },
  },

  battle: { stepTime: 60 / 138 / 4, play: (step, t, m) => battleStep(step, t, m, false) },
  boss: { stepTime: 60 / 150 / 4, play: (step, t, m) => battleStep(step, t, m, true) },
};

/* Battle and boss songs: 32 bars each, in four 8-bar sections that loop as A B C D.
   A: the main groove.  B: a horn melody over new chords.  C: a quiet build-up that swells into
   D: the climax, with the full kit and the main theme on horns.
   Each bar has a bass root and a chord quality (m minor, M major, d diminished); melodies are
   lists of [sixteenth in the bar, midi note, length in sixteenths], keyed by bar number. */
const CHORD_Q = { m: [0, 3, 7], M: [0, 4, 7], d: [0, 3, 6] };
const BATTLE_SONG = {
  //        A: Dm Bb C A  Dm Bb Gm A        B: Gm Dm Bb A  Gm Dm Eb A       C: Dm Dm Bb Bb Gm Gm A A        D = A
  roots: [38, 34, 36, 33, 38, 34, 31, 33,  31, 38, 34, 33, 31, 38, 39, 33,  38, 38, 34, 34, 31, 31, 33, 33,  38, 34, 36, 33, 38, 34, 31, 33],
  quals: 'mMMMmMmM' + 'mmMMmmMM' + 'mmMMmmMM' + 'mMMMmMmM',
  lead: {
    8: [[0, 67, 6], [6, 70, 2], [8, 74, 8]],
    9: [[0, 72, 4], [4, 70, 4], [8, 69, 8]],
    10: [[0, 70, 6], [6, 69, 2], [8, 67, 4], [12, 65, 4]],
    11: [[0, 69, 4], [4, 67, 2], [6, 65, 2], [8, 64, 8]],
    12: [[0, 67, 6], [6, 70, 2], [8, 74, 4], [12, 77, 4]],
    13: [[0, 77, 6], [6, 76, 2], [8, 74, 8]],
    14: [[0, 75, 6], [6, 74, 2], [8, 72, 4], [12, 70, 4]],
    15: [[0, 69, 12], [12, 73, 4]],
    22: [[0, 57, 16]], 23: [[0, 57, 8], [8, 61, 8]],
    24: [[0, 74, 6], [6, 72, 2], [8, 74, 4], [12, 77, 4]],
    25: [[0, 74, 8], [8, 70, 4], [12, 72, 4]],
    26: [[0, 72, 6], [6, 70, 2], [8, 72, 4], [12, 76, 4]],
    27: [[0, 73, 8], [8, 69, 8]],
    28: [[0, 74, 6], [6, 72, 2], [8, 74, 4], [12, 77, 4]],
    29: [[0, 79, 6], [6, 77, 2], [8, 74, 8]],
    30: [[0, 74, 4], [4, 72, 4], [8, 70, 4], [12, 67, 4]],
    31: [[0, 69, 6], [6, 73, 2], [8, 76, 8]],
  },
  flute: {
    1: [[0, 74, 2], [2, 72, 2], [4, 70, 2], [6, 69, 4]],
    5: [[0, 62, 2], [2, 65, 2], [4, 70, 2], [6, 74, 4]],
    9: [[12, 81, 1], [13, 79, 1], [14, 77, 2]],
    11: [[12, 76, 1], [13, 73, 1], [14, 69, 2]],
    13: [[12, 81, 1], [13, 79, 1], [14, 77, 2]],
    16: [[0, 74, 16]], 17: [[0, 72, 8], [8, 69, 8]], 18: [[0, 70, 16]], 19: [[0, 69, 8], [8, 65, 8]],
    20: [[0, 67, 16]], 21: [[0, 70, 8], [8, 74, 8]], 22: [[0, 73, 16]], 23: [[0, 76, 16]],
    28: [[0, 86, 6], [6, 84, 2], [8, 86, 4], [12, 89, 4]],
    29: [[0, 91, 6], [6, 89, 2], [8, 86, 8]],
    30: [[0, 86, 4], [4, 84, 4], [8, 82, 4], [12, 79, 4]],
    31: [[0, 81, 6], [6, 85, 2], [8, 88, 8]],
  },
};
const BOSS_SONG = {
  //        A: D Eb D C#dim  D Eb Bb A      B: Bb A Gm A  Bb Gm Eb A        C: Dm Dm Eb Eb Cm Cm C#dim x2   D = A
  roots: [38, 39, 38, 37, 38, 39, 34, 33,  34, 33, 31, 33, 34, 31, 39, 33,  38, 38, 39, 39, 36, 36, 37, 37,  38, 39, 38, 37, 38, 39, 34, 33],
  quals: 'mMmdmMMM' + 'MMmMMmMM' + 'mmMMmmdd' + 'mMmdmMMM',
  lead: {
    8: [[0, 62, 4], [4, 65, 4], [8, 70, 8]],
    9: [[0, 69, 6], [6, 70, 2], [8, 69, 4], [12, 64, 4]],
    10: [[0, 67, 4], [4, 70, 4], [8, 74, 6], [14, 75, 2]],
    11: [[0, 73, 8], [8, 69, 8]],
    12: [[0, 70, 4], [4, 74, 4], [8, 77, 8]],
    13: [[0, 79, 6], [6, 77, 2], [8, 74, 8]],
    14: [[0, 75, 6], [6, 74, 2], [8, 70, 4], [12, 67, 4]],
    15: [[0, 69, 4], [4, 70, 4], [8, 73, 8]],
    16: [[0, 50, 16]], 18: [[0, 51, 16]], 20: [[0, 48, 16]], 22: [[0, 49, 16]], 23: [[0, 49, 8], [8, 52, 4], [12, 55, 4]],
    24: [[0, 74, 4], [4, 77, 4], [8, 81, 6], [14, 80, 2]],
    25: [[0, 79, 8], [8, 75, 4], [12, 79, 4]],
    26: [[0, 77, 6], [6, 76, 2], [8, 74, 8]],
    27: [[0, 73, 8], [8, 76, 4], [12, 79, 4]],
    28: [[0, 74, 4], [4, 77, 4], [8, 81, 6], [14, 82, 2]],
    29: [[0, 82, 8], [8, 79, 4], [12, 75, 4]],
    30: [[0, 77, 6], [6, 74, 2], [8, 70, 8]],
    31: [[0, 69, 4], [4, 70, 4], [8, 73, 4], [12, 76, 4]],
  },
  flute: {},
};

/** Play the notes of a melody that start on this sixteenth. */
function melodyAt(m, id, line, s, t, sixteenth, opts) {
  for (const [p, n, l] of line || []) if (p === s) m.part(id, t, n, { ...opts, len: l * sixteenth * 0.95 });
}

/** Battle music: taiko and war drums, plucked low strings, a string section, horns and flute, in D minor. */
function battleStep(step, t, m, boss) {
  const song = boss ? BOSS_SONG : BATTLE_SONG, sixteenth = MUSIC[boss ? 'boss' : 'battle'].stepTime;
  const s = step % 16, bar = Math.floor(step / 16) % song.roots.length, b8 = bar % 8, sec = 'ABCD'[Math.floor(bar / 8)];
  const root = song.roots[bar], chord = CHORD_Q[song.quals[bar]], last = b8 === 7;
  const big = (g = 0.4) => m.hit('drumBig', t, 'low', { gain: g, dur: 0.85, rev: 0.4 });
  const back = (g = 0.26) => m.hit('drumBack', t, 'mid', { gain: g, dur: 0.5, rev: 0.3, pan: -0.15 });
  const fill = (role, g) => m.hit('drumFill', t, role, { gain: g, dur: 0.3, rev: 0.3, pan: role === 'high' ? 0.25 : -0.25 });
  const sv = m.level('sub');

  if (sec === 'C') {
    // the build-up: sparse drums that gather, a pedal bass, and a roll into the climax
    if (boss) {
      if (s === 0) big(0.42);
      if (s === 8) back(0.3);
      m.hit('drumTaps', t, s % 4 === 0 ? 'mid' : 'high', { gain: 0.025 + b8 * 0.006, dur: 0.15, rev: 0.2, pan: 0.3 });
    } else {
      if (s === 0 || (b8 >= 4 && s === 8)) big(0.34);
      if (b8 >= 4 && (s === 4 || s === 12)) back(0.18);
      if (b8 === 6 && s % 4 === 2) fill('high', 0.1);
    }
    if (last && s >= 8) fill(s % 2 ? 'mid' : 'high', 0.08 + (s - 8) * 0.025);
    if (boss ? s % 4 === 0 : s % 2 === 0) m.part('bass', t, root + (boss || s % 4 === 0 ? 0 : 12), { gain: boss ? 0.2 : 0.14, len: sixteenth * (boss ? 4 : 2), rev: 0.3 });
    if (sv && s === 0) m.note(t, 'tone', root - 12, { type: 'sine', dur: 1.4, gain: 0.07 * sv, rev: 0.05 });
    if (boss) {
      if (s === 0) for (const iv of [...chord, 12]) m.part('chords', t, root + 24 + iv, { gain: 0.22, len: sixteenth * 16, rev: 0.5 });
    } else if (s % (b8 < 4 ? 4 : 2) === 0) {
      for (const iv of chord) m.part('chords', t, root + 24 + iv, { gain: 0.06 + b8 * 0.012, len: sixteenth * 1.5, rev: 0.35 });
    }
  } else {
    const climax = sec === 'D';
    if (s === 0 || s === 10 || (boss && s === 6) || (climax && s === 3)) big();
    if (s === 4 || s === 12) back();
    if (sec === 'B' && s === 15) back(0.12);
    if (s === 14 && (b8 === 3 || last || boss)) fill('high', 0.2);
    if (s === 15 && (b8 === 3 || last)) fill('mid', 0.24);
    if (climax && last && s >= 8 && s < 14) fill(s % 2 ? 'mid' : 'high', 0.12 + (s - 8) * 0.02);
    if (boss && (s === 7 || s === 11 || (climax && s % 2 === 1))) m.hit('drumTaps', t, 'low', { gain: 0.08, dur: 0.24, rev: 0.2, pan: 0.3 });

    // bass: eighth notes (sixteenths in the boss climax), shaped to the chord
    const pattern = sec === 'B' ? [0, 0, 7, 0, 12, 0, 7, 0] : [0, 0, 12, 0, 7, 0, 12, 10];
    if (s % 2 === 0 || (boss && climax)) {
      const iv = pattern[Math.floor(s / 2)];
      m.part('bass', t, root + (iv === 7 ? chord[2] : iv), { gain: s % 2 ? 0.12 : 0.18, len: sixteenth * (boss && climax ? 1 : 2), rev: 0.25 });
      if (sv && s % 8 === 0) m.note(t, 'tone', root - 12, { type: 'sine', dur: 0.5, gain: 0.07 * sv, rev: 0.05 });
    }
    if (s === 0 || (boss && climax && s === 8)) {
      for (const iv of [...chord, 12]) m.part('chords', t, root + 24 + iv, { gain: 0.2, len: sixteenth * (s ? 8 : 16), rev: 0.4 });
    }
    // horn stabs on the turnaround bars of the main groove
    if (sec === 'A' && (b8 === 3 || last) && (s === 6 || s === 14)) for (const iv of [0, 7]) m.part('horns', t, root + 24 + iv, { gain: 0.2, len: 0.7, rev: 0.35 });
  }

  melodyAt(m, 'horns', song.lead[bar], s, t, sixteenth, { gain: 0.2, rev: 0.35, pan: 0.1 });
  if (!boss) melodyAt(m, 'flute', song.flute[bar], s, t, sixteenth, { gain: 0.117, rev: 0.4, pan: 0.25 });
}

/* ---- the Music Mixer: pick a track, then change each part's instrument and volume ---- */

/* ---- Dungeon Generator test bench: see a floor's whole map, its lock-and-key order, and run the
   accessibility check on hundreds of floors at once ---- */

/** The map size whose floors are `n` squares across ('small' when unknown). */
const sizeKeyFor = n => MAP_SIZE_ORDER.find(k => MAP_SIZES[k].size === n) || 'small';

/**
 * Run `fn` with the dungeon set to a map size, then put back the size the game is using. The test bench
 * makes and draws floors of any size this way without touching the game being played.
 */
function withMapSize(key, fn) {
  const keep = { size: DUNGEON.size, minRooms: DUNGEON.minRooms, maxRooms: DUNGEON.maxRooms };
  applyMapSize(key);
  try { return fn(); } finally { Object.assign(DUNGEON, keep); }
}

const DungeonLab = {
  open: false, depth: 1, floor: null, report: null, running: false, source: 'new', views: null, sizeKey: 'small',
  show() {
    this.open = true; settingsOpen = false; this.sizeKey = sizeKeyFor(DUNGEON.size);
    this.source = this.gameFloors() ? 'game' : 'new'; this.depth = dungeon && this.source === 'game' ? dungeon.depth : 1; this.newFloor();
  },
  setSize(key) { this.sizeKey = key; this.source = 'new'; this.report = null; this.newFloor(); },
  close() { this.open = false; this.running = false; this.views = null; },
  /** The floors of the game being played, when floors are kept (made when the game started). */
  gameFloors() { return party && party.floors && Object.keys(party.floors).length ? party.floors : null; },
  newFloor() {
    const kept = this.source === 'game' && this.gameFloors();
    const mine = (kept && kept[this.depth]) || (this.source === 'game' && dungeon && dungeon.depth === this.depth ? dungeon : null);
    const key = mine ? sizeKeyFor(mine.grid.length) : this.sizeKey;
    this.floor = mine || withMapSize(key, () => generateFloor(this.depth));
    if (!this.floor.check) this.floor.check = withMapSize(key, () => verifyFloor(this.floor));
    this.views = null;
  },
  setDepth(d) { this.depth = clamp(d, 1, FINAL_DEPTH); this.newFloor(); },
  /** Generate and check many floors in small batches so the screen stays responsive. */
  runBatch(total = 300) {
    if (this.running) return;
    this.running = true;
    const sizeKey = this.sizeKey;
    const r = this.report = { sizeKey, done: 0, total, passed: 0, rejected: 0, keys: 0, gates: 0, doors: 0, pillars: 0, deadEnds: 0, fill: 0, stairsRoom: 0, stairsHall: 0, problems: [] };
    const step = () => {
      if (!this.open || !this.running) return;
      withMapSize(sizeKey, () => { for (let i = 0; i < 10 && r.done < total; i++) {
        const depth = 1 + (r.done % FINAL_DEPTH), f = generateFloor(depth), check = verifyFloor(f);
        r.done++;
        if (check.ok) r.passed++; else if (r.problems.length < 3) r.problems.push(`depth ${depth}: ${check.problems[0]}`);
        r.rejected += f.attempts - 1;
        r.keys += f.entities.filter(e => e.kind === 'key').length;
        r.gates += f.entities.filter(e => e.kind === 'lever').length;
        r.doors += f.doors.size; r.pillars += f.pillars.length; r.deadEnds += deadEndsOf(f).length;
        r.fill += check.floorCells / ((DUNGEON.size - 2) * (DUNGEON.size - 2));
        for (const e of f.entities) if (e.landing) r[roomAt(f, e.landing.x, e.landing.y) ? 'stairsRoom' : 'stairsHall']++;
      } });
      if (r.done < total) setTimeout(step, 0); else this.running = false;
    };
    step();
  },
};

/** Run `fn` as if `floor` were the floor being explored (the map and the 3D view read the current one). */
function withFloor(floor, fn, at = null) {
  const keep = { dungeon, explorer };
  dungeon = floor;
  if (at) explorer = { x: at.x, y: at.y, dir: at.dir, angle: at.dir * Math.PI / 2, anim: null, queued: null, transition: null, message: null, bump: 0 };
  try { return fn(); } finally { dungeon = keep.dungeon; explorer = keep.explorer; }
}

/** The view a player gets of a floor from a cell, facing `dir`, as a still picture. */
function labView(floor, at) {
  return withFloor(floor, () => {
    renderRaycast(performance.now());
    const shot = document.createElement('canvas'); shot.width = Ray.w; shot.height = Ray.h;
    shot.getContext('2d').drawImage(Ray.canvas, 0, 0);
    return shot;
  }, at);
}

/** Where to stand to see the stairs: a few steps back from the landing, facing them. */
function stairsLookout(floor, e) {
  const [dx, dy] = STEP[e.dir];
  let x = e.landing.x, y = e.landing.y;
  for (let k = 0; k < 2; k++) { const nx = x + dx, ny = y + dy; if (inMap(nx, ny) && floor.grid[ny][nx] === MAP.FLOOR) { x = nx; y = ny; } else break; }
  return { x, y, dir: (e.dir + 2) % 4 };
}

/** The two pictures beside the map: the way the party first sees the floor, and the stairs down (or the throne room). */
function labViews(f) {
  const lab = DungeonLab;
  if (lab.views && lab.views.floor === f) return lab.views.list;
  const exit = f.entities.find(e => e.kind === 'exit'), down = f.entities.find(e => e.kind === 'stairs'), boss = f.entities.find(e => e.boss);
  const open = at => Math.max(0, STEP.findIndex(([dx, dy]) => inMap(at.x + dx, at.y + dy) && f.grid[at.y + dy][at.x + dx] === MAP.FLOOR));
  const list = [];
  list.push({ label: 'Arriving', img: labView(f, { x: f.start.x, y: f.start.y, dir: exit && exit.landing ? exit.dir : open(f.start) }) });
  if (exit && exit.landing) list.push({ label: 'Stairs up', img: labView(f, stairsLookout(f, exit)) });
  if (down && down.landing) list.push({ label: 'Stairs down', img: labView(f, stairsLookout(f, down)) });
  else if (boss) {                                                       // the bottom floor: look at the Ember King from across his room
    const free = (x, y) => inMap(x, y) && f.grid[y][x] === MAP.FLOOR;
    const d = [0, 1, 2, 3].find(k => free(boss.x + STEP[k][0], boss.y + STEP[k][1]) && free(boss.x + STEP[k][0] * 2, boss.y + STEP[k][1] * 2));
    const at = d === undefined ? { x: boss.x, y: boss.y, dir: open(boss) } : { x: boss.x + STEP[d][0] * 2, y: boss.y + STEP[d][1] * 2, dir: (d + 2) % 4 };
    list.push({ label: 'Throne room', img: labView(f, at) });
  }
  lab.views = { floor: f, list };
  return list;
}

function drawDungeonLab() {
  withMapSize(sizeKeyFor(DungeonLab.floor.grid.length), drawDungeonLabNow);   // the floor shown may be another size than the game's
}

function drawDungeonLabNow() {
  const lab = DungeonLab, mapSize = Math.floor(500 / DUNGEON.size) * DUNGEON.size;
  const panelH = Math.max(500, mapSize), box = { x: 20, y: Math.round((CONFIG.height - panelH - 44) / 2), w: 960, h: panelH + 44 };   // the side sheet needs 500px whatever the map's size
  ctx.fillStyle = 'rgba(5,3,10,.8)'; ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
  UI.area({ x: 0, y: 0, w: CONFIG.width, h: CONFIG.height }, { onClick: () => {}, sound: false });
  roundRectPath(ctx, box.x, box.y, box.w, box.h, 10);                    // the same dark wooden board as the full map
  const wood = ctx.createLinearGradient(0, box.y, 0, box.y + box.h);
  wood.addColorStop(0, '#4a2f18'); wood.addColorStop(1, '#2e1c0e');
  ctx.fillStyle = wood; ctx.fill(); ctx.strokeStyle = '#8a6038'; ctx.lineWidth = 2; ctx.stroke();
  UI.area(box, { onClick: () => {}, sound: false });

  // The whole floor on parchment, drawn just like the map in the game, but with nothing hidden.
  const f = lab.floor, n = DUNGEON.size, s = Math.floor(500 / n), size = n * s, mx = box.x + 22, my = box.y + 22 + Math.floor((panelH - size) / 2);
  const sheet = { x: mx, y: my, w: size, h: size }, now = performance.now();
  drawParchmentFrame(sheet, 6);
  ctx.save(); ctx.beginPath(); ctx.rect(sheet.x, sheet.y, sheet.w, sheet.h); ctx.clip();
  const here = f === dungeon && screen === 'explore';
  withFloor(f, () => drawPartyMap(mx, my, s, 0, 0, n - 1, n - 1, now, sheet, { all: true, party: here }));
  const vignette = ctx.createRadialGradient(mx + size / 2, my + size / 2, size * 0.35, mx + size / 2, my + size / 2, size * 0.72);
  vignette.addColorStop(0, 'rgba(60,36,14,0)'); vignette.addColorStop(1, 'rgba(60,36,14,.35)');
  ctx.fillStyle = vignette; ctx.fillRect(mx, my, size, size);
  // the order the locks get opened in: the same number on the key or lever and on its door
  f.lockOrder.forEach((step, i) => {
    for (const c of [step.item, step.door]) {
      const cx = mx + c.x * s + s / 2, cy = my + c.y * s - 1;
      ctx.fillStyle = 'rgba(58,38,20,.9)'; ctx.fillRect(cx - 6, cy - 9, 12, 11);
      drawText(String(i + 1), cx, cy, { size: 9, color: '#f4e4c0', align: 'center', weight: 800 });
    }
  });
  ctx.restore();

  // The side sheet: what floor this is, how it checks out, and what it looks like to play.
  const key = { x: mx + size + 26, y: box.y + 22, w: box.x + box.w - (mx + size + 26) - 22, h: panelH };
  drawParchmentFrame(key, 6);
  ctx.save(); ctx.translate(key.x, key.y); ctx.fillStyle = mapPatterns().parchment; ctx.fillRect(0, 0, key.w, key.h); ctx.restore();
  ctx.strokeStyle = PARCH.inkSoft; ctx.lineWidth = 1; ctx.strokeRect(key.x + 6.5, key.y + 6.5, key.w - 13, key.h - 13);
  const px = key.x + 16, pw = key.w - 32;
  let y = key.y + 32;
  drawSerif(`Depth ${f.depth}`, px, y, { size: 22, color: PARCH.title });
  UI.button({ x: key.x + key.w - 78, y: key.y + 12, w: 62, h: 26 }, 'Close', { size: 12, onClick: () => lab.close() });
  const fromGame = lab.source === 'game' && f !== null && !!((lab.gameFloors() && lab.gameFloors()[f.depth] === f) || f === dungeon);
  drawSerif(`${themeById(f.theme).name} · ${wallStyleFor(f.depth)} walls · ${fromGame ? 'from this game' : lab.source === 'game' ? 'not made yet in this game' : 'a new floor'}`,
    px, y + 18, { size: 12, color: PARCH.inkSoft, weight: 400 });
  y += 30;
  // depth, and the map size new floors are made at (the floor's own size is lit)
  const game = lab.gameFloors() || (dungeon ? true : null), shown = sizeKeyFor(n);
  const dw = 30, sw = (pw - dw * 2 - 16) / 3;
  UI.button({ x: px, y, w: dw, h: 26 }, '−', { size: 14, enabled: f.depth > 1, onClick: () => lab.setDepth(lab.depth - 1) });
  UI.button({ x: px + dw + 4, y, w: dw, h: 26 }, '+', { size: 14, enabled: f.depth < FINAL_DEPTH, onClick: () => lab.setDepth(lab.depth + 1) });
  MAP_SIZE_ORDER.forEach((k, i) => UI.button({ x: px + dw * 2 + 16 + i * (sw + 0), y, w: sw - 4, h: 26 }, `${MAP_SIZES[k].label} ${MAP_SIZES[k].size}`,
    { size: 11, kind: shown === k ? 'primary' : undefined, onClick: () => lab.setSize(k) }));
  y += 32;
  const hw = (pw - 4) / 2;
  UI.button({ x: px, y, w: hw, h: 26 }, 'New floor', { size: 12, kind: lab.source === 'new' ? 'primary' : undefined, onClick: () => { lab.source = 'new'; lab.newFloor(); } });
  UI.button({ x: px + hw + 4, y, w: hw, h: 26 }, 'This game', { size: 12, kind: lab.source === 'game' ? 'primary' : undefined, enabled: !!game,
    onClick: () => { lab.source = 'game'; lab.newFloor(); } });
  y += 44;
  const c = f.check;
  drawText(c.ok ? '✔ Every key, lever, door and room can be reached' : '✘ ' + c.problems[0], px, y, { size: 12, color: c.ok ? '#2f7a3a' : '#a02a20', weight: 700 });
  y += 17;
  const count = k => f.entities.filter(e => e.kind === k).length;
  const where = e => !e ? 'none' : !e.landing ? 'old ladder' : roomAt(f, e.landing.x, e.landing.y) ? 'in a room' : 'end of a hallway';
  const lines = [
    `Doors ${f.doors.size}: ${[...f.doors.values()].filter(d => d.kind === 'wood').length} wooden, ${count('key')} locked, ${count('lever')} gates`,
    `Stairs up ${where(f.entities.find(e => e.kind === 'exit'))} · down ${isFinalDepth(f.depth) ? 'none (bottom)' : where(f.entities.find(e => e.kind === 'stairs'))}`,
    `Pillars ${f.pillars.length} · dead ends ${deadEndsOf(f).length} · fill ${Math.round(100 * c.floorCells / ((n - 2) ** 2))}% · ${count('enemies')} groups`,
  ];
  for (const line of lines) { drawText(line, px, y, { size: 11, color: PARCH.text, weight: 600 }); y += 15; }
  if (f.lockOrder.length) {
    const parts = f.lockOrder.map((st, i) => `${i + 1}. ${st.kind === 'gate' ? 'lever' : KEY_COLORS[st.color].name.toLowerCase() + ' key'}`);
    const half = parts.length > 4 ? Math.ceil(parts.length / 2) : parts.length;
    drawText(`Unlock order: ${parts.slice(0, half).join('  ')}`, px, y, { size: 11, color: PARCH.inkSoft, weight: 600 }); y += 14;
    if (half < parts.length) { drawText(parts.slice(half).join('  '), px + 74, y, { size: 11, color: PARCH.inkSoft, weight: 600 }); y += 14; }
    y += 1;
  }

  // What it looks like to play: the 3D view at the important places.
  y += 4;
  const views = labViews(f), vw = (pw - 6 * (views.length - 1)) / views.length, vh = vw * Ray.h / Ray.w;
  views.forEach((v, i) => {
    const vx = px + i * (vw + 6);
    ctx.fillStyle = '#1e1208'; ctx.fillRect(vx - 2, y - 2, vw + 4, vh + 4);
    ctx.drawImage(v.img, vx, y, vw, vh);
    drawText(v.label, vx + vw / 2, y + vh + 13, { size: 10, color: PARCH.text, weight: 700, align: 'center' });
  });
  y += vh + 24;

  // The key: the same symbols as the map in the game.
  const legend = [['exit', 'Stairs up'], ['stairs', 'Stairs down'], ['boss', 'Boss'], ['enemies', 'Monsters'], ['key', 'Key'], ['lever', 'Lever'],
    ['chest', 'Chest'], ['fountain', 'Fountain'], ['shrine', 'Shrine'], ['merchant', 'Merchant'], ['trap', 'Trap'], ['secret', 'Secret wall']];
  const cols = 4, cw = pw / cols;
  legend.forEach(([kind, name], i) => {
    const lx = px + (i % cols) * cw, ly = y + Math.floor(i / cols) * 17;
    if (kind === 'secret') { ctx.fillStyle = 'rgba(122,63,176,.85)'; ctx.fillRect(lx + 2, ly - 10, 10, 10); ctx.strokeStyle = PARCH.ink; ctx.lineWidth = 1; ctx.strokeRect(lx + 2, ly - 10, 10, 10); }
    else drawMapIcon(kind, lx + 7, ly - 5, 13, { angle: 0, color: 'bronze' });
    drawText(name, lx + 18, ly, { size: 10, color: PARCH.text, weight: 600 });
  });
  y += Math.ceil(legend.length / cols) * 17 + 6;

  // The bulk test: many new floors through the same check the game runs on every floor.
  const r = lab.report;
  UI.button({ x: px, y, w: pw, h: 28 }, lab.running ? `Checking… ${r.done}/${r.total}` : `Check 300 new ${MAP_SIZES[lab.sizeKey].label.toLowerCase()} floors (depths 1–${FINAL_DEPTH})`, { size: 12, kind: 'primary', enabled: !lab.running, onClick: () => lab.runBatch(300) });
  y += 44;
  if (r) {
    const k = Math.max(1, r.done), st = Math.max(1, r.stairsRoom + r.stairsHall);
    drawText(`${r.passed}/${r.done} ${MAP_SIZES[r.sizeKey].label.toLowerCase()} floors fully accessible · ${r.rejected} rebuilt`, px, y, { size: 12, color: r.passed === r.done ? '#2f7a3a' : '#a02a20', weight: 800 }); y += 15;
    drawText(`Avg ${(r.doors / k).toFixed(1)} doors, ${(r.keys / k).toFixed(1)} keys, ${(r.gates / k).toFixed(1)} gates, ${(r.deadEnds / k).toFixed(1)} dead ends`, px, y, { size: 11, color: PARCH.text, weight: 600 }); y += 14;
    drawText(`Stairs: ${Math.round(100 * r.stairsRoom / st)}% in rooms, ${Math.round(100 * r.stairsHall / st)}% at hallway ends · ${Math.round(100 * r.fill / k)}% fill`, px, y, { size: 11, color: PARCH.text, weight: 600 }); y += 14;
    for (const p of r.problems.slice(0, 2)) { drawText(p.slice(0, 60), px, y, { size: 10, color: '#a02a20' }); y += 13; }
  }
}

const Mixer = {
  open: false, track: 'town', theme: 'cellars', solo: null,
  show(track = 'town') { this.open = true; this.track = track; this.solo = null; settingsOpen = false; },
  close() { this.open = false; this.solo = null; },
};

function drawMixer() {
  const box = { x: 40, y: 24, w: 920, h: 592 };
  ctx.fillStyle = 'rgba(5,3,10,.7)'; ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
  UI.area({ x: 0, y: 0, w: CONFIG.width, h: CONFIG.height }, { onClick: () => {}, sound: false });
  roundRectPath(ctx, box.x, box.y, box.w, box.h, 14);
  ctx.fillStyle = 'rgba(20,16,32,.98)'; ctx.fill(); ctx.strokeStyle = '#6a5a8c'; ctx.lineWidth = 2; ctx.stroke();
  UI.area(box, { onClick: () => {}, sound: false });
  drawText('Music Mixer', box.x + 24, box.y + 40, { size: 24, color: COLOR.title, weight: 800 });
  drawText('Change each part\'s instrument and volume while it plays. Your mix is saved and used in the game.', box.x + 24, box.y + 62, { size: 12, color: COLOR.muted, weight: 500 });
  UI.button({ x: box.x + box.w - 100, y: box.y + 16, w: 80, h: 30 }, 'Close', { size: 13, onClick: () => Mixer.close() });

  // track tabs (picking one plays it)
  const tabs = [['town', 'Town tavern'], ['dungeon', 'Dungeon'], ['battle', 'Battle'], ['boss', 'Boss fight']];
  tabs.forEach(([id, label], i) => UI.button({ x: box.x + 24 + i * 140, y: box.y + 80, w: 132, h: 32 }, label,
    { size: 13, kind: Mixer.track === id ? 'primary' : 'normal', onClick: () => { Mixer.track = id; Mixer.solo = null; } }));
  if (Mixer.track === 'dungeon') {
    const ids = THEMES.map(t => t.id), i = ids.indexOf(Mixer.theme);
    UI.button({ x: box.x + 600, y: box.y + 80, w: 30, h: 32 }, '◀', { size: 13, onClick: () => { Mixer.theme = ids[(i + ids.length - 1) % ids.length]; } });
    drawText(themeById(Mixer.theme).name, box.x + 715, box.y + 101, { size: 13, color: '#fff', align: 'center', weight: 700 });
    UI.button({ x: box.x + 800, y: box.y + 80, w: 30, h: 32 }, '▶', { size: 13, onClick: () => { Mixer.theme = ids[(i + 1) % ids.length]; } });
  }
  if (!Sound.ready) drawText('Click anywhere once to switch sound on.', box.x + box.w - 24, box.y + 101, { size: 12, color: '#ff9a9a', align: 'right', weight: 600 });

  drawText('PART', box.x + 28, box.y + 140, { size: 10, color: COLOR.faint, weight: 800 });
  drawText('INSTRUMENT', box.x + 262, box.y + 140, { size: 10, color: COLOR.faint, weight: 800 });
  drawText('VOLUME', box.x + 468, box.y + 140, { size: 10, color: COLOR.faint, weight: 800 });

  const track = Mixer.track;
  MIX_PARTS[track].forEach((part, row) => {
    const y = box.y + 152 + row * 46, cfg = mixPart(track, part.id), soloed = Mixer.solo === part.id;
    const dim = Mixer.solo && !soloed;
    roundRectPath(ctx, box.x + 16, y, box.w - 32, 40, 8); ctx.fillStyle = soloed ? '#2a2238' : '#1a1528'; ctx.fill();
    drawText(part.name, box.x + 28, y + 25, { size: 14, color: dim ? COLOR.faint : '#fff', weight: 700 });

    const options = partOptions(part);
    if (options.length) {
      const i = Math.max(0, options.indexOf(cfg.type));
      const change = d => { setMixPart(track, part.id, { type: options[(i + d + options.length) % options.length] }); if (part.kind === 'drone') Music.restart(); };
      UI.button({ x: box.x + 258, y: y + 6, w: 28, h: 28 }, '◀', { size: 12, onClick: () => change(-1) });
      drawText(optionName(part, cfg.type), box.x + 350, y + 25, { size: 13, color: cfg.type === 'off' ? '#ff9a9a' : COLOR.gold, align: 'center', weight: 700 });
      UI.button({ x: box.x + 414, y: y + 6, w: 28, h: 28 }, '▶', { size: 12, onClick: () => change(1) });
    } else drawText('—', box.x + 350, y + 25, { size: 13, color: COLOR.faint, align: 'center' });

    // volume: a mute cell, then ten steps (step 5 is the original level, 10 is double)
    for (let k = 0; k <= 10; k++) {
      const seg = { x: box.x + 466 + k * 25, y: y + 9, w: 21, h: 22 }, vol = k / 5, hover = pointInRect(pointer, seg);
      const on = k === 0 ? cfg.vol === 0 : cfg.vol >= vol - 0.001;
      roundRectPath(ctx, seg.x, seg.y, seg.w, seg.h, 4);
      ctx.fillStyle = k === 0 ? (on ? '#a03a3a' : hover ? '#3a2f52' : '#241e34') : on ? (k > 5 ? '#ffb45a' : COLOR.gold) : hover ? '#3a2f52' : '#241e34';
      ctx.fill();
      if (k === 0) drawText('×', seg.x + seg.w / 2, seg.y + 16, { size: 13, color: '#fff', align: 'center', weight: 800 });
      if (k === 5) { ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(seg.x + seg.w / 2 - 0.5, seg.y + seg.h + 2, 1, 3); }
      UI.area(seg, { onClick: () => { setMixPart(track, part.id, { vol }); if (part.kind === 'drone' && Music.droneGain) Music.restart(); } });
    }
    drawText(cfg.vol ? `${Math.round(cfg.vol * 100)}%` : 'muted', box.x + 752, y + 25, { size: 12, color: cfg.vol ? COLOR.muted : '#ff9a9a', weight: 600 });
    UI.button({ x: box.x + 806, y: y + 6, w: 86, h: 28 }, soloed ? 'Soloed' : 'Solo', { size: 12, kind: soloed ? 'primary' : 'normal',
      tip: { title: 'Solo', body: 'Hear only this part while the mixer is open.' },
      onClick: () => { Mixer.solo = soloed ? null : part.id; if (part.kind === 'drone' || Music.track === 'dungeon') Music.restart(); } });
  });

  const by = box.y + box.h - 48;
  UI.button({ x: box.x + 24, y: by, w: 170, h: 32 }, 'Reset this track', { size: 13, onClick: () => { if (Settings.data.mix) delete Settings.data.mix[track]; Settings.save(); Music.restart(); } });
  UI.button({ x: box.x + 204, y: by, w: 170, h: 32 }, 'Reset all music', { size: 13, onClick: () => { Settings.data.mix = {}; Settings.save(); Music.restart(); } });
  drawText(`Music volume ${Math.round(Settings.data.music * 100)}% (change it in Settings)`, box.x + box.w - 24, by + 21, { size: 12, color: COLOR.faint, align: 'right', weight: 500 });
}

/** Which music fits the current screen. */
function musicFor() {
  if (Mixer.open) return [Mixer.track, Mixer.track === 'dungeon' ? Mixer.theme : null];
  if (screen === 'explore' && dungeon) return ['dungeon', dungeon.theme];
  if (screen === 'battle' && battle) {
    if (battle.outcome) return [null, null];
    return [battle.units.some(u => u.def.boss) ? 'boss' : 'battle', null];
  }
  if (screen === 'town' || screen === 'menu' || screen === 'create' || screen === 'victory') return ['town', null];
  return [null, null];
}

let lastScreenForSound = null;
function updateAudio() {
  if (!Sound.ready) return;
  const [track, theme] = musicFor();
  Music.want(track, theme);
  if (screen !== lastScreenForSound) {
    Sound.setSpace(screen === 'town' || screen === 'menu' || screen === 'create' ? 0.25 : 0.6);
    lastScreenForSound = screen;
  }
}

/* ---- tutorial tips ----
   Short, one-time hints shown at the moment they matter. They can be turned
   off or replayed from Settings. */

const TIPS = {
  town: { title: 'Welcome to Emberfall', text: 'Click a building to shop, heal, train or hire heroes. Heroes (C) shows everyone\'s gear. When you\'re ready, the Dungeon Gate leads below.' },
  explore: { title: 'Exploring the maze', text: 'W/S move, A/D turn, Q/E sidestep, or use the arrow pad (on a phone, swipe or tap the view). The map shows monsters in red, chests in gold and the stairs in white. The boss guards the stairs.' },
  battle: { title: 'Your first battle', text: 'Units act in the turn order shown at the top. On a hero\'s turn you may move once and act once (attack, skill or potion) in any order.' },
  move: { title: 'Moving and attacking', text: 'Blue hexes show where this hero can move: click one. Click an enemy in reach to attack it straight away. Attack an enemy from the side opposite an ally to flank it for bonus damage.' },
  skill: { title: 'Skills', text: 'Each hero has a skill (S) that recharges over a few turns. Hover over or tap a command button to read what it does. End the turn with E.' },
  bossWarning: { title: 'Danger zone', text: 'The red hexes mark where the boss will strike on its next turn. Get out of them!' },
  trap: { title: 'Traps', text: 'Rogues, rangers, monks and bards spot hidden traps. A spotted trap is disarmed safely when you walk over it.' },
  secret: { title: 'Secret walls', text: 'Cracked walls can be pushed open: walk into them. They hide treasure and shortcuts.' },
  locked: { title: 'Locks and gates', text: 'A locked door opens with the key of the same colour, and an iron gate rises when you pull its lever. Both are somewhere on this floor, often down a dead end. Plain wooden doors just open when you walk into them.' },
  train: { title: 'Level up', text: 'A hero has enough experience to train. Visit the Training Hall in town. At levels 3, 5, 7 and 9 they also choose a perk.' },
};

const TIP_SCREENS = { town: 'town', train: 'town', explore: 'explore', trap: 'explore', secret: 'explore', locked: 'explore' };
const tipScreen = id => TIP_SCREENS[id] || 'battle';

const Tutorial = {
  pending: [],
  /** The tip to show now: the oldest one meant for the current screen. */
  // (town tips wait until no building is open, so they never cover a shop's buttons)
  get current() { if (Auto.on || (screen === 'town' && town.open)) return null; return this.pending.find(id => tipScreen(id) === screen) || null; },
  trigger(id) {
    if (CONFIG.headless || Auto.on || !Settings.data.tips || Settings.data.seen[id] || this.pending.includes(id)) return;
    this.pending.push(id);
  },
  dismiss() {
    const id = this.current;
    if (!id) return;
    Settings.data.seen[id] = true;
    Settings.save();
    this.pending.splice(this.pending.indexOf(id), 1);
    Sound.play('click');
  },
  skipAll() { Settings.data.tips = false; Settings.save(); this.pending = []; },
  replay() { Settings.data.seen = {}; Settings.data.tips = true; Settings.save(); },
  lines(id) { return wrapLines(TIPS[id].text, 470 - 32, 12.5).slice(0, 5); },
  rect() {
    const w = 470, id = this.current, h = 52 + (id ? this.lines(id).length : 3) * 16;
    return screen === 'town' ? { x: (CONFIG.width - w) / 2, y: 572 - h, w, h } : { x: BOARD.view.x + (BOARD.view.w - w) / 2, y: BOARD.view.y + 10, w, h };
  },
  draw() {
    const id = this.current;
    if (!id || settingsOpen || Mixer.open) return;
    const tip = TIPS[id], r = this.rect();
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 12);
    ctx.fillStyle = 'rgba(20,16,34,.95)'; ctx.fill();
    ctx.strokeStyle = COLOR.gold; ctx.lineWidth = 2; ctx.stroke();
    drawText('TIP', r.x + 16, r.y + 22, { size: 10, color: COLOR.gold, weight: 800 });
    drawText(tip.title, r.x + 44, r.y + 23, { size: 15, color: '#fff', weight: 800 });
    this.lines(id).forEach((line, i) => drawText(line, r.x + 16, r.y + 46 + i * 16, { size: 12.5, color: COLOR.text, weight: 500 }));
    const ok = this.okRect(), skip = this.skipRect();
    roundRectPath(ctx, ok.x, ok.y, ok.w, ok.h, 6); ctx.fillStyle = pointInRect(pointer, ok) ? '#6a5320' : '#4a3a18'; ctx.fill();
    ctx.strokeStyle = COLOR.gold; ctx.lineWidth = 1.2; ctx.stroke();
    drawText('Got it', ok.x + ok.w / 2, ok.y + 15, { size: 12, color: '#fff', align: 'center', weight: 700 });
    drawText('Hide tips', skip.x + skip.w / 2, skip.y + 15, { size: 11, color: pointInRect(pointer, skip) ? '#fff' : COLOR.faint, align: 'center', weight: 600 });
  },
  okRect() { const r = this.rect(); return { x: r.x + r.w - 90, y: r.y + 8, w: 76, h: 22 }; },
  skipRect() { const r = this.rect(); return { x: r.x + r.w - 168, y: r.y + 8, w: 72, h: 22 }; },
  /** Returns true if the click was used by the tip card. */
  click(p) {
    if (!this.current || settingsOpen) return false;
    if (pointInRect(p, this.skipRect())) { this.skipAll(); return true; }
    if (pointInRect(p, this.rect())) { this.dismiss(); return true; }
    return false;
  },
};

/* ---- settings window ---- */

let settingsOpen = false;
const gearRect = () => (screen === 'town' ? { x: 856, y: 12, w: 36, h: 28 } : { x: 950, y: 12, w: 36, h: 28 });

/** The settings gear hides while a full-screen window (map, mixer, generator test) is open. */
const gearVisible = () => !Mixer.open && !DungeonLab.open && !(screen === 'explore' && dungeon && dungeon.overlay && dungeon.overlay.kind === 'map');

function drawGear() {
  if (!gearVisible()) return;
  const r = gearRect(), hover = pointInRect(pointer, r);
  roundRectPath(ctx, r.x, r.y, r.w, r.h, 7);
  ctx.fillStyle = hover ? '#3a2f52' : '#1f1a2e'; ctx.fill();
  ctx.strokeStyle = hover ? COLOR.gold : '#5b4f7c'; ctx.lineWidth = 1.5; ctx.stroke();
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  ctx.save(); ctx.translate(cx, cy);
  ctx.fillStyle = '#d8d0ea';
  for (let i = 0; i < 8; i++) { ctx.rotate(TAU / 8); ctx.fillRect(-2, -9, 4, 5); }
  ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, TAU); ctx.fill();
  ctx.fillStyle = '#1f1a2e'; ctx.beginPath(); ctx.arc(0, 0, 2.8, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawSettings() {
  const box = { x: 230, y: 40, w: 540, h: 556 };
  ctx.fillStyle = 'rgba(5,3,10,.6)'; ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
  UI.area({ x: 0, y: 0, w: CONFIG.width, h: CONFIG.height }, { onClick: () => {}, sound: false });
  roundRectPath(ctx, box.x, box.y, box.w, box.h, 14);
  ctx.fillStyle = 'rgba(20,16,32,.98)'; ctx.fill(); ctx.strokeStyle = '#6a5a8c'; ctx.lineWidth = 2; ctx.stroke();
  UI.area(box, { onClick: () => {}, sound: false });
  drawText('Settings', box.x + 24, box.y + 40, { size: 24, color: COLOR.title, weight: 800 });
  drawText(versionText(), box.x + 136, box.y + 38, { size: 12, color: Updater.latest ? COLOR.gold : COLOR.faint, weight: 600 });
  UI.button({ x: box.x + box.w - 100, y: box.y + 16, w: 80, h: 30 }, 'Close', { size: 13, onClick: () => { settingsOpen = false; } });

  const s = Settings.data, left = box.x + 24, right = box.x + 180;
  let y = box.y + 84;
  const label = (text, sub) => { drawText(text, left, y + 4, { size: 14, color: '#fff', weight: 700 }); if (sub) drawText(sub, left, y + 21, { size: 11, color: COLOR.faint, weight: 500 }); };

  // volume bars: click a segment to set the level
  for (const [key, name] of [['master', 'Master volume'], ['music', 'Music'], ['sfx', 'Sound effects']]) {
    label(name);
    for (let i = 0; i < 10; i++) {
      const seg = { x: right + i * 28, y: y - 10, w: 24, h: 22 }, on = s[key] >= (i + 1) / 10 - 0.001;
      roundRectPath(ctx, seg.x, seg.y, seg.w, seg.h, 4);
      ctx.fillStyle = on ? (pointInRect(pointer, seg) ? '#ffe08a' : COLOR.gold) : pointInRect(pointer, seg) ? '#3a2f52' : '#241e34'; ctx.fill();
      UI.area(seg, { onClick: () => { Settings.set(key, (i + 1) / 10); Sound.play(key === 'music' ? 'click' : 'blade', { x: 350 }); } });
    }
    const mute = { x: right + 288, y: y - 10, w: 44, h: 22 };
    roundRectPath(ctx, mute.x, mute.y, mute.w, mute.h, 4); ctx.fillStyle = pointInRect(pointer, mute) ? '#3a2f52' : '#241e34'; ctx.fill();
    drawText(s[key] ? 'Mute' : 'Off', mute.x + mute.w / 2, y + 5, { size: 11, color: s[key] ? COLOR.muted : '#ff9a9a', align: 'center', weight: 700 });
    UI.area(mute, { onClick: () => Settings.set(key, s[key] ? 0 : 0.6) });
    y += 44;
  }

  const choice = (options, value, onPick) => options.forEach(([id, text], i) => {
    UI.button({ x: right + i * 108, y: y - 12, w: 100, h: 28 }, text, { size: 12, kind: value === id ? 'primary' : 'normal', onClick: () => onPick(id) });
  });

  y += 6;
  label('Animation speed', 'Moves and attacks');
  choice([[1, 'Normal'], [1.6, 'Fast'], [2.6, 'Very fast']], s.speed, v => Settings.set('speed', v));
  y += 50;
  label('Enemy turns', 'Speed up enemies only');
  choice([[false, 'Normal'], [true, 'Fast']], s.fastEnemies, v => Settings.set('fastEnemies', v));
  y += 50;
  label('Difficulty', 'Applies to new battles');
  drawText(DIFFICULTY[s.difficulty].about, right, y + 30, { size: 11, color: COLOR.muted, weight: 500 });
  choice(Object.entries(DIFFICULTY).map(([id, d]) => [id, d.label]), s.difficulty, v => Settings.set('difficulty', v));
  y += 58;
  label('Dungeon floors', s.keepFloors ? 'Stay as you left them' : 'New each visit');
  choice([[true, 'Kept'], [false, 'New each visit']], s.keepFloors, v => Settings.set('keepFloors', v));
  drawText(s.keepFloors ? 'All floors are made at the start; cleared rooms stay cleared.' : 'Each trip down makes the floor anew.', right, y + 30, { size: 11, color: COLOR.muted, weight: 500 });
  y += 58;
  label('Tutorial tips', s.tips ? 'First-time hints' : 'Hidden');
  choice([[true, 'On'], [false, 'Off']], s.tips, v => Settings.set('tips', v));
  UI.button({ x: right + 216, y: y - 12, w: 100, h: 28 }, 'Replay tips', { size: 12, onClick: () => { Tutorial.replay(); Sound.play('levelUp'); } });
  y += 50;
  label('Display', 'Best on phones');
  const full = !!document.fullscreenElement;
  UI.button({ x: right, y: y - 12, w: 154, h: 28 }, full ? 'Exit full screen' : 'Full screen', { size: 12, onClick: toggleFullscreen });
  UI.button({ x: right + 162, y: y - 12, w: 154, h: 28 }, 'Music mixer…', { size: 12, kind: 'primary', onClick: () => Mixer.show(musicFor()[0] || 'town') });
  drawText('Settings are kept on this device.', box.x + box.w / 2, box.y + box.h - 18, { size: 11, color: COLOR.faint, align: 'center', weight: 500 });
}

function toggleFullscreen() {
  try {
    if (document.fullscreenElement) document.exitFullscreen();
    else (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen).call(document.documentElement);
  } catch (e) { /* not available here */ }
}
