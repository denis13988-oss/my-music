/* «Комната» → стол справа от тумбы: монитор с визуализацией, аквариум, плазменный шар, лава-лампа, неоновая вывеска, сабвуфер.
   Отдельный модуль: сервер подклеивает его в конец /room.js (pc/room_desk.go), поэтому window.Room уже есть.
   В файлы уголка не вмешивается: свой узел в .rm-world (возвращается после каждой перерисовки сцены),
   свой анализатор звука от window.mmOut, свои настройки в localStorage 'roomDesk'.
   Вся графика нарисована здесь (CSS/SVG/canvas), внешних картинок нет. */
(function () {
'use strict';
if (window.RoomDesk || !window.Room) return;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const E = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const base = () => (typeof BASE === 'string' ? BASE : '');
const lowfx = () => !!window.LOWFX || document.documentElement.classList.contains('lowfx');
const trR = s => { try { return typeof I18N !== 'undefined' && I18N.tr ? I18N.tr(s) : s; } catch (e) { return s; } };
const OL = '#1b1623';
const isPlaying = () => { try { return !!(st && st.id && st.playing); } catch (e) { return false; } };
const curTrack = () => { try { return st && st.id ? (byId[st.id] || null) : null; } catch (e) { return null; } };
const PERSP = 1500;

/* ---- объёмная коробка (как в room.js: точка 0,0,0 — левый верхний задний угол, ось Z к зрителю) ---- */
// Всё на столе правее точки схода и ниже глаз: заднюю, нижнюю и правую грани не видно — не рисуем их
// (каждая грань в 3D — отдельный слой видеокарты). Показать можно явно: f.show = ['right', …].
function box(w, h, d, f, cls, style, inner) {
  f = Object.assign({}, f || {});
  const show = f.show || [];
  if (!show.includes('back')) f.noback = true;
  if (!show.includes('bottom')) f.nobottom = true;
  if (!show.includes('right')) f.noright = true;
  const face = (k, fw, fh, tr) => `<div class="f f-${k}" style="width:${fw}px;height:${fh}px;transform:${tr};${f.all || ''};${f[k] || ''}">${(f.html && f.html[k]) || ''}</div>`;
  return `<div class="bx ${cls || ''}" style="width:${w}px;height:${h}px;${style || ''}">` +
    (f.noback ? '' : face('back', w, h, `translateX(${w}px) rotateY(180deg)`)) +
    face('front', w, h, `translateZ(${d}px)`) +
    (f.notop ? '' : face('top', w, d, 'rotateX(90deg)')) +
    (f.nobottom ? '' : face('bottom', w, d, `translateY(${h}px) translateZ(${d}px) rotateX(-90deg)`)) +
    (f.noleft ? '' : face('left', d, h, 'rotateY(-90deg)')) +
    (f.noright ? '' : face('right', d, h, `translateX(${w}px) translateZ(${d}px) rotateY(90deg)`)) +
    (inner || '') + '</div>';
}
function puck(r, h, top, side, cls, n, innerTop) {
  n = n || 20; let s = '';
  const sw = 2 * Math.PI * r / n + 1.2;
  for (let i = 0; i < n; i++) s += `<i style="left:${r - sw / 2}px;top:${r}px;width:${sw}px;height:${h}px;background:${side};transform:rotateZ(${(i / n * 360).toFixed(2)}deg) translateY(${r - .5}px) rotateX(90deg)"></i>`;
  return `<div class="pk ${cls || ''}" style="width:${2 * r}px;height:${2 * r}px">${s}<div class="pk-top" style="background:${top};transform:translateZ(${h}px)">${innerTop || ''}</div></div>`;
}
const at = (x, y, z, inner, cls, extra) => `<div class="g3 ${cls || ''}" style="transform:translate3d(${x}px,${y}px,${z}px) ${extra || ''}">${inner || ''}</div>`;
// цилиндр, стоящий на поверхности y: занимает x..x+2r и z..z+2r
const standPuck = (x, y, z, r, h, top, side, cls, n) => at(x, y, z, puck(r, h, top, side, '', n), cls, 'rotateX(90deg)');

/* ================= настройки ================= */
const DEF = { on: true, mon: 'lcd', vis: 'auto', fish: true, plasma: true, lava: true, lavaCol: 0, plCol: 0, lavaOn: true, neon: true, neonV: 0, sub: true, wood: 'walnut', top: 'pc', board: 'grim', drawer: [], tea: 1, clock: 'classic' };
let cfg = Object.assign({}, DEF);
try { Object.assign(cfg, JSON.parse(localStorage.getItem('roomDesk') || '{}')); } catch (e) {}
// настройки живут в room.json (ключ desk, через Room.state()/Room.save()), localStorage — запасная копия
const saveCfg = () => {
  try { localStorage.setItem('roomDesk', JSON.stringify(cfg)); } catch (e) {}
  try { const s = window.Room.state && window.Room.state(); if (s && typeof s === 'object') { s.desk = Object.assign({}, cfg); window.Room.save && window.Room.save(); } } catch (e) {}
};
let cfgFromState = false;
function loadCfgFromState() {
  if (cfgFromState) return false;
  let s = null; try { s = window.Room.state && window.Room.state(); } catch (e) {}
  if (!s || typeof s !== 'object' || !Array.isArray(s.shelves)) return false;
  // пока room.json грузится, сцена скрыта (stage visibility:hidden) — ждём следующей перерисовки
  try { const c = window.Room.ctx && window.Room.ctx(); if (c && c.stage && c.stage.style.visibility === 'hidden') return false; } catch (e) {}
  cfgFromState = true;
  if (s.desk && typeof s.desk === 'object') { const before = JSON.stringify(cfg); Object.assign(cfg, s.desk); fixCfg(); return JSON.stringify(cfg) !== before; }
  saveCfg(); // первый раз: переносим из localStorage
  return false;
}

const VIS = { bars: 'Спектр', scope: 'Осциллограф', ring: 'Кольцо', tunnel: 'Туннель', stars: 'Звёзды' };
const VIS_KEYS = Object.keys(VIS);
const GAMES = { fps: 'Шутер', plat: 'Платформер', mmo: 'MMO-сценка' };
const BOARDS = { grim: 'Гримдарк-фантастика', metro: 'Метро после конца света', lich: 'Ледяной король-лич', fun: 'Просто прикольные фигурки' };
const TOPS = { pc: 'Компьютер', board: 'Настольная игра' };
const MONS = { lcd: 'Плоский', crt: 'Ламповый', laptop: 'Ноутбук', none: 'Без монитора' };
const WOODS = {
  walnut: { top: '#7a5033', front: '#6a4329', side: '#573620', edge: '#8d6040', leg: '#2a2622' },
  oak: { top: '#d9b07a', front: '#c99a62', side: '#b5844e', edge: '#e8c693', leg: '#3a3430' },
  black: { top: '#2c2b30', front: '#232227', side: '#1b1a1f', edge: '#46454c', leg: '#111014' },
  white: { top: '#f1efea', front: '#e4e1da', side: '#d3cfc6', edge: '#ffffff', leg: '#c9c5bd' }
};
const WOOD_NAME = { walnut: 'Орех', oak: 'Светлое дерево', black: 'Чёрный', white: 'Белый' };
// воск, жидкость, свечение
const PLCOL = [[290, 'Фиолетовый'], [215, 'Синий'], [325, 'Розовый'], [130, 'Зелёный'], [28, 'Оранжевый'], [185, 'Голубой'], [-1, 'Цвет по музыке']];
const LAVA = [['#ff5a1f', '#ffcf5c', '#ff8a3a'], ['#c13cff', '#2f2a8f', '#a65bff'], ['#4dff7c', '#155f9c', '#58ffb0'], ['#ff3f8e', '#ffe2ef', '#ff6aa8'], ['#2fd0ff', '#132a5a', '#45c8ff'], ['#ffe14a', '#c2185b', '#ffb02e']];
const NEON = [['ON AIR', '#ff3b5c'], ['PLAY LOUD', '#29e7ff'], ['LO-FI', '#ffb02e'], ['ROCK', '#ff2fd6'], ['VIBES', '#7dff5a'], ['♫', '#b388ff'], ['LEAF', '#5dff6a']];
function fixCfg() {
  for (const k in DEF) if (typeof cfg[k] !== typeof DEF[k]) cfg[k] = DEF[k];
  if (!VIS[cfg.vis] && !GAMES[cfg.vis] && cfg.vis !== 'auto') cfg.vis = 'auto';
  if (!MONS[cfg.mon]) cfg.mon = 'lcd';
  if (!WOODS[cfg.wood]) cfg.wood = 'walnut';
  if (cfg.top !== 'board') cfg.top = 'pc';
  if (!Array.isArray(cfg.drawer)) cfg.drawer = []; cfg.drawer = cfg.drawer.filter(k => typeof k === 'string');
  cfg.tea = clamp(+cfg.tea || 0, 0, 1); delete cfg.drOpen;
  if (!['classic', 'military', 'digital', 'roman'].includes(cfg.clock)) cfg.clock = 'classic';
  if (!BOARDS[cfg.board]) cfg.board = 'grim';
  cfg.lavaCol = Math.abs(cfg.lavaCol | 0) % LAVA.length; cfg.plCol = Math.abs(cfg.plCol | 0) % PLCOL.length; cfg.neonV = Math.abs(cfg.neonV | 0) % NEON.length;
}
fixCfg();

/* ================= геометрия (координаты мира уголка) ================= */
// Кадр уголка виден до x≈1750 у стены; всё, что ближе к зрителю, по перспективе уезжает правее, поэтому стол неглубокий.
const D = { x: 1252, y: 600, w: 378, d: 170, z: 10, th: 22, floor: 970 };
const MON = { lcd: { x: 1320, y: 438, w: 190, h: 122, z: 70 }, crt: { x: 1314, y: 440, w: 172, h: 140, z: 88 }, laptop: { x: 1316, y: 593 - 124, w: 196, h: 124, z: 58 } };
const TANK = { x: 1514, y: 492, w: 110, h: 98, d: 76, z: 16 };
const PLASMA = { x: 1254, y: 600 - 94, z: 118, w: 64, h: 94 };
const LAVAL = { x: 1264, y: 600 - 160, z: 34, w: 44, h: 160 };
const NEONP = { x: 1446, y: 226, w: 270, h: 110 };
const SUB = { x: 1300, y: D.floor - 104, z: 30, s: 104 };
const KB = { x: 1336, y: 600 - 8, z: 128, w: 150, d: 40 };
const CAT_SPOT = { x0: 1500, x1: 1630, z0: 96, z1: 180 };
const PR = PLASMA.w / 2 - 4, PCY = PR + 4; // радиус и центр шара (в точках холста шара)

/* ================= звук (анализатор и короткие эффекты) ================= */
const A = { playing: false, bass: 0, mid: 0, treb: 0, level: 0, kick: 0, hat: 0, beatEnv: 0, trebAvg: .15, zeroT: 0, beat: false, beatN: 0, lastBeat: 0, bassAvg: .2, period: 520, hue: 200, bands: new Float32Array(48), wave: new Float32Array(256), cent: .3 };
let an = null, fq = null, td = null, anOut = null;
// плеер пересоздаёт звуковой граф — подключаемся заново
window.addEventListener('mm-audio', () => { an = null; });
function hookAudio() {
  if (an && anOut === window.mmOut) return;
  an = null;
  const out = window.mmOut;
  if (!out || !out.context) return;
  try {
    an = out.context.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = .7;
    out.connect(an); anOut = out; fq = new Uint8Array(an.frequencyBinCount); td = new Uint8Array(an.fftSize);
  } catch (e) { an = null; }
}
function audioStep(now, dt) {
  const playing = A.playing = isPlaying();
  A.beat = false;
  hookAudio();
  const NB = A.bands.length;
  if (an && playing) {
    an.getByteFrequencyData(fq); an.getByteTimeDomainData(td);
    const hz = an.context.sampleRate / an.fftSize, nb = fq.length;
    const avg = (f1, f2) => { const a = Math.max(1, Math.round(f1 / hz)), b = Math.min(nb - 1, Math.max(a, Math.round(f2 / hz))); let s = 0; for (let i = a; i <= b; i++) s += fq[i]; return s / (b - a + 1) / 255; };
    const b = avg(40, 150);
    A.bass = A.bass * .45 + b * .55; A.mid = A.mid * .6 + avg(300, 2000) * .4; A.treb = A.treb * .6 + avg(4000, 12000) * .4; A.level = A.level * .6 + avg(30, 8000) * .4;
    for (let i = 0; i < NB; i++) {
      const f1 = 32 * Math.pow(16000 / 32, i / NB), f2 = 32 * Math.pow(16000 / 32, (i + 1) / NB);
      const v = Math.pow(avg(f1, f2), 1.25) * (1 + i / NB * .9);
      A.bands[i] = Math.max(v, A.bands[i] - dt * 1.8);
    }
    let cs = 0, ws = 0; for (let i = 2; i < nb / 2; i++) { cs += fq[i] * i; ws += fq[i]; }
    A.cent = A.cent * .9 + (ws ? cs / ws / (nb / 2) : .2) * .1;
    // тишина в анализаторе при игре дольше 3 с — переподключаемся (граф могли пересоздать)
    if (A.level < .002) { A.zeroT += dt; if (A.zeroT > 3) { A.zeroT = 0; an = null; } } else A.zeroT = 0;
    const step = td.length / A.wave.length;
    for (let i = 0; i < A.wave.length; i++) A.wave[i] = (td[(i * step) | 0] - 128) / 128;
  } else if (playing) { // без анализатора (телефон): ровный пульс ~116 BPM
    const ph = (now / 1000 * 116 / 60) % 1; A.bass = Math.pow(1 - ph, 4) * .8; A.level = .45; A.mid = .4; A.treb = .3;
    for (let i = 0; i < NB; i++) A.bands[i] = Math.max(A.bands[i] - dt * 1.8, (.25 + .5 * Math.abs(Math.sin(now / 700 + i * .6))) * (i < 8 ? .4 + A.bass : 1) * (1 - i / NB * .5));
    for (let i = 0; i < A.wave.length; i++) A.wave[i] = Math.sin(i / 9 + now / 90) * (.2 + A.bass * .6);
  } else {
    A.bass *= .9; A.level *= .9; A.mid *= .9; A.treb *= .9;
    for (let i = 0; i < NB; i++) A.bands[i] = Math.max(0, A.bands[i] - dt * 1.2);
    for (let i = 0; i < A.wave.length; i++) A.wave[i] *= .85;
  }
  A.bassAvg = A.bassAvg * .985 + A.bass * .015;
  A.trebAvg = A.trebAvg * .97 + A.treb * .03;
  // удар баса (для лава-лампы) и всплеск высоких (для плазмы): резкий подъём над средним, быстро гаснет
  A.kick = Math.max(A.kick - dt * 4.5, playing ? clamp((A.bass - A.bassAvg * 1.1) * 3.2, 0, 1) : 0);
  A.hat = Math.max(A.hat - dt * 6, playing ? clamp((A.treb - A.trebAvg * 1.18 - .01) * 7, 0, 1) : 0);
  A.beatEnv = Math.max(0, A.beatEnv - dt * 5);
  if (playing && A.bass > .3 && A.bass > A.bassAvg * 1.22 + .03 && now - A.lastBeat > 230) {
    const iv = now - A.lastBeat; if (iv < 1100) A.period = A.period * .8 + iv * .2;
    A.beat = true; A.lastBeat = now; A.beatN++; A.beatEnv = 1;
  }
  // цвет музыки: низкие частоты — тёплые, яркие высокие — холодные
  const want = playing ? (330 + A.cent * 520) % 360 : 200;
  let dh = ((want - A.hue + 540) % 360) - 180; A.hue = (A.hue + dh * Math.min(1, dt * 1.5) + 360) % 360;
}

let sctx = null, snoise = null;
function sx() {
  if (!sctx) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
    try { sctx = new C(); } catch (e) { return null; }
    snoise = sctx.createBuffer(1, sctx.sampleRate, sctx.sampleRate);
    const d = snoise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (sctx.state === 'suspended') sctx.resume();
  return sctx;
}
function sOut(v) { const g = sctx.createGain(); g.gain.value = v; g.connect(sctx.destination); return g; }
function sEnv(g, t, a, peak, d) { g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); }
function sNoise(t, dur) { const s = sctx.createBufferSource(); s.buffer = snoise; s.loop = true; s.start(t, Math.random() * .5); s.stop(t + dur); return s; }
function sFilt(type, f, q) { const b = sctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; return b; }
const SND = {
  zap() { const t = sctx.currentTime; for (let i = 0; i < 7; i++) { const tt = t + i * .025 + Math.random() * .02, n = sNoise(tt, .05), bp = sFilt('bandpass', 2500 + Math.random() * 3000, 1.5), g = sOut(1); n.connect(bp); bp.connect(g); sEnv(g, tt, .001, .25 + Math.random() * .2, .04); }
    const o = sctx.createOscillator(), g = sOut(1); o.type = 'sawtooth'; o.frequency.setValueAtTime(120, t); o.frequency.linearRampToValueAtTime(60, t + .25); o.connect(g); sEnv(g, t, .005, .06, .25); o.start(t); o.stop(t + .3); },
  plop() { for (let i = 0; i < 3; i++) { const t = sctx.currentTime + i * .07 + Math.random() * .03, o = sctx.createOscillator(), g = sOut(1); o.frequency.setValueAtTime(300 + Math.random() * 200, t); o.frequency.exponentialRampToValueAtTime(1100, t + .06); o.connect(g); sEnv(g, t, .004, .18, .06); o.start(t); o.stop(t + .1); } },
  buzz() { const t = sctx.currentTime, o = sctx.createOscillator(), lp = sFilt('lowpass', 900), g = sOut(1); o.type = 'sawtooth'; o.frequency.value = 100; o.connect(lp); lp.connect(g);
    g.gain.setValueAtTime(.0001, t); [0, .05, .09, .16, .2].forEach((d, i) => g.gain.setValueAtTime(i % 2 ? .0001 : .07, t + d)); g.gain.setValueAtTime(.04, t + .26); g.gain.exponentialRampToValueAtTime(.0001, t + .6); o.start(t); o.stop(t + .65); },
  click() { const t = sctx.currentTime, n = sNoise(t, .03), hp = sFilt('highpass', 2500), g = sOut(1); n.connect(hp); hp.connect(g); sEnv(g, t, .001, .3, .02); },
  dice() { for (let i = 0; i < 5; i++) { const t = sctx.currentTime + i * .055 + Math.random() * .03, n = sNoise(t, .03), bp = sFilt('bandpass', 1800 + Math.random() * 1500, 2), g = sOut(1); n.connect(bp); bp.connect(g); sEnv(g, t, .001, .25 - i * .04, .03); } },
  slideOut() { const t = sctx.currentTime, n = sNoise(t, .35), bp = sFilt('bandpass', 380, .8), g = sOut(1); n.connect(bp); bp.connect(g); sEnv(g, t, .04, .16, .3); },
  slideIn() { const t = sctx.currentTime, n = sNoise(t, .3), bp = sFilt('bandpass', 320, .8), g = sOut(1); n.connect(bp); bp.connect(g); sEnv(g, t, .03, .14, .22); SND.thud(.22); },
  thud(dl) { const t = sctx.currentTime + (dl || 0), o = sctx.createOscillator(), g = sOut(1); o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(55, t + .12); o.connect(g); sEnv(g, t, .003, .35, .16); o.start(t); o.stop(t + .2); },
  sip() { const t = sctx.currentTime; for (let i = 0; i < 2; i++) { const tt = t + i * .12, n = sNoise(tt, .16), bp = sFilt('bandpass', 900 + i * 500, 3), g = sOut(1); n.connect(bp); bp.connect(g); sEnv(g, tt, .02, .12, .12); }
    const o = sctx.createOscillator(), g = sOut(1); o.type = 'sine'; o.frequency.setValueAtTime(260, t + .38); o.frequency.exponentialRampToValueAtTime(110, t + .5); o.connect(g); sEnv(g, t + .38, .005, .3, .12); o.start(t + .38); o.stop(t + .55); },
  pour() { const t = sctx.currentTime, n = sNoise(t, 1.3), bp = sFilt('bandpass', 600, 1.2), g = sOut(1); bp.frequency.setValueAtTime(500, t); bp.frequency.linearRampToValueAtTime(1500, t + 1.2); n.connect(bp); bp.connect(g); sEnv(g, t, .08, .16, 1.15); },
  tap() { const t = sctx.currentTime, o = sctx.createOscillator(), g = sOut(1); o.type = 'sine'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(500, t + .05); o.connect(g); sEnv(g, t, .002, .22, .12); o.start(t); o.stop(t + .2); },
  hum() { const t = sctx.currentTime, o = sctx.createOscillator(), g = sOut(1); o.type = 'triangle'; o.frequency.setValueAtTime(60, t); o.frequency.exponentialRampToValueAtTime(15700, t + .25); o.connect(g); sEnv(g, t, .01, .03, .35); o.start(t); o.stop(t + .4); }
};
function snd(k) { if (!sx()) return; try { SND[k](); } catch (e) {} }

/* ================= разметка ================= */
let root = null, world = null, el = null, glow = null, built = false, visible = false;
const C = {}; // canvas и их контексты
// плотность пикселей холстов: на слабом ПК 1, иначе до 1.5 (раньше было 2 — лишняя нагрузка)
let RS = 1;
const calcRS = () => (lowfx() ? 1 : Math.min(1.5, Math.max(1, window.devicePixelRatio || 1)));
function deskHtml() {
  const w = WOODS[cfg.wood];
  const f = { top: `background:${w.top}`, front: `background:${w.front}`, left: `background:${w.side}`, right: `background:${w.side}`, bottom: `background:${w.side}`, noback: true };
  let h = '';
  // тень на полу и на стене
  h += at(D.x - 30, D.floor - 1, D.z - 10, '', 'dk-flshadow', 'rotateX(90deg)');
  // ножки слева, тумба с ящиками справа
  const leg = (x, z) => at(x, D.y + D.th, z, box(22, D.floor - D.y - D.th, 22, { all: `background:${w.leg}`, front: `background:${w.leg}`, noback: true, nobottom: true }));
  h += leg(D.x + 12, D.z + 10) + leg(D.x + 12, D.z + D.d - 34);
  h += at(D.x + 12, D.y + 150, D.z + 22, box(10, 12, D.d - 56, { all: `background:${w.leg}`, noback: true }));
  const ped = { x: D.x + D.w - 156, w: 146, d: D.d - 30 };
  const drawers = [0, 1, 2].map(i => i === 0 ? `<div class="dk-drw dk-hole" style="top:8px"></div>` : `<div class="dk-drw" style="top:${8 + i * 112}px"><i></i></div>`).join('');
  h += at(ped.x, D.y + D.th, D.z + 14, box(ped.w, D.floor - D.y - D.th, ped.d, Object.assign({}, f, { nobottom: true, html: { front: drawers } })), 'dk-ped');
  h += drawerHtml();
  // столешница с кромкой
  h += at(D.x, D.y, D.z, box(D.w, D.th, D.d, Object.assign({}, f, { top: `background:${w.top};background-image:var(--tx-wood,none);background-blend-mode:multiply`, html: { front: `<i class="dk-edge" style="background:${w.edge}"></i>` } })), 'dk-top');
  const lap = cfg.mon === 'laptop', game = cfg.top === 'board';
  if (game) h += boardHtml();
  else if (!lap) {
    // коврик под клавиатуру
    h += at(KB.x - 14, D.y - .5, KB.z - 10, '<div class="dk-mat"></div>', '', 'rotateX(90deg)');
    // клавиатура с подсветкой
    h += at(KB.x, KB.y, KB.z, box(KB.w, 8, KB.d, { all: 'background:#1d1c22', top: 'background:#16151a', html: { top: `<canvas class="dk-keys" data-n="15" width="${KB.w}" height="${KB.d}"></canvas>` } }), 'dk-kb');
  }
  // мышь
  if (!game) h += at(lap ? 1524 : KB.x + KB.w + 22, D.y - 7, KB.z + 8, box(20, 7, 30, { all: 'background:#26252c;border-radius:9px 9px 6px 6px', top: 'background:#2f2e36;border-radius:10px 10px 7px 7px', noback: true }) + '<i class="dk-mled"></i>', 'dk-mouse');
  if (!game) h += monitorHtml();
  if (cfg.fish) h += tankHtml();
  if (cfg.lava) h += `<div class="g3 dk-bb dk-lava" style="transform:translate3d(${LAVAL.x}px,${LAVAL.y}px,${LAVAL.z}px)"><canvas width="${Math.round(LAVAL.w * RS)}" height="${Math.round(LAVAL.h * RS)}" style="width:${LAVAL.w}px;height:${LAVAL.h}px"></canvas></div>`;
  if (cfg.plasma) h += `<div class="g3 dk-bb dk-plasma" style="transform:translate3d(${PLASMA.x}px,${PLASMA.y}px,${PLASMA.z}px)"><canvas width="${Math.round(PLASMA.w * RS)}" height="${Math.round(PLASMA.h * RS)}" style="width:${PLASMA.w}px;height:${PLASMA.h}px"></canvas></div>`;
  if (cfg.sub) h += subHtml();
  return h;
}
// клавиатура — один холст: клавиши и бегущая RGB-подсветка (раньше 60+ элементов с анимацией)
function drawKeys(cv, t, hue, br) {
  const x = cv.getContext('2d'), W = cv.width, H = cv.height, n = +cv.dataset.n || 15, lap = cv.classList.contains('lap');
  const step = (W - 8) / n, row = (lap ? H : H - 4) / 5.2;
  x.clearRect(0, 0, W, H);
  for (let r = 0; r < 5; r++) for (let c = 0; c < (r === 4 ? 1 : n); c++) {
    const kx = 4 + c * step + (r === 4 ? n * step * .26 : r * 1.4), kw = r === 4 ? n * step * .45 : step - 2.2, ky = 2 + r * row;
    const hh = (hue + c * 9 + r * 14 + t * 60) % 360;
    x.fillStyle = `hsla(${hh | 0},100%,60%,${(br * .9).toFixed(2)})`; x.fillRect(kx - .8, ky - .8, kw + 1.6, row - .6);
    x.fillStyle = lap ? '#2a2c31' : '#2b2a33'; x.fillRect(kx, ky, kw, row - 2.2);
  }
}
function monitorHtml() {
  if (cfg.mon === 'none') return '';
  const m = MON[cfg.mon];
  if (cfg.mon === 'laptop') {
    // ноутбук: корпус с клавиатурой и тачпадом, крышка с экраном чуть откинута назад на петле
    const scr = `<div class="dk-scr lap"><canvas width="${Math.round((m.w - 16) * RS)}" height="${Math.round((m.h - 18) * RS)}"></canvas><i class="dk-glare"></i></div><i class="dk-cam"></i>`;
    const deck = `<canvas class="dk-keys lap" data-n="16" width="${m.w}" height="56"></canvas><i class="dk-pad"></i>`;
    return at(m.x, D.y - 7, m.z - 4, box(m.w, 7, 112, { all: 'background:#9aa0a8', top: 'background:linear-gradient(#c3c8cf,#aeb4bc)', front: 'background:linear-gradient(#b8bec6,#8d939b)', html: { top: deck }, noback: true }), 'dk-lapbase') +
      `<div class="g3 dk-hinge" style="transform:translate3d(${m.x}px,${D.y - 7}px,${m.z - 2}px) rotateX(14deg)">` +
      at(0, -m.h, 0, box(m.w, m.h, 5, { all: 'background:#a9afb7', back: 'background:linear-gradient(135deg,#c7ccd3,#9ea4ac)', front: 'background:#121216', html: { front: scr } }), 'dk-mon laptop') + '</div>';
  }
  if (cfg.mon === 'lcd') {
    const scr = `<div class="dk-scr lcd"><canvas width="${Math.round((m.w - 14) * RS)}" height="${Math.round((m.h - 20) * RS)}"></canvas><i class="dk-glare"></i></div><i class="dk-pled"></i><i class="dk-cam"></i>`;
    return at(m.x + m.w / 2 - 48, D.y - 6, m.z - 26, box(96, 6, 64, { all: 'background:#2a2a30', top: 'background:linear-gradient(#45454d,#2c2c33)', noback: true }), 'dk-mbase') +
      at(m.x + m.w / 2 - 9, m.y + m.h - 8, m.z - 14, box(18, D.y - 6 - m.y - m.h + 8, 12, { all: 'background:#33333a', front: 'background:linear-gradient(90deg,#2b2b31,#4a4a52,#2b2b31)', noback: true })) +
      at(m.x, m.y, m.z, box(m.w, m.h, 12, { all: 'background:#141418', back: 'background:#25252b', front: 'background:#0d0d10', html: { front: scr } }), 'dk-mon lcd') +
      `<div class="dk-sticky" style="transform:translate3d(${m.x + m.w - 30}px,${m.y + 8}px,${m.z + 12.5}px) rotateZ(6deg)">♪</div>`;
  }
  // ламповый: корпус-куб с глубоким задом и выпуклым экраном
  const beige = 'background:#d9d2c0', beige2 = 'background:#cbc3ae', beige3 = 'background:#bdb49d';
  const scr = `<div class="dk-scr crt"><canvas width="${Math.round((m.w - 40) * RS)}" height="${Math.round((m.h - 46) * RS)}"></canvas><i class="dk-scan"></i><i class="dk-glare"></i></div>
    <div class="dk-crtbar"><i class="pw"></i><i class="led"></i><s></s><s></s><s></s></div>`;
  return at(m.x + 20, D.y - 12, m.z - 70, box(m.w - 40, 12, 108, { all: beige3, top: beige, noback: true }), 'dk-mbase') +
    at(m.x + 26, m.y + 16, m.z - 72, box(m.w - 52, m.h - 36, 74, { all: beige3, top: `${beige2};background-image:repeating-linear-gradient(90deg,transparent 0 10px,rgba(0,0,0,.18) 10px 13px)`, noback: true }), 'dk-crtback') +
    at(m.x, m.y, m.z, box(m.w, m.h, 40, { all: beige2, front: beige, html: { front: scr } }), 'dk-mon crt');
}
function tankHtml() {
  const T = TANK;
  const glass = { all: 'background:rgba(120,190,220,.10)', front: 'background:transparent', top: 'background:transparent', noback: true,
    html: { front: '<i class="dk-tglass"></i><i class="dk-tframe"></i>', left: '<i class="dk-tframe"></i>' } };
  return `<div class="g3 dk-tank" style="transform:translate3d(${T.x}px,${T.y}px,${T.z}px)">
    ${at(-1, T.h, -1, box(T.w + 2, 10, T.d + 2, { all: 'background:#141417', top: 'background:#0e0e10', front: 'background:linear-gradient(#26262b,#121215)', noback: true }))}
    ${at(2, T.h - .5, 2, `<div class="dk-tfloor" style="width:${T.w - 4}px;height:${T.d - 4}px"></div>`, '', 'rotateX(90deg)')}
    ${at(T.w - 2, 0, 2, `<div class="dk-tside" style="width:${T.d - 4}px;height:${T.h}px"></div>`, '', 'rotateY(-90deg)')}
    ${at(4, 3, 4, `<canvas width="${Math.round((T.w - 8) * RS)}" height="${Math.round((T.h - 4) * RS)}" style="width:${T.w - 8}px;height:${T.h - 4}px"></canvas>`, 'dk-water', '')}
    ${at(4, 3, T.d * .55, `<canvas width="${Math.round((T.w - 8) * RS)}" height="${Math.round((T.h - 4) * RS)}" style="width:${T.w - 8}px;height:${T.h - 4}px"></canvas>`, 'dk-water2', '')}
    ${at(0, 0, 0, box(T.w, T.h, T.d, Object.assign(glass, { notop: true })), 'dk-tglassbox')}
    ${at(-3, -12, -3, box(T.w + 6, 12, T.d + 6, { all: 'background:#18181c', top: 'background:linear-gradient(#26262c,#1a1a1f)', front: 'background:linear-gradient(#2c2c33,#16161a)', html: { front: '<i class="dk-tlight"></i><i class="dk-tled"></i>' } }), 'dk-lid')}
    <div class="dk-thit" style="width:${T.w}px;height:${T.h}px;transform:translateZ(${T.d + 1}px)"></div>
  </div>`;
}
function subHtml() {
  const s = SUB.s;
  const front = `<div class="dk-sub-f"><div class="dk-cone"><i></i><b></b></div><span class="dk-port"></span></div>`;
  return at(SUB.x, SUB.y, SUB.z, box(s, s, s - 10, { all: 'background:#1c1b20', top: 'background:#25242a', front: 'background:#161519', html: { front }, noback: true, nobottom: true }), 'dk-sub');
}
function neonHtml() {
  if (!cfg.neon) return '';
  const [txt, col] = NEON[cfg.neonV];
  const big = txt.length <= 2;
  const fs = big ? 86 : Math.min(58, 250 / (txt.length * .62));
  const blur = '';
  if (txt === 'LEAF') return neonLeafHtml(col);
  const t = (extra, st) => `<text x="${NEONP.w / 2}" y="${NEONP.h / 2 + fs * .36}" text-anchor="middle" font-family="'Trebuchet MS','Segoe UI',sans-serif" font-weight="700" font-size="${fs.toFixed(1)}" ${extra} style="${st || ''}">${E(txt)}</text>`;
  return `<div class="g3 dk-neon" data-noi18n style="transform:translate3d(${NEONP.x}px,${NEONP.y}px,6px);--nc:${col}">
    <i class="dk-nboard"></i>
    <svg width="${NEONP.w}" height="${NEONP.h}" viewBox="0 0 ${NEONP.w} ${NEONP.h}">${blur}
      ${lowfx() ? '' : t(`fill="none" stroke="${col}" stroke-width="14" stroke-linejoin="round" stroke-opacity=".12" class="nb"`) + t(`fill="none" stroke="${col}" stroke-width="8" stroke-linejoin="round" stroke-opacity=".22" class="nb"`)}
      ${t(`fill="none" stroke="${col}" stroke-width="4.5" stroke-linejoin="round" class="nt"`)}
      ${t('fill="none" stroke="#fff" stroke-width="1.4" stroke-linejoin="round" class="nc"')}
    </svg><i class="dk-ncable"></i></div>`;
}

/* ---- кружка чая на тумбе (вместо старой «шайбы»): один холст-билборд ---- */
const MUG = { w: 64, h: 74, t: 0, ph: 0, rip: 0, lv: null, lift: 0, pour: 0, puff: 0, steam: [], acc: 0 };
// пар — на отдельном прозрачном холсте над кружкой (выше и шире её), клики сквозь него проходят
const STM = { w: 90, h: 100, dx: -13, dy: -66 };
// клик по кружке: глоток (уровень падает), пустую — долить
function teaClick() {
  const now = performance.now(); if (now < (MUG.busy || 0)) return; // не чаще одного глотка за ~0.6 с
  if (cfg.tea > .04) { cfg.tea = Math.max(0, +(cfg.tea - .2).toFixed(2)); MUG.busy = now + 600; MUG.lift = 1; MUG.rip = 1; MUG.puff = 1; snd('sip'); if (cfg.tea <= .04 && typeof toast === 'function') toast(trR('Чай кончился. Клик по кружке — долить.')); }
  else { cfg.tea = 1; MUG.busy = now + 1300; MUG.pour = 1; snd('pour'); }
  saveCfg(); if (JOBS.mug) JOBS.mug.last = 0;
}
function mugPos() {
  let cab = null; try { cab = window.Room.ctx && window.Room.ctx().CAB; } catch (e) {}
  cab = cab || { x: 370, y: 640 };
  return { x: cab.x + 776, y: cab.y - MUG.h + 2, z: 386 };
}
function mugHtml() {
  if (window.RoomMugOff === true) return '';
  const p = mugPos();
  return `<div class="g3 dk-bb dk-mug" style="transform:translate3d(${p.x}px,${p.y}px,${p.z}px)"><canvas width="${Math.round(MUG.w * RS)}" height="${Math.round(MUG.h * RS)}" style="width:${MUG.w}px;height:${MUG.h}px"></canvas><canvas class="dk-steam" width="${Math.round(STM.w * RS)}" height="${Math.round(STM.h * RS)}" style="position:absolute;left:${STM.dx}px;top:${STM.dy}px;width:${STM.w}px;height:${STM.h}px;pointer-events:none"></canvas></div>`;
}
function mugDraw(dt) {
  const x = C.mugX, cv = C.mug; if (!x) return;
  const k = cv.width / MUG.w, W = cv.width, H = cv.height, P = A.playing;
  MUG.t += dt; if (A.beat && MUG.lv > .05) MUG.rip = Math.max(MUG.rip, .8); MUG.rip = Math.max(0, MUG.rip - dt * 1.8);
  if (MUG.lv === null) MUG.lv = cfg.tea;
  MUG.lv += (cfg.tea - MUG.lv) * Math.min(1, dt * (MUG.pour > 0 ? 2.2 : 5));
  MUG.lift = Math.max(0, MUG.lift - dt * 1.6); MUG.pour = Math.max(0, MUG.pour - dt * .8); MUG.puff = Math.max(0, MUG.puff - dt * .9);
  x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, MUG.w, MUG.h);
  const cx = 26, top = 34, bot = 70, rx = 17, ry = 5.2;
  // глоток: кружку приподнимают и чуть наклоняют к себе
  const up = Math.sin(Math.PI * MUG.lift);
  if (up > 0) { x.translate(cx, bot); x.rotate(-up * .18); x.translate(-cx, -bot - up * 9); }
  // тень
  x.fillStyle = 'rgba(0,0,0,.28)'; x.beginPath(); x.ellipse(cx + 4, bot + 1, rx + 8, ry, 0, 0, TAU); x.fill();
  // ручка (сзади тела рисуем внешний контур, потом тело перекроет основание)
  x.lineCap = 'round';
  x.strokeStyle = '#c9c2b4'; x.lineWidth = 6.5; x.beginPath(); x.ellipse(cx + rx + 1, top + 16, 8, 11, 0, -Math.PI * .55, Math.PI * .55); x.stroke();
  x.strokeStyle = '#f3efe6'; x.lineWidth = 3; x.beginPath(); x.ellipse(cx + rx + 1, top + 15, 7.5, 10, 0, -Math.PI * .5, Math.PI * .3); x.stroke();
  // тело: керамика с бликом и цветной полосой
  const g = x.createLinearGradient(cx - rx, 0, cx + rx, 0);
  g.addColorStop(0, '#bdb6a8'); g.addColorStop(.28, '#fbf8f2'); g.addColorStop(.45, '#ffffff'); g.addColorStop(.8, '#e3ddd1'); g.addColorStop(1, '#b3ab9c');
  x.fillStyle = g; x.beginPath(); x.moveTo(cx - rx, top); x.lineTo(cx - rx + 1.2, bot - 3); x.ellipse(cx, bot - 3, rx - 1.2, ry, 0, Math.PI, 0, true); x.lineTo(cx + rx, top); x.closePath(); x.fill();
  const band = x.createLinearGradient(cx - rx, 0, cx + rx, 0); band.addColorStop(0, '#9c3b2f'); band.addColorStop(.35, '#e0584a'); band.addColorStop(1, '#8e3328');
  x.fillStyle = band; x.beginPath(); x.moveTo(cx - rx + .4, top + 20); x.ellipse(cx, top + 20, rx - .4, ry, 0, Math.PI, 0, true); x.lineTo(cx + rx - .3, top + 25); x.ellipse(cx, top + 25, rx - .3, ry, 0, 0, Math.PI); x.closePath(); x.fill();
  // ободок и чай
  x.fillStyle = '#efe9dd'; x.beginPath(); x.ellipse(cx, top, rx, ry, 0, 0, TAU); x.fill();
  // внутренняя стенка, чай опускается по мере питья (обрезаем по ободку)
  const lv = clamp(MUG.lv, 0, 1), ty = top + .8 + (1 - lv) * 6.5; // кружку видно чуть сверху: уровень опускается — видна задняя стенка
  x.save(); x.beginPath(); x.ellipse(cx, top + .8, rx - 2.2, ry - 1.5, 0, 0, TAU); x.clip();
  const ig = x.createLinearGradient(0, top - ry, 0, top + 30); ig.addColorStop(0, '#d9d1c2'); ig.addColorStop(1, '#a79e8d'); x.fillStyle = ig; x.fillRect(cx - rx, top - ry, rx * 2, 40);
  if (lv > .02) {
    const tg = x.createRadialGradient(cx - 4, ty - 1, 1, cx, ty, rx); tg.addColorStop(0, '#b8743a'); tg.addColorStop(.6, '#8a4f22'); tg.addColorStop(1, '#5c3315');
    x.fillStyle = tg; x.beginPath(); x.ellipse(cx, ty, rx - 2.2, ry - 1.5, 0, 0, TAU); x.fill(); x.fillRect(cx - rx, ty, rx * 2, 40);
    // рябь (бас, глоток, струя при доливании) и блик на поверхности
    if (MUG.rip > .02) { x.strokeStyle = `rgba(255,220,170,${(MUG.rip * .5).toFixed(2)})`; x.lineWidth = .7; const r = (1 - MUG.rip) * (rx - 3); x.beginPath(); x.ellipse(cx, ty, r + 1, (r + 1) * .3, 0, 0, TAU); x.stroke(); }
    x.fillStyle = 'rgba(255,240,220,.45)'; x.beginPath(); x.ellipse(cx - 6, ty - .8, 4, 1, -.1, 0, TAU); x.fill();
  } else { x.fillStyle = 'rgba(110,60,25,.5)'; x.beginPath(); x.ellipse(cx + 2, top + 27, 5, 1.2, 0, 0, TAU); x.fill(); }
  x.restore();
  // струя из чайника сверху при доливании
  if (MUG.pour > .15) { const a = Math.min(1, (MUG.pour - .15) * 3); x.strokeStyle = `rgba(150,85,35,${a.toFixed(2)})`; x.lineWidth = 2.2; x.beginPath(); x.moveTo(cx + 3, 0); x.quadraticCurveTo(cx + 2, top - 18, cx + 1, ty); x.stroke(); MUG.rip = Math.max(MUG.rip, .6); }
  // чайный пакетик: нитка через край и бумажная бирка
  const sw = Math.sin(MUG.t * 1.3) * 1.2 + (P ? A.bass * 1.5 : 0);
  x.strokeStyle = '#efe6d2'; x.lineWidth = .7; x.beginPath(); x.moveTo(cx + 4, top + .5); x.quadraticCurveTo(cx - 6, top - 2, cx - rx + 1, top - 1); x.quadraticCurveTo(cx - rx - 2, top + 6, cx - rx - 2 + sw, top + 13); x.stroke();
  x.save(); x.translate(cx - rx - 2 + sw, top + 13); x.rotate(sw * .05);
  x.fillStyle = '#f6d36a'; x.fillRect(-4, 0, 8, 9); x.strokeStyle = 'rgba(120,90,20,.6)'; x.lineWidth = .5; x.strokeRect(-4, 0, 8, 9);
  x.fillStyle = '#7a5a12'; x.fillRect(-2.2, 3, 4.4, .8); x.fillRect(-2.2, 5, 3, .8); x.restore();
  steamDraw(dt, cx, top, up);
  x.setTransform(1, 0, 0, 1, 0, 0);
}

// мягкий пар: полупрозрачные клубы поднимаются, расходятся, качаются и тают; от глотка — облачко гуще
let steamBlob = null;
function steamDraw(dt, cx, top, up) {
  const c = C.steam, x = C.steamX; if (!x) return;
  const k = c.width / STM.w; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height);
  if (lowfx()) return;
  if (!steamBlob) { steamBlob = document.createElement('canvas'); steamBlob.width = steamBlob.height = 32; const g = steamBlob.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.45, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); }
  const hot = MUG.lv > .03 ? Math.min(1, .4 + MUG.lv * .6) : 0, ox = cx - STM.dx, oy = top - STM.dy - up * 9;
  MUG.acc += dt * hot * (5 + MUG.puff * 25);
  while (MUG.acc >= 1 && MUG.steam.length < 40) { MUG.acc -= 1; MUG.steam.push({ x: ox + rnd(-9, 9), y: oy - 1, vx: rnd(-2, 2), vy: rnd(-11, -16) * (1 + MUG.puff * .5), r: rnd(2.5, 4), life: rnd(2.6, 3.8), t: 0, ph: rnd(0, TAU), a: rnd(.5, 1) * (1 + MUG.puff * .6) }); }
  if (MUG.acc > 1) MUG.acc = 1;
  x.setTransform(k, 0, 0, k, 0, 0);
  for (let i = MUG.steam.length - 1; i >= 0; i--) {
    const p = MUG.steam[i]; p.t += dt; const q = p.t / p.life;
    if (q >= 1 || p.y < 4) { MUG.steam.splice(i, 1); continue; }
    p.vy *= 1 - dt * .25; p.y += p.vy * dt; p.x += (p.vx + Math.sin(p.t * 1.6 + p.ph) * 4) * dt;
    const r = p.r + q * 11, top01 = clamp(p.y / 40, 0, 1); // у верхнего края холста растворяется полностью
    const al = Math.pow(Math.sin(Math.PI * Math.min(1, q * 1.15)), 1.4) * .22 * p.a * top01;
    if (al < .004) continue;
    x.globalAlpha = al; x.drawImage(steamBlob, p.x - r, p.y - r * 1.25, r * 2, r * 2.5);
  }
  x.globalAlpha = 1; x.setTransform(1, 0, 0, 1, 0, 0);
}
// неоновый лист: семь зубчатых листочков от черешка, рисуем только контуры — как гнутые трубки
function leafPath(cx, cy, s) {
  const parts = [[0, 1], [-28, .86], [28, .86], [-58, .64], [58, .64], [-84, .38], [84, .38]];
  let d = '';
  for (const [deg, L] of parts) {
    const a = (deg - 90) * Math.PI / 180, len = 46 * s * L, wd = 7.5 * s * L, n = 7, pts = [];
    const ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux, bx = cx + ux * 4 * s, by = cy + uy * 4 * s;
    for (let side = 1; side >= -1; side -= 2) for (let i = 0; i <= n; i++) {
      const t = side > 0 ? i / n : 1 - i / n, w = Math.sin(Math.PI * Math.pow(t, .8)) * wd * (i % 2 ? 1.18 : .9);
      pts.push([bx + ux * len * t + vx * w * side, by + uy * len * t + vy * w * side]);
    }
    d += 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L') + 'Z ';
    d += `M${bx.toFixed(1)} ${by.toFixed(1)} L${(bx + ux * len * .8).toFixed(1)} ${(by + uy * len * .8).toFixed(1)} `;
  }
  d += `M${cx} ${cy + 2 * s} Q${cx + 2 * s} ${cy + 9 * s} ${cx - 2 * s} ${cy + 16 * s}`;
  return d;
}
function neonLeafHtml(col) {
  const d = leafPath(NEONP.w / 2, NEONP.h * .76, 1.22);
  const p = (extra) => `<path d="${d}" fill="none" stroke-linejoin="round" stroke-linecap="round" ${extra}/>`;
  return `<div class="g3 dk-neon" data-noi18n style="transform:translate3d(${NEONP.x}px,${NEONP.y}px,6px);--nc:${col}">
    <i class="dk-nboard"></i>
    <svg width="${NEONP.w}" height="${NEONP.h}" viewBox="0 0 ${NEONP.w} ${NEONP.h}">
      ${lowfx() ? '' : p(`stroke="${col}" stroke-width="12" stroke-opacity=".12"`) + p(`stroke="${col}" stroke-width="7" stroke-opacity=".22"`)}
      ${p(`stroke="${col}" stroke-width="3.6"`)}${p('stroke="#fff" stroke-width="1.1"')}
    </svg><i class="dk-ncable"></i></div>`;
}

function buildEl() {
  RS = calcRS(); for (const k in GL) delete GL[k];
  el = document.createElement('div');
  el.className = 'g3 dk-root';
  el.innerHTML = neonHtml() + mugHtml() + (cfg.on ? deskHtml() : '');
  C.scr = el.querySelector('.dk-scr canvas');
  C.water = el.querySelector('.dk-water canvas'); C.water2 = el.querySelector('.dk-water2 canvas');
  C.mug = el.querySelector('.dk-mug canvas'); C.mugX = C.mug ? C.mug.getContext('2d') : null; C.steam = el.querySelector('.dk-mug canvas.dk-steam'); C.steamX = C.steam ? C.steam.getContext('2d') : null;
  C.lava = el.querySelector('.dk-lava canvas'); C.plasma = el.querySelector('.dk-plasma canvas');
  for (const k of ['scr', 'water', 'water2', 'lava', 'plasma']) C[k + 'X'] = C[k] ? C[k].getContext('2d') : null;
  C.cone = el.querySelector('.dk-cone'); C.kb = [...el.querySelectorAll('.dk-keys')]; C.neon = el.querySelector('.dk-neon');
  C.mon = el.querySelector('.dk-mon'); C.tank = el.querySelector('.dk-tank');
  bindEl();
  boardMount();
  publish();
}
function rebuild() {
  const was = el && el.parentNode;
  if (el && el.parentNode) el.remove();
  el = null;
  buildEl(); if (was || world) attach();
  buildGlow();
  if (D3.on || d3Ready()) d3Build();
  // уголок доклеивает наклейки на грани стола после нашей перерисовки
  try { window.dispatchEvent(new CustomEvent('room-module-render', { detail: { id: 'desk', root: el } })); } catch (e) {}
}

/* ================= встраивание в сцену уголка ================= */
function attach() {
  root = document.getElementById('room');
  const w = root && root.querySelector('.rm-world');
  if (!w) return;
  if (w !== world) { world = w; }
  if (!el) buildEl();
  if (el.parentNode !== world) world.appendChild(el);
  ensureGlowAttached();
  publish();
  try { window.dispatchEvent(new CustomEvent('room-desk', { detail: { surfaces: deskSurfaces(), obstacles: deskObstacles() } })); } catch (e) {}
}
function watchRoom() { attach(); ensureBarBtn(); }

/* ================= вариант стола: настольная игра с миниатюрами (вместо компьютера) ================= */
// Поле — один холст, нарисованный один раз; миниатюры — плоские фигурки-холсты, тоже рисуются один раз.
// В кадре только подпрыгивание на долю (transform у нескольких фигурок) — почти бесплатно.
const BRD = { x: 1322, z: 40, w: 160, d: 112, h: 5 };
// [вид, u (0..1 по ширине), v (0 — дальний край, 1 — ближний), масштаб, команда 0/1]
const BSET = {
  grim: { base: '#1b1b1f', minis: [['ruin', .14, .06, 1.25], ['ruin2', .74, .02, 1.1], ['marine', .16, .55, 1, 0], ['marine', .3, .74, 1, 0], ['sarge', .1, .86, 1, 0], ['heavy', .34, .4, 1, 0], ['bug', .66, .5, 1, 1], ['bug', .8, .7, 1, 1], ['bug', .58, .78, .95, 1], ['bugbig', .86, .34, 1.1, 1]] },
  metro: { base: '#2a2622', minis: [['tunnel', .5, .01, 1.1], ['stalker', .22, .6, 1, 0], ['stalker2', .35, .8, 1, 0], ['stalker', .12, .86, 1, 0], ['mutant', .7, .55, 1, 1], ['mutant', .84, .76, 1, 1], ['mutant2', .62, .82, 1.05, 1], ['barrel', .9, .22, 1]] },
  lich: { base: '#1d2a3a', minis: [['ice', .16, .04, 1.2], ['ice', .88, .1, 1], ['lich', .72, .14, 1.35, 1], ['ghoul', .6, .52, 1, 1], ['ghoul', .84, .6, 1, 1], ['paladin', .26, .58, 1, 0], ['mage', .12, .78, 1, 0], ['ranger', .4, .84, 1, 0]] },
  fun: { base: '#2f6d45', minis: [['shroom', .1, .1, 1.2], ['robot', .22, .55, 1, 0], ['duck', .44, .8, .9, 0], ['dino', .62, .45, 1.1, 1], ['wizcat', .82, .7, 1, 1], ['astro', .36, .34, 1, 0], ['shroom', .88, .2, .9]] }
};
const BUST = { grim: 'bMarine', metro: 'bMask', lich: 'bCrown', fun: 'bRobot' };
const MSZ = { ruin: [40, 40], ruin2: [34, 30], tunnel: [70, 50], ice: [26, 30], lich: [30, 44], barrel: [14, 16], bugbig: [28, 32], heavy: [22, 32], shroom: [22, 26], dino: [24, 28] };
const BD = { minis: [], hop: 0, dice: [3, 5], roll: 0 };
function miniCanvas(kind, w, h, set) {
  const k = lowfx() ? 1.5 : 2.5, c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k); c.style.width = w + 'px'; c.style.height = h + 'px';
  const x = c.getContext('2d'); x.scale(k, k); x.lineJoin = 'round'; x.lineCap = 'round';
  try { drawMini(x, kind, w, h, set); } catch (e) {}
  return c;
}
function drawMini(x, kind, w, h, set) {
  const cx = w / 2, by = h - 2.5;
  const R = (a, b, c, d, col) => { x.fillStyle = col; x.fillRect(a, b, c, d); };
  const O = (a, b, r, col, ry) => { x.fillStyle = col; x.beginPath(); x.ellipse(a, b, r, ry || r, 0, 0, TAU); x.fill(); };
  const Pg = (pts, col, st) => { x.fillStyle = col; x.beginPath(); x.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1]); x.closePath(); x.fill(); if (st) { x.strokeStyle = st; x.lineWidth = .6; x.stroke(); } };
  const L = (a, b, c, d, col, lw) => { x.strokeStyle = col; x.lineWidth = lw || 1; x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); };
  const base = (rx) => { O(cx, by + .6, rx || w * .4, '#0c0c0e', 2.4); O(cx, by, rx || w * .4, BSET[set] ? BSET[set].base : '#222', 2); };
  const glowDot = (a, b, r, col) => { O(a, b, r * 2.2, col.replace(')', ',.25)').replace('rgb', 'rgba')); O(a, b, r, col); };
  switch (kind) {
    case 'marine': case 'sarge': case 'heavy': { // бронепехота: массивные наплечники, шлем с решёткой, оружие
      const A1 = '#4b5b70', A2 = '#36434f', TR = '#b08d3c'; base();
      R(cx - 4.5, h - 12, 3.6, 9.5, A2); R(cx + .9, h - 12, 3.6, 9.5, A2); R(cx - 5, h - 4.5, 4.5, 2, '#222'); R(cx + .5, h - 4.5, 4.5, 2, '#222');
      Pg([cx - 6, h - 22, cx + 6, h - 22, cx + 5, h - 11, cx - 5, h - 11], A1); R(cx - 5, h - 13, 10, 2, TR);
      R(cx - 4, h - 25, 8, 4, A2); O(cx - 7, h - 21.5, 4, A1); O(cx + 7, h - 21.5, 4, A1); x.strokeStyle = TR; x.lineWidth = .7; x.beginPath(); x.arc(cx - 7, h - 21.5, 4, Math.PI, TAU); x.stroke(); x.beginPath(); x.arc(cx + 7, h - 21.5, 4, Math.PI, TAU); x.stroke();
      O(cx, h - 26.5, 3.4, A1); R(cx - 2.2, h - 26.5, 4.4, 2.5, '#2b333c'); R(cx - 2, h - 27.6, 4, 1, kind === 'sarge' ? '#ff4a3a' : '#7fe8ff');
      if (kind === 'sarge') { Pg([cx - 1, h - 30, cx + 1, h - 30, cx + 3, h - 35, cx - 3, h - 35], '#9b1c24'); L(cx + 7, h - 18, cx + 11, h - 30, '#cfd6e0', 1.4); R(cx + 5.5, h - 19, 3, 1.4, TR); }
      else if (kind === 'heavy') { R(cx - 9, h - 19, 18, 5, '#2b2f36'); R(cx + 8, h - 18.4, 5, 1.6, '#555c66'); R(cx + 8, h - 16.6, 5, 1.6, '#555c66'); O(cx - 7, h - 21.5, 4.6, A1); }
      else { R(cx - 2, h - 18.5, 12, 3, '#22262c'); R(cx + 9, h - 18, 3, 1.4, '#444'); R(cx + 1, h - 16, 2, 4, '#22262c'); }
      break; }
    case 'bug': case 'bugbig': { // хитиновый пришелец: горбатый, четыре руки-косы, хвост
      const C1 = '#5e2f7a', C2 = '#3c1d52', s = kind === 'bugbig' ? 1.35 : 1; base(w * .42);
      x.save(); x.translate(cx, by); x.scale(s, s);
      Pg([-7, -1, -3, -10, 4, -12, 8, -6, 6, -1], C2); Pg([-3, -2, -2, -6, 0, -2], '#2a1238'); Pg([2, -2, 3, -6, 5, -2], '#2a1238');
      Pg([-4, -10, 0, -20, 6, -18, 7, -11, 3, -8], C1); O(-2, -21, 3.6, C1, 2.8); Pg([-6, -22, -3, -26, -1, -22], '#8b56a8');
      O(-3.8, -21, .8, '#ffe04a'); O(-1.4, -21.4, .8, '#ffe04a');
      L(-1, -16, -9, -13, C1, 1.4); L(-9, -13, -11, -19, '#d8d0e0', 1); L(4, -15, 11, -15, C1, 1.4); L(11, -15, 12, -21, '#d8d0e0', 1);
      L(0, -13, -7, -8, C2, 1.2); L(4, -12, 10, -9, C2, 1.2); L(6, -4, 12, -2, C2, 1.6);
      x.restore(); break; }
    case 'ruin': case 'ruin2': { // обломок готической стены со стрельчатым окном
      const S1 = '#6d6a66', S2 = '#57534f';
      x.fillStyle = S1; x.beginPath(); x.moveTo(1, h - 1); x.lineTo(1, h * .35); x.lineTo(w * .2, h * .2); x.lineTo(w * .32, h * .3); x.lineTo(w * .45, h * .05); x.lineTo(w * .6, h * .22); x.lineTo(w * .75, h * .14); x.lineTo(w - 1, h * .45); x.lineTo(w - 1, h - 1); x.closePath(); x.fill();
      for (let r = 0; r < 8; r++) for (let c = 0; c < 6; c++) if (hash2(r + kind.length, c) > .35) { x.strokeStyle = 'rgba(0,0,0,.22)'; x.lineWidth = .5; x.strokeRect(1 + c * (w / 6) + (r % 2) * 2, h - 1 - (r + 1) * (h / 9), w / 6, h / 9); }
      x.fillStyle = '#1a1a1d'; x.beginPath(); x.moveTo(w * .36, h * .82); x.lineTo(w * .36, h * .48); x.quadraticCurveTo(w * .5, h * .26, w * .64, h * .48); x.lineTo(w * .64, h * .82); x.fill();
      R(w * .49, h * .4, 1, h * .42, S2); R(w * .36, h * .62, w * .28, 1, S2);
      R(0, h - 3, w, 3, S2); O(w * .8, h - 2, 3, '#4a4744', 1.6); O(w * .15, h - 1.5, 2.4, '#4a4744', 1.3);
      break; }
    case 'stalker': case 'stalker2': { // выживший: плащ, противогаз, фонарь на каске, автомат
      const CO = kind === 'stalker2' ? '#4b5236' : '#5a4632'; base();
      R(cx - 4, h - 11, 3.4, 9, '#2c2a26'); R(cx + .6, h - 11, 3.4, 9, '#2c2a26');
      Pg([cx - 5.5, h - 22, cx + 5.5, h - 22, cx + 6.5, h - 9, cx - 6.5, h - 9], CO); R(cx - 6, h - 20, 2.2, 9, '#3b3a35'); R(cx - 5, h - 14, 10, 1.4, '#2b241c');
      O(cx, h - 25, 3.6, '#5d615e'); R(cx - 3.8, h - 28.6, 7.6, 2.2, '#3c403c'); glowDot(cx + 2.6, h - 28, .9, 'rgb(255,226,122)');
      O(cx - 1.4, h - 25.4, 1, '#8fd3a0'); O(cx + 1.4, h - 25.4, 1, '#8fd3a0'); O(cx, h - 22.6, 1.4, '#2b2d2b'); R(cx - .7, h - 21.6, 1.4, 1.5, '#555');
      R(cx - 3, h - 17.5, 11, 2.2, '#1f1f1f'); R(cx + 2, h - 15.6, 1.6, 3, '#1f1f1f'); R(cx + 7.5, h - 17.2, 2.5, 1, '#333');
      break; }
    case 'mutant': case 'mutant2': { // мутант: бледный, сгорбленный, длинные руки
      const SK = kind === 'mutant2' ? '#8f8a7a' : '#a99f8f'; base();
      L(cx - 2, h - 10, cx - 4, h - 3, SK, 2); L(cx + 2, h - 10, cx + 4, h - 3, SK, 2);
      Pg([cx - 6, h - 19, cx + 4, h - 21, cx + 5, h - 11, cx - 4, h - 9], SK); O(cx - 4, h - 20, 3.2, SK);
      O(cx - 5.2, h - 20.4, .7, '#ff3b30'); O(cx - 3, h - 20.6, .7, '#ff3b30'); R(cx - 5.5, h - 18.4, 3, .6, '#3a2020');
      L(cx - 4, h - 17, cx - 9, h - 8, SK, 1.6); L(cx + 3, h - 18, cx + 8, h - 9, SK, 1.6); L(cx - 9, h - 8, cx - 10, h - 6, '#e8e0d0', .7); L(cx + 8, h - 9, cx + 9, h - 7, '#e8e0d0', .7);
      for (let i = 0; i < 3; i++) R(cx - 3 + i * 2, h - 19 + i, .8, 4, 'rgba(90,40,40,.5)');
      break; }
    case 'tunnel': { // арка тоннеля с кабелями и лампой
      x.fillStyle = '#4e4a45'; x.beginPath(); x.moveTo(0, h); x.lineTo(0, h * .45); x.quadraticCurveTo(cx, -h * .25, w, h * .45); x.lineTo(w, h); x.closePath(); x.fill();
      x.fillStyle = '#121112'; x.beginPath(); x.moveTo(w * .14, h); x.lineTo(w * .14, h * .55); x.quadraticCurveTo(cx, h * .02, w * .86, h * .55); x.lineTo(w * .86, h); x.closePath(); x.fill();
      for (let i = 0; i < 3; i++) { x.strokeStyle = ['#2a2a2a', '#6b2b22', '#2f3b2a'][i]; x.lineWidth = .9; x.beginPath(); x.moveTo(w * .16, h * (.62 + i * .05)); x.quadraticCurveTo(cx, h * (.1 + i * .05), w * .84, h * (.62 + i * .05)); x.stroke(); }
      glowDot(cx, h * .2, 1.3, 'rgb(255,210,120)');
      const g = x.createLinearGradient(0, h * .6, 0, h); g.addColorStop(0, 'rgba(255,200,120,0)'); g.addColorStop(1, 'rgba(255,200,120,.12)'); x.fillStyle = g; x.fillRect(w * .14, h * .6, w * .72, h * .4);
      break; }
    case 'barrel': { R(2, 2, w - 4, h - 3, '#3d5a3a'); R(2, 5, w - 4, 1, '#22331f'); R(2, h - 5, w - 4, 1, '#22331f'); O(cx, 2.4, (w - 4) / 2, '#4a6b46', 1.4); glowDot(cx, 1, .7, 'rgb(255,150,60)'); break; }
    case 'lich': { // король-лич на ледяном троне: шипастая корона, светящиеся глаза, рунный меч
      O(cx, by + .6, w * .45, '#0c0c0e', 2.6); O(cx, by, w * .45, '#1d2a3a', 2.2);
      Pg([cx - 12, h - 3, cx - 12, h - 30, cx - 9, h - 40, cx - 6, h - 33, cx - 3, h - 43, cx, h - 35, cx + 3, h - 43, cx + 6, h - 33, cx + 9, h - 40, cx + 12, h - 30, cx + 12, h - 3], '#5c8fb8', '#a9d8ff');
      Pg([cx - 9, h - 4, cx - 9, h - 28, cx + 9, h - 28, cx + 9, h - 4], '#3d6688');
      R(cx - 5, h - 14, 10, 4, '#2b3442'); R(cx - 5, h - 10, 3.5, 7, '#2b3442'); R(cx + 1.5, h - 10, 3.5, 7, '#2b3442');
      Pg([cx - 6, h - 26, cx + 6, h - 26, cx + 5, h - 13, cx - 5, h - 13], '#3a4556'); R(cx - 5, h - 16, 10, 1.4, '#7f97b0');
      Pg([cx - 10, h - 25, cx - 5, h - 27, cx - 4, h - 22, cx - 9, h - 20], '#4f5d72'); Pg([cx + 10, h - 25, cx + 5, h - 27, cx + 4, h - 22, cx + 9, h - 20], '#4f5d72');
      L(cx - 10, h - 25, cx - 12, h - 29, '#a9d8ff', .8); L(cx + 10, h - 25, cx + 12, h - 29, '#a9d8ff', .8);
      O(cx, h - 29.5, 3.4, '#3a4556'); Pg([cx - 3.6, h - 31, cx - 4.4, h - 36, cx - 2, h - 32.5, cx, h - 37.5, cx + 2, h - 32.5, cx + 4.4, h - 36, cx + 3.6, h - 31], '#5e6f86');
      glowDot(cx - 1.3, h - 29.6, .6, 'rgb(110,230,255)'); glowDot(cx + 1.3, h - 29.6, .6, 'rgb(110,230,255)');
      L(cx + 7, h - 4, cx + 7, h - 26, 'rgba(110,230,255,.35)', 3); L(cx + 7, h - 4, cx + 7, h - 26, '#bfe9ff', 1.2); R(cx + 4.5, h - 20, 5, 1.4, '#5e6f86');
      for (let i = 0; i < 4; i++) R(cx + 6.6, h - 24 + i * 4, .8, 1.4, 'rgb(110,230,255)');
      break; }
    case 'ghoul': { base(); const G = '#7c8f6e';
      L(cx - 1.5, h - 10, cx - 2.5, h - 3, G, 1.4); L(cx + 1.5, h - 10, cx + 3, h - 3, G, 1.4);
      Pg([cx - 4, h - 19, cx + 4, h - 19, cx + 3, h - 9, cx - 3, h - 9], '#4b4a3c'); O(cx - 1, h - 21.5, 2.8, G);
      O(cx - 2, h - 22, .6, '#b6ff6a'); O(cx, h - 22, .6, '#b6ff6a'); L(cx - 3, h - 17, cx - 8, h - 13, G, 1.2); L(cx + 3, h - 17, cx + 7, h - 20, G, 1.2);
      break; }
    case 'paladin': { base(); R(cx - 3.5, h - 11, 3, 9, '#8a8f99'); R(cx + .5, h - 11, 3, 9, '#8a8f99');
      Pg([cx - 5, h - 21, cx + 5, h - 21, cx + 4.5, h - 11, cx - 4.5, h - 11], '#d9dde4'); R(cx - 4.5, h - 13, 9, 1.4, '#d4a73a'); O(cx, h - 23.5, 3, '#c9ced6'); R(cx - 1.8, h - 24, 3.6, .9, '#222');
      Pg([cx - 9, h - 20, cx - 3, h - 20, cx - 3, h - 12, cx - 6, h - 9, cx - 9, h - 12], '#2d5fa8', '#d4a73a'); R(cx - 6.4, h - 18, .9, 6, '#d4a73a'); R(cx - 8, h - 15.6, 4, .9, '#d4a73a');
      L(cx + 5, h - 14, cx + 9, h - 25, '#6b4a2a', 1.1); R(cx + 7, h - 28, 4.5, 3.4, '#b9bec8'); break; }
    case 'mage': { base(); Pg([cx - 5, h - 3, cx + 5, h - 3, cx + 3, h - 19, cx - 3, h - 19], '#5b2f8f'); R(cx - 4.5, h - 6, 9, 1.4, '#d4a73a');
      O(cx, h - 21, 2.6, '#e6c3a0'); Pg([cx - 5, h - 22, cx + 5, h - 22, cx + 1, h - 33], '#4a2475'); L(cx + 6, h - 3, cx + 6, h - 25, '#6b4a2a', 1); glowDot(cx + 6, h - 26, 1.3, 'rgb(255,120,220)'); break; }
    case 'ranger': { base(); R(cx - 3.5, h - 11, 3, 9, '#3b3324'); R(cx + .5, h - 11, 3, 9, '#3b3324');
      Pg([cx - 5, h - 21, cx + 5, h - 21, cx + 5, h - 10, cx - 5, h - 10], '#3f6b38'); Pg([cx - 3.6, h - 20, cx + 3.6, h - 20, cx, h - 27], '#2f5229'); O(cx, h - 22.4, 2.2, '#d9b38c'); R(cx - 1.6, h - 23.4, 3.2, 1, '#2f5229');
      x.strokeStyle = '#7a5530'; x.lineWidth = 1; x.beginPath(); x.arc(cx + 6, h - 16, 7, -1.2, 1.2); x.stroke(); L(cx + 8.6, h - 22.6, cx + 8.6, h - 9.4, '#ddd', .4); break; }
    case 'ice': { const cs = [[.2, .35, .9], [.42, .1, 1], [.65, .3, .85], [.82, .55, .7]];
      for (const [u, t, s] of cs) Pg([w * u - 3 * s, h - 2, w * u - 2 * s, h * t + 3, w * u, h * t, w * u + 2 * s, h * t + 3, w * u + 3 * s, h - 2], 'rgba(150,215,255,.85)', '#e2f6ff');
      O(cx, h - 1.5, w * .45, 'rgba(220,240,255,.7)', 1.6); break; }
    case 'robot': { base(); R(cx - 3, h - 9, 2.4, 7, '#7c8590'); R(cx + .6, h - 9, 2.4, 7, '#7c8590'); R(cx - 5, h - 19, 10, 10, '#b9c2cc'); R(cx - 3, h - 16, 6, 4, '#38414c'); glowDot(cx, h - 14, .8, 'rgb(90,255,170)');
      R(cx - 4.5, h - 27, 9, 7.5, '#d7dee6'); R(cx - 3.5, h - 26, 7, 5, '#1d2630'); O(cx - 1.6, h - 23.8, .8, '#5affaa'); O(cx + 1.6, h - 23.8, .8, '#5affaa');
      x.strokeStyle = '#5affaa'; x.lineWidth = .6; x.beginPath(); x.arc(cx, h - 23.2, 1.6, .3, Math.PI - .3); x.stroke(); L(cx, h - 27, cx, h - 30, '#7c8590', .7); glowDot(cx, h - 30.5, .8, 'rgb(255,80,80)');
      L(cx - 5, h - 17, cx - 8, h - 12, '#9aa3ad', 1.4); L(cx + 5, h - 17, cx + 8, h - 21, '#9aa3ad', 1.4); break; }
    case 'duck': { base(w * .38); O(cx, h - 8, 7, '#ffd23a', 5); O(cx - 3, h - 15, 4.4, '#ffd23a'); Pg([cx - 8.5, h - 15.4, cx - 6.4, h - 16.6, cx - 6.4, h - 14], '#ff8a1f'); O(cx - 4, h - 16.2, .9, '#111'); O(cx + 3.6, h - 9, 3.4, '#f0be20', 2.2); break; }
    case 'dino': { base(); Pg([cx + 10, h - 6, cx + 4, h - 10, cx - 2, h - 8], '#4fb35a'); O(cx + 1, h - 11, 6, '#5cc468', 5); R(cx - 2, h - 7, 2.4, 5, '#4fb35a'); R(cx + 2, h - 7, 2.4, 5, '#4fb35a');
      O(cx - 4, h - 19, 5, '#5cc468', 4); R(cx - 9, h - 17.4, 6, 2.6, '#5cc468'); O(cx - 5, h - 21, 1.2, '#fff'); O(cx - 5.4, h - 21, .6, '#111'); R(cx - 8.6, h - 15.6, 4, .6, '#2d6b34');
      L(cx - 4, h - 12, cx - 6, h - 11, '#4fb35a', 1); for (let i = 0; i < 4; i++) Pg([cx - 2 + i * 3, h - 16 + i * .8, cx - .5 + i * 3, h - 19 + i * .8, cx + 1 + i * 3, h - 16 + i * .8], '#f2a33a'); break; }
    case 'wizcat': { base(); O(cx, h - 8, 5.6, '#e08a3c', 5); O(cx, h - 16, 4.4, '#e08a3c'); Pg([cx - 4, h - 19, cx - 3.4, h - 23, cx - 1.4, h - 20], '#e08a3c'); Pg([cx + 4, h - 19, cx + 3.4, h - 23, cx + 1.4, h - 20], '#e08a3c');
      Pg([cx - 5.4, h - 20, cx + 5.4, h - 20, cx + 1, h - 31], '#3b4fb8'); O(cx, h - 20, 6, '#3b4fb8', 1.2); O(cx + .4, h - 26, .8, '#ffd24a');
      O(cx - 1.6, h - 16.4, .8, '#1a1a1a'); O(cx + 1.6, h - 16.4, .8, '#1a1a1a'); O(cx, h - 14.8, .5, '#ff7aa0'); L(cx + 5, h - 6, cx + 9, h - 12, '#e08a3c', 1.4); break; }
    case 'astro': { base(); R(cx - 3.5, h - 10, 3, 8, '#e6e8ec'); R(cx + .5, h - 10, 3, 8, '#e6e8ec'); R(cx - 5, h - 20, 10, 11, '#f2f4f7'); R(cx - 7, h - 19, 2.4, 8, '#d9dce2');
      R(cx - 2, h - 17, 4, 3, '#ff6b3a'); O(cx, h - 24, 5, '#f2f4f7'); O(cx, h - 24, 3.6, '#20324f', 3); O(cx - 1.2, h - 25, 1, 'rgba(255,255,255,.7)'); break; }
    case 'shroom': { R(cx - 2.4, h * .45, 4.8, h * .55 - 2, '#efe6d2'); O(cx, h * .45, w * .44, '#d8352a', h * .3); x.fillStyle = '#d8352a'; x.fillRect(cx - w * .44, h * .45, w * .88, 1);
      for (const [u, v, r] of [[-.2, .32, 2], [.15, .28, 1.6], [.3, .42, 1.2], [-.33, .44, 1]]) O(cx + w * u, h * v, r, '#fff6e8'); O(cx - 1, h * .7, .6, '#222'); O(cx + 1, h * .7, .6, '#222'); break; }
    // бюсты: голова и плечи на постаменте
    case 'bMarine': { R(2, h - 9, w - 4, 9, '#2a2a2e'); R(1, h - 10, w - 2, 1.6, '#b08d3c'); O(cx - 8, h - 12, 5, '#4b5b70'); O(cx + 8, h - 12, 5, '#4b5b70'); R(cx - 6, h - 15, 12, 6, '#36434f');
      O(cx, h - 20, 6, '#4b5b70', 6.5); R(cx - 4, h - 19, 8, 4.4, '#2b333c'); for (let i = 0; i < 4; i++) R(cx - 3 + i * 2, h - 18.4, .7, 3.4, '#556'); R(cx - 4, h - 22.6, 8, 1.4, '#7fe8ff'); break; }
    case 'bMask': { R(2, h - 9, w - 4, 9, '#3a3532'); R(1, h - 10, w - 2, 1.6, '#6a5a48'); Pg([cx - 10, h - 10, cx + 10, h - 10, cx + 7, h - 15, cx - 7, h - 15], '#5a4632');
      O(cx, h - 20, 6.4, '#5d615e', 7); O(cx - 2.6, h - 22, 2, '#8fd3a0'); O(cx + 2.6, h - 22, 2, '#8fd3a0'); O(cx, h - 16, 2.6, '#2b2d2b'); R(cx - 1.2, h - 14.4, 2.4, 2.4, '#555'); R(cx - 6.8, h - 25, 13.6, 3, '#3c403c'); break; }
    case 'bCrown': { R(2, h - 9, w - 4, 9, '#2b3442'); R(1, h - 10, w - 2, 1.6, '#7f97b0'); Pg([cx - 11, h - 10, cx + 11, h - 10, cx + 8, h - 16, cx - 8, h - 16], '#3a4556');
      O(cx, h - 19, 5.6, '#3a4556', 6.4); Pg([cx - 6, h - 22, cx - 7.6, h - 31, cx - 3.4, h - 25, cx, h - 33, cx + 3.4, h - 25, cx + 7.6, h - 31, cx + 6, h - 22], '#5e6f86', '#a9d8ff');
      glowDot(cx - 2, h - 20, .9, 'rgb(110,230,255)'); glowDot(cx + 2, h - 20, .9, 'rgb(110,230,255)'); break; }
    case 'bRobot': { R(2, h - 9, w - 4, 9, '#5c6670'); R(1, h - 10, w - 2, 1.6, '#9aa3ad'); R(cx - 9, h - 26, 18, 15, '#d7dee6'); R(cx - 7, h - 24, 14, 10, '#1d2630');
      O(cx - 3, h - 20, 1.6, '#5affaa'); O(cx + 3, h - 20, 1.6, '#5affaa'); x.strokeStyle = '#5affaa'; x.lineWidth = .8; x.beginPath(); x.arc(cx, h - 19, 3, .3, Math.PI - .3); x.stroke(); L(cx, h - 26, cx, h - 30, '#7c8590', .8); glowDot(cx, h - 31, 1, 'rgb(255,80,80)'); break; }
  }
}
function boardTex(c, set) {
  const k = c.width / BRD.w, x = c.getContext('2d'), W = BRD.w, H = BRD.d; x.save(); x.scale(k, k);
  const S = { grim: ['#3b3631', '#2e2a26'], metro: ['#56524c', '#45413c'], lich: ['#cfe1ee', '#b3cde0'], fun: ['#3f9a5d', '#368a52'] }[set];
  x.fillStyle = S[0]; x.fillRect(0, 0, W, H);
  if (set === 'grim') { for (let i = 0; i < 70; i++) { x.fillStyle = hash2(i, 1) > .5 ? 'rgba(0,0,0,.18)' : 'rgba(255,240,220,.06)'; x.beginPath(); x.ellipse(hash2(i, 2) * W, hash2(i, 3) * H, 1 + hash2(i, 4) * 4, .8 + hash2(i, 5) * 2.4, 0, 0, TAU); x.fill(); }
    x.strokeStyle = 'rgba(160,150,130,.25)'; x.lineWidth = .4; for (let i = 0; i < W; i += 16) x.strokeRect(i, H * .3, 16, 16); x.fillStyle = 'rgba(10,8,6,.55)'; x.beginPath(); x.ellipse(W * .5, H * .62, 12, 7, 0, 0, TAU); x.fill(); }
  if (set === 'metro') { for (let i = 0; i < W; i += 12) for (let j = 0; j < H; j += 12) { x.fillStyle = (i + j) % 24 ? S[1] : S[0]; x.fillRect(i, j, 11.4, 11.4); }
    for (let i = 0; i < W; i += 7) { x.fillStyle = '#4a3a2c'; x.fillRect(i, H * .3, 4, 18); } x.fillStyle = '#9a9a9e'; x.fillRect(0, H * .3 + 3, W, 1.4); x.fillRect(0, H * .3 + 13, W, 1.4);
    x.fillStyle = 'rgba(40,60,80,.45)'; x.beginPath(); x.ellipse(W * .3, H * .82, 10, 3.4, 0, 0, TAU); x.fill(); }
  if (set === 'lich') { x.strokeStyle = 'rgba(70,110,150,.3)'; x.lineWidth = .5; const r = 8;
    for (let j = 0; j < H / (r * 1.5) + 1; j++) for (let i = 0; i < W / (r * 1.73) + 1; i++) { const hx = i * r * 1.73 + (j % 2) * r * .865, hy = j * r * 1.5; x.beginPath(); for (let a = 0; a < 6; a++) { const t = a / 6 * TAU + Math.PI / 6; x.lineTo(hx + Math.cos(t) * r, hy + Math.sin(t) * r); } x.closePath(); x.stroke(); }
    x.strokeStyle = 'rgba(120,190,240,.6)'; x.lineWidth = .6; x.beginPath(); x.moveTo(W * .5, 0); x.lineTo(W * .55, H * .3); x.lineTo(W * .48, H * .5); x.lineTo(W * .6, H); x.stroke(); }
  if (set === 'fun') { const cols = ['#ffd23a', '#ff5a5a', '#3aa0ff', '#b46bff', '#fff'];
    for (let i = 0; i < 14; i++) { const t = i / 13, px = 10 + t * (W - 20), py = H * .5 + Math.sin(t * 6) * H * .3; x.fillStyle = cols[i % 5]; x.fillRect(px - 5, py - 5, 10, 10); x.strokeStyle = 'rgba(0,0,0,.25)'; x.strokeRect(px - 5, py - 5, 10, 10); } }
  x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 2; x.strokeRect(1, 1, W - 2, H - 2);
  x.restore();
}
// игральные кости: три видимые грани с точками
const PIPS = { 1: [[.5, .5]], 2: [[.27, .27], [.73, .73]], 3: [[.25, .25], [.5, .5], [.75, .75]], 4: [[.27, .27], [.73, .27], [.27, .73], [.73, .73]], 5: [[.25, .25], [.75, .25], [.5, .5], [.25, .75], [.75, .75]], 6: [[.27, .22], [.73, .22], [.27, .5], [.73, .5], [.27, .78], [.73, .78]] };
const pipBg = (n, col) => PIPS[n].map(([u, v]) => `radial-gradient(circle at ${u * 100}% ${v * 100}%, ${col} 0 1.3px, transparent 1.6px)`).join(',');
function dieHtml(i, n, bg, dot) {
  const s = 9, sides = [n, (n % 6) + 1, ((n + 2) % 6) + 1];
  return `<div class="dk-die" data-d="${i}">` + box(s, s, s, { all: `background:${bg};border-radius:1.5px`, front: `background:${pipBg(sides[1], dot)},${bg}`, top: `background:${pipBg(sides[0], dot)},${bg}`, left: `background:${pipBg(sides[2], dot)},${bg}`, noback: true }) + '</div>';
}
function boardHtml() {
  const set = BSET[cfg.board] ? cfg.board : 'grim', S = BSET[set], y = D.y;
  let h = at(BRD.x, y - BRD.h, BRD.z, box(BRD.w, BRD.h, BRD.d, { all: 'background:#1a1714', top: 'background:#1a1714', front: 'background:linear-gradient(#2a2420,#171310)' , html: { top: `<canvas class="dk-btex" width="${BRD.w * 3}" height="${BRD.d * 3}"></canvas>` } }), 'dk-board');
  const list = S.minis.map((m, i) => ({ m, i })).sort((a, b) => a.m[2] - b.m[2]);
  for (const { m, i } of list) {
    const [kind, u, v, sc0] = m, sc = sc0 * 1.3, sz = MSZ[kind] || [22, 34], w = sz[0] * sc, hh = sz[1] * sc;
    const px = BRD.x + 6 + u * (BRD.w - 12), pz = BRD.z + 6 + v * (BRD.d - 12);
    h += at(px - w / 2, y - BRD.h - hh, pz, `<div class="dk-mini" data-i="${i}" data-k="${kind}" style="width:${w}px;height:${hh}px"></div>`, 'dk-mw');
  }
  // бюст на постаменте, коробка с картами и книжка правил, кубики
  h += at(1486, y - 34, 36, `<div class="dk-mini dk-bust" data-k="${BUST[set]}" style="width:26px;height:34px"></div>`, 'dk-mw');
  h += at(1486, y - 6, 112, box(20, 6, 28, { all: 'background:#7a1f22', top: 'background:linear-gradient(135deg,#a8282c,#6d1a1d);', front: 'background:#5b1517', noback: true }), 'dk-cards');
  h += at(1462, y - 4.5, 158, box(28, 3, 18, { all: 'background:#ddd2b8', top: 'background:linear-gradient(90deg,#2b3b56 0 8%,#e9dfc6 8%)', noback: true }), 'dk-rules');
  const dc = { grim: ['#e8e2d0', '#7a1f22'], metro: ['#2b2b2b', '#e8c35a'], lich: ['#cfe8ff', '#1d3a5a'], fun: ['#ff5a5a', '#fff'] }[set];
  h += at(1340, y - 9, 160, dieHtml(0, BD.dice[0], dc[0], dc[1])) + at(1354, y - 9, 166, dieHtml(1, BD.dice[1], dc[0], dc[1]));
  return h;
}
function boardMount() {
  BD.minis = [];
  if (!el || cfg.top !== 'board') return;
  const set = BSET[cfg.board] ? cfg.board : 'grim';
  const t = el.querySelector('.dk-btex'); if (t) boardTex(t, set);
  for (const d of el.querySelectorAll('.dk-mini')) { d.appendChild(miniCanvas(d.dataset.k, parseFloat(d.style.width), parseFloat(d.style.height), set)); if (!/^(ruin|ruin2|tunnel|ice|barrel|shroom)$/.test(d.dataset.k) && !d.classList.contains('dk-bust')) BD.minis.push(d); }
}
// на долю такта фигурки подпрыгивают по очереди (одна «ходит»), раз в несколько тактов бросаем кубики
function boardStep() {
  if (!BD.minis.length || lowfx()) return;
  if (A.playing && A.beat) {
    BD.hop++; const n = BD.minis.length;
    for (let i = 0; i < n; i++) { const d = BD.minis[i], up = (i + BD.hop) % 3 === 0; if (d._up !== up) { d._up = up; d.style.transform = up ? 'translateY(-2.5px)' : ''; } }
    if (BD.hop % 16 === 0) rollDice();
  }
}
function rollDice(withSound) {
  if (!el) return;
  BD.dice = [1 + (Math.random() * 6 | 0), 1 + (Math.random() * 6 | 0)];
  const set = BSET[cfg.board] ? cfg.board : 'grim', dc = { grim: ['#e8e2d0', '#7a1f22'], metro: ['#2b2b2b', '#e8c35a'], lich: ['#cfe8ff', '#1d3a5a'], fun: ['#ff5a5a', '#fff'] }[set];
  el.querySelectorAll('.dk-die').forEach((d, i) => { const t = document.createElement('div'); t.innerHTML = dieHtml(i, BD.dice[i], dc[0], dc[1]); const nd = t.firstElementChild; nd.classList.add('roll'); d.replaceWith(nd); });
  if (withSound) snd('dice');
  if (D3.on) d3Roll();
}

/* ================= первый ящик тумбы: хранилище альбомов (вместо «выбросить») ================= */
// Альбом с полки перетаскивают на ящик — он выдвигается, альбом ложится внутрь и хранится в room.json (desk.drawer).
// Клик по ящику — открыть, посмотреть, что внутри, вернуть альбом на полку или включить его.
const DRW = { x: D.x + D.w - 156 + 8, y: D.y + D.th + 8, z: D.z + 14 + (D.d - 30), w: 130, h: 100, d: 112, out: 78 };
function drwRec(k) {
  try { if (window.Room.rec) { const r = window.Room.rec(k); if (r) return r; } } catch (e) {}
  // запасной вариант, пока уголок не отдаёт rec(): название из ключа, обложка — по первому треку
  try {
    if (k.startsWith('t:')) { const t = byId[k.slice(2)]; return t ? { k, name: t.title, sub: t.artist, cov: t.cover ? t.id : null, ids: [t.id] } : null; }
    const name = k.slice(2), its = (allTracks || []).filter(t => (t.album || '') === name);
    if (!its.length) return null;
    const c = its.find(t => t.cover); return { k, name, sub: its[0].artist, cov: c ? c.id : null, ids: its.map(t => t.id) };
  } catch (e) { return null; }
}
const covCss = id => id ? `url('${base()}/cover/${encodeURIComponent(id)}')` : 'none';
function drawerInside() {
  // альбомы стоят в ящике, как пластинки в ящике магазина: верхний край торчит над передней стенкой
  const list = (cfg.drawer || []).slice(0, 8).reverse();
  return list.map((k, i) => {
    const r = drwRec(k) || { name: '?' }, n = list.length - 1 - i;
    const x = 10 + (hash2(n, 3) * 54) | 0, z = -70 + i * 8, rot = ((hash2(n, 5) - .5) * 8).toFixed(1);
    return at(x, -16 - ((hash2(n, 6) * 6) | 0), z, `<i class="dk-dcov" style="transform:rotate(${rot}deg);background-image:${covCss(r.cov)};--h:${(hash2(r.name.length, 7) * 360) | 0}"><b>${E((r.name || '?')[0].toUpperCase())}</b></i>`);
  }).join('');
}
function drawerHtml() {
  const w = WOODS[cfg.wood], n = (cfg.drawer || []).length;
  const tray = `<div class="g3 dk-dtray">` +
    at(0, 44, -DRW.d, `<div class="dk-dfloor" style="width:${DRW.w}px;height:${DRW.d}px"></div>`, '', 'rotateX(90deg)') + `<div class="g3 dk-dins">${drawerInside()}</div>` +
    at(0, 10, -DRW.d, `<div class="dk-dwall" style="width:${DRW.d}px;height:34px;background:${w.side}"></div>`, '', 'rotateY(-90deg)') +
    '</div>';
  return `<div class="g3 dk-drawer${cfg.drOpen ? ' open' : ''}" data-room-drop="drawer" style="transform:translate3d(${DRW.x}px,${DRW.y}px,${DRW.z + 1.5}px)">
    <div class="g3 dk-dmove">${tray}<div class="dk-dfront" style="width:${DRW.w}px;height:${DRW.h}px;background:${w.front}"><i></i>${n ? `<s class="dk-dcount">${n}</s>` : '<s class="dk-note">♪</s>'}</div></div></div>`;
}
let drMenu = null, drT = 0;
function drawerEl() { return el && el.querySelector('.dk-drawer'); }
function drawerOpen(on) {
  const d = drawerEl(); if (!d) return;
  if (d.classList.contains('open') !== on) { d.classList.toggle('open', on); snd(on ? 'slideOut' : 'slideIn'); }
}
function drawerRefresh() {
  const d = drawerEl(); if (!d) return;
  const f = d.querySelector('.dk-dins'); if (f) f.innerHTML = drawerInside();
  const fr = d.querySelector('.dk-dfront'), n = (cfg.drawer || []).length;
  if (fr) { const s = fr.querySelector('s'); if (s) s.outerHTML = n ? `<s class="dk-dcount">${n}</s>` : '<s class="dk-note">♪</s>'; }
}
function drawerMenu(ev) {
  closeDrawerMenu();
  drawerOpen(true);
  const m = drMenu = document.createElement('div'); m.className = 'dk-dmenu';
  const list = (cfg.drawer || []).map(k => ({ k, r: drwRec(k) })).filter(o => o.r);
  m.innerHTML = `<div class="dk-dmh"><b>${E(trR('Ящик стола'))}</b><button data-a="x" title="${E(trR('Закрыть'))}">✕</button></div>` +
    (list.length ? `<div class="dk-dml">${list.map(({ k, r }) => `<div class="dk-dmi" data-k="${E(k)}"><i style="background-image:${covCss(r.cov)}"></i><span><b>${E(r.name)}</b><small>${E(r.sub || '')}</small></span>
      <button data-a="play" title="${E(trR('Включить'))}">▶</button><button data-a="shelf">${E(trR('На полку'))}</button></div>`).join('')}</div>`
      : `<p>${E(trR('Ящик пуст. Перетащи сюда альбом с полки — он сохранится здесь, а не выбросится.'))}</p>`);
  (document.fullscreenElement || document.body).appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, ev.clientX - r.width / 2)) + 'px';
  m.style.top = Math.max(8, Math.min(innerHeight - r.height - 8, ev.clientY - r.height - 16)) + 'px';
  m.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.a === 'x') return closeDrawerMenu(true);
    const k = b.closest('.dk-dmi').dataset.k;
    if (b.dataset.a === 'play') { const rr = drwRec(k); if (rr && rr.ids && rr.ids.length) try { playList(rr.ids, 0); } catch (er) {} return; }
    if (b.dataset.a === 'shelf') {
      let ok = false;
      try { if (window.Room.placeAlbum) ok = window.Room.placeAlbum(k) !== false; else { const s = window.Room.state(); const i = s.shelves[0].length <= s.shelves[1].length ? 0 : 1; if (!s.shelves.some(a => a.includes(k))) s.shelves[i].push(k); window.Room.save(); window.Room.refresh(); ok = true; } } catch (er) {}
      if (!ok) { if (typeof toast === 'function') toast(trR('Полки заполнены: убери что-нибудь')); return; }
      cfg.drawer = cfg.drawer.filter(x => x !== k); saveCfg(); drawerRefresh(); snd('click');
      drawerMenu({ clientX: parseFloat(m.style.left) + m.offsetWidth / 2, clientY: parseFloat(m.style.top) + m.offsetHeight + 16 });
    }
  };
  setTimeout(() => document.addEventListener('pointerdown', drOutside, true), 0);
}
function drOutside(e) { if (drMenu && !drMenu.contains(e.target) && !e.target.closest('.dk-drawer')) closeDrawerMenu(true); }
function closeDrawerMenu(shut) {
  document.removeEventListener('pointerdown', drOutside, true);
  if (drMenu) { drMenu.remove(); drMenu = null; }
  if (shut) drawerOpen(false);
}
// уголок отпустил альбом над ящиком
window.addEventListener('room-album-drop', e => {
  const d = e.detail; if (!d || d.id !== 'drawer' || !d.k) return;
  cfg.drawer = [d.k].concat((cfg.drawer || []).filter(x => x !== d.k)).slice(0, 60);
  d.ok = true; saveCfg();
  drawerOpen(true); drawerRefresh(); snd('thud');
  if (typeof toast === 'function') toast(trR('Альбом убран в ящик стола'));
  clearTimeout(drT); drT = setTimeout(() => { if (!drMenu) drawerOpen(false); }, 1400);
});

/* ================= сменный циферблат настенных часов уголка ================= */
// Часы и стрелки рисует уголок (room.js, .rm-clock .clk-face, реальное время компьютера). Мы только кладём под стрелки
// свой циферблат-холст (рисуется один раз) и меняем вид стрелок классом; цифровое табло обновляем раз в секунду.
const CLOCKS = { classic: 'Обычный', military: 'Военный, 24 часа', digital: 'Цифровой', roman: 'Римский' };
const ROMAN = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
let clkT = 0, clkMenu = null;
// пасхалка: после бонга часы мигают зелёным «4:20» (событие room-bong от модуля предметов)
const BONG = { until: 0 };
const bongOn = () => performance.now() < BONG.until;
const bongBlink = () => BONG.sec != null ? BONG.sec % 2 === 0 : Math.floor(performance.now() / 500) % 2 === 0; // в 3D ядро перерисовывает часы раз в секунду
function clockFace() { return root && root.querySelector('.rm-clock .clk-face'); }
function clockApply() {
  const f = clockFace(); if (!f) return;
  const wrap = f.closest('.rm-clock'), skin = CLOCKS[cfg.clock] ? cfg.clock : 'classic';
  if (wrap.dataset.skin !== skin) wrap.dataset.skin = skin;
  let c = f.querySelector('canvas.dk-clk');
  if (skin === 'classic') { if (c) c.remove(); clockTimer(); return; }
  const S = 92, k = lowfx() ? 2 : 3;
  if (!c) { c = document.createElement('canvas'); c.className = 'dk-clk'; c.width = c.height = S * k; f.appendChild(c); } // в конец: уголок обращается к стрелкам по индексу
  if (c.dataset.skin !== skin || skin === 'digital' || c.dataset.bong) { c.dataset.skin = skin; clockDraw(c, skin, k, S); }
  c.dataset.bong = bongOn() ? '1' : '';
  clockTimer();
}
function clockDraw(c, skin, k, S) {
  const x = c.getContext('2d'), R = S / 2; x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, S, S);
  x.translate(R, R); x.textAlign = 'center'; x.textBaseline = 'middle';
  const ring = (r, col) => { x.fillStyle = col; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.fill(); };
  if (skin === 'military') {
    ring(R - 4, '#14181a'); ring(R - 5, '#1d2326');
    for (let i = 0; i < 60; i++) { const a = i / 60 * TAU, l = i % 5 ? 2 : 4.5; x.strokeStyle = i % 5 ? 'rgba(230,230,210,.55)' : '#eeead8'; x.lineWidth = i % 5 ? .5 : 1.2; x.beginPath(); x.moveTo(Math.sin(a) * (R - 6), -Math.cos(a) * (R - 6)); x.lineTo(Math.sin(a) * (R - 6 - l), -Math.cos(a) * (R - 6 - l)); x.stroke(); }
    x.font = `700 10px 'Arial Narrow',Arial,sans-serif`; x.fillStyle = '#f2eedc';
    for (let i = 1; i <= 12; i++) { const a = i / 12 * TAU; x.fillText(String(i), Math.sin(a) * (R - 16), -Math.cos(a) * (R - 16) + .5); }
    x.font = `700 5.6px Arial,sans-serif`; x.fillStyle = '#ff6a4a';
    for (let i = 1; i <= 12; i++) { const a = i / 12 * TAU; x.fillText(String(i + 12 === 24 ? '00' : i + 12), Math.sin(a) * (R - 25.5), -Math.cos(a) * (R - 25.5) + .3); }
    x.strokeStyle = 'rgba(255,106,74,.35)'; x.lineWidth = .4; x.beginPath(); x.arc(0, 0, R - 21, 0, TAU); x.stroke();
    x.fillStyle = '#9fe07a'; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; x.beginPath(); x.arc(Math.sin(a) * (R - 9.5), -Math.cos(a) * (R - 9.5), .9, 0, TAU); x.fill(); }
    x.fillStyle = '#cfcab4'; x.font = `600 3.6px Arial,sans-serif`; x.fillText('24 H', 0, 11);
    if (bongOn()) { const on = bongBlink(); x.fillStyle = 'rgba(6,16,8,.92)'; x.fillRect(-17, 15, 34, 13); x.strokeStyle = 'rgba(93,255,106,.5)'; x.lineWidth = .6; x.strokeRect(-17, 15, 34, 13); x.fillStyle = on ? '#5dff6a' : 'rgba(93,255,106,.18)'; x.shadowColor = 'rgba(93,255,106,.9)'; x.shadowBlur = lowfx() ? 0 : 3; x.font = `700 11px Consolas,monospace`; x.fillText('4:20', 0, 21.5); x.shadowBlur = 0; }
  } else if (skin === 'roman') {
    ring(R - 4, '#efe4c8'); const g = x.createRadialGradient(-8, -10, 4, 0, 0, R); g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(120,90,40,.18)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, R - 4, 0, TAU); x.fill();
    x.strokeStyle = '#3b2a1a'; x.lineWidth = .5; x.beginPath(); x.arc(0, 0, R - 8, 0, TAU); x.stroke(); x.beginPath(); x.arc(0, 0, R - 11, 0, TAU); x.stroke();
    for (let i = 0; i < 60; i++) { const a = i / 60 * TAU; x.beginPath(); x.moveTo(Math.sin(a) * (R - 8), -Math.cos(a) * (R - 8)); x.lineTo(Math.sin(a) * (R - 11), -Math.cos(a) * (R - 11)); x.lineWidth = i % 5 ? .35 : .9; x.stroke(); }
    x.fillStyle = '#2a1d12';
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, rr = R - 17; x.save(); x.translate(Math.sin(a) * rr, -Math.cos(a) * rr); x.rotate(a); x.font = `600 ${ROMAN[i].length > 3 ? 6 : 7}px 'Times New Roman',Georgia,serif`; x.fillText(ROMAN[i], 0, .5); x.restore(); }
  } else if (skin === 'digital') {
    const d = new Date(), hh = String(d.getHours()).padStart(2, '0'), mm = String(d.getMinutes()).padStart(2, '0'), ss = String(d.getSeconds()).padStart(2, '0');
    ring(R - 4, '#0b0f0d'); const g = x.createLinearGradient(0, -R, 0, R); g.addColorStop(0, '#13201a'); g.addColorStop(1, '#08100c'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, R - 6, 0, TAU); x.fill();
    x.font = `700 21px Consolas,'Courier New',monospace`;
    x.fillStyle = 'rgba(80,255,150,.08)'; x.fillText('88:88', 0, -2);
    x.fillStyle = '#5dffa0'; x.shadowColor = 'rgba(93,255,160,.6)'; x.shadowBlur = lowfx() ? 0 : 4;
    if (bongOn()) { x.fillStyle = bongBlink() ? '#5dff6a' : 'rgba(93,255,106,.12)'; x.shadowColor = 'rgba(93,255,106,.9)'; x.fillText(' 4:20', 0, -2); }
    else x.fillText(hh + (d.getSeconds() % 2 ? ' ' : ':') + mm, 0, -2);
    x.shadowBlur = 0;
    x.font = `700 8px Consolas,monospace`; x.fillStyle = '#3fd383'; x.fillText(ss, 0, 14);
    x.font = `600 5px Consolas,monospace`; x.fillStyle = 'rgba(93,255,160,.55)';
    x.fillText(String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0'), 0, -19);
  }
  x.setTransform(1, 0, 0, 1, 0, 0);
}
function clockTimer() {
  clearInterval(clkT); clkT = 0;
  const b = bongOn() && (cfg.clock === 'digital' || cfg.clock === 'military');
  if (visible && (cfg.clock === 'digital' || b)) clkT = setInterval(() => {
    const c = clockFace() && clockFace().querySelector('canvas.dk-clk');
    if (c && !document.hidden) { clockDraw(c, cfg.clock, c.width / 92, 92); c.dataset.bong = bongOn() ? '1' : ''; }
    if (b && !bongOn()) clockTimer(); // эффект кончился — обычный ритм (или стоп)
  }, b ? 250 : 1000);
}
window.addEventListener('room-bong', e => {
  const dur = clamp(+(e.detail && e.detail.dur) || 30000, 2000, 60000);
  BONG.until = performance.now() + dur; clockTimer();
});
function clockMenu(ev) {
  closeClockMenu();
  const m = clkMenu = document.createElement('div'); m.className = 'dk-dmenu dk-cmenu';
  m.innerHTML = `<div class="dk-dmh"><b>${E(trR('Циферблат часов'))}</b><button data-a="x" title="${E(trR('Закрыть'))}">✕</button></div>` +
    Object.entries(CLOCKS).map(([k, n]) => `<button class="dk-copt ${cfg.clock === k ? 'on' : ''}" data-c="${k}">${E(trR(n))}</button>`).join('');
  (document.fullscreenElement || document.body).appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, ev.clientX - r.width / 2)) + 'px';
  m.style.top = Math.max(8, Math.min(innerHeight - r.height - 8, ev.clientY + 14)) + 'px';
  m.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.c) { setClock(b.dataset.c); } closeClockMenu(); };
  setTimeout(() => document.addEventListener('pointerdown', clkOutside, true), 0);
}
function setClock(k) { if (!CLOCKS[k]) return; cfg.clock = k; saveCfg(); snd('click'); clockApply(); refreshPan(); }
function clkOutside(e) { if (clkMenu && !clkMenu.contains(e.target)) closeClockMenu(); }
function closeClockMenu() { document.removeEventListener('pointerdown', clkOutside, true); if (clkMenu) { clkMenu.remove(); clkMenu = null; } }
function bindClock() {
  const r = root; if (!r || r._dkClk) return; r._dkClk = 1;
  r.addEventListener('contextmenu', e => { if (!e.target.closest || !e.target.closest('.rm-clock')) return; e.preventDefault(); e.stopPropagation(); clockMenu(e); }, true);
  // обычный клик по часам тоже открывает выбор циферблата (правый клик мало кто находит); в 3D — попадание в круг часов
  const onClock = e => {
    if (e.target.closest && e.target.closest('.rm-clock')) return true;
    if (!D3.on || !window.Room3D || !Room3D.project || !e.target.classList || !e.target.classList.contains('rm-gl') && !e.target.closest('.rm-view')) return false;
    const v = r.querySelector('.rm-view'); if (!v) return false; const b = v.getBoundingClientRect(), c = Room3D.project(1606, 142, 12), q = Room3D.project(1606 + 44, 142, 12);
    if (!c || !q) return false; return Math.hypot(e.clientX - b.left - c[0], e.clientY - b.top - c[1]) < Math.abs(q[0] - c[0]);
  };
  r.addEventListener('click', e => { if (e.button === 0 && !clkMenu && onClock(e)) { e.stopPropagation(); clockMenu(e); } }, true);
  r.addEventListener('contextmenu', e => { if (D3.on && !(e.target.closest && e.target.closest('.rm-clock')) && onClock(e)) { e.preventDefault(); e.stopPropagation(); clockMenu(e); } }, true);
}

/* ---- свечение на стене и вокруг (слой .rm-fx уголка, плоский, координаты сцены +200) ---- */
const proj = (x, y, z) => { const ox = 820, oy = 170, k = PERSP / (PERSP - z); return [ox + (x - ox) * k + 200, oy + (y - oy) * k + 200]; };
const GLOWS = {};
function buildGlow() {
  if (glow && glow.parentNode) glow.remove();
  glow = document.createElement('div'); glow.className = 'dk-glow';
  // слой ровно по области свечений (не весь экран); каждое пятно — свой слой, меняется только opacity
  const L = [], add = (k, x, y, z, rx, ry) => { const [px, py] = proj(x, y, z); L.push([k, px - rx, py - ry, rx * 2, ry * 2]); };
  for (const k in GLOWS) delete GLOWS[k];
  if (cfg.on) {
    if (cfg.top === 'pc' && cfg.mon !== 'none') { const m = MON[cfg.mon]; add('mon', m.x + m.w / 2, m.y + m.h / 2, 20, 260, 190); }
    if (cfg.fish) add('tank', TANK.x + TANK.w / 2, TANK.y + TANK.h / 2, 30, 200, 160);
    if (cfg.lava) add('lava', LAVAL.x + LAVAL.w / 2, LAVAL.y + 70, LAVAL.z, 120, 160);
    if (cfg.plasma) add('plasma', PLASMA.x + PLASMA.w / 2, PLASMA.y + PCY, PLASMA.z, 100, 100);
  }
  if (cfg.neon) add('neon', NEONP.x + NEONP.w / 2, NEONP.y + NEONP.h / 2, 4, 230, 130);
  if (L.length) {
    const x0 = Math.min(...L.map(g => g[1])), y0 = Math.min(...L.map(g => g[2])), x1 = Math.max(...L.map(g => g[1] + g[3])), y1 = Math.max(...L.map(g => g[2] + g[4]));
    glow.style.cssText = `left:${x0.toFixed(0)}px;top:${y0.toFixed(0)}px;width:${(x1 - x0).toFixed(0)}px;height:${(y1 - y0).toFixed(0)}px`;
    for (const [k, x, y, w, h] of L) { const d = document.createElement('i'); d.style.cssText = `left:${(x - x0).toFixed(0)}px;top:${(y - y0).toFixed(0)}px;width:${w}px;height:${h}px`; glow.appendChild(d); GLOWS[k] = d; }
  }
  for (const k in GL) delete GL[k];
  ensureGlowAttached();
}
function ensureGlowAttached() {
  const fx = root && root.querySelector('.rm-fx');
  if (!fx || !glow) return;
  if (glow.parentNode !== fx) fx.appendChild(glow);
}
// неон висит на стене даже без стола
function neonEl() { return el ? el.querySelector('.dk-neon') : null; }

/* ---- общие точки с другими модулями уголка: поверхность стола, препятствия, место для кота ---- */
function deskSurfaces() { return cfg.on ? [{ id: 'desk', x: D.x, y: D.y, z0: D.z, z1: D.z + D.d, w: D.w }] : []; }
function deskObstacles() {
  if (!cfg.on) return [];
  if (cfg.top === 'board') {
    const o = [{ surf: 'desk', id: 'board', x0: BRD.x, x1: BRD.x + BRD.w, z0: BRD.z, z1: BRD.z + BRD.d }, { surf: 'desk', id: 'bust', x0: 1486, x1: 1512, z0: 26, z1: 46 }, { surf: 'desk', id: 'cards', x0: 1486, x1: 1506, z0: 112, z1: 140 }];
    if (cfg.fish) o.push({ surf: 'desk', id: 'aquarium', x0: TANK.x, x1: TANK.x + TANK.w, z0: TANK.z, z1: TANK.z + TANK.d });
    if (cfg.lava) o.push({ surf: 'desk', id: 'lava', x0: LAVAL.x + 4, x1: LAVAL.x + LAVAL.w - 4, z0: LAVAL.z - 20, z1: LAVAL.z + 20 });
    if (cfg.plasma) o.push({ surf: 'desk', id: 'plasma', x0: PLASMA.x + 8, x1: PLASMA.x + PLASMA.w - 8, z0: PLASMA.z - 22, z1: PLASMA.z + 22 });
    return o;
  }
  const o = cfg.mon === 'laptop' ? [{ surf: 'desk', id: 'mouse', x0: 1520, x1: 1548, z0: KB.z, z1: KB.z + 42 }] : [{ surf: 'desk', id: 'keyboard', x0: KB.x, x1: KB.x + KB.w + 46, z0: KB.z, z1: KB.z + KB.d }];
  if (cfg.mon === 'laptop') { const m = MON.laptop; o.push({ surf: 'desk', id: 'monitor', x0: m.x, x1: m.x + m.w, z0: m.z - 30, z1: m.z + 108 }); }
  else if (cfg.mon !== 'none') { const m = MON[cfg.mon]; o.push({ surf: 'desk', id: 'monitor', x0: m.x, x1: m.x + m.w, z0: cfg.mon === 'crt' ? m.z - 72 : m.z - 26, z1: m.z + (cfg.mon === 'crt' ? 40 : 12) }); }
  if (cfg.fish) o.push({ surf: 'desk', id: 'aquarium', x0: TANK.x, x1: TANK.x + TANK.w, z0: TANK.z, z1: TANK.z + TANK.d });
  if (cfg.lava) o.push({ surf: 'desk', id: 'lava', x0: LAVAL.x + 4, x1: LAVAL.x + LAVAL.w - 4, z0: LAVAL.z - 20, z1: LAVAL.z + 20 });
  if (cfg.plasma) o.push({ surf: 'desk', id: 'plasma', x0: PLASMA.x + 8, x1: PLASMA.x + PLASMA.w - 8, z0: PLASMA.z - 22, z1: PLASMA.z + 22 });
  return o;
}
function publish() {
  const S = window.RoomSurfaces = Array.isArray(window.RoomSurfaces) ? window.RoomSurfaces : [];
  for (let i = S.length - 1; i >= 0; i--) if (S[i] && S[i].id === 'desk') S.splice(i, 1);
  S.push(...deskSurfaces());
  const O = window.RoomObstacles = Array.isArray(window.RoomObstacles) ? window.RoomObstacles : [];
  for (let i = O.length - 1; i >= 0; i--) if (O[i] && O[i].surf === 'desk') O.splice(i, 1);
  O.push(...deskObstacles());
  catSpots();
}
let catDone = false;
function catSpots() {
  const RC = window.RoomCat;
  if (!RC || typeof RC.addSpot !== 'function') return;
  try {
    if (cfg.on && cfg.fish) RC.addSpot('aquarium', { pos: () => fishSpot(), act: 'watch', onBat: () => scare() });
    else if (RC.removeSpot) RC.removeSpot('aquarium');
    if (cfg.on) RC.addSpot('desk', { pos: () => [(CAT_SPOT.x0 + CAT_SPOT.x1) / 2 - 20, D.y, CAT_SPOT.z1 - 50], act: 'sleep' });
    else if (RC.removeSpot) RC.removeSpot('desk');
    catDone = true;
  } catch (e) {}
}
function fishSpot() { return cfg.on && cfg.fish ? [TANK.x + TANK.w / 2, D.y, TANK.z + TANK.d + 50] : null; }

/* ================= монитор: визуализации ================= */
const VZ = { mode: 'bars', auto: true, peaks: new Float32Array(48), stars: null, lastTrack: null, cover: null, coverId: null, rot: 0, flash: 0, fps: 0, t: 0 };
function visMode() { return cfg.vis === 'auto' ? VZ.mode : cfg.vis; }
function nextVis(manual) {
  const cur = visMode();
  if (GAMES[cur]) { const G = Object.keys(GAMES); cfg.vis = G[(G.indexOf(cur) + 1) % G.length]; saveCfg(); VZ.flash = 1; return; }
  let i = (VIS_KEYS.indexOf(cur) + 1) % VIS_KEYS.length;
  if (lowfx() && VIS_KEYS[i] === 'tunnel') i = (i + 1) % VIS_KEYS.length;
  if (manual) { cfg.vis = VIS_KEYS[i]; saveCfg(); } else VZ.mode = VIS_KEYS[i];
  VZ.flash = 1;
}
function trackLine() {
  const t = curTrack();
  if (!t) return '';
  return (t.artist ? t.artist + ' — ' : '') + (t.title || '');
}
const mmss = s => { s = Math.max(0, s | 0); return ((s / 60) | 0) + ':' + String(s % 60).padStart(2, '0'); };
function coverFor(t) {
  if (!t || !t.cover) { VZ.cover = null; VZ.coverId = null; return null; }
  if (VZ.coverId !== t.id) {
    VZ.coverId = t.id; VZ.cover = null;
    const im = new Image(); im.onload = () => { if (VZ.coverId === t.id) VZ.cover = im; }; im.src = base() + '/cover/' + encodeURIComponent(t.id);
  }
  return VZ.cover;
}
function drawVis(c, x, W, H, dt, big) {
  const mode = visMode() === 'tunnel' && lowfx() ? 'bars' : visMode();
  let s = W / 436; // масштаб относительно маленького экрана
  if (GAMES[mode]) { drawGame(mode, x, W, H, dt, big, mode === 'mmo' || mode === 'fps' || mode === 'plat' ? 26 * (big ? Math.min(s, 2.4) : s) : 0); drawHud(x, W, H, dt, big, s, mode); return; }
  const hue = A.hue, P = A.playing;
  if (!P && A.level < .02) { drawIdle(x, W, H, dt, s); return; }
  if (mode === 'tunnel') {
    x.save(); x.globalAlpha = .92;
    x.translate(W / 2, H / 2); x.rotate(.012 + A.bass * .03); x.scale(1.035 + A.bass * .05, 1.035 + A.bass * .05); x.translate(-W / 2, -H / 2);
    x.drawImage(c, 0, 0); x.restore();
    x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(0, 0, W, H);
  } else if (mode === 'scope' || mode === 'stars') {
    x.fillStyle = mode === 'scope' ? 'rgba(2,6,6,.35)' : 'rgba(0,0,8,.6)'; x.fillRect(0, 0, W, H);
  } else { const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#05060c'); g.addColorStop(1, '#0b0d18'); x.fillStyle = g; x.fillRect(0, 0, W, H); }
  const NB = A.bands.length;
  if (mode === 'bars') {
    const n = lowfx() ? 24 : 32, gap = 2 * s, bw = (W - 16 * s) / n - gap, floorY = H * .78;
    // сетка, как на старых плеерах
    x.fillStyle = 'rgba(80,120,160,.08)'; for (let y = floorY; y > 6 * s; y -= 6 * s) x.fillRect(8 * s, y, W - 16 * s, 1);
    for (let i = 0; i < n; i++) {
      const v = clamp(A.bands[Math.floor(i / n * NB)] * 1.15, 0, 1), bh = v * floorY * .94;
      VZ.peaks[i] = Math.max(VZ.peaks[i] - dt * .45, v);
      const px = 8 * s + i * (bw + gap);
      const g = x.createLinearGradient(0, floorY, 0, floorY - floorY * .94);
      g.addColorStop(0, '#16d96b'); g.addColorStop(.55, '#e8e13a'); g.addColorStop(1, '#ff3d3d');
      x.fillStyle = g;
      for (let y = floorY - 3 * s; y > floorY - bh; y -= 4 * s) x.fillRect(px, y, bw, 3 * s); // сегменты
      x.fillStyle = '#e9f2ff'; x.fillRect(px, floorY - VZ.peaks[i] * floorY * .94 - 3 * s, bw, 2 * s);
      // отражение
      x.globalAlpha = .18; x.fillStyle = g; x.fillRect(px, floorY + 2 * s, bw, Math.min(H - floorY, bh * .25)); x.globalAlpha = 1;
    }
  } else if (mode === 'scope') {
    const n = A.wave.length, cy = H * .45;
    x.lineJoin = 'round';
    for (let pass = 0; pass < (lowfx() ? 1 : 2); pass++) {
      x.beginPath();
      for (let i = 0; i < n; i++) { const px = i / (n - 1) * W, py = cy + A.wave[i] * H * .36; i ? x.lineTo(px, py) : x.moveTo(px, py); }
      x.strokeStyle = pass === 0 && !lowfx() ? `hsla(${hue},100%,60%,.35)` : `hsl(${hue},100%,${70 + A.bass * 20}%)`;
      x.lineWidth = (pass === 0 && !lowfx() ? 7 : 2) * s; x.stroke();
    }
    // зеркальная «фигура Лиссажу» маленькая в углу
    x.save(); x.translate(W * .88, H * .2); x.strokeStyle = `hsla(${(hue + 120) % 360},100%,70%,.7)`; x.lineWidth = 1.2 * s; x.beginPath();
    for (let i = 0; i < n - 8; i += 2) { const px = A.wave[i] * 26 * s, py = A.wave[i + 8] * 26 * s; i ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke(); x.restore();
  } else if (mode === 'ring' || mode === 'tunnel') {
    const cx = W / 2, cy = H * .45, R = Math.min(W, H) * (mode === 'ring' ? .2 : .12) * (1 + A.bass * .25);
    VZ.rot += dt * (.3 + A.level);
    const n = lowfx() ? 48 : 96;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + VZ.rot * .2, v = A.bands[Math.floor((i < n / 2 ? i : n - 1 - i) / (n / 2) * (NB - 1))];
      const l = R * .2 + v * R * 1.3;
      x.strokeStyle = `hsl(${(hue + i / n * 180) % 360},100%,${55 + v * 30}%)`; x.lineWidth = Math.max(1, TAU * R / n * .6);
      x.beginPath(); x.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); x.lineTo(cx + Math.cos(a) * (R + l), cy + Math.sin(a) * (R + l)); x.stroke();
    }
    const cov = coverFor(curTrack());
    x.save(); x.beginPath(); x.arc(cx, cy, R * .94, 0, TAU); x.clip();
    if (cov && mode === 'ring') { x.translate(cx, cy); x.rotate(VZ.rot); x.drawImage(cov, -R, -R, 2 * R, 2 * R); }
    else { const g = x.createRadialGradient(cx, cy, 0, cx, cy, R); g.addColorStop(0, '#fff'); g.addColorStop(.25, `hsl(${hue},100%,65%)`); g.addColorStop(1, `hsl(${(hue + 60) % 360},90%,25%)`); x.fillStyle = g; x.fillRect(cx - R, cy - R, 2 * R, 2 * R); }
    x.restore();
    if (mode === 'ring') { x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = 1.5 * s; x.beginPath(); x.arc(cx, cy, R * .94, 0, TAU); x.stroke(); x.fillStyle = '#111'; x.beginPath(); x.arc(cx, cy, R * .1, 0, TAU); x.fill(); }
  } else if (mode === 'stars') {
    if (!VZ.stars) VZ.stars = Array.from({ length: 160 }, () => ({ x: rnd(-1, 1), y: rnd(-1, 1), z: rnd(.05, 1) }));
    const sp = dt * (.12 + A.bass * 1.6 + A.level * .4), cx = W / 2, cy = H * .45;
    const n = lowfx() ? 70 : 160;
    for (let i = 0; i < n; i++) {
      const o = VZ.stars[i]; const z0 = o.z; o.z -= sp;
      if (o.z <= .02) { o.x = rnd(-1, 1); o.y = rnd(-1, 1); o.z = 1; continue; }
      const k = .5 / o.z, k0 = .5 / z0, px = cx + o.x * W * k, py = cy + o.y * H * k;
      if (px < 0 || px > W || py < 0 || py > H) { o.z = 0; continue; }
      x.strokeStyle = `hsla(${(hue + o.x * 60 + 360) % 360},90%,${60 + (1 - o.z) * 40}%,${1 - o.z * .6})`; x.lineWidth = (1 - o.z) * 3 * s + .5;
      x.beginPath(); x.moveTo(cx + o.x * W * k0, cy + o.y * H * k0); x.lineTo(px, py); x.stroke();
    }
    // горизонт-спектр снизу
    x.beginPath(); x.moveTo(0, H * .8);
    for (let i = 0; i < NB; i++) x.lineTo(i / (NB - 1) * W, H * .8 - A.bands[i] * H * .2);
    x.lineTo(W, H * .8); x.strokeStyle = `hsl(${hue},100%,65%)`; x.lineWidth = 1.5 * s; x.stroke();
  }
  drawHud(x, W, H, dt, big, s, mode);
}
function drawHud(x, W, H, dt, big, s, mode) {
  const hue = A.hue, P = A.playing;
  // панель плеера снизу: время, название бегущей строкой, полоса прогресса
  s = big ? Math.min(s, 2.4) : s;
  const t = curTrack(), barY = H - 26 * s;
  x.fillStyle = 'rgba(8,10,18,.82)'; x.fillRect(0, barY, W, 26 * s);
  x.fillStyle = `hsl(${hue},90%,60%)`;
  let p = 0; try { p = st.dur ? clamp(st.pos / st.dur, 0, 1) : 0; } catch (e) {}
  x.fillRect(0, barY, W * p, 2 * s);
  x.font = `${(big ? 9 : 11) * s}px Consolas, 'Courier New', monospace`; x.textBaseline = 'middle';
  let pos = 0; try { pos = st.pos || 0; } catch (e) {}
  const tm = (P ? '▶ ' : '❚❚ ') + mmss(pos);
  x.fillStyle = '#9dffb0'; x.fillText(tm, 6 * s, barY + 14 * s);
  const tw = x.measureText(tm).width + 14 * s;
  const name = trackLine();
  if (name) {
    x.save(); x.beginPath(); x.rect(tw, barY, W - tw - 6 * s, 26 * s); x.clip();
    const nw = x.measureText(name).width, room = W - tw - 6 * s;
    const off = nw > room ? (VZ.t * 30 * s) % (nw + 40 * s) : 0;
    x.fillStyle = '#e8ecff'; x.fillText(name, tw - off, barY + 14 * s); if (nw > room) x.fillText(name, tw - off + nw + 40 * s, barY + 14 * s);
    x.restore();
  }
  if (VZ.flash > 0) { // название режима при переключении
    x.globalAlpha = Math.min(1, VZ.flash * 1.5); x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(W / 2 - 80 * s, 10 * s, 160 * s, 26 * s);
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = `bold ${12 * s}px system-ui,sans-serif`; x.fillText(trR(VIS[mode] || GAMES[mode] || ''), W / 2, 23 * s); x.textAlign = 'left'; x.globalAlpha = 1;
    VZ.flash = Math.max(0, VZ.flash - dt * .7);
  }
}
const IDLE = { x: .3, y: .3, vx: .11, vy: .08 };
function drawIdle(x, W, H, dt, s) {
  x.fillStyle = 'rgba(2,3,8,.35)'; x.fillRect(0, 0, W, H);
  IDLE.x += IDLE.vx * dt; IDLE.y += IDLE.vy * dt;
  if (IDLE.x < .08 || IDLE.x > .92) IDLE.vx *= -1;
  if (IDLE.y < .15 || IDLE.y > .8) IDLE.vy *= -1;
  IDLE.x = clamp(IDLE.x, .08, .92); IDLE.y = clamp(IDLE.y, .15, .8);
  const hue = (VZ.t * 20) % 360;
  x.font = `${40 * s}px 'Segoe UI Symbol','Noto Sans Symbols2',sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = `hsl(${hue},90%,65%)`; x.fillText('♫', IDLE.x * W, IDLE.y * H);
  const d = new Date();
  x.font = `${11 * s}px Consolas,'Courier New',monospace`; x.fillStyle = 'rgba(200,210,255,.55)';
  x.fillText(d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), W / 2, H - 14 * s);
  x.textAlign = 'left';
}
function trackChange() {
  const id = (() => { try { return st.id; } catch (e) { return null; } })();
  if (id && id !== VZ.lastTrack) { if (VZ.lastTrack && cfg.vis === 'auto') nextVis(false); VZ.lastTrack = id; }
}

/* ---- визуализация на весь экран (двойной клик по монитору) ---- */
let full = null;
function openFull() {
  if (full) return;
  full = document.createElement('div'); full.className = 'dk-full';
  full.innerHTML = `<canvas></canvas><div class="dk-fbar"><button data-a="prev" title="${E(trR('Другая визуализация'))}">◀</button><span></span><button data-a="next" title="${E(trR('Другая визуализация'))}">▶</button><button data-a="x" title="${E(trR('Закрыть'))}">✕</button></div>`;
  (document.fullscreenElement || document.body).appendChild(full); // уголок в полноэкранном режиме: всё вне его не видно
  const fit = () => { if (!full) return; const c = full.querySelector('canvas'), k = lowfx() ? 1 : Math.min(2, window.devicePixelRatio || 1); c.width = innerWidth * k; c.height = innerHeight * k; };
  fit(); full._fit = fit; window.addEventListener('resize', fit);
  full.onclick = e => {
    const b = e.target.closest('button');
    if (b && b.dataset.a === 'x') return closeFull();
    if (b && b.dataset.a === 'prev') { const cur = visMode(); if (GAMES[cur]) { nextVis(true); return; } let i = (VIS_KEYS.indexOf(cur) - 1 + VIS_KEYS.length) % VIS_KEYS.length; if (lowfx() && VIS_KEYS[i] === 'tunnel') i = (i - 1 + VIS_KEYS.length) % VIS_KEYS.length; cfg.vis = VIS_KEYS[i]; saveCfg(); VZ.flash = 1; return; }
    if (GAMES[visMode()]) { if (!playOn()) gamePlay(true); if (visMode() === 'fps' && !document.pointerLockElement) { const c = full.querySelector('canvas'); try { const r = c.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (er) {} } return; } // игра: клик — играть самому
    nextVis(true);
  };
  snd('hum');
}
document.addEventListener('fullscreenchange', () => { if (full) (document.fullscreenElement || document.body).appendChild(full); });
function closeFull() { if (!full) return; gameStopAll(); window.removeEventListener('resize', full._fit); full.remove(); full = null; }
document.addEventListener('keydown', e => { if (full && e.key === 'Escape' && !playOn()) { e.preventDefault(); e.stopPropagation(); closeFull(); } }, true);

/* ================= аквариум ================= */
const TW = TANK.w - 8, TH = TANK.h - 4, SAND = TH - 14, SURF = 8;
const SPEC = {
  neon: { len: 15, h: 4.6, body: '#3b6fe0', top: '#5b8af0', stripe: '#2fe6ff', belly: '#ff3b55', tail: 'rgba(200,220,255,.6)' },
  gold: { len: 24, h: 11, body: '#ff8a1e', top: '#ff7a10', belly: '#ffd08a', tail: 'rgba(255,170,80,.85)', fancy: 1 },
  guppy: { len: 16, h: 5.5, body: '#c9d2da', top: '#aeb8c2', belly: '#eef2f5', tail: 'rgba(255,70,160,.9)', bigtail: 1 },
  angel: { len: 18, h: 20, body: '#efe9d4', top: '#e2dbc2', stripe: '#2a2a2a', tail: 'rgba(240,235,215,.7)', angel: 1 },
  betta: { len: 18, h: 7, body: '#3046e8', top: '#4058ff', belly: '#6a3cff', tail: 'rgba(80,60,255,.85)', bigtail: 2 },
  cory: { len: 13, h: 5.5, body: '#b9aa8c', top: '#8e8068', belly: '#e9dfca', spots: 1, tail: 'rgba(170,150,120,.8)', bottom: 1 }
};
const FISH_SET = ['neon', 'neon', 'neon', 'neon', 'neon', 'gold', 'guppy', 'guppy', 'angel', 'betta', 'cory', 'cory'];
const FISH_LOW = ['neon', 'neon', 'neon', 'gold', 'guppy', 'cory'];
const AQ = { fish: [], bubbles: [], food: [], plants: [], chest: 0, scare: 0, t: 0, low: null, sway: 0 };
function aqInit() {
  const low = lowfx();
  AQ.low = low;
  AQ.fish = (low ? FISH_LOW : FISH_SET).map((k, i) => {
    const S = SPEC[k];
    return { k, S, x: rnd(20, TW - 20), y: S.bottom ? SAND - 3 : rnd(20, SAND - 20), z: rnd(0, 1), vx: rnd(-8, 8), vy: 0, dir: Math.random() < .5 ? -1 : 1, face: 1, ph: rnd(0, TAU),
      tx: rnd(20, TW - 20), ty: rnd(20, SAND - 20), tz: rnd(0, 1), next: rnd(1, 4), hop: 0, slot: i, glow: 0 };
  });
  AQ.plants = [];
  const pl = [[10, 1, 0, 52], [22, 0, 1, 34], [38, 1, 2, 42], [TW - 18, 1, 0, 60], [TW - 32, 0, 3, 38], [TW - 48, 1, 1, 30], [TW * .55, 0, 2, 26]];
  for (const [x, front, kind, h] of pl) AQ.plants.push({ x, front, kind, h, ph: rnd(0, TAU) });
}
function aqStep(dt, now) {
  if (AQ.low !== lowfx() || !AQ.fish.length) aqInit();
  AQ.t += dt; AQ.scare = Math.max(0, AQ.scare - dt);
  const P = A.playing;
  // пузыри: постоянная струйка + залп на долю
  const stone = 18;
  if (Math.random() < dt * (P ? 4 : 2.5)) AQ.bubbles.push({ x: stone + rnd(-3, 3), y: SAND - 2, r: rnd(.8, 2), vx: 0, w: rnd(0, TAU), z: rnd(.2, .8) });
  if (A.beat) {
    const n = lowfx() ? 3 : 6 + Math.round(A.bass * 6);
    for (let i = 0; i < n; i++) AQ.bubbles.push({ x: stone + rnd(-4, 4), y: SAND - 2 - rnd(0, 8), r: rnd(1, 2.8), vx: rnd(-6, 6), w: rnd(0, TAU), z: rnd(.2, .9) });
    if (A.bass > .55) { AQ.chest = 1; for (let i = 0; i < 4; i++) AQ.bubbles.push({ x: TW * .72 + rnd(-4, 4), y: SAND - 8, r: rnd(1, 2.2), vx: rnd(-4, 4), w: rnd(0, TAU), z: .6 }); }
  }
  AQ.chest = Math.max(0, AQ.chest - dt * 1.6);
  for (let i = AQ.bubbles.length - 1; i >= 0; i--) {
    const b = AQ.bubbles[i]; b.w += dt * 9; b.y -= dt * (22 + b.r * 7); b.vx *= .96; b.x += (Math.sin(b.w) * 6 + b.vx) * dt;
    if (b.y < SURF + 1) AQ.bubbles.splice(i, 1);
  }
  if (AQ.bubbles.length > 140) AQ.bubbles.splice(0, AQ.bubbles.length - 140);
  // корм
  for (let i = AQ.food.length - 1; i >= 0; i--) { const f = AQ.food[i]; f.t += dt; if (f.y < SAND - 2) { f.y += dt * (f.y < SURF + 2 && f.t < 1.2 ? 1 : 9); f.x += Math.sin(f.t * 3 + f.w) * dt * 4; } else if (f.t > 25) AQ.food.splice(i, 1); }
  // рыбки
  const n = AQ.fish.length, spin = AQ.t * (TAU / (A.period / 1000 * 8));
  for (const f of AQ.fish) {
    const S = f.S;
    let tx = f.tx, ty = f.ty, sp = 14, acc = 1.6;
    let food = null, best = 1e9;
    for (const o of AQ.food) { const d = Math.hypot(o.x - f.x, o.y - f.y); if (d < best) { best = d; food = o; } }
    if (AQ.scare > 0) { tx = f.x < TW / 2 ? 6 : TW - 6; ty = S.bottom ? SAND - 3 : rnd(14, SAND - 10); f.tz = 0; sp = 55; acc = 5; }
    else if (food && !S.bottom || (food && S.bottom && food.y > SAND - 8)) { tx = food.x; ty = food.y; sp = 34; acc = 3.5; if (best < 4) { AQ.food.splice(AQ.food.indexOf(food), 1); f.hop = .5; f.next = 0; } }
    else if (P && !S.bottom) { // танец: хоровод вокруг центра, ритм от темпа
      const a = f.slot / n * TAU + spin * (f.k === 'neon' ? 1 : -.7);
      tx = TW / 2 + Math.cos(a) * TW * (f.k === 'neon' ? .3 : .22); ty = SAND * .48 + Math.sin(a * 2) * SAND * .18 + (f.k === 'neon' ? -6 : 6);
      f.tz = .5 + Math.sin(a) * .45; sp = 26 + A.level * 30; acc = 3;
    } else {
      f.next -= dt;
      if (f.next <= 0 || Math.hypot(f.tx - f.x, f.ty - f.y) < 3) { f.tx = rnd(14, TW - 14); f.ty = S.bottom ? SAND - 3 : rnd(SURF + 10, SAND - 12); f.tz = rnd(0, 1); f.next = rnd(2, 6); }
      tx = f.tx; ty = f.ty; sp = S.bottom ? 6 : 12;
    }
    const dx = tx - f.x, dy = ty - f.y, d = Math.hypot(dx, dy) || 1;
    const want = Math.min(sp, d * 2);
    f.vx = lerp(f.vx, dx / d * want, Math.min(1, dt * acc)); f.vy = lerp(f.vy, dy / d * want * .7, Math.min(1, dt * acc));
    if (A.beat && P && !S.bottom) { f.vy -= 14 + A.bass * 16; f.hop = 1; f.glow = 1; }
    if (A.beat && P && S.bottom && Math.random() < .5) { f.vy -= 10; f.hop = 1; }
    f.hop = Math.max(0, f.hop - dt * 2.5); f.glow = Math.max(0, f.glow - dt * 2);
    f.x = clamp(f.x + f.vx * dt, 8, TW - 8); f.y = clamp(f.y + f.vy * dt, SURF + 5, S.bottom ? SAND - 3 : SAND - 6);
    if (S.bottom && f.y < SAND - 3) f.vy += dt * 60;
    f.z = lerp(f.z, f.tz, Math.min(1, dt * .8));
    if (Math.abs(f.vx) > 1.5) f.dir = f.vx > 0 ? 1 : -1;
    f.face = lerp(f.face, f.dir, Math.min(1, dt * 7));
    const sw = Math.hypot(f.vx, f.vy);
    f.ph += dt * (4 + sw * .35 + (P ? A.level * 10 : 0) + f.hop * 10);
  }
  AQ.sway += dt * (P ? 1.4 + A.level * 2 : .9);
}
function hsl(h, s, l, a) { return `hsla(${h},${s}%,${l}%,${a === undefined ? 1 : a})`; }
function drawFish(x, f, k) {
  const S = f.S, sc = (.72 + f.z * .38) * k, L = S.len, H = S.h, wag = Math.sin(f.ph) * (.35 + f.hop * .4);
  x.save(); x.translate(f.x * k, f.y * k); x.scale(sc * f.face, sc);
  const tilt = clamp(f.vy / 40, -.5, .5) * Math.sign(f.face || 1); x.rotate(tilt);
  x.globalAlpha = .55 + f.z * .45;
  if (f.glow > 0 && !lowfx()) { x.fillStyle = hsl(A.hue, 100, 70, f.glow * .35); x.beginPath(); x.ellipse(0, 0, L * .8, H * 1.2, 0, 0, TAU); x.fill(); }
  // хвост
  x.save(); x.translate(-L * .42, 0); x.rotate(wag);
  x.fillStyle = S.tail; x.beginPath();
  if (S.bigtail) { const t = S.bigtail === 2 ? 1.6 : 1.2; x.moveTo(2, 0); x.bezierCurveTo(-L * .3 * t, -H * 1.6 * t, -L * .6 * t, -H * 1.1 * t, -L * .55 * t, 0); x.bezierCurveTo(-L * .6 * t, H * 1.1 * t, -L * .3 * t, H * 1.6 * t, 2, 0); }
  else if (S.fancy) { x.moveTo(2, 0); x.bezierCurveTo(-L * .2, -H * .9, -L * .55, -H * .9, -L * .6, -H * .2); x.lineTo(-L * .4, 0); x.lineTo(-L * .6, H * .3); x.bezierCurveTo(-L * .55, H * .9, -L * .2, H * .9, 2, 0); }
  else { x.moveTo(2, 0); x.lineTo(-L * .32, -H * .8); x.quadraticCurveTo(-L * .22, 0, -L * .32, H * .8); x.closePath(); }
  x.fill(); x.restore();
  // плавники
  x.fillStyle = S.tail;
  if (S.angel) { x.beginPath(); x.moveTo(-L * .1, -H * .3); x.quadraticCurveTo(-L * .2, -H * 1.2, -L * .45, -H * 1.25); x.quadraticCurveTo(-L * .2, -H * .6, -L * .3, -H * .1); x.fill();
    x.beginPath(); x.moveTo(-L * .1, H * .3); x.quadraticCurveTo(-L * .2, H * 1.2, -L * .45, H * 1.25); x.quadraticCurveTo(-L * .2, H * .6, -L * .3, H * .1); x.fill(); }
  else { x.beginPath(); x.moveTo(-L * .05, -H * .42); x.quadraticCurveTo(-L * .15, -H * (S.bigtail === 2 ? 1.5 : .95), -L * .32, -H * .35); x.fill();
    x.beginPath(); x.moveTo(L * .05, H * .3); x.quadraticCurveTo(-L * .02 + Math.sin(f.ph * 1.3) * 1.5, H * .8, -L * .14, H * .35); x.fill(); }
  // тело
  const g = x.createLinearGradient(0, -H / 2, 0, H / 2); g.addColorStop(0, S.top); g.addColorStop(.55, S.body); g.addColorStop(1, S.belly || S.body);
  x.fillStyle = g; x.beginPath();
  if (S.angel) { x.moveTo(L * .5, 0); x.quadraticCurveTo(L * .1, -H * .55, -L * .42, 0); x.quadraticCurveTo(L * .1, H * .55, L * .5, 0); }
  else x.ellipse(0, 0, L / 2, H / 2, 0, 0, TAU);
  x.fill();
  x.strokeStyle = 'rgba(20,20,40,.35)'; x.lineWidth = .6; x.stroke();
  if (S.stripe && !S.angel) { x.fillStyle = S.stripe; x.beginPath(); x.ellipse(L * .02, -H * .08, L * .38, H * .1, 0, 0, TAU); x.fill(); x.fillStyle = S.belly; x.beginPath(); x.ellipse(-L * .14, H * .2, L * .22, H * .13, 0, 0, TAU); x.fill(); }
  if (S.angel) { x.fillStyle = S.stripe; for (const sx of [.18, -.06, -.28]) x.fillRect(L * sx - .9, -H * .42 * (1 - Math.abs(sx)), 1.8, H * .84 * (1 - Math.abs(sx))); }
  if (S.spots) { x.fillStyle = 'rgba(60,50,40,.55)'; for (let i = 0; i < 5; i++) { x.beginPath(); x.arc(-L * .3 + i * L * .13, -H * .05 + (i % 2) * 1.2, .8, 0, TAU); x.fill(); } }
  // глаз
  x.fillStyle = '#fff'; x.beginPath(); x.arc(L * .3, -H * .1, Math.max(1.1, H * .14), 0, TAU); x.fill();
  x.fillStyle = '#111'; x.beginPath(); x.arc(L * .32, -H * .1, Math.max(.6, H * .08), 0, TAU); x.fill();
  if (S.bottom) { x.strokeStyle = 'rgba(80,70,60,.8)'; x.lineWidth = .5; x.beginPath(); x.moveTo(L * .45, H * .2); x.lineTo(L * .58, H * .45); x.moveTo(L * .42, H * .25); x.lineTo(L * .5, H * .55); x.stroke(); }
  x.restore();
}
function drawPlant(x, p, k) {
  const sway = Math.sin(AQ.sway + p.ph) * (3 + A.bass * 5), baseY = SAND + 4;
  x.save(); x.translate(p.x * k, baseY * k); x.scale(k, k);
  if (p.kind === 0 || p.kind === 2) { // длинные ленты валлиснерии
    const n = p.kind === 0 ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const off = (i - n / 2) * 3, hh = p.h * (.75 + (i % 3) * .14), s2 = sway * (1 + i * .15);
      x.strokeStyle = i % 2 ? '#3f9a52' : '#56b866'; x.lineWidth = 2.4; x.lineCap = 'round';
      x.beginPath(); x.moveTo(off, 0); x.bezierCurveTo(off + s2 * .3, -hh * .35, off - s2 * .4, -hh * .65, off + s2, -hh); x.stroke();
    }
  } else if (p.kind === 1) { // пушистый куст
    for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + (i - 2.5) * .28, l = p.h * (.6 + (i % 2) * .3);
      x.strokeStyle = '#2f7d47'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(0, 0); const ex = Math.cos(a) * l * .5 + sway * .6, ey = Math.sin(a) * l; x.quadraticCurveTo(Math.cos(a) * l * .3, ey * .5, ex, ey); x.stroke();
      x.fillStyle = i % 2 ? '#4fae5f' : '#68c46e'; for (let j = 1; j < 5; j++) { x.beginPath(); x.ellipse(ex * j / 5, ey * j / 5, 3.2, 1.4, a, 0, TAU); x.fill(); } }
  } else { // красное растение
    for (let i = 0; i < 4; i++) { const a = -Math.PI / 2 + (i - 1.5) * .35; x.fillStyle = i % 2 ? '#c2453a' : '#e0644a'; x.beginPath(); x.ellipse(Math.cos(a) * p.h * .3 + sway * .3, Math.sin(a) * p.h * .4, 3, p.h * .3, a + Math.PI / 2, 0, TAU); x.fill(); }
  }
  x.restore();
}
function aqDraw() {
  const k = C.water ? C.water.width / TW : RS, c = C.waterX, c2 = C.water2X; if (!c) return;
  const W = TW * k, H = TH * k, P = A.playing, hue = P ? A.hue : 196, beat = Math.max(0, 1 - (performance.now() - A.lastBeat) / 300);
  // вода
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, hsl(hue, 70, 46 + beat * 10)); g.addColorStop(.6, hsl((hue + 20) % 360, 65, 26 + beat * 6)); g.addColorStop(1, hsl((hue + 30) % 360, 60, 16));
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // лучи света сверху
  if (!lowfx()) { c.save(); c.globalCompositeOperation = 'lighter'; for (let i = 0; i < 4; i++) { const x0 = ((i * 47 + AQ.t * 6) % (TW + 40) - 20) * k; c.fillStyle = hsl(hue, 80, 70, .05 + beat * .05); c.beginPath(); c.moveTo(x0, 0); c.lineTo(x0 + 14 * k, 0); c.lineTo(x0 + 30 * k, H); c.lineTo(x0 + 6 * k, H); c.fill(); } c.restore(); }
  // задняя стенка: камни
  c.fillStyle = 'rgba(20,30,40,.35)'; c.beginPath(); c.moveTo(0, (SAND - 10) * k); c.quadraticCurveTo(30 * k, (SAND - 40) * k, 60 * k, (SAND - 12) * k); c.quadraticCurveTo(100 * k, (SAND - 30) * k, W, (SAND - 18) * k); c.lineTo(W, H); c.lineTo(0, H); c.fill();
  // песок
  const sg = c.createLinearGradient(0, SAND * k, 0, H); sg.addColorStop(0, '#d9c08a'); sg.addColorStop(1, '#a88d5a');
  c.fillStyle = sg; c.beginPath(); c.moveTo(0, (SAND + 2) * k); for (let x = 0; x <= TW; x += 8) c.lineTo(x * k, (SAND + Math.sin(x * .2) * 1.5) * k); c.lineTo(W, H); c.lineTo(0, H); c.fill();
  // блики-каустики на песке
  if (!lowfx()) { c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = hsl(hue, 90, 80, .1 + beat * .12); for (let i = 0; i < 9; i++) { const x = ((Math.sin(AQ.t * .5 + i * 2.1) * .5 + .5) * TW) * k, y = (SAND + 2 + (i % 3) * 3) * k; c.beginPath(); c.ellipse(x, y, (6 + Math.sin(AQ.t + i) * 2) * k, 1.4 * k, 0, 0, TAU); c.fill(); } c.restore(); }
  // камни, грот и сундук
  c.fillStyle = '#6d6a66'; c.beginPath(); c.ellipse(46 * k, (SAND + 1) * k, 11 * k, 7 * k, 0, Math.PI, 0); c.fill();
  c.fillStyle = '#85817b'; c.beginPath(); c.ellipse(56 * k, (SAND + 2) * k, 7 * k, 5 * k, 0, Math.PI, 0); c.fill();
  // распылитель
  c.fillStyle = '#3a3c44'; c.fillRect(14 * k, (SAND - 2) * k, 9 * k, 4 * k);
  // сундук с открывающейся крышкой
  const chx = TW * .72, chy = SAND - 1;
  c.save(); c.translate(chx * k, chy * k); c.scale(k, k);
  c.fillStyle = '#7a4a22'; c.fillRect(-9, -8, 18, 9); c.strokeStyle = '#d7a640'; c.lineWidth = 1; c.strokeRect(-9, -8, 18, 9);
  c.fillStyle = '#ffd24a'; c.fillRect(-1.5, -5, 3, 3);
  if (AQ.chest > 0) { c.fillStyle = hsl(50, 100, 70, AQ.chest * .8); c.beginPath(); c.ellipse(0, -8, 8, 3, 0, 0, TAU); c.fill(); }
  c.translate(-9, -8); c.rotate(-AQ.chest * .9); c.fillStyle = '#8b5a2b'; c.beginPath(); c.moveTo(0, 0); c.lineTo(18, 0); c.quadraticCurveTo(18, -6, 9, -6); c.quadraticCurveTo(0, -6, 0, 0); c.fill(); c.stroke();
  c.restore();
  // растения сзади
  for (const p of AQ.plants) if (!p.front) drawPlant(c, p, k);
  // дальние рыбки — на заднем холсте
  const sorted = AQ.fish.slice().sort((a, b) => a.z - b.z);
  for (const f of sorted) if (f.z < .5) drawFish(c, f, k);
  // поверхность воды
  c.fillStyle = 'rgba(255,255,255,.18)'; c.beginPath(); c.moveTo(0, SURF * k);
  for (let x = 0; x <= TW; x += 6) c.lineTo(x * k, (SURF + Math.sin(x * .25 + AQ.t * 3) * (.8 + A.bass * 1.5)) * k);
  c.lineTo(W, 0); c.lineTo(0, 0); c.fill();
  // передний холст: ближние рыбки, растения, пузыри, корм
  if (!c2) return;
  c2.clearRect(0, 0, W, H);
  for (const f of sorted) if (f.z >= .5) drawFish(c2, f, k);
  for (const p of AQ.plants) if (p.front) drawPlant(c2, p, k);
  c2.fillStyle = '#c98a3a'; for (const f of AQ.food) { c2.fillRect(f.x * k - 1.5, f.y * k - 1, 3, 2); }
  for (const b of AQ.bubbles) {
    c2.strokeStyle = 'rgba(230,250,255,.75)'; c2.lineWidth = 1.2; c2.beginPath(); c2.arc(b.x * k, b.y * k, b.r * k, 0, TAU); c2.stroke();
    c2.fillStyle = 'rgba(255,255,255,.55)'; c2.beginPath(); c2.arc(b.x * k - b.r * .7, b.y * k - b.r * .7, b.r * .5, 0, TAU); c2.fill();
  }
}
function feed(fx) {
  for (let i = 0; i < 7; i++) AQ.food.push({ x: clamp(fx + rnd(-10, 10), 8, TW - 8), y: SURF + rnd(-1, 2), t: 0, w: rnd(0, TAU) });
  snd('plop');
}
function scare() { AQ.scare = 2.2; }

/* ================= плазменный шар ================= */
const PL = { arcs: [], flash: 0, hover: null, t: 0 };
function plInit() { PL.arcs = Array.from({ length: 12 }, () => ({ th: rnd(0, TAU), ph: rnd(.3, 2.8), vth: rnd(-.6, .6), vph: rnd(-.4, .4), seed: Math.random() * 1000 })); }
function plDraw(dt) {
  const x = C.plasmaX; if (!x) return;
  if (!PL.arcs.length) plInit();
  PL.t += dt; PL.flash = Math.max(0, PL.flash - dt * 2.5);
  const k = C.plasma.width / PLASMA.w, W = C.plasma.width, H = C.plasma.height, cx = W / 2, cy = PCY * k, R = PR * k, P = A.playing;
  if (P && A.hat > .3) PL.flash = Math.max(PL.flash, A.hat);
  x.clearRect(0, 0, W, H);
  // подставка
  const bg = x.createLinearGradient(0, 0, W, 0); bg.addColorStop(0, '#0e0e12'); bg.addColorStop(.45, '#3a3a44'); bg.addColorStop(1, '#0c0c10');
  x.fillStyle = bg; x.beginPath(); x.moveTo(cx - R * .47, cy + R * .88); x.lineTo(cx + R * .47, cy + R * .88); x.lineTo(cx + R * .86, H - 4 * k); x.quadraticCurveTo(cx, H + 2 * k, cx - R * .86, H - 4 * k); x.closePath(); x.fill();
  x.fillStyle = '#ff3b55'; x.beginPath(); x.arc(cx + R * .5, H - 10 * k, 1.6 * k, 0, TAU); x.fill();
  // стекло
  const pc = PLCOL[cfg.plCol] || PLCOL[0], hue = pc[0] < 0 ? (P ? A.hue : (PL.t * 20) % 360) : (pc[0] + Math.sin(PL.t * .4) * 12 + (P ? A.cent * 20 : 0) + 360) % 360;
  const gg = x.createRadialGradient(cx, cy, R * .1, cx, cy, R); gg.addColorStop(0, hsl(hue, 80, 28, .55)); gg.addColorStop(.8, hsl(hue, 70, 12, .55)); gg.addColorStop(1, hsl(hue, 60, 30, .7));
  x.fillStyle = gg; x.beginPath(); x.arc(cx, cy, R, 0, TAU); x.fill();
  // молнии
  const n = lowfx() ? 5 + Math.round(PL.flash * 3) : Math.round(6 + (P ? A.treb * 6 + PL.flash * 6 : 0));
  const jit = (1.5 + (P ? A.treb * 6 : 0) + PL.flash * 5) * k;
  x.save(); x.beginPath(); x.arc(cx, cy, R - 1, 0, TAU); x.clip();
  x.globalCompositeOperation = 'lighter'; x.lineJoin = 'round'; x.lineCap = 'round';
  const hov = PL.hover;
  for (let i = 0; i < n; i++) {
    const a = PL.arcs[i % PL.arcs.length];
    a.th += a.vth * dt * (P ? 1 + A.treb * 4 + PL.flash * 6 : 1); a.ph += a.vph * dt; if (a.ph < .25 || a.ph > 2.9) a.vph *= -1;
    if (Math.random() < dt * .5) { a.vth = rnd(-.8, .8); a.vph = rnd(-.5, .5); }
    let ex = cx + R * Math.sin(a.ph) * Math.cos(a.th), ey = cy + R * Math.cos(a.ph) * .98;
    const depth = Math.sin(a.ph) * Math.sin(a.th); // <0 — за центром
    let bright = (depth < 0 ? .45 : 1) * (1 + PL.flash * .6);
    if (hov && i < Math.ceil(n * .6)) { const t = i === 0 ? 1 : .55; ex = lerp(ex, hov[0], t); ey = lerp(ey, hov[1], t); bright = 1.2; }
    const segs = lowfx() ? 6 : 10, pts = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs, px = lerp(cx, ex, t), py = lerp(cy, ey, t), nx = -(ey - cy), ny = ex - cx, nl = Math.hypot(nx, ny) || 1;
      const j = s === 0 || s === segs ? 0 : (Math.random() - .5) * jit * Math.sin(t * Math.PI) * 2;
      pts.push([px + nx / nl * j, py + ny / nl * j]);
    }
    const line = (w, col) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); pts.forEach((p, q) => (q ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.stroke(); };
    if (!lowfx()) line(5 * k, hsl(hue, 100, 60, .12 * bright + PL.flash * .1));
    line(1.6 * k, hsl((hue + 20) % 360, 100, 75, .55 * bright));
    line(.6 * k, `rgba(255,240,255,${.7 * bright})`);
    const eg = x.createRadialGradient(ex, ey, 0, ex, ey, 6 * k); eg.addColorStop(0, hsl(hue, 100, 80, .5 * bright)); eg.addColorStop(1, 'transparent'); x.fillStyle = eg; x.fillRect(ex - 6 * k, ey - 6 * k, 12 * k, 12 * k);
  }
  // ядро
  const cg = x.createRadialGradient(cx, cy, 0, cx, cy, 11 * k * (1 + PL.flash * .5));
  cg.addColorStop(0, '#fff'); cg.addColorStop(.3, hsl(hue, 100, 80, .9)); cg.addColorStop(1, 'transparent');
  x.fillStyle = cg; x.beginPath(); x.arc(cx, cy, 12 * k * (1 + PL.flash * .5), 0, TAU); x.fill();
  if (PL.flash > 0) { x.fillStyle = hsl(hue, 100, 70, PL.flash * .25); x.fillRect(0, 0, W, H); }
  x.restore();
  // блик на стекле
  x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 1.5 * k; x.beginPath(); x.arc(cx, cy, R - 4 * k, Math.PI * 1.1, Math.PI * 1.45); x.stroke();
  x.fillStyle = 'rgba(255,255,255,.18)'; x.beginPath(); x.ellipse(cx - R * .42, cy - R * .45, 6 * k, 3.5 * k, -.7, 0, TAU); x.fill();
  x.strokeStyle = 'rgba(255,255,255,.15)'; x.lineWidth = 1 * k; x.beginPath(); x.arc(cx, cy, R, 0, TAU); x.stroke();
  PL.hue = hue;
}

/* ================= лава-лампа ================= */
const LV = { blobs: [], heat: 1, img: null, gw: 0, gh: 0, t: 0 };
// стекло: от y 28 (ширина 16) до y 112 (ширина 32), координаты лампы 44×160
const LG = { top: 28, bot: 112, wt: 16, wb: 32 };
function lvInit() {
  LV.gw = lowfx() ? 18 : 28; LV.gh = Math.round(LV.gw * (LG.bot - LG.top) / LG.wb);
  LV.img = new ImageData(LV.gw, LV.gh); LV.cv = document.createElement('canvas'); LV.cv.width = LV.gw; LV.cv.height = LV.gh; LV.cx = LV.cv.getContext('2d');
  LV.blobs = Array.from({ length: 6 }, (_, i) => ({ x: rnd(.3, .7), y: rnd(.3, .95), r: rnd(.09, .16), v: 0, heat: Math.random() }));
  LV.blobs.push({ x: .5, y: 1.05, r: .32, fixed: 1 });
  LV.low = lowfx();
}
function lvDraw(dt) {
  const x = C.lavaX; if (!x) return;
  if (!LV.img || LV.low !== lowfx()) lvInit();
  const on = cfg.lavaOn, P = A.playing;
  LV.heat = lerp(LV.heat, on ? 1 : 0, dt * (on ? .25 : .08));
  LV.t += dt;
  const sp = (.06 + (P ? A.level * .14 : 0)) * LV.heat;
  for (const b of LV.blobs) {
    if (b.fixed) { b.r = .3 + Math.sin(LV.t * .7) * .02 + (P ? A.bass * .04 : 0); continue; }
    if (b.y > .85) b.heat = Math.min(1, b.heat + dt * .35 * LV.heat); if (b.y < .2) b.heat = Math.max(0, b.heat - dt * .4);
    b.heat -= dt * .02;
    b.v = lerp(b.v, (b.heat - .5) * -sp * 2.2, dt * 1.2);
    if (P && A.kick > .5) b.v -= A.kick * dt * .6 * (b.heat > .5 ? 1 : -.4); // толчок от удара
    b.y = clamp(b.y + b.v * dt * 3, .08, 1); b.x = clamp(b.x + Math.sin(LV.t * .4 + b.r * 30) * dt * .02 + (P ? Math.sin(LV.t * 9 + b.r * 50) * A.kick * dt * .25 : 0), .25, .75);
  }
  const [wax, liq, glowc] = LAVA[cfg.lavaCol], wc = hexRgb(wax), lc = hexRgb(liq);
  const gw = LV.gw, gh = LV.gh, d = LV.img.data, pulse = P ? A.bass * .12 + A.kick * .5 : 0;
  for (let j = 0; j < gh; j++) {
    const v = j / gh;
    for (let i = 0; i < gw; i++) {
      const u = i / gw; let s = 0;
      for (const b of LV.blobs) { const dx = (u - b.x) * 1.0, dy = (v - b.y) * (gh / gw) * .55, r = b.r * (1 + pulse * (b.fixed ? .3 : 1)); s += r * r / (dx * dx + dy * dy + 1e-4); }
      const a = clamp((s - 1) * 2.2, 0, 1), o = (j * gw + i) * 4;
      const lit = (.55 + LV.heat * .45 * (1 - v * .3)) * (1 + (P ? A.kick * .35 : 0));
      d[o] = lerp(lc[0], wc[0], a) * lit; d[o + 1] = lerp(lc[1], wc[1], a) * lit; d[o + 2] = lerp(lc[2], wc[2], a) * lit; d[o + 3] = 255;
    }
  }
  LV.cx.putImageData(LV.img, 0, 0);
  const k = C.lava.width / LAVAL.w, W = C.lava.width, H = C.lava.height, cx = W / 2;
  x.clearRect(0, 0, W, H);
  // крышка
  const metal = x.createLinearGradient(0, 0, W, 0); metal.addColorStop(0, '#5a5f68'); metal.addColorStop(.4, '#d8dde4'); metal.addColorStop(.6, '#a9afb8'); metal.addColorStop(1, '#4a4f58');
  x.fillStyle = metal; x.beginPath(); x.moveTo(cx - 6 * k, 2 * k); x.lineTo(cx + 6 * k, 2 * k); x.lineTo(cx + LG.wt / 2 * k + 1, LG.top * k); x.lineTo(cx - LG.wt / 2 * k - 1, LG.top * k); x.closePath(); x.fill();
  // стекло с воском
  x.save(); x.beginPath();
  x.moveTo(cx - LG.wt / 2 * k, LG.top * k); x.lineTo(cx + LG.wt / 2 * k, LG.top * k);
  x.quadraticCurveTo(cx + LG.wb / 2 * k * 1.08, (LG.bot - 20) * k, cx + LG.wb / 2 * k, LG.bot * k); x.lineTo(cx - LG.wb / 2 * k, LG.bot * k);
  x.quadraticCurveTo(cx - LG.wb / 2 * k * 1.08, (LG.bot - 20) * k, cx - LG.wt / 2 * k, LG.top * k); x.closePath(); x.clip();
  x.imageSmoothingEnabled = true; x.drawImage(LV.cv, cx - LG.wb / 2 * k * 1.08, LG.top * k, LG.wb * k * 1.08, (LG.bot - LG.top) * k);
  const sh = x.createLinearGradient(cx - LG.wb / 2 * k, 0, cx + LG.wb / 2 * k, 0);
  sh.addColorStop(0, 'rgba(0,0,0,.35)'); sh.addColorStop(.3, 'rgba(255,255,255,.18)'); sh.addColorStop(.42, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.3)');
  x.fillStyle = sh; x.fillRect(0, 0, W, H);
  x.restore();
  // основание-конус
  x.fillStyle = metal; x.beginPath(); x.moveTo(cx - LG.wb / 2 * k, LG.bot * k); x.lineTo(cx + LG.wb / 2 * k, LG.bot * k); x.lineTo(cx + 12 * k, (LG.bot + 16) * k); x.lineTo(cx + 21 * k, (LAVAL.h - 2) * k); x.lineTo(cx - 21 * k, (LAVAL.h - 2) * k); x.lineTo(cx - 12 * k, (LG.bot + 16) * k); x.closePath(); x.fill();
  x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(cx - 21 * k, (LAVAL.h - 6) * k, 42 * k, 4 * k);
  if (LV.heat > .05) { x.fillStyle = `rgba(255,220,150,${(LV.heat * .5).toFixed(3)})`; x.beginPath(); x.ellipse(cx, LG.bot * k, LG.wb / 2 * k, 2 * k, 0, 0, TAU); x.fill(); }
  LV.glow = glowc;
}
function hexRgb(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

/* ================= мини-игры на мониторе (свои, крутятся сами под музыку) ================= */
// Рисуются в маленький буфер и растягиваются «пикселями» — ретро-вид. Ритм: стрельба и прыжки на доли, скорость от громкости.
const GB = { c: null, x: null, w: 0, h: 0, img: null };
function gbuf(w, h) {
  if (!GB.c) { GB.c = document.createElement('canvas'); GB.x = GB.c.getContext('2d'); }
  if (GB.w !== w || GB.h !== h) { GB.c.width = GB.w = w; GB.c.height = GB.h = h; GB.img = GB.x.createImageData(w, h); }
  return GB;
}
const hash2 = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
function hslRgb(h, s, l) { h = ((h % 360) + 360) % 360 / 360; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255]; }

/* ---- шутер: беги-и-стреляй (run-and-gun). Демо играет само под музыку; в полноэкранном режиме — клик/Enter, и играешь сам ---- */
// Мир в «клетках»: колонки с высотой земли (0 — пропасть) и подвесной площадкой. Пиксель-арт свой, спрайты из строк.
const RGPAL = {
  H: '#e6e9ef', h: '#9aa3b5', V: '#29e7ff', S: '#f0b48a', B: '#ff8a2a', b: '#b4501a', G: '#6b7487', g: '#2b2f3a', y: '#ffd24a', P: '#33415e', K: '#151925',
  R: '#c0392b', r: '#7a1f17', e: '#ffef5a', M: '#8d97a8', m: '#5a6272', d: '#4a5160', D: '#22262e', E: '#ff3b3b',
  p: '#6a2a8a', Q: '#b04dff', w: '#ffffff', k: '#111111', o: '#3d4a2a', O: '#6f8a3a', c: '#c9a24a', C: '#8a6a2a'
};
const RGSPR = {
  heroTop: ['....hhhh....', '...hHHHHh...', '..hHHVVVV...', '..hHSVVVV...', '...SSSSS....', '..bBBBBB....', '.bBBBBGGGGGg', '.bBBBSGGGG..', '.bBBBBb.....', '..yyyyy.....'],
  leg0: ['..PPPPP.....', '..PP..PP....', '.PP....PP...', '.KK....KK...'],
  leg1: ['..PPPPP.....', '...PPPP.....', '...PP.PP....', '...KK.KK....'],
  leg2: ['..PPPPP.....', '...PPP.P....', '..PP...PP...', '..KK..KK....'],
  legJ: ['..PPPPPP....', '.PP....PP...', '.KK.....KK..', '............'],
  grunt0: ['...rrrr...', '..rRRRRr..', '..RReeRR..', '..rRRRRr..', '...mmmm...', 'GGMMMMMM..', 'GGMMMMMMm.', '..MMMMMMm.', '..mMMMMm..', '..dd..dd..', '.dd....dd.', '.DD....DD.'],
  grunt1: ['...rrrr...', '..rRRRRr..', '..RReeRR..', '..rRRRRr..', '...mmmm...', 'GGMMMMMM..', 'GGMMMMMMm.', '..MMMMMMm.', '..mMMMMm..', '...dddd...', '...dd.dd..', '...DD.DD..'],
  drone0: ['ddddd.ddddd', '.....d.....', '...MMMMM...', '..MMEEEMM..', '.mMMMMMMMm.', '..m.....m..'],
  drone1: ['..ddd.ddd..', '.....d.....', '...MMMMM...', '..MMEEEMM..', '.mMMMMMMMm.', '..m.....m..'],
  turret: ['...mmmm...', '..mMMMMm..', 'gggMMEMMm.', '..mMMMMMm.', 'dddddddddd', 'dDDDDDDDDd', 'dDyDyDyDDd', 'dddddddddd'],
  blob: ['..pppp..', '.pQQQQp.', 'pQwkQwkp', 'pQQQQQQp', 'pQQQQQQp', '.pQQQQp.', '..pppp..'],
  barrel: ['.rrrr.', 'rRRRRr', 'rRRRRr', 'yKyKyK', 'KyKyKy', 'rRRRRr', 'rRRRRr', '.rrrr.'],
  crate: ['CCCCCCCC', 'CccccccC', 'Cc....cC', 'Cc....cC', 'Cc....cC', 'Cc....cC', 'CccccccC', 'CCCCCCCC']
};
const RGFONT = { S: ['111', '100', '111', '001', '111'], L: ['100', '100', '100', '100', '111'], R: ['110', '101', '110', '101', '101'], P: ['110', '101', '110', '100', '100'] };
const RGW = { // оружие: перезарядка, скорость пули, урон, патроны (в игре)
  P: { cd: .17, sp: 24, dmg: 1, n: Infinity, col: '#fff3a0' },
  S: { cd: .28, sp: 20, dmg: 1, n: 40, col: '#ffb02e' },
  L: { cd: .07, sp: 40, dmg: .6, n: 120, col: '#5ff3ff' },
  R: { cd: .5, sp: 9, dmg: 4, n: 16, col: '#ff7a4a' }
};
const RGHP = { grunt: 3, drone: 2, turret: 5, blob: 2, barrel: 1, boss: 70 };
const RGBOX = { grunt: [.9, 1.45], drone: [1.2, .75], turret: [1.2, 1], blob: [.85, .75], barrel: [.75, 1], boss: [3.6, 3.8], crate: [.9, .9] };
const RG = { init: false, sprites: null, cols: [], first: 0, gen: null, ents: [], buls: [], fx: [], parts: [], hero: null, camX: 0, shake: 0, flash: 0, score: 0, best: 0,
  play: false, jumpHeld: false, over: 0, msg: '', msgT: 0, arena: null, nextBoss: 170, t: 0, k: 1, T: 8, vw: 20, vh: 11 };
function rgSprites() {
  if (RG.sprites) return RG.sprites;
  const out = {};
  const mk = (rows, flip) => { const w = rows[0].length, h = rows.length, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const ch = rows[j][flip ? w - 1 - i : i]; if (ch !== '.' && RGPAL[ch]) { x.fillStyle = RGPAL[ch]; x.fillRect(i, j, 1, 1); } }
    return c; };
  // белый силуэт для вспышки попадания
  const white = c => { const w = document.createElement('canvas'); w.width = c.width; w.height = c.height; const x = w.getContext('2d'); x.drawImage(c, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, w.width, w.height); return w; };
  for (const L of ['leg0', 'leg1', 'leg2', 'legJ']) { const rows = RGSPR.heroTop.concat(RGSPR[L]); out['hero_' + L] = mk(rows, false); out['heroL_' + L] = mk(rows, true); }
  for (const k of ['grunt0', 'grunt1', 'drone0', 'drone1', 'turret', 'blob', 'barrel', 'crate']) { out[k] = mk(RGSPR[k], false); out[k + 'R'] = mk(RGSPR[k], true); out[k + 'W'] = white(out[k]); out[k + 'RW'] = white(out[k + 'R']); }
  return (RG.sprites = out);
}
function rgCol(i) {
  const G = RG.gen;
  while (RG.first + RG.cols.length <= i) {
    const idx = RG.first + RG.cols.length;
    if (G.left <= 0) {
      if (idx >= RG.nextBoss && G.mode !== 'gap') { G.mode = 'boss'; G.left = 30; G.h = 2; G.bx = idx; G.seg = 0; RG.nextBoss = idx + 30 + 150 + (Math.random() * 60 | 0); }
      else if (idx < 14) { G.mode = 'flat'; G.left = 14 - idx; G.seg = 0; }
      else {
        const r = Math.random(), prev = G.mode;
        G.mode = prev === 'gap' ? (r < .5 ? 'flat' : 'fight') : r < .22 ? 'gap' : r < .4 ? 'steps' : r < .55 ? 'barrels' : r < .7 ? 'tower' : 'fight';
        G.left = G.mode === 'gap' ? 2 + (Math.random() * 2 | 0) : G.mode === 'steps' ? 6 : G.mode === 'tower' ? 8 : 7 + (Math.random() * 6 | 0);
        G.step = Math.random() < .5 ? 1 : -1; G.seg = 0;
      }
    }
    const c = { h: G.h, plat: 0, i: idx };
    const spawn = (type, extra) => RG.ents.push(Object.assign({ type, x: idx + .5, y: G.h, hp: RGHP[type] || 1, t: rnd(0, 3), cd: rnd(.8, 2), hit: 0, dir: -1, vy: 0, by: 0 }, extra || {}));
    const n = G.seg++;
    if (G.mode === 'gap') { c.h = 0; if (n === 0 && G.left >= 2 && Math.random() < .6) c.plat = G.h + 2; else if (n > 0 && RG.cols[RG.cols.length - 1] && RG.cols[RG.cols.length - 1].plat) c.plat = RG.cols[RG.cols.length - 1].plat; }
    else if (G.mode === 'steps') { if (n % 2 === 0 && n) G.h = clamp(G.h + G.step, 1, 5); c.h = G.h; if (n === 3 && Math.random() < .6) spawn('grunt'); }
    else if (G.mode === 'barrels') { if (n % 2 === 1 && n < 6) spawn('barrel'); if (n === 6) spawn('grunt'); if (n === 2 && Math.random() < .5) spawn('drone', { y: G.h + 3.2, by: G.h + 3.2 }); }
    else if (G.mode === 'tower') { if (n >= 2 && n <= 5) c.h = G.h + 1; if (n === 3) spawn('turret', { y: G.h + 1 }); if (n === 1) c.plat = G.h + 3; if (n === 0 && Math.random() < .45) spawn('crate', { y: G.h + 3.2, w: 'SLR'[Math.random() * 3 | 0] }); }
    else if (G.mode === 'fight') {
      const r = Math.random();
      if (n === 1 || n === 5) { if (r < .45) spawn('grunt'); else if (r < .7) spawn('blob'); else if (r < .88) spawn('drone', { y: G.h + 3 + Math.random(), by: G.h + 3 }); }
      if (n === 3 && Math.random() < .25) spawn('crate', { y: G.h + 2.6, w: 'SLR'[Math.random() * 3 | 0] });
    }
    else if (G.mode === 'boss') { if (n === 22) spawn('boss', { hp: RGHP.boss, max: RGHP.boss, home: idx + .5, st: 'idle' }); if (n === 0) RG.arena = { x0: idx, x1: idx + 30, on: false }; if (n === 4) spawn('crate', { y: G.h + 2.6, w: 'S' }); }
    else { if (n === 4 && idx > 20 && Math.random() < .3) spawn('barrel'); }
    RG.cols.push(c); G.left--;
  }
  return RG.cols[i - RG.first] || { h: 2, plat: 0 };
}
const rgH = x => rgCol(Math.floor(x)).h;
function rgReset(play) {
  RG.cols = []; RG.first = 0; RG.ents = []; RG.buls = []; RG.fx = []; RG.parts = []; RG.arena = null; RG.nextBoss = play ? 140 : 110;
  RG.gen = { h: 2, left: 0, mode: 'flat', seg: 0, step: 1 };
  RG.hero = { x: 3, y: 2, vx: 0, vy: 0, ground: true, face: 1, w: 'P', ammo: Infinity, cd: 0, hp: 5, inv: 0, run: 0, shot: 0, blink: 0, bob: 0 };
  RG.camX = 0; RG.score = 0; RG.over = 0; RG.shake = 0; RG.play = !!play; RG.msg = play ? 'GO!' : ''; RG.msgT = play ? 1.4 : 0;
  for (let i = 0; i < 30; i++) rgCol(i);
  RG.init = true;
}
function rgBoom(x, y, k, hurtHero) {
  RG.fx.push({ x, y, t: 0, k, life: .45 + k * .18 });
  RG.shake = Math.min(1.6, RG.shake + .25 + k * .3); RG.flash = Math.min(1, RG.flash + .15 * k);
  const n = Math.round((lowfx() ? 8 : 16) * k);
  for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(3, 11) * Math.sqrt(k);
    RG.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.abs(Math.sin(a)) * v + 2, t: 0, life: rnd(.6, 1.3), c: ['#ffb02e', '#ff5a2a', '#fff3a0', '#7a7f8a', '#3b3f48'][i % 5], g: 1, s: i % 4 ? 1 : 2 }); }
  for (let i = 0; i < (lowfx() ? 2 : 5) * k; i++) RG.parts.push({ x: x + rnd(-.4, .4), y: y + rnd(-.2, .4), vx: rnd(-1, 1), vy: rnd(.6, 1.6), t: 0, life: rnd(.8, 1.5), c: 'smoke', g: 0, s: rnd(.4, .9) * k });
  // взрывная волна: соседние бочки и враги
  const R = 1.2 + k * .8;
  for (const e of RG.ents) if (e.hp > 0 && e.type !== 'crate') { const [w, h] = RGBOX[e.type]; if (Math.abs(e.x - x) < R + w / 2 && Math.abs(e.y + h / 2 - y) < R + h / 2) rgHurt(e, k * 2.2, true); }
  if (hurtHero && RG.play) { const H = RG.hero; if (Math.abs(H.x - x) < R && Math.abs(H.y + .8 - y) < R + .6) rgHeroHit(); }
  if (RG.parts.length > 260) RG.parts.splice(0, RG.parts.length - 260);
}
function rgHurt(e, dmg, blast) {
  if (e.hp <= 0) return;
  e.hp -= dmg; e.hit = 1;
  if (e.hp > 0) { if (e.type === 'boss') { RG.shake = Math.max(RG.shake, .15); } return; }
  const [w, h] = RGBOX[e.type];
  if (e.type === 'barrel') { e.dead = true; RG.score += 50; rgBoom(e.x, e.y + .5, 1.9, true); return; }
  if (e.type === 'boss') { e.dead = true; e.dying = 1.8; RG.score += 5000; RG.msg = 'BOSS DOWN!'; RG.msgT = 2.4; if (RG.arena) RG.arena.on = false; return; }
  e.dead = true; RG.score += e.type === 'turret' ? 300 : e.type === 'drone' ? 200 : 100;
  rgBoom(e.x, e.y + h / 2, e.type === 'turret' ? 1.3 : .9, false);
  // осколки корпуса — цветом врага
  const col = e.type === 'blob' ? '#b04dff' : e.type === 'grunt' ? '#c0392b' : '#8d97a8';
  for (let i = 0; i < 6; i++) RG.parts.push({ x: e.x, y: e.y + h / 2, vx: rnd(-5, 5), vy: rnd(4, 10), t: 0, life: 1.4, c: col, g: 1, s: 2, bounce: 1 });
  if (!blast && Math.random() < .08) RG.ents.push({ type: 'crate', x: e.x, y: e.y + 1.5, hp: 1, t: 0, hit: 0, w: 'SLR'[Math.random() * 3 | 0], fall: 1, vy: 4 });
}
function rgHeroHit() {
  const H = RG.hero; if (H.inv > 0 || RG.over) return;
  H.inv = 1.3; H.blink = 1; RG.shake = Math.max(RG.shake, .6); RG.flash = .5;
  if (!RG.play) return; // в демо герой не умирает — только мигает
  H.hp--; if (H.hp <= 0) { RG.over = 3; RG.msg = 'GAME OVER'; RG.msgT = 3; rgBoom(H.x, H.y + .8, 2, false); RG.best = Math.max(RG.best, RG.score); }
}
function rgFire() {
  const H = RG.hero, W = RGW[H.w], f = H.face, y = H.y + 1.02, x = H.x + f * .75;
  // лёгкий автоприцел: ближайший враг впереди в пределах ±35°
  let ang = 0, best = 1e9;
  for (const e of RG.ents) { if (e.hp <= 0 || e.type === 'crate' || e.type === 'barrel') continue; const [, h] = RGBOX[e.type], dx = (e.x - x) * f, dy = e.y + h / 2 - y;
    if (dx > .5 && dx < 13 && Math.abs(dy) < dx * .7 && dx < best) { best = dx; ang = Math.atan2(dy, dx); } }
  if (Math.abs(ang) < .12) ang = 0;
  const shot = a => RG.buls.push({ x, y, vx: Math.cos(a) * W.sp * f, vy: Math.sin(a) * W.sp, t: 0, own: 1, w: H.w, dmg: W.dmg });
  if (H.w === 'S') for (const d of [-.26, -.13, 0, .13, .26]) shot(ang + d); else shot(ang);
  H.cd = W.cd; H.shot = 1; if (H.ammo !== Infinity && --H.ammo <= 0) { H.w = 'P'; H.ammo = Infinity; }
  // гильза
  if (!lowfx()) RG.parts.push({ x: H.x + f * .2, y: y, vx: -f * rnd(1, 3), vy: rnd(3, 5), t: 0, life: .6, c: '#ffd24a', g: 1, s: 1 });
}
function rgStep(dt) {
  if (!RG.init) rgReset(false);
  const H = RG.hero, P = A.playing, play = RG.play;
  RG.t += dt; RG.shake = Math.max(0, RG.shake - dt * 2.6); RG.flash = Math.max(0, RG.flash - dt * 3); RG.msgT = Math.max(0, RG.msgT - dt);
  if (RG.over) { RG.over -= dt; if (RG.over <= 0) rgReset(play); rgStepFx(dt); return; }
  // --- управление: демо-бот или клавиатура ---
  let mv = 0, jump = false, fire = false;
  const ahead = (o) => rgCol(Math.floor(H.x + o * H.face));
  const boss = RG.ents.find(e => e.type === 'boss' && e.hp > 0 && Math.abs(e.x - H.x) < 20);
  if (play) { mv = (GK.has('ArrowRight') || GK.has('KeyD') ? 1 : 0) - (GK.has('ArrowLeft') || GK.has('KeyA') ? 1 : 0); const jd = GK.has('Space') || GK.has('ArrowUp') || GK.has('KeyW') || GK.has('KeyK'); jump = jd && !RG.jumpHeld; RG.jumpHeld = jd;
    fire = GK.has('KeyX') || GK.has('KeyJ') || GK.has('KeyZ') || GK.has('ControlLeft') || GK.has('ControlRight') || GK.has('Mouse0'); }
  else {
    mv = 1;
    if (boss) { const want = boss.x - 7.5 + Math.sin(RG.t * .9) * 2.5; mv = Math.abs(want - H.x) < .4 ? 0 : Math.sign(want - H.x); }
    if (mv) H.face = 1;
    const g = H.y, c1 = ahead(.7), c2 = ahead(1.3);
    const c0 = ahead(.45); if (H.ground && ((!c0.h && !c0.plat) || c1.h > g + .1 || c2.h > g + 1.1)) jump = true;
    for (const b of RG.buls) if (!b.own && Math.abs(b.y - (H.y + .8)) < .8 && (b.x - H.x) * Math.sign(-b.vx || 1) < 0 && Math.abs(b.x - H.x) < 3) jump = jump || H.ground;
    for (const e of RG.ents) if (e.type === 'blob' && e.hp > 0 && e.x - H.x > 0 && e.x - H.x < 1.6) jump = true;
    if (P && A.beat && Math.random() < .2) jump = true;
    // плат форма сверху с ящиком оружия — запрыгнуть
    for (const e of RG.ents) if (e.type === 'crate' && e.hp > 0 && e.x - H.x > .2 && e.x - H.x < 1.4 && e.y > H.y + 1.5) jump = true;
    let tgt = false; for (const e of RG.ents) { if (e.hp <= 0 || e.type === 'crate') continue; const dx = e.x - H.x; if (dx > 0 && dx < (e.type === 'barrel' ? 9 : 13)) { tgt = true; break; } }
    fire = tgt || (P && A.beat);
  }
  // --- физика героя ---
  const sp = play ? 7 : (P ? 5.4 + A.level * 2.5 : 5);
  H.vx = mv * sp; if (mv && play) H.face = mv;
  if (jump && H.ground) { H.vy = 17.5; H.ground = false; }
  if (play && !RG.jumpHeld && H.vy > 6) H.vy = 6; // короткий прыжок, если отпустил
  let nx = H.x + H.vx * dt;
  const camMin = RG.camX + .4; if (nx < camMin) nx = camMin;
  if (RG.arena && RG.arena.on) nx = clamp(nx, RG.arena.x0 + .4, RG.arena.x1 - .5);
  const edge = nx + Math.sign(H.vx || 1) * .3, ce = rgCol(Math.floor(edge));
  if (H.vx && ce.h > H.y + .05) nx = H.vx > 0 ? Math.floor(edge) - .31 : Math.floor(edge) + 1.31;
  H.x = nx; if (H.vx && H.ground) H.run += dt * sp * 1.3;
  const prevY = H.y;
  const support = () => { let s = -99; for (const o of [-.25, .25]) { const c = rgCol(Math.floor(H.x + o)); if (c.h > s) s = c.h; if (c.plat && prevY >= c.plat - .01 && c.plat > s) s = c.plat; } return s > 0 ? s : -99; };
  if (!H.ground) { H.vy -= 46 * dt; H.y += H.vy * dt; const s = support(); if (H.vy <= 0 && H.y <= s && prevY >= s - .02) { H.y = s; H.vy = 0; H.ground = true; for (let i = 0; i < 3; i++) RG.parts.push({ x: H.x, y: s, vx: rnd(-2, 2), vy: rnd(1, 2), t: 0, life: .4, c: '#c9b28a', g: 1, s: 1 }); } }
  else { const s = support(); if (s < H.y - .02) { H.ground = false; H.vy = 0; } else H.y = s; }
  if (H.y < -3) { // упал в пропасть
    if (play) { rgHeroHit(); if (RG.over) return; }
    let i = Math.ceil(H.x); while (!rgH(i) || !rgH(i + 1)) i++; H.x = i + .5; H.y = rgH(i) + 5; H.vy = 0; H.ground = false; H.inv = Math.max(H.inv, 1.3);
  }
  H.inv = Math.max(0, H.inv - dt); H.cd -= dt; H.shot = Math.max(0, H.shot - dt * 6);
  if (fire && H.cd <= 0) rgFire();
  // --- камера ---
  let want = H.x - RG.vw * .33;
  if (RG.arena && !RG.arena.on && boss && H.x > RG.arena.x0 + 3 && boss.hp > 0) { RG.arena.on = true; RG.msg = 'WARNING! BOSS'; RG.msgT = 2.2; }
  if (RG.arena && RG.arena.on) want = clamp(want, RG.arena.x0, RG.arena.x1 - RG.vw);
  RG.camX = play ? Math.max(RG.camX, RG.camX + (want - RG.camX) * Math.min(1, dt * 6)) : RG.camX + (want - RG.camX) * Math.min(1, dt * 5);
  if (!play && RG.camX < want - 6) RG.camX = want - 6;
  // старое — прочь
  while (RG.cols.length > 60 && RG.first < RG.camX - 12) { RG.cols.shift(); RG.first++; }
  RG.ents = RG.ents.filter(e => e.x > RG.camX - 8 && !(e.dead && !e.dying));
  if (RG.arena && RG.arena.x1 < RG.camX - 5) RG.arena = null;
  rgCol(Math.ceil(RG.camX + RG.vw + 8));
  // --- враги ---
  for (const e of RG.ents) {
    e.hit = Math.max(0, e.hit - dt * 7); e.t += dt;
    if (e.x > RG.camX + RG.vw + 2 && e.type !== 'boss') continue; // ещё за краем экрана — ждут
    const dx = H.x - e.x, near = Math.abs(dx) < 12;
    if (e.dying) { e.dying -= dt; if (Math.random() < dt * 9) rgBoom(e.x + rnd(-1.6, 1.6), e.y + rnd(.5, 3.6), rnd(.8, 1.5), false); if (e.dying <= 0) { e.dying = 0; rgBoom(e.x, e.y + 2, 3, false); RG.flash = 1; } continue; }
    if (e.hp <= 0) continue;
    if (e.type === 'crate') { if (e.fall) { e.vy -= 30 * dt; e.y += e.vy * dt; const g = rgH(e.x); if (e.y <= g && g) { e.y = g; e.fall = 0; } if (e.y < -3) e.dead = true; }
      e.by = Math.sin(e.t * 4) * .12;
      if (Math.abs(dx) < .8 && H.y + 1.6 > e.y && H.y < e.y + .9) { e.hp = 0; e.dead = true; H.w = e.w; H.ammo = RGW[e.w].n * (play ? 1 : 3); RG.msg = { S: 'SPREAD!', L: 'LASER!', R: 'ROCKETS!' }[e.w]; RG.msgT = 1.3; RG.score += 250;
        for (let i = 0; i < 12; i++) RG.parts.push({ x: e.x, y: e.y + .5, vx: rnd(-4, 4), vy: rnd(2, 7), t: 0, life: .8, c: '#ffd24a', g: 1, s: 1 }); }
      continue; }
    if (e.type === 'grunt') {
      e.dir = dx < 0 ? -1 : 1;
      if (near && Math.abs(dx) > 3.5) { const nx = e.x + e.dir * 1.4 * dt, c = rgCol(Math.floor(nx + e.dir * .4)); if (c.h === rgH(e.x)) e.x = nx; }
      e.cd -= dt; if (near && e.cd <= 0) { e.cd = rnd(1.4, 2.4); RG.buls.push({ x: e.x + e.dir * .5, y: e.y + .95, vx: e.dir * 9, vy: 0, t: 0, own: 0 }); }
    } else if (e.type === 'drone') {
      e.x -= dt * .9; e.y = e.by + Math.sin(e.t * 2.2) * .7; e.dir = -1;
      e.cd -= dt; if (near && e.cd <= 0) { e.cd = rnd(1.6, 2.6); const a = Math.atan2(H.y + .8 - e.y, H.x - e.x); RG.buls.push({ x: e.x, y: e.y, vx: Math.cos(a) * 7, vy: Math.sin(a) * 7, t: 0, own: 0 }); }
    } else if (e.type === 'turret') {
      e.dir = dx < 0 ? -1 : 1; e.cd -= dt;
      if (near && e.cd <= 0) { e.cd = rnd(1.8, 2.6); const a = Math.atan2(H.y + .8 - (e.y + .7), H.x - e.x); for (const d of [-.12, .12]) RG.buls.push({ x: e.x + e.dir * .6, y: e.y + .7, vx: Math.cos(a + d) * 8, vy: Math.sin(a + d) * 8, t: 0, own: 0 }); }
    } else if (e.type === 'blob') {
      const g = rgH(e.x); e.vy -= 30 * dt; e.y += e.vy * dt;
      if (e.y <= g) { e.y = g; e.vy = 0; e.cd -= dt; if (near && e.cd <= 0) { e.cd = rnd(.5, 1.1); e.vy = rnd(7, 10); e.dir = dx < 0 ? -1 : 1; } }
      else { const nx = e.x + e.dir * 2.4 * dt; if (rgH(nx) && rgH(nx) <= e.y + .2) e.x = nx; }
    } else if (e.type === 'boss') {
      e.st = e.hp < e.max * .4 ? 'rage' : 'fight';
      e.x = e.home - 3 + Math.sin(e.t * (e.st === 'rage' ? .9 : .55)) * 3;
      e.cd -= dt;
      if (Math.abs(dx) < 18 && e.cd <= 0) {
        e.cd = e.st === 'rage' ? rnd(.6, 1) : rnd(1.1, 1.6); e.salvo = (e.salvo || 0) + 1;
        if (e.salvo % 3 === 0) { e.stomp = .5; } // прыжок-удар
        else { const a0 = Math.atan2(H.y + .8 - (e.y + 2.6), H.x - (e.x - 1.8)), n = e.st === 'rage' ? 5 : 3;
          for (let i = 0; i < n; i++) RG.buls.push({ x: e.x - 1.8, y: e.y + 2.6, vx: Math.cos(a0 + (i - (n - 1) / 2) * .16) * 8.5, vy: Math.sin(a0 + (i - (n - 1) / 2) * .16) * 8.5, t: 0, own: 0, big: 1 });
          e.mz = 1; }
      }
      e.mz = Math.max(0, (e.mz || 0) - dt * 5);
      if (e.stomp) { e.stomp -= dt; e.jy = Math.sin((1 - e.stomp / .5) * Math.PI) * 1.4; if (e.stomp <= 0) { e.stomp = 0; e.jy = 0; RG.shake = 1.2; for (let i = 0; i < 14; i++) RG.parts.push({ x: e.x + rnd(-2, 2), y: e.y, vx: rnd(-6, 6), vy: rnd(2, 6), t: 0, life: .9, c: '#8a7a5a', g: 1, s: 2 });
        for (const s of [-1, 1]) RG.buls.push({ x: e.x + s * 2, y: e.y + .3, vx: s * 7, vy: 0, t: 0, own: 0, wave: 1 }); } }
    }
    // касание — урон герою
    if (e.type !== 'barrel') { const [w, h] = RGBOX[e.type]; if (Math.abs(dx) < w / 2 + .25 && H.y + 1.6 > e.y && H.y < e.y + h) rgHeroHit(); }
  }
  // --- пули ---
  for (let i = RG.buls.length - 1; i >= 0; i--) {
    const b = RG.buls[i]; b.t += dt;
    if (b.w === 'R') { b.vx *= 1 + dt * 2.2; if (!lowfx() && Math.random() < .6) RG.parts.push({ x: b.x, y: b.y, vx: 0, vy: .4, t: 0, life: .5, c: 'smoke', g: 0, s: .25 }); }
    b.x += b.vx * dt; b.y += b.vy * dt;
    let gone = b.t > (b.own ? 1.1 : 3) || b.x < RG.camX - 2 || b.x > RG.camX + RG.vw + 3;
    const c = rgCol(Math.floor(b.x)); if (!gone && c.h && b.y < c.h) { gone = true; if (b.own) RG.parts.push({ x: b.x, y: c.h, vx: rnd(-2, 2), vy: rnd(1, 3), t: 0, life: .3, c: '#fff3a0', g: 1, s: 1 }); if (b.w === 'R') rgBoom(b.x, b.y, 1.3, false); }
    if (!gone && b.own) for (const e of RG.ents) {
      if (e.hp <= 0 || e.type === 'crate') continue; const [w, h] = RGBOX[e.type], ey = e.y + (e.jy || 0);
      if (Math.abs(b.x - e.x) < w / 2 + .15 && b.y > ey - .1 && b.y < ey + h + .1) {
        if (b.w === 'R') rgBoom(b.x, b.y, 1.3, false); else { rgHurt(e, b.dmg, false); RG.parts.push({ x: b.x, y: b.y, vx: -Math.sign(b.vx) * rnd(1, 3), vy: rnd(0, 3), t: 0, life: .25, c: '#fff', g: 1, s: 1 }); }
        if (b.w !== 'L') gone = true; else b.dmg *= .7;
        break;
      }
    }
    if (!gone && !b.own) { if (Math.abs(b.x - H.x) < .35 && b.y > H.y && b.y < H.y + 1.6) { gone = true; rgHeroHit(); } }
    if (gone) RG.buls.splice(i, 1);
  }
  if (RG.buls.length > 160) RG.buls.splice(0, RG.buls.length - 160);
  rgStepFx(dt);
}
function rgStepFx(dt) {
  for (let i = RG.fx.length - 1; i >= 0; i--) { RG.fx[i].t += dt; if (RG.fx[i].t > RG.fx[i].life) RG.fx.splice(i, 1); }
  for (let i = RG.parts.length - 1; i >= 0; i--) { const p = RG.parts[i]; p.t += dt; if (p.t > p.life) { RG.parts.splice(i, 1); continue; }
    if (p.g) p.vy -= 26 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.bounce && p.vy < 0) { const g = rgH(p.x); if (g && p.y < g) { p.y = g; p.vy *= -.4; p.vx *= .6; } } }
}
function rgText(x, s, px, py, sz, col, al) { // крупный пиксельный текст с тенью
  x.font = `bold ${sz}px Consolas,'Courier New',monospace`; x.textAlign = al || 'left'; x.textBaseline = 'top';
  x.fillStyle = '#000'; x.fillText(s, px + 1, py + 1); x.fillStyle = col; x.fillText(s, px, py);
}
function rgDraw(W, H) {
  const B = gbuf(W, H), x = B.x, S = rgSprites();
  const k = Math.max(1, Math.round(H / 11 / 8)), T = 8 * k; RG.k = k; RG.T = T; RG.vw = W / T; RG.vh = H / T;
  const hue = A.playing ? A.hue : 210, beat = Math.max(0, 1 - (performance.now() - A.lastBeat) / 260);
  const sh = RG.shake * k * 2.2, ox = Math.round(rnd(-sh, sh)), oy = Math.round(rnd(-sh, sh));
  const gy = H - T * .6, camX = RG.camX;
  const sx = wx => Math.round((wx - camX) * T) + ox, sy = wy => Math.round(gy - wy * T) + oy;
  // небо: закат над промзоной
  const hs = (hue - 200) * .15, sk = x.createLinearGradient(0, 0, 0, H); sk.addColorStop(0, `hsl(${235 + hs},45%,9%)`); sk.addColorStop(.6, `hsl(${285 + hs},42%,${20 + beat * 6}%)`); sk.addColorStop(1, `hsl(${335 + hs},60%,${34 + beat * 8}%)`);
  x.fillStyle = sk; x.fillRect(0, 0, W, H);
  x.fillStyle = `hsl(${28 + hs},90%,${60 + beat * 10}%)`; x.beginPath(); x.arc(W * .72, H * .5, T * 2.2, 0, TAU); x.fill(); x.fillStyle = `hsl(${12 + hs},85%,52%)`; for (let i = 0; i < 4; i++) x.fillRect(W * .72 - T * 2.2, H * .5 + T * (.3 + i * .45), T * 4.4, k); // солнце в полосках
  x.fillStyle = 'rgba(255,255,255,.6)'; for (let i = 0; i < 20; i++) x.fillRect(Math.round((hash2(i, 1) * W * 2 - camX * T * .03) % W + W) % W, Math.round(hash2(i, 2) * H * .35), 1, 1);
  for (let layer = 0; layer < 2; layer++) { // дальние горы и заводы
    const par = layer ? .35 : .15, bw = T * (layer ? 1.5 : 2.5);
    for (let i = -1; i < W / bw + 2; i++) {
      const wi = Math.floor(camX * T * par / bw) + i, bx = Math.round(wi * bw - camX * T * par), bh = (hash2(wi, layer + 5) * (layer ? .28 : .35) + (layer ? .12 : .2)) * H;
      x.fillStyle = layer ? `hsl(${262 + hs},30%,13%)` : `hsl(${272 + hs},32%,20%)`; x.fillRect(bx, Math.round(H - bh - T), Math.ceil(bw), Math.round(bh + T));
      if (layer && hash2(wi, 9) > .7) { x.fillRect(bx + bw * .3, Math.round(H - bh - T * 2.5), T * .4, T * 1.6); if (!lowfx()) { x.fillStyle = `rgba(200,200,220,${.12 + .08 * Math.sin(RG.t * 2 + wi)})`; x.fillRect(bx + bw * .3 - T * .2, Math.round(H - bh - T * 3.2 - (RG.t * 6 + wi * 9) % (T * 2)), T * .8, T * .5); } }
      if (layer && !lowfx()) { x.fillStyle = `hsla(${hue},100%,70%,${.2 + beat * .5})`; for (let w = 0; w < 4; w++) if (hash2(wi * 5 + w, 3) > .6) x.fillRect(bx + 2 + (w % 2) * (bw / 2), Math.round(H - bh + 2 + (w >> 1) * 4 - T), 1 * k, 1 * k); }
    }
  }
  // земля, площадки
  const c0 = Math.floor(camX) - 2, c1 = Math.ceil(camX + W / T) + 2;
  for (let i = c0; i <= c1; i++) {
    const c = rgCol(i), X = sx(i);
    if (c.h) {
      const top = sy(c.h);
      x.fillStyle = '#3a2e2a'; x.fillRect(X, top, T, H - top + T);
      x.fillStyle = '#4b3b33'; for (let r = 1; r <= c.h + 1; r++) { x.fillRect(X + ((r + i) % 2 ? 1 : T / 2) * 1, top + r * T - T * .55, T * .3, k); x.fillRect(X + T * .6, top + r * T - T * .15, k, k); }
      x.fillStyle = '#5a6a3a'; x.fillRect(X, top, T, 2 * k); x.fillStyle = `hsl(${95 + hs},55%,${40 + beat * 12}%)`; x.fillRect(X, top, T, k);
      const L = rgCol(i - 1), R = rgCol(i + 1);
      if (L.h < c.h) { x.fillStyle = '#2a201d'; x.fillRect(X, top, k, sy(L.h) - top); }
      if (R.h < c.h) { x.fillStyle = '#2a201d'; x.fillRect(X + T - k, top, k, sy(R.h) - top); }
    } else { x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(X, gy - T * .2 + oy, T, H); }
    if (c.plat) { const py = sy(c.plat); x.fillStyle = '#596173'; x.fillRect(X, py, T, 3 * k); x.fillStyle = '#8d97a8'; x.fillRect(X, py, T, k); x.fillStyle = '#2b2f3a'; for (let j = 0; j < T; j += 4 * k) x.fillRect(X + j, py + 2 * k, k, k); }
  }
  // арена босса: ворота
  if (RG.arena && RG.arena.on) for (const ax of [RG.arena.x0, RG.arena.x1]) { const X = sx(ax); x.fillStyle = '#2b2f3a'; x.fillRect(X - k, 0, 2 * k, H); x.fillStyle = `rgba(255,60,60,${.4 + .3 * Math.sin(RG.t * 8)})`; for (let y = 0; y < H; y += 6 * k) x.fillRect(X - k, y, 2 * k, 3 * k); }
  // враги и предметы
  const spr = (img, wx, wy, flipImg, white) => { const im = white || img; x.drawImage(im, 0, 0, im.width, im.height, sx(wx) - (im.width * k >> 1), sy(wy) - im.height * k, im.width * k, im.height * k); };
  for (const e of RG.ents) {
    if (e.dead && !e.dying) continue;
    if (e.x < camX - 3 || e.x > camX + RG.vw + 4) continue;
    const wh = e.hit > .4;
    if (e.type === 'boss') { rgBoss(x, e, sx, sy, k, T); continue; }
    if (e.type === 'crate') { spr(S.crate, e.x, e.y + e.by, 0); const L = RGFONT[e.w], bx = sx(e.x) - 1.5 * k, by = sy(e.y + e.by) - 6.5 * k; x.fillStyle = RGW[e.w].col;
      for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (L[j][i] === '1') x.fillRect(bx + i * k, by + j * k, k, k);
      if (Math.sin(e.t * 8) > .6) { x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect(sx(e.x) - 4 * k, sy(e.y + e.by) - 8 * k, 8 * k, k); } continue; }
    const fl = e.dir > 0 ? 'R' : '';
    const key = e.type === 'grunt' ? 'grunt' + (Math.floor(e.t * 6) % 2) : e.type === 'drone' ? 'drone' + (Math.floor(e.t * 12) % 2) : e.type;
    if (e.type === 'blob') { const sq = e.vy ? 1 : 1 - Math.abs(Math.sin(e.t * 6)) * .15, im = wh ? S.blobW : S.blob, w = im.width * k, h = Math.round(im.height * k * sq); x.drawImage(im, sx(e.x) - w / 2, sy(e.y) - h, w, h); continue; }
    spr(S[key + fl], e.x, e.y, 0, wh ? S[key + fl + 'W'] : null);
    if (e.type === 'turret' && e.cd < .35) { x.fillStyle = '#ff5a2a'; x.fillRect(sx(e.x) + e.dir * 6 * k - k, sy(e.y + .7) - k, 2 * k, 2 * k); }
  }
  // пули
  for (const b of RG.buls) {
    const X = sx(b.x), Y = sy(b.y);
    if (b.own) { const W2 = RGW[b.w]; x.fillStyle = W2.col;
      if (b.w === 'L') x.fillRect(X - 5 * k, Y, 7 * k, k); else if (b.w === 'R') { x.fillRect(X - 2 * k, Y - k, 4 * k, 2 * k); x.fillStyle = '#fff3a0'; x.fillRect(X - 3 * k - Math.random() * 2 * k, Y - k / 2, 2 * k, k); } else x.fillRect(X - k, Y, 3 * k, k); }
    else if (b.wave) { x.fillStyle = '#c9a24a'; x.fillRect(X - k * 2, Y - 3 * k, 4 * k, 3 * k); }
    else { x.fillStyle = b.big ? '#ff3b8a' : '#ff6a3a'; x.fillRect(X - k, Y - k, (b.big ? 3 : 2) * k, (b.big ? 3 : 2) * k); x.fillStyle = '#fff'; x.fillRect(X - k + (b.big ? k : 0), Y - k + (b.big ? k : 0), k, k); }
  }
  // герой
  const Hh = RG.hero;
  if (!(RG.over > 0 && RG.play) && !(Hh.inv > 0 && Math.floor(Hh.inv * 14) % 2)) {
    const lg = !Hh.ground ? 'legJ' : Math.abs(Hh.vx) < .1 ? 'leg1' : ['leg0', 'leg1', 'leg2', 'leg1'][Math.floor(Hh.run * 1.6) % 4];
    const im = S[(Hh.face < 0 ? 'heroL_' : 'hero_') + lg], bob = Hh.ground && Hh.vx && lg === 'leg1' ? -k : 0;
    x.drawImage(im, sx(Hh.x) - (im.width * k >> 1), sy(Hh.y) - im.height * k + bob, im.width * k, im.height * k);
    if (Hh.shot > 0) { const mx = sx(Hh.x) + Hh.face * 7 * k, my = sy(Hh.y) - 8 * k + bob; x.fillStyle = '#fff3a0'; x.fillRect(mx - (Hh.face < 0 ? 3 * k : 0), my - k, 3 * k * Hh.shot + k, 3 * k); x.fillStyle = 'rgba(255,200,80,.5)'; x.fillRect(mx - (Hh.face < 0 ? 5 * k : 0), my - 2 * k, 5 * k, 5 * k); }
  }
  // взрывы: белое ядро → огонь → дым
  for (const f of RG.fx) {
    const q = f.t / f.life, R = T * (.4 + q * 1.3) * f.k, X = sx(f.x), Y = sy(f.y);
    if (q < .15) { x.fillStyle = '#fff'; x.beginPath(); x.arc(X, Y, R * 1.2, 0, TAU); x.fill(); continue; }
    x.globalAlpha = 1 - q; x.fillStyle = '#ff5a2a'; x.beginPath(); x.arc(X, Y, R, 0, TAU); x.fill();
    x.fillStyle = '#ffb02e'; x.beginPath(); x.arc(X + R * .15, Y - R * .1, R * .7, 0, TAU); x.fill();
    x.fillStyle = '#fff3a0'; x.beginPath(); x.arc(X, Y, R * .35 * (1 - q), 0, TAU); x.fill(); x.globalAlpha = 1;
  }
  for (const p of RG.parts) {
    const X = sx(p.x), Y = sy(p.y), q = p.t / p.life;
    if (p.c === 'smoke') { x.fillStyle = `rgba(60,58,66,${(.4 * (1 - q)).toFixed(2)})`; const r = T * p.s * (.3 + q * .5); x.beginPath(); x.arc(X, Y, r, 0, TAU); x.fill(); continue; }
    x.fillStyle = p.c; x.fillRect(X, Y, p.s * k, p.s * k);
  }
  if (RG.flash > 0) { x.fillStyle = `rgba(255,240,200,${(RG.flash * .35).toFixed(2)})`; x.fillRect(0, 0, W, H); }
  // интерфейс
  const fs = 7 * k, Hd = RG.hero;
  rgText(x, String(RG.score).padStart(7, '0'), 3 * k, 2 * k, fs, '#fff');
  x.fillStyle = RGW[Hd.w].col; rgText(x, Hd.w === 'P' ? '' : Hd.w + (RG.play ? ' ' + Hd.ammo : ''), W / 2, 2 * k, fs, RGW[Hd.w].col, 'center');
  if (RG.play) for (let i = 0; i < 5; i++) { x.fillStyle = i < Hd.hp ? '#ff4a5a' : 'rgba(255,255,255,.2)'; const hx = W - (6 - i) * 6 * k, hy = 3 * k; x.fillRect(hx, hy, 2 * k, 2 * k); x.fillRect(hx + 3 * k, hy, 2 * k, 2 * k); x.fillRect(hx, hy + k, 5 * k, 2 * k); x.fillRect(hx + k, hy + 3 * k, 3 * k, k); x.fillRect(hx + 2 * k, hy + 4 * k, k, k); }
  else if (W > 200 && Math.floor(RG.t * 1.6) % 2) rgText(x, trR('Клик или Enter — играть'), W / 2, H * .16, Math.max(7, 6 * k), '#ffd24a', 'center');
  const bs = RG.ents.find(e => e.type === 'boss' && e.hp > 0 && RG.arena && RG.arena.on);
  if (bs) { const bw = W * .5, bx = W * .25, by = 12 * k + fs; x.fillStyle = '#000'; x.fillRect(bx - k, by - k, bw + 2 * k, 4 * k); x.fillStyle = '#ff3b3b'; x.fillRect(bx, by, bw * bs.hp / bs.max, 2 * k); }
  if (RG.msgT > 0 && RG.msg && (RG.msgT > .6 || Math.floor(RG.msgT * 10) % 2)) rgText(x, RG.msg, W / 2, H * .3, fs * 1.6, RG.msg === 'GAME OVER' ? '#ff4a5a' : '#ffd24a', 'center');
  if (RG.over > 0 && RG.play && RG.best) rgText(x, 'BEST ' + RG.best, W / 2, H * .3 + fs * 2.2, fs, '#fff', 'center');
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  return B.c;
}
function rgBoss(x, e, sx, sy, k, T) { // шагающий мех: корпус, кабина с глазом, пушка, две ноги
  const wh = e.hit > .4, y0 = e.y + (e.jy || 0), X = sx(e.x), Y = sy(y0), step = Math.sin(e.t * 4) * k * 2, d = e.dying ? 1 : 0;
  const col = (c) => wh ? '#ffffff' : d ? '#3a3030' : c;
  x.fillStyle = col('#3b414e'); x.fillRect(X - 1.3 * T, Y - 1.6 * T + step, .6 * T, 1.6 * T - step); x.fillRect(X + .7 * T, Y - 1.6 * T - step, .6 * T, 1.6 * T + step);
  x.fillStyle = col('#22262e'); x.fillRect(X - 1.5 * T, Y - .35 * T, T, .35 * T); x.fillRect(X + .5 * T, Y - .35 * T, T, .35 * T);
  x.fillStyle = col('#7a1f17'); x.fillRect(X - 1.8 * T, Y - 3.8 * T, 3.6 * T, 2.3 * T);
  x.fillStyle = col('#c0392b'); x.fillRect(X - 1.7 * T, Y - 3.7 * T, 3.4 * T, 1.4 * T);
  x.fillStyle = col('#ffd24a'); for (let i = 0; i < 6; i++) x.fillRect(X - 1.7 * T + i * .6 * T, Y - 1.7 * T, .3 * T, .15 * T);
  x.fillStyle = col('#22262e'); x.fillRect(X - 1.1 * T, Y - 3.4 * T, 1.3 * T, .7 * T);
  const eye = e.st === 'rage' ? '#ff3b3b' : '#ffef5a'; x.fillStyle = wh ? '#fff' : eye; x.fillRect(X - .9 * T + Math.sin(e.t * 3) * .3 * T, Y - 3.2 * T, .5 * T, .3 * T);
  x.fillStyle = col('#596173'); x.fillRect(X - 2.6 * T, Y - 2.75 * T, 1.4 * T, .5 * T); x.fillStyle = col('#2b2f3a'); x.fillRect(X - 2.8 * T, Y - 2.65 * T, .3 * T, .3 * T);
  if (e.mz > 0) { x.fillStyle = '#fff3a0'; x.fillRect(X - 3.2 * T, Y - 2.85 * T, .5 * T * (1 + e.mz), .7 * T); }
  x.fillStyle = col('#8d97a8'); x.fillRect(X + 1.2 * T, Y - 4.4 * T, .15 * T, .8 * T); x.fillStyle = Math.sin(e.t * 10) > 0 ? '#ff3b3b' : '#5a1010'; x.fillRect(X + 1.15 * T, Y - 4.55 * T, .25 * T, .2 * T);
  if (e.st === 'rage' && !d && Math.random() < .3) RG.parts.push({ x: e.x + rnd(-1.5, 1.5), y: y0 + 3.6, vx: rnd(-.5, .5), vy: 1.5, t: 0, life: .9, c: 'smoke', g: 0, s: .5 });
}
// игры на мониторе: общий ввод. GK — зажатые клавиши, GKP — нажатые в этом кадре (чистятся после шага игры)
const GK = new Set(), GKP = new Set();
const GAMEKEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyX', 'KeyJ', 'KeyK', 'KeyZ', 'Space', 'ControlLeft', 'ControlRight', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6']);
function playOn() { const m = visMode(); return m === 'fps' ? FP.play : m === 'plat' ? RG.play : m === 'mmo' ? MMO.play : false; }
function gameStopAll() { if (FP.play) fpReset(false); if (RG.play) { RG.best = Math.max(RG.best, RG.score); rgReset(false); } if (MMO.play) mmoReset(false); GK.clear(); GKP.clear(); if (document.pointerLockElement) document.exitPointerLock(); if (full) full.classList.remove('play'); }
function gamePlay(on) {
  const m = visMode(); if (!GAMES[m]) return;
  if (!on) return gameStopAll();
  GK.clear(); GKP.clear();
  if (m === 'fps') { if (!FP.play) fpReset(true); } else if (m === 'plat') { if (!RG.play) rgReset(true); } else if (!MMO.play) mmoReset(true);
  snd('click'); if (full) full.classList.add('play');
}
// пасхалка: после бонга управление в играх перепутано (влево↔вправо, вверх↔вниз)
const GSWAP = { ArrowLeft: 'ArrowRight', ArrowRight: 'ArrowLeft', ArrowUp: 'ArrowDown', ArrowDown: 'ArrowUp', KeyA: 'KeyD', KeyD: 'KeyA', KeyW: 'KeyS', KeyS: 'KeyW', Digit1: 'Digit6', Digit6: 'Digit1', Digit2: 'Digit5', Digit5: 'Digit2', Digit3: 'Digit4', Digit4: 'Digit3' };
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA']; let konI = 0;
function gameCheat() { // чит-код: шутер — всё оружие, платформер — ракеты и здоровье, RPG — +5 уровней
  const m = visMode(); snd('zap');
  if (m === 'fps' && FP.p) { Object.assign(FP.p.ammo, { S: 99, L: 500, R: 50 }); FP.p.hp = 100; FP.p.w = 'R'; FP.msg = 'CHEAT: ARSENAL'; FP.msgT = 2.5; }
  else if (m === 'plat' && RG.hero) { RG.hero.w = 'R'; RG.hero.ammo = 999; RG.hero.hp = 5; RG.msg = 'CHEAT: ROCKETS'; RG.msgT = 2.5; }
  else if (m === 'mmo') { MMO.lvl += 5; MMO.lvlT = 2; MMO.hp = 1; MMO.mana = 1; }
}
document.addEventListener('keydown', e => {
  if (!full || !GAMES[visMode()]) return;
  if (playOn()) { konI = e.code === KONAMI[konI] ? konI + 1 : e.code === KONAMI[0] ? 1 : 0; if (konI === KONAMI.length) { konI = 0; gameCheat(); } }
  if (playOn() && bongOn() && GSWAP[e.code]) { e.preventDefault(); e.stopPropagation(); const c = GSWAP[e.code]; if (!GK.has(c)) GKP.add(c); GK.add(c); return; }
  if (!playOn()) { if (e.key === 'Enter' || GAMEKEYS.has(e.code)) { e.preventDefault(); e.stopPropagation(); gamePlay(true); } return; }
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); gamePlay(false); return; }
  if (GAMEKEYS.has(e.code)) { e.preventDefault(); e.stopPropagation(); if (!GK.has(e.code)) GKP.add(e.code); GK.add(e.code); }
}, true);
document.addEventListener('keyup', e => { if (!playOn()) return; if (GAMEKEYS.has(e.code)) { e.preventDefault(); e.stopPropagation(); GK.delete(e.code); if (GSWAP[e.code]) GK.delete(GSWAP[e.code]); } }, true);
window.addEventListener('blur', () => { GK.clear(); });
document.addEventListener('mousemove', e => { if (full && FP.play && document.pointerLockElement) FP.look += e.movementX; });


/* ---- шутер от первого лица: открытая улица разрушенного города, бесконечный бег вперёд ---- */
// Демо плавно идёт вперёд по дороге (иногда с поворотами) и стреляет под музыку; клик по клавиатуре на столе или по экрану в полноэкранном режиме — играешь сам.
const FTS = 32, FRW = 4, FBLD = 3.2, FVIEW = 42; // текстура, половина ширины улицы, глубина ряда домов, дальность взгляда
const FP = { init: false, lvl: 1, ents: [], shots: [], fx: [], parts: [], tex: null, spr: null, z: null, rc: [], rg: null, nx: 0, bossX: 0, x0: 0, far: 0, rows: null,
  p: null, t: 0, shake: 0, flash: 0, hurt: 0, msg: '', msgT: 0, score: 0, best: 0, over: 0, play: false, ai: null, look: 0, k: 1 };
const FPW = { // оружие: перезарядка, урон, разброс, дробинки, снаряд (скорость) или мгновенный выстрел
  P: { cd: .32, dmg: 1, spr: .012, n: 1, ammo: Infinity, name: 'BLASTER' },
  S: { cd: .85, dmg: .8, spr: .09, n: 7, ammo: 16, name: 'SHOTGUN' },
  L: { cd: .1, dmg: .7, spd: 15, n: 1, ammo: 90, name: 'PLASMA' },
  R: { cd: .95, dmg: 0, spd: 9, n: 1, ammo: 8, name: 'ROCKETS', boom: 1.7 }
};
const FPE = { // враги: здоровье, скорость, высота, держит дистанцию, урон
  trooper: { hp: 3, sp: 1.3, h: .82, keep: 4, dmg: 8, cd: [1.4, 2.4], score: 100 },
  drone: { hp: 2, sp: 1.7, h: .42, keep: 3.5, dmg: 6, cd: [1.1, 1.9], score: 150, fly: .42 },
  crawler: { hp: 2, sp: 3.1, h: .38, keep: 0, dmg: 10, cd: [.7, .9], score: 120 },
  brute: { hp: 9, sp: .9, h: 1.02, keep: 5, dmg: 18, cd: [2, 2.8], score: 400 },
  boss: { hp: 60, sp: .8, h: 1.45, keep: 6, dmg: 10, cd: [1, 1.5], score: 5000, fly: .15 },
  barrel: { hp: 1, h: .55 }, crate: { hp: 1, h: .4 }, med: { hp: 1, h: .32 }
};
const FPSPR = {
  trooper0: ['.....rrrrrr.....', '....rRRRRRRr....', '....RReeeeRR....', '....rRRRRRRr....', '.....mmmmmm.....', '...MMMMMMMMMM...', '..MMmMMMMMMmMM..', '..MM.MMMMMM.MM..', '..Mm.MMyyMM.mM..', '..gg.MMMMMM.gg..', '..gg.mMMMMm.gg..', '.....dddddd.....', '.....dd..dd.....', '....dd....dd....', '....dd....dd....', '...DDD....DDD...'],
  trooper1: ['.....rrrrrr.....', '....rRRRRRRr....', '....RReeeeRR....', '....rRRRRRRr....', '.....mmmmmm.....', '...MMMMMMMMMM...', '..MMmMMMMMMmMM..', '..MM.MMMMMM.MM..', '..Mm.MMyyMM.mM..', '..gg.MMMMMM.gg..', '..gg.mMMMMm.gg..', '.....dddddd.....', '.....dd..dd.....', '.....dd..dd.....', '.....dd..dd.....', '....DDD..DDD....'],
  trooperF: ['.....rrrrrr.....', '....rRRRRRRr....', '....RReeeeRR....', '....rRRRRRRr....', '.....mmmmmm.....', '...MMMMMMMMMM...', '..MMmMMMMMMmMM..', '..MM.MMMMMM.MM..', '..Mm.MMyyMM.mM..', '.Fgg.MMMMMM.ggF.', 'FFgg.mMMMMm.ggFF', '.....dddddd.....', '.....dd..dd.....', '....dd....dd....', '....dd....dd....', '...DDD....DDD...'],
  drone0: ['................', '.....dddddd.....', '....dMMMMMMd....', '...dMMMMMMMMd...', '..dMMwwwwwwMMd..', '..dMwwEEEEwwMd..', '..dMwEEkkEEwMd..', '..dMwEEkkEEwMd..', '..dMwwEEEEwwMd..', '..dMMwwwwwwMMd..', '...dMMMMMMMMd...', '....dMMMMMMd....', '.....dddddd.....', '......d..d......', '.....F....F.....', '................'],
  drone1: ['................', '.....dddddd.....', '....dMMMMMMd....', '...dMMMMMMMMd...', '..dMMwwwwwwMMd..', '..dMwwEEEEwwMd..', '..dMwEEkkEEwMd..', '..dMwEEkkEEwMd..', '..dMwwEEEEwwMd..', '..dMMwwwwwwMMd..', '...dMMMMMMMMd...', '....dMMMMMMd....', '.....dddddd.....', '......d..d......', '......F..F......', '................'],
  crawler0: ['................', 'd..............d', '.d...MMMMMM...d.', '..d.MMMMMMMM.d..', '...MMEEMMEEMM...', '.ddMMMMMMMMMMdd.', 'd..dMMMMMMMMd..d', '..d..dddddd..d..', '.d...d....d...d.', 'd...d......d...d'],
  crawler1: ['................', '.d............d.', 'd....MMMMMM....d', '.d..MMMMMMMM..d.', '..dMMEEMMEEMMd..', '..dMMMMMMMMMMd..', '.d.dMMMMMMMMd.d.', 'd...ddddddddd..d', '...d..d..d..d...', '..d...d..d...d..'],
  barrel: ['..rrrrrr..', '.rRRRRRRr.', 'rRRRRRRRRr', 'rRRRRRRRRr', 'yKyKyKyKyK', 'KyKyKyKyKy', 'rRRRRRRRRr', 'rRRRRRRRRr', 'rRRRRRRRRr', 'yKyKyKyKyK', 'KyKyKyKyKy', 'rRRRRRRRRr', '.rRRRRRRr.', '..rrrrrr..'],
  crate: ['CCCCCCCCCCCC', 'CccccccccccC', 'Cc........cC', 'Cc........cC', 'Cc........cC', 'Cc........cC', 'Cc........cC', 'CccccccccccC', 'CCCCCCCCCCCC'],
  med: ['wwwwwwwwwwww', 'wwwwwRRwwwww', 'wwwwwRRwwwww', 'wwRRRRRRRRww', 'wwRRRRRRRRww', 'wwwwwRRwwwww', 'wwwwwRRwwwww', 'mmmmmmmmmmmm'],
  boss: ['........MMMMMMMM........', '......MMMMMMMMMMMM......', '....MMMMMMMMMMMMMMMM....', '...MMMMMMMMMMMMMMMMMM...', '..MMMddddMMMMMMddddMMM..', '..MMdEEEEdMMMMdEEEEdMM..', '.MMMdEeeEdMMMMdEeeEdMMM.', '.MMMdEEEEdMMMMdEEEEdMMM.', '.MMMMddddMMMMMMddddMMMM.', '.MMMMMMMMMMddMMMMMMMMMM.', '.MMMMMMMMMddddMMMMMMMMM.', '..MMMMMMMMMMMMMMMMMMMM..', '..MMMmMMmMMmMMmMMmMMMM..', '...MMkMMkMMkMMkMMkMMM...', '...MMwMMwMMwMMwMMwMMM...', '....MMMMMMMMMMMMMMMM....', '.....mMMMMMMMMMMMMm.....', '..ggg.mmmmmmmmmmmm.ggg..', '.ggggg............ggggg.', '.gFFFg............gFFFg.', '.ggggg............ggggg.']
};
const FPPAL = { R: '#c0392b', r: '#7a1f17', e: '#ffef5a', M: '#8d97a8', m: '#5a6272', d: '#4a5160', D: '#22262e', g: '#2b2f3a', y: '#ffd24a', K: '#151925', E: '#ff3b3b', w: '#f2f2f2', k: '#111111', C: '#8a6a2a', c: '#c9a24a', F: '#ffb02e' };
const FPPAL_BRUTE = Object.assign({}, FPPAL, { R: '#3f8a3a', r: '#1f4a1d', M: '#6f7a5a', m: '#4a523a', e: '#ff6a3a' });
const FPPAL_BOSS = Object.assign({}, FPPAL, { M: '#7a1f2b', m: '#4a1018', d: '#1b0f12', E: '#ffd24a', e: '#ffffff' });
const fpRGB = (r, g, b) => (255 << 24) | (b << 16) | (g << 8) | r;
function fpSprites() {
  if (FP.spr) return FP.spr;
  const mk = (rows, pal) => { const w = rows[0].length, h = rows.length, px = new Uint32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const ch = rows[j][i], c = ch !== '.' && pal[ch]; if (c) { const n = parseInt(c.slice(1), 16); px[j * w + i] = fpRGB(n >> 16, (n >> 8) & 255, n & 255); } }
    return { w, h, px }; };
  const S = {};
  for (const k in FPSPR) S[k] = mk(FPSPR[k], FPPAL);
  for (const k of ['trooper0', 'trooper1', 'trooperF']) S['brute' + k.slice(7)] = mk(FPSPR[k], FPPAL_BRUTE);
  S.boss = mk(FPSPR.boss, FPPAL_BOSS);
  return (FP.spr = S);
}
// текстуры 32×32 на 1 единицу высоты: 6 — бетонный фасад с окном, 7 — кирпичный фасад с окном, 8 — завал/битый бетон.
// Пиксели окна помечены альфой 253: горит окно или нет — решаем по клетке и этажу.
function fpTextures() {
  if (FP.tex) return FP.tex;
  const T = [];
  const N = (i, j, s) => hash2(i * 7 + s, j * 13 + s);
  const make = f => { const a = new Uint32Array(FTS * FTS); for (let j = 0; j < FTS; j++) for (let i = 0; i < FTS; i++) a[j * FTS + i] = f(i, j); return a; };
  const col = (r, g, b, n) => fpRGB(clamp(r * n | 0, 0, 255), clamp(g * n | 0, 0, 255), clamp(b * n | 0, 0, 255));
  T[6] = make((i, j) => { if (i >= 9 && i <= 22 && j >= 8 && j <= 22) return (253 << 24) | (i === 15 || i === 16 || j === 15 ? 1 : 0);
    if (i >= 8 && i <= 23 && j >= 7 && j <= 23) return col(74, 70, 66, 1);
    if (j === 24 && i >= 7 && i <= 24) return col(170, 164, 152, 1);
    if (j === 0 || j === 31) return col(96, 90, 84, 1);
    return col(150, 142, 130, .78 + N(i, j, 9) * .25 - (N(i >> 2, j >> 2, 10) < .14 ? .22 : 0) - (N(i, j >> 1, 14) < .04 ? .25 : 0)); });
  T[7] = make((i, j) => { if (i >= 10 && i <= 21 && j >= 8 && j <= 22) return (253 << 24) | (i === 15 || i === 16 ? 1 : 0);
    if (j === 23 && i >= 9 && i <= 22) return col(150, 140, 126, 1);
    if (i >= 9 && i <= 22 && j >= 6 && j <= 7) return col(96, 52, 40, 1);
    const row = j >> 2, off = row % 2 ? 4 : 0, mortar = j % 4 === 3 || (i + off) % 8 === 7;
    return mortar ? col(86, 78, 70, .9 + N(i, j, 3) * .15) : col(128, 60, 46, .78 + N(i, j, 1) * .3 - N((i + off) >> 3, row, 2) * .18); });
  T[8] = make((i, j) => { if (N(i, j, 13) < .03) return col(140, 72, 40, 1);
    const crack = N(i >> 1, j, 16) < .06 || N(i, j >> 1, 17) < .05; return crack ? col(40, 38, 36, 1) : col(112, 106, 98, .55 + N(i, j, 15) * .45 + (N(i >> 3, j >> 3, 18) - .5) * .3); });
  return (FP.tex = T);
}
// дорога: центр в узлах x = 0,1,2…; прямые участки и плавные S-повороты, строится по мере бега
function fpRoadAt(i) {
  const R = FP.rc; if (i < 0) i = 0;
  while (R.length <= i) {
    const g = FP.rg;
    if (g.left <= 0) {
      g.from = g.to;
      if (g.turn) { g.turn = false; g.n = g.left = 22 + (Math.random() * 36 | 0); }
      else { g.turn = true; g.n = g.left = 12 + (Math.random() * 8 | 0); let d = (Math.random() < .5 ? -1 : 1) * (3 + Math.random() * 4); if (Math.abs(g.from + d) > 12) d = -d; g.to = g.from + d; }
    }
    const t = 1 - g.left / g.n; R.push(g.turn ? g.from + (g.to - g.from) * (.5 - .5 * Math.cos(t * Math.PI)) : g.from); g.left--;
  }
  return R[i];
}
const fpC = x => { const i = Math.floor(x), f = x - i; const a = fpRoadAt(i); return a + (fpRoadAt(i + 1) - a) * f; };
let fpTx = 6, fpTint = 0, fpBr = false; // текстура, оттенок и «разрушенность» последней спрошенной клетки
function fpCell(ix, iy) { // высота блока в клетке (0 — пусто)
  const c = fpC(ix + .5), o = iy + .5 - c, d = Math.abs(o);
  if (d < FRW) { if (ix > 14 && d < FRW - 1 && hash2(ix * 5 + 3, iy * 7 + 11) < .012) { fpTx = 8; fpTint = ix; fpBr = true; return .35; } return 0; }
  if (d > FRW + FBLD) return 0;
  const side = o > 0 ? 1 : 0, b = Math.floor(ix / 6), id = b * 2 + side, hb = hash2(id, 41 + side);
  if (hb < .12) return 0; // переулок — видно небо и дальние руины
  fpTint = id;
  if (hb < .3) { fpTx = 8; fpBr = true; return .45 + hash2(ix, iy * 3) * .5; } // на месте дома груда обломков
  fpTx = hb > .66 ? 7 : 6; fpBr = hash2(id, 9) < .6;
  const top = 1.6 + hb * 3.4;
  return fpBr ? Math.max(.7, top - hash2(ix * 3, iy) * 1.9 - (ix % 6 === 2 ? 1.3 : 0)) : top;
}
const fpWall = (x, y) => fpCell(Math.floor(x), Math.floor(y));
const fpSolid = (x, y) => fpWall(x, y) >= .6; // закрывает обзор и выстрелы
function fpReset(play) {
  FP.play = !!play; FP.score = 0; FP.over = 0; FP.hurt = 0; FP.flash = 0; FP.shake = 0;
  FP.rc = []; FP.rg = { left: 0, to: 0, turn: true, n: 1, from: 0 }; FP.ents = []; FP.shots = []; FP.fx = []; FP.parts = [];
  FP.x0 = 2; FP.far = 2; FP.nx = 14; FP.bossX = 150; FP.lvl = 1;
  FP.p = { x: 2, y: fpC(2), a: 0, hp: 100, w: 'P', ammo: { P: Infinity, S: 0, L: 0, R: 0 }, cd: 0, rec: 0, bob: 0, spd: 0, mz: 0 };
  FP.ai = { lat: 0, latGoal: 0, latT: 2, v: 2.4, tgt: null, tgtT: 0, tgtHp: 0 };
  FP.msg = 'RUN!'; FP.msgT = 1.5; FP.init = true;
}
function fpAdd(type, x, y, extra) { FP.ents.push(Object.assign({ type, x, y, hp: FPE[type].hp, t: rnd(0, 3), cd: rnd(1, 2), hit: 0, awake: false, st: 0 }, extra || {})); }
function fpSpawn() { // группы врагов и предметов впереди, босс примерно каждые 200 м
  while (FP.nx < FP.far + 30) {
    const x = FP.nx, lvl = FP.lvl = 1 + Math.floor((x - FP.x0) / 160);
    const spot = (dx) => { for (let k = 0; k < 12; k++) { const px = x + (dx == null ? rnd(0, 5) : dx), py = fpC(px) + rnd(-(FRW - 1), FRW - 1); if (!fpWall(px, py)) return [px, py]; } return [x, fpC(x)]; };
    if (x >= FP.bossX) {
      const hp = 30 + lvl * 8; fpAdd('boss', x + 4, fpC(x + 4), { hp, max: hp, ax: x + 4 }); fpAdd('crate', ...spot(0), { w: 'R' });
      for (let k = 0; k < 2; k++) fpAdd('trooper', ...spot());
      FP.bossX = Infinity; FP.nx += 16; continue;
    }
    const n = clamp(1 + (Math.random() * 2.4 | 0) + ((lvl - 1) >> 1), 1, 5);
    for (let k = 0; k < n; k++) { const q = Math.random(), type = q < .38 ? 'trooper' : q < .62 ? 'drone' : q < .85 || lvl < 2 ? 'crawler' : 'brute'; fpAdd(type, ...spot()); }
    if (Math.random() < .4) fpAdd('barrel', ...spot());
    if (Math.random() < .2) fpAdd('crate', ...spot(), { w: 'SLR'[Math.random() * 3 | 0] });
    if (Math.random() < .14) fpAdd('med', ...spot());
    FP.nx += rnd(7, 12) * (lvl > 3 ? .85 : 1);
  }
}
function fpLos(ax, ay, bx, by) { const d = Math.hypot(bx - ax, by - ay), n = Math.ceil(d / .25); for (let i = 1; i < n; i++) { const t = i / n; if (fpSolid(ax + (bx - ax) * t, ay + (by - ay) * t)) return false; } return true; }
function fpCast(px, py, ang) { // расстояние до стены по лучу (для выстрелов)
  const dx = Math.cos(ang), dy = Math.sin(ang); let mx = Math.floor(px), my = Math.floor(py);
  const ddx = Math.abs(1 / (dx || 1e-9)), ddy = Math.abs(1 / (dy || 1e-9)), sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
  let sdx = (dx < 0 ? px - mx : mx + 1 - px) * ddx, sdy = (dy < 0 ? py - my : my + 1 - py) * ddy, side = 0;
  for (let i = 0; i < 64; i++) { if (sdx < sdy) { sdx += ddx; mx += sx; side = 0; } else { sdy += ddy; my += sy; side = 1; } if (fpCell(mx, my) >= .6) break; }
  return Math.min(FVIEW, side ? sdy - ddy : sdx - ddx);
}
function fpMove(o, dx, dy, r) { // движение со скольжением вдоль стен
  if (!fpWall(o.x + dx + Math.sign(dx) * r, o.y) && !fpWall(o.x + dx + Math.sign(dx) * r, o.y + r * .7) && !fpWall(o.x + dx + Math.sign(dx) * r, o.y - r * .7)) o.x += dx;
  if (!fpWall(o.x, o.y + dy + Math.sign(dy) * r) && !fpWall(o.x + r * .7, o.y + dy + Math.sign(dy) * r) && !fpWall(o.x - r * .7, o.y + dy + Math.sign(dy) * r)) o.y += dy;
}
function fpBoom(x, y, k, z) { // взрыв без тряски камеры: только вспышка и обломки
  FP.fx.push({ x, y, z: z == null ? .35 : z, t: 0, k, life: .5 + k * .12 });
  const P = FP.p, d = Math.hypot(P.x - x, P.y - y);
  FP.flash = Math.min(.8, FP.flash + clamp(.4 - d * .04, .03, .4) * k);
  const n = Math.round((lowfx() ? 8 : 18) * k);
  for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(1, 4) * k;
    FP.parts.push({ x, y, z: z == null ? .3 : z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(1.5, 4), t: 0, life: rnd(.6, 1.2), c: [0xff2ab0ff, 0xff2a5aff, 0xffa0f3ff, 0xff8a7f7a, 0xff483f3b][i % 5], s: i % 3 ? 1 : 2, g: 1 }); }
  const R = 1.1 + k * .6;
  for (const e of FP.ents) { if (e.hp <= 0 || !(FPE[e.type].sp !== undefined || e.type === 'barrel')) continue; const de = Math.hypot(e.x - x, e.y - y); if (de < R) fpHurt(e, k * 3 * (1 - de / R * .5), true); }
  if (d < R) fpPlayerHit(Math.round(20 * k * (1 - d / R * .6)));
  if (FP.parts.length > 320) FP.parts.splice(0, FP.parts.length - 320);
}
function fpHurt(e, dmg, blast) {
  if (e.hp <= 0) return;
  e.hp -= dmg; e.hit = 1; e.awake = true;
  if (e.hp > 0) return;
  if (e.type === 'barrel') { e.dead = true; FP.score += 50; fpBoom(e.x, e.y, 1.6, .3); return; }
  if (e.type === 'boss') { e.dying = 2; FP.score += FPE.boss.score; FP.msg = 'BOSS DOWN!'; FP.msgT = 2.5; return; }
  e.dead = true; FP.score += FPE[e.type].score;
  fpBoom(e.x, e.y, e.type === 'brute' ? 1.4 : .9, (FPE[e.type].fly || 0) + FPE[e.type].h * .5);
  const col = e.type === 'brute' ? 0xff3a8a3f : e.type === 'drone' ? 0xffa8978d : 0xff2b39c0;
  for (let i = 0; i < 8; i++) FP.parts.push({ x: e.x, y: e.y, z: .4, vx: rnd(-2.5, 2.5), vy: rnd(-2.5, 2.5), vz: rnd(2, 4), t: 0, life: 1.5, c: col, s: 2, g: 1, bounce: 1 });
  if (!blast && Math.random() < .1) FP.ents.push({ type: Math.random() < .5 ? 'med' : 'crate', w: 'SLR'[Math.random() * 3 | 0], x: e.x, y: e.y, hp: 1, t: 0, hit: 0 });
}
function fpPlayerHit(dmg) {
  if (FP.over || dmg <= 0) return;
  const P = FP.p; FP.hurt = Math.min(1, FP.hurt + .5);
  P.hp = Math.max(FP.play ? 0 : 25, P.hp - (FP.play ? dmg : dmg * .4)); // в демо не умирает и получает меньше
  if (FP.play && P.hp <= 0) { FP.over = 3; FP.msg = 'YOU DIED'; FP.msgT = 3; FP.best = Math.max(FP.best, FP.score); }
}
function fpFire() {
  const P = FP.p, W = FPW[P.w];
  P.cd = W.cd; P.rec = 1; P.mz = 1; FP.flash = Math.max(FP.flash, .12);
  if (P.ammo[P.w] !== Infinity) { P.ammo[P.w]--; }
  if (W.spd) { FP.shots.push({ x: P.x + Math.cos(P.a) * .3, y: P.y + Math.sin(P.a) * .3, z: .42, vx: Math.cos(P.a) * W.spd, vy: Math.sin(P.a) * W.spd, t: 0, own: 1, w: P.w }); }
  else for (let n = 0; n < W.n; n++) { // мгновенный выстрел: ищем ближайшую цель на луче
    const ang = P.a + (n ? rnd(-W.spr, W.spr) : rnd(-W.spr, W.spr) * .3), wd = fpCast(P.x, P.y, ang);
    let best = null, bd = wd;
    for (const e of FP.ents) { if (e.hp <= 0 || e.type === 'crate' || e.type === 'med') continue; const dx = e.x - P.x, dy = e.y - P.y, d = Math.hypot(dx, dy); if (d > bd) continue;
      let da = Math.atan2(dy, dx) - ang; da = Math.atan2(Math.sin(da), Math.cos(da)); const half = Math.atan2(e.type === 'boss' ? .6 : .26, d); if (Math.abs(da) < half) { best = e; bd = d; } }
    const hx = P.x + Math.cos(ang) * (bd - .05), hy = P.y + Math.sin(ang) * (bd - .05);
    if (best) { fpHurt(best, W.dmg, false); for (let i = 0; i < 3; i++) FP.parts.push({ x: hx, y: hy, z: .45, vx: rnd(-1, 1), vy: rnd(-1, 1), vz: rnd(.5, 2), t: 0, life: .35, c: 0xffd0f0ff, s: 1, g: 1 }); }
    else if (bd < FVIEW - 1) FP.parts.push({ x: hx, y: hy, z: .45 + rnd(-.1, .1), vx: 0, vy: 0, vz: .3, t: 0, life: .25, c: 0xff80e0ff, s: 1, g: 0 });
  }
  if (P.w !== 'P' && P.ammo[P.w] <= 0) fpBestWeapon();
}
function fpBestWeapon() { const P = FP.p; for (const w of ['R', 'L', 'S']) if (P.ammo[w] > 0 && !(w === 'R' && !FP.play && !FP.ents.some(e => e.type === 'boss' && e.hp > 0 && Math.hypot(e.x - P.x, e.y - P.y) < 12))) { P.w = w; return; } P.w = P.ammo.S > 0 ? 'S' : 'P'; }
const fpAng = a => Math.atan2(Math.sin(a), Math.cos(a));
function fpStep(dt) {
  if (!FP.init) fpReset(false);
  const P = FP.p, S = FP.ai; FP.t += dt;
  FP.shake = 0; FP.flash = Math.max(0, FP.flash - dt * 4); FP.hurt = Math.max(0, FP.hurt - dt * 1.5); FP.msgT = Math.max(0, FP.msgT - dt);
  P.rec = Math.max(0, P.rec - dt * 6); P.mz = Math.max(0, P.mz - dt * 12); P.cd -= dt;
  if (FP.over) { FP.over -= dt; if (FP.over <= 0) fpReset(FP.play); fpStepFx(dt); return; }
  if (!FP.play) P.hp = Math.min(100, P.hp + dt * 4);
  fpSpawn();
  // --- управление ---
  let fire = false, mvx = 0, mvy = 0;
  if (FP.play) {
    const k = c => GK.has(c);
    const fwd = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
    const str = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0);
    const turn = (k('ArrowRight') || k('KeyE') ? 1 : 0) - (k('ArrowLeft') || k('KeyQ') ? 1 : 0);
    fire = k('Space') || k('KeyX') || k('KeyJ') || k('ControlLeft') || k('ControlRight') || GK.has('Mouse0');
    P.a += turn * 2.4 * dt + FP.look * .0032; FP.look = 0;
    for (const [c, w] of [['Digit1', 'P'], ['Digit2', 'S'], ['Digit3', 'L'], ['Digit4', 'R']]) if (GKP.has(c) && P.ammo[w] > 0) P.w = w;
    const ca = Math.cos(P.a), sa = Math.sin(P.a), sp = 3.2 * dt;
    mvx = (ca * fwd - sa * str) * sp; mvy = (sa * fwd + ca * str) * sp;
  } else {
    // демо: всегда идём вперёд по дороге, взгляд плавно поворачивается к врагу впереди
    S.latT -= dt; if (S.latT <= 0) { S.latT = rnd(2.5, 5); S.latGoal = rnd(-1.4, 1.4); }
    for (const e of FP.ents) if ((e.type === 'crate' || (e.type === 'med' && P.hp < 85)) && e.hp > 0 && e.x - P.x > 1 && e.x - P.x < 8) { S.latGoal = clamp(e.y - fpC(e.x), -(FRW - .6), FRW - .6); break; }
    // объезд завалов: выбираем ближайшую свободную полосу на 4 клетки вперёд; застряли — на самую дальнюю свободную
    const free = l => { for (let d = 0; d <= 4.5; d += .4) { const yy = fpC(P.x + d) + l; if (fpWall(P.x + d, yy) || fpWall(P.x + d, yy - .38) || fpWall(P.x + d, yy + .38)) return false; } return true; };
    const pick = avoid => { let best = null; for (const l of [-2.6, -1.3, 0, 1.3, 2.6]) if (l !== avoid && free(l) && (best === null || Math.abs(l - S.lat) < Math.abs(best - S.lat))) best = l; if (best !== null) S.latGoal = best; };
    S.stT = (S.stT || 0) + dt; if (S.stT > .7) { if (P.x - (S.stX || 0) < .35 && !S.stuck) { S.stuck = 1.5; pick(Math.round(S.latGoal / 1.3) * 1.3); } S.stT = 0; S.stX = P.x; }
    S.stuck = Math.max(0, (S.stuck || 0) - dt);
    if (!S.stuck && !free(S.latGoal)) pick(null);
    S.lat += clamp(S.latGoal - S.lat, -dt * 1.7, dt * 1.7);
    const la = 6, mvA = Math.atan2(fpC(P.x + 2.5) + S.lat - P.y, 2.5), roadA = Math.atan2(fpC(P.x + la) + S.lat - P.y, la);
    const bossNear = FP.ents.some(e => e.type === 'boss' && e.hp > 0 && e.x - P.x < 10);
    S.v += ((bossNear ? 1.6 : 2.3 + (A.playing ? A.level * .8 : 0)) - S.v) * Math.min(1, dt * 1.5);
    mvx = Math.cos(mvA) * S.v * dt; mvy = Math.sin(mvA) * S.v * dt;
    let tgt = null, td = 14;
    for (const e of FP.ents) { if (e.hp <= 0 || e.dying || e.type === 'crate' || e.type === 'med' || (e.ign || 0) > FP.t) continue;
      const d = Math.hypot(e.x - P.x, e.y - P.y); if (d > td || e.x - P.x < .8 || Math.abs(fpAng(Math.atan2(e.y - P.y, e.x - P.x) - roadA)) > 1.1 || !fpLos(P.x, P.y, e.x, e.y)) continue;
      if (e.type === 'barrel') { if (d > 2.5 && FP.ents.some(o => o.hp > 0 && FPE[o.type].sp && Math.hypot(o.x - e.x, o.y - e.y) < 1.7)) { tgt = e; td = d - 3; } continue; }
      tgt = e; td = d; }
    let want = roadA;
    if (tgt) {
      want = Math.atan2(tgt.y - P.y, tgt.x - P.x);
      const tol = Math.min(P.w === 'S' ? .1 : .05, Math.atan2(tgt.type === 'boss' ? .5 : .2, td)); fire = Math.abs(fpAng(want - P.a)) < tol;
      if (tgt !== S.tgt) { S.tgt = tgt; S.tgtT = FP.t; S.tgtHp = tgt.hp; } else if (tgt.hp < S.tgtHp) { S.tgtHp = tgt.hp; S.tgtT = FP.t; } else if (FP.t - S.tgtT > 4) { tgt.ign = FP.t + 6; S.tgt = null; }
      fpBestWeapon();
    }
    P.a += clamp(fpAng(want - P.a) * 4, -1.8, 1.8) * dt; // плавный поворот без рывков
  }
  const ox = P.x, oy = P.y; fpMove(P, mvx, mvy, .22);
  const c0 = fpC(P.x); P.y = clamp(P.y, c0 - FRW + .35, c0 + FRW - .35); // по улице, в дома не заходим
  P.spd = Math.hypot(P.x - ox, P.y - oy) / Math.max(dt, 1e-4); P.bob += P.spd * dt * 2.4;
  FP.far = Math.max(FP.far, P.x);
  if (fire && P.cd <= 0) fpFire();
  // --- предметы и враги ---
  for (const e of FP.ents) {
    e.t += dt; e.hit = Math.max(0, e.hit - dt * 6);
    if (e.dying) { e.dying -= dt; if (Math.random() < dt * 10) fpBoom(e.x + rnd(-.5, .5), e.y + rnd(-.5, .5), rnd(.7, 1.2), rnd(.2, 1.2));
      if (e.dying <= 0) { e.dying = 0; e.dead = true; fpBoom(e.x, e.y, 2.4, .6); FP.msg = 'BOSS DOWN!'; FP.msgT = 2; FP.bossX = FP.far + rnd(170, 230); } continue; }
    if (e.hp <= 0) continue;
    if (e.x < FP.far - 12 && e.type !== 'boss') { e.dead = true; continue; } // остались позади
    const d = Math.hypot(e.x - P.x, e.y - P.y);
    if (e.type === 'crate' || e.type === 'med') { if (d < .55) { e.hp = 0; e.dead = true;
      if (e.type === 'med') { P.hp = Math.min(100, P.hp + 30); FP.msg = '+30 HP'; } else { P.ammo[e.w] += FPW[e.w].ammo; P.w = e.w; if (!FP.play) fpBestWeapon(); FP.msg = FPW[e.w].name + '!'; }
      FP.msgT = 1.2; FP.score += 100; } continue; }
    if (e.type === 'barrel') continue;
    const E = FPE[e.type];
    if (!e.awake && d < 14 && (e.t % .5 < dt) && fpLos(e.x, e.y, P.x, P.y)) e.awake = true;
    if (!e.awake) continue;
    const see = d < 18 && fpLos(e.x, e.y, P.x, P.y);
    const ang = Math.atan2(P.y - e.y, P.x - e.x);
    if (e.type === 'boss') { // босс пятится перед героем и не даёт пройти, пока жив
      const tx = Math.max(e.ax, P.x + 7.5); e.x += clamp(tx - e.x, -3 * dt, 3 * dt); e.y = fpC(e.x) + Math.sin(e.t * .7) * 2;
    } else if (see) {
      const keep = E.keep, mv = d > keep + .5 ? 1 : d < keep - .5 ? -.6 : 0, side = Math.sin(e.t * 1.3 + e.x) * .5;
      const s = E.sp * dt; fpMove(e, (Math.cos(ang) * mv - Math.sin(ang) * side) * s, (Math.sin(ang) * mv + Math.cos(ang) * side) * s, .25);
      const ce = fpC(e.x); e.y = clamp(e.y, ce - FRW + .3, ce + FRW - .3);
    }
    for (const o of FP.ents) if (o !== e && o.hp > 0 && FPE[o.type].sp) { const dx = e.x - o.x, dy = e.y - o.y, dd = Math.hypot(dx, dy); if (dd < .5 && dd > 0) fpMove(e, dx / dd * .02, dy / dd * .02, .25); }
    e.cd -= dt;
    if (e.cd <= 0 && see) {
      e.cd = rnd(...E.cd); e.st = .25;
      const z = (E.fly || 0) + E.h * .6;
      if (e.type === 'crawler') { if (d < .7) fpPlayerHit(E.dmg); else e.cd = .2; }
      else if (e.type === 'boss') { e.salvo = (e.salvo || 0) + 1; const n = e.salvo % 4 === 0 ? 1 : 5;
        for (let i = 0; i < n; i++) { const a = ang + (i - (n - 1) / 2) * .16; FP.shots.push({ x: e.x, y: e.y, z: .6, vx: Math.cos(a) * (n === 1 ? 5 : 4.5), vy: Math.sin(a) * (n === 1 ? 5 : 4.5), t: 0, own: 0, dmg: n === 1 ? 0 : E.dmg, rocket: n === 1, big: 1 }); }
        if (!e.summon && e.hp < e.max * .5) { e.summon = 1; for (let i = 0; i < 3; i++) FP.ents.push({ type: 'crawler', x: e.x + rnd(-1, 1), y: e.y + rnd(-1, 1), hp: 2, t: 0, cd: 1, hit: 0, awake: true, st: 0 }); } }
      else FP.shots.push({ x: e.x, y: e.y, z, vx: Math.cos(ang) * (e.type === 'brute' ? 5 : 6.5), vy: Math.sin(ang) * (e.type === 'brute' ? 5 : 6.5), t: 0, own: 0, dmg: e.type === 'brute' ? 0 : E.dmg, rocket: e.type === 'brute' });
    }
    e.st = Math.max(0, e.st - dt);
  }
  FP.ents = FP.ents.filter(e => !e.dead);
  // --- снаряды ---
  for (let i = FP.shots.length - 1; i >= 0; i--) {
    const s = FP.shots[i]; s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; let gone = s.t > 4;
    if (s.w === 'R' || s.rocket) { if (!lowfx() && Math.random() < .7) FP.parts.push({ x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: .3, t: 0, life: .6, c: 0, smoke: 1, s: 2 }); }
    if (!gone && fpWall(s.x, s.y) > s.z) { gone = true; if (s.w === 'R' || s.rocket) fpBoom(s.x - s.vx * dt, s.y - s.vy * dt, s.rocket ? 1.1 : 1.5, s.z); else FP.parts.push({ x: s.x - s.vx * dt, y: s.y - s.vy * dt, z: s.z, vx: 0, vy: 0, vz: .5, t: 0, life: .25, c: s.own ? 0xffffe060 : 0xff3a6aff, s: 2, g: 0 }); }
    if (!gone && s.own) for (const e of FP.ents) { if (e.hp <= 0 || e.type === 'crate' || e.type === 'med') continue; if (Math.hypot(e.x - s.x, e.y - s.y) < (e.type === 'boss' ? .7 : .35)) { if (s.w === 'R') fpBoom(s.x, s.y, 1.5, s.z); else fpHurt(e, FPW.L.dmg, false); gone = true; break; } }
    if (!gone && !s.own && Math.hypot(P.x - s.x, P.y - s.y) < .3) { gone = true; if (s.rocket) fpBoom(s.x, s.y, 1.1, s.z); else fpPlayerHit(s.dmg); }
    if (gone) FP.shots.splice(i, 1);
  }
  fpStepFx(dt);
}
function fpStepFx(dt) {
  for (let i = FP.fx.length - 1; i >= 0; i--) { FP.fx[i].t += dt; if (FP.fx[i].t > FP.fx[i].life) FP.fx.splice(i, 1); }
  for (let i = FP.parts.length - 1; i >= 0; i--) { const p = FP.parts[i]; p.t += dt; if (p.t > p.life) { FP.parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.g) p.vz -= 9 * dt;
    if (p.z < 0) { p.z = 0; if (p.bounce) { p.vz *= -.35; p.vx *= .5; p.vy *= .5; } else { p.vz = 0; p.vx *= .8; p.vy *= .8; } }
    if (fpWall(p.x, p.y) > p.z) { p.vx = -p.vx * .3; p.vy = -p.vy * .3; p.x += p.vx * dt * 2; p.y += p.vy * dt * 2; } }
}
const FPHAZE = [104, 68, 84], FPSUN = .1; // цвет дымки у горизонта, направление на закатное солнце
function fpRows(H, hor) { // для каждой строки: расстояние до пола, доля дымки, цвет неба
  if (FP.rows && FP.rows.H === H) return FP.rows;
  const d = new Float32Array(H), f = new Float32Array(H), sky = new Uint32Array(H);
  for (let y = 0; y < H; y++) {
    if (y > hor) { d[y] = (H * .5) / (y - hor + .5); f[y] = Math.min(.92, 1 - Math.exp(-d[y] * .045)); }
    else { const t = y / hor, top = [26, 22, 52], mid = [96, 52, 96], low = [236, 128, 76];
      const c = t < .6 ? top.map((v, i) => v + (mid[i] - v) * (t / .6)) : mid.map((v, i) => v + (low[i] - v) * ((t - .6) / .4)); sky[y] = fpRGB(c[0] | 0, c[1] | 0, c[2] | 0); }
  }
  return (FP.rows = { H, d, f, sky });
}
function fpDraw(W, H) {
  const B = gbuf(W, H), x = B.x, T = fpTextures(), S = fpSprites(), P = FP.p;
  if (!B.u32 || B.u32.buffer !== B.img.data.buffer) B.u32 = new Uint32Array(B.img.data.buffer);
  const buf = B.u32; if (!FP.z || FP.z.length !== W) FP.z = new Float32Array(W);
  const zb = FP.z, k = Math.max(1, Math.round(W / 160)); FP.k = k;
  const beat = A.playing ? Math.max(0, 1 - (performance.now() - A.lastBeat) / 300) : 0;
  const lit = 1 + FP.flash * .4 + beat * .06, hor = H >> 1, R = fpRows(H, hor);
  const [hr, hg, hb] = FPHAZE;
  const dx = Math.cos(P.a), dy = Math.sin(P.a), pl = .66, plx = -dy * pl, ply = dx * pl, pxr = W / 1.15;
  const sunY = hor - H * .2, sunR = H * .075, winB = 1 + beat * .15;
  for (let sx = 0; sx < W; sx++) {
    const cam = 2 * sx / W - 1, rx = dx + plx * cam, ry = dy + ply * cam, th = Math.atan2(ry, rx);
    // небо: закат, дальние руины с огоньками окон, дым над развалинами
    const i1 = Math.floor(th * 16), f1 = th * 16 - i1, h1 = hash2(i1, 3);
    const hn = (h1 < .18 ? .02 : .05 + h1 * .14 - (hash2(i1, 8) < .45 ? f1 * .07 : 0)) * H;
    const i2 = Math.floor(th * 42), h2 = hash2(i2, 5), hf = (h2 < .15 ? .035 : .08 + h2 * .19) * H;
    const is = Math.floor(th * 5), fs5 = th * 5 - is, smoke = hash2(is, 12) < .3, sdx = (fpAng(th - FPSUN)) * pxr;
    for (let y = 0; y <= hor; y++) {
      const up = hor - y; let c;
      if (up < hn) { const wx = Math.floor(th * 420), wy = Math.floor(up / (2 * k)); c = !(wx & 1) && !(wy & 1) && hash2(wx, wy) < .07 ? 0xff4aa8f0 : 0xff2a2026; }
      else if (up < hf) { const wx = Math.floor(th * 700), wy = Math.floor(up / (2 * k)); c = !(wx & 1) && !(wy & 1) && hash2(wx, wy + 99) < .04 ? 0xff5a90c8 : 0xff4a3646; }
      else {
        c = R.sky[y]; const r0 = Math.hypot(sdx, y - sunY);
        if (r0 < sunR) c = 0xff9ce6ff;
        else if (r0 < sunR * 5) { const g = (1 - r0 / (sunR * 5)) ** 2 * (.7 + beat * .2); c = fpRGB(Math.min(255, (c & 255) + 120 * g) | 0, Math.min(255, ((c >> 8) & 255) + 90 * g) | 0, Math.min(255, ((c >> 16) & 255) + 40 * g) | 0); }
        if (smoke) { const sm = up / H, cx = .5 + Math.sin(sm * 6 + FP.t * .3 + is) * .06, w = .05 + sm * .7;
          if (sm < .48 && Math.abs(fs5 - cx) < w) { const a = (1 - sm / .48) * .5 * (1 - Math.abs(fs5 - cx) / w); c = fpRGB(((c & 255) * (1 - a) + 58 * a) | 0, (((c >> 8) & 255) * (1 - a) + 52 * a) | 0, (((c >> 16) & 255) * (1 - a) + 56 * a) | 0); } }
      }
      buf[y * W + sx] = c;
    }
    // земля: асфальт с разметкой, тротуары, щебень у домов; вдали — дымка
    for (let y = hor + 1; y < H; y++) {
      const rd = R.d[y], fx = P.x + rx * rd, fy = P.y + ry * rd, o = fy - fpC(fx), d = Math.abs(o);
      let r, g, b;
      if (d < FRW - 1.1) { const n = hash2(Math.floor(fx * 6), Math.floor(fy * 6)) * 14 + (hash2(Math.floor(fx * 1.5), Math.floor(fy * 1.5)) < .05 ? -18 : 0);
        if (d < .07 && ((fx % 3) + 3) % 3 < 1.7) { r = 205; g = 172; b = 64; }
        else if (d > FRW - 1.32) { r = 186; g = 182; b = 170; }
        else { r = g = 62 + n; b = 66 + n; } }
      else if (d < FRW) { const tl = ((fx * 2) % 1 + 1) % 1 < .06 || ((fy * 2) % 1 + 1) % 1 < .06; r = tl ? 84 : 120; g = tl ? 80 : 114; b = tl ? 76 : 106; }
      else { const n = hash2(Math.floor(fx * 4), Math.floor(fy * 4)) * 26; r = 80 + n; g = 70 + n; b = 60 + n; }
      const f = R.f[y], s = lit * (1 - f);
      buf[y * W + sx] = fpRGB(Math.min(255, r * s + hr * f) | 0, Math.min(255, g * s + hg * f) | 0, Math.min(255, b * s + hb * f) | 0);
    }
    // дома и завалы: шагаем по клеткам и рисуем грани снизу вверх, ближние заслоняют дальние
    let mx = Math.floor(P.x), my = Math.floor(P.y);
    const ddx = Math.abs(1 / (rx || 1e-9)), ddy = Math.abs(1 / (ry || 1e-9)), stx = rx < 0 ? -1 : 1, sty = ry < 0 ? -1 : 1;
    let sdx2 = (rx < 0 ? P.x - mx : mx + 1 - P.x) * ddx, sdy2 = (ry < 0 ? P.y - my : my + 1 - P.y) * ddy, side = 0, clip = H;
    zb[sx] = FVIEW;
    for (let i = 0; i < 120 && clip > 0; i++) {
      if (sdx2 < sdy2) { sdx2 += ddx; mx += stx; side = 0; } else { sdy2 += ddy; my += sty; side = 1; }
      const dist = Math.max(.05, side ? sdy2 - ddy : sdx2 - ddx); if (dist > FVIEW) break;
      let h = fpCell(mx, my); if (!h) continue;
      const tex = T[fpTx], tint = fpTint;
      let wx = side ? P.x + dist * rx : P.y + dist * ry; wx -= Math.floor(wx);
      let tx = (wx * FTS) | 0; if ((side === 0 && rx > 0) || (side === 1 && ry < 0)) tx = FTS - 1 - tx;
      if (fpBr && h > .6) h -= hash2(Math.floor(wx * 5) + mx * 13, my * 7 + side) * .35; // рваный верх у разрушенных
      if (h >= .6 && zb[sx] === FVIEW) zb[sx] = dist;
      const sc = H / dist, yt = hor + sc * (.5 - h), yb = hor + sc * .5;
      const a = Math.max(0, Math.ceil(yt)), b = Math.min(clip, Math.ceil(yb));
      if (b > a) {
        const ht = hash2(tint, 1), br = (.8 + hash2(tint, 2) * .35) * (side ? .74 : 1) * lit, f = Math.min(.9, 1 - Math.exp(-dist * .045)), s = 1 - f;
        const mr = br * (.9 + ht * .22) * s, mg = br * s, mb = br * (1.1 - ht * .22) * s, ar = hr * f, ag = hg * f, ab = hb * f;
        let z = .5 - (a - hor) / sc; const dz = 1 / sc;
        for (let y = a; y < b; y++, z -= dz) {
          const fl = Math.floor(z), c = tex[((((1 - (z - fl)) * FTS) | 0) & 31) * FTS + tx];
          let r, g, bb;
          if ((c >>> 24) === 253) {
            if (c & 1) { r = 46; g = 42; bb = 40; }
            else { const q = hash2(mx * 7 + my * 3 + (tx > 15 ? 1 : 0), fl * 11 + tint); // горит, тёмное, выбитое
              if (q < .16) { buf[y * W + sx] = fpRGB(Math.min(255, 255 * winB * s + ar) | 0, Math.min(255, 196 * winB * s + ag) | 0, Math.min(255, 104 * s + ab) | 0); continue; }
              if (q < .45) { r = g = bb = 12; } else { r = 38; g = 48; bb = 66; } }
          } else { r = c & 255; g = (c >> 8) & 255; bb = (c >> 16) & 255; }
          buf[y * W + sx] = fpRGB(Math.min(255, r * mr + ar) | 0, Math.min(255, g * mg + ag) | 0, Math.min(255, bb * mb + ab) | 0);
        }
      }
      clip = Math.min(clip, Math.max(0, Math.ceil(yt)));
      if (h < .5) { // крыша невысокого завала видна сверху
        const d2 = Math.min(sdx2, sdy2), rt = Math.max(0, Math.ceil(hor + (H / d2) * (.5 - h))), f = Math.min(.9, 1 - Math.exp(-d2 * .045));
        const col = fpRGB((96 * lit * (1 - f) + hr * f) | 0, (90 * lit * (1 - f) + hg * f) | 0, (84 * lit * (1 - f) + hb * f) | 0);
        for (let y = rt; y < clip; y++) buf[y * W + sx] = col;
        clip = Math.min(clip, rt);
      }
    }
  }
  // спрайты: враги, бочки, ящики, снаряды, взрывы, частицы — от дальних к ближним
  const inv = 1 / (plx * dy - dx * ply);
  const proj = (wx, wy) => { const rx = wx - P.x, ry = wy - P.y, tX = inv * (dy * rx - dx * ry), tY = inv * (-ply * rx + plx * ry); return [tX, tY, (W / 2) * (1 + tX / tY)]; };
  const list = [];
  for (const e of FP.ents) { if (e.hp <= 0 && !e.dying) continue; const p = proj(e.x, e.y); if (p[1] > .15 && p[1] < FVIEW) list.push([p[1], 0, e, p]); }
  for (const s of FP.shots) { const p = proj(s.x, s.y); if (p[1] > .1) list.push([p[1], 1, s, p]); }
  for (const f of FP.fx) { const p = proj(f.x, f.y); if (p[1] > .1) list.push([p[1], 2, f, p]); }
  list.sort((a, b) => b[0] - a[0]);
  const blit = (sp, cx, d, hW, z, white, flip) => { // спрайт стоит на земле (z — подъём), высота hW в долях этажа
    const sh = H / d * hW, sw = sh * sp.w / sp.h, top = hor + (H / d) * (.5 - z) - sh, x0 = Math.round(cx - sw / 2), x1 = Math.round(cx + sw / 2);
    const f = Math.min(.9, 1 - Math.exp(-d * .045)), s = clamp(1.25 / (1 + d * .05), .3, 1.2) * lit * (1 - f), ar = hr * f, ag = hg * f, ab = hb * f;
    for (let sx = Math.max(0, x0); sx < Math.min(W, x1); sx++) { if (d >= zb[sx]) continue; let u = ((sx - x0) / (x1 - x0) * sp.w) | 0; if (flip) u = sp.w - 1 - u;
      for (let y = Math.max(0, Math.round(top)); y < Math.min(H, Math.round(top + sh)); y++) { const v = ((y - top) / sh * sp.h) | 0, c = sp.px[v * sp.w + u]; if (!c) continue;
        buf[y * W + sx] = white ? 0xffffffff : fpRGB(Math.min(255, (c & 255) * s + ar) | 0, Math.min(255, ((c >> 8) & 255) * s + ag) | 0, Math.min(255, ((c >> 16) & 255) * s + ab) | 0); } }
  };
  const glow = (cx, d, z, rW, c0, c1, q) => { // светящийся шар (снаряд/взрыв)
    const r = H / d * rW, cy = hor + (H / d) * (.5 - z);
    for (let sx = Math.max(0, Math.round(cx - r)); sx < Math.min(W, Math.round(cx + r)); sx++) { if (d >= zb[sx]) continue;
      for (let y = Math.max(0, Math.round(cy - r)); y < Math.min(H, Math.round(cy + r)); y++) { const dd = Math.hypot(sx - cx, y - cy) / r; if (dd > 1) continue;
        if (q != null && hash2(sx * 3 + (FP.t * 30 | 0), y) > 1.15 - dd * .9 - q * .1) continue; buf[y * W + sx] = dd < .45 ? c0 : c1; } }
  };
  for (const [d, kind, o, p] of list) {
    if (kind === 0) {
      const e = o, white = e.hit > .5;
      if (e.type === 'barrel') blit(S.barrel, p[2], d, FPE.barrel.h, 0, white);
      else if (e.type === 'crate') { blit(S.crate, p[2], d, .38, Math.abs(Math.sin(e.t * 3)) * .08, false); const ch = H / d * .16; if (ch > 2) { const cy = hor + (H / d) * (.5 - .14) - ch; const L = { S: 0xff2eb0ff, L: 0xffffe75f, R: 0xff4a7aff }[e.w]; for (let sx = Math.max(0, Math.round(p[2] - ch / 3)); sx < Math.min(W, Math.round(p[2] + ch / 3)); sx++) if (d < zb[sx]) for (let y = Math.max(0, Math.round(cy)); y < Math.min(H, Math.round(cy + ch)); y++) buf[y * W + sx] = L; } }
      else if (e.type === 'med') blit(S.med, p[2], d, .3, 0, false);
      else if (e.type === 'trooper' || e.type === 'brute') { const pre = e.type === 'trooper' ? 'trooper' : 'brute'; blit(S[pre + (e.st > 0 ? 'F' : Math.floor(e.t * 4) % 2 ? '1' : '0')], p[2], d, FPE[e.type].h, 0, white); }
      else if (e.type === 'drone') blit(S['drone' + (Math.floor(e.t * 10) % 2)], p[2], d, FPE.drone.h, FPE.drone.fly + Math.sin(e.t * 2) * .05, white);
      else if (e.type === 'crawler') blit(S['crawler' + (Math.floor(e.t * 8) % 2)], p[2], d, FPE.crawler.h, 0, white);
      else if (e.type === 'boss') { blit(S.boss, p[2], d, FPE.boss.h, .1 + Math.sin(e.t * 1.5) * .05, white || (e.dying && Math.random() < .3)); }
    } else if (kind === 1) {
      const s = o;
      if (s.own && s.w === 'L') glow(p[2], d, s.z, .07, 0xffffffff, 0xffffe75f);
      else if (s.own) glow(p[2], d, s.z, .1, 0xffa0f3ff, 0xff2a5aff);
      else if (s.rocket) glow(p[2], d, s.z, .12, 0xffa0f3ff, 0xff2a8aff);
      else glow(p[2], d, s.z, s.big ? .12 : .08, 0xffd0d0ff, s.big ? 0xff8a2aff : 0xff3a3aff);
    } else {
      const f = o, q = f.t / f.life, r = (.25 + q * .55) * f.k;
      if (q < .12) glow(p[2], d, f.z, r * 1.1, 0xffffffff, 0xffc0f8ff);
      else if (q < .7) glow(p[2], d, f.z, r, q < .35 ? 0xffa0f3ff : 0xff2ab0ff, 0xff2a5aff, q);
      else glow(p[2], d, f.z + (q - .7) * .4, r, 0xff4a4650, 0xff2e2c34, q * 1.4);
    }
  }
  for (const pt of FP.parts) { const p = proj(pt.x, pt.y); if (p[1] < .1) continue; const sx = Math.round(p[2]); if (sx < 0 || sx >= W || p[1] >= zb[sx]) continue;
    const sy = Math.round(hor + (H / p[1]) * (.5 - pt.z)), s = Math.max(1, Math.round((pt.smoke ? 3 : pt.s) * k * Math.min(2, 2.2 / p[1])));
    const c = pt.smoke ? 0xff3e3a40 : pt.c;
    for (let yy = sy; yy < sy + s; yy++) for (let xx = sx; xx < sx + s; xx++) if (xx < W && yy >= 0 && yy < H && (!pt.smoke || ((xx + yy + (FP.t * 20 | 0)) & 1))) buf[yy * W + xx] = c; }
  x.putImageData(B.img, 0, 0); // камера не трясётся
  // оружие в руках
  fpGun(x, W, H, k);
  if (FP.hurt > 0) { x.fillStyle = `rgba(200,20,20,${(FP.hurt * .3).toFixed(2)})`; x.fillRect(0, 0, W, H); }
  if (FP.flash > .3) { x.fillStyle = `rgba(255,240,200,${((FP.flash - .3) * .25).toFixed(2)})`; x.fillRect(0, 0, W, H); }
  // интерфейс
  const fs = 7 * k;
  x.fillStyle = 'rgba(255,255,255,.75)'; x.fillRect(W / 2 - 3 * k, H / 2, 2 * k, k); x.fillRect(W / 2 + k, H / 2, 2 * k, k); x.fillRect(W / 2, H / 2 - 3 * k, k, 2 * k); x.fillRect(W / 2, H / 2 + k, k, 2 * k);
  rgText(x, String(FP.score).padStart(7, '0'), 3 * k, 2 * k, fs, '#fff');
  rgText(x, Math.floor((FP.far - FP.x0) * 2) + ' M', W - 3 * k, 2 * k, fs, '#9dffb0', 'right');
  const hp = Math.round(P.hp);
  rgText(x, '+' + hp, 3 * k, H - fs - 3 * k, fs * 1.3, hp > 50 ? '#7dff8a' : hp > 25 ? '#ffd24a' : '#ff4a5a');
  const am = P.ammo[P.w]; rgText(x, FPW[P.w].name + ' ' + (am === Infinity ? '∞' : am), W - 3 * k, H - fs - 3 * k, fs, '#ffd24a', 'right');
  const bs = FP.ents.find(e => e.type === 'boss' && e.hp > 0 && e.awake);
  if (bs) { const bw = W * .5, bx = W * .25, by = 12 * k; x.fillStyle = '#000'; x.fillRect(bx - k, by - k, bw + 2 * k, 4 * k); x.fillStyle = '#ff3b3b'; x.fillRect(bx, by, bw * bs.hp / bs.max, 2 * k); }
  if (FP.msgT > 0 && FP.msg && (FP.msgT > .6 || Math.floor(FP.msgT * 10) % 2)) rgText(x, FP.msg, W / 2, H * .28, fs * 1.6, FP.msg === 'YOU DIED' ? '#ff4a5a' : '#ffd24a', 'center');
  if (!FP.play && W > 200 && Math.floor(FP.t * 1.6) % 2) rgText(x, trR('Клик или Enter — играть'), W / 2, H * .16, Math.max(7, 6 * k), '#ffd24a', 'center');
  if (FP.over > 0 && FP.best) rgText(x, 'BEST ' + FP.best, W / 2, H * .28 + fs * 2.2, fs, '#fff', 'center');
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  return B.c;
}
const FPGUN = { // пиксель-арт оружия в руках: [цвет, x, y, w, h] от точки внизу по центру; m — дуло
  P: { r: [['#f0b48a', -6, -10, 12, 10], ['#2b2f3a', -4, -22, 8, 14], ['#596173', -5, -31, 10, 10], ['#8d97a8', -5, -31, 10, 2], ['@', -1, -27, 2, 4]], m: [0, -32] },
  S: { r: [['#5a3d26', -8, -14, 16, 14], ['#1b1f2a', -6, -44, 12, 32], ['#596173', -6, -44, 5, 32], ['#3a3f4a', 1, -44, 5, 32], ['#7a5a3a', -8, -28, 16, 7], ['#f0b48a', -11, -9, 8, 9], ['#f0b48a', 4, -26, 7, 6]], m: [0, -45] },
  L: { r: [['#3a4a6a', -10, -28, 20, 28], ['@', -8, -26, 3, 20], ['@', 5, -26, 3, 20], ['#596173', -4, -40, 8, 13], ['#8d97a8', -4, -40, 8, 2], ['#f0b48a', -6, -7, 12, 7]], m: [0, -41] },
  R: { r: [['#4b5a2a', -12, -38, 24, 38], ['#6f8a3a', -12, -38, 6, 38], ['#1b1f2a', -9, -42, 18, 5], ['#ffd24a', -12, -22, 24, 2], ['#f0b48a', -16, -11, 7, 9]], m: [0, -43] }
};
function fpGun(x, W, H, k) { // лёгкое мягкое покачивание оружия при ходьбе, без рывков
  const P = FP.p, G = FPGUN[P.w], mv = Math.min(1, P.spd / 2), bx = Math.sin(P.bob) * 1.5 * k * mv, by = (1 - Math.cos(P.bob * 2)) * .6 * k * mv + P.rec * 4 * k;
  const ax = Math.round(W * .56 + bx), ay = Math.round(H + 2 * k + by), hue = A.playing ? A.hue : 190, beat = Math.max(0, 1 - (performance.now() - A.lastBeat) / 300);
  for (const [c, rx, ry, rw, rh] of G.r) { x.fillStyle = c === '@' ? `hsl(${hue},100%,${60 + beat * 20}%)` : c; x.fillRect(ax + rx * k, ay + ry * k, rw * k, rh * k); }
  if (P.mz > 0) { const mx = ax + G.m[0] * k, my = ay + G.m[1] * k, s = (5 + P.mz * 5) * k;
    x.fillStyle = '#ffb02e'; x.fillRect(mx - s, my - s * .35, s * 2, s * .7); x.fillRect(mx - s * .35, my - s, s * .7, s * 1.6);
    x.fillStyle = '#fff3a0'; x.fillRect(mx - s * .5, my - s * .5, s, s * .8); }
}
/* ---- MMO-сценка для старого лампового монитора: герой бьёт моба, тот падает и тут же возрождается (по кругу) ---- */
const MMO = { t: 0, swing: 0, cd: 0, slot: 0, kills: 0, lvl: 1, xp: 0, lvlT: 0, nums: [], sp: [], hsp: [], mob: null, cds: [0, 0, 0, 0, 0, 0], cdT: [0, 0, 0, 0, 0, 0], mana: 1, hp: 1, hit: 0, rage: 0, fb: null, dead: 0, gold: 0, play: false, init: false };
// умения: удар, мощный удар, огненный шар, лечение, вихрь (оглушает), ярость (+60% урона)
const MMOSK = [{ cd: .55, mult: 1, mana: 0 }, { cd: 4, mult: 2.6, mana: .14 }, { cd: 6, mult: 3.3, mana: .24 }, { cd: 12, heal: .45, mana: .3 }, { cd: 9, mult: 2, mana: .2, stun: 1.6 }, { cd: 25, rage: 8, mana: .1 }];
const mmoHeroMax = () => Math.round(100 * Math.pow(1.15, MMO.lvl - 1));
const mmoAtk = () => 10 * Math.pow(1.17, MMO.lvl - 1) * (MMO.rage > 0 ? 1.6 : 1);
function mmoMob() {
  const elite = MMO.kills > 0 && MMO.kills % 10 === 9, k = MMO.kills % 3, L = MMO.lvl;
  MMO.mob = { kind: k, elite, lvl: L + (elite ? 2 : 0), hp: 1, max: 1, maxV: Math.round(42 * Math.pow(1.18, L - 1) * (elite ? 4 : 1)), atkV: 4.5 * Math.pow(1.15, L - 1) * (elite ? 1.8 : 1), st: 'spawn', t: 0, hit: 0, kb: 0, acd: 1.6, lunge: 0, stun: 0 };
}
function mmoReset(play) { MMO.play = !!play; MMO.lvl = 1; MMO.xp = 0; MMO.kills = 0; MMO.gold = 0; MMO.hp = 1; MMO.mana = 1; MMO.rage = 0; MMO.dead = 0; MMO.cdT = [0, 0, 0, 0, 0, 0]; MMO.nums = []; MMO.sp = []; MMO.hsp = []; MMO.fb = null; mmoMob(); MMO.init = true; }
function mmoDamage(mult, stun) {
  const m = MMO.mob; if (!m || m.st !== 'alive') return;
  const crit = Math.random() < .18, dmg = Math.round(mmoAtk() * mult * (crit ? 2 : 1) * rnd(.85, 1.15) * (A.playing ? .9 + A.bass * .3 : 1));
  m.hp = Math.max(0, m.hp - dmg / m.maxV); m.hit = 1; m.kb = 1; if (stun) m.stun = stun;
  MMO.nums.push({ v: dmg, crit, t: 0, dx: rnd(-.04, .04) });
  if (m.hp <= 0) {
    m.st = 'dying'; m.t = 0; MMO.kills++; const g = Math.round((3 + MMO.lvl * 2) * (m.elite ? 5 : 1) * rnd(.8, 1.3)); MMO.gold += g;
    MMO.xp += (m.elite ? 3 : 1) / (4 + MMO.lvl * .6);
    for (let i = 0; i < (m.elite ? 24 : 10); i++) MMO.sp.push({ x: rnd(-.03, .03), y: 0, vy: rnd(.1, .3), t: 0, c: Math.random() < .5 ? '#ffd24a' : '#fff6c0' });
    while (MMO.xp >= 1) { MMO.xp -= 1; MMO.lvl++; MMO.lvlT = 1.8; MMO.hp = 1; MMO.mana = 1; }
  }
}
function mmoCast(i) {
  const S = MMOSK[i], m = MMO.mob;
  if (MMO.dead || MMO.cdT[i] > 0 || MMO.mana < S.mana) return false;
  if (!S.heal && !S.rage && (!m || m.st !== 'alive')) return false;
  MMO.cdT[i] = S.cd; MMO.mana -= S.mana; MMO.slot = i; MMO.cdT[0] = Math.max(MMO.cdT[0], .35);
  if (S.heal) { MMO.hp = Math.min(1, MMO.hp + S.heal); for (let k = 0; k < 14; k++) MMO.hsp.push({ x: rnd(-.05, .05), y: rnd(0, .1), vy: rnd(.15, .35), t: 0 }); MMO.nums.push({ v: '+' + Math.round(S.heal * mmoHeroMax()), heal: 1, crit: false, t: 0, dx: 0 }); return true; }
  if (S.rage) { MMO.rage = S.rage; return true; }
  if (i === 2) { MMO.fb = { t: 0, mult: S.mult }; MMO.swing = .6; return true; }
  MMO.swing = 1; mmoDamage(S.mult, S.stun);
  return true;
}
function mmoStep(dt) {
  if (!MMO.init) mmoReset(false);
  const m = MMO.mob; MMO.t += dt; m.t += dt;
  MMO.swing = Math.max(0, MMO.swing - dt * 3.5); m.hit = Math.max(0, m.hit - dt * 5); m.kb = Math.max(0, m.kb - dt * 6); MMO.hit = Math.max(0, MMO.hit - dt * 4);
  m.lunge = Math.max(0, m.lunge - dt * 3); m.stun = Math.max(0, m.stun - dt); MMO.rage = Math.max(0, MMO.rage - dt);
  MMO.mana = Math.min(1, MMO.mana + dt * .05); MMO.lvlT = Math.max(0, MMO.lvlT - dt);
  for (let i = 0; i < 6; i++) { MMO.cdT[i] = Math.max(0, MMO.cdT[i] - dt); MMO.cds[i] = MMO.cdT[i] / MMOSK[i].cd; }
  if (MMO.fb) { MMO.fb.t += dt * 2.2; if (MMO.fb.t >= 1) { mmoDamage(MMO.fb.mult); MMO.fb = null; } }
  if (MMO.dead) { MMO.dead -= dt; if (MMO.dead <= 0) { MMO.hp = 1; MMO.mana = 1; MMO.xp *= .7; mmoMob(); } }
  else if (m.st === 'spawn' && m.t > .7) { m.st = 'alive'; m.t = 0; }
  else if (m.st === 'dying' && m.t > 1.1) { mmoMob(); }
  else if (m.st === 'alive') {
    // моб бьёт в ответ
    m.acd -= dt * (m.stun ? 0 : 1);
    if (m.acd <= 0) { m.acd = m.elite ? 1.3 : 1.7; m.lunge = 1; const dmg = m.atkV * rnd(.8, 1.2) * (MMO.play ? 1 : .6); MMO.hp = Math.max(MMO.play ? 0 : .3, MMO.hp - dmg / mmoHeroMax()); MMO.hit = 1;
      MMO.nums.push({ v: '-' + Math.round(dmg), hurt: 1, crit: false, t: 0, dx: 0 });
      if (MMO.hp <= 0) { MMO.dead = 3; MMO.fb = null; } }
    if (MMO.play) {
      if (GKP.has('Space') || GKP.has('KeyX') || GKP.has('KeyJ') || GKP.has('Mouse0')) mmoCast(0);
      for (let i = 0; i < 6; i++) if (GKP.has('Digit' + (i + 1))) mmoCast(i);
      // зажатый пробел — автоатака
      if (GK.has('Space') || GK.has('KeyX')) mmoCast(0);
    } else {
      // демо: лечится, когда мало здоровья, умения — в доли такта, обычный удар — по таймеру
      MMO.cd -= dt;
      const beat = A.playing && A.beat;
      if (MMO.hp < .5 && mmoCast(3)) {}
      else if ((beat || MMO.cd <= 0) && (mmoCast(5) || (m.elite || Math.random() < .5) && (mmoCast(2) || mmoCast(1) || mmoCast(4)) || mmoCast(0))) MMO.cd = A.playing ? .32 : .9;
    }
  }
  for (const n of MMO.nums) n.t += dt; MMO.nums = MMO.nums.filter(n => n.t < 1.1);
  for (const p of MMO.sp) { p.t += dt; p.y += p.vy * dt; } MMO.sp = MMO.sp.filter(p => p.t < 1);
  for (const p of MMO.hsp) { p.t += dt; p.y += p.vy * dt; } MMO.hsp = MMO.hsp.filter(p => p.t < 1.2);
}
const MMOZ = [ // зоны меняются каждые 5 уровней: лес, осень, снег, пустыня, тёмный лес
  { g: '#4f8a3c', g2: '#5d9a45', b1: '#3f7430', b2: '#6fae52', t1: '#2e5e2a', t2: '#3d7535', sky: 205, hill: '#7d9fb3', path: '#b89a62' },
  { g: '#7f7a36', g2: '#8f8640', b1: '#6a602c', b2: '#c0a052', t1: '#a0521e', t2: '#c8702a', sky: 200, hill: '#9a8f9f', path: '#a88a58' },
  { g: '#c8d4dc', g2: '#e2eaf0', b1: '#9fb0bc', b2: '#ffffff', t1: '#2e4a3a', t2: '#dfe8ee', sky: 212, hill: '#9aa8b8', path: '#a8b4bc' },
  { g: '#c9a45a', g2: '#d8b468', b1: '#a88440', b2: '#e8cc88', t1: '#4f7a3a', t2: '#6a9a4a', sky: 195, hill: '#c79a6a', path: '#e0c08a' },
  { g: '#3a2f4a', g2: '#463a5a', b1: '#2a2238', b2: '#6a4a8a', t1: '#2a1a3a', t2: '#4a2a6a', sky: 262, hill: '#4a3a6a', path: '#5a4a6a' }
];
function mmoDraw(W, H) {
  const B = gbuf(W, H), x = B.x, hue = A.playing ? A.hue : 200, m = MMO.mob, u = H / 100, Z = MMOZ[Math.floor((MMO.lvl - 1) / 5) % MMOZ.length];
  const P = (v) => Math.round(v);
  // небо, холмы, поляна
  const sk = x.createLinearGradient(0, 0, 0, H * .4); sk.addColorStop(0, `hsl(${Z.sky + (hue - 200) * .1},60%,58%)`); sk.addColorStop(1, '#cfe7f0');
  x.fillStyle = sk; x.fillRect(0, 0, W, H * .4);
  x.fillStyle = Z.hill; for (let i = 0; i < 6; i++) { x.beginPath(); x.ellipse(i * W / 4.5, H * .4, W * .2, H * (.12 + hash2(i, 3) * .08), 0, Math.PI, TAU); x.fill(); }
  x.fillStyle = Z.g; x.fillRect(0, P(H * .38), W, H);
  x.fillStyle = Z.g2; x.beginPath(); x.ellipse(W * .5, H * .72, W * .42, H * .2, 0, 0, TAU); x.fill();
  x.fillStyle = Z.path; x.beginPath(); x.moveTo(W * .42, H * .38); x.lineTo(W * .5, H * .38); x.lineTo(W * .7, H); x.lineTo(W * .46, H); x.fill();
  for (let i = 0; i < 26; i++) { x.fillStyle = i % 2 ? Z.b1 : Z.b2; x.fillRect(P(hash2(i, 9) * W), P(H * (.42 + hash2(i, 4) * .55)), 1, 2); }
  // деревья по краям
  const tree = (tx, ty, s) => { x.fillStyle = '#5a3d26'; x.fillRect(P(tx - s * .08), P(ty - s * .5), P(s * .16) || 1, P(s * .5)); x.fillStyle = Z.t1; x.beginPath(); x.arc(tx, ty - s * .7, s * .38, 0, TAU); x.fill(); x.fillStyle = Z.t2; x.beginPath(); x.arc(tx - s * .1, ty - s * .8, s * .24, 0, TAU); x.fill(); };
  tree(W * .07, H * .5, H * .4); tree(W * .2, H * .44, H * .3); tree(W * .9, H * .52, H * .42); tree(W * .78, H * .43, H * .26);
  // моб: кабан / волк / каменный голем по очереди
  const mx = W * .62 + m.kb * 2 * u - m.lunge * m.lunge * 10 * u, my = H * .74;
  let ma = 1, tilt = 0;
  if (m.st === 'spawn') ma = Math.min(1, m.t / .7); else if (m.st === 'dying') { tilt = Math.min(1, m.t / .4); ma = 1 - Math.max(0, (m.t - .6) / .5); }
  x.save(); x.globalAlpha = Math.max(0, ma); x.translate(mx, my); x.rotate(tilt * 1.4);
  if (m.elite) { x.fillStyle = `rgba(255,200,60,${.25 + .15 * Math.sin(MMO.t * 6)})`; x.beginPath(); x.ellipse(0, -10 * u, 16 * u, 18 * u, 0, 0, TAU); x.fill(); x.scale(1.45, 1.45); }
  x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.ellipse(0, 0, 9 * u, 2.5 * u, 0, 0, TAU); x.fill();
  const body = [['#7a4e33', '#5c3925'], ['#7f8794', '#5c626d'], ['#8a8f86', '#61665d']][m.kind];
  x.fillStyle = m.hit > .5 ? '#fff' : body[0];
  if (m.kind === 2) { // голем
    x.fillRect(-6 * u, -20 * u, 12 * u, 14 * u); x.fillRect(-8 * u, -26 * u, 16 * u, 7 * u); x.fillStyle = m.hit > .5 ? '#fff' : body[1]; x.fillRect(-9 * u, -18 * u, 3 * u, 12 * u); x.fillRect(6 * u, -18 * u, 3 * u, 12 * u); x.fillRect(-5 * u, -6 * u, 4 * u, 6 * u); x.fillRect(1 * u, -6 * u, 4 * u, 6 * u);
    x.fillStyle = `hsl(${hue},100%,65%)`; x.fillRect(-5 * u, -24 * u, 3 * u, 2 * u); x.fillRect(-1 * u, -24 * u, 3 * u, 2 * u);
  } else {
    x.fillRect(-8 * u, -11 * u, 15 * u, 8 * u); x.fillRect(-11 * u, -10 * u, 5 * u, 6 * u); // тело и голова (смотрит на героя, влево)
    x.fillStyle = m.hit > .5 ? '#fff' : body[1]; for (const lx of [-6, -2, 2, 5]) x.fillRect(lx * u, -3 * u, 2 * u, 3 * u);
    if (m.kind === 0) { x.fillStyle = '#f3ead8'; x.fillRect(-12 * u, -6 * u, 2 * u, 1 * u); x.fillStyle = body[1]; x.fillRect(-3 * u, -13 * u, 8 * u, 2 * u); }
    else { x.fillStyle = body[1]; x.fillRect(-10 * u, -13 * u, 2 * u, 3 * u); x.fillRect(7 * u, -12 * u, 4 * u, 2 * u); }
    x.fillStyle = '#ff3b30'; x.fillRect(-10 * u, -9 * u, 1 * u, 1 * u);
  }
  x.restore();
  if (m.stun && m.st === 'alive') { x.fillStyle = '#ffd24a'; for (let i = 0; i < 3; i++) { const a = MMO.t * 5 + i * 2.1; x.fillRect(P(mx + Math.cos(a) * 6 * u), P(my - (m.elite ? 40 : 29) * u + Math.sin(a) * 1.5 * u), Math.max(1, P(1.5 * u)), Math.max(1, P(1.5 * u))); } }
  // рамка возрождения
  if (m.st === 'spawn') { x.fillStyle = `rgba(255,240,170,${(1 - m.t / .7) * .6})`; x.fillRect(P(mx - 6 * u), 0, P(12 * u), P(my)); }
  // полоска здоровья над мобом
  if (m.st === 'alive' || m.st === 'spawn') { x.fillStyle = '#000'; const hb = m.elite ? 44 : 31; x.fillRect(P(mx - 9 * u), P(my - hb * u), P(18 * u), P(2.4 * u) + 1); x.fillStyle = m.elite ? '#ffb02e' : '#d4302a'; x.fillRect(P(mx - 9 * u) + 1, P(my - hb * u) + 1, Math.max(0, P(18 * u * m.hp) - 2), P(2.4 * u) - 1); }
  // герой: доспех, плащ, щит, меч; замах на удар
  const hx = W * .4, hy = H * .78, bob = Math.sin(MMO.t * 3) * .6 * u, sw = MMO.swing;
  if (MMO.rage > 0) { x.fillStyle = `rgba(255,60,40,${.18 + .12 * Math.sin(MMO.t * 10)})`; x.beginPath(); x.ellipse(hx, hy - 13 * u, 11 * u, 17 * u, 0, 0, TAU); x.fill(); }
  x.save(); if (MMO.dead) { x.translate(hx, hy); x.rotate(-1.35 * Math.min(1, (3 - MMO.dead) * 2)); x.translate(-hx, -hy); }
  x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.ellipse(hx, hy, 7 * u, 2 * u, 0, 0, TAU); x.fill();
  x.fillStyle = '#8c1f2b'; x.fillRect(P(hx - 6 * u), P(hy - 20 * u + bob), P(5 * u), P(17 * u)); // плащ
  x.fillStyle = '#3a3f4a'; x.fillRect(P(hx - 3 * u), P(hy - 6 * u), P(3 * u), P(6 * u)); x.fillRect(P(hx + 1 * u), P(hy - 6 * u), P(3 * u), P(6 * u));
  x.fillStyle = '#9aa3b2'; x.fillRect(P(hx - 4 * u), P(hy - 18 * u + bob), P(9 * u), P(12 * u));
  x.fillStyle = '#c9a54a'; x.fillRect(P(hx - 6 * u), P(hy - 19 * u + bob), P(4 * u), P(3 * u)); x.fillRect(P(hx + 3 * u), P(hy - 19 * u + bob), P(4 * u), P(3 * u)); x.fillRect(P(hx - 4 * u), P(hy - 10 * u + bob), P(9 * u), P(1.5 * u));
  x.fillStyle = '#b6bfcc'; x.fillRect(P(hx - 3 * u), P(hy - 25 * u + bob), P(7 * u), P(6 * u)); x.fillStyle = '#20242c'; x.fillRect(P(hx + 1 * u), P(hy - 23 * u + bob), P(3 * u), P(1.2 * u));
  x.fillStyle = '#8c1f2b'; x.fillRect(P(hx - 1 * u), P(hy - 28 * u + bob), P(2 * u), P(3 * u)); // плюмаж
  x.fillStyle = '#2f4f8a'; x.fillRect(P(hx - 8 * u), P(hy - 16 * u + bob), P(4 * u), P(8 * u)); x.fillStyle = '#c9a54a'; x.fillRect(P(hx - 7 * u), P(hy - 13 * u + bob), P(2 * u), P(2 * u));
  const ang = -1.2 + (1 - sw) * 0 + (sw > 0 ? (1 - sw) * 2.4 : 0) + (sw ? 0 : .9);
  x.save(); x.translate(hx + 5 * u, hy - 13 * u + bob); x.rotate(ang);
  x.fillStyle = '#5a3d26'; x.fillRect(-1 * u, -1 * u, 2 * u, 4 * u); x.fillStyle = '#c9a54a'; x.fillRect(-3 * u, -2 * u, 6 * u, 1.2 * u);
  x.fillStyle = `hsl(${hue},40%,88%)`; x.fillRect(-1 * u, -16 * u, 2 * u, 14 * u); x.restore();
  x.restore();
  if (MMO.hit > .3) { x.fillStyle = `rgba(255,50,50,${(MMO.hit * .45).toFixed(2)})`; x.fillRect(P(hx - 9 * u), P(hy - 29 * u), P(18 * u), P(29 * u)); }
  if (MMO.fb) { const q = MMO.fb.t, fx = hx + (mx - hx) * q, fy = hy - 15 * u + Math.sin(q * Math.PI) * -8 * u - (my - hy) * 0; x.fillStyle = '#ff5a2a'; x.beginPath(); x.arc(fx, fy, 3.2 * u, 0, TAU); x.fill(); x.fillStyle = '#ffe27a'; x.beginPath(); x.arc(fx, fy, 1.6 * u, 0, TAU); x.fill(); x.fillStyle = 'rgba(255,120,40,.4)'; x.beginPath(); x.arc(fx - 3 * u, fy, 2 * u, 0, TAU); x.fill(); }
  for (const p of MMO.hsp) { x.fillStyle = '#7dff8a'; x.globalAlpha = 1 - p.t / 1.2; const X = P(hx + p.x * W), Y = P(hy - 5 * u - p.y * H); x.fillRect(X - 1, Y, 3, 1); x.fillRect(X, Y - 1, 1, 3); } x.globalAlpha = 1;
  if (sw > .25) { x.strokeStyle = `rgba(255,255,255,${(sw - .25) * 1.2})`; x.lineWidth = Math.max(1, 1.5 * u); x.beginPath(); x.arc(hx + 5 * u, hy - 13 * u, 15 * u, -1.6, -1.6 + (1 - sw) * 2.6 + .4); x.stroke(); }
  // искры добычи, цифры урона
  for (const p of MMO.sp) { x.fillStyle = p.c; x.globalAlpha = 1 - p.t; x.fillRect(P(mx + p.x * W), P(my - 8 * u - p.y * H), Math.max(1, P(u)), Math.max(1, P(u))); }
  x.globalAlpha = 1; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (const n of MMO.nums) { const k = n.t / 1.1, fs = Math.max(7, (n.crit ? 11 : 8) * u * (n.crit && n.t < .15 ? 1.4 : 1)) | 0;
    const nx = n.heal || n.hurt ? hx : mx + n.dx * W, ny = (n.heal || n.hurt ? hy - 30 * u : my - (m.elite ? 46 : 34) * u) - k * 22 * u;
    x.font = `bold ${fs}px Consolas,'Courier New',monospace`; x.globalAlpha = 1 - k * k; x.fillStyle = '#000'; x.fillText(n.v + (n.crit ? '!' : ''), P(nx) + 1, P(ny) + 1);
    x.fillStyle = n.heal ? '#7dff8a' : n.hurt ? '#ff5a5a' : n.crit ? '#ffd24a' : '#fff'; x.fillText(n.v + (n.crit ? '!' : ''), P(nx), P(ny)); }
  x.globalAlpha = 1;
  // новый уровень: столб золотого света
  if (MMO.lvlT > 0) { const a = Math.min(1, MMO.lvlT); x.fillStyle = `rgba(255,214,90,${a * .45})`; x.fillRect(P(hx - 7 * u), 0, P(14 * u), P(hy)); x.font = `bold ${Math.max(8, 10 * u) | 0}px Consolas,monospace`; x.fillStyle = `rgba(255,236,150,${a})`; x.fillText('LVL ' + MMO.lvl, P(hx), P(hy - 40 * u)); }
  // интерфейс: рамки героя и цели, мини-карта, чат, панель умений, опыт
  const bar = (bx, by, bw, bh, v, c) => { x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect(P(bx), P(by), P(bw), P(bh)); x.fillStyle = c; x.fillRect(P(bx) + 1, P(by) + 1, Math.max(0, P((bw - 2) * v)), Math.max(1, P(bh) - 2)); };
  x.fillStyle = 'rgba(20,16,10,.7)'; x.fillRect(2, 2, P(W * .3), P(13 * u)); x.fillStyle = '#c9a54a'; x.fillRect(3, 3, P(10 * u), P(11 * u)); x.fillStyle = '#9aa3b2'; x.fillRect(4, 4, P(10 * u) - 2, P(11 * u) - 2);
  bar(P(13 * u) + 3, 4, W * .3 - 13 * u - 3, 5 * u, MMO.hp, '#3ecf4a'); bar(P(13 * u) + 3, 4 + 5.5 * u, W * .3 - 13 * u - 3, 4 * u, MMO.mana, '#3a7bff');
  x.font = `bold ${Math.max(6, 6 * u) | 0}px Consolas,monospace`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#000'; x.fillText(String(MMO.lvl), 3 + P(5 * u) + 1, 3 + P(5.5 * u) + 1); x.fillStyle = '#ffd24a'; x.fillText(String(MMO.lvl), 3 + P(5 * u), 3 + P(5.5 * u));
  if (m.st === 'alive' || m.st === 'spawn') { x.fillStyle = 'rgba(20,16,10,.7)'; x.fillRect(P(W * .34), 2, P(W * .26), P(8 * u)); bar(W * .34 + 1, 3, W * .26 - 2, 6 * u, m.hp, m.elite ? '#ffb02e' : '#d4302a');
    x.font = `bold ${Math.max(6, 5 * u) | 0}px Consolas,monospace`; x.fillStyle = '#fff'; x.fillText((m.elite ? '★ ' : '') + 'Lv ' + m.lvl, P(W * .47), P(2 + 4 * u)); }
  x.textAlign = 'right'; x.font = `bold ${Math.max(6, 6 * u) | 0}px Consolas,monospace`; x.fillStyle = '#ffd24a'; x.fillText('● ' + MMO.gold, P(W - 3 * u), P(28 * u)); x.textAlign = 'left';
  x.fillStyle = 'rgba(0,0,0,.5)'; x.beginPath(); x.arc(W - 12 * u, 13 * u, 10 * u, 0, TAU); x.fill(); x.strokeStyle = '#c9a54a'; x.lineWidth = 1; x.stroke();
  x.fillStyle = '#ffd24a'; x.fillRect(P(W - 12 * u), P(13 * u), 1, 1); x.fillStyle = '#ff3b30'; x.fillRect(P(W - 9 * u), P(12 * u), 1, 1);
  x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(2, P(H * .62), P(W * .26), P(H * .22));
  for (let i = 0; i < 4; i++) { x.fillStyle = ['#ffd24a', '#c7c7c7', '#7dd3ff', '#c7c7c7'][(i + MMO.kills) % 4]; x.globalAlpha = .7; x.fillRect(4, P(H * .64 + i * 4 * u), P(W * (.08 + hash2(i + MMO.kills, 5) * .14)), Math.max(1, P(u * 1.4))); }
  x.globalAlpha = 1;
  const sN = 6, sS = Math.min(11 * u, W * .075), sx0 = W / 2 - sN * (sS + 1) / 2, sy0 = H - sS - 4 * u;
  for (let i = 0; i < sN; i++) {
    const X = P(sx0 + i * (sS + 1)), Y = P(sy0);
    x.fillStyle = '#1a1510'; x.fillRect(X, Y, P(sS), P(sS)); x.fillStyle = ['#c0392b', '#e67e22', '#2e86de', '#8e44ad', '#27ae60', '#7f8c8d'][i]; x.fillRect(X + 1, Y + 1, P(sS) - 2, P(sS) - 2);
    x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(X + 2, Y + 2, P(sS * .4), 1);
    if (MMO.cds[i] > 0) { x.save(); x.beginPath(); x.rect(X + 1, Y + 1, P(sS) - 2, P(sS) - 2); x.clip(); x.fillStyle = 'rgba(0,0,0,.6)'; x.beginPath(); x.moveTo(X + sS / 2, Y + sS / 2); x.arc(X + sS / 2, Y + sS / 2, sS * .75, -Math.PI / 2, -Math.PI / 2 + TAU * MMO.cds[i]); x.fill(); x.restore(); }
    if (MMO.mana < MMOSK[i].mana) { x.fillStyle = 'rgba(20,40,120,.55)'; x.fillRect(X + 1, Y + 1, P(sS) - 2, P(sS) - 2); }
    if (sS >= 9) { x.font = `bold ${Math.max(6, sS * .45) | 0}px Consolas,monospace`; x.textAlign = 'left'; x.textBaseline = 'top'; x.fillStyle = '#000'; x.fillText(String(i + 1), X + 2, Y + 2); x.fillStyle = '#fff'; x.fillText(String(i + 1), X + 1, Y + 1); }
  }
  bar(sx0, H - 3 * u, sN * (sS + 1), 2.5 * u, MMO.xp, '#a24dff');
  if (MMO.dead) { x.fillStyle = `rgba(0,0,0,${Math.min(.55, (3 - MMO.dead) * .4).toFixed(2)})`; x.fillRect(0, 0, W, H); rgText(x, 'YOU DIED', W / 2, H * .35, Math.max(9, 12 * u) | 0, '#ff4a5a', 'center'); }
  if (!MMO.play && W > 200 && Math.floor(MMO.t * 1.6) % 2) rgText(x, trR('Клик или Enter — играть'), W / 2, H * .2, Math.max(7, 6 * u) | 0, '#ffd24a', 'center');
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  return B.c;
}
function drawGame(mode, x, W, H, dt, big, hud) {
  H -= hud || 0; // MMO-сценке нужна нижняя панель умений — не прячем её под строку плеера
  const gw = big ? (lowfx() ? 240 : 320) : (lowfx() ? 120 : 160), gh = Math.max(60, Math.round(gw * H / W));
  const st = Math.min(dt, .1);
  if (mode === 'fps') { fpStep(st); fpDraw(gw, gh); } else if (mode === 'mmo') { mmoStep(st); mmoDraw(gw, gh); } else { rgStep(st); rgDraw(gw, gh); }
  GKP.clear();
  x.imageSmoothingEnabled = false;
  if (bongOn()) { // «поплыло»: строки картинки колышутся, зелёная дымка
    const sl = 8, t = performance.now() / 1000;
    for (let i = 0; i < sl; i++) { const sy = GB.h * i / sl, sh = GB.h / sl, off = Math.sin(t * 2.2 + i * .8) * W * .012; x.drawImage(GB.c, 0, sy, GB.w, sh, off, H * i / sl, W, H / sl + 1); }
    x.fillStyle = `rgba(90,255,120,${(.08 + .04 * Math.sin(t * 3)).toFixed(3)})`; x.fillRect(0, 0, W, H);
  } else x.drawImage(GB.c, 0, 0, W, H);
  x.imageSmoothingEnabled = true;
}

/* ================= главный цикл ================= */
let raf = 0, lastT = 0;
// Планировщик: у каждого холста свой интервал; за кадр рисуем не больше двух самых «просроченных»,
// чтобы работа не собиралась в один тяжёлый кадр (особенно в момент запуска трека).
// Если рисование стола в среднем дорогое — интервалы растягиваются сами.
const JOBS = {
  scr: { due: 0, run: dt => drawVis(C.scr, C.scrX, C.scr.width, C.scr.height, dt, false), ok: () => cfg.top === 'pc' && cfg.mon !== 'none' && C.scrX && !(full && full.isConnected), fps: [30, 12] },
  aq: { due: 0, run: () => aqDraw(), ok: () => cfg.fish && C.waterX, fps: [30, 15] },
  pl: { due: 0, run: dt => plDraw(dt), ok: () => cfg.plasma && C.plasmaX, fps: [30, 15] },
  lv: { due: 0, run: dt => lvDraw(dt), ok: () => cfg.lava && C.lavaX, fps: [20, 10] },
  mug: { due: 0, run: dt => mugDraw(dt), ok: () => C.mugX, fps: [24, 10] },
  kb: { due: 0, run: () => { for (const cv of C.kb || []) drawKeys(cv, VZ.t, A.playing ? A.hue : (VZ.t * 30) % 360, A.playing ? .5 + A.bass * .5 : .4); }, ok: () => C.kb && C.kb.length, fps: [10, 4] }
};
for (const k in JOBS) JOBS[k].last = 0;
let cost = 2, slow = 1;
// Один цикл на весь уголок: если room.js шлёт 'room-frame', рисуем в его кадре, свой rAF — только запасной.
let extFrame = 0;
window.addEventListener('room-frame', e => { if (!visible) return; extFrame = performance.now(); step((e.detail && e.detail.now) || performance.now()); });
function frame(now) {
  raf = 0;
  if (!visible || document.hidden) return;
  if (performance.now() - extFrame > 250) step(now); // иначе кадры идут от уголка (событие room-frame)
  raf = requestAnimationFrame(frame);
}
function step(now) {
  const dt = Math.min(.1, lastT ? (now - lastT) / 1000 : .016); lastT = now;
  audioStep(now, dt);
  trackChange();
  VZ.t += dt;
  const low = lowfx(), t0 = performance.now();
  if (el && el.isConnected) {
    if (cfg.fish) aqStep(dt, now);
    if (cfg.top === 'board') boardStep();
    const due = [];
    for (const k in JOBS) {
      const j = JOBS[k]; if (!j.ok()) continue;
      let f = j.fps[low ? 1 : 0]; if (!A.playing) f = Math.max(4, f * .5); f /= slow;
      const late = now - j.last - 1000 / f; if (late >= 0) due.push([late, k]);
    }
    due.sort((a, b) => b[0] - a[0]);
    for (const [, k] of due.slice(0, 2)) { const j = JOBS[k], a = performance.now(); j.run(Math.min(.25, (now - (j.last || now - 16)) / 1000)); j.last = now; j.n = (j.n || 0) + 1; j.ms = (j.ms || 0) * .8 + (performance.now() - a) * .2; }
    if (C.cone) { const v = A.playing ? Math.round(A.bass * 14) : 0; if (v !== C.coneV) { C.coneV = v; C.cone.style.transform = `scale(${(1 + v / 100).toFixed(2)})`; } }
  }
  if (full) { const c = full.querySelector('canvas'); drawVis(c, c.getContext('2d'), c.width, c.height, dt, true); const sp = full.querySelector('.dk-fbar span'); if (sp) { const t = trR(VIS[visMode()] || GAMES[visMode()] || ''); if (sp.textContent !== t) sp.textContent = t; } if (!GAMES[visMode()] && playOn()) gameStopAll(); }
  if (!low) glowStep();
  neonStep();
  // средняя цена кадра стола: дороже 6 мс — рисуем реже, дешевле 3 мс — возвращаем частоту
  cost = cost * .95 + (performance.now() - t0) * .05;
  slow = cost > 6 ? Math.min(3, slow + .02) : cost < 3 ? Math.max(1, slow - .01) : slow;
}
// свечение и CSS-переменные пишем, только когда значение заметно изменилось (каждая запись — перерисовка слоя)
const GL = {};
function glowStep() {
  const P = A.playing, beat = Math.max(0, 1 - (performance.now() - A.lastBeat) / 260);
  // не чаще 8 раз в секунду и шагом 0.1 — каждая запись стиля стоит перерисовки
  const now0 = performance.now(); if (now0 - (GL.at || 0) < 125) return; GL.at = now0;
  const q = v => Math.round(v * 10) / 10, qh = h => Math.round(h / 8) * 8;
  // цвет меняем редко (смена трека/паузы или раз в 8 с), по басу — только opacity
  const now = performance.now();
  if (!GL.ct || GL.trk !== VZ.lastTrack || GL.P !== P || now - GL.ct > 8000) { GL.ct = now; GL.trk = VZ.lastTrack; GL.P = P; GL.hue = qh(P ? A.hue : 196); GL.ph = qh(PL.hue || 290); }
  const set = (k, col, a) => {
    const g = GLOWS[k]; if (!g) return; a = q(a);
    if (GL[k + 'c'] !== col) { GL[k + 'c'] = col; g.style.background = `radial-gradient(closest-side, ${col}, transparent)`; }
    if (GL[k + 'a'] !== a) { GL[k + 'a'] = a; g.style.opacity = a; }
  };
  set('mon', hsl(GL.hue, 90, 60, .32), P ? .2 + A.level * .3 + beat * .15 : .12);
  set('tank', hsl(GL.hue, 90, 60, .3), P ? .3 + beat * .25 : .2);
  set('lava', LV.glow || '#ff8a3a', cfg.lavaOn ? .2 + LV.heat * .2 + (P ? A.kick * .35 : 0) : 0);
  set('plasma', hsl(GL.ph, 100, 65, .35), .2 + PL.flash * .5 + (PL.hover ? .15 : 0));
  set('neon', NEON[cfg.neonV][1], cfg.neon ? .12 + (P ? A.beatEnv * .4 : .06) : 0);
  const th = GL.hue; if (C.tank && GL.th !== th) { GL.th = th; C.tank.style.setProperty('--th', th + ''); }
}
// неон мигает в долю: вспышка на ударе и быстрый спад (только opacity, не чаще 20 раз/с)
function neonStep() {
  const now = performance.now(); if (now - (GL.nat || 0) < 50) return; GL.nat = now;
  const np = Math.round((A.playing ? .45 + A.beatEnv * .55 : .9) * 10) / 10; if (C.neon && GL.np !== np) { GL.np = np; C.neon.style.opacity = np; }
}
function setVisible(on) {
  if (on === visible) return;
  visible = on;
  if (on) { watchRoom(); lastT = 0; if (!raf) raf = requestAnimationFrame(frame); }
  else { cancelAnimationFrame(raf); raf = 0; closeFull(); closePan(); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && visible && !raf) { lastT = 0; raf = requestAnimationFrame(frame); } });

/* ================= мышь ================= */
function bindEl() {
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const t = e.target;
    if (t.closest('.dk-mon') || t.closest('.dk-sticky')) { e.stopPropagation(); monClick(e); return; }
    if (t.closest('.dk-tank')) {
      e.stopPropagation();
      const hit = el.querySelector('.dk-thit') || t, r = hit.getBoundingClientRect();
      const u = clamp((e.clientX - r.left) / (r.width || 1), 0, 1);
      if (Math.random() < .3) { snd('tap'); scare(); } else feed(u * TW);
      return;
    }
    if (t.closest('.dk-plasma')) { e.stopPropagation(); plNext(); return; }
    if (t.closest('.dk-lava')) { e.stopPropagation(); cfg.lavaCol = (cfg.lavaCol + 1) % LAVA.length; saveCfg(); snd('click'); refreshPan(); return; }
    if (t.closest('.dk-neon')) { e.stopPropagation(); cfg.neonV = (cfg.neonV + 1) % NEON.length; saveCfg(); snd('buzz'); swapNeon(); refreshPan(); return; }
    if (t.closest('.dk-kb')) { e.stopPropagation(); kbPlay(); return; }
    if (t.closest('.dk-drawer')) { e.stopPropagation(); drawerMenu(e); return; }
    if (t.closest('.dk-mug')) { e.stopPropagation(); teaClick(); return; }
    if (t.closest('.dk-die')) { e.stopPropagation(); rollDice(true); return; }
    const mi = t.closest('.dk-mini');
    if (mi) { e.stopPropagation(); snd('tap'); mi.classList.remove('jump'); void mi.offsetWidth; mi.classList.add('jump'); return; }
    if (t.closest('.dk-sub')) { e.stopPropagation(); snd('tap'); }
  });
  // правый клик убирает предмет со стола (вернуть — в панели «Стол»); лава-лампу не убираем
  el.addEventListener('contextmenu', e => {
    if (e.target.closest('.dk-kb')) { e.preventDefault(); e.stopPropagation(); kbPlay(); return; }
    const t = e.target, k = t.closest('.dk-plasma') ? 'plasma' : t.closest('.dk-tank') ? 'fish' : t.closest('.dk-sub') ? 'sub' : t.closest('.dk-neon') ? 'neon' : (t.closest('.dk-mon') || t.closest('.dk-lapbase') || t.closest('.dk-mbase') || t.closest('.dk-crtback')) ? 'mon' : null;
    if (!k) return;
    e.preventDefault(); e.stopPropagation();
    if (k === 'mon') cfg.mon = 'none'; else cfg[k] = false;
    saveCfg(); snd('click'); rebuild(); refreshPan();
    if (typeof toast === 'function') toast(trR('Убрано. Вернуть можно в панели «Стол».'));
  });
  el.addEventListener('dblclick', e => { if (e.target.closest('.dk-mon')) { e.stopPropagation(); clearTimeout(monT); openFull(); } });
  const pl = el.querySelector('.dk-plasma canvas');
  if (pl) {
    pl.addEventListener('pointermove', e => {
      const r = pl.getBoundingClientRect(), k = pl.width / (r.width || 1);
      const px = (e.clientX - r.left) * k, py = (e.clientY - r.top) * k, q = pl.width / PLASMA.w, cx = pl.width / 2, cy = PCY * q, R = PR * q;
      const dx = px - cx, dy = py - cy, d = Math.hypot(dx, dy);
      PL.hover = d < R * 1.05 ? [cx + dx / (d || 1) * Math.min(d, R - 2), cy + dy / (d || 1) * Math.min(d, R - 2)] : null;
    });
    pl.addEventListener('pointerleave', () => { PL.hover = null; });
  }
}
// клик по клавиатуре на столе — поиграть самому в игру с монитора (во весь экран)
function kbPlay() {
  snd('click');
  if (cfg.top !== 'pc' || cfg.mon === 'none') return;
  if (!GAMES[visMode()]) { cfg.vis = cfg.mon === 'crt' ? 'mmo' : 'fps'; saveCfg(); refreshPan(); }
  openFull(); gamePlay(true);
}
function plNext() { cfg.plCol = (cfg.plCol + 1) % PLCOL.length; saveCfg(); PL.flash = 1; snd('zap'); refreshPan(); if (typeof toast === 'function') toast(trR(PLCOL[cfg.plCol][1])); }
let monT = 0;
function monClick() {
  clearTimeout(monT);
  monT = setTimeout(() => { nextVis(true); snd('click'); refreshPan(); }, 230); // ждём: вдруг двойной клик
}
function swapNeon() {
  const old = el && el.querySelector('.dk-neon'); if (!old) return;
  const tmp = document.createElement('div'); tmp.innerHTML = neonHtml();
  const nw = tmp.firstElementChild; if (!nw) return;
  nw.classList.add('dk-on'); old.replaceWith(nw); C.neon = nw;
  buildGlow();
}

/* ================= панель «Стол» в верхней полосе уголка ================= */
let pan = null;
function ensureBarBtn() {
  const bar = root && root.querySelector('.rm-bar');
  if (!bar || bar.querySelector('.dk-barbtn')) return;
  const b = document.createElement('button');
  b.className = 'dk-barbtn' + (pan ? ' on' : '');
  b.innerHTML = `<span>🖥</span>${E('Стол')}`;
  b.onclick = e => { e.stopPropagation(); pan ? closePan() : openPan(); };
  bar.appendChild(b);
  if (!bar._dk) { bar._dk = 1; bar.addEventListener('click', e => { if (e.target.closest('[data-p]') && pan) closePan(true); }, true); }
}
function openPan() {
  if (!root) return;
  const other = root.querySelector('.rm-pan:not(.dk-pan)');
  if (other && !other.hidden) { const x = other.querySelector('.pan-x'); if (x) x.click(); }
  pan = document.createElement('div'); pan.className = 'rm-pan dk-pan';
  root.appendChild(pan); root.classList.add('pan');
  refreshPan();
  const b = root.querySelector('.dk-barbtn'); if (b) b.classList.add('on');
  window.dispatchEvent(new Event('resize'));
}
function closePan(keepPanClass) {
  if (!pan) return;
  pan.remove(); pan = null;
  const b = root && root.querySelector('.dk-barbtn'); if (b) b.classList.remove('on');
  if (!keepPanClass && root) { const other = root.querySelector('.rm-pan:not(.dk-pan)'); if (!other || other.hidden) root.classList.remove('pan'); window.dispatchEvent(new Event('resize')); }
}
function refreshPan() {
  if (!pan) return;
  const opt = (key, map) => `<div class="pk-list">${Object.entries(map).map(([k, n]) => `<button data-set="${key}" data-v="${k}" class="${cfg[key] === k ? 'on' : ''}">${E(n)}</button>`).join('')}</div>`;
  const tog = (key, ic, n) => `<button data-tog="${key}" class="${cfg[key] ? 'on' : ''}">${ic} <span>${E(n)}</span></button>`;
  pan.innerHTML = `<div class="pan-h"><b>${E('Стол')}</b><button class="pan-x" title="${E('Закрыть')}">✕</button></div>
    <div class="pk-list">${tog('on', '🖥', 'Стол со штуками')}</div>
    ${cfg.on ? `<h4>${E('Что на столе')}</h4>${opt('top', TOPS)}
    ${cfg.top === 'board' ? `<h4>${E('Набор фигурок')}</h4>${opt('board', BOARDS)}` : `<h4>${E('Монитор')}</h4>${opt('mon', MONS)}`}
    ${cfg.top === 'pc' && cfg.mon !== 'none' ? `<h4>${E('Визуализация')}</h4>${opt('vis', Object.assign({ auto: 'Сама по трекам' }, VIS))}
    <h4>${E('Мини-игра под музыку')}</h4>${opt('vis', GAMES)}` : ''}
    <h4>${E('Что стоит')}</h4><div class="pk-list">${tog('fish', '🐠', 'Аквариум')}${tog('plasma', '🔮', 'Плазменный шар')}${tog('lava', '🫧', 'Лава-лампа')}${tog('sub', '🔊', 'Сабвуфер')}</div>
    ${cfg.plasma ? `<h4>${E('Плазменный шар')}</h4><div class="dk-lcols">${PLCOL.map(([h, n], i) => `<button data-plc="${i}" title="${E(trR(n))}" class="${cfg.plCol === i ? 'on' : ''}" style="--c:${h < 0 ? '#ff4a6a' : `hsl(${h},90%,62%)`};--c2:${h < 0 ? '#4a8aff' : `hsl(${h},70%,22%)`}"></button>`).join('')}</div>` : ''}
    ${cfg.lava ? `<h4>${E('Лава-лампа')}</h4><div class="dk-lcols">${LAVA.map((c, i) => `<button data-lava="${i}" class="${cfg.lavaCol === i ? 'on' : ''}" style="--c:${c[0]};--c2:${c[1]}"></button>`).join('')}<button data-lavaon="1" class="dk-lon ${cfg.lavaOn ? 'on' : ''}">${E(cfg.lavaOn ? 'Включена' : 'Выключена')}</button></div>` : ''}
    <h4>${E('Стол')}</h4><div class="pk-list">${Object.entries(WOOD_NAME).map(([k, n]) => `<button data-set="wood" data-v="${k}" class="${cfg.wood === k ? 'on' : ''}"><i class="swt" style="background:${WOODS[k].front}"></i>${E(n)}</button>`).join('')}</div>` : ''}
    <h4>${E('Часы на стене')}</h4>${opt('clock', CLOCKS)}
    <h4>${E('Неоновая вывеска')}</h4><div class="pk-list" data-noi18n>${tog('neon', '💡', trR('На стене'))}${cfg.neon ? NEON.map(([t, c], i) => `<button data-neon="${i}" class="${cfg.neonV === i ? 'on' : ''}" style="color:${c}">${t === 'LEAF' ? '🌿' : E(t)}</button>`).join('') : ''}</div>
    <p class="pan-tip">${E(trR('Клик по монитору — другая визуализация, двойной клик — на весь экран. Клик по аквариуму — покормить рыбок. Наведи мышь на плазменный шар — молнии потянутся к ней. Клик по лава-лампе или вывеске меняет цвет.'))}</p>
    <p class="pan-tip">${E(trR('Клик по клавиатуре на столе — поиграть самому в игру с монитора.'))}</p>
    <p class="pan-tip">${E(trR('Управление: шутер — WASD, стрелки или мышь, огонь — пробел или клик; платформер — стрелки, пробел и X; RPG — пробел и цифры 1–6. Esc — выход из игры.'))}</p>
    <p class="pan-tip">${E(trR('Правый клик по предмету на столе убирает его.'))}</p>
    <p class="pan-tip">${E(trR('Клик по кружке — глоток чая, пустую можно долить. Перетащи альбом с полки на верхний ящик тумбы — он сохранится там, а не выбросится.'))}</p>
    ${cfg.on && cfg.top === 'board' ? `<p class="pan-tip">${E(trR('Клик по кубикам — бросок, клик по фигурке — она подпрыгнет. Под музыку фигурки ходят по очереди.'))}</p>` : ''}
    <p class="pan-tip">${E(trR('Под музыку рыбки танцуют хороводом, пузыри идут в такт, сабвуфер качает бас. Без музыки — просто плавают.'))}</p>`;
  pan.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('pan-x')) return closePan();
    let rb = false;
    if (b.dataset.tog) { cfg[b.dataset.tog] = !cfg[b.dataset.tog]; rb = true; }
    else if (b.dataset.set) {
      cfg[b.dataset.set] = b.dataset.v; rb = b.dataset.set !== 'vis' && b.dataset.set !== 'clock'; if (b.dataset.set === 'vis') VZ.flash = 1;
      // старый ламповый — MMO-сценка, новый монитор/ноутбук — шутер
      if (b.dataset.set === 'clock') { clockApply(); }
      if (b.dataset.set === 'mon') { if (cfg.mon === 'crt') { cfg.vis = 'mmo'; VZ.flash = 1; } else if (cfg.vis === 'mmo') { cfg.vis = 'fps'; VZ.flash = 1; } }
    }
    else if (b.dataset.plc) { cfg.plCol = +b.dataset.plc; PL.flash = 1; snd('zap'); }
    else if (b.dataset.lava) cfg.lavaCol = +b.dataset.lava;
    else if (b.dataset.lavaon) cfg.lavaOn = !cfg.lavaOn;
    else if (b.dataset.neon) { cfg.neonV = +b.dataset.neon; saveCfg(); snd('buzz'); swapNeon(); refreshPan(); return; }
    else return;
    saveCfg(); snd('click');
    if (rb) { rebuild(); for (const k in JOBS) JOBS[k].last = 0; }
    refreshPan();
  };
}

/* ================= WebGL-версия уголка (Room3D, three.js): стол рисуется в общей 3D-сцене ================= */
// В режиме #room.r3d наш DOM прячется (CSS), но холсты (экран, вода, плазма, лава, кружка, клавиши) продолжают
// рисоваться теми же задачами планировщика — в 3D они идут текстурами, needsUpdate только после перерисовки.
const D3 = { on: false, R: null, g: null, tex: [], mats: [], geos: [], cnt: {}, unFrame: null, objs: {}, glows: [], minis: [], dice: [], drw: null, drwT: 0, drwOpen: 0, jump: new Map(), lastMon: 0 };
function d3Ready() { const R = window.Room3D; return !!(R && R.ready && R.scene && root && root.classList.contains('r3d')); }
function d3Free() {
  if (D3.g && D3.R) D3.R.remove(D3.g);
  for (const o of [...D3.tex, ...D3.mats, ...D3.geos]) try { o.dispose(); } catch (e) {}
  D3.tex = []; D3.mats = []; D3.geos = []; D3.g = null; D3.objs = {}; D3.glows = []; D3.minis = []; D3.dice = []; D3.drw = null; D3.jump.clear();
}
function d3Build() {
  d3Free();
  if (!d3Ready() || !el) { D3.on = false; return; }
  const R = D3.R = window.Room3D, T = R.THREE, g = D3.g = new T.Group(); D3.on = true;
  const M = o => { const m = typeof o === 'object' && !(o instanceof T.Texture) ? new T.MeshLambertMaterial(o) : new T.MeshLambertMaterial({ color: o }); D3.mats.push(m); return m; };
  const MB = o => { const m = new T.MeshBasicMaterial(o); D3.mats.push(m); return m; };
  const TX = c => { const t = R.texCanvas(c); D3.tex.push(t); return t; };
  const BX = (x, y, z, w, h, d, m, par) => { const b = R.box(x, y, z, w, h, d, m); D3.geos.push(b.geometry); (par || g).add(b); return b; };
  // плоскость в CSS-координатах: (x, y) — левый верхний угол, z — глубина; по умолчанию смотрит на зрителя
  const PLN = (x, y, z, w, h, m, par, rotX) => { const ge = new T.PlaneGeometry(w, h); D3.geos.push(ge); const p = new T.Mesh(ge, m);
    if (rotX) { p.rotation.x = -Math.PI / 2; R.at(p, x + w / 2, y, z + h / 2); } else R.at(p, x + w / 2, y + h / 2, z); (par || g).add(p); return p; };
  // клики по нашим 3D-предметам; помечаем событие, чтобы запасной обработчик не сработал второй раз
  const pick = (obj, h) => { obj.userData.dk = 1; return R.pickable(obj, { down: h.down && ((e, hit) => { e._dk = 1; h.down(e, hit); }), click: h.click && ((e, hit) => { e._dk = 1; h.click(e, hit); }) }); };
  d3BindFallback(R);
  const shadow = o => { if (R.level === 2) { o.castShadow = true; o.receiveShadow = true; } return o; };
  const w = WOODS[cfg.wood], game = cfg.top === 'board';
  const mTop = M(w.top), mFront = M(w.front), mSide = M(w.side), mLeg = M(w.leg), mEdge = M(w.edge), mDark = M(0x16151a), mMetal = M(0x9aa0a8);
  // ---- рабочий стол: неон и кружка висят и без стола
  if (cfg.on) {
    shadow(BX(D.x, D.y, D.z, D.w, D.th, D.d, [mSide, mSide, mTop, mSide, mEdge, mSide]));
    for (const z of [D.z + 10, D.z + D.d - 34]) BX(D.x + 12, D.y + D.th, z, 22, D.floor - D.y - D.th, 22, mLeg);
    BX(D.x + 12, D.y + 150, D.z + 22, 10, 12, D.d - 56, mLeg);
    const ped = { x: D.x + D.w - 156, w: 146, d: D.d - 30 };
    shadow(BX(ped.x, D.y + D.th, D.z + 14, ped.w, D.floor - D.y - D.th, ped.d, [mSide, mSide, mSide, mSide, mFront, mSide]));
    // нижние ящики (накладные фасады с ручками) и проём верхнего
    const fz = D.z + 14 + ped.d;
    for (const i of [1, 2]) { BX(ped.x + 8, D.y + D.th + 8 + i * 112, fz, 130, 100, 1.5, mFront); BX(ped.x + 8 + 42, D.y + D.th + 8 + i * 112 + 14, fz + 1.5, 46, 7, 3, mMetal); }
    BX(ped.x + 8, D.y + D.th + 8, fz - 2, 130, 100, 2.2, M(0x0e0906));
    // верхний ящик: фасад + лоток с альбомами, выдвигается по z
    const dg = D3.drw = new T.Group(); g.add(dg);
    const dz = DRW.z + 1.5;
    const front = BX(DRW.x, DRW.y, dz, DRW.w, DRW.h, 3, mFront, dg); BX(DRW.x + 42, DRW.y + 14, dz + 3, 46, 7, 3, mMetal, dg);
    BX(DRW.x, DRW.y + 44, dz - DRW.d, DRW.w, 4, DRW.d, M(0x3a2a1d), dg);
    BX(DRW.x, DRW.y + 10, dz - DRW.d, 4, 38, DRW.d, mSide, dg); BX(DRW.x + DRW.w - 4, DRW.y + 10, dz - DRW.d, 4, 38, DRW.d, mSide, dg);
    const n = (cfg.drawer || []).length;
    if (n) { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#ffe36e'; x.beginPath(); x.arc(32, 32, 30, 0, TAU); x.fill(); x.fillStyle = '#6a4b00'; x.font = '700 34px system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(Math.min(99, n)), 32, 34);
      PLN(DRW.x + DRW.w - 32, DRW.y + DRW.h - 32, dz + 3.2, 22, 22, MB({ map: TX(c), transparent: true }), dg); }
    (cfg.drawer || []).slice(0, 8).reverse().forEach((k, i, arr) => {
      const r = drwRec(k) || { name: '?' }, nn = arr.length - 1 - i;
      const m = M({ color: r.cov ? 0xffffff : new T.Color().setHSL(hash2(r.name.length, 7), .45, .4) });
      if (r.cov) R.texUrl(base() + '/cover/' + encodeURIComponent(r.cov), t => { m.map = t; m.needsUpdate = true; });
      const p = PLN(DRW.x + 10 + (hash2(nn, 3) * 54 | 0), DRW.y - 16 - (hash2(nn, 6) * 6 | 0), dz - 70 + i * 8, 56, 56, m, dg);
      p.rotation.z = (hash2(nn, 5) - .5) * .14;
    });
    pick(dg, { down: e => { if (e.button === 0) { e.stopPropagation && e.stopPropagation(); drawerMenu(e); } } });
    if (R.addDrop) try { R.addDrop('drawer', front, { hover: on => { D3.drwHover = on; } }); } catch (e) {}
    if (game) d3Board(T, R, g, M, MB, TX, BX, PLN, pick);
    else d3Pc(T, R, g, M, MB, TX, BX, PLN, pick, mDark, mMetal);
    // аквариум: подставка, вода (два холста), стекло, крышка
    if (cfg.fish && C.water) {
      const t = TANK, G2 = new T.Group(); g.add(G2);
      BX(t.x - 1, t.y + t.h, t.z - 1, t.w + 2, 10, t.d + 2, mDark, G2);
      D3.objs.water = PLN(t.x + 4, t.y + 3, t.z + 4, t.w - 8, t.h - 4, MB({ map: TX(C.water) }), G2);
      if (C.water2) D3.objs.water2 = PLN(t.x + 4, t.y + 3, t.z + t.d * .55, t.w - 8, t.h - 4, MB({ map: TX(C.water2), transparent: true, depthWrite: false }), G2);
      PLN(t.x + 2, t.y + t.h - .5, t.z + 2, t.w - 4, t.d - 4, M(0xb89c66), G2, true);
      D3.objs.tside = BX(t.x + t.w - 3, t.y, t.z + 2, 1, t.h, t.d - 4, M(0x2f6f8f), G2);
      BX(t.x, t.y, t.z, t.w, t.h, t.d, MB({ color: 0xa8dcef, transparent: true, opacity: .13, depthWrite: false }), G2);
      BX(t.x - 3, t.y - 12, t.z - 3, t.w + 6, 12, t.d + 6, mDark, G2);
      pick(G2, { down: (e, hit) => { if (e.button === 2) return removeItem('fish'); const u = hit && hit.point ? clamp((hit.point.x - t.x) / t.w, 0, 1) : .5; if (Math.random() < .3) { snd('tap'); scare(); } else feed(u * TW); } });
    }
    if (cfg.lava && C.lava) { const p = PLN(LAVAL.x, LAVAL.y, LAVAL.z, LAVAL.w, LAVAL.h, MB({ map: TX(C.lava), transparent: true, depthWrite: false })); D3.objs.lava = p;
      pick(p, { down: e => { if (e.button === 2) return; cfg.lavaCol = (cfg.lavaCol + 1) % LAVA.length; saveCfg(); snd('click'); refreshPan(); } }); }
    if (cfg.plasma && C.plasma) { const p = PLN(PLASMA.x, PLASMA.y, PLASMA.z, PLASMA.w, PLASMA.h, MB({ map: TX(C.plasma), transparent: true, depthWrite: false })); D3.objs.plasma = p;
      pick(p, { down: e => { if (e.button === 2) return removeItem('plasma'); plNext(); } }); }
    if (cfg.sub) {
      const s = SUB.s, G3 = new T.Group(); g.add(G3);
      shadow(BX(SUB.x, SUB.y, SUB.z, s, s, s - 10, [M(0x1c1b20), M(0x1c1b20), M(0x25242a), M(0x1c1b20), M(0x161519), M(0x1c1b20)], G3));
      const cg = new T.CircleGeometry(39, 28); D3.geos.push(cg); const cone = new T.Mesh(cg, M(0x2a2a30)); R.at(cone, SUB.x + s / 2, SUB.y + s * .46, SUB.z + s - 10 + .3); G3.add(cone); D3.objs.cone = cone;
      const dg2 = new T.CircleGeometry(12, 20); D3.geos.push(dg2); const dust = new T.Mesh(dg2, M(0x45454f)); dust.position.z = .3; cone.add(dust);
      pick(G3, { down: e => { if (e.button === 2) return removeItem('sub'); snd('tap'); } });
    }
  }
  // ---- неон на стене
  if (cfg.neon) {
    const c = neonCanvas(), p = PLN(NEONP.x, NEONP.y, 6, NEONP.w, NEONP.h, MB({ map: TX(c), transparent: true, depthWrite: false }));
    D3.objs.neon = p;
    pick(p, { down: e => { if (e.button === 2) return removeItem('neon'); cfg.neonV = (cfg.neonV + 1) % NEON.length; saveCfg(); snd('buzz'); swapNeon(); refreshPan(); } });
  }
  // ---- кружка на тумбе уголка
  if (C.mug) { const mp = mugPos(), p = PLN(mp.x, mp.y, mp.z, MUG.w, MUG.h, M({ map: TX(C.mug), transparent: true, depthWrite: false })); D3.objs.mug = p;
    pick(p, { down: e => { if (e.button === 0) teaClick(); } });
    if (C.steam) D3.objs.steam = PLN(mp.x + STM.dx, mp.y + STM.dy, mp.z + .6, STM.w, STM.h, M({ map: TX(C.steam), transparent: true, depthWrite: false })); }
  // ---- свечение: плоские пятна на стене (аддитивно, без источников света — дёшево)
  const gc = document.createElement('canvas'); gc.width = gc.height = 64; const gx = gc.getContext('2d'), gr = gx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); gx.fillStyle = gr; gx.fillRect(0, 0, 64, 64);
  const gt = TX(gc);
  const glow = (k, x, y, rx, ry) => { const m = MB({ map: gt, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0 }); const p = PLN(x - rx, y - ry, 1.5, rx * 2, ry * 2, m); p.renderOrder = -1; D3.glows.push({ k, m }); };
  if (!lowfx()) {
    if (cfg.on && !game && cfg.mon !== 'none') { const m = MON[cfg.mon]; glow('mon', m.x + m.w / 2, m.y + m.h / 2, 260, 190); }
    if (cfg.on && cfg.fish) glow('tank', TANK.x + TANK.w / 2, TANK.y + TANK.h / 2, 200, 160);
    if (cfg.on && cfg.lava) glow('lava', LAVAL.x + LAVAL.w / 2, LAVAL.y + 70, 120, 160);
    if (cfg.on && cfg.plasma) glow('plasma', PLASMA.x + PLASMA.w / 2, PLASMA.y + PCY, 100, 100);
    if (cfg.neon) glow('neon', NEONP.x + NEONP.w / 2, NEONP.y + NEONP.h / 2, 230, 130);
  }
  R.add(g);
  for (const k in JOBS) D3.cnt[k] = -1;
  if (!D3.unFrame) D3.unFrame = R.onFrame(d3Frame);
}
function d3Pc(T, R, g, M, MB, TX, BX, PLN, pick, mDark, mMetal) {
  const lap = cfg.mon === 'laptop';
  if (!lap) {
    PLN(KB.x - 14, D.y - .4, KB.z - 10, KB.w + 28, KB.d + 20, M(0x1f2330), g, true);
    BX(KB.x, KB.y, KB.z, KB.w, 8, KB.d, M(0x1d1c22));
    const kc = C.kb && C.kb.find(c => !c.classList.contains('lap')); if (kc) D3.objs.kb = PLN(KB.x, KB.y - .1, KB.z, KB.w, KB.d, MB({ map: TX(kc) }), g, true); if (kc) pick(D3.objs.kb, { down: e => { if (e.button === 0 || e.button === 2) kbPlay(); } });
  }
  BX(lap ? 1524 : KB.x + KB.w + 22, D.y - 7, KB.z + 8, 20, 7, 30, M(0x26252c));
  if (cfg.mon === 'none') return;
  const m = MON[cfg.mon], G = new T.Group(); g.add(G);
  const scr = C.scr ? MB({ map: TX(C.scr) }) : MB({ color: 0x000000 });
  if (cfg.mon === 'lcd') {
    BX(m.x + m.w / 2 - 48, D.y - 6, m.z - 26, 96, 6, 64, M(0x2a2a30), G);
    BX(m.x + m.w / 2 - 9, m.y + m.h - 8, m.z - 14, 18, D.y - 6 - m.y - m.h + 8, 12, M(0x33333a), G);
    BX(m.x, m.y, m.z, m.w, m.h, 12, [M(0x141418), M(0x141418), M(0x141418), M(0x141418), M(0x0d0d10), M(0x25252b)], G);
    D3.objs.scr = PLN(m.x + 7, m.y + 7, m.z + 12.2, m.w - 14, m.h - 20, scr, G);
  } else if (cfg.mon === 'crt') {
    const b1 = M(0xd9d2c0), b2 = M(0xcbc3ae), b3 = M(0xbdb49d);
    BX(m.x + 20, D.y - 12, m.z - 70, m.w - 40, 12, 108, b3, G);
    BX(m.x + 26, m.y + 16, m.z - 72, m.w - 52, m.h - 36, 74, [b3, b3, b2, b3, b3, b3], G);
    BX(m.x, m.y, m.z, m.w, m.h, 40, [b2, b2, b2, b2, b1, b2], G);
    PLN(m.x + 15, m.y + 11, m.z + 40.1, m.w - 30, m.h - 36, M(0x8e866f), G);
    D3.objs.scr = PLN(m.x + 20, m.y + 16, m.z + 40.4, m.w - 40, m.h - 46, scr, G);
    const led = PLN(m.x + m.w - 40, m.y + m.h - 14, m.z + 40.2, 4, 4, MB({ color: 0x45ff7a }), G); led.renderOrder = 1;
  } else {
    const silver = M(0xaeb4bc);
    BX(m.x, D.y - 7, m.z - 4, m.w, 7, 112, [M(0x9aa0a8), M(0x9aa0a8), silver, M(0x9aa0a8), M(0x8d939b), M(0x9aa0a8)], G);
    const kc = C.kb && C.kb.find(c => c.classList.contains('lap')); if (kc) D3.objs.kb = PLN(m.x + 6, D.y - 7.1, m.z + 4, m.w - 12, 56, MB({ map: TX(kc) }), G, true); if (kc) pick(D3.objs.kb, { down: e => { if (e.button === 0 || e.button === 2) kbPlay(); } });
    PLN(m.x + m.w / 2 - 30, D.y - 7.1, m.z + 66, 60, 34, M(0x9ea4ac), G, true);
    const lid = new T.Group(); R.at(lid, m.x, D.y - 7, m.z - 2); lid.rotation.x = -14 * Math.PI / 180; G.add(lid);
    const lb = R.box(0, -m.h, 0, m.w, m.h, 5, [M(0xa9afb7), M(0xa9afb7), M(0xa9afb7), M(0xa9afb7), M(0x121216), M(0xc7ccd3)]); D3.geos.push(lb.geometry); lid.add(lb);
    D3.objs.scr = PLN(8, -m.h + 9, 5.2, m.w - 16, m.h - 18, scr, lid);
  }
  pick(G, { down: e => { if (e.button === 2) return removeItem('mon'); },
    click: e => { if (e.button) return; const now = performance.now(); if (now - D3.lastMon < 320) { clearTimeout(monT); openFull(); D3.lastMon = 0; } else { D3.lastMon = now; monClick(); } } });
}
function d3Board(T, R, g, M, MB, TX, BX, PLN, pick) {
  const set = BSET[cfg.board] ? cfg.board : 'grim', y = D.y;
  BX(BRD.x, y - BRD.h, BRD.z, BRD.w, BRD.h, BRD.d, M(0x1a1714));
  const bt = el.querySelector('.dk-btex'); if (bt) PLN(BRD.x, y - BRD.h - .2, BRD.z, BRD.w, BRD.d, M({ map: TX(bt) }), g, true);
  for (const d of el.querySelectorAll('.dk-mini')) {
    const cv = d.querySelector('canvas'); if (!cv) continue;
    const wr = d.closest('.g3'), m = /translate3d\(([-\d.]+)px,\s*([-\d.]+)px,\s*([-\d.]+)px\)/.exec(wr ? wr.style.transform : ''); if (!m) continue;
    const w = parseFloat(d.style.width), h = parseFloat(d.style.height);
    const p = PLN(+m[1], +m[2], +m[3], w, h, M({ map: TX(cv), transparent: true, alphaTest: .4 }));
    p.userData.y0 = p.position.y; p.userData.dom = d;
    if (!d.classList.contains('dk-bust') && BD.minis.includes(d)) D3.minis.push(p);
    pick(p, { down: e => { if (e.button) return; snd('tap'); D3.jump.set(p, performance.now()); } });
  }
  BX(1486, y - 6, 112, 20, 6, 28, M(0x7a1f22)); BX(1462, y - 4.5, 158, 28, 3, 18, [M(0xddd2b8), M(0xddd2b8), M(0xe9dfc6), M(0xddd2b8), M(0xddd2b8), M(0xddd2b8)]);
  const dc = { grim: ['#e8e2d0', '#7a1f22'], metro: ['#2b2b2b', '#e8c35a'], lich: ['#cfe8ff', '#1d3a5a'], fun: ['#ff5a5a', '#fff'] }[set];
  const face = n => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.fillStyle = dc[0]; x.fillRect(0, 0, 32, 32); x.fillStyle = dc[1]; for (const [u, v] of PIPS[n]) { x.beginPath(); x.arc(u * 32, v * 32, 3.6, 0, TAU); x.fill(); } return M({ map: TX(c) }); };
  const faces = [1, 6, 2, 5, 3, 4].map(face); // +x −x +y −y +z −z
  for (const [i, x, z] of [[0, 1340, 160], [1, 1354, 166]]) {
    const ge = new T.BoxGeometry(9, 9, 9); D3.geos.push(ge); const b = new T.Mesh(ge, faces); R.at(b, x + 4.5, y - 4.5, z + 4.5); g.add(b);
    b.rotation.set((BD.dice[i] % 4) * Math.PI / 2, 0, (BD.dice[i] % 3) * Math.PI / 2); D3.dice.push({ b, t: 0 });
    pick(b, { down: e => { if (!e.button) rollDice(true); } });
  }
}
function neonCanvas() {
  const [txt, col] = NEON[cfg.neonV], k = 2, c = document.createElement('canvas'); c.width = NEONP.w * k; c.height = NEONP.h * k;
  const x = c.getContext('2d'); x.scale(k, k); x.lineJoin = 'round'; x.lineCap = 'round';
  const big = txt.length <= 2, fs = big ? 86 : Math.min(58, 250 / (txt.length * .62));
  const stroke = (lw, st, a) => { x.globalAlpha = a; x.strokeStyle = st; x.lineWidth = lw;
    if (txt === 'LEAF') x.stroke(new Path2D(leafPath(NEONP.w / 2, NEONP.h * .76, 1.22)));
    else { x.font = `700 ${fs}px 'Trebuchet MS','Segoe UI',sans-serif`; x.textAlign = 'center'; x.strokeText(txt, NEONP.w / 2, NEONP.h / 2 + fs * .36); } };
  if (!lowfx()) { x.shadowColor = col; x.shadowBlur = 18; stroke(12, col, .25); x.shadowBlur = 0; stroke(8, col, .3); }
  stroke(txt === 'LEAF' ? 3.6 : 4.5, col, 1); stroke(1.3, '#ffffff', .9);
  return c;
}
function removeItem(k) {
  if (k === 'mon') cfg.mon = 'none'; else cfg[k] = false;
  saveCfg(); snd('click'); rebuild(); refreshPan();
  if (typeof toast === 'function') toast(trR('Убрано. Вернуть можно в панели «Стол».'));
}
const d3Col = { c: null };
function d3Frame(fr) {
  if (!D3.on || !D3.g || !visible) return;
  const T = D3.R.THREE, now = performance.now();
  // текстуры: только если задача планировщика реально перерисовала холст
  const up = (k, o) => { const j = JOBS[k]; if (o && j && j.n !== D3.cnt[k]) { D3.cnt[k] = j.n; o.material.map.needsUpdate = true; } };
  up('scr', D3.objs.scr); up('lv', D3.objs.lava); up('pl', D3.objs.plasma); up('mug', D3.objs.mug); if (D3.objs.steam && JOBS.mug.n !== D3.cnt.stm) { D3.cnt.stm = JOBS.mug.n; D3.objs.steam.material.map.needsUpdate = true; } up('kb', D3.objs.kb);
  if (D3.objs.water && JOBS.aq.n !== D3.cnt.aq) { D3.cnt.aq = JOBS.aq.n; D3.objs.water.material.map.needsUpdate = true; if (D3.objs.water2) D3.objs.water2.material.map.needsUpdate = true; }
  if (D3.objs.cone) { const s = 1 + (A.playing ? A.bass * .14 : 0); D3.objs.cone.scale.set(s, s, 1); }
  if (D3.objs.neon) D3.objs.neon.material.opacity = A.playing ? .45 + A.beatEnv * .55 : .9;
  // свечение — те же значения, что считает glowStep (цвет меняется редко, яркость по басу)
  if (!d3Col.c) d3Col.c = new T.Color();
  for (const o of D3.glows) { const a = GL[o.k + 'a'] || 0, col = GL[o.k + 'c']; if (col && o.col !== col) { o.col = col; try { o.m.color.setStyle(col.replace(/hsla\(([^,]+),([^,]+),([^,]+),[^)]+\)/, 'hsl($1,$2,$3)')); } catch (e) {} } o.m.opacity = a * .9; }
  // ящик: плавно выдвигается при открытии/наведении альбома
  if (D3.drw) { const dEl = drawerEl(), want = (dEl && (dEl.classList.contains('open') || dEl.classList.contains('drop'))) || D3.drwHover ? 104 : 0; D3.drwOpen += (want - D3.drwOpen) * Math.min(1, fr.dt * 9); D3.drw.position.z = D3.drwOpen; }
  // фигурки: подскок на долю (как в CSS-версии) и прыжок по клику
  for (const p of D3.minis) { const d = p.userData.dom; let dy = d && d._up ? 2.5 : 0; const t0 = D3.jump.get(p); if (t0) { const t = (now - t0) / 450; if (t >= 1) D3.jump.delete(p); else dy += Math.sin(Math.PI * Math.min(1, t * 1.6)) * 9 * (1 - t * .5); } p.position.y = p.userData.y0 + dy; }
  for (const o of D3.jump.keys()) if (!D3.minis.includes(o)) { const t = (now - D3.jump.get(o)) / 450; if (t >= 1) { D3.jump.delete(o); o.position.y = o.userData.y0; } else o.position.y = o.userData.y0 + Math.sin(Math.PI * Math.min(1, t * 1.6)) * 9; }
  for (const d of D3.dice) if (d.t) { const t = (now - d.t) / 550; if (t >= 1) { d.t = 0; d.b.rotation.set(d.rx, 0, d.rz); } else { d.b.rotation.y = (1 - t) * 6; d.b.position.y = d.y0 + Math.sin(Math.PI * t) * 12; } }
}
// ядро пока отдаёт в pick только клики по .rm-view/.rm-stage/.rm-world, а сам canvas .rm-gl пропускает — подстрахуемся
function d3BindFallback(R) {
  const v = root && root.querySelector('.rm-view'); if (!v || v._dk3) return; v._dk3 = 1;
  const go = kind => e => {
    if (e._dk || !D3.on || !e.target || !e.target.classList || !e.target.classList.contains('rm-gl')) return;
    const h = R.hitAt && R.hitAt(e.clientX, e.clientY); if (!h) return;
    let o = h.p.obj, mine = false; while (o) { if (o === D3.g) { mine = true; break; } o = o.parent; }
    if (mine && h.p.h[kind]) h.p.h[kind](e, h.hit);
  };
  v.addEventListener('pointerdown', go('down')); v.addEventListener('click', go('click'));
}
function d3Roll() { for (const d of D3.dice) { d.y0 = d.y0 == null ? d.b.position.y : d.y0; d.t = performance.now(); d.rx = (Math.random() * 4 | 0) * Math.PI / 2; d.rz = (Math.random() * 4 | 0) * Math.PI / 2; } }
// часы в 3D рисует ядро; если выбран не обычный циферблат — рисуем свой целиком (со стрелками)
function clockDraw3d(gx, S, d) {
  const skin = cfg.clock; if (!CLOCKS[skin] || skin === 'classic') return false;
  const k = S / 92; gx.save(); gx.setTransform(1, 0, 0, 1, 0, 0); gx.clearRect(0, 0, S, S);
  const tmp = clockDraw3d.c || (clockDraw3d.c = document.createElement('canvas')); tmp.width = tmp.height = S;
  BONG.sec = d.getSeconds(); clockDraw(tmp, skin, k, 92); BONG.sec = null; gx.drawImage(tmp, 0, 0);
  if (skin !== 'digital') {
    const R = S / 2, s = d.getSeconds(), m = d.getMinutes(), h = d.getHours() % 12;
    const col = skin === 'military' ? ['#eeead8', '#eeead8', '#ff4a2a'] : ['#1b130c', '#1b130c', '#8b1a1a'];
    const hand = (a, l, w, c) => { gx.strokeStyle = c; gx.lineWidth = w; gx.lineCap = 'round'; gx.beginPath(); gx.moveTo(R, R); gx.lineTo(R + Math.sin(a) * l, R - Math.cos(a) * l); gx.stroke(); };
    hand((h + m / 60) / 12 * TAU, R * .5, 5 * k, col[0]); hand((m + s / 60) / 60 * TAU, R * .72, 3.4 * k, col[1]); hand(s / 60 * TAU, R * .78, 1.4 * k, col[2]);
    gx.fillStyle = col[2]; gx.beginPath(); gx.arc(R, R, 3 * k, 0, TAU); gx.fill();
  }
  gx.restore(); return true;
}
function d3Sync() { const want = d3Ready(); if (want && (!D3.on || !D3.g || !D3.g.parent)) d3Build(); else if (!want && D3.on) { d3Free(); D3.on = false; } }
window.addEventListener('room3d-ready', () => setTimeout(d3Sync, 0));
window.addEventListener('room3d-off', () => { d3Free(); D3.on = false; });
window.addEventListener('room3d-quality', () => { if (D3.on) d3Build(); });

/* ================= связь с уголком ================= */
window.addEventListener('room-render', () => {
  if (loadCfgFromState()) { rebuild(); }
  setVisible(true); attach();
  bindClock(); clockApply();
  d3Sync();
});
window.addEventListener('room-hide', () => { setVisible(false); clockTimer(); closeClockMenu(); });
window.addEventListener('room-bar', () => ensureBarBtn());
window.addEventListener('mymusic-lowfx', () => { if (el) rebuild(); const c = clockFace() && clockFace().querySelector('canvas.dk-clk'); if (c) c.remove(); clockApply(); });
buildGlow();
if (window.Room.visible) { loadCfgFromState(); setVisible(true); }

window.RoomDesk = {
  surfaces: deskSurfaces, obstacles: deskObstacles, fishSpot, scare,
  feed: () => feed(rnd(20, TW - 20)),
  audio: () => ({ bass: A.bass, level: A.level, beat: A.beat, playing: A.playing, hue: A.hue, kick: A.kick, hat: A.hat, beatEnv: A.beatEnv, treb: A.treb }),
  setVis: v => { if (VIS[v] || GAMES[v] || v === 'auto') { if (playOn()) gameStopAll(); cfg.vis = v; saveCfg(); VZ.flash = 1; refreshPan(); } },
  cfg: () => Object.assign({}, cfg),
  clockDraw3d, d3: () => { let n = 0; if (D3.g) D3.g.traverse(o => { if (o.isMesh && o.visible) n++; }); return { on: D3.on, objs: D3.g ? D3.g.children.length : 0, meshes: n }; },
  clockMenu: e => clockMenu(e || { clientX: innerWidth - 200, clientY: 120 }), setClock,
  full: on => { if (on === false) closeFull(); else openFull(); }, play: on => gamePlay(on !== false), game: () => ({ fp: FP.p ? { play: FP.play, lvl: FP.lvl, hp: Math.round(FP.p.hp), x: +FP.p.x.toFixed(1), y: +FP.p.y.toFixed(1), w: FP.p.w, ents: FP.ents.length, dist: Math.floor((FP.far - FP.x0) * 2), boss: FP.ents.some(e => e.type === 'boss' && e.hp > 0), score: FP.score } : null, mmo: { play: MMO.play, lvl: MMO.lvl, hp: +MMO.hp.toFixed(2), kills: MMO.kills, gold: MMO.gold, dead: MMO.dead > 0 }, play: RG.play, score: RG.score, hp: RG.hero && RG.hero.hp, x: RG.hero && +RG.hero.x.toFixed(1), w: RG.hero && RG.hero.w, ents: RG.ents.length, boss: !!(RG.arena && RG.arena.on), nb: RG.nextBoss, ar: RG.arena && RG.arena.x0, bh: (RG.ents.find(e => e.type === "boss") || {}).hp }),
  cost: () => ({ jobs: Object.fromEntries(Object.entries(JOBS).map(([k, j]) => [k, +(j.ms || 0).toFixed(2)])), ms: +cost.toFixed(2), slow: +slow.toFixed(2), ext: performance.now() - extFrame < 250 })
};
// кот может загрузиться позже — дадим ему место у аквариума
window.addEventListener('room-cat', catSpots);
setTimeout(catSpots, 2000);
})();
