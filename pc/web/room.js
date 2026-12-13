/* «Комната» — музыкальный уголок.
   В центре один проигрыватель на выбор (винил, кассетный бумбокс или CD-плеер), над ним полки с любимыми альбомами,
   слева кусочек окна с улицей и погодой по жанру. Всё объёмное: настоящая CSS-перспектива, предметы собраны из граней.
   Альбом ставится по-настоящему: открывается крупная сцена, где пластинку достаёшь из конверта
   (кассету из коробки, диск из футляра) и кладёшь в проигрыватель.
   Использует глобальные функции и данные основного интерфейса: allTracks, byId, st, playList, toggle, BASE.
   Вся графика нарисована здесь же (CSS/SVG/canvas), внешних картинок нет. */
(function () {
'use strict';
if (window.Room) return;

const SW = 1600, SH = 900;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const uid = () => Math.random().toString(36).slice(2, 9);
const E = s => (typeof esc === 'function' ? esc(s) : String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'));
const base = () => (typeof BASE === 'string' ? BASE : '');
const OL = '#1b1623';
const lowfx = () => !!window.LOWFX || document.documentElement.classList.contains('lowfx');
const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
const trR = s => { try { return typeof I18N !== 'undefined' && I18N.tr ? I18N.tr(s) : s; } catch (e) { return s; } };
function toastR(m) { if (typeof toast === 'function') toast(m); }
const sv = (w, h, body, cls, st) => `<svg class="${cls || ''}" ${st ? `style="${st}"` : ''} width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const SL = `stroke="${OL}" stroke-width="3" stroke-linejoin="round"`;
const hex = c => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = a => '#' + a.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
const shade = (c, f) => toHex(hex(c).map(v => v * (f || .72)));
const tint = (c, f) => toHex(hex(c).map(v => v + (255 - v) * (f || .35)));

/* ---- объёмная коробка из шести граней ----
   Ось Z смотрит на зрителя. Точка (0,0,0) — левый верхний задний угол. Грани получают классы f-front, f-top… */
// В сцене уголка задние и нижние грани не видны (стена сзади, взгляд сверху) — не рисуем их:
// каждый элемент с 3D-трансформом становится отдельным слоем видеокарты. В крупной сцене вставки рисуем всё.
let BOXFULL = false;
function box(w, h, d, f, cls, style, inner) {
  f = f || {};
  if (!BOXFULL) f = Object.assign({}, f, { noback: f.noback || !f.back, nobottom: f.nobottom || !f.bottom });
  const face = (k, fw, fh, tr) => `<div class="f f-${k}" style="width:${fw}px;height:${fh}px;transform:${tr};${f.all || ''};${f[k] || ''}">${(f.html && f.html[k]) || ''}</div>`;
  return `<div class="bx ${cls || ''}" style="width:${w}px;height:${h}px;${style || ''}">` +
    (f.noback ? '' : face('back', w, h, `translateX(${w}px) rotateY(180deg)`)) +
    face('front', w, h, `translateZ(${d}px)`) +
    face('top', w, d, 'rotateX(90deg)') +
    (f.nobottom ? '' : face('bottom', w, d, `translateY(${h}px) translateZ(${d}px) rotateX(-90deg)`)) +
    face('left', d, h, 'rotateY(-90deg)') +
    face('right', d, h, `translateX(${w}px) translateZ(${d}px) rotateY(90deg)`) +
    (inner || '') + '</div>';
}
// цилиндр («шайба»): вырастает из плоскости, в которой лежит, на высоту h (ось Z этой плоскости)
function puck(r, h, top, side, cls, n, innerTop) {
  n = n || 28; if (!BOXFULL) n = Math.max(10, Math.min(n, Math.round(r / 6) + 6)); let s = '';
  const sw = 2 * Math.PI * r / n + 1.2;
  for (let i = 0; i < n; i++) s += `<i style="left:${r - sw / 2}px;top:${r}px;width:${sw}px;height:${h}px;background:${side};transform:rotateZ(${(i / n * 360).toFixed(2)}deg) translateY(${r - .5}px) rotateX(90deg) rotateY(180deg)"></i>`;
  return `<div class="pk ${cls || ''}" style="width:${2 * r}px;height:${2 * r}px">${s}<div class="pk-top" style="background:${top};transform:translateZ(${h}px)">${innerTop || ''}</div></div>`;
}
/* ================= уровни прослушиваний (из треда статистики, с запасным расчётом) ================= */
// уровни как музыкальные сертификации: 1 золото, 2 платина, 3 мультиплатина, 4 алмаз, 5 радуга, 6 сверхновая
const TIERS0 = [5, 15, 25, 40, 55, 75];
const tiersArr = () => (Array.isArray(window.TIERS) && window.TIERS.length ? window.TIERS : TIERS0);
const tierOf = p => (typeof window.tierOf === 'function' ? +window.tierOf(p) || 0 : tiersArr().filter(n => p >= n).length);
// уровень одного трека = уровень его альбома (трек с наибольшим числом прослушиваний)
const trackTier = t => (typeof window.trackTier === 'function' ? +window.trackTier(t) || 0 : tierOf(t.plays || 0));
const albumTier = ts => (typeof window.albumTier === 'function' ? +window.albumTier(ts) || 0 : ts.reduce((m, t) => Math.max(m, tierOf(t.plays || 0)), 0));
const TIER_NAME = ['', 'Золото', 'Платина', 'Мультиплатина', 'Алмаз', 'Радуга', 'Сверхновая'];

/* ================= музыка из библиотеки ================= */
let albCache = null, albLen = -1, albAll = [];   /* sg: альбом = 3+ трека */
function tracksAll() { try { return allTracks || []; } catch (e) { return []; } }
function trackById(id) { try { return byId[id]; } catch (e) { return null; } }
function albums() {
  const all = tracksAll();
  if (albCache && albLen === all.length) return albCache;
  const m = new Map();
  for (const t of all) {
    if (!t.album) continue;
    const k = 'a:' + t.album;
    if (!m.has(k)) m.set(k, { k, name: t.album, items: [] });
    m.get(k).items.push(t);
  }
  albAll = [...m.values()];
  albCache = albAll.filter(a => a.items.length >= 3);   // 1–2 трека — не альбом, а отдельные треки
  for (const a of albAll) {
    a.items.sort((x, y) => (x.no || 0) - (y.no || 0) || String(x.title).localeCompare(String(y.title)));
    a.artist = [...new Set(a.items.map(t => t.artist))].slice(0, 2).join(', ');
    a.cov = (a.items.find(t => t.cover) || {}).id || null;
  }
  albLen = all.length;
  return albCache;
}
// Пластинка: альбом ('a:название') или один трек ('t:id').
function rec(k) {
  if (!k) return null;
  if (k.startsWith('t:')) {
    const t = trackById(k.slice(2));
    if (!t) return null;
    return { k, name: t.title, sub: t.artist, cov: t.cover ? t.id : null, ids: [t.id], plays: t.plays || 0, tier: trackTier(t), single: true };
  }
  albums(); const a = albAll.find(x => x.k === k);
  if (!a) return null;
  return { k, name: a.name, sub: a.artist, cov: a.cov, ids: a.items.map(t => t.id), plays: a.items.reduce((s, t) => s + (t.plays || 0), 0), tier: albumTier(a.items) };
}
const recOfTrack = t => t.album && albums().some(a => a.k === 'a:' + t.album) ? 'a:' + t.album : 't:' + t.id;
function coverHtml(id, name, cls) {
  const h = typeof hue === 'function' ? hue(name || '?') : 210;
  const l = E(((name || '?')[0] || '?').toUpperCase());
  return id ? `<img class="${cls || ''}" alt="" draggable="false" src="${base()}/cover/${id}" onerror="this.outerHTML='<div class=&quot;${cls || ''} nocov&quot; style=&quot;--h:${h}&quot;>${l}</div>'">`
    : `<div class="${cls || ''} nocov" style="--h:${h}">${l}</div>`;
}
function playRec(k, from) {
  const r = rec(k);
  if (!r || typeof playList !== 'function') return;
  let i = 0;
  if (from) { i = Math.max(0, r.ids.indexOf(from)); }
  playList(r.ids, i);
}
const curTrack = () => { try { return st && st.id ? (trackById(st.id) || st) : null; } catch (e) { return null; } };
const isPlaying = () => { try { return !!(st && st.id && st.playing); } catch (e) { return false; } };

/* ================= стикеры ================= */
const EMOJIS = '🤘 🎸 🥁 🎤 🎧 🎹 🎷 🎺 🎻 💿 📀 📻 🔥 ⚡ 💀 ☠️ 👑 ⭐ 🌟 ✨ 💎 🌈 ❤️ 💔 🖤 💜 💙 💚 💛 🧡 🍕 🍩 🍺 ☕ 🌵 🌙 ☀️ 🌧️ ⛈️ 🐱 🐶 🦊 🐼 🦄 👽 👾 🤖 🚀 🛸 🎮 🕹️ 💯 🆒 🎉 😎 🤩 😈 👻 🍄 🌸 🌹 🦋 🐍 🕷️ 🎃 🧿 ☮️ ☯️ ♠️ ♥️ 🎲 🏆 🥇 📼 🔊'.split(' ');
const st_ = `stroke="#fff" stroke-width="8" paint-order="stroke" stroke-linejoin="round"`;
const EMB = {
  rock: ['ROCK', `<path d="M70 4 L36 52 H58 L44 86 L88 34 H64 Z" fill="#ffd60a" ${st_}/><path d="M70 4 L36 52 H58 L44 86 L88 34 H64 Z" fill="none" stroke="${OL}" stroke-width="3"/><text x="60" y="58" text-anchor="middle" font-family="Impact,Arial Black,sans-serif" font-size="34" fill="#e63946" ${st_}>ROCK</text>`],
  punk: ['PUNK', `<circle cx="60" cy="45" r="38" fill="#111" ${st_}/><path d="M60 14 L36 76 M60 14 L84 76 M30 52 H90" stroke="#ff3c8e" stroke-width="9" stroke-linecap="round"/><text x="60" y="88" text-anchor="middle" font-family="Impact,Arial Black,sans-serif" font-size="15" textLength="112" lengthAdjust="spacingAndGlyphs" fill="#fff" stroke="#111" stroke-width="5" paint-order="stroke">PUNK'S NOT DEAD</text>`],
  metal: ['METAL', `<path d="M14 70 L30 20 L44 60 L60 10 L76 60 L90 20 L106 70 Z" fill="#9aa3ad" ${st_}/><path d="M14 70 L30 20 L44 60 L60 10 L76 60 L90 20 L106 70 Z" fill="none" stroke="${OL}" stroke-width="3"/><text x="60" y="66" text-anchor="middle" font-family="Impact,Arial Black,sans-serif" font-size="30" fill="#111" ${st_}>METAL</text>`],
  rap: ['RAP', `<path d="M22 58 L30 18 L48 38 L60 12 L72 38 L90 18 L98 58 Z" fill="#f1c232" ${st_}/><path d="M22 58 L30 18 L48 38 L60 12 L72 38 L90 18 L98 58 Z" fill="none" stroke="${OL}" stroke-width="3"/><text x="60" y="86" text-anchor="middle" font-family="Impact,Arial Black,sans-serif" font-size="30" fill="#111" ${st_}>RAP</text>`],
  skull: ['Череп', `<path d="M60 8 C28 8 18 32 22 52 C24 62 32 64 34 72 V82 H86 V72 C88 64 96 62 98 52 C102 32 92 8 60 8 Z" fill="#f4f1ea" ${st_}/><path d="M60 8 C28 8 18 32 22 52 C24 62 32 64 34 72 V82 H86 V72 C88 64 96 62 98 52 C102 32 92 8 60 8 Z" fill="none" stroke="${OL}" stroke-width="3"/><circle cx="44" cy="44" r="10" fill="${OL}"/><circle cx="76" cy="44" r="10" fill="${OL}"/><path d="M60 54 l-6 10 h12 z" fill="${OL}"/><path d="M46 72 V82 M56 72 V82 M66 72 V82 M76 72 V82" stroke="${OL}" stroke-width="3"/>`],
  cassette: ['Кассета', `<rect x="10" y="16" width="100" height="62" rx="6" fill="#ff7a1a" ${st_}/><rect x="10" y="16" width="100" height="62" rx="6" fill="none" stroke="${OL}" stroke-width="3"/><rect x="22" y="24" width="76" height="30" rx="4" fill="#fff4e0" stroke="${OL}" stroke-width="2"/><circle cx="42" cy="39" r="8" fill="#333"/><circle cx="78" cy="39" r="8" fill="#333"/><path d="M30 78 L36 62 H84 L90 78" fill="#d9632b" stroke="${OL}" stroke-width="2"/>`],
  heads: ['Наушники', `<path d="M24 62 V48 A36 36 0 0 1 96 48 V62" fill="none" stroke="#fff" stroke-width="16"/><path d="M24 62 V48 A36 36 0 0 1 96 48 V62" fill="none" stroke="#3ab7ff" stroke-width="9"/><rect x="12" y="52" width="24" height="34" rx="9" fill="#3ab7ff" ${st_}/><rect x="84" y="52" width="24" height="34" rx="9" fill="#3ab7ff" ${st_}/><rect x="12" y="52" width="24" height="34" rx="9" fill="none" stroke="${OL}" stroke-width="3"/><rect x="84" y="52" width="24" height="34" rx="9" fill="none" stroke="${OL}" stroke-width="3"/>`],
  vinyl: ['Винил', `<circle cx="60" cy="45" r="40" fill="#111" ${st_}/><circle cx="60" cy="45" r="30" fill="none" stroke="#333" stroke-width="2"/><circle cx="60" cy="45" r="22" fill="none" stroke="#333" stroke-width="2"/><circle cx="60" cy="45" r="13" fill="#e63946"/><circle cx="60" cy="45" r="2.5" fill="#fff"/><path d="M34 22 Q44 14 56 12" stroke="#fff" stroke-width="3" opacity=".5" fill="none"/>`],
  note: ['Нота', `<path d="M44 70 V18 L92 8 V60" fill="none" stroke="#fff" stroke-width="16" stroke-linejoin="round"/><path d="M44 70 V18 L92 8 V60" fill="none" stroke="#8e44ad" stroke-width="8" stroke-linejoin="round"/><ellipse cx="34" cy="72" rx="14" ry="10" fill="#8e44ad" ${st_}/><ellipse cx="82" cy="62" rx="14" ry="10" fill="#8e44ad" ${st_}/>`],
  loud: ['LOUD', `<path d="M14 34 H34 L60 12 V78 L34 56 H14 Z" fill="#20e7ff" ${st_}/><path d="M14 34 H34 L60 12 V78 L34 56 H14 Z" fill="none" stroke="${OL}" stroke-width="3"/><path d="M72 30 Q82 45 72 60 M82 20 Q98 45 82 70 M92 12 Q114 45 92 78" fill="none" stroke="#20e7ff" stroke-width="5" stroke-linecap="round"/>`],
  hello: ['HELLO', `<rect x="8" y="10" width="104" height="72" rx="10" fill="#e63946" ${st_}/><rect x="16" y="38" width="88" height="36" rx="4" fill="#fff"/><text x="60" y="30" text-anchor="middle" font-family="Arial Black,sans-serif" font-size="16" fill="#fff">HELLO</text><text x="60" y="64" text-anchor="middle" font-family="Comic Sans MS,cursive" font-size="20" fill="#2a4bd1">Денис</text>`],
  anarchy: ['Ⓐ', `<circle cx="60" cy="45" r="36" fill="none" stroke="#fff" stroke-width="16"/><circle cx="60" cy="45" r="36" fill="none" stroke="#e63946" stroke-width="8"/><path d="M38 84 L60 6 L82 84 M30 52 H92" fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round"/><path d="M38 84 L60 6 L82 84 M30 52 H92" fill="none" stroke="#111" stroke-width="8" stroke-linecap="round"/>`]
};
function embSvg(k) { const e = EMB[k]; return e ? `<svg class="rm-emb" viewBox="0 0 120 90">${e[1]}</svg>` : ''; }
function stickerFace(e, mini) {
  if (!e) return '';
  if (e.startsWith('emb:')) return embSvg(e.slice(4)).replace('class="rm-emb"', mini ? 'width="24" height="18"' : 'class="rm-emb"');
  if (e.startsWith('img:')) return `<img alt="" src="${base()}${E(e.slice(4))}">`;
  if (e.startsWith('stk:')) return `<img alt="" class="st-cimg" src="${base()}${E(e.slice(4))}">`;
  return E(e);
}

/* ================= носители: пластинка, кассета, компакт-диск ================= */
const covUrl = id => id ? `url('${base()}/cover/${encodeURIComponent(id)}')` : 'none';
const hueOf = s => (typeof hue === 'function' ? hue(s || '?') : [...String(s || '?')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7));
// пластинка: бороздки, блик и «яблоко» с обложкой альбома
const tierCls = r => r && r.tier > 0 ? ` tier t${Math.min(6, r.tier)}` : '';
function vinylHtml(r, cls) {
  const lab = r && r.cov ? `background-image:${covUrl(r.cov)}` : `background:hsl(${hueOf(r && r.name)} 60% 45%)`;
  return `<div class="vy ${cls || ''}${tierCls(r)}"><div class="vy-gr"></div><div class="vy-lab" style="${lab}"></div><div class="vy-hole"></div><div class="vy-sh"></div></div>`;
}
// компакт-диск: радужная поверхность и печать обложкой
function cdHtml(r, cls) {
  const lab = r && r.cov ? `background-image:${covUrl(r.cov)}` : `background:hsl(${hueOf(r && r.name)} 55% 50%)`;
  return `<div class="cdk ${cls || ''}${tierCls(r)}"><div class="cd-print" style="${lab}"></div><div class="cd-rb"></div><div class="cd-hub"></div></div>`;
}
// кассета: корпус, наклейка с обложкой и окошко с катушками
function cassHtml(r, cls, col) {
  const lab = r && r.cov ? `background-image:${covUrl(r.cov)}` : `background:hsl(${hueOf(r && r.name)} 55% 50%)`;
  const name = r ? E(r.name) : '';
  return `<div class="kc ${cls || ''}${tierCls(r)}" style="--cs:${col || '#2a2730'}"><div class="kc-lab"><i style="${lab}"></i><b>${name}</b></div>
    <div class="kc-win"><div class="kc-reel l"><s></s></div><div class="kc-tape"></div><div class="kc-reel r"><s></s></div></div>
    <div class="kc-bot"><i></i><i></i><i></i><i></i></div></div>`;
}

/* ================= проигрыватели ================= */
// Каждый проигрыватель собирается в своей системе координат: (0,0,0) — задний левый угол на поверхности тумбы,
// X вправо, Y вниз (вверх — отрицательный), Z к зрителю. size = [ширина, высота, глубина].
// slot — куда ставится носитель (для анимации и кота), html(model, color) — разметка.
const PLAYERS = {
  vinyl: {
    name: 'Виниловый проигрыватель', icon: '💿',
    models: {
      classic: { name: 'Классика', colors: [['Чёрный', '#232127'], ['Орех', '#7a4c2a'], ['Белый', '#e9e5dc'], ['Серебро', '#a9adb5']] },
      suitcase: { name: 'Чемоданчик', colors: [['Бирюза', '#2f9c95'], ['Красный', '#b8323e'], ['Коричневый', '#6b4429'], ['Чёрный', '#26232a'], ['Мятный', '#9fd8c0']] },
      modern: { name: 'Минимализм', colors: [['Красный', '#d33a2c'], ['Белый', '#f1efe9'], ['Чёрный', '#1d1b20'], ['Жёлтый', '#f2c232'], ['Синий', '#2f5fb5']] }
    }
  },
  cassette: {
    name: 'Кассетный бумбокс', icon: '📼',
    models: {
      boombox: { name: 'Бумбокс 80-х', colors: [['Серебро', '#b9bdc4'], ['Чёрный', '#2a282e'], ['Красный', '#c0392b'], ['Белый', '#ecebe6']] },
      compact: { name: 'Компактный', colors: [['Мятный', '#9fd8c0'], ['Розовый', '#f4a9c0'], ['Жёлтый', '#f2c94c'], ['Голубой', '#8fc3ea'], ['Графит', '#3b3a40']] }
    }
  },
  cd: {
    name: 'CD-плеер', icon: '💽',
    models: {
      wall: { name: 'Квадратный с кнопкой-шнурком', colors: [['Белый', '#f2f0ea'], ['Чёрный', '#26242a'], ['Розовый', '#f2b8c6'], ['Шалфей', '#a9bfa2']] },
      top: { name: 'Настольный с прозрачной крышкой', colors: [['Дерево', '#9a6a3f'], ['Белый', '#efede6'], ['Чёрный', '#25232a']] },
      discman: { name: 'Плеер-дискмен', colors: [['Серебро', '#c4c8cf'], ['Синий', '#3d6fc2'], ['Прозрачный', '#9ab0c8']] }
    }
  }
};
const KINDS = Object.keys(PLAYERS);
const MEDIA_NAME = { vinyl: 'Пластинка', cassette: 'Кассета', cd: 'Диск' };

// Возвращает { w, h, d, html, slot: {x, y, z, r}, arm } для текущей модели. y=0 — поверхность тумбы.
function playerSpec(kind, model, color, rec) {
  const c = color, dk = shade(c, .78), lt = tint(c, .25);
  if (kind === 'vinyl') {
    if (model === 'suitcase') {
      const w = 560, h = 96, d = 400, lid = '#f4ecd8';
      const leather = `background:${c} radial-gradient(circle at 30% 20%, rgba(255,255,255,.12), transparent 60%);box-shadow:inset 0 0 0 4px ${dk}`;
      const front = `<div class="sc-grill l"></div><div class="sc-grill r"></div><div class="sc-latch l"></div><div class="sc-latch r"></div><div class="sc-knob">${''}</div>`;
      const deck = `<div class="deck" style="left:14px;top:14px;width:${w - 28}px;height:${d - 28}px;background:linear-gradient(135deg,#d9d4c8,#b9b2a3)">
        <div class="knobs"><i></i><i></i><b>33 · 45 · 78</b></div></div>`;
      const lidBox = `<div class="lid sc-lid" style="width:${w}px;height:${d}px">${box(w, 30, d, { all: leather, top: `background:${lid};box-shadow:inset 0 0 0 10px ${dk}`, html: { top: '<div class="sc-lining"></div>' } }, '', 'transform:translateZ(0)')}</div>`;
      return { w, h, d, html: box(w, h, d, { all: leather, html: { front, top: deck + lidBox } }, 'vy-suit', '', deck3(w, d, `<div class="pl-pos" style="left:40px;top:38px">${puck(152, 10, '#2a2a2e', '#8d8f96', 'platter', 30, `<div class="mat"></div><div class="media-slot"></div><div class="spindle"></div>`)}</div>
        ${tonearm(444, 84, 225, '#d8d8de')}${startStop(w, d, c)}`)), slot: { x: 40 + 152, y: -h - 10, z: 38 + 152, r: 152 }, arm: { px: 444, py: 84, len: 225, cx: 192, cy: 190 } };
    }
    if (model === 'modern') {
      const w = 520, h = 44, d = 380;
      const top = `<div class="pbrand">● MODERN</div>`;
    const dk3 = deck3(w, d, `<div class="pl-pos" style="left:30px;top:30px">${puck(150, 18, 'rgba(240,245,255,.35)', 'rgba(220,230,255,.55)', 'platter acryl', 32, `<div class="media-slot"></div><div class="spindle"></div>`)}</div>
        ${tonearm(420, 64, 240, '#1c1c20', true)}<div class="motor" style="left:28px;top:300px">${puck(22, 30, '#c9ccd3', '#9a9da5', '', 16)}</div>${startStop(w, d, c)}`);
      return { w, h, d, html: box(w, h, d, { all: `background:${c}`, top: `background:linear-gradient(135deg, ${lt}, ${c})`, html: { top, front: '<div class="mod-led"></div>' } }, 'vy-mod', '', dk3)
        + [[30, 40], [470, 40], [250, 340]].map(([x, z]) => `<div class="foot" style="left:${x}px;transform:translate3d(0,0,${z}px)"></div>`).join(''), slot: { x: 30 + 150, y: -h - 18, z: 30 + 150, r: 150 }, arm: { px: 420, py: 64, len: 240, cx: 180, cy: 180 } };
    }
    // классика
    const w = 540, h = 66, d = 380;
    const top = `<div class="btns"><i class="b33">33</i><i class="b45">45</i></div><div class="pl-well" style="left:24px;top:24px"></div>`;
    const dk3 = deck3(w, d, `<div class="pl-pos" style="left:30px;top:30px">${puck(152, 16, '#1a1a1d', `linear-gradient(90deg,#9a9ca3,#e3e5ea,#9a9ca3)`, 'platter', 32, `<div class="mat"></div><div class="media-slot"></div><div class="spindle"></div>`)}</div>
      ${tonearm(450, 68, 250, '#cfd1d7')}${startStop(w, d, c)}`);
    const front = `<div class="cl-front"><span class="cl-led"></span><span class="cl-brand">AUDIO · 33⅓</span></div>`;
    const lid = `<div class="lid3" style="width:${w}px;height:${d}px">${box(w, d, 52, { all: 'background:rgba(190,210,230,.10);border:1px solid rgba(220,235,255,.35)', back: 1, bottom: 1, top: 'background:linear-gradient(135deg,rgba(255,255,255,.22),rgba(200,220,240,.06) 40%,rgba(255,255,255,.14))' }, 'lid3-b', '')}</div>`;
    return { w, h, d, html: box(w, h, d, { all: `background:${c}`, top: `background:linear-gradient(160deg, ${lt}, ${c} 60%)`, front: `background:linear-gradient(${lt}, ${dk})`, html: { top, front } }, 'vy-cl', '', dk3), slot: { x: 30 + 152, y: -h - 16, z: 30 + 152, r: 152 }, arm: { px: 450, py: 68, len: 250, cx: 182, cy: 182 } };
  }
  if (kind === 'cassette') {
    if (model === 'compact') {
      const w = 500, h = 250, d = 120;
      const front = `<div class="bb-sp one"><i></i></div><div class="bb-door small"><div class="media-slot"></div><div class="bb-glass"></div></div>
        <div class="bb-vu small"><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="bb-dial small"><i></i><span class="pl-mq"><b>FM 88 · 108</b></span></div>`;
      const top = '<div class="bb-slot-top small"></div>';
      const keys3 = deck3(w, d, bbKeys(150, 30, 34, c));
      return { w, h, d, html: box(w, h, d, { all: `background:${c};border-radius:6px`, front: `background:linear-gradient(${lt}, ${c} 30%, ${dk});border-radius:22px`, html: { front, top } }, 'bb bb-compact', '', keys3)
        + `<div class="bb-strap" style="--c:${dk}"></div>`, slot: { x: 330, y: -150, z: d, r: 80 }, front: true };
    }
    const w = 720, h = 330, d = 160;
    const front = `<div class="bb-top-strip"><div class="bb-dial"><i></i><span class="pl-mq"><b>FM 88 92 96 100 104 108</b></span></div><div class="bb-vu"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div>
      <div class="bb-sp l"><i></i><b></b></div><div class="bb-sp r"><i></i><b></b></div>
      <div class="bb-door"><div class="media-slot"></div><div class="bb-glass"></div><span>AUTO REVERSE · DOLBY</span></div>
      <div class="bb-eq">${Array.from({ length: 5 }, () => '<i><s></s></i>').join('')}</div>`;
    const top = '<div class="bb-slot-top"></div>';
    const keys3 = deck3(w, d, bbKeys(220, 34, 42, c));
    return { w, h, d, html: box(w, h, d, { all: `background:${c}`, front: `background:linear-gradient(${lt}, ${c} 18%, ${dk})`, html: { front, top } }, 'bb bb-big', '', keys3)
      + `<div class="bb-handle" style="--c:${shade(c, .55)}">${box(16, 60, 16, { all: `background:${shade(c, .55)}` }, '', 'position:absolute;left:150px;top:-60px;transform:translateZ(70px)')}${box(16, 60, 16, { all: `background:${shade(c, .55)}` }, '', 'position:absolute;left:554px;top:-60px;transform:translateZ(70px)')}${box(436, 18, 30, { all: `background:${shade(c, .45)}`, top: `background:${shade(c, .6)}` }, '', 'position:absolute;left:142px;top:-76px;transform:translateZ(63px)')}</div>`
      + `<div class="bb-ant" style="transform:translate3d(640px,-8px,40px) rotateZ(-84deg)"></div>`, slot: { x: 360, y: -150, z: d, r: 95 }, front: true };
  }
  // CD
  if (model === 'top') {
    const w = 470, h = 92, d = 330;
    // на верхней грани только нарисованное углубление; лоток с диском и крышка — объёмные, в слое деки
    const top = `<div class="cd-well" style="left:54px;top:16px;width:296px;height:296px"></div>`;
    const dk3 = deck3(w, d, `<div class="pl-pos" style="left:60px;top:22px">${puck(142, 3, '#141317', '#2a292e', 'tray', 28, `<div class="tray-teeth"></div><div class="media-slot"></div><div class="spindle cd"></div>`)}</div>
      <div class="dome3" style="left:52px;top:14px">${puck(150, 26, 'rgba(200,215,235,.14)', 'rgba(190,205,230,.32)', 'domepk', 28)}</div>`);
    const front = `<div class="cd-disp"><b class="cd-t">--:--</b><span class="pl-mq"><b>CD</b></span></div><div class="cd-btns"><i data-cd="prev">⏮</i><i data-cd="play">⏯</i><i data-cd="next">⏭</i></div><div class="cd-spk l"></div><div class="cd-spk r"></div>`;
    return { w, h, d, html: box(w, h, d, { all: `background:${c}`, top: `background:linear-gradient(135deg, ${lt}, ${c})`, front: `background:linear-gradient(${lt}, ${dk})`, html: { top, front } }, 'cdp cd-top', '', dk3), slot: { x: 60 + 142, y: -h - 4, z: 22 + 142, r: 142 } };
  }
  if (model === 'discman') {
    const w = 340, h = 36, d = 340;
    const top = `<div class="pl-pos" style="left:0;top:0">${puck(170, 4, `radial-gradient(circle, ${lt}, ${c})`, dk, 'dm-body', 30, `<div class="dm-win"><div class="media-slot"></div></div><div class="dm-ring"></div><div class="dm-logo">DISC · ANTI-SKIP</div>`)}</div>`;
    return { w, h, d, html: `<div class="g3" style="position:absolute;left:0;top:${h}px;transform:rotateX(90deg);width:${w}px;height:${d}px">${puck(170, h, c, `linear-gradient(90deg, ${dk}, ${lt}, ${dk})`, 'dm-shell', 32)}</div>`
      + `<div class="g3" style="position:absolute;left:0;top:0;transform:rotateX(90deg);width:${w}px;height:${d}px">${top}</div>`
      + `<div class="dm-cord"></div><div class="dm-phones">${(window.RoomCat && typeof RoomCat.headphones === 'function' && RoomCat.headphones(state.cdPh || '', 150)) || sv(150, 120, `<path d="M20 90 V60 A55 55 0 0 1 130 60 V90" fill="none" stroke="#222" stroke-width="9"/><rect x="6" y="70" width="30" height="44" rx="12" fill="#e94560" ${SL}/><rect x="114" y="70" width="30" height="44" rx="12" fill="#e94560" ${SL}/>`)}</div>`,
      slot: { x: 170, y: -h - 6, z: 170, r: 120 } };
  }
  // квадратный «со шнурком», на подставке
  const w = 400, h = 426, d = 66;
  const front = `<div class="cw-grill"></div><div class="cw-win"><div class="media-slot"></div><div class="cw-glass"></div></div><div class="cw-logo">CD</div>`;
  return { w, h, d, html: box(w, 400, d, { all: `background:${c};border-radius:4px`, front: `background:linear-gradient(145deg, ${lt}, ${c} 50%, ${dk})`, html: { front } }, 'cdp cd-wall')
    + box(120, 26, 90, { all: `background:${dk}` }, 'cw-stand', `position:absolute;left:140px;top:400px;transform:translateZ(-12px)`)
    + `<div class="cw-cord" style="transform:translate3d(372px,330px,${d + 2}px)"><i></i><b></b></div>`, front: true };
}
// тонарм: стойка, трубка, головка; угол поворота задаётся через --arm
// Деку проигрывателя (диск и тонарм) рисуем отдельным слоем поверх верхней грани, а не внутри неё:
// грань с overflow:hidden «сплющивает» всё внутри, и диск с тонармом становились плоскими картинками.
// Объёмные кнопки START / STOP на деке: нажимаются и работают
function startStop(w, d, c) {
  const k = (cls, t, x, col) => `<div class="vb ${cls}" data-pbtn="${cls}" style="left:${x}px;top:${d - 40}px"><i class="vb-led"></i>${box(64, 26, 9, { all: `background:${shade(col, .6)}`, front: `background:linear-gradient(${tint(col, .15)}, ${shade(col, .85)})`, html: { front: `<b>${t}</b>` } }, '', '')}</div>`;
  return k('start', 'START', 26, '#3d4a40') + k('stop', 'STOP', 100, '#3a3a40');
}
// Клавиши магнитофона сверху: объёмные, нажимаются и работают (запись, назад, play, вперёд, стоп, открыть крышку)
function bbKeys(x0, y0, kw, c) {
  return ['⏮', '⏪', '⏯', '⏩', '⏹', '⏭'].map((k, i) => `<div class="bk" data-key="${i}" style="left:${x0 + i * (kw + 6)}px;top:${y0}px;width:${kw}px;height:58px">${box(kw, 58, 14, { all: 'background:linear-gradient(#9a9ca3,#6d7078)', front: `background:linear-gradient(#f0f0f3,#b5b7be)${i === 0 ? ';color:#c33' : ''}`, html: { front: `<b>${k}</b>` } }, '', '')}</div>`).join('');
}
function deck3(w, d, html) { return `<div class="deck3" style="width:${w}px;height:${d}px">${html}</div>`; }
// Объёмный тонарм: основание, стойка, трубка с противовесом и головкой. Поворот (yaw) и подъём (lift) — из JS.
const TA_H = 28;
function tonearm(x, y, len, col, straight) {
  const metal = `background:linear-gradient(90deg,#8f9299,${col},#8f9299)`;
  return `<div class="ta" style="left:${x}px;top:${y}px;--len:${len}px">
    <div class="ta-base" style="left:-26px;top:-26px">${puck(26, 8, `radial-gradient(circle,#555,#222)`, '#2a2a2e', '', 14)}</div>
    <div class="ta-post" style="left:-9px;top:-9px;transform:translateZ(8px)">${puck(9, TA_H - 8, `radial-gradient(circle,#eee,${col})`, '#9a9da5', '', 10)}</div>
    <div class="ta-yaw" style="transform:translateZ(${TA_H}px)"><div class="ta-lift">
      ${box(7, len + 46, 7, { all: metal, top: `background:linear-gradient(${col},#fff,${col})`, back: metal, bottom: metal }, 'ta-tube' + (straight ? ' st' : ''), `left:-3.5px;top:-46px;transform:translateZ(-3.5px)`)}
      ${box(18, 22, 18, { all: 'background:linear-gradient(90deg,#55585f,#a9acb3,#55585f)', top: 'background:radial-gradient(circle at 40% 40%,#c9ccd3,#6d7078)', back: 'background:#55585f', bottom: 'background:#55585f' }, 'ta-cw', 'left:-9px;top:-60px;transform:translateZ(-9px)')}
      <div class="ta-head" style="left:-11px;top:${len - 34}px">
        ${box(22, 40, 5, { all: 'background:#1d1d21', top: 'background:linear-gradient(#2b2b30,#111)', back: 'background:#18181b', bottom: 'background:#18181b' }, '', 'transform:translateZ(-1px)')}
        ${box(12, 16, 9, { all: 'background:#c8a030', front: 'background:#e8c050', back: 'background:#a8862a', bottom: 'background:#a8862a' }, 'ta-cart', 'left:5px;top:18px;transform:translateZ(-9px)')}
        <div class="ta-lever" style="transform:translateZ(5px)"></div>
      </div>
    </div></div>
    <div class="ta-rest" style="left:-5px;top:${len - 70}px">${puck(5, TA_H - 2, '#333', '#555', '', 8)}</div>
  </div>`;
}
// угол поворота, при котором игла на радиусе r от центра диска (cx, cy)
function armAngle(g, r) {
  const dist = a => Math.hypot(g.px - g.len * Math.sin(a) - g.cx, g.py + g.len * Math.cos(a) - g.cy);
  let lo = 0, hi = 1.2;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (dist(m) > r) lo = m; else hi = m; }
  return (lo + hi) / 2 * 180 / Math.PI;
}
function armHtml(x, y, len, col, straight) {
  return `<div class="arm-base" style="left:${x - 26}px;top:${y - 26}px">${puck(26, 26, `radial-gradient(circle,#eee,${col})`, '#7d8088', '', 18,
    `<div class="arm" style="--len:${len}px;--col:${col}"><div class="arm-tube${straight ? ' st' : ''}"></div><div class="arm-head"></div><div class="arm-cw"></div></div>`)}</div>
    <div class="arm-rest" style="left:${x + 10}px;top:${y + len - 60}px"></div>`;
}

/* ================= состояние уголка ================= */
const WALLS = {
  brick: 'Кирпич', whitebrick: 'Белый кирпич', grey: 'Серая стена', beige: 'Тёплая штукатурка',
  sage: 'Шалфей', navy: 'Тёмно-синяя', panels: 'Деревянные панели', foam: 'Студия'
};
const MATS = { oak: 'Светлое дерево', walnut: 'Орех', black: 'Чёрный металл', white: 'Белые', steel: 'Сталь' };
const ARRS = { mix: 'Вперемешку', face: 'Ровно в ряд', over: 'Внахлёст', lean: 'С наклоном' };
const CATS = { ginger: 'Рыжий', black: 'Чёрный', grey: 'Серый', white: 'Белый', none: 'Без кота' };
const LIGHTS = { auto: 'Как на улице', day: '☀️ День', evening: '🌆 Вечер', night: '🌙 Ночь' };
const SHELF_N = 2, SHELF_MAX = 12;

function defaultState() {
  return {
    v: 3, kind: 'vinyl', model: { vinyl: 'classic', cassette: 'boombox', cd: 'wall' }, color: { vinyl: 0, cassette: 0, cd: 0 },
    wall: 'brick', mat: 'oak', arr: 'mix', shelves: [[], []], hero: null, window: true, cat: 'ginger', light: 'auto',
    last: null, stickers: [], albumSt: {}, photos: [], fmt: {}, libFmt: 'auto'
  };
}
function fixState(s) {
  const d = defaultState();
  if (!s || typeof s !== 'object') return d;
  // старые версии «Комнаты» (вся комната): берём наклейки, фото, стикеры на обложках и «легендарный» альбом
  if (!s.v || s.v < 3) {
    const n = defaultState();
    n.photos = Array.isArray(s.photos) ? s.photos.filter(u => typeof u === 'string').slice(0, 60) : [];
    n.albumSt = s.albumSt && typeof s.albumSt === 'object' ? s.albumSt : {};
    const lux = (s.items || []).find(i => i && i.t === 'shelfLux' && i.o && Array.isArray(i.o.recs) && i.o.recs[0]);
    if (lux) n.hero = lux.o.recs[0];
    let i = 0;
    for (const o of (s.stickers || []).slice(0, 40)) {
      if (!o || typeof o.e !== 'string') continue;
      n.stickers.push({ u: uid(), e: o.e, x: 1420 + (i % 3) * 60, y: 120 + Math.floor(i / 3) * 90, w: Math.min(140, o.w || 90), h: Math.min(140, o.h || 90), r: o.r || 0 });
      i++;
    }
    return n;
  }
  for (const k in d) if (s[k] === undefined) s[k] = d[k];
  if (!PLAYERS[s.kind]) s.kind = 'vinyl';
  for (const k of KINDS) {
    if (!s.model || !PLAYERS[k].models[s.model[k]]) { s.model = Object.assign({}, d.model, s.model); if (!PLAYERS[k].models[s.model[k]]) s.model[k] = d.model[k]; }
    s.color = Object.assign({}, d.color, s.color);
  }
  if (!WALLS[s.wall]) s.wall = d.wall;
  if (!MATS[s.mat]) s.mat = d.mat;
  if (!ARRS[s.arr]) s.arr = d.arr;
  if (typeof s.cat !== 'string') s.cat = d.cat;
  if (!LIGHTS[s.light]) s.light = 'auto';
  if (!Array.isArray(s.shelves)) s.shelves = [[], []];
  while (s.shelves.length < SHELF_N) s.shelves.push([]);
  s.shelves = s.shelves.slice(0, SHELF_N).map(a => (Array.isArray(a) ? a : []).filter(k => typeof k === 'string').slice(0, SHELF_MAX));
  if (!Array.isArray(s.stickers)) s.stickers = [];
  s.stickers = s.stickers.filter(o => o && typeof o.e === 'string' && isFinite(o.x) && isFinite(o.y));
  for (const o of s.stickers) { const k = Math.min(1, 300 / Math.max(o.w || 90, o.h || 90)); if (k < 1) { o.w = Math.round(o.w * k); o.h = Math.round(o.h * k); } }
  if (!s.albumSt || typeof s.albumSt !== 'object') s.albumSt = {};
  if (!s.pose || typeof s.pose !== 'object') s.pose = {};
  // зазор перед альбомом на полке (px): альбом стоит там, куда его поставили, а не прижат влево
  if (!s.gap || typeof s.gap !== 'object') s.gap = {};
  for (const k in s.gap) if (!(s.gap[k] > 0) || !isFinite(s.gap[k])) delete s.gap[k]; else s.gap[k] = Math.min(900, Math.round(s.gap[k]));
  if (!Array.isArray(s.surfSt)) s.surfSt = [];
  for (const o of s.surfSt) if (o && o.sz > 220) o.sz = 220;
  if (!s.fmt || typeof s.fmt !== 'object') s.fmt = {};
  if (s.libFmt !== 'auto' && !PLAYERS[s.libFmt]) s.libFmt = 'auto';
  if (!Array.isArray(s.photos)) s.photos = [];
  return s;
}
let state = defaultState(), loaded = false, dirty = false, saveT = 0;
async function loadState() {
  let s = null;
  try { const r = await fetch(base() + '/api/room', { cache: 'no-store' }); s = await r.json(); } catch (e) {}
  const wasOld = s && Object.keys(s).length && (!s.v || s.v < 3);
  state = fixState(s && Object.keys(s).length ? s : null);
  loaded = true;
  if (wasOld) save();
}
function save() { dirty = true; clearTimeout(saveT); saveT = setTimeout(flush, 700); }
async function flush() {
  if (!dirty) return;
  dirty = false; clearTimeout(saveT);
  try {
    const r = await fetch(base() + '/api/room', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state) });
    if (!r.ok) throw 0;
  } catch (e) { dirty = true; }
}
const fmtOf = k => (state.fmt && PLAYERS[state.fmt[k]] ? state.fmt[k] : state.kind);
const curModel = () => state.model[state.kind];
const curColor = () => { const cs = PLAYERS[state.kind].models[curModel()].colors; return cs[(state.color[state.kind] || 0) % cs.length][1]; };
function onShelves(k) { return state.hero === k || state.shelves.some(a => a.includes(k)); }
function removeEverywhere(k) { state.shelves.forEach((a, si) => { const i = a.indexOf(k); if (i >= 0) shelfRemove(si, i); }); if (state.gap) delete state.gap[k]; state.shelves = state.shelves.map(a => a.filter(x => x !== k)); if (state.hero === k) state.hero = null; }

/* ================= сцена ================= */
// Мир 1600×900. Стена — плоскость z=0, поэтому её точки на экране совпадают с координатами (удобно таскать наклейки).
const CAB = { x: 370, y: 640, w: 860, h: 330, d: 440 };
const SHELVES = [{ x: 600, y: 185, w: 960 }, { x: 600, y: 382, w: 960 }];   // Денис: длиннее вправо, над компьютером (было 780)
const SHELF_D = 150;
const HERO = { x: 362, y: 150, s: 225 };
const WIN = { x: -110, y: 50, w: 470, h: 470 };
const MAT = {
  oak: { top: '#d9b07a', front: '#c99a62', side: '#b5844e', edge: '#e8c693' },
  walnut: { top: '#7a5033', front: '#6a4329', side: '#573620', edge: '#8d6040' },
  black: { top: '#2c2b30', front: '#232227', side: '#1b1a1f', edge: '#46454c' },
  white: { top: '#f1efea', front: '#e4e1da', side: '#d3cfc6', edge: '#ffffff' },
  steel: { top: '#b9bec6', front: '#a3a9b2', side: '#8d939c', edge: '#d8dde4' }
};
const CAT_COL = { ginger: ['#f2994a', '#d9762b', '#fff1e0'], black: ['#2b2830', '#1a181e', '#4a4552'], grey: ['#9aa0ab', '#7a808b', '#e6e8ec'], white: ['#f4f1ea', '#d9d3c7', '#fff'] };
// размеры носителя на полке: ширина, высота, толщина
const MEDIA_SIZE = { vinyl: [150, 150, 7], cassette: [138, 88, 20], cd: [128, 114, 11] };

let root = null, view = null, stage = null, world = null, fx = null, built = false, visible = false;
let elPlayer = null, elCat = null, elWin = null, elStk = null, elShelves = [], elHero = null;
let fitK = 1, fitX = 0, fitY = 0;

function face3(r, w, h, extra) { // лицевая сторона обложки с картинкой, буквой и стикерами
  const hh = hueOf(r && r.name);
  const img = r && r.cov ? `<i class="cv-img" style="background-image:${covUrl(r.cov)}"></i>` : '';
  const sts = r ? (state.albumSt[r.k] || []).slice(0, 12).map(s => `<span class="mini" style="left:${s.x * 100}%;top:${s.y * 100}%${s.s ? `;font-size:${(s.s * (w || 150) * .8).toFixed(1)}px;--ms:${(s.s * (w || 150)).toFixed(1)}px` : ''}">${stickerFace(s.e, true)}</span>`).join('') : '';
  return `<div class="cv" style="--h:${hh}"><b>${E(((r && r.name) || '?')[0].toUpperCase())}</b>${img}${sts}${extra || ''}</div>`;
}
function spine3(r, kind) {
  const hh = hueOf(r && r.name);
  return `<div class="sp sp-${kind}" style="--h:${hh}"><span>${E(r ? r.name : '')}</span></div>`;
}
const keyHash = k => { let h = 7; for (const c of String(k)) h = (h * 31 + c.charCodeAt(0)) % 9973; return h / 9973; };

function build() {
  root = document.getElementById('room');
  if (!root) { root = document.createElement('div'); root.id = 'room'; document.body.appendChild(root); }
  root.hidden = true;
  root.innerHTML = `<div class="rm-view"><div class="rm-stage"><div class="rm-world"></div><div class="rm-fx"><canvas class="fx-c" width="500" height="325"></canvas></div></div></div>
    <div class="rm-bar"></div><button class="rm-bar-tab" title="Esc"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10l5 5 5-5"/></svg><span>Esc</span></button><div class="rm-pan" hidden></div><div class="rm-drag" hidden></div><div class="rm-tip" hidden></div>`;
  view = root.querySelector('.rm-view'); stage = root.querySelector('.rm-stage'); world = root.querySelector('.rm-world'); fx = root.querySelector('.rm-fx');
  built = true;
  bindScene();
  renderBar();
  window.addEventListener('resize', () => { if (visible) fit(); });
  try { new ResizeObserver(() => { if (visible) fit(); }).observe(view); } catch (e) {}
}
let VW = 1, VH = 1, VTOP = 0;   // размер сцены: читается только здесь (resize), а не каждый кадр — чтение clientWidth в кадре пересчитывало стили всей комнаты
// перезапуск CSS-анимации без принудительного пересчёта (раньше void offsetWidth пересчитывал всю сцену: фриз на play/pause)
function replay(el, cls, ms) { if (!el) return; el.classList.remove(cls); requestAnimationFrame(() => requestAnimationFrame(() => { el.classList.add(cls); if (ms) setTimeout(() => el.classList.remove(cls), ms); })); }
function fit() {
  if (!view) return;
  const W = view.clientWidth || 1, H = view.clientHeight || 1; VW = W; VH = H; VTOP = view.getBoundingClientRect().top;
  // камера смотрит на проигрыватель: края сцены (окно, пол) могут уходить за экран
  if (W < H) { fitK = Math.min(W / 860, H / 820); fitX = W / 2 - 800 * fitK; fitY = H / 2 - 440 * fitK; }
  else { fitK = Math.min(W / 1640, H / 860); fitX = W / 2 - 930 * fitK; fitY = H / 2 - 440 * fitK; }
  applyCam();
}
let camX = 0, camApplied = -1;
function camStep(dt) {
  const want = CON.a > .05 ? 1 : 0;
  camX = lowfx() ? want : lerp(camX, want, 1 - Math.exp(-dt * 1.6));
  if (Math.abs(camX - camApplied) > .002) { camApplied = camX; applyCam(); }
}
function applyCam() { if (stage) stage.style.transform = `translate(${fitX + camX * 230 * fitK}px,${fitY}px) scale(${fitK})`; }
// экран → координаты мира на плоскости стены
function toWorld(cx, cy) { const r = view.getBoundingClientRect(); return [(cx - r.left - fitX - camX * 230 * fitK) / fitK, (cy - r.top - fitY) / fitK]; }

function renderAll() {
  if (!built) return;
  const m = MAT[state.mat];
  world.style.setProperty('--m-top', m.top); world.style.setProperty('--m-front', m.front); world.style.setProperty('--m-side', m.side); world.style.setProperty('--m-edge', m.edge);
  root.dataset.wall = state.wall; root.dataset.kind = state.kind; root.dataset.mat = state.mat;
  applyTextures();
  const plane = (x, y, z, w, h, cls, inner, rot) => `<div class="g3 ${cls}" style="width:${w}px;height:${h}px;transform:translate3d(${x}px,${y}px,${z}px) ${rot || ''}">${inner || ''}</div>`;
  let h = '';
  h += `<div class="rm-wall"></div>`;
  h += plane(-900, 970, 0, 3400, 900, 'rm-floor', '', 'rotateX(90deg)');
  if (state.window) h += windowHtml();
  else h += posterHtml();
  h += `<div class="rm-hero" style="transform:translate3d(${HERO.x}px,${HERO.y}px,0)"></div>`;
  h += SHELVES.map((s, i) => `<div class="sh-shadow" style="left:${s.x - 10}px;top:${s.y + 10}px;width:${s.w + 20}px"></div><div class="rm-shz" data-sh="${i}" style="left:${s.x}px;top:${s.y - 175}px;width:${s.w}px;height:195px"></div>
    <div class="rm-shelf g3" data-sh="${i}" style="transform:translate3d(${s.x}px,${s.y}px,0)">${box(s.w, 16, SHELF_D, {
      top: 'background:var(--m-top)', front: 'background:var(--m-front)', left: 'background:var(--m-side)', right: 'background:var(--m-side)', bottom: 'background:var(--m-side)',
      html: { front: '<i class="led"></i>' }, noback: true })}
      ${[40, s.w - 64].map(x => `<div class="brk" style="transform:translate3d(${x}px,16px,0)">${box(24, 40, 70, { all: 'background:var(--m-side)', front: 'background:var(--m-front)', noback: true })}</div>`).join('')}
      <div class="items g3"></div></div>`).join('');
  h += `<div class="fairy" style="transform:translate3d(${SHELVES[0].x}px,${SHELVES[0].y + 14}px,${SHELF_D + 2}px)">${fairyHtml(SHELVES[0].w)}</div>`;
  h += `<div class="g3 rm-clock" style="transform:translate3d(1572px,66px,0)">${puck(46, 12, '#f6f1e6', 'linear-gradient(90deg,#3a2a22,#6a4a3a,#3a2a22)', 'clk', 24, '<div class="clk-face"><i class="h"></i><i class="m"></i><i class="s"></i><b></b></div>')}</div>`;
  h += `<div class="dust" style="transform:translate3d(${CAB.x + 690}px,${CAB.y - 330}px,140px)">${'<i></i>'.repeat(lowfx() ? 0 : 12)}</div>`;
  h += `<div class="rm-stk g3"></div>`;
  h += `<div class="rm-cab g3" style="transform:translate3d(${CAB.x}px,${CAB.y}px,0)">${box(CAB.w, CAB.h, CAB.d, {
    top: 'background:var(--m-top)', front: 'background:var(--m-front)', left: 'background:var(--m-side)', right: 'background:var(--m-side)',
    html: { front: cabFront() }, noback: true, nobottom: true })}</div>`;
  h += propsHtml();
  h += `<div class="g3 pl-shadow" style="transform:translate3d(${CAB.x + 60}px,${CAB.y - 1}px,0) rotateX(90deg)"></div>`;
  h += `<div class="rm-pl g3"></div>`;
  h += `<div class="rm-cat" hidden></div>`;
  world.innerHTML = h;
  elWin = world.querySelector('.rm-win canvas'); elStk = world.querySelector('.rm-stk');
  elShelves = [...world.querySelectorAll('.rm-shelf')]; elHero = world.querySelector('.rm-hero');
  elPlayer = world.querySelector('.rm-pl'); elCat = world.querySelector('.rm-cat');
  if (elWin) WX.c = elWin.getContext('2d'), WX.drawn = 0;
  renderShelves(); renderHero(); renderPlayer(); renderStickers(); renderCat();
  window.RoomSurfaces = [
    ...SHELVES.map((s, i) => ({ id: 'shelf' + i, x: s.x, y: s.y, z0: 0, z1: SHELF_D, w: s.w, used: shelfLayout(i).end, albums: albSpans(i) })),
    { id: 'sill', x: WIN.x - 30, y: WIN.y + WIN.h + 18, z0: 0, z1: 110, w: WIN.w + 60, used: 0 },
    { id: 'cab', x: CAB.x, y: CAB.y, z0: 0, z1: CAB.d, w: CAB.w, used: 0 }
  ];
  emit('room-render', roomCtx());
  renderSurfSt();
}
function emit(n, d) { try { window.dispatchEvent(new CustomEvent(n, { detail: d })); } catch (e) { console.error(e); } }
function roomCtx() {
  return { root, world, stage, state, save, toWorld, SHELVES, SHELF_D, CAB, WIN, HERO, surfaces: window.RoomSurfaces,
    shelfEnds: SHELVES.map((s, i) => shelfLayout(i).end), lowfx: lowfx(), sfx, player: () => CATH.player(), cat: CAT };
}
// тумба как стеллаж: слева и справа дверцы, в середине открытая ниша с пластинками
function cabFront() {
  let rec = '', x = 10;
  const hs = [12, 200, 340, 28, 270, 48, 190, 0, 300, 120, 220, 160, 30, 250, 80, 330, 140, 10, 210, 280];
  for (let i = 0; x < 262; i++) { const w = 8 + (i * 7) % 6, h = hs[i % hs.length]; const lean = x > 236 ? 12 : 0; rec += `<i style="left:${x}px;width:${w}px;background:hsl(${h} ${35 + (i * 13) % 30}% ${22 + (i * 11) % 26}%);transform:rotate(${lean}deg)"></i>`; x += w + 1; }
  return `<div class="cab-front"><div class="door l"><s></s></div><div class="cubby"><div class="cub-in">${rec}</div></div><div class="door r"><s></s></div></div>`;
}
// гирлянда — canvas: SVG-лампочки с CSS-анимацией заставляли пересчитывать стили всей страницы каждый кадр
function fairyHtml(w) { return `<canvas class="fairy-c" width="${w + 12}" height="48" style="width:${w + 12}px;height:48px;margin-left:-6px"></canvas>`; }
const FAIRY = { t: 0, n: 16, sag: 26, cols: ['#ffd36b', '#ff7a8a', '#7ad8ff', '#b7ff8a'] };
function fairyStep(now) {
  let c = FAIRY.c; if (!c || !c.isConnected) c = FAIRY.c = world && world.querySelector('.fairy-c'); if (!c) return;
  const low = lowfx();
  if (c._ok && (low || now - FAIRY.t < 66)) return;
  FAIRY.t = now; c._ok = 1;
  const g = c.getContext('2d'), w = c.width - 12, { n, sag } = FAIRY, per = isPlaying() ? 1100 : 2600;
  g.clearRect(0, 0, c.width, c.height);
  g.save(); g.translate(6, 0);
  g.strokeStyle = '#2a2520'; g.lineWidth = 2; g.beginPath();
  for (let i = 0; i <= n; i++) { const x = i / n * w, y = Math.sin(i / n * Math.PI * 4) ** 2 * sag; i ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.stroke();
  for (let i = 0; i <= n; i++) {
    const x = i / n * w, y = Math.sin(i / n * Math.PI * 4) ** 2 * sag + 5;
    const ph = ((now + i * 370) % per) / per, a = low ? 1 : 1 - .65 * (.5 - .5 * Math.cos(ph * Math.PI * 2));
    g.globalAlpha = a * .35; g.fillStyle = FAIRY.cols[i % 4]; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill();
    g.globalAlpha = a; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
  }
  g.restore(); g.globalAlpha = 1;
}
function windowHtml() {
  const { x, y, w, h } = WIN;
  return `<div class="rm-win g3" style="transform:translate3d(${x}px,${y}px,0)">
    <canvas width="${w}" height="${h}" style="width:${w}px;height:${h}px"></canvas>
    <div class="win-glass"></div>
    ${box(w + 28, 22, 30, { all: 'background:#efe9df', front: 'background:#f7f2ea' }, 'wf', 'position:absolute;left:-14px;top:-18px')}
    ${box(w + 28, 22, 30, { all: 'background:#efe9df', front: 'background:#f7f2ea' }, 'wf', `position:absolute;left:-14px;top:${h - 4}px`)}
    ${box(22, h, 30, { all: 'background:#efe9df', front: 'background:#f7f2ea' }, 'wf', `position:absolute;left:${w - 8}px;top:0`)}
    ${box(14, h, 18, { all: 'background:#e6dfd3', front: 'background:#f1ebe2' }, 'wf', `position:absolute;left:${w / 2 + 60}px;top:0`)}
    ${box(w, 12, 18, { all: 'background:#e6dfd3', front: 'background:#f1ebe2' }, 'wf', `position:absolute;left:0;top:${h * .42}px`)}
    ${box(w + 60, 16, 110, { all: 'background:#e3dccf', top: 'background:#f4efe6', front: 'background:#ece5da' }, 'sill', `position:absolute;left:-30px;top:${h + 18}px`)}
    <div class="curtain" style="transform:translate3d(-84px,-40px,40px)"></div>
  </div>`;
}
function posterHtml() {
  return `<div class="rm-poster g3" style="transform:translate3d(110px,120px,2px) rotateZ(-2deg)">${sv(230, 320, `<rect x="4" y="4" width="222" height="312" rx="4" fill="#1d1b28" ${SL}/>
    <circle cx="115" cy="130" r="78" fill="#111"/><circle cx="115" cy="130" r="58" fill="none" stroke="#333" stroke-width="2"/><circle cx="115" cy="130" r="40" fill="none" stroke="#333" stroke-width="2"/>
    <circle cx="115" cy="130" r="22" fill="var(--acc,#e94560)"/><circle cx="115" cy="130" r="3" fill="#eee"/>
    <text x="115" y="248" text-anchor="middle" font-family="Impact,Arial Black,sans-serif" font-size="34" fill="#f4f1ea">LISTEN</text>
    <text x="115" y="280" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" letter-spacing="4" fill="#9d97b5">LOUD · SLOW · OFTEN</text>`)}</div>`;
}
function plantSvg(v) {
  if (v === 2) return sv(140, 110, `<path d="M40 70 C30 40 10 40 6 20 C30 24 46 40 52 66 M70 66 C70 30 84 14 100 6 C98 34 86 50 78 68 M90 70 C104 50 120 48 136 44 C126 62 108 72 94 76" fill="#5aa469" ${SL}/>
    <path d="M36 66 H104 L96 106 H44 Z" fill="#d9734e" ${SL}/>`);
  return sv(150, 170, `<path d="M75 110 C60 70 20 70 10 40 C40 40 64 60 74 100 M76 108 C72 60 84 30 110 10 C114 50 96 80 80 110 M78 110 C96 84 124 80 146 70 C132 98 104 110 84 116 M74 112 C60 96 36 100 18 96 C30 112 50 120 70 118" fill="#4f9a62" ${SL}/>
    <path d="M70 60 v50 M100 40 l-20 60" stroke="#3b7a4b" stroke-width="3"/>`);
}
function propsHtml() {
  const top = (x, z, inner, cls, hh) => `<div class="rm-onc ${cls || ''}" style="transform:translate3d(${x}px,${CAB.y - hh}px,${z}px)">${inner}</div>`;
  // лампа: основание, ножка и абажур-барабан
  const lamp = `<div class="g3 lampbase" style="transform:translate3d(${CAB.x + 715}px,${CAB.y}px,110px) rotateX(90deg)">${puck(30, 8, '#c9a46a', '#9b7b48', '', 16)}</div>
    ${box(8, 170, 8, { all: 'background:#b08d58' }, 'lampstem', `position:absolute;transform:translate3d(${CAB.x + 741}px,${CAB.y - 174}px,106px)`)}
    <div class="g3 lampshade" style="transform:translate3d(${CAB.x + 685}px,${CAB.y - 150}px,110px) rotateX(90deg)">${puck(60, 90, 'rgba(255,236,190,.9)', 'linear-gradient(90deg,#f6d9a0,#fff3d6,#f6d9a0)', 'shade', 24)}</div>`;
  const plant = `<div class="g3 pot" style="transform:translate3d(${CAB.x + 30}px,${CAB.y}px,40px) rotateX(90deg)">${puck(36, 70, '#5a3c2a', 'linear-gradient(90deg,#b85c3c,#e28a5f,#b85c3c)', '', 18)}</div>`
    + top(CAB.x - 8, 76, plantSvg(1), 'leaves', 205);
  return (state.lamp === false ? '' : `<div class="rm-lamp">${lamp}</div>`);
}

/* ---- полки ---- */
// Все альбомы на полках смотрят обложкой к тебе, но стоят по-разному: ровно, с наклоном к стене,
// чуть повёрнуты или внахлёст, как в ящике с пластинками.
const ARR_PAT = {
  mix: ['face', 'lean', 'over', 'over', 'tilt', 'face', 'lean', 'over', 'over', 'over', 'tilt', 'face'],
  face: ['face'], over: ['over'], lean: ['lean', 'tilt']
};
const POSES = { face: 'Ровно', lean: 'С наклоном к стене', tilt: 'Набок', over: 'Внахлёст' };
// где на полке стоят альбомы: [[x0,x1],…] в мировых координатах (альбомы теперь можно ставить с промежутками)
function albSpans(si) {
  const s = SHELVES[si], out = [];
  for (const o of shelfLayout(si)) {
    const a = s.x + o.x - 4, b = s.x + o.x + o.W + 4, l = out[out.length - 1];
    if (l && a <= l[1] + 6) l[1] = Math.max(l[1], b); else out.push([a, b]);
  }
  return out;
}
function shelfLayout(si) {
  const keys = state.shelves[si], pat = ARR_PAT[state.arr] || ARR_PAT.mix, out = [];
  let x = 18, run = 0;
  for (let i = 0; i < keys.length; i++) {
    const [W, H, T] = MEDIA_SIZE[fmtOf(keys[i])], j = keyHash(keys[i]);
    const g = state.gap && state.gap[keys[i]]; if (g > 0) { x += g; run = 0; }
    const pose = (state.pose && POSES[state.pose[keys[i]]] && state.pose[keys[i]]) || pat[(i + si * 3) % pat.length];
    if (pose === 'over') {
      // ряд внахлёст: каждый следующий чуть ближе и правее, видно край обложки предыдущего
      if (run) x -= W * .52;
      out.push({ k: keys[i], pose, x, y: -H, z: 12 + run * 12, r: -8 + (j - .5) * 4, W, H, T });
      run++; x += W + 12; continue;
    }
    run = 0;
    if (pose === 'lean') { out.push({ k: keys[i], pose, x, y: -H, z: 46, r: 12 + j * 6, W, H, T }); x += W + 14; continue; }
    if (pose === 'tilt') { out.push({ k: keys[i], pose, x: x + 6, y: -H, z: 20, r: (j < .5 ? -1 : 1) * (4 + j * 4), W, H, T }); x += W + 20; continue; }
    out.push({ k: keys[i], pose: 'face', x, y: -H, z: 18 + j * 10, r: 0, W, H, T }); x += W + 12;
  }
  out.end = x;
  return out;
}
// Носитель на полке: пластинка в конверте (иногда диск выглядывает), кассета в коробке, CD в «джевеле»
function mediaBox(r, kind, W, H, T, j) {
  if (kind === 'vinyl') {
    const peek = j > .45 ? `<div class="sl-disc" style="left:${W * .06}px;top:${-H * (.12 + (j - .45) * .3)}px;width:${W * .88}px;height:${W * .88}px">${vinylHtml(r)}</div>` : '';
    return peek + box(W, H, T, { all: 'background:linear-gradient(90deg,#d8d2c6,#ece7dd)', html: { front: face3(r, W, H, '<i class="sl-wear"></i>') } }, 'm-vinyl');
  }
  if (kind === 'cd') return box(W, H, T, { all: 'background:rgba(30,30,36,.85)', html: { front: face3(r, W, H, '<i class="jc-hinge"></i><i class="jc-shine"></i>') } }, 'm-cd');
  return box(W, H, T, { all: 'background:rgba(40,38,46,.9)', html: { front: face3(r, W, H, `<i class="kc-jc"><b>${E(r.name || '')}</b></i><i class="jc-shine"></i>`) } }, 'm-cassette');
}
function itemHtml(it, si, i) {
  const r = rec(it.k) || { k: it.k, name: '?', sub: '', ids: [] };
  const kind = fmtOf(it.k), [W, H, T] = MEDIA_SIZE[kind], j = keyHash(it.k);
  const cls = `rm-it p-${it.pose} lv${r.tier || 0}`;
  const data = `data-k="${E(it.k)}" data-sh="${si}" data-i="${i}" title="${E(r.name + (r.sub ? ' — ' + r.sub : ''))}"`;
  const rot = it.pose === 'lean' ? `rotateX(${it.r.toFixed(1)}deg)` : it.pose === 'tilt' ? `translate(${it.r > 0 ? W : 0}px,${H}px) rotateZ(${it.r.toFixed(1)}deg) translate(${it.r > 0 ? -W : 0}px,${-H}px)` : it.pose === 'over' ? `rotateY(${it.r.toFixed(1)}deg)` : 'rotateX(2deg)';
  return `<div class="${cls}" ${data} style="transform:translate3d(${it.x}px,${it.y}px,${it.z}px) ${rot}">${mediaBox(r, kind, W, H, T, j)}</div>`;
}
function renderShelves() {
  elShelves.forEach((el, si) => {
    const L = shelfLayout(si);
    el.querySelector('.items').innerHTML = L.map((it, i) => itemHtml(it, si, i)).join('') +
      (L.length ? '' : `<div class="sh-empty">${E(trR('Перетащи сюда альбомы из «Мои альбомы»'))}</div>`);
    const sf = (window.RoomSurfaces || []).find(o => o && o.id === 'shelf' + si);
    if (sf) { sf.used = L.end; sf.albums = albSpans(si); }
  });
  // модулям (предметы): альбомы переставили — RoomSurfaces[].used/albums уже обновлены
  if (window.RoomSurfaces) emit('room-shelves', { surfaces: window.RoomSurfaces });
}
// рамки супер-альбома (Денис: золото было слишком вычурным; рамку выбирать, в т. ч. свою)
const FRAMES = {
  gold: { n: 'Золото', a: '#d6b56a', b: '#a8843f', pl: '#e7d29a', tx: '#3a2a0c' },
  black: { n: 'Чёрная', a: '#2b2b30', b: '#141417', pl: '#26262b', tx: '#e8e6ef' },
  wood: { n: 'Дерево', a: '#8a5a36', b: '#5a3820', pl: '#b98a5e', tx: '#2a1808' },
  white: { n: 'Белая', a: '#f4f1ea', b: '#d9d4c8', pl: '#f4f1ea', tx: '#3a3630' },
  silver: { n: 'Серебро', a: '#d9dde3', b: '#9aa1ab', pl: '#d6dae0', tx: '#2a2e36' },
  none: { n: 'Без рамки', a: '', b: '', pl: '#26262b', tx: '#e8e6ef' },
  custom: { n: 'Свой цвет' }
};
function heroFrame() {
  const k = FRAMES[state.heroFrame] ? state.heroFrame : 'gold';
  if (k !== 'custom') return Object.assign({ k }, FRAMES[k]);
  const c = /^#[0-9a-f]{6}$/i.test(state.heroCol || '') ? state.heroCol : '#7a4fd0';
  return { k, a: tint(c, .12), b: shade(c, .7), pl: tint(c, .35), tx: '#111' };
}
function renderHero() {
  const r = state.hero ? rec(state.hero) : null, S = HERO.s;
  if (!r) { elHero.innerHTML = `<div class="hero-empty" data-hero="1"><b>★</b><span>${E(trR('Супер-альбом'))}</span><i>${E(trR('перетащи сюда любимый'))}</i></div>`; return; }
  const F = heroFrame(), none = F.k === 'none';
  const fr = none ? 'background:#1d1b22' : `background:linear-gradient(160deg,${F.a},${F.b})`;
  elHero.innerHTML = `<div class="hero-glow"></div>
    <div class="hero-lamp" style="transform:translate3d(${S / 2 - 62}px,-30px,0)"><i class="hl-arm"></i><i class="hl-arm r"></i><b class="hl-bar"></b><i class="hl-lit"></i></div>
    ${box(S, S, none ? 10 : 22, { all: fr, html: { front: `<div class="hero-pp${none ? ' bare' : ''}">${face3(r, S - 40, S - 40)}</div>` } }, 'hero-fr fr-' + F.k + ' lv' + (r.tier || 0), 'position:absolute;left:0;top:0')}
    <div class="hero-plate" data-hero="1" style="transform:translate3d(30px,${S + 12}px,8px);background:${F.pl};color:${F.tx}"><b>${E(r.name)}</b><span>${E(r.sub || '')}</span></div>
    <div class="hero-hit" data-hero="1" data-k="${E(r.k)}"></div>`;
}

/* ---- проигрыватель ---- */
let pSpec = null, pK = 1, pPos = [0, 0, 0], shownRec = '';
function playerMediaRec() {
  const t = curTrack();
  if (t && st && st.id) return rec(recOfTrack(t));
  return state.last ? rec(state.last) : null;
}
function mediaHtml(kind, r) {
  if (!r) return '';
  if (kind === 'vinyl') return vinylHtml(r, 'on-pl');
  if (kind === 'cassette') return cassHtml(r, 'on-pl', '#2a2730');
  return cdHtml(r, 'on-pl');
}
// Бумбокс и CD-плеер можно поворачивать мышкой (тянуть вбок), чтобы посмотреть со всех сторон
const PROT = { y: 0, x: 0 };
function placePlayer() {
  if (!elPlayer || !pSpec) return;
  const [x, y, z] = pPos, ry = state.kind === 'vinyl' ? 0 : PROT.y, rx = state.kind === 'vinyl' ? 0 : PROT.x;
  const cw = pSpec.w / 2, cd = pSpec.d / 2;
  elPlayer.style.transform = `translate3d(${x}px,${y}px,${z}px) scale3d(${pK},${pK},${pK})` + (ry || rx ? ` translate3d(${cw}px,${pSpec.h}px,${cd}px) rotateY(${ry.toFixed(1)}deg) rotateX(${(-rx).toFixed(1)}deg) translate3d(${-cw}px,${-pSpec.h}px,${-cd}px)` : '');
}
function renderPlayer() {
  const r = playerMediaRec();
  shownRec = r ? r.k : '';
  pSpec = playerSpec(state.kind, curModel(), curColor(), r);
  pK = Math.min(1, 232 / pSpec.h, 600 / pSpec.w);
  if (state.kind === 'vinyl') pK = Math.min(1, 600 / pSpec.w);
  const x = 800 - pSpec.w * pK / 2, y = CAB.y - pSpec.h * pK, z = CAB.d / 2 - pSpec.d * pK / 2 + 10;
  pPos = [x, y, z];
  placePlayer();
  elPlayer.innerHTML = pSpec.html;
  elPlayer.dataset.kind = state.kind; elPlayer.dataset.model = curModel();
  const slot = elPlayer.querySelector('.media-slot');
  if (slot) slot.innerHTML = mediaHtml(state.kind, r);
  elPlayer.classList.toggle('has', !!r);
  syncPlayerAnim(true);
}
function syncPlayerAnim(force) {
  if (!elPlayer) return;
  const on = isPlaying();
  if (on !== elPlayer.classList.contains('on') || force) {
    if (!force && visible) pressBtn(elPlayer, on ? 'start' : 'stop', true);
    elPlayer.classList.toggle('on', on);
    root && root.classList.toggle('playing', on);
  }
  const r = playerMediaRec(), k = r ? r.k : '';
  if (k !== shownRec && !insOpen) { // новый альбом — сменить носитель
    shownRec = k;
    const slot = elPlayer.querySelector('.media-slot');
    if (slot) slot.innerHTML = mediaHtml(state.kind, r);
    elPlayer.classList.toggle('has', !!r);
    if (r && k !== state.last) { state.last = k; save(); }
  }
}

/* ---- наклейки на стене ---- */
function stickerInner(e) {
  if (e.startsWith('alb:')) { const r = rec(e.slice(4)); return `<div class="st-alb">${face3(r || { name: '?' }, 100, 100)}</div>`; }
  if (e.startsWith('stk:')) return `<div class="st-cs"><img alt="" draggable="false" src="${base()}${E(e.slice(4))}"></div>`;
  if (e.startsWith('img:')) return `<div class="st-ph"><img alt="" draggable="false" src="${base()}${E(e.slice(4))}"></div>`;
  return `<div class="st-e">${stickerFace(e)}</div>`;
}
function renderStickers() {
  elStk.innerHTML = state.stickers.map(s => `<div class="rm-st${selSt === s.u ? ' sel' : ''}" data-u="${s.u}" style="left:${s.x}px;top:${s.y}px;width:${s.w}px;height:${s.h}px;transform:translate(-50%,-50%) rotate(${s.r || 0}deg)">${stickerInner(s.e)}</div>`).join('');
}
let selSt = null;

/* ---- кот ---- */
function catSvg(c, d, b) {
  return sv(130, 104, `
      <path class="tail" d="M22 82 C4 74 2 44 18 38 C24 36 26 44 20 48 C12 54 16 70 28 74" fill="${c}" ${SL}/>
      <g class="body"><ellipse cx="60" cy="78" rx="40" ry="22" fill="${c}" ${SL}/><path d="M38 68 q6 -8 12 0 M56 64 q6 -8 12 0" fill="none" stroke="${d}" stroke-width="4" stroke-linecap="round"/>
      <g class="leg1"><rect x="34" y="88" width="12" height="14" rx="6" fill="${c}" ${SL}/></g><g class="leg2"><rect x="72" y="88" width="12" height="14" rx="6" fill="${c}" ${SL}/></g></g>
      <g class="head"><path d="M84 40 L88 16 L102 32 Z" fill="${c}" ${SL}/><path d="M112 32 L122 14 L126 40 Z" fill="${c}" ${SL}/><path d="M90 34 L92 24 L99 32 Z" fill="#ffb3c1"/>
      <ellipse cx="106" cy="50" rx="22" ry="19" fill="${c}" ${SL}/><ellipse cx="106" cy="58" rx="11" ry="7" fill="${b}"/>
      <g class="eyeo"><ellipse cx="98" cy="48" rx="3.5" ry="5" fill="${OL}"/><ellipse cx="114" cy="48" rx="3.5" ry="5" fill="${OL}"/><circle cx="99" cy="46" r="1.3" fill="#fff"/><circle cx="115" cy="46" r="1.3" fill="#fff"/></g>
      <g class="eyec"><path d="M94 49 q4 3 8 0 M110 49 q4 3 8 0" fill="none" stroke="${OL}" stroke-width="2.5" stroke-linecap="round"/></g>
      <path d="M104 55 l2 2 l2 -2 z" fill="#ff6b8a"/><path d="M106 57 q-3 4 -6 2 M106 57 q3 4 6 2" fill="none" stroke="${OL}" stroke-width="1.5"/>
      <path d="M86 56 h-10 M86 60 l-9 3 M126 56 h10 M126 60 l9 3" stroke="${OL}" stroke-width="1.2"/>
      <g class="phones"><path d="M84 40 Q106 14 128 40" fill="none" stroke="#222" stroke-width="5"/><rect x="78" y="40" width="10" height="16" rx="4" fill="var(--acc,#e94560)" ${SL}/><rect x="124" y="40" width="10" height="16" rx="4" fill="var(--acc,#e94560)" ${SL}/></g></g>
      <text class="zz" x="112" y="14" font-family="Comic Sans MS,cursive" font-weight="700" font-size="16" fill="#cfd8ff">z</text>`);
}
function renderCat() {
  if (extCat()) { elCat.hidden = false; try { RoomCat.mount(elCat, CATH); } catch (e) { console.error(e); } return; }
  if (state.cat === 'none') { elCat.hidden = true; return; }
  const [c, d, b] = CAT_COL[state.cat] || CAT_COL.ginger;
  elCat.hidden = false;
  const ext = window.RoomCat && typeof RoomCat.html === 'function' ? RoomCat.html(state, { c, d, b }) : '';
  elCat.innerHTML = `<div class="cat-in">${ext || catSvg(c, d, b)}</div><div class="cat-fx"></div>`;
  CAT.head = elCat.querySelector('.head'); CAT.inner = elCat.querySelector('.cat-in');
  catPlace(true);
}

/* ---- наклейки на предметах: проигрыватель, тумба, стол и любые 3D-грани ---- */
const ST_ROOTS = [['pl', '.rm-pl'], ['cab', '.rm-cab'], ['desk', '.dk-root'], ['shelf0', '.rm-shelf[data-sh="0"]'], ['shelf1', '.rm-shelf[data-sh="1"]'], ['hero', '.rm-hero']];
const stKey = on => on === 'pl' ? 'pl:' + state.kind + ':' + curModel() : on;
function stRoot(on) { const r = ST_ROOTS.find(x => on === x[0] || on.startsWith(x[0] + ':')); return r && world ? world.querySelector(r[1]) : null; }
// куда приклеить: грань под курсором и доля по ней
// матрица грани относительно .rm-view (те же CSS-трансформации и перспектива, что рисует браузер)
function faceM(el) {
  let M = new DOMMatrix();
  for (let e = el; e && e !== view; e = e.parentElement) {
    const p = e.parentElement, cs = getComputedStyle(e);
    let ox = 0, oy = 0;
    if (e.offsetParent === p) { ox = e.offsetLeft; oy = e.offsetTop; }
    else if (p && e.offsetParent && e.offsetParent === p.offsetParent) { ox = e.offsetLeft - p.offsetLeft; oy = e.offsetTop - p.offsetTop; }
    let L = new DOMMatrix().translate(ox, oy);
    if (cs.transform && cs.transform !== 'none') {
      const o = cs.transformOrigin.split(' ').map(parseFloat);
      L = L.translate(o[0], o[1], o[2] || 0).multiply(new DOMMatrix(cs.transform)).translate(-o[0], -o[1], -(o[2] || 0));
    }
    M = L.multiply(M);
    if (p && p !== view) {
      const pc = getComputedStyle(p);
      if (pc.perspective && pc.perspective !== 'none') {
        const po = pc.perspectiveOrigin.split(' ').map(parseFloat), P = new DOMMatrix(); P.m34 = -1 / parseFloat(pc.perspective);
        M = new DOMMatrix().translate(po[0], po[1]).multiply(P).translate(-po[0], -po[1]).multiply(M);
      }
    }
  }
  return M;
}
// экранная точка → доля по грани [u,v] (обратная проекция плоскости), null — если мимо
function faceUV(f, x, y) {
  try {
    const vr = view.getBoundingClientRect(), M = faceM(f), X = x - vr.left, Y = y - vr.top;
    const a = M.m11 - X * M.m14, b = M.m21 - X * M.m24, c = X * M.m44 - M.m41;
    const d = M.m12 - Y * M.m14, e = M.m22 - Y * M.m24, g = Y * M.m44 - M.m42;
    const det = a * e - b * d; if (Math.abs(det) < 1e-9) return null;
    const u = (c * e - b * g) / det, v = (a * g - c * d) / det, w = f.offsetWidth || 1, h = f.offsetHeight || 1;
    return [u / w, v / h];
  } catch (err) { return null; }
}
function stSurfAt(el, x, y) {
  const f = el.closest('.f'); if (!f) return null;
  for (const [on, sel] of ST_ROOTS) {
    const rt = f.closest(sel); if (!rt) continue;
    const faces = [...rt.querySelectorAll('.f')], fi = faces.indexOf(f); if (fi < 0) return null;
    const r = f.getBoundingClientRect(); if (r.width < 6 || r.height < 6) return null;
    if (r.width / (f.offsetWidth || r.width) < .3 || r.height / (f.offsetHeight || r.height) < .25) return null;
    let uv = faceUV(f, x, y); if (!uv || !(uv[0] > -.02 && uv[0] < 1.02 && uv[1] > -.02 && uv[1] < 1.02)) uv = [(x - r.left) / r.width, (y - r.top) / r.height];
    return { on: stKey(on), fi, fx: clamp(uv[0], .04, .96), fy: clamp(uv[1], .04, .96), fw: f.offsetWidth || 100, sc: Math.max(.05, r.width / (f.offsetWidth || r.width)) };
  }
  return null;
}
const ST_MAX = 300;                                                 // наклейка на стене: не больше 300 px мира
const surfCap = f => Math.max(24, Math.min(220, (f && f.offsetWidth || 200) * .7));   // на поверхности: ≤ 70% грани и ≤ 220 px
function renderSurfSt() {
  if (!world) return;
  world.querySelectorAll('.st-surf').forEach(e => e.remove());
  for (const s of state.surfSt || []) {
    const base = s.on.split(':')[0];
    if (base === 'pl' && s.on !== stKey('pl')) continue;
    const rt = stRoot(base); if (!rt) continue;
    const f = rt.querySelectorAll('.f')[s.fi]; if (!f) continue;
    const cap = surfCap(f); if (s.sz > cap) s.sz = Math.round(cap);
    const d = document.createElement('span'); d.className = 'st-surf'; d.dataset.u = s.u;
    d.style.cssText = `left:${s.fx * 100}%;top:${s.fy * 100}%;width:${s.sz}px;height:${s.sz}px;transform:translate(-50%,-50%) rotate(${s.r || 0}deg)`;
    d.innerHTML = stickerInner(s.e); f.appendChild(d);
  }
}
// стол и другие модули рисуются после room-render: доклеиваем, когда они готовы
window.addEventListener('room-module-render', () => { if (visible) renderSurfSt(); });
/* ================= звук инструментов (WebAudio, всё синтезируется) ================= */
let ictx = null, imaster = null, irev = null, inoise = null;
function actx() {
  if (!ictx) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
    try { ictx = new C(); } catch (e) { return null; }
    const comp = ictx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.connect(ictx.destination);
    imaster = ictx.createGain(); imaster.gain.value = .75; imaster.connect(comp);
    // «комнатное» эхо: короткий импульс из затухающего шума
    irev = ictx.createConvolver();
    const len = ictx.sampleRate * 1.6 | 0, ir = ictx.createBuffer(2, len, ictx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    irev.buffer = ir; const rg = ictx.createGain(); rg.gain.value = .25; irev.connect(rg); rg.connect(comp);
    inoise = ictx.createBuffer(1, ictx.sampleRate, ictx.sampleRate);
    const nd = inoise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  }
  if (ictx.state === 'suspended') ictx.resume();
  return ictx;
}
function bus(vol, wet) {
  const g = ictx.createGain(); g.gain.value = vol; g.connect(imaster);
  if (wet) { const w = ictx.createGain(); w.gain.value = wet; g.connect(w); w.connect(irev); }
  return g;
}
function env(g, t, a, peak, d, sus, rel) { // огибающая громкости
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(Math.max(.0001, sus), t + a + d);
  if (rel !== undefined) g.gain.exponentialRampToValueAtTime(.0001, t + a + d + rel);
}
function noiseSrc(t, dur) { const s = ictx.createBufferSource(); s.buffer = inoise; s.loop = true; s.start(t, Math.random() * .5); s.stop(t + dur); return s; }
function filt(type, f, q) { const b = ictx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; return b; }
const SFX = {
  purr() { const t = ictx.currentTime, n = noiseSrc(t, 1.6), lp = filt('lowpass', 260), g = bus(.0001, 0), am = ictx.createGain(), lfo = ictx.createOscillator(), lg = ictx.createGain();
    lfo.frequency.value = 24; lg.gain.value = .5; am.gain.value = .5; lfo.connect(lg); lg.connect(am.gain); n.connect(lp); lp.connect(am); am.connect(g); lfo.start(t); lfo.stop(t + 1.6);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.9, t + .2); g.gain.linearRampToValueAtTime(.7, t + 1.2); g.gain.exponentialRampToValueAtTime(.0001, t + 1.6); },
  meow() { const t = ictx.currentTime, o = ictx.createOscillator(), bp = filt('bandpass', 1500, 3), g = bus(.0001, .2); o.type = 'sawtooth';
    o.frequency.setValueAtTime(520, t); o.frequency.linearRampToValueAtTime(820, t + .18); o.frequency.linearRampToValueAtTime(480, t + .55);
    bp.frequency.setValueAtTime(900, t); bp.frequency.linearRampToValueAtTime(1800, t + .2); bp.frequency.linearRampToValueAtTime(1000, t + .55);
    o.connect(bp); bp.connect(g); env(g, t, .05, .5, .45, .0001); o.start(t); o.stop(t + .62); },
  bark() { for (let i = 0; i < 2; i++) { const t = ictx.currentTime + i * .22, o = ictx.createOscillator(), bp = filt('bandpass', 900, 2), g = bus(.0001, .2); o.type = 'square';
    o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(260, t + .12); o.connect(bp); bp.connect(g); env(g, t, .005, .5, .12, .0001); o.start(t); o.stop(t + .16);
    const n = noiseSrc(t, .1), b2 = filt('bandpass', 1500, 1), g2 = bus(.0001, 0); n.connect(b2); b2.connect(g2); env(g2, t, .003, .25, .08, .0001); } },
  click() { const t = ictx.currentTime, n = noiseSrc(t, .03), hp = filt('highpass', 3000), g = bus(.0001, 0); n.connect(hp); hp.connect(g); env(g, t, .001, .35, .02, .0001); },
  blow() { const t = ictx.currentTime, n = noiseSrc(t, .5), bp = filt('bandpass', 700, .7), g = bus(.0001, .1); n.connect(bp); bp.connect(g); env(g, t, .05, .45, .4, .0001); },
  puff() { const t = ictx.currentTime, n = noiseSrc(t, .35), lp = filt('lowpass', 500), g = bus(.0001, .05); lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(150, t + .3); n.connect(lp); lp.connect(g); env(g, t, .01, .8, .3, .0001); },
  rustle() { const t = ictx.currentTime, n = noiseSrc(t, .4), bp = filt('bandpass', 3000, .8), g = bus(.0001, .05); n.connect(bp); bp.connect(g); env(g, t, .02, .18, .35, .0001); },
  bubble() { for (let i = 0; i < 4; i++) { const t = ictx.currentTime + i * .09 + Math.random() * .04, o = ictx.createOscillator(), g = bus(.0001, .2); o.frequency.setValueAtTime(380 + Math.random() * 200, t); o.frequency.exponentialRampToValueAtTime(1300, t + .07); o.connect(g); env(g, t, .005, .25, .06, .0001); o.start(t); o.stop(t + .1); } },
  cuckoo() { [[784, 0], [622, .32], [784, .9], [622, 1.22]].forEach(([f, d]) => { const t = ictx.currentTime + d, o = ictx.createOscillator(), g = bus(.0001, .3); o.type = 'sine'; o.frequency.value = f; o.connect(g); env(g, t, .02, .35, .22, .0001); o.start(t); o.stop(t + .3); }); },
  creak() { const t = ictx.currentTime, o = ictx.createOscillator(), bp = filt('bandpass', 700, 6), g = bus(.0001, .2); o.type = 'sawtooth';
    o.frequency.setValueAtTime(70, t); o.frequency.linearRampToValueAtTime(130, t + .3); o.frequency.linearRampToValueAtTime(90, t + .7); o.connect(bp); bp.connect(g); env(g, t, .05, .35, .6, .0001); o.start(t); o.stop(t + .8); },
  ghost() { const t = ictx.currentTime, o = ictx.createOscillator(), lfo = ictx.createOscillator(), lg = ictx.createGain(), g = bus(.0001, .6);
    o.type = 'sine'; o.frequency.setValueAtTime(330, t); o.frequency.linearRampToValueAtTime(240, t + 2); lfo.frequency.value = 6; lg.gain.value = 12; lfo.connect(lg); lg.connect(o.frequency);
    o.connect(g); env(g, t, .4, .25, 1.6, .0001); o.start(t); lfo.start(t); o.stop(t + 2.2); lfo.stop(t + 2.2); },
  scratch() { const t = ictx.currentTime, n = noiseSrc(t, .35), bp = filt('bandpass', 800, 4), g = bus(.0001, .1); bp.frequency.setValueAtTime(400, t); bp.frequency.exponentialRampToValueAtTime(2400, t + .12); bp.frequency.exponentialRampToValueAtTime(500, t + .3); n.connect(bp); bp.connect(g); env(g, t, .005, .6, .3, .0001); },
  chime() { [1047, 1319, 1568].forEach((f, i) => { const t = ictx.currentTime + i * .07, o = ictx.createOscillator(), g = bus(.0001, .5); o.type = 'triangle'; o.frequency.value = f; o.connect(g); env(g, t, .005, .2, .8, .0001); o.start(t); o.stop(t + 1); }); }
};
// эффекты уголка звучат только в тишине: пока играет музыка, ни звука кроме неё.
// Ничего не копим: если контекст приостановлен, звук пропускаем (иначе при resume всё выстрелит пачкой).
function sfx(k) {
  if (isPlaying()) return;
  const c = actx(); if (!c) return;
  if (c.state !== 'running') { try { c.resume(); } catch (e) {} return; }
  try { SFX[k](); } catch (e) {}
}
/* ================= звук: бас и доли ================= */
let an = null, fbuf = null, bass = 0, level = 0, bassAvg = .2, beat = false, lastBeat = 0, beatN = 0;
function hookAudio() {
  if (an) return;
  let out = window.mmOut;
  try { if (!out && typeof filters !== 'undefined' && filters && filters.length) out = filters[filters.length - 1]; } catch (e) {}
  if (!out || !out.context) return;
  try {
    an = out.context.createAnalyser(); an.fftSize = 1024; an.smoothingTimeConstant = .55;
    out.connect(an); fbuf = new Uint8Array(an.frequencyBinCount);
  } catch (e) { an = null; }
}
function audioStep(now) {
  const playing = isPlaying();
  beat = false;
  if (!an) hookAudio();
  if (an && playing) {
    an.getByteFrequencyData(fbuf);
    const hz = an.context.sampleRate / an.fftSize;
    const b1 = Math.max(1, Math.round(40 / hz)), b2 = Math.max(b1 + 1, Math.round(150 / hz)), l2 = Math.round(5000 / hz);
    let s = 0; for (let i = b1; i <= b2; i++) s += fbuf[i]; const b = s / (b2 - b1 + 1) / 255;
    let s2 = 0; for (let i = 1; i < l2; i++) s2 += fbuf[i]; level = s2 / (l2 - 1) / 255;
    bass = bass * .5 + b * .5;
    bandsStep(hz);
  } else if (playing) { // без анализатора (телефон): ровный пульс ~116 BPM
    const ph = (now / 1000 * 116 / 60) % 1; bass = Math.pow(1 - ph, 4) * .8; level = .5;
  } else { bass *= .9; level *= .9; for (let i = 0; i < 8; i++) BANDS[i] *= .9; LMH.low *= .9; LMH.mid *= .9; LMH.high *= .9; LMH.hiHit = false; }
  bassAvg = bassAvg * .985 + bass * .015;
  if (playing && bass > .3 && bass > bassAvg * 1.22 + .03 && now - lastBeat > 230) { beat = true; lastBeat = now; beatN++; }
}


/* ---- частоты для всего, что играет под музыку: 8 полос (40 Гц – 16 кГц, логарифмически) + низ/середина/верх ----
   Быстрый подъём, медленный спад, как у индикатора. Каждая полоса нормирована к своему недавнему максимуму,
   чтобы и тихие верха было видно. hiHit — резкий всплеск верхов (хэт, тарелка). */
const BANDS = new Float32Array(8), BPEAK = new Float32Array(8).fill(.25), LMH = { low: 0, mid: 0, high: 0, hiHit: false, hiAvg: 0, lastHi: 0 };
const BAND_HZ = [40, 90, 180, 350, 700, 1400, 2800, 5600, 16000];
function bandsStep(hz) {
  const n = fbuf.length;
  for (let b = 0; b < 8; b++) {
    const i0 = Math.max(1, Math.round(BAND_HZ[b] / hz)), i1 = Math.min(n - 1, Math.max(i0, Math.round(BAND_HZ[b + 1] / hz)));
    let s = 0; for (let i = i0; i <= i1; i++) s += fbuf[i];
    const v = s / (i1 - i0 + 1) / 255;
    BPEAK[b] = Math.max(v, BPEAK[b] * .997, .08);
    const x = Math.min(1, .55 * v / BPEAK[b] + .45 * v * 1.4);
    BANDS[b] = x > BANDS[b] ? BANDS[b] * .3 + x * .7 : BANDS[b] * .86 + x * .14;
  }
  LMH.low = (BANDS[0] + BANDS[1] + BANDS[2]) / 3; LMH.mid = (BANDS[3] + BANDS[4] + BANDS[5]) / 3; LMH.high = (BANDS[6] + BANDS[7]) / 2;
  const now = performance.now();
  LMH.hiAvg = LMH.hiAvg * .96 + LMH.high * .04;
  LMH.hiHit = LMH.high > .45 && LMH.high > LMH.hiAvg * 1.3 + .05 && now - LMH.lastHi > 120;
  if (LMH.hiHit) LMH.lastHi = now;
}

/* ================= настроение: погода за окном и свет по жанру ================= */
// Все числа плавно перетекают к цели, поэтому смена трека или жанра не дёргает картинку.
const MOODS = {
  storm: { sky1: [38, 44, 58], sky2: [78, 86, 102], dark: .55, rain: 1, snow: 0, wind: .95, thunder: 1, stars: 0, sun: 0, leaves: 0, fly: 0, neon: 0, led: [255, 84, 60] },
  neon: { sky1: [22, 10, 52], sky2: [112, 34, 120], dark: .62, rain: .15, snow: 0, wind: .25, thunder: 0, stars: .7, sun: 0, leaves: 0, fly: 0, neon: 1, led: [196, 104, 255] },
  city: { sky1: [44, 30, 76], sky2: [228, 122, 76], dark: .38, rain: 0, snow: 0, wind: .3, thunder: 0, stars: .2, sun: 0, leaves: 0, fly: 0, neon: .4, led: [255, 176, 72] },
  snow: { sky1: [26, 40, 66], sky2: [84, 112, 150], dark: .48, rain: 0, snow: 1, wind: .3, thunder: 0, stars: .2, sun: 0, leaves: 0, fly: 0, neon: 0, led: [140, 210, 255] },
  sunny: { sky1: [92, 176, 238], sky2: [196, 232, 255], dark: 0, rain: 0, snow: 0, wind: .35, thunder: 0, stars: 0, sun: 1, leaves: 0, fly: 0, neon: 0, led: [255, 210, 110] },
  calm: { sky1: [18, 24, 52], sky2: [60, 64, 112], dark: .58, rain: .3, snow: 0, wind: .15, thunder: 0, stars: 1, sun: 0, leaves: 0, fly: 1, neon: 0, led: [150, 136, 255] },
  autumn: { sky1: [222, 128, 72], sky2: [248, 196, 120], dark: .16, rain: 0, snow: 0, wind: .6, thunder: 0, stars: 0, sun: .5, leaves: 1, fly: 0, neon: 0, led: [255, 156, 64] },
  day: { sky1: [110, 184, 236], sky2: [210, 236, 252], dark: 0, rain: 0, snow: 0, wind: .2, thunder: 0, stars: 0, sun: 1, leaves: 0, fly: 0, neon: 0, led: [255, 214, 150] },
  night: { sky1: [12, 16, 38], sky2: [36, 42, 80], dark: .66, rain: 0, snow: 0, wind: .1, thunder: 0, stars: 1, sun: 0, leaves: 0, fly: .5, neon: 0, led: [255, 190, 120] }
};
const GENRE_MOOD = {
  metal: 'storm', metalcore: 'storm', numetal: 'storm', rock: 'storm', rusrock: 'storm', alternative: 'storm', psyrock: 'storm', postpunk: 'storm', punk: 'storm', emo: 'storm', grunge: 'storm',
  electronic: 'neon', dnb: 'neon', dubstep: 'neon', techno: 'neon', trance: 'neon', house: 'neon', synthwave: 'neon', dance: 'neon', kpop: 'neon', phonk: 'neon',
  hiphop: 'city', trap: 'city', rnb: 'city',
  jazz: 'snow', blues: 'snow', chanson: 'snow', classical: 'snow',
  pop: 'sunny', latin: 'sunny', reggae: 'sunny', world: 'sunny',
  ambient: 'calm', lofi: 'calm', soundtrack: 'calm', instrumental: 'calm',
  folk: 'autumn', country: 'autumn', indie: 'autumn'
};
const MOOD_NAME = { storm: 'гроза', neon: 'неон', city: 'вечерний город', snow: 'снег', sunny: 'солнце', calm: 'тихая ночь', autumn: 'осень', day: 'день', night: 'ночь' };
function targetMood() {
  const t = curTrack();
  if (t && isPlaying()) for (const g of (t.genres || [])) if (GENRE_MOOD[g]) return GENRE_MOOD[g];
  if (t && isPlaying()) return 'city';
  const h = new Date().getHours();
  return h >= 7 && h < 18 ? 'day' : 'night';
}
const MO = JSON.parse(JSON.stringify(MOODS.day)); // текущее (плавающее) состояние
let moodKey = '';
const MOODW = { want: '', since: 0, init: false };
function moodStep(dt) {
  // погода меняется плавно (~3 с основной сдвиг) и не дёргается от паузы между треками: новая цель
  // принимается, только если держится 1,5 с. При первом показе — сразу нужная, без перехода от «дня».
  const want = targetMood(), now = performance.now();
  if (want !== MOODW.want) { MOODW.want = want; MOODW.since = now; }
  if (!MOODW.init) { moodKey = want; }
  else if (want !== moodKey && now - MOODW.since > 1500) moodKey = want;
  const k = moodKey, T = MOODS[k], a = MOODW.init ? 1 - Math.exp(-dt * .3) : 1;
  MOODW.init = true;
  for (const p in T) {
    if (Array.isArray(T[p])) for (let i = 0; i < 3; i++) MO[p][i] = lerp(MO[p][i], T[p][i], a);
    else MO[p] = lerp(MO[p], T[p], a);
  }
}
const rgb = (a, al) => `rgba(${a[0] | 0},${a[1] | 0},${a[2] | 0},${al === undefined ? 1 : al})`;

/* ---- окно: улица, дерево, фонарь, погода ---- */
const WX = { c: null, t: 0, parts: [], houses: null, flash: 0, bolt: null, nextBolt: 4, car: null, nextCar: 6, drawn: 0, stars: null };
function wxSetup() {
  const W = WIN.w;
  WX.stars = Array.from({ length: 60 }, () => [Math.random() * W, Math.random() * 200, Math.random() * 1.3 + .3, Math.random() * 6]);
  WX.houses = []; let x = 200;
  const cols = [[196, 120, 96], [222, 190, 140], [150, 170, 190], [206, 150, 160], [170, 190, 150], [230, 210, 180]];
  while (x < W + 20) {
    const w = rnd(70, 110), h = rnd(120, 200), c = cols[(Math.random() * cols.length) | 0];
    const wins = []; for (let yy = 330 - h + 26; yy < 300; yy += 34) for (let xx = x + 12; xx < x + w - 20; xx += 26) wins.push([xx, yy, Math.random() < .55]);
    WX.houses.push({ x, w, h, c, roof: Math.random() < .6, wins });
    x += w + rnd(4, 14);
  }
}
function wxDraw(dt) {
  const c = WX.c; if (!c) return;
  const W = WIN.w, H = WIN.h, t = WX.t += dt, low = lowfx();
  if (t - WX.drawn < (low ? .25 : .033)) return;
  // шаг считаем от прошлой отрисовки, а не от последнего кадра: иначе машины и прохожие теряли время и дёргались
  dt = Math.min(.25, t - WX.drawn);
  WX.drawn = t;
  const dark = MO.dark;
  const RS = window.RoomStreet && typeof RoomStreet.draw === 'function' ? RoomStreet : null;
  const env = { W, H, t, dt, low, MO, dark, bass, beat, par, playing: isPlaying() };
  const rs = k => { try { return !!RS && RS.draw(k, c, env) === true; } catch (e) { console.error(e); return false; } };
  // модуль room-street может нарисовать фон и передний план сам; без него рисуем по-старому
  if (!rs('back')) {
  const g = c.createLinearGradient(0, 0, 0, 330); g.addColorStop(0, rgb(MO.sky1)); g.addColorStop(1, rgb(MO.sky2));
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // звёзды, солнце, луна
  if (MO.stars > .05) for (const s of WX.stars) { c.fillStyle = `rgba(255,255,240,${MO.stars * (.5 + .5 * Math.sin(t * 2 + s[3]))})`; c.fillRect(s[0], s[1], s[2], s[2]); }
  if (MO.sun > .05) { c.fillStyle = `rgba(255,236,150,${MO.sun})`; c.beginPath(); c.arc(470, 80, 30, 0, 7); c.fill(); c.fillStyle = `rgba(255,236,150,${MO.sun * .25})`; c.beginPath(); c.arc(470, 80, 48 + Math.sin(t) * 3, 0, 7); c.fill(); }
  if (dark > .4) { c.fillStyle = `rgba(246,240,220,${(dark - .4) * 2.2 * (1 - MO.rain * .7)})`; c.beginPath(); c.arc(430, 70, 20, 0, 7); c.fill(); c.fillStyle = rgb(MO.sky1, (dark - .4) * 2.2 * (1 - MO.rain * .7)); c.beginPath(); c.arc(440, 64, 18, 0, 7); c.fill(); }
  // облака
  const cl = .25 + MO.rain * .7 + MO.thunder * .2;
  for (let i = 0; i < 4; i++) {
    const cx = ((i * 170 + t * (8 + MO.wind * 26)) % (W + 200)) - 100, cy = 40 + i * 28;
    c.fillStyle = `rgba(${MO.rain > .5 ? '90,96,110' : '255,255,255'},${cl * (.35 + i * .08)})`;
    c.beginPath(); c.ellipse(cx, cy, 60, 18, 0, 0, 7); c.ellipse(cx + 34, cy - 10, 40, 18, 0, 0, 7); c.ellipse(cx - 30, cy - 4, 34, 14, 0, 0, 7); c.fill();
  }
  // дома напротив
  for (const hs of WX.houses) {
    const top = 330 - hs.h, f = 1 - dark * .65;
    c.fillStyle = `rgb(${hs.c[0] * f | 0},${hs.c[1] * f | 0},${hs.c[2] * f | 0})`; c.fillRect(hs.x, top, hs.w, hs.h + 10);
    if (hs.roof) { c.fillStyle = `rgb(${120 * f | 0},${62 * f | 0},${52 * f | 0})`; c.beginPath(); c.moveTo(hs.x - 6, top); c.lineTo(hs.x + hs.w / 2, top - 34); c.lineTo(hs.x + hs.w + 6, top); c.fill(); }
    for (const w of hs.wins) {
      const lit = w[2] && dark > .2;
      c.fillStyle = lit ? `rgba(255,${200 + MO.neon * 0 | 0},120,${.5 + dark * .5})` : `rgba(40,50,70,${.4 + dark * .4})`;
      if (lit && MO.neon > .5 && (w[0] | 0) % 3 === 0) c.fillStyle = `rgba(255,80,200,${.7 + .3 * Math.sin(t * 3 + w[1])})`;
      c.fillRect(w[0], w[1], 14, 18);
    }
  }
  if (MO.neon > .2) { // вывеска
    c.save(); c.globalAlpha = MO.neon * (Math.sin(t * 9) > -.9 ? 1 : .2); c.shadowColor = '#ff4fd8'; c.shadowBlur = 14; c.strokeStyle = '#ff7ae6'; c.lineWidth = 3;
    c.strokeRect(330, 214, 70, 26); c.fillStyle = '#ffd1f6'; c.font = 'bold 15px Arial'; c.fillText('VINYL', 338, 233); c.restore();
  }
  // улица
  c.fillStyle = `rgb(${110 - dark * 70 | 0},${110 - dark * 70 | 0},${118 - dark * 70 | 0})`; c.fillRect(0, 330, W, 40);
  c.fillStyle = `rgb(${70 - dark * 45 | 0},${70 - dark * 45 | 0},${78 - dark * 45 | 0})`; c.fillRect(0, 370, W, H - 370);
  c.fillStyle = `rgba(240,240,220,${.5 - dark * .3})`; for (let x = -((t * 0) % 60); x < W; x += 60) c.fillRect(x, 412, 30, 4);
  if (MO.rain > .3) { c.fillStyle = `rgba(180,200,230,${MO.rain * .15})`; c.fillRect(0, 370, W, H - 370); }
  if (MO.snow > .1) { c.fillStyle = `rgba(245,248,255,${MO.snow * .85})`; c.fillRect(0, 326, W, 10); c.fillRect(0, 366, W, 8); }
  }
  // люди и события на дальнем тротуаре — за машинами, машины едут ближе к нам
  evStep(dt); evDraw(c);
  carsStep(dt); carsDraw(c, dark);
  if (!rs('front')) {
  // фонарь
  const lx = 300;
  c.fillStyle = '#2d2f36'; c.fillRect(lx, 230, 6, 140); c.fillRect(lx - 14, 226, 34, 8);
  if (dark > .2) {
    const gl = c.createRadialGradient(lx + 3, 244, 2, lx + 3, 244, 90); gl.addColorStop(0, `rgba(255,214,140,${dark})`); gl.addColorStop(1, 'rgba(255,214,140,0)');
    c.fillStyle = gl; c.fillRect(lx - 90, 150, 190, 230);
  }
  c.fillStyle = dark > .2 ? '#ffe2a6' : '#c9ccd3'; c.fillRect(lx - 8, 234, 22, 10);
  // дерево качается от ветра
  const sway = Math.sin(t * (1 + MO.wind)) * (2 + MO.wind * 10) + Math.sin(t * 2.7) * MO.wind * 3;
  c.strokeStyle = '#4a3326'; c.lineWidth = 14; c.lineCap = 'round';
  c.beginPath(); c.moveTo(470, 372); c.quadraticCurveTo(468, 300, 470 + sway * .4, 230); c.stroke();
  c.lineWidth = 6; c.beginPath(); c.moveTo(469, 300); c.lineTo(440 + sway * .6, 262); c.moveTo(470, 280); c.lineTo(500 + sway * .7, 246); c.stroke();
  const leafC = MO.leaves > .5 ? [216, 120, 50] : MO.snow > .5 ? [200, 214, 226] : [72, 140, 84];
  const fd = 1 - dark * .55;
  for (const [ox, oy, r] of [[0, -40, 46], [-38, -20, 34], [36, -18, 36], [-10, 0, 34], [20, -70, 30]]) {
    c.fillStyle = `rgb(${leafC[0] * fd | 0},${leafC[1] * fd | 0},${leafC[2] * fd | 0})`;
    c.beginPath(); c.arc(470 + ox + sway * (1 - oy / 100) * .9, 220 + oy, r, 0, 7); c.fill();
  }
  }
  // частицы
  const P = WX.parts, want = (MO.rain * 140 + MO.snow * 90 + MO.leaves * 14 + MO.fly * 16) * (low ? .3 : 1);
  while (P.length < want) {
    const type = Math.random() * (MO.rain + MO.snow + MO.leaves * .3 + MO.fly * .3) < MO.rain ? 'r' : Math.random() * (MO.snow + MO.leaves * .3 + MO.fly * .3) < MO.snow ? 's' : Math.random() * (MO.leaves + MO.fly) < MO.leaves ? 'l' : 'f';
    P.push({ type, x: Math.random() * W, y: type === 'f' ? rnd(200, 400) : -10 - Math.random() * H, v: type === 'r' ? rnd(500, 700) : type === 's' ? rnd(30, 60) : rnd(30, 60), p: Math.random() * 6 });
  }
  if (P.length > want + 10) P.length = Math.ceil(want);
  c.lineWidth = 1.4;
  for (const p of P) {
    p.p += dt;
    if (p.type === 'r') { p.y += p.v * dt; p.x += MO.wind * 120 * dt; c.strokeStyle = 'rgba(200,215,240,.55)'; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x + MO.wind * 5, p.y + 14); c.stroke(); }
    else if (p.type === 's') { p.y += p.v * dt; p.x += Math.sin(p.p * 1.5) * 20 * dt + MO.wind * 20 * dt; c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(p.x, p.y, 2.2, 0, 7); c.fill(); }
    else if (p.type === 'l') { p.y += p.v * dt; p.x += (40 + Math.sin(p.p * 2) * 40) * MO.wind * dt; c.fillStyle = '#d9772e'; c.save(); c.translate(p.x, p.y); c.rotate(p.p * 3); c.fillRect(-4, -2, 8, 4); c.restore(); }
    else { p.x += Math.sin(p.p) * 14 * dt; p.y += Math.cos(p.p * 1.3) * 10 * dt; c.fillStyle = `rgba(255,240,140,${.4 + .6 * Math.abs(Math.sin(p.p * 2))})`; c.beginPath(); c.arc(p.x, p.y, 2, 0, 7); c.fill(); }
    if (p.y > H + 10 || p.x > W + 20) { p.y = -10; p.x = Math.random() * W - 40; }
  }
  // гроза
  if (MO.thunder > .5) {
    WX.nextBolt -= dt;
    if (WX.nextBolt < 0) { WX.nextBolt = rnd(6, 15); WX.flash = 1; let x = rnd(260, 520), y = 0; WX.bolt = [[x, y]]; while (y < 200) { y += rnd(16, 30); x += rnd(-22, 22); WX.bolt.push([x, y]); } }
  }
  if (CON.a > .01) conDraw(c, W, H);
  if (WX.flash > 0) {
    c.fillStyle = `rgba(230,236,255,${WX.flash * .5})`; c.fillRect(0, 0, W, H);
    if (WX.bolt && WX.flash > .5) { c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); WX.bolt.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); }
    WX.flash = Math.max(0, WX.flash - dt * 2.2);
  }
}

/* ---- кот ---- */
const CAT = { x: 0, y: 0, z: 0, face: 1, mode: 'sit', spot: 'home', next: 3, jump: null, nod: 0, head: null, inner: null, ride: 0, until: 0, hearts: 0 };
// внешний модуль кота (room-cat.js) сам ведёт поведение; без него работает встроенный кот
const CATH = { state: () => state, save, sfx, playing: () => isPlaying(), beat: () => beat, kind: () => state.kind, spot: s => catSpot(s),
  ride: () => state.kind === 'vinyl' && pSpec && pSpec.slot ? { c: [pPos[0] + pSpec.slot.x * pK, CAB.y + (pSpec.slot.y - 2) * pK, pPos[2] + pSpec.slot.z * pK], R: pSpec.slot.r * pK * .45, rps: SPIN.v / 360, ang: SPIN.a * Math.PI / 180, spinning: Math.abs(SPIN.v) > 5 } : null,
  toyRange: () => [CAB.x + 24, pPos[0] - 24, CAB.y, CAB.d - 50], player: () => ({ x: pPos[0], y: pPos[1], z: pPos[2], w: pSpec ? pSpec.w * pK : 0, h: pSpec ? pSpec.h * pK : 0, d: pSpec ? pSpec.d * pK : 0 }) };
const extCat = () => !!(window.RoomCat && typeof RoomCat.mount === 'function');
function catSpot(s) {
  if (s === 'home') return [CAB.x + 72, CAB.y, CAB.d - 40];
  if (s === 'shelf') return [SHELVES[0].x + SHELVES[0].w - 70, SHELVES[0].y, 80];
  if (s === 'player' && pSpec) {
    if (state.kind === 'vinyl' && pSpec.slot) return [pPos[0] + pSpec.slot.x * pK, pPos[1] - 18 * pK, pPos[2] + pSpec.slot.z * pK];
    return [pPos[0] + pSpec.w * pK * .3, pPos[1] + (pSpec.front && state.kind === 'cd' ? 0 : 0), pPos[2] + pSpec.d * pK * .5];
  }
  return [CAB.x + 72, CAB.y, CAB.d - 40];
}
function catPlace(snap) {
  if (snap) { const p = catSpot(CAT.spot); CAT.x = p[0]; CAT.y = p[1]; CAT.z = p[2]; }
  catApply();
}
function catApply() {
  if (!elCat || elCat.hidden) return;
  elCat.style.transform = `translate3d(${CAT.x - 65}px,${CAT.y - 102}px,${CAT.z}px)`;
  if (CAT.inner) CAT.inner.style.transform = `scaleX(${CAT.face})`;
  elCat.dataset.mode = CAT.mode;
}
function catGo(spot, mode) {
  const to = catSpot(spot);
  CAT.jump = { from: [CAT.x, CAT.y, CAT.z], to, t: 0, d: lowfx() ? .01 : .8, spot, mode };
  CAT.face = to[0] >= CAT.x ? 1 : -1;
  CAT.mode = 'jump';
}
function catStep(dt, now) {
  if (!elCat || elCat.hidden) return;
  const playing = isPlaying();
  if (CAT.jump) {
    const j = CAT.jump; j.t += dt / j.d; const k = Math.min(1, j.t), e = k * k * (3 - 2 * k);
    CAT.x = lerp(j.from[0], j.to[0], e); CAT.z = lerp(j.from[2], j.to[2], e);
    CAT.y = lerp(j.from[1], j.to[1], e) - Math.sin(Math.PI * k) * 150;
    if (k >= 1) { CAT.jump = null; CAT.spot = j.spot; CAT.mode = j.mode; CAT.until = now + rnd(6000, 11000); if (j.spot === 'player' && state.kind === 'vinyl') CAT.ride = 0; }
    catApply(); return;
  }
  // катается на пластинке
  if (CAT.spot === 'player' && state.kind === 'vinyl' && pSpec && pSpec.slot) {
    const c0 = catSpot('player'), R = pSpec.slot.r * pK * .42;
    if (playing) CAT.ride += dt * (Math.PI * 2 / 1.8);
    CAT.x = c0[0] + Math.cos(CAT.ride) * R; CAT.z = c0[2] + Math.sin(CAT.ride) * R; CAT.y = c0[1];
    CAT.face = Math.sin(CAT.ride) > 0 ? -1 : 1;
  } else if (CAT.spot === 'player') { const c0 = catSpot('player'); CAT.x = c0[0]; CAT.y = c0[1]; CAT.z = c0[2]; }
  // кивает в такт
  if (playing && beat && CAT.mode !== 'sleep') CAT.nod = 1;
  CAT.nod = Math.max(0, CAT.nod - dt * 5);
  if (CAT.head) CAT.head.style.transform = `rotate(${CAT.nod * 12}deg) translateY(${CAT.nod * 3}px)`;
  elCat.classList.toggle('phones', playing && CAT.mode !== 'sleep');
  // решает, что делать дальше
  if (now > CAT.until) {
    CAT.until = now + rnd(7000, 14000);
    const r = Math.random();
    if (playing) {
      if (CAT.spot !== 'player' && r < .45) catGo('player', 'sit');
      else if (CAT.spot === 'player' && r < .6) catGo('home', 'sit');
      else if (r < .75 && CAT.spot !== 'shelf') catGo('shelf', 'sit');
      else if (CAT.spot === 'shelf') catGo('home', 'sit');
      else CAT.mode = 'sit';
    } else {
      if (CAT.spot === 'player') catGo('home', 'sleep');
      else if (r < .25) catGo(CAT.spot === 'home' ? 'shelf' : 'home', 'sleep');
      else CAT.mode = r < .7 ? 'sleep' : 'sit';
    }
  }
  catApply();
}
function catPoke() {
  sfx(Math.random() < .3 ? 'meow' : 'purr');
  CAT.mode = 'sit'; CAT.until = performance.now() + 8000;
  const f = elCat.querySelector('.cat-fx');
  if (f) { const h = document.createElement('i'); h.textContent = ['❤', '💕', '♪', '♫'][(Math.random() * 4) | 0]; h.style.left = rnd(30, 90) + 'px'; f.appendChild(h); setTimeout(() => h.remove(), 1400); }
}

/* ---- свет ---- */
let pulse = 0, par = [0, 0], parT = [0, 0];
// Свет: CSS-переменные на корне пересчитывают стили всей сцены, поэтому меняем их редко (только медленные
// величины и только при заметном изменении), а всё, что дёргается в такт, — прямой opacity/transform у пары элементов.
const LV = {}, FXE = {};
// переменные света пишем только тем немногим элементам, что их используют: запись на корень #room
// пересчитывала стили всех ~2600 элементов сцены каждый кадр, пока плавно менялась погода (лаг на play/pause)
function setVar(k, v) {
  let fresh = false;
  if (!FXE.vt || !FXE.vt.length || !FXE.vt[0].isConnected) { FXE.vt = [...root.querySelectorAll('.rm-shelf .led, .dust, .lampshade')]; fresh = true; }
  if (fresh) for (const e of FXE.vt) for (const kk in LV) e.style.setProperty(kk, LV[kk]);
  if (LV[k] === v) return; LV[k] = v;
  for (const e of FXE.vt) e.style.setProperty(k, v);
}
function lightStep(dt) {
  const fixed = { day: 0, evening: .38, night: .66 }[state.light];
  const dark = Math.min(.92, (fixed === undefined ? MO.dark : fixed) + extraDark());
  const playing = isPlaying(), low = lowfx();
  if (beat) pulse = 1;
  pulse = Math.max(playing ? bass * .7 : 0, pulse - dt * 3.2);
  const p = low ? (playing ? .4 : 0) : pulse;
  setVar('--dark', (Math.round(dark * 50) / 50).toFixed(2));
  setVar('--led', rgb(MO.led.map(v => Math.round(v / 6) * 6)));
  setVar('--sky', rgb(MO.sky2.map(v => Math.round(v / 6) * 6)));
  setVar('--ledon', playing ? '1' : '.35');
  if (!FXE.c || !FXE.c.isConnected) FXE.c = root.querySelector('.fx-c');
  if (!FXE.shl || !FXE.shl[0] || !FXE.shl[0].isConnected) FXE.shl = [...world.querySelectorAll('.rm-shelf .led')];
  // динамики бумбокса: список пересобираем, когда проигрыватель перерисован (раньше пустой список не обновлялся — динамики стояли)
  const plKey = elPlayer && elPlayer.firstElementChild;
  if (FXE.spFor !== plKey) { FXE.spFor = plKey; FXE.sp = elPlayer ? [...elPlayer.querySelectorAll('.bb-sp')].map(e => [e, e.querySelector('b') || e.querySelector('i')]) : []; }
  const ledon = playing ? 1 : .35, lampOn = state.lamp !== false;
  fxDraw(dark, low ? 0 : p * .35, ledon * (.12 + p * .3) + CON.a * .3, lampOn ? dark * 1.3 + p * .08 : 0, WX.flash * (state.window ? 1 : .5) * .55);
  for (const e of FXE.shl) op(e, ledon * (.5 + p * .5));
  // картинная лампа над супер-альбомом светит в такт (только opacity — без пересчёта стилей)
  if (!FXE.hg || !FXE.hg.isConnected) FXE.hg = elHero && elHero.querySelector('.hero-glow');
  if (FXE.hg) op(FXE.hg, (.55 + dark * .35) * (playing ? .75 + p * .5 : .8));
  const sc = 'scale(' + (1 + p * .12).toFixed(3) + ')';
  if (playing || FXE.spOn) {
    // диффузор выталкивается вперёд на бас, колпачок — сильнее
    const pp = low ? (playing ? bass : 0) : p;
    for (const [cone, cap] of FXE.sp) {
      cone.style.transform = playing ? `translateZ(${(pp * 7).toFixed(1)}px) scale(${(1 + pp * .05).toFixed(3)})` : '';
      if (cap) cap.style.transform = playing ? `translateZ(${(pp * 12).toFixed(1)}px) scale(${(1 + pp * .2).toFixed(3)})` : '';
    }
    FXE.spOn = playing;
  }
}
// весь свет комнаты — один маленький canvas (500×325, растянут CSS): раньше было 6 полноэкранных слоёв,
// видеокарта смешивала их все каждый кадр. Перерисовываем только когда значения заметно изменились.
function fxDraw(dark, beatA, ledA, lampA, flashA) {
  const c = FXE.c; if (!c) return;
  const q = v => Math.round(clamp(v, 0, 1) * 50) / 50, led = MO.led.map(v => Math.round(v / 6) * 6);
  const key = [q(dark), q(beatA), q(ledA), q(lampA), q(flashA), led].join();
  if (key === FXE.key) return; FXE.key = key;
  const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 500, 325);
  if (!+q(dark) && !+q(beatA) && !+q(ledA) && !+q(lampA) && !+q(flashA)) { c.style.visibility = 'hidden'; return; }
  c.style.visibility = '';
  g.setTransform(.25, 0, 0, .25, 50, 50); // координаты сцены → canvas (слой начинается с −200)
  const rad = (cx, cy, rx, ry, stops, a) => {
    if (a <= 0) return;
    g.save(); g.globalAlpha = a; g.translate(cx, cy); g.scale(1, ry / rx);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx); for (const [o, col] of stops) gr.addColorStop(o, col);
    g.fillStyle = gr; g.fillRect(-rx * 2, -rx * 2, rx * 4, rx * 4); g.restore();
  };
  // тьма: эллипс 1200×715 с центром (960,554), за краем — цвет последней точки
  if (dark > 0) {
    g.save(); g.globalAlpha = dark; g.translate(960, 554); g.scale(1, 715 / 1200);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1200); gr.addColorStop(0, 'rgba(10,8,24,.25)'); gr.addColorStop(1, 'rgba(8,6,20,.8)');
    g.fillStyle = gr; g.fillRect(-2400, -2400, 4800, 4800); g.restore();
  }
  rad(1120, 520, 420, 420, [[0, 'rgba(255,196,110,.22)'], [.7, 'rgba(255,196,110,0)']], clamp(lampA, 0, 1));
  rad(1190, 400, 600, 260, [[0, `rgb(${led})`], [.7, `rgba(${led},0)`]], clamp(ledA, 0, 1));
  rad(1000, 640, 550, 550, [[0, 'rgba(255,240,220,.16)'], [1, 'rgba(255,240,220,0)']], clamp(beatA, 0, 1));
  if (flashA > 0) { g.globalAlpha = clamp(flashA, 0, 1); g.fillStyle = '#dfe6ff'; g.fillRect(-200, -200, 2000, 1300); g.globalAlpha = 1; }
}
function op(e, v) { if (!e) return; v = Math.round(clamp(v, 0, 1) * 100) / 100; if (e._op !== v) { if (!v !== !e._op) e.style.visibility = v ? '' : 'hidden'; e._op = v; e.style.opacity = v; } }
function parallaxStep(dt) {
  if (lowfx()) { par = [0, 0]; } else { const a = 1 - Math.exp(-dt * 3); par[0] = lerp(par[0], parT[0], a); par[1] = lerp(par[1], parT[1], a); }
  const po = `${(820 + par[0] * 210).toFixed(0)}px ${(170 + par[1] * 90).toFixed(0)}px`;
  if (po !== LV.po) { LV.po = po; stage.style.perspectiveOrigin = po; }
}

/* ---- главный цикл ---- */
let raf = 0, lastT = 0;
const FR = { dt: 0, now: 0, bass: 0, level: 0, beat: false, playing: false, kind: '', cat: null };
function frame(now) {
  raf = 0;
  if (!visible) return;
  const dt = Math.min(.1, lastT ? (now - lastT) / 1000 : .016); lastT = now;
  audioStep(now);
  moodStep(dt);
  conStep(dt);
  camStep(dt);
  if (state.window) wxDraw(dt); else if (WX.flash > 0) WX.flash = Math.max(0, WX.flash - dt * 2.2);
  lightStep(dt);
  parallaxStep(dt);
  syncPlayerAnim(false);
  playerStep(dt); scrFrame(dt); spkFrame(dt, now); genreStep(dt, now);
  if (extCat()) { try { RoomCat.step(dt, now); } catch (e) {} } else catStep(dt, now);
  if (insOpen) insFrame(dt, now);
  clockStep(); fairyStep(now); fpsStep(now); mqStep(); vuStep();
  FR.dt = dt; FR.now = now; FR.bass = bass; FR.level = level; FR.beat = beat; FR.bands = BANDS; FR.low = LMH.low; FR.mid = LMH.mid; FR.high = LMH.high; FR.hiHit = LMH.hiHit; FR.playing = isPlaying(); FR.kind = state.kind; FR.cat = CAT;
  emit('room-frame', FR);
  raf = requestAnimationFrame(frame);
}
let clockM = -1;
function clockStep() {
  const d = new Date(), s = d.getSeconds(), m = d.getMinutes(), h = d.getHours() % 12;
  const f = world && world.querySelector('.clk-face'); if (!f) return;
  if (m === clockM && f.dataset.ok) return;
  // секундная стрелка крутится CSS-анимацией на компоситоре: правка стиля раз в секунду перерисовывала всю стену
  f.children[2].style.animationDelay = `-${s + d.getMilliseconds() / 1000}s`;
  clockM = m; f.dataset.ok = 1;
  f.children[0].style.transform = `rotate(${h * 30 + m / 2}deg)`; f.children[1].style.transform = `rotate(${m * 6}deg)`;
}
function armStep() {
  if (!elPlayer || state.kind !== 'vinyl') return;
  const arm = elPlayer.querySelector('.arm'); if (!arm) return;
  let a = 0;
  if (elPlayer.classList.contains('has') && isPlaying()) { let p = 0; try { p = st.dur ? clamp(st.pos / st.dur, 0, 1) : 0; } catch (e) {} a = 30 + p * 14; }
  if (insArm !== null) a = insArm;
  arm.style.setProperty('--arm', a.toFixed(2) + 'deg');
}

/* ================= концерт за окном: громкость на максимум ================= */
// Ползунок громкости доведён до упора → за окном начинается концерт в духе того, что играет.
const CON = { on: false, a: 0, t: 0, crowd: null, conf: [], flames: [0, 0], fx: 0, glitch: 0 };
function conKind() {
  const t = curTrack(), g = (t && t.genres) || [];
  const has = a => g.some(x => a.includes(x));
  if (has(['folk', 'country', 'acoustic', 'chanson', 'blues', 'jazz', 'classical', 'soundtrack', 'ambient', 'lofi', 'instrumental'])) return 'acoustic';
  if (has(['hiphop', 'trap', 'phonk', 'rnb', 'industrial', 'experimental'])) return 'grips';
  if (has(['electronic', 'dnb', 'dubstep', 'techno', 'trance', 'house', 'synthwave', 'dance', 'kpop'])) return 'rave';
  if (has(['metal', 'metalcore', 'numetal', 'rock', 'rusrock', 'alternative', 'psyrock', 'grunge', 'punk', 'emo', 'postpunk', 'indie'])) return 'metal';
  return 'pop';
}
function volEl() { return document.getElementById('vol'); }
function conHook() {
  const v = volEl(); if (!v || v._rmHook) return;
  v._rmHook = true;
  v.addEventListener('input', () => {
    const max = +v.max || 100, on = +v.value >= max;
    if (on && !CON.on) toastR(trR('Громкость на максимум — за окном концерт 🤘'));
    CON.on = on;
  });
}
function conStep(dt) {
  const want = (CON.on || CON.ev) && isPlaying() && state.window;
  CON.a = clamp(CON.a + (want ? dt * .8 : -dt * 1.2), 0, 1);
  CON.t += dt;
}
// человечек-силуэт: x, y — ступни, s — масштаб, pose — {head, armL, armR, legs, guitar, jump}
function fig(c, x, y, s, col, p) {
  if (window.RoomStreet && RoomStreet.fig && RoomStreet.fig(c, x, y, s, col, p)) return;
  p = p || {};
  const j = p.jump || 0, by = y - j;
  c.save(); c.translate(x, by); c.scale(s, s);
  c.strokeStyle = col; c.fillStyle = col; c.lineCap = 'round'; c.lineWidth = 7;
  const lg = p.legs || 0;
  c.beginPath(); c.moveTo(0, -44); c.lineTo(-8 - lg, 0); c.moveTo(0, -44); c.lineTo(8 + lg, 0); c.stroke();
  c.lineWidth = 12; c.beginPath(); c.moveTo(0, -44); c.lineTo(0, -82); c.stroke();
  c.lineWidth = 6;
  const al = p.armL === undefined ? .3 : p.armL, ar = p.armR === undefined ? -.3 : p.armR;
  c.beginPath(); c.moveTo(0, -78); c.lineTo(Math.sin(al) * -30, -78 - Math.cos(al) * 30 * (p.up ? 1 : -1)); c.stroke();
  c.beginPath(); c.moveTo(0, -78); c.lineTo(Math.sin(ar) * 30, -78 - Math.cos(ar) * 30 * (p.up ? 1 : -1)); c.stroke();
  const hb = p.head || 0;
  c.beginPath(); c.arc(hb * 8, -96 + Math.abs(hb) * 4, 11, 0, 7); c.fill();
  if (p.hair) { c.beginPath(); c.moveTo(hb * 8 - 10, -100); c.quadraticCurveTo(hb * 22, -70 + hb * 6, hb * 8 + 12, -100); c.fill(); }
  if (p.guitar) { // гитара поперёк тела
    c.save(); c.translate(0, -62); c.rotate(-.5); c.fillStyle = p.gcol || col;
    c.beginPath(); c.ellipse(-10, 6, 16, 12, 0, 0, 7); c.fill(); c.fillRect(0, 2, 46, 5); c.fillRect(44, 0, 8, 9); c.restore();
  }
  c.restore();
}
function conDraw(c, W, H) {
  const t = CON.t, k = conKind(), A = CON.a, b = typeof bass === 'number' ? bass : 0, bt = beat;
  c.save(); c.globalAlpha = A;
  // ночь и сцена
  const bg = { metal: ['#09070c', '#2a0a06'], grips: ['#050304', '#3a0004'], rave: ['#05031a', '#2a0a4a'], acoustic: ['#0d0a12', '#2a1c14'], pop: ['#0b0820', '#3a1450'] }[k];
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, bg[0]); g.addColorStop(1, bg[1]); c.fillStyle = g; c.fillRect(0, 0, W, H);
  const SX = 380, SY = 300; // центр сцены, уровень пола сцены
  // лучи прожекторов
  const beams = k === 'acoustic' ? 1 : 6;
  for (let i = 0; i < beams; i++) {
    const sx = k === 'acoustic' ? SX : 220 + i * 60, ang = k === 'acoustic' ? 0 : Math.sin(t * (1 + i * .3) + i) * .5;
    const col = { metal: ['255,120,40', '255,230,200'], grips: ['255,20,30', '255,255,255'], rave: ['120,80,255', '0,255,220'], acoustic: ['255,210,150', '255,210,150'], pop: ['255,80,200', '80,200,255'] }[k][i % 2];
    c.save(); c.translate(sx, 0); c.rotate(ang);
    const lg = c.createLinearGradient(0, 0, 0, SY); lg.addColorStop(0, `rgba(${col},${.5 + b * .4})`); lg.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = lg; c.beginPath(); c.moveTo(-6, 0); c.lineTo(6, 0); c.lineTo(k === 'acoustic' ? 70 : 50, SY); c.lineTo(k === 'acoustic' ? -70 : -50, SY); c.fill(); c.restore();
  }
  if (k === 'rave') { // лазеры веером
    c.lineWidth = 2;
    for (let i = 0; i < 9; i++) { const a = Math.sin(t * 1.7 + i * .6) * 1.1; c.strokeStyle = i % 2 ? `rgba(0,255,200,${.4 + b * .5})` : `rgba(255,60,220,${.4 + b * .5})`; c.beginPath(); c.moveTo(SX, 170); c.lineTo(SX + Math.sin(a) * 500, 170 - Math.cos(a) * 500); c.stroke(); }
  }
  // сцена
  c.fillStyle = '#16131a'; c.fillRect(180, SY, W - 180, 22); c.fillStyle = '#26222c'; c.fillRect(180, SY - 4, W - 180, 6);
  c.fillStyle = '#0d0b10'; c.fillRect(196, SY - 70, 46, 66); c.fillRect(W - 60, SY - 70, 46, 66); // колонки
  c.fillStyle = 'rgba(255,255,255,.08)'; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(219, SY - 56 + i * 16, 6, 0, 7); c.arc(W - 37, SY - 56 + i * 16, 6, 0, 7); c.fill(); }
  const nod = bt ? 1 : 0; CON.fx = Math.max(CON.fx - .08, nod);
  const hb = Math.sin(t * 9) * (.6 + b);
  if (k === 'metal') {
    // огненные столбы на сильную долю, как на больших металл-шоу
    if (bt && Math.random() < .5) CON.flames = [1, 1];
    CON.flames = CON.flames.map(f => Math.max(0, f - .03));
    for (const [i, fx] of [[0, 230], [1, W - 40]]) {
      const f = CON.flames[i]; if (f <= 0) continue;
      for (let n = 0; n < 6; n++) { c.fillStyle = `rgba(255,${120 + n * 20},30,${f * (.8 - n * .1)})`; c.beginPath(); c.ellipse(fx + Math.sin(t * 20 + n) * 4, SY - 80 - n * 26 * f, 16 - n * 1.5, 30, 0, 0, 7); c.fill(); }
    }
    c.fillStyle = '#2a2a30'; c.fillRect(SX - 40, SY - 40, 80, 36); // подиум ударника
    fig(c, SX, SY - 40, .8, '#000', { armL: -1 + Math.sin(t * 14) * .6, armR: 1 + Math.cos(t * 14) * .6, head: hb * .5, up: true });
    c.fillStyle = '#0a0a0c'; c.beginPath(); c.arc(SX - 26, SY - 46, 12, 0, 7); c.arc(SX + 26, SY - 46, 12, 0, 7); c.fill();
    fig(c, SX - 90, SY, 1, '#000', { guitar: true, head: hb, hair: true, legs: 6, armL: .9, armR: -1.2 + Math.sin(t * 12) * .3 });
    fig(c, SX + 90, SY, 1, '#000', { guitar: true, head: -hb, hair: true, legs: 6, armL: .9, armR: -1.2 + Math.cos(t * 12) * .3, gcol: '#000' });
    fig(c, SX, SY, 1.08, '#000', { head: hb * .6, armL: 1.2, armR: -.3, up: true, legs: 10 }); // вокалист у стойки
    c.fillStyle = '#000'; c.fillRect(SX + 14, SY - 90, 3, 90);
  } else if (k === 'grips') {
    // красный строб и один бешеный вокалист, картинка «ломается»
    if (bt) CON.glitch = 1; CON.glitch = Math.max(0, CON.glitch - .06);
    if (CON.glitch > .5) { c.fillStyle = `rgba(255,0,20,${CON.glitch * .35})`; c.fillRect(0, 0, W, H); }
    const jj = Math.abs(Math.sin(t * 7)) * 30 * (.4 + b);
    fig(c, SX + Math.sin(t * 3) * 40, SY, 1.15, '#000', { jump: jj, armL: Math.sin(t * 11) * 2, armR: Math.cos(t * 9) * 2, up: true, head: hb, legs: jj / 3 });
    for (let i = 0; i < 5 * CON.glitch; i++) { const y = rnd(0, H); c.drawImage(c.canvas, 0, y, W, 8, rnd(-20, 20), y, W, 8); }
  } else if (k === 'rave') {
    c.fillStyle = '#1a1424'; c.fillRect(SX - 70, SY - 50, 140, 50); c.fillStyle = `rgba(0,255,220,${.3 + b * .7})`; c.fillRect(SX - 66, SY - 48, 132, 4);
    fig(c, SX, SY - 46, .75, '#000', { head: hb * .5, armL: 2.6 + Math.sin(t * 8) * .4, armR: -.6, up: true });
  } else if (k === 'acoustic') {
    // один человек на стуле с гитарой в тёплом свете
    c.fillStyle = '#000'; c.fillRect(SX - 14, SY - 40, 28, 6); c.fillRect(SX - 12, SY - 40, 4, 40); c.fillRect(SX + 8, SY - 40, 4, 40);
    c.save(); c.translate(0, -2);
    fig(c, SX, SY - 4, 1, '#000', { guitar: true, gcol: '#3a2412', head: Math.sin(t * 2) * .3, armL: 1, armR: -1.3 + Math.sin(t * 8) * .25, legs: 10 });
    c.restore();
    c.fillStyle = 'rgba(255,220,160,.12)'; c.beginPath(); c.ellipse(SX, SY + 4, 80, 10, 0, 0, 7); c.fill();
  } else {
    fig(c, SX, SY, 1.05, '#000', { head: hb * .4, armL: 2.4, armR: -.6 + Math.sin(t * 5) * .3, up: true, legs: 6 });
    if (bt) for (let i = 0; i < 14; i++) CON.conf.push({ x: rnd(200, W), y: -10, v: rnd(60, 140), c: ['#ff4fa3', '#ffd84f', '#4fd8ff', '#8cff4f'][i % 4], r: rnd(0, 6) });
  }
  // толпа: машет руками, прыгает в такт, у акустики — огоньки телефонов
  if (!CON.crowd) CON.crowd = Array.from({ length: 34 }, (_, i) => ({ x: 170 + i * 11 + rnd(-4, 4), s: rnd(.75, 1.05), p: rnd(0, 6), hand: Math.random() < .55 }));
  for (const p of CON.crowd) {
    const y = H - 10, jump = k === 'acoustic' ? 0 : Math.max(0, Math.sin(t * 8 + p.p)) * 10 * (.3 + b);
    const sway = k === 'acoustic' ? Math.sin(t * 1.5 + p.p) * .4 : 0;
    c.fillStyle = '#050407';
    c.beginPath(); c.arc(p.x + sway * 6, y - 70 * p.s - jump, 10 * p.s, 0, 7); c.fill();
    c.fillRect(p.x - 11 * p.s, y - 60 * p.s - jump, 22 * p.s, 70 * p.s);
    if (p.hand) {
      c.strokeStyle = '#050407'; c.lineWidth = 5 * p.s; c.lineCap = 'round';
      const hx = p.x + 8 * p.s + sway * 18, hy = y - 110 * p.s - jump - (k === 'acoustic' ? 0 : Math.sin(t * 8 + p.p) * 6);
      c.beginPath(); c.moveTo(p.x + 6 * p.s, y - 58 * p.s - jump); c.lineTo(hx, hy); c.stroke();
      if (k === 'metal') { c.lineWidth = 3; c.beginPath(); c.moveTo(hx - 3, hy); c.lineTo(hx - 5, hy - 9); c.moveTo(hx + 3, hy); c.lineTo(hx + 5, hy - 9); c.stroke(); } // «коза»
      if (k === 'acoustic') { c.fillStyle = `rgba(255,240,200,${.6 + .4 * Math.sin(t * 3 + p.p)})`; c.beginPath(); c.arc(hx, hy - 4, 3, 0, 7); c.fill(); c.fillStyle = 'rgba(255,240,200,.15)'; c.beginPath(); c.arc(hx, hy - 4, 10, 0, 7); c.fill(); }
    }
  }
  for (const q of CON.conf) { q.y += q.v / 60; q.r += .1; c.fillStyle = q.c; c.save(); c.translate(q.x + Math.sin(q.r) * 6, q.y); c.rotate(q.r); c.fillRect(-3, -2, 6, 4); c.restore(); }
  CON.conf = CON.conf.filter(q => q.y < H).slice(-160);
  // строб на долю
  if (CON.fx > .6 && k !== 'acoustic') { c.fillStyle = `rgba(255,255,255,${(CON.fx - .6) * (k === 'grips' ? .7 : .35)})`; c.fillRect(0, 0, W, H); }
  c.restore();
}

/* ================= фактуры: шум, царапины, потёртости (рисуются один раз в canvas) ================= */
function texInit() {
  if (root.dataset.tex) return;
  root.dataset.tex = '1';
  const mk = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c.toDataURL('image/png'); };
  // зерно: мелкий шум для пластика, дерева и картона
  const noise = mk(160, 160, (c, w, h) => {
    const d = c.createImageData(w, h);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255 | 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = Math.random() < .5 ? 22 : 10; }
    c.putImageData(d, 0, 0);
  });
  // царапины и потёртости
  const scr = mk(300, 300, (c, w, h) => {
    for (let i = 0; i < 70; i++) {
      c.strokeStyle = `rgba(255,255,255,${rnd(.04, .16)})`; c.lineWidth = rnd(.4, 1.2);
      const x = rnd(0, w), y = rnd(0, h), a = rnd(0, Math.PI), l = rnd(8, 60);
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l / 2 + rnd(-4, 4), y + Math.sin(a) * l / 2 + rnd(-4, 4), x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
    }
    for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(0,0,0,${rnd(.05, .14)})`; c.beginPath(); c.arc(rnd(0, w), rnd(0, h), rnd(.5, 2.2), 0, 7); c.fill(); }
  });
  // круговые царапины для пластинки и диска
  const ring = mk(300, 300, (c, w, h) => {
    for (let i = 0; i < 26; i++) { const r = rnd(40, 148), a = rnd(0, 6.28); c.strokeStyle = `rgba(255,255,255,${rnd(.05, .18)})`; c.lineWidth = rnd(.4, 1); c.beginPath(); c.arc(150, 150, r, a, a + rnd(.2, 1.2)); c.stroke(); }
    for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(255,255,255,${rnd(.1, .35)})`; c.fillRect(rnd(0, w), rnd(0, h), 1, 1); }
  });
  root.style.setProperty('--tx-noise', `url(${noise})`);
  root.style.setProperty('--tx-scr', `url(${scr})`);
  root.style.setProperty('--tx-ring', `url(${ring})`);
}

/* ================= кнопки нажимаются со щелчком ================= */
const BTN = {
  vinyl: { start: '.vb.start', stop: '.vb.stop, .knobs i:first-child, .mod-led' },
  cassette: { start: '.bk[data-key="2"]', stop: '.bk[data-key="4"]' },
  cd: { start: '.cd-btns i:nth-child(2), .cw-cord, .dm-ring', stop: '.cd-btns i:nth-child(2), .cw-cord, .dm-ring' }
};
function pressBtn(el, which, sound) {
  if (!el) return;
  const m = BTN[state.kind] || BTN.vinyl;
  el.querySelectorAll(m[which]).forEach(b => replay(b, 'press', 260));
  if (sound) sfx('key');
}

/* ================= события на улице под музыку ================= */
// На каждый новый трек за окном своё: обычно спокойная уличная жизнь (~75%),
// иногда (~25%) — событие: концерт, уличный музыкант, парад, фейерверк… или что-то совсем безумное.
const EV = { list: [], next: 2, id: null, scene: null, last: [], big: false };
// спокойные: кто ходит по улице. Часть зависит от жанра.
const CALM = ['dog', 'courier', 'jogger', 'pigeons', 'umbrella', 'stroller', 'grandma', 'kids', 'sweeper', 'icecream', 'skate', 'mail', 'couple', 'scooter', 'cat', 'painter', 'tea', 'balloon', 'truck', 'window'];
const CALM_G = { classical: ['duel', 'tea', 'painter'], jazz: ['sax', 'couple'], hiphop: ['break', 'bass', 'scooter'], electronic: ['drone', 'dance', 'scooter'], rock: ['skate', 'bang'], folk: ['tea', 'grandma', 'painter'], pop: ['dance', 'balloon', 'couple'] };
// большие события; часть — откровенно безумные
const BIG = ['concert', 'busker', 'parade', 'fireworks', 'sabers', 'robot', 'ufo', 'dragon', 'kaiju', 'airballoon', 'meteors', 'flashmob', 'firebreather', 'juggler', 'duck', 'zeppelin', 'heli', 'ghosts', 'aurora', 'mimes', 'knights', 'tornado', 'dino', 'rainbow'];
function genreKey() {
  const t = curTrack(), g = (t && t.genres) || [], has = a => g.some(x => a.includes(x));
  if (has(['classical', 'soundtrack', 'instrumental'])) return 'classical';
  if (has(['jazz', 'blues', 'chanson'])) return 'jazz';
  if (has(['hiphop', 'trap', 'phonk', 'rnb'])) return 'hiphop';
  if (has(['electronic', 'dnb', 'dubstep', 'techno', 'trance', 'house', 'synthwave', 'dance', 'kpop'])) return 'electronic';
  if (has(['metal', 'metalcore', 'numetal', 'rock', 'rusrock', 'alternative', 'punk', 'emo', 'grunge', 'postpunk', 'psyrock', 'indie'])) return 'rock';
  if (has(['folk', 'country', 'ambient', 'lofi'])) return 'folk';
  return 'pop';
}
function pickScene() {
  const big = Math.random() < .25;
  let pool = big ? BIG.slice() : CALM.concat(CALM_G[genreKey()] || [], CALM_G[genreKey()] || []);
  pool = pool.filter(k => !EV.last.includes(k));
  if (!big && MO.rain > .4) pool.push('umbrella', 'umbrella');
  const k = pool[(Math.random() * pool.length) | 0];
  EV.last.push(k); if (EV.last.length > 6) EV.last.shift();
  return { k, big };
}
function evNewTrack() {
  const sc = pickScene();
  EV.scene = sc.k; EV.big = sc.big; EV.list = EV.list.filter(e => e.t < e.dur - 1.2).map(e => (e.dur = Math.min(e.dur, e.t + 1.2), e));
  CON.ev = sc.k === 'concert';
  EV.next = sc.big ? .5 : rnd(1, 3);
}
// длительность и скорость каждого вида; still — стоит на месте, sky — в небе
const EVD = {
  dog: { v: 38 }, courier: { v: 120 }, jogger: { v: 85 }, pigeons: { still: 1, dur: 12 }, umbrella: { v: 34 }, stroller: { v: 32 }, grandma: { v: 18 },
  kids: { still: 1, dur: 14 }, sweeper: { v: 14 }, icecream: { v: 22 }, skate: { v: 110 }, mail: { v: 40 }, couple: { v: 28 }, scooter: { v: 140 },
  cat: { v: 46 }, painter: { still: 1, dur: 16 }, tea: { still: 1, dur: 14 }, balloon: { still: 1, dur: 16 }, window: { still: 1, dur: 12 },
  duel: { still: 1, dur: 12 }, sax: { still: 1, dur: 14 }, break: { still: 1, dur: 12 }, drone: { v: 60 }, dance: { still: 1, dur: 12 }, bang: { still: 1, dur: 12 },
  busker: { still: 1, dur: 60 }, parade: { v: 30 }, fireworks: { still: 1, dur: 60 }, sabers: { still: 1, dur: 40 }, robot: { v: 70, sky: 1 }, ufo: { still: 1, dur: 30 },
  dragon: { v: 90, sky: 1 }, kaiju: { v: 16, sky: 1 }, airballoon: { v: 12, sky: 1 }, meteors: { still: 1, dur: 40 }, flashmob: { still: 1, dur: 40 }, firebreather: { still: 1, dur: 40 },
  juggler: { still: 1, dur: 40 }, duck: { v: 10, sky: 1 }, zeppelin: { v: 14, sky: 1 }, heli: { v: 30, sky: 1 }, ghosts: { v: 24 }, aurora: { still: 1, dur: 60 }, mimes: { still: 1, dur: 40 },
  knights: { v: 36 }, tornado: { v: 30 }, dino: { v: 40 }, rainbow: { still: 1, dur: 60 }, concert: { still: 1, dur: 60 }
};
function spawnEv(k) {
  const d = EVD[k] || { v: 40 }, dir = Math.random() < .5 ? 1 : -1, W = WIN.w;
  if (k === 'truck') { spawnCar(Math.random() < .5 ? 'van' : 'sedan'); return; }
  if (k === 'bass') { spawnCar('low'); return; }
  // видимая часть окна примерно x 110–420
  // в кадре видна правая часть окна: примерно x 240–470 холста
  const x0 = d.still ? rnd(290, 410) : d.sky && d.v < 30 ? rnd(260, 420) : (dir > 0 ? 170 : W + 70);
  EV.list.push({ k, t: 0, dur: d.still ? d.dur : (d.sky && d.v < 30 ? 40 : 99), x: x0, dir, v: d.v || 0, seed: Math.random() * 6, sky: !!d.sky, p: [] });
}
function evStep(dt) {
  const t = curTrack(), id = isPlaying() && t ? t.id : null;
  if (id && id !== EV.id) { EV.id = id; evNewTrack(); }
  if (!id) { CON.ev = false; }
  EV.next -= dt;
  const cap = EV.big ? 1 : 2;
  if (EV.next < 0 && EV.list.length < cap) {
    if (!id) { EV.next = rnd(8, 14); if (Math.random() < .6) spawnEv(['dog', 'cat', 'grandma', 'jogger', 'pigeons'][(Math.random() * 5) | 0]); }
    else { EV.next = EV.big ? rnd(2, 5) : rnd(6, 12); if (EV.scene !== 'concert') spawnEv(EV.scene); }
  }
  for (const e of EV.list) { e.t += dt; if (e.v) e.x += e.v * e.dir * dt; }
  EV.list = EV.list.filter(e => e.t < e.dur && e.x > 60 && e.x < WIN.w + 200);
}
const EVC = { coat: ['#c0392b', '#2e86de', '#27ae60', '#f39c12', '#8e44ad', '#16a085', '#d35400'] };
function evDraw(c) {
  const dark = MO.dark, col = dark > .4 ? '#0b0a10' : '#2a2630';
  for (const e of EV.list) {
    const t = e.t, Y = 362, fade = Math.min(1, t * 1.5, (e.dur - t) * 1.5), b = bass, x = e.x, d = e.dir, wk = Math.sin(t * 8);
    const cc = EVC.coat[(e.seed * 7 | 0) % EVC.coat.length];
    c.save(); c.globalAlpha = clamp(fade, 0, 1);
    if (window.RoomStreet && RoomStreet.ev && RoomStreet.ev(c, e, Y, dark) === true) { c.restore(); continue; }
    const walk = (xx, s, o) => fig(c, xx, Y, s || .55, (o && o.col) || col, Object.assign({ legs: wk * 6, armL: wk * .5, armR: -wk * .5 }, o || {}));
    switch (e.k) {
      case 'dog': walk(x); c.fillStyle = col; c.fillRect(x + 18 * d, Y - 12, 20, 8); c.beginPath(); c.arc(x + 40 * d, Y - 14, 5, 0, 7); c.fill(); c.fillRect(x + 20 * d, Y - 5, 3, 5 + wk * 2); c.fillRect(x + 34 * d, Y - 5, 3, 5 - wk * 2);
        c.strokeStyle = col; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 14 * d, Y - 36); c.lineTo(x + 38 * d, Y - 16); c.stroke(); break;
      case 'courier': { c.strokeStyle = col; c.lineWidth = 3; c.beginPath(); c.arc(x - 14, Y - 9, 9, 0, 7); c.arc(x + 14, Y - 9, 9, 0, 7); c.stroke(); c.beginPath(); c.moveTo(x - 14, Y - 9); c.lineTo(x, Y - 24); c.lineTo(x + 14, Y - 9); c.stroke();
        fig(c, x, Y - 18, .45, col, { legs: Math.sin(t * 12) * 5, armL: 1.2 * d, armR: 1.2 * d }); c.fillStyle = '#f2b134'; c.fillRect(x - 10 - 12 * d, Y - 58, 20, 16); break; }
      case 'jogger': fig(c, x, Y - Math.abs(Math.sin(t * 12)) * 4, .55, col, { legs: Math.sin(t * 12) * 10, armL: Math.sin(t * 12) * 1.1, armR: -Math.sin(t * 12) * 1.1 }); c.fillStyle = cc; c.fillRect(x - 6, Y - 47, 12, 4); break;
      case 'pigeons': for (let i = 0; i < 5; i++) { const fly = t > e.dur - 3 ? (t - e.dur + 3) * 60 : 0, px = x - 50 + i * 24 + (fly ? fly * (i % 2 ? 1 : -1) : 0), py = Y - 4 - fly * 1.2 - (Math.sin(t * 6 + i) > .7 ? 2 : 0);
        c.fillStyle = '#7d8590'; c.beginPath(); c.ellipse(px, py, 6, 4, 0, 0, 7); c.fill(); c.beginPath(); c.arc(px + 5, py - 3 + (Math.sin(t * 5 + i) > 0 ? 2 : 0), 2.6, 0, 7); c.fill();
        if (fly) { c.beginPath(); c.moveTo(px, py); c.lineTo(px - 8, py - 6 * Math.sin(t * 20)); c.lineTo(px + 8, py - 6 * Math.sin(t * 20)); c.fill(); } } break;
      case 'umbrella': walk(x); c.fillStyle = cc; c.beginPath(); c.arc(x + 4 * d, Y - 72, 26, Math.PI, 0); c.fill(); c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); c.moveTo(x + 4 * d, Y - 72); c.lineTo(x + 4 * d, Y - 44); c.stroke(); break;
      case 'stroller': walk(x); c.fillStyle = cc; c.beginPath(); c.arc(x + 30 * d, Y - 22, 13, Math.PI, 0); c.fill(); c.fillRect(x + 17 * d - (d < 0 ? 26 : 0), Y - 22, 26, 8); c.fillStyle = '#111'; c.beginPath(); c.arc(x + 22 * d, Y - 4, 4, 0, 7); c.arc(x + 38 * d, Y - 4, 4, 0, 7); c.fill(); break;
      case 'grandma': walk(x, .5, { head: .25 * d }); c.fillStyle = cc; c.fillRect(x - 22, Y - 34, 10, 12); c.fillRect(x + 12, Y - 34, 10, 12); break;
      case 'kids': { const bx = x + Math.sin(t * 2.2) * 50, by = Y - 6 - Math.abs(Math.sin(t * 4.4)) * 28; fig(c, x - 60, Y, .4, col, { legs: Math.sin(t * 4.4) * 8, armL: .6 }); fig(c, x + 60, Y, .4, col, { legs: -Math.sin(t * 4.4) * 8, armR: -.6 });
        c.fillStyle = '#fff'; c.beginPath(); c.arc(bx, by, 6, 0, 7); c.fill(); c.fillStyle = '#222'; c.fillRect(bx - 2, by - 2, 4, 4); break; }
      case 'sweeper': walk(x, .55, { armL: 1.1 + Math.sin(t * 3) * .4, armR: 1.1 + Math.sin(t * 3) * .4, legs: Math.sin(t * 3) * 3 }); c.fillStyle = '#f39c12'; c.fillRect(x - 6, Y - 46, 12, 4); c.strokeStyle = '#8a6a3a'; c.lineWidth = 2; c.beginPath(); c.moveTo(x + 10, Y - 46); c.lineTo(x + 24 + Math.sin(t * 3) * 8, Y); c.stroke(); break;
      case 'icecream': walk(x - 26 * d); c.fillStyle = '#f8f3e6'; c.fillRect(x - 16, Y - 40, 40, 30); c.fillStyle = '#ff8fb3'; c.beginPath(); c.arc(x + 4, Y - 52, 18, Math.PI, 0); c.fill(); c.fillStyle = '#111'; c.beginPath(); c.arc(x - 6, Y - 6, 5, 0, 7); c.arc(x + 16, Y - 6, 5, 0, 7); c.fill();
        c.fillStyle = '#c98a4a'; c.beginPath(); c.moveTo(x - 2, Y - 26); c.lineTo(x + 4, Y - 14); c.lineTo(x + 10, Y - 26); c.fill(); c.fillStyle = '#ffe0f0'; c.beginPath(); c.arc(x + 4, Y - 28, 5, 0, 7); c.fill(); break;
      case 'skate': c.fillStyle = cc; c.fillRect(x - 18, Y - 6, 36, 4); c.fillStyle = '#222'; c.beginPath(); c.arc(x - 12, Y - 1, 3, 0, 7); c.arc(x + 12, Y - 1, 3, 0, 7); c.fill();
        fig(c, x, Y - 7 - (Math.sin(t * 2) > .95 ? 16 : 0), .55, col, { legs: 6, armL: 1.3, armR: -1.3, head: Math.sin(t * 10) * .3, hair: true }); break;
      case 'mail': walk(x); c.fillStyle = '#2e86de'; c.fillRect(x - 6, Y - 50, 12, 6); c.fillStyle = '#8a5a2b'; c.fillRect(x - 16 * d - 6, Y - 44, 14, 16); c.fillStyle = '#fff'; c.fillRect(x - 16 * d - 3, Y - 52 + Math.sin(t * 3) * 2, 9, 6); break;
      case 'couple': walk(x - 12); walk(x + 12, .5); c.fillStyle = '#ff5d8f'; if (Math.sin(t * 1.5) > .8) { c.font = '14px serif'; c.fillText('♥', x - 4, Y - 70 - (t * 20 % 30)); } break;
      case 'scooter': c.strokeStyle = col; c.lineWidth = 3; c.beginPath(); c.moveTo(x - 14, Y - 4); c.lineTo(x + 14, Y - 4); c.lineTo(x + 14 * d, Y - 40); c.stroke(); c.fillStyle = '#111'; c.beginPath(); c.arc(x - 14, Y - 3, 4, 0, 7); c.arc(x + 14, Y - 3, 4, 0, 7); c.fill();
        fig(c, x, Y - 6, .5, col, { legs: 3, armL: -1.2 * d, armR: -1.2 * d }); break;
      case 'cat': c.fillStyle = col; c.beginPath(); c.ellipse(x, Y - 10, 13, 6, 0, 0, 7); c.fill(); c.beginPath(); c.arc(x + 13 * d, Y - 16, 5, 0, 7); c.fill(); c.beginPath(); c.moveTo(x + 10 * d, Y - 20); c.lineTo(x + 11 * d, Y - 26); c.lineTo(x + 14 * d, Y - 21); c.fill();
        c.strokeStyle = col; c.lineWidth = 2.5; c.beginPath(); c.moveTo(x - 12 * d, Y - 12); c.quadraticCurveTo(x - 22 * d, Y - 28 + wk * 4, x - 18 * d, Y - 30); c.stroke(); c.fillRect(x - 8, Y - 6, 2, 6 + wk); c.fillRect(x + 6, Y - 6, 2, 6 - wk); break;
      case 'painter': fig(c, x - 20, Y, .55, col, { armR: -1.6 + Math.sin(t * 4) * .3 }); c.fillStyle = '#8a6a3a'; c.fillRect(x + 6, Y - 52, 3, 52); c.fillRect(x + 30, Y - 52, 3, 52); c.fillStyle = '#f3efe4'; c.fillRect(x + 2, Y - 74, 36, 30);
        c.fillStyle = cc; c.fillRect(x + 6, Y - 70, Math.min(28, t * 2), 10); c.fillStyle = '#5dade2'; c.fillRect(x + 6, Y - 58, Math.min(28, Math.max(0, t - 6) * 2.5), 10); break;
      case 'tea': { c.fillStyle = col; c.fillRect(x - 22, Y - 34, 44, 4); c.fillRect(x - 2, Y - 34, 4, 34); const sip = Math.max(0, Math.sin(t * .9));
        fig(c, x - 30, Y, .55, col, { armR: -1.6 + sip * -1.2, armL: .2, legs: 10 }); c.fillStyle = '#fff'; c.fillRect(x - 14 + sip * -6, Y - 42 - sip * 18, 8, 7); break; }
      case 'balloon': { const r = Math.min(1, t / 3); walk(x, .45, { legs: 0, armR: -2.6 }); const by = Y - 96 - (t > e.dur - 5 ? (t - e.dur + 5) * 40 : 0);
        c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 10, Y - 60); c.lineTo(x + 12, by + 14); c.stroke(); c.fillStyle = cc; c.beginPath(); c.ellipse(x + 12, by, 12 * r, 15 * r, 0, 0, 7); c.fill(); break; }
      case 'window': { const h = WX.houses[(e.seed * 3 | 0) % WX.houses.length]; if (h && h.wins[0]) { const w = h.wins[(e.seed * 11 | 0) % h.wins.length]; c.fillStyle = 'rgba(255,220,140,.9)'; c.fillRect(w[0], w[1], 14, 18); fig(c, w[0] + 7, w[1] + 18, .18, col, { armR: -2.6 + Math.sin(t * 6) * .5, up: true }); } break; }
      case 'duel': { const sw = Math.sin(t * 5), lu = Math.max(0, Math.sin(t * 2.5)) * 14; fig(c, x - 34 + lu, Y, .6, col, { armR: -1.8 + sw * .9, armL: .6, legs: 8, up: true }); fig(c, x + 34 - lu, Y, .6, col, { armL: 1.8 - sw * .9, armR: -.6, legs: 8, up: true });
        c.strokeStyle = '#d8dde4'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(x - 20 + lu, Y - 62); c.lineTo(x - 6 + lu + sw * 6, Y - 72 - sw * 8); c.moveTo(x + 20 - lu, Y - 62); c.lineTo(x + 6 - lu - sw * 6, Y - 72 + sw * 8); c.stroke(); break; }
      case 'sax': fig(c, x, Y, .6, col, { armL: .9, armR: -.9, head: Math.sin(t * 2) * .3, legs: 5 }); c.strokeStyle = '#d9a63a'; c.lineWidth = 4; c.beginPath(); c.moveTo(x + 2, Y - 54); c.quadraticCurveTo(x + 4, Y - 30, x + 14, Y - 34); c.stroke();
        c.fillStyle = 'rgba(255,230,170,.8)'; c.font = '14px serif'; c.fillText('♪', x + 16 + Math.sin(t * 2) * 6, Y - 70 - (t * 20 % 40)); break;
      case 'break': { const a = t * 9; c.save(); c.translate(x, Y - 18); c.rotate(Math.sin(t * 1.5) > 0 ? a : 0); fig(c, 0, 18, .5, col, { up: true, armL: 2.8, armR: -2.8, legs: 14 + Math.sin(a) * 8 }); c.restore(); c.fillStyle = '#444'; c.fillRect(x - 30, Y - 2, 60, 3); break; }
      case 'drone': { const y = 250 + Math.sin(t * 2) * 12; c.fillStyle = '#222'; c.fillRect(x - 14, y - 3, 28, 6); for (const sd of [-1, 1]) { c.fillStyle = `hsl(${(t * 200 + sd * 90) % 360} 90% 60%)`; c.beginPath(); c.arc(x + sd * 16, y, 4 + b * 3, 0, 7); c.fill(); } break; }
      case 'dance': fig(c, x, Y, .55, col, { up: true, armL: 2.4 + Math.sin(t * 6) * .4, armR: -2.4 - Math.cos(t * 6) * .4, legs: Math.abs(Math.sin(t * 6)) * 8, jump: beat ? 6 : 0 }); break;
      case 'bang': fig(c, x, Y, .6, col, { head: Math.sin(t * 12) * (.7 + b), hair: true, armL: 2.6, armR: -.4, up: true, legs: 5 }); break;
      /* ---------------- большие события ---------------- */
      case 'busker': { fig(c, x, Y, .6, col, { armL: .7 + Math.sin(t * 9) * .2, armR: -1, head: Math.sin(t * 2) * .2, legs: 5 }); c.fillStyle = '#a8662f'; c.beginPath(); c.ellipse(x + 4, Y - 40, 12, 9, -.5, 0, 7); c.fill(); c.strokeStyle = '#a8662f'; c.lineWidth = 3; c.beginPath(); c.moveTo(x + 12, Y - 46); c.lineTo(x + 34, Y - 64); c.stroke();
        c.fillStyle = '#3a2a1a'; c.fillRect(x + 22, Y - 6, 30, 6); for (let i = 0; i < Math.min(9, t / 3); i++) { c.fillStyle = '#ffd24a'; c.fillRect(x + 25 + i * 3, Y - 8, 2, 2); }
        for (let i = 0; i < 3; i++) { const sx = x - 70 - i * 30; if (t > 3 + i * 4) fig(c, sx, Y, .5, col, { head: Math.sin(t * 3 + i) * .25, armL: .2, armR: -.2 }); }
        c.fillStyle = 'rgba(255,230,170,.85)'; c.font = '16px serif'; c.fillText('♫', x + 30 + Math.sin(t * 2) * 8, Y - 80 - (t * 24 % 50)); break; }
      case 'parade': for (let i = 0; i < 6; i++) { const px = x - i * 34 * d, st = Math.sin(t * 7 + i); fig(c, px, Y - Math.abs(st) * 3, .5, i % 2 ? '#c0392b' : '#2e86de', { legs: st * 8, armL: 2.4, armR: -2.4, up: true });
        c.fillStyle = '#f5f0e1'; c.fillRect(px - 5, Y - 66, 10, 8); if (i === 0) { c.fillStyle = '#ffd24a'; c.fillRect(px + 8, Y - 110, 3, 60); c.fillStyle = EVC.coat[(t * 2 | 0) % 7]; c.fillRect(px + 11, Y - 110, 26, 16); }
        if (i === 2) { c.fillStyle = '#eee'; c.beginPath(); c.ellipse(px, Y - 42, 10, 7, 0, 0, 7); c.fill(); } } break;
      case 'fireworks': { if (!e.p.length || Math.random() < .03 + b * .05) e.p.push({ x: rnd(120, 420), y: rnd(60, 180), t: 0, h: Math.random() * 360 });
        for (const f of e.p) { f.t += 1 / 30; const r = f.t * 70, a = Math.max(0, 1 - f.t); for (let i = 0; i < 14; i++) { const an = i / 14 * 6.283; c.fillStyle = `hsla(${f.h},90%,65%,${a})`; c.fillRect(f.x + Math.cos(an) * r, f.y + Math.sin(an) * r + f.t * f.t * 20, 3, 3); } }
        e.p = e.p.filter(f => f.t < 1.2); break; }
      case 'sabers': { const sw = Math.sin(t * 4), lu = Math.max(0, Math.sin(t * 1.7)) * 20, cl = Math.abs(sw) > .95;
        fig(c, x - 40 + lu, Y, .62, col, { armR: -1.6 + sw, legs: 9, up: true, jump: Math.max(0, Math.sin(t * 1.3)) * 12 }); fig(c, x + 40 - lu, Y, .62, col, { armL: 1.6 - sw, legs: 9, up: true });
        c.save(); c.lineCap = 'round'; c.shadowBlur = 14; for (const [sx, cl2, sg] of [[x - 24 + lu, '#4fd2ff', 1], [x + 24 - lu, '#ff4f6a', -1]]) { c.shadowColor = cl2; c.strokeStyle = cl2; c.lineWidth = 4; c.beginPath(); c.moveTo(sx, Y - 64); c.lineTo(x + sg * -4 + sw * 10 * sg, Y - 98 - sw * 10); c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke(); }
        c.restore(); if (cl) { c.fillStyle = '#fff'; c.beginPath(); c.arc(x, Y - 96, 6, 0, 7); c.fill(); } break; }
      case 'robot': { const ph = (t * .5) % 1, hop = Math.sin(ph * Math.PI) * 120, ry = 200 - hop; c.save(); c.translate(x, ry); c.fillStyle = dark > .4 ? '#3a3f4a' : '#7d8794';
        c.fillRect(-30, -90, 60, 70); c.fillRect(-20, -120, 40, 28); c.fillStyle = '#ff3b3b'; c.fillRect(-12, -110, 24, 6); c.fillStyle = dark > .4 ? '#2a2e36' : '#5d6672'; c.fillRect(-26, -20, 18, 60 - hop * .2); c.fillRect(8, -20, 18, 60 - hop * .2); c.fillRect(-46, -86, 14, 54); c.fillRect(32, -86, 14, 54);
        if (hop > 40) { c.fillStyle = 'rgba(255,160,60,.8)'; c.beginPath(); c.moveTo(-26, 40); c.lineTo(-17, 70 + Math.random() * 20); c.lineTo(-8, 40); c.moveTo(8, 40); c.lineTo(17, 70 + Math.random() * 20); c.lineTo(26, 40); c.fill(); } c.restore(); break; }
      case 'ufo': { const ux = x + Math.sin(t * .7) * 60, uy = 110 + Math.sin(t * 1.3) * 10; c.fillStyle = 'rgba(160,255,200,.22)'; if (Math.sin(t * .5) > 0) { c.beginPath(); c.moveTo(ux - 16, uy + 8); c.lineTo(ux - 50, Y); c.lineTo(ux + 50, Y); c.lineTo(ux + 16, uy + 8); c.fill();
          c.fillStyle = '#5a6b4a'; const cy = Y - 18 - ((t * 20) % (Y - uy - 30)); c.fillRect(ux - 8, cy, 16, 18); }
        c.fillStyle = '#9aa4b2'; c.beginPath(); c.ellipse(ux, uy, 46, 12, 0, 0, 7); c.fill(); c.fillStyle = 'rgba(170,230,255,.8)'; c.beginPath(); c.arc(ux, uy - 6, 16, Math.PI, 0); c.fill();
        for (let i = 0; i < 5; i++) { c.fillStyle = `hsl(${(i * 70 + t * 300) % 360} 90% 60%)`; c.beginPath(); c.arc(ux - 32 + i * 16, uy + 3, 3, 0, 7); c.fill(); } break; }
      case 'dragon': { const dy = 120 + Math.sin(t * 1.4) * 20, fl = Math.sin(t * 6) * 22; c.fillStyle = dark > .4 ? '#1a3a2a' : '#2e7d4f'; c.save(); c.translate(x, dy); c.scale(d, 1);
        c.beginPath(); c.ellipse(0, 0, 50, 14, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(-10, -4); c.lineTo(-30, -40 - fl); c.lineTo(20, -6); c.fill(); c.beginPath(); c.moveTo(46, -6); c.quadraticCurveTo(64, -20, 74, -12); c.lineTo(70, 0); c.fill();
        c.beginPath(); c.moveTo(-48, 0); c.quadraticCurveTo(-80, 10, -96, -6); c.lineTo(-90, 6); c.fill();
        if (Math.sin(t * .9) > .5) { const g = c.createLinearGradient(74, -6, 150, 0); g.addColorStop(0, 'rgba(255,220,90,.95)'); g.addColorStop(1, 'rgba(255,80,20,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(72, -8); c.lineTo(150, -24); c.lineTo(150, 14); c.fill(); } c.restore(); break; }
      case 'kaiju': { const ky = 330, st = Math.sin(t * 1.6); c.fillStyle = dark > .4 ? 'rgba(20,30,28,.92)' : 'rgba(60,80,70,.92)'; c.save(); c.translate(x, ky + Math.abs(st) * 4); c.scale(d, 1);
        c.beginPath(); c.moveTo(-40, 0); c.lineTo(-34, -150); c.quadraticCurveTo(-20, -200, 10, -210); c.quadraticCurveTo(40, -208, 44, -186); c.lineTo(30, -170); c.lineTo(20, -120); c.lineTo(40, 0); c.fill();
        for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(-34 + i * 2, -60 - i * 24); c.lineTo(-52 + i * 3, -70 - i * 24); c.lineTo(-30 + i * 3, -80 - i * 24); c.fill(); }
        c.fillStyle = '#ffe066'; c.fillRect(24, -196, 8, 4); if (beat) { c.fillStyle = 'rgba(120,220,255,.6)'; c.beginPath(); c.moveTo(44, -188); c.lineTo(140, -230); c.lineTo(140, -150); c.fill(); } c.restore(); break; }
      case 'airballoon': { const ay = 140 + Math.sin(t * .8) * 10; c.fillStyle = cc; c.beginPath(); c.arc(x, ay, 34, Math.PI * .85, Math.PI * .15); c.lineTo(x + 10, ay + 40); c.lineTo(x - 10, ay + 40); c.fill(); c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(x - 6, ay - 34, 12, 60);
        c.fillStyle = '#8a5a2b'; c.fillRect(x - 8, ay + 46, 16, 10); c.strokeStyle = '#555'; c.lineWidth = 1; c.beginPath(); c.moveTo(x - 10, ay + 40); c.lineTo(x - 8, ay + 46); c.moveTo(x + 10, ay + 40); c.lineTo(x + 8, ay + 46); c.stroke(); break; }
      case 'meteors': { if (Math.random() < .08) e.p.push({ x: rnd(100, 520), y: -10, t: 0 }); for (const m of e.p) { m.t += 1 / 30; const mx = m.x - m.t * 260, my = m.y + m.t * 200; const g = c.createLinearGradient(mx, my, mx + 40, my - 30); g.addColorStop(0, 'rgba(255,255,230,.95)'); g.addColorStop(1, 'rgba(255,255,230,0)');
          c.strokeStyle = g; c.lineWidth = 2; c.beginPath(); c.moveTo(mx, my); c.lineTo(mx + 40, my - 30); c.stroke(); } e.p = e.p.filter(m => m.t < 1.4); break; }
      case 'flashmob': for (let i = 0; i < 7; i++) { const px = x - 120 + i * 40, ph = beat ? 1 : 0; fig(c, px, Y, .48, i === 3 ? '#e84393' : col, { up: true, armL: 2.6 - ph * 1.2, armR: -2.6 + ph * 1.2, legs: 4 + ph * 6, jump: ph * 8 }); } break;
      case 'firebreather': { fig(c, x, Y, .6, col, { armL: 1.2, armR: -1.2, head: .3, legs: 6 }); if (Math.sin(t * 1.3) > .2) { const g = c.createRadialGradient(x + 20, Y - 62, 2, x + 50, Y - 80, 50); g.addColorStop(0, 'rgba(255,240,140,.95)'); g.addColorStop(.6, 'rgba(255,110,20,.7)'); g.addColorStop(1, 'rgba(255,60,0,0)');
          c.fillStyle = g; c.beginPath(); c.ellipse(x + 54, Y - 84, 46 + Math.random() * 8, 22, -.4, 0, 7); c.fill(); } break; }
      case 'juggler': { fig(c, x, Y, .6, col, { armL: 1.4 + Math.sin(t * 8) * .3, armR: -1.4 - Math.cos(t * 8) * .3, up: true, legs: 5 }); for (let i = 0; i < 3; i++) { const a = t * 4 + i * 2.094; c.fillStyle = EVC.coat[i]; c.beginPath(); c.arc(x + Math.cos(a) * 22, Y - 100 - Math.abs(Math.sin(a)) * 30, 5, 0, 7); c.fill(); } break; }
      case 'duck': { const dy = 110 + Math.sin(t) * 8; c.fillStyle = '#ffd93b'; c.beginPath(); c.ellipse(x, dy, 50, 30, 0, 0, 7); c.fill(); c.beginPath(); c.arc(x + 36 * d, dy - 36, 22, 0, 7); c.fill(); c.fillStyle = '#ff8c1a'; c.beginPath(); c.ellipse(x + 60 * d, dy - 32, 12, 6, 0, 0, 7); c.fill();
        c.fillStyle = '#111'; c.beginPath(); c.arc(x + 42 * d, dy - 42, 3, 0, 7); c.fill(); c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, dy + 30); c.lineTo(x - 10 * d, Y - 40); c.stroke(); break; }
      case 'zeppelin': { const zy = 90; c.fillStyle = '#c9ccd3'; c.beginPath(); c.ellipse(x, zy, 90, 26, 0, 0, 7); c.fill(); c.fillStyle = '#7d8189'; c.fillRect(x - 20, zy + 22, 40, 10); c.fillStyle = EVC.coat[(e.seed * 5 | 0) % 7]; c.fillRect(x - 60, zy - 10, 120, 18);
        c.fillStyle = '#fff'; c.font = 'bold 13px Arial'; c.textAlign = 'center'; c.fillText(['♪ MUSIC ♪', 'LOUDER!', 'NO SKIP', '33⅓ RPM'][(e.seed * 4 | 0) % 4], x, zy + 4); c.textAlign = 'start'; break; }
      case 'heli': { const hy = 120 + Math.sin(t * 2) * 6; c.fillStyle = '#2a2e36'; c.beginPath(); c.ellipse(x, hy, 26, 12, 0, 0, 7); c.fill(); c.fillRect(x - 60 * d, hy - 4, 40 * d, 5); c.strokeStyle = '#2a2e36'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 40 * Math.cos(t * 40), hy - 16); c.lineTo(x + 40 * Math.cos(t * 40), hy - 16); c.stroke();
        if (dark > .3) { c.fillStyle = 'rgba(255,255,220,.18)'; c.beginPath(); c.moveTo(x - 4, hy + 10); c.lineTo(x - 40 + Math.sin(t) * 60, Y); c.lineTo(x + 20 + Math.sin(t) * 60, Y); c.fill(); } break; }
      case 'ghosts': for (let i = 0; i < 3; i++) { const gx = x - i * 40 * d, gy = Y - 40 - Math.sin(t * 3 + i) * 10; c.fillStyle = 'rgba(240,245,255,.75)'; c.beginPath(); c.arc(gx, gy - 10, 14, Math.PI, 0); c.lineTo(gx + 14, gy + 14); for (let k = 0; k < 4; k++) c.lineTo(gx + 14 - (k + .5) * 7, gy + (k % 2 ? 14 : 8)); c.lineTo(gx - 14, gy + 14); c.fill();
        c.fillStyle = '#111'; c.fillRect(gx - 6, gy - 12, 3, 5); c.fillRect(gx + 3, gy - 12, 3, 5); } break;
      case 'aurora': for (let i = 0; i < 3; i++) { c.fillStyle = `hsla(${130 + i * 60 + Math.sin(t) * 20},90%,60%,${.18 + b * .12})`; c.beginPath(); c.moveTo(0, 60 + i * 30); for (let xx = 0; xx <= 560; xx += 40) c.lineTo(xx, 60 + i * 30 + Math.sin(xx * .02 + t * (1 + i * .3)) * 26); c.lineTo(560, 0); c.lineTo(0, 0); c.fill(); } break;
      case 'mimes': { const bx = x; fig(c, bx, Y, .55, '#f4f4f4', { armL: 1.6, armR: -1.6, legs: 3 }); c.strokeStyle = 'rgba(255,255,255,.25)'; c.strokeRect(bx + 18 + Math.sin(t * 2) * 2, Y - 90, 1, 80);
        fig(c, bx + 60, Y, .55, '#f4f4f4', { armL: Math.sin(t * 2) * 1.5, armR: -1, legs: 4, head: Math.sin(t) * .3 }); c.fillStyle = '#111'; c.fillRect(bx - 6, Y - 58, 12, 3); c.fillRect(bx + 54, Y - 58, 12, 3); break; }
      case 'knights': { for (let i = 0; i < 2; i++) { const kx = x - i * 60 * d, gl = Math.sin(t * 6 + i * 3); c.fillStyle = i ? '#f3efe4' : '#3a2a20'; c.beginPath(); c.ellipse(kx, Y - 26, 26, 12, 0, 0, 7); c.fill(); c.fillRect(kx + 18 * d, Y - 48, 10, 24); c.fillRect(kx - 18, Y - 16, 5, 16 + gl * 2); c.fillRect(kx + 14, Y - 16, 5, 16 - gl * 2);
          fig(c, kx, Y - 32, .4, '#9aa4b2', { legs: 10, armR: -1.4 * d }); c.strokeStyle = '#c9a45c'; c.lineWidth = 2; c.beginPath(); c.moveTo(kx, Y - 60); c.lineTo(kx + 50 * d, Y - 76); c.stroke(); } break; }
      case 'tornado': { for (let i = 0; i < 10; i++) { const ty = 120 + i * 24, w = 8 + i * 6; c.strokeStyle = `rgba(150,150,160,${.25 + i * .04})`; c.lineWidth = 6; c.beginPath(); c.ellipse(x + Math.sin(t * 3 + i * .5) * (10 - i), ty, w, 6, 0, 0, 7); c.stroke(); }
        c.save(); c.translate(x + 30 * Math.cos(t * 3), 160 + 20 * Math.sin(t * 3)); c.rotate(t * 5); c.fillStyle = '#a0522d'; c.fillRect(-6, -4, 12, 8); c.restore(); break; }
      case 'dino': { const st = Math.sin(t * 5); c.fillStyle = dark > .4 ? '#1c2a20' : '#4f7a46'; c.save(); c.translate(x, Y); c.scale(d, 1); c.beginPath(); c.ellipse(0, -46, 34, 18, -.15, 0, 7); c.fill(); c.beginPath(); c.moveTo(24, -58); c.lineTo(40, -92); c.lineTo(66, -88); c.lineTo(62, -76); c.lineTo(44, -70); c.lineTo(32, -44); c.fill();
        c.beginPath(); c.moveTo(-30, -48); c.lineTo(-74, -40 + st * 4); c.lineTo(-30, -38); c.fill(); c.fillRect(-14, -34, 9, 34 + st * 3); c.fillRect(8, -34, 9, 34 - st * 3); c.fillStyle = '#fff'; c.fillRect(48, -86, 4, 4); c.restore(); break; }
      case 'rainbow': { for (let i = 0; i < 6; i++) { c.strokeStyle = `hsla(${i * 50},90%,60%,${.35 * Math.min(1, t / 4)})`; c.lineWidth = 8; c.beginPath(); c.arc(300, 360, 200 - i * 8, Math.PI, 0); c.stroke(); } break; }
    }
    c.restore();
  }
}

/* ---- стены и дерево: фактуры рисуются в canvas, у каждого кирпича свой оттенок ---- */
const WALL_TEX = {};
function wallTex(kind) {
  if (WALL_TEX[kind]) return WALL_TEX[kind];
  const c = document.createElement('canvas'), W = 480, H = 352; c.width = W; c.height = H;
  const g = c.getContext('2d');
  const speck = (n, a, col) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${col},${rnd(a * .3, a)})`; g.fillRect(rnd(0, W), rnd(0, H), rnd(.6, 2.2), rnd(.6, 2.2)); } };
  const blot = (n, r, col, a) => { for (let i = 0; i < n; i++) { const x = rnd(0, W), y = rnd(0, H), rr = rnd(r * .4, r); const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); } };
  if (kind === 'brick' || kind === 'whitebrick') {
    const white = kind === 'whitebrick';
    g.fillStyle = white ? '#cfc8bd' : '#6b4a3e'; g.fillRect(0, 0, W, H); // раствор
    const bw = 120, bh = 44;
    for (let r = 0; r < H / bh; r++) for (let k = -1; k < W / bw + 1; k++) {
      const x = k * bw + (r % 2 ? bw / 2 : 0) + 2, y = r * bh + 2, w = bw - 5, h = bh - 5;
      const base = white ? [236, 232, 224] : [150 + rnd(-22, 22), 70 + rnd(-14, 14), 52 + rnd(-10, 10)];
      const v = rnd(-.1, .1);
      g.fillStyle = `rgb(${base.map(x => x * (1 + v) | 0).join(',')})`;
      g.beginPath(); g.moveTo(x + rnd(0, 2), y + rnd(0, 2)); g.lineTo(x + w - rnd(0, 2), y + rnd(0, 2)); g.lineTo(x + w - rnd(0, 2), y + h - rnd(0, 2)); g.lineTo(x + rnd(0, 2), y + h - rnd(0, 2)); g.fill();
      const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, 'rgba(255,255,255,.10)'); gr.addColorStop(1, 'rgba(0,0,0,.14)'); g.fillStyle = gr; g.fillRect(x, y, w, h);
      if (!white && Math.random() < .3) { g.fillStyle = 'rgba(40,20,15,.25)'; g.fillRect(x + rnd(0, w - 30), y + rnd(0, h - 10), rnd(10, 30), rnd(3, 8)); }
      if (Math.random() < .25) { g.fillStyle = white ? 'rgba(150,140,130,.5)' : 'rgba(70,40,30,.6)'; g.beginPath(); g.arc(x + (Math.random() < .5 ? 2 : w - 2), y + rnd(2, h - 2), rnd(2, 5), 0, 7); g.fill(); } // сколы
    }
    speck(2600, .22, white ? '120,110,100' : '30,15,10'); speck(900, .12, '255,255,255');
    blot(8, 90, white ? '180,170,160' : '20,10,8', .12);
  } else if (kind === 'panels') {
    for (let x = 0; x < W; x += 80) {
      const t = rnd(-.08, .08); g.fillStyle = `rgb(${122 * (1 + t) | 0},${82 * (1 + t) | 0},${54 * (1 + t) | 0})`; g.fillRect(x, 0, 80, H);
      for (let i = 0; i < 26; i++) { g.strokeStyle = `rgba(${Math.random() < .5 ? '40,20,10' : '200,150,100'},${rnd(.06, .2)})`; g.lineWidth = rnd(.5, 1.6); const lx = x + rnd(4, 76); g.beginPath(); g.moveTo(lx, 0); g.bezierCurveTo(lx + rnd(-6, 6), H / 3, lx + rnd(-6, 6), H * 2 / 3, lx + rnd(-3, 3), H); g.stroke(); }
      if (Math.random() < .6) { const ky = rnd(30, H - 30), kx = x + rnd(15, 65); g.fillStyle = 'rgba(60,30,15,.45)'; g.beginPath(); g.ellipse(kx, ky, 5, 10, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(60,30,15,.25)'; g.beginPath(); g.ellipse(kx, ky, 9, 18, 0, 0, 7); g.stroke(); }
      g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, 0, 2, H); g.fillStyle = 'rgba(255,220,170,.12)'; g.fillRect(x + 2, 0, 1, H);
    }
    speck(1200, .15, '20,10,5');
  } else if (kind === 'foam') {
    g.fillStyle = '#2b2b33'; g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 60) for (let x = 0; x < W; x += 60) {
      const vert = ((x + y) / 60) % 2;
      for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(${i % 2 ? '0,0,0' : '255,255,255'},${i % 2 ? .22 : .06})`; vert ? g.fillRect(x + i * 10, y, 10, 60) : g.fillRect(x, y + i * 10, 60, 10); }
      g.strokeStyle = 'rgba(0,0,0,.5)'; g.strokeRect(x + .5, y + .5, 59, 59);
    }
    speck(3500, .25, '0,0,0'); speck(1200, .08, '255,255,255');
  } else { // штукатурка/краска: пятна, шероховатость, лёгкие трещинки
    const base = { grey: [141, 144, 150], beige: [216, 195, 165], sage: [143, 165, 140], navy: [38, 50, 79] }[kind] || [141, 144, 150];
    g.fillStyle = `rgb(${base.join(',')})`; g.fillRect(0, 0, W, H);
    blot(40, 70, '255,255,255', .05); blot(40, 70, '0,0,0', .05);
    speck(5000, .12, '0,0,0'); speck(3000, .1, '255,255,255');
    for (let i = 0; i < 4; i++) { g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = .7; let x = rnd(0, W), y = rnd(0, H); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += rnd(-14, 14); y += rnd(4, 14); g.lineTo(x, y); } g.stroke(); }
  }
  return (WALL_TEX[kind] = c.toDataURL('image/jpeg', .86));
}
let woodTex = '';
function woodGrain() {
  if (woodTex) return woodTex;
  const c = document.createElement('canvas'), W = 512, H = 128; c.width = W; c.height = H;
  const g = c.getContext('2d');
  for (let i = 0; i < 70; i++) {
    const y = rnd(0, H), a = rnd(.03, .14);
    g.strokeStyle = `rgba(${Math.random() < .6 ? '50,25,10' : '255,230,190'},${a})`; g.lineWidth = rnd(.5, 2);
    g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= W; x += 32) g.lineTo(x, y + Math.sin(x / rnd(40, 90) + i) * rnd(1, 4)); g.stroke();
  }
  for (let i = 0; i < 3; i++) { const x = rnd(40, W - 40), y = rnd(20, H - 20); for (let r = 2; r < 18; r += 3) { g.strokeStyle = `rgba(60,30,12,${.25 - r / 90})`; g.beginPath(); g.ellipse(x, y, r * 2.2, r * .7, 0, 0, 7); g.stroke(); } }
  return (woodTex = c.toDataURL('image/png'));
}
function applyTextures() {
  if (!root) return;
  root.style.setProperty('--tx-wall', `url(${wallTex(state.wall)})`);
  root.style.setProperty('--tx-wood', `url(${woodGrain()})`);
}

/* ================= машины на улице ================= */
// Две полосы: дальняя (едут влево, чуть меньше) и ближняя (вправо). Машины держат дистанцию и не проезжают
// друг сквозь друга; лоурайдер под бас останавливается и прыгает — остальные ждут за ним.
const CARS = { list: [], next: 3 };
const CAR_COL = ['#c0392b', '#f4f1ea', '#1e1e24', '#a9adb5', '#f2c94c', '#2e8b57', '#e67e22', '#3a6ea5', '#8e44ad', '#7f5539'];
const CAR_LEN = { sedan: 118, hatch: 96, van: 132, low: 130 };
function spawnCar(type) {
  const W = WIN.w, lane = type === 'low' ? 1 : (Math.random() < .5 ? 0 : 1), dir = lane ? 1 : -1;
  type = type || ['sedan', 'sedan', 'hatch', 'van'][(Math.random() * 4) | 0];
  const len = CAR_LEN[type] * (lane ? 1 : .78), x = dir > 0 ? -len - 10 : W + 10;
  if (CARS.list.some(k => k.lane === lane && Math.abs(k.x - x) < len + 60)) return false;
  const vmax = type === 'low' ? 70 : rnd(80, 140) * (lane ? 1 : .85);
  CARS.list.push({ type, lane, dir, x, len, v: vmax, vmax, col: type === 'low' ? '#6c2bd9' : CAR_COL[(Math.random() * CAR_COL.length) | 0], t: 0, wa: 0, stop: type === 'low' ? rnd(W * .55, W * .8) : null, hold: type === 'low' ? rnd(7, 11) : 0 });
  return true;
}
function carsStep(dt) {
  const W = WIN.w;
  CARS.next -= dt;
  if (CARS.next < 0) { CARS.next = rnd(4, 10); if (CARS.list.length < 4) spawnCar(); }
  for (const k of CARS.list) {
    k.t += dt;
    let target = k.vmax;
    if (k.stop !== null) { // лоурайдер: доехать, постоять, попрыгать и уехать
      const d = (k.stop - k.x) * k.dir;
      if (d > 0) target = Math.min(k.vmax, d * 1.5 + 8); else { target = 0; k.hold -= dt; if (k.hold < 0) k.stop = null; }
    }
    // ближайшая машина впереди в той же полосе
    let gap = 1e9, lead = null;
    for (const o of CARS.list) if (o !== k && o.lane === k.lane) { const d = (o.x - k.x) * k.dir; if (d > 0 && d - (k.dir > 0 ? k.len : o.len) < gap) { gap = d - (k.dir > 0 ? k.len : o.len); lead = o; } }
    if (lead && gap < 70) target = Math.min(target, gap < 22 ? 0 : lead.v * (gap / 70));
    k.v += (target - k.v) * Math.min(1, dt * (target < k.v ? 4 : 1.2));
    k.x += k.v * k.dir * dt; k.wa += k.v * dt / 11;    // гидравлика лоурайдера: на бит по очереди подбрасывает перед, зад или всю машину
    if (k.type === 'low') {
      const on = k.v < 5 && k.stop !== null && isPlaying(), en = clamp(bass * 1.4, .35, 1);
      if (on && beat && !k.lb) { k.mode = ((k.mode || 0) + 1) % 4; if (k.mode === 3 && !k.ay) k.vy = 150 * en; }
      k.lb = beat;
      const tf = on && (k.mode === 0 || k.mode === 2) ? 30 * en : 0, tr = on && (k.mode === 1 || k.mode === 2) ? 26 * en : 0;
      k.hf = (k.hf || 0) + (tf - (k.hf || 0)) * Math.min(1, dt * 14); k.hr = (k.hr || 0) + (tr - (k.hr || 0)) * Math.min(1, dt * 14);
      if (k.vy || k.ay) { k.ay = (k.ay || 0) + (k.vy || 0) * dt; k.vy = (k.vy || 0) - 700 * dt; if (k.ay <= 0) { k.ay = 0; k.vy = 0; } }
    }
  }
  CARS.list = CARS.list.filter(k => k.dir > 0 ? k.x < W + 20 : k.x > -k.len - 20);
}
function carsDraw(c, dark) {
  const list = CARS.list.slice().sort((a, b) => a.lane - b.lane);
  for (const k of list) drawCar(c, k, dark);
}
function carPath(c, k, L, H) {
  c.beginPath();
  // хэтчбек: салон у самого зада, капот впереди (раньше салон уезжал вперёд, короткий «капот» был сзади — машина казалась едущей задом)
  if (k.type === 'hatch') { c.moveTo(2, -10); c.lineTo(3, -H + 4); c.quadraticCurveTo(4, -H - 14, L * .1, -H - 19); c.lineTo(L * .56, -H - 20); c.quadraticCurveTo(L * .64, -H - 6, L * .72, -H + 1); c.lineTo(L - 8, -H + 5); c.quadraticCurveTo(L, -H + 7, L - 1, -10); }
  else if (k.type === 'van') { c.moveTo(4, -8); c.lineTo(4, -H - 18); c.quadraticCurveTo(6, -H - 26, 22, -H - 26); c.lineTo(L - 34, -H - 26); c.lineTo(L - 6, -H + 4); c.quadraticCurveTo(L, -H + 8, L - 1, -8); }
  else { const cab = k.type === 'hatch' ? .62 : .5; c.moveTo(2, -10); c.lineTo(3, -H + 6); c.quadraticCurveTo(4, -H + 2, 10, -H + 2); c.lineTo(L * .24, -H + 1); c.quadraticCurveTo(L * .3, -H - 18, L * .36, -H - 19); c.lineTo(L * (.26 + cab * .7), -H - 20); c.quadraticCurveTo(L * (.32 + cab * .76), -H - 6, L * (.36 + cab * .8), -H + 1); c.lineTo(L - 8, -H + 5); c.quadraticCurveTo(L, -H + 7, L - 1, -10); }
  c.closePath();
}
function drawCar(c, k, dark) {
  const s = k.lane ? 1 : .78, Y = k.lane ? 414 : 388, L = CAR_LEN[k.type];
  const low = k.type === 'low', hf = k.hf || 0, hr = k.hr || 0, air = k.ay || 0, hop = 0;
  const H = k.type === 'van' ? 50 : 30, body = k.col, dk = shade(body, .55), lt = tint(body, .35), D = 7;
  c.save();
  c.translate(k.dir > 0 ? k.x : k.x + k.len, Y); c.scale(s * k.dir, s);
  // мягкая тень под машиной
  let g = c.createRadialGradient(L / 2, 0, 4, L / 2, 0, L * .6); g.addColorStop(0, 'rgba(0,0,0,.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.save(); c.scale(1, .16); c.fillStyle = g; c.beginPath(); c.arc(L / 2, 0, L * .6, 0, 7); c.fill(); c.restore();
  // свет фар на асфальте впереди: мягкое пятно, а не плита
  if (dark > .45) { c.save(); c.scale(1, .22); g = c.createRadialGradient(L + 40, -10, 2, L + 40, -10, 70); g.addColorStop(0, `rgba(255,236,170,${.35 * dark})`); g.addColorStop(1, 'rgba(255,236,170,0)'); c.fillStyle = g; c.beginPath(); c.arc(L + 40, -10, 70, 0, 7); c.fill(); c.restore(); }
  // в прыжке вся машина над землёй; гидравлика наклоняет кузов вокруг задней оси
  c.translate(0, -air);
  const wL = L * .2, wF = L * .8, pitch = Math.atan2(hf - hr, wF - wL);
  c.save(); c.translate(wL, -hr); c.rotate(-pitch); c.translate(-wL, 0);
  // дальний борт и верхние плоскости (капот, крыша, багажник): тот же силуэт, сдвинутый вглубь
  c.save(); c.translate(3, -D); carPath(c, k, L, H); c.fillStyle = tint(body, .18); c.fill(); c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 1; c.stroke(); c.restore();
  // ближний борт
  g = c.createLinearGradient(0, -H - 20, 0, 0); g.addColorStop(0, lt); g.addColorStop(.35, body); g.addColorStop(.75, shade(body, .8)); g.addColorStop(1, dk);
  carPath(c, k, L, H); c.fillStyle = g; c.fill(); c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = 1.2; c.stroke();
  // порог и блик-линия по борту
  c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(8, -13, L - 18, 4);
  c.fillStyle = 'rgba(255,255,255,.3)'; c.fillRect(8, -H + 8, L - 20, 2);
  // окна с отражением неба
  const wg = c.createLinearGradient(0, -H - 18, 0, -H + 2); wg.addColorStop(0, dark > .5 ? '#2a3550' : '#bfe3ff'); wg.addColorStop(1, dark > .5 ? '#0d1220' : '#4f7fa8');
  c.fillStyle = wg; c.beginPath();
  if (k.type === 'van') { c.rect(L - 46, -H - 20, 26, 18); c.rect(L - 80, -H - 20, 28, 16); c.rect(14, -H - 20, 26, 16); }
  else if (k.type === 'hatch') { c.moveTo(L * .06, -H); c.quadraticCurveTo(L * .07, -H - 12, L * .12, -H - 15); c.lineTo(L * .3, -H - 16); c.lineTo(L * .3, -H); c.moveTo(L * .33, -H); c.lineTo(L * .33, -H - 16); c.lineTo(L * .54, -H - 16); c.quadraticCurveTo(L * .6, -H - 5, L * .67, -H); }
  else { const cab = .5; c.moveTo(L * .3, -H); c.quadraticCurveTo(L * .33, -H - 14, L * .37, -H - 15); c.lineTo(L * (.3 + cab * .35), -H - 16); c.lineTo(L * (.3 + cab * .35), -H); c.moveTo(L * (.32 + cab * .38), -H); c.lineTo(L * (.32 + cab * .38), -H - 16); c.lineTo(L * (.26 + cab * .68), -H - 16); c.quadraticCurveTo(L * (.31 + cab * .74), -H - 5, L * (.34 + cab * .77), -H); }
  c.fill(); c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 1; c.stroke();
  c.fillStyle = 'rgba(255,255,255,.3)'; c.beginPath(); c.moveTo(L * .39, -H - 13); c.lineTo(L * .43, -H - 13); c.lineTo(L * .38, -H - 1); c.lineTo(L * .35, -H - 1); c.fill();
  // дверь, ручки, зеркало, бамперы
  c.strokeStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.moveTo(L * .52, -H + 2); c.lineTo(L * .52, -12); c.stroke();
  c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(L * .42, -H + 12, 8, 2); c.fillRect(L * .6, -H + 12, 8, 2);
  c.fillStyle = dk; c.beginPath(); c.ellipse(L * .7, -H - 1, 4, 3, 0, 0, 7); c.fill();
  g = c.createLinearGradient(0, -13, 0, -6); g.addColorStop(0, '#55565c'); g.addColorStop(1, '#1d1d22'); c.fillStyle = g; c.fillRect(-2, -13, 12, 6); c.fillRect(L - 10, -13, 12, 6);
  // фары и стопы
  c.fillStyle = dark > .35 ? '#fff6c8' : '#f3eecf'; c.beginPath(); c.ellipse(L - 4, -H + 12, 3, 3.5, 0, 0, 7); c.fill();
  c.fillStyle = dark > .35 ? '#ff3b3b' : '#b3262b'; c.fillRect(1, -H + 9, 4, 6);
  if (dark > .45) { g = c.createRadialGradient(L - 3, -H + 12, 1, L - 3, -H + 12, 16); g.addColorStop(0, 'rgba(255,246,200,.7)'); g.addColorStop(1, 'rgba(255,246,200,0)'); c.fillStyle = g; c.beginPath(); c.arc(L - 3, -H + 12, 16, 0, 7); c.fill(); }
  // арки (тёмные ниши под кузовом)
  for (const wx of [wL, wF]) { c.fillStyle = 'rgba(0,0,0,.6)'; c.beginPath(); c.arc(wx, -8, 13, Math.PI, 0); c.fill(); }
  c.restore();
  // колёса стоят на земле; при сильном подъёме перед отрывает и переднее колесо
  // арки и колёса: шина с торцом (протектор виден сверху), диск со спицами, ступица
  for (const wx of [wL, wF]) {
    const lift = wx === wF ? Math.max(0, hf - 22) * .8 : Math.max(0, hr - 22) * .8;
    c.save(); c.translate(wx, -4 - lift);
    c.fillStyle = '#0c0c0e'; c.beginPath(); c.ellipse(1.5, -2.5, 10.5, 10.5, 0, 0, 7); c.fill();
    c.fillStyle = '#26262b'; c.beginPath(); c.arc(0, 0, 10.5, 0, 7); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.08)'; c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, 9, 0, 7); c.stroke();
    const rg = c.createRadialGradient(-2, -2, 1, 0, 0, 7); rg.addColorStop(0, '#f2f4f7'); rg.addColorStop(1, low ? '#b88f1c' : '#6d7179');
    c.fillStyle = rg; c.beginPath(); c.arc(0, 0, 6.5, 0, 7); c.fill();
    c.strokeStyle = 'rgba(40,40,45,.75)'; c.lineWidth = 1.4; c.rotate(k.wa);
    for (let i = 0; i < 5; i++) { c.rotate(Math.PI * 2 / 5); c.beginPath(); c.moveTo(1.5, 0); c.lineTo(6, 0); c.stroke(); }
    c.fillStyle = '#3a3b40'; c.beginPath(); c.arc(0, 0, 1.8, 0, 7); c.fill();
    c.restore();
  }
  if (low && k.v < 5 && isPlaying()) { c.strokeStyle = `rgba(255,255,255,${bass * .5})`; c.lineWidth = 2; for (let i = 1; i < 4; i++) { c.beginPath(); c.arc(L / 2, -H - 16 - (hf + hr) / 2, 20 + i * 14 + bass * 10, -2.6, -.5); c.stroke(); } }
  c.restore();
}

/* ================= мышь: полки, рамка, проигрыватель, наклейки ================= */
let drag = null; // { src:'lib'|'shelf'|'hero'|'stk'|'sticker', k, e, sh, i, x0, y0, moved }
function bindScene() {
  view.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', () => endDrag(null));
  window.addEventListener('blur', () => { if (drag) endDrag(null); });
  // картинку из папки можно бросить прямо в уголок: станет своим стикером там, где отпустили (если там видна стена)
  view.addEventListener('dragover', e => { if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  view.addEventListener('drop', e => {
    const f = e.dataTransfer && [...e.dataTransfer.files].find(x => /^image\//.test(x.type)); if (!f) return;
    e.preventDefault(); e.stopPropagation();
    const el = document.elementFromPoint(e.clientX, e.clientY);
    addCustomSticker(f, el && wallFreeAt(el, e.clientX, e.clientY) ? toWorld(e.clientX, e.clientY) : null);
  });   // окно потеряло фокус посреди перетаскивания — призрак не залипает
  view.addEventListener('mousemove', e => { const r = view.getBoundingClientRect(); parT = [(e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1]; });
  view.addEventListener('mouseleave', () => { parT = [0, 0]; });
  view.addEventListener('wheel', onWheel, { passive: false });
  view.addEventListener('contextmenu', e => {
    const s = e.target.closest('.rm-st'); if (s) { e.preventDefault(); delSticker(s.dataset.u); return; }
    const ss = e.target.closest('.st-surf'); if (ss) { e.preventDefault(); state.surfSt = state.surfSt.filter(x => x.u !== ss.dataset.u); save(); renderSurfSt(); sfx('rustle'); return; }
    if (e.target.closest('.rm-lamp')) { e.preventDefault(); state.lamp = false; save(); renderAll(); sfx('click'); toastR(trR('Лампу убрал. Вернуть: «Стиль» → «Лампа»')); if (pan === 'style') refreshPan(); return; }
    const it = e.target.closest('.rm-it') || e.target.closest('.hero-hit'); if (!it) return;
    e.preventDefault();
    albMenu(it.dataset.k, e.clientX, e.clientY, !!it.dataset.hero);
  });
  view.addEventListener('pointerover', e => { const it = e.target.closest && (e.target.closest('.rm-it') || e.target.closest('.hero-hit')); hovK = it ? it.dataset.k : null; });
  document.addEventListener('keydown', e => {
    if (!visible) return;
    if (insOpen && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeInsert(); return; }
    if (e.key === 'Escape' && ctxEl) { e.preventDefault(); closeMenu(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && !selSt && hovK && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) { e.preventDefault(); takeOff(hovK); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selSt && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) { e.preventDefault(); delSticker(selSt); }
  }, true);
  // Escape показывает/прячет верхнюю панель. Слушаем на всплытии: если Escape уже забрала мини-игра стола,
  // вставка пластинки или меню (preventDefault / stopPropagation), панель не трогаем.
  window.addEventListener('keydown', e => {
    if (!visible || e.key !== 'Escape' || e.defaultPrevented || e.repeat || document.querySelector('.dk-full')) return;
    if (pan) { openPan(''); barShow(true, BAR_IDLE); return; }
    barShow(!BARV.on, BAR_IDLE);
  });
  // мышь у верхнего края сцены — панель выезжает
  root.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && e.clientY - VTOP < 70) barShow(true, BAR_IDLE); }, { passive: true });
  const bar = root.querySelector('.rm-bar');
  bar.addEventListener('pointerenter', () => { BARV.hover = true; barShow(true); });
  bar.addEventListener('pointerleave', () => { BARV.hover = false; barShow(true, BAR_IDLE); });
  root.querySelector('.rm-bar-tab').addEventListener('click', () => barShow(true, BAR_IDLE));
}
/* ---- верхняя панель прячется, когда ей не пользуются (Денис): Escape, мышь к верхнему краю или язычок её открывают ---- */
const BARV = { on: true, t: 0, hover: false }, BAR_IDLE = 20000;   // Денис: висит ~20 с без дела, потом уезжает
function barShow(on, ms) {
  if (!root) return;
  clearTimeout(BARV.t);
  if (BARV.on !== on) {
    BARV.on = on; root.classList.toggle('bar-off', !on);
    if (on && !lowfx()) { root.classList.add('bar-in'); clearTimeout(BARV.ti); BARV.ti = setTimeout(() => root.classList.remove('bar-in'), 900); }
  }
  if (on && ms) BARV.t = setTimeout(barAuto, ms);
}
function barAuto() {
  if (pan || BARV.hover || ctxEl || root.classList.contains('dragging')) { BARV.t = setTimeout(barAuto, 1500); return; }
  barShow(false);
}
function onDown(e) {
  if (e.button !== 0 || insOpen) return;
  const t = e.target;
  const sf0 = t.closest('.st-surf');
  world.querySelectorAll('.st-surf.sel').forEach(x => { if (x !== sf0) x.classList.remove('sel'); });
  if (sf0) { e.preventDefault(); sf0.classList.add('sel'); selectSt(null); return; }
  const st0 = t.closest('.rm-st');
  if (st0) { e.preventDefault(); selectSt(st0.dataset.u); const s = state.stickers.find(o => o.u === st0.dataset.u); const [wx, wy] = toWorld(e.clientX, e.clientY); drag = { src: 'sticker', s, sx: s.x, sy: s.y, dx: s.x - wx, dy: s.y - wy, x0: e.clientX, y0: e.clientY, moved: false }; return; }
  selectSt(null);
  const it = t.closest('.rm-it');
  if (it) { e.preventDefault(); drag = { src: 'shelf', k: it.dataset.k, sh: +it.dataset.sh, i: +it.dataset.i, x0: e.clientX, y0: e.clientY, moved: false, el: it }; return; }
  const hero = t.closest('.hero-hit');
  if (hero) { e.preventDefault(); drag = { src: 'hero', k: hero.dataset.k, x0: e.clientX, y0: e.clientY, moved: false }; return; }
  if (t.closest('.rm-cat')) { if (extCat()) RoomCat.down && RoomCat.down(e); else catPoke(); return; }
  if (t.closest('.rm-pl')) {
    const cdb = t.closest('[data-cd]');
    if (cdb) { e.preventDefault(); cdBtn(cdb); return; }
    const key = t.closest('.bk');
    if (key) { e.preventDefault(); bbKey(+key.dataset.key, key); return; }
    if (state.kind !== 'vinyl') { e.preventDefault(); drag = { src: 'rot', x0: e.clientX, y0: e.clientY, moved: false, e0: e, r0: PROT.y, rx: PROT.x }; return; }
    if (state.kind === 'vinyl' && t.closest('.platter') && elPlayer.classList.contains('has') && curTrack()) { e.preventDefault(); scrLoad(); drag = { src: 'scratch', x0: e.clientX, y0: e.clientY, moved: false, e0: e }; return; }
    playerClick(e); return;
  }
  if (t.closest('.hero-empty')) { openPan('lib'); toastR(trR('Перетащи любимый альбом в рамку «Супер-альбом»')); }
}
// начать перетаскивание из панели (альбом или наклейка)
function startPanDrag(e, d) { e.preventDefault(); drag = Object.assign({ x0: e.clientX, y0: e.clientY, moved: false }, d); }
function onMove(e) {
  if (!drag) return;
  if (drag.src === 'rot') { if (!drag.moved) { if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return; drag.moved = true; } PROT.y = clamp(drag.r0 + (e.clientX - drag.x0) * .35, -70, 70); PROT.x = clamp(drag.rx + (e.clientY - drag.y0) * .25, 0, 40); placePlayer(); return; }
  if (drag.src === 'scratch') { if (!drag.moved) { if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4) return; drag.moved = scrStart(drag.e0); if (!drag.moved) return; } scrMove(e); return; }
  if (!drag.moved) {
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return;
    drag.moved = true;
    if (drag.src !== 'sticker') showGhost(drag);
    if (drag.el) drag.el.classList.add('lifted');
    root.classList.add('dragging');
  }
  if (drag.src === 'sticker') {
    const [wx, wy] = toWorld(e.clientX, e.clientY);
    drag.s.x = Math.round(clamp(wx + drag.dx, -300, 1900)); drag.s.y = Math.round(clamp(wy + drag.dy, -100, 1000));
    const el = elStk.querySelector(`[data-u="${drag.s.u}"]`); if (el) { el.style.left = drag.s.x + 'px'; el.style.top = drag.s.y + 'px'; }
    return;
  }
  const g = root.querySelector('.rm-drag'), rr = root.getBoundingClientRect();
  g.style.transform = `translate(${e.clientX - rr.left - 45}px,${e.clientY - rr.top - 45}px) rotate(${clamp((e.movementX || 0) * 1.5, -14, 14)}deg)`;
  markDrop(dropTarget(e.clientX, e.clientY));
}
function onUp(e) {
  if (!drag) return;
  const d = drag;
  if (d.src === 'rot') { drag = null; if (!d.moved) playerClick(d.e0); return; }
  if (d.src === 'scratch') { drag = null; if (d.moved) scrEnd(); else playerClick(d.e0); return; }
  if (d.src === 'lib' && state.libFmt !== 'auto') state.fmt[d.k] = state.libFmt;
  if (!d.moved) {
    drag = null;
    if (d.src === 'shelf' || d.src === 'hero' || d.src === 'lib') openInsert(d.k);
    else if (d.src === 'stk') addStickerAt(d.e, null);
    return;
  }
  if (d.src === 'sticker') stickerLand(d, e.clientX, e.clientY);
  endDrag(d.src === 'sticker' ? null : dropTarget(e.clientX, e.clientY), e);
}
function showGhost(d) {
  const g = root.querySelector('.rm-drag');
  if (d.src === 'stk') g.innerHTML = `<div class="gh-st">${stickerInner(d.e)}</div>`;
  else { const r = rec(d.k); g.innerHTML = `<div class="gh-alb">${face3(r || { name: '?' }, 90, 90)}</div>`; }
  g.hidden = false;
}
// Свободная расстановка на полке (Денис: на удлинённый край ничего не ставилось — альбомы всегда прижимались влево).
// Перед альбомом хранится зазор state.gap[k]; остальные альбомы полки остаются на своих местах.
// снять альбом с полки так, чтобы соседи справа не съехали влево
function shelfRemove(si, i) {
  if (!state.gap) state.gap = {};
  const keys = state.shelves[si]; if (!keys || i < 0 || i >= keys.length) return;
  const old = albX(si), k = keys.splice(i, 1)[0]; if (state.gap) delete state.gap[k];
  const q = keys[i]; if (q === undefined) return;
  delete state.gap[q]; const o = shelfLayout(si).find(v => v.k === q);
  if (o && isFinite(old[q]) && old[q] - o.x > 8) state.gap[q] = Math.round(old[q] - o.x);
}
function albX(si) { const m = {}; for (const o of shelfLayout(si)) m[o.k] = o.x; return m; }
function placeGap(si, k, wx, old) {
  if (!state.gap) state.gap = {};
  const s = SHELVES[si], keys = state.shelves[si], at = keys.indexOf(k);
  delete state.gap[k];
  if (isFinite(wx)) {
    const o = shelfLayout(si).find(v => v.k === k);
    if (o) { const want = wx - s.x - o.W / 2; if (want - o.x > 8) state.gap[k] = Math.round(want - o.x); }
  }
  // следующие альбомы стоят где стояли (если хватает места)
  for (let i = at + 1; i < keys.length; i++) {
    const q = keys[i], was = old && old[q]; delete state.gap[q];
    if (!isFinite(was)) continue;
    const o = shelfLayout(si).find(v => v.k === q); if (o && was - o.x > 8) state.gap[q] = Math.round(was - o.x);
  }
  squeeze(si);
}
// не влезает в полку — сначала съедаем зазоры справа налево
function squeeze(si) {
  if (!state.gap) state.gap = {};
  const s = SHELVES[si], keys = state.shelves[si]; let guard = 0;
  while (guard++ < 40) {
    const over = shelfLayout(si).end - (s.w - 10); if (over <= 0) return;
    let j = keys.length - 1; while (j >= 0 && !(state.gap[keys[j]] > 0)) j--;
    if (j < 0) return;
    const g = state.gap[keys[j]] - over; if (g > 8) state.gap[keys[j]] = Math.round(g); else delete state.gap[keys[j]];
  }
}
function dropTarget(x, y) {
  const g = root.querySelector('.rm-drag'); g.hidden = true;
  const el = document.elementFromPoint(x, y); g.hidden = !drag || drag.src === 'sticker';
  if (!el || !root.contains(el)) return null;
  if (drag && drag.src === 'stk') {
    const it = el.closest('.rm-it, .hero-hit');
    if (it) { const f = (it.querySelector('.cv') || it).getBoundingClientRect(); return { t: 'cover', k: it.dataset.k, cw: f.width, fx: clamp((x - f.left) / f.width, .08, .92), fy: clamp((y - f.top) / f.height, .08, .92) }; }
    const sf = stSurfAt(el, x, y); if (sf) return Object.assign({ t: 'surf' }, sf);
    // на стену — только там, где стена реально видна: за столом, сабвуфером, предметами наклейка повисала «в воздухе»
    // поверх них (в WebGL их DOM прозрачный) и потом её нельзя было взять — клики забирал стол
    if (el.closest('.rm-view') && wallFreeAt(el, x, y)) { const [wx, wy] = toWorld(x, y); return { t: 'wall', x: wx, y: wy }; }
    return null;
  }
  if (el.closest('.rm-pl') ) return { t: 'player' };
  if (el.closest('[data-hero]') || el.closest('.rm-hero')) return { t: 'hero' };
  const sh = el.closest('[data-sh]');
  let si = sh ? +sh.dataset.sh : -1;
  // над полкой может стоять предмет или кот: тогда полку ищем по координатам
  if (si < 0 && !el.closest('.rm-pan')) { const [wx, wy] = toWorld(x, y); si = SHELVES.findIndex(s => wx > s.x - 20 && wx < s.x + s.w + 20 && wy > s.y - 190 && wy < s.y + 30); }
  if (si >= 0) {
    const its = [...elShelves[si].querySelectorAll('.rm-it')];
    let idx = 0; for (const it of its) { const r = (it.querySelector('.f-front') || it).getBoundingClientRect(); if (x > r.left + r.width / 2) idx = +it.dataset.i + 1; }
    return { t: 'shelf', si, idx, wx: toWorld(x, y)[0] };
  }
  // цели модулей в WebGL (ящик стола и т.п.): Room3D.addDrop(id, mesh, {hover})
  if (R3D.state === 'on' && window.Room3D && Room3D.dropAt) { const d3 = Room3D.dropAt(x, y); if (d3) return { t: 'ext', id: d3.id, el: null, d3 }; }
  const ex = el.closest('[data-room-drop]'); if (ex) return { t: 'ext', id: ex.dataset.roomDrop, el: ex };
  if (el.closest('.rm-pan')) return { t: 'pan' };
  return null;
}
const WALL_OK = '.rm-wall, .rm-stk, .rm-st, canvas.rm-gl, .rm-fx';
function wallFreeAt(el, x, y) {
  if (!el) return false;
  if (!(el.matches('.rm-view, .rm-stage, .rm-world') || el.closest(WALL_OK))) return false;
  if (R3D.state === 'on' && window.Room3D && Room3D.ready) { try { if (Room3D.hitAt && Room3D.hitAt(x, y)) return false; if (Room3D.wallVisible && !Room3D.wallVisible(x, y)) return false; } catch (e) {} }
  return true;
}
// наклейки, оказавшиеся за предметами (старые версии позволяли), переносим на свободную стену — иначе их не достать
// поиск места на стене, где её реально видно (не за предметами и не поверх других наклеек)
function wallProbe() {
  const vr = view.getBoundingClientRect(), tx = fitX + camX * 230 * fitK;
  const scr = (x, y) => [vr.left + tx + x * fitK, vr.top + fitY + y * fitK];   // стена в плоскости z=0: мир → экран линейно
  const gl = () => R3D.state === 'on' && window.Room3D && Room3D.ready && Room3D.wallVisible;
  const freeAt = (cx, cy, own) => {
    const top = document.elementFromPoint(cx, cy); if (!top) return false;
    if (gl() && (!Room3D.wallVisible(cx, cy) || (Room3D.hitAt && Room3D.hitAt(cx, cy)))) return false;
    return (own && own.contains(top)) || wallFreeAt(top, cx, cy);
  };
  const areaFree = (x, y, w, h, own) => [[0, 0], [-.4, -.4], [.4, -.4], [-.4, .4], [.4, .4]].every(([a, b]) => { const [cx, cy] = scr(x + a * w, y + b * h); return freeAt(cx, cy, own); });
  const spot = (w, h, skip) => {
    for (let y = 40; y < 600; y += 30) for (let x = 560; x < 1700; x += 40) {
      if (state.stickers.some(o => o !== skip && Math.abs(o.x - x) < (o.w + w) / 2 && Math.abs(o.y - y) < (o.h + h) / 2)) continue;
      if (areaFree(x, y, w, h, null)) return [x, y];
    }
    return null;
  };
  return { areaFree, spot };
}
function freeWallSpot(w, h) { if (!visible || !view) return null; try { return wallProbe().spot(w, h, null); } catch (e) { return null; } }
function rescueStickers() {
  if (!visible || !elStk) return;
  const P = wallProbe();
  let moved = 0;
  for (const s of state.stickers) {
    const d = elStk.querySelector(`.rm-st[data-u="${s.u}"]`); if (!d) continue;
    if (P.areaFree(s.x, s.y, s.w * .6, s.h * .6, d)) continue;
    const sp = P.spot(s.w, s.h, s); if (!sp) continue;
    s.x = sp[0]; s.y = sp[1]; moved++;
    d.style.left = s.x + 'px'; d.style.top = s.y + 'px';
  }
  if (moved) { save(); renderStickers(); toastR(trR('Наклейки, спрятанные за предметами, перенёс на свободную стену')); }
}
window.addEventListener('room3d-ready', () => setTimeout(rescueStickers, 600));
// Денис: наклейку/фото перетащил ниже — оно «висело в воздухе» поверх тумбы и не снималось (клики забирала тумба)
function stickerLand(d, x, y) {
  const s = d.s, de = elStk && elStk.querySelector(`.rm-st[data-u="${s.u}"]`);
  if (de) de.style.visibility = 'hidden';
  const el = document.elementFromPoint(x, y);
  if (de) de.style.visibility = '';
  if (!el || !root.contains(el)) return;
  const sf = stSurfAt(el, x, y);
  if (sf) {
    const f = stRoot(sf.on.split(':')[0]); const face = f && f.querySelectorAll('.f')[sf.fi];
    const sz = Math.round(clamp(Math.max(s.w, s.h) * fitK / sf.sc, 16, Math.min(220, sf.fw * .7)));
    state.stickers = state.stickers.filter(o => o !== s); selSt = null;
    (state.surfSt = state.surfSt || []).push({ u: uid(), e: s.e, on: sf.on, fi: sf.fi, fx: +sf.fx.toFixed(3), fy: +sf.fy.toFixed(3), sz, r: s.r || 0 });
    if (state.surfSt.length > 120) state.surfSt.shift();
    renderStickers(); renderSurfSt(); sfx('click'); return;
  }
  if (!wallFreeAt(el, x, y)) { // за столом, тумбой, предметом: обратно
    s.x = d.sx; s.y = d.sy; if (de) { de.style.left = s.x + 'px'; de.style.top = s.y + 'px'; }
    toastR(trR('Сюда не приклеить: тут не видно стены'));
  }
}
function markDrop(t) {
  root.querySelectorAll('.drop').forEach(x => x.classList.remove('drop'));
  if (window.Room3D && Room3D.dropHover) Room3D.dropHover(t && t.d3 ? t.d3.id : null);
  if (!t) return;
  if (t.t === 'player') elPlayer.classList.add('drop');
  else if (t.t === 'hero') elHero.classList.add('drop');
  else if (t.t === 'shelf') elShelves[t.si].classList.add('drop');
  else if (t.t === 'ext' && t.el) t.el.classList.add('drop');
}
function endDrag(t) {
  const d = drag; drag = null;
  root.classList.remove('dragging');
  const g = root.querySelector('.rm-drag'); g.hidden = true; g.innerHTML = '';
  markDrop(null);
  if (!d) return;
  if (d.el) d.el.classList.remove('lifted');
  if (d.src === 'sticker') { save(); return; }
  if (d.src === 'stk') {
    if (t && t.t === 'cover') { const a = state.albumSt[t.k] = state.albumSt[t.k] || []; if (a.length >= 12) return toastR(trR('На обложке уже много наклеек')); a.push({ e: d.e, x: +t.fx.toFixed(3), y: +t.fy.toFixed(3), s: +clamp(GHOST_PX / Math.max(20, t.cw), .12, .9).toFixed(3) }); save(); renderShelves(); renderHero(); sfx('click'); return; }
    if (t && t.t === 'wall') addStickerAt(d.e, [t.x, t.y], GHOST_PX / fitK);
    if (t && t.t === 'surf') { (state.surfSt = state.surfSt || []).push({ u: uid(), e: d.e, on: t.on, fi: t.fi, fx: +t.fx.toFixed(3), fy: +t.fy.toFixed(3), sz: Math.round(clamp(GHOST_PX / t.sc, 16, Math.min(220, t.fw * .7))), r: Math.round(rnd(-10, 10)) }); if (state.surfSt.length > 120) state.surfSt.shift(); save(); renderSurfSt(); sfx('puff'); }
    return;
  }
  const k = d.k;
  if (t && t.t === 'ext') { if (extDrop(t.id, k, d.src)) toastR(trR('Убрал в ящик стола')); return; }
  if (!t || t.t === 'pan') {
    if (d.src === 'shelf' || d.src === 'hero') takeOff(k);
    return;
  }
  if (t.t === 'player') { openInsert(k); return; }
  if (t.t === 'hero') {
    const old = state.hero;
    if (d.src === 'shelf') { state.shelves[d.sh].splice(d.i, 1); if (old && old !== k) state.shelves[d.sh].splice(d.i, 0, old); }
    else removeEverywhere(k);
    state.hero = k; save(); renderShelves(); renderHero(); refreshPan(); sfx('chime');
    toastR(trR('Супер-альбом на месте 👑'));
    return;
  }
  if (t.t === 'shelf') {
    let idx = t.idx;
    if (d.src === 'shelf') { shelfRemove(d.sh, d.i); if (d.sh === t.si && d.i < idx) idx--; }
    else if (d.src === 'hero') state.hero = null;
    else removeEverywhere(k);
    if (d.src === 'lib') state.fmt[k] = state.libFmt !== 'auto' ? state.libFmt : state.kind;
    const arr = state.shelves[t.si];
    const old = albX(t.si);
    arr.splice(clamp(idx, 0, arr.length), 0, k);
    placeGap(t.si, k, t.wx, old);
    // не влезает — крайний альбом переезжает на другую полку
    const fits = si => { squeeze(si); return state.shelves[si].length <= SHELF_MAX && shelfLayout(si).end <= SHELVES[si].w - 10; };
    let guard = 0;
    while (!fits(t.si) && guard++ < 20) {
      const a = state.shelves[t.si]; let j = a.length - 1; if (a[j] === k) j--;
      if (j < 0) break;
      const out = a.splice(j, 1)[0], o = 1 - t.si; delete state.gap[out];
      state.shelves[o].push(out);
      if (!fits(o)) { state.shelves[o].pop(); a.splice(j, 0, out); state.shelves[t.si] = a.filter(x => x !== k); toastR(trR('Полки заполнены: убери что-нибудь')); break; }
    }
    save(); renderShelves(); renderHero(); refreshPan(); sfx('click');
  }
}
// клавиши бумбокса: ⏺ — шутка, ⏪/⏩ — на 10 с, ▶ — играть, ⏹ — стоп, ⏏ — открыть/закрыть крышку кассетника
function bbKey(i, el) {
  replay(el, 'press', 220); sfx('key');
  // ⏮ ⏪ ⏯ ⏩ ⏹ ⏭
  const a = mediaEl(), has = elPlayer.classList.contains('has') && curTrack();
  if (!has) {
    // носитель уже стоит (после перезапуска трек не загружен): ▶/⏮/⏭ запускают этот альбом
    const r = elPlayer.classList.contains('has') && playerMediaRec();
    if (r && (i === 2 || i === 0 || i === 5)) { elPlayer.classList.remove('open'); playRec(r.k); return; }
    if (i === 2) { openPan('lib'); toastR(trR('Выбери альбом и поставь его на проигрыватель')); } return;
  }
  if (i === 2) { elPlayer.classList.remove('open'); toggle(); }
  else if (i === 4) { if (isPlaying()) toggle(); try { if (a) a.currentTime = 0; } catch (e) {} }
  else if (i === 0 || i === 5) trackSkip(i === 5 ? 1 : -1);
  else if ((i === 1 || i === 3) && a) { try { a.currentTime = clamp(a.currentTime + (i === 1 ? -10 : 10), 0, (a.duration || 1) - 1); } catch (e) {} sfx('whir'); }
}
function playerClick(e) {
  const r = playerMediaRec();
  const pb = e && e.target && e.target.closest && e.target.closest('[data-pbtn]');
  if (pb && r && !curTrack()) { pressBtn(elPlayer, pb.dataset.pbtn, false); sfx('key'); if (pb.dataset.pbtn === 'start') playRec(r.k); return; }
  if (pb && r && curTrack()) { const want = pb.dataset.pbtn === 'start'; pressBtn(elPlayer, pb.dataset.pbtn, false); sfx('key'); if (want !== isPlaying()) toggle(); return; }
  if (!r) { openPan('lib'); toastR(trR('Выбери альбом и поставь его на проигрыватель')); return; }
  const t = curTrack();
  if (t && typeof toggle === 'function') toggle();
  else openInsert(r.k);
}

/* ---- наклейки ---- */
function selectSt(u) {
  if (selSt === u) return;
  selSt = u;
  elStk && elStk.querySelectorAll('.rm-st').forEach(el => el.classList.toggle('sel', el.dataset.u === u));
}
// big — длинная сторона в единицах сцены (наклейка клеится того размера, какой видна при перетаскивании)
const GHOST_PX = 90;
/* ---- свои стикеры (Денис): картинка с ПК или перетаскиванием файла; сжимаем до 480 px, PNG.
   Без прозрачности — белая скруглённая рамка, с прозрачностью — белый контур по силуэту. Файл живёт на сервере
   (/api/room/photo → room\photos), в room.json только ссылки state.mySt. ---- */
function rrect(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
async function makeSticker(file, outline) {
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const k = Math.min(1, 480 / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.max(8, Math.round(im.naturalWidth * k)), h = Math.max(8, Math.round(im.naturalHeight * k));
    const src = document.createElement('canvas'); src.width = w; src.height = h; const g = src.getContext('2d'); g.drawImage(im, 0, 0, w, h);
    let alpha = false; try { const d = g.getImageData(0, 0, w, h).data; for (let i = 3; i < d.length; i += 16) if (d[i] < 235) { alpha = true; break; } } catch (e) {}
    const pad = outline ? Math.round(Math.max(w, h) * .04) + 3 : 0, c = document.createElement('canvas'); c.width = w + pad * 2; c.height = h + pad * 2;
    const x = c.getContext('2d');
    if (!outline) x.drawImage(src, 0, 0);
    else if (alpha) {
      const wt = document.createElement('canvas'); wt.width = w; wt.height = h; const y = wt.getContext('2d');
      y.drawImage(src, 0, 0); y.globalCompositeOperation = 'source-in'; y.fillStyle = '#fff'; y.fillRect(0, 0, w, h);
      for (let a = 0; a < 32; a++) { const t = a / 32 * Math.PI * 2; x.drawImage(wt, pad + Math.cos(t) * pad, pad + Math.sin(t) * pad); }
      x.drawImage(src, pad, pad);
    } else {
      const r = Math.max(w, h) * .08; x.fillStyle = '#fff'; rrect(x, 0, 0, c.width, c.height, r + pad); x.fill();
      x.save(); rrect(x, pad, pad, w, h, r); x.clip(); x.drawImage(src, pad, pad); x.restore();
    }
    return await new Promise(ok => c.toBlob(ok, 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}
async function addCustomSticker(file, at) {
  if (!file || !/^image\//.test(file.type || '')) { toastR(trR('Это не картинка (нужен JPG, PNG, WebP или GIF)')); return; }
  try {
    const blob = await makeSticker(file, state.stOutline !== false);
    const r = await fetch(base() + '/api/room/photo', { method: 'POST', body: blob, headers: { 'Content-Type': 'image/png' } });
    const j = await r.json(); if (!r.ok || !j.url) throw new Error(j.error || '');
    state.mySt = [j.url, ...(state.mySt || []).filter(u => u !== j.url)].slice(0, 80);
    addStickerAt('stk:' + j.url, at, at ? GHOST_PX * 1.4 / fitK : null);
    if (pan === 'stick') refreshPan();
  } catch (err) { toastR(trR('Не удалось добавить стикер')); }
}
function addStickerAt(e, at, big) {
  const p = at || freeWallSpot(110, 110) || (Math.random() < .6 ? [rnd(720, 1280), rnd(40, 110)] : [rnd(1400, 1440), rnd(150, 200)]);
  const done = (w, h) => { if (big) { const k = big / Math.max(w, h); w *= k; h *= k; } { const k = Math.min(1, ST_MAX / Math.max(w, h)); w *= k; h *= k; } const s = { u: uid(), e, x: Math.round(p[0]), y: Math.round(p[1]), w: Math.round(w), h: Math.round(h), r: Math.round(rnd(-8, 8)) }; state.stickers.push(s); if (state.stickers.length > 120) state.stickers.shift(); save(); renderStickers(); selectSt(s.u); sfx('click'); };
  if (e.startsWith('img:') || e.startsWith('stk:')) { const S0 = e[0] === 's' ? 140 : 170, im = new Image(); im.onload = () => { const r = im.naturalWidth / im.naturalHeight || 1; done(r >= 1 ? S0 : S0 * r, r >= 1 ? S0 / r : S0); }; im.onerror = () => done(130, 130); im.src = base() + e.slice(4); }
  else if (e.startsWith('alb:')) done(120, 120);
  else if (e.startsWith('emb:')) done(130, 98);
  else done(80, 80);
}
function delSticker(u) { const i = state.stickers.findIndex(s => s.u === u); if (i < 0) return; state.stickers.splice(i, 1); selSt = null; save(); renderStickers(); sfx('rustle'); }
function onWheel(e) {
  const ss = e.target.closest('.st-surf');
  // размер и поворот колесом — только у выбранной (кликнутой) наклейки: раньше колесо, крутившееся «мимо»,
  // раздувало наклейку до размеров всей комнаты
  if (ss) {
    if (!ss.classList.contains('sel')) return;
    e.preventDefault();
    const s = (state.surfSt || []).find(o => o.u === ss.dataset.u); if (!s) return;
    if (e.shiftKey) s.r = ((s.r || 0) + (e.deltaY > 0 ? 6 : -6)) % 360;
    else s.sz = Math.round(clamp(s.sz * (e.deltaY > 0 ? .92 : 1.08), 12, surfCap(ss.parentElement)));
    ss.style.width = ss.style.height = s.sz + 'px'; ss.style.transform = `translate(-50%,-50%) rotate(${s.r || 0}deg)`;
    save(); return;
  }
  const el = e.target.closest('.rm-st'); if (!el || el.dataset.u !== selSt) return;
  e.preventDefault();
  const s = state.stickers.find(o => o.u === el.dataset.u); if (!s) return;
  if (e.shiftKey) s.r = ((s.r || 0) + (e.deltaY > 0 ? 6 : -6)) % 360;
  else { const f = e.deltaY > 0 ? .92 : 1.08, w = clamp(s.w * f, 30, ST_MAX); s.h = Math.round(s.h * w / s.w); s.w = Math.round(w); }
  el.style.width = s.w + 'px'; el.style.height = s.h + 'px'; el.style.transform = `translate(-50%,-50%) rotate(${s.r || 0}deg)`;
  save();
}

/* ================= верхняя панель и боковые панели ================= */
let pan = '';
// значки панели: свои линейные SVG вместо эмодзи (одинаково выглядят на любом ПК)
const BAR_IC = {
  lib: '<rect x="3" y="4" width="12" height="16" rx="2"/><circle cx="15" cy="12" r="6"/><circle cx="15" cy="12" r="1.6"/>',
  player: '<rect x="2.5" y="6" width="19" height="13" rx="2.5"/><circle cx="10" cy="12.5" r="4.2"/><circle cx="10" cy="12.5" r=".9"/><path d="M18 8.5v5.5l-2.6 2.2"/>',
  style: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.7-1 1.2-1.9-.6-1.1.2-2.4 1.4-2.4H17a4 4 0 0 0 4-4C21 7.3 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.1"/><circle cx="10" cy="7" r="1.1"/><circle cx="14.7" cy="7.2" r="1.1"/>',
  stick: '<path d="M12 3.2l2.6 5.5 6 .8-4.4 4.1 1.1 6L12 16.6l-5.3 3 1.1-6-4.4-4.1 6-.8z"/>',
  fs: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  fsx: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  '🖥': '<rect x="3" y="4" width="18" height="12" rx="1.8"/><path d="M8.5 20h7M12 16v4"/>',
  '🧸': '<circle cx="12" cy="6.2" r="3"/><path d="M7.5 21v-4.6a4.5 4.5 0 0 1 9 0V21M8.6 12.6 5.8 10.4M15.4 12.6l2.8-2.2"/>'
};
const barSvg = k => `<svg class="bi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${BAR_IC[k]}</svg>`;
function renderBar() {
  const bar = root.querySelector('.rm-bar');
  bar.innerHTML = [['lib', 'Мои альбомы'], ['player', 'Проигрыватель'], ['style', 'Стиль'], ['stick', 'Наклейки']]
    .map(([k, t]) => `<button data-p="${k}" class="${pan === k ? 'on' : ''}">${barSvg(k)}<b>${E(t)}</b></button>`).join('')
    + `<i class="rm-bar-sep"></i><button data-fs="1" class="rm-fs" title="${E(trR(isFs() ? 'Выйти из полноэкранного режима (Esc)' : 'Во весь экран'))}">${barSvg(isFs() ? 'fsx' : 'fs')}</button>`;
  bar.onclick = e => { if (e.target.closest('[data-fs]')) { toggleFs(); return; } const b = e.target.closest('[data-p]'); if (b) openPan(pan === b.dataset.p ? '' : b.dataset.p); };
  emit('room-bar', { bar, pan, openPan });
  // кнопки модулей (стол, предметы) приводим к тому же виду: значок SVG + подпись; полный экран — в конец за разделителем
  for (const b of bar.querySelectorAll('button:not([data-p]):not(.rm-fs)')) {
    const sp = b.querySelector(':scope > span'), ic = sp && sp.textContent.trim();
    if (sp && BAR_IC[ic]) { sp.outerHTML = barSvg(ic); }
    for (const n of [...b.childNodes]) if (n.nodeType === 3 && n.textContent.trim()) { const t = document.createElement('b'); t.textContent = n.textContent; n.replaceWith(t); }
  }
  bar.append(bar.querySelector('.rm-bar-sep'), bar.querySelector('.rm-fs'));
}
// полноэкранный режим уголка: сам #room на весь экран (Esc — выход)
const isFs = () => !!root && document.fullscreenElement === root;
function toggleFs() {
  try { if (isFs()) document.exitFullscreen(); else root.requestFullscreen({ navigationUI: 'hide' }).catch(() => toastR(trR('Полноэкранный режим недоступен'))); } catch (e) {}
}
document.addEventListener('fullscreenchange', () => { if (!root) return; root.classList.toggle('fs', isFs()); setTimeout(() => { fit(); renderBar(); }, 60); });
function openPan(k) {
  pan = k; renderBar();
  const p = root.querySelector('.rm-pan');
  p.hidden = !k; root.classList.toggle('pan', !!k); fit();
  if (k) refreshPan();
}
let libQ = '';
function refreshPan() {
  if (!pan) return;
  const p = root.querySelector('.rm-pan');
  const head = t => `<div class="pan-h"><b>${E(t)}</b><button class="pan-x" title="${E('Закрыть')}">✕</button></div>`;
  if (pan === 'lib') {
    const keep = p.querySelector('.pan-q');
    const focus = keep && document.activeElement === keep;
    const q = libQ.trim().toLowerCase();
    let al = albums().map(a => rec(a.k)).filter(Boolean);
    const realA = new Set(albums().map(a => a.name));
    const singles = tracksAll().filter(t => !t.album || !realA.has(t.album)).slice(0, 400).map(t => rec('t:' + t.id)).filter(Boolean);
    al = al.concat(singles);
    if (q) al = al.filter(r => (r.name + ' ' + r.sub).toLowerCase().includes(q));
    al.sort((a, b) => b.plays - a.plays || String(a.name).localeCompare(String(b.name)));
    p.innerHTML = head('Мои альбомы') + `<div class="fmt-row"><span>${E('Ставить как')}</span>${[['auto', '✨', 'Под проигрыватель'], ['vinyl', '💿', 'Пластинка'], ['cassette', '📼', 'Кассета'], ['cd', '💽', 'Диск']].map(([k, ic, n]) => `<button data-fmt="${k}" class="${state.libFmt === k ? 'on' : ''}" title="${E(n)}">${ic}</button>`).join('')}</div>
      <input class="pan-q" placeholder="${E('Найти альбом')}" value="${E(libQ)}">
      <p class="pan-tip">${E(trR('Тяни альбом на полку, в рамку «Супер-альбом» или прямо на проигрыватель. Клик — поставить и слушать.'))} ${E(trR('Правый клик по альбому на полке меняет формат: пластинка, кассета, диск.'))}</p>
      <div class="lib-grid">${al.slice(0, 300).map(r => `<div class="lib-a${onShelves(r.k) ? ' on' : ''}" data-k="${E(r.k)}" title="${E(r.name + (r.sub ? ' — ' + r.sub : ''))}">${face3(r, 96, 96)}<b>${E(r.name)}</b><span>${E(r.sub || '')}</span></div>`).join('') || `<p class="pan-tip">${E(trR('Ничего не нашлось.'))}</p>`}</div>`;
    const qi = p.querySelector('.pan-q');
    qi.oninput = () => { libQ = qi.value; refreshPan(); };
    if (focus) { qi.focus(); qi.setSelectionRange(qi.value.length, qi.value.length); }
    p.querySelector('.lib-grid').onpointerdown = e => { const a = e.target.closest('.lib-a'); if (a && e.button === 0) startPanDrag(e, { src: 'lib', k: a.dataset.k }); };
  } else if (pan === 'player') {
    const P = PLAYERS[state.kind], m = curModel();
    p.innerHTML = head('Проигрыватель') + `<div class="pk-kinds">${KINDS.map(k => `<button data-kind="${k}" class="${state.kind === k ? 'on' : ''}"><span>${PLAYERS[k].icon}</span>${E(PLAYERS[k].name)}</button>`).join('')}</div>
      <h4>${E('Модель')}</h4><div class="pk-list">${Object.entries(P.models).map(([k, o]) => `<button data-model="${k}" class="${m === k ? 'on' : ''}">${E(o.name)}</button>`).join('')}</div>
      <h4>${E('Цвет')}</h4><div class="pk-cols">${P.models[m].colors.map(([n, c], i) => `<button data-col="${i}" class="${(state.color[state.kind] || 0) === i ? 'on' : ''}" title="${E(n)}" style="--c:${c}"></button>`).join('')}</div>
      <p class="pan-tip">${E(trR('На полках будут стоять пластинки, кассеты или диски — под выбранный проигрыватель.'))}</p>`;
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.classList.contains('pan-x')) return openPan('');
      if (b.dataset.kind) { for (const x of [state.hero, ...state.shelves.flat()]) if (x && !state.fmt[x]) state.fmt[x] = state.kind; state.kind = b.dataset.kind; }
      else if (b.dataset.model) state.model[state.kind] = b.dataset.model;
      else if (b.dataset.col) state.color[state.kind] = +b.dataset.col;
      else return;
      sfx('click'); save(); renderAll(); refreshPan();
    };
    return;
  } else if (pan === 'style') {
    const opt = (key, map, cls) => `<div class="pk-list ${cls || ''}">${Object.entries(map).map(([k, n]) => `<button data-set="${key}" data-v="${k}" class="${state[key] === k ? 'on' : ''}">${cls === 'walls' ? `<i class="swt" data-wall="${k}"></i>` : cls === 'mats' ? `<i class="swt" style="background:${MAT[k].front}"></i>` : ''}${E(n)}</button>`).join('')}</div>`;
    p.innerHTML = head('Стиль') + `<h4>${E('Стена')}</h4>${opt('wall', WALLS, 'walls')}
      <h4>${E('Полки')}</h4>${opt('mat', MATS, 'mats')}
      <h4>${E('Как стоят альбомы')}</h4>${opt('arr', ARRS)}
      <h4>${E(trR('Рамка супер-альбома'))}</h4><div class="pk-list frames">${Object.entries(FRAMES).map(([k, f]) => { const F = k === 'custom' ? heroFrame.call(null) : f, cur = (FRAMES[state.heroFrame] ? state.heroFrame : 'gold') === k;
        const sw = k === 'custom' ? `background:conic-gradient(#f55,#fd5,#5f8,#5cf,#a5f,#f55)` : k === 'none' ? 'background:#1d1b22;outline:1px dashed rgba(255,255,255,.4)' : `background:linear-gradient(160deg,${f.a},${f.b})`;
        return `<button data-frame="${k}" class="${cur ? 'on' : ''}"><i class="fsw" style="${sw}"></i>${E(trR(f.n))}</button>`; }).join('')}</div>
      ${state.heroFrame === 'custom' ? `<label class="hero-colw">${E(trR('Цвет рамки'))} <input type="color" class="hero-col" value="${/^#[0-9a-f]{6}$/i.test(state.heroCol || '') ? state.heroCol : '#7a4fd0'}"></label>` : ''}
      <h4>${E('Свет')}</h4>${opt('light', LIGHTS)}
      ${extCat() && RoomCat.panel ? RoomCat.panel(state) : `<h4>${E('Кот')}</h4>${opt('cat', CATS)}`}
      <h4>${E('Лампа')}</h4><div class="pk-list"><button data-lamp="1" class="${state.lamp !== false ? 'on' : ''}">${E('💡 Лампа на тумбе')}</button><button data-lamp="0" class="${state.lamp === false ? 'on' : ''}">${E('Без лампы')}</button></div>
      <h4>${E('Окно')}</h4><div class="pk-list"><button data-win="1" class="${state.window ? 'on' : ''}">${E('🪟 Окно с улицей')}</button><button data-win="0" class="${state.window ? '' : 'on'}">${E('🖼 Постер вместо окна')}</button></div>
      <h4>${E(trR('Ночной режим'))}</h4><div class="pk-list"><button data-night="1" class="${state.night ? 'on' : ''}">${E(trR('🌙 Включён'))}</button><button data-night="0" class="${state.night ? '' : 'on'}">${E(trR('Выключен'))}</button></div>
      <p class="pan-tip">${E(trR('Ночью свет приглушён, реакции спокойнее, бас мягче.'))}</p>
      ${gfxPanel()}
      <p class="pan-tip">${E(trR('Погода за окном и подсветка меняются по жанру того, что играет: рок — гроза, электроника — неон, джаз — снег, поп — солнце.'))}</p>
      <p class="pan-tip">${E(trR('Металл трясёт полки, джаз приглушает свет и пускает дымок, электроника зажигает неоновые лучи.'))}</p>
      <button class="pan-wide warn" data-clear="1">${E('Снять все альбомы с полок')}</button>`;
    if (extCat() && RoomCat.bindPanel) RoomCat.bindPanel(p, () => save());
    const hc = p.querySelector('.hero-col'); if (hc) hc.oninput = () => { state.heroCol = hc.value; renderHero(); clearTimeout(hc._t); hc._t = setTimeout(save, 400); };
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.classList.contains('pan-x')) return openPan('');
      if (b.dataset.clear) {
        if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = trR('Точно? Нажми ещё раз'); return; }
        state.shelves = [[], []]; state.hero = null; save(); renderShelves(); renderHero(); refreshPan(); return;
      }
      if (b.dataset.win) { state.window = b.dataset.win === '1'; save(); renderAll(); refreshPan(); return; }
      if (b.dataset.gfx) { r3dSet(b.dataset.gfx === '3d'); setTimeout(refreshPan, 600); return; }
      if (b.dataset.q) { localStorage.setItem('room3dQ', b.dataset.q); if (window.Room3D && Room3D.ready) Room3D.setQuality(b.dataset.q); refreshPan(); return; }
      if (b.dataset.frame) { state.heroFrame = b.dataset.frame; save(); renderHero(); refreshPan(); sfx('click'); return; }
      if (b.dataset.night) { state.night = b.dataset.night === '1'; save(); nightAudio(); refreshPan(); return; }
      if (b.dataset.lamp) { state.lamp = b.dataset.lamp === '1'; save(); renderAll(); refreshPan(); return; }
      if (!b.dataset.set) return;
      state[b.dataset.set] = b.dataset.v; sfx('click'); save();
      if (b.dataset.set === 'cat') renderCat(); else if (b.dataset.set === 'light') {} else renderAll();
      refreshPan();
    };
    return;
  } else if (pan === 'stick') {
    const minis = [...new Set([state.hero, ...state.shelves.flat(), state.last].filter(Boolean))].slice(0, 16);
    p.innerHTML = head('Наклейки') + `<p class="pan-tip">${E(trR('Тяни наклейку куда угодно: на стену, обложку, проигрыватель, тумбу или стол. Клик — повесить на стену. Колесо мыши — размер, Shift+колесо — поворот, правый клик — убрать.'))}</p>
      <h4>${E('Мои фото')}</h4><div class="stk-grid ph">${state.photos.slice(0, 24).map(u => `<button data-e="img:${E(u)}"><img alt="" src="${base()}${E(u)}"></button>`).join('')}<button class="add-ph">${E('📷 Добавить фото')}</button></div>
      <h4>${E(trR('Мои стикеры'))}</h4><div class="stk-grid my">${(state.mySt || []).map(u => `<button data-e="stk:${E(u)}"><img alt="" src="${base()}${E(u)}"><i class="my-x" data-myx="${E(u)}" title="${E(trR('Убрать из набора'))}">×</i></button>`).join('')}<button class="add-my">${E(trR('＋ Свой стикер'))}</button></div>
      <label class="my-ol"><input type="checkbox" class="my-ol-in" ${state.stOutline !== false ? 'checked' : ''}> ${E(trR('Белая обводка, как у настоящих стикеров'))}</label>
      <p class="pan-tip">${E(trR('Картинку можно и просто перетащить из папки в уголок.'))} ${E(trR('Размер и поворот колесом меняются у выбранной наклейки: сначала кликни по ней.'))}</p>
      <h4>${E('Мини-альбомы')}</h4><div class="stk-grid alb">${minis.map(k => `<button data-e="alb:${E(k)}">${face3(rec(k) || { name: '?' }, 60, 60)}</button>`).join('') || `<span class="pan-tip">${E(trR('Сначала поставь альбомы на полки.'))}</span>`}</div>
      <h4>${E('Наклейки')}</h4><div class="stk-grid emb">${Object.keys(EMB).map(k => `<button data-e="emb:${k}">${embSvg(k)}</button>`).join('')}</div>
      <h4>${E('Эмодзи')}</h4><div class="stk-grid emo">${EMOJIS.map(x => `<button data-e="${E(x)}">${x}</button>`).join('')}</div>
      ${state.stickers.length ? `<button class="pan-wide warn" data-clear="1">${E('Снять все наклейки со стены')}</button>` : ''}
      <input type="file" accept="image/*" hidden class="ph-in"><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden class="my-in">`;
    p.onpointerdown = e => { if (e.target.closest('.my-x')) return; const b = e.target.closest('[data-e]'); if (b && e.button === 0) startPanDrag(e, { src: 'stk', e: b.dataset.e }); };
    p.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.classList.contains('pan-x')) return openPan('');
      if (b.dataset.clear) { if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = trR('Точно? Нажми ещё раз'); return; } state.stickers = []; save(); renderStickers(); refreshPan(); return; }
      if (b.classList.contains('add-ph')) p.querySelector('.ph-in').click();
      if (b.classList.contains('add-my')) p.querySelector('.my-in').click();
    };
    p.addEventListener('click', e => { const x = e.target.closest('.my-x'); if (!x) return; e.stopPropagation(); state.mySt = (state.mySt || []).filter(u => u !== x.dataset.myx); save(); refreshPan(); sfx('rustle'); }, true);
    p.querySelector('.my-ol-in').onchange = e => { state.stOutline = e.target.checked; save(); };
    p.querySelector('.my-in').onchange = e => { const f = e.target.files && e.target.files[0]; if (f) addCustomSticker(f, null); e.target.value = ''; };
    p.querySelector('.ph-in').onchange = async e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      try {
        const r = await fetch(base() + '/api/room/photo', { method: 'POST', body: f, headers: { 'Content-Type': f.type || 'application/octet-stream' } });
        const j = await r.json(); if (!r.ok || !j.url) throw new Error(j.error || '');
        state.photos = [j.url, ...state.photos.filter(u => u !== j.url)].slice(0, 60);
        addStickerAt('img:' + j.url, null); refreshPan();
      } catch (err) { toastR(trR('Не удалось загрузить фото')); }
    };
  }
  const x = p.querySelector('.pan-x'); if (x) x.onclick = () => openPan('');
  if (pan === 'lib') p.onclick = e => { if (e.target.closest('.pan-x')) return openPan(''); const f = e.target.closest('[data-fmt]'); if (f) { state.libFmt = f.dataset.fmt; save(); refreshPan(); sfx('click'); } };
}

/* ---- меню альбома (правый клик): формат, убрать с полки; отмена ---- */
let ctxEl = null, hovK = null, undoEl = null, undoT = 0;
function closeMenu() { if (ctxEl) { ctxEl.remove(); ctxEl = null; } }
function extDrop(id, k, src) {
  const ev = { id, k, src, ok: false };
  try { window.dispatchEvent(new CustomEvent('room-album-drop', { detail: ev })); } catch (e) {}
  if (!ev.ok) return false;
  if (src !== 'lib') removeEverywhere(k);
  save(); renderShelves(); renderHero(); refreshPan(); sfx('rustle');
  return true;
}
const hasDrawer = () => !!(root && root.querySelector('[data-room-drop="drawer"]'));
function albMenu(k, cx, cy, isHero) {
  closeMenu();
  const r = rec(k) || { name: '?' }, f = fmtOf(k), ps = state.pose[k] || '';
  const m = ctxEl = document.createElement('div'); m.className = 'rm-ctx';
  m.innerHTML = `<div class="ctx-t">${E(r.name)}</div>` +
    `<button data-play="1">▶ ${E(trR('Поставить в проигрыватель'))}</button>` +
    `<hr><div class="ctx-s">${E(trR('Носитель'))}</div>` +
    [['vinyl', '💿'], ['cassette', '📼'], ['cd', '💽']].map(([v, ic]) => `<button data-f="${v}" class="${f === v ? 'on' : ''}">${ic} ${E(trR(MEDIA_NAME[v]))}</button>`).join('') +
    (isHero ? '' : `<hr><div class="ctx-s">${E(trR('Как стоит'))}</div><div class="ctx-row">` + [['', '✨', 'Как у полки'], ['face', '▮', POSES.face], ['lean', '⟋', POSES.lean], ['tilt', '◇', POSES.tilt], ['over', '▤', POSES.over]].map(([v, ic, t]) => `<button data-p="${v}" class="${ps === v ? 'on' : ''}" title="${E(trR(t))}">${ic}</button>`).join('') + '</div>') +
    `<hr>` + (hasDrawer() ? `<button data-drawer="1">🗄 ${E(trR('Убрать в ящик стола'))}</button>` : '') +
    `<button data-x="1" class="del">↩ ${E(trR(isHero ? 'Снять с места супер-альбома' : 'Снять с полки'))}</button>`;
  document.body.appendChild(m);
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.min(cx, innerWidth - w - 8) + 'px'; m.style.top = Math.max(8, Math.min(cy, innerHeight - h - 8)) + 'px';
  m.addEventListener('pointerdown', e => e.stopPropagation());
  m.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.x) takeOff(k);
    else if (b.dataset.play) { closeMenu(); openInsert(k); return; }
    else if (b.dataset.drawer) { if (extDrop('drawer', k, isHero ? 'hero' : 'shelf')) toastR(trR('Убрал в ящик стола')); }
    else if (b.dataset.p !== undefined) { if (b.dataset.p) state.pose[k] = b.dataset.p; else delete state.pose[k]; save(); renderShelves(); sfx('clack'); }
    else { state.fmt[k] = b.dataset.f; save(); renderShelves(); renderHero(); sfx('clack'); if (pan) refreshPan(); }
    closeMenu();
  });
  setTimeout(() => document.addEventListener('pointerdown', closeMenu, { once: true }), 0);
}
// поставить альбом на первую полку, где есть место (для ящика стола и других модулей)
function placeAlbum(k) {
  if (!k) return false;
  for (let si = 0; si < state.shelves.length; si++) {
    if (state.shelves[si].includes(k)) return true;
    state.shelves[si].push(k);
    if (state.shelves[si].length <= SHELF_MAX && shelfLayout(si).end <= SHELVES[si].w - 10) { save(); renderShelves(); refreshPan(); sfx('click'); return true; }
    state.shelves[si].pop();
  }
  if (!state.hero) { state.hero = k; save(); renderHero(); refreshPan(); return true; }
  toastR(trR('Полки заполнены: убери что-нибудь'));
  return false;
}
function takeOff(k) {
  const snap = { shelves: state.shelves.map(a => a.slice()), hero: state.hero };
  removeEverywhere(k); save(); renderShelves(); renderHero(); refreshPan(); sfx('rustle'); closeMenu();
  const r = rec(k) || { name: '?' };
  if (!undoEl) { undoEl = document.createElement('div'); undoEl.className = 'rm-undo'; document.body.appendChild(undoEl); }
  undoEl.innerHTML = `<span>${E(trR('Снял с полки'))}: <b>${E(r.name)}</b></span><button>${E(trR('Вернуть'))}</button>`;
  undoEl.classList.add('show');
  undoEl.querySelector('button').onclick = () => { state.shelves = snap.shelves; state.hero = snap.hero; save(); renderShelves(); renderHero(); refreshPan(); sfx('clack'); undoEl.classList.remove('show'); };
  clearTimeout(undoT); undoT = setTimeout(() => undoEl && undoEl.classList.remove('show'), 6000);
}

/* ================= крупная сцена: достать пластинку и поставить ================= */
Object.assign(SFX, {
  thunk() { const t = ictx.currentTime, o = ictx.createOscillator(), g = bus(.0001, .1); o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(48, t + .2); o.connect(g); env(g, t, .004, .7, .25, .0001); o.start(t); o.stop(t + .3);
    const n = noiseSrc(t, .08), lp = filt('lowpass', 900), g2 = bus(.0001, 0); n.connect(lp); lp.connect(g2); env(g2, t, .002, .3, .06, .0001); },
  sleeve() { const t = ictx.currentTime, n = noiseSrc(t, .5), bp = filt('bandpass', 2200, .6), g = bus(.0001, .05); bp.frequency.setValueAtTime(1500, t); bp.frequency.linearRampToValueAtTime(3200, t + .45); n.connect(bp); bp.connect(g); env(g, t, .06, .22, .4, .0001); },
  needle() { // шорох иглы: тихий шум и щелчки
    const t = ictx.currentTime, n = noiseSrc(t, 2.2), bp = filt('bandpass', 1800, .5), g = bus(.0001, 0); n.connect(bp); bp.connect(g);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.06, t + .15); g.gain.linearRampToValueAtTime(.04, t + 1.6); g.gain.exponentialRampToValueAtTime(.0001, t + 2.2);
    for (let i = 0; i < 14; i++) { const tt = t + Math.random() * 2, c = noiseSrc(tt, .01), h = filt('highpass', 2500), gg = bus(.0001, 0); c.connect(h); h.connect(gg); env(gg, tt, .001, .25 * Math.random() + .05, .008, .0001); }
    const tt = t + .05, d = noiseSrc(tt, .06), l = filt('lowpass', 700), dg = bus(.0001, 0); d.connect(l); l.connect(dg); env(dg, tt, .002, .5, .05, .0001); },
  clack() { [0, .07].forEach((d, i) => { const t = ictx.currentTime + d, n = noiseSrc(t, .04), bp = filt('bandpass', i ? 1800 : 2600, 3), g = bus(.0001, .05); n.connect(bp); bp.connect(g); env(g, t, .001, .5, .03, .0001); }); },
  key() { const t = ictx.currentTime, n = noiseSrc(t, .05), bp = filt('bandpass', 1200, 2), g = bus(.0001, .05); n.connect(bp); bp.connect(g); env(g, t, .001, .6, .04, .0001);
    const o = ictx.createOscillator(), g2 = bus(.0001, 0); o.frequency.setValueAtTime(160, t + .02); o.frequency.exponentialRampToValueAtTime(70, t + .12); o.connect(g2); env(g2, t + .02, .003, .4, .1, .0001); o.start(t); o.stop(t + .2); },
  pop() { const t = ictx.currentTime, n = noiseSrc(t, .03), hp = filt('highpass', 1800), g = bus(.0001, .05); n.connect(hp); hp.connect(g); env(g, t, .001, .55, .02, .0001); },
  whir() { const t = ictx.currentTime, o = ictx.createOscillator(), lp = filt('lowpass', 900), g = bus(.0001, .05); o.type = 'sawtooth'; o.frequency.setValueAtTime(60, t); o.frequency.exponentialRampToValueAtTime(420, t + .9);
    o.connect(lp); lp.connect(g); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.08, t + .2); g.gain.linearRampToValueAtTime(.05, t + .9); g.gain.exponentialRampToValueAtTime(.0001, t + 1.4); o.start(t); o.stop(t + 1.5); }
});

let insOpen = false, insArm = null, INS = null;
const FLAT = () => state.kind === 'vinyl' || (state.kind === 'cd' && curModel() !== 'wall');
function openInsert(k) { BOXFULL = true; try { return openInsert0(k); } finally { BOXFULL = false; } }
function openInsert0(k) {
  const r = rec(k);
  if (!r) return;
  if (lowfx() && false) { playNow(k); return; }
  closePanIfNarrow();
  const f = fmtOf(k);
  if (f !== state.kind) { for (const x of [state.hero, ...state.shelves.flat()]) if (x && !state.fmt[x]) state.fmt[x] = state.kind; state.kind = f; save(); renderAll(); if (pan === 'player') refreshPan(); }
  insOpen = true;
  const kind = state.kind, spec = playerSpec(kind, curModel(), curColor(), null);
  const S = Math.min(1.45, 820 / spec.w, 520 / spec.h), ang = FLAT() ? -28 : -4;
  const el = document.createElement('div');
  el.className = 'rm-ins k-' + kind;
  el.innerHTML = `<div class="ins-bg"></div>
    <div class="ins-stage"><div class="ins-grp g3" style="transform-origin:1060px 600px 0;transform:rotateX(${ang}deg)">
      <div class="g3 ins-table" style="transform:translate3d(400px,600px,-500px) rotateX(90deg)"></div>
      <div class="ins-pl rm-pl g3" data-kind="${kind}" data-model="${curModel()}" style="transform:translate3d(${1060 - spec.w * S / 2}px,${600 - spec.h * S}px,${-spec.d * S / 2}px) scale3d(${S},${S},${S})">${spec.html}</div>
    </div></div>
    <div class="ins-layer"></div>
    <div class="ins-ui"><div class="ins-t"><b>${E(r.name)}</b><span>${E(r.sub || '')}</span></div><p class="ins-hint"></p>
      <div class="ins-btns"><button class="ins-play" hidden>▶</button><button class="ins-skip">${E(trR('Сразу играть'))}</button><button class="ins-x" title="${E(trR('Закрыть (Esc)'))}">✕</button></div></div>`;
  root.appendChild(el);
  INS = { el, k, r, kind, phase: '', spec, layer: el.querySelector('.ins-layer'), pl: el.querySelector('.ins-pl'), stage: el.querySelector('.ins-stage'), float: null, t0: performance.now() };
  insFit();
  el.querySelector('.ins-x').onclick = () => closeInsert();
  el.querySelector('.ins-skip').onclick = () => { playNow(k); closeInsert(); };
  el.querySelector('.ins-play').onclick = () => pressPlay();
  el.addEventListener('pointerdown', insDown);
  el.addEventListener('pointermove', insMove);
  el.addEventListener('pointerup', insUp);
  requestAnimationFrame(() => el.classList.add('in'));
  if (kind === 'vinyl') insVinyl(); else if (kind === 'cassette') insCass(); else insCd();
}
function closePanIfNarrow() { if (root.clientWidth < 900 && pan) openPan(''); }
function insFit() {
  if (!INS) return;
  const W = INS.el.clientWidth || 1, H = INS.el.clientHeight || 1, k = Math.min(W / SW, H / SH);
  INS.stage.style.transform = `translate(${(W - SW * k) / 2}px,${(H - SH * k) / 2}px) scale(${k})`;
  INS.k2 = k;
}
function hint(t) { if (INS) INS.el.querySelector('.ins-hint').textContent = trR(t); }
function slotRect() { const s = INS.pl.querySelector('.media-slot'); return s ? s.getBoundingClientRect() : null; }
function layerXY(x, y) { const r = INS.layer.getBoundingClientRect(); return [x - r.left, y - r.top]; }
// носитель, который держим в руке (2D поверх сцены)
function makeFloat(html, w, h, x, y, cls) {
  const f = document.createElement('div');
  f.className = 'ins-float ' + (cls || '');
  f.style.cssText = `width:${w}px;height:${h}px;left:${x - w / 2}px;top:${y - h / 2}px`;
  f.innerHTML = html;
  INS.layer.appendChild(f);
  return f;
}
function insVinyl() {
  const W = INS.layer.clientWidth, H = INS.layer.clientHeight, s = Math.min(380, W * .3, H * .55);
  const cx = Math.max(s * .62, W * .22), cy = H * .52;
  const sl = document.createElement('div');
  sl.className = 'ins-sleeve';
  sl.style.cssText = `width:${s}px;height:${s}px;left:${cx - s / 2}px;top:${cy - s / 2}px`;
  sl.innerHTML = `${face3(INS.r, s, s)}<i class="sl-open"></i>`;
  const disc = makeFloat(vinylHtml(INS.r), s * .96, s * .96, cx + s * .1, cy, 'disc in-sleeve');
  INS.layer.insertBefore(disc, INS.layer.firstChild);
  INS.layer.appendChild(sl);
  INS.sleeve = sl; INS.float = disc; INS.home = [cx, cy]; INS.out = s * .1; INS.size = s * .96; INS.sw = s;
  INS.phase = 'pull';
  hint('Потяни пластинку из конверта вправо');
  disc.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(18px)' }, { transform: 'translateX(0)' }], { duration: 900, delay: 500, iterations: 2, easing: 'ease-in-out' });
}
function insCass() {
  const W = INS.layer.clientWidth, H = INS.layer.clientHeight, w = Math.min(340, W * .3), h = w * .64;
  const cx = Math.max(w * .6, W * .22), cy = H * .52;
  const cs = document.createElement('div');
  cs.className = 'ins-case cass';
  cs.style.cssText = `width:${w + 26}px;height:${h + 26}px;left:${cx - w / 2 - 13}px;top:${cy - h / 2 - 13}px`;
  cs.innerHTML = `<div class="case-back"></div><div class="case-lid"><div class="case-card">${face3(INS.r, w, h)}</div></div>`;
  INS.layer.appendChild(cs);
  const c = makeFloat(cassHtml(INS.r, '', '#2a2730'), w, h, cx, cy, 'cass in-case');
  INS.layer.insertBefore(c, cs);
  INS.box = cs; INS.float = c; INS.home = [cx, cy]; INS.size = w;
  INS.phase = 'case';
  hint('Открой коробку с кассетой');
}
function insCd() {
  const W = INS.layer.clientWidth, H = INS.layer.clientHeight, s = Math.min(330, W * .28, H * .5);
  const cx = Math.max(s * .62, W * .22), cy = H * .52;
  const cs = document.createElement('div');
  cs.className = 'ins-case jewel';
  cs.style.cssText = `width:${s}px;height:${s * .88}px;left:${cx - s / 2}px;top:${cy - s * .44}px`;
  cs.innerHTML = `<div class="case-back"><i class="tray-teeth"></i></div><div class="case-lid"><div class="case-card">${face3(INS.r, s, s * .88)}</div><i class="glare"></i></div>`;
  INS.layer.appendChild(cs);
  const d = makeFloat(cdHtml(INS.r), s * .8, s * .8, cx, cy, 'cd in-case');
  INS.layer.insertBefore(d, cs);
  INS.box = cs; INS.float = d; INS.home = [cx, cy]; INS.size = s * .8;
  INS.phase = 'case';
  hint('Открой коробку с диском');
}
let insDrag = null;
function insDown(e) {
  if (!INS || e.button !== 0) return;
  const t = e.target;
  if (t.closest('.ins-ui')) return;
  const ph = INS.phase;
  if (ph === 'case' && t.closest('.ins-case')) {
    INS.box.classList.add('open'); sfx(INS.kind === 'cd' ? 'clack' : 'clack');
    INS.phase = 'free0';
    setTimeout(() => { if (INS) { INS.float.classList.remove('in-case'); INS.float.style.zIndex = 3; } }, 260);
    hint(INS.kind === 'cd' ? 'Возьми диск и положи в проигрыватель' : 'Возьми кассету и вставь в магнитофон');
    return;
  }
  if (ph === 'press') { const key = t.closest('.bk'); if (key && key.dataset.key === '2') pressPlay(); return; }
  if (!t.closest('.ins-float') && !(ph === 'pull' && t.closest('.ins-sleeve'))) return;
  e.preventDefault();
  try { INS.el.setPointerCapture(e.pointerId); } catch (er) {}
  const f = INS.float, r = f.getBoundingClientRect(), [lx, ly] = layerXY(e.clientX, e.clientY);
  insDrag = { dx: r.left + r.width / 2 - e.clientX, dy: r.top + r.height / 2 - e.clientY, sx: lx, last: 0 };
  if (ph === 'free0' && INS.kind === 'cd') sfx('pop');
  if (ph === 'free0') INS.phase = 'free';
  f.classList.add('held');
}
function insMove(e) {
  if (!insDrag || !INS) return;
  const f = INS.float, [lx, ly] = layerXY(e.clientX, e.clientY);
  if (INS.phase === 'pull') {
    const out = clamp(INS.out + (lx - insDrag.sx), INS.sw * .1, INS.sw * 1.1);
    f.style.left = (INS.home[0] + out - INS.size / 2) + 'px';
    if (Math.abs(out - insDrag.last) > 60) { sfx('sleeve'); insDrag.last = out; }
    if (out > INS.sw * .85) { INS.phase = 'free'; f.classList.remove('in-sleeve'); f.style.zIndex = 3; hint('Положи пластинку на проигрыватель'); INS.sleeve.classList.add('empty'); insDrag.dx = 0; insDrag.dy = 0; }
    return;
  }
  const x = lx + insDrag.dx, y = ly + insDrag.dy;
  f.style.left = (x - f.offsetWidth / 2) + 'px'; f.style.top = (y - f.offsetHeight / 2) + 'px';
  const sr = slotRect(); if (!sr) return;
  const [sx, sy] = layerXY(sr.left + sr.width / 2, sr.top + sr.height / 2);
  const near = Math.hypot(x - sx, y - sy) < Math.max(sr.width, sr.height) * .55;
  INS.pl.classList.toggle('drop', near);
  // по мере приближения носитель «ложится» в перспективу проигрывателя
  if (FLAT()) { const d = clamp(Math.hypot(x - sx, y - sy) / 500, 0, 1); f.style.transform = `scaleY(${lerp(sr.height / sr.width, 1, d).toFixed(3)})`; }
}
function insUp(e) {
  if (!insDrag || !INS) return;
  insDrag = null;
  const f = INS.float; f.classList.remove('held');
  if (INS.phase === 'pull') { // не дотянул — пластинка уезжает обратно
    f.style.transition = 'left .35s ease'; f.style.left = (INS.home[0] + INS.out - INS.size / 2) + 'px'; setTimeout(() => { if (f) f.style.transition = ''; }, 380); return;
  }
  if (INS.phase !== 'free') return;
  const sr = slotRect(); if (!sr) return;
  const fr = f.getBoundingClientRect();
  const near = Math.hypot(fr.left + fr.width / 2 - (sr.left + sr.width / 2), fr.top + fr.height / 2 - (sr.top + sr.height / 2)) < Math.max(sr.width, sr.height) * .55;
  INS.pl.classList.remove('drop');
  if (!near) { hint(INS.kind === 'vinyl' ? 'Положи пластинку на проигрыватель' : INS.kind === 'cd' ? 'Положи диск в проигрыватель' : 'Вставь кассету в магнитофон'); return; }
  placeMedia(sr);
}
function placeMedia(sr) {
  const f = INS.float, [x, y] = layerXY(sr.left, sr.top);
  INS.phase = 'placing';
  f.style.transition = 'left .35s ease, top .35s ease, width .35s ease, height .35s ease, transform .35s ease';
  f.style.left = x + 'px'; f.style.top = y + 'px'; f.style.width = sr.width + 'px'; f.style.height = (FLAT() ? sr.width : sr.height) + 'px';
  f.style.transform = FLAT() ? `translateY(${-(sr.width - sr.height) / 2}px) scaleY(${(sr.height / sr.width).toFixed(3)})` : 'none';
  setTimeout(() => {
    if (!INS) return;
    const slot = INS.pl.querySelector('.media-slot');
    if (slot) slot.innerHTML = mediaHtml(INS.kind, INS.r);
    f.remove(); INS.float = null;
    INS.pl.classList.add('has');
    if (INS.kind === 'vinyl') {
      sfx('thunk');
      hint('Опускаю иглу…');
      setTimeout(() => { if (INS) INS.armWant = true; }, 350);
      setTimeout(() => { if (!INS) return; sfx('needle'); INS.pl.classList.add('on'); }, 1300);
      setTimeout(() => { if (!INS) return; startPlay(); }, 1700);
    } else if (INS.kind === 'cassette') {
      sfx('clack'); INS.pl.classList.add('shut');
      INS.phase = 'press'; hint('Нажми ▶ на магнитофоне');
      const key = INS.pl.querySelector('.bk[data-key="2"]'); if (key) key.classList.add('glow');
      INS.el.querySelector('.ins-play').hidden = false;
    } else {
      sfx('clack'); INS.pl.classList.add('shut');
      setTimeout(() => { if (!INS) return; sfx('whir'); INS.pl.classList.add('on'); }, 350);
      setTimeout(() => { if (!INS) return; startPlay(); }, 1100);
    }
  }, 360);
}
function pressPlay() {
  if (!INS || INS.phase !== 'press') return;
  const key = INS.pl.querySelector('.bk[data-key="2"]'); if (key) { key.classList.remove('glow'); key.classList.add('down'); }
  sfx('key'); INS.pl.classList.add('on'); INS.el.querySelector('.ins-play').hidden = true;
  setTimeout(startPlay, 450);
}
function playNow(k) { state.last = k; save(); playRec(k); }
function startPlay() {
  if (!INS) return;
  INS.phase = 'done';
  playNow(INS.k);
  hint('Играет ♪');
  setTimeout(() => closeInsert(), 1300);
}
function closeInsert() {
  if (!INS) return;
  const el = INS.el; INS = null; insDrag = null;
  el.classList.remove('in'); el.classList.add('out');
  setTimeout(() => el.remove(), 380);
  insOpen = false;
  shownRec = '__';
  syncPlayerAnim(true);
}
const INS_SP = { a: 0, v: 0 };
function insFrame(dt) { if (!INS) return; if (INS.kind === 'vinyl') taDrive(INS.pl, INS.spec, !!INS.armWant, 0, dt || .016); spinDrive(INS.pl, INS.pl.classList.contains('on'), dt || .016, INS.kind, INS_SP); }
window.addEventListener('resize', () => { if (INS) insFit(); });

/* ================= тонарм, вращение диска, скретч ================= */
// Тонарм: сначала поднимается, поворачивается к пластинке, плавно опускается; при паузе — обратно на стойку.
function taDrive(el, spec, want, prog, dt) {
  const g = spec && spec.arm; if (!el || !g) return;
  let s = el._ta;
  if (!s || !s.yawEl.isConnected) s = el._ta = { yaw: 0, lift: 0, yawEl: el.querySelector('.ta-yaw'), liftEl: el.querySelector('.ta-lift'), k: '' };
  if (!s.yawEl) return;
  if (g.a0 === undefined) { g.a0 = armAngle(g, 145); g.a1 = armAngle(g, 66); }
  const tgt = want ? g.a0 + (g.a1 - g.a0) * clamp(prog, 0, 1) : 0, dy = tgt - s.yaw;
  if (Math.abs(dy) > .8) {
    s.lift = Math.min(9, s.lift + dt * 30);
    if (s.lift > 7) s.yaw += Math.sign(dy) * Math.min(Math.abs(dy), dt * 24);
  } else {
    s.yaw = tgt;
    if (s.lift > 0) { const was = s.lift; s.lift = Math.max(0, s.lift - dt * (want ? 7 : 14)); if (want && was > 0 && s.lift === 0 && el === elPlayer) sfx('needle'); }
  }
  const k = s.yaw.toFixed(2) + '|' + s.lift.toFixed(2);
  if (k === s.k) return; s.k = k;
  s.yawEl.style.transform = `translateZ(${TA_H}px) rotateZ(${s.yaw.toFixed(2)}deg)`;
  s.liftEl.style.transform = `rotateX(${s.lift.toFixed(2)}deg)`;
}
// Диск крутится из JS (а не CSS-анимацией), чтобы кот ехал ровно вместе с пластинкой и её можно было крутить рукой.
const SPIN = { a: 0, v: 0, held: false };
function spinDrive(el, on, dt, kind, sp) {
  if (!el) return;
  sp = sp || SPIN;
  const full = kind === 'cd' ? 800 : 200; // градусов в секунду: 33⅓ об/мин ≈ 200°/с
  if (!sp.held) { const tv = on ? full : 0; sp.v += (tv - sp.v) * Math.min(1, dt * (on ? 2.2 : 1.4)); if (Math.abs(sp.v) < .5 && !on) sp.v = 0; sp.a = (sp.a + sp.v * dt) % 360; }
  if (!sp.els || (sp.els[0] && !sp.els[0].isConnected) || sp.el !== el) { sp.el = el; sp.els = kind === 'cassette' ? [] : [...el.querySelectorAll('.media-slot')]; }
  const t = `rotate(${sp.a.toFixed(1)}deg)`;
  if (t !== sp.t) { sp.t = t; for (const m of sp.els) m.style.transform = t; }
}
function playerStep(dt) {
  if (!elPlayer || !pSpec) return;
  const has = elPlayer.classList.contains('has'), on = has && isPlaying();
  let p = 0; try { p = st.dur ? clamp(st.pos / st.dur, 0, 1) : 0; } catch (e) {}
  if (SCR.on) p = SCR.prog;
  if (state.kind === 'vinyl') taDrive(elPlayer, pSpec, on || SCR.on, p, dt);
  spinDrive(elPlayer, on, dt, state.kind);
  if (state.kind === 'cd') cdDisplay(has);
}
// дисплей CD-плеера: номер трека и время, обновляется только при смене секунды
let cdTxt = '';
function cdDisplay(has) {
  const el = elPlayer.querySelector('.cd-t'); if (!el) return;
  let s = '--:--';
  if (has) { try { const r = playerMediaRec(), n = r && r.ids ? r.ids.indexOf(st.id) + 1 : 0, sec = Math.max(0, st.pos | 0); s = (n > 0 ? String(n).padStart(2, '0') + '  ' : '') + (sec / 60 | 0) + ':' + String(sec % 60).padStart(2, '0'); } catch (e) {} }
  if (s !== cdTxt || el.textContent !== s) { cdTxt = s; el.textContent = s; }
}

/* ---- скретч: крутишь пластинку мышкой — музыка идёт вперёд или назад ---- */
const SCR = { on: false, buf: null, bufId: '', loading: false, pos: 0, prog: 0, v: 0, rv: 0, dir: 0, src: null, gain: null, lastA: 0, lastT: 0, c: null, ratio: 1, wasPlaying: false, el: null };
function mediaEl() { try { if (typeof audio !== 'undefined' && audio) return audio; } catch (e) {} return null; }
function scrCtx() { const o = window.mmOut; return o && o.context ? o.context : null; }
function scrLoad() {
  const t = curTrack(), a = mediaEl(), ctx = scrCtx();
  if (!t || !a || !ctx || lowfx() || SCR.loading || SCR.bufId === t.id) return;
  SCR.loading = true; const id = t.id;
  fetch(a.currentSrc || a.src).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(buf => {
    SCR.loading = false; const c = curTrack(); if (!c || c.id !== id) return;
    SCR.bufId = id; SCR.buf = buf; SCR.rev = null;
  }).catch(() => { SCR.loading = false; });
}
// перевёрнутый кусок ±12 с вокруг точки — для игры задом наперёд
function scrRev(center) {
  const b = SCR.buf, sr = b.sampleRate, w0 = Math.max(0, center - 12), w1 = Math.min(b.duration, center + 12);
  const n = Math.max(1, Math.floor((w1 - w0) * sr)), ctx = scrCtx(), r = ctx.createBuffer(b.numberOfChannels, n, sr), o = Math.floor(w0 * sr);
  for (let ch = 0; ch < b.numberOfChannels; ch++) { const s = b.getChannelData(ch), d = r.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = s[o + n - 1 - i] || 0; }
  SCR.rev = { buf: r, w0, w1 };
}
function scrAngle(e) { const [cx, cy] = SCR.c; return Math.atan2((e.clientY - cy) * SCR.ratio, e.clientX - cx) * 180 / Math.PI; }
function scrStart(e) {
  const a = mediaEl(), slot = elPlayer && elPlayer.querySelector('.platter > .pk-top');
  if (!slot) return false;
  const r = slot.getBoundingClientRect();
  SCR.c = [r.left + r.width / 2, r.top + r.height / 2]; SCR.ratio = r.width / Math.max(1, r.height);
  SCR.on = true; SPIN.held = true; SCR.v = 0; SCR.dir = 0; SCR.sweep = 0; SCR.t0 = performance.now();
  SCR.wasPlaying = isPlaying();
  SCR.pos = a ? a.currentTime : 0; SCR.dur = a && a.duration || 1;
  SCR.lastA = scrAngle(e); SCR.lastT = performance.now();
  if (a) { SCR.el = a; SCR.muted = a.muted; a.muted = true; }
  const ctx = scrCtx();
  if (ctx && SCR.buf && SCR.bufId === (curTrack() || {}).id) { SCR.gain = ctx.createGain(); SCR.gain.connect(window.mmOut); scrRev(SCR.pos); }
  else scrLoad();
  sfx('needle');
  return true;
}
function scrSource(dir) {
  const ctx = scrCtx(); if (!ctx || !SCR.gain) return;
  if (SCR.src) { try { SCR.src.stop(); } catch (e) {} SCR.src.disconnect(); SCR.src = null; }
  if (!dir) return;
  const s = ctx.createBufferSource();
  if (dir > 0) { s.buffer = SCR.buf; s.connect(SCR.gain); s.start(0, clamp(SCR.pos, 0, SCR.buf.duration - .01)); }
  else { if (!SCR.rev || SCR.pos < SCR.rev.w0 + .3 || SCR.pos > SCR.rev.w1) scrRev(SCR.pos); s.buffer = SCR.rev.buf; s.connect(SCR.gain); s.start(0, clamp(SCR.rev.w1 - SCR.pos, 0, SCR.rev.buf.duration - .01)); }
  s.playbackRate.value = 0; SCR.src = s; SCR.dir = dir;
}
function scrMove(e) {
  if (!SCR.gain && SCR.buf && SCR.bufId === (curTrack() || {}).id && scrCtx()) { SCR.gain = scrCtx().createGain(); SCR.gain.connect(window.mmOut); scrRev(SCR.pos); SCR.dir = 0; }
  const now = performance.now(), dt = Math.max(.004, (now - SCR.lastT) / 1000), a = scrAngle(e);
  let da = a - SCR.lastA; if (da > 180) da -= 360; if (da < -180) da += 360;
  SCR.lastA = a; SCR.lastT = now; SCR.sweep += da;
  SPIN.a = (SPIN.a + da + 360) % 360;
  const secs = da / 200; // 200° пластинки = 1 секунда музыки
  SCR.pos = clamp(SCR.pos + secs, 0, SCR.dur - .05); SCR.prog = SCR.pos / SCR.dur;
  SCR.v = SCR.v * .5 + (secs / dt) * .5;
  scrAudio();
}
function scrAudio() {
  if (!SCR.gain) return;
  const dir = Math.abs(SCR.v) < .03 ? SCR.dir : Math.sign(SCR.v);
  if (dir !== SCR.dir) scrSource(dir);
  if (SCR.src) { const ctx = scrCtx(); SCR.src.playbackRate.setTargetAtTime(clamp(Math.abs(SCR.v), 0, 4), ctx.currentTime, .02); }
}
// мышь держит пластинку неподвижно — звук замирает
function scrFrame(dt) { if (!SCR.on) return; if (performance.now() - SCR.lastT > 60) { SCR.v *= Math.exp(-dt * 18); scrAudio(); } }
function scrEnd() {
  if (!SCR.on) return;
  SCR.on = false; SPIN.held = false; SPIN.v = SCR.wasPlaying ? 120 : 0;
  scrSource(0);
  if (SCR.gain) { SCR.gain.disconnect(); SCR.gain = null; }
  const a = SCR.el;
  // прокрутил пластинку почти на полный оборот (или резко крутанул) — следующий/предыдущий трек;
  // короткое покачивание остаётся скретчем
  const sw = SCR.sweep || 0, fast = Math.abs(sw) / Math.max(.05, (performance.now() - SCR.t0) / 1000);
  const skip = Math.abs(sw) >= 320 || (Math.abs(sw) >= 150 && fast > 450) ? Math.sign(sw) : 0;
  if (a) { if (!skip) { try { a.currentTime = SCR.pos; } catch (e) {} } a.muted = !!SCR.muted; }
  SCR.el = null;
  if (skip) trackSkip(skip);
}

/* ---- искры по уровню альбома: из иглы, из кассетника или с диска ----
   Один canvas поверх сцены. Позицию источника берём из DOM раз в полсекунды, не каждый кадр. */
const SPK = { c: null, x: null, p: [], src: null, srcT: 0, acc: 0, w: 0, h: 0, tier: 0, flash: 0 };
const SPK_COL = { 1: ['#ffd65a', '#ffb52e', '#fff3b0'], 2: ['#ffffff', '#dfe6ef', '#c4cedb'], 3: ['#ffffff', '#d9ccff', '#a7e6ff'], 4: ['#bfe9ff', '#5fb8ff', '#ffffff'], 5: null, 6: ['#ffffff', '#ff3cac', '#2b86ff', '#b49bff'] };
function spkSrc() {
  if (!elPlayer) return null;
  const sel = state.kind === 'vinyl' ? '.ta-cart' : state.kind === 'cassette' ? '.bb-door, .bb-slot-top, .media-slot' : '.media-slot';
  const el = elPlayer.querySelector(sel); if (!el) return null;
  const r = el.getBoundingClientRect(), v = SPK.c.getBoundingClientRect();
  if (!r.width) return null;
  if (state.kind === 'cd') return { x: r.left - v.left + r.width * .5, y: r.top - v.top + r.height * .5, rx: r.width * .45, ry: r.height * .45, ring: true };
  return { x: r.left - v.left + r.width / 2, y: r.top - v.top + r.height * (state.kind === 'vinyl' ? .9 : .3), rx: state.kind === 'vinyl' ? 2 : r.width * .3, ry: 2 };
}
function spkFrame(dt, now) {
  if (!view) return;
  const r = elPlayer && pSpec ? playerMediaRec() : null, tier = r && elPlayer.classList.contains('has') && isPlaying() ? Math.min(6, r.tier || 0) : 0;
  if (!SPK.c) { SPK.c = document.createElement('canvas'); SPK.c.className = 'rm-spk'; view.appendChild(SPK.c); SPK.x = SPK.c.getContext('2d'); }
  if (!tier && !SPK.p.length) { if (SPK.w) { SPK.x.clearRect(0, 0, SPK.w, SPK.h); SPK.w = 0; SPK.c.width = SPK.c.height = 0; } return; }
  const vw = VW, vh = VH;
  if (SPK.w !== vw || SPK.h !== vh) { SPK.w = SPK.c.width = vw; SPK.h = SPK.c.height = vh; }
  if (now - SPK.srcT > 2000 || SPK.tier !== tier) { SPK.srcT = now; SPK.src = tier ? spkSrc() : null; }
  SPK.tier = tier;
  const low = lowfx(), rate = tier ? (low ? 6 : 14 + tier * 6) * (.6 + bass * 1.2) : 0;
  const s = SPK.src;
  if (s && tier) {
    SPK.acc += rate * dt;
    while (SPK.acc > 1) {
      SPK.acc--;
      const a = s.ring ? Math.random() * 6.283 : 0, px = s.ring ? s.x + Math.cos(a) * s.rx : s.x + rnd(-s.rx, s.rx), py = s.ring ? s.y + Math.sin(a) * s.ry : s.y;
      const sp = tier === 6 ? rnd(20, 70) : rnd(40, 140), ang = s.ring ? a + rnd(-.4, .4) : -Math.PI / 2 + rnd(-1.1, 1.1);
      const cols = SPK_COL[tier], col = cols ? cols[(Math.random() * cols.length) | 0] : `hsl(${(now / 6 + Math.random() * 120) % 360} 95% 65%)`;
      SPK.p.push({ x: px, y: py, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - (s.ring ? 0 : 30), l: 0, L: tier === 6 ? rnd(1.2, 2.2) : rnd(.4, .9), col, sz: tier >= 3 ? rnd(1.5, 3.2) : rnd(1, 2.2), k: tier === 4 ? 'dia' : tier === 6 && Math.random() < .35 ? 'star' : 'spark' });
    }
    if (tier === 6 && beat && Math.random() < .15) SPK.flash = 1;
  }
  const c = SPK.x; c.clearRect(0, 0, SPK.w, SPK.h);
  if (SPK.flash > .01 && s) { const g = c.createRadialGradient(s.x, s.y, 2, s.x, s.y, 120); g.addColorStop(0, `rgba(200,160,255,${.35 * SPK.flash})`); g.addColorStop(1, 'rgba(120,60,255,0)'); c.fillStyle = g; c.fillRect(s.x - 120, s.y - 120, 240, 240); SPK.flash *= Math.exp(-dt * 4); }
  c.globalCompositeOperation = 'lighter';
  for (const p of SPK.p) {
    p.l += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.k === 'star' ? -10 : 160) * dt; p.vx *= 1 - dt * .8;
    const a = Math.max(0, 1 - p.l / p.L); c.globalAlpha = a; c.fillStyle = p.col;
    if (p.k === 'dia') { c.save(); c.translate(p.x, p.y); c.rotate(p.l * 4); c.beginPath(); c.moveTo(0, -p.sz * 2); c.lineTo(p.sz, 0); c.lineTo(0, p.sz * 2); c.lineTo(-p.sz, 0); c.fill(); c.restore(); }
    else if (p.k === 'star') { const z = p.sz * (1 + Math.sin(p.l * 12) * .4); c.fillRect(p.x - z * 2, p.y - .5, z * 4, 1); c.fillRect(p.x - .5, p.y - z * 2, 1, z * 4); c.beginPath(); c.arc(p.x, p.y, z * .6, 0, 7); c.fill(); }
    else { c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * .03, p.y - p.vy * .03); c.lineWidth = p.sz; c.strokeStyle = p.col; c.stroke(); }
  }
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  SPK.p = SPK.p.filter(p => p.l < p.L);
  if (SPK.p.length > 400) SPK.p.splice(0, SPK.p.length - 400);
}

/* ---- переключение треков прямо на проигрывателе ---- */
function trackSkip(dir) {
  if (!curTrack()) return;
  const a = mediaEl();
  try {
    if (dir > 0) { if (typeof next === 'function') next(); }
    else { try { if (a) a.currentTime = 0; } catch (e) {} if (typeof prev === 'function') prev(); }
  } catch (e) { console.error(e); }
  setTimeout(() => trackBubble(dir), 200);
}
function trackNo() { const t = curTrack(), r = playerMediaRec(); const n = t && r && r.ids ? r.ids.indexOf(t.id) + 1 : 0; return { t, n, of: r && r.ids ? r.ids.length : 0 }; }
// всплывашка у проигрывателя: «⏭ 03 · Название»
function trackBubble(dir) {
  const { t, n } = trackNo(); if (!t || !elPlayer) return;
  let b = root.querySelector('.rm-trk'); if (!b) { b = document.createElement('div'); b.className = 'rm-trk'; root.appendChild(b); }
  const r = elPlayer.getBoundingClientRect(), rr = root.getBoundingClientRect();
  b.textContent = (dir > 0 ? '⏭ ' : dir < 0 ? '⏮ ' : '') + (n ? String(n).padStart(2, '0') + ' · ' : '') + (t.title || '');
  b.style.left = (r.left + r.width / 2 - rr.left) + 'px'; b.style.top = Math.max(60, r.top - rr.top - 10) + 'px';
  replay(b, 'on');
}
function cdBtn(el) {
  el.classList.add('press'); setTimeout(() => el.classList.remove('press'), 180); sfx('key');
  const k = el.dataset.cd;
  if (!(elPlayer.classList.contains('has') && curTrack())) { const r = playerMediaRec(); if (r && elPlayer.classList.contains('has')) playRec(r.k); else if (r) openInsert(r.k); else { openPan('lib'); toastR(trR('Выбери альбом и поставь его на проигрыватель')); } return; }
  if (k === 'play') toggle(); else trackSkip(k === 'next' ? 1 : -1);
}
// бегущая строка на дисплее бумбокса и CD-плеера: номер и название трека
const MQ = { key: '', els: null };
function mqStep() {
  if (!elPlayer) return;
  if (!MQ.els || (MQ.els[0] && !MQ.els[0].isConnected) || (!MQ.els.length && MQ.pl !== elPlayer.firstElementChild)) { MQ.els = [...elPlayer.querySelectorAll('.pl-mq')]; MQ.pl = elPlayer.firstElementChild; MQ.key = ''; }
  if (!MQ.els.length) return;
  const { t, n } = trackNo(), has = elPlayer.classList.contains('has') && t;
  const key = has ? t.id + '|' + n : '-';
  if (key === MQ.key) return; MQ.key = key;
  for (const m of MQ.els) {
    const b = m.firstElementChild; if (!b) continue;
    if (!b.dataset.def) b.dataset.def = b.textContent;
    const txt = has ? (n ? n + '. ' : '') + (t.title || '') + (t.artist ? ' — ' + t.artist : '') : b.dataset.def;
    b.textContent = txt; m.classList.toggle('run', !!has && txt.length > 14);
    b.style.setProperty('--mqd', Math.max(6, txt.length * .35).toFixed(1) + 's');
  }
}

// индикатор уровня бумбокса — по настоящему спектру: каждый столбик своя полоса (раньше была случайная анимация)
const VU = { els: null, pl: null, on: false };
function vuStep() {
  if (!elPlayer) return;
  if (VU.pl !== elPlayer.firstElementChild || (VU.els && VU.els[0] && !VU.els[0].isConnected)) { VU.pl = elPlayer.firstElementChild; VU.els = [...elPlayer.querySelectorAll('.bb-vu i')]; }
  const n = VU.els ? VU.els.length : 0; if (!n) return;
  const playing = isPlaying();
  if (!playing && !VU.on) return;
  VU.on = playing;
  for (let i = 0; i < n; i++) {
    const v = playing ? BANDS[Math.min(7, Math.floor(i * 8 / n))] : 0;
    VU.els[i].style.transform = `scaleY(${(.12 + v * .88).toFixed(2)})`;
  }
}

/* ================= WebGL-слой (бета, по флагу): three.js + room3d.js ================= */
// localStorage room3d: '1' — включено, '0' — выключено. Нет WebGL — тихо остаёмся на CSS.
const R3D = { state: 'off', tried: false };
// WebGL по умолчанию (Денис, 12.12): обычная графика — только если выбрана в «Стиль» → «Графика» или WebGL недоступен.
// Новый ключ room3dMode: старый room3d='0' остался у тех, кто сравнивал режимы, и не должен держать их на CSS.
function r3dWanted() { return localStorage.getItem('room3dMode') !== 'css'; }
function r3dGLok() { try { const c = document.createElement('canvas'), g = c.getContext('webgl2') || c.getContext('webgl'); if (!g) return false; try { const l = g.getExtension('WEBGL_lose_context'); l && l.loseContext(); } catch (e) {} return true; } catch (e) { return false; } } // проверка не держит контекст
function r3dCore() {
  return {
    root, view, consts: { SHELVES, SHELF_D, CAB, WIN, HERO, MAT, MEDIA_SIZE },
    state: () => state, visible: () => visible, lowfx,
    cam: () => ({ fitK, fitX, fitY, camX, par, W: VW, H: VH }),
    wallTex, woodTex: woodGrain, winCanvas: () => (state.window ? elWin : null), wxDrawn: () => WX.drawn,
    shakeOf, night: nightOn, heroFrame,
    light: () => { const fx = { day: 0, evening: .38, night: .66 }[state.light]; return { dark: Math.min(.92, (fx === undefined ? MO.dark : fx) + extraDark()), pulse: lowfx() ? (isPlaying() ? .4 : 0) : pulse, led: MO.led, lampOn: state.lamp !== false }; },
    shelfDrop: i => !!(elShelves[i] && elShelves[i].classList.contains('drop')),
    shelfLayout, rec, covUrl, fmtOf, hueOf, keyHash, elShelves: () => elShelves, elHero: () => elHero,
    coverSrc: id => id ? base() + '/cover/' + encodeURIComponent(id) : '',
    stickerSrc: e => e.startsWith('emb:') ? { url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(embSvg(e.slice(4)).replace('class="rm-emb"', 'xmlns="http://www.w3.org/2000/svg" width="240" height="180"')) }
      : e.startsWith('img:') || e.startsWith('stk:') ? { url: base() + e.slice(4) } : e.startsWith('alb:') ? { alb: e.slice(4) } : { text: e }
  };
}
function r3dLoad(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = base() + src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
async function r3dInit() {
  if (R3D.tried || !r3dWanted()) return;
  R3D.tried = true;
  if (!r3dGLok()) { R3D.state = 'nogl'; return; }
  try {
    if (!window.THREE) await r3dLoad('/three.min.js');
    if (!window.Room3D) await r3dLoad('/room3d.js');
    R3D.state = window.Room3D.mount(r3dCore()) ? 'on' : 'fail';
  } catch (e) { console.warn('room3d', e); R3D.state = 'fail'; }
  window.addEventListener('room3d-off', e => { if (!e.detail || e.detail.why !== 'user') R3D.state = 'fail'; });
}

// панель «Стиль» → «Графика»: переключатель CSS / WebGL, качество и счётчик кадров
function gfxPanel() {
  const on = R3D.state === 'on', q = localStorage.getItem('room3dQ') || 'auto';
  const b = (attr, v, t, cur) => `<button data-${attr}="${v}" class="${cur ? 'on' : ''}">${E(trR(t))}</button>`;
  return `<h4>${E(trR('Графика'))}</h4><div class="pk-list">${b('gfx', 'css', 'Обычная', !on)}${b('gfx', '3d', 'WebGL', on)}</div>
    ${on ? `<div class="pk-list">${b('q', 'auto', 'Авто', q === 'auto')}${b('q', 'high', 'Высокое', q === 'high')}${b('q', 'low', 'Низкое', q === 'low')}</div>` : ''}
    ${R3D.state === 'nogl' ? `<p class="pan-tip">${E(trR('WebGL недоступен на этом компьютере'))}</p>` : ''}
    <p class="pan-tip gfx-fps"></p>`;
}
function r3dSet(on) {
  localStorage.setItem('room3dMode', on ? 'gl' : 'css');
  if (on) { if (window.Room3D && Room3D.resume && Room3D.resume()) R3D.state = 'on'; else { R3D.tried = false; r3dInit(); } }
  else { if (window.Room3D && Room3D.ready) Room3D.off('user'); R3D.state = 'off'; }
}
// счётчик кадров для панели «Стиль» (раз в полсекунды, только когда панель открыта)
const FPS = { n: 0, t: 0, v: 0 };
function fpsStep(now) {
  FPS.n++;
  if (now - FPS.t < 500) return;
  FPS.v = Math.round(FPS.n * 1000 / (now - FPS.t)); FPS.n = 0; FPS.t = now;
  if (pan !== 'style') return;
  const e = root.querySelector('.gfx-fps'); if (e) e.textContent = trR('Кадров в секунду: {0}').replace('{0}', FPS.v) + (R3D.state === 'on' && window.Room3D ? ' · ' + ['низкое', 'среднее', 'высокое'].map(trR)[Room3D.level] : '');
}

/* ================= жанр в комнате, награда на глазах, фейерверки «Сверхновой», ночной режим ================= */
// металл — полки трясутся в такт, джаз — свет приглушается и плывёт дымок, электроника — неоновые лучи.
// Всё плавно входит и выходит (≈1,5 с), на «Слабом компьютере» слабее и реже.
const GK = {
  metal: /metal|grind|thrash|djent|deathcore|hardcore|grunge/,
  jazz: /jazz|blues|swing|soul|bossa|bebop/,
  electro: /electro|techno|trance|house|dnb|drum.?n.?bass|dubstep|synthwave|edm|dance|phonk|idm|breakbeat|garage|hardstyle/
};
const GW = { metal: 0, jazz: 0, electro: 0, force: '', gx: null, gxT: 0, gxOn: false, flash: 0 };
function genreKind() {
  if (GW.force) return GW.force;
  const t = curTrack(); if (!t || !isPlaying()) return '';
  for (const g of (t.genres || [])) { const s = String(g).toLowerCase(); for (const k in GK) if (GK[k].test(s)) return k; }
  return '';
}
const nightOn = () => !!state.night;
// добавка к темноте комнаты: джаз приглушает, ночной режим тоже
function extraDark() { return GW.jazz * .3 + (nightOn() ? .22 : 0); }

/* ---- полки трясутся (металл) ---- */
const SHK = { s: [], on: false };
function shakeStep(dt) {
  if (!elShelves || !elShelves.length) return;
  while (SHK.s.length < elShelves.length) SHK.s.push({ x: 0, v: 0, y: 0, vy: 0, a: '' });
  const w = GW.metal * (nightOn() ? .45 : 1) * (lowfx() ? .5 : 1);
  if (w < .02 && !SHK.on) return;
  let any = false;
  elShelves.forEach((el, i) => {
    const s = SHK.s[i], sh = SHELVES[i]; if (!sh) return;
    if (beat && w > .02) { s.v += (Math.random() < .5 ? -1 : 1) * (70 + bass * 140) * w; s.vy -= (90 + bass * 170) * w * (i ? .8 : 1); }
    // пружина считается мелкими шагами: на медленном кадре (dt до 0,1 с) крупный шаг её раскачивал до бесконечности
    const n = Math.ceil(dt / .008), h = dt / n;
    for (let j = 0; j < n; j++) {
      s.v += (-900 * s.x - 16 * s.v) * h; s.x += s.v * h;
      s.vy += 1400 * h; s.y += s.vy * h; if (s.y > 0) { s.y = 0; s.vy = -s.vy * .25; if (Math.abs(s.vy) < 20) s.vy = 0; }
    }
    s.x = clamp(s.x, -9, 9); s.y = Math.max(-14, s.y);
    const dx = Math.round(s.x * 10) / 10, dy = Math.round(s.y * 10) / 10, rot = Math.round(s.x * 12) / 100;
    if (dx || dy) any = true;
    const tr = dx || dy ? `translate3d(${(sh.x + dx).toFixed(1)}px,${(sh.y + dy).toFixed(1)}px,0) rotate(${rot}deg)` : `translate3d(${sh.x}px,${sh.y}px,0)`;
    if (tr !== s.a) { s.a = tr; el.style.transform = tr; }
    s.dx = dx; s.dy = dy; s.rot = rot;
    // предметы и фигурки на полке (модуль предметов) подпрыгивают сами по этому событию
    if (dx || dy || beat) emit('room-shake', { i, dx, dy, rot, kick: !!(beat && w > .02), w });
  });
  SHK.on = any || w >= .02;
}
const shakeOf = i => { const s = SHK.s[i]; return s ? { dx: s.dx || 0, dy: s.dy || 0, rot: s.rot || 0 } : null; };

/* ---- дымок (джаз) и неоновые лучи (электроника): свой canvas 500×325 в слое света ---- */
const SMOKE = [];
function gxCanvas() {
  if (GW.gx && GW.gx.isConnected) return GW.gx;
  if (!fx) return null;
  const c = document.createElement('canvas'); c.className = 'fx-c gx-c'; c.width = 500; c.height = 325; fx.appendChild(c);
  return (GW.gx = c);
}
function gxDraw(dt, now) {
  const jz = GW.jazz, el = GW.electro * (nightOn() ? .55 : 1);
  const c = gxCanvas(); if (!c) return;
  if (jz < .01 && el < .01) { if (GW.gxOn) { c.getContext('2d').clearRect(0, 0, 500, 325); c.style.visibility = 'hidden'; GW.gxOn = false; } return; }
  if (beat) GW.flash = 1; GW.flash = Math.max(0, GW.flash - dt * 3.5);
  if (now - GW.gxT < (lowfx() ? 66 : 33)) return; GW.gxT = now;
  if (!GW.gxOn) { c.style.visibility = 'visible'; GW.gxOn = true; }
  const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 500, 325);
  g.setTransform(.25, 0, 0, .25, 50, 50);
  const t = now / 1000;
  if (jz > .01) {
    const N = lowfx() ? 5 : 10;
    while (SMOKE.length < N) SMOKE.push({ x: rnd(500, 1500), y: rnd(300, 900), r: rnd(160, 320), s: rnd(.6, 1.4), p: Math.random() * 6.28, life: Math.random() });
    for (const m of SMOKE) {
      m.life += .016 * m.s * .25; m.y -= 14 * m.s * .033; m.x += Math.sin(t * .3 + m.p) * .6;
      if (m.life > 1) { m.x = rnd(450, 1500); m.y = rnd(650, 950); m.life = 0; m.r = rnd(160, 320); }
      const a = Math.sin(m.life * Math.PI) * .3 * jz, r = m.r * (1 + m.life * .6);
      const gr = g.createRadialGradient(m.x, m.y, 0, m.x, m.y, r);
      gr.addColorStop(0, `rgba(215,205,190,${a})`); gr.addColorStop(.6, `rgba(190,182,170,${a * .45})`); gr.addColorStop(1, 'rgba(180,170,160,0)');
      g.fillStyle = gr; g.fillRect(m.x - r, m.y - r, r * 2, r * 2);
    }
  }
  if (el > .01) {
    g.globalCompositeOperation = 'lighter';
    const cols = ['255,40,200', '40,230,255', '140,255,90', '170,90,255'];
    const B = [[260, -150, 0], [720, -170, 1.7], [1180, -170, 3.1], [1560, -150, 4.4]];
    const hi = LMH.high || 0;
    B.forEach(([x, y, ph], i) => {
      const ang = Math.PI / 2 + Math.sin(t * (.55 + i * .13) + ph) * .75, len = 1500, wd = .09 + hi * .05;
      const a = el * (.07 + GW.flash * (lowfx() ? .2 : .38)) * (i % 2 ? 1 : .85);
      const x1 = x + Math.cos(ang - wd) * len, y1 = y + Math.sin(ang - wd) * len, x2 = x + Math.cos(ang + wd) * len, y2 = y + Math.sin(ang + wd) * len;
      const gr = g.createLinearGradient(x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      gr.addColorStop(0, `rgba(${cols[i]},${a})`); gr.addColorStop(1, `rgba(${cols[i]},0)`);
      g.fillStyle = gr; g.beginPath(); g.moveTo(x, y); g.lineTo(x1, y1); g.lineTo(x2, y2); g.closePath(); g.fill();
    });
    g.globalCompositeOperation = 'source-over';
  }
}

function genreStep(dt, now) {
  const k = genreKind(), a = 1 - Math.exp(-dt * 1.6);
  for (const g of ['metal', 'jazz', 'electro']) { GW[g] = lerp(GW[g], k === g ? 1 : 0, a); if (GW[g] < .005) GW[g] = 0; }
  shakeStep(dt);
  gxDraw(dt, now);
  fwStep(dt, now);
}

/* ---- награда растёт прямо во время прослушивания: носитель переливается из старого уровня в новый ---- */
const tierTitle = n => trR((window.TIER_TITLES || ['Золото', 'Платина', 'Мультиплатина', 'Алмаз', 'Радуга', 'Сверхновая'])[n - 1] || '');
function spkBurst(n, cnt, tier) {
  if (!SPK.c || !SPK.w) return;
  const s = spkSrc(); if (!s) return;
  const cols = SPK_COL[tier];
  for (let i = 0; i < cnt; i++) {
    const a = Math.random() * 6.283, sp = rnd(80, 260);
    const col = cols ? cols[(Math.random() * cols.length) | 0] : `hsl(${(Math.random() * 360) | 0} 95% 65%)`;
    SPK.p.push({ x: s.x, y: s.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, l: 0, L: rnd(.7, 1.5), col, sz: rnd(1.5, 3.4), k: i % 3 ? '' : 'star' });
  }
}
function tierUp(d) {
  if (!visible || !d || !elPlayer) return;
  const t = curTrack(); if (!t || t.id !== d.id) return;
  const to = Math.min(6, d.tier | 0); if (!to) return;
  const med = elPlayer.querySelector('.on-pl'); if (!med) return;
  const m = /\bt(\d)\b/.exec(med.className), from = m ? +m[1] : 0;
  if (to <= from) return;
  if (!lowfx()) {
    const ghost = med.cloneNode(true); ghost.classList.add('tu-old'); ghost.classList.remove('on-pl'); med.appendChild(ghost);
    setTimeout(() => ghost.remove(), 2800);
  }
  med.classList.remove('t1', 't2', 't3', 't4', 't5', 't6'); med.classList.add('tier', 't' + to);
  const sh = document.createElement('i'); sh.className = 'tu-shine'; med.appendChild(sh); setTimeout(() => sh.remove(), 3000);
  SPK.flash = 1;
  setTimeout(() => spkBurst(0, lowfx() ? 24 : 90, to), lowfx() ? 0 : 1300);
  let b = root.querySelector('.rm-trk'); if (!b) { b = document.createElement('div'); b.className = 'rm-trk'; root.appendChild(b); }
  const r = elPlayer.getBoundingClientRect(), rr = root.getBoundingClientRect();
  b.textContent = '✦ ' + tierTitle(to);
  b.style.left = (r.left + r.width / 2 - rr.left) + 'px'; b.style.top = Math.max(60, r.top - rr.top - 10) + 'px';
  replay(b, 'on');
}
window.addEventListener('mymusic-tier', e => { try { tierUp(e.detail); } catch (er) {} });

/* ---- «Сверхновая»: каждое 10-е прослушивание после 75 (85, 95, 100, 105…) — искры во все стороны и тихий салют ---- */
const FW = { id: null, on: false, r: [], next: 0, ring: 0 };
const fwPlay = n => n > 75 && ((n - 75) % 10 === 0 || n % 100 === 0);
function fwStep(dt, now) {
  const t = curTrack(), id = t && isPlaying() ? t.id : null;
  if (id !== FW.id) { FW.id = id; FW.on = !!(t && id && (fwPlay((t.plays || 0) + 1) || FW.force)); FW.next = now + 1500; }
  if (!FW.on && !FW.r.length) return;
  if (!SPK.c || !SPK.w) return;
  const low = lowfx(), W = SPK.w, H = SPK.h;
  if (FW.on && id) {
    if (now > FW.next && FW.r.length < (low ? 1 : 3)) {
      FW.next = now + rnd(low ? 2500 : 900, low ? 4000 : 2200);
      FW.r.push({ x: rnd(W * .1, W * .9), y: H + 10, vy: -rnd(H * .75, H * 1.05), vx: rnd(-30, 30), hue: (Math.random() * 360) | 0 });
    }
    // искры с носителя во все стороны на сильную долю
    if (beat && now - FW.ring > 450) { FW.ring = now; spkBurst(0, low ? 10 : 34, 0); }
  }
  for (let i = FW.r.length; i--;) {
    const r = FW.r[i]; r.x += r.vx * dt; r.y += r.vy * dt; r.vy += H * .55 * dt;
    SPK.p.push({ x: r.x, y: r.y, vx: rnd(-10, 10), vy: rnd(10, 40), l: 0, L: .35, col: `hsl(${r.hue} 90% 75%)`, sz: 1.4 });
    if (r.vy > -40) {
      FW.r.splice(i, 1);
      const n = low ? 30 : 80, h2 = (r.hue + 40) % 360;
      for (let j = 0; j < n; j++) {
        const a = j / n * 6.283 + Math.random() * .1, sp = rnd(70, 190);
        SPK.p.push({ x: r.x, y: r.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, l: 0, L: rnd(1, 1.8), col: `hsl(${j % 2 ? r.hue : h2} 95% 66%)`, sz: rnd(1.4, 2.6), k: j % 5 ? '' : 'star' });
      }
    }
  }
}

/* ---- ночной режим: свет приглушён, всё тише, бас мягче (полка басов −6 дБ на выходе, пока открыт уголок) ---- */
const NIGHT = { f: null, src: null };
function nightAudio() {
  const out = window.mmOut; if (!out || !out.context) return;
  const want = visible && nightOn() ? -6 : 0;
  if (!NIGHT.f && !want) return;
  try {
    if (!NIGHT.f || NIGHT.src !== out) {
      const ctx = out.context, f = ctx.createBiquadFilter(); f.type = 'lowshelf'; f.frequency.value = 140; f.gain.value = 0;
      out.disconnect(ctx.destination); out.connect(f); f.connect(ctx.destination);
      NIGHT.f = f; NIGHT.src = out;
    }
    NIGHT.f.gain.setTargetAtTime(want, NIGHT.f.context.currentTime, .4);
  } catch (e) {}
}
window.addEventListener('room-hide', () => setTimeout(nightAudio, 0));

/* ================= показ и связь с основным интерфейсом ================= */
async function show(on) {
  if (on === visible) return;
  visible = on;
  document.body.classList.toggle('rm-on', on);
  if (!on) {
    if (INS) closeInsert();
    if (root) root.hidden = true;
    emit('room-hide', {}); closeMenu();
    cancelAnimationFrame(raf); raf = 0;
    flush();
    return;
  }
  if (!built) { build(); wxSetup(); texInit(); loadMods(); }
  r3dInit();
  root.hidden = false; fit(); barShow(true, BAR_IDLE); setTimeout(rescueStickers, 1800);
  if (!loaded) {
    stage.style.visibility = 'hidden';
    await loadState();
    stage.style.visibility = '';
    CAT.spot = 'home'; CAT.until = performance.now() + 4000;
    if (extCat() && RoomCat.reset) RoomCat.reset();
    if (!state.shelves.flat().length && !state.hero) setTimeout(() => { if (visible && !pan) openPan('lib'); }, 600);
  }
  renderAll(); renderBar();
  if (pan) refreshPan();
  hookAudio(); conHook(); nightAudio();
  lastT = 0;
  if (!raf) raf = requestAnimationFrame(frame);
}
// дополнительные модули (предметы, стол, кот): грузятся по желанию, нет файла — тихо пропускаем
const MODS = ['items', 'desk', 'cat', 'street', 'paint'];
function loadMods() {
  for (const m of MODS) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = base() + '/room-' + m + '.css'; l.onerror = () => l.remove();
    document.head.appendChild(l);
    const s = document.createElement('script'); s.src = base() + '/room-' + m + '.js';
    s.onload = () => { if (visible) { renderAll(); renderBar(); } };
    s.onerror = () => s.remove();
    document.head.appendChild(s);
  }
}
// render() основного интерфейса зовёт Room.sync(view): true — экран комнаты, остальное рисовать не нужно.
window.Room = {
  sync(v) { const on = v === 'room'; show(on); return on; },
  flush, save, renderBar, toWorld, sfx,
  refresh() { if (visible) renderAll(); },
  ctx: () => roomCtx(),
  rec: k => rec(k), placeAlbum: k => placeAlbum(k), dropAlbum: (id, k) => extDrop(id, k, 'shelf'),
  state: () => state,
  audio: () => ({ bass, level, beat, playing: isPlaying(), an, bands: BANDS, low: LMH.low, mid: LMH.mid, high: LMH.high, hiHit: LMH.hiHit }),
  get visible() { return visible; },
  spin: () => ({ ang: SPIN.a * Math.PI / 180, v: SPIN.v, scratching: SCR.on }),
  _scr: SCR, r3d: () => R3D.state,
  _genre: k => { GW.force = k || ''; return { metal: GW.metal, jazz: GW.jazz, electro: GW.electro, shake: SHK.s.map(s => s.a) }; },
  _fw: on => { FW.force = !!on; FW.id = -1; return { on: FW.on, r: FW.r.length, p: SPK.p.length }; },
  _tierUp: (id, tier) => tierUp({ id, tier }),
  _car: t => { CARS.list = []; return spawnCar(t) && (CARS.list[0].x = CARS.list[0].dir > 0 ? 60 : 300, CARS.list[0].vmax = CARS.list[0].v = 5, true); },
  _ev: (k, big) => { if (k) { EV.scene = k; EV.big = !!big; EV.list = []; CON.ev = k === 'concert'; spawnEv(k); } return { scene: EV.scene, big: EV.big, n: EV.list.length }; }
};
window.addEventListener('beforeunload', () => { if (dirty) { try { navigator.sendBeacon && navigator.sendBeacon(base() + '/api/room', new Blob([JSON.stringify(state)], { type: 'application/json' })); } catch (e) {} } });
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
window.addEventListener('mymusic-lowfx', () => { if (visible) renderAll(); });
window.addEventListener('mymusic-tier', () => { if (visible) { renderShelves(); renderHero(); } });
})();
