// Données de jeu Super Mario Maker 2 utilisées par l'arrangeur.
// Toutes les vitesses et octaves sont éditables depuis l'onglet « Calibration »
// de l'interface (sauvegardées dans le navigateur).

export const TILE_PX = 16;
export const FPS = 60;
export const LEVEL_ROWS = 27;          // hauteur d'une zone SMM2 (en blocs)
export const MAX_WIDTH = 240;          // largeur max d'un niveau SMM2
export const MIN_WIDTH = 30;
export const VIEW_COLS = 24;           // largeur approximative d'un écran de jeu
export const NOTE_ROW_MIN = 3;         // rangées 0 (sol) à 2 = couloir du joueur
export const NOTE_ROW_MAX = LEVEL_ROWS - 2; // l'entité est posée au-dessus du bloc

export const pxToTps = (px) => (px * FPS) / TILE_PX; // px/frame -> blocs/seconde

export const STYLES = [
  { id: 'smb1', name: 'Super Mario Bros.', short: 'SMB1', pixel: true, palette: 'nes' },
  { id: 'smb3', name: 'Super Mario Bros. 3', short: 'SMB3', pixel: true, palette: 'nes3' },
  { id: 'smw', name: 'Super Mario World', short: 'SMW', pixel: true, palette: 'snes' },
  { id: 'nsmbu', name: 'New Super Mario Bros. U', short: 'NSMBU', pixel: false, palette: 'hd' },
  { id: 'sm3dw', name: 'Super Mario 3D World', short: '3D World', pixel: false, palette: 'hd3d' },
];

// sky: [haut, bas], ground: [surface, profondeur], deco: couleur des décors de fond
export const THEMES = [
  { id: 'ground', name: 'Plaine', sky: ['#5c94fc', '#9fc4ff'], ground: ['#c84c0c', '#7a2e08'], deco: '#3fae3f', night: { sky: ['#0b1340', '#24306b'] } },
  { id: 'underground', name: 'Souterrain', sky: ['#000000', '#141420'], ground: ['#2a5fbf', '#173a7a'], deco: '#1c2a55', night: { sky: ['#000', '#05050c'] } },
  { id: 'castle', name: 'Château', sky: ['#1a1a1a', '#3a2a2a'], ground: ['#9a9a9a', '#5a5a5a'], deco: '#552222', night: { sky: ['#0a0505', '#1e1010'] } },
  { id: 'airship', name: 'Bateau volant', sky: ['#f2a65a', '#ffd9a0'], ground: ['#8a5a2b', '#5a3a1b'], deco: '#c47a3a', night: { sky: ['#1b1030', '#3a2550'] } },
  { id: 'water', name: 'Aquatique', sky: ['#1d4fa8', '#3b8ad9'], ground: ['#e0c080', '#a08050'], deco: '#2fb39a', night: { sky: ['#06183a', '#0d2f63'] }, warn: 'Déconseillé : sous l’eau, les entités flottent et rebondissent mal sur les blocs note. Le rythme sera faux.' },
  { id: 'ghost', name: 'Maison hantée', sky: ['#20123a', '#3b2366'], ground: ['#7a6a4a', '#4a3e28'], deco: '#5a3a8a', night: { sky: ['#0d0718', '#1d1033'] } },
  { id: 'desert', name: 'Désert', sky: ['#f7d07a', '#ffe9b8'], ground: ['#e8b25a', '#b07a2a'], deco: '#d49a3a', night: { sky: ['#2a1d3a', '#52385a'] } },
  { id: 'snow', name: 'Neige', sky: ['#a8d8f8', '#e8f6ff'], ground: ['#ffffff', '#b8d8f0'], deco: '#7fb8e0', night: { sky: ['#0c1a33', '#22385e'] }, warnNight: 'Neige de nuit : le sol glisse, la vitesse du joueur devient irrégulière. Préfère l’autoscroll.' },
  { id: 'forest', name: 'Forêt', sky: ['#2e8b57', '#8fd18f'], ground: ['#6b4a2a', '#3e2a16'], deco: '#1f6b3a', night: { sky: ['#0a2416', '#164a2c'] } },
  { id: 'sky', name: 'Ciel', sky: ['#7ec8ff', '#e0f4ff'], ground: ['#f0f0f0', '#c8d8e8'], deco: '#ffffff', night: { sky: ['#0e1640', '#2a3a7a'] }, warnNight: 'Ciel de nuit : gravité réduite, les entités tombent lentement sur les blocs → décalage du rythme. Déconseillé.' },
];

