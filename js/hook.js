// « Mode refrain » : au lieu de transcrire le morceau original (trop chargé), on cherche des reprises
// jouées par un seul instrument (sonnerie, boîte à musique, 8-bit, piano…), qui exposent la mélodie.
// On transcrit la plus propre, on repère la phrase qui se répète (le refrain) et on ne garde qu'elle, épurée.
import { searchDeezer, searchItunes, fetchArrayBuffer } from './sources.js';
import { transcribeRaw } from './music.js';
import { detectRhythm, quantize, mergeTies, analyzeAudio } from './analyze.js';

const STYLES = [
  { key: 'ringtone', q: 'ringtone', re: /ringtone|sonnerie|marimba/i, label: 'sonnerie', clean: 10 },
  { key: 'musicbox', q: 'music box', re: /music ?box|boîte à musique|boite a musique|toy piano|celesta/i, label: 'boîte à musique', clean: 9 },
  { key: 'easypiano', q: 'easy piano', re: /easy piano|piano facile|simple piano|beginner/i, label: 'piano facile', clean: 9 },
  { key: 'lullaby', q: 'lullaby', re: /lullaby|berceuse|baby|sleep|bedtime/i, label: 'berceuse', clean: 9 },
  { key: '8bit', q: '8 bit', re: /8.?bit|chiptune|nes |16.?bit|retro game/i, label: '8-bit', clean: 8 },
  { key: 'chiptune', q: 'chiptune', re: /chiptune/i, label: '8-bit', clean: 8 },
  { key: 'kalimba', q: 'kalimba', re: /kalimba|harp|harpe|celesta|glockenspiel|xylophone/i, label: 'kalimba / harpe', clean: 8 },
  { key: 'flute', q: 'flute', re: /flute|flûte|ocarina|whistle|violin|violon/i, label: 'flûte / violon', clean: 7 },
  { key: 'piano', q: 'piano', re: /piano/i, label: 'piano', clean: 7 },
  { key: 'guitar', q: 'acoustic guitar', re: /guitar|guitare/i, label: 'guitare', clean: 5 },
  { key: 'karaoke', q: 'karaoke', re: /karaok|instrumental/i, label: 'karaoké', clean: 4 },
];

const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\b(feat|ft|with|from|version|remix|cover|edit)\b.*$/g, ' ')
  .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const coreWords = (title) => norm(title).split(' ').filter((w) => w.length > 1).slice(0, 5);

export async function findHookSources(meta) {
  const words = coreWords(meta.title);
  if (!words.length) return [];
  const core = words.join(' ');
  const queries = [...new Set(STYLES.map((s) => `${core} ${s.q}`))];
  const settle = (p) => p.then((v) => v, () => []);
  const lists = await Promise.all(queries.flatMap((q) => [settle(searchDeezer(q)), settle(searchItunes(q))]));
  const seen = new Set();
  const out = [];
  for (const r of lists.flat()) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    const t = norm(r.title);
    const tw = t.split(' ');
    const hits = words.filter((w) => tw.includes(w)).length;
    if (hits < words.length) continue;
    // le titre de la reprise doit commencer par le titre cherché (évite « City of Blinding Lights » pour « Blinding Lights »)
    const firstIdx = tw.indexOf(words[0]);
    if (firstIdx > 1) continue;
    const text = `${r.title} ${r.subtitle} ${r.artist}`;
    const style = STYLES.find((s) => s.re.test(text));
    if (!style) continue;
    const dupe = out.find((o) => o.artist === r.artist && norm(o.title) === t);
    if (dupe) continue;
    out.push({ ...r, style: style.key, styleLabel: style.label, clean: style.clean });
  }
  out.sort((a, b) => b.clean - a.clean);
  return out.slice(0, 14);
}

