/* Alien Artifact — G0698
 * Four unlabeled controls, three unseen fields, feedback only.
 */
'use strict';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');

const el = {
  moves: document.getElementById('moves'),
  resonance: document.getElementById('resonance'),
  artifact: document.getElementById('artifact'),
  score: document.getElementById('score'),
  best: document.getElementById('best'),
  bars: document.getElementById('bars'),
  controls: document.getElementById('controls'),
  overlay: document.getElementById('overlay'),
  oTitle: document.getElementById('overlay-title'),
  oBody: document.getElementById('overlay-body'),
  oBtn: document.getElementById('overlay-btn'),
};

const DIMS = ['FLUX', 'GRAV', 'ECHO'];
const MAX_MOVES = 14;

// A run is five artifacts; each one locks tighter and grants fewer operations.
const ARTIFACTS = [
  { tolerance: 5, moves: 14, name: 'Artifact I' },
  { tolerance: 4, moves: 13, name: 'Artifact II' },
  { tolerance: 3, moves: 12, name: 'Artifact III' },
  { tolerance: 2, moves: 11, name: 'Artifact IV' },
  { tolerance: 1, moves: 10, name: 'Artifact V' },
];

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
  tolerance: 5,
  artifact: 0,
  score: 0,
  time: 0,
  pulse: 0,
  shake: 0,
  stars: [],
  parts: [],
  floats: [],
  freeze: 0,
};

/* ------------------------------------------------ persisted progression */

const STORE_KEY = 'gamehub:g0698:v2';
const prefs = (() => {
  try {
    return Object.assign({ best: 0, muted: false, plays: 0 }, JSON.parse(localStorage.getItem(STORE_KEY)) || {});
  } catch (e) {
    return { best: 0, muted: false, plays: 0 };
  }
})();

function savePrefs() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(prefs)); } catch (e) { /* storage blocked */ }
}

function commitScore(score) {
  prefs.plays += 1;
  const record = score > prefs.best;
  if (record) prefs.best = score;
  savePrefs();
  return record;
}

function ratingHtml(score) {
  const stars = score >= 3000 ? 3 : score >= 1800 ? 2 : 1;
  const label = stars === 3 ? 'Artifact reader' : stars === 2 ? 'Field analyst' : 'First contact';
  return '<span class="rating">' + '★'.repeat(stars) + '☆'.repeat(3 - stars) + ' · ' + label + '</span><br />';
}

let audio = null;
function tone(freq, dur, type, gain) {
  if (prefs.muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const amp = audio.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(50, freq * 0.7), t + dur);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain || 0.06, t + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(audio.destination);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  } catch (e) { /* audio unavailable */ }
}

const sfx = {
  tick: () => tone(480, 0.07, 'square', 0.04),
  better: () => tone(760, 0.1, 'sine', 0.05),
  lock: () => { tone(700, 0.14, 'sine', 0.06); setTimeout(() => tone(1050, 0.18, 'sine', 0.05), 100); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'sine', 0.06), i * 110)),
  lose: () => [330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'sawtooth', 0.06), i * 140)),
};

let paused = false;
let nextPending = false;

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
  return dist(state.current, state.target).map((d) => d <= state.tolerance);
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
  if (el.artifact) el.artifact.textContent = Math.min(state.artifact + 1, ARTIFACTS.length) + ' / ' + ARTIFACTS.length;
  if (el.score) el.score.textContent = String(state.score);
  if (el.best) el.best.textContent = String(prefs.best);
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
  state.artifact = 0;
  state.score = 0;
  startArtifact();
}

