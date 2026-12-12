/* «Лачуга у моря» — игра для монитора на столе музыкального уголка (WebGL, three.js).
   Пародия на жанр городской криминальной песочницы от третьего лица: свой городок, свои герои, без чужих названий и логотипов.
   Вся история: чинишь свою лачугу у моря (доски, гвозди, краска). Можно выйти, выстрелить или угнать машину —
   приедут копы, будет суд и тюрьма. И всё: сидишь. Насилие мультяшное: упавшие встают, над головой звёздочки.
   Интерфейс для room-desk.js: window.RoomSea = { draw(ctx2d, W, H, dt, big, env), play, setPlay(on), ready }. */
(() => {
'use strict';
if (window.RoomSea) return;
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.random() * a.length | 0], ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const angD = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
let T = null, E = null; // three.js и окружение от стола (A, RB, GK, GKP, tr, snd, rbHit, lo)
const tr = s => (E && E.tr ? E.tr(s) : s), snd = k => { try { E && E.snd && E.snd(k); } catch (e) {} };
const beat = () => (E && E.rbHit ? E.rbHit() : 0);
const KEY = c => !!(E && E.GK && E.GK.has(c)), PRESS = c => !!(E && E.GKP && E.GKP.has(c));

/* ---------- загрузка three.js (в CSS-режиме уголка его ещё нет) ---------- */
let loadState = 'idle';
function needThree() {
  if (window.THREE) { T = window.THREE; return true; }
  if (loadState === 'idle') { loadState = 'loading'; const s = document.createElement('script'); s.src = '/three.min.js'; s.onload = () => { T = window.THREE; loadState = 'ok'; }; s.onerror = () => { loadState = 'fail'; }; document.head.appendChild(s); }
  return false;
}

/* ---------- материалы, геометрия, текстуры ---------- */
const MC = {};
function M(col, o) {
  const k = col + JSON.stringify(o || {}); if (MC[k]) return MC[k];
  const lo = E && E.lo, p = Object.assign({ color: col }, o || {});
  if (lo && !p.map && !p.emissive) { delete p.roughness; delete p.metalness; return (MC[k] = new T.MeshLambertMaterial(p)); }
  if (p.roughness === undefined) p.roughness = .82; if (p.metalness === undefined) p.metalness = 0;
  return (MC[k] = new T.MeshStandardMaterial(p));
}
const GC = {};
const bgeo = (w, h, d) => GC['b' + w + h + d] || (GC['b' + w + h + d] = new T.BoxGeometry(w, h, d));
const cgeo = (r, l) => GC['c' + r + l] || (GC['c' + r + l] = new T.CapsuleGeometry(r, l, 4, 10));
const sgeo = () => GC.s || (GC.s = new T.SphereGeometry(1, 18, 14));
const cyl = (rt, rb, h, n) => GC['y' + rt + rb + h + n] || (GC['y' + rt + rb + h + n] = new T.CylinderGeometry(rt, rb, h, n || 12));
function mesh(g, m, sh) { const o = new T.Mesh(g, m); if (sh !== false) { o.castShadow = true; o.receiveShadow = true; } return o; }
function box(w, h, d, m, x, y, z, parent) { const o = mesh(bgeo(w, h, d), m); o.position.set(x || 0, y || 0, z || 0); if (parent) parent.add(o); return o; }
function cv(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; }
function noise(g, w, h, n, a, cols) { for (let i = 0; i < n; i++) { g.fillStyle = pick(cols); g.globalAlpha = a * Math.random(); g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); } g.globalAlpha = 1; }
const TX = {};
function makeTextures() {
  TX.sand = cv(256, 256, (g, w, h) => { g.fillStyle = '#e9cf98'; g.fillRect(0, 0, w, h); noise(g, w, h, 9000, .5, ['#d8b97c', '#f6e2b2', '#c9a56a', '#fff1cf']); });
  TX.sand.wrapS = TX.sand.wrapT = T.RepeatWrapping; TX.sand.repeat.set(60, 4);
  TX.road = cv(512, 256, (g, w, h) => {
    g.fillStyle = '#3c3d44'; g.fillRect(0, 0, w, h); noise(g, w, h, 12000, .55, ['#2c2d33', '#55565d', '#46474e']);
    g.fillStyle = '#e9e2c4'; g.fillRect(0, 6, w, 5); g.fillRect(0, h - 11, w, 5);
    g.fillStyle = '#f2c94c'; for (let x = 0; x < w; x += 128) g.fillRect(x, h / 2 - 4, 70, 8);
    g.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 30, 10, 0, 0, TAU); g.fill(); }
  });
  TX.road.wrapS = T.RepeatWrapping; TX.road.repeat.set(18, 1);
  TX.walk = cv(256, 256, (g, w, h) => { g.fillStyle = '#d9d0c4'; g.fillRect(0, 0, w, h); noise(g, w, h, 4000, .4, ['#c7bdb0', '#ece4d8']); g.strokeStyle = '#b5ab9f'; g.lineWidth = 3; for (let i = 0; i <= w; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } });
  TX.walk.wrapS = TX.walk.wrapT = T.RepeatWrapping; TX.walk.repeat.set(50, 1);
  TX.wood = cv(64, 256, (g, w, h) => { g.fillStyle = '#c9b293'; g.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(90,60,30,${rnd(.08, .25).toFixed(2)})`; g.lineWidth = rnd(.5, 2); g.beginPath(); const x = rnd(0, w); g.moveTo(x, 0); g.bezierCurveTo(x + rnd(-6, 6), h * .3, x + rnd(-6, 6), h * .6, x + rnd(-4, 4), h); g.stroke(); } g.fillStyle = 'rgba(60,40,20,.5)'; for (let i = 0; i < 3; i++) { g.beginPath(); g.ellipse(rnd(10, w - 10), rnd(20, h - 20), 3, 6, 0, 0, TAU); g.fill(); } });
  TX.metal = cv(256, 128, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 16, 0); gr.addColorStop(0, '#8a8f96'); gr.addColorStop(.5, '#c9ced4'); gr.addColorStop(1, '#8a8f96'); g.fillStyle = '#9aa0a6'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 16) { g.fillStyle = gr; g.save(); g.translate(x, 0); g.fillRect(0, 0, 16, h); g.restore(); } for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${rnd(130, 170) | 0},${rnd(60, 80) | 0},30,${rnd(.25, .6).toFixed(2)})`; g.beginPath(); g.ellipse(rnd(0, w), rnd(0, h), rnd(6, 30), rnd(4, 16), rnd(0, 3), 0, TAU); g.fill(); } });
  TX.concrete = cv(256, 256, (g, w, h) => { g.fillStyle = '#8d8e92'; g.fillRect(0, 0, w, h); noise(g, w, h, 9000, .5, ['#7a7b80', '#a2a3a8', '#6c6d72']); for (let i = 0; i < 7; i++) { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(60,50,40,0)'); gr.addColorStop(1, 'rgba(60,50,40,.35)'); g.fillStyle = gr; g.fillRect(rnd(0, w), rnd(0, h * .5), rnd(4, 14), h); } });
  TX.tile = cv(128, 128, (g, w, h) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? '#7d7f86' : '#6e7077'; g.fillRect(x * 32, y * 32, 32, 32); } noise(g, w, h, 1500, .3, ['#555', '#999']); });
  TX.tile.wrapS = TX.tile.wrapT = T.RepeatWrapping; TX.tile.repeat.set(3, 3);
  TX.panel = cv(256, 256, (g, w, h) => { g.fillStyle = '#6b4329'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 64) for (let y = 0; y < h; y += 128) { g.fillStyle = '#7a4d30'; g.fillRect(x + 6, y + 6, 52, 116); g.strokeStyle = '#4e2f1c'; g.lineWidth = 3; g.strokeRect(x + 6, y + 6, 52, 116); } });
  TX.weed = cv(128, 128, (g, w, h) => { g.translate(w / 2, h - 6); g.fillStyle = '#4fae3c'; g.strokeStyle = '#2f7a28'; g.lineWidth = 2; for (let i = -3; i <= 3; i++) { const a = i * .42, L = (h - 14) * (1 - Math.abs(i) * .16); g.save(); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(-9, -L * .5, 0, -L); g.quadraticCurveTo(9, -L * .5, 0, 0); g.fill(); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -L); g.stroke(); g.restore(); } });
  TX.grass = cv(64, 64, (g, w, h) => { for (let i = 0; i < 26; i++) { const x = rnd(4, w - 4), hh = rnd(h * .45, h); g.strokeStyle = pick(['#6f9a3a', '#84b04a', '#5b8530', '#a3b85a']); g.lineWidth = rnd(1.5, 3); g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + rnd(-6, 6), h - hh * .5, x + rnd(-10, 10), h - hh); g.stroke(); } });
  TX.tvc = document.createElement('canvas'); TX.tvc.width = 256; TX.tvc.height = 144; TX.tv = new T.CanvasTexture(TX.tvc); TX.tv.colorSpace = T.SRGBColorSpace;
  TX.panel.wrapS = TX.panel.wrapT = T.RepeatWrapping; TX.panel.repeat.set(4, 1);
  TX.leaf = cv(64, 256, (g, w, h) => { g.strokeStyle = '#2f7a35'; g.lineWidth = 4; g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 0); g.stroke(); for (let y = 8; y < h - 6; y += 7) { const L = (w / 2 - 2) * Math.sin(Math.PI * (1 - y / h)) * .98; g.fillStyle = y % 14 ? '#3f9b45' : '#4fb555'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(w / 2, y + 4); g.quadraticCurveTo(w / 2 + s * L * .6, y - 6, w / 2 + s * L, y - 10); g.quadraticCurveTo(w / 2 + s * L * .5, y, w / 2, y + 8); g.fill(); } } });
  TX.bark = cv(64, 64, (g, w, h) => { g.fillStyle = '#8a6a45'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 8) { g.fillStyle = '#6e5234'; g.fillRect(0, y, w, 3); } noise(g, w, h, 600, .4, ['#5a4128', '#a3845c']); });
  TX.bark.wrapS = TX.bark.wrapT = T.RepeatWrapping;
}
function facade(col, name, seed) { // фасад: окна с рамами, часть светится, вывеска
  return cv(512, 512, (g, w, h) => {
    g.fillStyle = col; g.fillRect(0, 0, w, h); noise(g, w, h, 3000, .12, ['#fff', '#000']);
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, 0, w, 14); g.fillRect(0, h * .36, w, 8);
    for (let fy = 0; fy < 3; fy++) for (let fx = 0; fx < 4; fx++) {
      const x = 34 + fx * 120, y = 40 + fy * 150; if (fy === 2 && (fx === 1 || fx === 2)) continue;
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x - 6, y - 6, 80, 108);
      const lit = (seed * 7 + fx * 3 + fy * 5) % 5 < 2; g.fillStyle = lit ? '#ffd98a' : '#3b4b6a'; g.fillRect(x, y, 68, 96);
      if (!lit) { g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 40, y); g.lineTo(x, y + 60); g.fill(); }
      g.fillStyle = '#f4f1ea'; g.fillRect(x + 32, y, 4, 96); g.fillRect(x, y + 46, 68, 4);
    }
    g.fillStyle = '#2a2a33'; g.fillRect(w / 2 - 70, h - 150, 140, 150); g.fillStyle = '#ffe3a0'; g.fillRect(w / 2 - 60, h - 140, 120, 60);
  });
}
function signTex(txt, c1) { return cv(256, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.font = 'italic 900 44px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = c1; g.shadowBlur = 14; g.fillStyle = '#fff'; g.fillText(txt, w / 2, h / 2 + 2); g.fillStyle = c1; g.globalAlpha = .55; g.fillText(txt, w / 2, h / 2 + 2); }); }

/* ---------- человечки: суставы, одежда, анимация ---------- */
const PAL = { shirt: ['#ff6fa8', '#34d1c4', '#ffd23f', '#9b7bff', '#ff8a3d', '#5ad66f', '#ffffff', '#3fa7ff', '#e84a5f'], skin: ['#f1c7a3', '#d9a27a', '#a8714f', '#7a4b33', '#f6d6bd'], pants: ['#2d3a5a', '#d7c6a0', '#4a4a52', '#2f6f6a', '#7a3b3b', '#f2f2f2'], hair: ['#2b1d14', '#5a3a1e', '#d9b46a', '#1a1a1a', '#a33', '#ddd'] };
function person(o) {
  o = Object.assign({ skin: pick(PAL.skin), shirt: pick(PAL.shirt), pants: pick(PAL.pants), hair: pick(PAL.hair), shoe: '#2a2a2a', shorts: Math.random() < .5, sleeves: Math.random() < .6, hat: null, glasses: Math.random() < .3 }, o || {});
  const g = new T.Group(), J = {}, P = { g, J, o, ph: Math.random() * 6, pose: 'idle', u: 0, t: 0 };
  const sk = M(o.skin), sh = M(o.shirt), pa = M(o.pants), shoe = M(o.shoe);
  const cap = (r, l, m, y, par) => { const e = mesh(cgeo(r, l), m); e.position.y = y; par.add(e); return e; };
  const hips = new T.Group(); hips.position.y = .93; g.add(hips); J.hips = hips;
  box(.34, .16, .21, pa, 0, .02, 0, hips);
  for (const s of [-1, 1]) {
    const th = new T.Group(); th.position.set(.1 * s, 0, 0); hips.add(th); cap(.088, .26, pa, -.2, th);
    const kn = new T.Group(); kn.position.y = -.43; th.add(kn); cap(.074, .26, o.shorts ? sk : pa, -.2, kn);
    const ft = box(.12, .08, .25, shoe, 0, -.43, .05, kn); ft.castShadow = true;
    J[s < 0 ? 'thL' : 'thR'] = th; J[s < 0 ? 'knL' : 'knR'] = kn;
  }
  const sp = new T.Group(); sp.position.y = .09; hips.add(sp); J.spine = sp;
  const tor = cap(.185, .24, sh, .27, sp); tor.scale.set(1.12, 1, .74);
  if (o.belt) box(.4, .06, .28, M('#1a1a1a'), 0, .02, 0, sp);
  if (o.badge) box(.07, .08, .02, M('#ffd23f', { metalness: .8, roughness: .3 }), -.1, .38, .15, sp);
  const nk = new T.Group(); nk.position.y = .56; sp.add(nk); J.neck = nk;
  cap(.055, .05, sk, .02, nk);
  const hd = new T.Group(); hd.position.y = .1; nk.add(hd); J.head = hd;
  const head = mesh(sgeo(), sk); head.scale.set(.125, .145, .135); head.position.y = .08; hd.add(head);
  box(.04, .05, .05, sk, 0, .07, .13, hd); // нос
  if (o.hair) { const hr = mesh(sgeo(), M(o.hair)); hr.scale.set(.132, .1, .142); hr.position.set(0, .14, -.012); hd.add(hr); }
  if (o.pony) { const pm = M(o.hair || '#2a1a12'); for (let i = 0; i < 4; i++) { const b = mesh(sgeo(), pm); b.scale.setScalar(.07 - i * .01); b.position.set(0, .14 - i * .07, -.15 - i * .025); hd.add(b); } }
  if (o.longHair) { const lh = mesh(sgeo(), M(o.hair)); lh.scale.set(.15, .16, .1); lh.position.set(0, .03, -.07); hd.add(lh); }
  if (o.beard) { const bd = mesh(sgeo(), M(o.beard)); bd.scale.set(.12, .09, .08); bd.position.set(0, -.02, .07); hd.add(bd); }
  if (o.glasses) box(.22, .045, .03, M('#111', { roughness: .2, metalness: .5 }), 0, .1, .125, hd);
  if (o.hat === 'cap') { const c = mesh(cyl(.135, .14, .08, 14), M(o.hatCol || '#e8423b')); c.position.y = .2; hd.add(c); box(.2, .02, .14, M(o.hatCol || '#e8423b'), 0, .17, .15, hd); }
  if (o.hat === 'cop') { const c = mesh(cyl(.14, .13, .1, 14), M('#0f1a33')); c.position.y = .2; hd.add(c); box(.22, .02, .13, M('#111'), 0, .16, .15, hd); box(.05, .04, .01, M('#ffd23f', { metalness: .8 }), 0, .23, .14, hd); }
  if (o.hat === 'straw') { const c = mesh(cyl(.26, .26, .02, 18), M('#e8d08a')); c.position.y = .17; hd.add(c); const t = mesh(cyl(.12, .13, .1, 14), M('#e8d08a')); t.position.y = .22; hd.add(t); }
  if (o.wig) for (const [x, y] of [[-.13, .1], [.13, .1], [-.14, .02], [.14, .02], [-.12, .18], [.12, .18], [0, .21]]) { const w = mesh(sgeo(), M('#f4f4f0')); w.scale.setScalar(.06); w.position.set(x, y, -.02); hd.add(w); }
  for (const s of [-1, 1]) {
    const shd = new T.Group(); shd.position.set(.245 * s, .47, 0); sp.add(shd); cap(.064, .2, o.sleeves ? sh : sk, -.15, shd);
    const el = new T.Group(); el.position.y = -.31; shd.add(el); cap(.056, .18, o.longSleeves ? sh : sk, -.13, el);
    const hand = mesh(sgeo(), sk); hand.scale.setScalar(.06); hand.position.y = -.29; el.add(hand);
    const slot = new T.Group(); slot.position.y = -.3; el.add(slot);
    J[s < 0 ? 'shL' : 'shR'] = shd; J[s < 0 ? 'elL' : 'elR'] = el; J[s < 0 ? 'slotL' : 'slotR'] = slot;
  }
  if (o.big) g.scale.setScalar(o.big);
  return P;
}
function tool(kind) {
  const g = new T.Group();
  if (kind === 'hammer') { box(.035, .34, .035, M('#a8743c'), 0, -.06, .0, g); box(.16, .055, .055, M('#6f7378', { metalness: .7, roughness: .35 }), .03, -.22, 0, g); g.rotation.x = Math.PI / 2; }
  if (kind === 'brush') { box(.03, .26, .03, M('#b5793a'), 0, -.02, 0, g); box(.11, .05, .03, M('#9aa0a6', { metalness: .6 }), 0, -.16, 0, g); g.userData.tip = box(.11, .07, .035, M('#3fd0c4'), 0, -.21, 0, g); g.rotation.x = Math.PI / 2; }
  if (kind === 'gun') { // пистолет: затвор, рамка, рукоять под углом, ствол
    const dk = M('#1c1d21', { metalness: .6, roughness: .35 }), gr = M('#2b2620', { roughness: .7 });
    box(.045, .05, .22, dk, 0, .035, .08, g); box(.04, .03, .2, M('#2a2b30', { metalness: .5 }), 0, 0, .08, g);
    const grip = box(.04, .12, .055, gr, 0, -.05, -.005, g); grip.rotation.x = -.25;
    box(.012, .03, .05, dk, 0, -.015, .045, g); const mz = mesh(cyl(.012, .012, .03, 8), dk); mz.rotation.x = Math.PI / 2; mz.position.set(0, .035, .2); g.add(mz);
    g.userData.muzzle = new T.Object3D(); g.userData.muzzle.position.set(0, .035, .24); g.add(g.userData.muzzle);
    g.scale.setScalar(1.45);
  }
  if (kind === 'mag') { box(.035, .11, .05, M('#2a2b30', { metalness: .5 }), 0, -.04, 0, g); box(.03, .02, .04, M('#c9a24a', { metalness: .8 }), 0, .02, 0, g); g.scale.setScalar(1.45); }
  if (kind === 'joint') { const j = mesh(cyl(.012, .016, .12, 6), M('#f2efe6')); j.rotation.x = Math.PI / 2; g.add(j); const e = mesh(sgeo(), M('#ff7a2a', { emissive: '#ff5a00', emissiveIntensity: 1.5 }), false); e.scale.setScalar(.014); e.position.z = .06; g.add(e); }
  if (kind === 'bag') { const b = mesh(sgeo(), M('#7fbf5a', { roughness: .3 })); b.scale.set(.05, .06, .03); g.add(b); }
  if (kind === 'can') { const b = mesh(cyl(.06, .07, .16, 10), M('#3fa7ff', { metalness: .5, roughness: .4 })); b.position.y = -.05; g.add(b); const sp = mesh(cyl(.01, .01, .14, 6), M('#3fa7ff')); sp.rotation.x = 1.1; sp.position.set(0, .02, .08); g.add(sp); }
  if (kind === 'bat') { const b = mesh(cyl(.045, .022, .78, 10), M('#c8955a', { roughness: .5 })); b.position.y = -.3; g.add(b); const k = mesh(cyl(.03, .03, .03, 8), M('#3a2a1e')); k.position.y = .08; g.add(k); g.rotation.x = Math.PI / 2; }
  if (kind === 'cuffs') { for (const s of [-1, 1]) { const t = mesh(GC.tor || (GC.tor = new T.TorusGeometry(.055, .012, 6, 14)), M('#c9ced4', { metalness: .9, roughness: .25 })); t.position.x = s * .06; t.rotation.x = Math.PI / 2; g.add(t); } }
  if (kind === 'gavel') { box(.03, .3, .03, M('#6b3d1e'), 0, -.05, 0, g); const h = mesh(cyl(.05, .05, .16, 12), M('#5a3216')); h.rotation.z = Math.PI / 2; h.position.y = -.2; g.add(h); g.rotation.x = Math.PI / 2; }
  return g;
}
function setTool(P, kind) {
  if (P.toolK === kind) return; P.toolK = kind;
  if (P.toolO) { P.toolO.parent.remove(P.toolO); P.toolO = null; }
  if (kind) { P.toolO = tool(kind); P.J.slotR.add(P.toolO); }
}
function legs(P, spd) { if (!(spd > .1)) return; const J = P.J, ph = P.ph += (1 / 60) * spd * 2.5; J.thL.rotation.x = -Math.sin(ph) * .5; J.thR.rotation.x = Math.sin(ph) * .5; J.knL.rotation.x = (1 + Math.sin(ph + 1.6)) * .35; J.knR.rotation.x = (1 + Math.sin(ph + 1.6 + Math.PI)) * .35; }
// позы: idle, walk, run, hammer, paint, aim, hands, sit, push, lie, cuffed, panic, gavel
function animP(P, dt, spd) {
  const J = P.J, t = (P.t += dt), u = P.u;
  for (const k of ['thL', 'thR', 'knL', 'knR', 'shL', 'shR', 'elL', 'elR', 'spine', 'neck']) { J[k].rotation.set(0, 0, 0); }
  J.hips.position.y = .93; J.hips.rotation.set(0, 0, 0); P.g.rotation.x = 0; P.g.rotation.z = 0;
  const pose = P.pose;
  if (pose === 'walk' || pose === 'run' || pose === 'panic') {
    const run = pose !== 'walk', a = run ? 1 : .7, ph = P.ph += dt * spd * (run ? 1.9 : 2.5);
    J.thL.rotation.x = -Math.sin(ph) * .65 * a; J.thR.rotation.x = Math.sin(ph) * .65 * a;
    J.knL.rotation.x = (1 + Math.sin(ph + 1.6)) * .45 * a; J.knR.rotation.x = (1 + Math.sin(ph + 1.6 + Math.PI)) * .45 * a;
    J.hips.position.y = .93 - Math.abs(Math.cos(ph)) * .05 * a; J.spine.rotation.x = run ? .18 : .04;
    if (pose === 'panic') { J.shL.rotation.x = -2.6 + Math.sin(ph * 2) * .4; J.shR.rotation.x = -2.6 - Math.sin(ph * 2) * .4; J.elL.rotation.x = J.elR.rotation.x = -.5; }
    else { J.shL.rotation.x = Math.sin(ph) * .55 * a; J.shR.rotation.x = -Math.sin(ph) * .55 * a; J.elL.rotation.x = J.elR.rotation.x = -.35 - (run ? .6 : 0); }
    J.shL.rotation.z = -.08; J.shR.rotation.z = .08;
  } else if (pose === 'hammer') { // u: 0 — замах, 1 — удар
    const k = ease(clamp(u, 0, 1)); J.shR.rotation.x = lerp(-2.7, -1.15, k); J.elR.rotation.x = lerp(-1.5, -.1, k); J.shL.rotation.x = -1.1; J.elL.rotation.x = -.6; J.spine.rotation.x = .12 + k * .1; J.shL.rotation.z = .3;
  } else if (pose === 'paint') { const k = Math.sin(u * Math.PI); J.shR.rotation.x = lerp(-2.4, -1.2, k); J.elR.rotation.x = -.3; J.shR.rotation.z = .2 + Math.sin(t * 3) * .1; J.shL.rotation.x = -.3; }
  else if (pose === 'reload') { const k = Math.sin(clamp(u, 0, 1) * Math.PI); J.shR.rotation.x = -.9; J.elR.rotation.x = -.7; J.shR.rotation.y = .3; J.shL.rotation.x = lerp(-.2, -1.25, k); J.elL.rotation.x = lerp(-.3, -1.1, k); J.shL.rotation.z = -.2 - k * .3; J.neck.rotation.x = .35; J.spine.rotation.x = .08; legs(P, spd); }
  else if (pose === 'swing') { const k = ease(clamp(u, 0, 1)); J.shR.rotation.x = lerp(-2.2, -.9, k); J.shR.rotation.z = lerp(.9, -.4, k); J.elR.rotation.x = lerp(-1.3, -.1, k); J.shL.rotation.x = lerp(-1.9, -.8, k); J.shL.rotation.z = lerp(.5, -.3, k); J.spine.rotation.y = lerp(.7, -.6, k); }
  else if (pose === 'punch') { const k = Math.sin(clamp(u, 0, 1) * Math.PI), sd = P.side || 1; const A = sd > 0 ? 'R' : 'L', B = sd > 0 ? 'L' : 'R'; J['sh' + A].rotation.x = lerp(-1.1, -1.6, k); J['el' + A].rotation.x = lerp(-1.9, 0, k); J['sh' + B].rotation.x = -1.2; J['el' + B].rotation.x = -1.9; J.spine.rotation.y = -sd * k * .45; J.spine.rotation.x = .15; J.thL.rotation.x = -.3; J.knL.rotation.x = .35; J.thR.rotation.x = .25; J.knR.rotation.x = .2; }
  else if (pose === 'block') { J.shL.rotation.x = J.shR.rotation.x = -2.3; J.elL.rotation.x = J.elR.rotation.x = -2.1; J.shL.rotation.z = .45; J.shR.rotation.z = -.45; J.spine.rotation.x = .25; J.neck.rotation.x = .3; J.thL.rotation.x = -.3; J.knL.rotation.x = .4; }
  else if (pose === 'guard') { const b = Math.sin(t * 7) * .04; J.shL.rotation.x = J.shR.rotation.x = -1.2 + b; J.elL.rotation.x = J.elR.rotation.x = -1.9; J.spine.rotation.x = .15; J.thL.rotation.x = -.3; J.knL.rotation.x = .35; J.thR.rotation.x = .25; J.knR.rotation.x = .2; J.hips.position.y = .9 + b * .5; legs(P, spd); }
  else if (pose === 'rag' && P.rag) { const L = P.rag.L; for (const k in L) { J[k].rotation.x = L[k][0]; J[k].rotation.z = L[k][2]; } }
  else if (pose === 'aim') { J.shR.rotation.x = -1.5 - u * .25; J.elR.rotation.x = 0; J.shL.rotation.x = -1.35; J.shL.rotation.y = .1; J.elL.rotation.x = -.25; J.shL.rotation.z = -.55; J.spine.rotation.y = .15; J.neck.rotation.y = -.15; J.elR.rotation.x = -u * .55; J.spine.rotation.x = -u * .06; legs(P, spd); }
  else if (pose === 'hands') { J.shL.rotation.x = J.shR.rotation.x = -2.95; J.shL.rotation.z = -.25; J.shR.rotation.z = .25; J.elL.rotation.x = J.elR.rotation.x = -.35; }
  else if (pose === 'cuffed') { J.shL.rotation.x = J.shR.rotation.x = .35; J.shL.rotation.z = .35; J.shR.rotation.z = -.35; J.elL.rotation.x = J.elR.rotation.x = -.2; J.neck.rotation.x = .25; }
  else if (pose === 'sit') { J.thL.rotation.x = J.thR.rotation.x = -1.5; J.knL.rotation.x = J.knR.rotation.x = 1.5; J.hips.position.y = .52; J.shL.rotation.x = J.shR.rotation.x = -.5; J.elL.rotation.x = J.elR.rotation.x = -.8; }
  else if (pose === 'gavel') { const k = ease(clamp(u, 0, 1)); J.thL.rotation.x = J.thR.rotation.x = -1.5; J.knL.rotation.x = J.knR.rotation.x = 1.5; J.hips.position.y = .52; J.shR.rotation.x = lerp(-2.4, -1.3, k); J.elR.rotation.x = lerp(-1, -.2, k); J.shL.rotation.x = -.7; J.elL.rotation.x = -.9; }
  else if (pose === 'push') { // отжимания: тело горизонтально, руки сгибаются
    const k = (Math.sin(u * Math.PI)); P.g.rotation.x = 1.35; J.hips.position.y = .93; J.shL.rotation.x = J.shR.rotation.x = -1.35 - k * .2; J.elL.rotation.x = J.elR.rotation.x = -k * 1.2; P.lift = .25 + (1 - k) * .1;
  } else if (pose === 'lie') { P.g.rotation.x = -Math.PI / 2; J.shL.rotation.z = -1.2; J.shR.rotation.z = 1.2; J.thL.rotation.z = -.2; J.thR.rotation.z = .2; }
  else { const b = Math.sin(t * 2) * .02; J.spine.rotation.x = b; J.shL.rotation.z = -.1; J.shR.rotation.z = .1; J.shL.rotation.x = J.shR.rotation.x = .05; }
}

/* ---------- машины ---------- */
function carModel(col, cop) {
  const g = new T.Group(), body = M(cop ? '#f4f4f4' : col, { roughness: .35, metalness: .45 }), glass = M('#1d2a3c', { roughness: .08, metalness: .7 });
  const s = new T.Shape(); s.moveTo(-2.15, .32); s.lineTo(2.1, .32); s.quadraticCurveTo(2.32, .36, 2.28, .62); s.lineTo(2.12, .86); s.lineTo(-2.0, .9); s.quadraticCurveTo(-2.26, .84, -2.22, .52); s.closePath();
  const bg = new T.ExtrudeGeometry(s, { depth: 1.66, bevelEnabled: true, bevelThickness: .07, bevelSize: .06, bevelSegments: 2, curveSegments: 6 }); bg.translate(0, 0, -.83); bg.rotateY(-Math.PI / 2);
  g.add(mesh(bg, body));
  const c = new T.Shape(); c.moveTo(-1.25, .88); c.lineTo(1.0, .88); c.lineTo(.42, 1.4); c.lineTo(-.95, 1.42); c.closePath();
  const cg = new T.ExtrudeGeometry(c, { depth: 1.44, bevelEnabled: false }); cg.translate(0, 0, -.72); cg.rotateY(-Math.PI / 2); g.add(mesh(cg, glass));
  box(1.46, .05, 1.42, body, 0, 1.43, -.28, g); // крыша
  box(.06, .5, .06, body, .74, 1.15, .2, g); box(.06, .5, .06, body, -.74, 1.15, .2, g); // стойки
  const tire = M('#151515', { roughness: .9 }), rim = M('#c9ced4', { metalness: .8, roughness: .3 }), W = [];
  for (const x of [-.86, .86]) for (const z of [-1.38, 1.38]) { const w = new T.Group(); w.position.set(x, .34, z); const t = mesh(cyl(.34, .34, .24, 18), tire); t.rotation.z = Math.PI / 2; w.add(t); const r = mesh(cyl(.2, .2, .26, 12), rim); r.rotation.z = Math.PI / 2; w.add(r); g.add(w); W.push(w); }
  for (const x of [-.6, .6]) { box(.34, .12, .04, M('#fffbe0', { emissive: '#fff3c0', emissiveIntensity: .8 }), x, .66, 2.24, g); box(.3, .1, .04, M('#ff2a2a', { emissive: '#ff1a1a', emissiveIntensity: .6 }), x, .7, -2.2, g); }
  box(1.5, .14, .06, M('#2a2a2a', { metalness: .5 }), 0, .4, 2.27, g); box(1.5, .14, .06, M('#2a2a2a', { metalness: .5 }), 0, .4, -2.25, g);
  g.userData.wheels = W;
  if (cop) {
    box(1.82, .32, 1.9, M('#16224a', { roughness: .4, metalness: .3 }), 0, .62, .05, g); // тёмные двери
    for (const x of [-.92, .92]) { const st = mesh(GC.star || (GC.star = new T.CylinderGeometry(.16, .16, .02, 5)), M('#ffd23f', { metalness: .7, roughness: .3 })); st.rotation.z = Math.PI / 2; st.position.set(x, .64, .15); g.add(st); }
    const red = M('#ff2a3a', { emissive: '#ff0a1a', emissiveIntensity: 0 }), blue = M('#2a6dff', { emissive: '#0a3aff', emissiveIntensity: 0 });
    box(.6, .12, .26, red, -.33, 1.52, -.25, g); box(.6, .12, .26, blue, .33, 1.52, -.25, g); box(1.3, .06, .3, M('#222'), 0, 1.47, -.25, g);
    g.userData.red = red; g.userData.blue = blue;
  }
  const bodyG = new T.Group(); for (const ch of [...g.children]) if (!W.includes(ch)) bodyG.add(ch); g.add(bodyG); g.userData.body = bodyG;
  return g;
}
/* ---------- кот ---------- */
function catModel(col) {
  const g = new T.Group(), fur = M(col), dk = M('#2a2420'), C = { g };
  const body = mesh(cgeo(.11, .26), fur); body.rotation.x = Math.PI / 2; body.position.y = .26; g.add(body); C.body = body;
  const hd = new T.Group(); hd.position.set(0, .36, .24); g.add(hd); C.head = hd;
  const h = mesh(sgeo(), fur); h.scale.set(.1, .09, .09); hd.add(h);
  for (const s of [-1, 1]) { const e = mesh(GC.ear || (GC.ear = new T.ConeGeometry(.035, .07, 4)), fur); e.position.set(s * .055, .08, -.01); e.rotation.z = -s * .25; hd.add(e); const ey = mesh(sgeo(), M('#c8f060', { emissive: '#3a5a10', emissiveIntensity: .4 }), false); ey.scale.setScalar(.016); ey.position.set(s * .04, .015, .08); hd.add(ey); }
  box(.025, .018, .02, M('#ff9aa8'), 0, -.01, .095, hd);
  C.legs = []; for (const [x, z] of [[-.06, .15], [.06, .15], [-.06, -.13], [.06, -.13]]) { const l = new T.Group(); l.position.set(x, .2, z); g.add(l); const m = mesh(cgeo(.028, .14), fur); m.position.y = -.1; l.add(m); C.legs.push(l); }
  C.tail = []; let par = g; for (let i = 0; i < 4; i++) { const t = new T.Group(); if (i === 0) t.position.set(0, .3, -.24); else t.position.y = .09; par.add(t); const m = mesh(cgeo(.022, .07), i === 3 ? dk : fur); m.position.y = .05; t.add(m); C.tail.push(t); par = t; }
  return C;
}

/* ---------- пальма ---------- */
function palm(h, lean) {
  const g = new T.Group(), crown = new T.Group(), n = 7; let x = 0, y = 0;
  const bm = M('#8a6a45', { map: TX.bark });
  for (let i = 0; i < n; i++) { const r0 = .2 - i * .012, seg = mesh(cyl(r0 - .012, r0, h / n + .02, 9), bm); const k = (i + .5) / n; seg.position.set(lean * k * k, (i + .5) * h / n, 0); seg.rotation.z = -lean * 2 * k / h; g.add(seg); x = lean; y = h; }
  crown.position.set(x, y, 0); g.add(crown);
  const lm = GC.palmLm || (GC.palmLm = new T.MeshStandardMaterial({ map: TX.leaf, side: T.DoubleSide, alphaTest: .45, roughness: .8, transparent: false }));
  for (let i = 0; i < 8; i++) {
    const pg = new T.PlaneGeometry(.8, 3.2, 1, 6), pos = pg.attributes.position;
    for (let v = 0; v < pos.count; v++) { const yy = pos.getY(v) + 1.6; pos.setY(v, 0); pos.setZ(v, yy); pos.setY(v, -Math.pow(yy / 3.2, 2) * 1.3 + yy * .25); }
    pg.computeVertexNormals();
    const leaf = mesh(pg, lm); leaf.rotation.y = i / 8 * TAU + rnd(-.2, .2); leaf.rotation.x = rnd(-.15, .1); crown.add(leaf);
  }
  for (let i = 0; i < 3; i++) { const c = mesh(sgeo(), M('#5a3d1e')); c.scale.setScalar(.12); c.position.set(Math.cos(i * 2.1) * .14, -.12, Math.sin(i * 2.1) * .14); crown.add(c); }
  mergeChildren(g); mergeChildren(crown); g.userData.crown = crown; return g;
}
// склейка неподвижных деталей в один меш на материал: меньше вызовов отрисовки (важно для слабых видеокарт)
function mergeChildren(par, keep) {
  const by = new Map();
  for (const ch of [...par.children]) { if (!ch.isMesh || ch.isInstancedMesh || (keep && keep.has(ch)) || Array.isArray(ch.material) || ch.children.length) continue; const k = ch.material.uuid + (ch.castShadow ? 'c' : ''); if (!by.has(k)) by.set(k, []); by.get(k).push(ch); }
  for (const list of by.values()) { if (list.length < 2) continue;
    const parts = list.map(ch => { ch.updateMatrix(); let g = ch.geometry.index ? ch.geometry.toNonIndexed() : ch.geometry.clone(); g.applyMatrix4(ch.matrix); return g; });
    let n = 0; for (const g of parts) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = 0;
    for (const g of parts) { pos.set(g.attributes.position.array, o * 3); if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3); if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2); o += g.attributes.position.count; g.dispose(); }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3)); geo.setAttribute('uv', new T.BufferAttribute(uv, 2)); geo.computeBoundingSphere();
    const m = new T.Mesh(geo, list[0].material); m.castShadow = list[0].castShadow; m.receiveShadow = true; for (const ch of list) par.remove(ch); par.add(m); }
}

