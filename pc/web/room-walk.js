/* «Прогулки» для монитора стола в музыкальном уголке: «Пляж» и «Лес».
   Бесконечная прогулка от первого лица, ничего не происходит — только вид. Мягко живёт под музыку:
   ветер качает пальмы и деревья, свет и солнце дышат в такт. Вся графика рисуется здесь процедурно.
   Подключение: room-desk.js грузит /room-walk.js и зовёт RoomWalk[mode].draw(x, W, H, dt, big, env),
   env = { A, RB, GK, GKP, lo, console }. Управление в игре: W/↑ быстрее, S/↓ стоять, A/D или ←/→ — оглядеться. */
(() => {
'use strict';
if (window.RoomWalk) return;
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

function palmSpr(r, kind) {
  const W = 520, H = 640;
  return sprite(W, H, kind === 2 ? 7 : 8 + r() * 1.8, (x) => {
    const lean = (r() - .5) * 70 + (kind === 1 ? 60 : kind === 2 ? -40 : 0), bx = W / 2 - lean * .35, by = H - 2, tx = bx + lean, ty = 205 + r() * 20;
    const cx1 = bx + lean * .05 + (r() - .5) * 40, cy1 = H * .62;
    const qb = t => { const u = 1 - t; return [u * u * bx + 2 * u * t * cx1 + t * t * tx, u * u * by + 2 * u * t * cy1 + t * t * ty]; };
    const N = 46, L = [], R = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, p = qb(t), q = qb(Math.min(1, t + .01)), d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = -(q[1] - p[1]) / d, ny = (q[0] - p[0]) / d;
      const wd = lerp(17, 10, Math.pow(t, .7)) + (i < 4 ? (4 - i) * 2.5 : 0);
      L.push([p[0] - nx * wd, p[1] - ny * wd]); R.push([p[0] + nx * wd, p[1] + ny * wd]);
    }
    const bark = hx('#8b6c4a');
    x.beginPath(); L.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); for (let i = R.length - 1; i >= 0; i--) x.lineTo(R[i][0], R[i][1]); x.closePath();
    const g = x.createLinearGradient(bx - 30, 0, bx + 30, 0); g.addColorStop(0, rgb(shade(bark, .35))); g.addColorStop(.45, rgb(bark)); g.addColorStop(1, rgb(shade(bark, -.45))); x.fillStyle = g; x.fill();
    x.lineCap = 'round';
    for (let i = 1; i < N; i++) {
      const a = L[i], b = R[i], k = i / N;
      x.strokeStyle = rgb(shade(bark, -.4), .75); x.lineWidth = 1.6; x.beginPath(); x.moveTo(a[0], a[1]); x.quadraticCurveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 4, b[0], b[1]); x.stroke();
      x.strokeStyle = rgb(shade(bark, .45), .45); x.lineWidth = 1; x.beginPath(); x.moveTo(a[0] + 1, a[1] - 2); x.quadraticCurveTo((a[0] * .7 + b[0] * .3), (a[1] + b[1]) / 2 + 1, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 1); x.stroke();
      if (r() < .5) { x.fillStyle = rgb(shade(bark, -.25 - k * .2), .5); x.fillRect(lerp(a[0], b[0], r()), lerp(a[1], b[1], .5) - 1, 3, 2); }
    }
    // пышная крона: перистые листья во все стороны, задние темнее, передние светлее
    const frond = (ang, len, up, droop, lit, dry) => {
      const ex = tx + Math.cos(ang) * len, ey = ty + droop, mx = tx + Math.cos(ang) * len * .42, my = ty - up;
      const col = dry ? hx('#9a7a42') : hx(['#2f7a2b', '#3a8a30', '#2c6e32'][r() * 3 | 0]);
      const dk = leafSh(col, lit - .25), lt = leafSh(col, lit + .12), sp = leafSh(col, lit + .4);
      const pt = t => { const u = 1 - t; return [u * u * tx + 2 * u * t * mx + t * t * ex, u * u * ty + 2 * u * t * my + t * t * ey]; };
      const lf = [[], []];
      for (let t = .05; t < .99; t += .022) {
        const p = pt(t), q = pt(t + .015), dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
        const ll = (dry ? 36 : 62) * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.1 + .05)), .5) * (1 - t * .3);
        for (const sd of [-1, 1]) {
          let vx = -uy * sd, vy = ux * sd; vx = vx * .85 + ux * .45; vy = vy * .85 + uy * .45 + .4; const vl = Math.hypot(vx, vy); vx /= vl; vy /= vl;
          const w2 = 5.2 * (1 - t * .45), tipx = p[0] + vx * ll, tipy = p[1] + vy * ll + ll * .12;
          lf[sd > 0 ? 0 : 1].push(p[0] - ux * w2, p[1] - uy * w2, p[0] + vx * ll * .5 + ux * w2 * 1.3, p[1] + vy * ll * .5 + uy * w2 * 1.3, tipx, tipy, p[0] + ux * w2, p[1] + uy * w2);
        }
      }
      [[lf[0], dk], [lf[1], lt]].forEach(([a, c]) => { x.fillStyle = rgb(c); x.beginPath(); for (let j = 0; j < a.length; j += 8) { x.moveTo(a[j], a[j + 1]); x.quadraticCurveTo(a[j + 2], a[j + 3], a[j + 4], a[j + 5]); x.lineTo(a[j + 6], a[j + 7]); x.closePath(); } x.fill(); });
      x.strokeStyle = rgb(sp); x.lineWidth = 3.2; x.beginPath(); x.moveTo(tx, ty); x.quadraticCurveTo(mx, my, ex, ey); x.stroke();
    };
    // сухие листья висят снизу
    for (let i = 0; i < 2 + (r() * 2 | 0); i++) frond(Math.PI * .5 + (r() - .5) * 1.6, 60 + r() * 30, -30, 150 + r() * 30, -.1, true);
    const nF = 15 + (r() * 4 | 0), fr = [];
    for (let i = 0; i < nF; i++) { const a = i / nF * TAU + r() * .3; fr.push({ a, z: Math.sin(a) }); }
    fr.sort((p, q) => p.z - q.z);
    let coco = false;
    for (const f of fr) {
      if (!coco && f.z > -.1) { // кокосы между задними и передними листьями
        coco = true;
        for (let i = 0; i < 4 + (r() * 3 | 0); i++) { const px = tx + (r() - .5) * 34, py = ty + 12 + r() * 16; x.fillStyle = r() < .3 ? '#6a7a2a' : '#4a321a'; x.beginPath(); x.arc(px, py, 11, 0, TAU); x.fill(); x.fillStyle = 'rgba(255,220,160,.25)'; x.beginPath(); x.arc(px - 3.5, py - 3.5, 3.5, 0, TAU); x.fill(); }
      }
      const side = Math.abs(Math.cos(f.a)), len = 70 + side * (140 + r() * 40), lit = -.2 + (f.z + 1) * .2;
      const up = 35 + (1 - side) * 30 + r() * 25, droop = (f.z > .6 ? -10 : 20) + side * (60 + r() * 50);
      frond(f.a, len, up, droop, lit, false);
    }
    // молодые листья торчат вверх
    for (let i = 0; i < 2; i++) frond(-Math.PI / 2 + (i - .5) * .9, 40 + r() * 15, 70 + r() * 20, -30 - r() * 20, .15, false);
  }, { sway: 1, ax: .5, shadow: .22 });
}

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

function shellSpr(r, k) {
  const W = 60, H = 40;
  return sprite(W, H, k === 2 ? .09 : .06, (x) => {
    if (k === 0) { x.fillStyle = '#f3e0cf'; x.beginPath(); x.moveTo(W / 2, H - 4); for (let i = 0; i <= 8; i++) { const a = Math.PI + i / 8 * Math.PI; x.lineTo(W / 2 + Math.cos(a) * 22, H - 6 + Math.sin(a) * 28); } x.closePath(); x.fill(); x.strokeStyle = '#c9a58c'; x.lineWidth = 1.5; for (let i = 1; i < 8; i++) { const a = Math.PI + i / 8 * Math.PI; x.beginPath(); x.moveTo(W / 2, H - 4); x.lineTo(W / 2 + Math.cos(a) * 20, H - 6 + Math.sin(a) * 25); x.stroke(); } }
    else if (k === 1) { x.fillStyle = '#e9cfa8'; x.beginPath(); x.ellipse(W / 2, H - 12, 18, 10, -.3, 0, TAU); x.fill(); x.strokeStyle = '#b08360'; x.lineWidth = 2; x.beginPath(); for (let a = 0; a < 9; a += .2) { const rr = 2 + a * 1.6; x.lineTo(W / 2 - 4 + Math.cos(a) * rr * .9, H - 12 + Math.sin(a) * rr * .5); } x.stroke(); }
    else { x.fillStyle = '#e27a43'; x.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i / 10 * TAU, rr = i % 2 ? 6 : 19; x.lineTo(W / 2 + Math.cos(a) * rr, H / 2 + 6 + Math.sin(a) * rr * .55); } x.closePath(); x.fill(); x.fillStyle = 'rgba(255,230,200,.5)'; for (let i = 0; i < 12; i++) { x.beginPath(); x.arc(W / 2 + (r() - .5) * 18, H / 2 + 6 + (r() - .5) * 8, 1, 0, TAU); x.fill(); } }
  }, { by: .9 });
}

function driftSpr(r) {
  const W = 300, H = 70;
  return sprite(W, H, .3, (x) => {
    const g = x.createLinearGradient(0, 20, 0, H); g.addColorStop(0, '#d9cbb2'); g.addColorStop(1, '#8c7a62'); x.fillStyle = g;
    x.beginPath(); x.moveTo(10, H - 10); x.quadraticCurveTo(80, 18, 200, 28); x.lineTo(260, 10); x.lineTo(268, 18); x.lineTo(215, 40); x.quadraticCurveTo(120, 50, 30, H - 2); x.closePath(); x.fill();
    x.strokeStyle = 'rgba(110,90,70,.6)'; x.lineWidth = 1.2; for (let i = 0; i < 12; i++) { x.beginPath(); const sx = 30 + r() * 160; x.moveTo(sx, 40 + r() * 10); x.lineTo(sx + 40, 34 + r() * 8); x.stroke(); }
  });
}

