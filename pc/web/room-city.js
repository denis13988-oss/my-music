/* «Метеоград» — игра для монитора на столе музыкального уголка (WebGL, three.js).
   Сидишь у окна высотки и смотришь на город за рекой. Ракеты, метеориты, метеоритный дождь,
   орбитальный луч и большой астероид — и город красиво рушится: этажи складываются, башни
   заваливаются набок, летят обломки, поднимается пыль, горят окна. Потом город отстраивается заново.
   Всё под музыку: окна, фонари, вывески и занавеска живут в такт, выстрел в долю — взрыв ×1.5.
   Интерфейс для room-desk.js (хук EXTG): window.RoomCity = { draw(ctx2d, W, H, dt, big, env), play, setPlay(on), ready }. */
(() => {
'use strict';
if (window.RoomCity) return;
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.random() * a.length | 0], ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2, smooth = t => t * t * (3 - 2 * t);
let T = null, E = null; // three.js и окружение от стола (A, RB, GK, GKP, tr, snd, rbHit, lo)
const tr = s => (E && E.tr ? E.tr(s) : s);
const beat = () => { try { return E && E.rbHit ? E.rbHit() : 0; } catch (e) { return 0; } };
const KEY = c => !!(E && E.GK && E.GK.has(c)), PRESS = c => !!(E && E.GKP && E.GKP.has(c));
const AU = () => (E && E.A) || { playing: false, bass: 0, kick: 0, hat: 0, beatEnv: 0, level: 0 };

/* ---------- загрузка three.js (в CSS-режиме уголка его ещё нет) ---------- */
let loadState = 'idle';
function needThree() {
  if (window.THREE) { T = window.THREE; return true; }
  if (loadState === 'idle') { loadState = 'loading'; const s = document.createElement('script'); s.src = '/three.min.js'; s.onload = () => { T = window.THREE; loadState = 'ok'; }; s.onerror = () => { loadState = 'fail'; }; document.head.appendChild(s); }
  return false;
}

/* ---------- мышь: прицел в полноэкранной игре ---------- */
const MS = { x: 0, y: 0, t: -1e9 };
document.addEventListener('mousemove', e => { MS.x = e.clientX; MS.y = e.clientY; MS.t = performance.now(); }, { passive: true });

/* ---------- текстуры на канвасе ---------- */
function cvs(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
function ctex(c, srgb) { const t = new T.CanvasTexture(c); if (srgb !== false) t.colorSpace = T.SRGBColorSpace; return t; }
const TX = {};
function blobTex(soft) { // клуб пыли/дыма: мягкое пятно с рваным краем
  return ctex(cvs(128, 128, (g, w, h) => {
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * TAU, r = Math.random() * 26, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r, rr = rnd(18, 34);
      const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, `rgba(255,255,255,${soft ? .22 : .32})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
    const m = g.createRadialGradient(64, 64, 30, 64, 64, 64); m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = m; g.fillRect(0, 0, w, h);
  }), false);
}
function makeTextures() {
  TX.dust = blobTex(false);
  TX.glow = ctex(cvs(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }), false);
  TX.crater = ctex(cvs(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(10,8,6,.95)'); gr.addColorStop(.45, 'rgba(25,18,12,.85)'); gr.addColorStop(.7, 'rgba(40,30,20,.45)'); gr.addColorStop(1, 'rgba(40,30,20,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(0,0,0,.5)'; for (let i = 0; i < 14; i++) { const a = Math.random() * TAU; g.lineWidth = rnd(1, 3); g.beginPath(); g.moveTo(64 + Math.cos(a) * 20, 64 + Math.sin(a) * 20); g.lineTo(64 + Math.cos(a + rnd(-.2, .2)) * rnd(40, 62), 64 + Math.sin(a + rnd(-.2, .2)) * rnd(40, 62)); g.stroke(); }
  }));
  TX.cloud = ctex(cvs(512, 256, (g, w, h) => {
    for (let i = 0; i < 70; i++) { const x = rnd(40, w - 40), y = rnd(h * .3, h * .7), r = rnd(20, 60); const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
    const m = g.createLinearGradient(0, 0, w, 0); m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(.15, 'rgba(0,0,0,0)'); m.addColorStop(.85, 'rgba(0,0,0,0)'); m.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = m; g.fillRect(0, 0, w, h);
  }));
}
function signTex(text, col) {
  return ctex(cvs(256, 64, (g, w, h) => {
    g.font = '900 40px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = col; g.shadowBlur = 16; g.fillStyle = col; g.fillText(text, w / 2, h / 2 + 2);
    g.shadowBlur = 0; g.fillStyle = '#ffffff'; g.globalAlpha = .85; g.fillText(text, w / 2, h / 2 + 2);
  }));
}
// земля: асфальт, разметка, тротуары, газоны в парках — рисуется под текущую раскладку кварталов
function groundTex(city) {
  const S = 2048, X0 = city.gx0, Z0 = city.gz0, SZ = city.gsz, k = S / SZ, P = (x, z) => [(x - X0) * k, (z - Z0) * k];
  const c = cvs(S, S, (g) => {
    g.fillStyle = '#3a3b40'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 26000; i++) { g.fillStyle = Math.random() < .5 ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.05)'; g.fillRect(Math.random() * S, Math.random() * S, 2, 2); }
    for (const b of city.blocks) {
      const [x, z] = P(b.x - b.s / 2, b.z - b.s / 2), s = b.s * k;
      g.fillStyle = '#9b968c'; g.fillRect(x - 2.2 * k, z - 2.2 * k, s + 4.4 * k, s + 4.4 * k); // тротуар
      g.fillStyle = b.park ? '#4f7a3a' : '#6d6a64'; g.fillRect(x, z, s, s);
      if (b.park) { for (let i = 0; i < 400; i++) { g.fillStyle = Math.random() < .5 ? 'rgba(30,60,20,.35)' : 'rgba(140,180,90,.25)'; g.fillRect(x + Math.random() * s, z + Math.random() * s, 3, 3); } g.strokeStyle = '#c8b994'; g.lineWidth = 1.6 * k; g.beginPath(); g.moveTo(x, z + s / 2); g.quadraticCurveTo(x + s / 2, z + s * .2, x + s, z + s / 2); g.moveTo(x + s / 2, z); g.lineTo(x + s / 2, z + s); g.stroke(); }
    }
    g.strokeStyle = 'rgba(240,230,190,.55)'; g.lineWidth = .25 * k; g.setLineDash([2.5 * k, 3 * k]);
    for (const x of city.roadX) { const a = P(x, Z0), b = P(x, Z0 + SZ); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    for (const z of city.roadZ) { const a = P(X0, z), b = P(X0 + SZ, z); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    g.setLineDash([]);
  });
  const t = ctex(c); t.anisotropy = 8; return t;
}

/* ---------- материал зданий: окна, этажи, копоть и угли рисует шейдер ---------- */
// aInfo: x — случайное число окна, y — стиль фасада (0 кирпич, 1 панелька, 2 офис-лента, 3 стекло, 4 глухой), z — обгорелость 0..1, w — 0 первый этаж, 1 этаж, 2 крыша/надстройка
const U = { uNight: { value: 0 }, uLit: { value: .2 }, uPulse: { value: 0 }, uHat: { value: 0 }, uTime: { value: 0 }, uMelt: { value: null } };
function cityMat(lo) {
  const m = lo ? new T.MeshLambertMaterial({ color: '#ffffff' }) : new T.MeshStandardMaterial({ color: '#ffffff', roughness: .85, metalness: 0, envMapIntensity: .9 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aInfo; varying vec4 vInfo; varying vec2 vFUv; varying vec3 vON; varying vec3 vWP;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvInfo = aInfo; vFUv = uv; vON = normal;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 cwp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\ncwp = instanceMatrix * cwp;\n#endif\nvWP = (modelMatrix * cwp).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uNight; uniform float uLit; uniform float uPulse; uniform float uHat; uniform float uTime; uniform vec4 uMelt;
varying vec4 vInfo; varying vec2 vFUv; varying vec3 vON; varying vec3 vWP;
float cH(float n){ return fract(sin(n) * 43758.5453); }
float cS(float e, float x, float w){ return clamp((x - e) / w + 0.5, 0.0, 1.0); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 cN = floor(vON + 0.5);
float side = 1.0 - step(0.5, abs(cN.y));
float st = floor(vInfo.y + 0.5), fl = floor(vInfo.w + 0.5), sd = floor(vInfo.x + 0.5); vec2 u = vFUv;
float nw = st < 1.5 ? 2.0 : st < 2.5 ? 3.0 : 2.0;
float cx = floor(u.x * nw), fu = fract(u.x * nw);
float fsx = max(fwidth(u.x * nw), 1e-4), fsy = max(fwidth(u.y), 1e-4);
float win = 0.0;
if (st < 0.5) win = cS(0.22, fu, fsx) * (1.0 - cS(0.78, fu, fsx)) * cS(0.3, u.y, fsy) * (1.0 - cS(0.82, u.y, fsy));
else if (st < 1.5) win = cS(0.12, fu, fsx) * (1.0 - cS(0.88, fu, fsx)) * cS(0.36, u.y, fsy) * (1.0 - cS(0.86, u.y, fsy));
else if (st < 2.5) win = cS(0.05, fu, fsx) * cS(0.24, u.y, fsy) * (1.0 - cS(0.9, u.y, fsy));
else if (st < 3.5) win = cS(0.035, fu, fsx) * cS(0.06, u.y, fsy);
if (fl > 1.5 || st > 3.5) win = 0.0;
else if (fl < 0.5) { win = cS(0.05, fu, fsx) * (1.0 - cS(0.95, fu, fsx)) * cS(0.1, u.y, fsy) * (1.0 - cS(0.74, u.y, fsy)); }
win *= side;
float aa = smoothstep(0.3, 0.6, max(fsx, fsy));
float winA = st < 0.5 ? 0.3 : st < 1.5 ? 0.38 : st < 2.5 ? 0.6 : 0.85;
if (fl > 1.5 || st > 3.5) winA = 0.0;
float hh0 = cH(sd * 0.713 + cx * 1.7 + dot(cN, vec3(3.1, 5.7, 9.3)));
float hh = mix(hh0, cH(sd * 0.37 + dot(cN, vec3(3.1, 5.7, 9.3))), step(0.45, aa));
float lit = step(1.0 - uLit - (fl < 0.5 ? 0.3 : 0.0), hh0) * win;
hh = mix(hh, 0.5, aa);
win = mix(win, winA * side, aa); lit = mix(lit, uLit * winA * side, aa);
vec3 glass = mix(vec3(0.07, 0.1, 0.15), vec3(0.32, 0.42, 0.52), 0.35 * hh);
if (st > 0.5 && st < 1.5 && side > 0.5) diffuseColor.rgb *= 1.0 - 0.28 * step(u.y, 0.17);
if (st < 0.5 && side > 0.5) diffuseColor.rgb *= 0.92 + 0.08 * mix(step(0.5, fract(u.y * 9.0 + step(0.5, fract(u.x * 6.0)) * 0.5)), 0.5, smoothstep(0.03, 0.08, fsy));
diffuseColor.rgb = mix(diffuseColor.rgb, glass, win);
if (side < 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.3, 0.32), 0.55);
diffuseColor.rgb *= side > 0.5 ? 0.86 + 0.14 * u.y : 1.0;
float bn = vInfo.z; float sn = cH(floor(u.x * 7.0) + floor(u.y * 7.0) * 7.0 + sd * 0.3);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.03, 0.025), clamp(bn * (0.55 + 0.7 * mix(sn, 0.5, aa)), 0.0, 1.0));
vec3 cEmi = vec3(0.0);
vec3 wc = hh > 0.62 ? vec3(1.0, 0.74, 0.42) : hh > 0.3 ? vec3(1.0, 0.88, 0.68) : vec3(0.62, 0.8, 1.0);
if (fl < 0.5) wc = mix(wc, vec3(1.0, 0.55, 0.85), step(0.7, cH(sd * 0.33)));
float pul = 1.0 + uPulse * 0.7 * step(0.55, cH(hh * 91.0));
float flick = step(0.94, cH(hh * 37.0 + floor(uTime * 9.0))) * uHat;
cEmi += wc * lit * (uNight * 2.4 + 0.06) * pul * (1.0 - flick) * (1.0 - bn);
if (bn > 0.6) cEmi += vec3(1.0, 0.3, 0.04) * step(0.86, sn) * (1.0 - aa) * (bn - 0.6) * (1.2 + sin(uTime * 7.0 + sn * 30.0));
float md = distance(vWP.xz, uMelt.xz);
if (uMelt.w > 0.0 && md < uMelt.w * 2.2) cEmi += vec3(1.0, 0.45, 0.15) * (1.0 - md / (uMelt.w * 2.2)) * 2.5;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += cEmi;');
    if (!lo) sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, win * (1.0 - lit) * (1.0 - bn));')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.55, win * (1.0 - lit) * (1.0 - bn));');
  };
  m.customProgramCacheKey = () => 'mmcity' + (lo ? 'L' : 'H');
  return m;
}
const MC = {};
function M(col, o) {
  const k = col + JSON.stringify(o || {}); if (MC[k]) return MC[k];
  const p = Object.assign({ color: col }, o || {});
  if (E.lo && !p.map && !p.emissive && !p.transparent) { delete p.roughness; delete p.metalness; return (MC[k] = new T.MeshLambertMaterial(p)); }
  if (p.roughness === undefined) p.roughness = .8; if (p.metalness === undefined) p.metalness = 0;
  return (MC[k] = new T.MeshStandardMaterial(p));
}
function mesh(g, m, sh) { const o = new T.Mesh(g, m); if (sh !== false) { o.castShadow = true; o.receiveShadow = true; } return o; }
function box(w, h, d, m, x, y, z, parent) { const o = mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x || 0, y || 0, z || 0); if (parent) parent.add(o); return o; }

/* ---------- частицы: пыль/дым (обычное смешивание) и огонь/искры (сложение) ---------- */
const PV = `attribute vec4 aCol; attribute float aSize; attribute float aRot; uniform float uScale; uniform float uMaxPx;
varying vec4 vCol; varying float vRot; varying float vD;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.1), 0.0, uMaxPx); gl_Position = projectionMatrix * mv; vCol = aCol; vRot = aRot; vD = -mv.z; }`;
const PF = `uniform sampler2D uTex; uniform vec3 uFog; uniform float uFogN; uniform float uFogF; uniform vec3 uAmb; uniform float uFlash; uniform float uAdd;
varying vec4 vCol; varying float vRot; varying float vD;
void main(){ vec2 p = gl_PointCoord - 0.5; float c = cos(vRot), s = sin(vRot); p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5;
 float a = texture2D(uTex, p).a * vCol.a; float f = smoothstep(uFogN, uFogF, vD); if (a < 0.004) discard;
 if (uAdd > 0.5) gl_FragColor = vec4(vCol.rgb, a * (1.0 - f));
 else gl_FragColor = vec4(mix(vCol.rgb * (uAmb + uFlash * vec3(1.0, 0.75, 0.45)), uFog, f * 0.85), a); }`;
const PT = { dust: 0, smoke: 1, fire: 2, spark: 3, flash: 4, light: 5, ember: 6 };
function Parts(n, add, tex) {
  const g = new T.BufferGeometry(), pos = new Float32Array(n * 3), col = new Float32Array(n * 4), siz = new Float32Array(n), rot = new Float32Array(n);
  const at = (a, k) => { const b = new T.BufferAttribute(a, k); b.setUsage(T.DynamicDrawUsage); return b; };
  g.setAttribute('position', at(pos, 3)); g.setAttribute('aCol', at(col, 4)); g.setAttribute('aSize', at(siz, 1)); g.setAttribute('aRot', at(rot, 1));
  const mat = new T.ShaderMaterial({ uniforms: { uTex: { value: tex }, uScale: { value: 300 }, uMaxPx: { value: 256 }, uFog: { value: new T.Color() }, uFogN: { value: 100 }, uFogF: { value: 900 }, uAmb: { value: new T.Color(1, 1, 1) }, uFlash: { value: 0 }, uAdd: { value: add ? 1 : 0 } },
    vertexShader: PV, fragmentShader: PF, transparent: true, depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending });
  const pts = new T.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = add ? 3 : 2;
  const P = { n, cnt: 0, pts, mat, g, pos, col, siz, rot,
    x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), vx: new Float32Array(n), vy: new Float32Array(n), vz: new Float32Array(n),
    life: new Float32Array(n), max: new Float32Array(n), s0: new Float32Array(n), s1: new Float32Array(n), r: new Float32Array(n), gg: new Float32Array(n), b: new Float32Array(n), a0: new Float32Array(n),
    ty: new Uint8Array(n), drag: new Float32Array(n), buoy: new Float32Array(n), rs: new Float32Array(n), ro: new Float32Array(n) };
  P.spawn = (ty, x, y, z, vx, vy, vz, life, s0, s1, r, gC, b, a0, drag, buoy) => {
    let i = P.cnt; if (i >= n) i = (Math.random() * n) | 0; else P.cnt++;
    P.ty[i] = ty; P.x[i] = x; P.y[i] = y; P.z[i] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz; P.life[i] = 0; P.max[i] = life; P.s0[i] = s0; P.s1[i] = s1;
    P.r[i] = r; P.gg[i] = gC; P.b[i] = b; P.a0[i] = a0; P.drag[i] = drag === undefined ? 1 : drag; P.buoy[i] = buoy || 0; P.rs[i] = rnd(-.6, .6); P.ro[i] = Math.random() * TAU;
    return i;
  };
  P.clear = () => { P.cnt = 0; };
  P.update = (dt, wind) => {
    let i = 0;
    while (i < P.cnt) {
      const L = (P.life[i] += dt);
      if (L >= P.max[i]) { const j = --P.cnt; if (j !== i) for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'life', 'max', 's0', 's1', 'r', 'gg', 'b', 'a0', 'ty', 'drag', 'buoy', 'rs', 'ro']) P[k][i] = P[k][j]; continue; }
      const t = L / P.max[i], ty = P.ty[i], dg = Math.exp(-P.drag[i] * dt);
      P.vx[i] = P.vx[i] * dg + wind * dt * (ty <= 1 ? .5 : 0); P.vz[i] *= dg; P.vy[i] = P.vy[i] * dg + P.buoy[i] * dt;
      P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt; P.z[i] += P.vz[i] * dt;
      if (P.y[i] < .2 && ty !== PT.light) { P.y[i] = .2; P.vy[i] = Math.abs(P.vy[i]) * .3; }
      P.ro[i] += P.rs[i] * dt;
      let r = P.r[i], g = P.gg[i], b = P.b[i], a = P.a0[i], s = lerp(P.s0[i], P.s1[i], 1 - (1 - t) * (1 - t));
      if (ty === PT.fire) { // белый → жёлтый → оранжевый → красный → копоть
        if (t < .15) { const k = t / .15; r = 1; g = lerp(.95, .75, k); b = lerp(.8, .3, k); }
        else if (t < .45) { const k = (t - .15) / .3; r = 1; g = lerp(.75, .38, k); b = lerp(.3, .06, k); }
        else { const k = (t - .45) / .55; r = lerp(1, .35, k); g = lerp(.38, .08, k); b = lerp(.06, .02, k); }
        a *= t < .08 ? t / .08 : (1 - t) * (1 - t) * 1.3; r *= b === 0 ? 1 : 1;
      } else if (ty === PT.spark || ty === PT.ember) { a *= 1 - t; g *= 1 - t * .6; b *= 1 - t; }
      else if (ty === PT.flash) a *= (1 - t) * (1 - t);
      else if (ty === PT.light) a *= 1;
      else a *= (t < .12 ? t / .12 : 1) * (1 - t) * (1 - t * .3);
      const o3 = i * 3, o4 = i * 4;
      P.pos[o3] = P.x[i]; P.pos[o3 + 1] = P.y[i]; P.pos[o3 + 2] = P.z[i];
      P.col[o4] = r; P.col[o4 + 1] = g; P.col[o4 + 2] = b; P.col[o4 + 3] = clamp(a, 0, 1); P.siz[i] = s; P.rot[i] = P.ro[i];
      i++;
    }
    for (const k of ['position', 'aCol', 'aSize', 'aRot']) P.g.attributes[k].needsUpdate = true;
    P.g.setDrawRange(0, P.cnt);
  };
  return P;
}

/* ---------- время суток: новое на каждый отстроенный город ---------- */
const TOD = [
  { k: 'day', top: '#2f6fc9', mid: '#8fbfeb', bot: '#dce8f0', sun: '#fff1dc', sunI: 3.3, sky: '#cfe4ff', gnd: '#6b6358', hemi: 1.35, fog: '#b7cde0', night: 0, lit: .12, dir: [.45, .62, -.65], disc: 1, amb: '#ffffff' },
  { k: 'sunset', top: '#34407e', mid: '#f0997e', bot: '#ffd3a1', sun: '#ffc08a', sunI: 2.8, sky: '#f5c0b0', gnd: '#4a3f44', hemi: 1.1, fog: '#dfa596', night: .5, lit: .38, dir: [-.62, .1, -.78], disc: 1, amb: '#ffd2bc' },
  { k: 'night', top: '#02040e', mid: '#0a1430', bot: '#1d2846', sun: '#a9bbff', sunI: .55, sky: '#34457a', gnd: '#0b0b14', hemi: .55, fog: '#0f1731', night: 1, lit: .62, dir: [.35, .5, -.79], disc: .45, amb: '#5f6c9a' },
  { k: 'dawn', top: '#24366f', mid: '#e597b3', bot: '#ffd8b5', sun: '#ffd0b0', sunI: 2.2, sky: '#f0b8c8', gnd: '#4b4350', hemi: 1, fog: '#d9a9b8', night: .35, lit: .3, dir: [.7, .14, -.7], disc: 1, amb: '#ffdccd' },
  { k: 'storm', top: '#262b35', mid: '#4f5867', bot: '#7d8592', sun: '#dfe6f0', sunI: 1.2, sky: '#8f99a8', gnd: '#2c2a2a', hemi: 1.1, fog: '#67717e', night: .55, lit: .45, dir: [.2, .7, -.68], disc: 0, amb: '#b9c2d0' }
];
function skyMat() {
  return new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new T.Color() }, mid: { value: new T.Color() }, bot: { value: new T.Color() }, sun: { value: new T.Vector3(0, 1, 0) }, sunC: { value: new T.Color() }, disc: { value: 1 }, flash: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform vec3 sun; uniform vec3 sunC; uniform float disc; uniform float flash; varying vec3 vP;
void main(){ float h = vP.y; vec3 c = h > 0.06 ? mix(mid, top, smoothstep(0.06, 0.55, h)) : mix(bot, mid, smoothstep(-0.04, 0.06, h));
 float s = max(dot(vP, normalize(sun)), 0.0); c += sunC * (pow(s, 900.0) * 3.0 * disc + pow(s, 14.0) * 0.32 * disc + pow(s, 3.0) * 0.08);
 c += vec3(1.0, 0.85, 0.7) * flash * (0.6 + 0.4 * h); gl_FragColor = vec4(c, 1.0); }` });
}
function setTod(a, b, k) { // плавный переход между двумя пресетами
  const C = (p, q) => new T.Color(p).lerp(new T.Color(q), k), N = (p, q) => lerp(p, q, k);
  const s = R.sky.material.uniforms;
  s.top.value.copy(C(a.top, b.top)); s.mid.value.copy(C(a.mid, b.mid)); s.bot.value.copy(C(a.bot, b.bot)); s.sunC.value.copy(C(a.sun, b.sun)); s.disc.value = N(a.disc, b.disc);
  const d = new T.Vector3(...a.dir).lerp(new T.Vector3(...b.dir), k).normalize(); s.sun.value.copy(d);
  R.sun.color.copy(C(a.sun, b.sun)); R.sun.intensity = N(a.sunI, b.sunI); R.sun.position.copy(d).multiplyScalar(260).add(R.sun.target.position);
  R.hemi.color.copy(C(a.sky, b.sky)); R.hemi.groundColor.copy(C(a.gnd, b.gnd)); R.hemi.intensity = N(a.hemi, b.hemi);
  R.scene.fog.color.copy(C(a.fog, b.fog)); R.night = N(a.night, b.night); U.uLit.value = N(a.lit, b.lit);
  R.amb.copy(C(a.amb, b.amb)).multiplyScalar(lerp(.95, .4, R.night));
  for (const P of [R.dust, R.fire]) { P.mat.uniforms.uFog.value.copy(R.scene.fog.color); }
  R.water.material.color.copy(C(a.mid, b.mid)).lerp(new T.Color('#0d2a3a'), .55);
  for (const c of R.clouds) c.material.color.copy(C(a.bot, b.bot)).lerp(new T.Color(a.k === 'night' && k < .5 || b.k === 'night' && k >= .5 ? '#20283f' : '#ffffff'), .5);
  R.starMat.uniforms.uA.value = Math.max(0, R.night - .4) / .6;
  R.roomLamp.intensity = lerp(.4, 6, R.night);
}
function envFromSky() { // отражения в стёклах и в реке — небо текущего времени суток
  if (E.lo || !R.pmrem) return;
  try {
    const sc = new T.Scene(), sk = new T.Mesh(new T.SphereGeometry(100, 32, 16), R.sky.material); sc.add(sk);
    const rt = R.pmrem.fromScene(sc, 0, .1, 200); if (R.envRT) R.envRT.dispose(); R.envRT = rt; R.scene.environment = rt.texture; sk.geometry.dispose();
  } catch (e) { /* без отражений тоже красиво */ }
}

