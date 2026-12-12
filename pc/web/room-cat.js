/* Кот музыкального уголка («Комната») — отдельный модуль, чтобы его можно было развивать, не трогая room.js.
   Нарисован SVG-частями (тело, голова, уши, глаза, лапы, хвост, наушники), а движения считаются в JS:
   каждая поза — набор параметров, кот плавно переходит между ними.
   Что умеет: надевает наушники, когда играет музыка (в тишине они висят на шее), кивает в такт, катается на пластинке,
   потягивается и зевает, умывается, засыпает калачиком в тишине, мурлычет, когда его гладят мышкой,
   мяукает и пугается от кликов, гоняет клубок, ходит смотреть на предметы других модулей (RoomCat.addSpot).
   Окрас выбирается в «Стиль → Кот» и хранится в состоянии уголка (state.cat, свой цвет — state.catCol).
   Связь с room.js — только через объект host (RoomCat.mount(el, host)), глобальных переменных уголка кот не трогает. */
(function () {
'use strict';
if (window.RoomCat) return;

const OL = '#1b1623';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[(Math.random() * a.length) | 0];
const lowfx = () => !!window.LOWFX || document.documentElement.classList.contains('lowfx');
const trR = s => { try { return typeof I18N !== 'undefined' && I18N.tr ? I18N.tr(s) : s; } catch (e) { return s; } };
const hex = c => { const n = parseInt(String(c).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = a => '#' + a.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
const shade = (c, f) => toHex(hex(c).map(v => v * f));
const tint = (c, f) => toHex(hex(c).map(v => v + (255 - v) * f));
const lum = c => { const [r, g, b] = hex(c); return (r * .3 + g * .59 + b * .11) / 255; };
const isHex = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
const bump = (k, a, b) => k <= a || k >= b ? 0 : Math.sin(Math.PI * (k - a) / (b - a)); // 0→1→0 на отрезке [a,b]
const ease = k => k * k * (3 - 2 * k);

/* ================= окрасы ================= */
// c — основной цвет, d — полоски/тени, b — живот и мордочка, eye — глаза, pat — рисунок
const COATS = {
  ginger:  { n: 'Рыжий',              c: '#f0943f', d: '#c25f1c', b: '#fff0dc', eye: '#9ccf45', pat: 'tabby' },
  black:   { n: 'Чёрный',             c: '#2b2830', d: '#17151b', b: '#3b3742', eye: '#f0c53a', pat: 'solid', nose: '#3d3038', wh: '#e9e9f2' },
  white:   { n: 'Белый',              c: '#f7f4ee', d: '#ddd5c8', b: '#ffffff', eye: '#58b4ff', pat: 'solid', nose: '#ffa3b6' },
  grey:    { n: 'Серый полосатый',    c: '#a0a6b0', d: '#5f6570', b: '#eceef2', eye: '#79cf68', pat: 'tabby' },
  blue:    { n: 'Русский голубой',    c: '#8494a8', d: '#6c7b8f', b: '#9eacbe', eye: '#55d08a', pat: 'solid', nose: '#5c6779' },
  tabby:   { n: 'Бурый полосатый',    c: '#a9875c', d: '#4a3523', b: '#f0e3cc', eye: '#cdb648', pat: 'tabby' },
  cream:   { n: 'Кремовый',           c: '#f2d6ab', d: '#d9b07c', b: '#fff7ea', eye: '#e3a23a', pat: 'tabby' },
  calico:  { n: 'Трёхцветный',        c: '#fbf7ef', d: '#d9d1c3', b: '#ffffff', eye: '#e2b33a', pat: 'calico', p1: '#e98a30', p2: '#2d2930' },
  tuxedo:  { n: 'Чёрно-белый',        c: '#2a272f', d: '#17151b', b: '#fbfaf6', eye: '#b9d84a', pat: 'tux', nose: '#ffa3b6', wh: '#f2f2f2' },
  siamese: { n: 'Сиамский',           c: '#f2e5d0', d: '#4b3529', b: '#fbf4e8', eye: '#45a6ff', pat: 'point', nose: '#4b3529' },
  custom:  { n: 'Свой цвет',          c: '#c08bd8', pat: 'tabby' },
  none:    { n: 'Без кота' }
};
// цвет наушников кота: 'acc' — как акцент темы, иначе #rrggbb
const PHONES = [['acc', 'Как тема'], ['#e94560', 'Красные'], ['#232028', 'Чёрные'], ['#f4f1ea', 'Белые'], ['#3ab7ff', 'Голубые'], ['#7be0a5', 'Мятные'], ['#a77bff', 'Фиолетовые'], ['#ffc83a', 'Жёлтые']];
const phColor = v => isHex(v) ? v : 'var(--acc,#e94560)';
const ORDER = ['ginger', 'black', 'white', 'grey', 'blue', 'tabby', 'cream', 'calico', 'tuxedo', 'siamese', 'custom', 'none'];
function coatOf(key, col) {
  let o = COATS[key] || COATS.ginger;
  if (key === 'custom') {
    const c = isHex(col) ? col : o.c, L = lum(c);
    o = { n: o.n, c, d: shade(c, L > .6 ? .72 : .6), b: tint(c, .72), eye: L > .5 ? '#58b4ff' : '#f0c53a', pat: 'tabby' };
  }
  const L = lum(o.c);
  return Object.assign({ nose: '#ff8fa3', wh: L < .35 ? '#e9e9f2' : '#fdfdfd', ear: '#ffb3c4' }, o, {
    hi: tint(o.c, L < .3 ? .14 : .22), lo: shade(o.c, L < .3 ? .7 : .8), whs: L > .75 ? '#9a9aa6' : null
  });
}

/* ================= рисунок ================= */
// viewBox 160×128, кот смотрит вправо, лапы стоят на y=122, середина — x=80.
const VB_W = 160, VB_H = 128, GROUND = 122;
const BODY = 'M38 106 C34 90 48 76 68 76 C86 76 100 74 110 86 C116 96 113 116 98 118 L52 118 C42 118 38 114 38 106 Z';
const HEAD = 'M90 58 C90 42 100 36 112 36 C124 36 134 42 134 58 L138 62 L134.5 65 L137.5 69 L131.5 71.5 C126 78 119 80 112 80 C105 80 98 78 92.5 71.5 L86.5 69 L89.5 65 L86 62 Z';
const SL = `stroke="${OL}" stroke-width="2.6" stroke-linejoin="round"`;

function catSvg(key, col, P, opt) {
  const k = coatOf(key, col), mini = opt && opt.mini, PH = phColor(opt && opt.ph);
  const id = s => `${P}-${s}`;
  const pat = k.pat;
  const legC = pat === 'point' ? `url(#${id('lg')})` : pat === 'tux' ? k.c : k.c;
  const pawC = pat === 'point' ? k.d : pat === 'tux' ? k.b : tint(k.c, .12);
  const earL = pat === 'point' ? k.d : pat === 'calico' ? k.p1 : k.c, earR = pat === 'point' ? k.d : pat === 'calico' ? k.p2 : k.c;
  const lidL = pat === 'calico' ? k.p1 : pat === 'point' ? shade(k.c, .75) : k.c, lidR = pat === 'point' ? shade(k.c, .75) : k.c;
  const tailC = pat === 'point' ? k.d : pat === 'calico' ? k.p1 : k.c;
  const tufts = (x, y, n, s, c) => { let d = ''; for (let i = 0; i < n; i++) d += `M${x + i * s} ${y} l${s * .5} ${-s * .9} l${s * .5} ${s * .9} `; return `<path d="${d}" fill="${c}" stroke="none"/>`; };

  // ---- градиенты и обрезки
  let defs = `<defs>
    <linearGradient id="${id('bg')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${k.hi}"/><stop offset=".55" stop-color="${k.c}"/><stop offset="1" stop-color="${k.lo}"/></linearGradient>
    <radialGradient id="${id('hg')}" cx=".45" cy=".35" r=".75"><stop offset="0" stop-color="${k.hi}"/><stop offset=".6" stop-color="${k.c}"/><stop offset="1" stop-color="${k.lo}"/></radialGradient>
    <radialGradient id="${id('eg')}" cx=".5" cy=".55" r=".6"><stop offset="0" stop-color="${tint(k.eye, .45)}"/><stop offset=".65" stop-color="${k.eye}"/><stop offset="1" stop-color="${shade(k.eye, .62)}"/></radialGradient>
    <clipPath id="${id('bc')}"><path d="${BODY}"/></clipPath>
    <clipPath id="${id('hc')}"><path d="${HEAD}"/></clipPath>
    <radialGradient id="${id('er')}" cx=".5" cy=".55" r=".6"><stop offset="0" stop-color="#ffb199"/><stop offset=".55" stop-color="#e3121c"/><stop offset="1" stop-color="#6e0008"/></radialGradient>
    <clipPath id="${id('ec')}"><ellipse cx="0" cy="0" rx="6.2" ry="6.8"/></clipPath>`;
  if (pat === 'point') defs += `
    <linearGradient id="${id('lg')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${k.c}"/><stop offset=".55" stop-color="${shade(k.c, .8)}"/><stop offset="1" stop-color="${k.d}"/></linearGradient>
    <radialGradient id="${id('mask')}" cx="112" cy="65" r="21" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${k.d}" stop-opacity=".95"/><stop offset=".55" stop-color="${k.d}" stop-opacity=".7"/><stop offset="1" stop-color="${k.d}" stop-opacity="0"/></radialGradient>`;
  defs += `</defs>`;

  // ---- хвост (путь пересчитывается каждый кадр; здесь — пустые заготовки)
  const tail = cls => `<g class="${cls}"><path class="rc-t0" fill="none" stroke="${OL}" stroke-width="12.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path class="rc-t1" fill="none" stroke="${tailC}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
    ${pat === 'tabby' ? `<path class="rc-t2" fill="none" stroke="${k.d}" stroke-width="8" stroke-dasharray="3.5 6.5" stroke-linecap="butt" opacity=".85"/>` : ''}
    ${pat === 'tux' || pat === 'calico' ? '' : `<path class="rc-t3" fill="none" stroke="${pat === 'point' ? shade(k.d, .8) : k.lo}" stroke-width="8" stroke-linecap="round"/>`}</g>`;

  // ---- рисунок на теле
  let bodyPat = '';
  if (pat === 'tabby') bodyPat = `<path d="M56 74 Q51 88 57 100 M67 73 Q62 89 69 103 M79 73 Q75 87 82 99 M91 74 Q90 85 97 92 M45 86 Q52 90 50 98" fill="none" stroke="${k.d}" stroke-width="4.6" stroke-linecap="round" opacity=".78"/>`;
  else if (pat === 'calico') bodyPat = `<path d="M44 78 C54 70 70 70 76 76 C80 84 76 96 66 98 C56 99 48 92 44 86 Z" fill="${k.p1}"/><path d="M74 74 C84 70 96 72 98 78 C99 86 92 92 84 92 C78 91 74 84 74 74 Z" fill="${k.p2}"/>`;
  else if (pat === 'tux') bodyPat = `<path d="M96 80 C108 78 118 92 112 108 C108 118 96 120 88 118 C94 106 92 92 96 80 Z" fill="${k.b}"/>`;
  else if (pat === 'point') bodyPat = `<ellipse cx="44" cy="104" rx="14" ry="14" fill="${shade(k.c, .82)}" opacity=".7"/>`;
  const furTicks = `<path d="M58 78 l1.5 -3.5 M66 77 l1.5 -3.5 M74 77 l1.5 -3.5 M84 77 l1.5 -3.5 M50 82 l1.2 -3" stroke="${k.hi}" stroke-width="1.4" stroke-linecap="round" opacity=".7"/>`;

  // ---- голова
  let headPat = '';
  if (pat === 'tabby') headPat = `<path d="M104 41 L106.5 48 M112 38.5 L112 47 M120 41 L117.5 48 M91 61 L98 62.5 M92 66 L98.5 65.5 M133 61 L126 62.5 M132 66 L125.5 65.5" stroke="${k.d}" stroke-width="2.6" stroke-linecap="round" opacity=".85"/>`;
  else if (pat === 'calico') headPat = `<path d="M86 62 C86 46 96 36 110 37 C108 46 102 54 94 66 Z" fill="${k.p1}"/><path d="M122 37 C132 39 138 50 138 60 C132 58 126 50 122 37 Z" fill="${k.p2}"/>`;
  else if (pat === 'tux') headPat = `<path d="M112 46 C108 54 104 60 100 64 C100 72 106 80 112 80 C118 80 124 72 124 64 C120 60 116 54 112 46 Z" fill="${k.b}"/>`;
  else if (pat === 'point') headPat = `<circle cx="112" cy="65" r="22" fill="url(#${id('mask')})"/>`;

  const eye = (x, cls, lid, red) => `<g class="rc-eye ${cls}" transform="translate(${x} 56)">
      ${red ? '<ellipse rx="9" ry="9.6" fill="#ff2626" opacity=".28"/>' : ''}<ellipse rx="6.2" ry="6.8" fill="url(#${id(red ? 'er' : 'eg')})"/>
      <g clip-path="url(#${id('ec')})"><g class="rc-pup"><ellipse class="rc-pupe" rx="2.3" ry="5.6" fill="#0d0b10"/></g>
        <circle cx="-2.2" cy="-2.8" r="1.7" fill="#fff"/><circle cx="2" cy="2.4" r=".8" fill="#fff" opacity=".8"/>
        <rect class="rc-lid" x="-8" y="-8" width="16" height="0" fill="${lid}" stroke="${OL}" stroke-width="1.6"/></g>
      <ellipse rx="6.2" ry="6.8" fill="none" stroke="${OL}" stroke-width="2"/></g>`;

  const PHM = `        <path d="M87.5 55 C85 24 139 24 136.5 55" fill="none" stroke="#1f1c24" stroke-width="6.5" stroke-linecap="round"/>
        <path d="M89.5 50 C88 29 136 29 134.5 50" fill="none" stroke="${PH}" stroke-width="1.6" stroke-linecap="round" opacity=".9"/>
        <rect x="80" y="45" width="12" height="21" rx="5.5" fill="${PH}" ${SL}/><rect x="89" y="47" width="5" height="17" rx="2.5" fill="#2a2630"/>
        <rect x="132" y="45" width="12" height="21" rx="5.5" fill="${PH}" ${SL}/><rect x="130" y="47" width="5" height="17" rx="2.5" fill="#2a2630"/>
        <path d="M83 49 v12 M141 49 v12" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".45"/>
        <circle class="rc-phled" cx="86" cy="62" r="1.4" fill="#7dffb0"/>`;
  const whC = k.wh, whS = k.whs ? `stroke="${k.whs}"` : `stroke="${whC}"`;
  const head = `<g class="rc-head">
      <g class="rc-earl"><path d="M91.5 50 L93.5 21 L111 38 Z" fill="${earL}" ${SL}/><path d="M95 45 L96 28 L106.5 38.5 Z" fill="${pat === 'point' ? shade(k.d, 1.3) : k.ear}"/>
        <path d="M97 44 l2 -7 M99.5 43 l2.5 -5" stroke="${pat === 'point' ? '#9b857a' : '#fff'}" stroke-width="1.1" stroke-linecap="round" opacity=".9"/></g>
      <g class="rc-earr"><path d="M113 38 L130.5 21 L132.5 50 Z" fill="${earR}" ${SL}/><path d="M117.5 38.5 L128 28 L129 45 Z" fill="${pat === 'point' || (pat === 'calico') ? shade(earR === k.p2 ? '#6a5a66' : k.d, 1.3) : k.ear}"/>
        <path d="M127 44 l-2 -7 M124.5 43 l-2.5 -5" stroke="${pat === 'point' ? '#9b857a' : '#fff'}" stroke-width="1.1" stroke-linecap="round" opacity=".9"/></g>
      <path d="${HEAD}" fill="url(#${id('hg')})"/>
      <g clip-path="url(#${id('hc')})">${headPat}</g>
      <path d="${HEAD}" fill="none" ${SL}/>
      <path d="M93 69 l-3 3 l4 0 M131 69 l3 3 l-4 0" fill="${k.c}" stroke="none"/>
      <ellipse cx="106.5" cy="67.5" rx="7" ry="5.4" fill="${pat === 'point' ? shade(k.d, 1.2) : k.b}"/><ellipse cx="117.5" cy="67.5" rx="7" ry="5.4" fill="${pat === 'point' ? shade(k.d, 1.2) : k.b}"/>
      <ellipse cx="112" cy="74" rx="5.5" ry="3" fill="${pat === 'point' ? shade(k.d, 1.15) : k.b}"/>
      <g class="rc-eo">${eye(101.5, 'rc-el', lidL)}${eye(122.5, 'rc-er', lidR)}</g>
      <g class="rc-eor" style="display:none">${eye(101.5, 'rc-el', lidL, 1)}${eye(122.5, 'rc-er', lidR, 1)}</g>
      <g class="rc-ec" style="display:none"><path d="M95.5 57 Q101.5 62 107.5 57 M116.5 57 Q122.5 62 128.5 57" fill="none" stroke="${OL}" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M95 56.5 l-2 -1.5 M129 56.5 l2 -1.5" stroke="${OL}" stroke-width="1.5" stroke-linecap="round"/></g>
      <g class="rc-eh" style="display:none"><path d="M95.5 58.5 Q101.5 51.5 107.5 58.5 M116.5 58.5 Q122.5 51.5 128.5 58.5" fill="none" stroke="${OL}" stroke-width="2.6" stroke-linecap="round"/>
        <ellipse cx="97" cy="65" rx="4" ry="2.2" fill="#ff8fa3" opacity=".55"/><ellipse cx="127" cy="65" rx="4" ry="2.2" fill="#ff8fa3" opacity=".55"/></g>
      <g class="rc-mo" style="display:none" transform="translate(112 70.5)"><ellipse class="rc-moe" rx="4.2" ry="4" fill="#5a1726" stroke="${OL}" stroke-width="1.6"/><ellipse class="rc-tongue" cx="0" cy="2.2" rx="2.8" ry="2.2" fill="#ff7b95"/></g>
      <path d="M108.3 62.2 L115.7 62.2 L112 66.4 Z" fill="${k.nose}" stroke="${OL}" stroke-width="1.2" stroke-linejoin="round"/>
      <path class="rc-mouth" d="M112 66.4 L112 68.6 M112 68.6 Q109 72 105.8 69.8 M112 68.6 Q115 72 118.2 69.8" fill="none" stroke="${OL}" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M100 67.5 Q89 64 77 63.5 M100 69.5 Q89 69.5 76.5 71 M101 71.5 Q90 74 79 78 M124 67.5 Q135 64 147 63.5 M124 69.5 Q135 69.5 147.5 71 M123 71.5 Q134 74 145 78" fill="none" ${whS} stroke-width="1.15" stroke-linecap="round" opacity=".9"/>
      <g class="rc-ph">${PHM}</g>
    </g>`;

  if (mini) {
    return `<svg class="rc-mini" viewBox="76 14 72 72" width="44" height="44">${defs}${head}</svg>`;
  }

  const leg = (cls, x0, x1, fill, paw, far) => {
    const m = (x0 + x1) / 2, f = far ? shade(k.c, .8) : fill, pw = far ? shade(pawC, .84) : paw;
    return `<g class="${cls}">
      <path d="M${x0 - 1.5} 86 C${x0 - 2.5} 97 ${x0 + .5} 105 ${x0 + 1.5} 114.5 L${x1 - .8} 114.5 C${x1 - .3} 105 ${x1 + 1.5} 97 ${x1 + 1.2} 86 Z" fill="${f}"/>
      <path d="M${x0 - 1.5} 88 C${x0 - 2.5} 97 ${x0 + .5} 105 ${x0 + 1.5} 114.5 M${x1 + 1.2} 88 C${x1 + 1.5} 97 ${x1 - .3} 105 ${x1 - .8} 114.5" fill="none" stroke="${OL}" stroke-width="2.2" stroke-linecap="round"/>
      ${far ? '' : `<path d="M${x1 - 1.2} 92 C${x1 - .8} 100 ${x1 - 2} 106 ${x1 - 2.4} 112" fill="none" stroke="${k.hi}" stroke-width="1.6" stroke-linecap="round" opacity=".55"/>`}
      <path d="M${x0 + .5} 114 C${x0 - 2.5} 117 ${x0 - 1.5} 122.3 ${m - 1} 122.3 L${m + 3} 122.3 C${x1 + 4.5} 122.3 ${x1 + 4} 116.5 ${x1 - .5} 114 Z" fill="${pw}" stroke="${OL}" stroke-width="2" stroke-linejoin="round"/>
      ${far ? '' : `<path d="M${m - 1.2} 119.2 v3 M${m + 2.6} 119.2 v3" stroke="${OL}" stroke-width="1.1" stroke-linecap="round" opacity=".55"/>`}</g>`;
  };

  return `<svg class="rc-svg" width="140" height="112" viewBox="0 0 ${VB_W} ${VB_H}">${defs}
    <ellipse class="rc-shadow" cx="78" cy="${GROUND + 1}" rx="46" ry="4.5" fill="#000" opacity=".22"/>
    <g class="rc-root">
      ${tail('rc-tailb')}
      ${leg('rc-lf2', 93, 103, legC, pawC, true)}
      <g class="rc-body">
        <path d="${BODY}" fill="url(#${id('bg')})"/>
        <g clip-path="url(#${id('bc')})">${bodyPat}${furTicks}<ellipse cx="78" cy="117" rx="34" ry="7" fill="${pat === 'tux' ? k.b : k.b}" opacity="${pat === 'solid' && lum(k.c) < .3 ? .25 : .55}"/></g>
        <path d="${BODY}" fill="none" ${SL}/>
        <path d="M37 106 C34 93 44 85 56 87 C67 89 71 100 67 110 C64 116 58 118.5 50 118.5 C42 118.5 38 113 37 106 Z" fill="${pat === 'point' ? shade(k.c, .88) : k.c}"/>
        <path d="M51 87.5 C62 87 70 96 68.5 106 C67.5 112 63 116.5 57 118" fill="none" stroke="${OL}" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M47 91 C55 89 62 93 64 100" fill="none" stroke="${k.hi}" stroke-width="1.8" stroke-linecap="round" opacity=".5"/>
        ${pat === 'calico' ? `<path d="M39 96 C42 88 52 86 59 89 C63 96 58 104 49 105 C43 105 39 101 39 96 Z" fill="${k.p1}"/>` : ''}
        ${pat === 'tabby' ? `<path d="M42 95 Q51 89 60 95 M42 103 Q51 98 62 104 M46 111 Q53 107 61 111" fill="none" stroke="${k.d}" stroke-width="3" stroke-linecap="round" opacity=".75"/>` : ''}
        <path d="M48 117 C46 121 50 122.4 56 122.4 L68 122.4 C73 122.4 73.5 118 69 116.5 C63 115.5 54 115.5 48 117 Z" fill="${pawC}" stroke="${OL}" stroke-width="2" stroke-linejoin="round"/>
        <path d="M65 119.5 v2.6 M68.4 119.3 v2.6" stroke="${OL}" stroke-width="1.1" stroke-linecap="round" opacity=".55"/>
        <path d="M99 79 C106 81 111 87 110.5 95 L107 92.5 L107.5 97.5 L103.5 94.5 L102.5 99 L99.5 94 C99 89 98.5 84 99 79 Z" fill="${pat === 'tux' ? k.b : pat === 'point' ? tint(k.c, .3) : pat === 'calico' ? k.b : tint(k.b, .15)}" opacity="${pat === 'solid' && lum(k.c) < .3 ? .35 : .95}"/>
      </g>
      ${leg('rc-lf', 100, 111, legC, pawC, false)}
      ${tail('rc-tailf')}
      <g class="rc-bong" style="display:none"><g transform="translate(126 122) scale(1.12) translate(-123 -122)">
        <path d="M114.5 106 C108.5 111 109 121.6 123 121.6 C137 121.6 137.5 111 131.5 106 L127 102.5 L119 102.5 Z" fill="#bfe9ff" fill-opacity=".55"/>
        <path d="M112.2 112 C110.5 118 113 121 123 121 C133 121 135.5 118 133.8 112 Z" fill="#53c7a2" opacity=".55"/>
        <path d="M114.5 106 C108.5 111 109 121.6 123 121.6 C137 121.6 137.5 111 131.5 106 L127 102.5 L119 102.5 Z" fill="none" stroke="${OL}" stroke-width="1.9" stroke-linejoin="round"/>
        <path d="M119 103 L116.2 80.5 L122.6 80.5 L127 103" fill="#bfe9ff" fill-opacity=".5" stroke="${OL}" stroke-width="1.9" stroke-linejoin="round"/>
        <ellipse cx="119.4" cy="80.5" rx="3.6" ry="1.4" fill="#e8f7ff" stroke="${OL}" stroke-width="1.5"/>
        <path d="M117.5 84 L119.6 100" stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity=".7"/>
        <path d="M128.5 113 L135 105.5" stroke="${OL}" stroke-width="4.2" stroke-linecap="round"/><path d="M128.5 113 L135 105.5" stroke="#bfe9ff" stroke-width="2" stroke-linecap="round"/>
        <path d="M132.2 103.2 L139.6 103.2 L137.2 107.6 L134.6 107.6 Z" fill="#7a8a96" stroke="${OL}" stroke-width="1.5" stroke-linejoin="round"/>
        <ellipse class="rc-ember" cx="135.9" cy="103" rx="2.6" ry="1.1" fill="#ff6a2a"/>
        <circle class="rc-bub" cx="120" cy="118" r="1.3" fill="#fff" opacity=".8"/><circle class="rc-bub" cx="125" cy="117" r="1" fill="#fff" opacity=".8"/><circle class="rc-bub" cx="128" cy="118.5" r="1.1" fill="#fff" opacity=".8"/>
      </g></g>
      ${head}
      <g class="rc-phl" style="display:none">${PHM.replace('rc-phled', 'rc-phled2')}</g>
    </g>
    <g class="rc-smk">${[0, 1, 2, 3, 4, 5, 6].map(() => '<circle r="0" fill="#f1eef6" stroke="#cfc9d8" stroke-width=".8" opacity="0"/>').join('')}</g>
    <g class="rc-zz"><text x="128" y="20" font-family="Comic Sans MS,Segoe Print,cursive" font-weight="700" font-size="15" fill="#cfd8ff">z</text><text x="138" y="8" font-family="Comic Sans MS,Segoe Print,cursive" font-weight="700" font-size="11" fill="#cfd8ff">z</text></g>
  </svg>`;
}

/* ================= накладные наушники для CD-плеера (в духе студийных/винтажных, без логотипов) ================= */
let hpN = 0;
function headphones(color, w) {
  const c = isHex(color) ? color : '#2b2a2e', s = (w || 150) / 150, id = 'rchp' + (++hpN);
  const L = lum(c), cap = L < .3 ? '#b9bcc2' : shade(c, .55), hi = tint(c, .35), lo = shade(c, .55);
  const W = 150, H = 120, cx = [24, 126], cy = 84;
  const r1 = v => Math.round(v * 10) / 10;
  const cups = (fill, r) => cx.map(x => `<ellipse cx="${x}" cy="${cy}" rx="${r1(r * .78)}" ry="${r}" fill="${fill}"/>`).join('');
  const lay = (z, inner) => `<svg class="rc-hpl" width="${r1(W * s)}" height="${r1(H * s)}" viewBox="0 0 ${W} ${H}" style="transform:translateZ(${r1(z * s)}px)">${inner}</svg>`;
  const main = `<defs>
      <linearGradient id="${id}m" x1="0" x2="1"><stop offset="0" stop-color="#8d9199"/><stop offset=".5" stop-color="#f1f2f4"/><stop offset="1" stop-color="#7c8088"/></linearGradient>
      <radialGradient id="${id}c" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="${hi}"/><stop offset=".55" stop-color="${c}"/><stop offset="1" stop-color="${lo}"/></radialGradient>
      <radialGradient id="${id}k" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="${tint(cap, .5)}"/><stop offset="1" stop-color="${shade(cap, .7)}"/></radialGradient></defs>
    <path d="M24 70 C20 22 46 6 75 6 C104 6 130 22 126 70" fill="none" stroke="${OL}" stroke-width="15" stroke-linecap="round"/>
    <path d="M24 70 C20 22 46 6 75 6 C104 6 130 22 126 70" fill="none" stroke="#2a282d" stroke-width="11" stroke-linecap="round"/>
    <path d="M28 52 C28 24 50 11 75 11 C100 11 122 24 122 52" fill="none" stroke="#5a5760" stroke-width="1.2" stroke-dasharray="2.5 2.5"/>
    <path d="M38 30 C50 16 64 12 75 12" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".22"/>
    <path d="M34 40 C40 22 58 16 75 16 C92 16 110 22 116 40" fill="none" stroke="#1a191d" stroke-width="6" stroke-linecap="round"/>
    ${cx.map(x => `<rect x="${x - 3}" y="52" width="6" height="18" rx="2" fill="url(#${id}m)" stroke="${OL}" stroke-width="1.5"/>
      <path d="M${x - 15} 74 Q${x - 15} 62 ${x} 62 Q${x + 15} 62 ${x + 15} 74" fill="none" stroke="url(#${id}m)" stroke-width="4"/>
      <path d="M${x - 15} 74 Q${x - 15} 62 ${x} 62 Q${x + 15} 62 ${x + 15} 74" fill="none" stroke="${OL}" stroke-width="1.2" opacity=".6"/>`).join('')}
    ${cx.map(x => `<ellipse cx="${x}" cy="${cy}" rx="21" ry="26" fill="#19181c" stroke="${OL}" stroke-width="2"/>
      <ellipse cx="${x}" cy="${cy}" rx="17.5" ry="22.5" fill="url(#${id}c)" stroke="${OL}" stroke-width="1.5"/>
      <ellipse cx="${x}" cy="${cy}" rx="10" ry="13" fill="url(#${id}k)" stroke="${OL}" stroke-width="1.2"/>
      <ellipse cx="${x}" cy="${cy}" rx="5.5" ry="7.5" fill="none" stroke="#fff" stroke-width=".8" opacity=".35"/>
      <path d="M${x - 9} ${cy - 13} Q${x - 4} ${cy - 18} ${x + 3} ${cy - 17}" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".4"/>`).join('')}
    <path d="M24 110 Q24 119 38 119 L60 119" fill="none" stroke="#1a191d" stroke-width="2.6" stroke-linecap="round"/><path d="M60 119 l8 0" stroke="url(#${id}m)" stroke-width="3.4" stroke-linecap="round"/>`;
  return `<div class="rc-hp" style="width:${r1(W * s)}px;height:${r1(H * s)}px">${lay(-9, cups('#0f0e11', 26))}${lay(-4.5, cups('#1e1d22', 26))}${lay(0, main)}</div>`;
}

/* ================= клубок ================= */
// клубок: обычный розовый или с картинкой (своё фото / обложка того, что играет)
const YARN = 'M-9 -5 Q0 -11 9 -5 M-10 1 Q0 -6 10 1 M-8 6 Q0 1 8 6 M-4 -10 Q-9 0 -4 10 M3 -10 Q8 0 3 10';
let toyN = 0;
function toySvg(src) {
  const id = 'rcty' + (++toyN), img = src ? `<clipPath id="${id}"><circle r="11"/></clipPath><image class="rc-tyimg" href="${String(src).replace(/"/g, '&quot;')}" x="-11" y="-11" width="22" height="22" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"/>` : '';
  return `<svg width="32" height="32" viewBox="-13 -13 26 26"><g class="rc-yarn"><circle r="11" fill="#e94b7a"/>${img}
    <path d="${YARN}" fill="none" stroke="${src ? '#fff' : '#ffb0c6'}" stroke-width="${src ? 1 : 1.4}" opacity="${src ? .45 : 1}"/>
    <circle r="11" fill="none" stroke="${OL}" stroke-width="2"/>${src ? '<path d="M-6 -7 Q-2 -10 3 -9" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".5"/>' : ''}</g></svg>`;
}
function curTrackId() { try { return typeof st !== 'undefined' && st && st.id ? String(st.id) : ''; } catch (e) { return ''; } }
function toySrc() {
  const s = C.host && C.host.state(), v = s && s.catToy;
  if (!v) return '';
  const b = typeof BASE === 'string' ? BASE : '';
  if (v === 'np') { const id = curTrackId(); return id ? `${b}/cover/${encodeURIComponent(id)}` : ''; }
  return typeof v === 'string' && /^\/room\/photo\/[\w.-]+$/.test(v) ? b + v : '';
}

/* ================= позы ================= */
const BASE = { by: 0, bs: 1, br: 0, hx: 0, hy: 0, hr: 0, lf: 0, lf2: 0, lt: 1, lt2: 1, e1: 0, e2: 0, ta: -2.25, tc: .19, tw: .12, tf: 1.7, eo: 1, pu: 1, mo: 0, tg: 0 };
const KEYS = Object.keys(BASE);

const C = {
  host: null, el: null, svg: null, q: {}, coat: '', col: '', pre: 'rc' + Math.random().toString(36).slice(2, 7),
  x: 0, y: 0, z: 0, face: 1, spot: 'home', act: 'sit', at: 0, ad: 0, until: 0, jump: null, ride: 0,
  t: 0, nod: 0, ph: 0, phT: 0, quiet: 0, blink: 2, earT: 3, eyes: 'o', pet: 0, petAcc: 0, petLast: 0, purrT: 0, pokes: [],
  P: Object.assign({}, BASE), T: Object.assign({}, BASE), rate: 9, look: [0, 0], ptr: null, frameAcc: 0, toy: null, extAct: null, bounce: 0
};
const SPOTS = {}; // внешние точки: RoomCat.addSpot(id, {pos, act, onBat})

function setAct(name, d, extra) {
  C.act = name; C.at = 0; C.ad = d || 0;
  C.extAct = extra || null;
}

// цели позы по текущему действию
function poseTargets(dt) {
  const T = C.T, H = C.host, playing = H && H.playing();
  Object.assign(T, BASE);
  C.rate = 9;
  const k = C.ad ? clamp(C.at / C.ad, 0, 1) : 0, t = C.t;
  let eyes = 'o';
  switch (C.act) {
    case 'sit': break;
    case 'listen':
      T.eo = .62; T.pu = .9; T.tw = .22; T.tf = 2.2; T.ta = -2.05; break;
    case 'sleep':
      Object.assign(T, { by: 8.5, bs: .84, hx: 5, hy: 22, hr: 12, lf: -84, lt: .62, lf2: -80, lt2: .55, ta: .42, tc: -.075, tw: .025, tf: .5, e1: 8, e2: -6 });
      if (!lowfx()) T.bs += Math.sin(t * 1.9) * .025;
      eyes = 'c'; C.rate = 3.5; break;
    case 'wake':
      T.e1 = -16; T.e2 = 16; T.pu = 2.2; T.by = -4 * bump(k, 0, .4); T.ta = -1.7; T.tw = .04; C.rate = 16; break;
    case 'stretch': {
      const e = ease(clamp(k / .3, 0, 1)) * (1 - ease(clamp((k - .7) / .3, 0, 1)));
      Object.assign(T, { by: 3 * e, br: 11 * e, lf: -62 * e, lf2: -56 * e, lt: 1 + .12 * e, lt2: 1 + .12 * e, hx: 9 * e, hy: 12 * e, hr: 10 * e, ta: lerp(-2.25, -1.55, e), tc: lerp(.19, .03, e), tw: .03 });
      T.mo = bump(k, .32, .68); if (T.mo > .2) eyes = 'c';
      C.rate = 7; break;
    }
    case 'yawn':
      T.mo = bump(k, .1, .9); T.hr = -9 * T.mo; T.hy = -2 * T.mo; if (T.mo > .25) eyes = 'c'; T.e1 = 6 * T.mo; T.e2 = -6 * T.mo; break;
    case 'groom': {
      const lick = k < .55, w = Math.sin(C.at * (lick ? 13 : 7));
      if (lick) { Object.assign(T, { lf: -122 + w * 7, lt: .88, hr: 16 + w * 3, hx: 1, hy: 4, mo: .32, tg: 1, eo: .25 }); }
      else { Object.assign(T, { lf: -138 + w * 16, lt: .92, hr: -4 + w * 9, hx: -1, hy: 1, eo: .15 }); eyes = 'c'; }
      T.tw = .05; C.rate = 14; break;
    }
    case 'bat': {
      const cyc = (C.at % .75) / .75, sw = cyc < .25 ? ease(cyc / .25) : 1 - ease((cyc - .25) / .5);
      Object.assign(T, { by: 3, lf: -72 * sw, lt: 1.05, hx: 4, hy: 4, hr: 7, pu: 2.1, e1: -7, e2: 7, tw: .03, tf: 7, ta: -2.6, tc: .1 });
      C.rate = 24; break;
    }
    case 'watch':
      Object.assign(T, { by: 2, hx: 4, hy: 2, hr: -4 + Math.sin(C.at * 2.3) * 4, pu: 2, e1: -8, e2: 8, tw: .05, tf: 6, ta: -2.5, tc: .12 });
      if (C.extAct && C.extAct.bat && C.at % 3 < .6) { T.lf = -80 * bump((C.at % 3) / .6, 0, 1); C.rate = 20; }
      break;
    case 'pet':
      Object.assign(T, { hr: -13, hx: -2, hy: -2, ta: -1.62, tc: .02, tw: .03, tf: 9, e1: 7, e2: -7 }); eyes = 'h';
      C.rate = 10; break;
    case 'meow':
      T.mo = bump(k, .05, .85) * .85; T.hr = -10 * T.mo; T.e1 = -6; T.e2 = 6; C.rate = 16; break;
    case 'annoyed':
      Object.assign(T, { e1: 22, e2: -22, ta: -2.9, tw: .35, tf: 8, pu: .55, eo: .55, hr: 4 }); C.rate = 14; break;
    case 'phones': {
      const kk = C.phT ? k : 1 - k; // надевает: пол → голова; снимает: голова → пол
      const up = ease(clamp(kk / .45, 0, 1)), back = k > .85 ? (1 - k) / .15 : 1;
      T.lf = -150 * up * back; T.lt = lerp(1, .95, up);
      T.hy = -1 * up; T.hr = -6 * up; C.rate = 14; break;
    }
    case 'bong': { // достал мини-бонг → затяжка → задержал → выдохнул → спрятал
      const a = C.at, reach = ease(clamp(a / .6, 0, 1)) * (1 - ease(clamp((a - 5.2) / .6, 0, 1)));
      const lean = ease(clamp((a - .5) / .5, 0, 1)) * (1 - ease(clamp((a - 2.6) / .4, 0, 1)));
      const up = ease(clamp((a - 2.6) / .4, 0, 1)) * (1 - ease(clamp((a - 5) / .6, 0, 1)));
      T.lf = -40 * reach; T.lt = 1 - .18 * reach;
      T.hx = 4 * lean; T.hy = 5 * lean - 2 * up; T.hr = 12 * lean - 13 * up;
      T.eo = lerp(1, .34, Math.max(lean, up)); T.pu = .7; T.e1 = 5 * lean; T.e2 = -5 * lean;
      T.mo = a > 3.2 && a < 5 ? .42 * bump((a - 3.2) / 1.8, 0, 1) + .12 : 0;
      T.tw = .05; T.tf = 1.2; C.rate = 10; break;
    }
    case 'jump': break;
  }
  // нос в такт музыке (кроме сна)
  if (playing && C.act !== 'sleep' && C.ph > .5) { T.hr += C.nod * 11; T.hy += C.nod * 2.5; }
  // мурчание / прыжок
  if (C.jump) {
    const j = C.jump, jk = j.t;
    if (jk < j.c) { const e = jk / j.c; T.by = 5 * e; T.lf = -12 * e; T.hr = 6 * e; T.ta = -2.6; }
    else if (jk < 1) { T.by = -2; T.lf = -42; T.lf2 = -36; T.lt = 1.12; T.lt2 = 1.12; T.ta = -2.8; T.tc = .05; T.tw = 0; T.e1 = -10; T.e2 = 10; C.rate = 18; }
  }
  if (C.bounce > 0) { T.by += 4 * C.bounce; T.bs -= .07 * C.bounce; }
  C.eyes = eyes;
}

/* ================= вывод в SVG ================= */
const fx = v => (Math.round(v * 10) / 10);
// запись атрибута/стиля только при изменении — меньше работы для браузера
const sa = (el, n, v) => { const c = el.__rc || (el.__rc = {}); if (c[n] !== v) { c[n] = v; el.setAttribute(n, v); } };
const sd = (el, v) => { if (el.__rcd !== v) { el.__rcd = v; el.style.display = v; } };
function tailPath(base, a0, curl, amp, freq, low) {
  const N = 9, L = 6.7, pts = [base];
  let a = a0, x = base[0], y = base[1];
  for (let i = 0; i < N; i++) {
    a += curl + (i >= N - 3 && a0 < -1.3 ? .2 : 0) + (low ? 0 : Math.sin(C.t * freq - i * .55) * amp * (.35 + i / N));
    x += Math.cos(a) * L; y += Math.sin(a) * L;
    if (y > GROUND - 4) y = GROUND - 4; // хвост лежит на полу, а не проходит сквозь него
    pts.push([x, y]);
  }
  let d = `M${fx(pts[0][0])} ${fx(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    d += ` Q${fx(pts[i][0])} ${fx(pts[i][1])} ${fx(mx)} ${fx(my)}`;
  }
  const last = pts[pts.length - 1], pre = pts[pts.length - 3];
  d += ` L${fx(last[0])} ${fx(last[1])}`;
  return { d, tip: `M${fx(pre[0])} ${fx(pre[1])} L${fx((pre[0] + last[0]) / 2 + (last[0] - pre[0]) * .25)} ${fx((pre[1] + last[1]) / 2 + (last[1] - pre[1]) * .25)} L${fx(last[0])} ${fx(last[1])}` };
}
function tailPts(base, a0, curl, amp, freq, low, out) {
  const N = 9, L = 6.7; out.length = 0; out.push([base[0], base[1]]);
  let a = a0, x = base[0], y = base[1];
  for (let i = 0; i < N; i++) {
    a += curl + (i >= N - 3 && a0 < -1.3 ? .2 : 0) + (low ? 0 : Math.sin(C.t * freq - i * .55) * amp * (.35 + i / N));
    x += Math.cos(a) * L; y += Math.sin(a) * L; if (y > GROUND - 4) y = GROUND - 4;
    out.push([x, y]);
  }
  return out;
}
function draw() {
  const q = C.q, P = C.P; if (!q.root) return;
  const by = P.by;
  const jit = C.act === 'pet' && !lowfx() ? Math.sin(C.t * 60) * .35 : 0;
  sa(q.root, 'transform', `translate(${fx(jit)} 0) rotate(${fx(P.br)} 40 120)`);
  sa(q.body, 'transform', `translate(0 ${fx(by)}) translate(0 120) scale(1 ${fx(P.bs)}) translate(0 -120)`);
  const legT = (a, l, px) => `translate(0 ${fx(by * .7)}) rotate(${fx(a)} ${px} 91) translate(${px} 91) scale(1 ${fx(l)}) translate(${-px} -91)`;
  sa(q.lf, 'transform', legT(P.lf, P.lt, 105));
  sa(q.lf2, 'transform', legT(P.lf2, P.lt2, 98));
  // лапа у мордочки (умывается, надевает наушники) должна быть перед головой
  const pawUp = P.lf < -95;
  if (pawUp !== q.pawUp) { q.pawUp = pawUp; if (pawUp) q.root.appendChild(q.lf); else q.root.insertBefore(q.lf, q.tailf); }
  sa(q.head, 'transform', `translate(${fx(P.hx)} ${fx(P.hy + by * .8)}) rotate(${fx(P.hr)} 106 78)`);
  sa(q.earl, 'transform', `rotate(${fx(P.e1)} 100 44)`);
  sa(q.earr, 'transform', `rotate(${fx(P.e2)} 124 43)`);
  // хвост: во сне обвивает лапы спереди
  const front = C.act === 'sleep' && C.P.ta > -.5;
  const tp = tailPath([40, 100 + by * (front ? 1.05 : .9)], P.ta, P.tc, P.tw, P.tf, lowfx());
  const tg = front ? q.tailf : q.tailb, other = front ? q.tailb : q.tailf;
  sd(tg, ''); sd(other, 'none');
  const tps = front ? q.tpf : q.tpb;
  for (const p of tps.a) sa(p, 'd', tp.d);
  if (tps.tip) sa(tps.tip, 'd', tp.tip);
  // глаза
  const ey = C.eyes, red = redEyes(), eyk = ey + (red ? 'r' : '');
  if (eyk !== q.eyesShown) { q.eyesShown = eyk; sd(q.eo, ey === 'o' && !red ? '' : 'none'); sd(q.eor, ey === 'o' && red ? '' : 'none'); sd(q.ec, ey === 'c' ? '' : 'none'); sd(q.eh, ey === 'h' ? '' : 'none'); }
  if (ey === 'o') {
    let open = P.eo; if (C.blink < .14) open = Math.min(open, Math.abs(C.blink - .07) / .07);
    const h = fx((1 - clamp(open, 0, 1)) * 14.5);
    for (const l of q.lids) sa(l, 'height', h);
    const lx = fx(C.look[0]), ly = fx(C.look[1]);
    for (const p of q.pups) sa(p, 'transform', `translate(${lx} ${ly}) scale(${fx(clamp(P.pu, .45, 2.3))} 1)`);
  }
  // рот
  const mo = P.mo > .04;
  sd(q.mo, mo ? '' : 'none'); sd(q.mouth, mo && P.mo > .2 ? 'none' : '');
  if (mo) { sa(q.moe, 'ry', fx(1.2 + 5 * P.mo)); sa(q.moe, 'rx', fx(3 + 1.6 * P.mo)); sa(q.tongue, 'cy', fx(1 + 3 * P.mo + P.tg * 2.5)); sd(q.tongue, P.tg > .3 || P.mo > .35 ? '' : 'none'); }
  // наушники: ph=1 на голове, ph=0 висят на шее
  const ph = clamp(C.ph, 0, 1), onHead = ph > .995;
  const phShow = !onHead && ph > .02;
  sd(q.ph, onHead ? '' : 'none'); sd(q.phl, phShow ? '' : 'none');
  sd(q.phled, C.phT && onHead ? '' : 'none');
  if (phShow) {
    // в тишине наушников нет; кот достаёт их «из воздуха» над головой и надевает, снимая — они тают в лапе
    const v = phPop(ph), hx0 = P.hx, hy0 = P.hy + by * .8;
    sa(q.phl, 'transform', `translate(${fx(hx0)} ${fx(hy0 - v.lift)}) rotate(${fx(P.hr)} 112 45) translate(112 45) scale(${fx(v.s)}) translate(-112 -45)`);
    sa(q.phl, 'opacity', fx(v.o));
  }
  sd(q.zz, C.act === 'sleep' && !lowfx() ? '' : 'none');
  const bg = bongView();
  sd(q.bong, bg.vis ? '' : 'none');
  if (bg.vis) {
    sa(q.bong, 'transform', `translate(0 ${fx(bg.dy)})`); sa(q.bong, 'opacity', fx(bg.al));
    sa(q.ember, 'opacity', fx(bg.ember)); for (let i = 0; i < q.bubs.length; i++) sa(q.bubs[i], 'cy', fx(bg.bub[i]));
  }
  const sm = smokeView();
  for (let i = 0; i < q.smk.length; i++) { const p = sm[i]; sa(q.smk[i], 'opacity', p ? fx(p.o) : 0); if (p) { sa(q.smk[i], 'cx', fx(p.x)); sa(q.smk[i], 'cy', fx(p.y)); sa(q.smk[i], 'r', fx(p.r)); } }
  sa(q.shadow, 'rx', fx(C.jump && C.jump.t > C.jump.c && C.jump.t < 1 ? 30 : C.act === 'sleep' ? 52 : 46));
}
function place() {
  if (!C.el) return;
  const t = `translate3d(${fx(C.x - 70)}px,${fx(C.y - 106.75)}px,${fx(C.z)}px)`;
  if (C.el.__t !== t) { C.el.__t = t; C.el.style.transform = t; }
  if (C.svg && C.svg.__f !== C.face) { C.svg.__f = C.face; C.svg.style.transform = `scaleX(${C.face})`; }
  if (C.el.__m !== C.act) { C.el.__m = C.act; C.el.dataset.mode = C.act; }
}

/* ================= звуки кота ================= */
// Пока играет музыка, кот молчит: звук не создаётся и никуда не откладывается.
// В тишине — не больше одного звука за раз (мурчание ~1,6 с), лишние просто пропускаются.
let sfxUntil = 0;
const SFX_LEN = { purr: 1700, meow: 700, click: 120, thud: 250 };
function catSfx(k) {
  try {
    if (!C.host || C.host.playing() || document.hidden) return;
    const now = performance.now();
    if (now < sfxUntil) return;
    sfxUntil = now + (SFX_LEN[k] || 600);
    C.host.sfx(k);
  } catch (e) {}
}

/* ================= перемещения ================= */
// место на полке без фигурок и альбомов (модуль предметов room-items.js кладёт свои вещи туда же)
function shelfFree() {
  const S = Array.isArray(window.RoomSurfaces) ? window.RoomSurfaces : [];
  let items = []; try { if (window.RoomItems && RoomItems.list) items = RoomItems.list().filter(b => b && b.st === 'ok'); } catch (e) {}
  for (const id of ['shelf0', 'shelf1']) {
    const s = S.find(o => o && o.id === id); if (!s) continue;
    const left = s.x + (s.used || 0) + 64, z = Math.min(80, ((s.z0 || 0) + (s.z1 || 120)) / 2);
    for (let x = s.x + s.w - 66; x >= left; x -= 18) {
      if (!items.some(b => b.s === id && Math.abs(b.x - x) < 98)) return [x, s.y, z];
    }
  }
  return null;
}
function spotPos(name) {
  if (name === 'shelf') {
    const f = shelfFree(); if (f) return f;
    if (Array.isArray(window.RoomSurfaces) && window.RoomItems) return null; // полки заняты — кот туда не пойдёт
  }
  if (SPOTS[name]) { try { const p = SPOTS[name].pos(); if (p) return Array.isArray(p) ? p : [p.x, p.y, p.z]; } catch (e) {} return null; }
  try { return C.host.spot(name); } catch (e) { return null; }
}
function goTo(spot, after, opt) {
  const to = spot === '@toy' && C.toy ? [C.toy.x - 50 * C.face, C.toy.y, C.toy.z] : spotPos(spot);
  if (!to) return false;
  const dist = Math.hypot(to[0] - C.x, to[1] - C.y);
  if (dist < 8) { C.spot = spot; startAfter(after); return true; }
  const hop = opt && opt.hop;
  C.jump = { fromPl: C.spot === 'player', from: [C.x, C.y, C.z], to, t: 0, c: lowfx() ? 0 : .22, d: lowfx() ? .01 : clamp(.45 + dist / 900, .5, 1.05) * (hop ? .7 : 1), h: hop ? 26 : clamp(60 + dist * .18, 70, 190), spot, after };
  C.face = to[0] >= C.x ? 1 : -1;
  setAct('jump');
  return true;
}
function startAfter(a) {
  if (!a) { setAct('sit'); return; }
  if (typeof a === 'string') a = { act: a };
  setAct(a.act, a.d || 0, a.ext);
  if (a.face) C.face = a.face;
  C.until = performance.now() + (a.hold || rnd(6000, 11000));
}

/* ================= клубок ================= */
function toyMount() {
  const H = C.host; if (!H || !C.el || !C.el.parentNode) return;
  let r = null; try { r = H.toyRange && H.toyRange(); } catch (e) {}
  if (!r) { if (C.toy && C.toy.el) C.toy.el.remove(); C.toy = null; return; }
  const old = C.toy;
  if (old && old.el) old.el.remove();
  const el = document.createElement('div'); el.className = 'rc-toy'; el.innerHTML = toySvg(C.toySrc = toySrc()); el.title = trR('Клубок');
  C.el.parentNode.appendChild(el);
  C.toy = { el, x0: r[0], x1: r[1], y: r[2], z: r[3], x: old ? clamp(old.x, r[0], r[1]) : r[0] + (r[1] - r[0]) * .7, vx: 0, rot: old ? old.rot : 0 };
  el.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); toyKick(Math.random() < .5 ? -1 : 1, rnd(260, 420)); if (C.act !== 'sleep' && Math.random() < .8) C.until = 0, C.wantToy = 1; });
  toyPlace();
  if (G3.ready) { toy3(); hideDom(true); }
}
function toyKick(dir, v) { if (!C.toy) return; C.toy.vx = dir * v; try { catSfx('click'); } catch (e) {} }
function toyStep(dt) {
  const y = C.toy; if (!y) return;
  if (Math.abs(y.vx) > 1) {
    y.x += y.vx * dt; y.vx *= Math.exp(-dt * 1.6);
    if (y.x < y.x0) { y.x = y.x0; y.vx = Math.abs(y.vx) * .6; }
    if (y.x > y.x1) { y.x = y.x1; y.vx = -Math.abs(y.vx) * .6; }
    y.rot += y.vx * dt * 4.4;
    toyPlace(); if (G3.ready) place3toy();
  }
}
function toyPlace() { const y = C.toy; if (!y) return; y.el.style.transform = `translate3d(${fx(y.x - 16)}px,${fx(y.y - 32)}px,${fx(y.z)}px)`; const g = y.el.querySelector('.rc-yarn'); if (g) g.setAttribute('transform', `rotate(${fx(y.rot)})`); }

/* ================= решения ================= */
function extSpots() {
  const out = [];
  for (const id in SPOTS) { const p = spotPos(id); if (p) out.push(id); }
  // стол с аквариумом (модуль room-desk.js), если он есть
  try { if (window.RoomDesk && typeof RoomDesk.fishSpot === 'function' && !SPOTS.aquarium) { const f = RoomDesk.fishSpot(); if (f) { SPOTS.aquarium = { pos: () => { const p = RoomDesk.fishSpot(); return p && (Array.isArray(p) ? p : [p.x, p.y, p.z]); }, act: 'watch', bat: true }; out.push('aquarium'); } } } catch (e) {}
  return out;
}
function decide(now) {
  const H = C.host, playing = H.playing(), kind = H.kind ? H.kind() : 'vinyl', r = Math.random();
  C.until = now + rnd(7000, 14000);
  const ext = extSpots();
  if (C.wantToy && C.toy) { C.wantToy = 0; return chaseToy(); }
  if (playing) {
    if (C.spot !== 'player' && r < .3 && now > (C.offPl || 0) && kind !== 'cd') return goTo('player', kind === 'vinyl' ? 'listen' : 'listen');
    if (C.spot === 'player' && r < .45) return goTo('home', 'listen');
    if (r < .52) return setAct('groom', 5);
    if (r < .58) return setAct('stretch', 3.2);
    if (r < .68 && C.toy && C.spot === 'home') return chaseToy();
    if (r < .8 && ext.length) { const id = pick(ext); return goTo(id, { act: SPOTS[id].act === 'sleep' ? 'listen' : 'watch', ext: SPOTS[id] }); }
    if (r < .9 && C.spot !== 'shelf') return goTo('shelf', 'listen');
    return setAct('listen');
  }
  // тишина
  if (C.quiet > 25 && C.act !== 'sleep') {
    const beds = ['home', 'shelf'].concat(ext.filter(id => SPOTS[id].act === 'sleep'));
    const b = C.spot === 'player' || r < .3 ? pick(beds) : C.spot;
    if (b !== C.spot) return goTo(b, { act: 'sleep', hold: rnd(15000, 30000) });
    setAct('yawn', 2.2); C.after = { act: 'sleep', hold: rnd(15000, 30000) }; return;
  }
  if (C.act === 'sleep') { if (r < .25) { setAct('stretch', 3.2); C.after = 'sit'; } else C.until = now + rnd(12000, 25000); return; }
  if (r < .25) return setAct('groom', 5);
  if (r < .35) return setAct('stretch', 3.2);
  if (r < .5 && C.toy && C.spot === 'home') return chaseToy();
  if (r < .66 && ext.length) { const id = pick(ext); return goTo(id, { act: SPOTS[id].act === 'sleep' ? 'sleep' : 'watch', ext: SPOTS[id] }); }
  if (r < .78) return goTo(C.spot === 'shelf' ? 'home' : 'shelf', 'sit');
  if (r < .84) return setAct('yawn', 2.2);
  setAct('sit');
}
function chaseToy() {
  const y = C.toy; if (!y) return setAct('sit');
  if (C.spot !== 'home') return goTo('home', 'sit');
  const dx = y.x - C.x;
  C.face = dx >= 0 ? 1 : -1;
  if (Math.abs(dx) > 60) { C.jump = { from: [C.x, C.y, C.z], to: [y.x - 46 * C.face, y.y, y.z], t: 0, c: lowfx() ? 0 : .18, d: lowfx() ? .01 : .45, h: 24, spot: 'home', after: { act: 'bat', d: 1.6, hold: 1800 } }; setAct('jump'); }
  else { setAct('bat', 1.6); C.until = performance.now() + 1800; }
  C.batKick = 0;
}

/* ================= главный шаг ================= */
function step(dt, now) {
  if (!C.el || C.el.hidden || !C.host) return;
  const H = C.host;
  C.t += dt; C.at += dt;
  smokeStep(dt);
  const playing = !!H.playing();
  C.quiet = playing ? 0 : C.quiet + dt;
  toyStep(dt);
  if (C.toy && (C.toyChk = (C.toyChk || 0) + dt) > 1) { C.toyChk = 0; const s = toySrc(); if (s !== C.toySrc) { C.toySrc = s; const g = C.toy.el.querySelector('.rc-yarn'); const r = g && g.getAttribute('transform'); C.toy.el.innerHTML = toySvg(s); const g2 = C.toy.el.querySelector('.rc-yarn'); if (g2 && r) g2.setAttribute('transform', r); if (G3.ready) toy3(); } }

  // наушники: в тишине лежат рядом с котом; заиграла музыка — надевает лапой, стихла — снимает и кладёт рядом
  const wantPh = playing ? 1 : 0;
  if (wantPh !== C.phT && !C.jump && C.act !== 'phones' && C.act !== 'wake' && C.act !== 'bong') {
    C.phFrom = C.ph; C.phT = wantPh;
    if (C.act === 'sleep') { if (wantPh) { setAct('wake', .7); C.after = { act: 'phones', d: .9 }; } else C.ph = 0; }
    else { setAct('phones', .9); C.after = wantPh ? 'listen' : 'sit'; C.until = now + rnd(5000, 9000); }
  }
  if (C.act === 'phones') { const k = clamp(C.at / .9, 0, 1), m = ease(clamp((C.phT ? k - .3 : .7 - k) / .45, 0, 1)); C.ph = C.phT ? m : m; }
  else if (C.act !== 'wake') C.ph = C.phT;

  // на крутящийся CD не садится; если диск запустился под ним — спрыгивает (на виниле катается вместе с пластинкой)
  if (C.spot === 'player' && !C.jump && C.act !== 'bong' && (H.kind ? H.kind() : '') === 'cd') {
    let spin = playing; try { const rd = H.ride && H.ride(); if (rd && rd.spinning) spin = true; } catch (e) {}
    if (spin) { C.offPl = now + 30000; C.after = null; goTo('home', { act: playing ? 'listen' : 'sit', hold: rnd(6000, 9000) }) || goTo('shelf', 'sit'); }
  }
  // кивает в такт
  if (playing && H.beat()) C.nod = 1;
  C.nod = Math.max(0, C.nod - dt * 5);
  C.bounce = Math.max(0, C.bounce - dt * 4);

  // прыжок: присел → полёт по дуге → приземлился
  if (C.jump) {
    const j = C.jump; j.t += dt / (j.c + j.d) * (j.c + j.d > 0 ? 1 : 1);
    const fk = j.c > 0 ? clamp((j.t * (j.c + j.d) - j.c) / j.d, 0, 1) : clamp(j.t, 0, 1);
    j.t = Math.min(j.t, 1);
    const kk = clamp(j.t * (j.c + j.d) / (j.c + j.d), 0, 1); void kk;
    if (j.t * (j.c + j.d) >= j.c) {
      const e = ease(fk);
      C.x = lerp(j.from[0], j.to[0], e); C.z = lerp(j.from[2], j.to[2], e);
      C.y = lerp(j.from[1], j.to[1], e) - Math.sin(Math.PI * fk) * j.h;
    }
    j.c = j.c / (j.c + j.d) || 0; j.d = 1 - j.c; // нормируем один раз
    if (fk >= 1) {
      C.jump = null; C.spot = j.spot; C.bounce = lowfx() ? 0 : 1; C.rectDirty = 1; C.ride = 0; C.rideSeq = (C.rideSeq || 0) + 1;
      try { catSfx('thud'); } catch (e) {}
      startAfter(j.after);
    }
  }

  // катается на пластинке
  if (!C.jump && C.spot === 'player') {
    let rd = null; try { rd = H.ride && H.ride(); } catch (e) {}
    const c0 = spotPos('player');
    if (rd && c0) {
      // если уголок отдаёт угол пластинки (rd.ang, радианы) — кот едет ровно вместе с ней
      if (typeof rd.ang === 'number' && isFinite(rd.ang)) { if (C.rideOff === undefined || C.rideAng0 !== C.rideSeq) { C.rideOff = C.ride - rd.ang; C.rideAng0 = C.rideSeq; } C.ride = rd.ang + C.rideOff; }
      else if (rd.spinning !== undefined ? rd.spinning : playing) C.ride += dt * Math.PI * 2 * (rd.rps || .55);
      C.x = rd.c[0] + Math.cos(C.ride) * rd.R; C.z = rd.c[2] + Math.sin(C.ride) * rd.R; C.y = rd.c[1];
      C.face = Math.sin(C.ride) > 0 ? -1 : 1;
    } else if (c0) { C.x = c0[0]; C.y = c0[1]; C.z = c0[2]; }
  } else if (!C.jump && SPOTS[C.spot]) {
    const p = spotPos(C.spot); if (p) { C.x = p[0]; C.y = p[1]; C.z = p[2]; } else goTo('home', 'sit');
  }

  // действия с длительностью
  if (C.ad && C.at >= C.ad && !C.jump) {
    const a = C.after; C.after = null;
    if (C.act === 'wake' && C.wakeFor) { C.wakeFor = 0; }
    if (a) startAfter(a); else setAct(playing ? 'listen' : 'sit');
  }
  // лапа по клубку
  if (C.act === 'bat' && C.toy) {
    const cyc = (C.at % .75) / .75;
    if (cyc > .2 && cyc < .3 && C.batKick !== Math.floor(C.at / .75)) {
      C.batKick = Math.floor(C.at / .75);
      if (Math.abs(C.toy.x - (C.x + 46 * C.face)) < 40) toyKick(C.face, rnd(150, 380));
    }
  }
  if (C.act === 'watch' && C.extAct && C.extAct.onBat && C.at % 3 < dt * 1.5 && C.at > 1) { try { C.extAct.onBat(C.face); } catch (e) {} }
  // гладят: мурчит, пока водят мышкой
  if (C.act === 'pet') {
    if (now - C.petLast > 900) { setAct(playing ? 'listen' : 'sit'); C.until = now + rnd(5000, 9000); }
    else if (now - C.purrT > 1700) { C.purrT = now; try { catSfx('purr'); } catch (e) {} }
  }
  // решает, что делать дальше
  if (!C.jump && now > C.until && !C.ad && C.act !== 'pet') decide(now);

  // моргание, подёргивание ушами, взгляд за курсором
  C.blink -= dt; if (C.blink < 0) C.blink = rnd(2.5, 6);
  C.earT -= dt;
  if (C.earT < 0) { C.earT = rnd(3, 9); if (C.act !== 'sleep' || Math.random() < .4) C.earFlick = { t: 0, s: Math.random() < .5 ? 1 : 2 }; }
  lookStep(dt);

  // поза
  poseTargets(dt);
  if (C.earFlick) { const f = C.earFlick; f.t += dt; const v = bump(f.t, 0, .22) * 14; if (f.s === 1) C.T.e1 -= v; else C.T.e2 += v; if (f.t > .22) C.earFlick = null; }
  const a = lowfx() ? 1 : 1 - Math.exp(-dt * C.rate);
  for (const k of KEYS) C.P[k] = lerp(C.P[k], C.T[k], a);

  // части кота перерисовываем 30 раз в секунду (на слабом компьютере 15), это незаметно глазу
  C.frameAcc += dt;
  // в WebGL проигрыватель остаётся HTML-слоем поверх холста, поэтому на нём (и в прыжке на него/с него) кот рисуется в HTML
  const gl = G3.ready && !onPl();
  if (G3.ready) setDomCat(!gl);
  if (C.frameAcc < (lowfx() ? 1 / 15 : 1 / 30) - .002) { if (gl) place3d(); else place(); return; }
  C.frameAcc = 0;
  if (gl) { draw3d(); place3d(); return; }
  draw(); place();
}
function lookStep(dt) {
  let tx = 0, ty = 0;
  if (C.ptr && C.svg && !lowfx() && performance.now() - C.ptr.t < 4000) {
    // положение на экране читаем редко (после прыжка/смены места), чтобы не заставлять браузер пересчитывать всю сцену
    if (!C.rect || C.rectDirty) { C.rectDirty = 0; C.rect = C.svg.getBoundingClientRect(); }
    const r = C.rect;
    if (r.width) {
      const ex = r.left + r.width * (C.face > 0 ? 112 / VB_W : 1 - 112 / VB_W), ey = r.top + r.height * 56 / VB_H;
      const dx = (C.ptr.x - ex) * C.face, dy = C.ptr.y - ey, d = Math.hypot(dx, dy) || 1;
      const m = Math.min(1, d / 120) * 1.9;
      tx = dx / d * m; ty = dy / d * m * .8;
    }
  } else if (C.act === 'watch') tx = 1.6;
  const a = 1 - Math.exp(-dt * 10);
  C.look[0] = lerp(C.look[0], tx, a); C.look[1] = lerp(C.look[1], ty, a);
}


/* ================= кот в WebGL (Room3D, уголок на three.js) =================
   Тот же рисунок и те же позы, но части кота — плоские слои с текстурами (растеризуются из SVG один раз на окрас),
   хвост — два InstancedMesh из кружков, клубок — настоящий шар. ~18 вызовов отрисовки.
   Включается сам, когда у #room есть класс r3d и Room3D готов; при 'room3d-off' кот возвращается в DOM. */
const G3 = { ready: false, building: '', key: '', W: null, S: null, n: {}, tail: null, toy: null, toyKey: '', mats: [], texs: [], geo: null };
const r3on = () => !!(window.Room3D && Room3D.ready && C.root3 && C.root3.classList.contains('r3d'));
const RAD = Math.PI / 180;
function accColor() { try { return getComputedStyle(document.documentElement).getPropertyValue('--acc').trim() || '#e94560'; } catch (e) { return '#e94560'; } }
// одна часть кота отдельной картинкой: прячем всё, кроме пути к нужному узлу
function partSvg(full, sel, hideIn) {
  const doc = new DOMParser().parseFromString(full, 'image/svg+xml'), svg = doc.documentElement;
  const t = svg.querySelector(sel); if (!t) return null;
  for (let n = t; n && n !== svg; n = n.parentNode) {
    for (const s of n.parentNode.children) if (s !== n && s.tagName !== 'defs') s.setAttribute('display', 'none');
    if (n.getAttribute('style')) n.removeAttribute('style');
    n.removeAttribute('display');
  }
  for (const h of hideIn || []) for (const e of t.querySelectorAll(h)) e.setAttribute('display', 'none');
  svg.setAttribute('width', VB_W * 2); svg.setAttribute('height', VB_H * 2);
  if (!svg.getAttribute('xmlns')) svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return new XMLSerializer().serializeToString(svg);
}
function svgTex(src) {
  const T = Room3D.THREE, cv = document.createElement('canvas'); cv.width = VB_W * 2; cv.height = VB_H * 2;
  const tex = Room3D.texCanvas(cv); tex.flipY = false; G3.texs.push(tex);
  const p = new Promise(res => {
    const im = new Image();
    im.onload = () => { try { cv.getContext('2d').drawImage(im, 0, 0); tex.needsUpdate = true; } catch (e) {} res(); };
    im.onerror = () => res();
    im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
  });
  void T;
  return { tex, p };
}
const PARTS = [ // имя, селектор, что спрятать внутри
  ['shadow', '.rc-shadow'], ['lf2', '.rc-lf2'], ['body', '.rc-body'], ['lf', '.rc-lf'],
  ['head', '.rc-head', ['.rc-earl', '.rc-earr', '.rc-eo', '.rc-eor', '.rc-ec', '.rc-eh', '.rc-mo', '.rc-ph']],
  ['earl', '.rc-earl'], ['earr', '.rc-earr'], ['eo', '.rc-eo'], ['eor', '.rc-eor'], ['ec', '.rc-ec'], ['eh', '.rc-eh'], ['mo', '.rc-mo'],
  ['ph', '.rc-ph'], ['zz', '.rc-zz'], ['bong', '.rc-bong']
];
function dispose3() {
  if (G3.W) { try { Room3D.remove(G3.W); } catch (e) {} }
  for (const m of G3.mats) m.dispose(); for (const t of G3.texs) t.dispose();
  if (G3.tail) { G3.tail.a.geometry.dispose(); }
  G3.mats = []; G3.texs = []; G3.W = null; G3.n = {}; G3.tail = null; G3.ready = false; G3.key = '';
}
function build3d() {
  if (!r3on() || !C.host) return;
  const s = C.host.state() || {}, key = COATS[s.cat] ? s.cat : 'ginger';
  if (key === 'none') { if (G3.W) G3.W.visible = false; toy3(); return; }
  const acc = accColor(), k3 = [key, s.catCol || '', s.catPh || '', acc].join('|');
  if (k3 === G3.key || k3 === G3.building) return;
  G3.building = k3;
  const T = Room3D.THREE;
  const full = catSvg(key, s.catCol, 'r3' + Math.random().toString(36).slice(2, 6), { ph: isHex(s.catPh) ? s.catPh : acc });
  const geo = G3.geo || (G3.geo = new T.PlaneGeometry(VB_W, VB_H));
  const mats = [], texs = [], waits = [], meshes = {};
  const old = { mats: G3.mats, texs: G3.texs }; G3.texs = texs;
  PARTS.forEach(([name, sel, hide], i) => {
    const src = partSvg(full, sel, hide); if (!src) return;
    const { tex, p } = svgTex(src); waits.push(p);
    const m = Room3D.mat({ map: tex, transparent: true, depthWrite: false, side: T.DoubleSide });
    mats.push(m);
    const mesh = new T.Mesh(geo, m); mesh.renderOrder = 10 + i; meshes[name] = mesh;
  });
  G3.texs = old.texs; // старые ещё живы до замены
  const k = coatOf(key, s.catCol), pat = k.pat;
  const tailC = pat === 'point' ? k.d : pat === 'calico' ? k.p1 : k.c, tipC = pat === 'tux' || pat === 'calico' ? tailC : pat === 'point' ? shade(k.d, .8) : k.lo;
  Promise.all(waits).then(() => {
    if (G3.building !== k3 || !r3on()) return;
    // собрать новую фигуру и только потом убрать старую — без мигания
    const oldW = G3.W, oldM = old.mats, oldT = old.texs;
    const W = new T.Group(), S = new T.Group(); S.position.set(-80, 122, 0); S.scale.set(1, -1, 1); W.add(S);
    const pv = (parent, px, py, mesh, z) => { const g = new T.Group(); g.position.set(px, py, 0); parent.add(g); if (mesh) { mesh.position.set(80 - px, 64 - py, z || 0); g.add(mesh); } return g; };
    const n = {};
    if (meshes.shadow) { meshes.shadow.position.set(80, 64, -2); S.add(meshes.shadow); n.shadow = meshes.shadow; }
    n.rootG = pv(S, 40, 120); const I = new T.Group(); I.position.set(-40, -120, 0); n.rootG.add(I);
    // хвост: обводка + заливка, кружки по точкам пути
    const N = 19, cg = new T.CircleGeometry(1, 14);
    const tO = new T.InstancedMesh(cg, Room3D.mat({ color: OL }), N), tF = new T.InstancedMesh(cg, Room3D.mat({ color: 0xffffff }), N);
    mats.push(tO.material, tF.material);
    const col = new T.Color();
    for (let i = 0; i < N; i++) { col.set(i >= N - 3 ? tipC : pat === 'tabby' && i % 4 === 2 ? k.d : tailC); tF.setColorAt(i, col); }
    tF.instanceColor.needsUpdate = true;
    tO.renderOrder = 8; tF.renderOrder = 9; tO.frustumCulled = tF.frustumCulled = false;
    const tailG = new T.Group(); tailG.add(tO); tailG.add(tF); I.add(tailG);
    n.tail = { g: tailG, o: tO, f: tF, N, d: new T.Object3D(), pts: [] };
    n.lf2 = pv(I, 98, 91, meshes.lf2, .4);
    n.body = pv(I, 0, 120, meshes.body, .8);
    n.lf = pv(I, 105, 91, meshes.lf, 1.2);
    n.head = pv(I, 106, 78, null);
    n.earl = pv(n.head, 100 - 106, 44 - 78, meshes.earl, 1.6); n.earl.children[0].position.set(80 - 100, 64 - 44, 1.6);
    n.earr = pv(n.head, 124 - 106, 43 - 78, meshes.earr, 1.6); n.earr.children[0].position.set(80 - 124, 64 - 43, 1.6);
    const hm = (m, z) => { if (!m) return null; m.position.set(80 - 106, 64 - 78, z); n.head.add(m); return m; };
    n.headM = hm(meshes.head, 2); n.eo = hm(meshes.eo, 2.4); n.eor = hm(meshes.eor, 2.4); n.ec = hm(meshes.ec, 2.4); n.eh = hm(meshes.eh, 2.4); n.ph = hm(meshes.ph, 3.2);
    n.mo = pv(n.head, 112 - 106, 70.5 - 78, null); if (meshes.mo) { meshes.mo.position.set(80 - 112, 64 - 70.5, 2.8); n.mo.add(meshes.mo); }
    n.phl = pv(I, 112, 45, meshes.ph ? meshes.ph.clone() : null, 3.6);
    if (n.phl.children[0]) n.phl.children[0].position.set(80 - 112, 64 - 45, 3.6);
    n.zz = pv(S, 0, 0, meshes.zz, 4);
    if (meshes.bong) { meshes.bong.renderOrder = 13.5; n.bong = pv(I, 0, 0, meshes.bong, 1.6); n.bong.visible = false; }
    n.smk = [];
    const sg = G3.sgeo || (G3.sgeo = new T.CircleGeometry(1, 16));
    for (let i = 0; i < 7; i++) { const m = Room3D.mat({ color: 0xe6e2ec, transparent: true, opacity: 0, depthWrite: false }); mats.push(m); const me = new T.Mesh(sg, m); me.renderOrder = 60; me.visible = false; S.add(me); n.smk.push(me); }
    W.renderOrder = 10;
    Room3D.add(W, { pick: { down: e => onDown(e), click: () => poke() } });
    G3.W = W; G3.S = S; G3.n = n; G3.mats = mats; G3.texs = texs; G3.key = k3; G3.building = ''; G3.ready = true;
    if (oldW) { try { Room3D.remove(oldW); } catch (e) {} for (const m of oldM) m.dispose(); for (const t of oldT) t.dispose(); }
    G3.n.pawUp = null;
    hideDom(true);
    toy3();
    draw3d(); place3d();
  });
}
function onPl() { return C.spot === 'player' && !C.jump || !!(C.jump && (C.jump.spot === 'player' || C.jump.fromPl)); }
function setDomCat(dom) {
  if (G3.domCat === dom) return; G3.domCat = dom;
  if (C.el) C.el.classList.toggle('rc-3d', !dom);
  if (G3.W) G3.W.visible = !dom && !(C.host && (C.host.state() || {}).cat === 'none');
  if (dom && C.q) { C.q.eyesShown = ''; C.q.pawUp = undefined; C.frameAcc = 1; }
}
function hideDom(on) {
  G3.domCat = on ? false : undefined;
  if (C.el) C.el.classList.toggle('rc-3d', !!on);
  if (C.toy && C.toy.el) C.toy.el.classList.toggle('rc-3d', !!on);
}
// клубок шаром
function yarnCanvas() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const g = cv.getContext('2d');
  g.fillStyle = '#e94b7a'; g.fillRect(0, 0, 128, 64);
  g.strokeStyle = '#ffb0c6'; g.lineWidth = 2.2;
  for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(0, 6 + i * 7); g.bezierCurveTo(40, i * 7 - 6, 88, 14 + i * 7, 128, 6 + i * 7); g.stroke(); }
  for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(i * 16, 0); g.lineTo(i * 16 + 10, 64); g.stroke(); }
  return cv;
}
function toy3() {
  if (!r3on()) return;
  const T = Room3D.THREE, y = C.toy;
  const src = y ? C.toySrc || '' : null;
  if (!y || src === null) { if (G3.toy) G3.toy.visible = false; return; }
  if (!G3.toy) {
    G3.toy = new T.Mesh(new T.SphereGeometry(13, 18, 12), Room3D.mat({ color: 0xffffff }));
    G3.yarnTex = Room3D.texCanvas(yarnCanvas());
    Room3D.add(G3.toy, { pick: { click: () => { toyKick(Math.random() < .5 ? -1 : 1, rnd(260, 420)); if (C.act !== 'sleep' && Math.random() < .8) { C.until = 0; C.wantToy = 1; } } } });
  }
  G3.toy.visible = true;
  if (G3.toyKey !== src) {
    G3.toyKey = src;
    const m = G3.toy.material;
    if (src) Room3D.texUrl(src, t => { if (G3.toyKey === src) { m.map = t; m.needsUpdate = true; } });
    else { m.map = G3.yarnTex; m.needsUpdate = true; }
  }
  place3toy();
}
function place3toy() { const y = C.toy, m = G3.toy; if (!y || !m) return; Room3D.at(m, y.x, y.y - 13, y.z); m.rotation.z = -y.x / 13; }
function place3d() {
  const W = G3.W; if (!W) return;
  Room3D.at(W, C.x, C.y, C.z);
  W.scale.set(.875 * C.face, .875, .875);
}
function draw3d() {
  const n = G3.n, P = C.P; if (!n.rootG) return;
  const by = P.by, jit = C.act === 'pet' && !lowfx() ? Math.sin(C.t * 60) * .35 : 0;
  n.rootG.position.set(40 + jit, 120, 0); n.rootG.rotation.z = P.br * RAD;
  n.body.position.set(0, 120 + by, 0); n.body.scale.set(1, P.bs, 1);
  n.lf.position.set(105, 91 + by * .7, 0); n.lf.rotation.z = P.lf * RAD; n.lf.scale.set(1, P.lt, 1);
  n.lf2.position.set(98, 91 + by * .7, 0); n.lf2.rotation.z = P.lf2 * RAD; n.lf2.scale.set(1, P.lt2, 1);
  const pawUp = P.lf < -95; if (pawUp !== n.pawUp) { n.pawUp = pawUp; const m = n.lf.children[0]; if (m) { m.position.z = pawUp ? 3 : 1.2; m.renderOrder = pawUp ? 40 : 13; } }
  n.head.position.set(106 + P.hx, 78 + P.hy + by * .8, 0); n.head.rotation.z = P.hr * RAD;
  n.earl.rotation.z = P.e1 * RAD; n.earr.rotation.z = P.e2 * RAD;
  // хвост
  const front = C.act === 'sleep' && P.ta > -.5, tl = n.tail;
  const pts = tailPts([40, 100 + by * (front ? 1.05 : .9)], P.ta, P.tc, P.tw, P.tf, lowfx(), tl.pts);
  tl.g.position.z = front ? 1.4 : -.6;
  const d = tl.d, M = pts.length;
  for (let i = 0; i < tl.N; i++) {
    const f = i / (tl.N - 1) * (M - 1), a = Math.floor(f), b = Math.min(M - 1, a + 1), u = f - a;
    const x = pts[a][0] + (pts[b][0] - pts[a][0]) * u, y = pts[a][1] + (pts[b][1] - pts[a][1]) * u;
    d.position.set(x, y, 0); d.scale.set(6.25, 6.25, 1); d.updateMatrix(); tl.o.setMatrixAt(i, d.matrix);
    d.position.set(x, y, .1); d.scale.set(4, 4, 1); d.updateMatrix(); tl.f.setMatrixAt(i, d.matrix);
  }
  tl.o.instanceMatrix.needsUpdate = true; tl.f.instanceMatrix.needsUpdate = true;
  // глаза и рот
  let ey = C.eyes; if (ey === 'o' && (C.blink < .14 || P.eo < .4)) ey = 'c';
  const red3 = redEyes(); if (n.eo) n.eo.visible = ey === 'o' && !(red3 && n.eor); if (n.eor) n.eor.visible = ey === 'o' && red3; if (n.ec) n.ec.visible = ey === 'c'; if (n.eh) n.eh.visible = ey === 'h';
  const mo = P.mo > .04; n.mo.visible = mo; if (mo) n.mo.scale.set((3 + 1.6 * P.mo) / 4.2, (1.2 + 5 * P.mo) / 4, 1);
  // наушники: на голове или лежат на полу
  const ph = clamp(C.ph, 0, 1), onHead = ph > .995;
  const phShow = !onHead && ph > .02;
  if (n.ph) n.ph.visible = onHead; n.phl.visible = phShow;
  if (phShow) {
    const v = phPop(ph);
    n.phl.position.set(112 + P.hx, 45 + P.hy + by * .8 - v.lift, 0); n.phl.rotation.z = P.hr * RAD; n.phl.scale.set(v.s, v.s, 1);
    const m = n.phl.children[0] && n.phl.children[0].material; if (m) { m.transparent = true; m.opacity = v.o; }
  }
  if (n.bong) { const bg = bongView(); n.bong.visible = bg.vis; if (bg.vis) { n.bong.position.y = bg.dy; n.bong.children[0].material.opacity = bg.al; } }
  if (n.smk) { const sm = smokeView(); for (let i = 0; i < n.smk.length; i++) { const me = n.smk[i], p = sm[i]; me.visible = !!p; if (p) { me.position.set(p.x, p.y, 5 + i * .01); me.scale.set(p.r, p.r, 1); me.material.opacity = p.o; } } }
  n.zz.visible = C.act === 'sleep' && !lowfx(); if (n.zz.visible) n.zz.position.y = -Math.abs(Math.sin(C.t * 1.2)) * 6;
  if (n.shadow) n.shadow.scale.x = C.jump && C.jump.t > C.jump.c && C.jump.t < 1 ? .65 : C.act === 'sleep' ? 1.13 : 1;
}
// гладить в 3D: луч по коту не чаще 15 раз в секунду, только пока мышь двигается
let pet3T = 0, pet3P = null;
window.addEventListener('pointermove', e => {
  if (!G3.ready || !G3.W || !G3.W.visible) return;
  const now = performance.now(); if (now - pet3T < 66) return; pet3T = now;
  let h = null; try { h = Room3D.hitAt(e.clientX, e.clientY); } catch (x) {}
  if (!h || h.p.obj !== G3.W) { pet3P = null; return; }
  const last = C.ptr; C.ptr = pet3P || last; onMove(e); pet3P = { x: e.clientX, y: e.clientY, t: now };
}, { passive: true });
window.addEventListener('room3d-ready', () => { build3d(); });
// эффект «бонга» у фигурок: красные глаза на dur мс (даже если конец не придёт)
var redUntil = 0;
const SMOKE = [];
function bongView() {
  if (C.act !== 'bong') return { vis: false };
  const a = C.at, al = clamp(a / .45, 0, 1) * (1 - clamp((a - 5.35) / .45, 0, 1));
  const inh = a > .9 && a < 2.7, ph = C.t * 9;
  return { vis: al > .01, al, dy: (1 - ease(al)) * 16, ember: inh ? .75 + .25 * Math.sin(C.t * 17) : .35,
    bub: [0, 1, 2].map(i => inh ? 120 - ((ph + i * 1.7) % 5) * 1.6 : 118 + i * .5) };
}
function phPop(ph) { // 0 → нет, 1 → на голове: появляются над головой с лёгким «пуф», опускаются на уши
  const e = ease(ph), a = clamp(ph / .35, 0, 1);
  return { s: .3 + .7 * a + Math.sin(Math.PI * a) * .12, o: a, lift: (1 - e) * 22 };
}
function mouthAt() { // мордочка в координатах svg
  const P = C.P, r = P.hr * Math.PI / 180, ox = 6, oy = -4;
  return [106 + P.hx + ox * Math.cos(r) - oy * Math.sin(r), 78 + P.hy + P.by * .8 + ox * Math.sin(r) + oy * Math.cos(r)];
}
function smokeStep(dt) {
  if (C.act === 'bong' && C.at > 3.2 && C.at < 4.9 && !lowfx()) {
    C.smkT = (C.smkT || 0) - dt;
    if (C.smkT <= 0 && SMOKE.length < 7) { C.smkT = .2; const m = mouthAt(); SMOKE.push({ x: m[0] + 3, y: m[1] + 1, vx: rnd(10, 18), vy: rnd(-16, -9), t: 0, L: rnd(1.6, 2.2) }); }
  }
  for (let i = SMOKE.length - 1; i >= 0; i--) {
    const p = SMOKE[i]; p.t += dt; if (p.t > p.L) { SMOKE.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .985; p.vy -= dt * 4;
  }
}
function smokeView() {
  return SMOKE.map(p => { const k = p.t / p.L; return { x: p.x, y: p.y, r: 3.5 + 12 * k, o: .9 * (1 - k * k) * Math.min(1, p.t * 6) }; });
}
function bongStart() {
  if (!C.el || C.el.hidden || !C.host) return;
  if (C.jump || C.act === 'phones') { setTimeout(bongStart, 700); return; }
  C.after = C.host.playing() ? 'listen' : 'sit';
  setAct('bong', 6); C.until = performance.now() + 6000 + rnd(4000, 7000); C.pet = 0;
}
// трогают плеер/бумбокс, пока кот на нём — соскакивает и какое-то время туда не лезет
function inPlayer3d(e) {
  try {
    const P = C.host.player && C.host.player(); if (!P || !P.w) return false;
    const v = document.querySelector('#room .rm-view'); if (!v) return false;
    const r = v.getBoundingClientRect(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const dx of [0, P.w]) for (const dy of [0, P.h]) for (const dz of [0, P.d]) {
      const q = Room3D.project(P.x + dx, P.y + dy, P.z + dz); if (!q) return false;
      x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
    }
    const x = e.clientX - r.left, y = e.clientY - r.top;
    return x >= x0 && x <= x1 && y >= y0 && y <= y1;
  } catch (err) { return false; }
}
function plTouched(e) {
  if (!C.host || !C.el || C.el.hidden) return;
  const onPl = C.spot === 'player' || (C.jump && C.jump.spot === 'player');
  if (!onPl) return;
  const t = e.target;
  if (t && t.closest && t.closest('.rm-cat, .rc-toy')) return; // это сам кот
  const hit = (t && t.closest && t.closest('#room .rm-pl')) || (r3on() && t && t.closest && t.closest('#room') && !t.closest('.rm-pan, .rm-bar, button, input') && inPlayer3d(e));
  if (!hit) return;
  const now = performance.now();
  C.offPl = now + rnd(25000, 40000);
  C.pet = 0; C.after = null;
  if (C.jump) { C.jump.spot = 'home'; C.jump.to = spotPos('home') || C.jump.to; C.jump.after = { act: 'sit', hold: rnd(6000, 9000) }; return; }
  C.until = now + 99999;
  goTo('home', { act: 'sit', hold: rnd(6000, 9000) }, { hop: 0 }) || goTo('shelf', { act: 'sit', hold: rnd(6000, 9000) });
}
window.addEventListener('pointerdown', plTouched, true);
function redEyes() { return redUntil > 0 && performance.now() < redUntil; }
window.addEventListener('room-bong', e => {
  const d = (e && e.detail) || {};
  if (d.on !== false) { const ms = +d.dur > 0 ? Math.min(+d.dur, 120000) : 30000; if (!redEyes() || C.act !== 'bong') bongStart(); redUntil = performance.now() + ms; }
  else redUntil = 0;
});
window.addEventListener('room3d-off', () => { dispose3(); if (G3.toy) { G3.toy = null; G3.toyKey = ''; } hideDom(false); });

/* ================= мышь: клик и поглаживание ================= */
let downAt = 0, downX = 0, downY = 0;
function onDown(e) {
  downAt = performance.now(); downX = e.clientX; downY = e.clientY;
  C.ptr = { x: e.clientX, y: e.clientY, t: downAt };
}
function onUp(e) {
  if (!downAt) return;
  const quick = performance.now() - downAt < 350 && Math.hypot(e.clientX - downX, e.clientY - downY) < 8;
  downAt = 0;
  if (quick) poke();
}
function onMove(e) {
  const now = performance.now();
  const last = C.ptr;
  C.ptr = { x: e.clientX, y: e.clientY, t: now };
  if (!last || C.jump) return;
  const d = Math.hypot(e.clientX - last.x, e.clientY - last.y);
  if (now - C.petLast > 700) C.petAcc = 0;
  C.petAcc += d * (e.buttons ? 1.6 : 1);
  C.petLast = now;
  if (C.act !== 'pet' && C.petAcc > 160 && C.act !== 'annoyed') {
    if (C.act === 'sleep') { setAct('pet'); C.purrT = 0; return; }
    setAct('pet'); C.purrT = 0;
  }
  if (C.act === 'pet' && Math.random() < .04) heart();
}
function poke() {
  const now = performance.now(), H = C.host;
  C.pokes = C.pokes.filter(t => now - t < 2500); C.pokes.push(now);
  if (C.pokes.length >= 4) { // затыкали — обиделся и ушёл
    C.pokes = [];
    setAct('annoyed', 1.1);
    const away = C.spot === 'shelf' ? 'home' : 'shelf';
    C.after = null; C.until = now + 99999;
    setTimeout(() => { if (C.act === 'annoyed' || C.act === 'sit' || C.act === 'listen') goTo(away, { act: 'sit', hold: rnd(8000, 12000) }); }, 1100);
    try { catSfx('meow'); } catch (e) {}
    return;
  }
  if (C.act === 'sleep') { setAct('wake', .8); C.after = { act: 'stretch', d: 3.2 }; C.bounce = 1; try { catSfx('meow'); } catch (e) {} return; }
  if (Math.random() < .45) { setAct('meow', .9); try { catSfx('meow'); } catch (e) {} }
  else { setAct('pet'); C.petLast = now; try { catSfx('purr'); } catch (e) {} C.purrT = now; }
  C.earFlick = { t: 0, s: Math.random() < .5 ? 1 : 2 };
  C.until = now + 8000;
  heart();
}
function heart() {
  const f = C.el && C.el.querySelector('.rc-fx'); if (!f) return;
  const h = document.createElement('i');
  h.textContent = pick(['❤', '💕', '♪', '♫', '❤']);
  h.style.left = rnd(C.face > 0 ? 70 : 20, C.face > 0 ? 120 : 70) + 'px';
  f.appendChild(h); setTimeout(() => h.remove(), 1400);
}

/* ================= монтирование ================= */
function q(sel) { return C.el.querySelector(sel); }
function render() {
  const H = C.host; if (!C.el || !H) return;
  const s = H.state() || {};
  const key = COATS[s.cat] ? s.cat : 'ginger';
  if (key === 'none') { C.el.hidden = true; if (C.toy) { C.toy.el.remove(); C.toy = null; } if (G3.W) G3.W.visible = false; if (G3.toy) G3.toy.visible = false; return; }
  if (G3.W) { G3.W.visible = true; G3.domCat = undefined; }
  C.el.hidden = false;
  C.coat = key; C.col = s.catCol || '';
  C.el.innerHTML = `<div class="rc-in">${catSvg(key, s.catCol, C.pre, { ph: s.catPh })}</div><div class="rc-fx"></div>`;
  C.svg = C.el.querySelector('.rc-in');
  const Q = C.q = {
    root: q('.rc-root'), body: q('.rc-body'), lf: q('.rc-lf'), lf2: q('.rc-lf2'), head: q('.rc-head'), earl: q('.rc-earl'), earr: q('.rc-earr'),
    tailb: q('.rc-tailb'), tailf: q('.rc-tailf'), eo: q('.rc-eo'), eor: q('.rc-eor'), ec: q('.rc-ec'), eh: q('.rc-eh'), mo: q('.rc-mo'), moe: q('.rc-moe'), tongue: q('.rc-tongue'),
    mouth: q('.rc-mouth'), ph: q('.rc-ph'), phl: q('.rc-phl'), phled: q('.rc-phled'), zz: q('.rc-zz'), bong: q('.rc-bong'), ember: q('.rc-ember'), bubs: [...C.el.querySelectorAll('.rc-bub')], smk: [...C.el.querySelectorAll('.rc-smk circle')], shadow: q('.rc-shadow'),
    lids: [...C.el.querySelectorAll('.rc-lid')], pups: [...C.el.querySelectorAll('.rc-pup')], eyesShown: ''
  };
  const tparts = g => ({ a: [...g.querySelectorAll('.rc-t0,.rc-t1,.rc-t2')], tip: g.querySelector('.rc-t3') });
  Q.tpb = tparts(Q.tailb); Q.tpf = tparts(Q.tailf);
  void Q;
  C.el.title = '';
  toyMount();
  if (!C.placed) { const p = spotPos(C.spot) || spotPos('home'); if (p) { C.x = p[0]; C.y = p[1]; C.z = p[2]; } C.placed = 1; }
  poseTargets(0); Object.assign(C.P, C.T);
  draw(); place();
  if (r3on()) { build3d(); if (G3.ready) hideDom(true); }
}
function mount(el, host) {
  if (!el) return;
  C.host = host;
  if (C.el !== el) {
    C.el = el; C.root3 = el.closest('#room');
    el.classList.add('rc');
    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointerleave', () => { downAt = 0; });
    C.placed = 0;
  }
  render();
}
window.addEventListener('resize', () => { C.rectDirty = 1; });
setInterval(() => { if (C.spot === 'player') C.rectDirty = 1; }, 2000);
window.addEventListener('pointermove', e => { if (C.el && !C.el.hidden) C.ptr = { x: e.clientX, y: e.clientY, t: performance.now() }; }, { passive: true });

/* ================= настройки: выбор окраса ================= */
function panel(state) {
  const cur = COATS[state.cat] ? state.cat : 'ginger', col = isHex(state.catCol) ? state.catCol : COATS.custom.c;
  return `<h4>${'Кот'}</h4><div class="rc-pick">${ORDER.map(k => {
    const face = k === 'none' ? '<span class="rc-no">✕</span>' : catSvg(k, col, 'rcp-' + k, { mini: true });
    const inner = k === 'custom' ? `<label class="rc-cust" title="${'Выбрать свой цвет'}">${face}<input type="color" value="${col}" data-rccol="1"></label>` : face;
    return `<button type="button" data-rcat="${k}" class="${cur === k ? 'on' : ''}" title="${COATS[k].n}">${inner}<span>${COATS[k].n}</span></button>`;
  }).join('')}</div>${phRow('Наушники кота', 'catPh', state.catPh, 'acc')}${phRow('Наушники CD-плеера', 'cdPh', state.cdPh, '#2b2a2e')}
  <h4>${'Клубок'}</h4><div class="rc-toys">${[['', '🧶', 'Обычный'], ['np', '💿', 'Обложка того, что играет'], ['photo', '🖼', 'Своё фото']].map(([v, ic, n]) => {
    const on = v === 'photo' ? /^\/room\/photo\//.test(state.catToy || '') : (state.catToy || '') === v;
    return `<button type="button" data-rctoy="${v}" class="${on ? 'on' : ''}"><span>${ic}</span>${n}</button>`;
  }).join('')}<input type="file" accept="image/*" data-rctoyf="1" hidden></div>
  <p class="pan-tip">${'Погладь кота мышкой — замурлычет. Клик — мяукнет. Клубок можно пнуть.'}</p>`;
}
function phRow(title, key, cur, def) {
  const v = cur || def, list = PHONES.filter(([c]) => c !== 'acc' || key === 'catPh');
  const custom = isHex(v) && !list.some(([c]) => c === v);
  return `<h4>${title}</h4><div class="rc-phs" data-rckey="${key}">${list.map(([c, n]) => `<button type="button" data-rcph="${c}" class="${v === c ? 'on' : ''}" title="${n}" style="--c:${c === 'acc' ? 'var(--acc,#e94560)' : c}">${c === 'acc' ? '<i>★</i>' : ''}</button>`).join('')}
    <label class="rc-phc ${custom ? 'on' : ''}" title="${'Выбрать свой цвет'}"><input type="color" value="${isHex(v) ? v : '#e94560'}" data-rcphc="1"></label></div>`;
}
function bindPanel(p, onChange) {
  if (!p) return;
  const toys = p.querySelector('.rc-toys');
  if (toys) {
    const setToy = (v, mark) => {
      const s = C.host && C.host.state(); if (!s) return;
      if (v) s.catToy = v; else delete s.catToy;
      for (const b of toys.querySelectorAll('[data-rctoy]')) b.classList.toggle('on', b.dataset.rctoy === mark);
      toyMount(); if (onChange) onChange();
    };
    const fin = toys.querySelector('[data-rctoyf]');
    toys.addEventListener('click', e => {
      const b = e.target.closest('[data-rctoy]'); if (!b) return; e.preventDefault();
      try { catSfx('click'); } catch (x) {}
      if (b.dataset.rctoy === 'photo') { fin.value = ''; fin.click(); return; }
      setToy(b.dataset.rctoy, b.dataset.rctoy);
    });
    fin.addEventListener('change', async () => {
      const f = fin.files && fin.files[0]; if (!f) return;
      try {
        const b = typeof BASE === 'string' ? BASE : '';
        const r = await fetch(b + '/api/room/photo', { method: 'POST', body: f, headers: { 'Content-Type': f.type || 'application/octet-stream' } });
        const j = await r.json();
        if (!r.ok || !j.url) throw new Error(j.error || 'upload');
        setToy(j.url, 'photo');
      } catch (e) { try { if (typeof toast === 'function') toast(trR('Не удалось загрузить фото')); } catch (x) {} }
    });
  }
  for (const row of p.querySelectorAll('.rc-phs')) {
    const key = row.dataset.rckey;
    const set = v => {
      const s = C.host && C.host.state(); if (!s) return;
      s[key] = v;
      for (const b of row.querySelectorAll('[data-rcph]')) b.classList.toggle('on', b.dataset.rcph === v);
      const lab = row.querySelector('.rc-phc'); if (lab) lab.classList.toggle('on', !row.querySelector(`[data-rcph="${v}"]`));
      if (key === 'catPh') render(); else { try { if (window.Room && Room.refresh) Room.refresh(); } catch (e) {} }
      if (onChange) onChange();
    };
    row.addEventListener('click', e => { const b = e.target.closest('[data-rcph]'); if (!b) return; e.preventDefault(); try { catSfx('click'); } catch (x) {} set(b.dataset.rcph); });
    const inp = row.querySelector('[data-rcphc]');
    let tm = 0;
    if (inp) inp.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => set(inp.value), 150); });
  }
  const box = p.querySelector('.rc-pick'); if (!box) return;
  const apply = (k, col) => {
    const s = C.host && C.host.state(); if (!s) return;
    s.cat = k; if (col) s.catCol = col;
    try { catSfx('click'); } catch (e) {}
    for (const x of box.querySelectorAll('button[data-rcat]')) x.classList.toggle('on', x.dataset.rcat === k);
    render();
    if (k !== 'none' && C.act !== 'jump') { setAct('meow', .9); try { catSfx('meow'); } catch (e) {} }
    if (onChange) onChange();
  };
  box.addEventListener('click', e => {
    if (e.target.closest('input')) return;
    const b = e.target.closest('button[data-rcat]'); if (!b) return;
    e.preventDefault();
    if (b.dataset.rcat === 'custom') { const i = b.querySelector('input'); if (i) { apply('custom', i.value); try { i.click(); } catch (x) {} } return; }
    apply(b.dataset.rcat);
  });
  const inp = box.querySelector('input[data-rccol]');
  if (inp) {
    let tm = 0;
    inp.addEventListener('input', () => { const s = C.host && C.host.state(); if (!s) return; s.cat = 'custom'; s.catCol = inp.value; clearTimeout(tm); tm = setTimeout(() => apply('custom', inp.value), 120); });
  }
}
// проверка сохранённого состояния
function fix(s) {
  if (!s || typeof s !== 'object') return s;
  if (!COATS[s.cat]) s.cat = 'ginger';
  if (s.catCol !== undefined && !isHex(s.catCol)) delete s.catCol;
  if (s.catToy !== undefined && s.catToy !== 'np' && !/^\/room\/photo\/[\w.-]+$/.test(String(s.catToy))) delete s.catToy;
  for (const k of ['catPh', 'cdPh']) if (s[k] !== undefined && s[k] !== 'acc' && !isHex(s[k])) delete s[k];
  return s;
}

window.RoomCat = {
  coats: COATS, order: ORDER,
  mount, render, step, fix, panel, bindPanel, headphones,
  down: onDown, poke,
  reset() { C.spot = 'home'; C.placed = 0; C.jump = null; setAct('sit'); C.until = performance.now() + 4000; C.quiet = 0; },
  // другие модули уголка: RoomCat.addSpot('aquarium', { pos: () => [x, y, z], act: 'watch' | 'bat' | 'sleep' | 'sit', onBat(dir) {} })
  addSpot(id, def) { if (id && def && typeof def.pos === 'function') SPOTS[id] = Object.assign({ act: 'watch' }, def, { bat: def.act === 'bat' || !!def.onBat }); },
  removeSpot(id) { delete SPOTS[id]; if (C.spot === id) goTo('home', 'sit'); },
  // события уголка: 'track' — новый трек (ушки), 'drop' — что-то поставили (смотрит), 'loud' — громко
  event(name) {
    if (!C.el || C.el.hidden) return;
    if (name === 'track') C.earFlick = { t: 0, s: 1 };
    else if (name === 'drop' && C.act !== 'sleep') { C.earFlick = { t: 0, s: 2 }; C.bounce = .5; }
    else if (name === 'loud' && C.act === 'sleep') { setAct('wake', .8); C.after = { act: 'stretch', d: 3.2 }; }
  },
  svg: (k, col, mini) => catSvg(k, col, 'rcx' + Math.random().toString(36).slice(2, 6), { mini }),
  _c: C
};
// другие модули уголка регистрируют свои точки по этому событию
try { window.dispatchEvent(new CustomEvent('room-cat')); } catch (e) {}
})();
