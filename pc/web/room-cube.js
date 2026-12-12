/* «Кубоостров» — игра для монитора на столе музыкального уголка (WebGL, three.js).
   Своя кубическая песочница: ограниченный квадратный остров среди моря, бегаешь от первого лица,
   рубишь деревья, роешь шахты, добываешь уголь, железо, золото и алмазы, крафтишь инструменты, строишь дом.
   День и ночь, ночью из темноты выходят тенегрызы; днём по траве бродят мохначи. Здоровье и сытость.
   Всё своё: название, блоки, текстуры (рисуются кодом), существа. Мир хранится на сервере (/api/room/cube).
   Интерфейс для room-desk.js: window.RoomCube = { draw(ctx2d, W, H, dt, big, env), play, setPlay(on), ready }. */
(() => {
'use strict';
if (window.RoomCube) return;
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
let T = null, E = {}; // three.js и окружение от стола (A, RB, GK, GKP, tr, snd, rbHit, lo)
const tr = s => (E && E.tr ? E.tr(s) : s), snd = k => { try { E && E.snd && E.snd(k); } catch (e) {} };
const beat = () => (E && E.rbHit ? E.rbHit() : 0);

/* ---------- случайные числа и шум (детерминированные от зерна мира) ---------- */
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hash3(x, y, z, s) { let h = (x * 374761393 + y * 668265263 + z * 1274126177 + s * 2246822519) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function makeNoise(seed) {
  const r = mulberry(seed), p = new Uint8Array(512), g = [];
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const G3 = [[1,1,0],[-1,1,0],[1,-1,0],[-1,-1,0],[1,0,1],[-1,0,1],[1,0,-1],[-1,0,-1],[0,1,1],[0,-1,1],[0,1,-1],[0,-1,-1]];
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  function n3(x, y, z) {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); x -= X; y -= Y; z -= Z;
    const xi = X & 255, yi = Y & 255, zi = Z & 255, u = fade(x), v = fade(y), w = fade(z);
    const gd = (h, a, b, c) => { const q = G3[h % 12]; return q[0] * a + q[1] * b + q[2] * c; };
    const A = p[xi] + yi, AA = p[A] + zi, AB = p[A + 1] + zi, B = p[xi + 1] + yi, BA = p[B] + zi, BB = p[B + 1] + zi;
    return lerp(lerp(lerp(gd(p[AA], x, y, z), gd(p[BA], x - 1, y, z), u), lerp(gd(p[AB], x, y - 1, z), gd(p[BB], x - 1, y - 1, z), u), v),
      lerp(lerp(gd(p[AA + 1], x, y, z - 1), gd(p[BA + 1], x - 1, y, z - 1), u), lerp(gd(p[AB + 1], x, y - 1, z - 1), gd(p[BB + 1], x - 1, y - 1, z - 1), u), v), w);
  }
  const n2 = (x, y) => n3(x, y, .5);
  const fbm = (x, y, o) => { let s = 0, a = 1, f = 1, t = 0; for (let i = 0; i < o; i++) { s += a * n2(x * f, y * f); t += a; a *= .5; f *= 2; } return s / t; };
  return { n3, n2, fbm };
}

/* ---------- блоки ---------- */
// tex: [верх, бок, низ] — номера плиток атласа; tool: p кирка, a топор, s лопата; tier: какая кирка нужна (1 дерево … 4 алмаз)
// solid — твёрдый, op — непрозрачный, cut — вырезанные пиксели (листва, стекло), plant — крестик, lt — свет, att — ослабление света
const B = {}, BL = [];
function blk(id, key, name, o) { const b = Object.assign({ id, key, name, solid: true, op: true, hard: 1, tool: '', tier: 0, lt: 0, att: 0, drop: id, fx: 0 }, o); BL[id] = b; B[key] = id; return b; }
blk(0, 'air', '', { solid: false, op: false, hard: 0 });
blk(1, 'grass', 'Дёрн', { tex: [0, 1, 2], hard: .6, tool: 's', drop: 2 });
blk(2, 'dirt', 'Земля', { tex: [2, 2, 2], hard: .5, tool: 's' });
blk(3, 'stone', 'Камень', { tex: [3, 3, 3], hard: 1.5, tool: 'p', tier: 1, drop: 4 });
blk(4, 'cobble', 'Булыжник', { tex: [4, 4, 4], hard: 2, tool: 'p', tier: 1 });
blk(5, 'sand', 'Песок', { tex: [5, 5, 5], hard: .5, tool: 's', fall: 1 });
blk(6, 'water', 'Вода', { tex: [6, 6, 6], solid: false, op: false, hard: -1, att: 1, liquid: 1, drop: 0 });
blk(7, 'log', 'Бревно', { tex: [8, 7, 8], hard: 2, tool: 'a' });
blk(8, 'leaves', 'Листва', { tex: [9, 9, 9], op: false, cut: 1, hard: .2, tool: 'x', att: 1, drop: 0, fx: 1 });
blk(9, 'planks', 'Доски', { tex: [10, 10, 10], hard: 2, tool: 'a' });
blk(10, 'coal', 'Угольная руда', { tex: [11, 11, 11], hard: 3, tool: 'p', tier: 1, drop: 65, fx: 3 });
blk(11, 'iron', 'Железная руда', { tex: [12, 12, 12], hard: 3, tool: 'p', tier: 2, fx: 3 });
blk(12, 'gold', 'Золотая руда', { tex: [13, 13, 13], hard: 3, tool: 'p', tier: 3, fx: 3 });
blk(13, 'diamond', 'Алмазная руда', { tex: [14, 14, 14], hard: 3, tool: 'p', tier: 3, drop: 68, fx: 3 });
blk(14, 'bedrock', 'Основа мира', { tex: [15, 15, 15], hard: -1 });
blk(15, 'glass', 'Стекло', { tex: [16, 16, 16], op: false, cut: 1, hard: .3, drop: 0 });
blk(16, 'torch', 'Факел', { tex: [17, 17, 17], solid: false, op: false, hard: 0, lt: 14, shape: 'torch' });
blk(17, 'bench', 'Верстак', { tex: [18, 19, 10], hard: 2.5, tool: 'a' });
blk(18, 'furnace', 'Печь', { tex: [21, 20, 21], hard: 3.5, tool: 'p', tier: 1, lt: 0 });
blk(19, 'brick', 'Кирпич', { tex: [22, 22, 22], hard: 2, tool: 'p', tier: 1 });
blk(20, 'tallgrass', 'Трава', { tex: [23, 23, 23], solid: false, op: false, hard: 0, plant: 1, drop: 0, fx: 2 });
blk(21, 'redflower', 'Алый цветок', { tex: [24, 24, 24], solid: false, op: false, hard: 0, plant: 1, fx: 2 });
blk(22, 'yelflower', 'Солнечный цветок', { tex: [25, 25, 25], solid: false, op: false, hard: 0, plant: 1, fx: 2 });
blk(23, 'snow', 'Снег', { tex: [26, 27, 2], hard: .4, tool: 's', drop: 23 });
blk(24, 'gravel', 'Гравий', { tex: [28, 28, 28], hard: .6, tool: 's', fall: 1 });
blk(25, 'lava', 'Лава', { tex: [29, 29, 29], solid: false, op: false, hard: -1, lt: 15, liquid: 2, drop: 0, fx: 5 });
blk(26, 'glowshroom', 'Светогриб', { tex: [30, 30, 30], solid: false, op: false, hard: 0, plant: 1, lt: 10, fx: 5 });
blk(27, 'berrybush', 'Ягодный куст', { tex: [31, 31, 31], solid: false, op: false, hard: .1, plant: 1, drop: 70, fx: 2 });
blk(28, 'wool', 'Шерсть', { tex: [32, 32, 32], hard: .8 });
blk(29, 'lamp', 'Лампа', { tex: [33, 33, 33], hard: .3, lt: 15, fx: 5 });
blk(30, 'stonebrick', 'Каменная кладка', { tex: [34, 34, 34], hard: 1.5, tool: 'p', tier: 1 });
blk(31, 'needles', 'Хвоя', { tex: [35, 35, 35], op: false, cut: 1, hard: .2, tool: 'x', att: 1, drop: 0, fx: 1 });
blk(32, 'sapling', 'Саженец', { tex: [36, 36, 36], solid: false, op: false, hard: 0, plant: 1, fx: 2 });
blk(33, 'darklog', 'Тёмное бревно', { tex: [38, 37, 38], hard: 2, tool: 'a' });
blk(34, 'darkplanks', 'Тёмные доски', { tex: [39, 39, 39], hard: 2, tool: 'a' });
blk(35, 'bed', 'Кровать', { tex: [61, 62, 10], hard: 1, tool: 'a' });
const NB = BL.length;
// таблицы для быстрых проверок
const SOLID = new Uint8Array(256), OPQ = new Uint8Array(256), LT = new Uint8Array(256), ATT = new Uint8Array(256);
for (const b of BL) if (b) { SOLID[b.id] = b.solid ? 1 : 0; OPQ[b.id] = b.op ? 1 : 0; LT[b.id] = b.lt; ATT[b.id] = b.att; }

/* ---------- предметы (не блоки) ---------- */
const IT = {}; // id → {name, tile, food, tool, kind, tier, speed, dmg}
function item(id, key, name, o) { IT[id] = Object.assign({ id, key, name }, o); B[key] = id; }
item(64, 'stick', 'Палка', { tile: 48 });
item(65, 'coalitem', 'Уголь', { tile: 49 });
item(66, 'ingot', 'Железный слиток', { tile: 50 });
item(67, 'goldingot', 'Золотой слиток', { tile: 51 });
item(68, 'gem', 'Алмаз', { tile: 52 });
item(69, 'apple', 'Яблоко', { tile: 53, food: 4 });
item(70, 'berries', 'Ягоды', { tile: 54, food: 2 });
item(71, 'rawmeat', 'Сырое мясо', { tile: 55, food: 3 });
item(72, 'meat', 'Жареное мясо', { tile: 56, food: 8 });
const MATS = [['wood', 1, 2, 59], ['stone', 2, 4, 131], ['iron', 3, 6, 250], ['gem', 4, 8, 1561]];
const TOOLK = [['pick', 'p', 57], ['axe', 'a', 58], ['shovel', 's', 59], ['sword', 'w', 60]];
// названия целиком (для перевода нужны готовые строки)
const TOOLNAMES = {
  pick: ['Деревянная кирка', 'Каменная кирка', 'Железная кирка', 'Алмазная кирка'],
  axe: ['Деревянный топор', 'Каменный топор', 'Железный топор', 'Алмазный топор'],
  shovel: ['Деревянная лопата', 'Каменная лопата', 'Железная лопата', 'Алмазная лопата'],
  sword: ['Деревянный меч', 'Каменный меч', 'Железный меч', 'Алмазный меч']
};
TOOLK.forEach(([k, t, tile], ki) => MATS.forEach(([m, tier, speed, dur], mi) => {
  item(80 + ki * 4 + mi, k + '_' + m, TOOLNAMES[k][mi], { tile: tile + 16 * mi, tool: t, tier, speed, dmg: t === 'w' ? 4 + mi * 1.5 : t === 'a' ? 3 + mi : 2 + mi * .5, dur, mat: mi });
}));
const isBlock = id => id > 0 && id < 64 && !!BL[id];
const nameOf = id => (isBlock(id) ? BL[id].name : IT[id] ? IT[id].name : '?');
const maxStack = id => (IT[id] && IT[id].tool ? 1 : 64);

/* ---------- рецепты ---------- */
// at: '' руки, 'bench' верстак рядом, 'furnace' печь рядом. need: [[id, n]...], FUEL — уголь или доски
const FUEL = -1;
const RC = [];
const rc = (out, n, need, at) => RC.push({ out, n, need, at: at || '' });
rc(B.planks, 4, [[B.log, 1]]);
rc(B.darkplanks, 4, [[B.darklog, 1]]);
rc(B.stick, 4, [[B.planks, 2]]);
rc(B.bench, 1, [[B.planks, 4]]);
rc(B.torch, 4, [[B.stick, 1], [B.coalitem, 1]]);
rc(B.furnace, 1, [[B.cobble, 8]], 'bench');
for (let mi = 0; mi < 4; mi++) {
  const mat = [B.planks, B.cobble, B.ingot, B.gem][mi];
  rc(80 + mi, 1, [[mat, 3], [B.stick, 2]], 'bench');
  rc(84 + mi, 1, [[mat, 3], [B.stick, 2]], 'bench');
  rc(88 + mi, 1, [[mat, 1], [B.stick, 2]], 'bench');
  rc(92 + mi, 1, [[mat, 2], [B.stick, 1]], 'bench');
}
rc(B.stonebrick, 4, [[B.stone, 4]], 'bench');
rc(B.lamp, 1, [[B.glass, 1], [B.glowshroom, 2]], 'bench');
rc(B.bed, 1, [[B.wool, 3], [B.planks, 3]], 'bench');
rc(B.ingot, 1, [[B.iron, 1], [FUEL, 1]], 'furnace');
rc(B.goldingot, 1, [[B.gold, 1], [FUEL, 1]], 'furnace');
rc(B.glass, 1, [[B.sand, 1], [FUEL, 1]], 'furnace');
rc(B.stone, 1, [[B.cobble, 1], [FUEL, 1]], 'furnace');
rc(B.brick, 2, [[B.gravel, 1], [B.sand, 1], [FUEL, 1]], 'furnace');
rc(B.meat, 1, [[B.rawmeat, 1], [FUEL, 1]], 'furnace');
/* ---------- текстуры: атлас 16×8 плиток по 16 пикселей, всё рисуется кодом ---------- */
const TS = 16, AC = 16, AR = 8;
let ATLAS = null; // canvas
function makeAtlas() {
  const cv = document.createElement('canvas'); cv.width = TS * AC; cv.height = TS * AR;
  const g = cv.getContext('2d'), img = g.createImageData(cv.width, cv.height), D = img.data;
  let rs = 12345; const R = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
  const set = (t, x, y, c, a) => { if (x < 0 || y < 0 || x > 15 || y > 15) return; const X = (t % AC) * TS + x, Y = ((t / AC) | 0) * TS + y, i = (Y * cv.width + X) * 4; D[i] = clamp(c[0], 0, 255); D[i + 1] = clamp(c[1], 0, 255); D[i + 2] = clamp(c[2], 0, 255); D[i + 3] = a === undefined ? 255 : a; };
  const get = (t, x, y) => { const X = (t % AC) * TS + x, Y = ((t / AC) | 0) * TS + y, i = (Y * cv.width + X) * 4; return [D[i], D[i + 1], D[i + 2], D[i + 3]]; };
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const sh = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const fill = (t, f) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const r = f(x, y); if (r) set(t, x, y, r[0], r[1]); } };
  const noisy = (t, base, amp) => fill(t, () => [sh(base, 1 - amp + R() * amp * 2)]);
  const copy = (from, to) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const c = get(from, x, y); set(to, x, y, c, c[3]); } };
  const line = (t, x0, y0, x1, y1, c, a) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1; for (let i = 0; i <= n; i++) set(t, Math.round(lerp(x0, x1, i / n)), Math.round(lerp(y0, y1, i / n)), typeof c === 'function' ? c(i / n) : c, a); };
  const disc = (t, cx, cy, r, c) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) set(t, x, y, typeof c === 'function' ? c(x, y) : c); };
  // 0 дёрн сверху: сочная трава с мазками
  const GR = hex('#5aa63c');
  fill(0, (x, y) => { const v = R(); return [v < .12 ? sh(GR, .78) : v > .9 ? mix(GR, [190, 230, 110], .5) : sh(GR, .92 + R() * .16)]; });
  // 2 земля
  const DI = hex('#8a5f3c');
  fill(2, () => { const v = R(); return [v < .1 ? sh(DI, .7) : v > .93 ? hex('#a98361') : sh(DI, .9 + R() * .18)]; });
  // 1 дёрн сбоку: земля + рваная бахрома
  copy(2, 1); for (let x = 0; x < 16; x++) { const d = 3 + (R() * 3 | 0) - (x % 5 === 2 ? 1 : 0); for (let y = 0; y < d; y++) set(1, x, y, sh(GR, (y === d - 1 ? .78 : .95) + R() * .1)); }
  // 3 камень
  const ST = hex('#8b8d90');
  fill(3, () => [sh(ST, .9 + R() * .18)]);
  for (let k = 0; k < 4; k++) { let x = R() * 16 | 0, y = R() * 16 | 0; for (let i = 0; i < 5; i++) { set(3, x, y, sh(ST, .68)); x += R() < .5 ? 1 : 0; y += R() < .6 ? 1 : -1; } }
  // 4 булыжник: камни с тёмными швами
  { const pts = []; for (let i = 0; i < 9; i++) pts.push([R() * 16, R() * 16, .85 + R() * .3]);
    fill(4, (x, y) => { let a = 1e9, b = 1e9, k = 0; for (let i = 0; i < pts.length; i++) for (const ox of [-16, 0, 16]) for (const oy of [-16, 0, 16]) { const d = (x - pts[i][0] - ox) ** 2 + (y - pts[i][1] - oy) ** 2; if (d < a) { b = a; a = d; k = i; } else if (d < b) b = d; } const edge = Math.sqrt(b) - Math.sqrt(a) < 1.1; return [edge ? hex('#4f5052') : sh(ST, pts[k][2] * (.92 + R() * .1) * (y % 4 === 0 ? 1.06 : 1))]; }); }
  // 5 песок
  const SA = hex('#e3d39a'); fill(5, () => { const v = R(); return [v < .08 ? sh(SA, .82) : sh(SA, .95 + R() * .1)]; });
  // 6 вода: синяя с бликами
  const WA = hex('#2f6fd0'); fill(6, (x, y) => [((x + y * 2) % 11 === 0 || (x * 3 + y) % 17 === 0) ? hex('#6fa8ff') : sh(WA, .92 + R() * .12)]);
  // 7 кора, 8 срез бревна
  const BK = hex('#6b4a2b'); fill(7, x => [sh(BK, (x % 4 === 0 ? .72 : x % 4 === 2 ? 1.08 : .95) * (.92 + R() * .12))]);
  fill(8, (x, y) => { const d = Math.hypot(x - 7.5, y - 7.5); if (d > 7) return [sh(BK, .9)]; return [sh(hex('#b38a57'), (Math.floor(d) % 2 ? .86 : 1) * (.95 + R() * .08))]; });
  // 9 листва: дырки, тени
  const LV = hex('#3f8f2e'); fill(9, () => { const v = R(); return v < .16 ? [[0, 0, 0], 0] : [v < .35 ? sh(LV, .72) : v > .9 ? mix(LV, [160, 220, 90], .4) : sh(LV, .95 + R() * .1)]; });
  // 10 доски
  const PL = hex('#b4874f'); fill(10, (x, y) => { const row = y >> 2, seam = (y & 3) === 3, joint = ((x + row * 6) % 16) === 0; return [seam || joint ? sh(PL, .62) : sh(PL, (row % 2 ? .93 : 1.02) * (.94 + R() * .1))]; });
  set(10, 2, 1, sh(PL, .5)); set(10, 13, 5, sh(PL, .5)); set(10, 6, 9, sh(PL, .5)); set(10, 10, 13, sh(PL, .5));
  // 11–14 руды: камень + вкрапления
  const ore = (t, c1, c2, n) => { copy(3, t); for (let k = 0; k < n; k++) { const cx = 2 + R() * 12, cy = 2 + R() * 12; for (let i = 0; i < 4; i++) { const x = Math.round(cx + R() * 2 - 1), y = Math.round(cy + R() * 2 - 1); set(t, x, y, i === 0 ? c2 : c1); set(t, x + 1, y, sh(c1, .7)); } } };
  ore(11, hex('#26262a'), hex('#454549'), 6); ore(12, hex('#d6a27a'), hex('#f2c9a6'), 5); ore(13, hex('#f2c62e'), hex('#fff1a0'), 5); ore(14, hex('#45e6dc'), hex('#d8fffb'), 5);
  // 15 основа мира
  fill(15, () => { const v = R(); return [v < .3 ? hex('#1e1e22') : v < .6 ? hex('#3a3a40') : hex('#56565e')]; });
  // 16 стекло: рамка и блики, остальное прозрачное
  fill(16, (x, y) => (x === 0 || y === 0 || x === 15 || y === 15) ? [hex('#d8f0f6')] : (x - y === 3 || x - y === 5 || x - y === -8) && x > 2 && y > 1 ? [hex('#ffffff'), 200] : [[200, 230, 240], 0]);
  // 17 факел: палочка и пламя (в центре плитки)
  fill(17, (x, y) => { if (x >= 7 && x <= 8 && y >= 6) return [sh(hex('#7a5530'), x === 7 ? 1.1 : .85)]; if (x >= 7 && x <= 8 && y >= 4 && y < 6) return [y === 4 ? hex('#fff3a0') : hex('#ffb12e')]; return [[0, 0, 0], 0]; });
  // 18 верстак сверху, 19 сбоку
  copy(10, 18); for (let i = 0; i < 16; i++) { set(18, i, 0, sh(PL, .55)); set(18, i, 15, sh(PL, .55)); set(18, 0, i, sh(PL, .55)); set(18, 15, i, sh(PL, .55)); set(18, 5, i, sh(PL, .7)); set(18, 10, i, sh(PL, .7)); set(18, i, 5, sh(PL, .7)); set(18, i, 10, sh(PL, .7)); }
  copy(10, 19); line(19, 3, 4, 3, 11, hex('#8a8a8a')); line(19, 2, 4, 4, 4, hex('#5a5a5a')); line(19, 11, 3, 11, 12, hex('#6b4a2b')); line(19, 9, 3, 13, 3, hex('#9a9a9a')); line(19, 9, 4, 13, 4, hex('#7a7a7a'));
  // 21 печь бок/верх, 20 печь спереди: топка со светом
  const FC = hex('#77787b'); fill(21, (x, y) => [sh(FC, (x === 0 || y === 0 || x === 15 || y === 15 ? .7 : .95) * (.93 + R() * .1))]);
  copy(21, 20); for (let y = 8; y < 14; y++) for (let x = 3; x < 13; x++) set(20, x, y, y > 10 ? mix(hex('#ff7a1a'), hex('#ffd34d'), R()) : hex('#1d1a18'));
  line(20, 3, 7, 12, 7, sh(FC, .5)); line(20, 4, 3, 11, 3, sh(FC, .6));
  // 22 кирпич
  const BR = hex('#a3483a'); fill(22, (x, y) => { const row = y >> 2, mort = (y & 3) === 3 || ((x + (row % 2) * 4) & 7) === 7; return [mort ? hex('#cbbfae') : sh(BR, .9 + R() * .2)]; });
  // 23 трава-кустик
  fill(23, () => [[0, 0, 0], 0]); for (let k = 0; k < 9; k++) { const x0 = 1 + R() * 14 | 0, h = 6 + R() * 9 | 0, lean = R() * 4 - 2; line(23, x0, 15, Math.round(x0 + lean), 15 - h, t => sh(GR, .7 + t * .45)); }
  // 24 алый цветок, 25 солнечный
  const flower = (t, petal, core) => { fill(t, () => [[0, 0, 0], 0]); line(t, 8, 15, 8, 7, hex('#3f8f2e')); set(t, 9, 11, hex('#3f8f2e')); set(t, 10, 10, hex('#3f8f2e')); set(t, 7, 12, hex('#3f8f2e')); set(t, 6, 11, hex('#3f8f2e')); for (const [dx, dy] of [[0, -2], [2, 0], [-2, 0], [0, 2], [1, -1], [-1, -1], [1, 1], [-1, 1]]) set(t, 8 + dx, 5 + dy, sh(petal, .85 + R() * .3)); set(t, 8, 5, core); };
  flower(24, hex('#e23b3b'), hex('#ffd54a')); flower(25, hex('#ffd23a'), hex('#9a5a1a'));
  // 26 снег, 27 снег сбоку
  fill(26, () => [sh(hex('#f4f8ff'), .93 + R() * .07)]);
  copy(2, 27); for (let x = 0; x < 16; x++) { const d = 4 + (R() * 2 | 0); for (let y = 0; y < d; y++) set(27, x, y, sh(hex('#f4f8ff'), .9 + R() * .1)); }
  // 28 гравий
  fill(28, () => { const v = R(); return [v < .25 ? hex('#6d6764') : v < .55 ? hex('#8d8682') : v < .8 ? hex('#a69f9a') : hex('#5a5552')]; });
  // 29 лава
  fill(29, (x, y) => { const v = Math.sin(x * .9 + Math.sin(y * .7) * 2) + Math.sin(y * .8 + x * .3); return [v > 1.1 ? hex('#ffe46a') : v > .2 ? hex('#ff8a1e') : sh(hex('#d2361a'), .9 + R() * .2)]; });
  // 30 светогриб
  fill(30, () => [[0, 0, 0], 0]); line(30, 7, 15, 7, 9, hex('#d8e6e6')); line(30, 8, 15, 8, 9, hex('#b8c6c6')); for (let y = 5; y < 10; y++) for (let x = 3; x < 13; x++) if ((x - 7.5) ** 2 / 25 + (y - 9) ** 2 / 14 < 1) set(30, x, y, (x + y) % 3 ? hex('#3ff0e0') : hex('#b8fff6'));
  // 31 ягодный куст
  fill(31, (x, y) => { const d = Math.hypot(x - 7.5, (y - 9) * 1.2); if (d > 7) return [[0, 0, 0], 0]; const v = R(); return v < .2 ? [[0, 0, 0], 0] : [sh(hex('#2f7a2a'), .8 + R() * .3)]; });
  for (let k = 0; k < 7; k++) { const x = 3 + R() * 10 | 0, y = 4 + R() * 9 | 0; set(31, x, y, hex('#d0213d')); set(31, x + 1, y, hex('#ff5f7a')); }
  // 32 шерсть
  fill(32, (x, y) => [sh(hex('#ece7df'), ((x + y) % 4 === 0 ? .86 : (x - y) % 4 === 0 ? .9 : 1) * (.95 + R() * .06))]);
  // 33 лампа: рамка и тёплый свет
  fill(33, (x, y) => (x < 2 || y < 2 || x > 13 || y > 13) ? [sh(hex('#5d4a35'), .9 + R() * .2)] : [mix(hex('#ffd36b'), hex('#fff6d0'), Math.max(0, 1 - Math.hypot(x - 7.5, y - 7.5) / 6))]);
  // 34 каменная кладка
  fill(34, (x, y) => { const row = y >> 3, mort = (y & 7) === 7 || ((x + (row % 2) * 8) & 15) === 15; return [mort ? hex('#5e5f62') : sh(ST, .95 + R() * .12)]; });
  // 35 хвоя
  const ND = hex('#2c5e3e'); fill(35, (x, y) => { const v = R(); return v < .14 ? [[0, 0, 0], 0] : [(x + y * 3) % 5 === 0 ? sh(ND, .7) : sh(ND, .9 + R() * .2)]; });
  // 36 саженец
  fill(36, () => [[0, 0, 0], 0]); line(36, 8, 15, 8, 8, hex('#6b4a2b')); disc(36, 8, 6, 3.2, () => sh(LV, .8 + R() * .4)); disc(36, 5, 9, 1.8, () => sh(LV, .8 + R() * .3)); disc(36, 11, 9, 1.8, () => sh(LV, .8 + R() * .3));
  // 37 тёмная кора, 38 срез, 39 тёмные доски
  const DK = hex('#3e2c1e'); fill(37, x => [sh(DK, (x % 3 === 0 ? .7 : 1.05) * (.92 + R() * .14))]);
  fill(38, (x, y) => { const d = Math.hypot(x - 7.5, y - 7.5); if (d > 7) return [sh(DK, .9)]; return [sh(hex('#7a5a3a'), (Math.floor(d) % 2 ? .85 : 1) * (.95 + R() * .08))]; });
  const DP = hex('#6a4a30'); fill(39, (x, y) => { const row = y >> 2, seam = (y & 3) === 3, joint = ((x + row * 5) % 16) === 0; return [seam || joint ? sh(DP, .6) : sh(DP, (row % 2 ? .92 : 1.03) * (.94 + R() * .1))]; });
  // 61 кровать сверху: одеяло и подушка, 62 сбоку: дерево и край одеяла
  fill(61, (x, y) => y < 4 ? [sh(hex('#f0ece4'), .92 + R() * .08)] : (x === 0 || x === 15) ? [sh(hex('#8a2f38'), .8)] : [sh(hex('#c23b47'), ((x + y) % 4 === 0 ? .85 : 1) * (.94 + R() * .08))]);
  for (let x = 0; x < 16; x++) set(61, x, 4, sh(hex('#8a2f38'), .9));
  fill(62, (x, y) => y < 6 ? [sh(hex('#c23b47'), (y === 5 ? .75 : 1) * (.94 + R() * .08))] : y < 9 ? [sh(hex('#f0ece4'), .9)] : [sh(PL, (y === 9 ? .7 : 1) * (.92 + R() * .1))]);
  // 40–47 трещины (8 стадий)
  for (let s = 0; s < 8; s++) { const t = 40 + s; fill(t, () => [[0, 0, 0], 0]); let rs2 = 99; const R2 = () => { rs2 = (rs2 * 16807) % 2147483647; return rs2 / 2147483647; };
    for (let k = 0; k < 2 + s * 1.5; k++) { let x = 7 + R2() * 2, y = 7 + R2() * 2; const a = R2() * TAU; for (let i = 0; i < 3 + s; i++) { set(t, Math.round(x), Math.round(y), [20, 20, 20], 220); x += Math.cos(a + R2() - .5) * 1.2; y += Math.sin(a + R2() - .5) * 1.2; } } }
  // предметы
  const clear = t => fill(t, () => [[0, 0, 0], 0]);
  const WOOD = hex('#8a5f33');
  const stick = (t, x0, y0, x1, y1) => { line(t, x0, y0, x1, y1, sh(WOOD, .75)); line(t, x0 + 1, y0, x1 + 1, y1, sh(WOOD, 1.15)); };
  clear(48); stick(48, 3, 13, 12, 4);
  clear(49); disc(49, 8, 8.5, 5, (x, y) => (x + y) % 5 === 0 ? hex('#5a5a62') : hex('#202024')); set(49, 6, 6, hex('#8a8a94')); set(49, 10, 9, hex('#8a8a94'));
  const ingot = (t, c) => { clear(t); for (let y = 6; y < 12; y++) for (let x = 2 + (11 - y) / 2 | 0; x < 14 - (11 - y) / 2; x++) set(t, x, y, sh(c, y === 6 ? 1.25 : y === 11 ? .7 : 1)); line(t, 5, 7, 11, 7, sh(c, 1.35)); };
  ingot(50, hex('#d7d9dc')); ingot(51, hex('#f2c62e'));
  clear(52); for (let y = 2; y < 15; y++) for (let x = 2; x < 15; x++) { const dx = Math.abs(x - 8), dy = y < 6 ? (6 - y) * 1.4 : (y - 6) * .75; if (dx + dy < 6.5) set(52, x, y, y < 6 ? hex('#b8fff8') : dx < 2 ? hex('#7ff5ea') : hex('#2fc6c0')); }
  clear(53); disc(53, 8, 9.5, 5, (x, y) => (x < 7 && y < 9) ? hex('#ff7a6a') : hex('#d42b2b')); line(53, 8, 3, 8, 5, hex('#5a3a1a')); set(53, 9, 3, hex('#3f8f2e')); set(53, 10, 2, hex('#3f8f2e'));
  clear(54); for (const [x, y] of [[6, 7], [10, 7], [8, 10], [5, 11], [11, 11], [8, 5]]) disc(54, x, y, 1.9, (a, b) => (a < x && b < y) ? hex('#ff5f7a') : hex('#a01535')); set(54, 8, 2, hex('#3f8f2e')); set(54, 9, 3, hex('#3f8f2e'));
  const meat = (t, c, c2) => { clear(t); for (let y = 3; y < 14; y++) for (let x = 2; x < 14; x++) if ((x - 7) ** 2 / 25 + (y - 8) ** 2 / 20 < 1) set(t, x, y, (x + y) % 4 === 0 ? c2 : c); line(t, 11, 11, 14, 14, hex('#f2efe6')); set(t, 14, 13, hex('#f2efe6')); set(t, 13, 14, hex('#f2efe6')); };
  meat(55, hex('#e7737a'), hex('#f5b3b5')); meat(56, hex('#8a4a22'), hex('#b36a32'));
  // инструменты: ручка + голова цвета материала
  const MC = [hex('#a0753f'), hex('#8c8c8c'), hex('#e6e8ea'), hex('#4ef0e0')];
  for (let mi = 0; mi < 4; mi++) {
    const c = MC[mi], hl = sh(c, 1.3), dk = sh(c, .65);
    const pk = 57 + 16 * mi, ax = 58 + 16 * mi, sv = 59 + 16 * mi, sw = 60 + 16 * mi;
    clear(pk); stick(pk, 2, 14, 9, 7); const P = [[4, 2], [7, 1], [10, 2], [12, 4], [13, 7], [14, 10]]; for (let i = 0; i < P.length - 1; i++) { line(pk, P[i][0], P[i][1], P[i + 1][0], P[i + 1][1], c); line(pk, P[i][0], P[i][1] + 1, P[i + 1][0] - 1, P[i + 1][1] + 1, dk); } set(pk, 7, 1, hl); set(pk, 10, 2, hl);
    clear(ax); stick(ax, 2, 14, 10, 6); for (let y = 1; y < 9; y++) for (let x = 7; x < 15; x++) if ((x - 11) ** 2 / 12 + (y - 4) ** 2 / 10 < 1 && x + y > 11) set(ax, x, y, x + y < 13 ? hl : (x > 12 ? dk : c));
    clear(sv); stick(sv, 2, 14, 9, 7); disc(sv, 11, 4.5, 3, (x, y) => (x < 11 && y < 4) ? hl : (x + y > 16 ? dk : c));
    clear(sw); for (let i = 0; i < 10; i++) { set(sw, 4 + i, 11 - i, i > 7 ? hl : c); set(sw, 5 + i, 11 - i, dk); set(sw, 4 + i, 10 - i, hl); } line(sw, 2, 9, 6, 13, hex('#4a3a2a')); stick(sw, 1, 14, 3, 12); set(sw, 1, 15, hex('#4a3a2a'));
  }
  g.putImageData(img, 0, 0);
  return cv;
}
// иконки: блок — изометрический кубик из трёх граней, предмет — плитка как есть; кэш по id
const ICON = {};
function tileOf(id, face) { if (isBlock(id)) { const t = BL[id].tex; return t[face === 'top' ? 0 : face === 'bot' ? 2 : 1]; } return IT[id] ? IT[id].tile : 0; }
function iconOf(id) {
  if (ICON[id]) return ICON[id];
  const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  const tsrc = t => [(t % AC) * TS, ((t / AC) | 0) * TS];
  const b = isBlock(id) && BL[id];
  if (b && !b.plant && !b.shape) {
    const [tx, ty] = tsrc(b.tex[0]), [sx, sy] = tsrc(b.tex[1]);
    g.save(); g.setTransform(1, .5, -1, .5, 16, 1); g.drawImage(ATLAS, tx, ty, 16, 16, 0, 0, 15, 15); g.restore();
    g.save(); g.setTransform(1, .5, 0, 1, 1, 8.5); g.drawImage(ATLAS, sx, sy, 16, 16, 0, 0, 15, 15); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 0, 15, 15); g.restore();
    g.save(); g.setTransform(1, -.5, 0, 1, 16, 16); g.drawImage(ATLAS, sx, sy, 16, 16, 0, 0, 15, 15); g.fillStyle = 'rgba(0,0,0,.36)'; g.fillRect(0, 0, 15, 15); g.restore();
  } else { const [tx, ty] = tsrc(tileOf(id)); g.drawImage(ATLAS, tx, ty, 16, 16, 2, 2, 28, 28); }
  return (ICON[id] = c);
}
/* ---------- мир: остров 96×96, высота 64, вокруг море ---------- */
const WX = 96, WY = 64, SEA = 24, SY = WX * WX, N = WX * WX * WY;
const W = { blk: new Uint8Array(N), sky: new Uint8Array(N), bl: new Uint8Array(N), seed: 0, hmap: new Int16Array(WX * WX), edits: new Map(), spawn: [48, 40, 48], ready: false, gen: null };
const I = (x, y, z) => x + WX * (z + WX * y);
const inW = (x, y, z) => x >= 0 && z >= 0 && y >= 0 && x < WX && z < WX && y < WY;
// за краем мира: дно, вода до уровня моря, выше воздух
function getB(x, y, z) { if (y < 0) return 14; if (y >= WY) return 0; if (x < 0 || z < 0 || x >= WX || z >= WX) return y <= 2 ? 14 : y <= SEA ? 6 : 0; return W.blk[x + WX * (z + WX * y)]; }
function getSky(x, y, z) { if (y >= WY) return 15; if (y < 0) return 0; if (x < 0 || z < 0 || x >= WX || z >= WX) return y > SEA ? 15 : Math.max(0, 15 - (SEA - y)); return W.sky[x + WX * (z + WX * y)]; }
function getBl(x, y, z) { if (!inW(x, y, z)) return 0; return W.bl[x + WX * (z + WX * y)]; }

