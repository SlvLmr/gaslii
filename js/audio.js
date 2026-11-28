// Aperçu audio : synthétiseur Web Audio (approximation des sons d'entités sur blocs note).

let ctx = null;
let master = null;
let noiseBuf = null;

export function audioCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    master = ctx.createDynamicsCompressor();
    master.threshold.value = -14;
    master.ratio.value = 4;
    const g = ctx.createGain();
    g.gain.value = 0.55;
    master.connect(g).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

const freq = (m) => 440 * Math.pow(2, (m - 69) / 12);

const PRESETS = {
  piano: { osc: [['triangle', 1, 0], ['square', 0.18, 1200]], a: 0.003, d: 0.45, s: 0.0, r: 0.2, cut: 3200 },
  organ: { osc: [['sine', 0.7, 0], ['sine', 0.35, 1200], ['square', 0.08, 0]], a: 0.01, d: 0.1, s: 0.75, r: 0.08, len: 0.32, cut: 2600 },
  harp: { osc: [['triangle', 1, 0], ['sine', 0.4, 1200]], a: 0.002, d: 0.6, s: 0, r: 0.3, cut: 4000 },
  flute: { osc: [['sine', 1, 0], ['triangle', 0.25, 1200]], a: 0.04, d: 0.1, s: 0.7, r: 0.12, len: 0.3, cut: 3000, vib: 5 },
  brass: { osc: [['sawtooth', 0.7, 0], ['square', 0.25, 0]], a: 0.03, d: 0.15, s: 0.6, r: 0.1, len: 0.3, cut: 1800 },
  guitar: { osc: [['sawtooth', 0.6, 0], ['square', 0.3, 5]], a: 0.002, d: 0.35, s: 0.15, r: 0.15, cut: 2200 },
  bass: { osc: [['triangle', 1, 0], ['square', 0.25, 0]], a: 0.004, d: 0.3, s: 0.3, r: 0.12, len: 0.3, cut: 900 },
  xylo: { osc: [['sine', 1, 0], ['sine', 0.3, 2400]], a: 0.001, d: 0.22, s: 0, r: 0.1, cut: 6000 },
  pad: { osc: [['sawtooth', 0.35, -8], ['sawtooth', 0.35, 8], ['sine', 0.4, 0]], a: 0.06, d: 0.2, s: 0.6, r: 0.25, len: 0.35, cut: 1700 },
  bell: { osc: [['sine', 1, 0], ['sine', 0.5, 2400 + 386], ['sine', 0.25, 3600]], a: 0.001, d: 0.9, s: 0, r: 0.4, cut: 7000 },
  lead: { osc: [['square', 0.6, 0], ['square', 0.3, 7]], a: 0.005, d: 0.2, s: 0.5, r: 0.1, len: 0.28, cut: 3500 },
  marimba: { osc: [['sine', 1, 0], ['sine', 0.25, 1900]], a: 0.001, d: 0.35, s: 0, r: 0.12, cut: 5000 },
};

function playTone(c, when, midi, preset, vel = 0.8) {
  const p = PRESETS[preset] || PRESETS.piano;
  const out = c.createGain();
  const filt = c.createBiquadFilter();
  filt.type = 'lowpass';
  filt.frequency.value = p.cut;
  out.connect(filt).connect(master);
  const peak = 0.22 * vel;
  const len = p.len ?? 0;
  out.gain.setValueAtTime(0, when);
  out.gain.linearRampToValueAtTime(peak, when + p.a);
  out.gain.linearRampToValueAtTime(peak * p.s + 0.0001, when + p.a + p.d);
  const relAt = when + Math.max(p.a + p.d, len);
  out.gain.setValueAtTime(peak * p.s + 0.0001, relAt);
  out.gain.exponentialRampToValueAtTime(0.0001, relAt + p.r + 0.05);
  const stopAt = relAt + p.r + 0.1;
  for (const [type, gain, cents] of p.osc) {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = freq(midi);
    o.detune.value = cents;
    const g = c.createGain();
    g.gain.value = gain;
    if (p.vib) {
      const lfo = c.createOscillator();
      const lg = c.createGain();
      lfo.frequency.value = p.vib;
      lg.gain.value = 6;
      lfo.connect(lg).connect(o.detune);
      lfo.start(when); lfo.stop(stopAt);
    }
    o.connect(g).connect(out);
    o.start(when);
    o.stop(stopAt);
  }
}

function playDrum(c, when, kind, vel = 0.8) {
  const g = c.createGain();
  g.connect(master);
  if (kind === 'kick') {
    const o = c.createOscillator();
    o.frequency.setValueAtTime(150, when);
    o.frequency.exponentialRampToValueAtTime(40, when + 0.15);
    g.gain.setValueAtTime(0.6 * vel, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.25);
    o.connect(g); o.start(when); o.stop(when + 0.3);
    return;
  }
  const n = c.createBufferSource();
  n.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = kind === 'hat' ? 'highpass' : 'bandpass';
  f.frequency.value = kind === 'hat' ? 7000 : 1800;
  const dur = kind === 'hat' ? 0.06 : 0.16;
  g.gain.setValueAtTime((kind === 'hat' ? 0.18 : 0.4) * vel, when);
  g.gain.exponentialRampToValueAtTime(0.001, when + dur);
  n.connect(f).connect(g);
  n.start(when, Math.random() * 0.5); n.stop(when + dur + 0.02);
  if (kind === 'snare') {
    const o = c.createOscillator();
    const og = c.createGain();
    o.frequency.value = 190;
    og.gain.setValueAtTime(0.25 * vel, when);
    og.gain.exponentialRampToValueAtTime(0.001, when + 0.08);
    o.connect(og).connect(master); o.start(when); o.stop(when + 0.1);
  }
}

export function playEntityNote(entity, midi, when = null, vel = 0.8) {
  const c = audioCtx();
  const t = when ?? c.currentTime + 0.01;
  if (entity.drum) playDrum(c, t, entity.drum, vel); else playTone(c, t, midi, entity.synth, vel);
}

// Lecteur à planification anticipée
export class Player {
  constructor() { this.events = []; this.playing = false; this.timer = null; this.onEnd = null; }
  load(events, duration) { this.events = events; this.duration = duration; } // [{time, entity, midi, vel}]
  get position() {
    if (!this.playing) return this.pausedAt || 0;
    return (audioCtx().currentTime - this.startedAt) * this.rate;
  }
  play(from = 0, rate = 1) {
    this.stop(false);
    const c = audioCtx();
    this.rate = rate;
    this.playing = true;
    this.startedAt = c.currentTime + 0.08 - from / rate;
    this.cursor = this.events.findIndex((e) => e.time >= from - 1e-4);
    if (this.cursor < 0) this.cursor = this.events.length;
    const tick = () => {
      if (!this.playing) return;
      const horizon = (c.currentTime + 0.25 - this.startedAt) * rate;
      while (this.cursor < this.events.length && this.events[this.cursor].time <= horizon) {
        const e = this.events[this.cursor++];
        playEntityNote(e.entity, e.midi, this.startedAt + e.time / rate, e.vel ?? 0.8);
      }
      if (this.position > this.duration + 0.6) { this.stop(true); this.onEnd?.(); return; }
      this.timer = setTimeout(tick, 40);
    };
    tick();
  }
  pause() { if (this.playing) { this.pausedAt = this.position; this.playing = false; clearTimeout(this.timer); } }
  stop(reset = true) { this.playing = false; clearTimeout(this.timer); if (reset) this.pausedAt = 0; }
}
