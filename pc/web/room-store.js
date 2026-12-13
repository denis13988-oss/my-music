/* «Игротека» — свой магазин и библиотека игр на мониторе стола (уголок, только ПК).
   Клик по монитору открывает не список, а витрину: страницы игр со скриншотами, описанием и тегами,
   «Установить» (ненастоящая загрузка с прогрессом) → игра появляется в библиотеке → «Играть», «Удалить».
   Что установлено и сколько наиграно — в room.json, ключ desk.store (через настройки стола).
   Память: тяжёлые игры-модули (room-sea/city/cube/fant/walk и всё из EXTG) грузятся только когда нужны
   (игра или демо) и полностью выгружаются после выхода: цикл, слушатели, таймеры, WebGL-контексты, глобал.
   Новая игра из другого треда: одна строка в EXTG room-desk.js, поле store: { genre, desc, tags, shots, size, color }. */
(() => {
'use strict';
if (window.RoomStore) return;

const T = s => { try { return typeof I18N !== 'undefined' && I18N.tr ? I18N.tr(s) : s; } catch (e) { return s; } };
const F = (s, ...a) => { let r = s; try { if (typeof I18N !== 'undefined' && I18N.fmt) r = I18N.fmt(s, ...a); else r = s.replace(/\{(\d)\}/g, (_, n) => a[+n] === undefined ? '' : a[+n]); } catch (e) {} return r; };
const E = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const SX = () => { try { return window.RoomDesk && RoomDesk._sx ? RoomDesk._sx() : null; } catch (e) { return null; } };
const now = () => Date.now();

/* ================= витрина: что о каждой игре написано ================= */
// встроенные в стол игры: код уже в room-desk.js, «установка» решает только, видна ли игра в библиотеке
const INFO = {
  fps: { genre: 'Шутер от первого лица', tags: ['Экшен', 'Шутер', 'Ритм', 'Бесконечная'], size: 1.9, color: '#ff7a2f', year: 2026,
    desc: 'Бесконечная улица разрушенного города на закате. Идёшь вперёд, отстреливаешься от штурмовиков и дронов, подбираешь аптечки и броню. Каждые триста метров — босс и добивание на кнопках.\n\nВыстрел в долю трека бьёт вдвое сильнее: прицел загорается золотом, когда пора. Пять стволов — от пистолета до ракетницы.' },
  plat: { genre: 'Беги-и-стреляй', tags: ['Экшен', 'Платформер', 'Ритм', 'Бесконечная'], size: 1.1, color: '#36c2ff', year: 2026,
    desc: 'Беги вправо, прыгай и стреляй. Скорость всей игры зависит от темпа трека: под быструю музыку забег быстрее, под спокойную — медленнее.\n\nНа пути в такт расставлены ноты — собирай их в ритм ради очков.' },
  mmo: { genre: 'Ролевая игра', tags: ['RPG', 'Ритм', 'Бесконечная'], size: 1.3, color: '#9b6bff', year: 2026,
    desc: 'Целая онлайн-ролевуха без онлайна. Шесть умений: удар, вампиризм, огненный шар, молния, заморозка и ярость. Уровни, элитные монстры каждый десятый бой, новая зона каждые пять уровней.\n\nУмение в долю трека — критический удар.' },
  fight: { genre: 'Файтинг', tags: ['Экшен', 'Файтинг', 'Ритм'], size: 0.9, color: '#ff4f6d', year: 2026,
    desc: 'Поединки во дворе старого храма. Руки, ноги, блок и спецприём, раунды до победы.\n\nПопадания в долю трека больнее — дерись под музыку.' },
  slash: { genre: 'Слэшер', tags: ['Экшен', 'Слэшер', 'Ритм', 'Бесконечная'], size: 1.0, color: '#ffc23d', year: 2026,
    desc: 'Три зала, полные врагов, и босс в конце. Клинки на цепях, тяжёлые удары и добивания.\n\nПрошёл круг — всё начинается снова, но враги крепче.' },
  tds: { genre: 'Слэшер с видом сверху', tags: ['Экшен', 'Слэшер', 'Бесконечная'], size: 0.8, color: '#5be37a', year: 2026,
    desc: 'Арена и волны врагов. Круговой удар, ярость и страж каждую пятую волну.\n\nСколько волн продержишься?' },
  quest: { genre: 'Постапокалиптическая RPG', tags: ['RPG', 'Шутер', 'Пародия', 'Бесконечная'], size: 1.2, color: '#b5d630', year: 2026,
    desc: 'Пустошь после конца света и квест, который не кончается: принеси, отнеси, убей. На любой вопрос можно ответить только «да».\n\nКрышки, уровни, мутанты и вечный поход за водяным насосом.' },
  beach: { genre: 'Прогулка', tags: ['Прогулка', 'Релакс', 'Бесконечная'], size: 0.6, color: '#3fd0c9', year: 2026,
    desc: 'Просто идёшь по пляжу. Пальмы, море, солнце, ветер качает листья в такт музыке. Ничего не происходит — и это хорошо.\n\nДень длится десять минут: рассвет, полдень, закат.' },
  forest: { genre: 'Прогулка', tags: ['Прогулка', 'Релакс', 'Бесконечная'], size: 0.6, color: '#4caf50', year: 2026,
    desc: 'Бесконечная тропа через лес: сосны, берёзы, папоротник, солнечные пятна на земле. Свет дышит вместе с треком.\n\nНикаких врагов. Только идти.' },
  station: { genre: 'Космическая прогулка', tags: ['Прогулка', 'Космос', 'Шутер', 'Бесконечная'], size: 0.7, color: '#6f8cff', year: 2026,
    desc: 'Коридор орбитальной станции и огромные окна в космос: туманность, газовый гигант с кольцами, кометы и корабли.\n\nИногда из темноты выползает что-то живое — и только в долю трека.' },
  nest: { genre: 'Музыкальная игрушка', tags: ['Музыка', 'Релакс'], size: 0.2, color: '#ff8ad8', year: 2026,
    desc: 'Уголок в уголке: на мониторе нарисованной комнаты — она же, и так до бесконечности.\n\nПробел — пауза, стрелки — треки и громкость. Пульт от плеера, только красивее.' },
  sea: { genre: 'Криминальная песочница', tags: ['Песочница', 'Пародия', '3D', 'Экшен'], size: 0.4, color: '#ffb347', year: 2026, dev: 'Мастерская уголка',
    desc: 'Мультяшная пародия на криминальные песочницы. У тебя лачуга у моря, напарница Ника и огород на подоконнике. Чини дом, катайся на машинах, не попадайся полиции.\n\nМожно и в тюрьму угодить — там двор, столовая и Шкаф, который любит поговорить кулаками. Умрёшь — игра обидится и удалится сама.' },
  fant: { genre: 'Фэнтези-выживание', tags: ['RPG', 'Выживание', 'Сюжет', 'Пародия'], size: 0.5, color: '#d98a3a', year: 2026,
    desc: 'Городок Угольный Брод. Двадцать два медяка, голод, усталость и цены, которые растут каждый день. Купи еды, свари похлёбку, поспи — и не попадись легиону, когда начнётся мобилизация.\n\nДальше выбор: мясорубка с орками в лесу или тюрьма. А на четвёртый день в колодце холера.' },
  city: { genre: 'Песочница разрушения', tags: ['Разрушения', '3D', 'Релакс', 'Песочница'], size: 0.4, color: '#ff5a3c', year: 2026,
    desc: 'Сидишь у окна высотки, за рекой город. Ракеты, метеориты, метеоритный дождь, орбитальный луч и большой астероид — и он красиво рушится: этажи складываются, дома заваливаются на соседей.\n\nЗаряд астероида копится от выстрелов в долю. Разнёс — город отстраивается в другое время суток.' },
  cube: { genre: 'Кубическая песочница', tags: ['Песочница', 'Выживание', '3D', 'Крафт'], size: 0.6, color: '#7cc242', year: 2026,
    desc: 'Квадратный остров посреди моря. Руби деревья, рой шахты, добывай уголь, железо, золото и алмазы, крафти инструменты и строй дом.\n\nНочью вылезают тенегрызы — успей поставить кровать и факелы.' },
};
const FEAT = ['dead', 'fant', 'city', 'cube', 'sea', 'station', 'fps', 'mmo', 'forest'];
const DEV = 'Мастерская уголка';

/* ================= ленивые модули ================= */
// id модуля → файл, глобал и какие игры в нём. EXTG дописывается из стола.
const LZ = {
  walk: { id: 'walk', src: '/room-walk.js', glob: 'RoomWalk', keys: ['beach', 'forest', 'station'] },
  sea: { id: 'sea', src: '/room-sea.js', glob: 'RoomSea', keys: ['sea'] },
};
function syncLZ(s) { for (const k in s.EXTG) if (!LZ[k]) { const g = s.EXTG[k]; LZ[k] = { id: k, src: g.src, glob: g.glob, keys: [k] }; } }
const modOf = k => { for (const id in LZ) if (LZ[id].keys.includes(k)) return LZ[id]; return null; };

// учёт того, что модуль насоздавал, — чтобы выгрузить его целиком
const TR = { cur: null };
const P = { ael: EventTarget.prototype.addEventListener, gc: HTMLCanvasElement.prototype.getContext, raf: window.requestAnimationFrame, caf: window.cancelAnimationFrame, st: window.setTimeout, si: window.setInterval, ct: window.clearTimeout };
const inBag = (b, f) => typeof f !== 'function' ? f : function () { if (b.dead) return; const p = TR.cur; TR.cur = b; try { return f.apply(this, arguments); } finally { TR.cur = p; } };
EventTarget.prototype.addEventListener = function (t, f, o) { const b = TR.cur; if (b && f) b.ls.push([this, t, f, o]); return P.ael.call(this, t, f, o); };
HTMLCanvasElement.prototype.getContext = function (t, o) { const c = P.gc.call(this, t, o); const b = TR.cur; if (b && c && /webgl/i.test(t) && !b.gl.includes(c)) b.gl.push(c); return c; };
window.requestAnimationFrame = function (f) {
  const b = TR.cur; if (!b) return P.raf.call(window, f);
  let id = 0; const w = inBag(b, f); id = P.raf.call(window, t => { b.raf.delete(id); w(t); }); b.raf.add(id); return id;
};
window.setTimeout = function (f, ms, ...a) {
  const b = TR.cur; if (!b || typeof f !== 'function') return P.st.call(window, f, ms, ...a);
  let id = 0; const w = inBag(b, f); id = P.st.call(window, () => { b.tm.delete(id); w(...a); }, ms); b.tm.add(id); return id;
};
window.setInterval = function (f, ms, ...a) {
  const b = TR.cur; if (!b || typeof f !== 'function') return P.si.call(window, f, ms, ...a);
  const id = P.si.call(window, inBag(b, f), ms, ...a); b.tm.add(id); return id;
};

function wrapApi(o, b, depth) {
  if (!o || typeof o !== 'object' || depth > 1) return;
  for (const k of Object.keys(o)) {
    const d = Object.getOwnPropertyDescriptor(o, k); if (!d || !('value' in d) || !d.writable) continue;
    if (typeof d.value === 'function') o[k] = inBag(b, d.value);
    else if (d.value && typeof d.value === 'object' && !Array.isArray(d.value) && typeof d.value.draw === 'function') wrapApi(d.value, b, depth + 1); // RoomWalk.beach …
  }
}
function load(M) {
  if (M.p) return M.p;
  const b = M.bag = { ls: [], gl: [], raf: new Set(), tm: new Set(), dead: false };
  M.st = 1; M.used = performance.now();
  M.p = fetch(M.src, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then(code => {
    if (M.bag !== b) throw new Error('cancelled');
    if (window[M.glob]) { try { delete window[M.glob]; } catch (e) { window[M.glob] = undefined; } }
    RoomStore.__b = b;
    const sc = document.createElement('script'); sc.dataset.roomStore = M.id;
    sc.textContent = 'RoomStore._in(RoomStore.__b);try{\n' + code + '\n}finally{RoomStore._out()}\n//# sourceURL=' + location.origin + M.src;
    document.head.appendChild(sc); M.el = sc; RoomStore.__b = null;
    const X = window[M.glob]; if (!X) throw new Error('no ' + M.glob);
    wrapApi(X, b, 0); M.st = 2; M.loads = (M.loads || 0) + 1;
    return X;
  }).catch(e => { if (M.bag === b) { M.st = 0; M.bag = null; M.p = null; } b.dead = true; console.warn('room-store: load', M.src, e && e.message); throw e; });
  return M.p;
}
function unload(M) {
  if (!M.st) return;
  const b = M.bag, X = window[M.glob];
  try { if (X) for (const k of M.keys) { const o = M.id === 'walk' ? X[k] : X; if (o && o.play && o.setPlay) o.setPlay(false); } } catch (e) {}
  try { if (X && typeof X.dispose === 'function') X.dispose(); } catch (e) { console.warn('room-store: dispose', M.id, e); }
  if (b) {
    b.dead = true;
    for (const [t, ty, f, o] of b.ls) { try { t.removeEventListener(ty, f, o); } catch (e) {} }
    for (const id of b.raf) P.caf.call(window, id);
    for (const id of b.tm) { P.ct.call(window, id); clearInterval(id); }
    for (const g of b.gl) {
      try { if (!g.isContextLost()) { const x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } } catch (e) {}
      try { const c = g.canvas; if (c && c.isConnected) c.remove(); if (c) { c.width = 1; c.height = 1; } } catch (e) {}
    }
    b.ls.length = 0; b.gl.length = 0; b.raf.clear(); b.tm.clear();
  }
  try { delete window[M.glob]; } catch (e) { window[M.glob] = undefined; }
  if (M.el) M.el.remove();
  M.el = null; M.bag = null; M.p = null; M.st = 0; M.unloads = (M.unloads || 0) + 1;
}
const unloadAll = () => { for (const id in LZ) unload(LZ[id]); };

/* ================= состояние: установлено, наиграно ================= */
function st(s) {
  const c = (s || SX()).cfg();
  if (!c.store || typeof c.store !== 'object') c.store = {};
  const S = c.store;
  for (const k of ['inst', 'pt', 'last']) if (!S[k] || typeof S[k] !== 'object' || Array.isArray(S[k])) S[k] = {};
  return S;
}
const isInst = k => !!st().inst[k];
const save = () => { const s = SX(); if (s) s.saveCfg(); };
const INSTALLING = {}; // k → { t0, dur, mb }

/* ================= данные игры для витрины ================= */
function gameList(s) {
  return Object.keys(s.GAMES).filter(k => !(window[(s.EXTG[k] || {}).glob + 'Dead']) && !(k === 'sea' && window.RoomSeaDead));
}
function meta(s, k) {
  const x = (s.EXTG[k] && s.EXTG[k].store) || {}, i = INFO[k] || {};
  const shots = Array.isArray(x.shots) ? x.shots.slice(0, 8) : i.shots || (INFO[k] ? [1, 2, 3, 4].map(n => '/room-store/' + k + '-' + n + '.webp') : []);
  return {
    k, name: s.GAMES[k], icon: s.GICON[k] || '🎮', help: s.GHELP[k] || '',
    genre: x.genre || i.genre || 'Игра', tags: (x.tags || i.tags || []).slice(0, 6), desc: x.desc || i.desc || '',
    size: +(x.size || i.size || 0.5), color: x.color || i.color || '#ff7a2f', dev: x.dev || i.dev || DEV, shots, ext: !!modOf(k)
  };
}
const short = d => (d || '').split(/\n\s*\n/)[0];
const mb = v => (v < 1 ? F('{0} КБ', Math.round(v * 1024)) : F('{0} МБ', v.toFixed(1)));
function fmtTime(sec) {
  sec = sec | 0; if (sec < 60) return T('меньше минуты');
  const h = (sec / 3600) | 0, m = ((sec % 3600) / 60) | 0;
  return h ? F('{0} ч {1} мин', h, m) : F('{0} мин', m);
}
function fmtDay(ts) {
  if (!ts) return T('ещё не запускалась');
  const d = new Date(ts), t = new Date(); const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dd = Math.round((day(t) - day(d)) / 864e5);
  if (dd <= 0) return T('сегодня'); if (dd === 1) return T('вчера');
  let lang = 'ru'; try { lang = (typeof I18N !== 'undefined' && I18N.lang) || localStorage.getItem('lang') || 'ru'; } catch (e) {}
  try { return d.toLocaleDateString(lang, { day: 'numeric', month: 'long' }); } catch (e) { return d.toDateString(); }
}
// обложка, если скриншотов нет: градиент цвета игры + значок + название
const COVERS = {};
function coverURL(m) {
  if (COVERS[m.k]) return COVERS[m.k];
  const c = document.createElement('canvas'); c.width = 640; c.height = 360; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 640, 360); g.addColorStop(0, m.color); g.addColorStop(1, '#0b0d16'); x.fillStyle = g; x.fillRect(0, 0, 640, 360);
  x.globalAlpha = .18; x.font = '260px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(m.icon, 470, 200); x.globalAlpha = 1;
  x.font = '96px system-ui, sans-serif'; x.fillText(m.icon, 140, 150);
  x.fillStyle = '#fff'; x.textAlign = 'left'; x.font = '800 46px system-ui, sans-serif'; x.fillText(T(m.name), 40, 290, 560);
  return (COVERS[m.k] = c.toDataURL('image/jpeg', .85));
}
const shotsOf = m => m.shots.length ? m.shots : [coverURL(m)];
const imgTag = (m, i, cls) => `<img class="${cls || ''}" src="${E(shotsOf(m)[i] || shotsOf(m)[0])}" alt="" draggable="false" loading="lazy" onerror="this.onerror=null;this.src='${E(coverURL(m))}'">`;

/* ================= интерфейс ================= */
const V = { root: null, tab: 'store', k: null, shot: 0, tag: '', q: '', libK: null, feat: 0, featT: 0, demo: null, confirm: null, busy: null, msg: '' };
let sx = null;

function open(o) {
  const s = SX(); if (!s || !s.hasScr()) return false;
  sx = s; syncLZ(s); o = o || {};
  try { s.snd('click'); s.hintDone(); } catch (e) {}
  if (!s.full()) s.openFull();
  s.gameStopAll();
  const full = s.full(); if (!full) return false;
  full.querySelectorAll('.dk-gm').forEach(n => n.remove());
  // тяжёлая игра не остаётся крутиться на мониторе за витриной — её выгрузит tick()
  if (modOf(s.visMode())) { s.cfg().vis = 'auto'; s.saveCfg(); s.flash(); }
  const r = V.root = document.createElement('div'); r.className = 'dk-gm st-root';
  r.innerHTML = `<div class="st-top"><div class="st-logo"><i></i><b>${E(T('ИГРОТЕКА'))}</b></div>
    <div class="st-nav"><button data-a="tab" data-t="store">${E(T('Магазин'))}</button><button data-a="tab" data-t="lib">${E(T('Библиотека'))}<em></em></button></div>
    <div class="st-dl"></div><button class="st-mus" data-a="vis" title="${E(T('Красивая визуализация под трек'))}">🎵 ${E(T('Просто музыка'))}</button><button class="st-x" data-a="x" title="${E(T('Закрыть'))}">✕</button></div>
    <div class="st-body"></div><div class="st-foot">${E(T('Всё идёт под музыку: попадай в долю — урон больше.'))} · ${E(T('Esc — выход'))}</div>`;
  r.addEventListener('pointerdown', e => e.stopPropagation());
  r.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); });
  r.addEventListener('click', onClick);
  r.addEventListener('input', e => { if (e.target.matches('.st-q')) { V.q = e.target.value; const g = r.querySelector('.st-grid'); if (g) g.outerHTML = gridHtml(); } });
  r.addEventListener('keydown', e => { if (e.key !== 'Escape') e.stopPropagation(); });
  full.appendChild(r); full.classList.add('menu', 'st-idle');
  const any = gameList(s).some(isInst);
  V.confirm = null; V.msg = '';
  nav(o.tab || (any ? 'lib' : 'store'), o.k);
  return true;
}
function close() { stopDemo(); if (V.root) V.root.remove(); V.root = null; const s = SX(), f = s && s.full(); if (f) f.classList.remove('menu', 'st-idle'); }
function nav(tab, k) {
  stopDemo(); V.confirm = null;
  if (tab === 'game') { V.k = k; V.shot = 0; }
  if (tab === 'lib' && k) V.libK = k;
  V.tab = tab; render();
  const b = V.root && V.root.querySelector('.st-body'); if (b) b.scrollTop = 0;
}
function render() {
  const r = V.root; if (!r) return; const s = sx = SX(); if (!s) return;
  r.querySelectorAll('.st-nav button').forEach(b => b.classList.toggle('on', b.dataset.t === V.tab || (V.tab === 'game' && b.dataset.t === 'store')));
  const n = gameList(s).filter(isInst).length; const em = r.querySelector('.st-nav em'); if (em) em.textContent = n ? n : '';
  r.style.setProperty('--gc', V.tab === 'game' && V.k ? meta(s, V.k).color : '#ff7a2f');
  const body = r.querySelector('.st-body');
  body.innerHTML = V.tab === 'lib' ? libHtml(s) : V.tab === 'game' && s.GAMES[V.k] ? pageHtml(s, V.k) : storeHtml(s);
  dlStep();
}
const tagHtml = (tags, on) => tags.map(t => `<span class="st-tag${on === t ? ' on' : ''}">${E(T(t))}</span>`).join('');
function btnHtml(k, big) {
  const I = INSTALLING[k];
  if (I) return `<div class="st-prog${big ? ' big' : ''}" data-prog="${k}"><i style="width:0%"></i><span>${E(T('Загрузка…'))}</span></div>`;
  if (isInst(k)) return `<button class="st-btn play${big ? ' big' : ''}" data-a="play" data-k="${k}">▶ ${E(T('Играть'))}</button>`;
  return `<button class="st-btn inst${big ? ' big' : ''}" data-a="inst" data-k="${k}">⭳ ${E(T('Установить'))}</button>`;
}
function storeHtml(s) {
  const all = gameList(s), F2 = FEAT.filter(k => all.includes(k)).concat(all.filter(k => !FEAT.includes(k))).slice(0, 6);
  V.feat = V.feat % Math.max(1, F2.length);
  const f = meta(s, F2[V.feat] || all[0]);
  const tags = [...new Set(all.flatMap(k => meta(s, k).tags))];
  return `<section class="st-hero" style="--gc:${E(f.color)}"><div class="st-hero-img" data-a="page" data-k="${f.k}">${imgTag(f, 0)}${imgTag(f, 1, 'b')}</div>
      <div class="st-hero-info"><small>${E(T('Рекомендуем'))}</small><h2>${E(T(f.name))}</h2><p>${E(T(short(f.desc)))}</p><div class="st-tags">${tagHtml(f.tags)}</div>
      <div class="st-hero-act">${btnHtml(f.k)}<button class="st-btn ghost" data-a="page" data-k="${f.k}">${E(T('Подробнее'))}</button></div></div>
      <div class="st-dots">${F2.map((k, i) => `<button data-a="feat" data-i="${i}" class="${i === V.feat ? 'on' : ''}" title="${E(T(s.GAMES[k]))}"></button>`).join('')}</div></section>
    <div class="st-filter"><input class="st-q" type="search" placeholder="${E(T('Поиск игр'))}" value="${E(V.q)}" data-noi18n><div class="st-chips"><span class="st-tag${V.tag ? '' : ' on'}" data-a="tag" data-t="">${E(T('Все'))}</span>${tags.map(t => `<span class="st-tag${V.tag === t ? ' on' : ''}" data-a="tag" data-t="${E(t)}">${E(T(t))}</span>`).join('')}</div></div>
    ${gridHtml()}`;
}
function gridHtml() {
  const s = sx || SX(); const q = V.q.trim().toLowerCase();
  const list = gameList(s).map(k => meta(s, k)).filter(m => (!V.tag || m.tags.includes(V.tag)) && (!q || (T(m.name) + ' ' + m.name + ' ' + T(m.genre) + ' ' + m.tags.map(T).join(' ')).toLowerCase().includes(q)));
  if (!list.length) return `<div class="st-grid"><p class="st-empty">${E(T('Ничего не нашлось'))}</p></div>`;
  return `<div class="st-grid">${list.map(m => `<button class="st-card" data-a="page" data-k="${m.k}" style="--gc:${E(m.color)}"><div class="st-cap">${imgTag(m, 0)}<b>${m.icon}</b>${isInst(m.k) ? `<em>${E(T('Установлено'))}</em>` : INSTALLING[m.k] ? `<em class="dl">${E(T('Загрузка…'))}</em>` : ''}</div>
    <div class="st-cinfo"><span>${E(T(m.name))}</span><small>${E(T(m.genre))}</small><div class="st-tags">${tagHtml(m.tags.slice(0, 3))}</div><i>${E(T('Бесплатно'))}</i></div></button>`).join('')}</div>`;
}
function pageHtml(s, k) {
  const m = meta(s, k), sh = shotsOf(m);
  const i = V.shot;
  return `<div class="st-crumb"><span data-a="tab" data-t="store">${E(T('Все игры'))}</span> › ${E(T(m.name))}</div>
    <h1>${E(T(m.name))}</h1>
    <div class="st-gp"><div class="st-media"><div class="st-big">${i < 0 ? '<canvas class="st-demo"></canvas><span class="st-live">● ' + E(T('Живое демо')) + '</span>' : imgTag(m, i)}</div>
      <div class="st-thumbs"><button class="st-th demo${i < 0 ? ' on' : ''}" data-a="shot" data-i="-1">▶<small>${E(T('Демо'))}</small></button>${sh.map((u, j) => `<button class="st-th${j === i ? ' on' : ''}" data-a="shot" data-i="${j}">${imgTag(m, j)}</button>`).join('')}</div></div>
    <aside class="st-side">${imgTag(m, 0, 'st-capimg')}<p>${E(T(short(m.desc)))}</p>
      <dl><dt>${E(T('Жанр'))}</dt><dd>${E(T(m.genre))}</dd><dt>${E(T('Разработчик'))}</dt><dd>${E(T(m.dev))}</dd><dt>${E(T('Размер'))}</dt><dd>${mb(m.size)}</dd><dt>${E(T('Цена'))}</dt><dd>${E(T('Бесплатно'))}</dd></dl>
      <div class="st-tags">${tagHtml(m.tags)}</div></aside></div>
    <div class="st-buy"><div><b>${E(F('Играть в «{0}»', T(m.name)))}</b><small>${isInst(k) ? E(T('Уже в библиотеке')) : E(T('Бесплатно'))}</small></div>${btnHtml(k)}${isInst(k) ? `<button class="st-btn ghost" data-a="libgo" data-k="${k}">${E(T('В библиотеке'))}</button>` : ''}</div>
    <div class="st-about"><h3>${E(T('Об игре'))}</h3>${m.desc.split(/\n\s*\n/).map(p => `<p>${E(T(p))}</p>`).join('')}
      ${m.help ? `<h3>${E(T('Управление'))}</h3><p class="st-help">${E(T(m.help))}</p>` : ''}
      <h3>${E(T('Системные требования'))}</h3><p class="st-req">${E(T('Уголок «Моей музыки» и стол с монитором. Играет под твою музыку.'))}</p></div>`;
}
function libHtml(s) {
  const all = gameList(s), inst = all.filter(k => isInst(k) || INSTALLING[k]);
  if (!inst.length) return `<div class="st-libempty"><div>📦</div><h2>${E(T('Библиотека пуста'))}</h2><p>${E(T('Загляни в магазин и установи что-нибудь.'))}</p><button class="st-btn inst big" data-a="tab" data-t="store">${E(T('В магазин'))}</button></div>`;
  const S = st(s);
  if (!inst.includes(V.libK)) V.libK = inst.slice().sort((a, b) => (S.last[b] || 0) - (S.last[a] || 0))[0];
  const m = meta(s, V.libK);
  const ord = inst.slice().sort((a, b) => T(s.GAMES[a]).localeCompare(T(s.GAMES[b])));
  return `<div class="st-lib"><aside><small>${E(T('Установлено'))} · ${inst.length}</small>${ord.map(k => `<button class="st-li${k === V.libK ? ' on' : ''}" data-a="lib" data-k="${k}"><b>${s.GICON[k] || '🎮'}</b><span>${E(T(s.GAMES[k]))}</span>${INSTALLING[k] ? `<i data-prog-mini="${k}"></i>` : ''}</button>`).join('')}
      <button class="st-li add" data-a="tab" data-t="store"><b>＋</b><span>${E(T('Ещё игры'))}</span></button></aside>
    <main style="--gc:${E(m.color)}"><div class="st-lhero">${imgTag(m, 1 % Math.max(1, shotsOf(m).length))}<h2>${m.icon} ${E(T(m.name))}</h2></div>
      <div class="st-lbar">${btnHtml(m.k, true)}<div class="st-stat"><small>${E(T('Наиграно'))}</small><b>${E(fmtTime(S.pt[m.k] || 0))}</b></div><div class="st-stat"><small>${E(T('Последний запуск'))}</small><b>${E(fmtDay(S.last[m.k]))}</b></div>
        <span class="st-sp"></span><button class="st-btn ghost" data-a="page" data-k="${m.k}">${E(T('Страница в магазине'))}</button>
        ${INSTALLING[m.k] ? '' : V.confirm === m.k ? `<span class="st-conf">${E(T('Точно удалить?'))} <button class="st-btn del" data-a="del" data-k="${m.k}">${E(T('Да, удалить'))}</button><button class="st-btn ghost" data-a="nodel">${E(T('Нет'))}</button></span>` : `<button class="st-btn ghost" data-a="askdel" data-k="${m.k}" title="${E(T('Удалить'))}">🗑 ${E(T('Удалить'))}</button>`}</div>
      ${V.msg ? `<p class="st-msg">${E(V.msg)}</p>` : ''}
      <div class="st-ldesc"><div><h3>${E(T('Об игре'))}</h3><p>${E(T(short(m.desc)))}</p></div>${m.help ? `<div><h3>${E(T('Управление'))}</h3><p class="st-help">${E(T(m.help))}</p></div>` : ''}</div>
      <p class="st-note">${E(T('Сохранения хранятся отдельно: удалишь игру — прогресс останется.'))}</p></main></div>`;
}