export const NIGHT_GENERIC_WARN = 'Le mode nuit modifie la physique de plusieurs thèmes. Pour un niveau musical fiable, reste en mode jour.';

// Entités pouvant être posées sur un bloc note.
// base = note MIDI jouée par un bloc posé sur la rangée 0 (chaque rangée = +1 demi-ton).
// synth = préréglage de l'aperçu audio sur le site (approximation du timbre en jeu).
export const ENTITIES = [
  { id: 'goomba', name: 'Goomba', cat: 'enemy', sound: 'Piano', base: 50, color: '#a0522d', glyph: 'Go', synth: 'piano' },
  { id: 'koopa', name: 'Koopa', cat: 'enemy', sound: 'Orgue', base: 50, color: '#2e9d3a', glyph: 'Ko', synth: 'organ' },
  { id: 'shellmet', name: 'Casquebuto', cat: 'enemy', sound: 'Piano 2', base: 62, color: '#c0392b', glyph: 'Cb', synth: 'piano' },
  { id: 'spiketop', name: 'Pique-Épine', cat: 'enemy', sound: 'Harpe', base: 62, color: '#7d3c98', glyph: 'Pé', synth: 'harp' },
  { id: 'lakitu', name: 'Lakitu', cat: 'enemy', sound: 'Flûte', base: 62, color: '#f1c40f', glyph: 'La', synth: 'flute' },
  { id: 'cheep', name: 'Cheep Cheep', cat: 'enemy', sound: 'Trompette', base: 50, color: '#e74c3c', glyph: 'Ch', synth: 'brass' },
  { id: 'spiny', name: 'Hériss', cat: 'enemy', sound: 'Guitare élec.', base: 38, color: '#e67e22', glyph: 'Hé', synth: 'guitar' },
  { id: 'sledge', name: 'Frère Marto géant', cat: 'enemy', sound: 'Basse', base: 26, color: '#16a085', glyph: 'Ba', synth: 'bass' },
  { id: 'drybones', name: 'Skelerex', cat: 'enemy', sound: 'Xylophone', base: 62, color: '#d5d8dc', glyph: 'Xy', synth: 'xylo' },
  { id: 'boo', name: 'Boo', cat: 'enemy', sound: 'Synthé chœur', base: 50, color: '#ecf0f1', glyph: 'Bo', synth: 'pad' },
  { id: 'bobomb', name: 'Bob-omb', cat: 'enemy', sound: 'Grosse caisse', base: 36, color: '#2c3e50', glyph: 'GC', synth: 'kick', drum: 'kick' },
  { id: 'blaster', name: 'Lance-Bill', cat: 'enemy', sound: 'Caisse claire', base: 38, color: '#34495e', glyph: 'CC', synth: 'snare', drum: 'snare' },
  { id: 'thwomp', name: 'Thwomp', cat: 'enemy', sound: 'Cymbale / Hi-hat', base: 42, color: '#95a5a6', glyph: 'HH', synth: 'hat', drum: 'hat' },
  { id: 'pow', name: 'Bloc POW', cat: 'item', sound: 'Grosse caisse (boum)', base: 36, color: '#2f6fe0', glyph: 'PO', synth: 'kick', drum: 'kick' },
  { id: 'icicle', name: 'Stalactite', cat: 'gizmo', sound: 'Charleston (cling)', base: 42, color: '#9fdcff', glyph: 'St', synth: 'hat', drum: 'hat' },
  { id: 'mushroom', name: 'Super Champignon', cat: 'item', sound: 'Cloche', base: 62, color: '#e8413c', glyph: 'Ch', synth: 'bell' },
  { id: 'oneup', name: 'Champignon 1-Up', cat: 'item', sound: 'Synthé lead', base: 50, color: '#27ae60', glyph: '1U', synth: 'lead' },
  { id: 'fireflower', name: 'Fleur de feu', cat: 'item', sound: 'Marimba', base: 50, color: '#ff8c1a', glyph: 'Ff', synth: 'marimba' },
  { id: 'star', name: 'Super Étoile', cat: 'item', sound: 'Carillon', base: 74, color: '#ffd700', glyph: '★', synth: 'bell' },
];

