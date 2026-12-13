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
// шрифт у холста, который висит в странице, ставим только при изменении: каждая запись font заставляет Chrome пересчитать стили (лаги на play/pause)
const setFont = (x, f) => { if (x.__f !== f) { x.font = f; x.__f = f; } };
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
const DEF = { on: true, mon: 'lcd', vis: 'auto', fish: true, plasma: true, lava: true, lavaCol: 0, plCol: 0, lavaOn: true, neon: true, neonV: 0, sub: true, wood: 'walnut', top: 'pc', con: 'green', board: 'grim', drawer: [], tea: 1, clock: 'classic' };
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
const GAMES = { fps: 'Шутер', plat: 'Платформер', mmo: 'MMO-сценка', fight: 'Файтинг', slash: 'Слэшер', tds: 'Слэшер сверху', quest: 'Постап-RPG', beach: 'Пляж', forest: 'Лес', nest: 'Уголок в уголке', station: 'Станция', sea: 'Лачуга у моря' };
// прогулочные игры — отдельный модуль /room-walk.js (window.RoomWalk[mode] = { draw, play, setPlay })
const WALKS = ['beach', 'forest', 'station'], walkX = m => window.RoomWalk && window.RoomWalk[m];
/*store-lazy*/ // магазин игр (room-store.js) грузит модули игр сам и только когда игра нужна; без магазина — сразу, как раньше
const DK_LAZY = [], dkLater = f => DK_LAZY.push(f), dkEager = () => DK_LAZY.splice(0).forEach(f => { try { f(); } catch (e) {} });
if (!window.RoomStore && !document.querySelector('script[data-room-store]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/room-store.css'; l.dataset.roomStore = '1'; l.onerror = () => l.remove(); document.head.appendChild(l); const sc = document.createElement('script'); sc.src = '/room-store.js'; sc.dataset.roomStore = '1'; sc.onerror = () => { sc.remove(); dkEager(); }; document.head.appendChild(sc); }
setTimeout(() => { if (!window.RoomStore) dkEager(); }, 5000);
dkLater(() => { if (!window.RoomWalk && !document.querySelector('script[data-room-walk]')) { const sc = document.createElement('script'); sc.src = '/room-walk.js'; sc.dataset.roomWalk = '1'; sc.onerror = () => sc.remove(); document.head.appendChild(sc); } });
// «Лачуга у моря» — 3D-модуль /room-sea.js (three.js); пока не загрузился, работает старая плоская версия
dkLater(() => { if (!window.RoomSea && !document.querySelector('script[data-room-sea]')) { const sc = document.createElement('script'); sc.src = '/room-sea.js'; sc.dataset.roomSea = '1'; sc.onerror = () => sc.remove(); document.head.appendChild(sc); } });
// внешние игры монитора — отдельные модули других тредов. Одна строка на игру:
//   key: { src: '/room-x.js', glob: 'RoomX', name: 'Название', icon: '🎮', help: 'Управление' }
//   Карточка в магазине «Игротека» (room-store.js) — поле store в той же строке: /*store-doc*/
//     store: { genre: 'Жанр', desc: 'Абзац 1\n\nАбзац 2', tags: ['Экшен', '3D'], shots: ['/room-x-1.jpg', …], size: 0.4 /* МБ */, color: '#ff7a2f', dev: 'Кто сделал' }
//     Скрины 16:9 (960×540) регистрировать в своём .go как roomModules["/room-x-1.jpg"]. Игру грузит магазин только при запуске/демо и выгружает после:
//     по желанию дай window[glob].dispose() — остановить циклы, renderer.dispose() + forceContextLoss(), снять слушатели.
// Модуль отдаёт window[glob] = { draw(ctx2d, W, H, dt, big, env) → true/false, play, setPlay(on), ready }.
// Если игра «умерла» (window[glob + 'Dead'] или событие 'room-game-dead' {k}), она пропадает из меню до перезапуска.
const EXTG = {
  torso: { src: '/room-torso.js', glob: 'RoomTorso', name: 'Торсо', icon: '🦾', help: 'A/D — вбок, ПКМ/K — целиться, ЛКМ/J — огонь, R — перезарядка, F — пинок, Пробел — уворот', store: { genre: 'Хоррор-шутер', desc: 'Демо будущей игры «Торсо». Станция «Колыбель-9», где вывели Соборный штамм: люди слиплись в мясные комья, а Торсо, биоробот со съёмными руками и ногами, бежит по бесконечным коридорам и отстреливается.\n\nКонечности — это здоровье и управление. Оторвали ногу — скачешь, оторвали обе — ползёшь, без рук стрелять нечем. Новые руки и ноги снимаешь с тел прямо на бегу.\n\nВыстрел в долю музыки бьёт в полтора раза сильнее, а сердце Кома раскрывается в такт. Кончились капсулы — забег окончен. В меню — герои и мир будущей полной игры.', tags: ['Хоррор', 'Шутер', 'Ритм', 'Бесконечная', 'Демо'], shots: ['/room-store/torso-1.webp', '/room-store/torso-2.webp', '/room-store/torso-3.webp', '/room-store/torso-4.webp'], size: 1.4, color: '#a01828' } },
  fant: { src: '/room-fant.js', glob: 'RoomFant', name: 'Хлеб и сталь', icon: '🏰', help: 'WASD и мышь — ходить и смотреть, ЛКМ — удар, C — крадёшься, E — дверь, еда, сон' },
  city: { src: '/room-city.js', glob: 'RoomCity', name: 'Метеоград', icon: '☄️', help: 'Мышь или WASD — прицел, ЛКМ/Пробел — огонь, 1–5 — оружие, R — новый город' },
  cube: { src: '/room-cube.js', glob: 'RoomCube', name: 'Кубоостров', icon: '🧱', help: 'WASD — ходить, мышь — смотреть, ЛКМ — копать, ПКМ — ставить, E — крафт' },
};
const extX = m => EXTG[m] && window[EXTG[m].glob];
for (const k in EXTG) { const g = EXTG[k]; if (window[g.glob + 'Dead']) continue; GAMES[k] = g.name; dkLater(() => { if (!window[g.glob] && !document.querySelector(`script[data-room-ext="${k}"]`)) { const sc = document.createElement('script'); sc.src = g.src; sc.dataset.roomExt = k; sc.onerror = () => sc.remove(); document.head.appendChild(sc); } }); }
if (window.RoomSeaDead) delete GAMES.sea;
const BOARDS = { grim: 'Гримдарк-фантастика', metro: 'Метро после конца света', lich: 'Ледяной король-лич', fun: 'Просто прикольные фигурки' };
const TOPS = { pc: 'Компьютер', console: 'Игровая консоль', board: 'Настольная игра' };
const CONS = { green: 'Зелёная', blue: 'Синяя' };
const hasScr = () => (cfg.top === 'pc' && cfg.mon !== 'none') || cfg.top === 'console';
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
  if (!TOPS[cfg.top]) cfg.top = 'pc';
  if (!CONS[cfg.con]) cfg.con = 'green';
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
const TV = { x: 1316, y: 434, w: 196, h: 124, z: 70 }, CON = { x: 1352, z: 104, w: 96, h: 14, d: 44 }, PAD = { x: 1408, z: 152, w: 64, d: 34 };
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
  rbStep(now, dt);
}
// метроном игр: держит долю трека (фазовая подстройка по найденным ударам баса), без музыки — ровные 120 BPM.
// RB.n — номер доли (игры сравнивают со своим счётчиком), RB.ph — фаза 0..1, rbErr() — насколько нажатие близко к доле.
const RB = { per: 500, next: 0, n: 0, ph: 0, last: 0, dens: 0, onsets: [], energy: 0, tempo: 1 };
function rbStep(now, dt) {
  let per = A.playing ? A.period : 500;
  while (per < 330) per *= 2; while (per > 900) per /= 2;
  RB.per += (per - RB.per) * Math.min(1, dt * 2);
  if (!RB.next || RB.next < now - 2000) RB.next = now + RB.per;
  if (A.beat) { // подстраиваем фазу к реальному удару
    const e = now - RB.next, e2 = now - (RB.next - RB.per), err = Math.abs(e) < Math.abs(e2) ? e : e2;
    if (Math.abs(err) < RB.per * .4) RB.next += err * .35;
    RB.onsets.push(now);
  }
  if (A.hat > .6 && (!RB.onsets.length || now - RB.onsets[RB.onsets.length - 1] > 90)) RB.onsets.push(now);
  while (RB.onsets.length && RB.onsets[0] < now - 4000) RB.onsets.shift();
  RB.dens = RB.dens * .95 + (RB.onsets.length / 4) * .05; // ударов в секунду
  RB.energy = RB.energy * .97 + (A.playing ? A.level : 0) * .03;
  // темп игры: быстрее при быстром, громком и плотном треке (0.75…1.6)
  RB.tempo = A.playing ? clamp(.55 + (60000 / RB.per) / 240 + RB.energy * .5 + RB.dens * .04, .75, 1.6) : 1;
  while (now >= RB.next) { RB.last = RB.next; RB.next += RB.per; RB.n++; }
  RB.ph = clamp((now - RB.last) / RB.per, 0, 1);
}
function rbErr(now) { now = now || performance.now(); return Math.min(Math.abs(now - RB.last), Math.abs(RB.next - now)); } // мс до ближайшей доли
function rbHit(now) { const e = rbErr(now); return e < 70 ? 2 : e < 130 ? 1 : 0; } // 2 — точно в долю, 1 — в такт, 0 — мимо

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
  else if (cfg.top === 'console') h += consoleHtml();
  else if (!lap) {
    // коврик под клавиатуру
    h += at(KB.x - 14, D.y - .5, KB.z - 10, '<div class="dk-mat"></div>', '', 'rotateX(90deg)');
    // клавиатура с подсветкой
    h += at(KB.x, KB.y, KB.z, box(KB.w, 8, KB.d, { all: 'background:#1d1c22', top: 'background:#16151a', html: { top: `<canvas class="dk-keys" data-n="15" width="${KB.w}" height="${KB.d}"></canvas>` } }), 'dk-kb');
  }
  // мышь
  if (!game && cfg.top !== 'console') h += at(lap ? 1524 : KB.x + KB.w + 22, D.y - 7, KB.z + 8, box(20, 7, 30, { all: 'background:#26252c;border-radius:9px 9px 6px 6px', top: 'background:#2f2e36;border-radius:10px 10px 7px 7px', noback: true }) + '<i class="dk-mled"></i>', 'dk-mouse');
  if (!game && cfg.top !== 'console') h += monitorHtml();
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
// игровая консоль: телевизор на ножках, приставка (условная «зелёная» или «синяя», без логотипов) и геймпад — клик по нему = играть
function consoleHtml() {
  const m = TV, blue = cfg.con === 'blue';
  const scr = `<div class="dk-scr lcd tv"><canvas width="${Math.round((m.w - 10) * RS)}" height="${Math.round((m.h - 12) * RS)}"></canvas><i class="dk-glare"></i></div><i class="dk-pled"></i>`;
  let h = '';
  for (const fx of [26, m.w - 34]) h += at(m.x + fx, m.y + m.h - 2, m.z - 10, box(8, D.y - m.y - m.h + 2, 22, { all: 'background:#1c1c22', top: 'background:#2a2a32', noback: true }));
  h += at(m.x, m.y, m.z, box(m.w, m.h, 7, { all: 'background:#121216', back: 'background:#1d1d24', front: 'background:#08080a', html: { front: scr } }), 'dk-mon tv');
  const c = CON, top = blue ? 'background:linear-gradient(90deg,#f2f3f6 0 40%,#16171c 40% 60%,#f2f3f6 60%)' : 'background:radial-gradient(circle at 50% 50%,#2a3a2c 0 9px,#14ff6a 9px 11px,#0d0f0e 11px 17px,#161917 17px)',
    front = blue ? 'background:linear-gradient(90deg,#e8e9ee 0 40%,#101116 40% 60%,#e8e9ee 60%)' : 'background:#121413';
  h += at(c.x, D.y - c.h, c.z, box(c.w, c.h, c.d, { all: blue ? 'background:#e2e4ea' : 'background:#101211', top, front, html: { front: `<i class="dk-conled ${blue ? 'b' : 'g'}"></i>` }, noback: true }), 'dk-con');
  h += at(PAD.x, D.y - PAD.d * .45 - .8, PAD.z, `<canvas class="dk-padc" width="${PAD.w * 3}" height="${PAD.d * 3}" style="width:${PAD.w}px;height:${PAD.d}px"></canvas>`, 'dk-kb dk-pad', 'rotateX(64deg)');
  return h;
}
function padDraw(cv) { // геймпад сверху: корпус с ручками, стики, крестовина, четыре кнопки
  const x = cv.getContext('2d'), W = cv.width, H = cv.height, blue = cfg.con === 'blue', k = W / 64;
  x.clearRect(0, 0, W, H); x.save(); x.scale(k, k);
  const body = blue ? '#1d1f26' : '#17191a', edge = blue ? '#2c2f38' : '#24282a';
  x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.ellipse(32, 19, 30, 14, 0, 0, TAU); x.fill();
  x.fillStyle = body; x.beginPath(); x.moveTo(12, 6); x.lineTo(52, 6); x.quadraticCurveTo(62, 6, 62, 18); x.quadraticCurveTo(63, 32, 54, 32); x.quadraticCurveTo(48, 32, 44, 24); x.lineTo(20, 24); x.quadraticCurveTo(16, 32, 10, 32); x.quadraticCurveTo(1, 32, 2, 18); x.quadraticCurveTo(2, 6, 12, 6); x.fill();
  x.strokeStyle = edge; x.lineWidth = 1; x.stroke();
  if (blue) { x.fillStyle = '#2a2d36'; x.fillRect(24, 8, 16, 9); x.fillStyle = '#3a8aff'; x.fillRect(24, 7, 16, 1.4); }
  else { x.fillStyle = '#14ff6a'; x.beginPath(); x.arc(32, 12, 3, 0, TAU); x.fill(); x.fillStyle = '#0a2a14'; x.beginPath(); x.arc(32, 12, 1.6, 0, TAU); x.fill(); }
  const stick = (cx, cy) => { x.fillStyle = '#0b0c0e'; x.beginPath(); x.arc(cx, cy, 4.2, 0, TAU); x.fill(); x.fillStyle = '#3a3d44'; x.beginPath(); x.arc(cx, cy, 3, 0, TAU); x.fill(); };
  stick(blue ? 23 : 15, blue ? 21 : 14); stick(blue ? 41 : 39, 21);
  const dx = blue ? 13 : 23, dy = blue ? 14 : 21; x.fillStyle = '#2e3138'; x.fillRect(dx - 4, dy - 1.3, 8, 2.6); x.fillRect(dx - 1.3, dy - 4, 2.6, 8);
  const cols = blue ? ['#cfd3dc', '#cfd3dc', '#cfd3dc', '#cfd3dc'] : ['#3ccf6a', '#e2484a', '#3a7aff', '#f2c23a'];
  [[51, 17.5], [55, 13.5], [47, 13.5], [51, 9.5]].forEach(([bx, by], i) => { x.fillStyle = cols[i]; x.beginPath(); x.arc(bx, by + 1.5, 1.9, 0, TAU); x.fill(); });
  x.restore();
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
  el.innerHTML = neonHtml() + mugHtml() + (cfg.on ? deskHtml() : '') + hintHtml();
  C.scr = el.querySelector('.dk-scr canvas');
  C.water = el.querySelector('.dk-water canvas'); C.water2 = el.querySelector('.dk-water2 canvas');
  C.mug = el.querySelector('.dk-mug canvas'); C.mugX = C.mug ? C.mug.getContext('2d') : null; C.steam = el.querySelector('.dk-mug canvas.dk-steam'); C.steamX = C.steam ? C.steam.getContext('2d') : null;
  C.lava = el.querySelector('.dk-lava canvas'); C.plasma = el.querySelector('.dk-plasma canvas');
  for (const k of ['scr', 'water', 'water2', 'lava', 'plasma']) C[k + 'X'] = C[k] ? C[k].getContext('2d') : null;
  { const pc = el.querySelector('.dk-padc'); if (pc) padDraw(pc); }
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
  const x = c.getContext('2d'), R = S / 2; x.__f = null; x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, S, S);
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
    setFont(x, `700 21px Consolas,'Courier New',monospace`);
    x.fillStyle = 'rgba(80,255,150,.08)'; x.fillText('88:88', 0, -2);
    x.fillStyle = '#5dffa0'; x.shadowColor = 'rgba(93,255,160,.6)'; x.shadowBlur = lowfx() ? 0 : 4;
    if (bongOn()) { x.fillStyle = bongBlink() ? '#5dff6a' : 'rgba(93,255,106,.12)'; x.shadowColor = 'rgba(93,255,106,.9)'; x.fillText(' 4:20', 0, -2); }
    else x.fillText(hh + (d.getSeconds() % 2 ? ' ' : ':') + mm, 0, -2);
    x.shadowBlur = 0;
    setFont(x, `700 8px Consolas,monospace`); x.fillStyle = '#3fd383'; x.fillText(ss, 0, 14);
    setFont(x, `600 5px Consolas,monospace`); x.fillStyle = 'rgba(93,255,160,.55)';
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
    if (hasScr()) { const m = cfg.top === 'console' ? TV : MON[cfg.mon]; add('mon', m.x + m.w / 2, m.y + m.h / 2, 20, 260, 190); }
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
  if (GAMES[mode]) { drawGame(mode, x, W, H, dt, big, mode === 'mmo' || mode === 'fps' || mode === 'plat' || mode === 'quest' || mode === 'nest' || mode === 'sea' || !!EXTG[mode] ? 26 * (big ? Math.min(s, 2.4) : s) : 0); drawHud(x, W, H, dt, big, s, mode); return; }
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
  setFont(x, `${(big ? 9 : 11) * s}px Consolas, 'Courier New', monospace`); x.textBaseline = 'middle';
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
    x.fillStyle = '#fff'; x.textAlign = 'center'; setFont(x, `bold ${12 * s}px system-ui,sans-serif`); x.fillText(trR(VIS[mode] || GAMES[mode] || ''), W / 2, 23 * s); x.textAlign = 'left'; x.globalAlpha = 1;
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
  setFont(x, `${40 * s}px 'Segoe UI Symbol','Noto Sans Symbols2',sans-serif`); x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = `hsl(${hue},90%,65%)`; x.fillText('♫', IDLE.x * W, IDLE.y * H);
  const d = new Date();
  setFont(x, `${11 * s}px Consolas,'Courier New',monospace`); x.fillStyle = 'rgba(200,210,255,.55)';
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
  full.innerHTML = `<canvas></canvas><div class="dk-fbar"><button data-a="prev" title="${E(trR('Другая визуализация'))}">◀</button><span></span><button data-a="next" title="${E(trR('Другая визуализация'))}">▶</button><button data-a="menu" title="${E(trR('Игры'))}">🎮</button><button data-a="x" title="${E(trR('Закрыть'))}">✕</button></div>`;
  (document.fullscreenElement || document.body).appendChild(full); // уголок в полноэкранном режиме: всё вне его не видно
  const fit = () => { if (!full) return; const c = full.querySelector('canvas'), k = lowfx() ? 1 : Math.min(2, window.devicePixelRatio || 1); c.getContext('2d').__f = null; c.width = innerWidth * k; c.height = innerHeight * k; };
  fit(); full._fit = fit; window.addEventListener('resize', fit);
  full.onclick = e => {
    const b = e.target.closest('button');
    if (b && b.dataset.a === 'x') return closeFull();
    if (b && b.dataset.a === 'menu') return gameMenu();
    if (gmOpen()) return;
    if (b && b.dataset.a === 'prev') { const cur = visMode(); if (GAMES[cur]) { nextVis(true); return; } let i = (VIS_KEYS.indexOf(cur) - 1 + VIS_KEYS.length) % VIS_KEYS.length; if (lowfx() && VIS_KEYS[i] === 'tunnel') i = (i - 1 + VIS_KEYS.length) % VIS_KEYS.length; cfg.vis = VIS_KEYS[i]; saveCfg(); VZ.flash = 1; return; }
    if (GAMES[visMode()]) { if (!playOn()) gamePlay(true); if (visMode() === 'fps' && !document.pointerLockElement) { const c = full.querySelector('canvas'); try { const r = c.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (er) {} } return; } // игра: клик — играть самому
    nextVis(true);
  };
  // мышь в игре: левая — Mouse0 (огонь), правая — Mouse2 (клинок/блок)
  full.addEventListener('pointerdown', e => { if (!playOn() || e.target.closest('button')) return; const c = 'Mouse' + e.button; if (!GK.has(c)) GKP.add(c); GK.add(c); });
  full.addEventListener('pointerup', e => { GK.delete('Mouse' + e.button); });
  full.addEventListener('contextmenu', e => { e.preventDefault(); if (gmOpen()) return; if (GAMES[visMode()] && !e.target.closest('button')) { if (!playOn()) gamePlay(true); GKP.add('Mouse2'); } });
  snd('hum');
}
document.addEventListener('fullscreenchange', () => { if (full) (document.fullscreenElement || document.body).appendChild(full); });
function closeFull() { if (!full) return; full.classList.remove('menu'); gameStopAll(); window.removeEventListener('resize', full._fit); full.remove(); full = null; try { if (window.RoomStore && RoomStore.onClose) RoomStore.onClose(); } catch (e) {} /*store-close*/ }
window.addEventListener('keydown', e => { if (full && e.key === 'Escape' && !playOn()) { e.preventDefault(); e.stopImmediatePropagation(); closeFull(); } }, true);
// шутер: Esc при захвате мыши браузер забирает себе (снимает захват) — тоже считаем выходом из игры
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && full && FP.play && visMode() === 'fps' && performance.now() - (full._lockT || 0) > 300) closeFull(); });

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
  RG.camX = 0; RG.score = 0; RG.over = 0; RG.shake = 0; RG.play = !!play; RG.notes = []; RG.combo = 0; RG.bn = RB.n; RG.pops = []; RG.msg = play ? 'GO!' : ''; RG.msgT = play ? 1.4 : 0;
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
    for (const o of RG.notes) if (o.x - H.x > .9 && o.x - H.x < 1.9 && o.y > H.y + 1.9) jump = true; // за высокой нотой
    // плат форма сверху с ящиком оружия — запрыгнуть
    for (const e of RG.ents) if (e.type === 'crate' && e.hp > 0 && e.x - H.x > .2 && e.x - H.x < 1.4 && e.y > H.y + 1.5) jump = true;
    let tgt = false; for (const e of RG.ents) { if (e.hp <= 0 || e.type === 'crate') continue; const dx = e.x - H.x; if (dx > 0 && dx < (e.type === 'barrel' ? 9 : 13)) { tgt = true; break; } }
    fire = tgt || (P && A.beat);
  }
  // --- физика героя ---
  const sp = play ? 7 : 5.4;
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
  // ритм: на каждую долю впереди появляется нота ровно там, где герой окажется через 4 доли; на сильную долю — дрон с неба
  if (RG.bn > RB.n || RB.n - RG.bn > 8) RG.bn = RB.n;
  while (RG.bn < RB.n) { const n = ++RG.bn, v = Math.max(3, Math.abs(H.vx) || 5) * RB.tempo, nx = H.x + v * RB.per / 1000 * 4;
    const g = rgH(nx), ny = (g || 2) + (n % 2 ? 1.2 : 2.2);
    if (!(RG.arena && RG.arena.on)) RG.notes.push({ x: nx, y: ny, t: 0, n, big: n % 4 === 0 });
    if (n % 8 === 0 && RG.ents.filter(e => e.hp > 0 && e.type === 'drone').length < 3 && !(RG.arena && RG.arena.on)) RG.ents.push({ type: 'drone', x: RG.camX + (RG.vw || 20) + 1, y: 5, by: 5, hp: RGHP.drone, t: 0, cd: 1, hit: 0, dir: -1, vy: 0 }); }
  for (let i = RG.notes.length - 1; i >= 0; i--) { const o = RG.notes[i]; o.t += dt;
    if (Math.abs(o.x - H.x) < .7 && o.y > H.y - .2 && o.y < H.y + 2.4) { RG.notes.splice(i, 1); RG.combo++; RG.score += (o.big ? 150 : 50) * (1 + Math.min(7, RG.combo >> 3));
      for (let j = 0; j < 6; j++) RG.parts.push({ x: o.x, y: o.y, vx: rnd(-3, 3), vy: rnd(-1, 4), t: 0, life: .5, c: `hsl(${(o.n * 40) % 360},100%,70%)`, g: 1, s: 2 });
      if (RG.combo % 8 === 0) { RG.msg = 'x' + (1 + Math.min(7, RG.combo >> 3)) + ' COMBO'; RG.msgT = 1; } continue; }
    if (o.x < H.x - 2.5) { RG.notes.splice(i, 1); if (RG.combo >= 8) { RG.msg = 'COMBO LOST'; RG.msgT = .8; } RG.combo = 0; } }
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
  // ноты в такт: пульсируют в долю
  for (const o of RG.notes || []) { const px = sx(o.x), py = sy(o.y), r = (o.big ? 4 : 3) * k * (1 + Math.pow(1 - RB.ph, 3) * .5);
    if (px < -r || px > W + r) continue;
    x.fillStyle = `hsl(${(o.n * 40 + RG.t * 90) % 360},100%,65%)`; x.beginPath(); x.moveTo(px, py - r); x.lineTo(px + r, py); x.lineTo(px, py + r); x.lineTo(px - r, py); x.fill();
    x.fillStyle = 'rgba(255,255,255,.85)'; x.fillRect(px - k, py - k, 2 * k, 2 * k); }
  // интерфейс
  const fs = 7 * k, Hd = RG.hero;
  if (RG.combo > 1) rgText(x, 'x' + (1 + Math.min(7, RG.combo >> 3)) + ' ' + RG.combo, 3 * k, 2 * k + fs * 1.2, fs * .85, `hsl(${(RG.t * 300) % 360},100%,70%)`);
  rgText(x, Math.round(60000 / RB.per) + ' BPM', W - 3 * k, H - fs - 2 * k, fs * .8, RB.tempo > 1.15 ? '#ff7a5a' : RB.tempo < .9 ? '#7ab8ff' : '#9dffb0', 'right');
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
const GAMEKEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyX', 'KeyJ', 'KeyK', 'KeyZ', 'Space', 'ControlLeft', 'ControlRight', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'KeyL', 'KeyC', 'KeyF', 'ShiftLeft', 'KeyR', 'KeyI', 'Tab']);
function playOn() { const m = visMode(); return m === 'fps' ? FP.play : m === 'plat' ? RG.play : m === 'mmo' ? MMO.play : m === 'fight' ? FG.play : m === 'slash' ? SL.play : m === 'tds' ? TD.play : m === 'quest' ? QU.play : WALKS.includes(m) ? !!(walkX(m) && walkX(m).play) : m === 'nest' ? NS.play : m === 'sea' ? (window.RoomSea && RoomSea.ready ? RoomSea.play : SEA.play) : EXTG[m] ? !!(extX(m) && extX(m).play) : false; }
function gameStopAll() { if (FP.play) fpReset(false); if (RG.play) { RG.best = Math.max(RG.best, RG.score); rgReset(false); } if (MMO.play) mmoReset(false); if (FG.play) fgReset(false); if (SL.play) slReset(false); if (TD.play) tdReset(false); if (QU.play) quReset(false); for (const k of WALKS) { const X = walkX(k); if (X && X.play) X.setPlay(false); } NS.play = false; if (SEA.play) seaReset(false); if (window.RoomSea && RoomSea.play) RoomSea.setPlay(false); for (const k in EXTG) { const X = extX(k); if (X && X.play) X.setPlay(false); } GK.clear(); GKP.clear(); if (document.pointerLockElement) document.exitPointerLock(); if (full) full.classList.remove('play'); }
function gamePlay(on) {
  const m = visMode(); if (!GAMES[m]) return;
  if (!on) return gameStopAll();
  GK.clear(); GKP.clear();
  if (m === 'fps') { if (!FP.play) fpReset(true); } else if (m === 'plat') { if (!RG.play) rgReset(true); } else if (m === 'fight') { if (!FG.play) fgReset(true); } else if (m === 'slash') { if (!SL.play) slReset(true); } else if (m === 'tds') { if (!TD.play) tdReset(true); } else if (m === 'quest') { if (!QU.play) quReset(true); } else if (WALKS.includes(m)) { const X = walkX(m); if (X) X.setPlay(true); } else if (m === 'nest') { NS.play = true; } else if (m === 'sea') { seaReset(true); if (window.RoomSea) RoomSea.setPlay(true); } else if (EXTG[m]) { const X = extX(m); if (X) X.setPlay(true); } else if (!MMO.play) mmoReset(true);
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
  else if (m === 'fight' && FG.f[0]) { FG.f[0].en = 100; FG.f[0].hp = 100; FG.msg = 'CHEAT'; }
  else if (m === 'slash' && SL.h) { SL.h.rage = 100; SL.h.hp = 100; slPop('CHEAT', '#ffe75f', SL.h.x, 70); }
  else if (m === 'tds' && TD.h) { TD.h.hp = 100; TD.h.rage = 100; tdPop('CHEAT', '#ffe75f', TD.h.x, TD.h.y - 14); }
  else if (m === 'quest' && QU.h) { QU.h.hp = 100; QU.caps += 999; quPop('CHEAT', '#ffe75f'); }
}
window.addEventListener('keydown', e => {
  if (!full || !GAMES[visMode()] || gmOpen()) return;
  if (playOn()) eggType(e.code);
  if (playOn()) { konI = e.code === KONAMI[konI] ? konI + 1 : e.code === KONAMI[0] ? 1 : 0; if (konI === KONAMI.length) { konI = 0; gameCheat(); } }
  if (playOn() && bongOn() && GSWAP[e.code]) { e.preventDefault(); e.stopPropagation(); const c = GSWAP[e.code]; if (!GK.has(c)) GKP.add(c); GK.add(c); return; }
  if (!playOn()) { if (e.key === 'Enter' || GAMEKEYS.has(e.code)) { e.preventDefault(); e.stopPropagation(); gamePlay(true); } return; }
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); try { if (window.RoomStore && RoomStore.back && RoomStore.back()) return; } catch (er) {} /*store-back*/ closeFull(); return; } // Esc — выйти из игры совсем, назад в уголок
  if (GAMEKEYS.has(e.code)) { e.preventDefault(); e.stopPropagation(); if (!GK.has(e.code)) GKP.add(e.code); GK.add(e.code); }
}, true);
document.addEventListener('keyup', e => { if (!playOn()) return; if (GAMEKEYS.has(e.code)) { e.preventDefault(); e.stopPropagation(); GK.delete(e.code); if (GSWAP[e.code]) GK.delete(GSWAP[e.code]); } }, true);
window.addEventListener('blur', () => { GK.clear(); });
document.addEventListener('mousemove', e => { if (full && FP.play && document.pointerLockElement) FP.look += e.movementX; });


/* ---- шутер от первого лица: открытая улица разрушенного города, бесконечный бег вперёд ---- */
// Демо плавно идёт вперёд по дороге (иногда с поворотами) и стреляет под музыку; клик по клавиатуре на столе или по экрану в полноэкранном режиме — играешь сам.
const FTS = 32, FRW = 4, FBLD = 3.2, FVIEW = 42; // текстура, половина ширины улицы, глубина ряда домов, дальность взгляда
const FP = { init: false, lvl: 1, ents: [], shots: [], fx: [], parts: [], tex: null, spr: null, z: null, rc: [], rg: null, nx: 0, bossX: 0, x0: 0, far: 0, rows: null,
  p: null, t: 0, shake: 0, flash: 0, hurt: 0, msg: '', msgT: 0, score: 0, best: 0, over: 0, play: false, ai: null, look: 0, k: 1,
  combo: 0, maxCombo: 0, pops: [], bn: 0, voidX: 0, trance: 0, slash: 0, calm: 0 };
const FPW = { // оружие как в военных шутерах: пистолет, штурмовая винтовка, помповый дробовик, снайперская винтовка, гранатомёт; mag — магазин, rl — перезарядка
  P: { cd: .2, dmg: 1.1, spr: .012, n: 1, ammo: Infinity, mag: 15, rl: 1, name: 'PISTOL', kick: .7 },
  L: { cd: .095, dmg: .75, spr: .022, n: 1, ammo: 120, mag: 30, rl: 1.5, name: 'RIFLE', kick: .45 },
  S: { cd: .75, dmg: .8, spr: .09, n: 8, ammo: 24, mag: 6, rl: .42, name: 'SHOTGUN', kick: 1.3 },
  D: { cd: 1.05, dmg: 8, spr: 0, n: 1, ammo: 15, mag: 5, rl: 1.9, pierce: 1, name: 'SNIPER', kick: 1.6 },
  R: { cd: .95, dmg: 0, spd: 9, n: 1, ammo: 6, mag: 1, rl: 1.5, name: 'LAUNCHER', boom: 1.7, kick: 1.4 }
};
const FPE = { // враги: здоровье, скорость, высота, держит дистанцию, урон
  trooper: { hp: 3, sp: 1.3, h: .82, keep: 4, dmg: 8, cd: [1.4, 2.4], score: 100 },
  drone: { hp: 2, sp: 1.7, h: .42, keep: 3.5, dmg: 6, cd: [1.1, 1.9], score: 150, fly: .42 },
  crawler: { hp: 2, sp: 3.1, h: .38, keep: 0, dmg: 10, cd: [.7, .9], score: 120 },
  brute: { hp: 9, sp: .9, h: 1.02, keep: 5, dmg: 18, cd: [2, 2.8], score: 400 },
  boss: { hp: 60, sp: .8, h: 1.45, keep: 6, dmg: 10, cd: [1, 1.5], score: 5000, fly: .15 },
  memo: { hp: 1, h: .55 }, barrel: { hp: 1, h: .55 }, crate: { hp: 1, h: .4 }, med: { hp: 1, h: .32 }, orb: { hp: 1, h: .3 }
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
  try { Object.assign(S, fpSprGen()); } catch (er) {}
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
  FP.p = { x: 2, y: fpC(2), a: 0, hp: 100, ar: 25, w: 'P', ammo: { P: Infinity, S: 0, L: 0, R: 0, D: 0 }, clip: { P: 15, S: 0, L: 0, R: 0, D: 0 }, rl: 0, rlT: 1, sw: 0, pump: 0, slide: 0, bolt: 0, cd: 0, rec: 0, bob: 0, spd: 0, mz: 0 };
  FP.cas = []; FP.tr = []; FP.kt = []; FP.qte = 0; if (QT.on && QT.g === 'fps') QT.on = false;
  FP.ai = { lat: 0, latGoal: 0, latT: 2, v: 2.4, tgt: null, tgtT: 0, tgtHp: 0 };
  FP.combo = 0; FP.pops = []; FP.bn = RB.n; FP.voidX = FP.p.x - 9; FP.trance = 0; FP.slash = 0; FP.calm = 0;
  FP.msg = 'RUN!'; FP.msgT = 1.5; FP.init = true;
}
function fpAdd(type, x, y, extra) { FP.ents.push(Object.assign({ type, x, y, kit: type === 'trooper' ? Math.random() * FPKITS.length | 0 : 0, hp: FPE[type].hp, t: rnd(0, 3), cd: rnd(1, 2), hit: 0, awake: false, st: 0 }, extra || {})); }
function fpSpawn() { // группы врагов и предметов впереди, босс примерно каждые 200 м
  while (FP.nx < FP.far + 30) {
    const x = FP.nx, lvl = FP.lvl = 1 + Math.floor((x - FP.x0) / 160);
    const spot = (dx) => { for (let k = 0; k < 12; k++) { const px = x + (dx == null ? rnd(0, 5) : dx), py = fpC(px) + rnd(-(FRW - 1), FRW - 1); if (!fpWall(px, py)) return [px, py]; } return [x, fpC(x)]; };
    if (x >= FP.bossX) {
      const hp = 30 + lvl * 8; fpAdd('boss', x + 4, fpC(x + 4), { hp, max: hp, ax: x + 4 }); fpAdd('crate', ...spot(0), { w: 'R' });
      for (let k = 0; k < 2; k++) fpAdd('trooper', ...spot());
      FP.bossX = Infinity; FP.nx += 16; continue;
    }
    if (Math.random() < .4) fpAdd('barrel', ...spot());
    if (Math.random() < .2) fpAdd('crate', ...spot(), { w: 'LSDL'[Math.random() * 4 | 0] });
    if (Math.random() < .3) fpAdd('med', ...spot());
    if (Math.random() < .2) fpAdd('med', ...spot(), { arm: 1 });
    if (Math.random() < .05) { const mx = x + rnd(0, 5), my = fpC(mx) + (Math.random() < .5 ? -1 : 1) * (FRW - .45); if (!fpWall(mx, my)) fpAdd('memo', mx, my); }
    FP.nx += rnd(7, 12) * (lvl > 3 ? .85 : 1);
  }
}
// ритм: всё происходит на долях трека. Враги появляются в долю, выстрелы врагов прилетают ровно в долю
// (кольцо у прицела сжимается к удару) — отбиваешь клинком в такт; свои выстрелы в долю бьют вдвое сильнее и растят комбо.
const fpMult = () => 1 + Math.min(7, FP.combo >> 3);
function fpPop(txt, col) { const l = FP.pops[FP.pops.length - 1]; if (l && l.txt === txt && l.t < .5) { l.t = 0; return; } FP.pops.push({ txt, col, t: 0 }); if (FP.pops.length > 3) FP.pops.shift(); }
function fpCombo(n) { if (n > 0) { FP.combo += n; FP.maxCombo = Math.max(FP.maxCombo, FP.combo); FP.calm = 0; } else { if (FP.combo >= 8) fpPop('COMBO LOST', '#ff6a8a'); FP.combo = 0; } }
function fpBeat(n) {
  const P = FP.p, lvl = FP.lvl, foes = FP.ents.filter(e => e.hp > 0 && !e.down && FPE[e.type].sp);
  if (++FP.calm > 6 && FP.combo) { FP.combo = Math.max(0, FP.combo - 1); } // без действий в такт комбо тает
  // появление: на сильную долю — цепочка поперёк улицы, на каждую вторую — одиночка
  const cap = Math.min(8, (FP.play ? 3 : 4) + lvl);
  if (foes.length < cap && !FP.ents.some(e => e.type === 'boss' && e.hp > 0 && e.hp < e.max * .3)) {
    const x = P.x + rnd(15, 20), c = fpC(x), pick = () => { const q = Math.random(); return q < .5 ? 'trooper' : q < .74 ? 'drone' : q < .88 || lvl < 2 ? 'crawler' : 'brute'; };
    if (n % 4 === 0) { const t = pick() === 'brute' ? 'trooper' : pick(), k = 2 + (lvl > 2 ? 1 : 0); for (let i = 0; i < k; i++) { const y = c + (i - (k - 1) / 2) * 1.6; if (!fpWall(x, y)) fpAdd(t, x + i * .4, y, { born: .35, awake: true, next: n + 1 + i }); } }
    else if (n % 2 === 0) { const y = c + rnd(-(FRW - 1), FRW - 1); if (!fpWall(x, y)) fpAdd(pick(), x, y, { born: .35, awake: true, next: n + 2 }); }
  }
  // выстрелы врагов: долю «заряжаются» (радужное кольцо), в следующую — стреляют, снаряд прилетает ровно через 1–2 доли
  const now = performance.now();
  for (const e of foes) {
    if (e.type === 'crawler' || e.dying) continue;
    const d = Math.hypot(e.x - P.x, e.y - P.y);
    if (e.charge === n - 1) { e.charge = 0; e.st = .25;
      const fl = d > 9 ? 2 : 1, z = (FPE[e.type].fly || 0) + FPE[e.type].h * .6;
      const sp = e.type === 'boss' ? 7 : 6, ax = P.x - e.x, ay = P.y - e.y, al = Math.hypot(ax, ay) || 1, sa = Math.atan2(ay, ax) + rnd(-.06, .06); void fl; void now;
      FP.shots.push({ x: e.x + ax / al * .3, y: e.y + ay / al * .3, z, vx: Math.cos(sa) * sp, vy: Math.sin(sa) * sp, t: 0, own: 0, dmg: e.type === 'boss' ? 12 : e.type === 'brute' ? 10 : FPE[e.type].dmg, big: e.type === 'boss' || e.type === 'brute' });
      e.next = n + (e.type === 'boss' ? 2 : (FP.play ? 4 : 3) + (Math.random() * 3 | 0)); continue; }
    if (!e.charge && (e.next || 0) <= n && d < 15 && d > 1.5 && fpLos(e.x, e.y, P.x, P.y)) { e.charge = n; e.st = .5; } // целится долю (в руках вспышка), стреляет в следующую
  }
  if (n % 4 === 0) for (const e of foes) if (e.type === 'boss' && e.hp < e.max * .6 && foes.length < cap + 2) fpAdd('crawler', e.x - 1, e.y + rnd(-1, 1), { born: .3, awake: true });
}
function fpParry(now) {
  now = now || performance.now(); FP.slash = .2; snd('swish');
  let got = 0;
  for (const s of FP.shots) if (s.bt && !s.back && Math.abs(now - s.t1) < 150) { s.back = 1; s.bp = 0; s.px = s.x; s.py = s.y; s.pz = s.z; got++; fpPop(Math.abs(now - s.t1) < 70 ? 'PERFECT PARRY' : 'PARRY!', '#9dffff'); }
  const P = FP.p; // клинком можно и рубануть того, кто вплотную
  for (const e of FP.ents) if (e.hp > 0 && FPE[e.type].sp && e.type !== 'boss' && Math.hypot(e.x - P.x, e.y - P.y) < 1.4) { FP.shotQ = rbHit(now); fpHurt(e, 4, false); FP.shotQ = 0; got++; }
  if (got) fpCombo(got + (rbHit(now) === 2 ? 1 : 0));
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
  if (e.hp <= 0 || e.down) return;
  const q = FP.shotQ || 0; if (!blast || q) { FP.hm = .25; FP.hmQ = q > 0; }
  if (q && e.type !== 'barrel') { dmg *= 2; if (!e.qT || FP.t - e.qT > .15) { e.qT = FP.t; fpPop(q === 2 ? 'PERFECT' : 'ON BEAT', q === 2 ? '#ffe75f' : '#9dffb0'); fpCombo(1); } }
  e.hp -= dmg; e.hit = 1; e.awake = true;
  if (e.hp > 0) return;
  if (e.type === 'orb') { e.dead = true; FP.score += 500 * fpMult(); FP.p.dash = 1.4; fpPop('DASH!', '#ff9df5'); fpCombo(2); fpBoom(e.x, e.y, .6, .9); return; }
  if (e.type === 'barrel') { e.dead = true; FP.score += 50; fpBoom(e.x, e.y, 1.6, .3); return; }
  if (e.type === 'boss') { e.hp = .001; e.down = 1; FP.msg = 'FINISH HIM!'; FP.msgT = 2.5; FP.clrShots = 1; return; } // босс на коленях — подойди и добей
  e.dead = true; FP.score += FPE[e.type].score * fpMult(); fpKillEgg(e);
  fpBoom(e.x, e.y, e.type === 'brute' ? 1.4 : .9, (FPE[e.type].fly || 0) + FPE[e.type].h * .5);
  const col = e.type === 'brute' ? 0xff3a8a3f : e.type === 'drone' ? 0xffa8978d : 0xff2b39c0;
  for (let i = 0; i < 8; i++) FP.parts.push({ x: e.x, y: e.y, z: .4, vx: rnd(-2.5, 2.5), vy: rnd(-2.5, 2.5), vz: rnd(2, 4), t: 0, life: 1.5, c: col, s: 2, g: 1, bounce: 1 });
  if (!blast && Math.random() < .22) FP.ents.push({ arm: Math.random() < .3 ? 1 : 0, type: Math.random() < .55 ? 'med' : 'crate', w: 'LSDR'[Math.random() * 4 | 0], x: e.x, y: e.y, hp: 1, t: 0, hit: 0 });
}
function fpPlayerHit(dmg) {
  if (FP.over || dmg <= 0) return;
  const P = FP.p; if (P.god) return; FP.hurt = Math.min(1, FP.hurt + .5); fpCombo(0);
  if (FP.play) { if (FP.t < (P.iv || 0)) return; P.iv = FP.t + .35; dmg *= .7; }
  if (P.ar > 0) { const ab = Math.min(P.ar, dmg * .66); P.ar -= ab; dmg -= ab; FP.armHit = .3; } // броня берёт на себя 2/3 урона
  P.hp = Math.max(FP.play ? 0 : 25, P.hp - (FP.play ? dmg : dmg * .4)); // в демо не умирает и получает меньше
  if (FP.play && P.hp <= 0) { FP.over = 3; FP.msg = 'YOU DIED'; FP.msgT = 3; FP.best = Math.max(FP.best, FP.score); }
}
function fpFire() {
  const P = FP.p, W = FPW[P.w];
  if (P.rl > 0) { if (P.w === 'S' && P.clip.S > 0) P.rl = 0; else return; } // дробовик можно не дозаряжать до конца
  if (P.sw > .35) return;
  if (P.clip[P.w] <= 0) { if (!fpReload()) fpBestWeapon(); return; }
  P.clip[P.w]--; P.cd = W.cd; P.rec = W.kick; P.mz = 1; P.mzR = Math.random() * TAU; FP.flash = Math.max(FP.flash, P.w === 'D' ? .25 : .12);
  if (P.w === 'S') P.pump = 1; else if (P.w === 'P') P.slide = 1; else if (P.w === 'D') P.bolt = 1;
  if (P.w !== 'R') { FP.cas.push({ x: 0, y: 0, vx: rnd(70, 130), vy: rnd(-150, -90), r: rnd(0, 6), vr: rnd(-25, 25), t: 0, w: P.w }); if (FP.cas.length > 12) FP.cas.shift(); }
  const q = FP.shotQ = rbHit(); P.q = q;
  if (W.spd) { FP.shots.push({ x: P.x + Math.cos(P.a) * .3, y: P.y + Math.sin(P.a) * .3, z: .42, vx: Math.cos(P.a) * W.spd, vy: Math.sin(P.a) * W.spd, t: 0, own: 1, w: P.w, q }); }
  else { if (P.w !== 'S') FP.tr.push({ t: 0, ox: rnd(-1, 1), oy: rnd(-1, 1) });
    for (let n = 0; n < W.n; n++) { // мгновенный выстрел: ближайшая цель на луче (снайперка прошивает насквозь)
    const ang = P.a + (n ? rnd(-W.spr, W.spr) : rnd(-W.spr, W.spr) * .3), wd = fpCast(P.x, P.y, ang);
    let best = null, bd = wd; const hits = [];
    for (const e of FP.ents) { if (e.hp <= 0 || e.down || e.type === 'crate' || e.type === 'med' || e.type === 'memo') continue; const dx = e.x - P.x, dy = e.y - P.y, d = Math.hypot(dx, dy); if (d > wd) continue;
      let da = Math.atan2(dy, dx) - ang; da = Math.atan2(Math.sin(da), Math.cos(da)); const half = Math.atan2(e.type === 'boss' ? .6 : .26, d); if (Math.abs(da) < half) { if (W.pierce) hits.push([e, d]); else if (d < bd) { best = e; bd = d; } } }
    if (best) hits.push([best, bd]);
    for (const [e, d] of hits) { const hx = P.x + Math.cos(ang) * (d - .05), hy = P.y + Math.sin(ang) * (d - .05); fpHurt(e, W.dmg, false); for (let i = 0; i < (P.w === 'D' ? 8 : 3); i++) FP.parts.push({ x: hx, y: hy, z: .45, vx: rnd(-1, 1), vy: rnd(-1, 1), vz: rnd(.5, 2), t: 0, life: .35, c: 0xffd0f0ff, s: 1, g: 1 }); }
    if (!hits.length && bd < FVIEW - 1) { const hx = P.x + Math.cos(ang) * (bd - .05), hy = P.y + Math.sin(ang) * (bd - .05); FP.parts.push({ x: hx, y: hy, z: .45 + rnd(-.1, .1), vx: 0, vy: 0, vz: .3, t: 0, life: .25, c: 0xff80e0ff, s: 1, g: 0 }); FP.parts.push({ x: hx, y: hy, z: .45, vx: rnd(-.3, .3), vy: rnd(-.3, .3), vz: .6, t: 0, life: .5, c: 0xff8a9aa8, s: 1, g: 0, smoke: P.w === 'D' }); }
  } }
  FP.shotQ = 0;
  if (P.clip[P.w] <= 0 && !fpReload() && P.w !== 'P') fpBestWeapon();
}
function fpBestWeapon() { const P = FP.p, bossNear = FP.ents.some(e => e.type === 'boss' && e.hp > 0 && !e.down && Math.hypot(e.x - P.x, e.y - P.y) < 12);
  if (P.rl > 0 && fpHas(P.w) && P.w !== 'P') return;
  for (const w of ['R', 'L', 'S', 'D']) if (fpHas(w) && !(w === 'R' && !FP.play && !bossNear)) { fpSwitch(w); return; } fpSwitch('P'); }
function fpKillEgg(e) { const now = FP.t; FP.kt = (FP.kt || []).filter(t => now - t < 1.6); FP.kt.push(now); const n = FP.kt.length;
  if (n >= 2) fpPop(['', '', 'DOUBLE KILL', 'TRIPLE KILL', 'MULTI KILL'][n] || 'RAMPAGE!', '#ff9df5');
  const d = Math.hypot(e.x - FP.p.x, e.y - FP.p.y);
  if (FP.p.w === 'D' && d > 11) fpPop(Math.random() < .35 ? '360 NO SCOPE' : 'LONGSHOT', '#7dd8ff');
  else if (FP.shotQ === 2 && e.type === 'trooper') fpPop('HEADSHOT', '#ff4a5a'); }
function fpRespect(press) { const P = FP.p; for (const e of FP.ents) if (e.type === 'memo' && !e.paid && e.hp > 0 && Math.hypot(e.x - P.x, e.y - P.y) < 2.4) { // мемориал у дороги
    if (!e.tip) { e.tip = 1; fpPop('PRESS F TO PAY RESPECTS', '#cfd6c0'); }
    if (press) { e.paid = 1; FP.score += 100; fpPop('RESPECTS PAID', '#ffd24a'); } return; } }
function fpFinisher(e) { qtStart('fps', { e, n: 4, play: () => FP.play, title: 'FINISH HIM!',
  hit: (q, mash) => { e.hit = .45; FP.slash = .2; if (!mash || Math.random() < .3) fpBoom(e.x + rnd(-.4, .4), e.y + rnd(-.4, .4), .5, rnd(.4, 1.2)); FP.score += q === 2 ? 300 : 100; fpCombo(1); },
  miss: () => { if (FP.play) fpPlayerHit(8); FP.hurt = Math.max(FP.hurt, .4); },
  fx: () => { for (let i = 0; i < 6; i++) fpBoom(e.x + rnd(-.8, .8), e.y + rnd(-.8, .8), rnd(.8, 1.4), rnd(.2, 1.4)); },
  done: () => { e.down = 0; e.hp = 0; e.dying = 1.2; FP.score += FPE.boss.score * fpMult() * 2; FP.msg = 'BRUTAL!'; FP.msgT = 2; } }); }
const fpAng = a => Math.atan2(Math.sin(a), Math.cos(a));
function fpStep(dt) {
  if (!FP.init) fpReset(false);
  const P = FP.p, S = FP.ai; FP.t += dt;
  FP.shake = 0; FP.flash = Math.max(0, FP.flash - dt * 4); FP.hurt = Math.max(0, FP.hurt - dt * 1.5); FP.msgT = Math.max(0, FP.msgT - dt);
  P.rec = Math.max(0, P.rec - dt * 6); P.mz = Math.max(0, P.mz - dt * 12); P.cd -= dt; fpGunStep(dt); FP.hm = Math.max(0, (FP.hm || 0) - dt); FP.armHit = Math.max(0, (FP.armHit || 0) - dt);
  if (FP.over) { FP.over -= dt; if (FP.over <= 0) fpReset(FP.play); fpStepFx(dt); return; }
  if (QT.on && QT.g === 'fps') { const b = QT.o.e; P.a += clamp(fpAng(Math.atan2(b.y - P.y, b.x - P.x) - P.a) * 4, -2, 2) * dt; FP.qte = 1; for (const q of FP.pops) q.t += dt; FP.pops = FP.pops.filter(q => q.t < 1); qtStep(dt); fpStepFx(dt * .5); return; }
  FP.qte = 0; if (FP.clrShots) { FP.clrShots = 0; FP.shots = FP.shots.filter(s => s.own); }
  if (!FP.play) P.hp = Math.min(100, P.hp + dt * 4);
  fpSpawn();
  if (FP.bn > RB.n || RB.n - FP.bn > 8) FP.bn = RB.n;
  while (FP.bn < RB.n) fpBeat(++FP.bn);
  FP.slash = Math.max(0, FP.slash - dt); P.dash = Math.max(0, (P.dash || 0) - dt);
  FP.trance += (clamp(FP.combo / 32, 0, 1) - FP.trance) * Math.min(1, dt * 1.5);
  for (const q of FP.pops) q.t += dt; FP.pops = FP.pops.filter(q => q.t < 1);
  // --- управление ---
  let fire = false, mvx = 0, mvy = 0;
  if (FP.play) {
    const k = c => GK.has(c);
    const fwd = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
    const str = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0);
    const turn = (k('ArrowRight') || k('KeyE') ? 1 : 0) - (k('ArrowLeft') || k('KeyQ') ? 1 : 0);
    fire = k('Space') || k('KeyX') || k('KeyJ') || k('ControlLeft') || k('ControlRight') || GK.has('Mouse0');
    if (GKP.has('KeyK') || GKP.has('KeyC') || GKP.has('ShiftLeft') || GKP.has('Mouse2')) fpParry();
    P.a += turn * 2.4 * dt + FP.look * .0032; FP.look = 0;
    for (const [c, w] of [['Digit1', 'P'], ['Digit2', 'L'], ['Digit3', 'S'], ['Digit4', 'D'], ['Digit5', 'R']]) if (GKP.has(c)) fpSwitch(w);
    if (GKP.has('KeyR')) { if (P.rl > 0) fpActiveReload(); else fpReload(); }
    fpRespect(GKP.has('KeyF'));
    const ca = Math.cos(P.a), sa = Math.sin(P.a), sp = 3.2 * (P.dash ? 1.7 : 1) * dt;
    mvx = (ca * fwd - sa * str) * sp; mvy = (sa * fwd + ca * str) * sp;
  } else {
    // демо: всегда идём вперёд по дороге, взгляд плавно поворачивается к врагу впереди
    S.latT -= dt; if (S.latT <= 0) { S.latT = rnd(2.5, 5); S.latGoal = rnd(-1.4, 1.4); }
    for (const e of FP.ents) if ((e.type === 'crate' || (e.type === 'med' && (e.arm ? (P.ar || 0) < 70 : P.hp < 85))) && e.hp > 0 && e.x - P.x > 1 && e.x - P.x < 8) { S.latGoal = clamp(e.y - fpC(e.x), -(FRW - .6), FRW - .6); break; }
    // объезд завалов: выбираем ближайшую свободную полосу на 4 клетки вперёд; застряли — на самую дальнюю свободную
    const free = l => { for (let d = 0; d <= 4.5; d += .4) { const yy = fpC(P.x + d) + l; if (fpWall(P.x + d, yy) || fpWall(P.x + d, yy - .38) || fpWall(P.x + d, yy + .38)) return false; } return true; };
    const pick = avoid => { let best = null; for (const l of [-2.6, -1.3, 0, 1.3, 2.6]) if (l !== avoid && free(l) && (best === null || Math.abs(l - S.lat) < Math.abs(best - S.lat))) best = l; if (best !== null) S.latGoal = best; };
    S.stT = (S.stT || 0) + dt; if (S.stT > .7) { if (P.x - (S.stX || 0) < .35 && !S.stuck) { S.stuck = 1.5; pick(Math.round(S.latGoal / 1.3) * 1.3); } S.stT = 0; S.stX = P.x; }
    S.stuck = Math.max(0, (S.stuck || 0) - dt);
    if (!S.stuck && !free(S.latGoal)) pick(null);
    S.lat += clamp(S.latGoal - S.lat, -dt * 1.7, dt * 1.7);
    const la = 6, mvA = Math.atan2(fpC(P.x + 2.5) + S.lat - P.y, 2.5), roadA = Math.atan2(fpC(P.x + la) + S.lat - P.y, la);
    const bossNear = FP.ents.some(e => e.type === 'boss' && e.hp > 0 && e.x - P.x < 10);
    S.v += ((bossNear ? 1.6 : 2.3 * RB.tempo) * (P.dash ? 1.7 : 1) - S.v) * Math.min(1, dt * 1.5);
    mvx = Math.cos(mvA) * S.v * dt; mvy = Math.sin(mvA) * S.v * dt;
    let tgt = null, td = 14;
    for (const e of FP.ents) { if (e.hp <= 0 || e.dying || e.down || e.type === 'crate' || e.type === 'med' || e.type === 'memo' || (e.ign || 0) > FP.t) continue;
      const d = Math.hypot(e.x - P.x, e.y - P.y); if (d > td || e.x - P.x < .8 || Math.abs(fpAng(Math.atan2(e.y - P.y, e.x - P.x) - roadA)) > 1.1 || !fpLos(P.x, P.y, e.x, e.y)) continue;
      if (e.type === 'barrel') { if (d > 2.5 && FP.ents.some(o => o.hp > 0 && FPE[o.type].sp && Math.hypot(o.x - e.x, o.y - e.y) < 1.7)) { tgt = e; td = d - 3; } continue; }
      tgt = e; td = d; }
    let want = roadA;
    if (tgt) {
      want = Math.atan2(tgt.y - P.y, tgt.x - P.x);
      const tol = Math.min(P.w === 'S' ? .1 : .05, Math.atan2(tgt.type === 'boss' ? .5 : .2, td)); fire = Math.abs(fpAng(want - P.a)) < tol && (rbErr() < 45 || Math.abs(RB.ph - .5) * RB.per < 35); // демо стреляет в долю и полдоли
      if (tgt !== S.tgt) { S.tgt = tgt; S.tgtT = FP.t; S.tgtHp = tgt.hp; } else if (tgt.hp < S.tgtHp) { S.tgtHp = tgt.hp; S.tgtT = FP.t; } else if (FP.t - S.tgtT > 4) { tgt.ign = FP.t + 6; S.tgt = null; }
      fpBestWeapon();
    }
    P.a += clamp(fpAng(want - P.a) * 4, -1.8, 1.8) * dt; // плавный поворот без рывков
    if (P.rl > 0 && !P.rlTry && rbErr() < 30 && P.rl < P.rlT - .2) { if (Math.random() < .6) fpActiveReload(true); else P.rlTry = 1; }
    fpRespect(Math.random() < .03);
  }
  const ox = P.x, oy = P.y; fpMove(P, mvx, mvy, .22);
  const c0 = fpC(P.x); P.y = clamp(P.y, c0 - FRW + .35, c0 + FRW - .35); // по улице, в дома не заходим
  P.spd = Math.hypot(P.x - ox, P.y - oy) / Math.max(dt, 1e-4); P.bob += P.spd * dt * 2.4;
  FP.far = Math.max(FP.far, P.x);
  if (false) { // (пустота сзади убрана: мешала играть)
    FP.voidX = Math.max(FP.voidX + (1.5 + FP.lvl * .15) * RB.tempo * dt, P.x - 12);
    if (P.x - FP.voidX < 2.5) { P.hp -= 18 * dt; FP.hurt = Math.max(FP.hurt, .3); if (P.hp <= 0 && !FP.over) { P.hp = 0; FP.over = 3; FP.msg = 'YOU DIED'; FP.msgT = 3; FP.best = Math.max(FP.best, FP.score); } }
  }
  if (fire && P.cd <= 0) fpFire();
  // --- предметы и враги ---
  for (const e of FP.ents) {
    e.t += dt; e.hit = Math.max(0, e.hit - dt * 6); if (e.born) e.born = Math.max(0, e.born - dt);
    if (e.dying) { e.dying -= dt; if (Math.random() < dt * 10) fpBoom(e.x + rnd(-.5, .5), e.y + rnd(-.5, .5), rnd(.7, 1.2), rnd(.2, 1.2));
      if (e.dying <= 0) { e.dying = 0; e.dead = true; fpBoom(e.x, e.y, 2.4, .6); FP.msg = 'BOSS DOWN!'; FP.msgT = 2; FP.bossX = FP.far + rnd(170, 230); } continue; }
    if (e.hp <= 0) continue;
    if (e.x < FP.far - 12 && e.type !== 'boss') { e.dead = true; continue; } // остались позади
    const d = Math.hypot(e.x - P.x, e.y - P.y);
    if (e.type === 'crate' || e.type === 'med') { if (d < .55) { e.hp = 0; e.dead = true;
      if (e.type === 'med' && e.arm) { P.ar = Math.min(100, (P.ar || 0) + 50); FP.msg = '+50 ARMOR'; } else if (e.type === 'med') { if (P.hp >= 100) { e.hp = 1; e.dead = false; continue; } P.hp = Math.min(100, P.hp + 35); FP.msg = '+35 HP'; } else { P.ammo[e.w] += FPW[e.w].ammo; if (!P.clip[e.w]) fpLoad(e.w); fpSwitch(e.w); if (!FP.play) fpBestWeapon(); FP.msg = FPW[e.w].name + '!'; }
      FP.msgT = 1.2; FP.score += 100; } continue; }
    if (e.type === 'barrel' || e.type === 'orb' || e.type === 'memo') continue;
    if (e.down) { e.y += (fpC(e.x) - e.y) * Math.min(1, dt); if (d < 2.6 && !QT.on) fpFinisher(e); continue; }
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
    if (e.cd <= 0 && see && e.type === 'crawler') {
      e.cd = rnd(...E.cd); e.st = .25;
      if (d < .7) fpPlayerHit(E.dmg); else e.cd = .2;
    }
    e.st = Math.max(0, e.st - dt);
  }
  FP.ents = FP.ents.filter(e => !e.dead);
  // --- снаряды ---
  for (let i = FP.shots.length - 1; i >= 0; i--) {
    const s = FP.shots[i];
    if (s.bt) { // снаряд в такт: летит к герою и прилетает ровно в долю; отбитый — возвращается к стрелку
      const now = performance.now(); s.t += dt;
      if (s.back) { s.bp += dt * 5; const e = s.src, k2 = Math.min(1, s.bp); s.x = s.px + (e.x - s.px) * k2; s.y = s.py + (e.y - s.py) * k2; s.z = s.pz + (s.oz - s.pz) * k2;
        if (k2 >= 1) { FP.shots.splice(i, 1); if (e.hp > 0) { FP.shotQ = 2; fpHurt(e, e.type === 'boss' ? 6 : 99, false); FP.shotQ = 0; } else fpBoom(s.x, s.y, .5, s.z); } continue; }
      const k2 = clamp((now - s.t0) / Math.max(1, s.t1 - s.t0), 0, 1.15); s.x = s.ox + (P.x - s.ox) * k2; s.y = s.oy + (P.y - s.oy) * k2; s.z = s.oz + (.45 - s.oz) * k2;
      if (!FP.play && !s.dm && now >= s.t1 - rnd(10, 60)) { s.dm = 1; if (Math.random() < .93) fpParry(now); }
      if (!s.back && now > s.t1 + 150) { FP.shots.splice(i, 1); fpPlayerHit(s.dmg); fpPop('MISS', '#ff4a5a'); }
      continue;
    }
    s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; let gone = s.t > 4;
    if (s.w === 'R' || s.rocket) { if (!lowfx() && Math.random() < .7) FP.parts.push({ x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: .3, t: 0, life: .6, c: 0, smoke: 1, s: 2 }); }
    if (!gone && fpWall(s.x, s.y) > s.z) { gone = true; if (s.w === 'R' || s.rocket) fpBoom(s.x - s.vx * dt, s.y - s.vy * dt, s.rocket ? 1.1 : 1.5, s.z); else FP.parts.push({ x: s.x - s.vx * dt, y: s.y - s.vy * dt, z: s.z, vx: 0, vy: 0, vz: .5, t: 0, life: .25, c: s.own ? 0xffffe060 : 0xff3a6aff, s: 2, g: 0 }); }
    if (!gone && s.own) for (const e of FP.ents) { if (e.hp <= 0 || e.down || e.type === 'crate' || e.type === 'med' || e.type === 'memo') continue; if (Math.hypot(e.x - s.x, e.y - s.y) < (e.type === 'boss' ? .7 : .35)) { FP.shotQ = s.q || 0; if (s.w === 'R') fpBoom(s.x, s.y, 1.5, s.z); else fpHurt(e, FPW.L.dmg, false); FP.shotQ = 0; gone = true; break; } }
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
  const rainbow = (h, l) => { const [r, g, b] = hslRgb(h, 1, l || .62); return fpRGB(r, g, b); };
  const ring = (cx, d, z, rW, col, th) => { // кольцо вокруг точки мира (телеграф выстрела, появление врага)
    const r = H / d * rW, cy = hor + (H / d) * (.5 - z), t = Math.max(1, th || k);
    for (let sx = Math.max(0, Math.round(cx - r - t)); sx < Math.min(W, Math.round(cx + r + t)); sx++) { if (d >= zb[sx]) continue;
      for (let y = Math.max(0, Math.round(cy - r - t)); y < Math.min(H, Math.round(cy + r + t)); y++) { const dd = Math.abs(Math.hypot(sx - cx, y - cy) - r); if (dd <= t * .6) buf[y * W + sx] = col; } }
  };
  for (const [d, kind, o, p] of list) {
    if (kind === 0) {
      const e = o, white = e.hit > .5;
      if (e.born) ring(p[2], d, .45, .2 + (.35 - e.born) * 2.5, e.born > .15 ? 0xffffffff : rainbow(FP.t * 400), 2 * k);
      if (false) ring(p[2], d, (FPE[e.type].fly || 0) + FPE[e.type].h * .6, .18 + (1 - RB.ph) * .55, rainbow(FP.t * 500 + e.x * 40), Math.max(k, Math.round(H / d * .03)));
      if (e.type === 'orb') { const z = .85 + Math.sin(e.t * 3) * .08, h0 = FP.t * 200 + e.x * 30; glow(p[2], d, z, .16, rainbow(h0, .85), rainbow(h0 + 60)); ring(p[2], d, z, .24 + Math.sin(FP.t * 8) * .02, rainbow(h0 + 180), k); continue; }
      if (e.type === 'barrel') blit(S.barrel, p[2], d, FPE.barrel.h, 0, white);
      else if (e.type === 'crate') { blit(S.crate, p[2], d, .38, Math.abs(Math.sin(e.t * 3)) * .08, false); const ch = H / d * .16; if (ch > 2) { const cy = hor + (H / d) * (.5 - .14) - ch; const L = { S: 0xff2eb0ff, L: 0xffffe75f, R: 0xff4a7aff, D: 0xff7aff9d }[e.w]; for (let sx = Math.max(0, Math.round(p[2] - ch / 3)); sx < Math.min(W, Math.round(p[2] + ch / 3)); sx++) if (d < zb[sx]) for (let y = Math.max(0, Math.round(cy)); y < Math.min(H, Math.round(cy + ch)); y++) buf[y * W + sx] = L; } }
      else if (e.type === 'med') blit(e.arm ? (S.armor || S.med) : S.med, p[2], d, e.arm ? .38 : .3, Math.abs(Math.sin(e.t * 2.5)) * .05, false);
      else if (e.type === 'memo') blit(S.memo || S.crate, p[2], d, .55, 0, false);
      else if (e.type === 'trooper' || e.type === 'brute') { const pre = e.type === 'trooper' ? 'trooper' + (e.kit || '') : 'brute'; blit(S[pre + (e.st > 0 ? 'F' : Math.floor(e.t * 4) % 2 ? '1' : '0')], p[2], d, FPE[e.type].h, 0, white); }
      else if (e.type === 'drone') blit(S['drone' + (Math.floor(e.t * 10) % 2)], p[2], d, FPE.drone.h, FPE.drone.fly + Math.sin(e.t * 2) * .05, white);
      else if (e.type === 'crawler') blit(S['crawler' + (Math.floor(e.t * 8) % 2)], p[2], d, FPE.crawler.h, 0, white);
      else if (e.type === 'boss') { blit(S.boss, p[2], d, FPE.boss.h * (e.down ? .82 : 1), e.down ? 0 : .1 + Math.sin(e.t * 1.5) * .05, white || (e.dying && Math.random() < .3)); }
    } else if (kind === 1) {
      const s = o;
      if (s.bt) { const h0 = FP.t * 600 + s.ox * 20; glow(p[2], d, s.z, s.big ? .14 : .1, s.back ? 0xffffffff : rainbow(h0, .85), s.back ? 0xffffe0a0 : rainbow(h0 + 90)); continue; }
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
  const now = performance.now();
  // транс: чем больше комбо, тем сильнее мир переливается цветами в такт
  if (false) { x.globalCompositeOperation = 'hue'; x.fillStyle = `hsla(${(FP.t * 70 + A.hue) % 360},100%,50%,${(FP.trance * .55).toFixed(2)})`; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'source-over'; }
  const pulse = Math.pow(1 - RB.ph, 3);
  if (pulse > .05) { x.globalCompositeOperation = 'lighter'; x.fillStyle = `hsla(${(A.hue + 180) % 360},100%,60%,${(pulse * (.03 + FP.trance * .08)).toFixed(3)})`; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'source-over'; }
  // пустота сзади (в игре): тёмные края экрана
  if (false) { const v = 0; if (v > 0) { const gr = x.createRadialGradient(W / 2, H / 2, H * .25, W / 2, H / 2, W * .7); gr.addColorStop(0, 'rgba(20,0,30,0)'); gr.addColorStop(1, `rgba(20,0,30,${(v * .9).toFixed(2)})`); x.fillStyle = gr; x.fillRect(0, 0, W, H); } }
  // взмах клинка
  if (FP.slash > 0) { const a = FP.slash / .2; x.lineWidth = 3 * k; x.lineCap = 'round';
    for (let i = 0; i < 3; i++) { x.strokeStyle = `hsla(${(FP.t * 500 + i * 60) % 360},100%,70%,${(a * (1 - i * .25)).toFixed(2)})`; x.beginPath(); x.arc(W * .5, H * 1.15, H * (.7 + i * .05), Math.PI * (1.1 + (1 - a) * .3), Math.PI * (1.6 + (1 - a) * .3)); x.stroke(); } }
  // кольцо парирования: сжимается к доле, когда прилетит выстрел
  const inc = null;
  if (inc) { const left = (inc.t1 - now) / RB.per, r = (5 + Math.max(0, left) * 16) * k, near = Math.abs(inc.t1 - now) < 150;
    x.lineWidth = (near ? 2.5 : 1.5) * k; x.strokeStyle = near ? '#ffffff' : `hsl(${(FP.t * 400) % 360},100%,65%)`; x.beginPath(); x.arc(W / 2, H / 2, r, 0, TAU); x.stroke();
    x.lineWidth = k; x.strokeStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.arc(W / 2, H / 2, 5 * k, 0, TAU); x.stroke(); }
  if (FP.hurt > 0) { x.fillStyle = `rgba(200,20,20,${(FP.hurt * .3).toFixed(2)})`; x.fillRect(0, 0, W, H); }
  if (FP.flash > .3) { x.fillStyle = `rgba(255,240,200,${((FP.flash - .3) * .25).toFixed(2)})`; x.fillRect(0, 0, W, H); }
  // интерфейс
  const fs = 7 * k;
  const cg = Math.round((1 + pulse * 1.5) * k); // прицел пульсирует в долю
  const onb = rbErr() < 110; // окно «в долю»: прицел золотой, рядом ×2 — стреляй сейчас
  if (FP.hm > 0) { const a = FP.hm / .25, r = (4 + (1 - a) * 2) * k; x.strokeStyle = FP.hmQ ? `rgba(255,215,80,${a.toFixed(2)})` : `rgba(255,255,255,${a.toFixed(2)})`; x.lineWidth = (FP.hmQ ? 1.6 : 1) * k;
    x.beginPath(); for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { x.moveTo(W / 2 + sx * r, H / 2 + sy * r); x.lineTo(W / 2 + sx * (r + 3 * k), H / 2 + sy * (r + 3 * k)); } x.stroke();
    if (FP.hmQ) rgText(x, '×2', W / 2 + 8 * k, H / 2 - 12 * k, fs * .9, '#ffd24a'); }
  if (onb) { x.fillStyle = 'rgba(255,215,80,.9)'; x.beginPath(); x.arc(W / 2, H / 2 + .5 * k, 1.2 * k, 0, TAU); x.fill(); }
  x.fillStyle = onb ? '#ffd24a' : 'rgba(255,255,255,.75)'; x.fillRect(W / 2 - 2 * k - cg, H / 2, 2 * k, k); x.fillRect(W / 2 + cg, H / 2, 2 * k, k); x.fillRect(W / 2, H / 2 - 2 * k - cg, k, 2 * k); x.fillRect(W / 2, H / 2 + cg, k, 2 * k);
  rgText(x, String(FP.score).padStart(7, '0'), 3 * k, 2 * k, fs, '#fff');
  if (FP.combo > 1) rgText(x, 'x' + fpMult() + '  ' + FP.combo + ' COMBO', 3 * k, 2 * k + fs * 1.3, fs * .9, `hsl(${(FP.t * 300) % 360},100%,70%)`);
  FP.pops.forEach((q, i) => { const a = 1 - q.t; x.globalAlpha = clamp(a * 1.5, 0, 1); rgText(x, q.txt, W / 2, H * .64 + i * fs * .95 - q.t * 6 * k, fs * (.95 - q.t * .2), q.col, 'center'); x.globalAlpha = 1; });
  rgText(x, Math.floor((FP.far - FP.x0) * 2) + ' M', W - 3 * k, 2 * k, fs, '#9dffb0', 'right');
  const hp = Math.round(P.hp), ar = Math.round(P.ar || 0), bw = 46 * k, bx0 = 3 * k, by0 = H - 5 * k;
  rgText(x, '+' + hp, 3 * k, H - fs * 2.6 - 5 * k, fs * 1.3, hp > 50 ? '#7dff8a' : hp > 25 ? '#ffd24a' : '#ff4a5a');
  if (ar > 0) rgText(x, '◆' + ar, 3 * k + fs * 3.4, H - fs * 2.6 - 5 * k + fs * .3, fs, '#7ab8ff');
  x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(bx0 - k, by0 - 5 * k, bw + 2 * k, 7 * k);
  x.fillStyle = hp > 50 ? '#4ccf5c' : hp > 25 ? '#e0b030' : '#e03a3a'; x.fillRect(bx0, by0 - 4 * k, bw * hp / 100, 2.4 * k);
  x.fillStyle = '#4a8ae8'; x.fillRect(bx0, by0 - .8 * k, bw * ar / 100, 1.6 * k);
  if (FP.armHit > 0) { const g = x.createRadialGradient(W / 2, H / 2, H * .35, W / 2, H / 2, W * .65); g.addColorStop(0, 'rgba(90,160,255,0)'); g.addColorStop(1, `rgba(90,160,255,${(FP.armHit * 1.6).toFixed(2)})`); x.fillStyle = g; x.fillRect(0, 0, W, H); }
  fpAmmoHud(x, W, H, k, fs);
  const bs = FP.ents.find(e => e.type === 'boss' && e.hp > 0 && e.awake && !e.down);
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
// умения: 1 удар, 2 вампиризм (бьёт и лечит), 3 огненный шар (поджигает), 4 молния, 5 заморозка (враг стоит и получает ×1.5), 6 ярость
const MMOSK = [{ cd: .55, mult: 1, mana: 0 }, { cd: 2.2, mult: 1.4, mana: .07, drain: .6 }, { cd: 5, mult: 3, mana: .18 }, { cd: 6, mult: 4.2, mana: .22, bolt: 1 }, { cd: 9, mult: 1.2, mana: .2, frz: 3.2 }, { cd: 25, rage: 8, mana: .1 }];
const mmoHeroMax = () => Math.round(100 * Math.pow(1.15, MMO.lvl - 1));
const mmoAtk = () => 10 * Math.pow(1.17, MMO.lvl - 1) * (MMO.rage > 0 ? 1.6 : 1);
function mmoMob() {
  const elite = MMO.kills > 0 && MMO.kills % 10 === 9, k = MMO.kills % 3, L = MMO.lvl;
  MMO.mob = { kind: k, elite, lvl: L + (elite ? 2 : 0), hp: 1, max: 1, maxV: Math.round(42 * Math.pow(1.24, L - 1) * (elite ? 4 : 1)), atkV: 4.5 * Math.pow(1.15, L - 1) * (elite ? 1.8 : 1), st: 'spawn', t: 0, hit: 0, kb: 0, acd: 1.6, lunge: 0, stun: 0 };
}
function mmoReset(play) { MMO.play = !!play; MMO.lvl = 1; MMO.xp = 0; MMO.kills = 0; MMO.gold = 0; MMO.hp = 1; MMO.mana = 1; MMO.rage = 0; MMO.dead = 0; MMO.cdT = [0, 0, 0, 0, 0, 0]; MMO.nums = []; MMO.sp = []; MMO.hsp = []; MMO.fb = null; mmoMob(); MMO.init = true; }
function mmoDamage(mult, stun) {
  const m = MMO.mob; if (!m || m.st !== 'alive') return;
  const q = MMO.q || 0, crit = q > 0 || Math.random() < .18, dmg = Math.round(mmoAtk() * mult * (crit ? 2 : 1) * (m.frz > 0 ? 1.5 : 1) * rnd(.85, 1.15) * (A.playing ? .9 + A.bass * .3 : 1)); MMO.lastDmg = dmg;
  m.hp = Math.max(0, m.hp - dmg / m.maxV); m.hit = 1; m.kb = 1; if (stun) m.stun = stun;
  MMO.nums.push({ v: q === 2 ? dmg + ' PERFECT' : q ? dmg + ' BEAT' : dmg, crit, t: 0, dx: rnd(-.04, .04) });
  if (m.hp <= 0) {
    m.st = 'dying'; m.t = 0; MMO.kills++; const g = Math.round((3 + MMO.lvl * 2) * (m.elite ? 5 : 1) * rnd(.8, 1.3)); MMO.gold += g;
    MMO.xp += (m.elite ? 3 : 1) / (4 + MMO.lvl * .6);
    for (let i = 0; i < (m.elite ? 24 : 10); i++) MMO.sp.push({ x: rnd(-.03, .03), y: 0, vy: rnd(.1, .3), t: 0, c: Math.random() < .5 ? '#ffd24a' : '#fff6c0' });
    while (MMO.xp >= 1) { MMO.xp -= 1; MMO.lvl++; MMO.lvlT = 1.8; MMO.nums.push({ v: 'DING!', crit: true, t: 0, dx: .03 }); MMO.hp = 1; MMO.mana = 1; }
  }
}
function mmoCast(i) {
  const S = MMOSK[i], m = MMO.mob;
  if (MMO.dead || MMO.cdT[i] > 0 || MMO.mana < S.mana) return false;
  if (!S.heal && !S.rage && (!m || m.st !== 'alive')) return false;
  MMO.cdT[i] = S.cd; MMO.mana -= S.mana; MMO.slot = i; MMO.cdT[0] = Math.max(MMO.cdT[0], .35);
  MMO.q = rbHit(); MMO.streak = MMO.q ? (MMO.streak || 0) + 1 : 0; if (MMO.q) MMO.mana = Math.min(1, MMO.mana + .04); // удар в долю — крит и немного маны
  const m2 = MMO.mob; MMO.fx = MMO.fx || [];
  if (S.drain) { MMO.swing = 1; MMO.lastDmg = 0; mmoDamage(S.mult); const h = MMO.lastDmg * S.drain / mmoHeroMax(); MMO.hp = Math.min(1, MMO.hp + h); MMO.fx.push({ k: 'drain', t: 0 }); if (h > 0) MMO.nums.push({ v: '+' + Math.round(h * mmoHeroMax()), heal: 1, crit: false, t: 0, dx: 0 }); return true; }
  if (S.bolt) { MMO.fx.push({ k: 'bolt', t: 0, seed: Math.random() * 99 }); MMO.flash = 1; mmoDamage(S.mult); return true; }
  if (S.frz) { mmoDamage(S.mult); if (m2) { m2.frz = S.frz; m2.stun = Math.max(m2.stun, S.frz); } MMO.fx.push({ k: 'ice', t: 0 }); return true; }
  if (S.heal) { MMO.hp = Math.min(1, MMO.hp + S.heal); for (let k = 0; k < 14; k++) MMO.hsp.push({ x: rnd(-.05, .05), y: rnd(0, .1), vy: rnd(.15, .35), t: 0 }); MMO.nums.push({ v: '+' + Math.round(S.heal * mmoHeroMax()), heal: 1, crit: false, t: 0, dx: 0 }); return true; }
  if (S.rage) { MMO.rage = S.rage; if (Math.random() < .3) MMO.nums.push({ v: 'LEEEEROY!', crit: true, t: 0, dx: -.03 }); return true; }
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
  if (MMO.fb) { MMO.fb.t += dt * 2.2; if (MMO.fb.t >= 1) { mmoDamage(MMO.fb.mult); if (m.st === 'alive') m.burn = 3; MMO.fb = null; } }
  m.frz = Math.max(0, (m.frz || 0) - dt); MMO.flash = Math.max(0, (MMO.flash || 0) - dt * 4);
  if (m.burn > 0 && m.st === 'alive') { m.burn -= dt; m.bt = (m.bt || 0) + dt; if (m.bt > .5) { m.bt = 0; MMO.q = 0; mmoDamage(.35); } } else m.burn = 0;
  MMO.fx = (MMO.fx || []).filter(f => (f.t += dt) < (f.k === 'ice' ? .6 : f.k === 'bolt' ? .4 : .7));
  if (MMO.dead) { MMO.dead -= dt; if (MMO.dead <= 0) { MMO.hp = 1; MMO.mana = 1; MMO.xp *= .7; mmoMob(); } }
  else if (m.st === 'spawn' && m.t > .7) { m.st = 'alive'; m.t = 0; }
  else if (m.st === 'dying' && m.t > 1.1) { mmoMob(); }
  else if (m.st === 'alive') {
    // моб бьёт в ответ
    m.acd -= dt * (m.stun ? 0 : 1);
    if (m.acd <= 0) { m.acd = m.elite ? 1.3 : 1.7; m.lunge = 1; const dmg = m.atkV * rnd(.8, 1.2) * (MMO.play ? 1 : .6); MMO.hp = Math.max(.2, MMO.hp - dmg / mmoHeroMax()); MMO.hit = 1; // ниже 20% не падает: бесконечная игра без смерти
      MMO.nums.push({ v: '-' + Math.round(dmg), hurt: 1, crit: false, t: 0, dx: 0 });
      if (MMO.hp <= 0) { MMO.dead = 3; MMO.fb = null; } }
    if (MMO.play) {
      if (GKP.has('Space') || GKP.has('KeyX') || GKP.has('KeyJ') || GKP.has('Mouse0')) mmoCast(0);
      for (let i = 0; i < 6; i++) if (GKP.has('Digit' + (i + 1))) mmoCast(i);
      // зажатый пробел — автоатака (в такт выгоднее жать самому)
      if ((GK.has('Space') || GK.has('KeyX')) && rbErr() < 60) mmoCast(0);
    } else {
      // демо: лечится, когда мало здоровья, умения — в доли такта, обычный удар — по таймеру
      MMO.cd -= dt;
      const beat = MMO.bn !== RB.n && rbErr() < 40; if (beat) MMO.bn = RB.n; // демо бьёт строго в доли
      if (beat && (mmoCast(5) || (MMO.hp < .55 && mmoCast(1)) || (m.elite || Math.random() < .6) && (mmoCast(3) || mmoCast(4) || mmoCast(2) || mmoCast(1)) || mmoCast(0))) MMO.cd = A.playing ? .32 : .9;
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
  if (m.frz > 0) { const a = Math.min(1, m.frz * 2), hh = m.kind === 2 ? 28 : 15; x.globalAlpha = Math.max(0, ma) * a; // ледяная глыба
    x.fillStyle = 'rgba(150,220,255,.55)'; x.beginPath(); x.moveTo(-13 * u, 0); x.lineTo(-14 * u, -hh * .6 * u); x.lineTo(-8 * u, -hh * u); x.lineTo(6 * u, -(hh + 2) * u); x.lineTo(12 * u, -hh * .5 * u); x.lineTo(11 * u, 0); x.closePath(); x.fill();
    x.strokeStyle = 'rgba(235,250,255,.9)'; x.lineWidth = Math.max(1, .7 * u); x.stroke(); x.fillStyle = 'rgba(255,255,255,.75)'; x.fillRect(-9 * u, -hh * .8 * u, 2 * u, hh * .45 * u); x.fillRect(4 * u, -hh * .9 * u, 1.2 * u, hh * .3 * u); }
  if (m.burn > 0) { x.globalAlpha = Math.max(0, ma); for (let i = 0; i < 5; i++) { const fx2 = (-8 + i * 4) * u, fh = (5 + Math.sin(MMO.t * 14 + i * 2) * 2) * u; x.fillStyle = i % 2 ? '#ff7a2a' : '#ffd24a'; x.beginPath(); x.moveTo(fx2 - 1.6 * u, -10 * u); x.quadraticCurveTo(fx2, -10 * u - fh * 1.6, fx2 + 1.6 * u, -10 * u); x.fill(); } }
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
  for (const f of MMO.fx || []) {
    if (f.k === 'bolt') { const a = 1 - f.t / .4; let px = mx + (hash2(f.seed | 0, 1) - .5) * 20 * u, py = 0; const pts = [[px, py]];
      while (py < my - 14 * u) { py += 6 * u; px += (hash2(f.seed | 0, py | 0) - .5) * 10 * u; px += (mx - px) * .25; pts.push([px, py]); } pts.push([mx, my - 12 * u]);
      for (const [lw, c] of [[9 * u, `rgba(120,200,255,${(a * .4).toFixed(2)})`], [3.5 * u, `rgba(200,240,255,${a.toFixed(2)})`], [1.4 * u, `rgba(255,255,255,${a.toFixed(2)})`]]) { x.strokeStyle = c; x.lineWidth = Math.max(1, lw); x.lineJoin = 'round'; x.beginPath(); pts.forEach(([X, Y], i) => i ? x.lineTo(X, Y) : x.moveTo(X, Y)); x.stroke(); }
      x.fillStyle = `rgba(200,240,255,${(a * .5).toFixed(2)})`; x.beginPath(); x.ellipse(mx, my - 4 * u, 14 * u * (1 + f.t), 3 * u, 0, 0, TAU); x.fill(); }
    if (f.k === 'drain') { const a = 1 - f.t / .7; for (let i = 0; i < 8; i++) { const q = clamp(f.t * 1.8 - i * .08, 0, 1), X = mx + (hx - mx) * q, Y = my - 12 * u + (hy - 14 * u - (my - 12 * u)) * q - Math.sin(q * Math.PI) * 10 * u; if (q <= 0 || q >= 1) continue; x.fillStyle = `rgba(220,30,60,${a.toFixed(2)})`; x.beginPath(); x.arc(X, Y, 1.4 * u, 0, TAU); x.fill(); } }
    if (f.k === 'ice') { const a = 1 - f.t / .6; x.strokeStyle = `rgba(190,235,255,${a.toFixed(2)})`; x.lineWidth = Math.max(1, u); for (let i = 0; i < 6; i++) { const an = i * Math.PI / 3 + f.t * 2, r = (6 + f.t * 30) * u; x.beginPath(); x.moveTo(mx + Math.cos(an) * r * .4, my - 10 * u + Math.sin(an) * r * .4); x.lineTo(mx + Math.cos(an) * r, my - 10 * u + Math.sin(an) * r); x.stroke(); } }
  }
  if (MMO.flash > 0) { x.fillStyle = `rgba(210,235,255,${(MMO.flash * .35).toFixed(2)})`; x.fillRect(0, 0, W, H); }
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
    { const c = sS / 2, cx = X + c, cy = Y + c; x.save(); x.strokeStyle = '#fff'; x.fillStyle = '#fff'; x.lineWidth = Math.max(1, sS * .09); x.lineCap = 'round'; x.beginPath(); // значки: меч, капля, огонь, молния, снежинка, кулак
      if (i === 0) { x.moveTo(cx - c * .5, cy + c * .5); x.lineTo(cx + c * .5, cy - c * .5); x.moveTo(cx - c * .5, cy); x.lineTo(cx, cy + c * .5); x.stroke(); }
      else if (i === 1) { x.fillStyle = '#ff4a5a'; x.moveTo(cx, cy - c * .6); x.quadraticCurveTo(cx + c * .55, cy + c * .1, cx, cy + c * .55); x.quadraticCurveTo(cx - c * .55, cy + c * .1, cx, cy - c * .6); x.fill(); }
      else if (i === 2) { x.fillStyle = '#ffd24a'; x.moveTo(cx - c * .4, cy + c * .5); x.quadraticCurveTo(cx - c * .5, cy - c * .2, cx, cy - c * .65); x.quadraticCurveTo(cx + c * .5, cy - c * .1, cx + c * .4, cy + c * .5); x.fill(); }
      else if (i === 3) { x.fillStyle = '#fff6a0'; x.moveTo(cx + c * .15, cy - c * .65); x.lineTo(cx - c * .35, cy + c * .05); x.lineTo(cx, cy + c * .05); x.lineTo(cx - c * .15, cy + c * .65); x.lineTo(cx + c * .35, cy - c * .1); x.lineTo(cx, cy - c * .1); x.closePath(); x.fill(); }
      else if (i === 4) { for (let k2 = 0; k2 < 3; k2++) { const an = k2 * Math.PI / 3; x.moveTo(cx - Math.cos(an) * c * .6, cy - Math.sin(an) * c * .6); x.lineTo(cx + Math.cos(an) * c * .6, cy + Math.sin(an) * c * .6); } x.stroke(); }
      else { x.fillStyle = '#ffb0a0'; x.fillRect(cx - c * .45, cy - c * .3, c * .9, c * .65); } x.restore(); }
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
/* ---- общий «скелет» для бойцов: конечности по углам, поза зависит от действия, все качаются в долю ---- */
// угол 0 — вниз, плюс — вперёд по взгляду. Длины в «единицах» (высота экрана = 100 единиц).
const RIG = { torso: 12, ua: 7, fa: 7, th: 8, sh: 8.5, head: 3.6 };
function rigPose(st, t, dur, bob) {
  const p = dur ? clamp(t / dur, 0, 1) : 0, ext = p < .45 ? Math.sin(p / .45 * Math.PI / 2) : Math.max(0, 1 - (p - .45) / .55);
  const P = { lean: .08, a1: 1.0, e1: 1.6, a2: .6, e2: 1.9, h1: .35, k1: -.2, h2: -.35, k2: .12, dy: bob };
  if (st === 'walk' || st === 'run') { const s = Math.sin(t * (st === 'run' ? 13 : 9)); P.h1 = s * .55; P.k1 = -.35 - Math.max(0, -s) * .6; P.h2 = -s * .55; P.k2 = -.35 - Math.max(0, s) * .6; P.dy = Math.abs(s) * -.8; if (st === 'run') P.lean = .3; }
  else if (st === 'punch') { P.a1 = 1 + .6 * ext; P.e1 = 1.6 * (1 - ext); P.lean = .08 + .18 * ext; P.h1 = .5; P.h2 = -.5; }
  else if (st === 'kick') { P.h1 = .35 + 1.35 * ext; P.k1 = -.25 * (1 - ext); P.lean = -.3 * ext; P.a1 = 1.4; P.e1 = 1.2; P.a2 = -.4; P.e2 = .9; P.h2 = -.15; }
  else if (st === 'block') { P.a1 = 1.25; P.e1 = 2.4; P.a2 = 1.05; P.e2 = 2.5; P.lean = -.05; P.dy = 1.5; P.h1 = .5; P.k1 = -.5; P.h2 = -.5; P.k2 = .3; }
  else if (st === 'hit') { P.lean = -.45; P.a1 = -.3; P.e1 = .4; P.a2 = -.6; P.e2 = .3; P.h1 = .25; P.h2 = -.6; }
  else if (st === 'jump') { P.h1 = 1.1; P.k1 = -1.9; P.h2 = .7; P.k2 = -1.7; P.a1 = 1.8; P.e1 = 1; P.a2 = 2; P.e2 = .9; }
  else if (st === 'special') { P.a1 = 1.57; P.e1 = 0; P.a2 = 1.45; P.e2 = .1; P.lean = .22 * ext + .05; P.h1 = .6; P.h2 = -.6; }
  else if (st === 'win') { P.a1 = 3; P.e1 = .1; P.a2 = .3; P.e2 = .3; P.dy = bob * 2; }
  else if (st === 'ko') { P.lean = -1.45 * Math.min(1, t * 3); P.a1 = -.2; P.e1 = .2; P.a2 = .2; P.e2 = .2; P.h1 = 1.4 * Math.min(1, t * 3); P.k1 = -.1; P.h2 = 1.3 * Math.min(1, t * 3); P.k2 = 0; P.dy = Math.min(1, t * 3) * 13; }
  return P;
}
// рисует бойца: col = { skin, top, bot, belt, hair, band, out }; ret — точки (кисть, стопа) для попаданий и оружия
function rigDraw(x, cx, gy, face, P, col, u, sc, extra) {
  sc = sc || 1; const L = k => k * u * sc, dir = a => [Math.sin(a) * face, Math.cos(a)];
  const hip = [cx, gy - L(RIG.th + RIG.sh - 1) + P.dy * u];
  const lt = P.lean, neck = [hip[0] + Math.sin(lt) * face * L(RIG.torso), hip[1] - Math.cos(lt) * L(RIG.torso)];
  const sh = [neck[0] - Math.sin(lt) * face * L(1.5), neck[1] + Math.cos(lt) * L(1.5)];
  const limb = (o, a, b, l1, l2) => { const d1 = dir(a), e = [o[0] + d1[0] * L(l1), o[1] + d1[1] * L(l1)], d2 = dir(a + b), h = [e[0] + d2[0] * L(l2), e[1] + d2[1] * L(l2)]; return [o, e, h]; };
  const seg = (pts, w, c) => { x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = col.out || '#120c14'; x.lineWidth = w + 2 * Math.max(1, u * .5); x.beginPath(); x.moveTo(...pts[0]); for (const p of pts.slice(1)) x.lineTo(...p); x.stroke(); x.strokeStyle = c; x.lineWidth = w; x.stroke(); };
  const arm2 = limb(sh, P.a2, P.e2, RIG.ua, RIG.fa), leg2 = limb(hip, P.h2, P.k2, RIG.th, RIG.sh);
  const arm1 = limb(sh, P.a1, P.e1, RIG.ua, RIG.fa), leg1 = limb(hip, P.h1, P.k1, RIG.th, RIG.sh);
  const dk = c => shade(c, .7);
  // тень на полу
  x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.ellipse(cx, gy + u * .6, L(7), L(1.6), 0, 0, TAU); x.fill();
  seg(leg2, L(3.2), dk(col.bot)); seg(arm2, L(2.6), dk(col.skin));
  if (extra && extra.back) extra.back(arm2[2]);
  seg([hip, neck], L(5.4), col.top); // торс
  x.fillStyle = col.belt; x.fillRect(hip[0] - L(2.8), hip[1] - L(1.6), L(5.6), L(1.6));
  if (col.chest) { x.fillStyle = col.chest; x.fillRect(neck[0] - L(1.6) + Math.sin(lt) * face * L(-3), neck[1] + L(1.5), L(3.2), L(5)); }
  // голова
  const hd = [neck[0] + Math.sin(lt) * face * L(3.2), neck[1] - Math.cos(lt) * L(3.2)], hr = L(RIG.head);
  x.fillStyle = col.out || '#120c14'; x.beginPath(); x.arc(hd[0], hd[1], hr + Math.max(1, u * .5), 0, TAU); x.fill();
  x.fillStyle = col.skin; x.beginPath(); x.arc(hd[0], hd[1], hr, 0, TAU); x.fill();
  if (col.hair) { x.fillStyle = col.hair; x.beginPath(); x.arc(hd[0] - face * L(.4), hd[1] - L(.6), hr, Math.PI * 1.05, Math.PI * 1.95); x.fill(); }
  if (col.helm) { x.fillStyle = col.helm; x.beginPath(); x.arc(hd[0], hd[1] - L(.3), hr + u * .3, Math.PI, TAU); x.fill(); x.fillRect(hd[0] - face * L(1) - L(1.6) * (face < 0 ? 0 : 1), hd[1] - L(.4), L(1.6), L(3.4));
    if (col.crest) { x.fillStyle = col.crest; x.beginPath(); x.ellipse(hd[0] - face * L(.8), hd[1] - hr - L(.8), L(3.4), L(1.4), -face * .3, 0, TAU); x.fill(); } }
  if (col.band) { x.fillStyle = col.band; x.fillRect(hd[0] - hr, hd[1] - L(1.2), hr * 2, L(1)); const w = Math.sin(performance.now() / 120 + cx) * L(1);
    x.strokeStyle = col.band; x.lineWidth = L(.8); x.beginPath(); x.moveTo(hd[0] - face * hr, hd[1] - L(.7)); x.quadraticCurveTo(hd[0] - face * (hr + L(3)), hd[1] + w, hd[0] - face * (hr + L(6)), hd[1] + L(1) - w); x.stroke(); }
  if (col.beard) { x.fillStyle = col.beard; x.beginPath(); x.arc(hd[0] + face * L(.8), hd[1] + L(1.6), L(2.2), 0, Math.PI); x.fill(); }
  x.fillStyle = col.eye || '#fff'; x.fillRect(hd[0] + face * L(1.5) - u * .5, hd[1] - L(.6), Math.max(1, u), Math.max(1, u));
  seg(leg1, L(3.4), col.bot); seg(arm1, L(2.8), col.skin);
  x.fillStyle = col.glove || col.skin; x.beginPath(); x.arc(arm1[2][0], arm1[2][1], L(1.7), 0, TAU); x.fill(); x.beginPath(); x.arc(arm2[2][0], arm2[2][1], L(1.5), 0, TAU); x.fill();
  x.fillStyle = col.feet || '#2a2026'; x.fillRect(leg1[2][0] - L(1.2), leg1[2][1] - L(1), L(3) * 1, L(1.6)); x.fillRect(leg2[2][0] - L(1.2), leg2[2][1] - L(1), L(3), L(1.6));
  if (extra && extra.front) extra.front(arm1[2]);
  return { hand: arm1[2], hand2: arm2[2], foot: leg1[2], head: hd };
}
function shade(c, k) { const n = parseInt(c.slice(1), 16); return `rgb(${((n >> 16) & 255) * k | 0},${((n >> 8) & 255) * k | 0},${(n & 255) * k | 0})`; }
const gTxt = (x, s, X, Y, sz, col, al) => rgText(x, s, X, Y, sz, col, al);

/* ---- файтинг 1 на 1 во дворе храма: удар, начатый в долю, сильнее; демо дерётся в ритм; соперники бесконечны ---- */
const FG = { init: false, play: false, f: [], proj: [], parts: [], pops: [], round: 1, timer: 60, state: 'intro', stT: 0, lvl: 1, bn: 0, t: 0, score: 0, best: 0, crowd: null };
const FGMV = { punch: { dur: .26, a0: .07, a1: .15, reach: 14, dmg: 5, kb: 14 }, kick: { dur: .4, a0: .15, a1: .26, reach: 18, dmg: 8, kb: 24 }, special: { dur: .5, fire: .22, cost: 50 } };
const FGPAL = [
  { skin: '#f0b48a', top: '#f2f0ea', bot: '#e6e2d8', belt: '#1b1b1f', band: '#e0303a', hair: '#2a1a12', glove: '#c0303a' },
  { skin: '#c98d62', top: '#2f6ae0', bot: '#244fae', belt: '#f2d24a', hair: '#141018', band: '#ffd24a', glove: '#2f6ae0' },
  { skin: '#8a5a3a', top: '#2a2a30', bot: '#1d1d22', belt: '#e07a2a', hair: '#e8e8e8', band: '#e07a2a', glove: '#3a3a40' },
  { skin: '#f3c9a0', top: '#7a2fd0', bot: '#5a20a0', belt: '#55f0c0', hair: '#d04a8a', band: '#55f0c0', glove: '#55f0c0' },
  { skin: '#a8c890', top: '#3f8a3a', bot: '#2c6a2a', belt: '#1b1b1f', hair: '#1b1b1f', band: '#f2f0ea', glove: '#1b1b1f' },
  { skin: '#e8a878', top: '#d08a2a', bot: '#a86a1a', belt: '#5a2a12', hair: '#5a2a12', band: '#5a2a12', glove: '#5a2a12' }
];
function fgFighter(i, pal) { return { x: i ? 70 : 30, y: 0, vy: 0, face: i ? -1 : 1, hp: 100, en: 0, st: 'idle', t: 0, mv: null, did: false, q: 0, cpu: true, col: pal, dec: 0, blockT: 0, wins: 0, stun: 0 }; }
function fgReset(play) {
  FG.play = !!play; FG.lvl = 1; FG.score = 0; FG.bn = RB.n;
  FG.f = [fgFighter(0, FGPAL[0]), fgFighter(1, FGPAL[1])]; FG.f[0].cpu = !play;
  fgRound(1); FG.init = true;
}
function fgRound(n) {
  FG.round = n; FG.timer = 60; FG.state = 'intro'; FG.stT = 1.4; FG.proj = []; FG.pops = [];
  FG.f.forEach((f, i) => Object.assign(f, { x: i ? 70 : 30, y: 0, vy: 0, face: i ? -1 : 1, hp: 100, st: 'idle', t: 0, mv: null, stun: 0, blockT: 0 }));
  FG.msg = 'ROUND ' + n;
}
function fgPop(txt, col, x) { FG.pops.push({ txt, col, x, t: 0 }); if (FG.pops.length > 4) FG.pops.shift(); }
function fgAttack(f, k) {
  if (f.mv || f.stun > 0 || f.st === 'ko') return;
  if (k === 'special') { if (f.en < FGMV.special.cost) return; f.en -= FGMV.special.cost; }
  f.mv = k; f.t = 0; f.did = false; f.st = k; f.q = rbHit(); if (f.q === 2 && Math.random() < .05 && !(FG.toasty > 0)) FG.toasty = 1.4;
  if (f.q) { f.en = Math.min(100, f.en + 8); fgPop(f.q === 2 ? 'PERFECT' : 'ON BEAT', f.q === 2 ? '#ffe75f' : '#9dffb0', f.x); }
}
function fgHit(a, b, dmg, kb, proj) {
  const front = Math.sign(a.x - b.x) === b.face || proj;
  if (b.st === 'ko') return;
  const blocked = b.st === 'block' && (proj ? Math.sign((proj.dir || 1)) === -b.face : front);
  const q = a.q || 0, m = q === 2 ? 1.8 : q ? 1.5 : 1;
  if (blocked) { dmg *= .15; b.x += kb * .25 * -b.face * .1; fgSpark(b.x + b.face * 4, 62, '#9dd0ff', 6); }
  else { dmg *= m; b.st = 'hit'; b.t = 0; b.stun = .28 + (q ? .12 : 0); b.mv = null; b.vx = -b.face * kb * (q ? 1.4 : 1); fgSpark(b.x + b.face * 3, 60, q ? '#ffe75f' : '#ffffff', q ? 14 : 8); if (q) FG.flash = .35; }
  b.hp = Math.max(0, b.hp - dmg); a.en = Math.min(100, a.en + dmg * .9); b.en = Math.min(100, b.en + dmg * .5);
  if (!a.cpu && !blocked) FG.score += Math.round(dmg * 10 * (q ? 2 : 1));
  if (b.hp <= 0) { b.st = 'ko'; b.t = 0; b.mv = null; FG.state = 'ko'; FG.stT = 3; FG.msg = a.hp >= 99.5 ? 'FLAWLESS!' : 'K.O.!'; FG.flash = 1; a.wins++; a.st = 'idle'; }
}
function fgSpark(x, y, c, n) { for (let i = 0; i < n; i++) FG.parts.push({ x, y, vx: rnd(-40, 40), vy: rnd(-50, 10), t: 0, life: rnd(.25, .5), c }); }
function fgAI(f, o, dt) {
  f.dec -= dt; const d = Math.abs(o.x - f.x), lvl = f.cpu && FG.play ? FG.lvl : 2;
  let mv = 0;
  if (o.mv && d < 22 && !f.mv && Math.random() < dt * (3 + lvl * .6)) f.blockT = .35;
  if (f.blockT > 0) { f.blockT -= dt; return { mv: 0, block: true }; }
  if (d > 17) mv = 1; else if (d < 8) mv = -1;
  const onBeat = rbErr() < 45 || (lvl > 2 && Math.abs(RB.ph - .5) * RB.per < 35);
  if (!f.mv && onBeat && f.dec <= 0) { f.dec = rnd(.2, .45);
    if (f.en >= 50 && d > 26 && Math.random() < .5) fgAttack(f, 'special');
    else if (d < 13) fgAttack(f, 'punch'); else if (d < 18) fgAttack(f, 'kick');
    else if (Math.random() < .12 && f.y === 0) f.vy = 70; }
  return { mv, block: false };
}
function fgStep(dt) {
  if (!FG.init) fgReset(false);
  FG.t += dt; FG.flash = Math.max(0, (FG.flash || 0) - dt * 3); FG.toasty = Math.max(0, (FG.toasty || 0) - dt);
  for (const q of FG.pops) q.t += dt; FG.pops = FG.pops.filter(q => q.t < .9);
  for (let i = FG.parts.length - 1; i >= 0; i--) { const p = FG.parts[i]; p.t += dt; p.vy += 120 * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.t > p.life) FG.parts.splice(i, 1); }
  if (FG.bn > RB.n || RB.n - FG.bn > 8) FG.bn = RB.n; while (FG.bn < RB.n) { FG.bn++; FG.crowdHop = 1; }
  FG.crowdHop = Math.max(0, (FG.crowdHop || 0) - dt * 4);
  const [a, b] = FG.f;
  if (FG.state === 'intro') { FG.stT -= dt; if (FG.stT < .5) FG.msg = 'FIGHT!'; if (FG.stT <= 0) FG.state = 'fight'; }
  else if (FG.state === 'ko' || FG.state === 'time') {
    FG.stT -= dt; for (const f of FG.f) if (f.st !== 'ko') { f.st = 'win'; } else f.t += dt;
    if (FG.stT <= 0) {
      if (a.wins >= 2 || b.wins >= 2) {
        if (FG.play && b.wins >= 2) { FG.best = Math.max(FG.best, FG.score); FG.msg = 'GAME OVER'; FG.state = 'over'; FG.stT = 3; return; }
        FG.lvl++; if (FG.play) FG.score += 1000 * FG.lvl;
        const pal = FGPAL[1 + (FG.lvl + (FG.play ? 0 : (Math.random() * 4 | 0))) % (FGPAL.length - 1)];
        if (!FG.play) a.col = FGPAL[(FG.lvl * 2) % FGPAL.length] === pal ? FGPAL[0] : FGPAL[(FG.lvl * 2) % FGPAL.length];
        b.col = pal; a.wins = b.wins = 0; fgRound(1); FG.msg = FG.play ? 'NEXT: LV ' + FG.lvl : 'ROUND 1';
      } else fgRound(FG.round + 1);
    }
    return;
  }
  else if (FG.state === 'over') { FG.stT -= dt; if (FG.stT <= 0) fgReset(FG.play); return; }
  if (FG.state === 'fight') { FG.timer -= dt; if (FG.timer <= 0) { FG.timer = 0; const w = a.hp >= b.hp ? a : b; w.wins++; (w === a ? b : a).st = 'ko'; FG.state = 'time'; FG.stT = 3; FG.msg = 'TIME!'; } }
  for (let i = 0; i < 2; i++) {
    const f = FG.f[i], o = FG.f[1 - i]; f.t += dt; f.stun = Math.max(0, f.stun - dt);
    if (f.st === 'ko') continue;
    let ctl = { mv: 0, block: false };
    if (FG.state === 'fight' && f.stun <= 0) {
      if (f.cpu) ctl = fgAI(f, o, dt);
      else { const k = c => GK.has(c), p = c => GKP.has(c);
        const mvx = (k('ArrowRight') || k('KeyD') ? 1 : 0) - (k('ArrowLeft') || k('KeyA') ? 1 : 0); ctl.mv = mvx * f.face; ctl.block = k('ArrowDown') || k('KeyS') || k('ShiftLeft');
        if ((p('ArrowUp') || p('KeyW')) && f.y === 0) f.vy = 70;
        if (p('KeyJ') || p('Space') || p('Mouse0')) fgAttack(f, 'punch'); else if (p('KeyK') || p('KeyX')) fgAttack(f, 'kick'); else if (p('KeyL') || p('KeyC') || p('KeyF') || p('Mouse2')) fgAttack(f, 'special'); }
    }
    f.face = o.x > f.x ? 1 : -1;
    if (f.mv) { const M = FGMV[f.mv];
      if (f.mv === 'special') { if (!f.did && f.t >= M.fire) { f.did = true; FG.proj.push({ x: f.x + f.face * 8, y: 58, dir: f.face, own: f, q: f.q, t: 0 }); } }
      else if (!f.did && f.t >= M.a0 && f.t <= M.a1 && Math.abs(o.x - f.x) < M.reach && Math.abs(o.y - f.y) < 16) { f.did = true; fgHit(f, o, M.dmg, M.kb); }
      if (f.t >= M.dur) { f.mv = null; f.st = 'idle'; } }
    else if (f.stun > 0) f.st = 'hit';
    else if (ctl.block && f.y === 0) f.st = 'block';
    else { f.st = f.y > 0 ? 'jump' : ctl.mv ? 'walk' : 'idle'; f.x += ctl.mv * f.face * 26 * dt; }
    if (f.vx) { f.x += f.vx * dt; f.vx *= Math.pow(.02, dt); if (Math.abs(f.vx) < 1) f.vx = 0; }
    if (f.y > 0 || f.vy) { f.vy -= 240 * dt; f.y += f.vy * dt; if (f.y <= 0) { f.y = 0; f.vy = 0; } }
    f.x = clamp(f.x, 2, 98);
  }
  if (Math.abs(a.x - b.x) < 8 && a.y < 10 && b.y < 10) { const m = (a.x + b.x) / 2, s = a.x < b.x ? -1 : 1; a.x = m + s * 4; b.x = m - s * 4; }
  for (let i = FG.proj.length - 1; i >= 0; i--) { const p = FG.proj[i]; p.t += dt; p.x += p.dir * 55 * dt; const o = FG.f[FG.f[0] === p.own ? 1 : 0];
    if (Math.abs(p.x - o.x) < 5 && o.y < 20 && o.st !== 'ko') { FG.proj.splice(i, 1); fgHit({ q: p.q, en: 0, cpu: p.own.cpu, x: p.x, wins: 0 }, o, 12, 20, p); p.own.en = Math.min(100, p.own.en + 6); if (o.hp <= 0) p.own.wins++; continue; }
    for (let j = 0; j < FG.proj.length; j++) if (j !== i && FG.proj[j].own !== p.own && Math.abs(FG.proj[j].x - p.x) < 4) { fgSpark(p.x, 58, '#fff', 12); FG.proj.splice(Math.max(i, j), 1); FG.proj.splice(Math.min(i, j), 1); i = Math.min(i, FG.proj.length); break; }
    if (p.x < -10 || p.x > 110) FG.proj.splice(i, 1); }
}
function fgBg(x, W, H, u, gy, beat) { // двор храма на закате: небо, луна, крыши, факелы, толпа прыгает в долю
  const g = x.createLinearGradient(0, 0, 0, gy); g.addColorStop(0, '#1a1438'); g.addColorStop(.55, '#6a2a5a'); g.addColorStop(1, '#f08a4a'); x.fillStyle = g; x.fillRect(0, 0, W, gy);
  x.fillStyle = '#ffe2b0'; x.beginPath(); x.arc(W * .74, gy * .32, 9 * u, 0, TAU); x.fill(); x.fillStyle = 'rgba(255,226,176,.15)'; x.beginPath(); x.arc(W * .74, gy * .32, 15 * u, 0, TAU); x.fill();
  // дальние горы и пагоды-силуэты
  x.fillStyle = '#3a1e42'; x.beginPath(); x.moveTo(0, gy * .78); for (let i = 0; i <= 10; i++) x.lineTo(W * i / 10, gy * (.62 + .1 * Math.sin(i * 2.1))); x.lineTo(W, gy); x.lineTo(0, gy); x.fill();
  const roof = (cx, y, w, h, c) => { x.fillStyle = c; x.beginPath(); x.moveTo(cx - w, y); x.quadraticCurveTo(cx - w * .4, y - h * .2, cx, y - h); x.quadraticCurveTo(cx + w * .4, y - h * .2, cx + w, y); x.fill(); };
  for (const [fx, fy, s] of [[.16, .6, 1], [.86, .64, .8]]) { x.fillStyle = '#2a1430'; x.fillRect(W * fx - 7 * u * s, gy * fy, 14 * u * s, gy * (1 - fy)); roof(W * fx, gy * fy, 13 * u * s, 6 * u * s, '#2a1430'); roof(W * fx, gy * fy - 9 * u * s, 10 * u * s, 5 * u * s, '#2a1430'); x.fillRect(W * fx - 5 * u * s, gy * fy - 9 * u * s, 10 * u * s, 9 * u * s); }
  // стена двора с толпой
  x.fillStyle = '#4a2a2a'; x.fillRect(0, gy - 22 * u, W, 22 * u); x.fillStyle = '#5e3632'; for (let i = 0; i < W; i += 12 * u) x.fillRect(i, gy - 22 * u, 11 * u, 2 * u);
  for (let i = 0; i < 26; i++) { const cx = (i + .5) * W / 26, hop = (FG.crowdHop || 0) * (hash2(i, FG.bn) > .5 ? 3 : 1.5) * u, hy = gy - 24 * u - hop;
    x.fillStyle = ['#2a1a2a', '#3a2030', '#24182a'][i % 3]; x.fillRect(cx - 2.2 * u, hy, 4.4 * u, 6 * u); x.beginPath(); x.arc(cx, hy - 1.6 * u, 2 * u, 0, TAU); x.fill();
    if (hop > 2 * u && i % 2) { x.fillRect(cx - 3.2 * u, hy - 5 * u, u, 5 * u); x.fillRect(cx + 2.2 * u, hy - 5 * u, u, 5 * u); } }
  // факелы: пламя вспыхивает в долю
  for (const fx of [.06, .94]) { const X = W * fx, Y = gy - 30 * u; x.fillStyle = '#2a1a12'; x.fillRect(X - u, Y, 2 * u, 30 * u);
    const fl = 1 + beat * .6; const gr = x.createRadialGradient(X, Y - 2 * u, 0, X, Y - 2 * u, 18 * u * fl); gr.addColorStop(0, 'rgba(255,170,60,.5)'); gr.addColorStop(1, 'rgba(255,120,40,0)'); x.fillStyle = gr; x.fillRect(X - 20 * u * fl, Y - 22 * u * fl, 40 * u * fl, 40 * u * fl);
    x.fillStyle = '#ff9a2a'; x.beginPath(); x.ellipse(X, Y - 3 * u * fl, 2.4 * u, 4.5 * u * fl, Math.sin(FG.t * 9) * .2, 0, TAU); x.fill(); x.fillStyle = '#fff0a0'; x.beginPath(); x.ellipse(X, Y - 2 * u, 1.1 * u, 2.2 * u * fl, 0, 0, TAU); x.fill(); }
  // каменный пол с перспективой и бликом
  const fgr = x.createLinearGradient(0, gy, 0, H); fgr.addColorStop(0, '#7a5a4a'); fgr.addColorStop(1, '#3a2a26'); x.fillStyle = fgr; x.fillRect(0, gy, W, H - gy);
  x.strokeStyle = 'rgba(30,18,16,.5)'; x.lineWidth = Math.max(1, u * .4);
  for (let i = -8; i <= 8; i++) { x.beginPath(); x.moveTo(W / 2 + i * W * .07, gy); x.lineTo(W / 2 + i * W * .2, H); x.stroke(); }
  for (let j = 1; j < 5; j++) { const y = gy + (H - gy) * Math.pow(j / 5, 1.6); x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke(); }
  x.fillStyle = `rgba(255,200,140,${(.06 + beat * .06).toFixed(3)})`; x.fillRect(0, gy, W, (H - gy) * .3);
}
function fgDraw(W, H) {
  const B = gbuf(W, H), x = B.x, u = H / 100, gy = H * .86, sx = v => W / 2 + (v - 50) * u * 1.25; // арена 100 единиц по центру экрана
  const beat = Math.pow(1 - RB.ph, 3), bob = Math.sin(RB.ph * TAU) * .6;
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1;
  fgBg(x, W, H, u, gy, beat);
  for (const p of FG.proj) { const X = sx(p.x), Y = gy - (100 - p.y) * u * .45, r = (3.5 + Math.sin(p.t * 30) * .6) * u, h = p.q ? (FG.t * 500) % 360 : p.own === FG.f[0] ? 200 : 20;
    const gr = x.createRadialGradient(X, Y, 0, X, Y, r * 2.2); gr.addColorStop(0, '#fff'); gr.addColorStop(.35, `hsl(${h},100%,65%)`); gr.addColorStop(1, `hsla(${h},100%,50%,0)`); x.fillStyle = gr; x.beginPath(); x.arc(X, Y, r * 2.2, 0, TAU); x.fill(); }
  // сначала тот, кто бьёт (поверх — получающий не перекрывает удар)
  const order = FG.f.slice().sort((a, b) => (a.mv ? 1 : 0) - (b.mv ? 1 : 0));
  for (const f of order) { const M = FGMV[f.mv] || {}, P = rigPose(f.st, f.t, M.dur, bob);
    if (f.q && f.mv) { x.globalCompositeOperation = 'lighter'; x.fillStyle = `hsla(${(FG.t * 400) % 360},100%,60%,.18)`; x.beginPath(); x.arc(sx(f.x), gy - 22 * u - f.y * u * .45, 16 * u, 0, TAU); x.fill(); x.globalCompositeOperation = 'source-over'; }
    rigDraw(x, sx(f.x), gy - f.y * u * .45, f.face, P, f.st === 'hit' && Math.floor(f.t * 30) % 2 ? Object.assign({}, f.col, { top: '#ffffff', skin: '#ffffff' }) : f.col, u, 1.3); }
  for (const p of FG.parts) { x.fillStyle = p.c; x.globalAlpha = 1 - p.t / p.life; x.fillRect(sx(p.x) + p.vx * p.t * u * .2, gy - 45 * u + p.y * u * .2, Math.max(1, u), Math.max(1, u)); } x.globalAlpha = 1;
  if (FG.flash > 0) { x.fillStyle = `rgba(255,250,220,${(FG.flash * .3).toFixed(2)})`; x.fillRect(0, 0, W, H); }
  // интерфейс: здоровье, энергия, победы в раундах, таймер
  const fs = Math.max(6, 6 * u * .9);
  FG.f.forEach((f, i) => { const bw = W * .38, bx = i ? W - 4 * u - bw : 4 * u, by = 4 * u;
    x.fillStyle = '#000'; x.fillRect(bx - 1, by - 1, bw + 2, 4 * u + 2); x.fillStyle = '#5a1a1a'; x.fillRect(bx, by, bw, 4 * u);
    const hw = bw * f.hp / 100; x.fillStyle = f.hp > 30 ? '#ffd24a' : '#ff4a4a'; x.fillRect(i ? bx + bw - hw : bx, by, hw, 4 * u);
    x.fillStyle = '#000'; x.fillRect(bx - 1, by + 5 * u - 1, bw * .6 + 2, 1.6 * u + 2); x.fillStyle = f.en >= 50 ? `hsl(${(FG.t * 300) % 360},100%,60%)` : '#4ab0ff'; x.fillRect(i ? bx + bw - bw * .6 * f.en / 100 : bx, by + 5 * u, bw * .6 * f.en / 100, 1.6 * u);
    for (let w = 0; w < f.wins; w++) { x.fillStyle = '#ffe75f'; x.beginPath(); x.arc(i ? bx + bw - 3 * u - w * 4 * u : bx + 3 * u + w * 4 * u, by + 9 * u, 1.4 * u, 0, TAU); x.fill(); } });
  gTxt(x, String(Math.ceil(FG.timer)), W / 2, 2.5 * u, fs * 1.3, '#fff', 'center');
  if (FG.play) gTxt(x, String(FG.score).padStart(7, '0') + '  LV ' + FG.lvl, W / 2, H - fs - 2 * u, fs * .8, '#fff', 'center');
  FG.pops.forEach((q, i) => { x.globalAlpha = clamp(1.5 - q.t * 1.6, 0, 1); gTxt(x, q.txt, sx(q.x), H * .3 - q.t * 8 * u + i * 0, fs * .9, q.col, 'center'); x.globalAlpha = 1; });
  if (FG.state !== 'fight' && FG.msg) gTxt(x, FG.msg, W / 2, H * .38, fs * 2, FG.msg === 'GAME OVER' ? '#ff4a5a' : '#ffd24a', 'center');
  if (!FG.play && W > 200 && Math.floor(FG.t * 1.6) % 2 && FG.state === 'fight') gTxt(x, trR('Клик или Enter — играть'), W / 2, H * .2, fs * .9, '#ffd24a', 'center');
  // метроном внизу: точка сжимается к доле — бей, когда она яркая
  const mr = (2 + (1 - RB.ph) * 4) * u; x.strokeStyle = `rgba(255,255,255,${(.3 + beat * .7).toFixed(2)})`; x.lineWidth = Math.max(1, u * .6); x.beginPath(); x.arc(W / 2, H - 10 * u, mr, 0, TAU); x.stroke();
  fgToasty(x, W, H, Math.max(1, Math.round(W / 160)));
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  return B.c;
}

/* ---- слэшер: короткий закрытый уровень в храме — 3 зала и босс. Клинки на цепях, удары в долю сильнее, враги бьют в долю ---- */
const SL = { init: false, play: false, h: null, en: [], parts: [], pops: [], room: 0, gate: 0, bn: 0, t: 0, score: 0, best: 0, camX: 0, msg: '', msgT: 0, over: 0, win: 0, trail: [], shock: [] };
const SLROOM = 150, SLROOMS = [{ q: { skel: 5 } }, { q: { skel: 4, harpy: 3 } }, { q: { skel: 3, brute: 2, harpy: 2 } }, { boss: 1 }];
const SLE = { skel: { hp: 6, sp: 16, h: 1, reach: 13, dmg: 8, score: 100 }, harpy: { hp: 4, sp: 22, h: .85, reach: 10, dmg: 6, score: 150, fly: 1 }, brute: { hp: 16, sp: 10, h: 1.25, reach: 15, dmg: 12, score: 300, shield: 1 }, boss: { hp: 140, sp: 9, h: 2.1, reach: 26, dmg: 16, score: 5000 } };
const SLPAL = {
  hero: { skin: '#e9d6c8', top: '#e9d6c8', bot: '#3a2a26', belt: '#b01e24', beard: '#3a2a20', helm: '#c8913a', crest: '#c0262c', chest: '#b01e24', glove: '#5a3a2a', feet: '#3a2618' },
  skel: { skin: '#e8e2cc', top: '#cfc8b0', bot: '#cfc8b0', belt: '#5a4a3a', eye: '#ff4a2a', out: '#1a1418', feet: '#cfc8b0', chest: '#7a6a4a' },
  brute: { skin: '#7a8a5a', top: '#4a4a52', bot: '#3a3a42', belt: '#8a6a2a', helm: '#5a5a62', eye: '#ffb02e', feet: '#2a2a30', glove: '#5a5a62' },
  boss: { skin: '#8a4a3a', top: '#6a3028', bot: '#3a2018', belt: '#c8913a', hair: '#1a1010', eye: '#ffe75f', feet: '#1a1010', glove: '#3a2018' }
};
const SLATK = { a1: { dur: .3, act: [.06, .2], reach: 30, dmg: 2, arc: [-.6, .9] }, a2: { dur: .3, act: [.06, .2], reach: 30, dmg: 2, arc: [.9, -.6] }, a3: { dur: .42, act: [.14, .3], reach: 34, dmg: 4, arc: [-2.2, .4], kb: 1 }, heavy: { dur: .6, act: [.1, .5], reach: 36, dmg: 4, spin: 1, kb: 1 } };
function slReset(play) {
  SL.play = !!play; SL.h = { x: 20, y: 0, vy: 0, face: 1, hp: 100, rage: 0, rageT: 0, st: 'idle', t: 0, atk: null, chain: 0, chainT: 0, inv: 0, sid: 0, q: 0, roll: 0 };
  SL.en = []; SL.parts = []; SL.pops = []; SL.room = 0; SL.gate = SLROOM; SL.spawned = {}; SL.bn = RB.n; SL.score = 0; SL.camX = 0; SL.over = 0; SL.win = 0; SL.trail = []; SL.shock = [];
  SL.msg = 'HALL I'; SL.msgT = 1.6; SL.init = true; SL.loop = 0; if (QT.on && QT.g === 'sl') QT.on = false;
}
// бесконечно: после босса храм начинается заново — круг за кругом враги крепче, очки копятся
function slLoop() { const H = SL.h; SL.loop = (SL.loop || 0) + 1; Object.assign(H, { x: 20, y: 0, vy: 0, face: 1, hp: Math.min(100, H.hp + 60), st: 'idle', t: 0, atk: null, inv: 1, roll: 0 });
  SL.en = []; SL.parts = []; SL.room = 0; SL.gate = SLROOM; SL.spawned = {}; SL.camX = 0; SL.win = 0; SL.trail = []; SL.shock = []; SL.bn = RB.n; SL.msg = 'CYCLE ' + (SL.loop + 1); SL.msgT = 2; }
function slPop(txt, col, x, y) { SL.pops.push({ txt, col, x, y, t: 0 }); if (SL.pops.length > 5) SL.pops.shift(); }
function slSpawn(type, x) { const E = SLE[type]; const hp = Math.round(E.hp * (1 + .35 * (SL.loop || 0))); SL.en.push({ type, x, y: E.fly ? rnd(28, 40) : 0, hp, max: hp, face: -1, st: 'idle', t: 0, wind: 0, hit: 0, born: .4, kb: 0, sid: -1, ph: rnd(0, 6), stun: 0, wind: 0 }); }
function slBeat(n) {
  const R = SLROOMS[SL.room]; if (!R || SL.win) return;
  const x0 = SL.room * SLROOM, alive = SL.en.filter(e => e.hp > 0);
  if (R.boss) { if (!SL.spawned.boss && SL.h.x > x0 + 30) { SL.spawned.boss = 1; slSpawn('boss', x0 + 120); SL.msg = 'GUARDIAN'; SL.msgT = 1.6; } }
  else if (alive.length < 4 && n % 2 === 0) { // враги выходят из краёв зала в долю
    for (const t in R.q) if ((SL.spawned[t] || 0) < R.q[t]) { SL.spawned[t] = (SL.spawned[t] || 0) + 1; slSpawn(t, Math.random() < .5 ? x0 + 6 : x0 + SLROOM - 6); break; } }
  // замах врагов в долю — удар на следующую
  for (const e of alive) { if (e.down) continue; const E = SLE[e.type], d = Math.abs(e.x - SL.h.x);
    if (e.wind === n - 1 && e.wind) { e.wind = 0; e.st = 'atk'; e.t = 0;
      if (e.type === 'boss' && (n % 4 === 0)) { SL.shock.push({ x: e.x + e.face * 14, dir: e.face, t: 0 }); }
      else if (d < E.reach * (e.type === 'boss' ? 1 : 1.15) && Math.abs(SL.h.y - e.y) < 18 && SL.h.inv <= 0) slHurtHero(E.dmg, e); continue; }
    if (!e.wind && e.born <= 0 && e.stun <= 0 && d < E.reach + (e.type === 'boss' ? 10 : 4) && Math.random() < (e.type === 'boss' ? .7 : .45)) e.wind = n; }
}
function slHurtHero(dmg, e) { const H = SL.h; H.hp = Math.max(SL.play ? 0 : 20, H.hp - (SL.play ? dmg : dmg * .5)); H.st = 'hit'; H.t = 0; H.atk = null; H.inv = .5; H.vx = (e ? Math.sign(H.x - e.x) : -H.face) * 40; SL.hurt = 1; SL.combo = 0;
  if (SL.play && H.hp <= 0) { SL.over = 3; SL.msg = 'YOU DIED'; SL.msgT = 3; SL.best = Math.max(SL.best, SL.score); } }
function slAttack(k) { const H = SL.h; if (H.atk || H.roll > 0 || H.st === 'hit') return;
  H.atk = k; H.t = 0; H.sid++; H.q = rbHit(); H.st = k;
  if (H.q) { H.rage = Math.min(100, H.rage + 7); SL.combo = (SL.combo || 0) + 1; slPop(H.q === 2 ? 'PERFECT' : 'ON BEAT', H.q === 2 ? '#ffe75f' : '#9dffb0', H.x, 60); } }
function slTip(H, A2, p) { const a = A2.spin ? -Math.PI / 2 + p * TAU * 1.5 : A2.arc[0] + (A2.arc[1] - A2.arc[0]) * p; return [H.x + Math.cos(a) * A2.reach * (A2.spin ? 1 : H.face), 26 - Math.sin(a) * A2.reach * .6 + H.y]; }
function slStep(dt) {
  if (!SL.init) slReset(false);
  const H = SL.h; SL.t += dt; SL.msgT = Math.max(0, SL.msgT - dt); SL.hurt = Math.max(0, (SL.hurt || 0) - dt * 2.5);
  for (const q of SL.pops) q.t += dt; SL.pops = SL.pops.filter(q => q.t < .9);
  for (let i = SL.parts.length - 1; i >= 0; i--) { const p = SL.parts[i]; p.t += dt; p.vy -= (p.g || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.y < 0 && p.g) { p.y = 0; p.vy *= -.3; p.vx *= .6; } if (p.t > p.life) SL.parts.splice(i, 1); }
  if (SL.over) { SL.over -= dt; if (SL.over <= 0) slReset(SL.play); return; }
  if (SL.win) { SL.win -= dt; H.st = 'win'; H.t += dt; if (SL.win <= 0) slLoop(); return; }
  if (QT.on && QT.g === 'sl') { H.t += dt; if (H.atk && H.t >= SLATK[H.atk].dur) { H.atk = null; H.st = 'idle'; } qtStep(dt); return; }
  if (SL.bn > RB.n || RB.n - SL.bn > 8) SL.bn = RB.n; while (SL.bn < RB.n) slBeat(++SL.bn);
  H.t += dt; H.inv = Math.max(0, H.inv - dt); H.roll = Math.max(0, H.roll - dt); H.rageT = Math.max(0, H.rageT - dt);
  // --- управление ---
  let mv = 0;
  const near = SL.en.filter(e => e.hp > 0).sort((a, b) => Math.abs(a.x - H.x) - Math.abs(b.x - H.x));
  if (SL.play) { const k = c => GK.has(c), p = c => GKP.has(c);
    mv = (k('ArrowRight') || k('KeyD') ? 1 : 0) - (k('ArrowLeft') || k('KeyA') ? 1 : 0);
    if ((p('ArrowUp') || p('KeyW')) && H.y === 0) H.vy = 90;
    if (p('KeyJ') || p('Space') || p('Mouse0')) { if (!H.atk) { const c = H.chainT > 0 ? H.chain % 3 : 0; slAttack(['a1', 'a2', 'a3'][c]); H.chain = c + 1; } else H.buf = 1; }
    if (p('KeyK') || p('KeyX') || p('Mouse2')) slAttack('heavy');
    if ((p('ArrowDown') || p('KeyS') || p('ShiftLeft')) && !H.atk && H.roll <= 0) { H.roll = .35; H.inv = .35; H.vx = (mv || H.face) * 90; }
    if ((p('KeyE') || p('KeyQ') || p('KeyL') || p('KeyC')) && H.rage >= 100) { H.rage = 0; H.rageT = 7; slPop(Math.random() < .35 ? 'BOY!' : 'RAGE!', '#ff5a2a', H.x, 70); }
  } else { // демо: идёт к ближайшему, бьёт цепочками точно в доли, тяжёлый удар против толпы, перекат от замаха
    const e = near[0];
    if (e) { const d = e.x - H.x, reach = 27; mv = Math.abs(d) > reach - 4 ? Math.sign(d) : Math.abs(d) < 8 ? -Math.sign(d) * .5 : 0; if (!H.atk) H.face = Math.sign(d) || H.face;
      const onBeat = rbErr() < 40 || Math.abs(RB.ph - .5) * RB.per < 30;
      if (e.wind && e.wind === RB.n && RB.ph > .55 && Math.abs(d) < 22 && H.roll <= 0 && Math.random() < .5) { H.roll = .35; H.inv = .35; H.vx = -Math.sign(d) * 80; }
      else if (Math.abs(d) < reach + 2 && onBeat && !H.atk && H.dbn !== RB.n + (RB.ph > .5 ? .5 : 0)) { H.dbn = RB.n + (RB.ph > .5 ? .5 : 0);
        if (near.filter(o => Math.abs(o.x - H.x) < 30).length >= 3 || e.type === 'brute' && Math.random() < .5) slAttack('heavy');
        else { const c = H.chainT > 0 ? H.chain % 3 : 0; slAttack(['a1', 'a2', 'a3'][c]); H.chain = c + 1; } }
      if (H.rage >= 100) { H.rage = 0; H.rageT = 7; slPop(Math.random() < .35 ? 'BOY!' : 'RAGE!', '#ff5a2a', H.x, 70); }
    } else { mv = 1; H.face = 1; }
    for (const s of SL.shock) if (Math.abs(s.x - H.x) < 14 && H.y === 0 && Math.sign(H.x - s.x) === s.dir) H.vy = 90;
  }
  H.chainT = H.atk ? .45 : Math.max(0, H.chainT - dt);
  const spd = (H.rageT > 0 ? 50 : 38) * (H.atk ? .25 : 1);
  if (H.roll > 0) { H.st = 'roll'; H.x += H.vx * dt; }
  else if (H.st === 'hit' && H.t < .3) { H.x += (H.vx || 0) * dt; H.vx = (H.vx || 0) * Math.pow(.01, dt); }
  else { H.x += mv * spd * dt; if (mv && !H.atk && SL.play) H.face = mv > 0 ? 1 : -1; if (!H.atk) H.st = H.y > 0 ? 'jump' : mv ? 'run' : 'idle'; }
  if (H.y > 0 || H.vy) { H.vy -= 300 * dt; H.y += H.vy * dt; if (H.y <= 0) { H.y = 0; H.vy = 0; } }
  // зал закрыт, пока в нём есть враги
  const x0 = SL.room * SLROOM, R = SLROOMS[SL.room], quota = R.boss ? 1 : Object.values(R.q).reduce((a, b) => a + b, 0), done = Object.values(SL.spawned).reduce((a, b) => a + b, 0) >= quota && !SL.en.some(e => e.hp > 0);
  if (done && SL.room < SLROOMS.length - 1 && !R.boss) { SL.gateOpen = Math.min(1, (SL.gateOpen || 0) + dt * 2); if (H.x > x0 + SLROOM + 4) { SL.room++; SL.spawned = {}; SL.gateOpen = 0; SL.msg = SLROOMS[SL.room].boss ? 'SANCTUM' : 'HALL ' + ['I', 'II', 'III'][SL.room]; SL.msgT = 1.6; SL.en = SL.en.filter(e => e.hp > 0); } }
  const xmax = x0 + SLROOM - 4 + (done && !R.boss ? SLROOM : 0) * (SL.gateOpen || 0);
  H.x = clamp(H.x, x0 + 4, xmax);
  // --- удар клинками ---
  if (H.atk) { const A2 = SLATK[H.atk], p = clamp(H.t / A2.dur, 0, 1); const tip = slTip(H, A2, p);
    SL.trail.push({ x: tip[0], y: tip[1], t: 0, q: H.q, r: H.rageT > 0 });
    if (H.t >= A2.act[0] && H.t <= A2.act[1]) for (const e of SL.en) { if (e.hp <= 0 || e.down || e.sid === H.sid || e.born > 0) continue;
      const E = SLE[e.type], dx = e.x - H.x, dy = (e.y + 16 * E.h) - (H.y + 22);
      if (Math.abs(dx) < A2.reach + 4 * E.h && Math.abs(dy) < 26 * E.h && (A2.spin || Math.sign(dx) === H.face || Math.abs(dx) < 6)) {
        e.sid = H.sid;
        if (E.shield && Math.sign(H.x - e.x) === e.face && !A2.kb) { slSpark(e.x + e.face * 5, 22, '#9dd0ff', 8); slPop('BLOCK', '#9dd0ff', e.x, 50); continue; }
        const dmg = A2.dmg * (H.q === 2 ? 2 : H.q ? 1.6 : 1) * (H.rageT > 0 ? 1.5 : 1);
        e.hp -= dmg; e.hit = 1; e.kb = A2.kb ? Math.sign(dx || H.face) * (e.type === 'boss' ? 10 : 50) : Math.sign(dx || H.face) * 12; e.stun = .25; if ((e.type === 'skel' || e.type === 'harpy') && Math.random() < .5) e.wind = 0; // крупных удар не сбивает с замаха
        slSpark(e.x, (e.y + 18 * E.h), H.q ? `hsl(${(SL.t * 500) % 360},100%,65%)` : '#ffb02e', H.q ? 12 : 7); H.rage = Math.min(100, H.rage + 3);
        if (e.hp <= 0 && e.type === 'boss') { e.hp = .001; e.down = 1; e.st = 'hit'; SL.msg = 'FINISH HIM!'; SL.msgT = 2.5; SL.shock = []; continue; }
        if (e.hp <= 0) { SL.score += E.score * (1 + Math.min(7, (SL.combo || 0) >> 3)); for (let i = 0; i < 14; i++) SL.parts.push({ x: e.x, y: 20 * E.h, vx: rnd(-50, 50), vy: rnd(10, 80), t: 0, life: 1.2, c: e.type === 'skel' ? '#e8e2cc' : e.type === 'harpy' ? '#8a5ac8' : '#7a8a5a', g: 220, s: 1.4 });
          if (e.type === 'boss') { SL.win = 4; SL.msg = 'VICTORY'; SL.msgT = 4; SL.score += 5000; SL.best = Math.max(SL.best, SL.score); } } } }
    if (H.t >= A2.dur) { H.atk = null; if (H.buf && SL.play) { H.buf = 0; const c = H.chain % 3; slAttack(['a1', 'a2', 'a3'][c]); H.chain = c + 1; } } }
  for (const t of SL.trail) t.t += dt; SL.trail = SL.trail.filter(t => t.t < .16);
  // --- враги ---
  for (const e of SL.en) { if (e.hp <= 0) continue; if (e.down) { e.st = 'hit'; e.t = 0; if (Math.abs(e.x - SL.h.x) < 36 && !QT.on) slFinisher(e); continue; } const E = SLE[e.type]; e.t += dt; e.hit = Math.max(0, e.hit - dt * 6); e.born = Math.max(0, e.born - dt); e.stun = Math.max(0, (e.stun || 0) - dt);
    if (e.kb) { e.x += e.kb * dt * 4; e.kb *= Math.pow(.02, dt); if (Math.abs(e.kb) < 1) e.kb = 0; }
    const d = H.x - e.x; if (!e.wind && e.st !== 'atk') e.face = Math.sign(d) || e.face;
    if (e.st === 'atk' && e.t > .35) e.st = 'idle';
    if (e.born <= 0 && e.stun <= 0 && !e.wind && e.st !== 'atk') { const keep = E.reach * .8; if (Math.abs(d) > keep) { e.x += Math.sign(d) * E.sp * dt; e.st = 'walk'; } else e.st = 'idle'; }
    if (E.fly) e.y = 30 + Math.sin(SL.t * 2 + e.ph) * 6 - (e.wind ? RB.ph * 18 : 0);
    e.x = clamp(e.x, x0 + 3, x0 + SLROOM - 3); }
  SL.en = SL.en.filter(e => e.hp > 0 || false);
  for (let i = SL.shock.length - 1; i >= 0; i--) { const s = SL.shock[i]; s.t += dt; s.x += s.dir * 70 * dt; if (Math.abs(s.x - H.x) < 5 && H.y < 6 && H.inv <= 0) { slHurtHero(14); SL.shock.splice(i, 1); continue; } if (s.t > 1.6) SL.shock.splice(i, 1); }
  SL.camX += (clamp(H.x - 60, x0 - 10, x0 + SLROOM - 110) - SL.camX) * Math.min(1, dt * 5);
}
function slSpark(x, y, c, n) { for (let i = 0; i < n; i++) SL.parts.push({ x, y, vx: rnd(-60, 60), vy: rnd(-20, 60), t: 0, life: rnd(.2, .45), c, g: 150, s: 1 }); }
function slDraw(W, H) {
  const B = gbuf(W, H), x = B.x, u = H / 100, gy = H * .86, cam = SL.camX, sx = v => (v - cam) / 120 * W, beat = Math.pow(1 - RB.ph, 3), bob = Math.sin(RB.ph * TAU) * .5;
  const wu = W / 120; // пикселей на единицу мира по горизонтали
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1;
  // задняя стена храма: каменные блоки, тёплый свет жаровен
  const bg = x.createLinearGradient(0, 0, 0, gy); bg.addColorStop(0, '#120c14'); bg.addColorStop(1, '#3a2220'); x.fillStyle = bg; x.fillRect(0, 0, W, gy);
  const par = .6, off = -cam * wu * par;
  for (let r = 0; r < 9; r++) { const y = gy - (r + 1) * 9 * u, sh = r % 2 ? 7 * u : 0; for (let i = -1; i < W / (14 * u) + 2; i++) { const X = ((i * 14 * u + sh + off) % (W + 28 * u) + W + 28 * u) % (W + 28 * u) - 14 * u, hh = hash2(i + Math.floor(off / (14 * u)), r);
      x.fillStyle = `rgb(${46 + hh * 14 | 0},${34 + hh * 10 | 0},${36 + hh * 8 | 0})`; x.fillRect(X + u * .5, y + u * .5, 13 * u, 8 * u); } }
  // статуи и знамёна (дальний план)
  for (let i = 0; i < 8; i++) { const wx = i * 70 + 30, X = (wx - cam * par) / 120 * W; if (X < -30 * u || X > W + 30 * u) continue;
    if (i % 2) { x.fillStyle = '#7a1a20'; x.fillRect(X - 5 * u, gy - 78 * u, 10 * u, 34 * u); x.beginPath(); x.moveTo(X - 5 * u, gy - 44 * u); x.lineTo(X, gy - 40 * u); x.lineTo(X + 5 * u, gy - 44 * u); x.fill(); x.fillStyle = '#c8913a'; x.fillRect(X - 6 * u, gy - 79 * u, 12 * u, 1.5 * u); x.beginPath(); x.arc(X, gy - 62 * u, 2.6 * u, 0, TAU); x.fill(); }
    else { x.fillStyle = '#2a2026'; x.fillRect(X - 7 * u, gy - 18 * u, 14 * u, 18 * u); x.fillStyle = '#4a3e44'; x.beginPath(); x.arc(X, gy - 50 * u, 5 * u, 0, TAU); x.fill(); x.fillRect(X - 5 * u, gy - 46 * u, 10 * u, 28 * u); x.fillRect(X - 9 * u, gy - 42 * u, 3 * u, 16 * u); x.fillRect(X + 6 * u, gy - 52 * u, 3 * u, 14 * u); } }
  // жаровни: огонь вспыхивает в долю
  for (let i = 0; i < 7; i++) { const wx = i * 75 + 10, X = sx(wx); if (X < -40 * u || X > W + 40 * u) continue; const fl = 1 + beat * .7 + Math.sin(SL.t * 11 + i) * .08;
    const gr = x.createRadialGradient(X, gy - 26 * u, 0, X, gy - 26 * u, 34 * u * fl); gr.addColorStop(0, 'rgba(255,150,60,.42)'); gr.addColorStop(1, 'rgba(255,90,30,0)'); x.fillStyle = gr; x.fillRect(X - 36 * u * fl, gy - 62 * u * fl, 72 * u * fl, 70 * u * fl);
    x.fillStyle = '#3a2a1a'; x.fillRect(X - 1.2 * u, gy - 20 * u, 2.4 * u, 20 * u); x.fillStyle = '#5a4026'; x.beginPath(); x.moveTo(X - 5 * u, gy - 22 * u); x.lineTo(X + 5 * u, gy - 22 * u); x.lineTo(X + 3 * u, gy - 19 * u); x.lineTo(X - 3 * u, gy - 19 * u); x.fill();
    x.fillStyle = '#ff7a1a'; x.beginPath(); x.ellipse(X, gy - 25 * u * fl, 3.6 * u, 5 * u * fl, Math.sin(SL.t * 7 + i) * .2, 0, TAU); x.fill(); x.fillStyle = '#ffe07a'; x.beginPath(); x.ellipse(X, gy - 24 * u, 1.6 * u, 2.6 * u * fl, 0, 0, TAU); x.fill(); }
  // пол: плиты с отблеском
  const fg = x.createLinearGradient(0, gy, 0, H); fg.addColorStop(0, '#5a3e36'); fg.addColorStop(1, '#22161a'); x.fillStyle = fg; x.fillRect(0, gy, W, H - gy);
  x.fillStyle = 'rgba(20,12,14,.6)'; for (let i = Math.floor(cam / 12) - 1; i < cam / 12 + 12; i++) x.fillRect(sx(i * 12), gy, Math.max(1, u * .5), H - gy);
  x.fillStyle = `rgba(255,170,90,${(.05 + beat * .07).toFixed(3)})`; x.fillRect(0, gy, W, 2 * u);
  // ворота залов
  for (let r = 1; r < SLROOMS.length; r++) { const X = sx(r * SLROOM); if (X < -20 * u || X > W + 20 * u) continue; const open = r === SL.room + 1 ? (SL.gateOpen || 0) : r <= SL.room ? 1 : 0;
    x.fillStyle = '#2a1e1e'; x.fillRect(X - 6 * u, gy - 70 * u, 3 * u, 70 * u); x.fillRect(X + 3 * u, gy - 70 * u, 3 * u, 70 * u); x.fillRect(X - 8 * u, gy - 74 * u, 16 * u, 5 * u);
    x.fillStyle = '#6a6a72'; for (let b = 0; b < 4; b++) x.fillRect(X - 4.5 * u + b * 3 * u, gy - 69 * u, u, 69 * u * (1 - open) + .01); }
  // ударная волна босса
  for (const s of SL.shock) { const X = sx(s.x); x.fillStyle = `rgba(255,190,90,${(1 - s.t / 1.6).toFixed(2)})`; x.beginPath(); x.moveTo(X - 6 * u, gy); x.lineTo(X, gy - 7 * u - Math.sin(s.t * 30) * u); x.lineTo(X + 6 * u, gy); x.fill(); }
  // враги
  for (const e of SL.en) { const E = SLE[e.type], X = sx(e.x), Y = gy - e.y * u;
    if (e.born > 0) { x.strokeStyle = `rgba(255,120,60,${(e.born * 2).toFixed(2)})`; x.lineWidth = u; x.beginPath(); x.arc(X, Y - 20 * u * E.h, (1 - e.born / .4) * 22 * u * E.h, 0, TAU); x.stroke(); x.globalAlpha = 1 - e.born / .4; }
    if (e.wind && e.wind === RB.n) { const r = (6 + (1 - RB.ph) * 14) * u * E.h; x.strokeStyle = `hsl(${e.type === 'boss' ? 0 : 20},100%,${55 + RB.ph * 30}%)`; x.lineWidth = Math.max(1, u * .8); x.beginPath(); x.arc(X, Y - 22 * u * E.h, r, 0, TAU); x.stroke(); }
    if (e.type === 'harpy') slHarpy(x, X, Y, e, u);
    else { const pal = e.hit > .5 ? Object.assign({}, SLPAL[e.type], { top: '#fff', skin: '#fff', bot: '#fff' }) : SLPAL[e.type];
      const st = e.st === 'atk' ? 'punch' : e.wind ? 'block' : e.st, P = rigPose(st, e.st === 'atk' ? e.t : e.t, e.st === 'atk' ? .35 : 0, bob);
      rigDraw(x, X, Y, e.face, P, pal, u, E.h, { front: h => slWeapon(x, e, h, u, E.h), back: h => { if (E.shield) { x.fillStyle = '#8a6a2a'; x.beginPath(); x.arc(h[0] + e.face * 2 * u, h[1], 7 * u * E.h, 0, TAU); x.fill(); x.fillStyle = '#c8913a'; x.beginPath(); x.arc(h[0] + e.face * 2 * u, h[1], 2.5 * u * E.h, 0, TAU); x.fill(); } } }); }
    x.globalAlpha = 1;
    if (e.type !== 'boss' && e.hp < e.max) { x.fillStyle = '#000'; x.fillRect(X - 6 * u, Y - 46 * u * E.h, 12 * u, 1.6 * u); x.fillStyle = '#ff4a4a'; x.fillRect(X - 6 * u, Y - 46 * u * E.h, 12 * u * e.hp / e.max, 1.6 * u); } }
  // герой с клинками на цепях
  const Hh = SL.h, HX = sx(Hh.x), HY = gy - Hh.y * u, A2 = Hh.atk && SLATK[Hh.atk];
  if (Hh.rageT > 0) { const gr = x.createRadialGradient(HX, HY - 22 * u, 0, HX, HY - 22 * u, 30 * u); gr.addColorStop(0, 'rgba(255,80,30,.35)'); gr.addColorStop(1, 'rgba(255,80,30,0)'); x.fillStyle = gr; x.fillRect(HX - 30 * u, HY - 52 * u, 60 * u, 60 * u); }
  if (SL.trail.length > 1) { x.lineCap = 'round'; for (let i = 1; i < SL.trail.length; i++) { const a = SL.trail[i - 1], b = SL.trail[i], k = 1 - b.t / .16;
      x.strokeStyle = b.r ? `rgba(255,${120 + k * 100 | 0},40,${k.toFixed(2)})` : b.q ? `hsla(${(SL.t * 600 + i * 30) % 360},100%,65%,${k.toFixed(2)})` : `rgba(255,220,160,${(k * .8).toFixed(2)})`; x.lineWidth = 2.6 * u * k + 1;
      x.beginPath(); x.moveTo(sx(a.x), gy - a.y * u); x.lineTo(sx(b.x), gy - b.y * u); x.stroke(); } }
  const hst = Hh.st === 'roll' ? 'jump' : Hh.atk ? (Hh.atk === 'heavy' ? 'special' : 'punch') : Hh.st, hP = rigPose(hst, Hh.t, A2 ? A2.dur : 0, bob);
  if (Hh.inv > 0 && Hh.st !== 'roll' && Math.floor(SL.t * 20) % 2) x.globalAlpha = .5;
  const chain = (h, tip) => { x.strokeStyle = '#8a7a6a'; x.lineWidth = Math.max(1, u * .5); x.setLineDash([u, u * .6]); x.beginPath(); x.moveTo(h[0], h[1]); x.quadraticCurveTo((h[0] + tip[0]) / 2, Math.max(h[1], tip[1]) + 4 * u, tip[0], tip[1]); x.stroke(); x.setLineDash([]);
    x.fillStyle = Hh.rageT > 0 ? '#ffb02e' : '#e8e8f0'; x.beginPath(); x.moveTo(tip[0], tip[1]); x.lineTo(tip[0] - 2.5 * u, tip[1] + 4.5 * u); x.lineTo(tip[0] + 2 * u, tip[1] + 3 * u); x.fill(); };
  rigDraw(x, HX, HY, Hh.face, hP, Hh.st === 'hit' && Math.floor(Hh.t * 30) % 2 ? Object.assign({}, SLPAL.hero, { top: '#fff', skin: '#fff' }) : SLPAL.hero, u, 1.1, {
    front: h => { if (A2) { const p = clamp(Hh.t / A2.dur, 0, 1), t = slTip(Hh, A2, p); chain(h, [sx(t[0]), gy - t[1] * u]); } else chain(h, [h[0] + Hh.face * 3 * u, h[1] + 6 * u]); },
    back: h => { if (A2 && A2.spin) { const p = clamp(Hh.t / A2.dur, 0, 1), t = slTip(Hh, A2, (p + .5) % 1); chain(h, [sx(2 * Hh.x - t[0]), gy - t[1] * u]); } else chain(h, [h[0] - Hh.face * 2 * u, h[1] + 6 * u]); } });
  x.globalAlpha = 1;
  for (const p of SL.parts) { x.fillStyle = p.c; x.globalAlpha = clamp(1 - p.t / p.life, 0, 1); const s = Math.max(1, p.s * u); x.fillRect(sx(p.x), gy - p.y * u, s, s); } x.globalAlpha = 1;
  // пыль в свете (атмосфера)
  for (let i = 0; i < 18; i++) { const px = ((hash2(i, 3) * W + SL.t * 6 * u * (hash2(i, 5) - .5)) % W + W) % W, py = (hash2(i, 7) * gy * .9 + Math.sin(SL.t + i) * 3 * u); x.fillStyle = `rgba(255,200,150,${(.15 + beat * .2).toFixed(2)})`; x.fillRect(px, py, Math.max(1, u * .5), Math.max(1, u * .5)); }
  if (SL.hurt > 0) { x.fillStyle = `rgba(200,20,20,${(SL.hurt * .3).toFixed(2)})`; x.fillRect(0, 0, W, H); }
  // интерфейс
  const fs = Math.max(6, 5.4 * u);
  x.fillStyle = '#000'; x.fillRect(3 * u, 3 * u, W * .3 + 2, 3.4 * u + 2); x.fillStyle = '#c0262c'; x.fillRect(3 * u + 1, 3 * u + 1, W * .3 * Hh.hp / 100, 3.4 * u);
  x.fillStyle = '#000'; x.fillRect(3 * u, 7.6 * u, W * .2 + 2, 1.8 * u + 2); x.fillStyle = Hh.rage >= 100 ? `hsl(${(SL.t * 400) % 360},100%,60%)` : '#ff8a2a'; x.fillRect(3 * u + 1, 7.6 * u + 1, W * .2 * (Hh.rageT > 0 ? Hh.rageT / 7 : Hh.rage / 100), 1.8 * u);
  gTxt(x, String(SL.score).padStart(7, '0'), W - 3 * u, 2.5 * u, fs, '#fff', 'right');
  if ((SL.combo || 0) > 1) gTxt(x, (SL.combo) + ' HITS', W - 3 * u, 2.5 * u + fs * 1.2, fs * .85, `hsl(${(SL.t * 300) % 360},100%,70%)`, 'right');
  const boss = SL.en.find(e => e.type === 'boss' && e.hp > 0); if (boss) { const bw = W * .5; x.fillStyle = '#000'; x.fillRect(W * .25 - 1, H - 7 * u - 1, bw + 2, 2.4 * u + 2); x.fillStyle = '#c8913a'; x.fillRect(W * .25, H - 7 * u, bw * boss.hp / boss.max, 2.4 * u); }
  SL.pops.forEach(q => { x.globalAlpha = clamp(1.5 - q.t * 1.6, 0, 1); gTxt(x, q.txt, sx(q.x), gy - q.y * u - q.t * 10 * u, fs * .85, q.col, 'center'); x.globalAlpha = 1; });
  if (SL.msgT > 0 && SL.msg) gTxt(x, SL.msg, W / 2, H * .3, fs * 1.8, SL.msg === 'YOU DIED' ? '#ff4a5a' : '#ffd24a', 'center');
  if (!SL.play && W > 200 && Math.floor(SL.t * 1.6) % 2 && !SL.msgT) gTxt(x, trR('Клик или Enter — играть'), W / 2, H * .18, fs * .9, '#ffd24a', 'center');
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  return B.c;
}
function slWeapon(x, e, h, u, s) {
  if (e.type === 'skel') { x.strokeStyle = '#b8b8c0'; x.lineWidth = Math.max(1, u * .9); x.beginPath(); x.moveTo(h[0], h[1]); x.lineTo(h[0] + e.face * 9 * u * s, h[1] - (e.st === 'atk' ? -3 : 8) * u * s); x.stroke(); }
  else if (e.type === 'brute' || e.type === 'boss') { x.strokeStyle = '#5a3a22'; x.lineWidth = Math.max(1, u * 1.6 * s); x.beginPath(); x.moveTo(h[0], h[1]); const tx = h[0] + e.face * 10 * u * s, ty = h[1] - (e.st === 'atk' ? -6 : 9) * u * s; x.lineTo(tx, ty); x.stroke(); x.fillStyle = '#3a2a1e'; x.beginPath(); x.arc(tx, ty, 3 * u * s, 0, TAU); x.fill();
    if (e.type === 'boss') { x.fillStyle = '#e8e2cc'; const hx = h[0] - e.face * 4 * u * s; for (const sgn of [-1, 1]) { x.beginPath(); x.moveTo(hx + sgn * 4 * u * s, h[1] - 30 * u * s); x.lineTo(hx + sgn * 9 * u * s, h[1] - 38 * u * s); x.lineTo(hx + sgn * 6 * u * s, h[1] - 29 * u * s); x.fill(); } } }
}
function slHarpy(x, X, Y, e, u) { // крылатая тварь: тело, крылья машут в долю, когти
  const fl = Math.sin(e.t * 14) * (e.wind ? .4 : 1), c = e.hit > .5 ? '#fff' : '#8a5ac8', c2 = e.hit > .5 ? '#fff' : '#5a3a8a';
  x.fillStyle = c2; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(X, Y - 18 * u); x.lineTo(X + s * 16 * u, Y - (24 + fl * 8) * u); x.lineTo(X + s * 12 * u, Y - (14 + fl * 4) * u); x.lineTo(X + s * 6 * u, Y - 15 * u); x.fill(); }
  x.fillStyle = c; x.beginPath(); x.ellipse(X, Y - 15 * u, 4 * u, 6.5 * u, 0, 0, TAU); x.fill(); x.fillStyle = '#e8c8a8'; x.beginPath(); x.arc(X + e.face * 1.5 * u, Y - 23 * u, 3 * u, 0, TAU); x.fill();
  x.fillStyle = '#ffe75f'; x.fillRect(X + e.face * 2.5 * u, Y - 24 * u, Math.max(1, u), Math.max(1, u)); x.fillStyle = '#ffb02e'; x.fillRect(X - 2 * u, Y - 9 * u, u, 3 * u); x.fillRect(X + u, Y - 9 * u, u, 3 * u);
}

/* ---- слэшер с видом сверху: одна арена-храм, бесконечные волны в ритм трека, клинки на цепях ---- */
const TD = { init: false, play: false, h: null, en: [], parts: [], pops: [], decals: [], trail: [], wave: 1, quota: 0, spawned: 0, brk: 0, bn: 0, t: 0, score: 0, best: 0, over: 0, combo: 0, floor: null };
const TDW = 200, TDH = 120, TDPIL = [[52, 38], [148, 38], [52, 82], [148, 82]], TDGATE = [[100, 6], [100, 114], [6, 60], [194, 60]];
const TDE = { skel: { hp: 4, sp: 20, r: 4, dmg: 8, score: 100, reach: 11 }, imp: { hp: 2, sp: 34, r: 3, dmg: 5, score: 80, reach: 9 }, brute: { hp: 12, sp: 13, r: 6, dmg: 14, score: 300, reach: 16 }, guard: { hp: 60, sp: 11, r: 10, dmg: 18, score: 3000, reach: 22 } };
const TDATK = { s1: { dur: .26, act: [.04, .18], reach: 21, arc: 1.9, dmg: 2, dir: 1 }, s2: { dur: .26, act: [.04, .18], reach: 21, arc: 1.9, dmg: 2, dir: -1 }, s3: { dur: .38, act: [.1, .28], reach: 25, arc: 2.6, dmg: 4, kb: 1, dir: 1 }, spin: { dur: .55, act: [.06, .5], reach: 27, arc: TAU, dmg: 3, kb: 1, dir: 1 } };
function tdReset(play) {
  TD.play = !!play; TD.h = { x: 100, y: 60, vx: 0, vy: 0, ang: 0, hp: 100, rage: 0, rageT: 0, atk: null, t: 0, chain: 0, chainT: 0, sid: 0, q: 0, dash: 0, dcd: 0, inv: 0, run: 0 };
  TD.en = []; TD.parts = []; TD.pops = []; TD.decals = []; TD.trail = []; TD.wave = 1; TD.quota = 6; TD.spawned = 0; TD.brk = 1.5; TD.bn = RB.n; TD.score = 0; TD.over = 0; TD.combo = 0;
  TD.msg = 'WAVE 1'; TD.msgT = 1.5; TD.init = true;
}
function tdPop(txt, col, x, y) { const l = TD.pops[TD.pops.length - 1]; if (l && l.txt === txt && l.t < .3) { l.t = 0; return; } TD.pops.push({ txt, col, x, y, t: 0 }); if (TD.pops.length > 5) TD.pops.shift(); }
function tdSpawn(type) { const g = TDGATE[Math.random() * 4 | 0], E = TDE[type]; TD.en.push({ type, x: g[0] + rnd(-4, 4), y: g[1] + rnd(-3, 3), hp: E.hp * (1 + (TD.wave - 1) * .12), max: E.hp * (1 + (TD.wave - 1) * .12), vx: 0, vy: 0, born: .45, wind: 0, hit: 0, sid: -1, t: rnd(0, 3), stun: 0, lunge: 0 }); }
function tdBeat(n) {
  if (TD.brk > 0 || TD.over) return;
  const alive = TD.en.filter(e => e.hp > 0), H = TD.h;
  if (TD.spawned < TD.quota && alive.length < 4 + TD.wave && n % (TD.wave > 3 ? 1 : 2) === 0) { // враги выходят из ворот в долю
    const q = Math.random(), boss = TD.wave % 5 === 0 && !alive.some(e => e.type === 'guard') && TD.spawned === TD.quota - 1;
    tdSpawn(boss ? 'guard' : q < .45 ? 'skel' : q < .8 || TD.wave < 2 ? 'imp' : 'brute'); TD.spawned++; }
  for (const e of alive) { if (e.down) continue; const E = TDE[e.type], d = Math.hypot(H.x - e.x, H.y - e.y);
    if (e.wind && e.wind === n - 1) { e.wind = 0; e.lunge = .2; const a = Math.atan2(H.y - e.y, H.x - e.x); e.vx = Math.cos(a) * E.sp * 3.5; e.vy = Math.sin(a) * E.sp * 3.5;
      if (e.type === 'brute' || e.type === 'guard') { TD.parts.push({ ring: 1, x: e.x, y: e.y, r: 0, R: E.reach + 6, t: 0, life: .35 }); if (d < E.reach + 6 && H.inv <= 0) tdHurt(E.dmg); }
      else if (d < E.reach + 4 && H.inv <= 0) tdHurt(E.dmg);
      continue; }
    if (!e.wind && e.born <= 0 && e.stun <= 0 && d < E.reach + 10 && Math.random() < .55) e.wind = n; }
}
function tdHurt(dmg) { const H = TD.h; H.hp = Math.max(TD.play ? 0 : 25, H.hp - (TD.play ? dmg : dmg * .45)); H.inv = .45; TD.hurt = 1; if (TD.combo >= 8) tdPop('COMBO LOST', '#ff6a8a', H.x, H.y - 12); TD.combo = 0;
  if (TD.play && H.hp <= 0) { TD.over = 3; TD.msg = 'YOU DIED'; TD.msgT = 3; TD.best = Math.max(TD.best, TD.score); } }
function tdAttack(k) { const H = TD.h; if (H.atk || H.dash > 0) return; H.atk = k; H.t = 0; H.sid++; H.q = rbHit();
  // автонаводка на ближайшего
  let best = null, bd = 40; for (const e of TD.en) { if (e.hp <= 0 || e.down) continue; const d = Math.hypot(e.x - H.x, e.y - H.y); if (d < bd) { bd = d; best = e; } }
  if (best) H.ang = Math.atan2(best.y - H.y, best.x - H.x);
  if (H.q) { H.rage = Math.min(100, H.rage + 6); TD.combo++; tdPop(H.q === 2 ? 'PERFECT' : 'ON BEAT', H.q === 2 ? '#ffe75f' : '#9dffb0', H.x, H.y - 14); } }
function tdPush(o, r) { // не заходим в колонны и стены
  for (const [px, py] of TDPIL) { const dx = o.x - px, dy = o.y - py, d = Math.hypot(dx, dy), m = r + 7; if (d < m && d > 0) { o.x = px + dx / d * m; o.y = py + dy / d * m; } }
  o.x = clamp(o.x, 9 + r, TDW - 9 - r); o.y = clamp(o.y, 9 + r, TDH - 9 - r);
}
function tdStep(dt) {
  if (!TD.init) tdReset(false);
  const H = TD.h; TD.t += dt; TD.msgT = Math.max(0, (TD.msgT || 0) - dt); TD.hurt = Math.max(0, (TD.hurt || 0) - dt * 2.5);
  for (const q of TD.pops) q.t += dt; TD.pops = TD.pops.filter(q => q.t < .9);
  for (let i = TD.parts.length - 1; i >= 0; i--) { const p = TD.parts[i]; p.t += dt; if (!p.ring) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.pow(.05, dt); p.vy *= Math.pow(.05, dt); } if (p.t > p.life) TD.parts.splice(i, 1); }
  if (TD.over) { TD.over -= dt; if (TD.over <= 0) tdReset(TD.play); return; }
  if (QT.on && QT.g === 'td') { if (H.atk && H.t >= TDATK[H.atk].dur) H.atk = null; H.t += dt; qtStep(dt); return; }
  if (TD.bn > RB.n || RB.n - TD.bn > 8) TD.bn = RB.n; while (TD.bn < RB.n) tdBeat(++TD.bn);
  if (TD.brk > 0) { TD.brk -= dt; if (TD.brk <= 0) { TD.msgT = 0; } }
  H.t += dt; H.inv = Math.max(0, H.inv - dt); H.dash = Math.max(0, H.dash - dt); H.dcd = Math.max(0, H.dcd - dt); H.rageT = Math.max(0, H.rageT - dt);
  // --- управление ---
  let mx = 0, my = 0;
  const alive = TD.en.filter(e => e.hp > 0).sort((a, b) => Math.hypot(a.x - H.x, a.y - H.y) - Math.hypot(b.x - H.x, b.y - H.y));
  if (TD.play) { const k = c => GK.has(c), p = c => GKP.has(c);
    mx = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0); my = (k('KeyS') || k('ArrowDown') ? 1 : 0) - (k('KeyW') || k('ArrowUp') ? 1 : 0);
    if (p('KeyJ') || p('Space') || p('Mouse0')) { if (!H.atk) { const c = H.chainT > 0 ? H.chain % 3 : 0; tdAttack(['s1', 's2', 's3'][c]); H.chain = c + 1; } else H.buf = 1; }
    if (p('KeyK') || p('KeyX') || p('Mouse2')) tdAttack('spin');
    if ((p('ShiftLeft') || p('KeyL') || p('KeyC')) && H.dcd <= 0) { const a = mx || my ? Math.atan2(my, mx) : H.ang; H.dash = .2; H.inv = .25; H.dcd = .6; H.vx = Math.cos(a) * 170; H.vy = Math.sin(a) * 170; }
    if ((p('KeyE') || p('KeyQ')) && H.rage >= 100) { H.rage = 0; H.rageT = 7; tdPop('RAGE!', '#ff5a2a', H.x, H.y - 16); }
  } else { // демо: держит дистанцию удара, бьёт в доли и полдоли, крутится против толпы, уходит рывком от замаха
    const e = alive[0];
    if (e) { const dx = e.x - H.x, dy = e.y - H.y, d = Math.hypot(dx, dy), want = 15;
      if (d > want + 3) { mx = dx / d; my = dy / d; } else if (d < want - 6) { mx = -dx / d * .6; my = -dy / d * .6; } else { mx = -dy / d * .4; my = dx / d * .4; }
      const onBeat = rbErr() < 40 || Math.abs(RB.ph - .5) * RB.per < 30, key = RB.n + (RB.ph > .5 ? .5 : 0);
      if (e.wind === RB.n && RB.ph > .6 && d < 20 && H.dcd <= 0 && Math.random() < .4) { const a = Math.atan2(-dy, -dx) + rnd(-.6, .6); H.dash = .2; H.inv = .25; H.dcd = .8; H.vx = Math.cos(a) * 160; H.vy = Math.sin(a) * 160; }
      else if (d < 24 && onBeat && !H.atk && H.dbn !== key) { H.dbn = key;
        if (alive.filter(o => Math.hypot(o.x - H.x, o.y - H.y) < 26).length >= 3) tdAttack('spin'); else { const c = H.chainT > 0 ? H.chain % 3 : 0; tdAttack(['s1', 's2', 's3'][c]); H.chain = c + 1; } }
      if (H.rage >= 100) { H.rage = 0; H.rageT = 7; tdPop('RAGE!', '#ff5a2a', H.x, H.y - 16); }
    } else { const dx = 100 - H.x, dy = 60 - H.y, d = Math.hypot(dx, dy); if (d > 3) { mx = dx / d * .5; my = dy / d * .5; } }
  }
  H.chainT = H.atk ? .45 : Math.max(0, H.chainT - dt);
  if (H.dash > 0) { H.x += H.vx * dt; H.y += H.vy * dt; if (Math.random() < .8) TD.parts.push({ x: H.x, y: H.y, vx: 0, vy: 0, t: 0, life: .25, c: H.rageT > 0 ? '#ff7a3a' : '#c8b0a0', s: 2 }); }
  else { const l = Math.hypot(mx, my) || 1, sp = (H.rageT > 0 ? 58 : 46) * (H.atk ? .35 : 1); if (mx || my) { H.x += mx / Math.max(1, l) * sp * dt; H.y += my / Math.max(1, l) * sp * dt; if (!H.atk) H.ang = Math.atan2(my, mx); H.run += dt * 10; } }
  tdPush(H, 4);
  // --- удары ---
  if (H.atk) { const A2 = TDATK[H.atk], p = clamp(H.t / A2.dur, 0, 1), sw = A2.arc * (p - .5) * A2.dir + (A2.arc >= TAU ? p * TAU * 1.5 : 0), a = H.ang + sw;
    TD.trail.push({ x: H.x + Math.cos(a) * A2.reach, y: H.y + Math.sin(a) * A2.reach, t: 0, q: H.q, r: H.rageT > 0 });
    if (H.t >= A2.act[0] && H.t <= A2.act[1]) for (const e of TD.en) { if (e.hp <= 0 || e.down || e.sid === H.sid || e.born > 0) continue;
      const E = TDE[e.type], dx = e.x - H.x, dy = e.y - H.y, d = Math.hypot(dx, dy); if (d > A2.reach + E.r) continue;
      const da = Math.abs(fpAng(Math.atan2(dy, dx) - H.ang)); if (A2.arc < TAU && da > A2.arc / 2 + .25) continue;
      e.sid = H.sid; const dmg = A2.dmg * (H.q === 2 ? 2 : H.q ? 1.6 : 1) * (H.rageT > 0 ? 1.5 : 1); e.hp -= dmg; e.hit = 1; e.stun = .2; if (e.type !== 'guard') e.wind = 0;
      const kb = (A2.kb ? 90 : 40) / (e.type === 'guard' ? 4 : e.type === 'brute' ? 2 : 1); e.vx = dx / (d || 1) * kb; e.vy = dy / (d || 1) * kb; H.rage = Math.min(100, H.rage + 2);
      for (let i = 0; i < (H.q ? 10 : 6); i++) TD.parts.push({ x: e.x, y: e.y, vx: dx / (d || 1) * rnd(20, 90) + rnd(-30, 30), vy: dy / (d || 1) * rnd(20, 90) + rnd(-30, 30), t: 0, life: rnd(.25, .5), c: H.q ? `hsl(${(TD.t * 500 + i * 30) % 360},100%,65%)` : e.type === 'skel' ? '#e8e2cc' : '#c0303a', s: 1.5 });
      if (e.hp <= 0 && e.type === 'guard') { e.hp = .001; e.down = 1; e.wind = 0; tdPop('FINISH HIM!', '#ff4a3a', e.x, e.y - 20); continue; }
      if (e.hp <= 0) { TD.score += E.score * (1 + Math.min(7, TD.combo >> 3));
        TD.decals.push({ x: e.x, y: e.y, r: E.r * rnd(1.2, 2), c: e.type === 'skel' ? 'rgba(220,214,190,.35)' : 'rgba(110,20,24,.45)', a: rnd(0, TAU) }); if (TD.decals.length > 50) TD.decals.shift();
        for (let i = 0; i < 12; i++) TD.parts.push({ x: e.x, y: e.y, vx: rnd(-70, 70), vy: rnd(-70, 70), t: 0, life: rnd(.4, .8), c: e.type === 'skel' ? '#e8e2cc' : e.type === 'imp' ? '#e0503a' : '#7a8a5a', s: 2 });
        if (e.type === 'guard') { tdPop('GUARDIAN DOWN', '#ffd24a', e.x, e.y - 20); TD.score += 2000; } } }
    if (H.t >= A2.dur) { H.atk = null; if (H.buf && TD.play) { H.buf = 0; const c = H.chain % 3; tdAttack(['s1', 's2', 's3'][c]); H.chain = c + 1; } } }
  for (const t of TD.trail) t.t += dt; TD.trail = TD.trail.filter(t => t.t < .14);
  // --- враги ---
  for (const e of TD.en) { if (e.hp <= 0) continue; if (e.down) { e.vx = e.vy = 0; e.t += dt; if (Math.hypot(e.x - H.x, e.y - H.y) < 26 && !QT.on) tdFinisher(e); continue; } const E = TDE[e.type]; e.t += dt; e.hit = Math.max(0, e.hit - dt * 6); e.born = Math.max(0, e.born - dt); e.stun = Math.max(0, e.stun - dt); e.lunge = Math.max(0, e.lunge - dt);
    const dx = H.x - e.x, dy = H.y - e.y, d = Math.hypot(dx, dy) || 1;
    if (e.born <= 0 && e.stun <= 0 && !e.lunge && !e.wind && d > E.reach * .8) { e.x += dx / d * E.sp * dt; e.y += dy / d * E.sp * dt; }
    e.x += e.vx * dt; e.y += e.vy * dt; e.vx *= Math.pow(.004, dt); e.vy *= Math.pow(.004, dt);
    for (const o of TD.en) if (o !== e && o.hp > 0) { const ox = e.x - o.x, oy = e.y - o.y, od = Math.hypot(ox, oy), m = E.r + TDE[o.type].r; if (od < m && od > 0) { e.x += ox / od * (m - od) * .5; e.y += oy / od * (m - od) * .5; } }
    tdPush(e, E.r); }
  TD.en = TD.en.filter(e => e.hp > 0);
  if (TD.brk <= 0 && TD.spawned >= TD.quota && !TD.en.length) { TD.wave++; TD.quota = 4 + TD.wave * 2; TD.spawned = 0; TD.brk = 2.2; TD.msg = 'WAVE ' + TD.wave + (TD.wave % 5 === 0 ? ' · GUARDIAN' : ''); TD.msgT = 2; H.hp = Math.min(100, H.hp + 20); if (TD.wave % 3 === 0) tdPop('BONFIRE LIT', '#ffb02e', H.x, H.y - 18); TD.score += 500 * TD.wave; }
}
function tdFloor(W, H, s, ox, oy) { // пол арены рисуем один раз в отдельный холст
  const key = W + 'x' + H; if (TD.floor && TD.floor.key === key) return TD.floor.c;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), P = v => v * s;
  x.fillStyle = '#120c10'; x.fillRect(0, 0, W, H); x.translate(ox, oy);
  for (let j = 0; j < TDH / 10; j++) for (let i = 0; i < TDW / 10; i++) { const h = hash2(i, j), cx = i * 10, cy = j * 10;
    x.fillStyle = `rgb(${70 + h * 22 | 0},${58 + h * 16 | 0},${52 + h * 14 | 0})`; x.fillRect(P(cx + .4), P(cy + .4), P(9.2), P(9.2));
    x.fillStyle = 'rgba(255,230,200,.06)'; x.fillRect(P(cx + .4), P(cy + .4), P(9.2), P(1));
    if (hash2(i, j + 50) < .25) { x.strokeStyle = 'rgba(20,12,12,.5)'; x.lineWidth = Math.max(1, s * .3); x.beginPath(); x.moveTo(P(cx + 2), P(cy + 2 + h * 6)); x.lineTo(P(cx + 5), P(cy + 5)); x.lineTo(P(cx + 8), P(cy + 3 + h * 5)); x.stroke(); }
    if (hash2(i + 9, j) < .14) { x.fillStyle = 'rgba(70,110,50,.45)'; x.beginPath(); x.arc(P(cx + 5), P(cy + 5), P(3 + h * 2), 0, TAU); x.fill(); } }
  // мозаика-круг в центре
  x.strokeStyle = 'rgba(200,150,80,.35)'; x.lineWidth = P(1.2); for (const r of [12, 20]) { x.beginPath(); x.arc(P(100), P(60), P(r), 0, TAU); x.stroke(); }
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; x.beginPath(); x.moveTo(P(100 + Math.cos(a) * 12), P(60 + Math.sin(a) * 12)); x.lineTo(P(100 + Math.cos(a) * 20), P(60 + Math.sin(a) * 20)); x.stroke(); }
  // стены
  x.fillStyle = '#2a1e22'; x.fillRect(0, 0, P(TDW), P(8)); x.fillRect(0, P(TDH - 8), P(TDW), P(8)); x.fillRect(0, 0, P(8), P(TDH)); x.fillRect(P(TDW - 8), 0, P(8), P(TDH));
  x.fillStyle = '#4a3436'; for (let i = 0; i < TDW; i += 8) { x.fillRect(P(i + .5), P(.5), P(7), P(6.5)); x.fillRect(P(i + .5), P(TDH - 7.5), P(7), P(3)); }
  for (let j = 0; j < TDH; j += 8) { x.fillRect(P(.5), P(j + .5), P(6.5), P(7)); x.fillRect(P(TDW - 7), P(j + .5), P(6.5), P(7)); }
  for (const [gx, gy] of TDGATE) { x.fillStyle = '#07050a'; x.fillRect(P(gx - 7), P(gy - 7), P(14), P(14)); x.fillStyle = '#6a6a72'; for (let b = -5; b <= 5; b += 3.3) gx === 6 || gx === 194 ? x.fillRect(P(gx - 4), P(gy + b), P(8), Math.max(1, P(.6))) : x.fillRect(P(gx + b), P(gy - 4), Math.max(1, P(.6)), P(8)); }
  TD.floor = { key, c }; return c;
}
function tdDraw(W, H) {
  const B = gbuf(W, H), x = B.x, s = Math.min(W / TDW, H / TDH), ox = (W - TDW * s) / 2, oy = (H - TDH * s) / 2, P = v => v * s, X = v => ox + v * s, Y = v => oy + v * s;
  const beat = Math.pow(1 - RB.ph, 3);
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  x.drawImage(tdFloor(W, H, s, ox, oy), 0, 0);
  for (const d of TD.decals) { x.fillStyle = d.c; x.beginPath(); x.ellipse(X(d.x), Y(d.y), P(d.r), P(d.r * .7), d.a, 0, TAU); x.fill(); }
  // свет жаровен в углах — вспыхивает в долю
  x.globalCompositeOperation = 'lighter';
  for (const [bx, by] of [[14, 14], [186, 14], [14, 106], [186, 106]]) { const r = P(46 + beat * 10), g = x.createRadialGradient(X(bx), Y(by), 0, X(bx), Y(by), r); g.addColorStop(0, `rgba(255,140,50,${(.3 + beat * .15).toFixed(2)})`); g.addColorStop(1, 'rgba(255,90,30,0)'); x.fillStyle = g; x.fillRect(X(bx) - r, Y(by) - r, r * 2, r * 2); }
  if (TD.h.rageT > 0) { const g = x.createRadialGradient(X(TD.h.x), Y(TD.h.y), 0, X(TD.h.x), Y(TD.h.y), P(40)); g.addColorStop(0, 'rgba(255,70,20,.35)'); g.addColorStop(1, 'rgba(255,70,20,0)'); x.fillStyle = g; x.fillRect(X(TD.h.x) - P(40), Y(TD.h.y) - P(40), P(80), P(80)); }
  x.globalCompositeOperation = 'source-over';
  for (const [bx, by] of [[14, 14], [186, 14], [14, 106], [186, 106]]) { x.fillStyle = '#3a2a1a'; x.beginPath(); x.arc(X(bx), Y(by), P(4), 0, TAU); x.fill(); const fl = 1 + beat * .5;
    x.fillStyle = '#ff7a1a'; x.beginPath(); x.arc(X(bx), Y(by), P(2.6 * fl), 0, TAU); x.fill(); x.fillStyle = '#ffe07a'; x.beginPath(); x.arc(X(bx), Y(by), P(1.2 * fl), 0, TAU); x.fill(); }
  // всё, что стоит на полу, — по y (дальние раньше)
  const list = [];
  for (const [px, py] of TDPIL) list.push([py, 'pil', px, py]);
  for (const e of TD.en) list.push([e.y, 'en', e]);
  list.push([TD.h.y, 'hero', TD.h]);
  list.sort((a, b) => a[0] - b[0]);
  const shadow = (cx, cy, r) => { x.fillStyle = 'rgba(0,0,0,.4)'; x.beginPath(); x.ellipse(X(cx + 1), Y(cy + 1.5), P(r * 1.1), P(r * .7), 0, 0, TAU); x.fill(); };
  for (const it of list) {
    if (it[1] === 'pil') { const [, , px, py] = it; shadow(px, py, 6.5); x.fillStyle = '#5a4446'; x.beginPath(); x.arc(X(px), Y(py) - P(6), P(6), 0, TAU); x.fill(); x.fillRect(X(px) - P(6), Y(py) - P(6), P(12), P(6)); x.fillStyle = '#7a6264'; x.beginPath(); x.arc(X(px), Y(py) - P(7), P(5.2), 0, TAU); x.fill(); x.fillStyle = 'rgba(255,200,150,.12)'; x.beginPath(); x.arc(X(px) - P(1.6), Y(py) - P(8.6), P(2.4), 0, TAU); x.fill(); continue; }
    if (it[1] === 'en') { const e = it[2], E = TDE[e.type], r = E.r, cx = X(e.x), cy = Y(e.y), fa = Math.atan2(TD.h.y - e.y, TD.h.x - e.x);
      if (e.born > 0) { x.strokeStyle = `rgba(255,120,60,${(e.born * 2).toFixed(2)})`; x.lineWidth = Math.max(1, P(.8)); x.beginPath(); x.arc(cx, cy, P(r + (1 - e.born / .45) * 12), 0, TAU); x.stroke(); x.globalAlpha = 1 - e.born / .45; }
      if (e.wind && e.wind === RB.n) { x.strokeStyle = `hsl(${e.type === 'guard' ? 0 : 25},100%,${55 + RB.ph * 30}%)`; x.lineWidth = Math.max(1, P(.7)); x.beginPath(); x.arc(cx, cy, P(r + 2 + (1 - RB.ph) * (E.reach - r)), 0, TAU); x.stroke(); }
      shadow(e.x, e.y, r); const wh = e.hit > .5;
      if (e.type === 'imp') { const fl = Math.sin(e.t * 20) * .5; x.fillStyle = wh ? '#fff' : '#6a1a1a'; for (const sg of [-1, 1]) { x.beginPath(); x.ellipse(cx + Math.cos(fa + sg * 1.6) * P(r * 1.2), cy + Math.sin(fa + sg * 1.6) * P(r * 1.2), P(r * (1 + fl * .3)), P(r * .5), fa + sg * 1.2, 0, TAU); x.fill(); } }
      x.fillStyle = wh ? '#fff' : { skel: '#cfc8b0', imp: '#d0402e', brute: '#5a6a3a', guard: '#7a2e22' }[e.type]; x.beginPath(); x.arc(cx, cy - P(1), P(r), 0, TAU); x.fill();
      x.fillStyle = wh ? '#fff' : { skel: '#e8e2cc', imp: '#f06a4a', brute: '#7a8a5a', guard: '#9a4232' }[e.type]; x.beginPath(); x.arc(cx + Math.cos(fa) * P(r * .35), cy - P(1) + Math.sin(fa) * P(r * .35), P(r * .55), 0, TAU); x.fill();
      x.fillStyle = e.type === 'skel' ? '#ff4a2a' : '#ffe75f'; for (const sg of [-.4, .4]) x.fillRect(cx + Math.cos(fa + sg) * P(r * .7) - P(.4), cy - P(1) + Math.sin(fa + sg) * P(r * .7) - P(.4), Math.max(1, P(.8)), Math.max(1, P(.8)));
      if (e.type === 'skel') { x.strokeStyle = '#b8b8c0'; x.lineWidth = Math.max(1, P(.7)); const wa = fa + (e.lunge ? -.2 : .9); x.beginPath(); x.moveTo(cx + Math.cos(fa + .9) * P(r), cy + Math.sin(fa + .9) * P(r)); x.lineTo(cx + Math.cos(wa) * P(r + 7), cy + Math.sin(wa) * P(r + 7)); x.stroke(); }
      if (e.type === 'brute' || e.type === 'guard') { x.strokeStyle = '#8a6a2a'; x.lineWidth = P(1.6); x.beginPath(); x.arc(cx, cy - P(1), P(r + 1.2), fa - .9, fa + .9); x.stroke();
        if (e.type === 'guard') { x.fillStyle = '#e8e2cc'; for (const sg of [-1, 1]) { const a = fa + sg * 1.9; x.beginPath(); x.moveTo(cx + Math.cos(a) * P(r * .8), cy + Math.sin(a) * P(r * .8)); x.lineTo(cx + Math.cos(a + sg * .5) * P(r * 1.7), cy + Math.sin(a + sg * .5) * P(r * 1.7)); x.lineTo(cx + Math.cos(a - sg * .3) * P(r * .9), cy + Math.sin(a - sg * .3) * P(r * .9)); x.fill(); } } }
      x.globalAlpha = 1;
      if (e.hp < e.max) { x.fillStyle = '#000'; x.fillRect(cx - P(r), cy - P(r + 4), P(r * 2), Math.max(1, P(1))); x.fillStyle = '#ff4a4a'; x.fillRect(cx - P(r), cy - P(r + 4), P(r * 2) * e.hp / e.max, Math.max(1, P(1))); }
      continue; }
    // герой: плащ, бронзовый шлем с гребнем, клинки на цепях
    const h = it[2], cx = X(h.x), cy = Y(h.y), a = h.ang, A2 = h.atk && TDATK[h.atk];
    if (h.inv > 0 && h.dash <= 0 && Math.floor(TD.t * 20) % 2) x.globalAlpha = .5;
    shadow(h.x, h.y, 4.5);
    x.fillStyle = '#8a1a20'; x.beginPath(); const ca = a + Math.PI, sw = Math.sin(h.run) * .25; x.moveTo(cx + Math.cos(a + 1.5) * P(3.6), cy + Math.sin(a + 1.5) * P(3.6)); x.lineTo(cx + Math.cos(ca + sw) * P(8), cy + Math.sin(ca + sw) * P(8)); x.lineTo(cx + Math.cos(a - 1.5) * P(3.6), cy + Math.sin(a - 1.5) * P(3.6)); x.fill();
    x.fillStyle = '#e9d6c8'; for (const sg of [-1, 1]) { x.beginPath(); x.arc(cx + Math.cos(a + sg * 1.3) * P(3.6), cy + Math.sin(a + sg * 1.3) * P(3.6), P(1.6), 0, TAU); x.fill(); }
    x.fillStyle = '#b01e24'; x.beginPath(); x.arc(cx, cy, P(3.4), 0, TAU); x.fill();
    x.fillStyle = '#c8913a'; x.beginPath(); x.arc(cx + Math.cos(a) * P(.6), cy + Math.sin(a) * P(.6), P(2.5), 0, TAU); x.fill();
    x.strokeStyle = '#e0303a'; x.lineWidth = P(1.1); x.beginPath(); x.moveTo(cx - Math.cos(a) * P(2.6), cy - Math.sin(a) * P(2.6)); x.lineTo(cx + Math.cos(a) * P(2.6), cy + Math.sin(a) * P(2.6)); x.stroke();
    const chain = (hx, hy, tx, ty) => { x.strokeStyle = '#8a7a6a'; x.lineWidth = Math.max(1, P(.35)); x.setLineDash([Math.max(1, P(.8)), Math.max(1, P(.5))]); x.beginPath(); x.moveTo(hx, hy); x.lineTo(tx, ty); x.stroke(); x.setLineDash([]);
      x.fillStyle = h.rageT > 0 ? '#ffb02e' : '#e8e8f0'; x.beginPath(); x.arc(tx, ty, P(1.3), 0, TAU); x.fill(); };
    const hx1 = cx + Math.cos(a + 1.3) * P(3.6), hy1 = cy + Math.sin(a + 1.3) * P(3.6), hx2 = cx + Math.cos(a - 1.3) * P(3.6), hy2 = cy + Math.sin(a - 1.3) * P(3.6);
    if (A2) { const p = clamp(h.t / A2.dur, 0, 1), sw2 = A2.arc * (p - .5) * A2.dir + (A2.arc >= TAU ? p * TAU * 1.5 : 0), ta = a + sw2;
      chain(hx1, hy1, cx + Math.cos(ta) * P(A2.reach), cy + Math.sin(ta) * P(A2.reach)); if (A2.arc >= TAU) chain(hx2, hy2, cx - Math.cos(ta) * P(A2.reach), cy - Math.sin(ta) * P(A2.reach)); else chain(hx2, hy2, hx2 + Math.cos(a) * P(3), hy2 + Math.sin(a) * P(3)); }
    else { chain(hx1, hy1, hx1 + Math.cos(a + .3) * P(4), hy1 + Math.sin(a + .3) * P(4)); chain(hx2, hy2, hx2 + Math.cos(a - .3) * P(4), hy2 + Math.sin(a - .3) * P(4)); }
    x.globalAlpha = 1;
  }
  // след клинков
  if (TD.trail.length > 1) { x.lineCap = 'round'; for (let i = 1; i < TD.trail.length; i++) { const p0 = TD.trail[i - 1], p1 = TD.trail[i], k = 1 - p1.t / .14;
    x.strokeStyle = p1.r ? `rgba(255,${130 + k * 100 | 0},40,${k.toFixed(2)})` : p1.q ? `hsla(${(TD.t * 600 + i * 30) % 360},100%,65%,${k.toFixed(2)})` : `rgba(255,230,180,${(k * .8).toFixed(2)})`; x.lineWidth = P(2.2) * k + 1;
    x.beginPath(); x.moveTo(X(p0.x), Y(p0.y)); x.lineTo(X(p1.x), Y(p1.y)); x.stroke(); } }
  for (const p of TD.parts) { if (p.ring) { const k = p.t / p.life; x.strokeStyle = `rgba(255,190,90,${(1 - k).toFixed(2)})`; x.lineWidth = P(1.4); x.beginPath(); x.arc(X(p.x), Y(p.y), P(p.R * k), 0, TAU); x.stroke(); continue; }
    x.fillStyle = p.c; x.globalAlpha = clamp(1 - p.t / p.life, 0, 1); const sz = Math.max(1, P(p.s * .6)); x.fillRect(X(p.x) - sz / 2, Y(p.y) - sz / 2, sz, sz); } x.globalAlpha = 1;
  // пыль в свете и виньетка
  for (let i = 0; i < 16; i++) { const px = ((hash2(i, 3) * W + TD.t * 5 * s * (hash2(i, 5) - .5)) % W + W) % W, py = ((hash2(i, 7) * H + TD.t * 3 * s) % H + H) % H; x.fillStyle = `rgba(255,210,160,${(.12 + beat * .2).toFixed(2)})`; x.fillRect(px, py, Math.max(1, s * .4), Math.max(1, s * .4)); }
  const vg = x.createRadialGradient(W / 2, H / 2, H * .35, W / 2, H / 2, W * .65); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)'); x.fillStyle = vg; x.fillRect(0, 0, W, H);
  if (TD.hurt > 0) { x.fillStyle = `rgba(200,20,20,${(TD.hurt * .28).toFixed(2)})`; x.fillRect(0, 0, W, H); }
  // интерфейс
  const fs = Math.max(6, P(5)), h = TD.h;
  x.fillStyle = '#000'; x.fillRect(P(3), P(3), W * .28 + 2, P(3) + 2); x.fillStyle = '#c0262c'; x.fillRect(P(3) + 1, P(3) + 1, W * .28 * h.hp / 100, P(3));
  x.fillStyle = '#000'; x.fillRect(P(3), P(7), W * .18 + 2, P(1.6) + 2); x.fillStyle = h.rage >= 100 ? `hsl(${(TD.t * 400) % 360},100%,60%)` : '#ff8a2a'; x.fillRect(P(3) + 1, P(7) + 1, W * .18 * (h.rageT > 0 ? h.rageT / 7 : h.rage / 100), P(1.6));
  gTxt(x, String(TD.score).padStart(7, '0'), W - P(3), P(2), fs, '#fff', 'right');
  gTxt(x, 'WAVE ' + TD.wave, W / 2, P(2), fs * .9, '#ffd24a', 'center');
  if (TD.combo > 1) gTxt(x, TD.combo + ' HITS', W - P(3), P(2) + fs * 1.2, fs * .85, `hsl(${(TD.t * 300) % 360},100%,70%)`, 'right');
  TD.pops.forEach(q => { x.globalAlpha = clamp(1.5 - q.t * 1.6, 0, 1); gTxt(x, q.txt, X(q.x), Y(q.y) - q.t * P(8), fs * .8, q.col, 'center'); x.globalAlpha = 1; });
  if (TD.msgT > 0 && TD.msg) gTxt(x, TD.msg, W / 2, H * .32, fs * 1.6, TD.msg === 'YOU DIED' ? '#ff4a5a' : '#ffd24a', 'center');
  if (!TD.play && W > 200 && Math.floor(TD.t * 1.6) % 2 && !TD.msgT) gTxt(x, trR('Клик или Enter — играть'), W / 2, H * .9, fs * .9, '#ffd24a', 'center');
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  return B.c;
}

/* ---- постап-RPG «подай-принеси»: один посёлок, один квестодатель, один и тот же квест бесконечно. Все ответы — «да». ---- */
const QU = { init: false, play: false, h: null, en: [], shots: [], parts: [], pops: [], st: 'go', q: null, n: 0, caps: 0, xp: 0, lvl: 1, bn: 0, t: 0, dlg: null, item: null, kills: 0, map: null, best: 0 };
const QUT = {
  ru: { items: ['водяной фильтр', 'банку тушёнки', 'ржавый ключ', 'свечу зажигания', 'плюшевого мишку', 'кассету с музыкой', 'батарейку', 'противогаз', 'гнутую ложку', 'книгу без обложки', 'лампочку', 'моток изоленты', 'старый радиоприёмник', 'левый ботинок'],
    places: ['к старой заправке', 'в овраг за свалкой', 'к сгоревшему автобусу', 'на восток, в пустошь', 'к водонапорной башне', 'к разбитому грузовику'],
    foes: ['мутокрыс', 'рейдеров', 'жуков-костоломов', 'диких псов'],
    hi: ['Эй, путник! Принеси мне {i}, а?', 'Слушай, только ты можешь помочь. Мне позарез нужен... {i}.', 'О, это снова ты! Мне опять нужен... {i}. Да, ещё один.', 'Пустошь жестока. Особенно без... {i}.', 'Не спрашивай зачем. Просто нужен {i}.', 'Ещё одному поселению нужна твоя помощь. Им нужен {i}.', 'Я тоже был искателем приключений, пока не словил стрелу в колено. Принеси {i}?', 'Одному идти опасно! Но ты всё равно иди. За {i}.'],
    task: 'Иди {p}, убей трёх {f} и забери {i}. Потом возвращайся.',
    done: ['О, отлично! Держи {c} крышек.', 'Спасибо! Ты настоящий герой Пустоши. {c} крышек твои.', 'То что надо! Вот {c} крышек. Слушай, а у меня есть ещё одно дельце...', 'Невероятно. Вот {c} крышек. Кстати...', 'Пустошь... Пустошь никогда не меняется. А вот {c} крышек.', 'Квест выполнен! Получено: {c} крышек. Сохраняю игру...'],
    yes: ['Да.', 'Да!', 'Конечно, да.', '[Сарказм] Да.', '[Интеллект] Да.', '...Да.', 'Да. Опять да.', '[Харизма] Да!', 'Будь любезен... да.', '[Убеждение 100%] Да.'],
    qdone: 'КВЕСТ ВЫПОЛНЕН', qn: 'КВЕСТОВ', lvl: 'НОВЫЙ УРОВЕНЬ', item: 'ПРЕДМЕТ', npc: 'СТАРОСТА' },
  en: { items: ['a water filter', 'a can of stew', 'a rusty key', 'a spark plug', 'a teddy bear', 'a mixtape', 'a battery', 'a gas mask', 'a bent spoon', 'a coverless book', 'a light bulb', 'a roll of duct tape', 'an old radio', 'a left boot'],
    places: ['to the old gas station', 'to the gully past the dump', 'to the burnt-out bus', 'east, into the wastes', 'to the water tower', 'to the wrecked truck'],
    foes: ['mutant rats', 'raiders', 'bonecrusher bugs', 'wild dogs'],
    hi: ['Hey, stranger! Bring me {i}, will you?', 'Listen, only you can help. I really need... {i}.', 'Oh, it\'s you again! I need... {i}. Yes, another one.', 'The wasteland is cruel. Especially without {i}.', 'Don\'t ask why. I just need {i}.', 'Another settlement needs your help. They need {i}.', 'I used to be an adventurer like you, then I took an arrow in the knee. Bring {i}?', 'It\'s dangerous to go alone! Go anyway. For {i}.'],
    task: 'Go {p}, kill three {f} and get {i}. Then come back.',
    done: ['Oh, great! Here are {c} caps.', 'Thanks! A true hero of the wastes. {c} caps are yours.', 'Just what I needed! {c} caps. Say, I have another little job...', 'Incredible. Here, {c} caps. By the way...', 'The wasteland... the wasteland never changes. Here, {c} caps.', 'Quest complete! Received: {c} caps. Saving game...'],
    yes: ['Yes.', 'Yes!', 'Of course, yes.', '[Sarcasm] Yes.', '[Intelligence] Yes.', '...Yes.', 'Yes. Yes again.', '[Charisma] Yes!', 'Would you kindly... yes.', '[Persuade 100%] Yes.'],
    qdone: 'QUEST COMPLETE', qn: 'QUESTS', lvl: 'LEVEL UP', item: 'ITEM', npc: 'ELDER' }
};
const quL = () => { try { return (typeof I18N !== 'undefined' && I18N.lang === 'ru') || (typeof I18N !== 'undefined' && I18N.lang === 'uk') || (typeof I18N === 'undefined') ? QUT.ru : QUT.en; } catch (e) { return QUT.ru; } };
const quPick = a => a[Math.random() * a.length | 0];
const QUNPC = { x: 46, y: 58 }, QUZONE = { x: 172, y: 62 };
function quReset(play) {
  QU.play = !!play; QU.h = { x: 70, y: 66, ang: 0, hp: 100, cd: 0, run: 0, q: 0 }; QU.en = []; QU.shots = []; QU.parts = []; QU.pops = []; QU.n = 0; QU.caps = 0; QU.xp = 0; QU.lvl = 1; QU.bn = RB.n; QU.kills = 0; QU.item = null; QU.dlg = null; QU.st = 'go';
  quNewQuest(); QU.init = true;
}
function quNewQuest() { const L = quL(); QU.q = { i: quPick(L.items), p: quPick(L.places), f: Math.random() * L.foes.length | 0 }; QU.kills = 0; QU.st = 'go'; }
function quTalk() { // разговор: реплика старосты и три варианта ответа — все «да»
  const L = quL(), q = QU.q, f = s => s.replace('{i}', q.i).replace('{p}', q.p).replace('{f}', L.foes[q.f]).replace('{c}', QU.reward || 0);
  const ys = L.yes.slice().sort(() => Math.random() - .5).slice(0, 3);
  if (QU.st === 'back') { QU.reward = 20 + QU.lvl * 5 + (Math.random() * 10 | 0); QU.dlg = { lines: [f(quPick(L.done))], opts: ys, t: 0, after: 'reward' }; }
  else QU.dlg = { lines: [f(quPick(L.hi)), f(L.task)], opts: ys, t: 0, after: 'take' };
}
function quAnswer() { const d = QU.dlg; if (!d) return; QU.dlg = null;
  if (d.after === 'reward') { const L = quL(); QU.n++; QU.caps += QU.reward; QU.xp += 40; quPop(L.qdone + ' #' + QU.n, '#ffd24a'); if (QU.xp >= QU.lvl * 100) { QU.xp -= QU.lvl * 100; QU.lvl++; quPop(L.lvl + '! ' + QU.lvl, '#9dffb0'); } quNewQuest(); QU.talkCd = 1; }
  else { QU.st = 'hunt'; QU.spawnLeft = 3; } }
function quPop(txt, col) { QU.pops.push({ txt, col, t: 0 }); if (QU.pops.length > 3) QU.pops.shift(); }
function quBeat(n) {
  const H = QU.h;
  if (QU.st === 'hunt' && QU.spawnLeft > 0 && n % 2 === 0 && Math.hypot(H.x - QUZONE.x, H.y - QUZONE.y) < 90) { QU.spawnLeft--; const a = rnd(0, TAU); QU.en.push({ x: QUZONE.x + Math.cos(a) * 18, y: QUZONE.y + Math.sin(a) * 14, hp: 3 + QU.lvl * .5, max: 3 + QU.lvl * .5, t: 0, born: .4, hit: 0, type: QU.q.f, vx: 0, vy: 0 }); }
  for (const e of QU.en) if (e.hp > 0 && e.born <= 0 && n % (e.type === 1 ? 2 : 1) === 0) { const d = Math.hypot(H.x - e.x, H.y - e.y);
    if (e.type === 1 && d < 70) { const a = Math.atan2(H.y - e.y, H.x - e.x); QU.shots.push({ x: e.x, y: e.y, vx: Math.cos(a) * 55, vy: Math.sin(a) * 55, t: 0, own: 0 }); } // рейдеры стреляют в долю
    else if (d < 9) { H.hp = Math.max(QU.play ? 0 : 30, H.hp - (QU.play ? 6 : 3)); QU.hurt = 1; } }
  if (!QU.play && QU.st === 'hunt') { // демо стреляет строго в доли
    const t = QU.en.filter(e => e.hp > 0 && e.born <= 0).sort((a, b) => Math.hypot(a.x - H.x, a.y - H.y) - Math.hypot(b.x - H.x, b.y - H.y))[0];
    if (t && Math.hypot(t.x - H.x, t.y - H.y) < 70) quFire(t, 2); }
}
function quFire(t, q) { const H = QU.h; H.ang = Math.atan2(t.y - H.y, t.x - H.x); H.cd = .25; H.q = q; H.mz = .08;
  QU.shots.push({ x: H.x + Math.cos(H.ang) * 4, y: H.y + Math.sin(H.ang) * 4, vx: Math.cos(H.ang) * 160, vy: Math.sin(H.ang) * 160, t: 0, own: 1, q }); }
function quStep(dt) {
  if (!QU.init) quReset(false);
  const H = QU.h, L = quL(); QU.t += dt; QU.hurt = Math.max(0, (QU.hurt || 0) - dt * 2.5); QU.talkCd = Math.max(0, (QU.talkCd || 0) - dt); H.cd -= dt; H.mz = Math.max(0, (H.mz || 0) - dt);
  for (const q of QU.pops) q.t += dt; QU.pops = QU.pops.filter(q => q.t < 2.2);
  for (let i = QU.parts.length - 1; i >= 0; i--) { const p = QU.parts[i]; p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.pow(.05, dt); p.vy *= Math.pow(.05, dt); if (p.t > p.life) QU.parts.splice(i, 1); }
  if (QU.bn > RB.n || RB.n - QU.bn > 8) QU.bn = RB.n; while (QU.bn < RB.n) quBeat(++QU.bn);
  if (QU.play && H.hp <= 0) { QU.best = Math.max(QU.best, QU.n); H.hp = 100; H.x = QUNPC.x + 20; H.y = QUNPC.y + 6; QU.en = []; QU.st = QU.st === 'back' ? 'back' : 'go'; quPop('...', '#ff4a5a'); }
  if (QU.dlg) { QU.dlg.t += dt; // в разговоре мир стоит
    if (QU.play) { if (QU.dlg.t > .4 && (GKP.has('Space') || GKP.has('Enter') || GKP.has('Digit1') || GKP.has('Digit2') || GKP.has('Digit3') || GKP.has('KeyJ') || GKP.has('Mouse0'))) quAnswer(); }
    else if (QU.dlg.t > 2.6) quAnswer();
    return; }
  // --- куда идти ---
  let tx = null, ty = null;
  if (QU.st === 'go' || QU.st === 'back') { tx = QUNPC.x + 9; ty = QUNPC.y + 2; }
  else if (QU.st === 'hunt') { if (QU.item) { tx = QU.item.x; ty = QU.item.y; } else { const t = QU.en.find(e => e.hp > 0); tx = t ? t.x - 22 : QUZONE.x - 20; ty = t ? t.y : QUZONE.y; } }
  let mx = 0, my = 0;
  if (QU.play) { const k = c => GK.has(c); mx = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0); my = (k('KeyS') || k('ArrowDown') ? 1 : 0) - (k('KeyW') || k('ArrowUp') ? 1 : 0);
    if ((GKP.has('Space') || GKP.has('KeyJ') || GKP.has('Mouse0')) && H.cd <= 0) { const t = QU.en.filter(e => e.hp > 0 && e.born <= 0).sort((a, b) => Math.hypot(a.x - H.x, a.y - H.y) - Math.hypot(b.x - H.x, b.y - H.y))[0]; if (t) quFire(t, rbHit()); } }
  else if (tx != null) { const dx = tx - H.x, dy = ty - H.y, d = Math.hypot(dx, dy); if (d > 2) { mx = dx / d; my = dy / d; } }
  if (mx || my) { const l = Math.hypot(mx, my); H.x += mx / l * 34 * dt; H.y += my / l * 34 * dt; H.run += dt * 10; if (!H.mz) H.ang = Math.atan2(my, mx); }
  H.x = clamp(H.x, 8, 212); H.y = clamp(H.y, 14, 122);
  // разговор у старосты
  if ((QU.st === 'go' || QU.st === 'back') && !QU.talkCd && Math.hypot(H.x - QUNPC.x, H.y - QUNPC.y) < 14) quTalk();
  // враги и предмет
  for (const e of QU.en) { if (e.hp <= 0) continue; e.t += dt; e.born = Math.max(0, e.born - dt); e.hit = Math.max(0, e.hit - dt * 6);
    const dx = H.x - e.x, dy = H.y - e.y, d = Math.hypot(dx, dy) || 1, keep = e.type === 1 ? 40 : 6, sp = [30, 18, 22, 36][e.type];
    if (e.born <= 0) { if (d > keep) { e.x += dx / d * sp * dt; e.y += dy / d * sp * dt; } else if (e.type === 1) { e.x += -dy / d * 10 * dt; e.y += dx / d * 10 * dt; } }
    e.x += e.vx * dt; e.y += e.vy * dt; e.vx *= Math.pow(.01, dt); e.vy *= Math.pow(.01, dt); }
  for (let i = QU.shots.length - 1; i >= 0; i--) { const s = QU.shots[i]; s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; let gone = s.t > 1.5;
    if (s.own) for (const e of QU.en) { if (e.hp <= 0 || e.born > 0) continue; if (Math.hypot(e.x - s.x, e.y - s.y) < 5) { const dmg = s.q === 2 ? 3 : s.q ? 2 : 1; e.hp -= dmg; e.hit = 1; e.vx = s.vx * .15; e.vy = s.vy * .15; gone = true;
      QU.pops.length < 3 && s.q && quPop(s.q === 2 ? 'CRIT' : 'ON BEAT', s.q === 2 ? '#ffe75f' : '#9dffb0');
      for (let k = 0; k < 6; k++) QU.parts.push({ x: e.x, y: e.y, vx: rnd(-50, 50), vy: rnd(-50, 50), t: 0, life: .4, c: '#b03a2a' });
      if (e.hp <= 0) { QU.kills++; QU.xp += 10; if (QU.kills >= 3 && !QU.item) QU.item = { x: e.x, y: e.y, t: 0 }; } break; } }
    else if (Math.hypot(H.x - s.x, H.y - s.y) < 3.5) { gone = true; H.hp = Math.max(QU.play ? 0 : 30, H.hp - (QU.play ? 8 : 4)); QU.hurt = 1; }
    if (gone) QU.shots.splice(i, 1); }
  QU.en = QU.en.filter(e => e.hp > 0);
  if (QU.item) { QU.item.t += dt; if (Math.hypot(H.x - QU.item.x, H.y - QU.item.y) < 6) { quPop(L.item + ': ' + QU.q.i.toUpperCase(), '#9dd0ff'); QU.item = null; QU.st = 'back'; QU.en = []; QU.shots = []; } }
  if (!QU.play) H.hp = Math.min(100, H.hp + dt * 3);
}
function quMap(W, H, s, ox, oy) { // земля Пустоши, дорога, лачуги, остовы машин — один раз в отдельный холст
  const key = W + 'x' + H; if (QU.map && QU.map.key === key) return QU.map.c;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), P = v => v * s;
  x.fillStyle = '#2a1e14'; x.fillRect(0, 0, W, H); x.translate(ox, oy);
  for (let j = 0; j < 130 / 4; j++) for (let i = 0; i < 220 / 4; i++) { const h = hash2(i, j), h2 = hash2(i >> 2, j >> 2); x.fillStyle = `rgb(${150 + h * 18 + h2 * 20 | 0},${118 + h * 14 + h2 * 14 | 0},${78 + h * 10 | 0})`; x.fillRect(P(i * 4), P(j * 4), P(4) + 1, P(4) + 1); }
  // дорога с трещинами
  x.fillStyle = '#5a524a'; x.beginPath(); x.moveTo(0, P(70)); x.bezierCurveTo(P(80), P(64), P(140), P(78), P(220), P(70)); x.lineTo(P(220), P(84)); x.bezierCurveTo(P(140), P(92), P(80), P(78), 0, P(84)); x.fill();
  x.strokeStyle = 'rgba(220,200,120,.5)'; x.setLineDash([P(4), P(4)]); x.lineWidth = Math.max(1, P(.6)); x.beginPath(); x.moveTo(0, P(77)); x.bezierCurveTo(P(80), P(71), P(140), P(85), P(220), P(77)); x.stroke(); x.setLineDash([]);
  // посёлок: забор, лачуги из профлиста, водонапорная бочка
  const shack = (sx, sy, w, h, col) => { x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(P(sx + 2), P(sy + 2), P(w), P(h)); x.fillStyle = col; x.fillRect(P(sx), P(sy), P(w), P(h)); x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = Math.max(1, P(.4)); for (let k = 2; k < w; k += 2.4) { x.beginPath(); x.moveTo(P(sx + k), P(sy)); x.lineTo(P(sx + k), P(sy + h)); x.stroke(); } x.fillStyle = 'rgba(140,60,30,.4)'; x.fillRect(P(sx + w * .6), P(sy), P(w * .3), P(h * .4)); };
  shack(14, 22, 26, 18, '#7a6a5a'); shack(52, 18, 22, 16, '#6a5e52'); shack(12, 92, 30, 20, '#8a7058'); shack(60, 96, 18, 14, '#6e6458');
  x.strokeStyle = '#5a4030'; x.lineWidth = P(1); x.beginPath(); x.moveTo(P(90), P(12)); x.lineTo(P(90), P(66)); x.moveTo(P(90), P(90)); x.lineTo(P(90), P(126)); x.stroke();
  for (let k = 12; k < 126; k += 5) if (k < 66 || k > 90) { x.fillStyle = '#6a4a34'; x.fillRect(P(89.2), P(k), P(1.6), P(2)); }
  x.fillStyle = 'rgba(0,0,0,.3)'; x.beginPath(); x.ellipse(P(82), P(46), P(8), P(5), 0, 0, TAU); x.fill(); x.fillStyle = '#4a5a62'; x.beginPath(); x.arc(P(80), P(42), P(7), 0, TAU); x.fill(); x.fillStyle = '#5e7078'; x.beginPath(); x.arc(P(79), P(41), P(5), 0, TAU); x.fill();
  // костёр в центре посёлка
  x.fillStyle = '#3a2a1a'; x.beginPath(); x.arc(P(40), P(62), P(3), 0, TAU); x.fill();
  // остовы машин и камни в пустоши
  const car = (cx, cy, a, col) => { x.save(); x.translate(P(cx), P(cy)); x.rotate(a); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(P(-9), P(-4), P(20), P(10)); x.fillStyle = col; x.fillRect(P(-10), P(-5), P(20), P(10)); x.fillStyle = '#2a2a2e'; x.fillRect(P(-4), P(-4), P(8), P(8)); x.fillStyle = 'rgba(160,70,30,.6)'; x.fillRect(P(3), P(-5), P(5), P(4)); x.restore(); };
  car(130, 40, .3, '#6a7a8a'); car(196, 100, -.5, '#8a5a3a'); car(150, 108, 1.2, '#5a6a4a');
  for (let k = 0; k < 18; k++) { const rx = 100 + hash2(k, 1) * 115, ry = 15 + hash2(k, 2) * 110; if (Math.abs(ry - 77) < 10) continue; x.fillStyle = 'rgba(0,0,0,.3)'; x.beginPath(); x.ellipse(P(rx + 1), P(ry + 1), P(2.5 + hash2(k, 3) * 3), P(2 + hash2(k, 3) * 2), 0, 0, TAU); x.fill(); x.fillStyle = '#7a6a58'; x.beginPath(); x.ellipse(P(rx), P(ry), P(2.5 + hash2(k, 3) * 3), P(2 + hash2(k, 3) * 2), 0, 0, TAU); x.fill(); }
  for (const [tx, ty] of [[110, 20], [205, 30], [120, 120]]) { x.strokeStyle = '#3a2a1e'; x.lineWidth = P(1.2); x.beginPath(); x.moveTo(P(tx), P(ty)); x.lineTo(P(tx + 3), P(ty - 8)); x.moveTo(P(tx + 2), P(ty - 5)); x.lineTo(P(tx + 7), P(ty - 9)); x.moveTo(P(tx + 1), P(ty - 3)); x.lineTo(P(tx - 4), P(ty - 7)); x.stroke(); }
  QU.map = { key, c }; return c;
}
function quDraw(W, H) {
  const B = gbuf(W, H), x = B.x, s = Math.min(W / 220, H / 130), ox = (W - 220 * s) / 2, oy = (H - 130 * s) / 2, P = v => v * s, X = v => ox + v * s, Y = v => oy + v * s, L = quL(), beat = Math.pow(1 - RB.ph, 3);
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  x.drawImage(quMap(W, H, s, ox, oy), 0, 0);
  // зона квеста: пыльный круг, когда идёт охота
  if (QU.st === 'hunt') { x.strokeStyle = `rgba(255,190,90,${(.25 + beat * .3).toFixed(2)})`; x.lineWidth = Math.max(1, P(.6)); x.setLineDash([P(3), P(3)]); x.beginPath(); x.ellipse(X(QUZONE.x), Y(QUZONE.y), P(28), P(22), 0, 0, TAU); x.stroke(); x.setLineDash([]); }
  // костёр: пламя вспыхивает в долю
  x.globalCompositeOperation = 'lighter'; const fr = P(26 + beat * 8), g = x.createRadialGradient(X(40), Y(62), 0, X(40), Y(62), fr); g.addColorStop(0, 'rgba(255,150,60,.45)'); g.addColorStop(1, 'rgba(255,100,30,0)'); x.fillStyle = g; x.fillRect(X(40) - fr, Y(62) - fr, fr * 2, fr * 2); x.globalCompositeOperation = 'source-over';
  x.fillStyle = '#ff7a1a'; x.beginPath(); x.arc(X(40), Y(61), P(1.8 + beat), 0, TAU); x.fill(); x.fillStyle = '#ffe07a'; x.beginPath(); x.arc(X(40), Y(61), P(.9 + beat * .5), 0, TAU); x.fill();
  const person = (cx, cy, a, coat, hat, wh) => { x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.ellipse(X(cx + 1), Y(cy + 1.5), P(4), P(2.6), 0, 0, TAU); x.fill();
    x.fillStyle = wh ? '#fff' : coat; x.beginPath(); x.arc(X(cx), Y(cy), P(3.4), 0, TAU); x.fill(); x.fillStyle = wh ? '#fff' : hat; x.beginPath(); x.arc(X(cx + Math.cos(a) * .5), Y(cy + Math.sin(a) * .5), P(2.4), 0, TAU); x.fill(); x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.arc(X(cx + Math.cos(a) * .5), Y(cy + Math.sin(a) * .5), P(1.4), 0, TAU); x.fill(); };
  // староста у костра + значок квеста
  person(QUNPC.x, QUNPC.y, 0, '#5a6a4a', '#8a7a5a');
  if (QU.st !== 'hunt' && !QU.dlg) gTxt(x, QU.st === 'back' ? '?' : '!', X(QUNPC.x), Y(QUNPC.y - 12) - beat * P(2), Math.max(7, P(7)), '#ffd24a', 'center');
  // враги
  for (const e of QU.en) { const wh = e.hit > .5, cx = X(e.x), cy = Y(e.y); if (e.born > 0) x.globalAlpha = 1 - e.born / .4;
    if (e.type === 1) person(e.x, e.y, Math.atan2(QU.h.y - e.y, QU.h.x - e.x), '#6a3a2a', '#3a2a22', wh);
    else { const col = ['#8a7a6a', '', '#4a5a3a', '#6a5a4a'][e.type]; x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.ellipse(cx + P(1), cy + P(1.4), P(4.4), P(2.4), 0, 0, TAU); x.fill();
      const a = Math.atan2(QU.h.y - e.y, QU.h.x - e.x); x.fillStyle = wh ? '#fff' : col; x.beginPath(); x.ellipse(cx, cy, P(4), P(2.6), a, 0, TAU); x.fill(); x.beginPath(); x.arc(cx + Math.cos(a) * P(3.4), cy + Math.sin(a) * P(3.4), P(1.8), 0, TAU); x.fill();
      x.strokeStyle = wh ? '#fff' : col; x.lineWidth = Math.max(1, P(.5)); for (const sg of [-1, 1]) for (const k of [-.6, 0, .6]) { const la = a + sg * (1.6 + k) + Math.sin(e.t * 18 + k) * .2; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(la) * P(5), cy + Math.sin(la) * P(5)); x.stroke(); }
      x.fillStyle = '#ff4a2a'; x.fillRect(cx + Math.cos(a) * P(4) - 1, cy + Math.sin(a) * P(4) - 1, 2, 2); }
    x.globalAlpha = 1; }
  // предмет квеста
  if (QU.item) { const r = P(2.4 + Math.sin(QU.t * 6) * .4); x.globalCompositeOperation = 'lighter'; const gg = x.createRadialGradient(X(QU.item.x), Y(QU.item.y), 0, X(QU.item.x), Y(QU.item.y), r * 4); gg.addColorStop(0, 'rgba(120,200,255,.6)'); gg.addColorStop(1, 'rgba(120,200,255,0)'); x.fillStyle = gg; x.fillRect(X(QU.item.x) - r * 4, Y(QU.item.y) - r * 4, r * 8, r * 8); x.globalCompositeOperation = 'source-over'; x.fillStyle = '#cfe8ff'; x.fillRect(X(QU.item.x) - r, Y(QU.item.y) - r, r * 2, r * 2); }
  // герой: плащ-пыльник, шляпа, ствол
  const h = QU.h; person(h.x, h.y, h.ang, '#6a4a2e', '#3a2a1e');
  x.strokeStyle = '#2a2a2e'; x.lineWidth = Math.max(1, P(1)); x.beginPath(); x.moveTo(X(h.x + Math.cos(h.ang + .6) * 2.5), Y(h.y + Math.sin(h.ang + .6) * 2.5)); x.lineTo(X(h.x + Math.cos(h.ang) * 7), Y(h.y + Math.sin(h.ang) * 7)); x.stroke();
  if (h.mz > 0) { x.fillStyle = '#ffe07a'; x.beginPath(); x.arc(X(h.x + Math.cos(h.ang) * 8), Y(h.y + Math.sin(h.ang) * 8), P(1.6), 0, TAU); x.fill(); }
  for (const sh of QU.shots) { x.fillStyle = sh.own ? (sh.q ? `hsl(${(QU.t * 600) % 360},100%,70%)` : '#ffe07a') : '#ff6a4a'; x.fillRect(X(sh.x) - 1, Y(sh.y) - 1, Math.max(2, P(1.2)), Math.max(2, P(1.2))); }
  for (const p of QU.parts) { x.fillStyle = p.c; x.globalAlpha = clamp(1 - p.t / p.life, 0, 1); x.fillRect(X(p.x), Y(p.y), Math.max(1, P(.8)), Math.max(1, P(.8))); } x.globalAlpha = 1;
  // тёплый закатный свет и виньетка
  x.fillStyle = `rgba(255,140,60,${(.06 + beat * .04).toFixed(3)})`; x.fillRect(0, 0, W, H);
  const vg = x.createRadialGradient(W / 2, H / 2, H * .3, W / 2, H / 2, W * .7); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(20,8,0,.6)'); x.fillStyle = vg; x.fillRect(0, 0, W, H);
  if (QU.hurt > 0) { x.fillStyle = `rgba(200,20,20,${(QU.hurt * .25).toFixed(2)})`; x.fillRect(0, 0, W, H); }
  // интерфейс в стиле янтарного терминала
  const fs = Math.max(6, P(5)), amber = '#ffb03a';
  x.fillStyle = 'rgba(20,10,0,.6)'; x.fillRect(0, H - fs * 1.8, W, fs * 1.8);
  gTxt(x, 'HP ' + Math.round(h.hp) + '   LVL ' + QU.lvl + '   XP ' + QU.xp + '/' + QU.lvl * 100 + '   ◉ ' + QU.caps, P(3), H - fs * 1.5, fs * .85, amber);
  gTxt(x, L.qn + ': ' + QU.n, W - P(3), H - fs * 1.5, fs * .85, amber, 'right');
  if (QU.st === 'hunt') gTxt(x, '☠ ' + QU.kills + '/3', W - P(3), P(2), fs, amber, 'right');
  QU.pops.forEach((q, i) => { x.globalAlpha = clamp(2.2 - q.t, 0, 1); gTxt(x, q.txt, W / 2, H * .22 + i * fs * 1.2, fs, q.col, 'center'); x.globalAlpha = 1; });
  // окно диалога
  if (QU.dlg) { const d = QU.dlg, bx = P(8), by = H * .5, bw = W - P(16), bh = H * .46 - fs * 1.8;
    x.fillStyle = 'rgba(16,10,4,.92)'; x.fillRect(bx, by, bw, bh); x.strokeStyle = amber; x.lineWidth = Math.max(1, P(.5)); x.strokeRect(bx + .5, by + .5, bw - 1, bh - 1);
    gTxt(x, L.npc, bx + P(3), by + P(2), fs * .8, '#ffd24a');
    const full = d.lines.join(' '), shown = full.slice(0, Math.floor(d.t * 45)); x.font = `bold ${fs * .82}px Consolas,'Courier New',monospace`;
    const words = shown.split(' '), lines = []; let cur = ''; for (const w of words) { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width > bw - P(8)) { lines.push(cur); cur = w; } else cur = t; } lines.push(cur);
    lines.slice(0, 4).forEach((l, i) => gTxt(x, l, bx + P(3), by + P(3) + fs * (1.2 + i * 1.05), fs * .82, amber));
    if (shown.length >= full.length) d.opts.forEach((o, i) => { const sel = !QU.play && d.t > 2.2 && i === 0, yy = by + bh - fs * (3.4 - i * 1.05);
      gTxt(x, (i + 1) + '. ' + o, bx + P(5), yy, fs * .8, sel || (QU.play && Math.floor(QU.t * 3) % 2 && i === 0) ? '#ffffff' : '#ffd88a'); });
  }
  if (!QU.play && W > 200 && Math.floor(QU.t * 1.6) % 2 && !QU.dlg) gTxt(x, trR('Клик или Enter — играть'), W / 2, P(3), fs * .9, '#ffd24a', 'center');
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  return B.c;
}

/* ---- шутер: оружие как в современных военных шутерах (своя рисовка, без логотипов) ----
   P — пистолет, L — штурмовая винтовка, S — помповый дробовик, D — снайперская винтовка, R — гранатомёт.
   Магазины, перезарядка (R; нажми R ещё раз точно в долю — мгновенная «идеальная» перезарядка, мимо доли — заклинило), гильзы, трассеры. */
const fpHas = w => FP.p.clip[w] > 0 || FP.p.ammo[w] > 0;
function fpLoad(w, one) { const P = FP.p, W = FPW[w], need = one ? Math.min(1, W.mag - P.clip[w]) : W.mag - P.clip[w], got = P.ammo[w] === Infinity ? need : Math.min(need, P.ammo[w]); P.clip[w] += got; if (P.ammo[w] !== Infinity) P.ammo[w] -= got; }
function fpReload() { const P = FP.p, W = FPW[P.w]; if (P.rl > 0 || P.clip[P.w] >= W.mag || !(P.ammo[P.w] > 0)) return false; P.rl = P.rlT = W.rl; P.rlW = P.w; P.rlTry = 0; return true; }
function fpSwitch(w) { const P = FP.p; if (P.w === w || !fpHas(w)) return; P.w = w; P.rl = 0; P.sw = 1; if (!P.clip[w]) fpReload(); }
function fpActiveReload(auto) { const P = FP.p; if (!(P.rl > 0) || P.rlTry) return; P.rlTry = 1;
  if (auto || rbHit()) { fpLoad(P.w); P.rl = 0; fpPop('PERFECT RELOAD', '#9dffb0'); fpCombo(1); } else { P.rl += .5; P.rlT += .5; fpPop('JAMMED', '#ff6a4a'); } }
function fpGunStep(dt) {
  const P = FP.p;
  P.sw = Math.max(0, (P.sw || 0) - dt * 3.5); P.pump = Math.max(0, (P.pump || 0) - dt * 2.6); P.slide = Math.max(0, (P.slide || 0) - dt * 10); P.bolt = Math.max(0, (P.bolt || 0) - dt * 1.5);
  if (P.rl > 0) { if (P.rlW !== P.w) P.rl = 0; else { P.rl -= dt; if (P.rl <= 0) { P.rl = 0;
    if (P.w === 'S') { fpLoad('S', true); if (P.clip.S < FPW.S.mag && P.ammo.S > 0) { P.rl = P.rlT = FPW.S.rl; P.rlTry = 1; } } else fpLoad(P.w); } } }
  for (let i = FP.cas.length - 1; i >= 0; i--) { const c = FP.cas[i]; c.t += dt; c.vy += 520 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.r += c.vr * dt; if (c.t > .8) FP.cas.splice(i, 1); }
  for (let i = FP.tr.length - 1; i >= 0; i--) { FP.tr[i].t += dt; if (FP.tr[i].t > .07) FP.tr.splice(i, 1); }
}
// оружие в руках — псевдо-3D: детали — коробки вдоль оси ствола, у дула меньше (перспектива). Видно верх, левый бок и торец.
const FPVM = {
  P: { N: [16, 26], F: [-4, -16], s1: .62, mz: 4.8, th: 2.6, hands: 'two' },
  L: { N: [40, 26], F: [-6, -16], s1: .42, mz: 3.4, th: 2.7, lh: .66 },
  S: { N: [40, 28], F: [-5, -16], s1: .42, mz: 4.6, th: 2.7, lh: .69 },
  D: { N: [44, 26], F: [-9, -19], s1: .38, mz: 2.6, th: 2.6, lh: .6 },
  R: { N: [50, 12], F: [-3, -17], s1: .5, mz: 5, th: 2.4, lh: .42 }
};
// [u0, u1, a0, a1, b0, b1, цвет, опции]: u — вдоль ствола (0 приклад, 1 дуло), a — вбок (минус = левый, видимый), b — вверх
const FPPARTS = {
  L: [[.33, .43, -2.4, 2.4, -17, -4, '#3a3d33', { sl: .9, mv: 'mag' }], [.2, .27, -2.2, 2.2, -15, -4, '#26292c', { sl: .5 }], [0, .2, -3, 3, -5, 3, '#2b2e31'], [.04, .16, -3.2, 3.2, 3, 5, '#222528'],
    [.18, .47, -3, 3, -4, 3, '#34383c'], [.62, .68, -1.6, 1.6, -11, -2, '#2a2c2e', { sl: .3 }], [.46, .8, -3.8, 3.8, -2, 7, '#5b5a45', { vent: 1 }], [.18, .56, -3.2, 3.2, 3, 7.5, '#41464b', { port: 1 }],
    [.2, .8, -2, 2, 7.5, 8.6, '#25282b', { rail: 1 }], [.8, .97, -1.2, 1.2, 2.2, 4.6, '#1b1d1f'], [.76, .79, -.7, .7, 8.6, 12, '#25282b'], [.95, 1, -1.9, 1.9, 1.4, 5.4, '#141516', { brake: 1 }],
    [.36, .47, -2.8, 2.8, 8.6, 14.5, '#1f2225', { glass: 'dot' }]],
  S: [[.22, .29, -2.2, 2.2, -13, -3, '#5c3a22', { sl: .45 }], [0, .24, -3, 3, -6, 3, '#6b4429', { wood: 1 }], [.22, .5, -3, 3, -3, 6, '#2a2c2f', { port: 1 }], [.5, .95, -1.8, 1.8, -1, 2.8, '#1d1f21'],
    [.5, 1, -1.9, 1.9, 3, 6.4, '#26282b'], [.97, 1, -.5, .5, 6.4, 7.6, '#d8cfa0'], [.58, .8, -3.2, 3.2, -2.4, 3.6, '#5c3a22', { mv: 'pump', groove: 1 }],
    [.26, .3, -3.6, -3, .2, 4.4, '#a8201c'], [.31, .35, -3.6, -3, .2, 4.4, '#a8201c'], [.36, .4, -3.6, -3, .2, 4.4, '#a8201c']],
  P: [[0, .35, -2.4, 2.4, -16, 0, '#1e1f22', { sl: .25, grip: 1 }], [0, .95, -2.2, 2.2, -1, 2.6, '#26282b'], [.02, 1, -2.6, 2.6, 2.6, 7.4, '#34373b', { mv: 'slide', serr: 1 }],
    [.04, .1, -2, 2, 7.4, 9, '#151618'], [.9, .95, -.6, .6, 7.4, 9, '#151618']],
  D: [[.36, .42, -2.2, 2.2, -9, -3, '#202122', { mv: 'mag' }], [.24, .3, -2.2, 2.2, -13, -3, '#3e4430', { sl: .45 }], [0, .26, -3, 3, -7, 4, '#4a5038'], [.05, .2, -3.2, 3.2, 4, 6.5, '#3e4430'],
    [.26, .5, -3, 3, -3, 5, '#2a2c2f'], [.5, .72, -3.2, 3.2, -3, 4, '#4a5038'], [.7, 1, -1, 1, 1.6, 3.6, '#1b1d1f'], [.88, 1, -1.7, 1.7, 1, 4.2, '#202224'],
    [.3, .33, -1.5, 1.5, 5, 8.5, '#151618'], [.52, .55, -1.5, 1.5, 5, 8.5, '#151618'], [.56, .64, -3.4, 3.4, 7.4, 14.4, '#18191b'], [.29, .58, -2.2, 2.2, 8.5, 13, '#1e2022'],
    [.25, .31, -3, 3, 7.6, 13.9, '#18191b', { glass: 'scope' }], [.33, .36, -7, -3, 2, 4, '#1a1b1d', { mv: 'bolt' }], [.33, .37, -8.6, -6.6, 1.4, 4.6, '#111', { mv: 'bolt' }]],
  R: [[.25, .32, -2, 2, -12, -1, '#2a2c22', { sl: .3 }], [.38, .44, -2, 2, -10, -1, '#2a2c22', { sl: .2 }], [0, 1, -6, 6, -1, 11, '#4b5a2a', { tube: 1 }], [.15, .18, -6.3, 6.3, -1.3, 11.3, '#384420'],
    [.75, .78, -6.3, 6.3, -1.3, 11.3, '#384420'], [.6, .63, -6.1, 6.1, -1.1, 11.1, '#c8a030'], [.4, .52, -9, -6, 6, 10, '#22261a', { glass: 'irs' }]]
};
const fpShade = (c, f) => { const n = parseInt(c.slice(1), 16), r = clamp(((n >> 16) & 255) * f | 0, 0, 255), g = clamp(((n >> 8) & 255) * f | 0, 0, 255), b = clamp((n & 255) * f | 0, 0, 255); return `rgb(${r},${g},${b})`; };
function fpHand(x, pts, k, glove) { // рукав с камуфляжем + перчатка
  const [a, b, c, d] = pts; x.fillStyle = '#4d5340'; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.lineTo(c[0], c[1]); x.lineTo(d[0], d[1]); x.closePath(); x.fill();
  x.save(); x.clip(); x.fillStyle = '#3a3f2f'; for (let i = 0; i < 7; i++) { const t = i / 7, px = a[0] + (c[0] - a[0]) * t + Math.sin(i * 7.3) * 6 * k, py = a[1] + (c[1] - a[1]) * t + Math.cos(i * 5.1) * 5 * k; x.beginPath(); x.ellipse(px, py, 8 * k, 4.4 * k, i, 0, TAU); x.fill(); }
  x.fillStyle = '#6a6b4e'; for (let i = 0; i < 5; i++) { const t = (i + .5) / 5, px = a[0] + (c[0] - a[0]) * t + Math.cos(i * 3.1) * 5 * k, py = a[1] + (c[1] - a[1]) * t; x.beginPath(); x.ellipse(px, py, 5 * k, 2.8 * k, -i, 0, TAU); x.fill(); } x.restore();
  // перчатка: кулак с костяшками
  const gx = glove[0], gy = glove[1], r = glove[2] * k * 2; x.fillStyle = '#2b2a25'; x.beginPath(); x.ellipse(gx, gy, r * 1.25, r, glove[3] || 0, 0, TAU); x.fill();
  x.fillStyle = '#3d3b33'; for (let i = 0; i < 4; i++) { x.beginPath(); x.ellipse(gx - r * .7 + i * r * .48, gy - r * .45, r * .26, r * .2, 0, 0, TAU); x.fill(); }
  x.fillStyle = '#5a5546'; x.fillRect(gx - r * .9, gy + r * .25, r * 1.8, k * .6);
}
function fpGun(x, W, H, k) {
  const P = FP.p, w = P.w, V = FPVM[w], parts = FPPARTS[w], Wd = FPW[w];
  const mv = Math.min(1, P.spd / 2), bx = Math.sin(P.bob) * 1.6 * k * mv, by = (1 - Math.cos(P.bob * 2)) * .7 * k * mv;
  const prog = P.rl > 0 ? 1 - P.rl / P.rlT : 0, dip = P.rl > 0 ? Math.sin(prog * Math.PI) * (w === 'S' ? .35 : 1) : 0, rec = P.rec || 0;
  const beat = Math.pow(1 - RB.ph, 2), hue = A.playing ? A.hue : 190;
  const N = V.N, F = V.F, ax = Math.round(W * .64 + bx), ay = Math.round(H - 9 * k + by + dip * 16 * k + (P.sw || 0) * 46 * k + (FP.qte ? 40 * k : 0));
  const dx = F[0] - N[0], dy = F[1] - N[1], dl = Math.hypot(dx, dy), back = rec * (w === 'D' ? 7 : 5);
  x.save(); x.translate(ax - dx / dl * back * k, ay - dy / dl * back * k); x.rotate(dip * .32 - rec * .06); x.scale(k, k);
  const pt = (u, a, b, sl) => { if (sl) u += sl * (6 - b) / 40; const s = (1 + (V.s1 - 1) * u) * V.th; return [N[0] + dx * u + (a * .97 - b * .12) * s, N[1] + dy * u + (a * .16 - b) * s]; };
  const poly = (ps, c) => { x.fillStyle = c; x.beginPath(); x.moveTo(ps[0][0], ps[0][1]); for (let i = 1; i < ps.length; i++) x.lineTo(ps[i][0], ps[i][1]); x.closePath(); x.fill(); };
  const off = o => { if (!o || !o.mv) return [0, 0];
    if (o.mv === 'pump') return [-Math.sin((1 - P.pump) * Math.PI) * (P.pump > 0 ? .08 : 0), 0];
    if (o.mv === 'slide') return [-P.slide * .14, 0];
    if (o.mv === 'bolt') return [-Math.sin((1 - P.bolt) * Math.PI) * (P.bolt > 0 ? .1 : 0), 0];
    if (o.mv === 'mag' && P.rl > 0 && w !== 'S') return [0, -Math.min(1, prog < .5 ? prog / .35 : (1 - prog) / .35) * 34];
    return [0, 0]; };
  const lh = (V.lh || .5);
  // правая рука снизу справа к рукояти
  if (w !== 'P') { const g = pt(w === 'R' ? .28 : .24, 0, -10); fpHand(x, [[N[0] + 30, N[1] + 40], [N[0] + 80, N[1] + 26], [g[0] + 14, g[1] + 2], [g[0] - 6, g[1] + 10]], 1, [g[0] + 1, g[1] + 1, 4.4, -.4]); }
  for (const pr of parts) {
    let [u0, u1, a0, a1, b0, b1, c, o] = pr; o = o || {}; const [du, db] = off(o); u0 += du; u1 += du; b0 += db; b1 += db; const sl = o.sl || 0;
    if (o.mv === 'mag' && db < -30) continue;
    if (o.mv === 'bolt' && P.rl > 0 && w === 'D') { u0 += .02; u1 += .02; }
    const L = [pt(u0, a0, b0, sl), pt(u1, a0, b0, sl), pt(u1, a0, b1, sl), pt(u0, a0, b1, sl)], Tp = [pt(u0, a0, b1, sl), pt(u1, a0, b1, sl), pt(u1, a1, b1, sl), pt(u0, a1, b1, sl)], Bk = [pt(u0, a0, b0, sl), pt(u0, a1, b0, sl), pt(u0, a1, b1, sl), pt(u0, a0, b1, sl)];
    poly(L, fpShade(c, 1.05)); poly(Tp, fpShade(c, 1.5)); poly(Bk, fpShade(c, .72));
    x.strokeStyle = fpShade(c, 2.1); x.lineWidth = .8; x.beginPath(); x.moveTo(Tp[0][0], Tp[0][1]); x.lineTo(Tp[1][0], Tp[1][1]); x.stroke(); // блик по ребру
    if (beat > .25) { x.strokeStyle = `hsla(${hue},100%,70%,${((beat - .25) * .6).toFixed(2)})`; x.lineWidth = .7; x.beginPath(); x.moveTo(Tp[3][0], Tp[3][1]); x.lineTo(Tp[2][0], Tp[2][1]); x.stroke(); } // кромка вспыхивает в долю
    if (o.rail) { x.fillStyle = '#121416'; for (let u = u0 + .015; u < u1; u += .025) { const p0 = pt(u, a0, b1), p1 = pt(u, a1, b1); x.fillRect(Math.min(p0[0], p1[0]), Math.min(p0[1], p1[1]) - .3, Math.abs(p1[0] - p0[0]) + .6, .6); } }
    if (o.vent) { x.fillStyle = fpShade(c, .45); for (let u = u0 + .04; u < u1 - .03; u += .06) { const p0 = pt(u, a0, b0 + 2), p1 = pt(u + .03, a0, b0 + 2), p2 = pt(u + .03, a0, b1 - 2), p3 = pt(u, a0, b1 - 2); poly([p0, p1, p2, p3], fpShade(c, .45)); } }
    if (o.groove) { x.strokeStyle = fpShade(c, .5); x.lineWidth = .6; for (let u = u0 + .02; u < u1; u += .025) { const p0 = pt(u, a0, b0 + .5), p1 = pt(u, a0, b1 - .5); x.beginPath(); x.moveTo(p0[0], p0[1]); x.lineTo(p1[0], p1[1]); x.stroke(); } }
    if (o.serr) { x.strokeStyle = '#1a1b1d'; x.lineWidth = .5; for (let u = u0 + .03; u < u0 + .2; u += .03) { const p0 = pt(u, a0, b0 + .6), p1 = pt(u, a0, b1 - .6); x.beginPath(); x.moveTo(p0[0], p0[1]); x.lineTo(p1[0], p1[1]); x.stroke(); } }
    if (o.wood) { x.strokeStyle = 'rgba(40,20,8,.45)'; x.lineWidth = .5; for (let i = 1; i < 4; i++) { const p0 = pt(u0, a0, b0 + i * 2.2), p1 = pt(u1, a0, b0 + i * 2.2 + .6); x.beginPath(); x.moveTo(p0[0], p0[1]); x.lineTo(p1[0], p1[1]); x.stroke(); } }
    if (o.brake) { x.fillStyle = '#050505'; for (const bb of [2.4, 3.6]) { const p = pt(u0 + .02, a0, bb); x.fillRect(p[0] - .5, p[1] - .4, 1.4, .8); } }
    if (o.tube) { const c0 = pt(u0, 0, (b0 + b1) / 2), r = (a1 - a0) * .42; x.fillStyle = '#0c0d08'; x.beginPath(); x.ellipse(c0[0], c0[1], r, r * .95, 0, 0, TAU); x.fill(); x.strokeStyle = '#6a7a3a'; x.lineWidth = 1.2; x.stroke(); }
    if (o.glass) { const c0 = pt(u0, (a0 + a1) / 2, (b0 + b1) / 2), r = (b1 - b0) * .36;
      x.fillStyle = o.glass === 'dot' ? `hsla(${hue},60%,40%,.55)` : '#0a0c14'; x.beginPath(); x.ellipse(c0[0], c0[1], r * 1.05, r, 0, 0, TAU); x.fill();
      x.fillStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.ellipse(c0[0] - r * .35, c0[1] - r * .35, r * .35, r * .18, -.6, 0, TAU); x.fill();
      if (o.glass === 'dot') { x.fillStyle = `rgba(255,40,40,${(.7 + beat * .3).toFixed(2)})`; x.beginPath(); x.arc(c0[0] + r * .1, c0[1], .7 + beat * .5, 0, TAU); x.fill(); }
      if (o.glass === 'scope') { x.strokeStyle = 'rgba(160,200,255,.6)'; x.lineWidth = .4; x.beginPath(); x.moveTo(c0[0] - r * .8, c0[1]); x.lineTo(c0[0] + r * .8, c0[1]); x.moveTo(c0[0], c0[1] - r * .8); x.lineTo(c0[0], c0[1] + r * .8); x.stroke(); }
      if (o.glass === 'irs') { x.fillStyle = `hsl(${hue},100%,${55 + beat * 25}%)`; x.fillRect(c0[0] - .8, c0[1] - .8, 1.6, 1.6); } }
    if (o.port && P.mz > .5) { const p = pt((u0 + u1) / 2, a1, b1 - 1); x.fillStyle = 'rgba(255,200,120,.6)'; x.fillRect(p[0], p[1] - 1, 2, 1.2); }
  }
  // гранатомёт: заряд торчит спереди, пока заряжен
  if (w === 'R' && P.clip.R > 0 && !(P.rl > 0)) { const b = pt(1, 0, 5), t = pt(1.16, 0, 5), r = 3.4 * V.s1 * V.th;
    x.fillStyle = '#5a6a3a'; x.beginPath(); x.moveTo(b[0] - r, b[1] - r * .3); x.lineTo(t[0], t[1]); x.lineTo(b[0] + r, b[1] + r * .3); x.closePath(); x.fill(); x.fillStyle = '#3a4426'; x.fillRect(b[0] - r, b[1] - .6, r * 2, 1.2); }
  // левая рука: на цевье/помпе; у пистолета — обе руки на рукояти
  if (w === 'P') { const g = pt(.12, 0, -8); fpHand(x, [[g[0] + 30, g[1] + 50], [g[0] + 66, g[1] + 34], [g[0] + 10, g[1] + 2], [g[0] - 4, g[1] + 10]], 1, [g[0] + 1, g[1], 4.6, -.3]);
    fpHand(x, [[g[0] - 56, g[1] + 46], [g[0] - 30, g[1] + 56], [g[0] - 1, g[1] + 10], [g[0] - 11, g[1] + 2]], 1, [g[0] - 5, g[1] + 3, 4.2, .4]); }
  else { const pu = w === 'S' ? -Math.sin((1 - P.pump) * Math.PI) * (P.pump > 0 ? .08 : 0) : 0, g = pt(lh + pu, -2.5, w === 'R' ? -6 : -1.5);
    fpHand(x, [[g[0] - 50, g[1] + 70], [g[0] - 18, g[1] + 76], [g[0] + 7, g[1] + 5], [g[0] - 9, g[1] - 3]], 1, [g[0] - 1, g[1], 4, .5]); }
  // вспышка у дула: звезда со случайным поворотом
  if (P.mz > 0) { const m = pt(1.03, 0, w === 'P' ? 5 : w === 'R' ? 5 : 3.4), r = V.mz * (1 + P.mz) * (w === 'D' ? 2.2 : w === 'S' ? 1.8 : 1.3) * 1.6;
    x.save(); x.globalCompositeOperation = 'lighter'; const g = x.createRadialGradient(m[0], m[1], 0, m[0], m[1], r * 1.6); g.addColorStop(0, 'rgba(255,255,230,.95)'); g.addColorStop(.35, 'rgba(255,190,90,.75)'); g.addColorStop(1, 'rgba(255,100,20,0)');
    x.fillStyle = g; x.beginPath(); const sp = w === 'S' ? 9 : 6; for (let i = 0; i < sp * 2; i++) { const a = (P.mzR || 0) + i * Math.PI / sp, rr = i % 2 ? r * .45 : r * (1.2 + ((i * 7) % 3) * .2); x.lineTo(m[0] + Math.cos(a) * rr, m[1] + Math.sin(a) * rr * .8); } x.closePath(); x.fill(); x.restore(); }
  x.restore();
  // гильзы и трассеры (в экранных координатах)
  for (const c of FP.cas) { const a = 1 - c.t / .8; x.save(); x.translate(ax + 12 * k + c.x * k * .25, ay - 30 * k + c.y * k * .25); x.rotate(c.r); x.globalAlpha = clamp(a * 2, 0, 1);
    x.fillStyle = c.w === 'S' ? '#b52a22' : '#d9b04a'; const L = c.w === 'S' ? 3 : c.w === 'D' ? 3.2 : 2; x.fillRect(-L * k / 2, -.5 * k, L * k, k); if (c.w === 'S') { x.fillStyle = '#d9b04a'; x.fillRect(L * k / 2 - .8 * k, -.5 * k, .8 * k, k); } x.restore(); }
  for (const t of FP.tr) { const a = 1 - t.t / .07, m = [ax + (F[0] - back) * k, ay + F[1] * k]; const g = x.createLinearGradient(m[0], m[1], W / 2, H / 2); g.addColorStop(0, `rgba(255,220,140,${(a * .9).toFixed(2)})`); g.addColorStop(1, 'rgba(255,220,140,0)');
    x.strokeStyle = g; x.lineWidth = k; x.beginPath(); x.moveTo(m[0], m[1]); x.lineTo(W / 2 + t.ox * k, H / 2 + t.oy * k); x.stroke(); }
}
function fpAmmoHud(x, W, H, k, fs) {
  const P = FP.p, c = P.clip[P.w], am = P.ammo[P.w];
  rgText(x, FPW[P.w].name, W - 3 * k, H - fs * 2.3 - 3 * k, fs * .8, '#cfd6c0', 'right');
  rgText(x, c + ' / ' + (am === Infinity ? '∞' : am), W - 3 * k, H - fs - 3 * k, fs, c ? '#ffd24a' : '#ff4a5a', 'right');
  const mag = FPW[P.w].mag, n = Math.min(mag, 30), cell = Math.min(3 * k, 34 * k / n), bw = Math.max(1, cell * .6); // патроны в магазине столбиками
  for (let i = 0; i < n; i++) { x.fillStyle = i < c * n / mag ? (P.w === 'S' ? '#c03020' : '#e0b84a') : 'rgba(255,255,255,.15)'; x.fillRect(W - 3 * k - (i + 1) * cell, H - fs * 2.9 - 6 * k, bw, 4 * k); }
  if (P.rl > 0) { const pr = 1 - P.rl / P.rlT, bw2 = 40 * k, bx = W / 2 - bw2 / 2, by2 = H / 2 + 12 * k, near = rbErr() < 70;
    x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect(bx - k, by2 - k, bw2 + 2 * k, 4 * k); x.fillStyle = '#cfd6c0'; x.fillRect(bx, by2, bw2 * pr, 2 * k);
    if (!P.rlTry) { x.fillStyle = near ? '#9dffb0' : 'rgba(157,255,176,.35)'; x.fillRect(bx + bw2 * pr - k, by2 - 2 * k, 2 * k, 6 * k); }
    rgText(x, P.rlTry ? 'RELOAD' : 'RELOAD · R', W / 2, by2 + 4 * k, fs * .7, near && !P.rlTry ? '#9dffb0' : '#cfd6c0', 'center'); }
}
/* ---- детальные враги шутера: рисуем векторно в маленький холст и берём пиксели (свет и туман — как у старых спрайтов) ---- */
function fpMkSpr(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h);
  const d = x.getImageData(0, 0, w, h), u = new Uint32Array(d.data.buffer), px = new Uint32Array(w * h);
  for (let i = 0; i < w * h; i++) px[i] = (u[i] >>> 24) > 110 ? (u[i] | 0xff000000) : 0; return { w, h, px }; }
const fR = (x, c, a, b, w, h) => { x.fillStyle = c; x.fillRect(a, b, w, h); };
const fE = (x, c, a, b, rx, ry) => { x.fillStyle = c; x.beginPath(); x.ellipse(a, b, rx, ry, 0, 0, TAU); x.fill(); };
const fL = (x, c, w, ...p) => { x.strokeStyle = c; x.lineWidth = w; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.stroke(); };
function fpSoldier(x, fr, pal) { // боец в шлеме с ПНВ, противогазе, бронежилете, с автоматом; fr: 0/1 шаг, 2 выстрел
  const st = fr === 1 ? 1 : fr === 0 ? -1 : 0;
  // ноги: штаны, наколенники, ботинки
  fL(x, pal.pants, 4.2, 10, 25, 10 - st * 1.5, 31, 9.5 - st * 2, 37); fL(x, pal.pants, 4.2, 15, 25, 15 + st * 1.5, 31, 15.5 + st * 2, 37);
  fR(x, '#2e3238', 8 - st * 1.6, 29.5, 4, 2.4); fR(x, '#2e3238', 13.5 + st * 1.6, 29.5, 4, 2.4);
  fR(x, '#18191b', 7 - st * 2, 36.5, 5.2, 3.5); fR(x, '#18191b', 13.3 + st * 2, 36.5, 5.2, 3.5);
  // корпус, разгрузка, подсумки
  fR(x, pal.shirt, 6.5, 12, 12, 13); fR(x, pal.vest, 7.2, 13, 10.6, 11.5); fR(x, '#2a2d26', 7, 23.5, 11, 2.2);
  for (let i = 0; i < 3; i++) { fR(x, pal.pouch, 7.8 + i * 3.4, 19, 2.8, 4); fR(x, pal.vest, 8.1 + i * 3.4, 19.3, 2.2, .7); }
  fR(x, '#5f6656', 9.5, 14.5, 6, 1); fR(x, pal.patch, 13.8, 15.8, 2.6, 1.8);
  // руки и автомат
  if (fr === 2) { fL(x, pal.shirt, 3.4, 7, 14, 6, 19, 10, 19.5); fL(x, pal.shirt, 3.4, 18, 14, 18.5, 19, 14.5, 19.5);
    fR(x, '#1c1d1f', 9, 16.5, 7, 5.5); fE(x, '#0a0a0a', 12.5, 19, 1.6, 1.6); fE(x, '#222', 12.5, 15.5, 2.2, 1.6);
    fE(x, '#ffb02e', 12.5, 19, 4.2, 3.6); fE(x, '#fff3a0', 12.5, 19, 2.2, 1.9); }
  else { fL(x, pal.shirt, 3.4, 7, 14, 5.5, 19.5, 8.5, 22); fL(x, pal.shirt, 3.4, 18, 14, 19.5, 18, 17, 16.5);
    fL(x, '#1c1d1f', 2.6, 4, 23.5, 21, 15); fL(x, '#2d3033', 1.6, 9, 22.5, 9.5, 26); fL(x, '#111', 1, 20, 15.4, 23, 13.8); fE(x, '#222', 8.5, 22, 1.4, 1.4); fE(x, '#222', 17, 16.5, 1.4, 1.4); }
  // голова: шлем, ПНВ, очки-«глаза», противогаз с фильтром
  fR(x, pal.bala, 10.5, 10, 4, 3); // шея
  fE(x, pal.bala, 12.5, 8.6, 3.6, 3.6); fR(x, pal.skin, 10, 7.6, 5, 2.2); // голова в балаклаве, полоска лица
  fE(x, pal.helm, 12.5, 6.2, 4.6, 3.4); fR(x, pal.helm, 7.9, 6.2, 9.2, 1.8); fR(x, fpShadeHex(pal.helm, .7), 7.9, 7.6, 9.2, .7); fE(x, fpShadeHex(pal.helm, 1.25), 11.2, 4.4, 2, 1); // каска на голове
  fL(x, '#1a1b1c', .6, 8.6, 7.8, 9.4, 11.2); fL(x, '#1a1b1c', .6, 16.4, 7.8, 15.6, 11.2); // ремешок
  fR(x, '#18191b', 11.4, 2.7, 2.2, 1.8); fR(x, '#111', 9.4, 7.6, 6.2, 1.6); fE(x, pal.eye, 11, 8.4, 1, .7); fE(x, pal.eye, 14, 8.4, 1, .7); // ПНВ-крепление, очки
  fE(x, '#3a3b3d', 12.5, 11, 1.6, 1.2); fR(x, '#1a1b1c', 11.9, 10.8, 1.2, .7); // фильтр маски
}
const fpShadeHex = (c, f) => { const n = parseInt(c.slice(1), 16), h = v => clamp(v * f | 0, 0, 255).toString(16).padStart(2, '0'); return '#' + h((n >> 16) & 255) + h((n >> 8) & 255) + h(n & 255); };
// расцветки спецназа: городской, пустыня, лес, чёрный, арктика, красная команда
const FPKITS = [
  { pants: '#59606b', shirt: '#5b6270', vest: '#3c4234', pouch: '#4a5140', helm: '#3a4030', eye: '#ff3b3b', patch: '#8a2a2a', bala: '#2a2b2d', skin: '#c89a7a' },
  { pants: '#a89270', shirt: '#b8a27e', vest: '#8a7656', pouch: '#9c8862', helm: '#a08a64', eye: '#ffb02e', patch: '#3a5a8a', bala: '#6a5a44', skin: '#d0a888' },
  { pants: '#4a5a3a', shirt: '#56663e', vest: '#3a4a2c', pouch: '#46563a', helm: '#3e4e30', eye: '#7dff6a', patch: '#c8a030', bala: '#2c3424', skin: '#b08868' },
  { pants: '#22242a', shirt: '#2c2e36', vest: '#18191e', pouch: '#26282e', helm: '#1c1d22', eye: '#ff2a4a', patch: '#c8c8d0', bala: '#141418', skin: '#9a7a62' },
  { pants: '#c8ccd4', shirt: '#d8dce2', vest: '#a8aeb8', pouch: '#b8bec8', helm: '#e2e6ec', eye: '#4ad8ff', patch: '#3a7ad8', bala: '#9aa0aa', skin: '#e0b8a0' },
  { pants: '#4a2a2a', shirt: '#6a2e2e', vest: '#3a1c1c', pouch: '#5a2828', helm: '#7a2a2a', eye: '#ffe75f', patch: '#ffd24a', bala: '#2a1414', skin: '#c09070' }
];
function fpSprGen() {
  const S = {};
  FPKITS.forEach((T, v) => { for (let f = 0; f < 3; f++) S['trooper' + (v || '') + (f === 2 ? 'F' : f)] = fpMkSpr(25, 40, x => fpSoldier(x, f, T)); });
  // тяжёлый: бронекостюм сапёра, шлем со щелью, пулемёт с вращающимися стволами
  for (let f = 0; f < 3; f++) S['brute' + (f === 2 ? 'F' : f)] = fpMkSpr(32, 40, x => { const st = f === 1 ? 1 : f === 0 ? -1 : 0;
    fR(x, '#3a4236', 8 - st, 26, 6.5, 10); fR(x, '#3a4236', 17.5 + st, 26, 6.5, 10); fR(x, '#151618', 7.5 - st, 35.5, 7.5, 4.5); fR(x, '#151618', 17 + st, 35.5, 7.5, 4.5);
    fR(x, '#2e3529', 8.5 - st, 29, 5.5, 3); fR(x, '#2e3529', 18 + st, 29, 5.5, 3);
    fE(x, '#4a5444', 16, 18, 11, 10); fR(x, '#56614e', 8, 12, 16, 14); for (let i = 0; i < 3; i++) fR(x, '#2d3329', 8, 15 + i * 4, 16, .9); fR(x, '#c8a030', 9, 24.5, 14, 1.2);
    fE(x, '#4a5444', 5, 14, 4.5, 4.2); fE(x, '#4a5444', 27, 14, 4.5, 4.2); fR(x, '#3a4236', 2, 16, 5, 9); fR(x, '#3a4236', 25, 16, 5, 9);
    fE(x, '#3d4638', 16, 7, 6.5, 6.2); fR(x, '#262a22', 11.5, 6, 9, 2.2); fR(x, '#ff8a2a', 12.5, 6.6, 7, 1); fE(x, '#2a2f26', 16, 11, 5, 1.6);
    // пулемёт в руках, стволы смотрят на нас
    fR(x, '#1c1d1f', 9, 20, 14, 7); fE(x, '#26282b', 16, 23.5, 4.6, 4.2);
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + f * .5; fE(x, '#050505', 16 + Math.cos(a) * 2.6, 23.5 + Math.sin(a) * 2.4, .8, .8); }
    if (f === 2) { fE(x, '#ffb02e', 16, 23.5, 6.5, 5.6); fE(x, '#fff3a0', 16, 23.5, 3.4, 2.8); } });
  // дрон-квадрокоптер: корпус, лучи, винты, красная камера
  for (let f = 0; f < 2; f++) S['drone' + f] = fpMkSpr(34, 18, x => {
    fL(x, '#2b2f36', 2, 5, 4, 29, 13); fL(x, '#2b2f36', 2, 29, 4, 5, 13);
    for (const [px, py] of [[5, 4], [29, 4], [5, 13], [29, 13]]) { fE(x, '#1c1f24', px, py, 2, 1.4); fL(x, '#b8bec8', 1, px - (f ? 5 : 1), py - (f ? .5 : 1.5), px + (f ? 5 : 1), py + (f ? .5 : 1.5)); }
    fE(x, '#4a4f58', 17, 9, 8, 4.5); fE(x, '#5d636e', 17, 7.6, 6, 2.6); fR(x, '#2b2f36', 11, 12, 12, 2);
    fE(x, '#111', 17, 12.5, 3, 2.6); fE(x, '#ff3b3b', 17, 12.5, 1.8, 1.6); fE(x, '#fff', 16.4, 11.9, .5, .5); fR(x, '#7dff8a', 10.5, 8.5, 1.5, 1); fR(x, '#ff4a4a', 22, 8.5, 1.5, 1); });
  // робот-паук
  for (let f = 0; f < 2; f++) S['crawler' + f] = fpMkSpr(32, 15, x => {
    for (let i = 0; i < 3; i++) { const s = (i + f) % 2 ? 1.5 : -1.5, ox = 9 + i * 7; fL(x, '#2b2f36', 1.6, ox, 8, ox - 5, 3 + s, ox - 7, 14); fL(x, '#2b2f36', 1.6, ox + 1, 8, ox + 6, 3 - s, ox + 8, 14); }
    fE(x, '#3d4250', 16, 8, 8, 4.5); fE(x, '#4f5566', 16, 6.6, 6, 2.6); fR(x, '#c8a030', 10, 9.5, 12, 1);
    for (const [px, py, r] of [[13, 8, 1.3], [16, 7.4, 1.6], [19, 8, 1.3], [14.5, 10, .8], [17.5, 10, .8]]) fE(x, '#ff3b3b', px, py, r, r); });
  // босс: шагающий мех с кабиной, ракетными блоками и пушками
  S.boss = fpMkSpr(52, 60, x => {
    fL(x, '#4a1c22', 6, 18, 38, 14, 48, 16, 58); fL(x, '#4a1c22', 6, 34, 38, 38, 48, 36, 58); fR(x, '#2a1014', 10, 55, 12, 5); fR(x, '#2a1014', 30, 55, 12, 5); fE(x, '#3a1418', 14, 48, 3, 3); fE(x, '#3a1418', 38, 48, 3, 3);
    fR(x, '#3a1418', 15, 34, 22, 6); fR(x, '#6a2a30', 11, 12, 30, 24); fR(x, '#7e343a', 11, 12, 30, 4);
    for (let i = 0; i < 7; i++) fR(x, i % 2 ? '#111' : '#ffd24a', 11 + i * 30 / 7, 32, 30 / 7, 3);
    fR(x, '#1a0f12', 17, 16, 18, 10); fR(x, '#ffd24a', 18.5, 18, 15, 5.5); fR(x, '#fff6c0', 20, 18.6, 5, 1.6); fR(x, '#3a1418', 25.5, 16, 1, 10);
    fR(x, '#5a2228', 0, 8, 12, 12); fR(x, '#5a2228', 40, 8, 12, 12); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { fE(x, '#111', 3 + i * 3.2, 11 + j * 3.2, 1.1, 1.1); fE(x, '#111', 43 + i * 3.2, 11 + j * 3.2, 1.1, 1.1); }
    fR(x, '#3a1418', 3, 20, 7, 14); fR(x, '#3a1418', 42, 20, 7, 14); fE(x, '#1c1d1f', 6.5, 35, 4, 3.6); fE(x, '#1c1d1f', 45.5, 35, 4, 3.6); fE(x, '#050505', 6.5, 35, 2, 2); fE(x, '#050505', 45.5, 35, 2, 2);
    fR(x, '#ff3b3b', 24.5, 8, 3, 4); fR(x, '#3a1418', 22, 4, 8, 4); });
  // мемориал у дороги: каска на винтовке, ботинки, цветы
  S.med = fpMkSpr(20, 14, x => { fR(x, '#e8e8ea', 1, 3, 18, 10); fR(x, '#bfc2c8', 1, 11, 18, 2); fR(x, '#d42a2a', 8.5, 4.2, 3, 7.6); fR(x, '#d42a2a', 6, 6.6, 8, 2.8); fR(x, '#5a5e66', 7, 1, 6, 2.4); fR(x, '#ffffff', 2, 3.6, 16, .8); });
  S.armor = fpMkSpr(18, 20, x => { fR(x, '#2c4a7a', 3, 3, 12, 15); fR(x, '#3a64a8', 4, 4, 10, 12); fR(x, '#1d3358', 1, 4, 3, 7); fR(x, '#1d3358', 14, 4, 3, 7); fR(x, '#0e1a2e', 6.5, 1, 5, 3);
    for (let i = 0; i < 3; i++) fR(x, '#24406c', 5 + i * 3, 12, 2.4, 4); fR(x, '#8ac8ff', 5, 6, 8, 1.2); fR(x, '#c8e6ff', 8, 8, 2, 2); });
  S.memo = fpMkSpr(16, 22, x => { fR(x, '#1c1d1f', 7.3, 4, 1.4, 15); fE(x, '#3a4030', 8, 4.5, 4.2, 3); fR(x, '#3a4030', 3.8, 4.5, 8.4, 1.5); fR(x, '#18191b', 3, 18, 4, 4); fR(x, '#18191b', 9, 18, 4, 4);
    for (const [px, c] of [[2, '#e04a4a'], [5, '#ffd24a'], [11, '#e04a4a'], [14, '#f2f2f2']]) { fL(x, '#3a7a3a', .8, px, 22, px, 19); fE(x, c, px, 18.6, 1.2, 1.2); } });
  return S;
}
/* ---- добивание (QTE): босс повержен — подходишь, начинается сценка: кнопки в долю, потом «долби кнопку» ----
   A — J / Пробел / ЛКМ, B — K / Shift / ПКМ. Кнопка появляется в долю, жать — к следующей доле (раньше тоже можно, в долю — PERFECT). */
const QT = { on: false };
const QTA = ['Space', 'KeyJ', 'Mouse0', 'KeyX', 'ControlLeft'], QTB = ['KeyK', 'ShiftLeft', 'Mouse2', 'KeyC', 'KeyF', 'KeyL'];
function qtStart(g, o) { Object.assign(QT, { on: true, g, o, t: 0, ph: 'in', i: 0, n: o.n || 3, cur: null, bn: RB.n, mash: 0, end: 0, ok: 0, pops: [], shake: 0, flash: 0 }); }
const qtAny = s => s.some(c => GKP.has(c));
function qtPop(t, c) { QT.pops.push({ t, c, a: 0 }); if (QT.pops.length > 3) QT.pops.shift(); }
function qtStep(dt) { // true — идёт сценка
  if (!QT.on) return false;
  const o = QT.o, play = o.play(); QT.t += dt; QT.flash = Math.max(0, QT.flash - dt * 2.5); QT.shake = Math.max(0, QT.shake - dt * 4);
  for (const p of QT.pops) p.a += dt; QT.pops = QT.pops.filter(p => p.a < .8);
  if (QT.bn > RB.n || RB.n - QT.bn > 8) QT.bn = RB.n; let beat = false; while (QT.bn < RB.n) { QT.bn++; beat = true; }
  if (QT.end) { QT.end -= dt; if (QT.end <= 0) { QT.on = false; o.done(); } return true; }
  if (QT.ph === 'in') { if (QT.t > .7 && beat) QT.ph = 'seq'; return true; }
  const hitA = qtAny(QTA), hitB = qtAny(QTB);
  if (QT.ph === 'seq') {
    if (!QT.cur && beat) QT.cur = { k: Math.random() < .5 ? 'A' : 'B', n: RB.n };
    const c = QT.cur; if (!c) return true;
    let press = null; if (play) { if (hitA) press = 'A'; else if (hitB) press = 'B'; } else if (RB.n > c.n) press = Math.random() < .9 ? c.k : (c.k === 'A' ? 'B' : 'A');
    if (press) { const q = play ? rbHit() : 2;
      if (press === c.k) { QT.i++; QT.shake = 1; qtPop(q === 2 ? 'PERFECT' : q ? 'GOOD' : 'OK', q === 2 ? '#ffe75f' : '#9dffb0'); o.hit && o.hit(q); if (QT.i >= QT.n) { QT.ph = 'mash'; QT.mash = .15; QT.mt = 0; } }
      else { qtPop('MISS', '#ff4a5a'); o.miss && o.miss(); }
      QT.cur = null; }
    else if (RB.n > c.n + 2) { qtPop('MISS', '#ff4a5a'); o.miss && o.miss(); QT.cur = null; }
    return true; }
  // долби кнопку: шкала тает, каждое нажатие доливает, в долю — больше
  QT.mt += dt; QT.mash = Math.max(0, QT.mash - dt * .3);
  let n = 0; if (play) { if (hitA) n = 1; } else if (Math.random() < dt * 9) n = 1;
  if (n) { const q = play ? rbHit() : (rbErr() < 60 ? 1 : 0); QT.mash += q ? .11 : .07; QT.shake = .6; o.hit && o.hit(q, true); }
  if (QT.mash >= 1) { QT.end = 1.4; QT.ok = 1; QT.flash = 1; qtPop(o.fin || 'BRUTAL!', '#ff5a2a'); o.fx && o.fx(); }
  return true;
}
function qtDraw(x, W, H) { // поверх кадра игры: «кино»-полосы, подсказки, шкала
  if (!QT.on) return;
  const k = Math.max(1, Math.round(W / 160)), fs = 7 * k, bar = Math.min(1, QT.t * 3) * H * .12;
  x.fillStyle = '#000'; x.fillRect(0, 0, W, bar); x.fillRect(0, H - bar, W, bar);
  if (QT.flash > 0) { x.fillStyle = `rgba(255,250,235,${(QT.flash * .7).toFixed(2)})`; x.fillRect(0, 0, W, H); }
  const sh = QT.shake * 2 * k, ox = rnd(-sh, sh), oy = rnd(-sh, sh);
  if (QT.ph === 'in' || (QT.ph === 'seq' && QT.i === 0 && !QT.cur)) rgText(x, QT.o.title || 'FINISH HIM!', W / 2 + ox, bar + 4 * k, fs * 1.5, '#ff4a3a', 'center');
  // прогресс: точки
  if (QT.ph !== 'in' && !QT.end) for (let i = 0; i < QT.n; i++) { x.fillStyle = i < QT.i ? '#ffe75f' : 'rgba(255,255,255,.3)'; x.fillRect(W / 2 - QT.n * 4 * k + i * 8 * k + 2 * k, H - bar - 6 * k, 4 * k, 3 * k); }
  const cx = W / 2 + ox, cy = H * .56 + oy;
  const key = (c, s, lab) => { const r = 9 * k * s; x.fillStyle = c === 'A' ? 'rgba(40,180,90,.92)' : 'rgba(200,60,60,.92)'; x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fill(); x.lineWidth = 1.5 * k; x.strokeStyle = '#fff'; x.stroke();
    rgText(x, c === 'A' ? 'J' : 'K', cx, cy - fs * .75, fs * 1.5, '#fff', 'center');
    // мышь: какая кнопка
    const mx = cx + r + 5 * k, my = cy - 4 * k; x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect(mx - k, my - k, 7 * k, 10 * k); x.fillStyle = '#ddd'; x.fillRect(mx, my, 5 * k, 8 * k); x.fillStyle = c === 'A' ? '#2fb85a' : '#c83c3c'; x.fillRect(c === 'A' ? mx : mx + 2.5 * k, my, 2.5 * k, 3.5 * k);
    if (lab) rgText(x, lab, cx, cy + r + 2 * k, fs * .8, '#fff', 'center'); };
  if (QT.ph === 'seq' && QT.cur && !QT.end) { const c = QT.cur, left = RB.n > c.n ? 0 : 1 - RB.ph; // кольцо сжимается к доле
    x.lineWidth = 1.5 * k; x.strokeStyle = left < .12 ? '#fff' : 'rgba(255,255,255,.7)'; x.beginPath(); x.arc(cx, cy, 9 * k + left * 22 * k, 0, TAU); x.stroke(); key(c.k, 1); }
  if (QT.ph === 'mash' && !QT.end) { const s = 1 + (QT.shake > .3 ? .12 : 0); key('A', s, 'MASH!');
    const bw = W * .44, bx = W / 2 - bw / 2, by = cy - 22 * k; x.fillStyle = 'rgba(0,0,0,.7)'; x.fillRect(bx - k, by - k, bw + 2 * k, 5 * k); x.fillStyle = `hsl(${(QT.t * 300) % 360},100%,60%)`; x.fillRect(bx, by, bw * Math.min(1, QT.mash), 3 * k); }
  QT.pops.forEach((p, i) => { x.globalAlpha = clamp(1.6 - p.a * 2, 0, 1); rgText(x, p.t, W / 2, H * .3 - p.a * 8 * k + i * fs, fs * (p.t === (QT.o.fin || 'BRUTAL!') ? 2 : 1.1), p.c, 'center'); x.globalAlpha = 1; });
}
/* ---- пасхалки: чит-коды набором (старые шутеры), отсылки к мемам игровой культуры ---- */
let typed = '';
function eggType(code) { if (!/^Key[A-Z]$/.test(code)) return; typed = (typed + code.slice(3).toLowerCase()).slice(-8); const m = visMode();
  if (typed.endsWith('iddqd') && m === 'fps' && FP.p) { FP.p.god = !FP.p.god; FP.msg = FP.p.god ? 'DEGREELESSNESS MODE ON' : 'DEGREELESSNESS MODE OFF'; FP.msgT = 2.5; typed = ''; snd('zap'); }
  else if (typed.endsWith('idkfa') && m === 'fps' && FP.p) { const P = FP.p; for (const w of ['L', 'S', 'D', 'R']) { P.ammo[w] = 999; P.clip[w] = FPW[w].mag; } FP.msg = 'VERY HAPPY AMMO ADDED'; FP.msgT = 2.5; typed = ''; snd('zap'); }
  else if (typed.endsWith('leeroy') && m === 'mmo') { MMO.rage = 8; MMO.nums.push({ v: 'LEEEEROY!', crit: true, t: 0, dx: 0 }); typed = ''; }
}
// «Тост!» в файтинге: изредка после идеального удара из угла выглядывает рожица
function fgToasty(x, W, H, k) { if (!(FG.toasty > 0)) return; const p = Math.min(1, (1.4 - FG.toasty) * 6, FG.toasty * 6), r = 10 * k, cx = W - r * p * 1.1, cy = H - r * 1.3;
  x.fillStyle = '#f0c8a0'; x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fill(); x.fillStyle = '#3a2a1a'; x.fillRect(cx - r, cy - r, r * 2, r * .5);
  x.fillStyle = '#111'; x.fillRect(cx - r * .5, cy - r * .2, r * .25, r * .25); x.fillRect(cx + r * .1, cy - r * .2, r * .25, r * .25); x.fillStyle = '#a02020'; x.fillRect(cx - r * .45, cy + r * .3, r * .8, r * .25);
  rgText(x, 'TOASTY!', cx - r * 1.2, cy - r * 2.2, 6 * k, '#ffd24a', 'right'); }
function slFinisher(e) { qtStart('sl', { e, n: 4, play: () => SL.play, title: 'FINISH HIM!',
  hit: (q, mash) => { const H = SL.h; e.hit = .45; H.face = Math.sign(e.x - H.x) || 1; if (!H.atk) { H.atk = ['a1', 'a2', 'a3'][(H.chain = ((H.chain || 0) + 1) % 3)]; H.st = H.atk; H.t = 0; } slSpark(e.x, 30, `hsl(${(SL.t * 500) % 360},100%,65%)`, mash ? 5 : 12); SL.score += q === 2 ? 300 : 100; SL.combo = (SL.combo || 0) + 1; },
  miss: () => { if (SL.play) slHurtHero(6, e); },
  fx: () => { for (let i = 0; i < 30; i++) SL.parts.push({ x: e.x, y: 30, vx: rnd(-90, 90), vy: rnd(20, 140), t: 0, life: 1.4, c: i % 2 ? '#ffd24a' : '#8a4a3a', g: 220, s: 1.8 }); },
  done: () => { e.down = 0; e.hp = 0; SL.score += 5000 * 2; SL.win = 4; SL.msg = 'VICTORY'; SL.msgT = 4; SL.best = Math.max(SL.best, SL.score); } }); }
function tdFinisher(e) { qtStart('td', { e, n: 4, play: () => TD.play, title: 'FINISH HIM!',
  hit: (q, mash) => { const H = TD.h; e.hit = .45; H.ang = Math.atan2(e.y - H.y, e.x - H.x); if (!H.atk) { H.atk = ['s1', 's2', 's3'][(TD.qc = ((TD.qc || 0) + 1) % 3)]; H.t = 0; H.sid++; } for (let i = 0; i < (mash ? 3 : 10); i++) TD.parts.push({ x: e.x, y: e.y, vx: rnd(-80, 80), vy: rnd(-80, 80), t: 0, life: rnd(.25, .5), c: `hsl(${(TD.t * 500 + i * 30) % 360},100%,65%)`, s: 1.5 }); TD.score += q === 2 ? 300 : 100; TD.combo++; },
  miss: () => { if (TD.play) tdHurt(6); },
  fx: () => { for (let i = 0; i < 24; i++) TD.parts.push({ x: e.x, y: e.y, vx: rnd(-120, 120), vy: rnd(-120, 120), t: 0, life: rnd(.5, 1), c: i % 2 ? '#ffd24a' : '#9a4232', s: 2.4 }); },
  done: () => { e.down = 0; e.hp = 0; TD.score += 4000; tdPop('GUARDIAN DOWN', '#ffd24a', e.x, e.y - 20); TD.decals.push({ x: e.x, y: e.y, r: 16, c: 'rgba(110,20,24,.5)', a: 0 }); } }); }


/* ---- «Уголок в уголке»: на мониторе — тот же музыкальный уголок, а в его мониторе — снова он (нора без дна).
   Играет твоя же музыка; в игре: Пробел/J — пауза, ←/→ (A/D) — трек назад/вперёд, ↑/↓ (W/S) — громкость. ---- */
const NS = { play: false, t: 0, ang: 0, covers: {}, prev: null, flash: 0, hint: 0 };
function nsCover(id) { if (!id) return null; let im = NS.covers[id]; if (!im) { im = NS.covers[id] = new Image(); im.onerror = () => { im.bad = 1; }; im.src = '/cover/' + id; } return im.complete && !im.bad && im.naturalWidth ? im : null; }
function nsAlbums() { // любимые альбомы на полках: по одному треку с каждого альбома
  if (NS.alb && NS.albT > performance.now() - 30000) return NS.alb;
  const seen = new Set(), out = []; try { for (const t of (window.allTracks || (typeof allTracks !== 'undefined' ? allTracks : []))) { const k = (t.artist || '') + '|' + (t.album || ''); if (seen.has(k)) continue; seen.add(k); out.push(t.id); if (out.length >= 10) break; } } catch (e) {}
  NS.alb = out; NS.albT = performance.now(); return out; }
function nsKey(c) { const b = id => { const e = document.getElementById(id); if (e) e.click(); };
  if (c === 'Space' || c === 'KeyJ' || c === 'Mouse0') { b('bplay'); NS.flash = 1; }
  else if (c === 'ArrowRight' || c === 'KeyD') b('bnext'); else if (c === 'ArrowLeft' || c === 'KeyA') b('bprev');
  else if (c === 'ArrowUp' || c === 'KeyW' || c === 'ArrowDown' || c === 'KeyS') { const v = document.getElementById('vol'); if (v) { v.value = clamp(+v.value + ((c === 'ArrowUp' || c === 'KeyW') ? .05 : -.05) * (+v.max || 1), +v.min || 0, +v.max || 1); v.dispatchEvent(new Event('input', { bubbles: true })); } } }
function nsDraw(x, W, H, dt, depth) {
  depth = depth || 0; const t = NS.t, s = Math.min(W / 320, H / 180), bt = A.playing ? Math.pow(Math.max(0, 1 - (performance.now() - A.lastBeat) / 300), 2) : 0, hue = A.playing ? A.hue : 30;
  let cur = null; try { cur = st && st.id && byId[st.id]; } catch (e) {}
  const playing = !!(typeof st !== 'undefined' && st.playing);
  // стена из кирпича
  x.fillStyle = '#6a2e26'; x.fillRect(0, 0, W, H);
  const bw = 18 * s, bh = 7 * s; for (let r = 0; r * bh < H * .78; r++) for (let c = -1; c * bw < W; c++) { const ox = (r % 2) * bw / 2, h2 = hash2(r, c);
    x.fillStyle = `rgb(${130 + h2 * 40 | 0},${52 + h2 * 18 | 0},${42 + h2 * 12 | 0})`; x.fillRect(c * bw + ox + s * .6, r * bh + s * .6, bw - s * 1.2, bh - s * 1.2); }
  // свет от музыки
  const g = x.createRadialGradient(W * .5, H * .55, 0, W * .5, H * .55, W * .6); g.addColorStop(0, `hsla(${hue},90%,60%,${(.12 + bt * .18).toFixed(3)})`); g.addColorStop(1, 'rgba(0,0,0,.35)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  // окно слева: небо, деревья
  const wx = 12 * s, wy = 14 * s, ww = 70 * s, wh = 78 * s; const sk = x.createLinearGradient(0, wy, 0, wy + wh); sk.addColorStop(0, '#6fb2e8'); sk.addColorStop(1, '#d8eef8'); x.save(); x.beginPath(); x.rect(wx, wy, ww, wh); x.clip(); x.fillStyle = sk; x.fillRect(wx, wy, ww, wh);
  x.fillStyle = '#ffe9a0'; x.beginPath(); x.arc(wx + ww * .7, wy + wh * .25, 7 * s, 0, TAU); x.fill();
  x.fillStyle = '#8aa3b8'; for (let i = 0; i < 5; i++) x.fillRect(wx + i * 15 * s, wy + wh * (.45 + hash2(i, 2) * .2), 12 * s, wh); x.fillStyle = '#4f8a3c'; for (let i = 0; i < 4; i++) { x.beginPath(); x.arc(wx + (8 + i * 18) * s, wy + wh * .78, 9 * s, 0, TAU); x.fill(); } x.fillStyle = '#7a8a8a'; x.fillRect(wx, wy + wh * .9, ww, wh * .1); x.restore();
  x.fillStyle = '#f2efe6'; x.fillRect(wx - 3 * s, wy - 3 * s, ww + 6 * s, 3 * s); x.fillRect(wx - 3 * s, wy + wh, ww + 6 * s, 4 * s); x.fillRect(wx - 3 * s, wy, 3 * s, wh); x.fillRect(wx + ww, wy, 3 * s, wh); x.fillRect(wx + ww / 2 - s, wy, 2 * s, wh); x.fillRect(wx, wy + wh / 2 - s, ww, 2 * s);
  // полки с альбомами
  const al = nsAlbums();
  for (let sh = 0; sh < 2; sh++) { const sy = (30 + sh * 34) * s, sx0 = 100 * s, sx1 = 300 * s; x.fillStyle = '#c99a5e'; x.fillRect(sx0, sy, sx1 - sx0, 3.5 * s); x.fillStyle = '#8a6438'; x.fillRect(sx0, sy + 3.5 * s, sx1 - sx0, 1.2 * s);
    for (let i = 0; i < 5; i++) { const id = al[sh * 5 + i], cx = sx0 + (8 + i * 38) * s, sz = 24 * s, tilt = (hash2(i, sh) - .5) * .25, im = nsCover(id);
      x.save(); x.translate(cx + sz / 2, sy); x.rotate(tilt); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(-sz / 2 + s, -sz + s, sz, sz);
      if (im) x.drawImage(im, -sz / 2, -sz, sz, sz); else { x.fillStyle = `hsl(${(i * 70 + sh * 40) % 360},45%,45%)`; x.fillRect(-sz / 2, -sz, sz, sz); x.fillStyle = 'rgba(255,255,255,.3)'; x.beginPath(); x.arc(0, -sz / 2, sz * .3, 0, TAU); x.fill(); }
      x.restore(); } }
  // тумба и проигрыватель
  const fy = H * .78; x.fillStyle = '#3a2a20'; x.fillRect(0, fy, W, H - fy); x.fillStyle = '#d8b07a'; x.fillRect(70 * s, fy - 10 * s, 140 * s, 10 * s); x.fillStyle = '#b48a56'; x.fillRect(70 * s, fy, 140 * s, H - fy);
  x.fillStyle = '#9a7244'; x.fillRect(76 * s, fy + 4 * s, 62 * s, H - fy - 6 * s); x.fillRect(142 * s, fy + 4 * s, 62 * s, H - fy - 6 * s);
  const tx = 92 * s, ty = fy - 34 * s, tw = 96 * s, th = 24 * s; x.fillStyle = '#26262b'; x.fillRect(tx, ty, tw, th); x.fillStyle = '#34343a'; x.fillRect(tx, ty, tw, 3 * s);
  if (playing) NS.ang += dt * 3.5; const pcx = tx + 38 * s, pcy = ty + 12 * s;
  x.save(); x.translate(pcx, pcy); x.scale(1, .42); x.rotate(NS.ang); x.fillStyle = '#0e0e10'; x.beginPath(); x.arc(0, 0, 30 * s, 0, TAU); x.fill();
  x.strokeStyle = 'rgba(255,255,255,.08)'; x.lineWidth = s * .6; for (let r = 12; r < 30; r += 3) { x.beginPath(); x.arc(0, 0, r * s, 0, TAU); x.stroke(); }
  const ci = cur && nsCover(cur.id); x.beginPath(); x.arc(0, 0, 10 * s, 0, TAU); x.clip(); if (ci) x.drawImage(ci, -10 * s, -10 * s, 20 * s, 20 * s); else { x.fillStyle = `hsl(${hue},70%,50%)`; x.fillRect(-10 * s, -10 * s, 20 * s, 20 * s); } x.restore();
  x.strokeStyle = '#c8c8cc'; x.lineWidth = 1.4 * s; x.beginPath(); x.moveTo(tx + 86 * s, ty + 4 * s); x.lineTo(tx + 80 * s, ty + 14 * s); x.lineTo(pcx + (playing ? 18 : 30) * s, pcy + 2 * s); x.stroke();
  x.fillStyle = playing ? `hsl(${hue},100%,60%)` : '#552222'; x.fillRect(tx + 6 * s, ty + th - 5 * s, 4 * s, 2 * s);
  // кот на тумбе кивает в такт
  const kx = 182 * s, ky = fy - 10 * s, nod = bt * 2 * s; x.fillStyle = '#e08a3a'; x.beginPath(); x.ellipse(kx, ky - 6 * s, 9 * s, 6 * s, 0, 0, TAU); x.fill(); x.beginPath(); x.arc(kx - 8 * s, ky - 12 * s + nod, 5 * s, 0, TAU); x.fill();
  x.beginPath(); x.moveTo(kx - 12 * s, ky - 15 * s + nod); x.lineTo(kx - 11 * s, ky - 20 * s + nod); x.lineTo(kx - 8 * s, ky - 16 * s + nod); x.moveTo(kx - 7 * s, ky - 16 * s + nod); x.lineTo(kx - 4 * s, ky - 20 * s + nod); x.lineTo(kx - 4 * s, ky - 15 * s + nod); x.fill();
  x.fillStyle = '#222'; x.fillRect(kx - 10 * s, ky - 13 * s + nod, 1.2 * s, 1.2 * s); x.fillRect(kx - 7 * s, ky - 13 * s + nod, 1.2 * s, 1.2 * s);
  // стол справа с монитором; в мониторе — этот же кадр (нора)
  const dx0 = 222 * s, dy0 = fy - 6 * s; x.fillStyle = '#5a3a26'; x.fillRect(dx0, dy0, W - dx0, 6 * s); x.fillRect(dx0 + 6 * s, dy0, 5 * s, H - dy0); x.fillRect(W - 12 * s, dy0, 5 * s, H - dy0);
  const mw = 74 * s, mh = mw * H / W, mx0 = dx0 + 14 * s, my0 = dy0 - mh - 12 * s; x.fillStyle = '#111'; x.fillRect(mx0 - 3 * s, my0 - 3 * s, mw + 6 * s, mh + 6 * s); x.fillRect(mx0 + mw / 2 - 3 * s, my0 + mh, 6 * s, 12 * s); x.fillRect(mx0 + mw / 2 - 12 * s, dy0 - 2 * s, 24 * s, 2 * s);
  if (NS.prev && depth === 0) x.drawImage(NS.prev, mx0, my0, mw, mh); else { x.fillStyle = '#000'; x.fillRect(mx0, my0, mw, mh); }
  x.fillStyle = `hsla(${hue},100%,70%,${(.06 + bt * .1).toFixed(3)})`; x.fillRect(mx0, my0, mw, mh);
  // лава-лампа и неон пульсируют
  x.fillStyle = `hsl(${(hue + 180) % 360},90%,${55 + bt * 20}%)`; x.beginPath(); x.ellipse(W - 20 * s, dy0 - 14 * s, 4 * s, 10 * s, 0, 0, TAU); x.fill(); x.fillStyle = '#333'; x.fillRect(W - 24 * s, dy0 - 5 * s, 8 * s, 5 * s);
  x.font = `bold ${10 * s | 0}px system-ui,sans-serif`; x.textAlign = 'center'; x.fillStyle = `hsla(${hue},100%,70%,${(.55 + bt * .45).toFixed(2)})`; x.fillText('♪', 255 * s, 18 * s);
  // название трека
  if (depth === 0) { const name = cur ? (cur.artist ? cur.artist + ' — ' : '') + (cur.title || '') : trR('Ничего не играет'); x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(0, H - 14 * s, W, 14 * s);
    x.fillStyle = '#fff'; x.font = `${7 * s | 0}px system-ui,sans-serif`; x.textAlign = 'left'; x.fillText((playing ? '▶ ' : '❚❚ ') + name, 6 * s, H - 4.5 * s);
    if (NS.play) { x.textAlign = 'right'; x.fillStyle = 'rgba(255,255,255,.7)'; x.fillText('␣ ⏯   ← →   ↑ ↓', W - 6 * s, H - 4.5 * s); }
    else if (W > 300 && Math.floor(t * 1.6) % 2) { x.textAlign = 'center'; x.fillStyle = '#ffd24a'; x.font = `bold ${8 * s | 0}px system-ui,sans-serif`; x.fillText(trR('Клик или Enter — играть'), W / 2, 10 * s); } }
  if (NS.flash > 0) { x.fillStyle = `rgba(255,255,255,${(NS.flash * .2).toFixed(2)})`; x.fillRect(0, 0, W, H); }
  x.textAlign = 'left';
}
function nsFrame(x, W, H, dt) {
  NS.t += dt; NS.flash = Math.max(0, NS.flash - dt * 3);
  if (NS.play) for (const c of GKP) nsKey(c);
  nsDraw(x, W, H, dt, 0);
  // копия кадра для монитора внутри (в следующем кадре он покажет сам себя — бесконечно)
  const pw = Math.min(480, W), ph = Math.round(pw * H / W); if (!NS.prev) NS.prev = document.createElement('canvas'); if (NS.prev.width !== pw || NS.prev.height !== ph) { NS.prev.width = pw; NS.prev.height = ph; }
  NS.prev.getContext('2d').drawImage(x.canvas, 0, 0, x.canvas.width, x.canvas.height, 0, 0, pw, ph);
}

/* ---- «Лачуга у моря»: пародия на криминальную песочницу от третьего лица (Денис 13:18) ----
   Вся «история»: чинишь свою лачугу у моря (забиваешь доски, красишь стены). Можно выйти на улицу и выстрелить
   в прохожего (мультяшно: падает, вокруг звёздочки, потом встаёт) — приезжают копы, суд, тюрьма. И всё: сидишь.
   Свой мини-движок: плоские многоугольники с отсечением по ближней плоскости, сортировка по глубине, туман, закат. */
const SEA = { init: false, t: 0, play: false, ph: 'home', phT: 0, p: null, cam: null, peds: [], cars: [], cops: [], pops: [], spots: [], money: 0, stars: 0,
  day: 1, msg: '', msgT: 0, sub: '', served: 0, pushups: 0, appeals: 0, ai: null, c: null, x: null, bn: 0, gun: 0, flash: 0, logo: 0, act: 0, actK: '', nails: [] };
const SEA_PAL = { shirt: ['#ff6fa8', '#34d1c4', '#ffd23f', '#9b7bff', '#ff8a3d', '#5ad66f', '#ffffff', '#3fa7ff'], skin: ['#f1c7a3', '#d9a27a', '#a8714f', '#7a4b33', '#f6d6bd'], pants: ['#2d3a5a', '#d7c6a0', '#4a4a52', '#2f6f6a', '#7a3b3b'] };
const SEA_SUN = (() => { const v = [-.45, .75, -.5], l = Math.hypot(...v); return v.map(a => a / l); })();
const SEA_SHACK = { x0: -3, x1: 3, z0: -4.5, z1: .5, h: 3 };
const SEA_W = { x0: -46, x1: 46, z0: -11, z1: 22 };
const seaPick = a => a[Math.random() * a.length | 0];
function seaRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
const SEA_RC = {}; const seaC = h => SEA_RC[h] || (SEA_RC[h] = seaRgb(h));
function seaSpots() {
  const S = SEA_SHACK, sp = [];
  // доски: передняя стена (z1) и боковые; краска — полосы на стенах
  const board = (x, z, nx, nz) => sp.push({ k: 'board', x, z, nx, nz, y: 1.1, hp: 3, done: false, tilt: rnd(-.5, .5) });
  const paint = (x, z, nx, nz) => sp.push({ k: 'paint', x, z, nx, nz, y: 1.5, pr: 0, done: false });
  board(-1.9, S.z1, 0, 1); board(1.9, S.z1, 0, 1); board(S.x1, -1.2, 1, 0); board(S.x0, -3.2, -1, 0);
  paint(-.95, S.z1, 0, 1); paint(S.x1, -3.3, 1, 0); paint(S.x0, -1.1, -1, 0);
  return sp;
}
function seaMan(role) {
  const cop = role === 'cop';
  return { x: 0, z: 0, yaw: 0, sp: 0, ph: Math.random() * 6, role, down: 0, panic: 0, hop: 0,
    shirt: cop ? '#1f3f8a' : role === 'me' ? '#f2f2f2' : seaPick(SEA_PAL.shirt), skin: role === 'me' ? '#e0b08a' : seaPick(SEA_PAL.skin),
    pants: cop ? '#16213d' : role === 'me' ? '#3a6fd1' : seaPick(SEA_PAL.pants), hat: cop ? '#101a33' : role === 'me' ? '#e8423b' : Math.random() < .4 ? seaPick(['#f4e2b0', '#ff6fa8', '#222']) : null };
}
function seaReset(play) {
  SEA.play = !!play; SEA.t = 0; SEA.ph = 'home'; SEA.phT = 0; SEA.stars = 0; SEA.money = play ? 0 : SEA.money || 0; SEA.day = 1; SEA.served = 0; SEA.pushups = 0; SEA.appeals = 0;
  SEA.p = Object.assign(seaMan('me'), { x: 0, z: 3.2, yaw: Math.PI });
  SEA.cam = null; SEA.spots = seaSpots(); SEA.cops = []; SEA.pops = []; SEA.nails = []; SEA.gun = 0; SEA.flash = 0; SEA.act = 0; SEA.logo = 3.2;
  SEA.peds = []; const np = lowfx() ? 5 : 9;
  for (let i = 0; i < np; i++) { const m = seaMan('ped'), side = i % 3; m.x = rnd(-44, 44); m.z = side === 0 ? 10.8 : side === 1 ? 21.3 : rnd(-8, 6); m.yaw = Math.random() < .5 ? Math.PI / 2 : -Math.PI / 2; m.sp = rnd(1.1, 1.7); m.beach = side === 2; if (m.beach && Math.abs(m.x) < 6) m.x += 12; SEA.peds.push(m); }
  SEA.cars = []; const nc = lowfx() ? 2 : 4;
  for (let i = 0; i < nc; i++) { const e = i % 2 === 0; SEA.cars.push({ x: rnd(-60, 60), z: e ? 14.2 : 17.8, dir: e ? 1 : -1, v: rnd(7, 11), vmax: rnd(7, 11), col: seaPick(['#ff4f7b', '#2ec4b6', '#ffbf3f', '#f4f4f4', '#7b5cff', '#2a2a2a']), cop: false }); }
  SEA.ai = { t: 0, shoot: rnd(35, 60), wait: 0 }; SEA.msg = ''; SEA.msgT = 0; SEA.init = true;
}
function seaPop(txt, col) { SEA.pops.push({ txt, col: col || '#fff', t: 0 }); if (SEA.pops.length > 4) SEA.pops.shift(); }
function seaMsg(a, b, d) { SEA.msg = a; SEA.sub = b || ''; SEA.msgT = d || 2.5; }

/* ---------- 3D: камера, отсечение, проекция ---------- */
const S3 = { polys: [], W: 0, H: 0, F: 0, cx: 0, sy: 0, cy: 1, sp: 0, cp: 1, ox: 0, oy: 0, oz: 0, near: .12, fogC: [255, 170, 140], fogA: 30, fogB: 95 };
function s3Cam(x, y, z, yaw, pitch, W, H) {
  Object.assign(S3, { ox: x, oy: y, oz: z, sy: Math.sin(yaw), cy: Math.cos(yaw), sp: Math.sin(pitch), cp: Math.cos(pitch), W, H, F: W * .8, polys: [] });
}
function s3T(p) { // мир → камера
  const dx = p[0] - S3.ox, dy = p[1] - S3.oy, dz = p[2] - S3.oz;
  const xr = dx * S3.cy - dz * S3.sy, zr = dx * S3.sy + dz * S3.cy;
  return [xr, dy * S3.cp + zr * S3.sp, zr * S3.cp - dy * S3.sp];
}
function s3P(c) { return [S3.W / 2 + c[0] * S3.F / c[2], S3.H / 2 - c[1] * S3.F / c[2]]; }
function s3Pt(x, y, z) { const c = s3T([x, y, z]); return c[2] > S3.near ? s3P(c).concat(c[2]) : null; }
// многоугольник: вершины в мире, цвет, нормаль (для света), слой (0 — земля, рисуется первой), смещение глубины
function s3Poly(pts, col, n, layer, bias, a) {
  let cs = pts.map(s3T), out = [];
  for (let i = 0; i < cs.length; i++) { // отсечение ближней плоскостью
    const A = cs[i], B = cs[(i + 1) % cs.length], ia = A[2] > S3.near, ib = B[2] > S3.near;
    if (ia) out.push(A);
    if (ia !== ib) { const t = (S3.near - A[2]) / (B[2] - A[2]); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, S3.near]); }
  }
  if (out.length < 3) return;
  let d = 0; for (const c of out) d += c[2]; d /= out.length;
  const sc = out.map(s3P);
  let ar = 0; for (let i = 0; i < sc.length; i++) { const p = sc[i], q = sc[(i + 1) % sc.length]; ar += p[0] * q[1] - q[0] * p[1]; }
  if (layer >= 1 && n && ar < 0) return; // задняя грань
  let sh = 1; if (n) sh = .58 + .42 * Math.max(0, n[0] * SEA_SUN[0] + n[1] * SEA_SUN[1] + n[2] * SEA_SUN[2]) + (n[1] > .5 ? .06 : 0);
  const rgb = typeof col === 'string' ? seaC(col) : col, f = layer < 1 ? 0 : clamp((d - S3.fogA) / (S3.fogB - S3.fogA), 0, .85);
  const r = lerp(rgb[0] * sh, S3.fogC[0], f), g = lerp(rgb[1] * sh, S3.fogC[1], f), b = lerp(rgb[2] * sh, S3.fogC[2], f);
  S3.polys.push({ sc, d: d - (bias || 0), layer: layer || 1, fill: `rgba(${r | 0},${g | 0},${b | 0},${a === undefined ? 1 : a})` });
}
// коробка, повёрнутая вокруг вертикали (yaw) около своего центра низа
function s3Box(cx, y0, cz, w, h, d, yaw, col, opt) {
  { const r = Math.max(w, h, d), c = s3T([cx, y0 + h / 2, cz]); if (c[2] < -r || c[2] > 140 || Math.abs(c[0]) > c[2] * 1.4 + r * 1.5) return; } // за камерой / сбоку / слишком далеко
  const s = Math.sin(yaw || 0), c = Math.cos(yaw || 0), hw = w / 2, hd = d / 2;
  const P = (lx, ly, lz) => [cx + lx * c + lz * s, y0 + ly, cz - lx * s + lz * c];
  const N = (lx, lz) => [lx * c + lz * s, 0, -lx * s + lz * c];
  const v = [P(-hw, 0, -hd), P(hw, 0, -hd), P(hw, 0, hd), P(-hw, 0, hd), P(-hw, h, -hd), P(hw, h, -hd), P(hw, h, hd), P(-hw, h, hd)];
  const cols = Array.isArray(col) ? col : [col, col, col, col, col, col]; // +z, -z, +x, -x, верх, низ
  const b = opt && opt.bias || 0;
  s3Poly([v[3], v[2], v[6], v[7]], cols[0], N(0, 1), 1, b);
  s3Poly([v[1], v[0], v[4], v[5]], cols[1], N(0, -1), 1, b);
  s3Poly([v[2], v[1], v[5], v[6]], cols[2], N(1, 0), 1, b);
  s3Poly([v[0], v[3], v[7], v[4]], cols[3], N(-1, 0), 1, b);
  s3Poly([v[7], v[6], v[5], v[4]], cols[4], [0, 1, 0], 1, b);
  if (opt && opt.bottom) s3Poly([v[0], v[1], v[2], v[3]], cols[5], [0, -1, 0], 1, b);
}
function s3Flush(x, haze) {
  const P = S3.polys; P.sort((a, b) => (a.layer - b.layer) || (b.d - a.d));
  let hz = false;
  for (const p of P) {
    if (!hz && p.layer >= 1) { hz = true; if (haze) haze(); } x.fillStyle = p.fill; x.beginPath(); x.moveTo(p.sc[0][0], p.sc[0][1]); for (let i = 1; i < p.sc.length; i++) x.lineTo(p.sc[i][0], p.sc[i][1]); x.closePath(); x.fill(); if (p.layer !== 0 && S3.W > 300) { x.strokeStyle = p.fill; x.lineWidth = .8; x.stroke(); } }
  if (!hz && haze) haze();
  S3.polys = [];
}
// человечек из коробок (вид сзади тоже читается): ноги шагают, руки машут, можно лежать
function s3Man(m, tool) {
  const y = m.hop || 0, yaw = m.yaw, s = Math.sin(yaw), c = Math.cos(yaw);
  const at = (f, r) => [m.x + s * f + c * r, m.z + c * f - s * r];
  if (m.down > 0) { // лежит (мультяшно, без крови) — над головой кружат звёздочки
    const [hx, hz] = at(.95, 0), [bx, bz] = at(.2, 0);
    s3Box(bx, 0, bz, .5, .28, 1.1, yaw, m.shirt); s3Box(...at(-.55, 0).slice(0, 1), 0, at(-.55, 0)[1], .44, .24, .8, yaw, m.pants);
    s3Box(hx, 0, hz, .3, .28, .3, yaw, m.skin); return;
  }
  const sw = Math.sin(m.ph) * Math.min(1, m.sp / 1.5) * .22, bob = Math.abs(Math.cos(m.ph)) * .05 * Math.min(1, m.sp);
  for (const k of [-1, 1]) { const [lx, lz] = at(sw * k, .12 * k); s3Box(lx, y, lz, .17, .78, .2, yaw, m.pants); }
  const ty = y + .78 + bob; const [tx, tz] = at(0, 0);
  s3Box(tx, ty, tz, .52, .62, .3, yaw, m.shirt);
  for (const k of [-1, 1]) { let f = -sw * k * .8, up = 0; if (tool && k === 1) { f = .3; up = .25; } const [ax, az] = at(f, .33 * k); s3Box(ax, ty + .05 + up, az, .14, .55, .16, yaw, k === 1 && tool ? m.skin : m.shirt); }
  const [hx, hz] = at(.02, 0); s3Box(hx, ty + .64, hz, .3, .32, .3, yaw, m.skin);
  if (m.hat) s3Box(hx, ty + .94, hz, .34, .09, .36, yaw, m.hat);
  if (m.role === 'cop') { const [bx, bz] = at(.16, -.12); s3Box(bx, ty + .4, bz, .09, .09, .03, yaw, '#ffd23f'); }
  if (tool) { // в правой руке: молоток, кисть или пистолет
    const [ix, iz] = at(.55, .33), up = ty + .55;
    if (tool === 'gun') s3Box(ix, up + .05, iz, .09, .14, .34, yaw, '#222');
    else if (tool === 'brush') { s3Box(ix, up, iz, .06, .06, .34, yaw, '#b5793a'); const [jx, jz] = at(.75, .33); s3Box(jx, up - .04, jz, .16, .14, .1, yaw, '#4fd2c6'); }
    else { s3Box(ix, up, iz, .06, .06, .36, yaw, '#8a5a2b'); const [jx, jz] = at(.74, .33); s3Box(jx, up - .02, jz, .22, .1, .1, yaw, '#777'); }
  }
}
function s3Car(cr, t) {
  const yaw = cr.dir > 0 ? Math.PI / 2 : -Math.PI / 2, body = cr.cop ? '#f2f2f2' : cr.col;
  s3Box(cr.x, .25, cr.z, 1.8, .55, 4.2, yaw, body);
  s3Box(cr.x - cr.dir * .2, .8, cr.z, 1.55, .5, 2.1, yaw, cr.cop ? ['#1b1b22', '#1b1b22', '#1b1b22', '#1b1b22', '#f2f2f2', '#000'] : ['#25313d', '#25313d', '#25313d', '#25313d', body, '#000']);
  if (cr.cop) { // полоса и мигалка: красный/синий меняются в долю
    s3Box(cr.x, .48, cr.z, 1.84, .14, 4.24, yaw, '#1b2c66');
    const on = cr.siren && (RB.n % 2 === 0);
    s3Box(cr.x - cr.dir * .2 - .0, 1.3, cr.z - .35, .3, .16, .5, yaw, on ? '#ff2a3a' : '#5a1218');
    s3Box(cr.x - cr.dir * .2, 1.3, cr.z + .35, .3, .16, .5, yaw, on ? '#3a2a40' : '#2a6dff');
  }
  for (const a of [-1.35, 1.35]) for (const b of [-.85, .85]) s3Box(cr.x + a * cr.dir, 0, cr.z + b, .62, .55, .25, yaw, '#151515');
}
function s3Palm(x, z, h, t, k) {
  { const c = s3T([x, h / 2, z]); if (c[2] < -4 || Math.abs(c[0]) > c[2] * 1.4 + 6) return; }
  const sway = Math.sin(t * .8 + x) * .25 + k * .25;
  let px = x, pz = z;
  for (let i = 0; i < 4; i++) { const nx = x + sway * (i / 4) * (i / 4), y = h * i / 4; s3Box(nx, y, pz, .32 - i * .04, h / 4 + .02, .32 - i * .04, 0, i % 2 ? '#8b6a45' : '#7a5b3a'); px = nx; }
  const top = [x + sway, h, z];
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * TAU + .3, L = 2.4, dx = Math.cos(a), dz = Math.sin(a), droop = -1.1 - Math.sin(t * 1.4 + i) * .12 * (1 + k);
    s3Poly([top, [top[0] + dx * L * .55 - dz * .35, h + .25, top[2] + dz * L * .55 + dx * .35], [top[0] + dx * L, h + droop, top[2] + dz * L], [top[0] + dx * L * .55 + dz * .35, h + .25, top[2] + dz * L * .55 - dx * .35]], i % 2 ? '#2f9a4a' : '#3fb35a', [0, 1, 0], 1);
  }
  s3Box(top[0], h - .3, top[2], .5, .4, .5, 0, '#6b4a2a');
}
const SEA_BLD = [[-40, '#ff9ec4', 7], [-28, '#8fe3d8', 9], [-16, '#ffd98a', 6.5], [-4, '#c9b5ff', 8], [8, '#ff9e7a', 10], [20, '#9fe6a0', 7], [32, '#ffc3e0', 8.5], [44, '#9cd3ff', 6]];
function seaWorld(t, k) {
  // земля: море, мокрый песок, песок, тротуар, дорога, тротуар, дальняя земля
  const g = (z0, z1, col, x0 = -220, x1 = 220, ly = 0) => s3Poly([[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]], col, null, ly);
  g(-260, -12, '#1f8fb3'); g(-12, -9.5, '#c9a978'); g(-9.5, 9.5, '#f0d7a0'); g(9.5, 12.4, '#cfc6bd'); g(12.4, 19.6, '#4a4b55'); g(19.6, 22.6, '#cfc6bd'); g(22.6, 260, '#7fae6a');
  for (let i = -6; i < 7; i++) g(15.85, 16.15, '#f4e7b0', i * 16 - 3, i * 16 + 3, .5);
  for (let i = 0; i < 4; i++) { const z = -14 - i * 7 + ((t * 1.2) % 7); g(z - .25, z + .25, '#6fd0e8', -220, 220, .5); } // волны идут к берегу
  g(-12.3, -11.7, '#ffffff', -220, 220, .5);
  for (const [bx, col, h] of SEA_BLD) { // дома через дорогу: окна, козырьки, вывески
    s3Box(bx, 0, 27, 10, h, 7, 0, col);
    for (let fy = 1; fy < h - 1; fy += 2.2) for (let fx = -3.5; fx <= 3.6; fx += 2.3) s3Poly([[bx + fx + .6, fy, 23.48], [bx + fx - .6, fy, 23.48], [bx + fx - .6, fy + 1.2, 23.48], [bx + fx + .6, fy + 1.2, 23.48]], (fx + fy + bx) % 3 < 1 ? '#ffe9a8' : '#3b4a66', [0, 0, -1], 1, .02);
    s3Box(bx, 2.6, 23.2, 8, .14, .8, 0, '#f4f4f4');
  }
  for (let i = -5; i <= 5; i++) { s3Palm(i * 9 + 2, 11.6, 5.2, t, k); s3Palm(i * 9 - 2.5, 21.8, 5.6, t + 2, k); }
  s3Palm(-9, -3, 5, t + 1, k); s3Palm(10, -6, 6, t + 3, k);
  // лачуга: облезлые стены, ржавая крыша, крыльцо
  const S = SEA_SHACK, wall = '#9a8a74', cx = (S.x0 + S.x1) / 2, cz = (S.z0 + S.z1) / 2;
  s3Box(cx, 0, cz, S.x1 - S.x0, S.h, S.z1 - S.z0, 0, wall);
  const ry = S.h, rr = S.h + 1.3, ov = .4;
  s3Poly([[S.x0 - ov, ry, S.z1 + ov], [S.x1 + ov, ry, S.z1 + ov], [S.x1 + ov, rr, cz], [S.x0 - ov, rr, cz]], '#a55a3a', [0, .7, .7], 1);
  s3Poly([[S.x1 + ov, ry, S.z0 - ov], [S.x0 - ov, ry, S.z0 - ov], [S.x0 - ov, rr, cz], [S.x1 + ov, rr, cz]], '#8f4a30', [0, .7, -.7], 1);
  s3Poly([[S.x1, ry, S.z1], [S.x1, ry, S.z0], [S.x1, rr, cz]], wall, [1, 0, 0], 1); s3Poly([[S.x0, ry, S.z0], [S.x0, ry, S.z1], [S.x0, rr, cz]], wall, [-1, 0, 0], 1);
  s3Poly([[.15, 0, S.z1 + .02], [1.15, 0, S.z1 + .02], [1.15, 2.1, S.z1 + .02], [.15, 2.1, S.z1 + .02]], '#5a3c26', [0, 0, 1], 1, .05); // дверь
  s3Box(0, 0, S.z1 + .9, 6.6, .25, 1.8, 0, '#b08a5c'); // крыльцо
  s3Box(-2.6, .25, S.z1 + 1.4, .14, .9, .14, 0, '#8a6a45'); s3Box(2.6, .25, S.z1 + 1.4, .14, .9, .14, 0, '#8a6a45');
  s3Box(5.5, 0, -1, 1.2, .8, 1.2, .4, '#6b8f9a'); // бочка с краской
  s3Box(-5.2, 0, -.5, 2.2, .1, 1, .2, '#c9a46a'); s3Box(-5.2, .1, -.5, 2, .1, .8, .25, '#b9935a'); // стопка досок
  // задания на стенах
  for (const sp of SEA.spots) {
    const ux = sp.nz, uz = -sp.nx, o = .03, px = sp.x + sp.nx * o, pz = sp.z + sp.nz * o;
    const q = (w, y0, y1, col, b, dy) => s3Poly([[px - ux * w, y0 + (dy || 0), pz - uz * w], [px + ux * w, y0 - (dy || 0), pz + uz * w], [px + ux * w, y1 - (dy || 0), pz + uz * w], [px - ux * w, y1 + (dy || 0), pz - uz * w]], col, [sp.nx, 0, sp.nz], 1, b);
    if (sp.k === 'board') {
      if (sp.done) q(.75, .85, 1.35, '#d9b27c', .08);
      else { q(.7, .8, 1.4, '#2a2018', .06); q(.72, .9, 1.25, '#7a6a55', .09, sp.tilt * .35); const hl = .5 + .5 * Math.sin(t * 5); q(.78, 1.45, 1.5, `rgb(255,${200 + hl * 55 | 0},80)`, .1); }
    } else {
      const w = .9; q(w, .5, 2.4, '#8a8a8a', .05);
      if (sp.pr > 0) { const h = .5 + 1.9 * Math.min(1, sp.pr); q(w, .5, h, sp.done ? '#3fd0c4' : '#4fd8cc', .07); }
      if (!sp.done) { const hl = .5 + .5 * Math.sin(t * 5); q(w + .05, 2.45, 2.52, `rgb(255,${200 + hl * 55 | 0},80)`, .1); }
    }
  }
}
function seaJailWorld(t) {
  const g = (x0, z0, x1, z1, col, ly) => s3Poly([[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]], col, null, ly || 0);
  g(-40, -40, 40, 40, '#4c4c52'); g(-2.5, -2, 2.5, 2, '#6b6b70', .3);
  for (let i = -2; i <= 2; i++) g(i - .02, -2, i + .02, 2, '#5e5e63', .5);
  s3Box(0, 0, -2.2, 5.4, 3.2, .4, 0, '#8f9096'); s3Box(-2.7, 0, 0, .4, 3.2, 4.4, 0, '#85868c'); s3Box(2.7, 0, 0, .4, 3.2, 4.4, 0, '#85868c');
  s3Box(0, 3.2, 0, 5.8, .2, 4.8, 0, '#77787e');
  // окошко с морем за решёткой
  s3Poly([[-.6, 2, -1.99], [.6, 2, -1.99], [.6, 2.7, -1.99], [-.6, 2.7, -1.99]], '#58c8ff', [0, 0, 1], 1, .1);
  for (let i = -2; i <= 2; i++) s3Box(i * .24, 2, -1.96, .05, .7, .05, 0, '#333');
  s3Box(-1.6, 0, -.9, 1, .55, 2, 0, ['#55565c', '#55565c', '#55565c', '#55565c', '#c7c2b0', '#000']); s3Box(-1.6, .55, -1.7, .8, .14, .35, 0, '#eee'); // нары
  s3Box(1.9, 0, -1.5, .5, .45, .55, 0, '#e8e8ea'); // унитаз
  s3Box(0, 3, 2.05, 5.2, .12, .12, 0, '#2a2a2e'); s3Box(0, 1.5, 2.05, 5.2, .1, .1, 0, '#2a2a2e');
}
function seaNear(k) { const p = SEA.p; let best = null, bd = 1.35; for (const sp of SEA.spots) { if (sp.done || (k && sp.k !== k)) continue; const d = Math.hypot(sp.x + sp.nx * .8 - p.x, sp.z + sp.nz * .8 - p.z); if (d < bd) { bd = d; best = sp; } } return best; }
function seaAct() { // J: забить гвоздь / мазок кистью; в долю — сильнее
  const sp = seaNear(); if (!sp || SEA.act > 0) return false;
  const h = rbHit(); SEA.act = .22; SEA.actK = sp.k; SEA.p.yaw = Math.atan2(-sp.nx, -sp.nz);
  if (sp.k === 'board') {
    sp.hp -= h === 2 ? 3 : h === 1 ? 2 : 1; snd('tap');
    if (h === 2) seaPop(trR('В долю!'), '#ffe36a');
    if (sp.hp <= 0 && !sp.done) { sp.done = true; SEA.money += 25; seaPop('+$25', '#7dff8a'); snd('thud'); }
  } else {
    sp.pr += h === 2 ? .34 : h === 1 ? .22 : .1;
    if (h === 2) seaPop(trR('В долю!'), '#ffe36a');
    if (sp.pr >= 1 && !sp.done) { sp.done = true; SEA.money += 20; seaPop('+$20', '#7dff8a'); snd('plop'); }
  }
  if (SEA.spots.every(s => s.done)) { SEA.money += 100; seaMsg(trR('Дом как новый!'), '+$100', 3.5); SEA.storm = 7; }
  return true;
}
function seaShoot() { // выстрел: прохожий мультяшно падает, звёздочки; любой выстрел — копы уже едут
  if (SEA.ph !== 'home' && SEA.ph !== 'wanted') return;
  const p = SEA.p; SEA.gun = 1.2; SEA.flash = .12; snd('thud');
  const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw); let hit = null, hd = 26;
  for (const m of SEA.peds) { if (m.down > 0) continue; const dx = m.x - p.x, dz = m.z - p.z, f = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx); if (f > 0 && f < hd && side < .7 + f * .03) { hd = f; hit = m; } }
  if (hit) { hit.down = 7; hit.sp = 0; seaPop(trR('Ой!'), '#fff'); SEA.stars = Math.min(5, SEA.stars + 2); } else SEA.stars = Math.min(5, SEA.stars + 1);
  for (const m of SEA.peds) if (m.down <= 0 && Math.hypot(m.x - p.x, m.z - p.z) < 25) m.panic = 6;
  if (SEA.ph === 'home') { SEA.ph = 'wanted'; SEA.phT = 0; seaMsg(trR('Копы уже едут'), '', 2); }
  const want = Math.min(3, Math.ceil(SEA.stars / 2)), have = SEA.cars.filter(c => c.cop).length;
  for (let i = have; i < want; i++) { const e = Math.random() < .5; SEA.cars.push({ x: p.x + (e ? -55 : 55) + rnd(-8, 8), z: e ? 14.2 : 17.8, dir: e ? 1 : -1, v: 16, vmax: 16, col: '#fff', cop: true, siren: true, out: false }); }
}
function seaStep(dt) {
  if (!SEA.init) seaReset(false);
  SEA.t += dt; SEA.phT += dt; SEA.msgT = Math.max(0, SEA.msgT - dt); SEA.logo = Math.max(0, SEA.logo - dt); SEA.gun = Math.max(0, SEA.gun - dt); SEA.flash = Math.max(0, SEA.flash - dt); SEA.act = Math.max(0, SEA.act - dt);
  for (const q of SEA.pops) q.t += dt; SEA.pops = SEA.pops.filter(q => q.t < 1.3);
  const p = SEA.p, play = SEA.play, k = c => GK.has(c), pr = c => GKP.has(c);
  const actKey = () => pr('KeyJ') || pr('Space') || pr('Mouse0') || pr('KeyE'), shotKey = () => pr('KeyK') || pr('KeyF') || pr('Mouse2') || pr('ControlLeft');
  if (SEA.ph === 'court') { if (play && actKey() && !SEA.said) { SEA.said = 1; SEA.phT = Math.max(SEA.phT, 3.2); } if (SEA.phT > 9.5) { SEA.cops = []; SEA.cars = SEA.cars.filter(c => !c.cop); SEA.stars = 0; SEA.ph = 'jail'; SEA.phT = 0; p.x = 0; p.z = .4; p.yaw = Math.PI; p.sp = 0; SEA.cam = null; seaMsg(trR('Срок: 999 лет'), trR('Ну вот и всё.'), 3.5); } return; }
  if (SEA.ph === 'arrest') { if (SEA.phT > 2.8) { SEA.ph = 'court'; SEA.phT = 0; SEA.said = 0; } stepPeds(dt); return; }
  let mv = 0, tr = 0;
  if (play) { mv = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? .6 : 0); tr = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0); }
  else seaAI(dt, v => { mv = v[0]; tr = v[1]; });
  if (SEA.ph === 'jail') {
    SEA.served += dt / 6; // день каждые 6 секунд
    if (play && actKey()) {
      if (p.z > 1.3) { SEA.appeals++; seaMsg(trR('Апелляция'), trR('Отклонена.'), 2); snd('thud'); }
      else if (p.x < -.8 && p.z < .2) { SEA.served += 3; seaPop('Zzz… +3', '#bcd'); }
      else { const h = rbHit(); SEA.pushups += h ? 2 : 1; p.hop = .2; seaPop(h ? trR('Отжимание ×2') : trR('Отжимание'), h ? '#ffe36a' : '#fff'); }
    }
    if (!play && SEA.phT > 24) { const m = SEA.money; seaReset(false); SEA.money = m; return; } // демо: показать круг заново
  }
  if (play && shotKey() && SEA.ph !== 'jail') seaShoot();
  if (play && actKey() && SEA.ph !== 'jail') seaAct();
  p.yaw += tr * 2.6 * dt * (mv < 0 ? -1 : 1);
  const spd = SEA.act > 0 ? 0 : mv * (SEA.ph === 'wanted' ? 4.6 : 4.2);
  p.sp = Math.abs(spd); p.ph += dt * p.sp * 2.4; p.hop = Math.max(0, (p.hop || 0) - dt);
  let nx = p.x + Math.sin(p.yaw) * spd * dt, nz = p.z + Math.cos(p.yaw) * spd * dt;
  if (SEA.ph === 'jail') { nx = clamp(nx, -2.2, 2.2); nz = clamp(nz, -1.7, 1.75); if (nx < -1 && nz < .1 && nz > -1.9) nx = Math.max(nx, -1); if (nx > 1.5 && nz < -1) nz = Math.max(nz, -1); }
  else {
    nx = clamp(nx, SEA_W.x0, SEA_W.x1); nz = clamp(nz, SEA_W.z0, SEA_W.z1);
    const S = SEA_SHACK, m = .35; // не проходим сквозь стены лачуги
    if (nx > S.x0 - m && nx < S.x1 + m && nz > S.z0 - m && nz < S.z1 + m) { const dl = nx - (S.x0 - m), dr = S.x1 + m - nx, db = nz - (S.z0 - m), df = S.z1 + m - nz, mn = Math.min(dl, dr, db, df); if (mn === dl) nx = S.x0 - m; else if (mn === dr) nx = S.x1 + m; else if (mn === db) nz = S.z0 - m; else nz = S.z1 + m; }
  }
  p.x = nx; p.z = nz;
  if (SEA.storm > 0 && SEA.ph === 'home') { SEA.storm -= dt; if (SEA.storm <= 0) { SEA.day++; for (const sp of SEA.spots) if (Math.random() < .6) { sp.done = false; sp.hp = 3; sp.pr = 0; sp.tilt = rnd(-.5, .5); } if (SEA.spots.every(s => s.done)) { const sp = seaPick(SEA.spots); sp.done = false; sp.hp = 3; sp.pr = 0; } seaMsg(trR('Ночью был шторм'), trR('День {0}').replace('{0}', SEA.day), 3); } }
  stepPeds(dt);
  // машины: тормозят перед человеком на дороге; копы останавливаются возле героя и выходят
  for (const c of SEA.cars) {
    let want = c.vmax;
    if (c.cop && SEA.ph === 'wanted' && !c.out) { const dx = (p.x - c.x) * c.dir; if (dx < 6 && dx > -30) { want = 0; if (c.v < .5) { c.out = true; for (const s of [-1, 1]) { const m = seaMan('cop'); m.x = c.x + s * 1; m.z = c.z + (c.z < 16 ? -1.5 : 1.5); m.yaw = 0; SEA.cops.push(m); } snd('buzz'); } } }
    if (c.out) want = 0;
    for (const m of [p, ...SEA.peds]) { const dx = (m.x - c.x) * c.dir; if (dx > 0 && dx < 7 && Math.abs(m.z - c.z) < 1.6) want = Math.min(want, 0); }
    c.v += clamp(want - c.v, -14 * dt, 6 * dt); c.x += c.v * c.dir * dt;
    if (!c.cop) { if (c.x > 75) c.x = -75; if (c.x < -75) c.x = 75; }
  }
  for (const m of SEA.cops) { // копы бегут к герою
    const dx = p.x - m.x, dz = p.z - m.z, d = Math.hypot(dx, dz) || 1; m.yaw = Math.atan2(dx, dz); m.sp = d > .9 ? 4.9 : 0; m.x += dx / d * m.sp * dt; m.z += dz / d * m.sp * dt; m.ph += dt * m.sp * 2.4;
    if (d < 1 && SEA.ph === 'wanted') { SEA.ph = 'arrest'; SEA.phT = 0; seaMsg(trR('ЗАДЕРЖАН'), trR('Права зачитаны. Вроде бы.'), 2.8); snd('zap'); p.sp = 0; }
  }
}
function stepPeds(dt) {
  for (const m of SEA.peds) {
    if (m.down > 0) { m.down -= dt; if (m.down <= 0) { m.panic = 4; m.sp = 1.4; } continue; }
    m.panic = Math.max(0, m.panic - dt);
    const v = m.sp * (m.panic > 0 ? 2.8 : 1);
    m.x += Math.sin(m.yaw) * v * dt; m.z += Math.cos(m.yaw) * v * dt; m.ph += dt * v * 2.6; m.hop = m.panic > 0 ? 0 : Math.max(0, Math.sin(RB.ph * TAU) * .05 * (A.playing ? 1 : 0));
    if (m.x > 50) { m.x = 50; m.yaw = -Math.PI / 2; } if (m.x < -50) { m.x = -50; m.yaw = Math.PI / 2; }
    if (m.beach && Math.abs(m.x) < 5.5 && m.z < 2) m.z = Math.min(9, m.z + dt * 2);
  }
}
function seaAI(dt, out) { // демо: чинит дом под музыку, иногда выходит на улицу и… ну вы поняли
  const p = SEA.p, ai = SEA.ai; ai.t += dt; let tx = null, tz = null;
  if (SEA.ph === 'jail') { const k = Math.floor(SEA.phT / 4) % 3; tx = [-1.2, 1.2, 0][k]; tz = [-.4, 0, 1.5][k]; if (Math.hypot(tx - p.x, tz - p.z) < .4 && rbHit() === 2 && SEA.act <= 0) { SEA.act = .4; p.hop = .2; SEA.pushups++; } }
  else if (SEA.ph === 'wanted') { tx = p.x + Math.sin(ai.t * .7) * 8; tz = 6 + Math.cos(ai.t * .5) * 4; }
  else if (ai.t > ai.shoot) { // пора на улицу
    const tgt = SEA.peds.filter(m => m.down <= 0 && !m.beach).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    if (tgt) { tx = tgt.x; tz = Math.min(9.5, tgt.z - 2.5); if (Math.hypot(tx - p.x, tz - p.z) < 2.2) { p.yaw = Math.atan2(tgt.x - p.x, tgt.z - p.z); if (rbHit() === 2) seaShoot(); } }
  } else {
    const sp = SEA.spots.filter(s => !s.done).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    if (sp) { tx = sp.x + sp.nx * .8; tz = sp.z + sp.nz * .8; if (Math.hypot(tx - p.x, tz - p.z) < .5) { if (SEA.act <= 0 && rbHit() >= 1 && Math.random() < .5) seaAct(); out([0, 0]); return; } }
    else { tx = Math.sin(ai.t * .3) * 6; tz = 5; }
  }
  if (tx === null) { out([0, 0]); return; }
  const want = Math.atan2(tx - p.x, tz - p.z); let d = want - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
  out([Math.hypot(tx - p.x, tz - p.z) > .35 && Math.abs(d) < .7 ? 1 : 0, clamp(d * 2, -1, 1)]);
}
/* ---------- рисование ---------- */
function seaFrame(x, W, H, dt, big) {
  seaStep(dt);
  const lo = lowfx(), rw = Math.min(W, big ? (lo ? 480 : 900) : (lo ? 200 : 320)), rh = Math.max(60, Math.round(rw * H / W));
  if (!SEA.c) { SEA.c = document.createElement('canvas'); SEA.x = SEA.c.getContext('2d'); }
  if (SEA.c.width !== rw || SEA.c.height !== rh) { SEA.c.width = rw; SEA.c.height = rh; }
  const g = SEA.x; seaDraw(g, rw, rh, big);
  x.imageSmoothingEnabled = true; x.drawImage(SEA.c, 0, 0, W, H);
  GKP.clear();
}
function seaDraw(x, W, H, big) {
  const t = SEA.t, p = SEA.p, s = W / 320;
  if (SEA.ph === 'court') return seaCourt(x, W, H, s);
  const jail = SEA.ph === 'jail';
  // камера: сзади и чуть сверху, мягко догоняет (в тюрьме — за решёткой, смотрит в камеру)
  let cam;
  if (jail) cam = { x: p.x * .3, y: 2.3, z: 4.6, yaw: Math.PI, pitch: .2 };
  else {
    const want = { x: p.x - Math.sin(p.yaw) * 5.6, y: 3, z: p.z - Math.cos(p.yaw) * 5.6, yaw: p.yaw };
    { // камера не залезает в стены лачуги: ближе к герою и выше
      const S = SEA_SHACK, m = .45, dx = want.x - p.x, dz = want.z - p.z; let t0 = 0, t1 = 1, hit = true;
      for (const [o, d, a, b] of [[p.x, dx, S.x0 - m, S.x1 + m], [p.z, dz, S.z0 - m, S.z1 + m]]) {
        if (Math.abs(d) < 1e-6) { if (o < a || o > b) hit = false; continue; }
        let ta = (a - o) / d, tb = (b - o) / d; if (ta > tb) [ta, tb] = [tb, ta]; t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      }
      if (hit && t0 <= t1 && t0 > 0 && t0 < 1) { const t = Math.max(.2, t0 - .04); want.x = p.x + dx * t; want.z = p.z + dz * t; want.y += (1 - t) * 3.2; }
    }
    if (SEA.ph === 'arrest') { want.x = p.x + 4; want.z = p.z - 4; want.yaw = Math.atan2(p.x - want.x, p.z - want.z); want.y = 2; }
    const c = SEA.cam || (SEA.cam = Object.assign({}, want));
    let dy = want.yaw - c.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    c.yaw += dy * .09; c.x += (want.x - c.x) * .12; c.z += (want.z - c.z) * .12; c.y += (want.y - c.y) * .1;
    cam = { x: c.x, y: c.y, z: c.z, yaw: c.yaw, pitch: .2 + Math.max(0, c.y - 3) * .12 };
  }
  s3Cam(cam.x, cam.y, cam.z, cam.yaw, cam.pitch, W, H);
  // небо: закат, солнце у горизонта
  const hy = H / 2 - S3.F * Math.tan(cam.pitch);
  if (jail) { x.fillStyle = '#2a2a30'; x.fillRect(0, 0, W, H); S3.fogC = [42, 42, 48]; S3.fogA = 12; S3.fogB = 40; }
  else {
    const sk = x.createLinearGradient(0, 0, 0, Math.max(1, hy)); sk.addColorStop(0, '#3a2a7a'); sk.addColorStop(.55, '#ff5f8f'); sk.addColorStop(1, '#ffbe76');
    x.fillStyle = sk; x.fillRect(0, 0, W, Math.max(0, hy) + 1); x.fillStyle = '#ffbe76'; x.fillRect(0, hy, W, H - hy);
    const sun = s3Pt(cam.x - 300, 30, cam.z - 900); if (sun) { const r = 26 * s * (1 + A.bass * .15); x.fillStyle = '#ffe9a0'; x.beginPath(); x.arc(sun[0], Math.min(sun[1], hy - r * .3), r, 0, TAU); x.fill(); }
    S3.fogC = [255, 178, 140]; S3.fogA = 32; S3.fogB = 110;
  }
  const kick = A.playing ? A.bass : 0;
  if (jail) seaJailWorld(t); else seaWorld(t, kick);
  for (const c of SEA.cars) if (Math.abs(c.x - cam.x) < 90) s3Car(c, t);
  if (!jail) for (const m of SEA.peds) s3Man(m, null);
  for (const m of SEA.cops) s3Man(m, null);
  const tool = SEA.gun > 0 ? 'gun' : SEA.act > 0 || (!jail && seaNear()) ? ((SEA.actK || (seaNear() || {}).k) === 'paint' ? 'brush' : 'hammer') : null;
  s3Man(p, jail ? null : tool);
  if (jail) for (let i = -6; i <= 6; i++) s3Box(i * .4, 0, 2.05, .07, 3.2, .07, 0, '#2a2a2e', { bias: -.2 });
  s3Flush(x, jail ? null : () => { const hg = x.createLinearGradient(0, hy - 2, 0, hy + H * .14); hg.addColorStop(0, 'rgba(255,178,140,.9)'); hg.addColorStop(1, 'rgba(255,178,140,0)'); x.fillStyle = hg; x.fillRect(0, hy - 2, W, H * .14 + 2); });
  // звёздочки над упавшими, вспышка выстрела
  x.textAlign = 'center'; x.textBaseline = 'middle';
  for (const m of SEA.peds) if (m.down > 0) { const q = s3Pt(m.x, .7, m.z); if (q && q[2] < 40) { const r = 9 * s * 3 / Math.max(2, q[2]) * 2; for (let i = 0; i < 3; i++) { const a = t * 4 + i * 2.1; x.fillStyle = '#ffe36a'; x.font = `${Math.max(6, r * 1.4) | 0}px system-ui`; x.fillText('★', q[0] + Math.cos(a) * r * 1.6, q[1] - r + Math.sin(a) * r * .5); } } }
  if (SEA.flash > 0) { const q = s3Pt(p.x + Math.sin(p.yaw) * .9 + Math.cos(p.yaw) * .33, 1.35, p.z + Math.cos(p.yaw) * .9 - Math.sin(p.yaw) * .33); if (q) { x.fillStyle = '#fff3a0'; x.beginPath(); x.arc(q[0], q[1], 7 * s, 0, TAU); x.fill(); } }
  if (SEA.cops.length || SEA.cars.some(c => c.cop && c.siren)) { const on = RB.n % 2 === 0; x.fillStyle = on ? 'rgba(255,40,60,.10)' : 'rgba(40,90,255,.10)'; x.fillRect(0, 0, W, H); }
  seaHud(x, W, H, s, big, jail);
}
function seaTxt(x, str, X, Y, px, col, al) { x.font = `italic 900 ${px | 0}px system-ui, sans-serif`; x.textAlign = al || 'center'; x.lineWidth = Math.max(2, px / 6); x.strokeStyle = 'rgba(0,0,0,.85)'; x.strokeText(str, X, Y); x.fillStyle = col; x.fillText(str, X, Y); }
function seaHud(x, W, H, s, big, jail) {
  const p = SEA.p; x.textBaseline = 'middle';
  // деньги и «звёзды розыска» справа сверху
  seaTxt(x, '$' + String(SEA.money).padStart(6, '0'), W - 8 * s, 14 * s, 15 * s, '#7dff8a', 'right');
  if (!jail) for (let i = 0; i < 5; i++) { const on = i < SEA.stars, bl = on && SEA.ph === 'wanted' && RB.n % 2; seaTxt(x, '★', W - 10 * s - i * 13 * s, 31 * s, 13 * s, on ? (bl ? '#fff' : '#ffd23f') : 'rgba(255,255,255,.25)', 'right'); }
  // список дел / срок
  x.textAlign = 'left';
  if (jail) {
    seaTxt(x, trR('Срок: 999 лет'), 8 * s, 14 * s, 11 * s, '#fff', 'left');
    seaTxt(x, trR('Отсижено: {0} дн.').replace('{0}', Math.floor(SEA.served)), 8 * s, 28 * s, 9 * s, '#cfd8e3', 'left');
    if (SEA.pushups) seaTxt(x, trR('Отжимания: {0}').replace('{0}', SEA.pushups), 8 * s, 40 * s, 9 * s, '#cfd8e3', 'left');
  } else if (big || W >= 300) {
    const nb = SEA.spots.filter(z => z.k === 'board'), np = SEA.spots.filter(z => z.k === 'paint');
    seaTxt(x, trR('Дела по дому'), 8 * s, 14 * s, 10 * s, '#ffd2e6', 'left');
    seaTxt(x, trR('Забить доски') + ` ${nb.filter(z => z.done).length}/${nb.length}`, 8 * s, 27 * s, 8.5 * s, '#fff', 'left');
    seaTxt(x, trR('Покрасить стены') + ` ${np.filter(z => z.done).length}/${np.length}`, 8 * s, 38 * s, 8.5 * s, '#fff', 'left');
  }
  // радар слева снизу
  if (!jail && (big || W >= 300)) {
    const R = 22 * s, cx = 8 * s + R, cy = H - 8 * s - R; x.save(); x.beginPath(); x.arc(cx, cy, R, 0, TAU); x.fillStyle = 'rgba(20,30,40,.6)'; x.fill(); x.clip();
    const sc = R / 30, fs = Math.sin(p.yaw), fc = Math.cos(p.yaw), P = (wx, wz) => { const dx = wx - p.x, dz = wz - p.z; return [cx + (dx * fc - dz * fs) * sc, cy - (dx * fs + dz * fc) * sc]; };
    x.fillStyle = 'rgba(80,80,90,.9)'; for (const z0 of [12.4]) { const a = P(-60, z0), b = P(60, z0), c = P(60, z0 + 7.2), d = P(-60, z0 + 7.2); x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.lineTo(...c); x.lineTo(...d); x.fill(); }
    x.fillStyle = 'rgba(40,150,200,.8)'; { const a = P(-80, -12), b = P(80, -12), c = P(80, -60), d = P(-80, -60); x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.lineTo(...c); x.lineTo(...d); x.fill(); }
    const h = P(0, -2); x.fillStyle = '#ffd23f'; x.fillRect(h[0] - 3 * s, h[1] - 3 * s, 6 * s, 6 * s);
    for (const c of SEA.cops) { const q = P(c.x, c.z); x.fillStyle = RB.n % 2 ? '#ff3a4a' : '#3a7aff'; x.beginPath(); x.arc(q[0], q[1], 2.2 * s, 0, TAU); x.fill(); }
    x.restore(); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(cx, cy - 4 * s); x.lineTo(cx - 3 * s, cy + 3 * s); x.lineTo(cx + 3 * s, cy + 3 * s); x.fill();
  }
  // подсказка у задания
  if (SEA.play && !jail && SEA.ph === 'home') { const sp = seaNear(); if (sp) seaTxt(x, sp.k === 'board' ? trR('J — забить доску (в долю сильнее)') : trR('J — красить (в долю быстрее)'), W / 2, H - 12 * s, 9 * s, '#fff'); }
  if (SEA.play && jail) { const t = p.z > 1.3 ? trR('J — подать апелляцию') : p.x < -.8 && p.z < .2 ? trR('J — поспать') : trR('J — отжиматься'); seaTxt(x, t, W / 2, H - 12 * s, 9 * s, '#fff'); }
  for (let i = 0; i < SEA.pops.length; i++) { const q = SEA.pops[i]; x.globalAlpha = Math.max(0, 1 - q.t / 1.3); seaTxt(x, q.txt, W / 2, H * .4 - q.t * 18 * s - i * 12 * s, 11 * s, q.col); } x.globalAlpha = 1;
  if (SEA.msgT > 0) { const a = Math.min(1, SEA.msgT * 2); x.globalAlpha = a; seaTxt(x, SEA.msg, W / 2, H * .3, 22 * s, '#ff6fb0'); if (SEA.sub) seaTxt(x, SEA.sub, W / 2, H * .3 + 19 * s, 10 * s, '#7ff3ff'); x.globalAlpha = 1; }
  if (SEA.logo > 0) { x.globalAlpha = Math.min(1, SEA.logo); seaTxt(x, trR('ЛАЧУГА У МОРЯ'), W / 2, H * .5, 24 * s, '#ff6fb0'); seaTxt(x, trR('криминальная история одного ремонта'), W / 2, H * .5 + 18 * s, 9 * s, '#7ff3ff'); x.globalAlpha = 1; }
  if (SEA.ph === 'arrest') { x.fillStyle = `rgba(0,0,0,${Math.min(.5, SEA.phT * .3).toFixed(2)})`; x.fillRect(0, 0, W, H); }
}
// суд: плоская сценка, судья стучит молотком в долю, приговор
function seaCourt(x, W, H, s) {
  const T = SEA.phT;
  x.fillStyle = '#5a3a26'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 9; i++) { x.fillStyle = i % 2 ? '#6a4630' : '#5f3f2b'; x.fillRect(i * W / 9, 0, W / 9, H * .62); }
  x.fillStyle = '#3e2718'; x.fillRect(0, H * .62, W, H * .38);
  // герб без надписей: круг с весами
  const ex = W / 2, ey = H * .16; x.fillStyle = '#c9a24a'; x.beginPath(); x.arc(ex, ey, 18 * s, 0, TAU); x.fill(); x.strokeStyle = '#5a3a26'; x.lineWidth = 2 * s; x.beginPath(); x.moveTo(ex, ey - 11 * s); x.lineTo(ex, ey + 10 * s); x.moveTo(ex - 11 * s, ey - 5 * s); x.lineTo(ex + 11 * s, ey - 5 * s); x.stroke(); x.beginPath(); x.arc(ex - 10 * s, ey + 2 * s, 4 * s, 0, Math.PI); x.arc(ex + 10 * s, ey + 2 * s, 4 * s, 0, Math.PI); x.stroke();
  // судья за трибуной
  const jx = W / 2, jy = H * .46, bang = RB.ph < .15 && T > 1 && T < 8.5;
  x.fillStyle = '#e6c09a'; x.beginPath(); x.arc(jx, jy - 22 * s, 11 * s, 0, TAU); x.fill();
  x.fillStyle = '#f2f2f2'; for (const k of [-1, 1]) for (let i = 0; i < 3; i++) { x.beginPath(); x.arc(jx + k * (10 + i * 1.5) * s, jy - 24 * s + i * 6 * s, 5 * s, 0, TAU); x.fill(); }
  x.fillStyle = '#151515'; x.fillRect(jx - 20 * s, jy - 11 * s, 40 * s, 30 * s);
  x.fillStyle = '#7a4a2a'; x.fillRect(W * .2, jy + 4 * s, W * .6, H * .2); x.fillStyle = '#8f5a34'; x.fillRect(W * .2, jy + 4 * s, W * .6, 5 * s);
  x.save(); x.translate(jx + 26 * s, jy + 2 * s); x.rotate(bang ? .3 : -.6); x.fillStyle = '#5a3418'; x.fillRect(-2 * s, -16 * s, 4 * s, 16 * s); x.fillRect(-7 * s, -20 * s, 14 * s, 6 * s); x.restore();
  if (bang) { x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(0, 0, W, H); }
  // герой на скамье, спиной к нам
  x.fillStyle = '#f2f2f2'; x.fillRect(W / 2 - 14 * s, H * .78, 28 * s, 26 * s); x.fillStyle = '#e0b08a'; x.beginPath(); x.arc(W / 2, H * .76, 9 * s, 0, TAU); x.fill(); x.fillStyle = '#e8423b'; x.fillRect(W / 2 - 10 * s, H * .72, 20 * s, 5 * s);
  const lines = [[0, trR('Дело: стрельба по прохожему на ровном месте.')], [1.8, trR('Подсудимый, вам есть что сказать?')], [3.2, SEA.said || !SEA.play ? trR('— Я вообще-то дом чинил…') : trR('J — ответить')], [5.2, trR('Приговор: 999 лет.')], [7, trR('Следующий!')]];
  let y = H * .64; x.textAlign = 'center';
  for (const [t0, str] of lines) if (T > t0) { seaTxt(x, str, W / 2, y + 2 * s, (str === lines[3][1] ? 13 : 9) * s, str === lines[3][1] ? '#ff6fb0' : '#fff'); y += 13 * s; }
}

function drawGame(mode, x, W, H, dt, big, hud) {
  if (EXTG[mode]) { H -= hud || 0; const X = extX(mode); if (X && X.draw(x, W, H, Math.min(dt, .1), big, { A, RB, GK, GKP, lo: lowfx(), tr: trR, snd, rbHit })) return; x.fillStyle = '#14101c'; x.fillRect(0, 0, W, H); x.fillStyle = '#ff6fb0'; x.textAlign = 'center'; setFont(x, `bold ${Math.max(8, W / 26) | 0}px system-ui,sans-serif`); x.fillText(trR('Загрузка…'), W / 2, H / 2); x.textAlign = 'left'; return; }
  if (mode === 'sea') { H -= hud || 0; const X = window.RoomSea; if (X && X.draw(x, W, H, Math.min(dt, .1), big, { A, RB, GK, GKP, lo: lowfx(), tr: trR, snd, rbHit })) return; seaFrame(x, W, H, Math.min(dt, .1), big); return; }
  if (mode === 'nest') { H -= hud || 0; nsFrame(x, W, H, Math.min(dt, .1)); GKP.clear(); return; }
  if (WALKS.includes(mode)) { const X = walkX(mode); H -= hud || 0; if (X) X.draw(x, W, H, Math.min(dt, .1), big, { A, RB, GK, GKP, lo: lowfx(), console: cfg.top === 'console' ? cfg.con : '' }); else { x.fillStyle = '#000'; x.fillRect(0, 0, W, H); } GKP.clear(); return; }
  H -= hud || 0; // MMO-сценке нужна нижняя панель умений — не прячем её под строку плеера
  const gw = big ? (lowfx() ? 240 : mode === 'fps' ? 480 : 320) : (lowfx() ? 120 : 160), gh = Math.max(60, Math.round(gw * H / W));
  const st = Math.min(dt, .1);
  if (mode === 'fps') { fpStep(st); fpDraw(gw, gh); } else if (mode === 'mmo') { mmoStep(st); mmoDraw(gw, gh); } else if (mode === 'fight') { fgStep(st); fgDraw(gw, gh); } else if (mode === 'slash') { slStep(st); slDraw(gw, gh); } else if (mode === 'tds') { tdStep(st); tdDraw(gw, gh); } else if (mode === 'quest') { quStep(st); quDraw(gw, gh); } else { rgStep(st * RB.tempo); rgDraw(gw, gh); }
  if (QT.on) { if (QT.g !== ({ fps: 'fps', slash: 'sl', tds: 'td' })[mode]) QT.on = false; else qtDraw(GB.x, GB.w, GB.h); }
  GKP.clear();
  x.imageSmoothingEnabled = mode === 'fps' && big && !lowfx(); x.imageSmoothingQuality = 'high';
  if (bongOn()) { // «поплыло»: строки картинки колышутся, зелёная дымка
    const sl = 8, t = performance.now() / 1000;
    for (let i = 0; i < sl; i++) { const sy = GB.h * i / sl, sh = GB.h / sl, off = Math.sin(t * 2.2 + i * .8) * W * .012; x.drawImage(GB.c, 0, sy, GB.w, sh, off, H * i / sl, W, H / sl + 1); }
    x.fillStyle = `rgba(90,255,120,${(.08 + .04 * Math.sin(t * 3)).toFixed(3)})`; x.fillRect(0, 0, W, H);
  } else x.drawImage(GB.c, 0, 0, W, H);
  x.imageSmoothingEnabled = true;
  if (cfg.top === 'console') { // те же игры на консоли, но в её цветах
    x.globalCompositeOperation = 'color'; x.fillStyle = cfg.con === 'blue' ? 'rgba(40,110,255,.16)' : 'rgba(40,230,100,.15)'; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'source-over';
  }
}

/* ================= главный цикл ================= */
let raf = 0, lastT = 0;
// Планировщик: у каждого холста свой интервал; за кадр рисуем не больше двух самых «просроченных»,
// чтобы работа не собиралась в один тяжёлый кадр (особенно в момент запуска трека).
// Если рисование стола в среднем дорогое — интервалы растягиваются сами.
const JOBS = {
  scr: { due: 0, run: dt => drawVis(C.scr, C.scrX, C.scr.width, C.scr.height, dt, false), ok: () => hasScr() && C.scrX && !(full && full.isConnected), fps: [30, 12] },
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
  hintStep(now);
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
  if (full && !full.classList.contains('st-idle')) { /*store-idle*/ const c = full.querySelector('canvas'); drawVis(c, c.getContext('2d'), c.width, c.height, dt, true); const sp = full.querySelector('.dk-fbar span'); if (sp) { const t = trR(VIS[visMode()] || GAMES[visMode()] || ''); if (sp.textContent !== t) sp.textContent = t; } if (!GAMES[visMode()] && playOn()) gameStopAll(); }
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
  else { cancelAnimationFrame(raf); raf = 0; closeFull(); closePan(); if (HINT.gl) { HINT.gl.remove(); HINT.gl = null; } }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && visible && !raf) { lastT = 0; raf = requestAnimationFrame(frame); } });

/* ================= мышь ================= */
function bindEl() {
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const t = e.target;
    if (t.closest('.dk-mon') || t.closest('.dk-sticky') || t.closest('.dk-hint')) { e.stopPropagation(); monClick(e); return; }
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
    // правый клик по монитору/телевизору (и по клавиатуре, геймпаду) — сразу играть во весь экран; убрать монитор можно только в панели «Стол»
    const tt = e.target; if (tt.closest('.dk-mon') || tt.closest('.dk-lapbase') || tt.closest('.dk-mbase') || tt.closest('.dk-crtback') || tt.closest('.dk-con') || tt.closest('.dk-sticky')) { e.preventDefault(); e.stopPropagation(); kbPlay(); return; }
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
  if (!hasScr()) return;
  try { if (window.RoomStore && RoomStore.kb && RoomStore.kb()) return; } catch (e) {} /*store-kb*/
  hintDone(); if (full) { const g = full.querySelector('.dk-gm'); if (g) g.remove(); full.classList.remove('menu'); }
  if (!GAMES[visMode()]) { cfg.vis = cfg.top === 'console' ? 'fight' : cfg.mon === 'crt' ? 'mmo' : 'fps'; saveCfg(); refreshPan(); }
  openFull(); gamePlay(true);
}
function plNext() { cfg.plCol = (cfg.plCol + 1) % PLCOL.length; saveCfg(); PL.flash = 1; snd('zap'); refreshPan(); if (typeof toast === 'function') toast(trR(PLCOL[cfg.plCol][1])); }
let monT = 0;
function monClick() { clearTimeout(monT); gameMenu(); } // обычный клик по экрану — сразу меню игр во весь экран (Денис 12:46: «сделай проще»)
/* ---- меню игр: крупные карточки, управление коротко, Esc — выход ---- */
const GICON = { fps: '🔫', plat: '🏃', mmo: '🧙', fight: '🥋', slash: '⚔️', tds: '🗡️', quest: '☢️', beach: '🏖️', forest: '🌲', nest: '🪆', station: '🚀', sea: '🌴' };
const GHELP = {
  fps: 'WASD — идти, мышь — целиться, ЛКМ — огонь, 1–5 — оружие, R — перезарядка',
  plat: '←/→ — бег, Пробел — прыжок, J или ЛКМ — огонь',
  mmo: '1–6 — умения, Пробел или ЛКМ — удар',
  fight: '←/→ — шаг, ↑ — прыжок, J — рука, K — нога, L — спецприём, S — блок',
  slash: '←/→ — бег, ↑ — прыжок, J или ЛКМ — удары, K или ПКМ — тяжёлый',
  tds: 'WASD — ходить, J или ЛКМ — удар, K или ПКМ — круговой',
  quest: 'WASD — ходить, Пробел или ЛКМ — стрелять и отвечать «да»',
  beach: 'WASD или стрелки — гулять',
  forest: 'WASD или стрелки — гулять',
  nest: 'Пробел — пауза, ←/→ — треки, ↑/↓ — громкость',
  station: 'W/S — идти, A/D — поворот, Пробел, J или ЛКМ — огонь',
  sea: 'WASD — ходить, J — чинить, K — стрелять, E — угнать машину (не надо)'
};
for (const k in EXTG) { GICON[k] = EXTG[k].icon || '🎮'; GHELP[k] = EXTG[k].help || ''; }
// игра «умерла» (в «Лачуге у моря» героя застрелили) — убрать её из меню до перезапуска приложения, файлы не трогаем
function gameGone(k) { if (!GAMES[k]) return; if (visMode() === k) { gameStopAll(); cfg.vis = 'auto'; VZ.flash = 1; } delete GAMES[k]; try { refreshPan(); } catch (e) {} if (full) setTimeout(() => { try { gameMenu(); } catch (e) {} }, 0); }
window.addEventListener('room-sea-dead', () => setTimeout(() => gameGone('sea'), 4200));
window.addEventListener('room-game-dead', e => gameGone(e.detail && e.detail.k));

const gmOpen = () => !!(full && full.querySelector('.dk-gm'));
function gameMenu() {
  if (!hasScr()) return;
  if (window.RoomStore && RoomStore.open) { try { if (RoomStore.open()) return; } catch (e) { console.error('room-store', e); } } /*store-menu*/
  snd('click'); hintDone();
  if (!full) openFull();
  gameStopAll();
  const old = full.querySelector('.dk-gm'); if (old) old.remove();
  const m = document.createElement('div'); m.className = 'dk-gm';
  const cur = visMode(), list = Object.keys(GAMES).filter(k => !WALKS.includes(k) || walkX(k));
  m.innerHTML = `<div class="dk-gmw"><button class="dk-gmx" data-g="x" title="${E(trR('Закрыть'))}">✕</button><h2>${E(trR('Во что сыграем?'))}</h2><div class="dk-gmg">${list.map(k => `<button class="dk-gmc${k === cur ? ' cur' : ''}" data-g="${k}"><b>${GICON[k] || '🎮'}</b><span>${E(trR(GAMES[k]))}</span><i>${E(trR(GHELP[k] || ''))}</i></button>`).join('')}<button class="dk-gmc vis" data-g="vis"><b>🎵</b><span>${E(trR('Просто музыка'))}</span><i>${E(trR('Красивая визуализация под трек'))}</i></button></div><p>${E(trR('Всё идёт под музыку: попадай в долю — урон больше.'))} · ${E(trR('Esc — выход'))}</p></div>`;
  m.addEventListener('pointerdown', e => e.stopPropagation());
  m.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); });
  m.addEventListener('click', e => {
    e.stopPropagation();
    const b = e.target.closest('[data-g]'); if (!b) return;
    const g = b.dataset.g;
    if (g === 'x') return closeFull();
    m.remove(); full.classList.remove('menu');
    if (g === 'vis') { if (GAMES[cfg.vis]) { cfg.vis = 'auto'; saveCfg(); } VZ.flash = 1; refreshPan(); snd('click'); return; }
    cfg.vis = g; saveCfg(); VZ.flash = 1; refreshPan(); gamePlay(true);
    if (g === 'fps' && !document.pointerLockElement) { const c = full.querySelector('canvas'); full._lockT = performance.now(); try { const r = c.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (er) {} }
  });
  full.appendChild(m); full.classList.add('menu');
}
/* ---- одноразовая подсказка над монитором: «Нажми, чтобы поиграть» ---- */
const HINT = { gl: null, at: 0 };
const hintWanted = () => { try { return localStorage.getItem('dkPlayHint') !== '1'; } catch (e) { return false; } };
function hintDone() {
  try { localStorage.setItem('dkPlayHint', '1'); } catch (e) {}
  if (el) el.querySelectorAll('.dk-hintw').forEach(h => h.remove());
  if (HINT.gl) { HINT.gl.remove(); HINT.gl = null; }
}
function scrBox() { return cfg.top === 'console' ? TV : MON[cfg.mon]; }
function hintHtml() {
  if (!hintWanted() || !cfg.on || !hasScr()) return '';
  const m = scrBox(); if (!m) return '';
  return at(m.x + m.w / 2, m.y - 8, m.z + 16, `<div class="dk-hint">▶ ${E(trR('Нажми, чтобы поиграть'))}</div>`, 'dk-hintw');
}
// в WebGL DOM стола скрыт: такая же подсказка поверх сцены, место — проекция точки над экраном (раз в 250 мс, без замеров DOM)
function hintStep(now) {
  if (!D3.on || !visible || !hintWanted() || !cfg.on || !hasScr() || full) { if (HINT.gl) { HINT.gl.remove(); HINT.gl = null; } return; }
  if (now - HINT.at < 250) return; HINT.at = now;
  const v = root && root.querySelector('.rm-view'), R = window.Room3D; if (!v || !R || !R.project) return;
  const m = scrBox(), c = R.project(m.x + m.w / 2, m.y - 8, m.z + 16); if (!c) return;
  if (!HINT.gl || !HINT.gl.isConnected) {
    HINT.gl = document.createElement('div'); HINT.gl.className = 'dk-hint gl'; HINT.gl.textContent = '▶ ' + trR('Нажми, чтобы поиграть');
    HINT.gl.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); gameMenu(); });
    v.appendChild(HINT.gl);
  }
  const l = Math.round(c[0]) + 'px', t = Math.round(c[1]) + 'px';
  if (HINT.gl.style.left !== l) HINT.gl.style.left = l; if (HINT.gl.style.top !== t) HINT.gl.style.top = t;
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
    ${cfg.top === 'board' ? `<h4>${E('Набор фигурок')}</h4>${opt('board', BOARDS)}` : cfg.top === 'console' ? `<h4>${E('Консоль')}</h4>${opt('con', CONS)}` : `<h4>${E('Монитор')}</h4>${opt('mon', MONS)}`}
    ${hasScr() ? `<h4>${E('Визуализация')}</h4>${opt('vis', Object.assign({ auto: 'Сама по трекам' }, VIS))}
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
    <p class="pan-tip">${E(trR('Все игры идут под музыку: жми в долю — урон и комбо больше, темп игры следует за треком. Шутер: клинок — K, Shift или правая кнопка, отбивает выстрелы врагов в такт. Файтинг: J — рука, K — нога, L — спецприём, S — блок. Слэшер: J — серия ударов, K — круговой удар, S — перекат, E — ярость.'))}</p>
    <p class="pan-tip">${E(trR('Шутер: 1–5 — оружие, R — перезарядка (R ещё раз точно в долю — мгновенно). Поверженного босса добей вблизи: жми показанные кнопки в такт, потом долби J.'))}</p>
    ${cfg.top === 'console' ? `<p class="pan-tip">${E(trR('Клик по геймпаду — поиграть самому в игру с телевизора.'))}</p>` : ''}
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
    else if (cfg.top === 'console') d3Console(T, R, g, M, MB, TX, BX, PLN, pick);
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
  pick(G, { down: e => { if (e.button === 2) return kbPlay(); },
    click: e => { if (e.button) return; const now = performance.now(); if (now - D3.lastMon < 320) { clearTimeout(monT); openFull(); D3.lastMon = 0; } else { D3.lastMon = now; monClick(); } } });
}
function d3Console(T, R, g, M, MB, TX, BX, PLN, pick) {
  const m = TV, blue = cfg.con === 'blue', G = new T.Group(); g.add(G);
  for (const fx of [26, m.w - 34]) BX(m.x + fx, m.y + m.h - 2, m.z - 10, 8, D.y - m.y - m.h + 2, 22, M(0x1c1c22), G);
  BX(m.x, m.y, m.z, m.w, m.h, 7, [M(0x121216), M(0x121216), M(0x121216), M(0x121216), M(0x08080a), M(0x1d1d24)], G);
  D3.objs.scr = PLN(m.x + 5, m.y + 5, m.z + 7.2, m.w - 10, m.h - 12, C.scr ? MB({ map: TX(C.scr) }) : MB({ color: 0 }), G);
  const c = CON, w1 = M(blue ? 0xe8e9ee : 0x111312), w2 = M(blue ? 0x16171c : 0x0d0f0e);
  BX(c.x, D.y - c.h, c.z, c.w, c.h, c.d, w1, G);
  if (blue) BX(c.x + c.w * .4, D.y - c.h - .3, c.z - .2, c.w * .2, c.h + .3, c.d + .4, w2, G);
  else { const cg = new T.CircleGeometry(10, 24); D3.geos.push(cg); const v = new T.Mesh(cg, MB({ color: 0x14ff6a })); v.rotation.x = -Math.PI / 2; R.at(v, c.x + c.w / 2, D.y - c.h - .3, c.z + c.d / 2); G.add(v); D3.objs.conV = v; }
  D3.objs.conLed = PLN(c.x + (blue ? 6 : c.w / 2 - 10), D.y - c.h + (blue ? c.h - 3 : 5), c.z + c.d + .3, blue ? c.w - 12 : 20, 1.6, MB({ color: blue ? 0x3a8aff : 0x14ff6a }), G);
  const pc = el.querySelector('.dk-padc'); if (pc) { D3.objs.pad = PLN(PAD.x, D.y - .6, PAD.z, PAD.w, PAD.d, MB({ map: TX(pc), transparent: true }), G, true); pick(D3.objs.pad, { down: e => { if (e.button === 0 || e.button === 2) kbPlay(); } }); }
  pick(G, { down: e => { if (e.button === 2) kbPlay(); }, click: e => { if (e.button) return; const now = performance.now(); if (now - D3.lastMon < 320) { clearTimeout(monT); openFull(); D3.lastMon = 0; } else { D3.lastMon = now; monClick(); } } });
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
  // в WebGL невидимые DOM-грани тумбы (нужны уголку для наклеек) лежат поверх канваса и съедают клики:
  // чашка на тумбе и клубок кота переставали нажиматься (1.5.9). Пропускаем такой клик к 3D-объекту под ним.
  const thru = kind => e => {
    if (e._dk || !D3.on || !R.hitAt || !e.target || !e.target.closest) return;
    const t = e.target; if (t.closest('.rm-st') || !t.closest('.rm-cab > .bx > .f')) return;
    if (kind === 'down' && e.button !== 0) return;
    const h = R.hitAt(e.clientX, e.clientY); if (!h || !h.p.h[kind]) return;
    e._dk = 1; e.stopPropagation(); h.p.h[kind](e, h.hit);
  };
  v.addEventListener('pointerdown', thru('down'), true); v.addEventListener('click', thru('click'), true);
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
  _sx: () => ({ GAMES, GICON, GHELP, EXTG, WALKS, cfg: () => cfg, saveCfg, full: () => full, openFull, closeFull, gamePlay, gameStopAll, visMode, playOn, snd, hasScr, hintDone, refreshPan, flash: () => { VZ.flash = 1; } }), /*store-sx*/
  surfaces: deskSurfaces, obstacles: deskObstacles, fishSpot, scare,
  feed: () => feed(rnd(20, TW - 20)),
  audio: () => ({ bass: A.bass, level: A.level, beat: A.beat, playing: A.playing, hue: A.hue, kick: A.kick, hat: A.hat, beatEnv: A.beatEnv, treb: A.treb }),
  setVis: v => { if (VIS[v] || GAMES[v] || v === 'auto') { if (playOn()) gameStopAll(); cfg.vis = v; saveCfg(); VZ.flash = 1; refreshPan(); } },
  cfg: () => Object.assign({}, cfg),
  clockDraw3d, d3: () => { let n = 0; if (D3.g) D3.g.traverse(o => { if (o.isMesh && o.visible) n++; }); return { on: D3.on, objs: D3.g ? D3.g.children.length : 0, meshes: n }; },
  clockMenu: e => clockMenu(e || { clientX: innerWidth - 200, clientY: 120 }), setClock,
  full: on => { if (on === false) closeFull(); else openFull(); }, play: on => gamePlay(on !== false), game: () => ({ td: TD.init ? { play: TD.play, wave: TD.wave, hp: Math.round(TD.h.hp), en: TD.en.length, score: TD.score, combo: TD.combo || 0 } : null, qu: QU.init ? { play: QU.play, n: QU.n, st: QU.st, kills: QU.kills, caps: QU.caps, lvl: QU.lvl, hp: Math.round(QU.h.hp), dlg: !!QU.dlg, en: QU.en.length } : null, sl_loop: SL.loop || 0, fg: FG.init ? { play: FG.play, lvl: FG.lvl, round: FG.round, state: FG.state, hp: FG.f.map(f => Math.round(f.hp)), wins: FG.f.map(f => f.wins), timer: Math.round(FG.timer) } : null, sl: SL.init ? { play: SL.play, room: SL.room, hp: Math.round(SL.h.hp), x: Math.round(SL.h.x), en: SL.en.length, score: SL.score, win: SL.win > 0, combo: SL.combo || 0 } : null, fp: FP.p ? { play: FP.play, lvl: FP.lvl, hp: Math.round(FP.p.hp), x: +FP.p.x.toFixed(1), y: +FP.p.y.toFixed(1), w: FP.p.w, ents: FP.ents.length, dist: Math.floor((FP.far - FP.x0) * 2), boss: FP.ents.some(e => e.type === 'boss' && e.hp > 0), score: FP.score, combo: FP.combo, maxCombo: FP.maxCombo, shots: FP.shots.filter(s => s.bt).length } : null, mmo: { play: MMO.play, lvl: MMO.lvl, hp: +MMO.hp.toFixed(2), kills: MMO.kills, gold: MMO.gold, dead: MMO.dead > 0 }, play: RG.play, score: RG.score, hp: RG.hero && RG.hero.hp, x: RG.hero && +RG.hero.x.toFixed(1), w: RG.hero && RG.hero.w, ents: RG.ents.length, boss: !!(RG.arena && RG.arena.on), nb: RG.nextBoss, ar: RG.arena && RG.arena.x0, bh: (RG.ents.find(e => e.type === "boss") || {}).hp }),
  cost: () => ({ jobs: Object.fromEntries(Object.entries(JOBS).map(([k, j]) => [k, +(j.ms || 0).toFixed(2)])), ms: +cost.toFixed(2), slow: +slow.toFixed(2), ext: performance.now() - extFrame < 250 })
};
// кот может загрузиться позже — дадим ему место у аквариума
window.addEventListener('room-cat', catSpots);
setTimeout(catSpots, 2000);
})();
