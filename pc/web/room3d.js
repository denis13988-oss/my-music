/* My Music · музыкальный уголок на WebGL (three.js, лежит локально в exe).
   Слой под CSS-сценой: рисует тяжёлое (стену, пол, окно с улицей, полки, тумбу, часы, свет),
   а CSS-слой сверху остаётся для мелочей, пока модули не перенесены. Камера та же, что у CSS:
   perspective 1500, перспектива из точки (ox, oy) сцены, масштаб fitK. Мир: x вправо, y вниз (CSS),
   z к зрителю. В three: (x, -y, z). Помощники R3.at()/R3.box() принимают CSS-координаты.
   API для модулей: window.Room3D (см. /mnt/project-files/room/webgl-api.md). */
(function () {
  'use strict';
  if (window.Room3D) return;
  const T = window.THREE;
  const P = 1500;
  const R3 = window.Room3D = {
    THREE: T, ready: false, scene: null, camera: null, renderer: null,
    level: 2, quality: 'auto', fps: 0, onFrame: fn => (frameCbs.add(fn), () => frameCbs.delete(fn)),
    add, remove, pickable, box, at, mat, texCanvas, texUrl, toWorld, project, surface: id => SURF[id] || null, surfaces: () => SURF,
    setQuality, stats: () => ({ level: R3.level, quality: R3.quality, fps: R3.fps, calls: renderer ? renderer.info.render.calls : 0, tris: renderer ? renderer.info.render.triangles : 0 })
  };
  const frameCbs = new Set(), picks = [];
  let C = null, renderer = null, scene = null, camera = null, canvas = null, rootEl = null, viewEl = null;
  let G = {}; // свои объекты ядра
  const SURF = {};
  const css = (x, y, z) => new T.Vector3(x, -y, z || 0);
  function at(obj, x, y, z) { obj.position.set(x, -y, z || 0); return obj; }

  /* ---------- материалы и текстуры ---------- */
  const texCache = new Map();
  function texUrl(url, fn) {
    if (texCache.has(url)) { const t = texCache.get(url); if (fn) { if (t.userData.ok) fn(t); else t.userData.q.push(fn); } return t; }
    const t = new T.Texture(); t.colorSpace = T.SRGBColorSpace; texCache.set(url, t); t.userData.q = fn ? [fn] : [];
    const im = new Image(); im.decoding = 'async';
    im.onload = () => { t.image = im; t.needsUpdate = true; t.userData.ok = 1; for (const f of t.userData.q) f(t); t.userData.q = []; };
    im.src = url; return t;
  }
  function texCanvas(c) { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = renderer ? Math.min(4, renderer.capabilities.getMaxAnisotropy()) : 1; return t; }
  function mat(o) {
    if (typeof o === 'string' || typeof o === 'number') o = { color: o };
    return new T.MeshLambertMaterial(o);
  }
  // коробка в CSS-координатах: левый верхний задний угол (x, y, z), размеры w×h×d (d — вглубь к зрителю)
  function box(x, y, z, w, h, d, m) {
    const ms = Array.isArray(m) ? m : m || mat(0x888888);
    const b = new T.Mesh(new T.BoxGeometry(w, h, d), ms);
    b.position.set(x + w / 2, -(y + h / 2), z + d / 2);
    return b;
  }
  function add(obj, opt) { (opt && opt.parent || scene).add(obj); if (opt && opt.pick) pickable(obj, opt.pick); return obj; }
  function remove(obj) { if (!obj) return; obj.parent && obj.parent.remove(obj); for (let i = picks.length; i--;) if (picks[i].obj === obj) picks.splice(i, 1); }
  // клики по 3D: pick = { down(e, hit), click(e, hit), cursor }
  function pickable(obj, h) { picks.push({ obj, h }); return obj; }

  /* ---------- камера, совпадающая с CSS ---------- */
  const camS = { W: 1, H: 1, k: 1, tx: 0, ty: 0, ox: 820, oy: 170, key: '' };
  function camUpdate() {
    const c = C.cam(); const W = c.W || viewEl.clientWidth || 1, H = c.H || viewEl.clientHeight || 1; // размер из ядра: чтение clientWidth каждый кадр пересчитывало стили
    const tx = c.fitX + c.camX * 230 * c.fitK, ty = c.fitY, ox = 820 + c.par[0] * 210, oy = 170 + c.par[1] * 90;
    const key = [W, H, tx.toFixed(2), ty.toFixed(2), c.fitK.toFixed(5), ox.toFixed(1), oy.toFixed(1)].join();
    if (key === camS.key) return false;
    Object.assign(camS, { W, H, k: c.fitK, tx, ty, ox, oy, key });
    const n = 20, f = 6000, s = n / P;
    const xl = -tx / c.fitK, xr = (W - tx) / c.fitK, yt = -ty / c.fitK, yb = (H - ty) / c.fitK;
    camera.position.set(ox, -oy, P); camera.updateMatrixWorld(true);
    camera.projectionMatrix.makePerspective((xl - ox) * s, (xr - ox) * s, (oy - yt) * s, (oy - yb) * s, n, f);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    return true;
  }
  function toWorld(cx, cy, z) { // экран → CSS-мир на плоскости z
    const r = viewEl.getBoundingClientRect();
    const ndc = new T.Vector3(((cx - r.left) / camS.W) * 2 - 1, -((cy - r.top) / camS.H) * 2 + 1, .5).unproject(camera);
    const o = camera.position, dz = ndc.z - o.z, t = ((z || 0) - o.z) / dz;
    return [o.x + (ndc.x - o.x) * t, -(o.y + (ndc.y - o.y) * t)];
  }
  function project(x, y, z) { const v = css(x, y, z).project(camera); return [(v.x + 1) / 2 * camS.W, (1 - v.y) / 2 * camS.H]; }

  /* ---------- качество ---------- */
  // 2 — высокое (тени, полное разрешение), 1 — среднее, 0 — низкое (меньше пикселей, 30 кадров)
  const Q = { samples: [], lastDrop: 0, good: 0 };
  function pickLevel() {
    const lf = !!window.LOWFX || document.documentElement.classList.contains('lowfx');
    const q = R3.quality = localStorage.getItem('room3dQ') || 'auto';
    if (lf || q === 'low') return 0;
    if (q === 'high') return 2;
    return Q.auto == null ? 2 : Q.auto;
  }
  function applyLevel(l) {
    R3.level = l;
    const dpr = window.devicePixelRatio || 1;
    renderer.setPixelRatio(l === 2 ? Math.min(dpr, 1.5) : l === 1 ? Math.min(dpr, 1.25) : Math.min(dpr, 1) * .8);
    renderer.setSize(camS.W, camS.H, false);
    const sh = l === 2;
    if (renderer.shadowMap.enabled !== sh) {
      renderer.shadowMap.enabled = sh;
      scene.traverse(o => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => m.needsUpdate = true); } });
    }
    if (rootEl) rootEl.dataset.q = l;
    window.dispatchEvent(new CustomEvent('room3d-quality', { detail: { level: l } }));
  }
  function setQuality(q) { localStorage.setItem('room3dQ', q); Q.auto = null; Q.samples = []; applyLevel(pickLevel()); }
  function adapt(dt, now) {
    Q.samples.push(dt); if (Q.samples.length > 90) Q.samples.shift();
    if (Q.samples.length < 60) return;
    const avg = Q.samples.reduce((a, b) => a + b, 0) / Q.samples.length;
    R3.fps = Math.round(1 / avg);
    if (R3.quality !== 'auto' || R3.level === 0) return;
    // кадры дольше ~22 мс две секунды подряд — опускаем качество на ступень (не чаще раза в 4 с)
    if (avg > 1 / 45 && now - Q.lastDrop > 4000) { Q.lastDrop = now; Q.auto = R3.level - 1; Q.samples = []; applyLevel(Q.auto); }
  }

  /* ---------- сцена ---------- */
  function build() {
    const S = C.consts, st = C.state();
    scene = R3.scene = new T.Scene();
    camera = R3.camera = new T.PerspectiveCamera(30, 1, 20, 6000);
    // свет: мягкий общий, тёплая лампа у проигрывателя, холодный из окна, цветная подсветка полок
    G.hemi = new T.HemisphereLight(0xfff4e6, 0x3a2a20, 2); scene.add(G.hemi);
    G.sun = new T.DirectionalLight(0xdfe8ff, 1.3); G.sun.position.set(-600, 300, 900); G.sun.target.position.set(800, -500, 0);
    scene.add(G.sun, G.sun.target);
    G.sun.castShadow = true; G.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(G.sun.shadow.camera, { left: -1300, right: 1300, top: 900, bottom: -900, near: 10, far: 3000 }); G.sun.shadow.bias = -.0015;
    G.lamp = new T.PointLight(0xffc98a, 0, 1400, 1.2); at(G.lamp, S.CAB.x + 745, S.CAB.y - 120, 140); scene.add(G.lamp);
    G.led = new T.PointLight(0xff7040, 0, 900, 1.5); at(G.led, S.SHELVES[0].x + S.SHELVES[0].w / 2, S.SHELVES[1].y + 60, 260); scene.add(G.led);

    // стена
    G.wallM = mat({ color: 0xffffff });
    G.wall = new T.Mesh(new T.PlaneGeometry(3400, 2000), G.wallM); at(G.wall, -900 + 1700, -700 + 1000, 0); G.wall.receiveShadow = true; scene.add(G.wall);
    // пол: доски из той же текстуры дерева
    G.floorM = mat({ color: 0xffffff });
    G.floor = new T.Mesh(new T.PlaneGeometry(3400, 900), G.floorM); G.floor.rotation.x = -Math.PI / 2; at(G.floor, -900 + 1700, 970, 450); G.floor.receiveShadow = true; scene.add(G.floor);
    // плинтус
    scene.add(box(-900, 950, 0, 3400, 20, 8, mat(0x2a201a)));
    buildWindow(S);
    buildShelves(S);
    buildCab(S);
    buildClock();
    applyLook(st);
    SURF.wall = { id: 'wall', z: 0 };
  }
  function buildWindow(S) {
    const { x, y, w, h } = S.WIN;
    G.win = new T.Group(); scene.add(G.win);
    G.winTex = null; G.winM = new T.MeshBasicMaterial({ color: 0xffffff });
    G.winPlane = new T.Mesh(new T.PlaneGeometry(w, h), G.winM); at(G.winPlane, x + w / 2, y + h / 2, 1); G.win.add(G.winPlane);
    const fr = mat(0xefe9df), fr2 = mat(0xe6dfd3), sill = mat(0xece5da);
    const parts = [[x - 14, y - 18, 0, w + 28, 22, 30, fr], [x - 14, y + h - 4, 0, w + 28, 22, 30, fr], [x + w - 8, y, 0, 22, h, 30, fr],
      [x + w / 2 + 60, y, 0, 14, h, 18, fr2], [x, y + h * .42, 0, w, 12, 18, fr2], [x - 30, y + h + 18, 0, w + 60, 16, 110, sill]];
    for (const p of parts) { const b = box(...p); b.castShadow = b.receiveShadow = true; G.win.add(b); }
    // блик на стекле
    const gc = document.createElement('canvas'); gc.width = 256; gc.height = 256; const g = gc.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 256, 140); gr.addColorStop(0, 'rgba(255,255,255,.16)'); gr.addColorStop(.35, 'rgba(255,255,255,0)'); gr.addColorStop(.6, 'rgba(255,255,255,.07)'); gr.addColorStop(.7, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    const glass = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: texCanvas(gc), transparent: true, depthWrite: false }));
    at(glass, x + w / 2, y + h / 2, 3); G.win.add(glass);
  }
  function buildShelves(S) {
    G.shelves = []; G.leds = [];
    S.SHELVES.forEach((s, i) => {
      const grp = new T.Group(); scene.add(grp);
      const b = box(s.x, s.y, 0, s.w, 16, S.SHELF_D, null); b.castShadow = b.receiveShadow = true; grp.add(b);
      for (const bx of [40, s.w - 64]) { const k = box(s.x + bx, s.y + 16, 0, 24, 40, 70, null); k.castShadow = true; grp.add(k); }
      const led = box(s.x + 6, s.y + 14, S.SHELF_D - 10, s.w - 12, 3, 4, new T.MeshBasicMaterial({ color: 0xff8050 }));
      grp.add(led); G.leds.push(led);
      G.shelves.push(grp);
      SURF['shelf' + i] = { id: 'shelf' + i, x: s.x, y: s.y, w: s.w, z0: 0, z1: S.SHELF_D, obj: grp };
    });
    G.shGlow = G.shelves.map(() => 0);
  }
  function cabFrontCanvas(m) {
    const W = 860, H = 330, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    g.fillStyle = m.front; g.fillRect(0, 0, W, H);
    // двери слева и справа, в середине ниша с пластинками
    const door = (x, w) => {
      g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x, 12, w, H - 24);
      g.fillStyle = m.front; g.fillRect(x + 3, 15, w - 6, H - 30);
      const gr = g.createLinearGradient(0, 15, 0, H - 15); gr.addColorStop(0, 'rgba(255,255,255,.10)'); gr.addColorStop(1, 'rgba(0,0,0,.12)');
      g.fillStyle = gr; g.fillRect(x + 3, 15, w - 6, H - 30);
    };
    door(12, 286); door(W - 298, 286);
    const brass = (x) => { const gr = g.createLinearGradient(x, 0, x + 8, 0); gr.addColorStop(0, '#8a6a2e'); gr.addColorStop(.5, '#f0d28a'); gr.addColorStop(1, '#8a6a2e'); g.fillStyle = gr; g.fillRect(x, H / 2 - 10, 8, 100); };
    brass(270); brass(W - 278);
    const cx = 310, cw = W - 620;
    g.fillStyle = '#1a1310'; g.fillRect(cx, 12, cw, H - 24);
    const hs = [12, 200, 340, 28, 270, 48, 190, 0, 300, 120, 220, 160, 30, 250, 80, 330, 140, 10, 210, 280];
    let x = cx + 10;
    for (let i = 0; x < cx + cw - 14; i++) {
      const w = 8 + (i * 7) % 6, hh = hs[i % hs.length];
      g.fillStyle = `hsl(${hh} ${35 + (i * 13) % 30}% ${22 + (i * 11) % 26}%)`; g.fillRect(x, 40 + (i % 3) * 4, w, H - 60 - (i % 3) * 4);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x + w - 1, 40, 1, H - 60);
      x += w + 1;
    }
    const sh = g.createLinearGradient(0, 12, 0, 70); sh.addColorStop(0, 'rgba(0,0,0,.55)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sh; g.fillRect(cx, 12, cw, 58);
    return c;
  }
  function buildCab(S) {
    const { x, y, w, h, d } = S.CAB;
    G.cab = new T.Group(); scene.add(G.cab);
    G.cabFrontM = mat({ color: 0xffffff });
    G.cabM = [mat(0xffffff), mat(0xffffff), mat(0xffffff), mat(0xffffff), G.cabFrontM, mat(0xffffff)]; // +x −x +y −y +z −z
    G.cabBox = box(x, y, 0, w, h, d, G.cabM); G.cabBox.castShadow = G.cabBox.receiveShadow = true; G.cab.add(G.cabBox);
    // мягкая тень на полу под тумбой (дешевле теней на слабом профиле)
    const sc = document.createElement('canvas'); sc.width = sc.height = 128; const g = sc.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 10, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    G.blob = new T.Mesh(new T.PlaneGeometry(w + 160, d + 200), new T.MeshBasicMaterial({ map: texCanvas(sc), transparent: true, depthWrite: false }));
    G.blob.rotation.x = -Math.PI / 2; at(G.blob, x + w / 2, 969, d / 2 + 30); scene.add(G.blob);
    SURF.cab = { id: 'cab', x, y, w, z0: 0, z1: d, obj: G.cab };
  }
  function buildClock() {
    G.clkC = document.createElement('canvas'); G.clkC.width = G.clkC.height = 128;
    G.clkT = texCanvas(G.clkC);
    const rim = mat(0x4a352a), face = new T.MeshBasicMaterial({ map: G.clkT });
    const cyl = new T.Mesh(new T.CylinderGeometry(46, 46, 12, 40), rim);
    cyl.rotation.x = Math.PI / 2; at(cyl, 1572 + 46, 66 + 46, 6); cyl.castShadow = true; scene.add(cyl);
    // циферблат — отдельный круг лицом к нам: у торца цилиндра UV повёрнуты, «12» уезжала вправо
    const dial = new T.Mesh(new T.CircleGeometry(46, 40), face); at(dial, 1572 + 46, 66 + 46, 12.2); scene.add(dial);
    G.clk = cyl; G.clkS = -1;
  }
  function drawClock() {
    const d = new Date(), s = d.getSeconds(); if (s === G.clkS) return; G.clkS = s;
    const g = G.clkC.getContext('2d'), m = d.getMinutes(), h = d.getHours() % 12;
    // стол может подменить циферблат (свои часы)
    if (window.RoomDesk && RoomDesk.clockDraw3d && RoomDesk.clockDraw3d(g, 128, d)) { G.clkT.needsUpdate = true; return; }
    g.fillStyle = '#f6f1e6'; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#3a2a22'; g.lineCap = 'round';
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.lineWidth = i % 3 ? 2 : 4; g.beginPath(); g.moveTo(64 + Math.sin(a) * 50, 64 - Math.cos(a) * 50); g.lineTo(64 + Math.sin(a) * 58, 64 - Math.cos(a) * 58); g.stroke(); }
    const hand = (a, l, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.sin(a) * l, 64 - Math.cos(a) * l); g.stroke(); };
    hand((h + m / 60) / 12 * Math.PI * 2, 30, 6, '#2a201a'); hand((m + s / 60) / 60 * Math.PI * 2, 44, 4, '#2a201a'); hand(s / 60 * Math.PI * 2, 50, 2, '#c0392b');
    g.fillStyle = '#2a201a'; g.beginPath(); g.arc(64, 64, 5, 0, 7); g.fill();
    G.clkT.needsUpdate = true;
  }
  // стена, дерево, материал полок: перечитываем из состояния при каждой перерисовке комнаты
  function applyLook(st) {
    const key = st.wall + '|' + st.mat + '|' + st.window;
    if (G.look === key) return; G.look = key;
    const m = C.consts.MAT[st.mat] || C.consts.MAT.oak;
    texUrl(C.wallTex(st.wall), t => { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(3400 / 480, 2000 / 352); t.offset.set(0, 0); t.needsUpdate = true; G.wallM.map = t; G.wallM.needsUpdate = true; });
    const wood = st.mat === 'oak' || st.mat === 'walnut' || st.mat === 'white';
    // дерево: запекаем цвет + прожилки в одну текстуру (у прожилок прозрачный фон — множить его нельзя)
    const paint = (o, col, rw) => { o.color.set(0xffffff); o.map = null; o.needsUpdate = true;
      const draw = im => { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
        g.fillStyle = col; g.fillRect(0, 0, 512, 128); if (im) { g.globalAlpha = .55; g.drawImage(im, 0, 0, 512, 128); }
        const t = texCanvas(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rw, 1); o.map = t; o.needsUpdate = true; };
      if (wood) texUrl(C.woodTex(), t => draw(t.image)); else draw(null); };
    for (let i = 0; i < G.shelves.length; i++) G.shelves[i].children.forEach((b, j) => { if (b === G.leds[i]) return; paint(b.material, j === 0 ? m.front : m.side, j === 0 ? 1.5 : .2); });
    G.cabM.forEach((mm, i) => { if (i === 4) return; paint(mm, i === 2 ? m.top : m.side, i === 2 ? 1.7 : .9); });
    G.cabFrontM.map = texCanvas(cabFrontCanvas(m)); G.cabFrontM.needsUpdate = true;
    // пол — доски
    texUrl(C.woodTex(), t => {
      if (G.floorM.map) return;
      const c = document.createElement('canvas'); c.width = 560; c.height = 512; const g = c.getContext('2d');
      for (let i = 0; i < 4; i++) { g.save(); g.translate(i * 140, 0); g.rotate(0); g.drawImage(t.image, (i * 97) % 300, 0, 140, 128, 0, 0, 140, 512); g.restore(); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(i * 140 + 138, 0, 2, 512); }
      g.globalCompositeOperation = 'multiply'; g.fillStyle = '#7a5238'; g.fillRect(0, 0, 560, 512);
      const ft = texCanvas(c); ft.wrapS = ft.wrapT = T.RepeatWrapping; ft.repeat.set(3400 / 560, 900 / 512 * 2);
      G.floorM.map = ft; G.floorM.needsUpdate = true;
    });
    G.win.visible = !!st.window;
  }

  /* ---------- альбомы на полках и супер-альбом ----------
     DOM-альбомы остаются (по ним работают клики, перетаскивание, меню и наклейки), но в режиме r3d
     прозрачные; видно 3D-коробки. Положение берём из того же transform, что у DOM, поэтому они совпадают. */
  const ALB = R3._alb = { sig: '', list: [], tick: 0, faces: new Map(), hero: null };
  const SIDE = { vinyl: 0xe4ded3, cd: 0x1e1e24, cassette: 0x28262e };
  function cssM(shX, shY, tr, H) { // матрица CSS-мира для .rm-it (transform-origin 0 100%)
    const m = new DOMMatrix().translate(shX, shY, 0).translate(0, H, 0).multiply(new DOMMatrix(tr || 'none')).translate(0, -H, 0);
    const f = m.toFloat32Array(), M = new T.Matrix4().fromArray(f), S = new T.Matrix4().makeScale(1, -1, 1);
    return S.clone().multiply(M).multiply(S);
  }
  function hueCol(h, s, l) { return `hsl(${h} ${s}% ${l}%)`; }
  // лицевая текстура обложки: цвет + буква, сверху обложка и наклейки
  function faceTex(k, W, H, extra) {
    const r = C.rec(k) || { k, name: '?' }, sts = (C.state().albumSt[k] || []).slice(0, 12);
    const key = k + '|' + W + 'x' + H + '|' + (r.cov || '') + '|' + JSON.stringify(sts) + '|' + (extra || '');
    const old = ALB.faces.get(k); if (old && old.key === key) return old.tex;
    const R = 256, c = document.createElement('canvas'); c.width = R; c.height = Math.round(R * H / W);
    const g = c.getContext('2d'), h = C.hueOf(r.name), cw = c.width, ch = c.height;
    const tex = texCanvas(c); if (old) old.tex.dispose();
    ALB.faces.set(k, { key, tex });
    const paint = cov => {
      const gr = g.createLinearGradient(0, 0, cw, ch); gr.addColorStop(0, hueCol(h, 55, 42)); gr.addColorStop(1, hueCol((h + 40) % 360, 60, 28));
      g.fillStyle = gr; g.fillRect(0, 0, cw, ch);
      g.fillStyle = 'rgba(255,255,255,.85)'; g.font = `700 ${ch * .42 | 0}px system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(((r.name || '?')[0] || '?').toUpperCase(), cw / 2, ch / 2);
      if (cov) { try { g.drawImage(cov, 0, 0, cw, ch); } catch (e) {} }
      if (extra === 'cd') { const sh = g.createLinearGradient(0, 0, cw, ch); sh.addColorStop(0, 'rgba(255,255,255,.22)'); sh.addColorStop(.35, 'rgba(255,255,255,0)'); g.fillStyle = sh; g.fillRect(0, 0, cw, ch); g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, 0, cw * .06, ch); }
      if (extra === 'vinyl') { g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, 0, cw, ch); g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 2; g.beginPath(); g.arc(cw * .5, ch * .5, cw * .47, 0, 7); g.stroke(); }
      for (const s of sts) {
        const px = s.x * cw, py = s.y * ch, sz = s.s ? s.s * cw : cw * .14, src = C.stickerSrc(s.e);
        if (src.text) { g.fillStyle = '#000'; g.globalAlpha = 1; g.font = `${sz * .85 | 0}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(src.text, px, py); }
        else { const url = src.url || C.coverSrc((C.rec(src.alb) || {}).cov); if (!url) continue; const im = new Image(); im.onload = () => { g.drawImage(im, px - sz / 2, py - sz / 2, sz, sz * (im.height / im.width || 1)); tex.needsUpdate = true; }; im.src = url; }
      }
      tex.needsUpdate = true;
    };
    paint(null);
    if (r.cov) { const im = new Image(); im.onload = () => paint(im); im.src = C.coverSrc(r.cov); }
    return tex;
  }
  const geoCache = new Map();
  // у коробки альбома 3 группы граней вместо 6: бока (+x −x +y −y), лицо (+z), зад (−z) — вдвое меньше вызовов отрисовки
  function boxGeo(W, H, T2) { const k = W + 'x' + H + 'x' + T2; if (!geoCache.has(k)) { const g = new T.BoxGeometry(W, H, T2); g.translate(W / 2, -H / 2, T2 / 2); g.clearGroups(); g.addGroup(0, 24, 0); g.addGroup(24, 6, 4); g.addGroup(30, 6, 5); geoCache.set(k, g); } return geoCache.get(k); }
  const sideMat = {}, discGeo = new T.CircleGeometry(1, 40);
  function sideM(kind) { return sideMat[kind] || (sideMat[kind] = mat(SIDE[kind])); }
  function albumsSig() {
    const st = C.state(); let s = JSON.stringify([st.shelves, st.hero, st.pose, st.fmt, st.arr, st.albumSt, st.libFmt, st.kind, st.heroFrame, st.heroCol, st.gap]);
    for (const el of C.elShelves()) for (const it of el.querySelectorAll('.rm-it')) s += it.style.transform + (it.classList.contains('lifted') ? 'L' : '');
    return s;
  }
  function albumsSync(force) {
    if (!force && ++ALB.tick % 12) return;
    const sig = albumsSig(); if (!force && sig === ALB.sig) return; ALB.sig = sig; ALB.shDirty = true;
    for (const o of ALB.list) if (o.parent) o.parent.remove(o);
    ALB.list = [];
    const S = C.consts;
    // альбомы каждой полки в своей группе: полка трясётся (металл) вместе с ними
    if (!ALB.shG) ALB.shG = [];
    S.SHELVES.forEach((sh, i) => { if (!ALB.shG[i]) { ALB.shG[i] = new T.Group(); scene.add(ALB.shG[i]); } });
    C.elShelves().forEach((el, si) => {
      const sh = S.SHELVES[si];
      for (const it of el.querySelectorAll('.rm-it')) {
        const k = it.dataset.k, kind = C.fmtOf(k), [W, H, Tt] = S.MEDIA_SIZE[kind];
        const front = new T.MeshLambertMaterial({ map: faceTex(k, W, H, kind) });
        const lifted = it.classList.contains('lifted');
        const ms = [sideM(kind), sideM(kind), sideM(kind), sideM(kind), front, sideM(kind)];
        const grp = new T.Group(); grp.matrixAutoUpdate = false; grp.matrix.copy(cssM(sh.x, sh.y, it.style.transform, H));
        const m = new T.Mesh(boxGeo(W, H, Tt), lifted ? ms.map(x => { const c = x.clone(); c.transparent = true; c.opacity = .35; return c; }) : ms);
        m.castShadow = true; m.userData.k = k; grp.add(m);
        // пластинка выглядывает из конверта
        const j = C.keyHash(k);
        if (kind === 'vinyl' && j > .45) {
          const d = new T.Mesh(discGeo, mat(0x111114)); const rr = W * .44; d.scale.set(rr, rr, 1);
          const top = -H * (.12 + (j - .45) * .3); d.position.set(W * .06 + rr, -(top + rr), 3);
          grp.add(d);
        }
        ALB.shG[si].add(grp); ALB.list.push(grp);
      }
    });
    // супер-альбом: золотая рамка + паспарту + обложка
    const st = C.state(), hk = st.hero;
    if (hk && C.rec(hk)) {
      const s = S.HERO.s, c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
      // рамка на выбор (золото спокойнее прежнего, чёрная, дерево, белая, серебро, без рамки, свой цвет)
      const F = C.heroFrame ? C.heroFrame() : { k: 'gold', a: '#d6b56a', b: '#a8843f' }, none = F.k === 'none';
      const fg = g.createLinearGradient(0, 0, 256, 256); fg.addColorStop(0, none ? '#1d1b22' : F.a); fg.addColorStop(1, none ? '#1d1b22' : F.b);
      g.fillStyle = fg; g.fillRect(0, 0, 256, 256); const p = 256 * 14 / s;
      if (!none) { g.fillStyle = '#f6f1e6'; g.fillRect(p, p, 256 - 2 * p, 256 - 2 * p); }
      const tex = texCanvas(c), inner = 256 * (none ? 4 : 26) / s;
      const fc = faceTex(hk, 150, 150, ''); const drawCov = () => { if (fc.image) { g.drawImage(fc.image, inner, inner, 256 - 2 * inner, 256 - 2 * inner); tex.needsUpdate = true; } };
      drawCov(); setTimeout(drawCov, 400); setTimeout(drawCov, 1500);
      const goldM = mat(new T.Color(none ? '#1d1b22' : F.b).getHex());
      const b = new T.Mesh(boxGeo(s, s, none ? 10 : 22), [goldM, goldM, goldM, goldM, new T.MeshLambertMaterial({ map: tex }), goldM]);
      b.position.set(S.HERO.x, -S.HERO.y, 0); b.castShadow = true; scene.add(b); ALB.list.push(b);
    }
  }

  /* ---------- кадр ---------- */
  let lastR = 0;
  function frame(fr) {
    if (!R3.ready || !C.visible()) return;
    const now = fr.now, dt = fr.dt;
    adapt(dt, now);
    const moved = camUpdate();
    if (moved) renderer.setSize(camS.W, camS.H, false);
    // окно: canvas улицы как текстура, обновляем только когда улица перерисовалась
    const wc = C.winCanvas();
    if (wc && G.win.visible) {
      if (!G.winTex || G.winTex.image !== wc) { G.winTex = texCanvas(wc); G.winM.map = G.winTex; G.winM.needsUpdate = true; }
      const dr = C.wxDrawn(); if (dr !== G.wxD) { G.wxD = dr; G.winTex.needsUpdate = true; }
    }
    drawClock();
    albumsSync(false);
    // тряска полок (металл): та же поправка, что у CSS-полки, вращение вокруг её левого края
    if (C.shakeOf) for (let i = 0; i < G.shelves.length; i++) {
      const o = C.shakeOf(i), sh = C.consts.SHELVES[i]; if (!sh) continue;
      const dx = o ? o.dx : 0, dy = o ? o.dy : 0, rz = o ? -o.rot * Math.PI / 180 : 0;
      for (const g of [G.shelves[i], ALB.shG && ALB.shG[i]]) {
        if (!g) continue;
        if (!rz) { g.position.set(dx, -dy, 0); g.rotation.z = 0; continue; }
        // поворот вокруг (sh.x, -sh.y): p' = R(p - c) + c + d
        const c = Math.cos(rz), s = Math.sin(rz), cx = sh.x, cy = -sh.y;
        g.rotation.z = rz; g.position.set(cx - (c * cx - s * cy) + dx, cy - (s * cx + c * cy) - dy, 0);
      }
    }
    // свет
    const L = C.light(), playing = fr.playing;
    G.lamp.intensity = L.lampOn ? (.4 + L.dark * 2.2) * 2.2e5 / 1e5 : 0;
    const led = L.led; G.ledCol = G.ledCol || new T.Color();
    G.ledCol.setRGB(led[0] / 255, led[1] / 255, led[2] / 255, T.SRGBColorSpace);
    const on = playing ? 1 : .35;
    for (let i = 0; i < G.leds.length; i++) {
      const drop = C.shelfDrop(i);
      G.leds[i].material.color.copy(G.ledCol).multiplyScalar(on * (.5 + L.pulse * .5) + (drop ? .6 : 0));
    }
    G.led.color.copy(G.ledCol); G.led.intensity = on * (.6 + L.pulse * 1.4) * (R3.level ? 1 : .6);
    G.hemi.intensity = 2 + L.pulse * .25;
    for (const fn of frameCbs) { try { fn(fr, R3); } catch (e) { console.error(e); } }
    // ограничение частоты на низком профиле: 30 кадров
    if (R3.level === 0 && now - lastR < 31) return;
    lastR = now;
    // тени пересчитываем ~20 раз в секунду, а не каждый кадр: это второй проход по всем предметам (почти половина вызовов отрисовки)
    if (renderer.shadowMap.enabled) { G.shN = (G.shN || 0) + 1; renderer.shadowMap.needsUpdate = G.shN % 3 === 1 || ALB.shDirty; ALB.shDirty = false; }
    renderer.render(scene, camera);
    liveStep();
  }

  /* ---------- «игра в игре»: живая уменьшенная копия сцены в текстуру (экран монитора и т.п.) ---------- */
  // R3.liveTex({ w, h, every }) → { texture, stop() }. Две цели по очереди (ping-pong): сцена рисуется в одну,
  // пока на экране монитора висит другая — получается бесконечное «зеркало в зеркале» без ошибки обратной связи.
  const LIVE = [];
  R3.liveTex = (o) => {
    o = o || {};
    const w = o.w || 320, h = o.h || 200, mk = () => { const t = new T.WebGLRenderTarget(w, h, { depthBuffer: true }); t.texture.colorSpace = T.SRGBColorSpace; return t; };
    const L = { rt: [mk(), mk()], i: 0, every: Math.max(1, o.every || 3), n: 0, texture: null, live: true };
    L.texture = L.rt[1].texture;
    L.stop = () => { L.live = false; L.rt.forEach(t => t.dispose()); const k = LIVE.indexOf(L); if (k >= 0) LIVE.splice(k, 1); };
    LIVE.push(L);
    return L;
  };
  function liveStep() {
    for (const L of LIVE) {
      if (!L.live || ++L.n % L.every) continue;
      const t = L.rt[L.i]; L.i ^= 1;
      const sh = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false;
      renderer.setRenderTarget(t); renderer.render(scene, camera); renderer.setRenderTarget(null);
      renderer.shadowMap.needsUpdate = sh;
      L.texture = t.texture;
      if (L.onUpdate) { try { L.onUpdate(t.texture); } catch (e) {} }
    }
  }

  /* ---------- указатель ---------- */
  const ray = new T.Raycaster(), ndc = new T.Vector2();
  function hitAt(cx, cy) {
    if (!picks.length) return null;
    const r = viewEl.getBoundingClientRect();
    ndc.set(((cx - r.left) / camS.W) * 2 - 1, -((cy - r.top) / camS.H) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hs = ray.intersectObjects(picks.map(p => p.obj), true);
    if (!hs.length) return null;
    let o = hs[0].object; while (o) { const p = picks.find(q => q.obj === o); if (p) return { p, hit: hs[0] }; o = o.parent; }
    return null;
  }
  R3.hitAt = hitAt;
  // видна ли в этой точке экрана сама стена (а не стол, предмет, проигрыватель перед ней) — для наклеек на стену
  R3.wallVisible = (cx, cy) => {
    const r = viewEl.getBoundingClientRect();
    ndc.set(((cx - r.left) / camS.W) * 2 - 1, -((cy - r.top) / camS.H) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    for (const h of ray.intersectObjects(scene.children, true)) {
      const o = h.object; if (!o.isMesh) continue;
      let vis = true; for (let x = o; x; x = x.parent) if (!x.visible) { vis = false; break; }
      if (!vis) continue;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (m && m.transparent && m.opacity < .5) continue;
      if (o === G.wall) return true;
      for (let x = o; x; x = x.parent) if (x === G.win) return true;   // окно — тоже часть стены
      return h.point.z < 4;   // плоские вещи на самой стене (часы, рамки) не мешают
    }
    return true;
  };
  // цели для перетаскивания альбомов (ящик стола и т.п.): событие room-album-drop то же, что у [data-room-drop]
  const drops = [];
  R3.addDrop = (id, obj, h) => { R3.removeDrop(id); drops.push({ id, obj, h: h || {} }); };
  R3.removeDrop = id => { for (let i = drops.length; i--;) if (drops[i].id === id) drops.splice(i, 1); };
  R3.dropAt = (cx, cy) => {
    if (!drops.length || !R3.ready) return null;
    const r = viewEl.getBoundingClientRect();
    ndc.set(((cx - r.left) / camS.W) * 2 - 1, -((cy - r.top) / camS.H) * 2 + 1); ray.setFromCamera(ndc, camera);
    const vis = drops.filter(d => { let o = d.obj; while (o) { if (!o.visible) return false; o = o.parent; } return !!d.obj.parent; });
    const hs = ray.intersectObjects(vis.map(d => d.obj), true); if (!hs.length) return null;
    let o = hs[0].object; while (o) { const d = vis.find(q => q.obj === o); if (d) return { id: d.id }; o = o.parent; }
    return null;
  };
  let hovDrop = null;
  R3.dropHover = id => { if (id === hovDrop) return; for (const d of drops) if (d.h.hover && (d.id === hovDrop || d.id === id)) { try { d.h.hover(d.id === id); } catch (e) {} } hovDrop = id; };
  function bindPointer() {
    // CSS-слой сверху ловит события; до 3D доходят только те, что попали «в пустоту» (стену/пол)
    const empty = t => t === viewEl || t === canvas || t.classList.contains('rm-stage') || t.classList.contains('rm-world');
    viewEl.addEventListener('pointerdown', e => {
      if (!empty(e.target)) return;
      const h = hitAt(e.clientX, e.clientY); if (h && h.p.h.down) h.p.h.down(e, h.hit);
    });
    viewEl.addEventListener('click', e => {
      if (!empty(e.target)) return;
      const h = hitAt(e.clientX, e.clientY); if (h && h.p.h.click) h.p.h.click(e, h.hit);
    });
  }

  /* ---------- подключение ---------- */
  function mount(core) {
    if (R3.ready) return true;
    C = core; rootEl = core.root; viewEl = core.view;
    canvas = document.createElement('canvas'); canvas.className = 'rm-gl';
    try {
      renderer = R3.renderer = new T.WebGLRenderer({ canvas, antialias: !core.lowfx(), alpha: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false });
    } catch (e) { console.warn('room3d: WebGL недоступен', e); return false; }
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x07070a);
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); fallback('context lost'); });
    viewEl.insertBefore(canvas, viewEl.firstChild);
    build();
    camUpdate();
    applyLevel(pickLevel());
    rootEl.classList.add('r3d');
    bindPointer();
    window.addEventListener('room-frame', e => frame(e.detail));
    window.addEventListener('room-render', () => { if (R3.ready) { applyLook(C.state()); setTimeout(() => albumsSync(true), 0); } });
    window.addEventListener('mymusic-lowfx', () => { if (R3.ready) applyLevel(pickLevel()); });
    window.addEventListener('resize', () => { camS.key = ''; });
    R3.ready = true;
    window.dispatchEvent(new CustomEvent('room3d-ready', { detail: R3 }));
    return true;
  }
  function fallback(why) {
    console.warn('room3d: назад на CSS —', why);
    R3.ready = false;
    if (rootEl) rootEl.classList.remove('r3d');
    if (canvas) canvas.remove();
    window.dispatchEvent(new CustomEvent('room3d-off', { detail: { why } }));
  }
  // снова включить после выключения пользователем: тот же renderer, без пересоздания сцены
  function resume() {
    if (R3.ready) return true;
    if (!renderer || !C || renderer.getContext().isContextLost()) return false;
    viewEl.insertBefore(canvas, viewEl.firstChild); rootEl.classList.add('r3d'); camS.key = '';
    R3.ready = true; G.look = ''; applyLook(C.state()); applyLevel(pickLevel());
    return true;
  }
  R3.mount = mount; R3.off = fallback; R3.resume = resume;
})();
