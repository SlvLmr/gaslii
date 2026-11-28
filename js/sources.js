// Recherche de musiques et récupération des données (MIDI ou extrait audio).
// - Partitions MIDI : BitMidi (vaste archive, beaucoup de musiques Nintendo / jeux vidéo)
// - Titres audio : Deezer + Apple Music (extraits de 30 s)
// - Liens collés : Spotify, YouTube / YouTube Music, Deezer, Apple Music -> titre -> recherche

const BITMIDI = 'https://bitmidi.com';

function jsonp(url, timeout = 8000) {
  return new Promise((resolve, reject) => {
    const cb = `__bn_jsonp_${Math.random().toString(36).slice(2)}`;
    const s = document.createElement('script');
    const timer = setTimeout(() => { cleanup(); reject(new Error('timeout')); }, timeout);
    function cleanup() { clearTimeout(timer); delete window[cb]; s.remove(); }
    window[cb] = (data) => { cleanup(); resolve(data); };
    s.onerror = () => { cleanup(); reject(new Error('jsonp error')); };
    s.src = `${url}${url.includes('?') ? '&' : '?'}output=jsonp&callback=${cb}`;
    document.head.appendChild(s);
  });
}

async function getJSON(url, signal) {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

const cleanMidiName = (name) => name.replace(/\.midi?$/i, '').replace(/[_]+/g, ' ').trim();

export async function searchMidi(q, signal) {
  const data = await getJSON(`${BITMIDI}/api/midi/search?q=${encodeURIComponent(q)}&page=0`, signal);
  return (data.result?.results || []).map((r) => ({
    kind: 'midi',
    id: `bitmidi-${r.id}`,
    title: cleanMidiName(r.name),
    subtitle: `Partition MIDI · ${Number(r.plays || 0).toLocaleString('fr-FR')} écoutes`,
    source: 'BitMidi',
    url: BITMIDI + r.downloadUrl,
    page: BITMIDI + r.url,
  }));
}

/* ---------- Bibliothèque MIDI (jeu de données public foldl/midi, ~20 000 morceaux) ---------- */
const LIB_ROWS = 'https://datasets-server.huggingface.co/rows?dataset=foldl/midi&config=default&split=train&length=1&offset=';
let libPromise = null;
const libNorm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
async function loadLibrary() {
  libPromise ||= fetch('data/midi-library.json').then((r) => r.json()).then((names) => names.map((n, i) => ({ i, name: n, norm: libNorm(n.replace(/\.\d+$/, '')) })));
  return libPromise;
}
const STOP = new Set(['the', 'a', 'an', 'feat', 'ft', 'de', 'la', 'le', 'les', 'and', 'of', 'version', 'remastered', 'remaster', 'edit', 'radio', 'original', 'mix']);
export async function searchLibrary(q, max = 8) {
  const lib = await loadLibrary().catch(() => []);
  const toks = libNorm(q.replace(/\(.*?\)|\[.*?\]/g, ' ')).split(' ').filter((t) => t.length > 1 && !STOP.has(t));
  if (!toks.length) return [];
  const scored = [];
  for (const e of lib) {
    let hit = 0;
    for (const t of toks) if (e.norm.includes(t)) hit++;
    if (hit < Math.max(1, Math.ceil(toks.length * 0.75))) continue;
    scored.push({ e, score: hit / toks.length - e.norm.length / 1000 });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, max).map(({ e }) => {
    const v = e.name.match(/\.(\d+)$/);
    return { kind: 'midi', id: `lib-${e.i}`, title: e.name.replace(/\.\d+$/, ''), subtitle: `Partition MIDI · bibliothèque${v ? ` · version ${+v[1] + 1}` : ''}`, source: 'Bibliothèque MIDI', url: `lib:${e.i}` };
  });
}
// Les fichiers sont stockés sous forme de chaîne « b'MThd\\x00…' » (repr Python), parfois échappée deux fois
function pyBytesToArray(str) {
  let s = str;
  for (let pass = 0; pass < 4 && /^b['"]/.test(s); pass++) {
    const q = s[1];
    s = s.slice(2, s.endsWith(q) ? -1 : undefined);
    let out = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c !== '\\') { out += c; continue; }
      const n = s[++i];
      if (n === 'x') { out += String.fromCharCode(parseInt(s.substr(i + 1, 2), 16)); i += 2; }
      else if (n === 'n') out += '\n'; else if (n === 'r') out += '\r'; else if (n === 't') out += '\t';
      else if (n === '0') out += '\0'; else out += n;
    }
    s = out;
  }
  if (!s.startsWith('MThd')) { try { const b = atob(str); if (b.startsWith('MThd')) s = b; } catch { /* rien */ } }
  const a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 255;
  return a;
}

