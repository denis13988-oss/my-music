/* «Торсо» — демо для монитора на столе музыкального уголка (WebGL, three.js).
   Концепт будущей отдельной игры Дениса: Торсо — биоробот-ветеран, которую Северный Директорат
   отправил на заражённую станцию «Колыбель-9» на убой. Здесь: экраны с героями и миром и бесконечный
   бег по коридорам станции со стрельбой по сплёткам под музыку. Конечности отрываются: без ноги
   прыгаешь, без обеих ползёшь, без руки стреляешь одной. После гибели станция переносит сознание
   в другое тело. Тряски камеры нет.
   Интерфейс для room-desk.js (хук EXTG): window.RoomTorso = { draw(ctx2d, W, H, dt, big, env), play, setPlay(on), ready, dispose() }.
   Всё своё: название, станция, героиня, монстры, тексты. */
(() => {
'use strict';
if (window.RoomTorso) return;
const TAU = Math.PI * 2, PI = Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.random() * a.length | 0], smooth = t => t * t * (3 - 2 * t), sat = t => clamp(t, 0, 1);
const angD = (a, b) => { let d = (b - a) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; };
const dampA = (a, b, k) => a + angD(a, b) * k;
let T = null, E = null; // three.js и окружение от стола (A, RB, GK, GKP, tr, snd, rbHit, lo)
const LISTEN = []; // слушатели, которые надо снять в dispose()
function on(tg, ev, fn, o) { tg.addEventListener(ev, fn, o); LISTEN.push([tg, ev, fn, o]); }
const tr = s => (E && E.tr ? E.tr(s) : s);
const tf = (s, ...a) => { let r = tr(s); a.forEach((v, i) => { r = r.split('{' + i + '}').join(v); }); return r; };
const beat = () => { try { return E && E.rbHit ? E.rbHit() : 0; } catch (e) { return 0; } };
const KEY = c => !!(E && E.GK && E.GK.has(c)), PRESS = c => !!(E && E.GKP && E.GKP.has(c));
const AU = () => (E && E.A) || { playing: false, bass: 0, kick: 0, hat: 0, beatEnv: 0, level: 0 };
const SND = k => { try { sfx(k); } catch (e) {} };

/* ---------- загрузка three.js (в CSS-режиме уголка его ещё нет) ---------- */
let loadState = 'idle';
function needThree() {
  if (window.THREE) { T = window.THREE; return true; }
  if (loadState === 'idle') { loadState = 'loading'; const s = document.createElement('script'); s.src = '/three.min.js'; s.onload = () => { T = window.THREE; loadState = 'ok'; }; s.onerror = () => { loadState = 'fail'; }; document.head.appendChild(s); }
  return false;
}

/* ---------- мышь: прицел в полноэкранной игре ---------- */
const MS = { x: 0, y: 0, t: -1e9 };
on(document, 'mousemove', e => { MS.x = e.clientX; MS.y = e.clientY; MS.t = performance.now(); }, { passive: true });

/* ---------- детерминированный рандом для мира ---------- */
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

/* ---------- пиксельные текстуры на канвасе ---------- */
function cvs(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
function ctex(c, rep) { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.magFilter = T.NearestFilter; t.minFilter = T.NearestMipmapNearestFilter; t.wrapS = t.wrapT = T.RepeatWrapping; if (rep) t.repeat.set(rep[0], rep[1]); return t; }
const hex = (r, g, b) => `rgb(${r | 0},${g | 0},${b | 0})`;
function noiseFill(g, w, h, base, amp, r) { const d = g.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) { const n = (r() - .5) * amp; d.data[i] = clamp(base[0] + n, 0, 255); d.data[i + 1] = clamp(base[1] + n, 0, 255); d.data[i + 2] = clamp(base[2] + n * 1.1, 0, 255); d.data[i + 3] = 255; } g.putImageData(d, 0, 0); }
const TX = {};
function makeTextures() {
  const r = rng(77);
  // пол из рифлёных стальных плит
  TX.floorMetal = cvs(32, 32, (g, w, h) => { noiseFill(g, w, h, [70, 76, 82], 18, r); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h); g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(1, 1, w - 1, 1);
    for (let y = 3; y < h; y += 6) for (let x = (y % 12 ? 2 : 5); x < w; x += 6) { g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x, y, 2, 1); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x, y + 1, 2, 1); }
    g.fillStyle = 'rgba(40,30,20,.35)'; for (let i = 0; i < 6; i++) g.fillRect(r() * w | 0, r() * h | 0, 2 + r() * 4 | 0, 1); });
  // кафель медпункта и столовой
  TX.floorTile = cvs(32, 32, (g, w, h) => { noiseFill(g, w, h, [150, 160, 158], 12, r); g.fillStyle = 'rgba(30,40,40,.5)'; for (let i = 0; i < w; i += 8) { g.fillRect(i, 0, 1, h); g.fillRect(0, i, w, 1); }
    g.fillStyle = 'rgba(90,70,50,.18)'; for (let i = 0; i < 10; i++) g.fillRect(r() * w | 0, r() * h | 0, 1 + r() * 3 | 0, 1 + r() * 2 | 0); });
  // линолеум жилого блока
  TX.floorLino = cvs(32, 32, (g, w, h) => { noiseFill(g, w, h, [96, 62, 48], 14, r); g.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < h; i += 16) g.fillRect(0, i, w, 1); g.fillStyle = 'rgba(255,220,180,.06)'; for (let i = 0; i < 30; i++) g.fillRect(r() * w | 0, r() * h | 0, 2, 1); });
  // бетон с инеем
  TX.floorIce = cvs(32, 32, (g, w, h) => { noiseFill(g, w, h, [120, 136, 150], 20, r); g.fillStyle = 'rgba(230,245,255,.35)'; for (let i = 0; i < 40; i++) g.fillRect(r() * w | 0, r() * h | 0, 1 + r() * 3 | 0, 1); });
  // стены: панели с заклёпками, нижняя полоса
  const wall = (base, stripe) => cvs(32, 32, (g, w, h) => { noiseFill(g, w, h, base, 14, r); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(0, 0, 1, h); g.fillRect(16, 0, 1, h);
    g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(1, 0, 1, h); g.fillRect(17, 0, 1, h); g.fillStyle = stripe; g.fillRect(0, 24, w, 4); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 28, w, 1);
    g.fillStyle = 'rgba(0,0,0,.5)'; for (const x of [3, 13, 19, 29]) { g.fillRect(x, 3, 1, 1); g.fillRect(x, 20, 1, 1); }
    g.fillStyle = 'rgba(60,40,30,.25)'; for (let i = 0; i < 4; i++) { const x = r() * w | 0; g.fillRect(x, 18 + r() * 6 | 0, 1, 4 + r() * 6 | 0); } });
  TX.floorGrate = cvs(32, 32, (g, w, h) => { noiseFill(g, w, h, [40, 44, 50], 10, r); g.fillStyle = 'rgba(0,0,0,.7)'; for (let y = 2; y < h; y += 4) for (let x = 2; x < w; x += 4) g.fillRect(x, y, 2, 2); g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h); });
  TX.floorSoil = cvs(32, 32, (g, w, h) => { noiseFill(g, w, h, [62, 46, 34], 26, r); g.fillStyle = 'rgba(90,140,60,.35)'; for (let i = 0; i < 30; i++) g.fillRect(r() * w | 0, r() * h | 0, 1, 2); g.fillStyle = 'rgba(0,0,0,.2)'; for (let i = 0; i < 10; i++) g.fillRect(r() * w | 0, r() * h | 0, 3, 1); });
  TX.meat = cvs(32, 32, (g, w, h) => { noiseFill(g, w, h, [120, 52, 54], 40, r); for (let i = 0; i < 26; i++) { g.fillStyle = r() < .5 ? 'rgba(60,10,14,.6)' : 'rgba(210,150,140,.35)'; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 3, 0, TAU); g.fill(); } g.strokeStyle = 'rgba(40,0,6,.5)'; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(r() * w, r() * h); g.quadraticCurveTo(r() * w, r() * h, r() * w, r() * h); g.stroke(); } });
  TX.stars = cvs(64, 32, (g, w, h) => { g.fillStyle = '#02030a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 70; i++) { const b = 120 + r() * 135; g.fillStyle = hex(b, b, b + 20); g.fillRect(r() * w | 0, r() * h | 0, 1, 1); } const gr = g.createRadialGradient(48, 26, 0, 48, 26, 22); gr.addColorStop(0, 'rgba(90,140,255,.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  TX.poster = cvs(16, 24, (g, w, h) => { g.fillStyle = '#8a1a1a'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8d8b0'; g.fillRect(2, 2, 12, 12); g.fillStyle = '#1a1a1a'; g.fillRect(5, 4, 6, 7); g.fillRect(4, 11, 8, 3); g.fillStyle = '#e8d8b0'; for (let y = 16; y < 22; y += 2) g.fillRect(2, y, 12, 1); });
  TX.wallLab = wall([168, 174, 176], '#3a5a6a');
  TX.wallGrey = wall([88, 96, 104], '#5a1a1e');
  TX.wallGreen = wall([78, 104, 96], '#2c3e3a');
  TX.wallCream = wall([150, 140, 118], '#6a5038');
  TX.wallDark = wall([52, 56, 64], '#3a1416');
  // ящики, дерево, металл с краской
  TX.crate = cvs(16, 16, (g, w, h) => { noiseFill(g, w, h, [110, 84, 52], 22, r); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h); g.fillRect(0, 15, w, 1); g.fillRect(15, 0, 1, h); g.fillRect(0, 7, w, 1); g.fillStyle = 'rgba(255,230,180,.12)'; g.fillRect(1, 1, 14, 1); });
  TX.paint = cvs(16, 16, (g, w, h) => { noiseFill(g, w, h, [180, 180, 180], 16, r); g.fillStyle = 'rgba(0,0,0,.2)'; for (let i = 0; i < 5; i++) g.fillRect(r() * w | 0, r() * h | 0, 2, 1); });
  TX.screen = cvs(16, 16, (g, w, h) => { g.fillStyle = '#0a1c14'; g.fillRect(0, 0, w, h); g.fillStyle = '#3cff9a'; for (let y = 2; y < h; y += 3) g.fillRect(2, y, 3 + r() * 10 | 0, 1); });
  TX.cloth = cvs(16, 16, (g, w, h) => { noiseFill(g, w, h, [90, 96, 110], 20, r); g.fillStyle = 'rgba(0,0,0,.2)'; for (let y = 0; y < h; y += 2) g.fillRect(0, y, w, 1); });
  TX.snow = cvs(64, 64, (g, w, h) => { g.clearRect(0, 0, w, h); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  TX.flare = cvs(32, 32, (g, w, h) => { const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(.3, 'rgba(255,190,80,.8)'); gr.addColorStop(1, 'rgba(255,120,20,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  TX.paper = cvs(16, 16, (g, w, h) => { g.fillStyle = '#d8d2bd'; g.fillRect(0, 0, w, h); g.fillStyle = '#6a6458'; for (let y = 3; y < 14; y += 2) g.fillRect(2, y, 6 + r() * 6 | 0, 1); });
}

/* ---------- музыка → напряжение ---------- */
const MU = { agg: 1, heavy: 0, kick: 0, beatN: -1, onBeat: 0 };
function musicStep(dt) {
  const a = AU(), pl = a.playing ? 1 : 0, heavy = pl * clamp((a.bass || 0) * .9 + (a.level || 0) * .5 - .25, 0, 1);
  MU.heavy = lerp(MU.heavy, heavy, 1 - Math.exp(-dt * .8)); MU.kick = pl * (a.kick || 0); MU.agg = 1 + MU.heavy * .55;
  const rb = E && E.RB; MU.onBeat = 0; if (rb && pl && rb.n !== MU.beatN) { MU.beatN = rb.n; MU.onBeat = 1; }
}

/* ---------- частицы ---------- */
function part(x, y, z, vx, vy, vz, life, col, grav) { const P = R.parts; if (P.list.length >= P.n) P.list.shift(); P.list.push({ x, y, z, vx, vy, vz, life, max: life, col, grav: grav == null ? 9 : grav }); }
function burst(p, n, col, sp, up, grav, life) { for (let i = 0; i < n; i++) part(p.x, p.y, p.z, rnd(-sp, sp), rnd(0, up), rnd(-sp, sp), rnd(.4, 1) * (life || .8), col, grav); }
function partsStep(dt) {
  const P = R.parts, pos = P.pts.geometry.attributes.position, col = P.pts.geometry.attributes.color;
  for (let i = P.list.length - 1; i >= 0; i--) { const q = P.list[i]; q.life -= dt; if (q.life <= 0) { P.list.splice(i, 1); continue; } q.vy -= q.grav * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < .02) { q.y = .02; q.vy *= -.3; q.vx *= .6; q.vz *= .6; } }
  for (let i = 0; i < P.n; i++) { const q = P.list[i]; if (q) { pos.array[i * 3] = q.x; pos.array[i * 3 + 1] = q.y; pos.array[i * 3 + 2] = q.z; const f = Math.min(1, q.life / q.max * 2); col.array[i * 3] = q.col[0] * f; col.array[i * 3 + 1] = q.col[1] * f; col.array[i * 3 + 2] = q.col[2] * f; } else pos.array[i * 3 + 1] = -99; }
  pos.needsUpdate = col.needsUpdate = true;
}
const C_ICE = [.62, .3, .3], C_ICH = [.32, .02, .04], C_FIRE = [1, .55, .15], C_SPARK = [1, .85, .5], C_BRASS = [.8, .6, .2];

/* ---------- ввод ---------- */
const IN = { mx: 0, mz: 0, run: 0, aim: 0, fire: 0, rel: 0, use: 0, kick: 0, dodge: 0, heal: 0, inv: 0, map: 0, w1: 0, w2: 0, w3: 0, mouseAim: null, rot: 0, any: 0 };
function readInput() {
  const k = KEY, p = PRESS;
  IN.mx = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0); IN.mz = (k('KeyS') || k('ArrowDown') ? 1 : 0) - (k('KeyW') || k('ArrowUp') ? 1 : 0);
  IN.run = k('ShiftLeft'); IN.aim = k('Mouse2') || k('KeyK') || k('ControlLeft') || k('ControlRight'); IN.fire = p('Mouse0') || p('KeyJ') || (IN.aim && p('Space'));
  IN.rel = p('KeyR'); IN.use = p('KeyE'); IN.kick = p('KeyF'); IN.dodge = !IN.aim && p('Space'); IN.heal = p('KeyX'); IN.inv = p('Tab') || p('KeyI'); IN.map = p('KeyQ');
  IN.w1 = p('Digit1'); IN.w2 = p('Digit2'); IN.w3 = p('Digit3');
  IN.mash = p('Space') || p('KeyJ') || p('KeyE') || p('KeyF') || p('Mouse0');
  IN.mouseAim = (E.big && performance.now() - MS.t < 2500) ? mouseGround() : null;
  IN.rot = IN.aim ? IN.mx : 0;
}
function mouseGround() { // точка на полу под мышкой (на высоте пояса)
  const cv = E.cv; if (!cv || !R) return null; const rc = cv.getBoundingClientRect(); if (!rc.width) return null;
  const nx = (MS.x - rc.left) / rc.width * 2 - 1, ny = -(((MS.y - rc.top) / (rc.height * (E.hFrac || 1))) * 2 - 1);
  if (Math.abs(nx) > 1.2 || Math.abs(ny) > 1.2) return null;
  R.ray.setFromCamera({ x: nx, y: ny }, R.cam); const o = R.ray.ray.origin, d = R.ray.ray.direction; if (Math.abs(d.y) < 1e-4) return null; const t = (1.1 - o.y) / d.y; if (t < 0) return null;
  return { x: o.x + d.x * t, z: o.z + d.z * t };
}

/* ---------- постройка сцены ---------- */
let R = null; // всё, что про рендер: renderer, scene, камеры, свет, комнаты
const MAT = {};
function lam(o) { return new T.MeshLambertMaterial(o); }
function mats() {
  makeTextures();
  for (const k of ['floorMetal', 'floorTile', 'floorLino', 'floorIce', 'floorGrate', 'floorSoil', 'wallGrey', 'wallGreen', 'wallCream', 'wallDark', 'wallLab']) MAT[k] = lam({ map: ctex(TX[k]) });
  MAT.crate = lam({ map: ctex(TX.crate) });
  MAT.paint = lam({ map: ctex(TX.paint), color: '#8a96a0' });
  MAT.red = lam({ map: ctex(TX.paint), color: '#8a2a2a' });
  MAT.green = lam({ map: ctex(TX.paint), color: '#4a6a58' });
  MAT.dark = lam({ color: '#25282e' });
  MAT.black = lam({ color: '#0c0d10' });
  MAT.wood = lam({ map: ctex(TX.crate), color: '#9a7a5a' });
  MAT.cloth = lam({ map: ctex(TX.cloth) });
  MAT.white = lam({ map: ctex(TX.paint), color: '#d8dcd8' });
  MAT.metal = lam({ map: ctex(TX.paint), color: '#6c747c' });
  MAT.rust = lam({ map: ctex(TX.paint), color: '#7a5038' });
  MAT.snow = lam({ color: '#dfeaf5' });
  MAT.screen = new T.MeshBasicMaterial({ map: ctex(TX.screen) });
  MAT.glow = new T.MeshBasicMaterial({ color: '#ffe0a0' });
  MAT.glowR = new T.MeshBasicMaterial({ color: '#ff2a2a' });
  MAT.glowG = new T.MeshBasicMaterial({ color: '#3aff8a' });
  MAT.glowB = new T.MeshBasicMaterial({ color: '#7ad0ff' });
  MAT.glass = new T.MeshLambertMaterial({ color: '#9fd8ff', transparent: true, opacity: .22, depthWrite: false });
  MAT.paper = lam({ map: ctex(TX.paper) });
  MAT.meat = lam({ map: ctex(TX.meat) }); MAT.meatD = lam({ map: ctex(TX.meat), color: '#8a6a6a' });
  MAT.stars = new T.MeshBasicMaterial({ map: ctex(TX.stars) }); MAT.poster = lam({ map: ctex(TX.poster) });
  MAT.leaf = lam({ color: '#4a8a3a' }); MAT.leafL = lam({ color: '#7ac85a', emissive: '#1a3a10' }); MAT.podG = new T.MeshLambertMaterial({ color: '#7affd8', transparent: true, opacity: .3, emissive: '#1a6a5a', depthWrite: false });
  MAT.ice = lam({ color: '#bfe6ff', emissive: '#1a3a55' });
}
const geoBox = new Map();
const TIERCOL = i => lmat(['#c9b8ac', '#4a5058', '#6a1a20', '#8a7a6a'][i % 4]);
function bx(w, h, d) { const k = w + ',' + h + ',' + d; let g = geoBox.get(k); if (!g) { g = new T.BoxGeometry(w, h, d); geoBox.set(k, g); } return g; }
function box(par, w, h, d, m, x, y, z, ry) { const o = new T.Mesh(bx(w, h, d), m); o.position.set(x, y, z); if (ry) o.rotation.y = ry; o.castShadow = o.receiveShadow = true; par.add(o); return o; }
function cyl(par, rt, rb, h, m, x, y, z, seg) { const o = new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg || 8), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; par.add(o); return o; }

// реквизит: строит группу, rot — четверти оборота
function prop(room, t, x, z, rot) {
  const g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = (rot || 0) * PI / 2; room.g.add(g);
  const P = (w, h, d, m, px, py, pz) => box(g, w, h, d, m, px, py, pz);
  switch (t) {
    case 'locker': P(.7, 2, .55, MAT.paint, 0, 1, 0); P(.02, 1.7, .5, MAT.dark, .36, 1.05, 0); P(.06, .2, .04, MAT.black, .37, 1.1, .15); break;
    case 'bench': P(.45, .08, 1.6, MAT.wood, 0, .45, 0); P(.4, .45, .08, MAT.metal, 0, .22, -.7); P(.4, .45, .08, MAT.metal, 0, .22, .7); break;
    case 'crate': P(.9, .9, .9, MAT.crate, 0, .45, 0); break;
    case 'radio': { P(1.8, .9, .6, MAT.green, 0, .45, 0); P(1.7, .55, .5, MAT.dark, 0, 1.18, -.04); const s = P(.5, .3, .02, MAT.screen, -.4, 1.2, .22); for (let i = 0; i < 4; i++) P(.08, .08, .04, i === 0 ? MAT.glowR : MAT.glowG, .2 + i * .16, 1.1, .23); P(.04, 1.4, .04, MAT.metal, .7, 2.1, -.1); room.radioScr = s; room.radio = g; break; }
    case 'box': P(1.1, .6, .7, MAT.red, 0, .3, 0); P(1.12, .08, .72, MAT.dark, 0, .64, 0); P(.2, .06, .04, MAT.metal, 0, .5, .36); break;
    case 'console': P(.8, .9, 1.8, MAT.metal, 0, .45, 0); P(.6, .5, 1.6, MAT.dark, -.1, 1.1, 0); P(.02, .3, .5, MAT.screen, .21, 1.15, -.4); P(.02, .3, .5, MAT.screen, .21, 1.15, .4); break;
    case 'chair': P(.45, .06, .45, MAT.wood, 0, .45, 0); P(.45, .5, .06, MAT.wood, 0, .72, -.2); for (const [a, b] of [[-.18, -.18], [.18, -.18], [-.18, .18], [.18, .18]]) P(.04, .45, .04, MAT.metal, a, .22, b); break;
    case 'shelf': P(.45, 1.9, 1.6, MAT.wood, 0, .95, 0); for (let i = 0; i < 4; i++) { P(.3, .25, .3, MAT.crate, 0, .3 + i * .45, -.4 + (i % 2) * .6); P(.25, .2, .2, MAT.paint, 0, .25 + i * .45, .4); } break;
    case 'heater': P(.6, .7, .2, MAT.white, 0, .35, 0); for (let i = 0; i < 5; i++) P(.06, .6, .22, MAT.paint, -.24 + i * .12, .35, 0); break;
    case 'rug': { const m = new T.Mesh(new T.PlaneGeometry(2.4, 1.6), lam({ map: ctex(TX.cloth), color: '#8a3a32' })); m.rotation.x = -PI / 2; m.position.y = .015; m.receiveShadow = true; g.add(m); break; }
    case 'pipe': cyl(g, .15, .15, 3, MAT.rust, 0, 1.5, 0, 6); P(.36, .1, .36, MAT.metal, 0, 2.2, 0); P(.36, .1, .36, MAT.metal, 0, .6, 0); break;
    case 'barrel': cyl(g, .33, .33, 1, MAT.rust, 0, .5, 0, 8); cyl(g, .34, .34, .05, MAT.dark, 0, .75, 0, 8); break;
    case 'body': { // замёрзший труп в куртке
      const b = new T.Group(); b.position.y = .14; g.add(b); box(b, .5, .28, 1.1, MAT.cloth, 0, 0, 0); box(b, .26, .22, .26, MAT.white, 0, .02, .66); box(b, .16, .14, .6, MAT.cloth, .3, -.04, .2).rotation.y = .4; box(b, .18, .16, .7, MAT.dark, -.1, -.05, -.85);
      box(g, .9, .02, .6, lam({ color: '#2a0d10' }), .1, .015, .3); break; }
    case 'bed': P(1, .4, 2, MAT.metal, 0, .2, 0); P(.95, .15, 1.9, MAT.white, 0, .47, 0); P(.6, .12, .3, MAT.white, 0, .6, -.75); break;
    case 'cabinet': P(1.1, 1.8, .45, MAT.white, 0, .9, 0); P(1, .7, .02, MAT.glass, 0, 1.4, .23); P(.2, .1, .02, MAT.glowR, 0, 1.75, .23); break;
    case 'table': P(1.4, .06, .9, MAT.metal, 0, .78, 0); for (const [a, b] of [[-.6, -.38], [.6, -.38], [-.6, .38], [.6, .38]]) P(.05, .78, .05, MAT.dark, a, .39, b); break;
    case 'sink': P(.6, .85, .9, MAT.white, 0, .42, 0); P(.4, .06, .6, MAT.dark, .04, .86, 0); break;
    case 'curtain': P(.05, 2, 2.2, lam({ color: '#6a8f8a', transparent: true, opacity: .75 }), 0, 1.1, 0); break;
    case 'ltable': P(3, .06, 1.1, MAT.wood, 0, .76, 0); P(3, .05, .3, MAT.wood, 0, .45, .75); P(3, .05, .3, MAT.wood, 0, .45, -.75); for (const a of [-1.3, 1.3]) P(.06, .76, .9, MAT.metal, a, .38, 0);
      for (let i = 0; i < 4; i++) P(.18, .05, .18, MAT.white, -1.1 + i * .7, .81, (i % 2 ? .25 : -.2)); break;
    case 'stove': P(.9, .9, 1.2, MAT.metal, 0, .45, 0); P(.92, .04, 1.22, MAT.dark, 0, .92, 0); cyl(g, .18, .18, .25, MAT.dark, 0, 1.06, -.25, 8); break;
    case 'fridge': P(.9, 2, .9, MAT.white, 0, 1, 0); P(.02, .4, .06, MAT.dark, .46, 1.3, .3); break;
    case 'rack': P(.6, 2.2, 2.2, MAT.metal, 0, 1.1, 0); for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) if ((i + j) % 3) P(.4, .35, .5, (i + j) % 2 ? MAT.crate : MAT.green, 0, .25 + i * .55, -.7 + j * .7); break;
    case 'bunk': for (const y of [.4, 1.4]) { P(1, .12, 2, MAT.metal, 0, y, 0); P(.95, .14, 1.9, MAT.cloth, 0, y + .12, 0); } for (const [a, b] of [[-.46, -.96], [.46, -.96], [-.46, .96], [.46, .96]]) P(.05, 1.6, .05, MAT.dark, a, .8, b); break;
    case 'gen': { P(2.6, 1.6, 2, MAT.green, 0, .8, 0); cyl(g, .5, .5, 2, MAT.metal, -.6, 1.7, 0, 8).rotation.x = PI / 2; P(.4, .3, .05, MAT.glowR, .9, 1.3, 1.01); room.gens = room.gens || []; room.gens.push(g); break; }
    case 'panel': { P(.35, 2, 2, MAT.metal, 0, 1, 0); room.breakers = []; for (let i = 0; i < 3; i++) { P(.06, .3, .3, MAT.dark, .2, 1.2, -.6 + i * .6); room.breakers.push(P(.08, .1, .1, MAT.glowR, .25, 1.3, -.6 + i * .6)); } room.fuseSlot = P(.08, .22, .12, MAT.dark, .22, .6, 0); break; }
    case 'tank': cyl(g, .7, .7, 2.4, MAT.rust, 0, 1.2, 0, 10); break;
    case 'mast': { // антенна-мачта, сердце сигнала
      cyl(g, 1.2, 1.4, .5, MAT.metal, 0, .25, 0, 10); for (let i = 0; i < 4; i++) { const leg = box(g, .12, 6, .12, MAT.rust, Math.cos(i * PI / 2) * .5, 3, Math.sin(i * PI / 2) * .5); leg.rotation.set(Math.sin(i * PI / 2) * .08, 0, -Math.cos(i * PI / 2) * .08); }
      room.cores = []; for (let i = 0; i < 3; i++) { const c = box(g, .36, .36, .36, MAT.ice.clone(), Math.cos(i * TAU / 3) * 1.1, 1, Math.sin(i * TAU / 3) * 1.1); c.userData.hp = 1; room.cores.push(c); } break; }
    case 'tv': P(.7, .55, .5, MAT.dark, 0, .9, 0); P(.55, .4, .02, MAT.screen, 0, .9, .26); P(.6, .6, .5, MAT.wood, 0, .3, 0); break;
    case 'vent': P(.1, .6, .8, MAT.dark, 0, .5, 0); for (let i = 0; i < 4; i++) P(.12, .04, .75, MAT.metal, .02, .3 + i * .13, 0); break;
    case 'pod': { P(1, .25, 1.2, MAT.metal, 0, .12, 0); P(.9, 1.9, .2, MAT.metal, 0, 1.1, -.5); const gl = P(.8, 1.7, .9, MAT.podG, 0, 1.1, 0); gl.castShadow = false; P(.9, .12, 1.1, MAT.metal, 0, 2.05, 0); P(.12, .08, .04, MAT.glowG, .3, 1.9, -.38); for (let i = 0; i < 3; i++) P(.06, .06, 1.2, MAT.dark, -.3 + i * .3, .3, -.9); break; }
    case 'term': P(1.4, .9, .6, MAT.metal, 0, .45, 0); P(1.2, .6, .08, MAT.dark, 0, 1.25, -.2); P(1, .45, .02, MAT.screen, 0, 1.27, -.15); room.term = g; break;
    case 'nanny': { P(.6, 2.4, 1.4, MAT.dark, 0, 1.2, 0); P(.04, 1, 1, MAT.screen, .31, 1.5, 0); const eye = P(.06, .22, .22, MAT.glowR, .33, 1.5, 0); room.eye = eye; for (let i = 0; i < 5; i++) P(.05, .05, .05, i % 2 ? MAT.glowG : MAT.glowR, .32, .6 + i * .1, -.5); break; }
    case 'shuttle': { const b = P(3, 1.8, 2.4, MAT.metal, 0, .9, 0); b.rotation.set(.12, .5, -.08); P(1.2, .6, 1.4, MAT.red, -.6, 1.6, .2).rotation.y = .5; P(.9, .5, .1, MAT.glowB, -.9, 1.3, -.95).rotation.y = .5; for (let i = 0; i < 6; i++) P(.3 + Math.random() * .4, .05, .3, MAT.dark, rnd(-2, 1.5), .03, rnd(-1.6, 1.2)); break; }
    case 'window': { const m = new T.Mesh(new T.PlaneGeometry(2.4, 1.1), MAT.stars); m.position.set(0, 1.7, .12); g.add(m); P(2.6, .12, .2, MAT.metal, 0, 2.3, .05); P(2.6, .12, .2, MAT.metal, 0, 1.1, .05); break; }
    case 'cable': for (let i = 0; i < 4; i++) { const c = P(.06, .06, 1.6 + Math.random(), MAT.black, rnd(-.6, .6), .03, rnd(-.4, .4)); c.rotation.y = rnd(-1, 1); } break;
    case 'poster': { const m = new T.Mesh(new T.PlaneGeometry(.7, 1), MAT.poster); m.position.set(0, 1.6, .12); g.add(m); break; }
    case 'meatwall': { for (let i = 0; i < 7; i++) { const m = new T.Mesh(new T.SphereGeometry(.3 + Math.random() * .35, 6, 5), i % 3 ? MAT.meat : MAT.meatD); m.position.set(rnd(-.8, .8), rnd(.2, 2.6), rnd(-.2, .2)); m.scale.z = .5; m.castShadow = true; g.add(m); }
      for (let i = 0; i < 4; i++) { const a = box(g, .08, .5, .08, lmat('#b89a90'), rnd(-.7, .7), rnd(.6, 2.2), .25); a.rotation.set(rnd(-1, 1), 0, rnd(-1.4, 1.4)); } break; }
    case 'meatpile': { for (let i = 0; i < 9; i++) { const m = new T.Mesh(new T.SphereGeometry(.35 + Math.random() * .4, 6, 5), i % 3 ? MAT.meat : MAT.meatD); m.position.set(rnd(-1, 1), rnd(.1, .7), rnd(-.8, .8)); m.scale.y = .6; m.castShadow = true; g.add(m); }
      for (let i = 0; i < 5; i++) { const a = box(g, .09, .55, .09, lmat('#b89a90'), rnd(-.9, .9), .9, rnd(-.7, .7)); a.rotation.set(rnd(-.8, .8), 0, rnd(-.8, .8)); } break; }
    case 'shack': { P(2.6, 2.2, 2.6, MAT.rust, 0, 1.1, 0); P(2.9, .12, 2.9, MAT.metal, 0, 2.26, 0); P(1, 1.7, .05, MAT.dark, .5, .85, 1.31); P(.5, .4, .05, MAT.glow, -.6, 1.4, 1.31); P(.12, .12, .3, MAT.glow, .9, 2.1, 1.4); break; }
    case 'plants': { P(2.6, .5, .8, MAT.wood, 0, .25, 0); for (let i = 0; i < 6; i++) { const l = P(.25, .35 + Math.random() * .3, .25, i % 2 ? MAT.leaf : MAT.leafL, -1.05 + i * .42, .65, rnd(-.15, .15)); l.rotation.y = rnd(0, 1); } P(2.6, .06, .2, MAT.glowG, 0, 2.2, 0); break; }
    case 'fire': { cyl(g, .35, .35, .7, MAT.rust, 0, .35, 0, 8); room.fireAt = [x, z]; break; }
    case 'stall': { P(1, .9, 2.2, MAT.wood, 0, .45, 0); P(1.1, .08, 2.4, MAT.rust, 0, 2.1, 0); P(.06, 2.1, .06, MAT.dark, -.5, 1.05, -1.1); P(.06, 2.1, .06, MAT.dark, -.5, 1.05, 1.1); for (let i = 0; i < 4; i++) P(.12, .4, .12, TIERCOL(i), -.1, 1.1, -.8 + i * .5).rotation.z = 1.2; break; }
    case 'dirterm': { P(1.2, 1.1, .7, MAT.red, 0, .55, 0); P(1, .5, .05, MAT.screen, 0, 1.25, .2); P(.3, .3, .05, MAT.glowR, 0, 1.7, .2); room.dirterm = g; break; }
    case 'cell': { P(5, .2, 1.6, MAT.metal, 0, .1, 0); for (let i = 0; i < 9; i++) P(.08, 2.6, .08, MAT.dark, -2.4 + i * .6, 1.3, .7); P(5, .12, .12, MAT.dark, 0, 2.6, .7); room.cellDoor = P(1.1, 2.4, .1, MAT.metal, 0, 1.2, .72); break; }
    case 'lab': { P(2, .9, 1, MAT.white, 0, .45, 0); for (let i = 0; i < 4; i++) { const f = cyl(g, .07, .1, .3, MAT.podG, -.7 + i * .45, 1.05, 0, 6); f.castShadow = false; } break; }
    case 'drift': { const m = new T.Mesh(new T.SphereGeometry(1, 7, 4, 0, TAU, 0, PI / 2), MAT.snow); m.scale.set(1.4, .35, .8); m.receiveShadow = true; g.add(m); break; }
    case 'coat': P(.1, .9, .5, MAT.cloth, 0, 1.4, 0); P(.12, .2, .2, MAT.dark, 0, 1.9, 0); break;
  }
  const sz = PROPSZ[t]; if (sz) { const sw = (rot || 0) % 2 ? sz[1] : sz[0], sd = (rot || 0) % 2 ? sz[0] : sz[1]; room.obs.push({ x0: x - sw / 2, z0: z - sd / 2, x1: x + sw / 2, z1: z + sd / 2, t }); }
  return g;
}

// стены комнаты с проёмами под двери; южная стена срезана (на неё смотрит камера)
function walls(room) {
  const H = 3, th = .2, wm = MAT[room.wl], ds = DOORS.filter(d => d.a === room.id || d.b === room.id);
  const side = (s) => { // s: n,s,w,e
    const hz = s === 'n' || s === 's', c = s === 'n' ? room.z0 : s === 's' ? room.z1 : s === 'w' ? room.x0 : room.x1;
    const a0 = hz ? room.x0 : room.z0, a1 = hz ? room.x1 : room.z1, gaps = [];
    for (const d of ds) { if (hz && d.o === 'h' && Math.abs(d.z - c) < .01) gaps.push(d.x); if (!hz && d.o === 'v' && Math.abs(d.x - c) < .01) gaps.push(d.z); }
    gaps.sort((p, q) => p - q); const segs = []; let st = a0 - th / 2; for (const gp of gaps) { segs.push([st, gp - .8]); st = gp + .8; } segs.push([st, a1 + th / 2]);
    const hh = s === 's' ? .45 : H, m = wm;
    for (const [p, q] of segs) { if (q - p < .05) continue; const L = q - p, mid = (p + q) / 2; const w = hz ? box(room.g, L, hh, th, m, mid, hh / 2, c) : box(room.g, th, hh, L, m, c, hh / 2, mid); w.material = m.clone(); w.material.map = m.map.clone(); w.material.map.needsUpdate = true; w.material.map.repeat.set(L / 2, hh / 3); if (s === 's') w.castShadow = false; }
    for (const gp of gaps) { // перемычка над дверью и сама дверь
      if (s !== 's') { if (hz) box(room.g, 1.8, H - 2.3, th, wm, gp, 2.3 + (H - 2.3) / 2, c); else box(room.g, th, H - 2.3, 1.8, wm, c, 2.3 + (H - 2.3) / 2, gp); }
      const d = ds.find(q => (hz ? Math.abs(q.x - gp) < .01 && Math.abs(q.z - c) < .01 : Math.abs(q.z - gp) < .01 && Math.abs(q.x - c) < .01)); if (!d) continue;
      const inw = s === 'n' ? 1 : s === 's' ? -1 : s === 'w' ? 1 : -1;
      if (s !== 's') { const slab = hz ? box(room.g, 1.5, 2.25, .1, MAT.metal, gp, 1.125, c + inw * .06) : box(room.g, .1, 2.25, 1.5, MAT.metal, c + inw * .06, 1.125, gp);
        const lp = hz ? box(room.g, .2, .1, .06, MAT.glowR, gp, 2.45, c + inw * .14) : box(room.g, .06, .1, .2, MAT.glowR, c + inw * .14, 2.45, gp); (d.lamps = d.lamps || []).push(lp); (d.slabs = d.slabs || []).push(slab); }
      else { const m = box(room.g, 1.5, .02, .5, MAT.glowR, gp, .012, c - .3); m.material = new T.MeshBasicMaterial({ color: '#552222' }); (d.lamps = d.lamps || []).push(m); }
    }
  };
  for (const s of ['n', 's', 'w', 'e']) side(s);
}

function buildRoom(r) {
  r.g = new T.Group(); r.g.visible = false; R.scene.add(r.g); r.obs = [];
  const f = new T.Mesh(new T.PlaneGeometry(r.w, r.d), MAT[r.fl].clone()); f.material.map = MAT[r.fl].map.clone(); f.material.map.needsUpdate = true; f.material.map.repeat.set(r.w / 1.6, r.d / 1.6);
  f.rotation.x = -PI / 2; f.position.set(r.cx, 0, r.cz); f.receiveShadow = true; r.g.add(f); r.floor = f;
  walls(r);
  for (const p of r.props) prop(r, p[0], p[1], p[2], p[3]);
  r.lamps = r.L.map(([x, z, c]) => { const l = box(r.g, .6, .08, .25, new T.MeshBasicMaterial({ color: c }), x, 2.95, z); l.castShadow = false; return l; });
  if (r.glass) { // стеклянная перегородка изолятора с дверью
    const gx = r.glass; box(r.g, .08, 2.6, r.d, MAT.glass, gx, 1.3, r.cz).castShadow = false; box(r.g, .12, .12, r.d, MAT.metal, gx, 2.6, r.cz); box(r.g, .12, .12, r.d, MAT.metal, gx, .06, r.cz);
    r.gdoor = box(r.g, .14, 2.2, 1.4, MAT.metal, gx, 1.1, 10.6); r.obs.push({ x0: r.x0, z0: r.z0, x1: gx + .1, z1: r.z1, t: 'glass' });
    r.intercom = box(r.g, .1, .3, .25, MAT.dark, gx + .1, 1.3, 13); box(r.g, .02, .08, .08, MAT.glowG, gx + .16, 1.38, 13);
  }
  if (r.snow) { // метель задувает в щели шлюза
    const n = 260, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { pos[i * 3] = rnd(r.x0, r.x1); pos[i * 3 + 1] = rnd(0, 3); pos[i * 3 + 2] = rnd(r.z0, r.z1); }
    const gq = new T.BufferGeometry(); gq.setAttribute('position', new T.BufferAttribute(pos, 3)); const pts = new T.Points(gq, new T.PointsMaterial({ map: ctex(TX.snow), size: .09, transparent: true, depthWrite: false, opacity: .8 })); r.g.add(pts); r.snowP = pts;
  }
}

function buildScene() {
  _t1 = new T.Vector3(); _t2 = new T.Vector3();
  mats();
  const lo = !!(E && E.lo);
  const rd = new T.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  rd.outputColorSpace = T.SRGBColorSpace; rd.setPixelRatio(1); rd.shadowMap.enabled = true; rd.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(); scene.background = new T.Color('#030406'); scene.fog = new T.Fog('#030406', 12, 30);
  const cam = new T.PerspectiveCamera(48, 16 / 9, .1, 80);
  R = { rd, scene, cam, lo, rt: null, post: null, pool: [], amb: new T.HemisphereLight('#7a8aa8', '#1a1410', .5), tmpV: new T.Vector3(), ray: new T.Raycaster(), fx: [], frame: 0 };
  scene.add(R.amb);
  for (let i = 0; i < 3; i++) { const l = new T.PointLight('#ffffff', 0, 11, 1.6); scene.add(l); R.pool.push(l); }
  R.flash = new T.SpotLight('#fff4dc', 0, 16, .46, .55, 1.2); R.flash.castShadow = true; R.flash.shadow.mapSize.set(lo ? 256 : 512, lo ? 256 : 512); R.flash.shadow.bias = -.002; R.flash.shadow.camera.near = .3; R.flash.shadow.camera.far = 16;
  scene.add(R.flash); scene.add(R.flash.target);
  R.muzzle = new T.PointLight('#ffc070', 0, 7, 1.5); scene.add(R.muzzle);
  for (const r of ROOMS) buildRoom(r);
  // лазер прицела и вспышка выстрела
  const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.BufferAttribute(new Float32Array(6), 3));
  R.laser = new T.Line(lg, new T.LineBasicMaterial({ color: '#ff2030', transparent: true, opacity: .9, depthWrite: false })); R.laser.frustumCulled = false; scene.add(R.laser);
  R.dot = new T.Mesh(new T.SphereGeometry(.04, 6, 4), new T.MeshBasicMaterial({ color: '#ff3040' })); scene.add(R.dot);
  R.flashSpr = new T.Sprite(new T.SpriteMaterial({ map: ctex(TX.flare), transparent: true, depthWrite: false, blending: T.AdditiveBlending })); R.flashSpr.scale.set(.7, .7, 1); R.flashSpr.visible = false; scene.add(R.flashSpr);
  // частицы: гильзы, лёд, искры, огонь (одна пачка точек на всё)
  const N = 400, pp = new Float32Array(N * 3), pc = new Float32Array(N * 3), pg = new T.BufferGeometry();
  pg.setAttribute('position', new T.BufferAttribute(pp, 3)); pg.setAttribute('color', new T.BufferAttribute(pc, 3));
  R.parts = { n: N, list: [], pts: new T.Points(pg, new T.PointsMaterial({ size: .07, vertexColors: true, transparent: true, depthWrite: false })) }; R.parts.pts.frustumCulled = false; scene.add(R.parts.pts);
  postSetup();
}

/* ---------- пост-обработка: низкое разрешение, постеризация, дизеринг, зерно, виньетка, помехи ---------- */
function postSetup() {
  R.pscene = new T.Scene(); R.pcam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  R.pu = { tD: { value: null }, uRes: { value: new T.Vector2(320, 180) }, uT: { value: 0 }, uSan: { value: 0 }, uHurt: { value: 0 }, uFade: { value: 0 }, uBeat: { value: 0 }, uGlitch: { value: 0 }, uRed: { value: 0 } };
  const m = new T.ShaderMaterial({ uniforms: R.pu, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D tD; uniform vec2 uRes; uniform float uT,uSan,uHurt,uFade,uBeat,uGlitch,uRed;
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      float bay(vec2 p){ int x=int(mod(p.x,4.)), y=int(mod(p.y,4.)); int i=x+y*4; float m[16]; m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
        for(int k=0;k<16;k++){ if(k==i) return m[k]/16.; } return 0.; }
      void main(){ vec2 uv=vUv; vec2 px=floor(uv*uRes);
        float wob=uSan*0.006*sin(uv.y*40.+uT*3.)+uGlitch*0.03*step(0.93,h(vec2(floor(uv.y*40.),floor(uT*20.))))*(h(vec2(uT))-.5);
        uv.x+=wob; vec3 c=pow(max(texture2D(tD,uv).rgb,0.),vec3(1./2.2));
        if(uSan>0.3){ vec3 c2=pow(max(texture2D(tD,uv+vec2(0.004*uSan,0.)).rgb,0.),vec3(1./2.2)); c.r=mix(c.r,c2.r,.6); }
        float g=dot(c,vec3(.299,.587,.114)); c=mix(vec3(g),c,0.82+0.1*uBeat); c*=vec3(0.92,1.0,1.06);
        c+=(h(px+fract(uT)*91.)-.5)*0.06; float lv=24.; c=floor(c*lv+bay(px))/lv;
        vec2 q=vUv-.5; c*=1.-dot(q,q)*1.25; c=mix(c,vec3(.55,0.,.05),uHurt*.45*smoothstep(.1,.7,length(q)));
        c=mix(c,c*vec3(1.25,.55,.55),uRed); c*=(1.-uFade); c*=0.96+0.04*sin(px.y*3.14159);
        gl_FragColor=vec4(c,1.); }` });
  R.pscene.add(new T.Mesh(new T.PlaneGeometry(2, 2), m));
}
function ensureRT(w, h) {
  if (R.rt && R.rt.width === w && R.rt.height === h) return;
  if (R.rt) R.rt.dispose(); R.rt = new T.WebGLRenderTarget(w, h, { magFilter: T.NearestFilter, minFilter: T.NearestFilter, depthBuffer: true });
  R.pu.tD.value = R.rt.texture; R.pu.uRes.value.set(w, h); R.rd.setSize(w, h, false); R.cam.aspect = w / h; R.cam.updateProjectionMatrix();
}

/* ---------- низкополигональные персонажи на суставах + процедурные анимации ---------- */
const JN = ['hips', 'spine', 'chest', 'neck', 'head', 'shL', 'elL', 'haL', 'shR', 'elR', 'haR', 'hipL', 'knL', 'ftL', 'hipR', 'knR', 'ftR'];
const LOOK = {
  irma: { s: .98, coat: '#16181e', pant: '#16181e', skin: '#e6dcd4', hair: '#0c0c10', boot: '#0c0c10', acc: '#b01c24', arm: [.29, .27], leg: [.44, .44], ch: [.38, .46, .23], torso: 1 },
  deaf: { s: 1.05, coat: 'meat', pant: 'meat', skin: '#b89a90', hair: '#3a1a1a', boot: '#6a3a38', acc: '#ff4a3a', arm: [.4, .4], leg: [.44, .44], ch: [.62, .6, .5], heap: 1, xArms: 4, xHeads: 2 },
  whisp: { s: .95, coat: 'meat', pant: '#6a5a58', skin: '#b8a29a', hair: '#2a1a1a', boot: '#6a5a58', acc: '#ff6a4a', arm: [.44, .44], leg: [.3, .3], ch: [.36, .5, .26], thin: 1, noLegs: 1, xArms: 1 },
  bell: { s: 1.7, coat: 'meat', pant: 'meat', skin: '#a88a80', hair: '#2a1a1a', boot: '#5a2a28', acc: '#ff2a3a', arm: [.42, .46], leg: [.42, .42], ch: [.7, .66, .56], heap: 1, xArms: 7, xHeads: 4, bellHead: 1 },
  kuzya: { s: 1.02, coat: '#5a4a32', pant: '#3a3226', skin: '#d6b89a', hair: '#6a5a4a', boot: '#1a1612', acc: '#c8a040', arm: [.31, .28], leg: [.45, .45], ch: [.46, .5, .28], beard: 1, odd: 1 },
  zoya: { s: .92, coat: '#4a3a4a', pant: '#2a222a', skin: '#d0b4a0', hair: '#c8c8c8', boot: '#1a1418', acc: '#8a6aa0', arm: [.28, .26], leg: [.42, .42], ch: [.42, .46, .26], scarf: 1 },
  artem: { s: 1, coat: '#c8ccc8', pant: '#5a5e62', skin: '#dcc4ae', hair: '#7a5a3a', boot: '#222', acc: '#e05a20', arm: [.31, .28], leg: [.45, .45], ch: [.42, .5, .25], glasses: 1 },
  moh: { s: 1.04, coat: '#3a4232', pant: '#2a3024', skin: '#c8a890', hair: '#1a1a14', boot: '#111', acc: '#b01c24', arm: [.31, .29], leg: [.45, .45], ch: [.48, .52, .3], helmet: 1 },
  grisha: { s: 1, coat: '#5a6470', pant: '#3a4048', skin: '#d0b4a0', hair: '#5a4a3a', boot: '#222', acc: '#e0e0e0', arm: [.3, .28], leg: [.44, .44], ch: [.42, .48, .25] },
};
const LMAT = new Map();
function lmat(c, em) { if (c === 'meat') return MAT.meat; const k = c + (em || ''); let m = LMAT.get(k); if (!m) { m = new T.MeshLambertMaterial({ color: c }); if (em) m.emissive = new T.Color(em); LMAT.set(k, m); } return m; }
function makeRig(kind) {
  const L = LOOK[kind], root = new T.Group(), pivot = new T.Group(); root.add(pivot);
  const j = {}; for (const n of JN) { j[n] = new T.Group(); j[n].userData.c = [0, 0, 0]; }
  const hipH = L.leg[0] + L.leg[1] + .06; j.hips.position.y = hipH; pivot.add(j.hips);
  const lb = (par, w, h, d, c, x, y, z, em) => { const m = new T.Mesh(bx(w, h, d), lmat(c, em)); m.position.set(x, y, z); m.castShadow = true; par.add(m); return m; };
  // торс
  j.hips.add(j.spine); j.spine.position.y = .08; j.spine.add(j.chest); j.chest.position.y = .12;
  const [cw, chh, cd] = L.ch; lb(j.hips, cw * .9, .22, cd * .9, L.pant, 0, 0, 0);
  lb(j.chest, cw, chh, cd, L.coat, 0, chh / 2, 0); if (!L.thin) lb(j.chest, cw * .7, .06, cd + .02, L.pant, 0, .05, 0);
  if (L.torso) { // Торсо: чёрный комбинезон, красная полоса с номером, разъёмы под конечности
    lb(j.chest, .06, chh * .9, cd + .02, L.acc, -.1, chh / 2, 0); lb(j.chest, cw * .5, .04, cd + .03, '#2a2c32', 0, chh - .1, 0); lb(j.chest, .05, .05, .03, '#ffe8b0', .1, chh - .16, cd / 2 + .02, '#ffe8b0');
    for (const sx of [-1, 1]) { lb(j.chest, .09, .09, .09, '#6a7078', sx * (cw / 2 + .02), chh - .06, 0); lb(j.hips, .1, .08, .1, '#6a7078', sx * .1, -.08, 0); } lb(j.hips, cw * .9, .06, cd * .92, L.acc, 0, .08, 0); }
  if (L.beard) lb(j.chest, .2, .14, .06, L.hair, 0, chh + .04, cd / 2 + .02); if (L.scarf) lb(j.chest, cw + .04, .12, cd + .04, L.acc, 0, chh - .04, 0);
  if (L.odd) lb(j.chest, cw * .4, chh * .6, .04, '#8a8a90', .1, chh * .5, cd / 2 + .01);
  if (kind === 'artem') lb(j.chest, cw * .92, .55, cd * .95, L.coat, 0, -.32, -.01);
  if (L.heap) { // слипшиеся тела: шишки мяса, торчащие руки и головы
    for (let i = 0; i < 6; i++) { const m = new T.Mesh(new T.SphereGeometry(.16 + Math.random() * .14, 6, 5), MAT.meat); m.position.set((Math.random() - .5) * cw, chh * Math.random(), (Math.random() - .5) * cd); m.castShadow = true; j.chest.add(m); } }
  j.xa = [];
  for (let i = 0; i < (L.xArms || 0); i++) { const g = new T.Group(); g.position.set((Math.random() - .5) * cw * .9, chh * (.3 + Math.random() * .7), (Math.random() - .5) * cd * .8); g.rotation.set(rnd(-1.2, 1.2), rnd(0, TAU), rnd(-1.2, 1.2)); j.chest.add(g);
    lb(g, .08, .32, .08, L.skin, 0, .16, 0); const f = new T.Group(); f.position.y = .32; g.add(f); lb(f, .07, .28, .07, L.skin, 0, .14, 0); lb(f, .08, .08, .06, L.skin, 0, .3, 0); g.userData.f = f; g.userData.ph = Math.random() * 9; j.xa.push(g); }
  for (let i = 0; i < (L.xHeads || 0); i++) { const h = new T.Group(); h.position.set((Math.random() - .5) * cw, chh * (.2 + Math.random() * .6), cd / 2 * (Math.random() < .5 ? 1 : -.6)); h.rotation.set(rnd(-.6, .6), rnd(-1, 1), rnd(-.8, .8)); j.chest.add(h);
    lb(h, .17, .2, .17, L.skin, 0, 0, 0); lb(h, .1, .03, .02, '#1a0505', 0, -.04, .09); lb(h, .03, .03, .02, '#000', -.04, .04, .09); lb(h, .03, .03, .02, '#000', .04, .04, .09); }
  if (L.ice && false) { for (let i = 0; i < 5; i++) { const s = .06 + Math.random() * .08; const m = lb(j.chest, s, s * 1.6, s, '#cfeeff', (Math.random() - .5) * cw, chh - .02 + Math.random() * .06, (Math.random() - .5) * cd, '#20405a'); m.rotation.set(Math.random(), Math.random(), Math.random()); } }
  if (L.bellHead) { const core = lb(j.chest, .2, .2, .08, L.acc, 0, chh * .55, cd / 2 + .02, L.acc); core.material = new T.MeshBasicMaterial({ color: L.acc }); j.core = core;
    for (let i = 0; i < 3; i++) { const a = lb(j.chest, .04, .7 + i * .2, .04, '#5a5f66', -.15 + i * .15, chh + .35 + i * .1, -cd / 2); a.rotation.z = (i - 1) * .3; } }
  j.chest.add(j.neck); j.neck.position.y = chh; j.neck.add(j.head); j.head.position.y = .07;
  lb(j.neck, .1, .08, .1, L.skin, 0, .03, 0);
  // голова
  if (L.bellHead) { for (let i = 0; i < 4; i++) { const b = new T.Mesh(new T.SphereGeometry(.22 + i * .03, 6, 5), MAT.meat); b.position.set(rnd(-.15, .15), .2 + i * .08, rnd(-.1, .1)); b.castShadow = true; j.head.add(b); } j.mouth = lb(j.head, .3, .06, .02, L.acc, 0, .2, .3, L.acc); }
  else {
    const hw = L.thin ? .17 : .2, hh = L.thin ? .26 : .23; lb(j.head, hw, hh, .21, L.skin, 0, hh / 2, 0);
    if (L.helmet) { lb(j.head, hw + .06, .12, .26, '#3a4232', 0, hh, 0); lb(j.head, hw + .07, .03, .27, '#b01c24', 0, hh - .05, 0); }
    if (kind === 'irma') { lb(j.head, hw + .03, .09, .24, L.hair, 0, hh, -.01); lb(j.head, hw + .03, .2, .07, L.hair, 0, hh * .55, -.1); lb(j.head, .05, .2, .2, L.hair, -hw / 2 - .015, hh * .5, -.01); lb(j.head, .05, .2, .2, L.hair, hw / 2 + .015, hh * .5, -.01); lb(j.head, hw * .8, .05, .03, L.hair, 0, hh * .86, .11);
      lb(j.head, .035, .02, .01, '#b01c24', -.05, hh * .58, .106, '#600'); lb(j.head, .035, .02, .01, '#b01c24', .05, hh * .58, .106, '#600'); lb(j.head, .005, hh * .6, .01, '#9a9088', .07, hh * .4, .106); }
    else if (L.hood) { lb(j.head, hw + .1, hh + .08, .27, L.coat, 0, hh / 2 + .03, -.03); lb(j.head, hw - .04, hh - .06, .02, '#0a0c10', 0, hh / 2, .1); for (let i = 0; i < 3; i++) lb(j.head, .05, .09, .05, '#cfeeff', -.06 + i * .06, hh * .3, .11, '#20405a'); }
    else if (L.thin) { j.mouth = lb(j.head, .1, .03, .02, L.acc, 0, hh * .25, .108, L.acc); lb(j.head, .12, .08, .12, L.skin, 0, hh * .1, .08); lb(j.head, .03, .03, .01, '#000', -.04, hh * .7, .106); lb(j.head, .03, .03, .01, '#000', .04, hh * .7, .106); }
    else { lb(j.head, hw + .02, .06, .23, L.hair, 0, hh, 0); lb(j.head, hw + .02, .14, .05, L.hair, 0, hh * .7, -.1); lb(j.head, .03, .02, .01, '#141218', -.05, hh * .58, .106); lb(j.head, .03, .02, .01, '#141218', .05, hh * .58, .106);
      if (L.glasses) lb(j.head, hw * .8, .03, .02, '#202020', 0, hh * .6, .112); if (kind === 'gord') lb(j.head, hw + .03, .1, .04, '#cfeeff', 0, hh * .4, .11, '#20405a'); }
  }
  // руки
  const sw = cw / 2 + .04, [ua, fa] = L.arm, aw = L.thin ? .06 : kind === 'deaf' || kind === 'bell' ? .13 : .1;
  for (const s of ['L', 'R']) {
    const sh = j['sh' + s], el = j['el' + s], ha = j['ha' + s], sx = s === 'L' ? -sw : sw;
    j.chest.add(sh); sh.position.set(sx, chh - .06, 0); lb(sh, aw, ua, aw, L.coat, 0, -ua / 2, 0);
    sh.add(el); el.position.y = -ua; lb(el, aw * .9, fa, aw * .9, kind === 'irma' ? L.coat : L.thin ? L.skin : L.coat, 0, -fa / 2, 0);
    el.add(ha); ha.position.y = -fa; lb(ha, aw * .8, .1, aw * .8, kind === 'irma' ? '#111' : L.skin, 0, -.05, 0);
    if (L.thin) { for (let i = 0; i < 3; i++) lb(ha, .015, .12, .015, L.skin, -.03 + i * .03, -.14, .02); }
    if (kind === 'bell') lb(ha, .26, .34, .26, '#cfeeff', 0, -.2, 0, '#20405a');
  }
  // ноги
  const [ta, sa] = L.leg, lw = L.thin ? .07 : .14;
  for (const s of ['L', 'R']) {
    if (L.noLegs) { j.hips.add(j['hip' + s]); j['hip' + s].add(j['kn' + s]); j['kn' + s].add(j['ft' + s]); continue; }
    const hp = j['hip' + s], kn = j['kn' + s], ft = j['ft' + s]; j.hips.add(hp); hp.position.set(s === 'L' ? -.1 : .1, -.04, 0);
    lb(hp, lw, ta, lw, L.pant, 0, -ta / 2, 0); hp.add(kn); kn.position.y = -ta; lb(kn, lw * .9, sa, lw * .9, L.pant, 0, -sa / 2, 0);
    kn.add(ft); ft.position.y = -sa; lb(ft, lw, .09, .25, L.boot, 0, -.02, .05);
  }
  root.scale.setScalar(L.s);
  const rig = { kind, L, root, pivot, j, hipH, ph: 0, gun: null, add: {}, t: Math.random() * 10 };
  return rig;
}
// оружие в правой руке Ирмы: ствол смотрит по −y кисти
function makeGuns(rig) {
  const ha = rig.j.haR, g = {};
  const mk = (parts) => { const o = new T.Group(); for (const [w, h, d, c, x, y, z] of parts) { const m = new T.Mesh(bx(w, h, d), lmat(c)); m.position.set(x, y, z); m.castShadow = true; m.userData.gun = 1; o.add(m); } o.visible = false; ha.add(o); return o; };
  g.pistol = mk([[.045, .22, .07, '#202228', 0, -.16, .02], [.04, .06, .12, '#2a2c32', 0, -.06, -.03]]);
  g.shotgun = mk([[.08, .55, .06, '#2a2420', 0, -.28, .02], [.07, .16, .14, '#5a3a22', 0, -.02, -.04]]);
  g.flaregun = mk([[.06, .2, .06, '#c85a1a', 0, -.15, .02], [.04, .07, .12, '#3a2a20', 0, -.06, -.03]]);
  rig.guns = g;
}
function showGun(rig, w) { rig.curGun = w; for (const k in rig.guns) rig.guns[k].visible = k === w && rig.armsN !== 0; }
function gunTip(rig, w, out) { const len = w === 'shotgun' ? .56 : .28, g = rig.guns && rig.guns[w], h = g && g.parent ? g.parent : rig.j.haR; return out.set(0, -len, .02).applyMatrix4(h.matrixWorld); }

// поза = { сустав: [x,y,z] }, hipY — смещение бёдер, rx/rz — наклон всего тела (падение), lift — подъём над полом
function P0() { return { hipY: 0, rx: 0, rz: 0, lift: 0 }; }
function setJ(P, n, x, y, z) { P[n] = [x || 0, y || 0, z || 0]; }
function applyPose(rig, P, dt, spd) {
  const k = 1 - Math.exp(-dt * (spd || 12));
  for (const n of JN) { const j = rig.j[n], c = j.userData.c, t = P[n] || [0, 0, 0], a = rig.add[n];
    c[0] += (t[0] - c[0]) * k; c[1] += (t[1] - c[1]) * k; c[2] += (t[2] - c[2]) * k;
    j.rotation.set(c[0] + (a ? a[0] : 0), c[1] + (a ? a[1] : 0), c[2] + (a ? a[2] : 0)); }
  const pv = rig.pivot.userData; pv.hy = lerp(pv.hy || 0, P.hipY, k); pv.rx = lerp(pv.rx || 0, P.rx, k * .8); pv.rz = lerp(pv.rz || 0, P.rz, k * .8); pv.lift = lerp(pv.lift || 0, P.lift, k);
  rig.j.hips.position.y = rig.hipH + pv.hy; rig.pivot.rotation.set(pv.rx, 0, pv.rz); rig.pivot.position.y = pv.lift;
  for (const n in rig.add) { const a = rig.add[n]; const d = Math.exp(-dt * 9); a[0] *= d; a[1] *= d; a[2] *= d; }
}
function kick(rig, n, x, y, z) { const a = rig.add[n] || (rig.add[n] = [0, 0, 0]); a[0] += x || 0; a[1] += y || 0; a[2] += z || 0; }
// походка: ph — фаза, amp — размах (0..1), arms — махать руками
function gait(P, ph, amp, arms, limp) {
  const s = Math.sin(ph), c = Math.cos(ph);
  setJ(P, 'hipL', -s * .55 * amp); setJ(P, 'hipR', s * .55 * amp * (limp ? .5 : 1));
  setJ(P, 'knL', Math.max(0, -c) * .9 * amp + .05); setJ(P, 'knR', Math.max(0, c) * .9 * amp * (limp ? .4 : 1) + .05);
  setJ(P, 'ftL', s * .2 * amp); setJ(P, 'ftR', -s * .2 * amp);
  P.hipY = -Math.abs(c) * .05 * amp;
  if (arms) { setJ(P, 'shL', s * .45 * amp, 0, -.08); setJ(P, 'shR', -s * .45 * amp, 0, .08); setJ(P, 'elL', -.25 - amp * .2); setJ(P, 'elR', -.25 - amp * .2); }
  setJ(P, 'spine', .05 * amp, s * .08 * amp);
}
function breathe(P, t, k) { const b = Math.sin(t * 1.8) * .025 * (k || 1); setJ(P, 'chest', b, 0, 0); setJ(P, 'shL', 0, 0, -.1 - b); setJ(P, 'shR', 0, 0, .1 + b); setJ(P, 'elL', -.12); setJ(P, 'elR', -.12); }
// хитбоксы по суставам (для выстрелов)
const HB = [['head', .15, 'head'], ['chest', .27, 'body'], ['hips', .25, 'body'], ['knL', .14, 'leg'], ['knR', .14, 'leg']];
function hitSpheres(rig, out) { let i = 0; const s = rig.L.s; for (const [n, r, part] of HB) { const o = out[i] || (out[i] = { p: new T.Vector3(), r: 0, part: '' }); rig.j[n].getWorldPosition(o.p); if (n === 'head') o.p.y += .1 * s; if (n === 'chest') o.p.y += .2 * s; o.r = r * s; o.part = part; i++; } out.length = i; return out; }

// конечности Торсо: показать/спрятать, перекрасить по типу, перенести оружие в левую руку
const LIMBJ = { armL: 'shL', armR: 'shR', legL: 'hipL', legR: 'hipR' };
function setLimbs(rig, limbs) {
  for (const k in LIMBJ) { const j = rig.j[LIMBJ[k]], l = limbs[k]; j.visible = !!l; if (!l) continue;
    if (j.userData.tier !== l.tier) { j.userData.tier = l.tier; const col = l.tier === 1 ? l.col || TIER[1].col : TIER[l.tier].col; j.traverse(o => { if (o.isMesh && !o.userData.gun) { o.material = lmat(k.startsWith('arm') && o.parent === rig.j['ha' + k.slice(-1)] ? '#1a1a1a' : col); } }); } }
  const hand = limbs.armR ? rig.j.haR : limbs.armL ? rig.j.haL : null; rig.armsN = (limbs.armL ? 1 : 0) + (limbs.armR ? 1 : 0);
  if (rig.guns) for (const g in rig.guns) { const o = rig.guns[g]; if (hand && o.parent !== hand) hand.add(o); o.visible = !!hand && g === rig.curGun; }
}

/* ---------- общее для демо ---------- */
const PROPSZ = { locker: [.7, .6], crate: [.9, .9], pipe: [.35, .35], barrel: [.7, .7], pod: [1, 1.2], meatwall: [1.6, .6], rack: [.6, 2.2], cabinet: [1.1, .5], console: [.8, 1.8], vent: [.3, .9], tank: [1.4, 1.4] };
const TIER = { 1: { hp: 40, col: '#c9b8ac' }, 2: { hp: 70, col: '#4a5058' }, 3: { hp: 55, col: '#6a1a20' } };
const LIMBS = ['armL', 'armR', 'legL', 'legR'], LNAME = { armL: 'левая рука', armR: 'правая рука', legL: 'левая нога', legR: 'правая нога' };
const G = { play: false, wantPlay: false, demo: true, mode: 'run', t: 0, pops: [], msg: '', msgT: 0, hurt: 0, fade: 1, logo: 3, sel: 0, page: 0 };
let PL = null, _t1 = null, _t2 = null;
function say(s, t) { G.msg = s; G.msgT = t || 2.5; }
function pop(s, col) { G.pops.push({ s, col: col || '#e8f4ff', t: 0 }); if (G.pops.length > 4) G.pops.shift(); }
function mkLimb(tier) { return { tier, hp: TIER[tier].hp, max: TIER[tier].hp, col: tier === 1 ? pick(['#c9b8ac', '#b8a090', '#d8c8bc', '#a8988c', '#8a7a70']) : null }; }
const nArms = () => (PL.limbs.armL ? 1 : 0) + (PL.limbs.armR ? 1 : 0), nLegs = () => (PL.limbs.legL ? 1 : 0) + (PL.limbs.legR ? 1 : 0);
const SECT = [ // секторы станции: пол, стены, свет
  { n: 'Жилой сектор', fl: 'floorTile', wl: 'wallCream', L: ['#ffcf8a', '#ff3b30'] },
  { n: 'Технические коридоры', fl: 'floorGrate', wl: 'wallDark', L: ['#ff5040', '#9ab8ff'] },
  { n: 'Медблок', fl: 'floorTile', wl: 'wallLab', L: ['#d8f0ff', '#8fd0ff'] },
  { n: 'Лаборатории «Собор»', fl: 'floorMetal', wl: 'wallLab', L: ['#bfe8ff', '#ff3a3a'] },
  { n: 'Кольцевой коридор', fl: 'floorGrate', wl: 'wallGrey', L: ['#c8d8ff', '#ff4a3a'] },
];
const SEG = 8, HALF = 3;
const RN = { segs: [], foes: [], picks: [], next: 0, dist: 0, kills: 0, best: 0, lives: 3, spawnT: 2, bossAt: 400, boss: null, over: 0, sect: -1, sectT: 0 };
/* ---------- сцена ---------- */
function buildRun() {
  _t1 = new T.Vector3(); _t2 = new T.Vector3(); mats();
  const rd = new T.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
  rd.outputColorSpace = T.SRGBColorSpace; rd.setPixelRatio(1); rd.shadowMap.enabled = true; rd.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(); scene.background = new T.Color('#030406'); scene.fog = new T.Fog('#030406', 11, 27);
  R = { rd, scene, cam: new T.PerspectiveCamera(48, 16 / 9, .1, 80), pool: [], amb: new T.HemisphereLight('#7a8aa8', '#1a1410', .35), ray: new T.Raycaster(), world: new T.Group(), stage: new T.Group() };
  scene.add(R.amb, R.world, R.stage); R.stage.visible = false;
  for (let i = 0; i < 3; i++) { const l = new T.PointLight('#ffffff', 0, 12, 1.6); scene.add(l); R.pool.push(l); }
  R.flash = new T.SpotLight('#fff4dc', 0, 16, .5, .55, 1.2); R.flash.castShadow = true; R.flash.shadow.mapSize.set(512, 512); R.flash.shadow.bias = -.002; R.flash.shadow.camera.near = .3; R.flash.shadow.camera.far = 16; scene.add(R.flash, R.flash.target);
  R.muzzle = new T.PointLight('#ffc070', 0, 7, 1.5); scene.add(R.muzzle);
  const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.BufferAttribute(new Float32Array(6), 3));
  R.laser = new T.Line(lg, new T.LineBasicMaterial({ color: '#ff2030', transparent: true, opacity: .9, depthWrite: false })); R.laser.frustumCulled = false; scene.add(R.laser);
  R.dot = new T.Mesh(new T.SphereGeometry(.04, 6, 4), new T.MeshBasicMaterial({ color: '#ff3040' })); scene.add(R.dot);
  R.flashSpr = new T.Sprite(new T.SpriteMaterial({ map: ctex(TX.flare), transparent: true, depthWrite: false, blending: T.AdditiveBlending })); R.flashSpr.scale.set(.7, .7, 1); R.flashSpr.visible = false; scene.add(R.flashSpr);
  const N = 400, pp = new Float32Array(N * 3), pc = new Float32Array(N * 3), pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(pp, 3)); pg.setAttribute('color', new T.BufferAttribute(pc, 3));
  R.parts = { n: N, list: [], pts: new T.Points(pg, new T.PointsMaterial({ size: .07, vertexColors: true, transparent: true, depthWrite: false })) }; R.parts.pts.frustumCulled = false; scene.add(R.parts.pts);
  const tg = new T.BufferGeometry(); tg.setAttribute('position', new T.BufferAttribute(new Float32Array(16 * 6), 3)); R.trL = new T.LineSegments(tg, new T.LineBasicMaterial({ color: '#ffe0a0', transparent: true, opacity: .8 })); R.trL.frustumCulled = false; scene.add(R.trL); R.tracers = [];
  postSetup(); buildStage();
  const rig = makeRig('irma'); makeGuns(rig); PL = { rig }; R.world.add(rig.root);
}
// отрезок коридора: пол, стены, лампа, реквизит; иногда боковая дверь, окно в космос, тело с конечностями
function mkSeg(i) {
  const z1 = -i * SEG, z0 = z1 - SEG, sc = SECT[Math.floor(i * SEG / 160) % SECT.length], r = rng(i * 7919 + 13), g = new T.Group(), seg = { i, z0, z1, g, obs: [], lamps: [] };
  const room = { g, obs: seg.obs, props: [] }; R.world.add(g);
  const f = new T.Mesh(new T.PlaneGeometry(HALF * 2, SEG), MAT[sc.fl].clone()); f.material.map = MAT[sc.fl].map.clone(); f.material.map.needsUpdate = true; f.material.map.repeat.set(HALF * 2 / 1.6, SEG / 1.6); f.rotation.x = -PI / 2; f.position.set(0, 0, (z0 + z1) / 2); f.receiveShadow = true; g.add(f);
  const side = r() < .25 ? (r() < .5 ? -1 : 1) : 0, doorZ = (z0 + z1) / 2;
  for (const sx of [-1, 1]) { const wm = MAT[sc.wl].clone(); wm.map = MAT[sc.wl].map.clone(); wm.map.needsUpdate = true; wm.map.repeat.set(SEG / 2, 1);
    if (side === sx) { for (const [a, b] of [[z0, doorZ - .8], [doorZ + .8, z1]]) { const w = box(g, .2, 3, b - a, wm, sx * (HALF + .1), 1.5, (a + b) / 2); w.material.map.repeat.set((b - a) / 2, 1); } box(g, .2, .7, 1.6, wm, sx * (HALF + .1), 2.65, doorZ); seg.door = { x: sx * (HALF - .2), z: doorZ, open: r() < .6 };
      const sl = box(g, .1, 2.3, 1.5, MAT.metal, sx * (HALF + .05), seg.door.open ? 3.4 : 1.15, doorZ); seg.door.slab = sl; box(g, .06, .1, .2, seg.door.open ? MAT.glowG : MAT.glowR, sx * (HALF - .02), 2.45, doorZ).rotation.y = PI / 2; }
    else box(g, .2, 3, SEG, wm, sx * (HALF + .1), 1.5, (z0 + z1) / 2); }
  // лампа под потолком
  const lc = sc.L[(i % 3 === 0) ? 1 : 0], lz = z1 - SEG / 2; box(g, .6, .08, .25, new T.MeshBasicMaterial({ color: lc }), 0, 2.95, lz).castShadow = false; seg.lamps.push({ x: 0, z: lz, c: lc, b: i % 3 === 0 ? .8 : 1.1, ph: r() * 9 });
  if (i < 2) { seg.sc = sc; return seg; }
  // реквизит вдоль стен
  const kinds = ['pipe', 'locker', 'crate', 'barrel', 'pod', 'meatwall', 'cabinet', 'vent', 'body', 'poster', 'window', 'cable'];
  for (let k = 0; k < 3; k++) { const t = kinds[(r() * kinds.length) | 0], sx = r() < .5 ? -1 : 1, z = z0 + 1 + r() * (SEG - 2); if (seg.door && Math.abs(z - doorZ) < 1.4 && sx === side) continue;
    const x = t === 'window' || t === 'poster' ? sx * (HALF - .02) : sx * (HALF - .55), rot = t === 'window' || t === 'poster' ? (sx < 0 ? 1 : 3) : sx < 0 ? 1 : 3;
    prop(room, t, x, z, rot); }
  if (r() < .3) { const x = rnd(-1.6, 1.6), z = z0 + rnd(1, SEG - 1); prop(room, 'body', x, z, 0); if (r() < .75) RN.picks.push(mkPick(pick(['armT1', 'legT1', 'legT1', 'armT2', 'legT3', 'armT3']), x, z, g)); }
  if (r() < .22) RN.picks.push(mkPick(pick(['shells', 'medkit', 'tape', 'shells']), rnd(-2, 2), z0 + rnd(1, 7), g));
  seg.sc = sc; return seg;
}
function limbMesh(arm, col) { // лежащая конечность: два сегмента + кисть/стопа, со стыком-разъёмом
  const g = new T.Group(), M = lmat(col), J = lmat('#3a3e46'), a = new T.Mesh(bx(arm ? .1 : .13, .1, arm ? .3 : .4), M), b = new T.Mesh(bx(arm ? .09 : .11, .09, arm ? .28 : .38), M), c = new T.Mesh(arm ? bx(.11, .06, .12) : bx(.13, .08, .2), M), s = new T.Mesh(bx(.13, .13, .05), J);
  a.position.set(0, .05, arm ? -.15 : -.2); b.position.set(arm ? .05 : 0, .05, arm ? .14 : .19); b.rotation.y = arm ? -.35 : 0; c.position.set(arm ? .11 : 0, .04, arm ? .32 : .43); if (!arm) c.position.x = 0, c.position.z = .38, c.position.y = .06, c.scale.set(1, 1, 1);
  s.position.set(0, .05, arm ? -.31 : -.41); [a, b, c, s].forEach(o => { o.castShadow = true; g.add(o); }); if (!arm) { c.position.set(0, .1, .42); c.rotation.x = 0; } return g; }
function mkPick(k, x, z, g) {
  const lim = k.startsWith('arm') || k.startsWith('leg'), col = lim ? TIER[+k.slice(-1)].col : { shells: '#b02020', medkit: '#e0e0e0', tape: '#5a5a62' }[k], m = lim ? limbMesh(k.startsWith('arm'), col) : new T.Mesh(k === 'medkit' ? bx(.2, .11, .14) : bx(.14, .08, .1), lmat(col)); if (k === 'shells') for (let i = 0; i < 3; i++) { const sh = new T.Mesh(bx(.03, .05, .03), lmat('#d8a840')); sh.position.set(-.04 + i * .04, .06, 0); m.add(sh); } if (lim) m.rotation.y = rnd(-1, 1); else if (k === 'medkit') { const cr = new T.Mesh(bx(.14, .13, .04), lmat('#c01818')); m.add(cr); const cr2 = new T.Mesh(bx(.04, .13, .14), lmat('#c01818')); m.add(cr2); }
  m.position.set(x, lim ? 0 : .08, z); m.castShadow = true; g.add(m); const gl = new T.Sprite(new T.SpriteMaterial({ map: R.glint || (R.glint = ctex(TX.flare)), color: lim ? '#ff9a8a' : '#ffe6a0', transparent: true, depthWrite: false, blending: T.AdditiveBlending })); gl.scale.set(.4, .4, 1); gl.position.set(x, .3, z); g.add(gl);
  return { k, x, z, m, gl };
}
function disposeGroup(g) { g.traverse(o => { if (o.geometry && !geoShared(o.geometry)) o.geometry.dispose(); if (o.material && o.material.map && o.material.map !== (MAT[o.material.name] || {}).map && o.material.userData.own) o.material.map.dispose(); }); }
const geoShared = g => { for (const v of geoBox.values()) if (v === g) return true; return false; };
function streamSegs() {
  const pi = Math.floor(-PL.z / SEG);
  while (RN.next <= pi + 5) { RN.segs.push(mkSeg(RN.next)); RN.next++; }
  while (RN.segs.length && RN.segs[0].i < pi - 2) { const s = RN.segs.shift(); R.world.remove(s.g); s.g.traverse(o => { if (o.isMesh && o.geometry && !geoShared(o.geometry)) o.geometry.dispose(); }); RN.picks = RN.picks.filter(q => q.m.parent !== s.g); }
}
/* ---------- забег ---------- */
function newRun(demo) {
  for (const s of RN.segs) R.world.remove(s.g); for (const f of RN.foes) f.rig.root.parent && f.rig.root.parent.remove(f.rig.root);
  Object.assign(RN, { segs: [], foes: [], picks: [], next: 0, dist: 0, kills: 0, lives: 3, spawnT: 3, bossAt: 400, boss: null, over: 0, sect: -1, sectT: 0, transfer: 0 });
  try { RN.best = +localStorage.getItem('torsoRunBest') || 0; } catch (e) {}
  G.demo = !!demo; G.mode = 'run'; G.fade = 1;
  Object.assign(PL, { x: 0, z: 2, a: PI, aim: 0, aimA: PI, spread: 1, cd: 0, act: '', actT: 0, inv: 0, hp: 100, conc: 0, walk: 0, w: 'pistol', mag: { pistol: 8, shotgun: 2 }, shells: demo ? 99 : 4, grabF: null, mash: 0 });
  PL.limbs = { armL: mkLimb(1), armR: mkLimb(1), legL: mkLimb(1), legR: mkLimb(1) }; resetLimbVis(); showGun(PL.rig, PL.w);
  streamSegs();
}
function resetLimbVis() { for (const j of ['shL', 'shR', 'hipL', 'hipR']) PL.rig.j[j].userData.tier = 0; setLimbs(PL.rig, PL.limbs); }
const FOE = { deaf: { n: 'Сплётка', hp: 60, spd: 1.6, reach: 1.25, pts: 10 }, whisp: { n: 'Ползун', hp: 28, spd: 4.2, reach: 1.8, pts: 8 }, bell: { n: 'Ком', hp: 420, spd: .9, reach: 2.7, pts: 150 } };
function spawnFoe(kind, x, z) { const rig = makeRig(kind), f = { kind, rig, x, z, a: 0, hp: FOE[kind].hp * (1 + RN.dist / 2500), maxhp: 0, st: 'chase', t: 0, ph: rnd(0, 6), vx: 0, vz: 0, sph: [], hit: 0, open: 0, oc: 0 }; f.maxhp = f.hp; rig.root.position.set(x, 0, z); R.world.add(rig.root); RN.foes.push(f); return f; }
function spawnStep(dt) {
  if (RN.boss || RN.over || G.mode !== 'run') return;
  if (-PL.z > RN.bossAt) { RN.bossAt += 400; RN.boss = spawnFoe('bell', 0, PL.z - 13); say(tr('КОМ перегородил коридор. Бей в сердце, когда оно раскрывается!'), 3.5); SND('boss'); return; }
  RN.spawnT -= dt; const a = AU(), mus = a.playing && MU.onBeat;
  if (RN.spawnT <= 0 || (mus && RN.spawnT < .9)) { const lvl = Math.min(1, -PL.z / 1500); RN.spawnT = rnd(1.6, 2.8) * (1 - lvl * .45);
    const ahead = RN.segs.filter(s => s.door && s.door.open && s.door.z < PL.z - 10 && s.door.z > PL.z - 24), d = ahead.length && Math.random() < .6 ? pick(ahead).door : null;
    const kind = Math.random() < .4 + lvl * .15 ? 'whisp' : 'deaf'; spawnFoe(kind, d ? d.x : rnd(-2.2, 2.2), d ? d.z : PL.z - rnd(15, 22)); }
}
/* ---------- Торсо в забеге ---------- */
function limbFx() { const a = nArms(), l = nLegs(); return { a, l, spd: l === 2 ? 1 : l === 1 ? .55 : a ? .35 : .16, canShoot: a > 0, two: a === 2, canKick: l > 0, canDodge: l === 2, crawl: l === 0, hop: l === 1 }; }
function runStep(dt) {
  const p = PL, lf = limbFx(); p.inv = Math.max(0, p.inv - dt); p.cd = Math.max(0, p.cd - dt); p.conc = Math.max(0, p.conc - dt); if (p.act) p.actT += dt;
  if (RN.transfer > 0) { RN.transfer -= dt; if (RN.transfer <= 0) G.fade = 1; return; }
  if (p.act === 'dead') { if (p.actT > 1.6) transferBody(); return; }
  if (p.act === 'grabbed') { const f = p.grabF, arm = p.limbs.armL ? 'armL' : p.limbs.armR ? 'armR' : null; p.hp -= 5 * dt; G.hurt = Math.max(G.hurt, .5); if (arm) { p.limbs[arm].hp -= 16 * dt; if (p.limbs[arm].hp <= 0) loseLimb(arm); }
    if (IN.mash) { p.mash++; kick(p.rig, 'chest', 0, rnd(-.3, .3), 0); } if (p.mash >= 5 || !f || f.st !== 'grab') { if (f && f.st === 'grab') { f.st = 'stag'; f.t = 0; f.z -= .9; pop(tr('Вырвалась!'), '#9fd8ff'); } p.act = ''; p.grabF = null; p.inv = .8; } if (p.hp <= 0) dieRun(); return; }
  if (p.act === 'hurt' && p.actT > .4) p.act = ''; if (p.act === 'heal' && p.actT > .6) p.act = '';
  if (p.act === 'rel' && p.actT > (WPN[p.w].rel * (lf.two ? 1 : 1.8))) { finishReload(); p.act = ''; }
  if (p.act === 'kick' && p.actT > .2 && !p.kHit) { p.kHit = 1; kickHit(); } if (p.act === 'kick' && p.actT > .5) p.act = '';
  if (p.act === 'dodge') { p.x += Math.sin(p.dodgeA) * 6 * (1 - p.actT / .35) * dt; if (p.actT > .35) p.act = ''; }
  const tempo = clamp((E.RB && E.RB.tempo) || 1, .85, 1.35), blocked = RN.boss && RN.boss.st !== 'dead' && p.z - RN.boss.z < 4.5;
  const aim = IN.aim && lf.canShoot && !p.act; let fwd = blocked ? 0 : 3.1 * tempo * lf.spd * (aim ? .45 : 1) * (IN.mz < 0 ? 1.25 : IN.mz > 0 ? .5 : 1);
  if (p.act === 'rel' || p.act === 'heal') fwd *= .6;
  p.z -= fwd * dt; RN.dist = Math.max(RN.dist, -p.z); p.x = clamp(p.x + IN.mx * 2.6 * lf.spd * (aim ? .5 : 1) * dt, -HALF + .4, HALF - .4); p.walk += dt * (lf.crawl ? 3 : lf.hop ? 5 : 9) * Math.max(.3, fwd / 3); p.moving = fwd > .1 || Math.abs(IN.mx) > .1;
  if (aim) { if (p.aim === 0) { const t = nearestFoe(); p.aimA = t ? Math.atan2(t.x - p.x, t.z - p.z) : PI; } p.aim = Math.min(1, p.aim + dt / (lf.two ? .5 : .75));
    if (IN.mouseAim) p.aimA = Math.atan2(IN.mouseAim.x - p.x, IN.mouseAim.z - p.z); else { const t = nearestFoe(); if (t) p.aimA = dampA(p.aimA, Math.atan2(t.x - p.x, t.z - p.z), 1 - Math.exp(-dt * 6)); p.aimA += IN.rot * dt * 2.4; }
    if (p.conc > 0) p.aimA += Math.sin(G.t * 2.3) * dt * 3;
    p.a = dampA(p.a, p.aimA, 1 - Math.exp(-dt * 18)); p.spread = lerp(1, lf.two ? .12 : .22, smooth(p.aim)); if (IN.fire) { if (WPN[p.w].two && !lf.two) { say(tr('Обрез одной рукой не удержать.'), 1.4); p.w = 'pistol'; showGun(p.rig, 'pistol'); } else fireRun(); } }
  else { p.aim = Math.max(0, p.aim - dt * 5); p.spread = 1; p.a = dampA(p.a, PI + IN.mx * -.5, 1 - Math.exp(-dt * 8)); }
  if (!p.act && !aim) { if (IN.dodge && lf.canDodge) { p.act = 'dodge'; p.actT = 0; p.inv = .35; p.dodgeA = IN.mx ? Math.sign(IN.mx) * PI / 2 : (Math.random() < .5 ? -1 : 1) * PI / 2; }
    if (IN.kick && lf.canKick) { p.act = 'kick'; p.actT = 0; p.kHit = 0; SND('swish'); } if (IN.rel && lf.canShoot) startReload(); if (IN.w1) { p.w = 'pistol'; showGun(p.rig, p.w); } if (IN.w2 && p.shells > 0) { p.w = 'shotgun'; showGun(p.rig, p.w); } }
  // подбор: конечности — сразу в пустой разъём, патроны, ремкомплект, изолента
  for (let i = RN.picks.length - 1; i >= 0; i--) { const q = RN.picks[i]; if (Math.hypot(q.x - p.x, q.z - p.z) > 1.1) continue; const lim = q.k.startsWith('arm') || q.k.startsWith('leg');
    if (lim) { const slot = (q.k.startsWith('arm') ? ['armR', 'armL'] : ['legL', 'legR']).find(s => !p.limbs[s]); if (!slot) continue; p.limbs[slot] = mkLimb(+q.k.slice(-1)); setLimbs(p.rig, p.limbs); showGun(p.rig, p.w); pop(tf('Пристёгнута: {0}', tr(LNAME[slot])), '#9fffc0'); SND('unlock'); }
    else if (q.k === 'shells') { p.shells += 4; pop(tr('+4 дроби'), '#ffd23f'); } else if (q.k === 'medkit') { p.hp = Math.min(100, p.hp + 50); pop(tr('Корпус залатан'), '#9fffc0'); } else if (q.k === 'tape') { for (const k of LIMBS) if (p.limbs[k]) p.limbs[k].hp = p.limbs[k].max; pop(tr('Изолента: конечности целы'), '#9fffc0'); }
    q.m.parent && q.m.parent.remove(q.m); q.gl.parent && q.gl.parent.remove(q.gl); RN.picks.splice(i, 1); SND('pick'); }
  p.rig.root.position.set(p.x, 0, p.z); p.rig.root.rotation.y = p.a;
  if (p.hp <= 0) dieRun();
}
const WPN = { pistol: { mag: 8, dmg: 16, rel: 1.1, cd: .26 }, shotgun: { mag: 2, dmg: 10, pel: 6, rel: 1.6, cd: .7, two: 1 } };
function nearestFoe() { let b = null, bd = 14; for (const f of RN.foes) { if (f.st === 'dead' || f.st === 'down') continue; const d = Math.hypot(f.x - PL.x, f.z - PL.z); if (d < bd && f.z < PL.z + 2) { bd = d; b = f; } } return b; }
function startReload() { const w = WPN[PL.w]; if (PL.mag[PL.w] >= w.mag) return; if (beat() && AU().playing) { finishReload(); pop(tr('Перезарядка в долю!'), '#ffd23f'); return; } PL.act = 'rel'; PL.actT = 0; SND('reload'); }
function finishReload() { const p = PL; if (p.w === 'shotgun') { const n = Math.min(2 - p.mag.shotgun, p.shells); p.shells -= n; p.mag.shotgun += n; if (!p.mag.shotgun) { p.w = 'pistol'; showGun(p.rig, 'pistol'); } } else p.mag.pistol = 8; }
function fireRun() {
  const p = PL, w = WPN[p.w]; if (p.cd > 0 || p.aim < .3) return; if (p.mag[p.w] <= 0) { startReload(); return; }
  p.mag[p.w]--; p.cd = w.cd; const bh = beat() && AU().playing ? 1 : 0; gunTip(p.rig, p.w, _t2); const o = _t2.clone(); o.y = Math.max(o.y, nLegs() ? 1 : .35);
  R.muzzle.position.copy(o); R.muzzle.intensity = 6; R.flashSpr.position.copy(o); R.flashSpr.visible = true; R.flashSpr.userData.t = .06; burst(o, 1, C_BRASS, .8, 2, 9, 1.2);
  const pel = w.pel || 1; for (let i = 0; i < pel; i++) shootRun(o, p.aimA + (Math.random() - .5) * 2 * (pel > 1 ? .16 : p.spread * .13 + .01), w.dmg * (bh ? 1.5 : 1), pel > 1);
  const big = p.w === 'shotgun' ? 1.8 : 1, sd = p.limbs.armR ? 'R' : 'L'; kick(p.rig, 'sh' + sd, -.55 * big, 0, 0); kick(p.rig, 'chest', -.12 * big, 0, 0); if (nArms() === 2) kick(p.rig, 'sh' + (sd === 'R' ? 'L' : 'R'), -.4 * big, 0, 0);
  p.spread = Math.min(1, p.spread + .3 * big); p.aim = Math.max(.35, p.aim - .25 * big); SND(p.w === 'shotgun' ? 'shotgun' : 'shot'); if (bh) { pop(tr('В долю! ×1.5'), '#ffd23f'); R.laserGold = .25; }
  if (p.w === 'shotgun' && !p.mag.shotgun && !p.shells) { p.w = 'pistol'; showGun(p.rig, 'pistol'); }
}
function shootRun(o, a, dmg, pellet) {
  const dx = Math.sin(a), dz = Math.cos(a); let best = null, bt = 22; const low = o.y < .6;
  if (Math.abs(dx) > 1e-6) { const t = ((dx > 0 ? HALF : -HALF) - o.x) / dx; if (t > 0 && t < bt) { bt = t; best = { wall: 1 }; } }
  for (const f of RN.foes) { if (f.st === 'dead') continue; hitSpheres(f.rig, f.sph); for (const s of f.sph) { const t = raySph(o, dx, dz, s.p, s.r, low || f.st === 'down' || f.st === 'fall'); if (t != null && t < bt) { bt = t; best = { f, part: s.part }; } } }
  const hp = _t1.set(o.x + dx * bt, o.y, o.z + dz * bt); if (!pellet || Math.random() < .5) R.tracers.push({ a: o.clone(), b: hp.clone(), t: .05 });
  if (!best) return; if (best.wall) { burst(hp, pellet ? 1 : 4, C_SPARK, 1.5, 1.5, 9, .3); return; }
  hitRun(best.f, dmg, best.part, a, hp);
}
function raySph(o, dx, dz, c, r, low) { const ex = c.x - o.x, ez = c.z - o.z, t = ex * dx + ez * dz; if (t < 0) return null; const px = o.x + dx * t - c.x, pz = o.z + dz * t - c.z, py = 0; const d2 = px * px + pz * pz, rr = r * (low ? 1.5 : 1.3); if (d2 > rr * rr) return null; return t - Math.sqrt(rr * rr - Math.min(d2, rr * rr)) * .5; }
function hitRun(f, dmg, part, a, hp) {
  let mul = part === 'head' ? 2 : 1; if (f.kind === 'bell') { if (f.open > 0 && part === 'body') { mul = 3; pop(tr('В сердце!'), '#ffd23f'); } else if (part !== 'head') mul = .3; }
  burst(hp, 6, C_ICE, 2.2, 2, 9, .6); burst(hp, 4, C_ICH, 1.5, 1.5, 9, .5); f.hit = .12; SND('hit');
  if (f.st === 'down' || f.st === 'fall') { f.hp -= dmg; if (f.hp < -30) gib(f); return; }
  f.hp -= dmg * mul; kick(f.rig, 'chest', -.35, rnd(-.3, .3), 0); kick(f.rig, 'head', -.4, rnd(-.4, .4), 0); if (f.kind !== 'bell') { f.vx += Math.sin(a) * 1.2; f.vz += Math.cos(a) * 1.2; }
  if (f.hp <= 0) { if (f.kind === 'bell') { f.st = 'die'; f.t = 0; RN.kills++; RN.score = (RN.score || 0) + FOE.bell.pts; pop(tr('КОМ разорван! +150'), '#ffd23f'); SND('boss'); return; } if (f.kind === 'deaf') { f.st = 'fall'; f.t = 0; f.hp = 0; } else gib(f); countKill(f); return; }
  if (f.kind !== 'bell' && Math.random() < (part === 'leg' ? .5 : .25)) { f.st = 'stag'; f.t = 0; }
}
function countKill(f) { if (f.counted) return; f.counted = 1; RN.kills++; RN.score = (RN.score || 0) + FOE[f.kind].pts; }
function gib(f) { f.rig.j.chest.getWorldPosition(_t1); burst(_t1, 36, C_ICE, 3, 3.5, 9, 1.1); burst(_t1, 14, C_ICH, 2, 2, 9, .8); f.st = 'dead'; f.rig.root.visible = false; SND('shatter'); countKill(f); }
function kickHit() { for (const f of RN.foes) { if (f.st === 'dead') continue; const d = Math.hypot(f.x - PL.x, f.z - PL.z); if (d > 1.6) continue; if (f.st === 'down' || f.st === 'fall') { gib(f); pop(tr('Добита!'), '#ffd23f'); return; } if (f.kind !== 'bell') { f.st = 'fall'; f.t = 0; f.hp = Math.min(f.hp, 0); countKill(f); pop(tr('Сбита с ног!'), '#ffd23f'); SND('thud'); return; } } }
function loseLimb(k) { const l = PL.limbs[k]; if (!l) return; PL.limbs[k] = null; setLimbs(PL.rig, PL.limbs); showGun(PL.rig, PL.w); PL.rig.j[LIMBJ[k]].getWorldPosition(_t1); burst(_t1, 26, C_ICH, 2.5, 2.5, 9, 1); burst(_t1, 10, C_SPARK, 2, 2, 9, .5);
  const arm = k.startsWith('arm'), m = new T.Mesh(bx(arm ? .1 : .14, arm ? .55 : .85, arm ? .1 : .14), lmat(l.tier === 1 ? l.col : TIER[l.tier].col)); m.position.copy(_t1); m.castShadow = true; const sg = RN.segs.find(s => PL.z <= s.z1 && PL.z >= s.z0); (sg ? sg.g : R.world).add(m);
  R.fly = R.fly || []; R.fly.push({ m, vx: rnd(-2, 2), vy: rnd(2, 4), vz: rnd(-1, 3), rx: rnd(-8, 8), rz: rnd(-8, 8), t: 0 }); pop(tf('Оторвана {0}!', tr(LNAME[k])), '#ff5a5a'); SND('crunch'); G.hurt = 1; if (!nArms()) PL.aim = 0; }
function hurtRun(n, a, part) {
  const p = PL; if (p.inv > 0 || p.act === 'dead') return; p.hp -= n; G.hurt = 1; p.act = 'hurt'; p.actT = 0; p.inv = .5; p.aim = 0; kick(p.rig, 'chest', -.5, 0, rnd(-.3, .3)); SND('hurt');
  if (part === 'leg') { const k = p.limbs.legL && p.limbs.legR ? pick(['legL', 'legR']) : p.limbs.legL ? 'legL' : p.limbs.legR ? 'legR' : null; if (k) { p.limbs[k].hp -= n * 1.4; if (p.limbs[k].hp <= 0) loseLimb(k); } }
  if (part === 'head') { p.conc = 6; pop(tr('Удар по голове — прицел плывёт'), '#ffb38a'); }
  if (p.hp <= 0) dieRun();
}
function dieRun() { if (PL.act === 'dead') return; PL.act = 'dead'; PL.actT = 0; PL.hp = 0; SND('die'); }
function transferBody() { // станция пересаживает сознание в другое тело дальше по коридору
  RN.lives--; if (RN.lives <= 0) { RN.over = 1; G.mode = 'over'; G.overT = 0; const sc = Math.round(RN.dist + (RN.score || 0)); if (sc > RN.best) { RN.best = sc; try { localStorage.setItem('torsoRunBest', String(sc)); } catch (e) {} } return; }
  const p = PL; p.z -= 9; p.x = rnd(-1.5, 1.5); p.hp = 100; p.act = ''; p.conc = 0; p.inv = 2; p.limbs = {}; for (const k of LIMBS) p.limbs[k] = Math.random() < .7 ? mkLimb(Math.random() < .2 ? 2 : 1) : null; if (!p.limbs.armL && !p.limbs.armR) p.limbs.armR = mkLimb(1);
  resetLimbVis(); showGun(p.rig, p.w); for (const f of RN.foes) if (Math.abs(f.z - p.z) < 6 && f.kind !== 'bell') { f.st = 'dead'; f.rig.root.visible = false; }
  RN.transfer = 1.2; say(tf('ПЕРЕНОС СОЗНАНИЯ… новое тело. Капсул осталось: {0}', RN.lives), 3); streamSegs();
}
/* ---------- враги ---------- */
function foesRun(dt) {
  const p = PL;
  for (let i = RN.foes.length - 1; i >= 0; i--) { const f = RN.foes[i]; if (f.st === 'dead' || f.z > p.z + 9) { if (f.st === 'dead' || f.z > p.z + 9) { f.rig.root.parent && f.rig.root.parent.remove(f.rig.root); RN.foes.splice(i, 1); if (f === RN.boss) RN.boss = null; } continue; }
    const D = FOE[f.kind], d = Math.hypot(p.x - f.x, p.z - f.z), toP = Math.atan2(p.x - f.x, p.z - f.z), agg = MU.agg; f.t += dt; f.hit = Math.max(0, f.hit - dt);
    const move = sp => { f.a = dampA(f.a, toP, 1 - Math.exp(-dt * (f.kind === 'whisp' ? 8 : 3))); f.x += Math.sin(f.a) * sp * dt; f.z += Math.cos(f.a) * sp * dt; f.ph += dt * sp * 3.6; };
    f.x += f.vx * dt; f.z += f.vz * dt; f.vx *= Math.exp(-dt * 6); f.vz *= Math.exp(-dt * 6); const alive = p.act !== 'dead' && !RN.transfer;
    switch (f.st) {
      case 'chase': if (!alive) break; if (f.kind === 'deaf') { move(D.spd * agg); if (d < D.reach) { f.st = 'wind'; f.t = 0; SND('groan'); } }
        else if (f.kind === 'whisp') { move(D.spd * agg); if (d < D.reach && f.t > .6) { f.st = 'lunge'; f.t = 0; f.la = toP; SND('whisper'); } }
        else { move(D.spd * agg); if (d < D.reach) { f.st = 'slam'; f.t = 0; } } break;
      case 'wind': f.a = dampA(f.a, toP, 1 - Math.exp(-dt * 4)); if (f.t > .7) { if (d < D.reach + .3 && p.inv <= 0 && p.act !== 'grabbed' && alive) { f.st = 'grab'; p.act = 'grabbed'; p.actT = 0; p.mash = 0; p.grabF = f; SND('scream'); } else { f.st = 'chase'; f.t = 0; } } break;
      case 'grab': f.a = toP; f.x = lerp(f.x, p.x - Math.sin(toP) * .6, .2); f.z = lerp(f.z, p.z - Math.cos(toP) * .6, .2); if (p.act !== 'grabbed') { f.st = 'stag'; f.t = 0; } break;
      case 'lunge': { const s = f.t < .4 ? 7 : 0; f.a = f.la; f.x += Math.sin(f.la) * s * dt; f.z += Math.cos(f.la) * s * dt; if (!f.bit && d < .8) { f.bit = 1; hurtRun(9, toP, 'leg'); } if (f.t > .8) { f.st = 'chase'; f.t = 0; f.bit = 0; } break; }
      case 'slam': f.a = dampA(f.a, toP, 1 - Math.exp(-dt * 2)); if (!f.slm && f.t > 1) { f.slm = 1; _t1.set(f.x + Math.sin(f.a) * 1.4, .1, f.z + Math.cos(f.a) * 1.4); burst(_t1, 40, C_ICE, 4, 2, 9, .9); SND('slam'); if (Math.hypot(p.x - _t1.x, p.z - _t1.z) < 2.8) hurtRun(24, f.a, 'head'); } if (f.t > 2.1) { f.st = 'chase'; f.t = 0; f.slm = 0; } break;
      case 'stag': if (f.t > .9) { f.st = 'chase'; f.t = 0; } break;
      case 'fall': if (f.t > .6) { f.st = 'down'; f.t = 0; } break;
      case 'down': if (f.t > 6) gib(f); break;
      case 'die': if (f.t > 2) { f.st = 'dead'; f.rig.j.chest.getWorldPosition(_t1); burst(_t1, 60, C_ICE, 4, 4, 9, 1.4); } break;
    }
    if (f.kind === 'bell') { f.open = Math.max(0, f.open - dt); f.oc += dt; if ((MU.onBeat && f.oc > .9) || (!AU().playing && f.oc > 1.8)) { f.open = .55; f.oc = 0; } if (f.rig.j.core) f.rig.j.core.material.color.set(f.open > 0 ? '#ffffff' : '#ff2a3a'); }
    f.x = clamp(f.x, -HALF + .4, HALF - .4);
    for (const o of RN.foes) if (o !== f && o.st !== 'dead' && o.st !== 'down') { const dd = Math.hypot(f.x - o.x, f.z - o.z); if (dd < .7 && dd > 1e-3) { const k = (.7 - dd) / dd * .5; f.x += (f.x - o.x) * k; f.z += (f.z - o.z) * k; } }
    f.rig.root.position.set(f.x, 0, f.z); f.rig.root.rotation.y = f.a; foeAnimRun(f, dt);
  }
}
function foeAnimRun(f, dt) {
  const r = f.rig, P = P0(), t = (r.t += dt), s = Math.sin(f.ph), mv = f.st === 'chase' || f.st === 'lunge' ? 1 : .2;
  if (f.kind === 'deaf' || f.kind === 'whisp') { // четвероногие: тело горизонтально, руки — передние лапы
    P.hipY = f.kind === 'whisp' ? -.55 : -.3; setJ(P, 'spine', f.kind === 'whisp' ? 1.3 : 1.05); setJ(P, 'neck', -.8); setJ(P, 'head', -.3 + Math.sin(t * 7) * .1, Math.sin(t * 1.3) * .5, Math.sin(t * 2.2) * .3);
    setJ(P, 'shL', -1.3 + s * .6 * mv, 0, -.2); setJ(P, 'shR', -1.3 - s * .6 * mv, 0, .2); setJ(P, 'elL', -.25); setJ(P, 'elR', -.25);
    setJ(P, 'hipL', -.9 - s * .5 * mv); setJ(P, 'hipR', -.9 + s * .5 * mv); setJ(P, 'knL', 1.4); setJ(P, 'knR', 1.4);
    if (f.st === 'wind' || f.st === 'grab') { setJ(P, 'spine', .3); setJ(P, 'shL', -2.4, .3, 0); setJ(P, 'shR', -2.4, -.3, 0); P.hipY = -.05; }
    if (f.st === 'lunge') { setJ(P, 'spine', .9); setJ(P, 'shL', -2.6); setJ(P, 'shR', -2.6); P.hipY = -.25; }
    if (f.st === 'stag') { setJ(P, 'spine', .5 + Math.sin(f.t * 9) * .3, Math.sin(f.t * 7) * .4); }
    if (f.st === 'fall' || f.st === 'down') { P.rz = PI / 2 * .9; P.lift = .2; setJ(P, 'shL', -.4 + Math.sin(t * 13) * .2); }
  } else { // Ком
    gait(P, f.ph, f.st === 'chase' ? .6 : 0, true); setJ(P, 'spine', .3); setJ(P, 'shL', -.4, 0, -.5); setJ(P, 'shR', -.4, 0, .5); setJ(P, 'elL', -.6); setJ(P, 'elR', -.6);
    if (f.st === 'slam') { const k = Math.min(1, f.t); if (f.t < 1) { setJ(P, 'shL', -2.9 * k, 0, -.2); setJ(P, 'shR', -2.9 * k, 0, .2); setJ(P, 'spine', -.2 * k); } else { setJ(P, 'shL', -1, 0, -.2); setJ(P, 'shR', -1, 0, .2); setJ(P, 'spine', .8); P.hipY = -.25; } }
    if (f.st === 'die') { P.rx = -PI / 2 * sat(f.t / 1.4); P.lift = .3 * sat(f.t / 1.4); }
  }
  if (r.j.xa) for (const a of r.j.xa) { a.userData.ph += dt * (2 + MU.kick * 6); a.rotation.x += Math.sin(a.userData.ph) * dt * 1.5; a.userData.f.rotation.x = Math.sin(a.userData.ph * 1.7) * .9; }
  applyPose(r, P, dt, f.st === 'lunge' ? 18 : 10);
  const hit = f.hit > 0; if (hit !== !!f._hv) { f._hv = hit; r.root.traverse(o => { if (o.isMesh && o.material.emissive) { if (hit) { o.userData.em = o.material; o.material = o.material.clone(); o.material.emissive = new T.Color('#6a3a3a'); } else if (o.userData.em) { o.material.dispose(); o.material = o.userData.em; } } }); }
}
function torsoAnim(dt) {
  const p = PL, r = p.rig, P = P0(), t = (r.t += dt), lf = limbFx(), aimSide = p.limbs.armR ? 'R' : 'L', off = aimSide === 'R' ? 'L' : 'R';
  breathe(P, t, 1);
  if (lf.crawl) { P.rx = PI / 2 * .92; P.lift = .17; const s = Math.sin(p.walk); setJ(P, 'shL', -2.7 + s * .5, 0, -.2); setJ(P, 'shR', -2.7 - s * .5, 0, .2); setJ(P, 'elL', -.4 - Math.max(0, s) * .6); setJ(P, 'elR', -.4 - Math.max(0, -s) * .6); setJ(P, 'head', -.9); setJ(P, 'spine', Math.sin(p.walk * .5) * .05, s * .1); }
  else if (lf.hop) { const s = Math.abs(Math.sin(p.walk)), leg = p.limbs.legL ? 'L' : 'R'; P.hipY = -.08 + s * .12 * (p.moving ? 1 : 0); setJ(P, 'hip' + leg, -.3 * s); setJ(P, 'kn' + leg, .7 * (1 - s)); setJ(P, 'spine', .25); P.rz = (leg === 'L' ? .08 : -.08); setJ(P, 'shL', .2, 0, -.5); setJ(P, 'shR', .2, 0, .5); }
  else if (p.moving) { gait(P, p.walk, 1, true); setJ(P, 'spine', .22); setJ(P, 'elL', -1.2); setJ(P, 'elR', -1.2); }
  if (p.aim > 0 && !p.act) { const k = smooth(p.aim), sg = p.w === 'shotgun';
    if (lf.crawl) { setJ(P, 'sh' + aimSide, -2.9 * k, 0, 0); setJ(P, 'el' + aimSide, 0); setJ(P, 'head', -1.2); }
    else { setJ(P, 'sh' + aimSide, (sg ? -1.45 : -1.57) * k, aimSide === 'R' ? .05 : -.05, 0); setJ(P, 'el' + aimSide, 0); if (lf.two) { setJ(P, 'sh' + off, -1.35 * k, (off === 'L' ? .55 : -.55) * k, 0); setJ(P, 'el' + off, -.55 * k); } setJ(P, 'chest', 0, (aimSide === 'R' ? .12 : -.12) * k, 0); } }
  if (p.act === 'rel') { setJ(P, 'sh' + aimSide, -.9, 0, 0); setJ(P, 'el' + aimSide, -.6); setJ(P, 'sh' + off, -.7 + Math.sin(p.actT * 10) * .15, .6, 0); setJ(P, 'el' + off, -1.3); setJ(P, 'head', .45); }
  if (p.act === 'kick') { const k = p.actT < .2 ? p.actT / .2 : 1 - (p.actT - .2) / .3, leg = p.limbs.legR ? 'R' : 'L'; setJ(P, 'hip' + leg, -1.6 * k); setJ(P, 'spine', -.3 * k); }
  if (p.act === 'dodge') { setJ(P, 'spine', .5); P.hipY = -.3; setJ(P, 'knL', 1); setJ(P, 'knR', 1.2); P.rz = Math.sign(p.dodgeA) * -.3; }
  if (p.act === 'hurt') { setJ(P, 'spine', -.3); setJ(P, 'head', -.5); }
  if (p.act === 'grabbed') { const w = Math.sin(t * 16) * .2; setJ(P, 'shL', -1.4 + w, .4, 0); setJ(P, 'shR', -1.4 - w, -.4, 0); setJ(P, 'spine', -.25, w); setJ(P, 'head', -.4, w * 2, 0); }
  if (p.act === 'dead') { const k = sat(p.actT / 1); P.rx = -PI / 2 * k; P.lift = .15 * k; }
  applyPose(r, P, dt, p.act === 'kick' ? 28 : p.aim > 0 ? 18 : 12);
}

/* ---------- герои: живые модели на подиуме ---------- */
const HEROES = [
  { k: 'irma', n: 'Торсо', r: 'биоробот-ветеран, главная героиня', t: 'Имени нет — только кличка. Боевой стаж шесть лет, места в обществе ноль. Северный Директорат отправил её на «Колыбель-9» на убой. Руки и ноги съёмные: их можно потерять, снять с чужого тела или купить. В голове два чужих голоса.' },
  { k: 'artem', n: 'Артём Ясенев', r: 'узник №7, учёный', t: 'Сказал «нет» опытам и остался на станции в камере. Для Директората он «доктор Ясень», цель на ликвидацию. Для голоса в голове Торсо — потерянный сын Тёма. На деле ни то ни другое. Может сварить лекарство от штамма.' },
  { k: 'nanny', n: 'Няня', r: 'главный компьютер станции', t: 'Когда-то пела детям колыбельные по громкой связи. Знает, что детей на борту нет. Если найти её терминал, будет подсказывать, где Торсо обманывают.' },
  { k: 'zoya', n: 'Бабка Зоя', r: 'староста поселения «Теплица»', t: 'Семеро выживших на агропалубе, было девять. Кочуют, пока трубы греют. Им нужен воздух, а Зоя знает, где достать допуск в лабораторный блок.' },
  { k: 'kuzya', n: 'Кузя-протезист', r: 'торговец конечностями', t: 'Руки и ноги «с честных покойников», всё на стандартном разъёме. Сам собран из четырёх разных людей. Здесь конечность — валюта, а лом — мелочь на сдачу.' },
  { k: 'deaf', n: 'Сплётка', r: 'заражённые', t: 'Соборный штамм не убивает. Он склеивает людей в одно: кожу, память, голоса. Четыре ноги, чужие руки, несколько голов. Хватает за руку и отрывает её.' },
  { k: 'whisp', n: 'Ползун', r: 'заражённые', t: 'Обрубок, который научился бегать на руках. Быстрый, прыгает и вгрызается в ноги.' },
  { k: 'bell', n: 'Ком', r: 'заражённые, крупный', t: 'Десятки слипшихся тел перегораживают коридор. Сердце раскрывается в такт музыке — бей туда.' },
];
const WORLD = ['Северный Директорат и Южный Конкордат воюют бесконечно. Обе страны держат людей за расходный материал. Ветеранов вроде Торсо, которым нет места дома, отправляют на задания без возврата.',
  '«Колыбель-9» — научная станция, где вывели Соборный штамм. Эксперимент признан успешным, наблюдатели улетели. Остались слипшиеся люди, горстка выживших и узник №7.',
  'По дороге шаттл Торсо на миг «моргнул»: повстанцы «Обрыва» загрузили в неё второй голос. Теперь она ищет сына, которого нет, и злодея, который оказывается тем же человеком.',
  'Станция бесконечно перерождает Торсо в чужих телах, в случайных капсулах по всем палубам. Две дороги: спасти «сына» и держать оборону, пока он варит лекарство, — или выполнить приказ.',
  'Полная игра «Торсо» — отдельный проект, в работе. Здесь — демо.'];
function buildStage() {
  const s = R.stage; s.position.set(0, 0, 500);
  cyl(s, 1.1, 1.2, .25, MAT.metal, 0, .12, 0, 10); cyl(s, 1.12, 1.12, .03, MAT.glowR, 0, .26, 0, 10).castShadow = false;
  const bk = box(s, 8, 5, .2, MAT.wallDark, 0, 2.5, -2.4); bk.material = MAT.wallDark.clone(); bk.material.map = MAT.wallDark.map.clone(); bk.material.map.needsUpdate = true; bk.material.map.repeat.set(4, 1.6);
  box(s, .25, 5, .22, MAT.red, -1.6, 2.5, -2.28); const fl = new T.Mesh(new T.PlaneGeometry(10, 8), MAT.floorGrate); fl.rotation.x = -PI / 2; fl.receiveShadow = true; s.add(fl);
  R.hero = new T.Group(); R.hero.position.y = .26; s.add(R.hero); R.heroK = null;
}
function showHero(i) {
  const h = HEROES[i]; if (R.heroK === h.k) return; R.heroK = h.k; while (R.hero.children.length) R.hero.remove(R.hero.children[0]);
  if (h.k === 'nanny') { const room = { g: R.hero, obs: [], props: [] }; R.hero.scale.setScalar(.6); prop(room, 'nanny', 0, 0, 1); R.heroRig = null; return; }
  const rig = makeRig(h.k); R.hero.add(rig.root); R.heroRig = rig; R.hero.scale.setScalar(h.k === 'bell' ? .5 : h.k === 'deaf' ? .8 : 1);
  if (h.k === 'irma') { makeGuns(rig); rig.limbs = { armL: { tier: 2 }, armR: { tier: 1, col: '#d8c8bc' }, legL: { tier: 3 }, legR: { tier: 1, col: '#b8a090' } }; setLimbs(rig, rig.limbs); showGun(rig, 'pistol'); }
}
function heroPose(dt) {
  const rig = R.heroRig; R.hero.rotation.y += dt * .5; if (!rig) return; const P = P0(), t = (rig.t += dt); breathe(P, t, 1);
  const k = rig.kind;
  if (k === 'irma') { setJ(P, 'shR', -1.2, .1, 0); setJ(P, 'elR', -.3); setJ(P, 'shL', -.2, 0, -.2); setJ(P, 'head', .1, -.3, 0); setJ(P, 'hipL', -.15); setJ(P, 'knL', .2); }
  if (k === 'artem') { setJ(P, 'shL', -2.6, 0, -.3); setJ(P, 'shR', -2.6, 0, .3); setJ(P, 'elL', -.6); setJ(P, 'elR', -.6); setJ(P, 'head', .2); }
  if (k === 'zoya') { setJ(P, 'spine', .25); setJ(P, 'head', .1); setJ(P, 'shR', -.6, 0, .2); setJ(P, 'elR', -1); }
  if (k === 'kuzya') { setJ(P, 'shR', -1.3, -.4, 0); setJ(P, 'elR', -.4); setJ(P, 'shL', -.4, 0, -.3); setJ(P, 'head', 0, .3, 0); }
  if (k === 'deaf' || k === 'whisp') { P.hipY = k === 'whisp' ? -.55 : -.3; setJ(P, 'spine', k === 'whisp' ? 1.3 : 1.05); setJ(P, 'neck', -.8); setJ(P, 'head', -.3, Math.sin(t) * .5, Math.sin(t * 2) * .3); const s = Math.sin(t * 2); setJ(P, 'shL', -1.3 + s * .3, 0, -.2); setJ(P, 'shR', -1.3 - s * .3, 0, .2); setJ(P, 'hipL', -.9); setJ(P, 'hipR', -.9); setJ(P, 'knL', 1.4); setJ(P, 'knR', 1.4); }
  if (k === 'bell') { setJ(P, 'spine', .3); setJ(P, 'shL', -.4, 0, -.6); setJ(P, 'shR', -.4, 0, .6); setJ(P, 'elL', -.6); setJ(P, 'elR', -.6); if (rig.j.core) rig.j.core.material.color.set((AU().beatEnv || 0) > .5 || Math.sin(t * 4) > .6 ? '#fff' : '#ff2a3a'); }
  if (rig.j.xa) for (const a of rig.j.xa) { a.userData.ph += dt * 2; a.userData.f.rotation.x = Math.sin(a.userData.ph * 1.7) * .9; }
  applyPose(rig, P, dt, 8);
}
/* ---------- меню и интерфейс ---------- */
const FONT = '"Courier New", Consolas, monospace';
function txt(x, s, X, Y, sz, col, al) { x.font = 'bold ' + Math.max(6, sz | 0) + 'px ' + FONT; x.textAlign = al || 'center'; x.textBaseline = 'middle'; x.fillStyle = 'rgba(0,0,0,.75)'; x.fillText(s, X + Math.max(1, sz / 12), Y + Math.max(1, sz / 12)); x.fillStyle = col; x.fillText(s, X, Y); }
function wrap(x, s, maxW, sz) { x.font = 'bold ' + Math.max(6, sz | 0) + 'px ' + FONT; const out = []; for (const para of String(s).split('\n')) { let line = ''; for (const w of para.split(' ')) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; } out.push(line); } return out; }
let HIT = []; const hitR = (X, Y, W, H, fn) => HIT.push({ X, Y, W, H, fn });
function uiClick() { if (!PRESS('Mouse0') || !E.cv) return false; const rc = E.cv.getBoundingClientRect(); if (!rc.width) return false; const cx = (MS.x - rc.left) * E.cv.width / rc.width, cy = (MS.y - rc.top) * E.cv.height / rc.height; for (let i = HIT.length - 1; i >= 0; i--) { const h = HIT[i]; if (cx >= h.X && cx <= h.X + h.W && cy >= h.Y && cy <= h.Y + h.H) { h.fn(); return true; } } return false; }
const OK = () => PRESS('Space') || PRESS('KeyJ') || PRESS('KeyE'), BACK = () => PRESS('Tab') || PRESS('KeyK') || PRESS('Mouse2') || PRESS('KeyX') || PRESS('KeyQ');
const UP = () => PRESS('KeyW') || PRESS('ArrowUp'), DN = () => PRESS('KeyS') || PRESS('ArrowDown'), LF = () => PRESS('KeyA') || PRESS('ArrowLeft'), RT = () => PRESS('KeyD') || PRESS('ArrowRight');
const MENU = [['Бесконечный забег', () => { newRun(false); }], ['Герои', () => { G.mode = 'heroes'; G.page = 0; }], ['Мир «Торсо»', () => { G.mode = 'world'; }]];
function menuStep() {
  if (G.mode === 'menu') { if (UP()) G.sel = (G.sel + 2) % 3; if (DN()) G.sel = (G.sel + 1) % 3; const d = [1, 2, 3].find(i => PRESS('Digit' + i)); if (d) MENU[d - 1][1](); else if (OK()) MENU[G.sel][1](); return; }
  if (G.mode === 'heroes') { if (LF() || UP()) G.page = (G.page + HEROES.length - 1) % HEROES.length; if (RT() || DN()) G.page = (G.page + 1) % HEROES.length; if (BACK()) G.mode = 'menu'; return; }
  if (G.mode === 'world') { if (BACK() || OK()) G.mode = 'menu'; return; }
  if (G.mode === 'over') { G.overT += .016; if (G.overT > 1.5 && OK()) newRun(G.demo); if (G.overT > 1.5 && BACK()) G.mode = 'menu'; if (G.demo && G.overT > 4) newRun(true); }
}
function hud(x, W, H, big) {
  HIT = []; const s = W / 320, full = big || W >= 300;
  if (G.mode === 'menu') return menuScreen(x, W, H, s);
  if (G.mode === 'heroes') return heroScreen(x, W, H, s);
  if (G.mode === 'world') return worldScreen(x, W, H, s);
  const p = PL, sc = Math.round(RN.dist + (RN.score || 0));
  if (G.demo && !G.noHint && (G.logo > 0 || full)) { x.globalAlpha = Math.min(1, Math.max(.6, G.logo)); txt(x, tr('ТОРСО'), 8 * s, 12 * s, 13 * s, '#ff3a48', 'left'); txt(x, tr('демо · станция «Колыбель-9»'), 8 * s, 24 * s, 5.5 * s, '#9fb8cc', 'left'); x.globalAlpha = 1; if (full && G.mode === 'run') txt(x, tr('Клик — играть самому'), W / 2, H - 9 * s, 7 * s, 'rgba(255,255,255,.75)'); }
  else { txt(x, Math.round(RN.dist) + ' ' + tr('м'), 8 * s, 10 * s, 9 * s, '#e8f0ff', 'left'); txt(x, tf('Убито: {0} · очки {1}', RN.kills, sc), 8 * s, 20 * s, 5.5 * s, '#9fb8cc', 'left'); if (full) txt(x, tf('Рекорд: {0}', RN.best), 8 * s, 28 * s, 4.8 * s, '#c8a040', 'left'); }
  // капсулы перерождения
  for (let i = 0; i < 3; i++) { x.fillStyle = i < RN.lives ? '#7affd8' : 'rgba(120,140,150,.3)'; x.fillRect(W - (14 + i * 9) * s, 6 * s, 6 * s, 11 * s); } if (full) txt(x, tr('капсулы'), W - 23 * s, 21 * s, 4.4 * s, '#7affd8');
  // схема тела: цвет — целость конечности
  const bxX = 8 * s, bxY = H - 44 * s, c = (l) => !l ? 'rgba(60,60,70,.5)' : l.hp / l.max > .6 ? '#5aff9a' : l.hp / l.max > .3 ? '#ffd23f' : '#ff3a3a', L = p.limbs;
  x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(bxX - 3 * s, bxY - 3 * s, 30 * s, 40 * s);
  x.fillStyle = p.conc > 0 ? '#ffb38a' : '#d8dce0'; x.fillRect(bxX + 9 * s, bxY, 6 * s, 6 * s); x.fillStyle = p.hp > 60 ? '#5aff9a' : p.hp > 30 ? '#ffd23f' : '#ff3a3a'; x.fillRect(bxX + 8 * s, bxY + 7 * s, 8 * s, 12 * s);
  x.fillStyle = c(L.armR); x.fillRect(bxX + 2 * s, bxY + 7 * s, 5 * s, 12 * s); x.fillStyle = c(L.armL); x.fillRect(bxX + 17 * s, bxY + 7 * s, 5 * s, 12 * s);
  x.fillStyle = c(L.legR); x.fillRect(bxX + 8 * s, bxY + 20 * s, 3.5 * s, 13 * s); x.fillStyle = c(L.legL); x.fillRect(bxX + 12.5 * s, bxY + 20 * s, 3.5 * s, 13 * s);
  if (full) { const lf = limbFx(); txt(x, tr(lf.crawl ? 'ползком' : lf.hop ? 'на одной ноге' : !lf.canShoot ? 'без рук' : !lf.two ? 'одна рука' : 'цела'), bxX + 34 * s, bxY + 30 * s, 5 * s, lf.crawl || !lf.canShoot ? '#ff6a6a' : '#cfe8ff', 'left'); if (p.conc > 0) txt(x, tr('сотрясение'), bxX + 34 * s, bxY + 22 * s, 5 * s, '#ffb38a', 'left'); }
  // оружие
  const X1 = W - 54 * s, Y1 = H - 20 * s; x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(X1, Y1, 48 * s, 15 * s); txt(x, tr(p.w === 'shotgun' ? 'обрез' : 'пистолет'), X1 + 24 * s, Y1 + 4.5 * s, 4.6 * s, '#9fb8cc'); txt(x, p.mag[p.w] + (p.w === 'shotgun' ? ' / ' + p.shells : ' / ∞'), X1 + 24 * s, Y1 + 10.5 * s, 7 * s, p.mag[p.w] ? '#fff' : '#ff6a6a');
  if (RN.boss && RN.boss.st !== 'dead' && RN.boss.st !== 'die') { const k = Math.max(0, RN.boss.hp / RN.boss.maxhp); x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect(W * .25, 34 * s, W * .5, 5 * s); x.fillStyle = '#c0202a'; x.fillRect(W * .25, 34 * s, W * .5 * k, 5 * s); txt(x, tr('КОМ'), W / 2, 30 * s, 6 * s, '#ff6a6a'); }
  if (p.act === 'grabbed' && !G.demo) txt(x, tr('ВЫРЫВАЙСЯ! ПРОБЕЛ / ЛКМ'), W / 2, H * .3, 10 * s, '#ff4a4a');
  if (RN.sectT > 0) { x.globalAlpha = Math.min(1, RN.sectT); txt(x, tr(SECT[RN.sect % SECT.length].n), W / 2, H * .22, 9 * s, '#cfe8ff'); x.globalAlpha = 1; }
  G.pops.forEach((q, i) => { x.globalAlpha = Math.max(0, 1 - q.t / 2); txt(x, q.s, W / 2, H * .62 - q.t * 10 * s - i * 9 * s, 6.5 * s, q.col); }); x.globalAlpha = 1;
  if (G.msgT > 0) { x.globalAlpha = Math.min(1, G.msgT * 2); wrap(x, G.msg, W * .8, 6.5 * s).forEach((l, i) => txt(x, l, W / 2, H * .14 + i * 8.5 * s, 6.5 * s, '#e8f0ff')); x.globalAlpha = 1; }
  if (G.mode === 'over') { x.fillStyle = 'rgba(20,0,4,.75)'; x.fillRect(0, 0, W, H); txt(x, tr('КАПСУЛЫ КОНЧИЛИСЬ'), W / 2, H * .34, 14 * s, '#ff3a48'); txt(x, tf('{0} м · убито {1} · очки {2}', Math.round(RN.dist), RN.kills, sc), W / 2, H * .46, 7 * s, '#e8f0ff'); txt(x, tf('Рекорд: {0}', RN.best), W / 2, H * .54, 6 * s, '#c8a040');
    if (!G.demo) { txt(x, tr('Пробел — ещё забег · Tab — меню'), W / 2, H * .66, 6 * s, '#ffd23f'); hitR(0, 0, W, H, () => newRun(false)); } }
}
function menuScreen(x, W, H, s) {
  x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(0, 0, W, H); txt(x, tr('ТОРСО'), W / 2, H * .2, 24 * s, '#ff3a48'); txt(x, tr('демо будущей игры · станция «Колыбель-9»'), W / 2, H * .2 + 17 * s, 6 * s, '#9fb8cc');
  MENU.forEach((o, i) => { const yy = H * .45 + i * 14 * s; if (i === G.sel) { x.fillStyle = 'rgba(160,40,50,.55)'; x.fillRect(W * .3, yy - 6 * s, W * .4, 12 * s); } txt(x, (i + 1) + '. ' + tr(o[0]), W / 2, yy, 7.5 * s, '#fff'); hitR(W * .3, yy - 6 * s, W * .4, 12 * s, () => { G.sel = i; o[1](); }); });
  txt(x, tr('A/D — вбок · ПКМ/K — целиться · ЛКМ/J — огонь · R — перезарядка · F — пинок · Пробел — уворот · 1/2 — оружие'), W / 2, H * .86, 4.6 * s, '#8a9aaa');
  txt(x, tr('Бежит сама. W — быстрее, S — медленнее. Конечности подбираются с тел на бегу.'), W / 2, H * .86 + 8 * s, 4.6 * s, '#8a9aaa');
  uiClick();
}
function heroScreen(x, W, H, s) {
  const h = HEROES[G.page]; x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, 0, W, H);
  const X = W * .52, w = W * .44; x.fillStyle = 'rgba(6,8,12,.82)'; x.fillRect(X, H * .12, w, H * .7); x.fillStyle = '#b01c24'; x.fillRect(X, H * .12, w, 2 * s);
  txt(x, tr(h.n), X + 6 * s, H * .12 + 12 * s, 11 * s, '#ff5a68', 'left'); txt(x, tr(h.r), X + 6 * s, H * .12 + 24 * s, 5.5 * s, '#9fb8cc', 'left');
  wrap(x, tr(h.t), w - 12 * s, 6 * s).forEach((l, i) => txt(x, l, X + 6 * s, H * .12 + 38 * s + i * 8.5 * s, 6 * s, '#d8e0ea', 'left'));
  txt(x, (G.page + 1) + ' / ' + HEROES.length, X + w / 2, H * .82 - 7 * s, 6 * s, '#7a8a9a');
  txt(x, tr('A/D — листать · Tab — назад'), W / 2, H * .93, 5 * s, '#8a9aaa'); hitR(0, 0, W * .5, H, () => { G.page = (G.page + 1) % HEROES.length; }); hitR(X, H * .12, w, H * .7, () => { G.page = (G.page + 1) % HEROES.length; }); uiClick();
}
function worldScreen(x, W, H, s) {
  x.fillStyle = 'rgba(4,5,8,.88)'; x.fillRect(0, 0, W, H); txt(x, tr('Мир «Торсо»'), W / 2, H * .1, 11 * s, '#ff3a48'); let yy = H * .2;
  WORLD.forEach(p => { wrap(x, tr(p), W * .8, 5.8 * s).forEach(l => { txt(x, l, W * .1, yy, 5.8 * s, '#d8e0ea', 'left'); yy += 8 * s; }); yy += 4 * s; });
  txt(x, tr('Пробел — назад'), W / 2, H * .94, 5 * s, '#8a9aaa'); hitR(0, 0, W, H, () => { G.mode = 'menu'; }); uiClick();
}
/* ---------- звук игры: свой тихий синтезатор, только когда играешь сам ---------- */
let AC = null;
function ac() { if (!G.play || G.demo) return null; try { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); return AC; } catch (e) { return null; } }
function sfx(k) {
  const c = ac(); if (!c) return; const t = c.currentTime, out = c.createGain(); out.gain.value = .18; out.connect(c.destination);
  const noise = (dur, f, q, v, type) => { const b = c.createBuffer(1, Math.max(1, c.sampleRate * dur | 0), c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2); const s = c.createBufferSource(); s.buffer = b; const fl = c.createBiquadFilter(); fl.type = type || 'lowpass'; fl.frequency.value = f; fl.Q.value = q || 1; const g = c.createGain(); g.gain.value = v; s.connect(fl); fl.connect(g); g.connect(out); s.start(t); };
  const tone = (f0, f1, dur, v, type) => { const o = c.createOscillator(), g = c.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + .02); };
  switch (k) {
    case 'shot': noise(.25, 2400, .7, 1.2); tone(160, 50, .15, .6, 'square'); break;
    case 'shotgun': noise(.45, 1400, .6, 1.6); tone(90, 35, .3, .9, 'square'); break;
    case 'click': tone(1800, 1200, .03, .2, 'square'); break;
    case 'reload': tone(900, 600, .05, .25, 'square'); setTimeout(() => sfx('click'), 380); break;
    case 'hit': noise(.08, 3000, 2, .5, 'bandpass'); break;
    case 'shatter': for (let i = 0; i < 5; i++) tone(2000 + Math.random() * 3000, 800, .2 + Math.random() * .2, .12, 'triangle'); noise(.3, 5000, 1, .5, 'highpass'); break;
    case 'groan': tone(110, 70, .9, .25, 'sawtooth'); break;
    case 'whisper': noise(.6, 4500, 6, .35, 'bandpass'); break;
    case 'scream': tone(420, 180, .6, .3, 'sawtooth'); noise(.5, 2000, 2, .4, 'bandpass'); break;
    case 'hurt': tone(300, 120, .2, .35, 'triangle'); break;
    case 'thud': case 'slam': noise(.3, 300, .7, k === 'slam' ? 1.6 : .9); tone(70, 30, .3, .6); break;
    case 'crunch': noise(.15, 1800, 1, .8, 'bandpass'); break;
    case 'swish': noise(.18, 1200, 2, .3, 'bandpass'); break;
    case 'door': noise(.6, 500, 1, .5); tone(80, 50, .5, .3, 'sawtooth'); break;
    case 'locked': tone(140, 120, .12, .3, 'square'); break;
    case 'unlock': tone(600, 900, .08, .2, 'square'); break;
    case 'pick': case 'paper': case 'box': tone(700, 1100, .08, .18, 'triangle'); break;
    case 'heal': tone(500, 800, .3, .15); break;
    case 'lvl': tone(523, 1046, .4, .18, 'triangle'); break;
    case 'radio': noise(.4, 3000, .5, .25, 'bandpass'); break;
    case 'power': tone(50, 120, 1.5, .5, 'sawtooth'); break;
    case 'fire': noise(.8, 900, .5, .6); break;
    case 'die': tone(220, 40, 1.8, .4, 'sawtooth'); break;
    case 'boss': tone(55, 40, 2, .6, 'sawtooth'); noise(1.2, 400, .5, .8); break;
    case 'ok': tone(660, 990, .25, .15, 'triangle'); break;
    case 'step': noise(.06, 600, 1, .2); break;
  }
}

/* ---------- демо-ИИ забега ---------- */
function aiRun(dt) {
  for (const k in IN) if (typeof IN[k] === 'number') IN[k] = 0; IN.mouseAim = null; const p = PL; if (p.act === 'dead') return;
  if (p.act === 'grabbed') { IN.mash = Math.random() < .3 ? 1 : 0; return; }
  const t = nearestFoe(), lf = limbFx(); if (p.mag[p.w] <= 0 && lf.canShoot) { IN.rel = 1; return; }
  const miss = LIMBS.some(k => !p.limbs[k]), pk = miss ? RN.picks.find(q => (q.k.startsWith('arm') || q.k.startsWith('leg')) && q.z < p.z && q.z > p.z - 12) : null;
  if (pk) IN.mx = clamp((pk.x - p.x) * 1.5, -1, 1); else IN.mx = clamp(-p.x * .4 + Math.sin(G.t * .4) * .3, -1, 1);
  if (t && lf.canShoot) { const d = Math.hypot(t.x - p.x, t.z - p.z); if (t.kind === 'whisp' && t.st === 'lunge' && d < 3 && lf.canDodge) { IN.dodge = 1; IN.mx = p.x > 0 ? -1 : 1; return; }
    if ((t.st === 'down' || t.st === 'fall') && d < 1.4 && lf.canKick) { IN.kick = 1; return; }
    if (d < 11) { IN.aim = 1; if (p.aim > .6 && Math.random() < .25) IN.fire = 1; } }
  if (p.w === 'pistol' && p.shells > 0 && t && t.kind === 'bell') IN.w2 = 1;
}
/* ---------- кадр ---------- */
function stepAll(dt) {
  G.t += dt; musicStep(dt); if (G.logo > 0) G.logo -= dt * .25; G.msgT = Math.max(0, G.msgT - dt); G.pops.forEach(q => q.t += dt); G.pops = G.pops.filter(q => q.t < 2); G.hurt = Math.max(0, G.hurt - dt * 1.5); if (G.fade > 0) G.fade = Math.max(0, G.fade - dt * 2);
  if (G.mode !== 'run') { menuStep(); if (G.mode === 'heroes' || G.mode === 'menu' || G.mode === 'world') { showHero(G.mode === 'heroes' ? G.page : 0); heroPose(dt); } return; }
  if (G.demo) aiRun(dt); else readInput();
  runStep(dt); foesRun(dt); spawnStep(dt); streamSegs();
  const si = Math.floor(-PL.z / 160); if (si !== RN.sect) { RN.sect = si; RN.sectT = si ? 2.5 : 0; } RN.sectT = Math.max(0, RN.sectT - dt);
  if (R.fly) for (const q of R.fly) { if (q.t > 3) continue; q.t += dt; q.vy -= 9 * dt; q.m.position.x += q.vx * dt; q.m.position.y = Math.max(.07, q.m.position.y + q.vy * dt); q.m.position.z += q.vz * dt; if (q.m.position.y > .08) { q.m.rotation.x += q.rx * dt; q.m.rotation.z += q.rz * dt; } else { q.vx *= .8; q.vz *= .8; } }
}
function frameAll(dt) {
  const inStage = G.mode === 'heroes' || G.mode === 'menu' || G.mode === 'world'; R.world.visible = !inStage; R.stage.visible = inStage; R.laser.visible = R.dot.visible = false;
  if (inStage) { R.cam.position.set(G.mode === 'heroes' ? 1.25 : 0, 1.6, 503.6); R.cam.lookAt(G.mode === 'heroes' ? 1.25 : 0, 1.0, 500); R.cam.position.x += 0; R.flash.intensity = 0;
    R.pool[0].position.set(1.6, 3, 502); R.pool[0].color.set('#ffe0c0'); R.pool[0].intensity = 24; R.pool[1].position.set(-2, 2, 498.5); R.pool[1].color.set('#ff2a3a'); R.pool[1].intensity = 10 + (AU().beatEnv || 0) * 10; R.pool[2].position.set(0, 4, 499); R.pool[2].color.set('#7aa8ff'); R.pool[2].intensity = 6; R.amb.intensity = .25; partsStep(dt); return; }
  torsoAnim(dt); const p = PL;
  // камера сзади-сверху, без тряски
  const pos = _t1.set(p.x * .35, 7.2, p.z + 6.2), tg = _t2.set(p.x * .5, 0, p.z - 3.2); if (!R.camP) { R.camP = pos.clone(); R.camT = tg.clone(); } const k = 1 - Math.exp(-dt * 4); R.camP.lerp(pos, k); R.camT.lerp(tg, k); R.cam.position.copy(R.camP); R.cam.lookAt(R.camT);
  // три ближайшие лампы впереди
  const lamps = []; for (const s of RN.segs) for (const l of s.lamps) lamps.push(l); lamps.sort((a, b) => Math.abs(a.z - (p.z - 3)) - Math.abs(b.z - (p.z - 3)));
  R.pool.forEach((l, i) => { const q = lamps[i]; if (!q) { l.intensity = 0; return; } q.ph += dt; l.position.set(q.x, 2.6, q.z); l.color.set(q.c); const fl = Math.sin(q.ph * 23) > .97 - MU.heavy * .1 ? .35 : 1; l.intensity = q.b * 9 * fl * (1 - MU.kick * .3 * MU.heavy); });
  R.amb.intensity = .22; const a2 = p.aim > 0 ? p.aimA : p.a; R.flash.position.set(p.x + Math.sin(a2) * .2, p.limbs.legL || p.limbs.legR ? 1.35 : .5, p.z + Math.cos(a2) * .2); R.flash.target.position.set(p.x + Math.sin(a2) * 6, .2, p.z + Math.cos(a2) * 6); R.flash.intensity = p.act === 'dead' ? 6 : 24;
  R.muzzle.intensity = Math.max(0, R.muzzle.intensity - dt * 60); if (R.flashSpr.visible) { R.flashSpr.userData.t -= dt; if (R.flashSpr.userData.t <= 0) R.flashSpr.visible = false; }
  for (const q of RN.picks) q.gl.material.opacity = .45 + .4 * Math.sin(G.t * 4 + q.x);
  // лазер
  const on = p.aim > .05 && !p.act; R.laser.visible = R.dot.visible = on;
  if (on) { gunTip(p.rig, p.w, _t2); const o = _t2, dx = Math.sin(p.aimA), dz = Math.cos(p.aimA); let bt = 16; if (Math.abs(dx) > 1e-6) { const t = ((dx > 0 ? HALF : -HALF) - o.x) / dx; if (t > 0 && t < bt) bt = t; }
    for (const f of RN.foes) { if (f.st === 'dead') continue; hitSpheres(f.rig, f.sph); for (const s of f.sph) { const t = raySph(o, dx, dz, s.p, s.r, o.y < .6 || f.st === 'down'); if (t != null && t < bt) bt = t; } }
    const pa = R.laser.geometry.attributes.position; pa.setXYZ(0, o.x, o.y, o.z); pa.setXYZ(1, o.x + dx * bt, o.y, o.z + dz * bt); pa.needsUpdate = true; R.dot.position.set(o.x + dx * bt, o.y, o.z + dz * bt);
    const gold = (R.laserGold = Math.max(0, (R.laserGold || 0) - dt)) > 0 || (beat() && AU().playing); R.laser.material.color.set(gold ? '#ffd23f' : '#ff2030'); R.dot.material.color.copy(R.laser.material.color); R.dot.scale.setScalar(1 + p.spread * 3); }
  const tp = R.trL.geometry.attributes.position; R.tracers = R.tracers.filter(q => (q.t -= dt) > 0).slice(-16);
  for (let i = 0; i < 16; i++) { const q = R.tracers[i]; if (q) { tp.setXYZ(i * 2, q.a.x, q.a.y, q.a.z); tp.setXYZ(i * 2 + 1, q.b.x, q.b.y, q.b.z); } else { tp.setXYZ(i * 2, 0, -99, 0); tp.setXYZ(i * 2 + 1, 0, -99, 0); } } tp.needsUpdate = true;
  partsStep(dt);
}
function render(W, H, big) {
  const h = big ? 240 : 150, w = Math.max(16, Math.round(h * W / H)); ensureRT(w, h); const pu = R.pu;
  pu.uT.value = G.t; pu.uSan.value = PL && PL.conc > 0 ? .6 : 0; pu.uHurt.value = G.hurt; pu.uFade.value = G.fade + (RN.transfer > 0 ? 1 : 0); pu.uBeat.value = AU().playing ? (AU().beatEnv || 0) : 0;
  pu.uGlitch.value = (RN.transfer > 0 ? 1 : 0) + (PL && PL.act === 'dead' ? .6 : 0); pu.uRed.value = MU.heavy * .25 + (PL && PL.act === 'grabbed' ? .3 : 0);
  R.rd.setRenderTarget(R.rt); R.rd.render(R.scene, R.cam); R.rd.setRenderTarget(null); R.rd.render(R.pscene, R.pcam); return R.rd.domElement;
}
/* ---------- наружу ---------- */
let broken = false, frameN = 0, built = false;
function boot() { buildRun(); built = true; newRun(true); if (G.wantPlay) { G.play = true; G.demo = false; G.mode = 'menu'; G.sel = 0; } }
window.RoomTorso = {
  name: 'Торсо', icon: '🦾', help: 'A/D — вбок, ПКМ/K — целиться, ЛКМ/J — огонь, R — перезарядка, F — пинок, Пробел — уворот',
  get play() { return G.play; },
  get ready() { return built; },
  _dbg() { return { G, PL, R, RN, IN, newRun, spawnFoe, loseLimb, hurtRun, showHero, HEROES, MU }; },
  setPlay(on) {
    if (!built) { G.wantPlay = !!on; return; }
    if (on && !G.play) { G.play = true; G.demo = false; G.mode = 'menu'; G.sel = 0; G.logo = 0; }
    else if (!on && G.play) { G.play = false; newRun(true); }
  },
  draw(x, W, H, dt, big, env) {
    E = env || {}; E.big = big; E.cv = x.canvas; E.hFrac = x.canvas && x.canvas.height ? H / x.canvas.height : 1; if (broken) return false;
    if (!needThree()) { if (loadState === 'fail') { broken = true; try { window.dispatchEvent(new CustomEvent('room-game-dead', { detail: { k: 'torso' } })); } catch (e2) {} return false; } x.fillStyle = '#05070a'; x.fillRect(0, 0, W, H); txt(x, tr('Загрузка…'), W / 2, H / 2, 12 * W / 320, '#ff3a48'); return true; }
    try {
      if (!built) boot();
      frameN++; dt = Math.min(dt || .016, .1);
      stepAll(dt); frameAll(dt);
      const c = (big || frameN % 2 === 0 || !R.drew) ? (R.drew = 1, render(W, H, big)) : R.rd.domElement;
      x.save(); x.imageSmoothingEnabled = false; x.drawImage(c, 0, 0, W, H); x.restore(); hud(x, W, H, big);
    } catch (e) { console.warn('room-torso', e); broken = true; try { window.dispatchEvent(new CustomEvent('room-game-dead', { detail: { k: 'torso' } })); } catch (e2) {} return false; }
    if (E.GKP) E.GKP.clear();
    return true;
  },
  dispose() {
    try { for (const [tg, ev, fn, o] of LISTEN) tg.removeEventListener(ev, fn, o); LISTEN.length = 0; } catch (e) {}
    try { if (R) { R.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); } }); if (R.rt) R.rt.dispose(); R.rd.dispose(); R.rd.forceContextLoss(); } } catch (e) {}
    try { if (AC) AC.close(); } catch (e) {}
    R = null; built = false; broken = true;
  }
};
})();
