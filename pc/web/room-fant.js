/* «Хлеб и сталь» — рофл-выживание в фэнтези-городке для монитора на столе музыкального уголка (только ПК).
   Вид от первого лица, графика в стиле «Леса» (room-walk.js): процедурные спрайты, туман слоями, свет суток.
   Городок Угольный Брод: замок наместника, кузня, алхимик, лавка, таверна, твой дом. Голод, силы, конечности
   (искалеченная рука не держит меч), день 2 хуже, день 3 мобилизация (легионеры хватают всех на улице, крадись),
   день 4 холера. Поймали — война с Ордой в лесу (мясорубка) или тюрьма (5 минут и конец). Навык один — двойной удар.
   Свои названия, фракции и расы. Интерфейс для room-desk.js: window.RoomFant = { draw(ctx2d, W, H, dt, big, env), play, setPlay(on), ready },
   env = { A, RB, GK, GKP, lo, tr, snd, rbHit, console }. */
(() => {
'use strict';
if (window.RoomFant) return;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; };
const hx = s => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgb = (c, a) => a === undefined ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${(+a).toFixed(3)})`;
const shade = (c, k) => k >= 0 ? mix(c, [255, 255, 255], k) : mix(c, [0, 0, 0], -k);
const leafSh = (c, k) => k >= 0 ? mix(c, [196, 224, 96], k * 1.1) : mix(c, [6, 20, 14], -k); // листва светлеет в жёлто-зелёный, а не в серый

/* ================= спрайты: рисуются один раз, плюс уменьшенные копии (мипы) ================= */
function sprite(w, h, wh, fn, o) {
  const c = cv(w, h), x = c.getContext('2d'); fn(x, w, h);
  const m = [c]; let p = c;
  while (p.width > 24 && p.height > 24 && m.length < 5) { const q = cv(p.width / 2, p.height / 2), qx = q.getContext('2d'); qx.imageSmoothingQuality = 'high'; qx.drawImage(p, 0, 0, q.width, q.height); m.push(q); p = q; }
  const S = Object.assign({ m, w, h, wh, ww: wh * w / h, ax: .5, sway: 0, by: 1 }, o || {});
  return S;
}
const pick = (S, px) => { let i = 0; while (i < S.m.length - 1 && S.m[i + 1].height >= px * 1.05) i++; return S.m[i]; };

// мягкая «кисть»-капля листвы
function leafBlob(x, px, py, rx, ry, a) { x.moveTo(px + rx * Math.cos(a), py + rx * Math.sin(a)); x.ellipse(px, py, rx, ry, a, 0, TAU); }
function pineSpr(r, dark) {
  const W = 300, H = 640;
  return sprite(W, H, 15 + r() * 7, (x) => {
    const cx = W / 2 + (r() - .5) * 10;
    x.fillStyle = '#4a3628'; x.beginPath(); x.moveTo(cx - 8, H); x.lineTo(cx + 8, H); x.lineTo(cx + 1.5, 20); x.lineTo(cx - 1.5, 20); x.fill();
    x.fillStyle = 'rgba(255,220,170,.18)'; x.beginPath(); x.moveTo(cx - 8, H); x.lineTo(cx - 3, H); x.lineTo(cx, 30); x.fill();
    const base = hx(dark ? '#1b3d26' : '#24502c'), n = 17, bins = [[], [], [], [], []];
    const top = 18, bot = H * (.72 + r() * .1);
    for (let k = 0; k < n; k++) {
      const v = k / (n - 1), ty = lerp(bot, top, Math.pow(v, .92)) + (r() - .5) * 8, wt = lerp(128, 10, Math.pow(v, .85)) * (.82 + r() * .3), dro = 22 + wt * .3;
      for (const sd of [-1, 1]) {
        const cnt = 40 + wt * 1.2 | 0;
        for (let m = 0; m < cnt; m++) {
          const u = Math.pow(r(), .8), px = cx + sd * u * wt * (.9 + r() * .15), py = ty + u * u * dro * .8 + (r() - .5) * 16 * (1 - u * .5) + u * 6;
          const lit = clamp(.5 - sd * .25 - (py - ty) / (dro + 16) * .6 + v * .2 + (r() - .5) * .4, 0, .99);
          bins[lit * 5 | 0].push(px, py, px + sd * (3 + r() * 8), py + 3 + r() * 9);
        }
      }
    }
    x.lineCap = 'round';
    bins.forEach((b, i) => { x.strokeStyle = rgb(leafSh(base, -.4 + i * .17)); x.lineWidth = 2.2; x.beginPath(); for (let j = 0; j < b.length; j += 4) { x.moveTo(b[j], b[j + 1]); x.lineTo(b[j + 2], b[j + 3]); } x.stroke(); });
  }, { sway: .35, shadow: .5 });
}

function decidSpr(r, kind) { // 0 — дуб/клён, 1 — берёза
  const birch = kind === 1, W = birch ? 280 : 440, H = birch ? 600 : 520;
  return sprite(W, H, birch ? 12 + r() * 4 : 11 + r() * 4, (x) => {
    const cx = W / 2 + (r() - .5) * 20, lean = (r() - .5) * (birch ? 40 : 20), tw = birch ? 9 : 22, crownY = birch ? H * .36 : H * .42;
    const bark = hx(birch ? '#e9e4d8' : '#5a4232');
    // ствол
    x.beginPath(); x.moveTo(cx - tw - (birch ? 2 : 14), H); x.quadraticCurveTo(cx - tw, H - 40, cx - tw * .55 + lean, crownY - 30); x.lineTo(cx + tw * .55 + lean, crownY - 30); x.quadraticCurveTo(cx + tw, H - 40, cx + tw + (birch ? 2 : 16), H); x.closePath();
    const g = x.createLinearGradient(cx - tw * 1.5, 0, cx + tw * 1.5, 0); g.addColorStop(0, rgb(shade(bark, birch ? .1 : .25))); g.addColorStop(.5, rgb(bark)); g.addColorStop(1, rgb(shade(bark, birch ? -.45 : -.5))); x.fillStyle = g; x.fill();
    x.save(); x.clip();
    if (birch) { for (let i = 0; i < 60; i++) { const py = crownY + r() * (H - crownY), w2 = 3 + r() * 10; x.fillStyle = `rgba(20,18,16,${.5 + r() * .4})`; x.fillRect(cx - tw + r() * tw * 2 - w2 / 2 + lean * (1 - (py - crownY) / (H - crownY)), py, w2, 1.2 + r() * 2.2); } }
    else { x.lineWidth = 1.5; for (let i = 0; i < 46; i++) { const px = cx - tw * 1.4 + r() * tw * 2.8, py = crownY + r() * (H - crownY); x.strokeStyle = `rgba(${r() < .5 ? '25,18,12' : '140,115,90'},${.35 + r() * .3})`; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - .5) * 4, py + 18 + r() * 30); x.stroke(); } }
    x.restore();
    // ветви
    x.strokeStyle = rgb(shade(bark, birch ? -.3 : -.1)); x.lineCap = 'round';
    const br = [];
    for (let i = 0; i < (birch ? 7 : 6); i++) { const sd = i % 2 ? 1 : -1, sy = crownY + 30 - i * (birch ? 22 : 18), len = (birch ? 50 : 110) + r() * 60, ex = cx + lean + sd * len, ey = sy - 40 - r() * 70; x.lineWidth = birch ? 3 : 9 - i; x.beginPath(); x.moveTo(cx + lean * .9, sy); x.quadraticCurveTo(cx + lean + sd * len * .5, sy - 6, ex, ey); x.stroke(); br.push([ex, ey]); }
    // крона из комков листвы
    const base = hx(birch ? '#7fae3e' : ['#3f6e2a', '#4a7a2c', '#5a6e26'][r() * 3 | 0]), bins = [[], [], [], [], [], []];
    const cl = [[cx + lean, crownY - 70]].concat(br);
    const nCl = birch ? 12 : 14;
    for (let i = cl.length; i < nCl; i++) cl.push([cx + lean + (r() - .5) * (birch ? 150 : 330), crownY - 40 - r() * (birch ? 190 : 210)]);
    const cTop = crownY - (birch ? 240 : 260);
    for (const [ox, oy] of cl) {
      const rad = birch ? 34 + r() * 22 : 50 + r() * 34, cnt = birch ? 140 : 200;
      for (let m = 0; m < cnt; m++) {
        const a = r() * TAU, d = Math.sqrt(r()) * rad, px = ox + Math.cos(a) * d * 1.15, py = oy + Math.sin(a) * d * (birch ? 1.1 : .85) + (birch ? r() * 10 : 0);
        const lit = clamp(.55 - (px - ox) / rad * .25 - (py - oy) / rad * .3 - (py - cTop) / (crownY - cTop) * .2 + (r() - .5) * .35, 0, .999);
        bins[lit * 6 | 0].push(px, py, a);
      }
    }
    bins.forEach((b, i) => { x.fillStyle = rgb(leafSh(base, -.45 + i * .15)); x.beginPath(); for (let j = 0; j < b.length; j += 3) leafBlob(x, b[j], b[j + 1], birch ? 5.5 : 7.5, birch ? 3.2 : 4.6, b[j + 2]); x.fill(); });
  }, { sway: birch ? .8 : .45, shadow: birch ? .4 : .45 });
}

function fernSpr(r) {
  const W = 260, H = 150;
  return sprite(W, H, .9 + r() * .4, (x) => {
    const base = hx('#3f7a2e'), n = 9 + (r() * 4 | 0), fr = [];
    for (let i = 0; i < n; i++) fr.push({ a: -Math.PI + .25 + (i + r() * .6) / n * (Math.PI - .5), len: 80 + r() * 50, z: r() });
    fr.sort((p, q) => p.z - q.z);
    x.lineCap = 'round';
    for (const f of fr) {
      const ex = W / 2 + Math.cos(f.a) * f.len * 1.1, ey = H - 6 + Math.sin(f.a) * f.len * .55, mx = W / 2 + Math.cos(f.a) * f.len * .5, my = H - 10 + Math.sin(f.a) * f.len * 1.05;
      const pt = t => { const u = 1 - t; return [u * u * W / 2 + 2 * u * t * mx + t * t * ex, u * u * (H - 4) + 2 * u * t * my + t * t * ey]; };
      const col = shade(base, -.2 + f.z * .35);
      for (let t = .12; t < 1; t += .045) {
        const p = pt(t), q = pt(t + .02), dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy) || 1, ll = 16 * Math.sin(Math.PI * t) + 3;
        for (const sd of [-1, 1]) { x.strokeStyle = rgb(shade(col, sd > 0 ? -.15 : .12)); x.lineWidth = 3.2 * (1 - t * .5); x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(p[0] - dy / d * sd * ll + dx / d * 5, p[1] + dx / d * sd * ll + dy / d * 5 + 2); x.stroke(); }
      }
      x.strokeStyle = rgb(shade(col, .25)); x.lineWidth = 1.6; x.beginPath(); x.moveTo(W / 2, H - 4); x.quadraticCurveTo(mx, my, ex, ey); x.stroke();
    }
  }, { sway: 1.2 });
}

function grassSpr(r, col, tall, flowers) {
  const W = 160, H = tall ? 180 : 100;
  return sprite(W, H, tall ? 1 + r() * .4 : .45 + r() * .25, (x) => {
    const base = hx(col); x.lineCap = 'round';
    const n = tall ? 34 : 46;
    for (let i = 0; i < n; i++) {
      const bx = W / 2 + (r() - .5) * W * .55, h2 = (tall ? 110 : 55) + r() * (tall ? 65 : 40), lean = (r() - .5) * (tall ? 90 : 60);
      x.strokeStyle = rgb(shade(base, -.35 + r() * .6)); x.lineWidth = tall ? 2.2 : 2.6;
      x.beginPath(); x.moveTo(bx, H); x.quadraticCurveTo(bx + lean * .2, H - h2 * .6, bx + lean, H - h2); x.stroke();
    }
    if (flowers) for (let i = 0; i < 7; i++) {
      const fx = W / 2 + (r() - .5) * W * .6, fy = H - 35 - r() * 45, c = flowers[r() * flowers.length | 0];
      x.strokeStyle = '#4f7d33'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(fx, H); x.lineTo(fx, fy); x.stroke();
      x.fillStyle = c; for (let p = 0; p < 6; p++) { const a = p / 6 * TAU; x.beginPath(); x.ellipse(fx + Math.cos(a) * 4, fy + Math.sin(a) * 2.6, 3.6, 2.2, a, 0, TAU); x.fill(); }
      x.fillStyle = '#f2c230'; x.beginPath(); x.arc(fx, fy, 2.2, 0, TAU); x.fill();
    }
  }, { sway: 1.5 });
}

function bushSpr(r, col, berries) {
  const W = 260, H = 170;
  return sprite(W, H, 1.2 + r() * .7, (x) => {
    const base = hx(col), bins = [[], [], [], [], []];
    for (let c = 0; c < 7; c++) {
      const ox = W / 2 + (r() - .5) * 150, oy = H - 50 - r() * 60, rad = 40 + r() * 20;
      for (let m = 0; m < 110; m++) { const a = r() * TAU, d = Math.sqrt(r()) * rad, px = ox + Math.cos(a) * d, py = Math.min(H - 4, oy + Math.sin(a) * d * .8); const lit = clamp(.55 - (py - (H - 120)) / 120 * .5 - (px - W / 2) / 260 * .3 + (r() - .5) * .4, 0, .999); bins[lit * 5 | 0].push(px, py, a); }
    }
    bins.forEach((b, i) => { x.fillStyle = rgb(leafSh(base, -.45 + i * .17)); x.beginPath(); for (let j = 0; j < b.length; j += 3) leafBlob(x, b[j], b[j + 1], 7, 4.2, b[j + 2]); x.fill(); });
    if (berries) { x.fillStyle = berries; for (let i = 0; i < 18; i++) { x.beginPath(); x.arc(W / 2 + (r() - .5) * 170, H - 30 - r() * 90, 3, 0, TAU); x.fill(); } }
  }, { sway: .6 });
}

function rockSpr(r, col, moss) {
  const W = 240, H = 150;
  return sprite(W, H, .5 + r() * 1.1, (x) => {
    const base = hx(col), pts = [], n = 11;
    for (let i = 0; i <= n; i++) { const a = Math.PI + i / n * Math.PI, rr = .75 + r() * .3; pts.push([W / 2 + Math.cos(a) * W * .45 * rr, H - 4 + Math.sin(a) * (H - 14) * rr * (i === 0 || i === n ? .05 : 1)]); }
    x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath();
    const g = x.createLinearGradient(W * .2, 10, W * .8, H); g.addColorStop(0, rgb(shade(base, .3))); g.addColorStop(.55, rgb(base)); g.addColorStop(1, rgb(shade(base, -.5))); x.fillStyle = g; x.fill();
    x.save(); x.clip();
    for (let i = 0; i < 26; i++) { x.fillStyle = rgb(shade(base, (r() - .5) * .5), .35); x.beginPath(); x.ellipse(r() * W, r() * H, 6 + r() * 20, 3 + r() * 8, r() * 3, 0, TAU); x.fill(); }
    x.strokeStyle = rgb(shade(base, -.5), .5); x.lineWidth = 1.5; for (let i = 0; i < 4; i++) { x.beginPath(); const sx = r() * W; x.moveTo(sx, H * r() * .5 + 20); x.lineTo(sx + (r() - .5) * 40, H); x.stroke(); }
    if (moss) { const mc = hx(moss); for (let i = 0; i < 260; i++) { const px = W * .12 + r() * W * .76, py = 6 + Math.pow(r(), 1.8) * H * .55; x.fillStyle = rgb(shade(mc, (r() - .5) * .5), .8); x.beginPath(); x.arc(px, py, 2 + r() * 3, 0, TAU); x.fill(); } }
    x.restore();
  });
}

function logSpr(r) {
  const W = 420, H = 110;
  return sprite(W, H, .7, (x) => {
    const bark = hx('#5b4330'), y0 = 22, y1 = H - 6;
    const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, rgb(shade(bark, .25))); g.addColorStop(.6, rgb(bark)); g.addColorStop(1, rgb(shade(bark, -.55))); x.fillStyle = g;
    x.beginPath(); x.moveTo(20, y0); x.lineTo(W - 50, y0 + 6); x.lineTo(W - 50, y1); x.lineTo(20, y1); x.closePath(); x.fill();
    x.lineWidth = 1.4; for (let i = 0; i < 40; i++) { x.strokeStyle = `rgba(${r() < .5 ? '25,16,10' : '150,120,90'},.4)`; const sx = 20 + r() * (W - 80), sy = y0 + 4 + r() * (y1 - y0 - 8); x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + 20 + r() * 40, sy + (r() - .5) * 3); x.stroke(); }
    x.fillStyle = '#b08a5e'; x.beginPath(); x.ellipse(W - 50, (y0 + y1) / 2 + 3, 22, (y1 - y0) / 2 - 1, 0, 0, TAU); x.fill();
    x.strokeStyle = 'rgba(90,60,35,.7)'; for (let k = 1; k < 5; k++) { x.beginPath(); x.ellipse(W - 50, (y0 + y1) / 2 + 3, 22 * k / 5, ((y1 - y0) / 2 - 1) * k / 5, 0, 0, TAU); x.stroke(); }
    for (let i = 0; i < 300; i++) { x.fillStyle = rgb(shade(hx('#5d8a2e'), (r() - .5) * .6), .85); x.beginPath(); x.arc(24 + r() * (W - 90), y0 + Math.pow(r(), 2) * 22, 1.6 + r() * 3, 0, TAU); x.fill(); }
    // папоротничек и грибы на бревне
    for (let i = 0; i < 4; i++) { const mx = 60 + r() * (W - 160); x.fillStyle = '#d8c7a0'; x.fillRect(mx - 1.5, y0 - 8, 3, 9); x.fillStyle = '#a2562a'; x.beginPath(); x.ellipse(mx, y0 - 8, 7, 4, 0, Math.PI, 0); x.fill(); }
  });
}

function mushSpr(r, red) {
  const W = 90, H = 80;
  return sprite(W, H, .16 + r() * .08, (x) => {
    const n = red ? 1 : 3;
    for (let i = 0; i < n; i++) {
      const cx = W / 2 + (i - (n - 1) / 2) * 24, h2 = (red ? 50 : 30 + r() * 15), cr = red ? 30 : 14 + r() * 6, top = H - h2;
      x.fillStyle = '#efe6d4'; x.beginPath(); x.moveTo(cx - 6, H); x.quadraticCurveTo(cx - 4, top + 10, cx - 4, top + 4); x.lineTo(cx + 4, top + 4); x.quadraticCurveTo(cx + 4, top + 10, cx + 7, H); x.fill();
      const g = x.createLinearGradient(0, top - cr * .6, 0, top + 6); g.addColorStop(0, red ? '#e23a2a' : '#9a6a3c'); g.addColorStop(1, red ? '#8e1d12' : '#5a3a20'); x.fillStyle = g;
      x.beginPath(); x.ellipse(cx, top + 6, cr, cr * .62, 0, Math.PI, 0); x.closePath(); x.fill();
      if (red) { x.fillStyle = '#fff8ec'; for (let k = 0; k < 9; k++) { const a = Math.PI + .2 + r() * (Math.PI - .4), d = r() * .85; x.beginPath(); x.arc(cx + Math.cos(a) * cr * d, top + 6 + Math.sin(a) * cr * .6 * d, 1.8 + r() * 1.6, 0, TAU); x.fill(); } }
      x.fillStyle = 'rgba(255,255,255,.18)'; x.beginPath(); x.ellipse(cx - cr * .3, top - cr * .25, cr * .35, cr * .14, -.3, 0, TAU); x.fill();
    }
  });
}

function cloudSpr(r) {
  const W = 420, H = 150;
  const c = cv(W, H), x = c.getContext('2d');
  for (let i = 0; i < 26; i++) {
    const px = 60 + r() * (W - 120), py = H * .62 - Math.sin((px - 60) / (W - 120) * Math.PI) * 40 * r() + (r() - .5) * 16, rr = 22 + r() * 34;
    const g = x.createRadialGradient(px, py - rr * .3, 0, px, py, rr); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(.55, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(px, py, rr, 0, TAU); x.fill();
  }
  x.globalCompositeOperation = 'source-atop'; const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.75, 'rgba(120,130,160,.35)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  const tint = (top, bot) => { const q = cv(W, H), qx = q.getContext('2d'); qx.drawImage(c, 0, 0); qx.globalCompositeOperation = 'source-atop'; const gg = qx.createLinearGradient(0, 0, 0, H); gg.addColorStop(0, top); gg.addColorStop(1, bot); qx.fillStyle = gg; qx.fillRect(0, 0, W, H); return q; };
  return [c, tint('rgba(255,196,150,.75)', 'rgba(200,90,120,.8)'), tint('rgba(70,80,120,.85)', 'rgba(30,36,64,.9)')]; // день, закат, ночь
}
function drawCloud(x, cl, D, px, py, cw, ch, a) {
  const wn = clamp(D.stars * 1.1, 0, 1), ww = clamp((D.tintA - .08) * 5, 0, 1) * (1 - wn), wd = Math.max(0, 1 - wn - ww);
  if (wd > .01) { x.globalAlpha = a * wd; x.drawImage(cl[0], px, py, cw, ch); }
  if (ww > .01) { x.globalAlpha = a * ww; x.drawImage(cl[1], px, py, cw, ch); }
  if (wn > .01) { x.globalAlpha = a * wn; x.drawImage(cl[2], px, py, cw, ch); }
  x.globalAlpha = 1;
}

/* дальние слои: острова за морем, хребты и стена леса у горизонта (бесшовные полосы) */
function strip(seed, W, H, fn) { const c = cv(W, H), x = c.getContext('2d'); fn(x, W, H, rng(seed)); return c; }
function ridge(x, W, H, r, col, amp, base, rough, trees) {
  x.fillStyle = col; x.beginPath(); x.moveTo(0, H);
  const ph = [r() * TAU, r() * TAU, r() * TAU];
  for (let i = 0; i <= W; i += 2) {
    const u = i / W * TAU; let y = base - amp * (.55 * Math.sin(u * 2 + ph[0]) * .5 + .5) - amp * .3 * Math.sin(u * 5 + ph[1]) - amp * rough * Math.sin(u * 13 + ph[2]);
    if (trees) y -= trees * (.6 + .4 * Math.abs(Math.sin(i * .37 + ph[0]))) * (i % 6 < 3 ? (i % 6) / 3 : (6 - i % 6) / 3);
    x.lineTo(i, y);
  }
  x.lineTo(W, H); x.closePath(); x.fill();
}
function pineRow(x, W, H, r, col, hmin, hmax, dens) {
  x.fillStyle = col;
  for (let i = 0; i < dens; i++) {
    const px = r() * W, h = hmin + r() * (hmax - hmin), w = h * (.22 + r() * .08);
    for (const ox of [0, -W, W]) { const bx = px + ox; if (bx < -w || bx > W + w) continue; x.beginPath(); x.moveTo(bx, H - h); for (let k = 1; k <= 6; k++) { const yy = H - h + h * k / 6; x.lineTo(bx + w * k / 6 + 2, yy - h * .04); x.lineTo(bx + w * (k - .5) / 6, yy); } for (let k = 6; k >= 1; k--) { const yy = H - h + h * k / 6; x.lineTo(bx - w * (k - .5) / 6, yy); x.lineTo(bx - w * k / 6 - 2, yy - h * .04); } x.closePath(); x.fill(); }
  }
  x.fillRect(0, H - 6, W, 6);
}

/* ================= небо и время суток ================= */
// ключи суток: верх неба, середина, горизонт, высота солнца, оттенок мира, сила оттенка, звёзды
const DAYKEYS = [
  [0, '#2f6fc0', '#6fa8e0', '#cfe3ef', .55, '#fff4e0', .0, 0],
  [.42, '#3a78c4', '#7fb2e2', '#d8e6ee', .35, '#fff0d8', .02, 0],
  [.56, '#4a6ab0', '#e0a070', '#ffd49a', .1, '#ffb060', .16, 0],
  [.64, '#2e3a78', '#c8607a', '#ff9a5a', -.02, '#ff7a48', .28, .1],
  [.71, '#141a40', '#3b2c5a', '#7a4a6a', -.12, '#3a3070', .45, .6],
  [.78, '#070b1e', '#0f1838', '#1f2c52', -.3, '#0c1638', .62, 1],
  [.88, '#080c22', '#14204a', '#2a3a66', -.25, '#101c48', .58, .9],
  [.94, '#3a4a8a', '#c89aa8', '#ffc69a', -.02, '#ffa880', .22, .2],
  [1, '#2f6fc0', '#6fa8e0', '#cfe3ef', .55, '#fff4e0', .0, 0]
];
const DK = DAYKEYS.map(k => [k[0], hx(k[1]), hx(k[2]), hx(k[3]), k[4], hx(k[5]), k[6], k[7]]);
function dayAt(t) {
  t = ((t % 1) + 1) % 1; let i = 0; while (i < DK.length - 2 && DK[i + 1][0] <= t) i++;
  const a = DK[i], b = DK[i + 1], u = smooth(clamp((t - a[0]) / (b[0] - a[0]), 0, 1));
  return { top: mix(a[1], b[1], u), mid: mix(a[2], b[2], u), hor: mix(a[3], b[3], u), sun: lerp(a[4], b[4], u), tint: mix(a[5], b[5], u), tintA: lerp(a[6], b[6], u), stars: lerp(a[7], b[7], u) };
}
let VIG = null;
function vignette(x, w, h, a) {
  if (!VIG || VIG.width !== 256) { VIG = cv(256, 256); const v = VIG.getContext('2d'), g = v.createRadialGradient(128, 128, 60, 128, 128, 182); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)'); v.fillStyle = g; v.fillRect(0, 0, 256, 256); }
  x.globalAlpha = a; x.drawImage(VIG, 0, 0, w, h); x.globalAlpha = 1;
}

/* ================= текстуры: фасады по пролётам, крыши, земля ================= */
const PPM = 40; // пикселей текстуры на метр стены
function mips(c) { const m = [c]; let p = c; while (p.width > 16 && p.height > 16 && m.length < 6) { const q = cv(p.width / 2, p.height / 2), qx = q.getContext('2d'); qx.imageSmoothingQuality = 'high'; qx.drawImage(p, 0, 0, q.width, q.height); m.push(q); p = q; } return m; }
function patOf(c, ctx) { // картинка → набор узоров-мипов, узор масштабирован обратно в пиксели основной картинки
  const M = mips(c), P = M.map((m, i) => { const p = ctx.createPattern(m, 'repeat'); if (i && p.setTransform) p.setTransform(new DOMMatrix().scale(c.width / m.width, c.height / m.height)); return p; });
  return { c, M, P, S: M.map(m => [c.width / m.width, c.height / m.height]), w: c.width, h: c.height };
}
const pickIdx = (T, texPerPx) => { let i = 0; while (i < T.P.length - 1 && texPerPx > 1.6 * (1 << i)) i++; return i; };
const pickPat = (T, texPerPx) => T.P[pickIdx(T, texPerPx)];
function noiseSpots(x, W, H, r, n, cols, rmin, rmax, a) { for (let i = 0; i < n; i++) { x.fillStyle = cols[r() * cols.length | 0]; x.globalAlpha = a * (.4 + r() * .6); x.beginPath(); x.ellipse(r() * W, r() * H, rmin + r() * (rmax - rmin), (rmin + r() * (rmax - rmin)) * .7, r() * 3, 0, TAU); x.fill(); } x.globalAlpha = 1; }

// стили стен: штукатурка + балки, камень, охра, доски, замковый камень
const WSTY = {
  timber: { base: '#e6d8b8', beam: '#4a3222', plinth: '#7d776c' },
  ochre: { base: '#d39c58', beam: '#5a3a22', plinth: '#857a68' },
  white: { base: '#efe9dc', beam: '#3c2c22', plinth: '#6e6a62' },
  stone: { base: '#8f8a80', beam: '#5b564e', plinth: '#6a655c', stone: 1 },
  plank: { base: '#6e4c30', beam: '#3e2a1a', plinth: '#5d574e', plank: 1 },
  castle: { base: '#8c877c', beam: '#5a564e', plinth: '#6c675e', stone: 2 }
};
function stoneFill(x, X, Y, W, H, r, base, big) { // кладка рядами
  const bc = hx(base), rowH = big ? 22 : 14;
  x.fillStyle = rgb(shade(bc, -.35)); x.fillRect(X, Y, W, H);
  for (let y = Y, row = 0; y < Y + H; y += rowH, row++) {
    let xx = X - (row % 2 ? rowH * .9 : 0);
    while (xx < X + W) {
      const bw = rowH * (1.4 + r() * 1.4), k = (r() - .5) * .3;
      const g = x.createLinearGradient(0, y, 0, y + rowH); g.addColorStop(0, rgb(shade(bc, k + .12))); g.addColorStop(1, rgb(shade(bc, k - .14))); x.fillStyle = g;
      x.beginPath(); x.roundRect ? x.roundRect(xx + 1, y + 1, bw - 2, rowH - 2, 2) : x.rect(xx + 1, y + 1, bw - 2, rowH - 2); x.fill();
      if (r() < .25) { x.fillStyle = rgb(shade(hx('#5d7a3a'), (r() - .5) * .4), .5); x.beginPath(); x.ellipse(xx + r() * bw, y + rowH - 2, 4 + r() * 6, 2, 0, 0, TAU); x.fill(); }
      xx += bw;
    }
  }
}
function windowDraw(x, cx, cy, ww, wh, r, lit, sty, boarded, box) {
  const fr = '#3a281a', sh = hx(sty.beam);
  // ставни
  x.fillStyle = rgb(shade(hx(['#4f6b3a', '#7a3426', '#35506e', '#6e5230'][r() * 4 | 0]), -.1));
  for (const sd of [-1, 1]) { const sx = cx + sd * (ww / 2 + ww * .22) - ww * .22; x.fillRect(sx, cy - wh / 2, ww * .44, wh); x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 1; for (let k = 1; k < 4; k++) { x.beginPath(); x.moveTo(sx + 2, cy - wh / 2 + wh * k / 4); x.lineTo(sx + ww * .44 - 2, cy - wh / 2 + wh * k / 4); x.stroke(); } }
  x.fillStyle = fr; x.fillRect(cx - ww / 2 - 3, cy - wh / 2 - 3, ww + 6, wh + 6);
  const g = x.createLinearGradient(cx - ww / 2, cy - wh / 2, cx + ww / 2, cy + wh / 2);
  if (lit) { g.addColorStop(0, '#ffe7a0'); g.addColorStop(1, '#f0a040'); } else { g.addColorStop(0, '#9ab4c8'); g.addColorStop(.5, '#3c4c5c'); g.addColorStop(1, '#1e2630'); }
  x.fillStyle = g; x.fillRect(cx - ww / 2, cy - wh / 2, ww, wh);
  if (!lit) { x.fillStyle = 'rgba(255,255,255,.25)'; x.beginPath(); x.moveTo(cx - ww / 2, cy - wh / 2 + wh * .5); x.lineTo(cx - ww / 2 + ww * .45, cy - wh / 2); x.lineTo(cx - ww / 2 + ww * .65, cy - wh / 2); x.lineTo(cx - ww / 2, cy + wh * .2); x.fill(); }
  x.fillStyle = fr; x.fillRect(cx - 1.5, cy - wh / 2, 3, wh); x.fillRect(cx - ww / 2, cy - 1.5, ww, 3);
  x.fillStyle = rgb(shade(sh, .2)); x.fillRect(cx - ww / 2 - 6, cy + wh / 2 + 2, ww + 12, 5); // подоконник
  if (box) { x.fillStyle = '#6b4428'; x.fillRect(cx - ww / 2 - 2, cy + wh / 2 + 6, ww + 4, 9); for (let i = 0; i < 9; i++) { x.fillStyle = ['#e04a5a', '#f2d040', '#f08ac0', '#ffffff', '#5aa040'][r() * 5 | 0]; x.beginPath(); x.arc(cx - ww / 2 + r() * ww, cy + wh / 2 + 4 - r() * 6, 3 + r() * 2, 0, TAU); x.fill(); } x.fillStyle = '#3f7a2e'; for (let i = 0; i < 6; i++) { x.beginPath(); x.ellipse(cx - ww / 2 + r() * ww, cy + wh / 2 + 6, 4, 2, r(), 0, TAU); x.fill(); } }
  if (boarded) { for (let i = 0; i < 3; i++) { x.save(); x.translate(cx, cy - wh * .3 + i * wh * .3); x.rotate((r() - .5) * .5); x.fillStyle = rgb(shade(hx('#8a6a44'), (r() - .5) * .3)); x.fillRect(-ww * .75, -5, ww * 1.5, 10); x.fillStyle = '#222'; x.fillRect(-ww * .65, -1.5, 3, 3); x.fillRect(ww * .6, -1.5, 3, 3); x.restore(); } }
}
function doorDraw(x, cx, by, dw, dh, r, sty, shop) {
  x.fillStyle = rgb(shade(hx(sty.plinth), -.2)); x.fillRect(cx - dw / 2 - 6, by - dh - 6, dw + 12, dh + 6);
  x.beginPath(); x.moveTo(cx - dw / 2, by); x.lineTo(cx - dw / 2, by - dh + dw / 2); x.arc(cx, by - dh + dw / 2, dw / 2, Math.PI, 0); x.lineTo(cx + dw / 2, by); x.closePath();
  const wood = hx(shop ? '#7a4a26' : ['#5a3a22', '#6a4428', '#4a3a30'][r() * 3 | 0]);
  const g = x.createLinearGradient(cx - dw / 2, 0, cx + dw / 2, 0); g.addColorStop(0, rgb(shade(wood, .15))); g.addColorStop(1, rgb(shade(wood, -.3))); x.fillStyle = g; x.fill();
  x.strokeStyle = 'rgba(0,0,0,.4)'; x.lineWidth = 1.5; for (let k = 1; k < 4; k++) { x.beginPath(); x.moveTo(cx - dw / 2 + dw * k / 4, by); x.lineTo(cx - dw / 2 + dw * k / 4, by - dh + 8); x.stroke(); }
  x.fillStyle = '#2a2a2a'; for (const yy of [by - dh * .3, by - dh * .75]) x.fillRect(cx - dw / 2, yy, dw * .8, 4);
  x.fillStyle = '#c9a040'; x.beginPath(); x.arc(cx + dw * .3, by - dh * .45, 3, 0, TAU); x.fill();
  x.fillStyle = rgb(shade(hx(sty.plinth), .1)); x.fillRect(cx - dw / 2 - 8, by - 4, dw + 16, 4);
}
// пролёт стены: 3 м × высота. kind: 0 глухой, 1 окна, 2 дверь, 3 лавка (витрина + дверь)
function bayTex(styK, kind, Hm, lit, boarded, seed) {
  const sty = WSTY[styK], W = 3 * PPM, H = Math.round(Hm * PPM), r = rng(seed), c = cv(W, H), x = c.getContext('2d');
  const base = hx(sty.base), fl = Math.min(H, 3.1 * PPM), wins = [];
  if (sty.stone) stoneFill(x, 0, 0, W, H, r, sty.base, sty.stone === 2);
  else if (sty.plank) { for (let i = 0; i < W; i += 12) { const k = (r() - .5) * .25; x.fillStyle = rgb(shade(base, k)); x.fillRect(i, 0, 12, H); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(i, 0, 1.5, H); for (let j = 0; j < 3; j++) { x.fillStyle = 'rgba(30,18,10,.35)'; x.beginPath(); x.ellipse(i + 6, r() * H, 1.5, 3, 0, 0, TAU); x.fill(); } } }
  else {
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, rgb(shade(base, .06))); g.addColorStop(1, rgb(shade(base, -.1))); x.fillStyle = g; x.fillRect(0, 0, W, H);
    noiseSpots(x, W, H, r, 60, [rgb(shade(base, -.18)), rgb(shade(base, .12)), 'rgba(120,110,90,.6)'], 3, 16, .25);
    // облупленная штукатурка с кирпичом
    for (let i = 0; i < 2; i++) if (r() < .6) { const px = 10 + r() * (W - 40), py = 20 + r() * (H - 60); x.fillStyle = '#9a5a3a'; x.beginPath(); x.ellipse(px, py, 10 + r() * 10, 6 + r() * 5, r(), 0, TAU); x.fill(); x.strokeStyle = 'rgba(60,30,20,.6)'; x.lineWidth = 1; for (let k = -2; k < 3; k++) { x.beginPath(); x.moveTo(px - 14, py + k * 4); x.lineTo(px + 14, py + k * 4); x.stroke(); } }
    // балки фахверка
    x.fillStyle = sty.beam; x.fillRect(0, 0, 7, H); x.fillRect(W - 7, 0, 7, H);
    for (let y = fl; y < H; y += 3 * PPM) x.fillRect(0, H - y - 5, W, 10);
    x.fillRect(0, 0, W, 7);
    if (kind === 0) { x.strokeStyle = sty.beam; x.lineWidth = 8; const y0 = H - fl, top = Math.max(0, H - fl - 3 * PPM); x.beginPath(); x.moveTo(6, y0); x.lineTo(W - 6, top + 4); x.moveTo(W - 6, y0); x.lineTo(6, top + 4); x.stroke(); }
    x.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < H; y += 3) x.fillRect(0, y, 7, 1);
  }
  // цоколь
  const pl = .55 * PPM; const pg = x.createLinearGradient(0, H - pl, 0, H); pg.addColorStop(0, rgb(shade(hx(sty.plinth), .1))); pg.addColorStop(1, rgb(shade(hx(sty.plinth), -.35))); x.fillStyle = pg; x.fillRect(0, H - pl, W, pl);
  x.strokeStyle = 'rgba(0,0,0,.3)'; x.lineWidth = 1; for (let i = 0; i < W; i += 18) { x.beginPath(); x.moveTo(i + (r() * 6), H - pl); x.lineTo(i + (r() * 6), H); x.stroke(); }
  const ww = 1 * PPM, wh = 1.25 * PPM;
  const up = [], storeys = Math.max(1, Math.floor(Hm / 3));
  for (let s = 1; s < storeys + (Hm > 4 ? 0 : 0); s++) up.push(H - fl - 3 * PPM * (s - 1) - 1.6 * PPM);
  if (kind === 1) { const y = H - 1.75 * PPM; windowDraw(x, W / 2, y, ww, wh, r, lit && r() < .8, sty, boarded, r() < .3); wins.push([W / 2, y]); }
  if (kind === 2) doorDraw(x, W / 2, H - 4, 1.15 * PPM, 2.2 * PPM, r, sty, false);
  if (kind === 3) { doorDraw(x, W * .26, H - 4, 1.05 * PPM, 2.15 * PPM, r, sty, true); const sx0 = W * .5, sw = W * .42, sy0 = H - 2.3 * PPM, shh = 1.3 * PPM; x.fillStyle = '#3a281a'; x.fillRect(sx0 - 4, sy0 - 4, sw + 8, shh + 8); const g = x.createLinearGradient(sx0, sy0, sx0 + sw, sy0 + shh); g.addColorStop(0, lit ? '#ffe2a0' : '#8aa0b0'); g.addColorStop(1, lit ? '#e09040' : '#2a3440'); x.fillStyle = g; x.fillRect(sx0, sy0, sw, shh); x.fillStyle = '#3a281a'; for (let k = 1; k < 3; k++) x.fillRect(sx0 + sw * k / 3 - 1.5, sy0, 3, shh); if (boarded) { x.fillStyle = '#7a5a38'; for (let k = 0; k < 3; k++) x.fillRect(sx0 - 6, sy0 + 8 + k * shh * .35, sw + 12, 9); } wins.push([sx0 + sw / 2, sy0 + shh / 2]); }
  for (const y of up) { windowDraw(x, W / 2, y, ww * .9, wh * .95, r, lit && r() < .6, sty, boarded && r() < .5, r() < .35); wins.push([W / 2, y]); }
  // грязь и потёки снизу
  const dg = x.createLinearGradient(0, H - 1.4 * PPM, 0, H); dg.addColorStop(0, 'rgba(40,30,20,0)'); dg.addColorStop(1, 'rgba(40,30,20,.35)'); x.fillStyle = dg; x.fillRect(0, H - 1.4 * PPM, W, 1.4 * PPM);
  if (sty.stone === 2) { const cw = 20; for (let i = 0; i < W; i += cw * 2) x.clearRect(i + cw, 0, cw, 16); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, 16, W, 4); }
  return { c, wins };
}
// крыши: черепица, сланец, солома, дранка
const RSTY = { tile: '#a2452e', slate: '#4b5462', thatch: '#b39a58', shingle: '#7a5536', moss: '#6a6a44' };
function roofTex(k, seed) {
  const W = 160, H = 160, r = rng(seed), c = cv(W, H), x = c.getContext('2d'), base = hx(RSTY[k]);
  x.fillStyle = rgb(shade(base, -.35)); x.fillRect(0, 0, W, H);
  if (k === 'thatch') {
    for (let i = 0; i < 900; i++) { const px = r() * W, py = r() * H, l = 10 + r() * 16; x.strokeStyle = rgb(shade(base, (r() - .45) * .6)); x.lineWidth = 1.4; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - .5) * 3, py + l); x.stroke(); }
    for (let y = 0; y < H; y += 20) { x.fillStyle = 'rgba(40,30,10,.25)'; x.fillRect(0, y + 17, W, 3); }
  } else {
    const rowH = k === 'slate' ? 14 : 16, tw = k === 'slate' ? 18 : k === 'shingle' ? 14 : 20;
    for (let y = 0, row = 0; y < H; y += rowH, row++) for (let xx = -(row % 2) * tw / 2; xx < W; xx += tw) {
      const kk = (r() - .5) * .35;
      const g = x.createLinearGradient(0, y, 0, y + rowH + 4); g.addColorStop(0, rgb(shade(base, kk - .15))); g.addColorStop(1, rgb(shade(base, kk + .15))); x.fillStyle = g;
      x.beginPath();
      if (k === 'tile') { x.moveTo(xx + 1, y); x.lineTo(xx + tw - 1, y); x.lineTo(xx + tw - 1, y + rowH); x.quadraticCurveTo(xx + tw / 2, y + rowH + 6, xx + 1, y + rowH); }
      else x.rect(xx + 1, y, tw - 2, rowH + 2);
      x.fill();
      if (k === 'tile') { x.fillStyle = 'rgba(255,220,190,.12)'; x.fillRect(xx + 3, y + 2, 3, rowH - 3); }
    }
  }
  noiseSpots(x, W, H, r, 25, ['#5c6a34', '#3f4a2a', '#2a2a22'], 2, 9, .35); // мох и копоть
  return c;
}

/* ================= рендер: свободная камера в стиле «Леса» =================
   Земля — полосами (каждая полоса — аффинный кусок карты земли), стены — узкими полосками с текстурой пролётов,
   крыши — полосками/треугольниками, деревья и вещи — спрайты как в «Лесе», люди рисуются вживую.
   Всё сортируется от дальних к ближним, туман накладывается слоями (как в «Лесе»), небо — под мир. */
const NEAR = .18;
let CAM = null, COLZ = null, COLT = null, GLOWS = [];
function camMake(w, h, px, pz, py, yaw, pitch, F) {
  const sn = Math.sin(yaw), cs = Math.cos(yaw), hor = h * .46 + pitch * F;
  CAM = { w, h, x: px, z: pz, y: py, yaw, sn, cs, F, hor };
  if (!COLZ || COLZ.length !== w) { COLZ = new Float32Array(w); COLT = new Float32Array(w); }
  COLZ.fill(1e9); COLT.fill(1e9); GLOWS.length = 0;
  return CAM;
}
const rzOf = (wx, wz) => (wx - CAM.x) * CAM.sn + (wz - CAM.z) * CAM.cs;
const latOf = (wx, wz) => (wx - CAM.x) * CAM.cs - (wz - CAM.z) * CAM.sn;
function P3(wx, wy, wz) { const rz = rzOf(wx, wz), k = CAM.F / rz; return [CAM.w / 2 + latOf(wx, wz) * k, CAM.hor + (CAM.y - wy) * k, rz]; }
const yAt = (rz, wy) => CAM.hor + (CAM.y - (wy || 0)) * CAM.F / rz;
function distRect(px, pz, b) { const dx = Math.max(b.x0 - px, 0, px - b.x1), dz = Math.max(b.z0 - pz, 0, pz - b.z1); return Math.hypot(dx, dz); }

// аффинная матрица «текстура → экран» по трём точкам
function aff(t0, t1, t2, s0, s1, s2) {
  const a1 = t1[0] - t0[0], b1 = t1[1] - t0[1], a2 = t2[0] - t0[0], b2 = t2[1] - t0[1], det = a1 * b2 - a2 * b1; if (Math.abs(det) < 1e-9) return null;
  const X1 = s1[0] - s0[0], Y1 = s1[1] - s0[1], X2 = s2[0] - s0[0], Y2 = s2[1] - s0[1];
  const a = (X1 * b2 - X2 * b1) / det, c = (X2 * a1 - X1 * a2) / det, b = (Y1 * b2 - Y2 * b1) / det, d = (Y2 * a1 - Y1 * a2) / det;
  return [a, b, c, d, s0[0] - a * t0[0] - c * t0[1], s0[1] - b * t0[0] - d * t0[1]];
}

/* ---------- земля и потолок ---------- */
function groundDraw(x, L, ceilY, fogC) {
  // L = { T (patOf), x0, z0, ppm }. ceilY — если задан, рисуем потолок на этой высоте (полосы над горизонтом)
  const C = CAM, w = C.w, h = C.h, up = ceilY !== undefined, dy = up ? ceilY - C.y : C.y;
  if (dy <= 0) return;
  const far = L.far || 120, yLim = up ? C.hor - dy * C.F / far : C.hor + dy * C.F / far;
  const yEdge = up ? 0 : h, rzEdge = dy * C.F / Math.max(1, Math.abs(yEdge - C.hor));
  const N = Math.max(4, Math.ceil(Math.log(far / Math.max(.3, rzEdge)) / Math.log(L.ratio || 1.07)));
  const ratio = Math.pow(far / Math.max(.3, rzEdge), 1 / N);
  const tex = (sx, rz) => { const lat = (sx - w / 2) * rz / C.F, wx = C.x + C.sn * rz + C.cs * lat, wz = C.z + C.cs * rz - C.sn * lat; return [(wx - L.x0) * L.ppm, (wz - L.z0) * L.ppm]; };
  let rz0 = far;
  for (let i = 0; i < N; i++) {
    const rz1 = rz0 / ratio, y0 = up ? C.hor - dy * C.F / rz0 : C.hor + dy * C.F / rz0, y1 = up ? C.hor - dy * C.F / rz1 : C.hor + dy * C.F / rz1;
    const tA = tex(0, rz0), tB = tex(w, rz0), tC = tex(w / 2, rz1);
    const M = aff(tA, tB, tC, [0, y0], [w, y0], [w / 2, y1]);
    if (M) {
      const mi = pickIdx(L.T, Math.hypot(tB[0] - tA[0], tB[1] - tA[1]) / w), pat = L.T.P[mi], sc = L.T.S[mi];
      pat.setTransform(new DOMMatrix([M[0] * sc[0], M[1] * sc[0], M[2] * sc[1], M[3] * sc[1], M[4], M[5]]));
      const ya = Math.floor(Math.min(y0, y1)) - .5, yb = Math.ceil(Math.max(y0, y1)) + .5;
      x.fillStyle = pat; x.fillRect(0, ya, w, yb - ya);
      if (L.dark) { x.fillStyle = `rgba(0,0,0,${L.dark})`; x.fillRect(0, ya, w, yb - ya); }
      if (up && fogC) { x.fillStyle = rgb(fogC, clamp(1 - Math.exp(-rz1 / (L.fogD || 30)), 0, .9)); x.fillRect(0, ya, w, yb - ya); }
    }
    rz0 = rz1;
  }
  x.setTransform(1, 0, 0, 1, 0, 0);
  return yLim;
}

/* ---------- полоски с текстурой ---------- */
// P00→P10 — край v=0, P01→P11 — край v=1 (параллельны). t = [tu0, tv0, tu1, tv1] в пикселях текстуры.
function quadStrips(x, P00, P10, P01, P11, T, t, ov, wall, key, glowWins) {
  const C = CAM, w = C.w;
  const d00 = rzOf(P00[0], P00[2]), d10 = rzOf(P10[0], P10[2]), d01 = rzOf(P01[0], P01[2]), d11 = rzOf(P11[0], P11[2]);
  let ua = 0, ub = 1;
  const clip = (da, db) => { if (da < NEAR && db < NEAR) { ua = 1; ub = 0; return; } if (da < NEAR) ua = Math.max(ua, (NEAR - da) / (db - da)); else if (db < NEAR) ub = Math.min(ub, (NEAR - da) / (db - da)); };
  clip(d00, d10); clip(d01, d11); if (ub - ua < 1e-4) return;
  const L = (A, B, u) => [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u];
  // средняя линия для разбиения по экрану
  const M0 = L(P00, P01, .5), M1 = L(P10, P11, .5), r0 = rzOf(M0[0], M0[2]), l0 = latOf(M0[0], M0[2]), dr = rzOf(M1[0], M1[2]) - r0, dl = latOf(M1[0], M1[2]) - l0;
  const sxOf = u => w / 2 + (l0 + u * dl) * C.F / (r0 + u * dr);
  const uOf = sx => { const k = sx - w / 2, den = k * dr - C.F * dl; return Math.abs(den) < 1e-9 ? 0 : (C.F * l0 - k * r0) / den; };
  let sa = sxOf(ua), sb = sxOf(ub);
  const lo = -6, hi = w + 6;
  if (sa > sb) { if (sb > hi || sa < lo) return; if (sa > hi) { ua = clamp(uOf(hi), ua, ub); sa = hi; } if (sb < lo) { ub = clamp(uOf(lo), ua, ub); sb = lo; } }
  else { if (sa > hi || sb < lo) return; if (sa < lo) { ua = clamp(uOf(lo), ua, ub); sa = lo; } if (sb > hi) { ub = clamp(uOf(hi), ua, ub); sb = hi; } }
  if (ub - ua < 1e-5) return;
  const hA = P3(...L(P00, P10, ua)), hA1 = P3(...L(P01, P11, ua)), hB = P3(...L(P00, P10, ub)), hB1 = P3(...L(P01, P11, ub));
  // ошибка параллелограмма: насколько «вертикаль» полоски меняется по длине грани (в пикселях)
  const hd = Math.min(4000, Math.hypot((hA1[0] - hA[0]) - (hB1[0] - hB[0]), (hA1[1] - hA[1]) - (hB1[1] - hB[1])));
  const ns = clamp(Math.ceil(Math.max(Math.abs(sb - sa) / 24, hd / 2.5)), 1, 200);
  const du = t[2] - t[0], dv = t[3] - t[1];
  let uPrev = ua, s0p = hA, s1p = hA1;
  for (let k = 1; k <= ns; k++) {
    const u1 = k === ns ? ub : clamp(uOf(sa + (sb - sa) * k / ns), ua, ub);
    const s0n = P3(...L(P00, P10, u1)), s1n = P3(...L(P01, P11, u1));
    if (u1 - uPrev > 1e-6) {
      // какой край держать точно: если верх за экраном — нижний, если низ за экраном — верхний
      const hY = C.h, off = (a, b) => (a[1] < 0 && b[1] < 0) || (a[1] > hY && b[1] > hY), o0 = off(s0p, s0n), o1 = off(s1p, s1n);
      const aB = o0 && !o1, aT = o1 && !o0;
      const Yx = aB || aT ? s1p[0] - s0p[0] : ((s1p[0] - s0p[0]) + (s1n[0] - s0n[0])) / 2, Yy = aB || aT ? s1p[1] - s0p[1] : ((s1p[1] - s0p[1]) + (s1n[1] - s0n[1])) / 2;
      let Xx = aB ? s1n[0] - s1p[0] : s0n[0] - s0p[0], Xy = aB ? s1n[1] - s1p[1] : s0n[1] - s0p[1];
      const Ox = s0p[0], Oy = s0p[1];
      const xl = Math.hypot(Xx, Xy) || 1, ex = 1 + .8 / xl; Xx *= ex; Xy *= ex;
      const tu0 = t[0] + du * uPrev, tu1 = t[0] + du * u1, dtu = (tu1 - tu0) * ex;
      if (Math.abs(dtu) > 1e-6) {
        const a = Xx / dtu, b = Xy / dtu, c = Yx / dv, d = Yy / dv;
        x.setTransform(a, b, c, d, Ox - a * tu0 - c * t[1], Oy - b * tu0 - d * t[1]);
        x.fillStyle = pickPat(T, Math.abs(tu1 - tu0) / xl);
        const rx = Math.min(tu0, tu0 + dtu), rw = Math.abs(dtu);
        x.fillRect(rx, t[1], rw, dv);
        const dep = (s0p[2] + s0n[2]) / 2, fa = ov ? ov(dep - key) : null;
        if (fa) { x.fillStyle = fa; x.fillRect(rx, t[1], rw, dv); }
        if (wall) { const xa = Math.max(0, Math.floor(Math.min(s0p[0], s0n[0]))), xb = Math.min(w - 1, Math.ceil(Math.max(s0p[0], s0n[0]))), top = Math.min(s0p[1], s0n[1]); for (let c2 = xa; c2 <= xb; c2++) if (dep < COLZ[c2]) { COLZ[c2] = dep; COLT[c2] = top; } }
      }
    }
    uPrev = u1; s0p = s0n; s1p = s1n;
  }
  x.setTransform(1, 0, 0, 1, 0, 0);
  if (glowWins) for (const g of glowWins) { // окна, что светятся ночью: координата в долях пролёта
    if (g[0] < ua || g[0] > ub) continue; const p = P3(...L(L(P00, P10, g[0]), L(P01, P11, g[0]), g[1])); if (p[2] > NEAR) GLOWS.push({ x: p[0], y: p[1], z: p[2], r: g[2] / p[2] * C.F, c: g[3], a: g[4] });
  }
}
function triTex(x, A, B, Cc, T, ta, tb, tc, fill) {
  if (rzOf(A[0], A[2]) < NEAR || rzOf(B[0], B[2]) < NEAR || rzOf(Cc[0], Cc[2]) < NEAR) return;
  const a = P3(...A), b = P3(...B), c = P3(...Cc), M = aff(ta, tb, tc, a, b, c); if (!M) return;
  x.setTransform(M[0], M[1], M[2], M[3], M[4], M[5]);
  const ls = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, lt = Math.hypot(tb[0] - ta[0], tb[1] - ta[1]);
  x.fillStyle = pickPat(T, lt / ls); x.beginPath(); x.moveTo(ta[0], ta[1]); x.lineTo(tb[0], tb[1]); x.lineTo(tc[0], tc[1]); x.closePath(); x.fill();
  if (fill) { x.fillStyle = fill; x.fill(); }
  x.setTransform(1, 0, 0, 1, 0, 0);
}

/* ---------- здания ---------- */
// здание: {x0,z0,x1,z1,h, sty, rk, roof:'gable'|'flat'|'cone'|'hip0', ridge:'x'|'z', bays:{N,S,E,W}: массив видов, lit, sides (для башен), inward}
function bldPrep(b, ctx) {
  b.faces = [];
  const sides = b.sides ? b.sides.length : 4;
  const pts = b.sides || [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]]; // против часовой при взгляде сверху (z вверх)
  for (let i = 0; i < sides; i++) {
    let p0 = pts[i], p1 = pts[(i + 1) % sides];
    if (b.inward) { const t = p0; p0 = p1; p1 = t; }
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), nx = (p1[1] - p0[1]) / len, nz = -(p1[0] - p0[0]) / len;
    const side = b.sides ? 'R' : ['S', 'E', 'N', 'W'][i];
    const kinds = (b.bays && b.bays[side]) || null, nb = Math.max(1, Math.round(len / 3));
    const bays = [];
    for (let j = 0; j < nb; j++) bays.push(kinds ? (kinds[j] !== undefined ? kinds[j] : kinds[kinds.length - 1]) : (b.sides ? 1 : (j + i) % 2));
    b.faces.push({ p0, p1, len, nx, nz, bays, side });
  }
}
function bayPat(b, kind, ctx) {
  const lit = !!(b.lit), bo = !!b.boarded, k = b.sty + '|' + kind + '|' + b.h + '|' + (lit ? 1 : 0) + (bo ? 1 : 0) + '|' + (b.var || 0);
  let T = BAYC.get(k); if (T) return T;
  const t = bayTex(b.sty, kind, b.h, lit, bo, hash(kind * 7 + (b.var || 0), b.h * 10 | 0) + (lit ? 99 : 0));
  T = patOf(t.c, ctx); T.wins = t.wins; BAYC.set(k, T); return T;
}
const BAYC = new Map(), ROOFC = new Map();
function roofPat(k, ctx) { let T = ROOFC.get(k); if (!T) { T = patOf(roofTex(k, k.length * 77), ctx); ROOFC.set(k, T); } return T; }
// свет грани: от направления «солнца» (сбоку слева) + общий
function faceLight(nx, nz, ny) { const L = [-.55, .5, .67]; return clamp(.62 + .38 * (nx * L[0] + (ny || 0) * L[1] + nz * L[2]), .35, 1); }
function ovFn(light, fogC, fogD, night) {
  // единый слой поверх текстуры: затемнение по свету + туман по лишней глубине
  const as = 1 - light;
  return extra => { const af = extra > .5 ? clamp(1 - Math.exp(-extra / fogD), 0, .95) : 0; const a = 1 - (1 - as) * (1 - af); if (a < .01) return null; const k = af / a; return rgb([fogC[0] * k, fogC[1] * k, fogC[2] * k], a); };
}
function bldDraw(x, b, key, fogC, fogD, night, ctx) {
  const C = CAM;
  const hb = b.h, ox = C.x, oz = C.z;
  for (const f of b.faces) {
    if ((ox - f.p0[0]) * f.nx + (oz - f.p0[1]) * f.nz <= 0) continue;
    const ov = ovFn(faceLight(f.nx, f.nz), fogC, fogD, night), nb = f.bays.length;
    for (let j = 0; j < nb; j++) {
      const u0 = j / nb, u1 = (j + 1) / nb, ax = lerp(f.p0[0], f.p1[0], u0), az = lerp(f.p0[1], f.p1[1], u0), bx = lerp(f.p0[0], f.p1[0], u1), bz = lerp(f.p0[1], f.p1[1], u1);
      const T = bayPat(b, f.bays[j], ctx), th = T.h * (b.h * PPM / T.h);
      let gw = null;
      if (night > .25 && b.lit && T.wins.length) gw = T.wins.map(wp => [wp[0] / T.w, wp[1] / T.h, .9, b.glowC || [255, 190, 90], .55 * night]);
      quadStrips(x, [ax, hb, az], [bx, hb, bz], [ax, 0, az], [bx, 0, bz], T, [0, 0, T.w, th], ov, true, key, gw);
    }
  }
  if (b.inward || b.roof === 'none') return;
  if (b.roof === 'gable') roofGable(x, b, key, fogC, fogD, night, ctx);
  else if (b.roof === 'cone') roofCone(x, b, key, fogC, fogD, night, ctx);
}
function roofGable(x, b, key, fogC, fogD, night, ctx) {
  const C = CAM, T = roofPat(b.rk || 'tile', ctx), o = .45, rh = b.rh || 3.2, hb = b.h - .05;
  const alongX = b.ridge === 'x';
  // плоскости крыши: от карниза к коньку
  const x0 = b.x0 - o, x1 = b.x1 + o, z0 = b.z0 - o, z1 = b.z1 + o, ey = hb - .35;
  let planes;
  if (alongX) { const zm = (b.z0 + b.z1) / 2; planes = [[[x0, ey, z0], [x1, ey, z0], [x0, hb + rh, zm], [x1, hb + rh, zm]], [[x1, ey, z1], [x0, ey, z1], [x1, hb + rh, zm], [x0, hb + rh, zm]]]; }
  else { const xm = (b.x0 + b.x1) / 2; planes = [[[x1, ey, z0], [x1, ey, z1], [xm, hb + rh, z0], [xm, hb + rh, z1]], [[x0, ey, z1], [x0, ey, z0], [xm, hb + rh, z1], [xm, hb + rh, z0]]]; }
  // фронтоны (треугольники стены над стенами коротких сторон)
  const gT = bayPat(b, 0, ctx);
  const gab = alongX ? [[[b.x0, hb, b.z1], [b.x0, hb, b.z0], [b.x0, hb + rh - .2, (b.z0 + b.z1) / 2], -1, 0], [[b.x1, hb, b.z0], [b.x1, hb, b.z1], [b.x1, hb + rh - .2, (b.z0 + b.z1) / 2], 1, 0]]
    : [[[b.x0, hb, b.z0], [b.x1, hb, b.z0], [(b.x0 + b.x1) / 2, hb + rh - .2, b.z0], 0, -1], [[b.x1, hb, b.z1], [b.x0, hb, b.z1], [(b.x0 + b.x1) / 2, hb + rh - .2, b.z1], 0, 1]];
  for (const g of gab) {
    const [A, B, Cc, nx, nz] = g; if ((C.x - A[0]) * nx + (C.z - A[2]) * nz <= 0) continue;
    const len = Math.hypot(B[0] - A[0], B[2] - A[2]) * PPM, l = faceLight(nx, nz), d = Math.hypot((A[0] + B[0]) / 2 - C.x, (A[2] + B[2]) / 2 - C.z), ov = ovFn(l, fogC, fogD, night)(Math.max(0, d - key));
    triTex(x, A, B, Cc, gT, [0, 20], [len, 20], [len / 2, 20 - rh * PPM], ov);
  }
  for (const p of planes) {
    const [P00, P10, P01, P11] = p, ex = P10[0] - P00[0], ez = P10[2] - P00[2], vx = P01[0] - P00[0], vy = P01[1] - P00[1], vz = P01[2] - P00[2];
    // нормаль наружу
    let nx = ez * vy, ny = -(ex * vz - ez * vx), nz = -ex * vy; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    if ((C.x - P00[0]) * nx + (C.y - P00[1]) * ny + (C.z - P00[2]) * nz <= 0) continue;
    const ul = Math.hypot(ex, ez) * PPM * 1.2, vl = Math.hypot(vx, vy, vz) * PPM * 1.2;
    quadStrips(x, P00, P10, P01, P11, T, [0, vl, ul, 0], ovFn(faceLight(nx, nz, ny) * .92, fogC, fogD, night), false, key, null);
  }
}
function roofCone(x, b, key, fogC, fogD, night, ctx) {
  const C = CAM, T = roofPat(b.rk || 'slate', ctx), pts = b.sides, n = pts.length, cx = pts.reduce((s, p) => s + p[0], 0) / n, cz = pts.reduce((s, p) => s + p[1], 0) / n, top = [cx, b.h + (b.rh || 5), cz];
  const ord = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[i], p1 = pts[(i + 1) % n], e0x = cx + (p0[0] - cx) * 1.12, e0z = cz + (p0[1] - cz) * 1.12, e1x = cx + (p1[0] - cx) * 1.12, e1z = cz + (p1[1] - cz) * 1.12;
    const mx = (e0x + e1x) / 2, mz = (e0z + e1z) / 2, nx = mx - cx, nz = mz - cz, nl = Math.hypot(nx, nz) || 1;
    // грубый тест видимости: камера снаружи по нормали плоскости (учитываем наклон)
    const A = [e0x, b.h - .3, e0z], B = [e1x, b.h - .3, e1z];
    const ux = B[0] - A[0], uz = B[2] - A[2], vx = top[0] - A[0], vy = top[1] - A[1], vz = top[2] - A[2];
    let Nx = uz * vy, Ny = -(ux * vz - uz * vx), Nz = -ux * vy; if (Nx * nx + Nz * nz < 0) { Nx = -Nx; Ny = -Ny; Nz = -Nz; }
    if ((C.x - A[0]) * Nx + (C.y - A[1]) * Ny + (C.z - A[2]) * Nz <= 0) continue;
    ord.push([Math.hypot(mx - C.x, mz - C.z), A, B, nx / nl, nz / nl]);
  }
  ord.sort((p, q) => q[0] - p[0]);
  for (const [d, A, B, nx, nz] of ord) { const len = Math.hypot(B[0] - A[0], B[2] - A[2]) * PPM; triTex(x, A, B, top, T, [0, 0], [len, 0], [len / 2, -(b.rh || 5) * PPM * 1.1], ovFn(faceLight(nx, nz, .5) * .9, fogC, fogD, night)(Math.max(0, d - key))); }
}
// проверка: перекрывает ли здание отрезок камера → точка (по плану)
function segHitsRect(ax, az, bx, bz, b, sh) {
  const x0 = b.x0 + sh, x1 = b.x1 - sh, z0 = b.z0 + sh, z1 = b.z1 - sh; let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az;
  const p = [-dx, dx, -dz, dz], q = [ax - x0, x1 - ax, az - z0, z1 - az];
  for (let i = 0; i < 4; i++) { if (Math.abs(p[i]) < 1e-9) { if (q[i] < 0) return false; } else { const r = q[i] / p[i]; if (p[i] < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } } }
  return t0 <= t1;
}

/* ---------- спрайты-«рекламные щиты» (как в «Лесе») ---------- */
function sprDraw(x, Sp, o, sx, sy, sc, t, wind, beat) {
  const C = CAM, w = C.w, h = C.h;
  const ph = Sp.wh * o.s * sc; if (ph < 1.2) return;
  const pw = Sp.ww * o.s * sc * (o.fl ? -1 : 1);
  if (sx + Math.abs(pw) < 0 || sx - Math.abs(pw) > w || sy - ph > h) return;
  if (Sp.shadow && ph > 6) { const sw2 = Sp.ww * o.s * sc * Sp.shadow; x.fillStyle = 'rgba(10,20,8,.22)'; x.beginPath(); x.ellipse(sx, sy, sw2, sw2 * .18, 0, 0, TAU); x.fill(); }
  const img = pick(Sp, ph);
  let k = 0; if (Sp.sway) k = Sp.sway * (wind * (.05 * Math.sin(t * 1.25 + o.ph) + .025 * Math.sin(t * 2.3 + o.ph * 1.7)) + beat * .012);
  if (ph > h * 1.5) {
    const aw = Math.abs(pw), dx0 = sx - aw * Sp.ax, dy0 = sy - ph, cx0 = Math.max(0, dx0), cy0 = Math.max(0, dy0), cx1 = Math.min(w, dx0 + aw), cy1 = Math.min(h, sy);
    if (cx1 <= cx0 || cy1 <= cy0) return;
    const iw = img.width, ih = img.height, fx = iw / aw, fy = ih / ph; let u0 = (cx0 - dx0) * fx, u1 = (cx1 - dx0) * fx;
    if (pw < 0) { const t0 = iw - u1; u1 = iw - u0; u0 = t0; x.setTransform(-1, 0, 0, 1, cx0 + cx1, 0); x.drawImage(img, u0, (cy0 - dy0) * fy, u1 - u0, (cy1 - cy0) * fy, cx0, cy0, cx1 - cx0, cy1 - cy0); x.setTransform(1, 0, 0, 1, 0, 0); }
    else x.drawImage(img, u0, (cy0 - dy0) * fy, u1 - u0, (cy1 - cy0) * fy, cx0, cy0, cx1 - cx0, cy1 - cy0);
  } else if (k || pw < 0) { x.setTransform(pw < 0 ? -1 : 1, 0, k, 1, sx, sy); x.drawImage(img, -Math.abs(pw) * Sp.ax, -ph, Math.abs(pw), ph); x.setTransform(1, 0, 0, 1, 0, 0); }
  else x.drawImage(img, sx - pw * Sp.ax, sy - ph, pw, ph);
}

/* ---------- сцена целиком ---------- */
// SC: { ground, ceil, bld[], props[], npcs (функция → список), fog:{d, near, band, far}, fogC, tint, sky(x), far(x), lightK }
function sceneDraw(x, SC, env, S) {
  const C = CAM, w = C.w, h = C.h, ctx = x;
  const fogC = SC.fogC, fogD = SC.fog.d;
  // 1) дальние слои
  if (SC.far) SC.far(x, C);
  // 2) земля (и потолок)
  let t0 = performance.now();
  groundDraw(x, SC.ground, undefined, null);
  if (SC.ceil) groundDraw(x, SC.ceil, SC.ceil.h, fogC);
  t0 = pm('ground', t0);
  // 3) список всего, что стоит на земле
  const items = [], far = SC.fog.far;
  for (const b of SC.bld) {
    if (b.hide) continue;
    const key = b.inward ? 1e6 : distRect(C.x, C.z, b); if (!b.inward && key > far + 10) continue;
    // грубое отсечение по направлению взгляда: все углы позади
    if (!b.inward) { const cs = [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]]; let any = false; for (const p of cs) if (rzOf(p[0], p[1]) > -1) { any = true; break; } if (!any) continue; }
    items.push({ k: key, t: 0, o: b, x0: 1e9, x1: -1e9 });
  }
  for (const u of SC.units || []) { const key = distRect(C.x, C.z, u); if (key > far) continue; let any = false; for (const p of [[u.x0, u.z0], [u.x1, u.z0], [u.x1, u.z1], [u.x0, u.z1]]) if (rzOf(p[0], p[1]) > -1) { any = true; break; } if (any) items.push({ k: key, t: 3, o: u }); }
  const bl = items.filter(it => it.t === 0);
  for (const b of bl) { // экранный разброс по x — для поправки порядка «спрайт перед стеной»
    if (b.o.inward) continue; const o = b.o; let mn = 1e9, mx = -1e9, ok = false;
    for (const p of [[o.x0, o.z0], [o.x1, o.z0], [o.x1, o.z1], [o.x0, o.z1]]) { const rz = rzOf(p[0], p[1]); if (rz < NEAR) { ok = 'wide'; continue; } const sx = w / 2 + latOf(p[0], p[1]) * C.F / rz; mn = Math.min(mn, sx); mx = Math.max(mx, sx); }
    if (ok === 'wide') { mn = -1e9; mx = 1e9; } b.x0 = mn; b.x1 = mx;
  }
  const addSpr = (o, kind) => {
    const rz = rzOf(o.x, o.z); if (rz < .25) return; const d = Math.hypot(o.x - C.x, o.z - C.z); if (d > far) return;
    const sx = w / 2 + latOf(o.x, o.z) * C.F / rz, rad = (o.rad || 1.5) * C.F / rz;
    if (sx + rad < -50 || sx - rad > w + 50) return;
    // спрайт рисуем после домов, перед которыми он стоит, но обязательно раньше домов, которые его закрывают
    let k = d - (o.lift || 0), occ = -1;
    for (const b of bl) { if (b.o.inward || b.k >= d || sx + rad < b.x0 || sx - rad > b.x1) continue; if (segHitsRect(C.x, C.z, o.x, o.z, b.o, .05)) occ = Math.max(occ, b.k); else k = Math.min(k, b.k - .01); }
    if (occ >= 0 && k <= occ) k = Math.min(d, occ + .001);
    items.push({ k, d, t: kind, o, rz, sx });
  };
  for (const o of SC.props) addSpr(o, 1);
  const N = SC.npcs ? SC.npcs() : []; for (const o of N) addSpr(o, 2);
  items.sort((a, b) => (b.k - a.k) || ((b.d || 0) - (a.d || 0))); // при равном ключе — сначала дальний спрайт
  // 4) рисуем от дальних к ближним, туман слоями
  const band = SC.fog.band; let nextFog = Math.ceil(far / band) * band;
  const sw = SC.spr, night = SC.night || 0;
  GLOWS.length = 0;
  for (const g of SC.glows || []) { const rz = rzOf(g.x, g.z); if (rz < NEAR) continue; const q = P3(g.x, g.y, g.z); GLOWS.push({ x: q[0], y: q[1], z: rz, r: g.r * C.F / rz, c: g.c, a: g.a * (g.fl ? .75 + .25 * Math.sin(S.t * 9) * Math.sin(S.t * 5.3) : 1) }); }
  const fogLayer = d => { const a = 1 - Math.exp(-band / fogD * clamp(d / SC.fog.near, .15, 2.2)), yb = yAt(Math.max(.5, d)); x.globalCompositeOperation = 'source-atop'; x.fillStyle = rgb(fogC, a); x.fillRect(0, 0, w, Math.min(h, yb + 1)); x.globalCompositeOperation = 'source-over'; };
  for (const it of items) {
    while (it.k < nextFog - band * .5 && nextFog > band) { fogLayer(nextFog); nextFog -= band; }
    if (it.t === 0) { bldDraw(x, it.o, it.k === 1e6 ? 0 : it.k, fogC, fogD, night, ctx); if (it.o.parts) unitDraw(x, it.o.parts, it.k === 1e6 ? 0 : it.k, fogC, fogD, night); }
    else if (it.t === 3) unitDraw(x, it.o, it.k, fogC, fogD, night);
    else if (it.t === 1) { const o = it.o, kind = sw[o.k]; if (!kind || !kind.length) continue; const Sp = kind[o.v % kind.length], sc = C.F / it.rz, sy = yAt(it.rz, o.y || 0); sprDraw(x, Sp, o, it.sx, sy, sc, S.t, S.wind, S.beat); if (o.glow) for (const g of o.glow) GLOWS.push({ x: it.sx + g[0] * sc, y: sy - g[1] * sc, z: it.rz, r: g[2] * sc, c: g[3], a: g[4] * (g[6] ? night : 1) * (g[5] ? .7 + .3 * Math.sin(S.t * 9 + o.ph) * Math.sin(S.t * 5.3 + o.ph * 2) : 1) }); if (o.draw) o.draw(x, it.sx, sy, sc, it.rz); }
    else { const o = it.o, sc = C.F / it.rz; drawNPC(x, o, it.sx, yAt(it.rz, o.y || 0), sc, it.rz); }
  }
  while (nextFog > band) { fogLayer(nextFog); nextFog -= band; }
  pm('items', t0);
}
function glowDraw(x, mul) {
  const C = CAM, w = C.w;
  x.globalCompositeOperation = 'lighter';
  for (const g of GLOWS) {
    const cx = g.x | 0; if (cx < 0 || cx >= w) continue;
    if (COLZ[cx] < g.z - .4 && g.y > COLT[cx]) continue; // закрыто ближней стеной
    const r = Math.max(1.5, Math.min(g.r, C.h * .6)), a = g.a * mul; if (a < .01) continue;
    const gr = x.createRadialGradient(g.x, g.y, 0, g.x, g.y, r); gr.addColorStop(0, rgb(g.c, a)); gr.addColorStop(.35, rgb(g.c, a * .35)); gr.addColorStop(1, rgb(g.c, 0));
    x.fillStyle = gr; x.fillRect(g.x - r, g.y - r, r * 2, r * 2);
  }
  x.globalCompositeOperation = 'source-over';
}

/* ---------- объёмные вещи из коробок: мебель, очаг, труба, забор ---------- */
// бокс: {x0,z0,x1,z1,y0,y1, s:'wood', top:'wood', f:{S:'hearth'}}; группа: {boxes:[], x0..z1} — рисуется целиком, снизу вверх
const BOXC = new Map(), BPPM = 64;
function boxTexDraw(kind, x, W, H, r) {
  const plankRows = (c1, n, vert) => { const step = (vert ? W : H) / n; for (let i = 0; i < n; i++) { x.fillStyle = rgb(shade(hx(c1), (r() - .5) * .25)); if (vert) x.fillRect(i * step, 0, step, H); else x.fillRect(0, i * step, W, step); x.fillStyle = 'rgba(0,0,0,.3)'; if (vert) x.fillRect(i * step, 0, 2, H); else x.fillRect(0, i * step, W, 2); for (let k = 0; k < 3; k++) { x.fillStyle = 'rgba(40,24,12,.18)'; if (vert) x.fillRect(i * step + r() * step, r() * H, 1, 10 + r() * 30); else x.fillRect(r() * W, i * step + r() * step, 10 + r() * 30, 1); } } };
  if (kind === 'wood' || kind === 'dwood' || kind === 'lwood') { const c = kind === 'wood' ? '#86603a' : kind === 'dwood' ? '#5a3c24' : '#a47a4c'; x.fillStyle = c; x.fillRect(0, 0, W, H); plankRows(c, Math.max(1, Math.round(H / 22)), false); }
  else if (kind === 'vwood') { x.fillStyle = '#7a5434'; x.fillRect(0, 0, W, H); plankRows('#7a5434', Math.max(1, Math.round(W / 24)), true); }
  else if (kind === 'stone' || kind === 'hearth' || kind === 'chimney') { stoneFill(x, 0, 0, W, H, r, kind === 'chimney' ? '#8a7e70' : '#9a8a76', false);
    if (kind === 'hearth') { const cx = W / 2, ow = W * .62, oh = H * .58; x.fillStyle = '#140c08'; x.beginPath(); x.moveTo(cx - ow / 2, H); x.lineTo(cx - ow / 2, H - oh * .7); x.quadraticCurveTo(cx, H - oh * 1.15, cx + ow / 2, H - oh * .7); x.lineTo(cx + ow / 2, H); x.fill();
      const g = x.createRadialGradient(cx, H - 10, 3, cx, H - 10, ow * .55); g.addColorStop(0, '#fff2a0'); g.addColorStop(.25, '#ffa030'); g.addColorStop(.6, 'rgba(200,60,10,.6)'); g.addColorStop(1, 'rgba(60,10,0,0)'); x.fillStyle = g; x.fillRect(cx - ow / 2, H - oh, ow, oh);
      x.fillStyle = '#3a2414'; for (let i = 0; i < 3; i++) { x.save(); x.translate(cx + (i - 1) * ow * .18, H - 8); x.rotate((i - 1) * .4); x.fillRect(-ow * .2, -5, ow * .4, 10); x.restore(); }
      x.fillStyle = '#2a2a2a'; x.beginPath(); x.ellipse(cx, H - oh * .42, ow * .2, ow * .15, 0, 0, TAU); x.fill(); x.fillStyle = '#3a3a3a'; x.fillRect(cx - ow * .22, H - oh * .62, ow * .44, 6); x.strokeStyle = '#1a1a1a'; x.lineWidth = 3; x.beginPath(); x.moveTo(cx, H - oh * .95); x.lineTo(cx, H - oh * .58); x.stroke();
      x.fillStyle = '#4a3020'; x.fillRect(0, 0, W, 14); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, 14, W, 4); } }
  else if (kind === 'plaster') { x.fillStyle = '#e6dcc4'; x.fillRect(0, 0, W, H); noiseSpots(x, W, H, r, 40, ['#d8ccb0', '#efe6d2', '#cfc2a4'], 4, 26, .35); }
  else if (kind === 'quilt') { const n = 6, cw = W / n, chh = H / Math.max(1, Math.round(H / cw)); const pal = ['#a8443a', '#c8963c', '#4a6a8a', '#7a8a4a', '#8a3a5a', '#d8c8a0']; for (let i = 0; i * cw < W; i++) for (let j = 0; j * chh < H; j++) { x.fillStyle = pal[(i * 3 + j * 5 + (r() * 2 | 0)) % pal.length]; x.fillRect(i * cw, j * chh, cw, chh); x.strokeStyle = 'rgba(255,240,200,.5)'; x.setLineDash([4, 4]); x.strokeRect(i * cw + 3, j * chh + 3, cw - 6, chh - 6); x.setLineDash([]); } x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(0, 0, W, H); }
  else if (kind === 'linen') { x.fillStyle = '#eee6d4'; x.fillRect(0, 0, W, H); x.strokeStyle = 'rgba(150,130,100,.35)'; x.lineWidth = 2; for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(r() * W, r() * H); x.quadraticCurveTo(r() * W, r() * H, r() * W, r() * H); x.stroke(); } }
  else if (kind === 'chest') { x.fillStyle = '#7a4c2a'; x.fillRect(0, 0, W, H); plankRows('#7a4c2a', 3, false); x.fillStyle = '#3a3a3e'; for (const px of [W * .12, W * .82]) x.fillRect(px, 0, W * .06, H); x.fillRect(0, H * .3, W, 5); x.fillStyle = '#d0a848'; x.fillRect(W / 2 - 12, H * .3, 24, 28); x.fillStyle = '#2a2a2a'; x.fillRect(W / 2 - 3, H * .3 + 10, 6, 10); }
  else if (kind === 'shelves') { x.fillStyle = '#3a2618'; x.fillRect(0, 0, W, H); const n = 4; for (let k = 0; k < n; k++) { const y = H * (k + 1) / (n + .3); x.fillStyle = '#8a6038'; x.fillRect(0, y, W, 10); let px = 8; while (px < W - 20) { const bw = 14 + r() * 22, bh = 26 + r() * (H / (n + .3) - 40); x.fillStyle = ['#8a5a30', '#c8b090', '#5a7a4a', '#a04a3a', '#d8d0b8', '#4a6a8a', '#c89a50'][r() * 7 | 0]; if (r() < .4) { x.beginPath(); x.ellipse(px + bw / 2, y - bh * .4, bw / 2, bh * .4, 0, 0, TAU); x.fill(); x.fillRect(px + bw * .3, y - bh * .95, bw * .4, bh * .2); } else rr(x, px, y - bh, bw, bh, 4), x.fill(); px += bw + 4 + r() * 8; } } x.strokeStyle = '#5a3c24'; x.lineWidth = 8; x.strokeRect(4, 4, W - 8, H - 8); }
  else if (kind === 'picket') { x.clearRect(0, 0, W, H); const n = Math.max(2, Math.round(W / 18)); for (let i = 0; i < n; i++) { const px = i * W / n + 3, pw = W / n - 7; x.fillStyle = rgb(shade(hx('#b08a5a'), (r() - .5) * .25)); x.beginPath(); x.moveTo(px, H); x.lineTo(px, 14); x.lineTo(px + pw / 2, 2); x.lineTo(px + pw, 14); x.lineTo(px + pw, H); x.fill(); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(px + pw - 3, 14, 3, H - 14); } x.fillStyle = '#7a5a36'; x.fillRect(0, H * .3, W, 8); x.fillRect(0, H * .72, W, 8); }
  else if (kind === 'rug') { x.fillStyle = '#7a2a24'; x.fillRect(0, 0, W, H); x.strokeStyle = '#d8a850'; x.lineWidth = 6; x.strokeRect(10, 10, W - 20, H - 20); x.strokeStyle = '#2a4a6a'; x.lineWidth = 4; x.strokeRect(22, 22, W - 44, H - 44); x.fillStyle = '#d8a850'; for (let i = 0; i < 5; i++) { x.beginPath(); x.ellipse(W / 2, H / 2, W * (.32 - i * .06), H * (.3 - i * .055), 0, 0, TAU); x.globalAlpha = .25 + i * .1; x.fill(); } x.globalAlpha = 1; }
  else if (kind === 'roofwood') { x.fillStyle = '#5a3a22'; x.fillRect(0, 0, W, H); plankRows('#5a3a22', 4, true); }
}
function boxPat(kind, wm, hm) {
  const pw = Math.max(8, Math.round(wm * BPPM)), ph = Math.max(8, Math.round(hm * BPPM)), key = kind + '|' + pw + '|' + ph;
  let T = BOXC.get(key); if (T) return T;
  const c = cv(pw, ph), x = c.getContext('2d'); boxTexDraw(kind, x, pw, ph, rng(hash(pw, ph) + kind.length * 31));
  T = patOf(c, x); BOXC.set(key, T); return T;
}
function boxDraw(x, b, key, fogC, fogD, night) {
  const C = CAM, F = [['S', b.x0, b.z0, b.x1, b.z0, 0, -1], ['E', b.x1, b.z0, b.x1, b.z1, 1, 0], ['N', b.x1, b.z1, b.x0, b.z1, 0, 1], ['W', b.x0, b.z1, b.x0, b.z0, -1, 0]];
  const hm = b.y1 - b.y0, dk = b.dark || 0;
  for (const [sd, ax, az, bx, bz, nx, nz] of F) {
    if ((C.x - ax) * nx + (C.z - az) * nz <= 0) continue;
    const kind = (b.f && b.f[sd]) || b.s; if (kind === 'none') continue;
    const len = Math.hypot(bx - ax, bz - az), T = boxPat(kind, len, hm);
    const ov = ovFn(faceLight(nx, nz) * (1 - dk), fogC, fogD, night);
    quadStrips(x, [ax, b.y1, az], [bx, b.y1, bz], [ax, b.y0, az], [bx, b.y0, bz], T, [0, 0, T.w, T.h], ov, !!b.wall, key);
  }
  if (C.y > b.y1 + .02 && b.top !== 'none') { const T = boxPat(b.top || b.s, b.x1 - b.x0, b.z1 - b.z0); quadStrips(x, [b.x0, b.y1, b.z1], [b.x1, b.y1, b.z1], [b.x0, b.y1, b.z0], [b.x1, b.y1, b.z0], T, [0, 0, T.w, T.h], ovFn(faceLight(0, 0, 1) * (1 - dk), fogC, fogD, night), false, key); }
}
function unitDraw(x, u, key, fogC, fogD, night) {
  const C = CAM;
  const L = u.boxes.slice().sort((a, b) => (a.y0 - b.y0) || (distRect(C.x, C.z, b) - distRect(C.x, C.z, a)));
  for (const b of L) boxDraw(x, b, key, fogC, fogD, night);
}
function unitOf(boxes, ex) { const u = Object.assign({ boxes, x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9 }, ex || {}); for (const b of boxes) { u.x0 = Math.min(u.x0, b.x0); u.z0 = Math.min(u.z0, b.z0); u.x1 = Math.max(u.x1, b.x1); u.z1 = Math.max(u.z1, b.z1); } return u; }
const BX = (x0, z0, x1, z1, y0, y1, s, ex) => Object.assign({ x0, z0, x1, z1, y0, y1, s }, ex || {});

/* ================= люди, орки, легионеры: рисуются вживую в метрах ================= */
const OUT = 'rgba(22,14,10,.55)';
function rr(x, X, Y, W, H, R) { x.beginPath(); if (x.roundRect) x.roundRect(X, Y, W, H, R); else x.rect(X, Y, W, H); }
function limb(x, ax, ay, bx, by, w, col, ol) { x.strokeStyle = col; x.lineWidth = w; x.lineCap = 'round'; x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke(); }
function grad(x, x0, y0, x1, y1, c, k) { const g = x.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, rgb(shade(c, k))); g.addColorStop(1, rgb(shade(c, -k))); return g; }
// вид: 0 — лицом, 1 — спиной, 2 — боком (sd = ±1 — куда смотрит)
function drawMan(x, P, view, sd, A, detail) {
  const H = P.H || 1.8, k = H / 1.8, orc = !!P.orc, sw = (P.wid || 1) * (orc ? 1.25 : 1);
  x.save(); x.scale(k, k);
  if (A.dead > 0) { x.translate(0, -.08); x.rotate(-Math.PI / 2 * clamp(A.dead, 0, 1) * (sd || 1)); }
  const kneel = A.kneel || 0, low = kneel * .42;
  x.translate(0, low);
  const s = Math.sin(A.ph || 0) * (A.spd || 0), atk = A.atk || 0, outl = detail > 70;
  const skin = hx(P.skin), top = hx(P.top), pants = hx(P.pants || '#4a3a2c'), boots = '#2b211a';
  const sh = .22 * sw, hip = .15 * sw, yS = -1.42, yH = -.9, yHead = -1.6, hr = orc ? .135 : .115;
  const stroke = () => { if (outl) { x.strokeStyle = OUT; x.lineWidth = .016; x.stroke(); } };
  // рука (от плеча к кисти), с предметом
  const arm = (side, front) => {
    let hx2 = side * (sh + .05), hy = -.92, fx = 0;
    if (view === 2) { const sw2 = (front ? -s : s) * .5; hx2 = Math.sin(sw2) * .5 * sd; hy = yS + Math.cos(sw2) * .5; fx = 1; }
    else hy += Math.abs(s) * .03 * side;
    if (A.grab) { hx2 = view === 2 ? sd * .5 : side * .16; hy = -1.22; }
    if (A.bound) { hx2 = view === 1 ? side * .06 : side * (sh + .02); hy = -1.0; }
    const isR = side > 0, wpn = isR && P.wpn && !A.bound && !A.grab;
    if (wpn && atk > 0) { const a = atk < .35 ? atk / .35 : 1 - (atk - .35) / .65 * 1.4; const ang = -.4 + a * 2.2; hx2 = (view === 2 ? sd : side) * (Math.sin(ang) * .5 + .1); hy = yS - Math.cos(ang) * .5 + .05; }
    if (A.cough && !wpn) { hx2 = side * .05; hy = -1.5; }
    const sx = view === 2 ? 0 : side * sh, col = P.armor === 1 ? hx('#b0b4b8') : top;
    limb(x, sx, yS + .04, (sx + hx2) / 2, (yS + hy) / 2 + .02, .11 * sw, rgb(shade(col, front ? .05 : -.2)));
    limb(x, (sx + hx2) / 2, (yS + hy) / 2 + .02, hx2, hy, .095 * sw, rgb(shade(P.armor === 1 ? top : col, front ? 0 : -.25)));
    x.fillStyle = rgb(shade(skin, front ? 0 : -.2)); x.beginPath(); x.arc(hx2, hy + .02, .05 * sw, 0, TAU); x.fill();
    if (wpn && (view !== 1 || atk > 0)) weapon(x, P.wpn, hx2, hy, view, sd, atk);
    if (!isR && P.shield && view !== 1) shield(x, P.shield, view === 2 ? sd * .18 : -sh - .02, -1.15, view);
  };
  // ноги
  const legs = () => {
    if (P.robe) { // ряса/мантия до земли
      x.beginPath(); x.moveTo(-sh * .9, yS + .05); x.lineTo(sh * .9, yS + .05); x.lineTo(sh * 1.25 + s * .04, -.02); x.lineTo(-sh * 1.25 + s * .04, -.02); x.closePath(); x.fillStyle = grad(x, -sh, 0, sh, 0, hx(P.robe), .18); x.fill(); stroke();
      x.fillStyle = boots; x.fillRect(-.12 + s * .05, -.05, .1, .05); x.fillRect(.03 - s * .05, -.05, .1, .05);
      return;
    }
    if (kneel > .5) { x.fillStyle = rgb(pants); rr(x, -hip, yH, hip * 2, .38, .05); x.fill(); return; }
    for (const side of [-1, 1]) {
      let fx = side * .09, fy = 0, kx = side * .1, ky = -.45;
      if (view === 2) { const a = side * s * .55; fx = Math.sin(a) * .9 * sd; fy = -(1 - Math.cos(a)) * .9; kx = Math.sin(a) * .45 * sd + (a * sd > 0 ? 0 : .04 * sd); ky = yH + Math.cos(a) * .45; }
      else { fy = -Math.max(0, side * s) * .08; ky = -.46 + fy * .5; }
      const front = view === 2 ? side === sd : true, c = shade(pants, front ? 0 : -.22);
      limb(x, side * (view === 2 ? .02 : .08), yH, kx, ky, .13 * sw, rgb(c));
      limb(x, kx, ky, fx, fy - .06, .11 * sw, rgb(c));
      x.fillStyle = boots; x.beginPath(); x.ellipse(fx + (view === 2 ? sd * .05 : 0), fy - .04, view === 2 ? .12 : .07, .055, 0, 0, TAU); x.fill();
    }
  };
  const torso = () => {
    x.beginPath(); x.moveTo(-sh, yS); x.lineTo(sh, yS); x.lineTo(hip + .02, yH + .04); x.lineTo(-hip - .02, yH + .04); x.closePath();
    const tw = view === 2 ? .6 : 1;
    if (view === 2) { x.beginPath(); x.moveTo(-.13, yS); x.lineTo(.13, yS); x.lineTo(.12, yH + .04); x.lineTo(-.12, yH + .04); x.closePath(); }
    x.fillStyle = grad(x, -sh * tw, 0, sh * tw, 0, top, .16); x.fill(); stroke();
    if (P.top2) { x.fillStyle = rgb(hx(P.top2)); x.fillRect(-sh * .35 * tw, yS, sh * .7 * tw, .5); } // жилет/фартук
    if (P.armor === 1) { // пластинчатый доспех легиона
      for (let i = 0; i < 5; i++) { const y = yS + .06 + i * .09, wv = lerp(sh, hip + .02, (y - yS) / (yH - yS)) * tw; x.fillStyle = rgb(shade(hx('#aeb4ba'), .15 - i * .07)); x.fillRect(-wv, y, wv * 2, .075); x.fillStyle = 'rgba(40,40,50,.5)'; x.fillRect(-wv, y + .068, wv * 2, .012); }
      x.fillStyle = '#c9a040'; if (view === 0) { x.beginPath(); x.arc(0, yS + .2, .045, 0, TAU); x.fill(); }
    } else if (P.armor === 2) { x.fillStyle = 'rgba(60,40,22,.85)'; x.fillRect(-sh * tw, yS + .05, sh * 2 * tw, .32); x.strokeStyle = '#2a1a10'; x.lineWidth = .03; x.beginPath(); x.moveTo(-sh * tw, yS); x.lineTo(sh * tw, yH); x.stroke(); }
    else if (P.armor === 3) { x.fillStyle = '#3a3430'; x.beginPath(); x.moveTo(-sh * tw - .03, yS - .02); x.lineTo(sh * tw + .03, yS - .02); x.lineTo(sh * tw * .8, yS + .3); x.lineTo(-sh * tw * .8, yS + .3); x.fill(); x.fillStyle = '#8a8070'; for (const sx of [-sh * .8, sh * .8]) { x.beginPath(); x.moveTo(sx * tw - .04, yS); x.lineTo(sx * tw, yS - .14); x.lineTo(sx * tw + .04, yS); x.fill(); } }
    x.fillStyle = '#2e2018'; x.fillRect(-(hip + .03) * tw, yH - .02, (hip + .03) * 2 * tw, .06); // пояс
    if (P.fem && !P.robe) { x.beginPath(); x.moveTo(-hip - .02, yH); x.lineTo(hip + .02, yH); x.lineTo(hip + .14 + s * .03, -.25); x.lineTo(-hip - .14 + s * .03, -.25); x.closePath(); x.fillStyle = grad(x, -.3, 0, .3, 0, hx(P.skirt || P.top), .15); x.fill(); stroke(); }
  };
  const cloak = () => { if (!P.cloak) return; x.beginPath(); x.moveTo(-sh - .02, yS - .02); x.lineTo(sh + .02, yS - .02); x.lineTo(sh + .12 - s * .03, -.32); x.quadraticCurveTo(0, -.24, -sh - .12 - s * .03, -.32); x.closePath(); x.fillStyle = grad(x, -.3, 0, .3, 0, hx(P.cloak), .2); x.fill(); stroke(); };
  const head = () => {
    const hy = yHead, fwd = view === 2 ? sd * .02 : 0;
    x.fillStyle = rgb(shade(skin, -.1)); x.fillRect(-.045, hy + .07, .09, .1); // шея
    x.beginPath(); x.ellipse(fwd, hy, hr * (view === 2 ? 1 : .92), hr * 1.08, 0, 0, TAU); x.fillStyle = grad(x, -hr, 0, hr, 0, skin, .12); x.fill(); stroke();
    if (view === 2) { x.fillStyle = rgb(skin); x.beginPath(); x.moveTo(fwd + sd * hr * .85, hy - .02); x.lineTo(fwd + sd * (hr + .035), hy + .02); x.lineTo(fwd + sd * hr * .8, hy + .04); x.fill(); }
    const hair = P.hair ? hx(P.hair) : null;
    if (hair && P.helm && view === 1) { x.fillStyle = rgb(hair); x.beginPath(); x.ellipse(fwd, hy + hr * .15, hr * .92, hr * .8, 0, 0, TAU); x.fill(); }
    if (hair && !P.helm) { x.fillStyle = rgb(hair); x.beginPath(); if (view === 1) x.ellipse(fwd, hy, hr * .96, hr * 1.1, 0, 0, TAU); else x.ellipse(fwd - (view === 2 ? sd * .02 : 0), hy - hr * .45, hr * .98, hr * .62, 0, Math.PI, 0); x.fill(); if (P.fem) { x.fillRect(-hr * (view === 2 ? .6 : 1), hy - .02, hr * (view === 2 ? 1 : 2), .2); } }
    if (view === 0) { // лицо
      x.fillStyle = orc ? '#f0d040' : '#1a1410'; const ey = hy - .005; x.beginPath(); x.arc(-.04, ey, .013, 0, TAU); x.arc(.04, ey, .013, 0, TAU); x.fill();
      x.strokeStyle = 'rgba(30,20,14,.7)'; x.lineWidth = .012; x.beginPath(); x.moveTo(-.065, ey - .03 + (orc ? .015 : 0)); x.lineTo(-.02, ey - .025); x.moveTo(.065, ey - .03 + (orc ? .015 : 0)); x.lineTo(.02, ey - .025); x.stroke();
      if (P.beard) { x.fillStyle = rgb(hx(P.beard)); x.beginPath(); x.ellipse(0, hy + .07, hr * .7, hr * .55, 0, 0, Math.PI); x.fill(); }
      else { x.strokeStyle = 'rgba(80,30,20,.6)'; x.beginPath(); x.moveTo(-.025, hy + .055); x.lineTo(.025, hy + .055); x.stroke(); }
      if (orc) { x.fillStyle = '#f4ecd8'; for (const sx of [-1, 1]) { x.beginPath(); x.moveTo(sx * .045, hy + .06); x.lineTo(sx * .06, hy + .015); x.lineTo(sx * .025, hy + .055); x.fill(); } }
      if (P.sick) { x.fillStyle = 'rgba(120,160,80,.35)'; x.beginPath(); x.ellipse(0, hy, hr * .9, hr * 1.05, 0, 0, TAU); x.fill(); }
    }
    helmet(x, P.helm, fwd, hy, hr, view, sd);
  };
  // порядок слоёв
  if (view === 1) { legs(); arm(-1, false); arm(1, false); torso(); head(); cloak(); if (P.shield) shield(x, P.shield, 0, -1.2, 1); if (P.wpn && P.wpn !== 4) weapon(x, P.wpn, .18, -1.38, 1, sd, 0); }
  else if (view === 2) { arm(-sd, false); legs(); if (P.cloak) { x.save(); x.translate(-sd * .06, 0); x.scale(.5, 1); cloak(); x.restore(); } torso(); head(); arm(sd, true); }
  else { legs(); torso(); arm(-1, true); arm(1, true); head(); }
  if (A.bound) { x.strokeStyle = '#b89a60'; x.lineWidth = .025; x.beginPath(); x.moveTo(-sh, -1.1); x.lineTo(sh, -1.05); x.moveTo(-sh, -1.0); x.lineTo(sh, -.97); x.stroke(); }
  x.restore();
}
function helmet(x, kind, fx, hy, hr, view, sd) {
  if (!kind) return;
  if (kind === 1) { // легион: шлем с гребнем и нащёчниками
    x.fillStyle = grad(x, -hr, 0, hr, 0, hx('#b8bcc2'), .2); x.beginPath(); x.ellipse(fx, hy - .02, hr * 1.08, hr * .95, 0, Math.PI, 0); x.fill();
    x.fillRect(fx - hr * 1.08, hy - .03, hr * 2.16, .03);
    if (view !== 1) { x.fillStyle = '#a0a4aa'; x.fillRect(fx - hr * 1.02, hy - .01, .035, .1); x.fillRect(fx + hr * 1.02 - .035, hy - .01, .035, .1); }
    x.fillStyle = '#b02828';
    if (view === 2) { x.beginPath(); x.moveTo(fx - sd * hr, hy - hr * .7); x.quadraticCurveTo(fx, hy - hr * 2.1, fx + sd * hr * 1.1, hy - hr * .8); x.lineTo(fx + sd * hr * .8, hy - hr * .85); x.quadraticCurveTo(fx, hy - hr * 1.6, fx - sd * hr * .7, hy - hr * .65); x.fill(); }
    else { x.beginPath(); x.ellipse(fx, hy - hr * 1.2, .035, hr * .6, 0, 0, TAU); x.fill(); }
  } else if (kind === 2) { // капюшон
    x.fillStyle = '#5a4a3a'; x.beginPath(); x.ellipse(fx, hy - .01, hr * 1.25, hr * 1.3, 0, view === 0 ? Math.PI * 1.02 : 0, view === 0 ? Math.PI * 1.98 : TAU); x.fill();
    if (view === 0) { x.fillRect(fx - hr * 1.25, hy - .01, .05, .16); x.fillRect(fx + hr * 1.25 - .05, hy - .01, .05, .16); }
  } else if (kind === 3) { x.fillStyle = '#6a3a2a'; x.beginPath(); x.ellipse(fx, hy - hr * .5, hr * 1.05, hr * .55, 0, Math.PI, 0); x.fill(); x.fillRect(fx - hr * 1.1, hy - hr * .55, hr * 2.2, .03); }
  else if (kind === 4) { // шляпа волшебника
    x.fillStyle = '#2c2a6a'; x.beginPath(); x.ellipse(fx, hy - hr * .55, hr * 1.9, hr * .35, 0, 0, TAU); x.fill();
    x.beginPath(); x.moveTo(fx - hr, hy - hr * .6); x.lineTo(fx + (view === 2 ? -sd * .12 : .08), hy - hr * 4.2); x.lineTo(fx + hr, hy - hr * .6); x.fill();
    x.fillStyle = '#ffd860'; x.beginPath(); x.arc(fx + .02, hy - hr * 1.8, .02, 0, TAU); x.arc(fx - .03, hy - hr * 2.6, .015, 0, TAU); x.fill();
  } else if (kind === 5) { // железная шапка ополчения
    x.fillStyle = grad(x, -hr, 0, hr, 0, hx('#80868c'), .2); x.beginPath(); x.ellipse(fx, hy - .03, hr * 1.05, hr * .9, 0, Math.PI, 0); x.fill(); x.beginPath(); x.ellipse(fx, hy - .03, hr * 1.55, hr * .22, 0, 0, TAU); x.fill();
  } else if (kind === 6) { // орочий шлем с рогами
    x.fillStyle = '#3a342e'; x.beginPath(); x.ellipse(fx, hy - .03, hr * 1.08, hr * .9, 0, Math.PI, 0); x.fill();
    x.fillStyle = '#d8cfb8'; for (const s2 of [-1, 1]) { x.beginPath(); x.moveTo(fx + s2 * hr * .9, hy - hr * .5); x.quadraticCurveTo(fx + s2 * hr * 1.9, hy - hr * .9, fx + s2 * hr * 1.6, hy - hr * 1.9); x.lineTo(fx + s2 * hr * .6, hy - hr * .8); x.fill(); }
  } else if (kind === 7) { // тюрбан-повязка вольного клинка
    x.fillStyle = '#d8c8a0'; x.beginPath(); x.ellipse(fx, hy - hr * .45, hr * 1.12, hr * .72, 0, Math.PI, 0); x.fill(); x.strokeStyle = '#b8a070'; x.lineWidth = .012; for (let i = 0; i < 3; i++) { x.beginPath(); x.ellipse(fx, hy - hr * .45, hr * 1.1, hr * (.25 + i * .15), 0, Math.PI, 0); x.stroke(); }
    if (view === 0) { x.fillStyle = '#7a2a2a'; x.fillRect(fx - hr, hy + .03, hr * 2, .05); }
  } else if (kind === 8) { // маска чумного лекаря: своя, с длинным носом
    x.fillStyle = '#2a2420'; x.beginPath(); x.ellipse(fx, hy - .02, hr * 1.15, hr * 1.15, 0, 0, TAU); x.fill();
    x.fillStyle = '#d8d0b8'; const nd = view === 2 ? sd : 0; x.beginPath(); x.moveTo(fx - .04 + nd * .05, hy); x.lineTo(fx + nd * .3, hy + .1); x.lineTo(fx + .04 + nd * .05, hy + .03); x.fill();
    if (view === 0) { x.fillStyle = '#c0e0e8'; x.beginPath(); x.arc(fx - .045, hy - .02, .025, 0, TAU); x.arc(fx + .045, hy - .02, .025, 0, TAU); x.fill(); }
    x.fillStyle = '#1e1a16'; x.beginPath(); x.ellipse(fx, hy - hr * 1.05, hr * 1.7, hr * .25, 0, 0, TAU); x.fill(); x.fillRect(fx - hr * .9, hy - hr * 2, hr * 1.8, hr);
  }
}
function weapon(x, k, hx2, hy, view, sd, atk) {
  x.save(); x.translate(hx2, hy);
  const ang = atk > 0 ? (atk < .35 ? -1.2 * atk / .35 : -1.2 + (atk - .35) / .65 * 2.6) * (view === 2 ? sd : 1) : (view === 2 ? sd * .5 : .15);
  x.rotate(ang);
  if (k === 1) { x.fillStyle = '#d0d4d8'; x.beginPath(); x.moveTo(-.018, -.05); x.lineTo(.018, -.05); x.lineTo(.012, -.72); x.lineTo(0, -.78); x.lineTo(-.012, -.72); x.fill(); x.fillStyle = '#8a6a30'; x.fillRect(-.07, -.06, .14, .025); x.fillStyle = '#3a2a1a'; x.fillRect(-.015, -.04, .03, .1); }
  else if (k === 2) { x.strokeStyle = '#6a4a2a'; x.lineWidth = .03; x.beginPath(); x.moveTo(0, .5); x.lineTo(0, -1.4); x.stroke(); x.fillStyle = '#c8ccd0'; x.beginPath(); x.moveTo(-.035, -1.38); x.lineTo(0, -1.6); x.lineTo(.035, -1.38); x.fill(); }
  else if (k === 3) { x.strokeStyle = '#5a3a22'; x.lineWidth = .035; x.beginPath(); x.moveTo(0, .1); x.lineTo(0, -.75); x.stroke(); x.fillStyle = '#8a8478'; x.beginPath(); x.moveTo(0, -.72); x.quadraticCurveTo(.26, -.82, .22, -.5); x.lineTo(0, -.55); x.fill(); }
  else if (k === 4) { x.strokeStyle = '#4a3420'; x.lineWidth = .03; x.beginPath(); x.moveTo(0, .55); x.lineTo(0, -1.2); x.stroke(); x.fillStyle = '#9ad8ff'; x.beginPath(); x.arc(0, -1.25, .06, 0, TAU); x.fill(); }
  else if (k === 5) { x.fillStyle = '#d0d4d8'; x.beginPath(); x.moveTo(-.015, -.05); x.quadraticCurveTo(.12, -.4, .02, -.75); x.quadraticCurveTo(.05, -.4, -.015 - .02, -.05); x.fill(); x.fillStyle = '#c9a040'; x.fillRect(-.06, -.06, .12, .02); }
  else if (k === 6) { x.fillStyle = '#6a4a2a'; x.beginPath(); x.moveTo(-.025, 0); x.lineTo(.025, 0); x.lineTo(.05, -.6); x.lineTo(-.05, -.6); x.fill(); }
  x.restore();
}
function shield(x, k, sx, sy, view) {
  x.save(); x.translate(sx, sy);
  if (view === 2) x.scale(.35, 1);
  if (k === 1) { rr(x, -.2, -.3, .4, .6, .04); x.fillStyle = grad(x, -.2, 0, .2, 0, hx('#a02a24'), .2); x.fill(); x.strokeStyle = '#c9a040'; x.lineWidth = .025; x.stroke(); if (view !== 2) { x.fillStyle = '#c9a040'; x.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i / 5 * TAU, a2 = a + TAU / 10; x.lineTo(Math.cos(a) * .08, Math.sin(a) * .08); x.lineTo(Math.cos(a2) * .035, Math.sin(a2) * .035); } x.fill(); } }
  else { x.beginPath(); x.arc(0, 0, .24, 0, TAU); x.fillStyle = grad(x, -.24, 0, .24, 0, hx(k === 2 ? '#7a5a36' : '#4a3a2a'), .2); x.fill(); x.strokeStyle = '#555'; x.lineWidth = .03; x.stroke(); x.fillStyle = '#888'; x.beginPath(); x.arc(0, 0, .05, 0, TAU); x.fill(); }
  x.restore();
}
// простая фигурка вдали
function drawManFar(x, P) {
  const H = P.H || 1.8; x.fillStyle = rgb(shade(hx(P.pants || '#4a3a2c'), -.1)); x.fillRect(-.14, -H * .5, .28, H * .5);
  x.fillStyle = P.cloak || P.robe || P.top; x.fillRect(-.2, -H * .8, .4, H * .42);
  x.fillStyle = P.helm === 1 ? '#b8bcc2' : P.skin; x.beginPath(); x.arc(0, -H * .89, .13, 0, TAU); x.fill();
}
function drawNPC(x, o, sx, sy, sc, rz) {
  if (o.rat) { const s2 = sc * .12; if (s2 < 1) return; x.fillStyle = '#5a5250'; x.beginPath(); x.ellipse(sx, sy - s2 * .5, s2 * 1.2, s2 * .6, 0, 0, TAU); x.fill(); x.beginPath(); x.arc(sx + s2 * 1.1, sy - s2 * .6, s2 * .45, 0, TAU); x.fill(); x.strokeStyle = '#8a7270'; x.lineWidth = Math.max(1, s2 * .12); x.beginPath(); x.moveTo(sx - s2 * 1.1, sy - s2 * .4); x.quadraticCurveTo(sx - s2 * 2, sy - s2 * 1.2, sx - s2 * 2.4, sy - s2 * .3); x.stroke(); return; }
  const px = (o.P.H || 1.8) * sc; if (px < 3 || sy < -px) return;
  const C = CAM;
  // вид относительно камеры
  const toCam = Math.atan2(C.x - o.x, C.z - o.z), rel = Math.atan2(Math.sin(o.ang - toCam), Math.cos(o.ang - toCam)), ar = Math.abs(rel);
  const view = ar < .75 ? 0 : ar > 2.4 ? 1 : 2, sd = rel > 0 ? -1 : 1;
  if (px > 8) { x.fillStyle = 'rgba(10,10,6,.25)'; x.beginPath(); x.ellipse(sx, sy, .35 * sc, .08 * sc, 0, 0, TAU); x.fill(); }
  x.setTransform(sc, 0, 0, sc, sx, sy);
  if (px < 18) drawManFar(x, o.P); else drawMan(x, o.P, o.dead > 0 ? 0 : view, sd, o, px);
  x.setTransform(1, 0, 0, 1, 0, 0);
  if (o.flash > 0 && px > 10) { x.globalAlpha = Math.min(1, o.flash * 3); x.fillStyle = '#fff'; star(x, sx, sy - px * .75, px * .12); x.globalAlpha = 1; }
  if (o.P.wpn === 4 && !o.dead) GLOWS.push({ x: sx + .35 * sc, y: sy - 1.75 * sc, z: rz, r: .9 * sc, c: [140, 200, 255], a: .6 });
  if (o.torch) GLOWS.push({ x: sx - .3 * sc, y: sy - 1.9 * sc, z: rz, r: 2.2 * sc, c: [255, 170, 70], a: .55 + .1 * Math.sin(performance.now() / 70 + o.x) });
  if (o.bub && o.bubT > 0 && rz < 16 && px > 20) bubble(x, sx, sy - px * 1.08, tr(o.bub), Math.min(1, o.bubT * 2), C.h);
  if (o.mark && rz < 30) { const a = o.mark; x.fillStyle = a > .99 ? '#ff4030' : `rgba(255,220,80,${(.4 + a * .6).toFixed(2)})`; x.font = `900 ${Math.max(10, px * .28) | 0}px system-ui,sans-serif`; x.textAlign = 'center'; x.fillText(a > .99 ? '!' : '?', sx, sy - px * 1.12); x.textAlign = 'left'; }
}
function star(x, cx, cy, r) { x.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU - Math.PI / 2, rr2 = i % 2 ? r * .4 : r; x.lineTo(cx + Math.cos(a) * rr2, cy + Math.sin(a) * rr2); } x.fill(); }
function bubble(x, cx, by, text, a, H) {
  const fs = Math.max(9, Math.round(H * .026)); x.font = `600 ${fs}px system-ui,sans-serif`;
  const words = text.split(' '), lines = []; let cur = '';
  for (const wd of words) { const t = cur ? cur + ' ' + wd : wd; if (x.measureText(t).width > fs * 14 && cur) { lines.push(cur); cur = wd; } else cur = t; } if (cur) lines.push(cur);
  const tw = Math.max(...lines.map(l => x.measureText(l).width)) + fs, th = lines.length * fs * 1.25 + fs * .6, X = cx - tw / 2, Y = by - th - fs * .6;
  x.globalAlpha = a; x.fillStyle = 'rgba(250,245,230,.94)'; rr(x, X, Y, tw, th, fs * .5); x.fill(); x.beginPath(); x.moveTo(cx - fs * .4, Y + th); x.lineTo(cx, Y + th + fs * .6); x.lineTo(cx + fs * .3, Y + th); x.fill();
  x.fillStyle = '#2a1e14'; x.textAlign = 'center'; lines.forEach((l, i) => x.fillText(l, cx, Y + fs * 1.05 + i * fs * 1.25)); x.textAlign = 'left'; x.globalAlpha = 1;
}

/* ================= вещи: колодец, бочки, лотки, фонари, мебель, решётка ================= */
function propSprites(r) {
  const L = [];
  const wood = '#7a5232', dwood = '#4a3220';
  const plank = (x, X, Y, W, H, c) => { const g = x.createLinearGradient(X, Y, X, Y + H); g.addColorStop(0, rgb(shade(hx(c), .12))); g.addColorStop(1, rgb(shade(hx(c), -.25))); x.fillStyle = g; x.fillRect(X, Y, W, H); x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 1; x.strokeRect(X + .5, Y + .5, W - 1, H - 1); };
  L.push(['well', () => sprite(300, 300, 2.7, (x, W, H) => {
    plank(x, 40, 30, 14, 200, dwood); plank(x, W - 54, 30, 14, 200, dwood);
    x.fillStyle = '#8a3a28'; x.beginPath(); x.moveTo(20, 50); x.lineTo(W / 2, 4); x.lineTo(W - 20, 50); x.lineTo(W - 30, 58); x.lineTo(W / 2, 18); x.lineTo(30, 58); x.fill();
    x.strokeStyle = '#3a2a1a'; x.lineWidth = 5; x.beginPath(); x.moveTo(50, 70); x.lineTo(W - 50, 70); x.stroke(); x.strokeStyle = '#b8a070'; x.lineWidth = 2; x.beginPath(); x.moveTo(W / 2, 70); x.lineTo(W / 2, 130); x.stroke();
    plank(x, W / 2 - 14, 130, 28, 26, '#6a4a2a');
    stoneFill(x, 22, 190, W - 44, H - 192, r, '#8a8478', false); x.fillStyle = 'rgba(0,0,0,.4)'; x.fillRect(22, 190, W - 44, 8);
  }, { shadow: .45 })]);
  for (let i = 0; i < 2; i++) L.push(['barrel', () => sprite(120, 150, 1, (x, W, H) => {
    const g = x.createLinearGradient(10, 0, W - 10, 0); g.addColorStop(0, '#5a3a20'); g.addColorStop(.4, '#9a6a3c'); g.addColorStop(1, '#3a2414'); x.fillStyle = g;
    x.beginPath(); x.moveTo(20, 6); x.quadraticCurveTo(4, H / 2, 20, H - 4); x.lineTo(W - 20, H - 4); x.quadraticCurveTo(W - 4, H / 2, W - 20, 6); x.closePath(); x.fill();
    x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 1.5; for (let k = 1; k < 6; k++) { x.beginPath(); x.moveTo(20 + (W - 40) * k / 6, 6); x.lineTo(20 + (W - 40) * k / 6, H - 4); x.stroke(); }
    x.fillStyle = '#3a3a3a'; for (const y of [22, H - 26]) x.fillRect(10, y, W - 20, 7);
    x.fillStyle = '#6a4a2a'; x.beginPath(); x.ellipse(W / 2, 8, W / 2 - 20, 6, 0, 0, TAU); x.fill();
    if (i) { x.fillStyle = '#7fae3e'; for (let k = 0; k < 7; k++) { x.beginPath(); x.arc(30 + r() * 60, 6 - r() * 8, 7, 0, TAU); x.fill(); } }
  }, { shadow: .5 })]);
  L.push(['crate', () => sprite(160, 140, .95, (x, W, H) => { plank(x, 10, 10, W - 20, H - 12, '#8a6a40'); x.strokeStyle = '#5a4026'; x.lineWidth = 6; x.beginPath(); x.moveTo(14, 14); x.lineTo(W - 14, H - 6); x.moveTo(W - 14, 14); x.lineTo(14, H - 6); x.stroke(); x.strokeRect(13, 13, W - 26, H - 18); }, { shadow: .5 })]);
  L.push(['cart', () => sprite(380, 220, 1.7, (x, W, H) => {
    plank(x, 30, 80, W - 70, 60, wood); x.fillStyle = '#c8b060'; x.beginPath(); x.moveTo(36, 84); x.quadraticCurveTo(W / 2, -10, W - 46, 84); x.fill(); for (let i = 0; i < 80; i++) { x.strokeStyle = rgb(shade(hx('#c8b060'), (r() - .5) * .5)); x.lineWidth = 1.5; const px = 50 + r() * (W - 110), py = 30 + r() * 50; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - .5) * 20, py + 10); x.stroke(); }
    x.strokeStyle = dwood; x.lineWidth = 8; x.beginPath(); x.moveTo(W - 40, 120); x.lineTo(W - 4, 150); x.stroke();
    for (const cx of [90, W - 120]) { x.strokeStyle = '#3a2a1a'; x.lineWidth = 9; x.beginPath(); x.arc(cx, H - 48, 44, 0, TAU); x.stroke(); x.lineWidth = 4; for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; x.beginPath(); x.moveTo(cx, H - 48); x.lineTo(cx + Math.cos(a) * 42, H - 48 + Math.sin(a) * 42); x.stroke(); } }
  }, { shadow: .45 })]);
  for (const [aw, goods] of [['#c8322a', 'apple'], ['#2a6ab0', 'cab'], ['#e0b030', 'bread']]) L.push(['stall', () => sprite(360, 300, 2.6, (x, W, H) => {
    plank(x, 30, 70, 10, H - 70, dwood); plank(x, W - 40, 70, 10, H - 70, dwood);
    for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#f4ead0' : aw; x.beginPath(); x.moveTo(10 + i * (W - 20) / 8, 30); x.lineTo(10 + (i + 1) * (W - 20) / 8, 30); x.lineTo(10 + (i + 1) * (W - 20) / 8, 78); x.quadraticCurveTo(10 + (i + .5) * (W - 20) / 8, 92, 10 + i * (W - 20) / 8, 78); x.fill(); }
    x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(10, 30, W - 20, 6);
    plank(x, 20, 180, W - 40, 30, wood); plank(x, 26, 210, W - 52, H - 212, '#6a4a2c');
    for (let i = 0; i < 26; i++) { const px = 36 + r() * (W - 72), py = 168 + r() * 14; if (goods === 'apple') { x.fillStyle = r() < .7 ? '#c8282a' : '#8ac040'; x.beginPath(); x.arc(px, py, 9, 0, TAU); x.fill(); } else if (goods === 'cab') { x.fillStyle = r() < .5 ? '#9ac860' : '#e0a040'; x.beginPath(); x.ellipse(px, py, 13, 11, 0, 0, TAU); x.fill(); } else { x.fillStyle = '#c88a40'; x.beginPath(); x.ellipse(px, py, 18, 9, r(), 0, TAU); x.fill(); x.strokeStyle = '#8a5a20'; x.lineWidth = 2; x.stroke(); } }
  }, { shadow: .4 })]);
  L.push(['lamp', () => sprite(90, 400, 3.2, (x, W, H) => { x.fillStyle = '#2a2a2a'; x.fillRect(W / 2 - 4, 60, 8, H - 60); x.fillRect(W / 2 - 14, H - 16, 28, 16); x.fillRect(W / 2 - 28, 56, 56, 6); x.fillStyle = '#3a3a3a'; x.beginPath(); x.moveTo(W / 2 - 22, 18); x.lineTo(W / 2 + 22, 18); x.lineTo(W / 2 + 16, 56); x.lineTo(W / 2 - 16, 56); x.fill(); x.fillStyle = '#ffd890'; x.fillRect(W / 2 - 12, 24, 24, 28); x.fillStyle = '#2a2a2a'; x.beginPath(); x.moveTo(W / 2 - 26, 20); x.lineTo(W / 2, 2); x.lineTo(W / 2 + 26, 20); x.fill(); }, {})]);
  const signIcon = (x, k, cx, cy) => {
    x.save(); x.translate(cx, cy);
    if (k === 'bread') { x.fillStyle = '#d8a050'; x.beginPath(); x.ellipse(0, 0, 34, 18, 0, 0, TAU); x.fill(); x.strokeStyle = '#8a5a20'; x.lineWidth = 3; for (let i = -1; i <= 1; i++) { x.beginPath(); x.moveTo(i * 12 - 6, -10); x.lineTo(i * 12 + 6, 10); x.stroke(); } }
    else if (k === 'potion') { x.fillStyle = '#58e070'; x.beginPath(); x.arc(0, 8, 20, 0, TAU); x.fill(); x.fillRect(-7, -26, 14, 20); x.fillStyle = '#8a5a20'; x.fillRect(-9, -32, 18, 8); x.fillStyle = 'rgba(255,255,255,.5)'; x.beginPath(); x.arc(-7, 2, 6, 0, TAU); x.fill(); }
    else if (k === 'anvil') { x.fillStyle = '#4a4e54'; x.beginPath(); x.moveTo(-36, -14); x.lineTo(30, -14); x.quadraticCurveTo(40, -14, 42, -6); x.lineTo(14, -2); x.lineTo(14, 8); x.lineTo(24, 20); x.lineTo(-24, 20); x.lineTo(-14, 8); x.lineTo(-14, -2); x.lineTo(-30, -4); x.closePath(); x.fill(); }
    else if (k === 'mug') { x.fillStyle = '#c8a060'; x.fillRect(-20, -18, 32, 40); x.strokeStyle = '#c8a060'; x.lineWidth = 7; x.beginPath(); x.arc(14, 2, 11, -1.2, 1.2); x.stroke(); x.fillStyle = '#fff8e0'; x.beginPath(); x.ellipse(-4, -20, 20, 9, 0, 0, TAU); x.fill(); }
    else if (k === 'star') { x.fillStyle = '#ffd860'; star(x, 0, 0, 28); }
    x.restore();
  };
  for (const k of ['bread', 'potion', 'anvil', 'mug', 'star']) L.push(['sign_' + k, () => sprite(200, 190, 1.4, (x, W, H) => {
    x.fillStyle = '#2a2a2a'; x.fillRect(0, 10, W - 20, 8); x.fillRect(W - 24, 0, 8, 60); x.strokeStyle = '#2a2a2a'; x.lineWidth = 3; x.beginPath(); x.moveTo(40, 18); x.lineTo(40, 46); x.moveTo(W - 60, 18); x.lineTo(W - 60, 46); x.stroke();
    rr(x, 14, 46, W - 60, H - 52, 12); x.fillStyle = '#6a4428'; x.fill(); x.strokeStyle = '#3a2414'; x.lineWidth = 5; x.stroke();
    signIcon(x, k, 14 + (W - 60) / 2, 46 + (H - 52) / 2);
  }, { by: 1 })]);
  L.push(['board', () => sprite(220, 260, 2.1, (x, W, H) => { plank(x, 20, 60, 12, H - 60, dwood); plank(x, W - 32, 60, 12, H - 60, dwood); plank(x, 6, 20, W - 12, 150, wood); x.fillStyle = '#3a2a1a'; x.beginPath(); x.moveTo(0, 26); x.lineTo(W / 2, 0); x.lineTo(W, 26); x.fill(); for (let i = 0; i < 4; i++) { x.save(); x.translate(30 + i * 44, 50 + (i % 2) * 40); x.rotate((r() - .5) * .3); x.fillStyle = '#efe4c8'; x.fillRect(0, 0, 40, 52); x.fillStyle = 'rgba(40,30,20,.6)'; for (let k = 0; k < 6; k++) x.fillRect(5, 8 + k * 7, 30 * (.5 + r() * .5), 2); x.restore(); } }, { shadow: .4 })]);
  L.push(['decree', () => sprite(220, 260, 2.1, (x, W, H) => { plank(x, 20, 60, 12, H - 60, dwood); plank(x, W - 32, 60, 12, H - 60, dwood); plank(x, 6, 20, W - 12, 150, wood); x.fillStyle = '#3a2a1a'; x.beginPath(); x.moveTo(0, 26); x.lineTo(W / 2, 0); x.lineTo(W, 26); x.fill(); x.fillStyle = '#f2e8cc'; x.fillRect(40, 30, W - 80, 134); x.fillStyle = '#a02424'; x.fillRect(40, 30, W - 80, 22); x.fillStyle = '#c9a040'; star(x, W / 2, 94, 18); x.fillStyle = 'rgba(40,30,20,.7)'; for (let k = 0; k < 5; k++) x.fillRect(52, 120 + k * 8, (W - 104) * (.6 + r() * .4), 3); x.fillStyle = '#b02828'; x.beginPath(); x.arc(W - 60, 150, 9, 0, TAU); x.fill(); }, { shadow: .4 })]);
  L.push(['hay', () => sprite(200, 130, .9, (x, W, H) => { x.fillStyle = '#c8a850'; rr(x, 8, 14, W - 16, H - 16, 16); x.fill(); for (let i = 0; i < 160; i++) { x.strokeStyle = rgb(shade(hx('#c8a850'), (r() - .5) * .5)); x.lineWidth = 1.5; const px = 14 + r() * (W - 28), py = 18 + r() * (H - 30); x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - .5) * 18, py + 4); x.stroke(); } x.fillStyle = '#7a5a30'; x.fillRect(W * .3, 14, 6, H - 16); x.fillRect(W * .7, 14, 6, H - 16); }, { shadow: .5 })]);
  L.push(['cage', () => sprite(360, 330, 2.6, (x, W, H) => {
    plank(x, 20, 230, W - 40, 30, dwood);
    for (const cx of [80, W - 80]) { x.strokeStyle = '#3a2a1a'; x.lineWidth = 9; x.beginPath(); x.arc(cx, H - 36, 32, 0, TAU); x.stroke(); }
    // орк внутри
    x.save(); x.translate(W / 2, 230); x.scale(80, 80); drawMan(x, ORC_P[0], 0, 1, { ph: 0, spd: 0, kneel: .8 }, 200); x.restore();
    x.fillStyle = '#4a3220'; x.fillRect(20, 30, W - 40, 16); for (let i = 0; i < 9; i++) x.fillRect(24 + i * (W - 56) / 8, 30, 9, 202);
  }, { shadow: .45 })]);
  L.push(['banner', () => sprite(160, 520, 4.4, (x, W, H) => { x.fillStyle = '#4a3220'; x.fillRect(W / 2 - 4, 0, 8, H); x.fillStyle = '#c9a040'; x.beginPath(); x.arc(W / 2, 4, 8, 0, TAU); x.fill(); x.fillStyle = '#9a2020'; x.beginPath(); x.moveTo(W / 2 - 60, 24); x.lineTo(W / 2 + 60, 24); x.lineTo(W / 2 + 60, 260); x.lineTo(W / 2, 230); x.lineTo(W / 2 - 60, 260); x.closePath(); x.fill(); x.fillStyle = '#c9a040'; star(x, W / 2, 110, 34); x.fillRect(W / 2 - 64, 20, 128, 8); }, { sway: .5 })]);
  L.push(['body', () => sprite(240, 70, .42, (x, W, H) => { x.fillStyle = '#d8cfb8'; x.beginPath(); x.ellipse(W / 2, H - 22, W / 2 - 10, 22, 0, Math.PI, 0); x.lineTo(W - 10, H - 4); x.lineTo(10, H - 4); x.fill(); x.strokeStyle = 'rgba(90,80,60,.5)'; x.lineWidth = 2; for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(40 + i * 45, H - 40); x.quadraticCurveTo(60 + i * 45, H - 20, 50 + i * 45, H - 6); x.stroke(); } x.fillStyle = '#2b211a'; x.fillRect(W - 26, H - 16, 16, 12); x.fillRect(W - 46, H - 14, 14, 10); }, { shadow: .5 })]);
  L.push(['forge', () => sprite(300, 280, 2.2, (x, W, H) => { stoneFill(x, 20, 80, W - 40, H - 80, r, '#7a6a5a', false); x.fillStyle = '#1a1210'; rr(x, 60, 120, W - 120, 70, 12); x.fill(); const g = x.createRadialGradient(W / 2, 175, 4, W / 2, 175, 70); g.addColorStop(0, '#fff0a0'); g.addColorStop(.3, '#ff9020'); g.addColorStop(1, 'rgba(200,40,0,0)'); x.fillStyle = g; x.fillRect(60, 120, W - 120, 70); plank(x, W / 2 - 40, 0, 80, 90, '#5a5048'); }, { shadow: .4 })]);
  L.push(['anvil', () => sprite(160, 110, .85, (x, W, H) => { plank(x, 50, 50, 60, H - 50, '#5a3a22'); x.fillStyle = '#3e4248'; x.beginPath(); x.moveTo(10, 14); x.lineTo(130, 14); x.quadraticCurveTo(156, 16, 154, 30); x.lineTo(110, 36); x.lineTo(110, 52); x.lineTo(50, 52); x.lineTo(50, 36); x.lineTo(20, 32); x.closePath(); x.fill(); x.fillStyle = 'rgba(255,255,255,.2)'; x.fillRect(20, 14, 100, 4); }, { shadow: .5 })]);
  L.push(['bench', () => sprite(260, 100, .75, (x, W, H) => { plank(x, 6, 20, W - 12, 18, wood); plank(x, 24, 38, 12, H - 38, dwood); plank(x, W - 36, 38, 12, H - 38, dwood); }, { shadow: .5 })]);
  L.push(['tent', () => sprite(420, 300, 3, (x, W, H) => { x.fillStyle = '#c8b890'; x.beginPath(); x.moveTo(10, H); x.lineTo(W / 2, 10); x.lineTo(W - 10, H); x.fill(); x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.moveTo(W / 2, 10); x.lineTo(W - 10, H); x.lineTo(W / 2 + 20, H); x.fill(); x.fillStyle = '#2a2018'; x.beginPath(); x.moveTo(W / 2 - 40, H); x.lineTo(W / 2, 130); x.lineTo(W / 2 + 40, H); x.fill(); x.fillStyle = '#9a2020'; x.fillRect(W / 2 - 3, 0, 6, 40); x.fillRect(W / 2, 4, 40, 22); }, { shadow: .3 })]);
  L.push(['stake', () => sprite(300, 200, 1.9, (x, W, H) => { for (let i = 0; i < 7; i++) { const px = 20 + i * 40; x.fillStyle = rgb(shade(hx('#6a4a2a'), (r() - .5) * .3)); x.beginPath(); x.moveTo(px, H); x.lineTo(px, 40 + r() * 30); x.lineTo(px + 15, 10 + r() * 20); x.lineTo(px + 30, 40 + r() * 30); x.lineTo(px + 30, H); x.fill(); } x.fillStyle = '#3a2a1a'; x.fillRect(10, 110, W - 20, 10); }, { shadow: .3 })]);
  // мебель дома и тюрьмы
  L.push(['bed', () => sprite(320, 140, .95, (x, W, H) => { plank(x, 10, 40, W - 20, H - 40, '#6a4a2a'); plank(x, 10, 0, 22, H, '#5a3a20'); plank(x, W - 32, 20, 22, H - 20, '#5a3a20'); x.fillStyle = '#d8d0b8'; rr(x, 34, 30, W - 68, 40, 14); x.fill(); x.fillStyle = '#8a4a3a'; rr(x, 90, 34, W - 124, 46, 10); x.fill(); x.fillStyle = 'rgba(0,0,0,.2)'; for (let i = 0; i < 5; i++) x.fillRect(100 + i * 36, 36, 3, 40); x.fillStyle = '#efe8d8'; rr(x, 38, 26, 54, 30, 12); x.fill(); }, { shadow: .3 })]);
  L.push(['hearth', () => sprite(300, 320, 2.3, (x, W, H) => { stoneFill(x, 10, 40, W - 20, H - 40, r, '#8a7a68', false); x.fillStyle = '#3a2a1a'; x.fillRect(0, 30, W, 22); x.fillStyle = '#120c08'; x.beginPath(); x.moveTo(60, H); x.lineTo(60, 160); x.quadraticCurveTo(W / 2, 110, W - 60, 160); x.lineTo(W - 60, H); x.fill(); const g = x.createRadialGradient(W / 2, H - 30, 4, W / 2, H - 30, 80); g.addColorStop(0, '#fff0a0'); g.addColorStop(.3, '#ff8a20'); g.addColorStop(1, 'rgba(180,40,0,0)'); x.fillStyle = g; x.fillRect(60, 160, W - 120, H - 160); x.fillStyle = '#2a2a2a'; x.beginPath(); x.ellipse(W / 2, H - 70, 46, 34, 0, 0, TAU); x.fill(); x.fillStyle = '#7a5a30'; x.beginPath(); x.ellipse(W / 2, H - 98, 40, 9, 0, 0, TAU); x.fill(); x.strokeStyle = '#2a2a2a'; x.lineWidth = 3; x.beginPath(); x.moveTo(W / 2, 170); x.lineTo(W / 2, H - 104); x.stroke(); }, {})]);
  L.push(['table', () => sprite(300, 160, 1.05, (x, W, H) => { plank(x, 10, 30, W - 20, 22, '#7a5232'); plank(x, 26, 52, 14, H - 52, '#5a3a20'); plank(x, W - 40, 52, 14, H - 52, '#5a3a20'); x.fillStyle = '#c8b090'; x.beginPath(); x.ellipse(W * .35, 26, 24, 8, 0, 0, TAU); x.fill(); x.fillStyle = '#d8c070'; x.fillRect(W * .6, 8, 14, 20); x.fillStyle = '#ffe080'; x.beginPath(); x.ellipse(W * .6 + 7, 4, 4, 8, 0, 0, TAU); x.fill(); plank(x, W - 110, 90, 70, 14, '#6a4428'); }, { shadow: .4 })]);
  L.push(['chest', () => sprite(200, 130, .7, (x, W, H) => { plank(x, 10, 40, W - 20, H - 40, '#6a4428'); x.fillStyle = '#7a5232'; rr(x, 10, 6, W - 20, 44, 18); x.fill(); x.fillStyle = '#3a3a3a'; for (const px of [30, W - 40]) x.fillRect(px, 6, 10, H - 6); x.fillStyle = '#c9a040'; x.fillRect(W / 2 - 10, 40, 20, 18); }, { shadow: .4 })]);
  L.push(['shelf', () => sprite(220, 300, 2, (x, W, H) => { plank(x, 10, 0, 12, H, '#5a3a20'); plank(x, W - 22, 0, 12, H, '#5a3a20'); for (let k = 0; k < 4; k++) { plank(x, 10, 60 + k * 66, W - 20, 10, '#7a5232'); for (let i = 0; i < 5; i++) { x.fillStyle = ['#8a5a30', '#c8b090', '#5a7a4a', '#a04a3a', '#d8d0b8'][r() * 5 | 0]; const bw = 16 + r() * 14, bh = 20 + r() * 26; rr(x, 26 + i * 36, 60 + k * 66 - bh, bw, bh, 5); x.fill(); } } }, { shadow: .3 })]);
  L.push(['bars', () => sprite(500, 330, 2.7, (x, W, H) => { x.fillStyle = '#2a2826'; x.fillRect(0, 0, W, 16); x.fillRect(0, H - 14, W, 14); for (let i = 0; i < 14; i++) { const px = 10 + i * (W - 20) / 13; const g = x.createLinearGradient(px - 5, 0, px + 5, 0); g.addColorStop(0, '#5a5a5e'); g.addColorStop(.5, '#9a9aa0'); g.addColorStop(1, '#3a3a3e'); x.fillStyle = g; x.fillRect(px - 5, 0, 10, H); } x.fillRect(0, H * .45, W, 10); }, {})]);
  L.push(['straw', () => sprite(280, 60, .3, (x, W, H) => { for (let i = 0; i < 300; i++) { x.strokeStyle = rgb(shade(hx('#c8a850'), (r() - .5) * .6)); x.lineWidth = 1.6; const px = 10 + r() * (W - 20), py = 10 + r() * (H - 12); x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - .5) * 30, py + (r() - .5) * 8); x.stroke(); } }, {})]);
  L.push(['bucket', () => sprite(90, 90, .5, (x, W, H) => { x.fillStyle = '#6a5a4a'; x.beginPath(); x.moveTo(14, 20); x.lineTo(W - 14, 20); x.lineTo(W - 22, H - 4); x.lineTo(22, H - 4); x.fill(); x.fillStyle = '#3a3a3a'; x.fillRect(14, 34, W - 28, 5); x.fillRect(18, H - 22, W - 36, 5); x.strokeStyle = '#3a3a3a'; x.lineWidth = 3; x.beginPath(); x.arc(W / 2, 22, 30, Math.PI, 0); x.stroke(); }, { shadow: .5 })]);
  L.push(['torch', () => sprite(60, 160, .9, (x, W, H) => { x.fillStyle = '#3a2a1a'; x.fillRect(W / 2 - 4, 40, 8, H - 40); x.fillStyle = '#2a2a2a'; x.fillRect(W / 2 - 12, 40, 24, 10); const g = x.createRadialGradient(W / 2, 26, 2, W / 2, 26, 26); g.addColorStop(0, '#fff8c0'); g.addColorStop(.4, '#ffa030'); g.addColorStop(1, 'rgba(255,80,0,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(W / 2 - 14, 42); x.quadraticCurveTo(W / 2 - 18, 10, W / 2, 0); x.quadraticCurveTo(W / 2 + 18, 14, W / 2 + 14, 42); x.fill(); }, {})]);
  // дом и деревня: горшки, свеча, миска, пучки трав, статуя, клумба, капуста, поленница, подсолнухи
  for (let i = 0; i < 2; i++) L.push(['pot', () => sprite(110, 100, .32, (x, W, H) => { const g = x.createLinearGradient(10, 0, W - 10, 0); g.addColorStop(0, i ? '#8a5a3a' : '#3a3a3a'); g.addColorStop(.4, i ? '#c88a5a' : '#6a6a6a'); g.addColorStop(1, i ? '#5a3420' : '#222'); x.fillStyle = g; x.beginPath(); x.moveTo(16, 24); x.quadraticCurveTo(0, H * .7, 26, H - 4); x.lineTo(W - 26, H - 4); x.quadraticCurveTo(W, H * .7, W - 16, 24); x.closePath(); x.fill(); x.fillStyle = 'rgba(0,0,0,.5)'; x.beginPath(); x.ellipse(W / 2, 24, W / 2 - 16, 8, 0, 0, TAU); x.fill(); }, {})]);
  L.push(['candle', () => sprite(60, 110, .22, (x, W, H) => { x.fillStyle = '#c9a040'; x.beginPath(); x.ellipse(W / 2, H - 8, 24, 7, 0, 0, TAU); x.fill(); x.fillStyle = '#efe6c8'; x.fillRect(W / 2 - 8, 40, 16, H - 50); x.fillStyle = '#ffd860'; x.beginPath(); x.ellipse(W / 2, 28, 6, 13, 0, 0, TAU); x.fill(); x.fillStyle = '#fff8d0'; x.beginPath(); x.ellipse(W / 2, 32, 3, 6, 0, 0, TAU); x.fill(); }, {})]);
  L.push(['bowl', () => sprite(120, 60, .12, (x, W, H) => { x.fillStyle = '#7a5232'; x.beginPath(); x.moveTo(6, 16); x.quadraticCurveTo(W / 2, H + 14, W - 6, 16); x.fill(); x.fillStyle = '#c8a050'; x.beginPath(); x.ellipse(W / 2, 16, W / 2 - 8, 9, 0, 0, TAU); x.fill(); x.strokeStyle = '#d8c8a0'; x.lineWidth = 5; x.beginPath(); x.moveTo(W * .6, 14); x.lineTo(W * .9, 0); x.stroke(); }, {})]);
  for (let i = 0; i < 2; i++) L.push(['herbs', () => sprite(120, 160, .55, (x, W, H) => { x.strokeStyle = '#5a3a20'; x.lineWidth = 4; x.beginPath(); x.moveTo(W / 2, 0); x.lineTo(W / 2, 24); x.stroke(); for (let k = 0; k < 26; k++) { const a = (r() - .5) * 1.1, l = 60 + r() * 70; x.strokeStyle = rgb(shade(hx(i ? '#8a9a4a' : '#6a8a3a'), (r() - .5) * .4)); x.lineWidth = 3; x.beginPath(); x.moveTo(W / 2, 24); x.lineTo(W / 2 + Math.sin(a) * l, 24 + Math.cos(a) * l); x.stroke(); if (i && r() < .4) { x.fillStyle = '#b07ad0'; x.beginPath(); x.arc(W / 2 + Math.sin(a) * l, 24 + Math.cos(a) * l, 4, 0, TAU); x.fill(); } } x.fillStyle = '#c8a060'; x.fillRect(W / 2 - 8, 20, 16, 10); }, {})]);
  L.push(['statue', () => sprite(260, 420, 3.1, (x, W, H) => {
    // каменный рыцарь со щитом и поднятым мечом на постаменте
    const st = '#a8a49a', dk = '#6e6a62';
    x.fillStyle = '#8a857a'; x.fillRect(30, H - 120, W - 60, 120); x.fillStyle = '#9a958a'; x.fillRect(20, H - 130, W - 40, 16); x.fillRect(20, H - 14, W - 40, 14);
    x.fillStyle = '#5a564e'; x.font = 'bold 22px serif'; x.textAlign = 'center'; x.fillText('✦ ✦ ✦', W / 2, H - 60);
    x.save(); x.translate(W / 2, H - 130); x.scale(105, 105); drawMan(x, { skin: st, hair: st, top: st, pants: dk, helm: 1, armor: 1, cloak: dk, wpn: 1, shield: 1, H: 1.84 }, 0, 1, { ph: 0, spd: 0, atk: .25 }, 220); x.restore();
    { const keep = cv(W, H); keep.getContext('2d').drawImage(x.canvas, 0, 0); x.globalCompositeOperation = 'saturation'; x.fillStyle = 'hsl(0,0%,50%)'; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'destination-in'; x.drawImage(keep, 0, 0); x.globalCompositeOperation = 'source-over'; }
    const g = x.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(255,255,255,.12)'); g.addColorStop(.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.25)'); x.fillStyle = g; x.globalCompositeOperation = 'source-atop'; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'source-over';
    x.fillStyle = 'rgba(90,120,60,.5)'; for (let k = 0; k < 30; k++) x.fillRect(30 + r() * (W - 60), H - 120 + r() * 110, 3 + r() * 6, 2 + r() * 4);
  }, { shadow: .5 })]);
  for (let i = 0; i < 3; i++) L.push(['flowerbed', () => sprite(260, 90, .5, (x, W, H) => { x.fillStyle = '#5a4030'; x.beginPath(); x.ellipse(W / 2, H - 16, W / 2 - 6, 16, 0, 0, TAU); x.fill(); x.fillStyle = '#8a8478'; for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI; x.beginPath(); x.ellipse(W / 2 - Math.cos(a) * (W / 2 - 10), H - 12 + Math.sin(a) * 6, 12, 7, 0, 0, TAU); x.fill(); }
    for (let k = 0; k < 60; k++) { const px = 22 + r() * (W - 44), py = H - 22 - r() * 46; x.strokeStyle = '#4a7a2a'; x.lineWidth = 2; x.beginPath(); x.moveTo(px, H - 16); x.lineTo(px, py); x.stroke(); x.fillStyle = [['#e84a5a', '#ffd84a', '#f4f1ff'], ['#b48cff', '#ff8fb0', '#ffffff'], ['#ff9a30', '#ffd84a', '#e84a5a']][i][k % 3]; x.beginPath(); x.arc(px, py, 4 + r() * 3, 0, TAU); x.fill(); } }, {})]);
  L.push(['cabbage', () => sprite(90, 70, .32, (x, W, H) => { for (let k = 0; k < 7; k++) { x.fillStyle = rgb(shade(hx('#7aa04a'), (r() - .5) * .4)); x.beginPath(); x.ellipse(W / 2 + (r() - .5) * 40, H - 26 + (r() - .5) * 14, 22, 18, r(), 0, TAU); x.fill(); } x.fillStyle = '#b8d880'; x.beginPath(); x.arc(W / 2, H - 30, 14, 0, TAU); x.fill(); }, {})]);
  L.push(['sunflower', () => sprite(90, 300, 1.9, (x, W, H) => { x.strokeStyle = '#4a7a2a'; x.lineWidth = 6; x.beginPath(); x.moveTo(W / 2, H); x.quadraticCurveTo(W / 2 + 10, H / 2, W / 2, 50); x.stroke(); x.fillStyle = '#5a8a32'; for (const y of [H * .6, H * .4]) { x.beginPath(); x.ellipse(W / 2 + 18, y, 20, 9, -.5, 0, TAU); x.fill(); x.beginPath(); x.ellipse(W / 2 - 18, y + 20, 20, 9, .5, 0, TAU); x.fill(); } for (let k = 0; k < 16; k++) { const a = k / 16 * TAU; x.fillStyle = '#ffc828'; x.beginPath(); x.ellipse(W / 2 + Math.cos(a) * 26, 46 + Math.sin(a) * 26, 13, 6, a, 0, TAU); x.fill(); } x.fillStyle = '#5a3a1a'; x.beginPath(); x.arc(W / 2, 46, 20, 0, TAU); x.fill(); }, {})]);
  L.push(['woodpile', () => sprite(300, 170, 1.15, (x, W, H) => { plank(x, 10, 10, 12, H - 10, dwood); plank(x, W - 22, 10, 12, H - 10, dwood); x.fillStyle = '#3a2a1a'; x.fillRect(4, 4, W - 8, 10); for (let row = 0; row < 5; row++) for (let k = 0; k < 9; k++) { const cx = 38 + k * 28 + (row % 2) * 12, cy = H - 18 - row * 28; if (cx > W - 30) continue; x.fillStyle = '#8a6a44'; x.beginPath(); x.arc(cx, cy, 13, 0, TAU); x.fill(); x.fillStyle = '#d8b880'; x.beginPath(); x.arc(cx, cy, 9, 0, TAU); x.fill(); x.strokeStyle = 'rgba(120,80,40,.6)'; x.lineWidth = 1; x.beginPath(); x.arc(cx, cy, 5, 0, TAU); x.stroke(); } }, { shadow: .45 })]);
  L.push(['smoke', () => sprite(160, 300, 3.5, (x, W, H) => { for (let k = 0; k < 9; k++) { const t = k / 8; const g = x.createRadialGradient(W / 2 + Math.sin(k) * 20 * t, H - 30 - t * (H - 70), 2, W / 2 + Math.sin(k) * 20 * t, H - 30 - t * (H - 70), 22 + t * 40); g.addColorStop(0, `rgba(220,220,215,${(.4 * (1 - t * .7)).toFixed(2)})`); g.addColorStop(1, 'rgba(220,220,215,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H); } }, {})]);
  return L;
}
const SPR_GEN = () => {
  const r = rng(7781), L = [];
  for (let i = 0; i < 3; i++) L.push(['pine', () => pineSpr(r, i === 1)]);
  for (let i = 0; i < 2; i++) L.push(['birch', () => decidSpr(r, 1)]);
  for (let i = 0; i < 3; i++) L.push(['oak', () => decidSpr(r, 0)]);
  L.push(['fern', () => fernSpr(r)], ['fern', () => fernSpr(r)], ['grass', () => grassSpr(r, '#5a8a36', false)], ['grass', () => grassSpr(r, '#6f9a3a', false)], ['tgrass', () => grassSpr(r, '#7a9a3a', true)], ['flow', () => grassSpr(r, '#5f8f3a', false, ['#f4f1ff', '#b48cff', '#ffd84a', '#ff8fb0'])], ['bush', () => bushSpr(r, '#3f6b2c', null)], ['bush', () => bushSpr(r, '#4a7432', '#b01e2a')], ['mush', () => mushSpr(r, true)], ['rock', () => rockSpr(r, '#7a7d78', '#5d8a30')], ['rock', () => rockSpr(r, '#6c6a62', '#4f7a2a')], ['log', () => logSpr(r)]);
  return L.concat(propSprites(rng(991)));
};

/* ================= карты земли ================= */
function cobble(x, X0, Y0, W, H, r, base, ppm) {
  // булыжник: тёмные швы, камни разного тона с бликом сверху-слева и тенью снизу-справа
  const b = hx(base); x.fillStyle = rgb(shade(b, -.5)); x.fillRect(X0, Y0, W, H);
  const cs = .4 * ppm;
  x.save(); x.beginPath(); x.rect(X0, Y0, W, H); x.clip();
  for (let y = Y0; y < Y0 + H + cs; y += cs * .78) for (let xx = X0 + ((Math.round((y - Y0) / (cs * .78))) % 2) * cs * .5; xx < X0 + W + cs; xx += cs * (.85 + r() * .3)) {
    const k = (r() - .5) * .32, cx = xx + (r() - .5) * cs * .12, cy = y + (r() - .5) * cs * .12, rx = cs * (.4 + r() * .06), ry = cs * (.32 + r() * .05), rot = (r() - .5) * .6;
    x.fillStyle = rgb(shade(b, k - .22)); x.beginPath(); x.ellipse(cx + cs * .05, cy + cs * .05, rx, ry, rot, 0, TAU); x.fill();
    x.fillStyle = rgb(shade(b, k)); x.beginPath(); x.ellipse(cx, cy, rx * .92, ry * .9, rot, 0, TAU); x.fill();
    x.fillStyle = rgb(shade(b, k + .2), .6); x.beginPath(); x.ellipse(cx - rx * .25, cy - ry * .3, rx * .45, ry * .3, rot, 0, TAU); x.fill();
  }
  x.restore();
}
function grassGround(x, W, H, r, base, n) { x.fillStyle = base; x.fillRect(0, 0, W, H); noiseSpots(x, W, H, r, n, ['#4e6e30', '#6a8a3c', '#5a6a34', '#7a7a44', '#456428'], 4, 30, .5); for (let i = 0; i < n * 3; i++) { x.strokeStyle = rgb(shade(hx('#5a7a36'), (r() - .5) * .7), .7); x.lineWidth = 1; const px = r() * W, py = r() * H; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - .5) * 3, py - 3 - r() * 4); x.stroke(); } }
function mudSpots(x, W, H, r, n, wet) { for (let i = 0; i < n; i++) { const px = r() * W, py = r() * H, rr2 = 6 + r() * 26; const g = x.createRadialGradient(px, py, 0, px, py, rr2); g.addColorStop(0, wet && r() < .4 ? 'rgba(70,80,90,.85)' : 'rgba(90,70,48,.8)'); g.addColorStop(1, 'rgba(90,70,48,0)'); x.fillStyle = g; x.beginPath(); x.ellipse(px, py, rr2, rr2 * .7, r() * 3, 0, TAU); x.fill(); } }

/* ================= сцены: город, дом, лес войны, тюрьма ================= */
// деревня ~64×60 м за частоколом, замок наместника на холме за северными воротами
// улицы (ходить можно везде, где нет домов; улицы нужны для карты земли и для путей горожан)
const STREETS = [[-2.6, -31, 2.6, 34], [-9, -6, 9, 10], [-29, 0, -9, 4], [9, 0, 29, 4], [-24, -17, 24, -13]];
const SQUARE = 1; // индекс площади в STREETS (мостовая светлее)
// дома: [x0,z0,x1,z1, h, стиль, крыша, конёк, двери {сторона: индекс пролёта}, имя]
const HOUSES = [
  [-17, 5, -10, 11, 6.2, 'ochre', 'tile', 'z', { E: [1, 3] }, 'shop'],
  [-17, -7, -10, -1, 6.2, 'plank', 'moss', 'z', { E: [3, 1] }, 'alch'],
  [10, 5, 18, 12, 6.8, 'timber', 'shingle', 'z', { W: [1, 3, 1] }, 'tavern'],
  [10, -7, 17, -1, 6, 'stone', 'slate', 'z', { W: [3, 1] }, 'smith'],
  [-14, -26, -5, -20, 5.6, 'timber', 'thatch', 'x', { N: [1, 2, 1], S: [0, 1, 0], E: [1, 0], W: [0, 1] }, 'home'],
  [-23, -26, -17, -20, 5.6, 'white', 'thatch', 'x', { N: [1, 2] }],
  [5, -26, 12, -20, 5.8, 'ochre', 'tile', 'x', { N: [1, 2, 1] }],
  [15, -26, 21, -20, 5.6, 'white', 'tile', 'x', { N: [2, 1] }],
  [-12, 13, -5, 19, 6, 'white', 'thatch', 'z', { E: [2, 1] }],
  [5, 13, 12, 19, 6, 'timber', 'tile', 'z', { W: [1, 2] }],
  [-29, 5, -22, 11, 5.6, 'stone', 'moss', 'z', { E: [1, 2] }],
  [-29, -9, -22, -3, 5.6, 'timber', 'tile', 'z', { E: [2, 1] }],
  [22, 5, 29, 11, 5.6, 'white', 'shingle', 'z', { W: [2, 1] }],
  [22, -9, 29, -3, 5.6, 'ochre', 'thatch', 'z', { W: [1, 2] }],
  [15, 14, 27, 22, 7, 'stone', 'slate', 'z', { W: [1, 2, 1] }, 'barracks']
];
const PLACES = { shop: 'Лавка тётки Мавры', tavern: 'Таверна «Хромой кабан»', alch: 'Алхимик «Склянка»', smith: 'Кузня Горнила', home: 'Твой дом', barracks: 'Казарма легиона', castle: 'Замок наместника', tower: 'Башня мага' };
const SIGNS = { shop: 'bread', tavern: 'mug', alch: 'potion', smith: 'anvil', tower: 'star' };
const oct = (cx, cz, r, n) => { const p = []; for (let i = 0; i < n; i++) { const a = i / n * TAU + Math.PI / n; p.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } return p; };
function polyBox(o) { const xs = o.sides.map(p => p[0]), zs = o.sides.map(p => p[1]); o.x0 = Math.min(...xs); o.x1 = Math.max(...xs); o.z0 = Math.min(...zs); o.z1 = Math.max(...zs); return o; }
// огороды и цветники — на карте земли и рядами вещей
const GARDENS = [[-23, -31, -15, -27], [-5, -30, -1, -27.5], [13, -31, 22, -27.5], [-29, 13, -22, 18], [21, 24, 28, 29]];

// где дверь на фасаде: пролётов столько же, сколько рисует bldPrep (по 3 м), вид пролёта — из массива
function doorAlong(h, sd) { const [x0, z0, x1, z1] = h, arr = h[8][sd], len = sd === 'N' || sd === 'S' ? x1 - x0 : z1 - z0, nb = Math.max(1, Math.round(len / 3));
  for (let j = 0; j < nb; j++) { const k = arr[j] !== undefined ? arr[j] : arr[arr.length - 1]; if (k === 2 || k === 3) return (j + .5) / nb; } return -1; }
function townBuild(day, ctx) {
  const SC = { kind: 'town', bld: [], props: [], doors: [], solids: [], units: [], fog: { d: 44, near: 36, band: 6, far: 70 } };
  const r = rng(5150 + day);
  for (const h of HOUSES) {
    const [x0, z0, x1, z1, hh, sty, rk, ridge, bays, name] = h;
    const b = { x0, z0, x1, z1, h: hh, sty, rk, ridge, roof: 'gable', bays: {}, name, var: (x0 * 7 + z0) & 3, lit: true, rh: 2.6 + (x1 - x0 + z1 - z0) * .06 };
    for (const sd of ['N', 'S', 'E', 'W']) b.bays[sd] = bays[sd] ? bays[sd] : null;
    if (day >= 2 && !name && ((x0 * 13 + z0 * 7) & 3) === 0) b.boarded = 1;
    if (day >= 4 && !name && ((x0 * 5 + z0 * 3) & 1)) b.boarded = 1;
    SC.bld.push(b);
    for (const sd in bays) { const along = doorAlong(h, sd); if (along < 0) continue; let px, pz, nx = 0, nz = 0;
      if (sd === 'N') { px = lerp(x1, x0, along); pz = z1; nz = 1; } else if (sd === 'S') { px = lerp(x0, x1, along); pz = z0; nz = -1; } else if (sd === 'E') { px = x1; pz = lerp(z0, z1, along); nx = 1; } else { px = x0; pz = lerp(z1, z0, along); nx = -1; }
      SC.doors.push({ x: px + nx * .9, z: pz + nz * .9, name: name || 'house', b, nx, nz }); }
  }
  // дом героя: труба с дымом, крылечко с навесом, ящики с цветами
  const home = SC.bld.find(b => b.name === 'home');
  home.parts = unitOf([BX(-8.4, -23.6, -7.4, -22.6, 5.6, 9.6, 'chimney'), BX(-8.55, -23.75, -7.25, -22.45, 9.6, 9.8, 'stone'), BX(-10.9, -20, -8.1, -19, 2.55, 2.7, 'roofwood'), BX(-10.85, -19.1, -10.75, -19, 0, 2.55, 'dwood'), BX(-8.25, -19.1, -8.15, -19, 0, 2.55, 'dwood'), BX(-13.1, -20.05, -11.9, -19.75, .95, 1.2, 'dwood'), BX(-7.1, -20.05, -5.9, -19.75, .95, 1.2, 'dwood')]);
  // башня мага, замок, частокол
  SC.bld.push(polyBox({ sides: oct(-20, 22, 3.8, 8), h: 12, sty: 'stone', rk: 'slate', roof: 'cone', rh: 6.5, name: 'tower', lit: true, glowC: [150, 200, 255] }));
  SC.doors.push({ x: -20, z: 17.4, name: 'tower', nx: 0, nz: -1 });
  SC.bld.push({ x0: -8, z0: 41, x1: 8, z1: 53, h: 15, sty: 'castle', roof: 'none', bays: { S: [0, 1, 1, 0, 1] }, name: 'castle', lit: true });
  for (const [cx, cz] of [[-9.5, 40], [9.5, 40], [-9.5, 54], [9.5, 54]]) SC.bld.push(polyBox({ sides: oct(cx, cz, 3, 8), h: 19, sty: 'castle', rk: 'slate', roof: 'cone', rh: 5.5, lit: true }));
  const AW = { S: [0], N: [0], E: [0], W: [0] };
  SC.bld.push({ x0: -20, z0: 35.5, x1: -3, z1: 37.5, h: 7, sty: 'castle', roof: 'none', bays: AW }, { x0: 3, z0: 35.5, x1: 20, z1: 37.5, h: 7, sty: 'castle', roof: 'none', bays: AW }, { x0: -3, z0: 35, x1: 3, z1: 38, h: 9, sty: 'castle', roof: 'none', bays: { S: [2, 2], N: [0], E: [0], W: [0] }, name: 'castle' });
  SC.doors.push({ x: 0, z: 34, name: 'castle', nx: 0, nz: -1 });
  const PAL = [[-33, -32, -3, -31.4], [3, -32, 33, -31.4], [-33, -31.4, -32.4, 31], [32.4, -31.4, 33, 31], [-33, 31, -3, 31.6], [3, 31, 33, 31.6]];
  for (const w of PAL) SC.bld.push({ x0: w[0], z0: w[1], x1: w[2], z1: w[3], h: 3.4, sty: 'plank', roof: 'none', bays: AW });
  for (const [cx, cz] of [[-4.2, -31.7], [4.2, -31.7], [-4.2, 31.3], [4.2, 31.3]]) SC.bld.push({ x0: cx - 1.1, z0: cz - 1.1, x1: cx + 1.1, z1: cz + 1.1, h: 6, sty: 'plank', rk: 'shingle', ridge: 'x', roof: 'gable', rh: 1.6, bays: AW });
  for (const b of SC.bld) bldPrep(b);
  SC.ground = townGround();
  // вещи
  const P = (k, x, z, s, extra) => { const o = Object.assign({ k, x, z, s: s || 1, v: r() * 1000 | 0, ph: r() * TAU, fl: r() < .5 }, extra || {}); SC.props.push(o); return o; };
  const solid = (x, z, rad) => SC.solids.push([x, z, rad]);
  const U = (boxes) => { const u = unitOf(boxes); SC.units.push(u); return u; };
  // площадь: статуя основателя с клумбами, колодец, доска объявлений, скамейки
  P('statue', -4.5, 6.2, 1); solid(-4.5, 6.2, 1.3); for (const [dx, dz, v] of [[-1.6, -1.2, 0], [1.6, -1.2, 1], [0, -1.9, 2]]) P('flowerbed', -4.5 + dx, 6.2 + dz, 1, { v });
  P('well', 5, -3, 1); solid(5, -3, 1.3);
  P(day >= 2 ? 'decree' : 'board', 6.5, 8.6, 1); solid(6.5, 8.6, .6);
  P('bench', -7.4, 9.2, 1); P('bench', 7.4, -7.4, 1);
  // вывески у дверей мастерских
  for (const d of SC.doors) if (SIGNS[d.name]) { const tx = -d.nz, tz = d.nx; P('sign_' + SIGNS[d.name], d.x - d.nx * .7 + tx * 1.4, d.z - d.nz * .7 + tz * 1.4, 1, { y: 2.3, fl: false, rad: 1 }); }
  P('forge', 8.2, -5.6, 1, { glow: [[0, .6, 1.8, [255, 140, 40], .7, 1]] }); solid(8.2, -5.6, 1.1); P('anvil', 7.2, -4.2, 1); solid(7.2, -4.2, .6);
  P('woodpile', 18.6, -4, 1); P('barrel', 9.2, 11.6, 1); P('barrel', 9.4, 12.6, .95); P('crate', -9.4, 11.6, 1); P('barrel', -9.6, 10.6, 1);
  if (day === 1) { P('stall', -5.5, -3.6, 1, { v: 0 }); P('stall', 3.6, 8.2, 1, { v: 1 }); P('stall', 3.4, -4.9, 1, { v: 2 }); solid(-5.5, -3.6, 1.4); solid(3.6, 8.2, 1.4); solid(3.4, -4.9, 1.4); }
  else if (day === 2) { P('stall', 3.6, 8.2, 1, { v: 1 }); solid(3.6, 8.2, 1.4); P('cage', -5.8, -3.4, 1); solid(-5.8, -3.4, 1.6); }
  if (day >= 3) { for (const [x, z] of [[-3.4, 32.5], [3.4, 32.5], [-3.4, -2.5], [13.4, 13.2], [-3.4, -30]]) P('banner', x, z, 1); }
  // дом героя снаружи: поленница, лавочка, цветы под окнами, подсолнухи, огород за забором
  P('woodpile', -4.1, -23, 1); P('bench', -12.2, -18.9, .9); for (const x of [-12.5, -6.5]) P('flowerbed', x, -19.3, .8, { v: x < -10 ? 0 : 2 });
  P('smoke', -7.9, -23.1, 1.1, { y: 9.8, lift: 3 }); P('barrel', -14.5, -19.5, .9);
  // фонари вдоль дорог
  const lamp = (x, z) => P('lamp', x, z, 1, { glow: [[0, 2.95, 2.4, [255, 200, 110], .75, 0, 1]] });
  for (const z of [-26, -10, 14, 26]) { lamp(3.4, z); lamp(-3.4, z + 4); } lamp(-9.4, -6.4); lamp(9.4, 10.4); lamp(-24, 4.8); lamp(24, -.8); lamp(-18, -12.4); lamp(14, -17.8);
  // огороды: грядки капусты за заборами, пугало-подсолнухи
  for (const [gx0, gz0, gx1, gz1] of GARDENS) {
    for (let x = gx0 + .7; x < gx1 - .4; x += .9) for (let z = gz0 + .6; z < gz1 - .3; z += 1.1) if (r() < .85) P('cabbage', x + (r() - .5) * .2, z, .9 + r() * .3);
    P('sunflower', gx1 - .5, gz1 - .4, 1); if (gx1 - gx0 > 6) P('sunflower', gx0 + .5, gz1 - .4, .9);
    const f = 'picket', y1 = 1.05, t = .06;
    U([BX(gx0, gz1, gx1, gz1 + t, 0, y1, f, { top: 'none' }), BX(gx0 - t, gz0, gx0, gz1, 0, y1, f, { top: 'none' }), BX(gx1, gz0, gx1 + t, gz1 - 1.2, 0, y1, f, { top: 'none' })]);
  }
  // телеги, сено, бочки — у ворот и у таверны
  P('cart', 6.5, -28.5, 1); solid(6.5, -28.5, 1.2); P('hay', 8.8, -29.2, 1); P('hay', -7.5, -29.4, 1); P('cart', 20.5, 12.8, 1); solid(20.5, 12.8, 1.2);
  // деревья: в деревне и плотный лес за частоколом
  for (const [x, z, k] of [[7.8, 10.4, 'oak'], [-20, 8, 'oak'], [23.5, -12, 'oak'], [-26, -14, 'birch'], [26, -14, 'oak'], [-26, 20, 'oak'], [8.5, 22, 'birch'], [-8.5, 24, 'oak'], [-15, -11, 'birch'], [16, -9.6, 'birch'], [-28, -27, 'oak'], [28, -27, 'birch'], [-14, 27, 'birch'], [28, 18, 'oak']]) P(k, x, z, .9 + r() * .3);
  for (let i = 0; i < 150; i++) { const a = r() * TAU, rad = 36 + r() * 22, x = Math.cos(a) * rad * 1.05, z = Math.sin(a) * rad; if (z > 32 && Math.abs(x) < 24) continue; const q = r(); P(q < .5 ? 'pine' : q < .7 ? 'birch' : 'oak', x, z, .9 + r() * .5); }
  for (let i = 0; i < 320; i++) { // трава, цветы и кусты там, где нет мостовой
    const x = (r() - .5) * 64, z = -31 + r() * 62; if (onStreet(x, z, .6) || inBld(SC.bld, x, z, .5) || GARDENS.some(g => x > g[0] - .3 && x < g[1 + 1] + .3 && z > g[1] - .3 && z < g[3] + .3)) continue;
    const q = r(); P(q < .45 ? 'grass' : q < .6 ? 'tgrass' : q < .78 ? 'flow' : q < .9 ? 'bush' : q < .96 ? 'fern' : 'rock', x, z, .7 + r() * .6);
  }
  if (day >= 4) { P('body', -2, -16, 1); P('body', 7, 1.6, 1); P('body', -20, 2.6, 1); }
  SC.far = farTown;
  return SC;
}
function onStreet(x, z, m) { for (const s of STREETS) if (x > s[0] - m && x < s[2] + m && z > s[1] - m && z < s[3] + m) return true; return false; }
function inBld(B, x, z, m) { for (const b of B) if (x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m) return true; return false; }

let TOWN_G = null;
function townGround() {
  if (TOWN_G) return TOWN_G;
  const ppm = 12, X0 = -44, Z0 = -40, W = 88 * ppm, H = 100 * ppm, c = cv(W, H), x = c.getContext('2d'), r = rng(31);
  grassGround(x, W, H, r, '#5a7a36', 3800);
  mudSpots(x, W, H, r, 260, false);
  const R = (x0, z0, x1, z1) => [(x0 - X0) * ppm, (z0 - Z0) * ppm, (x1 - x0) * ppm, (z1 - z0) * ppm];
  // утоптанная земля вдоль улиц и тропинки к дверям
  x.fillStyle = 'rgba(112,94,66,.8)'; for (const s of STREETS) { const q = R(s[0] - 1, s[1] - 1, s[2] + 1, s[3] + 1); x.fillRect(...q); }
  x.fillRect(...R(-2.6, 34, 2.6, 40));
  for (const h of HOUSES) for (const sd in h[8]) { const [x0, z0, x1, z1] = h, along = doorAlong(h, sd); if (along < 0) continue;
    if (sd === 'N') { const px = lerp(x1, x0, along); x.fillRect(...R(px - .8, z1, px + .8, z1 + 5)); } else if (sd === 'S') { const px = lerp(x0, x1, along); x.fillRect(...R(px - .8, z0 - 5, px + .8, z0)); } else if (sd === 'E') { const pz = lerp(z0, z1, along); x.fillRect(...R(x1, pz - .8, x1 + 5, pz + .8)); } else { const pz = lerp(z1, z0, along); x.fillRect(...R(x0 - 5, pz - .8, x0, pz + .8)); } }
  STREETS.forEach((s, i) => { if (i === 4) return; const q = R(...s); cobble(x, q[0], q[1], q[2], q[3], r, i === SQUARE ? '#a09888' : '#8c857a', ppm); });
  // огороды: тёмные грядки
  for (const g of GARDENS) { const q = R(...g); x.fillStyle = '#4a3624'; x.fillRect(...q); for (let z = g[1] + .6; z < g[3] - .3; z += 1.1) { x.fillStyle = '#5e4630'; x.fillRect(q[0] + 4, (z - .3 - Z0) * ppm, q[2] - 8, .6 * ppm); } }
  mudSpots(x, W, H, r, 90, true);
  TOWN_G = { T: patOf(c, x), x0: X0, z0: Z0, ppm, far: 80 };
  return TOWN_G;
}
// дальние слои за стенами: горы, леса, дымы
let FAR_T = null;
function farInit() {
  FAR_T = [
    strip(41, 2048, 260, (x, W, H, r) => { ridge(x, W, H, r, '#8a9cb0', 190, H - 4, .2, 0); ridge(x, W, H, r, '#7d90a2', 110, H - 2, .12, 0); x.fillStyle = 'rgba(255,255,255,.5)'; }),
    strip(42, 2048, 200, (x, W, H, r) => { pineRow(x, W, H, r, '#5e786e', 50, 120, 240); }),
    strip(43, 2048, 220, (x, W, H, r) => { pineRow(x, W, H, r, '#3d564a', 80, 170, 170); })
  ];
}
function farTown(x, c) { farLayers(x, c, [.55, .5, .45], [0, 6, 16]); }
function farLayers(x, c, hs, lift) {
  if (!FAR_T) return;
  const sh = c.w / 1024;
  FAR_T.forEach((s, i) => { const par = [.8, .9, 1][i], hh = s.height * sh * hs[i], ww = s.width * sh, off = (((-(c.yaw * c.F * par) + c.w * .41 * i) % ww) + ww) % ww; for (let k = -1; k < 2; k++) x.drawImage(s, off + k * ww, c.hor - hh + lift[i] * sh, ww, hh); });
}

/* ---------- дом героя ---------- */
let HOME_G = null;
function homeBuild() {
  // дом героя изнутри: настоящая комната 8×6 м, мебель — объёмная (коробки с текстурами), свет от очага
  const SC = { kind: 'home', bld: [], props: [], doors: [], solids: [], units: [], glows: [], fog: { d: 30, near: 24, band: 4, far: 22 } };
  SC.bld.push({ x0: 0, z0: 0, x1: 8, z1: 6, h: 3.2, sty: 'white', roof: 'none', inward: true, bays: { S: [1, 2, 1], N: [0, 0, 1], E: [1, 0], W: [0, 0] }, lit: false });
  if (!HOME_G) {
    const ppm = 40, c = cv(8 * ppm, 6 * ppm), x = c.getContext('2d'), r = rng(5);
    for (let i = 0; i < c.height; i += 22) { x.fillStyle = rgb(shade(hx('#7a5634'), (r() - .5) * .3)); x.fillRect(0, i, c.width, 22); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, i, c.width, 2); for (let k = 0; k < 4; k++) x.fillRect(r() * c.width, i, 2, 22); }
    // ковёр под столом
    const R0 = [2.5 * ppm, 1.5 * ppm, 3 * ppm, 3 * ppm]; x.fillStyle = '#7a2a24'; rr(x, ...R0, 8); x.fill(); x.strokeStyle = '#d8a850'; x.lineWidth = 5; x.strokeRect(R0[0] + 8, R0[1] + 8, R0[2] - 16, R0[3] - 16); x.strokeStyle = '#2a4a6a'; x.lineWidth = 3; x.strokeRect(R0[0] + 18, R0[1] + 18, R0[2] - 36, R0[3] - 36);
    x.fillStyle = 'rgba(216,168,80,.35)'; x.beginPath(); x.ellipse(4 * ppm, 3 * ppm, ppm * .9, ppm * .8, 0, 0, TAU); x.fill();
    // зола и камни у очага
    x.fillStyle = '#6a625a'; x.fillRect(0, 1.7 * ppm, 1.5 * ppm, 2.6 * ppm); stoneFill(x, 0, 1.7 * ppm, 1.5 * ppm, 2.6 * ppm, r, '#7a7266', false);
    const cc = cv(8 * ppm, 6 * ppm), y = cc.getContext('2d'); y.fillStyle = '#5a4430'; y.fillRect(0, 0, cc.width, cc.height); for (let i = 0; i < cc.width; i += 18) { y.fillStyle = rgb(shade(hx('#6a4c34'), (r() - .5) * .3)); y.fillRect(i, 0, 18, cc.height); } y.fillStyle = '#2e2018'; for (let i = 30; i < cc.width; i += 70) y.fillRect(i, 0, 22, cc.height);
    HOME_G = { f: { T: patOf(c, x), x0: 0, z0: 0, ppm, far: 22, dark: .04, ratio: 1.045 }, c: { T: patOf(cc, y), x0: 0, z0: 0, ppm, far: 22, h: 3.2, fogD: 30, ratio: 1.045 } };
  }
  for (const b of SC.bld) bldPrep(b);
  SC.ground = HOME_G.f; SC.ceil = HOME_G.c;
  const P = (k, x, z, s, ex) => { const o = Object.assign({ k, x, z, s: s || 1, v: 0, ph: 0, fl: false }, ex || {}); SC.props.push(o); return o; };
  const U = (boxes, ex) => { const u = unitOf(boxes, ex); SC.units.push(u); return u; };
  // очаг у западной стены: топка, полка-каминная доска, труба до потолка
  U([BX(0, 1.9, 1.05, 4.1, 0, 1.3, 'stone', { f: { E: 'hearth' } }), BX(0, 1.8, 1.2, 4.2, 1.3, 1.42, 'dwood'), BX(0, 2.3, .8, 3.7, 1.42, 3.2, 'chimney')]);
  SC.hearth = { x: .55, z: 3 }; SC.solids.push([.55, 3, 1.05]);
  SC.glows.push({ x: 1.08, y: .35, z: 3, r: 1.9, c: [255, 150, 60], a: .85, fl: 1 }, { x: 1.1, y: .6, z: 3, r: .7, c: [255, 220, 140], a: .7, fl: 1 });
  P('pot', .9, 3.9, .8, { y: 1.42, lift: 2 }); P('pot', .9, 2.1, .7, { y: 1.42, lift: 2, v: 1 });
  // стол посередине и две табуретки
  const leg = (x, z) => BX(x - .05, z - .05, x + .05, z + .05, 0, .72, 'dwood');
  U([leg(3.2, 2.55), leg(4.8, 2.55), leg(3.2, 3.45), leg(4.8, 3.45), BX(3.05, 2.4, 4.95, 3.6, .72, .8, 'lwood')]);
  for (const z of [1.75, 4.25]) U([BX(3.62, z - .17, 3.68, z - .11, 0, .42, 'dwood'), BX(4.32, z - .17, 4.38, z - .11, 0, .42, 'dwood'), BX(3.62, z + .11, 3.68, z + .17, 0, .42, 'dwood'), BX(4.32, z + .11, 4.38, z + .17, 0, .42, 'dwood'), BX(3.58, z - .21, 4.42, z + .21, .42, .48, 'lwood')]);
  SC.table = { x: 4, z: 3 }; SC.solids.push([4, 3, 1.05]);
  P('candle', 4.5, 2.9, 1, { y: .8, lift: 2, glow: [[0, .18, .9, [255, 200, 110], .8, 1]] }); P('bowl', 3.6, 3.05, 1, { y: .8, lift: 2 });
  // кровать в северо-восточном углу: каркас, лоскутное одеяло, подушка, изголовье
  U([BX(6, 3.9, 7.9, 5.9, 0, .38, 'dwood'), BX(6.05, 3.95, 7.85, 5.55, .38, .58, 'quilt'), BX(6.25, 5.15, 7.65, 5.75, .5, .7, 'linen'), BX(6, 5.8, 7.9, 5.95, 0, 1.05, 'dwood'), BX(6, 3.85, 7.9, 3.95, 0, .55, 'dwood')]);
  SC.bed = { x: 6.95, z: 4.9 }; SC.solids.push([6.95, 4.9, 1.2]);
  // сундук у изголовья, полки на северной стене, бочка и мешки у двери
  U([BX(5.15, 5.3, 5.85, 5.9, 0, .5, 'chest', { top: 'wood' })]); SC.solids.push([5.5, 5.6, .45]);
  U([BX(1.5, 5.62, 3.1, 6, 0, 2.2, 'dwood', { f: { S: 'shelves' } })]); SC.solids.push([2.3, 5.8, .6]);
  P('barrel', 1.0, .6, .9); P('barrel', 7.3, .6, .85, { v: 1 }); P('crate', 7.3, 1.5, .8);
  P('herbs', 3.2, 5.9, 1, { y: 2.0, lift: 1 }); P('herbs', 5.0, 5.9, 1, { y: 2.0, lift: 1, v: 1 });
  SC.doors.push({ x: 4, z: .7, name: 'out', nx: 0, nz: 1 });
  SC.far = null;
  return SC;
}
/* ---------- тюрьма ---------- */
let JAIL_G = null;
function jailBuild() {
  const SC = { kind: 'jail', bld: [], props: [], doors: [], solids: [], fog: { d: 16, near: 12, band: 3, far: 18 } };
  SC.bld.push({ x0: 0, z0: 0, x1: 4.5, z1: 5, h: 3.4, sty: 'castle', roof: 'none', inward: true, bays: { N: [0, 1], S: [0, 2], E: [0, 0], W: [0, 0] }, lit: false });
  if (!JAIL_G) {
    const ppm = 40, c = cv(4.5 * ppm, 5 * ppm), x = c.getContext('2d'), r = rng(9); stoneFill(x, 0, 0, c.width, c.height, r, '#6a645a', true); mudSpots(x, c.width, c.height, r, 30, true);
    for (let i = 0; i < 500; i++) { x.strokeStyle = rgb(shade(hx('#b89a50'), (r() - .5) * .6), .8); x.lineWidth = 1.5; const px = 2.2 * ppm + r() * 2 * ppm, py = 3 * ppm + r() * 1.8 * ppm; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - .5) * 26, py + (r() - .5) * 8); x.stroke(); }
    const cc = cv(4.5 * ppm, 5 * ppm), y = cc.getContext('2d'); stoneFill(y, 0, 0, cc.width, cc.height, r, '#4a463e', true);
    JAIL_G = { f: { T: patOf(c, x), x0: 0, z0: 0, ppm, far: 18, dark: .15, ratio: 1.045 }, c: { T: patOf(cc, y), x0: 0, z0: 0, ppm, far: 18, h: 3.4, fogD: 14, ratio: 1.045 } };
  }
  for (const b of SC.bld) bldPrep(b);
  SC.ground = JAIL_G.f; SC.ceil = JAIL_G.c;
  const P = (k, x, z, s, ex) => { const o = Object.assign({ k, x, z, s: s || 1, v: 0, ph: 0, fl: false }, ex || {}); SC.props.push(o); return o; };
  P('bars', 2.25, .45, 1, { rad: 3 }); P('straw', 3.3, 4.2, 1.2); P('bucket', .6, .9, 1); P('torch', 2.25, -.6, 1, { y: 1.3, glow: [[0, .8, 1.4, [255, 160, 60], .8, 1]] });
  SC.solids.push([2.25, .3, 0]);
  return SC;
}
/* ---------- лес войны ---------- */
let WAR_G = null;
function warBuild() {
  const SC = { kind: 'war', bld: [], props: [], doors: [], solids: [], fog: { d: 34, near: 34, band: 6, far: 80 } };
  if (!WAR_G) {
    const ppm = 6, X0 = -70, Z0 = -40, W = 140 * ppm, H = 160 * ppm, c = cv(W, H), x = c.getContext('2d'), r = rng(77);
    grassGround(x, W, H, r, '#4e6a32', 2600);
    // вытоптанное поле боя посередине
    for (let i = 0; i < 700; i++) { const px = (70 + (r() - .5) * 46) * ppm, py = (40 + r() * 100) * ppm, rr2 = 8 + r() * 30; const g = x.createRadialGradient(px, py, 0, px, py, rr2); g.addColorStop(0, r() < .3 ? 'rgba(70,60,50,.8)' : 'rgba(104,84,58,.7)'); g.addColorStop(1, 'rgba(104,84,58,0)'); x.fillStyle = g; x.beginPath(); x.ellipse(px, py, rr2, rr2 * .7, r() * 3, 0, TAU); x.fill(); }
    mudSpots(x, W, H, r, 140, true);
    WAR_G = { T: patOf(c, x), x0: X0, z0: Z0, ppm, far: 90 };
  }
  SC.ground = WAR_G;
  const r = rng(404);
  const P = (k, x, z, s, ex) => { const o = Object.assign({ k, x, z, s: s || 1, v: r() * 1000 | 0, ph: r() * TAU, fl: r() < .5 }, ex || {}); SC.props.push(o); return o; };
  for (let i = 0; i < 520; i++) {
    const x = (r() - .5) * 130, z = -36 + r() * 150, edge = Math.abs(x) - (18 + 6 * Math.sin(z * .07)), deep = z > 70;
    if (edge < 0 && !deep) { if (r() < .35) P(r() < .6 ? 'grass' : r() < .5 ? 'tgrass' : 'rock', x, z, .7 + r() * .5); continue; }
    const q = r(); P(q < .45 ? 'pine' : q < .6 ? 'birch' : q < .78 ? 'oak' : q < .88 ? 'bush' : q < .95 ? 'fern' : 'log', x, z, q < .78 ? .8 + r() * .5 : .8 + r() * .5);
  }
  for (let i = 0; i < 6; i++) P('tent', -14 + i * 5.6, -26 - (i % 2) * 3, 1);
  for (let i = -2; i <= 2; i++) P('stake', i * 6.5, -12, 1);
  P('banner', -4, -14, 1); P('banner', 4, -14, 1);
  SC.far = (x, c) => farLayers(x, c, [.5, .62, .7], [0, 8, 18]);
  return SC;
}

/* ================= игра: «Хлеб и сталь» ================= */
let E = null; // окружение от стола: A, RB, GK, GKP, lo, tr, snd, rbHit
const tr = s => (E && E.tr ? E.tr(s) : s), tl = (s, ...a) => { try { if (typeof I18N !== 'undefined' && I18N.fmt) return I18N.fmt(s, ...a.map(v => typeof v === 'string' ? tr(v) : v)); } catch (e) {} return s.replace(/\{(\d)\}/g, (m, i) => a[i]); };
const snd = k => { try { E && E.snd && E.snd(k); } catch (e) {} };
const rnd = (a, b) => a + Math.random() * (b - a), pickA = a => a[Math.random() * a.length | 0], angD = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
// палитры
const SKINS = ['#f0c8a0', '#e3b48c', '#cf9a70', '#b07a54'], HAIRS = ['#2a1a10', '#5a3a20', '#8a6a30', '#c8a060', '#8a8680', '#a04a20'], TOPS = ['#7a5a3a', '#5a6a3a', '#8a3a2a', '#3a4a6a', '#6a5a7a', '#a08050', '#4a6a6a'], PANTS = ['#4a3a2c', '#3a3a3a', '#5a4a3a', '#3a3428'];
function citP(fem) { return { skin: pickA(SKINS), hair: pickA(HAIRS), top: pickA(TOPS), pants: pickA(PANTS), fem, skirt: fem ? pickA(['#8a3a3a', '#3a4a6a', '#6a5a3a', '#5a3a5a']) : null, helm: fem ? (Math.random() < .3 ? 2 : 0) : (Math.random() < .3 ? 3 : Math.random() < .15 ? 2 : 0), top2: Math.random() < .25 ? '#c8b898' : null, beard: !fem && Math.random() < .35 ? pickA(HAIRS) : null, H: fem ? rnd(1.62, 1.72) : rnd(1.72, 1.86) }; }
const LEG_P = () => ({ skin: pickA(SKINS), hair: pickA(HAIRS), top: '#a02a24', pants: '#6a2a20', helm: 1, armor: 1, cloak: '#8a1a1a', wpn: Math.random() < .5 ? 2 : 1, shield: 1, H: 1.84 });
const FREE_P = () => ({ skin: pickA(['#8a5a3a', '#6a4028', '#7a4a30']), top: '#5a4a3a', pants: '#3a3028', armor: 2, helm: 7, wpn: 5, cloak: '#a08a60', H: 1.9, wid: 1.08 });
const WIZ_P = { skin: '#e0b898', top: '#3a2a6a', robe: '#3a2a6a', helm: 4, wpn: 4, beard: '#e8e8e8', H: 1.8 };
const GUARD_P = () => ({ skin: pickA(SKINS), hair: pickA(HAIRS), top: '#3a4a6a', pants: '#2a2a3a', helm: 5, armor: 1, cloak: '#2a3a5a', wpn: 2, shield: 2, H: 1.82 });
const BEG_P = () => ({ skin: pickA(SKINS), top: '#6a6050', pants: '#4a4438', helm: 2, beard: '#6a6050', H: 1.7 });
const DOC_P = () => ({ skin: '#d8c8b0', top: '#2a2420', robe: '#2a2420', helm: 8, wpn: 6, H: 1.85 });
const ALLY_P = () => ({ skin: pickA(SKINS), hair: pickA(HAIRS), top: pickA(['#6a6a50', '#5a5a48', '#7a6a4a']), pants: '#3a3a30', helm: 5, armor: 2, wpn: Math.random() < .6 ? 2 : 1, shield: 2, H: rnd(1.72, 1.86) });
const ORC_P = [0, 1, 2, 3].map(i => ({ skin: ['#6f8a4a', '#5a7a40', '#7a8a52', '#647a3e'][i], top: '#3a3430', pants: '#3a2a20', orc: 1, H: 2.05 + i * .05, helm: i % 2 ? 6 : 0, armor: 3, wpn: i % 2 ? 3 : 6, wid: 1.05 }));

const LIMBS = ['head', 'torso', 'la', 'ra', 'll', 'rl'];
const LNAME = { head: 'голову', torso: 'рёбра', la: 'левую руку', ra: 'правую руку', ll: 'левую ногу', rl: 'правую ногу' };
const PRICE = d => [1, 1.5, 2, 3, 3.5][Math.min(4, d - 1)];

const G = { play: false, inited: false, t: 0, wind: .3, beat: 0, lvl: 0, msgs: [], ui: null, sc: 'town', SC: null, day: 1, hour: 6.5, p: null, npcs: [], fx: [], quest: null, war: null, jail: null, ai: null, look: [0, 0], restartT: 0, fade: 1, hint: 0, evt: null, dmgFlash: 0, beatFlash: 0, swing: 0, eatT: 0 };
function say(text, dur) { G.msgs.push({ text, t: dur || 4 }); if (G.msgs.length > 4) G.msgs.shift(); }
function newPlayer() {
  return { x: -21.5, z: -34, yaw: Math.PI, pitch: 0, crouch: false, run: false, limbs: { head: 100, torso: 100, la: 100, ra: 100, ll: 100, rl: 100 }, crip: {}, food: 70, energy: 90, money: 22, inv: { bread: 0, turnip: 0, meat: 0, apple: 1, bandage: 0, splint: 0, cure: 0, tonic: 0, stew: 0 }, sick: 0, skill2: false, cd2: 0, atk: 0, atkCd: 0, hitDone: 0, blk: false, ring: true, dead: false, bob: 0, vy: 0 };
}
function newGame() {
  G.day = 1; G.hour = 6.5; G.p = newPlayer(); G.ui = null; G.msgs = []; G.war = null; G.jail = null; G.evt = { done: false }; G.fade = 0; G.dmgFlash = 0;
  G.quest = { buy: false, cook: false, eat: false };
  goScene('home', 4.6, 1.3, -1.05);
  say(tl('День {0}. Купи еды, приготовь и поешь дома.', 1), 6);
}
function goScene(k, x, z, yaw) {
  G.sc = k; G.npcs = []; G.fx = [];
  if (k === 'town') { G.SC = townBuild(G.day); popTown(); }
  else if (k === 'home') G.SC = homeBuild();
  else if (k === 'jail') { G.SC = jailBuild(); G.npcs.push(mkN('pris', BEG_P(), 3.4, 4.3, 0, { dead: 1, st: 'sleep', bub: 'Хррр…', bubT: 999 })); G.npcs.push(mkN('rat', null, 1, 3, 0, { st: 'rat', rat: 1 })); }
  else if (k === 'war') { G.SC = warBuild(); for (const b of G.SC.bld) bldPrep(b); popWar(); }
  G.SC.npcs = () => G.npcs;
  const p = G.p; p.x = x; p.z = z; p.yaw = yaw; p.pitch = 0; G.fade = Math.min(G.fade, .2);
}
function mkN(kind, P, x, z, ang, ex) { return Object.assign({ kind, P, x, z, ang: ang || 0, ph: Math.random() * TAU, spd: 0, v: 0, st: 'idle', hp: 60, atk: 0, cd: rnd(.5, 2), flash: 0, bub: '', bubT: 0, mark: 0, dead: 0, kneel: 0, bound: 0, grab: 0, cough: 0, y: 0, rad: .6, tgt: null }, ex || {}); }

/* ---------- улицы как граф: горожане и патрули ходят по нему ---------- */
const GLINES = [['v', 0, -29, 30], ['h', 2, -28, 28], ['h', -15, -23, 23], ['v', -19.5, -15, 2], ['v', 19.5, -15, 2]];
let GN = null;
function graph() {
  if (GN) return GN;
  const nodes = [], key = (x, z) => x + ',' + z, idx = new Map();
  const add = (x, z) => { const k = key(x, z); if (!idx.has(k)) { idx.set(k, nodes.length); nodes.push({ x, z, e: [] }); } return idx.get(k); };
  const on = [];
  for (const L of GLINES) { const list = []; if (L[0] === 'v') { list.push([L[1], L[2]], [L[1], L[3]]); for (const M of GLINES) if (M[0] === 'h' && L[1] >= M[2] && L[1] <= M[3] && M[1] >= L[2] && M[1] <= L[3]) list.push([L[1], M[1]]); for (let z = L[2]; z < L[3]; z += 7) list.push([L[1], z]); }
    else { list.push([L[2], L[1]], [L[3], L[1]]); for (const M of GLINES) if (M[0] === 'v' && M[1] >= L[2] && M[1] <= L[3] && L[1] >= M[2] && L[1] <= M[3]) list.push([M[1], L[1]]); for (let x = L[2]; x < L[3]; x += 7) list.push([x, L[1]]); }
    const ids = [...new Set(list.map(p => add(p[0], p[1])))].sort((a, b) => L[0] === 'v' ? nodes[a].z - nodes[b].z : nodes[a].x - nodes[b].x);
    for (let i = 1; i < ids.length; i++) { nodes[ids[i]].e.push(ids[i - 1]); nodes[ids[i - 1]].e.push(ids[i]); }
  }
  GN = nodes; return GN;
}
function nearNode(x, z) { const N = graph(); let b = 0, bd = 1e9; for (let i = 0; i < N.length; i++) { const d = Math.hypot(N[i].x - x, N[i].z - z); if (d < bd) { bd = d; b = i; } } return b; }
function gpath(a, b) { // BFS по графу
  const N = graph(), prev = new Array(N.length).fill(-1), q = [a]; prev[a] = a;
  while (q.length) { const n = q.shift(); if (n === b) break; for (const m of N[n].e) if (prev[m] < 0) { prev[m] = n; q.push(m); } }
  if (prev[b] < 0) return [b]; const out = []; for (let n = b; n !== a; n = prev[n]) out.push(n); out.reverse(); return out;
}
function walkerInit(o) { const N = graph(); o.n0 = Math.random() * N.length | 0; o.n1 = pickA(N[o.n0].e); o.u = Math.random(); o.lane = (Math.random() < .5 ? -1 : 1) * rnd(1, 2.2); const a = N[o.n0], b = N[o.n1]; o.x = lerp(a.x, b.x, o.u); o.z = lerp(a.z, b.z, o.u); }
function walkerStep(o, dt, sp) {
  const N = graph(), a = N[o.n0], b = N[o.n1], len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  o.u += sp * dt / len;
  if (o.u >= 1) { const prev = o.n0; o.n0 = o.n1; const opts = N[o.n0].e.filter(m => m !== prev); o.n1 = opts.length && Math.random() < .9 ? pickA(opts) : prev; o.u = 0; if (o.route && o.route.length) o.n1 = o.route.shift(); }
  const A = N[o.n0], B = N[o.n1], l2 = Math.hypot(B.x - A.x, B.z - A.z) || 1, dx = (B.x - A.x) / l2, dz = (B.z - A.z) / l2;
  const tx = lerp(A.x, B.x, o.u) + dz * o.lane, tz = lerp(A.z, B.z, o.u) - dx * o.lane;
  o.x = lerp(o.x, tx, 1 - Math.exp(-dt * 4)); o.z = lerp(o.z, tz, 1 - Math.exp(-dt * 4));
  o.ang = Math.atan2(dx, dz); o.spd = clamp(sp / 1.4, .4, 1.3); o.ph += dt * sp * 4.2;
}
function popTown() {
  const d = G.day, N = G.npcs;
  const nc = [14, 9, 6, 5, 4][Math.min(4, d - 1)];
  for (let i = 0; i < nc; i++) { const o = mkN('cit', citP(Math.random() < .4), 0, 0, 0, { st: 'walk', sp: rnd(1.1, 1.5) * (d >= 3 ? 1.35 : 1) }); walkerInit(o); if (d >= 4 && Math.random() < .5) o.P.sick = 1; N.push(o); }
  for (let i = 0; i < 2; i++) { const o = mkN('free', FREE_P(), 0, 0, 0, { st: 'walk', sp: 1.1, hp: 160 }); walkerInit(o); N.push(o); }
  for (const sx of [-2.2, 2.2]) N.push(mkN('guard', GUARD_P(), sx, 33.4, Math.PI, { st: 'post', hp: 120 }));
  if (d === 1) N.push(mkN('wiz', WIZ_P, 5.6, 5.2, Math.PI, { st: 'show', hp: 999 }));
  else { const o = mkN('wiz', WIZ_P, 0, 0, 0, { st: 'walk', sp: .9, hp: 999 }); walkerInit(o); N.push(o); }
  if (d >= 2) for (const [x, z, a] of [[9.4, 4.4, -1.6], [-9.4, 8, 1.6], [-3.6, -12.4, 0], [3.8, 13.2, 3]].slice(0, d >= 3 ? 4 : 2)) N.push(mkN('beg', BEG_P(), x, z, a, { st: 'sit', kneel: 1 }));
  if (d === 2) N.push(mkN('guard', GUARD_P(), -7.2, -1.6, 1.2, { st: 'post', hp: 120, bub: 'Смотрите, вот с кем воюем!', bubT: 0, talk: 1 }));
  if (d >= 3) {
    for (let i = 0; i < 6 + Math.min(2, d - 3); i++) { const o = mkN('leg', LEG_P(), 0, 0, 0, { st: 'walk', sp: 1.35, hp: 110 }); walkerInit(o); if (G.hour > 19) o.torch = 1; N.push(o); }
    for (let k = 0; k < 2; k++) { // двое легионеров тащат горожанина
      const lead = mkN('leg', LEG_P(), 0, 0, 0, { st: 'drag', sp: 1.1, hp: 110 }); walkerInit(lead); lead.lane = 0;
      const vic = mkN('cit', citP(false), lead.x, lead.z, 0, { st: 'dragged', bound: 1, bub: pickA(['Пустите! У меня дети!', 'Я хромой, куда мне на войну!', 'Это ошибка, я пекарь!']), bubT: 0 });
      const b2 = mkN('leg', LEG_P(), lead.x, lead.z, 0, { st: 'drag2', hp: 110, grab: 1 });
      lead.grab = 1; lead.vic = vic; lead.b2 = b2; N.push(lead, vic, b2);
    }
    if (!G.evt.done && d >= 3) { // случай в переулке: легионер вяжет мужика
      const man = mkN('man', citP(false), -19.5, -5.6, Math.PI, { st: 'bound', kneel: 1, bound: 1, hp: 60, bub: 'Помогите…', bubT: 0 });
      const lg = mkN('leg', LEG_P(), -19.5, -4.4, Math.PI, { st: 'bind', hp: 110, grab: 1, evt: 1 });
      man.P.beard = '#6a6050'; N.push(man, lg); G.evt.man = man; G.evt.leg = lg;
    }
  }
  if (d >= 4) for (let i = 0; i < 2; i++) { const o = mkN('doc', DOC_P(), 0, 0, 0, { st: 'walk', sp: .8, hp: 80 }); walkerInit(o); N.push(o); }
}

/* ---------- столкновения ---------- */
function collide(o, rad) {
  const SC = G.SC;
  for (const b of SC.bld) {
    if (b.inward) { o.x = clamp(o.x, b.x0 + rad, b.x1 - rad); o.z = clamp(o.z, b.z0 + rad, b.z1 - rad); continue; }
    if (b.sides) { const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, R = (b.x1 - b.x0) / 2 + rad * .9, d = Math.hypot(o.x - cx, o.z - cz); if (d < R) { o.x = cx + (o.x - cx) / (d || 1) * R; o.z = cz + (o.z - cz) / (d || 1) * R; } continue; }
    const x0 = b.x0 - rad, x1 = b.x1 + rad, z0 = b.z0 - rad, z1 = b.z1 + rad;
    if (o.x > x0 && o.x < x1 && o.z > z0 && o.z < z1) { const dl = o.x - x0, dr = x1 - o.x, dd = o.z - z0, du = z1 - o.z, m = Math.min(dl, dr, dd, du); if (m === dl) o.x = x0; else if (m === dr) o.x = x1; else if (m === dd) o.z = z0; else o.z = z1; }
  }
  for (const s of SC.solids) { if (!s[2]) { if (G.sc === 'jail' && o.z < 1.0) o.z = 1.0; continue; } const d = Math.hypot(o.x - s[0], o.z - s[1]), R = s[2] + rad; if (d < R) { o.x = s[0] + (o.x - s[0]) / (d || 1) * R; o.z = s[1] + (o.z - s[1]) / (d || 1) * R; } }
  if (G.sc === 'war') { o.x = clamp(o.x, -24, 24); o.z = clamp(o.z, -24, 74); }
}
function los(ax, az, bx, bz) { for (const b of G.SC.bld) { if (b.inward) continue; if (segHitsRect(ax, az, bx, bz, b, .1)) return false; } return true; }

/* ---------- игрок: тело, еда, силы ---------- */
const crip = k => !!G.p.crip[k];
function armsOk() { return { r: !crip('ra'), l: !crip('la') }; }
function speedMul() { const p = G.p; let m = 1; if (crip('ll')) m *= .6; if (crip('rl')) m *= .6; if (p.energy < 12) m *= .7; if (p.food < 5) m *= .8; return m; }
function hurt(dmg, from, why) {
  const p = G.p; if (p.dead || G.ui && G.ui.k === 'end') return;
  if (p.blk && from && armsOk().l && Math.abs(angD(p.yaw, Math.atan2(from.x - p.x, from.z - p.z))) < 1.1) { dmg *= .35; snd('click'); say(tr('Блок!'), 1.2); p.energy = Math.max(0, p.energy - 2); }
  const w = [['head', .12], ['torso', .38], ['la', .12], ['ra', .13], ['ll', .12], ['rl', .13]]; let q = Math.random(), k = 'torso'; for (const [kk, ww] of w) { q -= ww; if (q <= 0) { k = kk; break; } }
  const before = p.limbs[k]; p.limbs[k] = Math.max(0, before - dmg); G.dmgFlash = Math.min(1, .5 + dmg / 40); snd('thud');
  if ((k === 'head' || k === 'torso') && p.limbs[k] <= 0) { die(why || (k === 'head' ? 'Удар по голове. Насмерть.' : 'Пробили рёбра. Насмерть.')); return; }
  if (k !== 'head' && k !== 'torso' && p.limbs[k] <= 0) p.limbs[k] = 1;
  if (!p.crip[k] && p.limbs[k] < 20 && k !== 'torso') { p.crip[k] = 1; say(tl('Тебе искалечили {0}!', tr(LNAME[k])), 4); if (k === 'ra') say(tr('Правая рука не держит меч — он в левой.'), 4); if (k === 'la' && crip('ra')) say(tr('Обе руки не работают. Остались ноги.'), 4); if (k === 'head') say(tr('В ушах звенит, перед глазами плывёт.'), 4); }
  else if (dmg > 14) say(tl('Удар в {0}', tr(LNAME[k])), 1.6);
}
function die(why) {
  const p = G.p; if (p.dead) return; p.dead = true; G.ui = { k: 'end', title: 'Ты погиб', sub: why, t: 0, dead: 1 }; snd('thud');
}
function addFood(n) { G.p.food = clamp(G.p.food + n, 0, 100); }
function heal(k, n) { const p = G.p; p.limbs[k] = Math.min(100, p.limbs[k] + n); }
function worst(cripOnly) { const p = G.p; let b = null, bv = 1e9; for (const k of LIMBS) { if (cripOnly && !p.crip[k]) continue; if (p.limbs[k] < bv) { bv = p.limbs[k]; b = k; } } return b; }

/* ---------- лавки ---------- */
function money(n) { G.p.money += n; }
function shopOpen(name) {
  const d = G.day, k = PRICE(d), p = G.p, pr = v => Math.ceil(v * k);
  const buy = (label, price, fn, out) => ({ label, price, out, act: () => { if (out) { say(tr('Этого нет. Война всё забрала.'), 3); return; } if (p.money < price) { say(tr('Не хватает денег.'), 2.5); snd('buzz'); return; } money(-price); fn(); snd('click'); G.quest.buy = G.quest.buy || ['bread', 'turnip', 'meat'].some(q => p.inv[q] > 0); } });
  let title = tr(PLACES[name] || 'Дом'), line = '', items = [];
  if (name === 'shop') {
    line = d === 1 ? 'Мавра: Свежее! Бери, пока дают.' : d === 2 ? 'Мавра: Цены выросли, не я придумала.' : d === 3 ? 'Мавра: Мяса нет. Солдатам всё.' : 'Мавра: Что осталось — то и бери. И руки мой.';
    const noBread = d >= 4 && (G.day * 7 % 3 === 0);
    items = [buy('Хлеб', pr(3), () => p.inv.bread++, noBread), buy('Репа, 2 шт.', pr(2), () => p.inv.turnip += 2), buy('Солонина', pr(5), () => p.inv.meat++, d >= 3), buy('Яблоко', pr(1), () => p.inv.apple++, d >= 4)];
  } else if (name === 'alch') {
    line = d >= 4 ? 'Алхимик: От хвори есть отвар. Дорогой. Жизнь дороже.' : 'Алхимик: Зелья, мази, лубки. Магии не продаю — её не продают.';
    items = [buy('Бинт (лечит рану)', pr(4), () => p.inv.bandage++), buy('Лубок (вправить конечность)', pr(12), () => p.inv.splint++), buy('Отвар от хвори', pr(14), () => p.inv.cure++), buy('Бодрящий настой', pr(6), () => p.inv.tonic++),
      { label: 'Свиток огня', price: 99, act: () => { say(tr('«Ты не маг. Тебе этот свиток — как корове седло.»'), 4); } }];
  } else if (name === 'smith') {
    line = d >= 3 ? 'Кузнец: Кую мечи для легиона день и ночь. Мехи раздуешь?' : 'Кузнец: Чего надо? Работа есть, деньги — так себе.';
    items = [{ label: 'Раздуть мехи (2 часа, +4 медяка)', price: 0, act: () => work(2, 4, 16) }];
    if (p.ring) items.push({ label: 'Продать мамино кольцо (+10)', price: 0, act: () => { p.ring = false; money(10); say(tr('Кольцо ушло. На пару дней хватит.'), 3); snd('click'); G.ui = null; } });
  } else if (name === 'tavern') {
    line = d === 1 ? 'Трактирщик: Эль, каша, сплетни. Говорят, скоро война.' : d === 2 ? 'Трактирщик: Слыхал? Скоро начнут забирать в легион. Сиди дома.' : d === 3 ? 'Трактирщик: В переулке за алхимиком легионер мужика вяжет. Бедолага.' : 'Трактирщик: Холера. Пей только эль, воду не пей.';
    items = [buy('Кружка эля', pr(2), () => { p.energy = Math.min(100, p.energy + 10); addFood(5); }), buy('Миска каши', pr(5), () => { addFood(40); G.quest.eat = G.quest.eat; say(tr('Сытно. Но квест — поесть дома.'), 3); }), { label: 'Мыть посуду (2 часа, +3 медяка)', price: 0, act: () => work(2, 3, 12) }];
  } else if (name === 'barracks') {
    line = d >= 3 ? 'Центурион: Пришёл сам? Молодец. Едешь на фронт.' : 'Часовой: Проваливай, это казарма.';
    if (d >= 3) items = [{ label: 'Записаться добровольцем', price: 0, act: () => { G.ui = null; toWar(); } }];
  } else if (name === 'castle') { line = 'Стражник: Наместник никого не принимает. Особенно тебя.'; }
  else if (name === 'tower') { line = 'Маг: Научить магии? Ты не маг. Это не лечится. Ступай.'; items = [{ label: 'Попросить научить магии', price: 0, act: () => say(tr('«Нет.» Дверь закрылась.'), 3) }]; }
  else { line = d >= 4 ? 'Из-за двери кашляют. Не открывают.' : 'Заперто. За дверью кто-то шепчет: «Нас нет дома».'; }
  if (!items.length) { say(title + ': ' + tr(line).replace(/^[^:]{1,24}: /, ''), 4); snd('click'); return; } // где покупать нечего — просто реплика, без окна
  G.ui = { k: 'shop', title, line, items, name, t: 0 };
  G.hour += 1 / 6;
}
function work(h, pay, en) {
  const p = G.p; if (p.energy < en + 5) { say(tr('Сил нет работать.'), 2.5); return; }
  if (crip('ra') && crip('la')) { say(tr('С такими руками не поработаешь.'), 2.5); return; }
  G.ui = { k: 'anim', type: 'work', t: 0, dur: 3, done: () => { G.hour += h; p.energy -= en; addFood(-6); money(pay); say(tl('Заработал {0} мед.', pay), 3); } };
}

/* ---------- дом: готовка, еда, сон ---------- */
function cook() {
  const p = G.p;
  if (p.inv.stew > 0) { say(tr('Похлёбка уже готова. Иди есть.'), 2.5); return; }
  if (p.inv.turnip < 1) { say(tr('Варить нечего. Нужна репа.'), 3); return; }
  if (crip('ra') && crip('la')) { say(tr('Обе руки не слушаются. Не сваришь.'), 3); return; }
  const meat = p.inv.meat > 0;
  G.ui = { k: 'anim', type: 'cook', t: 0, dur: 4.5, meat, done: () => { p.inv.turnip--; if (meat) p.inv.meat--; p.inv.stew = meat ? 2 : 1; G.quest.cook = true; G.hour += .5; say(tr(meat ? 'Похлёбка с солониной. Опять.' : 'Пустая похлёбка из репы. Опять.'), 3); } };
}
function eat() {
  const p = G.p;
  if (p.inv.stew > 0) { G.ui = { k: 'anim', type: 'eat', t: 0, dur: 5.5, rich: p.inv.stew > 1, done: () => { addFood(p.inv.stew > 1 ? 75 : 50); p.inv.stew = 0; G.quest.eat = true; G.hour += .4; say(tr('Поел дома. Задание дня выполнено.'), 3.5); if (G.day >= 4 && Math.random() < .2) sicken('похлёбка'); } }; return; }
  if (p.inv.bread > 0) { G.ui = { k: 'anim', type: 'eat', t: 0, dur: 3.5, bread: 1, done: () => { p.inv.bread--; addFood(28); G.quest.eat = G.quest.eat || G.quest.cook; say(tr('Сухой хлеб. Жить можно.'), 3); } }; return; }
  if (p.inv.apple > 0) { p.inv.apple--; addFood(10); say(tr('Хрум. Яблоко.'), 2); snd('plop'); return; }
  say(tr('Есть нечего.'), 2.5);
}
function sleep() {
  const p = G.p;
  if (G.hour < 18 && p.energy > 45) { say(tr('Рано спать. Да и не хочется.'), 2.5); return; }
  G.ui = { k: 'anim', type: 'sleep', t: 0, dur: 4, done: () => nextDay(true) };
}
function nextDay(inBed) {
  const p = G.p;
  if (!G.quest.eat) say(tr('Вчера не поел дома. Живот сводит.'), 4);
  G.day++; G.hour = inBed ? 6.5 : 8; p.energy = inBed ? 100 : 40; addFood(-22);
  for (const k of LIMBS) if (!p.crip[k]) heal(k, inBed ? 18 : 5);
  if (p.sick > 0) { p.sick++; if (p.sick > 2) { die('Холера. Без отвара долго не протянешь.'); return; } say(tr('Хворь хуже. Нужен отвар от алхимика.'), 5); }
  G.quest = { buy: false, cook: false, eat: false };
  const T = ['', '', 'День 2. Город притих. Цены выросли, на площади объявление.', 'День 3. Мобилизация! Легионеры хватают всех на улице. Пригнись (C).', 'День 4. В городе холера. Воду из колодца не пить.', 'День {0}. Город пустеет. Денег почти нет.'];
  say(tl(T[Math.min(G.day, 5)], G.day), 7);
  if (G.sc === 'town') goScene('town', p.x, p.z, p.yaw); else if (G.sc === 'home') goScene('home', 6.4, 3.2, -1.9);
}
function sicken(src) { const p = G.p; if (p.sick) return; p.sick = 1; say(tr('Тебя скрутило. Похоже, холера.'), 5); }
function useItem(k) {
  const p = G.p;
  if (k === 'bandage') { if (!p.inv.bandage) return; const w = worst(); p.inv.bandage--; heal(w, 35); say(tl('Перевязал {0}.', tr(LNAME[w])), 2.5); }
  if (k === 'splint') { if (!p.inv.splint) return; const w = worst(true); if (!w) { say(tr('Нечего вправлять.'), 2); return; } p.inv.splint--; p.crip[w] = 0; heal(w, 25); say(tl('Вправил {0}. Снова работает.', tr(LNAME[w])), 3); }
  if (k === 'cure') { if (!p.inv.cure) return; p.inv.cure--; p.sick = 0; say(tr('Хворь отступила.'), 3); }
  if (k === 'tonic') { if (!p.inv.tonic) return; p.inv.tonic--; p.energy = Math.min(100, p.energy + 45); say(tr('Бодрость! Ненадолго.'), 2.5); }
}

/* ---------- мобилизация: поймали ---------- */
function captured(by) {
  if (G.ui || G.p.dead) return;
  G.p.crouch = false;
  G.ui = { k: 'choice', title: 'Именем Короны!', line: 'Легионер: Ты призван. Выбирай: служба или решётка.', opts: [{ label: '1 — На войну', act: () => toWar() }, { label: '2 — Отказаться (в тюрьму)', act: () => toJail() }], t: 0 };
  if (by) { by.bub = 'Попался!'; by.bubT = 3; }
}
function toWar() { G.ui = { k: 'anim', type: 'cart', t: 0, dur: 6, done: () => { G.war = { t: 0, kills: 0, reinf: 70, phase: 'wait', ph: 0 }; goScene('war', 0, -4, 0); say(tr('Лес у Гнилой балки. Против нас Орда. Держи строй!'), 6); } }; }
function toJail() { G.ui = { k: 'anim', type: 'jailgo', t: 0, dur: 3, done: () => { G.jail = { t: G.play ? 300 : 45 }; goScene('jail', 2.6, 3.4, Math.PI); say(tr('Тюрьма замка. Сидеть тебе тут долго.'), 6); } }; }

/* ================= такт игры: управление, люди, бой, война, тюрьма ================= */
const K = c => !!(E && E.GK && E.GK.has(c)), PR = c => !!(E && E.GKP && E.GKP.has(c));
const CIT_LINES = [[], ['Хороший денёк!', 'Почём нынче репа?', 'Маг опять фокусы кажет.', 'Слыхал, орки за лесом шалят.'], ['Цены-то как взлетели…', 'Говорят, скоро в легион забирать будут.', 'Сиди дома, сосед.', 'Видал орка в клетке? Жуть.'], ['Не стой на улице!', 'Меня не видели, понял?', 'Кума забрали прямо из лавки…', 'Пригнись, легионеры!'], ['Кхе… кхе…', 'Воду не пей, слышишь?', 'Хлеба нет третий день.', 'Холера… всех приберёт.']];
const FREE_LINES = ['Мы вольные клинки с Сухих равнин. Ваш король нам не указ.', 'Нас не трогают. Мы не граждане — мы свободные.', 'Легион? Пусть попробует.', 'Чужая война — не наша забота.'];
const WIZ_LINES = ['Узрите! Искры небесные!', 'Магия — дар. Не каждому дано.', 'Нет, научить не могу. Ты не маг.', 'Ещё разок — для почтенной публики!'];
function inputFromKeys() {
  const fw = (K('KeyW') || K('ArrowUp') ? 1 : 0) - (K('KeyS') || K('ArrowDown') ? 1 : 0), st = (K('KeyD') ? 1 : 0) - (K('KeyA') ? 1 : 0), turn = (K('ArrowRight') ? 1 : 0) - (K('ArrowLeft') ? 1 : 0);
  return { fw, st, turn, run: K('ShiftLeft'), crouch: PR('KeyC') || PR('ControlLeft') || PR('ControlRight'), atk: PR('Mouse0') || PR('KeyJ') || PR('Space'), blk: K('Mouse2') || K('KeyK'), act: PR('KeyE'), esc: PR('Escape') || PR('Backspace'), inv: PR('KeyQ') || PR('KeyI') || PR('Tab'), eat: PR('KeyF'), dig: [1, 2, 3, 4, 5, 6].find(i => PR('Digit' + i)) || 0, any: PR('KeyE') || PR('Space') || PR('Mouse0') };
}
function playerStep(dt, inp) {
  const p = G.p; if (p.dead) return;
  // взгляд
  if (G.play) { p.yaw += G.look[0] * .0026; p.pitch = clamp(p.pitch - G.look[1] * .002, -.42, .42); } G.look[0] = G.look[1] = 0;
  p.yaw += (inp.turn || 0) * dt * 2.0; if (inp.yawTo !== undefined) p.yaw += angD(p.yaw, inp.yawTo) * (1 - Math.exp(-dt * 5));
  if (!G.play) p.pitch *= Math.exp(-dt * 2);
  if (inp.crouch && G.sc === 'town') { p.crouch = !p.crouch; say(tr(p.crouch ? 'Скрытность: крадёшься.' : 'Скрытность выключена.'), 1.6); }
  if (G.sc !== 'town') p.crouch = false;
  if (inp.crouchSet !== undefined) p.crouch = inp.crouchSet && G.sc === 'town';
  const legsOk = !crip('ll') && !crip('rl'), run = inp.run && legsOk && p.energy > 8 && !p.crouch;
  const sp = (p.crouch ? 1.35 : run ? 4.4 : 2.5) * speedMul();
  const f = clamp(inp.fw, -1, 1), s = clamp(inp.st, -1, 1), l = Math.hypot(f, s) || 1;
  if (f || s) { const vx = (Math.sin(p.yaw) * f + Math.cos(p.yaw) * s) / l * sp, vz = (Math.cos(p.yaw) * f - Math.sin(p.yaw) * s) / l * sp; p.x += vx * dt; p.z += vz * dt; p.bob += dt * sp * 2.2; if (run) p.energy -= dt * .12; }
  collide(p, .32);
  for (const o of G.npcs) if (!o.dead && !o.rat && o.kind !== 'pris') { const d = Math.hypot(p.x - o.x, p.z - o.z); if (d < .6 && d > 0) { p.x = o.x + (p.x - o.x) / d * .6; p.z = o.z + (p.z - o.z) / d * .6; } }
  // бой
  p.atkCd -= dt; p.cd2 = Math.max(0, p.cd2 - dt);
  const both = crip('ra') && crip('la');
  if (inp.atk && p.atkCd <= 0 && !G.ui) { p.atk = .001; p.hitDone = 0; p.dbl = p.skill2 && p.cd2 <= 0 && !both; if (p.dbl) p.cd2 = 5; p.atkCd = p.dbl ? .8 : .5; p.energy -= .4; }
  if (p.atk > 0) { const dur = p.dbl ? .8 : .45; p.atk += dt / dur; if (p.hitDone < 1 && p.atk > (p.dbl ? .3 : .5)) { p.hitDone = 1; strike(false); } if (p.dbl && p.hitDone < 2 && p.atk > .72) { p.hitDone = 2; strike(true); } if (p.atk >= 1) p.atk = 0; }
  p.blk = !!inp.blk && !crip('la') && !G.ui;
  // предметы на ходу
  if (!G.ui) { if (inp.dig === 1) useItem('bandage'); else if (inp.dig === 2) useItem('splint'); else if (inp.dig === 3) useItem('cure'); else if (inp.dig === 4) useItem('tonic'); if (inp.eat) { if (p.inv.bread > 0 && G.sc !== 'home') { p.inv.bread--; addFood(25); say(tr('Сжевал хлеб на ходу.'), 2); snd('plop'); } else if (p.inv.apple > 0) { p.inv.apple--; addFood(10); say(tr('Хрум. Яблоко.'), 2); snd('plop'); } } }
  // взаимодействие
  G.prompt = '';
  const it = nearInteract();
  if (it) G.prompt = it.label;
  if (inp.act && !G.ui && it) it.fn();
}
function strike(second) {
  const p = G.p; let best = null, bd = 2.4;
  for (const o of G.npcs) { if (o.dead || o.st === 'dead' || o.st === 'ko' || o.rat || o.kind === 'pris') continue; const d = Math.hypot(o.x - p.x, o.z - p.z); if (d > 2.4) continue; const a = Math.abs(angD(p.yaw, Math.atan2(o.x - p.x, o.z - p.z))); if (a > .75) continue; if (d < bd) { bd = d; best = o; } }
  snd(best ? 'thud' : 'click');
  if (!best) return;
  const o = best, ar = armsOk();
  // тихо со спины — вырубить легионера
  if (!second && o.kind === 'leg' && o.st !== 'chase' && o.st !== 'fight' && Math.abs(angD(o.ang, Math.atan2(p.x - o.x, p.z - o.z))) > 1.9 && o.mark < 1) { knockOut(o); return; }
  let dmg = ar.r ? rnd(16, 24) : ar.l ? rnd(10, 15) : rnd(4, 7);
  const bh = E && E.rbHit ? E.rbHit() : 0; if (bh) { dmg *= 1.5; G.beatFlash = .45; }
  if (second) dmg *= .9;
  o.hp -= dmg; o.flash = .3; spark(o.x, 1.3, o.z, bh ? [255, 220, 90] : [255, 255, 255]);
  if (o.hp <= 0) { kill(o); return; }
  provoke(o);
}
function knockOut(o) {
  o.st = 'ko'; o.dead = .01; o.grab = 0; o.mark = 0; o.bub = 'Ух…'; o.bubT = 1.5; snd('thud');
  say(tr('Тихо вырубил легионера.'), 2.5);
  if (o.evt && G.evt && !G.evt.done) rescue();
}
function rescue() {
  const ev = G.evt, m = ev.man; ev.done = true; G.p.skill2 = true;
  m.st = 'thanks'; m.kneel = 0; m.bound = 0; m.t = 0; m.bub = 'Спасибо, брат! Смотри: бьёшь — и сразу ещё раз. Двойной удар.'; m.bubT = 7;
  say(tr('Новый навык: ДВОЙНОЙ УДАР. Один взмах — два удара, раз в 5 секунд.'), 8);
}
function provoke(o) {
  if (o.kind === 'leg' || o.kind === 'guard' || o.kind === 'free' || o.kind === 'orc') { if (o.st !== 'fight') { o.st = 'fight'; o.bub = o.kind === 'free' ? 'Зря ты так.' : o.kind === 'orc' ? '' : 'Бунтовщик!'; o.bubT = 2; } if (o.kind === 'leg' || o.kind === 'guard') for (const q of G.npcs) if ((q.kind === 'leg' || q.kind === 'guard') && q !== o && !q.dead && q.st !== 'ko' && Math.hypot(q.x - o.x, q.z - o.z) < 16) q.st = 'fight'; }
  else if (o.kind === 'wiz') { o.bub = 'Ах так?'; o.bubT = 2; spark(G.p.x, 1.4, G.p.z, [150, 200, 255]); hurt(28, o, 'Маг щёлкнул пальцами. Магия — не для тебя.'); }
  else if (o.kind !== 'ally') { o.st = 'flee'; o.fleeT = 4; o.bub = 'Ай! За что?!'; o.bubT = 2; }
}
function kill(o) { o.st = 'dead'; o.dead = .01; o.grab = 0; o.vic = null; if (o.kind === 'orc' && G.war) G.war.kills++; if (o.kind === 'leg' && o.evt && !G.evt.done) rescue(); }
function spark(x, y, z, c) { for (let i = 0; i < 8; i++) G.fx.push({ x, y, z, vx: rnd(-1.5, 1.5), vy: rnd(.5, 2.5), vz: rnd(-1.5, 1.5), t: 0, life: rnd(.3, .6), c, s: .05 }); }

function nearInteract() {
  const p = G.p, SC = G.SC, front = (x, z, r) => { const d = Math.hypot(x - p.x, z - p.z); return d < r && (d < .8 || Math.abs(angD(p.yaw, Math.atan2(x - p.x, z - p.z))) < 1.1); };
  if (G.sc === 'town') {
    for (const d of SC.doors) if (front(d.x, d.z, 2.0)) return { label: tl('E — {0}', tr(d.name === 'home' ? 'Войти домой' : d.name === 'house' ? 'Постучать' : PLACES[d.name] || 'Войти')), fn: () => enterDoor(d) };
    for (const o of G.npcs) { if (o.dead || o.st === 'ko' || !front(o.x, o.z, 2.3)) continue; const t = talkOf(o); if (t) return { label: tr('E — Поговорить'), fn: t }; }
    if (front(6, -7, 2.3)) return { label: tr('E — Попить из колодца'), fn: () => { G.p.energy = Math.min(100, G.p.energy + 4); snd('sip'); if (G.day >= 4 && Math.random() < .6) sicken('колодец'); else say(tr('Холодная вода.'), 2); } };
  } else if (G.sc === 'home') {
    if (front(SC.hearth.x, SC.hearth.z, 2.0)) return { label: tr('E — Готовить'), fn: cook };
    if (front(SC.table.x, SC.table.z, 1.9)) return { label: tr('E — Поесть'), fn: eat };
    if (front(SC.bed.x, SC.bed.z, 2.0)) return { label: tr('E — Лечь спать'), fn: sleep };
    for (const d of SC.doors) if (front(d.x, d.z, 1.3)) return { label: tr('E — Выйти на улицу'), fn: () => { const hd = townBuild(G.day).doors.find(q => q.name === 'home'); goScene('town', hd.x, hd.z + .4, 0); } };
  } else if (G.sc === 'jail') {
    if (front(.6, .9, 1.6)) return { label: tr('E — Ведро'), fn: () => say(tr('Ведро. Лучше не надо.'), 2.5) };
    if (front(2.25, .45, 1.8)) return { label: tr('E — Решётка'), fn: () => say(tr('Решётка крепкая. Ты — нет.'), 2.5) };
  }
  return null;
}
function talkOf(o) {
  const set = (t, d) => () => { o.bub = t; o.bubT = d || 4; o.ang = Math.atan2(G.p.x - o.x, G.p.z - o.z); };
  if (o.kind === 'free') return set(pickA(FREE_LINES), 5);
  if (o.kind === 'wiz') return set('Научить магии? Ты не маг. Это не лечится.', 4);
  if (o.kind === 'beg') return () => { if (G.p.money > 0) { money(-1); o.bub = 'Храни тебя небо…'; o.bubT = 3; snd('click'); } else { o.bub = 'Да ты сам нищий…'; o.bubT = 3; } };
  if (o.kind === 'cit') return set(pickA(CIT_LINES[Math.min(4, G.day)]), 3.5);
  if (o.kind === 'guard') return set(o.talk ? 'Смотрите, вот с кем воюем!' : 'Проходи, не задерживайся.', 3);
  if (o.kind === 'doc') return set('Не подходи. Холера.', 3);
  if (o.kind === 'man' && o.st === 'thanks') return set('Двойной удар, брат. Бей — и сразу ещё.', 3);
  return null;
}
function enterDoor(d) {
  if (d.name === 'home') { goScene('home', 4, 1.3, 0); say(tr('Дом. Очаг, стол, кровать.'), 2.5); return; }
  shopOpen(d.name);
}

/* ---------- люди города ---------- */
function npcCommon(o, dt) {
  o.bubT -= dt; o.flash = Math.max(0, o.flash - dt);
  if (o.dead > 0 && o.dead < 1) o.dead = Math.min(1, o.dead + dt * 2.6);
  if (o.atk > 0) { o.atk += dt / .55; if (o.atk >= 1) o.atk = 0; }
}
function detect(o, dt, mul) {
  const p = G.p; if (G.ui || p.dead || G.sc !== 'town') { o.mark = Math.max(0, o.mark - dt * .4); return false; }
  const d = Math.hypot(p.x - o.x, p.z - o.z); if (d > 22) { o.mark = Math.max(0, o.mark - dt * .4); return false; }
  const night = G.hour > 21 || G.hour < 6 ? .6 : 1, R = (p.crouch ? 4.6 : 13.5) * night * (mul || 1), rel = Math.abs(angD(o.ang, Math.atan2(p.x - o.x, p.z - o.z)));
  const seen = (rel < .8 && d < R && los(o.x, o.z, p.x, p.z)) || (!p.crouch && d < 2.4) || d < 1.1;
  if (seen) o.mark = Math.min(1, o.mark + dt * (.55 + 1.7 * clamp(1 - d / R, 0, 1)) * (p.crouch ? .55 : 1)); else o.mark = Math.max(0, o.mark - dt * .3);
  return seen;
}
function chaseStep(o, dt, sp) {
  const p = G.p, dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz) || 1;
  o.ang = Math.atan2(dx, dz);
  if (d > 1.25) { o.x += dx / d * sp * dt; o.z += dz / d * sp * dt; collide(o, .3); o.spd = 1.2; o.ph += dt * sp * 4; } else o.spd = 0;
  return d;
}
function townStep(dt) {
  const p = G.p;
  for (const o of G.npcs) {
    npcCommon(o, dt);
    if (o.st === 'dead' || o.st === 'ko') continue;
    const d = Math.hypot(p.x - o.x, p.z - o.z);
    if (o.kind === 'cit' || o.kind === 'free' || o.kind === 'doc' || (o.kind === 'wiz' && o.st === 'walk')) {
      if (o.st === 'flee') { o.fleeT -= dt; const dx = o.x - p.x, dz = o.z - p.z, l = Math.hypot(dx, dz) || 1; o.x += dx / l * 3.4 * dt; o.z += dz / l * 3.4 * dt; collide(o, .3); o.ang = Math.atan2(dx, dz); o.spd = 1.3; o.ph += dt * 13; if (o.fleeT < 0) o.st = 'walk'; continue; }
      if (o.st === 'dragged') continue;
      if (o.kind === 'free' && o.st === 'fight') { fightStep(o, dt, d, 3.2, [20, 32], 1.1); continue; }
      if (o.st === 'walk' || o.st === 'idle') {
        if (o.st === 'idle') { o.idleT -= dt; o.spd = 0; if (o.idleT < 0) o.st = 'walk'; }
        else walkerStep(o, dt, o.sp || 1.3);
        if (d < 5 && o.bubT < -6 && Math.random() < dt * .3) { o.bub = o.kind === 'free' ? pickA(FREE_LINES) : o.kind === 'doc' ? 'Не подходи. Холера.' : o.kind === 'wiz' ? pickA(WIZ_LINES) : pickA(CIT_LINES[Math.min(4, G.day)]); o.bubT = 3.5; if (o.kind === 'cit' && Math.random() < .5) { o.st = 'idle'; o.idleT = 2.5; o.ang = Math.atan2(p.x - o.x, p.z - o.z); } }
        if (o.P.sick) { o.cough = (Math.sin(G.t * 1.3 + o.ph) > .93) ? 1 : 0; if (o.cough && o.bubT < -3 && d < 9) { o.bub = 'Кхе-кхе…'; o.bubT = 1.2; } }
      }
      continue;
    }
    if (o.kind === 'wiz') { // фокусы на площади
      o.spd = 0; o.atk = 0; o.ang = Math.atan2(p.x - o.x, p.z - o.z) * .3 + Math.PI * .7;
      if ((o.showT = (o.showT || 0) - dt) < 0) { o.showT = 3 + Math.random() * 2; for (let i = 0; i < 26; i++) G.fx.push({ x: o.x + .3, y: 2.2, z: o.z, vx: rnd(-2.5, 2.5), vy: rnd(1.5, 4.5), vz: rnd(-2.5, 2.5), t: 0, life: rnd(.8, 1.6), c: pickA([[255, 120, 220], [120, 200, 255], [255, 230, 120], [160, 255, 160]]), s: .07, g: 1 }); if (d < 14) { o.bub = pickA(WIZ_LINES); o.bubT = 2.5; } }
      continue;
    }
    if (o.kind === 'guard') { if (o.st === 'fight') fightStep(o, dt, d, 2.9, [12, 20], 1.3); else if (o.talk && d < 6 && o.bubT < -5) { o.bub = 'Смотрите, вот с кем воюем!'; o.bubT = 3; } continue; }
    if (o.kind === 'beg') { o.kneel = 1; if (d < 3.5 && o.bubT < -6) { o.bub = 'Подай медячок…'; o.bubT = 2.5; } continue; }
    if (o.kind === 'man') {
      if (o.st === 'thanks') { o.t += dt; o.ang = Math.atan2(p.x - o.x, p.z - o.z); if (o.t > 9) { o.st = 'walk'; o.kind = 'cit'; o.sp = 2; walkerInit(o); o.x = -19.5; o.z = -5.6; } }
      continue;
    }
    if (o.kind === 'leg') {
      if (o.st === 'fight') { fightStep(o, dt, d, 3.1, [13, 22], 1.35); continue; }
      if (o.st === 'chase') {
        const seen = detect(o, dt, 1.3); o.lost = seen ? 0 : (o.lost || 0) + dt;
        const dd = chaseStep(o, dt, 3.15);
        if (dd < 1.35) captured(o);
        if (o.lost > 5 || dd > 24) { o.st = 'walk'; o.mark = 0; o.bub = 'Ушёл, гад…'; o.bubT = 2; const n = nearNode(o.x, o.z); o.n0 = n; o.n1 = pickA(graph()[n].e); o.u = 0; }
        continue;
      }
      if (o.st === 'bind') { detect(o, dt, .35); o.atk = 0; o.ang = Math.PI; if (o.mark >= 1) { o.st = 'fight'; o.grab = 0; o.bub = 'Ещё один бунтовщик!'; o.bubT = 2.5; } continue; }
      if (o.st === 'drag') {
        walkerStep(o, dt, o.sp); detect(o, dt, .6);
        if (o.vic) { const bx = o.x - Math.sin(o.ang) * .9, bz = o.z - Math.cos(o.ang) * .9; o.vic.x = bx; o.vic.z = bz; o.vic.ang = o.ang + Math.PI; o.vic.spd = .6; o.vic.ph = o.ph; o.b2.x = bx - Math.sin(o.ang) * .9 + Math.cos(o.ang) * .5; o.b2.z = bz - Math.cos(o.ang) * .9 - Math.sin(o.ang) * .5; o.b2.ang = o.ang; o.b2.spd = o.spd; o.b2.ph = o.ph + 1; if (d < 9 && o.vic.bubT < -5) o.vic.bubT = 3; }
        if (o.mark >= 1) { o.st = 'chase'; o.grab = 0; if (o.vic) o.vic.st = 'dragged'; o.bub = 'Стой! И тебя заберём!'; o.bubT = 2.5; snd('buzz'); }
        continue;
      }
      if (o.st === 'drag2') continue;
      // патруль
      const seen = detect(o, dt, 1);
      if (o.mark > .35 && o.mark < 1) { o.spd = 0; o.ang += angD(o.ang, Math.atan2(p.x - o.x, p.z - o.z)) * (1 - Math.exp(-dt * 3)); if (o.bubT < -2) { o.bub = 'Кто там?'; o.bubT = 1.5; } }
      else walkerStep(o, dt, o.sp);
      if (o.mark >= 1) { o.st = 'chase'; o.bub = 'Стой! Именем Короны!'; o.bubT = 2.5; snd('buzz'); }
    }
  }
}
function fightStep(o, dt, d, sp, dmg, cd) {
  const p = G.p; if (p.dead) return;
  const dd = chaseStep(o, dt, sp); o.cd -= dt;
  if (dd < 1.7 && o.cd <= 0 && !G.ui) { o.cd = cd + Math.random() * .5; o.atk = .001; o.hitT = .3; }
  if (o.hitT > 0) { o.hitT -= dt; if (o.hitT <= 0 && Math.hypot(p.x - o.x, p.z - o.z) < 2.1) { if (Math.random() < .72) hurt(rnd(dmg[0], dmg[1]), o, o.kind === 'free' ? 'Вольный клинок. Говорили же — их не трогают.' : 'Зарублен легионером на родной улице.'); else say(tr('Мимо!'), .8); } }
}

/* ---------- война ---------- */
function popWar() {
  const N = G.npcs;
  for (let i = 0; i < 26; i++) { const row = i % 2, col = (i >> 1) - 6.5; N.push(mkN('ally', ALLY_P(), col * 1.7 + rnd(-.2, .2), -1.5 - row * 1.6, 0, { st: 'line', hp: 55, slot: [col * 1.7, -1.5 - row * 1.6] })); }
  const sg = N[3]; sg.sarge = 1; sg.P.helm = 1; sg.P.cloak = '#6a2a20';
  for (let i = 0; i < 14; i++) spawnOrc(rnd(56, 70));
}
function spawnOrc(z) { const o = mkN('orc', ORC_P[Math.random() * 4 | 0], rnd(-16, 16), z, Math.PI, { st: 'charge', hp: 80 }); G.npcs.push(o); return o; }
function warStep(dt) {
  const W = G.war, p = G.p, N = G.npcs; W.t += dt;
  const allies = N.filter(o => o.kind === 'ally' && !o.dead), orcs = N.filter(o => o.kind === 'orc' && !o.dead);
  const sg = N.find(o => o.sarge && !o.dead);
  if (W.phase === 'wait') { if (sg && sg.bubT < 0) { sg.bub = W.t < 3 ? 'Держать строй!' : 'Их всего… ой. Их много. ВПЕРЁД!'; sg.bubT = 3; } if (W.t > 7) { W.phase = 'battle'; say(tr('В атаку!'), 2); } }
  else if (sg && sg.bubT < -4 && Math.random() < dt * .3) { sg.bub = pickA(['Не отступать!', 'Кто побежит — сам зарублю!', 'Подкрепление будет! Наверное.', 'Держись, рядовой!']); sg.bubT = 3; }
  // орды всегда больше
  const lim = E && E.lo ? 24 : 34, want = Math.min(lim, Math.round(allies.length * 1.5 + 8 + W.t / 25));
  W.spawn = (W.spawn || 0) - dt; if (W.phase === 'battle' && orcs.length < want && W.spawn <= 0) { W.spawn = .5; const o = spawnOrc(rnd(64, 74)); if (Math.random() < .3) { o.bub = pickA(['Ррраа!', 'Мясо!', 'Хрясь!']); o.bubT = 2; } }
  W.reinf -= dt; if (W.reinf <= 0) { W.reinf = 75; for (let i = 0; i < 6; i++) N.push(mkN('ally', ALLY_P(), rnd(-8, 8), -22 - rnd(0, 3), 0, { st: 'fight', hp: 55 })); say(tr('Подкрепление! Аж шестеро.'), 3); }
  // убираем старые тела
  const dead = N.filter(o => o.dead >= 1); if (dead.length > 46) { const rm = dead[0]; N.splice(N.indexOf(rm), 1); }
  for (const o of N) {
    npcCommon(o, dt); if (o.dead) continue;
    if (o.kind === 'ally' && W.phase === 'wait') { const s = o.slot || [o.x, o.z]; o.x = lerp(o.x, s[0], 1 - Math.exp(-dt * 2)); o.z = lerp(o.z, s[1], 1 - Math.exp(-dt * 2)); o.ang = 0; o.spd = 0; continue; }
    if (o.kind === 'orc' && W.phase === 'wait') { o.ang = Math.PI; o.spd = .3; o.ph += dt * 2; if (o.z > 40) o.z -= dt * .8; continue; }
    o.retT = (o.retT || 0) - dt;
    if (o.retT <= 0 || !o.tgt || o.tgt.dead) { o.retT = .5; let b = null, bd = 1e9; const foes = o.kind === 'orc' ? allies : orcs; for (const q of foes) { const d = Math.hypot(q.x - o.x, q.z - o.z); if (d < bd) { bd = d; b = q; } } if (o.kind === 'orc') { const dp = Math.hypot(p.x - o.x, p.z - o.z) * (p.dead ? 1e9 : .85); if (dp < bd) { b = p; bd = dp; } } o.tgt = b; }
    const t = o.tgt; if (!t) { o.spd = 0; continue; }
    const dx = t.x - o.x, dz = t.z - o.z, d = Math.hypot(dx, dz) || 1, sp = o.kind === 'orc' ? 2.9 : 2.5;
    o.ang = Math.atan2(dx, dz);
    if (d > 1.3) { o.x += dx / d * sp * dt; o.z += dz / d * sp * dt; o.spd = 1.2; o.ph += dt * sp * 4; } else o.spd = 0;
    o.cd -= dt;
    if (d < 1.7 && o.cd <= 0) { o.cd = rnd(1.2, 2.0); o.atk = .001; o.hitT = .3; o.hitTgt = t; }
    if (o.hitT > 0) { o.hitT -= dt; if (o.hitT <= 0) { const q = o.hitTgt; if (q && !q.dead && Math.hypot(q.x - o.x, q.z - o.z) < 2.1) {
      if (q === p) { if (Math.random() < .7) hurt(rnd(14, 27), o, pickA(['Орочий топор. Первый день на войне.', 'Задавили числом. Как и всех.', 'Рядовой номер 4127. Похоронен в общей яме.'])); }
      else if (Math.random() < .6) { q.hp -= o.kind === 'orc' ? rnd(16, 28) : rnd(10, 20); q.flash = .25; if (q.hp <= 0) kill(q); }
    } } }
  }
  // не толпиться в одной точке
  for (let i = 0; i < N.length; i++) { const a = N[i]; if (a.dead) continue; for (let j = i + 1; j < N.length; j++) { const b = N[j]; if (b.dead) continue; const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz; if (d2 < .5 && d2 > 1e-6) { const d = Math.sqrt(d2), k = (.71 - d) / 2 / d; a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; } } }
  for (const o of N) if (!o.dead) collide(o, .3);
}
function jailStep(dt) {
  const J = G.jail; J.t -= dt;
  for (const o of G.npcs) { npcCommon(o, dt); if (o.rat) { o.rt = (o.rt || 0) - dt; if (o.rt < 0) { o.rt = rnd(1, 3); o.tx = rnd(.5, 4); o.tz = rnd(1.2, 4.6); } const dx = o.tx - o.x, dz = o.tz - o.z, d = Math.hypot(dx, dz); if (d > .1) { o.x += dx / d * 1.4 * dt; o.z += dz / d * 1.4 * dt; o.ang = Math.atan2(dx, dz); } } }
  if (J.t <= 0 && !G.ui) G.ui = { k: 'end', title: 'Конец', sub: 'Пять минут прошли. А там и двадцать лет. Ну а что ты сделаешь?', t: 0 };
}

/* ---------- автопилот (пока никто не играет) ---------- */
function aiInput(dt) {
  const A = G.ai || (G.ai = { t: 0, wp: [], goal: null, stuck: 0, lx: 0, lz: 0, crouch: false, think: 0 }), p = G.p, inp = { fw: 0, st: 0, turn: 0, run: false, atk: false, blk: false, act: false, eat: false, dig: 0 };
  A.t += dt; A.think -= dt;
  if (G.ui) {
    G.ui.ai = (G.ui.ai || 0) + dt;
    if (G.ui.k === 'shop' && G.ui.ai > 1.4) { const it = G.ui.items, m = p.money; if (G.ui.name === 'shop' && !G.ui.bought) { G.ui.bought = 1; if (!it[1].out && m >= it[1].price) it[1].act(); if (!it[2].out && p.money >= it[2].price && G.day < 3) it[2].act(); else if (!it[0].out && p.money >= it[0].price + 2) it[0].act(); } if (G.ui.ai > 2.6) G.ui = null; }
    if (G.ui && G.ui.k === 'choice' && G.ui.ai > 2.5) { const o = G.ui.opts[Math.random() < .6 ? 0 : 1]; G.ui = null; o.act(); }
    if (G.ui && G.ui.k === 'end' && G.ui.ai > 6) newGame();
    return inp;
  }
  if (G.sc === 'war') {
    let b = null, bd = 1e9; for (const o of G.npcs) if (o.kind === 'orc' && !o.dead) { const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < bd) { bd = d; b = o; } }
    if (G.war.phase === 'wait') { inp.yawTo = 0; return inp; }
    if (b) { inp.yawTo = Math.atan2(b.x - p.x, b.z - p.z); inp.fw = bd > 1.6 ? 1 : 0; inp.atk = bd < 2.2 && Math.abs(angD(p.yaw, inp.yawTo)) < .5 && Math.random() < .2; inp.blk = bd < 2.2 && p.limbs.torso < 50 && Math.random() < .5; }
    return inp;
  }
  if (G.sc === 'jail') { inp.yawTo = Math.PI + Math.sin(A.t * .2) * 1.2; return inp; }
  // цель
  if (!A.goal || (A.think <= 0 && !A.wp.length && A.goal.re)) { A.think = 3; A.goal = aiGoal(); A.wp = aiRoute(A.goal); if (G.sc === 'town') A.crouch = G.day >= 3 && Math.random() < .55; }
  inp.crouchSet = A.crouch;
  const g = A.goal; if (!g) return inp;
  const wp = A.wp.length ? A.wp[0] : g;
  const dx = wp.x - p.x, dz = wp.z - p.z, d = Math.hypot(dx, dz);
  if (A.wp.length && d < 1.2) { A.wp.shift(); return inp; }
  inp.yawTo = Math.atan2(dx, dz);
  if (d > (g.r || 1.1) || A.wp.length) inp.fw = Math.abs(angD(p.yaw, inp.yawTo)) < 1 ? 1 : .2;
  else {
    if (g.fx !== undefined) inp.yawTo = Math.atan2(g.fx - p.x, g.fz - p.z); else if (g.nx !== undefined) inp.yawTo = Math.atan2(-g.nx, -g.nz);
    if (g.wait) { g.wait -= dt; if (g.wait < 0) A.goal = null; } else if (Math.abs(angD(p.yaw, inp.yawTo)) < .3) { inp.act = true; A.goal = null; A.think = 1.2; }
  }
  inp.run = G.day >= 3 && !A.crouch && d > 6;
  // застрял — шаг в сторону
  if (Math.hypot(p.x - A.lx, p.z - A.lz) < .6 * dt && inp.fw > .5) A.stuck += dt; else A.stuck = Math.max(0, A.stuck - dt);
  A.lx = p.x; A.lz = p.z;
  if (A.stuck > 1.2) { inp.st = Math.sin(A.t * 3) > 0 ? 1 : -1; if (A.stuck > 3) { A.goal = null; A.stuck = 0; } }
  return inp;
}
function aiGoal() {
  const p = G.p, q = G.quest, SC = G.SC;
  if (G.sc === 'home') {
    if (!q.cook && p.inv.turnip > 0 && p.inv.stew === 0) return { x: SC.hearth.x + 1.2, z: SC.hearth.z, fx: SC.hearth.x, fz: SC.hearth.z, r: .45 };
    if (p.inv.stew > 0 && !q.eat) return { x: SC.table.x, z: SC.table.z - 1.2, fx: SC.table.x, fz: SC.table.z, r: .45 };
    if (q.eat && (G.hour >= 18 || p.energy < 45)) return { x: SC.bed.x - .4, z: SC.bed.z - 1.4, fx: SC.bed.x, fz: SC.bed.z, r: .45 };
    return { x: 4, z: 1.2, fx: 4, fz: 0, r: .45 };
  }
  const door = n => SC.doors.find(d => d.name === n);
  if (!q.buy && p.money >= 2) return Object.assign({ r: .6 }, door('shop'));
  if (!q.eat || G.hour >= 17 || p.energy < 40) return Object.assign({ r: .6 }, door('home'));
  if (G.day === 1) return { x: 1 + rnd(-2, 2), z: -1 + rnd(-2, 2), wait: 12, r: 1.5 };
  return Object.assign({ r: .6 }, door(pickA(['tavern', 'home'])));
}
function aiRoute(g) {
  if (!g || G.sc !== 'town') return [];
  const p = G.p, a = nearNode(p.x, p.z), b = nearNode(g.x, g.z), N = graph();
  const L = [N[a]].concat(gpath(a, b).map(i => N[i])).map(n => ({ x: n.x, z: n.z }));
  while (L.length > 1 && Math.hypot(L[1].x - p.x, L[1].z - p.z) < Math.hypot(L[1].x - L[0].x, L[1].z - L[0].z)) L.shift(); // уже прошли первый узел
  return L;
}

/* ---------- общий такт ---------- */
function step(dt) {
  const p = G.p; G.t += dt; G.fade = Math.min(1, G.fade + dt * 1.5); G.hint = Math.max(0, G.hint - dt);
  const inp = G.play ? inputFromKeys() : aiInput(dt);
  let closed = false;
  // окна поверх игры
  if (G.ui) {
    const U = G.ui; U.t += dt;
    if (U.k === 'anim' && U.t >= U.dur) { G.ui = null; U.done && U.done(); }
    else if (G.play && U.k === 'inv') { const L = invList(); if (inp.dig && L[inp.dig - 1]) L[inp.dig - 1].act(); else if (U.t > .2 && (inp.inv || inp.act || inp.atk || inp.esc || inp.fw || inp.st || inp.blk)) { G.ui = null; closed = true; } }
    else if (G.play && U.k === 'shop') { if (inp.dig && U.items[inp.dig - 1]) U.items[inp.dig - 1].act(); else if (U.t > .25 && (inp.act || inp.atk || inp.esc || inp.fw || inp.st || inp.blk)) { G.ui = null; closed = true; } }
    else if (G.play && U.k === 'choice') { if (inp.dig && U.opts[inp.dig - 1]) { G.ui = null; U.opts[inp.dig - 1].act(); } }
    else if (U.k === 'end' && ((G.play && U.t > 2 && inp.any) || U.t > (G.play ? 14 : 7))) newGame();
  }
  if (G.play && !G.ui && !closed && inp.inv && !G.p.dead) { invOpen(); closed = true; }
  if (!G.ui || G.ui.k === 'shop' || G.ui.k === 'inv') playerStep(dt, G.ui || closed ? { fw: 0, st: 0, turn: 0 } : inp); // в кадре закрытия E не должна снова открыть окно
  if (G.sc === 'town') townStep(dt); else if (G.sc === 'war') warStep(dt); else if (G.sc === 'jail') jailStep(dt); else for (const o of G.npcs) npcCommon(o, dt);
  // время и нужды
  if (G.sc === 'town' || G.sc === 'home') {
    const HS = G.play ? 25 : 11, dh = dt / HS; G.hour += dh;
    p.food -= dh * (p.sick ? 8 : 4.2); p.energy -= dh * 5.2;
    if (p.sick) p.limbs.torso -= dh * 5;
    if (p.food <= 0) { p.food = 0; p.limbs.torso -= dh * 7; if ((G.hungT = (G.hungT || 0) - dt) < 0) { G.hungT = 20; say(tr('Голод. Живот сводит.'), 3); } }
    if (p.limbs.torso <= 0 && !p.dead) die(p.sick ? 'Холера. Без отвара долго не протянешь.' : 'Умер от голода. Денег хватило на пару дней.');
    if ((p.energy <= 0 || G.hour >= 26) && !G.ui && !p.dead) { p.energy = 0; if (G.sc === 'home') { say(tr('Уснул прямо за столом.'), 4); nextDay(true); } else if (G.day >= 3) { say(tr('Ты отключился прямо на улице.'), 4); captured(null); } else { say(tr('Ты отключился прямо на улице. Проснулся без денег.'), 5); p.money = Math.floor(p.money / 2); nextDay(false); } }
  }
  p.energy = clamp(p.energy, 0, 100);
  // искры и частицы
  for (let i = G.fx.length - 1; i >= 0; i--) { const f = G.fx[i]; f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.vy -= 4 * dt; if (f.t > f.life) G.fx.splice(i, 1); }
  G.dmgFlash = Math.max(0, G.dmgFlash - dt * 1.2); G.beatFlash = Math.max(0, G.beatFlash - dt * 2);
  for (const m of G.msgs) m.t -= dt; G.msgs = G.msgs.filter(m => m.t > 0);
}

/* ================= квест дня: куда идти, метки, компас; сумка ================= */
// шаг задания: текст + цель в мире (точка для метки и компаса)
function questStep() {
  const p = G.p, q = G.quest, SC = G.SC; if (!SC || p.dead) return null;
  if (G.sc !== 'town' && G.sc !== 'home') return null;
  const door = n => { const d = SC.doors.find(o => o.name === n); return d ? { x: d.x - d.nx * .9, z: d.z - d.nz * .9, y: 2.9 } : null; };
  const at = (o, y) => o ? { x: o.x, z: o.z, y } : null;
  const late = G.hour >= 18 || p.energy < 45, noTurnip = p.inv.turnip < 1 && p.inv.stew < 1;
  if (G.ui && G.ui.k === 'shop' && G.ui.name === 'shop' && (!q.buy || noTurnip) && !q.cook) return { t: tr('Нажми 2 — купить репу (её варят дома)'), tgt: null };
  if (G.sc === 'town') {
    if (!q.cook && noTurnip) {
      const cheapest = Math.ceil(2 * PRICE(G.day));
      if (p.money < cheapest) return { t: tr('Денег на репу нет. Подработай: кузня или таверна'), tgt: door('smith') };
      return { t: tr('Иди в лавку тётки Мавры — купи репу'), tgt: door('shop') };
    }
    if (!q.eat) return { t: tr(q.cook ? 'Иди домой — поешь за столом' : 'Иди домой — свари похлёбку'), tgt: door('home') };
    if (late) return { t: tr('Иди домой спать'), tgt: door('home') };
    return { t: tr('Задание дня выполнено. После 18:00 — домой спать'), tgt: null };
  }
  const out = SC.doors.find(o => o.name === 'out'), outT = out ? { x: out.x, z: out.z - .7, y: 2.2 } : null;
  if (!q.cook && noTurnip) return { t: tr('Варить нечего. Выйди на улицу — в лавку за репой'), tgt: outT };
  if (!q.cook) return { t: tr('Подойди к очагу и нажми E — свари похлёбку'), tgt: at(SC.hearth, 1.5) };
  if (!q.eat) return { t: tr('Подойди к столу и нажми E — поешь'), tgt: at(SC.table, 1.2) };
  if (late) return { t: tr('Подойди к кровати и нажми E — спать'), tgt: at(SC.bed, 1.1) };
  return { t: tr('Задание дня выполнено. После 18:00 — спать в кровати'), tgt: outT };
}
// метка над целью, стрелка у края экрана и компас вверху
function questDraw(x, w, h, fs) {
  const Q = questStep(); G.qs = Q; if (!Q) return;
  // строка шага под списком задания
  x.font = `700 ${fs * .9 | 0}px system-ui,sans-serif`; const tw = x.measureText('▶ ' + Q.t).width + fs;
  x.fillStyle = 'rgba(40,28,8,.72)'; rr(x, fs * .4, fs * 6.1, tw, fs * 1.45, fs * .35); x.fill(); x.strokeStyle = 'rgba(240,200,96,.8)'; x.lineWidth = 1.5; x.stroke();
  x.fillStyle = '#ffe08a'; x.fillText('▶ ' + Q.t, fs * .9, fs * 7.1);
  if (!Q.tgt || G.ui) return;
  const C = CAM, T = Q.tgt, p = G.p, dist = Math.hypot(T.x - p.x, T.z - p.z), bob = Math.sin(G.t * 4) * fs * .3;
  const rz = rzOf(T.x, T.z), q = rz > NEAR ? P3(T.x, T.y, T.z) : null;
  const ang = angD(p.yaw, Math.atan2(T.x - p.x, T.z - p.z)); // >0 — цель справа
  // компас
  const cw = Math.min(w * .36, fs * 18), cx = w / 2, cy = fs * 1.25;
  x.fillStyle = 'rgba(0,0,0,.42)'; rr(x, cx - cw / 2, cy - fs * .55, cw, fs * 1.1, fs * .5); x.fill();
  x.strokeStyle = 'rgba(255,244,220,.35)'; x.lineWidth = 1; for (let k = -4; k <= 4; k++) { const tx = cx + k * cw / 9; x.beginPath(); x.moveTo(tx, cy - fs * .2); x.lineTo(tx, cy + fs * .2); x.stroke(); }
  const kx = cx + clamp(ang / (Math.PI * .75), -1, 1) * (cw / 2 - fs * .6);
  x.fillStyle = '#ffd040'; x.beginPath(); x.moveTo(kx, cy + fs * .5); x.lineTo(kx - fs * .45, cy - fs * .35); x.lineTo(kx + fs * .45, cy - fs * .35); x.closePath(); x.fill();
  x.font = `700 ${fs * .7 | 0}px system-ui,sans-serif`; x.textAlign = 'center'; x.fillStyle = '#fff4dc'; x.fillText(tl('{0} м', Math.round(dist)), cx, cy + fs * 1.35); x.textAlign = 'left';
  if (dist < 1.6) return;
  if (q && q[0] > fs && q[0] < w - fs && q[1] > fs * 2.5 && q[1] < h * .8) { // метка над целью
    const mx = q[0], my = q[1] - fs * 1.2 + bob, s = fs * Math.max(.7, Math.min(1.4, 6 / Math.max(1, dist)) );
    x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.moveTo(mx, my + s * 1.15); x.lineTo(mx - s * .8, my - s * .1); x.lineTo(mx + s * .8, my - s * .1); x.closePath(); x.fill();
    x.fillStyle = '#ffd040'; x.beginPath(); x.moveTo(mx, my + s); x.lineTo(mx - s * .7, my - s * .2); x.lineTo(mx + s * .7, my - s * .2); x.closePath(); x.fill(); x.strokeStyle = '#7a4a10'; x.lineWidth = 2; x.stroke();
    x.fillStyle = '#3a2408'; x.font = `900 ${s * .8 | 0}px system-ui,sans-serif`; x.textAlign = 'center'; x.fillText('!', mx, my + s * .35); x.textAlign = 'left';
  } else { // стрелка у края
    const sd = ang >= 0 ? 1 : -1, ax = sd > 0 ? w - fs * 1.6 : fs * 1.6, ay = h * .45 + bob;
    x.fillStyle = 'rgba(0,0,0,.4)'; x.beginPath(); x.arc(ax, ay, fs * 1.2, 0, TAU); x.fill();
    x.fillStyle = '#ffd040'; x.beginPath(); x.moveTo(ax + sd * fs * .8, ay); x.lineTo(ax - sd * fs * .4, ay - fs * .7); x.lineTo(ax - sd * fs * .4, ay + fs * .7); x.closePath(); x.fill();
  }
}
// сумка: что есть и что с этим можно сделать (цифра — использовать)
function invList() {
  const p = G.p, L = [];
  const eat = (k, n, msg) => () => { if (p.inv[k] < 1) return; p.inv[k]--; addFood(n); say(tr(msg), 2.2); snd('plop'); };
  if (p.inv.bread) L.push({ t: tr('Хлеб') + ' ×' + p.inv.bread, r: tr('съесть'), act: eat('bread', 25, 'Сжевал хлеб на ходу.') });
  if (p.inv.apple) L.push({ t: tr('Яблоко') + ' ×' + p.inv.apple, r: tr('съесть'), act: eat('apple', 10, 'Хрум. Яблоко.') });
  if (p.inv.turnip) L.push({ t: tr('Репа') + ' ×' + p.inv.turnip, r: tr('варить дома'), act: () => say(tr('Репу варят дома в очаге.'), 2.5) });
  if (p.inv.meat) L.push({ t: tr('Солонина') + ' ×' + p.inv.meat, r: tr('варить дома'), act: () => say(tr('Солонину варят дома вместе с репой.'), 2.5) });
  if (p.inv.stew) L.push({ t: tr('Похлёбка'), r: tr('есть дома за столом'), act: () => say(tr('Похлёбку едят дома за столом.'), 2.5) });
  for (const [k, n] of [['bandage', 'Бинт (лечит рану)'], ['splint', 'Лубок (вправить конечность)'], ['cure', 'Отвар от хвори'], ['tonic', 'Бодрящий настой']]) if (p.inv[k]) L.push({ t: tr(n) + ' ×' + p.inv[k], r: tr('использовать'), act: () => useItem(k) });
  if (p.ring) L.push({ t: tr('Мамино кольцо'), r: tr('можно продать в кузне'), act: () => say(tr('Кузнец купит кольцо за 10 медяков.'), 2.5) });
  return L;
}
function invOpen() { G.ui = { k: 'inv', t: 0 }; snd('click'); }
function invDraw(x, w, h) {
  const p = G.p, L = invList(), sword = p.crip.ra && p.crip.la ? tr('меч не удержать') : p.crip.ra ? tr('меч в левой руке') : tr('меч в правой руке');
  const rows = L.slice(0, 6).map((it, i) => ({ t: (i + 1) + ' — ' + it.t, r: it.r }));
  if (!rows.length) rows.push({ t: tr('Пусто. Еду покупают в лавке тётки Мавры.'), dim: 1 });
  panel(x, w, h, tr('Сумка'), tl('Деньги: {0} мед. · Оружие: {1}', p.money, sword), rows, tr('1–6 — использовать · Q, I или Tab — закрыть'));
}

/* ================= картинка: небо, руки, окна, интерфейс ================= */
function hourToT(h) { h = ((h % 24) + 24) % 24; const K = [[0, .84], [5, .93], [6, .96], [7, 1], [12, 1.25], [17, 1.5], [19, 1.6], [20, 1.66], [21, 1.72], [22, 1.78], [24, 1.84]]; let i = 0; while (i < K.length - 2 && K[i + 1][0] <= h) i++; const a = K[i], b = K[i + 1]; return lerp(a[1], b[1], (h - a[0]) / (b[0] - a[0])) % 1; }
let CLOUDS = null, STARS = null;
function skyInit() { const r = rng(91); CLOUDS = []; for (let i = 0; i < 5; i++) CLOUDS.push(cloudSpr(r)); STARS = strip(6, 1600, 400, (x, W, H, r) => { for (let i = 0; i < 600; i++) { const b = Math.pow(r(), 3); x.fillStyle = `rgba(255,255,255,${(.25 + b * .75).toFixed(2)})`; x.fillRect(r() * W, r() * H, b > .7 ? 2 : 1.1, b > .7 ? 2 : 1.1); } }); }
function skyDraw(x, c, D, ov, smoke) { // рисуется в режиме destination-over: первое — сверху
  const w = c.w, hor = c.hor;
  if (CLOUDS) for (let j = 0; j < 5 + (ov > .3 ? 3 : 0); j++) { const rr2 = rng(hash(j, 51)), cl = CLOUDS[j % CLOUDS.length], cw = w * (.3 + rr2() * .3) * (1 + ov * .6), ch = cw * cl[0].height / cl[0].width, az = rr2() * 4 - 2 + G.t * .004 * (1 + rr2()), px = w / 2 + ((((az - c.yaw) + 2.5) % 5 + 5) % 5 - 2.5) * c.F - cw / 2, py = hor * (.05 + rr2() * .4); drawCloud(x, cl, D, px, py, cw, ch, .8); }
  if (smoke) for (const [az, k] of [[.9, 1], [-2.2, .8]]) { const sx = w / 2 + angD(c.yaw, az) * c.F; if (sx < -w * .3 || sx > w * 1.3) continue; for (let i = 0; i < 9; i++) { const yy = hor - i * hor * .09, rad = w * (.015 + i * .012) * k, ox = Math.sin(G.t * .3 + i) * w * .01 + i * w * .012; x.fillStyle = `rgba(40,36,34,${(.5 - i * .045).toFixed(3)})`; x.beginPath(); x.arc(sx + ox, yy, rad, 0, TAU); x.fill(); } }
  if (ov > .02) { x.fillStyle = `rgba(120,126,134,${(ov * .7).toFixed(3)})`; x.fillRect(0, 0, w, hor + 8); }
  const sunUp = D.sun > -.08, sx = w / 2 + angD(c.yaw, .32) * c.F;
  if (sunUp) { const sy = hor - D.sun * c.F * .9, rad = w * .03, warm = clamp(1 - D.sun * 2.2, 0, 1), sc = mix([255, 250, 230], [255, 160, 80], warm); const g = x.createRadialGradient(sx, sy, 0, sx, sy, rad * 7); g.addColorStop(0, rgb(sc, 1)); g.addColorStop(.15, rgb(sc, .9)); g.addColorStop(.2, rgb(sc, .35)); g.addColorStop(1, rgb(sc, 0)); x.fillStyle = g; x.fillRect(sx - rad * 8, sy - rad * 8, rad * 16, rad * 16); }
  else { const mx = w / 2 + angD(c.yaw, -.3) * c.F, my = hor * .3, rad = w * .018, g = x.createRadialGradient(mx, my, 0, mx, my, rad * 6); g.addColorStop(0, 'rgba(240,244,255,1)'); g.addColorStop(.16, 'rgba(230,236,255,.95)'); g.addColorStop(.2, 'rgba(200,215,255,.25)'); g.addColorStop(1, 'rgba(160,180,255,0)'); x.globalAlpha = clamp(D.stars * 1.2, 0, 1); x.fillStyle = g; x.fillRect(mx - rad * 6, my - rad * 6, rad * 12, rad * 12); x.globalAlpha = 1; }
  if (D.stars > .02 && STARS) { x.globalAlpha = D.stars * (1 - ov * .8); const sw = STARS.width * w / 1200, sh = STARS.height * w / 1200, off = ((-(c.yaw * c.F * .9)) % sw + sw) % sw; for (let k = -1; k < 2; k++) x.drawImage(STARS, off + k * sw, 0, sw, Math.min(sh, hor)); x.globalAlpha = 1; }
  const g = x.createLinearGradient(0, 0, 0, hor); g.addColorStop(0, rgb(D.top)); g.addColorStop(.65, rgb(D.mid)); g.addColorStop(1, rgb(D.hor));
  x.fillStyle = g; x.fillRect(0, 0, w, hor + 8);
}

/* ---------- руки от первого лица ---------- */
const SKIN = hx('#e2b48c'), SLEEVE = hx('#6a5a44');
function armDraw(x, ax, ay, hx2, hy2, s, cr, side, t) {
  // ax,ay — у края экрана (плечо), hx2,hy2 — кисть. Рукав и предплечье — сужающиеся формы с тенью и контуром
  if (cr) { hx2 += Math.sin(t * 31) * s * .006; hy2 += Math.sin(t * 23) * s * .004; }
  const sleeve = cr ? mix(SLEEVE, [90, 90, 90], .3) : SLEEVE, skin = cr ? mix(SKIN, [150, 150, 140], .35) : SKIN;
  const dx = hx2 - ax, dy = hy2 - ay, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  const P = (u, wd) => [ax + dx * u + nx * wd, ay + dy * u + ny * wd];
  const quad = (u0, w0, u1, w1, fill) => { const a = P(u0, w0), b = P(u1, w1), c = P(u1, -w1), d = P(u0, -w0); x.fillStyle = fill; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.lineTo(c[0], c[1]); x.lineTo(d[0], d[1]); x.closePath(); x.fill(); x.stroke(); };
  x.lineJoin = 'round'; x.strokeStyle = 'rgba(30,20,14,.55)'; x.lineWidth = Math.max(1, s * .008);
  // предплечье (кожа) под манжетой
  const gS = x.createLinearGradient(...P(.6, s * .07), ...P(.6, -s * .07)); gS.addColorStop(0, rgb(shade(skin, .12))); gS.addColorStop(1, rgb(shade(skin, -.22))); quad(.56, s * .068, .97, s * .056, gS);
  // рукав: светлая сторона и складки
  const gR = x.createLinearGradient(...P(.3, s * .12), ...P(.3, -s * .12)); gR.addColorStop(0, rgb(shade(sleeve, .12))); gR.addColorStop(.6, rgb(shade(sleeve, -.12))); gR.addColorStop(1, rgb(shade(sleeve, -.32))); quad(-.05, s * .125, .6, s * .092, gR);
  x.strokeStyle = rgb(shade(sleeve, -.4), .5); for (const u of [.22, .36]) { const a = P(u, s * .08), b = P(u + .05, -s * .06); x.beginPath(); x.moveTo(a[0], a[1]); x.quadraticCurveTo(...P(u + .05, s * .01), b[0], b[1]); x.stroke(); }
  // манжета
  x.strokeStyle = 'rgba(30,20,14,.55)'; quad(.55, s * .1, .62, s * .095, rgb(shade(sleeve, -.05)));
  x.fillStyle = 'rgba(255,240,210,.18)'; { const a = P(.555, s * .09), b = P(.6, s * .085); x.fillRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]) + 1, Math.abs(b[1] - a[1]) + 1); }
  // кулак
  x.save(); x.translate(hx2, hy2); x.rotate(Math.atan2(uy, ux));
  const gH = x.createLinearGradient(0, -s * .08, 0, s * .08); gH.addColorStop(0, rgb(shade(skin, .1))); gH.addColorStop(1, rgb(shade(skin, -.25))); x.fillStyle = gH;
  x.beginPath(); x.ellipse(0, 0, s * .085, s * .075, 0, 0, TAU); x.fill(); x.stroke();
  x.strokeStyle = rgb(shade(skin, -.4), .6); x.lineWidth = Math.max(1, s * .006); for (let i = 0; i < 3; i++) { x.beginPath(); x.arc(s * (.02 + i * .022), 0, s * .06, -.5, .5); x.stroke(); }
  x.fillStyle = rgb(shade(skin, -.08)); x.beginPath(); x.ellipse(-s * .03, -s * .055, s * .04, s * .022, .3, 0, TAU); x.fill(); // большой палец
  x.restore();
  if (cr) { // бинты и мультяшное пятнышко
    x.strokeStyle = '#efe8da'; x.lineWidth = s * .05; for (let i = 0; i < 4; i++) { const u = .58 + i * .1; x.beginPath(); x.moveTo(...P(u - .02, s * .085)); x.lineTo(...P(u + .02, -s * .085)); x.stroke(); }
    x.fillStyle = '#c83a3a'; x.beginPath(); x.ellipse(...P(.75, 0), s * .025, s * .018, 0, 0, TAU); x.fill();
  }
}
function swordDraw(x, hx2, hy2, s, ang) {
  x.save(); x.translate(hx2, hy2); x.rotate(ang); x.translate(0, -s * .08); x.lineJoin = 'round'; // кулак обхватывает середину рукояти
  const ol = 'rgba(25,20,16,.6)'; x.strokeStyle = ol; x.lineWidth = Math.max(1, s * .006);
  // клинок: долы, скосы, блик
  const g = x.createLinearGradient(-s * .04, 0, s * .04, 0); g.addColorStop(0, '#f4f7fa'); g.addColorStop(.48, '#c4ccd4'); g.addColorStop(.52, '#9aa3ac'); g.addColorStop(1, '#6c747c'); x.fillStyle = g;
  x.beginPath(); x.moveTo(-s * .036, -s * .05); x.lineTo(s * .036, -s * .05); x.lineTo(s * .03, -s * .9); x.lineTo(0, -s * 1.02); x.lineTo(-s * .03, -s * .9); x.closePath(); x.fill(); x.stroke();
  x.fillStyle = 'rgba(70,80,90,.45)'; x.fillRect(-s * .007, -s * .78, s * .014, s * .7); // дол
  x.fillStyle = 'rgba(255,255,255,.55)'; x.beginPath(); x.moveTo(-s * .03, -s * .06); x.lineTo(-s * .022, -s * .06); x.lineTo(-s * .019, -s * .88); x.lineTo(-s * .026, -s * .88); x.fill();
  // рукоять в коже с обмоткой
  x.fillStyle = '#4a3020'; x.beginPath(); x.rect(-s * .024, -s * .02, s * .048, s * .2); x.fill(); x.stroke();
  x.strokeStyle = 'rgba(20,12,6,.6)'; for (let i = 0; i < 6; i++) { const y = s * (.0 + i * .03); x.beginPath(); x.moveTo(-s * .024, y); x.lineTo(s * .024, y + s * .018); x.stroke(); }
  // гарда — выгнутая, с латунными концами
  x.strokeStyle = ol; const gg = x.createLinearGradient(0, -s * .07, 0, -s * .02); gg.addColorStop(0, '#d8b060'); gg.addColorStop(1, '#7a5a24'); x.fillStyle = gg;
  x.beginPath(); x.moveTo(-s * .13, -s * .075); x.quadraticCurveTo(0, -s * .03, s * .13, -s * .075); x.lineTo(s * .13, -s * .045); x.quadraticCurveTo(0, -s * .0, -s * .13, -s * .045); x.closePath(); x.fill(); x.stroke();
  for (const sx of [-1, 1]) { x.beginPath(); x.arc(sx * s * .13, -s * .06, s * .018, 0, TAU); x.fill(); x.stroke(); }
  // навершие
  x.beginPath(); x.arc(0, s * .2, s * .03, 0, TAU); x.fill(); x.stroke();
  x.restore();
}
function handsDraw(x, w, h) {
  const p = G.p; if (p.dead) return;
  const s = h * .55, t = G.t, bob = Math.sin(p.bob) * h * .008, cr = !!p.crip.ra, cl = !!p.crip.la, both = cr && cl;
  const swordR = !cr, swordL = cr && !cl;
  // удар: дуга справа налево
  const a = p.atk, dbl = p.dbl;
  const sw = k => k <= 0 ? 0 : k < .3 ? -k / .3 : (k - .3) / .7; // -1 замах, 0..1 удар
  let ph = 0; if (a > 0) ph = dbl ? (a < .55 ? sw(a / .55) : sw((a - .55) / .45)) : sw(a);
  // правая рука
  let rhx = w * .76 + bob, rhy = h * .9 - bob, rang = -.45;
  if (swordR && a > 0) { if (ph < 0) { rhx = w * .8; rhy = h * (.78 + ph * .12); rang = -.45 + ph * .5; } else { rhx = lerp(w * .8, w * .42, ph); rhy = lerp(h * .68, h * .95, ph); rang = lerp(-.95, -2.3, ph); } }
  let lhx = w * .22 - bob, lhy = h * (swordL ? .9 : .94) + bob, lang = .45;
  if (p.blk && !cl) { lhx = w * .4; lhy = h * .78; }
  if (swordL && a > 0) { if (ph < 0) { lhx = w * .2; lhy = h * (.8 + ph * .12); lang = .45 - ph * .5; } else { lhx = lerp(w * .2, w * .6, ph); lhy = lerp(h * .68, h * .95, ph); lang = lerp(.95, 2.3, ph); } }
  if (both && a > 0) { const k = Math.sin(clamp(a, 0, 1) * Math.PI); x.fillStyle = '#2b211a'; x.beginPath(); x.ellipse(w * .5, h * (1.15 - k * .35), h * .14, h * .1, 0, 0, TAU); x.fill(); x.fillStyle = '#4a3a2c'; x.fillRect(w * .5 - h * .06, h * (1.15 - k * .35), h * .12, h * .4); }
  // искалеченная рука — на перевязи поперёк низа экрана, дрожит, в бинтах
  const sling = (sd) => { const E2 = sd > 0 ? w * 1.03 : -w * .03, hx3 = sd > 0 ? w * .63 : w * .37, hy3 = h * .9 + bob;
    x.fillStyle = '#cbbd9e'; x.beginPath(); x.moveTo(E2, h * .8); x.quadraticCurveTo(hx3 + sd * w * .1, h * 1.04, hx3 - sd * w * .02, h * .97); x.lineTo(E2, h * 1.03); x.closePath(); x.fill();
    x.strokeStyle = 'rgba(110,95,75,.7)'; x.lineWidth = h * .004; x.stroke();
    armDraw(x, sd > 0 ? w * 1.08 : -w * .08, h * .84 + bob, hx3, hy3, s, true, sd, t);
    x.strokeStyle = '#cbbd9e'; x.lineWidth = h * .03; x.beginPath(); x.moveTo(E2, h * .7); x.lineTo(lerp(hx3, E2, .45), h * .88); x.stroke(); };
  // левая
  if (swordL) swordDraw(x, lhx, lhy, s, lang);
  if (cl) sling(-1); else armDraw(x, w * .08, h * 1.1, lhx, lhy, s, false, -1, t);
  if (p.blk && !cl && !swordL) { x.fillStyle = 'rgba(255,255,255,.12)'; x.beginPath(); x.ellipse(lhx, lhy - s * .05, s * .3, s * .1, -.2, 0, TAU); x.fill(); }
  if (swordR) swordDraw(x, rhx, rhy, s, rang);
  if (cr) sling(1); else armDraw(x, w * .95, h * 1.1, rhx, rhy, s, false, 1, t);
  if (a > 0 && ph > .05 && ph < .8 && !both) { x.strokeStyle = `rgba(255,255,255,${(.35 * (1 - ph)).toFixed(3)})`; x.lineWidth = h * .02; x.beginPath(); x.arc(w * .6, h * 1.1, h * .55, -2.4 + ph * .3, -1.0 + ph * .6); x.stroke(); }
  if (p.dbl && a > .55 && a < .9) { x.fillStyle = 'rgba(255,220,100,.8)'; x.font = `800 ${h * .05 | 0}px system-ui,sans-serif`; x.textAlign = 'center'; x.fillText('×2', w * .5, h * .42); x.textAlign = 'left'; }
}
/* ---------- анимации: готовка, еда, сон, повозка ---------- */
function animDraw(x, w, h, U) {
  const k = clamp(U.t / U.dur, 0, 1), s = h;
  if (U.type === 'cook') {
    x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h * .86;
    x.fillStyle = '#1e1e1e'; x.beginPath(); x.ellipse(cx, cy + h * .08, w * .36, h * .26, 0, 0, TAU); x.fill();
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, w * .3); g.addColorStop(0, U.meat ? '#b8743a' : '#c8a050'); g.addColorStop(1, U.meat ? '#6a3a1a' : '#7a6028'); x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy, w * .3, h * .13, 0, 0, TAU); x.fill();
    for (let i = 0; i < 9; i++) { const a = G.t * 1.3 + i * 1.7, rr2 = w * (.05 + (i % 4) * .05); x.fillStyle = i % 3 ? '#e0c070' : (U.meat ? '#8a3a2a' : '#f0e0a0'); x.beginPath(); x.ellipse(cx + Math.cos(a) * rr2, cy + Math.sin(a) * rr2 * .4, w * .018, h * .012, a, 0, TAU); x.fill(); }
    for (let i = 0; i < 6; i++) { const ph = (G.t * .5 + i / 6) % 1; x.fillStyle = `rgba(255,255,255,${(.18 * (1 - ph)).toFixed(3)})`; x.beginPath(); x.arc(cx + Math.sin(i * 2 + G.t) * w * .12, cy - ph * h * .5, w * (.03 + ph * .05), 0, TAU); x.fill(); }
    const la = G.t * 3.2, lx = cx + Math.cos(la) * w * .13, ly = cy + Math.sin(la) * h * .05;
    x.strokeStyle = '#8a6a3a'; x.lineWidth = h * .025; x.lineCap = 'round'; x.beginPath(); x.moveTo(lx, ly); x.lineTo(lx + w * .14, ly - h * .38); x.stroke();
    armDraw(x, w * 1.02, h * 1.05, lx + w * .12, ly - h * .32, h * .55, !!G.p.crip.ra, 1, G.t);
    label(x, w, h, tr(U.meat ? 'Варишь похлёбку с солониной… опять.' : 'Варишь пустую похлёбку из репы… опять.'));
  } else if (U.type === 'eat') {
    x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#6a4a2c'; x.fillRect(0, h * .8, w, h * .2); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, h * .8, w, h * .015);
    const cx = w * .5, cy = h * .86, n = U.bread ? 4 : 5, ph = (k * n) % 1, left = 1 - k;
    if (U.bread) {
      const up = Math.sin(ph * Math.PI), bx = lerp(w * .6, w * .52, up), by = lerp(h * .9, h * .2, up), sc2 = lerp(1, 2.4, up) * (.4 + left * .6);
      x.fillStyle = '#c88a40'; x.beginPath(); x.ellipse(bx, by, w * .09 * sc2, h * .06 * sc2, -.3, 0, TAU); x.fill(); x.strokeStyle = '#8a5a20'; x.lineWidth = 3; x.stroke();
      armDraw(x, w * .95, h * 1.1, bx + w * .05, by + h * .05, h * .55, false, 1, G.t);
    } else {
      x.fillStyle = '#8a6a44'; x.beginPath(); x.ellipse(cx, cy, w * .22, h * .11, 0, 0, TAU); x.fill(); x.fillStyle = '#5a3e24'; x.beginPath(); x.ellipse(cx, cy - h * .015, w * .19, h * .08, 0, 0, TAU); x.fill();
      x.fillStyle = U.rich ? '#b8743a' : '#c8a050'; x.beginPath(); x.ellipse(cx, cy - h * .01 + (1 - left) * h * .03, w * .17 * (.4 + left * .6), h * .065 * (.4 + left * .6), 0, 0, TAU); x.fill();
      armDraw(x, w * .05, h * 1.1, cx - w * .2, cy + h * .02, h * .55, !!G.p.crip.la, -1, G.t);
      const up = Math.sin(ph * Math.PI), sx = lerp(cx + w * .05, w * .5, up), sy = lerp(cy - h * .02, h * .08, up), sc2 = lerp(1, 2.6, up);
      x.strokeStyle = '#9a7a4a'; x.lineWidth = h * .018 * sc2; x.lineCap = 'round'; x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + w * .1 * sc2, sy + h * .12 * sc2); x.stroke();
      x.fillStyle = '#9a7a4a'; x.beginPath(); x.ellipse(sx, sy, w * .025 * sc2, h * .018 * sc2, -.4, 0, TAU); x.fill(); if (up < .9) { x.fillStyle = U.rich ? '#b8743a' : '#c8a050'; x.beginPath(); x.ellipse(sx, sy - h * .004 * sc2, w * .018 * sc2, h * .011 * sc2, -.4, 0, TAU); x.fill(); }
      armDraw(x, w * .98, h * 1.12, sx + w * .1 * sc2, sy + h * .12 * sc2, h * .55, !!G.p.crip.ra, 1, G.t);
    }
    if (ph > .45 && ph < .6) { x.fillStyle = 'rgba(255,255,255,.85)'; x.font = `700 ${h * .04 | 0}px system-ui,sans-serif`; x.textAlign = 'center'; x.fillText(tr('ням'), w * .5 + Math.sin(k * 40) * w * .05, h * .3); x.textAlign = 'left'; }
    label(x, w, h, tr(U.bread ? 'Жуёшь сухой хлеб.' : 'Ешь дома. Похлёбка как вчера.'));
  } else if (U.type === 'sleep') {
    x.fillStyle = `rgba(0,0,0,${Math.min(1, k * 2.5).toFixed(3)})`; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(200,210,255,.8)'; x.font = `700 ${h * .06 | 0}px system-ui,sans-serif`; x.textAlign = 'center';
    for (let i = 0; i < 3; i++) { const ph = (k * 3 + i / 3) % 1; x.globalAlpha = 1 - ph; x.fillText('z', w * .5 + ph * w * .1, h * .55 - ph * h * .2 - i * 4); }
    x.globalAlpha = 1; x.font = `600 ${h * .04 | 0}px system-ui,sans-serif`; x.fillText(tr('Ночь…'), w / 2, h * .7); x.textAlign = 'left';
  } else if (U.type === 'work') {
    x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(0, 0, w, h);
    const hx3 = w * .5, hy3 = h * .6 + Math.abs(Math.sin(G.t * 6)) * -h * .12; x.fillStyle = '#4a4e54'; x.fillRect(hx3 - w * .05, hy3 - h * .03, w * .1, h * .06); x.strokeStyle = '#6a4a2a'; x.lineWidth = h * .02; x.beginPath(); x.moveTo(hx3, hy3); x.lineTo(hx3 + w * .1, hy3 + h * .25); x.stroke();
    label(x, w, h, tr('Работаешь. Время идёт, силы уходят.'));
    x.fillStyle = '#c9a040'; x.fillRect(w * .3, h * .82, w * .4 * k, h * .015);
  } else if (U.type === 'cart' || U.type === 'jailgo') {
    x.fillStyle = '#0a0806'; x.fillRect(0, 0, w, h);
    if (U.type === 'cart') { const sway = Math.sin(G.t * 5) * h * .01; x.fillStyle = '#2a1e14'; x.fillRect(w * .1, h * .55 + sway, w * .8, h * .08); for (let i = 0; i < 6; i++) { x.save(); x.translate(w * (.18 + i * .13), h * .55 + sway); x.scale(h * .14, h * .14); drawMan(x, i === 2 ? citP(false) : ALLY_P(), 0, 1, { ph: 0, spd: 0, kneel: 1 }, 30); x.restore(); } x.strokeStyle = '#2a1e14'; x.lineWidth = h * .015; for (const cx of [w * .25, w * .75]) { x.beginPath(); x.arc(cx, h * .7 + sway, h * .07, G.t * 4, G.t * 4 + 5); x.stroke(); } }
    x.fillStyle = '#e8dcc0'; x.font = `600 ${h * .045 | 0}px system-ui,sans-serif`; x.textAlign = 'center';
    x.fillText(tr(U.type === 'cart' ? 'Тебя везут на фронт. Рядом плачет пекарь.' : 'Решётка лязгнула.'), w / 2, h * .32); x.textAlign = 'left';
  }
}
function label(x, w, h, t) { const fs = Math.max(10, h * .035 | 0); x.font = `600 ${fs}px system-ui,sans-serif`; x.textAlign = 'center'; x.fillStyle = 'rgba(0,0,0,.5)'; const tw = x.measureText(t).width + fs * 2; x.fillRect(w / 2 - tw / 2, h * .1 - fs * 1.1, tw, fs * 1.7); x.fillStyle = '#fff4dc'; x.fillText(t, w / 2, h * .1); x.textAlign = 'left'; }
function panel(x, w, h, title, line, rows, foot, red) {
  const fs = Math.max(10, h * .032 | 0), pw = Math.min(w * .8, fs * 30), ph = fs * (5 + rows.length * 1.6), px = (w - pw) / 2, py = (h - ph) / 2;
  x.fillStyle = 'rgba(10,8,6,.55)'; x.fillRect(0, 0, w, h);
  x.fillStyle = red ? '#2a1010' : '#2a2016'; rr(x, px, py, pw, ph, fs * .6); x.fill(); x.strokeStyle = red ? '#a02a24' : '#c9a040'; x.lineWidth = 2; x.stroke();
  x.fillStyle = red ? '#ff8a70' : '#f0d890'; x.font = `800 ${fs * 1.2 | 0}px Georgia,serif`; x.fillText(title, px + fs, py + fs * 1.6);
  x.fillStyle = '#d8cbb0'; x.font = `italic ${fs * .85 | 0}px Georgia,serif`; x.fillText(line, px + fs, py + fs * 2.8);
  x.font = `600 ${fs}px system-ui,sans-serif`;
  rows.forEach((r2, i) => { const y = py + fs * (4.4 + i * 1.6); x.fillStyle = r2.dim ? 'rgba(220,210,190,.4)' : '#fff4dc'; x.fillText(r2.t, px + fs, y); if (r2.r) { x.textAlign = 'right'; x.fillStyle = r2.dim ? 'rgba(220,210,190,.4)' : '#f0c860'; x.fillText(r2.r, px + pw - fs, y); x.textAlign = 'left'; } });
  if (foot) { x.fillStyle = 'rgba(216,203,176,.7)'; x.font = `${fs * .8 | 0}px system-ui,sans-serif`; x.fillText(foot, px + fs, py + ph - fs * .7); }
}
function uiDraw(x, w, h) {
  const U = G.ui; if (!U) return;
  if (U.k === 'anim') animDraw(x, w, h, U);
  else if (U.k === 'shop') panel(x, w, h, U.title, tr(U.line), U.items.map((it, i) => ({ t: (i + 1) + ' — ' + tr(it.label), r: it.out ? tr('нет') : it.price ? tl('{0} мед.', it.price) : '', dim: it.out })), tl('Денег: {0} мед. · 1–5 — выбрать · E — выйти', G.p.money));
  else if (U.k === 'inv') invDraw(x, w, h);
  else if (U.k === 'choice') panel(x, w, h, tr(U.title), tr(U.line), U.opts.map(o => ({ t: tr(o.label) })), tr('Нажми 1 или 2'), true);
  else if (U.k === 'end') {
    const a = Math.min(1, U.t * .8); x.fillStyle = `rgba(${U.dead ? '40,6,6' : '6,6,10'},${(a * .85).toFixed(3)})`; x.fillRect(0, 0, w, h);
    x.globalAlpha = a; x.textAlign = 'center'; const fs = Math.max(12, h * .07 | 0);
    x.fillStyle = U.dead ? '#ff6a50' : '#e8dcc0'; x.font = `800 ${fs}px Georgia,serif`; x.fillText(tr(U.title), w / 2, h * .4);
    x.fillStyle = '#e8dcc0'; x.font = `italic ${fs * .38 | 0}px Georgia,serif`; x.fillText(tr(U.sub), w / 2, h * .5);
    x.font = `${fs * .3 | 0}px system-ui,sans-serif`; x.fillStyle = 'rgba(232,220,192,.75)';
    x.fillText(tl('Прожито дней: {0}', G.day) + (G.war ? ' · ' + tl('Убито орков: {0}', G.war.kills) : ''), w / 2, h * .6);
    if (G.play && U.t > 2) x.fillText(tr('E — начать заново'), w / 2, h * .68);
    x.textAlign = 'left'; x.globalAlpha = 1;
  }
}
/* ---------- интерфейс поверх игры ---------- */
function bar(x, X, Y, W, H, v, col, lab) { x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(X, Y, W, H); x.fillStyle = col; x.fillRect(X + 1, Y + 1, (W - 2) * clamp(v / 100, 0, 1), H - 2); x.fillStyle = '#fff'; x.font = `600 ${H * .8 | 0}px system-ui,sans-serif`; x.fillText(lab, X + 4, Y + H * .8); }
function limbCol(k) { const p = G.p, v = p.limbs[k]; return p.crip[k] ? '#7a1a1a' : v > 60 ? '#5ac05a' : v > 20 ? '#e0c040' : '#e05a3a'; }
function hudDraw(x, w, h, big) {
  const p = G.p, fs = big ? Math.max(10, h * .026 | 0) : Math.max(8, h * .055 | 0);
  const hh = Math.floor(G.hour % 24), mm = Math.floor((G.hour % 1) * 60 / 10) * 10, clock = String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  x.font = `700 ${fs}px system-ui,sans-serif`; x.textBaseline = 'alphabetic';
  const top = G.sc === 'war' ? tl('Война · убито орков: {0}', G.war ? G.war.kills : 0) : G.sc === 'jail' ? tr('Тюрьма') : tl('День {0} · {1}', G.day, clock) + (G.day >= 3 && G.sc === 'town' ? ' · ' + tr(G.day >= 4 ? 'холера' : 'мобилизация') : '');
  x.fillStyle = 'rgba(0,0,0,.45)'; const tw = x.measureText(top).width; x.fillRect(fs * .4, fs * .4, tw + fs, fs * 1.5); x.fillStyle = G.day >= 3 && G.sc === 'town' ? '#ffb090' : '#fff4dc'; x.fillText(top, fs * .9, fs * 1.45);
  if (!big) { if (G.ui && G.ui.k === 'end') return; if (G.sc === 'jail' && G.jail) { x.fillStyle = '#fff4dc'; x.fillText(mmss(G.jail.t), w - fs * 4, fs * 1.45); } return; }
  // задание дня
  if (G.sc === 'town' || G.sc === 'home') { const q = G.quest, L = [[q.buy, 'Купить еды'], [q.cook, 'Приготовить дома'], [q.eat, 'Поесть дома']]; x.font = `600 ${fs * .85 | 0}px system-ui,sans-serif`; L.forEach((r2, i) => { x.fillStyle = r2[0] ? 'rgba(160,230,140,.95)' : 'rgba(255,244,220,.9)'; x.fillText((r2[0] ? '✓ ' : '○ ') + tr(r2[1]), fs * .9, fs * (3.1 + i * 1.15)); }); }
  questDraw(x, w, h, fs);
  if (G.sc === 'war' && G.war) { x.font = `600 ${fs * .85 | 0}px system-ui,sans-serif`; x.fillStyle = '#fff4dc'; x.fillText(tl('Союзников: {0} · Орков: {1}', G.npcs.filter(o => o.kind === 'ally' && !o.dead).length, G.npcs.filter(o => o.kind === 'orc' && !o.dead).length), fs * .9, fs * 3.1); }
  if (G.sc === 'jail' && G.jail) { x.textAlign = 'center'; x.font = `800 ${fs * 2 | 0}px system-ui,sans-serif`; x.fillStyle = 'rgba(255,244,220,.9)'; x.fillText(mmss(Math.max(0, G.jail.t)), w / 2, fs * 3); x.textAlign = 'left'; }
  // тело
  const bx = fs * 1.2, by = h - fs * 1.2, u = fs * 1.1;
  x.fillStyle = 'rgba(0,0,0,.45)'; rr(x, bx - u * .6, by - u * 4.2, u * 3.6, u * 4.6, u * .3); x.fill();
  const cx = bx + u * 1.2;
  x.fillStyle = limbCol('head'); x.beginPath(); x.arc(cx, by - u * 3.5, u * .38, 0, TAU); x.fill();
  x.fillStyle = limbCol('torso'); x.fillRect(cx - u * .42, by - u * 3.05, u * .84, u * 1.4);
  x.fillStyle = limbCol('la'); x.fillRect(cx - u * .8, by - u * 3.0, u * .3, u * 1.3);
  x.fillStyle = limbCol('ra'); x.fillRect(cx + u * .5, by - u * 3.0, u * .3, u * 1.3);
  x.fillStyle = limbCol('ll'); x.fillRect(cx - u * .38, by - u * 1.6, u * .32, u * 1.5);
  x.fillStyle = limbCol('rl'); x.fillRect(cx + u * .06, by - u * 1.6, u * .32, u * 1.5);
  x.fillStyle = '#fff'; x.font = `800 ${u * .45 | 0}px system-ui,sans-serif`; x.textAlign = 'center'; const XP = { head: [0, -3.4], la: [-.65, -2.3], ra: [.65, -2.3], ll: [-.22, -.8], rl: [.22, -.8] }; for (const k in XP) if (p.crip[k]) x.fillText('✕', cx + XP[k][0] * u, by + XP[k][1] * u); x.textAlign = 'left';
  // голод, силы, деньги
  const bw = fs * 9, bxx = bx + u * 3.4;
  bar(x, bxx, by - fs * 3.6, bw, fs * .95, p.food, p.food < 20 ? '#e05a3a' : '#d8a040', tr('Сытость'));
  bar(x, bxx, by - fs * 2.4, bw, fs * .95, p.energy, p.energy < 20 ? '#e05a3a' : '#6aa0e0', tr('Силы'));
  if (p.sick) bar(x, bxx, by - fs * 1.2, bw, fs * .95, p.sick * 45, '#7aa040', tr('Холера!'));
  x.fillStyle = '#f0c860'; x.font = `700 ${fs}px system-ui,sans-serif`; x.fillText('◉ ' + tl('{0} мед.', p.money), bxx, by - fs * 4.4);
  // вещи
  const inv = [['bread', 'Хлеб'], ['turnip', 'Репа'], ['meat', 'Солонина'], ['apple', 'Яблоко'], ['stew', 'Похлёбка'], ['bandage', '1 Бинт'], ['splint', '2 Лубок'], ['cure', '3 Отвар'], ['tonic', '4 Настой']].filter(q => p.inv[q[0]] > 0);
  x.textAlign = 'right'; x.font = `600 ${fs * .8 | 0}px system-ui,sans-serif`;
  inv.forEach((q, i) => { const y = h - fs * (1 + i * 1.05); x.fillStyle = 'rgba(0,0,0,.4)'; x.fillRect(w - fs * 9, y - fs * .8, fs * 8.4, fs); x.fillStyle = '#fff4dc'; x.fillText(tr(q[1]) + ' ×' + p.inv[q[0]], w - fs * .9, y); });
  x.textAlign = 'left';
  // навык и скрытность
  if (p.skill2) { const cx2 = w - fs * 2.2, cy2 = fs * 2.2, r2 = fs * 1.2; x.fillStyle = 'rgba(0,0,0,.5)'; x.beginPath(); x.arc(cx2, cy2, r2, 0, TAU); x.fill(); if (p.cd2 > 0) { x.fillStyle = 'rgba(200,160,60,.35)'; x.beginPath(); x.moveTo(cx2, cy2); x.arc(cx2, cy2, r2, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - p.cd2 / 5)); x.fill(); } x.fillStyle = p.cd2 > 0 ? 'rgba(255,240,200,.5)' : '#ffd860'; x.font = `800 ${fs | 0}px system-ui,sans-serif`; x.textAlign = 'center'; x.fillText('×2', cx2, cy2 + fs * .35); x.font = `${fs * .6 | 0}px system-ui,sans-serif`; x.fillText(tr('Двойной удар'), cx2, cy2 + r2 + fs * .8); x.textAlign = 'left'; }
  if (p.crouch) { let m = 0; for (const o of G.npcs) if (o.kind === 'leg' && !o.dead) m = Math.max(m, o.mark); const ex = w / 2, ey = fs * 3.9; x.fillStyle = 'rgba(0,0,0,.45)'; x.beginPath(); x.ellipse(ex, ey, fs * 2, fs * .9, 0, 0, TAU); x.fill(); x.strokeStyle = m > .6 ? '#ff6040' : m > .2 ? '#ffd060' : '#a0d0ff'; x.lineWidth = 2; x.beginPath(); x.ellipse(ex, ey, fs * 1.6, fs * .6, 0, 0, TAU); x.stroke(); x.fillStyle = x.strokeStyle; x.beginPath(); x.arc(ex, ey, fs * .35 * (.4 + m), 0, TAU); x.fill(); x.font = `600 ${fs * .7 | 0}px system-ui,sans-serif`; x.textAlign = 'center'; x.fillText(tr('Скрытность'), ex, ey + fs * 1.6); x.textAlign = 'left'; }
  // подсказка у двери и сообщения
  if (G.prompt && !G.ui) { x.font = `700 ${fs}px system-ui,sans-serif`; x.textAlign = 'center'; const t2 = G.prompt, tw2 = x.measureText(t2).width + fs * 1.6; x.fillStyle = 'rgba(0,0,0,.55)'; rr(x, w / 2 - tw2 / 2, h * .72 - fs * 1.1, tw2, fs * 1.6, fs * .4); x.fill(); x.fillStyle = '#ffe8a0'; x.fillText(t2, w / 2, h * .72); x.textAlign = 'left'; }
  if (G.hint > 0) { x.globalAlpha = Math.min(1, G.hint); const L = ['WASD — ходить · мышь/←→ — смотреть · Shift — бег', 'ЛКМ/J — удар · ПКМ/K — блок · C — крадёшься', 'E — войти/взять/говорить · Q — сумка · F — съесть на ходу']; x.font = `600 ${fs * .85 | 0}px system-ui,sans-serif`; x.textAlign = 'center'; L.forEach((l, i) => { const t2 = tr(l), tw2 = x.measureText(t2).width + fs; x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(w / 2 - tw2 / 2, h * .2 + i * fs * 1.4 - fs, tw2, fs * 1.3); x.fillStyle = '#fff'; x.fillText(t2, w / 2, h * .2 + i * fs * 1.4); }); x.textAlign = 'left'; x.globalAlpha = 1; }
  msgsDraw(x, w, h, fs);
}
function msgsDraw(x, w, h, fs) {
  x.textAlign = 'center'; x.font = `600 ${fs * .9 | 0}px system-ui,sans-serif`;
  G.msgs.forEach((m, i) => { const y = h * .36 + i * fs * 1.5, t2 = tr(m.text), tw2 = Math.min(w * .9, x.measureText(t2).width + fs); x.globalAlpha = Math.min(1, m.t); x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(w / 2 - tw2 / 2, y - fs, tw2, fs * 1.35); x.fillStyle = '#fff4dc'; x.fillText(t2, w / 2, y, w * .88); });
  x.globalAlpha = 1; x.textAlign = 'left';
}
const mmss = s => { s = Math.max(0, s | 0); return String(s / 60 | 0).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };

/* ================= кадр и связь со столом ================= */
const PROF = { on: false, t: {} }; const pm = (k, t0) => { if (PROF.on) PROF.t[k] = (PROF.t[k] || 0) + performance.now() - t0; return performance.now(); };
const R = { spr: null, gen: null, ready: false, tgt: { big: null, small: null }, lastBig: 0, skip: 0, last: 0, prog: 0, total: 1, bound: null };
function genStep() {
  if (!R.gen) {
    R.spr = {}; R.gen = SPR_GEN().slice();
    R.gen.unshift(['_', () => { farInit(); skyInit(); return null; }], ['_', () => (townGround(), null)]);
    R.gen.push(['_', () => { const SC = townBuild(1); const ctx = cv(4, 4).getContext('2d'); let n = 0; for (const b of SC.bld) for (const f of b.faces || []) for (const k of new Set(f.bays)) { bayPat(b, k, ctx); n++; } return null; }]);
    R.gen.push(['_', () => { homeBuild(); jailBuild(); warBuild(); return null; }]);
    R.total = R.gen.length;
  }
  const t0 = performance.now();
  while (R.gen.length && performance.now() - t0 < 14) { const [k, f] = R.gen.shift(); const v = f(); if (k !== '_') (R.spr[k] = R.spr[k] || []).push(v); }
  R.prog = 1 - R.gen.length / R.total;
  if (!R.gen.length && !R.ready) { R.ready = true; newGame(); }
  return R.ready;
}
function lookBind(canvas) {
  if (R.bound === canvas) return; R.bound = canvas;
  canvas.addEventListener('pointerdown', () => { if (G.play && !document.pointerLockElement) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {} } });
}
document.addEventListener('mousemove', e => { if (G.play && document.pointerLockElement && document.pointerLockElement === R.bound) { G.look[0] += e.movementX || 0; G.look[1] += e.movementY || 0; } });

function render(T, w, h) {
  const x = T.getContext('2d'), p = G.p, SC = G.SC;
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h);
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'low';
  const inside = G.sc === 'home' || G.sc === 'jail';
  const hour = G.sc === 'war' ? 15.5 : G.sc === 'jail' ? 13 : G.hour, D = dayAt(hourToT(hour));
  const ov = G.sc === 'war' ? .55 : [0, .35, .55, .72, .8][Math.min(4, G.day - 1)];
  const night = clamp(D.stars * 1.3, 0, 1);
  let eye = p.crouch ? 1.05 : 1.62; if (p.dead) eye = .4;
  if (G.ui && G.ui.k === 'anim' && G.ui.type === 'eat') eye = 1.25;
  camMake(w, h, p.x, p.z, eye, p.yaw, p.pitch, w * .62);
  // туман и свет
  if (inside) { SC.fogC = G.sc === 'jail' ? [26, 24, 22] : [44, 30, 20]; SC.night = 0; }
  else { const haze = G.sc === 'war' ? hx('#8a9a8c') : hx('#9aa4ac'); SC.fogC = mix(mix(D.hor, haze, .45), [118, 124, 130], ov * .5); if (G.day >= 4 && G.sc === 'town') SC.fogC = mix(SC.fogC, [120, 140, 100], .2); SC.night = night; SC.fog.d = G.sc === 'war' ? 30 : 46 - ov * 18; }
  SC.spr = R.spr;
  const S = { t: G.t, wind: G.wind, beat: G.beat };
  let t0 = performance.now(); sceneDraw(x, SC, E, S); t0 = pm('scene', t0);
  // руки
  const U = G.ui, hide = U && (U.k === 'anim' || U.k === 'end');
  if (!hide && !p.dead) handsDraw(x, w, h);
  t0 = pm('hands', t0);
  // свет суток поверх мира, небо под мир
  if (inside) { x.globalCompositeOperation = 'source-atop'; x.fillStyle = G.sc === 'jail' ? 'rgba(10,12,20,.42)' : `rgba(30,16,6,${(.2 + night * .3).toFixed(3)})`; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'source-over'; x.fillStyle = '#0a0806'; x.globalCompositeOperation = 'destination-over'; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'source-over'; }
  else {
    x.globalCompositeOperation = 'source-atop';
    if (D.tintA > .005) { x.fillStyle = rgb(D.tint, D.tintA); x.fillRect(0, 0, w, h); }
    if (ov > .02) { x.fillStyle = `rgba(90,98,108,${(ov * .22).toFixed(3)})`; x.fillRect(0, 0, w, h); }
    x.globalCompositeOperation = 'destination-over'; skyDraw(x, CAM, D, ov, G.day >= 3 || G.sc === 'war'); x.globalCompositeOperation = 'source-over';
  }
  t0 = pm('sky', t0);
  glowDraw(x, inside ? 1 : .35 + night * .65);
  t0 = pm('glow', t0);
  // искры
  x.globalCompositeOperation = 'lighter';
  for (const f of G.fx) { const rz = rzOf(f.x, f.z); if (rz < .3) continue; const q = P3(f.x, f.y, f.z), r2 = Math.max(1, f.s * CAM.F / rz * (f.g ? 2 : 1)), a = 1 - f.t / f.life; x.fillStyle = rgb(f.c, a); x.beginPath(); x.arc(q[0], q[1], r2, 0, TAU); x.fill(); }
  x.globalCompositeOperation = 'source-over';
  // дождь в дни холеры
  if (G.day >= 4 && G.sc === 'town') { x.strokeStyle = 'rgba(200,210,220,.22)'; x.lineWidth = 1; x.beginPath(); for (let i = 0; i < 90; i++) { const rx = (hash(i, 3) % 1000) / 1000 * w, ry = ((hash(i, 7) % 1000) / 1000 * h + G.t * h * 1.6) % h; x.moveTo(rx, ry); x.lineTo(rx - w * .006, ry + h * .03); } x.stroke(); }
  // голова, усталость, удары
  vignette(x, w, h, (inside ? .55 : .4) + (p.crouch ? .25 : 0) + night * .15);
  if (p.crip.head) { const a = .25 + .15 * Math.sin(G.t * 2.2); vignette(x, w, h, a); }
  if (G.dmgFlash > 0) { x.fillStyle = `rgba(200,20,10,${(G.dmgFlash * .35).toFixed(3)})`; x.fillRect(0, 0, w, h); }
  if (G.beatFlash > 0) { x.strokeStyle = `rgba(255,210,90,${(G.beatFlash * 1.2).toFixed(3)})`; x.lineWidth = h * .012; x.strokeRect(0, 0, w, h); }
  if (p.energy < 15 && !p.dead) { const k = Math.max(0, Math.sin(G.t * 1.3)) ** 6 * (1 - p.energy / 15); x.fillStyle = '#000'; x.fillRect(0, 0, w, h * .5 * k); x.fillRect(0, h * (1 - .5 * k), w, h * .5 * k); }
  if (G.fade < 1) { x.fillStyle = `rgba(0,0,0,${(1 - G.fade).toFixed(3)})`; x.fillRect(0, 0, w, h); }
  t0 = pm('post', t0);
  uiDraw(x, w, h);
  hudDraw(x, w, h, w > 420);
  pm('hud', t0);
}
function loadingDraw(x, W, H) {
  x.fillStyle = '#0e0c0a'; x.fillRect(0, 0, W, H);
  const fs = Math.max(9, H * .05 | 0); x.font = `800 ${fs * 1.4 | 0}px Georgia,serif`; x.textAlign = 'center'; x.fillStyle = '#e8c870'; x.fillText(tr('Хлеб и сталь'), W / 2, H * .44);
  x.font = `${fs * .7 | 0}px system-ui,sans-serif`; x.fillStyle = '#b8a888'; x.fillText(tr('Строим городок…'), W / 2, H * .56);
  x.fillStyle = '#3a3020'; x.fillRect(W * .3, H * .62, W * .4, fs * .3); x.fillStyle = '#e8c870'; x.fillRect(W * .3, H * .62, W * .4 * R.prog, fs * .3); x.textAlign = 'left';
}
// ошибка в кадре не должна ломать стол: пишем одну строку в консоль, после серии ошибок начинаем заново
function fail(e) { R.err = (R.err || 0) + 1; if (R.err === 1 || R.err % 300 === 0) console.warn('[RoomFant]', e); if (R.err > 90) { R.err = 0; try { newGame(); } catch (e2) {} } }
function safeRender(T, w, h) { const c = T.getContext('2d'); try { render(T, w, h); if (R.err > 0) R.err--; } catch (e) { try { c.restore(); c.restore(); c.restore(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; } catch (e2) {} fail(e); } }
window.RoomFant = {
  get play() { return G.play; },
  get ready() { return R.ready; },
  setPlay(on) { on = !!on; if (on === G.play) return; G.play = on; if (R.ready) { newGame(); if (on) G.hint = 9; } if (!on && document.pointerLockElement === R.bound) try { document.exitPointerLock(); } catch (e) {} },
  draw(x, W, H, dt, big, env) {
    E = env || {}; if (!(W > 4 && H > 4)) return true;
    if (!genStep()) { loadingDraw(x, W, H); return true; }
    const now = performance.now(); let d = R.last ? (now - R.last) / 1000 : .016;
    if (d > .004) { R.last = now; d = Math.min(d, .1);
      const A = E.A || {}, pl = !!A.playing;
      G.lvl = lerp(G.lvl, pl ? clamp(A.level || 0, 0, 1) : 0, 1 - Math.exp(-d * 2)); G.wind = lerp(G.wind, .22 + G.lvl * .9, 1 - Math.exp(-d * .8)); G.beat = Math.max(G.beat * Math.exp(-d * 3.2), pl ? (A.beatEnv || 0) : 0);
      try { step(d); } catch (e) { fail(e); } if (E.GKP && E.GKP.clear) E.GKP.clear();
    }
    if (big && x.canvas) lookBind(x.canvas);
    const cap = big ? (E.lo ? 640 : 860) : (E.lo ? 260 : 360), k = Math.min(1, cap / W), w = Math.round(W * k), h = Math.round(H * k);
    const key = big ? 'big' : 'small'; let T = R.tgt[key];
    if (!T || T.width !== w || T.height !== h) T = R.tgt[key] = cv(w, h);
    if (big) { safeRender(T, w, h); R.lastBig = now; }
    else if (now - R.lastBig < 200 && R.tgt.big) T = R.tgt.big;
    else if (++R.skip % 2 === 0 || !T.drawn) { safeRender(T, w, h); T.drawn = 1; }
    x.save(); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    x.drawImage(T, 0, 0, W, H);
    if (E.console) { x.globalCompositeOperation = 'color'; x.fillStyle = E.console === 'blue' ? 'rgba(40,110,255,.25)' : 'rgba(40,230,100,.22)'; x.fillRect(0, 0, W, H); }
    x.restore();
    return true;
  },
  _dbg() { return G; },
  _step(d) { step(d); },
  _gen() { while (!genStep()); },
  _go(k, x, z, yaw, day) { if (day) G.day = day; const D0 = { town: [0, 0], home: [3.5, 1.4], jail: [2.2, 2.5], war: [0, 0] }[k] || [0, 0]; if (x == null) x = D0[0]; if (z == null) z = D0[1]; if (yaw == null) yaw = 0; if (k === 'war' && !G.war) G.war = { t: 0, kills: 0, reinf: 70, phase: 'wait' }; if (k === 'jail' && !G.jail) G.jail = { t: 300 }; goScene(k, x, z, yaw); G.fade = 1; },
  _prof: PROF
};
})();
