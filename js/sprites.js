// Icônes des entités et du joueur, dessinées en vectoriel (dessins originaux, pas les sprites du jeu).
// Si une image existe dans assets/sprites/<id>.png (ex. goomba.png, player.png), elle est utilisée à la place.

const custom = new Map(); // id -> HTMLImageElement chargée
const listeners = new Set();

// assets/sprites/manifest.json liste les images présentes, ex. ["player", "goomba"]
export async function loadCustomSprites(ids) {
  let list = [];
  try { list = await (await fetch('assets/sprites/manifest.json', { cache: 'no-cache' })).json(); } catch { return; }
  for (const id of ids.filter((x) => Array.isArray(list) && list.includes(x))) {
    const img = new Image();
    img.onload = () => { custom.set(id, img); listeners.forEach((fn) => fn()); };
    img.src = `assets/sprites/${id}.png`;
  }
}
export const onSpritesChange = (fn) => listeners.add(fn);

/* ---------- petits outils ---------- */
const P = (g, pts) => { g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); };
function fillStroke(g, fill, stroke = '#1a1022', lw = 0.045) { g.fillStyle = fill; g.fill(); if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } }
function ell(g, x, y, rx, ry, fill, stroke, lw) { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); fillStroke(g, fill, stroke, lw); }
function eye(g, x, y, rx = 0.07, ry = 0.11, look = 0.02) {
  ell(g, x, y, rx, ry, '#fff', '#1a1022', 0.03);
  ell(g, x + look, y + 0.015, rx * 0.5, ry * 0.6, '#1a1022', null);
  ell(g, x + look - rx * 0.15, y - ry * 0.25, rx * 0.18, ry * 0.18, '#fff', null);
}
function star(g, cx, cy, R, r) {
  const pts = [];
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? r : R; pts.push(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
  P(g, pts);
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function shell(g, color, rim = '#fff8e0') {
  g.beginPath(); g.moveTo(0.14, 0.72); g.bezierCurveTo(0.14, 0.2, 0.86, 0.2, 0.86, 0.72); g.closePath(); fillStroke(g, color);
  // motif hexagonal
  g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 0.035;
  P(g, [0.5, 0.36, 0.62, 0.45, 0.58, 0.6, 0.42, 0.6, 0.38, 0.45]); g.stroke();
  g.beginPath(); g.ellipse(0.38, 0.42, 0.09, 0.05, -0.6, 0, 7); g.fillStyle = 'rgba(255,255,255,.45)'; g.fill();
  roundRect(g, 0.1, 0.66, 0.8, 0.12, 0.06); fillStroke(g, rim);
}

/* ---------- dessins (repère 0..1, origine en haut à gauche) ---------- */
const DRAW = {
  goomba(g) {
    ell(g, 0.32, 0.9, 0.16, 0.08, '#2b1a10');
    ell(g, 0.68, 0.9, 0.16, 0.08, '#2b1a10');
    roundRect(g, 0.33, 0.55, 0.34, 0.32, 0.1); fillStroke(g, '#f2d3a2');
    g.beginPath(); g.moveTo(0.06, 0.62); g.bezierCurveTo(0.02, 0.12, 0.98, 0.12, 0.94, 0.62); g.bezierCurveTo(0.8, 0.72, 0.2, 0.72, 0.06, 0.62); fillStroke(g, '#a0522d');
    eye(g, 0.38, 0.44, 0.075, 0.12, 0.02); eye(g, 0.62, 0.44, 0.075, 0.12, -0.02);
    g.strokeStyle = '#1a1022'; g.lineWidth = 0.06; g.lineCap = 'round';
    g.beginPath(); g.moveTo(0.27, 0.3); g.lineTo(0.44, 0.36); g.moveTo(0.73, 0.3); g.lineTo(0.56, 0.36); g.stroke();
    P(g, [0.42, 0.62, 0.46, 0.56, 0.5, 0.62]); fillStroke(g, '#fff', null);
    P(g, [0.5, 0.62, 0.54, 0.56, 0.58, 0.62]); fillStroke(g, '#fff', null);
  },
  koopa(g) {
    ell(g, 0.68, 0.24, 0.16, 0.16, '#ffd84a'); eye(g, 0.72, 0.21, 0.05, 0.08, 0.02);
    ell(g, 0.3, 0.86, 0.12, 0.08, '#ffd84a'); ell(g, 0.7, 0.86, 0.12, 0.08, '#ffd84a');
    shell(g, '#2fa23a');
  },
  shellmet(g) {
    ell(g, 0.3, 0.88, 0.12, 0.07, '#ffb36b'); ell(g, 0.7, 0.88, 0.12, 0.07, '#ffb36b');
    g.beginPath(); g.moveTo(0.1, 0.75); g.bezierCurveTo(0.1, 0.05, 0.9, 0.05, 0.9, 0.75); g.closePath(); fillStroke(g, '#d63c32');
    g.beginPath(); g.ellipse(0.36, 0.35, 0.12, 0.06, -0.6, 0, 7); g.fillStyle = 'rgba(255,255,255,.5)'; g.fill();
    roundRect(g, 0.06, 0.68, 0.88, 0.12, 0.06); fillStroke(g, '#fff');
    ell(g, 0.5, 0.78, 0.2, 0.06, '#1a1022', null);
  },
  spiketop(g) {
    P(g, [0.42, 0.3, 0.5, 0.04, 0.58, 0.3]); fillStroke(g, '#fff');
    ell(g, 0.3, 0.88, 0.12, 0.07, '#ffb36b'); ell(g, 0.7, 0.88, 0.12, 0.07, '#ffb36b');
    shell(g, '#8e44ad', '#ffd84a');
  },
  lakitu(g) {
    ell(g, 0.5, 0.3, 0.17, 0.17, '#ffd84a');
    roundRect(g, 0.32, 0.22, 0.36, 0.1, 0.05); fillStroke(g, '#1a1022', null);
    ell(g, 0.42, 0.27, 0.05, 0.035, '#9fe3ff', null); ell(g, 0.58, 0.27, 0.05, 0.035, '#9fe3ff', null);
    const puff = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = '#fff'; g.fill(); };
    g.strokeStyle = '#1a1022'; g.lineWidth = 0.05;
    [[0.25, 0.68, 0.17], [0.5, 0.6, 0.2], [0.75, 0.68, 0.17], [0.38, 0.78, 0.15], [0.62, 0.78, 0.15]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); });
    [[0.25, 0.68, 0.17], [0.5, 0.6, 0.2], [0.75, 0.68, 0.17], [0.38, 0.78, 0.15], [0.62, 0.78, 0.15]].forEach(([x, y, r]) => puff(x, y, r));
    ell(g, 0.42, 0.66, 0.025, 0.05, '#1a1022', null); ell(g, 0.58, 0.66, 0.025, 0.05, '#1a1022', null);
    g.beginPath(); g.arc(0.5, 0.71, 0.07, 0.2, Math.PI - 0.2); g.strokeStyle = '#1a1022'; g.lineWidth = 0.035; g.stroke();
  },
  cheep(g) {
    P(g, [0.78, 0.5, 0.98, 0.3, 0.98, 0.7]); fillStroke(g, '#ffd84a');
    ell(g, 0.48, 0.5, 0.36, 0.3, '#e74c3c');
    P(g, [0.4, 0.22, 0.55, 0.06, 0.62, 0.24]); fillStroke(g, '#ffd84a');
    P(g, [0.5, 0.55, 0.68, 0.6, 0.52, 0.72]); fillStroke(g, '#ffd84a');
    eye(g, 0.3, 0.42, 0.09, 0.12, -0.02);
    ell(g, 0.14, 0.58, 0.05, 0.06, '#ffd2d2');
  },
  spiny(g) {
    for (let i = 0; i < 5; i++) { const x = 0.2 + i * 0.15; P(g, [x - 0.06, 0.42, x, 0.12 + (i % 2) * 0.06, x + 0.06, 0.42]); fillStroke(g, '#fff'); }
    ell(g, 0.3, 0.88, 0.12, 0.07, '#ffb36b'); ell(g, 0.7, 0.88, 0.12, 0.07, '#ffb36b');
    shell(g, '#e04a2a', '#ffd84a');
  },
  sledge(g) {
    // marteau
    g.save(); g.translate(0.8, 0.3); g.rotate(0.5);
    roundRect(g, -0.03, -0.05, 0.06, 0.38, 0.02); fillStroke(g, '#b07a3a');
    roundRect(g, -0.13, -0.16, 0.26, 0.14, 0.03); fillStroke(g, '#7f8c8d');
    g.restore();
    roundRect(g, 0.16, 0.48, 0.58, 0.42, 0.14); fillStroke(g, '#2e9d3a');
    roundRect(g, 0.26, 0.56, 0.38, 0.3, 0.1); fillStroke(g, '#fff4c8');
    ell(g, 0.45, 0.36, 0.22, 0.2, '#ffd84a');
    g.beginPath(); g.moveTo(0.22, 0.34); g.bezierCurveTo(0.22, 0.06, 0.68, 0.06, 0.68, 0.34); g.closePath(); fillStroke(g, '#2e9d3a');
    eye(g, 0.4, 0.38, 0.05, 0.07, 0.02); eye(g, 0.53, 0.38, 0.05, 0.07, 0.02);
  },
  drybones(g) {
    ell(g, 0.3, 0.88, 0.12, 0.07, '#e8e8e8'); ell(g, 0.7, 0.88, 0.12, 0.07, '#e8e8e8');
    shell(g, '#b8bcc2', '#f4f4f4');
    ell(g, 0.72, 0.28, 0.17, 0.16, '#f4f4f4');
    ell(g, 0.68, 0.27, 0.05, 0.06, '#1a1022', null); ell(g, 0.8, 0.27, 0.04, 0.06, '#1a1022', null);
    ell(g, 0.7, 0.27, 0.015, 0.02, '#ff5a3a', null);
  },
  boo(g) {
    g.beginPath(); g.moveTo(0.08, 0.55); g.bezierCurveTo(0.08, 0.05, 0.92, 0.05, 0.92, 0.55);
    g.bezierCurveTo(0.92, 0.85, 0.75, 0.95, 0.5, 0.92); g.bezierCurveTo(0.3, 0.92, 0.18, 0.95, 0.1, 0.8); g.closePath(); fillStroke(g, '#ffffff');
    ell(g, 0.1, 0.55, 0.07, 0.1, '#f2f2f2');
    ell(g, 0.36, 0.38, 0.05, 0.09, '#1a1022', null); ell(g, 0.62, 0.38, 0.05, 0.09, '#1a1022', null);
    g.beginPath(); g.moveTo(0.3, 0.55); g.quadraticCurveTo(0.5, 0.85, 0.72, 0.55); g.closePath(); fillStroke(g, '#3a1020', '#1a1022', 0.03);
    P(g, [0.36, 0.56, 0.4, 0.63, 0.44, 0.57]); fillStroke(g, '#fff', null);
    P(g, [0.58, 0.57, 0.62, 0.63, 0.66, 0.56]); fillStroke(g, '#fff', null);
    ell(g, 0.5, 0.7, 0.08, 0.07, '#ff5f8a', null);
  },
  bobomb(g) {
    g.strokeStyle = '#8a6a3a'; g.lineWidth = 0.05; g.beginPath(); g.moveTo(0.5, 0.18); g.quadraticCurveTo(0.56, 0.06, 0.66, 0.06); g.stroke();
    star(g, 0.7, 0.06, 0.08, 0.035); fillStroke(g, '#ffd84a', '#ff7a1a', 0.02);
    roundRect(g, 0.88, 0.48, 0.1, 0.06, 0.02); fillStroke(g, '#cfa64a');
    ell(g, 0.3, 0.9, 0.13, 0.07, '#ff9f1c'); ell(g, 0.7, 0.9, 0.13, 0.07, '#ff9f1c');
    ell(g, 0.5, 0.54, 0.38, 0.36, '#23232b');
    g.beginPath(); g.ellipse(0.36, 0.38, 0.1, 0.06, -0.6, 0, 7); g.fillStyle = 'rgba(255,255,255,.35)'; g.fill();
    ell(g, 0.4, 0.52, 0.06, 0.1, '#fff', null); ell(g, 0.6, 0.52, 0.06, 0.1, '#fff', null);
    ell(g, 0.41, 0.54, 0.025, 0.05, '#1a1022', null); ell(g, 0.61, 0.54, 0.025, 0.05, '#1a1022', null);
  },
  blaster(g) {
    roundRect(g, 0.18, 0.62, 0.64, 0.34, 0.04); fillStroke(g, '#3d3d46');
    roundRect(g, 0.1, 0.06, 0.8, 0.58, 0.12); fillStroke(g, '#1f1f26');
    roundRect(g, 0.06, 0.06, 0.88, 0.14, 0.06); fillStroke(g, '#2c2c35');
    // emblème tête de mort
    ell(g, 0.5, 0.38, 0.15, 0.13, '#fff', null);
    roundRect(g, 0.42, 0.44, 0.16, 0.1, 0.03); fillStroke(g, '#fff', null);
    ell(g, 0.45, 0.37, 0.04, 0.045, '#1f1f26', null); ell(g, 0.55, 0.37, 0.04, 0.045, '#1f1f26', null);
  },
  thwomp(g) {
    const spikes = (pts) => { P(g, pts); fillStroke(g, '#8a929a'); };
    spikes([0.15, 0.1, 0.25, -0.0, 0.35, 0.1]); spikes([0.4, 0.1, 0.5, -0.0, 0.6, 0.1]); spikes([0.65, 0.1, 0.75, -0.0, 0.85, 0.1]);
    spikes([0.08, 0.3, -0.02, 0.4, 0.08, 0.5]); spikes([0.92, 0.3, 1.02, 0.4, 0.92, 0.5]);
    roundRect(g, 0.08, 0.08, 0.84, 0.86, 0.08); fillStroke(g, '#a9b1ba');
    g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(0.14, 0.14, 0.72, 0.06);
    ell(g, 0.34, 0.42, 0.1, 0.1, '#fff'); ell(g, 0.66, 0.42, 0.1, 0.1, '#fff');
    ell(g, 0.36, 0.44, 0.04, 0.05, '#1a1022', null); ell(g, 0.64, 0.44, 0.04, 0.05, '#1a1022', null);
    g.strokeStyle = '#1a1022'; g.lineWidth = 0.06; g.beginPath(); g.moveTo(0.2, 0.26); g.lineTo(0.44, 0.34); g.moveTo(0.8, 0.26); g.lineTo(0.56, 0.34); g.stroke();
    roundRect(g, 0.28, 0.64, 0.44, 0.14, 0.04); fillStroke(g, '#fff');
    g.beginPath(); for (let i = 1; i < 4; i++) { g.moveTo(0.28 + i * 0.11, 0.64); g.lineTo(0.28 + i * 0.11, 0.78); } g.lineWidth = 0.025; g.stroke();
  },
  pow(g) {
    roundRect(g, 0.04, 0.04, 0.92, 0.92, 0.14); fillStroke(g, '#2f6fe0');
    roundRect(g, 0.1, 0.1, 0.8, 0.8, 0.1); fillStroke(g, '#4b8cff', null);
    g.fillStyle = 'rgba(255,255,255,.3)'; roundRect(g, 0.14, 0.13, 0.72, 0.16, 0.06); g.fill();
    g.save(); g.scale(0.01, 0.01);
    g.fillStyle = '#fff'; g.strokeStyle = '#123a8a'; g.lineWidth = 6;
    g.font = '800 34px Fredoka, Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.strokeText('POW', 50, 56); g.fillText('POW', 50, 56);
    g.restore();
  },
  icicle(g) {
    roundRect(g, 0.12, 0.02, 0.76, 0.16, 0.06); fillStroke(g, '#d8f3ff');
    P(g, [0.16, 0.14, 0.84, 0.14, 0.5, 0.98]); fillStroke(g, '#9fdcff', '#2a6f9a', 0.045);
    P(g, [0.34, 0.16, 0.5, 0.16, 0.46, 0.7]); g.fillStyle = 'rgba(255,255,255,.7)'; g.fill();
    ell(g, 0.5, 0.36, 0.025, 0.05, '#1a3550', null); ell(g, 0.62, 0.36, 0.022, 0.045, '#1a3550', null);
  },
  mushroom(g) { mushroomDraw(g, '#e8413c'); },
  oneup(g) { mushroomDraw(g, '#27ae60'); },
  fireflower(g) {
    g.strokeStyle = '#1a1022'; g.lineWidth = 0.04;
    roundRect(g, 0.45, 0.55, 0.1, 0.4, 0.04); fillStroke(g, '#2e9d3a');
    g.beginPath(); g.ellipse(0.3, 0.78, 0.16, 0.07, -0.4, 0, 7); fillStroke(g, '#3fbf4a');
    g.beginPath(); g.ellipse(0.7, 0.78, 0.16, 0.07, 0.4, 0, 7); fillStroke(g, '#3fbf4a');
    ell(g, 0.5, 0.33, 0.4, 0.27, '#ff4d2e');
    ell(g, 0.5, 0.33, 0.29, 0.19, '#ffd84a', null);
    ell(g, 0.5, 0.33, 0.19, 0.12, '#fff7d6', null);
    ell(g, 0.44, 0.32, 0.025, 0.06, '#1a1022', null); ell(g, 0.56, 0.32, 0.025, 0.06, '#1a1022', null);
  },
  star(g) {
    star(g, 0.5, 0.54, 0.48, 0.21); fillStroke(g, '#ffd23f', '#b37400', 0.05);
    star(g, 0.5, 0.54, 0.34, 0.15); g.fillStyle = 'rgba(255,255,255,.25)'; g.fill();
    ell(g, 0.43, 0.5, 0.03, 0.07, '#1a1022', null); ell(g, 0.57, 0.5, 0.03, 0.07, '#1a1022', null);
  },
};

