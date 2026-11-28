import { STYLES, THEMES, MIN_WIDTH, MAX_WIDTH, VIEW_COLS, NIGHT_GENERIC_WARN, pxToTps, noteName, noteNameEn,
  loadCalibration, saveCalibration, resetCalibration } from './smm.js';
import { searchAll, searchMidi, searchLibrary, detectLink, resolveLink, fetchArrayBuffer } from './sources.js';
import { parseMidi, transcribeAudio, autoAssign, DEMOS } from './music.js';
import { analyzeAudio } from './analyze.js';
import { buildHookSong, hookFromMidi } from './hook.js';
import { buildLevel } from './arranger.js';
import { LevelView } from './renderer.js';
import { Player, playEntityNote, audioCtx } from './audio.js';
import { iconURL, loadCustomSprites, onSpritesChange, SPRITE_IDS } from './sprites.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtT = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const state = {
  cal: loadCalibration(),
  song: null,
  tracks: [],
  settings: {
    style: 'smw', theme: 'ground', night: false, width: 240, start: 0, end: 30, tempo: 1,
    methodId: 'auto', customTps: 4, x0: 27, endPad: 6, respectLimits: true, fold: true, clouds: true, engine: 'hook',
  },
  result: null,
  listen: 'level',
  beat: { enabled: false, pattern: 'pop', bpm: 120 },
};

const view = new LevelView($('#level'), $('#mini'));
const player = new Player();
let originalAudio = null;

/* =================== Recherche =================== */
const qInput = $('#q');
const resultsEl = $('#results');
let searchCtl = null;
let searchTimer = null;
let activeIdx = -1;
let currentItems = [];

qInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  const v = qInput.value.trim();
  if (v.length < 2) { resultsEl.hidden = true; return; }
  searchTimer = setTimeout(() => runSearch(v), detectLink(v) ? 50 : 320);
});
qInput.addEventListener('keydown', (e) => {
  const items = [...resultsEl.querySelectorAll('.res-item')];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!items.length) return;
    activeIdx = (activeIdx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items.forEach((el, i) => el.classList.toggle('active', i === activeIdx));
    items[activeIdx].scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (activeIdx >= 0 && items[activeIdx]) items[activeIdx].click();
    else if (qInput.value.trim().length >= 2) { clearTimeout(searchTimer); runSearch(qInput.value.trim()); }
  } else if (e.key === 'Escape') { resultsEl.hidden = true; }
});
qInput.addEventListener('focus', () => { if (resultsEl.innerHTML && qInput.value.trim().length >= 2) resultsEl.hidden = false; });
document.addEventListener('click', (e) => { if (!$('#search').contains(e.target)) resultsEl.hidden = true; });

async function runSearch(text) {
  searchCtl?.abort();
  searchCtl = new AbortController();
  const signal = searchCtl.signal;
  activeIdx = -1;
  resultsEl.hidden = false;
  resultsEl.innerHTML = '<div class="skel"></div><div class="skel"></div><div class="skel"></div>';
  let query = text;
  let info = '';
  let direct = null;
  const link = detectLink(text);
  try {
    if (link?.provider === 'MIDI') {
      resultsEl.hidden = true;
      return loadItem({ kind: 'midi', title: decodeURIComponent(link.url.split('/').pop()), url: link.url, source: 'Lien' });
    }
    if (link) {
      const r = await resolveLink(link);
      query = r.query;
      direct = r.direct;
      info = `Lien ${esc(link.provider)} détecté : <b>${esc(r.label)}</b>. Choisis la meilleure source ci-dessous.`;
    }
  } catch {
    resultsEl.innerHTML = `<div class="res-empty">Impossible de lire ce lien ${esc(link.provider)}. Tape plutôt le titre et l’artiste.</div>`;
    return;
  }
  // Pour la partition MIDI, une recherche plus courte (titre seul) trouve mieux
  const { midi, audio } = await searchAll(query, signal).catch(() => ({ midi: [], audio: [] }));
  if (signal.aborted) return;
  let midiList = midi;
  if (link && !midiList.length) {
    const short = query.split(/[-–(]/)[0].trim().split(' ').slice(-3).join(' ');
    midiList = await searchMidi(short, signal).catch(() => []);
  }
  if (direct && !audio.some((a) => a.id === direct.id)) audio.unshift(direct);
  renderResults(midiList, audio, info);
}

function renderResults(midi, audio, info) {
  currentItems = [...midi, ...audio];
  if (!currentItems.length) {
    resultsEl.innerHTML = `${info ? `<div class="res-info">${info}</div>` : ''}<div class="res-empty">Aucun résultat. Essaie avec le titre + l’artiste, ou le nom du jeu.</div>`;
    return;
  }
  const item = (r, i) => `
    <button class="res-item" data-i="${i}" type="button">
      ${r.cover ? `<img src="${esc(r.cover)}" alt="" loading="lazy">` : `<span class="ph">${r.kind === 'midi' ? '🎼' : '🎧'}</span>`}
      <span class="mid"><div class="t">${esc(r.title)}</div><div class="s">${esc(r.subtitle)}</div></span>
      <span class="src">${esc(r.source)}</span>
    </button>`;
  resultsEl.innerHTML = `
    ${info ? `<div class="res-info">${info}</div>` : ''}
    ${midi.length ? `<div class="res-section"><h4>Partitions MIDI <span class="tag exact">notes exactes · morceau complet</span></h4>${midi.map((r, i) => item(r, i)).join('')}</div>` : ''}
    ${audio.length ? `<div class="res-section"><h4>Titres <span class="tag ai">analyse IA · extrait 30 s</span></h4>${audio.map((r, i) => item(r, i + midi.length)).join('')}</div>` : ''}`;
  resultsEl.querySelectorAll('.res-item').forEach((el) => el.addEventListener('click', () => {
    resultsEl.hidden = true;
    loadItem(currentItems[+el.dataset.i]);
  }));
}

/* =================== Chargement d'une source =================== */
function progress(p, label) {
  const el = $('#progress');
  if (p == null) { el.hidden = true; return; }
  el.hidden = false;
  $('#progressBar').style.width = `${Math.round(p * 100)}%`;
  if (label) $('#progressLabel').textContent = label;
}

function toast(msg, err = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `toast${err ? ' err' : ''}`;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, 5200);
}