function tropBushSpr(r) {
  const W = 280, H = 200;
  return sprite(W, H, 1.6 + r() * .8, (x) => {
    const lv = [];
    for (let i = 0; i < 16; i++) lv.push({ a: -Math.PI + .2 + r() * (Math.PI - .4), l: 70 + r() * 60, z: r() });
    lv.sort((p, q) => p.z - q.z);
    for (const f of lv) {
      const ex = W / 2 + Math.cos(f.a) * f.l * 1.1, ey = H - 8 + Math.sin(f.a) * f.l * 1.1, c = shade(hx('#2e7a35'), -.3 + f.z * .45);
      const nx = -Math.sin(f.a) * 18, ny = Math.cos(f.a) * 18;
      x.fillStyle = rgb(c); x.beginPath(); x.moveTo(W / 2, H - 6); x.quadraticCurveTo((W / 2 + ex) / 2 + nx, (H + ey) / 2 + ny, ex, ey); x.quadraticCurveTo((W / 2 + ex) / 2 - nx, (H + ey) / 2 - ny, W / 2, H - 6); x.fill();
      x.strokeStyle = rgb(shade(c, .3)); x.lineWidth = 1.2; x.beginPath(); x.moveTo(W / 2, H - 6); x.lineTo(ex, ey); x.stroke();
    }
  }, { sway: .9 });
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

/* ================= общий движок прогулки ================= */
function makeWalk(G) {
  const S = { z: 0, yaw: 0, yawV: 0, spd: G.speed, t: 0, tod: G.tod0, play: false, last: 0, wind: .3, beat: 0, lvl: 0, segs: new Map(), spr: null, gen: null, fade: 0, hint: 0, dist: 0, parts: [], tgt: { small: null, big: null }, lastBig: 0, skip: 0 };
  const P = z => G.path(z), dP = z => (G.path(z + .5) - G.path(z - .5));

  function genSprites() { // спрайты делаются по чуть-чуть, чтобы не было рывка при первом открытии
    if (!S.gen) { S.spr = {}; S.gen = G.sprites().slice(); }
    const t0 = performance.now();
    while (S.gen.length && performance.now() - t0 < 14) { const [k, f] = S.gen.shift(); (S.spr[k] = S.spr[k] || []).push(f()); }
    return !S.gen.length;
  }
  function seg(i) {
    let s = S.segs.get(i); if (s) return s;
    s = G.seg(i, rng(hash(i, G.seed))); s.sort((a, b) => b.dz - a.dz);
    S.segs.set(i, s);
    if (S.segs.size > 260) for (const k of S.segs.keys()) { if (k < i - 120 || k > i + 200) S.segs.delete(k); if (S.segs.size < 200) break; }
    return s;
  }

  function step(env) {
    const now = performance.now(); if (!S.last || now - S.last > 1000) S.last = now - 16; let dt = (now - S.last) / 1000; if (dt < .004) return; S.last = now; dt = Math.min(dt, .1);
    const A = env.A || {}, K = env.GK || new Set(), pl = !!A.playing;
    S.t += dt;
    S.lvl = lerp(S.lvl, pl ? clamp(A.level || 0, 0, 1) : 0, 1 - Math.exp(-dt * 2));
    S.wind = lerp(S.wind, .22 + S.lvl * .9 + (pl ? (A.bass || 0) * .25 : 0), 1 - Math.exp(-dt * .8));
    S.beat = Math.max(S.beat * Math.exp(-dt * 3.2), pl ? (A.beatEnv || 0) : 0);
    let target = G.speed;
    if (S.play) {
      if (K.has('KeyW') || K.has('ArrowUp')) target = G.speed * 2.2; else if (K.has('KeyS') || K.has('ArrowDown')) target = 0;
      const turn = (K.has('KeyA') || K.has('ArrowLeft') ? -1 : 0) + (K.has('KeyD') || K.has('ArrowRight') ? 1 : 0);
      S.yawV = lerp(S.yawV, turn * .9, 1 - Math.exp(-dt * 6)); S.yaw = clamp(S.yaw + S.yawV * dt, -.5, .5);
      if (!turn) S.yaw *= Math.exp(-dt * .25);
    } else { // демо: идёт сам и неспешно оглядывается
      const want = .22 * Math.sin(S.t * .045) + .12 * Math.sin(S.t * .11 + 1) + G.lookBias;
      S.yaw = lerp(S.yaw, want, 1 - Math.exp(-dt * .5));
    }
    S.spd = lerp(S.spd, target, 1 - Math.exp(-dt * 1.6));
    S.z += S.spd * dt; S.dist += S.spd * dt;
    S.tod = (S.tod + dt / G.dayLen) % 1;
    S.hint = Math.max(0, S.hint - dt);
    if (G.stepFx) G.stepFx(S, dt, env);
  }

  function render(R, w, h, env) {
    const x = R.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w, h);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'low';
    const D = dayAt(S.tod), hor = Math.round(h * G.hor), F = w * .82, camH = G.camH;
    const cz = S.z, camX = P(cz) + G.side, head = Math.atan(dP(cz + 3)) * .9 + S.yaw, sn = Math.sin(head), cs = Math.cos(head);
    const fogC = mix(D.hor, G.haze, .35);
    const cam = { x: camX, z: cz, sn, cs, F, hor, w, h, camH, head, D, fogC, t: S.t, wind: S.wind, beat: S.beat };
    cam.proj = (wx, wz) => { const dx = wx - camX, dz = wz - cz, rz = dx * sn + dz * cs; return [w / 2 + (dx * cs - dz * sn) * F / rz, rz]; };
    cam.yAt = rz => hor + camH * F / rz;
    cam.pt = (wx, wz) => { const dx = wx - camX, dz = wz - cz, rz = Math.max(.3, dx * sn + dz * cs); return [w / 2 + (dx * cs - dz * sn) * F / rz, hor + camH * F / rz]; }; // для земли: точки за ближней плоскостью прижимаем к ней
    // 1) дальние слои
    G.far(x, cam, env);
    // 2) земля: базовый градиент
    G.groundBase(x, cam);
    // 3) отрезки пути от дальних к ближним, туман слоями
    const L = G.segLen, i0 = Math.floor(cz / L), iFar = i0 + Math.ceil(G.far_ / L), sw = S.spr;
    const fogStep = G.fogBand; let nextFog = (iFar - i0) * L;
    for (let i = iFar; i >= i0; i--) {
      const z0 = Math.max(i * L, cz + .35), z1 = (i + 1) * L; if (z1 <= z0) continue;
      const dzFar = z1 - cz;
      if (dzFar < nextFog - fogStep * .5 || i === i0) { // накрываем всё, что дальше, слоем дымки
        const a = 1 - Math.exp(-fogStep / G.fogD * clamp(dzFar / G.fogNear, .15, 2.2)); // у глаз почти чисто, вдали гуще
        const yb = cam.yAt(Math.max(.5, dzFar));
        x.globalCompositeOperation = 'source-atop'; x.fillStyle = rgb(fogC, a); x.fillRect(0, 0, w, Math.min(h, yb + 1)); x.globalCompositeOperation = 'source-over';
        nextFog -= fogStep;
      }
      G.ground(x, cam, i, z0, z1);
      const objs = seg(i);
      for (const o of objs) {
        const wz = i * L + o.dz; if (wz < cz + .6) continue;
        const kind = sw[o.k]; if (!kind || !kind.length) continue;
        const Sp = kind[o.v % kind.length];
        const wx = P(wz) + o.dx, pr = cam.proj(wx, wz), rz = pr[1]; if (rz < .6) continue;
        const sc = F / rz, ph = Sp.wh * o.s * sc; if (ph < 1.2) continue;
        const pw = Sp.ww * o.s * sc * (o.fl ? -1 : 1), sx = pr[0], sy = hor + camH * sc;
        if (sx + Math.abs(pw) < 0 || sx - Math.abs(pw) > w) continue;
        if (Sp.shadow && ph > 6) { const sw2 = Sp.ww * o.s * sc * Sp.shadow; x.fillStyle = 'rgba(10,20,8,.22)'; x.beginPath(); x.ellipse(sx, sy, sw2, sw2 * .18, 0, 0, TAU); x.fill(); }
        const img = pick(Sp, ph);
        let k = 0; if (Sp.sway) { k = Sp.sway * (S.wind * (.05 * Math.sin(S.t * 1.25 + o.ph) + .025 * Math.sin(S.t * 2.3 + o.ph * 1.7)) + S.beat * .012); }
        if (ph > h * 1.5) { // огромный (очень близкий) спрайт: рисуем только видимый кусок, без наклона
          const aw = Math.abs(pw), dx0 = sx - aw * Sp.ax, dy0 = sy - ph, cx0 = Math.max(0, dx0), cy0 = Math.max(0, dy0), cx1 = Math.min(w, dx0 + aw), cy1 = Math.min(h, sy);
          if (cx1 <= cx0 || cy1 <= cy0) continue;
          const iw = img.width, ih = img.height, fx = iw / aw, fy = ih / ph; let u0 = (cx0 - dx0) * fx, u1 = (cx1 - dx0) * fx;
          if (pw < 0) { const t0 = iw - u1; u1 = iw - u0; u0 = t0; }
          if (pw < 0) { x.setTransform(-1, 0, 0, 1, cx0 + cx1, 0); x.drawImage(img, u0, (cy0 - dy0) * fy, u1 - u0, (cy1 - cy0) * fy, cx0, cy0, cx1 - cx0, cy1 - cy0); x.setTransform(1, 0, 0, 1, 0, 0); }
          else x.drawImage(img, u0, (cy0 - dy0) * fy, u1 - u0, (cy1 - cy0) * fy, cx0, cy0, cx1 - cx0, cy1 - cy0);
        } else if (k || pw < 0) { x.setTransform(pw < 0 ? -1 : 1, 0, k, 1, sx, sy); x.drawImage(img, -Math.abs(pw) * Sp.ax, -ph, Math.abs(pw), ph); x.setTransform(1, 0, 0, 1, 0, 0); }
        else x.drawImage(img, sx - pw * Sp.ax, sy - ph, pw, ph);
      }
    }
    if (G.near) G.near(x, cam, env, S);
    // 4) свет времени суток поверх мира, затем небо ПОД миром
    if (D.tintA > .005) { x.globalCompositeOperation = 'source-atop'; x.fillStyle = rgb(D.tint, D.tintA); x.fillRect(0, 0, w, h); }
    x.globalCompositeOperation = 'destination-over'; G.sky(x, cam, env, S); x.globalCompositeOperation = 'source-over';
    // 5) свет, частицы, виньетка
    G.post(x, cam, env, S);
    if (S.fade < 1) { x.fillStyle = `rgba(0,0,0,${(1 - S.fade).toFixed(3)})`; x.fillRect(0, 0, w, h); }
    if (S.play && S.hint > 0) {
      const fs = Math.max(9, Math.round(h * .035)); x.globalAlpha = Math.min(1, S.hint); x.font = `600 ${fs}px system-ui,sans-serif`; x.textAlign = 'center';
      x.fillStyle = 'rgba(0,0,0,.45)'; const tx = 'W \u25B2    S \u25A0    A / D \u25C0 \u25B6'; const tw = x.measureText(tx).width + fs * 2; x.fillRect(w / 2 - tw / 2, h * .1 - fs * 1.1, tw, fs * 1.7);
      x.fillStyle = '#fff'; x.fillText(tx, w / 2, h * .1); x.globalAlpha = 1; x.textAlign = 'left';
    }
  }

  return {
    get play() { return S.play; },
    setPlay(on) { on = !!on; if (on && !S.play) S.hint = 5; S.play = on; },
    state: S,
    draw(x, W, H, dt, big, env) {
      env = env || {};
      if (!(W > 4 && H > 4)) return;
      const ready = genSprites();
      if (ready) S.fade = Math.min(1, S.fade + Math.min(dt || .016, .1) * 1.5);
      step(env);
      // своё внутреннее разрешение: маленький экран — до 360 px, полный экран — до 1280 (960 на слабой графике)
      const cap = big ? (env.lo ? 720 : 960) : (env.lo ? 240 : 360), k = Math.min(1, cap / W), w = Math.round(W * k), h = Math.round(H * k);
      const key = big ? 'big' : 'small'; let T = S.tgt[key];
      if (!T || T.width !== w || T.height !== h) T = S.tgt[key] = cv(w, h);
      const now = performance.now();
      if (big) { render(T, w, h, env); S.lastBig = now; }
      else if (now - S.lastBig < 200 && S.tgt.big) T = S.tgt.big; // открыт полный экран — маленький монитор берёт его кадр
      else if (++S.skip % 2 === 0 || !T.drawn) { render(T, w, h, env); T.drawn = 1; } // маленький экран — 30 кадров/с
      x.save(); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
      x.drawImage(T, 0, 0, W, H);
      if (env.console) { x.globalCompositeOperation = 'color'; x.fillStyle = env.console === 'blue' ? 'rgba(40,110,255,.42)' : 'rgba(40,230,100,.4)'; x.fillRect(0, 0, W, H); }
      x.restore();
    }
  };
}

