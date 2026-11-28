// Transforme une liste de notes (en secondes) en niveau SMM2 :
// positions des blocs note + entités, choix de la méthode de défilement, statistiques.
import { LEVEL_ROWS, NOTE_ROW_MIN, NOTE_ROW_MAX, pxToTps, CUSTOM_SPEEDS } from './smm.js';

const SAME_ONSET = 0.03; // s : deux attaques plus proches sont considérées simultanées

/* ---------- Fonctions de position (temps <-> colonne) ---------- */
export function makeTimeline(segments, x0) {
  // segments: [{t0, t1, tps, methodId}] contigus, débutant à 0
  let x = x0;
  const segs = segments.map((s) => {
    const seg = { ...s, x0: x, x1: x + (s.t1 - s.t0) * s.tps };
    x = seg.x1;
    return seg;
  });
  const last = segs[segs.length - 1];
  return {
    segs,
    endX: x,
    posAt(t) {
      for (const s of segs) if (t <= s.t1) return s.x0 + (Math.max(t, s.t0) - s.t0) * s.tps;
      return last.x1 + (t - last.t1) * last.tps;
    },
    timeAt(xx) {
      for (const s of segs) if (xx <= s.x1) return s.t0 + (Math.max(xx, s.x0) - s.x0) / s.tps;
      return last.t1 + (xx - last.x1) / last.tps;
    },
  };
}

/* ---------- Préparation des notes ---------- */
export function prepareNotes(notes, tracks, settings) {
  const enabled = new Map(tracks.filter((t) => t.enabled).map((t) => [t.id, t]));
  const { start, end, tempo } = settings;
  const out = [];
  for (const n of notes) {
    const tr = enabled.get(n.track);
    if (!tr) continue;
    if (n.t < start - 1e-6 || n.t >= end) continue;
    out.push({ ...n, t: (n.t - start) / tempo, midi: n.midi + (tr.isDrum ? 0 : tr.transpose || 0) });
  }
  out.sort((a, b) => a.t - b.t || b.midi - a.midi);
  return { notes: out, duration: (end - start) / tempo };
}

function onsetTimes(notes) {
  const ts = [];
  for (const n of notes) if (!ts.length || n.t - ts[ts.length - 1] > SAME_ONSET) ts.push(n.t);
  return ts;
}

/* ---------- Autoscroll personnalisé : segments à vitesse variable ---------- */
function buildCustomSegments(notes, duration, usable, methods) {
  const speeds = CUSTOM_SPEEDS.map((id) => methods.find((m) => m.id === id)).map((m) => ({ id: m.id, tps: pxToTps(m.px) }));
  const WIN = 2;
  const nWin = Math.max(1, Math.ceil(duration / WIN));
  const onsets = onsetTimes(notes);
  const wins = [];
  for (let w = 0; w < nWin; w++) {
    const a = w * WIN, b = Math.min(duration, a + WIN);
    const inWin = onsets.filter((t) => t >= a && t < b);
    let minGap = Infinity;
    for (let i = 1; i < inWin.length; i++) minGap = Math.min(minGap, inWin[i] - inWin[i - 1]);
    const need = minGap === Infinity ? 0 : 1 / minGap; // blocs/s pour ≥ 1 bloc entre deux attaques
    let lvl = speeds.findIndex((s) => s.tps >= need * 0.95);
    if (lvl < 0) lvl = speeds.length - 1;
    if (!inWin.length) lvl = 0;
    wins.push({ t0: a, t1: b, lvl, density: inWin.length });
  }
  // fusion des fenêtres identiques
  let segs = [];
  for (const w of wins) {
    const p = segs[segs.length - 1];
    if (p && p.lvl === w.lvl) { p.t1 = w.t1; p.density += w.density; } else segs.push({ ...w });
  }
  // segments trop courts (< 3 s) : fusion avec le voisin le plus rapide
  const MIN = 3;
  let changed = true;
  while (changed && segs.length > 1) {
    changed = false;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (s.t1 - s.t0 >= MIN) continue;
      const nb = i === 0 ? 1 : i === segs.length - 1 ? i - 1 : (segs[i - 1].lvl >= segs[i + 1].lvl ? i - 1 : i + 1);
      const o = segs[nb];
      const merged = { t0: Math.min(s.t0, o.t0), t1: Math.max(s.t1, o.t1), lvl: Math.max(s.lvl, o.lvl), density: s.density + o.density };
      segs.splice(Math.min(i, nb), 2, merged);
      changed = true;
      break;
    }
  }
  // rétrogradation si trop long pour la largeur disponible
  const width = () => segs.reduce((acc, s) => acc + (s.t1 - s.t0) * speeds[s.lvl].tps, 0);
  let guard = 200;
  while (width() > usable && guard-- > 0) {
    const cands = segs.filter((s) => s.lvl > 0);
    if (!cands.length) break;
    cands.sort((a, b) => b.lvl - a.lvl || a.density / (a.t1 - a.t0) - b.density / (b.t1 - b.t0));
    cands[0].lvl--;
  }
  // refusion après rétrogradation
  const final = [];
  for (const s of segs) {
    const p = final[final.length - 1];
    if (p && p.lvl === s.lvl) p.t1 = s.t1; else final.push({ ...s });
  }
  return final.map((s) => ({ t0: s.t0, t1: s.t1, tps: speeds[s.lvl].tps, methodId: speeds[s.lvl].id }));
}