/* ---------- мир ---------- */
const SH = { x0: -3, x1: 3, z0: -4.5, z1: .5, h: 3, ridge: 4.3 };
const LANES = [14.2, 17.8], ROAD = [12.4, 19.6];
let R = null; // всё 3D-состояние
function skyMat(top, mid, bot, sunDir) {
  return new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new T.Color(top) }, mid: { value: new T.Color(mid) }, bot: { value: new T.Color(bot) }, sun: { value: sunDir } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform vec3 sun; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.08 ? mix(mid, top, smoothstep(0.08, 0.6, h)) : mix(bot, mid, smoothstep(-0.05, 0.08, h)); float s = max(dot(vP, normalize(sun)), 0.0); c += vec3(1.0,0.8,0.5) * (pow(s, 600.0) * 2.5 + pow(s, 12.0) * 0.35); gl_FragColor = vec4(c, 1.0); }' });
}
function build() {
  const lo = E.lo; makeTextures();
  const rd = new T.WebGLRenderer({ antialias: !lo, alpha: false, powerPreference: 'high-performance' });
  rd.outputColorSpace = T.SRGBColorSpace; rd.toneMapping = T.ACESFilmicToneMapping; rd.toneMappingExposure = 1.05; rd.setPixelRatio(1);
  rd.shadowMap.enabled = !lo; rd.shadowMap.type = T.PCFShadowMap;
  R = { rd, cam: new T.PerspectiveCamera(55, 16 / 9, .1, 600), city: new T.Scene(), court: new T.Scene(), jail: new T.Scene(), spots: [], peds: [], cars: [], cops: [], fx: [], stars: [] };
  buildCity(); buildCourt(); buildJail(); buildYard();
}
function buildCity() {
  const S = R.city, lo = E.lo, sunDir = new T.Vector3(-.55, .2, -.8).normalize();
  S.fog = new T.Fog('#f2a98f', 45, 190);
  const sky = new T.Mesh(new T.SphereGeometry(450, 32, 16), skyMat('#3b2a78', '#ff6f91', '#ffc58a', sunDir)); S.add(sky); R.sky = sky;
  S.add(new T.HemisphereLight('#ffc2d1', '#8a6a50', 1.6)); { const f = new T.DirectionalLight('#ffb8c8', .9); f.position.set(20, 15, 40); S.add(f); }
  const sun = new T.DirectionalLight('#ffd6a8', 3.1); sun.position.copy(sunDir).multiplyScalar(60); S.add(sun); S.add(sun.target); R.sun = sun;
  if (!lo) { sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 160 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; }
  // море: волны вершинами, блик заката
  const sg = new T.PlaneGeometry(520, 200, lo ? 50 : 90, lo ? 20 : 34); sg.rotateX(-Math.PI / 2); sg.translate(0, -.05, -12 - 100);
  R.sea = mesh(sg, M('#1d8fb0', { roughness: .16, metalness: .25 }), false); R.sea.receiveShadow = true; S.add(R.sea); R.sea0 = Float32Array.from(sg.attributes.position.array);
  const foam = new T.Mesh(new T.PlaneGeometry(520, 1.2), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .7 })); foam.rotation.x = -Math.PI / 2; foam.position.set(0, .03, -12); S.add(foam); R.foam = foam;
  const gp = (w, d, x, z, m, y) => { const o = new T.Mesh(new T.PlaneGeometry(w, d), m); o.rotation.x = -Math.PI / 2; o.position.set(x, y || 0, z); o.receiveShadow = true; S.add(o); return o; };
  gp(520, 24, 0, -1.2, M('#e9cf98', { map: TX.sand }));
  gp(520, 2.6, 0, -11.2, M('#c7a575', { roughness: .4 }), .01);
  gp(520, 7.2, 0, 16, M('#ffffff', { map: TX.road, roughness: .9 }), .02);
  for (const [z0, z1] of [[9.6, 12.4], [19.6, 22.8]]) { const sw = box(520, .16, z1 - z0, M('#ffffff', { map: TX.walk }), 0, .08, (z0 + z1) / 2, S); sw.castShadow = false; box(520, .18, .16, M('#bdb5aa'), 0, .09, z0 < 15 ? z1 - .08 : z0 + .08, S).castShadow = false; }
  gp(520, 300, 0, 172, M('#8aa86f'));
  for (let i = 0; i < 9; i++) { const h = new T.Mesh(new T.ConeGeometry(rnd(30, 55), rnd(14, 26), 7), M('#a7a0a8')); h.position.set(-200 + i * 50 + rnd(-10, 10), 6, rnd(110, 150)); S.add(h); }
  // дома через дорогу
  const BLD = [['#ff9ec4', 'MOTEL', '#ff3fa0'], ['#8fe3d8', 'SURF', '#2ef'], ['#ffd98a', 'TACOS', '#ff8a00'], ['#c9b5ff', 'CAFÉ', '#b06bff'], ['#ff9e7a', '24/7', '#ff3355'], ['#9fe6a0', 'ICE CREAM', '#38f'], ['#ffc3e0', 'BAR', '#ff2a7a'], ['#9cd3ff', 'PAWN', '#ffd23f'], ['#f7e39a', 'HOTEL', '#f0f']];
  R.signs = [];
  BLD.forEach(([col, name, nc], i) => {
    const bx = -48 + i * 12, h = 9 + (i * 37 % 5), g = new T.Group(); g.position.set(bx, 0, 27.5); S.add(g);
    const fac = facade(col, name, i), wall = M(col), mats = [wall, wall, M(col, { roughness: .9 }), wall, wall, M('#ffffff', { map: fac })];
    const b = mesh(bgeo(11, h, 8), mats); b.position.y = h / 2; g.add(b);
    box(11.4, .5, 8.4, M('#f6f1e7'), 0, h + .25, 0, g); box(1.6, 1, 1.2, M('#cfd3d8', { metalness: .4 }), rnd(-3, 3), h + 1, rnd(-2, 2), g);
    const aw = box(7, .08, 1.6, M(nc, { roughness: .6 }), 0, 3.1, -4.7, g); aw.rotation.x = -.3;
    for (let k = -1; k <= 1; k += 2) box(2.6, .08, .9, M('#f4f4f4'), k * 3, h * .55, -4.4, g);
    const sm = new T.MeshBasicMaterial({ map: signTex(name, nc), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    const sign = new T.Mesh(new T.PlaneGeometry(4.6, 1.15), sm); sign.position.set(0, h - 1.4, -4.06); sign.rotation.y = Math.PI; g.add(sign); R.signs.push(sm);
  });
  // пальмы, фонари, скамейки
  R.palms = [];
  for (let i = -6; i <= 6; i++) for (const [z, off] of [[11.1, 2], [21.4, -3]]) { const p = palm(rnd(5.2, 6.8), rnd(-.8, .8)); p.position.set(i * 9 + off, .16, z); S.add(p); R.palms.push(p); }
  for (const [x, z] of [[-9, -3], [10, -6.5], [-16, -8], [17, 2], [-24, 4]]) { const p = palm(rnd(5.5, 7), rnd(-1.2, 1.2)); p.position.set(x, 0, z); S.add(p); R.palms.push(p); }
  for (let i = -4; i <= 4; i++) { const x = i * 18 + 6, g = new T.Group(); g.position.set(x, .16, 12); S.add(g); const pm = M('#3a3d44', { metalness: .6, roughness: .4 }); const pole = mesh(cyl(.07, .1, 5.4, 8), pm); pole.position.y = 2.7; g.add(pole); box(.08, .08, 1.4, pm, 0, 5.3, .6, g); box(.36, .12, .5, M('#fff6d8', { emissive: '#ffe7a8', emissiveIntensity: 1.2 }), 0, 5.22, 1.25, g); }
  for (let i = -3; i <= 3; i++) { const g = new T.Group(); g.position.set(i * 22 - 4, .16, 10.4); S.add(g); const wd = M('#a0703f'); box(1.8, .08, .45, wd, 0, .48, 0, g); box(1.8, .5, .08, wd, 0, .78, -.22, g); box(.08, .48, .4, M('#333'), -.8, .24, 0, g); box(.08, .48, .4, M('#333'), .8, .24, 0, g); }
  // пляж: зонтики, полотенца, вышка спасателя, камни
  for (const [x, z, c] of [[-14, -5, '#ff5e7e'], [-20, -2, '#3fd0c4'], [14, -7, '#ffd23f'], [22, -4, '#9b7bff']]) {
    const g = new T.Group(); g.position.set(x, 0, z); S.add(g); const pole = mesh(cyl(.03, .03, 2.3, 6), M('#ddd')); pole.position.y = 1.15; pole.rotation.z = .12; g.add(pole);
    const u = mesh(new T.ConeGeometry(1.5, .55, 10, 1, true), M(c, { side: T.DoubleSide })); u.position.set(.14, 2.3, 0); g.add(u);
    box(.9, .02, 1.9, M(pick(['#ff6fa8', '#34d1c4', '#ffd23f', '#fff'])), .9, .01, .6, g).castShadow = false;
  }
  { const g = new T.Group(); g.position.set(-30, 0, -6); S.add(g); const wd = M('#e8e2d4'); for (const [x, z] of [[-.8, -.8], [.8, -.8], [-.8, .8], [.8, .8]]) box(.12, 2.4, .12, wd, x, 1.2, z, g); box(2, .14, 2, wd, 0, 2.4, 0, g); box(2, 1.2, .1, M('#e84a5f'), 0, 3.05, .95, g); box(2.2, .1, 2.2, M('#f4f4f4'), 0, 3.75, 0, g); for (const [x, z] of [[-.9, -.9], [.9, -.9], [-.9, .9], [.9, .9]]) box(.08, 1.3, .08, wd, x, 3.1, z, g); }
  for (let i = 0; i < 8; i++) { const r = mesh(new T.DodecahedronGeometry(rnd(.3, .8)), M('#8b8580')); r.position.set(rnd(-60, 60), .1, rnd(-11.5, -10)); if (Math.abs(r.position.x) < 6) r.position.x += 12; r.rotation.set(rnd(0, 3), rnd(0, 3), 0); S.add(r); }
  buildShack(S);
  buildFlora(S);
  for (const ch of S.children) if (ch.isGroup && ch !== R.shack && !R.palms.includes(ch)) mergeChildren(ch);
  mergeChildren(S, new Set([R.sea, R.foam, R.sky]));
}
function plank(w, h, d, x, y, z, par, tint) { const v = Math.random() * 5 | 0, k = 'pl' + (tint || 0) + '_' + v; const m = GC[k] || (GC[k] = new T.MeshStandardMaterial({ color: new T.Color('#cdb79c').offsetHSL([-.015, .01, 0, .02, -.01][v], [-.06, .03, -.02, .04, 0][v], (tint || 0) + [-.07, .04, -.02, .02, -.04][v]), map: TX.wood, roughness: .9 })); return box(w, h, d, m, x, y, z, par); }
function buildShack(S) {
  const g = new T.Group(); S.add(g); R.shack = g; const h = SH.h;
  buildInterior(g);
  const boardSpot = (pl, n, c) => R.spots.push({ k: 'board', pl, home: pl.position.clone(), homeR: pl.rotation.clone(), n, c, st: 'broken', nails: [], hp: 0 });
  // передняя стена: дверь и окно
  for (let i = 0; i < 20; i++) {
    const x = -2.85 + i * .3; if (i >= 11 && i <= 13) continue;
    if (i === 5 || i === 6) { plank(.29, 1.3, .07, x, .65, SH.z1 - .035, g); plank(.29, .8, .07, x, 2.6, SH.z1 - .035, g); continue; }
    const p = plank(.29, h, .07, x, h / 2, SH.z1 - .035, g);
    if (i === 1 || i === 17) boardSpot(p, [0, 0, 1], [x, 1.5, SH.z1]);
  }
  const dm = M('#4b6b7a', { roughness: .7 }), door = new T.Group(); door.position.set(.31, 0, SH.z1 - .02); g.add(door); R.door = door; box(.88, 2.2, .06, dm, .44, 1.1, 0, door); box(.07, .07, .05, M('#d4b14a', { metalness: .8 }), .8, 1.1, .05, door); box(.07, .07, .05, M('#d4b14a', { metalness: .8 }), .8, 1.1, -.05, door);
  box(.62, .92, .03, M('#20324a', { roughness: .1, metalness: .6 }), -1.2, 1.75, SH.z1 - .05, g);
  for (const [w, hh, x, y] of [[.72, .07, -1.2, 2.22], [.72, .07, -1.2, 1.28], [.07, .98, -1.55, 1.75], [.07, .98, -.85, 1.75], [.05, .92, -1.2, 1.75]]) box(w, hh, .08, M('#e9e4da'), x, y, SH.z1 + .01, g);
  // боковые и задняя
  for (let j = 0; j < 17; j++) {
    const z = SH.z1 - .15 - j * .3;
    for (const s of [-1, 1]) { const p = plank(.07, h, .29, s * (SH.x1 - .035), h / 2, z, g); if ((s === 1 && j === 4) || (s === -1 && j === 11)) boardSpot(p, [s, 0, 0], [s * SH.x1, 1.5, z]); }
  }
  for (let i = 0; i < 20; i++) plank(.29, h, .07, -2.85 + i * .3, h / 2, SH.z0 + .035, g, -.05);
  // фронтоны
  for (const s of [-1, 1]) { const sh = new T.Shape(); sh.moveTo(SH.z0, 0); sh.lineTo(SH.z1, 0); sh.lineTo((SH.z0 + SH.z1) / 2, SH.ridge - h); sh.closePath(); const ge = new T.ShapeGeometry(sh); ge.rotateY(-Math.PI / 2 * s); const m = mesh(ge, new T.MeshStandardMaterial({ color: '#a8927a', map: TX.wood, side: T.DoubleSide, roughness: .9 })); m.position.set(s * (SH.x1 - .03), h, 0); g.add(m); }
  // гофрированная ржавая крыша
  const rm = new T.MeshStandardMaterial({ map: TX.metal, color: '#d6a58a', metalness: .45, roughness: .55, side: T.DoubleSide });
  const zc = (SH.z0 + SH.z1) / 2;
  for (const s of [1, -1]) {
    const dz = 2.95, dy = SH.ridge - 2.95, L = Math.hypot(dz, dy), pg = new T.PlaneGeometry(7, L, 90, 1), pa = pg.attributes.position;
    for (let v = 0; v < pa.count; v++) pa.setZ(v, Math.sin(pa.getX(v) * TAU / .18) * .035);
    pg.computeVertexNormals(); const m = mesh(pg, rm); m.rotation.x = s > 0 ? -Math.atan2(dz, dy) : Math.atan2(dz, dy); m.position.set(0, (2.95 + SH.ridge) / 2, zc + s * dz / 2); g.add(m);
  }
  box(7.1, .12, .2, M('#7a4a33', { metalness: .4 }), 0, SH.ridge + .02, zc, g);
  // крыльцо с навесом, ступени, гирлянда
  for (let i = 0; i < 6; i++) plank(6.8, .1, .28, 0, .22, SH.z1 + .2 + i * .3, g, .03);
  box(6.8, .18, 1.8, M('#6b5640'), 0, .09, SH.z1 + .95, g);
  for (let i = 0; i < 2; i++) plank(1.4, .1, .34, .75, .14 - i * .07, SH.z1 + 2.05 + i * .32, g, .05);
  for (const x of [-3.25, 3.25]) plank(.14, 2.7, .14, x, 1.45, SH.z1 + 1.75, g);
  const aw = mesh(new T.PlaneGeometry(7, 1.9), rm); aw.rotation.x = -Math.PI / 2 + .18; aw.position.set(0, 2.85, SH.z1 + 1); g.add(aw);
  R.bulbs = []; for (let i = 0; i < 14; i++) { const x = -3.1 + i * 6.2 / 13, b = mesh(sgeo(), new T.MeshStandardMaterial({ color: '#fff', emissive: pick(['#ff5ea0', '#5effd0', '#ffd25e', '#7a8bff']), emissiveIntensity: 1.5 }), false); b.scale.setScalar(.06); b.position.set(x, 2.55 - Math.sin(i / 13 * Math.PI) * .25, SH.z1 + 1.8); g.add(b); R.bulbs.push(b); }
  // мелочи: стул, холодильник-сумка, доска для сёрфа, банки краски, стопка досок, ящик с инструментами, почтовый ящик
  const ch = new T.Group(); ch.position.set(-2.2, .27, SH.z1 + 1.2); ch.rotation.y = .4; g.add(ch); const wm = M('#f2f2f2', { roughness: .5 }); box(.5, .06, .5, wm, 0, .42, 0, ch); box(.5, .5, .06, wm, 0, .7, -.24, ch); for (const [x, z] of [[-.22, -.22], [.22, -.22], [-.22, .22], [.22, .22]]) box(.05, .42, .05, wm, x, .21, z, ch);
  box(.6, .4, .4, M('#2e7bd6', { roughness: .5 }), 2.4, .47, SH.z1 + 1.1, g); box(.62, .08, .42, M('#f4f4f4'), 2.4, .7, SH.z1 + 1.1, g);
  const sb = mesh(cgeo(.28, 1.6), M('#ff7a3d', { roughness: .4 })); sb.scale.z = .18; sb.position.set(-3.35, 1.05, -.6); sb.rotation.z = .12; g.add(sb);
  R.buckets = [];
  for (const [x, z, c] of [[3.6, -3.6, '#3fd0c4'], [-3.6, -.3, '#ff6fa8'], [0, -5.1, '#ffd23f']]) { const b = mesh(cyl(.17, .15, .36, 14), M('#d9dde2', { metalness: .4, roughness: .4 })); b.position.set(x, .18, z); g.add(b); const l = mesh(cyl(.16, .16, .02, 14), M(c)); l.position.set(x, .37, z); g.add(l); R.buckets.push(l); }
  for (let i = 0; i < 4; i++) plank(2.4, .06, .3, -5.2, .03 + i * .07, 1 + (i % 2) * .05, g, .06).rotation.y = .25 + i * .03;
  box(.6, .3, .32, M('#d6332f', { roughness: .5, metalness: .2 }), 4.6, .15, -.2, g);
  const mb = new T.Group(); mb.position.set(3.2, 0, 9.2); g.add(mb); box(.08, 1, .08, M('#6b5640'), 0, .5, 0, mb); box(.3, .26, .5, M('#3a6fd1', { metalness: .4, roughness: .4 }), 0, 1.1, 0, mb);
  // покраска: полотна поверх досок; рисуем мазки в canvas
  const paintSpot = (x, z, w, n, rotY, bucket) => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256; const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    const pl = new T.Mesh(new T.PlaneGeometry(w, 2.3), new T.MeshStandardMaterial({ map: tex, transparent: true, roughness: .75, polygonOffset: true, polygonOffsetFactor: -2 }));
    pl.position.set(x, 1.5, z); pl.rotation.y = rotY; pl.receiveShadow = true; g.add(pl);
    const sp = { k: 'paint', c: [x - n[0] * .02, 1.5, z - n[2] * .02], n, w, can: c, tex, pr: 0, strokes: 0, st: 'old', bucket, col: bucket.material.color.getStyle() };
    paintOld(sp); R.spots.push(sp);
  };
  paintSpot(SH.x1 + .01, -3.05, 2.3, [1, 0, 0], Math.PI / 2, R.buckets[0]);
  paintSpot(SH.x0 - .01, -.85, 2.1, [-1, 0, 0], -Math.PI / 2, R.buckets[1]);
  paintSpot(0, SH.z0 - .01, 2.4, [0, 0, -1], Math.PI, R.buckets[2]);
  // маркеры заданий
  const mk = M('#ffd23f', { emissive: '#ffb000', emissiveIntensity: 1.1 });
  for (const sp of R.spots) { const m = mesh(new T.ConeGeometry(.16, .34, 4), mk, false); m.rotation.x = Math.PI; sp.mark = m; S.add(m); }
  for (const sp of R.spots) if (sp.k === 'board') breakBoard(sp, true);
  mergeChildren(g, new Set([...R.spots.filter(s => s.k === 'board').map(s => s.pl), ...R.bulbs, R.tvScr]));
}
function paintOld(sp) { // облезлая старая краска с дырами
  const g = sp.can.getContext('2d'), w = 256, h = 256; g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(214,206,190,.95)'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 34; i++) { g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.ellipse(rnd(0, w), rnd(0, h), rnd(5, 26), rnd(3, 14), rnd(0, 3), 0, TAU); g.fill(); }
  g.globalCompositeOperation = 'source-over'; g.strokeStyle = 'rgba(80,70,60,.25)'; g.lineWidth = 1; for (let x = 0; x < w; x += w / (sp.w / .3)) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  sp.tex.needsUpdate = true; sp.pr = 0; sp.strokes = 0; sp.st = 'old';
}
function paintStroke(sp, strong) { // мазок кистью: сверху вниз полосами, в долю — шире
  const g = sp.can.getContext('2d'), w = 256, h = 256, n = 7, i = sp.strokes, col = sp.col;
  const k = strong ? 2 : 1;
  for (let s = 0; s < k && sp.strokes < n * 2; s++) {
    const j = sp.strokes++, cx = (j % n + .5) * w / n, y0 = j < n ? 0 : h / 2;
    g.fillStyle = col; g.globalAlpha = .95; g.beginPath();
    for (let y = y0; y <= y0 + h / 2 + 4; y += 4) { const ww = w / n * .62 + Math.sin(y * .2 + j) * 3; g.rect(cx - ww + rnd(-2, 2), y, ww * 2, 5); }
    g.fill(); g.globalAlpha = .18; g.fillStyle = '#fff'; g.fillRect(cx - 4, y0, 3, h / 2);
    g.globalAlpha = 1;
  }
  void i;
  sp.pr = Math.min(1, sp.strokes / (n * 2));
  if (sp.pr >= 1) { g.fillStyle = col; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(0,0,0,.12)'; for (let x = 0; x < w; x += w / (sp.w / .3)) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } }
  sp.tex.needsUpdate = true;
}
function breakBoard(sp, instant) { // доска отвалилась и лежит у стены
  sp.st = 'broken'; sp.nails.forEach(n => n.parent && n.parent.remove(n)); sp.nails = []; sp.hp = 0;
  const p = sp.pl, n = sp.n;
  sp.fly = instant ? null : { t: 0, from: p.position.clone() };
  p.position.set(sp.home.x + n[0] * .55, .55, sp.home.z + n[2] * .55);
  p.rotation.set(n[2] ? -.35 : 0, rnd(-.3, .3), n[0] ? .35 * n[0] : 0);
  if (n[2]) p.rotation.x = .42; else p.rotation.z = -.42 * n[0];
}
function buildCourt() {
  const S = R.court; S.fog = new T.Fog('#2a1a10', 20, 60);
  S.background = new T.Color('#1e140c');
  S.add(new T.HemisphereLight('#ffe8c8', '#5a3a24', 2.2)); { const pl = new T.PointLight('#ffe2b0', 25, 14, 2); pl.position.set(0, 4.5, -3); S.add(pl); }
  const dl = new T.DirectionalLight('#fff0d0', 1.8); dl.position.set(3, 8, 6); S.add(dl); if (!E.lo) { dl.castShadow = true; dl.shadow.mapSize.set(1024, 1024); Object.assign(dl.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10 }); }
  const wd = new T.MeshStandardMaterial({ map: TX.wood, color: '#a0683d', roughness: .6 });
  const fl = mesh(new T.PlaneGeometry(16, 18), wd); fl.rotation.x = -Math.PI / 2; S.add(fl); fl.material.map.wrapS = T.RepeatWrapping;
  const pm = new T.MeshStandardMaterial({ map: TX.panel, roughness: .7 });
  const wall = (w, x, z, ry) => { const m = mesh(new T.PlaneGeometry(w, 7), pm); m.position.set(x, 3.5, z); m.rotation.y = ry; S.add(m); };
  wall(16, 0, -7, 0); wall(18, -8, 2, Math.PI / 2); wall(18, 8, 2, -Math.PI / 2);
  const dark = M('#4e2c16', { roughness: .55 });
  box(5, 1.5, 1.4, dark, 0, .75, -4.6, S); box(5.2, .1, 1.6, M('#6b3d1e'), 0, 1.55, -4.6, S); box(6, .95, 2.4, dark, 0, .47, -5.6, S);
  const em = new T.Mesh(new T.CircleGeometry(1.1, 40), new T.MeshStandardMaterial({ color: '#d9b25a', metalness: .3, roughness: .45, emissive: '#5a4010', emissiveIntensity: .6 })); em.position.set(0, 4.6, -6.95); S.add(em);
  const sc = new T.Group(); sc.position.set(0, 4.6, -6.9); S.add(sc); const sm = M('#4e2c16'); box(.06, 1.2, .04, sm, 0, 0, 0, sc); box(1.2, .06, .04, sm, 0, .4, 0, sc); for (const x of [-.55, .55]) { const p = mesh(cyl(.25, .1, .1, 14), sm); p.position.set(x, .05, 0); sc.add(p); }
  for (const [x, c] of [[-3.4, '#2e5aa8'], [3.4, '#a82e2e']]) { box(.05, 4, .05, M('#c9a24a', { metalness: .8 }), x, 2, -6.5, S); const f = mesh(new T.PlaneGeometry(1, 1.6, 6, 6), M(c, { side: T.DoubleSide })); f.position.set(x + .52, 3.2, -6.5); S.add(f); }
  const judge = person({ shirt: '#111', pants: '#111', sleeves: true, longSleeves: true, wig: true, hair: null, skin: '#e6c09a', glasses: true, shorts: false });
  judge.g.position.set(0, .95, -5.35); judge.pose = 'gavel'; S.add(judge.g); setTool(judge, 'gavel'); R.judge = judge;
  const tb = box(2.4, .1, 1.1, M('#6b3d1e'), 0, .95, .8, S); for (const [x, z] of [[-1.1, .35], [1.1, .35], [-1.1, 1.25], [1.1, 1.25]]) box(.08, .92, .08, dark, x, .46, z, S); void tb;
  const me = person({ skin: '#e0b08a', shirt: '#ff8a1f', pants: '#ff8a1f', sleeves: true, shorts: false, hair: '#3a2a1a', hat: null, glasses: false });
  me.g.position.set(0, 0, 2.1); me.g.rotation.y = Math.PI; me.pose = 'sit'; S.add(me.g); R.meCourt = me; box(.5, .45, .5, M('#5a3a22'), 0, .22, 2.2, S);
  const cuffs = tool('cuffs'); cuffs.position.set(0, .3, .25); me.J.spine.add(cuffs);
  for (let i = 0; i < 6; i++) { const p = person({}); p.g.position.set(5.6 + (i % 3) * .75, .25 + Math.floor(i / 3) * .4, -1.5 + Math.floor(i / 3) * 1.1); p.g.rotation.y = -Math.PI / 2; p.pose = 'sit'; S.add(p.g); animP(p, 0, 0); }
  box(2.6, .5, 2.6, dark, 6.4, .25, -1, S); box(.1, 1, 2.6, dark, 5.1, .5, -1, S);
  for (let r = 0; r < 3; r++) { box(6, .45, .5, dark, -2, .22, 4.2 + r * 1.4, S); box(6, .7, .08, dark, -2, .7, 4.45 + r * 1.4, S); for (let i = 0; i < 3; i++) if (Math.random() < .7) { const p = person({}); p.g.position.set(-4 + i * 1.6 + rnd(-.3, .3), 0, 4.1 + r * 1.4); p.pose = 'sit'; S.add(p.g); animP(p, 0, 0); } }
  for (const x of [-4, 0, 4]) { const l = mesh(cyl(.4, .4, .12, 16), new T.MeshStandardMaterial({ color: '#fff7e0', emissive: '#ffe7b0', emissiveIntensity: 1.5 }), false); l.position.set(x, 6.8, 0); S.add(l); }
}
function buildJail() {
  const S = R.jail; S.background = new T.Color('#111216'); S.fog = new T.Fog('#111216', 8, 30);
  S.add(new T.HemisphereLight('#aab8d0', '#2a2a30', 1.1));
  const win = new T.DirectionalLight('#ffe2b0', 2.4); win.position.set(1.5, 5, -6); win.target.position.set(0, 0, 0); S.add(win); S.add(win.target); if (!E.lo) { win.castShadow = true; win.shadow.mapSize.set(1024, 1024); Object.assign(win.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 }); }
  const lamp = new T.PointLight('#cfe0ff', 6, 9, 2); lamp.position.set(0, 2.9, 0); S.add(lamp);
  const cm = new T.MeshStandardMaterial({ map: TX.concrete, roughness: .95 });
  const fl = mesh(new T.PlaneGeometry(14, 14), new T.MeshStandardMaterial({ map: TX.tile, roughness: .8 })); fl.rotation.x = -Math.PI / 2; S.add(fl);
  box(5.4, 3.2, .3, cm, 0, 1.6, -2.15, S); box(.3, 3.2, 4.6, cm, 2.7, 1.6, 0, S); box(5.6, .2, 4.6, cm, 0, 3.3, 0, S);
  // левая стена — с отметками дней (canvas)
  const tc = document.createElement('canvas'); tc.width = 256; tc.height = 256; R.tally = { c: tc, tex: new T.CanvasTexture(tc), n: -1 }; R.tally.tex.colorSpace = T.SRGBColorSpace;
  const lw = mesh(bgeo(.3, 3.2, 4.6), [new T.MeshStandardMaterial({ map: R.tally.tex, roughness: .95 }), cm, cm, cm, cm, cm]); lw.position.set(-2.7, 1.6, 0); S.add(lw);
  const glow = new T.Mesh(new T.PlaneGeometry(1.1, .7), new T.MeshBasicMaterial({ color: '#ffe9b8' })); glow.position.set(.6, 2.35, -1.99); S.add(glow);
  for (let i = -2; i <= 2; i++) { const b = mesh(cyl(.025, .025, .7, 6), M('#2a2a2e', { metalness: .7 })); b.position.set(.6 + i * .2, 2.35, -1.97); S.add(b); }
  const shaft = new T.Mesh(new T.CylinderGeometry(.5, 1.4, 4, 4, 1, true), new T.MeshBasicMaterial({ color: '#ffe2a8', transparent: true, opacity: .08, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); shaft.position.set(.9, 1.3, -.6); shaft.rotation.set(.75, .78, 0); S.add(shaft);
  const met = M('#59606b', { metalness: .6, roughness: .4 });
  box(1, .08, 2.1, met, -1.95, .55, -.9, S); for (const [x, z] of [[-2.4, -1.9], [-1.5, -1.9], [-2.4, .1], [-1.5, .1]]) box(.06, .55, .06, met, x, .27, z, S);
  box(.92, .16, 2, M('#c7c2b0'), -1.95, .67, -.9, S); box(.6, .12, .35, M('#f4f2ea'), -1.95, .8, -1.7, S); box(.95, .06, 1.3, M('#5a6f8a'), -1.95, .77, -.45, S);
  const wt = M('#eceef0', { roughness: .25, metalness: .1 }); const tl = mesh(cyl(.22, .17, .42, 14), wt); tl.position.set(2.1, .21, -1.6); S.add(tl); box(.4, .45, .15, wt, 2.1, .55, -1.88, S); box(.5, .12, .35, wt, 1.2, .95, -1.95, S);
  const bars = M('#26272c', { metalness: .8, roughness: .35 });
  for (let i = -6; i <= 6; i++) { const b = mesh(cyl(.035, .035, 3.2, 8), bars); b.position.set(i * .42, 1.6, 2.2); S.add(b); }
  for (const y of [.15, 1.5, 3.1]) box(5.4, .08, .08, bars, 0, y, 2.2, S);
  box(14, 3.4, .3, cm, 0, 1.7, 6.5, S);
  const guard = person({ shirt: '#2b4a7a', pants: '#1a2233', sleeves: true, hat: 'cop', badge: true, belt: true, shorts: false, hair: null }); guard.g.position.set(-5, 0, 3.6); S.add(guard.g); R.guard = guard;
  const me = person({ skin: '#e0b08a', shirt: '#ff8a1f', pants: '#ff8a1f', sleeves: true, shorts: false, hair: '#3a2a1a' }); S.add(me.g); R.meJail = me;
  box(1, .08, 2.1, met, -1.95, 1.55, -.9, S); for (const [x, z] of [[-2.4, -1.9], [-1.5, -1.9], [-2.4, .1], [-1.5, .1]]) box(.06, 1, .06, met, x, 1.1, z, S); box(.92, .14, 2, M('#c7c2b0'), -1.95, 1.66, -.9, S);
  const bc = person(BIGO); bc.g.position.set(-1.95, 1.76, -1.7); S.add(bc.g); bc.pose = 'lie'; R.bigC = bc;
}
function drawTally(days) {
  const t = R.tally, n = Math.min(400, Math.floor(days)); if (t.n === n) return; t.n = n;
  const g = t.c.getContext('2d'); g.drawImage(TX.concrete.image, 0, 0, 256, 256);
  g.strokeStyle = 'rgba(30,25,20,.8)'; g.lineWidth = 2.2;
  for (let i = 0; i < n; i++) { const grp = Math.floor(i / 5), k = i % 5, gx = 20 + (grp % 9) * 26, gy = 50 + Math.floor(grp / 9) * 30; if (gy > 240) break; g.beginPath(); if (k < 4) { g.moveTo(gx + k * 5, gy); g.lineTo(gx + k * 5 + 1, gy + 18); } else { g.moveTo(gx - 3, gy + 14); g.lineTo(gx + 20, gy + 3); } g.stroke(); }
  t.tex.needsUpdate = true;
}

/* ---------- внутри лачуги: диван, телек, грядка, бита ---------- */
const IN = { x0: -2.6, x1: 2.6, z0: -4.1, z1: .2, y: .25, boxes: [[-2.95, -1.95, -3.35, -1.05], [-1.55, -.85, -2.75, -1.65], [2.2, 2.95, -2.95, -1.45], [.7, 2.95, -4.5, -3.5], [-2.95, -2.1, -4.5, -3.55]] };
function buildInterior(g) {
  const fl = mesh(bgeo(5.78, .06, 4.78), M('#8a6a4a', { map: TX.wood })); fl.position.set(0, .22, -2); g.add(fl);
  box(2.3, .012, 1.6, M('#b8434e', { roughness: .95 }), -.7, .26, -2.2, g); box(1.9, .014, 1.2, M('#e8c25a', { roughness: .95 }), -.7, .262, -2.2, g);
  // диван у левой стены, смотрит на телевизор
  const sf = M('#4f6fc6', { roughness: .9 }), sf2 = M('#3d5aa8', { roughness: .9 });
  box(.85, .32, 2.1, sf, -2.45, .45, -2.2, g); box(.28, .78, 2.1, sf2, -2.78, .72, -2.2, g); for (const z of [-3.3, -1.1]) box(.95, .55, .22, sf2, -2.42, .55, z, g);
  for (const z of [-2.7, -1.7]) { const c = mesh(cgeo(.16, .6), M('#6d8ee0', { roughness: .95 })); c.rotation.x = Math.PI / 2; c.position.set(-2.4, .66, z); g.add(c); }
  // столик: коробка пиццы, банки
  const tw = M('#6b4a2e'); box(.7, .06, 1.1, tw, -1.2, .62, -2.2, g); for (const [x, z] of [[-1.5, -2.7], [-.9, -2.7], [-1.5, -1.7], [-.9, -1.7]]) box(.05, .36, .05, tw, x, .43, z, g);
  box(.42, .05, .42, M('#e9d6b0'), -1.2, .67, -2.45, g); for (const z of [-1.9, -1.75]) { const c = mesh(cyl(.035, .035, .12, 10), M(pick(['#e8423b', '#3fa7ff', '#ffd23f']), { metalness: .6, roughness: .3 })); c.position.set(-1.1, .71, z); g.add(c); }
  // телевизор у правой стены
  box(.55, .5, 1.5, M('#3a2a1e'), 2.55, .5, -2.2, g); box(.14, .8, 1.36, M('#151515', { roughness: .3, metalness: .4 }), 2.62, 1.18, -2.2, g);
  const scr = new T.Mesh(new T.PlaneGeometry(1.22, .68), new T.MeshBasicMaterial({ map: TX.tv, toneMapped: false })); scr.position.set(2.545, 1.18, -2.2); scr.rotation.y = -Math.PI / 2; g.add(scr); R.tvScr = scr;
  R.tvL = new T.PointLight('#9fc0ff', 3, 4, 2); R.tvL.position.set(2.1, 1.2, -2.2); g.add(R.tvL);
  // холодильник, плакат, лампа
  box(.75, 1.6, .7, M('#eef0f2', { roughness: .35 }), -2.5, 1.05, -4, g); box(.04, .5, .04, M('#999', { metalness: .7 }), -2.18, 1.3, -3.64, g);
  const pst = new T.Mesh(new T.PlaneGeometry(.9, 1.2), M('#ffffff', { map: signTex('SURF', '#2ef') })); pst.position.set(-.4, 1.7, -4.38); g.add(pst);
  const lamp = new T.PointLight('#ffc98a', E.lo ? 5 : 7, 8, 1.6); lamp.position.set(0, 2.6, -2); g.add(lamp); box(.3, .14, .3, M('#ffe0a8', { emissive: '#ffb860', emissiveIntensity: 1.2 }), 0, 2.75, -2, g);
  // грядка: 3 горшка под фиолетовой лампой
  R.pots = [];
  box(2.1, .08, .4, M('#d061ff', { emissive: '#b040ff', emissiveIntensity: 2 }), 1.75, 2.55, -3.95, g); box(.03, .4, .03, M('#555'), 1.75, 2.75, -3.95, g);
  const glow = new T.Mesh(new T.PlaneGeometry(2.4, 2.2), new T.MeshBasicMaterial({ color: '#c060ff', transparent: true, opacity: .1, blending: T.AdditiveBlending, depthWrite: false })); glow.position.set(1.75, 1.4, -4.36); g.add(glow);
  const lm = new T.MeshStandardMaterial({ map: TX.weed, alphaTest: .5, side: T.DoubleSide, roughness: .7 });
  for (let i = 0; i < 3; i++) {
    const x = 1.05 + i * .7, z = -3.95, pot = new T.Group(); pot.position.set(x, .25, z); g.add(pot);
    const pm = mesh(cyl(.2, .15, .34, 12), M('#b5603a', { roughness: .8 })); pm.position.y = .17; pot.add(pm); const soil = mesh(cyl(.18, .18, .02, 12), M('#3a2618')); soil.position.y = .33; pot.add(soil); R.wetM = R.wetM || M('#22150c'); soil.userData.dry = soil.material;
    const pl = new T.Group(); pl.position.y = .33; pot.add(pl);
    for (let k = 0; k < 9; k++) { const q = new T.Mesh(GC.leafq || (GC.leafq = new T.PlaneGeometry(.34, .34).translate(0, .17, 0)), lm); q.castShadow = true; const lv = k / 8; q.position.y = lv * .75; q.rotation.set(-.6 - (1 - lv) * .4, k * 2.4, 0); q.scale.setScalar(1.1 - lv * .5); pl.add(q); }
    R.pots.push({ x, z, g: pot, pl, soil, st: 0, gr: 0, water: 0 });
  }
  // бита у двери
  const bat = tool('bat'); bat.rotation.set(0, 0, .25); bat.position.set(1.55, 1.0, .25); g.add(bat); R.bat = bat;
}
/* ---------- растительность: трава, кусты, цветы (инстансами, чтобы не тормозило) ---------- */
function buildFlora(S) {
  const lo = E.lo, dm = new T.Object3D();
  const gq = new T.PlaneGeometry(.7, .45); gq.translate(0, .22, 0); const g2 = gq.clone(); g2.rotateY(Math.PI / 2); const gg = mergeG([gq, g2]);
  const n = lo ? 260 : 700, grass = new T.InstancedMesh(gg, new T.MeshLambertMaterial({ map: TX.grass, alphaTest: .45, side: T.DoubleSide }), n);
  for (let i = 0; i < n; i++) {
    let x, z; const r = Math.random();
    if (r < .45) { x = rnd(-70, 70); z = rnd(6.5, 9.4); } else if (r < .7) { x = rnd(-8, 8); z = rnd(-6.5, 3); if (x > SH.x0 - .3 && x < SH.x1 + .3 && z > SH.z0 - .3 && z < SH.z1 + 2.6) { x += x < 0 ? -4 : 4; } }
    else if (r < .85) { const p = pick(R.palms); x = p.position.x + rnd(-1.2, 1.2); z = p.position.z + rnd(-1.2, 1.2); if (z > 12.3 && z < 19.7) z = p.position.z; } else { x = rnd(-70, 70); z = rnd(23, 23.4); }
    dm.position.set(x, z > 9.5 && z < 23 ? .16 : 0, z); dm.rotation.y = rnd(0, 3); dm.scale.setScalar(rnd(.6, 1.3)); dm.updateMatrix(); grass.setMatrixAt(i, dm.matrix);
  }
  S.add(grass);
  const nb = lo ? 30 : 70, bush = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), new T.MeshStandardMaterial({ color: '#ffffff', roughness: .9, flatShading: true }), nb); bush.castShadow = !lo; bush.receiveShadow = true; const col = new T.Color();
  for (let i = 0; i < nb; i++) {
    let x, z; if (i % 3 === 0) { x = rnd(-60, 60); z = 23.6 + rnd(-.1, .2); } else if (i % 3 === 1) { x = rnd(-60, 60); z = rnd(7, 9.2); } else { x = pick([-1, 1]) * rnd(4, 9); z = rnd(-5, 1); }
    const s = rnd(.35, .8); dm.position.set(x, s * .6, z); dm.rotation.set(rnd(0, 3), rnd(0, 3), 0); dm.scale.set(s * rnd(1, 1.4), s, s * rnd(1, 1.3)); dm.updateMatrix(); bush.setMatrixAt(i, dm.matrix); bush.setColorAt(i, col.set(pick(['#4f8a3a', '#5e9a42', '#3f7a33', '#6aa84a'])));
  }
  S.add(bush);
  const nf = lo ? 90 : 240, fl = new T.InstancedMesh(new T.IcosahedronGeometry(.07, 0), new T.MeshStandardMaterial({ color: '#ffffff', roughness: .6, emissive: '#222222' }), nf);
  for (let i = 0; i < nf; i++) {
    let x, z; if (i % 2) { x = rnd(-60, 60); z = rnd(23.2, 23.9); } else { const a = rnd(0, TAU), r = rnd(.4, 1.6), b = pick(R.palms); x = b.position.x + Math.cos(a) * r; z = b.position.z + Math.sin(a) * r; if (z > 12.3 && z < 19.7) z = b.position.z; }
    dm.position.set(x, rnd(.2, .4) + (z > 9.5 && z < 23 ? .16 : 0), z); dm.rotation.set(0, 0, 0); dm.scale.setScalar(rnd(.8, 1.4)); dm.updateMatrix(); fl.setMatrixAt(i, dm.matrix); fl.setColorAt(i, col.set(pick(['#ff5ea0', '#ffd23f', '#ffffff', '#b06bff', '#ff7a3d', '#5ec8ff'])));
  }
  S.add(fl);
  // клумбы у домов
  for (let i = 0; i < 9; i++) { const x = -48 + i * 12; for (const s of [-1, 1]) box(1.6, .35, .5, M('#c9b9a4'), x + s * 3.8, .33, 23.5, S); }
}
function mergeG(list) { // простое слияние BufferGeometry (без утилит three)
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = []; let o = 0;
  for (const g of list) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); uv.set(g.attributes.uv.array, o * 2); const ix = g.index.array; for (let i = 0; i < ix.length; i++) idx.push(ix[i] + o); o += g.attributes.position.count; }
  const r = new T.BufferGeometry(); r.setAttribute('position', new T.BufferAttribute(pos, 3)); r.setAttribute('normal', new T.BufferAttribute(nor, 3)); r.setAttribute('uv', new T.BufferAttribute(uv, 2)); r.setIndex(idx); return r;
}

