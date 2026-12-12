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
  SKY.deck = d; SKY.deckD = tintOf(d, 'rgb(118,124,138)'); SKY.deckN = tintOf(d, 'rgb(36,40,52)');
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
  if (FAR.tints[i] && performance.now() - FAR.tints[i].at < 400) return FAR.tints[i].c;
  const key = i + ':' + col.map(v => (v / 6 | 0)).join(',');
  if (FAR.tints[i] && FAR.tints[i].key === key) return FAR.tints[i].c;
  FAR.tints[i] = { key, at: performance.now(), c: tintOf(L.sil, rgb(col)) };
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
  HS.snow = sn; HS.snowN = tintOf(sn, 'rgb(120,132,170)');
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
  ST.snow = sn; ST.snowN = tintOf(sn, 'rgb(110,122,160)');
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
// крона для всех сезонов строится заранее по одному пучку за раз, чтобы смена погоды не дёргала кадр
function warmCrowns() {
  const jobs = [];
  for (const season of ['summer', 'autumn', 'spring']) for (const T0 of [TREE, NEAR]) {
    for (const k of T0.clusters) jobs.push(() => clusterSprite(T0.cache, k, season, false));
    jobs.push(() => crownGroups(T0, T0.cache, season));
  }
  const idle = window.requestIdleCallback || (f => setTimeout(() => f({ timeRemaining: () => 8 }), 50));
  const run = dl => { const t0 = performance.now(); while (jobs.length && performance.now() - t0 < 6) jobs.shift()(); if (jobs.length) idle(run); };
  idle(run);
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
  warmCrowns();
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
    const da = MO.rain * lerp(.85, .55, nk); if (nk < .99) { c.globalAlpha = da; c.drawImage(SKY.deckD, dx + px * 6, -20); } if (nk > .01) { c.globalAlpha = da * nk; c.drawImage(SKY.deckN, dx + px * 6, -20); } c.globalAlpha = 1;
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
  if (snowK > .02) { c.globalAlpha = snowK; if (nk < .99) c.drawImage(HS.snow, hx, 0); if (nk > .01) { c.globalAlpha = snowK * nk; c.drawImage(HS.snowN, hx, 0); } c.globalAlpha = 1; }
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
  if (snowK > .02) { const sa = snowK * (MO.rain > .5 ? .4 : 1); c.globalAlpha = sa; if (nk < .99) c.drawImage(ST.snow, 0, ST.top); if (nk > .01) { c.globalAlpha = sa * nk; c.drawImage(ST.snowN, 0, ST.top); } c.globalAlpha = 1; }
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
  SEASON.mix = Math.min(1, SEASON.mix + e.dt * .3);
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
  for (const k in cache) if (!k.startsWith('g:') && (k.endsWith(season) || k.endsWith(season + 'n'))) delete cache[k]; // пучки этого сезона больше не нужны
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


/* ============ люди и звери на улице ============ */
// room.js зовёт RoomStreet.fig вместо своего силуэта: та же поза (ноги, руки, голова), но с одеждой по сезону.
// Внешность постоянна для каждого прохожего: от seed события и номера фигуры в нём.
const PPL = { frame: 0, cur: null, idx: 0, f: -1, env: null };
const SKIN = ['#f6d3b8', '#eec19e', '#e0a982', '#c98d66', '#a8714d', '#7d5136', '#5c3a27'];
const HAIR = ['#2b1d14', '#4a3020', '#6b4428', '#a8743a', '#d9b26a', '#1c1c1e', '#8c8c90', '#b5502e'];
const COAT = { winter: ['#c0392b', '#2e5d8c', '#2f6e4e', '#e2a33a', '#5b3f7a', '#1f2328', '#b8b3a8', '#7a2e3a', '#3f6fb0', '#d86a2a'],
  autumn: ['#8a5a2b', '#6b7a3a', '#7a2e3a', '#3a4a5a', '#c48a3a', '#2a2a30', '#9a6a4a'],
  spring: ['#e9c46a', '#7fb7be', '#e76f51', '#a8dadc', '#f4a6b8', '#90be6d', '#f1faee'],
  summer: ['#ffffff', '#f94144', '#f9c74f', '#43aa8b', '#577590', '#f8961e', '#90be6d', '#ff8fab'] };
const PANTS = ['#2b3a55', '#1f2328', '#4a4a50', '#5a4636', '#2c4a6a', '#6b6b70'];
const SILH = { '#0b0a10': 1, '#2a2630': 1 };
function hx2(c) { const n = parseInt(c.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
const HXC = {};
// цвет с учётом ночи и фонаря: k — множитель яркости, warm — тёплая подсветка
function lit(c, k, warm) {
  const key = c + k.toFixed(2) + warm.toFixed(2);
  let v = HXC[key]; if (v) return v;
  const a = hx2(c);
  v = `rgb(${Math.min(255, a[0] * k + warm * 60) | 0},${Math.min(255, a[1] * k + warm * 42) | 0},${Math.min(255, a[2] * k + warm * 14) | 0})`;
  if (Object.keys(HXC).length > 4000) for (const q in HXC) delete HXC[q];
  return (HXC[key] = v);
}
function looks(seed, season, col) {
  const r = rng((seed * 7919) | 0), P = COAT[season] || COAT.winter;
  const L = { skin: SKIN[(r() * SKIN.length) | 0], hair: HAIR[(r() * HAIR.length) | 0], coat: P[(r() * P.length) | 0], pants: PANTS[(r() * PANTS.length) | 0],
    shoe: r() < .5 ? '#1c1c20' : r() < .5 ? '#5a3a24' : '#e8e8e4', long: r() < .35, bag: r() < .35 ? (r() < .5 ? '#5a3a24' : '#1f2328') : '', bagSide: r() < .5 ? -1 : 1,
    hat: season === 'winter' ? (r() < .75) : season === 'autumn' ? r() < .3 : r() < .12, hatC: P[(r() * P.length) | 0], pom: r() < .5,
    scarf: season === 'winter' ? r() < .8 : season === 'autumn' && r() < .5, scarfC: COAT.spring[(r() * 7) | 0], beard: r() < .15, glasses: r() < .15,
    short: season === 'summer' && r() < .5, skirt: r() < .2, puffer: season === 'winter' && r() < .6 };
  if (col && !SILH[col] && /^#[0-9a-f]{6}$/i.test(col)) { L.coat = col; L.uniform = true; if (col === '#f4f4f4') { L.pants = '#1f2328'; L.skin = '#f4f2ee'; L.hat = false; L.scarf = false; } }
  return L;
}
function lightAt(x, y, e) {
  const nk = cl(e.dark / .6);
  let k = 1 - nk * .62, warm = 0;
  if (nk > .25) { const d = Math.abs(x - LAMP.x); if (d < 70) warm = (1 - d / 70) * cl((nk - .25) * 3) * .55; }
  for (const s of HS.shops) if (nk > .1) { const sx = s.x + s.w / 2; const d = Math.abs(x - sx); if (d < s.w) warm = Math.max(warm, (1 - d / s.w) * nk * .3); }
  return [k + warm * .5, warm];
}
// Поза как у fig(): legs, armL, armR (угол руки от вертикали), up (руки вверх), head (наклон), hair (длинные), guitar, jump
function person(c, x, y, s, col, p, seed, dir) {
  const e = PPL.env || { dark: .3, MO: { rain: 0 } }, season = SEASON.cur || 'winter';
  const L = looks(seed, season, col);
  p = p || {};
  const [k, w] = lightAt(x, y, e), C = cc => lit(cc, k, w);
  const by = y - (p.jump || 0);
  s *= 1;
  c.save(); c.translate(x, by); c.scale(s, s);
  // тень под ногами
  c.fillStyle = `rgba(0,0,0,${.22 * (1 - cl(e.dark / .6) * .5)})`; c.beginPath(); c.ellipse(0, (p.jump || 0) / s, 16, 3.5, 0, 0, 7); c.fill();
  c.lineCap = 'round'; c.lineJoin = 'round';
  const lg = p.legs || 0, al = p.armL === undefined ? .3 : p.armL, ar = p.armR === undefined ? -.3 : p.armR, up = p.up ? 1 : -1;
  const hb = p.head || 0, hx = hb * 8, hy = -96 + Math.abs(hb) * 4, d = dir || 1;
  // ноги: штанины, ботинки (дальняя нога темнее)
  const leg = (fx, far) => {
    c.strokeStyle = C(far ? shadeHex(L.pants, .8) : L.pants); c.lineWidth = 8;
    c.beginPath(); c.moveTo(fx > 0 ? 3 : -3, -44); c.lineTo(fx * .55, -22); c.lineTo(fx, -4); c.stroke();
    if (L.short) { c.strokeStyle = C(L.skin); c.lineWidth = 6; c.beginPath(); c.moveTo(fx * .55, -24); c.lineTo(fx, -4); c.stroke(); }
    c.fillStyle = C(L.shoe); c.beginPath(); c.ellipse(fx + 3 * d, -2, 6.5, 3.4, 0, 0, 7); c.fill();
  };
  leg(-8 - lg, true); leg(8 + lg, false);
  // рука: рукав и кисть
  const arm = (a, side, far) => {
    const ex = Math.sin(a) * 30 * side, ey = -78 - Math.cos(a) * 30 * up;
    const mx = ex * .5, my = (-78 + ey) / 2 + 2;
    c.strokeStyle = C(far ? shadeHex(L.coat, .78) : L.coat); c.lineWidth = L.puffer ? 9 : 7.5;
    c.beginPath(); c.moveTo(side * 6, -80); c.lineTo(mx, my); c.lineTo(ex * .9, ey * .9 + (-78) * .1); c.stroke();
    if (season === 'summer' && !L.uniform) { c.strokeStyle = C(L.skin); c.lineWidth = 5.5; c.beginPath(); c.moveTo(mx, my); c.lineTo(ex * .9, ey * .9 - 7.8); c.stroke(); }
    c.fillStyle = C(season === 'winter' && !L.uniform ? L.hatC : L.skin); c.beginPath(); c.arc(ex, ey, 4, 0, 7); c.fill();
  };
  arm(al, -1, true);
  // сумка через плечо
  if (L.bag && !p.up) { c.strokeStyle = C('#2a2420'); c.lineWidth = 1.6; c.beginPath(); c.moveTo(-7 * L.bagSide, -84); c.lineTo(12 * L.bagSide, -50); c.stroke(); c.fillStyle = C(L.bag); c.fillRect(L.bagSide > 0 ? 8 : -22, -54, 14, 12); c.fillStyle = 'rgba(255,255,255,.15)'; c.fillRect(L.bagSide > 0 ? 8 : -22, -54, 14, 2.4); }
  // туловище: куртка/пальто/футболка с объёмом
  const bot = L.long ? -30 : L.skirt && season !== 'winter' ? -34 : -42, sw = L.puffer ? 15 : 12.5;
  c.fillStyle = C(L.coat);
  c.beginPath(); c.moveTo(-sw, -84); c.quadraticCurveTo(0, -90, sw, -84); c.lineTo(sw - 1 + (L.long ? 3 : 0), bot); c.quadraticCurveTo(0, bot + 3, -sw + 1 - (L.long ? 3 : 0), bot); c.closePath(); c.fill();
  c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.moveTo(sw * .35 * d, -86); c.lineTo(sw * d, -84); c.lineTo((sw - 1) * d, bot); c.lineTo(sw * .3 * d, bot + 1); c.fill(); // теневая сторона
  c.fillStyle = 'rgba(255,255,255,.14)'; c.fillRect(-sw * .8 * d - (d > 0 ? 0 : 3), -82, 3, (bot + 82) * .8);
  if (L.puffer) { c.strokeStyle = 'rgba(0,0,0,.2)'; c.lineWidth = 1.2; for (let yy = -76; yy > bot - 0 && yy < bot + 60; yy += 9) { c.beginPath(); c.moveTo(-sw + 1, yy); c.quadraticCurveTo(0, yy + 2, sw - 1, yy); c.stroke(); } }
  if (season !== 'summer' || L.uniform) { c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 1; c.beginPath(); c.moveTo(1 * d, -84); c.lineTo(1 * d, bot + 1); c.stroke(); }
  // шарф
  if (L.scarf && !L.uniform) { c.fillStyle = C(L.scarfC); c.beginPath(); c.ellipse(0, -85, 9, 4.2, 0, 0, 7); c.fill(); c.fillRect(2 * d - 2.5, -85, 5, 16); c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(2 * d - 2.5, -74, 5, 1.4); }
  // гитара
  if (p.guitar) { c.save(); c.translate(0, -62); c.rotate(-.5); c.fillStyle = C(p.gcol && p.gcol[0] === '#' && p.gcol.length === 7 ? p.gcol : '#a8662f'); c.beginPath(); c.ellipse(-10, 6, 16, 12, 0, 0, 7); c.fill(); c.fillStyle = C('#3a2416'); c.fillRect(0, 2, 46, 5); c.fillRect(44, 0, 8, 9); c.fillStyle = '#111'; c.beginPath(); c.arc(-8, 5, 4, 0, 7); c.fill(); c.restore(); }
  arm(ar, 1, false);
  // голова: шея, лицо, волосы, шапка
  c.fillStyle = C(L.skin); c.fillRect(-3, -91, 6, 6);
  c.save(); c.translate(hx, hy);
  if (p.hair || (L.long && !L.hat)) { c.fillStyle = C(L.hair); c.beginPath(); c.moveTo(-10, -4); c.quadraticCurveTo(hb * 14 - 4 * d, 26 + hb * 6, 11, -4); c.lineTo(10, -10); c.lineTo(-10, -10); c.fill(); }
  c.fillStyle = C(L.skin); c.beginPath(); c.arc(0, 0, 10.5, 0, 7); c.fill();
  c.fillStyle = 'rgba(0,0,0,.12)'; c.beginPath(); c.arc(0, 0, 10.5, -1.2 * d + (d < 0 ? Math.PI : 0), 1.2 * d + (d < 0 ? Math.PI : 0)); c.fill();
  c.fillStyle = C('#2a1a14'); c.fillRect(4 * d - 1, -2, 2.2, 2.4); // глаз
  if (L.glasses) { c.strokeStyle = C('#222'); c.lineWidth = 1.2; c.beginPath(); c.arc(4.5 * d, -1, 3.4, 0, 7); c.stroke(); }
  if (L.beard) { c.fillStyle = C(L.hair); c.beginPath(); c.arc(1 * d, 4, 8, .1, Math.PI - .1); c.fill(); }
  c.fillStyle = C(shadeHex(L.skin, .85)); c.beginPath(); c.arc(9.5 * d, 1, 2.2, 0, 7); c.fill(); // нос
  if (L.hat && !L.uniform) {
    c.fillStyle = C(L.hatC); c.beginPath(); c.arc(0, -3, 11, Math.PI, 0); c.lineTo(11, -1); c.lineTo(-11, -1); c.fill();
    c.fillStyle = 'rgba(255,255,255,.22)'; c.fillRect(-11, -3, 22, 2.6);
    if (L.pom) { c.fillStyle = C('#f4f1ea'); c.beginPath(); c.arc(0, -15, 3.6, 0, 7); c.fill(); }
  } else if (!L.uniform || col === '#f4f4f4') {
    c.fillStyle = C(L.hair); c.beginPath(); c.arc(-1 * d, -2, 11, Math.PI * (d > 0 ? 1.05 : .95) - (d > 0 ? 0 : 0), Math.PI * 2.05); c.quadraticCurveTo(-6 * d, -6, -10 * d, 4); c.fill();
  }
  if (L.uniform && col === '#9aa4b2') { c.fillStyle = C('#9aa4b2'); c.beginPath(); c.arc(0, -1, 12, Math.PI, 0); c.fill(); c.fillStyle = '#222'; c.fillRect(2 * d - 4, -2, 8, 2); } // шлем рыцаря
  c.restore();
  c.restore();
}
function shadeHex(c, f) { const a = hx2(c); return '#' + a.map(v => Math.max(0, Math.min(255, v * f | 0)).toString(16).padStart(2, '0')).join(''); }
const DOGS = [['#c58a4a', '#8a5a2b', '#f4e6d0'], ['#2b2420', '#1a1614', '#d9c9b4'], ['#f2efe8', '#d8d2c6', '#3a2a20'], ['#8c6a4a', '#5a3e2a', '#e8d8c0'], ['#d9b070', '#b88a48', '#fff4dc']];
function dog(c, x, y, dir, t, seed, e, scale) {
  const r = rng(seed * 991 | 0), [b, d2, bel] = DOGS[(r() * DOGS.length) | 0], big = .8 + r() * .45, s = (scale || .55) * big;
  const [k, w] = lightAt(x, y, e), C = cc => lit(cc, k, w), wk = Math.sin(t * 10);
  c.save(); c.translate(x, y); c.scale(dir * s, s);
  c.fillStyle = 'rgba(0,0,0,.2)'; c.beginPath(); c.ellipse(0, 0, 22, 3, 0, 0, 7); c.fill();
  c.strokeStyle = C(d2); c.lineCap = 'round'; c.lineWidth = 5;
  for (const [lx, ph] of [[-13, 0], [11, Math.PI]]) { c.beginPath(); c.moveTo(lx, -14); c.lineTo(lx + Math.sin(t * 10 + ph) * 4, -1); c.stroke(); }
  c.strokeStyle = C(d2); c.lineWidth = 3.4; c.beginPath(); c.moveTo(-18, -20); c.quadraticCurveTo(-28, -30 + Math.sin(t * 16) * 4, -24 + Math.sin(t * 16) * 4, -36); c.stroke(); // хвост виляет
  c.fillStyle = C(b); c.beginPath(); c.ellipse(-2, -20, 19, 9, 0, 0, 7); c.fill();
  c.fillStyle = C(bel); c.beginPath(); c.ellipse(0, -15, 12, 4, 0, 0, 7); c.fill();
  c.strokeStyle = C(b); c.lineWidth = 5; for (const [lx, ph] of [[-11, Math.PI], [13, 0]]) { c.beginPath(); c.moveTo(lx, -14); c.lineTo(lx + Math.sin(t * 10 + ph) * 4, -1); c.stroke(); }
  c.fillStyle = C(b); c.beginPath(); c.ellipse(19, -30 + wk * .6, 8, 7, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(26, -27 + wk * .6, 6, 4, 0, 0, 7); c.fill();
  c.fillStyle = C(d2); c.beginPath(); c.ellipse(14, -32 + wk * .6, 3.4, 7, .5, 0, 7); c.fill(); // ухо
  c.fillStyle = '#111'; c.beginPath(); c.arc(31, -28 + wk * .6, 1.8, 0, 7); c.fill(); c.fillRect(21, -33 + wk * .6, 2, 2);
  c.fillStyle = C('#c0392b'); c.fillRect(11, -27, 4, 6); // ошейник
  c.restore();
  return [x + dir * 13 * s, y - 27 * s];
}
const CATS = [['#e0893a', '#b8602a'], ['#2a2626', '#121010'], ['#9aa0a8', '#6a7078'], ['#f2efe8', '#cfc8bc'], ['#8a6a4a', '#5a4030']];
function streetCat(c, x, y, dir, t, seed, e) {
  const r = rng(seed * 577 | 0), [b, d2] = CATS[(r() * CATS.length) | 0], s = .5, wk = Math.sin(t * 9);
  const [k, w] = lightAt(x, y, e), C = cc => lit(cc, k, w);
  c.save(); c.translate(x, y); c.scale(dir * s, s);
  c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.ellipse(0, 0, 16, 2.6, 0, 0, 7); c.fill();
  c.strokeStyle = C(d2); c.lineCap = 'round'; c.lineWidth = 4;
  for (const [lx, ph] of [[-9, 0], [8, Math.PI]]) { c.beginPath(); c.moveTo(lx, -10); c.lineTo(lx + Math.sin(t * 9 + ph) * 3, -1); c.stroke(); }
  c.strokeStyle = C(b); c.lineWidth = 3.4; c.beginPath(); c.moveTo(-13, -14); c.quadraticCurveTo(-26, -20, -22 + wk * 2, -34); c.stroke();
  c.fillStyle = C(b); c.beginPath(); c.ellipse(0, -15, 15, 7, 0, 0, 7); c.fill();
  c.strokeStyle = C(b); c.lineWidth = 4; for (const [lx, ph] of [[-7, Math.PI], [10, 0]]) { c.beginPath(); c.moveTo(lx, -10); c.lineTo(lx + Math.sin(t * 9 + ph) * 3, -1); c.stroke(); }
  c.fillStyle = C(b); c.beginPath(); c.arc(15, -22, 7, 0, 7); c.fill();
  c.beginPath(); c.moveTo(10, -26); c.lineTo(11, -34); c.lineTo(15, -28); c.moveTo(16, -28); c.lineTo(20, -34); c.lineTo(21, -25); c.fill();
  c.fillStyle = 'rgba(0,0,0,.18)'; for (let i = 0; i < 3; i++) c.fillRect(-8 + i * 6, -21, 2.4, 6); // полоски
  c.fillStyle = e.dark > .4 ? '#d8ff6a' : '#2a3a10'; c.fillRect(18, -24, 2, 2);
  c.restore();
}

/* ============ события за окном: крупно, в видимой части (x ≈ 270–462), подолгу ============ */
// room.js ведёт список событий (выбор по треку, шаг e.x += e.v*e.dir*dt); здесь при первом показе
// событие получает своё место, скорость и длительность, а рисуется целиком этим модулем.
const VX0 = 262, VX1 = 466; // видимая часть холста окна
const EVS = {};
const sp = (e, i) => e.seed * 1000 + i * 131;
function walkP(t, f, amp) { const w = Math.sin(t * (f || 7)); return { legs: w * (amp || 6), armL: w * .5, armR: -w * .5 }; }
function P(c, e, x, Y, s, pose, i, col, dir) { person(c, x, Y, s, col || '#0b0a10', pose, sp(e, i), dir === undefined ? e.dir : dir); }
// типы движения: through — проходит через окно, по пути останавливается; bounce — ходит туда-сюда; still — стоит; sky — в небе
function initEv(e, spec) {
  e._rs = 1; const r = rng(e.seed * 1e4 | 0);
  e.mode = spec.m; e.hold = spec.hold || 0; e.held = 0;
  if (spec.m === 'through') {
    e.dir = r() < .5 ? 1 : -1; e.x = e.dir > 0 ? VX0 - 40 : VX1 + 40; e.v = spec.v; e.v0 = spec.v; e.dur = 120;
    e.stopAt = spec.stop === false ? null : 330 + r() * 90;
  } else if (spec.m === 'bounce') {
    e.dir = r() < .5 ? 1 : -1; e.x = 300 + r() * 120; e.v = spec.v; e.v0 = spec.v; e.dur = spec.dur || 26;
  } else if (spec.m === 'sky') {
    e.dir = r() < .5 ? 1 : -1; e.x = spec.v > 30 ? (e.dir > 0 ? VX0 - 60 : VX1 + 60) : 300 + r() * 120; e.v = spec.v; e.v0 = spec.v; e.dur = spec.dur || 45; e.sky = true;
  } else { e.x = spec.x || 340 + r() * 60; e.v = 0; e.dur = spec.dur || 26; }
  e.t = Math.min(e.t, .1);
}
function stepEv(e) {
  if (e.mode === 'through') {
    if (e.stopAt !== null && e.held < e.hold && (e.x - e.stopAt) * e.dir >= 0) { e.v = 0; e.held += PPL.env.dt; if (e.held >= e.hold) e.v = e.v0; }
    if ((e.dir > 0 && e.x > VX1 + 60) || (e.dir < 0 && e.x < VX0 - 60)) e.dur = Math.min(e.dur, e.t); // ушёл — освобождаем место
  } else if (e.mode === 'bounce' || (e.mode === 'sky' && e.v0 > 30)) {
    const lo = e.mode === 'sky' ? VX0 + 30 : 290, hi = e.mode === 'sky' ? VX1 - 30 : 440;
    if (e.t < e.dur - 3) { if (e.x > hi && e.dir > 0) e.dir = -1; else if (e.x < lo && e.dir < 0) e.dir = 1; }
  }
}
const stopped = e => e.mode === 'through' && e.v === 0;
const glow = (c, x, y, r, col, a) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(1, `rgba(${col},0)`); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); };
function note(c, x, y, t, col) { const k = (t * .6) % 1; c.globalAlpha *= 1 - k; c.fillStyle = col || '#ffe9a8'; c.font = 'bold 16px serif'; c.fillText(k < .5 ? '♪' : '♫', x + Math.sin(t * 3) * 6, y - k * 50); c.globalAlpha /= Math.max(.01, 1 - k); }
function flame(c, x, y, len, ang, t, w) { // чёткий язык пламени из трёх слоёв, без размытия
  c.save(); c.translate(x, y); c.rotate(ang);
  for (const [k, col] of [[1, '#ff5a1a'], [.72, '#ffa024'], [.42, '#fff0a0']]) {
    const L = len * k * (.9 + Math.sin(t * 23 + k * 5) * .1), H = (w || 12) * k;
    c.fillStyle = col; c.beginPath(); c.moveTo(0, -H * .3);
    c.quadraticCurveTo(L * .4, -H * 1.1 + Math.sin(t * 31) * 2, L, Math.sin(t * 17) * 3);
    c.quadraticCurveTo(L * .4, H * 1.1 + Math.sin(t * 27) * 2, 0, H * .3); c.fill();
  }
  c.restore();
}
function lightCol(x, e) { const [k, w] = lightAt(x, 0, PPL.env); return cc => lit(cc, k, w); }
function boombox(c, x, y, C, b) { c.fillStyle = C('#2a2a30'); c.fillRect(x - 14, y - 12, 28, 12); c.fillStyle = C('#8a8a92'); c.fillRect(x - 10, y - 16, 20, 4); for (const sx of [-7, 7]) { c.fillStyle = '#111'; c.beginPath(); c.arc(x + sx, y - 6, 4 + b * 1.5, 0, 7); c.fill(); c.fillStyle = C('#666'); c.beginPath(); c.arc(x + sx, y - 6, 1.6, 0, 7); c.fill(); } }
// Дракон: тело — цепочка позвонков с объёмом и чешуёй, перепончатые крылья с костями, рога, светящийся глаз, огонь с искрами
const DRG = [{ b: '#2f8a57', d: '#16452b', l: '#7fd18f', belly: '#e9c46a', wing: '62,150,110', eye: '255,220,80' },
  { b: '#a4161a', d: '#4a0a0c', l: '#ff6b5a', belly: '#f4a261', wing: '200,60,50', eye: '255,240,120' },
  { b: '#3a3f8f', d: '#16183a', l: '#8b93ff', belly: '#b8c0ff', wing: '90,100,200', eye: '120,255,240' }];
function drawDragon(c, e, t) {
  const pal = DRG[(e.seed * 3 | 0) % DRG.length], env = PPL.env, [k, w] = lightAt(e.x, 0, env), nk = cl(env.dark / .6);
  const C = cc => lit(cc, Math.max(.55, k + nk * .25), w); // дракон в небе: ночью его подсвечивает луна
  e.face = e.face === undefined ? e.dir : e.face + (e.dir - e.face) * Math.min(1, env.dt * 2.2);
  const y0 = 124 + Math.sin(t * 1.1) * 16, vy = Math.cos(t * 1.1) * 16 * 1.1;
  const fl = Math.sin(t * 3.6), fire = Math.sin(t * .7) > .45, jaw = fire ? .32 : .06 + Math.max(0, Math.sin(t * 2)) * .05, S = .78;
  c.save(); c.translate(e.x, y0); c.scale(S * e.face, S); c.rotate(Math.max(-.25, Math.min(.25, vy * .012)) * Math.sign(e.face || 1));
  // позвоночник от кончика хвоста (u=0) до основания головы (u=1)
  const N = 28, pts = [];
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    const x = -120 + u * 180, y = Math.sin(u * 5.5 - t * 3.2) * 7 * (1 - u) - (u > .7 ? (u - .7) * (u - .7) * 260 : 0);
    const r = u < .08 ? 1.6 : u < .5 ? 1.6 + (u - .08) / .42 * 14 : u < .74 ? 15.6 - (u - .5) / .24 * 9.6 : 6 - (u - .74) * 4;
    pts.push([x, y, r, u]);
  }
  const at = u => pts[Math.min(N - 1, Math.round(u * (N - 1)))];
  const wing = (far) => {
    const sh = at(.58), [sx, sy] = [sh[0] + 4, sh[1] - sh[2] * .7 + (far ? -3 : 0)];
    const lift = (far ? fl * .9 : fl);
    const wx = sx - 26 + lift * 6, wy = sy - 54 * lift - 16;
    const tips = [[-78, -18], [-60, 10], [-36, 26], [-12, 32]].map(([dx, dy], i) => [wx + dx + lift * (6 - i * 3), wy + dy * (0.6 + .4 * Math.abs(lift)) + lift * 24 * (i / 3)]);
    const memb = `rgba(${pal.wing},${far ? .55 : .78})`, bone = C(far ? pal.d : shadeHex(pal.d, 1.2));
    // перепонка между пальцами с провисающим краем
    c.fillStyle = far ? lit(pal.d, k * .8, 0) : memb;
    c.beginPath(); c.moveTo(sx, sy); c.lineTo(wx, wy);
    let prev = [wx, wy];
    tips.forEach(([tx, ty], i) => {
      c.lineTo(tx, ty);
      const nx = i < tips.length - 1 ? tips[i + 1] : [sx - 30, sy + 4];
      const mx = (tx + nx[0]) / 2, my = (ty + nx[1]) / 2;
      c.quadraticCurveTo(mx + (sx - mx) * .18, my + (sy - my) * .18 + 6, nx[0], nx[1]);
      prev = nx;
    });
    c.lineTo(sx - 30, sy + 4); c.closePath(); c.fill();
    if (!far) { // прожилки и свет сквозь перепонку
      const g = c.createLinearGradient(wx, wy, sx, sy); g.addColorStop(0, `rgba(255,255,255,.0)`); g.addColorStop(1, `rgba(255,255,255,.18)`); c.fillStyle = g; c.fill();
    }
    c.strokeStyle = bone; c.lineCap = 'round';
    c.lineWidth = 3.4; c.beginPath(); c.moveTo(sx, sy); c.lineTo(wx, wy); c.stroke();
    c.lineWidth = 1.6; for (const [tx, ty] of tips) { c.beginPath(); c.moveTo(wx, wy); c.lineTo(tx, ty); c.stroke(); }
    c.fillStyle = C('#f4efe0'); c.beginPath(); c.moveTo(wx, wy); c.lineTo(wx - 3, wy - 7); c.lineTo(wx + 2, wy - 2); c.fill(); // коготь на сгибе
  };
  const leg = (u, far, fold) => {
    const p = at(u), lx = p[0], ly = p[1] + p[2] * .5, col = C(far ? pal.d : pal.b);
    c.fillStyle = col; c.beginPath(); c.ellipse(lx, ly, 7, 9, .5, 0, 7); c.fill();
    c.strokeStyle = col; c.lineWidth = 4.4; c.lineCap = 'round'; c.beginPath(); c.moveTo(lx, ly + 4); c.lineTo(lx - 8, ly + 14 + fold); c.lineTo(lx - 2, ly + 22 + fold); c.stroke();
    c.strokeStyle = C('#f4efe0'); c.lineWidth = 1.2; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(lx - 2 + i * 2.4, ly + 22 + fold); c.lineTo(lx + i * 2.4, ly + 26 + fold); c.stroke(); }
  };
  wing(true); leg(.36, true, 2); leg(.62, true, -2);
  // хвост-пика
  const tp = pts[0]; c.fillStyle = C(pal.d); c.beginPath(); c.moveTo(tp[0] + 4, tp[1]); c.lineTo(tp[0] - 10, tp[1] - 9); c.lineTo(tp[0] - 16, tp[1] + 1); c.lineTo(tp[0] - 9, tp[1] + 8); c.fill();
  // тело: гладкий силуэт по позвонкам, сверху блик, снизу тень
  const band = (k0, k1, grow) => { c.beginPath(); pts.forEach(([x, y, r], i) => { const yy = y + (r + grow) * k0; i ? c.lineTo(x, yy) : c.moveTo(x, yy); }); for (let i = N - 1; i >= 0; i--) { const [x, y, r] = pts[i]; c.lineTo(x, y + (r + grow) * k1); } c.closePath(); };
  c.fillStyle = C(pal.d); band(-1, 1, 1.3); c.fill();
  c.fillStyle = C(pal.b); band(-1, 1, 0); c.fill();
  c.fillStyle = C(pal.l); c.globalAlpha *= .55; band(-.92, -.35, 0); c.fill(); c.globalAlpha /= .55;
  c.fillStyle = C(pal.d); c.globalAlpha *= .45; band(.35, .98, 0); c.fill(); c.globalAlpha /= .45;
  c.fillStyle = C(pal.b); c.beginPath(); c.arc(pts[N - 1][0], pts[N - 1][1], pts[N - 1][2] + .5, 0, 7); c.fill();
  // брюхо пластинами
  for (let i = 3; i < N - 3; i++) { const [x, y, r] = pts[i]; if (r < 3) continue; c.fillStyle = C(pal.belly); c.beginPath(); c.ellipse(x, y + r * .62, r * .42, r * .3, 0, 0, 7); c.fill(); c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = .6; c.beginPath(); c.moveTo(x - r * .4, y + r * .62); c.lineTo(x + r * .4, y + r * .62); c.stroke(); }
  // чешуя полукружьями
  c.strokeStyle = 'rgba(0,0,0,.22)'; c.lineWidth = .7;
  for (let i = 2; i < N - 2; i += 1) { const [x, y, r] = pts[i]; if (r < 4) continue; for (let j = -1; j <= 1; j++) { c.beginPath(); c.arc(x + j * r * .35, y - r * .1 + Math.abs(j) * r * .2, r * .16, 0, Math.PI); c.stroke(); } }
  // гребень
  for (let i = 2; i < N - 1; i++) { const [x, y, r] = pts[i], h = Math.max(2, r * .55); c.fillStyle = C(pal.d); c.beginPath(); c.moveTo(x - h * .5, y - r + 1); c.lineTo(x - h * .15, y - r - h); c.lineTo(x + h * .4, y - r + 1); c.fill(); }
  leg(.36, false, 0); leg(.62, false, -4);
  // голова
  const hp = pts[N - 1], hx = hp[0] + 6, hy = hp[1] - 4;
  c.save(); c.translate(hx, hy); c.rotate(.12);
  c.fillStyle = C(pal.d); c.beginPath(); c.moveTo(-14, -6); c.quadraticCurveTo(-22, -22, -34, -24); c.quadraticCurveTo(-22, -16, -12, -2); c.fill(); // рог дальний
  // нижняя челюсть
  c.save(); c.rotate(jaw); c.fillStyle = C(pal.b); c.beginPath(); c.moveTo(-8, 2); c.lineTo(30, 4); c.quadraticCurveTo(32, 8, 26, 9); c.lineTo(-6, 9); c.fill();
  c.fillStyle = C(pal.belly); c.fillRect(0, 6, 24, 2.4);
  if (jaw > .15) { c.fillStyle = '#fff'; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(6 + i * 5, 4); c.lineTo(8 + i * 5, 0); c.lineTo(10 + i * 5, 4); c.fill(); } }
  c.restore();
  if (jaw > .15) { c.fillStyle = '#5a0f12'; c.beginPath(); c.moveTo(-4, 2); c.lineTo(30, 1); c.lineTo(28, 6); c.lineTo(-2, 6); c.fill(); }
  // череп и морда
  const g = c.createLinearGradient(0, -14, 0, 4); g.addColorStop(0, C(pal.l)); g.addColorStop(.6, C(pal.b)); g.addColorStop(1, C(pal.d));
  c.fillStyle = g; c.beginPath(); c.moveTo(-12, -10); c.quadraticCurveTo(0, -16, 12, -10); c.lineTo(34, -4); c.quadraticCurveTo(38, -1, 34, 2); c.lineTo(-8, 4); c.quadraticCurveTo(-16, 0, -12, -10); c.fill();
  if (jaw > .15) { c.fillStyle = '#fff'; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(8 + i * 5, 2); c.lineTo(10 + i * 5, 6); c.lineTo(12 + i * 5, 2); c.fill(); } }
  c.fillStyle = C(pal.d); c.beginPath(); c.ellipse(31, -3, 1.6, 1, 0, 0, 7); c.fill(); // ноздря
  c.strokeStyle = C(pal.d); c.lineWidth = .8; c.beginPath(); c.moveTo(4, -12); c.quadraticCurveTo(14, -10, 22, -6); c.stroke();
  // глаз со свечением и вертикальным зрачком
  glow(c, 6, -7, 9, pal.eye, .5 + nk * .4); c.fillStyle = `rgb(${pal.eye})`; c.beginPath(); c.ellipse(6, -7, 3.4, 2.4, -.2, 0, 7); c.fill();
  c.fillStyle = '#111'; c.fillRect(5.4, -9.2, 1.2, 4.4); c.fillStyle = C(pal.d); c.beginPath(); c.moveTo(1, -10); c.lineTo(11, -11); c.lineTo(10, -9); c.fill();
  c.fillStyle = C(shadeHex(pal.d, 1.3)); c.beginPath(); c.moveTo(-10, -9); c.quadraticCurveTo(-24, -24, -38, -22); c.quadraticCurveTo(-24, -14, -8, -3); c.fill(); // рог ближний
  for (let i = 0; i < 3; i++) { c.fillStyle = C(pal.d); c.beginPath(); c.moveTo(-10 + i * 2, 2 + i); c.lineTo(-20 + i * 2, 6 + i * 3); c.lineTo(-8 + i * 2, 5 + i); c.fill(); } // шипы на щеке
  c.restore();
  wing(false);
  // огонь и искры
  if (fire) {
    const mx = hx + 36, my = hy + 4;
    c.save(); c.globalCompositeOperation = 'lighter'; glow(c, mx + 40, my + 8, 60, '255,150,60', .35); c.restore();
    flame(c, mx, my, 110 + Math.sin(t * 9) * 10, .22, t, 16);
    if (Math.random() < .7) e.p.push({ x: mx + 60 + Math.random() * 50, y: my + 10 + Math.random() * 20, vx: 40 + Math.random() * 60, vy: -10 + Math.random() * 30, t: 0 });
  }
  c.save(); c.globalCompositeOperation = 'lighter';
  for (const s of e.p) { s.t += env.dt; s.x += s.vx * env.dt; s.y += s.vy * env.dt; s.vy += 30 * env.dt; c.fillStyle = `rgba(255,${180 - s.t * 100 | 0},60,${Math.max(0, 1 - s.t)})`; c.fillRect(s.x, s.y, 2, 2); }
  c.restore(); e.p = e.p.filter(s => s.t < 1);
  c.restore();
}