/* ================= ПЛЯЖ ================= */
const BEACH = (() => {
  const seed = 9137;
  const path = z => 5 * Math.sin(z * .017) + 2.2 * Math.sin(z * .043 + 2) + .8 * Math.sin(z * .11 + 1);
  const shoreOff = -4.2; // линия моря левее тропы
  const shore = (z, t) => shoreOff + .5 * Math.sin(z * .09 + 1.7) + .35 * Math.sin(z * .23);
  const wash = (z, t) => 1.1 * Math.sin(t * .42 + z * .035) * .5 + .55 * Math.sin(t * .27 + z * .06 + 1) + .2; // накат волны
  const SAND = hx('#e9d3a8'), SAND_FAR = hx('#d8c9b0'), WET = hx('#d4bb90'), SEA_N = hx('#2fb3b8'), SEA_M = hx('#1c7f9e'), SEA_D = hx('#145a86');
  let FARS = null, CLOUDS = null, STARS = null;
  function farInit() {
    FARS = [
      strip(11, 2048, 140, (x, W, H, r) => { ridge(x, W, H, r, '#7d97b4', 70, H - 2, .12, 0); }),
      strip(12, 2048, 100, (x, W, H, r) => { x.fillStyle = '#6a8798'; for (let i = 0; i < 4; i++) { const cx = (i + r() * .6) * W / 4, ww = 80 + r() * 160, hh = 14 + r() * 26; x.beginPath(); x.moveTo(cx - ww, H); for (let k = 0; k <= 40; k++) { const u = k / 40, yy = H - hh * Math.pow(Math.sin(u * Math.PI), 1.6) * (1 + .15 * Math.sin(u * 17 + i)); x.lineTo(cx - ww + u * ww * 2, yy); } x.lineTo(cx + ww, H); x.closePath(); x.fill(); } })
    ];
    const r = rng(77); CLOUDS = []; for (let i = 0; i < 6; i++) CLOUDS.push(cloudSpr(r));
    STARS = strip(5, 1600, 400, (x, W, H, r) => { for (let i = 0; i < 700; i++) { const b = Math.pow(r(), 3); x.fillStyle = `rgba(255,255,255,${(.25 + b * .75).toFixed(2)})`; x.fillRect(r() * W, r() * H, b > .7 ? 2 : 1.1, b > .7 ? 2 : 1.1); } });
  }
  function seg(i, r) {
    const o = [], add = (k, dx, dz, s) => o.push({ k, v: r() * 1000 | 0, dx, dz, s: s || 1, ph: r() * TAU, fl: r() < .5 });
    // пальмы правее тропы, иногда у самой воды
    const grove = .5 + .5 * Math.sin(i * .045 + 1) * Math.sin(i * .017); // то роща, то открытый пляж
    // пальмы не ближе ~9 м вбок от тропы: так крона уходит за край экрана сбоку, а не сверху
    if (r() < .55 * grove + .1) add('palm', 9 + r() * 12, r() * 2, .85 + r() * .35);
    if (r() < .35) add('palm', 20 + r() * 22, r() * 2, .9 + r() * .4);
    if (r() < .25) add('palm', 8 + r() * 6, r() * 2, .8 + r() * .3);
    if (r() < .35) add('trop', 3 + r() * 6, r() * 2, .7 + r() * .4);
    if (r() < .45) add('trop', 6 + r() * 16, r() * 2, .8 + r() * .5);
    if (r() < .5) add('dune', 3 + r() * 12, r() * 2, .7 + r() * .6);
    if (r() < .25) add('rock', shoreOff - 1 - r() * 6, r() * 2, .7 + r() * 1.2);
    if (r() < .12) add('rock', 5 + r() * 10, r() * 2, .6 + r() * .8);
    if (r() < .18) add('drift', shoreOff + 2 + r() * 3, r() * 2);
    for (let k = 0; k < 3; k++) if (r() < .45) add('shell', shoreOff + 1.2 + r() * 4, r() * 2, .8 + r() * .5);
    return o;
  }
  const G = {
    seed, path, side: 0, hor: .52, camH: 1.65, speed: 1.25, segLen: 2, far_: 110, fogD: 120, fogNear: 60, fogBand: 14, haze: hx('#cfe0ea'), tod0: .48, dayLen: 600, lookBias: -.12,
    sprites: () => { const r = rng(seed); const L = []; for (let i = 0; i < 4; i++) L.push(['palm', () => palmSpr(r, i % 3)]); L.push(['trop', () => tropBushSpr(r)], ['trop', () => tropBushSpr(r)], ['dune', () => grassSpr(r, '#a7b25a', true)], ['dune', () => grassSpr(r, '#8fa64a', true)], ['rock', () => rockSpr(r, '#8b7f72', null)], ['rock', () => rockSpr(r, '#6f6a66', '#4f6a3a')], ['drift', () => driftSpr(r)], ['shell', () => shellSpr(r, 0)], ['shell', () => shellSpr(r, 1)], ['shell', () => shellSpr(r, 2)], ['_', () => (farInit(), { m: [cv(1, 1)], wh: 0, ww: 0 })]); return L; },
    seg,
    far(x, c) {
      if (!FARS) return;
      const sh = c.w / 1024;
      FARS.forEach((s, i) => { const par = [.85, .95][i], hh = s.height * sh * (i ? .7 : .8), ww = s.width * sh, off = (((-(c.head * c.F * par) + c.w * .3 * i) % ww) + ww) % ww;
        x.globalAlpha = i ? .85 : .6; for (let k = -1; k < 2; k++) x.drawImage(s, off + k * ww, c.hor - hh + 1, ww, hh); x.globalAlpha = 1; });
    },
    groundBase(x, c) { // море до горизонта слева, песок справа
      const g = x.createLinearGradient(0, c.hor, 0, c.h); g.addColorStop(0, rgb(mix(SEA_D, c.fogC, .45))); g.addColorStop(.25, rgb(SEA_D)); g.addColorStop(1, rgb(SEA_M));
      x.fillStyle = g; x.fillRect(0, c.hor, c.w, c.h - c.hor);
      // ровная кромка горизонта
      x.fillStyle = rgb(mix(c.fogC, [255, 255, 255], .2), .6); x.fillRect(0, c.hor, c.w, 1);
    },
    ground(x, c, i, z0, z1) {
      const t = c.t, W = c.w * 3, far = clamp((z1 - c.z) / 110, 0, 1), rip = ((i * 7919) % 5) / 5;
      const P = (lat, z) => c.pt(path(z) + lat, z);
      const e0 = shore(z0) + wash(z0, t), e1 = shore(z1) + wash(z1, t);
      const band = (la0, la1, lb0, lb1, col, ext) => { // полоса между двумя линиями вдоль берега; ext: -1 — до левого края, 1 — до правого
        const A0 = P(la0, z0), A1 = P(la1, z1); if (!A0 || !A1) return;
        let B0, B1; if (ext) { B0 = [ext * W, A0[1]]; B1 = [ext * W, A1[1]]; } else { B0 = P(lb0, z0); B1 = P(lb1, z1); if (!B0 || !B1) return; }
        x.fillStyle = col; x.beginPath(); x.moveTo(A0[0], A0[1] + 1); x.lineTo(A1[0], A1[1]); x.lineTo(B1[0], B1[1]); x.lineTo(B0[0], B0[1] + 1); x.closePath(); x.fill();
      };
      band(shore(z0) + 1, shore(z1) + 1, 0, 0, rgb(mix(mix(SAND, SAND_FAR, far), [255, 255, 255], (rip - .5) * .06)), 1); // сухой песок
      band(e0, e1, shore(z0) + 1.02, shore(z1) + 1.02, rgb(mix(WET, SAND_FAR, far * .7))); // мокрый
      band(e0 + .02, e1 + .02, e0 - 7, e1 - 7, rgb(mix(SEA_N, c.fogC, far * .6), .9)); // бирюза у берега
      band(e0 - 7, e1 - 7, 0, 0, rgb(mix(SEA_M, c.fogC, far * .6), .55), -1); // глубже
      band(e0 - .35, e1 - .35, e0 + .02, e1 + .02, `rgba(250,252,255,${(.85 - far * .5).toFixed(2)})`); // пена
    },
    near(x, c, env, S) {
      // накатывающие валы: полосы пены, идут к берегу
      const t = c.t, zs = [];
      for (let z = c.z + .8; z < c.z + 80; z += z < c.z + 12 ? 1 : 3) zs.push(z);
      for (let k = 0; k < 4; k++) {
        const ph = ((t * .085 + k / 4) % 1), d = (1 - ph) * 11 + .4, al = Math.sin(ph * Math.PI) * .55 * (1 + S.beat * .4);
        if (al < .03) continue;
        const top = [], bot = [];
        for (const z of zs) { const b = path(z) + shore(z) + wash(z, t) - d, p = c.proj(b, z), q = c.proj(b - .25 - ph * .3, z); if (p[1] < .4) continue; const y = c.yAt(p[1]); top.push(p[0], y); bot.push(q[0], y); }
        if (top.length < 4) continue;
        x.fillStyle = `rgba(240,250,255,${al.toFixed(3)})`; x.beginPath(); x.moveTo(top[0], top[1]); for (let j = 2; j < top.length; j += 2) x.lineTo(top[j], top[j + 1]); for (let j = bot.length - 2; j >= 0; j -= 2) x.lineTo(bot[j], bot[j + 1]); x.closePath(); x.fill();
      }
      // солнечная (лунная) дорожка: блики на воде
      const D = c.D, sunUp = D.sun > -.05, el = sunUp ? D.sun : .25, az = sunUp ? -.42 : .25, sx = c.w / 2 + (az - c.head) * c.F, n = env.lo ? 40 : 90;
      const tb = Math.floor(t * 6), gl = sunUp ? [255, 236, 190] : [200, 215, 255], amt = sunUp ? clamp(1 - D.sun * 1.2, .25, 1) : D.stars * .6;
      if (amt > .05) for (let j = 0; j < n; j++) {
        const rr = rng(hash(tb * 131 + j, 7)), rz = 2 + Math.pow(rr(), 1.6) * 100, y = c.yAt(rz), spread = (8 + rz * .02) * c.F / rz * (.35 + (1 - el) * .6), px = sx + (rr() + rr() + rr() - 1.5) * spread * 2.2;
        const shx = c.proj(path(c.z + rz) + shore(c.z + rz) - 1, c.z + rz)[0]; if (px > shx) continue;
        const ln = Math.max(1, 26 / rz * (c.w / 800)) * (1 + rr()), a = amt * (.35 + rr() * .65) * (1 - rz / 110) * (1 + S.beat * .5);
        x.fillStyle = rgb(gl, Math.min(1, a)); x.fillRect(px - ln, y, ln * 2, Math.max(1, c.h / 500));
      }
    },
    sky(x, c, env, S) { // рисуется ПОД миром (destination-over), поэтому порядок: облака, солнце, звёзды, градиент
      const D = c.D, w = c.w, hor = c.hor;
      if (CLOUDS) for (let j = 0; j < 7; j++) {
        const rr = rng(hash(j, 31)), cl = CLOUDS[j % CLOUDS.length], cw = w * (.22 + rr() * .25), ch = cw * cl[0].height / cl[0].width, az = rr() * 4 - 2 + S.t * .004 * (1 + rr()), px = w / 2 + ((((az - c.head) + 2.5) % 5 + 5) % 5 - 2.5) * c.F - cw / 2, py = hor * (.08 + rr() * .5);
        drawCloud(x, cl, D, px, py, cw, ch, .75);
      }
      x.globalAlpha = 1;
      // солнце / луна
      const sunUp = D.sun > -.08, az = -.42, sx = w / 2 + (az - c.head) * c.F;
      if (sunUp) {
        const sy = hor - D.sun * c.F * .9, rad = c.w * .028, warm = clamp(1 - D.sun * 2.2, 0, 1), sc = mix([255, 250, 230], [255, 150, 70], warm);
        const R2 = rad * (6 + S.beat * .8), g = x.createRadialGradient(sx, sy, 0, sx, sy, R2); g.addColorStop(0, 'rgba(255,255,248,1)'); g.addColorStop(.12, rgb(mix(sc, [255, 255, 250], .6), 1)); g.addColorStop(.165, rgb(sc, .95)); g.addColorStop(.19, rgb(sc, .35)); g.addColorStop(.45, rgb(sc, .1)); g.addColorStop(1, rgb(sc, 0));
        x.fillStyle = g; x.fillRect(sx - R2, sy - R2, R2 * 2, R2 * 2);
      } else {
        const mx = w / 2 + (.25 - c.head) * c.F, my = hor * .35, rad = c.w * .018;
        const g = x.createRadialGradient(mx, my, 0, mx, my, rad * 6); g.addColorStop(0, 'rgba(240,244,255,1)'); g.addColorStop(.16, 'rgba(230,236,255,.95)'); g.addColorStop(.2, 'rgba(200,215,255,.25)'); g.addColorStop(1, 'rgba(160,180,255,0)');
        x.globalAlpha = clamp(D.stars * 1.2, 0, 1); x.fillStyle = g; x.fillRect(mx - rad * 6, my - rad * 6, rad * 12, rad * 12); x.globalAlpha = 1;
      }
      if (D.stars > .02 && STARS) { x.globalAlpha = D.stars; const sw = STARS.width * c.w / 1200, sh = STARS.height * c.w / 1200, off = ((-(c.head * c.F * .9)) % sw + sw) % sw; for (let k = -1; k < 2; k++) x.drawImage(STARS, off + k * sw, 0, sw, Math.min(sh, hor)); x.globalAlpha = 1; }
      const g = x.createLinearGradient(0, 0, 0, hor); g.addColorStop(0, rgb(D.top)); g.addColorStop(.6, rgb(D.mid)); g.addColorStop(1, rgb(D.hor));
      x.fillStyle = g; x.fillRect(0, 0, w, hor + 2);
    },
    stepFx(S, dt) { // чайки
      const P2 = S.parts; if (P2.length < 3 && Math.random() < dt * .08) P2.push({ az: (Math.random() - .5) * 2, el: .1 + Math.random() * .25, v: (Math.random() < .5 ? -1 : 1) * (.02 + Math.random() * .03), t: 0, s: .5 + Math.random() * .8, n: 1 + (Math.random() * 3 | 0) });
      for (let j = P2.length - 1; j >= 0; j--) { const p = P2[j]; p.t += dt; p.az += p.v * dt; if (p.t > 50) P2.splice(j, 1); }
    },
    post(x, c, env, S) {
      const D = c.D, w = c.w, h = c.h;
      // чайки
      x.strokeStyle = D.stars > .5 ? 'rgba(20,24,40,.8)' : 'rgba(40,40,50,.75)'; x.lineWidth = Math.max(1, w / 700); x.lineCap = 'round';
      for (const p of S.parts) for (let k = 0; k < p.n; k++) {
        const px = w / 2 + (p.az - c.head) * c.F + k * w * .02, py = c.hor - p.el * c.F * .7 + Math.sin(k * 2.1 + p.t) * w * .005, s = w * .008 * p.s, f = Math.sin(p.t * 5 + k) * .6;
        x.beginPath(); x.moveTo(px - s, py - s * f); x.quadraticCurveTo(px - s * .4, py - s * .4, px, py); x.quadraticCurveTo(px + s * .4, py - s * .4, px + s, py - s * f); x.stroke();
      }
      // мягкое сияние солнца поверх всего у горизонта
      if (D.sun > -.06) {
        const sx = w / 2 + (-.42 - c.head) * c.F, sy = c.hor - D.sun * c.F * .9, warm = clamp(1 - D.sun * 2.2, 0, 1), a = (.05 + warm * .2) * (1 + S.beat * .35);
        const g = x.createRadialGradient(sx, sy, 0, sx, sy, w * .55); g.addColorStop(0, `rgba(255,${200 - warm * 60 | 0},${150 - warm * 80 | 0},${a.toFixed(3)})`); g.addColorStop(1, 'rgba(255,180,120,0)');
        x.globalCompositeOperation = 'lighter'; x.fillStyle = g; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'source-over';
      }
      vignette(x, w, h, .38 + c.D.stars * .2);
    }
  };
  return makeWalk(G);
})();