export const ENTITY_BY_ID = Object.fromEntries(ENTITIES.map((e) => [e.id, e]));

// Limites par zone (zone principale). Modifiables dans la calibration.
export const DEFAULT_LIMITS = { enemy: 100, item: 100, gizmo: 100, block: 2000 };

// Méthodes de déplacement (vitesse en pixels/frame à 60 fps, 16 px = 1 bloc).
// kind: autoscroll = caméra imposée ; player = le joueur se déplace ; locked = joueur transporté.
export const DEFAULT_METHODS = [
  { id: 'as-slow', kind: 'autoscroll', name: 'Autoscroll lent', px: 0.5, setting: 'Défilement auto : Lent',
    steps: ['Ouvre les paramètres du niveau (icône engrenage / « Paramètres de la zone »).', 'Défilement automatique → Lent.', 'Le joueur n’a rien à faire : la caméra impose le tempo.'] },
  { id: 'as-medium', kind: 'autoscroll', name: 'Autoscroll moyen', px: 1.0, setting: 'Défilement auto : Moyen',
    steps: ['Paramètres de la zone → Défilement automatique → Moyen.', 'Le joueur n’a rien à faire : la caméra impose le tempo.'] },
  { id: 'as-fast', kind: 'autoscroll', name: 'Autoscroll rapide', px: 2.0, setting: 'Défilement auto : Rapide',
    steps: ['Paramètres de la zone → Défilement automatique → Rapide.', 'Le joueur n’a rien à faire : la caméra impose le tempo.'] },
  { id: 'as-custom', kind: 'autoscroll-custom', name: 'Autoscroll personnalisé', px: null, setting: 'Défilement auto : Personnalisé',
    steps: ['Paramètres de la zone → Défilement automatique → Personnalisé.', 'Place les points de passage aux positions X indiquées ci-dessous, à la hauteur du sol.', 'Règle la vitesse de chaque segment comme indiqué (Lent / Moyen / Rapide).'] },
  { id: 'walk', kind: 'player', name: 'Joueur qui marche', px: 1.5, setting: 'Pas d’autoscroll',
    steps: ['Désactive le défilement automatique.', 'Sol plat sans obstacle sur tout le couloir du joueur (rangées 1-2).', 'Le joueur maintient → sans courir et sans sauter du début à la fin.'] },
  { id: 'run', kind: 'player', name: 'Joueur qui court', px: 2.5, setting: 'Pas d’autoscroll',
    steps: ['Désactive le défilement automatique.', 'Sol plat sans obstacle sur tout le couloir du joueur.', 'Le joueur maintient → + bouton de course dès le départ, sans sauter.', 'Laisse 3 blocs d’élan avant la première note pour atteindre la vitesse max.'] },
  { id: 'conv-idle-slow', kind: 'locked', name: 'Tapis lent, joueur bloqué', px: 0.5, setting: 'Pas d’autoscroll',
    steps: ['Désactive le défilement automatique.', 'Pose une ligne continue de tapis roulants lents (→) sur tout le couloir.', 'Enferme le joueur sur le tapis : un bloc (ou bloc POW) devant et derrière lui ne marche pas, préfère un plafond bas (rangée 3) pour l’empêcher de sauter.', 'Le joueur ne touche à rien : le tapis le transporte.'] },
  { id: 'conv-idle-fast', kind: 'locked', name: 'Tapis rapide, joueur bloqué', px: 1.0, setting: 'Pas d’autoscroll',
    steps: ['Désactive le défilement automatique.', 'Ligne continue de tapis roulants rapides (→) sur tout le couloir.', 'Plafond bas (rangée 3) pour empêcher les sauts.', 'Le joueur ne touche à rien : le tapis le transporte.'] },
  { id: 'walk-conv-fast', kind: 'player', name: 'Marche + tapis rapide', px: 2.5, setting: 'Pas d’autoscroll',
    steps: ['Désactive le défilement automatique.', 'Ligne continue de tapis roulants rapides (→).', 'Le joueur maintient → sans courir.'] },
  { id: 'run-conv-slow', kind: 'player', name: 'Course + tapis lent', px: 3.0, setting: 'Pas d’autoscroll',
    steps: ['Désactive le défilement automatique.', 'Ligne continue de tapis roulants lents (→).', 'Le joueur maintient → + course, sans sauter.'] },
  { id: 'run-conv-fast', kind: 'player', name: 'Course + tapis rapide', px: 3.5, setting: 'Pas d’autoscroll',
    steps: ['Désactive le défilement automatique.', 'Ligne continue de tapis roulants rapides (→).', 'Le joueur maintient → + course, sans sauter.'] },
  { id: 'lift', kind: 'locked', name: 'Plateforme sur rail (joueur enfermé)', px: 1.0, setting: 'Pas d’autoscroll',
    steps: ['Désactive le défilement automatique.', 'Trace un rail droit sur toute la longueur, juste au-dessus du sol.', 'Pose une plateforme (élévateur) sur le rail, réglée en direction →.', 'Enferme le joueur sur la plateforme entre 2 blocs POW posés dessus + plafond bas : il est transporté à vitesse constante.'] },
  { id: 'lift-fast', kind: 'locked', name: 'Bloc serpent rapide (joueur enfermé)', px: 2.0, setting: 'Pas d’autoscroll',
    steps: ['Désactive le défilement automatique.', 'Bloc serpent rapide, trajet tout droit vers →.', 'Enferme le joueur dessus entre 2 blocs POW + plafond bas.'] },
];