/* ---------- игра ---------- */
const G = { hp: 100, ammo: 12, res: 60, rel: 0, inside: false, sit: false, tvCh: 0, stash: 0, bat: false, deal: null, hurt: 0, play: false, ph: 'home', phT: 0, t: 0, money: 0, stars: 0, day: 1, served: 0, push: 0, appeals: 0, msg: '', sub: '', msgT: 0, pops: [], logo: 0, inCar: null, gas: 0, storm: 0, crime: 'shot', ai: null, choice: -1, stamp: 0, fade: 0, init: false };
let ME = null; // { P, x, z, yaw, sp, act, actT, gunT, ... }
function msg(a, b, d) { G.msg = a; G.sub = b || ''; G.msgT = d || 2.5; }
function pop(t, c) { G.pops.push({ t: 0, txt: t, col: c || '#fff' }); if (G.pops.length > 4) G.pops.shift(); }
function newPed(o, mode) { const P = person(o); R.city.add(P.g); const p = { P, x: 0, z: 0, yaw: 0, sp: 1.3, mode: mode || 'walk', downT: 0, vy: 0, y: 0, law: Math.random() < .1 }; R.peds.push(p); return p; }
function newCar(cop) { const col = pick(['#ff4f7b', '#2ec4b6', '#ffbf3f', '#f4f4f4', '#7b5cff', '#2a2a2a', '#e8423b', '#3fa7ff']); const g = carModel(col, cop); R.city.add(g); const c = { g, x: 0, z: 0, yaw: 0, v: 0, vx: 0, vz: 0, w: 0, pt: 0, rl: 0, hit: 0, vmax: rnd(7, 11), steer: 0, cop: !!cop, civ: !cop, stolen: false, driver: !cop, siren: false, out: false, stopT: 0 }; R.cars.push(c); return c; }
function reset(play) {
  G.play = !!play; Object.assign(G, { jp: null, fight: null, seat: null, hp: 100, ammo: 12, res: 60, rel: 0, inside: false, sit: false, deal: null, hurt: 0, noGas: 0, ph: 'home', phT: 0, t: 0, stars: 0, day: 1, served: 0, push: 0, appeals: 0, msgT: 0, pops: [], logo: 3.5, inCar: null, gas: 0, storm: 0, choice: -1, stamp: 0, fade: 1, init: true });
  if (play) G.money = 0;
  for (const p of R.peds) R.city.remove(p.P.g); for (const c of R.cars) R.city.remove(c.g); for (const c of R.cops) R.city.remove(c.P.g);
  R.peds = []; R.cars = []; R.cops = [];
  if (ME) R.city.remove(ME.P.g); fxClear(); if (play) { G.stash = 0; G.bat = false; for (const q of R.pots) { q.st = 0; q.gr = 0; q.water = 0; } }
  const P = person({ skin: '#e0b08a', shirt: '#f2f2f2', pants: '#3a6fd1', sleeves: false, shorts: true, hat: 'cap', hatCol: '#e8423b', glasses: true, hair: '#3a2a1a' });
  const hol = box(.08, .16, .14, M('#3a2a1e'), .19, -.02, 0, P.J.hips); hol.add(tool('gun')); hol.children[0].rotation.x = Math.PI; hol.children[0].position.set(0, .02, 0); ME = { P, x: 0, z: 3.4, y: 0, yaw: Math.PI, sp: 0, act: 0, actK: '', gunT: 0, hol, rec: 0, aim: 0, aimK: 0 };
  const back = new T.Group(); back.position.set(0, .3, -.17); back.rotation.set(0, 0, Math.PI - .3); P.J.spine.add(back); back.add(tool('bat')); back.children[0].rotation.set(0, 0, 0); ME.batB = back;
  R.city.add(P.g);
  for (const sp of R.spots) { if (sp.k === 'board') breakBoard(sp, true); else paintOld(sp); }
  const n = E.lo ? 6 : 12;
  for (let i = 0; i < n; i++) { const side = i % 3, p = newPed(side === 2 ? { shorts: true, sleeves: false } : null); p.x = rnd(-50, 50); p.z = side === 0 ? 10.9 + rnd(-.4, .4) : side === 1 ? 21.2 + rnd(-.4, .4) : rnd(-8, 5); if (side === 2 && Math.abs(p.x) < 7) p.x += 14; p.yaw = Math.random() < .5 ? Math.PI / 2 : -Math.PI / 2; p.sp = rnd(1.1, 1.6); p.beach = side === 2; }
  for (const [x, z] of [[-14.5, -4.3], [14.6, -6.3]]) { const p = newPed({ shorts: true, sleeves: false, hat: Math.random() < .5 ? 'straw' : null }, 'sun'); p.x = x + .9; p.z = z; p.yaw = 0; }
  for (let i = 0; i < (E.lo ? 3 : 5); i++) { const c = newCar(false), e = i % 2 === 0; c.z = e ? LANES[0] : LANES[1]; c.yaw = e ? Math.PI / 2 : -Math.PI / 2; c.x = rnd(-70, 70); c.v = c.vmax; c.vx = Math.sin(c.yaw) * c.v; }
  partnerReset(); catsReset();
  G.ai = { t: 0, crimeAt: rnd(35, 55), crime: pick(['car', 'shot', 'sell']) };
  R.camS = null;
}
const near = (a, b, d) => Math.hypot(a.x - b.x, a.z - b.z) < d;
function nearSpot() { let b = null, bd = 1.5; for (const sp of R.spots) { if (sp.st === 'done') continue; const px = sp.c[0] + sp.n[0] * .85, pz = sp.c[2] + sp.n[2] * .85, d = Math.hypot(px - ME.x, pz - ME.z); if (d < bd) { bd = d; b = sp; } } return b; }
function nearCar() { let b = null, bd = 3.4; for (const c of R.cars) { if (c.cop) continue; const d = Math.hypot(c.x - ME.x, c.z - ME.z); if (d < bd && Math.abs(c.v) < 4) { bd = d; b = c; } } return b; }
function addFx(kind, x, y, z, n, col) { if (R.fx.length > (E.lo ? 40 : 90)) return; const sm = kind === 'smoke'; for (let i = 0; i < n; i++) { const m = mesh(sm ? sgeo() : bgeo(.05, .05, .05), sm ? (GC.smk || (GC.smk = new T.MeshBasicMaterial({ color: col, transparent: true, opacity: .35, depthWrite: false }))) : M(col || '#c9a06a', kind === 'spark' ? { emissive: col, emissiveIntensity: 2 } : undefined), false); if (sm) m.scale.setScalar(rnd(.2, .35)); m.position.set(x, y, z); R.city.add(m); R.fx.push(sm ? { m, vx: rnd(-.3, .3), vy: .5, vz: rnd(-.3, .3), t: 0, life: rnd(.6, 1), ng: 1 } : { m, vx: rnd(-1.5, 1.5), vy: rnd(1, 3), vz: rnd(-1.5, 1.5), t: 0, life: rnd(.5, 1) }); } }
function act() { // J: доска / гвозди / мазок
  const sp = nearSpot(); if (!sp || ME.act > 0) return false;
  const h = beat(); ME.yaw = Math.atan2(-sp.n[0], -sp.n[2]);
  if (sp.k === 'board') {
    ME.actK = 'hammer'; ME.act = .32; ME.actT = 0;
    if (sp.st === 'broken') { sp.st = 'nail'; sp.fly = { t: 0, from: sp.pl.position.clone(), fr: sp.pl.rotation.clone() }; pop(tr('Доска на месте'), '#fff'); snd('tap'); return true; }
    if (sp.st === 'nail') {
      let nl = sp.nails[sp.nails.length - 1];
      if (!nl || nl.userData.d >= 1) { if (sp.nails.length >= 3) return true; nl = new T.Group(); const head = mesh(cyl(.025, .025, .012, 10), M('#9aa0a6', { metalness: .9, roughness: .3 }), false); head.rotation.x = Math.PI / 2; nl.add(head); const sh = mesh(cyl(.008, .008, .12, 6), M('#8a8f96', { metalness: .9 }), false); sh.rotation.x = Math.PI / 2; sh.position.z = -.06; nl.add(sh); nl.userData.d = 0; const y = [2.4, 1.5, .6][sp.nails.length]; nl.position.set(sp.home.x + sp.n[0] * .1, y, sp.home.z + sp.n[2] * .1); nl.lookAt(sp.home.x + sp.n[0] * 2, y, sp.home.z + sp.n[2] * 2); R.city.add(nl); sp.nails.push(nl); }
      nl.userData.d = Math.min(1, nl.userData.d + (h === 2 ? 1 : h === 1 ? .6 : .34)); const dd = (1 - nl.userData.d) * .1; nl.position.set(sp.home.x + sp.n[0] * (.04 + dd), nl.position.y, sp.home.z + sp.n[2] * (.04 + dd));
      snd('tap'); addFx('chip', nl.position.x, nl.position.y, nl.position.z, 3, '#c9a06a'); if (h === 2) pop(tr('В долю!'), '#ffe36a');
      if (sp.nails.length === 3 && sp.nails.every(n => n.userData.d >= 1)) { sp.st = 'done'; G.money += 25; pop('+$25', '#7dff8a'); snd('thud'); }
    }
  } else {
    ME.actK = 'brush'; ME.act = .4; ME.actT = 0; paintStroke(sp, h === 2); if (h === 2) pop(tr('В долю!'), '#ffe36a');
    addFx('drop', sp.c[0] + sp.n[0] * .2, rnd(.8, 2.2), sp.c[2] + sp.n[2] * .2, 2, sp.col); snd('plop');
    if (sp.pr >= 1 && sp.st !== 'done') { sp.st = 'done'; G.money += 20; pop('+$20', '#7dff8a'); }
  }
  if (R.spots.every(s => s.st === 'done')) { G.money += 100; msg(tr('Дом как новый!'), '+$100', 3.5); G.storm = 8; }
  return true;
}
function wanted(n, why) {
  G.stars = Math.min(5, G.stars + n); G.crime = why || G.crime;
  if (G.ph === 'home') { G.ph = 'wanted'; G.phT = 0; msg(tr('Копы уже едут'), '', 2); }
  const want = Math.min(3, Math.ceil(G.stars / 2)), have = R.cars.filter(c => c.cop).length;
  for (let i = have; i < want; i++) { const c = newCar(true), e = Math.random() < .5; c.z = e ? LANES[0] : LANES[1]; c.yaw = e ? Math.PI / 2 : -Math.PI / 2; c.x = ME.x + (e ? -60 : 60) + rnd(-10, 10); c.v = 14; c.vmax = 19; c.siren = true; c.vx = Math.sin(c.yaw) * 14; }
}
function shoot() {
  if (G.ph !== 'home' && G.ph !== 'wanted' || G.inCar || G.inside) return;
  ME.gunT = 2.6; ME.aimK = Math.max(ME.aimK, .9);
  if (G.rel > 0) return;
  if (G.ammo <= 0) { snd('click'); reload(); return; }
  G.ammo--; ME.shotT = .09; ME.rec = 1; snd('thud'); casing();
  const fx = Math.sin(ME.yaw), fz = Math.cos(ME.yaw); let hit = null, hd = 30, cop = false;
  const test = (p, isCop) => { const dx = p.x - ME.x, dz = p.z - ME.z, f = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx); if (f > 0 && f < hd && side < .55 + f * .035) { hd = f; hit = p; cop = isCop; } };
  for (const p of R.peds) if (p.mode !== 'down') test(p, false);
  for (const c of R.cops) if (!c.down) test(c, true);
  const ex = ME.x + fx * (hit ? hd : 30), ez = ME.z + fz * (hit ? hd : 30);
  tracer(ME, ex, 1.35, ez);
  if (hit) { if (cop) { copDown(hit, ME.yaw); wanted(2, 'cop'); } else { knock(hit, ME.yaw); wanted(2, 'shot'); } } else { pop(tr('Мимо'), '#ddd'); addFx('dust', ex, .1, ez, 3, '#cbb68a'); wanted(1, 'shot'); }
  for (const p of R.peds) if (p.mode !== 'down' && p.mode !== 'sun' && near(p, ME, 26)) { p.mode = 'panic'; p.panic = 7; p.yaw = Math.atan2(p.x - ME.x, p.z - ME.z); }
  if (G.ammo === 0 && G.res > 0) setTimeout(() => { if (G.rel <= 0 && G.ammo === 0) reload(); }, 250);
}
function reload() { if (G.rel > 0 || G.ammo >= 12 || G.res <= 0) return; const h = beat(); G.rel = h === 2 ? .35 : 1.25; ME.relT = G.rel; if (h === 2) pop(tr('Быстрая перезарядка!'), '#ffe36a'); snd('tap'); magDrop(); }
function hurtMe(d) { if (G.ph !== 'wanted' || G.inside) return; if (!G.play) { G.hp = Math.max(35, G.hp - d); G.hurt = .5; return; } G.hp -= d; G.hurt = .6; ME.hurtT = 4; snd('thud'); if (G.hp <= 0) die(); }
function die() { if (G.ph === 'dead') return; G.ph = 'dead'; G.phT = 0; G.hp = 0; if (G.inCar) exitCar(); ragStart(ME, Math.sin(ME.yaw) * -2, 3, Math.cos(ME.yaw) * -2); G.msgT = 0; G.pops = []; snd('zap'); }
function knock(p, dir, sp) { // мультяшно: подлетает, падает, звёздочки; через 7 с встаёт и убегает
  p.mode = 'down'; p.downT = 7; ragStart(p, Math.sin(dir) * (2.5 + (sp || 0) * .6), 2.6 + (sp || 0) * .25, Math.cos(dir) * (2.5 + (sp || 0) * .6)); pop(tr('Ой!'), '#fff');
  if (!p.stars) { p.stars = new T.Group(); for (let i = 0; i < 3; i++) { const s = mesh(GC.star || (GC.star = new T.CylinderGeometry(.16, .16, .02, 5)), M('#ffe36a', { emissive: '#ffb000', emissiveIntensity: .8 }), false); s.scale.setScalar(.55); s.rotation.x = Math.PI / 2; s.position.set(Math.cos(i * 2.1) * .35, 0, Math.sin(i * 2.1) * .35); p.stars.add(s); } R.city.add(p.stars); }
  p.stars.visible = true;
}
function enterCar(c) {
  if (c.driver) { const d = newPed({}, 'panic'); d.x = c.x + Math.cos(c.yaw) * 1.4; d.z = c.z - Math.sin(c.yaw) * 1.4; d.yaw = c.yaw + Math.PI / 2; d.panic = 8; knock(d, d.yaw); d.downT = 2.5; c.driver = false; }
  c.civ = false; c.stolen = true; G.inCar = c; NK && NK.inCarTry && NK.inCarTry(c); G.gas = 16; ME.P.g.visible = false; snd('zap'); msg(tr('Угон!'), '', 1.6); wanted(2, 'car');
}
function exitCar() { const c = G.inCar; if (!c) return; G.inCar = null; ME.x = c.x - Math.cos(c.yaw) * 1.6; ME.z = c.z + Math.sin(c.yaw) * 1.6; ME.yaw = c.yaw; ME.P.g.visible = true; NK && NK.outCar && NK.outCar(c); }
function arrest() { if (G.ph === 'arrest') return; if (G.inCar) exitCar();
  for (const c of R.cops) c.down = 0;
  if (!R.cops.length) for (const s of [-1, 1]) { const P = person({ shirt: '#2b4a7a', pants: '#1a2233', sleeves: true, hat: 'cop', badge: true, belt: true, shorts: false, hair: null }); R.city.add(P.g); R.cops.push({ P, x: ME.x + s * 2.5, z: ME.z - 2, y: 0, yaw: 0, sp: 0 }); } G.ph = 'arrest'; G.phT = 0; msg(tr('ЗАДЕРЖАН'), tr('Права зачитаны. Вроде бы.'), 3.2); snd('zap'); ME.gunT = 0; ME.sp = 0; }