// генерация по шагам (чтобы не подвешивать уголок): генератор отдаёт долю готовности
function* genWorld(seed) {
  const Nz = makeNoise(seed), rnd = mulberry(seed ^ 0x5bd1e995), blk = W.blk; blk.fill(0);
  const c = (WX - 1) / 2, H = W.hmap;
  for (let z = 0; z < WX; z++) for (let x = 0; x < WX; x++) {
    const dx = (x - c) / (WX / 2), dz = (z - c) / (WX / 2);
    let d = Math.sqrt(dx * dx + dz * dz) + Nz.fbm(x / 22 + 7, z / 22 + 3, 3) * .28;
    const m = sstep(.98, .58, d);
    const base = SEA - 9 + m * (12 + Nz.fbm(x / 34 + 10, z / 34, 4) * 9);
    const mt = Math.max(0, Nz.fbm(x / 24 + 50, z / 24 + 50, 3) + .05);
    let h = Math.floor(base + m * m * Math.pow(mt * 2.2, 2) * 15);
    H[z * WX + x] = clamp(h, 4, WY - 10);
  }
  yield .1;
  for (let x = 0; x < WX; x++) {
    for (let z = 0; z < WX; z++) {
      const h = H[z * WX + x], ocean = h < SEA, beach = h <= SEA + 1, high = h > SEA + 17, snow = h > SEA + 22;
      const gravel = Nz.n2(x / 9 + 3, z / 9) > .25;
      for (let y = 0; y <= Math.max(h, SEA); y++) {
        let b = 0;
        if (y === 0 || (y < 3 && hash3(x, y, z, seed) < .5)) b = 14;
        else if (y <= h) {
          const dep = h - y;
          if (dep === 0) b = ocean ? (gravel ? 24 : 5) : beach ? 5 : snow ? 23 : high ? 3 : 1;
          else if (dep < 4) b = (ocean || beach) ? (dep < 3 ? 5 : 3) : high ? 3 : 2;
          else b = 3;
        } else if (y <= SEA) b = 6;
        blk[I(x, y, z)] = b;
      }
    }
    if (x % 8 === 7) yield .1 + .25 * x / WX;
  }
  // пещеры: «червоточины» из двух шумов + редкие залы; у моря не прорываем дно
  for (let x = 1; x < WX - 1; x++) {
    for (let z = 1; z < WX - 1; z++) {
      const h = H[z * WX + x], ocean = h < SEA + 2, ent = !ocean && Nz.n2(x / 11 + 9, z / 11 + 9) > .42;
      const top = ocean ? h - 6 : ent ? h : h - 5;
      for (let y = 3; y <= top; y++) {
        const a = Nz.n3(x / 15, y / 10, z / 15), b = Nz.n3(x / 15 + 41, y / 10 + 7, z / 15 + 41);
        let air = a * a + b * b < .0065;
        if (!air && y < 26) air = Nz.n3(x / 22 + 90, y / 11, z / 22 + 90) > .5;
        if (air && blk[I(x, y, z)] !== 14) blk[I(x, y, z)] = y <= 7 ? 25 : 0;
      }
    }
    if (x % 6 === 5) yield .35 + .35 * x / WX;
  }
  // руды жилами
  const vein = (id, cnt, size, y0, y1) => { for (let k = 0; k < cnt; k++) { let x = rnd() * WX | 0, y = y0 + rnd() * (y1 - y0) | 0, z = rnd() * WX | 0; for (let i = 0; i < size; i++) { if (inW(x, y, z) && blk[I(x, y, z)] === 3) blk[I(x, y, z)] = id; const r = rnd() * 6 | 0; if (r === 0) x++; else if (r === 1) x--; else if (r === 2) y++; else if (r === 3) y--; else if (r === 4) z++; else z--; } } };
  vein(10, 150, 9, 5, 52); vein(11, 95, 6, 4, 40); vein(12, 30, 5, 3, 24); vein(13, 16, 4, 2, 15); vein(24, 40, 12, 4, 40); vein(2, 30, 14, 10, 45);
  yield .75;
  // светогрибы на дне пещер
  for (let x = 1; x < WX - 1; x++) for (let z = 1; z < WX - 1; z++) { const h = H[z * WX + x]; for (let y = 4; y < h - 6; y++) if (blk[I(x, y, z)] === 0 && blk[I(x, y - 1, z)] === 3 && rnd() < .035) blk[I(x, y, z)] = 26; }
  // деревья и растения
  const tree = (x, y, z, kind) => {
    const conifer = kind === 1, th = conifer ? 6 + (rnd() * 3 | 0) : 4 + (rnd() * 3 | 0), L = conifer ? 31 : 8, Lg = conifer ? 33 : 7;
    const put = (a, b, c2, id, soft) => { if (!inW(a, b, c2)) return; const i = I(a, b, c2), o = blk[i]; if (o === 0 || o === 20 || o === 21 || o === 22 || (!soft && (o === 8 || o === 31))) blk[i] = id; };
    if (conifer) {
      for (let dy = 2; dy <= th + 1; dy++) { const r = dy === th + 1 ? 0 : dy === th ? 1 : Math.max(1, Math.min(3, ((th - dy) >> 1) + ((dy & 1) ? 0 : 1))); for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if (Math.abs(dx) + Math.abs(dz) <= r + (r > 1 ? 1 : 0)) put(x + dx, y + dy, z + dz, L, 1); }
    } else {
      for (let dy = th - 2; dy <= th + 1; dy++) { const r = dy >= th ? 1 : 2; for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) { if (Math.abs(dx) === r && Math.abs(dz) === r && (dy === th + 1 || rnd() < .5)) continue; put(x + dx, y + dy, z + dz, L, 1); } }
    }
    for (let dy = 0; dy < th; dy++) put(x, y + dy, z, Lg, 0);
    if (inW(x, y - 1, z)) blk[I(x, y - 1, z)] = 2;
  };
  for (let z = 3; z < WX - 3; z++) for (let x = 3; x < WX - 3; x++) {
    const h = H[z * WX + x], top = blk[I(x, h, z)];
    if (top !== 1 || blk[I(x, h + 1, z)] !== 0) continue;
    const forest = Nz.fbm(x / 26 + 70, z / 26, 2) > .05, p = rnd();
    if (p < (forest ? .055 : .008) && hash3(x >> 1, 0, z >> 1, seed) < .9) {
      let ok = true; for (let dx = -2; dx <= 2 && ok; dx++) for (let dz = -2; dz <= 2; dz++) { const b = blk[I(x + dx, h + 1, z + dz)]; if (b === 7 || b === 33) { ok = false; break; } }
      if (ok) { tree(x, h + 1, z, h > SEA + 11 ? 1 : (forest && rnd() < .25 ? 1 : 0)); continue; }
    }
    const q = rnd();
    if (q < .16) blk[I(x, h + 1, z)] = 20; else if (q < .18) blk[I(x, h + 1, z)] = 21; else if (q < .2) blk[I(x, h + 1, z)] = 22; else if (q < .207) blk[I(x, h + 1, z)] = 27;
  }
  // место появления: высокая трава ближе к центру
  let best = null; for (let r = 0; r < 30 && !best; r++) for (let k = 0; k < 40; k++) { const x = Math.round(c + Math.cos(k / 40 * TAU) * r), z = Math.round(c + Math.sin(k / 40 * TAU) * r); if (!inW(x, 0, z)) continue; const h = H[z * WX + x]; if (h > SEA + 1 && (blk[I(x, h, z)] === 1) && blk[I(x, h + 1, z)] !== 7) { best = [x + .5, h + 1, z + .5]; break; } }
  W.spawn = best || [c + .5, H[(c | 0) * WX + (c | 0)] + 2, c + .5];
  yield .85;
  // правки игрока поверх сгенерированного
  for (const [i, b] of W.edits) blk[i] = b;
  lightAll();
  yield 1;
}

/* ---------- свет: небесный (0..15) и от источников (0..15), заливкой ---------- */
const Q = new Int32Array(1 << 21), QM = (1 << 21) - 1;
function spread(arr, qh, qt, box) {
  const blk = W.blk;
  while (qh !== qt) {
    const i = Q[qh]; qh = (qh + 1) & QM; const v = arr[i]; if (v <= 1) continue;
    const x = i % WX, z = ((i / WX) | 0) % WX, y = (i / SY) | 0;
    for (let k = 0; k < 6; k++) {
      let nx = x, ny = y, nz = z;
      if (k === 0) nx++; else if (k === 1) nx--; else if (k === 2) nz++; else if (k === 3) nz--; else if (k === 4) ny++; else ny--;
      if (nx < 0 || nz < 0 || ny < 0 || nx >= WX || nz >= WX || ny >= WY) continue;
      if (box && (nx < box[0] || nx > box[1] || nz < box[2] || nz > box[3])) continue;
      const j = nx + WX * (nz + WX * ny), b = blk[j]; if (OPQ[b]) continue;
      const nv = v - 1 - ATT[b]; if (nv > arr[j]) { arr[j] = nv; Q[qt] = j; qt = (qt + 1) & QM; }
    }
  }
}
function skyColumns(x0, x1, z0, z1) {
  const blk = W.blk, sky = W.sky;
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { let v = 15; for (let y = WY - 1; y >= 0; y--) { const i = x + WX * (z + WX * y), b = blk[i]; if (OPQ[b]) v = 0; else if (ATT[b]) v = Math.max(0, v - ATT[b]); sky[i] = v; } }
}
function lightAll() {
  W.sky.fill(0); W.bl.fill(0); skyColumns(0, WX - 1, 0, WX - 1);
  let qt = 0; const blk = W.blk, sky = W.sky, bl = W.bl;
  for (let i = 0; i < N; i++) if (sky[i] > 1) { const x = i % WX, z = ((i / WX) | 0) % WX, y = (i / SY) | 0; // только края освещённых областей
    if ((x > 0 && sky[i - 1] < sky[i] - 1) || (x < WX - 1 && sky[i + 1] < sky[i] - 1) || (z > 0 && sky[i - WX] < sky[i] - 1) || (z < WX - 1 && sky[i + WX] < sky[i] - 1) || (y > 0 && sky[i - SY] < sky[i] - 1)) { Q[qt] = i; qt = (qt + 1) & QM; } }
  spread(sky, 0, qt);
  qt = 0; for (let i = 0; i < N; i++) { const l = LT[blk[i]]; if (l) { bl[i] = l; Q[qt++] = i; } }
  spread(bl, 0, qt);
}
// пересчёт света в коробке ±16 вокруг правки; помечает секции, где свет изменился
const OLD = new Uint8Array(33 * 33 * WY * 2);
function relight(cx, cz) {
  const x0 = Math.max(0, cx - 16), x1 = Math.min(WX - 1, cx + 16), z0 = Math.max(0, cz - 16), z1 = Math.min(WX - 1, cz + 16), box = [x0, x1, z0, z1];
  const sky = W.sky, bl = W.bl, blk = W.blk; let o = 0;
  for (let y = 0; y < WY; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const i = x + WX * (z + WX * y); OLD[o++] = sky[i]; OLD[o++] = bl[i]; sky[i] = 0; bl[i] = 0; }
  skyColumns(x0, x1, z0, z1);
  for (const [arr, src] of [[sky, 0], [bl, 1]]) {
    let qt = 0;
    for (let y = 0; y < WY; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = x + WX * (z + WX * y);
      if (src) { const l = LT[blk[i]]; if (l) { bl[i] = l; Q[qt] = i; qt = (qt + 1) & QM; } } else if (sky[i] > 1) { Q[qt] = i; qt = (qt + 1) & QM; }
      // соседи снаружи коробки светят внутрь
      if (x === x0 && x > 0) { const j = i - 1; if (arr[j] > 1) { Q[qt] = j; qt = (qt + 1) & QM; } }
      if (x === x1 && x < WX - 1) { const j = i + 1; if (arr[j] > 1) { Q[qt] = j; qt = (qt + 1) & QM; } }
      if (z === z0 && z > 0) { const j = i - WX; if (arr[j] > 1) { Q[qt] = j; qt = (qt + 1) & QM; } }
      if (z === z1 && z < WX - 1) { const j = i + WX; if (arr[j] > 1) { Q[qt] = j; qt = (qt + 1) & QM; } }
    }
    spread(arr, 0, qt, box);
  }
  o = 0;
  for (let y = 0; y < WY; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const i = x + WX * (z + WX * y); if (OLD[o] !== sky[i] || OLD[o + 1] !== bl[i]) dirtyAround(x, y, z); o += 2; }
}

