// Conversion des sources en liste de notes : MIDI (exact), audio (transcription IA), démos.

const TONE_MIDI = 'https://cdn.jsdelivr.net/npm/@tonejs/midi@2.0.28/+esm';
const BASIC_PITCH = 'https://cdn.jsdelivr.net/npm/@spotify/basic-pitch@1.0.1/+esm';
const BASIC_PITCH_MODEL = 'https://cdn.jsdelivr.net/npm/@spotify/basic-pitch@1.0.1/model/model.json';

/* ---------- MIDI ---------- */
const GM_FAMILY = (p) => ['Piano', 'Percussions chromatiques', 'Orgue', 'Guitare', 'Basse', 'Cordes', 'Ensemble', 'Cuivres', 'Anches', 'Flûtes', 'Synthé lead', 'Synthé pad', 'Effets synthé', 'Ethnique', 'Percussions', 'Effets'][Math.floor(p / 8)] || 'Instrument';

export async function parseMidi(arrayBuffer, title) {
  const { Midi } = await import(TONE_MIDI);
  const midi = new Midi(arrayBuffer);
  const notes = [];
  const tracks = [];
  midi.tracks.forEach((tr, i) => {
    if (!tr.notes.length) return;
    const isDrum = tr.channel === 9 || tr.instrument?.percussion;
    const id = `t${i}`;
    let sum = 0;
    for (const n of tr.notes) {
      notes.push({ t: n.time, d: n.duration, midi: n.midi, vel: n.velocity, track: id });
      sum += n.midi;
    }
    const family = isDrum ? 'Batterie' : GM_FAMILY(tr.instrument?.number ?? 0);
    // part des notes jouées seules (une mélodie est surtout monophonique)
    const ns = [...tr.notes].sort((a, b) => a.time - b.time);
    let solo = 0;
    for (let k = 0; k < ns.length; k++) {
      const prev = ns[k - 1], next = ns[k + 1];
      const overl = (prev && prev.time + prev.duration > ns[k].time + 0.02) || (next && next.time < ns[k].time + 0.02);
      if (!overl) solo++;
    }
    tracks.push({
      id, isDrum,
      mono: ns.length ? solo / ns.length : 0,
      name: (tr.name || tr.instrument?.name || `Piste ${i + 1}`).trim(),
      family,
      program: tr.instrument?.number ?? 0,
      noteCount: tr.notes.length,
      avg: sum / tr.notes.length,
    });
  });
  const duration = notes.reduce((m, n) => Math.max(m, n.t + n.d), 0);
  const bpm = midi.header.tempos?.[0]?.bpm ? Math.round(midi.header.tempos[0].bpm) : null;
  return { title, notes, tracks, duration, bpm, exact: true, kind: 'midi' };
}

/* ---------- Audio -> notes (Basic Pitch, Spotify, exécuté dans le navigateur) ---------- */
let bpModulePromise = null;
let bpModel = null;

async function decodeTo22k(arrayBuffer) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
  ctx.close();
  const sr = 22050;
  const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * sr), sr);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  return off.startRendering();
}

// Notes brutes (polyphoniques) d'un audio, sans tri par voix
export async function transcribeRaw(arrayBuffer, onProgress, options = {}) {
  const song = await transcribeAudio(arrayBuffer, '', onProgress, { ...options, raw: true });
  return song;
}