function onClick(e) {
  e.stopPropagation();
  const b = e.target.closest('[data-a]'); if (!b || !V.root) return;
  const a = b.dataset.a, k = b.dataset.k, s = SX(); if (!s) return;
  if (a === 'x') return s.closeFull();
  if (a === 'vis') { close(); if (s.GAMES[s.cfg().vis]) { s.cfg().vis = 'auto'; s.saveCfg(); } s.flash(); try { s.refreshPan(); } catch (er) {} s.snd('click'); return; }
  s.snd('tap');
  if (a === 'tab') return nav(b.dataset.t);
  if (a === 'page') return nav('game', k);
  if (a === 'lib') { V.libK = k; V.confirm = null; V.msg = ''; return render(); }
  if (a === 'libgo') return nav('lib', k);
  if (a === 'feat') { V.feat = +b.dataset.i; V.featT = performance.now(); return render(); }
  if (a === 'tag') { V.tag = b.dataset.t; return render(); }
  if (a === 'shot') { const i = +b.dataset.i; stopDemo(); V.shot = i; render(); if (i < 0) startDemo(V.k); return; }
  if (a === 'inst') return install(k);
  if (a === 'play') return play(k);
  if (a === 'askdel') { V.confirm = k; return render(); }
  if (a === 'nodel') { V.confirm = null; return render(); }
  if (a === 'del') return uninstall(k);
}