function mushroomDraw(g, cap) {
  roundRect(g, 0.24, 0.5, 0.52, 0.44, 0.16); fillStroke(g, '#fbe7c6');
  ell(g, 0.4, 0.68, 0.04, 0.09, '#1a1022', null); ell(g, 0.6, 0.68, 0.04, 0.09, '#1a1022', null);
  g.beginPath(); g.moveTo(0.04, 0.6); g.bezierCurveTo(0.0, 0.0, 1.0, 0.0, 0.96, 0.6); g.bezierCurveTo(0.7, 0.66, 0.3, 0.66, 0.04, 0.6); fillStroke(g, cap);
  ell(g, 0.5, 0.26, 0.15, 0.13, '#fff', null);
  ell(g, 0.15, 0.42, 0.08, 0.11, '#fff', null);
  ell(g, 0.85, 0.42, 0.08, 0.11, '#fff', null);
  g.beginPath(); g.ellipse(0.3, 0.2, 0.06, 0.03, -0.6, 0, 7); g.fillStyle = 'rgba(255,255,255,.55)'; g.fill();
}

// Petit plombier à casquette rouge (dessin original). frame: 0..3 pour l'animation de course.
function drawPlayer(g, frame = 0, running = false) {
  const leg = running ? Math.sin((frame / 4) * Math.PI * 2) * 0.09 : 0;
  // chaussures
  ell(g, 0.36 - leg, 0.95, 0.12, 0.05, '#6b3a1e');
  ell(g, 0.62 + leg, 0.95, 0.12, 0.05, '#6b3a1e');
  // jambes / salopette
  roundRect(g, 0.3 - leg * 0.5, 0.72, 0.15, 0.22, 0.05); fillStroke(g, '#2453c9');
  roundRect(g, 0.53 + leg * 0.5, 0.72, 0.15, 0.22, 0.05); fillStroke(g, '#2453c9');
  // bras (chemise rouge) + mains
  ell(g, 0.22, 0.6 + leg * 0.5, 0.08, 0.12, '#e3262e'); ell(g, 0.2, 0.7 + leg * 0.5, 0.06, 0.05, '#fff');
  ell(g, 0.78, 0.6 - leg * 0.5, 0.08, 0.12, '#e3262e'); ell(g, 0.8, 0.7 - leg * 0.5, 0.06, 0.05, '#fff');
  // torse
  roundRect(g, 0.26, 0.5, 0.48, 0.3, 0.12); fillStroke(g, '#e3262e');
  roundRect(g, 0.3, 0.6, 0.4, 0.2, 0.08); fillStroke(g, '#2453c9');
  g.strokeStyle = '#2453c9'; g.lineWidth = 0.06; g.beginPath(); g.moveTo(0.34, 0.62); g.lineTo(0.34, 0.5); g.moveTo(0.66, 0.62); g.lineTo(0.66, 0.5); g.stroke();
  ell(g, 0.36, 0.64, 0.025, 0.025, '#ffd84a', null); ell(g, 0.64, 0.64, 0.025, 0.025, '#ffd84a', null);
  // tête
  ell(g, 0.5, 0.32, 0.2, 0.18, '#ffd2a6');
  ell(g, 0.7, 0.33, 0.06, 0.06, '#ffd2a6'); // nez/oreille côté droit
  ell(g, 0.66, 0.36, 0.07, 0.055, '#ffbf8a', null); // nez
  // moustache
  g.beginPath(); g.moveTo(0.44, 0.42); g.quadraticCurveTo(0.56, 0.36, 0.72, 0.42); g.quadraticCurveTo(0.6, 0.47, 0.44, 0.44); g.closePath(); fillStroke(g, '#3a2112', null);
  ell(g, 0.57, 0.28, 0.025, 0.045, '#1a1022', null);
  // cheveux / pattes
  ell(g, 0.34, 0.34, 0.05, 0.08, '#3a2112', null);
  // casquette
  g.beginPath(); g.moveTo(0.28, 0.24); g.bezierCurveTo(0.3, 0.04, 0.72, 0.04, 0.72, 0.22); g.lineTo(0.84, 0.24); g.quadraticCurveTo(0.84, 0.28, 0.72, 0.27); g.lineTo(0.28, 0.27); g.closePath(); fillStroke(g, '#e3262e');
  ell(g, 0.5, 0.15, 0.06, 0.05, '#fff', null);
}

