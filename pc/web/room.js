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
const TIERS0 = [5, 15, 30, 50, 75, 100];
const tiersArr = () => (Array.isArray(window.TIERS) && window.TIERS.length ? window.TIERS : TIERS0);
const tierOf = p => (typeof window.tierOf === 'function' ? +window.tierOf(p) || 0 : tiersArr().filter(n => p >= n).length);
// уровень одного трека = уровень его альбома (трек с наибольшим числом прослушиваний)
const trackTier = t => (typeof window.trackTier === 'function' ? +window.trackTier(t) || 0 : tierOf(t.plays || 0));
const albumTier = ts => (typeof window.albumTier === 'function' ? +window.albumTier(ts) || 0 : ts.reduce((m, t) => Math.max(m, tierOf(t.plays || 0)), 0));
const TIER_NAME = ['', 'Золото', 'Платина', 'Мультиплатина', 'Алмаз', 'Радуга', 'Сверхновая'];

/* ================= музыка из библиотеки ================= */
let albCache = null, albLen = -1;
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
  albCache = [...m.values()];
  for (const a of albCache) {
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
  const a = albums().find(x => x.k === k);
  if (!a) return null;
  return { k, name: a.name, sub: a.artist, cov: a.cov, ids: a.items.map(t => t.id), plays: a.items.reduce((s, t) => s + (t.plays || 0), 0), tier: albumTier(a.items) };
}
const recOfTrack = t => t.album ? 'a:' + t.album : 't:' + t.id;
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
  return E(e);
}