/* ---------- секции 16×16×16 и сетки ---------- */
const CS = 16, NCX = WX / CS, NCY = WY / CS;
const SEC = []; // {mesh, water, dirty}
const secIdx = (cx, cy, cz) => cx + NCX * (cz + NCX * cy);
function dirtySec(cx, cy, cz) { if (cx < 0 || cz < 0 || cy < 0 || cx >= NCX || cz >= NCX || cy >= NCY) return; const s = SEC[secIdx(cx, cy, cz)]; if (s) s.dirty = true; }
function dirtyAround(x, y, z) {
  const cx = x >> 4, cy = y >> 4, cz = z >> 4; dirtySec(cx, cy, cz);
  const lx = x & 15, ly = y & 15, lz = z & 15;
  if (lx === 0) dirtySec(cx - 1, cy, cz); else if (lx === 15) dirtySec(cx + 1, cy, cz);
  if (ly === 0) dirtySec(cx, cy - 1, cz); else if (ly === 15) dirtySec(cx, cy + 1, cz);
  if (lz === 0) dirtySec(cx, cy, cz - 1); else if (lz === 15) dirtySec(cx, cy, cz + 1);
}
// грани: ось нормали, знак, касательные u/v, затенение
const FACES = [];
(() => {
  const defs = [[0, 1, 2, 1, .78], [0, -1, 2, 1, .78], [2, 1, 0, 1, .88], [2, -1, 0, 1, .88], [1, 1, 0, 2, 1], [1, -1, 0, 2, .55]];
  for (const [a, s, u, v, shade] of defs) {
    let order = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const P = o => { const p = [0, 0, 0]; p[a] = s > 0 ? 1 : 0; p[u] = o[0]; p[v] = o[1]; return p; };
    const p0 = P(order[0]), p1 = P(order[1]), p2 = P(order[2]);
    const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (cr[a] * s < 0) order = [[0, 0], [0, 1], [1, 1], [1, 0]];
    const n = [0, 0, 0]; n[a] = s;
    FACES.push({ a, s, u, v, shade, n, corners: order.map(P), uv: order, top: a === 1 ? (s > 0 ? 0 : 2) : 1 });
  }
})();
const AOF = [.42, .62, .8, 1];
class Buf {
  constructor() { this.p = new Float32Array(4096 * 3); this.t = new Float32Array(4096 * 2); this.l = new Float32Array(4096 * 3); this.f = new Float32Array(4096); this.ix = []; this.n = 0; }
  reset() { this.n = 0; this.ix.length = 0; }
  grow() { const k = this.p.length / 3 * 2; const g = (a, m) => { const b = new Float32Array(k * m); b.set(a); return b; }; this.p = g(this.p, 3); this.t = g(this.t, 2); this.l = g(this.l, 3); this.f = g(this.f, 1); }
  v(x, y, z, u, w, s, b, sh, f) { if (this.n * 3 + 3 > this.p.length) this.grow(); const n = this.n++; this.p[n * 3] = x; this.p[n * 3 + 1] = y; this.p[n * 3 + 2] = z; this.t[n * 2] = u; this.t[n * 2 + 1] = w; this.l[n * 3] = s; this.l[n * 3 + 1] = b; this.l[n * 3 + 2] = sh; this.f[n] = f; return n; }
  quad(flip) { const n = this.n - 4; if (flip) this.ix.push(n + 1, n + 2, n + 3, n + 1, n + 3, n); else this.ix.push(n, n + 1, n + 2, n, n + 2, n + 3); }
  geo(old) {
    const g = old || new T.BufferGeometry(), n = this.n;
    g.setAttribute('position', new T.BufferAttribute(this.p.slice(0, n * 3), 3));
    g.setAttribute('uv', new T.BufferAttribute(this.t.slice(0, n * 2), 2));
    g.setAttribute('aL', new T.BufferAttribute(this.l.slice(0, n * 3), 3));
    g.setAttribute('aF', new T.BufferAttribute(this.f.slice(0, n), 1));
    g.setIndex(n > 65535 ? new T.Uint32BufferAttribute(this.ix, 1) : new T.Uint16BufferAttribute(this.ix, 1));
    g.computeBoundingSphere(); return g;
  }
}
const BS = new Buf(), BW = new Buf();
const EPS = .02 / TS;
function tileUV(t, u, v) { const c = t % AC, r = (t / AC) | 0; return [(c + EPS + u * (1 - 2 * EPS)) / AC, 1 - (r + 1 - EPS - v * (1 - 2 * EPS)) / AR]; }
function meshSection(cx, cy, cz) {
  BS.reset(); BW.reset();
  const x0 = cx * CS, y0 = cy * CS, z0 = cz * CS, blk = W.blk;
  const nb = [0, 0, 0], q = [0, 0, 0];
  for (let y = y0; y < y0 + CS; y++) for (let z = z0; z < z0 + CS; z++) for (let x = x0; x < x0 + CS; x++) {
    const id = blk[x + WX * (z + WX * y)]; if (!id) continue;
    const b = BL[id];
    if (b.plant) { plantMesh(x, y, z, b); continue; }
    if (b.shape === 'torch') { torchMesh(x, y, z, b); continue; }
    const water = id === 6, lava = id === 25, out = water ? BW : BS;
    for (let fi = 0; fi < 6; fi++) {
      const F = FACES[fi]; nb[0] = x; nb[1] = y; nb[2] = z; nb[F.a] += F.s;
      const n = getB(nb[0], nb[1], nb[2]);
      if (OPQ[n]) continue;
      if (n === id && (water || lava || id === 15)) continue;
      if (water && F.a === 1 && F.s < 0 && n !== 0) continue;
      if (lava && n === 6) continue;
      const tile = b.tex[F.top], ao = [0, 0, 0, 0], ls = [0, 0, 0, 0], lb = [0, 0, 0, 0];
      for (let k = 0; k < 4; k++) {
        const cu = F.uv[k][0] ? 1 : -1, cv = F.uv[k][1] ? 1 : -1;
        q[0] = nb[0]; q[1] = nb[1]; q[2] = nb[2]; q[F.u] += cu; const s1x = q[0], s1y = q[1], s1z = q[2];
        q[0] = nb[0]; q[1] = nb[1]; q[2] = nb[2]; q[F.v] += cv; const s2x = q[0], s2y = q[1], s2z = q[2];
        q[F.u] += cu; const ccx = q[0], ccy = q[1], ccz = q[2];
        const o1 = OPQ[getB(s1x, s1y, s1z)], o2 = OPQ[getB(s2x, s2y, s2z)], oc = OPQ[getB(ccx, ccy, ccz)];
        ao[k] = (o1 && o2) ? 0 : 3 - (o1 + o2 + oc);
        let ss = getSky(nb[0], nb[1], nb[2]), sb = getBl(nb[0], nb[1], nb[2]), cnt = 1;
        if (!o1) { ss += getSky(s1x, s1y, s1z); sb += getBl(s1x, s1y, s1z); cnt++; }
        if (!o2) { ss += getSky(s2x, s2y, s2z); sb += getBl(s2x, s2y, s2z); cnt++; }
        if (!oc && !(o1 && o2)) { ss += getSky(ccx, ccy, ccz); sb += getBl(ccx, ccy, ccz); cnt++; }
        ls[k] = ss / cnt / 15; lb[k] = sb / cnt / 15;
      }
      const lowTop = (water || lava) && getB(x, y + 1, z) !== id;
      for (let k = 0; k < 4; k++) {
        const c = F.corners[k]; let py = y + c[1];
        if (lowTop && c[1] === 1) py -= .12;
        const [u, v] = tileUV(tile, F.uv[k][0], F.u === 1 || F.v === 1 ? F.uv[k][1] : F.uv[k][1]);
        out.v(x + c[0], py, z + c[2], u, v, ls[k], lb[k], F.shade * (water ? 1 : AOF[ao[k]]), water ? (F.a === 1 && F.s > 0 ? 1 : 0) : b.fx);
      }
      out.quad(ao[0] + ao[2] < ao[1] + ao[3]);
    }
  }
}
function plantMesh(x, y, z, b) {
  const s = getSky(x, y, z) / 15, l = getBl(x, y, z) / 15, t = b.tex[0], h = b.id === 27 ? .85 : 1;
  const jx = (hash3(x, y, z, 7) - .5) * .3, jz = (hash3(x, y, z, 9) - .5) * .3;
  for (const [ax, az, bx, bz] of [[.15, .15, .85, .85], [.15, .85, .85, .15]]) for (const back of [0, 1]) {
    const P = [[ax, 0, az, 0, 0], [bx, 0, bz, 1, 0], [bx, h, bz, 1, 1], [ax, h, az, 0, 1]]; if (back) P.reverse();
    for (const p of P) { const [u, v] = tileUV(t, p[3], p[4]); BS.v(x + p[0] + jx, y + p[1], z + p[2] + jz, u, v, s, l, .92, p[4] ? b.fx : (b.fx === 5 ? 5 : 0)); }
    BS.quad(false);
  }
}
function torchMesh(x, y, z, b) {
  const s = getSky(x, y, z) / 15, l = 1, t = b.tex[0], w = 1 / 16, x0 = x + .5 - w, x1 = x + .5 + w, z0 = z + .5 - w, z1 = z + .5 + w, y1 = y + .62;
  const uv = (u, v) => tileUV(t, u, v);
  const side = (ax, az, bx, bz) => { const P = [[ax, y, az, 7 / 16, 0], [bx, y, bz, 9 / 16, 0], [bx, y1, bz, 9 / 16, 12 / 16], [ax, y1, az, 7 / 16, 12 / 16]]; for (const p of P) { const [u, v] = uv(p[3], p[4]); BS.v(p[0], p[1], p[2], u, v, s, l, 1, 5); } BS.quad(false); };
  side(x0, z1, x1, z1); side(x1, z0, x0, z0); side(x1, z1, x1, z0); side(x0, z0, x0, z1);
  const P = [[x0, y1, z1, 7 / 16, 10 / 16], [x1, y1, z1, 9 / 16, 10 / 16], [x1, y1, z0, 9 / 16, 12 / 16], [x0, y1, z0, 7 / 16, 12 / 16]]; for (const p of P) { const [u, v] = uv(p[3], p[4]); BS.v(p[0], p[1], p[2], u, v, s, l, 1, 5); } BS.quad(false);
}