/* ---------- API ---------- */
// Dessine l'entité dans la case (X, Y) de taille s
export function drawEntity(g, id, X, Y, s) {
  const img = custom.get(id);
  if (img) { g.imageSmoothingEnabled = false; g.drawImage(img, X, Y, s, s); g.imageSmoothingEnabled = true; return; }
  const fn = DRAW[id];
  if (!fn) return false;
  g.save();
  g.translate(X + s * 0.04, Y + s * 0.04);
  g.scale(s * 0.92, s * 0.92);
  g.lineJoin = 'round'; g.lineCap = 'round';
  fn(g);
  g.restore();
  return true;
}

// Joueur : occupe 1 case de large sur 2 de haut, pieds en (X + s/2, footY)
export function drawPlayerSprite(g, cx, footY, s, frame, running) {
  const img = custom.get('player');
  const w = s * 1.25, h = s * 2.1;
  if (img) { g.imageSmoothingEnabled = false; g.drawImage(img, cx - w / 2, footY - h, w, h); g.imageSmoothingEnabled = true; return; }
  g.save();
  g.translate(cx - w / 2, footY - h);
  g.scale(w, h);
  g.lineJoin = 'round'; g.lineCap = 'round';
  // corrige l'épaisseur des contours (repère non carré)
  drawPlayer(g, frame, running);
  g.restore();
}

// Icône en data URL pour l'interface (listes, guide)
const iconCache = new Map();
export function iconURL(id, size = 48) {
  const k = `${id}:${size}:${custom.has(id)}`;
  if (iconCache.has(k)) return iconCache.get(k);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  drawEntity(c.getContext('2d'), id, 0, 0, size);
  const url = c.toDataURL();
  iconCache.set(k, url);
  return url;
}
export const SPRITE_IDS = [...Object.keys(DRAW), 'player'];