/* ---------- то, что не разрушается: комната у окна, река, мост, дальний город, горы, облака ---------- */
const CAM = { x: 0, y: 46, z: 62 };
function buildStatic() {
  const S = R.scene, lo = E.lo;
  R.sky = new T.Mesh(new T.SphereGeometry(950, 32, 16), skyMat()); R.sky.renderOrder = -10; S.add(R.sky);
  // звёзды
  { const n = 900, g = new T.BufferGeometry(), p = new Float32Array(n * 3), tw = new Float32Array(n); for (let i = 0; i < n; i++) { const a = Math.random() * TAU, y = Math.pow(Math.random(), .7) * .9 + .06, r = Math.sqrt(1 - y * y); p[i * 3] = Math.cos(a) * r * 900; p[i * 3 + 1] = y * 900; p[i * 3 + 2] = Math.sin(a) * r * 900; tw[i] = Math.random(); }
    g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('aTw', new T.BufferAttribute(tw, 1));
    R.starMat = new T.ShaderMaterial({ uniforms: { uA: { value: 0 }, uT: { value: 0 }, uHat: { value: 0 } }, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false,
      vertexShader: 'attribute float aTw; uniform float uT; uniform float uHat; varying float vA; void main(){ vA = 0.55 + 0.45 * sin(uT * (1.0 + aTw * 3.0) + aTw * 40.0) + uHat * step(0.8, aTw); gl_PointSize = 1.2 + aTw * 1.8; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uA; varying float vA; void main(){ vec2 p = gl_PointCoord - 0.5; float d = 1.0 - smoothstep(0.1, 0.5, length(p)); gl_FragColor = vec4(vec3(0.9, 0.95, 1.0), d * vA * uA); }' });
    const st = new T.Points(g, R.starMat); st.renderOrder = -9; st.frustumCulled = false; S.add(st); }
  R.hemi = new T.HemisphereLight('#cfe4ff', '#6b6358', 1.3); S.add(R.hemi);
  const sun = new T.DirectionalLight('#fff', 3); sun.target.position.set(0, 0, -150); S.add(sun); S.add(sun.target); R.sun = sun;
  if (!lo) { sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); Object.assign(sun.shadow.camera, { left: -230, right: 230, top: 200, bottom: -200, near: 10, far: 700 }); sun.shadow.bias = -.0012; sun.shadow.normalBias = 1.1; }
  // вспышки взрывов
  R.flashes = []; for (let i = 0; i < (lo ? 2 : 4); i++) { const l = new T.PointLight('#ffb070', 0, 160, 1.6); S.add(l); R.flashes.push(l); }
  // дальняя земля, горы, облака
  { const g = new T.Mesh(new T.PlaneGeometry(3000, 3000), M('#4d4a44')); g.rotation.x = -Math.PI / 2; g.position.set(0, -.25, -900); g.receiveShadow = true; S.add(g); }
  for (let i = 0; i < 14; i++) { const h = rnd(60, 160), m = new T.Mesh(new T.ConeGeometry(rnd(140, 260), h, 6), M('#5a5f6e')); m.position.set(-900 + i * 140 + rnd(-40, 40), h / 2 - 5, rnd(-820, -700)); m.rotation.y = Math.random(); S.add(m); }
  R.clouds = [];
  for (let i = 0; i < 9; i++) { const m = new T.Mesh(new T.PlaneGeometry(rnd(260, 420), rnd(70, 120)), new T.MeshBasicMaterial({ map: TX.cloud, transparent: true, depthWrite: false, fog: false, opacity: rnd(.5, .85) })); m.position.set(rnd(-600, 600), rnd(170, 260), rnd(-700, -350)); m.lookAt(CAM.x, m.position.y - 40, CAM.z); S.add(m); m.userData.v = rnd(1.5, 4); R.clouds.push(m); }
  // река на переднем плане, набережные, мост
  { const g = new T.PlaneGeometry(1400, 26, lo ? 60 : 160, 8); g.rotateX(-Math.PI / 2); g.translate(0, -1.4, 19); R.water = mesh(g, new T.MeshStandardMaterial({ color: '#1d4a60', roughness: .08, metalness: .35, envMapIntensity: 1.2 }), false); R.water.receiveShadow = true; S.add(R.water); R.water0 = Float32Array.from(g.attributes.position.array); }
  for (const z of [5.5, 32.5]) { box(1400, 3.2, 3, M('#8d877c'), 0, -1.2, z, S).castShadow = false; box(1400, .5, .4, M('#c9c2b5'), 0, .55, z + (z < 10 ? -1.3 : 1.3), S); }
  { const g = new T.Mesh(new T.PlaneGeometry(1400, 40), M('#55674a')); g.rotation.x = -Math.PI / 2; g.position.set(0, 0, 54); g.receiveShadow = true; S.add(g); }
  { // мост с арками на дороге x = -88
    const br = new T.Group(); br.position.set(-88, 0, 19); S.add(br); const st = M('#9a948a'), mt = M('#c43b2f', { roughness: .5, metalness: .4 });
    box(12, .9, 30, st, 0, .9, 0, br); for (const sx of [-5.6, 5.6]) { box(.4, 1, 30, st, sx, 1.8, 0, br); for (let k = 0; k < 9; k++) { const a = k / 8 * Math.PI, z = -Math.cos(a) * 14, y = Math.sin(a) * 9 + 1.3; const p = box(.5, .5, 3.6, mt, sx, y, z, br); p.rotation.x = Math.atan2(Math.cos(a) * 9, Math.sin(a) * 14); if (k % 2 === 0 && k > 0 && k < 8) box(.18, y - 1.3, .18, mt, sx, 1.3 + (y - 1.3) / 2, z, br); } }
  }
  // дальний город (не ломается): те же окна, что и у ближнего
  { const n = lo ? 90 : 160, g = new T.BoxGeometry(1, 1, 1), info = new Float32Array(n * 4); g.setAttribute('aInfo', new T.InstancedBufferAttribute(info, 4));
    const im = new T.InstancedMesh(g, R.cmat, n), d = new T.Object3D(), c = new T.Color();
    for (let i = 0; i < n; i++) { const x = rnd(-520, 520), z = rnd(-480, -330), h = rnd(18, 70) + (Math.abs(x) < 160 ? rnd(0, 60) : 0), w = rnd(12, 26); d.position.set(x, h / 2, z); d.scale.set(w, h, rnd(12, 24)); d.updateMatrix(); im.setMatrixAt(i, d.matrix); c.setHSL(rnd(.55, .65), rnd(.05, .15), rnd(.45, .7)); im.setColorAt(i, c); info[i * 4] = (Math.random() * 1000) | 0; info[i * 4 + 1] = pick([1, 2, 3, 3]); info[i * 4 + 3] = 1; }
    im.receiveShadow = false; S.add(im); R.far = im; }
  buildRoom();
}
function buildRoom() { // комната у окна: стена, рама, подоконник, цветок, кружка, колонка, занавеска
  const S = R.scene, cy = CAM.y, z0 = CAM.z - 1.7, G = new T.Group(); S.add(G); R.room = G;
  const wall = M('#d8cfc0', { roughness: .95 }), frame = M('#f3f1ea', { roughness: .5 }), sill = M('#ece7dc', { roughness: .45 });
  const ox0 = -1.5, ox1 = 1.5, oy0 = cy - 1.18, oy1 = cy + .55, nb = (w, h, d, m, x, y, z) => { const o = mesh(new T.BoxGeometry(w, h, d), m, false); o.position.set(x, y, z); o.receiveShadow = false; G.add(o); return o; };
  nb(6, 4, .3, wall, -3 + ox0, cy, z0 + .15); nb(6, 4, .3, wall, 3 + ox1, cy, z0 + .15); nb(ox1 - ox0, 3, .3, wall, 0, oy1 + 1.5, z0 + .15); nb(ox1 - ox0, 3, .3, wall, 0, oy0 - 1.5, z0 + .15);
  const t = .07; nb(ox1 - ox0, t, .12, frame, 0, oy1 - t / 2, z0 + .05); nb(t, oy1 - oy0, .12, frame, ox0 + t / 2, (oy0 + oy1) / 2, z0 + .05); nb(t, oy1 - oy0, .12, frame, ox1 - t / 2, (oy0 + oy1) / 2, z0 + .05);
  nb(ox1 - ox0 + .3, .05, .34, sill, 0, oy0 - .025, z0 + .15);
  // цветок в горшке
  const pot = mesh(new T.CylinderGeometry(.07, .055, .13, 14), M('#c8643c'), false); pot.position.set(-.95, oy0 + .065, z0 + .12); G.add(pot);
  R.plant = new T.Group(); R.plant.position.set(-.95, oy0 + .13, z0 + .12); G.add(R.plant);
  for (let i = 0; i < 9; i++) { const l = mesh(new T.SphereGeometry(1, 8, 6), M(i % 2 ? '#3f8f3a' : '#5aa845'), false); const a = i / 9 * TAU, h = rnd(.12, .26); l.scale.set(.025, h * .5, .06); l.position.set(Math.cos(a) * .04, h * .45, Math.sin(a) * .04); l.rotation.set(Math.sin(a) * .5, a, Math.cos(a) * .5); R.plant.add(l); }
  // кружка
  const mug = mesh(new T.CylinderGeometry(.04, .036, .09, 16), M('#3d6fb8', { roughness: .3 }), false); mug.position.set(-.62, oy0 + .045, z0 + .16); G.add(mug);
  { const h = new T.Mesh(new T.TorusGeometry(.025, .007, 6, 12), M('#3d6fb8', { roughness: .3 })); h.position.set(-.58, oy0 + .05, z0 + .16); G.add(h); }
  // колонка: диффузор качается от баса
  const spk = new T.Group(); spk.position.set(1.05, oy0, z0 + .13); spk.rotation.y = -.35; G.add(spk);
  { const b = mesh(new T.BoxGeometry(.16, .24, .15), M('#1d1d22', { roughness: .6 }), false); b.position.y = .12; spk.add(b); }
  R.cone = new T.Mesh(new T.CylinderGeometry(.055, .03, .02, 18), M('#2c2c33', { roughness: .4 })); R.cone.rotation.x = Math.PI / 2; R.cone.position.set(0, .09, -.075); spk.add(R.cone);
  { const tw = new T.Mesh(new T.CylinderGeometry(.018, .012, .01, 12), M('#40404a')); tw.rotation.x = Math.PI / 2; tw.position.set(0, .19, -.076); spk.add(tw); }
  R.spkLed = new T.Mesh(new T.SphereGeometry(.006, 6, 6), new T.MeshBasicMaterial({ color: '#46f0ff' })); R.spkLed.position.set(.06, .025, -.076); spk.add(R.spkLed);
  // занавеска слева — колышется от ветра и баса
  const cg = new T.PlaneGeometry(.9, 2.1, 18, 16); R.curt = new T.Mesh(cg, new T.MeshStandardMaterial({ color: '#b84a5a', roughness: .9, side: T.DoubleSide, transparent: true, opacity: .96 })); R.curt.position.set(ox0 + .05, cy - .3, z0 + .4); G.add(R.curt); R.curt0 = Float32Array.from(cg.attributes.position.array);
  { const rod = new T.Mesh(new T.CylinderGeometry(.015, .015, 3.6, 8), M('#5b4636', { metalness: .3 })); rod.rotation.z = Math.PI / 2; rod.position.set(0, cy + .76, z0 + .4); G.add(rod); }
  R.roomLamp = new T.PointLight('#ffcf9a', 1, 5, 1.5); R.roomLamp.position.set(.4, cy + .7, CAM.z + .6); G.add(R.roomLamp);
}