const D = (spec, draw) => ({ spec, draw });
Object.assign(EVS, {
  dog: D({ m: 'through', v: 22, hold: 6 }, (c, e, Y, t) => {
    const x = e.x, d = e.dir, st = stopped(e), wk = st ? 0 : Math.sin(t * 7);
    const nose = dog(c, x + 34 * d, Y, d, st ? 0 : t, e.seed, PPL.env);
    P(c, e, x, Y, .55, { legs: wk * 6, armL: d > 0 ? wk * .5 : -.9, armR: d > 0 ? .9 : -wk * .5, head: st ? .2 * d : 0 }, 0);
    c.strokeStyle = 'rgba(30,24,20,.85)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 15 * d, Y - 33); c.quadraticCurveTo(x + 24 * d, Y - 14, nose[0], nose[1]); c.stroke();
  }),
  cat: D({ m: 'through', v: 20, hold: 8 }, (c, e, Y, t) => streetCat(c, e.x, Y, e.dir, stopped(e) ? 0 : t, e.seed, PPL.env)),
  courier: D({ m: 'through', v: 40, hold: 6 }, (c, e, Y, t) => {
    const x = e.x, d = e.dir, st = stopped(e), C = lightCol(x);
    // велосипед
    c.strokeStyle = C('#2a2a2e'); c.lineWidth = 2.4; c.beginPath(); c.arc(x - 15, Y - 9, 9, 0, 7); c.arc(x + 15, Y - 9, 9, 0, 7); c.stroke();
    c.strokeStyle = C('#1f8a5a'); c.lineWidth = 2.6; c.beginPath(); c.moveTo(x - 15, Y - 9); c.lineTo(x - 2, Y - 24); c.lineTo(x + 10, Y - 24); c.lineTo(x + 15, Y - 9); c.moveTo(x - 2, Y - 24); c.lineTo(x + 2, Y - 9); c.lineTo(x - 15, Y - 9); c.stroke();
    if (st) P(c, e, x + 26 * d, Y, .55, { armL: 1.3, armR: -1.3 }, 0);
    else P(c, e, x, Y - 14, .48, { legs: Math.sin(t * 10) * 5, armL: 1.1 * d, armR: 1.1 * d }, 0);
    const bx = st ? x + 26 * d : x - 16 * d, by = st ? Y - 50 : Y - 50; // жёлтый короб
    c.fillStyle = C('#f2b134'); c.fillRect(bx - 11 - 6 * d, by - 6, 22, 18); c.fillStyle = C('#d8941c'); c.fillRect(bx - 11 - 6 * d, by - 6, 22, 3); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(bx - 11 - 6 * d + (d > 0 ? 0 : 17), by - 3, 5, 15);
  }),
  jogger: D({ m: 'bounce', v: 48, dur: 24 }, (c, e, Y, t) => {
    const r = Math.sin(t * 11); P(c, e, e.x, Y - Math.abs(r) * 3, .55, { legs: r * 11, armL: r * 1.2, armR: -r * 1.2 }, 0, ['#e63946', '#2a9d8f', '#3a86ff', '#ff006e'][(e.seed * 3 | 0) % 4]);
    c.fillStyle = '#ffffff'; c.fillRect(e.x - 5, Y - 61, 10, 2.4); // повязка
  }),
  pigeons: D({ m: 'still', dur: 22 }, (c, e, Y, t) => {
    const fly = t > e.dur - 4 ? (t - e.dur + 4) : 0, C = lightCol(e.x);
    for (let i = 0; i < 7; i++) {
      const s = i % 2 ? 1 : -1, px = e.x - 60 + i * 20 + fly * fly * 30 * s, py = Y - 4 - fly * fly * 40 - (i % 3) * 2, peck = !fly && Math.sin(t * 5 + i * 2) > .6;
      c.save(); c.translate(px, py); c.scale(i % 2 ? 1 : -1, 1);
      c.fillStyle = C('#8a929c'); c.beginPath(); c.ellipse(0, -5, 7, 4.5, -.2, 0, 7); c.fill();
      c.fillStyle = C('#5e6670'); c.beginPath(); c.moveTo(-5, -6); c.lineTo(-11, -3); c.lineTo(-5, -2); c.fill();
      c.fillStyle = C('#6a8a7a'); c.beginPath(); c.arc(5, peck ? -3 : -9, 3.2, 0, 7); c.fill();
      c.fillStyle = '#e0a040'; c.fillRect(7.5, peck ? -3 : -9, 2.4, 1.2); c.fillStyle = '#d04040'; c.fillRect(-2, -1, 1, 2); c.fillRect(2, -1, 1, 2);
      if (fly) { const f = Math.sin(t * 24 + i) * 7; c.fillStyle = C('#9aa2ac'); c.beginPath(); c.moveTo(-2, -6); c.lineTo(-6, -12 - f); c.lineTo(4, -7); c.fill(); }
      c.restore();
    }
    if (!fly) { c.fillStyle = 'rgba(230,200,140,.9)'; for (let i = 0; i < 8; i++) c.fillRect(e.x - 50 + i * 14, Y - 1, 1.6, 1.6); }
  }),
  umbrella: D({ m: 'through', v: 20, hold: 4 }, (c, e, Y, t) => {
    const x = e.x, d = e.dir, st = stopped(e), C = lightCol(x), cc = ['#e63946', '#ffb703', '#3a86ff', '#2a9d8f', '#8338ec'][(e.seed * 5 | 0) % 5];
    P(c, e, x, Y, .55, st ? { armR: -2.6 * d, up: true } : Object.assign(walkP(t), { armR: d > 0 ? -2.7 : 2.7, up: d > 0 }), 0);
    const ux = x + 2 * d, uy = Y - 76;
    c.strokeStyle = C('#333'); c.lineWidth = 1.6; c.beginPath(); c.moveTo(ux, uy); c.lineTo(ux, uy + 30); c.stroke();
    for (let i = 0; i < 6; i++) { c.fillStyle = C(i % 2 ? cc : '#f4f1ea'); c.beginPath(); c.moveTo(ux, uy - 14); c.arc(ux, uy, 28, Math.PI + i * Math.PI / 6, Math.PI + (i + 1) * Math.PI / 6); c.closePath(); c.fill(); }
    c.fillStyle = C('#333'); c.fillRect(ux - 1, uy - 18, 2, 5);
  }),
  stroller: D({ m: 'through', v: 18, hold: 5 }, (c, e, Y, t) => {
    const x = e.x, d = e.dir, C = lightCol(x), cc = ['#3d5a80', '#9d4edd', '#2a9d8f', '#e07a5f'][(e.seed * 4 | 0) % 4], px = x + 32 * d;
    P(c, e, x, Y, .55, Object.assign(stopped(e) ? {} : walkP(t), { armL: d > 0 ? -1.4 : 1.4, armR: d > 0 ? -1.4 : 1.4 }), 0);
    c.strokeStyle = C('#333'); c.lineWidth = 2; c.beginPath(); c.moveTo(x + 14 * d, Y - 36); c.lineTo(px - 8 * d, Y - 26); c.stroke();
    c.fillStyle = C(cc); c.beginPath(); c.moveTo(px - 14, Y - 14); c.lineTo(px + 14, Y - 14); c.quadraticCurveTo(px + 14, Y - 30, px, Y - 30); c.quadraticCurveTo(px - 14, Y - 30, px - 14, Y - 14); c.fill();
    c.fillStyle = C(shadeHex(cc, .7)); c.beginPath(); c.arc(px + 2 * d, Y - 26, 11, d > 0 ? -.2 : Math.PI + .2, d > 0 ? -Math.PI + .3 : -.3, d > 0); c.lineTo(px + 2 * d, Y - 22); c.fill();
    c.fillStyle = '#1a1a1e'; for (const wx of [-9, 9]) { c.beginPath(); c.arc(px + wx, Y - 5, 5, 0, 7); c.fill(); c.fillStyle = C('#bbb'); c.beginPath(); c.arc(px + wx, Y - 5, 1.6, 0, 7); c.fill(); c.fillStyle = '#1a1a1e'; }
  }),
  grandma: D({ m: 'through', v: 11, hold: 6 }, (c, e, Y, t) => {
    const x = e.x, d = e.dir, C = lightCol(x), w = stopped(e) ? 0 : Math.sin(t * 4);
    P(c, e, x, Y, .5, { legs: w * 4, armL: -.5 * d, armR: .7 * d, head: .25 * d }, 0, '#7a4a5a');
    c.fillStyle = C('#d8d0e0'); c.beginPath(); c.arc(x + 1, Y - 44, 6.5, Math.PI, 0); c.fill(); // платок
    c.strokeStyle = C('#5a3a24'); c.lineWidth = 2; c.beginPath(); c.moveTo(x + 13 * d, Y - 32); c.lineTo(x + 16 * d, Y); c.stroke(); // трость
    c.fillStyle = C('#2a6f4e'); c.fillRect(x - 14 * d - 6, Y - 26, 12, 12); c.fillStyle = C('#e9c46a'); c.beginPath(); c.arc(x - 14 * d - 2, Y - 27, 3, 0, 7); c.fill(); c.fillStyle = C('#e63946'); c.beginPath(); c.arc(x - 14 * d + 2, Y - 28, 2.6, 0, 7); c.fill();
  }),
  kids: D({ m: 'still', dur: 24 }, (c, e, Y, t) => {
    const x = e.x, ph = (t * .45) % 1, bx = x - 40 + ph * 80, by = Y - 8 - Math.sin(ph * Math.PI) * 42, back = Math.floor(t * .45) % 2;
    const ballX = back ? x + 40 - ph * 80 : bx;
    P(c, e, x - 48, Y, .4, { legs: Math.sin(t * 6) * 5, armL: back ? .2 : 1.6, armR: -.4, jump: Math.max(0, Math.sin(t * 6)) * 3 }, 0, undefined, 1);
    P(c, e, x + 48, Y, .4, { legs: -Math.sin(t * 6) * 5, armR: back ? -1.6 : -.2, armL: .4 }, 1, undefined, -1);
    c.fillStyle = '#fff'; c.beginPath(); c.arc(ballX, by, 6, 0, 7); c.fill(); c.fillStyle = '#e63946'; c.beginPath(); c.arc(ballX, by, 6, t * 6, t * 6 + 1.6); c.lineTo(ballX, by); c.fill();
  }),
  sweeper: D({ m: 'through', v: 8, hold: 0, stop: false }, (c, e, Y, t) => {
    const x = e.x, d = e.dir, C = lightCol(x), sw = Math.sin(t * 3);
    P(c, e, x, Y, .55, { armL: (1 + sw * .3) * d, armR: (1.2 + sw * .3) * d, legs: sw * 3 }, 0, '#f77f00');
    c.fillStyle = C('#d9ff4a'); c.fillRect(x - 6, Y - 40, 12, 2); c.fillRect(x - 6, Y - 32, 12, 2); // светоотражатели
    c.strokeStyle = C('#8a6a3a'); c.lineWidth = 2; c.beginPath(); c.moveTo(x + 10 * d, Y - 40); c.lineTo(x + (24 + sw * 8) * d, Y - 3); c.stroke();
    c.fillStyle = C('#c8a050'); c.beginPath(); c.moveTo(x + (18 + sw * 8) * d, Y); c.lineTo(x + (30 + sw * 8) * d, Y); c.lineTo(x + (25 + sw * 8) * d, Y - 6); c.fill();
    const pile = SEASON.cur === 'winter' ? '#eef2f8' : '#d97a2a';
    for (let i = 0; i < 6; i++) { c.fillStyle = C(pile); c.beginPath(); c.arc(x + (34 + i * 4) * d, Y - 2 - (i % 2) * 2, 3, 0, 7); c.fill(); }
  }),
  icecream: D({ m: 'still', dur: 26 }, (c, e, Y, t) => {
    const x = e.x, C = lightCol(x), hot = SEASON.cur === 'winter' || SEASON.cur === 'autumn';
    P(c, e, x - 30, Y, .55, { armR: -1.1, armL: .3 }, 0, '#f4f1ea', 1);
    c.fillStyle = C(hot ? '#7a3e2a' : '#f8f3e6'); c.fillRect(x - 14, Y - 40, 46, 30); c.fillStyle = C(hot ? '#e9c46a' : '#8ecae6'); c.fillRect(x - 14, Y - 26, 46, 5);
    c.fillStyle = '#1a1a1e'; for (const wx of [-6, 24]) { c.beginPath(); c.arc(x + wx, Y - 6, 6, 0, 7); c.fill(); }
    c.strokeStyle = C('#666'); c.lineWidth = 1.6; c.beginPath(); c.moveTo(x + 9, Y - 40); c.lineTo(x + 9, Y - 74); c.stroke();
    for (let i = 0; i < 6; i++) { c.fillStyle = C(i % 2 ? (hot ? '#c1121f' : '#ff8fab') : '#f4f1ea'); c.beginPath(); c.moveTo(x + 9, Y - 84); c.arc(x + 9, Y - 70, 28, Math.PI + i * Math.PI / 6, Math.PI + (i + 1) * Math.PI / 6); c.fill(); }
    if (hot) { for (let i = 0; i < 2; i++) { c.strokeStyle = `rgba(255,255,255,${.5 - ((t * .7 + i * .5) % 1) * .5})`; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x + 2 + i * 12, Y - 44); c.quadraticCurveTo(x + 6 + i * 12, Y - 52 - Math.sin(t * 2) * 3, x + 2 + i * 12, Y - 60); c.stroke(); } c.fillStyle = C('#fff'); c.fillRect(x, Y - 46, 6, 6); c.fillRect(x + 12, Y - 46, 6, 6); }
    else { for (const [cx, col] of [[x + 2, '#ffd6e0'], [x + 14, '#c3f0ca']]) { c.fillStyle = C('#c98a4a'); c.beginPath(); c.moveTo(cx - 4, Y - 44); c.lineTo(cx, Y - 36); c.lineTo(cx + 4, Y - 44); c.fill(); c.fillStyle = C(col); c.beginPath(); c.arc(cx, Y - 46, 4.4, 0, 7); c.fill(); } }
  }),
  skate: D({ m: 'bounce', v: 62, dur: 24 }, (c, e, Y, t) => {
    const x = e.x, ol = Math.max(0, Math.sin(t * 1.6)) > .9 ? (Math.sin(t * 1.6) - .9) * 160 : 0, C = lightCol(x);
    c.save(); c.translate(x, Y - 4 - ol); c.rotate(ol ? -.2 * e.dir : 0);
    c.fillStyle = C('#e76f51'); c.beginPath(); c.moveTo(-18, -3); c.lineTo(18, -3); c.quadraticCurveTo(22, -3, 22, -6); c.lineTo(22, 0); c.lineTo(-22, 0); c.lineTo(-22, -6); c.quadraticCurveTo(-22, -3, -18, -3); c.fill();
    c.fillStyle = '#eee'; c.beginPath(); c.arc(-12, 2, 2.6, 0, 7); c.arc(12, 2, 2.6, 0, 7); c.fill(); c.restore();
    P(c, e, x, Y - 7 - ol, .55, { legs: 7, armL: 1.3, armR: -1.3, head: Math.sin(t * 3) * .15, hair: true }, 0);
  }),
  mail: D({ m: 'through', v: 20, hold: 6 }, (c, e, Y, t) => {
    const x = e.x, d = e.dir, st = stopped(e), C = lightCol(x);
    P(c, e, x, Y, .55, st ? { armR: -1.5 * d, armL: .3 } : walkP(t), 0, '#2e5d8c');
    c.fillStyle = C('#2e5d8c'); c.fillRect(x - 6, Y - 64, 12, 4); c.fillRect(x - 7, Y - 61, 14, 2); // фуражка
    c.fillStyle = C('#8a5a2b'); c.fillRect(x - 16 * d - 7, Y - 42, 14, 14); c.fillStyle = C('#f4f1ea'); c.fillRect(x - 16 * d - 4, Y - 46, 8, 5);
    if (st) { const k = (e.held * .8) % 1; c.fillStyle = C('#f4f1ea'); c.fillRect(x + 20 * d - 4, Y - 50 - k * 10, 9, 6); c.strokeStyle = C('#c0392b'); c.lineWidth = .8; c.beginPath(); c.moveTo(x + 20 * d - 4, Y - 50 - k * 10); c.lineTo(x + 20 * d + .5, Y - 47 - k * 10); c.lineTo(x + 20 * d + 5, Y - 50 - k * 10); c.stroke(); }
  }),
  couple: D({ m: 'through', v: 16, hold: 7 }, (c, e, Y, t) => {
    const x = e.x, d = e.dir, st = stopped(e), w = st ? {} : walkP(t, 6);
    P(c, e, x - 12 * d, Y, .55, Object.assign({}, w, { armR: d > 0 ? .9 : w.armR, armL: d < 0 ? -.9 : w.armL }), 0);
    P(c, e, x + 12 * d, Y, .5, Object.assign({}, w, { armL: d > 0 ? -.9 : w.armL, armR: d < 0 ? .9 : w.armR, head: st ? -.25 * d : 0 }), 1, undefined, st ? -d : d);
    if (st) for (let i = 0; i < 3; i++) { const k = (t * .5 + i / 3) % 1; c.globalAlpha *= 1 - k; c.fillStyle = '#ff4d79'; c.font = 'bold 14px serif'; c.fillText('♥', x - 5 + Math.sin(t * 2 + i) * 8, Y - 66 - k * 40); c.globalAlpha /= Math.max(.01, 1 - k); }
  }),
  scooter: D({ m: 'bounce', v: 70, dur: 22 }, (c, e, Y, t) => {
    const x = e.x, d = e.dir, C = lightCol(x);
    c.strokeStyle = C('#333'); c.lineWidth = 3; c.beginPath(); c.moveTo(x - 14, Y - 5); c.lineTo(x + 14, Y - 5); c.lineTo(x + 14 * d, Y - 44); c.lineTo(x + 8 * d, Y - 44); c.stroke();
    c.fillStyle = '#1a1a1e'; c.beginPath(); c.arc(x - 14, Y - 4, 4, 0, 7); c.arc(x + 14, Y - 4, 4, 0, 7); c.fill(); c.fillStyle = '#5cf'; c.fillRect(x + 14 * d - 2, Y - 40, 3, 2);
    P(c, e, x - 2 * d, Y - 6, .5, { legs: 3, armL: -1.25 * d, armR: -1.25 * d }, 0);
  }),
  painter: D({ m: 'still', dur: 30, x: 380 }, (c, e, Y, t) => {
    const x = e.x, C = lightCol(x);
    P(c, e, x - 30, Y, .55, { armR: -1.4 + Math.sin(t * 4) * .25, armL: .4 }, 0, '#6a4c93', 1);
    c.fillStyle = C('#1f2328'); c.beginPath(); c.ellipse(x - 30, Y - 61, 8, 3, 0, 0, 7); c.fill(); c.fillRect(x - 33, Y - 66, 6, 5); // берет
    c.strokeStyle = C('#8a6a3a'); c.lineWidth = 2.4; c.beginPath(); c.moveTo(x + 4, Y); c.lineTo(x + 18, Y - 70); c.lineTo(x + 32, Y); c.moveTo(x + 18, Y - 70); c.lineTo(x + 22, Y); c.stroke();
    c.fillStyle = C('#f4f0e4'); c.fillRect(x - 2, Y - 68, 40, 32); c.strokeStyle = C('#5a3a24'); c.lineWidth = 1; c.strokeRect(x - 2, Y - 68, 40, 32);
    const k = cl(t / (e.dur - 4)); c.save(); c.beginPath(); c.rect(x - 1, Y - 67, 38 * Math.min(1, k * 2), 30); c.clip(); // картина: небо, дома, дерево
    c.fillStyle = '#8ecae6'; c.fillRect(x - 1, Y - 67, 38, 14); c.fillStyle = '#e07a5f'; c.fillRect(x + 2, Y - 56, 8, 14); c.fillStyle = '#f2cc8f'; c.fillRect(x + 12, Y - 60, 9, 18); c.fillStyle = '#81b29a'; c.fillRect(x + 23, Y - 54, 8, 12); c.restore();
    if (k > .5) { c.fillStyle = '#3d8c4a'; c.beginPath(); c.arc(x + 30, Y - 56, 5 * Math.min(1, (k - .5) * 3), 0, 7); c.fill(); c.fillStyle = '#ffd166'; c.beginPath(); c.arc(x + 4, Y - 63, 3 * Math.min(1, (k - .5) * 3), 0, 7); c.fill(); }
    c.fillStyle = C('#c8a46a'); c.beginPath(); c.ellipse(x - 42, Y - 42, 7, 5, 0, 0, 7); c.fill(); for (const [dx, col] of [[-45, '#e63946'], [-41, '#3a86ff'], [-38, '#ffd166']]) { c.fillStyle = col; c.beginPath(); c.arc(x + dx, Y - 43, 1.4, 0, 7); c.fill(); }
  }),
  tea: D({ m: 'still', dur: 28, x: 420 }, (c, e, Y, t) => {
    const x = e.x, C = lightCol(x), sip = Math.max(0, Math.sin(t * .8)) ** 3;
    c.fillStyle = C('#2a2a30'); c.fillRect(x - 3, Y - 28, 3, 28); c.beginPath(); c.ellipse(x - 1.5, Y - 28, 14, 3, 0, 0, 7); c.fill(); c.fillRect(x - 10, Y - 1, 17, 2);
    c.fillStyle = C('#6a4a30'); c.fillRect(x - 32, Y - 22, 14, 3); c.fillRect(x - 31, Y - 22, 2, 22); c.fillRect(x - 21, Y - 22, 2, 22); c.fillRect(x - 33, Y - 40, 2, 18); // стул
    P(c, e, x - 25, Y - 8, .5, { legs: 9, armR: -1.5 - sip * .9, armL: .2, head: sip * -.2 }, 0, undefined, 1);
    c.fillStyle = C('#f4f1ea'); c.fillRect(x - 6 - (1 - sip) * 0 - sip * 8, Y - 34 - sip * 18, 7, 6);
    for (let i = 0; i < 2; i++) { const k = (t * .6 + i * .5) % 1; c.strokeStyle = `rgba(255,255,255,${.6 * (1 - k)})`; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x - 3 - sip * 8 + i * 3, Y - 36 - sip * 18); c.quadraticCurveTo(x + Math.sin(t * 2 + i) * 4 - sip * 8, Y - 42 - k * 10 - sip * 18, x - 3 - sip * 8 + i * 3, Y - 48 - k * 14 - sip * 18); c.stroke(); }
  }),
  balloon: D({ m: 'still', dur: 22 }, (c, e, Y, t) => {
    const x = e.x, cc = ['#e63946', '#ffb703', '#3a86ff', '#8338ec'][(e.seed * 4 | 0) % 4], go = t > e.dur - 7 ? (t - e.dur + 7) : 0;
    P(c, e, x, Y, .42, go ? { armR: -2.8, up: true, head: -.3, jump: Math.max(0, Math.sin(t * 8)) * 3 } : { armR: -2.6, up: true, legs: Math.sin(t * 2) * 2 }, 0);
    const bx = x + 12 + Math.sin(t * 1.3) * 4 + go * 6, by = Y - 92 - go * go * 12;
    c.strokeStyle = 'rgba(240,240,240,.8)'; c.lineWidth = .8; c.beginPath(); c.moveTo(go ? bx : x + 12, go ? by + 30 : Y - 58); c.quadraticCurveTo(bx - 4, by + 20, bx, by + 14); c.stroke();
    c.fillStyle = cc; c.beginPath(); c.ellipse(bx, by, 11, 14, 0, 0, 7); c.fill(); c.fillStyle = 'rgba(255,255,255,.45)'; c.beginPath(); c.ellipse(bx - 4, by - 5, 3, 4.5, -.4, 0, 7); c.fill(); c.fillStyle = cc; c.beginPath(); c.moveTo(bx - 2, by + 15); c.lineTo(bx + 2, by + 15); c.lineTo(bx, by + 12); c.fill();
  }),
  window: D({ m: 'still', dur: 22 }, (c, e, Y, t) => {
    // в окне дома напротив зажигается свет и кто-то танцует, шторы распахнуты
    const hx = -HS.ox + PPL.env.par[0] * 3, list = HS.wins.filter(w => w.kind !== 'porch' && w.x + HS.ox + hx > 300 && w.x + HS.ox + hx < 420 && w.y < 300);
    const w = list[(e.seed * 97 | 0) % Math.max(1, list.length)]; if (!w) return;
    const wx = w.x + HS.ox + hx, wy = w.y, on = Math.sin(t * 8) > 0;
    glow(c, wx + w.w / 2, wy + w.h / 2, 28, '255,200,120', .35);
    c.fillStyle = on ? '#ffe08a' : '#ffc860'; c.fillRect(wx + 1, wy + 1, w.w - 2, w.h - 2);
    c.fillStyle = '#5a2a6a'; const j = Math.abs(Math.sin(t * 6)) * 2; c.beginPath(); c.arc(wx + w.w / 2, wy + 5 - j, 2.4, 0, 7); c.fill(); c.fillRect(wx + w.w / 2 - 2, wy + 7 - j, 4, 8);
    c.strokeStyle = '#5a2a6a'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(wx + w.w / 2 - 2, wy + 8 - j); c.lineTo(wx + w.w / 2 - 5, wy + (on ? 3 : 10)); c.moveTo(wx + w.w / 2 + 2, wy + 8 - j); c.lineTo(wx + w.w / 2 + 5, wy + (on ? 10 : 3)); c.stroke();
    c.fillStyle = '#c0392b'; c.fillRect(wx + 1, wy + 1, 2.5, w.h - 2); c.fillRect(wx + w.w - 3.5, wy + 1, 2.5, w.h - 2);
    note(c, wx + w.w + 4, wy, t);
  }),
  duel: D({ m: 'still', dur: 24 }, (c, e, Y, t) => {
    const x = e.x, sw = Math.sin(t * 5), lu = Math.max(0, Math.sin(t * 2.2)) * 12;
    P(c, e, x - 32 + lu, Y, .58, { armR: -1.7 + sw * .5, armL: .9, legs: 9 }, 0, '#f4f4f4', 1);
    P(c, e, x + 32 - lu, Y, .58, { armL: 1.7 - sw * .5, armR: -.9, legs: 9 }, 1, '#f4f4f4', -1);
    c.fillStyle = '#2a2a30'; for (const [fx, s] of [[x - 32 + lu, 1], [x + 32 - lu, -1]]) { c.fillRect(fx - 5 + s, Y - 54, 10, 9); c.strokeStyle = '#777'; c.lineWidth = .5; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(fx - 4 + s, Y - 53 + i * 2.2); c.lineTo(fx + 5 + s, Y - 53 + i * 2.2); c.stroke(); } }
    c.strokeStyle = '#e8edf2'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x - 16 + lu, Y - 44); c.lineTo(x + 4 + lu + sw * 8, Y - 54 - sw * 6); c.moveTo(x + 16 - lu, Y - 44); c.lineTo(x - 4 - lu - sw * 8, Y - 54 + sw * 6); c.stroke();
    if (Math.abs(sw) > .96) { c.fillStyle = '#fff6b0'; for (let i = 0; i < 5; i++) c.fillRect(x + Math.cos(i * 1.3) * 6, Y - 54 + Math.sin(i * 1.3) * 6, 1.6, 1.6); }
  }),
  sax: D({ m: 'still', dur: 30 }, (c, e, Y, t) => {
    const x = e.x, C = lightCol(x), b = PPL.env.bass || 0;
    P(c, e, x, Y, .6, { armL: .95, armR: -.75, head: Math.sin(t * 2) * .2 - .1, legs: 5 }, 0, '#1f2328', 1);
    c.fillStyle = C('#1f2328'); c.fillRect(x - 9, Y - 75, 18, 3); c.fillRect(x - 6, Y - 82, 12, 7); // шляпа
    c.strokeStyle = C('#d9a63a'); c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.moveTo(x + 4, Y - 62); c.lineTo(x + 6, Y - 38); c.quadraticCurveTo(x + 8, Y - 26, x + 16, Y - 32); c.stroke();
    c.fillStyle = C('#f2c14e'); c.beginPath(); c.ellipse(x + 17, Y - 34, 4, 5 + b * 2, .4, 0, 7); c.fill();
    c.fillStyle = C('#3a2a20'); c.fillRect(x + 22, Y - 5, 28, 5); c.fillStyle = C('#7a2e3a'); c.fillRect(x + 24, Y - 4, 24, 3); for (let i = 0; i < Math.min(8, t / 3); i++) { c.fillStyle = '#ffd24a'; c.fillRect(x + 26 + i * 3, Y - 5, 2, 2); }
    note(c, x + 22, Y - 56, t); note(c, x + 30, Y - 70, t + .5);
  }),
  break: D({ m: 'still', dur: 24 }, (c, e, Y, t) => {
    const x = e.x, C = lightCol(x), ph = Math.floor(t / 4) % 3;
    c.fillStyle = C('#b08a5a'); c.fillRect(x - 34, Y - 2, 68, 3);
    boombox(c, x + 50, Y, C, PPL.env.bass || 0);
    if (ph === 1) { c.save(); c.translate(x, Y - 26); c.rotate(Math.PI); P(c, e, 0, -32, .5, { armL: 2.6, armR: -2.6, up: true, legs: 12 + Math.sin(t * 12) * 8 }, 0); c.restore(); } // стойка на голове
    else if (ph === 2) { c.save(); c.translate(x, Y - 14); c.rotate(t * 8); P(c, e, 0, 26, .45, { legs: 16, armL: 1.6, armR: -1.6 }, 0); c.restore(); } // вертушка
    else P(c, e, x, Y, .55, { legs: Math.sin(t * 8) * 9, armL: 1.8 + Math.sin(t * 8) * .6, armR: -1.8 - Math.cos(t * 8) * .6, up: true, jump: Math.abs(Math.sin(t * 8)) * 4 }, 0);
    note(c, x + 50, Y - 22, t);
  }),
  drone: D({ m: 'bounce', v: 34, dur: 24 }, (c, e, Y, t) => {
    const x = e.x, y = 236 + Math.sin(t * 2) * 10, b = PPL.env.bass || 0;
    c.fillStyle = '#2a2a30'; c.fillRect(x - 10, y - 3, 20, 6); c.strokeStyle = '#2a2a30'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 16, y - 5); c.lineTo(x + 16, y - 5); c.stroke();
    for (const sd of [-1, 1]) { c.strokeStyle = 'rgba(200,210,220,.7)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x + sd * 16 - 7 * Math.cos(t * 50), y - 7); c.lineTo(x + sd * 16 + 7 * Math.cos(t * 50), y - 7); c.stroke(); glow(c, x + sd * 16, y, 8 + b * 6, sd > 0 ? '255,60,200' : '60,220,255', .7); }
    c.fillStyle = '#5cf'; c.fillRect(x - 2, y + 3, 4, 3);
    if (PPL.env.dark > .3) { c.fillStyle = 'rgba(180,240,255,.12)'; c.beginPath(); c.moveTo(x - 2, y + 5); c.lineTo(x - 30, Y); c.lineTo(x + 30, Y); c.lineTo(x + 2, y + 5); c.fill(); }
  }),
  dance: D({ m: 'still', dur: 24 }, (c, e, Y, t) => {
    const x = e.x, C = lightCol(x), bt = PPL.env.beat, b = PPL.env.bass || 0;
    boombox(c, x - 46, Y, C, b);
    for (let i = 0; i < 2; i++) { const ph = t * 6 + i * 1.5; P(c, e, x - 8 + i * 34, Y, .55 - i * .05, { up: true, armL: 2.2 + Math.sin(ph) * .6, armR: -2.2 - Math.cos(ph) * .6, legs: Math.abs(Math.sin(ph)) * 8, jump: (bt ? 5 : 0) + Math.abs(Math.sin(ph)) * 2, head: Math.sin(ph) * .2 }, i); }
    note(c, x - 46, Y - 24, t);
  }),
  bang: D({ m: 'still', dur: 24 }, (c, e, Y, t) => {
    const x = e.x, b = PPL.env.bass || 0;
    P(c, e, x, Y, .6, { head: Math.sin(t * 11) * (.6 + b * .6), hair: true, armL: 2.5, armR: -.4, up: true, legs: 6 }, 0, '#1a1a1e', 1);
    c.fillStyle = '#c0c0c8'; for (let i = 0; i < 4; i++) c.fillRect(x - 7 + i * 4, Y - 48, 1.6, 1.6); // заклёпки
    const hx = x - Math.sin(2.5) * 30 * .6 * .86, hy = Y - (78 + Math.cos(2.5) * 30) * .6 * .86; // «коза»
    c.fillStyle = '#eec19e'; c.fillRect(hx - 2, hy - 7, 1.6, 6); c.fillRect(hx + 1.5, hy - 7, 1.6, 6);
  }),
  /* ---------------- большие ---------------- */
  busker: D({ m: 'still', dur: 60, x: 400 }, (c, e, Y, t) => {
    const x = e.x, C = lightCol(x);
    P(c, e, x, Y, .62, { armL: .8 + Math.sin(t * 9) * .15, armR: -1, head: Math.sin(t * 2) * .2, legs: 5, guitar: true }, 0, undefined, -1);
    c.fillStyle = C('#1f2328'); c.fillRect(x + 18, Y - 8, 36, 8); c.fillStyle = C('#7a2e3a'); c.fillRect(x + 20, Y - 7, 32, 6); for (let i = 0; i < Math.min(10, t / 3); i++) { c.fillStyle = '#ffd24a'; c.fillRect(x + 22 + i * 3, Y - 8, 2, 2); }
    for (let i = 0; i < 3; i++) if (t > 3 + i * 5) P(c, e, x - 50 - i * 34, Y, .52, { head: Math.sin(t * 3 + i) * .2, armL: .3, armR: -.3 }, i + 1, undefined, 1);
    note(c, x + 10, Y - 70, t); note(c, x - 4, Y - 84, t + .4);
  }),
  parade: D({ m: 'through', v: 14, hold: 0, stop: false }, (c, e, Y, t) => {
    const d = e.dir, b = PPL.env.bass || 0;
    for (let i = 0; i < 6; i++) {
      const px = e.x - i * 34 * d, st = Math.sin(t * 6 + i * .5), col = i % 2 ? '#c1121f' : '#1d3557';
      P(c, e, px, Y - Math.abs(st) * 2, .55, { legs: st * 7, armL: i === 1 ? 1.4 : .6 * st, armR: i === 1 ? -1.4 : -.6 * st }, i, col);
      c.fillStyle = '#f4f1ea'; c.fillRect(px - 5, Y - 72, 10, 10); c.fillStyle = '#ffd24a'; c.fillRect(px - 5, Y - 63, 10, 2); c.fillRect(px - 1, Y - 76, 2, 4); // кивер
      c.fillStyle = '#ffd24a'; c.fillRect(px - 2, Y - 50, 4, 1.6); c.fillRect(px - 2, Y - 44, 4, 1.6);
      if (i === 0) { c.fillStyle = '#c9a45c'; c.fillRect(px + 10 * d, Y - 104, 2, 64); c.fillStyle = ['#e63946', '#ffb703', '#2a9d8f'][(t * .5 | 0) % 3]; c.beginPath(); c.moveTo(px + 11 * d, Y - 104); c.lineTo(px + (11 + 26 + Math.sin(t * 4) * 3) * d, Y - 97); c.lineTo(px + 11 * d, Y - 88); c.fill(); }
      if (i === 1) { c.fillStyle = '#f4f1ea'; c.beginPath(); c.ellipse(px + 8 * d, Y - 34, 10, 8, 0, 0, 7); c.fill(); c.fillStyle = '#c1121f'; c.fillRect(px + 8 * d - 10, Y - 36, 20, 3); }
      if (i === 2 || i === 4) { c.fillStyle = '#e0b040'; c.fillRect(px + 8 * d, Y - 48, 12 * d, 2.4); c.beginPath(); c.arc(px + 21 * d, Y - 47, 3 + b, 0, 7); c.fill(); }
      if (i === 3) { c.strokeStyle = '#e0b040'; c.lineWidth = 3; c.beginPath(); c.arc(px + 2 * d, Y - 52, 10, 0, 5.5); c.stroke(); }
    }
    note(c, e.x - 60 * d, Y - 100, t); note(c, e.x - 120 * d, Y - 90, t + .5);
  }),
  fireworks: D({ m: 'still', dur: 60 }, (c, e, Y, t) => {
    const b = PPL.env.bass || 0;
    if (!e.p.length || (e.p.length < 6 && Math.random() < .025 + b * .04)) e.p.push({ x: 290 + Math.random() * 150, y: 60 + Math.random() * 100, t: 0, h: Math.random() * 360, n: 18 + (Math.random() * 10 | 0) });
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const f of e.p) {
      f.t += PPL.env.dt;
      if (f.t < .8) { const k = f.t / .8; c.fillStyle = '#ffe9a8'; c.fillRect(f.x - 1, Y - 30 - (Y - 30 - f.y) * k, 2, 6); c.fillStyle = 'rgba(255,200,120,.4)'; c.fillRect(f.x - .5, Y - 30 - (Y - 30 - f.y) * k + 6, 1, 14); continue; }
      const k = f.t - .8, r = 10 + k * 60 * (1 - k * .3), a = Math.max(0, 1 - k / 1.6);
      for (let i = 0; i < f.n; i++) { const an = i / f.n * 6.283; const px = f.x + Math.cos(an) * r, py = f.y + Math.sin(an) * r + k * k * 18;
        c.strokeStyle = `hsla(${f.h + i * 4},95%,65%,${a})`; c.lineWidth = 1.6; c.beginPath(); c.moveTo(px, py); c.lineTo(px - Math.cos(an) * 6, py - Math.sin(an) * 6 - 2); c.stroke(); }
      if (k < .15) glow(c, f.x, f.y, 30, '255,240,200', .5);
    }
    c.restore(); e.p = e.p.filter(f => f.t < 2.6);
    for (let i = 0; i < 3; i++) P(c, e, 310 + i * 50, Y, .5, { armR: -2.6, up: true, head: -.2, armL: .3 }, i, undefined, i % 2 ? -1 : 1);
  }),
  sabers: D({ m: 'still', dur: 50 }, (c, e, Y, t) => {
    const x = e.x, sw = Math.sin(t * 4), lu = Math.max(0, Math.sin(t * 1.7)) * 16;
    P(c, e, x - 36 + lu, Y, .62, { armR: -1.6 + sw, armL: .9, legs: 9, jump: Math.max(0, Math.sin(t * 1.3)) * 10 }, 0, '#d8c8a8', 1);
    P(c, e, x + 36 - lu, Y, .62, { armL: 1.6 - sw, armR: -.9, legs: 9 }, 1, '#2a2226', -1);
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    for (const [sx, col, sg] of [[x - 22 + lu, '80,200,255', 1], [x + 22 - lu, '255,70,90', -1]]) {
      const ex = x + sg * -2 + sw * 10 * sg, ey = Y - 96 - sw * 8;
      for (const [w, a] of [[9, .12], [5, .3], [2.4, 1]]) { c.strokeStyle = `rgba(${col},${a})`; c.lineWidth = w; c.beginPath(); c.moveTo(sx, Y - 58); c.lineTo(ex, ey); c.stroke(); }
      c.strokeStyle = '#fff'; c.lineWidth = 1; c.beginPath(); c.moveTo(sx, Y - 58); c.lineTo(ex, ey); c.stroke();
    }
    if (Math.abs(sw) > .95) glow(c, x, Y - 94, 16, '255,255,230', .9);
    c.restore();
  }),
  robot: D({ m: 'through', v: 12, hold: 10 }, (c, e, Y, t) => {
    const x = e.x, d = e.dir, st = stopped(e), step = st ? 0 : Math.sin(t * 2.4), b = PPL.env.bass || 0, hop = st ? Math.max(0, Math.sin(e.held * 1.2)) * 50 : 0;
    const by = Y - hop, C = lightCol(x), m = '#8d99ae', dk = '#5c677d';
    c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(x, Y, 40, 5, 0, 0, 7); c.fill();
    c.fillStyle = C(dk); c.fillRect(x - 22 + step * 6, by - 64, 16, 64); c.fillRect(x + 6 - step * 6, by - 64, 16, 64); c.fillRect(x - 26 + step * 6, by - 8, 24, 8); c.fillRect(x + 2 - step * 6, by - 8, 24, 8);
    if (hop > 4) for (const fx of [x - 14, x + 14]) flame(c, fx, by + 2, 26 + Math.random() * 10, Math.PI / 2, t, 6);
    c.fillStyle = C(m); c.fillRect(x - 32, by - 140, 64, 80); c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(x - 32, by - 140, 8, 80); c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(x + 24, by - 140, 8, 80);
    c.fillStyle = '#1a1a22'; c.fillRect(x - 18, by - 126, 36, 26); for (let i = 0; i < 6; i++) { c.fillStyle = `hsl(${(i * 50 + t * 120) % 360} 90% ${40 + b * 30}%)`; c.fillRect(x - 15 + i * 5.5, by - 104 - (Math.sin(t * 8 + i) * .5 + .5) * 18 * (.4 + b), 4, (Math.sin(t * 8 + i) * .5 + .5) * 18 * (.4 + b)); }
    const arm = Math.sin(t * 3) * .3;
    c.fillStyle = C(dk); c.save(); c.translate(x - 36, by - 134); c.rotate(.2 + arm); c.fillRect(-8, 0, 14, 62); c.fillStyle = C(m); c.fillRect(-10, 58, 18, 12); c.restore();
    c.save(); c.translate(x + 36, by - 134); c.rotate(st ? -2.6 + Math.sin(t * 6) * .3 : -.2 - arm); c.fillStyle = C(dk); c.fillRect(-6, 0, 14, 62); c.fillStyle = C(m); c.fillRect(-8, 58, 18, 12); c.restore();
    c.fillStyle = C(m); c.fillRect(x - 22, by - 176, 44, 34); c.fillStyle = C(dk); c.fillRect(x - 4, by - 190, 3, 14); c.fillStyle = t % 1 < .5 ? '#ff3b3b' : '#ffb0b0'; c.beginPath(); c.arc(x - 2.5, by - 192, 3, 0, 7); c.fill();
    c.fillStyle = '#111'; c.fillRect(x - 17, by - 166, 34, 12); glow(c, x - 8 + d * 2, by - 160, 7, '120,240,255', .9); glow(c, x + 8 + d * 2, by - 160, 7, '120,240,255', .9);
    c.fillStyle = '#bff'; c.fillRect(x - 11 + d * 2, by - 162, 6, 4); c.fillRect(x + 5 + d * 2, by - 162, 6, 4);
  }),
  ufo: D({ m: 'still', dur: 45, x: 370 }, (c, e, Y, t) => {
    const ux = e.x + Math.sin(t * .6) * 40, uy = 120 + Math.sin(t * 1.3) * 8, beam = Math.sin(t * .45) > -.2, k = beam ? ((t * .45 + .2) % 2.09) / 2.09 : 0;
    if (beam) {
      c.save(); c.globalCompositeOperation = 'lighter'; const g = c.createLinearGradient(0, uy, 0, Y); g.addColorStop(0, 'rgba(140,255,200,.45)'); g.addColorStop(1, 'rgba(140,255,200,.12)');
      c.fillStyle = g; c.beginPath(); c.moveTo(ux - 14, uy + 10); c.lineTo(ux - 46, Y); c.lineTo(ux + 46, Y); c.lineTo(ux + 14, uy + 10); c.fill(); c.restore();
      // корова плывёт вверх
      const cy = Y - 14 - k * (Y - uy - 40), cx = ux, C = lightCol(cx);
      c.save(); c.translate(cx, cy); c.rotate(Math.sin(t * 2) * .3);
      c.fillStyle = C('#f4f1ea'); c.beginPath(); c.ellipse(0, 0, 16, 9, 0, 0, 7); c.fill(); c.fillStyle = '#222'; c.beginPath(); c.ellipse(-5, -2, 5, 4, 0, 0, 7); c.ellipse(7, 3, 4, 3, 0, 0, 7); c.fill();
      c.fillStyle = C('#f4f1ea'); c.beginPath(); c.ellipse(17, -5, 6, 5, 0, 0, 7); c.fill(); c.fillStyle = '#f2a0a8'; c.fillRect(20, -4, 4, 4); c.fillStyle = C('#e8e2d6'); for (const lx of [-11, -5, 6, 12]) c.fillRect(lx, 6, 3, 8);
      c.restore();
    }
    c.fillStyle = '#7d8794'; c.beginPath(); c.ellipse(ux, uy + 4, 52, 9, 0, 0, 7); c.fill();
    c.fillStyle = '#b8c0cc'; c.beginPath(); c.ellipse(ux, uy, 52, 12, 0, Math.PI, 0); c.fill(); c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(ux - 40, uy - 3, 80, 1.6);
    c.fillStyle = 'rgba(170,230,255,.85)'; c.beginPath(); c.arc(ux, uy - 8, 18, Math.PI, 0); c.fill(); c.fillStyle = '#7fd67a'; c.beginPath(); c.arc(ux, uy - 12, 6, 0, 7); c.fill(); c.fillStyle = '#111'; c.fillRect(ux - 3, uy - 14, 2, 3); c.fillRect(ux + 1, uy - 14, 2, 3);
    for (let i = 0; i < 7; i++) { c.fillStyle = `hsl(${(i * 50 + t * 300) % 360} 90% 62%)`; c.beginPath(); c.arc(ux - 42 + i * 14, uy + 4, 2.6, 0, 7); c.fill(); }
  }),
  dragon: D({ m: 'sky', v: 34, dur: 50 }, (c, e, Y, t) => drawDragon(c, e, t)),
  kaiju: D({ m: 'through', v: 8, hold: 14 }, (c, e, Y, t) => {
    const x = e.x, d = e.dir, st = Math.sin(t * 1.4), b = PPL.env.bass || 0, roar = PPL.env.beat || (stopped(e) && Math.sin(e.held * 1.5) > .6);
    const nk = cl(PPL.env.dark / .6), body = nk > .5 ? '#2c3e38' : '#4a6b5c', dk = nk > .5 ? '#1e2b27' : '#33503f';
    c.save(); c.translate(x, 334 + Math.abs(st) * 3); c.scale(d, 1);
    c.fillStyle = dk; c.beginPath(); c.moveTo(-40, -40); c.quadraticCurveTo(-90, -20, -110, -60); c.quadraticCurveTo(-80, -10, -40, -10); c.fill(); // хвост
    c.fillStyle = body; c.beginPath(); c.moveTo(-44, 0); c.lineTo(-40, -150); c.quadraticCurveTo(-26, -204, 8, -214); c.quadraticCurveTo(46, -214, 52, -190); c.lineTo(48, -178); c.lineTo(26, -174); c.lineTo(22, -120); c.quadraticCurveTo(34, -60, 40, 0); c.fill();
    c.fillStyle = 'rgba(255,255,255,.08)'; c.beginPath(); c.moveTo(-30, -20); c.quadraticCurveTo(-30, -120, -20, -160); c.lineTo(-10, -150); c.quadraticCurveTo(-18, -100, -16, -20); c.fill();
    for (let i = 0; i < 8; i++) { const ky = -40 - i * 22; c.fillStyle = roar ? `rgba(120,220,255,${.6 + b * .4})` : dk; c.beginPath(); c.moveTo(-42 + i * 2.6, ky); c.lineTo(-60 + i * 3, ky - 10); c.lineTo(-38 + i * 2.6, ky - 18); c.fill(); }
    c.fillStyle = dk; c.fillRect(14, -150, 22, 10); c.fillRect(30, -150, 8, 18); // лапка
    c.fillStyle = '#ffd24a'; c.fillRect(28, -200, 9, 4); c.fillStyle = '#111'; c.fillRect(33, -200, 3, 4);
    if (roar) { c.fillStyle = '#7a1a1a'; c.beginPath(); c.moveTo(50, -186); c.lineTo(30, -180); c.lineTo(48, -174); c.fill(); c.save(); c.globalCompositeOperation = 'lighter'; for (let i = 0; i < 3; i++) { c.strokeStyle = `rgba(120,220,255,${.5 - i * .14})`; c.lineWidth = 2; c.beginPath(); c.arc(56, -182, 14 + i * 12 + b * 10, -.7, .7); c.stroke(); } c.restore(); }
    c.restore();
  }),
  airballoon: D({ m: 'sky', v: 9, dur: 50 }, (c, e, Y, t) => {
    const x = e.x, y = 110 + Math.sin(t * .7) * 10, cols = ['#e63946', '#ffb703', '#2a9d8f', '#f4f1ea'], burn = Math.sin(t * .9) > .7;
    for (let i = 0; i < 6; i++) { c.fillStyle = cols[i % 4]; c.beginPath(); c.moveTo(x, y - 40); c.bezierCurveTo(x - 40 + i * 13, y - 42, x - 40 + i * 13, y + 10, x - 12 + i * 4.8, y + 30); c.lineTo(x - 12 + (i + 1) * 4.8, y + 30); c.bezierCurveTo(x - 40 + (i + 1) * 13, y + 10, x - 40 + (i + 1) * 13, y - 42, x, y - 40); c.fill(); }
    c.fillStyle = 'rgba(255,255,255,.25)'; c.beginPath(); c.ellipse(x - 14, y - 16, 6, 18, -.2, 0, 7); c.fill();
    c.strokeStyle = '#5a4636'; c.lineWidth = .8; c.beginPath(); c.moveTo(x - 12, y + 30); c.lineTo(x - 8, y + 44); c.moveTo(x + 17, y + 30); c.lineTo(x + 8, y + 44); c.stroke();
    if (burn) flame(c, x, y + 38, 12, -Math.PI / 2, t, 4);
    c.fillStyle = '#8a5a2b'; c.fillRect(x - 9, y + 44, 18, 11); c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(x - 9, y + 50, 18, 1.4);
    c.fillStyle = '#eec19e'; c.beginPath(); c.arc(x - 3, y + 42, 3, 0, 7); c.arc(x + 4, y + 42, 3, 0, 7); c.fill(); c.fillStyle = '#e63946'; c.fillRect(x + 1, y + 38, 6, 2.4);
  }),
  meteors: D({ m: 'still', dur: 50 }, (c, e, Y, t) => {
    if (Math.random() < .06) e.p.push({ x: 320 + Math.random() * 220, y: -10 + Math.random() * 40, t: 0, s: .7 + Math.random() * .6 });
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const m of e.p) { m.t += PPL.env.dt; const mx = m.x - m.t * 240 * m.s, my = m.y + m.t * 170 * m.s, a = Math.max(0, 1 - m.t / 1.3);
      const g = c.createLinearGradient(mx, my, mx + 46, my - 32); g.addColorStop(0, `rgba(255,255,230,${a})`); g.addColorStop(1, 'rgba(160,200,255,0)'); c.strokeStyle = g; c.lineWidth = 2; c.beginPath(); c.moveTo(mx, my); c.lineTo(mx + 46, my - 32); c.stroke();
      c.fillStyle = `rgba(255,255,240,${a})`; c.fillRect(mx - 1.2, my - 1.2, 2.4, 2.4); }
    c.restore(); e.p = e.p.filter(m => m.t < 1.3);
    for (let i = 0; i < 3; i++) P(c, e, 310 + i * 48, Y, .5, { armR: i === 1 ? -2.4 : -.3, up: i === 1, head: -.35, armL: .3 }, i, undefined, -1);
  }),
  flashmob: D({ m: 'still', dur: 50, x: 370 }, (c, e, Y, t) => {
    const bt = PPL.env.beat, ph = Math.floor(t * 1.2) % 4;
    for (let i = 0; i < 5; i++) { const px = e.x - 84 + i * 42, j = (bt ? 6 : 0);
      const pose = [{ up: true, armL: 2.6, armR: -2.6, legs: 4 }, { armL: 1.6, armR: -1.6, legs: 9 }, { up: true, armL: 2.8, armR: -.3, legs: 2 }, { armL: .3, armR: -1.6, legs: 6, head: .3 }][(ph + (i === 2 ? 2 : 0)) % 4];
      P(c, e, px, Y, .5, Object.assign({ jump: j }, pose), i, i === 2 ? '#e84393' : undefined, i < 2 ? 1 : -1); }
  }),
  firebreather: D({ m: 'still', dur: 50, x: 360 }, (c, e, Y, t) => {
    const x = e.x, ph = (t * .5) % 2, blow = ph > 1.2;
    P(c, e, x, Y, .6, { armL: .9, armR: -1.9, up: false, head: blow ? -.25 : 0, legs: 7 }, 0, '#7a1a1a', 1);
    const tx = x + 22, ty = Y - 76; c.strokeStyle = '#6a4a30'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(tx - 6, ty + 14); c.lineTo(tx, ty); c.stroke();
    flame(c, tx, ty, 10, -Math.PI / 2 + Math.sin(t * 7) * .2, t, 4);
    if (blow) flame(c, x + 10, Y - 50, 40 + (ph - 1.2) * 90, -.35, t, 13);
    for (let i = 0; i < 2; i++) P(c, e, x - 60 - i * 36, Y, .5, { head: blow ? -.3 : 0, armL: blow ? 2.2 : .3, armR: blow ? -2.2 : -.3, up: blow }, i + 1, undefined, 1);
  }),
  juggler: D({ m: 'still', dur: 50, x: 380 }, (c, e, Y, t) => {
    const x = e.x + Math.sin(t * 1.2) * 8, C = lightCol(x), wy = Y - 12;
    c.strokeStyle = C('#333'); c.lineWidth = 2.4; c.beginPath(); c.arc(x, wy, 12, 0, 7); c.stroke(); for (let i = 0; i < 4; i++) { const a = t * 3 + i * 1.57; c.beginPath(); c.moveTo(x, wy); c.lineTo(x + Math.cos(a) * 12, wy + Math.sin(a) * 12); c.stroke(); }
    c.beginPath(); c.moveTo(x, wy); c.lineTo(x, wy - 28); c.stroke();
    P(c, e, x, wy - 26, .55, { armL: 1.2 + Math.sin(t * 8) * .3, armR: -1.2 - Math.cos(t * 8) * .3, up: true, legs: Math.sin(t * 3) * 4 }, 0, '#e76f51', 1);
    for (let i = 0; i < 4; i++) { const a = t * 3.6 + i * 1.57, bx = x + Math.cos(a) * 26, by = wy - 92 - Math.abs(Math.sin(a)) * 34; c.save(); c.translate(bx, by); c.rotate(t * 9 + i); c.fillStyle = ['#e63946', '#ffb703', '#3a86ff', '#2a9d8f'][i]; c.beginPath(); c.ellipse(0, 0, 3, 7, 0, 0, 7); c.fill(); c.fillStyle = '#f4f1ea'; c.fillRect(-1, 5, 2, 5); c.restore(); }
  }),
  duck: D({ m: 'sky', v: 7, dur: 50 }, (c, e, Y, t) => {
    const x = e.x, d = e.dir, dy = 120 + Math.sin(t) * 8;
    c.strokeStyle = 'rgba(240,240,240,.7)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, dy + 32); c.quadraticCurveTo(x - 10 * d, Y - 80, x - 20 * d, Y - 10); c.stroke();
    c.fillStyle = '#ffd93b'; c.beginPath(); c.ellipse(x, dy, 52, 30, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(x - 46 * d, dy - 10); c.lineTo(x - 62 * d, dy - 26); c.lineTo(x - 40 * d, dy - 2); c.fill();
    c.fillStyle = '#f2c12e'; c.beginPath(); c.ellipse(x - 6 * d, dy + 4, 28, 14, .2 * d, 0, 7); c.fill();
    c.fillStyle = '#ffd93b'; c.beginPath(); c.arc(x + 34 * d, dy - 34, 22, 0, 7); c.fill(); c.fillStyle = 'rgba(255,255,255,.45)'; c.beginPath(); c.ellipse(x + 26 * d, dy - 44, 6, 4, 0, 0, 7); c.fill();
    c.fillStyle = '#ff8c1a'; c.beginPath(); c.ellipse(x + 58 * d, dy - 30, 13, 6, 0, 0, 7); c.fill(); c.fillStyle = '#111'; c.beginPath(); c.arc(x + 42 * d, dy - 40, 3.4, 0, 7); c.fill(); c.fillStyle = '#fff'; c.fillRect(x + 42 * d, dy - 42, 1.4, 1.4);
  }),
  zeppelin: D({ m: 'sky', v: 9, dur: 50 }, (c, e, Y, t) => {
    const x = e.x, zy = 84, d = e.dir;
    c.fillStyle = '#c9ccd3'; c.beginPath(); c.ellipse(x, zy, 96, 26, 0, 0, 7); c.fill(); c.fillStyle = 'rgba(255,255,255,.3)'; c.beginPath(); c.ellipse(x, zy - 12, 80, 8, 0, 0, 7); c.fill();
    c.strokeStyle = 'rgba(0,0,0,.12)'; c.lineWidth = 1; for (let i = -3; i <= 3; i++) { c.beginPath(); c.ellipse(x + i * 26, zy, 4, 25, 0, 0, 7); c.stroke(); }
    c.fillStyle = '#9aa0a8'; c.beginPath(); c.moveTo(x - 86 * d, zy); c.lineTo(x - 104 * d, zy - 22); c.lineTo(x - 96 * d, zy); c.lineTo(x - 104 * d, zy + 22); c.fill();
    c.fillStyle = '#6a6e75'; c.fillRect(x - 18, zy + 24, 36, 10); c.fillStyle = '#ffe08a'; for (let i = 0; i < 4; i++) c.fillRect(x - 14 + i * 8, zy + 26, 5, 4);
    c.fillStyle = '#1d3557'; c.fillRect(x - 56, zy - 9, 112, 18); for (let i = 0; i < 5; i++) { c.fillStyle = `hsl(${(i * 70 + t * 80) % 360} 90% 65%)`; c.font = 'bold 14px serif'; c.fillText(i % 2 ? '♫' : '♪', x - 48 + i * 22, zy + 5 + Math.sin(t * 4 + i) * 1.5); }
    c.save(); c.translate(x - 90 * d, zy); c.strokeStyle = '#555'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -9 * Math.cos(t * 30)); c.lineTo(0, 9 * Math.cos(t * 30)); c.stroke(); c.restore();
  }),
  heli: D({ m: 'sky', v: 34, dur: 40 }, (c, e, Y, t) => {
    const x = e.x, d = e.dir, hy = 120 + Math.sin(t * 2) * 6, nk = cl(PPL.env.dark / .6);
    if (nk > .3) { c.save(); c.globalCompositeOperation = 'lighter'; const sx = x + Math.sin(t * .8) * 50; const g = c.createLinearGradient(0, hy, 0, Y); g.addColorStop(0, 'rgba(255,255,220,.35)'); g.addColorStop(1, 'rgba(255,255,220,.06)'); c.fillStyle = g; c.beginPath(); c.moveTo(x + 6 * d, hy + 8); c.lineTo(sx - 22, Y); c.lineTo(sx + 22, Y); c.fill(); c.restore(); }
    c.save(); c.translate(x, hy); c.scale(d, 1);
    c.fillStyle = '#c1121f'; c.beginPath(); c.ellipse(0, 0, 24, 11, 0, 0, 7); c.fill(); c.fillRect(-58, -4, 40, 5); c.fillRect(-60, -12, 5, 14);
    c.fillStyle = 'rgba(170,220,255,.9)'; c.beginPath(); c.ellipse(10, -2, 11, 7, 0, -1.6, 1.2); c.fill();
    c.fillStyle = '#333'; c.fillRect(-2, -16, 4, 6); c.fillRect(-14, 12, 28, 2); c.fillRect(-10, 9, 2, 4); c.fillRect(8, 9, 2, 4);
    c.strokeStyle = 'rgba(40,40,46,.8)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-40 * Math.cos(t * 40), -16); c.lineTo(40 * Math.cos(t * 40), -16); c.stroke();
    c.beginPath(); c.moveTo(-58, -6 - 7 * Math.cos(t * 50)); c.lineTo(-58, -6 + 7 * Math.cos(t * 50)); c.stroke();
    c.fillStyle = t % 1 < .2 ? '#ff4040' : '#552020'; c.fillRect(-1, 10, 3, 3);
    c.restore();
  }),
  ghosts: D({ m: 'through', v: 14, hold: 8 }, (c, e, Y, t) => {
    for (let i = 0; i < 3; i++) { const gx = e.x - i * 38 * e.dir, gy = Y - 46 - Math.sin(t * 2.4 + i) * 10 - i * 8;
      c.fillStyle = 'rgba(240,245,255,.88)'; c.beginPath(); c.arc(gx, gy - 10, 15, Math.PI, 0); c.lineTo(gx + 15, gy + 14);
      for (let k = 0; k < 5; k++) c.quadraticCurveTo(gx + 15 - (k + .5) * 6, gy + 18 + Math.sin(t * 6 + k) * 2, gx + 15 - (k + 1) * 6, gy + 14); c.closePath(); c.fill();
      c.fillStyle = '#1a1a22'; c.beginPath(); c.ellipse(gx - 5 + 2 * e.dir, gy - 12, 2.6, 3.6, 0, 0, 7); c.ellipse(gx + 5 + 2 * e.dir, gy - 12, 2.6, 3.6, 0, 0, 7); c.fill();
      c.beginPath(); c.ellipse(gx + 2 * e.dir, gy - 3, 3, 2 + Math.abs(Math.sin(t * 3 + i)) * 2, 0, 0, 7); c.fill();
      c.fillStyle = 'rgba(255,170,190,.5)'; c.beginPath(); c.arc(gx - 9, gy - 6, 2.4, 0, 7); c.arc(gx + 11, gy - 6, 2.4, 0, 7); c.fill(); }
  }),
  aurora: D({ m: 'still', dur: 60 }, (c, e, Y, t) => {
    const b = PPL.env.bass || 0, a = Math.min(1, t / 5); c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) { const base = 70 + i * 26, hue = 130 + i * 50 + Math.sin(t * .3) * 20;
      for (let xx = VX0 - 10; xx < VX1 + 10; xx += 6) { const yy = base + Math.sin(xx * .025 + t * (.6 + i * .2)) * 22, h = 60 + Math.sin(xx * .05 + t) * 20;
        const g = c.createLinearGradient(0, yy - h, 0, yy); g.addColorStop(0, `hsla(${hue},90%,60%,0)`); g.addColorStop(1, `hsla(${hue},90%,60%,${(.22 + b * .15) * a})`); c.fillStyle = g; c.fillRect(xx, yy - h, 6, h); } }
    c.restore();
    for (let i = 0; i < 2; i++) P(c, e, 330 + i * 70, Y, .5, { head: -.35, armL: .3, armR: -.3 }, i, undefined, i ? -1 : 1);
  }),
  mimes: D({ m: 'still', dur: 50, x: 370 }, (c, e, Y, t) => {
    const x = e.x, ph = Math.floor(t / 6) % 2, push = Math.sin(t * 3) * 3;
    for (let i = 0; i < 2; i++) { const mx = x - 22 + i * 54;
      P(c, e, mx, Y, .56, ph === 0 ? { armL: -1.7 + (i ? 0 : .1), armR: -1.6, up: true, legs: 3 } : { armL: i ? 2.2 : 1.4, armR: i ? -1.4 : -2.2, up: i === 1, legs: 6 }, i, '#f4f4f4', i ? -1 : 1);
      c.fillStyle = '#1f2328'; for (let k = 0; k < 4; k++) c.fillRect(mx - 9, Y - 70 + k * 6, 18, 2.4); // тельняшка
      c.fillStyle = '#1f2328'; c.beginPath(); c.ellipse(mx, Y - 87, 8, 3, 0, 0, 7); c.fill(); c.fillStyle = '#c1121f'; c.fillRect(mx + 2, Y - 83, 3, 1.6); }
    if (ph === 0) { c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 1; c.strokeRect(x - 2 + push, Y - 96, 1, 92); }
  }),
  knights: D({ m: 'through', v: 22, hold: 0, stop: false }, (c, e, Y, t) => {
    for (let i = 0; i < 2; i++) { const kx = e.x - i * 70 * e.dir, d = e.dir, gl = Math.sin(t * 7 + i * 3), C = lightCol(kx), horse = i ? '#f4f1ea' : '#5a3a24';
      c.fillStyle = C(horse); c.beginPath(); c.ellipse(kx, Y - 30, 26, 11, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(kx + 18 * d, Y - 36); c.lineTo(kx + 30 * d, Y - 58); c.lineTo(kx + 40 * d, Y - 52); c.lineTo(kx + 26 * d, Y - 28); c.fill();
      c.strokeStyle = C(horse); c.lineWidth = 4.5; c.lineCap = 'round'; for (const [lx, ph] of [[-18, 0], [-10, 2], [12, 1], [20, 3]]) { c.beginPath(); c.moveTo(kx + lx, Y - 24); c.lineTo(kx + lx + Math.sin(t * 7 + ph) * 5, Y - 2); c.stroke(); }
      c.fillStyle = C(i ? '#1d3557' : '#c1121f'); c.fillRect(kx - 22, Y - 38, 30, 14); c.fillStyle = C('#ffd24a'); c.fillRect(kx - 22, Y - 27, 30, 2);
      P(c, e, kx - 2 * d, Y - 36, .42, { legs: 12, armR: -1.4 * d, armL: .5 * d }, i, '#9aa4b2');
      c.fillStyle = C('#9aa4b2'); c.beginPath(); c.arc(kx - 2 * d, Y - 76, 6, 0, 7); c.fill(); c.fillStyle = '#222'; c.fillRect(kx - 6 * d + (d < 0 ? -5 : 0), Y - 77, 7, 1.6); c.fillStyle = C(i ? '#3a86ff' : '#e63946'); c.beginPath(); c.moveTo(kx - 2 * d, Y - 82); c.quadraticCurveTo(kx - 12 * d, Y - 92, kx - 16 * d, Y - 80); c.fill();
      c.strokeStyle = C('#c9a45c'); c.lineWidth = 2.4; c.beginPath(); c.moveTo(kx - 6 * d, Y - 56); c.lineTo(kx + 56 * d, Y - 70 + gl * 2); c.stroke();
      c.fillStyle = C(i ? '#1d3557' : '#c1121f'); c.beginPath(); c.moveTo(kx + 4 * d, Y - 62); c.lineTo(kx + 14 * d, Y - 62); c.lineTo(kx + 9 * d, Y - 46); c.fill(); }
  }),
  tornado: D({ m: 'through', v: 14, hold: 8 }, (c, e, Y, t) => {
    const x = e.x;
    for (let i = 0; i < 14; i++) { const ty = 80 + i * 20, w = 70 - i * 4.2, ox = Math.sin(t * 2.4 + i * .45) * (14 - i) * .8;
      c.fillStyle = `rgba(${86 + i * 3},${88 + i * 3},${100 + i * 3},${.78 + i * .015})`; c.beginPath(); c.ellipse(x + ox, ty, w, 9, 0, 0, 7); c.fill();
      c.strokeStyle = 'rgba(220,224,232,.6)'; c.lineWidth = 1.6; c.beginPath(); c.ellipse(x + ox, ty, w * .8, 6, 0, t * 6 + i, t * 6 + i + 2); c.stroke(); }
    for (let i = 0; i < 6; i++) { const a = t * 3 + i * 1.05, r = 30 + i * 6; c.save(); c.translate(x + Math.cos(a) * r, 160 + i * 26 + Math.sin(a) * 6); c.rotate(t * 5 + i); c.fillStyle = ['#a0522d', '#c1121f', '#ffd24a', '#5a3a24', '#2a9d8f', '#f4f1ea'][i]; c.fillRect(-5, -3, 10, 6); c.restore(); }
    c.save(); c.translate(x + Math.cos(t * 2) * 40, 120 + Math.sin(t * 2) * 8); c.rotate(t * 4); c.fillStyle = '#f4f1ea'; c.beginPath(); c.ellipse(0, 0, 8, 5, 0, 0, 7); c.fill(); c.fillStyle = '#222'; c.fillRect(-3, -2, 3, 3); c.restore(); // корова опять
  }),
  dino: D({ m: 'through', v: 18, hold: 8 }, (c, e, Y, t) => {
    const x = e.x, d = e.dir, st = stopped(e) ? 0 : Math.sin(t * 4), roar = stopped(e) && Math.sin(e.held * 1.6) > .3, C = lightCol(x), g = '#5b8c4a', dk = '#3d6532';
    c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(x, Y, 44, 5, 0, 0, 7); c.fill();
    c.save(); c.translate(x, Y); c.scale(d, 1);
    c.fillStyle = C(dk); c.beginPath(); c.moveTo(-6, -46); c.lineTo(-14 - st * 8, -2); c.lineTo(-2 - st * 8, -2); c.lineTo(6, -40); c.fill(); // дальняя нога
    c.fillStyle = C(g); c.beginPath(); c.moveTo(-30, -60); c.quadraticCurveTo(-70, -60, -96, -44 + Math.sin(t * 3) * 4); c.quadraticCurveTo(-66, -44, -30, -42); c.fill(); // хвост
    c.beginPath(); c.ellipse(-6, -56, 36, 20, -.25, 0, 7); c.fill();
    c.beginPath(); c.moveTo(18, -66); c.quadraticCurveTo(30, -100, 40, -104); c.lineTo(52, -94); c.lineTo(30, -56); c.fill();
    c.save(); c.translate(48, -104); c.rotate(roar ? -.25 : 0); c.beginPath(); c.moveTo(-10, -6); c.lineTo(26, -6); c.quadraticCurveTo(32, 0, 26, 4); c.lineTo(-6, 6); c.fill();
    c.fillStyle = '#fff'; c.fillRect(6, 3, 2, 3); c.fillRect(12, 3, 2, 3); c.fillRect(18, 3, 2, 3); c.fillStyle = '#111'; c.fillRect(8, -3, 3, 3); c.restore();
    if (roar) { c.fillStyle = C(g); c.save(); c.translate(48, -100); c.rotate(.25); c.beginPath(); c.moveTo(-6, 0); c.lineTo(24, 2); c.lineTo(20, 8); c.lineTo(-4, 8); c.fill(); c.restore(); c.fillStyle = '#7a1a1a'; c.fillRect(56, -100, 14, 4);
      c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1.4; for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(80, -100, 8 + i * 8, -.6, .6); c.stroke(); } }
    c.fillStyle = C(dk); c.fillRect(24, -76, 10, 3); c.fillRect(32, -76, 3, 6); // ручка
    c.fillStyle = C(g); c.beginPath(); c.moveTo(-10, -48); c.lineTo(-4 + st * 8, -2); c.lineTo(8 + st * 8, -2); c.lineTo(12, -44); c.fill(); // ближняя нога
    c.fillStyle = C(dk); for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(-40 + i * 9, -70 + i * .6 - (i > 3 ? (i - 3) * 4 : 0)); c.lineTo(-36 + i * 9, -78 - (i > 3 ? (i - 3) * 4 : 0)); c.lineTo(-32 + i * 9, -70 - (i > 3 ? (i - 3) * 4 : 0)); c.fill(); }
    c.restore();
  }),
  rainbow: D({ m: 'still', dur: 60 }, (c, e, Y, t) => {
    const a = Math.min(1, t / 5) * (1 - cl(PPL.env.dark / .6) * .5), cols = ['#ff595e', '#ff924c', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93'];
    c.save(); c.globalAlpha *= .55 * a; for (let i = 0; i < 6; i++) { c.strokeStyle = cols[i]; c.lineWidth = 7; c.beginPath(); c.arc(380, 330, 190 - i * 7, Math.PI, 0); c.stroke(); } c.restore();
    for (let i = 0; i < 2; i++) P(c, e, 330 + i * 80, Y, .5, { armR: i ? -2.2 : -.3, up: !!i, head: -.3, armL: .3 }, i, undefined, i ? -1 : 1);
  })
});

