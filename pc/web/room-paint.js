/* «Комната» → рисование на стене и гирлянды.
   Отдельный модуль уголка: room.js подгружает его сам (MODS), сервер отдаёт файлы из pc/room_paint.go.
   Рисунок: один холст на всю стену (мир x −300…1900, y −60…660, плоскость стены z=0). В CSS-режиме это canvas в мире
   уголка (та же перспектива), в WebGL — плитки 256×256 с CanvasTexture на z≈0.4: перерисовываются только задетые плитки.
   Хранится отдельным PNG (/api/room/paint), в room.json только отметка state.paint.
   Гирлянды: пользователь сам протягивает их по стене или по краю полок; свет следует музыке (полосы, бит, верха из room-frame).
   В WebGL: провод — одна сетка, лампочки и ореолы — InstancedMesh, один PointLight подсвечивает стену. */
(function () {
'use strict';
if (window.RoomPaint) return;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const uid = () => Math.random().toString(36).slice(2, 9);
const trR = s => { try { return typeof I18N !== 'undefined' && I18N.tr ? I18N.tr(s) : s; } catch (e) { return s; } };
const E = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const base = () => (typeof BASE === 'string' ? BASE : '');
const lowfx = () => !!window.LOWFX || document.documentElement.classList.contains('lowfx');
function toastR(m) { if (typeof toast === 'function') toast(trR(m)); }
const hex3 = c => { const n = parseInt(String(c).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

const PERSP = 1500;                       // перспектива сцены уголка (room.css .rm-stage)
const X0 = -300, Y0 = -60, WW = 2200, WH = 720;   // область рисунка в мире
const K = 1.2;                            // пикселей холста на пиксель мира
const CW = Math.round(WW * K), CH = Math.round(WH * K);
const TS = 256;                           // плитка WebGL
const NX = Math.ceil(CW / TS), NY = Math.ceil(CH / TS);

let root = null, world = null, ctx = null;
const st = () => (window.Room && Room.state ? Room.state() : null);
const save = () => { try { Room.save(); } catch (e) {} };
const glOn = () => !!(window.Room3D && Room3D.ready && root && root.classList.contains('r3d'));

/* ================= экран → мир ================= */
function wpt(cx, cy, z) {
  if (glOn() && Room3D.toWorld) return Room3D.toWorld(cx, cy, z || 0);
  const s = Room.toWorld(cx, cy);
  if (!z) return s;
  // CSS: точка плоскости z видна там же, где точка стены s = o + (p − o)·P/(P − z)
  const stage = root.querySelector('.rm-stage');
  const po = (stage && (stage.style.perspectiveOrigin || getComputedStyle(stage).perspectiveOrigin) || '820px 170px').split(' ').map(parseFloat);
  const k = (PERSP - z) / PERSP;
  return [po[0] + (s[0] - po[0]) * k, po[1] + (s[1] - po[1]) * k];
}

/* ================= рисунок ================= */
const TOOLS = {
  pencil: { n: 'Карандаш', a: .9, w: s => Math.max(1, s * .55) },
  pen: { n: 'Ручка', a: .96, w: s => Math.max(1, s * .3) },
  marker: { n: 'Фломастер', a: .82, w: s => s * 1.4 + 2 },
  spray: { n: 'Баллончик', a: 1, w: s => s * 1.6 + 6 },
  erase: { n: 'Ластик', a: 1, w: s => s * 1.8 + 6 }
};
const TOOL_IC = { pencil: '✏️', pen: '🖊️', marker: '🖍️', spray: '💨', erase: '🧽' };
const PAL = ['#111111', '#ffffff', '#7a7f8a', '#1f4fd6', '#18a3ff', '#22c55e', '#b6f23a', '#ffe14d', '#ff9f1a', '#ff3b30', '#ff3df0', '#8b5cf6', '#8a5a32', '#f4c7a1'];
let brush = { t: 'marker', c: '#ff3b30', s: 8 };
try { Object.assign(brush, JSON.parse(localStorage.getItem('roomPaintBrush') || '{}')); } catch (e) {}
if (!TOOLS[brush.t]) brush.t = 'marker';
brush.s = clamp(+brush.s || 8, 1, 40);
const saveBrush = () => { try { localStorage.setItem('roomPaintBrush', JSON.stringify(brush)); } catch (e) {} };

const PT = { main: null, buf: null, back: null, mx: null, bx: null, kx: null, wrap: null, loadedFor: null, loading: false, has: false, saveT: 0, undo: [], tiles: [], dirty: new Set(), scan: new Set(), touch: new Set(), ink: new Uint8Array(NX * NY), lastUp: 0, grp: null, pat: null, patC: '' };
let stroke = null;

function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function ensureCanvases() {
  if (PT.main) return;
  PT.main = mkCanvas(CW, CH); PT.buf = mkCanvas(CW, CH); PT.back = mkCanvas(CW, CH);
  PT.mx = PT.main.getContext('2d'); PT.bx = PT.buf.getContext('2d'); PT.kx = PT.back.getContext('2d');
  PT.main.className = 'pt-main'; PT.buf.className = 'pt-buf'; PT.buf.style.visibility = 'hidden';
}
// CSS-слой рисунка: в мире уголка сразу за окном (под героем, полками и наклейками)
function attachCss() {
  if (!world || !PT.main) return;
  if (!PT.wrap) {
    PT.wrap = document.createElement('div'); PT.wrap.className = 'pt-wall pt-css g3';
    PT.wrap.style.cssText = `width:${WW}px;height:${WH}px;transform:translate3d(${X0}px,${Y0}px,0)`;
    PT.wrap.append(PT.main, PT.buf);
  }
  if (PT.wrap.parentNode !== world) {
    const ref = world.querySelector('.rm-hero') || world.firstChild;
    world.insertBefore(PT.wrap, ref);
  }
}
async function loadDrawing() {
  const s = st(); if (!s) return;
  if (PT.loadedFor === s || PT.loading) return;
  PT.loadedFor = s;
  // спрашиваем сервер всегда: отметка state.paint могла не успеть сохраниться, если программу закрыли сразу после штриха
  PT.loading = true;
  try {
    const r = await fetch(base() + '/api/room/paint', { cache: 'no-store' });
    if (r.status === 200) {
      const b = await r.blob();
      const img = await createImageBitmap(b);
      ensureCanvases();
      // под уже нарисованным (вдруг начали рисовать, пока файл грузился)
      PT.mx.save(); PT.mx.globalCompositeOperation = 'destination-over'; PT.mx.drawImage(img, 0, 0); PT.mx.restore();
      try { img.close(); } catch (e) {}
      PT.has = true; attachCss(); dirtyAll('scan');
    }
  } catch (e) { console.warn('room-paint: рисунок не загрузился', e); }
  PT.loading = false;
}
function scheduleSave() {
  clearTimeout(PT.saveT);
  PT.saveT = setTimeout(() => { PT.saveT = 0; saveDrawing(); }, 600);
}
function anyInk(x, y, w, h) {
  if (w <= 0 || h <= 0) return false;
  const d = PT.mx.getImageData(x, y, w, h).data;
  for (let i = 3; i < d.length; i += 28) if (d[i]) return true;
  return false;
}
async function saveDrawing() {
  if (!PT.main) return;
  // пустая ли стена: по плиткам (после ластика/отмены проверяем только задетые)
  for (const i of PT.scan) { const sx = (i % NX) * TS, sy = Math.floor(i / NX) * TS; PT.ink[i] = anyInk(sx, sy, Math.min(TS, CW - sx), Math.min(TS, CH - sy)) ? 1 : 0; }
  PT.scan.clear();
  const any = PT.ink.some(v => v);
  try {
    let body = new Blob([]);
    if (any) body = await new Promise(res => PT.main.toBlob(b => res(b || new Blob([])), 'image/png'));
    const r = await fetch(base() + '/api/room/paint', { method: 'POST', headers: { 'Content-Type': 'image/png' }, body });
    if (!r.ok) throw new Error(r.status);
    const s = st(); if (s) { s.paint = any ? Date.now() : 0; PT.loadedFor = s; save(); }
  } catch (e) { console.warn('room-paint: не сохранился', e); toastR('Рисунок не сохранился'); }
}
// закрыли программу сразу после штриха: отправляем синхронно (sendBeacon переживает выгрузку страницы)
function flushSync() {
  if (!PT.saveT || !PT.main) return;
  clearTimeout(PT.saveT); PT.saveT = 0;
  try {
    const any = PT.ink.some(v => v) || PT.scan.size > 0;
    let blob = new Blob([], { type: 'image/png' });
    if (any) { const d = atob(PT.main.toDataURL('image/png').split(',')[1]), u = new Uint8Array(d.length); for (let i = 0; i < d.length; i++) u[i] = d.charCodeAt(i); blob = new Blob([u], { type: 'image/png' }); }
    // sendBeacon берёт до 64 КБ; больше — обычный запрос (обычно успевает, сервер локальный)
    if (blob.size < 60000) navigator.sendBeacon(base() + '/api/room/paint', blob);
    else fetch(base() + '/api/room/paint', { method: 'POST', body: blob }).catch(() => {});
    const s = st(); if (s) { s.paint = any ? Date.now() : 0; save(); }
  } catch (e) {}
}
function flushNow() { if (PT.saveT) { clearTimeout(PT.saveT); PT.saveT = 0; saveDrawing(); } }
window.addEventListener('beforeunload', flushSync);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushNow(); });

// узор карандаша: шум, окрашенный в цвет кисти
function pencilPattern(col) {
  if (PT.pat && PT.patC === col) return PT.pat;
  const n = mkCanvas(64, 64), g = n.getContext('2d'), id = g.createImageData(64, 64), [r, gg, b] = hex3(col);
  for (let i = 0; i < 64 * 64; i++) { const a = Math.random(); id.data[i * 4] = r; id.data[i * 4 + 1] = gg; id.data[i * 4 + 2] = b; id.data[i * 4 + 3] = a < .18 ? 0 : 120 + a * 135; }
  g.putImageData(id, 0, 0);
  PT.pat = PT.bx.createPattern(n, 'repeat'); PT.patC = col;
  return PT.pat;
}
const toC = (x, y) => [(x - X0) * K, (y - Y0) * K];
function startStroke(e, erase) {
  ensureCanvases(); attachCss();
  const t = erase ? 'erase' : brush.t, T0 = TOOLS[t];
  const [wx, wy] = wpt(e.clientX, e.clientY, 0), [x, y] = toC(wx, wy);
  // копия до штриха: из неё берём кусок для отмены
  PT.kx.clearRect(0, 0, CW, CH); PT.kx.drawImage(PT.main, 0, 0);
  const pr = e.pointerType === 'pen' && e.pressure > 0 ? .45 + e.pressure * 1.1 : 1;
  stroke = { t, a: T0.a, w: T0.w(brush.s) * K, pr, c: brush.c, pts: [[x, y]], bb: [x, y, x, y], cx: t === 'erase' ? PT.mx : PT.bx };
  PT.buf.style.opacity = stroke.a; PT.buf.style.visibility = '';
  const g = stroke.cx;
  g.save();
  if (t === 'erase') g.globalCompositeOperation = 'destination-out';
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = g.fillStyle = t === 'pencil' ? pencilPattern(stroke.c) : t === 'erase' ? '#000' : stroke.c;
  g.restore();
  seg(x, y, x, y, x, y, stroke.w * pr);
}
function seg(x0, y0, cxp, cyp, x1, y1, w) {
  const s = stroke, g = s.cx;
  g.save();
  if (s.t === 'erase') g.globalCompositeOperation = 'destination-out';
  if (s.t === 'spray') {
    g.fillStyle = s.c;
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 3)), r = w * .5;
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n;
      g.globalAlpha = .07; g.beginPath(); g.arc(x, y, r * .6, 0, 7); g.fill();
      g.globalAlpha = .6;
      for (let j = 0; j < 16; j++) { const a = rnd(0, 7), d = Math.pow(Math.random(), .6) * r; g.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d, 1.4, 1.4); }
    }
    if (Math.random() < .015 && w > 14) { g.globalAlpha = .7; g.fillRect(x1 - 1, y1, 2.4, rnd(12, 40)); } // потёк краски
  } else {
    g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = w;
    g.strokeStyle = s.t === 'pencil' ? pencilPattern(s.c) : s.t === 'erase' ? '#000' : s.c;
    if (s.t === 'marker') { g.shadowColor = s.c; g.shadowBlur = Math.min(3, w * .15); }
    g.beginPath(); g.moveTo(x0, y0);
    if (x0 === x1 && y0 === y1) g.lineTo(x1 + .01, y1); else g.quadraticCurveTo(cxp, cyp, x1, y1);
    g.stroke();
  }
  g.restore();
  const pad = w + 4, bx0 = Math.min(x0, x1, cxp) - pad, by0 = Math.min(y0, y1, cyp) - pad, bx1 = Math.max(x0, x1, cxp) + pad, by1 = Math.max(y0, y1, cyp) + pad + (s.t === 'spray' ? 45 : 0);
  const b = s.bb; b[0] = Math.min(b[0], bx0); b[1] = Math.min(b[1], by0); b[2] = Math.max(b[2], bx1); b[3] = Math.max(b[3], by1);
  markDirty(bx0, by0, bx1, by1);
}
function moveStroke(e) {
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null, list = evs && evs.length ? evs : [e];
  for (const ev of list) {
    const [wx, wy] = wpt(ev.clientX, ev.clientY, 0), [x, y] = toC(wx, wy), p = stroke.pts, L = p[p.length - 1];
    if (Math.hypot(x - L[0], y - L[1]) < 1.2) continue;
    const pr = ev.pointerType === 'pen' && ev.pressure > 0 ? .45 + ev.pressure * 1.1 : 1;
    stroke.pr = lerp(stroke.pr, pr, .5);
    p.push([x, y]);
    // сглаживание: кривая через середины отрезков
    const n = p.length;
    if (n === 2) { seg(p[0][0], p[0][1], p[0][0], p[0][1], (p[0][0] + x) / 2, (p[0][1] + y) / 2, stroke.w * stroke.pr); continue; }
    const a = p[n - 3], b = p[n - 2];
    seg((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, b[0], b[1], (b[0] + x) / 2, (b[1] + y) / 2, stroke.w * stroke.pr);
    if (n > 4) p.splice(0, n - 3);
  }
}
function endStroke() {
  const s = stroke; if (!s) return;
  const p = s.pts, L = p[p.length - 1], M = p.length > 1 ? p[p.length - 2] : L;
  if (p.length > 1) seg((M[0] + L[0]) / 2, (M[1] + L[1]) / 2, L[0], L[1], L[0], L[1], s.w * s.pr);
  stroke = null;
  const b = s.bb, x = clamp(Math.floor(b[0]), 0, CW), y = clamp(Math.floor(b[1]), 0, CH), w = clamp(Math.ceil(b[2]), 0, CW) - x, h = clamp(Math.ceil(b[3]), 0, CH) - y;
  if (w <= 0 || h <= 0) { PT.bx.clearRect(0, 0, CW, CH); return; }
  if (s.t !== 'erase') {
    PT.mx.save(); PT.mx.globalAlpha = s.a; PT.mx.drawImage(PT.buf, x, y, w, h, x, y, w, h); PT.mx.restore();
    PT.bx.clearRect(x, y, w, h);
  }
  PT.buf.style.visibility = 'hidden';
  pushUndo({ x, y, d: PT.kx.getImageData(x, y, w, h) });
  PT.has = true;
  markDirty(x, y, x + w, y + h, s.t === 'erase' ? 'scan' : 'ink');
  scheduleSave();
}
function pushUndo(u) {
  PT.undo.push(u);
  let sum = 0; for (const q of PT.undo) sum += q.d.data.length;
  while (PT.undo.length > 30 || (sum > 160e6 && PT.undo.length > 1)) { sum -= PT.undo[0].d.data.length; PT.undo.shift(); }
}
function undo() {
  const u = PT.undo.pop(); if (!u) { toastR('Нечего отменять'); return; }
  if (u.all) { PT.mx.clearRect(0, 0, CW, CH); PT.mx.drawImage(u.all, 0, 0); markDirty(0, 0, CW, CH, 'scan'); }
  else { PT.mx.putImageData(u.d, u.x, u.y); markDirty(u.x, u.y, u.x + u.d.width, u.y + u.d.height, 'scan'); }
  scheduleSave();
}
function clearAll() {
  if (!PT.main) return;
  // «стереть всё» тоже можно отменить: держим одну полную копию
  const cp = mkCanvas(CW, CH); cp.getContext('2d').drawImage(PT.main, 0, 0);
  PT.undo.push({ all: cp, d: { data: { length: CW * CH * 4 } } });
  PT.mx.clearRect(0, 0, CW, CH); PT.ink.fill(0); markDirty(0, 0, CW, CH, 'none'); scheduleSave();
}

/* ---- WebGL: плитки ---- */
// how: 'ink' — на плитке точно есть рисунок, 'scan' — проверить (после ластика/отмены, чтение с видеокарты), иначе — идёт штрих
function markDirty(x0, y0, x1, y1, how) {
  const tx0 = clamp(Math.floor(x0 / TS), 0, NX - 1), tx1 = clamp(Math.floor(x1 / TS), 0, NX - 1), ty0 = clamp(Math.floor(y0 / TS), 0, NY - 1), ty1 = clamp(Math.floor(y1 / TS), 0, NY - 1);
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const i = ty * NX + tx; PT.dirty.add(i);
    if (how === 'ink') PT.ink[i] = 1;
    else if (how === 'scan') PT.scan.add(i);
    else if (!how) PT.touch.add(i);
  }
}
function dirtyAll(how) { markDirty(0, 0, CW - 1, CH - 1, how); }
function glPaintInit() {
  if (PT.grp || !glOn()) return;
  const T = Room3D.THREE;
  PT.grp = new T.Group(); PT.grp.renderOrder = 2; Room3D.add(PT.grp);
  PT.geo = new T.PlaneGeometry(TS / K, TS / K);
  dirtyAll('none');
}
function tileOf(i) {
  let t = PT.tiles[i]; if (t) return t;
  const T = Room3D.THREE, c = mkCanvas(TS, TS);
  const tex = Room3D.texCanvas(c);
  const m = new T.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new T.Mesh(PT.geo, m); mesh.renderOrder = 2; mesh.visible = false;
  const tx = i % NX, ty = Math.floor(i / NX);
  Room3D.at(mesh, X0 + (tx * TS + TS / 2) / K, Y0 + (ty * TS + TS / 2) / K, .4);
  PT.grp.add(mesh);
  t = PT.tiles[i] = { c, g: c.getContext('2d'), tex, mesh, tx, ty };
  return t;
}
function glPaintFrame(now) {
  if (!PT.grp || !PT.main || !PT.dirty.size) return;
  if (now - PT.lastUp < (Room3D.level === 0 ? 66 : 33)) return;
  PT.lastUp = now;
  for (const i of PT.dirty) {
    const sx = (i % NX) * TS, sy = Math.floor(i / NX) * TS, w = Math.min(TS, CW - sx), h = Math.min(TS, CH - sy);
    if (PT.scan.has(i)) { PT.ink[i] = anyInk(sx, sy, w, h) ? 1 : 0; PT.scan.delete(i); }
    const live = PT.touch.has(i);
    if (!stroke && live) PT.touch.delete(i);
    const on = !!PT.ink[i] || live;
    if (!on && !PT.tiles[i]) continue;   // пустую плитку не заводим
    const t = tileOf(i);
    t.mesh.visible = on;
    if (!on) continue;
    t.g.clearRect(0, 0, TS, TS);
    t.g.drawImage(PT.main, sx, sy, w, h, 0, 0, w, h);
    if (stroke && stroke.t !== 'erase') { t.g.globalAlpha = stroke.a; t.g.drawImage(PT.buf, sx, sy, w, h, 0, 0, w, h); t.g.globalAlpha = 1; }
    t.tex.needsUpdate = true;
  }
  PT.dirty.clear();
  if (stroke) for (const i of PT.touch) PT.dirty.add(i); // штрих ещё идёт: обновим и в следующий раз
}