async function loadItem(item) {
  stopAll();
  try {
    let song;
    if (item.kind === 'demo') {
      song = item.build();
    } else if (item.kind === 'midi') {
      progress(0.3, 'Téléchargement de la partition MIDI…');
      const buf = item.buffer || await fetchArrayBuffer(item.url);
      progress(0.8, 'Lecture des pistes…');
      song = await parseMidi(buf, item.title);
    } else {
      progress(0.02, 'Téléchargement de l’extrait audio…');
      const buf = item._buf || item.buffer || await fetchArrayBuffer(item.url);
      item._buf = buf;
      // 1) une partition MIDI du même artiste + titre existe ? c'est exact : on la prend
      if (!item.buffer && !item._skipMidi) {
        progress(0.02, 'Recherche d’une partition MIDI exacte…');
        const exact = await findExactMidi(item);
        if (exact) {
          const mb = await fetchArrayBuffer(exact.url);
          song = await parseMidi(mb, item.title);
          song.meta = { ...exact, cover: item.cover, title: item.title, fromAudio: item };
          setSong(song);
          progress(null);
          toast(`Partition MIDI trouvée (« ${exact.title} ») : notes exactes utilisées.`);
          const box = $('#midiSuggest');
          box.innerHTML = '<span>🎼 Partition exacte utilisée.</span><button class="ghost" type="button">Analyser l’audio à la place</button>';
          box.hidden = false;
          box.querySelector('button').onclick = () => { box.hidden = true; loadItem({ ...item, _skipMidi: true }); };
          return;
        }
      }
      if (state.settings.engine === 'hook' && !item.buffer) {
        song = await buildHookSong(item, (p, l) => progress(p, l), { pick: item._pick || null });
        if (!song) toast('Aucune reprise exploitable trouvée pour ce titre : analyse du morceau original à la place.');
      }
      song ||= state.settings.engine === 'raw'
        ? await transcribeAudio(buf, item.title, (p, l) => progress(p, l))
        : await analyzeAudio(buf, item.title, (p, l) => progress(p, l), { separate: state.settings.engine !== 'smart' });
      if (!song.notes.length) throw new Error('Aucune note détectée dans cet extrait.');
    }
    song.meta = item;
    setSong(song);
    progress(null);
    if (item.kind === 'audio' && !item.buffer) suggestMidi(item);
  } catch (e) {
    console.error(e);
    progress(null);
    toast(`Échec du chargement : ${e.message || e}`, true);
  }
}

const normT = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\b(feat|ft)\b.*$/, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
async function findExactMidi(item) {
  if (!item.artist) return null;
  const title = normT(item.title);
  const artistFull = normT(item.artist.split(/,|&| x | feat/i)[0]);
  const artist = [...artistFull.split(' ').filter((w) => w.length > 2 && w !== 'the'), artistFull.replace(/ /g, '')].filter(Boolean);
  if (!title || !artist.length) return null;
  const tw = title.split(' ').filter((w) => w.length > 1);
  const [lib, bit] = await Promise.all([searchLibrary(`${item.artist} ${title}`, 12).catch(() => []), searchMidi(`${artistFull} ${title}`).catch(() => [])]);
  return [...lib, ...bit].find((r) => {
    const n = normT(r.title).replace(/\bmid\b/g, '');
    const compact = n.replace(/ /g, '');
    return tw.every((w) => n.includes(w)) && artist.some((a) => n.includes(a) || compact.includes(a));
  }) || null;
}

async function suggestMidi(item) {
  const box = $('#midiSuggest');
  box.hidden = true;
  const words = item.title.toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').split(/[^a-z0-9àâçéèêëîïôûùüÿñ']+/).filter((w) => w.length > 2);
  if (!words.length) return;
  const res = await searchMidi(item.title.replace(/\(.*?\)/g, ''), undefined).catch(() => []);
  const match = res.find((r) => { const n = r.title.toLowerCase(); return words.filter((w) => n.includes(w)).length >= Math.min(2, words.length); });
  if (!match || state.song?.meta !== item) return;
  box.innerHTML = `<span>🎼 Partition MIDI trouvée : <b>${esc(match.title)}</b> — plus précise et complète.</span><button class="primary" type="button">Utiliser</button>`;
  box.hidden = false;
  box.querySelector('button').onclick = () => { box.hidden = true; loadItem(match); };
}

function setSong(song) {
  state.song = song;
  state.tracks = autoAssign(song);
  guide.screen = 0; guide.done.clear();
  state.beat.bpm = song.bpm || 120;
  state.beat.enabled = !song.tracks.some((t) => t.isDrum);
  if (song.engine === 'hook') state.beat.pattern = 'simple';
  syncBeat();
  const s = state.settings;
  s.start = 0;
  s.end = Math.ceil(song.duration * 10) / 10;
  s.tempo = 1;
  // propose une fin raisonnable pour les longs morceaux
  if (song.duration > 75) s.end = Math.min(song.duration, 60);
  document.body.classList.add('has-song');
  $('#workspace').hidden = false;
  const meta = song.meta || {};
  $('#songTitle').textContent = song.title;
  $('#songCover').hidden = !meta.cover;
  if (meta.cover) $('#songCover').src = meta.cover;
  const mode = $('#songMode');
  mode.textContent = song.exact ? (song.kind === 'demo' ? 'Démo · notes exactes' : 'MIDI · notes exactes') : (song.engine === 'hook' ? `Refrain épuré${song.key ? ` · ${song.key}` : ''}` : song.engine === 'stems' ? `Voix séparée · IA${song.key ? ` · ${song.key}` : ''}` : song.engine === 'essentia' ? `Analyse IA${song.key ? ` · ${song.key}` : ''}` : 'Transcription IA brute');
  mode.className = `badge ${song.exact ? 'exact' : 'ai'}`;
  $('#songSub').textContent = [meta.source, song.bpm ? `≈ ${song.bpm} BPM` : null, `${fmtT(song.duration)}`, `${song.notes.length} notes`].filter(Boolean).join(' · ');
  if (song.kind !== 'audio') $('#midiSuggest').hidden = true;
  renderHookBar(song);
  syncControls();
  renderTracks();
  rebuild();
  view.scrollTo(0, false);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  setTimeout(hideCoach, 7000);
}