function startArtifact() {
  const cfg = ARTIFACTS[state.artifact];
  state.tolerance = cfg.tolerance;
  state.mode = 'playing';
  state.states = [0, 0, 0, 0];
  state.moves = cfg.moves;
  state.arrows = ['', '', ''];
  state.pulse = 0;
  state.parts = [];
  state.floats = [];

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
  if (paused) return;
  if (state.moves <= 0) return;

  state.states[index] = (state.states[index] + 1) % 4;
  state.moves -= 1;
  state.pulse = 1;
  sfx.tick();

  state.current = read(state.states);
  const now = dist(state.current, state.target);

  let improved = false;
  state.arrows = now.map((v, i) => {
    if (v < state.prevDist[i]) { improved = true; return 'hot'; }
    if (v > state.prevDist[i]) return 'cold';
    return '';
  });
  state.prevDist = now;
  if (improved) sfx.better();

  syncUi();

  if (now.every((v) => v <= state.tolerance)) {
    const cfg = ARTIFACTS[state.artifact];
    const points = 150 + state.moves * 40 + resonance() * 2;
    state.score += points;
    state.shake = 10;
    state.freeze = 0.05;
    burst(W / 2, H * 0.5, '#a48bff', 18, 220);
    state.floats.push({ x: W / 2, y: H * 0.5 - 30, text: '+' + points, life: 0.9, max: 0.9, color: '#a48bff', vy: -60 });
    state.mode = 'won';
    sfx.lock();
    if (window.__metaComplete) window.__metaComplete(state.artifact, state.moves >= 3 ? 3 : state.moves >= 0 ? 2 : 1);

    if (window.__metaEndless) {
      const last = ARTIFACTS[state.artifact];
      ARTIFACTS.push({ name: 'Artifact ' + (ARTIFACTS.length + 1), tolerance: Math.max(2, last.tolerance - 1), moves: Math.max(8, last.moves - 1) });
      state.artifact += 1;
      startArtifact();
      return;
    }

    if (state.artifact < ARTIFACTS.length - 1) {
      nextPending = true;
      showOverlay(
        cfg.name + ' synchronised',
        'All three fields locked with <b>' + state.moves + '</b> operations to spare · <b>+' +
          points + '</b> pts.<br />Run score <b>' + state.score + '</b>.<br />' +
          'The next artifact locks tighter: tolerance <b>±' + ARTIFACTS[state.artifact + 1].tolerance +
          '</b> in <b>' + ARTIFACTS[state.artifact + 1].moves + '</b> moves.',
        'Open ' + ARTIFACTS[state.artifact + 1].name
      );
    } else {
      const record = commitScore(state.score);
      nextPending = false;
      sfx.win();
      state.shake = 14;
      state.freeze = 0.1;
      burst(W / 2, H * 0.5, '#a48bff', 26, 260);
      state.floats.push({ x: W / 2, y: H * 0.5 - 30, text: 'COMPLETE', life: 1.0, max: 1.0, color: '#a48bff', vy: -60 });
      showOverlay(
        'Artifact network synchronised',
        ratingHtml(state.score) + 'All five artifacts locked with <b>' + state.score +
          '</b> points.<br />' +
          (record ? 'New personal best!' : 'Personal best <b>' + prefs.best + '</b>.') +
          '<br />The chamber opens to the noise of something arriving.',
        'Run it again'
      );
    }
    return;
  }

  if (state.moves <= 0) {
    state.mode = 'lost';
    const record = commitScore(state.score);
    sfx.lose();
    state.shake = 16;
    state.freeze = 0.12;
    burst(W / 2, H * 0.5, '#ff6b6b', 22, 240);
    const solution = state.secret.map((v, i) => CONTROLS[i].id + '=' + v).join(' · ');
    showOverlay(
      'Fields destabilised',
      'You ran out of moves at <b>' + resonance() + '%</b> resonance on ' +
        ARTIFACTS[state.artifact].name + '.<br />Run score <b>' + state.score + '</b>.<br />' +
        (record ? 'New personal best!' : 'Personal best <b>' + prefs.best + '</b>.') +
        '<br />The true configuration was <b>' + solution + '</b>.',
      'Try again'
    );
  }
}

/* ----------------------------------------------------------------- draw */

function burst(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.4 + Math.random() * 0.6);
    state.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, size: 1.5 + Math.random() * 2.5, color, life: 0.5 + Math.random() * 0.3, max: 0.8 });
  }
}

function draw() {
  state.shake = Math.max(0, state.shake - 0.5);
  ctx.save();
  if (!prefs.reducedMotion && state.shake > 0.3) ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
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

  for (const p of state.parts) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of state.floats) {
    const a = Math.max(0, f.life / f.max);
    ctx.globalAlpha = a;
    ctx.fillStyle = f.color;
    ctx.font = '700 18px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  state.pulse = Math.max(0, state.pulse - 0.04);
  ctx.restore();
}

/* ----------------------------------------------------------------- loop */

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state.freeze > 0) {
    state.freeze = Math.max(0, state.freeze - dt);
  } else if (!paused) {
    state.time += dt;
    for (const p of state.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 380 * dt; p.life -= dt; }
    state.parts = state.parts.filter((p) => p.life > 0);
    for (const f of state.floats) { f.y += f.vy * dt; f.vy += 40 * dt; f.life -= dt; }
    state.floats = state.floats.filter((f) => f.life > 0);
  }
  draw();
  if (paused) drawPausedFrame();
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

el.oBtn.addEventListener('click', () => {
  if (nextPending) {
    nextPending = false;
    state.artifact += 1;
    startArtifact();
    return;
  }
  startGame();
});
window.addEventListener('resize', resize);
buildUi();
resize();
state.target = read(state.secret);
state.current = read(state.states);
state.prevDist = dist(state.current, state.target);
syncUi();
requestAnimationFrame(frame);
/* ------------------------------------------------------- system controls */

const btnPause = document.getElementById('btn-pause');
const btnMute = document.getElementById('btn-mute');

function paintControls() {
  if (btnPause) {
    btnPause.textContent = paused ? 'Resume' : 'Pause';
    btnPause.classList.toggle('is-on', paused);
    btnPause.setAttribute('aria-pressed', String(paused));
  }
  if (btnMute) {
    btnMute.textContent = prefs.muted ? 'Sound off' : 'Sound on';
    btnMute.classList.toggle('is-on', !prefs.muted);
    btnMute.setAttribute('aria-pressed', String(!prefs.muted));
  }
}