/* ================= ЛЕС ================= */
const FOREST = (() => {
  const seed = 4421;
  const path = z => 4.5 * Math.sin(z * .029) + 2.6 * Math.sin(z * .071 + 1.3) + .9 * Math.sin(z * .16 + 4);
  const PW = .85; // полуширина тропы
  const GR = hx('#3e5a2a'), GR_FAR = hx('#4a5e46'), DIRT = hx('#8a6e4c'), DIRT2 = hx('#6e5638'), MOSS = hx('#4f7330');
  let FARS = null, CLOUDS = null, STARS = null;
  function farInit() {
    FARS = [
      strip(21, 2048, 220, (x, W, H, r) => { ridge(x, W, H, r, '#8ea4b0', 120, H - 4, .15, 0); ridge(x, W, H, r, '#7b939f', 70, H - 2, .1, 0); }),
      strip(22, 2048, 200, (x, W, H, r) => { pineRow(x, W, H, r, '#5e786e', 60, 130, 260); }),
      strip(23, 2048, 260, (x, W, H, r) => { pineRow(x, W, H, r, '#3d564a', 110, 230, 170); })
    ];
    const r = rng(91); CLOUDS = []; for (let i = 0; i < 5; i++) CLOUDS.push(cloudSpr(r));
    STARS = strip(6, 1600, 400, (x, W, H, r) => { for (let i = 0; i < 600; i++) { const b = Math.pow(r(), 3); x.fillStyle = `rgba(255,255,255,${(.25 + b * .75).toFixed(2)})`; x.fillRect(r() * W, r() * H, b > .7 ? 2 : 1.1, b > .7 ? 2 : 1.1); } });
  }
  function seg(i, r) {
    const o = [], add = (k, dx, dz, s) => o.push({ k, v: r() * 1000 | 0, dx, dz, s: s || 1, ph: r() * TAU, fl: r() < .5 });
    const zone = .5 + .5 * Math.sin(i * .021) * Math.sin(i * .0077 + 2); // меняется состав леса: то хвойный, то берёзовая роща
    for (const sd of [-1, 1]) {
      const n = r() < .25 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const d = PW + 1.4 + Math.pow(r(), 1.35) * 26, q = r();
        const kind = q < zone * .55 ? 'pine' : q < zone * .55 + .25 ? 'birch' : q < .9 ? 'oak' : 'pine';
        add(kind, sd * d, r() * 1.2, .8 + r() * .45);
      }
      if (r() < .8) add(r() < .5 ? 'fern' : 'grass', sd * (PW + .25 + r() * 2.5), r() * 1.2, .8 + r() * .6);
      for (let q = 0; q < 2; q++) if (r() < .7) add('grass', sd * (PW + 1 + r() * 12), r() * 1.2, .7 + r() * .6);
      if (r() < .55) add(r() < .4 ? 'flow' : 'grass', sd * (PW + .1 + r() * 1.2), r() * 1.2, .7 + r() * .5);
      if (r() < .45) add('fern', sd * (PW + 2 + r() * 7), r() * 1.2, .9 + r() * .7);
      if (r() < .3) add('bush', sd * (PW + 2 + r() * 9), r() * 1.2, .8 + r() * .6);
      if (r() < .07) add('mush', sd * (PW + .3 + r() * 1.5), r() * 1.2, .9 + r() * .5);
      if (r() < .08) add('rock', sd * (PW + 1 + r() * 8), r() * 1.2, .5 + r() * 1.1);
      if (r() < .03) add('log', sd * (PW + 2.5 + r() * 6), r() * 1.2, 1);
    }
    if (r() < .3) add('leafp', (r() - .5) * PW * 1.4, r() * 1.2, 1);
    return o;
  }
  // опавшие листья на тропе — плоские «пятна»
  function leafPatch(r) { const W = 200, H = 40; return sprite(W, H, .08, (x) => { for (let i = 0; i < 40; i++) { x.fillStyle = ['#b5772f', '#c99a3a', '#8e4f24', '#a7642c', '#6e7a2e'][r() * 5 | 0]; x.beginPath(); x.ellipse(W / 2 + (r() - .5) * W * .9, H / 2 + (r() - .5) * H * .7, 6, 2.6, r() * 3, 0, TAU); x.fill(); } }, { by: .8 }); }
  const G = {
    seed, path, side: 0, hor: .42, camH: 1.7, speed: 1.15, segLen: 1.2, far_: 66, fogD: 30, fogNear: 34, fogBand: 6, haze: hx('#7f9a8a'), tod0: .4, dayLen: 720, lookBias: 0,
    sprites: () => { const r = rng(seed); const L = [];
      L.push(['_', () => (farInit(), { m: [cv(1, 1)], wh: 0, ww: 0 })]);
      for (let i = 0; i < 3; i++) L.push(['pine', () => pineSpr(r, i === 1)]);
      for (let i = 0; i < 2; i++) L.push(['birch', () => decidSpr(r, 1)]);
      for (let i = 0; i < 2; i++) L.push(['oak', () => decidSpr(r, 0)]);
      L.push(['fern', () => fernSpr(r)], ['fern', () => fernSpr(r)], ['grass', () => grassSpr(r, '#5a8a36', false)], ['grass', () => grassSpr(r, '#6f9a3a', false)], ['flow', () => grassSpr(r, '#5f8f3a', false, ['#f4f1ff', '#b48cff', '#ffd84a', '#ff8fb0'])], ['bush', () => bushSpr(r, '#3f6b2c', null)], ['bush', () => bushSpr(r, '#4a7432', '#b01e2a')], ['mush', () => mushSpr(r, true)], ['mush', () => mushSpr(r, false)], ['rock', () => rockSpr(r, '#7a7d78', '#5d8a30')], ['rock', () => rockSpr(r, '#6c6a62', '#4f7a2a')], ['log', () => logSpr(r)], ['leafp', () => leafPatch(r)], ['leafp', () => leafPatch(r)]);
      return L; },
    seg,
    far(x, c) {
      if (!FARS) return;
      const sh = c.w / 1024;
      FARS.forEach((s, i) => { const par = [.8, .9, 1][i], hh = s.height * sh * [.55, .5, .6][i], ww = s.width * sh, off = (((-(c.head * c.F * par) + c.w * .41 * i) % ww) + ww) % ww;
        for (let k = -1; k < 2; k++) x.drawImage(s, off + k * ww, c.hor - hh + [2, 3, 4][i] * sh, ww, hh); });
      x.globalCompositeOperation = 'source-atop'; x.fillStyle = rgb(c.fogC, .5); x.fillRect(0, 0, c.w, c.hor + 6); x.globalCompositeOperation = 'source-over';
    },
    groundBase(x, c) {
      const g = x.createLinearGradient(0, c.hor, 0, c.h); g.addColorStop(0, rgb(mix(GR_FAR, c.fogC, .5))); g.addColorStop(.3, rgb(GR_FAR)); g.addColorStop(1, rgb(GR));
      x.fillStyle = g; x.fillRect(0, c.hor, c.w, c.h - c.hor);
    },
    ground(x, c, i, z0, z1) {
      const pw = z => PW * (1 + .18 * Math.sin(z * 1.1) + .1 * Math.sin(z * 2.9 + 1));
      const P = (lat, z) => c.pt(path(z) + lat, z);
      const quad = (a0, a1, b0, b1, col) => { const A0 = P(a0, z0), A1 = P(a1, z1), B0 = P(b0, z0), B1 = P(b1, z1); if (!A0 || !A1 || !B0 || !B1) return null; x.fillStyle = col; x.beginPath(); x.moveTo(A0[0], A0[1] + 1); x.lineTo(A1[0], A1[1]); x.lineTo(B1[0], B1[1]); x.lineTo(B0[0], B0[1] + 1); x.closePath(); x.fill(); return [A0, A1, B0, B1]; };
      const w0 = pw(z0), w1 = pw(z1), C0 = P(0, z0), C1 = P(0, z1); if (!C0 || !C1) return;
      const zm = (z0 + z1) / 2, v = .5 + .5 * Math.sin(zm * .9) * Math.sin(zm * .31 + 2), far = clamp((zm - c.z) / 60, 0, 1), W = c.w * 3;
      // трава и мох: плавные пятна, видно движение
      x.fillStyle = rgb(mix(mix(GR, MOSS, v * .7), GR_FAR, far * .5), .6); x.fillRect(-W, C1[1], W * 3, C0[1] - C1[1] + 1);
      // край тропы (притоптанная трава), потом сама тропа и светлая утоптанная середина
      quad(-w0 - .3, -w1 - .3, w0 + .3, w1 + .3, rgb(mix(DIRT2, GR, .55)));
      const q = quad(-w0, -w1, w0, w1, rgb(mix(DIRT, DIRT2, v * .6))); if (!q) return;
      const m0 = .15 * Math.sin(z0 * .7), m1 = .15 * Math.sin(z1 * .7); quad(m0 - w0 * .2, m1 - w1 * .2, m0 + w0 * .2, m1 + w1 * .2, rgb(shade(DIRT, .1), .45));
      // камешки, корни и солнечные пятна
      const r = rng(hash(i, 17)), sc = c.F / Math.max(.3, zm - c.z), [L0, , R0] = q, y0 = L0[1], y1 = q[1][1];
      if (sc > 6) {
        for (let k = 0; k < 3; k++) { const px = lerp(L0[0], R0[0], r()), py = lerp(y0, y1, r()), s2 = sc * (.02 + r() * .03); x.fillStyle = rgb(shade(DIRT2, -.25 + r() * .5)); x.beginPath(); x.ellipse(px, py, s2, s2 * .5, 0, 0, TAU); x.fill(); }
        if (r() < .12) { const sd = r() < .5 ? -1 : 1, ax = sd < 0 ? L0[0] - sc * .3 : R0[0] + sc * .3, bx = lerp(L0[0], R0[0], .3 + r() * .4); x.strokeStyle = 'rgba(70,48,30,.85)'; x.lineWidth = Math.max(1, sc * .05); x.lineCap = 'round'; x.beginPath(); x.moveTo(ax, y0); x.quadraticCurveTo((ax + bx) / 2, y1 - (y0 - y1) * .3, bx, (y0 + y1) / 2); x.stroke(); }
        if (c.D.sun > 0 && r() < .45) { const px = lerp(L0[0], R0[0], r()) + (r() - .5) * sc * 2, py = (y0 + y1) / 2, rr = sc * (.15 + r() * .3), a = (.1 + .08 * Math.sin(c.t * .8 + i)) * (1 + c.beat * .8) * clamp(c.D.sun * 4, 0, 1); x.fillStyle = `rgba(255,236,170,${a.toFixed(3)})`; x.beginPath(); x.ellipse(px, py, rr, rr * .35, 0, 0, TAU); x.fill(); }
      }
    },
    stepFx(S, dt, env) { // падающие листья, пылинки в лучах, светлячки в сумерках
      const P2 = S.parts, D = dayAt(S.tod), want = (env.lo ? 18 : 40) + (D.stars > .3 ? 20 : 0);
      while (P2.length < want) { const ff = D.stars > .3 && Math.random() < .6; P2.push({ x: (Math.random() - .5) * 14, y: ff ? .3 + Math.random() * 2.5 : 2 + Math.random() * 7, z: 1 + Math.random() * 24, ff, ph: Math.random() * TAU, c: ['#c98a34', '#b5632a', '#d9b44a', '#7a8f2e', '#a4512a'][Math.random() * 5 | 0], r: Math.random() * TAU }); }
      for (let j = P2.length - 1; j >= 0; j--) {
        const p = P2[j]; p.z -= S.spd * dt;
        if (p.ff) { p.x += Math.sin(S.t * .7 + p.ph) * dt * .4; p.y += Math.cos(S.t * .9 + p.ph * 2) * dt * .25; if (D.stars < .2) p.dead = 1; }
        else { p.y -= dt * (.45 + .2 * Math.sin(p.ph)); p.x += (Math.sin(S.t * 1.3 + p.ph) * .4 + S.wind * .9) * dt; p.r += dt * (1.5 + S.wind * 3); }
        if (!p.ff && D.stars > .6) p.dead = 1;
        if (p.z < .4 || p.y < 0 || p.dead) P2.splice(j, 1);
      }
    },
    sky(x, c, env, S) {
      const D = c.D, w = c.w, hor = c.hor;
      if (CLOUDS) { for (let j = 0; j < 5; j++) { const rr = rng(hash(j, 51)), cl = CLOUDS[j % CLOUDS.length], cw = w * (.3 + rr() * .3), ch = cw * cl[0].height / cl[0].width, az = rr() * 4 - 2 + S.t * .004 * (1 + rr()), px = w / 2 + ((((az - c.head) + 2.5) % 5 + 5) % 5 - 2.5) * c.F - cw / 2, py = hor * (.05 + rr() * .4); drawCloud(x, cl, D, px, py, cw, ch, .8); } }
      const sunUp = D.sun > -.08, az = .32, sx = w / 2 + (az - c.head) * c.F;
      if (sunUp) { const sy = c.hor - D.sun * c.F * .9, rad = w * .03, warm = clamp(1 - D.sun * 2.2, 0, 1), sc = mix([255, 250, 230], [255, 160, 80], warm); const g = x.createRadialGradient(sx, sy, 0, sx, sy, rad * 7); g.addColorStop(0, rgb(sc, 1)); g.addColorStop(.15, rgb(sc, .9)); g.addColorStop(.2, rgb(sc, .35)); g.addColorStop(1, rgb(sc, 0)); x.fillStyle = g; x.fillRect(sx - rad * 8, sy - rad * 8, rad * 16, rad * 16); }
      else { const mx = w / 2 + (-.3 - c.head) * c.F, my = hor * .3, rad = w * .018, g = x.createRadialGradient(mx, my, 0, mx, my, rad * 6); g.addColorStop(0, 'rgba(240,244,255,1)'); g.addColorStop(.16, 'rgba(230,236,255,.95)'); g.addColorStop(.2, 'rgba(200,215,255,.25)'); g.addColorStop(1, 'rgba(160,180,255,0)'); x.globalAlpha = clamp(D.stars * 1.2, 0, 1); x.fillStyle = g; x.fillRect(mx - rad * 6, my - rad * 6, rad * 12, rad * 12); x.globalAlpha = 1; }
      if (D.stars > .02 && STARS) { x.globalAlpha = D.stars; const sw = STARS.width * w / 1200, sh = STARS.height * w / 1200, off = ((-(c.head * c.F * .9)) % sw + sw) % sw; for (let k = -1; k < 2; k++) x.drawImage(STARS, off + k * sw, 0, sw, Math.min(sh, hor)); x.globalAlpha = 1; }
      const g = x.createLinearGradient(0, 0, 0, hor); g.addColorStop(0, rgb(D.top)); g.addColorStop(.65, rgb(D.mid)); g.addColorStop(1, rgb(mix(D.hor, c.fogC, .5)));
      x.fillStyle = g; x.fillRect(0, 0, w, hor + 8);
    },
    post(x, c, env, S) {
      const D = c.D, w = c.w, h = c.h, sunUp = D.sun > -.04;
      // лучи сквозь кроны: дышат в такт
      if (sunUp && !env.lo) {
        const sx = w / 2 + (.32 - c.head) * c.F, sy = c.hor - Math.max(.05, D.sun) * c.F * .9, warm = clamp(1 - D.sun * 2.2, 0, 1), base = (.035 + warm * .03) * (1 + S.beat * .9);
        x.globalCompositeOperation = 'lighter';
        for (let j = 0; j < 7; j++) {
          const rr = rng(hash(j, 97)), ang = Math.PI / 2 + (rr() - .5) * 1.1 + Math.sin(S.t * .05 + j) * .04, spr = .008 + rr() * .025, len = h * 1.6, a = base * (.5 + .5 * Math.sin(S.t * (.2 + rr() * .2) + j * 2));
          if (a < .006) continue;
          const g = x.createLinearGradient(sx, sy, sx + Math.cos(ang) * len, sy + Math.sin(ang) * len); g.addColorStop(0, `rgba(255,236,190,${a.toFixed(3)})`); g.addColorStop(1, 'rgba(255,236,190,0)');
          x.fillStyle = g; x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + Math.cos(ang - spr) * len, sy + Math.sin(ang - spr) * len); x.lineTo(sx + Math.cos(ang + spr) * len, sy + Math.sin(ang + spr) * len); x.closePath(); x.fill();
        }
        x.globalCompositeOperation = 'source-over';
      }
      // частицы в пространстве камеры
      const F = c.F;
      for (const p of S.parts) {
        const sc = F / p.z, px = w / 2 + p.x * sc, py = c.hor + (c.camH - p.y) * sc; if (px < -20 || px > w + 20 || py < -20 || py > h + 20) continue;
        if (p.ff) { const tw = .5 + .5 * Math.sin(S.t * 3 + p.ph * 5), rr = Math.max(1.2, sc * .035), a = D.stars * tw * (.6 + S.beat * .4); x.globalCompositeOperation = 'lighter'; const g = x.createRadialGradient(px, py, 0, px, py, rr * 4); g.addColorStop(0, `rgba(220,255,140,${a.toFixed(3)})`); g.addColorStop(1, 'rgba(220,255,140,0)'); x.fillStyle = g; x.fillRect(px - rr * 4, py - rr * 4, rr * 8, rr * 8); x.globalCompositeOperation = 'source-over'; }
        else if (D.stars < .6) { const s = Math.max(.8, sc * .05); x.fillStyle = p.c; x.globalAlpha = clamp(1 - p.z / 24, 0, 1) * (1 - D.stars); x.beginPath(); x.ellipse(px, py, s, s * (.3 + .7 * Math.abs(Math.sin(p.r))), p.r, 0, TAU); x.fill(); x.globalAlpha = 1; }
      }
      // нижний туман у земли
      const g = x.createLinearGradient(0, c.hor - h * .12, 0, c.hor + h * .2); g.addColorStop(0, rgb(c.fogC, 0)); g.addColorStop(.45, rgb(mix(c.fogC, D.tint, D.tintA), .16 + .06 * Math.sin(S.t * .1))); g.addColorStop(1, rgb(c.fogC, 0));
      x.fillStyle = g; x.fillRect(0, c.hor - h * .12, w, h * .32);
      vignette(x, w, h, .45 + D.stars * .2);
    }
  };
  return makeWalk(G);
})();