function step(dt) {
  G.t += dt; G.phT += dt; G.msgT = Math.max(0, G.msgT - dt); G.logo = Math.max(0, G.logo - dt); G.stamp = Math.max(0, G.stamp - dt); G.fade = Math.max(0, G.fade - dt * 1.5); G.hurt = Math.max(0, G.hurt - dt);
  for (const q of G.pops) q.t += dt; G.pops = G.pops.filter(q => q.t < 1.3);
  const play = G.play;
  const actK = PRESS('KeyJ') || PRESS('Space') || PRESS('Mouse0'), shotP = PRESS('KeyK') || PRESS('Mouse2') || PRESS('ControlLeft'), aimH = KEY('KeyK') || KEY('Mouse2') || KEY('ControlLeft'), useK = PRESS('KeyE') || PRESS('KeyF'), relK = PRESS('KeyR');
  if (G.ph === 'court') return stepCourt(dt);
  if (G.ph === 'jail') return stepJail(dt, actK);
  if (G.ph === 'dead') { G.slow = .25; dt *= .25; }
  // ---- город ----
  let mv = 0, turn = 0, thr = 0, st = 0, hb = false;
  if (play && G.ph !== 'arrest' && G.ph !== 'dead') {
    if (G.inCar) { thr = (KEY('KeyW') || KEY('ArrowUp') ? 1 : 0) - (KEY('KeyS') || KEY('ArrowDown') ? 1 : 0); st = (KEY('KeyA') || KEY('ArrowLeft') ? 1 : 0) - (KEY('KeyD') || KEY('ArrowRight') ? 1 : 0); hb = KEY('Space'); if (useK) exitCar(); }
    else if (G.sit) { if (actK) tvNext(); if (KEY('KeyW') || KEY('KeyS') || useK || KEY('ArrowUp')) standUp(); }
    else {
      mv = (KEY('KeyW') || KEY('ArrowUp') ? 1 : 0) - (KEY('KeyS') || KEY('ArrowDown') ? .6 : 0); turn = (KEY('KeyD') || KEY('ArrowRight') ? 1 : 0) - (KEY('KeyA') || KEY('ArrowLeft') ? 1 : 0);
      if (aimH && !G.inside) ME.aimK = Math.max(ME.aimK, .35);
      if (relK) reload();
      if (shotP) shoot(); else if (ME.aimK > .3 && actK && !G.inside) shoot();
      else if (useK && !G.inside && nearCar()) enterCar(nearCar());
      else if (actK || useK) { if (!useAct()) act(); }
    }
  } else if (!play && G.ph !== 'arrest' && G.ph !== 'dead') { const o = aiStep(dt); mv = o.mv; turn = o.turn; thr = o.thr; st = o.st; hb = !!o.hb; }
  // герой пешком
  ME.act = Math.max(0, ME.act - dt); ME.gunT = Math.max(0, ME.gunT - dt); ME.shotT = Math.max(0, (ME.shotT || 0) - dt); ME.rec = Math.max(0, ME.rec - dt * 7); ME.aimK = Math.max(0, ME.aimK - dt); ME.hurtT = Math.max(0, (ME.hurtT || 0) - dt);
  ME.aim = lerp(ME.aim, ME.aimK > 0 && !G.inCar && !G.inside && G.ph !== 'arrest' && G.ph !== 'dead' ? 1 : 0, Math.min(1, dt * 9));
  if (G.rel > 0) { G.rel -= dt; if (G.rel <= 0) { const n = Math.min(12 - G.ammo, G.res); G.ammo += n; G.res -= n; snd('tap'); } }
  if (G.ph === 'wanted' && (ME.hurtT || 0) <= 0 && G.hp < 100) G.hp = Math.min(100, G.hp + dt * 4);
  if (G.ph === 'dead') { ragStep(ME, dt); ME.sp = 0; }
  else if (!G.inCar && G.ph !== 'arrest' && !G.sit) {
    const ts = ME.aim > .5 ? 1.5 : 2.6; ME.yaw -= turn * ts * dt * (mv < 0 ? -1 : 1);
    const spd = ME.act > 0 ? 0 : mv * (ME.aim > .5 ? 2.2 : G.inside ? 2.6 : G.ph === 'wanted' ? 4.8 : 4.2); ME.sp = Math.abs(spd);
    let nx = ME.x + Math.sin(ME.yaw) * spd * dt, nz = ME.z + Math.cos(ME.yaw) * spd * dt;
    [nx, nz] = moveMe(nx, nz); ME.x = nx; ME.z = nz;
  }
  ME.y = G.inside ? IN.y : 0;
  if (R.door) { const open = !G.inCar && Math.abs(ME.x - .75) < 1.3 && Math.abs(ME.z - SH.z1) < 1.6; R.door.rotation.y = lerp(R.door.rotation.y, open ? 1.45 : 0, Math.min(1, dt * 6)); }
  if (G.inCar) { const c = G.inCar; if (G.ph === 'wanted') { G.gas -= dt; if (G.gas <= 0) { thr = 0; if (!G.noGas) { G.noGas = 1; msg(tr('Бензин кончился'), tr('Как удобно.'), 2.5); } } } c.thr = thr; c.st = st; c.hb = hb || G.gas <= 0; ME.x = c.x; ME.z = c.z; ME.yaw = c.yaw; }
  // шторм: дом снова ломается
  if (G.storm > 0 && G.ph === 'home') { G.storm -= dt; if (G.storm <= 0) { G.day++; let any = false; for (const sp of R.spots) if (Math.random() < .6) { any = true; if (sp.k === 'board') breakBoard(sp); else paintOld(sp); } if (!any) { const sp = pick(R.spots); if (sp.k === 'board') breakBoard(sp); else paintOld(sp); } G.flash = 1; snd('zap'); msg(tr('Ночью был шторм'), tr('День {0}').replace('{0}', G.day), 3); } }
  G.flash = Math.max(0, (G.flash || 0) - dt * 2);
  stepPeds(dt); stepCars(dt); carsPhysics(dt); stepCops(dt); stepPartner(dt); stepCats(dt); stepGrow(dt); stepDeal(dt); stepFx(dt); stepBubs(dt);
  if (G.ph === 'arrest' && G.phT > 4.6) { G.ph = 'court'; G.phT = 0; G.choice = -1; G.fade = 1; for (const c of R.cops) R.city.remove(c.P.g); R.cops = []; R.cars = R.cars.filter(c => { if (c.cop) { R.city.remove(c.g); return false; } return true; }); }
  if (G.ph === 'dead' && G.phT > 3.2 && !G.gone) { G.gone = 1; window.RoomSeaDead = true; try { window.dispatchEvent(new CustomEvent('room-sea-dead')); } catch (e) {} }
  // доски «летят» на место
  for (const sp of R.spots) if (sp.fly && sp.st !== 'broken') { sp.fly.t += dt * 3.5; const k = ease(Math.min(1, sp.fly.t)); sp.pl.position.lerpVectors(sp.fly.from, sp.home, k); sp.pl.rotation.set(lerp(sp.fly.fr.x, sp.homeR.x, k), lerp(sp.fly.fr.y, sp.homeR.y, k), lerp(sp.fly.fr.z, sp.homeR.z, k)); if (k >= 1) sp.fly = null; }
}
function moveMe(nx, nz) { // стены лачуги: снаружи коробка с проёмом двери, внутри комната
  const DX0 = .38, DX1 = 1.12;
  if (G.inside) {
    if (nz > IN.z1 && nx > DX0 + .12 && nx < DX1 - .12) { if (nz > SH.z1 + .35) { G.inside = false; G.fade = .5; R.camS = null; } return [nx, nz]; }
    nx = clamp(nx, IN.x0, IN.x1); nz = clamp(nz, IN.z0, IN.z1);
    for (const [a, b, c, d] of IN.boxes) { const m = .25; if (nx > a - m && nx < b + m && nz > c - m && nz < d + m) { const dl = nx - (a - m), dr = b + m - nx, db = nz - (c - m), df = d + m - nz, mn = Math.min(dl, dr, db, df); if (mn === dl) nx = a - m; else if (mn === dr) nx = b + m; else if (mn === db) nz = c - m; else nz = d + m; } }
    return [nx, nz];
  }
  nx = clamp(nx, -60, 60); nz = clamp(nz, -11, 22.6);
  const m = .35; if (nx > SH.x0 - m && nx < SH.x1 + m && nz > SH.z0 - m && nz < SH.z1 + m) {
    if (nx > DX0 + .12 && nx < DX1 - .12 && nz > SH.z1 - .3 && G.ph === 'home' && !G.inCar) { G.inside = true; G.fade = .5; R.camS = null; return [nx, nz]; }
    const dl = nx - (SH.x0 - m), dr = SH.x1 + m - nx, db = nz - (SH.z0 - m), df = SH.z1 + m - nz, mn = Math.min(dl, dr, db, df); if (mn === dl) nx = SH.x0 - m; else if (mn === dr) nx = SH.x1 + m; else if (mn === db) nz = SH.z0 - m; else nz = SH.z1 + m;
  }
  return [nx, nz];
}
function stepPeds(dt) {
  for (const p of R.peds) {
    if (p.mode === 'down') {
      p.downT -= dt; ragStep(p, dt);
      if (p.stars) { p.stars.position.set(p.x, .55, p.z); p.stars.rotation.y += dt * 4; }
      if (p.downT <= 0) { p.mode = 'panic'; p.panic = 5; p.P.rag = null; p.y = 0; p.yaw = Math.atan2(p.x - ME.x, p.z - ME.z); if (p.stars) p.stars.visible = false; }
      continue;
    }
    if (p.mode === 'sun' || p.mode === 'deal' || p.mode === 'snitch') continue;
    p.look = Math.max(0, (p.look || 0) - dt);
    if (p.mode === 'walk' && pedLife(p, dt)) continue;
    if (p.mode === 'panic') { p.busy = 0; p.act = null; p.panic -= dt; if (p.panic <= 0) { p.mode = 'walk'; p.yaw = Math.random() < .5 ? Math.PI / 2 : -Math.PI / 2; } }
    const v = p.mode === 'panic' ? 4.2 : p.sp;
    p.x += Math.sin(p.yaw) * v * dt; p.z += Math.cos(p.yaw) * v * dt;
    if (p.mode === 'walk') { const lane = p.beach ? null : p.z > 16 ? 21.2 : 10.9; if (lane !== null) p.z += (lane - p.z) * Math.min(1, dt); if (p.x > 58) p.yaw = -Math.PI / 2; if (p.x < -58) p.yaw = Math.PI / 2; if (p.beach) { if (p.z > 7) p.z = 7; if (p.z < -9) p.z = -9; if (Math.abs(p.x) < 6 && p.z < 4) p.z += dt * 2; } }
    else { p.x = clamp(p.x, -70, 70); p.z = clamp(p.z, -10, 22.6); }
  }
}
function stepCars(dt) { // водители: держат полосу и скорость; после аварии стоят и сигналят
  for (const c of R.cars) {
    if (c === G.inCar) continue;
    if (c.cop) { copCar(c, dt); continue; }
    if (c.stolen) { c.thr = 0; c.st = 0; c.hb = true; continue; }
    if (c.hit > 0) { c.hit -= dt; c.thr = 0; c.hb = true; c.st = 0; if (c.hit <= 0) c.lane = c.z > 16 ? 1 : 0; continue; }
    const dir = c.lane === undefined ? (Math.sin(c.yaw) > 0 ? 1 : -1) : (c.lane ? -1 : 1); c.lane = dir > 0 ? 0 : 1;
    const lz = LANES[c.lane]; let want = c.vmax;
    const block = o => { const dx = (o.x - c.x) * dir; return dx > 1 && dx < 9 && Math.abs(o.z - c.z) < 1.7; };
    if (!G.inCar && block(ME)) want = 0;
    for (const o of R.peds) if (o.mode !== 'sun' && block(o)) want = 0;
    for (const o of R.cars) if (o !== c && block(o)) want = Math.min(want, Math.max(0, (o.v || 0) * dir * .8));
    const e = clamp((lz - c.z) * .25, -.5, .5), ty = dir > 0 ? Math.PI / 2 - e : -Math.PI / 2 + e;
    const fwd = c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw);
    c.st = clamp(angD(c.yaw, ty) * 2.5, -1, 1); c.thr = clamp((want - fwd) * .6, -1, 1); c.hb = want === 0 && fwd < 1;
    if (Math.abs(c.x - ME.x) > 85) { c.x = ME.x - dir * 80; c.z = lz; c.yaw = dir > 0 ? Math.PI / 2 : -Math.PI / 2; c.vx = dir * c.vmax; c.vz = 0; c.w = 0; }
  }
}
function copCar(c, dt) {
  const tgt = G.inCar || ME;
  if (G.ph !== 'wanted') { c.thr = 0; c.st = 0; c.hb = true; c.kin = false; return; }
  if (!G.inCar) { // герой пешком: подъехать по полосе и высадить двоих
    const lane = c.z, dir = Math.sin(c.yaw) > 0 ? 1 : -1, dx = (ME.x - c.x) * dir;
    let want = c.out ? 0 : dx > 7 ? 18 : dx > -4 ? 0 : 18;
    c.v += clamp(want - c.v, -20 * dt, 8 * dt); c.x += dir * c.v * dt; c.z = lane; c.vx = dir * c.v; c.vz = 0; c.kin = true; c.yaw = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    if (!c.out && Math.abs(c.v) < .6 && dx < 8 && dx > -6) { c.out = true; for (const s of [-1, 1]) { const P = person({ shirt: '#2b4a7a', pants: '#1a2233', sleeves: true, hat: 'cop', badge: true, belt: true, shorts: false, hair: null, glasses: Math.random() < .5 }); R.city.add(P.g); R.cops.push({ P, x: c.x + s * 1.2, z: c.z + (ME.z < c.z ? -1.6 : 1.6), y: 0, yaw: 0, sp: 0, cd: rnd(1, 2), gun: G.stars >= 3 }); } snd('buzz'); }
    if (c.out && G.stars >= 3 && R.cops.filter(k => !k.down).length < 2) { c.reT = (c.reT || 0) + dt; if (c.reT > 9) { c.reT = 0; c.out = false; c.x = ME.x + (dir > 0 ? -55 : 55); c.v = 18; } }
    if (dir > 0 && c.x - ME.x > 60) c.x = ME.x - 50; if (dir < 0 && ME.x - c.x > 60) c.x = ME.x + 50;
  } else { // погоня
    c.kin = false; const want = Math.atan2(tgt.x - c.x, tgt.z - c.z), d = angD(c.yaw, want), dist = Math.hypot(tgt.x - c.x, tgt.z - c.z);
    c.thr = dist > 6 ? 1 : -.4; c.st = clamp(d * 2, -1, 1); c.hb = false;
    if (dist < 6.5 && Math.abs(G.inCar.v) < 1.8) { c.stopT += dt; if (c.stopT > .8) arrest(); } else c.stopT = 0;
  }
}
function stepCops(dt) { // копы: при 1–2 звёздах бегут вязать, с 3 звёзд держат дистанцию и стреляют
  for (const c of R.cops) {
    if (c.down) { c.down -= dt; ragStep(c, dt); if (c.down <= 0) { c.down = 0; c.P.rag = null; c.y = 0; } continue; }
    if (G.ph === 'arrest') { const bx = ME.x - Math.sin(ME.yaw) * .9, bz = ME.z - Math.cos(ME.yaw) * .9; c.x = lerp(c.x, bx + (R.cops.indexOf(c) ? .7 : 0), dt * 3); c.z = lerp(c.z, bz, dt * 3); c.yaw = Math.atan2(ME.x - c.x, ME.z - c.z); c.sp = 0; c.aim = 0; continue; }
    if (G.ph === 'dead') { c.sp = 0; c.aim = 0; c.yaw = Math.atan2(ME.x - c.x, ME.z - c.z); continue; }
    let tx = ME.x, tz = ME.z; if (G.inside) { tx = .75; tz = SH.z1 + 1.4; }
    const tgt = (NK && NK.g && !NK.down && Math.random() < .002 ? NK : null) || c.tgt || ME; c.tgt = tgt === ME ? null : tgt;
    const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz) || 1;
    c.yaw = Math.atan2((c.tgt ? c.tgt.x : tx) - c.x, (c.tgt ? c.tgt.z : tz) - c.z);
    const gun = G.stars >= 3 || c.gun; c.gun = gun;
    if (gun) {
      const want = d > 10 ? 5 : d < 5 ? -2.5 : 0; c.sp = Math.abs(want); c.x += dx / d * want * dt; c.z += dz / d * want * dt; c.aim = d < 16 ? 1 : 0;
      c.cd -= dt; if (c.cd <= 0 && d < 16 && !G.inCar && !G.inside) { c.cd = rnd(1.1, 2) ; c.shotT = .09; const T2 = c.tgt || ME, hitP = (T2 === ME ? (ME.sp > 3 ? .28 : .42) : .3) * (d > 10 ? .7 : 1); casing(c); const hitIt = Math.random() < hitP; const ox = hitIt ? 0 : rnd(-1.2, 1.2), oz = hitIt ? 0 : rnd(-1.2, 1.2); tracer(c, T2.x + ox, hitIt ? 1.2 : .2, T2.z + oz); snd('tap');
        if (hitIt) { if (T2 === ME) hurtMe(rnd(9, 15)); else partnerHit(); } else addFx('dust', T2.x + ox, .1, T2.z + oz, 3, '#cbb68a'); }
    } else { c.sp = d > 1 ? 5.3 : 0; c.x += dx / d * c.sp * dt; c.z += dz / d * c.sp * dt; c.aim = 0; if (d < 1.15 && G.ph === 'wanted') arrest(); }
    if (G.inside && d < 1 && G.ph === 'wanted') { G.inside = false; R.camS = null; ME.x = .75; ME.z = SH.z1 + 1; arrest(); }
  }
}
function copDown(c, dir) { c.down = 8; c.aim = 0; ragStart(c, Math.sin(dir) * 2.6, 2.4, Math.cos(dir) * 2.6); pop(tr('Офицер прилёг'), '#9fd0ff'); }
/* ---------- демо: чинит дом под музыку, потом идёт на дело ---------- */
function aiStep(dt) {
  const ai = G.ai, o = { mv: 0, turn: 0, thr: 0, st: 0 }; ai.t += dt;
  const go = (tx, tz, tol) => { const want = Math.atan2(tx - ME.x, tz - ME.z), d = angD(ME.yaw, want); o.turn = -clamp(d * 2.2, -1, 1); o.mv = Math.hypot(tx - ME.x, tz - ME.z) > (tol || .35) && Math.abs(d) < .8 ? 1 : 0; return o.mv === 0 && Math.abs(d) < .8; };
  if (G.inCar) { const c = G.inCar, lane = LANES[0]; o.thr = 1; o.st = clamp(-(lane - c.z) * .3 + angD(c.yaw, Math.PI / 2) * 1.2, -1, 1); return o; }
  if (G.ph === 'wanted') { const cop = R.cops.filter(c => !c.down).sort((a, b) => Math.hypot(a.x - ME.x, a.z - ME.z) - Math.hypot(b.x - ME.x, b.z - ME.z))[0];
    if (cop && G.stars >= 3 && Math.hypot(cop.x - ME.x, cop.z - ME.z) < 14) { ME.yaw += angD(ME.yaw, Math.atan2(cop.x - ME.x, cop.z - ME.z)) * Math.min(1, dt * 6); ME.aimK = Math.max(ME.aimK, .4); if (beat() === 2 && G.rel <= 0) shoot(); if (G.ammo === 0) reload(); return o; }
    go(ME.x + Math.sin(ai.t * .6) * 9, 6 + Math.cos(ai.t * .5) * 4, .5); o.mv = 1; return o; }
  if (ai.t > ai.crimeAt) {
    if (ai.crime === 'sell') { if (!G.stash && !ai.sold) G.stash = 2; const tg = R.peds.filter(p => p.mode === 'walk' && !p.beach && !(p.busy > 0)).sort((a, b) => Math.hypot(a.x - ME.x, a.z - ME.z) - Math.hypot(b.x - ME.x, b.z - ME.z))[0]; if (G.deal) return o; if (!G.stash) { ai.crime = 'car'; return o; } if (tg) { if (go(tg.x, tg.z, 1.3) || Math.hypot(tg.x - ME.x, tg.z - ME.z) < 1.6) { ai.sold = 1; useAct(); } } return o; }
    if (ai.crime === 'shot') { const tg = R.peds.filter(p => p.mode === 'walk' && !p.beach).sort((a, b) => Math.hypot(a.x - ME.x, a.z - ME.z) - Math.hypot(b.x - ME.x, b.z - ME.z))[0]; if (tg) { if (go(tg.x, Math.min(9.6, tg.z - 3), 2.5) || Math.hypot(tg.x - ME.x, tg.z - ME.z) < 4) { ME.yaw = Math.atan2(tg.x - ME.x, tg.z - ME.z); ME.aimK = Math.max(ME.aimK, .5); if (ME.aim > .8 && beat() === 2) shoot(); } } return o; }
    const c = R.cars.filter(c => !c.cop && c.z < 16).sort((a, b) => Math.abs(a.x - ME.x) - Math.abs(b.x - ME.x))[0];
    if (go(ME.x, 13.4, .3) || ME.z > 13) { if (c) { ME.yaw = -Math.PI / 2; const nc = nearCar(); if (nc && Math.abs(nc.v) < 1) enterCar(nc); } }
    return o;
  }
  const sp = R.spots.filter(s => s.st !== 'done').sort((a, b) => Math.hypot(a.c[0] - ME.x, a.c[2] - ME.z) - Math.hypot(b.c[0] - ME.x, b.c[2] - ME.z))[0];
  if (sp) { if (go(sp.c[0] + sp.n[0] * .85, sp.c[2] + sp.n[2] * .85, .3)) { if (ME.act <= 0 && beat() >= 1 && Math.random() < .6) act(); } }
  else go(Math.sin(ai.t * .3) * 5, 5, .5);
  return o;
}
/* ---------- суд и тюрьма ---------- */
const CHOICES = ['1 — Я вообще-то дом чинил', '2 — Это был не я, а мой брат-близнец', '3 — Можно позвонить маме?'], QUIPS = ['Дом подождёт.', 'У вас нет брата.', 'Мама уже в курсе.'];
function stepCourt(dt) {
  const t = G.phT;
  if (G.choice < 0 && t > 6) { if (G.play) { for (let i = 0; i < 3; i++) if (PRESS('Digit' + (i + 1))) G.choice = i; if (PRESS('KeyJ') || PRESS('Space') || PRESS('Mouse0')) G.choice = 0; if (t > 14) G.choice = 0; } else if (t > 7.5) G.choice = Math.random() * 3 | 0; if (G.choice >= 0) G.chT = t; }
  const J = R.judge; J.u = (G.choice >= 0 && t > G.chT + 2.5) ? (E.RB ? (E.RB.ph < .2 ? 1 : 0) : 0) : 0; if (J.u && !J.was) snd('thud'); J.was = J.u;
  if (G.choice >= 0 && t > G.chT + 7.5) { G.ph = 'jail'; G.phT = 0; G.fade = 1; ME.x = 0; ME.z = .4; ME.yaw = 0; jailStart(); msg(tr('Срок: 999 лет'), tr('Ну вот и всё.'), 3.5); }
}
function stepCell(dt, actK) {
  let mv = 0, turn = 0;
  if (G.play) { mv = (KEY('KeyW') || KEY('ArrowUp') ? 1 : 0) - (KEY('KeyS') || KEY('ArrowDown') ? .6 : 0); turn = (KEY('KeyD') || KEY('ArrowRight') ? 1 : 0) - (KEY('KeyA') || KEY('ArrowLeft') ? 1 : 0); }
  else { const k = Math.floor(G.phT / 5) % 3, tx = [-1, 1.2, 0][k], tz = [-.2, 0, 1.6][k], want = Math.atan2(tx - ME.x, tz - ME.z), d = angD(ME.yaw, want); turn = -clamp(d * 2, -1, 1); mv = Math.hypot(tx - ME.x, tz - ME.z) > .3 && Math.abs(d) < .8 ? 1 : 0; if (!mv && ME.act <= 0 && beat() === 2) actK = true; }
  ME.act = Math.max(0, ME.act - dt);
  if (actK && ME.act <= 0) {
    if (ME.z > 1.35) { G.appeals++; G.stamp = 2.2; snd('thud'); ME.act = .8; ME.actK = 'paper'; }
    else if (ME.x < -1.1 && ME.z < .3) { G.served += 3; G.fade = 1; pop('Zzz… +3', '#bcd'); ME.act = 1; ME.actK = 'sleep'; G.jpT = Math.max(G.jpT, 28); }
    else { const h = beat(); G.push += h ? 2 : 1; ME.act = .5; ME.actK = 'push'; pop(h ? tr('Отжимание ×2') : tr('Отжимание'), h ? '#ffe36a' : '#fff'); }
  }
  if (ME.act <= 0) { ME.yaw -= turn * 2.6 * dt; const spd = mv * 2.4; ME.sp = Math.abs(spd); ME.x = clamp(ME.x + Math.sin(ME.yaw) * spd * dt, -2.2, 2.2); ME.z = clamp(ME.z + Math.cos(ME.yaw) * spd * dt, -1.6, 1.85); if (ME.x < -1.35 && ME.z < .25) ME.x = -1.35; if (ME.x > 1.7 && ME.z < -1.15) ME.z = -1.15; } else ME.sp = 0;
  const gd = R.guard; gd.x = (gd.x === undefined ? -5 : gd.x); gd.dir = gd.dir || 1; gd.x += gd.dir * 1.1 * dt; if (Math.abs(gd.x) > 5.5) gd.dir *= -1; gd.g.position.set(gd.x, 0, 3.6); gd.g.rotation.y = gd.dir > 0 ? Math.PI / 2 : -Math.PI / 2; gd.pose = 'walk'; animP(gd, dt, 1.1);
}
/* ---------- физика: рэгдолл, гильзы, трассеры, машины ---------- */
const RAGJ = ['thL', 'thR', 'knL', 'knR', 'shL', 'shR', 'elL', 'elR', 'spine', 'neck'];
function ragStart(o, vx, vy, vz) { // простая «тряпичная кукла»: тело летит, кувыркается, конечности болтаются на пружинах
  const L = {}; for (const k of RAGJ) L[k] = [rnd(-.5, .5), rnd(-4, 4), rnd(-.4, .4), rnd(-4, 4)];
  o.P.rag = { vx, vy, vz, rx: 0, wx: -rnd(5, 9) * (Math.random() < .3 ? -1 : 1), rz: 0, wz: rnd(-3, 3), L, land: 0 }; o.y = o.y || 0;
}
function ragStep(o, dt) {
  const r = o.P.rag; if (!r) return;
  r.vy -= 9.8 * dt; o.x += r.vx * dt; o.z += r.vz * dt; o.y += r.vy * dt;
  const gnd = (o === ME && G.inside) ? IN.y : 0;
  if (o.y <= gnd) { o.y = gnd; if (r.vy < -2) { r.vy *= -.3; r.wx *= .5; for (const k in r.L) r.L[k][1] += rnd(-6, 6); if (r.land++ < 2) snd('thud'); } else r.vy = 0; const f = Math.exp(-6 * dt); r.vx *= f; r.vz *= f; }
  // кувырок: в воздухе крутится, на земле ложится на спину или живот
  if (o.y > gnd + .05) { r.rx += r.wx * dt; r.rz += r.wz * dt; }
  else { const tgt = Math.round((r.rx + Math.PI / 2) / Math.PI) * Math.PI - Math.PI / 2; r.wx += ((tgt - r.rx) * 40 - r.wx * 8) * dt; r.rx += r.wx * dt; r.rz = lerp(r.rz, 0, dt * 4); }
  for (const k in r.L) { const a = r.L[k], lim = k.startsWith('sh') ? 2.2 : k.startsWith('th') ? 1.2 : k.startsWith('kn') ? 1.4 : k.startsWith('el') ? 1.6 : .4, tgt = o.y > gnd + .05 ? Math.sin(G.t * 9 + lim) * lim * .6 : (k.startsWith('kn') || k.startsWith('el') ? .3 : 0) + (k.startsWith('sh') ? (k === 'shL' ? .4 : -.4) : 0);
    a[1] += ((tgt - a[0]) * 30 - a[1] * 5) * dt; a[0] = clamp(a[0] + a[1] * dt, -lim, lim); a[3] += ((k === 'shL' ? -1.1 : k === 'shR' ? 1.1 : 0) * 10 - a[2] * 10 - a[3] * 4) * dt; a[2] += a[3] * dt; }
  o.x = clamp(o.x, -75, 75); o.z = clamp(o.z, -11, 22.6);
}
function ragPose(o) { const r = o.P.rag; if (!r) return; o.P.pose = 'rag'; o.P.g.rotation.x = r.rx; o.P.g.rotation.z = r.rz; o.P.g.position.y = o.y + Math.abs(Math.sin(r.rx)) * .16; }
// гильзы, магазины, трассеры, пыль — общий пул
const FXL = [];
function fxClear() { for (const f of FXL) f.m.parent && f.m.parent.remove(f.m); FXL.length = 0; for (const f of R.fx) R.city.remove(f.m); R.fx = []; }
function casing(src) {
  const o = src || ME, P = o.P; if (!P || !P.toolO && o === ME) return;
  const m = mesh(GC.cas || (GC.cas = new T.CylinderGeometry(.012, .012, .045, 6)), M('#d8a83a', { metalness: .85, roughness: .3 }), false);
  const y = (o.y || 0) + 1.35, c = Math.cos(o.yaw), s = Math.sin(o.yaw);
  m.position.set(o.x + s * .45 - c * .12, y, o.z + c * .45 + s * .12); R.city.add(m);
  const sp = rnd(1.6, 2.4); FXL.push({ m, vx: -c * sp + s * rnd(-.3, .3), vy: rnd(2, 3), vz: s * sp + c * rnd(-.3, .3), wx: rnd(10, 25), wz: rnd(10, 25), t: 0, life: 14, cas: 1 });
  while (FXL.filter(f => f.cas).length > (E.lo ? 12 : 30)) { const i = FXL.findIndex(f => f.cas); R.city.remove(FXL[i].m); FXL.splice(i, 1); }
}
function magDrop() { const m = tool('mag'); m.position.set(ME.x + Math.sin(ME.yaw) * .35 + Math.cos(ME.yaw) * .15, 1.05, ME.z + Math.cos(ME.yaw) * .35 - Math.sin(ME.yaw) * .15); R.city.add(m); FXL.push({ m, vx: rnd(-.3, .3), vy: -.5, vz: rnd(-.3, .3), wx: rnd(2, 5), wz: rnd(1, 3), t: 0, life: 10, cas: 1 }); }
function tracer(o, x2, y2, z2) {
  const P = o.P; let x1 = o.x, y1 = (o.y || 0) + 1.35, z1 = o.z;
  if (P && P.toolO && P.toolO.userData.muzzle) { P.g.updateMatrixWorld(true); const v = P.toolO.userData.muzzle.getWorldPosition(new T.Vector3()); x1 = v.x; y1 = v.y; z1 = v.z; }
  const L = Math.hypot(x2 - x1, y2 - y1, z2 - z1), m = new T.Mesh(GC.trc || (GC.trc = new T.BoxGeometry(.025, .025, 1)), GC.trm || (GC.trm = new T.MeshBasicMaterial({ color: '#fff2a8', transparent: true, opacity: .9, blending: T.AdditiveBlending, depthWrite: false })));
  m.position.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2); m.scale.z = L; m.lookAt(x2, y2, z2); R.city.add(m); FXL.push({ m, t: 0, life: .07, tr: 1 });
}
function stepFx(dt) {
  for (let i = FXL.length; i--;) { const f = FXL[i]; f.t += dt;
    if (!f.tr) { const p = f.m.position; f.vy -= 9.8 * dt; p.x += f.vx * dt; p.y += f.vy * dt; p.z += f.vz * dt; f.m.rotation.x += f.wx * dt; f.m.rotation.z += f.wz * dt;
      const g = (G.inside && Math.abs(p.x) < 2.9 && p.z < SH.z1 && p.z > SH.z0) ? IN.y + .02 : p.z > 9.6 && p.z < 12.4 || p.z > 19.6 && p.z < 22.8 ? .18 : .02;
      if (p.y < g) { p.y = g; if (f.vy < -1) { f.vy *= -.35; f.vx *= .6; f.vz *= .6; f.wx *= .5; if (f.cas && Math.random() < .5 && !f.cl) { f.cl = 1; snd('tick'); } } else { f.vy = 0; f.vx *= .8; f.vz *= .8; f.wx *= .8; f.wz *= .8; } } }
    if (f.t > f.life) { f.m.parent && f.m.parent.remove(f.m); FXL.splice(i, 1); } }
  for (let i = R.fx.length; i--;) { const f = R.fx[i]; f.t += dt; if (!f.ng) f.vy -= 9 * dt; else f.m.scale.multiplyScalar(1 + dt * 1.5); f.m.position.x += f.vx * dt; f.m.position.y = Math.max(.02, f.m.position.y + f.vy * dt); f.m.position.z += f.vz * dt; if (f.t > f.life) { R.city.remove(f.m); R.fx.splice(i, 1); } }
}
/* машины: скорость — вектор; боковое сцепление (ручник = занос), поворот зависит от скорости, подвеска кренится, столкновения кругами */
function carPhys(c, dt) {
  const thr = c.thr || 0, st = c.st || 0, hb = !!c.hb, s = Math.sin(c.yaw), co = Math.cos(c.yaw);
  let vf = c.vx * s + c.vz * co, vl = c.vx * co - c.vz * s; const vf0 = vf;
  if (thr > 0) vf += (vf < 0 ? 16 : 12) * thr * dt; else if (thr < 0) vf -= (vf > 0 ? 18 : 6) * -thr * dt;
  vf -= vf * .22 * dt; if (hb) vf *= Math.max(0, 1 - 1.6 * dt); vf = clamp(vf, -7, c.cop ? 22 : 20);
  vl *= Math.exp(-(hb ? 1.4 : c.cop ? 10 : 8) * dt);
  c.steer = lerp(c.steer || 0, st, Math.min(1, dt * 6));
  const wt = c.steer * vf * .5 / 2.7 / (1 + Math.abs(vf) * .05) * (hb ? 1.6 : 1); c.w = lerp(c.w || 0, wt, Math.min(1, dt * 8)); c.yaw += c.w * dt;
  const s2 = Math.sin(c.yaw), c2 = Math.cos(c.yaw); c.vx = s2 * vf + c2 * vl; c.vz = c2 * vf - s2 * vl;
  c.x += c.vx * dt; c.z += c.vz * dt; c.v = vf;
  // подвеска: клевок при разгоне/торможении, крен в повороте, подпрыгивание после удара
  const ax = (vf - vf0) / Math.max(dt, 1e-3), lat = vf * c.w;
  c.pt += ((clamp(-ax * .006, -.07, .07)) - c.pt) * Math.min(1, dt * 7); c.rl += ((clamp(lat * .012, -.09, .09)) - c.rl) * Math.min(1, dt * 6);
  if (Math.abs(vl) > 3.2 && Math.abs(vf) > 4 && Math.random() < .5) addFx('smoke', c.x - s2 * 1.4, .2, c.z - c2 * 1.4, 1, '#e8e4dc');
}
function carsPhysics(dt) {
  for (const c of R.cars) { if (!c.kin) carPhys(c, dt); else { c.pt *= .9; c.rl *= .9; }
    if (c.x < -78 || c.x > 78 || c.z < -10.5 || c.z > 22.3) { c.x = clamp(c.x, -78, 78); c.z = clamp(c.z, -10.5, 22.3); c.vx *= -.3; c.vz *= -.3; c.bump = .6; }
    const m = 1.3; if (c.x > SH.x0 - m - .6 && c.x < SH.x1 + m + .6 && c.z > SH.z0 - m && c.z < SH.z1 + 2.4 + m) { const dl = c.x - (SH.x0 - m - .6), dr = SH.x1 + m + .6 - c.x, db = c.z - (SH.z0 - m), df = SH.z1 + 2.4 + m - c.z, mn = Math.min(dl, dr, db, df); if (mn === dl) c.x -= dl; else if (mn === dr) c.x += dr; else if (mn === db) c.z -= db; else c.z += df; c.vx *= -.3; c.vz *= -.3; c.bump = .8; snd('thud'); }
    c.bump = Math.max(0, (c.bump || 0) - dt * 2.5);
  }
  // столкновения машин: каждая — два круга по длине
  const cs = R.cars, P2 = c => { const s = Math.sin(c.yaw), co = Math.cos(c.yaw); return [[c.x + s * 1.15, c.z + co * 1.15], [c.x - s * 1.15, c.z - co * 1.15]]; };
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
    const a = cs[i], b = cs[j]; if (Math.abs(a.x - b.x) > 5 || Math.abs(a.z - b.z) > 5) continue;
    for (const pa of P2(a)) for (const pb of P2(b)) { const dx = pb[0] - pa[0], dz = pb[1] - pa[1], d = Math.hypot(dx, dz); if (d >= 1.85 || d < 1e-4) continue;
      const nx = dx / d, nz = dz / d, ov = 1.85 - d; a.x -= nx * ov / 2; a.z -= nz * ov / 2; b.x += nx * ov / 2; b.z += nz * ov / 2;
      const rv = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz; if (rv < 0) { const jv = -(1.35) * rv / 2; a.vx -= jv * nx; a.vz -= jv * nz; b.vx += jv * nx; b.vz += jv * nz; const tq = clamp(-rv * .12, 0, 2); a.w += rnd(-tq, tq); b.w += rnd(-tq, tq); a.bump = b.bump = clamp(-rv * .12, .2, 1);
        if (-rv > 2.5) { snd('thud'); addFx('spark', (pa[0] + pb[0]) / 2, .7, (pa[1] + pb[1]) / 2, 5, '#ffd27a'); for (const k of [a, b]) if (k.civ && !k.cop) k.hit = 4; if ((a === G.inCar && b.cop) || (b === G.inCar && a.cop)) wanted(1, 'car'); } }
    }
  }
  // машина сбивает людей и котов (коты успевают отпрыгнуть)
  for (const c of cs) { const sp = Math.hypot(c.vx, c.vz); if (sp < 3) continue;
    for (const p of R.peds) if (p.mode !== 'down' && Math.hypot(p.x - c.x, p.z - c.z) < 1.5) { knock(p, Math.atan2(c.vx, c.vz), sp); if (c === G.inCar) wanted(1, 'car'); }
    for (const k of R.cops) if (!k.down && Math.hypot(k.x - c.x, k.z - c.z) < 1.5 && c === G.inCar) { copDown(k, Math.atan2(c.vx, c.vz)); wanted(1, 'cop'); }
    if (c !== G.inCar && !G.inCar && G.ph !== 'arrest' && G.ph !== 'dead' && !G.inside && Math.hypot(ME.x - c.x, ME.z - c.z) < 1.4) { if (G.play) hurtMe(sp * 1.5); if (G.ph !== 'dead') { G.hurt = .6; c.vx *= .3; c.vz *= .3; ME.x += Math.cos(c.yaw) * .9; } }
  }
}
/* ---------- Ника (подруга героя), коты, грядка, продажа, телек ---------- */
let NK = null;
const NK_HOME = ['Милый, вон там ещё доска отвалилась.', 'Красиво красишь! Почти ровно.', 'Может, просто переедем?', 'Я крашу, ты стучишь. Команда!', 'Котик! Смотри, котик!'];
const NK_FIGHT = ['Я прикрою!', 'Опять ты за своё!', 'Пригнись!', 'Заводи машину!'];
function partnerReset() {
  if (!NK) { const P = person({ skin: '#c98e64', shirt: '#ff4fa3', pants: '#2a2a3a', shorts: true, sleeves: false, hair: '#2a1a12', pony: true, glasses: false, hat: null }); R.city.add(P.g); NK = { P, inCarTry, outCar }; }
  Object.assign(NK, { x: 2.2, z: 4.6, y: 0, yaw: Math.PI, sp: 0, mode: 'follow', down: 0, cd: 1, lineT: rnd(6, 10), inCar: null, inside: false, act: 0, shotT: 0, fled: 0, said: 0 });
  NK.P.rag = null; NK.P.g.visible = true;
}
function inCarTry(c) { if (NK && !NK.down && Math.hypot(NK.x - ME.x, NK.z - ME.z) < 9) { NK.inCar = c; NK.P.g.visible = false; say(tr('Ника'), 'Я с тобой!', 2); } }
function outCar(c) { if (!NK || !NK.inCar) return; NK.inCar = null; NK.P.g.visible = true; NK.x = c.x + Math.cos(c.yaw) * 1.6; NK.z = c.z - Math.sin(c.yaw) * 1.6; }
function partnerHit() { if (!NK || NK.down) return; NK.down = 4.5; ragStart(NK, rnd(-1, 1), 2, rnd(-1, 1)); say(tr('Ника'), 'Ай! Я в норме!', 2); }
function stepPartner(dt) {
  const N = NK; if (!N) return; N.act = Math.max(0, N.act - dt); N.shotT = Math.max(0, N.shotT - dt); N.lineT -= dt;
  if (N.inCar) { N.x = N.inCar.x; N.z = N.inCar.z; if (!G.inCar) outCar(N.inCar); return; }
  if (N.down) { N.down -= dt; ragStep(N, dt); if (N.down <= 0) { N.down = 0; N.P.rag = null; N.y = 0; } return; }
  if (G.ph === 'arrest') { if (!N.fled) { N.fled = 1; say(tr('Ника'), 'Я найму адвоката!', 3); } const a = Math.atan2(N.x - ME.x, N.z - ME.z); N.yaw = a; N.sp = 5; N.x += Math.sin(a) * 5 * dt; N.z += Math.cos(a) * 5 * dt; N.mode = 'flee'; return; }
  if (G.ph === 'dead') { N.sp = 0; N.yaw = Math.atan2(ME.x - N.x, ME.z - N.z); if (!N.said) { N.said = 1; say(tr('Ника'), 'Неееет!', 3); } return; }
  // вслед за героем внутрь лачуги и обратно
  if (G.inside !== N.inside) { N.goT = (N.goT || 0) + dt; if (N.goT > .8) { N.goT = 0; N.inside = G.inside; if (N.inside) { N.x = .75; N.z = -.4; } else { N.x = 1.6; N.z = SH.z1 + 1.4; } } }
  N.y = N.inside ? IN.y : 0;
  let tx = ME.x - Math.sin(ME.yaw) * 1.4 + Math.cos(ME.yaw) * 1.1, tz = ME.z - Math.cos(ME.yaw) * 1.4 - Math.sin(ME.yaw) * 1.1;
  // помогает: пока герой чинит доски, она красит стену
  const ps = G.ph === 'home' && !N.inside ? R.spots.find(s => s.k === 'paint' && s.st !== 'done') : null;
  if (ps && (G.t % 40) > 20) { tx = ps.c[0] + ps.n[0] * .85; tz = ps.c[2] + ps.n[2] * .85; }
  if (G.sit && N.inside) { tx = -2.35; tz = -1.75; }
  let cop = null, cd = 15; if (G.ph === 'wanted') for (const c of R.cops) if (!c.down) { const d = Math.hypot(c.x - N.x, c.z - N.z); if (d < cd) { cd = d; cop = c; } }
  N.aim = !!cop; N.paint = false; N.sitting = false;
  const dx = tx - N.x, dz = tz - N.z, d = Math.hypot(dx, dz);
  if (cop) { N.yaw = Math.atan2(cop.x - N.x, cop.z - N.z); N.sp = 0; N.cd -= dt; if (N.cd <= 0 && beat() >= 1) { N.cd = rnd(1.1, 1.8); N.shotT = .09; casing(N); const hit = Math.random() < .45; tracer(N, cop.x + (hit ? 0 : rnd(-1, 1)), hit ? 1.2 : .2, cop.z + (hit ? 0 : rnd(-1, 1))); snd('tap'); if (hit) { copDown(cop, N.yaw); wanted(1, 'cop'); } }
    if (N.lineT < 0) { N.lineT = rnd(7, 11); say(tr('Ника'), pick(NK_FIGHT)); } }
  else if (d > .25) { const exact = (G.sit && N.inside) || (ps && (G.t % 40) > 20), v = d > 4 ? 5 : d > (exact ? .2 : 1.2) ? 2.6 : 0; N.sp = v; if (v) { N.yaw = Math.atan2(dx, dz); let nx = N.x + Math.sin(N.yaw) * v * dt, nz = N.z + Math.cos(N.yaw) * v * dt; if (!N.inside) { const m = .35; if (nx > SH.x0 - m && nx < SH.x1 + m && nz > SH.z0 - m && nz < SH.z1 + m) { nx = N.x; nz = N.z; N.x += (N.x < 0 ? -1 : 1) * dt * 2; } } else { nx = clamp(nx, IN.x0, IN.x1); nz = clamp(nz, IN.z0, IN.z1); } N.x = nx; N.z = nz; } }
  if (!cop && (d <= .25 || (N.sp === 0 && d < 1.3))) { N.sp = 0; if (G.sit && N.inside && d < .5) { N.sitting = true; N.yaw = Math.PI / 2; N.x = tx; N.z = tz; } else if (ps && (G.t % 40) > 20 && d < .5) { N.yaw = Math.atan2(-ps.n[0], -ps.n[2]); N.paint = true; N.cd -= dt; if (N.cd <= 0) { N.cd = 1.5; paintStroke(ps, false); if (ps.pr >= 1 && ps.st !== 'done') { ps.st = 'done'; G.money += 20; pop(tr('Ника докрасила') + ' +$20', '#ff9ad0'); } } } else N.yaw = lerp(N.yaw, Math.atan2(ME.x - N.x, ME.z - N.z), dt * 3); }
  if (N.lineT < 0 && G.ph === 'home') { N.lineT = rnd(14, 22); say(tr('Ника'), pick(NK_HOME)); }
}
function syncPartner(dt) {
  const N = NK; if (!N) return; const P = N.P;
  if (N.inCar) return; P.g.visible = !(N.fled && G.ph === 'arrest' && G.phT > 3);
  P.g.position.set(N.x, N.y, N.z); P.g.rotation.y = N.yaw;
  let tl = null;
  if (P.rag) { ragPose(N); animP(P, dt, 0); ragPose(N); setTool(P, null); return; }
  if (N.aim) { P.pose = 'aim'; P.u = N.shotT > 0 ? 1 : 0; tl = 'gun'; } else if (N.paint) { P.pose = 'paint'; P.u = (G.t * 1.3) % 1; tl = 'brush'; } else if (N.sitting) P.pose = 'sit'; else P.pose = N.sp > 3 ? 'run' : N.sp > .1 ? 'walk' : 'idle';
  setTool(P, tl); animP(P, dt, N.sp); if (N.sitting) P.g.position.y = N.y + .02;
  if (P.pose === 'idle' && (E.A || {}).playing && G.ph === 'home') { const ph = ((E.RB || {}).ph || 0) * TAU; P.J.hips.position.y += Math.max(0, Math.sin(ph)) * .04; P.J.spine.rotation.z = Math.sin(ph / 2) * .1; P.J.shL.rotation.z = -.3 - Math.max(0, Math.sin(ph)) * .4; P.J.shR.rotation.z = .3 + Math.max(0, Math.sin(ph)) * .4; }
}
/* коты: гуляют, сидят, умываются, удирают от машин и бегущих; J рядом — погладить */
function catsReset() {
  if (!R.catsL) { R.catsL = []; const cols = ['#e8913a', '#2a2622', '#f2efe8', '#8a8a90', '#c8a27a']; for (let i = 0; i < (E.lo ? 3 : 5); i++) { const C = catModel(cols[i % cols.length]); R.city.add(C.g); R.catsL.push({ C }); } }
  for (const k of R.catsL) Object.assign(k, { x: rnd(-25, 25), z: pick([rnd(-6, 6), rnd(9.8, 12.2), rnd(19.8, 22.4)]), yaw: rnd(0, TAU), mode: 'sit', t: rnd(1, 4), sp: 0, tx: 0, tz: 0 });
  for (const k of R.catsL) if (k.x > SH.x0 - 1 && k.x < SH.x1 + 1 && k.z > SH.z0 - 1 && k.z < SH.z1 + 3) k.x += 8;
}
function nearCat() { if (!R.catsL) return null; return R.catsL.find(k => Math.hypot(k.x - ME.x, k.z - ME.z) < 1.3 && k.mode !== 'flee') || null; }
function stepCats(dt) {
  if (!R.catsL) return;
  for (const k of R.catsL) {
    k.t -= dt; let danger = null;
    if (!G.inside && Math.hypot(ME.x - k.x, ME.z - k.z) < 3 && (ME.sp > 3.5 || ME.shotT > 0)) danger = ME;
    for (const c of R.cars) if (Math.hypot(c.vx, c.vz) > 3 && Math.hypot(c.x - k.x, c.z - k.z) < 4.5) danger = c;
    if (danger && k.mode !== 'flee') { k.mode = 'flee'; k.t = 1.6; k.yaw = Math.atan2(k.x - danger.x, k.z - danger.z) + rnd(-.5, .5); k.jump = .35; }
    if (k.mode === 'flee') { k.sp = 4.5; if (k.t <= 0) { k.mode = 'sit'; k.t = rnd(2, 5); } }
    else if (k.mode === 'walk') { const dx = k.tx - k.x, dz = k.tz - k.z, d = Math.hypot(dx, dz); k.yaw += angD(k.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 4); k.sp = .7; if (d < .3 || k.t <= 0) { k.mode = Math.random() < .3 ? 'lick' : 'sit'; k.t = rnd(3, 7); } }
    else { k.sp = 0; if (k.t <= 0) { k.mode = 'walk'; k.t = 9; k.tx = clamp(k.x + rnd(-6, 6), -40, 40); k.tz = k.z < 8 ? clamp(k.z + rnd(-4, 4), -9, 7) : k.z < 16 ? rnd(9.9, 12.1) : rnd(19.9, 22.4); } }
    k.x += Math.sin(k.yaw) * k.sp * dt; k.z += Math.cos(k.yaw) * k.sp * dt; k.x = clamp(k.x, -70, 70); k.z = clamp(k.z, -10.5, 22.5);
    if (k.x > SH.x0 - .3 && k.x < SH.x1 + .3 && k.z > SH.z0 - .3 && k.z < SH.z1 + .3) { k.x += k.x < 0 ? -dt * 3 : dt * 3; }
    // поза
    const C = k.C, y = (k.z > 9.6 && k.z < 12.4) || (k.z > 19.6 && k.z < 22.8) ? .16 : 0; k.jump = Math.max(0, (k.jump || 0) - dt);
    C.g.position.set(k.x, y + Math.sin(k.jump / .35 * Math.PI) * .35, k.z); C.g.rotation.y = k.yaw;
    const ph = G.t * (k.sp > 2 ? 14 : 7), mv = k.sp > .1;
    C.legs.forEach((l, i) => { l.rotation.x = mv ? Math.sin(ph + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * (k.sp > 2 ? .9 : .5) : 0; });
    const sit = k.mode === 'sit' || k.mode === 'lick' || k.mode === 'pet'; C.body.rotation.x = Math.PI / 2 - (sit ? .55 : 0); C.body.position.y = sit ? .3 : .26; C.legs[2].rotation.x = C.legs[3].rotation.x = sit ? -1.2 : C.legs[2].rotation.x; C.head.position.y = sit ? .5 : .36; C.head.position.z = sit ? .2 : .24;
    C.head.rotation.x = k.mode === 'lick' ? .5 + Math.sin(G.t * 9) * .15 : 0; C.head.rotation.y = k.mode === 'pet' ? Math.sin(G.t * 3) * .3 : 0;
    C.tail.forEach((t, i) => { t.rotation.x = (i === 0 ? -.9 : -.25) + (k.sp > 2 ? -.3 : 0); t.rotation.z = Math.sin(G.t * (k.mode === 'pet' ? 6 : 2) + i * .8) * .25; });
    if (k.mode === 'pet' && k.t <= 0) { k.mode = 'sit'; k.t = rnd(2, 4); }
  }
}
/* грядка в лачуге: посадить → поливать → собрать; растёт быстрее под музыку */
function nearPot() { if (!G.inside) return null; let b = null, bd = 1; for (const q of R.pots) { const d = Math.hypot(q.x - ME.x, (q.z + .55) - ME.z); if (d < bd) { bd = d; b = q; } } return b; }
function stepGrow(dt) {
  if (!R.pots) return; const A = E.A || {};
  for (const q of R.pots) {
    if (q.st === 1 && q.water > 0) { q.gr += dt / 30 * (1 + (A.playing ? .5 + (A.bass || 0) : 0)); q.water -= dt / 25; if (q.gr >= 1) { q.st = 2; q.gr = 1; if (G.inside) pop(tr('Урожай готов'), '#9dff7a'); } }
    q.pl.visible = q.st > 0; const k = .12 + q.gr * .88; q.pl.scale.set(k, k, k); q.pl.rotation.y += dt * (q.st === 2 ? .3 : 0);
    q.soil.material = q.water > 0 ? R.wetM : q.soil.userData.dry;
  }
}
function useAct() { // J/E: всё, что не ремонт
  if (G.inside) {
    if (ME.x < -1.5 && ME.z > -3.3 && ME.z < -1.1) { G.sit = true; ME.x = -2.35; ME.z = -2.55; ME.yaw = Math.PI / 2; R.camS = null; snd('plop'); return true; }
    if (!G.bat && Math.hypot(ME.x - 1.55, ME.z - .05) < 1) { G.bat = true; pop(tr('Бита с собой'), '#ffd27a'); snd('tap'); return true; }
    const q = nearPot(); if (q) { ME.yaw = Math.PI;
      if (q.st === 0) { q.st = 1; q.gr = 0; q.water = 0; ME.act = .5; ME.actK = 'plant'; pop(tr('Посадил'), '#9dff7a'); snd('plop'); }
      else if (q.st === 1) { q.water = 1; ME.act = .6; ME.actK = 'water'; pop(tr('Полил'), '#7fd8ff'); snd('plop'); }
      else { q.st = 0; q.gr = 0; G.stash += 3; ME.act = .5; ME.actK = 'plant'; pop(tr('+3 пакетика'), '#9dff7a'); snd('tap'); }
      return true; }
    return false;
  }
  if (G.deal && G.deal.st === 'snitch' && Math.hypot(G.deal.p.x - ME.x, G.deal.p.z - ME.z) < 2.4) {
    if (G.bat) { const p = G.deal.p; ME.act = .45; ME.actK = 'swing'; ME.yaw = Math.atan2(p.x - ME.x, p.z - ME.z); snd('thud'); p.mode = 'panic'; p.panic = 9; p.yaw = Math.atan2(p.x - ME.x, p.z - ME.z); p.phone = 0; bub(p, 'Всё-всё, я ничего не видел!', 2.5); pop(tr('Испугался и убежал'), '#ffd27a'); G.deal = null; return true; }
    pop(tr('Нужна бита! Она в лачуге'), '#ff9a9a'); return true;
  }
  if (nearSpot()) return false;
  const cat = nearCat(); if (cat) { cat.mode = 'pet'; cat.t = 2.5; pop(tr('Мур-р'), '#ffb3d9'); snd('plop'); return true; }
  if (G.stash <= 0 && G.ph === 'home') { const p = nearBuyer(); if (p) { talkTo(p); return true; } }
  if (G.stash > 0 && !G.deal && G.ph === 'home' || G.stash > 0 && !G.deal && G.ph === 'wanted') { const p = nearBuyer(); if (p) { G.deal = { p, t: 0, st: 'talk' }; p.mode = 'deal'; p.yaw = Math.atan2(ME.x - p.x, ME.z - p.z); ME.yaw = Math.atan2(p.x - ME.x, p.z - ME.z); say(tr('Ты'), 'Есть кое-что для души. Интересует?', 2); return true; } }
  return false;
}
function nearBuyer() { let b = null, bd = 2; for (const p of R.peds) { if (p.mode !== 'walk' || p.act === 'hands') continue; const d = Math.hypot(p.x - ME.x, p.z - ME.z); if (d < bd) { bd = d; b = p; } } return b; }
function stepDeal(dt) {
  const D = G.deal; if (!D) return; D.t += dt; const p = D.p;
  if (p.mode === 'down' || G.ph === 'arrest' || G.ph === 'dead') { G.deal = null; return; }
  if (D.st === 'talk' && D.t > 1.4) {
    if (p.law) { D.st = 'snitch'; D.t = 0; p.mode = 'snitch'; p.phone = 1; bub(p, 'Не, я тебя ментам сдам!', 2.5); snd('buzz'); }
    else if (Math.random() < .2) { bub(p, pick(['Не, я на ЗОЖ.', 'Мне мама не разрешает.', 'Я только чай пью.']), 2); p.mode = 'walk'; G.deal = null; }
    else { G.stash--; G.money += 25; ME.act = .6; ME.actK = 'give'; pop('+$25', '#7dff8a'); bub(p, pick(['Респект, брат.', 'Под музычку самое то.', 'Я тебя не видел.']), 2); p.mode = 'walk'; snd('tap'); G.deal = null;
      let seen = false; for (const c of R.cops) if (!c.down && Math.hypot(c.x - ME.x, c.z - ME.z) < 16) seen = true; for (const c of R.cars) if (c.cop && Math.hypot(c.x - ME.x, c.z - ME.z) < 20) seen = true;
      if (seen) { msg(tr('Коп всё видел'), '', 2); wanted(1, 'sell'); } }
  } else if (D.st === 'snitch') { p.yaw = Math.atan2(ME.x - p.x, ME.z - p.z); if (D.t > 5) { p.mode = 'walk'; p.phone = 0; G.deal = null; msg(tr('Тебя сдали'), tr('Алло, полиция?'), 2.5); wanted(2, 'sell'); } }
}
/* телевизор: 4 канала, J — переключить */
const TVCH = ['Новости', 'Музыка', 'Мультики', 'Погода'];
function tvNext() { G.tvCh = (G.tvCh + 1) % TVCH.length; snd('click'); }
function standUp() { G.sit = false; ME.x = -1.4; ME.z = -2.4; ME.yaw = Math.PI / 2; R.camS = null; }
function drawTV(dt) {
  const c = TX.tvc, g = c.getContext('2d'), w = c.width, h = c.height, t = G.t, A = E.A || {}, ch = G.tvCh;
  if (ch === 0) { g.fillStyle = '#1b2a5a'; g.fillRect(0, 0, w, h); g.fillStyle = '#d33'; g.fillRect(0, h - 30, w, 30); g.fillStyle = '#f2c9a0'; g.beginPath(); g.arc(w * .3, h * .45, 22, 0, TAU); g.fill(); g.fillStyle = '#223'; g.fillRect(w * .3 - 30, h * .45 + 20, 60, 40);
    g.fillStyle = '#fff'; g.font = 'bold 15px sans-serif'; const news = G.stars ? tr('РОЗЫСК: мужчина в красной кепке') : pick([0]) === 0 && [tr('Местный житель снова чинит лачугу'), tr('Котов на пляже стало больше'), tr('К ночи обещают шторм')][Math.floor(t / 6) % 3]; const tw = g.measureText(news).width; g.fillText(news, w - ((t * 60) % (w + tw)), h - 10);
    g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif'; g.fillText(tr('НОВОСТИ'), w * .58, 30); }
  else if (ch === 1) { g.fillStyle = '#120820'; g.fillRect(0, 0, w, h); const n = 24, lv = A.playing ? A : null; for (let i = 0; i < n; i++) { const v = lv ? Math.max(.05, ((lv.bass || 0) * (1 - i / n) + (lv.beatEnv || 0) * .5) * (.6 + .4 * Math.sin(t * 6 + i))) : .1 + .05 * Math.sin(t * 3 + i); const bh = v * h * .9; g.fillStyle = `hsl(${(i * 12 + t * 40) % 360},90%,60%)`; g.fillRect(i * w / n + 1, h - bh, w / n - 2, bh); } }
  else if (ch === 2) { g.fillStyle = '#7fd3ff'; g.fillRect(0, 0, w, h); g.fillStyle = '#5bc25b'; g.fillRect(0, h * .75, w, h * .25); const bx = (t * 70) % (w + 40) - 20, by = h * .75 - Math.abs(Math.sin(t * 4)) * 50; g.fillStyle = '#ff5ea0'; g.beginPath(); g.arc(bx, by - 10, 10, 0, TAU); g.fill(); g.fillStyle = '#e8913a'; g.fillRect(bx - 60, h * .75 - 18, 26, 14); g.beginPath(); g.arc(bx - 34, h * .75 - 20, 8, 0, TAU); g.fill(); }
  else { g.fillStyle = '#2a6fd1'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif'; g.fillText(tr('ПОГОДА'), 10, 22); if (G.storm > 0) { g.fillStyle = '#ccd'; g.beginPath(); g.arc(w / 2, h / 2, 28, 0, TAU); g.fill(); g.fillStyle = '#ffd23f'; g.beginPath(); g.moveTo(w / 2, h / 2 + 10); g.lineTo(w / 2 - 12, h / 2 + 40); g.lineTo(w / 2 + 6, h / 2 + 30); g.fill(); } else { g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(w / 2, h / 2 + 6, 26 + Math.sin(t * 3) * 3, 0, TAU); g.fill(); } g.fillStyle = '#fff'; g.font = 'bold 22px sans-serif'; g.fillText('+31°', w - 70, h - 18); }
  if (Math.random() < .05) { g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, Math.random() * h, w, 3); }
  TX.tv.needsUpdate = true;
  if (R.tvL) R.tvL.color.setHSL(((t * .1) + ch * .25) % 1, .5, .7);
}
/* ---------- прохожие живут: болтают парами, звонят, танцуют под музыку, здороваются, поднимают руки под прицелом ---------- */
const CHATS = [['Видел, опять кто-то лачугу чинит?', 'Да он её каждый день чинит.'], ['Слышал этот трек?', 'Качает!'], ['Где тут тако?', 'Через дорогу, у пальмы.'], ['Котов стало больше.', 'И это прекрасно.'], ['Шторм опять обещают.', 'Опять?!'], ['Я на пляж.', 'Крем не забудь!'], ['Ты в мотеле живёшь?', 'Я в мотеле работаю. И живу.']];
const PHONE = ['Да, мам… Да, ем.', 'Алло? Алло?! Тут музыка!', 'Нет, я не на пляже. Я на пляже.', 'Перезвоню.'];
const GREET = ['Привет, сосед!', 'Как лачуга?', 'Классная кепка!', 'Отличный денёк, да?', 'Музыка огонь, кстати.', 'О, это ты!'];
const TALK = ['Говорят, у моря есть лачуга. Её вечно ломает шторм.', 'Я тут работаю. Ничего не делать.', 'Не подходи близко, я сгорел на солнце.', 'Однажды я видел копа без пончика.', 'Ты слушал новый альбом? Я — нет.', 'В баре сегодня караоке. Не ходи.', 'Мой кот умнее меня. И богаче.'];
function bub(o, txt, d) { if (!o) return; o.bub = { txt: tr(txt), t: d || 2.8 }; }
function say(who, txt, d) { const o = who === tr('Ника') ? NK : who === tr('Ты') ? ME : null; if (o) bub(o, txt, d); else G.say = { who, txt: tr(txt), t: d || 3 }; }
function pedLife(p, dt) { // вызывается для идущих прохожих
  p.lifeT = (p.lifeT === undefined ? rnd(3, 12) : p.lifeT) - dt; p.greetCD = Math.max(0, (p.greetCD || 0) - dt);
  if (p.busy > 0) { p.busy -= dt; if (p.act === 'chat' && p.buddy) { p.yaw = Math.atan2(p.buddy.x - p.x, p.buddy.z - p.z); p.cl = (p.cl || 0) - dt; if (p.cl <= 0 && p.lead) { p.cl = 3; const pr = p.pair, i = p.li = ((p.li || 0) + 1); bub(i % 2 ? p : p.buddy, pr[(i + 1) % 2], 2.6); } }
    else if (p.act === 'talk' || p.act === 'hands') p.yaw = lerp(p.yaw, Math.atan2(ME.x - p.x, ME.z - p.z), dt * 5);
    if (p.busy <= 0) { p.act = null; p.buddy = null; p.yaw = Math.random() < .5 ? Math.PI / 2 : -Math.PI / 2; p.lifeT = rnd(8, 18); }
    return true; }
  // под прицелом — руки вверх
  if (ME.aim > .5 && !G.inCar) { const dx = p.x - ME.x, dz = p.z - ME.z, f = dx * Math.sin(ME.yaw) + dz * Math.cos(ME.yaw), sd = Math.abs(dx * Math.cos(ME.yaw) - dz * Math.sin(ME.yaw)); if (f > 0 && f < 12 && sd < 1.5) { p.act = 'hands'; p.busy = 2.5; bub(p, pick(['Не стреляй!', 'Эй-эй-эй!', 'Я просто мимо шёл!']), 2); return true; } }
  // здоровается, когда проходишь рядом
  if (!G.inCar && !G.inside && p.greetCD <= 0 && Math.hypot(ME.x - p.x, ME.z - p.z) < 2.2) { p.greetCD = 25; bub(p, G.stars ? pick(['Это же тот самый!', 'Ой, а ты не в розыске?']) : pick(GREET), 2.4); p.look = 2; }
  if (p.lifeT > 0) return false;
  p.lifeT = rnd(10, 20);
  const bud = !p.beach && R.peds.find(o => o !== p && o.mode === 'walk' && !(o.busy > 0) && Math.hypot(o.x - p.x, o.z - p.z) < 3.5);
  if (bud) { const pr = pick(CHATS); for (const [a, b] of [[p, bud], [bud, p]]) { a.act = 'chat'; a.busy = 9; a.buddy = b; a.pair = pr; a.li = 0; a.cl = .2; a.lead = a === p; } bub(p, pr[0], 2.6); return true; }
  const r = Math.random();
  if (r < .3) { p.act = 'phone'; p.busy = 6; bub(p, pick(PHONE), 3); return true; }
  if (r < .55 && (E.A || {}).playing) { p.act = 'dance'; p.busy = 7; if (Math.random() < .4) bub(p, pick(['Мой трек!', 'О-о-о!', 'Вот это бит!']), 2); return true; }
  return false;
}
function talkTo(p) { p.act = 'talk'; p.busy = 5; p.yaw = Math.atan2(ME.x - p.x, ME.z - p.z); ME.yaw = Math.atan2(p.x - ME.x, p.z - ME.z); bub(p, pick(TALK), 4); setTimeout(() => bub(ME, pick(['Ага.', 'Понятно.', 'Сильно.', 'Ну ты даёшь.']), 2), 2200); }
function stepBubs(dt) { for (const o of [ME, NK, ...R.peds, ...R.cops]) if (o && o.bub) { o.bub.t -= dt; if (o.bub.t <= 0) o.bub = null; } if (G.say) { G.say.t -= dt; if (G.say.t <= 0) G.say = null; } }
function pedAnim(p) { // жесты поверх позы
  const J = p.P.J, t = G.t + p.P.ph;
  if (p.act === 'chat' || p.act === 'talk') { J.shR.rotation.x = -.7 + Math.sin(t * 3) * .35; J.elR.rotation.x = -1 + Math.sin(t * 4) * .3; J.shL.rotation.x = Math.sin(t * 2.3) * .2 - .2; J.neck.rotation.x = Math.sin(t * 2) * .08; }
  else if (p.act === 'phone') { J.shR.rotation.x = -2.2; J.elR.rotation.x = -2.2; J.shR.rotation.z = .3; J.neck.rotation.z = .2; J.spine.rotation.y = Math.sin(t) * .2; }
  else if (p.act === 'dance') { const ph = ((E.RB || {}).ph || 0) * TAU; J.hips.position.y += Math.max(0, Math.sin(ph)) * .06; J.spine.rotation.z = Math.sin(ph / 2) * .2; J.shL.rotation.x = J.shR.rotation.x = -2.4 + Math.sin(ph) * .4; J.shL.rotation.z = -.4; J.shR.rotation.z = .4; J.thL.rotation.x = Math.max(0, Math.sin(ph / 2)) * -.5; J.knL.rotation.x = Math.max(0, Math.sin(ph / 2)) * .8; p.P.g.rotation.y += Math.sin(ph / 4) * .4; }
  if (p.look > 0) { const a = angD(p.yaw, Math.atan2(ME.x - p.x, ME.z - p.z)); J.neck.rotation.y = clamp(a, -1, 1); }
}
/* ---------- тюрьма: камера → прогулка во дворе → обед → камера; сокамерники, задира Шкаф и драки ---------- */
const BIGO = { big: 1.3, hair: null, beard: '#8a4a22', skin: '#e3b089', shirt: '#ff8a1f', pants: '#ff8a1f', sleeves: false, shorts: false, glasses: false, hat: null };
const INM = [
  ['Дед', ['Я тут с тех пор, как музыка была на кассетах.', 'Апелляцию подавал 400 раз. Ответ всегда один.']],
  ['Профессор', ['Совет: не спорь со Шкафом до обеда.', 'Отжимания — лучшая философия.']],
  ['Кузя', ['Говорят, отсюда можно сбежать через вентиляцию. Врут.', 'Ложку не потеряй. Ложкой тут копают. Шучу. Или нет.']],
  ['Барабанщик', ['Меня посадили за громкую музыку в три ночи. Хорошую музыку!', 'Отбивай ритм ложкой — время идёт быстрее.']],
  ['Тихий', ['…', 'Я тоже чинил лачугу.']],
  ['Сёрфер', ['Скучаю по волнам. Тут только волны каши.', 'Ты тот, с лачугой? Уважаю.']]
];
const BIG_BAD = ['Эй, плотник! Прибей мне полочку.', 'Что, лачугу не дочинил? Теперь моя камера — твоя лачуга.', 'Компот сюда давай.', 'Я тут главный по отжиманиям.', 'Чего уставился?', 'Ты храпишь как перфоратор.', 'Новенький, в очереди ты за мной. Всегда.'];
const BIG_OK = ['Ладно, плотник, уважаю.', 'Компот твой. Сегодня.', 'Если что — я рядом.'];
const JPH = { cell: ['Камера', 30, 8], yard: ['Прогулка', 45, 24], meal: ['Обед', 26, 14] };
function buildYard() {
  const S = R.yard = new T.Scene(), lo = E.lo; S.background = new T.Color('#9cc8e8'); S.fog = new T.Fog('#9cc8e8', 30, 70);
  S.add(new T.HemisphereLight('#dfefff', '#6a6458', 1.5));
  const sun = new T.DirectionalLight('#fff0d8', 2.6); sun.position.set(-8, 16, 6); S.add(sun); if (!lo) { sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17 }); sun.shadow.normalBias = .03; }
  const cm = new T.MeshStandardMaterial({ map: TX.concrete, roughness: .95 }), cmf = new T.MeshStandardMaterial({ map: TX.concrete, roughness: .95, color: '#c9c4b8' });
  const fl = mesh(new T.PlaneGeometry(32, 24), cmf); fl.rotation.x = -Math.PI / 2; S.add(fl);
  for (const [w, d, x, z] of [[32, .5, 0, -12], [32, .5, 0, 12], [.5, 24, -16, 0], [.5, 24, 16, 0]]) box(w, 5, d, cm, x, 2.5, z, S);
  // колючая проволока по верху стен
  const tg = new T.TorusGeometry(.28, .025, 4, 12), wm = M('#9aa0a6', { metalness: .8, roughness: .35 }), nw = lo ? 60 : 150, wire = new T.InstancedMesh(tg, wm, nw), dm = new T.Object3D();
  for (let i = 0; i < nw; i++) { const k = i / nw * 4, side = Math.floor(k), u = k - side; let x, z, ry; if (side === 0) { x = -16 + u * 32; z = -12; ry = 0; } else if (side === 1) { x = 16; z = -12 + u * 24; ry = Math.PI / 2; } else if (side === 2) { x = 16 - u * 32; z = 12; ry = 0; } else { x = -16; z = 12 - u * 24; ry = Math.PI / 2; } dm.position.set(x, 5.25, z); dm.rotation.set(0, ry, 0); dm.updateMatrix(); wire.setMatrixAt(i, dm.matrix); }
  S.add(wire);
  // разметка, баскетбол, турник, скамья со штангой
  box(9, .01, 7, M('#c25a3a', { roughness: .9 }), 10.5, .01, -7, S); const hp = mesh(cyl(.08, .08, 3.2, 8), M('#333')); hp.position.set(10.5, 1.6, -11.3); S.add(hp); box(1.3, .9, .06, M('#f4f4f4'), 10.5, 3.1, -11.1, S); const ring = mesh(new T.TorusGeometry(.24, .02, 6, 16), M('#ff5a1a')); ring.rotation.x = Math.PI / 2; ring.position.set(10.5, 2.85, -10.75); S.add(ring); R.hoop = ring.position.clone();
  const ball = mesh(sgeo(), M('#e8762a', { roughness: .6 })); ball.scale.setScalar(.12); S.add(ball); R.ball = { m: ball, x: 9, y: .12, z: -6, vx: 0, vy: 0, vz: 0, held: null };
  const bm = M('#2a2b30', { metalness: .6 }); box(.35, .45, 1.4, M('#3a3f4a'), -6, .23, -7, S); for (const z of [-7.8, -6.2]) box(.06, 1.2, .06, bm, -6, .6, z, S); const bar = mesh(cyl(.025, .025, 1.9, 8), bm); bar.rotation.x = Math.PI / 2; bar.position.set(-6, 1.2, -7); S.add(bar); for (const z of [-7.85, -6.15]) { const pl = mesh(cyl(.22, .22, .06, 14), M('#1a1a1a')); pl.rotation.x = Math.PI / 2; pl.position.set(-6, 1.2, z); S.add(pl); }
  for (const x of [-10, -8.6]) box(.08, 2.6, .08, bm, x, 1.3, -9, S); const pb = mesh(cyl(.025, .025, 1.5, 6), bm); pb.rotation.z = Math.PI / 2; pb.position.set(-9.3, 2.55, -9); S.add(pb);
  // столовая под навесом: столы, лавки, раздача с паром
  const aw = box(26, .12, 7, M('#7d8a96', { metalness: .3 }), 0, 3.4, 8.3, S); aw.castShadow = !lo; for (const x of [-12, -4, 4, 12]) box(.15, 3.4, .15, bm, x, 1.7, 5, S);
  const tm = M('#8a8f96', { metalness: .5, roughness: .4 }); R.seats = [];
  for (const x of [-8, 0, 8]) { box(5, .08, 1.1, tm, x, .78, 7, S); for (const z of [6.2, 7.8]) box(5, .06, .35, tm, x, .45, z, S); for (const [a, b] of [[-2.2, 6.6], [2.2, 6.6], [-2.2, 7.4], [2.2, 7.4]]) box(.06, .76, .06, tm, x + a, .38, b, S); for (let i = -2; i <= 2; i++) R.seats.push([x + i, 6.15]); }
  box(10, 1, .8, M('#b9bec5', { metalness: .5 }), -8, .5, 11.2, S); for (let i = 0; i < 4; i++) { const p = mesh(cyl(.3, .3, .35, 14), M('#c9ced4', { metalness: .8, roughness: .3 })); p.position.set(-11.5 + i * 2.2, 1.18, 11.2); S.add(p); }
  R.trays = []; for (const [x] of R.seats) { const t = box(.4, .03, .3, M('#5a7a5a'), x, .84, 6.75, S); t.visible = false; R.trays.push(t); }
  // вышка охраны с прожектором, дверь в корпус
  const tw = new T.Group(); tw.position.set(-14, 0, -10); S.add(tw); for (const [x, z] of [[-.8, -.8], [.8, -.8], [-.8, .8], [.8, .8]]) box(.15, 6, .15, bm, x, 3, z, tw); box(2.2, .15, 2.2, M('#555'), 0, 6, 0, tw); box(2.2, 1.2, 2.2, M('#7a7f88'), 0, 6.7, 0, tw); box(2.4, .15, 2.4, M('#444'), 0, 7.35, 0, tw);
  box(2.2, 3, .2, M('#4a5866', { metalness: .4 }), 0, 1.5, -11.75, S); box(3, .5, .3, M('#c8b03a'), 0, 3.4, -11.7, S);
  // люди
  R.inm = INM.slice(0, lo ? 4 : 6).map(([n, l], i) => { const P = person({ shirt: '#ff8a1f', pants: '#ff8a1f', sleeves: Math.random() < .5, shorts: false, hat: i === 5 ? null : Math.random() < .3 ? 'cap' : null, hatCol: '#ff8a1f', glasses: i === 1 }); S.add(P.g); return { P, n, l, x: 0, z: 0, y: 0, yaw: 0, sp: 0, act: 'walk', t: 0, li: 0, bub: null }; });
  const bg = person(BIGO); S.add(bg.g); R.bigY = { P: bg, x: 0, z: 0, y: 0, yaw: 0, sp: 0, bub: null };
  const gd = person({ shirt: '#2b4a7a', pants: '#1a2233', sleeves: true, hat: 'cop', badge: true, belt: true, shorts: false, hair: null }); S.add(gd.g); R.guardY = { P: gd, x: 0, z: -9, yaw: 0, dir: 1 };
  const me = person({ skin: '#e0b08a', shirt: '#ff8a1f', pants: '#ff8a1f', sleeves: true, shorts: false, hair: '#3a2a1a' }); S.add(me.g); R.meYard = me;
  const bb = new T.Group(); for (const z of [-.5, .5]) { const pl = mesh(cyl(.13, .13, .05, 12), M('#1a1a1a')); pl.rotation.x = Math.PI / 2; pl.position.z = z; bb.add(pl); } const br = mesh(cyl(.015, .015, 1.2, 6), bm); br.rotation.x = Math.PI / 2; bb.add(br); bb.visible = false; me.J.slotR.add(bb); R.barbell = bb;
}
function jailStart() { G.jp = 'cell'; G.jpT = 0; G.respect = 0; G.fight = null; G.bigQ = 0; G.rep = 0; G.lifts = 0; G.hoops = 0; G.ate = 0; R.ball.held = null; }
function jailGo(ph) {
  G.jp = ph; G.jpT = 0; G.fade = 1; ME.y = 0; R.meYard.rag = null; R.bigY.P.rag = null; R.bigY.y = 0; G.fight = null; ME.act = 0; ME.sp = 0; R.camJY = null; R.ball.held = null; G.seat = null; G.ate = 0;
  if (ph === 'cell') { ME.x = 0; ME.z = .4; ME.yaw = 0; G.served += 1; msg(tr('Отбой'), tr('Назад в камеру'), 2); }
  else if (ph === 'yard') { ME.x = 0; ME.z = -9.5; ME.yaw = 0; msg(tr('Прогулка!'), tr('Все во двор'), 2.2); const pos = [[9, -6, 'hoop'], [10.5, -4, 'hoop'], [-6, -7.9, 'lift'], [-3, 2, 'chat'], [-2, 2.6, 'chat'], [4, -2, 'walk']]; R.inm.forEach((m, i) => { m.x = pos[i][0]; m.z = pos[i][1]; m.act = pos[i][2]; m.t = rnd(0, 3); m.yaw = rnd(0, TAU); }); const B = R.bigY; B.x = -4; B.z = -3; B.q = rnd(4, 7); }
  else { msg(tr('Обед!'), tr('Каша по расписанию'), 2.2); ME.x = 0; ME.z = 3.5; ME.yaw = 0; R.inm.forEach((m, i) => { const s = R.seats[(i * 3 + 1) % R.seats.length]; m.x = s[0]; m.z = s[1]; m.act = 'eat'; m.yaw = 0; }); R.trays.forEach((t, i) => t.visible = i % 3 === 1 || i === 7); const B = R.bigY; B.x = 3; B.z = 4.5; B.q = rnd(6, 9); }
}
function stepJail(dt, actK) {
  G.served += dt / 6; drawTally(G.served); if (!G.jp) jailStart(); G.jpT += dt; G.respect = Math.max(0, (G.respect || 0) - dt);
  const ph = JPH[G.jp], dur = G.play ? ph[1] : ph[2];
  if (!G.play && G.phT > 60) { const m = G.money; reset(false); G.money = m; return; }
  if (!G.fight && G.jpT > dur) { jailGo(G.jp === 'cell' ? 'yard' : G.jp === 'yard' ? 'meal' : 'cell'); return; }
  for (const o of [ME, R.bigY, R.bigC, ...R.inm]) if (o && o.bub) { o.bub.t -= dt; if (o.bub.t <= 0) o.bub = null; }
  if (G.jp === 'cell') { stepCell(dt, actK); const bc = R.bigC; bc.q = (bc.q || 6) - dt; if (bc.q <= 0) { bc.q = rnd(8, 12); bub(bc, G.respect > 0 ? pick(BIG_OK) : pick(BIG_BAD), 3); } return; }
  if (G.fight) return stepFight(dt);
  // двор / столовая: ходим, болтаем, качаемся, кидаем мяч, едим
  let mv = 0, turn = 0, useK = PRESS('KeyE') || PRESS('KeyF');
  if (G.play) { mv = (KEY('KeyW') || KEY('ArrowUp') ? 1 : 0) - (KEY('KeyS') || KEY('ArrowDown') ? .6 : 0); turn = (KEY('KeyD') || KEY('ArrowRight') ? 1 : 0) - (KEY('KeyA') || KEY('ArrowLeft') ? 1 : 0); }
  else { const o = yardAI(dt); mv = o.mv; turn = o.turn; actK = o.act; }
  ME.act = Math.max(0, ME.act - dt);
  if ((actK || useK) && ME.act <= 0) yardAct();
  if (G.seat) { ME.sp = 0; if (mv > 0 && G.play) { G.seat = null; ME.z -= .6; } }
  else if (ME.act <= 0 || ME.actK === 'walkL') { ME.yaw -= turn * 2.6 * dt; const spd = mv * 3.2; ME.sp = Math.abs(spd); ME.x = clamp(ME.x + Math.sin(ME.yaw) * spd * dt, -15.3, 15.3); ME.z = clamp(ME.z + Math.cos(ME.yaw) * spd * dt, -11.3, 10.4); if (ME.z > 5.6 && ME.z < 8.4) for (const x of [-8, 0, 8]) if (Math.abs(ME.x - x) < 2.8) ME.z = ME.z < 7 ? 5.6 : 8.4; } else ME.sp = 0;
  stepInmates(dt); stepBall(dt);
  // Шкаф: ходит следом, подкалывает; на третьей подколке или на обеде — драка
  const B = R.bigY, d = Math.hypot(ME.x - B.x, ME.z - B.z); B.q -= dt;
  if (G.respect > 0) { if (d > 3) { B.yaw = Math.atan2(ME.x - B.x, ME.z - B.z); B.sp = 1.5; } else B.sp = 0; if (B.q <= 0) { B.q = rnd(9, 13); bub(B, pick(BIG_OK), 3); } }
  else { const want = d > 2.4; B.yaw = Math.atan2(ME.x - B.x, ME.z - B.z); B.sp = want ? 2.2 : 0;
    if (B.q <= 0 && d < 5) { B.q = rnd(5, 8); G.bigQ++; bub(B, G.jp === 'meal' && G.seat ? 'Компот сюда давай.' : pick(BIG_BAD), 2.8); if (G.bigQ >= 3 || (G.jp === 'meal' && G.seat && G.ate > 1)) fightStart(); } }
  B.x += Math.sin(B.yaw) * B.sp * dt; B.z += Math.cos(B.yaw) * B.sp * dt; B.x = clamp(B.x, -15, 15); B.z = clamp(B.z, -11, 10.3);
  const gd = R.guardY; gd.x += gd.dir * 1.2 * dt; if (Math.abs(gd.x) > 12) gd.dir *= -1; gd.yaw = gd.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
}
function stepInmates(dt) {
  R.inm.forEach((m, i) => { m.t -= dt;
    if (G.jp === 'meal') { m.sp = 0; m.yaw = 0; if (m.t <= 0) { m.t = rnd(4, 9); if (Math.random() < .5) bub(m, pick(['Каша. Опять.', 'Передай соль.', 'Вкусно? Нет.', 'Шкаф опять компот отжал.']), 2.5); } return; }
    if (m.act === 'walk') { m.sp = 1.2; m.yaw += dt * .25; }
    else if (m.act === 'chat') { const o = R.inm[i ^ 1] || R.inm[0]; m.sp = 0; m.yaw = Math.atan2(o.x - m.x, o.z - m.z); if (m.t <= 0) { m.t = rnd(4, 7); bub(m, pick(['Слышал, новенький — плотник.', 'Скоро обед.', 'Шкаф сегодня злой.', 'Говорят, на воле шторм.']), 2.6); } }
    else if (m.act === 'lift') { m.sp = 0; m.yaw = Math.PI / 2; }
    else if (m.act === 'hoop') { m.sp = 0; if (m.t <= 0) { m.t = rnd(3, 6); if (!R.ball.held && Math.hypot(R.ball.x - m.x, R.ball.z - m.z) < 6) { m.x = R.ball.x; m.z = R.ball.z + .3; throwBall(m, Math.random() < .5); } } }
    m.x += Math.sin(m.yaw) * m.sp * dt; m.z += Math.cos(m.yaw) * m.sp * dt; m.x = clamp(m.x, -15, 15); m.z = clamp(m.z, -11, 4.5);
    if (Math.hypot(ME.x - m.x, ME.z - m.z) < 2 && !m.bub && Math.random() < dt * .3) bub(m, pick(['Здорово.', 'Чего надо?', 'Не шуми.']), 2); });
}
function nearInm() { let b = null, bd = 1.8; for (const m of R.inm) { const d = Math.hypot(m.x - ME.x, m.z - ME.z); if (d < bd) { bd = d; b = m; } } return b; }
function yardHint() {
  if (G.jp === 'meal') return G.seat ? tr('J — есть кашу') : tr('J — сесть за стол');
  if (Math.hypot(ME.x + 6, ME.z + 7) < 1.6) return tr('J — жать штангу (в долю ×2)');
  if (Math.hypot(ME.x - R.ball.x, ME.z - R.ball.z) < 1.4 || R.ball.held === ME) return R.ball.held === ME ? tr('J — бросок (в долю — точно)') : tr('J — взять мяч');
  const m = nearInm(); if (m) return tr('J — поговорить') + ': ' + tr(m.n); return '';
}
function yardAct() {
  if (G.jp === 'meal') { if (!G.seat) { let b = null, bd = 9; R.seats.forEach((s, i) => { const d = Math.hypot(s[0] - ME.x, s[1] - ME.z); if (d < bd && !R.inm.some(m => Math.hypot(m.x - s[0], m.z - s[1]) < .4)) { bd = d; b = i; } }); if (b !== null) { G.seat = b; ME.x = R.seats[b][0]; ME.z = R.seats[b][1]; ME.yaw = 0; R.trays[b].visible = true; } } else { G.ate++; ME.act = .5; ME.actK = 'eat'; pop(beat() === 2 ? tr('Каша в долю!') : tr('Каша'), '#f4e8c0'); snd('plop'); } return; }
  if (Math.hypot(ME.x + 6, ME.z + 7) < 1.6) { ME.x = -6; ME.z = -6.2; ME.yaw = Math.PI; const h = beat(); G.lifts += h === 2 ? 2 : 1; ME.act = .5; ME.actK = 'lift'; pop(h === 2 ? tr('Сила +2') : tr('Сила +1'), h === 2 ? '#ffe36a' : '#fff'); snd('thud'); return; }
  if (R.ball.held === ME) { throwBall(ME, beat() === 2 || Math.random() < .35); return; }
  if (Math.hypot(ME.x - R.ball.x, ME.z - R.ball.z) < 1.4 && !R.ball.held) { R.ball.held = ME; snd('tap'); return; }
  const m = nearInm(); if (m) { m.li = (m.li + 1) % m.l.length; bub(m, m.l[m.li], 4); ME.yaw = Math.atan2(m.x - ME.x, m.z - ME.z); m.yaw = Math.atan2(ME.x - m.x, ME.z - m.z); }
}
function throwBall(o, good) { const b = R.ball, h = R.hoop, dx = h.x - o.x, dz = h.z - o.z, d = Math.hypot(dx, dz), t = .5 + d * .08; b.held = null; b.x = o.x; b.z = o.z; b.y = 1.9; b.vx = dx / t + (good ? 0 : rnd(-1, 1)); b.vz = dz / t + (good ? 0 : rnd(-1, 1)); b.vy = (h.y - 1.9) / t + 4.9 * t; b.shot = o; b.good = good; snd('tap'); }
function stepBall(dt) { const b = R.ball;
  if (b.held) { const o = b.held, P = o === ME ? R.meYard : o.P; b.x = o.x + Math.sin(o.yaw) * .4; b.z = o.z + Math.cos(o.yaw) * .4; b.y = .5 + Math.abs(Math.sin(G.t * 7)) * .55; }
  else { b.vy -= 9.8 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (b.y < .12) { b.y = .12; b.vy = Math.abs(b.vy) > 1 ? -b.vy * .6 : 0; b.vx *= .8; b.vz *= .8; } if (Math.abs(b.x) > 15.5) b.vx *= -.6; if (b.z < -11.6) { b.z = -11.6; b.vz *= -.6; } if (b.z > 4.5) { b.z = 4.5; b.vz *= -.6; } b.x = clamp(b.x, -15.5, 15.5);
    if (b.shot && b.vy < 0 && Math.hypot(b.x - R.hoop.x, b.z - R.hoop.z) < .3 && Math.abs(b.y - R.hoop.y) < .25) { if (b.good) { b.vx = b.vz = 0; if (b.shot === ME) { G.hoops++; pop(tr('Чисто!') + ' +2', '#ffe36a'); } } else { b.vx = -b.vx * .5; b.vz = -b.vz * .5 + 1; } b.shot = null; } }
  b.m.position.set(b.x, b.y, b.z); b.m.rotation.x += dt * 5; }
