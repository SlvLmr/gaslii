// Analyse audio « intelligente » (Essentia.js, exécuté dans le navigateur) :
// tempo + temps forts, mélodie principale, ligne de basse, accords, puis calage sur une grille rythmique.
// Bien plus lisible qu'une transcription polyphonique brute sur un morceau complet (voix + instruments).

const ESS_WASM = 'https://cdn.jsdelivr.net/npm/essentia.js@0.1.3/dist/essentia-wasm.es.js';
const ESS_CORE = 'https://cdn.jsdelivr.net/npm/essentia.js@0.1.3/dist/essentia.js-core.es.js';
const SR = 44100;

let essPromise = null;
async function getEssentia() {
  essPromise ||= Promise.all([import(ESS_WASM), import(ESS_CORE)]).then(([w, c]) => new c.default(w.EssentiaWASM));
  return essPromise;
}

async function decode(arrayBuffer) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
  ctx.close();
  const off = new OfflineAudioContext(2, Math.ceil(decoded.duration * SR), SR);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const buf = await off.startRendering();
  const left = buf.getChannelData(0), right = buf.getChannelData(1);
  const mono = new Float32Array(left.length);
  for (let i = 0; i < mono.length; i++) mono[i] = (left[i] + right[i]) * 0.5;
  return { left, right, mono };
}
const energy = (a) => { let e = 0; for (let i = 0; i < a.length; i += 4) e += a[i] * a[i]; return e; };

// Batterie séparée -> grosse caisse / caisse claire / charleston calés sur la grille
function detectDrums(ess, drums, grid, step) {
  const v = ess.arrayToVector(drums);
  const bands = {
    kick: ess.vectorToArray(ess.LowPass(v, 140, SR).signal),
    snare: ess.vectorToArray(ess.BandPass(v, 1500, 2200, SR).signal),
    hat: ess.vectorToArray(ess.HighPass(v, 7000, SR).signal),
  };
  const win = Math.max(256, Math.floor(Math.min(0.05, step * 0.8) * SR));
  const out = [];
  for (const [kind, sig] of Object.entries(bands)) {
    const e = grid.map((t) => {
      const a = Math.max(0, Math.floor((t - 0.01) * SR)); let s = 0;
      for (let i = a; i < Math.min(sig.length, a + win); i++) s += sig[i] * sig[i];
      return Math.sqrt(s / win);
    });
    const sorted = [...e].sort((x, y) => x - y);
    const med = sorted[Math.floor(sorted.length * 0.5)] || 0;
    const max = sorted[sorted.length - 1] || 0;
    const thr = Math.max(med * 2.2, max * (kind === 'hat' ? 0.3 : 0.22));
    for (let i = 0; i < grid.length; i++) {
      // pic local au-dessus du seuil
      if (e[i] > thr && e[i] >= (e[i - 1] || 0) && e[i] >= (e[i + 1] || 0)) {
        out.push({ t: grid[i], d: step, midi: kind === 'kick' ? 36 : kind === 'snare' ? 38 : 42, vel: kind === 'hat' ? 0.5 : 0.85 });
      }
    }
  }
  return out;
}

const tick = () => new Promise((r) => setTimeout(r, 0)); // laisse l'interface respirer
const hzToMidi = (f) => 69 + 12 * Math.log2(f / 440);
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

function vecToStrings(ess, v) {
  if (!v) return [];
  if (typeof v.size === 'function') { const out = []; for (let i = 0; i < v.size(); i++) out.push(v.get(i)); return out; }
  return Array.from(v);
}

/* ---------- grille rythmique ---------- */
function buildGrid(beats, bpm, duration, sub = 4) {
  const period = 60 / bpm;
  const b = beats.length >= 2 ? [...beats] : [0];
  while (b[0] - period > -1e-3) b.unshift(b[0] - period);
  while (b[b.length - 1] + period < duration + period) b.push(b[b.length - 1] + period);
  const grid = [];
  for (let i = 0; i < b.length - 1; i++) {
    const d = (b[i + 1] - b[i]) / sub;
    for (let k = 0; k < sub; k++) grid.push(b[i] + k * d);
  }
  grid.push(b[b.length - 1]);
  return { grid, beats: b, period };
}
function snapIndex(grid, t) {
  let lo = 0, hi = grid.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (grid[m] <= t) lo = m; else hi = m; }
  return t - grid[lo] < grid[hi] - t ? lo : hi;
}

/* ---------- contour de hauteur -> notes ---------- */
function contourToNotes(pitch, hop, { minDur = 0.09, jump = 0.8, minMidi = 0, maxMidi = 127 } = {}) {
  const notes = [];
  let cur = null;
  const close = () => {
    if (cur && cur.n * hop >= minDur) {
      const m = Math.round(median(cur.vals));
      if (m >= minMidi && m <= maxMidi) notes.push({ t: cur.start * hop, d: cur.n * hop, midi: m });
    }
    cur = null;
  };
  for (let i = 0; i < pitch.length; i++) {
    const f = pitch[i];
    if (f <= 0) { close(); continue; }
    const m = hzToMidi(f);
    if (cur) {
      const ref = median(cur.vals.slice(-12));
      if (Math.abs(m - ref) > jump) { close(); }
    }
    if (!cur) cur = { start: i, n: 0, vals: [] };
    cur.n++;
    cur.vals.push(m);
  }
  close();
  return notes;
}