export async function transcribeAudio(arrayBuffer, title, onProgress, options = {}) {
  onProgress?.(0.02, 'Chargement du moteur de transcription…');
  bpModulePromise ||= import(BASIC_PITCH);
  const bp = await bpModulePromise;
  bpModel ||= new bp.BasicPitch(BASIC_PITCH_MODEL);
  onProgress?.(0.08, 'Décodage de l’audio…');
  const audio = await decodeTo22k(arrayBuffer);
  const frames = [], onsets = [], contours = [];
  await bpModel.evaluateModel(audio, (f, o, c) => { frames.push(...f); onsets.push(...o); contours.push(...c); },
    (p) => onProgress?.(0.1 + p * 0.85, 'Analyse des notes par IA…'));
  onProgress?.(0.97, 'Nettoyage des notes…');
  const onsetT = options.onsetThreshold ?? 0.5;
  const frameT = options.frameThreshold ?? 0.3;
  const raw = bp.noteFramesToTime(bp.addPitchBendsToNoteEvents(contours, bp.outputToNotesPoly(frames, onsets, onsetT, frameT, options.minLen ?? 11)));
  const list = raw
    .filter((n) => n.amplitude > 0.25 && n.durationSeconds > 0.06)
    .map((n) => ({ t: n.startTimeSeconds, d: n.durationSeconds, midi: n.pitchMidi, vel: Math.min(1, n.amplitude) }))
    .sort((a, b) => a.t - b.t || b.midi - a.midi);
  if (options.raw) return { list, duration: audio.duration };
  return { ...splitVoices(list), title, duration: audio.duration, bpm: estimateBpm(list), exact: false, kind: 'audio' };
}

// Sépare une transcription polyphonique en mélodie / basse / harmonie
function splitVoices(list) {
  const groups = [];
  for (const n of list) {
    const g = groups[groups.length - 1];
    if (g && n.t - g.t < 0.05) g.notes.push(n); else groups.push({ t: n.t, notes: [n] });
  }
  const notes = [];
  for (const g of groups) {
    g.notes.sort((a, b) => b.midi - a.midi);
    g.notes.forEach((n, i) => {
      let track = 'harmony';
      if (i === 0 && n.midi >= 55) track = 'melody';
      else if (i === g.notes.length - 1 && n.midi < 55) track = 'bass';
      notes.push({ ...n, track });
    });
  }
  const mk = (id, name, family) => {
    const ns = notes.filter((n) => n.track === id);
    return { id, name, family, isDrum: false, program: 0, noteCount: ns.length, avg: ns.reduce((s, n) => s + n.midi, 0) / (ns.length || 1) };
  };
  return { notes, tracks: [mk('melody', 'Mélodie (IA)', 'Voix principale'), mk('bass', 'Basse (IA)', 'Basse'), mk('harmony', 'Harmonie (IA)', 'Accompagnement')].filter((t) => t.noteCount) };
}

function estimateBpm(list) {
  if (list.length < 8) return null;
  const hist = new Map();
  for (let i = 1; i < list.length; i++) {
    const gap = list[i].t - list[i - 1].t;
    if (gap < 0.12 || gap > 1.2) continue;
    let bpm = 60 / gap;
    while (bpm < 80) bpm *= 2;
    while (bpm > 180) bpm /= 2;
    const k = Math.round(bpm / 2) * 2;
    hist.set(k, (hist.get(k) || 0) + 1);
  }
  let best = null, c = 0;
  for (const [k, v] of hist) if (v > c) { c = v; best = k; }
  return best;
}