/* =================== Réglages =================== */
function buildStaticControls() {
  $('#styleSeg').innerHTML = STYLES.map((st) => `<button type="button" data-v="${st.id}" title="${esc(st.name)}">${esc(st.short)}</button>`).join('');
  $('#styleSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; state.settings.style = b.dataset.v; syncControls(); rebuild(); });
  $('#themeGrid').innerHTML = THEMES.map((t) => `<button type="button" class="theme" data-v="${t.id}" title="${esc(t.name)}"
      style="background:linear-gradient(${t.sky[0]},${t.sky[1]});--g:${t.ground[0]}">${t.warn ? '<i class="warn-dot"></i>' : ''}</button>`).join('');
  $('#themeGrid').addEventListener('click', (e) => { const b = e.target.closest('.theme'); if (!b) return; state.settings.theme = b.dataset.v; syncControls(); rebuild(); });
  $('#night').addEventListener('change', (e) => { state.settings.night = e.target.checked; rebuild(); });

  const m = $('#method');
  m.innerHTML = `<option value="auto">✨ Automatique (recommandé)</option>
    <optgroup label="Autoscroll">${state.cal.methods.filter((x) => x.kind.startsWith('autoscroll')).map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</optgroup>
    <optgroup label="Sans autoscroll">${state.cal.methods.filter((x) => !x.kind.startsWith('autoscroll')).map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</optgroup>
    <option value="custom-speed">Vitesse libre…</option>`;
  m.addEventListener('change', () => { state.settings.methodId = m.value; $('#customSpeedWrap').hidden = m.value !== 'custom-speed'; rebuild(); });
  $('#customSpeed').addEventListener('input', (e) => { state.settings.customTps = Math.max(0.5, +e.target.value || 4); debounceRebuild(); });

  const bindRange = (id, key, fmt) => {
    const el = $(`#${id}`);
    el.addEventListener('input', () => {
      let v = +el.value;
      const s = state.settings;
      if (key === 'start' && v > s.end - 1) v = s.end - 1;
      if (key === 'end' && v < s.start + 1) v = s.start + 1;
      s[key] = v;
      el.value = v;
      $(`#${id}Out`).textContent = fmt(v);
      updateDual();
      debounceRebuild();
    });
  };
  bindRange('width', 'width', (v) => `${v} blocs`);
  bindRange('start', 'start', (v) => fmtT(v));
  bindRange('end', 'end', (v) => fmtT(v));
  bindRange('tempo', 'tempo', (v) => `${Math.round(v * 100)} %`);
  bindRange('x0', 'x0', (v) => `X ${v}`);
  $('#respectLimits').addEventListener('change', (e) => { state.settings.respectLimits = e.target.checked; rebuild(); });
  $('#fold').addEventListener('change', (e) => { state.settings.fold = e.target.checked; rebuild(); });
  $('#clouds').addEventListener('change', (e) => { state.settings.clouds = e.target.checked; rebuild(); });
  $('#engine').addEventListener('change', (e) => {
    state.settings.engine = e.target.value;
    if (state.song?.kind === 'audio' && state.song.meta) { state.song.meta._pick = null; loadItem(state.song.meta); }
  });
  $('#grid').addEventListener('change', (e) => { view.showGrid = e.target.checked; view.draw(); });
  $('#width').min = MIN_WIDTH; $('#width').max = MAX_WIDTH;
}

function syncControls() {
  const s = state.settings;
  document.querySelectorAll('#styleSeg button').forEach((b) => b.classList.toggle('on', b.dataset.v === s.style));
  document.querySelectorAll('#themeGrid .theme').forEach((b) => b.classList.toggle('on', b.dataset.v === s.theme));
  $('#themeName').textContent = THEMES.find((t) => t.id === s.theme).name;
  $('#night').checked = s.night;
  const dur = state.song?.duration || 30;
  for (const id of ['start', 'end']) { $(`#${id}`).max = Math.ceil(dur * 10) / 10; }
  $('#width').value = s.width; $('#widthOut').textContent = `${s.width} blocs`;
  $('#start').value = s.start; $('#startOut').textContent = fmtT(s.start);
  $('#end').value = s.end; $('#endOut').textContent = fmtT(s.end);
  $('#tempo').value = s.tempo; $('#tempoOut').textContent = `${Math.round(s.tempo * 100)} %`;
  $('#x0').value = s.x0; $('#x0Out').textContent = `X ${s.x0}`;
  $('#method').value = s.methodId;
  updateDual();
}

function updateDual() {
  const s = state.settings;
  const max = +$('#end').max || 1;
  $('#dualFill').style.left = `${(s.start / max) * 100}%`;
  $('#dualFill').style.right = `${100 - (s.end / max) * 100}%`;
  $('#rangeOut').textContent = fmtT((s.end - s.start) / s.tempo);
}

function entityOptions(selected) {
  const ents = state.cal.entities.filter((e) => !e.drum);
  const grp = (cat, label) => `<optgroup label="${label}">${ents.filter((e) => e.cat === cat).map((e) =>
    `<option value="${e.id}" ${e.id === selected ? 'selected' : ''}>${esc(e.name)} — ${esc(e.sound)}</option>`).join('')}</optgroup>`;
  return grp('enemy', 'Ennemis') + grp('item', 'Objets');
}

function renderTracks() {
  const ents = Object.fromEntries(state.cal.entities.map((e) => [e.id, e]));
  $('#tracks').innerHTML = state.tracks.map((t, i) => `
    <div class="track ${t.enabled ? '' : 'off'}" data-i="${i}">
      <div class="track-top">
        <label class="switch small"><input type="checkbox" class="t-on" ${t.enabled ? 'checked' : ''}><span></span></label>
        <div class="nm"><b>${esc(t.name)}</b><small>${esc(t.family)} · ${t.noteCount} notes${t.isDrum ? '' : ` · moy. ${noteName(Math.round(t.avg))}`}</small></div>
        <button class="mini-play" type="button" title="Écouter cet instrument" aria-label="Écouter cet instrument">▶</button>
      </div>
      ${t.isDrum
        ? `<div class="drum-map">${[['kick', 'Grosse caisse'], ['snare', 'Caisse claire'], ['hat', 'Cymbales']].map(([k, l]) => `<span><img class="ico" src="${iconURL(t.drumMap[k])}" alt="">${l} : ${esc(ents[t.drumMap[k]].name)}</span>`).join('')}</div>`
        : `<div class="track-row">
            <img class="ico" src="${iconURL(t.isDrum ? 'bobomb' : t.entity)}" alt="">
            <select class="t-ent">${entityOptions(t.entity)}</select>
            <div class="tp" title="Transposition (demi-tons)"><button type="button" class="t-dn">−</button><span>${t.transpose > 0 ? '+' : ''}${t.transpose}</span><button type="button" class="t-up">+</button></div>
          </div>`}
    </div>`).join('');
  $('#tracks').querySelectorAll('.track').forEach((el) => {
    const t = state.tracks[+el.dataset.i];
    el.querySelector('.t-on').addEventListener('change', (e) => { t.enabled = e.target.checked; renderTracks(); rebuild(); });
    el.querySelector('.mini-play').addEventListener('click', () => previewTrack(t));
    el.querySelector('.t-ent')?.addEventListener('change', (e) => {
      t.entity = e.target.value; renderTracks(); rebuild();
      const ent = state.cal.entities.find((x) => x.id === t.entity);
      playEntityNote(ent, Math.round(t.avg) || 60);
    });
    el.querySelector('.t-dn')?.addEventListener('click', () => { t.transpose -= (t.transpose <= -12 ? 0 : 1); renderTracks(); rebuild(); });
    el.querySelector('.t-up')?.addEventListener('click', () => { t.transpose += (t.transpose >= 12 ? 0 : 1); renderTracks(); rebuild(); });
  });
}

function previewTrack(t) {
  if (!state.result) return;
  const ents = Object.fromEntries(state.cal.entities.map((e) => [e.id, e]));
  const ns = state.result.chosen.res.notes.filter((n) => n.track === t.id).slice(0, 12);
  if (!ns.length) { toast('Cet instrument n’a aucune note placée (active-le d’abord).'); return; }
  const c = audioCtx();
  const t0 = ns[0].tq;
  ns.forEach((n) => playEntityNote(ents[n.entity], n.midi, c.currentTime + 0.05 + (n.tq - t0)));
}

/* ---------- Beat automatique (POW, stalactites, Lance-Bill) ---------- */
const BEAT_TRACK = { id: 'beat', name: 'Beat auto', family: 'Percussions', isDrum: true, enabled: true, priority: 6, transpose: 0,
  drumMap: { kick: 'pow', snare: 'blaster', hat: 'icicle' } };
const PATTERNS = { // pas de double-croche sur une mesure de 16
  simple: { kick: [0, 8], snare: [4, 12], hat: [] },
  pop: { kick: [0, 8, 10], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14] },
  disco: { kick: [0, 4, 8, 12], snare: [4, 12], hat: [2, 6, 10, 14] },
  half: { kick: [0], snare: [8], hat: [0, 4, 8, 12] },
  kick: { kick: [0, 4, 8, 12], snare: [], hat: [] },
};
function beatNotes() {
  const b = state.beat;
  if (!b.enabled || !state.song) return { notes: [], track: null };
  const step = 60 / b.bpm / 4;
  const first = state.song.beatOffset ?? state.song.notes.reduce((m, n) => Math.min(m, n.t), Infinity);
  let t0 = Number.isFinite(first) ? first : 0;
  while (t0 - 16 * step >= 0) t0 -= 16 * step; // remonte au début du morceau, en mesures entières
  const pat = PATTERNS[b.pattern];
  const notes = [];
  const end = state.song.duration;
  for (let bar = 0; t0 + bar * 16 * step < end; bar++) {
    for (const [kind, midi] of [['kick', 36], ['snare', 38], ['hat', 42]]) {
      for (const st of pat[kind]) {
        const t = t0 + (bar * 16 + st) * step;
        if (t < end) notes.push({ t, d: step, midi, vel: kind === 'hat' ? 0.5 : 0.8, track: 'beat' });
      }
    }
  }
  return { notes, track: { ...BEAT_TRACK, noteCount: notes.length, avg: 40 } };
}
function syncBeat() {
  const b = state.beat;
  $('#beatOn').checked = b.enabled;
  $('#beatCard').classList.toggle('off', !b.enabled);
  $('#beatPattern').value = b.pattern;
  $('#beatBpm').value = b.bpm;
}
$('#beatOn').addEventListener('change', (e) => { state.beat.enabled = e.target.checked; syncBeat(); rebuild(); });
$('#beatPattern').addEventListener('change', (e) => { state.beat.pattern = e.target.value; rebuild(); });
$('#beatBpm').addEventListener('input', (e) => { const v = +e.target.value; if (v >= 40 && v <= 240) { state.beat.bpm = v; debounceRebuild(); } });