/* ================= СТАНЦИЯ: бесконечный коридор космостанции, слева иллюминаторы ================= */
const STATION = (() => {
  const SEG = 2, FAR = 48, CW = 2.2, CH = 3.1, camH = 1.6, WIN0 = .6, WIN1 = 2.8;
  const S = { z: 0, yaw: 0, yawV: 0, spd: 1.2, t: 0, play: false, last: 0, beat: 0, lvl: 0, hp: 100, kills: 0, best: 0, mon: [], fx: [], bolts: [], steam: [], pops: [], hurt: 0, flash: 0, mode: 'walk', modeT: 25, tgt: { small: null, big: null }, lastBig: 0, skip: 0, fade: 0, hint: 0, cd: 0, dead: 0, spawnT: 2, ships: [], debris: [], ev: null, evT: 40, recoil: 0, gen: null, fl: 0 };
  let SP = null; // космос: панорама, точки на звёздах, спрайты
  const PPR = () => SP.pw / TAU; // пикселей панорамы на радиан

  /* ---------- космос: панорама 360° (туманность, звёзды, планета с кольцами, луна, солнце) ---------- */
  function genSpace(lo) {
    const jobs = [], pw = lo ? 2048 : 4096, ph = Math.round(pw * .39), ppr = pw / TAU, r = rng(777);
    const P = cv(pw, ph), x = P.getContext('2d');
    const at = (az, el) => [(az + Math.PI) * ppr, ph / 2 - el * ppr];
    jobs.push(() => { // фон и млечная полоса
      const g = x.createLinearGradient(0, 0, 0, ph); g.addColorStop(0, '#04050c'); g.addColorStop(.5, '#080a18'); g.addColorStop(1, '#03040a'); x.fillStyle = g; x.fillRect(0, 0, pw, ph);
    });
    jobs.push(() => { // туманность: мягкие пятна в четверть разрешения, потом растягиваем
      const q = 2, N = cv(pw / q, ph / q), n = N.getContext('2d'); n.globalCompositeOperation = 'lighter';
      const pal = [[255, 60, 150], [90, 110, 255], [40, 200, 230], [255, 140, 70], [200, 70, 255], [60, 230, 190]];
      const cl = [[-.8, .3, 1], [-1.75, .32, .8], [-2.5, .05, .45], [-.2, .4, .4], [1.2, -.2, .3]];
      for (const [caz, cel, k] of cl) {
        let az = caz, el = cel;
        for (let i = 0; i < 520 * k; i++) {
          az += (r() - .5) * .2; el += (r() - .5) * .12; if (Math.abs(az - caz) > .8 * k + .2) az = caz; if (Math.abs(el - cel) > .45) el = cel;
          const [px, py] = at(az, el), rad = (12 + r() * 45) * ppr / 650 / q * (1 + k), c = pal[(r() * pal.length + (caz < -1 ? 0 : 2)) % pal.length | 0];
          const g = n.createRadialGradient(px / q, py / q, 0, px / q, py / q, rad); g.addColorStop(0, rgb(c, .045 + r() * .05)); g.addColorStop(1, rgb(c, 0)); n.fillStyle = g; n.fillRect(px / q - rad, py / q - rad, rad * 2, rad * 2);
        }
      }
      n.globalCompositeOperation = 'destination-out'; // тёмные пылевые прожилки
      for (let i = 0; i < 160; i++) { const az = -1.2 + (r() - .5) * 1.8, el = .25 + (r() - .5) * .6, [px, py] = at(az, el), rad = (8 + r() * 30) * ppr / 650 / q; const g = n.createRadialGradient(px / q, py / q, 0, px / q, py / q, rad); g.addColorStop(0, 'rgba(0,0,0,.18)'); g.addColorStop(1, 'rgba(0,0,0,0)'); n.fillStyle = g; n.fillRect(px / q - rad, py / q - rad, rad * 2, rad * 2); }
      x.globalCompositeOperation = 'lighter'; x.imageSmoothingQuality = 'high'; x.drawImage(N, 0, 0, pw, ph); x.globalCompositeOperation = 'source-over';
    });
    jobs.push(() => { // звёзды + млечный путь
      x.globalCompositeOperation = 'lighter';
      for (let i = 0; i < (lo ? 4000 : 9000); i++) {
        const band = r() < .45, az = r() * TAU - Math.PI, el = band ? .35 * Math.sin(az * 1.0 + .7) + (r() + r() + r() - 1.5) * .12 : (r() - .5) * 2.4;
        const [px, py] = at(az, el), b = Math.pow(r(), 4), tint = r() < .3 ? [180, 200, 255] : r() < .2 ? [255, 220, 180] : [255, 255, 255];
        x.fillStyle = rgb(tint, .25 + b * .75); const s2 = .6 + b * 1.6; x.fillRect(px, py, s2, s2);
        if (b > .93) { const g = x.createRadialGradient(px, py, 0, px, py, 4 + b * 4); g.addColorStop(0, rgb(tint, .45)); g.addColorStop(1, rgb(tint, 0)); x.fillStyle = g; x.fillRect(px - 8, py - 8, 16, 16); x.fillStyle = rgb(tint, .25); x.fillRect(px - 6, py, 12 + s2, .7); x.fillRect(px, py - 6, .7, 12 + s2); }
      }
      x.globalCompositeOperation = 'source-over';
    });
    jobs.push(() => { // далёкое солнце
      const [px, py] = at(-.15, .42), R = .02 * ppr;
      x.globalCompositeOperation = 'lighter';
      const g = x.createRadialGradient(px, py, 0, px, py, R * 9); g.addColorStop(0, 'rgba(255,250,235,1)'); g.addColorStop(.08, 'rgba(255,236,200,.9)'); g.addColorStop(.2, 'rgba(255,190,140,.25)'); g.addColorStop(1, 'rgba(255,160,120,0)'); x.fillStyle = g; x.fillRect(px - R * 9, py - R * 9, R * 18, R * 18);
      x.fillStyle = 'rgba(255,240,220,.18)'; x.fillRect(px - R * 14, py - 1, R * 28, 2);
      x.globalCompositeOperation = 'source-over';
    });
    jobs.push(() => { // планета-гигант с кольцами
      const [px, py] = at(-1.2, .02), R = .2 * ppr, tilt = -.28;
      const ring = (front) => {
        x.save(); x.translate(px, py); x.rotate(tilt); x.scale(1, .26);
        x.beginPath(); if (front) x.rect(-R * 3, 0, R * 6, R * 3); else x.rect(-R * 3, -R * 3, R * 6, R * 3); x.clip();
        for (let k = 0; k < 70; k++) { const rr = R * (1.35 + k / 70 * .95), a = (.08 + .25 * Math.pow(Math.sin(k * .37) * .5 + .5, 2)) * (k > 44 && k < 49 ? .1 : 1); x.strokeStyle = `rgba(${215 - k},${190 - k},${160 - k * .5},${a.toFixed(3)})`; x.lineWidth = R * .95 / 70 * 1.6; x.beginPath(); x.arc(0, 0, rr, 0, TAU); x.stroke(); }
        x.restore();
      };
      ring(false);
      x.save(); x.beginPath(); x.arc(px, py, R, 0, TAU); x.clip();
      const bg = x.createLinearGradient(px, py - R, px, py + R); bg.addColorStop(0, '#d9a77a'); bg.addColorStop(.5, '#c48c62'); bg.addColorStop(1, '#a86e4c'); x.fillStyle = bg; x.fillRect(px - R, py - R, R * 2, R * 2);
      x.translate(px, py); x.rotate(tilt);
      for (let i = 0; i < 46; i++) { const yy = -R + r() * R * 2, hh = 2 + r() * R * .09; x.fillStyle = r() < .5 ? `rgba(250,225,190,${(r() * .25).toFixed(2)})` : `rgba(110,60,40,${(r() * .25).toFixed(2)})`; x.beginPath(); x.ellipse(0, yy, R * 1.2, hh, 0, 0, TAU); x.fill(); }
      x.fillStyle = 'rgba(160,70,50,.55)'; x.beginPath(); x.ellipse(R * .3, R * .35, R * .14, R * .07, 0, 0, TAU); x.fill(); // буря
      x.rotate(-tilt); x.translate(-px, -py);
      x.restore();
      { const sh = x.createLinearGradient(px + R * .75, py - R * .55, px - R * .75, py + R * .55); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(.52, 'rgba(0,0,10,.06)'); sh.addColorStop(.74, 'rgba(0,0,12,.82)'); sh.addColorStop(1, 'rgba(0,0,12,.96)'); x.fillStyle = sh; x.beginPath(); x.arc(px, py, R + .5, 0, TAU); x.fill();
      }
      x.globalCompositeOperation = 'lighter'; const at2 = x.createRadialGradient(px, py, R * .9, px, py, R * 1.1); at2.addColorStop(0, 'rgba(255,190,140,0)'); at2.addColorStop(.45, 'rgba(255,190,140,.3)'); at2.addColorStop(1, 'rgba(255,150,100,0)'); x.fillStyle = at2; x.beginPath(); x.arc(px, py, R * 1.1, 0, TAU); x.fill(); x.globalCompositeOperation = 'source-over';
      ring(true);
    });
    jobs.push(() => { // луна
      const [px, py] = at(-1.7, .3), R = .04 * ppr;
      x.save(); x.beginPath(); x.arc(px, py, R, 0, TAU); x.clip(); x.fillStyle = '#9da3ad'; x.fillRect(px - R, py - R, R * 2, R * 2);
      for (let i = 0; i < 40; i++) { const cx = px + (r() - .5) * R * 2, cy = py + (r() - .5) * R * 2, cr = r() * R * .22; x.fillStyle = 'rgba(60,64,72,.45)'; x.beginPath(); x.arc(cx, cy, cr, 0, TAU); x.fill(); x.fillStyle = 'rgba(220,225,235,.25)'; x.beginPath(); x.arc(cx - cr * .25, cy - cr * .25, cr * .7, 0, TAU); x.fill(); }
      const sh = x.createLinearGradient(px + R, py, px - R, py); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(.45, 'rgba(0,0,8,.2)'); sh.addColorStop(.75, 'rgba(0,0,8,.92)'); x.fillStyle = sh; x.fillRect(px - R, py - R, R * 2, R * 2); x.restore();
    });
    // дым-«пух» для пара
    const puff = cv(64, 64), pxx = puff.getContext('2d'), pg = pxx.createRadialGradient(32, 32, 0, 32, 32, 32); pg.addColorStop(0, 'rgba(255,255,255,.9)'); pg.addColorStop(.5, 'rgba(255,255,255,.35)'); pg.addColorStop(1, 'rgba(255,255,255,0)'); pxx.fillStyle = pg; pxx.fillRect(0, 0, 64, 64);
    return { jobs, done: () => ({ pano: P, pw, ph, puff }) };
  }

  /* ---------- 3D: камера, отсечение по ближней плоскости ---------- */
  let C = null; // текущая камера
  function cam(w, h) { const hd = S.yaw, F = w * .72; C = { w, h, F, hor: h * .5, sn: Math.sin(hd), cs: Math.cos(hd), cz: S.z, head: hd }; }
  const tr = (X, Y, Z) => { const dx = X, dz = Z - C.cz; return [dx * C.cs - dz * C.sn, Y - camH, dx * C.sn + dz * C.cs]; };
  const NEAR = .06;
  function poly(x, pts, col) { // pts: [[x,y,z],...] мировые
    let v = pts.map(p => tr(p[0], p[1], p[2])), out = [];
    for (let i = 0; i < v.length; i++) { const a = v[i], b = v[(i + 1) % v.length], ia = a[2] >= NEAR, ib = b[2] >= NEAR; if (ia) out.push(a); if (ia !== ib) { const t = (NEAR - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]); } }
    if (out.length < 3) return false;
    x.fillStyle = col; x.beginPath();
    for (let i = 0; i < out.length; i++) { const p = out[i], sx = C.w / 2 + p[0] * C.F / p[2], sy = C.hor - p[1] * C.F / p[2]; i ? x.lineTo(sx, sy) : x.moveTo(sx, sy); }
    x.closePath(); x.fill(); return true;
  }
  const proj = (X, Y, Z) => { const p = tr(X, Y, Z); return p[2] < NEAR ? null : [C.w / 2 + p[0] * C.F / p[2], C.hor - p[1] * C.F / p[2], p[2]]; };
  const dirXY = (az, el) => { const a = az - C.head; if (Math.cos(a) <= .05) return null; return [C.w / 2 + Math.tan(a) * C.F, C.hor - el / Math.cos(a) * C.F]; };

  /* ---------- свет коридора ---------- */
  const lampBroken = i => hash(i, 41) % 100 < 18;
  function lampLvl(i) { // яркость лампы на сегменте i (лампы через сегмент)
    if (i % 2) return 0;
    let v = .9 + S.beat * .35;
    if (lampBroken(i)) { const n = Math.sin(S.t * 23 + i) * Math.sin(S.t * 7.3 + i * 3) + Math.sin(S.t * 1.3 + i); v *= n > .6 ? 1 : n > -.2 ? .15 : .55; }
    return v;
  }
  const red = i => i % 14 === 7; // аварийный красный маячок
  function segLight(i, z) { const l = Math.max(lampLvl(i), lampLvl(i - 1) * .5, lampLvl(i + 1) * .5, .1); return l * Math.exp(-Math.max(0, z - S.z) / 14); }
  const col = (c, k, a) => rgb([c[0] * k, c[1] * k, c[2] * k], a);
  const WALL = [74, 82, 90], WALL2 = [60, 67, 76], FLOOR = [58, 62, 66], CEIL = [50, 56, 64], STRIPE = [217, 163, 26], PANEL = [50, 56, 64];

  function drawSeg(x, i) {
    const z0 = i * SEG, z1 = z0 + SEG, L = segLight(i, z0 + 1), Lr = red(i) ? (.5 + .5 * Math.sin(S.t * 4)) * Math.exp(-Math.max(0, z0 - S.z) / 20) : 0;
    const tint = (c, k) => [c[0] * k + Lr * 28, c[1] * k * (1 - Lr * .25), c[2] * k * (1 - Lr * .25)];
    const C2 = (c, k, a) => rgb(tint(c, k), a);
    // пол с решёткой
    poly(x, [[-CW, 0, z0], [CW, 0, z0], [CW, 0, z1], [-CW, 0, z1]], C2(FLOOR, L));
    for (let k = 0; k < 4; k++) { const zz = z0 + k * SEG / 4; poly(x, [[-CW + .25, .001, zz], [CW - .25, .001, zz], [CW - .25, .001, zz + .06], [-CW + .25, .001, zz + .06]], C2(FLOOR, L * .55)); }
    poly(x, [[-.35, .002, z0], [.35, .002, z0], [.35, .002, z1], [-.35, .002, z1]], C2([90, 94, 100], L));
    // светящиеся полосы у стен в полу
    const gl = .5 + .5 * Math.sin(S.t * 2 + i * .7) * .3 + S.beat * .4;
    poly(x, [[-CW + .05, .003, z0 + .1], [-CW + .14, .003, z0 + .1], [-CW + .14, .003, z1 - .1], [-CW + .05, .003, z1 - .1]], rgb([40 * gl, 190 * gl, 230 * gl]));
    poly(x, [[CW - .14, .003, z0 + .1], [CW - .05, .003, z0 + .1], [CW - .05, .003, z1 - .1], [CW - .14, .003, z1 - .1]], rgb([40 * gl, 190 * gl, 230 * gl]));
    // потолок и лампа
    poly(x, [[-CW, CH, z0], [CW, CH, z0], [CW, CH, z1], [-CW, CH, z1]], C2(CEIL, L * .8));
    poly(x, [[-1.2, CH - .001, z0 + .9], [1.2, CH - .001, z0 + .9], [1.2, CH - .001, z0 + 1.1], [-1.2, CH - .001, z0 + 1.1]], C2(CEIL, L * .5));
    const lv = lampLvl(i);
    if (!(i % 2)) poly(x, [[-.45, CH - .01, z0 + .55], [.45, CH - .01, z0 + .55], [.45, CH - .01, z0 + 1.45], [-.45, CH - .01, z0 + 1.45]], lv > .3 ? rgb([255 * Math.min(1, lv), 236 * Math.min(1, lv), 200 * Math.min(1, lv)]) : rgb([40, 42, 46]));
    // правая стена: панели, трубы, экраны
    poly(x, [[CW, 0, z0], [CW, CH, z0], [CW, CH, z1], [CW, 0, z1]], C2(i % 2 ? WALL : WALL2, L * .85));
    poly(x, [[CW - .001, .9, z0 + .15], [CW - .001, 2.2, z0 + .15], [CW - .001, 2.2, z1 - .15], [CW - .001, .9, z1 - .15]], C2(PANEL, L));
    poly(x, [[CW - .18, 2.45, z0], [CW - .18, 2.62, z0], [CW - .18, 2.62, z1], [CW - .18, 2.45, z1]], C2([120, 112, 96], L)); // трубы
    poly(x, [[CW - .14, 2.72, z0], [CW - .14, 2.82, z0], [CW - .14, 2.82, z1], [CW - .14, 2.72, z1]], C2([140, 60, 50], L));
    poly(x, [[CW - .16, .35, z0], [CW - .16, .5, z0], [CW - .16, .5, z1], [CW - .16, .35, z1]], C2([100, 110, 90], L));
    if (hash(i, 5) % 5 === 0) { // экран на стене: светится сам, мигает в такт
      const e = .7 + .3 * Math.sin(S.t * 3 + i) + S.beat * .3, c = hash(i, 6) % 2 ? [60, 220, 255] : [255, 170, 60];
      poly(x, [[CW - .002, 1.25, z0 + .5], [CW - .002, 1.9, z0 + .5], [CW - .002, 1.9, z0 + 1.5], [CW - .002, 1.25, z0 + 1.5]], rgb([c[0] * .18 * e, c[1] * .18 * e, c[2] * .18 * e]));
      for (let k = 0; k < 4; k++) { const yy = 1.35 + k * .13, ln = .3 + ((hash(i, k + 9) % 50) / 100) * (.6 + .4 * Math.sin(S.t * 2 + k)); poly(x, [[CW - .003, yy, z0 + .6], [CW - .003, yy + .05, z0 + .6], [CW - .003, yy + .05, z0 + .6 + ln], [CW - .003, yy, z0 + .6 + ln]], rgb([c[0] * e, c[1] * e, c[2] * e], .8)); }
    }
    // левая стена: низ, верх, рамы окон (между ними — космос)
    poly(x, [[-CW, 0, z0], [-CW, WIN0, z0], [-CW, WIN0, z1], [-CW, 0, z1]], C2(WALL2, L * .85));
    poly(x, [[-CW, WIN1, z0], [-CW, CH, z0], [-CW, CH, z1], [-CW, WIN1, z1]], C2(WALL2, L * .85));
    poly(x, [[-CW + .08, WIN0 - .1, z0], [-CW + .08, WIN0, z0], [-CW + .08, WIN0, z1], [-CW + .08, WIN0 - .1, z1]], C2([120, 128, 140], L)); // подоконник
    poly(x, [[-CW, WIN0, z0], [-CW, WIN1, z0], [-CW, WIN1, z0 + .12], [-CW, WIN0, z0 + .12]], C2([58, 62, 70], L)); // стойка
    poly(x, [[-CW + .1, WIN0, z0 + .12], [-CW + .1, WIN1, z0 + .12], [-CW, WIN1, z0 + .12], [-CW, WIN0, z0 + .12]], C2([40, 44, 50], L));
        poly(x, [[-CW + .001, WIN0, z0 + .12], [-CW + .001, WIN1, z0 + .12], [-CW + .001, WIN1, z1], [-CW + .001, WIN0, z1]], `rgba(130,170,210,${(.035 + L * .03).toFixed(3)})`); // стекло
    // переборка с жёлто-чёрными полосами каждые 8 сегментов
    if (i % 8 === 0) {
      const d = .32, k = L * 1.05, fr = [[-CW, 0], [-CW + d, 0], [-CW + d, CH - d], [CW - d, CH - d], [CW - d, 0], [CW, 0], [CW, CH], [-CW, CH]];
      poly(x, fr.map(p => [p[0], p[1], z0]), C2([86, 90, 98], k));
      poly(x, [[-CW + d, 0, z0], [-CW + d, CH - d, z0], [-CW + d, CH - d, z0 + .5], [-CW + d, 0, z0 + .5]], C2([60, 64, 72], k));
      poly(x, [[CW - d, 0, z0], [CW - d, CH - d, z0], [CW - d, CH - d, z0 + .5], [CW - d, 0, z0 + .5]], C2([60, 64, 72], k));
      poly(x, [[-CW + d, CH - d, z0], [CW - d, CH - d, z0], [CW - d, CH - d, z0 + .5], [-CW + d, CH - d, z0 + .5]], C2([50, 54, 60], k));
      for (let s = 0; s < 10; s++) { const xa = -CW + d + s * (CW * 2 - d * 2) / 10; if (s % 2) poly(x, [[xa, CH - d - .001, z0 - .001], [xa + .22, CH - d - .001, z0 - .001], [xa + .22 + .1, CH - .001, z0 - .001], [xa + .1, CH - .001, z0 - .001]], C2(STRIPE, k)); }
      for (const sd of [-1, 1]) for (let s = 0; s < 7; s++) { const ya = s * (CH - d) / 7; if (s % 2) poly(x, [[sd * (CW - d / 2) - d / 2, ya, z0 - .001], [sd * (CW - d / 2) + d / 2, ya + .12, z0 - .001], [sd * (CW - d / 2) + d / 2, ya + .3, z0 - .001], [sd * (CW - d / 2) - d / 2, ya + .18, z0 - .001]], C2(STRIPE, k)); }
    }
    if (red(i)) { const p = proj(CW - .1, CH - .25, z0 + 1); if (p) { const a = (.5 + .5 * Math.sin(S.t * 4)), rr = Math.max(2, 1.2 * C.F / p[2]); x.globalCompositeOperation = 'lighter'; const g = x.createRadialGradient(p[0], p[1], 0, p[0], p[1], rr); g.addColorStop(0, `rgba(255,60,40,${(.8 * a).toFixed(3)})`); g.addColorStop(1, 'rgba(255,30,20,0)'); x.fillStyle = g; x.fillRect(p[0] - rr, p[1] - rr, rr * 2, rr * 2); x.globalCompositeOperation = 'source-over'; } }
  }
  function lampGlow(x, i) { // световое пятно под лампой и ореол
    const lv = lampLvl(i); if (lv < .3) return;
    const zc = i * SEG + 1, p = proj(0, CH - .02, zc), f = proj(0, 0, zc); if (!p || !f) return; const k = Math.exp(-(zc - S.z) / 17) * lv;
    x.globalCompositeOperation = 'lighter';
    let rr = 1.6 * C.F / p[2]; let g = x.createRadialGradient(p[0], p[1], 0, p[0], p[1], rr); g.addColorStop(0, `rgba(255,236,200,${(.35 * k).toFixed(3)})`); g.addColorStop(1, 'rgba(255,220,180,0)'); x.fillStyle = g; x.fillRect(p[0] - rr, p[1] - rr, rr * 2, rr * 2);
    rr = 1.9 * C.F / f[2]; x.save(); x.translate(f[0], f[1]); x.scale(1, .3); g = x.createRadialGradient(0, 0, 0, 0, 0, rr); g.addColorStop(0, `rgba(255,230,190,${(.22 * k).toFixed(3)})`); g.addColorStop(1, 'rgba(255,220,180,0)'); x.fillStyle = g; x.fillRect(-rr, -rr, rr * 2, rr * 2); x.restore();
    x.globalCompositeOperation = 'source-over';
  }

  /* ---------- монстры ---------- */
  function spawn() {
    const fl = Math.random() < .3, z = S.z + 26 + Math.random() * 14;
    S.mon.push({ k: fl ? 'f' : 'c', x: (Math.random() - .5) * 2.8, y: fl ? 1.2 + Math.random() * 1 : 0, z, hp: (fl ? 2 : 3) + (S.kills > 30 ? 1 : 0), v: fl ? .9 + Math.random() * .5 : 1.3 + Math.random() * .9, ph: Math.random() * TAU, hit: 0, atk: 0, sway: Math.random() * TAU });
  }
  function drawMon(x, m) {
    const p = proj(m.x, m.y, m.z); if (!p) return; const u = C.F / p[2], L = Math.min(1, segLight(Math.floor(m.z / SEG), m.z) + .15), px = p[0], py = p[1];
    if (u < 2) return;
    x.save(); x.translate(px, py);
    const fl = (c, a) => rgb([c[0] * L, c[1] * L, c[2] * L], a), t = S.t * 9 + m.ph;
    if (m.k === 'c') { // ползун: горбатое тело, четыре тонкие лапы, два костяных серпа
      x.strokeStyle = fl([60, 44, 42]); x.lineCap = 'round'; x.lineWidth = Math.max(1, .05 * u);
      for (let k = 0; k < 4; k++) { const sd = k < 2 ? -1 : 1, fw = k % 2, a = Math.sin(t + k * 1.6) * .12; x.beginPath(); x.moveTo(sd * .18 * u, -.32 * u); x.lineTo(sd * (.5 + fw * .08) * u, -(.55 + a) * u); x.lineTo(sd * (.62 + fw * .12 + a) * u, 0); x.stroke(); }
      x.fillStyle = fl([168, 136, 122]); x.beginPath(); x.ellipse(0, -.36 * u, .34 * u, .24 * u, 0, 0, TAU); x.fill();
      x.fillStyle = fl([120, 90, 84]); for (let k = 0; k < 3; k++) { x.beginPath(); x.ellipse(0, -(.48 - k * .08) * u, (.26 - k * .04) * u, .05 * u, 0, Math.PI, 0); x.fill(); }
      x.fillStyle = fl([190, 160, 146]); x.beginPath(); x.ellipse(0, -.27 * u, .17 * u, .14 * u, 0, 0, TAU); x.fill();
      x.fillStyle = fl([70, 30, 30]); x.beginPath(); x.ellipse(0, -.2 * u, .09 * u, .045 * u + Math.max(0, Math.sin(t * .7)) * .03 * u, 0, 0, TAU); x.fill();
      const sw = m.atk > 0 ? Math.sin(m.atk * 12) * .5 : Math.sin(t * .5) * .1;
      x.strokeStyle = fl([226, 214, 190]); x.lineWidth = Math.max(1, .045 * u);
      for (const sd of [-1, 1]) { x.beginPath(); x.moveTo(sd * .22 * u, -.42 * u); x.quadraticCurveTo(sd * .55 * u, -(.95 + sw) * u, sd * (.3 - sw * .2) * u, -(.75 + sw * .5) * u); x.stroke(); }
      x.globalCompositeOperation = 'lighter'; x.fillStyle = `rgba(255,170,40,${(.85 + .15 * Math.sin(t)).toFixed(2)})`;
      for (const [ex, ey] of [[-.07, -.31], [.07, -.31], [0, -.36]]) { x.beginPath(); x.arc(ex * u, ey * u, Math.max(.8, .028 * u), 0, TAU); x.fill(); }
    } else { // плавун: пульсирующий мешок со щупальцами, светится изнутри
      const pul = 1 + .08 * Math.sin(t * .6) + S.beat * .1, y0 = Math.sin(S.t * 1.7 + m.sway) * .08 * u;
      x.strokeStyle = fl([110, 70, 110], .9); x.lineWidth = Math.max(1, .03 * u);
      for (let k = 0; k < 6; k++) { const ax = (k - 2.5) * .07 * u; x.beginPath(); x.moveTo(ax, y0 + .12 * u); x.bezierCurveTo(ax + Math.sin(t * .5 + k) * .12 * u, y0 + .4 * u, ax - Math.sin(t * .4 + k) * .15 * u, y0 + .6 * u, ax + Math.sin(t * .3 + k * 2) * .1 * u, y0 + .85 * u); x.stroke(); }
      const g = x.createRadialGradient(0, y0 - .05 * u, .02 * u, 0, y0, .32 * u * pul); g.addColorStop(0, fl([230, 170, 220])); g.addColorStop(.6, fl([140, 80, 130])); g.addColorStop(1, fl([70, 40, 70])); x.fillStyle = g; x.beginPath(); x.ellipse(0, y0, .3 * u * pul, .26 * u * pul, 0, 0, TAU); x.fill();
      x.strokeStyle = fl([90, 30, 70], .6); x.lineWidth = Math.max(.6, .015 * u); for (let k = 0; k < 5; k++) { x.beginPath(); x.moveTo(0, y0 - .2 * u); x.quadraticCurveTo((k - 2) * .15 * u, y0, (k - 2) * .1 * u, y0 + .22 * u); x.stroke(); }
      x.globalCompositeOperation = 'lighter'; const g2 = x.createRadialGradient(0, y0, 0, 0, y0, .2 * u); g2.addColorStop(0, `rgba(140,255,150,${(.55 + .3 * S.beat).toFixed(2)})`); g2.addColorStop(1, 'rgba(80,255,120,0)'); x.fillStyle = g2; x.fillRect(-.2 * u, y0 - .2 * u, .4 * u, .4 * u);
    }
    x.globalCompositeOperation = 'source-over';
    if (m.hit > 0) { x.globalAlpha = m.hit * 2; x.fillStyle = '#fff'; x.beginPath(); x.ellipse(0, (m.k === 'c' ? -.36 : 0) * u, .35 * u, .27 * u, 0, 0, TAU); x.fill(); x.globalAlpha = 1; }
    x.restore();
    m.sx = px; m.sy = py - (m.k === 'c' ? .36 : 0) * u; m.su = u;
  }
  function kill(m, perf) {
    S.kills++; S.best = Math.max(S.best, S.kills);
    const c = m.k === 'c' ? [110, 30, 26] : [80, 200, 110];
    for (let i = 0; i < 18; i++) S.fx.push({ x: m.x, y: m.y + (m.k === 'c' ? .35 : 0), z: m.z, vx: (Math.random() - .5) * 3, vy: Math.random() * 3, vz: (Math.random() - .5) * 2, t: 0, life: .6 + Math.random() * .5, c });
    S.pops.push({ s: perf ? 'PERFECT' : '+1', x: m.x, y: m.y + .9, z: m.z, t: 0 });
  }
  function fire() {
    if (S.cd > 0) return; S.cd = .17; S.recoil = 1; S.flash = 1;
    const perf = S.beat > .6, cx = C.w / 2, cy = C.hor; let best = null, bd = 1e9;
    for (const m of S.mon) if (m.sx !== undefined && m.z - S.z > .5) { const d = Math.hypot(m.sx - cx, (m.sy - cy) * .6) - m.su * .35; if (d < C.w * .14 && d < bd) { bd = d; best = m; } }
    let tx = cx, ty = cy;
    if (best) { best.hp -= perf ? 2 : 1; best.hit = .25; tx = best.sx; ty = best.sy; if (best.hp <= 0) { kill(best, perf); S.mon.splice(S.mon.indexOf(best), 1); } }
    S.bolts.push({ tx, ty, t: 0, perf });
  }

  /* ---------- шаг ---------- */
  function step(env) {
    const now = performance.now(); if (!S.last || now - S.last > 1000) S.last = now - 16; let dt = (now - S.last) / 1000; if (dt < .004) return; S.last = now; dt = Math.min(dt, .1);
    const A = env.A || {}, K = env.GK || new Set(), P = env.GKP || new Set(), pl = !!A.playing;
    S.t += dt; S.beat = Math.max(S.beat * Math.exp(-dt * 4), pl ? (A.beatEnv || 0) : 0);
    let tSpd = 1.2, tYaw = 0;
    if (S.play) {
      tSpd = K.has('KeyW') || K.has('ArrowUp') ? 2.2 : K.has('KeyS') || K.has('ArrowDown') ? 0 : 1.1;
      const turn = (K.has('KeyA') || K.has('ArrowLeft') ? -1 : 0) + (K.has('KeyD') || K.has('ArrowRight') ? 1 : 0);
      S.yawV = lerp(S.yawV, turn * 1.3, 1 - Math.exp(-dt * 8)); S.yaw = clamp(S.yaw + S.yawV * dt, -1.35, .6);
      if (K.has('Space') || K.has('KeyJ') || K.has('Mouse0') || P.has('Space') || P.has('KeyJ') || P.has('Mouse0') || K.has('ControlLeft')) fire();
    } else { // демо: идёт и стреляет в такт; иногда встаёт у окна и смотрит на космос
      S.modeT -= dt;
      if (S.modeT < 0) { if (S.mode === 'walk' && !S.mon.length) { S.mode = 'gaze'; S.modeT = 14 + Math.random() * 10; } else if (S.mode === 'gaze') { S.mode = 'walk'; S.gz = undefined; S.modeT = 25 + Math.random() * 20; } else S.modeT = 2; }
      if (S.mode === 'gaze') { if (S.gz === undefined) { let gi = Math.floor(S.z / SEG) + 2; if (gi % 8 === 0 || gi % 8 === 7) gi += 2; S.gz = gi * SEG + 1.05; } const left = S.gz - S.z; tSpd = left > .05 ? Math.min(1.2, left * .9) : 0; if (left < 1) tYaw = -1.15 + .15 * Math.sin(S.t * .12); } else tYaw = .08 * Math.sin(S.t * .1);
      S.yaw = lerp(S.yaw, tYaw, 1 - Math.exp(-dt * 1.1));
      const near = S.mon.filter(m => m.z - S.z < 20 && m.z - S.z > .8 && m.sx !== undefined && Math.abs(m.sx - C.w / 2) < C.w * .3).sort((a, b) => a.z - b.z)[0];
      if (near) { S.yaw = lerp(S.yaw, S.yaw + Math.atan2(m2x(near), near.z - S.z) * .5, 1 - Math.exp(-dt * 4)); if ((pl ? A.beat : Math.random() < dt * 3) || near.z - S.z < 4) fire(); }
    }
    S.spd = lerp(S.spd, tSpd, 1 - Math.exp(-dt * 2.2)); S.z += S.spd * dt;
    S.cd -= dt; S.recoil = Math.max(0, S.recoil - dt * 8); S.flash = Math.max(0, S.flash - dt * 10); S.hurt = Math.max(0, S.hurt - dt * 1.5); S.hint = Math.max(0, S.hint - dt);
    // монстры: появляются в такт, только пока идёшь (у окна спокойно)
    if (S.spd > .4 && S.mode !== 'gaze') { S.spawnT -= dt; if ((pl && A.beat && Math.random() < .3 && S.spawnT < 0) || S.spawnT < -3) { if (S.mon.length < 7) spawn(); S.spawnT = 1.4 + Math.random() * 2; } }
    for (let j = S.mon.length - 1; j >= 0; j--) {
      const m = S.mon[j], d = m.z - S.z; m.hit = Math.max(0, m.hit - dt);
      if (d > 1.1) { m.z -= m.v * dt * (1 + S.beat * .4); m.x = lerp(m.x, 0, dt * .25); } else { m.atk += dt; if (m.atk > .7) { m.atk = 0; S.hp -= 9; S.hurt = 1; } }
      if (d < -1 || d > 60) S.mon.splice(j, 1);
    }
    if (S.hp <= 0 && !S.dead) { S.dead = 2.5; S.mon.length = 0; }
    if (S.dead) { S.dead -= dt; if (S.dead <= 0) { S.dead = 0; S.hp = 100; S.kills = 0; } } else S.hp = Math.min(100, S.hp + dt * 2);
    for (let j = S.fx.length - 1; j >= 0; j--) { const f = S.fx[j]; f.t += dt; f.x += f.vx * dt; f.y = Math.max(0, f.y + f.vy * dt); f.z += f.vz * dt; f.vy -= 9 * dt; if (f.t > f.life) S.fx.splice(j, 1); }
    for (let j = S.bolts.length - 1; j >= 0; j--) { S.bolts[j].t += dt; if (S.bolts[j].t > .12) S.bolts.splice(j, 1); }
    for (let j = S.pops.length - 1; j >= 0; j--) { const q = S.pops[j]; q.t += dt; q.y += dt * .6; if (q.t > 1) S.pops.splice(j, 1); }
    // пар из труб
    const i0 = Math.floor(S.z / SEG);
    for (let i = i0; i < i0 + 14; i++) if (hash(i, 77) % 7 === 0 && Math.random() < dt * 6) S.steam.push({ x: CW - .2, y: 2.55, z: i * SEG + 1, vx: -.5 - Math.random() * .4, vy: .25 + Math.random() * .2, t: 0, life: 2.5 + Math.random() * 1.5, s: .3 });
    for (let j = S.steam.length - 1; j >= 0; j--) { const q = S.steam[j]; q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 1 - dt * .6; q.s += dt * .5; if (q.t > q.life || q.z < S.z) S.steam.splice(j, 1); }
    // космос: корабли, обломки, события
    if (S.ships.length < 3 && Math.random() < dt / 14) { const big = Math.random() < .2, dir = Math.random() < .5 ? 1 : -1; S.ships.push({ az: dir > 0 ? -2.9 : .2, el: -.25 + Math.random() * .6, v: dir * (big ? .012 : .025 + Math.random() * .04), sz: big ? .16 + Math.random() * .08 : .025 + Math.random() * .04, big, t: 0, seed: Math.random() * 1e6 | 0 }); }
    for (let j = S.ships.length - 1; j >= 0; j--) { const q = S.ships[j]; q.az += q.v * dt; q.t += dt; if (q.az < -3.2 || q.az > .5) S.ships.splice(j, 1); }
    if (S.debris.length < 10 && Math.random() < dt / 3) S.debris.push({ az: -2.8 + Math.random() * .4, el: -.4 + Math.random() * .8, v: .015 + Math.random() * .03, sz: .006 + Math.random() * .02, rot: Math.random() * TAU, vr: (Math.random() - .5) * 1.2, seed: Math.random() * 1e6 | 0 });
    for (let j = S.debris.length - 1; j >= 0; j--) { const q = S.debris[j]; q.az += q.v * dt; q.rot += q.vr * dt; if (q.az > .4) S.debris.splice(j, 1); }
    S.evT -= dt; if (S.evT < 0) { S.ev = { k: Math.random() < .5 ? 'nova' : 'comet', az: -2.3 + Math.random() * 1.8, el: -.1 + Math.random() * .45, t: 0, dir: Math.random() < .5 ? 1 : -1 }; S.evT = 50 + Math.random() * 60; }
    if (S.ev) { S.ev.t += dt; if (S.ev.t > 9) S.ev = null; }
  }
  const m2x = m => { const p = tr(m.x, m.y, m.z); return p[0]; };

  /* ---------- кадр ---------- */
  function drawSpace(x, w, h) {
    const ppr = PPR(), az0 = C.head - Math.atan(w / 2 / C.F), az1 = C.head + Math.atan(w / 2 / C.F), elT = Math.atan(C.hor / C.F), elB = -Math.atan((h - C.hor) / C.F);
    const sx0 = (az0 + Math.PI) * ppr, sw = (az1 - az0) * ppr, sy0 = SP.ph / 2 - elT * ppr, sh = (elT - elB) * ppr;
    const blit = () => { let a = ((sx0 % SP.pw) + SP.pw) % SP.pw; const first = Math.min(sw, SP.pw - a); x.drawImage(SP.pano, a, sy0, first, sh, 0, 0, w * first / sw, h); if (first < sw) x.drawImage(SP.pano, 0, sy0, sw - first, sh, w * first / sw, 0, w * (sw - first) / sw, h); };
    blit();
    if (S.beat > .05) { x.globalCompositeOperation = 'lighter'; x.globalAlpha = S.beat * .14; blit(); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; }
    // обломки
    for (const q of S.debris) { const p = dirXY(q.az, q.el); if (!p) continue; const s2 = q.sz * C.F, r = rng(q.seed); x.save(); x.translate(p[0], p[1]); x.rotate(q.rot); x.fillStyle = '#5b5f66'; x.beginPath(); for (let k = 0; k < 7; k++) { const a = k / 7 * TAU, rr = s2 * (.5 + r() * .6); k ? x.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : x.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } x.closePath(); x.fill(); x.fillStyle = 'rgba(255,210,170,.35)'; x.fillRect(-s2 * .3, -s2 * .5, s2 * .6, s2 * .2); x.restore(); }
    // корабли
    for (const q of S.ships) {
      const p = dirXY(q.az, q.el); if (!p) continue; const L = q.sz * C.F, d = Math.sign(q.v), r = rng(q.seed);
      x.save(); x.translate(p[0], p[1]); x.scale(d, 1);
      x.globalCompositeOperation = 'lighter'; const eg = x.createRadialGradient(-L * .55, 0, 0, -L * .55, 0, L * .35); eg.addColorStop(0, 'rgba(140,200,255,.95)'); eg.addColorStop(1, 'rgba(80,140,255,0)'); x.fillStyle = eg; x.fillRect(-L * .9, -L * .35, L * .7, L * .7); x.globalCompositeOperation = 'source-over';
      x.fillStyle = '#2a2e36'; x.beginPath(); x.moveTo(L * .55, 0); x.lineTo(L * .2, -L * .09); x.lineTo(-L * .5, -L * .11); x.lineTo(-L * .55, -L * .05); x.lineTo(-L * .55, L * .06); x.lineTo(-L * .45, L * .1); x.lineTo(L * .25, L * .08); x.closePath(); x.fill();
      if (q.big) { x.fillStyle = '#353a44'; x.fillRect(-L * .3, -L * .2, L * .25, L * .1); x.fillRect(-L * .1, L * .07, L * .3, L * .06); }
      x.fillStyle = 'rgba(200,210,230,.5)'; x.fillRect(-L * .5, -L * .11, L * .7, Math.max(1, L * .012));
      x.fillStyle = 'rgba(255,230,170,.9)'; for (let k = 0; k < (q.big ? 40 : 8); k++) x.fillRect(-L * .45 + r() * L * .8, -L * .06 + r() * L * .12, Math.max(.7, L * .01), Math.max(.7, L * .008));
      const bl = Math.sin(q.t * 4) > .7; if (bl) { x.fillStyle = '#ff3b30'; x.fillRect(L * .5, -1, 2, 2); x.fillStyle = '#3bff6a'; x.fillRect(-L * .5, -L * .11, 2, 2); }
      x.restore();
    }
    // события: далёкая вспышка или комета
    if (S.ev) { const e = S.ev, p = dirXY(e.az + (e.k === 'comet' ? e.dir * e.t * .05 : 0), e.el - (e.k === 'comet' ? e.t * .02 : 0)); if (p) {
      x.globalCompositeOperation = 'lighter';
      if (e.k === 'nova') { const a = Math.min(1, e.t * 3) * Math.max(0, 1 - e.t / 9), R = C.F * (.01 + e.t * .012); const g = x.createRadialGradient(p[0], p[1], 0, p[0], p[1], R * 2.5); g.addColorStop(0, `rgba(255,255,255,${a.toFixed(3)})`); g.addColorStop(.15, `rgba(160,200,255,${(a * .7).toFixed(3)})`); g.addColorStop(1, 'rgba(120,80,255,0)'); x.fillStyle = g; x.fillRect(p[0] - R * 2.5, p[1] - R * 2.5, R * 5, R * 5); x.strokeStyle = `rgba(150,210,255,${(a * .5).toFixed(3)})`; x.lineWidth = 2; x.beginPath(); x.arc(p[0], p[1], R * 1.6, 0, TAU); x.stroke(); }
      else { const a = Math.min(1, e.t) * Math.max(0, 1 - e.t / 9), L = C.F * .12, g = x.createLinearGradient(p[0], p[1], p[0] - e.dir * L, p[1] - L * .35); g.addColorStop(0, `rgba(220,240,255,${a.toFixed(3)})`); g.addColorStop(1, 'rgba(120,180,255,0)'); x.strokeStyle = g; x.lineWidth = 3; x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(p[0] - e.dir * L, p[1] - L * .35); x.stroke(); x.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`; x.beginPath(); x.arc(p[0], p[1], 2.5, 0, TAU); x.fill(); }
      x.globalCompositeOperation = 'source-over'; } }
  }
  function render(R, w, h, env) {
    const x = R.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'low';
    cam(w, h);
    drawSpace(x, w, h);
    const i0 = Math.floor(S.z / SEG), iF = i0 + Math.ceil(FAR / SEG);
    // дальний торец: коридор уходит в темноту, а не обрывается в космос
    { const ze = (iF + 1) * SEG; poly(x, [[-CW - .01, -.01, ze], [CW + .01, -.01, ze], [CW + .01, CH + .01, ze], [-CW - .01, CH + .01, ze]], '#050608');
      const p = proj(0, camH, ze); if (p) { const rr = 3 * C.F / p[2], g = x.createRadialGradient(p[0], p[1], 0, p[0], p[1], rr); g.addColorStop(0, `rgba(60,70,80,${(.25 + S.beat * .1).toFixed(3)})`); g.addColorStop(1, 'rgba(20,24,30,0)'); x.fillStyle = g; x.fillRect(p[0] - rr, p[1] - rr, rr * 2, rr * 2); } }
    for (let i = iF; i >= i0; i--) {
      drawSeg(x, i); lampGlow(x, i);
      const z0 = i * SEG, z1 = z0 + SEG;
      for (const m of S.mon) if (m.z >= z0 && m.z < z1) drawMon(x, m);
    }
    // конец видимости: дальний торец — тьма
    // пар
    for (const q of S.steam) { const p = proj(q.x, q.y, q.z); if (!p) continue; const rr = q.s * C.F / p[2], a = Math.sin(Math.PI * q.t / q.life) * .16 * Math.min(1, segLight(Math.floor(q.z / SEG), q.z) + .3); x.globalAlpha = a; x.drawImage(SP.puff, p[0] - rr, p[1] - rr, rr * 2, rr * 2); }
    x.globalAlpha = 1;
    // брызги
    for (const f of S.fx) { const p = proj(f.x, f.y, f.z); if (!p) continue; const s2 = Math.max(1, .04 * C.F / p[2]); x.fillStyle = rgb(f.c, 1 - f.t / f.life); x.fillRect(p[0] - s2 / 2, p[1] - s2 / 2, s2, s2); }
    // очки над убитыми
    const fs = Math.max(8, h * .03); x.font = `800 ${fs | 0}px system-ui,sans-serif`; x.textAlign = 'center';
    for (const q of S.pops) { const p = proj(q.x, q.y, q.z); if (!p) continue; x.fillStyle = q.s === 'PERFECT' ? `rgba(120,230,255,${(1 - q.t).toFixed(2)})` : `rgba(255,220,140,${(1 - q.t).toFixed(2)})`; x.fillText(q.s, p[0], p[1]); }
    // выстрелы
    const gx = w * .74, gy = h * .86;
    for (const b of S.bolts) { const a = 1 - b.t / .12; x.globalCompositeOperation = 'lighter'; x.strokeStyle = b.perf ? `rgba(150,240,255,${a.toFixed(2)})` : `rgba(90,180,255,${a.toFixed(2)})`; x.lineWidth = Math.max(1.5, w * (b.perf ? .006 : .0035)); x.beginPath(); x.moveTo(gx - w * .07, gy - h * .1); x.lineTo(b.tx, b.ty); x.stroke(); const g = x.createRadialGradient(b.tx, b.ty, 0, b.tx, b.ty, w * .03); g.addColorStop(0, `rgba(180,230,255,${a.toFixed(2)})`); g.addColorStop(1, 'rgba(100,180,255,0)'); x.fillStyle = g; x.fillRect(b.tx - w * .03, b.ty - w * .03, w * .06, w * .06); x.globalCompositeOperation = 'source-over'; }
    // оружие (своя модель: компактная плазменная винтовка)
    if (S.play || S.mode !== 'gaze') {
      const rc = S.recoil * h * .015, k = w / 960; x.save(); x.translate(gx + rc * .5, gy + rc); x.scale(k, k);
      x.fillStyle = '#1d2126'; x.beginPath(); x.moveTo(-140, -60); x.lineTo(-40, -95); x.lineTo(60, -80); x.lineTo(120, 40); x.lineTo(150, 140); x.lineTo(-40, 140); x.lineTo(-90, 20); x.closePath(); x.fill();
      x.fillStyle = '#3a4048'; x.beginPath(); x.moveTo(-135, -62); x.lineTo(-40, -92); x.lineTo(-20, -70); x.lineTo(-110, -40); x.closePath(); x.fill();
      x.fillStyle = '#2b3036'; x.fillRect(-60, -40, 90, 60);
      const gl = .6 + .4 * Math.sin(S.t * 3) + S.beat * .5 + S.flash; x.fillStyle = `rgba(80,200,255,${Math.min(1, gl).toFixed(2)})`; x.fillRect(-100, -50, 70, 5); x.fillRect(-30, -30, 50, 4);
      x.fillStyle = '#d9a31a'; x.fillRect(10, 30, 40, 6);
      if (S.flash > 0) { x.globalCompositeOperation = 'lighter'; const g = x.createRadialGradient(-140, -62, 0, -140, -62, 60); g.addColorStop(0, `rgba(170,230,255,${S.flash.toFixed(2)})`); g.addColorStop(1, 'rgba(90,170,255,0)'); x.fillStyle = g; x.fillRect(-200, -122, 120, 120); x.globalCompositeOperation = 'source-over'; }
      x.restore();
      // прицел
      x.strokeStyle = 'rgba(160,230,255,.75)'; x.lineWidth = Math.max(1, w / 700); const cs = w * .012; x.beginPath(); x.moveTo(w / 2 - cs, C.hor); x.lineTo(w / 2 - cs * .4, C.hor); x.moveTo(w / 2 + cs * .4, C.hor); x.lineTo(w / 2 + cs, C.hor); x.moveTo(w / 2, C.hor - cs); x.lineTo(w / 2, C.hor - cs * .4); x.stroke();
    }
    // HUD: здоровье и счёт (вверху слева, нижнюю полосу занимает плеер)
    const hb = w * .16, hy = h * .05; x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(w * .03, hy, hb, h * .018); x.fillStyle = S.hp > 35 ? '#4fd8ff' : '#ff4a3a'; x.fillRect(w * .03, hy, hb * S.hp / 100, h * .018);
    x.font = `700 ${Math.max(8, h * .028) | 0}px system-ui,sans-serif`; x.textAlign = 'left'; x.fillStyle = 'rgba(200,235,255,.85)'; x.fillText('\u2715 ' + S.kills + (S.best ? '   \u2605 ' + S.best : ''), w * .03, hy + h * .06);
    // ранение, смерть, виньетка
    if (S.hurt > 0) { x.globalAlpha = S.hurt * .5; const g = x.createRadialGradient(w / 2, h / 2, h * .2, w / 2, h / 2, w * .7); g.addColorStop(0, 'rgba(160,0,0,0)'); g.addColorStop(1, 'rgba(160,0,0,1)'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.globalAlpha = 1; }
    if (S.dead) { x.fillStyle = `rgba(30,0,0,${Math.min(.85, (2.5 - S.dead) * .8).toFixed(2)})`; x.fillRect(0, 0, w, h); }
    vignette(x, w, h, .55);
    if (S.play && S.hint > 0) {
      const f2 = Math.max(9, Math.round(h * .032)); x.globalAlpha = Math.min(1, S.hint); x.font = `600 ${f2}px system-ui,sans-serif`; x.textAlign = 'center';
      const tx = 'W \u25B2   S \u25A0   A / D \u25C0 \u25B6   Space \u2726'; const tw = x.measureText(tx).width + f2 * 2; x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(w / 2 - tw / 2, h * .14 - f2 * 1.1, tw, f2 * 1.7); x.fillStyle = '#fff'; x.fillText(tx, w / 2, h * .14); x.globalAlpha = 1;
    }
    x.textAlign = 'left';
    if (S.fade < 1) { x.fillStyle = `rgba(0,0,0,${(1 - S.fade).toFixed(3)})`; x.fillRect(0, 0, w, h); }
  }

  return {
    get play() { return S.play; },
    setPlay(on) { on = !!on; if (on && !S.play) { S.hint = 5; S.hp = 100; } S.play = on; },
    state: S,
    draw(x, W, H, dt, big, env) {
      env = env || {}; if (!(W > 4 && H > 4)) return;
      if (!S.gen) S.gen = genSpace(env.lo);
      if (!SP) { const t0 = performance.now(); while (S.gen.jobs.length && performance.now() - t0 < 30) S.gen.jobs.shift()(); if (!S.gen.jobs.length) SP = S.gen.done(); else { x.fillStyle = '#000'; x.fillRect(0, 0, W, H); return; } }
      S.fade = Math.min(1, S.fade + Math.min(dt || .016, .1) * 1.5);
      const cap = big ? (env.lo ? 720 : 960) : (env.lo ? 240 : 360), k = Math.min(1, cap / W), w = Math.round(W * k), h = Math.round(H * k);
      if (!C) cam(w, h);
      step(env);
      const key = big ? 'big' : 'small'; let T = S.tgt[key]; if (!T || T.width !== w || T.height !== h) T = S.tgt[key] = cv(w, h);
      const now = performance.now();
      if (big) { render(T, w, h, env); S.lastBig = now; }
      else if (now - S.lastBig < 200 && S.tgt.big) T = S.tgt.big;
      else if (++S.skip % 2 === 0 || !T.drawn) { render(T, w, h, env); T.drawn = 1; }
      x.save(); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.drawImage(T, 0, 0, W, H);
      if (env.console) { x.globalCompositeOperation = 'color'; x.fillStyle = env.console === 'blue' ? 'rgba(40,110,255,.42)' : 'rgba(40,230,100,.4)'; x.fillRect(0, 0, W, H); }
      x.restore();
    }
  };
})();

let VIG = null;
function vignette(x, w, h, a) {
  if (!VIG || VIG.width !== 256) { VIG = cv(256, 256); const v = VIG.getContext('2d'), g = v.createRadialGradient(128, 128, 60, 128, 128, 182); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)'); v.fillStyle = g; v.fillRect(0, 0, 256, 256); }
  x.globalAlpha = a; x.drawImage(VIG, 0, 0, w, h); x.globalAlpha = 1;
}

window.RoomWalk = { beach: BEACH, forest: FOREST, station: STATION };
})();
