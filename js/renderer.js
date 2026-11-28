// Rendu canvas du niveau : décor, sol, blocs note, entités, caméra, tête de lecture.
import { LEVEL_ROWS, VIEW_COLS, noteName } from './smm.js';
import { drawEntity, drawPlayerSprite } from './sprites.js';

export class LevelView {
  constructor(canvas, minimap) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.mini = minimap;
    this.mg = minimap.getContext('2d');
    this.ts = 22;            // taille d'un bloc en px CSS
    this.scroll = 0;         // colonne la plus à gauche visible (float)
    this.level = null;
    this.hover = null;
    this.playX = null;       // position de la ligne de chargement
    this.showGrid = true;
    this.focus = null;
    this.highlight = new Map(); // "x,y" -> instant d'activation
    this.onHover = null;
    this.onClickNote = null;
    this._bind();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.resize();
  }

  setLevel(level) { this.level = level; this.index = new Map(level.notes.map((n) => [`${n.x},${n.y}`, n])); this.draw(); this.drawMini(); }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    const wrap = this.c.parentElement;
    const w = wrap.clientWidth;
    this.ts = Math.max(12, Math.min(30, Math.floor((wrap.clientHeight || 560) / LEVEL_ROWS)));
    const h = Math.max(this.ts * LEVEL_ROWS, wrap.clientHeight || 0);
    this.c.style.width = `${w}px`; this.c.style.height = `${h}px`;
    this.c.width = w * dpr; this.c.height = h * dpr;
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const mw = this.mini.parentElement.clientWidth;
    this.mini.style.width = `${mw}px`; this.mini.width = mw * dpr; this.mini.height = 54 * dpr; this.mini.style.height = '54px';
    this.mg.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw(); this.drawMini();
  }

  get viewCols() { return this.c.clientWidth / this.ts; }
  clampScroll() { const max = Math.max(0, (this.level?.width || 0) - this.viewCols + 1); this.scroll = Math.max(0, Math.min(max, this.scroll)); }
  scrollTo(x, center = true) { this.scroll = center ? x - this.viewCols * 0.55 : x; this.clampScroll(); this.draw(); this.drawMini(); }

  _bind() {
    let drag = null;
    this.c.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, s: this.scroll, moved: false }; this.c.setPointerCapture(e.pointerId); });
    this.c.addEventListener('pointermove', (e) => {
      const r = this.c.getBoundingClientRect();
      if (drag) {
        const dx = (e.clientX - drag.x) / this.ts;
        if (Math.abs(e.clientX - drag.x) > 3) drag.moved = true;
        this.scroll = drag.s - dx; this.clampScroll(); this.draw(); this.drawMini();
      }
      const col = Math.floor(this.scroll + (e.clientX - r.left) / this.ts);
      const row = Math.floor((this.c.clientHeight - (e.clientY - r.top)) / this.ts);
      const prev = this.hover;
      this.hover = { col, row, px: e.clientX - r.left, py: e.clientY - r.top };
      if (!prev || prev.col !== col || prev.row !== row) { this.draw(); this.onHover?.(this.noteAt(col, row), this.hover); }
    });
    this.c.addEventListener('pointerup', (e) => {
      if (drag && !drag.moved && this.hover) {
        const n = this.noteAt(this.hover.col, this.hover.row);
        this.onClickNote?.(n, this.hover.col);
      }
      drag = null;
    });
    this.c.addEventListener('pointerleave', () => { this.hover = null; this.draw(); this.onHover?.(null); });
    this.c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.scroll += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / this.ts;
      this.clampScroll(); this.draw(); this.drawMini();
    }, { passive: false });
    const miniJump = (e) => {
      if (!this.level) return;
      const r = this.mini.getBoundingClientRect();
      this.scrollTo(((e.clientX - r.left) / r.width) * this.level.width);
    };
    let md = false;
    this.mini.addEventListener('pointerdown', (e) => { md = true; this.mini.setPointerCapture(e.pointerId); miniJump(e); });
    this.mini.addEventListener('pointermove', (e) => md && miniJump(e));
    this.mini.addEventListener('pointerup', () => { md = false; });
  }

  noteAt(col, row) {
    if (!this.index) return null;
    return this.index.get(`${col},${row}`) || this.index.get(`${col},${row - 1}`) || null;
  }

  flash(note) { this.highlight.set(`${note.x},${note.y}`, performance.now()); }

  /* ---------- dessin ---------- */
  draw() {
    const g = this.g, ts = this.ts, W = this.c.clientWidth, H = this.c.clientHeight;
    const L = this.level;
    g.clearRect(0, 0, W, H);
    if (!L) return;
    const { theme, style, night } = L.look;
    const sky = night ? theme.night.sky : theme.sky;
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, sky[0]); grad.addColorStop(1, sky[1]);
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    this._backdrop(g, W, H, theme, night);

    const x0 = Math.floor(this.scroll), x1 = Math.ceil(this.scroll + W / ts) + 1;
    const sx = (x) => (x - this.scroll) * ts;
    const sy = (row) => H - (row + 1) * ts;

    // zone hors niveau
    if (sx(L.width) < W) { g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(sx(L.width), 0, W - sx(L.width), H); }

    // grille
    if (this.showGrid) {
      g.strokeStyle = night || ['underground', 'castle', 'ghost'].includes(theme.id) ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.07)';
      g.lineWidth = 1;
      g.beginPath();
      for (let x = x0; x <= x1; x++) { g.moveTo(Math.round(sx(x)) + 0.5, 0); g.lineTo(Math.round(sx(x)) + 0.5, H); }
      for (let r = 0; r <= LEVEL_ROWS; r++) { g.moveTo(0, Math.round(H - r * ts) + 0.5); g.lineTo(W, Math.round(H - r * ts) + 0.5); }
      g.stroke();
      // repères tous les 10 blocs
      g.fillStyle = 'rgba(255,255,255,.75)';
      g.font = `600 ${Math.max(9, ts * 0.42)}px Inter, system-ui, sans-serif`;
      g.textAlign = 'left'; g.textBaseline = 'top';
      for (let x = Math.ceil(x0 / 10) * 10; x <= x1; x += 10) {
        g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(sx(x), 0, 1, H);
        g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(sx(x) + 2, 2, ts * 1.5, ts * 0.6);
        g.fillStyle = '#fff'; g.fillText(String(x), sx(x) + 4, 3);
      }
    }

    // au-dessus du plafond du niveau
    if (sy(LEVEL_ROWS - 1) > 0) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 0, W, sy(LEVEL_ROWS - 1)); }

    // sol + couloir joueur
    for (let x = Math.max(0, x0); x <= Math.min(L.width - 1, x1); x++) this._ground(g, sx(x), sy(0), ts, theme, style, L, x);
    // départ / arrivée
    this._startGoal(g, sx, sy, ts, L);
    // segments de défilement personnalisé
    if (L.segments?.length > 1) {
      for (const s of L.segments) {
        const X = sx(s.x0);
        g.fillStyle = 'rgba(255,214,10,.9)';
        g.fillRect(X - 1, sy(2), 3, ts * 2);
        g.beginPath(); g.arc(X, sy(2), ts * 0.28, 0, Math.PI * 2); g.fill();
      }
    }

    // blocs + entités
    const now = performance.now();
    for (const n of L.notes) {
      if (n.x < x0 - 1 || n.x > x1) continue;
      const fl = this.highlight.get(`${n.x},${n.y}`);
      const age = fl ? (now - fl) / 350 : 1;
      if (n.cloud != null) this._cloud(g, sx(n.x), sy(n.cloud), ts, style);
      this._noteBlock(g, sx(n.x), sy(n.y), ts, style, age < 1 ? age : null);
      this._entity(g, sx(n.x), sy(n.y + 1) - (age < 1 ? Math.sin(age * Math.PI) * ts * 0.6 : 0), ts, L.entities[n.entity]);
    }

    // écran en cours de construction (onglet Construire)
    if (this.focus) {
      const a = sx(this.focus[0]), b = sx(this.focus[1]);
      g.fillStyle = 'rgba(8,6,14,.55)';
      g.fillRect(0, 0, Math.max(0, a), H);
      g.fillRect(b, 0, Math.max(0, W - b), H);
      g.strokeStyle = '#ff8fd2'; g.lineWidth = 3;
      g.strokeRect(a + 1.5, 1.5, b - a - 3, H - 3);
    }

    // caméra + ligne de chargement
    if (this.playX != null) {
      const loadX = sx(this.playX);
      const camRight = loadX - ts * 1.5;
      const camLeft = camRight - VIEW_COLS * ts;
      g.fillStyle = 'rgba(255,255,255,.07)';
      g.fillRect(camLeft, 0, VIEW_COLS * ts, H);
      g.strokeStyle = 'rgba(255,255,255,.5)'; g.setLineDash([6, 6]); g.lineWidth = 1.5;
      g.strokeRect(camLeft + 0.5, 0.5, VIEW_COLS * ts, H - 1); g.setLineDash([]);
      g.fillStyle = '#ffd60a'; g.fillRect(loadX - 1, 0, 3, H);
      this._player(g, camLeft + VIEW_COLS * ts * 0.4, this._footY(sy, ts, L), ts, true);
    } else {
      this._player(g, sx(1.5), this._footY(sy, ts, L), ts, false);
    }

    // survol
    if (this.hover && this.hover.row >= 0 && this.hover.row < LEVEL_ROWS) {
      g.strokeStyle = '#ffd60a'; g.lineWidth = 2;
      g.strokeRect(sx(this.hover.col) + 1, sy(this.hover.row) + 1, ts - 2, ts - 2);
      g.fillStyle = 'rgba(255,214,10,.10)';
      g.fillRect(sx(this.hover.col), 0, ts, H);
    }
  }

  _backdrop(g, W, H, theme, night) {
    const par = this.scroll * this.ts * 0.3;
    g.fillStyle = theme.deco;
    g.globalAlpha = night ? 0.25 : 0.45;
    const base = H - this.ts * 1;
    for (let i = -1; i < W / 260 + 2; i++) {
      const x = i * 260 - (par % 260);
      g.beginPath();
      g.ellipse(x + 130, base, 150, this.ts * 5.5, 0, Math.PI, 0);
      g.fill();
    }
    if (['ground', 'sky', 'snow', 'desert', 'airship'].includes(theme.id)) {
      g.fillStyle = night ? 'rgba(255,255,255,.8)' : 'rgba(255,255,255,.85)';
      g.globalAlpha = night ? 0.5 : 0.8;
      const p2 = this.scroll * this.ts * 0.15;
      for (let i = -1; i < W / 340 + 2; i++) {
        const x = i * 340 - (p2 % 340) + 60, y = this.ts * (3 + (i % 3));
        if (night) { g.beginPath(); g.arc(x, y, 1.6, 0, 7); g.fill(); g.beginPath(); g.arc(x + 120, y + 40, 1.2, 0, 7); g.fill(); continue; }
        g.beginPath(); g.arc(x, y, this.ts * 0.9, 0, 7); g.arc(x + this.ts, y - this.ts * 0.4, this.ts * 1.1, 0, 7); g.arc(x + this.ts * 2.1, y, this.ts * 0.85, 0, 7); g.fill();
      }
    }
    g.globalAlpha = 1;
  }

  _footY(sy, ts, L) { return sy(0) - (L.method.id.includes('conv') ? ts * 0.35 : L.method.id.startsWith('lift') ? ts * 0.4 : 0); }

  _ground(g, X, Y, ts, theme, style, L, x) {
    const [top, deep] = theme.ground;
    g.fillStyle = deep; g.fillRect(X, Y, ts + 0.5, ts);
    g.fillStyle = top; g.fillRect(X, Y, ts + 0.5, Math.max(3, ts * 0.28));
    if (style.pixel) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(X + ts - 2, Y, 2, ts); g.fillRect(X, Y + ts - 2, ts, 2); }
    const m = L.method;
    if (x >= L.x0 - 4 && x < L.width - 4) {
      if (m.id.includes('conv')) {
        g.fillStyle = '#2b2b2b'; g.fillRect(X, Y - ts * 0.35, ts + 0.5, ts * 0.35);
        g.fillStyle = m.id.includes('fast') ? '#ff9f1c' : '#ffd60a';
        g.beginPath(); g.moveTo(X + ts * 0.3, Y - ts * 0.3); g.lineTo(X + ts * 0.65, Y - ts * 0.17); g.lineTo(X + ts * 0.3, Y - ts * 0.04); g.fill();
      } else if (m.kind === 'locked' && m.id.startsWith('lift')) {
        g.strokeStyle = '#3a3a3a'; g.lineWidth = 2; g.beginPath(); g.moveTo(X, Y - ts * 0.15); g.lineTo(X + ts, Y - ts * 0.15); g.stroke();
      }
    }
  }

  _startGoal(g, sx, sy, ts, L) {
    // départ
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(sx(0), 0, ts * 3, sy(0));
    g.fillStyle = '#fff'; g.font = `700 ${ts * 0.5}px Inter, sans-serif`; g.textAlign = 'center';
    g.fillText('DÉPART', sx(1.5), sy(4));
    // début de la musique
    g.fillStyle = 'rgba(48,209,88,.9)'; g.fillRect(sx(L.x0), sy(LEVEL_ROWS - 1), 2, sy(0) - sy(LEVEL_ROWS - 1));
    g.fillText('♪ début', sx(L.x0) + ts * 1.3, sy(LEVEL_ROWS - 1) + 2);
    // drapeau
    const gx = sx(L.width - 3) + ts / 2;
    g.fillStyle = '#e0e0e0'; g.fillRect(gx - 2, sy(11), 4, sy(0) - sy(11));
    g.fillStyle = '#30d158'; g.beginPath(); g.moveTo(gx + 2, sy(11) + 2); g.lineTo(gx + ts * 1.6, sy(11) + ts * 0.6); g.lineTo(gx + 2, sy(11) + ts * 1.2); g.fill();
    g.fillStyle = '#fff'; g.fillText('ARRIVÉE', gx, sy(12));
  }

  _noteBlock(g, X, Y, ts, style, flash) {
    const pad = 1;
    if (style.pixel) {
      g.fillStyle = '#000'; g.fillRect(X + pad, Y + pad, ts - pad * 2, ts - pad * 2);
      g.fillStyle = flash != null ? '#fff6b0' : '#f4f4f4'; g.fillRect(X + pad + 1, Y + pad + 1, ts - pad * 2 - 2, ts - pad * 2 - 2);
      g.fillStyle = '#c8c8c8'; g.fillRect(X + pad + 1, Y + ts - pad - 4, ts - pad * 2 - 2, 3);
    } else {
      const r = ts * 0.18;
      g.fillStyle = flash != null ? '#fff6b0' : '#fafafa';
      roundRect(g, X + pad, Y + pad, ts - pad * 2, ts - pad * 2, r); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1; g.stroke();
    }
    g.fillStyle = '#222'; g.font = `700 ${ts * 0.62}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('♪', X + ts / 2, Y + ts / 2 + 1);
  }

  _cloud(g, X, Y, ts, style) {
    g.save();
    g.fillStyle = '#ffffff'; g.strokeStyle = 'rgba(40,60,110,.55)'; g.lineWidth = Math.max(1, ts * 0.06);
    g.beginPath();
    g.arc(X + ts * 0.28, Y + ts * 0.58, ts * 0.24, Math.PI * 0.5, Math.PI * 1.5);
    g.arc(X + ts * 0.5, Y + ts * 0.4, ts * 0.27, Math.PI, Math.PI * 2);
    g.arc(X + ts * 0.72, Y + ts * 0.58, ts * 0.24, Math.PI * 1.5, Math.PI * 0.5);
    g.closePath(); g.fill(); g.stroke();
    if (ts > 14) {
      g.fillStyle = '#1a1022';
      g.fillRect(X + ts * 0.4, Y + ts * 0.45, ts * 0.05, ts * 0.12);
      g.fillRect(X + ts * 0.55, Y + ts * 0.45, ts * 0.05, ts * 0.12);
    }
    g.restore();
  }

  _entity(g, X, Y, ts, ent) {
    if (drawEntity(g, ent.id, X, Y, ts)) return;
    g.fillStyle = ent.color;
    g.beginPath(); g.ellipse(X + ts / 2, Y + ts / 2, ts * 0.42, ts * 0.4, 0, 0, Math.PI * 2); g.fill();
  }

  _player(g, cx, footY, ts, running) {
    const frame = Math.floor(performance.now() / 90) % 4;
    drawPlayerSprite(g, cx, footY, ts, frame, running);
  }

  drawMini() {
    const g = this.mg, L = this.level;
    const W = this.mini.clientWidth, H = 54;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#0f1117'; g.fillRect(0, 0, W, H);
    if (!L) return;
    const k = W / L.width;
    const rowH = (H - 6) / LEVEL_ROWS;
    for (const n of L.notes) {
      g.fillStyle = L.entities[n.entity].color;
      g.fillRect(n.x * k, H - 4 - (n.y + 2) * rowH, Math.max(1.5, k), Math.max(1.5, rowH * 2));
    }
    g.fillStyle = '#3a3f4b'; g.fillRect(0, H - 4, W, 4);
    if (L.segments?.length > 1) {
      const colors = { 'as-slow': '#64d2ff', 'as-medium': '#ffd60a', 'as-fast': '#ff453a' };
      for (const s of L.segments) { g.fillStyle = colors[s.methodId] || '#888'; g.fillRect(s.x0 * k, H - 4, (s.x1 - s.x0) * k, 4); }
    }
    g.strokeStyle = '#ffd60a'; g.lineWidth = 1.5;
    g.strokeRect(this.scroll * k + 0.5, 0.5, this.viewCols * k, H - 1);
    if (this.playX != null) { g.fillStyle = '#ffd60a'; g.fillRect(this.playX * k - 1, 0, 2, H); }
  }
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function isLight(hex) {
  const v = parseInt(hex.slice(1), 16);
  const r = (v >> 16) & 255, gg = (v >> 8) & 255, b = v & 255;
  return (r * 299 + gg * 587 + b * 114) / 1000 > 160;
}
export { noteName };