function togglePause() {
  if (!paused && state.mode !== 'playing') return;
  paused = !paused;
  paintControls();
}

function toggleMute() {
  prefs.muted = !prefs.muted;
  savePrefs();
  paintControls();
}

function drawPausedFrame() {
  ctx.fillStyle = 'rgba(5, 3, 13, 0.7)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e9e8ff';
  ctx.font = '700 30px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('PAUSED', W / 2, H / 2 - 8);
  ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(233, 232, 255, 0.72)';
  ctx.fillText('P or Esc resumes · R restarts · M mutes', W / 2, H / 2 + 22);
}

btnPause.addEventListener('click', togglePause);
btnMute.addEventListener('click', toggleMute);

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyP' || e.code === 'Escape') {
    e.preventDefault();
    togglePause();
  } else if (e.code === 'KeyM') {
    toggleMute();
  } else if (e.code === 'KeyR') {
    e.preventDefault();
    paused = false;
    nextPending = false;
    startGame();
    paintControls();
  }
});

paintControls();

/* ---------------------------------------------------- Tier 1: pause on blur */
document.addEventListener('visibilitychange', () => { if (document.hidden && typeof paused !== 'undefined' && !paused && typeof togglePause === 'function') togglePause(); });
window.addEventListener('blur', () => { if (typeof paused !== 'undefined' && !paused && typeof togglePause === 'function') togglePause(); });

/* ---------------------------------------------------- Tier 1: touch controls wiring */
(function wireTouchControls() {
  const buttons = document.querySelectorAll('.touch-controls button[data-code]');
  if (!buttons.length) return;
  buttons.forEach((btn) => {
    const code = btn.getAttribute('data-code');
    const key = code === 'Space' ? ' ' : code.replace('Digit', '');
    const fire = (type) => {
      const ev = new KeyboardEvent(type, { code, key, bubbles: true });
      window.dispatchEvent(ev);
      if (type === 'keydown' && ['Space'].includes(code)) {
        // also click primary overlay button if present
        const ob = document.getElementById('overlay-btn');
        if (ob && !ob.disabled) ob.click();
      }
    };
    btn.addEventListener('touchstart', (e) => { e.preventDefault(); fire('keydown'); btn.classList.add('is-on'); }, { passive: false });
    btn.addEventListener('touchend', (e) => { e.preventDefault(); fire('keyup'); btn.classList.remove('is-on'); }, { passive: false });
    btn.addEventListener('touchcancel', () => { fire('keyup'); btn.classList.remove('is-on'); });
    // mouse fallback for testing
    btn.addEventListener('mousedown', (e) => { e.preventDefault(); fire('keydown'); });
    btn.addEventListener('mouseup', () => fire('keyup'));
    btn.addEventListener('mouseleave', () => fire('keyup'));
  });
})();

/* ---------------------------------------------------- Tier 2: settings & accessibility */
(function initSettings() {
  const panel = document.getElementById('settings');
  const openBtn = document.getElementById('btn-settings');
  if (!panel || !openBtn) return;
  const motion = document.getElementById('opt-motion');
  const resetBtn = document.getElementById('opt-reset');
  const closeBtn = document.getElementById('opt-close');
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  if (typeof prefs !== 'undefined' && prefs.reducedMotion === undefined) {
    prefs.reducedMotion = !!(mq && mq.matches);
    try { savePrefs(); } catch (e) { /* storage blocked */ }
  }
  if (motion) motion.checked = !!(typeof prefs !== 'undefined' && prefs.reducedMotion);

  let wasPlaying = false;
  openBtn.addEventListener('click', () => {
    wasPlaying = (typeof paused !== 'undefined' && !paused && typeof togglePause === 'function');
    if (wasPlaying) togglePause();
    panel.classList.remove('hidden');
  });
  if (closeBtn) closeBtn.addEventListener('click', () => {
    panel.classList.add('hidden');
    if (wasPlaying && typeof paused !== 'undefined' && paused && typeof togglePause === 'function') togglePause();
    wasPlaying = false;
  });
  if (motion) motion.addEventListener('change', () => {
    prefs.reducedMotion = motion.checked;
    try { savePrefs(); } catch (e) { /* storage blocked */ }
  });
  if (resetBtn) resetBtn.addEventListener('click', () => {
    prefs.best = 0;
    try { savePrefs(); } catch (e) { /* storage blocked */ }
    const b = document.getElementById('best');
    if (b) b.textContent = '0';
    if (typeof syncHud === 'function') { try { syncHud(); } catch (e) { /* noop */ } }
    resetBtn.textContent = 'Best reset';
    setTimeout(() => { resetBtn.textContent = 'Reset best score'; }, 1200);
  });
})();

/* ------------------------------------------------------- Tier 3: levels & endless */
window.__LEVELS = ARTIFACTS.map(function (a) { return a.name; });
window.__startLevel = function (i) { window.__metaEndless = false; state.artifact = i; startArtifact(); hideOverlay(); };
window.__startEndless = function () { window.__metaEndless = true; startGame(); };