function renderHookBar(song) {
  const bar = $('#hookBar');
  if (song.kind === 'midi' && song.duration > 40) {
    const mel = state.tracks.find((t) => t.priority === 1);
    bar.innerHTML = `<span>🎯 Partition complète (${fmtT(song.duration)}).</span>
      <button class="primary" type="button" id="midiHook">Ne garder que le refrain</button>
      <span class="hint" style="margin:0">Repère la phrase de la mélodie qui revient le plus et la joue 2 fois.</span>`;
    bar.hidden = !mel;
    $('#midiHook')?.addEventListener('click', () => {
      const h = hookFromMidi(song, mel.id);
      if (!h || h.to - h.from < 2) { toast('Pas de refrain clair dans cette partition.'); return; }
      const len = h.to - h.from;
      const notes = [];
      for (let r = 0; r < 2; r++) for (const n of song.notes) if (n.t >= h.from - 0.01 && n.t < h.to - 0.01) notes.push({ ...n, t: n.t - h.from + r * len });
      const sub = { ...song, notes, duration: len * 2, title: song.title, kind: 'midi-hook', refrainOf: song,
        tracks: song.tracks.map((t) => ({ ...t, noteCount: notes.filter((n) => n.track === t.id).length })).filter((t) => t.noteCount) };
      setSong(sub);
      toast(`Refrain : ${h.bars} mesures (de ${fmtT(h.from)} à ${fmtT(h.to)}), répétées 2 fois.`);
    });
    return;
  }
  if (song.kind === 'midi-hook') {
    bar.innerHTML = `<span>🎯 Refrain seul.</span><button class="ghost" type="button" id="midiFull">Revenir à la partition complète</button>`;
    bar.hidden = false;
    $('#midiFull').addEventListener('click', () => setSong(song.refrainOf));
    return;
  }
  if (song.engine !== 'hook') { bar.hidden = true; return; }
  const cur = song.hook.source;
  bar.innerHTML = `<span>🎯 Refrain tiré de :</span>
    <select id="hookSrc">${song.hookCandidates.map((c) => `<option value="${esc(c.id)}" ${c.id === cur.id ? 'selected' : ''}>${esc(c.styleLabel)} — ${esc(c.title)} · ${esc(c.artist)}</option>`).join('')}</select>
    <span class="hint" style="margin:0">Fiabilité du repérage : ${Math.round(song.hook.quality * 100)} %</span>`;
  bar.hidden = false;
  $('#hookSrc').addEventListener('change', (e) => {
    const meta = song.meta;
    meta.hookCandidates = song.hookCandidates;
    meta._pick = song.hookCandidates.find((c) => c.id === e.target.value);
    loadItem(meta);
  });
}

let rebuildTimer = null;
function debounceRebuild() { clearTimeout(rebuildTimer); rebuildTimer = setTimeout(rebuild, 120); }

/* =================== Construction du niveau =================== */
function rebuild() {
  if (!state.song) return;
  const wasPlaying = player.playing;
  const pos = player.position;
  stopAll(false);
  const s = state.settings;
  const beat = beatNotes();
  const allTracks = beat.track ? [...state.tracks, beat.track] : state.tracks;
  const r = buildLevel(beat.notes.length ? [...state.song.notes, ...beat.notes] : state.song.notes, allTracks, s, state.cal);
  state.result = r;
  const c = r.chosen;
  const ents = Object.fromEntries(state.cal.entities.map((e) => [e.id, e]));
  view.setLevel({
    width: s.width,
    x0: s.x0,
    notes: c.res.notes,
    entities: ents,
    method: c.method,
    segments: c.method.kind === 'autoscroll-custom' ? c.segments : null,
    look: { style: STYLES.find((x) => x.id === s.style), theme: THEMES.find((x) => x.id === s.theme), night: s.night },
  });
  player.load(c.res.notes.map((n) => ({ time: n.tq, entity: ents[n.entity], midi: n.midi, vel: 0.8, note: n })).sort((a, b) => a.time - b.time), r.prepared.duration);
  $('#tTotal').textContent = fmtT(r.prepared.duration);
  $('#durHint').textContent = `Extrait utilisé : ${fmtT(s.end - s.start)} → ${fmtT(r.prepared.duration)} au tempo choisi.`;
  renderRec();
  renderStats();
  renderGuide();
  if (wasPlaying) play(pos);
}

const quality = (res) => Math.max(0, Math.round(100 * (1 - res.lostFrac) * Math.exp(-res.errRms / 140)));
const speedLabel = (tps) => `${tps.toFixed(2)} blocs/s · ${(tps * 16 / 60).toFixed(2)} px/frame`;
const segName = { 'as-slow': 'Lent', 'as-medium': 'Moyen', 'as-fast': 'Rapide' };
const segColor = { 'as-slow': '#64d2ff', 'as-medium': '#ffd60a', 'as-fast': '#ff453a' };