/* ---------- Placement vertical et horizontal ---------- */
function trackShift(trackNotes, entity, rowMax) {
  // choisit un décalage d'octave pour que le maximum de notes tienne dans la plage
  if (!trackNotes.length || entity.drum) return 0;
  let best = 0, bestFit = -1;
  for (let k = -4; k <= 4; k++) {
    let fit = 0;
    for (const n of trackNotes) {
      const y = n.midi + k * 12 - entity.base;
      if (y >= NOTE_ROW_MIN && y <= rowMax) fit++;
    }
    if (fit > bestFit || (fit === bestFit && Math.abs(k) < Math.abs(best))) { bestFit = fit; best = k; }
  }
  return best * 12;
}

const DRUM_KIND = (m) => (m === 35 || m === 36 ? 'kick' : [37, 38, 39, 40].includes(m) ? 'snare' : 'hat');

export function arrange(prepared, tracks, settings, cal, timeline) {
  const entities = Object.fromEntries(cal.entities.map((e) => [e.id, e]));
  const trackById = new Map(tracks.map((t) => [t.id, t]));
  const drumEntity = (tr, m) => {
    const kind = DRUM_KIND(m);
    const id = tr.drumMap?.[kind] || { kick: 'bobomb', snare: 'blaster', hat: 'thwomp' }[kind];
    return entities[id];
  };
  // avec nuages : bloc (y) + entité (y+1) + nuage (y+2) + place où l'entité atterrit (y+3)
  const ROW_MAX = settings.clouds ? LEVEL_ROWS - 4 : NOTE_ROW_MAX;
  // décalages d'octave par piste
  const shifts = new Map();
  for (const tr of tracks) {
    if (!tr.enabled || tr.isDrum) continue;
    const ent = entities[tr.entity];
    shifts.set(tr.id, trackShift(prepared.notes.filter((n) => n.track === tr.id), ent, ROW_MAX));
  }
  const maxX = settings.width - settings.endPad;
  const cols = new Map(); // x -> Map(row -> {kind:'b'|'e', ref})
  const placed = [];
  const dropped = { range: 0, collision: 0, limit: 0, cut: 0, duplicate: 0 };
  let folded = 0;
  let overflow = 0;

  // ordre de priorité : piste prioritaire, puis vélocité
  const ordered = prepared.notes.map((n, i) => ({ n, i, tr: trackById.get(n.track) }))
    .sort((a, b) => (a.tr.priority ?? 9) - (b.tr.priority ?? 9) || (b.n.vel ?? 0.7) - (a.n.vel ?? 0.7) || a.i - b.i);

  const counts = { enemy: 0, item: 0, gizmo: 0, block: 0 };
  for (const { n, tr } of ordered) {
    const x = Math.round(timeline.posAt(n.t));
    if (x > maxX) { dropped.cut++; continue; }
    let ent, y;
    if (tr.isDrum) {
      ent = drumEntity(tr, n.midi);
      const kindRow = { kick: 3, snare: 7, hat: 11 }[ent.drum] ?? 6;
      y = kindRow;
    } else {
      ent = entities[tr.entity];
      y = n.midi + (shifts.get(tr.id) || 0) - ent.base;
      if (y < NOTE_ROW_MIN || y > ROW_MAX) {
        if (!settings.fold) { dropped.range++; continue; }
        while (y < NOTE_ROW_MIN) y += 12;
        while (y > ROW_MAX) y -= 12;
        if (y < NOTE_ROW_MIN) { dropped.range++; continue; }
        folded++;
      }
    }
    if (settings.respectLimits && counts[ent.cat] >= cal.limits[ent.cat]) {
      // débordement : on bascule sur une entité de l'autre catégorie au registre le plus proche
      const other = ent.cat === 'enemy' ? 'item' : 'enemy';
      const alt = counts[other] < cal.limits[other] && cal.entities
        .filter((e) => e.cat === other && !e.drum === !ent.drum && (!ent.drum || e.drum === ent.drum))
        .sort((a, b) => Math.abs(a.base - ent.base) - Math.abs(b.base - ent.base))[0];
      if (!alt) { dropped.limit++; continue; }
      if (!tr.isDrum) {
        y += ent.base - alt.base;
        while (y < NOTE_ROW_MIN) y += 12;
        while (y > ROW_MAX) y -= 12;
      }
      ent = alt;
      overflow++;
    }
    if (settings.respectLimits && counts.block >= cal.limits.block) { dropped.limit++; continue; }
    let col = cols.get(x);
    if (!col) { col = new Map(); cols.set(x, col); }
    // même son déjà présent dans la colonne -> doublon
    if (col.get(y)?.kind === 'b' && col.get(y).ent === ent.id) { dropped.duplicate++; continue; }
    const blocked = (r) => col.has(r);
    const ok = (yy) => yy >= NOTE_ROW_MIN && yy <= ROW_MAX && !blocked(yy) && !blocked(yy + 1)
      && (!settings.clouds || (!blocked(yy + 2) && !blocked(yy + 3)))
      && col.get(yy + 2)?.kind !== 'b' && col.get(yy - 1)?.kind !== 'e';
    if (!ok(y)) {
      // les percussions peuvent monter/descendre librement (hauteur non significative)
      let alt = null;
      if (tr.isDrum) for (let d = 1; d < 8 && alt == null; d++) { if (ok(y + d)) alt = y + d; else if (ok(y - d)) alt = y - d; }
      else if (settings.fold) { if (ok(y + 12)) alt = y + 12; else if (ok(y - 12)) alt = y - 12; }
      if (alt == null) { dropped.collision++; continue; }
      y = alt;
    }
    col.set(y, { kind: 'b', ent: ent.id });
    col.set(y + 1, { kind: 'e', ent: ent.id });
    if (settings.clouds) { col.set(y + 2, { kind: 'c' }); col.set(y + 3, { kind: 'l' }); counts.block++; }
    counts[ent.cat]++;
    counts.block++;
    const pitch = tr.isDrum ? n.midi : ent.base + y;
    placed.push({ x, y, entity: ent.id, track: tr.id, midi: pitch, srcMidi: n.midi, t: n.t, tq: timeline.timeAt(x), drum: !!tr.isDrum, cloud: settings.clouds ? y + 2 : null });
  }
  placed.sort((a, b) => a.x - b.x || a.y - b.y);

  let errSum = 0, errMax = 0;
  for (const p of placed) { const e = Math.abs(p.tq - p.t) * 1000; errSum += e * e; errMax = Math.max(errMax, e); }
  const total = prepared.notes.length;
  const lost = dropped.range + dropped.collision + dropped.limit + dropped.cut;
  return {
    notes: placed,
    counts,
    dropped,
    folded,
    overflow,
    total,
    lostFrac: total ? lost / total : 0,
    errRms: placed.length ? Math.sqrt(errSum / placed.length) : 0,
    errMax,
    shifts: Object.fromEntries(shifts),
  };
}