/* ================= гирлянды ================= */
const GSTYLE = { mini: { n: 'Мини-светодиоды', sp: 20, r: 3.2, halo: 30 }, retro: { n: 'Ретро-лампы', sp: 40, r: 6.5, halo: 40 }, star: { n: 'Звёздочки', sp: 30, r: 7, halo: 40 }, ball: { n: 'Шарики', sp: 34, r: 8, halo: 36 } };
const GCOL = {
  warm: { n: 'Тёплый', c: ['#ffc56b', '#ffd98f', '#ffb347'] },
  multi: { n: 'Разноцветный', c: ['#ff3b3b', '#ffd23b', '#33e06a', '#3ba8ff', '#ff5fd2'] },
  rgb: { n: 'Радуга', c: null },
  cold: { n: 'Холодный', c: ['#cfeaff', '#8fd3ff', '#eef8ff'] },
  neon: { n: 'Неон', c: ['#ff3df0', '#8b5cf6', '#22e5ff'] },
  one: { n: 'Свой цвет', c: null }
};
const GMODE = { music: 'Под музыку', beat: 'Пульс в бит', chase: 'Бегущие огни', twinkle: 'Мерцание', steady: 'Ровный свет' };
const GZ = [2, 154]; // на стене (z < 4: ядро считает такие меши стеной) / на краю полки (полка 150 в глубину)
const MAXB = 900;
let gdef = { st: 'mini', col: 'multi', c: '#ffcc66', md: 'music', br: 1, sag: 36 };
try { Object.assign(gdef, JSON.parse(localStorage.getItem('roomGarlDef') || '{}')); } catch (e) {}
const saveGdef = () => { try { localStorage.setItem('roomGarlDef', JSON.stringify(gdef)); } catch (e) {} };