/* ---------- шейдеры: свет неба × время суток + тёплый свет факелов, туман, блеск руды под музыку ---------- */
const U = {};
function makeMats() {
  Object.assign(U, { map: { value: null }, uDay: { value: 1 }, uSkyCol: { value: new T.Color(1, 1, 1) }, uTorch: { value: new T.Color(1, .82, .55) }, uFog: { value: new T.Color(.6, .75, .95) },
    uFogN: { value: 30 }, uFogF: { value: 80 }, uTime: { value: 0 }, uWind: { value: 1 }, uPulse: { value: 0 }, uFlick: { value: 1 }, uSpark: { value: 0 }, uUnder: { value: 0 }, uSun: { value: new T.Vector3(0, 1, 0) }, uSunCol: { value: new T.Color(1, .9, .7) } });
  const vs = `attribute vec3 aL; attribute float aF; uniform float uTime, uWind; varying vec2 vUv; varying vec3 vL; varying float vF; varying vec3 vW; varying float vD;
  void main(){ vec3 p = position;
    if (aF > .5 && aF < 1.5) { p.x += sin(uTime*1.7 + p.x*.6 + p.z*.4)*.04*uWind; p.y += sin(uTime*2.3 + p.z*.7 + p.x*.2)*.025*uWind; p.z += cos(uTime*1.3 + p.x*.5)*.03*uWind; }
    else if (aF > 1.5 && aF < 2.5) { p.x += sin(uTime*2.1 + p.x*.9 + p.z*.7)*.09*uWind; p.z += cos(uTime*1.7 + p.z*.8)*.07*uWind; }
    vUv = uv; vL = aL; vF = aF; vW = p; vec4 mv = modelViewMatrix * vec4(p, 1.); vD = length(mv.xyz); gl_Position = projectionMatrix * mv; }`;
  const fs = `uniform sampler2D map; uniform float uDay, uFogN, uFogF, uTime, uPulse, uFlick, uSpark, uUnder; uniform vec3 uSkyCol, uTorch, uFog; varying vec2 vUv; varying vec3 vL; varying float vF; varying vec3 vW; varying float vD;
  void main(){ vec4 t = texture2D(map, vUv); if (t.a < .5) discard;
    float s = pow(.8, (1. - vL.x) * 15.), b = pow(.8, (1. - vL.y) * 15.) * uFlick;
    vec3 L = uSkyCol * s * uDay + uTorch * b; L = max(L, vec3(.03, .03, .045));
    vec3 c = t.rgb * L * vL.z;
    if (vF > 2.5 && vF < 3.5) { float sat = max(t.r, max(t.g, t.b)) - min(t.r, min(t.g, t.b)); vec3 cell = floor(vW * 16.); float h = fract(sin(dot(cell, vec3(12.99, 78.23, 37.71))) * 43758.55);
      float tw = pow(max(0., sin(uTime * 3. + h * 40.)), 12.) * (.5 + uSpark * 2.); c += t.rgb * step(.22, sat) * tw * 1.4; }
    if (vF > 4.5) c = mix(c, t.rgb * (1.05 + uPulse * .45), .8);
    float f = smoothstep(uFogN, uFogF, vD); c = mix(c, uFog, f);
    if (uUnder > .5) c = mix(c, vec3(.05, .2, .42), clamp(vD / 14., .25, .92));
    gl_FragColor = vec4(c, 1.); }`;
  const mat = new T.ShaderMaterial({ uniforms: U, vertexShader: vs, fragmentShader: fs, side: T.FrontSide });
  const wvs = `attribute vec3 aL; attribute float aF; uniform float uTime; varying vec2 vUv; varying vec3 vL; varying float vF; varying vec3 vW; varying float vD;
  void main(){ vec3 p = position; if (aF > .5) p.y += sin(uTime*1.6 + p.x*.8 + p.z*.6)*.05 + sin(uTime*2.7 - p.x*.5 + p.z*1.1)*.03;
    vUv = uv; vL = aL; vF = aF; vW = p; vec4 mv = modelViewMatrix * vec4(p, 1.); vD = length(mv.xyz); gl_Position = projectionMatrix * mv; }`;
  const wfs = `uniform sampler2D map; uniform float uDay, uFogN, uFogF, uTime, uFlick, uUnder, uPulse; uniform vec3 uSkyCol, uTorch, uFog, uSun, uSunCol; varying vec2 vUv; varying vec3 vL; varying float vF; varying vec3 vW; varying float vD;
  void main(){ vec2 uv = vUv; if (vF > .5) { vec2 f = fract(vW.xz) * .96 + .02; uv = vec2((6. + f.x) / 16., 1. - (1. - f.y) / 8.); } vec3 t = texture2D(map, uv).rgb; t = mix(t, vec3(.2, .44, .82), smoothstep(8., 50., vD)); float s = pow(.8, (1. - vL.x) * 15.), b = pow(.8, (1. - vL.y) * 15.) * uFlick;
    vec3 L = uSkyCol * s * uDay + uTorch * b; L = max(L, vec3(.03, .03, .05)); vec3 c = t * L;
    float a = .72;
    if (vF > .5) { vec3 V = normalize(cameraPosition - vW); float w1 = sin(vW.x*1.7 + uTime*1.3) * cos(vW.z*1.3 - uTime*1.1); vec3 n = normalize(vec3(w1*.12, 1., cos(vW.x*1.1 + vW.z*1.9 + uTime*1.7)*.12));
      float fr = pow(1. - max(dot(V, n), 0.), 3.); c = mix(c, uFog * (.55 + .45*uDay) * s, fr * .75); a = mix(.62, .93, fr);
      vec3 H = normalize(V + normalize(uSun)); float sp = pow(max(dot(n, H), 0.), 90.) * s * uDay; c += uSunCol * sp * 1.6;
      float glint = step(.985, fract(sin(dot(floor(vW.xz*4.), vec2(12.9, 78.2))) * 43758.5 + uTime*.15)) * uPulse * s; c += vec3(.8, .9, 1.) * glint * .6; }
    float f = smoothstep(uFogN, uFogF, vD); c = mix(c, uFog, f);
    if (uUnder > .5) { c = mix(c, vec3(.05, .2, .42), clamp(vD / 14., .25, .92)); a = .5; }
    gl_FragColor = vec4(c, a); }`;
  const wmat = new T.ShaderMaterial({ uniforms: U, vertexShader: wvs, fragmentShader: wfs, transparent: true, depthWrite: false, side: T.DoubleSide });
  return { mat, wmat };
}
/* ---------- сцена: небо, облака, звёзды, сияние, море за краем, частицы, рамка выделения, рука ---------- */
let R = null; // всё three.js
function build() {
  const lo = E.lo;
  ATLAS = makeAtlas();
  const rd = new T.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
  rd.outputColorSpace = T.LinearSRGBColorSpace; rd.setPixelRatio(1); rd.autoClear = false;
  const tex = new T.CanvasTexture(ATLAS); tex.magFilter = T.NearestFilter; tex.minFilter = T.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = T.NoColorSpace;
  const { mat, wmat } = makeMats(); U.map.value = tex;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(70, 16 / 9, .05, 400);
  R = { rd, scene, cam, tex, mat, wmat, w: 0, h: 0, secGroup: new T.Group() };
  scene.add(R.secGroup);
  for (let cy = 0; cy < NCY; cy++) for (let cz = 0; cz < NCX; cz++) for (let cx = 0; cx < NCX; cx++) SEC[secIdx(cx, cy, cz)] = { cx, cy, cz, mesh: null, water: null, dirty: true };
  buildSky(); buildSea(); buildFx(); buildHand(); buildMobs(); buildBirds();
}
function buildSky() {
  const g = new T.SphereGeometry(300, 24, 16);
  R.skyU = { top: { value: new T.Color() }, hor: { value: new T.Color() }, sun: { value: new T.Vector3() }, sunCol: { value: new T.Color() }, glow: { value: 0 } };
  R.sky = new T.Mesh(g, new T.ShaderMaterial({ uniforms: R.skyU, side: T.BackSide, depthWrite: false,
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform vec3 top, hor, sun, sunCol; uniform float glow; varying vec3 vP; void main(){ float h = clamp(vP.y, -1., 1.); vec3 c = mix(hor, top, pow(clamp(h, 0., 1.), .6)); if (h < 0.) c = mix(hor, hor * .55, clamp(-h * 3., 0., 1.));
      float d = max(dot(vP, normalize(sun)), 0.); c += sunCol * (pow(d, 6.) * .35 + pow(d, 60.) * .5) * (1. + glow); gl_FragColor = vec4(c, 1.); }` }));
  R.sky.renderOrder = -10; R.sky.frustumCulled = false; R.scene.add(R.sky);
  // солнце и луна — квадратные, по-кубически
  const sq = (col, sz) => { const m = new T.Mesh(new T.PlaneGeometry(sz, sz), new T.MeshBasicMaterial({ color: col, transparent: true, depthWrite: false, fog: false })); m.renderOrder = -9; m.frustumCulled = false; R.scene.add(m); return m; };
  R.sun = sq(0xfff2b0, 34); R.sunHalo = sq(0xffd070, 60); R.sunHalo.material.opacity = .25; R.sunHalo.material.blending = T.AdditiveBlending;
  R.moon = sq(0xe8eeff, 22);
  { const c = document.createElement('canvas'); c.width = c.height = 16; const g2 = c.getContext('2d'); g2.fillStyle = '#e8eeff'; g2.fillRect(0, 0, 16, 16); g2.fillStyle = '#b8c2dc'; for (const [x, y, w] of [[3, 4, 3], [9, 2, 2], [10, 9, 4], [4, 11, 2]]) g2.fillRect(x, y, w, w); const t = new T.CanvasTexture(c); t.magFilter = T.NearestFilter; R.moon.material.map = t; R.moon.material.color.set(0xffffff); }
  // звёзды
  const n = 900, p = new Float32Array(n * 3), ph = new Float32Array(n);
  for (let i = 0; i < n; i++) { const u = Math.random() * 2 - 1, a = Math.random() * TAU, r = Math.sqrt(1 - u * u); p[i * 3] = Math.cos(a) * r * 280; p[i * 3 + 1] = Math.abs(u) * 280; p[i * 3 + 2] = Math.sin(a) * r * 280; ph[i] = Math.random() * TAU; }
  const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.BufferAttribute(p, 3)); sg.setAttribute('ph', new T.BufferAttribute(ph, 1));
  R.starU = { a: { value: 0 }, t: { value: 0 }, hat: { value: 0 } };
  R.stars = new T.Points(sg, new T.ShaderMaterial({ uniforms: R.starU, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `attribute float ph; uniform float t, hat; varying float vA; void main(){ vA = .55 + .45 * sin(t * 2. + ph * 7.) + hat * step(.7, fract(ph * 3.1)); gl_PointSize = 1.5 + step(.92, fract(ph * 5.3)) * 1.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform float a; varying float vA; void main(){ gl_FragColor = vec4(vec3(1., .97, .9) * vA * a, 1.); }` }));
  R.stars.renderOrder = -9; R.stars.frustumCulled = false; R.scene.add(R.stars);
  // северное сияние: ленты, яркость и волна — от музыки
  R.aurU = { t: { value: 0 }, a: { value: 0 }, b0: { value: 0 }, b1: { value: 0 }, b2: { value: 0 } };
  const ag = new T.PlaneGeometry(420, 70, 64, 1);
  R.aurora = new T.Group();
  for (let k = 0; k < 3; k++) {
    const m = new T.Mesh(ag, new T.ShaderMaterial({ uniforms: Object.assign({ k: { value: k } }, R.aurU), transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
      vertexShader: `uniform float t, k, b0, b1, b2; varying vec2 vUv; void main(){ vUv = uv; vec3 p = position; float w = sin(p.x * .02 + t * .3 + k * 2.) * 26. + sin(p.x * .05 - t * .5 + k) * 8. * (1. + b1 * 2.); p.z += w; p.y += sin(p.x * .03 + t * .7) * 6. * (1. + b0); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
      fragmentShader: `uniform float t, a, k, b0, b1, b2; varying vec2 vUv; void main(){ float f = pow(1. - vUv.y, 1.6) * smoothstep(0., .25, vUv.y) * 2.2; f *= .6 + .4 * sin(vUv.x * 60. + t * 1.3 + k * 3.); f *= smoothstep(0., .15, vUv.x) * smoothstep(1., .85, vUv.x);
        vec3 c = mix(vec3(.1, 1., .55), vec3(.55, .25, 1.), vUv.y * 1.3 + k * .25 + b2 * .5); gl_FragColor = vec4(c * f * a * (.55 + b0 * .9), 1.); }` }));
    const az = k * 2.1 + .4, rr = 170 + k * 25; m.position.set(Math.sin(az) * rr, 115 + k * 12, -Math.cos(az) * rr); m.rotation.y = -az; m.frustumCulled = false; R.aurora.add(m);
  }
  R.aurora.renderOrder = -8; R.scene.add(R.aurora);
  // облака: кубические, из шума
  const Nz = makeNoise(777), cells = [];
  for (let z = -14; z < 14; z++) for (let x = -14; x < 14; x++) if (Nz.fbm(x / 4.5, z / 4.5, 2) > .12) cells.push([x, z]);
  const cg = new T.BoxGeometry(12, 4, 12), col = [], pos = cg.attributes.position;
  for (let i = 0; i < pos.count; i++) { const nyy = cg.attributes.normal.getY(i), nx = Math.abs(cg.attributes.normal.getX(i)); const v = nyy > .5 ? 1 : nyy < -.5 ? .72 : nx > .5 ? .86 : .92; col.push(v, v, v); }
  cg.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  R.cloudMat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .82, depthWrite: false, fog: false });
  R.clouds = new T.InstancedMesh(cg, R.cloudMat, cells.length);
  const m4 = new T.Matrix4(); cells.forEach(([x, z], i) => { m4.makeTranslation(x * 12, 0, z * 12); R.clouds.setMatrixAt(i, m4); });
  R.clouds.position.y = WY + 22; R.clouds.frustumCulled = false; R.clouds.renderOrder = 2; R.scene.add(R.clouds); R.cloudSpan = 28 * 12;
}
function buildSea() {
  // бесконечное море за краем острова (кольцо из 4 полос) и песчаное дно
  const g = new T.BufferGeometry(), P = [], L = [], F = [], UV = [], IX = [], far = 900, e = .06, x1 = WX - .06, top = SEA + .88;
  const rect = (ax, az, bx, bz) => { const n = P.length / 3; P.push(ax, top, az, bx, top, az, bx, top, bz, ax, top, bz); for (let k = 0; k < 4; k++) { L.push(1, 0, 1); F.push(1); const [u, v] = tileUV(6, (k === 1 || k === 2) ? 1 : 0, k >= 2 ? 1 : 0); UV.push(u, v); } IX.push(n, n + 2, n + 1, n, n + 3, n + 2); };
  rect(-far, -far, x1 + far, e); rect(-far, x1, x1 + far, x1 + far); rect(-far, e, e, x1); rect(x1, e, x1 + far, x1);
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('aL', new T.Float32BufferAttribute(L, 3)); g.setAttribute('aF', new T.Float32BufferAttribute(F, 1)); g.setAttribute('uv', new T.Float32BufferAttribute(UV, 2)); g.setIndex(IX);
  R.sea = new T.Mesh(g, R.wmat); R.sea.renderOrder = 1; R.sea.frustumCulled = false; R.scene.add(R.sea);
  // дно за краем острова — такое же кольцо, ниже уровня моря
  const fg = new T.BufferGeometry(), FP = [], FI = [], fy = SEA - 9; const fr = (ax, az, bx, bz) => { const n = FP.length / 3; FP.push(ax, fy, az, bx, fy, az, bx, fy, bz, ax, fy, bz); FI.push(n, n + 2, n + 1, n, n + 3, n + 2); };
  fr(-far, -far, WX + far, 0); fr(-far, WX, WX + far, WX + far); fr(-far, 0, 0, WX); fr(WX, 0, WX + far, WX);
  fg.setAttribute('position', new T.Float32BufferAttribute(FP, 3)); fg.setIndex(FI);
  const fl = new T.Mesh(fg, new T.MeshBasicMaterial({ color: 0x4a6680 })); fl.frustumCulled = false; R.floor = fl; R.scene.add(fl);
}
/* частицы: обломки блоков (кусочки текстуры), пламя, дым, искры, светлячки, капли */
const PMAX = 2400;
function buildFx() {
  const g = new T.BufferGeometry(), p = new Float32Array(PMAX * 3), c = new Float32Array(PMAX * 4), s = new Float32Array(PMAX), t = new Float32Array(PMAX * 2);
  g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('col', new T.BufferAttribute(c, 4)); g.setAttribute('sz', new T.BufferAttribute(s, 1)); g.setAttribute('tl', new T.BufferAttribute(t, 2));
  R.pU = { map: R.tex, scale: { value: 300 }, uFog: U.uFog, uFogN: U.uFogN, uFogF: U.uFogF };
  R.pts = new T.Points(g, new T.ShaderMaterial({ uniforms: { map: { value: R.tex }, scale: R.pU.scale, uFog: U.uFog, uFogN: U.uFogN, uFogF: U.uFogF }, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 col; attribute float sz; attribute vec2 tl; uniform float scale; varying vec4 vC; varying vec2 vT; varying float vD; void main(){ vC = col; vT = tl; vec4 mv = modelViewMatrix * vec4(position, 1.); vD = -mv.z; gl_PointSize = sz * scale / max(.1, -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 uFog; uniform float uFogN, uFogF; varying vec4 vC; varying vec2 vT; varying float vD; void main(){
      vec4 c; if (vT.x >= 0.) { vec2 q = vT + gl_PointCoord * vec2(1., -1.) * vec2(.25 / 16., .25 / 8.); c = texture2D(map, q); if (c.a < .5) discard; c.rgb *= vC.rgb; c.a = vC.a; }
      else { float d = length(gl_PointCoord - .5); if (vT.y > 0.) { if (d > .5) discard; c = vec4(vC.rgb, vC.a * (1. - d * 2.)); } else c = vC; }
      c.rgb = mix(c.rgb, uFog, smoothstep(uFogN, uFogF, vD) * step(0., vT.x)); gl_FragColor = c; }` }));
  R.pts.frustumCulled = false; R.pts.renderOrder = 3; R.scene.add(R.pts);
  R.P = []; // {x,y,z,vx,vy,vz,life,max,r,g,b,a,sz,tl:[u,v]|null,glow,grav,add}
  // светящиеся частицы — отдельно, сложением
  const g2 = new T.BufferGeometry(); g2.setAttribute('position', new T.BufferAttribute(new Float32Array(600 * 3), 3)); g2.setAttribute('col', new T.BufferAttribute(new Float32Array(600 * 4), 4)); g2.setAttribute('sz', new T.BufferAttribute(new Float32Array(600), 1)); g2.setAttribute('tl', new T.BufferAttribute(new Float32Array(600 * 2), 2));
  R.glow = new T.Points(g2, R.pts.material.clone()); R.glow.material.blending = T.AdditiveBlending; R.glow.material.uniforms = R.pts.material.uniforms; R.glow.frustumCulled = false; R.glow.renderOrder = 4; R.scene.add(R.glow);
  R.G = [];
  // рамка выделенного блока и трещины
  const eg = new T.EdgesGeometry(new T.BoxGeometry(1.004, 1.004, 1.004));
  R.sel = new T.LineSegments(eg, new T.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: .55 })); R.sel.visible = false; R.scene.add(R.sel);
  R.crackMat = new T.MeshBasicMaterial({ map: R.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, opacity: .85 });
  R.crack = new T.Mesh(new T.BoxGeometry(1.01, 1.01, 1.01), R.crackMat); R.crack.visible = false; R.scene.add(R.crack);
  // дождь
  const rn = 700, rp = new Float32Array(rn * 6); const rg = new T.BufferGeometry(); rg.setAttribute('position', new T.BufferAttribute(rp, 3));
  R.rain = new T.LineSegments(rg, new T.LineBasicMaterial({ color: 0x9fb8e0, transparent: true, opacity: .45 })); R.rain.frustumCulled = false; R.rain.visible = false; R.scene.add(R.rain);
  R.rainD = []; for (let i = 0; i < rn; i++) R.rainD.push([Math.random() * 40 - 20, Math.random() * 30, Math.random() * 40 - 20, 18 + Math.random() * 8]);
  // выпавшие предметы
  R.drops = new T.Group(); R.scene.add(R.drops);
  R.dropMat = new T.MeshBasicMaterial({ map: R.tex, alphaTest: .5, side: T.DoubleSide });
}
function setCrackUV(stage) {
  const g = R.crack.geometry, uv = g.attributes.uv, t = 40 + clamp(stage, 0, 7);
  for (let i = 0; i < uv.count; i += 4) for (let k = 0; k < 4; k++) { const [u, v] = tileUV(t, k & 1, k < 2 ? 1 : 0); uv.setXY(i + k, u, v); }
  uv.needsUpdate = true;
}
// кубик с текстурами блока (для руки, выпавших предметов)
function blockGeo(id, size) {
  const g = new T.BoxGeometry(size, size, size), uv = g.attributes.uv, b = BL[id];
  // порядок граней BoxGeometry: +x −x +y −y +z −z
  const ft = [1, 1, 0, 2, 1, 1];
  for (let f = 0; f < 6; f++) { const t = b.tex[ft[f]]; for (let k = 0; k < 4; k++) { const [u, v] = tileUV(t, k & 1, k < 2 ? 1 : 0); uv.setXY(f * 4 + k, u, v); } }
  return g;
}
function flatGeo(tile, size) { const g = new T.PlaneGeometry(size, size), uv = g.attributes.uv; for (let k = 0; k < 4; k++) { const [u, v] = tileUV(tile, k & 1, k < 2 ? 1 : 0); uv.setXY(k, u, v); } return g; }
const GEOC = {};
function itemGeo(id, size) { const k = id + '_' + size; if (GEOC[k]) return GEOC[k]; const b = isBlock(id) && BL[id]; return (GEOC[k] = b && !b.plant && !b.shape ? blockGeo(id, size) : flatGeo(tileOf(id), size * 1.5)); }
/* рука и предмет в ней — отдельная сцена поверх мира */
function buildHand() {
  R.hScene = new T.Scene(); R.hCam = new T.PerspectiveCamera(60, 16 / 9, .01, 10);
  R.hMat = new T.MeshBasicMaterial({ map: R.tex, alphaTest: .5, side: T.DoubleSide, color: 0xffffff });
  R.armMat = new T.MeshBasicMaterial({ color: 0xd9a27a });
  R.hand = new T.Group(); R.hScene.add(R.hand);
  const arm = new T.Mesh(new T.BoxGeometry(.16, .16, .62), R.armMat); arm.position.set(.0, -.02, .2); R.arm = arm; R.hand.add(arm);
  const sleeve = new T.Mesh(new T.BoxGeometry(.175, .175, .22), new T.MeshBasicMaterial({ color: 0x3a7d6e })); sleeve.position.set(0, -.02, .44); R.hand.add(sleeve); R.sleeve = sleeve;
  R.held = null; R.heldId = -1;
}
function setHeld(id) {
  if (R.heldId === id) return; R.heldId = id;
  if (R.held) { R.hand.remove(R.held); R.held = null; }
  if (!id) { R.arm.visible = true; return; }
  const b = isBlock(id) && BL[id], m = new T.Mesh(itemGeo(id, b && !b.plant && !b.shape ? .28 : .26), R.hMat);
  if (b && !b.plant && !b.shape) { m.position.set(-.02, .1, -.12); m.rotation.set(.1, .8, 0); }
  else if (IT[id] && IT[id].tool) { m.position.set(-.02, .2, -.14); m.rotation.set(0, Math.PI / 2 + .25, .5); m.scale.setScalar(1.15); }
  else { m.position.set(-.03, .14, -.12); m.rotation.set(0, Math.PI / 2 + .3, .2); }
  R.held = m; R.hand.add(m);
}
/* птицы: стайка кружит над островом днём */
function buildBirds() {
  R.birds = []; R.birdMat = new T.MeshBasicMaterial({ color: 0x2a2a35, side: T.DoubleSide });
  const body = new T.BoxGeometry(.25, .2, .6), wing = new T.PlaneGeometry(.7, .32); wing.translate(.35, 0, 0); wing.rotateX(-Math.PI / 2);
  for (let i = 0; i < 9; i++) {
    const g = new T.Group(), b = new T.Mesh(body, R.birdMat), l = new T.Mesh(wing, R.birdMat), r = new T.Mesh(wing, R.birdMat); r.scale.x = -1;
    g.add(b, l, r); g.userData = { l, r, off: [(Math.random() - .5) * 10, (Math.random() - .5) * 3, (Math.random() - .5) * 10], ph: Math.random() * TAU };
    R.scene.add(g); R.birds.push(g);
  }
}
function stepBirds(t) {
  const on = dayK() > .5 && G.rain < .5; const a = t * .07, cx = WX / 2 + Math.cos(a) * 34, cz = WX / 2 + Math.sin(a * 1.3) * 30, cy = WY + 4 + Math.sin(a * 2) * 3;
  const hd = Math.atan2(-Math.sin(a) * 34 * .07, Math.cos(a * 1.3) * 30 * .091);
  for (const g of R.birds) { g.visible = on; if (!on) continue; const u = g.userData; g.position.set(cx + u.off[0] + Math.sin(t + u.ph) * 1.5, cy + u.off[1] + Math.sin(t * 1.7 + u.ph), cz + u.off[2]); g.rotation.y = hd + Math.PI / 2;
    const f = Math.sin(t * 9 + u.ph) * .7; u.l.rotation.z = f; u.r.rotation.z = -f; }
  const k = dayK(); R.birdMat.color.setRGB(.16 * k + .02, .16 * k + .02, .2 * k + .03);
}
/* ---------- игровое состояние ---------- */
const DAY = 600; // секунд на сутки
const G = { play: false, demoT: 0, drone: false, wantPlay: false, t: .02, day: 1, hp: 20, food: 20, air: 10, exh: 0, inv: new Array(36).fill(null), sel: 0, ui: null, uiSt: '', uiScroll: 0, uiRects: [], uiHover: -1,
  msg: '', msgT: 0, pops: [], dead: false, flash: 0, mine: null, swing: 0, useCD: 0, dirty: false, saveT: 0, demoEd: [], selT: 0, rain: 0, rainT: 60, tips: {}, tip: '', regen: 0, starve: 0,
  logo: 0, logoT: 6, loadSt: 'idle', genIt: null, genP: 0, sap: new Map(), seedNew: 0, confirmNew: 0, mouseX: -1, mouseY: -1, clicks: [], wheel: 0, locked: false, stats: { logs: 0 } };
const P = { x: 48, y: 40, z: 48, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, onG: false, inW: false, headW: false, fallY: 40, hurtT: 0, lavaT: 0, walkT: 0, step: 0 };
const K = new Set(), KP = new Set(); let mdx = 0, mdy = 0;
const key = c => K.has(c) || (E.GK && E.GK.has(c)), press = c => KP.has(c) || (E.GKP && E.GKP.has(c));
const PW = .3, PH = 1.8, EYE = 1.62;
function solidAt(x, y, z) { if (x < 0 || z < 0 || x >= WX || z >= WX) return y < WY + 8; return SOLID[getB(x, y, z)]; }
function boxHit(x0, y0, z0, x1, y1, z1) {
  for (let y = Math.floor(y0); y <= Math.floor(y1 - 1e-6); y++) for (let z = Math.floor(z0); z <= Math.floor(z1 - 1e-6); z++) for (let x = Math.floor(x0); x <= Math.floor(x1 - 1e-6); x++) if (solidAt(x, y, z)) return true;
  return false;
}
// движение тела с коллизиями по осям (игрок, существа, выпавшие предметы)
function moveBody(e, w, h, dt) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(e.vx), Math.abs(e.vy), Math.abs(e.vz)) * dt / .3)), d = dt / steps;
  e.onG = false; let hitX = false, hitZ = false;
  for (let s = 0; s < steps; s++) {
    let ny = e.y + e.vy * d;
    if (boxHit(e.x - w, ny, e.z - w, e.x + w, ny + h, e.z + w)) { if (e.vy < 0) { e.onG = true; ny = Math.floor(ny) + 1; if (boxHit(e.x - w, ny, e.z - w, e.x + w, ny + h, e.z + w)) ny = e.y; } else ny = e.y; e.vy = 0; }
    e.y = ny;
    let nx = e.x + e.vx * d; if (boxHit(nx - w, e.y, e.z - w, nx + w, e.y + h, e.z + w)) { nx = e.x; e.vx = 0; hitX = true; } e.x = nx;
    let nz = e.z + e.vz * d; if (boxHit(e.x - w, e.y, nz - w, e.x + w, e.y + h, nz + w)) { nz = e.z; e.vz = 0; hitZ = true; } e.z = nz;
  }
  if (!e.onG && e.vy <= 0 && boxHit(e.x - w, e.y - .02, e.z - w, e.x + w, e.y, e.z + w)) e.onG = true;
  return hitX || hitZ;
}
function liquidAt(x, y, z) { const b = getB(Math.floor(x), Math.floor(y), Math.floor(z)); return b === 6 ? 1 : b === 25 ? 2 : 0; }
function lightAt(x, y, z) { const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z); const s = getSky(fx, fy, fz), b = getBl(fx, fy, fz); return [s, b]; }
function bright(x, y, z) { let [s, b] = lightAt(x, y, z);
  if (OPQ[getB(Math.floor(x), Math.floor(y), Math.floor(z))]) for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const [s2, b2] = lightAt(x + dx, y + dy, z + dz); s = Math.max(s, s2); b = Math.max(b, b2); } const k = Math.max(Math.pow(.8, 15 - s) * dayK(), Math.pow(.8, 15 - b)); return Math.max(.06, k); }

/* ---------- время суток ---------- */
const sunA = () => G.t * TAU; // 0 — рассвет, .25 — полдень, .5 — закат, .75 — полночь
const dayK = () => Math.max(.3, sstep(-.1, .18, Math.sin(sunA())) * (1 - G.rain * .35));
const nightK = () => 1 - sstep(-.15, .1, Math.sin(sunA()));

/* ---------- инвентарь ---------- */
function addInv(id, n) {
  for (let i = 0; i < 36 && n > 0; i++) { const s = G.inv[i]; if (s && s.id === id && s.n < maxStack(id)) { const k = Math.min(n, maxStack(id) - s.n); s.n += k; n -= k; } }
  for (let i = 0; i < 36 && n > 0; i++) if (!G.inv[i]) { const k = Math.min(n, maxStack(id)); G.inv[i] = { id, n: k, d: IT[id] && IT[id].dur ? IT[id].dur : 0 }; n -= k; }
  G.dirty = true; return n;
}
const countInv = id => G.inv.reduce((a, s) => a + (s && s.id === id ? s.n : 0), 0);
function takeInv(id, n) { for (let i = 35; i >= 0 && n > 0; i--) { const s = G.inv[i]; if (s && s.id === id) { const k = Math.min(n, s.n); s.n -= k; n -= k; if (!s.n) G.inv[i] = null; } } G.dirty = true; }
const fuelId = () => [65, 9, 34, 7, 33].find(id => countInv(id) > 0) || 0;
const held = () => G.inv[G.sel];
const heldTool = () => { const s = held(); return s && IT[s.id] && IT[s.id].tool ? IT[s.id] : null; };
function nearBlock(id, r) { const px = Math.floor(P.x), py = Math.floor(P.y), pz = Math.floor(P.z); for (let y = py - 2; y <= py + 3; y++) for (let z = pz - r; z <= pz + r; z++) for (let x = px - r; x <= px + r; x++) if (getB(x, y, z) === id) return true; return false; }
function canCraft(r) {
  if (r.at === 'bench' && G.uiSt !== 'bench' && G.uiSt !== 'furnace' && !nearBlock(17, 3)) return 'Нужен верстак рядом';
  if (r.at === 'furnace' && G.uiSt !== 'furnace' && !nearBlock(18, 3)) return 'Нужна печь рядом';
  for (const [id, n] of r.need) { if (id === FUEL) { if (!fuelId()) return 'Нет топлива'; } else if (countInv(id) < n) return 'Не хватает'; }
  return '';
}
function craft(r) {
  if (canCraft(r)) return false;
  for (const [id, n] of r.need) takeInv(id === FUEL ? fuelId() : id, n);
  const left = addInv(r.out, r.n); if (left) dropItem(r.out, left, P.x, P.y + 1.2, P.z);
  pop('+' + r.n + ' ' + tr(nameOf(r.out)), '#ffe36a'); snd('click');
  if (r.out >= 80 && r.out < 96) G.tips.tool = 1;
  return true;
}
function pop(txt, col) { G.pops.push({ txt, col: col || '#fff', t: 0 }); if (G.pops.length > 5) G.pops.shift(); }
function say(m, t) { G.msg = m; G.msgT = t || 2.5; }

/* ---------- блоки: поставить/сломать ---------- */
function setBlock(x, y, z, id, demo) {
  if (!inW(x, y, z)) return;
  const i = I(x, y, z), old = W.blk[i]; if (old === id) return;
  if (demo) G.demoEd.push([i, old]); else { W.edits.set(i, id); G.dirty = true; }
  W.blk[i] = id;
  if (id === 32) G.sap.set(i, 60 + Math.random() * 90); else G.sap.delete(i);
  if (OPQ[old] !== OPQ[id] || LT[old] !== LT[id] || ATT[old] !== ATT[id]) relight(x, z);
  for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) if (inW(x + dx, y + dy, z + dz)) dirtyAround(x + dx, y + dy, z + dz);
  if (!id) {
    // растение или факел сверху теряет опору; песок и гравий падают
    const up = getB(x, y + 1, z);
    if (BL[up] && (BL[up].plant || BL[up].shape === 'torch')) { setBlock(x, y + 1, z, 0, demo); if (!demo) dropBlock(up, x, y + 1, z); }
    else if (BL[up] && BL[up].fall) { let yy = y; while (yy > 0 && !SOLID[getB(x, yy - 1, z)] && getB(x, yy - 1, z) !== 6) yy--; setBlock(x, y + 1, z, 0, demo); setBlock(x, yy, z, up, demo); }
  }
}
function dropBlock(id, x, y, z) {
  const b = BL[id]; let d = b.drop;
  if (id === 8 || id === 31) { const r = Math.random(); if (r < .06) dropItem(32, 1, x + .5, y + .5, z + .5); else if (r < .11 && id === 8) dropItem(69, 1, x + .5, y + .5, z + .5); return; }
  if (id === 20) { if (Math.random() < .08) dropItem(70, 1, x + .5, y + .3, z + .5); return; }
  if (id === 27) { dropItem(70, 2 + (Math.random() * 2 | 0), x + .5, y + .5, z + .5); return; }
  if (d) dropItem(d, id === 10 ? 1 : 1, x + .5, y + .5, z + .5);
}
function mineTime(id) {
  const b = BL[id]; if (!b || b.hard < 0) return Infinity; if (b.hard === 0) return .06;
  const t = heldTool(), match = t && (t.tool === b.tool || (b.tool === 'x' && (t.tool === 'w' || t.tool === 'a')));
  const ok = !b.tier || (t && t.tool === 'p' && t.tier >= b.tier);
  return b.hard * (ok ? 1.5 : 5) / (match ? t.speed : 1) * .8;
}
function canHarvest(id) { const b = BL[id]; if (!b.tier) return true; const t = heldTool(); return !!(t && t.tool === 'p' && t.tier >= b.tier); }
function wearTool() { const s = held(); if (!s || !IT[s.id] || !IT[s.id].tool) return; s.d = (s.d || IT[s.id].dur) - 1; if (s.d <= 0) { pop(tr('Сломалось: ') + tr(nameOf(s.id)), '#ff8a8a'); G.inv[G.sel] = null; snd('zap'); } }
function breakBlock(x, y, z, demo) {
  const id = getB(x, y, z), b = BL[id]; if (!b || !id) return;
  burst(x + .5, y + .5, z + .5, b.tex[1], 14 + (b.plant ? -6 : 0));
  if (b.fx === 3) { const col = id === 13 ? [.4, 1, .95] : id === 12 ? [1, .85, .3] : id === 11 ? [1, .75, .6] : [.7, .7, .75]; for (let k = 0; k < (id === 13 ? 40 : 16); k++) part({ x: x + .5, y: y + .5, z: z + .5, vx: (Math.random() - .5) * 6, vy: Math.random() * 5, vz: (Math.random() - .5) * 6, life: .8 + Math.random() * .6, r: col[0], g: col[1], b: col[2], sz: .07, glow: 1, soft: 1, grav: 6, drag: .3 }); if (id === 13 && !demo) say(tr('Алмаз!'), 2); }
  setBlock(x, y, z, 0, demo);
  if (!demo) { if (canHarvest(id)) dropBlock(id, x, y, z); else say(tr('Нужна кирка получше'), 2); if (b.hard > 0) wearTool(); G.exh += .025; if (id === 7 || id === 33) G.stats.logs++; }
}

/* ---------- луч из глаз: блок под прицелом (DDA) ---------- */
function dir() { const cp = Math.cos(P.pitch); return [-Math.sin(P.yaw) * cp, Math.sin(P.pitch), -Math.cos(P.yaw) * cp]; }
function ray(maxD) {
  const [dx, dy, dz] = dir(); let ox = P.x, oy = P.y + EYE, oz = P.z;
  let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
  const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
  const tdx = Math.abs(1 / dx), tdy = Math.abs(1 / dy), tdz = Math.abs(1 / dz);
  let tx = (sx > 0 ? x + 1 - ox : ox - x) * tdx, ty = (sy > 0 ? y + 1 - oy : oy - y) * tdy, tz = (sz > 0 ? z + 1 - oz : oz - z) * tdz, t = 0, n = [0, 0, 0];
  while (t <= maxD) {
    const b = getB(x, y, z);
    if (b && b !== 6 && b !== 25 && inW(x, y, z)) return { x, y, z, n, t, id: b };
    if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; n = [-sx, 0, 0]; } else if (ty < tz) { y += sy; t = ty; ty += tdy; n = [0, -sy, 0]; } else { z += sz; t = tz; tz += tdz; n = [0, 0, -sz]; }
  }
  return null;
}
function rayMob(maxD) {
  const [dx, dy, dz] = dir(), ox = P.x, oy = P.y + EYE, oz = P.z; let best = null, bt = maxD;
  for (const m of MOBS) { const w = m.w + .1, h = m.h; let t0 = 0, t1 = bt; const sl = (o, d, a, b) => { if (Math.abs(d) < 1e-9) return o >= a && o <= b; let u = (a - o) / d, v = (b - o) / d; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); return t0 <= t1; };
    if (sl(ox, dx, m.x - w, m.x + w) && sl(oy, dy, m.y, m.y + h) && sl(oz, dz, m.z - w, m.z + w) && t0 < bt) { bt = t0; best = m; } }
  return best ? { m: best, t: bt } : null;
}

/* ---------- выпавшие предметы ---------- */
const DROPS = [];
function dropItem(id, n, x, y, z, vx, vz) {
  if (!R) return; const mesh = new T.Mesh(itemGeo(id, .25), R.dropMat.clone()); mesh.position.set(x, y, z); R.drops.add(mesh);
  DROPS.push({ id, n, x, y, z, vx: vx === undefined ? (Math.random() - .5) * 2 : vx, vy: 3, vz: vz === undefined ? (Math.random() - .5) * 2 : vz, t: 0, mesh, onG: false });
}
function stepDrops(dt) {
  for (let i = DROPS.length - 1; i >= 0; i--) {
    const d = DROPS[i]; d.t += dt;
    const dx = P.x - d.x, dy = P.y + .8 - d.y, dz = P.z - d.z, dist = Math.hypot(dx, dy, dz);
    if (d.t > .6 && dist < 2.4) { d.vx = dx / dist * 9; d.vy = dy / dist * 9; d.vz = dz / dist * 9; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; }
    else { d.vy -= 20 * dt; if (liquidAt(d.x, d.y, d.z) === 1) { d.vy = Math.max(d.vy, -1) + 26 * dt; } const fr = d.onG ? .02 : .5; d.vx *= Math.pow(fr, dt); d.vz *= Math.pow(fr, dt); const p = { x: d.x, y: d.y - .12, z: d.z, vx: d.vx, vy: d.vy, vz: d.vz }; moveBody(p, .12, .24, dt); d.x = p.x; d.y = p.y + .12; d.z = p.z; d.vx = p.vx; d.vy = p.vy; d.vz = p.vz; d.onG = p.onG; }
    if ((d.t > .6 && dist < .9) || d.t > 300) {
      if (d.t <= 300) { if (G.play) { const left = addInv(d.id, d.n); if (left) { d.n = left; continue; } pop('+' + d.n + ' ' + tr(nameOf(d.id))); } }
      R.drops.remove(d.mesh); d.mesh.material.dispose(); DROPS.splice(i, 1); continue;
    }
    d.mesh.position.set(d.x, d.y + Math.sin(d.t * 3) * .06 + .05, d.z); d.mesh.rotation.y = d.t * 1.6; const k = bright(d.x, d.y, d.z); d.mesh.material.color.setRGB(k, k, k);
  }
}

/* ---------- частицы ---------- */
function part(o) { const L = o.glow ? R.G : R.P; if (L.length >= (o.glow ? 600 : PMAX)) L.shift(); L.push(Object.assign({ vx: 0, vy: 0, vz: 0, life: 1, t: 0, r: 1, g: 1, b: 1, a: 1, sz: .1, tl: null, grav: 0, drag: 1, soft: 0, fade: 1, coll: 0 }, o)); }
function burst(x, y, z, tile, n) {
  const k = bright(x, y, z), c = tile % AC, r = (tile / AC) | 0;
  for (let i = 0; i < n; i++) part({ x: x + (Math.random() - .5) * .7, y: y + (Math.random() - .5) * .7, z: z + (Math.random() - .5) * .7, vx: (Math.random() - .5) * 3.5, vy: Math.random() * 3.5 + 1, vz: (Math.random() - .5) * 3.5, life: .5 + Math.random() * .6, r: k, g: k, b: k, sz: .09 + Math.random() * .06, tl: [c / AC + (Math.random() * 12 | 0) / 256, 1 - r / AR - (Math.random() * 12 | 0) / 128], grav: 16, coll: 1, fade: 0 });
}
function stepParts(dt) {
  for (const [L, pts, max] of [[R.P, R.pts, PMAX], [R.G, R.glow, 600]]) {
    const g = pts.geometry, pp = g.attributes.position.array, cc = g.attributes.col.array, ss = g.attributes.sz.array, tt = g.attributes.tl.array; let n = 0;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i]; p.t += dt; if (p.t >= p.life) { L.splice(i, 1); continue; }
      p.vy -= p.grav * dt; const dr = Math.pow(p.drag, dt); p.vx *= dr; p.vy *= dr; p.vz *= dr;
      const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt, nz = p.z + p.vz * dt;
      if (p.coll && SOLID[getB(Math.floor(nx), Math.floor(ny), Math.floor(nz))]) { p.vy = 0; p.vx *= .5; p.vz *= .5; } else { p.x = nx; p.y = ny; p.z = nz; }
    }
    for (let i = 0; i < L.length && n < max; i++, n++) {
      const p = L[i], f = p.fade ? 1 - p.t / p.life : (p.t > p.life - .2 ? (p.life - p.t) / .2 : 1);
      pp[n * 3] = p.x; pp[n * 3 + 1] = p.y; pp[n * 3 + 2] = p.z; cc[n * 4] = p.r; cc[n * 4 + 1] = p.g; cc[n * 4 + 2] = p.b; cc[n * 4 + 3] = p.a * f;
      ss[n] = p.sz * (p.grow ? 1 + p.t / p.life * p.grow : 1); if (p.tl) { tt[n * 2] = p.tl[0]; tt[n * 2 + 1] = p.tl[1]; } else { tt[n * 2] = -1; tt[n * 2 + 1] = p.soft ? 1 : 0; }
    }
    g.setDrawRange(0, n); g.attributes.position.needsUpdate = true; g.attributes.col.needsUpdate = true; g.attributes.sz.needsUpdate = true; g.attributes.tl.needsUpdate = true;
  }
}
// источники огня и света рядом (раз в полсекунды), из них — пламя, искры, споры
let LSRC = [], lsrcT = 0;
function scanLights() {
  LSRC = []; const px = Math.floor(P.x), py = Math.floor(P.y), pz = Math.floor(P.z);
  for (let y = Math.max(0, py - 10); y < Math.min(WY, py + 12); y++) for (let z = Math.max(0, pz - 14); z < Math.min(WX, pz + 14); z++) for (let x = Math.max(0, px - 14); x < Math.min(WX, px + 14); x++) {
    const b = W.blk[I(x, y, z)]; if (b === 16 || b === 26 || (b === 25 && getB(x, y + 1, z) === 0) || ((b === 21 || b === 22) && LSRC.length < 90)) { LSRC.push([x, y, z, b]); if (LSRC.length > 120) return; }
  }
}
function ambientFx(dt) {
  lsrcT -= dt; if (lsrcT <= 0) { lsrcT = .5; scanLights(); }
  const kick = E.A ? E.A.kick || 0 : 0;
  for (const [x, y, z, b] of LSRC) {
    if (b === 16 && Math.random() < dt * (9 + kick * 14)) part({ x: x + .5 + (Math.random() - .5) * .06, y: y + .7, z: z + .5 + (Math.random() - .5) * .06, vy: .5 + Math.random() * .4, life: .35 + Math.random() * .25, r: 1, g: .6 + Math.random() * .3, b: .2, sz: .11 + kick * .05, glow: 1, soft: 1, drag: .5 });
    if (b === 16 && Math.random() < dt * 1.2) part({ x: x + .5, y: y + .85, z: z + .5, vy: .6, vx: (Math.random() - .5) * .2, life: 1.6, r: .25, g: .25, b: .25, a: .35, sz: .12, soft: 1, grow: 2 });
    if (b === 25 && Math.random() < dt * .25) part({ x: x + Math.random(), y: y + .95, z: z + Math.random(), vy: 3 + Math.random() * 2, vx: (Math.random() - .5), vz: (Math.random() - .5), life: 1.2, r: 1, g: .55, b: .15, sz: .08, glow: 1, soft: 1, grav: 8 });
    if ((b === 21 || b === 22) && dayK() > .6 && G.rain < .3 && Math.random() < dt * .05) { const hue = [[1, .55, .2], [.55, .75, 1], [1, .95, .4], [.95, .5, 1]][Math.random() * 4 | 0]; part({ x: x + .5, y: y + .9, z: z + .5, vx: (Math.random() - .5), vy: .3, vz: (Math.random() - .5), life: 7, r: hue[0], g: hue[1], b: hue[2], sz: .07, bf: 1 }); }
    if (b === 26 && Math.random() < dt * (.5 + kick)) part({ x: x + .5 + (Math.random() - .5) * .5, y: y + .5, z: z + .5 + (Math.random() - .5) * .5, vy: .25, vx: (Math.random() - .5) * .2, vz: (Math.random() - .5) * .2, life: 3, r: .3, g: 1, b: .9, sz: .05, glow: 1, soft: 1 });
  }
  // светлячки ночью над травой — мигают в долю
  const nk = nightK(), on = E.A && E.A.beatEnv ? E.A.beatEnv : 0;
  if (nk > .5 && R.G.length < 400 && Math.random() < dt * 14 * nk) {
    const x = P.x + (Math.random() - .5) * 30, z = P.z + (Math.random() - .5) * 30, fx = Math.floor(x), fz = Math.floor(z);
    if (inW(fx, 0, fz)) { const h = W.hmap[fz * WX + fx]; const top = getB(fx, h, fz); if ((top === 1) && getSky(fx, h + 1, fz) > 12) part({ x, y: h + 1.4 + Math.random() * 1.8, z, vx: (Math.random() - .5) * .5, vy: (Math.random() - .5) * .2, vz: (Math.random() - .5) * .5, life: 5 + Math.random() * 4, r: .7 + on * .3, g: 1, b: .3, sz: .06 + on * .05, glow: 1, soft: 1, ff: 1 }); }
  }
  for (const p of R.P) if (p.bf) { p.vx += (Math.random() - .5) * dt * 6; p.vz += (Math.random() - .5) * dt * 6; p.vy += (Math.random() - .5) * dt * 4 + (p.y < Math.floor(p.y) + .4 ? dt : 0); const sp = Math.hypot(p.vx, p.vz); if (sp > 1.2) { p.vx *= 1.2 / sp; p.vz *= 1.2 / sp; } p.vy = clamp(p.vy, -.5, .6); p.sz = .07 * (.4 + .6 * Math.abs(Math.sin(p.t * 14))); }
  for (const p of R.G) if (p.ff) { p.vx += (Math.random() - .5) * dt * 2; p.vz += (Math.random() - .5) * dt * 2; p.vy += (Math.random() - .5) * dt; p.a = .35 + .65 * Math.abs(Math.sin(p.t * 3 + p.x)) * (.5 + on); }
  if (nk > .7 && G.rain < .3 && (E.A && E.A.kick > .85 ? Math.random() < .08 : Math.random() < dt * .05)) { const a = Math.random() * TAU, d = 120, y = 70 + Math.random() * 40; const vx = Math.cos(a + 1.6) * 60, vz = Math.sin(a + 1.6) * 60;
    for (let k = 0; k < 10; k++) part({ x: P.x + Math.cos(a) * d - vx * k * .006, y: y + k * .25, z: P.z + Math.sin(a) * d - vz * k * .006, vx, vy: -14, vz, life: .9 - k * .04, r: .85, g: .9, b: 1, sz: 1.4 - k * .1, glow: 1, soft: 1, fade: 1 }); }
  // пузыри под водой, падающие листья
  if (P.headW && Math.random() < dt * 6) part({ x: P.x + (Math.random() - .5) * .4, y: P.y + EYE - .2, z: P.z + (Math.random() - .5) * .4, vy: 1.6, life: 1.4, r: .8, g: .9, b: 1, a: .7, sz: .06, soft: 1 });
  if (Math.random() < dt * 3) { const x = Math.floor(P.x + (Math.random() - .5) * 24), z = Math.floor(P.z + (Math.random() - .5) * 24), y = Math.floor(P.y + Math.random() * 10); const b = getB(x, y, z); if ((b === 8 || b === 31) && !getB(x, y - 1, z)) { const k = bright(x, y, z); part({ x: x + Math.random(), y: y - .05, z: z + Math.random(), vy: -.6, vx: .4, life: 4, r: k * .4, g: k * .75, b: k * .25, sz: .07, tl: [9 / AC + (Math.random() * 12 | 0) / 256, 1 - (Math.random() * 12 | 0) / 128], drag: .9 }); } }
}
/* ---------- существа: мохначи (мирные, шерсть и мясо) и тенегрызы (ночью и в темноте) ---------- */
const MOBS = [];
let MT = null;
function mobTex(draw, w, h) { const c = document.createElement('canvas'); c.width = w || 16; c.height = h || 16; const g = c.getContext('2d'); draw(g, c.width, c.height); const t = new T.CanvasTexture(c); t.magFilter = T.NearestFilter; t.minFilter = T.NearestFilter; t.colorSpace = T.NoColorSpace; return t; }
function buildMobs() {
  let s = 4242; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const noise = (g, w, h, base, amp) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = 1 - amp + r() * amp * 2; g.fillStyle = `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`; g.fillRect(x, y, 1, 1); } };
  MT = {
    wool: mobTex((g, w, h) => { noise(g, w, h, [236, 229, 214], .08); g.fillStyle = 'rgba(160,140,120,.35)'; for (let i = 0; i < 26; i++) { const x = r() * w | 0, y = r() * h | 0; g.fillRect(x, y, 2, 1); } }),
    face: mobTex((g, w, h) => { noise(g, w, h, [236, 229, 214], .06); g.fillStyle = '#c9a58a'; g.fillRect(3, 6, 10, 9); g.fillStyle = '#1b1414'; g.fillRect(4, 8, 2, 2); g.fillRect(10, 8, 2, 2); g.fillStyle = '#fff'; g.fillRect(4, 8, 1, 1); g.fillRect(10, 8, 1, 1); g.fillStyle = '#8a5a4a'; g.fillRect(7, 11, 2, 1); g.fillStyle = '#e69aa0'; g.fillRect(3, 12, 2, 1); g.fillRect(11, 12, 2, 1); }),
    leg: mobTex((g, w, h) => noise(g, w, h, [90, 70, 58], .1)),
    horn: mobTex((g, w, h) => noise(g, w, h, [200, 180, 120], .1)),
    shade: mobTex((g, w, h) => { noise(g, w, h, [34, 26, 48], .25); g.fillStyle = 'rgba(160,80,255,.5)'; for (let i = 0; i < 5; i++) { let x = r() * w | 0, y = 0; for (let k = 0; k < h; k++) { g.fillRect(x, y, 1, 1); y++; if (r() < .3) x += r() < .5 ? 1 : -1; } } }),
    shadeFace: mobTex((g, w, h) => { noise(g, w, h, [28, 22, 40], .2); g.fillStyle = '#0a0810'; g.fillRect(3, 6, 4, 3); g.fillRect(9, 6, 4, 3); g.fillRect(4, 11, 8, 2); g.fillStyle = '#e8e2ff'; for (let i = 0; i < 4; i++) g.fillRect(4 + i * 2, 11, 1, 1); })
  };
}
function boxPart(w, h, d, mats, px, py, pz) { const m = new T.Mesh(new T.BoxGeometry(w, h, d), mats); const gr = new T.Group(); m.position.set(0, -h / 2, 0); gr.add(m); gr.position.set(px, py, pz); gr.userData.m = m; return gr; }
function makeMob(type) {
  const root = new T.Group(), parts = {}, mats = [];
  const M = (map, col) => { const m = new T.MeshBasicMaterial({ map, color: col || 0xffffff }); mats.push(m); return m; };
  if (type === 'fluff') {
    const tint = [0xffffff, 0xf3d9c2, 0xd8c4b4, 0xffe4ec][Math.random() * 4 | 0];
    const wool = M(MT.wool, tint), leg = M(MT.leg), face = M(MT.face, tint), horn = M(MT.horn);
    parts.body = boxPart(.9, .7, 1.15, wool, 0, 1.05, 0); root.add(parts.body);
    parts.head = boxPart(.55, .52, .5, [wool, wool, wool, wool, face, wool], 0, 1.25, .62); parts.head.userData.m.position.set(0, -.2, .18); root.add(parts.head);
    for (const k of [-1, 1]) { const hn = new T.Mesh(new T.BoxGeometry(.12, .12, .22), horn); hn.position.set(k * .3, .02, .1); hn.rotation.x = .5; parts.head.add(hn); }
    parts.legs = [];
    for (const [x, z] of [[-.28, .38], [.28, .38], [-.28, -.38], [.28, -.38]]) { const l = boxPart(.2, .42, .2, leg, x, .42, z); root.add(l); parts.legs.push(l); }
    parts.tuft = boxPart(.3, .2, .3, wool, 0, 1.55, .5); root.add(parts.tuft);
    return { type, root, parts, mats, w: .45, h: 1.3, hp: 8, max: 8, speed: 1.6 };
  }
  const sk = M(MT.shade), fc = M(MT.shadeFace);
  parts.body = boxPart(.62, .8, .36, sk, 0, 1.55, 0); root.add(parts.body);
  parts.head = boxPart(.56, .56, .56, [sk, sk, sk, sk, fc, sk], 0, 2.05, 0); parts.head.userData.m.position.y = -.28 + .28; root.add(parts.head);
  parts.legs = []; for (const x of [-.17, .17]) { const l = boxPart(.24, .78, .24, sk, x, .78, 0); root.add(l); parts.legs.push(l); }
  parts.arms = []; for (const x of [-.43, .43]) { const a = boxPart(.2, .95, .2, sk, x, 1.5, 0); root.add(a); parts.arms.push(a); }
  // светящиеся глаза: отдельный материал без освещения, сложением
  const em = new T.MeshBasicMaterial({ color: 0xc05cff, transparent: true, blending: T.AdditiveBlending, depthWrite: false });
  for (const x of [-.14, .14]) { const e = new T.Mesh(new T.PlaneGeometry(.13, .07), em); e.position.set(x, .06, .285); parts.head.add(e); }
  parts.eyes = em;
  return { type, root, parts, mats, w: .32, h: 1.95, hp: 20, max: 20, speed: 3.1 };
}
function spawnMob(type, x, y, z) {
  const m = Object.assign(makeMob(type), { x, y, z, vx: 0, vy: 0, vz: 0, yaw: Math.random() * TAU, onG: false, t: Math.random() * 10, walk: 0, goal: null, goalT: 0, hurt: 0, flee: 0, cd: 0, burn: 0, anim: 0, hop: 0, dead: 0 });
  R.scene.add(m.root); MOBS.push(m); return m;
}
function killMob(m, i) {
  R.scene.remove(m.root); m.mats.forEach(x => x.dispose()); if (m.parts.eyes) m.parts.eyes.dispose(); MOBS.splice(i, 1);
}
function hitMob(m, dmg, kx, kz) {
  m.hp -= dmg; m.hurt = .35; m.vx += kx * 6; m.vz += kz * 6; m.vy = Math.max(m.vy, 4.5); m.flee = 5;
  for (let i = 0; i < 6; i++) part({ x: m.x, y: m.y + m.h * .6, z: m.z, vx: (Math.random() - .5) * 3, vy: Math.random() * 3, vz: (Math.random() - .5) * 3, life: .5, r: m.type === 'fluff' ? 1 : .7, g: m.type === 'fluff' ? 1 : .3, b: m.type === 'fluff' ? 1 : 1, sz: .08, soft: 1, grav: 9, glow: m.type !== 'fluff' ? 1 : 0 });
}
function mobDie(m) {
  for (let i = 0; i < 22; i++) part({ x: m.x + (Math.random() - .5) * .6, y: m.y + Math.random() * m.h, z: m.z + (Math.random() - .5) * .6, vx: (Math.random() - .5) * 2, vy: Math.random() * 2, vz: (Math.random() - .5) * 2, life: 1 + Math.random(), r: m.type === 'fluff' ? .95 : .25, g: m.type === 'fluff' ? .95 : .15, b: m.type === 'fluff' ? .9 : .4, a: .8, sz: .16, soft: 1, grow: 1.5 });
  if (m.type === 'fluff') { dropItem(71, 1 + (Math.random() * 2 | 0), m.x, m.y + .6, m.z); if (Math.random() < .7) dropItem(28, 1 + (Math.random() * 2 | 0), m.x, m.y + .6, m.z); }
  else if (Math.random() < .5) dropItem(65, 1, m.x, m.y + .6, m.z);
}
let spawnT = 0;
function stepMobs(dt, actor) {
  const night = nightK(), lo = E.lo, A = E.A || {};
  spawnT -= dt;
  if (spawnT <= 0) {
    spawnT = 1.5;
    const nf = MOBS.filter(m => m.type === 'fluff').length, ns = MOBS.filter(m => m.type === 'shade').length;
    const tryCol = (rmin, rmax) => { const a = Math.random() * TAU, d = rmin + Math.random() * (rmax - rmin), x = Math.floor(actor.x + Math.cos(a) * d), z = Math.floor(actor.z + Math.sin(a) * d); if (x < 2 || z < 2 || x >= WX - 2 || z >= WX - 2) return null; let y = WY - 2; while (y > 1 && !SOLID[getB(x, y, z)]) y--; return [x, y, z]; };
    if (nf < (lo ? 5 : 9)) { const c = tryCol(14, 40); if (c && getB(c[0], c[1], c[2]) === 1 && !getB(c[0], c[1] + 1, c[2]) && !getB(c[0], c[1] + 2, c[2])) spawnMob('fluff', c[0] + .5, c[1] + 1, c[2] + .5); }
    if (ns < (lo ? 3 : 6)) {
      let c = null;
      if (night > .6) { c = tryCol(16, 30); if (c && (!SOLID[getB(c[0], c[1], c[2])] || getB(c[0], c[1] + 1, c[2]) || getB(c[0], c[1] + 2, c[2]) || getBl(c[0], c[1] + 1, c[2]) > 6)) c = null; }
      if (!c && Math.random() < .5) { // тёмные пещеры — в любое время
        const x = Math.floor(actor.x + (Math.random() - .5) * 40), z = Math.floor(actor.z + (Math.random() - .5) * 40), y = Math.floor(actor.y + (Math.random() - .5) * 16);
        if (inW(x, y, z) && y > 2 && SOLID[getB(x, y - 1, z)] && !getB(x, y, z) && !getB(x, y + 1, z) && getSky(x, y, z) < 4 && getBl(x, y, z) < 5 && Math.hypot(x - actor.x, y - actor.y, z - actor.z) > 12) c = [x, y - 1, z];
      }
      if (c) spawnMob('shade', c[0] + .5, c[1] + 1, c[2] + .5);
    }
  }
  for (let i = MOBS.length - 1; i >= 0; i--) {
    const m = MOBS[i]; m.t += dt; m.hurt = Math.max(0, m.hurt - dt); m.flee = Math.max(0, m.flee - dt); m.cd = Math.max(0, m.cd - dt);
    const dx = actor.x - m.x, dz = actor.z - m.z, dist = Math.hypot(dx, dz), dy = actor.y - m.y;
    if (m.hp <= 0) { mobDie(m); killMob(m, i); continue; }
    if (dist > 60 || m.y < -5) { killMob(m, i); continue; }
    let want = 0, wy = m.yaw;
    if (m.type === 'fluff') {
      if (m.flee > 0) { wy = Math.atan2(-dx, -dz); want = 3.4; }
      else { m.goalT -= dt; if (m.goalT <= 0) { m.goalT = 2 + Math.random() * 4; m.goal = Math.random() < .55 ? m.yaw + (Math.random() - .5) * 2.5 : null; } if (m.goal !== null) { wy = m.goal; want = m.speed; } }
      // в долю музыки мохначи подпрыгивают
      if (A.playing && m.onG && E.RB && E.RB.ph < .08 && m.hop <= 0 && Math.random() < .35) { m.vy = 4.2; m.hop = .4; }
    } else {
      const sunHit = dayK() > .6 && getSky(Math.floor(m.x), Math.floor(m.y + 1.6), Math.floor(m.z)) >= 12;
      if (sunHit) { m.burn += dt; m.hp -= dt * 4; if (Math.random() < dt * 20) part({ x: m.x + (Math.random() - .5) * .5, y: m.y + Math.random() * m.h, z: m.z + (Math.random() - .5) * .5, vy: 1.4, life: 1.2, r: .15, g: .1, b: .2, a: .6, sz: .18, soft: 1, grow: 2 }); }
      const chase = dist < 18 && Math.abs(dy) < 8 && !actor.dead;
      if (chase) { wy = Math.atan2(dx, dz); want = m.speed * (actor.demo ? .55 : 1); if (dist < 1.25 && Math.abs(dy) < 2 && m.cd <= 0) { m.cd = 1.1; m.swing = .3; hurtActor(actor, 3, dx / (dist || 1), dz / (dist || 1)); } }
      else { m.goalT -= dt; if (m.goalT <= 0) { m.goalT = 3 + Math.random() * 3; m.goal = Math.random() < .6 ? m.yaw + (Math.random() - .5) * 3 : null; } if (m.goal !== null) { wy = m.goal; want = 1.2; } }
      if (Math.random() < dt * 2) part({ x: m.x + (Math.random() - .5) * .4, y: m.y + Math.random() * m.h, z: m.z + (Math.random() - .5) * .4, vy: .5, life: 1.3, r: .35, g: .1, b: .6, a: .5, sz: .1, soft: 1, glow: 1, grow: 1 });
    }
    m.hop = Math.max(0, m.hop - dt);
    m.yaw += Math.atan2(Math.sin(wy - m.yaw), Math.cos(wy - m.yaw)) * Math.min(1, dt * 5);
    const tvx = Math.sin(m.yaw) * want, tvz = Math.cos(m.yaw) * want, acc = m.onG ? 10 : 2;
    m.vx += (tvx - m.vx) * Math.min(1, dt * acc); m.vz += (tvz - m.vz) * Math.min(1, dt * acc);
    const wet = liquidAt(m.x, m.y + .4, m.z);
    m.vy -= (wet ? 6 : 24) * dt; if (wet) { m.vy = Math.max(m.vy, -2); if (liquidAt(m.x, m.y + .9, m.z)) m.vy += 14 * dt; if (wet === 2) m.hp -= dt * 6; }
    const blocked = moveBody(m, m.w, m.h, dt);
    if (blocked && m.onG && want > 0) m.vy = 7.6;
    const sp = Math.hypot(m.vx, m.vz); m.anim += sp * dt * 4;
    // поза
    const sw = Math.sin(m.anim) * Math.min(1, sp / 1.5) * .7;
    m.root.position.set(m.x, m.y, m.z); m.root.rotation.y = m.yaw;
    if (m.parts.legs) m.parts.legs.forEach((l, k) => { l.rotation.x = (k % 2 ? -sw : sw) * (m.type === 'fluff' && k > 1 ? -1 : 1); });
    if (m.parts.arms) m.parts.arms.forEach((a, k) => { a.rotation.x = (m.swing > 0 ? -1.6 : -.9 + (k ? sw : -sw) * .4) ; });
    if (m.swing) m.swing = Math.max(0, m.swing - dt);
    if (m.type === 'fluff') { const graze = m.goal === null && m.flee <= 0 && Math.sin(m.t * .7) > .3; m.parts.head.rotation.x = lerp(m.parts.head.rotation.x, graze ? .7 : Math.sin(m.t * 1.3) * .08, dt * 4); }
    else { m.parts.head.rotation.y = Math.sin(m.t * .9) * .25; m.parts.eyes.color.setRGB(.75 + (A.beatEnv || 0) * .25, .36, 1); }
    const k = bright(m.x, m.y + 1, m.z), hurt = m.hurt > 0, burn = m.type === 'shade' && m.burn > 0 && dayK() > .6;
    for (const mt of m.mats) mt.color.setRGB(hurt ? 1 : k * (burn ? 1.4 : 1), hurt ? k * .35 : k * (burn ? .7 : 1), hurt ? k * .35 : k * (burn ? .5 : 1));
  }
}
function hurtActor(a, dmg, kx, kz) {
  if (a.demo) { P.vx += kx * 5; P.vz += kz * 5; P.vy = 4; return; }
  if (G.dead || !G.play) return;
  G.hp -= dmg; G.flash = 1; P.vx += kx * 7; P.vz += kz * 7; P.vy = Math.max(P.vy, 4.5); snd('hit');
  if (G.hp <= 0) die();
}
function die() { G.hp = 0; G.dead = true; G.ui = null; G.mine = null; G.msgT = 0; if (document.pointerLockElement) document.exitPointerLock(); }
/* ---------- игрок ---------- */
function stepPlayer(dt, ctl) {
  if (G.fly) { P.vx = P.vy = P.vz = 0; return; }
  // ctl: {f, s, jump, sprint} — от клавиш или от демо-бота
  const wet = liquidAt(P.x, P.y + .4, P.z), headW = liquidAt(P.x, P.y + EYE, P.z) === 1; P.inW = wet; P.headW = headW;
  const sp = (ctl.sprint ? 5.7 : 4.3) * (wet === 1 ? .55 : 1);
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
  let wx = fx * ctl.f + rx * ctl.s, wz = fz * ctl.f + rz * ctl.s; const wl = Math.hypot(wx, wz); if (wl > 1) { wx /= wl; wz /= wl; }
  const acc = P.onG ? 14 : wet ? 4 : 2.2;
  P.vx += (wx * sp - P.vx) * Math.min(1, dt * acc); P.vz += (wz * sp - P.vz) * Math.min(1, dt * acc);
  if (wet) { P.vy -= 9 * dt; P.vy *= Math.pow(.35, dt); if (ctl.jump) P.vy = Math.min(P.vy + 22 * dt, 3.2); if (wet === 2) { P.lavaT += dt; } }
  else { P.vy -= 27 * dt; if (ctl.jump && P.onG) { P.vy = 8.6; G.exh += .05; } }
  // автопрыжок на ступеньку в один блок (как в ранних мобильных версиях жанра)
  if (P.onG && !wet && wl > .3) {
    const ax = P.x + wx * .55, az = P.z + wz * .55, fy = Math.floor(P.y + .01);
    if (solidAt(Math.floor(ax), fy, Math.floor(az)) && !solidAt(Math.floor(ax), fy + 1, Math.floor(az)) && !solidAt(Math.floor(ax), fy + 2, Math.floor(az)) && !solidAt(Math.floor(P.x), fy + 2, Math.floor(P.z))) P.vy = 7.4;
  }
  P.vy = Math.max(P.vy, -40);
  const wasG = P.onG, y0 = P.y, wasW = P.wasW; P.wasW = !!wet;
  if (wet === 1 && !wasW && P.vy < -4) for (let k = 0; k < 24; k++) { const a = Math.random() * TAU; part({ x: P.x + Math.cos(a) * .4, y: Math.floor(P.y + .4) + .9, z: P.z + Math.sin(a) * .4, vx: Math.cos(a) * 2, vy: 3 + Math.random() * 3, vz: Math.sin(a) * 2, life: .8, r: .75, g: .88, b: 1, a: .8, sz: .08, soft: 1, grav: 14 }); }
  moveBody(P, PW, PH, dt);
  // край мира — невидимая стена
  P.x = clamp(P.x, PW + .01, WX - PW - .01); P.z = clamp(P.z, PW + .01, WX - PW - .01);
  if (!P.onG && !wet) P.fallY = Math.max(P.fallY, P.y); else if (wet) P.fallY = P.y;
  if (P.onG && !wasG) { const d = P.fallY - P.y; if (d > 3.4 && !ctl.demo) { hurtActor(P, Math.floor(d - 3), 0, 0); burst(P.x, P.y + .1, P.z, BL[getB(Math.floor(P.x), Math.floor(P.y - .5), Math.floor(P.z))] ? BL[getB(Math.floor(P.x), Math.floor(P.y - .5), Math.floor(P.z))].tex[0] || 2 : 2, 10); } P.fallY = P.y; }
  if (P.onG) P.fallY = P.y;
  const moved = Math.hypot(P.vx, P.vz) * dt; P.walkT += moved; G.exh += moved * (ctl.sprint ? .1 : .01);
  if (P.onG && moved > 0 && Math.floor(P.walkT / 1.6) !== P.step) { P.step = Math.floor(P.walkT / 1.6); const b = getB(Math.floor(P.x), Math.floor(P.y - .5), Math.floor(P.z)); if (BL[b] && b) for (let i = 0; i < 2; i++) part({ x: P.x + (Math.random() - .5) * .4, y: P.y + .05, z: P.z + (Math.random() - .5) * .4, vx: (Math.random() - .5), vy: 1.2, vz: (Math.random() - .5), life: .35, r: .8, g: .8, b: .8, sz: .06, tl: [(BL[b].tex[0] % AC) / AC + (Math.random() * 12 | 0) / 256, 1 - ((BL[b].tex[0] / AC) | 0) / AR - (Math.random() * 12 | 0) / 128], grav: 12 }); }
}
function survival(dt) {
  if (P.lavaT > 0) { if (G.hp > 0) { G.hp -= dt * 4; G.flash = Math.max(G.flash, .6); if (Math.random() < dt * 20) part({ x: P.x, y: P.y + 1, z: P.z, vy: 2, life: .6, r: 1, g: .5, b: .1, sz: .1, glow: 1, soft: 1 }); if (G.hp <= 0) die(); } P.lavaT = 0; }
  if (P.headW) { G.air -= dt; if (G.air < 0) { G.air += 1; G.hp -= 2; G.flash = .7; if (G.hp <= 0) die(); } } else G.air = Math.min(10, G.air + dt * 4);
  while (G.exh >= 4) { G.exh -= 4; G.food = Math.max(0, G.food - 1); }
  G.exh += dt * .006;
  if (G.food >= 17 && G.hp < 20) { G.regen += dt; if (G.regen > 3) { G.regen = 0; G.hp = Math.min(20, G.hp + 1); G.exh += 1.5; } }
  if (G.food <= 0) { G.starve += dt; if (G.starve > 4) { G.starve = 0; if (G.hp > 2) { G.hp -= 1; G.flash = .5; } } }
}
// действия: ломать (держать), ставить/есть/открыть верстак
function actions(dt, ctl) {
  G.useCD = Math.max(0, G.useCD - dt); G.swing = Math.max(0, G.swing - dt * 3.2);
  const hit = ray(5), mob = rayMob(3.6);
  R.sel.visible = !ctl.demo && !!hit && !(mob && mob.t < hit.t); if (hit) R.sel.position.set(hit.x + .5, hit.y + .5, hit.z + .5);
  if (hit && BL[hit.id] && (BL[hit.id].plant || BL[hit.id].shape)) { R.sel.scale.set(.6, .8, .6); R.sel.position.y -= .1; } else R.sel.scale.set(1, 1, 1);
  if (ctl.attack) {
    if (mob && (!hit || mob.t < hit.t)) {
      if (G.useCD <= 0) { const t = heldTool(), d = dir(); hitMob(mob.m, t ? t.dmg : 1, d[0], d[2]); G.useCD = .45; G.swing = 1; if (t) wearTool(); G.exh += .1; if (beat() === 2) { mob.m.hp -= 2; pop(tr('В долю! Урон ×2'), '#ffd23f'); } }
      G.mine = null;
    } else if (hit) {
      const m = G.mine;
      if (!m || m.x !== hit.x || m.y !== hit.y || m.z !== hit.z) G.mine = { x: hit.x, y: hit.y, z: hit.z, p: 0, need: mineTime(hit.id), pt: 0 };
      const g = G.mine; if (g.need === Infinity) { if (!ctl.demo) say(tr('Это не сломать'), 1); }
      else {
        g.p += dt / g.need; g.pt -= dt; if (G.swing < .3) G.swing = 1;
        if (g.pt <= 0) { g.pt = .18; burst(hit.x + .5 + hit.n[0] * .52, hit.y + .5 + hit.n[1] * .52, hit.z + .5 + hit.n[2] * .52, BL[hit.id].tex[1], 2); }
        if (g.p >= 1) { breakBlock(hit.x, hit.y, hit.z, ctl.demo); G.mine = null; snd('click'); }
      }
    } else G.mine = null;
  } else G.mine = null;
  R.crack.visible = !!G.mine && G.mine.need !== Infinity && G.mine.p > .02;
  if (R.crack.visible) { R.crack.position.set(G.mine.x + .5, G.mine.y + .5, G.mine.z + .5); const st = Math.min(7, Math.floor(G.mine.p * 8)); if (R.crack.userData.st !== st) { setCrackUV(st); R.crack.userData.st = st; } }
  if (ctl.use && G.useCD <= 0) {
    G.useCD = .22;
    const s = ctl.demo ? { id: ctl.useId, n: 1 } : held();
    if (hit && (hit.id === 17 || hit.id === 18) && !ctl.demo) { openUI(hit.id === 17 ? 'bench' : 'furnace'); return; }
    if (hit && hit.id === 35 && !ctl.demo) { W.spawn = [hit.x + .5, hit.y + 1, hit.z + .5]; G.bedSet = 1; G.dirty = true; if (nightK() > .5) { G.sleep = 1; say(tr('Спокойной ночи…'), 2); } else say(tr('Точка возрождения — у кровати. Спать можно ночью'), 2.5); return; }
    if (hit && hit.id === 27 && !ctl.demo) { setBlock(hit.x, hit.y, hit.z, 20); dropItem(70, 2 + (Math.random() * 2 | 0), hit.x + .5, hit.y + .6, hit.z + .5); G.swing = 1; return; }
    if (s && IT[s.id] && IT[s.id].food) { if (G.food < 20) { G.food = Math.min(20, G.food + IT[s.id].food); takeInv(s.id, 1); G.swing = 1; burst(P.x + dir()[0] * .5, P.y + EYE - .3, P.z + dir()[2] * .5, IT[s.id].tile, 8); pop(tr('Ням!'), '#9cff8a'); } else say(tr('Ты сыт'), 1.2); return; }
    if (s && isBlock(s.id) && hit) {
      const x = hit.x + hit.n[0], y = hit.y + hit.n[1], z = hit.z + hit.n[2], cur = getB(x, y, z), b = BL[s.id];
      if (!inW(x, y, z) || (cur && cur !== 6 && !(BL[cur].plant && cur !== s.id))) return;
      if (b.solid && (boxHitE(P, PW, PH, x, y, z) || MOBS.some(m => boxHitE(m, m.w, m.h, x, y, z)))) return;
      if (b.plant && ![1, 2].includes(getB(x, y - 1, z)) && s.id !== 26) return;
      if (b.plant && s.id === 26 && !SOLID[getB(x, y - 1, z)]) return;
      setBlock(x, y, z, s.id, ctl.demo); if (!ctl.demo) takeInv(s.id, 1); G.swing = 1; snd('click');
      const k = bright(x + .5, y + 1.2, z + .5); for (let q = 0; q < 8; q++) part({ x: x + .5 + (Math.random() - .5), y: y + .05, z: z + .5 + (Math.random() - .5), vx: (Math.random() - .5) * 1.5, vy: .4, vz: (Math.random() - .5) * 1.5, life: .6, r: k * .9, g: k * .9, b: k * .9, a: .5, sz: .14, soft: 1, grow: 1.2 });
      if (s.id === 17) G.tips.bench = 1;
    }
  }
}
function boxHitE(e, w, h, x, y, z) { return e.x + w > x && e.x - w < x + 1 && e.y + h > y && e.y < y + 1 && e.z + w > z && e.z - w < z + 1; }
function openUI(st) { G.ui = 'inv'; G.uiSt = st || ''; G.uiScroll = 0; G.mine = null; if (document.pointerLockElement) document.exitPointerLock(); }
function closeUI() { G.ui = null; G.uiSt = ''; lockMouse(); }
// саженцы растут в деревья
function stepSaplings(dt) {
  for (const [i, t] of G.sap) {
    const nt = t - dt; if (nt > 0) { G.sap.set(i, nt); continue; }
    G.sap.delete(i); const x = i % WX, z = ((i / WX) | 0) % WX, y = (i / SY) | 0;
    if (W.blk[i] !== 32) continue;
    let room = true; for (let k = 1; k < 7; k++) if (SOLID[getB(x, y + k, z)]) room = false;
    if (!room) { G.sap.set(i, 30); continue; }
    const kind = y > SEA + 11 ? 1 : 0, th = kind ? 6 : 5;
    setBlock(x, y, z, kind ? 33 : 7);
    for (let dy = 1; dy < th; dy++) setBlock(x, y + dy, z, kind ? 33 : 7);
    const L = kind ? 31 : 8;
    for (let dy = th - 2; dy <= th + 1; dy++) { const r = dy >= th ? 1 : 2; for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) { if (Math.abs(dx) === r && Math.abs(dz) === r) continue; if (!getB(x + dx, y + dy, z + dz)) setBlock(x + dx, y + dy, z + dz, L); } }
    for (let k = 0; k < 20; k++) part({ x: x + .5, y: y + 2 + Math.random() * 3, z: z + .5, vx: (Math.random() - .5) * 4, vy: Math.random() * 2, vz: (Math.random() - .5) * 4, life: 1.2, r: .6, g: 1, b: .4, sz: .08, glow: 1, soft: 1 });
    if (G.play) pop(tr('Саженец вырос!'), '#9cff8a');
  }
}

/* ---------- демо: бот гуляет, рубит, копает, ставит факелы; его правки потом откатываются ---------- */
const BOT = { st: 'walk', goal: null, t: 0, look: 0, lookP: 0, target: null, stuck: 0, lx: 0, lz: 0, demo: true };
function revertDemo() {
  if (!G.demoEd.length) return;
  const touched = new Set();
  for (let k = G.demoEd.length - 1; k >= 0; k--) { const [i, old] = G.demoEd[k]; W.blk[i] = old; touched.add(((i % WX) >> 4) + ',' + ((((i / WX) | 0) % WX) >> 4)); }
  G.demoEd = []; lightAll(); for (const s of SEC) if (s) s.dirty = true;
}
function botFind(ids, r) {
  const px = Math.floor(P.x), py = Math.floor(P.y), pz = Math.floor(P.z); let best = null, bd = 1e9;
  for (let y = py - 1; y <= py + 3; y++) for (let z = pz - r; z <= pz + r; z++) for (let x = px - r; x <= px + r; x++) { const b = getB(x, y, z); if (ids.includes(b)) { const d = Math.hypot(x + .5 - P.x, y + .5 - P.y - EYE, z + .5 - P.z); if (d < bd) { bd = d; best = [x, y, z]; } } }
  return best;
}
function stepBot(dt) {
  BOT.t -= dt; const ctl = { f: 0, s: 0, jump: false, sprint: false, attack: false, use: false, demo: true };
  const lookAt = (x, y, z, k) => { const dx = x - P.x, dy = y - (P.y + EYE), dz = z - P.z; const yaw = Math.atan2(-dx, -dz), pit = Math.atan2(dy, Math.hypot(dx, dz)); P.yaw += Math.atan2(Math.sin(yaw - P.yaw), Math.cos(yaw - P.yaw)) * Math.min(1, dt * k); P.pitch += (pit - P.pitch) * Math.min(1, dt * k); };
  const shade = MOBS.find(m => m.type === 'shade' && Math.hypot(m.x - P.x, m.z - P.z) < 4);
  if (shade && BOT.st !== 'fight') { BOT.st = 'fight'; BOT.t = 6; }
  if (BOT.st === 'fight') { if (!shade || BOT.t < 0) { BOT.st = 'walk'; BOT.goal = null; } else { lookAt(shade.x, shade.y + 1.4, shade.z, 6); ctl.f = Math.hypot(shade.x - P.x, shade.z - P.z) > 2 ? 1 : 0; ctl.attack = true; } }
  else if (BOT.st === 'walk') {
    if (!BOT.goal || BOT.t < 0) { for (let k = 0; k < 20; k++) { const a = Math.random() * TAU, d = 8 + Math.random() * 18, x = Math.floor(P.x + Math.cos(a) * d), z = Math.floor(P.z + Math.sin(a) * d); if (x < 6 || z < 6 || x > WX - 7 || z > WX - 7) continue; const h = W.hmap[z * WX + x]; if (h > SEA) { BOT.goal = [x + .5, z + .5]; break; } } BOT.t = 14; }
    if (BOT.goal) { const dx = BOT.goal[0] - P.x, dz = BOT.goal[1] - P.z; const yaw = Math.atan2(-dx, -dz); P.yaw += Math.atan2(Math.sin(yaw - P.yaw), Math.cos(yaw - P.yaw)) * Math.min(1, dt * 1.6); P.pitch += (Math.sin(G.logoT * .3) * .15 - .08 - P.pitch) * Math.min(1, dt); ctl.f = 1;
      if (Math.hypot(dx, dz) < 1.5) { BOT.goal = null; BOT.st = 'look'; BOT.t = 2 + Math.random() * 2; BOT.look = P.yaw + (Math.random() - .5) * 2.5; } }
    const mv = Math.hypot(P.x - BOT.lx, P.z - BOT.lz); BOT.lx = P.x; BOT.lz = P.z; BOT.stuck = mv < dt * .5 ? BOT.stuck + dt : 0;
    if (BOT.stuck > .3 && P.onG) ctl.jump = true; if (BOT.stuck > 2.5) { BOT.goal = null; BOT.stuck = 0; }
    if (P.inW) ctl.jump = true;
  } else if (BOT.st === 'look') {
    P.yaw += Math.atan2(Math.sin(BOT.look - P.yaw), Math.cos(BOT.look - P.yaw)) * Math.min(1, dt * 1.5); P.pitch += (.05 - P.pitch) * dt;
    if (BOT.t < 0) {
      const r = Math.random(), night = nightK() > .5;
      const tgt = night && r < .5 ? null : botFind(r < .5 ? [7, 33, 8, 31] : r < .8 ? [20, 21, 22, 27, 3, 10, 11] : [2, 1, 5], 4);
      if (night && r < .5) { BOT.st = 'torch'; BOT.t = 1.2; }
      else if (tgt && G.demoEd.length < 60) { BOT.st = 'mine'; BOT.target = tgt; BOT.t = 7; } else { BOT.st = Math.random() < .3 ? 'build' : 'walk'; BOT.t = 4; BOT.n = 0; }
    }
  } else if (BOT.st === 'mine') {
    const [x, y, z] = BOT.target; lookAt(x + .5, y + .5, z + .5, 5);
    const d = Math.hypot(x + .5 - P.x, z + .5 - P.z); if (d > 3.2) ctl.f = 1;
    if (!getB(x, y, z) || BOT.t < 0) { const nx = [7, 33].includes(getB(x, y + 1, z)) ? [x, y + 1, z] : null; if (nx && BOT.t > 0) BOT.target = nx; else { BOT.st = 'walk'; BOT.goal = null; BOT.t = 0; } }
    else { const h = ray(5); ctl.attack = !!(h && h.x === x && h.y === y && h.z === z); if (!ctl.attack && d < 3) { ctl.f = .4; if (P.onG && BOT.t < 5) ctl.jump = true; } }
  } else if (BOT.st === 'torch' || BOT.st === 'build') {
    P.pitch += (-.75 - P.pitch) * Math.min(1, dt * 3);
    if (BOT.t < .6 && !BOT.done) { ctl.use = true; ctl.useId = BOT.st === 'torch' ? 16 : [9, 4, 15, 30][Math.random() * 4 | 0]; BOT.done = BOT.st === 'torch' ? 1 : 0; }
    if (BOT.t < 0) { BOT.done = 0; BOT.st = 'walk'; BOT.goal = null; }
  }
  return ctl;
}

/* ---------- окружение: время, небо, туман, дождь, музыка ---------- */
const C3 = (r, g, b) => [r, g, b];
const mixC = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
function env(dt) {
  const A = E.A || {}, a = sunA(), sy = Math.sin(a), sx = Math.cos(a), day = sstep(-.12, .2, sy), set = Math.exp(-Math.pow(sy / .18, 2));
  const rain = G.rain;
  let top = mixC(C3(.012, .016, .055), C3(.32, .56, .96), day), hor = mixC(C3(.03, .045, .11), C3(.68, .83, 1), day);
  hor = mixC(hor, C3(1, .5, .28), set * .85); top = mixC(top, C3(.42, .36, .62), set * .4);
  top = mixC(top, mixC(C3(.05, .05, .07), C3(.45, .48, .55), day), rain * .7); hor = mixC(hor, mixC(C3(.06, .06, .08), C3(.55, .58, .64), day), rain * .7);
  R.skyU.top.value.setRGB(...top); R.skyU.hor.value.setRGB(...hor);
  const sun = new T.Vector3(sx, sy, .28).normalize(); R.skyU.sun.value.copy(sun); R.skyU.sunCol.value.setRGB(1, .65 + day * .25, .35 + day * .4).multiplyScalar((1 - rain * .8) * sstep(-.25, .05, sy)); R.skyU.glow.value = (A.beatEnv || 0) * .35;
  U.uSun.value.copy(sun); U.uSunCol.value.setRGB(1, .8 + day * .15, .6 + day * .3);
  const dk = dayK(); U.uDay.value = dk; U.uSkyCol.value.setRGB(...mixC(C3(.5, .62, 1.15), mixC(C3(1, .97, .9), C3(1, .72, .52), set), sstep(.1, .4, dk)));
  U.uFog.value.setRGB(...hor);
  const lo = E.lo, under = P.headW && !G.drone; U.uFogN.value = under ? 2 : G.drone ? 80 : (lo ? 34 : 44) - rain * 14; U.uFogF.value = under ? 14 : G.drone ? 170 : (lo ? 64 : 92) - rain * 30;
  U.uUnder.value = under ? 1 : 0;
  const time = (U.uTime.value += dt); stepBirds(time);
  U.uWind.value = (1 + rain * 1.2) * (.55 + (A.level || 0) * 1.6);
  U.uFlick.value = .88 + Math.sin(time * 11) * .03 + Math.sin(time * 23.7) * .03 + (A.kick || 0) * .18;
  U.uPulse.value = A.beatEnv || 0; U.uSpark.value = Math.min(1, (A.hat || 0) * 1.5);
  // солнце, луна, звёзды, сияние, облака
  const cp = R.cam.position;
  R.sky.position.copy(cp); R.stars.position.copy(cp); R.aurora.position.copy(cp);
  R.sun.position.copy(cp).addScaledVector(sun, 250); R.sun.lookAt(cp); R.sunHalo.position.copy(cp).addScaledVector(sun, 251); R.sunHalo.lookAt(cp);
  R.sun.visible = R.sunHalo.visible = sy > -.2; R.sunHalo.material.opacity = (.18 + (A.beatEnv || 0) * .15) * (1 - rain);
  R.moon.position.copy(cp).addScaledVector(sun, -250); R.moon.lookAt(cp); R.moon.visible = sy < .2;
  const nk = nightK(); R.starU.a.value = nk * (1 - rain); R.starU.t.value = time; R.starU.hat.value = A.hat || 0; R.stars.rotation.y = G.t * TAU * .25; R.stars.visible = nk > .02;
  R.aurU.t.value = time; R.aurU.a.value = nk * (1 - rain) * (.35 + Math.min(1, (A.level || 0) * 1.4)); R.aurU.b0.value = A.bass || 0; R.aurU.b1.value = A.mid || 0; R.aurU.b2.value = A.treb || 0; R.aurora.visible = R.aurU.a.value > .02;
  R.clouds.position.x = WX / 2 + ((time * 1.2) % R.cloudSpan) - R.cloudSpan / 2 - 6; R.clouds.position.z = WX / 2;
  const cl = Math.max(.12, dk) * (1 - rain * .3); R.cloudMat.color.setRGB(...mixC(C3(cl, cl, cl * 1.1), C3(1, .75, .62), set * .6 * day)); R.cloudMat.opacity = .8 + rain * .15;
  R.floor.material.color.setRGB(.3 * dk, .4 * dk, .5 * dk);
  // погода: изредка дождь
  G.rainT -= dt; if (G.rainT <= 0) { G.rainT = 90 + Math.random() * 200; G.rainOn = Math.random() < .28; }
  G.rain = clamp(G.rain + (G.rainOn ? dt : -dt) / 6, 0, 1);
  G.bolt = Math.max(0, (G.bolt || 0) - dt * 4);
  if (G.rain > .8 && (A.kick > .9 ? Math.random() < .03 : Math.random() < dt * .02)) { G.bolt = 1; boltAt(cp.x + (Math.random() - .5) * 140, cp.z + (Math.random() - .5) * 140); }
  if (G.bolt > 0) { const f = G.bolt; R.skyU.top.value.lerp(new T.Color(.85, .88, 1), f * .7); R.skyU.hor.value.lerp(new T.Color(.9, .92, 1), f * .6); U.uFog.value.lerp(new T.Color(.8, .84, 1), f * .5); U.uDay.value = Math.max(U.uDay.value, f); }
  if (R.boltM) { R.boltM.material.opacity = G.bolt; R.boltM.visible = G.bolt > .02; }
  const showRain = G.rain > .05 && getSky(Math.floor(cp.x), Math.floor(cp.y), Math.floor(cp.z)) > 12;
  R.rain.visible = showRain;
  if (showRain) { const ra = R.rain.geometry.attributes.position.array; R.rain.material.opacity = .45 * G.rain;
    R.rainD.forEach((d, i) => { d[1] -= d[3] * dt; if (d[1] < -6) { d[1] = 22 + Math.random() * 4; d[0] = Math.random() * 40 - 20; d[2] = Math.random() * 40 - 20; } const x = cp.x + d[0], y = cp.y + d[1], z = cp.z + d[2]; ra[i * 6] = x; ra[i * 6 + 1] = y; ra[i * 6 + 2] = z; ra[i * 6 + 3] = x + .05; ra[i * 6 + 4] = y + .5; ra[i * 6 + 5] = z; });
    R.rain.geometry.attributes.position.needsUpdate = true; }
}

function boltAt(x, z) {
  const pts = []; let px = x, pz = z; for (let y = WY + 40; y > 0; y -= 4) { pts.push(px, y, pz); px += (Math.random() - .5) * 5; pz += (Math.random() - .5) * 5; pts.push(px, y - 4, pz); }
  if (!R.boltM) { R.boltM = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0xeef2ff, transparent: true, blending: T.AdditiveBlending, depthWrite: false })); R.boltM.frustumCulled = false; R.scene.add(R.boltM); }
  R.boltM.geometry.dispose(); R.boltM.geometry = new T.BufferGeometry(); R.boltM.geometry.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
}
/* ---------- сетки секций: перестраиваем грязные, ближние первыми ---------- */
function updateSections(budget) {
  const px = P.x / CS, py = P.y / CS, pz = P.z / CS; let list = [];
  for (const s of SEC) if (s.dirty) list.push(s);
  if (!list.length) return 0;
  list.sort((a, b) => ((a.cx + .5 - px) ** 2 + (a.cy + .5 - py) ** 2 + (a.cz + .5 - pz) ** 2) - ((b.cx + .5 - px) ** 2 + (b.cy + .5 - py) ** 2 + (b.cz + .5 - pz) ** 2));
  const t0 = performance.now(); let n = 0;
  for (const s of list) {
    if (n && performance.now() - t0 > budget) break;
    meshSection(s.cx, s.cy, s.cz); s.dirty = false; n++;
    for (const [buf, key, mat, ro] of [[BS, 'mesh', R.mat, 0], [BW, 'water', R.wmat, 1]]) {
      if (!buf.n) { if (s[key]) { R.secGroup.remove(s[key]); s[key].geometry.dispose(); s[key] = null; } continue; }
      if (s[key]) { s[key].geometry.dispose(); s[key].geometry = buf.geo(); }
      else { s[key] = new T.Mesh(buf.geo(), mat); s[key].renderOrder = ro; s[key].matrixAutoUpdate = false; R.secGroup.add(s[key]); }
    }
  }
  return list.length - n;
}
/* ---------- ввод: свои слушатели (мышь с захватом, колесо, все клавиши) ---------- */
const fullCv = () => document.querySelector('.dk-full canvas');
function lockMouse() { const c = fullCv(); if (!c || document.pointerLockElement) return; try { const r = c.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
const inFull = e => !!(e.target && e.target.closest && e.target.closest('.dk-full')) && !e.target.closest('button') && !e.target.closest('.dk-gm');
window.addEventListener('keydown', e => {
  if (!G.play) return;
  const c = e.code; if (!K.has(c)) KP.add(c); K.add(c);
  if (/^Digit[1-9]$/.test(c)) { G.sel = +c.slice(5) - 1; G.selT = 1.6; }
  if (c === 'KeyE' && !G.dead) { e.preventDefault(); if (G.ui) closeUI(); else openUI(''); }
  if (c === 'KeyQ' && !G.ui) { const s = held(); if (s) { const d = dir(); dropItem(s.id, 1, P.x + d[0] * .6, P.y + EYE - .3, P.z + d[2] * .6, d[0] * 5, d[2] * 5); DROPS[DROPS.length - 1].t = -.8; takeInvSlot(G.sel, 1); } }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(c)) e.preventDefault();
}, true);
window.addEventListener('keyup', e => { K.delete(e.code); }, true);
window.addEventListener('blur', () => { K.clear(); });
document.addEventListener('mousemove', e => {
  if (!G.play) return;
  if (document.pointerLockElement && !G.ui) { mdx += e.movementX || 0; mdy += e.movementY || 0; return; }
  const c = fullCv(); if (!c) return; const r = c.getBoundingClientRect(); G.mouseX = (e.clientX - r.left) / r.width * c.width; G.mouseY = (e.clientY - r.top) / r.height * c.height;
});
document.addEventListener('pointerdown', e => {
  if (!G.play || !inFull(e)) return;
  const c = fullCv(); if (c) { const r = c.getBoundingClientRect(); G.mouseX = (e.clientX - r.left) / r.width * c.width; G.mouseY = (e.clientY - r.top) / r.height * c.height; }
  if (G.ui || G.dead) { G.clicks.push([G.mouseX, G.mouseY, e.button]); return; }
  if (!document.pointerLockElement) { lockMouse(); return; }
  const k = 'Mouse' + e.button; if (!K.has(k)) KP.add(k); K.add(k);
}, true);
document.addEventListener('pointerup', e => { K.delete('Mouse' + e.button); }, true);
document.addEventListener('wheel', e => { if (!G.play || !fullCv() || !inFull(e)) return; e.preventDefault(); if (G.ui) G.uiScroll = Math.max(0, G.uiScroll + Math.sign(e.deltaY)); else { G.sel = (G.sel + Math.sign(e.deltaY) + 9) % 9; G.selT = 1.6; } }, { passive: false, capture: true });
document.addEventListener('pointerlockchange', () => { G.locked = !!document.pointerLockElement; if (G.locked) K.clear(); });
function takeInvSlot(i, n) { const s = G.inv[i]; if (!s) return; s.n -= n; if (s.n <= 0) G.inv[i] = null; G.dirty = true; }

/* ---------- сохранение мира: сервер (/api/room/cube), запасной вариант — localStorage ---------- */
function snapshot() {
  const ed = []; for (const [i, b] of W.edits) ed.push(i, b);
  const sap = []; for (const [i, t] of G.sap) sap.push(i, Math.round(t));
  return JSON.stringify({ v: 1, seed: W.seed, edits: ed, sap, p: [+P.x.toFixed(2), +P.y.toFixed(2), +P.z.toFixed(2), +P.yaw.toFixed(3), +P.pitch.toFixed(3)], hp: G.hp, food: G.food, t: +G.t.toFixed(4), day: G.day,
    inv: G.inv.map(s => s ? [s.id, s.n, s.d || 0] : 0), sel: G.sel, bed: G.bedSet ? W.spawn : 0, tips: G.tips, stats: G.stats });
}
let saving = false;
function save(beacon) {
  if (!W.ready || !G.dirty) return; G.dirty = false; const body = snapshot();
  try { localStorage.setItem('roomCube', body); } catch (e) {}
  if (beacon && navigator.sendBeacon) { try { navigator.sendBeacon('/api/room/cube', new Blob([body], { type: 'application/json' })); } catch (e) {} return; }
  if (saving) { G.dirty = true; return; } saving = true;
  fetch('/api/room/cube', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).catch(() => {}).finally(() => { saving = false; });
}
window.addEventListener('beforeunload', () => save(true));
function applySave(d) {
  if (!d || typeof d.seed !== 'number') return false;
  W.seed = d.seed; W.edits = new Map(); const ed = d.edits || []; for (let k = 0; k + 1 < ed.length; k += 2) if (ed[k] >= 0 && ed[k] < N && BL[ed[k + 1]] !== undefined) W.edits.set(ed[k], ed[k + 1]);
  G.sap = new Map(); const sp = d.sap || []; for (let k = 0; k + 1 < sp.length; k += 2) G.sap.set(sp[k], sp[k + 1]);
  if (Array.isArray(d.p)) { [P.x, P.y, P.z, P.yaw, P.pitch] = d.p.map(Number); G.havePos = true; }
  G.hp = clamp(+d.hp || 20, 1, 20); G.food = clamp(d.food === undefined ? 20 : +d.food, 0, 20); G.t = +d.t || .02; G.day = +d.day || 1; G.sel = clamp(d.sel | 0, 0, 8);
  G.inv = new Array(36).fill(null); (d.inv || []).forEach((s, i) => { if (s && i < 36 && (isBlock(s[0]) || IT[s[0]]) && s[1] > 0) G.inv[i] = { id: s[0], n: Math.min(s[1], maxStack(s[0])), d: s[2] || 0 }; });
  G.tips = d.tips || {}; G.stats = Object.assign({ logs: 0 }, d.stats || {}); G.bed = Array.isArray(d.bed) ? d.bed.map(Number) : null;
  return true;
}
function startLoad() {
  G.loadSt = 'load';
  const done = d => { if (!applySave(d)) { W.seed = (Math.random() * 2147483647) | 0; G.dirty = true; } G.genIt = genWorld(W.seed); G.loadSt = 'gen'; };
  const local = () => { try { return JSON.parse(localStorage.getItem('roomCube') || 'null'); } catch (e) { return null; } };
  fetch('/api/room/cube', { cache: 'no-store' }).then(r => (r.status === 200 ? r.json() : null)).then(d => done(d || local())).catch(() => done(local()));
}
function newWorld() {
  W.seed = (Math.random() * 2147483647) | 0; W.edits = new Map(); G.sap = new Map(); G.inv = new Array(36).fill(null); G.hp = 20; G.food = 20; G.t = .02; G.day = 1; G.tips = {}; G.stats = { logs: 0 };
  G.havePos = false; G.demoEd = []; G.ui = null; G.dead = false; G.dirty = true; G.bedSet = 0; G.bed = null;
  for (let i = MOBS.length - 1; i >= 0; i--) killMob(MOBS[i], i);
  for (const d of DROPS) R.drops.remove(d.mesh); DROPS.length = 0;
  W.ready = false; G.genIt = genWorld(W.seed); G.loadSt = 'gen';
}
function placeSpawn() { P.x = W.spawn[0]; P.y = W.spawn[1]; P.z = W.spawn[2]; P.vx = P.vy = P.vz = 0; P.fallY = P.y; P.yaw = Math.PI * .75; P.pitch = 0; }
function respawn() { placeSpawn(); G.hp = 20; G.food = Math.max(G.food, 14); G.air = 10; G.dead = false; G.flash = 0; G.dirty = true; }

/* ---------- рендер ---------- */
function render(W2, H2, big) {
  const lo = E.lo, rw = Math.max(160, Math.round(Math.min(W2, big ? (lo ? 960 : 1600) : 360))), rh = Math.max(90, Math.round(rw * H2 / W2));
  if (R.w !== rw || R.h !== rh) { R.rd.setSize(rw, rh, false); R.w = rw; R.h = rh; }
  const sprint = G.play && key('ShiftLeft') && Math.hypot(P.vx, P.vz) > 4.5;
  R.cam.fov = lerp(R.cam.fov, sprint ? 78 : 70, .1); R.cam.aspect = rw / rh; R.cam.updateProjectionMatrix();
  const drone = G.drone;
  if (drone) { // демо: облёт острова, как с дрона
    const t = G.demoT * .045 + (G.demoN || 0), r = 50 + Math.sin(t * .7) * 8, cx = WX / 2, cz = WX / 2;
    R.cam.position.set(cx + Math.cos(t) * r, SEA + 22 + Math.sin(t * .5) * 6, cz + Math.sin(t) * r); R.cam.lookAt(cx + Math.cos(t + .9) * 12, SEA + 6, cz + Math.sin(t + .9) * 12);
  } else { R.cam.position.set(P.x, P.y + EYE, P.z); R.cam.rotation.set(P.pitch, P.yaw, 0, 'YXZ'); }
  R.pts.material.uniforms.scale.value = rh * .9;
  // рука: взмах при ударе/постановке, лёгкое покачивание при ходьбе (камера неподвижна)
  R.hCam.aspect = rw / rh; R.hCam.updateProjectionMatrix();
  const sw = Math.sin(G.swing * Math.PI), wb = Math.sin(P.walkT * 2.2) * Math.min(1, Math.hypot(P.vx, P.vz) / 4) * .015;
  R.hand.position.set(.36 + wb, -.34 - sw * .08 + Math.abs(wb) * .6, -.52 - sw * .1); R.hand.rotation.set(-.15 - sw * .9, .1 + sw * .3, .05);
  const s = held(); setHeld(G.play ? (s ? s.id : 0) : (BOT.st === 'mine' ? 84 : BOT.st === 'torch' ? 16 : 0));
  const k = Math.max(.25, bright(P.x, P.y + 1, P.z)); R.hMat.color.setRGB(k, k, k); R.armMat.color.setRGB(.85 * k, .63 * k, .48 * k); R.sleeve.material.color.setRGB(.23 * k, .49 * k, .43 * k);
  R.rd.clear(); R.rd.render(R.scene, R.cam);
  if (!G.ui && !drone) { R.rd.clearDepth(); R.rd.render(R.hScene, R.hCam); }
  return R.rd.domElement;
}

/* ---------- интерфейс поверх картинки ---------- */
function txt(x, s, X, Y, px, col, al, bold) { x.font = `${bold === false ? 600 : 900} ${Math.max(6, px) | 0}px system-ui, sans-serif`; x.textAlign = al || 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = Math.max(2, px / 4.5); x.strokeStyle = 'rgba(0,0,0,.8)'; x.strokeText(s, X, Y); x.fillStyle = col || '#fff'; x.fillText(s, X, Y); }
const PIX = {
  heart: ['.XX...XX.', 'XXXX.XXXX', 'XXXXXXXXX', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '...XXX...', '....X....'],
  meat: ['...XXXX..', '..XXXXXX.', '.XXXXXXXX', '.XXXXXXXX', '..XXXXXX.', '.B.XXXX..', 'B.B......', '.B.......'],
  bub: ['..XXXX..', '.X....X.', 'X..W...X', 'X.W....X', 'X......X', 'X......X', '.X....X.', '..XXXX..']
};
function pix(x, pat, X, Y, u, col, col2, half) {
  for (let r = 0; r < pat.length; r++) for (let c = 0; c < pat[r].length; c++) { const ch = pat[r][c]; if (ch === '.') continue;
    x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect(X + c * u + u * .5, Y + r * u + u * .5, u, u); }
  for (let r = 0; r < pat.length; r++) for (let c = 0; c < pat[r].length; c++) { const ch = pat[r][c]; if (ch === '.') continue;
    const on = half === undefined || (half === 1 ? true : half === .5 ? c < pat[r].length / 2 : false);
    x.fillStyle = ch === 'B' ? '#f2efe6' : ch === 'W' ? '#fff' : on ? (r < 2 && c > 0 && c < 4 ? col2 : col) : 'rgba(40,30,30,.75)'; x.fillRect(X + c * u, Y + r * u, u, u); }
}
function slot(x, X, Y, S, st, selOn) {
  x.fillStyle = selOn ? 'rgba(255,255,255,.28)' : 'rgba(20,24,30,.62)'; x.fillRect(X, Y, S, S);
  x.strokeStyle = selOn ? '#fff' : 'rgba(255,255,255,.25)'; x.lineWidth = selOn ? Math.max(2, S / 10) : 1; x.strokeRect(X + .5, Y + .5, S - 1, S - 1);
  if (!st) return; x.imageSmoothingEnabled = false; x.drawImage(iconOf(st.id), X + S * .1, Y + S * .1, S * .8, S * .8);
  if (st.n > 1) txt(x, String(st.n), X + S * .94, Y + S * .8, S * .36, '#fff', 'right');
  const it = IT[st.id]; if (it && it.dur && st.d && st.d < it.dur) { const f = st.d / it.dur; x.fillStyle = '#000'; x.fillRect(X + S * .12, Y + S * .86, S * .76, S * .08); x.fillStyle = `hsl(${f * 120},90%,50%)`; x.fillRect(X + S * .12, Y + S * .86, S * .76 * f, S * .06); }
}
let HDT = 1 / 60;
function hud(x, W2, H2, big) {
  const s = Math.max(.5, Math.min(W2 / 320, H2 / 190)), A = E.A || {};
  x.imageSmoothingEnabled = false;
  if (!G.play) {
    // демо: логотип время от времени
    G.logoT += HDT; const ph = (G.logoT % 40) / 40, a = ph < .3 ? sstep(0, .05, ph) * (1 - sstep(.24, .3, ph)) : 0;
    if (a > 0) { x.globalAlpha = a; logo(x, W2 / 2, H2 * .36, 26 * s); txt(x, tr('остров из кубиков: копай, строй, выживай'), W2 / 2, H2 * .36 + 22 * s, 8.5 * s, '#d9f7c8', 'center', false); x.globalAlpha = 1; }
    return;
  }
  // вспышка урона, вода, ночь
  if (G.flash > 0) { const g = x.createRadialGradient(W2 / 2, H2 / 2, H2 * .2, W2 / 2, H2 / 2, H2 * .8); g.addColorStop(0, 'rgba(255,0,0,0)'); g.addColorStop(1, `rgba(200,0,0,${(G.flash * .55).toFixed(3)})`); x.fillStyle = g; x.fillRect(0, 0, W2, H2); }
  if (P.headW) { x.fillStyle = 'rgba(20,60,140,.25)'; x.fillRect(0, 0, W2, H2); }
  // прицел
  if (!G.ui && !G.dead) { const c = Math.max(3, 5 * s), bt = G.mine || (E.RB && E.RB.ph < .12 && A.playing); x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(W2 / 2 - c - 1, H2 / 2 - 2, c * 2 + 2, 4); x.fillRect(W2 / 2 - 2, H2 / 2 - c - 1, 4, c * 2 + 2); x.fillStyle = bt ? '#ffe36a' : '#fff'; x.fillRect(W2 / 2 - c, H2 / 2 - 1, c * 2, 2); x.fillRect(W2 / 2 - 1, H2 / 2 - c, 2, c * 2); }
  // панель предметов
  const S = 19 * s, hx = W2 / 2 - S * 4.5, hy = H2 - S - 4 * s;
  for (let i = 0; i < 9; i++) slot(x, hx + i * S, hy, S, G.inv[i], i === G.sel);
  for (let i = 0; i < 9; i++) txt(x, String(i + 1), hx + i * S + S * .16, hy + S * .2, S * .26, 'rgba(255,255,255,.55)', 'center', false);
  // здоровье, сытость, воздух
  const u = Math.max(1, s * .82), iy = hy - 10 * u - 3 * s;
  for (let i = 0; i < 10; i++) { const v = G.hp - i * 2; pix(x, PIX.heart, hx + i * 9.6 * u, iy - (G.hp <= 4 && Math.random() < .3 ? u : 0), u, '#e8263a', '#ff9aa6', v >= 2 ? 1 : v >= 1 ? .5 : 0); }
  for (let i = 0; i < 10; i++) { const v = G.food - i * 2; pix(x, PIX.meat, hx + S * 9 - (i + 1) * 9.6 * u, iy, u, '#b8642a', '#e8a066', v >= 2 ? 1 : v >= 1 ? .5 : 0); }
  if (G.air < 10) for (let i = 0; i < Math.ceil(G.air); i++) pix(x, PIX.bub, hx + S * 9 - (i + 1) * 9 * u, iy - 10 * u, u, '#8ec8ff', '#fff');
  // название выбранного
  G.selT = Math.max(0, G.selT - HDT); const hs = held();
  if (G.selT > 0 && hs) { x.globalAlpha = Math.min(1, G.selT * 2); txt(x, tr(nameOf(hs.id)), W2 / 2, iy - 9 * s, 9 * s, '#fff'); x.globalAlpha = 1; }
  // день и время
  const sy = Math.sin(sunA()); txt(x, (sy > 0 ? '☀ ' : '☾ ') + tr('День {0}').replace('{0}', G.day), 8 * s, 11 * s, 9 * s, sy > 0 ? '#ffe9a0' : '#c8d4ff', 'left');
  // подсказки
  if (!G.ui && !G.dead) { const tip = tipText(); if (tip) txt(x, tip, W2 / 2, 26 * s, 8.5 * s, '#e8fff0', 'center', false); }
  for (let i = 0; i < G.pops.length; i++) { const q = G.pops[i]; q.t += HDT; x.globalAlpha = Math.max(0, 1 - q.t / 2.2); txt(x, q.txt, W2 - 8 * s, H2 * .3 + i * 12 * s, 9 * s, q.col, 'right'); }
  x.globalAlpha = 1; G.pops = G.pops.filter(q => q.t < 2.2);
  if (G.msgT > 0) { G.msgT -= HDT; x.globalAlpha = Math.min(1, G.msgT * 2); txt(x, G.msg, W2 / 2, H2 * .62, 11 * s, '#ffd2a0'); x.globalAlpha = 1; }
  if (G.sleep) { x.fillStyle = `rgba(4,6,20,${Math.min(1, G.sleep < 1.6 ? G.sleep / 1.2 : (3.2 - G.sleep) / 1.4).toFixed(3)})`; x.fillRect(0, 0, W2, H2); txt(x, 'z z z', W2 / 2, H2 * .45, 20 * s, '#c8d4ff'); }
  if (G.ui) invUI(x, W2, H2, s);
  if (G.dead) { x.fillStyle = 'rgba(90,0,0,.55)'; x.fillRect(0, 0, W2, H2); txt(x, tr('Ты погиб'), W2 / 2, H2 * .4, 24 * s, '#fff'); txt(x, tr('Клик или Пробел — вернуться на остров'), W2 / 2, H2 * .4 + 22 * s, 9 * s, '#ffd2d2', 'center', false); txt(x, tr('Вещи остались с тобой'), W2 / 2, H2 * .4 + 34 * s, 8 * s, '#ffd2d2', 'center', false); }
  else if (big && !G.locked && !G.ui) { x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(0, 0, W2, H2); logo(x, W2 / 2, H2 * .38, 22 * s); txt(x, tr('Нажми, чтобы продолжить'), W2 / 2, H2 * .38 + 24 * s, 11 * s, '#fff'); txt(x, tr('WASD — ходить, мышь — смотреть, ЛКМ — копать, ПКМ — ставить, E — крафт, Esc — выйти'), W2 / 2, H2 * .38 + 38 * s, 7.5 * s, '#d6e8ff', 'center', false); }
}
function logo(x, X, Y, px) {
  const t = tr('КУБООСТРОВ'); x.font = `900 ${px | 0}px system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
  const w = x.measureText(t).width; let cx = X - w / 2; const be = (E.A && E.A.beatEnv) || 0;
  for (let i = 0; i < t.length; i++) { const ch = t[i], cw = x.measureText(ch).width, dy = Math.sin((U.uTime ? U.uTime.value : performance.now() / 1000) * 2 + i * .6) * px * .06 - be * px * .08 * ((i % 2) ? 1 : -1);
    x.lineWidth = px / 5; x.strokeStyle = '#1b2a12'; x.strokeText(ch, cx + cw / 2, Y + dy + px * .08); x.strokeText(ch, cx + cw / 2, Y + dy);
    const g = x.createLinearGradient(0, Y - px / 2, 0, Y + px / 2); g.addColorStop(0, '#9be36a'); g.addColorStop(.45, '#5aa63c'); g.addColorStop(.5, '#8a5f3c'); g.addColorStop(1, '#5e3e24'); x.fillStyle = g; x.fillText(ch, cx + cw / 2, Y + dy); cx += cw; }
}
function tipText() {
  const has = id => countInv(id) > 0, tp = G.tips;
  if (!G.stats.logs && !has(7) && !has(9)) return tr('Держи ЛКМ на стволе дерева — добудешь брёвна');
  if (!tp.bench && !has(17)) return tr('E — крафт: сделай доски, а из них верстак');
  if (!tp.bench && has(17)) return tr('Поставь верстак (ПКМ), потом ПКМ по нему');
  if (!tp.tool) return tr('ПКМ по верстаку — сделай кирку из досок и палок');
  if (nightK() > .6 && !tp.night) { return tr('Ночь: выходят тенегрызы. Факелы — палка + уголь'); }
  return '';
}
// окно инвентаря и крафта
function invUI(x, W2, H2, s) {
  G.uiRects = [];
  const pw = 330 * s, ph = 178 * s, px = (W2 - pw) / 2, py = (H2 - ph) / 2, S = 16.5 * s;
  x.fillStyle = 'rgba(14,18,24,.9)'; x.fillRect(px, py, pw, ph); x.strokeStyle = 'rgba(160,230,140,.6)'; x.lineWidth = 2; x.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
  txt(x, G.uiSt === 'bench' ? tr('Верстак') : G.uiSt === 'furnace' ? tr('Печь') : tr('Инвентарь'), px + 8 * s, py + 10 * s, 10 * s, '#c8f5b0', 'left');
  const cx = px + pw - 12 * s, cy = py + 10 * s; txt(x, '✕', cx, cy, 11 * s, '#fff'); G.uiRects.push({ x: cx - 8 * s, y: cy - 8 * s, w: 16 * s, h: 16 * s, a: 'close' });
  // ячейки
  const gx = px + 8 * s, gy = py + 22 * s;
  for (let i = 0; i < 36; i++) { const r = i < 9 ? 3 : ((i - 9) / 9) | 0, c = i % 9, X = gx + c * S, Y = gy + r * S + (i < 9 ? 4 * s : 0); slot(x, X, Y, S, G.inv[i], i === G.sel); G.uiRects.push({ x: X, y: Y, w: S, h: S, a: 'slot', i }); }
  txt(x, tr('Клик по ячейке — взять в руку'), gx, gy + S * 4 + 12 * s, 7 * s, '#9fb0c0', 'left', false);
  // новый мир (два клика)
  const nb = { x: gx, y: py + ph - 18 * s, w: 70 * s, h: 13 * s, a: 'new' }; x.fillStyle = G.confirmNew > 0 ? 'rgba(200,40,40,.85)' : 'rgba(255,255,255,.08)'; x.fillRect(nb.x, nb.y, nb.w, nb.h);
  txt(x, G.confirmNew > 0 ? tr('Точно? Ещё раз') : tr('Новый мир'), nb.x + nb.w / 2, nb.y + nb.h / 2, 7 * s, '#fff', 'center', false); G.uiRects.push(nb); G.confirmNew = Math.max(0, G.confirmNew - HDT);
  txt(x, tr('Сыт') + ' ' + G.food + '/20 · ' + tr('Здоровье') + ' ' + Math.ceil(G.hp) + '/20', nb.x + nb.w + 8 * s, nb.y + nb.h / 2, 7 * s, '#cfd8e3', 'left', false);
  // рецепты
  const rx = gx + S * 9 + 10 * s, ry = py + 22 * s, rw = px + pw - 8 * s - rx, RH = 15 * s, vis = Math.floor((ph - 32 * s) / RH);
  const list = RC.map(r => ({ r, why: canCraft(r) })).sort((a, b) => (a.why ? 1 : 0) - (b.why ? 1 : 0) || ((b.r.at === G.uiSt) - (a.r.at === G.uiSt)));
  G.uiScroll = Math.min(G.uiScroll, Math.max(0, list.length - vis));
  txt(x, tr('Рецепты'), rx, py + 10 * s, 9 * s, '#ffe9a0', 'left');
  for (let k = 0; k < vis && k + G.uiScroll < list.length; k++) {
    const { r, why } = list[k + G.uiScroll], Y = ry + k * RH, hov = G.mouseX >= rx && G.mouseX < rx + rw && G.mouseY >= Y && G.mouseY < Y + RH - 1;
    x.fillStyle = why ? 'rgba(255,255,255,.04)' : hov ? 'rgba(120,220,110,.35)' : 'rgba(120,220,110,.16)'; x.fillRect(rx, Y, rw, RH - 1.5 * s);
    x.globalAlpha = why ? .45 : 1; x.drawImage(iconOf(r.out), rx + 2 * s, Y + 1 * s, RH - 3 * s, RH - 3 * s);
    txt(x, (r.n > 1 ? r.n + '× ' : '') + tr(nameOf(r.out)), rx + RH + 1 * s, Y + RH * .32, 6.6 * s, '#fff', 'left', false);
    let ix = rx + RH + 1 * s; for (const [id, n] of r.need) { const iid = id === FUEL ? (fuelId() || 65) : id; x.drawImage(iconOf(iid), ix, Y + RH * .52, RH * .42, RH * .42); ix += RH * .42; const lab = (id === FUEL ? '🔥' : '') + '×' + n; txt(x, lab, ix, Y + RH * .73, 5.6 * s, '#cfd8e3', 'left', false); ix += x.measureText(lab).width + 3 * s; }
    x.globalAlpha = 1;
    if (why) txt(x, tr(why), rx + rw - 3 * s, Y + RH * .5, 5.8 * s, '#ff9f8a', 'right', false);
    G.uiRects.push({ x: rx, y: Y, w: rw, h: RH, a: 'craft', r });
  }
  if (list.length > vis) txt(x, '⇅ ' + tr('колесо мыши'), rx + rw - 22 * s, py + 10 * s, 6.5 * s, '#9fb0c0', 'right', false);
  // подпись под мышью
  for (const q of G.uiRects) if (q.a === 'slot' && G.inv[q.i] && G.mouseX >= q.x && G.mouseX < q.x + q.w && G.mouseY >= q.y && G.mouseY < q.y + q.h) txt(x, tr(nameOf(G.inv[q.i].id)), G.mouseX + 8 * s, G.mouseY - 6 * s, 7.5 * s, '#fff', 'left');
}
function uiClicks() {
  const cl = G.clicks; G.clicks = [];
  for (const [mx, my, btn] of cl) {
    if (G.dead) { respawn(); lockMouse(); continue; }
    const q = G.uiRects.find(r => mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h); if (!q) continue;
    if (q.a === 'close') closeUI();
    else if (q.a === 'slot') { if (q.i < 9) G.sel = q.i; else { const t = G.inv[q.i]; G.inv[q.i] = G.inv[G.sel]; G.inv[G.sel] = t; G.dirty = true; } snd('click'); }
    else if (q.a === 'craft') { if (!craft(q.r)) say(tr(canCraft(q.r) || ''), 1.2); }
    else if (q.a === 'new') { if (G.confirmNew > 0) { G.confirmNew = 0; newWorld(); } else G.confirmNew = 3; }
  }
}

/* ---------- кадр ---------- */
let loadState = 'idle', broken = false; const PERF = [], SIMT = [];
function needThree() {
  if (window.THREE) { T = window.THREE; return true; }
  if (loadState === 'idle') { loadState = 'loading'; const sc = document.createElement('script'); sc.src = '/three.min.js'; sc.onload = () => { T = window.THREE; loadState = 'ok'; }; sc.onerror = () => { loadState = 'fail'; }; document.head.appendChild(sc); }
  return false;
}
function loading(x, W2, H2, p, label) {
  const s = Math.max(.5, Math.min(W2 / 320, H2 / 190));
  const g = x.createLinearGradient(0, 0, 0, H2); g.addColorStop(0, '#5f9be8'); g.addColorStop(1, '#bfe0ff'); x.fillStyle = g; x.fillRect(0, 0, W2, H2);
  x.fillStyle = '#2f6fd0'; x.fillRect(0, H2 * .72, W2, H2 * .28);
  const bw = W2 * .5, bx = (W2 - bw) / 2, by = H2 * .62; x.fillStyle = 'rgba(0,0,0,.4)'; x.fillRect(bx, by, bw, 7 * s); x.fillStyle = '#5aa63c'; x.fillRect(bx, by, bw * p, 7 * s);
  logo(x, W2 / 2, H2 * .4, 24 * s); txt(x, label, W2 / 2, by + 16 * s, 8 * s, '#fff', 'center', false);
}
let last = 0; const FR = { n: 0, c: null, w: 0, h: 0 };
function frame(x, W2, H2, dt, big) {
  if (G.loadSt === 'idle') startLoad();
  if (G.loadSt === 'load') { loading(x, W2, H2, 0, tr('Загрузка…')); return; }
  if (G.loadSt === 'gen') {
    const t0 = performance.now(); let r;
    do { r = G.genIt.next(); if (!r.done) G.genP = r.value; } while (!r.done && performance.now() - t0 < 14);
    if (r.done) { if (G.bed && getB(Math.floor(G.bed[0]), Math.floor(G.bed[1]) - 1, Math.floor(G.bed[2])) === 35) { W.spawn = G.bed; G.bedSet = 1; } G.loadSt = 'mesh'; W.ready = true; for (const s of SEC) s.dirty = true; if (!G.havePos) placeSpawn(); else { P.fallY = P.y; } for (let i = 0; i < N; i++) if (W.blk[i] === 32 && !G.sap.has(i)) G.sap.set(i, 60 + Math.random() * 60); }
    loading(x, W2, H2, G.genP * .7, tr('Остров поднимается из моря…')); return;
  }
  if (G.loadSt === 'mesh') { const left = updateSections(14); if (left > 0) { loading(x, W2, H2, .7 + .3 * (1 - left / SEC.length), tr('Остров поднимается из моря…')); return; } G.loadSt = 'ok'; if (G.wantPlay) setPlay(true); }
  dt = Math.min(dt, .1); const tS = performance.now();
  const paused = G.play && big && !G.locked && !G.ui && !G.dead;
  // взгляд
  if (G.play && !G.ui && !G.dead) {
    P.yaw -= mdx * .0024; P.pitch = clamp(P.pitch - mdy * .0024, -1.55, 1.55);
    if (key('ArrowLeft')) P.yaw += dt * 2.2; if (key('ArrowRight')) P.yaw -= dt * 2.2; if (key('ArrowUp')) P.pitch = Math.min(1.55, P.pitch + dt * 1.6); if (key('ArrowDown')) P.pitch = Math.max(-1.55, P.pitch - dt * 1.6);
  }
  mdx = mdy = 0;
  let ctl;
  if (G.play) {
    if (G.dead) { if (press('Space') || press('Enter')) respawn(); ctl = { f: 0, s: 0 }; }
    else if (G.ui || paused) ctl = { f: 0, s: 0 };
    else ctl = { f: (key('KeyW') ? 1 : 0) - (key('KeyS') ? 1 : 0), s: (key('KeyD') ? 1 : 0) - (key('KeyA') ? 1 : 0), jump: key('Space'), sprint: key('ShiftLeft') || key('ControlLeft'),
      attack: K.has('Mouse0') || key('KeyJ') || press('KeyJ'), use: K.has('Mouse2') || key('KeyK') || press('KeyK') || KP.has('Mouse2') };
  } else ctl = stepBot(dt);
  if (G.ui) uiClicks(); else if (G.dead) uiClicks();
  const simDt = paused ? 0 : dt;
  if (simDt > 0) {
    stepPlayer(simDt, ctl);
    if (!G.dead && !G.ui) actions(simDt, ctl); else { R.crack.visible = false; }
    if (G.play && !G.dead) survival(simDt);
    stepMobs(simDt, G.play ? { x: P.x, y: P.y, z: P.z, dead: G.dead } : { x: P.x, y: P.y, z: P.z, demo: true });
    stepDrops(simDt); stepSaplings(simDt);
    const prevT = G.t; G.t = (G.t + simDt / DAY * (G.play ? 1 : 5)) % 1; if (G.play && G.t < prevT) { G.day++; G.dirty = true; }
    if (G.play && nightK() > .6) G.nightSeen = (G.nightSeen || 0) + simDt; if (G.nightSeen > 25) G.tips.night = 1;
    G.flash = Math.max(0, G.flash - simDt * 1.5);
    if (!G.play) { BOT.under = getSky(Math.floor(P.x), Math.floor(P.y + 1), Math.floor(P.z)) < 4 ? (BOT.under || 0) + simDt : 0; if (BOT.under > 25 || P.y < 2) { BOT.under = 0; placeSpawn(); } if (G.demoEd.length > 80) revertDemo(); }
  }
  if (!G.play) G.demoT = (G.demoT || 0) + dt; G.drone = !G.play && (G.demoT % 60) < 24;
  ambientFx(dt); stepParts(dt); env(dt);
  updateSections(E.lo ? 3 : 5);
  if (G.sleep) { G.sleep += dt; if (G.sleep > 1.6 && !G.slept) { G.slept = 1; G.t = .02; G.day++; G.hp = Math.min(20, G.hp + 6); for (let i = MOBS.length - 1; i >= 0; i--) if (MOBS[i].type === 'shade') killMob(MOBS[i], i); } if (G.sleep > 3.2) { G.sleep = 0; G.slept = 0; say(tr('Доброе утро! День {0}').replace('{0}', G.day), 2.5); } }
  if (G.play) { G.saveT += dt; if (G.saveT > 20 && G.dirty) { G.saveT = 0; save(); } }
  KP.clear();
  SIMT.push(performance.now() - tS); if (SIMT.length > 120) SIMT.shift();
  // маленький монитор: 3D раз в два кадра, между ними — копия прошлого кадра
  let c;
  if (big) { c = render(W2, H2, big); }
  else { FR.n++; if (!FR.c || FR.n % 2 || FR.w !== W2 || FR.h !== H2) { const r = render(W2, H2, big); if (!FR.c) FR.c = document.createElement('canvas'); if (FR.c.width !== r.width || FR.c.height !== r.height) { FR.c.width = r.width; FR.c.height = r.height; } FR.c.getContext('2d').drawImage(r, 0, 0); FR.w = W2; FR.h = H2; } c = FR.c; }
  x.imageSmoothingEnabled = false; x.drawImage(c, 0, 0, W2, H2); x.imageSmoothingEnabled = true;
  HDT = dt; hud(x, W2, H2, big);
}
function setPlay(on) {
  if (!R || G.loadSt !== 'ok') { G.wantPlay = !!on; return; }
  G.wantPlay = false;
  if (on && !G.play) { revertDemo(); G.play = true; K.clear(); KP.clear(); G.ui = null; G.mine = null; P.vx = P.vz = 0; if (G.hp <= 0) respawn(); lockMouse(); say(tr('Кубоостров'), 1.5); }
  else if (!on && G.play) { G.play = false; G.ui = null; G.mine = null; G.dirty = true; save(); if (document.pointerLockElement) document.exitPointerLock(); BOT.st = 'walk'; BOT.goal = null; }
}
window.RoomCube = {
  get play() { return G.play; },
  get ready() { return !!R && G.loadSt === 'ok'; },
  name: 'Кубоостров', icon: '🧱', help: 'WASD — ходить, мышь — смотреть, ЛКМ — копать, ПКМ — ставить, E — крафт',
  _dbg() { return { PERF, SIMT, G, P, W, R, MOBS, DROPS, BOT, SEC, setBlock, addInv, relight, save, snapshot, newWorld, BL, IT, RC, spawnMob, dropItem, revertDemo, lightAll }; },
  setPlay,
  draw(x, W2, H2, dt, big, env) {
    E = env || {}; if (broken) return false;
    const t0 = performance.now();
    try { if (!needThree()) { if (loadState === 'fail') { broken = true; window.RoomCubeDead = true; return false; } loading(x, W2, H2, 0, tr('Загрузка…')); return true; } if (!R) build(); frame(x, W2, H2, dt, big); }
    catch (e) { console.warn('room-cube', e); broken = true; window.RoomCubeDead = true; try { window.dispatchEvent(new CustomEvent('room-game-dead', { detail: { k: 'cube' } })); } catch (er) {} return false; }
    PERF.push(performance.now() - t0); if (PERF.length > 120) PERF.shift();
    if (E.GKP) E.GKP.clear();
    return true;
  }
};
})();