/* ---- установка: ненастоящая загрузка, скорость «как у людей» ---- */
function install(k) {
  const s = SX(); if (!s || isInst(k) || INSTALLING[k]) return;
  const m = meta(s, k);
  INSTALLING[k] = { t0: performance.now(), dur: Math.min(8000, Math.max(3500, 2500 + m.size * 3000)), mb: Math.max(m.size, .2), sp: .4 + Math.random() * 1.2 };
  render(); dlLoop();
}
function dlLoop() { if (dlLoop.on) return; dlLoop.on = true; const f = () => { const more = dlStep(); if (more) P.raf.call(window, f); else dlLoop.on = false; }; P.raf.call(window, f); }
function dlStep() {
  const ks = Object.keys(INSTALLING); const r = V.root;
  for (const k of ks) {
    const I = INSTALLING[k], p = Math.min(1, (performance.now() - I.t0) / I.dur);
    const q = p < .82 ? p / .82 : 1; // последние 18% — «распаковка»
    if (r) {
      r.querySelectorAll(`[data-prog="${k}"]`).forEach(el => { el.firstElementChild.style.width = (p * 100).toFixed(1) + '%'; el.lastElementChild.textContent = p < .82 ? F('{0} из {1} · {2} МБ/с', mb(I.mb * q), mb(I.mb), (I.mb / (I.dur * .82 / 1000) * (.85 + .3 * Math.sin(p * 40))).toFixed(2)) : T('Распаковка…'); });
      r.querySelectorAll(`[data-prog-mini="${k}"]`).forEach(el => { el.style.width = (p * 100).toFixed(0) + '%'; });
    }
    if (p >= 1) {
      delete INSTALLING[k];
      const S = st(); S.inst[k] = now(); save();
      const s = SX(); try { s.snd('zap'); } catch (e) {}
      if (s && typeof toast === 'function') toast(F('Установлено: {0}', T(s.GAMES[k])));
      render();
    }
  }
  if (r) { const d = r.querySelector('.st-dl'); const n = Object.keys(INSTALLING); if (d) d.innerHTML = n.length ? `<span class="st-dlb">⭳ ${E(F('Загрузки: {0}', n.length))}</span>` : ''; }
  return Object.keys(INSTALLING).length > 0;
}
function uninstall(k) {
  const s = SX(); if (!s) return;
  if (s.visMode() === k) { s.gameStopAll(); s.cfg().vis = 'auto'; s.flash(); }
  const M = modOf(k); if (M && !M.keys.some(x => x !== k && isInst(x) && s.visMode() === x)) unload(M);
  const S = st(s); delete S.inst[k]; save(); V.confirm = null; V.msg = F('«{0}» удалена. Сохранения на месте.', T(s.GAMES[k]));
  try { s.snd('click'); } catch (e) {}
  render();
}