function renderRec() {
  const r = state.result, c = r.chosen, m = c.method, s = state.settings;
  const isAuto = s.methodId === 'auto';
  const tps = c.segments[0].tps;
  const usesAutoscroll = m.kind.startsWith('autoscroll');
  let headline;
  if (m.kind === 'autoscroll-custom') headline = 'Autoscroll personnalisé';
  else if (usesAutoscroll) headline = `Autoscroll ${segName[m.id] || ''}`.trim();
  else headline = m.name;
  const answer = usesAutoscroll ? 'Oui, mets l’autoscroll.' : m.kind === 'locked' ? 'Non : pas d’autoscroll, le joueur est transporté.' : 'Non : pas d’autoscroll, le joueur se déplace.';
  const segs = m.kind === 'autoscroll-custom' ? `<div class="segs">${c.segments.map((sg, i) => `
      <div><i style="background:${segColor[sg.methodId]}"></i><b>Point ${i + 1}</b> X ${Math.round(sg.x0)} → X ${Math.round(sg.x1)} · <b>${segName[sg.methodId]}</b> · ${fmtT(sg.t0)}–${fmtT(sg.t1)}</div>`).join('')}
      <div><i style="background:#fff"></i><b>Point ${c.segments.length + 1}</b> X ${Math.round(c.timeline.endX)} → fin du niveau</div></div>` : '';
  const top = r.candidates.slice(0, 9);
  if (!top.includes(c)) top.push(c);
  $('#rec').innerHTML = `
    <div class="rec-kicker">${isAuto ? '✨ Recommandation' : 'Ton choix'} · ${esc(answer)}</div>
    <div class="rec-title">${esc(headline)}</div>
    <div class="rec-speed">${m.kind === 'autoscroll-custom' ? 'Vitesse variable selon les passages' : esc(speedLabel(tps))}</div>
    ${!isAuto && r.best !== c ? `<div class="warn info" style="margin-top:10px">Gaslii Games aurait recommandé <b>${esc(r.best.method.name)}</b> (qualité ${quality(r.best.res)} %).</div>` : ''}
    <ol>${m.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
    ${segs}
    <div class="kv">
      <div><small>Longueur du niveau</small><b>${s.width} blocs</b></div>
      <div><small>Partie musicale</small><b>X ${s.x0} → X ${Math.min(s.width - s.endPad, Math.round(c.timeline.endX))}</b></div>
      <div><small>Minuteur conseillé</small><b>${r.timer} s</b></div>
      <div><small>Style · décor</small><b>${esc(STYLES.find((x) => x.id === s.style).short)} · ${esc(THEMES.find((x) => x.id === s.theme).name)}${s.night ? ' (nuit)' : ''}</b></div>
    </div>
    <button class="linkish" type="button" id="whyBtn">Pourquoi ce choix ? Comparer les méthodes →</button>`;
  $('#whyBtn').onclick = () => selectTab('compare');
  renderCompare(top, c);
}

function renderCompare(top, c) {
  $('#compare').innerHTML = `
    <h2>Toutes les méthodes testées</h2>
    <p class="hint">Gaslii Games simule chaque méthode et garde la meilleure. La <b>qualité</b> combine les notes perdues et le décalage rythmique (écart entre le moment réel d’une note et sa colonne). La <b>fiabilité</b> indique si le rythme est imposé par le jeu (★★★) ou dépend du joueur (★☆☆). Clique une ligne pour l’essayer.</p>
    <div class="table-scroll"><table class="alt"><thead><tr><th>Méthode</th><th>Qualité</th><th>Fiabilité</th><th>Décalage moyen</th><th>Notes perdues</th><th>Longueur utile</th></tr></thead><tbody>
      ${top.map((k) => `<tr data-id="${k.method.id}" class="${k === c ? 'sel' : ''}">
        <td>${k === state.result.best ? '✨ ' : ''}${esc(k.method.name)}</td>
        <td><span class="q"><i style="width:${quality(k.res)}%"></i></span>${quality(k.res)} %</td>
        <td title="${k.method.kind === 'player' ? 'Dépend du joueur' : k.method.kind === 'locked' ? 'Montage à construire' : 'Imposé par le jeu'}">${k.method.kind.startsWith('autoscroll') ? '★★★' : k.method.kind === 'locked' || k.method.id === 'custom-speed' ? '★★☆' : '★☆☆'}</td>
        <td>${Math.round(k.res.errRms)} ms</td>
        <td>${Math.round(k.res.lostFrac * 100)} %</td>
        <td>${k.needWidth} blocs</td></tr>`).join('')}
    </tbody></table></div>
    ${state.settings.methodId !== 'auto' ? '<button class="ghost" type="button" id="backAuto" style="margin-top:12px">✨ Revenir au choix automatique</button>' : ''}`;
  $('#compare').querySelectorAll('.alt tbody tr').forEach((tr) => tr.addEventListener('click', () => {
    state.settings.methodId = tr.dataset.id; syncControls(); rebuild();
  }));
  $('#backAuto')?.addEventListener('click', () => { state.settings.methodId = 'auto'; syncControls(); rebuild(); });
}