const SMO = { v: null };
function smoothMO(M, dt) {
  if (!SMO.v) { SMO.v = JSON.parse(JSON.stringify(M)); return; }
  const a = 1 - Math.exp(-Math.min(dt, .25) / 1.8), v = SMO.v;
  for (const k in M) {
    const m = M[k];
    if (Array.isArray(m)) { if (!Array.isArray(v[k])) v[k] = m.slice(); for (let i = 0; i < m.length; i++) v[k][i] += (m[i] - v[k][i]) * a; }
    else if (typeof m === 'number') v[k] = v[k] === undefined ? m : v[k] + (m - v[k]) * a;
  }
}
window.RoomStreet = {
  version: 1,
  draw(layer, c, env) {
    if (!c || !env || !env.MO) return false;
    build();
    const e = { ...env, par: env.low || !env.par ? [0, 0] : env.par, low: !!env.low || lowfx(), dt: env.dt || .033 };
    // своё сглаживание погоды поверх room.js: смена настроения растягивается на несколько секунд
    if (layer === 'back') { if (this.noSmooth) SMO.v = null; smoothMO(env.MO, e.dt); }
    e.MO = SMO.v; e.dark = SMO.v.dark;
    PPL.env = e; PPL.frame++;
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
  // человек вместо силуэта fig(); вызывается из room.js с той же позой
  fig(c, x, y, s, col, p) {
    if (!built || !c) return false;
    const ev = this.cur;
    if (PPL.f !== PPL.frame || PPL.cur !== ev) { PPL.f = PPL.frame; PPL.cur = ev; PPL.idx = 0; }
    const seed = (ev ? ev.seed * 1000 : 7) + (PPL.idx++) * 97.3;
    try { person(c, x, y, s, col, p, seed, ev && ev.dir ? ev.dir : 1); } catch (err) { console.error(err); return false; }
    return true;
  },
  // событие целиком: место, скорость, длительность и рисунок берёт на себя модуль; false — room.js рисует сам
  ev(c, e, Y, dark) {
    this.cur = e;
    if (!built || !c || !e || !PPL.env) return false;
    const R0 = EVS[e.k]; if (!R0) return false;
    try {
      if (!e._rs) initEv(e, R0.spec);
      if (!e.p) e.p = [];
      stepEv(e);
      R0.draw(c, e, Y, e.t);
    } catch (err) { console.error(err); return false; }
    return true;
  },
  kinds: () => Object.keys(EVS),
  // для проверки: перестроить с нуля (например, после смены даты)
  rebuild() { built = false; CLOUDS.length = 0; TREE.cache = {}; NEAR.cache = {}; TREE.lights = []; for (const k in TC) delete TC[k]; FAR.tints = {}; build(); },
  _dbg: { SEASON, HS, TREE, SKY }
};
})();