const GL = { list: [], bulbs: [], sel: null, rev: 0, built: -1, cssBuilt: -1, drag: null, beatE: 0, beatN: 0, chase: 0, tw: null, lastCss: 0, idleDrawn: false, light: null };
function garls() { const s = st(); if (!s) return []; if (!Array.isArray(s.garl)) s.garl = []; return s.garl; }
function fixG(g) {
  if (!g || !Array.isArray(g.a) || !Array.isArray(g.b)) return null;
  if (!GSTYLE[g.st]) g.st = 'mini'; if (!GCOL[g.col]) g.col = 'multi'; if (!GMODE[g.md]) g.md = 'music';
  g.z = g.z ? 1 : 0; g.sag = clamp(+g.sag || 0, 0, 260); g.br = clamp(+g.br || 1, .2, 2); if (!/^#[0-9a-f]{6}$/i.test(g.c || '')) g.c = '#ffcc66';
  if (!g.u) g.u = uid();
  return g;
}
const gPt = (g, t) => [lerp(g.a[0], g.b[0], t), lerp(g.a[1], g.b[1], t) + g.sag * 4 * t * (1 - t)];
function bulbsOf(g) {
  const S = GSTYLE[g.st], len = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) + g.sag * 1.3;
  const n = clamp(Math.round(len / S.sp), 2, 160), out = [];
  for (let i = 0; i < n; i++) { const t = (i + .5) / n, p = gPt(g, t); out.push({ g, i, n, t, x: p[0], y: p[1] + S.r * .6 + 2, z: GZ[g.z] }); }
  return out;
}
// встроенная гирлянда на верхней полке (room.js) не умела режимы: один раз превращаем её в три настоящие (цепочкой)
function adoptFairy(s) {
  // пока комната грузится с сервера, сцена скрыта (room.js show): не трогаем и не сохраняем состояние-заглушку
  const stg = root && root.querySelector('.rm-stage');
  if (!s || s.garlFairy || !stg || stg.style.visibility === 'hidden') return;
  const S0 = ((Room.ctx && Room.ctx().SHELVES) || [])[0]; if (!S0) return;
  if (!Array.isArray(s.garl)) s.garl = [];
  const y = S0.y + 4, w = S0.w / 3;
  for (let i = 0; i < 3; i++) s.garl.push({ u: uid(), a: [S0.x + i * w, y], b: [S0.x + (i + 1) * w, y], z: 1, sag: 22, st: 'mini', col: 'multi', c: '#ffcc66', md: 'music', br: 1 });
  s.garlFairy = 1; save();
}
function rebuild() {
  GL.list = garls().map(fixG).filter(Boolean);
  const s = st(); if (s) s.garl = GL.list;
  GL.bulbs = [];
  for (const g of GL.list) for (const b of bulbsOf(g)) { if (GL.bulbs.length >= MAXB) break; GL.bulbs.push(b); }
  GL.tw = new Float32Array(GL.bulbs.length);
  GL.v = new Float32Array(GL.bulbs.length);
  GL.rev++; GL.idleDrawn = false;
}
function bulbCol(b, now) {
  const g = b.g, P = GCOL[g.col];
  if (g.col === 'one') return g.c;
  if (g.col === 'rgb') return `hsl(${Math.round(((b.t * 360 + now * .03 + GL.beatN * 25) % 360) / 15) * 15}, 100%, 60%)`;
  const shift = g.md === 'beat' ? GL.beatN : 0;
  return P.c[(b.i + shift) % P.c.length];
}
// яркость каждой лампочки 0…1.5 по режиму и музыке
function gStep(fr) {
  const dt = fr.dt || .016, play = !!fr.playing, bands = fr.bands || [], now = fr.now;
  if (fr.beat) { GL.beatE = 1; GL.beatN++; }
  GL.beatE = Math.max(0, GL.beatE - dt * 3.2);
  GL.chase += dt * (play ? 3 + (fr.level || 0) * 14 : 1.2) + (fr.beat ? 1.2 : 0);
  const B = GL.bulbs, V = GL.v, TW = GL.tw;
  for (let k = 0; k < B.length; k++) {
    const b = B[k], g = b.g; let v;
    const idle = .38 + .12 * Math.sin(now / 900 + b.i * .7);
    switch (g.md) {
      case 'music': {
        if (!play) { v = idle; break; }
        const f = b.t * 7.99, i0 = f | 0, x = bands[i0] || 0, y = bands[Math.min(7, i0 + 1)] || 0;
        v = .12 + Math.pow(lerp(x, y, f - i0), 1.3) * 1.15 + GL.beatE * .25; break;
      }
      case 'beat': v = play ? .15 + GL.beatE * 1.2 + (fr.bass || 0) * .3 : idle; break;
      case 'chase': {
        // волна бежит по каждой гирлянде; на коротких (2–5 лампочек) период короче, чтобы бег был виден
        const P = clamp(b.n, 2, 6), ph = ((b.i - GL.chase * P / 6) % P + P) % P;
        v = .12 + Math.pow(Math.max(0, 1 - ph / (P * .37)), 2) * (play ? 1.15 : .85) + (play ? GL.beatE * .15 : 0); break;
      }
      case 'twinkle': {
        const rate = play ? .25 + (fr.level || 0) * 2.2 + (fr.hiHit ? 3 : 0) : .12;
        if (Math.random() < rate * dt) TW[k] = 1;
        TW[k] = Math.max(0, TW[k] - dt * (play ? 2.4 : 1.1));
        v = .22 + TW[k] * 1.1; break;
      }
      default: v = play ? .85 + (fr.bass || 0) * .25 : .8;
    }
    V[k] = clamp(v * g.br, 0, 1.6);
  }
}