/* ---------- épuration ---------- */
// Ligne mélodique : à chaque attaque on choisit une note parmi les plus fortes, en favorisant les aiguës
// et les petits intervalles (programmation dynamique) : évite de sauter sur l'accompagnement.
function melodyLine(list) {
  const groups = [];
  for (const n of list) {
    const g = groups[groups.length - 1];
    if (g && n.t - g.t < 0.06) g.notes.push(n); else groups.push({ t: n.t, notes: [n] });
  }
  const opts = groups.map((g) => {
    const amp = Math.max(...g.notes.map((n) => n.vel));
    const c = g.notes.filter((n) => n.vel >= amp * 0.4 && n.midi >= 52).sort((x, y) => y.midi - x.midi).slice(0, 4);
    return c.map((n, rank) => ({ n: { ...n, t: g.t }, gain: (rank === 0 ? 1.2 : 0.4 - rank * 0.1) + n.vel }));
  }).filter((o) => o.length);
  if (!opts.length) return [];
  const jump = (a, b) => { const d = Math.abs(a - b); return d / 3 + (d > 7 ? (d - 7) * 0.6 : 0); };
  let prev = opts[0].map((o) => ({ s: o.gain, back: -1 }));
  const backs = [prev];
  for (let i = 1; i < opts.length; i++) {
    const cur = opts[i].map((o) => {
      let best = -Infinity, bi = 0;
      opts[i - 1].forEach((p, j) => { const v = prev[j].s - jump(p.n.midi, o.n.midi); if (v > best) { best = v; bi = j; } });
      return { s: best + o.gain, back: bi };
    });
    backs.push(cur);
    prev = cur;
  }
  let k = prev.reduce((bi, x, i) => (x.s > prev[bi].s ? i : bi), 0);
  const out = [];
  for (let i = opts.length - 1; i >= 0; i--) { out.push(opts[i][k].n); k = backs[i][k].back; }
  return out.reverse();
}

// Accord entre deux mélodies, indépendamment de la tonalité : trigrammes d'intervalles communs
function intervalTrigrams(mel) {
  const set = new Set();
  for (let i = 0; i + 3 < mel.length; i++) set.add(`${mel[i + 1].midi - mel[i].midi},${mel[i + 2].midi - mel[i + 1].midi},${mel[i + 3].midi - mel[i + 2].midi}`);
  return set;
}
function agreement(a, b) {
  const A = intervalTrigrams(a), B = intervalTrigrams(b);
  if (!A.size || !B.size) return 0;
  let c = 0;
  for (const x of A) if (B.has(x)) c++;
  return c / Math.min(A.size, B.size);
}

const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const NAMES = ['Do', 'Do#', 'Ré', 'Mib', 'Mi', 'Fa', 'Fa#', 'Sol', 'Lab', 'La', 'Sib', 'Si'];
function detectKey(notes) {
  const h = new Array(12).fill(0);
  for (const n of notes) h[n.midi % 12] += Math.max(0.1, n.d);
  let best = { score: -Infinity };
  for (let k = 0; k < 12; k++) for (const [prof, minor] of [[MAJOR, false], [MINOR, true]]) {
    let s = 0;
    for (let i = 0; i < 12; i++) s += h[(i + k) % 12] * prof[i];
    if (s > best.score) best = { score: s, root: k, minor };
  }
  const steps = best.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  return { ...best, scale: new Set(steps.map((x) => (x + best.root) % 12)), name: `${NAMES[best.root]} ${best.minor ? 'mineur' : 'majeur'}` };
}
function snapToKey(notes, key) {
  return notes.map((n, i) => {
    if (key.scale.has(n.midi % 12)) return n;
    const prev = notes[i - 1]?.midi ?? n.midi;
    const up = n.midi + 1, dn = n.midi - 1;
    const choice = key.scale.has(up % 12) && key.scale.has(dn % 12) ? (prev > n.midi ? up : dn) : key.scale.has(up % 12) ? up : dn;
    return { ...n, midi: choice };
  });
}
// ramène les notes isolées très éloignées (erreurs d'octave)
function tameOctaves(notes) {
  const sorted = notes.map((n) => n.midi).sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length / 2)] || 72;
  return notes.map((n) => {
    let m = n.midi;
    while (m - med > 12) m -= 12;
    while (med - m > 12) m += 12;
    return { ...n, midi: m };
  });
}