// Corrige les sauts d'octave isolés (erreur classique des détecteurs de hauteur)
function fixOctaves(notes) {
  for (let i = 0; i < notes.length; i++) {
    const neigh = notes.slice(Math.max(0, i - 4), i).concat(notes.slice(i + 1, i + 5)).map((n) => n.midi);
    if (neigh.length < 3) continue;
    const med = median(neigh);
    while (notes[i].midi - med > 8) notes[i].midi -= 12;
    while (med - notes[i].midi > 8) notes[i].midi += 12;
  }
  return notes;
}

// Cale les notes sur la grille ; une seule note par pas (la plus longue)
function quantize(notes, grid, { minSteps = 1 } = {}) {
  const bySlot = new Map();
  for (const n of notes) {
    const i = snapIndex(grid, n.t);
    const j = Math.max(i + minSteps, snapIndex(grid, n.t + n.d));
    const q = { t: grid[i], d: grid[Math.min(j, grid.length - 1)] - grid[i], midi: n.midi, slot: i, raw: n.d };
    const prev = bySlot.get(i);
    if (!prev || n.d > prev.raw) bySlot.set(i, q);
  }
  return [...bySlot.values()].sort((a, b) => a.t - b.t);
}

// Fusionne les notes répétées collées (même hauteur, sans silence) : une note tenue = un seul coup
function mergeTies(notes, maxGap) {
  const out = [];
  for (const n of notes) {
    const p = out[out.length - 1];
    if (p && p.midi === n.midi && n.t - (p.t + p.d) < maxGap && n.t - p.t < maxGap * 6) { p.d = n.t + n.d - p.t; continue; }
    out.push({ ...n });
  }
  return out;
}