/* ---------- Choix de la méthode ---------- */
function scoreResult(res, method, needWidth, settings) {
  const cutFrac = res.total ? res.dropped.cut / res.total : 0;
  const otherLost = res.total ? (res.dropped.collision + res.dropped.limit + res.dropped.duplicate) / res.total : 0;
  let s = res.errRms + 900 * cutFrac + 400 * otherLost;
  if (method.kind === 'player') s += 18;           // dépend de la régularité du joueur
  if (method.kind === 'locked') s += 8;            // montage plus long à construire
  if (method.kind === 'autoscroll-custom') s += 6; // plus de réglages
  if (needWidth > settings.width) s += 5;
  return s;
}

export function buildLevel(rawNotes, tracks, settings, cal) {
  const prepared = prepareNotes(rawNotes, tracks, settings);
  const usable = settings.width - settings.x0 - settings.endPad;
  const candidates = [];
  const methods = cal.methods;
  const tryMethod = (method, segments) => {
    const tl = makeTimeline(segments, settings.x0);
    const res = arrange(prepared, tracks, settings, cal, tl);
    const needWidth = Math.ceil(tl.endX + settings.endPad);
    const score = scoreResult(res, method, needWidth, settings);
    candidates.push({ method, segments: tl.segs, timeline: tl, res, needWidth, score });
  };
  for (const m of methods) {
    if (m.kind === 'autoscroll-custom') {
      const segs = buildCustomSegments(prepared.notes, prepared.duration, usable, methods);
      if (segs.length > 1) tryMethod(m, segs);
    } else {
      tryMethod(m, [{ t0: 0, t1: Math.max(prepared.duration, 0.01), tps: pxToTps(m.px), methodId: m.id }]);
    }
  }
  if (settings.methodId === 'custom-speed') {
    const m = { id: 'custom-speed', kind: 'locked', name: 'Vitesse libre', px: settings.customTps * 16 / 60, setting: 'Montage personnalisé',
      steps: [`Ton montage doit faire avancer la caméra à ${settings.customTps.toFixed(2)} blocs/s (${(settings.customTps * 16 / 60).toFixed(3)} px/frame).`] };
    tryMethod(m, [{ t0: 0, t1: Math.max(prepared.duration, 0.01), tps: settings.customTps, methodId: m.id }]);
  }
  candidates.sort((a, b) => a.score - b.score);
  const best = candidates[0];
  const chosen = settings.methodId === 'auto' ? best : (candidates.find((c) => c.method.id === settings.methodId) || best);
  const travel = chosen.timeline.timeAt(settings.width) + 5;
  const timer = Math.min(500, Math.max(10, Math.ceil(travel / 10) * 10 + 10));
  return {
    prepared,
    chosen,
    best,
    candidates,
    width: Math.min(settings.width, Math.max(settings.x0 + 10, chosen.needWidth)),
    rows: LEVEL_ROWS,
    timer,
    timerTooShort: travel > 500,
  };
}
