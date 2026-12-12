/* «Комната»: фигурки, консоли, растения и приколы на полках, подоконнике и столе.
   Предметы стоят, толкаются, падают и бьются (физика по оси полки + падение с вращением), осколки и звук — WebAudio.
   Подключается к уголку через события room-render / room-frame / room-bar / room-hide (см. room.js). Состояние: state.items3 в room.json. */
(function () {
'use strict';
if (window.RoomItems) return;
/* ================= каталог предметов =================
   Всё нарисовано здесь (SVG), чужих персонажей и логотипов нет: только узнаваемые типажи.
   Размеры — в пикселях мира уголка (обложка пластинки на полке — 150×150).
   kind: fig — фигурка (толщина слоями + круглая подставка), pot — растение (объёмный горшок + перекрещенные листья),
         dev — устройство (настоящая коробка с гранями), obj — прочее (своя сборка).
   brk: 'glass' | 'ceramic' — бьётся; 'screen' — трескается экран; false — не бьётся.
   cols — цвета осколков. anim — что делает под музыку. */
const OL = '#1b1623';
const S3 = `stroke="${OL}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
const S2 = `stroke="${OL}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"`;
const HL = (d, o) => `<path d="${d}" fill="none" stroke="#fff" stroke-opacity="${o || .45}" stroke-width="3" stroke-linecap="round"/>`;
const grad = (id, a, b, vert) => `<linearGradient id="${id}" x1="0" y1="0" x2="${vert ? 0 : 1}" y2="${vert ? 1 : 0}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
let gid = 0;
const G = () => 'rig' + (++gid);

// цветовые варианты (правый клик по предмету — следующий)
const V = {
  brick: [['#f6c90e', '#e63946', '#1d3557', 'helmet'], ['#f6c90e', '#f1faee', '#a8dadc', 'astro'], ['#f6c90e', '#2a2a2a', '#7b4b2a', 'pirate'], ['#f6c90e', '#2a9d8f', '#264653', 'chef']],
  knight: [['#7a5230', '#5ce1ff', '#c9a36b'], ['#4b5e3c', '#7dff7a', '#b5a06e'], ['#1d1b22', '#ff3b4e', '#2e2b35'], ['#e9e4d8', '#c77dff', '#bfb8a6']],
  marine: [['#2c5ea8', '#f0c75e'], ['#8f1d21', '#d9d9d9'], ['#2f5d3a', '#c9b458'], ['#e8e3d3', '#2b2b2b'], ['#3b3b44', '#d4a017']],
  bobble: [['#e63946', '#1d1d1d'], ['#2a9d8f', '#f4a261'], ['#6a4c93', '#ffca3a']],
  lucky: [['#fbfaf5', '#d62828'], ['#f2c14e', '#d62828'], ['#1d1d1d', '#f2c14e']],
  dino: [['#57a773', '#2f6e4a'], ['#ef6f6c', '#a63d40'], ['#7d5ba6', '#4b3575']],
  bear: [['#ff6f91', '#ffc75f'], ['#00c9a7', '#845ec2'], ['#f9f871', '#ff9671']],
  wide: [['#1e1e24', '#3a3a44'], ['#e8e8ee', '#c7c7d1'], ['#2b4c9b', '#1b3270']],
  deck: [['#2a2a30', '#18181c'], ['#f0f0f3', '#cfd0d6']],
  pocket: [['#c9c6bf', '#8b2c63'], ['#6c4bb3', '#3d2a75'], ['#e9d44a', '#1d1d1d']],
  pad: [['#2b2b33', '#e63946'], ['#e8e8ee', '#2b6cb0'], ['#7b2cbf', '#ffd166']],
  ranger: [['#ff3b30', '#6b6356'], ['#ffb000', '#6b6356'], ['#40ff9a', '#4a4a44']],
  power: [['#6f7458', '#3e4232', '#ffb347'], ['#9a5f3a', '#4a2e1e', '#ffd27a'], ['#5d6f86', '#2f3a4a', '#9fe8ff']],
  composer: [['#efece4', '#c9c3b5', '#e63946'], ['#c08a4a', '#6e4a22', '#2a9d8f'], ['#f2c14e', '#b8862b', '#1d1d1d']],
  orc: [['#6aa84f', '#3d6b2c'], ['#8a9a5b', '#566238'], ['#b5654a', '#7a3f2c']],
  cube: [[0]], flower: [['#ffcf3f'], ['#ff6fa8'], ['#7bd389']]
};
const vv = (k, v) => V[k][(v || 0) % V[k].length];

function figBase(w, r, col) { return { r: r || Math.min(w * .42, 34), h: 9, top: col || '#2b2b33', side: 'linear-gradient(90deg,#16161b,#3a3a44,#16161b)' }; }

const CAT = {
  fig: 'Фигурки', head: 'Шлемы и бюсты', game: 'Консоли и игры', plant: 'Растения', fun: 'Приколы'
};

const ITEMS = {
  /* ---------------- фигурки ---------------- */
  hero: { cat: 'fig', name: 'Герой в плаще', w: 88, h: 132, kind: 'fig', brk: false, mass: 1.1, nv: 3, anim: 'cape', cols: ['#2b4c9b', '#d62828', '#f2c14e'],
    base: v => figBase(88, 32, '#1d1d24'),
    svg(v) { const [suit, cape, emb, hair, mask] = [['#2b6cb0', '#e63946', '#ffd166', '#5b3a22', '#1d3557'], ['#3d3d4a', '#7b2cbf', '#c9f0ff', '#d9d9d9', '#7b2cbf'], ['#2a9d8f', '#f4a261', '#ffffff', '#1d1d1d', '#264653']][(v || 0) % 3], g = G();
      return `<defs>${grad(g, suit, '#0006', true)}</defs>
      <g class="ri-cape"><path d="M24 42 C8 70 4 104 8 126 L44 118 L80 126 C84 104 80 70 64 42 Z" fill="${cape}" ${S3}/>
        <path d="M16 112 L22 88 M72 112 L66 88" stroke="#000" stroke-opacity=".22" stroke-width="3"/></g>
      <path d="M31 78 L29 120 L41 120 L44 94 L47 120 L59 120 L57 78 Z" fill="${suit}" ${S3}/>
      <path d="M29 112 H41 L41 120 H28 Z M47 112 H59 L60 120 H47 Z" fill="${mask}" ${S2}/>
      <path d="M27 50 Q44 42 61 50 L59 82 L29 82 Z" fill="url(#${g})" ${S3}/>
      <path d="M44 54 L47.5 61 L55 61.5 L49 66 L51 73.5 L44 69 L37 73.5 L39 66 L33 61.5 L40.5 61 Z" fill="${emb}" ${S2}/>
      <rect x="28" y="76" width="32" height="6" rx="2" fill="${mask}" ${S2}/>
      <path d="M27 52 C19 62 17 74 19 86 L25 88 L29 62 Z M61 52 C69 62 71 74 69 86 L63 88 L59 62 Z" fill="${suit}" ${S3}/>
      <circle cx="22" cy="90" r="5.5" fill="${mask}" ${S2}/><circle cx="66" cy="90" r="5.5" fill="${mask}" ${S2}/>
      <rect x="39" y="38" width="10" height="7" fill="#e8b996" ${S2}/>
      <path d="M30 26 Q30 8 44 8 Q58 8 58 26 Q58 42 44 44 Q30 42 30 26 Z" fill="#e8b996" ${S3}/>
      <path d="M29 24 Q28 4 45 5 Q62 6 59 24 Q55 14 48 16 Q44 11 38 15 Q32 14 29 24 Z" fill="${hair}" ${S2}/>
      <path d="M31 24 Q44 19 57 24 L56 30 Q50 33 46 29 L42 29 Q38 33 32 30 Z" fill="${mask}" ${S2}/>
      <circle cx="38" cy="26.5" r="2" fill="#fff"/><circle cx="50" cy="26.5" r="2" fill="#fff"/>
      <path d="M39 36 Q44 39 49 36" fill="none" stroke="${OL}" stroke-width="2" stroke-linecap="round"/>
      ${HL('M35 10 Q40 7 46 7', .4)}`; } },

  brick: { cat: 'fig', name: 'Кубиковый человечек', w: 58, h: 100, kind: 'fig', brk: false, mass: .6, nv: 4, anim: 'wave', cols: ['#f6c90e', '#e63946', '#1d3557'], base: v => figBase(58, 26, '#3a9d4a'),
    svg(v) { const [skin, torso, legs, hat] = vv('brick', v);
      const hats = {
        helmet: `<path d="M16 22 Q29 4 42 22 L46 24 L12 24 Z" fill="#f9a03f" ${S3}/><rect x="26" y="8" width="6" height="12" fill="#fff5" stroke="none"/>`,
        astro: `<path d="M12 26 Q12 4 29 4 Q46 4 46 26 L46 40 L12 40 Z" fill="#cfe8ff" fill-opacity=".55" ${S3}/>${HL('M18 14 Q22 8 28 8', .7)}`,
        pirate: `<path d="M10 22 Q29 2 48 22 Q29 16 10 22 Z" fill="#1d1d1d" ${S3}/><circle cx="29" cy="15" r="3" fill="#fff" stroke="none"/>`,
        chef: `<path d="M17 22 Q12 6 22 8 Q29 0 36 8 Q46 6 41 22 Z" fill="#fff" ${S3}/>`
      };
      return `<rect x="24" y="12" width="10" height="6" rx="2" fill="${skin}" ${S2}/>
      <rect x="16" y="17" width="26" height="22" rx="8" fill="${skin}" ${S3}/>
      <circle cx="24" cy="26" r="2.2" fill="${OL}"/><circle cx="34" cy="26" r="2.2" fill="${OL}"/>
      <path d="M23 31 Q29 36 35 31" fill="none" stroke="${OL}" stroke-width="2.2" stroke-linecap="round"/>
      ${hats[hat] || ''}
      <rect x="22" y="38" width="14" height="4" fill="${skin}" ${S2}/>
      <path d="M14 42 L44 42 L48 70 L10 70 Z" fill="${torso}" ${S3}/>
      <g class="ri-arm"><path d="M44 44 L52 58 L50 64 L44 60 Z" fill="${torso}" ${S3}/><path d="M48 64 a5 5 0 1 0 6 0" fill="none" stroke="${skin}" stroke-width="5"/><path d="M48 64 a5 5 0 1 0 6 0" fill="none" stroke="${OL}" stroke-width="1.5"/></g>
      <path d="M14 44 L6 58 L8 64 L14 60 Z" fill="${torso}" ${S3}/><path d="M4 64 a5 5 0 1 0 6 0" fill="none" stroke="${skin}" stroke-width="5"/>
      <rect x="10" y="70" width="38" height="6" fill="${legs}" ${S2}/>
      <path d="M11 76 L28 76 L28 98 L11 98 Z M30 76 L47 76 L47 98 L30 98 Z" fill="${legs}" ${S3}/>
      ${HL('M20 46 L18 62', .3)}`; } },

  brickcar: { cat: 'fig', name: 'Кубиковая машинка', w: 128, h: 72, kind: 'fig', brk: false, mass: .9, layers: 7, cols: ['#e63946', '#f6c90e', '#1d3557'],
    svg() { const studs = (x, y, n, c) => Array.from({ length: n }, (_, i) => `<rect x="${x + i * 14}" y="${y - 5}" width="10" height="6" rx="1.5" fill="${c}" ${S2}/>`).join('');
      return `${studs(30, 18, 4, '#f6c90e')}
      <path d="M28 18 L86 18 L96 38 L22 38 Z" fill="#a8dadc" fill-opacity=".8" ${S3}/><path d="M56 18 L56 38" ${S3}/>
      ${HL('M34 22 L30 34', .7)}
      ${studs(8, 38, 2, '#e63946')}${studs(98, 38, 2, '#e63946')}
      <rect x="4" y="38" width="120" height="22" rx="3" fill="#e63946" ${S3}/>
      <rect x="110" y="44" width="10" height="8" rx="2" fill="#ffe66d" ${S2}/><rect x="6" y="44" width="8" height="8" rx="2" fill="#ff8c8c" ${S2}/>
      <path d="M40 44 L88 44" stroke="#fff" stroke-opacity=".5" stroke-width="3"/>
      ${[26, 100].map(x => `<circle cx="${x}" cy="60" r="12" fill="#222" ${S3}/><circle cx="${x}" cy="60" r="5" fill="#bbb" ${S2}/>`).join('')}`; } },

  knight: { cat: 'fig', name: 'Рыцарь со световым мечом', w: 96, h: 134, kind: 'fig', brk: false, mass: 1, nv: 4, anim: 'saber', poke: 'saber', cols: ['#7a5230', '#e8d5b7', '#5ce1ff'], base: v => figBase(96, 30, '#24242c'),
    // клик — меч включается (клинок выдвигается из рукояти и светится), ещё клик — гаснет; правый клик — другой цвет
    svg(v) { const [robe, blade, tunic] = vv('knight', v), g = G(), h = G();
      return `<defs>${grad(g, '#fff', blade)}<radialGradient id="${h}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${blade}" stop-opacity=".9"/><stop offset=".4" stop-color="${blade}" stop-opacity=".35"/><stop offset="1" stop-color="${blade}" stop-opacity="0"/></radialGradient></defs>
      <g class="ri-blade"><ellipse class="ri-halo" cx="72" cy="40" rx="30" ry="44" fill="url(#${h})"/>
        <rect x="62" y="2" width="20" height="75" rx="10" fill="${blade}" opacity=".28"/><rect x="65" y="4.5" width="14" height="72.5" rx="7" fill="${blade}" opacity=".5"/>
        <rect x="67.5" y="7" width="9" height="70" rx="4.5" fill="${blade}" opacity=".75"/><rect x="69.6" y="9" width="4.8" height="68" rx="2.4" fill="#fff"/></g><!--/blade-->
      <rect x="67" y="72" width="10" height="20" rx="2" fill="#9a9aa6" ${S2}/><path d="M67 78 H77 M67 84 H77" stroke="${OL}" stroke-width="2"/>
      <path d="M28 54 L60 54 L70 128 L18 128 Z" fill="${robe}" ${S3}/>
      <path d="M36 56 L52 56 L56 124 L32 124 Z" fill="${tunic}" ${S3}/><path d="M33 84 L55 84" stroke="#3b2a1a" stroke-width="6"/>
      <path d="M60 58 L74 80 L70 86 L56 70 Z" fill="${robe}" ${S3}/>
      <path d="M28 58 L16 86 L22 90 L34 70 Z" fill="${robe}" ${S3}/><circle cx="19" cy="90" r="5" fill="#e8b996" ${S2}/>
      <path d="M26 30 Q44 6 62 30 L64 56 Q44 64 24 56 Z" fill="${robe}" ${S3}/>
      <path d="M34 34 Q44 26 54 34 L54 50 Q44 56 34 50 Z" fill="#e8b996" ${S2}/>
      <path d="M34 34 Q44 22 54 34 Q44 30 34 34 Z" fill="${robe}" ${S2}/>
      <circle cx="40" cy="42" r="2" fill="${OL}"/><circle cx="48" cy="42" r="2" fill="${OL}"/><path d="M40 49 Q44 51 48 49" fill="none" stroke="${OL}" stroke-width="2"/>
      ${HL('M32 26 Q40 16 48 16', .25)}`; } },

  marine: { cat: 'fig', name: 'Космодесантник', w: 110, h: 132, kind: 'fig', brk: false, mass: 1.4, nv: 5, layers: 8, cols: ['#2c5ea8', '#f0c75e', '#333'], base: v => ({ r: 34, h: 12, top: 'radial-gradient(circle at 40% 40%,#6b7a55,#3f4a32)', side: 'linear-gradient(90deg,#141414,#2a2a2a,#141414)' }),
    svg(v) { const [a, t] = vv('marine', v), g = G(), d = '#1d1d22';
      return `<defs>${grad(g, a, '#0008', true)}</defs>
      <path d="M36 92 L30 128 L50 128 L54 98 L58 128 L78 128 L74 92 Z" fill="${a}" ${S3}/>
      <path d="M30 120 L50 120 M58 120 L78 120" stroke="${t}" stroke-width="3"/>
      <path d="M32 50 L78 50 L82 92 L28 92 Z" fill="${a}" ${S3}/>
      <path d="M40 56 L70 56 L66 78 L44 78 Z" fill="${t}" ${S2}/><path d="M55 58 L55 76 M46 66 L64 66" stroke="${OL}" stroke-width="2.5"/>
      <rect x="30" y="86" width="50" height="9" rx="3" fill="${d}" ${S2}/><circle cx="55" cy="90" r="5" fill="${t}" ${S2}/>
      <path d="M8 44 Q10 26 30 28 L38 34 L36 62 Q20 66 10 58 Z" fill="url(#${g})" ${S3}/>
      <path d="M102 44 Q100 26 80 28 L72 34 L74 62 Q90 66 100 58 Z" fill="url(#${g})" ${S3}/>
      <path d="M12 46 Q22 40 34 44 M98 46 Q88 40 76 44" stroke="${t}" stroke-width="3" fill="none"/>
      <path d="M14 62 L24 92 L36 88 L32 62 Z" fill="${a}" ${S3}/>
      <g class="ri-gun"><rect x="72" y="70" width="34" height="14" rx="3" fill="${d}" ${S3}/><rect x="98" y="66" width="10" height="6" fill="${d}" ${S2}/><rect x="80" y="82" width="8" height="12" fill="${d}" ${S2}/></g>
      <path d="M40 30 Q55 8 70 30 L70 46 Q55 54 40 46 Z" fill="${a}" ${S3}/>
      <path d="M44 32 L53 36 L44 38 Z M66 32 L57 36 L66 38 Z" fill="#ff3b3b" stroke="none"/>
      <rect x="49" y="40" width="12" height="9" rx="2" fill="${d}" ${S2}/><path d="M52 42 V47 M55 42 V47 M58 42 V47" stroke="#888" stroke-width="1.2"/>
      ${HL('M14 36 Q20 30 28 31', .4)}${HL('M86 31 Q92 30 96 36', .3)}`; } },

  robot: { cat: 'fig', name: 'Заводной робот', w: 76, h: 112, kind: 'fig', brk: false, mass: .9, anim: 'robot', cols: ['#9fb4c7', '#d64545', '#f2c14e'],
    svg() { const g = G();
      return `<defs>${grad(g, '#d7e3ee', '#8aa1b6')}</defs>
      <line x1="38" y1="4" x2="38" y2="18" ${S3}/><circle class="ri-led" cx="38" cy="6" r="5" fill="#ff4d4d" ${S2}/>
      <rect x="16" y="16" width="44" height="34" rx="6" fill="url(#${g})" ${S3}/>
      <circle cx="29" cy="31" r="7" fill="#fff" ${S2}/><circle cx="47" cy="31" r="7" fill="#fff" ${S2}/>
      <circle class="ri-eye" cx="29" cy="31" r="3" fill="${OL}"/><circle class="ri-eye" cx="47" cy="31" r="3" fill="${OL}"/>
      <rect x="27" y="41" width="22" height="5" rx="1" fill="#555" ${S2}/><path d="M31 41 V46 M35 41 V46 M39 41 V46 M43 41 V46" stroke="#ccc" stroke-width="1"/>
      <rect x="12" y="52" width="52" height="38" rx="5" fill="url(#${g})" ${S3}/>
      <rect x="22" y="58" width="32" height="18" rx="3" fill="#2b2b33" ${S2}/>
      <g class="ri-meter">${[0, 1, 2, 3, 4].map(i => `<rect x="${25 + i * 6}" y="${62}" width="4" height="10" fill="${['#7bd389', '#7bd389', '#ffd166', '#ffd166', '#ef476f'][i]}"/>`).join('')}</g>
      <circle cx="26" cy="83" r="3" fill="#d64545" ${S2}/><circle cx="38" cy="83" r="3" fill="#f2c14e" ${S2}/><circle cx="50" cy="83" r="3" fill="#4ea8de" ${S2}/>
      <path d="M12 58 L2 76 L8 80 L14 70" fill="#9fb4c7" ${S3}/><path d="M64 58 L74 76 L68 80 L62 70" fill="#9fb4c7" ${S3}/>
      <rect x="18" y="90" width="14" height="14" fill="#7d8fa1" ${S3}/><rect x="44" y="90" width="14" height="14" fill="#7d8fa1" ${S3}/>
      <rect x="14" y="102" width="22" height="8" rx="2" fill="#d64545" ${S3}/><rect x="40" y="102" width="22" height="8" rx="2" fill="#d64545" ${S3}/>
      ${HL('M20 20 L28 20', .7)}`; } },

  bobble: { cat: 'fig', name: 'Рокер-болванчик', w: 72, h: 124, kind: 'fig', brk: 'ceramic', mass: .8, nv: 3, anim: 'bobble', cols: ['#e63946', '#1d1d1d', '#f1c27d'],
    base: v => ({ r: 26, h: 14, top: '#2b2b33', side: 'linear-gradient(90deg,#111,#333,#111)' }),
    svg(v) { const [shirt, hair] = vv('bobble', v);
      return `<path d="M24 70 L48 70 L52 104 L20 104 Z" fill="${shirt}" ${S3}/>
      <path d="M24 104 L22 120 L34 120 L36 106 L38 120 L50 120 L48 104 Z" fill="#2b3a67" ${S3}/>
      <g><path d="M48 74 L60 92 L50 96" fill="${shirt}" ${S3}/><path d="M6 90 L46 82 L48 90 L10 98 Z" fill="#c1121f" ${S3}/><path d="M46 84 L66 80" ${S3}/><circle cx="24" cy="92" r="4" fill="#111"/></g>
      <path d="M24 74 L14 88 L22 92" fill="${shirt}" ${S3}/>
      <rect x="32" y="62" width="8" height="10" fill="#f1c27d" ${S2}/>
      <g class="ri-head">
        <path d="M8 36 Q6 12 36 8 Q66 12 64 36 Q62 62 36 66 Q10 62 8 36 Z" fill="#f1c27d" ${S3}/>
        <path d="M6 34 Q4 4 36 4 Q70 4 66 34 Q60 18 50 20 Q36 10 22 20 Q12 18 6 34 Z M6 34 Q2 60 12 70 L16 40 Z M66 34 Q70 60 60 70 L56 40 Z" fill="${hair}" ${S3}/>
        <rect x="16" y="30" width="16" height="10" rx="3" fill="#111" ${S2}/><rect x="40" y="30" width="16" height="10" rx="3" fill="#111" ${S2}/><path d="M32 34 H40" stroke="${OL}" stroke-width="2.5"/>
        <path d="M26 50 Q36 60 46 50 Q36 54 26 50 Z" fill="#7a1f2b" ${S2}/>
        ${HL('M20 32 L26 32', .6)}${HL('M44 32 L50 32', .6)}
      </g>`; } },

  lucky: { cat: 'fig', name: 'Кот удачи', w: 84, h: 100, kind: 'fig', brk: 'ceramic', mass: 1, nv: 3, anim: 'beckon', cols: ['#fbfaf5', '#d62828', '#f2c14e'],
    svg(v) { const [body, acc] = vv('lucky', v), dark = body === '#1d1d1d';
      return `<path d="M14 94 Q8 60 24 50 L60 50 Q76 60 70 94 Z" fill="${body}" ${S3}/>
      <ellipse cx="42" cy="78" rx="16" ry="12" fill="${dark ? '#333' : '#fff'}" ${S2}/>
      <circle cx="42" cy="80" r="8" fill="#f2c14e" ${S2}/><text x="42" y="84" font-size="9" text-anchor="middle" font-family="sans-serif" fill="${OL}">¥</text>
      <path d="M22 52 Q42 62 62 52" fill="none" stroke="${acc}" stroke-width="5"/><circle cx="42" cy="60" r="5" fill="#f2c14e" ${S2}/>
      <path d="M18 44 Q16 14 30 10 L36 22 Q42 20 48 22 L54 10 Q68 14 66 44 Q64 56 42 58 Q20 56 18 44 Z" fill="${body}" ${S3}/>
      <path d="M26 16 L31 24 L24 26 Z M58 16 L53 24 L60 26 Z" fill="#f4a6b8"/>
      <path d="M28 36 Q32 32 36 36 M48 36 Q52 32 56 36" fill="none" stroke="${dark ? '#f2c14e' : OL}" stroke-width="2.5" stroke-linecap="round"/>
      <path d="M40 42 L44 42 L42 44 Z" fill="#f4a6b8" ${S2}/><path d="M38 46 Q42 49 46 46" fill="none" stroke="${OL}" stroke-width="2"/>
      <path d="M24 42 L14 40 M24 45 L14 46 M60 42 L70 40 M60 45 L70 46" stroke="${OL}" stroke-width="1.5"/>
      <g class="ri-paw"><path d="M64 56 Q70 40 72 28 Q74 20 80 24 Q82 32 76 46 L70 62 Z" fill="${body}" ${S3}/><path d="M74 26 L76 22 M78 27 L80 24" stroke="${OL}" stroke-width="1.5"/></g>
      <path d="M16 70 Q10 80 18 86" fill="${body}" ${S3}/>
      ${HL('M24 20 Q28 14 32 14', .5)}`; } },

  dino: { cat: 'fig', name: 'Динозавр', w: 124, h: 100, kind: 'fig', brk: false, mass: 1, nv: 3, anim: 'roar', cols: ['#57a773', '#2f6e4a'],
    svg(v) { const [a, b] = vv('dino', v);
      return `<path d="M4 70 Q30 64 44 54 L52 80 Q30 84 4 70 Z" fill="${a}" ${S3}/>
      <path d="M40 46 Q56 30 76 40 L84 60 Q80 84 60 86 L46 84 Z" fill="${a}" ${S3}/>
      <path d="M48 84 L44 98 L60 98 L58 84 M66 82 L68 98 L82 98 L76 80" fill="${a}" ${S3}/>
      <path d="M46 44 L50 36 L54 42 L58 32 L62 40 L66 30 L70 40" fill="${b}" ${S2}/>
      <path d="M58 62 Q66 70 74 66" fill="none" stroke="${b}" stroke-width="3"/>
      <path d="M78 50 L84 58 L80 60 Z" fill="${a}" ${S2}/>
      <g class="ri-head"><path d="M70 40 Q78 14 104 16 Q122 18 120 32 L118 40 L84 46 Z" fill="${a}" ${S3}/>
        <circle cx="96" cy="26" r="4" fill="#fff" ${S2}/><circle cx="97" cy="26" r="2" fill="${OL}"/>
        <path d="M110 34 L112 38 M104 35 L105 39 M98 36 L99 40" stroke="#fff" stroke-width="2"/></g>
      <g class="ri-jaw"><path d="M84 46 L118 40 Q118 52 104 54 L86 54 Z" fill="${b}" ${S3}/><path d="M104 44 L106 48 M98 45 L99 49" stroke="#fff" stroke-width="2"/></g>
      ${HL('M50 46 Q58 40 66 42', .35)}`; } },

  astro: { cat: 'fig', name: 'Космонавт', w: 76, h: 118, kind: 'fig', brk: false, mass: .9, anim: 'float', cols: ['#f1f1f1', '#ff7f11', '#3a86ff'], base: v => figBase(76, 28, '#1b2a49'),
    svg() { const g = G();
      return `<defs><radialGradient id="${g}" cx=".35" cy=".35"><stop offset="0" stop-color="#9ad1ff"/><stop offset=".6" stop-color="#1e3a8a"/><stop offset="1" stop-color="#0b1026"/></radialGradient></defs>
      <rect x="10" y="44" width="16" height="36" rx="5" fill="#dcdcdc" ${S3}/>
      <path d="M22 44 L56 44 L58 86 L20 86 Z" fill="#f1f1f1" ${S3}/>
      <rect x="28" y="54" width="22" height="16" rx="3" fill="#d9d9d9" ${S2}/><circle cx="34" cy="60" r="2.5" fill="#ff7f11"/><circle cx="42" cy="60" r="2.5" fill="#3a86ff"/><rect x="31" y="65" width="16" height="2" fill="#777"/>
      <path d="M22 50 L10 72 L16 76 L26 62 M56 50 L68 72 L62 76 L52 62" fill="#f1f1f1" ${S3}/>
      <path d="M22 86 L20 112 L36 112 L38 92 L40 112 L56 112 L56 86 Z" fill="#f1f1f1" ${S3}/>
      <path d="M20 104 H36 M40 104 H56" stroke="#ff7f11" stroke-width="3"/>
      <circle cx="39" cy="26" r="22" fill="#f1f1f1" ${S3}/><ellipse cx="39" cy="27" rx="15" ry="13" fill="url(#${g})" ${S2}/>
      <circle class="ri-star" cx="33" cy="22" r="1.4" fill="#fff"/><circle class="ri-star" cx="44" cy="30" r="1" fill="#fff"/>
      ${HL('M30 19 Q34 15 38 16', .8)}`; } },

  bear: { cat: 'fig', name: 'Дизайнерский мишка', w: 76, h: 112, kind: 'fig', brk: false, mass: .8, nv: 3, anim: 'sway', cols: ['#ff6f91', '#ffc75f'],
    svg(v) { const [a, b] = vv('bear', v);
      return `<circle cx="18" cy="16" r="11" fill="${a}" ${S3}/><circle cx="58" cy="16" r="11" fill="${b}" ${S3}/><circle cx="18" cy="16" r="5" fill="#fff6"/>
      <path d="M10 40 Q10 10 38 10 Q66 10 66 40 Q66 62 38 62 Q10 62 10 40 Z" fill="${a}" ${S3}/>
      <path d="M38 10 Q66 10 66 40 Q66 62 38 62 Z" fill="${b}" ${S3}/>
      <circle cx="27" cy="36" r="4" fill="${OL}"/><path d="M44 32 L54 40 M54 32 L44 40" stroke="${OL}" stroke-width="3"/>
      <ellipse cx="38" cy="48" rx="9" ry="6" fill="#fff" ${S2}/><path d="M35 46 L41 46 L38 49 Z" fill="${OL}"/>
      <path d="M14 66 Q14 58 38 58 Q62 58 62 66 L60 98 L16 98 Z" fill="${a}" ${S3}/><path d="M38 58 Q62 58 62 66 L60 98 L38 98 Z" fill="${b}" ${S3}/>
      <path d="M38 64 V96" stroke="${OL}" stroke-width="2" stroke-dasharray="4 3"/>
      <path d="M14 68 L4 86 L12 90 L18 78 M62 68 L72 86 L64 90 L58 78" fill="${a}" ${S3}/>
      <rect x="18" y="96" width="18" height="14" rx="5" fill="${a}" ${S3}/><rect x="40" y="96" width="18" height="14" rx="5" fill="${b}" ${S3}/>
      ${HL('M18 24 Q22 18 28 17', .5)}`; } },

  alien: { cat: 'fig', name: 'Пришелец', w: 64, h: 104, kind: 'fig', brk: false, mass: .6, anim: 'glow', cols: ['#7dff7a', '#3a9d4a'], base: v => figBase(64, 24, '#2a2140'),
    svg() {
      return `<g class="ri-glow"><path d="M32 4 Q62 4 60 34 Q58 56 32 62 Q6 56 4 34 Q2 4 32 4 Z" fill="#8cff8a" ${S3}/>
      <path d="M14 30 Q14 22 26 28 Q28 40 18 40 Q12 38 14 30 Z M50 30 Q50 22 38 28 Q36 40 46 40 Q52 38 50 30 Z" fill="${OL}"/>
      <circle cx="20" cy="30" r="2" fill="#fff"/><circle cx="44" cy="30" r="2" fill="#fff"/><path d="M28 50 Q32 52 36 50" fill="none" stroke="${OL}" stroke-width="2"/>
      <path d="M22 62 L42 62 L46 96 L18 96 Z" fill="#8cff8a" ${S3}/>
      <path d="M22 66 L10 84 M42 66 L54 84" ${S3} stroke-width="6"/><path d="M22 66 L10 84 M42 66 L54 84" stroke="#8cff8a" stroke-width="3" stroke-linecap="round"/>
      <path d="M24 96 L22 102 M40 96 L42 102" ${S3}/></g>
      ${HL('M16 14 Q22 8 30 8', .6)}`; } },

  duck: { cat: 'fig', name: 'Резиновая уточка', w: 74, h: 70, kind: 'fig', brk: false, mass: .3, layers: 8, poke: 'squeak', anim: 'bob', cols: ['#ffd60a', '#ff8800'],
    svg() { const g = G();
      return `<defs><radialGradient id="${g}" cx=".35" cy=".3"><stop offset="0" stop-color="#fff3a0"/><stop offset="1" stop-color="#ffc300"/></radialGradient></defs>
      <path d="M6 44 Q4 28 16 30 Q24 34 30 36 L58 36 Q72 40 70 54 Q66 68 40 68 Q12 68 6 44 Z" fill="url(#${g})" ${S3}/>
      <path d="M30 46 Q44 40 56 50 Q44 56 34 54 Z" fill="#ffb700" ${S2}/>
      <circle cx="50" cy="22" r="18" fill="url(#${g})" ${S3}/>
      <path d="M64 22 Q76 20 74 28 Q70 32 62 30 Z" fill="#ff8800" ${S2}/><path d="M64 27 L73 27" stroke="${OL}" stroke-width="1.5"/>
      <circle cx="54" cy="17" r="3" fill="${OL}"/><circle cx="55" cy="16" r="1" fill="#fff"/>
      ${HL('M38 12 Q42 7 48 7', .8)}`; } },

  /* ---------------- консоли ---------------- */
  wide: { cat: 'game', name: 'Широкая портативка', w: 156, h: 70, kind: 'dev', brk: 'screen', mass: .8, nv: 3, d: 16, stand: true, anim: 'screen', cols: ['#1e1e24', '#3a3a44', '#7ad3ff'],
    svg(v) { const [a, b] = vv('wide', v), light = a === '#e8e8ee';
      return `<rect x="2" y="2" width="152" height="66" rx="30" fill="${a}" ${S3}/>
      <rect x="40" y="9" width="76" height="46" rx="3" fill="#0b0d14" ${S2}/>
      <g class="ri-scr" clip-path="inset(0)"><rect x="43" y="12" width="70" height="40" fill="#101632"/>
        ${Array.from({ length: 10 }, (_, i) => `<rect class="eqb" x="${46 + i * 6.6}" y="20" width="4.6" height="30" fill="hsl(${190 + i * 14} 90% 62%)" style="--i:${i}"/>`).join('')}
        <rect x="43" y="12" width="70" height="7" fill="#0006"/><circle cx="48" cy="15.5" r="1.6" fill="#7ad3ff"/><rect x="52" y="14" width="26" height="3" rx="1" fill="#fff8"/></g>
      <g class="ri-crack" style="display:none"><path d="M70 18 L78 30 L74 40 L84 52 M78 30 L92 26 L104 32 M74 40 L60 46 L52 54" fill="none" stroke="#fff" stroke-width="1.2" opacity=".85"/></g>
      <path d="M18 28 h14 M25 21 v14" stroke="${light ? '#555' : '#888'}" stroke-width="5" stroke-linecap="round"/>
      <circle cx="26" cy="49" r="5" fill="${b}" ${S2}/>
      ${[[132, 22, '#5ce1e6'], [142, 32, '#ff5d73'], [122, 32, '#a3e635'], [132, 42, '#f4a6ff']].map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="4.6" fill="${b}" ${S2}/><circle cx="${x}" cy="${y}" r="1.6" fill="${c}"/>`).join('')}
      <rect x="58" y="59" width="10" height="4" rx="2" fill="${b}"/><rect x="88" y="59" width="10" height="4" rx="2" fill="${b}"/>
      ${HL('M14 10 Q22 5 34 5', .35)}`; } },

  deck: { cat: 'game', name: 'Большая портативка', w: 180, h: 76, kind: 'dev', brk: 'screen', mass: 1.2, nv: 2, d: 20, stand: true, anim: 'screen', cols: ['#2a2a30', '#18181c', '#7ad3ff'],
    svg(v) { const [a, b] = vv('deck', v), light = a === '#f0f0f3';
      return `<path d="M14 4 H166 Q178 4 178 18 L176 60 Q174 74 160 74 L132 70 H48 L20 74 Q6 74 4 60 L2 18 Q2 4 14 4 Z" fill="${a}" ${S3}/>
      <rect x="44" y="9" width="92" height="52" rx="3" fill="#07080c" ${S2}/>
      <g class="ri-scr"><rect x="47" y="12" width="86" height="46" fill="#121630"/>
        <path d="M47 46 Q60 30 72 40 T96 34 T120 42 T133 36 V58 H47 Z" fill="#3b2f73"/>
        ${Array.from({ length: 12 }, (_, i) => `<rect class="eqb" x="${50 + i * 6.8}" y="18" width="4.8" height="34" fill="hsl(${260 + i * 9} 85% 66%)" style="--i:${i}"/>`).join('')}
        <rect x="47" y="12" width="86" height="6" fill="#0007"/><rect x="51" y="13.5" width="30" height="3" rx="1" fill="#fff9"/></g>
      <g class="ri-crack" style="display:none"><path d="M90 16 L96 30 L88 40 L100 56 M96 30 L114 28 L126 20 M88 40 L70 44 L56 54" fill="none" stroke="#fff" stroke-width="1.3" opacity=".85"/></g>
      ${[[24, 20], [156, 20]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="${b}" ${S2}/><circle cx="${x}" cy="${y}" r="5.5" fill="${light ? '#ccc' : '#333'}"/>`).join('')}
      <rect x="12" y="40" width="22" height="22" rx="4" fill="${b}" ${S2}/><rect x="146" y="40" width="22" height="22" rx="4" fill="${b}" ${S2}/>
      <path d="M23 34 v-0 M17 32 h12 M23 26 v12" stroke="${light ? '#888' : '#666'}" stroke-width="0"/>
      ${[[157, 31], [164, 25], [150, 25], [157, 19]].map(([x, y]) => `<circle cx="${x}" cy="${y + 0}" r="0" />`).join('')}
      <path d="M14 30 h0" />
      ${HL('M16 8 Q30 6 40 7', .3)}`; } },

  pocket: { cat: 'game', name: 'Карманная консоль', w: 74, h: 118, kind: 'dev', brk: 'screen', mass: .7, nv: 3, d: 20, stand: true, anim: 'blocks', cols: ['#c9c6bf', '#8b2c63', '#8bac0f'],
    svg(v) { const [a, b] = vv('pocket', v), g = G();
      return `<path d="M4 4 H70 V104 Q70 114 58 114 H4 Z" fill="${a}" ${S3}/>
      <rect x="10" y="10" width="54" height="48" rx="4" fill="#5b5f73" ${S2}/><circle cx="16" cy="26" r="2" fill="#e03131"/>
      <g class="ri-scr"><rect x="20" y="15" width="38" height="36" fill="#8bac0f"/>
        <g class="ri-tet" fill="#306230">${[[24, 43], [29, 43], [34, 43], [44, 43], [49, 43], [24, 38], [49, 38], [54, 43]].map(([x, y]) => `<rect x="${x}" y="${y}" width="4.5" height="4.5"/>`).join('')}
        <g class="ri-fall"><rect x="34" y="18" width="4.5" height="4.5"/><rect x="39" y="18" width="4.5" height="4.5"/><rect x="39" y="23" width="4.5" height="4.5"/><rect x="44" y="23" width="4.5" height="4.5"/></g></g></g>
      <g class="ri-crack" style="display:none"><path d="M30 18 L36 30 L32 40 L42 50 M36 30 L50 26" fill="none" stroke="#fff" stroke-width="1.2" opacity=".85"/></g>
      <path d="M16 78 h18 M25 69 v18" stroke="#2b2b33" stroke-width="6" stroke-linecap="round"/>
      <circle cx="58" cy="72" r="6" fill="${b}" ${S2}/><circle cx="46" cy="80" r="6" fill="${b}" ${S2}/>
      <rect x="22" y="96" width="10" height="4" rx="2" fill="#777" transform="rotate(-25 27 98)"/><rect x="36" y="96" width="10" height="4" rx="2" fill="#777" transform="rotate(-25 41 98)"/>
      ${[0, 1, 2, 3].map(i => `<path d="M${52 + i * 4} 108 L${58 + i * 4} 100" stroke="#0004" stroke-width="2"/>`).join('')}
      ${HL('M8 8 L30 8', .45)}`; } },

  pad: { cat: 'game', name: 'Геймпад', w: 116, h: 74, kind: 'dev', brk: false, mass: .6, nv: 3, d: 30, stand: true, cols: ['#2b2b33', '#e63946'],
    svg(v) { const [a, b] = vv('pad', v);
      return `<path d="M30 8 H86 Q104 8 110 30 L114 56 Q116 70 102 70 Q92 70 84 56 H32 Q24 70 14 70 Q0 70 2 56 L6 30 Q12 8 30 8 Z" fill="${a}" ${S3}/>
      <path d="M22 30 h16 M30 22 v16" stroke="#111" stroke-width="7" stroke-linecap="round"/><path d="M22 30 h16 M30 22 v16" stroke="#555" stroke-width="3" stroke-linecap="round"/>
      ${[[86, 22, '#4ade80'], [96, 31, '#f87171'], [76, 31, '#60a5fa'], [86, 40, '#facc15']].map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="5" fill="${c}" ${S2}/>`).join('')}
      <circle cx="42" cy="50" r="8" fill="#222" ${S2}/><circle cx="74" cy="50" r="8" fill="#222" ${S2}/><circle cx="42" cy="50" r="4" fill="#444"/><circle cx="74" cy="50" r="4" fill="#444"/>
      <rect x="50" y="24" width="7" height="4" rx="2" fill="#999"/><rect x="60" y="24" width="7" height="4" rx="2" fill="#999"/>
      <circle class="ri-led" cx="58" cy="15" r="3" fill="${b}"/>
      ${HL('M28 12 Q40 10 50 11', .3)}`; } },

  carts: { cat: 'game', name: 'Стопка картриджей', w: 88, h: 74, kind: 'obj', brk: false, mass: .7, layers: 6, cols: ['#777', '#d62828', '#2b6cb0'],
    svg() { const c = (y, col, lab, sh) => `<g transform="translate(${sh},${y})"><path d="M4 0 H74 V20 H4 Z" fill="#8d8d94" ${S3}/><rect x="10" y="3" width="58" height="13" rx="2" fill="${col}" ${S2}/><rect x="14" y="6" width="24" height="3" fill="#fff9"/><rect x="14" y="11" width="16" height="2" fill="#fff6"/>${lab}</g>`;
      return c(2, '#2b6cb0', '', 8) + c(26, '#d62828', '<circle cx="58" cy="9" r="4" fill="#ffd166"/>', 2) + c(50, '#2a9d8f', '', 6); } },

  /* ---------------- растения ---------------- */
  flytrap: { cat: 'plant', name: 'Венерина мухоловка', w: 104, h: 112, kind: 'pot', brk: 'ceramic', mass: 1, anim: 'snap', pot: { r: 30, h: 34, top: '#4a3020', side: 'linear-gradient(90deg,#3b6e8f,#5fa3c9,#3b6e8f)' }, cols: ['#5fa3c9', '#3b6e8f', '#4a3020', '#5aa469'],
    svg(k) { const trap = (x, y, r, s, i) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><g class="ri-trap" style="--d:${i * .17}s">
        <path d="M0 30 Q2 16 0 4" fill="none" stroke="#5aa469" stroke-width="4"/>
        <g class="ri-jl"><path d="M0 4 Q-20 2 -22 -14 Q-8 -14 0 4 Z" fill="#6bbf59" ${S2}/><path d="M0 2 Q-16 -2 -18 -12" fill="none" stroke="#d63c3c" stroke-width="4"/>${[0, 1, 2, 3, 4].map(j => `<path d="M${-6 - j * 3.5} ${-1 - j * 3} l-5 -5" stroke="#cfe8a8" stroke-width="1.4"/>`).join('')}</g>
        <g class="ri-jr"><path d="M0 4 Q20 2 22 -14 Q8 -14 0 4 Z" fill="#6bbf59" ${S2}/><path d="M0 2 Q16 -2 18 -12" fill="none" stroke="#d63c3c" stroke-width="4"/>${[0, 1, 2, 3, 4].map(j => `<path d="M${6 + j * 3.5} ${-1 - j * 3} l5 -5" stroke="#cfe8a8" stroke-width="1.4"/>`).join('')}</g></g></g>`;
      // все ловушки растут из розетки листьев в земле горшка (низ рисунка = земля)
      const stem = (x, y) => `<path d="M52 112 Q${(52 + x) / 2} ${y + 22} ${x} ${y + 30}" stroke="#4f9a4f" stroke-width="4.5" fill="none" stroke-linecap="round"/>`;
      const pad = (a) => `<path d="M52 110 Q${52 + Math.cos(a) * 18} ${104 + Math.sin(a) * 3} ${52 + Math.cos(a) * 34} ${100 + Math.sin(a) * 4} Q${52 + Math.cos(a) * 20} ${110} 52 112 Z" fill="#6bbf59" ${S2}/>`;
      return k ? '' : `${[0, .5, 2.6, 3.14].map(pad).join('')}
        ${stem(52, 48)}${stem(24, 70)}${stem(82, 68)}${stem(38, 60)}
        ${trap(52, 48, 0, 1.05, 0)}${trap(24, 70, -30, .8, 3)}${trap(82, 68, 30, .8, 4)}${trap(38, 60, -12, .7, 2)}`; } },

  monstera: { cat: 'plant', cross: true, name: 'Монстера', w: 132, h: 168, kind: 'pot', brk: 'ceramic', mass: 1.6, anim: 'sway', pot: { r: 34, h: 44, top: '#3d2a1c', side: 'linear-gradient(90deg,#b85c3c,#e28a5f,#b85c3c)' }, cols: ['#e28a5f', '#b85c3c', '#3d2a1c', '#3f8a54'],
    svg(k) { const leaf = (x, y, r, s, c) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><path d="M0 0 C-30 -4 -40 -40 -18 -60 C-6 -70 8 -70 18 -60 C40 -40 30 -4 0 0 Z" fill="${c}" ${S2}/>
        <path d="M0 0 L0 -62" stroke="#2f6e3f" stroke-width="2.5"/>${[-1, 1].map(d => [14, 28, 42].map(t => `<path d="M${d * 12} ${-t - 3} L${d * 30} ${-t - 8}" stroke="#1f4a2c" stroke-width="3" stroke-linecap="round"/>`).join('')).join('')}
        <path d="M-8 -30 C-14 -38 -12 -48 -6 -52" stroke="#fff" stroke-opacity=".3" stroke-width="2.5" fill="none"/></g>`;
      const st = (x2, y2) => `<path d="M66 160 Q${(66 + x2) / 2} ${(160 + y2) / 2 + 10} ${x2} ${y2}" stroke="#3f7d4f" stroke-width="4" fill="none"/>`;
      if (k) return st(30, 70) + st(104, 64) + leaf(30, 72, -40, .85, '#3f8a54') + leaf(104, 66, 42, .8, '#4f9a62');
      return st(66, 64) + st(26, 96) + st(108, 92) + st(48, 40) + leaf(26, 98, -58, .9, '#3f8a54') + leaf(108, 94, 56, .9, '#3f8a54') + leaf(48, 42, -18, 1, '#4f9a62') + leaf(86, 50, 24, .95, '#5aa86b'); } },

  hemp: { cat: 'plant', cross: true, name: 'Конопля', w: 120, h: 170, kind: 'pot', brk: 'ceramic', mass: 1.3, anim: 'sway', pot: { r: 32, h: 42, top: '#3d2a1c', side: 'linear-gradient(90deg,#4a4a52,#6e6e78,#4a4a52)' }, cols: ['#6e6e78', '#4a4a52', '#3d2a1c', '#3f8a3f'],
    // стиль горшка: правый клик по растению — следующий
    nv: 6, vn: ['Бетонный горшок', 'Коричневый горшок', 'Тканевый гроубэг', 'Гроубокс', 'Деревянный ящик', 'Белый керамический горшок'],
    potV: v => [{},
      { pot: { r: 33, h: 44, top: '#3d2a1c', side: 'linear-gradient(90deg,#7a4a2c,#a86c44 45%,#c98a5c 55%,#7a4a2c)' }, cols: ['#a86c44', '#7a4a2c', '#3d2a1c', '#3f8a3f'] },
      { pot: { r: 34, h: 40, top: '#2e2018', side: 'repeating-linear-gradient(90deg,#1c1c20 0 3px,#2a2a30 3px 6px)', bag: 1 }, brk: false, mass: 1.1, cols: ['#2a2a30', '#1c1c20', '#3d2a1c', '#3f8a3f'] },
      { pot: { r: 30, h: 36, top: '#2e2018', side: 'repeating-linear-gradient(90deg,#1c1c20 0 3px,#2a2a30 3px 6px)', bag: 1 }, tent: 1, cw: 138, brk: false, mass: 2.4, cols: ['#c9ced6', '#1c1c20', '#d070ff', '#3f8a3f'] },
      { pot: null, potBox: { w: 104, h: 36, d: 60, col: '#9a6b3f', wood: 1 }, brk: false, mass: 1.6, cols: ['#9a6b3f', '#6e4a2a', '#3d2a1c', '#3f8a3f'] },
      { pot: { r: 32, h: 44, top: '#3d2a1c', side: 'linear-gradient(90deg,#c8c8cc,#f4f4f6 40%,#ffffff 50%,#c8c8cc)' }, cols: ['#f4f4f6', '#c8c8cc', '#3d2a1c', '#3f8a3f'] }][v] || {},
    svg(v, k) {
      // настоящий куст: стебель с узлами, супротивные ветки, пальчатые листья из 5–7 зубчатых долей на черешках
      const H = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
      const blade = (len, w) => { // одна доля: ланцет с пилой по краю
        const n = 9; let L = '', Rr = '';
        for (let i = 1; i <= n; i++) { const t = i / n, ww = w * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.08)), .8) * (i % 2 ? 1 : .72), y = -len * t;
          L += ` L${(-ww).toFixed(1)} ${y.toFixed(1)}`; Rr = ` L${ww.toFixed(1)} ${y.toFixed(1)}` + Rr; }
        return `M0 0${L} L0 ${-len}${Rr} Z`;
      };
      const fan = (x, y, r, sz, c, seed, flat) => { const n = sz < .55 ? 5 : 7, A = n === 7 ? [-80, -54, -27, 0, 27, 54, 80] : [-62, -31, 0, 31, 62], Lf = n === 7 ? [.36, .62, .86, 1, .86, .62, .36] : [.5, .82, 1, .82, .5];
        const dk = c === '#3f7f37' ? '#2c5e27' : '#356f2f';
        return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${r.toFixed(1)}) scale(${sz.toFixed(2)} ${(sz * (flat || 1)).toFixed(2)})">${A.map((a, i) => { const l = 34 * Lf[i] * (.94 + H(seed + i) * .12);
          return `<g transform="rotate(${a + (H(seed * 3 + i) - .5) * 6})"><path d="${blade(l, 4.6 * (.8 + Lf[i] * .25))}" fill="${i % 2 ? c : dk}" stroke="#1d3f1b" stroke-width="1" stroke-linejoin="round"/><path d="M0 -1 L0 ${(-l + 3).toFixed(1)}" stroke="#a8d48a" stroke-opacity=".7" stroke-width=".9"/></g>`; }).join('')}<circle r="2.2" fill="#4f7f2f"/></g>`; };
      const stalk = '#5d8c38', out = [];
      if (k) { // вид сбоку: ветки уходят вперёд/назад, листья сжаты
        out.push(`<path d="M60 168 L60 40" stroke="${stalk}" stroke-width="3" />`);
        [[118, 34, -1], [96, 30, 1], [74, 24, -1], [56, 18, 1]].forEach(([y, l, d], i) => { const tx = 60 + d * l, ty = y - l * .55;
          out.push(`<path d="M60 ${y} Q${60 + d * l * .5} ${y - 4} ${tx} ${ty}" stroke="${stalk}" stroke-width="2.2" fill="none"/>`);
          out.push(fan(tx, ty - 6, d * 20, .62 - i * .06, i % 2 ? '#3f7f37' : '#4a9440', 50 + i, .55)); });
        return out.join('');
      }
      // стебель из земли (низ горшка закрывает основание), лёгкий изгиб
      out.push(`<path d="M60 170 C58 140 63 110 59 80 C57 60 61 40 60 12" stroke="#2f5a22" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M60 170 C58 140 63 110 59 80 C57 60 61 40 60 12" stroke="${stalk}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`);
      // узлы снизу вверх: ветки супротивные, каждая пара повёрнута; нижние длиннее
      const nodes = [[124, 30, 0], [100, 28, 1], [76, 22, 0], [54, 16, 1], [36, 10, 0]];
      const leaves = [];
      nodes.forEach(([y, l, alt], i) => {
        for (const d of [-1, 1]) {
          const bx = 60 + d * l, by = y - l * (.3 + alt * .1), sz = 1.28 - i * .17;
          out.push(`<path d="M60 ${y} Q${60 + d * l * .45} ${y - 3} ${bx} ${by}" stroke="#2f5a22" stroke-width="${(3.6 - i * .4).toFixed(1)}" fill="none" stroke-linecap="round"/><path d="M60 ${y} Q${60 + d * l * .45} ${y - 3} ${bx} ${by}" stroke="${stalk}" stroke-width="${(2.2 - i * .25).toFixed(1)}" fill="none" stroke-linecap="round"/>`);
          // лист на черешке в конце ветки и маленький — в пазухе
          leaves.push(fan(bx + d * 3, by - 3, d * (52 - i * 5) + (H(i * 7 + d) - .5) * 10, sz, (i + (d > 0)) % 2 ? '#3f7f37' : '#4a9440', i * 13 + d, .8));
          if (i > 1 && i < 4) leaves.push(fan(60 + d * 7, y - 7, d * 18, .42, '#5aa64c', i * 5 + d * 2, .9));
        }
      });
      // верхушка: молодые листья и соцветие
      leaves.push(fan(60, 18, 0, .55, '#5aa64c', 99, 1));
      leaves.push(`<g><ellipse cx="60" cy="10" rx="5" ry="9" fill="#8cc46a" stroke="#2c5e27" stroke-width="1"/>${[0, 1, 2, 3, 4, 5].map(i => `<path d="M${57 + i * 1.2} ${4 + (i % 3) * 3} l${i % 2 ? 3 : -3} -3" stroke="#e8a04a" stroke-width="1"/>`).join('')}</g>`);
      return out.join('') + leaves.join('');
    } },
  sundew: { cat: 'plant', name: 'Росянка', w: 96, h: 104, kind: 'pot', brk: 'ceramic', mass: .9, anim: 'dew', pot: { r: 28, h: 30, top: '#3d2a1c', side: 'linear-gradient(90deg,#b5654a,#e08b6a,#b5654a)' }, cols: ['#e08b6a', '#b5654a', '#3d2a1c', '#c8414b'],
    svg(k) { const leaf = (a, len, i) => { const rad = a * Math.PI / 180, x2 = 48 + Math.sin(rad) * len, y2 = 100 - Math.cos(rad) * len;
        let h = `<path d="M48 100 Q${48 + Math.sin(rad) * len * .5} ${100 - Math.cos(rad) * len * .6} ${x2} ${y2}" stroke="#6fae4e" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
        for (let j = 0; j < 7; j++) { const ang = rad + (j - 3) * .45, tx = x2 + Math.sin(ang) * 9, ty = y2 - Math.cos(ang) * 9;
          h += `<path d="M${x2.toFixed(1)} ${y2.toFixed(1)} L${tx.toFixed(1)} ${ty.toFixed(1)}" stroke="#c8414b" stroke-width="1.6"/><circle class="ri-dew" style="--d:${((i * 7 + j) * .13 % 2).toFixed(2)}s" cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="2.3" fill="#fff" fill-opacity=".85" stroke="#ff9aa2" stroke-width=".8"/>`; }
        return h + `<ellipse cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" rx="5.5" ry="7" transform="rotate(${a} ${x2.toFixed(1)} ${y2.toFixed(1)})" fill="#d9534f" ${S2}/>`; };
      const L = k ? [[-50, 40], [-10, 56], [35, 46], [62, 34]] : [[-35, 52], [-8, 72], [18, 64], [46, 50], [-62, 36], [70, 34]];
      return L.map(([a, l], i) => leaf(a, l, i)).join(''); } },

  cactus: { cat: 'plant', cross: true, name: 'Кактус', w: 76, h: 128, kind: 'pot', brk: 'ceramic', mass: 1.1, anim: 'bloom', pot: { r: 26, h: 36, top: '#cfb58a', side: 'linear-gradient(90deg,#d4d0c8,#f4f2ee,#d4d0c8)' }, cols: ['#f4f2ee', '#d4d0c8', '#cfb58a', '#4f9a62'],
    svg(k) { const sp = (x, y) => `<path d="M${x} ${y} l-4 -2 M${x} ${y} l4 -2 M${x} ${y} l0 -4" stroke="#f9f3d9" stroke-width="1"/>`;
      if (k) return `<path d="M20 104 Q10 80 18 66 Q26 60 30 72 L32 104 Z" fill="#4f9a62" ${S3}/>${sp(20, 72)}${sp(24, 86)}`;
      let spines = ''; for (let i = 0; i < 9; i++) spines += sp(30 + (i % 3) * 8, 30 + i * 8);
      return `<path d="M26 110 L26 30 Q26 12 38 12 Q50 12 50 30 L50 110 Z" fill="#5aa86b" ${S3}/>
        <path d="M34 22 V108 M42 22 V108" stroke="#3f7f50" stroke-width="2"/>
        <path d="M50 70 Q62 70 62 56 L62 40 Q62 32 68 32 Q74 32 74 40 L74 58 Q74 82 50 84 Z" fill="#5aa86b" ${S3}/>
        <path d="M26 80 Q14 80 14 66 L14 54 Q14 46 8 46" fill="none" ${S3}/><path d="M26 82 Q8 82 8 64 L8 52 Q8 44 14 44 Q20 44 20 52 L20 66 Q20 70 26 70 Z" fill="#5aa86b" ${S3}/>
        ${spines}${sp(66, 46)}${sp(68, 60)}${sp(12, 56)}
        <g class="ri-bloom"><g transform="translate(38 12)">${[0, 72, 144, 216, 288].map(a => `<ellipse rx="5" ry="9" transform="rotate(${a}) translate(0 -7)" fill="#ff6fa8" ${S2}/>`).join('')}<circle r="4" fill="#ffd166" ${S2}/></g></g>
        ${HL('M30 28 Q32 18 38 16', .35)}`; } },

  echev: { cat: 'plant', cross: true, name: 'Эхеверия', w: 96, h: 78, kind: 'pot', brk: 'ceramic', mass: .8, pot: { r: 34, h: 26, top: '#4a3020', side: 'linear-gradient(90deg,#2d2d33,#55555f,#2d2d33)' }, cols: ['#55555f', '#2d2d33', '#9fc9b3'],
    svg(k) { let h = ''; const ring = (n, r, len, col, off) => { for (let i = 0; i < n; i++) { const a = (i / n) * 180 + off - 90; h += `<path d="M48 70 Q${48 + Math.sin(a * Math.PI / 180) * len * .6 - 8} ${70 - Math.cos(a * Math.PI / 180) * len * .6} ${48 + Math.sin(a * Math.PI / 180) * len} ${70 - Math.cos(a * Math.PI / 180) * len} Q${48 + Math.sin(a * Math.PI / 180) * len * .6 + 8} ${70 - Math.cos(a * Math.PI / 180) * len * .6} 48 70 Z" fill="${col}" ${S2}/>`; } };
      ring(k ? 6 : 7, 0, 44, '#8fbfa8', 0); ring(k ? 5 : 6, 0, 32, '#a9d6bd', 14); ring(5, 0, 20, '#c3e6d0', 4);
      return h + `<path d="M20 62 Q22 58 26 60" stroke="#e58fa1" stroke-width="2" fill="none"/>`; } },

  pitcher: { cat: 'plant', cross: true, name: 'Саррацения', w: 84, h: 134, kind: 'pot', brk: 'ceramic', mass: 1, anim: 'sway', pot: { r: 26, h: 32, top: '#3d2a1c', side: 'linear-gradient(90deg,#6b4b8a,#9b7bc0,#6b4b8a)' }, cols: ['#9b7bc0', '#6b4b8a', '#3d2a1c', '#a3c36a'],
    svg(k) { const tube = (x, h, lean, i) => `<g transform="translate(${x} 132) rotate(${lean})"><path d="M-4 0 Q-6 ${-h * .5} -9 ${-h} L9 ${-h} Q6 ${-h * .5} 4 0 Z" fill="#a3c36a" ${S2}/>
        <path d="M-9 ${-h} Q0 ${-h - 4} 9 ${-h} Q10 ${-h - 14} -4 ${-h - 16} Q-12 ${-h - 10} -9 ${-h} Z" fill="#c94f4f" ${S2}/>
        ${[0.2, .4, .6, .8].map(t => `<path d="M-6 ${-h * t - 20} Q0 ${-h * t - 26} 6 ${-h * t - 20}" stroke="#a4303f" stroke-width="1.5" fill="none" opacity="${1 - t * .6}"/>`).join('')}</g>`;
      return k ? tube(26, 80, -14, 0) + tube(60, 70, 16, 1) : tube(42, 100, 0, 0) + tube(28, 86, -10, 1) + tube(58, 78, 12, 2) + tube(18, 60, -22, 3); } },

  bonsai: { cat: 'plant', cross: true, name: 'Бонсай', w: 136, h: 116, kind: 'pot', brk: 'ceramic', mass: 1.5, potBox: { w: 104, h: 20, d: 60, col: '#3b5a73', glaze: 1 }, cols: ['#3b5a73', '#27405a', '#3d2a1c', '#4f8a3f'],
    svg(v, k) {
      // можжевельник: толстый ствол с корневым раструбом, S-изгиб, живая кора, кроны-подушки из мелких пучков хвои
      const H = (n) => { const x = Math.sin(n * 78.233) * 43758.5453; return x - Math.floor(x); };
      const pad = (cx, cy, rx, ry, seed, n) => { let h = `<ellipse cx="${cx}" cy="${cy + ry * .35}" rx="${rx}" ry="${ry * .7}" fill="#24461f"/>`;
        for (let i = 0; i < n; i++) { const a = H(seed + i) * Math.PI * 2, r = Math.sqrt(H(seed * 7 + i)), x = cx + Math.cos(a) * rx * r * .92, y = cy + Math.sin(a) * ry * r * .8 - (1 - r) * ry * .25, s = 2.8 + H(seed + i * 3) * 2.6, top = y < cy;
          h += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${s.toFixed(1)}" fill="${top ? (H(i + seed) > .5 ? '#5f9e45' : '#6fae52') : (H(i) > .5 ? '#3f7a33' : '#4a8a3a')}" stroke="#1f3d1b" stroke-width=".8"/>`; }
        for (let i = 0; i < n / 3; i++) { const x = cx + (H(seed + i * 11) - .5) * rx * 1.4, y = cy - ry * .4 + (H(seed + i * 5) - .5) * ry * .6; h += `<path d="M${x.toFixed(1)} ${y.toFixed(1)} l2 -3 l2 3" stroke="#9fd07a" stroke-width="1" fill="none"/>`; }
        return h; };
      if (k) return `<path d="M66 70 Q54 64 42 58" stroke="#5a3b26" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M76 44 Q86 40 94 34" stroke="#5a3b26" stroke-width="3" fill="none" stroke-linecap="round"/>` + pad(40, 54, 13, 5, 31, 16) + pad(96, 31, 11, 4.5, 47, 12);
      const bark = (d, w1, w2) => `<path d="${d}" stroke="#3b2618" stroke-width="${w1}" fill="none" stroke-linecap="round"/><path d="${d}" stroke="#6e4b32" stroke-width="${w2}" fill="none" stroke-linecap="round"/>`;
      return `
        <path d="M48 98 Q58 94 60 84 L74 84 Q78 94 90 98 Z" fill="#4a2f1e" stroke="#2a1a10" stroke-width="1.5"/>
        ${bark('M66 96 C60 82 54 74 62 64 C72 54 82 52 76 40 C72 32 64 30 66 20', 15, 11)}
        <path d="M64 92 C60 82 58 76 63 68 M72 60 C78 56 80 50 77 44" stroke="#a07a58" stroke-width="2" fill="none" stroke-opacity=".7"/>
        <path d="M68 88 C66 80 66 76 70 70" stroke="#d8c3a8" stroke-width="2.5" fill="none" stroke-opacity=".85"/>
        ${bark('M62 66 C50 62 40 64 30 58', 7, 4.5)}${bark('M76 48 C88 46 98 44 108 36', 6, 4)}${bark('M70 30 C60 26 52 22 46 18', 4.5, 3)}${bark('M76 44 C80 36 84 30 82 22', 4, 2.6)}
        ${pad(24, 54, 22, 6.5, 3, 34)}${pad(110, 32, 19, 6, 17, 30)}${pad(44, 15, 12, 5, 29, 16)}${pad(80, 18, 18, 6.5, 41, 28)}
        <ellipse cx="68" cy="97" rx="44" ry="3.5" fill="#5f7d38"/>${[0, 1, 2, 3, 4, 5, 6].map(i => `<circle cx="${30 + i * 12 + H(i) * 6}" cy="${96 + H(i * 3) * 2}" r="${2 + H(i * 5) * 2}" fill="${i % 2 ? '#7a9a45' : '#6b8a3b'}"/>`).join('')}
        <path d="M92 97 q4 -7 10 -2 q2 3 -1 3 Z" fill="#8a8a84" stroke="#3a3a36" stroke-width="1"/>`;
    } },
  snake: { cat: 'plant', cross: true, name: 'Сансевиерия', w: 80, h: 136, kind: 'pot', brk: 'ceramic', mass: 1.2, pot: { r: 27, h: 40, top: '#3d2a1c', side: 'linear-gradient(90deg,#c9b79c,#ece0c8,#c9b79c)' }, cols: ['#ece0c8', '#c9b79c', '#3d2a1c', '#3f7d4f'],
    svg(k) { const leaf = (x, h, lean, w) => `<g transform="translate(${x} 136) rotate(${lean})"><path d="M${-w} 0 Q${-w - 2} ${-h * .6} 0 ${-h} Q${w + 2} ${-h * .6} ${w} 0 Z" fill="#3f7d4f" ${S2}/>
        ${[.2, .38, .56, .74].map(t => `<path d="M${-w * .8} ${-h * t} Q0 ${-h * t - 6} ${w * .8} ${-h * t}" stroke="#a7c98a" stroke-width="2" fill="none"/>`).join('')}
        <path d="M${-w} 0 Q${-w - 2} ${-h * .6} 0 ${-h}" stroke="#e8d36a" stroke-width="2.5" fill="none"/></g>`;
      return k ? leaf(24, 90, -16, 8) + leaf(58, 84, 18, 8) : leaf(40, 128, 0, 10) + leaf(26, 104, -12, 9) + leaf(56, 110, 10, 9) + leaf(14, 80, -24, 7) + leaf(68, 86, 24, 7); } },

  terra: { cat: 'plant', name: 'Террариум', w: 104, h: 104, kind: 'obj', brk: 'glass', mass: 1, cols: ['#cfefff', '#ffffff', '#6aa36f', '#7a5233'],
    svg() { const g = G();
      return `<defs><radialGradient id="${g}" cx=".3" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#cfefff" stop-opacity=".12"/><stop offset="1" stop-color="#9fd3ff" stop-opacity=".35"/></radialGradient></defs>
        <path d="M14 70 Q10 96 52 100 Q94 96 90 70 Z" fill="#7a5233"/><path d="M14 72 Q30 62 52 66 Q74 62 90 72 Q78 80 52 80 Q26 80 14 72 Z" fill="#6aa36f"/>
        <circle cx="34" cy="68" r="6" fill="#9a9a9a" ${S2}/><circle cx="72" cy="70" r="4" fill="#bdbdbd" ${S2}/>
        <path d="M52 68 Q48 50 40 44 M52 68 Q56 48 66 42 M52 68 Q52 52 54 38 M52 68 Q44 58 34 56 M52 68 Q62 58 72 58" stroke="#8fb89a" stroke-width="3.5" fill="none" stroke-linecap="round"/>
        <circle cx="68" cy="62" r="3" fill="#ff8fab"/>
        <circle cx="52" cy="56" r="46" fill="url(#${g})" ${S3}/>
        <path d="M24 30 Q34 16 50 14" fill="none" stroke="#fff" stroke-width="5" stroke-opacity=".7" stroke-linecap="round"/>
        <ellipse cx="52" cy="12" rx="18" ry="5" fill="#cfefff" fill-opacity=".4" ${S2}/>`; } },

  vase: { cat: 'plant', name: 'Ваза с тюльпанами', w: 84, h: 150, kind: 'obj', brk: 'glass', mass: .9, anim: 'sway', cols: ['#bde0fe', '#ffffff', '#ff4d6d', '#4f9a62'],
    svg() { const g = G(), tul = (x, y, c, r) => `<g transform="translate(${x} ${y}) rotate(${r})"><path d="M0 0 Q-12 -4 -11 -18 L-5 -12 L0 -22 L5 -12 L11 -18 Q12 -4 0 0 Z" fill="${c}" ${S2}/><path d="M-4 -6 Q-2 -14 0 -18" stroke="#fff" stroke-opacity=".5" stroke-width="2"/></g>`;
      return `<defs>${grad(g, '#e3f2ff', '#9ccbf0')}</defs>
        <path d="M42 96 Q36 60 22 38 M42 96 Q44 60 44 28 M42 96 Q50 62 64 40 M42 96 Q30 70 12 62" stroke="#4f9a62" stroke-width="3.5" fill="none"/>
        <path d="M40 80 Q24 70 20 54 Q34 62 40 76 Z M46 76 Q60 62 70 62 Q62 76 48 82 Z" fill="#5fae6f" ${S2}/>
        ${tul(22, 38, '#ff4d6d', -18)}${tul(44, 28, '#ffd166', 0)}${tul(64, 40, '#ff8fab', 16)}${tul(12, 62, '#c77dff', -30)}
        <path d="M30 92 Q26 84 30 80 H54 Q58 84 54 92 Q72 110 66 132 Q62 146 42 146 Q22 146 18 132 Q12 110 30 92 Z" fill="url(#${g})" fill-opacity=".75" ${S3}/>
        <path d="M22 124 Q24 112 30 104 Q42 98 54 104 Q60 112 62 124 Q60 140 42 142 Q24 140 22 124 Z" fill="#7fc8f8" fill-opacity=".45"/>
        <path d="M26 104 Q22 118 26 134" stroke="#fff" stroke-width="4" stroke-opacity=".7" fill="none" stroke-linecap="round"/>`; } },

  /* ---------------- приколы ---------------- */
  bong: { cat: 'fun', name: 'Бонг', w: 70, h: 150, kind: 'obj', brk: 'glass', mass: .9, anim: 'bubble', layers: 2, cols: ['#bfe6ff', '#ffffff', '#7bd389'],
    svg() { const g = G();
      let bub = ''; for (let i = 0; i < 7; i++) bub += `<circle class="ri-bub" style="--d:${(i * .37).toFixed(2)}s" cx="${26 + (i * 7) % 18}" cy="134" r="${1.5 + (i % 3)}" fill="#fff" fill-opacity=".8"/>`;
      return `<defs>${grad(g, '#e6f6ff', '#9ccbe8')}</defs>
        <path d="M26 6 H44 V92 Q66 104 64 128 Q62 148 35 148 Q8 148 6 128 Q4 104 26 92 Z" fill="url(#${g})" fill-opacity=".55" ${S3}/>
        <path d="M24 6 H46 V12 H24 Z" fill="#7bd389" ${S2}/>
        <path d="M10 128 Q10 112 26 104 H44 Q60 112 60 128 Q58 144 35 145 Q12 144 10 128 Z" fill="#7fd3c8" fill-opacity=".45"/>
        ${bub}
        <path d="M40 116 L58 96 L62 100 L46 120 Z" fill="#cfe8f5" fill-opacity=".7" ${S2}/><path d="M56 92 Q60 86 66 92 L62 100 L56 98 Z" fill="#9aa0ab" ${S2}/>
        <path d="M30 14 V88 M14 110 Q14 136 30 142" stroke="#fff" stroke-opacity=".7" stroke-width="3.5" fill="none" stroke-linecap="round"/>
        <path d="M26 40 H44 M26 66 H44" stroke="#7bd389" stroke-width="2.5" opacity=".8"/>`; } },

  cradle: { cat: 'fun', name: 'Маятник Ньютона', w: 116, h: 100, kind: 'obj', brk: false, mass: 1.2, anim: 'cradle', layers: 1, cols: ['#c0c0c8', '#555'],
    svg() { const ball = (x, cls) => `<g class="${cls || ''}" style="transform-origin:${x}px 14px"><path d="M${x - 10} 14 L${x} 72 L${x + 10} 14" fill="none" stroke="#888" stroke-width="1.2"/><circle cx="${x}" cy="74" r="9" fill="#d6d6de" ${S2}/><circle cx="${x - 3}" cy="71" r="3" fill="#fff"/></g>`;
      return `<rect x="6" y="92" width="104" height="8" rx="2" fill="#2b2b33" ${S2}/>
        <path d="M14 92 V14 H102 V92" fill="none" stroke="#9a9aa6" stroke-width="5" stroke-linejoin="round"/><path d="M14 92 V14 H102 V92" fill="none" stroke="${OL}" stroke-width="1.5"/>
        ${ball(40, 'ri-cl')}${ball(52)}${ball(64)}${ball(76, 'ri-cr')}`; } },

  metro: { cat: 'fun', name: 'Метроном', w: 72, h: 124, kind: 'obj', brk: false, mass: 1, anim: 'metro', layers: 6, cols: ['#8a4b2a', '#d9b07a'],
    svg() { const g = G();
      return `<defs>${grad(g, '#9a5a35', '#6e3a1e')}</defs>
        <path d="M24 6 H48 L68 118 H4 Z" fill="url(#${g})" ${S3}/>
        <path d="M28 14 H44 L52 92 H20 Z" fill="#f4ead5" ${S2}/>
        ${[24, 34, 44, 54, 64, 74, 84].map(y => `<path d="M${36 - (y - 10) * .17} ${y} h6" stroke="#8a4b2a" stroke-width="1.2"/>`).join('')}
        <g class="ri-pend" style="transform-origin:36px 96px"><path d="M36 96 L36 12" stroke="#c0a060" stroke-width="3"/><rect x="30" y="34" width="12" height="10" rx="2" fill="#d9b07a" ${S2}/></g>
        <rect x="4" y="96" width="64" height="22" fill="#6e3a1e" ${S3}/><circle cx="36" cy="96" r="4" fill="#c0a060" ${S2}/>
        ${HL('M28 10 L44 10', .3)}`; } },

  flower: { cat: 'fun', name: 'Танцующий цветок', w: 54, h: 104, kind: 'obj', brk: false, mass: .4, nv: 3, anim: 'dance', layers: 4, cols: ['#ffcf3f', '#4f9a62'],
    svg(v) { const [c] = vv('flower', v);
      return `<rect x="10" y="84" width="34" height="18" rx="3" fill="#ff8fab" ${S3}/><rect x="16" y="88" width="22" height="7" fill="#1d3557" ${S2}/><path d="M18 90 h18 M18 93 h18" stroke="#457b9d" stroke-width=".8"/>
        <g class="ri-dance" style="transform-origin:27px 84px">
          <path d="M27 84 Q24 64 27 44" stroke="#4f9a62" stroke-width="4" fill="none"/>
          <g class="ri-leafl" style="transform-origin:26px 66px"><path d="M26 66 Q12 60 8 50 Q20 52 26 62 Z" fill="#6fb97f" ${S2}/></g>
          <g class="ri-leafr" style="transform-origin:28px 70px"><path d="M28 70 Q42 64 46 54 Q34 56 28 66 Z" fill="#6fb97f" ${S2}/></g>
          <g class="ri-fhead" style="transform-origin:27px 30px">${Array.from({ length: 8 }, (_, i) => `<ellipse cx="27" cy="16" rx="6" ry="11" transform="rotate(${i * 45} 27 30)" fill="${c}" ${S2}/>`).join('')}
            <circle cx="27" cy="30" r="10" fill="#fff4d6" ${S2}/><path d="M22 28 Q23.5 26 25 28 M29 28 Q30.5 26 32 28" stroke="${OL}" stroke-width="1.6" fill="none"/>
            <rect x="19" y="24" width="7" height="5" rx="1.5" fill="#111"/><rect x="28" y="24" width="7" height="5" rx="1.5" fill="#111"/><path d="M26 26 h2" stroke="#111" stroke-width="1.5"/>
            <path d="M23 33 Q27 37 31 33" stroke="${OL}" stroke-width="1.6" fill="none"/></g>
        </g>`; } },

  globe: { cat: 'fun', name: 'Снежный шар', w: 86, h: 100, kind: 'obj', brk: 'glass', mass: .9, poke: 'shake', anim: 'snow', cols: ['#cfefff', '#ffffff', '#8a4b2a'],
    svg() { const g = G();
      let flakes = ''; for (let i = 0; i < 16; i++) flakes += `<circle class="ri-flake" style="--x:${(Math.random() * 40 - 20).toFixed(0)}px;--d:${(Math.random() * 3).toFixed(2)}s;--t:${(2.4 + Math.random() * 2).toFixed(2)}s" cx="${(22 + Math.random() * 42).toFixed(1)}" cy="${(14 + Math.random() * 30).toFixed(1)}" r="${(1 + Math.random() * 1.4).toFixed(1)}" fill="#fff"/>`;
      return `<defs><radialGradient id="${g}" cx=".3" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".55" stop-color="#bfe6ff" stop-opacity=".15"/><stop offset="1" stop-color="#7fb8ff" stop-opacity=".4"/></radialGradient></defs>
        <path d="M10 98 L18 70 H68 L76 98 Z" fill="#8a4b2a" ${S3}/><path d="M22 84 H64" stroke="#f2c14e" stroke-width="3"/>
        <circle cx="43" cy="40" r="36" fill="#cfefff" fill-opacity=".25"/>
        <path d="M14 58 Q43 50 72 58 Q70 70 43 74 Q16 70 14 58 Z" fill="#fff"/>
        <path d="M34 62 V48 L43 38 L52 48 V62 Z" fill="#e85d5d" ${S2}/><path d="M32 49 L43 36 L54 49" fill="none" stroke="#fff" stroke-width="3"/><rect x="40" y="52" width="6" height="10" fill="#7a4a2a"/><rect x="45" y="46" width="5" height="5" fill="#ffe66d"/>
        <path d="M60 62 L64 46 L68 62 Z M24 62 L27 50 L30 62 Z" fill="#2d6a4f" ${S2}/>
        <g class="ri-snow">${flakes}</g>
        <circle cx="43" cy="40" r="36" fill="url(#${g})" ${S3}/>
        <path d="M20 22 Q28 10 40 8" fill="none" stroke="#fff" stroke-width="5" stroke-opacity=".75" stroke-linecap="round"/>`; } },

  hourglass: { cat: 'fun', name: 'Песочные часы', w: 54, h: 106, kind: 'obj', brk: 'glass', mass: .7, poke: 'flip', anim: 'sand', cols: ['#e3f2ff', '#ffffff', '#e9c46a', '#8a4b2a'],
    svg() { return `<rect x="4" y="2" width="46" height="9" rx="3" fill="#8a4b2a" ${S3}/><rect x="4" y="95" width="46" height="9" rx="3" fill="#8a4b2a" ${S3}/>
        <path d="M9 11 V95 M45 11 V95" stroke="#6e3a1e" stroke-width="4"/>
        <path d="M14 12 Q14 40 26 52 Q14 64 14 94 H40 Q40 64 28 52 Q40 40 40 12 Z" fill="#e3f2ff" fill-opacity=".35" ${S2}/>
        <g class="ri-sandt"><path d="M17 22 Q18 40 27 50 Q36 40 37 22 Z" fill="#e9c46a"/></g>
        <path class="ri-stream" d="M27 50 V92" stroke="#e9c46a" stroke-width="1.6"/>
        <g class="ri-sandb"><path d="M15 94 Q16 78 27 72 Q38 78 39 94 Z" fill="#e9c46a"/></g>
        <path d="M17 16 Q16 34 22 44" stroke="#fff" stroke-width="2.5" stroke-opacity=".7" fill="none" stroke-linecap="round"/>`; } },

  cube: { cat: 'fun', name: 'Кубик-головоломка', w: 62, h: 62, kind: 'cube', brk: false, mass: .5, poke: 'twist', cols: ['#e63946', '#f1faee', '#ffd60a', '#06d6a0', '#118ab2', '#ff8800'] },

  /* ---------------- шлемы и бюсты (узнаваемые жанры, без чужих персонажей и эмблем) ---------------- */
  ranger: { cat: 'head', name: 'Шлем пустынного рейнджера', w: 104, h: 116, kind: 'fig', brk: false, mass: 1.3, nv: 3, layers: 5, anim: 'glow', cols: ['#2c2a26', '#4a3a2c', '#c0392b'], base: v => figBase(104, 30, '#3a2e22'),
    svg(v) { const [lens, rim] = vv('ranger', v), g = G(), e = G();
      return `<defs>${grad(g, '#3a3732', '#121110', true)}<radialGradient id="${e}" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#fff"/><stop offset=".25" stop-color="${lens}"/><stop offset="1" stop-color="#2a0808"/></radialGradient></defs>
      <path d="M8 116 L18 88 Q52 76 86 88 L96 116 Z" fill="#4a3a2c" ${S3}/><path d="M30 116 L40 88 M74 116 L64 88" stroke="#2e241a" stroke-width="3"/>
      <path d="M22 98 Q14 104 18 112" stroke="#2a2723" stroke-width="7" fill="none" stroke-dasharray="3 2"/><path d="M82 98 Q90 104 86 112" stroke="#2a2723" stroke-width="7" fill="none" stroke-dasharray="3 2"/>
      <path d="M16 58 Q14 10 52 8 Q90 10 88 58 L88 76 Q52 90 16 76 Z" fill="url(#${g})" ${S3}/>
      ${[24, 34, 44].map(y => `<path d="M${22 - y / 12} ${y} Q52 ${y - 12} ${82 + y / 12} ${y}" stroke="#0a0a09" stroke-opacity=".55" stroke-width="2" fill="none"/>`).join('')}
      <path d="M26 44 Q52 36 78 44 L76 80 Q52 96 28 80 Z" fill="#1e1c19" ${S2}/>
      <circle cx="39" cy="56" r="12" fill="${rim}" ${S2}/><circle cx="65" cy="56" r="12" fill="${rim}" ${S2}/>
      <g class="ri-glow"><circle cx="39" cy="56" r="8.5" fill="url(#${e})"/><circle cx="65" cy="56" r="8.5" fill="url(#${e})"/></g>
      <path d="M44 72 L60 72 L59 90 L45 90 Z" fill="#3a3631" ${S2}/><path d="M47 76 H57 M47 80 H57 M47 84 H57" stroke="#1b1916" stroke-width="1.5"/>
      <circle cx="52" cy="96" r="9" fill="#5b554b" ${S2}/><circle cx="52" cy="96" r="4" fill="#2a2723"/>
      <path d="M30 80 Q20 88 24 98" stroke="#2a2723" stroke-width="6" fill="none" stroke-dasharray="2.5 2"/><path d="M74 80 Q84 88 80 98" stroke="#2a2723" stroke-width="6" fill="none" stroke-dasharray="2.5 2"/>
      <path d="M58 20 l6 8 M66 30 l-5 2" stroke="#6b6356" stroke-width="1.5" fill="none"/>
      ${HL('M26 30 Q34 16 50 13', .28)}<circle cx="35" cy="52" r="2.5" fill="#fff" opacity=".8"/><circle cx="61" cy="52" r="2.5" fill="#fff" opacity=".8"/>`; } },

  power: { cat: 'head', name: 'Шлем силовой брони', w: 116, h: 112, kind: 'fig', brk: false, mass: 1.8, nv: 3, layers: 6, anim: 'glow', cols: ['#6f7458', '#3e4232', '#ffb347'], base: v => figBase(116, 34, '#24242c'),
    svg(v) { const [a, b, lamp] = vv('power', v), g = G();
      return `<defs>${grad(g, a, b, true)}</defs>
      <path d="M22 86 Q8 92 12 108 L104 108 Q108 92 94 86 Z" fill="#2e3128" ${S3}/>
      <path d="M24 74 Q10 86 22 100" stroke="#3a3a3a" stroke-width="8" fill="none" stroke-dasharray="4 2"/><path d="M92 74 Q106 86 94 100" stroke="#3a3a3a" stroke-width="8" fill="none" stroke-dasharray="4 2"/>
      <path d="M20 44 Q22 12 58 10 Q94 12 96 44 L100 84 Q58 102 16 84 Z" fill="url(#${g})" ${S3}/>
      <path d="M50 11 L66 11 L64 42 L52 42 Z" fill="${a}" stroke="${OL}" stroke-width="2"/><path d="M53 14 L55 40" stroke="#fff" stroke-opacity=".25" stroke-width="2"/>
      <rect x="28" y="44" width="60" height="18" rx="7" fill="#15171a" ${S2}/>
      <g class="ri-glow"><circle cx="43" cy="53" r="6.5" fill="${lamp}"/><circle cx="73" cy="53" r="6.5" fill="${lamp}"/><circle cx="43" cy="53" r="11" fill="${lamp}" opacity=".25"/><circle cx="73" cy="53" r="11" fill="${lamp}" opacity=".25"/></g>
      <path d="M44 66 L72 66 L68 90 L48 90 Z" fill="#2e3128" ${S2}/>${[52, 58, 64].map(x => `<path d="M${x} 70 V86" stroke="#0e0f0c" stroke-width="2.5"/>`).join('')}
      <rect x="76" y="20" width="16" height="11" rx="2" fill="#2a2c28" ${S2}/><circle cx="84" cy="25.5" r="3.5" fill="#fffbe0" class="ri-glow"/>
      ${[[24, 40], [92, 40], [22, 72], [94, 72], [36, 22], [80, 36]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2" fill="#c8c8b8" stroke="${OL}" stroke-width="1"/>`).join('')}
      <path d="M30 30 l8 -3 M86 64 l6 4 M34 78 l7 1" stroke="#d9d6c6" stroke-opacity=".5" stroke-width="1.5"/>
      ${HL('M28 34 Q34 18 48 14', .35)}`; } },

  composer: { cat: 'head', name: 'Бюст композитора в наушниках', w: 92, h: 138, kind: 'fig', brk: 'ceramic', mass: 1.5, nv: 3, layers: 4, anim: 'bobble', cols: ['#efece4', '#c9c3b5', '#e63946'], base: v => figBase(92, 28, '#2b2b33'),
    svg(v) { const [m, s] = vv('composer', v), g = G();
      return `<defs>${grad(g, m, s)}</defs>
      <rect x="28" y="118" width="36" height="20" rx="2" fill="url(#${g})" ${S3}/><path d="M24 118 H68" stroke="${OL}" stroke-width="3"/>
      <path d="M8 118 Q12 90 46 86 Q80 90 84 118 Z" fill="url(#${g})" ${S3}/><path d="M22 116 Q30 100 46 96 M52 96 Q66 102 70 116 M36 104 Q44 112 40 118" stroke="${s}" stroke-width="2" fill="none"/>
      <rect x="38" y="72" width="16" height="18" fill="${s}" ${S2}/>
      <g class="ri-head">
        <path d="M24 46 Q14 40 18 28 Q12 16 26 12 Q30 2 44 6 Q54 -2 64 8 Q78 8 76 22 Q84 32 74 42 L70 50 Q46 34 26 52 Z" fill="${s}" ${S3}/>
        <ellipse cx="46" cy="52" rx="20" ry="24" fill="url(#${g})" ${S3}/>
        <path d="M30 26 Q38 20 44 26 Q50 18 58 24 Q64 20 68 28" stroke="${s}" stroke-width="3" fill="none"/>
        <path d="M34 46 Q39 42 44 46 M50 46 Q55 42 60 46" stroke="${OL}" stroke-width="2.5" fill="none"/><path d="M35 51 Q39 53 43 51 M51 51 Q55 53 59 51" stroke="${OL}" stroke-width="1.8" fill="none"/>
        <path d="M46 52 L43 62 L48 63" stroke="${OL}" stroke-width="1.8" fill="none"/><path d="M40 68 Q46 66 52 68" stroke="${OL}" stroke-width="2" fill="none"/>
        <path d="M22 50 Q20 14 46 12 Q72 14 70 50" stroke="#2b2b33" stroke-width="5" fill="none"/>
        <rect x="16" y="44" width="11" height="20" rx="5" fill="${vv('composer', v)[2]}" ${S2}/><rect x="65" y="44" width="11" height="20" rx="5" fill="${vv('composer', v)[2]}" ${S2}/>
      </g>
      ${HL('M18 108 Q22 96 34 92', .35)}`; } },

  hoplite: { cat: 'head', name: 'Бюст античного воина', w: 92, h: 140, kind: 'fig', brk: 'ceramic', mass: 1.5, layers: 4, cols: ['#e9e4d8', '#c5bba6', '#b8322f'], base: v => figBase(92, 28, '#2b2b33'),
    svg() { const g = G(), h = G();
      return `<defs>${grad(g, '#f3efe6', '#c5bba6')}${grad(h, '#d8b062', '#8a6424')}</defs>
      <rect x="28" y="120" width="36" height="20" rx="2" fill="url(#${g})" ${S3}/><path d="M24 120 H68" stroke="${OL}" stroke-width="3"/>
      <path d="M6 120 Q10 94 46 90 Q82 94 86 120 Z" fill="url(#${g})" ${S3}/><path d="M60 92 Q74 104 76 120" stroke="#b8322f" stroke-width="6" fill="none"/>
      <rect x="38" y="76" width="16" height="18" fill="#d6cfbf" ${S2}/>
      <path d="M44 4 Q20 6 18 24 Q34 16 46 20 Q60 14 76 22 Q72 4 44 4 Z" fill="#b8322f" ${S2}/>
      ${[0, 1, 2, 3, 4, 5].map(i => `<path d="M${24 + i * 9} ${20 - (i % 2) * 2} l-2 8" stroke="#7d1f1d" stroke-width="1.5"/>`).join('')}
      <path d="M20 40 Q22 20 46 20 Q70 20 72 40 L72 70 Q64 80 58 74 L56 52 Q46 48 36 52 L34 74 Q28 80 20 70 Z" fill="url(#${h})" ${S3}/>
      <path d="M36 52 Q46 48 56 52 L56 60 Q46 58 36 60 Z" fill="#1b1623"/><path d="M44 58 L44 78 L48 78 L48 58 Z" fill="url(#${h})" ${S2}/>
      <path d="M40 80 Q46 86 52 80" stroke="#8a7f6a" stroke-width="2" fill="none"/><path d="M36 76 Q46 92 56 76" fill="#e2dccf" stroke="${OL}" stroke-width="2"/>
      ${HL('M26 36 Q30 26 42 24', .45)}`; } },

  iceking: { cat: 'head', name: 'Бюст ледяного короля', w: 100, h: 142, kind: 'fig', brk: 'ceramic', mass: 1.7, layers: 5, anim: 'glow', cols: ['#bfe6ff', '#2c3a52', '#e8f6ff'], base: v => figBase(100, 30, '#1c2433'),
    svg() { const g = G(), c = G();
      return `<defs>${grad(g, '#4a5a78', '#1c2433', true)}${grad(c, '#e8f6ff', '#6fb4e8', true)}</defs>
      <rect x="32" y="122" width="36" height="20" rx="2" fill="#2c3a52" ${S3}/>
      <path d="M4 122 Q6 98 30 92 L50 100 L70 92 Q94 98 96 122 Z" fill="url(#${g})" ${S3}/>
      <path d="M4 104 L14 86 L22 100 L28 84 L32 96" fill="url(#${c})" ${S2}/><path d="M96 104 L86 86 L78 100 L72 84 L68 96" fill="url(#${c})" ${S2}/>
      <path d="M30 70 Q50 112 70 70 L66 96 Q50 118 34 96 Z" fill="#eef6fb" ${S2}/><path d="M42 86 L46 104 M54 86 L52 106 M48 90 L50 110" stroke="#b9cbd8" stroke-width="1.5"/>
      <path d="M30 44 Q30 24 50 24 Q70 24 70 44 L68 70 Q50 82 32 70 Z" fill="#cfe2ee" ${S3}/>
      <g class="ri-glow"><circle cx="41" cy="50" r="3.5" fill="#7fe0ff"/><circle cx="59" cy="50" r="3.5" fill="#7fe0ff"/><circle cx="41" cy="50" r="8" fill="#7fe0ff" opacity=".3"/><circle cx="59" cy="50" r="8" fill="#7fe0ff" opacity=".3"/></g>
      <path d="M35 44 L46 47 M65 44 L54 47" stroke="#2c3a52" stroke-width="2.5"/><path d="M42 66 Q50 63 58 66" stroke="#6f8597" stroke-width="2" fill="none"/>
      <path d="M26 36 L30 16 L36 30 L42 6 L50 26 L58 6 L64 30 L70 16 L74 36 Q50 30 26 36 Z" fill="url(#${c})" ${S3}/>
      <path d="M42 6 L46 26 M58 6 L54 26" stroke="#fff" stroke-opacity=".7" stroke-width="1.5"/>
      <path d="M28 36 Q50 30 72 36 L72 42 Q50 36 28 42 Z" fill="#2c3a52" ${S2}/><circle cx="50" cy="37" r="3" fill="#7fe0ff" class="ri-glow"/>
      ${HL('M10 116 Q14 104 26 98', .3)}`; } },

  orc: { cat: 'head', name: 'Голова орка', w: 104, h: 118, kind: 'fig', brk: 'ceramic', mass: 1.4, nv: 3, layers: 5, anim: 'chatter', cols: ['#6aa84f', '#3d6b2c', '#efe6cf'], base: v => figBase(104, 30, '#3a2e22'),
    svg(v) { const [sk, dk] = vv('orc', v);
      return `<path d="M24 118 Q26 98 52 94 Q78 98 80 118 Z" fill="#5a4630" ${S3}/><path d="M30 104 L74 104" stroke="#8a6a3c" stroke-width="3" stroke-dasharray="5 3"/>
      <path d="M48 4 Q54 0 58 6 L56 22 L46 22 Z" fill="#1d1d1d" ${S2}/><path d="M48 12 H57" stroke="#c9a03c" stroke-width="3"/>
      <path d="M10 40 L28 46 L26 58 Z" fill="${sk}" ${S3}/><path d="M94 40 L76 46 L78 58 Z" fill="${sk}" ${S3}/><circle cx="14" cy="46" r="3" fill="none" stroke="#c9a03c" stroke-width="2"/>
      <path d="M28 38 Q30 18 52 18 Q74 18 76 38 L78 70 Q70 94 52 96 Q34 94 26 70 Z" fill="${sk}" ${S3}/>
      <path d="M30 44 L48 48 L46 52 Z M74 44 L56 48 L58 52 Z" fill="${dk}" ${S2}/>
      <circle cx="40" cy="54" r="3.5" fill="#ffd23f" class="ri-eyeglow"/><circle cx="64" cy="54" r="3.5" fill="#ffd23f" class="ri-eyeglow"/>
      <path d="M48 58 Q52 66 56 58" stroke="${dk}" stroke-width="2.5" fill="none"/><path d="M60 30 l6 10 M64 32 l-4 4" stroke="${dk}" stroke-width="2"/>
      <g class="ri-jaw"><path d="M34 74 Q52 90 70 74 L68 84 Q52 96 36 84 Z" fill="${dk}" ${S2}/>
        <path d="M38 78 L36 64 L44 76 Z M66 78 L68 64 L60 76 Z" fill="#efe6cf" ${S2}/></g>
      ${HL('M34 28 Q40 22 50 21', .35)}`; } },

  skull: { cat: 'fun', name: 'Череп-копилка', w: 80, h: 92, kind: 'obj', brk: 'ceramic', mass: 1, anim: 'chatter', cols: ['#f1ead8', '#cbbf9f', '#1b1623'],
    svg() { return `<path d="M8 44 Q6 6 40 4 Q74 6 72 44 Q72 58 62 62 L60 72 H20 L18 62 Q8 58 8 44 Z" fill="#f1ead8" ${S3}/>
        <path d="M18 40 Q20 30 32 32 Q36 44 28 50 Q18 50 18 40 Z M62 40 Q60 30 48 32 Q44 44 52 50 Q62 50 62 40 Z" fill="${OL}"/>
        <circle class="ri-eyeglow" cx="26" cy="41" r="3" fill="#ff4d6d"/><circle class="ri-eyeglow" cx="54" cy="41" r="3" fill="#ff4d6d"/>
        <path d="M36 54 L40 46 L44 54 Z" fill="${OL}"/>
        <rect x="34" y="10" width="12" height="3" rx="1.5" fill="${OL}"/>
        <g class="ri-jaw"><path d="M20 70 H60 L58 86 Q40 92 22 86 Z" fill="#e8dfc8" ${S3}/>${[26, 32, 38, 44, 50].map(x => `<path d="M${x + 2} 70 V78" stroke="${OL}" stroke-width="1.5"/>`).join('')}</g>
        <path d="M20 62 H60" ${S2}/>${[26, 32, 38, 44, 50].map(x => `<path d="M${x + 2} 62 V70" stroke="${OL}" stroke-width="1.5"/>`).join('')}
        ${HL('M18 18 Q26 10 36 9', .7)}`; } },

  trophy: { cat: 'fun', name: 'Кубок «Меломан года»', w: 80, h: 118, kind: 'obj', brk: false, mass: 1.3, anim: 'shine', cols: ['#f2c14e', '#b8862b'],
    svg() { const g = G();
      return `<defs>${grad(g, '#fff0a8', '#c9962b')}</defs>
        <path d="M14 14 Q-2 16 4 34 Q10 48 24 50" fill="none" stroke="#c9962b" stroke-width="6"/><path d="M66 14 Q82 16 76 34 Q70 48 56 50" fill="none" stroke="#c9962b" stroke-width="6"/>
        <path d="M14 8 H66 Q66 52 40 62 Q14 52 14 8 Z" fill="url(#${g})" ${S3}/>
        <path d="M34 28 v14 a4 4 0 1 1 -3 -4 V24 l14 -4 v18 a4 4 0 1 1 -3 -4 V25 Z" fill="#8a5a12"/>
        <rect x="34" y="62" width="12" height="20" fill="#c9962b" ${S2}/>
        <path d="M22 82 H58 L62 98 H18 Z" fill="#c9962b" ${S3}/><rect x="12" y="98" width="56" height="18" rx="2" fill="#2b2b33" ${S3}/><rect x="22" y="103" width="36" height="8" rx="1" fill="#f2c14e"/>
        <path class="ri-shine" d="M22 12 Q22 34 32 46" stroke="#fff" stroke-width="4" stroke-opacity=".8" fill="none" stroke-linecap="round"/>`; } },

  rocket: { cat: 'fun', name: 'Ракета-ночник', w: 64, h: 132, kind: 'obj', brk: false, mass: .8, anim: 'rocket', cols: ['#f1faee', '#e63946', '#457b9d'],
    svg() { const g = G();
      return `<defs>${grad(g, '#ffffff', '#c9d3de')}</defs>
        <g class="ri-flame" style="transform-origin:32px 104px"><path d="M22 104 Q32 132 42 104 Z" fill="#ffb703"/><path d="M27 104 Q32 122 37 104 Z" fill="#fff3b0"/></g>
        <path d="M32 4 Q52 24 50 70 L50 98 H14 L14 70 Q12 24 32 4 Z" fill="url(#${g})" ${S3}/>
        <path d="M32 4 Q42 12 46 26 H18 Q22 12 32 4 Z" fill="#e63946" ${S3}/>
        <circle cx="32" cy="48" r="10" fill="#457b9d" ${S3}/><circle class="ri-led" cx="32" cy="48" r="6" fill="#a8dadc"/><circle cx="29" cy="45" r="2" fill="#fff"/>
        <path d="M14 70 L2 96 L14 92 Z M50 70 L62 96 L50 92 Z" fill="#e63946" ${S3}/><rect x="28" y="70" width="8" height="28" fill="#e63946" ${S2}/>
        <rect x="16" y="96" width="32" height="8" fill="#555" ${S2}/>
        ${HL('M20 40 Q20 30 24 22', .6)}`; } }
};
const ITEM_KEYS = Object.keys(ITEMS);
/* ================= движок: поверхности, физика, разбивание, звук, перетаскивание ================= */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const uid = () => Math.random().toString(36).slice(2, 9);
const E = s => (typeof esc === 'function' ? esc(s) : String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'));
const trR = s => { try { return typeof I18N !== 'undefined' && I18N.tr ? I18N.tr(s) : s; } catch (e) { return s; } };
const toastR = m => { if (typeof toast === 'function') toast(m); };
const lowfx = () => !!window.LOWFX || document.documentElement.classList.contains('lowfx');
const MAXN = 48;
const GRAV = 2600;           // px/с²
const FRICT = 1500;          // трение скольжения по полке, px/с²
const BREAK_V = { glass: 760, ceramic: 900, screen: 1350 };
const PERSP = 1500;
const CAT_ZONE = 140;        // место кота справа на верхней полке

let C = null;                // контекст уголка из события room-render
let layer = null, sprite = null;
let B = [];                  // тела-предметы
let SH = [];                 // осколки
let drag = null, hover = null, panEl = null, panOpen = false, panCat = 'fig';
let stateRef = null;
let FR = { bass: 0, level: 0, beat: false, playing: false };
let beatT = [], lastBeatAt = 0, period = 520, nod = 0, snap = 0, beatN = 0, lvS = 0, bS = 0;

/* ---------- поверхности ---------- */
function surfList() {
  const out = [];
  for (const s of (window.RoomSurfaces || [])) {
    if (!s || !isFinite(s.x) || !isFinite(s.y)) continue;
    if (s.id === 'sill' && C && C.state && C.state.window === false) continue;
    out.push(s);
  }
  return out;
}
const surf = id => surfList().find(s => s.id === id) || null;
const zOf = s => s.id === 'cab' ? 62 : s.z0 + (s.z1 - s.z0) * (s.id === 'sill' ? .5 : .56); // на тумбе — задняя часть, за проигрывателем
/* ---------- глубина: предмет стоит ближе или дальше на поверхности (z), сталкивается только с теми, кто рядом по глубине ---------- */
const ALB_FRONT = 84; // альбомы на полке стоят у стены: z до ≈80 (обложки внахлёст и наклонённые)
function dpOf(b) {
  const d = b.def; if (d.dp) return d.dp;
  if (d.tent) return 92; if (d.pot) return d.pot.r * 2; if (d.potBox) return d.potBox.d;
  if (d.kind === 'dev') return 34;
  if (d.base) { try { return clamp(d.base(0).r * 2, 24, 80); } catch (e) {} }
  return d.kind === 'cube' ? d.w : 40;
}
function zRange(s) { return s.id === 'cab' ? [s.z0 + 34, s.z1 - 34] : s.id === 'desk' ? [s.z0 + 24, s.z1 - 20] : [s.z0 + 24, s.z1 - 16]; }
const clampZ = (s, z) => { const [a, c] = zRange(s); return clamp(typeof z === 'number' && isFinite(z) ? z : zOf(s), a, Math.max(a, c)); };
const zHit = (a, c) => Math.abs(a.z - c.z) < (dpOf(a) + dpOf(c)) / 2 - 2;
function playerBox() { let p = null; try { p = C && (typeof C.player === 'function' ? C.player() : C.player); } catch (e) {} return p && isFinite(p.x) && isFinite(p.w) && p.w > 0 ? p : null; }
// занятые места на поверхности (альбомы, место кота, чужие препятствия); z/dp — глубина предмета (без них — как раньше, всё занято)
function blocks(s, z, dp) {
  const out = [], hz = z === undefined ? null : [z - (dp || 40) / 2, z + (dp || 40) / 2];
  if (/^shelf/.test(s.id)) {
    if (s.used > 22 && (!hz || hz[0] < ALB_FRONT)) out.push([s.x - 20, s.x + s.used + 4]);
    if (s.id === 'shelf0') out.push([s.x + s.w - CAT_ZONE, s.x + s.w + 20]);
    const H = C && C.HERO; // рамка супер-альбома: перед ней ничего не ставим
    if (H && isFinite(H.x) && s.y > H.y - 20 && s.y < H.y + (H.s || H.h || 0) + 60) out.push([H.x - 20, H.x + (H.s || H.w || 0) + 20]);
  }
  if (s.id === 'sill') out.push([s.x - 40, sillL]); // левая часть подоконника за кадром: туда не ставим и не толкаем
  if (s.id === 'cab' && C && C.CAB) {
    out.push([C.CAB.x + 755, C.CAB.x + 850]); // лампа
    // проигрыватель: если за ним на тумбе не остаётся места, его ширина занята
    const p = playerBox(); // проигрыватель занимает z от p.z до p.z + p.d
    if (p) { if (!hz || (hz[1] > p.z - 4 && hz[0] < p.z + (p.d || 0) + 4)) out.push([p.x - 4, p.x + p.w + 4]); }
    else out.push([C.CAB.x + 128, C.CAB.x + 732]); // винил шириной 600 по центру x 800
  }
  for (const o of (window.RoomObstacles || [])) if (o && o.surf === s.id && isFinite(o.x0) && isFinite(o.x1)) out.push([o.x0, o.x1]);
  return out;
}
const cw = b => b.def.cw || b.def.w * (b.def.kind === 'pot' ? .7 : .84);

/* ---------- тела ---------- */
// у некоторых предметов вариант меняет не только цвет (горшок конопли): производное описание
let sillL = 108; // мировой x левого края кадра на подоконнике (пересчёт при отрисовке и ресайзе)
const VDEF = {};
function defOf(t, v) {
  const d = ITEMS[t]; if (!d || !d.potV) return d;
  const n = d.nv || 1, i = (((v | 0) % n) + n) % n, k = t + ':' + i;
  return VDEF[k] || (VDEF[k] = Object.assign(Object.create(d), d.potV(i)));
}
function mkBody(o) {
  const def = defOf(o.t, o.v); if (!def) return null;
  return { u: o.u || uid(), t: o.t, v: o.v | 0, def, s: o.s || null, x: +o.x || 0, y: 0, z: 0, a: 0, vx: 0, vy: 0, vz: 0, w: 0,
    st: o.st === 'broken' || o.st === 'floor' ? o.st : 'rest', crack: !!o.crack, hs: o.hs || o.s, hx: isFinite(o.hx) ? +o.hx : +o.x, on: !!o.on, zs: typeof o.z === 'number' && isFinite(o.z) ? o.z : null, el: null, bounces: 0, settleA: 0, wob: 0, past: false, poke: 0 };
}
function bodyOut(b) { return { u: b.u, t: b.t, v: b.v, s: b.st === 'rest' ? b.s : b.hs, x: Math.round(b.st === 'rest' ? b.x : b.hx), st: b.st === 'broken' || b.st === 'floor' ? b.st : 'ok', crack: b.crack ? 1 : 0, hs: b.hs, hx: Math.round(b.hx), z: b.zs != null ? Math.round(b.zs) : undefined, on: b.on ? 1 : undefined }; }
let saveT = 0;
function persist() {
  if (!C || !C.state) return;
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    C.state.items3 = B.filter(b => b.st !== 'drag' || b.s).map(bodyOut);
    try { (window.Room && Room.save ? Room.save : C.save)(); } catch (e) {}
  }, 250);
}
// при первом открытии уголок не пустой: растения и пара фигурок (дальше всё решает пользователь)
const SEED = [['monstera', 'cab', 420], ['snake', 'sill', 200], ['flytrap', 'shelf1', 1330], ['cactus', 'shelf1', 1255], ['sundew', 'shelf0', 1190], ['echev', 'shelf0', 1110], ['pocket', 'shelf1', 1180], ['knight', 'shelf0', 1035]];
function seed() {
  const out = [];
  for (const [t, sid, x] of SEED) {
    const s = surf(sid), b = mkBody({ t }); if (!s || !b) continue;
    B = out; const px = findSpot(s, cw(b), x, b); if (px === null || b.def.h > clearance(s)) continue;
    b.s = b.hs = s.id; b.x = b.hx = px; out.push(b);
  }
  return out.map(bodyOut);
}
// плоские растения уголка (на тумбе и на подоконнике) заменены объёмными предметами: докладываем их и тем, у кого уголок уже был
const MIGR = [['monstera', 'cab', 420], ['snake', 'sill', 200]];
function migrate() {
  if (C.state.items3v >= 2) return;
  C.state.items3v = 2;
  B = C.state.items3.map(mkBody).filter(Boolean);
  for (const [t, sid, x] of MIGR) {
    if (B.some(b => b.t === t)) continue;
    const s = surf(sid), b = mkBody({ t }); if (!s || !b) continue;
    const px = findSpot(s, cw(b), x, b); if (px === null || b.def.h > clearance(s)) continue;
    b.s = b.hs = s.id; b.x = b.hx = px; B.push(b);
  }
  C.state.items3 = B.map(bodyOut); persist();
}
function loadBodies() {
  if (!Array.isArray(C.state.items3)) { C.state.items3 = seed(); C.state.items3v = 2; persist(); }
  migrate();
  const arr = C.state.items3;
  B = arr.slice(0, MAXN).map(mkBody).filter(Boolean);
  for (const b of B) { const s = surf(b.s); if (s) b.y = s.y - b.def.h / 2, b.z = clampZ(s, b.zs); }
}

/* ---------- свободное место ---------- */
// где сидит кот (на полке его место не занимаем)
function catBlock(s) {
  let c = FR && FR.cat; try { if (!c && window.Room && Room.ctx) c = Room.ctx().cat; } catch (e) {}
  if (!c || !isFinite(c.x) || !isFinite(c.y)) return [];
  if (Math.abs(c.y - s.y) > 40 || c.x < s.x - 60 || c.x > s.x + s.w + 60) return [];
  return [[c.x - 75, c.x + 75]];
}
function freeSpans(s, skip, z) {
  const me = skip ? { z, def: skip.def } : null, dp = skip ? dpOf(skip) : 40;
  const occ = blocks(s, z, dp).concat(catBlock(s)).concat(B.filter(b => b !== skip && b.s === s.id && (b.st === 'rest' || (b.st === 'drag' && b.s)) && (z === undefined || !me || zHit(b, me))).map(b => [b.x - cw(b) / 2, b.x + cw(b) / 2]));
  occ.sort((a, b) => a[0] - b[0]);
  const spans = []; let cur = s.x + 6;
  for (const [a, c] of occ) { if (a > cur) spans.push([cur, a]); cur = Math.max(cur, c); }
  if (s.x + s.w - 6 > cur) spans.push([cur, s.x + s.w - 6]);
  return spans;
}
function findSpot(s, w, want, skip, z) {
  let best = null, bd = 1e9;
  for (const [a, c] of freeSpans(s, skip, z)) {
    if (c - a < w + 4) continue;
    const x = clamp(want === undefined ? a + w / 2 + 6 : want, a + w / 2 + 2, c - w / 2 - 2), d = want === undefined ? a : Math.abs(x - want);
    if (d < bd) { bd = d; best = x; }
  }
  return best;
}
function autoPlace(b, prefer) {
  const order = [prefer, b.hs, 'shelf1', 'shelf0', 'desk', 'sill', 'cab'].filter((v, i, a) => v && a.indexOf(v) === i);
  for (const id of order) {
    const s = surf(id); if (!s) continue;
    if (b.def.h > clearance(s)) continue;
    // на подоконнике сначала правый край: левая часть окна обычно за краем экрана
    const [za, zc] = zRange(s), want = id === b.hs ? b.hx : id === 'sill' ? s.x + s.w : undefined;
    // сначала привычная глубина (или сохранённая), потом ближе к краю, потом у стены
    const zs = [id === b.hs && b.zs != null ? clampZ(s, b.zs) : clampZ(s, zOf(s)), zc, za, (za + zc) / 2].filter((v, i, a) => a.findIndex(u => Math.abs(u - v) < 8) === i);
    for (const z of zs) {
      const x = findSpot(s, cw(b), want, b, z);
      if (x !== null) { b.s = s.id; b.x = x; b.y = s.y - b.def.h / 2; b.z = z; b.zs = z; b.a = 0; b.vx = b.vy = b.w = 0; b.st = 'rest'; b.hs = s.id; b.hx = x; return true; }
    }
  }
  return false;
}
// высота над поверхностью до следующей полки
function clearance(s) {
  let c = 1e9;
  for (const o of surfList()) if (o !== s && o.y < s.y && o.x < s.x + s.w && o.x + o.w > s.x) c = Math.min(c, s.y - o.y - 18);
  return c;
}

/* ---------- физика ---------- */
function tip(b, dir) {
  b.st = 'fall'; b.vy = Math.min(b.vy, 0); b.w = (dir || Math.sign(b.vx) || 1) * (2.2 + Math.abs(b.vx) / 160); b.bounces = 0; b.past = false;
  catOff(b);
}
function landOn(b, y0, y1) { // поверхность, которую пересёк низ тела за шаг
  let hit = null;
  const p = playerBox(), L = surfList();
  // крышка проигрывателя/бумбокса: на ней не стоят, но и сквозь неё не пролетают — отскок в сторону
  if (p && isFinite(p.y)) L.push({ id: 'ptop', top: true, x: p.x, y: p.y, w: p.w, z0: p.z, z1: p.z + (p.d || 0) });
  for (const s of L) {
    if (s.y < y0 - .5 || s.y > y1) continue;
    if (b.x < s.x - 4 || b.x > s.x + s.w + 4) continue;
    if (b.z < s.z0 - 30 || b.z > s.z1 + 40) continue;
    if (!hit || s.y < hit.y) hit = s;
  }
  return hit;
}
const halfH = b => { const c = Math.abs(Math.cos(b.a)), sn = Math.abs(Math.sin(b.a)); return (b.def.h * c + b.def.w * sn) / 2; };
function stepFall(b, dt) {
  const hb0 = b.y + halfH(b);
  b.vy += GRAV * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.w * dt; b.z += b.vz * dt;
  if (b.vz) { b.vz *= Math.exp(-dt * .8); if (C && C.CAB && b.z > C.CAB.d + 30) b.past = true; }
  const hb1 = b.y + halfH(b);
  if (b.vy > 0) {
    const s = landOn(b, hb0, hb1);
    if (s) impact(b, s);
  }
  // задевает стоящие предметы
  if (b.vy > 200 || Math.abs(b.vx) > 300) for (const o of B) {
    if (o === b || o.st !== 'rest' || !zHit(o, b)) continue;
    if (Math.abs(o.x - b.x) < (cw(o) + cw(b)) / 2 && Math.abs(o.y - b.y) < (o.def.h + b.def.h) / 2 - 4) {
      const dir = Math.sign(o.x - b.x) || 1, f = clamp(Math.hypot(b.vx, b.vy) * .45 * (b.def.mass || 1) / (o.def.mass || 1) * (b.offTop ? .25 : 1), 0, 700);
      o.vx += dir * f; o.thrown = true; b.vx = -dir * Math.abs(b.vx) * .3 - dir * 60; b.w *= -.6;
      snd('knock', o.def, Math.min(1, f / 600));
    }
  }
  b.ft = (b.ft || 0) + dt;
  if (b.ft > 6 && b.y < 1180) { b.ft = 0; if (!autoPlace(b)) { b.st = 'floor'; hide(b); } persist(); return; } // страховка: не висеть в падении вечно
  if (b.y > 1180) { // упал на пол за кадром
    if (b.def.brk && b.def.brk !== 'screen') { b.st = 'broken'; snd('break', b.def, .55); } else { b.st = 'floor'; snd('thud', b.def, .5); if (b.def.brk === 'screen' && Math.random() < .5) b.crack = true; }
    hide(b); persist(); panelSoon();
  }
}
function impact(b, s) {
  const v = b.vy, br = b.def.brk;
  if (s.top) { // ударился о проигрыватель сверху
    if (br && br !== 'screen' && v > BREAK_V[br]) { shatter(b, s); return; }
    if (br === 'screen' && v > BREAK_V.screen && !b.crack) { b.crack = true; snd('crack', b.def, 1); setCrack(b); }
    b.y = s.y - halfH(b) - 1; b.vy = -Math.max(90, Math.abs(v) * .3); b.w = -b.w * .5 + rnd(-1.5, 1.5);
    const mid = s.x + s.w / 2; b.vx = (b.x >= mid ? 1 : -1) * 300; b.offTop = true; // соскакивает к ближнему краю, без разгона
    if (v > 260) snd(v > 500 ? 'thud' : 'tap', b.def, Math.min(1, v / 1100));
    if (++b.bounces > 18) { if (!autoPlace(b)) { b.st = 'floor'; hide(b); } persist(); }
    return;
  }
  if (b.offTop) { b.offTop = false; b.vx *= .12; } // соскочил с проигрывателя — рядом и остаётся
  const zl = clampZ(s, b.z), dp = dpOf(b);
  let free = !blocks(s, zl, dp).some(([a, c]) => b.x > a && b.x < c);
  if (!free) { // упал на занятое место: пробуем встать перед ним или за ним (перед проигрывателем на тумбе, перед альбомами на полке)
    const [za, zc] = zRange(s), p = s.id === 'cab' ? playerBox() : null;
    const cand = p ? [p.z + p.d + dp / 2 + 6, p.z - dp / 2 - 6] : [zc, za];
    for (const z of cand) if (z >= za && z <= zc && !blocks(s, z, dp).some(([a, c]) => b.x > a && b.x < c)) { b.z = z; free = true; break; }
  } else b.z = zl;
  if (br && br !== 'screen' && v > BREAK_V[br] * (s.id === 'cab' ? .8 : 1)) { shatter(b, s); return; }
  if (br === 'screen' && v > BREAK_V.screen && !b.crack) { b.crack = true; snd('crack', b.def, 1); setCrack(b); }
  if (!free) { // ударился о занятое место (альбомы, тумба с проигрывателем): отскок и дальше вниз
    b.y = s.y - halfH(b) - 1; b.vy = -Math.abs(v) * .3; b.w = -b.w * .6 + rnd(-2, 2);
    { const bl = blocks(s, zl, dp).find(([a, c]) => b.x > a && b.x < c); if (bl) b.vx = (b.x - (bl[0] + bl[1]) / 2 > 0 ? 1 : -1) * Math.max(160, Math.abs(b.vx)); }
    if (++b.bounces > 6) { if (!autoPlace(b)) { b.st = 'floor'; hide(b); } persist(); }
    snd('thud', b.def, Math.min(1, v / 1200));
    return;
  }
  snd(v > 500 ? 'thud' : 'tap', b.def, Math.min(1, v / 1100));
  if (v > 420 && b.bounces < 3) { b.y = s.y - halfH(b) - .5; b.vy = -v * .26; b.w = -b.w * .45 + rnd(-1.5, 1.5); b.vx *= .7; b.bounces++; return; }
  // встал
  b.ft = 0; b.st = 'rest'; b.s = s.id; b.y = s.y - b.def.h / 2; b.z = clampZ(s, b.z); b.zs = b.z; b.vx *= .5; b.vy = 0; b.w = 0;
  b.settleA = b.a; b.a = 0; b.wob = 1;
  if (b.def.h > clearance(s)) b.wob = 1;
  b.hs = s.id; b.hx = b.x;
  catOn(b);
  persist();
}
function stepRest(b, dt) {
  const s = surf(b.s);
  if (!s) { hide(b); return; }
  if (b.vx) {
    b.x += b.vx * dt;
    const f = FRICT * dt * (b.def.kind === 'cube' ? 1.4 : 1);
    b.vx = Math.abs(b.vx) <= f ? 0 : b.vx - Math.sign(b.vx) * f;
    if (!b.vx) { b.hx = b.x; b.thrown = false; persist(); catOn(b); }
  }
  if (b.x < s.x || b.x > s.x + s.w) { if (b.thrown) tip(b, b.x < s.x ? -1 : 1); else { b.vx = 0; if (autoPlace(b)) { if (b.el) { b.trs = ''; place(b); } } else { b.st = 'floor'; hide(b); } persist(); } }
}
// столкновения стоящих на одной поверхности (по оси x) и с занятыми местами
function solve(sid) {
  const s = surf(sid); if (!s) return;
  const arr = B.filter(b => b.s === sid && (b.st === 'rest' || (b.st === 'drag' && b === drag?.b && drag.snapped))).sort((a, b) => a.x - b.x);
  for (let it = 0; it < 4; it++) {
    arr.sort((a, b) => a.x - b.x);
    for (let i = 0; i < arr.length - 1; i++) for (let j = i + 1; j < arr.length; j++) {
      const a = arr[i], c = arr[j], ov = (a.x + cw(a) / 2) - (c.x - cw(c) / 2);
      if (ov <= 0) continue;
      if (!zHit(a, c)) continue; // разная глубина: один стоит перед другим
      const ka = a.st === 'drag' ? 0 : 1, kc = c.st === 'drag' ? 0 : 1, ma = a.def.mass || 1, mc = c.def.mass || 1;
      const wa = ka ? (kc ? mc / (ma + mc) : 1) : 0, wc = kc ? (ka ? ma / (ma + mc) : 1) : 0;
      a.x -= ov * wa; c.x += ov * wc;
      const rel = a.vx - c.vx;
      if (rel > 0) {
        if (!ka) { c.vx = Math.max(c.vx, a.vx); } else if (!kc) { a.vx = Math.min(a.vx, c.vx); }
        else { const e = .35, va = (ma * a.vx + mc * c.vx - mc * e * rel) / (ma + mc), vc = (ma * a.vx + mc * c.vx + ma * e * rel) / (ma + mc); a.vx = va; c.vx = vc; }
        if (a.thrown || c.thrown) a.thrown = c.thrown = true;
        if (rel > 140) snd('clink', rel > 500 ? a.def : c.def, Math.min(1, rel / 900));
      }
    }
    for (const b of arr) for (const [l, r] of blocks(s, b.z, dpOf(b))) {
      const L = b.x - cw(b) / 2, R = b.x + cw(b) / 2;
      if (R <= l || L >= r) continue;
      const toL = R - l, toR = r - L;
      if (toL < toR) { b.x -= toL; if (b.vx > 0) { if (b.vx > 160) snd('clink', b.def, Math.min(1, b.vx / 900)); b.vx = -b.vx * .2; } }
      else { b.x += toR; if (b.vx < 0) { if (b.vx < -160) snd('clink', b.def, Math.min(1, -b.vx / 900)); b.vx = -b.vx * .2; } }
    }
  }
  // не помещаются рядом (тесно): последнего тихо переносим на свободное место
  for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
    const a = arr[i], c = arr[j];
    if (a.st !== 'rest' || c.st !== 'rest' || !zHit(a, c)) continue;
    if (Math.abs(a.x - c.x) < (cw(a) + cw(c)) / 2 - 8) { const m = c.vx ? a : c; m.vx = 0; m.hs = null; if (autoPlace(m)) { if (m.el) { m.trs = ''; place(m); } } else { m.st = 'floor'; hide(m); } persist(); }
  }
  // кого выдавили за край — падает
  for (const b of arr) if (b.st === 'rest' && (b.x < s.x || b.x > s.x + s.w)) {
    if (!b.thrown) { b.vx = 0; if (autoPlace(b)) { if (b.el) { b.trs = ''; place(b); } } else { b.st = 'floor'; hide(b); } persist(); continue; } // выдавило без броска (полка/окно поменялись) — тихо на свободное место
    b.vx = b.vx || (b.x < s.x ? -60 : 60); tip(b);
  }
}
// страховка раз в секунду: предмет «стоит» только на настоящей поверхности и в её пределах.
// Застрявшие (геометрия уголка поменялась, полка сдвинулась, потерянное перетаскивание) тихо возвращаются на полку.
let sanT = 0, sanAt = 0; const missT = {};
function sanity(dt) {
  sanT += dt; const now = performance.now(); if (sanT < 1 && now - sanAt < 1000) return; sanT = 0;
  const el = sanAt ? Math.min(5, (now - sanAt) / 1000) : 1; sanAt = now;
  let ch = false;
  for (const b of B) {
    if (b.st === 'drag' && !(drag && drag.b === b)) { b.st = 'rest'; b.vx = b.vy = 0; }
    if (b.st !== 'rest') continue;
    const s = surf(b.s);
    if (!s && b.s) { missT[b.u] = (missT[b.u] || 0) + el; if (missT[b.u] < 3) continue; } // стол и др. модули добавляют поверхность чуть позже
    delete missT[b.u];
    const half = cw(b) / 2;
    if (s && b.x - half * .4 >= s.x - 2 && b.x + half * .4 <= s.x + s.w + 2 && Math.abs(b.y - (s.y - b.def.h / 2)) < 2) continue;
    if (s && b.hs === s.id) b.hx = clamp(b.hx, s.x + half, s.x + s.w - half);
    b.vx = b.vy = b.w = 0; b.a = 0;
    if (autoPlace(b)) { if (b.el) { b.trs = ''; place(b); } else show(b); } else { b.st = 'floor'; hide(b); }
    ch = true;
  }
  if (ch) persist();
}
const busy = () => !!drag || SH.length > 0 || B.some(b => b.st === 'fall' || b.st === 'drag' || (b.st === 'rest' && b.vx) || b.wob > 0 || b.drop > 0);
function physics(dt) {
  if (!busy()) return; // всё стоит — ничего не считаем и не трогаем DOM
  const n = Math.ceil(dt / (1 / 120)), h = dt / n;
  for (let k = 0; k < n; k++) {
    for (const b of B) { if (b.st === 'rest') stepRest(b, h); else if (b.st === 'fall') stepFall(b, h); }
    const ids = new Set(B.filter(b => b.s && (b.st === 'rest' || b.st === 'drag')).map(b => b.s));
    for (const id of ids) solve(id);
  }
  for (const b of B) {
    if (b.wob > 0) { b.wob = Math.max(0, b.wob - dt * 1.6); }
    if (b.el && b.st !== 'broken' && b.st !== 'floor') place(b);
  }
  shardStep(dt);
}

/* ---------- разбивание и осколки ---------- */
function shatter(b, s) {
  const def = b.def, n = lowfx() ? 7 : def.brk === 'glass' ? 24 : 16;
  const cols = def.cols || ['#ddd'], glass = def.brk === 'glass';
  for (let i = 0; i < n; i++) {
    const sz = rnd(6, glass ? 18 : 22), m = 3 + (Math.random() * 3 | 0), pts = Array.from({ length: m }, (_, j) => { const t = j / m * Math.PI * 2 + rnd(-.4, .4), r = rnd(.45, 1); return `${(50 + Math.cos(t) * 50 * r).toFixed(0)}% ${(50 + Math.sin(t) * 50 * r).toFixed(0)}%`; }).join(',');
    const col = glass ? (i % 3 ? 'rgba(220,240,255,.55)' : cols[i % cols.length]) : cols[i % Math.min(cols.length, 3)];
    addShard(b.x + rnd(-def.w / 3, def.w / 3), s.y - rnd(4, def.h * .6), b.z + rnd(-20, 20), sz, sz * rnd(.5, 1.1), col, pts, glass, s);
  }
  if (def.kind === 'pot') { // земля и листья
    for (let i = 0; i < (lowfx() ? 5 : 14); i++) addShard(b.x + rnd(-20, 20), s.y - rnd(4, 20), b.z + rnd(-15, 15), rnd(3, 7), rnd(3, 6), i % 3 ? '#4a3020' : '#3d2a1c', '50% 0%,100% 50%,50% 100%,0% 50%', false, s, 'soil');
    for (let i = 0; i < (lowfx() ? 3 : 7); i++) addShard(b.x + rnd(-20, 20), s.y - rnd(20, 60), b.z, rnd(10, 18), rnd(5, 9), cols[cols.length - 1], '0% 50%,30% 0%,100% 50%,30% 100%', false, s, 'leaf');
  }
  b.st = 'broken'; hide(b); catOff(b);
  snd('break', def, 1);
  if (!lowfx()) flash(b.x, s.y - 20, b.z, glass);
  persist(); panelSoon();
  toastR(trR('Разбилось: {0}').replace('{0}', trR(def.name)));
}
function addShard(x, y, z, w, h, col, pts, glass, s, kind) {
  const el = document.createElement('i');
  el.className = 'ri-sh' + (glass ? ' gl' : '') + (kind ? ' ' + kind : '');
  el.style.cssText = `width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;background:${col};clip-path:polygon(${pts})`;
  layer && layer.appendChild(el);
  const sp = kind === 'soil' ? 260 : 520;
  SH.push({ el, x, y, z, w: w, h: h, vx: rnd(-sp, sp), vy: rnd(-520, -160), vz: rnd(-60, 160), a: rnd(0, 6), va: rnd(-14, 14), rx: rnd(0, 80), t: 0, rest: false, s: s.id });
}
function shardStep(dt) {
  if (!SH.length) return;
  for (let i = SH.length - 1; i >= 0; i--) {
    const p = SH[i]; p.t += dt;
    if (!p.rest) {
      const y0 = p.y;
      p.vy += GRAV * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.a += p.va * dt;
      if (p.vy > 0) {
        let hit = null;
        for (const s of surfList()) if (s.y >= y0 && s.y <= p.y && p.x > s.x && p.x < s.x + s.w && p.z > s.z0 - 10 && p.z < s.z1 + 10 && (!hit || s.y < hit.y)) hit = s;
        if (hit) {
          p.y = hit.y - 1;
          if (p.vy > 300) { p.vy *= -.25; p.vx *= .5; p.va *= .5; if (Math.random() < .3) tink(p.el.classList.contains('gl')); }
          else { p.vy = 0; p.vx = 0; p.va = 0; p.rest = true; p.rx = 90; }
        }
      }
      if (p.y > 1150) p.t = 99;
    }
    const life = 14, fade = p.t > life - 1.5 ? Math.max(0, (life - p.t) / 1.5) : 1;
    if (p.t >= life) { p.el.remove(); SH.splice(i, 1); continue; }
    p.el.style.transform = `translate3d(${p.x.toFixed(1)}px,${(p.y - p.h).toFixed(1)}px,${p.z.toFixed(1)}px) rotateX(${p.rx.toFixed(0)}deg) rotateZ(${p.a.toFixed(2)}rad)`;
    if (fade < 1) p.el.style.opacity = fade.toFixed(2);
  }
}
function flash(x, y, z, glass) {
  const el = document.createElement('i'); el.className = 'ri-flash' + (glass ? ' gl' : '');
  el.style.transform = `translate3d(${x - 60}px,${y - 60}px,${z + 10}px)`;
  layer.appendChild(el); setTimeout(() => el.remove(), 600);
}
function sweep() { for (const p of SH) p.t = Math.max(p.t, 12.4); }

/* ---------- звук (WebAudio, синтез) ---------- */
let ax = null, axOut = null, noiseB = null, lastSnd = {};
function actx() {
  if (ax) { if (ax.state === 'suspended') ax.resume().catch(() => {}); return ax; }
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ax = new AC(); axOut = ax.createGain(); axOut.gain.value = .5;
    const comp = ax.createDynamicsCompressor(); axOut.connect(comp); comp.connect(ax.destination);
    noiseB = ax.createBuffer(1, ax.sampleRate, ax.sampleRate); const d = noiseB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { ax = null; }
  return ax;
}
function vol() { const v = document.getElementById('vol'); const x = v ? +v.value / (+v.max || 100) : .8; return .25 + clamp(x, 0, 1) * .75; }
function nz(t, dur, type, f, q, g, a, d) {
  const s = ax.createBufferSource(); s.buffer = noiseB; s.loop = true;
  const fl = ax.createBiquadFilter(); fl.type = type; fl.frequency.value = f; if (q) fl.Q.value = q;
  const gg = ax.createGain(); gg.gain.setValueAtTime(.0001, t); gg.gain.exponentialRampToValueAtTime(g, t + (a || .002)); gg.gain.exponentialRampToValueAtTime(.0001, t + (a || .002) + d);
  s.connect(fl); fl.connect(gg); gg.connect(axOut); s.start(t, Math.random() * .5); s.stop(t + dur + .05);
}
function tone(t, f0, f1, d, g, type) {
  const o = ax.createOscillator(), gg = ax.createGain(); o.type = type || 'sine';
  o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + d);
  gg.gain.setValueAtTime(.0001, t); gg.gain.exponentialRampToValueAtTime(g, t + .003); gg.gain.exponentialRampToValueAtTime(.0001, t + d);
  o.connect(gg); gg.connect(axOut); o.start(t); o.stop(t + d + .05);
}
const matOf = def => def.brk === 'glass' ? 'glass' : def.brk === 'ceramic' ? 'ceramic' : def.kind === 'dev' ? 'plastic' : def.kind === 'pot' ? 'ceramic' : def.t === 'trophy' ? 'metal' : 'plastic';
function tink(glass) { if (!actx() || lowfx()) return; const t = ax.currentTime; tone(t, glass ? rnd(3500, 6500) : rnd(1800, 3200), glass ? rnd(3400, 6400) : rnd(1700, 3100), .08, .05 * vol()); }
function snd(kind, def, k) {
  if (!actx()) return;
  const now = performance.now(), key = kind + (def && def.name);
  if (now - (lastSnd[key] || 0) < 60) return; lastSnd[key] = now;
  const t = ax.currentTime + .005, V = vol() * (k === undefined ? 1 : clamp(k, .15, 1)), m = def ? matOf(def) : 'plastic', mass = def ? def.mass || 1 : 1;
  try {
    if (kind === 'break') {
      if (m === 'glass') {
        nz(t, .6, 'highpass', 2600, 0, .55 * V, .001, .45);
        nz(t, .2, 'bandpass', 5200, 3, .4 * V, .001, .12);
        for (let i = 0; i < 12; i++) tone(t + rnd(0, .35), rnd(2800, 7800), rnd(2600, 7600), rnd(.05, .22), rnd(.05, .14) * V);
        tone(t, 180, 90, .12, .25 * V);
      } else {
        nz(t, .5, 'bandpass', 1300, 1.2, .6 * V, .001, .28);
        nz(t, .3, 'lowpass', 500, 0, .5 * V, .001, .18);
        tone(t, 130 / mass, 60, .18, .5 * V);
        for (let i = 0; i < 7; i++) tone(t + rnd(.02, .3), rnd(1500, 3600), rnd(1400, 3400), rnd(.04, .1), rnd(.06, .14) * V);
        for (let i = 0; i < 6; i++) nz(t + rnd(.05, .45), .05, 'bandpass', rnd(2000, 4000), 4, .12 * V, .001, .03);
        if (def.kind === 'pot') nz(t + .04, .5, 'lowpass', 700, 0, .25 * V, .02, .4);
      }
    } else if (kind === 'thud') {
      tone(t, (m === 'metal' ? 220 : 120) / Math.sqrt(mass), 55, .16, .55 * V);
      nz(t, .1, 'lowpass', 1100, 0, .35 * V, .001, .07);
      if (m === 'metal') tone(t, 1240, 1236, .5, .12 * V, 'triangle');
      if (m === 'glass' || m === 'ceramic') tone(t, rnd(1800, 2600), rnd(1700, 2500), .12, .12 * V);
    } else if (kind === 'tap' || kind === 'place') {
      tone(t, 300 / Math.sqrt(mass), 160, .07, .35 * V);
      nz(t, .05, 'bandpass', m === 'plastic' ? 2400 : 1600, 2, .25 * V, .001, .035);
      if (m === 'glass') tone(t, 4200, 4150, .1, .06 * V);
    } else if (kind === 'clink' || kind === 'knock') {
      const f = m === 'glass' ? 3800 : m === 'ceramic' ? 2400 : m === 'metal' ? 1800 : 1300;
      nz(t, .05, 'bandpass', f, 4, .3 * V, .001, .04);
      tone(t, f * .5, f * .48, .06, .14 * V);
    } else if (kind === 'crack') {
      nz(t, .08, 'highpass', 3000, 0, .5 * V, .001, .05); nz(t + .03, .06, 'highpass', 4500, 0, .3 * V, .001, .04);
    } else if (kind === 'pick') {
      nz(t, .04, 'bandpass', 1800, 2, .14 * V, .001, .03);
    } else if (kind === 'squeak') {
      const o = ax.createOscillator(), g = ax.createGain(), l = ax.createOscillator(), lg = ax.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(900, t); o.frequency.linearRampToValueAtTime(1500, t + .12); o.frequency.linearRampToValueAtTime(1100, t + .3);
      l.frequency.value = 38; lg.gain.value = 60; l.connect(lg); lg.connect(o.frequency);
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.25 * V, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .32);
      o.connect(g); g.connect(axOut); o.start(t); l.start(t); o.stop(t + .35); l.stop(t + .35);
    } else if (kind === 'shake') {
      for (let i = 0; i < 5; i++) nz(t + i * .07, .06, 'bandpass', 2200 + i * 200, 1.5, .12 * V, .005, .05);
    } else if (kind === 'flip') {
      nz(t, .3, 'bandpass', 900, 1, .1 * V, .05, .25); tone(t + .28, 420, 300, .08, .2 * V);
    } else if (kind === 'ignite' || kind === 'retract') { // световой меч: гудящий «вжух» вверх или вниз
      const on = kind === 'ignite', o = ax.createOscillator(), o2 = ax.createOscillator(), g = ax.createGain(), f = ax.createBiquadFilter();
      o.type = 'sawtooth'; o2.type = 'sawtooth'; f.type = 'lowpass'; f.Q.value = 6;
      o.frequency.setValueAtTime(on ? 70 : 130, t); o.frequency.exponentialRampToValueAtTime(on ? 120 : 60, t + .35);
      o2.frequency.setValueAtTime(on ? 72 : 133, t); o2.frequency.exponentialRampToValueAtTime(on ? 123 : 61, t + .35);
      f.frequency.setValueAtTime(on ? 300 : 2400, t); f.frequency.exponentialRampToValueAtTime(on ? 2400 : 250, t + .3);
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.16 * V, t + .05); g.gain.exponentialRampToValueAtTime(.0001, t + (on ? .55 : .4));
      o.connect(f); o2.connect(f); f.connect(g); g.connect(axOut); o.start(t); o2.start(t); o.stop(t + .6); o2.stop(t + .6);
      nz(t, .25, 'bandpass', on ? 1200 : 700, 1, .05 * V, .01, .2);
    } else if (kind === 'twist') {
      for (let i = 0; i < 3; i++) nz(t + i * .05, .03, 'bandpass', 2800, 3, .2 * V, .001, .025);
    }
  } catch (e) {}
}

/* ---------- кот ---------- */
const catSet = new Set();
function catOn(b) {
  if (!window.RoomCat || !RoomCat.addSpot || !/^shelf/.test(b.s || '')) return;
  const id = 'fig-' + b.u;
  try {
    RoomCat.addSpot(id, { pos: () => { const s = surf(b.s); const side = b.x > (s ? s.x + s.w / 2 : 900) ? 1 : -1; return [b.x - side * (cw(b) / 2 + 34), s ? s.y : b.y + b.def.h / 2, b.z]; }, act: 'bat', onBat: dir => push(b, dir || 1, rnd(380, 720)) });
    catSet.add(id);
  } catch (e) {}
}
function catOff(b) { const id = 'fig-' + b.u; if (!catSet.has(id)) return; catSet.delete(id); try { window.RoomCat && RoomCat.removeSpot && RoomCat.removeSpot(id); } catch (e) {} }
function push(b, dir, f) {
  if (!b || b.st !== 'rest') return;
  b.vx += dir * f / Math.sqrt(b.def.mass || 1); b.thrown = true; snd('knock', b.def, .5);
}
/* ================= сборка предметов в 3D ================= */
for (const k in ITEMS) ITEMS[k].t = k;
function box(w, h, d, f, cls, style) {
  f = f || {};
  const face = (k, fw, fh, tr) => `<div class="f f-${k}" style="width:${fw}px;height:${fh}px;transform:${tr};${f.all || ''};${f[k] || ''}">${(f.html && f.html[k]) || ''}</div>`;
  return `<div class="bx ${cls || ''}" style="width:${w}px;height:${h}px;${style || ''}">` +
    face('back', w, h, `translateX(${w}px) rotateY(180deg)`) + face('front', w, h, `translateZ(${d}px)`) + face('top', w, d, 'rotateX(90deg)') +
    face('bottom', w, d, `translateY(${h}px) translateZ(${d}px) rotateX(-90deg)`) + face('left', d, h, 'rotateY(-90deg)') + face('right', d, h, `translateX(${w}px) translateZ(${d}px) rotateY(90deg)`) + '</div>';
}
function puck(r, h, top, side, n, innerTop) {
  n = n || 20; let s = '';
  const sw = 2 * Math.PI * r / n + 1.2;
  for (let i = 0; i < n; i++) s += `<i style="left:${(r - sw / 2).toFixed(1)}px;top:${r}px;width:${sw.toFixed(1)}px;height:${h}px;background:${side};transform:rotateZ(${(i / n * 360).toFixed(1)}deg) translateY(${r - .5}px) rotateX(90deg) rotateY(180deg)"></i>`; // наружу лицом: видна передняя половина горшка
  return `<div class="pk" style="width:${2 * r}px;height:${2 * r}px">${s}<div class="pk-top" style="background:${top};transform:translateZ(${h}px)">${innerTop || ''}</div></div>`;
}
const svgOf = (def, v, k, cls) => `<svg class="${cls || ''}" width="${def.w}" height="${def.h}" viewBox="0 0 ${def.w} ${def.h}" overflow="visible">${def.svg(k ? 1 : v, k)}</svg>`;
// толщина фигурки: тёмные копии силуэта за лицевой стороной (через <use>, дёшево)
function ensureSym(def, v) {
  const id = `ri-sy-${def.t}-${v}`;
  if (!sprite) { sprite = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); sprite.setAttribute('width', '0'); sprite.setAttribute('height', '0'); sprite.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'; sprite.setAttribute('aria-hidden', 'true'); document.body.appendChild(sprite); }
  if (!sprite.querySelector('#' + id)) {
    // тёмный силуэт без CSS-фильтров (фильтры на 3D-слоях дорого стоят): перекрашиваем заливки и обводки
    const dark = def.dark || '#262230';
    const body = def.svg(v).replace(/<g class="ri-blade">[\s\S]*?<!--\/blade-->/, '').replace(/class="[^"]*"/g, '').replace(/fill="(?!none)[^"]*"/g, `fill="${dark}"`).replace(/stroke="(?!none)[^"]*"/g, `stroke="${dark}"`).replace(/fill-opacity="[^"]*"|stroke-opacity="[^"]*"|opacity="[^"]*"/g, '');
    sprite.insertAdjacentHTML('beforeend', `<symbol id="${id}" viewBox="0 0 ${def.w} ${def.h}" overflow="visible">${body}</symbol>`);
  }
  return id;
}
function cubeHtml(def) {
  const S = def.w, cols = def.cols, face = (seed) => `<div class="cb-g">${Array.from({ length: 9 }, (_, i) => `<i style="background:${cols[(seed * 3 + i * 7 + (i > 4 ? seed : 0)) % 6]}"></i>`).join('')}</div>`;
  return `<div class="ri-cube" style="width:${S}px;height:${S}px;transform:translate3d(0,0,${-S / 2}px)">${box(S, S, S, { all: 'background:#141418', html: { front: face(0), top: face(1), left: face(2), right: face(3), back: face(4), bottom: face(5) } })}</div>`;
}
const htmlCache = {};
function bodyHtml(b) {
  const def = b.def, v = b.v % (def.nv || 1), key = def.t + ':' + v + (lowfx() ? ':l' : '');
  if (htmlCache[key]) return htmlCache[key];
  const W = def.w, H = def.h, low = lowfx();
  let base = '', sw = '';
  const shadow = `<i class="ri-shd" style="width:${W * 1.1}px;left:${-W * .05}px;top:${H}px"></i>`;
  if (def.kind === 'fig' || def.kind === 'obj' || def.kind === 'dev') {
    if (def.base) { const p = def.base(v); base = `<div class="ri-base" style="transform:translate3d(${W / 2 - p.r}px,${H}px,${-p.r}px) rotateX(90deg)">${puck(p.r, p.h, p.top, p.side, low ? 8 : 14)}</div>`; }
    // толщина по контуру рисунка (у устройств — корпус), без прямоугольных граней
    const dev = def.kind === 'dev', n = low ? (dev ? 1 : 0) : dev ? Math.min(5, Math.round((def.d || 16) / 3.5)) : Math.min(3, def.layers || 3), step = dev ? 3.2 : 2.8, sid = n ? ensureSym(def, v) : '';
    for (let i = n; i >= 1; i--) sw += `<svg class="ri-ly" width="${W}" height="${H}" style="transform:translateZ(${(-i * step).toFixed(1)}px)"><use href="#${sid}"/></svg>`;
    sw += svgOf(def, v, 0, 'ri-fr');
    if (def.base) sw = `<div class="ri-up" style="transform:translateY(${-def.base(v).h}px)">${sw}</div>`;
    if (dev && def.stand) { // стоит на прозрачной подставке, чуть откинувшись назад
      base = `<div class="ri-stand" style="transform:translate3d(${W * .3}px,${H - 5}px,${-26}px)">${box(W * .4, 5, 30, { all: 'background:rgba(190,215,235,.35)' })}</div>`;
      sw = `<div class="ri-dev" style="width:${W}px;height:${H}px;transform:rotateX(10deg)">${sw}</div>`;
    }
  } else if (def.kind === 'pot') {
    if (def.pot) { const p = def.pot; base = `<div class="ri-base" style="transform:translate3d(${W / 2 - p.r}px,${H}px,${-p.r}px) rotateX(90deg)">${puck(p.r, p.h, p.top, p.side, low ? 10 : 18, '<i class="ri-soil"></i>')}</div>`; }
    if (def.potBox) { const p = def.potBox, wd = p.wood ? `repeating-linear-gradient(180deg,${p.col} 0 11px,${shade(p.col)} 11px 12px)` : `linear-gradient(${p.col},${shade(p.col)})`; base = `<div class="ri-base" style="transform:translate3d(${(W - p.w) / 2}px,${H - p.h}px,${-p.d / 2}px)">${box(p.w, p.h, p.d, { all: `background:${p.wood ? wd : p.col}`, top: 'background:radial-gradient(circle at 40% 40%,#5a3c26,#2e1f14 75%)', front: `background:${wd}` })}</div>`; }
    if (def.pot && def.pot.bag) base = base.replace('class="ri-base"', 'class="ri-base ri-bag"');
    if (def.tent) base += tentHtml(W, H, low);
    sw = svgOf(def, v, 0, 'ri-fr');
    // боковые листья — две перекрещенные плоскости, ужатые, чтобы стебли не вылезали из горшка
    if (!low && def.cross) sw = `<div class="ri-x" style="transform:rotateY(58deg) scaleX(.6)">${svgOf(def, v, 1, 'ri-fr ri-bk')}</div><div class="ri-x" style="transform:rotateY(-58deg) scaleX(.6)">${svgOf(def, v, 1, 'ri-fr ri-bk ri-mir')}</div>` + sw;
  } else if (def.kind === 'cube') {
    sw = cubeHtml(def);
  }
  if (def.poke === 'saber') { const col = (V[def.t] && vv(def.t, v)[1]) || '#5ce1ff'; base += `<i class="ri-sglow" style="left:${W * .75 - 70}px;top:-30px;background:radial-gradient(ellipse at 50% 45%, ${col}aa, ${col}44 38%, transparent 70%)"></i>`; }
  const html = `${shadow}${base}<div class="ri-sw">${sw}</div>`;
  htmlCache[key] = html;
  return html;
}
// гроубокс: палатка с серебристой изнанкой, открытая спереди, сверху светодиодная панель
function tentHtml(W, H, low) {
  const tw = W + 14, th = H + 12, td = 92, F = (cls, w, h, tr) => `<i class="tn ${cls}" style="width:${w}px;height:${h}px;transform:${tr}"></i>`;
  let s = F('tn-in tn-back', tw, th, 'none')
    + F('tn-in tn-side', td, th, `translateZ(${td}px) rotateY(90deg)`) + F('tn-in tn-side tn-r', td, th, `translateX(${tw}px) rotateY(-90deg)`)
    + F('tn-in tn-top', tw, td, `translateZ(${td}px) rotateX(-90deg)`)
    + F('tn-out', td, th, 'rotateY(-90deg)') + F('tn-out tn-vent', td, th, `translateX(${tw}px) translateZ(${td}px) rotateY(90deg)`) + F('tn-out', tw, td, 'rotateX(90deg)')
    + F('tn-frame', tw, th, `translateZ(${td}px)`) + F('tn-roll', tw, 16, `translate3d(0,-4px,${td + 2}px)`);
  // лампа: тонкий корпус и светящееся дно
  s += `<div class="tn-led" style="transform:translate3d(${tw * .16}px,14px,${td * .3}px)">${box(tw * .68, 6, td * .4, { all: 'background:#1a1a1e', bottom: 'background:radial-gradient(#ffd0ff,#d070ff 45%,#8a3cff);box-shadow:0 0 18px #c060ff' }, 'tn-lb')}</div>`;
  if (!low) s += F('tn-glow', tw - 10, th - 30, `translate3d(5px,20px,${td * .55}px)`);
  return `<div class="ri-tent" style="transform:translate3d(-7px,-12px,${-td / 2}px)">${s}</div>`;
}
function shade(c) { const n = parseInt(c.slice(1), 16), f = .7; return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(x => Math.round(x * f).toString(16).padStart(2, '0')).join(''); }
function mkEl(b) {
  b.varsOn = false;
  const def = b.def, el = document.createElement('div');
  el.className = `ri-it k-${def.kind} t-${def.t}${def.anim ? ' a-' + def.anim : ''}${b.on ? ' on' : ''}`;
  el.dataset.u = b.u;
  el.title = trR(def.name);
  el.innerHTML = `<div class="ri-b" style="width:${def.w}px;height:${def.h}px;transform:translate(${-def.w / 2}px,${-def.h / 2}px)">${bodyHtml(b)}</div>`;
  b.el = el;
  if (b.crack) setCrack(b);
  return el;
}
function setCrack(b) { if (b.el) b.el.querySelectorAll('.ri-crack').forEach(g => g.style.display = b.crack ? '' : 'none'); }
function place(b) {
  const wob = b.wob > 0 && !lowfx() ? Math.sin(b.wob * 22) * b.wob * .09 * Math.sign(b.settleA || 1) : 0;
  let lift = b.st === 'drag' ? -4 : 0;
  if (b.drop > 0) { b.drop = Math.max(0, b.drop - .045); lift -= 70 * b.drop * b.drop; }
  const tr = `translate3d(${b.x.toFixed(1)}px,${(b.y + lift).toFixed(1)}px,${b.z.toFixed(1)}px) rotateZ(${(b.a + wob).toFixed(3)}rad)`;
  if (tr !== b.trs) { b.trs = tr; b.el.style.transform = tr; }
}
function hide(b) { if (b.el) { b.el.remove(); b.el = null; b.trs = ''; } catOff(b); }
function show(b) {
  if (!layer) return;
  if (!b.el) mkEl(b);
  if (!b.el.isConnected) layer.appendChild(b.el);
  b.trs = ''; place(b);
}
function rebuild() {
  if (!C || !C.world) return;
  if (!layer || !layer.isConnected) {
    layer = document.createElement('div'); layer.className = 'ri-layer g3';
    C.world.appendChild(layer);
    layer.addEventListener('pointerdown', onDown);
    layer.addEventListener('contextmenu', onCtx);
    layer.addEventListener('wheel', onWheel, { passive: false });
    layer.addEventListener('pointerover', e => { const it = e.target.closest('.ri-it'); hover = it ? B.find(b => b.u === it.dataset.u) : null; });
    layer.addEventListener('pointerout', e => { if (!e.relatedTarget || !layer.contains(e.relatedTarget)) hover = null; });
    layer.addEventListener('dblclick', e => { if (e.target.closest('.ri-sh')) sweep(); });
    for (const p of SH) layer.appendChild(p.el);
  }
  for (const b of B) {
    if (b.st === 'broken' || b.st === 'floor') { hide(b); continue; }
    if (b.st === 'rest' && !surf(b.s)) { hide(b); continue; }
    if (b.st === 'rest') { const s = surf(b.s); b.y = s.y - b.def.h / 2; b.z = clampZ(s, b.zs); }
    b.el = null; show(b);
    if (b.st === 'rest') catOn(b);
  }
  layer.classList.toggle('low', lowfx());
  markShelves();
}
function markShelves() {
  if (!C || !C.world) return;
  C.world.querySelectorAll('.rm-shelf[data-sh]').forEach(el => el.classList.toggle('ri-has', B.some(b => b.st === 'rest' && b.s === 'shelf' + el.dataset.sh)));
}

/* ---------- музыка: общие переменные для анимаций ---------- */
// анимации, которым нужны переменные музыки (остальные — обычные CSS-циклы)
// sway / float / bob — чистый CSS (компоситор), им переменные не пишем
const MUS = { bobble: 1, beckon: 1, cape: 1, wave: 1, saber: 1, robot: 1, roar: 1, glow: 1, snap: 1, bloom: 1, cradle: 1, metro: 1, dance: 1, chatter: 1, rocket: 1 };
let perKey = 0;
let swPh = 0, varKey = '', varAcc = 0;
function music(dt) {
  if (!layer) return;
  const playing = !!FR.playing, now = performance.now();
  lvS += ((playing ? FR.level || 0 : 0) - lvS) * Math.min(1, dt * 8);
  bS += ((playing ? FR.bass || 0 : 0) - bS) * Math.min(1, dt * 12);
  if (playing && FR.beat && now - lastBeatAt > 220) {
    if (lastBeatAt) { const p = now - lastBeatAt; if (p > 260 && p < 1100) { beatT.push(p); if (beatT.length > 8) beatT.shift(); period = beatT.slice().sort((a, b) => a - b)[beatT.length >> 1]; } }
    lastBeatAt = now; nod = 1; beatN++; if (beatN % 4 === 0) snap = 1;
    swPh = Math.round(swPh); // фаза качания подстраивается под долю
  }
  nod *= Math.exp(-dt * 7); snap *= Math.exp(-dt * 3.2);
  const amp = playing ? clamp(.35 + lvS * 1.6, 0, 1) : 0;
  swPh += dt * 1000 / period;
  const swing = Math.sin(swPh * Math.PI) * amp;
  if (lowfx()) { if (varKey !== 'low') { varKey = 'low'; layer.style.cssText = '--nod:0;--sw:0;--lv:0;--b:0;--snap:0'; layer.classList.remove('play'); perKey = 0; } return; }
  // переменные музыки пишем только фигуркам с анимацией частей, только изменившиеся и не чаще ~15 раз в секунду
  if (layer.classList.contains('play') !== playing) layer.classList.toggle('play', playing);
  { const pk = Math.round(period / 40) * 40; if (pk !== perKey) { perKey = pk; layer.style.setProperty('--per', pk + 'ms'); } }
  varAcc += dt; if (varAcc < .066) return; varAcc = 0; // ~15 раз в секунду, шаг 0.1 и только при изменении
  const vals = [nod, swing, lvS, bS, snap].map(v => Math.abs(v) < .05 ? 0 : Math.round(v * 10) / 10), key = vals.join();
  if (key !== varKey) {
    const old = varKey && varKey !== 'low' ? varKey.split(',').map(Number) : [];
    varKey = key;
    const names = ['--nod', '--sw', '--lv', '--b', '--snap'], ch = names.map((k, i) => old[i] !== vals[i]);
    for (const b of B) if (b.el && b.def.anim && MUS[b.def.anim]) { const st = b.el.style; names.forEach((k, i) => { if (ch[i] || !b.varsOn) st.setProperty(k, vals[i]); }); b.varsOn = true; }
  }
}

/* ---------- мышь и палец ---------- */
function porig() {
  const o = (C.stage && (C.stage.style.perspectiveOrigin || getComputedStyle(C.stage).perspectiveOrigin)) || '800px 300px';
  const m = o.match(/(-?[\d.]+)px\s+(-?[\d.]+)px/);
  return m ? [+m[1], +m[2]] : [800, 300];
}
function ptr(e, z) { // точка экрана → мир на глубине z
  const tw = (window.Room && Room.toWorld) || C.toWorld;
  const [wx, wy] = tw(e.clientX, e.clientY), [ox, oy] = porig(), k = (PERSP - z) / PERSP;
  return [ox + (wx - ox) * k, oy + (wy - oy) * k];
}
// глубина по мыши: на какой глубине z луч из-под курсора пересекает поверхность (низ предмета на высоте поверхности)
function depthAt(e, S, oy, h) {
  const [za, zc] = zRange(S); if (zc - za < 40) return null;
  const tw = (window.Room && Room.toWorld) || C.toWorld; if (!tw) return null;
  const [, wy] = tw(e.clientX, e.clientY), [, py] = porig(), target = S.y - h / 2 + oy;
  if (Math.abs(wy - py) < 1) return null;
  // насколько сдвигается картинка на экране при переходе от задней к передней кромке: мало — мышью глубину не задать
  if (Math.abs(target - py) * (zc - za) / PERSP < 45) return null;
  const k = (target - py) / (wy - py); if (!(k > 0)) return null;
  return PERSP * (1 - k);
}
function onWheel(e) { // колесо над предметом — ближе / дальше
  const it = e.target.closest && e.target.closest('.ri-it'); if (!it) return;
  const b = B.find(x => x.u === it.dataset.u); if (!b || !b.s || !(b.st === 'rest' || b.st === 'drag')) return;
  const s = surf(b.s); if (!s) return;
  e.preventDefault(); e.stopPropagation();
  const z0 = b.z; b.z = clampZ(s, b.z + (e.deltaY < 0 ? -1 : 1) * Math.min(40, Math.abs(e.deltaY) * .25 + 8)); b.zs = b.z;
  if (blocks(s, b.z, dpOf(b)).some(([l, r]) => b.x + cw(b) / 2 > l && b.x - cw(b) / 2 < r)) b.z = b.zs = z0; // упёрлись (альбомы, проигрыватель)
  if (b.z !== z0) { solve(b.s); for (const o of B) if (o.s === b.s && o.el) place(o); b.hs = b.s; b.hx = b.x; persistSoon(); }
}
let pzT = 0; function persistSoon() { clearTimeout(pzT); pzT = setTimeout(persist, 400); }
function onDown(e) {
  const it = e.target.closest('.ri-it');
  if (!it) { if (e.target.closest('.ri-sh')) { e.stopPropagation(); sweep(); } return; }
  if (e.button !== 0) return;
  const b = B.find(x => x.u === it.dataset.u); if (!b) return; // падающий тоже можно поймать
  e.preventDefault(); e.stopPropagation();
  actx();
  startDrag(b, e, false);
}
function startDrag(b, e, fromPan) {
  const [px, py] = ptr(e, b.z || 90);
  drag = { b, ox: fromPan ? 0 : px - b.x, oy: fromPan ? b.def.h * .2 : py - b.y, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: fromPan, vx: 0, vy: 0, lx: px, ly: py, lt: performance.now(), snapped: !fromPan && b.st === 'rest', fromPan, pid: e.pointerId };
  if (b.st === 'rest') catOff(b);
  b.st = 'drag'; b.vx = b.vy = 0; b.w = 0; b.ft = 0; b.drop = 0;
  if (!fromPan) snd('pick', b.def, .6);
  document.body.classList.add('ri-dragging');
  if (b.el) b.el.classList.add('held');
  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', onUp, true);
}
function onMove(e) {
  if (!drag) return;
  e.stopPropagation();
  const b = drag.b;
  if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
  drag.moved = true;
  const [px, py] = ptr(e, b.z || 90), now = performance.now(), dt = Math.max(1, now - drag.lt) / 1000;
  drag.vx = drag.vx * .6 + ((px - drag.lx) / dt) * .4; drag.vy = drag.vy * .6 + ((py - drag.ly) / dt) * .4;
  drag.lx = px; drag.ly = py; drag.lt = now;
  let tx = px - drag.ox, ty = py - drag.oy;
  // ищем поверхность под низом предмета
  const bottom = ty + b.def.h / 2;
  let S = null, best = 1e9;
  for (const s of surfList()) {
    if (tx < s.x - 6 || tx > s.x + s.w + 6) continue;
    const d = bottom - s.y;
    if (d < -34 || d > 46) continue;
    if (b.def.h > clearance(s) + 6) continue;
    if (Math.abs(d) < best) { best = Math.abs(d); S = s; }
  }
  if (S) {
    if (b.s !== S.id || !drag.snapped) snd('tap', b.def, .25);
    const was = b.s;
    drag.snapped = true; b.s = S.id; b.y = S.y - b.def.h / 2;
    // глубина: где поверхность хорошо видна сверху (тумба, стол) — по положению мыши; иначе колесо мыши
    let z = was === S.id ? b.z : clampZ(S, b.zs != null && b.hs === S.id ? b.zs : zOf(S));
    const zp = depthAt(e, S, drag.oy, b.def.h); if (zp !== null) z = zp;
    b.z = clampZ(S, z); b.zs = b.z;
    // не заезжаем в занятые места (альбомы и т.п.)
    const half = cw(b) / 2;
    for (const [l, r] of blocks(S, b.z, dpOf(b))) if (tx + half > l && tx - half < r) tx = (tx < (l + r) / 2) ? l - half : r + half;
    b.vx = clamp(drag.vx, -2000, 2000);
    b.x = tx; b.a += (0 - b.a) * .5;
  } else {
    drag.snapped = false; b.s = null;
    b.x = tx; b.y = ty;
    b.a += (clamp(-drag.vx / 2600, -.45, .45) - b.a) * .3;
  }
  const overPan = panOpen && panEl && e.clientX >= panEl.getBoundingClientRect().left && e.clientY >= panEl.getBoundingClientRect().top;
  if (b.el) b.el.classList.toggle('to-box', !!overPan);
  drag.overPan = overPan;
  if (b.el) place(b);
}
function onUp(e) {
  if (!drag) return;
  e.stopPropagation();
  window.removeEventListener('pointermove', onMove, true); window.removeEventListener('pointerup', onUp, true); window.removeEventListener('pointercancel', onUp, true);
  document.body.classList.remove('ri-dragging');
  const d = drag, b = d.b; drag = null;
  if (b.el) b.el.classList.remove('held', 'to-box');
  if (d.overPan || (d.fromPan && !d.moved)) { removeBody(b, !d.fromPan); return; }
  if (!d.moved) { // просто клик
    b.st = b.s ? 'rest' : 'fall';
    poke(b); if (b.st === 'rest') catOn(b);
    return;
  }
  const quiet = performance.now() - d.lt > 90; // мышь остановилась перед отпусканием
  if (d.snapped && b.s) {
    b.st = 'rest'; b.vx = quiet ? 0 : clamp(d.vx, -1600, 1600) * .8; b.thrown = !!b.vx;
    b.hs = b.s; b.hx = b.x; snd('place', b.def, .7);
    if (!b.vx) catOn(b);
  } else {
    b.st = 'fall'; b.vx = quiet ? 0 : clamp(d.vx, -1500, 1500); b.vy = quiet ? 0 : clamp(d.vy, -1400, 1400); b.w = b.vx / 260 + rnd(-.5, .5); b.bounces = 0; b.past = false;
  }
  persist(); panelSoon();
}
function onCtx(e) {
  const it = e.target.closest('.ri-it'); if (!it) return;
  e.preventDefault(); e.stopPropagation();
  const b = B.find(x => x.u === it.dataset.u); if (!b || !b.def.nv) return;
  b.v = (b.v + 1) % b.def.nv; b.def = defOf(b.t, b.v); const was = b.el; b.el = null; mkEl(b); if (was) was.replaceWith(b.el); b.trs = ''; place(b);
  if (b.def.vn) toastR(trR(b.def.vn[b.v % b.def.nv]));
  snd('twist', b.def, .5); persist();
}
function poke(b) {
  const p = b.def.poke, el = b.el;
  if (p === 'squeak') { snd('squeak', b.def); if (el) { el.classList.remove('pk-sq'); void el.offsetWidth; el.classList.add('pk-sq'); } return; }
  if (p === 'shake') { snd('shake', b.def); if (el) { el.classList.remove('pk-sh'); void el.offsetWidth; el.classList.add('pk-sh'); setTimeout(() => el.classList.remove('pk-sh'), 4000); } return; }
  if (p === 'saber') { b.on = !b.on; if (el) el.classList.toggle('on', b.on); snd(b.on ? 'ignite' : 'retract', b.def, FR.playing ? .35 : 1); persist(); return; }
  if (p === 'flip') { snd('flip', b.def); if (el) el.classList.toggle('pk-fl'); return; }
  if (p === 'twist') { snd('twist', b.def); if (el) { const c = el.querySelector('.ri-cube'); b.poke = (b.poke || 0) + 1; if (c) c.style.transform = `translate3d(0,0,${-b.def.w / 2}px) rotateY(${b.poke * 90}deg) rotateX(${(b.poke % 2) * 90}deg)`; } return; }
  // по умолчанию: подпрыгнуть
  if (b.st === 'rest') { b.st = 'fall'; b.vy = -380; b.w = rnd(-1.2, 1.2); b.bounces = 2; b.past = false; snd('tap', b.def, .4); }
}

/* ---------- добавление и удаление ---------- */
function addItem(t, v, e) {
  if (B.length >= MAXN) { toastR(trR('Больше предметов не помещается: убери что-нибудь')); return null; }
  const def = ITEMS[t]; if (!def) return null;
  const b = mkBody({ t, v: v || 0 });
  B.push(b);
  if (e) { // тянем прямо из панели
    const [px, py] = ptr(e, 90); b.x = px; b.y = py; b.z = 90; b.s = null; b.st = 'drag';
    show(b); startDrag(b, e, true);
    return b;
  }
  if (!autoPlace(b)) { B.pop(); toastR(trR('Нет свободного места: подвинь альбомы или предметы')); return null; }
  b.drop = 1; b.wob = .6; b.settleA = .2; // опускается сверху на своё место
  show(b); snd('place', def, .5); catOn(b); persist(); panelSoon();
  return b;
}
function removeBody(b, sound) {
  catOff(b); hide(b);
  B = B.filter(x => x !== b);
  if (sound) snd('pick', b.def, .6);
  persist(); panelSoon();
}
function restoreAll() {
  let n = 0, fail = 0;
  for (const b of B) {
    if (b.st !== 'broken' && b.st !== 'floor') continue;
    b.crack = false;
    if (autoPlace(b, b.hs)) { b.drop = 1; b.wob = .6; b.settleA = .2; b.el = null; show(b); catOn(b); n++; } else fail++;
  }
  if (n) snd('place', ITEMS.hero, .6);
  if (fail) toastR(trR('Не всё поместилось: освободи место на полках'));
  sweep(); persist(); panelSoon();
}

/* ---------- панель «Предметы» ---------- */
let panelT = 0;
function panelSoon() { clearTimeout(panelT); panelT = setTimeout(() => { renderPanel(); markShelves(); }, 120); }
function preview(def) {
  if (def.kind === 'cube') return `<svg viewBox="0 0 60 60" width="60" height="60"><path d="M30 4 L56 18 L30 32 L4 18 Z" fill="#ffd60a" stroke="${OL}" stroke-width="2"/><path d="M4 18 L30 32 L30 58 L4 44 Z" fill="#e63946" stroke="${OL}" stroke-width="2"/><path d="M56 18 L30 32 L30 58 L56 44 Z" fill="#118ab2" stroke="${OL}" stroke-width="2"/><path d="M13 22.5 L39 9 M21.7 27 L47.6 13.5 M13 13.5 L39 27 M21.7 9 L47.6 22.5 M4 26.7 L30 40.7 M4 35.3 L30 49.3 M12.7 22.3 V48.5 M21.3 26.7 V53 M30 40.7 L56 26.7 M30 49.3 L56 35.3 M38.7 27.7 V53.7 M47.3 22.7 V49" stroke="${OL}" stroke-width="1.2" fill="none"/></svg>`;
  let pot = '';
  if (def.pot) { const p = def.pot, w = p.r * 2, x = (def.w - w) / 2, y = def.h - p.h; const col = (p.side.match(/#[0-9a-f]{6}/gi) || ['#b5654a'])[1] || '#b5654a'; pot = `<path d="M${x} ${y} H${x + w} L${x + w - 6} ${def.h} H${x + 6} Z" fill="${col}" stroke="${OL}" stroke-width="3"/><rect x="${x - 2}" y="${y - 2}" width="${w + 4}" height="8" rx="2" fill="${col}" stroke="${OL}" stroke-width="2"/>`; }
  if (def.potBox) { const p = def.potBox; pot = `<rect x="${(def.w - p.w) / 2}" y="${def.h - p.h}" width="${p.w}" height="${p.h}" rx="3" fill="${p.col}" stroke="${OL}" stroke-width="3"/>`; }
  let base = '';
  if (def.base) { const p = def.base(0); base = `<ellipse cx="${def.w / 2}" cy="${def.h}" rx="${p.r}" ry="${p.r * .28}" fill="#2b2b33" stroke="${OL}" stroke-width="2"/>`; }
  return `<svg viewBox="-4 -4 ${def.w + 8} ${def.h + 12}" preserveAspectRatio="xMidYMid meet">${base}${def.svg(0, 0)}${pot}</svg>`;
}
const prevCache = {};
function renderPanel() {
  if (!panEl || !panOpen) return;
  const lost = B.filter(b => b.st === 'broken' || b.st === 'floor'), broken = lost.filter(b => b.st === 'broken').length, fell = lost.length - broken;
  const onScene = B.length - lost.length;
  const list = ITEM_KEYS.filter(k => ITEMS[k].cat === panCat);
  const keepScroll = panEl.querySelector('.ri-grid') ? panEl.querySelector('.ri-grid').scrollTop : 0;
  panEl.innerHTML = `<div class="pan-h"><b>${E(trR('Предметы'))}</b><button class="pan-x" title="${E(trR('Закрыть'))}">✕</button></div>
    <div class="ri-tabs">${Object.entries(CAT).map(([k, n]) => `<button data-cat="${k}" class="${k === panCat ? 'on' : ''}">${{ fig: '🦸', head: '🪖', game: '🎮', plant: '🪴', fun: '✨' }[k]} ${E(trR(n))}</button>`).join('')}</div>
    <p class="pan-tip">${E(trR('Тяни предмет на полку или подоконник, клик — поставить на свободное место. Предметы можно толкать и кидать: что упадёт, может разбиться. Правый клик по предмету — другой цвет, утащи его сюда — убрать.'))} ${E(trR('Колесо мыши над предметом — поставить ближе или дальше.'))}</p>
    <div class="ri-grid">${list.map(k => { const d = ITEMS[k]; prevCache[k] = prevCache[k] || preview(d);
      return `<div class="ri-tile" data-t="${k}" title="${E(trR(d.name))}"><div class="ri-pv">${prevCache[k]}</div><b>${E(trR(d.name))}</b>${d.brk === 'glass' || d.brk === 'ceramic' ? `<i class="ri-frag" title="${E(trR('Хрупкое'))}">💔</i>` : ''}</div>`; }).join('')}</div>
    <div class="ri-stat">${E(trR('В уголке: {0}').replace('{0}', onScene))}${broken ? ' · ' + E(trR('разбито: {0}').replace('{0}', broken)) : ''}${fell ? ' · ' + E(trR('на полу: {0}').replace('{0}', fell)) : ''}</div>
    ${lost.length ? `<button class="pan-wide" data-act="restore">${E(trR('↺ Вернуть всё на места'))}</button>` : ''}
    ${SH.length ? `<button class="pan-wide" data-act="sweep">${E(trR('🧹 Подмести осколки'))}</button>` : ''}
    ${B.length ? `<button class="pan-wide warn" data-act="clear">${E(trR('Убрать все предметы'))}</button>` : ''}`;
  const g = panEl.querySelector('.ri-grid'); if (g) g.scrollTop = keepScroll;
}
function bindPanel() {
  panEl.addEventListener('pointerdown', e => {
    const t = e.target.closest('.ri-tile'); if (!t || e.button !== 0) return;
    e.preventDefault(); actx();
    const sx = e.clientX, sy = e.clientY, tk = t.dataset.t;
    const mv = ev => { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) { cleanup(); addItem(tk, 0, ev); } };
    const up = () => { cleanup(); addItem(tk, 0); };
    const cleanup = () => { window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', up, true); };
    window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', up, true);
  });
  panEl.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('pan-x')) return togglePanel(false);
    if (b.dataset.cat) { panCat = b.dataset.cat; renderPanel(); return; }
    const a = b.dataset.act;
    if (a === 'restore') restoreAll();
    else if (a === 'sweep') { sweep(); setTimeout(renderPanel, 1600); }
    else if (a === 'clear') {
      if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = trR('Точно? Нажми ещё раз'); return; }
      for (const x of B) { catOff(x); hide(x); } B = []; persist(); renderPanel();
    }
  });
}
function togglePanel(on) {
  panOpen = on;
  if (!C || !C.root) return;
  if (!panEl || !panEl.isConnected) { panEl = document.createElement('div'); panEl.className = 'rm-pan ri-pan'; panEl.hidden = true; C.root.appendChild(panEl); bindPanel(); }
  if (on && window.__riOpenPan) { try { window.__riOpenPan(''); } catch (e) {} }
  panEl.hidden = !on;
  C.root.classList.toggle('pan', on || !!(C.root.querySelector('.rm-pan:not(.ri-pan):not([hidden])')));
  if (on) renderPanel();
  const btn = C.root.querySelector('.rm-bar [data-ri]'); if (btn) btn.classList.toggle('on', on);
}

/* ---------- связь с уголком ---------- */
window.addEventListener('room-render', e => {
  C = e.detail || C; if (!C || !C.world) return;
  if (stateRef !== C.state) { stateRef = C.state; for (const b of B) catOff(b); loadBodies(); }
  updSill();
  layer = null; rebuild();
  // альбомы могли подвинуться: проверяем, никого ли не задело
  sanT = 1; sanity(0); // сразу после загрузки/перерисовки: застрявших — на место
  for (const id of new Set(B.filter(b => b.st === 'rest').map(b => b.s))) solve(id);
  if (panEl && !panEl.isConnected) { panEl = null; if (panOpen) togglePanel(true); }
});
window.addEventListener('room-bar', e => {
  const d = e.detail || {}, bar = d.bar; if (!bar) return;
  window.__riOpenPan = d.openPan;
  if (d.pan && panOpen) { panOpen = false; if (panEl) panEl.hidden = true; }
  const btn = document.createElement('button');
  btn.dataset.ri = '1'; btn.className = panOpen ? 'on' : '';
  btn.innerHTML = `<span>🧸</span>${E(trR('Предметы'))}`;
  btn.addEventListener('click', ev => { ev.stopPropagation(); togglePanel(!panOpen); });
  bar.appendChild(btn);
});
window.addEventListener('room-frame', e => {
  const d = e.detail || {}; FR = d;
  if (!layer || !layer.isConnected) return;
  const dt = Math.min(.05, d.dt || .016);
  physics(dt);
  sanity(dt);
  music(dt);
});
function updSill() { // где на подоконнике начинается видимая часть: зависит от ширины окна и камеры
  try {
    const v = C.root && (C.root.querySelector('.rm-view') || C.root), s = surf('sill'); if (!v || !s) return;
    const r = v.getBoundingClientRect(); if (!r.width) return;
    const [x] = ptr({ clientX: r.left + 6, clientY: r.top + r.height * .6 }, zOf(s));
    if (isFinite(x)) sillL = clamp(Math.round(x), 60, s.x + s.w - 120);
  } catch (e) {}
}
let rsT = 0;
window.addEventListener('resize', () => { clearTimeout(rsT); rsT = setTimeout(() => { if (C && C.root && window.Room && Room.visible) { updSill(); solve('sill'); for (const b of B) if (b.el && b.st === 'rest') place(b); } }, 300); });
window.addEventListener('room-hide', () => { if (drag) { const b = drag.b; drag = null; if (b.s) b.st = 'rest'; else autoPlace(b) || (b.st = 'floor'); } persist(); });
document.addEventListener('keydown', e => {
  if (!hover || !window.Room || !Room.visible) return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) { e.preventDefault(); removeBody(hover, true); hover = null; }
});
window.addEventListener('mymusic-lowfx', () => { for (const k in htmlCache) delete htmlCache[k]; });

window.RoomItems = {
  ITEMS, add: (t, v) => addItem(t, v), restore: restoreAll, sweep,
  knock(x, y, dir, force) { let best = null, bd = 140; for (const b of B) if (b.st === 'rest') { const d = Math.hypot(b.x - x, (b.y + b.def.h / 2) - y); if (d < bd) { bd = d; best = b; } } if (best) push(best, dir || 1, force || 500); return !!best; },
  list: () => B.map(bodyOut),
  _dbg: () => ({ B, SH, surf: surfList() }),
  _clear() { for (const x of B) { catOff(x); hide(x); } B = []; persist(); }
};
// модуль мог загрузиться после первой отрисовки уголка
if (window.Room && Room.visible) { try { Room.refresh(); Room.renderBar(); } catch (e) {} }
})();