/* ---------- accords ---------- */
const NOTE_IDX = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
function chordTones(name) {
  const m = /^([A-G][#b]?)(m?)/.exec(name || '');
  if (!m) return null;
  const root = NOTE_IDX[m[1]];
  return { root, third: (root + (m[2] ? 3 : 4)) % 12, fifth: (root + 7) % 12, minor: !!m[2], name };
}

/* ---------- analyse complète ---------- */
export async function analyzeAudio(arrayBuffer, title, onProgress = () => {}, opts = {}) {
  onProgress(0.03, 'Chargement du moteur d’analyse…');
  const ess = await getEssentia();
  onProgress(0.05, 'Décodage de l’audio…');
  const { left, right, mono: signal } = await decode(arrayBuffer);
  const duration = signal.length / SR;
  let stems = null;
  const outer = onProgress;
  if (opts.separate) {
    const { separateStems } = await import('./separate.js');
    stems = await separateStems(left, right, (f, l) => outer(0.05 + f * 0.65, l));
    // la suite occupe les 30 % restants
    onProgress = (f, l) => outer(0.7 + f * 0.3, l);
  }
  const vec = ess.arrayToVector(signal);
  await tick();

  onProgress(0.15, 'Détection du tempo et des temps forts…');
  await tick();
  const rh = ess.RhythmExtractor2013(vec, 208, 'multifeature', 40);
  let bpm = rh.bpm;
  const ticks = Array.from(ess.vectorToArray(rh.ticks));
  const { grid, beats, period } = buildGrid(ticks, bpm, duration, 4);
  const step = period / 4;

  onProgress(0.3, 'Extraction de la mélodie principale…');
  await tick();
  // avec séparation : la voix isolée (ou la piste « autres » si le morceau est instrumental)
  let melSrc = vec, melSource = 'mix';
  if (stems) {
    const useVocals = energy(stems.vocals) > energy(signal) * 0.04;
    melSrc = ess.arrayToVector(useVocals ? stems.vocals : stems.other);
    melSource = useVocals ? 'voix' : 'instrument principal';
  }
  const eq = ess.EqualLoudness(melSrc).signal;
  // hop 128, plage voix/lead ~ La2 à Sol6
  const mel = ess.PredominantPitchMelodia(eq, 10, 3, 2048, false, 0.8, 128, 1, 40, 1600, 100, stems ? 80 : 110);
  const melPitch = ess.vectorToArray(mel.pitch);
  let melody = contourToNotes(melPitch, 128 / SR, { minDur: Math.min(0.12, step * 0.8), jump: 0.8, minMidi: 45, maxMidi: 96 });
  melody = fixOctaves(melody);
  melody = mergeTies(quantize(melody, grid), step * 0.6);

  onProgress(0.6, 'Extraction de la ligne de basse…');
  await tick();
  const low = stems ? ess.arrayToVector(stems.bass) : ess.LowPass(vec, 250, SR).signal;
  const bass = ess.PredominantPitchMelodia(low, 10, 3, 4096, false, 0.8, 256, 1, 40, 280, 120, 35);
  const bassPitch = ess.vectorToArray(bass.pitch);
  const bassHop = 256 / SR;
  // une note de basse par temps (médiane de la hauteur sur le temps)
  const bassNotes = [];
  for (let i = 0; i < beats.length - 1; i++) {
    const a = Math.floor(beats[i] / bassHop), b = Math.floor(beats[i + 1] / bassHop);
    const vals = [];
    for (let k = Math.max(0, a); k < Math.min(bassPitch.length, b); k++) if (bassPitch[k] > 0) vals.push(hzToMidi(bassPitch[k]));
    if (vals.length < (b - a) * 0.35) continue;
    let m = Math.round(median(vals));
    while (m > 55) m -= 12;
    while (m < 28) m += 12;
    bassNotes.push({ t: beats[i], d: beats[i + 1] - beats[i], midi: m });
  }

  onProgress(0.8, 'Reconnaissance des accords…');
  await tick();
  let tonSrc = vec;
  if (stems) { const h = new Float32Array(signal.length); for (let i = 0; i < h.length; i++) h[i] = stems.other[i] + stems.bass[i] * 0.6; tonSrc = ess.arrayToVector(h); }
  const ton = ess.TonalExtractor(tonSrc, 4096, 2048, 440);
  const chordFrames = vecToStrings(ess, ton.chords_progression);
  const key = `${ton.key_key || ''} ${ton.key_scale === 'minor' ? 'mineur' : ton.key_scale === 'major' ? 'majeur' : ''}`.trim();
  const chordHop = 2048 / SR;
  const chords = [];
  // un accord par mesure (4 temps), choisi à la majorité
  for (let i = 0; i + 1 < beats.length; i += 4) {
    const a = beats[i], b = beats[Math.min(i + 4, beats.length - 1)];
    const votes = new Map();
    for (let k = Math.floor(a / chordHop); k < Math.min(chordFrames.length, Math.floor(b / chordHop)); k++) votes.set(chordFrames[k], (votes.get(chordFrames[k]) || 0) + 1);
    let best = null, c = 0;
    for (const [n, v] of votes) if (v > c) { c = v; best = n; }
    const tones = chordTones(best);
    if (!tones) continue;
    for (const pc of [tones.root, tones.third, tones.fifth]) chords.push({ t: a, d: b - a, midi: 60 + ((pc - 0 + 12) % 12) });
    chords[chords.length - 1].chord = best;
  }
  // si la basse est trop pauvre, on la reconstruit depuis les fondamentales des accords
  if (bassNotes.length < beats.length * 0.25) {
    bassNotes.length = 0;
    for (const ch of chords.filter((c) => c.chord)) {
      const t0 = chordTones(ch.chord);
      for (let k = 0; k < 4; k++) bassNotes.push({ t: ch.t + k * period, d: period, midi: 36 + t0.root });
    }
  }

  let drumNotes = [];
  if (stems) { onProgress(0.92, 'Repérage de la batterie…'); await tick(); drumNotes = detectDrums(ess, stems.drums, grid, step); }

  onProgress(0.97, 'Mise en forme…');
  const notes = [
    ...drumNotes.map((n) => ({ ...n, track: 'drums' })),
    ...melody.map((n) => ({ ...n, vel: 0.9, track: 'melody' })),
    ...bassNotes.map((n) => ({ ...n, vel: 0.75, track: 'bass' })),
    ...chords.map((n) => ({ t: n.t, d: n.d, midi: n.midi, vel: 0.5, track: 'chords' })),
  ].filter((n) => n.t >= 0 && n.t < duration).sort((a, b) => a.t - b.t || b.midi - a.midi);

  const mk = (id, name, family) => {
    const ns = notes.filter((n) => n.track === id);
    return { id, name, family, isDrum: false, program: 0, noteCount: ns.length, avg: ns.reduce((s, n) => s + n.midi, 0) / (ns.length || 1) };
  };
  const tracks = [
    mk('melody', 'Mélodie principale', 'Voix / lead'),
    mk('bass', 'Basse', 'Une note par temps'),
    mk('chords', 'Accords', key ? `Tonalité ${key}` : 'Une fois par mesure'),
    { ...mk('drums', 'Batterie', 'Extraite de la piste batterie'), isDrum: true },
  ].filter((t) => t.noteCount);
  if (stems) tracks[0].family = `Extraite de la ${melSource}`;

  if (bpm < 70) bpm *= 2;
  return { title, notes, tracks, duration, bpm: Math.round(bpm), beatOffset: beats.find((b) => b >= 0) ?? 0, key, exact: false, kind: 'audio', engine: stems ? 'stems' : 'essentia', gpu: stems?.gpu };
}

// Outils partagés avec le mode refrain
export async function detectRhythm(arrayBuffer) {
  const ess = await getEssentia();
  const { mono } = await decode(arrayBuffer);
  const duration = mono.length / SR;
  const rh = ess.RhythmExtractor2013(ess.arrayToVector(mono), 208, 'multifeature', 40);
  let bpm = rh.bpm;
  const ticks = Array.from(ess.vectorToArray(rh.ticks));
  const g = buildGrid(ticks, bpm, duration, 4);
  return { bpm, duration, ...g };
}
export { quantize, mergeTies, snapIndex };