/* ---------- repérage du refrain (phrase qui se répète) ---------- */
// similarité de deux suites de notes (classes de hauteur), tolérante au placement rythmique
function seqSim(a, b) {
  if (!a.length || !b.length) return 0;
  const n = a.length, m = b.length;
  let prev = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const cur = [i];
    for (let j = 1; j <= m; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return 1 - prev[m] / Math.max(n, m);
}
function findHook(notes, rh) {
  const { grid, beats } = rh;
  const slotOf = (t) => { let lo = 0, hi = grid.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (grid[m] <= t) lo = m; else hi = m; } return t - grid[lo] < grid[hi] - t ? lo : hi; };
  const slots = new Map();
  for (const n of notes) slots.set(slotOf(n.t), n);
  const nBeats = beats.length - 1;
  let best = null;
  for (const W of [8, 4, 2]) {
    const wSlots = W * 16;
    for (let phase = 0; phase < 4; phase++) {
      const starts = [];
      for (let b = phase; b + W * 4 <= nBeats; b += 4) starts.push(b * 4);
      for (let i = 0; i < starts.length; i++) {
        const a = starts[i];
        const countA = [...Array(wSlots).keys()].filter((k) => slots.has(a + k)).length;
        if (countA < W * 2) continue;
        let bestSim = 0;
        for (let j = i + 1; j < starts.length; j++) {
          const b = starts[j];
          if (b < a + wSlots) continue;
          let match = 0, union = 0;
          for (let k = 0; k < wSlots; k++) {
            const x = slots.get(a + k), y = slots.get(b + k);
            // tolérance d'une double-croche
            const y2 = y || slots.get(b + k - 1) || slots.get(b + k + 1);
            if (x || y) union++;
            if (x && y2 && x.midi % 12 === y2.midi % 12) match++;
          }
          const slotSim = union ? match / union : 0;
          // même phrase jouée avec un rythme un peu différent : on compare aussi la suite des notes
          const seqA = [], seqB = [];
          for (let k = 0; k < wSlots; k++) { const x = slots.get(a + k), y = slots.get(b + k); if (x) seqA.push(x.midi % 12); if (y) seqB.push(y.midi % 12); }
          const variety = new Set(seqA).size >= 3 ? 1 : 0.6; // une note répétée n'est pas une mélodie
          bestSim = Math.max(bestSim, Math.max(slotSim, seqSim(seqA, seqB) * 0.92) * variety);
        }
        // score : répétition + densité, bonus aux phrases longues
        const score = bestSim * 1.0 + Math.min(1, countA / (W * 6)) * 0.35 + (W === 8 ? 0.2 : W === 4 ? 0.1 : -0.15);
        if (!best || score > best.score) best = { score, sim: bestSim, start: a, W };
      }
    }
    if (best && best.W >= 4 && best.sim > 0.45) break;
  }
  if (!best) {
    // pas assez de mesures : on garde tout
    return { notes, start: 0, end: rh.duration, sim: 0, bars: Math.max(1, Math.round(nBeats / 4)) };
  }
  const t0 = grid[best.start], t1 = grid[Math.min(grid.length - 1, best.start + best.W * 16)];
  return { notes: notes.filter((n) => n.t >= t0 - 0.02 && n.t < t1 - 0.02), start: t0, end: t1, sim: best.sim, bars: best.W };
}

export async function analyzeCandidate(c, onProgress) {
  onProgress?.(0.05, `Écoute de « ${c.title} » (${c.styleLabel})…`);
  const buf = await fetchArrayBuffer(c.url);
  const rh = await detectRhythm(buf);
  const raw = await transcribeRaw(buf, (p) => onProgress?.(0.1 + p * 0.8, `Transcription de la version ${c.styleLabel}…`), { minLen: 7 });
  if (globalThis.__keepRaw) globalThis.__lastRaw = { list: raw.list, rh: { bpm: rh.bpm, beats: rh.beats, grid: rh.grid, duration: rh.duration, period: rh.period } };
  let mel = melodyLine(raw.list.filter((n) => n.vel > 0.2));
  mel = tameOctaves(mel);
  const key = detectKey(mel);
  mel = snapToKey(mel, key);
  mel = mergeTies(quantize(mel, rh.grid), (60 / rh.bpm / 4) * 0.6);
  const hook = findHook(mel, rh);
  const quality = hook.sim * 0.7 + Math.min(1, hook.notes.length / (hook.bars * 5)) * 0.3;
  return { c, rh, key, hook, quality, mel };
}