/* ---------- генерация города: кварталы, дома из «кирпичиков»-этажей ---------- */
const PITCH = 44, BS = 34, FH = 3.6, NXI = 4, NZJ = 7;
const PAL = [
  ['#a5573f', '#b8664a', '#8f4a38', '#c58a62', '#d8c2a0', '#9c6b52'], // кирпич
  ['#cfcac0', '#bfc6cc', '#d8d0bf', '#a9b3b8', '#e0d6c4', '#c9b9a6'], // панельки
  ['#8a96a3', '#b3b9bf', '#6d7884', '#c0b8a8', '#9aa4ae'],            // офисы
  ['#5d7d99', '#476a86', '#6f8fa8', '#3d5568', '#7f8fa0']             // стекло
];
const SIGNS = [['HOTEL', '#ff4fa8'], ['RADIO', '#4fe3ff'], ['CINEMA', '#ffcf3f'], ['PIZZA', '#ff6a3a'], ['BANK', '#7dff8a'], ['24/7', '#ff3355'], ['NEON', '#b06bff'], ['CAFE', '#ffd23f'], ['METRO', '#3a8bff'], ['DISCO', '#ff3fd0']];
const HM = { x0: -200, z0: -396, s: 2, n: 200 };
function genCity() {
  const lo = E.lo, MAXC = lo ? 4600 : 7600;
  const city = { blocks: [], roadX: [], roadZ: [], gx0: -200, gz0: -396, gsz: 400, bld: [], trees: [], dc: [rnd(-50, 50), rnd(-190, -120)] };
  for (let k = -NXI - 1; k <= NXI; k++) city.roadX.push((k + .5) * PITCH);
  for (let j = 0; j <= NZJ; j++) city.roadZ.push(-4 - j * PITCH);
  let budget = 0;
  for (let j = 0; j < NZJ; j++) for (let i = -NXI; i <= NXI; i++) {
    const bx = i * PITCH, bz = -26 - j * PITCH, dd = Math.hypot(bx - city.dc[0], bz - city.dc[1]);
    const park = dd > 70 && Math.random() < .12;
    const blk = { x: bx, z: bz, s: BS, park }; city.blocks.push(blk);
    if (park) { for (let n = 0; n < 12; n++) city.trees.push({ x: bx + rnd(-15, 15), z: bz + rnd(-15, 15), s: rnd(.8, 1.4), alive: true }); continue; }
    const mode = dd < 60 ? pick([1, 1, 2]) : pick([1, 2, 2, 4, 4]);
    const lots = mode === 1 ? [[0, 0, BS, BS]] : mode === 2 ? (Math.random() < .5 ? [[-BS / 4, 0, BS / 2, BS], [BS / 4, 0, BS / 2, BS]] : [[0, -BS / 4, BS, BS / 2], [0, BS / 4, BS, BS / 2]]) : [[-BS / 4, -BS / 4, BS / 2, BS / 2], [BS / 4, -BS / 4, BS / 2, BS / 2], [-BS / 4, BS / 4, BS / 2, BS / 2], [BS / 4, BS / 4, BS / 2, BS / 2]];
    for (const [lx, lz, lw, ld] of lots) {
      const w = lw - rnd(3, mode === 1 ? 10 : 6), d = ld - rnd(3, mode === 1 ? 10 : 6), x = bx + lx + rnd(-1, 1), z = bz + lz + rnd(-1, 1);
      const hm = 10 + 80 * Math.exp(-Math.pow(dd / 85, 2)) + rnd(-6, 14) + (Math.random() < .08 ? 30 : 0);
      let nf = clamp(Math.round(hm / FH), 2, 34);
      const style = nf > 18 ? pick([2, 3, 3]) : nf > 9 ? pick([1, 1, 2, 3]) : pick([0, 0, 1]);
      const cs0 = lo ? 6.5 : 5, cw = clamp(Math.round(w / cs0), 1, 6), cd = clamp(Math.round(d / cs0), 1, 6);
      city.bld.push({ x, z, w, d, cw, cd, nf, style, col: pick(PAL[style]), dd });
      budget += cw * cd * nf;
    }
  }
  // не больше MAXC «кирпичиков»: срезаем верх самым высоким
  for (let guard = 0; budget > MAXC && guard < 400; guard++) {
    let m = null; for (const b of city.bld) if (b.nf > 2 && (!m || b.nf * b.cw * b.cd > m.nf * m.cw * m.cd)) m = b;
    if (!m) { for (const b of city.bld) { b.cw = Math.max(1, Math.ceil(b.cw / 2)); b.cd = Math.max(1, Math.ceil(b.cd / 2)); } }
    else m.nf = Math.max(2, Math.floor(m.nf * .85));
    budget = city.bld.reduce((s, b) => s + b.cw * b.cd * b.nf, 0);
  }
  return city;
}
function buildCity(city) {
  const S = R.scene, lo = E.lo; disposeCity();
  // считаем кирпичики: этажи + уступы у башен + надстройки на крыше
  const plan = [];
  for (const b of city.bld) {
    const cells = new Int32Array(b.cw * b.cd * (b.nf + 1)).fill(-1), cs = b.w / b.cw, cz = b.d / b.cd;
    const setb = b.nf > 14 && b.cw > 2 && b.cd > 2 && Math.random() < .7 ? Math.floor(b.nf * rnd(.55, .8)) : 99;
    const crown = b.nf > 20 && Math.random() < .5;
    for (let f = 0; f < b.nf; f++) for (let iz = 0; iz < b.cd; iz++) for (let ix = 0; ix < b.cw; ix++) {
      const edge = ix === 0 || iz === 0 || ix === b.cw - 1 || iz === b.cd - 1;
      if (f >= setb && edge) continue;
      if (crown && f >= b.nf - 2 && (ix + iz) % 2) continue;
      plan.push({ b, f, ix, iz, k: 0 });
    }
    // надстройки: бак, кондиционеры, будка, антенна
    let top = 0; for (const p of plan) if (p.b === b) top = Math.max(top, p.f);
    const tops = plan.filter(p => p.b === b && p.f === top), np = Math.min(tops.length, b.nf > 18 ? 3 : pick([0, 1, 2]));
    for (let i = 0; i < np; i++) { const t = tops[(Math.random() * tops.length) | 0]; if (plan.some(p => p.b === b && p.f === top + 1 && p.ix === t.ix && p.iz === t.iz)) continue; plan.push({ b, f: top + 1, ix: t.ix, iz: t.iz, k: b.nf > 18 && i === 0 ? 2 : 1 }); }
    Object.assign(b, { cells, cs, cz, top: top + 1, alive: 0, total: 0, seed: Math.random() * 50, group: null, fallen: false, box: new T.Box3(), dirty: true });
  }
  const n = plan.length, geo = new T.BoxGeometry(1, 1, 1), info = new Float32Array(n * 4);
  geo.setAttribute('aInfo', new T.InstancedBufferAttribute(info, 4));
  const im = new T.InstancedMesh(geo, R.cmat, n); im.castShadow = !lo; im.receiveShadow = true; im.frustumCulled = false;
  im.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const CK = R.ck = { n, im, info, b: new Array(n), f: new Int16Array(n), cell: new Int32Array(n), st: new Uint8Array(n),
    px: new Float32Array(n), py: new Float32Array(n), pz: new Float32Array(n), sx: new Float32Array(n), sy: new Float32Array(n), sz: new Float32Array(n),
    x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), rx: new Float32Array(n), ry: new Float32Array(n), rz: new Float32Array(n),
    vx: new Float32Array(n), vy: new Float32Array(n), vz: new Float32Array(n), wx: new Float32Array(n), wy: new Float32Array(n), wz: new Float32Array(n),
    dl: new Float32Array(n), heavy: new Uint8Array(n), grow: new Float32Array(n), dyn: [] };
  const c = new T.Color();
  plan.forEach((p, id) => {
    const b = p.b, cell = p.iz * b.cw + p.ix; b.cells[p.f * b.cw * b.cd + cell] = id; b.total++; b.alive++;
    let cx = b.x - b.w / 2 + (p.ix + .5) * b.cs, cz = b.z - b.d / 2 + (p.iz + .5) * b.cz, sx = b.cs + .02, sy = FH, sz = b.cz + .02, y = p.f * FH + FH / 2;
    if (p.k === 1) { const s = rnd(.35, .6); sx = b.cs * s; sz = b.cz * s; sy = rnd(1.6, 3.2); y = p.f * FH + sy / 2; cx += rnd(-.2, .2) * b.cs; }
    if (p.k === 2) { sx = sz = .7; sy = rnd(10, 22); y = p.f * FH + sy / 2; }
    CK.b[id] = b; CK.f[id] = p.f; CK.cell[id] = cell; CK.st[id] = 0;
    CK.px[id] = CK.x[id] = cx; CK.py[id] = CK.y[id] = y; CK.pz[id] = CK.z[id] = cz; CK.sx[id] = sx; CK.sy[id] = sy; CK.sz[id] = sz;
    info[id * 4] = (Math.random() * 1000) | 0; info[id * 4 + 1] = p.k ? 4 : b.style; info[id * 4 + 2] = 0; info[id * 4 + 3] = p.k ? 2 : p.f === 0 ? 0 : 1;
    c.set(p.k === 2 ? '#d0d4d8' : p.k === 1 ? pick(['#7c7f86', '#8a7766', '#a2a5aa']) : b.col);
    if (!p.k) c.offsetHSL(0, 0, rnd(-.02, .02));
    im.setColorAt(id, c);
  });
  for (const b of city.bld) b.h0 = b.top * FH;
  R.cks = { cnt: n }; S.add(im); R.city = city; R.cim = im;
  for (let i = 0; i < n; i++) setM(i);
  im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
  for (const b of city.bld) bBox(b);
  // земля под раскладку
  R.gtex = groundTex(city);
  R.ground = new T.Mesh(new T.PlaneGeometry(city.gsz, city.gsz), new T.MeshStandardMaterial({ map: R.gtex, roughness: .95 }));
  R.ground.rotation.x = -Math.PI / 2; R.ground.position.set(city.gx0 + city.gsz / 2, 0, city.gz0 + city.gsz / 2); R.ground.receiveShadow = true; S.add(R.ground);
  R.hmap = new Float32Array(HM.n * HM.n);
  buildTrees(city); buildCars(city); buildSigns(city); buildLamps(city);
}
function disposeCity() {
  const S = R.scene;
  for (const k of ['cim', 'ground', 'trunks', 'crowns', 'cars']) if (R[k]) { S.remove(R[k]); R[k].geometry.dispose(); if (k === 'ground') { R[k].material.dispose(); } if (R[k].dispose) R[k].dispose(); R[k] = null; }
  if (R.gtex) { R.gtex.dispose(); R.gtex = null; }
  if (R.signs) for (const s of R.signs) { S.remove(s.m); s.m.geometry.dispose(); s.m.material.map.dispose(); s.m.material.dispose(); }
  R.signs = []; R.craters && R.craters.forEach(c => { c.visible = false; c.userData.a = 0; });
  R.emit = []; R.groups = []; R.proj = []; R.beams = [];
  if (R.dust) { R.dust.clear(); R.fire.clear(); }
  if (R.fr) { R.fr.on.fill(0); const o = new T.Object3D(); o.scale.set(0, 0, 0); o.updateMatrix(); for (let i = 0; i < R.fr.n; i++) R.frags.setMatrixAt(i, o.matrix); R.frags.instanceMatrix.needsUpdate = true; }
}
const DM = { o: null };
function setM(i) { // матрица экземпляра из позиции/поворота/масштаба (+ рост при отстройке)
  const CK = R.ck, o = DM.o || (DM.o = new T.Object3D());
  if (CK.st[i] === 4) { o.scale.set(0, 0, 0); o.position.set(0, -50, 0); o.rotation.set(0, 0, 0); }
  else {
    let k = 1; if (R.growT >= 0) k = clamp((R.growT - CK.grow[i]) / .45, 0, 1); k = Math.max(k * k * (3 - 2 * k), .0001);
    o.scale.set(CK.sx[i], CK.sy[i] * k, CK.sz[i]); o.position.set(CK.x[i], CK.y[i] - CK.sy[i] * (1 - k) / 2, CK.z[i]); o.rotation.set(CK.rx[i], CK.ry[i], CK.rz[i]);
  }
  o.updateMatrix(); CK.im.setMatrixAt(i, o.matrix);
}
function bBox(b) { // рамка дома по целым кирпичикам (для прицела и столкновений)
  const CK = R.ck; let top = 0, any = false;
  for (let i = 0; i < b.cells.length; i++) { const id = b.cells[i]; if (id >= 0 && CK.st[id] === 0) { any = true; top = Math.max(top, CK.py[id] + CK.sy[id] / 2); } }
  b.top = top; b.any = any; b.box.min.set(b.x - b.w / 2, 0, b.z - b.d / 2); b.box.max.set(b.x + b.w / 2, Math.max(.1, top), b.z + b.d / 2); b.dirty = false;
}
function buildTrees(city) {
  const n = city.trees.length; if (!n) return;
  const tg = new T.CylinderGeometry(.25, .35, 1, 6), cg = new T.IcosahedronGeometry(1, 1);
  const tr = new T.InstancedMesh(tg, M('#5b4433'), n), cr = new T.InstancedMesh(cg, M('#4d8a3c', { roughness: .9 }), n), o = new T.Object3D(), c = new T.Color();
  city.trees.forEach((t, i) => { o.position.set(t.x, 1.6 * t.s, t.z); o.scale.set(t.s, 3.2 * t.s, t.s); o.rotation.set(0, 0, 0); o.updateMatrix(); tr.setMatrixAt(i, o.matrix); o.position.y = 4.4 * t.s; o.scale.set(2.4 * t.s, 2.8 * t.s, 2.4 * t.s); o.rotation.y = Math.random() * 3; o.updateMatrix(); cr.setMatrixAt(i, o.matrix); c.setHSL(rnd(.24, .33), rnd(.35, .55), rnd(.25, .38)); cr.setColorAt(i, c); });
  tr.castShadow = cr.castShadow = !E.lo; cr.receiveShadow = true; R.scene.add(tr); R.scene.add(cr); R.trunks = tr; R.crowns = cr;
}
function buildCars(city) {
  const n = E.lo ? 36 : 64, g = new T.BoxGeometry(4.2, 1.5, 1.9);
  const im = new T.InstancedMesh(g, M('#ffffff', { roughness: .35, metalness: .3 }), n), c = new T.Color(); im.castShadow = !E.lo; im.frustumCulled = false; im.instanceMatrix.setUsage(T.DynamicDrawUsage);
  R.carL = [];
  for (let i = 0; i < n; i++) {
    const ax = Math.random() < .5 ? 'x' : 'z', line = ax === 'x' ? pick(city.roadX) : pick(city.roadZ), dir = Math.random() < .5 ? 1 : -1;
    R.carL.push({ ax, line, dir, p: ax === 'x' ? rnd(-312, -4) : rnd(-198, 198), v: rnd(9, 16), x: 0, y: .75, z: 0, rx: 0, ry: 0, rz: 0, vx: 0, vy: 0, vz: 0, dead: 0, burn: 0 });
    c.set(pick(['#d33a2c', '#f2f2f2', '#1f2a44', '#e8b923', '#3a7d44', '#8a8f96', '#111111', '#2b6cb0', '#f08a24'])); im.setColorAt(i, c);
  }
  R.scene.add(im); R.cars = im;
}
function buildSigns(city) {
  R.signs = [];
  const cand = city.bld.filter(b => b.nf >= 6 && b.nf <= 22).sort(() => Math.random() - .5).slice(0, E.lo ? 5 : 9);
  for (const b of cand) {
    const [txt, col] = pick(SIGNS), ix = (b.cw / 2) | 0, f = b.nf - 1, id = b.cells[f * b.cw * b.cd + (b.cd - 1) * b.cw + ix];
    if (id < 0) continue;
    const w = Math.min(b.w * .9, 16), m = new T.Mesh(new T.PlaneGeometry(w, w / 4), new T.MeshBasicMaterial({ map: signTex(txt, col), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    m.position.set(b.x, b.nf * FH + w / 8 + .6, b.z + b.d / 2 + .1); R.scene.add(m); R.signs.push({ m, id, ph: Math.random() * 6, dead: false });
  }
}
function buildLamps(city) { // фонари вдоль улиц и фары машин — один набор светящихся точек
  const pts = [];
  for (const x of city.roadX) for (let z = -8; z > -312; z -= 22) { pts.push([x - 5.6, 6, z]); pts.push([x + 5.6, 6, z - 11]); }
  for (const z of city.roadZ) for (let x = -196; x < 196; x += 22) { pts.push([x, 6, z - 5.6]); pts.push([x + 11, 6, z + 5.6]); }
  for (let x = -600; x < 600; x += 16) { pts.push([x, 5, 4]); pts.push([x + 8, 5, 34.5]); }
  R.lampPts = pts;
}

/* ---------- разрушение: обломки, складывание этажей, заваливание башен ---------- */
const V3 = () => new T.Vector3();
function hIdx(x, z) { const i = ((x - HM.x0) / HM.s) | 0, j = ((z - HM.z0) / HM.s) | 0; return i < 0 || j < 0 || i >= HM.n || j >= HM.n ? -1 : j * HM.n + i; }
function heightAt(x, z) { const k = hIdx(x, z); return k < 0 ? 0 : R.hmap[k]; }
function addH(x, z, v) { const k = hIdx(x, z); if (k >= 0) R.hmap[k] = Math.min(9, R.hmap[k] + v); }
const VAL = [.7, .9, 2.4, 3.2, .3];
function toDebris(id, vx, vy, vz, heavy, delay) {
  const CK = R.ck, s = CK.st[id]; if (s === 1 || s === 2 || s === 4) return;
  const b = CK.b[id]; b.alive--; b.dirty = true; R.destroyed++; G.dmg += VAL[CK.info[id * 4 + 1] | 0] || 1; G.chain++; G.charge = Math.min(1, G.charge + .0016);
  CK.st[id] = 1; CK.vx[id] = vx; CK.vy[id] = vy; CK.vz[id] = vz; CK.dl[id] = delay || 0; CK.heavy[id] = heavy ? 1 : 0;
  const sp = Math.min(6, 1 + Math.hypot(vx, vy, vz) * .15); CK.wx[id] = rnd(-1, 1) * sp; CK.wy[id] = rnd(-1, 1) * sp; CK.wz[id] = rnd(-1, 1) * sp;
  if (CK.info[id * 4 + 3] < 1.5) { CK.sx[id] *= rnd(.6, .9); CK.sy[id] *= rnd(.5, .85); CK.sz[id] *= rnd(.6, .9); }
  CK.dyn.push(id);
  const nf = E.lo ? 1 : 2 + (Math.random() * 2 | 0);
  for (let k = 0; k < nf; k++) frag(CK.x[id] + rnd(-1, 1) * CK.sx[id] * .5, CK.y[id] + rnd(-1, 1) * CK.sy[id] * .4, CK.z[id] + rnd(-1, 1) * CK.sz[id] * .5, vx * rnd(.6, 1.3) + rnd(-4, 4), vy + rnd(0, 6), vz * rnd(.6, 1.3) + rnd(-4, 4), CK.info[id * 4 + 1] === 3 ? 1 : 0);
  if (Math.random() < .35) R.dust.spawn(PT.dust, CK.x[id], CK.y[id], CK.z[id], vx * .2, vy * .2 + 1, vz * .2, rnd(3, 6), 4, rnd(10, 18), .62, .58, .52, .55, 1.2, .4);
  const MAXD = E.lo ? 360 : 820;
  if (CK.dyn.length > MAXD) { const old = CK.dyn.shift(); if (CK.st[old] === 1) { CK.st[old] = 2; CK.y[old] = heightAt(CK.x[old], CK.z[old]) + Math.min(CK.sx[old], CK.sy[old], CK.sz[old]) * .4; setM(old); } }
}
function stepDebris(dt) {
  const CK = R.ck, dyn = CK.dyn; let w = 0, puffs = 0;
  for (let k = 0; k < dyn.length; k++) {
    const i = dyn[k]; if (CK.st[i] !== 1) continue;
    if (CK.dl[i] > 0) { CK.dl[i] -= dt; dyn[w++] = i; continue; }
    CK.vy[i] -= 24 * dt; CK.x[i] += CK.vx[i] * dt; CK.y[i] += CK.vy[i] * dt; CK.z[i] += CK.vz[i] * dt;
    CK.rx[i] += CK.wx[i] * dt; CK.ry[i] += CK.wy[i] * dt; CK.rz[i] += CK.wz[i] * dt;
    const half = Math.min(CK.sx[i], CK.sy[i], CK.sz[i]) * .42, gr = heightAt(CK.x[i], CK.z[i]) + half;
    if (CK.y[i] < gr) {
      CK.y[i] = gr;
      if (CK.vy[i] < -5) {
        const f = CK.vy[i]; CK.vy[i] = -f * .2; CK.vx[i] *= .5; CK.vz[i] *= .5; CK.wx[i] *= .45; CK.wy[i] *= .45; CK.wz[i] *= .45;
        if (puffs < 6 && f < -9) { puffs++; R.dust.spawn(PT.dust, CK.x[i], gr, CK.z[i], rnd(-3, 3), 1.5, rnd(-3, 3), rnd(3, 6), 5, rnd(12, 22), .66, .62, .55, .5, 1.6, .3); }
      } else { CK.st[i] = 2; addH(CK.x[i], CK.z[i], CK.sx[i] * CK.sy[i] * CK.sz[i] / 14); setM(i); continue; }
    }
    if (CK.heavy[i] && ((R.frame + i) % 3 === 0) && CK.y[i] > 3) hitBld(i);
    setM(i); dyn[w++] = i;
  }
  dyn.length = w;
}
function hitBld(i) { // тяжёлый обломок влетел в соседний дом
  const CK = R.ck, x = CK.x[i], y = CK.y[i], z = CK.z[i];
  for (const b of R.city.bld) {
    if (b === CK.b[i] || !b.any || b.group || x < b.box.min.x || x > b.box.max.x || z < b.box.min.z || z > b.box.max.z || y > b.box.max.y) continue;
    const ix = clamp(((x - (b.x - b.w / 2)) / b.cs) | 0, 0, b.cw - 1), iz = clamp(((z - (b.z - b.d / 2)) / b.cz) | 0, 0, b.cd - 1), f = clamp((y / FH) | 0, 0, b.nf - 1);
    const vx = CK.vx[i], vy = CK.vy[i], vz = CK.vz[i]; let hit = 0;
    for (let df = -1; df <= 1; df++) { const ff = f + df; if (ff < 0 || ff >= b.nf) continue; const id = b.cells[ff * b.cw * b.cd + iz * b.cw + ix]; if (id >= 0 && CK.st[id] === 0) { toDebris(id, vx * .5 + rnd(-3, 3), vy * .3 + rnd(0, 3), vz * .5 + rnd(-3, 3), 0, 0); hit++; } }
    if (hit) { CK.heavy[i] = 0; CK.vx[i] *= .4; CK.vz[i] *= .4; R.pendS.add(b); R.dust.spawn(PT.dust, x, y, z, 0, 1, 0, rnd(4, 7), 6, 20, .6, .56, .5, .6, 1, .3); }
    return;
  }
}
// фрагменты: мелкие куски бетона и стекла
function buildFrags() {
  const n = E.lo ? 500 : 1300, g = new T.BoxGeometry(1, 1, 1), im = new T.InstancedMesh(g, M('#ffffff', { roughness: .8 }), n);
  im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = false; const c = new T.Color();
  for (let i = 0; i < n; i++) { c.set(pick(['#8d8a84', '#a6a29a', '#6f6c66', '#b9b2a6', '#5a5650'])); im.setColorAt(i, c); }
  R.frags = im; R.scene.add(im);
  R.fr = { n, i: 0, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), vx: new Float32Array(n), vy: new Float32Array(n), vz: new Float32Array(n), r: new Float32Array(n), w: new Float32Array(n), s: new Float32Array(n), life: new Float32Array(n), on: new Uint8Array(n), glass: new Uint8Array(n) };
  const o = new T.Object3D(); o.scale.set(0, 0, 0); o.updateMatrix(); for (let i = 0; i < n; i++) im.setMatrixAt(i, o.matrix);
}
function frag(x, y, z, vx, vy, vz, glass) {
  const F = R.fr, i = F.i; F.i = (F.i + 1) % F.n;
  F.x[i] = x; F.y[i] = y; F.z[i] = z; F.vx[i] = vx; F.vy[i] = vy; F.vz[i] = vz; F.r[i] = Math.random() * 6; F.w[i] = rnd(-8, 8); F.s[i] = glass ? rnd(.3, .7) : rnd(.4, 1.3); F.life[i] = rnd(7, 14); F.on[i] = 1; F.glass[i] = glass;
  if (glass) { R.frags.setColorAt(i, new T.Color(pick(['#9ec9e8', '#cfe6f5', '#6f9fbf']))); R.frags.instanceColor.needsUpdate = true; }
}
function stepFrags(dt) {
  const F = R.fr, o = DM.o || (DM.o = new T.Object3D()); let any = false;
  for (let i = 0; i < F.n; i++) {
    if (!F.on[i]) continue; any = true;
    F.life[i] -= dt;
    if (F.life[i] <= 0) { F.on[i] = 0; o.position.set(0, -50, 0); o.scale.set(0, 0, 0); o.updateMatrix(); R.frags.setMatrixAt(i, o.matrix); continue; }
    const gr = heightAt(F.x[i], F.z[i]) + F.s[i] * .3;
    if (F.y[i] > gr || F.vy[i] > 0) { F.vy[i] -= 24 * dt; F.x[i] += F.vx[i] * dt; F.y[i] += F.vy[i] * dt; F.z[i] += F.vz[i] * dt; F.r[i] += F.w[i] * dt; if (F.y[i] < gr) { F.y[i] = gr; F.vy[i] = Math.abs(F.vy[i]) > 4 ? -F.vy[i] * .25 : 0; F.vx[i] *= .5; F.vz[i] *= .5; F.w[i] *= .4; } }
    const sk = F.life[i] < 1.5 ? F.life[i] / 1.5 : 1;
    o.position.set(F.x[i], F.y[i] - (1 - sk) * .5, F.z[i]); o.rotation.set(F.r[i], F.r[i] * .7, F.r[i] * .3); o.scale.set(F.s[i] * sk, F.s[i] * .6 * sk, F.s[i] * .8 * sk); o.updateMatrix(); R.frags.setMatrixAt(i, o.matrix);
  }
  if (any) R.frags.instanceMatrix.needsUpdate = true;
}
// после удара: обрушение без опоры, складывание этажей, заваливание набок
function intactAt(b, f, c) { const id = b.cells[f * b.cw * b.cd + c]; return id >= 0 && R.ck.st[id] === 0 ? id : -1; }
function structure(b) {
  if (b.group || !b.any) return;
  const CK = R.ck, L = b.cw * b.cd, NF = b.nf + 1;
  let cut = -1;
  for (let f = 0; f < b.nf; f++) {
    let full = 0, cnt = 0; for (let c = 0; c < L; c++) { const id = b.cells[f * L + c]; if (id >= 0) { full++; if (CK.st[id] === 0) cnt++; } }
    if (!full) continue;
    if (cnt < full * .45) { let above = false; for (let ff = f + 1; ff < NF && !above; ff++) for (let c = 0; c < L; c++) if (intactAt(b, ff, c) >= 0) { above = true; break; } if (above) { cut = f; break; } }
  }
  if (cut >= 0 && (b.nf - cut) >= 3) {
    // центр уцелевших опор на этаже разреза → башня валится в другую сторону
    let sx = 0, sz = 0, n = 0; for (let c = 0; c < L; c++) { const id = intactAt(b, cut, c); if (id >= 0) { sx += CK.px[id]; sz += CK.pz[id]; n++; } }
    const ids = []; for (let f = cut + 1; f < NF; f++) for (let c = 0; c < L; c++) { const id = intactAt(b, f, c); if (id >= 0) { ids.push(id); CK.st[id] = 3; } }
    for (let c = 0; c < L; c++) { const id = intactAt(b, cut, c); if (id >= 0) toDebris(id, rnd(-6, 6), rnd(-2, 2), rnd(-6, 6), 0, rnd(0, .2)); }
    const g = { b, ids, t: 0, ang: 0, angV: 0, dy: 0, vy: 0, base: (cut + 1) * FH, maxA: rnd(.75, 1.15), p0: ids.map(id => [CK.px[id], CK.py[id], CK.pz[id]]) };
    if (n === 0 || Math.random() < .42) g.type = 'drop';
    else {
      g.type = 'tilt'; let dx = b.x - sx / n, dz = b.z - sz / n, l = Math.hypot(dx, dz); if (l < .3) { const a = Math.random() * TAU; dx = Math.cos(a); dz = Math.sin(a); l = 1; }
      dx /= l; dz /= l; const ext = Math.abs(dx) * b.w / 2 + Math.abs(dz) * b.d / 2;
      g.pivot = new T.Vector3(b.x + dx * ext * .35, g.base, b.z + dz * ext * .35); g.axis = new T.Vector3(0, 1, 0).cross(new T.Vector3(dx, 0, dz)).normalize();
    }
    R.groups.push(g); b.group = g; b.dirty = true;
    if (b.nf - cut > 8) { G.collapses++; pop(b.nf > 18 ? tr('Небоскрёб сложился!') : tr('Дом рухнул!'), '#ffb347'); }
    return;
  }
  // опора снизу: кирпичик держится, если под ним (или рядом под ним) есть опора
  let prev = new Uint8Array(L), cur = new Uint8Array(L);
  for (let f = 0; f < NF; f++) {
    for (let c = 0; c < L; c++) {
      const id = intactAt(b, f, c); cur[c] = 0; if (id < 0) continue;
      if (f === 0) { cur[c] = 1; continue; }
      const ix = c % b.cw, iz = (c / b.cw) | 0;
      if (prev[c] || (ix > 0 && prev[c - 1]) || (ix < b.cw - 1 && prev[c + 1]) || (iz > 0 && prev[c - b.cw]) || (iz < b.cd - 1 && prev[c + b.cw])) cur[c] = 1;
      else toDebris(id, rnd(-1.5, 1.5), rnd(-1, 0), rnd(-1.5, 1.5), 1, f * .025 + rnd(0, .25));
    }
    const t = prev; prev = cur; cur = t;
  }
  b.dirty = true;
}
const QT = { q: null, e: null, v: null };
function stepGroups(dt) {
  if (!QT.q) { QT.q = new T.Quaternion(); QT.e = new T.Euler(); QT.v = new T.Vector3(); }
  const CK = R.ck;
  for (let gi = R.groups.length - 1; gi >= 0; gi--) {
    const g = R.groups[gi], b = g.b; g.t += dt; let done = false;
    if (g.type === 'tilt') {
      g.angV += (1.1 + g.ang * 5.5) * dt; g.ang += g.angV * dt; g.dy = -g.ang * 2.2;
      QT.q.setFromAxisAngle(g.axis, g.ang); QT.e.setFromQuaternion(QT.q);
      g.ids.forEach((id, k) => { const p = g.p0[k]; QT.v.set(p[0] - g.pivot.x, p[1] - g.pivot.y, p[2] - g.pivot.z).applyQuaternion(QT.q); CK.x[id] = g.pivot.x + QT.v.x; CK.y[id] = g.pivot.y + QT.v.y + g.dy; CK.z[id] = g.pivot.z + QT.v.z; CK.rx[id] = QT.e.x; CK.ry[id] = QT.e.y; CK.rz[id] = QT.e.z; setM(id); });
      if (Math.random() < .6) R.dust.spawn(PT.dust, g.pivot.x + rnd(-b.w, b.w) * .4, g.base + rnd(-2, 1), g.pivot.z + rnd(-b.d, b.d) * .4, rnd(-4, 4), rnd(0, 2), rnd(-4, 4), rnd(4, 7), 6, rnd(16, 26), .64, .6, .54, .55, 1, .5);
      if (g.ang > g.maxA || g.t > 6) done = true;
    } else {
      g.vy -= 20 * dt; g.dy += g.vy * dt; const bot = g.base + g.dy;
      const k = Math.floor((bot - .01) / FH);
      if (k >= 0 && k < b.nf && bot < (k + 1) * FH) {
        let any = 0; const L = b.cw * b.cd;
        for (let c = 0; c < L; c++) { const id = intactAt(b, k, c); if (id >= 0) { const dx = CK.px[id] - b.x, dz = CK.pz[id] - b.z, l = Math.hypot(dx, dz) || 1; toDebris(id, dx / l * rnd(5, 12), rnd(-2, 3), dz / l * rnd(5, 12), 0, 0); any++; } }
        if (any) { g.vy *= .6; for (let i = 0; i < 6; i++) { const a = Math.random() * TAU; R.dust.spawn(PT.dust, b.x + Math.cos(a) * b.w * .55, bot, b.z + Math.sin(a) * b.d * .55, Math.cos(a) * rnd(6, 14), rnd(-1, 2), Math.sin(a) * rnd(6, 14), rnd(5, 9), 8, rnd(22, 36), .66, .62, .56, .6, 1.1, .2); } }
      }
      g.ids.forEach((id, k2) => { CK.y[id] = g.p0[k2][1] + g.dy; setM(id); });
      if (bot <= heightAt(b.x, b.z) + .3 || g.t > 9) done = true;
    }
    if (done) {
      R.groups.splice(gi, 1); b.group = null;
      g.ids.forEach(id => {
        let vx, vy, vz;
        if (g.type === 'tilt') { QT.v.set(CK.x[id] - g.pivot.x, CK.y[id] - g.pivot.y, CK.z[id] - g.pivot.z); const w = g.axis.clone().multiplyScalar(g.angV).cross(QT.v); vx = w.x + rnd(-2, 2); vy = w.y; vz = w.z + rnd(-2, 2); }
        else { const dx = CK.x[id] - b.x, dz = CK.z[id] - b.z, l = Math.hypot(dx, dz) || 1; vx = dx / l * rnd(2, 9); vy = g.vy * .5; vz = dz / l * rnd(2, 9); }
        CK.st[id] = 0; toDebris(id, vx, vy, vz, 1, 0); CK.rx[id] = CK.rx[id] || 0;
      });
      const gx = g.type === 'tilt' ? g.pivot.x + g.axis.z * -30 : b.x, gz = g.type === 'tilt' ? g.pivot.z + g.axis.x * 30 : b.z;
      dustWall(g.type === 'tilt' ? (b.x + gx) / 2 : b.x, g.type === 'tilt' ? (b.z + gz) / 2 : b.z, Math.max(b.w, b.d) * .8, 26);
    }
  }
}
function dustWall(x, z, r, n) { // клубы пыли, катящиеся по улицам
  for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = rnd(8, 22); R.dust.spawn(PT.dust, x + Math.cos(a) * r * .5, rnd(1, 6), z + Math.sin(a) * r * .5, Math.cos(a) * s, rnd(1, 4), Math.sin(a) * s, rnd(7, 13), 10, rnd(28, 48), .68, .64, .58, .62, .8, .35); }
}

/* ---------- взрыв ---------- */
function flashAt(x, y, z, I) {
  let best = R.flashes[0]; for (const l of R.flashes) if (l.intensity < best.intensity) best = l;
  best.position.set(x, y + 4, z); best.intensity = Math.max(best.intensity, I); best.userData.d = I;
}
function boom(x, y, z, r, o) {
  o = o || {}; const CK = R.ck, pw = o.power || 1, lo = E.lo, fx = lo ? .5 : 1;
  flashAt(x, y, z, 420 * r * pw); G.flash = Math.max(G.flash, Math.min(.6, r / 40));
  // огненный шар, дым, искры
  const nf = (14 + r * 2.4) * fx | 0;
  for (let i = 0; i < nf; i++) { const a = Math.random() * TAU, e = Math.random() * 1.2 - .2, s = rnd(.2, 1) * r * 1.6; R.fire.spawn(PT.fire, x, y + 1, z, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s + r * .4, Math.sin(a) * Math.cos(e) * s, rnd(.8, 1.7) * (r > 20 ? 1.8 : 1), r * .7, r * rnd(1.5, 2.5), 1, 1, 1, 1, 2.2, 3); }
  R.fire.spawn(PT.flash, x, y + 2, z, 0, 0, 0, .4, r * 4, r * 7, 1, .9, .7, 1, 0, 0);
  for (let i = 0; i < (8 + r * 1.5) * fx; i++) { const a = Math.random() * TAU; R.dust.spawn(PT.smoke, x + rnd(-r, r) * .3, y + rnd(0, r * .4), z + rnd(-r, r) * .3, Math.cos(a) * rnd(1, r * .5), rnd(2, r * .6), Math.sin(a) * rnd(1, r * .5), rnd(6, 12), r * .8, r * rnd(2.4, 4), .16, .14, .13, .85, .9, 2.4); }
  for (let i = 0; i < (16 + r * 2) * fx; i++) { const a = Math.random() * TAU, e = rnd(.1, 1.3), s = rnd(10, 30) * (r > 10 ? 1.4 : 1); R.fire.spawn(PT.spark, x, y + 1, z, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s, Math.sin(a) * Math.cos(e) * s, rnd(.6, 1.6), .7, .3, 1, .8, .4, 1, .6, -22); }
  if (r >= 7) shock(x, Math.max(heightAt(x, z), y < 3 ? 0 : y) + .4, z, r);
  if (y < 4) { crater(x, z, r * (o.crater || 1)); if (r >= 10) dustWall(x, z, r * .6, (r * 1.2 * fx) | 0); }
  // дома
  const R2 = r * 1.8;
  for (const b of R.city.bld) {
    if (!b.total || b.alive <= 0) continue;
    const dx = Math.max(Math.abs(x - b.x) - b.w / 2, 0), dz = Math.max(Math.abs(z - b.z) - b.d / 2, 0); if (Math.hypot(dx, dz) > R2) continue;
    let hit = false;
    for (let k = 0; k < b.cells.length; k++) {
      const id = b.cells[k]; if (id < 0 || CK.st[id] !== 0) continue;
      const ex = CK.px[id] - x, ey = CK.py[id] - y, ez = CK.pz[id] - z, d = Math.hypot(ex, ey * (r > 30 ? .3 : .85), ez), rr = r * (.8 + .4 * ((id * 0.618) % 1));
      if (d < rr) { const l = d || 1, k2 = 1 - d / rr, sp = (k2 * 22 * pw + 4); toDebris(id, ex / l * sp + rnd(-3, 3), Math.max(ey / l, .2) * sp * .6 + rnd(3, 10) * k2, ez / l * sp + rnd(-3, 3), 0, d / 140); hit = true; }
      else if (d < R2) { const bn = CK.info[id * 4 + 2], add = (1 - (d - rr) / (R2 - rr)) * .9; if (add > .05) { CK.info[id * 4 + 2] = Math.min(1, bn + add); hit = true; if (o.fire !== false && bn < .5 && CK.info[id * 4 + 2] > .55 && Math.random() < .12) emitter('ck', id); } }
    }
    if (hit) R.pendS.add(b);
  }
  R.ck.im.geometry.attributes.aInfo.needsUpdate = true;
  // деревья и машины
  const city = R.city;
  if (R.crowns) city.trees.forEach((t, i) => { if (t.alive && Math.hypot(t.x - x, t.z - z) < r * 1.3) { t.alive = false; killTree(i); if (Math.random() < .5) emitter('pt', 0, t.x, 4, t.z); } });
  R.carL.forEach(c => { const d = Math.hypot(c.x - x, c.z - z); if (d < r * 1.6 && !c.dead) { const l = d || 1, s = (1 - d / (r * 1.6)) * 26 * pw + 6; c.dead = 1; c.vx = (c.x - x) / l * s; c.vz = (c.z - z) / l * s; c.vy = rnd(8, 16); c.wx = rnd(-6, 6); c.wz = rnd(-6, 6); if (Math.random() < .6) emitter('car', R.carL.indexOf(c)); } });
  if (o.fire !== false && y < 4 && Math.random() < .5) emitter('pt', 0, x + rnd(-2, 2), .5, z + rnd(-2, 2));
}
function killTree(i) { const o = DM.o || (DM.o = new T.Object3D()); o.position.set(0, -50, 0); o.scale.set(0, 0, 0); o.rotation.set(0, 0, 0); o.updateMatrix(); R.crowns.setMatrixAt(i, o.matrix); R.crowns.instanceMatrix.needsUpdate = true; }
function shock(x, y, z, r) {
  let s = R.shocks.find(q => !q.visible) || R.shocks[0]; s.visible = true; s.position.set(x, y, z); s.userData = { t: 0, r }; s.scale.setScalar(.1); s.material.opacity = .9;
}
function crater(x, z, r) {
  const c = R.craters[R.craterI = (R.craterI + 1) % R.craters.length]; c.visible = true; c.position.set(x, .05 + R.craterI * .002, z); c.scale.setScalar(r * 1.5); c.rotation.z = Math.random() * TAU; c.material.opacity = .95;
}
/* ---------- пожары: горящие окна, машины, воронки ---------- */
function emitter(kind, id, x, y, z) {
  const cap = E.lo ? 16 : 40; if (R.emit.length >= cap) R.emit.shift();
  R.emit.push({ kind, id, x: x || 0, y: y || 0, z: z || 0, t: 0, life: rnd(18, 40), acc: 0, s: kind === 'ck' ? rnd(2.5, 4.5) : kind === 'car' ? 2.2 : rnd(2, 3.5) });
}
function stepEmit(dt) {
  const CK = R.ck;
  for (let i = R.emit.length - 1; i >= 0; i--) {
    const e = R.emit[i]; e.t += dt; if (e.t > e.life) { R.emit.splice(i, 1); continue; }
    let x = e.x, y = e.y, z = e.z;
    if (e.kind === 'ck') { if (CK.st[e.id] === 4) { R.emit.splice(i, 1); continue; } x = CK.x[e.id]; y = CK.y[e.id] + CK.sy[e.id] * .3; z = CK.z[e.id]; const fz = CK.pz[e.id] + CK.sz[e.id] * .5; if (CK.st[e.id] === 0) z = fz + .3; }
    else if (e.kind === 'car') { const c = R.carL[e.id]; if (!c) { R.emit.splice(i, 1); continue; } x = c.x; y = c.y + .8; z = c.z; }
    const k = e.t < 2 ? e.t / 2 : e.t > e.life - 4 ? (e.life - e.t) / 4 : 1, s = e.s * k;
    e.acc += dt * (E.lo ? 9 : 18) * k;
    while (e.acc >= 1) { e.acc--; R.fire.spawn(PT.fire, x + rnd(-1, 1) * s * .4, y, z + rnd(-1, 1) * s * .4, rnd(-.6, .6), rnd(2, 5), rnd(-.6, .6), rnd(.6, 1.1), s * .9, s * .3, 1, 1, 1, .9, 1, 3); if (Math.random() < .35) R.dust.spawn(PT.smoke, x, y + s * .6, z, rnd(-.5, .5), rnd(3, 5), rnd(-.5, .5), rnd(5, 9), s, s * rnd(3, 5), .1, .09, .085, .7, .5, 1.4); }
  }
}
/* ---------- машины, деревья, огни ---------- */
function stepCars(dt) {
  const o = DM.o || (DM.o = new T.Object3D()), A = AU(), city = R.city;
  R.carL.forEach((c, i) => {
    if (!c.dead) {
      // паника: если рядом рушится — разгоняемся
      c.p += c.v * c.dir * dt * (1 + G.panic * 1.6);
      if (c.ax === 'x') { if (c.p < -312) c.p = -4; if (c.p > -4) c.p = -312; c.x = c.line + c.dir * 2.4; c.z = c.p; c.ry = c.dir > 0 ? -Math.PI / 2 : Math.PI / 2; }
      else { if (c.p < -198) c.p = 198; if (c.p > 198) c.p = -198; c.x = c.p; c.z = c.line - c.dir * 2.4; c.ry = c.dir > 0 ? 0 : Math.PI; }
      c.y = .75 + heightAt(c.x, c.z) * .8; c.rx = c.rz = 0;
      if (heightAt(c.x, c.z) > 1.2) { c.dead = 2; c.vx = c.vy = c.vz = 0; c.wx = c.wz = 0; }
    } else if (c.dead === 1) {
      c.vy -= 24 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.rx += c.wx * dt; c.rz += c.wz * dt;
      const g = heightAt(c.x, c.z) + .75; if (c.y < g) { c.y = g; if (c.vy < -6) { c.vy *= -.3; c.vx *= .5; c.vz *= .5; c.wx *= .5; c.wz *= .5; } else { c.dead = 2; c.rx = Math.round(c.rx / Math.PI) * Math.PI; c.rz = Math.round(c.rz / Math.PI) * Math.PI; } }
    }
    o.position.set(c.x, c.y, c.z); o.rotation.set(c.rx, c.ry, c.rz); o.scale.set(1, 1, 1); o.updateMatrix(); R.cars.setMatrixAt(i, o.matrix);
  });
  R.cars.instanceMatrix.needsUpdate = true;
}
function buildLights() {
  const n = 2400; R.lt = Parts(n, true, TX.glow); R.scene.add(R.lt.pts);
}
function stepLights() { // фонари, фары, стоп-сигналы, огни на крышах — пишем прямо в атрибуты
  const P = R.lt, A = AU(), nt = R.night, on = clamp((nt - .25) / .5, 0, 1); let i = 0;
  const put = (x, y, z, s, r, g, b, a) => { if (i >= P.n) return; const o3 = i * 3, o4 = i * 4; P.pos[o3] = x; P.pos[o3 + 1] = y; P.pos[o3 + 2] = z; P.col[o4] = r; P.col[o4 + 1] = g; P.col[o4 + 2] = b; P.col[o4 + 3] = a; P.siz[i] = s; P.rot[i] = 0; i++; };
  if (on > 0) { const pu = 1 + A.beatEnv * .25; for (const p of R.lampPts) if (heightAt(p[0], p[2]) < 2) put(p[0], p[1], p[2], 2.2 * pu, 1, .78, .45, .8 * on); }
  const cl = .35 + on * .65;
  for (const c of R.carL) {
    if (c.dead) continue; const fx = Math.cos(c.ry), fz = -Math.sin(c.ry), sx = -fz, sz = fx; // вперёд по оси X машины
    for (const sd of [-.6, .6]) { put(c.x + fx * 2.15 + sx * sd, c.y, c.z + fz * 2.15 + sz * sd, 1.6, 1, .97, .85, cl); put(c.x - fx * 2.15 + sx * sd, c.y, c.z - fz * 2.15 + sz * sd, 1.2, 1, .12, .1, cl * .9); }
  }
  // красные огни на верхушках небоскрёбов мигают в долю
  const bl = E.RB ? (E.RB.n % 2 === 0 ? 1 : .25) * (1 - (E.RB.ph || 0) * .6) : .5 + .5 * Math.sin(G.t * 3);
  for (const b of R.city.bld) if (b.nf > 15 && b.any && b.top > 30 && !b.group) put(b.x, b.top + .8, b.z, 3, 1, .1, .08, bl);
  for (const k of ['position', 'aCol', 'aSize', 'aRot']) P.g.attributes[k].needsUpdate = true;
  P.g.setDrawRange(0, i);
}
/* ---------- оружие ---------- */
const WPN = [
  { k: 'rocket', n: 'Ракета', cd: .32, ic: '🚀' },
  { k: 'meteor', n: 'Метеорит', cd: 1.1, ic: '☄️' },
  { k: 'shower', n: 'Метеоритный дождь', cd: 3.2, ic: '🌠' },
  { k: 'beam', n: 'Орбитальный луч', cd: 4.5, ic: '⚡' },
  { k: 'aster', n: 'Астероид', cd: 0, ic: '🌑' }
];
function rockMesh(r, hot) {
  const g = new T.IcosahedronGeometry(r, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = rnd(.8, 1.15); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } g.computeVertexNormals();
  return new T.Mesh(g, new T.MeshStandardMaterial({ color: '#3a302a', roughness: 1, emissive: hot ? '#ff5a1a' : '#000000', emissiveIntensity: hot ? .9 : 0, flatShading: true }));
}
function fire(w, tx, ty, tz, mult) {
  const S = R.scene, P = R.proj, tgt = new T.Vector3(tx, ty, tz);
  if (w === 'rocket') {
    const m = new T.Group(); const body = new T.Mesh(new T.CylinderGeometry(.18, .18, 1.6, 8), M('#e8e8e8', { metalness: .4, roughness: .4 })); body.rotation.x = Math.PI / 2; m.add(body);
    const nose = new T.Mesh(new T.ConeGeometry(.18, .5, 8), M('#d33a2c')); nose.rotation.x = -Math.PI / 2; nose.position.z = -1.05; m.add(nose);
    const p = new T.Vector3(CAM.x + rnd(-.8, .8), CAM.y - 2.2, CAM.z - 4); m.position.copy(p); S.add(m);
    const v = tgt.clone().sub(p).normalize().add(new T.Vector3(rnd(-.15, .15), .22, 0)).normalize().multiplyScalar(95);
    P.push({ k: w, m, p, v, tgt, t: 0, mult, r: 8.5 });
  } else if (w === 'meteor' || w === 'shower') {
    const n = w === 'meteor' ? 1 : (E.lo ? 9 : 14);
    for (let i = 0; i < n; i++) {
      const t2 = w === 'meteor' ? tgt.clone() : tgt.clone().add(new T.Vector3(rnd(-34, 34), 0, rnd(-30, 30)));
      if (w === 'shower') { const hb = aimHit(t2.x, t2.z); t2.y = hb; }
      const p = t2.clone().add(new T.Vector3(rnd(-140, 140), w === 'meteor' ? 380 : rnd(260, 340), rnd(-520, -380))), r = w === 'meteor' ? 18 : rnd(5.5, 7.5);
      const m = rockMesh(w === 'meteor' ? 2.6 : 1.1, true); m.position.copy(p); S.add(m);
      const gl = new T.Sprite(new T.SpriteMaterial({ map: TX.glow, color: '#ffb26b', blending: T.AdditiveBlending, depthWrite: false, fog: false })); gl.scale.setScalar(w === 'meteor' ? 26 : 12); m.add(gl);
      P.push({ k: 'meteor', m, p, v: t2.clone().sub(p).normalize().multiplyScalar(w === 'meteor' ? 230 : 200), tgt: t2, t: 0, mult, r, dl: w === 'meteor' ? 0 : i * rnd(.12, .22), big: w === 'meteor' });
      if (w === 'shower') m.visible = false;
    }
  } else if (w === 'beam') {
    const grp = new T.Group(); grp.position.set(tx, 0, tz); S.add(grp);
    const mk = (r, col, op) => { const c = new T.Mesh(new T.CylinderGeometry(r, r, 900, 16, 1, true), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: T.AdditiveBlending, depthWrite: false, fog: false, side: T.DoubleSide })); c.position.y = 450; grp.add(c); return c; };
    const core = mk(.9, '#ffffff', .95), mid = mk(2.4, '#7fe9ff', .45), out = mk(5.5, '#3a8bff', .18);
    const ring = new T.Mesh(new T.RingGeometry(1, 1.6, 40), new T.MeshBasicMaterial({ color: '#9ff3ff', transparent: true, opacity: .8, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = .3; grp.add(ring);
    const bl = new T.PointLight('#8fe8ff', 0, 120, 1.4); bl.position.y = 8; grp.add(bl);
    R.beams.push({ grp, core, mid, out, ring, bl, t: 0, dur: 3.2 * (mult > 1 ? 1.3 : 1), x: tx, z: tz, tick: 0, mult, dir: Math.random() * TAU });
  } else if (w === 'aster') {
    const p = tgt.clone().add(new T.Vector3(rnd(-200, 200), 820, -1300)), m = rockMesh(22, false); m.position.copy(p); S.add(m);
    const gl = new T.Sprite(new T.SpriteMaterial({ map: TX.glow, color: '#ff8a4a', blending: T.AdditiveBlending, depthWrite: false, fog: false, opacity: .9 })); gl.scale.setScalar(130); m.add(gl);
    P.push({ k: 'aster', m, gl, p, v: tgt.clone().sub(p).divideScalar(4.2), tgt, t: 0, mult, r: 58 });
    G.msg = tr('АСТЕРОИД!'); G.msgT = 3; G.sub = tr('Смотри в небо'); G.charge = 0;
  }
}
function aimHit(x, z) { let y = heightAt(x, z); for (const b of R.city.bld) if (b.any && !b.group && x > b.box.min.x && x < b.box.max.x && z > b.box.min.z && z < b.box.max.z) y = Math.max(y, b.box.max.y); return y; }
function stepProj(dt) {
  const S = R.scene, lo = E.lo;
  for (let i = R.proj.length - 1; i >= 0; i--) {
    const q = R.proj[i];
    if (q.dl > 0) { q.dl -= dt; continue; } q.m.visible = true; q.t += dt;
    if (q.k === 'rocket') { const want = q.tgt.clone().sub(q.p).normalize().multiplyScalar(95 + q.t * 40); q.v.lerp(want, Math.min(1, dt * 3.2)); }
    if (q.k === 'aster') q.v.multiplyScalar(1 + dt * .25);
    const step = q.v.clone().multiplyScalar(dt), np = q.p.clone().add(step);
    q.m.position.copy(np); if (q.k === 'rocket') q.m.lookAt(np.clone().sub(q.v)); else q.m.rotation.x += dt * 2;
    // след
    const n = q.k === 'aster' ? (lo ? 4 : 9) : q.k === 'meteor' ? (q.big ? 5 : 2) : 2;
    for (let k = 0; k < n; k++) {
      const f = Math.random(), x = lerp(q.p.x, np.x, f), y = lerp(q.p.y, np.y, f), z = lerp(q.p.z, np.z, f);
      if (q.k === 'rocket') { R.fire.spawn(PT.fire, x, y, z, rnd(-1, 1), rnd(-1, 1), rnd(-1, 1), .25, .9, .3, 1, 1, 1, 1, 0, 0); R.dust.spawn(PT.dust, x, y, z, rnd(-.6, .6), rnd(0, 1), rnd(-.6, .6), rnd(1.8, 3), .8, rnd(3, 5), .85, .85, .85, .55, .6, .6); }
      else { const sz = q.k === 'aster' ? 30 : q.big ? 8 : 3.5; R.fire.spawn(PT.fire, x + rnd(-1, 1) * sz * .2, y, z, rnd(-2, 2), rnd(-2, 2), rnd(-2, 2), rnd(.4, .9), sz, sz * .3, 1, 1, 1, 1, 1, 0); R.dust.spawn(PT.smoke, x, y, z, 0, 0, 0, rnd(2.5, 5), sz * .6, sz * 2.2, .25, .22, .2, .6, .3, 0); }
    }
    q.p.copy(np);
    // попадание
    let hit = q.p.y <= aimHit(q.p.x, q.p.z) + .5 || q.t > 9;
    if (q.k === 'rocket' && q.p.distanceTo(q.tgt) < 3) hit = true;
    if (hit) {
      S.remove(q.m); q.m.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== M('#e8e8e8', { metalness: .4, roughness: .4 }) && o.material !== M('#d33a2c')) o.material.dispose(); });
      R.proj.splice(i, 1);
      const r = q.r * q.mult;
      if (q.k === 'aster') { boom(q.p.x, Math.max(0, q.p.y), q.p.z, r, { power: 2.2, crater: .7 }); G.flash = 1; G.skyFlash = 1; dustWall(q.p.x, q.p.z, r * .9, lo ? 40 : 90); for (const b of R.city.bld) if (Math.hypot(b.x - q.p.x, b.z - q.p.z) < r * 2.4) { R.pendS.add(b); for (const id of b.cells) if (id >= 0 && R.ck.st[id] === 0) R.ck.info[id * 4 + 2] = Math.min(1, R.ck.info[id * 4 + 2] + .5); } pop(tr('Прямое попадание!'), '#ff6b3a'); }
      else {
        const y = Math.max(0, q.p.y); boom(q.p.x, y, q.p.z, r, { power: q.k === 'meteor' ? (q.big ? 1.5 : 1) : 1 });
        if (q.k === 'meteor' && y > 6) { const px = q.p.x, pz = q.p.z, r2 = r * .75; setTimeout(() => { if (R && R.city) boom(px, y * .35, pz, r2, { power: 1.2 }); }, q.big ? 160 : 110); } // пробивает дом насквозь
      }
    }
  }
  // орбитальный луч
  for (let i = R.beams.length - 1; i >= 0; i--) {
    const B = R.beams[i]; B.t += dt; const k = B.t < .5 ? B.t / .5 : B.t > B.dur - .4 ? Math.max(0, (B.dur - B.t) / .4) : 1, A = AU();
    if (G.play && G.beamOwn === B) { const t = G.aimW; if (t) { B.x += (t.x - B.x) * Math.min(1, dt * 4); B.z += (t.z - B.z) * Math.min(1, dt * 4); } }
    else { B.x += Math.cos(B.dir) * dt * 9; B.z += Math.sin(B.dir) * dt * 9; }
    B.grp.position.set(B.x, 0, B.z);
    const w = k * (1 + A.beatEnv * .35 + Math.sin(B.t * 40) * .06);
    B.core.scale.set(w, 1, w); B.mid.scale.set(w, 1, w); B.out.scale.set(w * (1 + A.bass * .4), 1, w * (1 + A.bass * .4)); B.core.material.opacity = .95 * k; B.mid.material.opacity = .45 * k; B.out.material.opacity = .18 * k;
    B.ring.scale.setScalar(2 + Math.sin(B.t * 12) * .6 + k * 3); B.ring.material.opacity = .8 * k; B.bl.intensity = 1600 * k;
    U.uMelt.value.set(B.x, 0, B.z, 4 * k);
    if (B.t > .45 && (B.tick -= dt) <= 0) { B.tick = .09; beamCut(B.x, B.z, 4.2 * (B.mult > 1 ? 1.4 : 1)); }
    for (let n = 0; n < (lo ? 2 : 5); n++) { const a = Math.random() * TAU, y = aimHit(B.x, B.z); R.fire.spawn(PT.spark, B.x, y + .5, B.z, Math.cos(a) * rnd(6, 16), rnd(6, 18), Math.sin(a) * rnd(6, 16), rnd(.5, 1.1), .8, .3, .7, .95, 1, 1, .5, -20); }
    if (B.t >= B.dur) { R.scene.remove(B.grp); B.grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); R.beams.splice(i, 1); U.uMelt.value.w = 0; if (G.beamOwn === B) G.beamOwn = null; }
  }
}
function beamCut(x, z, r) { // луч прожигает дом сверху донизу: куски плавятся и падают
  const CK = R.ck;
  for (const b of R.city.bld) {
    if (!b.any) continue; const dx = Math.max(Math.abs(x - b.x) - b.w / 2, 0), dz = Math.max(Math.abs(z - b.z) - b.d / 2, 0); if (Math.hypot(dx, dz) > r) continue;
    for (const id of b.cells) { if (id < 0 || CK.st[id] !== 0) continue; const d = Math.hypot(CK.px[id] - x, CK.pz[id] - z); if (d < r) { CK.info[id * 4 + 2] = 1; const l = d || 1; toDebris(id, (CK.px[id] - x) / l * rnd(2, 6), rnd(0, 3), (CK.pz[id] - z) / l * rnd(2, 6), 0, rnd(0, .3)); if (Math.random() < .06) emitter('ck', id); } else if (d < r * 2) CK.info[id * 4 + 2] = Math.min(1, CK.info[id * 4 + 2] + .08); }
    R.pendS.add(b);
  }
  CK.im.geometry.attributes.aInfo.needsUpdate = true;
  R.carL.forEach((c, i) => { if (!c.dead && Math.hypot(c.x - x, c.z - z) < r * 1.5) { c.dead = 1; c.vy = 10; c.vx = rnd(-6, 6); c.vz = rnd(-6, 6); c.wx = rnd(-4, 4); c.wz = rnd(-4, 4); emitter('car', i); } });
  R.dust.spawn(PT.smoke, x + rnd(-2, 2), aimHit(x, z) + 1, z + rnd(-2, 2), rnd(-1, 1), rnd(4, 8), rnd(-1, 1), rnd(4, 7), 4, 16, .12, .11, .1, .75, .6, 2);
}