export const CUSTOM_SPEEDS = ['as-slow', 'as-medium', 'as-fast'];

const NOTE_FR = ['Do', 'Do#', 'Ré', 'Ré#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
const NOTE_EN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const noteName = (m) => `${NOTE_FR[m % 12]}${Math.floor(m / 12) - 1}`;
export const noteNameEn = (m) => `${NOTE_EN[m % 12]}${Math.floor(m / 12) - 1}`;

// Calibration persistée
const LS_KEY = 'blocnote.calibration.v1';
export function loadCalibration() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(LS_KEY) || '{}'); } catch { saved = {}; }
  const methods = DEFAULT_METHODS.map((m) => ({ ...m, px: saved.speeds?.[m.id] ?? m.px }));
  const entities = ENTITIES.map((e) => ({ ...e, base: saved.bases?.[e.id] ?? e.base }));
  const limits = { ...DEFAULT_LIMITS, ...(saved.limits || {}) };
  return { methods, entities, limits };
}
export function saveCalibration(cal) {
  const data = {
    speeds: Object.fromEntries(cal.methods.filter((m) => m.px != null).map((m) => [m.id, m.px])),
    bases: Object.fromEntries(cal.entities.map((e) => [e.id, e.base])),
    limits: cal.limits,
  };
  try { localStorage.setItem(LS_KEY, JSON.stringify(data)); } catch { /* stockage indisponible */ }
}
export function resetCalibration() {
  try { localStorage.removeItem(LS_KEY); } catch { /* rien */ }
  return loadCalibration();
}
