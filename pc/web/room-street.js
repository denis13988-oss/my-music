/* Музыкальный уголок: подробная улица за окном (модуль room-street).
   Всё нарисовано вручную на canvas: небо, звёзды, луна с настоящей фазой, объёмные облака в три слоя,
   дальний город, дома с кирпичом/штукатуркой, окнами, шторами, балконами, водостоками, вывесками,
   крыши с трубами и антеннами, тротуар, бордюр, асфальт, фонарь, дерево по сезону, ветка на переднем плане.
   Подключение: room.js в wxDraw зовёт RoomStreet.draw('back'|'front', ctx, env); вернули true — старое не рисуется.
   Тяжёлое рисуется один раз в спрайты, в кадре только drawImage и пара градиентов. Без filter/blur. */
(() => {
'use strict';
if (window.RoomStreet) return;

const W = 470, H = 470, GROUND = 330, CURB = 366, ROAD = 376;
const lowfx = () => !!window.LOWFX || document.documentElement.classList.contains('lowfx');
const cl = v => v < 0 ? 0 : v > 1 ? 1 : v;
const lerp = (a, b, t) => a + (b - a) * t;
const mixA = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const rgb = (a, al) => `rgba(${a[0] | 0},${a[1] | 0},${a[2] | 0},${al === undefined ? 1 : al})`;
const mul = (a, f) => [Math.min(255, a[0] * f), Math.min(255, a[1] * f), Math.min(255, a[2] * f)];
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
let R = rng(7);
const rr = (a, b) => a + R() * (b - a);
const pick = a => a[(R() * a.length) | 0];
function cv(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }
const X = c => c.getContext('2d');
// ночная копия спрайта: тот же рисунок, приглушённый синим (делается один раз)
function nightOf(src, a, col) {
  const c = cv(src.width, src.height), x = X(c);
  x.drawImage(src, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = col || 'rgb(9,13,32)'; x.globalAlpha = a; x.fillRect(0, 0, c.width, c.height);
  return c;
}
function tintOf(src, color) {
  const c = cv(src.width, src.height), x = X(c);
  x.drawImage(src, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
  return c;
}
const NIGHT = 'rgb(10,14,34)';

/* ============ небо: звёзды, луна, солнце ============ */
const SKY = { stars: null, twk: [], milky: null, moon: null, moonPh: -1, sun: null };
function buildStars() {
  R = rng(11);
  const c = cv(W + 40, 300), x = X(c);
  for (let i = 0; i < 220; i++) {
    const s = R() < .85 ? 1 : 1.6, al = rr(.25, .8);
    x.fillStyle = `rgba(${R() < .2 ? '255,226,200' : R() < .3 ? '205,220,255' : '255,255,245'},${al})`;
    x.fillRect(rr(0, W + 40), Math.pow(R(), 1.4) * 290, s, s);
  }
  SKY.stars = c;
  SKY.twk = Array.from({ length: 26 }, () => ({ x: rr(0, W + 40), y: Math.pow(R(), 1.6) * 240, r: rr(.8, 1.7), p: rr(0, 6.3), f: rr(1.2, 3.4), c: R() < .3 ? '255,214,170' : R() < .3 ? '190,210,255' : '255,255,240' }));
  // Млечный путь: россыпь пылинок по диагональной полосе
  const m = cv(W + 40, 300), y = X(m);
  for (let i = 0; i < 1600; i++) {
    const u = R(), off = (R() + R() + R() - 1.5) * 36;
    const px = u * (W + 40), py = 250 - u * 210 + off;
    y.fillStyle = `rgba(${R() < .5 ? '220,226,255' : '255,240,225'},${rr(.05, .3) * (1 - Math.abs(off) / 60)})`;
    y.fillRect(px, py, 1, 1);
  }
  for (let i = 0; i < 18; i++) { // мягкое свечение полосы
    const u = i / 17, px = u * (W + 40), py = 250 - u * 210;
    const g = y.createRadialGradient(px, py, 0, px, py, 46); g.addColorStop(0, 'rgba(190,200,255,.06)'); g.addColorStop(1, 'rgba(190,200,255,0)');
    y.fillStyle = g; y.fillRect(px - 46, py - 46, 92, 92);
  }
  SKY.milky = m;
}
// фаза луны по дате: 0 — новолуние, .5 — полнолуние
function moonPhase(d) { const ref = Date.UTC(2000, 0, 6, 18, 14); return (((d.getTime() - ref) / 864e5 / 29.530588853) % 1 + 1) % 1; }
const MR = 19;
function buildMoon(ph) {
  R = rng(5);
  const S = MR * 2 + 4, tex = cv(S, S), x = X(tex), o = S / 2;
  // диск с лёгким объёмом
  let g = x.createRadialGradient(o - 6, o - 6, 2, o, o, MR); g.addColorStop(0, '#fffdf2'); g.addColorStop(.7, '#ece6d2'); g.addColorStop(1, '#cfc7b0');
  x.fillStyle = g; x.beginPath(); x.arc(o, o, MR, 0, 7); x.fill();
  x.save(); x.beginPath(); x.arc(o, o, MR, 0, 7); x.clip();
  // моря — тёмные пятна
  for (const [mx, my, r] of [[-5, -6, 7], [3, -8, 5], [6, -1, 6], [-2, 4, 5], [-8, 3, 4], [9, 7, 3]]) {
    x.fillStyle = 'rgba(120,118,110,.32)'; x.beginPath(); x.ellipse(o + mx, o + my, r, r * .8, mx * .1, 0, 7); x.fill();
  }
  // кратеры с освещённым краем
  for (let i = 0; i < 22; i++) {
    const a = R() * 6.28, d = Math.sqrt(R()) * (MR - 3), cx = o + Math.cos(a) * d, cy = o + Math.sin(a) * d, r = rr(.8, i < 4 ? 3.2 : 1.8);
    x.fillStyle = 'rgba(110,104,92,.35)'; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
    x.strokeStyle = 'rgba(255,255,248,.45)'; x.lineWidth = .7; x.beginPath(); x.arc(cx, cy, r, 2.2, 5.2, true); x.stroke();
  }
  // лучи от молодого кратера
  x.strokeStyle = 'rgba(255,255,250,.18)'; x.lineWidth = .6;
  for (let i = 0; i < 9; i++) { const a = i * .7; x.beginPath(); x.moveTo(o + 4, o + 10); x.lineTo(o + 4 + Math.cos(a) * 12, o + 10 + Math.sin(a) * 12); x.stroke(); }
  // затемнение к краю
  g = x.createRadialGradient(o, o, MR * .6, o, o, MR); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(60,50,40,.28)');
  x.fillStyle = g; x.fillRect(0, 0, S, S); x.restore();
  // итог: пепельный свет на тёмной части + освещённая фаза
  const out = cv(S, S), y = X(out);
  y.globalAlpha = .2; y.drawImage(tex, 0, 0); y.globalAlpha = 1;
  y.fillStyle = 'rgba(40,52,90,.25)'; y.beginPath(); y.arc(o, o, MR, 0, 7); y.fill();
  const waxing = ph < .5, k = Math.cos(ph * Math.PI * 2), rx = Math.max(.01, Math.abs(MR * k));
  y.save(); y.translate(o, o); y.beginPath();
  y.arc(0, 0, MR, -Math.PI / 2, Math.PI / 2, !waxing);
  const right = (waxing && k > 0) || (!waxing && k < 0);
  y.ellipse(0, 0, rx, MR, 0, Math.PI / 2, -Math.PI / 2, right);
  y.closePath(); y.clip(); y.drawImage(tex, -o, -o); y.restore();
  SKY.moon = out; SKY.moonPh = ph;
  SKY.moonLit = .5 - .5 * Math.cos(ph * Math.PI * 2);
}
function buildSun() {
  const S = 140, c = cv(S, S), x = X(c), o = S / 2;
  let g = x.createRadialGradient(o, o, 0, o, o, o); g.addColorStop(0, 'rgba(255,250,220,.9)'); g.addColorStop(.18, 'rgba(255,240,170,.75)'); g.addColorStop(.3, 'rgba(255,226,140,.25)'); g.addColorStop(1, 'rgba(255,220,140,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  g = x.createRadialGradient(o - 5, o - 5, 2, o, o, 22); g.addColorStop(0, '#fffef4'); g.addColorStop(.75, '#fff0b0'); g.addColorStop(1, '#ffd978');
  x.fillStyle = g; x.beginPath(); x.arc(o, o, 21, 0, 7); x.fill();
  SKY.sun = c;
}

/* ============ облака: три слоя, объём светлой макушкой и тенью снизу ============ */
const CLOUDS = [];
function cloudSprite(w, h, seed) {
  const r = rng(seed), puffs = [], base = h * .8;
  const n = Math.max(4, Math.round(w / (h * .32)));
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), mid = Math.sin(u * Math.PI);
    const rad = h * (.16 + mid * .2 + r() * .08);
    puffs.push([w * (.1 + u * .8) + (r() - .5) * 5, base - rad * (.55 + mid * .5 + r() * .25), rad]);
  }
  for (let i = 0; i < n * .5; i++) { const u = .25 + r() * .5, rad = h * (.2 + r() * .14); puffs.push([w * u, base - h * (.35 + r() * .2) - rad * .3, rad]); }
  const solid = (x, col) => {
    x.fillStyle = col;
    for (const [px, py, rad] of puffs) { x.beginPath(); x.arc(px, py, rad, 0, 7); x.fill(); }
    x.beginPath(); x.moveTo(puffs[0][0], base); x.lineTo(puffs[n - 1][0], base); x.lineTo(puffs[n - 1][0], base - h * .25); x.lineTo(puffs[0][0], base - h * .25); x.fill();
    x.fillRect(puffs[0][0] - puffs[0][2] * .6, base - 2, puffs[n - 1][0] - puffs[0][0] + puffs[0][2] * 1.2, 2); // плоское дно
  };
  const mask = cv(w, h); solid(X(mask), '#fff');
  // мягкий край: размытие один раз при построении
  const body = cv(w, h), x = X(body);
  x.filter = 'blur(1px)'; x.drawImage(mask, 0, 0); x.filter = 'none';
  x.globalCompositeOperation = 'source-atop';
  // складки: под каждым клубом лёгкая тень, сверху слева блик
  for (const [px, py, rad] of puffs) {
    let g = x.createRadialGradient(px - rad * .35, py - rad * .4, 0, px - rad * .35, py - rad * .4, rad * .9);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(px - rad * 1.3, py - rad * 1.4, rad * 2, rad * 2);
  }
  const sh = cv(w, h), y = X(sh);
  y.drawImage(body, 0, 0); y.globalCompositeOperation = 'source-in';
  const g2 = y.createLinearGradient(0, 0, 0, h); g2.addColorStop(0, 'rgba(46,56,84,0)'); g2.addColorStop(.5, 'rgba(46,56,84,.16)'); g2.addColorStop(.82, 'rgba(46,56,84,.6)'); g2.addColorStop(1, 'rgba(46,56,84,.7)');
  y.fillStyle = g2; y.fillRect(0, 0, w, h);
  y.globalCompositeOperation = 'source-atop';
  for (const [px, py, rad] of puffs) { // нижне-правая сторона каждого клуба в тени
    y.strokeStyle = 'rgba(46,56,84,.22)'; y.lineWidth = rad * .35; y.beginPath(); y.arc(px, py, rad * .85, -.2, 1.9); y.stroke();
  }
  return { body, sh, w, h };
}
function buildClouds() {
  R = rng(23);
  const L = [
    { n: 6, w: [60, 96], h: [22, 30], y: [96, 150], v: 3, p: .35, a: .7 },
    { n: 4, w: [110, 150], h: [36, 46], y: [50, 110], v: 6, p: .6, a: .9 },
    { n: 3, w: [170, 220], h: [54, 70], y: [-8, 40], v: 11, p: 1, a: 1 }
  ];
  L.forEach((l, li) => {
    for (let i = 0; i < l.n; i++) {
      const w = rr(l.w[0], l.w[1]) | 0, h = rr(l.h[0], l.h[1]) | 0;
      CLOUDS.push({ li, ...cloudSprite(w, h, 100 + li * 20 + i), x0: (i / l.n) * (W + 260) + rr(-30, 30), y: rr(l.y[0], l.y[1]), v: l.v * rr(.8, 1.2), p: l.p, a: l.a, rank: R() });
    }
  });
  // сплошная пелена для грозы/дождя: крупные клубы, размытые один раз
  const m = cv(W + 80, 190), mx = X(m); mx.fillStyle = '#fff';
  mx.fillRect(0, 0, W + 80, 70);
  for (let i = 0; i < 26; i++) { mx.beginPath(); mx.ellipse(rr(-20, W + 100), rr(50, 120), rr(30, 70), rr(14, 30), 0, 0, 7); mx.fill(); }
  const d = cv(W + 80, 190), x = X(d); x.filter = 'blur(6px)'; x.drawImage(m, 0, 0); x.filter = 'none';
  x.globalCompositeOperation = 'source-atop';
  const lg = x.createLinearGradient(0, 0, 0, 190); lg.addColorStop(0, 'rgba(0,0,0,.25)'); lg.addColorStop(.5, 'rgba(0,0,0,0)'); lg.addColorStop(.75, 'rgba(255,255,255,0)'); lg.addColorStop(1, 'rgba(0,0,0,.2)');
  x.fillStyle = lg; x.fillRect(0, 0, W + 80, 190);
  SKY.deck = d;
}

/* ============ дальний город: два слоя силуэтов, окна-точки, телебашня, кран ============ */
const FAR = { layers: [], lights: [], tints: {} };
function buildFar() {
  R = rng(31);
  const mk = (top, bot, n, wmin, wmax, seed) => {
    R = rng(seed);
    const c = cv(W + 60, 260), x = X(c), lit = cv(W + 60, 260), y = X(lit);
    x.fillStyle = '#fff'; let px = -10;
    while (px < W + 60) {
      const w = rr(wmin, wmax), h = rr(top, bot), base = 260;
      x.fillRect(px, base - h, w, h);
      if (R() < .3) x.fillRect(px + w * .3, base - h - rr(6, 14), w * .4, 14); // надстройка
      if (R() < .35) { x.fillRect(px + w * .5, base - h - rr(14, 26), 1.4, 26); } // антенна
      if (R() < .2) { x.beginPath(); x.moveTo(px, base - h); x.lineTo(px + w / 2, base - h - w * .45); x.lineTo(px + w, base - h); x.fill(); }
      if (R() < .22) { x.fillRect(px + w * .62, base - h - 9, 7, 9); x.fillRect(px + w * .6, base - h - 11, 11, 3); } // бак на крыше
      for (let yy = base - h + 5; yy < base - 4; yy += 6) for (let xx = px + 3; xx < px + w - 3; xx += 5) if (R() < .22) {
        y.fillStyle = R() < .8 ? `rgba(255,${200 + R() * 40 | 0},${120 + R() * 50 | 0},${rr(.5, .95)})` : `rgba(200,220,255,${rr(.4, .8)})`;
        y.fillRect(xx, yy, 2, 2);
      }
      px += w + rr(0, 6);
    }
    return { sil: c, lit };
  };
  const far = mk(150, 236, 0, 14, 34, 41), mid = mk(120, 196, 0, 18, 44, 43);
  // телебашня и строительный кран на дальнем слое
  const x = X(far.sil); x.fillStyle = '#fff';
  const tx = 412, tb = 260;
  x.beginPath(); x.moveTo(tx - 9, tb); x.lineTo(tx - 2, tb - 150); x.lineTo(tx + 2, tb - 150); x.lineTo(tx + 9, tb); x.fill();
  x.fillRect(tx - 7, tb - 120, 14, 8); x.beginPath(); x.ellipse(tx, tb - 128, 9, 5, 0, 0, 7); x.fill();
  x.fillRect(tx - .8, tb - 190, 1.6, 42);
  x.fillRect(tx - 4, tb - 150, 8, 4);
  const kx = 300; x.fillRect(kx, tb - 132, 3, 132);
  for (let i = 0; i < 13; i++) { x.fillRect(kx - 1, tb - 10 * i - 4, 5, 1); }
  x.fillRect(kx - 30, tb - 134, 96, 3); x.fillRect(kx - 30, tb - 140, 12, 6); x.fillRect(kx + 1, tb - 146, 1.5, 12);
  x.beginPath(); x.moveTo(kx + 1, tb - 146); x.lineTo(kx + 64, tb - 133); x.lineTo(kx + 64, tb - 132); x.lineTo(kx + 1, tb - 144); x.fill();
  x.fillRect(kx + 46, tb - 132, .8, 40); x.fillRect(kx + 43, tb - 93, 7, 4);
  FAR.lights = [[tx, tb - 190, 1.6], [tx, tb - 130, 1.1], [kx + 64, tb - 134, 1.3], [kx - 30, tb - 140, 1.1]];
  FAR.layers = [{ ...far, k: .62, y: GROUND - 260 - 4, p: .7 }, { ...mid, k: .4, y: GROUND - 260 + 6, p: .45 }];
}
function farTint(L, i, col) {
  const key = i + ':' + col.map(v => (v / 6 | 0)).join(',');
  if (FAR.tints[i] && FAR.tints[i].key === key) return FAR.tints[i].c;
  FAR.tints[i] = { key, c: tintOf(L.sil, rgb(col)) };
  return FAR.tints[i].c;
}

/* ============ дома ============ */
// Слева направо; видимая часть окна примерно x 220–462. Тротуар начинается на y 330.
const HOUSES = [
  { type: 'panel', w: 172, fl: 5, col: [190, 188, 180] },
  { type: 'plaster', w: 80, fl: 5, col: [214, 156, 156], roof: 'gable', trim: [252, 242, 238], shut: [120, 70, 60] },
  { type: 'plaster', w: 84, fl: 4, col: [234, 210, 162], roof: 'gable', trim: [252, 247, 236], shut: [64, 112, 86] },
  { type: 'shop', w: 64, fl: 4, col: [140, 190, 176], roof: 'mansard', trim: [246, 244, 236], shop: 'vinyl', sign: -1 },
  { type: 'brick', w: 98, fl: 6, col: [194, 142, 92], roof: 'flat', trim: [246, 240, 228], shop: 'cafe', blade: true },
  { type: 'brick', w: 84, fl: 5, col: [152, 70, 54], roof: 'flat', trim: [236, 228, 214] }
];
const HS = { day: null, night: null, lit: null, snow: null, wins: [], signs: [], shops: [], chim: [], ox: -14, nextFlip: 6 };
const CURT = [[196, 64, 64], [230, 196, 120], [96, 130, 180], [120, 170, 110], [236, 236, 228], [170, 110, 170], [214, 140, 90], [80, 80, 100]];
function brickWall(x, x0, y0, w, h, col, r) {
  x.fillStyle = rgb(col); x.fillRect(x0, y0, w, h);
  const bh = 4, bw = 9;
  for (let row = 0, yy = y0; yy < y0 + h; row++, yy += bh) {
    for (let xx = x0 - (row % 2 ? bw / 2 : 0); xx < x0 + w; xx += bw) {
      const f = .86 + r() * .24, c2 = mul(col, f);
      x.fillStyle = rgb(c2); x.fillRect(Math.max(x0, xx), yy, Math.min(bw - 1, x0 + w - Math.max(x0, xx)), bh - 1);
      if (r() < .05) { x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(Math.max(x0, xx), yy, bw - 1, bh - 1); }
    }
    x.fillStyle = 'rgba(232,222,206,.32)'; x.fillRect(x0, yy + bh - 1, w, 1); // шов
  }
}
function plasterWall(x, x0, y0, w, h, col, r) {
  x.fillStyle = rgb(col); x.fillRect(x0, y0, w, h);
  for (let i = 0; i < w * h / 14; i++) { x.fillStyle = r() < .5 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.06)'; x.fillRect(x0 + r() * w, y0 + r() * h, 1, 1); }
  for (let i = 0; i < 3; i++) { // подтёки от карнизов и времени
    const sx = x0 + r() * w, g = x.createLinearGradient(0, y0, 0, y0 + h * .5);
    g.addColorStop(0, 'rgba(70,60,50,.12)'); g.addColorStop(1, 'rgba(70,60,50,0)'); x.fillStyle = g; x.fillRect(sx, y0, 3 + r() * 6, h * .5);
  }
}
function panelWall(x, x0, y0, w, h, col, r, flH) {
  x.fillStyle = rgb(col); x.fillRect(x0, y0, w, h);
  for (let yy = y0; yy < y0 + h; yy += flH) for (let xx = x0; xx < x0 + w; xx += 38) {
    x.fillStyle = rgb(mul(col, .94 + r() * .1)); x.fillRect(xx + 1, yy + 1, 36, flH - 2);
    x.fillStyle = 'rgba(40,40,40,.25)'; x.fillRect(xx, yy, 38, 1); x.fillRect(xx, yy, 1, flH);
  }
}
// окно: ниша, наличник, рама, стекло с отражением неба, шторы, подоконник, иногда цветы
function drawWindow(x, wx, wy, ww, wh, o, r) {
  const trim = o.trim, frame = o.frame || [246, 244, 238];
  if (o.arch) { // кирпичная арка-перемычка
    x.fillStyle = rgb(mul(o.col, 1.15)); x.beginPath(); x.ellipse(wx + ww / 2, wy + 1, ww / 2 + 3, 6, 0, Math.PI, 0); x.fill();
    x.strokeStyle = 'rgba(80,40,30,.35)'; x.lineWidth = .6; for (let i = -3; i <= 3; i++) { x.beginPath(); x.moveTo(wx + ww / 2, wy + 4); x.lineTo(wx + ww / 2 + i * 3.4, wy - 4); x.stroke(); }
  } else if (o.ped) { // фронтончик над окном
    x.fillStyle = rgb(trim); x.beginPath(); x.moveTo(wx - 3, wy - 2); x.lineTo(wx + ww / 2, wy - 7); x.lineTo(wx + ww + 3, wy - 2); x.fill();
    x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(wx - 3, wy - 2, ww + 6, 1);
  } else if (trim) { x.fillStyle = rgb(trim); x.fillRect(wx - 2, wy - 3, ww + 4, 2.5); }
  if (trim && !o.noTrim) { x.fillStyle = rgb(trim); x.fillRect(wx - 2, wy - 1, ww + 4, wh + 2); }
  // ниша и стекло
  x.fillStyle = 'rgba(30,30,40,1)'; x.fillRect(wx, wy, ww, wh);
  const g = x.createLinearGradient(wx, wy, wx + ww * .6, wy + wh);
  g.addColorStop(0, '#a9c8e2'); g.addColorStop(.45, '#6f8eab'); g.addColorStop(1, '#2d3b52');
  x.fillStyle = g; x.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
  x.fillStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.moveTo(wx + 2, wy + wh * .55); x.lineTo(wx + ww * .55, wy + 1); x.lineTo(wx + ww * .75, wy + 1); x.lineTo(wx + 2, wy + wh * .8); x.fill();
  // шторы / жалюзи / тюль
  const ct = o.curt;
  if (ct === 'side') { x.fillStyle = rgb(o.cc); x.fillRect(wx + 1, wy + 1, ww * .26, wh - 2); x.fillRect(wx + ww * .74 - 1, wy + 1, ww * .26, wh - 2); x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(wx + ww * .2, wy + 1, 1, wh - 2); x.fillRect(wx + ww * .8 - 1, wy + 1, 1, wh - 2); }
  else if (ct === 'tul') { x.fillStyle = 'rgba(250,250,246,.55)'; x.fillRect(wx + 1, wy + 1, ww - 2, wh * .62); for (let i = 1; i < ww - 1; i += 2) { x.fillStyle = 'rgba(0,0,0,.06)'; x.fillRect(wx + i, wy + 1, 1, wh * .62); } }
  else if (ct === 'blind') { for (let yy = wy + 1; yy < wy + wh * .7; yy += 2) { x.fillStyle = 'rgba(236,230,214,.85)'; x.fillRect(wx + 1, yy, ww - 2, 1.2); } }
  else if (ct === 'half') { x.fillStyle = rgb(o.cc); x.fillRect(wx + 1, wy + 1, ww - 2, wh * .3); }
  // рама: импост, форточка
  x.fillStyle = rgb(frame);
  x.fillRect(wx, wy, ww, 1.4); x.fillRect(wx, wy + wh - 1.4, ww, 1.4); x.fillRect(wx, wy, 1.4, wh); x.fillRect(wx + ww - 1.4, wy, 1.4, wh);
  x.fillRect(wx + ww / 2 - .7, wy, 1.4, wh); x.fillRect(wx, wy + wh * .32, ww, 1.2);
  // подоконник с тенью
  x.fillStyle = rgb(trim || [220, 220, 214]); x.fillRect(wx - 2.5, wy + wh, ww + 5, 2.2);
  x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(wx - 2, wy + wh + 2.2, ww + 4, 1.4);
  HS.ledges.push([wx - 2.5, wy + wh, ww + 5]);
  if (o.pots) for (let i = 0; i < 3; i++) { // цветы на подоконнике
    const px = wx + 2 + i * (ww - 4) / 2.4;
    x.fillStyle = '#b8603e'; x.fillRect(px, wy + wh - 3, 3.4, 3);
    x.fillStyle = '#4f9a58'; x.beginPath(); x.arc(px + 1.7, wy + wh - 4.4, 2.2, 0, 7); x.fill();
    x.fillStyle = pick(['#ff6a8a', '#ffd34f', '#ff8f4f', '#f2f2ff']); x.fillRect(px + 1, wy + wh - 6.2, 1.4, 1.4);
  }
  if (o.ac) { x.fillStyle = '#e7e7e2'; x.fillRect(wx + ww + 3, wy + wh - 8, 9, 7); x.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < 3; i++) x.fillRect(wx + ww + 4, wy + wh - 6.5 + i * 2, 7, .7); }
  // как это окно светится ночью
  const kind = r() < .12 ? 'tv' : r() < .25 ? 'cool' : 'warm';
  HS.wins.push({ x: wx, y: wy, w: ww, h: wh, grp: r() < .45 ? 0 : r() < .6 ? 1 : 2, kind, ct, cc: o.cc, frame, sil: r() < .14 ? pick(['plant', 'lamp', 'cat', 'man']) : '', on: false, ph: r() * 6 });
}
function balcony(x, bx, by, bw, kind, r) {
  // плита с тенью
  x.fillStyle = '#c9c6be'; x.fillRect(bx - 2, by, bw + 4, 2.4); x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(bx - 2, by + 2.4, bw + 4, 2);
  HS.ledges.push([bx - 2, by, bw + 4]);
  if (kind === 'iron') { // кованые перила
    x.fillStyle = '#2b2b30'; x.fillRect(bx - 1, by - 9, bw + 2, 1.3);
    for (let xx = bx; xx <= bx + bw; xx += 2.6) x.fillRect(xx, by - 9, .8, 9);
    x.strokeStyle = '#2b2b30'; x.lineWidth = .7; for (let xx = bx + 4; xx < bx + bw - 3; xx += 8) { x.beginPath(); x.arc(xx + 2, by - 4.5, 2, 0, 7); x.stroke(); }
    if (r() < .7) for (let i = 0; i < 2; i++) { // ящики с цветами
      const px = bx + 2 + i * (bw - 12); x.fillStyle = '#8a5a3c'; x.fillRect(px, by - 13, 9, 3);
      for (let k = 0; k < 6; k++) { x.fillStyle = k % 2 ? '#4f9a58' : pick(['#ff5a7a', '#ffd34f', '#ff9a5a', '#c86ad8']); x.beginPath(); x.arc(px + 1 + k * 1.4, by - 14 - r() * 2, 1.4, 0, 7); x.fill(); }
    }
  } else { // панельный: сплошной экран, иногда застеклён
    const glazed = r() < .45;
    if (glazed) { x.fillStyle = '#7d93ab'; x.fillRect(bx, by - 17, bw, 9); x.fillStyle = '#e4e2da'; for (let xx = bx; xx <= bx + bw; xx += bw / 4) x.fillRect(xx, by - 17, 1, 9); x.fillRect(bx, by - 17, bw, 1); }
    x.fillStyle = r() < .5 ? '#d8d4ca' : '#b9c4c8'; x.fillRect(bx, by - 8, bw, 8);
    x.fillStyle = 'rgba(0,0,0,.12)'; for (let xx = bx + 3; xx < bx + bw; xx += 4) x.fillRect(xx, by - 8, 1, 8);
    if (!glazed && r() < .55) { // бельё на верёвке
      x.strokeStyle = 'rgba(60,60,60,.7)'; x.lineWidth = .5; x.beginPath(); x.moveTo(bx + 1, by - 16); x.lineTo(bx + bw - 1, by - 16); x.stroke();
      for (let xx = bx + 3; xx < bx + bw - 4; xx += 5 + r() * 3) { x.fillStyle = pick(['#f4f4f4', '#e45a5a', '#5a8ae4', '#f2d24a', '#7ac47a', '#f39ac0']); x.fillRect(xx, by - 16, 3.5, 4 + r() * 3); }
    }
  }
}
function drainpipe(x, px, top, bot) {
  x.fillStyle = '#7b7f86'; x.fillRect(px, top, 3, bot - top);
  x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(px + .6, top, .8, bot - top);
  x.fillStyle = '#6a6e75'; x.fillRect(px - 2, top - 4, 7, 4); // воронка
  for (let yy = top + 12; yy < bot - 4; yy += 22) { x.fillStyle = '#55585e'; x.fillRect(px - .6, yy, 4.2, 1.6); }
  x.fillStyle = '#7b7f86'; x.fillRect(px - 3, bot - 3, 6, 3); // колено
}
function chimney(x, cx, cy, h, col, r) {
  brickWall(x, cx, cy - h, 9, h, col, r);
  x.fillStyle = '#8f8a82'; x.fillRect(cx - 1.5, cy - h - 2, 12, 2.4); x.fillStyle = '#2a2624'; x.fillRect(cx + 2, cy - h - 3.5, 5, 1.5);
  HS.ledges.push([cx - 1.5, cy - h - 2, 12]);
  HS.chim.push([cx + 4.5, cy - h - 4]);
}
function antenna(x, ax, ay, r) {
  x.strokeStyle = '#3b3d44'; x.lineWidth = .9;
  x.beginPath(); x.moveTo(ax, ay); x.lineTo(ax, ay - 22); x.stroke();
  for (let i = 0; i < 4; i++) { const yy = ay - 20 + i * 3.4, l = 9 - i * 1.6; x.beginPath(); x.moveTo(ax - l, yy); x.lineTo(ax + l, yy); x.stroke(); }
  x.beginPath(); x.moveTo(ax - 10, ay - 8); x.lineTo(ax + 10, ay - 8); x.stroke();
}
function dish(x, dx, dy) {
  x.fillStyle = '#e4e4e0'; x.beginPath(); x.ellipse(dx, dy, 4.5, 5.5, -.5, 0, 7); x.fill();
  x.strokeStyle = '#9a9a98'; x.lineWidth = .7; x.beginPath(); x.moveTo(dx, dy); x.lineTo(dx - 6, dy + 2); x.stroke();
  x.fillStyle = '#555'; x.fillRect(dx - 1, dy + 4, 2, 3);
}
// вывеска-кругляш на кронштейне: только рисунок, без текста
function hangSign(x, sx, sy, icon, dir) {
  x.strokeStyle = '#2a2a2e'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + 16 * dir, sy); x.stroke();
  x.beginPath(); x.moveTo(sx, sy + 5); x.quadraticCurveTo(sx + 6 * dir, sy + 1, sx + 12 * dir, sy); x.stroke();
  const cx = sx + 12 * dir, cy = sy + 10;
  x.beginPath(); x.moveTo(cx, sy); x.lineTo(cx, cy - 7); x.stroke();
  x.fillStyle = '#f3ead4'; x.beginPath(); x.arc(cx, cy, 7.5, 0, 7); x.fill(); x.strokeStyle = '#5a4630'; x.lineWidth = 1; x.stroke();
  iconAt(x, icon, cx, cy, 1);
}
function iconAt(x, icon, cx, cy, s) {
  if (icon === 'vinyl') { x.fillStyle = '#1b1b1f'; x.beginPath(); x.arc(cx, cy, 5.4 * s, 0, 7); x.fill(); x.fillStyle = '#e94560'; x.beginPath(); x.arc(cx, cy, 2 * s, 0, 7); x.fill(); x.fillStyle = '#fff'; x.fillRect(cx - .4, cy - .4, .8, .8); }
  else if (icon === 'cup') { x.fillStyle = '#5a3a24'; x.fillRect(cx - 3.4 * s, cy - 1.5 * s, 6 * s, 5 * s); x.strokeStyle = '#5a3a24'; x.lineWidth = 1; x.beginPath(); x.arc(cx + 3 * s, cy + 1 * s, 1.6 * s, -1.5, 1.5); x.stroke(); x.strokeStyle = 'rgba(90,58,36,.6)'; x.beginPath(); x.moveTo(cx - 1, cy - 2.5 * s); x.quadraticCurveTo(cx + 1, cy - 4 * s, cx - .5, cy - 5.5 * s); x.stroke(); }
}
function buildHouses() {
  R = rng(77);
  const c = cv(W + 60, GROUND + 4), x = X(c), ox = 20; // спрайт сдвинут на 20 px, чтобы было куда двигать параллакс
  HS.ledges = []; HS.wins = []; HS.signs = []; HS.shops = []; HS.chim = [];
  x.translate(ox, 0);
  let hx = -14;
  for (const hs of HOUSES) {
    const r = rng(hx * 13 + 5), w = hs.w, flH = hs.type === 'panel' ? 24 : 26, g0 = 30;
    const hgt = 10 + g0 + (hs.fl - 1) * flH + 8, top = GROUND - hgt;
    // стена
    if (hs.type === 'brick') brickWall(x, hx, top, w, hgt, hs.col, r);
    else if (hs.type === 'panel') panelWall(x, hx, top, w, hgt, hs.col, r, flH);
    else plasterWall(x, hx, top, w, hgt, hs.col, r);
    // объём: свет слева, тень справа и к низу
    let g = x.createLinearGradient(hx, 0, hx + w, 0); g.addColorStop(0, 'rgba(255,255,255,.12)'); g.addColorStop(.12, 'rgba(255,255,255,0)'); g.addColorStop(.88, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.2)');
    x.fillStyle = g; x.fillRect(hx, top, w, hgt);
    g = x.createLinearGradient(0, top, 0, GROUND); g.addColorStop(0, 'rgba(255,255,255,.06)'); g.addColorStop(1, 'rgba(0,0,0,.14)'); x.fillStyle = g; x.fillRect(hx, top, w, hgt);
    // цоколь
    x.fillStyle = hs.type === 'brick' ? '#5d5650' : '#7a746c'; x.fillRect(hx, GROUND - 10, w, 10);
    x.fillStyle = 'rgba(0,0,0,.2)'; for (let xx = hx; xx < hx + w; xx += 14) x.fillRect(xx, GROUND - 10, 1, 10); x.fillRect(hx, GROUND - 10, w, 1);
    // карниз с сухариками
    if (hs.type !== 'panel') {
      x.fillStyle = rgb(hs.trim); x.fillRect(hx - 3, top, w + 6, 5); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(hx - 2, top + 5, w + 4, 2);
      x.fillStyle = rgb(mul(hs.trim, .9)); for (let xx = hx; xx < hx + w; xx += 4) x.fillRect(xx, top + 5, 2, 2);
      HS.ledges.push([hx - 3, top, w + 6]);
      // межэтажные тяги
      if (hs.type === 'plaster' || hs.type === 'shop') for (let f = 1; f < hs.fl; f++) { const yy = GROUND - 10 - g0 - (f - 1) * flH; x.fillStyle = rgb(hs.trim, .8); x.fillRect(hx, yy - 2, w, 2); x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(hx, yy, w, 1); }
    }
    // окна этажей
    const nCol = Math.max(2, Math.floor((w - 8) / (hs.type === 'panel' ? 19 : 21)));
    const ww = hs.type === 'panel' ? 12 : 12.5, wh = hs.type === 'panel' ? 14 : 17;
    const stepX = (w - 8) / nCol;
    for (let f = 1; f < hs.fl; f++) {
      const fy = GROUND - 10 - g0 - f * flH + 5;
      for (let i = 0; i < nCol; i++) {
        const wx = hx + 4 + stepX * i + (stepX - ww) / 2;
        const curt = pick(['side', 'side', 'tul', 'blind', 'half', '', 'side']);
        drawWindow(x, wx, fy, ww, wh, { trim: hs.type === 'panel' ? null : hs.trim, col: hs.col, arch: hs.type === 'brick', ped: hs.type === 'plaster' && f === 1, curt, cc: pick(CURT), pots: r() < .22, ac: hs.type !== 'plaster' && r() < .12, frame: hs.type === 'panel' ? [236, 236, 232] : hs.type === 'brick' && r() < .3 ? [120, 74, 50] : null, noTrim: hs.type === 'brick' }, r);
        if (hs.type === 'plaster' && hs.shut) { // ставни
          x.fillStyle = rgb(hs.shut); x.fillRect(wx - 5, fy, 4, wh); x.fillRect(wx + ww + 1, fy, 4, wh);
          x.fillStyle = 'rgba(0,0,0,.25)'; for (let yy = fy + 1; yy < fy + wh; yy += 2) { x.fillRect(wx - 5, yy, 4, .6); x.fillRect(wx + ww + 1, yy, 4, .6); }
        }
      }
      // балконы
      if (hs.type === 'panel') for (let i = 0; i < nCol; i += 2) balcony(x, hx + 4 + stepX * i + 1, fy + wh + 3, stepX * 2 - 4, 'panel', r);
      if (hs.type === 'plaster' && f >= 2 && f % 2 === 0) { const i = Math.floor(nCol / 2) - (nCol % 2 ? 0 : 1); balcony(x, hx + 4 + stepX * i - 2, fy + wh + 3, stepX * (nCol % 2 ? 1 : 2) + 4, 'iron', r); }
    }
    // первый этаж
    const gy = GROUND - 10 - g0;
    if (hs.shop) {
      const sx = hx + 6, sw = w - 32;
      x.fillStyle = '#2c2a30'; x.fillRect(sx - 2, gy + 3, sw + 4, g0 - 2);
      const sg = x.createLinearGradient(sx, gy, sx + sw, gy + g0); sg.addColorStop(0, '#9db7cc'); sg.addColorStop(.5, '#5d7389'); sg.addColorStop(1, '#2f3c4c');
      x.fillStyle = sg; x.fillRect(sx, gy + 5, sw, g0 - 6);
      // товар в витрине
      if (hs.shop === 'vinyl') for (let i = 0; i < 5; i++) { x.fillStyle = `hsl(${i * 67 + 10} 60% 55%)`; x.fillRect(sx + 3 + i * (sw - 6) / 5, gy + 14, (sw - 10) / 5, (sw - 10) / 5); x.fillStyle = '#111'; x.beginPath(); x.arc(sx + 3 + i * (sw - 6) / 5 + (sw - 10) / 10, gy + 13, (sw - 10) / 11, Math.PI, 0); x.fill(); }
      else for (let i = 0; i < 3; i++) { x.fillStyle = '#6a4a30'; x.fillRect(sx + 4 + i * (sw - 8) / 3, gy + 20, 2, 9); x.fillRect(sx + i * (sw - 8) / 3, gy + 19, 10, 1.6); x.fillStyle = '#f3efe6'; x.fillRect(sx + 3 + i * (sw - 8) / 3, gy + 16, 3, 3); }
      x.fillStyle = 'rgba(255,255,255,.3)'; x.beginPath(); x.moveTo(sx + 3, gy + g0 - 3); x.lineTo(sx + sw * .4, gy + 6); x.lineTo(sx + sw * .5, gy + 6); x.lineTo(sx + 8, gy + g0 - 3); x.fill();
      x.fillStyle = rgb(hs.trim); x.fillRect(sx - 2, gy + 3, sw + 4, 1.6); x.fillRect(sx + sw / 2, gy + 4, 1.2, g0 - 4);
      // дверь
      const dx = hx + w - 22; x.fillStyle = '#3a2a22'; x.fillRect(dx, gy + 4, 13, g0 - 4); x.fillStyle = '#7c9ab4'; x.fillRect(dx + 2, gy + 6, 9, 12); x.fillStyle = '#d9b44a'; x.fillRect(dx + 10, gy + 18, 1.5, 3);
      // маркиза в полоску с фестонами
      const aw = sw + 10, ax = sx - 5, ay = gy - 2, cols = hs.shop === 'vinyl' ? ['#c8363d', '#f4efe6'] : ['#2f6e4e', '#f4efe6'];
      for (let i = 0; i < aw; i += 5) {
        x.fillStyle = cols[(i / 5) % 2 | 0];
        x.beginPath(); x.moveTo(ax + i + 2, ay); x.lineTo(ax + i + 7, ay); x.lineTo(ax + i + 6, ay + 9); x.lineTo(ax + i, ay + 9); x.fill();
        x.beginPath(); x.arc(ax + i + 3, ay + 9, 2.5, 0, Math.PI); x.fill();
      }
      x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(ax, ay + 12, aw, 3);
      HS.ledges.push([ax, ay, aw + 2]);
      HS.shops.push({ x: sx, y: gy + 5, w: sw, h: g0 - 6, col: hs.shop === 'vinyl' ? [255, 190, 230] : [255, 214, 150] });
      if (hs.sign) hangSign(x, hs.sign > 0 ? hx + w : hx, gy - 16, hs.shop === 'vinyl' ? 'vinyl' : 'cup', hs.sign);
    } else {
      // подъезд: дверь, козырёк, табличка с номером, лампа
      const dx = hx + w / 2 - 7;
      x.fillStyle = '#4a3326'; x.fillRect(dx, gy + 6, 14, g0 - 6);
      x.fillStyle = '#5d4234'; x.fillRect(dx + 2, gy + 8, 4.5, g0 - 12); x.fillRect(dx + 7.5, gy + 8, 4.5, g0 - 12);
      x.fillStyle = '#8fb0c8'; x.fillRect(dx + 2, gy + 9, 4.5, 6); x.fillRect(dx + 7.5, gy + 9, 4.5, 6);
      x.fillStyle = '#666'; x.fillRect(dx - 4, gy + 2, 22, 2.5); x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(dx - 3, gy + 4.5, 20, 2);
      HS.ledges.push([dx - 4, gy + 2, 22]);
      x.fillStyle = '#e8e0c8'; x.fillRect(dx + 3, gy - 2, 8, 4); // плафон
      x.fillStyle = '#2d5aa0'; x.fillRect(dx + 17, gy + 8, 7, 5); x.fillStyle = '#fff'; x.fillRect(dx + 19, gy + 9.5, 1, 2); x.fillRect(dx + 21, gy + 9.5, 1.6, 2);
      HS.wins.push({ x: dx + 3, y: gy - 2, w: 8, h: 4, grp: 0, kind: 'porch' });
      // окна первого этажа по бокам
      for (const wx of [hx + 8, hx + w - 8 - 12.5]) if (Math.abs(wx - dx) > 18) drawWindow(x, wx, gy + 8, 12.5, 15, { trim: hs.type === 'panel' ? null : hs.trim, col: hs.col, curt: pick(['side', 'blind', 'tul']), cc: pick(CURT), frame: hs.type === 'panel' ? [236, 236, 232] : null, noTrim: hs.type === 'brick' }, r);
      // граффити на цоколе
      if (r() < .6) { x.strokeStyle = pick(['#e94560', '#3ac0e0', '#f2c94c', '#9b59b6']); x.lineWidth = 1.2; x.beginPath(); const gx = hx + 6 + r() * (w - 30); x.moveTo(gx, GROUND - 4); for (let i = 0; i < 6; i++) x.quadraticCurveTo(gx + i * 3 + 1.5, GROUND - 9 + (i % 2) * 6, gx + i * 3 + 3, GROUND - 5); x.stroke(); }
    }
    // крыша
    if (hs.roof === 'gable') {
      const rh = 26, rc = [128, 62, 48];
      x.fillStyle = rgb(rc); x.beginPath(); x.moveTo(hx - 5, top + 1); x.lineTo(hx + 10, top - rh); x.lineTo(hx + w - 10, top - rh); x.lineTo(hx + w + 5, top + 1); x.fill();
      for (let yy = top - rh + 3; yy < top; yy += 3.4) { // ряды черепицы
        const t = (yy - (top - rh)) / rh, x0 = hx + 10 - 15 * t, x1 = hx + w - 10 + 15 * t;
        x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(x0, yy, x1 - x0, .8);
        x.fillStyle = 'rgba(255,200,170,.14)'; for (let xx = x0 + ((yy | 0) % 2) * 2; xx < x1; xx += 4) x.fillRect(xx, yy + .8, 2.6, 1.2);
      }
      x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.moveTo(hx + w - 10, top - rh); x.lineTo(hx + w + 5, top + 1); x.lineTo(hx + w - 4, top + 1); x.fill();
      HS.ledges.push([hx + 10, top - rh, w - 20]);
      // слуховое окно
      const dx = hx + w * .38; x.fillStyle = rgb(hs.trim); x.fillRect(dx - 1, top - 17, 14, 13); x.fillStyle = rgb(rc, 1); x.beginPath(); x.moveTo(dx - 3, top - 16); x.lineTo(dx + 6, top - 24); x.lineTo(dx + 15, top - 16); x.fill();
      drawWindow(x, dx + 2, top - 15, 8, 10, { trim: null, curt: 'tul', frame: [246, 244, 238] }, r);
      chimney(x, hx + w * .72, top - rh + 4, 14, [150, 76, 58], r);
      if (r() < .8) antenna(x, hx + w * .2 + 10, top - rh + 6, r);
    } else if (hs.roof === 'mansard') {
      const rh = 22; x.fillStyle = '#566270'; x.beginPath(); x.moveTo(hx - 3, top + 1); x.lineTo(hx + 4, top - rh); x.lineTo(hx + w - 4, top - rh); x.lineTo(hx + w + 3, top + 1); x.fill();
      x.fillStyle = 'rgba(255,255,255,.12)'; for (let xx = hx; xx < hx + w; xx += 5) x.fillRect(xx, top - rh, 1, rh);
      x.fillStyle = '#3d4652'; x.fillRect(hx + 2, top - rh - 2, w - 4, 2.5); HS.ledges.push([hx + 2, top - rh - 2, w - 4]);
      for (const dx of [hx + 12, hx + w - 24]) { x.fillStyle = rgb(hs.trim); x.fillRect(dx - 2, top - 18, 15, 15); x.beginPath(); x.arc(dx + 5.5, top - 18, 7.5, Math.PI, 0); x.fill(); drawWindow(x, dx + 1, top - 17, 9, 12, { trim: null, curt: pick(['side', 'tul']), cc: pick(CURT) }, r); }
      chimney(x, hx + w / 2 - 4, top - rh, 10, [140, 80, 66], r);
    } else if (hs.type !== 'panel') {
      // плоская: парапет, трубы, антенны, тарелка, бак
      x.fillStyle = rgb(mul(hs.col, .8)); x.fillRect(hx, top - 6, w, 6); x.fillStyle = '#8a8680'; x.fillRect(hx - 1, top - 8, w + 2, 2.4); HS.ledges.push([hx - 1, top - 8, w + 2]);
      chimney(x, hx + 10, top - 6, 12, mul(hs.col, .85), r); chimney(x, hx + w - 22, top - 6, 16, mul(hs.col, .85), r);
      antenna(x, hx + w * .45, top - 8, r); dish(x, hx + w * .66, top - 14);
      if (hs.blade) { // вертикальная вывеска-лайтбокс с неоновыми значками
        const bx = hx + 2, by = GROUND - 10 - g0 - flH * 3;
        x.fillStyle = '#26232a'; x.fillRect(bx - 12, by, 11, 46); x.fillStyle = '#3a3640'; x.fillRect(bx - 11, by + 1, 9, 44); x.fillStyle = '#555'; x.fillRect(bx - 2, by + 6, 3, 2); x.fillRect(bx - 2, by + 38, 3, 2);
        HS.signs.push({ x: bx - 6.5, y: by + 4, kind: 'blade' });
      }
    } else {
      // панелька: плоская крыша, лифтовая надстройка, антенны
      x.fillStyle = '#6e6c68'; x.fillRect(hx, top - 3, w, 3); x.fillStyle = '#a8a59e'; x.fillRect(hx + w * .4, top - 14, 22, 11); x.fillStyle = '#6e6c68'; x.fillRect(hx + w * .4 - 1, top - 15, 24, 2);
      HS.ledges.push([hx, top - 3, w]); HS.ledges.push([hx + w * .4 - 1, top - 15, 24]);
      for (let i = 0; i < 3; i++) antenna(x, hx + 16 + i * 40, top - 3, r);
    }
    if (hs.type !== 'panel') drainpipe(x, hx + w - 5, top + 6, GROUND - 2);
    hs.x = hx; hs.top = top;
    hx += w + 2;
  }
  HS.day = c; HS.night = nightOf(c, .74, NIGHT); HS.ox = ox;
  // свет в окнах ночью: атлас того же размера, рисуем кусками
  const lit = cv(c.width, c.height), y = X(lit); y.translate(ox, 0);
  for (const wn of HS.wins) {
    const { x: wx, y: wy, w: ww, h: wh } = wn;
    if (wn.kind === 'porch') { const g = y.createRadialGradient(wx + 4, wy + 2, 0, wx + 4, wy + 2, 14); g.addColorStop(0, 'rgba(255,226,160,.9)'); g.addColorStop(1, 'rgba(255,226,160,0)'); y.fillStyle = g; y.fillRect(wx - 10, wy - 10, 28, 26); y.fillStyle = '#fff2c8'; y.fillRect(wx, wy, ww, wh); continue; }
    const col = wn.kind === 'cool' ? [214, 228, 255] : wn.kind === 'tv' ? [120, 160, 255] : pick([[255, 196, 110], [255, 214, 150], [255, 180, 96]]);
    // отсвет на стене под окном
    let g = y.createLinearGradient(0, wy + wh, 0, wy + wh + 9); g.addColorStop(0, rgb(col, .22)); g.addColorStop(1, rgb(col, 0)); y.fillStyle = g; y.fillRect(wx - 2, wy + wh, ww + 4, 9);
    g = y.createRadialGradient(wx + ww / 2, wy + wh * .3, 1, wx + ww / 2, wy + wh * .5, ww * .9); g.addColorStop(0, rgb(mul(col, 1.1))); g.addColorStop(1, rgb(mul(col, .62)));
    y.fillStyle = g; y.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
    // силуэты внутри
    y.fillStyle = 'rgba(40,24,20,.55)';
    if (wn.sil === 'plant') { y.beginPath(); y.arc(wx + ww * .3, wy + wh - 5, 3, 0, 7); y.fill(); y.fillRect(wx + ww * .3 - 1.5, wy + wh - 3, 3, 3); }
    else if (wn.sil === 'lamp') { y.fillRect(wx + ww * .7, wy + wh * .45, 1, wh * .5); y.beginPath(); y.moveTo(wx + ww * .7 - 3, wy + wh * .48); y.lineTo(wx + ww * .7 + 3, wy + wh * .48); y.lineTo(wx + ww * .7 + 2, wy + wh * .3); y.lineTo(wx + ww * .7 - 2, wy + wh * .3); y.fill(); }
    else if (wn.sil === 'cat') { y.beginPath(); y.ellipse(wx + ww * .35, wy + wh - 3.5, 3, 2.5, 0, 0, 7); y.arc(wx + ww * .35 + 2.6, wy + wh - 6.5, 1.8, 0, 7); y.fill(); y.beginPath(); y.moveTo(wx + ww * .35 + 1.4, wy + wh - 7.6); y.lineTo(wx + ww * .35 + 1.8, wy + wh - 9.4); y.lineTo(wx + ww * .35 + 2.6, wy + wh - 8); y.moveTo(wx + ww * .35 + 3.2, wy + wh - 8); y.lineTo(wx + ww * .35 + 3.8, wy + wh - 9.4); y.lineTo(wx + ww * .35 + 4.2, wy + wh - 7.4); y.fill(); }
    else if (wn.sil === 'man') { y.beginPath(); y.arc(wx + ww * .6, wy + wh * .42, 2, 0, 7); y.fill(); y.fillRect(wx + ww * .6 - 2.6, wy + wh * .52, 5.2, wh * .5); }
    // шторы на просвет
    const cc = wn.cc || [200, 180, 150];
    if (wn.ct === 'side') { y.fillStyle = rgb(mixA(cc, col, .35), .92); y.fillRect(wx + 1, wy + 1, ww * .26, wh - 2); y.fillRect(wx + ww * .74 - 1, wy + 1, ww * .26, wh - 2); }
    else if (wn.ct === 'tul') { y.fillStyle = rgb(mul(col, 1.05), .45); y.fillRect(wx + 1, wy + 1, ww - 2, wh * .62); }
    else if (wn.ct === 'blind') { for (let yy = wy + 1; yy < wy + wh * .7; yy += 2) { y.fillStyle = rgb(mul(col, .75), .9); y.fillRect(wx + 1, yy, ww - 2, 1.2); } }
    else if (wn.ct === 'half') { y.fillStyle = rgb(mixA(cc, col, .3), .9); y.fillRect(wx + 1, wy + 1, ww - 2, wh * .3); }
    // рама поверх, тёмная против света
    y.fillStyle = 'rgba(40,34,40,.9)';
    y.fillRect(wx, wy, ww, 1.2); y.fillRect(wx, wy + wh - 1.2, ww, 1.2); y.fillRect(wx, wy, 1.2, wh); y.fillRect(wx + ww - 1.2, wy, 1.2, wh);
    y.fillRect(wx + ww / 2 - .6, wy, 1.2, wh); y.fillRect(wx, wy + wh * .32, ww, 1);
  }
  for (const s of HS.shops) { // витрины светятся
    const g = y.createLinearGradient(0, s.y, 0, s.y + s.h); g.addColorStop(0, rgb(s.col, .9)); g.addColorStop(1, rgb(mul(s.col, .7), .9));
    y.fillStyle = g; y.fillRect(s.x, s.y, s.w, s.h);
    y.fillStyle = 'rgba(40,30,40,.5)'; y.fillRect(s.x + s.w / 2, s.y, 1.2, s.h); for (let i = 0; i < 4; i++) y.fillRect(s.x + 3 + i * s.w / 4, s.y + s.h * .45, s.w / 6, s.h * .55);
  }
  HS.lit = lit;
  for (const wn of HS.wins) wn.on = wn.grp === 0;
  // снег на карнизах, подоконниках, крышах
  const sn = cv(c.width, c.height), z = X(sn); z.translate(ox, 0);
  for (const [lx, ly, lw] of HS.ledges) {
    z.fillStyle = 'rgba(248,250,255,.96)';
    z.beginPath(); z.moveTo(lx - .5, ly + .5);
    for (let xx = 0; xx <= lw + 1; xx += 3) z.lineTo(lx + xx, ly - 1.4 - Math.sin(xx * .7 + lx) * .7 - (xx > 2 && xx < lw - 2 ? 1 : 0));
    z.lineTo(lx + lw + .5, ly + .8); z.closePath(); z.fill();
    z.fillStyle = 'rgba(180,196,220,.5)'; z.fillRect(lx, ly + .2, lw, .7);
  }
  HS.snow = sn;
}
// неоновая вывеска: значки пластинки и ноты, свечение — несколько обводок с убывающей яркостью (без shadowBlur в кадре)
function buildNeon() {
  const c = cv(40, 64), x = X(c), cx = 20;
  const draw = (lw, a) => {
    x.lineWidth = lw; x.lineCap = 'round';
    x.strokeStyle = `rgba(255,96,210,${a})`; x.beginPath(); x.arc(cx, 18, 9, 0, 7); x.stroke(); x.beginPath(); x.arc(cx, 18, 2.5, 0, 7); x.stroke();
    x.strokeStyle = `rgba(80,230,255,${a})`; x.beginPath(); x.moveTo(cx + 3, 34); x.lineTo(cx + 3, 50); x.moveTo(cx + 3, 34); x.lineTo(cx + 9, 36); x.stroke();
    x.beginPath(); x.ellipse(cx - .5, 50, 4, 3, -.4, 0, 7); x.stroke();
  };
  draw(9, .05); draw(6, .09); draw(4, .18); draw(2, .9); draw(.8, 1);
  HS.neon = c;
  const off = cv(40, 64), y = X(off); y.lineWidth = 1.6; y.strokeStyle = 'rgba(120,110,130,.9)';
  y.beginPath(); y.arc(cx, 18, 9, 0, 7); y.stroke(); y.beginPath(); y.arc(cx, 18, 2.5, 0, 7); y.stroke(); y.beginPath(); y.moveTo(cx + 3, 34); y.lineTo(cx + 3, 50); y.lineTo(cx + 9, 36); y.stroke(); y.beginPath(); y.ellipse(cx - .5, 50, 4, 3, -.4, 0, 7); y.stroke();
  HS.neonOff = off;
}

/* ============ тротуар, бордюр, асфальт ============ */
const ST = { day: null, night: null, wet: null, snow: null, puddles: [] };
function buildStreet() {
  R = rng(91);
  const top = GROUND - 2, c = cv(W, H - top), x = X(c);
  x.translate(0, -top);
  // тротуар: плитка рядами, дальние ряды мельче (перспектива сверху)
  x.fillStyle = '#a49e94'; x.fillRect(0, GROUND - 2, W, CURB - GROUND + 2);
  let yy = GROUND, row = 0;
  for (const rh of [5, 6, 7, 8, 10]) {
    const sw = 14 + row * 3;
    for (let xx = -((row % 2) * sw / 2); xx < W; xx += sw) {
      const f = .9 + R() * .16; x.fillStyle = rgb([164 * f, 158 * f, 148 * f]); x.fillRect(xx + .6, yy + .6, sw - 1.2, rh - 1.2);
      if (R() < .08) { x.fillStyle = 'rgba(60,50,40,.18)'; x.beginPath(); x.ellipse(xx + sw * R(), yy + rh / 2, 2.5, 1, 0, 0, 7); x.fill(); }
      if (R() < .04) { x.strokeStyle = 'rgba(40,36,32,.4)'; x.lineWidth = .6; x.beginPath(); x.moveTo(xx + 2, yy + 1); x.lineTo(xx + sw * .5, yy + rh * .6); x.lineTo(xx + sw - 2, yy + rh - 1); x.stroke(); }
    }
    yy += rh; row++;
  }
  let g = x.createLinearGradient(0, GROUND, 0, GROUND + 8); g.addColorStop(0, 'rgba(0,0,0,.28)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, GROUND, W, 8); // тень от домов
  // бордюр: светлая верхняя грань, тёмная лицевая
  x.fillStyle = '#c4c0b8'; x.fillRect(0, CURB, W, 4); x.fillStyle = '#8e8a84'; x.fillRect(0, CURB + 4, W, 6);
  x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(0, CURB, W, .8);
  for (let xx = 0; xx < W; xx += 36 + R() * 8) { x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(xx, CURB, 1, 10); }
  // асфальт: основа, зерно, заплатки, трещины, колея
  x.fillStyle = '#56585e'; x.fillRect(0, ROAD, W, H - ROAD);
  g = x.createLinearGradient(0, ROAD, 0, H); g.addColorStop(0, 'rgba(0,0,0,.25)'); g.addColorStop(.15, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(255,255,255,.03)'); x.fillStyle = g; x.fillRect(0, ROAD, W, H - ROAD);
  for (let i = 0; i < 3; i++) { const px = R() * W, pw = 40 + R() * 60, py = ROAD + 14 + R() * 60, ph = 8 + R() * 10; x.fillStyle = 'rgba(30,30,34,.14)'; x.fillRect(px, py, pw, ph); x.strokeStyle = 'rgba(20,20,22,.22)'; x.lineWidth = .6; x.strokeRect(px, py, pw, ph); }
  for (let i = 0; i < 2600; i++) { x.fillStyle = R() < .5 ? 'rgba(0,0,0,.18)' : 'rgba(255,255,255,.08)'; x.fillRect(R() * W, ROAD + R() * (H - ROAD), 1, 1); }
  for (const ly of [394, 420]) { g = x.createLinearGradient(0, ly - 6, 0, ly + 6); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.5, 'rgba(0,0,0,.16)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, ly - 6, W, 12); }
  x.strokeStyle = 'rgba(25,25,28,.55)'; x.lineWidth = .7;
  for (let i = 0; i < 6; i++) { let px = R() * W, py = ROAD + 8 + R() * 80; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 5; k++) { px += 4 + R() * 8; py += (R() - .5) * 5; x.lineTo(px, py); } x.stroke(); }
  // лоток у бордюра и решётка ливнёвки
  x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(0, ROAD, W, 4);
  x.fillStyle = '#2a2a2c'; x.fillRect(254, ROAD, 18, 5); x.fillStyle = '#4a4a4e'; for (let i = 0; i < 6; i++) x.fillRect(255 + i * 3, ROAD + .5, 1.4, 4);
  // разметка: стёртые штрихи
  for (let xx = 0; xx < W; xx += 60) for (let k = 0; k < 30; k += 1.5) { x.fillStyle = `rgba(236,234,220,${.55 + R() * .35})`; if (R() > .08) x.fillRect(xx + k, 412, 1.6, 3.5); }
  // люк
  x.fillStyle = '#3a3a3e'; x.beginPath(); x.ellipse(372, 446, 15, 5.5, 0, 0, 7); x.fill();
  x.strokeStyle = '#5c5c60'; x.lineWidth = 1; x.beginPath(); x.ellipse(372, 446, 12, 4.4, 0, 0, 7); x.stroke(); x.beginPath(); x.ellipse(372, 446, 7, 2.6, 0, 0, 7); x.stroke();
  // мелочи на тротуаре: гидрант, урна, скамейка, велостойка с велосипедом
  const hyd = 312; x.fillStyle = '#c0392b'; x.fillRect(hyd - 3, 344, 6, 11); x.fillRect(hyd - 5, 348, 10, 2.4); x.beginPath(); x.arc(hyd, 344, 3.4, Math.PI, 0); x.fill(); x.fillStyle = 'rgba(255,255,255,.4)'; x.fillRect(hyd - 2, 345, 1, 9);
  x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.ellipse(hyd + 2, 355, 6, 1.6, 0, 0, 7); x.fill();
  const bin = 398; x.fillStyle = '#2f4f3a'; x.fillRect(bin - 4, 348, 8, 11); x.fillStyle = '#3f6a4e'; x.fillRect(bin - 5, 346, 10, 2.5); x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(bin - 3, 349, 1, 9);
  const bx = 252; x.fillStyle = '#3a2a20'; x.fillRect(bx, 343, 2, 7); x.fillRect(bx + 26, 343, 2, 7);
  x.fillStyle = '#8b5a36'; for (let i = 0; i < 3; i++) x.fillRect(bx - 2, 336 + i * 2.6, 32, 1.8); x.fillRect(bx - 2, 343, 32, 2);
  x.strokeStyle = '#8a8d94'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(364, 354); x.lineTo(364, 344); x.quadraticCurveTo(369, 338, 374, 344); x.lineTo(374, 354); x.stroke();
  x.strokeStyle = '#2b2b2e'; x.lineWidth = 1; x.beginPath(); x.arc(362, 350, 5, 0, 7); x.arc(378, 350, 5, 0, 7); x.stroke();
  x.strokeStyle = '#2f7fbf'; x.lineWidth = 1.3; x.beginPath(); x.moveTo(362, 350); x.lineTo(368, 343); x.lineTo(376, 343); x.lineTo(378, 350); x.moveTo(368, 343); x.lineTo(370, 350); x.lineTo(376, 343); x.stroke();
  x.fillStyle = '#222'; x.fillRect(366, 341, 4, 1.4); x.fillRect(375, 341, 3, 1);
  // приствольная решётка у дерева
  x.fillStyle = '#3d3026'; x.fillRect(TREE.x - 13, 351, 26, 7); x.strokeStyle = '#2b2b2e'; x.lineWidth = .8; for (let i = 0; i < 7; i++) { x.beginPath(); x.moveTo(TREE.x - 13 + i * 4.3, 351); x.lineTo(TREE.x - 13 + i * 4.3, 358); x.stroke(); }
  x.strokeRect(TREE.x - 13, 351, 26, 7);
  ST.day = c; ST.night = nightOf(c, .7, NIGHT); ST.top = top;
  // мокрый асфальт: темнее и глянец
  const wet = cv(W, H - top), y = X(wet); y.translate(0, -top);
  y.fillStyle = 'rgba(10,14,24,.35)'; y.fillRect(0, GROUND, W, H - GROUND);
  ST.puddles = [[300, 432, 34, 5], [150, 398, 26, 4], [420, 405, 22, 3.5], [250, 360, 14, 2.4]];
  ST.wet = wet;
  // снег вдоль домов, на бордюре, обочина в каше
  const sn = cv(W, H - top), z = X(sn); z.translate(0, -top);
  z.fillStyle = 'rgba(246,248,255,.95)';
  z.beginPath(); z.moveTo(0, GROUND + 7); for (let xx = 0; xx <= W; xx += 6) z.lineTo(xx, GROUND + 3 + Math.sin(xx * .13) * 2.2); z.lineTo(W, GROUND - 1); z.lineTo(0, GROUND - 1); z.fill();
  z.beginPath(); z.moveTo(0, CURB + 3); for (let xx = 0; xx <= W; xx += 5) z.lineTo(xx, CURB - 2 - Math.abs(Math.sin(xx * .09)) * 3); z.lineTo(W, CURB + 4); z.fill();
  z.fillStyle = 'rgba(200,206,214,.7)'; z.fillRect(0, CURB + 4, W, 6);
  z.fillStyle = 'rgba(214,218,226,.55)'; z.beginPath(); z.moveTo(0, ROAD + 3); for (let xx = 0; xx <= W; xx += 7) z.lineTo(xx, ROAD + 6 + Math.sin(xx * .2) * 2); z.lineTo(W, ROAD); z.lineTo(0, ROAD); z.fill();
  z.fillStyle = 'rgba(246,248,255,.75)'; for (let i = 0; i < 160; i++) z.fillRect(R() * W, GROUND + 6 + R() * 28, 2, 1.2);
  z.fillStyle = 'rgba(246,248,255,.95)'; z.fillRect(250, 334, 32, 2); z.fillRect(393, 345, 10, 2);
  ST.snow = sn;
}

/* ============ фонарь ============ */
const LAMP = { x: 322, base: 356, top: 232, day: null, on: null };
function buildLamp() {
  const w = 30, h = LAMP.base - LAMP.top + 16, mk = lit => {
    const c = cv(w, h), x = X(c), cx = w / 2, b = h - 2, iron = '#1f2228', hi = 'rgba(160,170,190,.5)';
    // основание-тумба с кольцами
    x.fillStyle = iron; x.beginPath(); x.moveTo(cx - 6, b); x.lineTo(cx - 4, b - 14); x.lineTo(cx + 4, b - 14); x.lineTo(cx + 6, b); x.fill();
    x.fillRect(cx - 7, b - 2, 14, 2); x.fillRect(cx - 5, b - 15, 10, 2); x.fillStyle = hi; x.fillRect(cx - 3, b - 13, 1, 11);
    // столб с каннелюрами и муфтой
    x.fillStyle = iron; x.fillRect(cx - 2, 26, 4, b - 40);
    x.fillStyle = hi; x.fillRect(cx - 1.2, 28, .8, b - 44);
    x.fillStyle = iron; x.fillRect(cx - 3.5, 60, 7, 3); x.fillRect(cx - 3, 26, 6, 3);
    // кованые завитки под фонарём
    x.strokeStyle = iron; x.lineWidth = 1.2; x.beginPath(); x.moveTo(cx, 30); x.bezierCurveTo(cx - 8, 30, cx - 9, 38, cx - 4, 38); x.moveTo(cx, 30); x.bezierCurveTo(cx + 8, 30, cx + 9, 38, cx + 4, 38); x.stroke();
    // фонарь: низ, стёкла трапецией, крыша, шпиль
    x.fillStyle = iron; x.fillRect(cx - 5, 22, 10, 4);
    const glass = x.createLinearGradient(cx - 8, 0, cx + 8, 0);
    if (lit) { glass.addColorStop(0, '#ffd88a'); glass.addColorStop(.5, '#fffbe6'); glass.addColorStop(1, '#ffcf78'); }
    else { glass.addColorStop(0, '#9fb0c0'); glass.addColorStop(.4, '#dfe8f0'); glass.addColorStop(1, '#7d8da0'); }
    x.fillStyle = glass; x.beginPath(); x.moveTo(cx - 5, 22); x.lineTo(cx - 8, 9); x.lineTo(cx + 8, 9); x.lineTo(cx + 5, 22); x.fill();
    x.strokeStyle = iron; x.lineWidth = 1; x.beginPath(); x.moveTo(cx, 9); x.lineTo(cx, 22); x.moveTo(cx - 5, 22); x.lineTo(cx - 8, 9); x.lineTo(cx + 8, 9); x.lineTo(cx + 5, 22); x.stroke();
    x.fillStyle = iron; x.beginPath(); x.moveTo(cx - 10, 9); x.lineTo(cx, 2); x.lineTo(cx + 10, 9); x.fill(); x.fillRect(cx - 1, -1, 2, 4); x.beginPath(); x.arc(cx, 0, 1.6, 0, 7); x.fill();
    x.fillStyle = hi; x.fillRect(cx - 9, 8, 18, .8);
    return c;
  };
  LAMP.day = mk(false); LAMP.on = mk(true); LAMP.w = w; LAMP.h = h;
  // световой конус
  const cH = 120, c = cv(130, cH), x = X(c);
  const g = x.createLinearGradient(0, 0, 0, cH); g.addColorStop(0, 'rgba(255,220,150,.42)'); g.addColorStop(1, 'rgba(255,220,150,0)');
  x.fillStyle = g; x.beginPath(); x.moveTo(58, 0); x.lineTo(72, 0); x.lineTo(130, cH); x.lineTo(0, cH); x.fill();
  LAMP.cone = c;
}

/* ============ дерево: ветви один раз, крона из шевелящихся пучков листвы ============ */
const TREE = { nightA: .7, x: 432, base: 356, h: 200, segs: [], tips: [], spr: null, sprN: null, snow: null, clusters: [], cache: {}, lights: [] };
const NEAR = { nightA: .8, segs: [], clusters: [], spr: null, sprN: null, snow: null, cache: {} };
function grow(out, tips, x0, y0, ang, len, wid, depth, max, r, tipDepth) {
  const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
  out.push([x0, y0, x1, y1, wid, wid * .66, depth]);
  if (depth >= max) { tips.push([x1, y1, depth]); return; }
  if (depth >= tipDepth) tips.push([(x0 + x1) / 2, (y0 + y1) / 2, depth]);
  const n = depth < 1 ? 3 : 2 + (r() < .4 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const spread = depth < 1 ? .55 : .48, a = ang + (n === 1 ? 0 : (i / (n - 1) - .5) * 2 * spread) + (r() - .5) * .35;
    grow(out, tips, x1, y1, a - (a + Math.PI / 2) * .06, len * (.66 + r() * .14), wid * .64, depth + 1, max, r, tipDepth);
  }
}
function drawSegs(x, segs, bark, light) {
  for (const [x0, y0, x1, y1, w0, w1] of segs) {
    const a = Math.atan2(y1 - y0, x1 - x0), nx = -Math.sin(a), ny = Math.cos(a);
    x.fillStyle = bark; x.beginPath();
    x.moveTo(x0 + nx * w0 / 2, y0 + ny * w0 / 2); x.lineTo(x1 + nx * w1 / 2, y1 + ny * w1 / 2); x.lineTo(x1 - nx * w1 / 2, y1 - ny * w1 / 2); x.lineTo(x0 - nx * w0 / 2, y0 - ny * w0 / 2); x.fill();
    x.beginPath(); x.arc(x1, y1, w1 / 2, 0, 7); x.fill();
    if (w0 > 2) { x.strokeStyle = light; x.lineWidth = Math.max(.6, w0 * .22); x.beginPath(); x.moveTo(x0 - nx * w0 * .25, y0 - ny * w0 * .25); x.lineTo(x1 - nx * w1 * .25, y1 - ny * w1 * .25); x.stroke(); }
  }
}
function drawSnowSegs(x, segs) {
  x.strokeStyle = 'rgba(250,252,255,.95)'; x.lineCap = 'round';
  for (const [x0, y0, x1, y1, w0, w1, d] of segs) {
    if (d > 4 || Math.abs(x1 - x0) < Math.abs(y1 - y0) * .35) continue;
    x.lineWidth = Math.min(2.4, w1 * .5 + .8); x.beginPath(); x.moveTo(x0, y0 - w0 * .45); x.lineTo(x1, y1 - w1 * .45); x.stroke();
  }
}
function buildTree() {
  const r = rng(303), segs = [], tips = [];
  // ствол с корневым наплывом и лёгким изгибом
  segs.push([0, 0, -2, -56, 15, 12, 0]); segs.push([-2, -56, 1, -96, 12, 10, 0]);
  grow(segs, tips, 1, -96, -Math.PI / 2 - .05, 42, 10, 1, 6, r, 3);
  TREE.segs = segs; TREE.tips = tips;
  const pad = 80, w = 200, h = TREE.h + 30, ox = w / 2, oy = h - 6;
  const c = cv(w, h), x = X(c); x.translate(ox, oy);
  x.fillStyle = '#3d2a1e'; x.beginPath(); x.moveTo(-12, 0); x.quadraticCurveTo(-7, -6, -7, -16); x.lineTo(7, -16); x.quadraticCurveTo(7, -6, 13, 0); x.fill();
  drawSegs(x, segs, '#46322a', 'rgba(140,110,90,.45)');
  x.strokeStyle = 'rgba(20,12,8,.35)'; x.lineWidth = .7; // кора
  for (let i = 0; i < 14; i++) { const yy = -8 - r() * 86, xx = -5 + r() * 9; x.beginPath(); x.moveTo(xx, yy); x.lineTo(xx + (r() - .5) * 2, yy - 6 - r() * 8); x.stroke(); }
  TREE.spr = c; TREE.sprN = nightOf(c, .6, NIGHT); TREE.ox = ox; TREE.oy = oy;
  const sn = cv(w, h), z = X(sn); z.translate(ox, oy); drawSnowSegs(z, segs); TREE.snow = sn;
  // пучки листвы: по концам и в глубине кроны
  TREE.clusters = crownClusters(tips, r, 30, 500, [14, 22]);
  // гирлянда зимой: точки вдоль ветвей
  for (const s of segs) if (s[6] >= 1 && s[6] <= 3) for (let k = .2; k < 1; k += .3) TREE.lights.push([lerp(s[0], s[2], k), lerp(s[1], s[3], k), r() * 6.3, (r() * 4) | 0]);
}
function buildNear() {
  const r = rng(808), segs = [], tips = [];
  // ветка с ближнего к нам дерева: заходит сверху слева
  grow(segs, tips, 0, 0, .3, 64, 9, 2, 5, r, 3);
  NEAR.segs = segs;
  const w = 260, h = 140, ox = 10, oy = 14, c = cv(w, h), x = X(c); x.translate(ox, oy);
  drawSegs(x, segs, '#2e2019', 'rgba(110,86,70,.4)');
  NEAR.spr = c; NEAR.sprN = nightOf(c, .75, NIGHT); NEAR.ox = ox; NEAR.oy = oy;
  const sn = cv(w, h), z = X(sn); z.translate(ox, oy); drawSnowSegs(z, segs); NEAR.snow = sn;
  NEAR.clusters = [];
  for (const sg of segs) if (sg[6] >= 3) for (const k of [.3, .65, 1]) NEAR.clusters.push({ x: lerp(sg[0], sg[2], k) + (r() - .5) * 8, y: lerp(sg[1], sg[3], k) + (r() - .5) * 8, r: 11 + r() * 8, seed: 900 + NEAR.clusters.length, back: r() < .35, ph: r() * 6.3 });
  NEAR.clusters.sort((a, b) => (b.back - a.back));
}
// палитры листвы по сезонам: [тёмная глубина, основной, светлый край]
const LEAF = {
  spring: [[56, 110, 52], [104, 170, 78], [170, 214, 120]],
  summer: [[34, 84, 42], [62, 128, 64], [118, 176, 92]],
  autumn: [[150, 62, 30], [214, 120, 44], [246, 190, 80]]
};
function clusterSprite(cache, cl, season, night) {
  const key = cl.seed + season + (night ? 'n' : '');
  if (cache[key]) return cache[key];
  const r = rng(cl.seed), S = Math.ceil(cl.r * 2 + 10), c = cv(S, S), x = X(c), o = S / 2, P = LEAF[season];
  // плотная тень внутри, чтобы не просвечивало
  let g = x.createRadialGradient(o + 2, o + 3, 0, o, o, cl.r * .7); g.addColorStop(0, rgb(mul(P[0], .7))); g.addColorStop(.85, rgb(P[0], .95)); g.addColorStop(1, rgb(P[0], 0));
  x.fillStyle = g; x.beginPath(); x.arc(o, o, cl.r * .7, 0, 7); x.fill();
  const n = Math.round(cl.r * cl.r * .75);
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, d = Math.pow(r(), .65) * cl.r * 1.02, lx = o + Math.cos(a) * d, ly = o + Math.sin(a) * d * .9;
    const lit = cl0(((o - lx) + (o - ly)) / (cl.r * 2) + .5 + (r() - .5) * .3); // свет сверху слева
    let col = lit < .45 ? mixA(P[0], P[1], lit / .45) : mixA(P[1], P[2], (lit - .45) / .55);
    if (season === 'autumn' && r() < .2) col = pick([[196, 52, 36], [232, 196, 64], [120, 130, 52]]);
    x.fillStyle = rgb(col); x.save(); x.translate(lx, ly); x.rotate(r() * 6.28); x.beginPath(); x.ellipse(0, 0, 3, 1.7, 0, 0, 7); x.fill(); x.restore();
  }
  if (season === 'spring') for (let i = 0; i < n / 6; i++) { // цветки
    const a = r() * 6.28, d = Math.sqrt(r()) * cl.r * .9; x.fillStyle = r() < .5 ? '#fff4f8' : '#ffc4d8'; x.beginPath(); x.arc(o + Math.cos(a) * d, o + Math.sin(a) * d, 1.2, 0, 7); x.fill();
  }
  return (cache[key] = night ? nightOf(clusterSprite(cache, cl, season, false), .62, NIGHT) : c);
}
// крона: пучки заполняют эллипс вокруг концов веток, часть позади веток (темнее)
function crownClusters(tips, r, n, seed, rad) {
  const pts = tips.filter(t => t[2] >= 3);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 + 4, rx = (x1 - x0) / 2 + 4, ry = (y1 - y0) / 2 + 2, out = [];
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, d = Math.pow(r(), .55);
    out.push({ x: cx + Math.cos(a) * rx * d, y: cy + Math.sin(a) * ry * d, r: rad[0] + r() * (rad[1] - rad[0]), seed: seed + i, back: r() < .42, ph: r() * 6.3 });
  }
  for (let i = 0; i < pts.length; i += 3) out.push({ x: pts[i][0], y: pts[i][1], r: rad[0] * .8 + r() * 5, seed: seed + 100 + i, back: false, ph: r() * 6.3 });
  return out.sort((a, b) => (b.back - a.back) || (a.y - b.y));
}
function cl0(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

/* ============ состояние и кадр ============ */
let built = false, T = 0;
const SEASON = { cur: '', prev: '', mix: 1 };
function seasonNow(MO) {
  if (MO.snow > .5) return 'winter';
  if (MO.leaves > .5) return 'autumn';
  const f = window.RoomStreet && RoomStreet.season;
  if (f && (f === 'winter' || LEAF[f])) return f;
  const m = new Date().getMonth();
  return m === 11 || m < 2 ? 'winter' : m < 5 ? 'spring' : m < 8 ? 'summer' : 'autumn';
}
function build() {
  if (built) return;
  built = true;
  buildStars(); buildMoon(moonPhase(new Date())); buildSun(); buildClouds(); buildFar();
  buildHouses(); buildNeon(); buildStreet(); buildLamp(); buildTree(); buildNear();
}
const SMOKE = [];
const BIRDS = { list: [], next: 8 }, PLANE = { p: null, next: 20 };

function drawSky(c, e) {
  const { MO, t } = e, dark = e.dark, nk = cl(dark / .6), px = e.par[0], py = e.par[1];
  // небо: три точки и светлая полоса у горизонта
  const g = c.createLinearGradient(0, 0, 0, GROUND);
  g.addColorStop(0, rgb(MO.sky1)); g.addColorStop(.55, rgb(mixA(MO.sky1, MO.sky2, .62))); g.addColorStop(.9, rgb(MO.sky2)); g.addColorStop(1, rgb(mixA(MO.sky2, [255, 236, 200], .22 * (1 - MO.rain))));
  c.fillStyle = g; c.fillRect(0, 0, W, GROUND + 2);
  const sx = px * 10 - 20, sy = py * 4;
  if (MO.stars > .05) {
    c.globalAlpha = MO.stars * (1 - MO.rain * .8);
    if (MO.neon < .5) { c.globalAlpha *= .9; c.drawImage(SKY.milky, sx, sy); c.globalAlpha = MO.stars * (1 - MO.rain * .8); }
    c.drawImage(SKY.stars, sx, sy);
    if (!e.low) for (const s of SKY.twk) {
      const a = .45 + .55 * Math.sin(t * s.f + s.p);
      c.globalAlpha = MO.stars * (1 - MO.rain * .8) * a; c.fillStyle = `rgb(${s.c})`;
      c.fillRect(s.x + sx - s.r / 2, s.y + sy - s.r / 2, s.r, s.r);
      if (s.r > 1.4 && a > .8) { c.globalAlpha *= .5; c.fillRect(s.x + sx - 3, s.y + sy - .3, 6, .6); c.fillRect(s.x + sx - .3, s.y + sy - 3, .6, 6); }
    }
    c.globalAlpha = 1;
  }
  if (MO.sun > .05) { c.globalAlpha = MO.sun * (1 - MO.rain * .7); c.drawImage(SKY.sun, 360 + px * 9 - 70, 74 + py * 4 - 70); c.globalAlpha = 1; }
  // луна: свечение + диск; яркость зависит от фазы
  const ma = cl((dark - .3) * 3) * (1 - MO.rain * .75);
  if (ma > .02) {
    const mx = 352 + px * 9, my = 64 + py * 4, glow = (.25 + SKY.moonLit * .55) * ma;
    const gg = c.createRadialGradient(mx, my, MR * .8, mx, my, MR * 3.6); gg.addColorStop(0, `rgba(220,226,255,${glow * .45})`); gg.addColorStop(1, 'rgba(220,226,255,0)');
    c.fillStyle = gg; c.fillRect(mx - MR * 3.6, my - MR * 3.6, MR * 7.2, MR * 7.2);
    c.globalAlpha = ma; c.drawImage(SKY.moon, mx - SKY.moon.width / 2, my - SKY.moon.height / 2); c.globalAlpha = 1;
  }
  // самолёт ночью / птицы днём
  ambient(c, e);
  // облака: дальние, средние, ближние; пелена при дожде
  const cover = cl(.25 + MO.rain * .75 + MO.thunder * .2);
  const wind = 1 + MO.wind * 2.6, body = lerp(.95, .26, nk) * (1 - MO.rain * .35), shade = lerp(.55, .75, nk) + MO.rain * .3;
  for (const k of CLOUDS) {
    if (e.low && k.li === 0) continue;
    const vis = cl((cover * 1.5 - k.rank) * 4) * k.a; if (vis < .02) continue;
    const span = W + k.w + 80, xx = ((k.x0 + t * k.v * wind) % span + span) % span - k.w - 40 + px * 10 * k.p;
    c.globalAlpha = vis * body; c.drawImage(k.body, xx, k.y + py * 3 * k.p);
    c.globalAlpha = vis * cl(shade); c.drawImage(k.sh, xx, k.y + py * 3 * k.p);
  }
  if (MO.rain > .05) {
    const dx = ((t * 4 * wind) % 80) - 80;
    c.globalAlpha = MO.rain * lerp(.85, .55, nk); c.drawImage(tintOfCached('deck', SKY.deck, mixA([118, 124, 138], [36, 40, 52], nk)), dx + px * 6, -20); c.globalAlpha = 1;
  }
  c.globalAlpha = 1;
}
const TC = {};
function tintOfCached(id, src, col) {
  const key = col.map(v => v / 8 | 0).join(',');
  if (TC[id] && TC[id].key === key) return TC[id].c;
  return (TC[id] = { key, c: tintOf(src, rgb(col)) }).c;
}
function ambient(c, e) {
  const { dt, MO, t } = e, nk = cl(e.dark / .6);
  if (e.low) return;
  // птицы стайкой днём (без дождя)
  BIRDS.next -= dt;
  if (BIRDS.next < 0 && !BIRDS.list.length && nk < .5 && MO.rain < .3) {
    BIRDS.next = 25 + Math.random() * 40; const n = 3 + (Math.random() * 4 | 0), y0 = 60 + Math.random() * 80, dir = Math.random() < .5 ? 1 : -1;
    for (let i = 0; i < n; i++) BIRDS.list.push({ x: dir > 0 ? -20 - i * 14 : W + 20 + i * 14, y: y0 + (i % 2) * 8 + i * 3, dir, v: 38 + Math.random() * 8, ph: Math.random() * 6 });
  }
  if (BIRDS.list.length) {
    c.strokeStyle = nk > .3 ? 'rgba(20,20,30,.8)' : 'rgba(40,40,50,.75)'; c.lineWidth = 1.1;
    for (const b of BIRDS.list) {
      b.x += b.v * b.dir * dt; b.ph += dt * 9; b.y += Math.sin(b.ph * .3) * .1;
      const f = Math.sin(b.ph) * 3;
      c.beginPath(); c.moveTo(b.x - 4, b.y - f); c.quadraticCurveTo(b.x - 2, b.y - 1, b.x, b.y); c.quadraticCurveTo(b.x + 2, b.y - 1, b.x + 4, b.y - f); c.stroke();
    }
    BIRDS.list = BIRDS.list.filter(b => b.x > -60 && b.x < W + 60);
  }
  // самолёт с мигалками ночью
  PLANE.next -= dt;
  if (!PLANE.p && PLANE.next < 0 && nk > .5) { PLANE.next = 50 + Math.random() * 60; PLANE.p = { x: -10, y: 30 + Math.random() * 40, v: 14 }; }
  if (PLANE.p) {
    const p = PLANE.p; p.x += p.v * dt; p.y -= dt * .6;
    c.fillStyle = 'rgba(255,255,255,.75)'; c.fillRect(p.x, p.y, 1.4, 1.4);
    if ((t * 1.3) % 1 < .12) { c.fillStyle = '#ff4040'; c.fillRect(p.x - 3, p.y + .4, 1.6, 1.6); }
    if ((t * 1.3 + .5) % 1 < .1) { c.fillStyle = '#ffffff'; c.fillRect(p.x + 3, p.y, 1.8, 1.8); }
    if (p.x > W + 10) PLANE.p = null;
  }
}
function drawCity(c, e) {
  const { MO, t } = e, dark = e.dark, nk = cl(dark / .6), px = e.par[0];
  // дальний город в дымке: цвет от неба
  FAR.layers.forEach((L, i) => {
    const col = mixA(MO.sky2, i ? mixA(MO.sky1, [20, 24, 40], .5) : MO.sky1, L.k + nk * .2);
    const off = px * 6 * L.p - 30;
    c.drawImage(farTint(L, i, col), off, L.y);
    if (nk > .05) { c.globalAlpha = nk * (i ? .9 : .6); c.drawImage(L.lit, off, L.y); c.globalAlpha = 1; }
  });
  if (nk > .2) { // красные огни на башне и кране
    const on = Math.sin(t * 3) > .2; if (on) for (const [lx, ly, r] of FAR.lights) { c.fillStyle = `rgba(255,60,60,${nk})`; c.fillRect(lx + px * 6 * .7 - 30 - r / 2, ly + FAR.layers[0].y - r / 2, r + .6, r + .6); }
  }
  // дома
  const hx = -HS.ox + px * 3;
  const wetK = MO.rain * .25, hn = cl(nk + wetK);
  if (hn < .99) c.drawImage(HS.day, hx, 0);
  if (hn > .01) { c.globalAlpha = hn; c.drawImage(HS.night, hx, 0); c.globalAlpha = 1; }
  // окна загораются по группам, иногда кто-то гасит или включает свет
  if (nk > .12) {
    HS.nextFlip -= e.dt;
    if (HS.nextFlip < 0) { HS.nextFlip = 4 + Math.random() * 9; const w = HS.wins[(Math.random() * HS.wins.length) | 0]; if (w && w.kind !== 'porch') w.on = !w.on; }
    for (const w of HS.wins) {
      const need = w.grp === 0 ? .12 : w.grp === 1 ? .4 : .7;
      const want = w.grp === 2 ? w.on : (w.on || w.grp === 0) && nk > need;
      if (!want || nk < need) continue;
      let a = cl((nk - need) * 4);
      if (w.kind === 'tv') a *= .65 + .35 * Math.sin(t * 7 + w.ph) * Math.sin(t * 2.3 + w.ph);
      c.globalAlpha = a;
      const pad = 3;
      c.drawImage(HS.lit, w.x + HS.ox - pad, w.y - pad, w.w + pad * 2, w.h + pad + 10, w.x + hx + HS.ox - pad, w.y - pad, w.w + pad * 2, w.h + pad + 10);
      if (MO.neon > .5 && (w.x | 0) % 3 === 0) { c.globalAlpha = a * MO.neon * .6; c.fillStyle = (w.x | 0) % 2 ? 'rgb(255,70,200)' : 'rgb(70,220,255)'; c.fillRect(w.x + hx + HS.ox + 1, w.y + 1, w.w - 2, w.h - 2); }
    }
    for (const s of HS.shops) { c.globalAlpha = cl(nk * 1.4); c.drawImage(HS.lit, s.x + HS.ox, s.y, s.w, s.h, s.x + hx + HS.ox, s.y, s.w, s.h); }
    c.globalAlpha = 1;
  }
  const snowK = snowAmt(MO);
  if (snowK > .02) { c.globalAlpha = snowK; c.drawImage(nk > .3 ? tintOfCached('hsnow', HS.snow, mixA([248, 250, 255], [120, 132, 170], nk)) : HS.snow, hx, 0); c.globalAlpha = 1; }
  // неоновая вывеска
  for (const s of HS.signs) {
    const on = Math.max(MO.neon, nk > .5 ? .7 : 0);
    const sx = s.x + hx + HS.ox - 20, sy = s.y;
    c.drawImage(HS.neonOff, sx, sy, 20, 32);
    if (on > .05) { const fl = Math.sin(t * 11) > -.85 && !(t % 7 < .15) ? 1 : .25; c.globalAlpha = on * fl; c.drawImage(HS.neon, sx - 4, sy - 4, 28, 44); c.globalAlpha = 1; }
  }
  // дым из труб в холод
  if (!e.low && (snowK > .3 || seasonNow(MO) === 'winter' || MO.snow > .3)) smoke(c, e, hx);
}
function snowAmt(MO) { return Math.max(MO.snow, seasonNow(MO) === 'winter' ? .75 : 0); }
function smoke(c, e, hx) {
  const { dt, MO } = e;
  if (SMOKE.length < 18 && Math.random() < dt * 3) { const ch = HS.chim[(Math.random() * HS.chim.length) | 0]; if (ch) SMOKE.push({ x: ch[0], y: ch[1], a: 0, r: 2 }); }
  const nk = cl(e.dark / .6), col = nk > .4 ? '150,156,176' : '236,238,242';
  for (const s of SMOKE) {
    s.a += dt; s.y -= dt * 9; s.x += dt * (4 + MO.wind * 26); s.r += dt * 3.2;
    c.fillStyle = `rgba(${col},${.32 * (1 - s.a / 3.4)})`; c.beginPath(); c.arc(s.x + hx + HS.ox, s.y, s.r, 0, 7); c.fill();
  }
  for (let i = SMOKE.length - 1; i >= 0; i--) if (SMOKE[i].a > 3.4) SMOKE.splice(i, 1);
}
function drawStreet(c, e) {
  const { MO, t } = e, nk = cl(e.dark / .6);
  if (nk < .99) c.drawImage(ST.day, 0, ST.top);
  if (nk > .01) { c.globalAlpha = nk; c.drawImage(ST.night, 0, ST.top); c.globalAlpha = 1; }
  if (MO.rain > .05) {
    c.globalAlpha = MO.rain; c.drawImage(ST.wet, 0, ST.top); c.globalAlpha = 1;
    for (const [px, py, rx, ry] of ST.puddles) { // лужи отражают небо, по ним бегут круги
      c.fillStyle = rgb(mixA(MO.sky2, MO.sky1, .3), .45 * MO.rain); c.beginPath(); c.ellipse(px, py, rx, ry, 0, 0, 7); c.fill();
      if (!e.low) { c.strokeStyle = `rgba(220,230,255,${.35 * MO.rain})`; c.lineWidth = .6; for (let k = 0; k < 3; k++) { const ph = (t * 1.6 + k / 3 + px) % 1; c.beginPath(); c.ellipse(px + (k - 1) * rx * .4, py, ph * 6, ph * 1.6, 0, 0, 7); c.stroke(); } }
    }
  }
  const snowK = snowAmt(MO);
  if (snowK > .02) { c.globalAlpha = snowK * (MO.rain > .5 ? .4 : 1); c.drawImage(nk > .3 ? tintOfCached('ssnow', ST.snow, mixA([248, 250, 255], [110, 122, 160], nk)) : ST.snow, 0, ST.top); c.globalAlpha = 1; }
  // свет витрин на тротуар
  if (nk > .1) for (const s of HS.shops) {
    const sx = s.x - HS.ox + HS.ox + e.par[0] * 3, g = c.createLinearGradient(0, GROUND, 0, CURB);
    g.addColorStop(0, rgb(s.col, .28 * nk)); g.addColorStop(1, rgb(s.col, 0));
    c.fillStyle = g; c.beginPath(); c.moveTo(sx, GROUND); c.lineTo(sx + s.w, GROUND); c.lineTo(sx + s.w + 12, CURB); c.lineTo(sx - 12, CURB); c.fill();
  }
  // тень дерева днём
  if (nk < .7) { c.fillStyle = `rgba(0,0,0,${.16 * (1 - nk) * (1 - MO.rain)})`; c.beginPath(); c.ellipse(TREE.x + 8, 352, 40, 5, 0, 0, 7); c.fill(); }
}
function drawLamp(c, e) {
  const { MO, t } = e, nk = cl(e.dark / .6), on = nk > .25;
  const lx = LAMP.x - LAMP.w / 2, ly = LAMP.base - LAMP.h + 2;
  if (on) {
    const k = cl((nk - .25) * 3) * (Math.random() < .004 ? .3 : 1);
    c.globalAlpha = k * .9; c.drawImage(LAMP.cone, LAMP.x - 65, LAMP.top + 22); c.globalAlpha = 1;
    let g = c.createRadialGradient(LAMP.x, LAMP.base + 8, 2, LAMP.x, LAMP.base + 8, 70);
    g.addColorStop(0, `rgba(255,214,140,${.45 * k})`); g.addColorStop(1, 'rgba(255,214,140,0)');
    c.save(); c.translate(0, LAMP.base + 8); c.scale(1, .3); c.translate(0, -(LAMP.base + 8)); c.fillStyle = g; c.fillRect(LAMP.x - 70, LAMP.base - 62, 140, 140); c.restore();
    if (MO.rain > .2) { // отражение на мокром асфальте — дорожка света
      g = c.createLinearGradient(0, ROAD, 0, H); g.addColorStop(0, `rgba(255,214,140,${.35 * k * MO.rain})`); g.addColorStop(1, 'rgba(255,214,140,0)');
      c.fillStyle = g; c.fillRect(LAMP.x - 6, ROAD, 12, H - ROAD);
    }
    c.drawImage(LAMP.on, lx, ly);
    g = c.createRadialGradient(LAMP.x, LAMP.top + 16, 3, LAMP.x, LAMP.top + 16, 60);
    g.addColorStop(0, `rgba(255,226,160,${.75 * k})`); g.addColorStop(.25, `rgba(255,214,140,${.25 * k})`); g.addColorStop(1, 'rgba(255,214,140,0)');
    c.fillStyle = g; c.fillRect(LAMP.x - 60, LAMP.top - 44, 120, 120);
    if (!e.low && MO.fly > .2) { c.fillStyle = 'rgba(255,240,200,.8)'; for (let i = 0; i < 3; i++) c.fillRect(LAMP.x + Math.sin(t * (3 + i) + i * 2) * 10, LAMP.top + 16 + Math.cos(t * (4 - i) + i) * 7, 1.2, 1.2); }
  } else c.drawImage(LAMP.day, lx, ly);
}
function sway(e, k) {
  const { MO, t } = e, w = MO.wind;
  return (Math.sin(t * (.7 + w * .9)) * (.004 + w * .02) + Math.sin(t * .23 + 1) * w * .012) * k;
}
function seasonStep(e) {
  const s = seasonNow(e.MO);
  if (!SEASON.cur) { SEASON.cur = s; SEASON.mix = 1; }
  if (s !== SEASON.cur) { SEASON.prev = SEASON.cur; SEASON.cur = s; SEASON.mix = 0; }
  SEASON.mix = Math.min(1, SEASON.mix + e.dt * (e.low ? 10 : .6));
}
// крона собирается в 12 групп (спрайт на группу), чтобы в кадре было мало drawImage; группы чуть шевелятся по-своему
function crownGroups(T0, cache, season) {
  const key = 'g:' + season;
  if (cache[key]) return cache[key];
  const out = [];
  for (const back of [true, false]) {
    const list = T0.clusters.filter(k => k.back === back);
    if (!list.length) continue;
    let mx = 0, my = 0; for (const k of list) { mx += k.x; my += k.y; } mx /= list.length; my /= list.length;
    const sorted = list.slice().sort((a, b) => Math.atan2(a.y - my, a.x - mx) - Math.atan2(b.y - my, b.x - mx));
    const n = Math.min(6, sorted.length), per = Math.ceil(sorted.length / n);
    for (let gi = 0; gi < sorted.length; gi += per) {
      const part = sorted.slice(gi, gi + per).sort((a, b) => a.y - b.y);
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      const sp = part.map(k => clusterSprite(cache, k, season, false));
      part.forEach((k, i) => { const S = sp[i].width / 2; x0 = Math.min(x0, k.x - S); y0 = Math.min(y0, k.y - S); x1 = Math.max(x1, k.x + S); y1 = Math.max(y1, k.y + S); });
      const c = cv(x1 - x0, y1 - y0), x = X(c);
      part.forEach((k, i) => { const S = sp[i].width / 2; x.drawImage(sp[i], k.x - S - x0, k.y - S - y0); });
      let cy = 0, ph = 0; for (const k of part) { cy += k.y; ph += k.ph; }
      out.push({ spr: c, sprN: nightOf(c, T0.nightA || .7, NIGHT), x0, y0, cy: cy / part.length, ph: ph / part.length + gi, back });
    }
  }
  for (const k in cache) if (!k.startsWith('g:')) delete cache[k]; // отдельные пучки больше не нужны
  return (cache[key] = out);
}
function drawLeaves(c, e, T0, cache, swx, front, nk, amp) {
  const { t, MO } = e, w = MO.wind;
  const layers = [];
  if (SEASON.cur !== 'winter') layers.push([SEASON.cur, SEASON.mix]);
  if (SEASON.mix < 1 && SEASON.prev && SEASON.prev !== 'winter') layers.push([SEASON.prev, 1 - SEASON.mix]);
  for (const [season, a] of layers) for (const g of crownGroups(T0, cache, season)) {
    if (front === g.back) continue;
    const sh = e.low ? 0 : Math.sin(t * (2.1 + w * 2) + g.ph) * (.4 + w * 2.2) * amp;
    const dx = swx * -g.cy + sh, dy = e.low ? 0 : Math.cos(t * 1.7 + g.ph) * (.2 + w * .8) * amp;
    const na = cl(nk + (g.back ? .3 : 0));
    if (na < .99) { c.globalAlpha = a; c.drawImage(g.spr, g.x0 + dx, g.y0 + dy); }
    if (na > .01) { c.globalAlpha = a * (na < .99 ? na : 1); c.drawImage(g.sprN, g.x0 + dx, g.y0 + dy); }
  }
  c.globalAlpha = 1;
}
function drawTree(c, e) {
  const nk = cl(e.dark / .6), sw = sway(e, 1), snowK = snowAmt(e.MO);
  c.save(); c.translate(TREE.x, TREE.base);
  drawLeaves(c, e, TREE, TREE.cache, sw, false, nk, 1);
  c.save(); c.transform(1, 0, -sw, 1, 0, 0);
  if (nk < .99) c.drawImage(TREE.spr, -TREE.ox, -TREE.oy);
  if (nk > .01) { c.globalAlpha = nk; c.drawImage(TREE.sprN, -TREE.ox, -TREE.oy); c.globalAlpha = 1; }
  if (snowK > .05 && (SEASON.cur === 'winter' || e.MO.snow > .3)) { c.globalAlpha = snowK * (nk > .3 ? .7 : 1); c.drawImage(TREE.snow, -TREE.ox, -TREE.oy); c.globalAlpha = 1; }
  c.restore();
  drawLeaves(c, e, TREE, TREE.cache, sw, true, nk, 1);
  // зимой ночью — гирлянда на ветках (декабрь и январь)
  const m = new Date().getMonth();
  if (SEASON.cur === 'winter' && (m === 11 || m === 0) && nk > .3) {
    const cols = ['255,90,90', '255,214,90', '120,220,140', '110,170,255'];
    for (const [lx, ly, ph, ci] of TREE.lights) {
      const a = cl((nk - .3) * 3) * (e.low ? 1 : .55 + .45 * Math.sin(e.t * 2.4 + ph));
      c.fillStyle = `rgba(${cols[ci]},${a})`; c.fillRect(lx + sw * -ly - 1, ly - 1, 2.2, 2.2);
      if (!e.low) { c.fillStyle = `rgba(${cols[ci]},${a * .18})`; c.fillRect(lx + sw * -ly - 3, ly - 3, 6, 6); }
    }
  }
  c.restore();
}
function drawNear(c, e) {
  const nk = cl(e.dark / .6), snowK = snowAmt(e.MO), px = e.par[0];
  const ang = sway(e, 1.6) * 3 + (e.low ? 0 : Math.sin(e.t * 1.1) * .004);
  c.save(); c.translate(150 - px * 4, -10); c.rotate(ang);
  if (nk < .9) c.drawImage(NEAR.spr, -NEAR.ox, -NEAR.oy);
  if (nk > .01) { c.globalAlpha = Math.min(1, nk * 1.1); c.drawImage(NEAR.sprN, -NEAR.ox, -NEAR.oy); c.globalAlpha = 1; }
  if (snowK > .05 && (SEASON.cur === 'winter' || e.MO.snow > .3)) { c.globalAlpha = snowK * (nk > .3 ? .65 : 1); c.drawImage(NEAR.snow, -NEAR.ox, -NEAR.oy); c.globalAlpha = 1; }
  // ближние листья темнее: против света
  drawLeaves(c, e, NEAR, NEAR.cache, 0, true, Math.min(1, nk + .25), 1.6);
  c.restore();
}

window.RoomStreet = {
  version: 1,
  draw(layer, c, env) {
    if (!c || !env || !env.MO) return false;
    build();
    const e = { ...env, par: env.low || !env.par ? [0, 0] : env.par, low: !!env.low || lowfx(), dt: env.dt || .033 };
    if (layer === 'back') {
      seasonStep(e);
      c.save();
      drawSky(c, e); drawCity(c, e); drawStreet(c, e); drawLamp(c, e); drawTree(c, e);
      c.restore();
      return true;
    }
    if (layer === 'front') {
      c.save(); drawNear(c, e);
      if (e.MO.rain > .2) { c.fillStyle = `rgba(150,160,180,${.12 * e.MO.rain})`; c.fillRect(0, 0, W, H); } // дымка в дождь
      c.restore();
      return true;
    }
    return false;
  },
  // для проверки: перестроить с нуля (например, после смены даты)
  rebuild() { built = false; CLOUDS.length = 0; TREE.cache = {}; NEAR.cache = {}; TREE.lights = []; for (const k in TC) delete TC[k]; FAR.tints = {}; build(); },
  _dbg: { SEASON, HS, TREE, SKY }
};
})();