// драка со Шкафом: J — удар (в долю вдвое сильнее), K — блок; замах видно заранее
function fightStart() { G.fight = { t: 0, bhp: 100, php: 100, st: 'idle', bt: 1.2, side: 1, msg: 0 }; const f = G.fight; f.cx = clamp((ME.x + R.bigY.x) / 2, -11, 11); f.cz = clamp((ME.z + R.bigY.z) / 2, -7, 2); f.ca = Math.atan2(R.bigY.x - ME.x, R.bigY.z - ME.z) + Math.PI / 2; if (Math.cos(f.ca) < 0) f.ca += Math.PI; G.seat = null; msg(tr('Драка!'), tr('J — удар, K — блок'), 2); snd('buzz'); R.inm.forEach((m, i) => { const a = f.ca + Math.PI + (i / Math.max(1, R.inm.length - 1) - .5) * 2.6; m.fx = f.cx + Math.sin(a) * 3.3; m.fz = f.cz + Math.cos(a) * 3.3; }); }
function stepFight(dt) {
  const F = G.fight, B = R.bigY; F.t += dt;
  const ang = F.ca - Math.PI / 2; ME.x = lerp(ME.x, F.cx - Math.sin(ang) * 1.05, dt * 4); ME.z = lerp(ME.z, F.cz - Math.cos(ang) * 1.05, dt * 4); B.x = lerp(B.x, F.cx + Math.sin(ang) * 1.05, dt * 4); B.z = lerp(B.z, F.cz + Math.cos(ang) * 1.05, dt * 4); ME.yaw = ang; B.yaw = ang + Math.PI; ME.sp = B.sp = 0;
  R.inm.forEach(m => { m.x = lerp(m.x, m.fx, dt * 2); m.z = lerp(m.z, m.fz, dt * 2); m.yaw = Math.atan2(F.cx - m.x, F.cz - m.z); m.t -= dt; if (m.t <= 0) { m.t = rnd(2, 4); bub(m, pick(['Драка!', 'Давай!', 'Ого!', 'Держись, плотник!']), 1.6); } });
  if (F.over) { F.over -= dt; if (F.over <= 0) { const won = F.won; G.fight = null; if (won) { G.respect = 150; G.bigQ = 0; bub(B, pick(BIG_OK), 3); B.P.rag = null; B.y = 0; } else { R.meYard.rag = null; ME.y = 0; G.served += 7; jailGo('cell'); msg(tr('Очнулся в медпункте'), tr('+7 дней'), 3); } } else { if (F.won) ragStep(B, dt); else ragStep(MEY(), dt); } return; }
  let punch, block;
  if (G.play) { punch = PRESS('KeyJ') || PRESS('Space') || PRESS('Mouse0'); block = KEY('KeyK') || KEY('Mouse2') || KEY('ControlLeft'); }
  else { punch = beat() >= 1 && Math.random() < .5 && F.st !== 'wind'; block = F.st === 'wind' && F.bt < .45 && Math.random() < .85 || F.st === 'hit'; }
  F.block = block; ME.act = Math.max(0, ME.act - dt);
  if (punch && ME.act <= 0 && !block) { ME.act = .28; ME.actK = 'punch'; F.side = -F.side; const h = beat(); let dmg = h === 2 ? 14 : h === 1 ? 9 : 6; if (F.st === 'block') { dmg = 2; pop(tr('Блок'), '#ccc'); } else if (F.st === 'stun') dmg *= 1.5; F.bhp -= dmg; snd('thud'); if (h === 2) pop(tr('В долю!'), '#ffe36a'); if (F.st === 'idle' && Math.random() < .25) { F.st = 'block'; F.bt = .9; } }
  F.bt -= dt;
  if (F.bt <= 0) { if (F.st === 'idle' || F.st === 'block' || F.st === 'stun') { F.st = 'wind'; F.bt = .7; bub(B, '!', .7); } else if (F.st === 'wind') { F.st = 'hit'; F.bt = .25; if (block) { F.st = 'stun'; F.bt = 1.1; pop(tr('Блок!'), '#9fd0ff'); snd('tap'); } else { F.php -= 16; G.hurt = .6; snd('thud'); } } else { F.st = 'idle'; F.bt = rnd(.7, 1.5); } }
  if (F.bhp <= 0) { F.over = 3; F.won = true; ragStart(B, Math.sin(ang) * 2.5, 2.5, Math.cos(ang) * 2.5); msg(tr('Шкаф лёг'), tr('Уважуха'), 2.5); G.rep++; }
  else if (F.php <= 0) { F.over = 2.5; F.won = false; ragStart(MEY(), -Math.sin(ang) * 2.5, 2.5, -Math.cos(ang) * 2.5); msg(tr('Нокаут'), '', 2); }
}
const MEY = () => { const o = { P: R.meYard }; Object.defineProperties(o, { x: { get: () => ME.x, set: v => ME.x = v }, z: { get: () => ME.z, set: v => ME.z = v }, y: { get: () => ME.y || 0, set: v => ME.y = v } }); return o; };
// демо: камера → двор (мяч, штанга, разговор, драка) → обед
function yardAI(dt) {
  const o = { mv: 0, turn: 0, act: false }, go = (tx, tz) => { const w = Math.atan2(tx - ME.x, tz - ME.z), d = angD(ME.yaw, w); o.turn = -clamp(d * 2.2, -1, 1); const far = Math.hypot(tx - ME.x, tz - ME.z) > .9; o.mv = far && Math.abs(d) < .8 ? 1 : 0; return !far; };
  if (G.jp === 'meal') { if (!G.seat) { if (go(0, 6.15)) o.act = true; } else if (ME.act <= 0 && beat() >= 1) o.act = true; return o; }
  const k = Math.floor(G.jpT / 7) % 3;
  if (k === 0) { if (go(-6, -6.2) && ME.act <= 0 && beat() >= 1) o.act = true; }
  else if (k === 1) { if (R.ball.held === ME) { if (go(10.5, -7.5) && beat() >= 1) o.act = true; } else if (go(R.ball.x, R.ball.z)) o.act = true; }
  else { const m = R.inm[2] || R.inm[0]; if (go(m.x, m.z) && !m.bub) o.act = true; }
  return o;
}
function camYard(dt) {
  const cam = R.cam; cam.fov = 58; let px, py, pz, lx, ly, lz;
  if (G.fight) { const F2 = G.fight, cx = F2.cx, cz = F2.cz, a = F2.ca; px = cx + Math.sin(a) * 5.4; pz = cz + Math.cos(a) * 5.4; py = 2.4; lx = cx; ly = 1.25; lz = cz; }
  else if (G.seat !== null && G.seat !== undefined) { px = ME.x + 1.6; py = 2.1; pz = ME.z - 2.4; lx = ME.x; ly = .9; lz = ME.z + .6; }
  else { px = ME.x - Math.sin(ME.yaw) * 4.4; pz = ME.z - Math.cos(ME.yaw) * 4.4; py = 2.4; lx = ME.x + Math.sin(ME.yaw) * 2; ly = 1.3; lz = ME.z + Math.cos(ME.yaw) * 2; px = clamp(px, -15.4, 15.4); pz = clamp(pz, -11.4, 11.4); }
  const s = R.camJY || (R.camJY = { x: px, y: py, z: pz, lx, ly, lz }), k = Math.min(1, dt * 5); s.x = lerp(s.x, px, k); s.y = lerp(s.y, py, k); s.z = lerp(s.z, pz, k); s.lx = lerp(s.lx, lx, k); s.ly = lerp(s.ly, ly, k); s.lz = lerp(s.lz, lz, k);
  const sh = G.hurt > 0 ? G.hurt * .08 : 0; cam.position.set(s.x + rnd(-sh, sh), s.y, s.z); cam.lookAt(s.lx, s.ly, s.lz);
  // позы
  const me = R.meYard, F = G.fight; me.g.position.set(ME.x, ME.y || 0, ME.z); me.g.rotation.y = ME.yaw;
  if (me.rag) { me.pose = 'rag'; } else if (F) { me.pose = ME.act > 0 && ME.actK === 'punch' ? 'punch' : F.block ? 'block' : 'guard'; me.u = 1 - ME.act / .28; me.side = F.side; }
  else if (G.seat !== null && G.seat !== undefined) { me.pose = 'sit'; } else if (ME.act > 0 && ME.actK === 'lift') { me.pose = 'hands'; } else me.pose = ME.sp > .1 ? 'walk' : 'idle';
  animP(me, dt, ME.sp); if (me.rag) ragPose(MEY());
  if (me.pose === 'sit') { me.g.position.y = 0; if (ME.act > 0) { me.J.shR.rotation.x = -1.3 - Math.sin(ME.act * 12) * .3; me.J.elR.rotation.x = -1.6; } }
  if (me.pose === 'hands') { const k2 = Math.sin((1 - ME.act / .5) * Math.PI); me.J.elL.rotation.x = me.J.elR.rotation.x = -k2 * 1.4; }
  R.barbell.visible = me.pose === 'hands'; if (R.barbell.visible) { R.barbell.rotation.set(0, 0, Math.PI / 2); R.barbell.position.set(-.24, 0, 0); }
  const B = R.bigY, bp = B.P; bp.g.position.set(B.x, B.y || 0, B.z); bp.g.rotation.y = B.yaw;
  if (bp.rag) bp.pose = 'rag'; else if (F) { bp.pose = F.st === 'wind' ? 'swing' : F.st === 'hit' ? 'punch' : F.st === 'block' ? 'block' : F.st === 'stun' ? 'idle' : 'guard'; bp.u = F.st === 'wind' ? 0 : 1 - F.bt / .25; bp.side = 1; } else bp.pose = B.sp > .1 ? 'walk' : 'idle';
  animP(bp, dt, B.sp); if (bp.rag) ragPose(B); if (F && F.st === 'stun') { bp.J.neck.rotation.x = .5; bp.J.spine.rotation.x = .3; }
  for (const m of R.inm) { m.P.g.position.set(m.x, 0, m.z); m.P.g.rotation.y = m.yaw; m.P.pose = G.jp === 'meal' && !F ? 'sit' : m.sp > .1 || (F && Math.hypot(m.x - m.fx, m.z - m.fz) > .3) ? 'walk' : F ? 'idle' : m.act === 'lift' ? 'hands' : 'idle'; animP(m.P, dt, m.sp || (F ? 2 : 0));
    if (F && m.P.pose === 'idle') { m.P.J.shL.rotation.x = m.P.J.shR.rotation.x = -2.6 + Math.sin(G.t * 8 + m.x) * .3; } if (m.act === 'lift' && m.P.pose === 'hands') { const k2 = Math.max(0, Math.sin(G.t * 2.5 + m.x)); m.P.J.elL.rotation.x = m.P.J.elR.rotation.x = -k2 * 1.4; }
    if (m.act === 'hoop' && !F && G.jp === 'yard') { m.P.J.shR.rotation.x = -.8 + Math.abs(Math.sin(G.t * 7)) * .3; } if (G.jp === 'meal' && !F) { m.P.J.shR.rotation.x = -1.2 - Math.max(0, Math.sin(G.t * 3 + m.x)) * .4; m.P.J.elR.rotation.x = -1.5; } }
  const gd = R.guardY; gd.P.g.position.set(gd.x, 0, -9.6); gd.P.g.rotation.y = gd.yaw; gd.P.pose = 'walk'; animP(gd.P, dt, 1.2);
}
function hudJail(x, W, H, s) {
  const ph = JPH[G.jp || 'cell'], left = Math.max(0, Math.ceil((G.play ? ph[1] : ph[2]) - (G.jpT || 0)));
  txt(x, tr(ph[0]) + (G.fight ? '' : ' · ' + tr('ещё {0} с').replace('{0}', left)), 8 * s, 48 * s, 8.5 * s, '#ffd27a', 'left');
  if (G.respect > 0) txt(x, tr('Шкаф тебя уважает'), 8 * s, 59 * s, 8 * s, '#9dff7a', 'left');
  if (G.fight) { const F = G.fight, bw = W * .32; for (const [v, lab, X, al] of [[F.php, tr('Ты'), 10 * s, 'left'], [F.bhp, tr('Шкаф'), W - 10 * s - bw, 'right']]) { x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(X, 66 * s, bw, 8 * s); x.fillStyle = lab === tr('Ты') ? '#5dff7a' : '#ff6a4a'; const w = bw * clamp(v / 100, 0, 1); x.fillRect(al === 'left' ? X : X + bw - w, 66 * s, w, 8 * s); txt(x, lab, al === 'left' ? X : X + bw, 82 * s, 9 * s, '#fff', al); }
    if (G.play) txt(x, tr('J — удар (в долю ×2), K — блок'), W / 2, H - 11 * s, 9 * s, '#fff'); }
  else if (G.play && G.jp !== 'cell') { const h = yardHint(); if (h) txt(x, h, W / 2, H - 11 * s, 9 * s, '#fff'); }
  // облачка над головами
  const v = tmpV || (tmpV = new T.Vector3()), list = G.jp === 'cell' ? [[R.bigC, -1.95, 2.2, -1.2]] : [[R.bigY], ...R.inm.map(m => [m])], it = [];
  for (const [o, ox, oy, oz] of list) { if (!o || !o.bub) continue; const X0 = ox !== undefined ? ox : o.x, Z0 = ox !== undefined ? oz : o.z, Y0 = ox !== undefined ? oy : (o === R.bigY ? 2.65 : 2.15);
    v.set(X0, Y0, Z0).project(R.cam); if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) continue; const big = o === R.bigY || o === R.bigC;
    it.push({ X: (v.x + 1) / 2 * W, Y: (1 - v.y) / 2 * H, txt: (big ? tr('Шкаф') + ': ' : o.n ? tr(o.n) + ': ' : '') + o.bub.txt, a: Math.min(1, o.bub.t * 3), d: big ? 0 : Math.hypot(X0 - R.cam.position.x, Z0 - R.cam.position.z), col: big ? '#ffe2d0' : '#fff' }); }
  bubDraw(x, W, s, it);
}