/* ---- CSS: два canvas (на стене и на краю полок), размером с рамку гирлянд ---- */
const GC = [null, null];
const glowCache = new Map();
function glowSprite(col) {
  let c = glowCache.get(col); if (c) return c;
  c = mkCanvas(64, 64); const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, col); gr.addColorStop(.25, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalAlpha = .9; g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  if (glowCache.size > 120) glowCache.clear();
  glowCache.set(col, c); return c;
}
function cssLayout() {
  for (let z = 0; z < 2; z++) {
    const bs = GL.bulbs.filter(b => b.g.z === z), gs = GL.list.filter(g => g.z === z);
    let L = GC[z];
    if (!gs.length) { if (L && L.el) L.el.remove(); GC[z] = null; continue; }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const g of gs) for (let t = 0; t <= 1; t += .1) { const p = gPt(g, t); x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const pad = 70; x0 = Math.floor(x0 - pad); y0 = Math.floor(y0 - pad); x1 = Math.ceil(x1 + pad); y1 = Math.ceil(y1 + pad);
    if (!L) {
      L = GC[z] = { el: document.createElement('canvas'), st: mkCanvas(1, 1) };
      L.el.className = 'pt-garl pt-css g3';
    }
    L.x = x0; L.y = y0; L.w = x1 - x0; L.h = y1 - y0; L.bs = bs; L.gs = gs;
    if (L.el.width !== L.w || L.el.height !== L.h) { L.el.width = L.w; L.el.height = L.h; L.st.width = L.w; L.st.height = L.h; }
    L.el.style.cssText = `width:${L.w}px;height:${L.h}px;transform:translate3d(${x0}px,${y0}px,${GZ[z]}px)`;
    // неподвижное: провод и патроны
    const g = L.st.getContext('2d'); g.clearRect(0, 0, L.w, L.h); g.save(); g.translate(-x0, -y0);
    for (const q of gs) {
      g.strokeStyle = '#151612'; g.lineWidth = 2; g.lineCap = 'round'; g.beginPath();
      for (let i = 0; i <= 40; i++) { const p = gPt(q, i / 40); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }
      g.stroke();
      for (const e of [q.a, q.b]) { g.fillStyle = '#2b2b26'; g.beginPath(); g.arc(e[0], e[1], 3.2, 0, 7); g.fill(); }
    }
    for (const b of bs) { const r = GSTYLE[b.g.st].r; g.fillStyle = '#1d1d19'; g.fillRect(b.x - r * .45, b.y - r - 3, r * .9, 4); }
    g.restore();
  }
  attachGarlCss();
  GL.cssBuilt = GL.rev;
}
function attachGarlCss() {
  if (!world) return;
  for (let z = 0; z < 2; z++) {
    const L = GC[z]; if (!L) continue;
    if (L.el.parentNode !== world) {
      if (z === 0) { const ref = world.querySelector('.rm-hero') || null; world.insertBefore(L.el, ref); }
      else world.appendChild(L.el);
    }
  }
}
function shapePath(g, st, x, y, r) {
  g.beginPath();
  if (st === 'star') { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); }
  else if (st === 'retro') g.ellipse(x, y + r * .25, r * .72, r * 1.05, 0, 0, 7);
  else g.arc(x, y, r, 0, 7);
}
function cssDraw(now) {
  for (let z = 0; z < 2; z++) {
    const L = GC[z]; if (!L) continue;
    const g = L.el.getContext('2d');
    g.clearRect(0, 0, L.w, L.h); g.drawImage(L.st, 0, 0);
    g.save(); g.translate(-L.x, -L.y);
    const low = lowfx();
    for (let k = 0; k < GL.bulbs.length; k++) {
      const b = GL.bulbs[k]; if (b.g.z !== z) continue;
      const S = GSTYLE[b.g.st], v = GL.v[k], col = bulbCol(b, now);
      if (!low && v > .05) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, v * .6); const R = S.halo * (.45 + Math.min(v, 1.3) * .3); g.drawImage(glowSprite(col), b.x - R, b.y - R, R * 2, R * 2); }
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
      g.fillStyle = col; shapePath(g, b.g.st, b.x, b.y, S.r); g.fill();
      // тёмная лампочка — притушена, светлая — с белой серединкой
      g.globalAlpha = clamp(1 - v * 1.4, 0, .7); g.fillStyle = '#000'; g.fill();
      if (v > .55) { g.globalAlpha = Math.min(1, (v - .55) * 1.6); g.fillStyle = '#fff'; shapePath(g, b.g.st, b.x, b.y, S.r * .42); g.fill(); }
      g.globalAlpha = 1;
    }
    if (GL.sel && GL.list.includes(GL.sel) && GL.sel.z === z) selDraw(g, GL.sel);
    g.restore();
  }
}
function selDraw(g, q) {
  g.save(); g.setLineDash([6, 5]); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.5; g.beginPath();
  for (let i = 0; i <= 30; i++) { const p = gPt(q, i / 30); i ? g.lineTo(p[0], p[1] - 6) : g.moveTo(p[0], p[1] - 6); }
  g.stroke(); g.setLineDash([]);
  for (const e of [q.a, q.b]) { g.fillStyle = '#fff'; g.strokeStyle = '#e94560'; g.lineWidth = 2.5; g.beginPath(); g.arc(e[0], e[1], 7, 0, 7); g.fill(); g.stroke(); }
  g.restore();
}