export async function searchDeezer(q) {
  const data = await jsonp(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=8`);
  return (data.data || []).filter((t) => t.preview).map((t) => ({
    kind: 'audio',
    id: `deezer-${t.id}`,
    title: t.title,
    artist: t.artist?.name || '',
    subtitle: `${t.artist?.name || ''} · ${t.album?.title || ''}`,
    cover: t.album?.cover_medium,
    source: 'Deezer',
    url: t.preview,
    duration: t.duration,
    page: t.link,
  }));
}

export async function searchItunes(q, signal) {
  const data = await getJSON(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=8&country=FR`, signal);
  return (data.results || []).filter((t) => t.previewUrl).map((t) => ({
    kind: 'audio',
    id: `itunes-${t.trackId}`,
    title: t.trackName,
    artist: t.artistName,
    subtitle: `${t.artistName} · ${t.collectionName || ''}`,
    cover: t.artworkUrl100?.replace('100x100', '200x200'),
    source: 'Apple Music',
    url: t.previewUrl,
    duration: t.trackTimeMillis ? t.trackTimeMillis / 1000 : null,
    page: t.trackViewUrl,
  }));
}

/* ---------- Liens collés ---------- */
export function detectLink(text) {
  const s = text.trim();
  if (!/^https?:\/\//i.test(s)) return null;
  if (/open\.spotify\.com|spotify\.link/i.test(s)) return { provider: 'Spotify', url: s };
  if (/youtube\.com|youtu\.be|music\.youtube\.com/i.test(s)) return { provider: 'YouTube', url: s.replace('music.youtube.com', 'www.youtube.com') };
  if (/deezer\.com|deezer\.page\.link/i.test(s)) return { provider: 'Deezer', url: s };
  if (/music\.apple\.com|itunes\.apple\.com/i.test(s)) return { provider: 'Apple Music', url: s };
  if (/\.midi?(\?|$)/i.test(s)) return { provider: 'MIDI', url: s };
  return { provider: 'Lien', url: s };
}

const stripYoutubeNoise = (t) => t
  .replace(/\((official|lyric|lyrics|audio|video|clip|hd|hq|4k|visualizer)[^)]*\)/gi, '')
  .replace(/\[(official|lyric|lyrics|audio|video|clip|hd|hq|4k)[^\]]*\]/gi, '')
  .replace(/official (music )?video|clip officiel|lyrics?|audio officiel/gi, '')
  .replace(/\s{2,}/g, ' ').trim();

export async function resolveLink(link) {
  if (link.provider === 'Spotify') {
    const d = await getJSON(`https://open.spotify.com/oembed?url=${encodeURIComponent(link.url)}`);
    return { query: d.title, label: d.title, cover: d.thumbnail_url };
  }
  if (link.provider === 'YouTube') {
    const d = await getJSON(`https://noembed.com/embed?url=${encodeURIComponent(link.url)}`);
    if (d.error) throw new Error(d.error);
    const author = (d.author_name || '').replace(/ - Topic$/i, '').replace(/VEVO$/i, '');
    const title = stripYoutubeNoise(d.title || '');
    const q = title.toLowerCase().includes(author.toLowerCase()) ? title : `${author} ${title}`;
    return { query: q, label: `${title} — ${author}`, cover: d.thumbnail_url };
  }
  if (link.provider === 'Deezer') {
    const m = link.url.match(/track\/(\d+)/);
    if (m) {
      const t = await jsonp(`https://api.deezer.com/track/${m[1]}`);
      return { query: `${t.artist?.name || ''} ${t.title}`, label: `${t.title} — ${t.artist?.name}`, direct: t.preview ? {
        kind: 'audio', id: `deezer-${t.id}`, title: t.title, artist: t.artist?.name, subtitle: t.artist?.name, cover: t.album?.cover_medium, source: 'Deezer', url: t.preview, page: t.link } : null };
    }
  }
  if (link.provider === 'Apple Music') {
    const m = link.url.match(/[?&]i=(\d+)/) || link.url.match(/\/(\d+)(\?|$)/);
    if (m) {
      const d = await getJSON(`https://itunes.apple.com/lookup?id=${m[1]}&entity=song`);
      const t = (d.results || []).find((r) => r.kind === 'song') || d.results?.[0];
      if (t) return { query: `${t.artistName} ${t.trackName || t.collectionName}`, label: t.trackName || t.collectionName };
    }
  }
  throw new Error('Lien non reconnu');
}

/* ---------- Recherche combinée ---------- */
export async function searchAll(q, signal) {
  const settle = (p) => p.then((v) => v, () => []);
  const [bitmidi, lib, deezer, itunes] = await Promise.all([
    settle(searchMidi(q, signal)), settle(searchLibrary(q)), settle(searchDeezer(q)), settle(searchItunes(q, signal)),
  ]);
  const midi = [...lib.slice(0, 4), ...bitmidi, ...lib.slice(4)];
  // fusion audio : priorité Deezer, Apple Music en complément sans doublons
  const seen = new Set();
  const audio = [];
  for (const t of [...deezer, ...itunes]) {
    const k = `${t.title}|${t.artist}`.toLowerCase().replace(/[^a-z0-9|]/g, '');
    if (seen.has(k)) continue;
    seen.add(k);
    audio.push(t);
  }
  return { midi: midi.slice(0, 8), audio: audio.slice(0, 10) };
}

export async function fetchArrayBuffer(url, signal) {
  if (url.startsWith('lib:')) {
    const d = await getJSON(LIB_ROWS + url.slice(4), signal);
    const bytes = pyBytesToArray(d.rows[0].row.midi);
    return bytes.buffer;
  }
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`Téléchargement impossible (HTTP ${r.status})`);
  return r.arrayBuffer();
}