function renderStats() {
  const r = state.result, c = r.chosen, res = c.res, s = state.settings, lim = state.cal.limits;
  const meter = (label, v, max) => {
    const p = Math.min(100, (v / max) * 100);
    const col = v > max ? 'var(--bad)' : p > 85 ? 'var(--warn)' : 'var(--ok)';
    return `<div class="meter"><div class="meter-top"><span>${label}</span><b>${v} / ${max}</b></div><div class="meter-bar"><i style="width:${p}%;background:${col}"></i></div></div>`;
  };
  const warns = [];
  const theme = THEMES.find((t) => t.id === s.theme);
  if (theme.warn) warns.push(['bad', theme.warn]);
  if (s.night) warns.push(['', theme.warnNight || NIGHT_GENERIC_WARN]);
  if (state.song.engine === 'hook' && state.song.hook.quality < 0.72) warns.push(['bad', `Fiabilité faible (${Math.round(state.song.hook.quality * 100)} %) : aucune reprise assez propre n’a été trouvée pour ce titre, le refrain risque d’être méconnaissable. Essaie une autre source dans le bandeau, ou cherche une partition MIDI du morceau.`]);
  if (state.song.engine === 'hook') warns.push(['info', `Refrain épuré : ${state.song.hook.bars} mesures repérées dans la version « ${state.song.hook.source.title} » (${state.song.hook.source.styleLabel}) de ${state.song.hook.source.artist}, répétées ${state.song.hook.reps} fois. Si ça ne sonne pas juste, choisis une autre source au-dessus du niveau. « Original » fait écouter ce passage.`]);
  else if (!state.song.exact && state.song.engine === 'stems') warns.push(['info', `Pistes séparées par IA (Demucs) : mélodie tirée de la voix isolée, basse et batterie de leurs propres pistes, calées sur ${state.song.bpm} BPM. Pour un résultat exact, préfère une partition MIDI.`]);
  else if (!state.song.exact) warns.push(['info', state.song.engine === 'essentia'
    ? `Analyse IA : mélodie principale, basse et accords calés sur ${state.song.bpm} BPM. Pour un résultat exact, choisis une partition MIDI ; pour un autre passage du morceau, dépose le fichier audio complet.`
    : 'Transcription brute de toutes les notes : souvent illisible sur un morceau chargé. Essaie l’analyse intelligente (Réglages avancés).']);
  if (res.dropped.cut) warns.push(['bad', `${res.dropped.cut} notes dépassent la fin du niveau. Allonge le niveau, raccourcis l’extrait (Fin) ou augmente le tempo.`]);
  if (res.dropped.limit) warns.push(['', `${res.dropped.limit} notes retirées pour respecter les limites d’entités du jeu (accompagnement retiré en premier). Astuce : place la suite dans la sous-zone.`]);
  if (res.dropped.collision) warns.push(['', `${res.dropped.collision} notes impossibles à empiler dans la même colonne (il faut 2 cases par note : bloc + entité).`]);
  if (res.overflow) warns.push(['info', `Limite d’ennemis atteinte : ${res.overflow} notes basculées sur des objets (son différent) pour ne rien perdre.`]);
  if (res.folded) warns.push(['info', `${res.folded} notes hors plage ramenées d’une octave pour tenir dans la hauteur du niveau.`]);
  if (r.timerTooShort) warns.push(['bad', 'Traversée plus longue que le minuteur maximum (500 s) : choisis une méthode plus rapide.']);
  if (c.method.kind === 'player') warns.push(['info', 'Le rythme dépend du joueur : un seul arrêt ou saut décale toute la suite. L’autoscroll ou un joueur transporté est plus fiable.']);
  const used = [...new Set(res.notes.map((n) => n.entity))];
  const ents = Object.fromEntries(state.cal.entities.map((e) => [e.id, e]));
  $('#stats').innerHTML = `
    <h2>Bilan</h2>
    <div class="kv">
      <div><small>Notes placées</small><b>${res.notes.length} / ${res.total}</b></div>
      <div><small>Décalage moyen</small><b>${Math.round(res.errRms)} ms</b></div>
      <div><small>Décalage max</small><b>${Math.round(res.errMax)} ms</b></div>
      <div><small>Qualité</small><b>${quality(res)} %</b></div>
    </div>
    ${meter('Ennemis', res.counts.enemy, lim.enemy)}
    ${meter('Objets', res.counts.item, lim.item)}
    ${res.counts.gizmo ? meter('Mécanismes (stalactites)', res.counts.gizmo, lim.gizmo) : ''}
    ${meter('Blocs note', res.counts.block, lim.block)}
    <div class="legend">${used.map((id) => `<span><img class="ico" src="${iconURL(id)}" alt="">${esc(ents[id].name)} · ${esc(ents[id].sound)}</span>`).join('')}</div>
    <div class="warns">${warns.map(([k, w]) => `<div class="warn ${k}">${esc(w)}</div>`).join('')}</div>`;
}

const guide = { screen: 0, done: new Set() };
const noteKey = (n) => `${n.x}:${n.y}:${n.entity}`;

function renderGuide() {
  const res = state.result.chosen.res;
  const ents = Object.fromEntries(state.cal.entities.map((e) => [e.id, e]));
  const filterSel = $('#guideFilter');
  const used = [...new Set(res.notes.map((n) => n.entity))];
  const prev = filterSel.value;
  filterSel.innerHTML = '<option value="">Toutes les entités</option>' + used.map((id) => `<option value="${id}">${esc(ents[id].name)}</option>`).join('');
  filterSel.value = used.includes(prev) ? prev : '';
  const notes = res.notes.filter((n) => !filterSel.value || n.entity === filterSel.value);

  // regroupement par écran puis par colonne
  const screens = new Map();
  for (const n of notes) {
    const k = Math.floor(n.x / VIEW_COLS);
    if (!screens.has(k)) screens.set(k, new Map());
    const cols = screens.get(k);
    if (!cols.has(n.x)) cols.set(n.x, []);
    cols.get(n.x).push(n);
  }
  const keys = [...screens.keys()].sort((x, y) => x - y);
  guide.keys = keys;
  if (guide.screen >= keys.length) guide.screen = Math.max(0, keys.length - 1);
  const all = $('#gAll').checked;

  const doneCount = res.notes.filter((n) => guide.done.has(noteKey(n))).length;
  $('#gBar').style.width = `${res.notes.length ? (doneCount / res.notes.length) * 100 : 0}%`;
  $('#gProgTxt').textContent = `${doneCount} / ${res.notes.length} notes posées`;
  $('#guideCount').textContent = res.notes.length;

  const colCard = (x, ns) => {
    const isDone = ns.every((n) => guide.done.has(noteKey(n)));
    ns.sort((p, q) => q.y - p.y);
    return `<div class="colcard ${isDone ? 'done' : ''}" data-x="${x}">
      <div class="colcard-head">
        <label class="check"><input type="checkbox" class="c-done" ${isDone ? 'checked' : ''}><span></span></label>
        <b>X ${x}</b><small>${ns.length > 1 ? `${ns.length} notes` : '1 note'}</small>
        <button class="mini-play" type="button" title="Écouter la colonne" aria-label="Écouter la colonne">▶</button>
      </div>
      <div class="chips-col">${ns.map((n) => `<button type="button" class="nchip" data-y="${n.y}">
        <img class="ico" src="${iconURL(n.entity)}" alt="">
        <span class="nchip-ent">${esc(ents[n.entity].name)}</span>
        <span class="nchip-y">Y ${n.y}</span>
        <span class="nchip-n">${n.drum ? esc(ents[n.entity].sound) : noteName(n.midi)}</span>
        ${n.cloud != null ? `<span class="nchip-cloud" title="Bloc nuage anti-rebond juste au-dessus de l’entité">☁ Nuage en Y ${n.cloud}</span>` : ''}</button>`).join('')}</div>
    </div>`;
  };
  const screenBlock = (k) => {
    const cols = screens.get(k);
    return `<div class="gscreen">${all ? `<h4>Écran ${keys.indexOf(k) + 1} · X ${k * VIEW_COLS}–${k * VIEW_COLS + VIEW_COLS - 1}</h4>` : ''}
      <div class="colgrid">${[...cols.entries()].sort((p, q) => p[0] - q[0]).map(([x, ns]) => colCard(x, ns)).join('')}</div></div>`;
  };
  if (!keys.length) {
    $('#guide').innerHTML = '<div class="empty">Aucune note à placer : active au moins un instrument.</div>';
    $('#gLabel').textContent = '—'; $('#gRange').textContent = '';
    return;
  }
  const k = keys[guide.screen];
  $('#gLabel').textContent = all ? 'Tous les écrans' : `Écran ${guide.screen + 1} / ${keys.length}`;
  $('#gRange').textContent = all ? `${keys.length} écrans` : `Colonnes X ${k * VIEW_COLS} à ${k * VIEW_COLS + VIEW_COLS - 1}`;
  $('#gPrev').disabled = all || guide.screen === 0;
  $('#gNext').disabled = all || guide.screen >= keys.length - 1;
  $('#guide').innerHTML = all ? keys.map(screenBlock).join('') : screenBlock(k);
  if (!all && state.tab === 'guide') { view.focus = [k * VIEW_COLS, k * VIEW_COLS + VIEW_COLS]; view.scrollTo(k * VIEW_COLS - 1, false); }

  $('#guide').querySelectorAll('.colcard').forEach((card) => {
    const x = +card.dataset.x;
    const ns = res.notes.filter((n) => n.x === x);
    card.querySelector('.c-done').addEventListener('change', (e) => {
      ns.forEach((n) => (e.target.checked ? guide.done.add(noteKey(n)) : guide.done.delete(noteKey(n))));
      renderGuide();
    });
    card.querySelector('.mini-play').addEventListener('click', () => {
      ns.forEach((n) => { playEntityNote(ents[n.entity], n.midi); view.flash(n); });
      view.scrollTo(x); animateFlashes();
    });
    card.querySelectorAll('.nchip').forEach((ch) => ch.addEventListener('click', () => {
      const n = ns.find((q) => q.y === +ch.dataset.y);
      playEntityNote(ents[n.entity], n.midi); view.flash(n); view.scrollTo(n.x); animateFlashes();
    }));
  });
}
$('#guideFilter').addEventListener('change', renderGuide);
$('#gAll').addEventListener('change', () => { view.focus = null; renderGuide(); view.draw(); });
$('#gPrev').addEventListener('click', () => { guide.screen--; renderGuide(); });
$('#gNext').addEventListener('click', () => { guide.screen++; renderGuide(); });

