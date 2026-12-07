/* Alien Artifact — G0698
 * Four unlabeled controls, three unseen fields, feedback only.
 */
'use strict';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');

const el = {
  moves: document.getElementById('moves'),
  resonance: document.getElementById('resonance'),
  bars: document.getElementById('bars'),
  controls: document.getElementById('controls'),
  overlay: document.getElementById('overlay'),
  oTitle: document.getElementById('overlay-title'),
  oBody: document.getElementById('overlay-body'),
  oBtn: document.getElementById('overlay-btn'),
};

const DIMS = ['FLUX', 'GRAV', 'ECHO'];
const TOLERANCE = 5;
const MAX_MOVES = 14;

const CONTROLS = [
  { id: 'A', glyph: '◐', vec: [16, -6, 4] },
  { id: 'B', glyph: '▲', vec: [-5, 15, 7] },
  { id: 'C', glyph: '✦', vec: [6, 7, -14] },
  { id: 'D', glyph: '◈', vec: [0, 0, 0] },
];

let W = 960;
let H = 360;

const state = {
  mode: 'ready', // ready | playing | won | lost
  states: [0, 0, 0, 0],
  secret: [0, 0, 0, 0],
  target: [40, 40, 40],
  current: [40, 40, 40],
  prevDist: [0, 0, 0],
  arrows: ['', '', ''],
  moves: MAX_MOVES,
  time: 0,
  pulse: 0,
  stars: [],
};

/* ---------------------------------------------------------------- model */

function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

function read(states) {
  return DIMS.map((_, j) => {
    let v = 40;
    for (let i = 0; i < CONTROLS.length; i++) v += states[i] * CONTROLS[i].vec[j];
    return clamp(Math.round(v), 4, 96);
  });
}

function dist(a, b) {
  return a.map((v, i) => Math.abs(v - b[i]));
}

function resonance() {
  const d = dist(state.current, state.target);
  const avg = d.reduce((s, v) => s + (100 - Math.min(100, v * 1.35)), 0) / d.length;
  return Math.round(avg);
}

function lockedFlags() {
  return dist(state.current, state.target).map((d) => d <= TOLERANCE);
}

/* ---------------------------------------------------------------- setup */

function resize() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = rect.width;
  H = rect.height;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  state.stars = Array.from({ length: 70 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: Math.random() * 1.3 + 0.2,
    a: 0.2 + Math.random() * 0.6,
    tw: Math.random() * Math.PI * 2,
  }));
}

function buildUi() {
  el.bars.innerHTML = DIMS.map(
    (name, i) =>
      '<div class="bar-row" id="row-' + i + '">' +
        '<span class="name">' + name + '</span>' +
        '<span class="track"><i id="fill-' + i + '"></i></span>' +
        '<span class="pct" id="pct-' + i + '">0%</span>' +
        '<span class="arrow" id="arrow-' + i + '"></span>' +
      '</div>'
  ).join('');

  el.controls.innerHTML = CONTROLS.map(
    (c, i) =>
      '<button class="ctrl" type="button" data-index="' + i + '">' +
        '<span class="glyph">' + c.glyph + '</span>' +
        '<span class="name">' + c.id + '</span>' +
        '<span class="pips" id="pips-' + i + '">' +
          '<span></span><span></span><span></span><span></span>' +
        '</span>' +
      '</button>'
  ).join('');

  el.controls.querySelectorAll('.ctrl').forEach((btn) => {
    btn.addEventListener('click', () => cycle(Number(btn.dataset.index)));
  });
}

function syncUi() {
  const flags = lockedFlags();
  const d = dist(state.current, state.target);

  DIMS.forEach((_, i) => {
    const score = Math.round(100 - Math.min(100, d[i] * 1.35));
    document.getElementById('fill-' + i).style.width = Math.max(2, score) + '%';
    document.getElementById('pct-' + i).textContent = score + '%';
    document.getElementById('row-' + i).classList.toggle('locked', flags[i]);
    const arrow = document.getElementById('arrow-' + i);
    arrow.textContent = state.arrows[i] === 'hot' ? '▲' : state.arrows[i] === 'cold' ? '▼' : '·';
    arrow.className = 'arrow ' + state.arrows[i];
  });

  CONTROLS.forEach((_, i) => {
    const pips = document.getElementById('pips-' + i).children;
    for (let p = 0; p < 4; p++) pips[p].classList.toggle('on', p <= state.states[i] - 1);
  });

  el.moves.textContent = String(Math.max(0, state.moves));
  el.resonance.textContent = resonance() + '%';
}

function showOverlay(title, body, button) {
  el.oTitle.textContent = title;
  el.oBody.innerHTML = body;
  el.oBtn.textContent = button;
  el.overlay.classList.remove('hidden');
}

function hideOverlay() {
  el.overlay.classList.add('hidden');
}

function startGame() {
  state.mode = 'playing';
  state.states = [0, 0, 0, 0];
  state.moves = MAX_MOVES;
  state.arrows = ['', '', ''];
  state.pulse = 0;

  // Secret state: reachable, and not already the player's starting point.
  let guard = 0;
  do {
    state.secret = CONTROLS.map(() => Math.floor(Math.random() * 4));
    guard++;
  } while (guard < 40 && (state.secret.every((v) => v === 0) ||
    state.secret.filter((v) => v > 0).length < 2));

  state.target = read(state.secret);
  state.current = read(state.states);
  state.prevDist = dist(state.current, state.target);

  syncUi();
  hideOverlay();
}