/* ---------- Attribution automatique des pistes ---------- */
export function autoAssign(song) {
  const melodic = song.tracks.filter((t) => !t.isDrum).sort((a, b) => b.noteCount - a.noteCount);
  const byPitch = [...melodic].sort((a, b) => b.avg - a.avg);
  // score « mélodie » : nom évocateur, famille d'instrument, monophonie, registre, quantité de notes
  const melScore = (t) => {
    const nm = `${t.name} ${t.family}`.toLowerCase();
    let s = 0;
    if (/melod|vocal|voice|voix|chant|lead|solo|sing|main|theme|tema/.test(nm)) s += 3;
    if (/pad|string|ensemble|choir|fx|bass|basse|drum|percu|chord|accomp|arp|rhythm|back/.test(nm)) s -= 2;
    const fam = Math.floor((t.program ?? 0) / 8); // familles GM
    if ([7, 8, 9, 10].includes(fam)) s += 1.2;     // cuivres, anches, flûtes, synthé lead
    const voiceLike = [52, 53, 54].includes(t.program) && (t.mono ?? 0) > 0.8; // « voice oohs » joue souvent le chant
    if (voiceLike) s += 2.5;
    else if ([4, 6, 11, 12].includes(fam)) s -= 1.5;    // basse, ensembles, pads, effets
    s += (t.mono ?? 0.5) * 2.5;
    s -= Math.abs((t.avg || 60) - 70) / 8;
    s += Math.min(1, t.noteCount / 150);
    if (t.noteCount < 12) s -= 3;
    return s;
  };
  const melody = song.tracks.find((t) => t.id === 'melody') || [...melodic].sort((a, b) => melScore(b) - melScore(a))[0] || byPitch[0];
  const bass = song.tracks.find((t) => t.id === 'bass') || [...melodic].reverse().find((t) => t.avg < 52 && t !== melody);
  const pool = ['koopa', 'spiketop', 'lakitu', 'drybones', 'cheep', 'boo', 'fireflower', 'oneup', 'mushroom'];
  let pi = 0;
  const enabledCount = { n: 0 };
  return song.tracks.map((t) => {
    const out = { ...t, transpose: 0, enabled: false, priority: 5, entity: 'goomba' };
    if (t.isDrum) {
      out.enabled = true; out.priority = 4; out.entity = 'pow';
      out.drumMap = song.engine === 'stems' ? { kick: 'pow', snare: 'blaster', hat: 'icicle' } : { kick: 'bobomb', snare: 'blaster', hat: 'thwomp' };
      return out;
    }
    if (t === melody) { out.enabled = true; out.priority = 1; out.entity = t.avg > 66 ? 'shellmet' : 'goomba'; return out; }
    if (t === bass) { out.enabled = true; out.priority = 2; out.entity = 'sledge'; return out; }
    out.entity = pool[pi++ % pool.length];
    out.priority = 3;
    out.enabled = enabledCount.n++ < 2 && t.noteCount > 4;
    return out;
  });
}