/* =================== Onglets =================== */
state.tab = 'rec';
function selectTab(t) {
  state.tab = t;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  ['rec', 'guide', 'compare'].forEach((id) => { $(`#tab-${id}`).hidden = id !== t; });
  if (t === 'guide') renderGuide(); else { view.focus = null; view.draw(); }
}
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) selectTab(b.dataset.tab); });
$('#btnNew').addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: 'smooth' });
  qInput.focus(); qInput.select();
});
function hideCoach() { $('#coach').classList.add('gone'); }
$('#canvasWrap').addEventListener('pointerdown', hideCoach, { once: true });

/* =================== Survol / clic dans le niveau =================== */
view.onHover = (n, h) => {
  const tip = $('#tip');
  if (!h || !state.result) { tip.hidden = true; return; }
  const ents = view.level.entities;
  let html = `<b>X ${h.col}</b> · Y ${h.row}`;
  if (n) {
    const e = ents[n.entity];
    html = `<b>X ${n.x} · Y ${n.y}</b> (bloc note)<br>${esc(e.name)} sur Y ${n.y + 1} · ${esc(e.sound)}<br>${n.cloud != null ? `Nuage anti-rebond en Y ${n.cloud}<br>` : ''}${n.drum ? 'Percussion' : `${noteName(n.midi)} / ${noteNameEn(n.midi)}`} · à ${fmtT(n.tq)}.${String(Math.floor((n.tq % 1) * 100)).padStart(2, '0')}`;
  } else if (h.row === 0) html += ' · sol';
  else if (h.row <= 2) html += ' · couloir du joueur';
  tip.innerHTML = html;
  tip.hidden = false;
  const W = $('#canvasWrap').clientWidth;
  tip.style.left = `${Math.min(W - 230, h.px + 14)}px`;
  tip.style.top = `${Math.max(6, h.py - 64)}px`;
};
view.onClickNote = (n, col) => {
  if (!state.result) return;
  const ents = view.level.entities;
  const inCol = state.result.chosen.res.notes.filter((q) => q.x === col);
  (n ? [n] : inCol).forEach((q) => { playEntityNote(ents[q.entity], q.midi); view.flash(q); });
  animateFlashes();
};

/* =================== Lecture =================== */
let raf = null;
function origPos() { return state.orig ? state.orig.p0 + (originalAudio.currentTime - state.orig.a0) / state.settings.tempo : 0; }
let lastPos = 0;
function animateFlashes() {
  if (raf) return;
  const loop = () => {
    raf = null;
    const now = performance.now();
    for (const [k, t] of view.highlight) if (now - t > 400) view.highlight.delete(k);
    if (player.playing && state.listen === 'level' || originalAudio && !originalAudio.paused) {
      const pos = state.listen === 'original' && originalAudio ? origPos() : player.position;
      const tl = state.result.chosen.timeline;
      view.playX = tl.posAt(Math.max(0, pos));
      if (state.listen === 'level') for (const e of player.events) { if (e.time > lastPos && e.time <= pos) view.flash(e.note); }
      lastPos = pos;
      $('#tNow').textContent = fmtT(Math.max(0, Math.min(pos, state.result.prepared.duration)));
      if ($('#follow').checked) view.scrollTo(view.playX - view.viewCols * 0.75, false);
    }
    view.draw(); view.drawMini();
    if (view.highlight.size || player.playing || (originalAudio && !originalAudio.paused)) raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
}

function play(from = null) {
  if (!state.result) return;
  audioCtx();
  const start = from ?? (player.pausedAt || 0);
  lastPos = start - 0.001;
  if (state.listen === 'level') {
    player.play(start, 1);
  } else {
    const meta = state.song.meta || {};
    if (state.song.kind === 'audio' && meta.url) {
      const hk = state.song.hook;
      const url = hk ? hk.source.url : meta.url;
      originalAudio ||= new Audio();
      originalAudio.crossOrigin = 'anonymous';
      if (originalAudio.src !== url) originalAudio.src = url;
      originalAudio.playbackRate = state.settings.tempo;
      // mode refrain : on rejoue le passage repéré dans la reprise
      const len = hk ? hk.to - hk.from : 0;
      const at = hk ? hk.from + ((state.settings.start + start * state.settings.tempo) % len) : state.settings.start + start * state.settings.tempo;
      originalAudio.currentTime = at;
      state.orig = { a0: at, p0: start };
      originalAudio.play();
      originalAudio.onended = () => stopAll();
      clearInterval(state.origTimer);
      if (hk) state.origTimer = setInterval(() => { if (originalAudio.currentTime >= hk.to) { originalAudio.currentTime = hk.from; state.orig = { a0: hk.from, p0: origPos() }; } }, 50);
    } else {
      // original MIDI : toutes les notes, timing exact, sans quantification
      const ents = Object.fromEntries(state.cal.entities.map((e) => [e.id, e]));
      const trk = new Map([...state.tracks, BEAT_TRACK].map((t) => [t.id, t]));
      const ev = state.result.prepared.notes.map((n) => {
        const t = trk.get(n.track);
        const kind = n.midi === 35 || n.midi === 36 ? 'kick' : [37, 38, 39, 40].includes(n.midi) ? 'snare' : 'hat';
        const ent = t.isDrum ? ents[(t.drumMap || { kick: 'bobomb', snare: 'blaster', hat: 'thwomp' })[kind]] : ents[t.entity];
        return { time: n.t, entity: ent, midi: n.midi, vel: n.vel ?? 0.8 };
      });
      player.load(ev, state.result.prepared.duration);
      player.play(start, 1);
      player.onEnd = () => { stopAll(); rebuild(); };
    }
  }
  $('#btnPlay').classList.add('on');
  animateFlashes();
}
function pause() {
  player.pause();
  if (originalAudio && !originalAudio.paused) { originalAudio.pause(); player.pausedAt = origPos(); }
  $('#btnPlay').classList.remove('on');
}
function stopAll(resetView = true) {
  clearInterval(state.origTimer);
  player.stop(true);
  if (originalAudio) originalAudio.pause();
  $('#btnPlay').classList.remove('on');
  if (resetView) { view.playX = null; view.draw(); view.drawMini(); $('#tNow').textContent = '0:00'; }
}
player.onEnd = () => stopAll();
$('#btnPlay').addEventListener('click', () => {
  const playing = player.playing || (originalAudio && !originalAudio.paused);
  if (playing) pause(); else play();
});
$('#btnStop').addEventListener('click', () => { const wasOrig = state.listen === 'original'; stopAll(); if (wasOrig) rebuild(); view.scrollTo(0, false); });
$('#listenSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  stopAll();
  state.listen = b.dataset.v;
  document.querySelectorAll('#listenSeg button').forEach((x) => x.classList.toggle('on', x === b));
  rebuild();
});
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && state.result && !['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(document.activeElement.tagName)) { e.preventDefault(); $('#btnPlay').click(); }
});