/* ---------- состояние игры ---------- */
const G = { play: false, wantPlay: false, t: 0, w: 0, cd: 0, dmg: 0, chain: 0, chainT: 0, charge: .3, collapses: 0, panic: 0, flash: 0, skyFlash: 0, pops: [], msg: '', sub: '', msgT: 0,
  logo: 4, aim: { x: 0, y: .1 }, aimW: null, beamOwn: null, yaw: 0, pitch: 0, ai: { cd: 1.5, lastN: -1, tgt: null, sweep: 0 }, rb: null, todI: 0, cityT: 0, endT: 0, lastBeat: 0, kbAim: false };
let R = null, frameN = 0;
function pop(txt, col) { G.pops.unshift({ txt, col: col || '#fff', t: 0 }); if (G.pops.length > 4) G.pops.length = 4; }
function build() {
  const lo = E.lo; makeTextures();
  const rd = new T.WebGLRenderer({ antialias: !lo, alpha: false, powerPreference: 'high-performance' });
  rd.outputColorSpace = T.SRGBColorSpace; rd.toneMapping = T.ACESFilmicToneMapping; rd.toneMappingExposure = 1; rd.setPixelRatio(1);
  rd.shadowMap.enabled = !lo; rd.shadowMap.type = T.PCFShadowMap;
  R = { rd, scene: new T.Scene(), cam: new T.PerspectiveCamera(47, 16 / 9, .05, 2200), emit: [], groups: [], proj: [], beams: [], signs: [], pendS: new Set(), destroyed: 0, frame: 0, night: 0, amb: new T.Color(1, 1, 1), growT: -1, craterI: 0 };
  R.scene.fog = new T.Fog('#b7cde0', 160, 1100);
  U.uMelt.value = new T.Vector4(0, 0, 0, 0);
  R.cmat = cityMat(lo);
  try { R.pmrem = lo ? null : new T.PMREMGenerator(rd); } catch (e) { R.pmrem = null; }
  R.dust = Parts(lo ? 1400 : 3200, false, TX.dust); R.fire = Parts(lo ? 1400 : 3200, true, TX.glow);
  R.scene.add(R.dust.pts); R.scene.add(R.fire.pts);
  try { const pr = rd.getContext().getParameter(rd.getContext().ALIASED_POINT_SIZE_RANGE); R.maxPx = Math.min(pr ? pr[1] : 256, 1024); } catch (e) { R.maxPx = 256; }
  buildStatic(); buildFrags(); buildLights();
  R.shocks = []; for (let i = 0; i < 4; i++) { const s = new T.Mesh(new T.RingGeometry(.82, 1, 64), new T.MeshBasicMaterial({ color: '#fff1d8', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); s.rotation.x = -Math.PI / 2; s.visible = false; R.scene.add(s); R.shocks.push(s); }
  R.craters = []; for (let i = 0; i < 40; i++) { const c = new T.Mesh(new T.CircleGeometry(1, 24), new T.MeshBasicMaterial({ map: TX.crater, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); c.rotation.x = -Math.PI / 2; c.visible = false; R.scene.add(c); R.craters.push(c); }
  G.todI = Math.random() < .5 ? 1 : (Math.random() * TOD.length) | 0;
  buildCity(genCity()); setTod(TOD[G.todI], TOD[G.todI], 1); envFromSky();
}
function reset(play) {
  G.play = !!play; G.w = 0; G.cd = 0; G.aim.x = 0; G.aim.y = .1; G.kbAim = false; G.logo = 4;
  if (play) { G.msg = tr('МЕТЕОГРАД'); G.sub = tr('Мышь — прицел, клик — огонь, 1–5 — оружие'); G.msgT = 3.5; G.logo = 0; }
}
function startRebuild() { if (G.rb) return; G.logo = 0; G.rb = { t: 0, ph: 'sink', next: (G.todI + 1 + ((Math.random() * (TOD.length - 1)) | 0)) % TOD.length }; G.msg = tr('Город отстраивается…'); G.sub = ''; G.msgT = 5; }
function stepRebuild(dt) {
  const rb = G.rb; rb.t += dt; const CK = R.ck;
  if (rb.ph === 'sink') {
    const k = Math.min(1, rb.t / 2.4);
    for (let i = 0; i < CK.n; i++) if (CK.st[i] === 1 || CK.st[i] === 2 || CK.st[i] === 0 || CK.st[i] === 3) { CK.y[i] -= dt * (CK.st[i] === 0 || CK.st[i] === 3 ? 0 : 6); if (CK.st[i] === 0 || CK.st[i] === 3) { CK.grow[i] = 0; } setM(i); }
    R.cim.instanceMatrix.needsUpdate = true;
    if (k >= 1) {
      rb.ph = 'grow'; rb.t = 0; rb.a = TOD[G.todI]; rb.b = TOD[rb.next]; G.todI = rb.next;
      const city = genCity(); buildCity(city); R.destroyed = 0; G.dmg = 0; G.collapses = 0; G.cityT = 0; G.endT = 0; G.panic = 0;
      const C = R.ck; let mx = 0; for (let i = 0; i < C.n; i++) { const b = C.b[i]; if (b.dl === undefined) b.dl = rnd(0, 1.4) + (b.dd || 0) * .004; C.grow[i] = b.dl + C.f[i] * .045; mx = Math.max(mx, C.grow[i]); }
      rb.mx = mx + .6; R.growT = 0;
      for (const b of city.bld) for (let i = 0; i < 3; i++) R.dust.spawn(PT.dust, b.x + rnd(-b.w, b.w) * .5, 1, b.z + rnd(-b.d, b.d) * .5, rnd(-2, 2), 1, rnd(-2, 2), rnd(2, 4), 4, 12, .8, .78, .72, .3, 1, .4);
    }
  } else {
    R.growT = rb.t; setTod(rb.a, rb.b, smooth(Math.min(1, rb.t / rb.mx)));
    for (let i = 0; i < CK.n; i++) setM(i); R.cim.instanceMatrix.needsUpdate = true;
    if (rb.t >= rb.mx) { R.growT = -1; for (let i = 0; i < CK.n; i++) setM(i); R.cim.instanceMatrix.needsUpdate = true; envFromSky(); G.rb = null; G.logo = G.play ? 0 : 3.5; G.charge = Math.max(G.charge, .3); }
  }
}
/* ---------- прицел: луч из камеры в дома и землю ---------- */
const RC = { r: null, v: null, box: null };
function aimRay(nx, ny) {
  if (!RC.r) { RC.r = new T.Raycaster(); RC.v = new T.Vector2(); RC.box = new T.Vector3(); }
  RC.v.set(nx, ny); RC.r.setFromCamera(RC.v, R.cam); const ray = RC.r.ray; let best = null, bd = 1e9;
  for (const b of R.city.bld) { if (!b.any || b.group) continue; const p = ray.intersectBox(b.box, RC.box); if (p) { const d = p.distanceTo(ray.origin); if (d < bd) { bd = d; best = p.clone(); } } }
  if (!best && ray.direction.y < -.01) { const t = -ray.origin.y / ray.direction.y; best = ray.origin.clone().add(ray.direction.clone().multiplyScalar(t)); }
  if (!best) best = ray.origin.clone().add(ray.direction.clone().multiplyScalar(400));
  best.x = clamp(best.x, -230, 230); best.z = clamp(best.z, -360, 10);
  return best;
}
function shoot(wi, p, ai) {
  const w = WPN[wi]; if (G.cd > 0 && !ai) return false;
  if (w.k === 'aster' && G.charge < 1) { if (!ai) pop(tr('Астероид ещё не готов'), '#9fb4ff'); return false; }
  const bh = beat(), mult = bh ? 1.5 : 1;
  if (bh && !ai) { G.charge = Math.min(1, G.charge + .07); pop(bh === 2 ? tr('В ДОЛЮ! ×1.5') : tr('В такт ×1.5'), '#ffd23f'); }
  fire(w.k, p.x, p.y, p.z, ai ? (AU().playing && Math.random() < .5 ? 1.5 : 1) : mult);
  if (w.k === 'beam') G.beamOwn = ai ? null : R.beams[R.beams.length - 1];
  G.cd = w.cd; return true;
}
/* ---------- демо: город сам принимает удары, в долю ---------- */
function stepAI(dt) {
  const ai = G.ai, A = AU(), RB = E.RB; ai.cd -= dt;
  let trig = false;
  if (A.playing && RB) { if (RB.n !== ai.lastN) { ai.lastN = RB.n; if (ai.cd <= 0 && (RB.n % (RB.energy > .35 ? 2 : 4) === 0)) trig = true; } }
  else if (ai.cd <= 0) trig = true;
  if (!trig || G.rb) return;
  const alive = R.city.bld.filter(b => b.any && !b.group && b.z > -300 && Math.abs(b.x) < 190);
  const ratio = R.destroyed / Math.max(1, R.ck.n);
  if (!alive.length || ratio > .72 || G.cityT > 170) { if (!G.endT) G.endT = G.cityT; if (G.cityT - G.endT > 5) startRebuild(); return; }
  alive.sort((a, b) => b.top - a.top); const b = Math.random() < .6 ? alive[(Math.random() * Math.min(8, alive.length)) | 0] : pick(alive);
  const p = new T.Vector3(b.x + rnd(-.3, .3) * b.w, rnd(.25, .8) * b.top, b.z + b.d / 2);
  const r = Math.random(); let wi = r < .5 ? 0 : r < .76 ? 1 : r < .87 ? 2 : 3;
  if (G.charge >= 1 && ratio > .35 && Math.random() < .5) wi = 4;
  if (wi === 0) { shoot(0, p, true); if (Math.random() < .5) { const p2 = p.clone(); p2.y = Math.max(1, p.y - rnd(4, 10)); setTimeout(() => { if (R && !G.play) fire('rocket', p2.x, p2.y, p2.z, 1); }, 180); } }
  else shoot(wi, wi === 3 || wi === 4 ? new T.Vector3(b.x, 0, b.z) : p, true);
  ai.cd = wi === 4 ? 8 : wi === 3 ? 4.5 : wi === 2 ? 3.5 : rnd(.5, 1.6);
  G.ai.tgt = p;
}
/* ---------- кадр ---------- */
function step(dt) {
  const A = AU(); G.t += dt; G.cityT += dt; R.frame++; U.uTime.value = G.t;
  G.cd = Math.max(0, G.cd - dt); G.flash = Math.max(0, G.flash - dt * 1.6); G.skyFlash = Math.max(0, G.skyFlash - dt * .7); G.msgT = Math.max(0, G.msgT - dt); G.logo = Math.max(0, G.logo - dt);
  G.chainT += dt; if (G.chainT > 2.5) { if (G.chain >= 60) pop(tr('Цепная реакция!') + ' ×' + G.chain, '#ff7ad9'); G.chain = 0; G.chainT = 0; }
  G.charge = Math.min(1, G.charge + dt * .008);
  for (const p of G.pops) p.t += dt; G.pops = G.pops.filter(p => p.t < 1.6);
  G.panic = Math.max(0, G.panic - dt * .1); if (R.groups.length) G.panic = 1;
  // ввод
  if (G.play && !G.rb) {
    const big = E.big;
    if (big && E.cv && performance.now() - MS.t < 3000) { const r = E.cv.getBoundingClientRect(); if (r.width > 0) { G.aim.x = clamp((MS.x - r.left) / r.width * 2 - 1, -1, 1); G.aim.y = clamp(-((MS.y - r.top) / (r.height * E.hFrac)) * 2 + 1, -1, 1); } }
    const kx = (KEY('KeyD') || KEY('ArrowRight') ? 1 : 0) - (KEY('KeyA') || KEY('ArrowLeft') ? 1 : 0), ky = (KEY('KeyW') || KEY('ArrowUp') ? 1 : 0) - (KEY('KeyS') || KEY('ArrowDown') ? 1 : 0);
    if (kx || ky) { G.aim.x = clamp(G.aim.x + kx * dt * 1.1, -1, 1); G.aim.y = clamp(G.aim.y + ky * dt * 1.1, -1, 1); MS.t = -1e9; }
    for (let i = 0; i < 5; i++) if (PRESS('Digit' + (i + 1)) || PRESS('Numpad' + (i + 1))) { G.w = i; pop(tr(WPN[i].n), '#9ff3ff'); }
    if (PRESS('KeyQ')) G.w = (G.w + 4) % 5; if (PRESS('KeyE')) G.w = (G.w + 1) % 5;
    G.aimW = aimRay(G.aim.x, G.aim.y);
    const hold = KEY('Mouse0') || KEY('KeyJ') || KEY('Space') || KEY('Enter'), press = PRESS('Mouse0') || PRESS('KeyJ') || PRESS('Space') || PRESS('Enter');
    if ((press || (hold && WPN[G.w].k === 'rocket')) && G.cd <= 0) shoot(G.w, G.aimW, false);
    if (PRESS('KeyR')) startRebuild();
    if (R.destroyed / Math.max(1, R.ck.n) > .9 && !G.endT) { G.endT = G.cityT; G.msg = tr('Город стёрт с лица земли'); G.sub = tr('R — новый город'); G.msgT = 4; }
    if (G.endT && G.cityT - G.endT > 6) startRebuild();
  } else if (!G.rb) stepAI(dt);
  if (G.rb) stepRebuild(dt);
  // физика и эффекты
  stepProj(dt); stepGroups(dt); stepDebris(dt);
  if (R.pendS.size) { for (const b of R.pendS) structure(b); R.pendS.clear(); }
  stepFrags(dt); stepEmit(dt); stepCars(dt);
  let dirty = false; for (const b of R.city.bld) if (b.dirty) { bBox(b); dirty = true; }
  if (R.ck.dyn.length || R.groups.length || dirty) R.cim.instanceMatrix.needsUpdate = true;
  if (frameN % 20 === 0) R.cim.geometry.attributes.aInfo.needsUpdate = true;
  const wind = 1.5 + Math.sin(G.t * .2) * 1.2;
  R.dust.update(dt, wind); R.fire.update(dt, wind);
  for (const s of R.shocks) if (s.visible) { const u = s.userData; u.t += dt; const k = u.t / (u.r > 30 ? 2.2 : 1.1); s.scale.setScalar(.1 + k * u.r * 3.2); s.material.opacity = Math.max(0, .9 * (1 - k)); if (k >= 1) s.visible = false; }
  for (const l of R.flashes) l.intensity *= Math.exp(-dt * 6);
  // знаки и музыка
  U.uPulse.value = A.playing ? A.beatEnv : 0; U.uHat.value = A.playing ? A.hat : 0; R.starMat.uniforms.uT.value = G.t; R.starMat.uniforms.uHat.value = A.hat || 0;
  for (const s of R.signs) { const st = R.ck.st[s.id]; if (st !== 0 && !s.dead) { s.dead = true; for (let i = 0; i < 18; i++) R.fire.spawn(PT.spark, s.m.position.x, s.m.position.y, s.m.position.z, rnd(-10, 10), rnd(0, 12), rnd(-10, 10), rnd(.5, 1.2), .7, .3, .6, .9, 1, 1, .5, -20); } s.m.visible = !s.dead; if (!s.dead) { const fl = Math.random() < .015 ? .2 : 1; s.m.material.opacity = (.7 + (A.playing ? A.beatEnv * .3 : Math.sin(G.t * 2 + s.ph) * .1)) * fl * (.45 + R.night * .55); } }
  for (const c of R.clouds) { c.position.x += c.userData.v * dt; if (c.position.x > 700) c.position.x = -700; }
  // вода
  if (frameN % 2 === 0) { const p = R.water.geometry.attributes.position, a = p.array, o = R.water0, t = G.t, kb = A.playing ? A.bass * .25 : 0; for (let i = 0; i < p.count; i++) { const x = o[i * 3], z = o[i * 3 + 2]; a[i * 3 + 1] = o[i * 3 + 1] + Math.sin(x * .08 + t * 1.3) * .18 + Math.sin(z * .5 + x * .03 - t * 1.7) * (.12 + kb); } p.needsUpdate = true; R.water.geometry.computeVertexNormals(); }
  // занавеска, цветок, колонка
  { const p = R.curt.geometry.attributes.position, a = p.array, o = R.curt0, t = G.t, amp = .025 + (A.playing ? A.bass * .06 + A.kick * .04 : 0) + G.flash * .1; for (let i = 0; i < p.count; i++) { const x = o[i * 3], y = o[i * 3 + 1], hang = (1.05 - y) / 2.1; a[i * 3 + 2] = Math.sin(x * 24) * .035 + Math.sin(t * 1.6 + y * 3 + x * 4) * amp * hang * 2 + G.flash * hang * .2; a[i * 3] = x + Math.sin(t * 1.1 + y * 2) * amp * hang; } p.needsUpdate = true; R.curt.geometry.computeVertexNormals(); }
  R.cone.scale.set(1, 1 + (A.playing ? A.kick * 3 : 0), 1); R.spkLed.material.color.setHSL(A.playing ? (G.t * .1 + (E.RB ? E.RB.n * .13 : 0)) % 1 : .52, 1, .55);
  R.plant.rotation.z = Math.sin(G.t * 1.3) * .03 + (A.playing ? A.bass * .05 : 0);
  // пыль подсвечивается вспышками и пожарами, днём светлая
  R.dust.mat.uniforms.uAmb.value.copy(R.amb); R.dust.mat.uniforms.uFlash.value = Math.min(1.4, G.flash * 1.5 + R.emit.length * .006 * R.night);
  R.sky.material.uniforms.flash.value = G.skyFlash;
  stepLights();
}
function camUpdate(dt) {
  let ty = 0, tp = 0;
  if (G.play) { ty = -G.aim.x * .2; tp = G.aim.y * .08; }
  else { const t = G.ai.tgt; ty = t ? clamp(-Math.atan2(t.x - CAM.x, CAM.z - t.z) * .35, -.12, .12) : 0; ty += Math.sin(G.t * .07) * .04; }
  G.yaw += (ty - G.yaw) * Math.min(1, dt * 1.5); G.pitch += (tp - G.pitch) * Math.min(1, dt * 1.5);
  const c = R.cam; c.position.set(CAM.x, CAM.y, CAM.z); const look = new T.Vector3(Math.sin(G.yaw) * 180, 0, -Math.cos(G.yaw) * 180); c.lookAt(CAM.x + look.x, CAM.y - 48 + G.pitch * 180, CAM.z + look.z);
}
function render(W, H, big) {
  const lo = E.lo, rw = Math.max(160, Math.round(Math.min(W, big ? (lo ? 960 : 1600) : 360))), rh = Math.max(90, Math.round(rw * H / W));
  if (R.w !== rw || R.h !== rh) { R.rd.setSize(rw, rh, false); R.w = rw; R.h = rh; }
  R.cam.aspect = rw / rh; R.cam.updateProjectionMatrix();
  const sc = rh * R.cam.projectionMatrix.elements[5] / 2; for (const P of [R.dust, R.fire, R.lt]) { P.mat.uniforms.uScale.value = sc; P.mat.uniforms.uMaxPx.value = R.maxPx; P.mat.uniforms.uFogN.value = R.scene.fog.near; P.mat.uniforms.uFogF.value = R.scene.fog.far; }
  R.rd.toneMappingExposure = 1 + G.flash * .9;
  R.rd.render(R.scene, R.cam);
  return R.rd.domElement;
}
/* ---------- интерфейс поверх картинки ---------- */
function txt(x, s, X, Y, px, col, al) { x.font = `900 ${Math.max(6, px) | 0}px system-ui, sans-serif`; x.textAlign = al || 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = Math.max(2, px / 5); x.strokeStyle = 'rgba(0,0,0,.8)'; x.strokeText(s, X, Y); x.fillStyle = col; x.fillText(s, X, Y); }
function money(v) { return v >= 1000 ? '$' + (v / 1000).toFixed(1) + ' ' + tr('млрд') : '$' + Math.round(v) + ' ' + tr('млн'); }
function hud(x, W, H, big) {
  const s = W / 320, full = big || W >= 300, ratio = R.destroyed / Math.max(1, R.ck.n);
  // разрушено и ущерб
  { const bw = 70 * s, bx = W - 8 * s - bw, by = 8 * s; x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(bx, by, bw, 5 * s); const gr = x.createLinearGradient(bx, 0, bx + bw, 0); gr.addColorStop(0, '#ffd23f'); gr.addColorStop(1, '#ff3a3a'); x.fillStyle = gr; x.fillRect(bx, by, bw * ratio, 5 * s);
    txt(x, tr('Разрушено') + ' ' + Math.round(ratio * 100) + '%', W - 8 * s, by + 13 * s, 9 * s, '#fff', 'right'); if (full) txt(x, tr('Ущерб') + ': ' + money(G.dmg), W - 8 * s, by + 25 * s, 8 * s, '#ffb08a', 'right'); }
  if (G.logo > 0) { x.globalAlpha = Math.min(1, G.logo); txt(x, tr('МЕТЕОГРАД'), 10 * s, 14 * s, 15 * s, '#ffb347', 'left'); if (full) txt(x, tr('смотри, как рушится город'), 10 * s, 28 * s, 8 * s, '#cfe8ff', 'left'); x.globalAlpha = 1; }
  if (G.play) {
    // прицел
    const cx = (G.aim.x + 1) / 2 * W, cy = (1 - G.aim.y) / 2 * H, bh = beat(), col = bh ? '#ffd23f' : '#ffffff', r = (bh ? 9 : 7) * s;
    x.strokeStyle = 'rgba(0,0,0,.6)'; x.lineWidth = 3.2 * s / 2; x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.stroke(); x.strokeStyle = col; x.lineWidth = 1.4 * s / 1.4; x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.stroke();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { x.beginPath(); x.moveTo(cx + dx * r * .5, cy + dy * r * .5); x.lineTo(cx + dx * r * 1.5, cy + dy * r * 1.5); x.stroke(); }
    if (WPN[G.w].k !== 'rocket' && G.aimW) { const r2 = (WPN[G.w].k === 'meteor' ? 18 : WPN[G.w].k === 'aster' ? 58 : WPN[G.w].k === 'shower' ? 34 : 5); txt(x, '⌀ ' + r2 * 2 + ' ' + tr('м'), cx + r * 2, cy + r * 1.8, 6.5 * s, 'rgba(255,255,255,.75)', 'left'); }
    // оружие
    const n = WPN.length, sw = 52 * s, gap = 4 * s, x0 = W / 2 - (n * sw + (n - 1) * gap) / 2, y0 = H - 24 * s;
    WPN.forEach((w, i) => {
      const bx = x0 + i * (sw + gap), cur = i === G.w, ok = w.k !== 'aster' || G.charge >= 1;
      x.fillStyle = cur ? 'rgba(255,179,71,.85)' : 'rgba(0,0,0,.55)'; x.fillRect(bx, y0, sw, 18 * s);
      if (w.k === 'aster') { x.fillStyle = ok ? 'rgba(255,90,40,.9)' : 'rgba(120,140,255,.6)'; x.fillRect(bx, y0 + 16 * s, sw * G.charge, 2 * s); }
      x.globalAlpha = ok ? 1 : .55; txt(x, (i + 1) + ' ' + w.ic, bx + 3 * s, y0 + 6 * s, 7 * s, '#fff', 'left'); txt(x, tr(w.n), bx + sw / 2, y0 + 13 * s, 5.4 * s, cur ? '#1a1206' : '#e8eef5'); x.globalAlpha = 1;
    });
  } else if (full && !G.rb && G.msgT <= 0 && G.logo <= 0) txt(x, tr('Клик — поиграть самому'), W / 2, H - 10 * s, 7 * s, 'rgba(255,255,255,.7)');
  G.pops.forEach((q, i) => { x.globalAlpha = Math.max(0, 1 - q.t / 1.6); txt(x, q.txt, W / 2, H * .6 - q.t * 14 * s - i * 13 * s, 10 * s, q.col); }); x.globalAlpha = 1;
  if (G.msgT > 0) { x.globalAlpha = Math.min(1, G.msgT * 2); txt(x, G.msg, W / 2, H * .2, 18 * s, '#ffb347'); if (G.sub) txt(x, G.sub, W / 2, H * .2 + 16 * s, 8 * s, '#cfe8ff'); x.globalAlpha = 1; }
  if (G.flash > .3) { x.fillStyle = `rgba(255,240,220,${((G.flash - .3) * .5).toFixed(3)})`; x.fillRect(0, 0, W, H); }
}
/* ---------- наружу ---------- */
let broken = false;
window.RoomCity = {
  name: 'Метеоград', icon: '☄️', help: 'Мышь или WASD — прицел, ЛКМ/Пробел — огонь, 1–5 — оружие, R — новый город',
  get play() { return G.play; },
  get ready() { return !!R; },
  _dbg() { return { G, R, WPN, TOD, fire, boom, shoot, startRebuild, aimRay, setTod, envFromSky }; },
  setPlay(on) { if (!R) { G.wantPlay = !!on; return; } if (on) reset(true); else if (G.play) reset(false); },
  draw(x, W, H, dt, big, env) {
    E = env || {}; E.big = big; E.cv = x.canvas; E.hFrac = x.canvas && x.canvas.height ? H / x.canvas.height : 1; if (broken) return false;
    if (!needThree()) { if (loadState === 'fail') { broken = true; try { window.dispatchEvent(new CustomEvent('room-game-dead', { detail: { k: 'city' } })); } catch (e2) {} return false; } x.fillStyle = '#10131c'; x.fillRect(0, 0, W, H); txt(x, tr('Загрузка…'), W / 2, H / 2, 12 * W / 320, '#ffb347'); return true; }
    try {
      if (!R) { build(); reset(!!G.wantPlay); }
      frameN++; dt = Math.min(dt || .016, .1);
      step(dt); camUpdate(dt);
      const c = (big || frameN % 2 === 0 || !R.w) ? render(W, H, big) : R.rd.domElement; x.drawImage(c, 0, 0, W, H); hud(x, W, H, big); // на маленьком мониторе рисуем 3D через кадр
    } catch (e) { console.warn('room-city', e); broken = true; try { window.dispatchEvent(new CustomEvent('room-game-dead', { detail: { k: 'city' } })); } catch (e2) {} return false; }
    if (E.GKP) E.GKP.clear();
    return true;
  }
};
})();