/* ================= носители: пластинка, кассета, компакт-диск ================= */
const covUrl = id => id ? `url('${base()}/cover/${encodeURIComponent(id)}')` : 'none';
const hueOf = s => (typeof hue === 'function' ? hue(s || '?') : [...String(s || '?')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7));
// пластинка: бороздки, блик и «яблоко» с обложкой альбома
function vinylHtml(r, cls) {
  const lab = r && r.cov ? `background-image:${covUrl(r.cov)}` : `background:hsl(${hueOf(r && r.name)} 60% 45%)`;
  return `<div class="vy ${cls || ''}"><div class="vy-gr"></div><div class="vy-lab" style="${lab}"></div><div class="vy-hole"></div><div class="vy-sh"></div></div>`;
}
// компакт-диск: радужная поверхность и печать обложкой
function cdHtml(r, cls) {
  const lab = r && r.cov ? `background-image:${covUrl(r.cov)}` : `background:hsl(${hueOf(r && r.name)} 55% 50%)`;
  return `<div class="cdk ${cls || ''}"><div class="cd-print" style="${lab}"></div><div class="cd-rb"></div><div class="cd-hub"></div></div>`;
}
// кассета: корпус, наклейка с обложкой и окошко с катушками
function cassHtml(r, cls, col) {
  const lab = r && r.cov ? `background-image:${covUrl(r.cov)}` : `background:hsl(${hueOf(r && r.name)} 55% 50%)`;
  const name = r ? E(r.name) : '';
  return `<div class="kc ${cls || ''}" style="--cs:${col || '#2a2730'}"><div class="kc-lab"><i style="${lab}"></i><b>${name}</b></div>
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
        <div class="bb-vu small"><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="bb-dial small"><i></i></div>`;
      const top = '<div class="bb-slot-top small"></div>';
      const keys3 = deck3(w, d, bbKeys(150, 30, 34, c));
      return { w, h, d, html: box(w, h, d, { all: `background:${c};border-radius:6px`, front: `background:linear-gradient(${lt}, ${c} 30%, ${dk});border-radius:22px`, html: { front, top } }, 'bb bb-compact', '', keys3)
        + `<div class="bb-strap" style="--c:${dk}"></div>`, slot: { x: 330, y: -150, z: d, r: 80 }, front: true };
    }
    const w = 720, h = 330, d = 160;
    const front = `<div class="bb-top-strip"><div class="bb-dial"><i></i><span>FM 88 92 96 100 104 108</span></div><div class="bb-vu"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div>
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
    const top = `<div class="pl-pos" style="left:60px;top:22px">${puck(142, 4, '#1b1a1f', '#333', 'tray', 28, `<div class="media-slot"></div><div class="spindle cd"></div>`)}</div>
      <div class="dome" style="left:56px;top:18px">${puck(146, 30, 'rgba(220,235,255,.16)', 'rgba(210,225,255,.3)', 'domepk', 28)}</div>`;
    const front = `<div class="cd-disp"><b class="cd-t">--:--</b><i>CD</i></div><div class="cd-btns"><i>⏮</i><i>⏯</i><i>⏭</i></div><div class="cd-spk l"></div><div class="cd-spk r"></div>`;
    return { w, h, d, html: box(w, h, d, { all: `background:${c}`, top: `background:linear-gradient(135deg, ${lt}, ${c})`, front: `background:linear-gradient(${lt}, ${dk})`, html: { top, front } }, 'cdp cd-top'), slot: { x: 60 + 142, y: -h - 4, z: 22 + 142, r: 142 } };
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
  return ['⏺', '⏪', '▶', '⏩', '⏹', '⏏'].map((k, i) => `<div class="bk" data-key="${i}" style="left:${x0 + i * (kw + 6)}px;top:${y0}px;width:${kw}px;height:58px">${box(kw, 58, 14, { all: 'background:linear-gradient(#9a9ca3,#6d7078)', front: `background:linear-gradient(#f0f0f3,#b5b7be)${i === 0 ? ';color:#c33' : ''}`, html: { front: `<b>${k}</b>` } }, '', '')}</div>`).join('');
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
      ${box(7, len + 46, 7, { all: metal, top: `background:linear-gradient(${col},#fff,${col})` }, 'ta-tube' + (straight ? ' st' : ''), `left:-3.5px;top:-46px;transform:translateZ(-3.5px)`)}
      ${box(26, 30, 26, { all: 'background:radial-gradient(circle at 35% 35%,#e8e8ec,#6d7078)', front: 'background:repeating-linear-gradient(90deg,#9a9da5 0 2px,#c9ccd3 2px 4px)' }, 'ta-cw', 'left:-13px;top:-82px;transform:translateZ(-13px)')}
      <div class="ta-head" style="left:-11px;top:${len - 34}px">
        ${box(22, 40, 5, { all: 'background:#1d1d21', top: 'background:linear-gradient(#2b2b30,#111)' }, '', 'transform:translateZ(-1px)')}
        ${box(12, 16, 9, { all: 'background:#c8a030', front: 'background:#e8c050' }, 'ta-cart', 'left:5px;top:18px;transform:translateZ(-9px)')}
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
  if (!s.albumSt || typeof s.albumSt !== 'object') s.albumSt = {};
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
function removeEverywhere(k) { state.shelves = state.shelves.map(a => a.filter(x => x !== k)); if (state.hero === k) state.hero = null; }

/* ================= сцена ================= */
// Мир 1600×900. Стена — плоскость z=0, поэтому её точки на экране совпадают с координатами (удобно таскать наклейки).
const CAB = { x: 370, y: 640, w: 860, h: 330, d: 440 };
const SHELVES = [{ x: 600, y: 185, w: 780 }, { x: 600, y: 382, w: 780 }];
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
  const sts = r ? (state.albumSt[r.k] || []).slice(0, 12).map(s => `<span class="mini" style="left:${s.x * 100}%;top:${s.y * 100}%">${stickerFace(s.e, true)}</span>`).join('') : '';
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
  root.innerHTML = `<div class="rm-view"><div class="rm-stage"><div class="rm-world"></div><div class="rm-fx">
      <div class="fx-win"></div><div class="fx-lamp"></div><div class="fx-led"></div><div class="fx-dark"></div><div class="fx-beat"></div><div class="fx-flash"></div></div></div></div>
    <div class="rm-bar"></div><div class="rm-pan" hidden></div><div class="rm-drag" hidden></div><div class="rm-tip" hidden></div>`;
  view = root.querySelector('.rm-view'); stage = root.querySelector('.rm-stage'); world = root.querySelector('.rm-world'); fx = root.querySelector('.rm-fx');
  built = true;
  bindScene();
  renderBar();
  window.addEventListener('resize', () => { if (visible) fit(); });
}
function fit() {
  if (!view) return;
  const W = view.clientWidth || 1, H = view.clientHeight || 1;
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
  h += `<div class="g3 rm-clock" style="transform:translate3d(1560px,96px,0)">${puck(46, 12, '#f6f1e6', 'linear-gradient(90deg,#3a2a22,#6a4a3a,#3a2a22)', 'clk', 24, '<div class="clk-face"><i class="h"></i><i class="m"></i><i class="s"></i><b></b></div>')}</div>`;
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
    ...SHELVES.map((s, i) => ({ id: 'shelf' + i, x: s.x, y: s.y, z0: 0, z1: SHELF_D, w: s.w, used: shelfLayout(i).end })),
    { id: 'sill', x: WIN.x - 30, y: WIN.y + WIN.h + 18, z0: 0, z1: 110, w: WIN.w + 60, used: 0 },
    { id: 'cab', x: CAB.x, y: CAB.y, z0: 0, z1: CAB.d, w: CAB.w, used: 0 }
  ];
  emit('room-render', roomCtx());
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
function fairyHtml(w) {
  let p = '', bulbs = '';
  const n = 16, sag = 26;
  for (let i = 0; i <= n; i++) {
    const x = i / n * w, y = Math.sin(i / n * Math.PI * 4) ** 2 * sag;
    p += (i ? ' L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    if (i % 1 === 0) bulbs += `<circle class="bl b${i % 4}" cx="${x.toFixed(1)}" cy="${(y + 5).toFixed(1)}" r="5" style="animation-delay:${(-i * .37).toFixed(2)}s"/>`;
  }
  return `<svg width="${w}" height="${sag + 14}" viewBox="0 0 ${w} ${sag + 14}" style="overflow:visible"><path d="${p}" fill="none" stroke="#2a2520" stroke-width="2"/>${bulbs}</svg>`;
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
function shelfLayout(si) {
  const keys = state.shelves[si], pat = ARR_PAT[state.arr] || ARR_PAT.mix, out = [];
  let x = 18, run = 0;
  for (let i = 0; i < keys.length; i++) {
    const [W, H, T] = MEDIA_SIZE[fmtOf(keys[i])], j = keyHash(keys[i]);
    const pose = pat[(i + si * 3) % pat.length];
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
  const rot = it.pose === 'lean' ? `rotateX(${it.r.toFixed(1)}deg)` : it.pose === 'tilt' ? `rotateZ(${it.r.toFixed(1)}deg)` : it.pose === 'over' ? `rotateY(${it.r.toFixed(1)}deg)` : 'rotateX(2deg)';
  return `<div class="${cls}" ${data} style="transform:translate3d(${it.x}px,${it.y}px,${it.z}px) ${rot}">${mediaBox(r, kind, W, H, T, j)}</div>`;
}
function renderShelves() {
  elShelves.forEach((el, si) => {
    const L = shelfLayout(si);
    el.querySelector('.items').innerHTML = L.map((it, i) => itemHtml(it, si, i)).join('') +
      (L.length ? '' : `<div class="sh-empty">${E(trR('Перетащи сюда альбомы из «Мои альбомы»'))}</div>`);
  });
}
function renderHero() {
  const r = state.hero ? rec(state.hero) : null, S = HERO.s;
  if (!r) { elHero.innerHTML = `<div class="hero-empty" data-hero="1"><b>★</b><span>${E(trR('Супер-альбом'))}</span><i>${E(trR('перетащи сюда любимый'))}</i></div>`; return; }
  elHero.innerHTML = `<div class="hero-glow"></div>${box(S, S, 22, { all: 'background:linear-gradient(135deg,#f7d774,#b8862b 55%,#f3d27a)', html: { front: `<div class="hero-pp">${face3(r, S - 40, S - 40)}</div>` } }, 'hero-fr lv' + (r.tier || 0), 'position:absolute;left:0;top:0')}
    <div class="hero-plate" data-hero="1" style="transform:translate3d(30px,${S + 12}px,8px)"><b>${E(r.name)}</b><span>${E(r.sub || '')}</span></div>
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
function sfx(k) { if (!actx()) return; try { SFX[k](); } catch (e) {} }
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
  } else if (playing) { // без анализатора (телефон): ровный пульс ~116 BPM
    const ph = (now / 1000 * 116 / 60) % 1; bass = Math.pow(1 - ph, 4) * .8; level = .5;
  } else { bass *= .9; level *= .9; }
  bassAvg = bassAvg * .985 + bass * .015;
  if (playing && bass > .3 && bass > bassAvg * 1.22 + .03 && now - lastBeat > 230) { beat = true; lastBeat = now; beatN++; }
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
function moodStep(dt) {
  const k = targetMood();
  if (k !== moodKey) { moodKey = k; }
  const T = MOODS[k], a = lowfx() ? 1 : 1 - Math.exp(-dt * .9);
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
  WX.drawn = t;
  const dark = MO.dark;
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
  carsStep(dt); carsDraw(c, dark);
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
  evStep(dt); evDraw(c);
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
function setVar(k, v) { if (LV[k] !== v) { LV[k] = v; root.style.setProperty(k, v); } }
function lightStep(dt) {
  const fixed = { day: 0, evening: .38, night: .66 }[state.light];
  const dark = fixed === undefined ? MO.dark : fixed;
  const playing = isPlaying(), low = lowfx();
  if (beat) pulse = 1;
  pulse = Math.max(playing ? bass * .7 : 0, pulse - dt * 3.2);
  const p = low ? (playing ? .4 : 0) : pulse;
  setVar('--dark', (Math.round(dark * 50) / 50).toFixed(2));
  setVar('--led', rgb(MO.led.map(v => Math.round(v / 6) * 6)));
  setVar('--sky', rgb(MO.sky2.map(v => Math.round(v / 6) * 6)));
  setVar('--ledon', playing ? '1' : '.35');
  if (!FXE.ok || !FXE.beat.isConnected) {
    const q = c => root.querySelector(c);
    Object.assign(FXE, { ok: 1, dark: q('.fx-dark'), beat: q('.fx-beat'), led: q('.fx-led'), lamp: q('.fx-lamp'), flash: q('.fx-flash') });
  }
  if (!FXE.shl || !FXE.shl[0] || !FXE.shl[0].isConnected) FXE.shl = [...world.querySelectorAll('.rm-shelf .led')];
  if (!FXE.sp || (FXE.sp[0] && !FXE.sp[0].isConnected)) FXE.sp = elPlayer ? [...elPlayer.querySelectorAll('.bb-sp b, .bb-sp.one i')] : [];
  const ledon = playing ? 1 : .35, lampOn = state.lamp !== false;
  op(FXE.dark, dark);
  op(FXE.beat, p * .35);
  op(FXE.led, ledon * (.12 + p * .3) + CON.a * .3);
  op(FXE.lamp, lampOn ? dark * 1.3 + p * .08 : 0);
  op(FXE.flash, WX.flash * (state.window ? 1 : .5) * .55);
  for (const e of FXE.shl) op(e, ledon * (.5 + p * .5));
  const sc = 'scale(' + (1 + p * .12).toFixed(3) + ')';
  if (playing || FXE.spOn) { for (const e of FXE.sp) e.style.transform = playing ? sc : ''; FXE.spOn = playing; }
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
  playerStep(dt); scrFrame(dt);
  if (extCat()) { try { RoomCat.step(dt, now); } catch (e) {} } else catStep(dt, now);
  if (insOpen) insFrame(dt, now);
  clockStep();
  FR.dt = dt; FR.now = now; FR.bass = bass; FR.level = level; FR.beat = beat; FR.playing = isPlaying(); FR.kind = state.kind; FR.cat = CAT;
  emit('room-frame', FR);
  raf = requestAnimationFrame(frame);
}
let clockM = -1;
function clockStep() {
  const d = new Date(), s = d.getSeconds(), m = d.getMinutes(), h = d.getHours() % 12;
  const f = world && world.querySelector('.clk-face'); if (!f) return;
  f.children[2].style.transform = `rotate(${s * 6}deg)`;
  if (m === clockM && f.dataset.ok) return;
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
  const want = CON.on && isPlaying() && state.window;
  CON.a = clamp(CON.a + (want ? dt * .8 : -dt * 1.2), 0, 1);
  CON.t += dt;
}
// человечек-силуэт: x, y — ступни, s — масштаб, pose — {head, armL, armR, legs, guitar, jump}
function fig(c, x, y, s, col, p) {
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
  el.querySelectorAll(m[which]).forEach(b => { b.classList.remove('press'); void b.offsetWidth; b.classList.add('press'); setTimeout(() => b.classList.remove('press'), 260); });
  if (sound) sfx('key');
}

/* ================= события на улице под музыку ================= */
// Каждые несколько секунд по улице кто-то проходит или что-то случается — смотря что играет.
const EV = { list: [], next: 3 };
function evKind() {
  const t = curTrack(), g = (t && t.genres) || [];
  const has = a => g.some(x => a.includes(x));
  if (!isPlaying()) return 'idle';
  if (bassAvg > .55 && Math.random() < .5) return 'bass';
  if (has(['classical', 'soundtrack', 'instrumental'])) return Math.random() < .5 ? 'duel' : 'tea';
  if (has(['jazz', 'blues', 'chanson'])) return 'sax';
  if (has(['hiphop', 'trap', 'phonk', 'rnb'])) return Math.random() < .5 ? 'break' : 'bass';
  if (has(['electronic', 'dnb', 'dubstep', 'techno', 'trance', 'house', 'synthwave', 'dance', 'kpop'])) return 'drone';
  if (has(['metal', 'metalcore', 'numetal', 'rock', 'rusrock', 'alternative', 'punk', 'emo', 'grunge', 'postpunk', 'psyrock', 'indie'])) return Math.random() < .5 ? 'skate' : 'bang';
  if (has(['folk', 'country', 'ambient', 'lofi'])) return 'tea';
  return Math.random() < .5 ? 'dance' : 'balloon';
}
function evStep(dt) {
  EV.next -= dt;
  if (EV.next < 0 && EV.list.length < 2) {
    const k = evKind();
    EV.next = rnd(7, 14);
    if (k === 'bass') { spawnCar('low'); return; }
    const dir = Math.random() < .5 ? 1 : -1, W = WIN.w;
    const still = { duel: 1, tea: 1, sax: 1, break: 1, dance: 1, bang: 1 }[k];
    EV.list.push({ k, t: 0, dur: still ? rnd(9, 13) : 99, x: still ? rnd(WIN.w * .55, WIN.w * .85) : (dir > 0 ? -60 : W + 60), dir, v: { skate: 110, bass: 70, drone: 60, idle: 40, balloon: 30 }[k] || 0, seed: Math.random() * 6 });
  }
  for (const e of EV.list) { e.t += dt; if (e.v) e.x += e.v * e.dir * dt; }
  EV.list = EV.list.filter(e => e.t < e.dur && e.x > -120 && e.x < WIN.w + 120);
}
function evDraw(c) {
  const dark = MO.dark, col = dark > .4 ? '#0b0a10' : '#2a2630';
  for (const e of EV.list) {
    const t = e.t, Y = 372, fade = Math.min(1, t, (e.dur - t)) , b = bass;
    c.save(); c.globalAlpha = clamp(fade, 0, 1);
    if (e.k === 'idle') { // прохожий с собакой
      fig(c, e.x, Y, .55, col, { legs: Math.sin(t * 8) * 6, armL: Math.sin(t * 8) * .5, armR: -Math.sin(t * 8) * .5 });
      c.fillStyle = col; c.fillRect(e.x + 18 * e.dir, Y - 12, 20, 8); c.beginPath(); c.arc(e.x + (40 * e.dir), Y - 14, 5, 0, 7); c.fill();
    } else if (e.k === 'skate') {
      c.fillStyle = '#c0392b'; c.fillRect(e.x - 18, Y - 6, 36, 4); c.fillStyle = '#222'; c.beginPath(); c.arc(e.x - 12, Y - 1, 3, 0, 7); c.arc(e.x + 12, Y - 1, 3, 0, 7); c.fill();
      fig(c, e.x, Y - 7, .55, col, { legs: 6, armL: 1.3, armR: -1.3, head: Math.sin(t * 10) * .6, hair: true });
    } else if (e.k === 'bang') { // металлист трясёт головой у фонаря
      fig(c, e.x, Y, .6, col, { head: Math.sin(t * 12) * (.7 + b), hair: true, armL: 2.6, armR: -.4, up: true, legs: 5 });
    } else if (e.k === 'bass') { // машина-«лоурайдер» подпрыгивает на басах
      const hop = Math.max(0, b - .25) * 26 + (beat ? 6 : 0);
      c.fillStyle = '#6c2bd9'; c.save(); c.translate(e.x, Y - 14 - hop); c.rotate(Math.sin(t * 6) * .05 * (b + .2));
      c.beginPath(); c.roundRect ? c.roundRect(-60, -16, 120, 24, 8) : c.rect(-60, -16, 120, 24); c.fill();
      c.beginPath(); c.roundRect ? c.roundRect(-30, -34, 60, 22, 8) : c.rect(-30, -34, 60, 22); c.fill();
      c.fillStyle = 'rgba(200,230,255,.7)'; c.fillRect(-24, -30, 22, 14); c.fillRect(4, -30, 22, 14);
      c.restore();
      c.fillStyle = '#111'; c.beginPath(); c.arc(e.x - 36, Y - 6, 10, 0, 7); c.arc(e.x + 36, Y - 6, 10, 0, 7); c.fill();
      c.strokeStyle = `rgba(255,255,255,${b * .6})`; c.lineWidth = 2; for (let i = 1; i < 4; i++) { c.beginPath(); c.arc(e.x, Y - 20 - hop, 20 + i * 14 + b * 10, -2.6, -.5); c.stroke(); }
    } else if (e.k === 'duel') { // два гладиатора бьются на мечах
      const sw = Math.sin(t * 5), lunge = Math.max(0, Math.sin(t * 2.5)) * 14;
      fig(c, e.x - 34 + lunge, Y, .6, col, { armR: -1.8 + sw * .9, armL: .6, legs: 8, up: true });
      fig(c, e.x + 34 - lunge, Y, .6, col, { armL: 1.8 - sw * .9, armR: -.6, legs: 8, up: true });
      c.strokeStyle = '#d8dde4'; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(e.x - 34 + lunge + 14, Y - 62); c.lineTo(e.x - 6 + lunge + sw * 6, Y - 72 - sw * 8); c.stroke();
      c.beginPath(); c.moveTo(e.x + 34 - lunge - 14, Y - 62); c.lineTo(e.x + 6 - lunge - sw * 6, Y - 72 + sw * 8); c.stroke();
      c.fillStyle = '#b8862b'; c.beginPath(); c.arc(e.x - 52 + lunge, Y - 50, 10, 0, 7); c.fill(); // щит
      if (Math.abs(sw) > .97) { c.fillStyle = '#fff6b0'; c.beginPath(); c.arc(e.x, Y - 74, 4, 0, 7); c.fill(); }
    } else if (e.k === 'tea') { // столик кафе, кто-то пьёт чай
      c.fillStyle = col; c.fillRect(e.x - 22, Y - 34, 44, 4); c.fillRect(e.x - 2, Y - 34, 4, 34);
      const sip = Math.max(0, Math.sin(t * .9)) ;
      fig(c, e.x - 30, Y, .55, col, { armR: -1.6 + sip * -1.2, armL: .2, legs: 10 });
      c.fillStyle = '#fff'; c.fillRect(e.x - 14 + sip * -6, Y - 42 - sip * 18, 8, 7);
      c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(e.x - 10 + sip * -6, Y - 46 - sip * 18); c.quadraticCurveTo(e.x - 4, Y - 56 - sip * 18 - Math.sin(t * 3) * 3, e.x - 10, Y - 66 - sip * 18); c.stroke();
    } else if (e.k === 'sax') { // саксофонист под фонарём
      fig(c, e.x, Y, .6, col, { armL: .9, armR: -.9, head: Math.sin(t * 2) * .3, legs: 5 });
      c.strokeStyle = '#d9a63a'; c.lineWidth = 4; c.beginPath(); c.moveTo(e.x + 2, Y - 54); c.quadraticCurveTo(e.x + 4, Y - 30, e.x + 14, Y - 34); c.stroke();
      c.fillStyle = 'rgba(255,230,170,.8)'; c.font = '14px serif'; c.fillText('♪', e.x + 16 + Math.sin(t * 2) * 6, Y - 70 - (t * 20 % 40));
    } else if (e.k === 'break') { // брейкдансер крутится
      const a = t * 9;
      c.save(); c.translate(e.x, Y - 18); c.rotate(Math.sin(t * 1.5) > 0 ? a : 0);
      fig(c, 0, 18, .5, col, { up: true, armL: 2.8, armR: -2.8, legs: 14 + Math.sin(a) * 8 }); c.restore();
      c.fillStyle = '#444'; c.fillRect(e.x - 30, Y - 2, 60, 3);
    } else if (e.k === 'drone') { // дрон с огоньками
      const y = 250 + Math.sin(t * 2) * 12;
      c.fillStyle = '#222'; c.fillRect(e.x - 14, y - 3, 28, 6);
      for (const s of [-1, 1]) { c.fillStyle = `hsl(${(t * 200 + s * 90) % 360} 90% 60%)`; c.beginPath(); c.arc(e.x + s * 16, y, 4 + b * 3, 0, 7); c.fill(); }
      c.strokeStyle = 'rgba(0,255,220,.35)'; c.beginPath(); c.moveTo(e.x, y); c.lineTo(e.x + Math.sin(t * 3) * 40, Y); c.stroke();
    } else if (e.k === 'dance') {
      fig(c, e.x, Y, .55, col, { up: true, armL: 2.4 + Math.sin(t * 6) * .4, armR: -2.4 - Math.cos(t * 6) * .4, legs: Math.abs(Math.sin(t * 6)) * 8, jump: beat ? 6 : 0 });
    } else if (e.k === 'balloon') {
      c.strokeStyle = 'rgba(255,255,255,.6)'; c.beginPath(); c.moveTo(e.x, 260 - t * 6); c.lineTo(e.x + Math.sin(t) * 5, 300 - t * 6); c.stroke();
      c.fillStyle = ['#ff5d8f', '#ffd84f', '#4fd8ff'][e.seed * 3 % 3 | 0]; c.beginPath(); c.ellipse(e.x, 250 - t * 6, 12, 15, 0, 0, 7); c.fill();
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
    k.x += k.v * k.dir * dt; k.wa += k.v * dt / 11;
  }
  CARS.list = CARS.list.filter(k => k.dir > 0 ? k.x < W + 20 : k.x > -k.len - 20);
}
function carsDraw(c, dark) {
  const list = CARS.list.slice().sort((a, b) => a.lane - b.lane);
  for (const k of list) drawCar(c, k, dark);
}
function drawCar(c, k, dark) {
  const s = k.lane ? 1 : .78, Y = k.lane ? 414 : 388, L = CAR_LEN[k.type];
  const low = k.type === 'low', hop = low && k.stop === null && k.v < 5 ? 0 : low && k.v < 5 ? Math.max(0, bass - .2) * 24 + (beat ? 6 : 0) : 0;
  c.save();
  c.translate(k.dir > 0 ? k.x : k.x + k.len, Y); c.scale(s * k.dir, s);
  // тень
  c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(L / 2, 2, L * .55, 6, 0, 0, 7); c.fill();
  c.translate(0, -hop);
  const H = k.type === 'van' ? 50 : 30, body = k.col, dk = shade(body, .62), lt = tint(body, .35);
  // кузов: градиент сверху вниз даёт объём, полоса-блик по борту
  let g = c.createLinearGradient(0, -H - 10, 0, 0); g.addColorStop(0, lt); g.addColorStop(.45, body); g.addColorStop(1, dk);
  c.fillStyle = g; c.beginPath();
  if (k.type === 'van') { c.moveTo(4, -8); c.lineTo(4, -H - 18); c.quadraticCurveTo(6, -H - 26, 22, -H - 26); c.lineTo(L - 34, -H - 26); c.lineTo(L - 6, -H + 4); c.lineTo(L - 2, -8); }
  else { const cab = k.type === 'hatch' ? .62 : .5; c.moveTo(2, -10); c.lineTo(4, -H + 4); c.lineTo(L * .2, -H + 2); c.lineTo(L * .3, -H - 18); c.lineTo(L * (.3 + cab * .7), -H - 20); c.lineTo(L * (.36 + cab * .8), -H + 2); c.lineTo(L - 6, -H + 6); c.quadraticCurveTo(L, -H + 8, L - 1, -10); }
  c.closePath(); c.fill();
  c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1.2; c.stroke();
  c.fillStyle = 'rgba(255,255,255,.28)'; c.fillRect(6, -H + 8, L - 16, 2.5);
  // окна с отражением неба
  const wg = c.createLinearGradient(0, -H - 18, 0, -H + 2); wg.addColorStop(0, dark > .5 ? '#2a3550' : '#bfe3ff'); wg.addColorStop(1, dark > .5 ? '#0d1220' : '#4f7fa8');
  c.fillStyle = wg; c.beginPath();
  if (k.type === 'van') { c.rect(L - 46, -H - 20, 26, 18); c.rect(L - 80, -H - 20, 28, 16); c.rect(14, -H - 20, 26, 16); }
  else { const cab = k.type === 'hatch' ? .62 : .5; c.moveTo(L * .31, -H); c.lineTo(L * .34, -H - 14); c.lineTo(L * (.3 + cab * .35), -H - 15); c.lineTo(L * (.3 + cab * .35), -H); c.moveTo(L * (.32 + cab * .38), -H); c.lineTo(L * (.32 + cab * .38), -H - 15); c.lineTo(L * (.29 + cab * .7), -H - 15); c.lineTo(L * (.34 + cab * .76), -H); }
  c.fill();
  c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.moveTo(L * .38, -H - 13); c.lineTo(L * .42, -H - 13); c.lineTo(L * .37, -H - 1); c.lineTo(L * .34, -H - 1); c.fill();
  // дверь, ручка, зеркало, бампер
  c.strokeStyle = 'rgba(0,0,0,.3)'; c.lineWidth = 1; c.beginPath(); c.moveTo(L * .52, -H + 2); c.lineTo(L * .52, -10); c.stroke();
  c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(L * .42, -H + 12, 8, 2); c.fillRect(L * .6, -H + 12, 8, 2);
  c.fillStyle = dk; c.fillRect(L * .68, -H - 2, 6, 5);
  c.fillStyle = '#2b2b30'; c.fillRect(-1, -12, 10, 5); c.fillRect(L - 9, -12, 10, 5);
  // фары: спереди жёлтые, сзади красные; ночью светят
  c.fillStyle = dark > .35 ? '#fff6c8' : '#f3eecf'; c.fillRect(L - 6, -H + 9, 5, 6);
  c.fillStyle = dark > .35 ? '#ff3b3b' : '#b3262b'; c.fillRect(1, -H + 9, 4, 6);
  if (dark > .35) { c.fillStyle = 'rgba(255,240,180,.28)'; c.beginPath(); c.moveTo(L - 2, -H + 12); c.lineTo(L + 90, -H + 2); c.lineTo(L + 90, -H + 30); c.fill(); }
  // колёсные арки и колёса с вращающимися спицами
  for (const wx of [L * .2, L * .8]) {
    c.fillStyle = 'rgba(0,0,0,.55)'; c.beginPath(); c.arc(wx, -8, 12.5, Math.PI, 0); c.fill();
    c.save(); c.translate(wx, -4 + hop);
    c.fillStyle = '#141416'; c.beginPath(); c.arc(0, 0, 10.5, 0, 7); c.fill();
    const rg = c.createRadialGradient(-2, -2, 1, 0, 0, 7); rg.addColorStop(0, '#e9ebee'); rg.addColorStop(1, low ? '#c9a227' : '#7d8189');
    c.fillStyle = rg; c.beginPath(); c.arc(0, 0, 6.5, 0, 7); c.fill();
    c.strokeStyle = 'rgba(40,40,45,.7)'; c.lineWidth = 1.4; c.rotate(k.wa);
    for (let i = 0; i < 5; i++) { c.rotate(Math.PI * 2 / 5); c.beginPath(); c.moveTo(0, 0); c.lineTo(6, 0); c.stroke(); }
    c.restore();
  }
  if (low && k.v < 5) { c.strokeStyle = `rgba(255,255,255,${bass * .6})`; c.lineWidth = 2; for (let i = 1; i < 4; i++) { c.beginPath(); c.arc(L / 2, -H - 6, 20 + i * 14 + bass * 10, -2.6, -.5); c.stroke(); } }
  c.restore();
}

/* ================= мышь: полки, рамка, проигрыватель, наклейки ================= */
let drag = null; // { src:'lib'|'shelf'|'hero'|'stk'|'sticker', k, e, sh, i, x0, y0, moved }
function bindScene() {
  view.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', () => endDrag(null));
  view.addEventListener('mousemove', e => { const r = view.getBoundingClientRect(); parT = [(e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1]; });
  view.addEventListener('mouseleave', () => { parT = [0, 0]; });
  view.addEventListener('wheel', onWheel, { passive: false });
  view.addEventListener('contextmenu', e => {
    const s = e.target.closest('.rm-st'); if (s) { e.preventDefault(); delSticker(s.dataset.u); return; }
    if (e.target.closest('.rm-lamp')) { e.preventDefault(); state.lamp = false; save(); renderAll(); sfx('click'); toastR(trR('Лампу убрал. Вернуть: «Стиль» → «Лампа»')); if (pan === 'style') refreshPan(); return; }
    const it = e.target.closest('.rm-it') || e.target.closest('.hero-hit'); if (!it) return;
    e.preventDefault();
    albMenu(it.dataset.k, e.clientX, e.clientY, !!it.dataset.hero);
  });
  view.addEventListener('pointerover', e => { const it = e.target.closest && (e.target.closest('.rm-it') || e.target.closest('.hero-hit')); hovK = it ? it.dataset.k : null; });
  document.addEventListener('keydown', e => {
    if (!visible) return;
    if (insOpen && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeInsert(); return; }
    if (e.key === 'Escape' && ctxEl) { closeMenu(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && !selSt && hovK && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) { e.preventDefault(); takeOff(hovK); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selSt && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) { e.preventDefault(); delSticker(selSt); }
  }, true);
}
function onDown(e) {
  if (e.button !== 0 || insOpen) return;
  const t = e.target;
  const st0 = t.closest('.rm-st');
  if (st0) { e.preventDefault(); selectSt(st0.dataset.u); const s = state.stickers.find(o => o.u === st0.dataset.u); const [wx, wy] = toWorld(e.clientX, e.clientY); drag = { src: 'sticker', s, dx: s.x - wx, dy: s.y - wy, x0: e.clientX, y0: e.clientY, moved: false }; return; }
  selectSt(null);
  const it = t.closest('.rm-it');
  if (it) { e.preventDefault(); drag = { src: 'shelf', k: it.dataset.k, sh: +it.dataset.sh, i: +it.dataset.i, x0: e.clientX, y0: e.clientY, moved: false, el: it }; return; }
  const hero = t.closest('.hero-hit');
  if (hero) { e.preventDefault(); drag = { src: 'hero', k: hero.dataset.k, x0: e.clientX, y0: e.clientY, moved: false }; return; }
  if (t.closest('.rm-cat')) { if (extCat()) RoomCat.down && RoomCat.down(e); else catPoke(); return; }
  if (t.closest('.rm-pl')) {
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
  endDrag(d.src === 'sticker' ? null : dropTarget(e.clientX, e.clientY), e);
}
function showGhost(d) {
  const g = root.querySelector('.rm-drag');
  if (d.src === 'stk') g.innerHTML = `<div class="gh-st">${stickerInner(d.e)}</div>`;
  else { const r = rec(d.k); g.innerHTML = `<div class="gh-alb">${face3(r || { name: '?' }, 90, 90)}</div>`; }
  g.hidden = false;
}
function dropTarget(x, y) {
  const g = root.querySelector('.rm-drag'); g.hidden = true;
  const el = document.elementFromPoint(x, y); g.hidden = !drag || drag.src === 'sticker';
  if (!el || !root.contains(el)) return null;
  if (drag && drag.src === 'stk') {
    const it = el.closest('.rm-it, .hero-hit');
    if (it) { const f = (it.querySelector('.cv') || it).getBoundingClientRect(); return { t: 'cover', k: it.dataset.k, fx: clamp((x - f.left) / f.width, .08, .92), fy: clamp((y - f.top) / f.height, .08, .92) }; }
    if (el.closest('.rm-view')) { const [wx, wy] = toWorld(x, y); return { t: 'wall', x: wx, y: wy }; }
    return null;
  }
  if (el.closest('.rm-pl') ) return { t: 'player' };
  if (el.closest('[data-hero]') || el.closest('.rm-hero')) return { t: 'hero' };
  const sh = el.closest('[data-sh]');
  if (sh) {
    const si = +sh.dataset.sh;
    const its = [...elShelves[si].querySelectorAll('.rm-it')];
    let idx = 0; for (const it of its) { const r = it.getBoundingClientRect(); if (x > r.left + r.width / 2) idx = +it.dataset.i + 1; }
    return { t: 'shelf', si, idx };
  }
  if (el.closest('.rm-pan')) return { t: 'pan' };
  return null;
}
function markDrop(t) {
  root.querySelectorAll('.drop').forEach(x => x.classList.remove('drop'));
  if (!t) return;
  if (t.t === 'player') elPlayer.classList.add('drop');
  else if (t.t === 'hero') elHero.classList.add('drop');
  else if (t.t === 'shelf') elShelves[t.si].classList.add('drop');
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
    if (t && t.t === 'cover') { const a = state.albumSt[t.k] = state.albumSt[t.k] || []; if (a.length >= 12) return toastR(trR('На обложке уже много наклеек')); a.push({ e: d.e, x: +t.fx.toFixed(3), y: +t.fy.toFixed(3) }); save(); renderShelves(); renderHero(); sfx('click'); return; }
    if (t && t.t === 'wall') addStickerAt(d.e, [t.x, t.y]);
    return;
  }
  const k = d.k;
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
    if (d.src === 'shelf') { state.shelves[d.sh].splice(d.i, 1); if (d.sh === t.si && d.i < idx) idx--; }
    else if (d.src === 'hero') state.hero = null;
    else removeEverywhere(k);
    if (d.src === 'lib') state.fmt[k] = state.libFmt !== 'auto' ? state.libFmt : state.kind;
    const arr = state.shelves[t.si];
    arr.splice(clamp(idx, 0, arr.length), 0, k);
    // не влезает — крайний альбом переезжает на другую полку
    const fits = si => state.shelves[si].length <= SHELF_MAX && shelfLayout(si).end <= SHELVES[si].w - 10;
    let guard = 0;
    while (!fits(t.si) && guard++ < 20) {
      const a = state.shelves[t.si]; let j = a.length - 1; if (a[j] === k) j--;
      if (j < 0) break;
      const out = a.splice(j, 1)[0], o = 1 - t.si;
      state.shelves[o].push(out);
      if (!fits(o)) { state.shelves[o].pop(); a.splice(j, 0, out); state.shelves[t.si] = a.filter(x => x !== k); toastR(trR('Полки заполнены: убери что-нибудь')); break; }
    }
    save(); renderShelves(); renderHero(); refreshPan(); sfx('click');
  }
}
// клавиши бумбокса: ⏺ — шутка, ⏪/⏩ — на 10 с, ▶ — играть, ⏹ — стоп, ⏏ — открыть/закрыть крышку кассетника
function bbKey(i, el) {
  el.classList.remove('press'); void el.offsetWidth; el.classList.add('press'); setTimeout(() => el.classList.remove('press'), 220); sfx('key');
  const a = mediaEl(), has = elPlayer.classList.contains('has') && curTrack();
  if (i === 5) { elPlayer.classList.toggle('open'); sfx('clack'); return; }
  if (!has) { if (i === 2 || i === 5) { openPan('lib'); toastR(trR('Выбери альбом и поставь его на проигрыватель')); } return; }
  if (i === 2) { elPlayer.classList.remove('open'); if (!isPlaying()) toggle(); }
  else if (i === 4) { if (isPlaying()) toggle(); }
  else if ((i === 1 || i === 3) && a) { try { a.currentTime = clamp(a.currentTime + (i === 1 ? -10 : 10), 0, (a.duration || 1) - 1); } catch (e) {} sfx('whir'); }
  else if (i === 0) toastR(trR('Запись с радио не поддерживается 🙂'));
}
function playerClick(e) {
  const r = playerMediaRec();
  const pb = e && e.target && e.target.closest && e.target.closest('[data-pbtn]');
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
function addStickerAt(e, at) {
  const p = at || (Math.random() < .6 ? [rnd(720, 1280), rnd(40, 110)] : [rnd(1400, 1440), rnd(150, 200)]);
  const done = (w, h) => { const s = { u: uid(), e, x: Math.round(p[0]), y: Math.round(p[1]), w: Math.round(w), h: Math.round(h), r: Math.round(rnd(-8, 8)) }; state.stickers.push(s); if (state.stickers.length > 120) state.stickers.shift(); save(); renderStickers(); selectSt(s.u); sfx('click'); };
  if (e.startsWith('img:')) { const im = new Image(); im.onload = () => { const r = im.naturalWidth / im.naturalHeight || 1; done(r >= 1 ? 170 : 170 * r, r >= 1 ? 170 / r : 170); }; im.onerror = () => done(150, 150); im.src = base() + e.slice(4); }
  else if (e.startsWith('alb:')) done(120, 120);
  else if (e.startsWith('emb:')) done(130, 98);
  else done(80, 80);
}
function delSticker(u) { const i = state.stickers.findIndex(s => s.u === u); if (i < 0) return; state.stickers.splice(i, 1); selSt = null; save(); renderStickers(); sfx('rustle'); }
function onWheel(e) {
  const el = e.target.closest('.rm-st'); if (!el) return;
  e.preventDefault();
  const s = state.stickers.find(o => o.u === el.dataset.u); if (!s) return;
  if (e.shiftKey) s.r = ((s.r || 0) + (e.deltaY > 0 ? 6 : -6)) % 360;
  else { const f = e.deltaY > 0 ? .92 : 1.08, w = clamp(s.w * f, 30, 520); s.h = Math.round(s.h * w / s.w); s.w = Math.round(w); }
  el.style.width = s.w + 'px'; el.style.height = s.h + 'px'; el.style.transform = `translate(-50%,-50%) rotate(${s.r || 0}deg)`;
  save();
}

/* ================= верхняя панель и боковые панели ================= */
let pan = '';
function renderBar() {
  const bar = root.querySelector('.rm-bar');
  bar.innerHTML = [['lib', '💿', 'Мои альбомы'], ['player', '📻', 'Проигрыватель'], ['style', '🎨', 'Стиль'], ['stick', '⭐', 'Наклейки']]
    .map(([k, ic, t]) => `<button data-p="${k}" class="${pan === k ? 'on' : ''}"><span>${ic}</span>${E(t)}</button>`).join('')
    + `<button data-fs="1" class="rm-fs" title="${E(trR(isFs() ? 'Выйти из полноэкранного режима (Esc)' : 'Во весь экран'))}"><span>${isFs() ? '🗗' : '⛶'}</span></button>`;
  bar.onclick = e => { if (e.target.closest('[data-fs]')) { toggleFs(); return; } const b = e.target.closest('[data-p]'); if (b) openPan(pan === b.dataset.p ? '' : b.dataset.p); };
  emit('room-bar', { bar, pan, openPan });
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
    const singles = !al.length ? tracksAll().slice(0, 200).map(t => rec('t:' + t.id)).filter(Boolean) : [];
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
      <h4>${E('Свет')}</h4>${opt('light', LIGHTS)}
      ${extCat() && RoomCat.panel ? RoomCat.panel(state) : `<h4>${E('Кот')}</h4>${opt('cat', CATS)}`}
      <h4>${E('Лампа')}</h4><div class="pk-list"><button data-lamp="1" class="${state.lamp !== false ? 'on' : ''}">${E('💡 Лампа на тумбе')}</button><button data-lamp="0" class="${state.lamp === false ? 'on' : ''}">${E('Без лампы')}</button></div>
      <h4>${E('Окно')}</h4><div class="pk-list"><button data-win="1" class="${state.window ? 'on' : ''}">${E('🪟 Окно с улицей')}</button><button data-win="0" class="${state.window ? '' : 'on'}">${E('🖼 Постер вместо окна')}</button></div>
      <p class="pan-tip">${E(trR('Погода за окном и подсветка меняются по жанру того, что играет: рок — гроза, электроника — неон, джаз — снег, поп — солнце.'))}</p>
      <button class="pan-wide warn" data-clear="1">${E('Снять все альбомы с полок')}</button>`;
    if (extCat() && RoomCat.bindPanel) RoomCat.bindPanel(p, () => save());
    p.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.classList.contains('pan-x')) return openPan('');
      if (b.dataset.clear) {
        if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = trR('Точно? Нажми ещё раз'); return; }
        state.shelves = [[], []]; state.hero = null; save(); renderShelves(); renderHero(); refreshPan(); return;
      }
      if (b.dataset.win) { state.window = b.dataset.win === '1'; save(); renderAll(); refreshPan(); return; }
      if (b.dataset.lamp) { state.lamp = b.dataset.lamp === '1'; save(); renderAll(); refreshPan(); return; }
      if (!b.dataset.set) return;
      state[b.dataset.set] = b.dataset.v; sfx('click'); save();
      if (b.dataset.set === 'cat') renderCat(); else if (b.dataset.set === 'light') {} else renderAll();
      refreshPan();
    };
    return;
  } else if (pan === 'stick') {
    const minis = [...new Set([state.hero, ...state.shelves.flat(), state.last].filter(Boolean))].slice(0, 16);
    p.innerHTML = head('Наклейки') + `<p class="pan-tip">${E(trR('Тяни наклейку на стену или на обложку альбома на полке. Клик — повесить на стену. Колесо мыши — размер, Shift+колесо — поворот, правый клик — снять.'))}</p>
      <h4>${E('Мои фото')}</h4><div class="stk-grid ph">${state.photos.slice(0, 24).map(u => `<button data-e="img:${E(u)}"><img alt="" src="${base()}${E(u)}"></button>`).join('')}<button class="add-ph">${E('📷 Добавить фото')}</button></div>
      <h4>${E('Мини-альбомы')}</h4><div class="stk-grid alb">${minis.map(k => `<button data-e="alb:${E(k)}">${face3(rec(k) || { name: '?' }, 60, 60)}</button>`).join('') || `<span class="pan-tip">${E(trR('Сначала поставь альбомы на полки.'))}</span>`}</div>
      <h4>${E('Наклейки')}</h4><div class="stk-grid emb">${Object.keys(EMB).map(k => `<button data-e="emb:${k}">${embSvg(k)}</button>`).join('')}</div>
      <h4>${E('Эмодзи')}</h4><div class="stk-grid emo">${EMOJIS.map(x => `<button data-e="${E(x)}">${x}</button>`).join('')}</div>
      ${state.stickers.length ? `<button class="pan-wide warn" data-clear="1">${E('Снять все наклейки со стены')}</button>` : ''}
      <input type="file" accept="image/*" hidden class="ph-in">`;
    p.onpointerdown = e => { const b = e.target.closest('[data-e]'); if (b && e.button === 0) startPanDrag(e, { src: 'stk', e: b.dataset.e }); };
    p.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.classList.contains('pan-x')) return openPan('');
      if (b.dataset.clear) { if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = trR('Точно? Нажми ещё раз'); return; } state.stickers = []; save(); renderStickers(); refreshPan(); return; }
      if (b.classList.contains('add-ph')) p.querySelector('.ph-in').click();
    };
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
function albMenu(k, cx, cy, isHero) {
  closeMenu();
  const r = rec(k) || { name: '?' }, f = fmtOf(k);
  const m = ctxEl = document.createElement('div'); m.className = 'rm-ctx';
  m.innerHTML = `<div class="ctx-t">${E(r.name)}</div>` +
    [['vinyl', '💿'], ['cassette', '📼'], ['cd', '💽']].map(([v, ic]) => `<button data-f="${v}" class="${f === v ? 'on' : ''}">${ic} ${E(trR(MEDIA_NAME[v]))}</button>`).join('') +
    `<hr><button data-x="1" class="del">🗑 ${E(trR(isHero ? 'Убрать с места супер-альбома' : 'Убрать с полки'))}</button>`;
  document.body.appendChild(m);
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.min(cx, innerWidth - w - 8) + 'px'; m.style.top = Math.min(cy, innerHeight - h - 8) + 'px';
  m.addEventListener('pointerdown', e => e.stopPropagation());
  m.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.x) takeOff(k);
    else { state.fmt[k] = b.dataset.f; save(); renderShelves(); renderHero(); sfx('clack'); if (pan) refreshPan(); }
    closeMenu();
  });
  setTimeout(() => document.addEventListener('pointerdown', closeMenu, { once: true }), 0);
}
function takeOff(k) {
  const snap = { shelves: state.shelves.map(a => a.slice()), hero: state.hero };
  removeEverywhere(k); save(); renderShelves(); renderHero(); refreshPan(); sfx('rustle'); closeMenu();
  const r = rec(k) || { name: '?' };
  if (!undoEl) { undoEl = document.createElement('div'); undoEl.className = 'rm-undo'; document.body.appendChild(undoEl); }
  undoEl.innerHTML = `<span>${E(trR('Убрал с полки'))}: <b>${E(r.name)}</b></span><button>${E(trR('Вернуть'))}</button>`;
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
  SCR.on = true; SPIN.held = true; SCR.v = 0; SCR.dir = 0;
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
  SCR.lastA = a; SCR.lastT = now;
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
  if (a) { try { a.currentTime = SCR.pos; } catch (e) {} a.muted = !!SCR.muted; }
  SCR.el = null;
}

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
  root.hidden = false; fit();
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
  hookAudio(); conHook();
  lastT = 0;
  if (!raf) raf = requestAnimationFrame(frame);
}
// дополнительные модули (предметы, стол, кот): грузятся по желанию, нет файла — тихо пропускаем
const MODS = ['items', 'desk', 'cat'];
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
  state: () => state,
  audio: () => ({ bass, level, beat, playing: isPlaying(), an }),
  get visible() { return visible; },
  spin: () => ({ ang: SPIN.a * Math.PI / 180, v: SPIN.v, scratching: SCR.on }),
  _scr: SCR
};
window.addEventListener('beforeunload', () => { if (dirty) { try { navigator.sendBeacon && navigator.sendBeacon(base() + '/api/room', new Blob([JSON.stringify(state)], { type: 'application/json' })); } catch (e) {} } });
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
window.addEventListener('mymusic-lowfx', () => { if (visible) renderAll(); });
window.addEventListener('mymusic-tier', () => { if (visible) { renderShelves(); renderHero(); } });
})();