/* ---------- Démos (œuvres du domaine public) ---------- */
const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function parseSeq(str, bpm, track, vel = 0.8, offsetBeats = 0) {
  const beat = 60 / bpm;
  let pos = offsetBeats;
  const out = [];
  for (const tok of str.trim().split(/\s+/)) {
    const [p, d] = tok.split('/');
    const dur = parseFloat(d);
    if (p !== 'r') {
      for (const one of p.split('+')) {
        const m = one.match(/^([A-G])(#|b)?(-?\d)$/);
        const midi = 12 * (parseInt(m[3], 10) + 1) + NAMES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
        out.push({ t: pos * beat, d: dur * beat * 0.9, midi, vel, track });
      }
    }
    pos += dur;
  }
  return out;
}
const rep = (s, n) => Array(n).fill(s).join(' ');
const octBass = (note, lowOct, n) => rep(`${note}${lowOct}/.5 ${note}${lowOct + 1}/.5`, n);

function makeSong(title, bpm, parts) {
  const notes = [];
  const tracks = [];
  for (const p of parts) {
    const ns = parseSeq(p.seq, bpm, p.id, p.vel);
    notes.push(...ns);
    tracks.push({ id: p.id, name: p.name, family: p.family, isDrum: !!p.drum, program: 0, noteCount: ns.length, avg: ns.reduce((s, n) => s + n.midi, 0) / ns.length });
  }
  notes.sort((a, b) => a.t - b.t);
  return { title, notes, tracks, duration: notes.reduce((m, n) => Math.max(m, n.t + n.d), 0), bpm, exact: true, kind: 'demo' };
}

export const DEMOS = [
  {
    id: 'korobeiniki', title: 'Korobeïniki (chant traditionnel russe)', subtitle: 'Domaine public · 144 BPM',
    build: () => makeSong('Korobeïniki', 144, [
      { id: 'mel', name: 'Mélodie', family: 'Voix principale', seq:
        'E5/1 B4/.5 C5/.5 D5/1 C5/.5 B4/.5 A4/1 A4/.5 C5/.5 E5/1 D5/.5 C5/.5 B4/1.5 C5/.5 D5/1 E5/1 C5/1 A4/1 A4/2 ' +
        'r/.5 D5/1 F5/.5 A5/1 G5/.5 F5/.5 E5/1.5 C5/.5 E5/1 D5/.5 C5/.5 B4/1 B4/.5 C5/.5 D5/1 E5/1 C5/1 A4/1 A4/2' },
      { id: 'bass', name: 'Basse', family: 'Basse', vel: 0.7, seq:
        [octBass('E', 2, 4), octBass('A', 2, 4), octBass('E', 2, 4), octBass('A', 2, 4), octBass('D', 2, 4), octBass('C', 2, 4), octBass('E', 2, 4), octBass('A', 2, 4)].join(' ') },
      { id: 'drums', name: 'Batterie', family: 'Batterie', drum: true, vel: 0.6, seq: rep('C2/1 D2/1 C2/1 D2/1', 8) },
    ]),
  },
  {
    id: 'ode', title: 'Ode à la joie (Beethoven)', subtitle: 'Domaine public · 120 BPM',
    build: () => makeSong('Ode à la joie', 120, [
      { id: 'mel', name: 'Mélodie', family: 'Voix principale', seq:
        'E5/1 E5/1 F5/1 G5/1 G5/1 F5/1 E5/1 D5/1 C5/1 C5/1 D5/1 E5/1 E5/1.5 D5/.5 D5/2 ' +
        'E5/1 E5/1 F5/1 G5/1 G5/1 F5/1 E5/1 D5/1 C5/1 C5/1 D5/1 E5/1 D5/1.5 C5/.5 C5/2' },
      { id: 'bass', name: 'Basse', family: 'Basse', vel: 0.7, seq:
        'C3/2 G2/2 C3/2 G2/2 C3/2 G2/2 C3/2 G2/2 C3/2 G2/2 C3/2 G2/2 C3/2 G2/2 G2/2 C3/2' },
      { id: 'harm', name: 'Accords', family: 'Accompagnement', vel: 0.5, seq:
        'r/1 E4+G4/1 r/1 D4+G4/1 r/1 E4+G4/1 r/1 D4+G4/1 r/1 E4+G4/1 r/1 D4+G4/1 r/1 E4+G4/1 r/1 D4+G4/1 ' +
        'r/1 E4+G4/1 r/1 D4+G4/1 r/1 E4+G4/1 r/1 D4+G4/1 r/1 E4+G4/1 r/1 D4+G4/1 r/1 D4+F4/1 r/1 E4+G4/1' },
    ]),
  },
  {
    id: 'elise', title: 'Lettre à Élise (Beethoven)', subtitle: 'Domaine public · 140 BPM (croches)',
    build: () => makeSong('Lettre à Élise', 140, [
      { id: 'mel', name: 'Main droite', family: 'Piano', seq:
        'E5/.5 D#5/.5 E5/.5 D#5/.5 E5/.5 B4/.5 D5/.5 C5/.5 A4/1.5 C4/.5 E4/.5 A4/.5 B4/1.5 E4/.5 G#4/.5 B4/.5 C5/1.5 E4/.5 ' +
        'E5/.5 D#5/.5 E5/.5 D#5/.5 E5/.5 B4/.5 D5/.5 C5/.5 A4/1.5 C4/.5 E4/.5 A4/.5 B4/1.5 E4/.5 C5/.5 B4/.5 A4/3' },
      { id: 'bass', name: 'Main gauche', family: 'Basse', vel: 0.6, seq:
        'r/4 A2/.5 E3/.5 A3/.5 r/1.5 E2/.5 E3/.5 G#3/.5 r/1.5 A2/.5 E3/.5 A3/.5 r/1.5 ' +
        'r/4 A2/.5 E3/.5 A3/.5 r/1.5 E2/.5 E3/.5 G#3/.5 r/1.5 A2/3' },
    ]),
  },
];