/* ---- WebGL гирлянды ---- */
const COLC = new Map();
const G3 = { grp: null, wire: null, cores: {}, halo: null, light: null, col: null, rev: -1, selRev: '' };
function glGarlInit() {
  if (G3.grp || !glOn()) return;
  const T = Room3D.THREE;
  G3.grp = new T.Group(); Room3D.add(G3.grp);
  G3.col = new T.Color(); G3.tmp = new T.Color(); G3.m4 = new T.Matrix4();
  const gc = mkCanvas(64, 64), g = gc.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.22, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const gt = new T.CanvasTexture(gc);
  G3.halo = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: gt, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }), MAXB);
  G3.halo.renderOrder = 5; G3.halo.count = 0; G3.halo.frustumCulled = false; G3.grp.add(G3.halo);
  const star = new T.Shape(); for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .45 : 1; i ? star.lineTo(Math.cos(a) * r, Math.sin(a) * r) : star.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const geos = { mini: new T.CircleGeometry(1, 10), retro: new T.CircleGeometry(1, 14).scale(.72, 1.05, 1).translate(0, -.25, 0), star: new T.ShapeGeometry(star), ball: new T.SphereGeometry(1, 12, 8) };
  for (const k in geos) {
    const m = new T.InstancedMesh(geos[k], new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), MAXB);
    m.count = 0; m.renderOrder = 4; m.frustumCulled = false; G3.cores[k] = m; G3.grp.add(m);
    m.setColorAt(0, G3.col.set(0xffffff));
  }
  G3.halo.setColorAt(0, G3.col.set(0xffffff));
  G3.wireM = new T.MeshLambertMaterial({ color: 0x1a1b16, side: T.DoubleSide });
  G3.selM = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .7, depthTest: false, side: T.DoubleSide });
  G3.rev = -1;
}
function ribbon(T, gs, w, dy) {
  const pos = [], idx = [];
  for (const q of gs) {
    const N = 32, z = GZ[q.z] + .5, b0 = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const t = i / N, p = gPt(q, t), p2 = gPt(q, Math.min(1, t + .01)), p1 = gPt(q, Math.max(0, t - .01));
      let nx = -(p2[1] - p1[1]), ny = p2[0] - p1[0]; const l = Math.hypot(nx, ny) || 1; nx = nx / l * w / 2; ny = ny / l * w / 2;
      pos.push(p[0] + nx, -(p[1] + dy + ny), z, p[0] - nx, -(p[1] + dy - ny), z);
      if (i) { const a = b0 + (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
  }
  const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  return geo;
}
function glGarlBuild() {
  if (!G3.grp) return;
  const T = Room3D.THREE;
  if (G3.wire) { G3.grp.remove(G3.wire); G3.wire.geometry.dispose(); G3.wire = null; }
  if (GL.list.length) { G3.wire = new T.Mesh(ribbon(T, GL.list, 2.2, 0), G3.wireM); G3.wire.renderOrder = 3; G3.grp.add(G3.wire); }
  const cnt = {}; for (const k in G3.cores) cnt[k] = 0;
  const m4 = G3.m4, q = new T.Quaternion(), sc = new T.Vector3(), ps = new T.Vector3();
  for (let k = 0; k < GL.bulbs.length; k++) {
    const b = GL.bulbs[k], S = GSTYLE[b.g.st], m = G3.cores[b.g.st], j = cnt[b.g.st]++;
    b.ci = j;
    m4.compose(ps.set(b.x, -b.y, b.z + 1), q, sc.set(S.r, S.r, .25)); m.setMatrixAt(j, m4);
    m4.compose(ps.set(b.x, -b.y, b.z + .6), q, sc.set(S.halo * 1.5, S.halo * 1.5, 1)); G3.halo.setMatrixAt(k, m4);
  }
  for (const k in G3.cores) { const m = G3.cores[k]; m.count = cnt[k]; m.instanceMatrix.needsUpdate = true; }
  G3.halo.count = GL.bulbs.length; G3.halo.instanceMatrix.needsUpdate = true;
  // одна лампа на все гирлянды: добавляем при первой гирлянде (один раз перекомпилируются шейдеры)
  if (GL.list.length && !G3.light) { G3.light = new T.PointLight(0xffcc88, 0, 900, 1.4); G3.grp.add(G3.light); }
  if (G3.light && GL.bulbs.length) {
    let sx = 0, sy = 0, sz = 0; for (const b of GL.bulbs) { sx += b.x; sy += b.y; sz += b.z; }
    const n = GL.bulbs.length; Room3D.at(G3.light, sx / n, sy / n + 30, sz / n + 90);
  }
  G3.rev = GL.rev; G3.selRev = '';
}
function glSel() {
  const key = GL.sel && GL.list.includes(GL.sel) ? GL.sel.u + GL.rev : '';
  if (key === G3.selRev) return; G3.selRev = key;
  if (G3.sel) { G3.grp.remove(G3.sel); G3.sel.geometry.dispose(); G3.sel = null; }
  if (!key) return;
  const T = Room3D.THREE;
  G3.sel = new T.Mesh(ribbon(T, [GL.sel], 1.6, -7), G3.selM); G3.sel.renderOrder = 6; G3.grp.add(G3.sel);
  for (const e of [GL.sel.a, GL.sel.b]) { const d = new T.Mesh(new T.CircleGeometry(7, 16), G3.selM); Room3D.at(d, e[0], e[1], GZ[GL.sel.z] + 2); G3.sel.add(d); }
}
function glGarlFrame(now) {
  if (!G3.grp) return;
  if (G3.rev !== GL.rev) glGarlBuild();
  glSel();
  const T = Room3D.THREE, c = G3.col, tc = G3.tmp, low = Room3D.level === 0;
  let lr = 0, lg = 0, lb = 0, sum = 0;
  for (let k = 0; k < GL.bulbs.length; k++) {
    const b = GL.bulbs[k], v = GL.v[k];
    const cs = bulbCol(b, now); let cc = COLC.get(cs);
    if (!cc) { cc = new T.Color().setStyle(cs, T.SRGBColorSpace); if (COLC.size > 200) COLC.clear(); COLC.set(cs, cc); }
    c.copy(cc);
    tc.copy(c).multiplyScalar(.25 + Math.min(v, 1.4) * .75); G3.cores[b.g.st].setColorAt(b.ci, tc);
    tc.copy(c).multiplyScalar(Math.min(v, 1.5) * (low ? .3 : .42)); G3.halo.setColorAt(k, tc);
    lr += c.r * v; lg += c.g * v; lb += c.b * v; sum += v;
  }
  for (const k in G3.cores) { const m = G3.cores[k]; if (m.count && m.instanceColor) m.instanceColor.needsUpdate = true; }
  if (G3.halo.count && G3.halo.instanceColor) G3.halo.instanceColor.needsUpdate = true;
  if (G3.light) {
    if (sum > 0) { G3.light.color.setRGB(lr / sum, lg / sum, lb / sum); }
    G3.light.intensity = GL.bulbs.length ? clamp(sum / Math.max(8, GL.bulbs.length) * 2.2, 0, 2.6) * Math.min(1, GL.bulbs.length / 20 + .35) : 0;
  }
}

/* ================= режимы и указатель ================= */
let mode = '';           // '' | 'paint' | 'garl'
function setMode(m) {
  mode = m;
  if (!root) return;
  root.classList.toggle('pt-paint', m === 'paint');
  root.classList.toggle('pt-garl', m === 'garl');
  if (m !== 'garl') GL.sel = null;
  GL.idleDrawn = false;
  cursor();
}
function cursor() {
  const v = root && root.querySelector('.rm-view'); if (!v) return;
  if (mode === 'paint') {
    const d = clamp(Math.round(TOOLS[brush.t].w(brush.s) * fitK()), 4, 60), h = Math.ceil(d / 2) + 2, s = h * 2;
    const col = brush.t === 'erase' ? '#fff' : brush.c;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}"><circle cx="${h}" cy="${h}" r="${d / 2}" fill="none" stroke="#000" stroke-width="2.5" opacity=".55"/><circle cx="${h}" cy="${h}" r="${d / 2}" fill="none" stroke="${col}" stroke-width="1.3"/><circle cx="${h}" cy="${h}" r="1" fill="${col}"/></svg>`;
    v.style.setProperty('--pt-cur', `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${h} ${h}, crosshair`);
  } else v.style.removeProperty('--pt-cur');
}
// масштаб сцены на экране (для размера курсора): по ширине стены на экране
function fitK() { try { const a = wpt(0, 0, 0), b = wpt(100, 0, 0); return clamp(100 / Math.max(1, Math.abs(b[0] - a[0])), .3, 3); } catch (e) { return 1; } }
const inView = e => { const v = root && root.querySelector('.rm-view'); return !!(v && e.target && v.contains(e.target)); };
const blocked = () => !!document.querySelector('.dk-full');
let swallowClick = false;

function hitGarl(x, y, z) {
  let best = null, bd = 16;
  for (const g of GL.list) {
    if (g.z !== z) continue;
    for (let i = 0; i <= 40; i++) { const p = gPt(g, i / 40), d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = g; } }
  }
  return best;
}
function endOf(g, x, y) { if (!g) return null; if (Math.hypot(g.a[0] - x, g.a[1] - y) < 14) return 'a'; if (Math.hypot(g.b[0] - x, g.b[1] - y) < 14) return 'b'; return null; }
// край полки рядом? тогда гирлянда вешается на него (плоскость перед полками), иначе на стену
function shelfSnap(cx, cy) {
  const S = (Room.ctx && Room.ctx().SHELVES) || [];
  const [fx, fy] = wpt(cx, cy, GZ[1]);
  for (const s of S) if (fx > s.x - 24 && fx < s.x + s.w + 24 && fy > s.y - 26 && fy < s.y + 34) return { z: 1, p: [clamp(fx, s.x + 2, s.x + s.w - 2), s.y + 4] };
  return null;
}
function snapEnd(p, z, skip) {
  for (const g of GL.list) { if (g === skip || g.z !== z) continue; for (const e of [g.a, g.b]) if (Math.hypot(e[0] - p[0], e[1] - p[1]) < 16) return [e[0], e[1]]; }
  return p;
}
function garlDown(e) {
  // сначала концы выбранной, потом любая гирлянда, иначе новая
  for (const z of [1, 0]) {
    const [x, y] = wpt(e.clientX, e.clientY, GZ[z]);
    const end = endOf(GL.sel && GL.sel.z === z ? GL.sel : null, x, y);
    if (end) { GL.drag = { k: 'end', g: GL.sel, end, z }; return; }
  }
  // от конца любой гирлянды тянется новая (цепочкой), за середину — выбрать и двигать
  for (const z of [1, 0]) {
    const [x, y] = wpt(e.clientX, e.clientY, GZ[z]);
    if (GL.list.some(g => g.z === z && endOf(g, x, y))) { newGarl(snapEnd([x, y], z, null), z); return; }
  }
  for (const z of [1, 0]) {
    const [x, y] = wpt(e.clientX, e.clientY, GZ[z]), g = hitGarl(x, y, z);
    if (g) { GL.sel = g; GL.drag = { k: 'move', g, z, x, y, a: g.a.slice(), b: g.b.slice() }; refreshPanel(); GL.idleDrawn = false; return; }
  }
  const sn = shelfSnap(e.clientX, e.clientY), z = sn ? 1 : 0, p = sn ? sn.p : wpt(e.clientX, e.clientY, 0);
  newGarl(snapEnd(p, z, null), z);
}
function newGarl(a, z) {
  const g = fixG({ u: uid(), a: a.slice(), b: a.slice(), z, sag: gdef.sag, st: gdef.st, col: gdef.col, c: gdef.c, md: gdef.md, br: gdef.br });
  garls().push(g); GL.sel = g; GL.drag = { k: 'new', g, z };
  rebuild();
}
function garlMove(e) {
  const d = GL.drag; if (!d) return;
  const [x, y] = wpt(e.clientX, e.clientY, GZ[d.z]);
  if (d.k === 'move') { const dx = x - d.x, dy = y - d.y; d.g.a = [d.a[0] + dx, d.a[1] + dy]; d.g.b = [d.b[0] + dx, d.b[1] + dy]; d.moved = d.moved || Math.hypot(dx, dy) > 3; }
  else {
    let p = [x, y];
    if (d.z === 1) { const sn = shelfSnap(e.clientX, e.clientY); if (sn && sn.z === 1) p = sn.p; }
    p = snapEnd(p, d.z, d.g);
    if (d.k === 'new') d.g.b = p; else d.g[d.end] = p;
  }
  GL.needRebuild = true;
}
function garlUp() {
  const d = GL.drag; GL.drag = null; if (!d) return;
  if (d.k === 'new' && Math.hypot(d.g.b[0] - d.g.a[0], d.g.b[1] - d.g.a[1]) < 24) {
    // просто клик в пустоту: снять выделение, а не вешать гирлянду-точку
    const s = st(); s.garl = garls().filter(g => g !== d.g); GL.sel = null; rebuild(); refreshPanel(); return;
  }
  rebuild(); save(); refreshPanel();
  if (d.k === 'new') sfx('click');
}
function sfx(k) { try { Room.sfx && Room.sfx(k); } catch (e) {} }
function delSel() {
  if (!GL.sel) return;
  const s = st(); s.garl = garls().filter(g => g !== GL.sel); GL.sel = null; rebuild(); save(); refreshPanel();
}