/* =================== Exports =================== */
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const slug = () => (state.song?.title || 'niveau').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
$('#btnCsv').addEventListener('click', () => {
  if (!state.result) return;
  const ents = Object.fromEntries(state.cal.entities.map((e) => [e.id, e]));
  const rows = [['X', 'Y_bloc_note', 'Y_entite', 'Y_nuage', 'Entite', 'Son', 'Note', 'Temps_s']];
  for (const n of state.result.chosen.res.notes) rows.push([n.x, n.y, n.y + 1, n.cloud ?? '', ents[n.entity].name, ents[n.entity].sound, n.drum ? '' : noteName(n.midi), n.tq.toFixed(3)]);
  download(`${slug()}-gaslii.csv`, rows.map((r) => r.join(';')).join('\n'), 'text/csv');
});
$('#btnJson').addEventListener('click', () => {
  if (!state.result) return;
  const r = state.result, c = r.chosen;
  download(`${slug()}-gaslii.json`, JSON.stringify({
    titre: state.song.title, style: state.settings.style, decor: state.settings.theme, nuit: state.settings.night,
    longueur: state.settings.width, minuteur: r.timer,
    defilement: { methode: c.method.name, segments: c.segments.map((s) => ({ x0: Math.round(s.x0), x1: Math.round(s.x1), blocsParSeconde: +s.tps.toFixed(3) })) },
    notes: c.res.notes.map((n) => ({ x: n.x, y: n.y, entite: n.entity, nuage: n.cloud, note: n.drum ? null : noteName(n.midi), t: +n.tq.toFixed(3) })),
  }, null, 2), 'application/json');
});
$('#btnPrint').addEventListener('click', () => { $('#gAll').checked = true; selectTab('guide'); setTimeout(() => window.print(), 50); });

/* =================== Démos, fichiers, dialogues =================== */
for (const d of DEMOS) {
  const b = document.createElement('button');
  b.className = 'chip'; b.type = 'button'; b.textContent = d.title.split(' (')[0];
  b.title = d.subtitle;
  b.addEventListener('click', () => loadItem({ kind: 'demo', title: d.title, build: d.build, source: 'Démo' }));
  $('#demoChips').appendChild(b);
}
const drop = $('#drop');
const handleFile = async (f) => {
  if (!f) return;
  const buffer = await f.arrayBuffer();
  const isMidi = /\.midi?$/i.test(f.name) || f.type.includes('midi');
  loadItem({ kind: isMidi ? 'midi' : 'audio', title: f.name.replace(/\.[^.]+$/, ''), buffer, source: 'Fichier local' });
};
$('#file').addEventListener('change', (e) => handleFile(e.target.files[0]));
['dragenter', 'dragover'].forEach((ev) => document.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => document.addEventListener(ev, (e) => { e.preventDefault(); if (ev === 'drop' || e.target === document.documentElement) drop.classList.remove('over'); }));
document.addEventListener('drop', (e) => handleFile(e.dataTransfer?.files?.[0]));

$('#btnHelp').addEventListener('click', () => $('#help').showModal());
$('#btnCalib').addEventListener('click', () => { renderCalib(); $('#calib').showModal(); });
function renderCalib() {
  const cal = state.cal;
  $('#calibSpeeds').innerHTML = cal.methods.filter((m) => m.px != null).map((m) =>
    `<label>${esc(m.name)}<input type="number" step="0.01" min="0.1" data-m="${m.id}" value="${pxToTps(m.px).toFixed(3)}"></label>`).join('');
  $('#calibBases').innerHTML = cal.entities.map((e) =>
    `<label>${esc(e.name)} <small style="color:var(--muted)">${esc(noteNameEn(e.base))}</small><input type="number" step="1" min="0" max="120" data-e="${e.id}" value="${e.base}"></label>`).join('');
  $('#calibLimits').innerHTML = [['enemy', 'Ennemis'], ['item', 'Objets'], ['gizmo', 'Mécanismes'], ['block', 'Blocs']].map(([k, l]) =>
    `<label>${l}<input type="number" step="1" min="1" data-l="${k}" value="${cal.limits[k]}"></label>`).join('');
}
$('#calibSave').addEventListener('click', () => {
  const cal = state.cal;
  document.querySelectorAll('#calibSpeeds input').forEach((i) => { const m = cal.methods.find((x) => x.id === i.dataset.m); if (+i.value > 0) m.px = (+i.value * 16) / 60; });
  document.querySelectorAll('#calibBases input').forEach((i) => { const e = cal.entities.find((x) => x.id === i.dataset.e); e.base = Math.round(+i.value); });
  document.querySelectorAll('#calibLimits input').forEach((i) => { cal.limits[i.dataset.l] = Math.max(1, Math.round(+i.value)); });
  saveCalibration(cal);
  toast('Calibration enregistrée.');
  rebuild();
});
$('#calibReset').addEventListener('click', () => { state.cal = resetCalibration(); renderCalib(); rebuild(); toast('Valeurs par défaut restaurées.'); });

buildStaticControls();
syncControls();
// sprites personnels optionnels : assets/sprites/<id>.png
loadCustomSprites(SPRITE_IDS);
$('#beatIcons').innerHTML = ['pow', 'icicle', 'blaster'].map((id) => `<img class="ico" src="${iconURL(id)}" alt="">`).join('');
onSpritesChange(() => { if (state.result) { renderTracks(); renderStats(); renderGuide(); } view.draw(); });
window.gaslii = state; // accès console pour le débogage