/* ---------- кадр: позы, камера, рендер ---------- */
const V3 = () => new T.Vector3();
let tmpV = null, frameN = 0;
function syncCity(dt) {
  const A = E.A || {}, RB = E.RB || {}, t = G.t, bass = A.playing ? (A.bass || 0) : 0;
  const P = ME.P; P.g.position.set(ME.x, ME.y || 0, ME.z); P.g.rotation.y = ME.yaw;
  let tl = null;
  if (G.ph === 'arrest') { P.pose = G.phT < 1.4 ? 'hands' : 'cuffed'; if (G.phT >= 1.4 && !ME.cuffs) { ME.cuffs = tool('cuffs'); ME.cuffs.position.set(0, .05, -.24); P.J.spine.add(ME.cuffs); } }
  else if (P.rag) { P.pose = 'rag'; }
  else if (G.sit) { P.pose = 'sit'; }
  else if (ME.act > 0 && ME.actK === 'hammer') { P.pose = 'hammer'; P.u = 1 - ME.act / .32; tl = 'hammer'; }
  else if (ME.act > 0 && ME.actK === 'brush') { P.pose = 'paint'; P.u = 1 - ME.act / .4; tl = 'brush'; }
  else if (ME.act > 0 && ME.actK === 'swing') { P.pose = 'swing'; P.u = 1 - ME.act / .45; tl = 'bat'; }
  else if (ME.act > 0 && ME.actK === 'water') { P.pose = 'paint'; P.u = .5; tl = 'can'; }
  else if (ME.act > 0 && (ME.actK === 'plant' || ME.actK === 'give')) { P.pose = 'paint'; P.u = .35; tl = ME.actK === 'give' ? 'bag' : null; }
  else if (G.rel > 0) { P.pose = 'reload'; P.u = 1 - G.rel / (ME.relT || 1.25); tl = 'gun'; }
  else if (ME.gunT > 0 || ME.aim > .3) { P.pose = 'aim'; P.u = ME.rec; tl = 'gun'; }
  else { P.pose = ME.sp > .1 ? (G.ph === 'wanted' ? 'run' : 'walk') : 'idle'; const sp = G.ph === 'home' && !G.inside ? nearSpot() : null; if (sp) tl = sp.k === 'board' ? 'hammer' : 'brush'; }
  if (G.ph !== 'arrest' && ME.cuffs) { ME.cuffs.parent.remove(ME.cuffs); ME.cuffs = null; }
  setTool(P, tl); ME.hol.children[0].visible = tl !== 'gun'; ME.batB.visible = G.bat && tl !== 'bat' && ME.aim < .3; if (R.bat) R.bat.visible = !G.bat;
  if (P.pose === 'reload' && P.toolO) { if (!ME.magH) { ME.magH = tool('mag'); P.J.slotL.add(ME.magH); } ME.magH.visible = P.u > .25 && P.u < .7; } else if (ME.magH) ME.magH.visible = false;
  animP(P, dt, ME.sp); if (P.rag) ragPose(ME); if (G.sit) P.g.position.y = IN.y + .05;
  if (P.toolO && tl === 'brush' && P.toolO.userData.tip) { const sp = nearSpot(); if (sp && sp.col) P.toolO.userData.tip.material = M(sp.col); }
  syncPartner(dt);
  if (G.inside || (frameN % 3 === 0 && Math.hypot(ME.x, ME.z + 2) < 10)) drawTV(dt);
  // вспышка выстрела
  if (!R.flash) { R.flash = mesh(sgeo(), new T.MeshBasicMaterial({ color: '#fff3a0', transparent: true, opacity: .95, blending: T.AdditiveBlending, depthWrite: false }), false); R.flash.scale.setScalar(.14); R.city.add(R.flash); if (!E.lo) { R.flashL = new T.PointLight('#ffd27a', 0, 8, 2); R.city.add(R.flashL); } }
  const on = ME.shotT > 0 && P.toolO && P.toolO.userData.muzzle; R.flash.visible = !!on;
  if (on) { P.g.updateMatrixWorld(true); P.toolO.userData.muzzle.getWorldPosition(R.flash.position); R.flash.scale.setScalar(rnd(.1, .18)); }
  if (R.flashL) { R.flashL.intensity = on ? 40 : 0; if (on) R.flashL.position.copy(R.flash.position); }
  for (const p of R.peds) {
    p.P.g.position.set(p.x, p.y || 0, p.z); p.P.g.rotation.y = p.yaw;
    if (p.mode === 'down' && p.P.rag) p.P.pose = 'rag'; else if (p.mode === 'sun') { p.P.pose = 'lie'; p.P.g.position.y = .15; } else p.P.pose = p.mode === 'panic' ? 'panic' : p.mode === 'deal' || p.mode === 'snitch' ? 'idle' : p.act === 'hands' ? 'hands' : p.busy > 0 ? 'idle' : 'walk';
    animP(p.P, dt, p.mode === 'panic' ? 4.2 : p.mode === 'deal' || p.mode === 'snitch' || p.busy > 0 ? 0 : p.sp); if (p.P.rag) ragPose(p); else if (p.mode === 'walk') pedAnim(p);
    if (p.mode === 'snitch') { p.P.J.shR.rotation.x = -2.4; p.P.J.elR.rotation.x = -1.6; p.P.J.shR.rotation.z = .5; } if (p.mode === 'deal') { p.P.J.shR.rotation.x = -.9; }
    if (p.mode === 'walk' && A.playing) p.P.J.hips.position.y += Math.max(0, Math.sin((RB.ph || 0) * TAU)) * .03;
  }
  for (const c of R.cops) { c.P.g.position.set(c.x, c.y || 0, c.z); c.P.g.rotation.y = c.yaw; c.P.pose = c.P.rag ? 'rag' : G.ph === 'arrest' ? 'idle' : c.aim ? 'aim' : c.sp > .1 ? 'run' : 'idle'; c.P.u = (c.shotT = Math.max(0, (c.shotT || 0) - dt)) > 0 ? 1 : 0; setTool(c.P, c.aim && !c.P.rag ? 'gun' : null); animP(c.P, dt, c.sp); if (c.P.rag) ragPose(c); }
  const fl = (RB.n || 0) % 2 === 0;
  for (const c of R.cars) {
    c.g.position.set(c.x, 0, c.z); c.g.rotation.y = c.yaw; const bd = c.g.userData.body, bb = Math.sin(G.t * 30) * (c.bump || 0) * .04; bd.rotation.x = c.pt + bb; bd.rotation.z = c.rl; bd.position.y = Math.abs(bb) * .5;
    for (let i = 0; i < 4; i++) { const w = c.g.userData.wheels[i]; w.children[0].rotation.x += (c.v || 0) * dt / .34; w.children[1].rotation.x = w.children[0].rotation.x; if (i % 2) w.rotation.y = (c.steer || 0) * .45; }
    if (c.cop) { const s = c.siren && G.ph !== 'court'; c.g.userData.red.emissiveIntensity = s && fl ? 3 : .1; c.g.userData.blue.emissiveIntensity = s && !fl ? 3 : .1; }
  }
  for (const sp of R.spots) { sp.mark.visible = sp.st !== 'done' && G.ph !== 'arrest' && !G.inCar && !G.inside; sp.mark.position.set(sp.c[0] + sp.n[0] * .45, 3.1 + Math.sin(t * 3 + sp.c[0]) * .12, sp.c[2] + sp.n[2] * .45); sp.mark.rotation.y = t * 2; }
  // море, пена, пальмы, вывески, гирлянда
  if (frameN % (E.big ? 1 : 2) === 0) {
    const pa = R.sea.geometry.attributes.position, a = pa.array, b = R.sea0;
    for (let i = 0; i < a.length; i += 3) { const x = b[i], z = b[i + 2], k = clamp((-12 - z) / 6, .2, 1); a[i + 1] = (Math.sin(x * .16 + t * 1.1) * .16 + Math.sin(z * .33 + t * 1.7 + x * .05) * .14 + bass * .05) * k; }
    pa.needsUpdate = true; R.sea.geometry.computeVertexNormals();
  }
  R.foam.material.opacity = .45 + Math.sin(t * 1.7) * .25; R.foam.position.z = -12 + Math.sin(t * 1.7) * .35;
  R.palms.forEach((p, i) => { const c = p.userData.crown; c.rotation.z = Math.sin(t * .9 + i) * .05 + bass * .06; c.rotation.x = Math.cos(t * .7 + i) * .04; });
  for (const s of R.signs) s.opacity = .75 + (A.playing ? (A.beatEnv || 0) * .25 : Math.sin(t * 2) * .1);
  R.bulbs.forEach((b, i) => { b.material.emissiveIntensity = 1 + (A.playing ? ((i + (RB.n || 0)) % 3 === 0 ? 1.8 : .3) : .8); });
  R.sun.position.set(ME.x - 33, 12, ME.z - 48); R.sun.target.position.set(ME.x, 0, ME.z);
}
function camCity(dt) {
  const cam = R.cam; let px, py, pz, lx, ly, lz, fov = 55, snap = false;
  if (G.ph === 'dead') { const a = G.phT * .25 + ME.yaw; px = ME.x + Math.sin(a) * 3; pz = ME.z + Math.cos(a) * 3; py = 3.5 + G.phT * .4; lx = ME.x; ly = .3; lz = ME.z; }
  else if (G.ph === 'arrest') { const a = G.phT * .35 + ME.yaw + 2.2; px = ME.x + Math.sin(a) * 4.6; pz = ME.z + Math.cos(a) * 4.6; py = 1.9; lx = ME.x; ly = 1.2; lz = ME.z; }
  else if (G.inCar) { const c = G.inCar, sp = Math.hypot(c.vx, c.vz); px = c.x - Math.sin(c.yaw) * (8.2 + sp * .08) - c.vx * .06; pz = c.z - Math.cos(c.yaw) * (8.2 + sp * .08) - c.vz * .06; py = 3.4; lx = c.x + Math.sin(c.yaw) * 3; ly = 1; lz = c.z + Math.cos(c.yaw) * 3; fov = 60 + sp * .5; }
  else if (G.sit) { px = -2.82; py = 2.25; pz = -2.15; lx = 2.5; ly = 1.0; lz = -2.2; fov = 52; }
  else if (G.inside) { px = .2; py = 2.6; pz = .15; lx = ME.x * .5 + .2; ly = .6; lz = Math.min(-1.6, ME.z - 1.2); fov = 68; }
  else {
    const s = Math.sin(ME.yaw), c = Math.cos(ME.yaw), a = ME.aim;
    // обычная камера сзади → при прицеливании отъезжает за правое плечо
    const d = lerp(4.8, 2.3, a), side = lerp(0, .75, a);
    px = ME.x - s * d + c * side; pz = ME.z - c * d - s * side; py = lerp(2.3, 1.85, a);
    lx = ME.x + s * lerp(2, 18, a) + c * side * .6; ly = lerp(1.35, 1.45, a) + ME.rec * .35; lz = ME.z + c * lerp(2, 18, a) - s * side * .6; fov = lerp(55, 42, a) + ME.rec * 2;
    const m = .5, dx = px - ME.x, dz = pz - ME.z; let t0 = 0, t1 = 1, ok = true;
    for (const [o, dd, a0, b0] of [[ME.x, dx, SH.x0 - m, SH.x1 + m], [ME.z, dz, SH.z0 - m, SH.z1 + m]]) { if (Math.abs(dd) < 1e-6) { if (o < a0 || o > b0) ok = false; continue; } let ta = (a0 - o) / dd, tb = (b0 - o) / dd; if (ta > tb) [ta, tb] = [tb, ta]; t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); }
    if (ok && t0 <= t1 && t0 > 0 && t0 < 1) { const k = Math.max(.25, t0 - .05); px = ME.x + dx * k; pz = ME.z + dz * k; py += (1 - k) * 2.6; }
    pz = Math.min(pz, 22.5);
  }
  if (!R.camS) snap = true;
  const s = R.camS || (R.camS = { x: px, y: py, z: pz, lx, ly, lz, f: fov }), k = snap ? 1 : Math.min(1, dt * (G.inCar ? 4 : ME.aim > .05 ? 12 : 5));
  s.x = lerp(s.x, px, k); s.y = lerp(s.y, py, k); s.z = lerp(s.z, pz, k); s.lx = lerp(s.lx, lx, Math.min(1, k * 1.4)); s.ly = lerp(s.ly, ly, k); s.lz = lerp(s.lz, lz, Math.min(1, k * 1.4)); s.f = lerp(s.f, fov, k);
  const sh = G.hurt > 0 ? G.hurt * .08 : 0; cam.position.set(s.x + rnd(-sh, sh), s.y + rnd(-sh, sh), s.z); cam.lookAt(s.lx, s.ly, s.lz); cam.fov = s.f;
}
function camCourt() {
  const cam = R.cam, t = G.phT, ch = G.choice >= 0 ? t - G.chT : -1; cam.fov = 45;
  if (t < 3) { cam.position.set(Math.sin(t * .2) * 1.5, 3.2, 9); cam.lookAt(0, 1.8, -4); }
  else if (G.choice < 0 && t < 6) { cam.position.set(.9, 2.4, -2.3); cam.lookAt(0, 2.2, -5.3); }
  else if (G.choice < 0 || ch < 2.5) { cam.position.set(1.9, 1.6, 3.6); cam.lookAt(0, 1, 2.1); }
  else { cam.position.set(.8 - ch * .05, 2.4, -1.8 + ch * .1); cam.lookAt(0, 2.1, -5.3); }
  const J = R.judge; J.pose = 'gavel'; animP(J, 1 / 60, 0); const me = R.meCourt; me.pose = 'sit'; animP(me, 1 / 60, 0); me.J.shL.rotation.x = me.J.shR.rotation.x = .3;
}
function camJail(dt) {
  const me = R.meJail, cam = R.cam; cam.fov = 58;
  me.g.position.set(ME.x, 0, ME.z); me.g.rotation.y = ME.yaw;
  if (ME.act > 0 && ME.actK === 'push') { me.pose = 'push'; me.u = 1 - ME.act / .5; }
  else if (ME.act > 0 && ME.actK === 'sleep') { me.pose = 'lie'; me.g.position.set(-1.95, .78, -.9); me.g.rotation.y = 0; }
  else me.pose = ME.sp > .1 ? 'walk' : 'idle';
  animP(me, dt, ME.sp); if (me.pose === 'push') me.g.position.y = me.lift || .25; else if (me.pose !== 'lie') me.g.position.y = 0;
  const bc = R.bigC; bc.g.position.set(-1.95, 1.86, .15); bc.pose = 'lie'; animP(bc, dt, 0); bc.g.position.y = 1.86; bc.J.shR.rotation.x = -2.6 + Math.sin(G.t) * .1;
  const s = R.camJ || (R.camJ = { x: 0 }); s.x = lerp(s.x, ME.x * .35, Math.min(1, dt * 3));
  cam.position.set(s.x, 2.1, 4.7); cam.lookAt(s.x * .5, 1.1, -.4);
}
function render(W, H, big) {
  const lo = E.lo, rw = Math.max(160, Math.round(Math.min(W, big ? (lo ? 960 : 1600) : 360))), rh = Math.max(90, Math.round(rw * H / W));
  if (R.w !== rw || R.h !== rh) { R.rd.setSize(rw, rh, false); R.w = rw; R.h = rh; }
  R.cam.aspect = rw / rh; R.cam.updateProjectionMatrix();
  const sc = G.ph === 'court' ? R.court : G.ph === 'jail' ? (G.jp && G.jp !== 'cell' ? R.yard : R.jail) : R.city;
  R.rd.toneMappingExposure = 1.05 + (G.flash || 0) * 1.5;
  R.rd.render(sc, R.cam);
  return R.rd.domElement;
}
/* ---------- интерфейс поверх картинки ---------- */
function txt(x, s, X, Y, px, col, al) { x.font = `italic 900 ${Math.max(6, px) | 0}px system-ui, sans-serif`; x.textAlign = al || 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = Math.max(2, px / 5); x.strokeStyle = 'rgba(0,0,0,.85)'; x.strokeText(s, X, Y); x.fillStyle = col; x.fillText(s, X, Y); }
function hud(x, W, H, big) {
  const s = W / 320, jail = G.ph === 'jail', court = G.ph === 'court', full = big || W >= 300;
  if (!court) { txt(x, '$' + String(G.money).padStart(6, '0'), W - 8 * s, 13 * s, 14 * s, '#7dff8a', 'right'); if (!jail) for (let i = 0; i < 5; i++) { const on = i < G.stars, bl = on && G.ph === 'wanted' && (E.RB && E.RB.n % 2); txt(x, '★', W - 9 * s - i * 12 * s, 29 * s, 12 * s, on ? (bl ? '#fff' : '#ffd23f') : 'rgba(255,255,255,.25)', 'right'); } }
  if (jail) {
    txt(x, tr('Срок: 999 лет'), 8 * s, 13 * s, 10 * s, '#fff', 'left'); txt(x, tr('Отсижено: {0} дн.').replace('{0}', Math.floor(G.served)), 8 * s, 26 * s, 8.5 * s, '#cfd8e3', 'left');
    if (G.push) txt(x, tr('Отжимания: {0}').replace('{0}', G.push), 8 * s, 37 * s, 8.5 * s, '#cfd8e3', 'left');
    hudJail(x, W, H, s);
    if (G.play && G.jp === 'cell') txt(x, ME.z > 1.35 ? tr('J — подать апелляцию') : ME.x < -1.1 && ME.z < .3 ? tr('J — поспать') : tr('J — отжиматься'), W / 2, H - 11 * s, 9 * s, '#fff');
    if (G.stamp > 0) { const a = Math.min(1, G.stamp * 2); x.save(); x.globalAlpha = a; x.translate(W / 2, H / 2); x.rotate(-.05); x.fillStyle = '#f4efe2'; x.fillRect(-55 * s, -38 * s, 110 * s, 76 * s); x.fillStyle = '#555'; for (let i = 0; i < 6; i++) x.fillRect(-45 * s, (-26 + i * 8) * s, (70 + (i * 13) % 20) * s, 2 * s); x.rotate(-.25); x.strokeStyle = '#d0202a'; x.lineWidth = 3 * s; x.strokeRect(-46 * s, -12 * s, 92 * s, 24 * s); txt(x, tr('ОТКЛОНЕНО'), 0, 0, 14 * s, '#d0202a'); x.restore(); }
  } else if (court) {
    const t = G.phT, ch = G.choice, lines = [];
    if (t < 3) lines.push([tr('Встать, суд идёт!'), '#fff']);
    else if (ch < 0 && t < 6) lines.push([G.crime === 'car' ? tr('Дело: угон машины средь бела дня.') : tr('Дело: стрельба по прохожему на ровном месте.'), '#fff']);
    else if (ch < 0) { lines.push([tr('Подсудимый, вам есть что сказать?'), '#fff']); if (G.play) CHOICES.forEach(c => lines.push([tr(c), '#ffe36a'])); }
    else { const k = t - G.chT; if (k < 2.5) lines.push([tr(CHOICES[ch]).replace(/^\d — /, '— '), '#7ff3ff']); else { lines.push([tr(QUIPS[ch]), '#fff']); if (k > 3.5) lines.push([tr('Приговор: 999 лет.'), '#ff6fb0']); if (k > 5.5) lines.push([tr('Следующий!'), '#fff']); } }
    let y = H * .72; for (const [l, c] of lines) { txt(x, l, W / 2, y, (c === '#ff6fb0' ? 15 : 9.5) * s, c); y += 13 * s; }
  } else if (full && G.ph !== 'dead') {
    const nb = R.spots.filter(z => z.k === 'board'), np = R.spots.filter(z => z.k === 'paint');
    if (!G.inCar) { txt(x, tr('Дела по дому'), 8 * s, 13 * s, 9.5 * s, '#ffd2e6', 'left'); txt(x, tr('Забить доски') + ` ${nb.filter(z => z.st === 'done').length}/${nb.length}`, 8 * s, 25 * s, 8 * s, '#fff', 'left'); txt(x, tr('Покрасить стены') + ` ${np.filter(z => z.st === 'done').length}/${np.length}`, 8 * s, 35 * s, 8 * s, '#fff', 'left'); }
    else { txt(x, Math.round(Math.abs(G.inCar.v) * 3.6) + ' ' + tr('км/ч'), 8 * s, 13 * s, 11 * s, '#fff', 'left'); if (G.ph === 'wanted') txt(x, tr('Бензин') + ' ' + '▮'.repeat(Math.max(0, Math.ceil(G.gas / 3))), 8 * s, 26 * s, 8 * s, G.gas < 5 ? '#ff6a6a' : '#fff', 'left'); }
    // радар
    const Rr = 21 * s, cx = 8 * s + Rr, cy = H - 8 * s - Rr, fs = Math.sin(ME.yaw), fc = Math.cos(ME.yaw), sc = Rr / 32, Pp = (wx, wz) => { const dx = wx - ME.x, dz = wz - ME.z; return [cx - (dx * fc - dz * fs) * sc, cy - (dx * fs + dz * fc) * sc]; };
    x.save(); x.beginPath(); x.arc(cx, cy, Rr, 0, TAU); x.fillStyle = 'rgba(230,210,160,.75)'; x.fill(); x.clip();
    const quad = (z0, z1, col) => { const a = Pp(-120, z0), b = Pp(120, z0), c = Pp(120, z1), d = Pp(-120, z1); x.fillStyle = col; x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.lineTo(...c); x.lineTo(...d); x.fill(); };
    quad(-200, -12, 'rgba(40,150,200,.9)'); quad(12.4, 19.6, 'rgba(70,70,80,.95)'); quad(23.4, 200, 'rgba(255,170,190,.8)');
    const hh = Pp(0, -2); x.fillStyle = '#ffd23f'; x.fillRect(hh[0] - 3 * s, hh[1] - 3 * s, 6 * s, 6 * s);
    for (const c of R.cars) if (c.cop) { const q = Pp(c.x, c.z); x.fillStyle = (E.RB && E.RB.n % 2) ? '#ff3a4a' : '#3a7aff'; x.beginPath(); x.arc(q[0], q[1], 2.4 * s, 0, TAU); x.fill(); }
    for (const c of R.cops) { const q = Pp(c.x, c.z); x.fillStyle = '#3a7aff'; x.beginPath(); x.arc(q[0], q[1], 1.6 * s, 0, TAU); x.fill(); }
    x.restore(); x.strokeStyle = 'rgba(0,0,0,.6)'; x.lineWidth = 1.5 * s; x.beginPath(); x.arc(cx, cy, Rr, 0, TAU); x.stroke();
    x.fillStyle = '#fff'; x.beginPath(); x.moveTo(cx, cy - 4 * s); x.lineTo(cx - 3 * s, cy + 3 * s); x.lineTo(cx + 3 * s, cy + 3 * s); x.fill();
    // здоровье, патроны, заначка
    if (!G.inCar && !G.inside) { const bw = 70 * s, bx = W - 8 * s - bw, by = 40 * s; x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(bx, by, bw, 6 * s); x.fillStyle = G.hp < 30 ? '#ff4a4a' : '#5dff7a'; x.fillRect(bx + s, by + s, (bw - 2 * s) * clamp(G.hp / 100, 0, 1), 4 * s);
      txt(x, (G.rel > 0 ? '…' : G.ammo) + ' / ' + G.res, W - 8 * s, 54 * s, 10 * s, G.ammo === 0 ? '#ff6a6a' : '#fff', 'right'); }
    if (G.stash > 0 || G.bat) txt(x, (G.stash > 0 ? '🌿 ×' + G.stash : '') + (G.bat ? '  🏏' : ''), W - 8 * s, (G.inside || G.inCar ? 40 : 66) * s, 10 * s, '#c8ffb0', 'right');
    if (ME.aim > .3) { const cx = W / 2, cy = H / 2, r = (6 + ME.rec * 8) * s, gold = (E.RB && (E.RB.ph < .14 || E.RB.ph > .9)); x.strokeStyle = gold ? '#ffd23f' : 'rgba(255,255,255,.9)'; x.lineWidth = 2 * s; x.shadowColor = 'rgba(0,0,0,.8)'; x.shadowBlur = 3 * s; x.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { x.moveTo(cx + a * r, cy + b * r); x.lineTo(cx + a * (r + 7 * s), cy + b * (r + 7 * s)); } x.stroke(); x.shadowBlur = 0; x.fillStyle = x.strokeStyle; x.fillRect(cx - s, cy - s, 2 * s, 2 * s); }
    if (G.play && G.ph !== 'arrest') {
      let hint = ''; const sp = G.ph === 'home' && !G.inside && !G.sit ? nearSpot() : null; if (G.inCar) hint = tr('E — выйти из машины'); else { if (G.sit) hint = tr('J — другой канал, W — встать'); else if (G.inside) { const q = nearPot(); hint = q ? (q.st === 0 ? tr('J — посадить') : q.st === 1 ? (q.water > 0 ? tr('Растёт…') + ' ' + Math.round(q.gr * 100) + '%' : tr('J — полить')) : tr('J — собрать урожай')) : ME.x < -1.5 && ME.z > -3.3 && ME.z < -1.1 ? tr('J — сесть на диван') : !G.bat && Math.hypot(ME.x - 1.55, ME.z - .05) < 1 ? tr('J — взять биту') : ''; }
        else if (G.deal && G.deal.st === 'snitch') hint = G.bat ? tr('J — припугнуть битой!') : tr('Беги за битой в лачугу!');
        else if (sp) hint = sp.k === 'board' ? (sp.st === 'broken' ? tr('J — приставить доску') : tr('J — забить гвоздь (в долю — с одного удара)')) : tr('J — красить (в долю быстрее)'); else if (nearCar()) hint = tr('E — угнать машину'); else if (nearCat()) hint = tr('J — погладить кота'); else if (nearBuyer()) hint = G.stash > 0 ? tr('J — предложить травку') : tr('J — поболтать'); else if (ME.aim > .3) hint = tr('K или J — огонь, R — перезарядка'); }
      if (hint) txt(x, hint, W / 2, H - 11 * s, 9 * s, '#fff');
    }
  }
  if (!jail && !court && G.ph !== 'dead') bubbles(x, W, H, s);
  if (G.hurt > 0) { const g = x.createRadialGradient(W / 2, H / 2, H * .3, W / 2, H / 2, W * .7); g.addColorStop(0, 'rgba(255,0,0,0)'); g.addColorStop(1, `rgba(255,0,0,${(G.hurt * .7).toFixed(2)})`); x.fillStyle = g; x.fillRect(0, 0, W, H); }
  if (G.ph === 'dead') deadScreen(x, W, H, s);
  for (let i = 0; i < G.pops.length; i++) { const q = G.pops[i]; x.globalAlpha = Math.max(0, 1 - q.t / 1.3); txt(x, q.txt, W / 2, H * .42 - q.t * 18 * s - i * 12 * s, 11 * s, q.col); } x.globalAlpha = 1;
  if (G.msgT > 0) { x.globalAlpha = Math.min(1, G.msgT * 2); txt(x, G.msg, W / 2, H * .28, 22 * s, '#ff6fb0'); if (G.sub) txt(x, G.sub, W / 2, H * .28 + 18 * s, 10 * s, '#7ff3ff'); x.globalAlpha = 1; }
  if (G.logo > 0 && G.ph === 'home') { x.globalAlpha = Math.min(1, G.logo); txt(x, tr('ЛАЧУГА У МОРЯ'), W / 2, H * .46, 25 * s, '#ff6fb0'); txt(x, tr('криминальная история одного ремонта'), W / 2, H * .46 + 18 * s, 9 * s, '#7ff3ff'); x.globalAlpha = 1; }
  let f = G.fade; if (G.ph === 'arrest') f = Math.max(f, clamp((G.phT - 3.6) / 1, 0, 1)); if (G.ph === 'court' && G.choice >= 0) f = Math.max(f, clamp((G.phT - G.chT - 6.5) / 1, 0, 1));
  if (f > 0) { x.fillStyle = `rgba(0,0,0,${f.toFixed(3)})`; x.fillRect(0, 0, W, H); }
}
function bubbles(x, W, H, s) { // реплики облачками над головами
  const v = tmpV || (tmpV = new T.Vector3()), it = [];
  for (const o of [ME, NK, ...R.peds, ...R.cops]) { if (!o || !o.bub || (o === NK && NK.inCar) || (o === ME && G.inCar)) continue;
    const d = Math.hypot(o.x - R.cam.position.x, o.z - R.cam.position.z); if (d > 30) continue;
    v.set(o.x, (o.y || 0) + 2.15, o.z).project(R.cam); if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) continue;
    it.push({ X: (v.x + 1) / 2 * W, Y: (1 - v.y) / 2 * H, txt: o.bub.txt, a: Math.min(1, o.bub.t * 3), d, col: o === NK ? '#ffe0f0' : o === ME ? '#e0f6ff' : '#fff' }); }
  bubDraw(x, W, s, it);
}
function bubDraw(x, W, s, it) { // не больше 4 облачков, ближние первыми, без наложения
  it.sort((a, b) => a.d - b.d); const done = [];
  for (const b of it.slice(0, 4)) {
    const fs = clamp(9 * s * 9 / Math.max(5, b.d), 6.5 * s, 10 * s); x.font = `700 ${fs | 0}px system-ui, sans-serif`;
    const tw = Math.min(x.measureText(b.txt).width, W * .55), pw = tw + fs, ph = fs * 1.7; let X = clamp(b.X, pw / 2 + 2, W - pw / 2 - 2), Y = b.Y - fs * .6;
    for (let k = 0; k < 6; k++) { const hit = done.find(r => Math.abs(r[0] - X) < (r[2] + pw) / 2 && Math.abs(r[1] - (Y - ph / 2)) < (r[3] + ph) / 2 + 2); if (!hit) break; Y = hit[1] - hit[3] / 2 - 3; }
    done.push([X, Y - ph / 2, pw, ph]);
    x.globalAlpha = b.a; x.fillStyle = b.col; x.beginPath(); x.roundRect ? x.roundRect(X - pw / 2, Y - ph, pw, ph, fs * .6) : x.rect(X - pw / 2, Y - ph, pw, ph); x.fill();
    if (Y >= b.Y - fs * .7) { x.beginPath(); x.moveTo(b.X - fs * .4, Y - 1); x.lineTo(b.X, b.Y); x.lineTo(b.X + fs * .4, Y - 1); x.fill(); }
    x.fillStyle = '#1a1424'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(b.txt, X, Y - ph / 2, W * .55); x.globalAlpha = 1; }
}
function deadScreen(x, W, H, s) { // «удаление» игры
  const t = G.phT, k = clamp((t - 1.2) / 1.8, 0, 1);
  x.fillStyle = `rgba(20,10,30,${(.35 + k * .55).toFixed(2)})`; x.fillRect(0, 0, W, H);
  txt(x, tr('ТЕБЯ ПРИСТРЕЛИЛИ'), W / 2, H * .26, 24 * s, '#ff4a6a'); if (t < 1.2) txt(x, tr('Копы победили. Ника плачет.'), W / 2, H * .26 + 20 * s, 9 * s, '#7ff3ff');
  if (t > 1.2) { const bw = W * .5, bx = W / 2 - bw / 2, by = H * .5; txt(x, tr('Удаляю «Лачугу у моря» с компьютера…'), W / 2, by - 12 * s, 9 * s, '#fff'); x.fillStyle = 'rgba(255,255,255,.2)'; x.fillRect(bx, by, bw, 8 * s); x.fillStyle = '#ff6fb0'; x.fillRect(bx, by, bw * k, 8 * s);
    const files = ['room-sea.js', 'lachuga.dat', 'nika.cfg', 'koty.bin', 'pistolet.mdl', 'sohranenie.sav'], n = Math.floor(k * files.length); for (let i = 0; i < n; i++) txt(x, files[i] + ' — ' + tr('удалено'), W / 2, by + (20 + i * 10) * s, 7.5 * s, '#cfd8e3'); }
  if (t > 3.1) txt(x, tr('Игра удалена. Вернётся, только если перезапустить приложение.'), W / 2, H * .88, 9 * s, '#ffd23f');
}
/* ---------- наружу ---------- */
let broken = false;
window.RoomSea = {
  get play() { return G.play; },
  get ready() { return !!R; },
  _dbg() { return { G, ME, R }; },
  setPlay(on) { if (!R) { G.wantPlay = !!on; return; } if (on) reset(true); else if (G.play) reset(false); },
  draw(x, W, H, dt, big, env) {
    E = env || {}; E.big = big; if (broken) return false;
    if (!needThree()) { if (loadState === 'fail') { broken = true; return false; } x.fillStyle = '#1a1424'; x.fillRect(0, 0, W, H); txt(x, tr('Загрузка…'), W / 2, H / 2, 12 * W / 320, '#ff6fb0'); return true; }
    try {
      if (!R) { build(); reset(!!G.wantPlay); }
      frameN++; dt = Math.min(dt, .1);
      step(dt);
      if (G.ph === 'court') camCourt(); else if (G.ph === 'jail') { if (G.jp && G.jp !== 'cell') camYard(dt); else camJail(dt); } else { syncCity(dt); camCity(dt); }
      const c = render(W, H, big); x.drawImage(c, 0, 0, W, H); hud(x, W, H, big);
    } catch (e) { console.warn('room-sea', e); broken = true; return false; }
    if (E.GKP) E.GKP.clear();
    return true;
  }
};
})();