/* --------------------------------------------------------------- action */

function cycle(index) {
  if (state.mode !== 'playing') return;
  if (state.moves <= 0) return;

  state.states[index] = (state.states[index] + 1) % 4;
  state.moves -= 1;
  state.pulse = 1;

  state.current = read(state.states);
  const now = dist(state.current, state.target);

  state.arrows = now.map((v, i) => {
    if (v < state.prevDist[i]) return 'hot';
    if (v > state.prevDist[i]) return 'cold';
    return '';
  });
  state.prevDist = now;

  syncUi();

  if (now.every((v) => v <= TOLERANCE)) {
    state.mode = 'won';
    showOverlay(
      'Artifact synchronised',
      'All three fields locked with <b>' + (MAX_MOVES - state.moves) +
        '</b> control operations.<br />The artifact opens.',
      'Run it again'
    );
    return;
  }

  if (state.moves <= 0) {
    state.mode = 'lost';
    const solution = state.secret.map((v, i) => CONTROLS[i].id + '=' + v).join(' · ');
    showOverlay(
      'Fields destabilised',
      'You ran out of moves at <b>' + resonance() + '%</b> resonance.<br />' +
        'The true configuration was <b>' + solution + '</b>.',
      'Try again'
    );
  }
}

/* ----------------------------------------------------------------- draw */

function draw() {
  const time = state.time;

  const bg = ctx.createRadialGradient(W * 0.5, H * 0.45, 20, W * 0.5, H * 0.45, Math.max(W, H) * 0.75);
  bg.addColorStop(0, '#1a1236');
  bg.addColorStop(0.55, '#0c0820');
  bg.addColorStop(1, '#05030d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  for (const s of state.stars) {
    ctx.globalAlpha = s.a * (0.55 + 0.45 * Math.sin(time * 1.7 + s.tw));
    ctx.fillStyle = '#cfd0ff';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const cx = W / 2;
  const cy = H * 0.5;
  const res = resonance() / 100;
  const glow = 0.35 + res * 0.65;

  // Outer rings
  for (let i = 0; i < 3; i++) {
    const r = 78 + i * 26 + Math.sin(time * 0.9 + i) * 4;
    ctx.strokeStyle = 'rgba(164, 139, 255, ' + (0.10 + glow * 0.16) + ')';
    ctx.lineWidth = 1;
    ctx.setLineDash(i === 1 ? [10, 8] : []);
    ctx.beginPath();
    ctx.arc(cx, cy, r, time * (0.15 + i * 0.08), time * (0.15 + i * 0.08) + Math.PI * 1.7);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Orbiting shards
  for (let i = 0; i < 6; i++) {
    const a = time * 0.5 + (i / 6) * Math.PI * 2;
    const r = 108 + Math.sin(time + i) * 8;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.7);
    ctx.rotate(a);
    ctx.fillStyle = 'rgba(111, 240, 224, ' + (0.35 + glow * 0.4) + ')';
    ctx.fillRect(-4, -2, 8, 4);
    ctx.restore();
  }

  // Core
  const coreR = 44 + Math.sin(time * 2) * 2 + state.pulse * 6;
  const core = ctx.createRadialGradient(cx - 8, cy - 10, 4, cx, cy, coreR * 1.5);
  const hot = Math.round(120 + res * 100);
  core.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
  core.addColorStop(0.35, 'rgba(' + hot + ', ' + Math.round(160 + res * 60) + ', 255, 0.8)');
  core.addColorStop(1, 'rgba(60, 30, 120, 0.05)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, coreR * 1.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(12, 6, 28, 0.85)';
  ctx.beginPath();
  ctx.arc(cx, cy, coreR * 0.78, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(200, 190, 255, ' + (0.4 + glow * 0.5) + ')';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, coreR * 0.78, 0, Math.PI * 2);
  ctx.stroke();

  // Glyph spikes
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + time * 0.2;
    ctx.strokeStyle = 'rgba(164, 139, 255, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * coreR * 0.95, cy + Math.sin(a) * coreR * 0.95);
    ctx.lineTo(cx + Math.cos(a) * coreR * 1.2, cy + Math.sin(a) * coreR * 1.2);
    ctx.stroke();
  }

  // Resonance percentage in the core
  ctx.fillStyle = 'rgba(233, 232, 255, 0.92)';
  ctx.font = '600 20px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(resonance() + '%', cx, cy + 6);

  // Scanlines
  ctx.globalAlpha = 0.05;
  ctx.fillStyle = '#a48bff';
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
  ctx.globalAlpha = 1;

  state.pulse = Math.max(0, state.pulse - 0.04);
}

/* ----------------------------------------------------------------- loop */

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  state.time += dt;
  draw();
  requestAnimationFrame(frame);
}

/* ---------------------------------------------------------------- input */

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && state.mode !== 'playing') {
    e.preventDefault();
    el.oBtn.click();
    return;
  }
  const n = Number(e.key);
  if (n >= 1 && n <= 4) {
    e.preventDefault();
    cycle(n - 1);
  }
});

el.oBtn.addEventListener('click', startGame);
window.addEventListener('resize', resize);

buildUi();
resize();
state.target = read(state.secret);
state.current = read(state.states);
state.prevDist = dist(state.current, state.target);
syncUi();
requestAnimationFrame(frame);