window.addEventListener('pointerdown', e => {
  if (!mode || !inView(e) || blocked()) return;
  if (e.button !== 0 && !(mode === 'paint' && e.button === 2)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  swallowClick = true;
  try { e.target.releasePointerCapture && e.target.releasePointerCapture(e.pointerId); } catch (er) {}
  if (mode === 'paint') startStroke(e, e.button === 2 || e.buttons === 32);
  else garlDown(e);
}, true);
window.addEventListener('pointermove', e => {
  if (stroke) { if (e.buttons === 0) { endStroke(); return; } moveStroke(e); e.stopImmediatePropagation(); }
  else if (GL.drag) { if (e.buttons === 0) { garlUp(); return; } garlMove(e); e.stopImmediatePropagation(); }
}, true);
const up = e => {
  if (stroke) { endStroke(); e.stopImmediatePropagation(); }
  else if (GL.drag) { garlUp(); e.stopImmediatePropagation(); }
};
window.addEventListener('pointerup', up, true);
window.addEventListener('pointercancel', up, true);
window.addEventListener('blur', () => { if (stroke) endStroke(); if (GL.drag) garlUp(); });
window.addEventListener('click', e => { if (swallowClick && inView(e)) { e.stopImmediatePropagation(); e.preventDefault(); } swallowClick = false; }, true);
window.addEventListener('contextmenu', e => { if (mode && inView(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
window.addEventListener('wheel', e => {
  if (!mode || !inView(e)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const d = e.deltaY < 0 ? 1 : -1;
  if (mode === 'paint') { brush.s = clamp(brush.s + d * (brush.s > 12 ? 2 : 1), 1, 40); saveBrush(); cursor(); refreshPanel(); }
  else if (GL.sel) { GL.sel.sag = clamp(GL.sel.sag + d * -8, 0, 260); gdef.sag = GL.sel.sag; rebuild(); save(); refreshPanel(); }
}, { capture: true, passive: false });
window.addEventListener('keydown', e => {
  if (!mode || !window.Room || !Room.visible) return;
  const tag = (document.activeElement || {}).tagName || '';
  if (/INPUT|TEXTAREA|SELECT/.test(tag) && e.key !== 'Escape') return;
  if (e.key === 'Escape' && !blocked()) { e.preventDefault(); e.stopImmediatePropagation(); if (mode === 'garl' && GL.sel) { GL.sel = null; refreshPanel(); } else closePan(); return; }
  if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z' || e.code === 'KeyZ') && mode === 'paint') { e.preventDefault(); e.stopImmediatePropagation(); if (!stroke) undo(); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && mode === 'garl' && GL.sel) { e.preventDefault(); e.stopImmediatePropagation(); delSel(); }
}, true);

/* ================= кадр ================= */
function onFrame(e) {
  const fr = e.detail; if (!fr) return;
  if (GL.needRebuild) { GL.needRebuild = false; rebuild(); }
  if (!GL.bulbs.length && !GL.list.length) { if (GC[0] || GC[1]) cssLayout(); return; }
  gStep(fr);
  if (glOn()) return; // WebGL рисует в Room3D.onFrame
  if (GL.cssBuilt !== GL.rev) cssLayout();
  // CSS-холсты: ~30 кадров, а без музыки в ровном свете — один раз
  const anim = fr.playing || GL.list.some(g => g.md !== 'steady') || GL.sel;
  if (!anim && GL.idleDrawn) return;
  if (fr.now - GL.lastCss < (lowfx() ? 100 : 33)) return;
  GL.lastCss = fr.now; GL.idleDrawn = true;
  cssDraw(fr.now);
}
window.addEventListener('room-frame', onFrame);
let offGl = null;
function gl3Init() {
  if (!glOn() || offGl) return;
  glPaintInit(); glGarlInit();
  offGl = Room3D.onFrame(fr => { if (!glOn()) return; glPaintFrame(fr.now); glGarlFrame(fr.now); });
}
window.addEventListener('room3d-ready', () => setTimeout(gl3Init, 0));
window.addEventListener('room3d-off', () => { GL.cssBuilt = -1; GL.idleDrawn = false; });

window.addEventListener('room-render', e => {
  ctx = e.detail || (Room.ctx && Room.ctx()); root = ctx.root; world = ctx.world;
  const s = st();
  if (s && GL.stateRef !== s) { GL.stateRef = s; GL.sel = null; adoptFairy(s); rebuild(); }
  if (root) root.classList.toggle('pt-own-fairy', !!(s && s.garlFairy));
  if (PT.main) attachCss();
  GL.cssBuilt = -1;
  loadDrawing();
  gl3Init();
  if (root) { root.classList.toggle('pt-paint', mode === 'paint'); root.classList.toggle('pt-garl', mode === 'garl'); }
});
window.addEventListener('room-hide', () => { if (stroke) endStroke(); if (GL.drag) garlUp(); closePan(); flushNow(); });

/* ================= панель ================= */
let pan = null, tab = 'paint';
const IC = {
  paint: '<path d="M4 20l1.2-4.6L15.8 4.8a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8z"/><path d="M13.6 7l3.4 3.4"/>',
  garl: '<path d="M2.5 5c4.5 5 14.5 5 19 0"/><path d="M7 8.3v1.6M12 9.4v1.6M17 8.3v1.6"/><circle cx="7" cy="12" r="1.9"/><circle cx="12" cy="13" r="1.9"/><circle cx="17" cy="12" r="1.9"/>'
};
const svgI = k => `<svg class="bi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${IC[k]}</svg>`;
function ensureBarBtns() {
  root = root || document.getElementById('room');
  const bar = root && root.querySelector('.rm-bar'); if (!bar) return;
  for (const [k, t] of [['paint', 'Рисовать'], ['garl', 'Гирлянды']]) {
    if (bar.querySelector(`.pt-barbtn[data-pt="${k}"]`)) continue;
    const b = document.createElement('button');
    b.className = 'pt-barbtn'; b.dataset.pt = k;
    b.innerHTML = svgI(k) + `<b>${E(trR(t))}</b>`;
    b.onclick = ev => { ev.stopPropagation(); if (pan && tab === k) closePan(); else openPan(k); };
    const sep = bar.querySelector('.rm-bar-sep');
    bar.insertBefore(b, sep || null);
  }
  for (const b of bar.querySelectorAll('.pt-barbtn')) b.classList.toggle('on', !!pan && tab === b.dataset.pt);
  if (!bar._pt) { bar._pt = 1; bar.addEventListener('click', ev => { if (pan && (ev.target.closest('[data-p]') || ev.target.closest('.dk-barbtn') || (ev.target.closest('button') && !ev.target.closest('.pt-barbtn') && !ev.target.closest('.rm-fs')))) closePan(true); }, true); }
}
function openPan(k) {
  if (!root) return;
  tab = k;
  if (!pan) {
    for (const o of root.querySelectorAll('.rm-pan:not(.pt-pan)')) if (!o.hidden) { const x = o.querySelector('.pan-x'); if (x) x.click(); }
    pan = document.createElement('div'); pan.className = 'rm-pan pt-pan';
    root.appendChild(pan); root.classList.add('pan');
    pan.addEventListener('click', panClick); pan.addEventListener('input', panInput);
    window.dispatchEvent(new Event('resize'));
  }
  setMode(k); refreshPanel(); ensureBarBtns();
}
function closePan(keepPanClass) {
  if (!pan) { if (mode) setMode(''); return; }
  pan.remove(); pan = null; setMode('');
  ensureBarBtns();
  if (keepPanClass !== true && root) { const other = root.querySelector('.rm-pan:not(.pt-pan)'); if (!other || other.hidden) root.classList.remove('pan'); window.dispatchEvent(new Event('resize')); }
}
const btn = (attr, v, on, html, extra) => `<button data-${attr}="${v}" class="${on ? 'on' : ''}" ${extra || ''}>${html}</button>`;
function refreshPanel() {
  if (!pan) return;
  const T = (s) => E(trR(s));
  const tabs = `<div class="pk-list pt-tabs">${btn('tab', 'paint', tab === 'paint', svgI('paint') + ' <span>' + T('Рисунок') + '</span>')}${btn('tab', 'garl', tab === 'garl', svgI('garl') + ' <span>' + T('Гирлянды') + '</span>')}</div>`;
  let h = `<div class="pan-h"><b>${T(tab === 'paint' ? 'Рисовать на стене' : 'Гирлянды')}</b><button class="pan-x" title="${T('Закрыть')}">✕</button></div>` + tabs;
  if (tab === 'paint') {
    h += `<p class="pan-tip">${T('Рисуй мышью прямо по стене. Правая кнопка — ластик, колесо — толщина, Ctrl+Z — отменить.')}</p>
      <h4>${T('Чем рисовать')}</h4><div class="pk-list">${Object.keys(TOOLS).map(k => btn('tool', k, brush.t === k, `${TOOL_IC[k]} <span>${T(TOOLS[k].n)}</span>`)).join('')}</div>
      <h4>${T('Цвет')}</h4><div class="pt-cols">${PAL.map(c => btn('col', c, brush.c === c && brush.t !== 'erase', '', `style="background:${c}" title="${c}"`)).join('')}<label class="pt-own" title="${T('Свой цвет')}"><input type="color" data-in="col" value="${brush.c}"><span style="background:${brush.c}"></span></label></div>
      <h4>${T('Толщина')}: <span class="pt-sv">${brush.s}</span></h4><input class="pt-range" type="range" min="1" max="40" step="1" value="${brush.s}" data-in="size">
      <h4>${T('Стена')}</h4><div class="pk-list">${btn('act', 'undo', false, '↶ <span>' + T('Отменить') + '</span>')}${btn('act', 'clear', false, '🗑 <span>' + T('Стереть всё') + '</span>', 'class="warn"')}</div>`;
  } else {
    const g = GL.sel && GL.list.includes(GL.sel) ? GL.sel : null, c = g || gdef;
    h += `<p class="pan-tip">${T('Зажми мышь и протяни линию по стене или по краю полки — там повиснет гирлянда. Клик по гирлянде выбирает её: тяни за концы, колесо — провисание, Delete — убрать.')}</p>
      <div class="pt-who">${T(g ? 'Выбранная гирлянда' : 'Новые гирлянды')}${g ? ` <button data-act="desel">${T('Снять выбор')}</button>` : ''}</div>
      <h4>${T('Лампочки')}</h4><div class="pk-list">${Object.keys(GSTYLE).map(k => btn('gst', k, c.st === k, T(GSTYLE[k].n))).join('')}</div>
      <h4>${T('Цвет')}</h4><div class="pk-list">${Object.keys(GCOL).map(k => btn('gcol', k, c.col === k, `<i class="swt" style="background:${k === 'rgb' ? 'linear-gradient(90deg,#f33,#fd3,#3e6,#3af,#c5f)' : k === 'one' ? c.c : `linear-gradient(90deg,${GCOL[k].c.join(',')})`}"></i>${T(GCOL[k].n)}`)).join('')}${c.col === 'one' ? `<label class="pt-own" title="${T('Свой цвет')}"><input type="color" data-in="gc" value="${c.c}"><span style="background:${c.c}"></span></label>` : ''}</div>
      <h4>${T('Как светит')}</h4><div class="pk-list">${Object.keys(GMODE).map(k => btn('gmd', k, c.md === k, T(GMODE[k]))).join('')}</div>
      <h4>${T('Яркость')}</h4><input class="pt-range" type="range" min="20" max="200" step="5" value="${Math.round(c.br * 100)}" data-in="br">
      ${g ? `<h4>${T('Провисание')}</h4><input class="pt-range" type="range" min="0" max="260" step="2" value="${Math.round(g.sag)}" data-in="sag">` : ''}
      <div class="pk-list pt-acts">${GL.list.length ? btn('act', 'gall', false, T('Так же для всех')) : ''}${g ? btn('act', 'gdel', false, '🗑 <span>' + T('Убрать гирлянду') + '</span>', 'class="warn"') : ''}${GL.list.length ? btn('act', 'gclr', false, T('Убрать все гирлянды'), 'class="warn"') : ''}</div>
      <p class="pan-tip">${T('Под музыку — каждая лампочка своя частота: слева басы, справа верха.')}</p>`;
  }
  pan.innerHTML = h;
}
function sure(b, txt) { if (b.dataset.sure === '1') return true; b.dataset.sure = '1'; const s = b.querySelector('span') || b; s.textContent = trR(txt); return false; }
function applyG(k, v) {
  const g = GL.sel && GL.list.includes(GL.sel) ? GL.sel : null;
  gdef[k] = v; saveGdef();
  if (g) { g[k] = v; rebuild(); save(); }
}
function panClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  if (b.classList.contains('pan-x')) { closePan(); return; }
  const d = b.dataset;
  if (d.tab) { openPan(d.tab); return; }
  if (d.tool) { brush.t = d.tool; saveBrush(); cursor(); }
  else if (d.col) { brush.c = d.col; if (brush.t === 'erase') brush.t = 'marker'; saveBrush(); cursor(); }
  else if (d.gst) applyG('st', d.gst);
  else if (d.gcol) applyG('col', d.gcol);
  else if (d.gmd) applyG('md', d.gmd);
  else if (d.act === 'undo') undo();
  else if (d.act === 'clear') { if (!sure(b, 'Точно стереть всё?')) return; clearAll(); }
  else if (d.act === 'desel') GL.sel = null;
  else if (d.act === 'gdel') delSel();
  else if (d.act === 'gall') { const g = GL.sel && GL.list.includes(GL.sel) ? GL.sel : gdef; for (const q of GL.list) Object.assign(q, { st: g.st, col: g.col, c: g.c, md: g.md, br: g.br }); rebuild(); save(); }
  else if (d.act === 'gclr') { if (!sure(b, 'Точно убрать все?')) return; const s = st(); s.garl = []; GL.sel = null; rebuild(); save(); }
  else return;
  refreshPanel();
}
function panInput(e) {
  const t = e.target, k = t.dataset.in; if (!k) return;
  if (k === 'size') { brush.s = +t.value; saveBrush(); cursor(); const s = pan.querySelector('.pt-sv'); if (s) s.textContent = brush.s; return; }
  if (k === 'col') { brush.c = t.value; if (brush.t === 'erase') brush.t = 'marker'; saveBrush(); cursor(); t.nextElementSibling.style.background = t.value; return; }
  if (k === 'gc') { applyG('c', t.value); t.nextElementSibling.style.background = t.value; return; }
  if (k === 'br') { applyG('br', +t.value / 100); return; }
  if (k === 'sag') { if (GL.sel) { GL.sel.sag = +t.value; gdef.sag = GL.sel.sag; saveGdef(); GL.needRebuild = true; save(); } }
}
// после выбора цвета в системном окне перерисовать панель (кнопки палитры)
document.addEventListener('change', e => { if (pan && pan.contains(e.target) && e.target.type === 'color') refreshPanel(); });

window.addEventListener('room-bar', () => ensureBarBtns());
window.RoomPaint = {
  open: openPan, close: closePan, undo, clear: clearAll,
  // для проверок: нарисовать линию в мировых координатах и повесить гирлянду
  _line(x0, y0, x1, y1, t, c, s) {
    ensureCanvases(); attachCss();
    PT.kx.clearRect(0, 0, CW, CH); PT.kx.drawImage(PT.main, 0, 0);
    const T0 = TOOLS[t || 'marker'], [a, b] = toC(x0, y0), [cx2, cy2] = toC(x1, y1);
    stroke = { t: t || 'marker', a: T0.a, w: T0.w(s || 8) * K, pr: 1, c: c || '#ff3b30', pts: [[a, b]], bb: [a, b, a, b], cx: t === 'erase' ? PT.mx : PT.bx };
    PT.buf.style.opacity = stroke.a; PT.buf.style.visibility = '';
    const n = 24; for (let i = 1; i <= n; i++) { const p0 = [lerp(a, cx2, (i - 1) / n), lerp(b, cy2, (i - 1) / n)], p1 = [lerp(a, cx2, i / n), lerp(b, cy2, i / n) + Math.sin(i / n * Math.PI * 2) * 30]; seg(p0[0], p0[1], p0[0], p0[1], p1[0], p1[1], stroke.w); stroke.pts.push(p1); }
    endStroke();
  },
  _garl(a, b, o) { const g = fixG(Object.assign({ u: uid(), a, b, z: 0, sag: 40, st: 'mini', col: 'multi', md: 'music', br: 1, c: '#ffcc66' }, o || {})); garls().push(g); rebuild(); save(); return g.u; },
  _stats: () => ({ mode, garl: GL.list.length, bulbs: GL.bulbs.length, tiles: PT.tiles.filter(t => t && t.mesh.visible).length, has: PT.has, undo: PT.undo.length, gl: glOn(), css: [!!(GC[0] && GC[0].el.isConnected), !!(GC[1] && GC[1].el.isConnected)], wrap: !!(PT.wrap && PT.wrap.isConnected) }),
  _save: () => saveDrawing(),
  _v: () => Array.from(GL.v || []).map(v => +v.toFixed(2)),
  _list: () => GL.list.map(g => ({ z: g.z, md: g.md, n: GL.bulbs.filter(b => b.g === g).length })),
  _png: () => PT.main ? PT.main.toDataURL() : ''
};
if (window.Room && Room.visible) { root = document.getElementById('room'); ensureBarBtns(); try { Room.refresh(); } catch (e) {} }
})();