export async function buildHookSong(meta, onProgress, { reps = 2, pick = null } = {}) {
  onProgress?.(0.02, 'Recherche de versions où la mélodie est jouée seule (sonnerie, boîte à musique, piano…)');
  const cands = meta.hookCandidates || await findHookSources(meta);
  if (!cands.length && !meta.url) return null;
  const order = pick ? [pick, ...cands.filter((x) => x.id !== pick.id)] : cands;
  const tries = pick ? 1 : Math.min(10, order.length);
  const results = [];
  for (let i = 0; i < tries; i++) {
    const c = order[i];
    try {
      const r = await analyzeCandidate(c, (p, l) => onProgress?.(0.05 + ((i + p) / tries) * 0.9, `${l} (version ${i + 1}/${tries})`));
      results.push(r);
      // refrain qui se répète à l'identique sur au moins 4 mesures : transcription fiable, on s'arrête
      if (r.hook.bars >= 4 && r.hook.sim >= 0.85) break;
    } catch (e) { console.warn('refrain', c.title, e); }
  }
  // vote entre versions : la mélodie que plusieurs reprises jouent pareil est la bonne
  for (const r of results) {
    const others = results.filter((o) => o !== r);
    r.consensus = others.length ? others.reduce((s, o) => s + agreement(r.mel, o.mel), 0) / others.length : 0;
    r.score = r.quality * 0.7 + r.consensus * 0.2 + (r.hook.bars >= 4 ? 0.05 : 0) + r.c.clean / 200;
  }
  results.sort((x, y) => y.score - x.score);
  let best = results[0];
  // filet de sécurité : aucune reprise fiable -> voix isolée du morceau original
  if (!pick && meta.url && (!best || best.quality < 0.7)) {
    try {
      const buf = await fetchArrayBuffer(meta.url);
      const an = await analyzeAudio(buf, meta.title, (p, l) => onProgress?.(0.5 + p * 0.45, `Aucune reprise fiable : ${l.charAt(0).toLowerCase()}${l.slice(1)}`), { separate: true });
      const period = 60 / an.bpm;
      const beats = [];
      for (let t = an.beatOffset % period; t <= an.duration + period; t += period) beats.push(t);
      const grid = [];
      for (let i = 0; i < beats.length - 1; i++) for (let k = 0; k < 4; k++) grid.push(beats[i] + (k * period) / 4);
      const mel = an.notes.filter((n) => n.track === 'melody');
      const hook = findHook(mel, { grid, beats, duration: an.duration });
      const quality = hook.sim * 0.7 + Math.min(1, hook.notes.length / (hook.bars * 5)) * 0.3;
      const c = { ...meta, styleLabel: 'voix du morceau original', clean: 0, id: meta.id || 'original' };
      const r = { c, rh: { bpm: an.bpm }, key: { name: an.key }, hook, quality, mel, score: quality * 0.7 };
      if (!best || quality > best.quality) best = r;
      if (!cands.some((x) => x.id === c.id)) cands.push(c);
    } catch (e) { console.warn('refrain original', e); }
  }
  if (!best) return null;
  const { hook, rh, key, c } = best;
  const len = hook.end - hook.start;
  const notes = [];
  for (let r = 0; r < reps; r++) {
    for (const n of hook.notes) notes.push({ t: n.t - hook.start + r * len, d: Math.min(n.d, len), midi: n.midi, vel: 0.9, track: 'melody' });
  }
  const bpm = Math.round(rh.bpm < 70 ? rh.bpm * 2 : rh.bpm);
  return {
    title: meta.title,
    notes,
    tracks: [{ id: 'melody', name: 'Refrain', family: `${hook.bars} mesures · d'après ${c.artist} (${c.styleLabel})`, isDrum: false, program: 0, noteCount: notes.length, avg: notes.reduce((s, n) => s + n.midi, 0) / (notes.length || 1) }],
    duration: len * reps,
    bpm,
    beatOffset: 0,
    key: key.name,
    exact: false,
    kind: 'audio',
    engine: 'hook',
    hook: { source: c, bars: hook.bars, sim: hook.sim, quality: best.quality, consensus: best.consensus, compared: results.length, from: hook.start, to: hook.end, reps },
    hookCandidates: cands,
  };
}

// Refrain d'une partition MIDI : repère la phrase de la mélodie qui se répète le mieux
export function hookFromMidi(song, melodyTrackId) {
  const bpm = song.bpm || 120;
  const period = 60 / bpm;
  const beats = [];
  for (let t = 0; t <= song.duration + period; t += period) beats.push(t);
  const grid = [];
  for (let i = 0; i < beats.length - 1; i++) for (let k = 0; k < 4; k++) grid.push(beats[i] + (k * period) / 4);
  const mel = song.notes.filter((n) => n.track === melodyTrackId).sort((a, b) => a.t - b.t);
  // une note par attaque (la plus aiguë) pour la comparaison
  const mono = [];
  for (const n of mel) { const p = mono[mono.length - 1]; if (p && n.t - p.t < 0.03) { if (n.midi > p.midi) mono[mono.length - 1] = n; } else mono.push(n); }
  const h = findHook(mono, { grid, beats, duration: song.duration });
  return { from: h.start, to: h.end, bars: h.bars, sim: h.sim };
}

// pour les tests
export const _internals = { melodyLine, tameOctaves, detectKey, snapToKey, findHook, agreement };