/* ---- запуск ---- */
async function play(k) {
  const s = SX(); if (!s || !isInst(k) || !s.GAMES[k]) return;
  const full = s.full(); if (!full) return;
  stopDemo();
  const S = st(s); S.last[k] = now(); save();
  s.gameStopAll(); s.cfg().vis = k; s.saveCfg(); s.flash(); try { s.refreshPan(); } catch (e) {}
  const M = modOf(k);
  if (M && M.st !== 2) {
    full.classList.remove('st-idle'); M.used = performance.now();
    const ov = document.createElement('div'); ov.className = 'st-launch'; ov.innerHTML = `<div><b>${s.GICON[k] || '🎮'}</b><span>${E(F('Запуск «{0}»…', T(s.GAMES[k])))}</span><i></i></div>`;
    if (V.root) V.root.appendChild(ov);
    try { await load(M); } catch (e) { ov.remove(); V.msg = T('Не получилось запустить игру.'); render(); return; }
    ov.remove();
    if (!s.full() || s.cfg().vis !== k) return; // пока грузилась, закрыли
  }
  close();
  s.gamePlay(true);
  if (k === 'fps' && !document.pointerLockElement) { const c = full.querySelector('canvas'); full._lockT = performance.now(); try { const r = c.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (er) {} }
  PT.k = k; PT.t = performance.now();
}
// Esc во время игры: стоп и назад в библиотеку на эту игру
function back() {
  const s = SX(); if (!s || !s.full()) return false;
  const k = s.visMode(); ptFlush();
  s.gameStopAll();
  if (document.pointerLockElement) try { document.exitPointerLock(); } catch (e) {}
  return open({ tab: isInst(k) ? 'lib' : 'store', k });
}
// клик по клавиатуре / правый по монитору: установленная игра на мониторе — сразу играть, иначе витрина
function kb() {
  const s = SX(); if (!s || !s.hasScr()) return false;
  const k = s.visMode();
  if (s.GAMES[k] && isInst(k) && (!modOf(k) || modOf(k).st === 2)) return false; // старый путь: kbPlay играет текущую
  if (s.GAMES[k] && isInst(k)) { open({ tab: 'lib', k }); play(k); return true; }
  return open({});
}
// закрыли полноэкранный режим — витрины больше нет
function onClose() { stopDemo(); ptFlush(); V.root = null; }

/* ---- живое демо на странице игры: кадр с полноэкранного холста стола ---- */
function startDemo(k) {
  const s = SX(); if (!s || !s.full()) return;
  V.demo = { k, prev: s.cfg().vis, raf: 0 };
  const full = s.full(); full.classList.remove('st-idle');
  s.gameStopAll(); s.cfg().vis = k; s.flash();
  const M = modOf(k); if (M) { M.used = performance.now(); load(M).catch(() => {}); }
  const src = full.querySelector(':scope > canvas');
  const f = () => {
    if (!V.demo || V.demo.k !== k || !V.root) return;
    const c = V.root.querySelector('.st-demo');
    if (c && src && src.width) {
      const w = c.clientWidth | 0, h = c.clientHeight | 0; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const x = c.getContext('2d'), sw = src.width, sh = src.height, k2 = Math.max(w / sw, h / sh), dw = sw * k2, dh = sh * k2;
      x.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
    }
    if (M) M.used = performance.now();
    V.demo.raf = P.raf.call(window, f);
  };
  V.demo.raf = P.raf.call(window, f);
}
function stopDemo() {
  const d = V.demo; if (!d) return; V.demo = null; P.caf.call(window, d.raf);
  const s = SX(); if (!s) return;
  if (s.cfg().vis === d.k) { s.cfg().vis = s.GAMES[d.prev] && modOf(d.prev) ? 'auto' : d.prev; s.flash(); }
  const f = s.full(); if (f && V.root) f.classList.add('st-idle');
}

/* ---- наиграно ---- */
const PT = { k: null, t: 0, saveT: 0 };
function ptFlush() {
  if (!PT.k) return; const s = SX(); if (!s) return;
  const dt = (performance.now() - PT.t) / 1000; PT.t = performance.now();
  if (dt > 0 && dt < 600) { const S = st(s); S.pt[PT.k] = Math.round((S.pt[PT.k] || 0) + dt); }
  if (!s.playOn() || s.visMode() !== PT.k) PT.k = null;
  save();
}

/* ---- раз в 0,6 с: что грузить, что выгружать, счётчик времени ---- */
function tick() {
  const s = SX(); if (!s) return; syncLZ(s);
  const R = window.Room, vis = !!(R && R.visible), full = s.full(), vm = s.visMode(), t = performance.now();
  // игра (или демо в магазине) в ходу → модуль нужен; иначе через 1,5 с выгрузить
  for (const id in LZ) {
    const M = LZ[id];
    const used = vis && M.keys.includes(vm) && s.GAMES[vm] && !(full && full.classList.contains('st-idle'));
    if (used) { M.used = t; if (!M.st) load(M).catch(() => {}); }
    else if (M.st === 2 && t - (M.used || 0) > 1500) unload(M);
  }
  // монитор показывает неустановленную игру (старые настройки) — вернуть визуализацию
  if (s.GAMES[vm] && s.cfg().vis === vm && !isInst(vm) && !V.demo && !s.playOn()) { s.cfg().vis = 'auto'; s.saveCfg(); s.flash(); }
  if (s.playOn() && s.GAMES[vm]) { if (PT.k !== vm) { ptFlush(); PT.k = vm; PT.t = t; } else if (t - PT.saveT > 30000) { PT.saveT = t; ptFlush(); PT.k = vm; } }
  else if (PT.k) ptFlush();
  if (!vis && V.root) { V.root = null; }
}
P.si.call(window, tick, 600);
// смерть игры («Лачугу» застрелили): игра сама себя удаляет — теперь по-настоящему из библиотеки
window.addEventListener('room-sea-dead', () => P.st.call(window, () => { const S = st(); if (S.inst.sea) { delete S.inst.sea; save(); } unload(LZ.sea); }, 4300));
window.addEventListener('room-game-dead', e => { const k = e.detail && e.detail.k; const M = k && modOf(k); P.st.call(window, () => { if (M) unload(M); }, 500); });
window.addEventListener('beforeunload', ptFlush);
// автопрокрутка витрины
P.si.call(window, () => { if (!V.root || V.tab !== 'store' || performance.now() - V.featT < 9000) return; V.feat++; V.featT = performance.now(); const h = V.root.querySelector('.st-hero'); if (h && !h.matches(':hover')) render(); }, 3000);

window.RoomStore = {
  open: () => open({}), back, kb, onClose, need: k => { const M = modOf(k); if (M) { M.used = performance.now(); load(M).catch(() => {}); } },
  _in: b => { TR.cur = b; }, _out: () => { TR.cur = null; },
  install, uninstall: k => uninstall(k), play, isInst, unloadAll,
  // для тестов и отчёта
  _mods: () => Object.fromEntries(Object.values(LZ).map(M => [M.id, { st: M.st, loads: M.loads || 0, unloads: M.unloads || 0, ls: M.bag ? M.bag.ls.length : 0, gl: M.bag ? M.bag.gl.length : 0, raf: M.bag ? M.bag.raf.size : 0, tm: M.bag ? M.bag.tm.size : 0, glob: !!window[M.glob] }])),
  _state: () => JSON.parse(JSON.stringify(st())), _V: V, _instNow: k => { const S = st(); S.inst[k] = now(); save(); render(); }
};
})();
