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
// объём для любого рисунка: по силуэту (маска из той же картинки) — блик сверху-слева, тень снизу-справа,
// затемнение у основания и тонкий контровой свет. Рисуется один раз (статично), в WebGL запекается в атлас.
function detail(m, W, H, o) {
  if (!m) return m;
  const mk = G(), lg = G(), ao = G(), rim = G(), k = (o && o.k) || 1;
  const copy = m.replace(/<g class="ri-blade">[\s\S]*?<!--\/blade-->/, '').replace(/<g class="ri-say">[\s\S]*?<\/g>/, '').replace(/<g class="ri-beetle"[\s\S]*?<!--\/bug-->/, '')
    .replace(/<defs>[\s\S]*?<\/defs>/g, '').replace(/\sclass="[^"]*"/g, '').replace(/\sid="[^"]*"/g, '');
  return m + `<defs><mask id="${mk}" style="mask-type:alpha" maskUnits="userSpaceOnUse" x="-40" y="-40" width="${W + 80}" height="${H + 80}">${copy}</mask>
    <linearGradient id="${lg}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="${(.26 * k).toFixed(2)}"/><stop offset=".38" stop-color="#fff" stop-opacity="0"/><stop offset=".62" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${(.34 * k).toFixed(2)}"/></linearGradient>
    <linearGradient id="${ao}" x1="0" y1="0" x2="0" y2="1"><stop offset=".78" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${(.3 * k).toFixed(2)}"/></linearGradient>
    <linearGradient id="${rim}" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#ffe9c8" stop-opacity="${(.22 * k).toFixed(2)}"/><stop offset=".12" stop-color="#ffe9c8" stop-opacity="0"/></linearGradient></defs>
    <g mask="url(#${mk})" pointer-events="none"><rect x="-40" y="-40" width="${W + 80}" height="${H + 80}" fill="url(#${lg})"/><rect x="-40" y="-40" width="${W + 80}" height="${H + 80}" fill="url(#${ao})"/><rect x="-40" y="-40" width="${W + 80}" height="${H + 80}" fill="url(#${rim})"/></g>`;
}

// цветовые варианты (правый клик по предмету — следующий)
const V = {
  brick: [['#f6c90e', '#e63946', '#1d3557', 'helmet'], ['#f6c90e', '#f1faee', '#a8dadc', 'astro'], ['#f6c90e', '#2a2a2a', '#7b4b2a', 'pirate'], ['#f6c90e', '#2a9d8f', '#264653', 'chef']],
  knight: [['#7a5230', '#5ce1ff', '#c9a36b'], ['#4b5e3c', '#7dff7a', '#b5a06e'], ['#1d1b22', '#ff3b4e', '#2e2b35'], ['#e9e4d8', '#c77dff', '#bfb8a6']],
  marine: [['#2c5ea8', '#f0c75e'], ['#8f1d21', '#d9d9d9'], ['#2f5d3a', '#c9b458'], ['#e8e3d3', '#2b2b2b'], ['#3b3b44', '#d4a017']],
  bobble: [['#e63946', '#1d1d1d'], ['#2a9d8f', '#f4a261'], ['#6a4c93', '#ffca3a']],
  lucky: [['#fbfaf5', '#d62828'], ['#f2c14e', '#d62828'], ['#1d1d1d', '#f2c14e']],
  kidpom: [['#7b2cbf', '#2a9d8f', '#3d405b'], ['#e76f51', '#264653', '#2b2d42'], ['#ffbe0b', '#6a994e', '#5c4033']],
  kidhood: [['#5a8f3e', '#3c6a28'], ['#2a9df4', '#1b5f99'], ['#9d4edd', '#5a189a']],
  kidcap: [['#d62828', '#6a4c93', '#344e41'], ['#2b9348', '#f77f00', '#1d3557'], ['#3a86ff', '#adb5bd', '#495057']],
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
      ${robe === '#1d1b22' ? `<path d="M34 34 Q44 26 54 34 L54 50 Q44 56 34 50 Z" fill="#b9b2a8" ${S2}/>
      <path d="M34 34 Q44 26 54 34 L54 41 Q44 36 34 41 Z" fill="#000" opacity=".45"/>
      <path d="M34 34 Q44 22 54 34 Q44 30 34 34 Z" fill="${robe}" ${S2}/>
      <path d="M36 38.5 L42.5 41.5 M52 38.5 L45.5 41.5" stroke="${OL}" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="40" cy="43.5" r="2.6" fill="#ffd23a" opacity=".45"/><circle cx="48" cy="43.5" r="2.6" fill="#ffd23a" opacity=".45"/>
      <path d="M38 43.2 L42 42.4 L41.4 44.6 Z M50 43.2 L46 42.4 L46.6 44.6 Z" fill="#ffcc1a" stroke="#c2410c" stroke-width=".6"/>
      <path d="M43 44 L42 47.5 L44 47.5" fill="none" stroke="#7d756b" stroke-width="1"/>
      <path d="M39.5 51 Q44 48 48.5 51" fill="none" stroke="${OL}" stroke-width="2"/><path d="M38 48 L36.5 46 M50 48 L51.5 46" stroke="#7d756b" stroke-width="1"/>` : `<path d="M34 34 Q44 26 54 34 L54 50 Q44 56 34 50 Z" fill="#e8b996" ${S2}/>
      <path d="M34 34 Q44 22 54 34 Q44 30 34 34 Z" fill="${robe}" ${S2}/>
      <circle cx="40" cy="42" r="2" fill="${OL}"/><circle cx="48" cy="42" r="2" fill="${OL}"/><path d="M40 49 Q44 51 48 49" fill="none" stroke="${OL}" stroke-width="2"/>`}
      ${HL('M32 26 Q40 16 48 16', .25)}`; } },

  marine: { cat: 'fig', name: 'Космодесантник', w: 110, h: 132, kind: 'fig', brk: false, mass: 1.4, nv: 5, layers: 8, poke: 'say', say: 'marine', eyes: [[48, 35], [62, 35]], eyeCol: '#ff2a2a', cols: ['#2c5ea8', '#f0c75e', '#333'], base: v => ({ r: 34, h: 12, top: 'radial-gradient(circle at 40% 40%,#6b7a55,#3f4a32)', side: 'linear-gradient(90deg,#141414,#2a2a2a,#141414)' }),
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
      <path d="M44 32 L53 36 L44 38 Z M66 32 L57 36 L66 38 Z" fill="#ff3b3b" stroke="none"/><g class="ri-say"><circle cx="48" cy="35" r="9" fill="#ff2a2a" opacity=".35"/><circle cx="62" cy="35" r="9" fill="#ff2a2a" opacity=".35"/><path d="M44 32 L53 36 L44 38 Z M66 32 L57 36 L66 38 Z" fill="#fff2d0"/></g>
      <rect x="49" y="40" width="12" height="9" rx="2" fill="${d}" ${S2}/><path d="M52 42 V47 M55 42 V47 M58 42 V47" stroke="#888" stroke-width="1.2"/>
      ${HL('M14 36 Q20 30 28 31', .4)}${HL('M86 31 Q92 30 96 36', .3)}`; } },

  robot: { cat: 'fig', name: 'Картонный робот', w: 88, h: 120, kind: 'fig', brk: false, mass: .7, anim: 'robot', layers: 2, cols: ['#c9a06a', '#9a7442', '#c0c4cc'],
    // самоделка из коробок: лицо нарисовано маркером, руки и ноги — гофрошланги, лампочка на проволоке
    svg() { const cb = '#c9a06a', cd = '#a37c4a', hose = (x1, y1, x2, y2) => { const n = 6; let h = ''; for (let i = 0; i <= n; i++) { const t = i / n; h += `<ellipse cx="${(x1 + (x2 - x1) * t).toFixed(1)}" cy="${(y1 + (y2 - y1) * t).toFixed(1)}" rx="5.5" ry="4" fill="${i % 2 ? '#d5d9df' : '#aeb3bb'}" stroke="${OL}" stroke-width="1.4"/>`; } return h; };
      return `<path d="M44 16 Q40 8 46 4" stroke="#8e939b" stroke-width="2" fill="none"/><circle class="ri-led" cx="46" cy="5" r="4.5" fill="#ffe066" ${S2}/>
      ${hose(22, 60, 8, 86)}${hose(66, 60, 80, 84)}
      <path d="M2 86 L8 92 L4 96 M14 86 L10 94" stroke="${OL}" stroke-width="2.4" fill="none"/><path d="M76 84 L84 88 L86 94 M80 92 L74 96" stroke="${OL}" stroke-width="2.4" fill="none"/>
      ${hose(32, 98, 30, 112)}${hose(56, 98, 58, 112)}
      <rect x="20" y="110" width="20" height="9" fill="${cd}" ${S3}/><rect x="48" y="110" width="20" height="9" fill="${cd}" ${S3}/>
      <rect x="18" y="52" width="52" height="48" fill="${cb}" ${S3}/><path d="M18 60 H70 M44 52 V60" stroke="${cd}" stroke-width="2"/>
      <path d="M24 66 H40 V84 H24 Z" fill="none" stroke="#1d1d22" stroke-width="2"/>
      <g class="ri-meter">${[0, 1, 2].map(i => `<path d="M${27 + i * 5} 82 V${74 - i * 3}" stroke="${['#2b9348', '#f4a261', '#e63946'][i]}" stroke-width="3"/>`).join('')}</g>
      <circle cx="54" cy="70" r="4" fill="#e63946" stroke="#1d1d22" stroke-width="1.6"/><circle cx="63" cy="70" r="4" fill="#3a86ff" stroke="#1d1d22" stroke-width="1.6"/>
      <path d="M50 82 Q54 78 58 82 Q62 86 66 82" stroke="#1d1d22" stroke-width="1.8" fill="none"/><path d="M50 90 H66" stroke="#1d1d22" stroke-width="1.6" stroke-dasharray="3 2"/>
      <path d="M14 14 L74 14 L76 52 L12 52 Z" fill="${cb}" ${S3}/><path d="M14 14 L8 6 L44 6 M74 14 L80 7 L46 6" fill="none" stroke="${OL}" stroke-width="2.2"/><path d="M14 14 L8 6 L40 6 L44 14 Z M74 14 L80 7 L48 6 L44 14 Z" fill="${cd}" ${S2}/>
      <path d="M24 24 L36 28 L24 32 Z M64 24 L52 28 L64 32 Z" fill="#1d1d22"/><circle class="ri-eye" cx="27" cy="28" r="1.4" fill="#fff"/><circle class="ri-eye" cx="61" cy="28" r="1.4" fill="#fff"/>
      <path d="M26 40 L32 44 L38 40 L44 44 L50 40 L56 44 L62 40" stroke="#1d1d22" stroke-width="2.4" fill="none" stroke-linejoin="round"/>
      <path d="M66 18 l4 4 M18 46 l5 2" stroke="#7a5a33" stroke-width="1.5"/>`; } },

  kidpom: { cat: 'fig', name: 'Школьник в шапке с помпоном', w: 64, h: 92, kind: 'fig', brk: false, mass: .5, nv: 3, layers: 2, anim: 'bobble', cols: ['#1f9e89', '#ff8c42'], base: v => figBase(64, 24, '#ece7df'),
    // плоская бумажная вырезка: большая круглая голова, маленькое тело, варежки
    svg(v) { const [hat, jk, pt] = vv('kidpom', v);
      return `<path d="M18 74 H46 V86 H18 Z" fill="${pt}" ${S3}/><path d="M14 86 H30 V92 H14 Z M34 86 H50 V92 H34 Z" fill="#2b2b33" ${S2}/>
      <path d="M14 52 Q32 46 50 52 L52 78 H12 Z" fill="${jk}" ${S3}/><path d="M32 52 V78" stroke="${OL}" stroke-width="1.6"/>${[58, 64, 70].map(y => `<circle cx="30" cy="${y}" r="1.4" fill="${OL}"/>`).join('')}
      <circle cx="10" cy="68" r="5" fill="${hat}" ${S2}/><circle cx="54" cy="68" r="5" fill="${hat}" ${S2}/>
      <g class="ri-head"><circle cx="32" cy="32" r="22" fill="#fbd7b6" ${S3}/>
        <path d="M10 30 Q12 6 32 6 Q52 6 54 30 Z" fill="${hat}" ${S3}/><path d="M10 28 H54 V33 H10 Z" fill="${jk}" ${S2}/><circle cx="32" cy="5" r="5" fill="#f1f1f1" ${S2}/>
        <ellipse cx="27" cy="40" rx="5" ry="5.5" fill="#fff" ${S2}/><ellipse cx="37" cy="40" rx="5" ry="5.5" fill="#fff" ${S2}/><circle cx="28" cy="40" r="1.4" fill="${OL}"/><circle cx="36" cy="40" r="1.4" fill="${OL}"/>
        <path d="M28 49 H36" stroke="${OL}" stroke-width="1.8"/></g>`; } },

  kidhood: { cat: 'fig', name: 'Школьник в капюшоне до глаз', w: 64, h: 92, kind: 'fig', brk: false, mass: .5, nv: 3, layers: 2, anim: 'bobble', cols: ['#5a8f3e', '#3c6a28'], base: v => figBase(64, 24, '#ece7df'),
    svg(v) { const [pk, dk] = vv('kidhood', v);
      return `<path d="M18 76 H46 V86 H18 Z" fill="${dk}" ${S3}/><path d="M14 86 H30 V92 H14 Z M34 86 H50 V92 H34 Z" fill="#2b2b33" ${S2}/>
      <path d="M14 52 Q32 46 50 52 L52 80 H12 Z" fill="${pk}" ${S3}/><path d="M32 54 V80" stroke="${OL}" stroke-width="1.6"/><path d="M26 58 Q24 64 26 70" stroke="${dk}" stroke-width="2" fill="none"/>
      <circle cx="10" cy="70" r="5" fill="${dk}" ${S2}/><circle cx="54" cy="70" r="5" fill="${dk}" ${S2}/>
      <g class="ri-head"><circle cx="32" cy="32" r="23" fill="${pk}" ${S3}/>
        <ellipse cx="32" cy="36" rx="13" ry="10" fill="#7a5a3a" ${S2}/><ellipse cx="32" cy="38" rx="9" ry="6.5" fill="#fbd7b6" ${S2}/>
        <ellipse cx="28.5" cy="38" rx="3.4" ry="3.8" fill="#fff" stroke="${OL}" stroke-width="1"/><ellipse cx="35.5" cy="38" rx="3.4" ry="3.8" fill="#fff" stroke="${OL}" stroke-width="1"/><circle cx="29" cy="38.5" r="1.1" fill="${OL}"/><circle cx="35" cy="38.5" r="1.1" fill="${OL}"/>
        <path d="M24 48 Q32 52 40 48" stroke="${dk}" stroke-width="2" fill="none"/><path d="M30 50 L28 58 M34 50 L36 58" stroke="#e9e4da" stroke-width="1.6"/></g>`; } },

  kidcap: { cat: 'fig', name: 'Школьник в бейсболке', w: 66, h: 92, kind: 'fig', brk: false, mass: .5, nv: 3, layers: 2, anim: 'bobble', cols: ['#d62828', '#6a4c93'], base: v => figBase(66, 24, '#ece7df'),
    svg(v) { const [cap, hd, pt] = vv('kidcap', v);
      return `<path d="M18 74 H46 V86 H18 Z" fill="${pt}" ${S3}/><path d="M14 86 H30 V92 H14 Z M34 86 H50 V92 H34 Z" fill="#f1f1f1" ${S2}/>
      <path d="M14 52 Q32 46 50 52 L52 78 H12 Z" fill="${hd}" ${S3}/><path d="M24 64 H40 V72 H24 Z" fill="none" stroke="${OL}" stroke-width="1.4"/><path d="M28 52 L28 60 M36 52 L36 60" stroke="#f1f1f1" stroke-width="1.4"/>
      <circle cx="10" cy="68" r="5" fill="#fbd7b6" ${S2}/><circle cx="54" cy="68" r="5" fill="#fbd7b6" ${S2}/>
      <g class="ri-head"><circle cx="32" cy="32" r="22" fill="#fbd7b6" ${S3}/>
        <path d="M14 26 Q16 10 32 10 Q48 10 50 26 Z" fill="${cap}" ${S3}/><path d="M14 25 Q2 24 4 30 Q12 30 18 28 Z" fill="${cap}" ${S2}/><circle cx="32" cy="10" r="2" fill="${cap}" ${S2}/>
        <path d="M44 14 Q50 18 52 24" stroke="#5a3a22" stroke-width="3" fill="none"/>
        <ellipse cx="27" cy="38" rx="5" ry="5.5" fill="#fff" ${S2}/><ellipse cx="37" cy="38" rx="5" ry="5.5" fill="#fff" ${S2}/><circle cx="28" cy="38.5" r="1.4" fill="${OL}"/><circle cx="36" cy="38.5" r="1.4" fill="${OL}"/>
        <path d="M27 47 Q32 51 37 47" stroke="${OL}" stroke-width="1.8" fill="none"/>${[[22, 44], [42, 44], [24, 46]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".9" fill="#c98a6a"/>`).join('')}</g>`; } },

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

  dino: { cat: 'fig', name: 'Динозавр', w: 124, h: 100, kind: 'fig', brk: false, mass: 1, nv: 3, poke: 'color', anim: 'roar', cols: ['#57a773', '#2f6e4a'],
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
      <path d="M22 66 L10 84 M42 66 L54 84" stroke="${OL}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/><path d="M22 66 L10 84 M42 66 L54 84" stroke="#8cff8a" stroke-width="3" stroke-linecap="round"/>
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
  flytrap: { cat: 'plant', name: 'Венерина мухоловка', w: 104, h: 112, kind: 'pot', brk: 'ceramic', mass: 1, anim: 'snap', poke: 'fly', mouth: [52, 40], pot: { r: 30, h: 34, top: '#4a3020', side: 'linear-gradient(90deg,#3b6e8f,#5fa3c9,#3b6e8f)' }, cols: ['#5fa3c9', '#3b6e8f', '#4a3020', '#5aa469'],
    // eat — главная ловушка захлопнута (для WebGL-плитки; в CSS это делает класс .eat)
    svg(k, k2, eat) { const trap = (x, y, r, s, i) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><g class="ri-trap${i ? '' : ' ri-trap0'}" style="--d:${i * .17}s">
        <path d="M0 30 Q2 16 0 4" fill="none" stroke="#5aa469" stroke-width="4"/>
        <g class="ri-jl"${eat && !i ? ' transform="rotate(44 0 4)"' : ''}><path d="M0 4 Q-20 2 -22 -14 Q-8 -14 0 4 Z" fill="#6bbf59" ${S2}/><path d="M0 2 Q-16 -2 -18 -12" fill="none" stroke="#d63c3c" stroke-width="4"/>${[0, 1, 2, 3, 4].map(j => `<path d="M${-6 - j * 3.5} ${-1 - j * 3} l-5 -5" stroke="#cfe8a8" stroke-width="1.4"/>`).join('')}</g>
        <g class="ri-jr"${eat && !i ? ' transform="rotate(-44 0 4)"' : ''}><path d="M0 4 Q20 2 22 -14 Q8 -14 0 4 Z" fill="#6bbf59" ${S2}/><path d="M0 2 Q16 -2 18 -12" fill="none" stroke="#d63c3c" stroke-width="4"/>${[0, 1, 2, 3, 4].map(j => `<path d="M${6 + j * 3.5} ${-1 - j * 3} l5 -5" stroke="#cfe8a8" stroke-width="1.4"/>`).join('')}</g></g></g>`;
      // все ловушки растут из розетки листьев в земле горшка (низ рисунка = земля)
      const stem = (x, y) => `<path d="M52 112 Q${(52 + x) / 2} ${y + 22} ${x} ${y + 30}" stroke="#4f9a4f" stroke-width="4.5" fill="none" stroke-linecap="round"/>`;
      const pad = (a) => `<path d="M52 110 Q${52 + Math.cos(a) * 18} ${104 + Math.sin(a) * 3} ${52 + Math.cos(a) * 34} ${100 + Math.sin(a) * 4} Q${52 + Math.cos(a) * 20} ${110} 52 112 Z" fill="#6bbf59" ${S2}/>`;
      return k ? '' : `${[0, .5, 2.6, 3.14].map(pad).join('')}
        ${stem(52, 48)}${stem(24, 70)}${stem(82, 68)}${stem(38, 60)}
        ${trap(52, 48, 0, 1.05, 0)}${trap(24, 70, -30, .8, 3)}${trap(82, 68, 30, .8, 4)}${trap(38, 60, -12, .7, 2)}`; } },

  monstera: { cat: 'plant', cross: true, name: 'Монстера', w: 132, h: 168, kind: 'pot', brk: 'ceramic', mass: 1.6, anim: 'sway', pot: { r: 34, h: 44, top: '#3d2a1c', side: 'linear-gradient(90deg,#b85c3c,#e28a5f,#b85c3c)' }, cols: ['#e28a5f', '#b85c3c', '#3d2a1c', '#3f8a54'],
    svg(k) { const leaf = (x, y, r, s, c) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><path d="M0 0 C-30 -4 -40 -40 -18 -60 C-6 -70 8 -70 18 -60 C40 -40 30 -4 0 0 Z" fill="${c}" ${S2}/>
        <path d="M0 0 L0 -62" stroke="#2f6e3f" stroke-width="2.5"/>${[-1, 1].map(d => [14, 28, 42].map(t => `<path d="M${d * 12} ${-t - 3} L${d * 30} ${-t - 8}" stroke="#1f4a2c" stroke-width="3" stroke-linecap="round"/>`).join('')).join('')}
        ${[-1, 1].map(d => [8, 20, 34, 48].map(t => `<path d="M0 ${-t} Q${d * 10} ${-t - 2} ${d * 22} ${-t - 7}" stroke="#2f6e3f" stroke-width=".9" fill="none" opacity=".8"/>`).join('')).join('')}
        ${[-1, 1].map(d => [20, 36].map(t => `<ellipse cx="${d * 9}" cy="${-t}" rx="2.2" ry="1.4" fill="#173322" transform="rotate(${d * -18} ${d * 9} ${-t})"/>`).join('')).join('')}
        <path d="M-8 -30 C-14 -38 -12 -48 -6 -52" stroke="#fff" stroke-opacity=".45" stroke-width="2.5" fill="none"/><path d="M10 -20 C16 -30 14 -40 8 -46" stroke="#fff" stroke-opacity=".18" stroke-width="2" fill="none"/></g>`;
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
      // шишки: чашечки внахлёст, сахарные листики, рыжие пестики и блёстки трихом
      const bud = (x, y, s, sd) => { let g = `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s.toFixed(2)})">`;
        for (let q = 0; q < 9; q++) { const yy = 12 - q * 2.8, xx = (H(sd + q) - .5) * 7, rr = 4.6 - q * .3; g += `<ellipse cx="${xx.toFixed(1)}" cy="${yy.toFixed(1)}" rx="${rr.toFixed(1)}" ry="${(rr * 1.25).toFixed(1)}" fill="${q % 2 ? '#9ccf6e' : '#86bd5c'}" stroke="#2c5e27" stroke-width=".8"/>`; }
        for (let q = 0; q < 4; q++) g += `<path d="M${q % 2 ? 4 : -4} ${10 - q * 5} q${q % 2 ? 6 : -6} -2 ${q % 2 ? 8 : -8} -7" fill="#5aa64c" stroke="#2c5e27" stroke-width=".7"/>`;
        for (let q = 0; q < 10; q++) g += `<path d="M${((H(sd * 7 + q) - .5) * 8).toFixed(1)} ${(12 - q * 2.4).toFixed(1)} l${((H(sd * 3 + q) - .5) * 8).toFixed(1)} -3" stroke="${q % 3 ? '#e8963a' : '#f4c27a'}" stroke-width=".9" stroke-linecap="round"/>`;
        for (let q = 0; q < 12; q++) g += `<circle cx="${((H(sd * 11 + q) - .5) * 9).toFixed(1)}" cy="${(14 - H(sd * 5 + q) * 26).toFixed(1)}" r=".7" fill="#fff" opacity=".85"/>`;
        return g + '</g>'; };
      leaves.push(bud(60, 8, 1.15, 3));
      nodes.slice(2).forEach(([y, l, alt], i) => { for (const d of [-1, 1]) leaves.push(bud(60 + d * l * .55, y - l * .5 - 6, .55 - i * .08, 20 + i * 4 + d)); });
      return out.join('') + leaves.join('');
    } },
  sundew: { cat: 'plant', name: 'Росянка', w: 96, h: 104, kind: 'pot', brk: 'ceramic', mass: .9, anim: 'dew', pot: { r: 28, h: 30, top: '#3d2a1c', side: 'linear-gradient(90deg,#b5654a,#e08b6a,#b5654a)' }, cols: ['#e08b6a', '#b5654a', '#3d2a1c', '#c8414b'],
    // листья растут из земли в горшке (верх горшка y≈76), а не сквозь стенку
    svg(k) { const Y0 = 77, leaf = (a, len, i) => { const rad = a * Math.PI / 180, x2 = 48 + Math.sin(rad) * len, y2 = Y0 - Math.cos(rad) * len;
        let h = `<path d="M48 ${Y0} Q${48 + Math.sin(rad) * len * .5} ${Y0 - Math.cos(rad) * len * .6} ${x2} ${y2}" stroke="#6fae4e" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
        for (let j = 0; j < 7; j++) { const ang = rad + (j - 3) * .45, tx = x2 + Math.sin(ang) * 9, ty = y2 - Math.cos(ang) * 9;
          h += `<path d="M${x2.toFixed(1)} ${y2.toFixed(1)} L${tx.toFixed(1)} ${ty.toFixed(1)}" stroke="#c8414b" stroke-width="1.6"/><circle class="ri-dew" style="--d:${((i * 7 + j) * .13 % 2).toFixed(2)}s" cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="2.3" fill="#fff" fill-opacity=".85" stroke="#ff9aa2" stroke-width=".8"/>`; }
        return h + `<ellipse cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" rx="5.5" ry="7" transform="rotate(${a} ${x2.toFixed(1)} ${y2.toFixed(1)})" fill="#d9534f" ${S2}/>`; };
      const L = k ? [[-50, 34], [-10, 48], [35, 40], [62, 28]] : [[-35, 46], [-8, 62], [18, 56], [46, 44], [-62, 30], [70, 28]];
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
    // трубки растут из земли в горшке (верх горшка y≈102) и у основания помещаются в горшок
    svg(k) { const tube = (x, h, lean, i) => `<g transform="translate(${42 + (x - 42) * .45} 103) rotate(${lean * .8}) scale(.78)"><path d="M-4 0 Q-6 ${-h * .5} -9 ${-h} L9 ${-h} Q6 ${-h * .5} 4 0 Z" fill="#a3c36a" ${S2}/>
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
    svg(k) { const leaf = (x, h, lean, w) => `<g transform="translate(${40 + (x - 40) * .45} 97) rotate(${lean * .75}) scale(.74 .74)"><path d="M${-w} 0 Q${-w - 2} ${-h * .6} 0 ${-h} Q${w + 2} ${-h * .6} ${w} 0 Z" fill="#3f7d4f" ${S2}/>
        ${[.2, .38, .56, .74].map(t => `<path d="M${-w * .8} ${-h * t} Q0 ${-h * t - 6} ${w * .8} ${-h * t}" stroke="#a7c98a" stroke-width="2" fill="none"/>`).join('')}
        <path d="M${-w} 0 Q${-w - 2} ${-h * .6} 0 ${-h}" stroke="#e8d36a" stroke-width="2.5" fill="none"/></g>`;
      return k ? leaf(24, 90, -16, 8) + leaf(58, 84, 18, 8) : leaf(40, 128, 0, 10) + leaf(26, 104, -12, 9) + leaf(56, 110, 10, 9) + leaf(14, 80, -24, 7) + leaf(68, 86, 24, 7); } },

  terra: { cat: 'plant', name: 'Террариум', w: 108, h: 108, kind: 'obj', brk: 'glass', mass: 1.1, layers: 0, det: { k: .45 }, anim: 'bug', bug: { x0: 30, x1: 76, y: 70 }, cols: ['#cfefff', '#ffffff', '#5e9e4c', '#7a5233'],
    // стеклянный шар-флорариум: галька, уголь, песок, земля, мох с кочками, камни с мхом, коряга, папоротник,
    // трава, суккулент, цветочки, грибок и жучок, который ползает по мху. Стекло тонкое и светлое (без тёмной толщины)
    svg() { const cl = G(), mo = G(), so = G(), st = G(), st2 = G(), gl = G(), su = G(), fe = G(), dw = G();
      const R = n => { let s = 0; return () => (s = (s * 9301 + 49297 + n) % 233280) / 233280; }, r = R(7);
      const peb = [];
      for (let i = 0; i < 26; i++) { const x = 14 + r() * 80, y = 92 + r() * 13, rr = 2 + r() * 2.6; peb.push(`<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${rr.toFixed(1)}" ry="${(rr * .8).toFixed(1)}" fill="${['#c9c2b6', '#e6e1d8', '#9c9488', '#b5ada0', '#d8cfc0'][i % 5]}" stroke="#6d665c" stroke-width=".5"/><ellipse cx="${(x - rr * .3).toFixed(1)}" cy="${(y - rr * .35).toFixed(1)}" rx="${(rr * .35).toFixed(1)}" ry="${(rr * .2).toFixed(1)}" fill="#fff" fill-opacity=".7"/>`); }
      const grass = [];
      for (let i = 0; i < 34; i++) { const x = 16 + r() * 76; if (x > 62 && x < 82) continue; const base = 73 - 3 * Math.sin((x - 14) / 80 * Math.PI) + 1, hgt = 4 + r() * 6, lean = (r() - .5) * 10; grass.push(`<path d="M${x.toFixed(1)} ${base.toFixed(1)} Q${(x + lean * .4).toFixed(1)} ${(base - hgt * .6).toFixed(1)} ${(x + lean).toFixed(1)} ${(base - hgt).toFixed(1)}" stroke="${['#4f9e3a', '#6dbb46', '#88cf55', '#3c8a35'][i % 4]}" stroke-width="${(1 + r() * .7).toFixed(1)}" fill="none" stroke-linecap="round"/>`); }
      const fern = [[-40, 34], [-16, 44], [6, 42], [26, 34], [-28, 28], [16, 30]].map(([a, l]) => { const rad = a * Math.PI / 180, x0 = 44, y0 = 72, x2 = x0 + Math.sin(rad) * l, y2 = y0 - Math.cos(rad) * l; let h = `<path d="M${x0} ${y0} Q${((x0 + x2) / 2 + a / 7).toFixed(1)} ${((y0 + y2) / 2).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="#2f6e2c" stroke-width="1.6" fill="none" stroke-linecap="round"/>`; for (let k = 1; k < 8; k++) { const t = k / 8, px = x0 + (x2 - x0) * t + (a / 7) * Math.sin(t * Math.PI) * .5, py = y0 + (y2 - y0) * t, ll = 7.5 * (1 - t * .65); const fc = k % 2 ? '#6cbf4c' : '#4f9e3c'; for (const sd of [-1, 1]) { const ang = a + sd * 62, rr = ang * Math.PI / 180, ex = px + Math.sin(rr) * ll * .55, ey = py - Math.cos(rr) * ll * .55; h += `<ellipse cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" rx="${(ll * .24).toFixed(1)}" ry="${(ll * .58).toFixed(1)}" transform="rotate(${ang.toFixed(0)} ${ex.toFixed(1)} ${ey.toFixed(1)})" fill="${fc}" stroke="#2f6e2c" stroke-width=".3"/>`; }; } return h; }).join('');
      const tuft = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">${[-6, -3, 0, 3, 6].map((d, i) => `<circle cx="${d}" cy="${-Math.abs(d) * .3 - (i % 2)}" r="3.2" fill="${['#5aa83c', '#73c24a', '#4b9634', '#80cc54', '#5aa83c'][i]}"/>`).join('')}<circle cx="-2" cy="-3" r="1" fill="#c6ec8f"/><circle cx="3" cy="-2.6" r=".8" fill="#c6ec8f"/></g>`;
      const flower = (x, y, c) => `<path d="M${x} ${y + 9} Q${x - 1} ${y + 4} ${x} ${y}" stroke="#3f8a35" stroke-width=".9" fill="none"/><g transform="translate(${x} ${y})">${[0, 72, 144, 216, 288].map(a => `<ellipse cx="0" cy="-1.8" rx="1.3" ry="2" transform="rotate(${a})" fill="${c}"/>`).join('')}<circle r="1" fill="#ffd34a"/></g>`;
      return `<defs><clipPath id="${cl}"><circle cx="54" cy="60" r="43.5"/></clipPath>
        <radialGradient id="${mo}" cx=".5" cy=".2" r=".9"><stop offset="0" stop-color="#9ad65e"/><stop offset=".6" stop-color="#5a9e3c"/><stop offset="1" stop-color="#356b2a"/></radialGradient>
        ${grad(so, '#6b4428', '#3e2614', 1)}
        <radialGradient id="${st}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#d3d6da"/><stop offset=".7" stop-color="#8e949b"/><stop offset="1" stop-color="#5f656c"/></radialGradient>
        <radialGradient id="${st2}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#e2cfa9"/><stop offset=".7" stop-color="#b0916a"/><stop offset="1" stop-color="#7d6243"/></radialGradient>
        <radialGradient id="${su}" cx=".5" cy=".5" r=".6"><stop offset="0" stop-color="#e5f5d9"/><stop offset=".6" stop-color="#9fd0a8"/><stop offset="1" stop-color="#5c9a78"/></radialGradient>
        ${grad(fe, '#7cc855', '#3e8a33', 1)}${grad(dw, '#a07850', '#5e4128', 1)}
        <radialGradient id="${gl}" cx=".32" cy=".28" r=".85"><stop offset="0" stop-color="#ffffff" stop-opacity=".22"/><stop offset=".55" stop-color="#dff3ff" stop-opacity=".05"/><stop offset=".9" stop-color="#bfe6ff" stop-opacity=".16"/><stop offset="1" stop-color="#a6dbff" stop-opacity=".38"/></radialGradient></defs>
        <ellipse cx="54" cy="105" rx="34" ry="3" fill="#000" fill-opacity=".18"/>
        <path d="M37 19 Q54 24 71 19" stroke="#cfeaff" stroke-opacity=".55" stroke-width="1.4" fill="none"/>
        <g clip-path="url(#${cl})">
          <rect x="8" y="84" width="92" height="26" fill="#a39b8f"/>${peb.join('')}
          <path d="M8 86 Q30 83 54 85 Q78 83 100 86 V89 Q54 91 8 89 Z" fill="#2a2522"/>
          ${[18, 26, 35, 47, 58, 69, 80, 90].map((x, i) => `<circle cx="${x}" cy="${87 + (i % 2)}" r="1" fill="#55504a"/>`).join('')}
          <path d="M8 80 Q30 77 54 79 Q78 76 100 80 L100 86 Q78 83 54 85 Q30 83 8 86 Z" fill="#e3cf9e"/>
          <path d="M8 74 Q30 70 54 72 Q78 69 100 74 L100 81 Q78 77 54 79 Q30 77 8 81 Z" fill="url(#${so})"/>
          ${[[16, 77], [24, 79], [33, 76], [44, 78], [60, 77], [71, 75], [84, 78], [92, 76], [52, 76]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".8" fill="#2a180b"/>`).join('')}
          <path d="M8 74 Q14 66 22 70 Q28 63 37 68 Q45 62 53 68 Q61 63 69 68 Q78 63 86 69 Q94 66 100 73 L100 76 Q78 71 54 74 Q30 72 8 76 Z" fill="url(#${mo})"/>
          ${[[20, 69], [30, 66], [43, 66], [56, 66], [68, 66], [82, 67], [92, 70]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1" fill="#c3ec8a" fill-opacity=".8"/>`).join('')}
        </g>
        <path d="M60 72 Q62 66 70 64 L86 60 Q90 60 88 63 L74 68 Q70 71 70 74 Z" fill="url(#${dw})" stroke="#3e2a18" stroke-width=".8"/><path d="M66 68 Q74 64 84 61" stroke="#c9a87a" stroke-width=".7" fill="none"/><circle cx="86.5" cy="61.3" r="1.3" fill="#7d5a38" stroke="#3e2a18" stroke-width=".5"/>
        <path d="M64 75 Q63 63 75 61 Q88 61 89 74 Z" fill="url(#${st})" stroke="#4d5258" stroke-width="1"/><path d="M68 66 Q73 62 80 63" stroke="#fff" stroke-opacity=".7" stroke-width="1.6" fill="none" stroke-linecap="round"/>${tuft(80, 64, .55)}
        <path d="M17 76 Q17 68 25 67 Q33 68 33 76 Z" fill="url(#${st2})" stroke="#5c4630" stroke-width=".9"/><path d="M20 70 Q24 68 28 69" stroke="#fff" stroke-opacity=".6" stroke-width="1.2" fill="none"/>
        <ellipse cx="38" cy="76" rx="4" ry="2.6" fill="url(#${st})" stroke="#4d5258" stroke-width=".7"/>
        ${fern}
        ${grass.join('')}
        ${tuft(28, 70, .8)}${tuft(57, 71, .7)}${tuft(92, 73, .6)}
        <g transform="translate(57 72)">${[0, 45, 90, 135, 180, 225, 270, 315].map(a => `<ellipse cx="0" cy="-4.2" rx="2.4" ry="4.8" transform="rotate(${a})" fill="url(#${su})" stroke="#4d8a66" stroke-width=".6"/>`).join('')}${[22, 112, 202, 292].map(a => `<ellipse cx="0" cy="-2.6" rx="1.6" ry="3" transform="rotate(${a})" fill="#c9ead0" stroke="#5c9a78" stroke-width=".5"/>`).join('')}<circle r="1.4" fill="#f0fbe9"/>${[0, 90, 180, 270].map(a => `<circle cx="0" cy="-8.4" r=".7" fill="#e86a8a" transform="rotate(${a + 20})"/>`).join('')}</g>
        ${flower(20, 61, '#ff8fb8')}${flower(36, 60, '#ffffff')}${flower(90, 63, '#c8a2ff')}${flower(48, 62, '#ffd1e6')}
        <path d="M31 71 V64.5" stroke="#efe6d2" stroke-width="1.8"/><path d="M26.5 65 Q31 58 35.5 65 Z" fill="#e0483e" stroke="#7a1f1a" stroke-width=".7"/><circle cx="29.5" cy="62.8" r=".8" fill="#fff"/><circle cx="32.3" cy="63.6" r=".6" fill="#fff"/><path d="M34 71 V67.5" stroke="#efe6d2" stroke-width="1.2"/><path d="M31.8 68 Q34 64.5 36.2 68 Z" fill="#c97a3a" stroke="#6a3a17" stroke-width=".5"/>
        <g class="ri-beetle" transform="translate(30 70)"><g class="ri-bug"><ellipse cx="0" cy="0" rx="3.8" ry="2.6" fill="#1d5a3c" stroke="#0b1510" stroke-width=".6"/><path d="M-3 -1 Q0 -2.6 3 -1" stroke="#7df0b8" stroke-opacity=".8" stroke-width=".7" fill="none"/><path d="M0 -2.5 V2.5" stroke="#0b1510" stroke-width=".5"/><circle cx="3.8" cy="0" r="1.4" fill="#0b1510"/><path d="M4.8 -.8 l1.6 -1.2 M4.8 .8 l1.6 1.2" stroke="#0b1510" stroke-width=".4"/><path d="M-2 2 l-1.5 2 M0 2.5 v2 M2 2 l1.5 2 M-2 -2 l-1.5 -2 M0 -2.5 v-2 M2 -2 l1.5 -2" stroke="#0b1510" stroke-width=".6"/></g></g><!--/bug-->
        <circle cx="54" cy="60" r="45" fill="url(#${gl})"/>
        <path d="M37.5 18.5 A45 45 0 1 0 70.5 18.5" fill="none" stroke="#e8f6ff" stroke-opacity=".85" stroke-width="2"/>
        <path d="M37.5 18.5 A45 45 0 1 0 70.5 18.5" fill="none" stroke="#2c3e4c" stroke-opacity=".55" stroke-width=".8"/>
        <ellipse cx="54" cy="18" rx="17" ry="4" fill="none" stroke="#eaf7ff" stroke-width="2.6" stroke-opacity=".9"/><ellipse cx="54" cy="18" rx="17" ry="4" fill="none" stroke="#2c3e4c" stroke-opacity=".5" stroke-width=".7"/>
        <path d="M20 40 Q26 26 40 22" fill="none" stroke="#fff" stroke-width="4.5" stroke-opacity=".75" stroke-linecap="round"/><path d="M16 54 Q16 50 17 47" fill="none" stroke="#fff" stroke-width="2.5" stroke-opacity=".6" stroke-linecap="round"/>
        <path d="M88 80 Q93 70 94 60" fill="none" stroke="#fff" stroke-width="2" stroke-opacity=".5" stroke-linecap="round"/>
        <ellipse cx="54" cy="103" rx="22" ry="1.6" fill="#fff" fill-opacity=".35"/>`; } },

  vase: { cat: 'plant', name: 'Ваза с тюльпанами', w: 84, h: 150, kind: 'obj', brk: 'glass', mass: .9, anim: 'sway', cols: ['#bde0fe', '#ffffff', '#ff4d6d', '#4f9a62'],
    svg() { const g = G(), tul = (x, y, c, r) => `<g transform="translate(${x} ${y}) rotate(${r})"><path d="M0 0 Q-12 -4 -11 -18 L-5 -12 L0 -22 L5 -12 L11 -18 Q12 -4 0 0 Z" fill="${c}" ${S2}/><path d="M-4 -6 Q-2 -14 0 -18" stroke="#fff" stroke-opacity=".7" stroke-width="2.4"/><path d="M-7 -4 Q-8 -10 -9 -15 M7 -4 Q8 -10 9 -15 M0 -2 V-17" stroke="#000" stroke-opacity=".18" stroke-width=".8" fill="none"/><path d="M0 0 Q-6 -8 -5 -16" stroke="#000" stroke-opacity=".15" stroke-width="2" fill="none"/></g>`;
      return `<defs>${grad(g, '#e3f2ff', '#9ccbf0')}</defs>
        <path d="M42 96 Q36 60 22 38 M42 96 Q44 60 44 28 M42 96 Q50 62 64 40 M42 96 Q30 70 12 62" stroke="#2fa84f" stroke-width="3.5" fill="none"/>
        <path d="M40 80 Q24 70 20 54 Q34 62 40 76 Z M46 76 Q60 62 70 62 Q62 76 48 82 Z" fill="#3cc45f" ${S2}/>
        ${tul(22, 38, '#ff1f4b', -18)}${tul(44, 28, '#ffc300', 0)}${tul(64, 40, '#ff5fa2', 16)}${tul(12, 62, '#b14dff', -30)}
        <path d="M30 92 Q26 84 30 80 H54 Q58 84 54 92 Q72 110 66 132 Q62 146 42 146 Q22 146 18 132 Q12 110 30 92 Z" fill="url(#${g})" fill-opacity=".75" ${S3}/>
        <path d="M22 124 Q24 112 30 104 Q42 98 54 104 Q60 112 62 124 Q60 140 42 142 Q24 140 22 124 Z" fill="#7fc8f8" fill-opacity=".45"/>
        <path d="M26 104 Q22 118 26 134" stroke="#fff" stroke-width="4" stroke-opacity=".7" fill="none" stroke-linecap="round"/>`; } },

  /* ---------------- приколы ---------------- */
  bong: { cat: 'fun', name: 'Бонг', w: 70, h: 150, kind: 'obj', brk: 'glass', mass: .9, layers: 2, poke: 'bong', nv: 4, bowl: [62, 92], bowlV: [[62, 92], [62, 104], [62, 92], [36, 10]], water: [ // внутренняя полость (куда наливается), уровень и цвет — вода рисуется отдельно (ui.js waterStep)
    { clip: 'M27 93 Q64 105 62 128 Q60 146 35 146 Q10 146 8 128 Q6 105 27 93 Z', lvl: 108, cx: 35, col: '#7fd3c8' },
    { clip: 'M21 98 H49 Q64 111 62 130 Q60 146 35 146 Q10 146 8 130 Q6 111 21 98 Z', lvl: 114, cx: 35, col: '#7fd3c8' },
    { clip: 'M15 54 L55 54 L64 136 Q65 146 56 146 H14 Q5 146 6 136 Z', lvl: 118, cx: 35, col: '#7cf5c2' },
    { clip: 'M6 72 H64 V142 Q64 146 60 146 H10 Q6 146 6 142 Z', lvl: 94, cx: 35, col: '#9fd6e8' }], cols: ['#bfe6ff', '#ffffff', '#7bd389'],
    svg(v) { const g = G(), g2 = G();
      const bubs = (x0, y, n, sp) => { let r = ''; for (let i = 0; i < n; i++) r += `<circle class="ri-bub" style="--d:${(i * .37).toFixed(2)}s" cx="${x0 + (i * 7) % sp}" cy="${y}" r="${1.5 + (i % 3)}" fill="#fff" fill-opacity=".8"/>`; return r; };
      if (v === 1) { // противогаз ГП-5: резиновая маска с круглыми стёклами, шланг-колба снизу, чаша сбоку
        return `<defs>${grad(g, '#e6f6ff', '#9ccbe8')}<radialGradient id="${g2}" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#7d8a74"/><stop offset=".6" stop-color="#55604f"/><stop offset="1" stop-color="#2f362c"/></radialGradient></defs>
        <path d="M20 96 H50 Q66 110 64 130 Q62 148 35 148 Q8 148 6 130 Q4 110 20 96 Z" fill="url(#${g})" fill-opacity=".55" ${S3}/>
        
        <path d="M24 70 H46 V98 H24 Z" fill="url(#${g})" fill-opacity=".6" ${S2}/>
        <path d="M40 122 L58 106 L62 110 L46 126 Z" fill="#cfe8f5" fill-opacity=".7" ${S2}/><path d="M56 104 Q60 98 66 104 L62 112 L56 110 Z" fill="#9aa0ab" ${S2}/>
        <path d="M8 34 Q6 4 35 3 Q64 4 62 34 Q62 58 48 68 L22 68 Q8 58 8 34 Z" fill="url(#${g2})" ${S3}/>
        <path d="M12 18 Q35 8 58 18 M10 30 Q35 22 60 30" stroke="#2f362c" stroke-width="1.4" fill="none" opacity=".6"/>
        <circle cx="22" cy="34" r="10" fill="#9a9e8c" ${S2}/><circle cx="48" cy="34" r="10" fill="#9a9e8c" ${S2}/>
        <circle cx="22" cy="34" r="7" fill="#1c2a2e"/><circle cx="48" cy="34" r="7" fill="#1c2a2e"/>
        <path d="M17 30 Q20 27 24 28 M43 30 Q46 27 50 28" stroke="#cfe9f2" stroke-width="1.8" fill="none" stroke-linecap="round" opacity=".8"/>
        <path d="M24 52 H46 L44 70 H26 Z" fill="#3a4236" ${S2}/><circle cx="35" cy="58" r="4.5" fill="#22281f"/>
        <path d="M27 62 H43 M27 66 H43" stroke="#6b7563" stroke-width="1.2"/>
        <path d="M30 20 Q35 14 40 20" stroke="#fff" stroke-opacity=".15" stroke-width="3" fill="none" stroke-linecap="round"/>
        <path d="M14 40 Q10 50 16 58" stroke="#fff" stroke-opacity=".12" stroke-width="3" fill="none"/>`; }
      if (v === 2) { // радужная колба с сотовым перколятором и глазастой наклейкой
        let hc = ''; for (let i = 0; i < 9; i++) hc += `<circle cx="${20 + (i % 3) * 15}" cy="${58 + Math.floor(i / 3) * 9}" r="2.2" fill="none" stroke="#fff" stroke-opacity=".7"/>`;
        return `<defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff7ad9"/><stop offset=".3" stop-color="#ffd36e"/><stop offset=".55" stop-color="#7cf5c2"/><stop offset=".8" stop-color="#6ec3ff"/><stop offset="1" stop-color="#b38cff"/></linearGradient></defs>
        <path d="M26 4 H44 V44 Q46 50 56 52 L66 136 Q68 148 56 148 H14 Q2 148 4 136 L14 52 Q24 50 26 44 Z" fill="url(#${g})" fill-opacity=".5" ${S3}/>
        <path d="M22 4 H48 V10 H22 Z" fill="#b38cff" ${S2}/><path d="M26 20 L30 24 L26 28 M44 20 L40 24 L44 28" stroke="#fff" stroke-width="2" fill="none" opacity=".8"/>
        <path d="M14 52 H56 V86 H14 Z" fill="#fff" fill-opacity=".12" stroke="#fff" stroke-opacity=".5" stroke-width="1.2"/>${hc}
        
        <path d="M40 112 L58 96 L62 100 L46 116 Z" fill="#ffd36e" fill-opacity=".8" ${S2}/><path d="M56 90 Q60 84 66 90 L62 98 L56 96 Z" fill="#ff7ad9" ${S2}/>
        <circle cx="34" cy="100" r="8" fill="#ffe14a" ${S2}/><circle cx="31" cy="98" r="1.4" fill="${OL}"/><circle cx="37" cy="98" r="1.4" fill="${OL}"/><path d="M30 102 Q34 106 38 102" stroke="${OL}" stroke-width="1.3" fill="none"/>
        <path d="M30 10 V40 M10 120 Q8 136 18 144" stroke="#fff" stroke-opacity=".7" stroke-width="3" fill="none" stroke-linecap="round"/>`; }
      if (v === 3) { // водник: обрезанная пятилитровка с водой, в ней полторашка, сверху крышка в фольге
        return `<defs>${grad(g, '#eef8ff', '#bcd9ea')}</defs>
        <path d="M4 70 H66 V142 Q66 148 60 148 H10 Q4 148 4 142 Z" fill="url(#${g})" fill-opacity=".45" ${S3}/>
        
        <path d="M4 70 L10 66 L16 71 L22 66 L28 71 L34 66 L40 71 L46 66 L52 71 L58 66 L66 70" fill="none" stroke="#9cb5c4" stroke-width="1.6"/>
        <path d="M4 104 H66 M4 124 H66" stroke="#fff" stroke-opacity=".35" stroke-width="1.5"/>
        <path d="M28 12 H44 V20 Q56 28 56 42 V136 Q56 140 52 140 H20 Q16 140 16 136 V42 Q16 28 28 20 Z" fill="#e9f6ff" fill-opacity=".55" ${S3}/>
        <path d="M17 70 H55 M17 76 H55" stroke="#9cb5c4" stroke-width="1" opacity=".7"/>
        <path d="M17 50 H55 V64 H17 Z" fill="#3aa0d8" ${S2}/><path d="M22 55 Q30 52 36 57 Q44 61 50 56" stroke="#fff" stroke-width="2" fill="none"/>
        <path d="M24 2 H48 V14 H24 Z" fill="#c9ced6" ${S2}/><path d="M26 4 L30 8 L34 4 L38 8 L42 4 L46 8" stroke="#eef1f5" stroke-width="1.2" fill="none"/>
        <circle cx="31" cy="9" r="1.1" fill="#555"/><circle cx="36" cy="10" r="1.1" fill="#555"/><circle cx="41" cy="9" r="1.1" fill="#555"/>
        <path d="M21 34 V132" stroke="#fff" stroke-opacity=".7" stroke-width="3" stroke-linecap="round"/>`; }
      return `<defs>${grad(g, '#e6f6ff', '#9ccbe8')}</defs>
        <path d="M26 6 H44 V92 Q66 104 64 128 Q62 148 35 148 Q8 148 6 128 Q4 104 26 92 Z" fill="url(#${g})" fill-opacity=".55" ${S3}/>
        <path d="M24 6 H46 V12 H24 Z" fill="#7bd389" ${S2}/>
        
        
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

  globe: { cat: 'fun', name: 'Снежный шар-сувенир', w: 88, h: 104, kind: 'obj', brk: 'glass', mass: .9, poke: 'shake', cols: ['#cfefff', '#ffffff', '#6b5b4a'],
    snow: { kind: 'snow', cx: 44, cy: 40, r: 33, n: 90 }, // снег живой: ui.js (waterStep) рисует и трясёт его отдельным слоем
    // ретро-сувенир из пустошей: весёлый человечек в синем комбинезоне с жёлтыми полосами показывает «класс»
    svg() { const g = G(), mt = G(), wd = G(), br = G(), sk = G(), su = G(), gr = G();
      return `<defs><radialGradient id="${g}" cx=".3" cy=".28" r=".85"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".35" stop-color="#e8f6ff" stop-opacity=".08"/><stop offset=".8" stop-color="#bfe6ff" stop-opacity=".12"/><stop offset="1" stop-color="#6fa8e8" stop-opacity=".55"/></radialGradient>
        <linearGradient id="${wd}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a6a3e"/><stop offset=".45" stop-color="#7a4f2a"/><stop offset="1" stop-color="#4a2e16"/></linearGradient>
        <linearGradient id="${br}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2b8"/><stop offset=".4" stop-color="#e2b84a"/><stop offset="1" stop-color="#8a6420"/></linearGradient>
        <radialGradient id="${sk}" cx=".5" cy=".2" r=".9"><stop offset="0" stop-color="#ffd9a0"/><stop offset=".5" stop-color="#e89a6a"/><stop offset="1" stop-color="#7a5a8a"/></radialGradient>
        <radialGradient id="${su}" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#ffe2c8"/><stop offset="1" stop-color="#d9a27c"/></radialGradient>
        ${grad(mt, '#4a7ad0', '#1f4a92', true)}<linearGradient id="${gr}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#cfd8e2"/></linearGradient></defs>
        <path d="M8 102 L16 74 H72 L80 102 Z" fill="url(#${wd})" ${S3}/>
        <path d="M13 92 Q44 88 75 92 M15 84 Q44 80 73 84" stroke="#3a2210" stroke-width="1" fill="none" opacity=".5"/><path d="M20 98 q10 -3 18 0 M50 96 q8 -2 16 1" stroke="#b08050" stroke-width="1" fill="none" opacity=".6"/>
        <path d="M16 74 H72 L73 78 H15 Z" fill="url(#${br})" ${S2}/>
        <rect x="26" y="84" width="36" height="11" rx="2" fill="url(#${br})" ${S2}/><path d="M30 89.5 H58" stroke="#5a3e12" stroke-width="2.2"/><path d="M33 92.5 H55" stroke="#5a3e12" stroke-width="1" opacity=".6"/>
        ${[[28.5, 86.5], [59.5, 86.5], [28.5, 92.5], [59.5, 92.5]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".9" fill="#5a3e12"/>`).join('')}
        <path d="M12 100 l5 -1 M66 80 l3 2 M40 100 l5 -1" stroke="#2a1808" stroke-width="1.4" opacity=".6"/>
        <circle cx="44" cy="40" r="35" fill="url(#${sk})" fill-opacity=".55"/>
        <path d="M14 46 L14 36 L18 32 L20 40 L24 36 L24 50 Z M64 50 L64 40 L68 36 L72 44 L74 48 Z" fill="#6d6458" stroke="${OL}" stroke-width="1.2"/>
        <path d="M17 38 h2 M17 42 h2 M66 42 h2" stroke="#ffd27a" stroke-width="1.4"/>
        <path d="M22 50 L28 30 L34 50 Z" fill="#7a8a5a" stroke="${OL}" stroke-width="1"/><path d="M58 52 L63 38 L68 52 Z" fill="#7a8a5a" stroke="${OL}" stroke-width="1"/>
        <path d="M12 58 Q44 50 76 58 Q74 72 44 75 Q14 72 12 58 Z" fill="url(#${gr})"/><path d="M14 60 Q44 53 74 60" stroke="#fff" stroke-width="1.2" fill="none"/>
        <path d="M37 66 L36 56 H41 L42 66 Z M46 66 L47 56 H52 L51 66 Z" fill="url(#${mt})" ${S2}/><path d="M34.5 66 H43 M45 66 H53.5" stroke="#3a2a1e" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M35 40 H53 L54 57 H34 Z" fill="url(#${mt})" ${S2}/><path d="M44 40 V57" stroke="#e8c547" stroke-width="3"/><path d="M36 41 L44 46 L52 41" fill="none" stroke="#e8c547" stroke-width="2.2"/>
        <rect x="34" y="52" width="20" height="3" fill="#3a2a1e"/><rect x="42" y="51.5" width="4" height="4" rx=".8" fill="#e8c547" stroke="${OL}" stroke-width=".6"/>
        <path d="M35 42 L30 52 L34 54 L38 46" fill="url(#${mt})" ${S2}/><circle cx="31" cy="53" r="2.2" fill="url(#${su})" stroke="${OL}" stroke-width="1"/>
        <path d="M53 42 L60 34 L57 31 L51 38" fill="url(#${mt})" ${S2}/><circle cx="59" cy="31" r="3.2" fill="url(#${su})" ${S2}/><path d="M59 28 V22" stroke="${OL}" stroke-width="2.4" stroke-linecap="round"/><path d="M59 28 V22" stroke="#f1c9a5" stroke-width="1.2" stroke-linecap="round"/>
        <rect x="41" y="38" width="6" height="3" fill="#e8b996"/>
        <circle cx="44" cy="31" r="9" fill="url(#${su})" ${S2}/>
        <path d="M35 29 Q36 19 45 20 Q53 20 53.5 27 Q50 22 46 25 Q44 21 40 24 Q37 24 35 29 Z" fill="#7a4a2a" ${S2}/><path d="M40 22 q3 -2 6 0" stroke="#a8703f" stroke-width="1" fill="none"/>
        <circle cx="40.5" cy="30.5" r="1.4" fill="${OL}"/><circle cx="40.9" cy="30.1" r=".45" fill="#fff"/><path d="M45.5 30.5 Q47 29.3 48.5 30.5" stroke="${OL}" stroke-width="1.3" fill="none"/>
        <path d="M38.5 34.5 Q44 39.5 49.5 34.5 Q44 36.5 38.5 34.5 Z" stroke="${OL}" stroke-width="1.2" fill="#fff"/><circle cx="37.6" cy="33.3" r="1.4" fill="#e8907a" opacity=".6"/><circle cx="50.4" cy="33.3" r="1.4" fill="#e8907a" opacity=".6"/>
        <circle cx="44" cy="40" r="36" fill="url(#${g})" ${S3}/>
        <path d="M10.5 46 Q9 30 18 20" fill="none" stroke="#fff" stroke-width="1.4" stroke-opacity=".5"/>
        <path d="M20 22 Q28 10 40 8" fill="none" stroke="#fff" stroke-width="5" stroke-opacity=".8" stroke-linecap="round"/><circle cx="18" cy="30" r="2" fill="#fff" fill-opacity=".8"/>
        <path d="M66 66 Q74 56 76 44" fill="none" stroke="#fff" stroke-width="2" stroke-opacity=".35" stroke-linecap="round"/>`; } },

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
  ranger: { cat: 'head', name: 'Шлем пустынного рейнджера', w: 104, h: 116, kind: 'fig', brk: false, mass: 1.3, nv: 3, glow3: v => [39, 65].map(x => ({ x, y: 56, w: 46, h: 46, col: vv('ranger', v)[0], k: 1 })), layers: 5, anim: 'glow', cols: ['#2c2a26', '#4a3a2c', '#c0392b'], base: v => figBase(104, 30, '#3a2e22'),
    svg(v) { const [lens, rim] = vv('ranger', v), g = G(), e = G();
      return `<defs>${grad(g, '#3a3732', '#121110', true)}<radialGradient id="${e}" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#fff"/><stop offset=".25" stop-color="${lens}"/><stop offset="1" stop-color="#2a0808"/></radialGradient></defs>
      <path d="M8 116 L18 88 Q52 76 86 88 L96 116 Z" fill="#4a3a2c" ${S3}/><path d="M30 116 L40 88 M74 116 L64 88" stroke="#2e241a" stroke-width="3"/>
      <path d="M22 98 Q14 104 18 112" stroke="#2a2723" stroke-width="7" fill="none" stroke-dasharray="3 2"/><path d="M82 98 Q90 104 86 112" stroke="#2a2723" stroke-width="7" fill="none" stroke-dasharray="3 2"/>
      <path d="M16 58 Q14 10 52 8 Q90 10 88 58 L88 76 Q52 90 16 76 Z" fill="url(#${g})" ${S3}/>
      ${[24, 34, 44].map(y => `<path d="M${22 - y / 12} ${y} Q52 ${y - 12} ${82 + y / 12} ${y}" stroke="#0a0a09" stroke-opacity=".55" stroke-width="2" fill="none"/>`).join('')}
      <path d="M26 44 Q52 36 78 44 L76 80 Q52 96 28 80 Z" fill="#1e1c19" ${S2}/>
      <circle cx="39" cy="56" r="12" fill="${rim}" ${S2}/><circle cx="65" cy="56" r="12" fill="${rim}" ${S2}/>
      <g class="ri-glow"><circle cx="39" cy="56" r="17" fill="${lens}" opacity=".22"/><circle cx="65" cy="56" r="17" fill="${lens}" opacity=".22"/><circle cx="39" cy="56" r="8.5" fill="url(#${e})"/><circle cx="65" cy="56" r="8.5" fill="url(#${e})"/></g>
      <path d="M44 72 L60 72 L59 90 L45 90 Z" fill="#3a3631" ${S2}/><path d="M47 76 H57 M47 80 H57 M47 84 H57" stroke="#1b1916" stroke-width="1.5"/>
      <circle cx="52" cy="96" r="9" fill="#5b554b" ${S2}/><circle cx="52" cy="96" r="4" fill="#2a2723"/>
      <path d="M30 80 Q20 88 24 98" stroke="#2a2723" stroke-width="6" fill="none" stroke-dasharray="2.5 2"/><path d="M74 80 Q84 88 80 98" stroke="#2a2723" stroke-width="6" fill="none" stroke-dasharray="2.5 2"/>
      <path d="M58 20 l6 8 M66 30 l-5 2" stroke="#6b6356" stroke-width="1.5" fill="none"/>
      ${HL('M26 30 Q34 16 50 13', .28)}<circle cx="35" cy="52" r="2.5" fill="#fff" opacity=".8"/><circle cx="61" cy="52" r="2.5" fill="#fff" opacity=".8"/>`; } },

  power: { cat: 'head', name: 'Шлем силовой брони', w: 116, h: 112, kind: 'fig', brk: false, mass: 1.8, nv: 3, glow3: v => [43, 73].map(x => ({ x, y: 53, w: 50, h: 40, col: vv('power', v)[2], k: 1 })), layers: 6, anim: 'glow', cols: ['#6f7458', '#3e4232', '#ffb347'], base: v => figBase(116, 34, '#24242c'),
    svg(v) { const [a, b, lamp] = vv('power', v), g = G();
      return `<defs>${grad(g, a, b, true)}</defs>
      <path d="M22 86 Q8 92 12 108 L104 108 Q108 92 94 86 Z" fill="#2e3128" ${S3}/>
      <path d="M24 74 Q10 86 22 100" stroke="#3a3a3a" stroke-width="8" fill="none" stroke-dasharray="4 2"/><path d="M92 74 Q106 86 94 100" stroke="#3a3a3a" stroke-width="8" fill="none" stroke-dasharray="4 2"/>
      <path d="M20 44 Q22 12 58 10 Q94 12 96 44 L100 84 Q58 102 16 84 Z" fill="url(#${g})" ${S3}/>
      <path d="M50 11 L66 11 L64 42 L52 42 Z" fill="${a}" stroke="${OL}" stroke-width="2"/><path d="M53 14 L55 40" stroke="#fff" stroke-opacity=".25" stroke-width="2"/>
      <rect x="28" y="44" width="60" height="18" rx="7" fill="#15171a" ${S2}/>
      <g class="ri-glow"><circle cx="43" cy="53" r="6.5" fill="${lamp}"/><circle cx="73" cy="53" r="6.5" fill="${lamp}"/><circle cx="43" cy="53" r="11" fill="${lamp}" opacity=".3"/><circle cx="73" cy="53" r="11" fill="${lamp}" opacity=".3"/><ellipse cx="58" cy="53" rx="40" ry="16" fill="${lamp}" opacity=".14"/></g>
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

  hoplite: { cat: 'head', name: 'Бюст античного воина', w: 100, h: 148, kind: 'fig', brk: 'ceramic', mass: 1.6, layers: 4, cols: ['#f1ede4', '#cfc7b6', '#a39b8a'], base: v => figBase(100, 30, '#2b2b33'),
    // мраморный бюст: коринфский шлем сдвинут на макушку, гребень, кудрявая борода, плащ с застёжкой
    svg() { const m = G(), d = G(), c = G(), sh = '#8f8675', vein = '#b9b1a0';
      return `<defs><linearGradient id="${m}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbf9f4"/><stop offset=".55" stop-color="#e6e0d3"/><stop offset="1" stop-color="#bfb6a3"/></linearGradient>
        <linearGradient id="${d}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ece7dc"/><stop offset="1" stop-color="#b8af9c"/></linearGradient>
        <radialGradient id="${c}" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#fffdf8"/><stop offset=".6" stop-color="#e4ddcf"/><stop offset="1" stop-color="#b3aa96"/></radialGradient></defs>
      <path d="M30 132 H70 L74 140 V148 H26 V140 Z" fill="url(#${d})" ${S3}/><path d="M28 140 H72" stroke="${sh}" stroke-width="1.5"/>
      <path d="M4 132 Q6 104 30 98 Q50 94 70 98 Q94 104 96 132 Z" fill="url(#${m})" ${S3}/>
      <path d="M8 130 Q16 108 40 100 Q30 114 34 132 M40 100 Q52 112 50 132 M58 98 Q70 110 66 132" stroke="${sh}" stroke-opacity=".55" stroke-width="1.8" fill="none"/>
      <path d="M62 98 Q82 104 92 126" stroke="${sh}" stroke-opacity=".45" stroke-width="1.6" fill="none"/>
      <circle cx="72" cy="104" r="5" fill="url(#${c})" ${S2}/><circle cx="72" cy="104" r="2" fill="none" stroke="${sh}" stroke-width="1"/>
      <path d="M38 80 Q36 92 32 100 Q48 106 66 100 Q62 92 60 80 Z" fill="url(#${m})" ${S2}/>
      <path d="M42 86 Q46 96 44 102 M56 86 Q53 95 55 101" stroke="${sh}" stroke-opacity=".45" stroke-width="1.3" fill="none"/>
      <path d="M30 52 Q30 34 49 32 Q68 34 68 52 L67 66 Q64 82 49 86 Q34 82 31 66 Z" fill="url(#${c})" ${S3}/>
      <path d="M31 66 Q30 84 40 92 Q49 97 58 92 Q68 84 67 66 Q62 76 56 74 Q49 78 42 74 Q36 76 31 66 Z" fill="url(#${m})" ${S2}/>
      ${[[36, 80], [42, 86], [49, 89], [56, 86], [62, 80], [39, 73], [59, 73], [46, 82], [53, 82]].map(([x, y]) => `<path d="M${x - 3} ${y} q3 -4 6 0 q-1 3 -3 2" fill="none" stroke="${sh}" stroke-width="1.3"/>`).join('')}
      <path d="M41 69 Q45 66 49 68 Q53 66 57 69 Q53 71 49 70 Q45 71 41 69 Z" fill="#d9d2c3" stroke="${sh}" stroke-width="1.2"/>
      <path d="M44 74 Q49 76 54 74" stroke="${sh}" stroke-width="1.4" fill="none"/>
      <path d="M49 50 L47 62 Q49 64 52 62" stroke="${sh}" stroke-width="1.5" fill="none"/>
      <path d="M37 50 Q41 47 45 50 M53 50 Q57 47 61 50" stroke="${sh}" stroke-width="1.8" fill="none"/>
      <path d="M38 54 Q41 52 44 54 Q41 56 38 54 Z M54 54 Q57 52 60 54 Q57 56 54 54 Z" fill="#cfc7b6" stroke="${sh}" stroke-width="1"/>
      <path d="M28 46 Q26 20 49 14 Q72 20 70 46 L66 44 Q66 30 60 26 L56 40 L42 40 L38 26 Q32 30 32 44 Z" fill="url(#${m})" ${S3}/>
      <path d="M38 28 Q42 34 44 38 L40 38 Z M60 28 Q56 34 54 38 L58 38 Z" fill="#6f6758"/>
      <path d="M47 18 V38 M51 18 V38" stroke="${sh}" stroke-opacity=".5" stroke-width="1.3"/>
      <path d="M30 18 Q38 -6 76 6 Q84 10 82 20 Q72 12 60 14 Q46 8 32 22 Z" fill="url(#${d})" ${S3}/>
      ${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<path d="M${36 + i * 5.5} ${12 - Math.sin(i / 7 * Math.PI) * 9} l1 ${8 + (i % 2) * 2}" stroke="${sh}" stroke-opacity=".6" stroke-width="1.2"/>`).join('')}
      <path d="M14 116 Q24 112 30 118 M70 122 Q80 116 88 124" stroke="${vein}" stroke-width=".9" fill="none"/>
      ${HL('M34 40 Q36 28 46 22', .55)}${HL('M12 120 Q16 108 26 102', .45)}`; } },

  iceking: { cat: 'head', name: 'Бюст ледяного короля', w: 100, h: 142, kind: 'fig', brk: 'ceramic', mass: 1.7, layers: 5, poke: 'say', say: 'iceking', frost: 1, eyes: [[41, 50], [59, 50]], eyeCol: '#9fe8ff', anim: 'glow', cols: ['#bfe6ff', '#2c3a52', '#e8f6ff'], base: v => figBase(100, 30, '#1c2433'),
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
/* ---------- ещё фигурки: тёмное фэнтези (в духе «соулс»-игр) и современный спецназ ----------
   Всё своё: без конкретных персонажей, эмблем и названий. Вставляется в каталог перед ITEM_KEYS (см. build.sh). */
Object.assign(V, {
  shroom: [['#e3262f', '#fff4e6', '#f3e3c6'], ['#2fa84f', '#fff4e6', '#f3e3c6'], ['#f2a516', '#fff4e6', '#f3e3c6'], ['#7b3fc4', '#ffe7f7', '#f0dcc8']],
  dkgreat: [['#8d9097', '#4a2f2a', '#b08d57'], ['#5c5f66', '#2c2f3a', '#9a9aa2'], ['#7a6a55', '#3a3a2a', '#c9a36b']],
  dkshield: [['#9a9ca3', '#5a2328', '#c9a36b'], ['#6b6f78', '#24333f', '#b8bcc4'], ['#8a7b62', '#3b3324', '#d4b06a']],
  dkwand: [['#26232b', '#ff9a3c', '#8c8f96'], ['#2b3040', '#7fd3ff', '#a9adb5'], ['#3a2626', '#ff4a4a', '#8c8f96']],
  ops: [['#b59b6b', '#8a7350', '#9c8660', '#c8b58a'], ['#5b6b45', '#3f4a30', '#4d5a3a', '#7c8a5c'], ['#2a2c30', '#1b1c20', '#25272b', '#4a4d55'], ['#7d828a', '#555a62', '#6a6f77', '#9ca1a9']]
});

// общие детали спецназа: шлем с креплением ПНВ, балаклава, разгрузка с подсумками
const opsHelmet = (x, y, h, c, nvg) => `<path d="M${x - 15} ${y + 4} Q${x} ${y - 16} ${x + 15} ${y + 4} L${x + 16} ${y + 10} L${x - 16} ${y + 10} Z" fill="${h}" ${S3}/>
  <rect x="${x - 4}" y="${y - 9}" width="8" height="6" rx="1.5" fill="#1d1d22" ${S2}/>
  ${nvg === 'down' ? `<rect x="${x - 9}" y="${y + 9}" width="8" height="10" rx="2" fill="#1d1d22" ${S2}/><rect x="${x + 1}" y="${y + 9}" width="8" height="10" rx="2" fill="#1d1d22" ${S2}/><circle class="ri-glow" cx="${x - 5}" cy="${y + 17}" r="2.6" fill="#7dff7a"/><circle class="ri-glow" cx="${x + 5}" cy="${y + 17}" r="2.6" fill="#7dff7a"/>`
    : `<rect x="${x - 8}" y="${y - 6}" width="16" height="6" rx="2" fill="#1d1d22" ${S2}/>`}
  <path d="M${x - 16} ${y + 8} H${x + 16}" stroke="${c}" stroke-width="2"/>`;
const opsFace = (x, y, bal) => `<path d="M${x - 11} ${y + 10} Q${x - 12} ${y + 28} ${x} ${y + 30} Q${x + 12} ${y + 28} ${x + 11} ${y + 10} Z" fill="${bal}" ${S3}/>
  <rect x="${x - 8}" y="${y + 13}" width="16" height="6" rx="3" fill="#d9a882"/><circle cx="${x - 4}" cy="${y + 16}" r="1.4" fill="${OL}"/><circle cx="${x + 4}" cy="${y + 16}" r="1.4" fill="${OL}"/>`;
const opsRifle = (x1, y1, x2, y2, col) => { // винтовка вдоль отрезка: приклад → ствол
  const a = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI, L = Math.hypot(x2 - x1, y2 - y1);
  return `<g transform="translate(${x1} ${y1}) rotate(${a.toFixed(1)})"><path d="M0 -4 L14 -5 L16 4 L2 6 Z" fill="${col}" ${S2}/>
    <rect x="14" y="-5" width="${L * .45}" height="9" rx="2" fill="#2a2b30" ${S2}/><rect x="${14 + L * .45}" y="-3" width="${L * .38}" height="6" rx="1.5" fill="#3a3b42" ${S2}/>
    <rect x="${L * .83}" y="-1.6" width="${L * .17 + 4}" height="3.2" fill="#1b1c20" ${S2}/>
    <rect x="${L * .3}" y="-11" width="${L * .22}" height="6" rx="2" fill="#1b1c20" ${S2}/><circle cx="${L * .3 + 2}" cy="-8" r="2" fill="#7fb8ff"/>
    <path d="M${L * .38} 4 L${L * .36} 15 L${L * .44} 15 L${L * .46} 4 Z" fill="#1b1c20" ${S2}/><path d="M${L * .2} 4 L${L * .18} 12 L${L * .25} 12 L${L * .27} 4 Z" fill="#2a2b30" ${S2}/></g>`;
};
const opsVest = (x, y, w, h, v, p) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="${v}" ${S3}/>
  ${[0, 1, 2].map(i => `<rect x="${x + 3 + i * (w - 6) / 3}" y="${y + h * .52}" width="${(w - 6) / 3 - 2}" height="${h * .4}" rx="2" fill="${p}" ${S2}/>`).join('')}
  <path d="M${x + 4} ${y + 5} H${x + w - 4}" stroke="${OL}" stroke-width="1.5" stroke-dasharray="3 2"/>`;

Object.assign(ITEMS, {
  dkgreat: { cat: 'fig', name: 'Павший рыцарь с двуручником', w: 124, h: 142, kind: 'fig', brk: false, mass: 1.5, nv: 3, layers: 6, anim: 'cape', cols: ['#8d9097', '#4a2f2a', '#b08d57'], base: v => ({ r: 34, h: 11, top: 'radial-gradient(circle at 40% 40%,#5d5a52,#2f2d28)', side: 'linear-gradient(90deg,#141414,#2a2a2a,#141414)' }),
    // замах большим мечом из-за плеча, рваный плащ, потёртые латы
    svg(v) { const [a, c, t] = vv('dkgreat', v), g = G(), s = G();
      return `<defs>${grad(g, '#d9dbe0', a, true)}${grad(s, '#eef0f3', '#8d9097')}</defs>
      <g class="ri-cape"><path d="M42 48 L80 48 L90 128 L84 120 L78 132 L70 122 L62 134 L54 121 L46 131 L40 119 L32 126 Z" fill="${c}" ${S3}/></g>
      <path d="M48 94 L28 136 L44 138 L58 102 Z" fill="${a}" ${S3}/><path d="M68 94 L90 134 L104 130 L78 96 Z" fill="${a}" ${S3}/>
      <path d="M30 128 L44 130 M92 126 L102 124" stroke="${OL}" stroke-width="2"/>
      <path d="M44 50 L80 50 L76 96 L48 96 Z" fill="url(#${g})" ${S3}/>
      <path d="M50 60 L74 60 M50 70 L74 70 M50 80 L72 80" stroke="${OL}" stroke-width="1.6" opacity=".55"/>
      <rect x="44" y="86" width="36" height="8" rx="2" fill="#3a2a1e" ${S2}/><rect x="58" y="85" width="8" height="10" rx="1" fill="${t}" ${S2}/>
      <path d="M40 46 Q34 52 38 62 L48 58 Z M84 46 Q90 52 86 62 L76 58 Z" fill="${a}" ${S3}/>
      <path d="M78 54 L92 40 L98 32 L92 28 L84 38 L72 50 Z" fill="${a}" ${S3}/><path d="M46 56 L66 44 L84 34 L80 28 L62 36 L42 50 Z" fill="${a}" ${S3}/>
      <g transform="translate(88 30) rotate(-38)"><rect x="-4" y="-2" width="8" height="16" rx="2" fill="#3a2a1e" ${S2}/><circle cx="0" cy="17" r="3.5" fill="${t}" ${S2}/>
        <rect x="-15" y="-6" width="30" height="6" rx="2" fill="${t}" ${S2}/><path d="M-6 -6 L-5 -92 L0 -100 L5 -92 L6 -6 Z" fill="url(#${s})" ${S3}/><path d="M0 -10 V-90" stroke="#6d7078" stroke-width="1.4"/></g>
      <path d="M50 22 Q62 8 74 22 L76 48 Q62 54 48 48 Z" fill="url(#${g})" ${S3}/><path d="M52 32 H72" stroke="${OL}" stroke-width="3.5"/><path d="M62 34 V46" stroke="${OL}" stroke-width="1.5" stroke-dasharray="2 2"/>
      ${HL('M54 22 Q60 14 66 14', .5)}${HL('M48 60 Q50 74 50 88', .25)}`; } },

  dkshield: { cat: 'fig', name: 'Рыцарь со щитом в защите', w: 116, h: 136, kind: 'fig', brk: false, mass: 1.5, nv: 3, layers: 6, anim: 'cape', cols: ['#9a9ca3', '#5a2328', '#c9a36b'], base: v => ({ r: 33, h: 11, top: 'radial-gradient(circle at 40% 40%,#5d5a52,#2f2d28)', side: 'linear-gradient(90deg,#141414,#2a2a2a,#141414)' }),
    // присел в стойке: щит впереди, меч выставлен вперёд
    svg(v) { const [a, c, t] = vv('dkshield', v), g = G(), s = G();
      return `<defs>${grad(g, '#e2e4e8', a, true)}${grad(s, '#f2f3f5', '#8d9097')}</defs>
      <g class="ri-cape"><path d="M50 46 L82 46 L94 118 L86 112 L80 124 L72 114 L64 126 L58 114 L50 122 Z" fill="${c}" ${S3}/></g>
      <path d="M56 92 L40 112 L44 132 L58 132 L56 114 L66 100 Z" fill="${a}" ${S3}/><path d="M74 92 L96 108 L92 132 L106 132 L108 104 L84 90 Z" fill="${a}" ${S3}/>
      <path d="M54 50 L84 50 L82 96 L56 96 Z" fill="url(#${g})" ${S3}/>
      <path d="M84 56 L100 70 L108 66 L112 72 L102 78 L84 68 Z" fill="${a}" ${S3}/>
      <g transform="translate(104 68) rotate(8)"><rect x="-3" y="-2" width="7" height="14" rx="2" fill="#3a2a1e" ${S2}/><circle cx="0.5" cy="14" r="3" fill="${t}" ${S2}/>
        <rect x="-11" y="-6" width="23" height="5" rx="2" fill="${t}" ${S2}/><path d="M-4 -6 L-3 -58 L0.5 -64 L4 -58 L5 -6 Z" fill="url(#${s})" ${S3}/><path d="M0.5 -10 V-56" stroke="#6d7078" stroke-width="1.2"/></g>
      <path d="M8 46 L50 46 L50 82 Q48 110 29 124 Q10 110 8 82 Z" fill="${a}" ${S3}/>
      <path d="M13 51 L45 51 L45 82 Q44 104 29 116 Q14 104 13 82 Z" fill="${c}" ${S2}/>
      <circle cx="29" cy="76" r="7" fill="${t}" ${S2}/>${HL('M14 54 Q14 80 20 98', .35)}
      <path d="M56 20 Q68 6 80 20 L82 46 Q68 52 54 46 Z" fill="url(#${g})" ${S3}/>
      <path d="M58 30 L80 30 L80 36 L58 36 Z" fill="${OL}"/><path d="M68 8 L68 -2 Q74 4 70 10" fill="${c}" ${S2}/>
      ${HL('M60 20 Q66 12 72 12', .5)}`; } },

  dkwand: { cat: 'fig', name: 'Тёмный странник с косой', w: 120, h: 146, kind: 'fig', brk: false, mass: 1.2, nv: 3, layers: 5, anim: 'glow', cols: ['#26232b', '#ff9a3c', '#8c8f96'], base: v => ({ r: 32, h: 10, top: 'radial-gradient(circle at 40% 40%,#3f3a36,#1f1c1a)', side: 'linear-gradient(90deg,#141414,#2a2a2a,#141414)' }),
    // в капюшоне, глаза тлеют, большая коса в выпаде
    svg(v) { const [r, e, m] = vv('dkwand', v), s = G();
      return `<defs>${grad(s, '#f0f1f4', m)}</defs>
      <path d="M92 142 L84 18" stroke="#4a3626" stroke-width="5" stroke-linecap="round"/><path d="M92 142 L84 18" stroke="${OL}" stroke-width="1" opacity=".5"/>
      <path d="M84 18 Q54 4 22 22 Q48 18 72 30 L84 26 Z" fill="url(#${s})" ${S3}/><rect x="80" y="18" width="10" height="12" rx="2" fill="#2a2b30" ${S2}/>
      <path d="M40 40 Q58 30 76 40 L92 132 Q80 138 66 134 Q52 138 40 134 Q34 138 22 132 Z" fill="${r}" ${S3}/>
      <path d="M38 132 L44 124 L50 134 L58 124 L64 136 L72 124 L80 134" fill="none" stroke="${OL}" stroke-width="2"/>
      <path d="M46 64 L60 100 M70 64 L64 102" stroke="#000" stroke-opacity=".35" stroke-width="3"/>
      <path d="M72 52 L88 60 L90 70 L84 72 L70 64 Z" fill="${r}" ${S3}/><circle cx="87" cy="70" r="4.5" fill="#d7c2a5" ${S2}/>
      <path d="M44 52 L58 74 L80 86 L84 80 L64 66 L52 48 Z" fill="${r}" ${S3}/><circle cx="85" cy="84" r="4.5" fill="#d7c2a5" ${S2}/>
      <path d="M38 40 Q46 6 64 10 Q80 14 80 42 Q60 54 38 40 Z" fill="${r}" ${S3}/>
      <path d="M46 36 Q58 22 72 36 Q60 44 46 36 Z" fill="#050507"/>
      <circle class="ri-glow" cx="54" cy="34" r="2.4" fill="${e}"/><circle class="ri-glow" cx="64" cy="34" r="2.4" fill="${e}"/>
      ${HL('M44 30 Q48 18 58 14', .25)}`; } },

  bonfire: { cat: 'fig', name: 'Костёр с мечом', w: 96, h: 116, kind: 'fig', brk: false, mass: 1.6, layers: 3, anim: 'fire', glow3: { x: 48, y: 92, w: 150, h: 120, col: '#ff8a2a', k: .7 }, cols: ['#ff8a2a', '#5a5048', '#2a2420'],
    // кострище из углей и камней, в нём витой меч; огонь трепещет
    svg() { const s = G(), f = G();
      return `<defs>${grad(s, '#c9ccd2', '#5c5f66')}<linearGradient id="${f}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ff4a1a"/><stop offset=".55" stop-color="#ffa030"/><stop offset="1" stop-color="#ffe27a"/></linearGradient></defs>
      <ellipse cx="48" cy="108" rx="44" ry="8" fill="#2a2420" ${S3}/>
      ${[[10, 104], [22, 110], [38, 112], [58, 112], [74, 110], [86, 104]].map(([x, y], i) => `<ellipse cx="${x}" cy="${y}" rx="${7 + (i % 2) * 2}" ry="5" fill="${i % 2 ? '#6b625a' : '#5a5048'}" ${S2}/>`).join('')}
      <path d="M22 104 Q48 88 74 104 Q48 110 22 104 Z" fill="#3a2c24" ${S2}/>
      <path d="M28 102 L62 94 M36 96 L70 104" stroke="#2a1d16" stroke-width="6" stroke-linecap="round"/><path d="M28 102 L62 94 M36 96 L70 104" stroke="${OL}" stroke-width="1" opacity=".6"/>
      <g class="ri-fire" style="transform-origin:48px 102px"><path d="M30 102 Q26 82 38 70 Q36 84 44 88 Q42 66 52 52 Q54 72 62 78 Q66 70 64 62 Q76 80 66 102 Z" fill="url(#${f})" opacity=".95"/>
        <path d="M40 102 Q38 90 46 84 Q46 92 52 94 Q54 84 58 80 Q62 92 56 102 Z" fill="#fff3b0" opacity=".9"/></g>
      <path d="M46 104 L45 30 L48 24 L51 30 L50 104 Z" fill="url(#${s})" ${S2}/>
      <path d="M45 40 Q52 44 45 48 Q52 52 45 56 Q52 60 45 64 Q52 68 45 72" fill="none" stroke="#3a3b42" stroke-width="1.6"/>
      <rect x="36" y="20" width="24" height="5" rx="2" fill="#5c5f66" ${S2}/><rect x="45" y="6" width="6" height="15" rx="1.5" fill="#3a2a1e" ${S2}/><circle cx="48" cy="5" r="3.5" fill="#5c5f66" ${S2}/>
      <circle class="ri-ember" cx="40" cy="60" r="1.6" fill="#ffd27a"/><circle class="ri-ember" cx="58" cy="48" r="1.3" fill="#ffd27a" style="animation-delay:-.9s"/><circle class="ri-ember" cx="50" cy="40" r="1.1" fill="#ffb347" style="animation-delay:-1.7s"/>`; } },

  opsaim: { cat: 'fig', name: 'Спецназовец: прицеливается', w: 128, h: 138, kind: 'fig', brk: false, mass: 1.2, nv: 4, layers: 5, cols: ['#b59b6b', '#8a7350', '#2a2b30'], base: v => figBase(128, 34, '#3a3a33'),
    svg(v) { const [u, ve, h, p] = vv('ops', v);
      return `<path d="M46 92 L34 134 L50 136 L58 100 Z" fill="${u}" ${S3}/><path d="M62 92 L80 132 L94 128 L74 94 Z" fill="${u}" ${S3}/>
      <path d="M32 130 L50 132 L50 138 L30 138 Z M80 128 L96 124 L98 132 L82 136 Z" fill="#1d1d22" ${S2}/>
      <path d="M44 48 L74 48 L76 96 L44 96 Z" fill="${u}" ${S3}/>${opsVest(42, 52, 34, 36, ve, p)}
      <rect x="42" y="88" width="34" height="6" rx="2" fill="#1d1d22" ${S2}/>
      <path d="M70 54 L92 64 L96 58 L74 48 Z" fill="${u}" ${S3}/>
      ${opsRifle(56, 58, 126, 56, ve)}
      <path d="M46 54 L62 66 L66 60 L52 48 Z" fill="${u}" ${S3}/><circle cx="96" cy="62" r="4" fill="#1d1d22" ${S2}/><circle cx="64" cy="64" r="4" fill="#1d1d22" ${S2}/>
      ${opsFace(58, 22, '#1d1d22')}${opsHelmet(58, 22, h, ve, 'up')}`; } },

  opsready: { cat: 'fig', name: 'Спецназовец: оружие у груди', w: 104, h: 138, kind: 'fig', brk: false, mass: 1.2, nv: 4, layers: 5, anim: 'glow', cols: ['#b59b6b', '#8a7350', '#2a2b30'], base: v => figBase(104, 32, '#3a3a33'),
    svg(v) { const [u, ve, h, p] = vv('ops', v);
      return `<path d="M38 92 L34 134 L50 134 L52 98 Z" fill="${u}" ${S3}/><path d="M56 98 L58 134 L74 134 L70 92 Z" fill="${u}" ${S3}/>
      <path d="M32 128 L50 128 L50 136 L30 136 Z M56 128 L74 128 L76 136 L56 136 Z" fill="#1d1d22" ${S2}/>
      <rect x="40" y="108" width="10" height="10" rx="2" fill="${p}" ${S2}/>
      <path d="M34 48 L70 48 L72 96 L32 96 Z" fill="${u}" ${S3}/>${opsVest(32, 52, 40, 38, ve, p)}
      <rect x="32" y="88" width="40" height="6" rx="2" fill="#1d1d22" ${S2}/>
      <path d="M32 50 L20 76 L30 84 L38 62 Z M72 50 L82 72 L74 80 L66 62 Z" fill="${u}" ${S3}/>
      ${opsRifle(22, 94, 86, 48, ve)}
      <circle cx="31" cy="82" r="4.5" fill="#1d1d22" ${S2}/><circle cx="74" cy="76" r="4.5" fill="#1d1d22" ${S2}/>
      ${opsFace(52, 20, '#1d1d22')}${opsHelmet(52, 20, h, ve, 'down')}`; } },

  opsknee: { cat: 'fig', name: 'Спецназовец на колене', w: 124, h: 112, kind: 'fig', brk: false, mass: 1.2, nv: 4, layers: 5, cols: ['#b59b6b', '#8a7350', '#2a2b30'], base: v => figBase(124, 34, '#3a3a33'),
    svg(v) { const [u, ve, h, p] = vv('ops', v);
      return `<path d="M40 76 L26 104 L28 110 L62 110 L62 102 L44 100 L52 80 Z" fill="${u}" ${S3}/>
      <path d="M56 76 L84 80 L82 110 L70 110 L70 90 L54 88 Z" fill="${u}" ${S3}/>
      <path d="M20 104 L30 104 L30 110 L18 110 Z M68 104 L86 104 L88 110 L68 110 Z" fill="#1d1d22" ${S2}/><circle cx="58" cy="104" r="5" fill="#1d1d22" ${S2}/>
      <path d="M38 34 L66 34 L64 80 L38 80 Z" fill="${u}" ${S3}/>${opsVest(36, 38, 32, 34, ve, p)}
      <rect x="36" y="72" width="32" height="6" rx="2" fill="#1d1d22" ${S2}/>
      <path d="M62 40 L84 50 L88 44 L66 34 Z" fill="${u}" ${S3}/>
      ${opsRifle(50, 44, 122, 42, ve)}
      <path d="M40 40 L56 52 L60 46 L46 34 Z" fill="${u}" ${S3}/><circle cx="88" cy="48" r="4" fill="#1d1d22" ${S2}/><circle cx="58" cy="50" r="4" fill="#1d1d22" ${S2}/>
      ${opsFace(52, 8, '#1d1d22')}${opsHelmet(52, 8, h, ve, 'up')}`; } },
  shroom: { cat: 'fig', name: 'Грибок-статуэтка', w: 92, h: 104, kind: 'fig', brk: 'ceramic', mass: .8, nv: 4, layers: 4, det: { k: .8 }, cols: ['#e3262f', '#fff4e6', '#f3e3c6'], base: v => ({ r: 30, h: 9, top: 'radial-gradient(circle at 40% 40%,#4a4a55,#1d1d24)', side: 'linear-gradient(90deg,#16161b,#3a3a44,#16161b)' }),
    // глянцевая коллекционная виниловая фигурка: пухлая шляпка в пятнах, толстая светлая ножка (без лица и знаков)
    svg(v) { const [cap, spot, stem] = vv('shroom', v), cg = G(), sg = G(), gl = G();
      return `<defs><radialGradient id="${cg}" cx=".35" cy=".25" r=".85"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset=".12" stop-color="${cap}"/><stop offset=".8" stop-color="${cap}"/><stop offset="1" stop-color="#5a0a10" stop-opacity=".35"/></radialGradient>
        <linearGradient id="${sg}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#d9c39c"/><stop offset=".35" stop-color="${stem}"/><stop offset=".6" stop-color="#fffaf0"/><stop offset="1" stop-color="#c9b089"/></linearGradient>
        <radialGradient id="${gl}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
      <path d="M26 60 Q22 84 28 100 Q46 106 64 100 Q70 84 66 60 Z" fill="url(#${sg})" ${S3}/>
      <path d="M32 66 Q30 84 34 98" stroke="#fff" stroke-opacity=".55" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M58 64 Q62 82 58 98" stroke="#a88f68" stroke-opacity=".5" stroke-width="2" fill="none"/>
      <path d="M14 58 Q46 72 78 58 Q70 66 46 68 Q22 66 14 58 Z" fill="#cdb48a" ${S2}/>
      ${[20, 28, 36, 44, 52, 60, 68].map(x => `<path d="M${x} ${60 + Math.sin((x - 14) / 64 * Math.PI) * 6} L${46 + (x - 46) * .55} 66" stroke="#a08560" stroke-width=".9" opacity=".7"/>`).join('')}
      <path d="M4 56 Q2 10 46 6 Q90 10 88 56 Q86 64 76 62 Q46 72 16 62 Q6 64 4 56 Z" fill="url(#${cg})" ${S3}/>
      <ellipse cx="46" cy="22" rx="13" ry="10" fill="${spot}" ${S2}/><ellipse cx="18" cy="38" rx="8" ry="10" fill="${spot}" ${S2} transform="rotate(-20 18 38)"/><ellipse cx="74" cy="38" rx="8" ry="10" fill="${spot}" ${S2} transform="rotate(20 74 38)"/>
      <ellipse cx="30" cy="52" rx="5" ry="4" fill="${spot}" ${S2}/><ellipse cx="62" cy="52" rx="5" ry="4" fill="${spot}" ${S2}/><ellipse cx="46" cy="44" rx="4" ry="3" fill="${spot}" ${S2}/>
      <ellipse cx="28" cy="20" rx="12" ry="6" fill="url(#${gl})" transform="rotate(-30 28 20)"/><ellipse cx="60" cy="14" rx="5" ry="2.5" fill="url(#${gl})" opacity=".8"/>
      <path d="M12 46 Q10 28 22 18" stroke="#fff" stroke-opacity=".6" stroke-width="3" fill="none" stroke-linecap="round"/>
      <ellipse cx="38" cy="84" rx="3" ry="6" fill="url(#${gl})" opacity=".6"/>`; } },
});

/* ---------- детализированные версии рыцарей, солдат, десантника и странника (Денис 06:54: «как грибок») ----------
   Объём градиентами (свет слева сверху), металл с бликами, складки ткани, заклёпки, ремни, подсумки.
   Геометрия, анимационные группы (ri-cape, ri-glow, ri-blade, ri-say) и точки (eyes, рукоять меча) — прежние. */
const shd = (c, k) => { const n = parseInt(c.slice(1, 7), 16), f = x => Math.max(0, Math.min(255, Math.round(k > 0 ? x + (255 - x) * k : x * (1 + k)))); return '#' + [n >> 16, (n >> 8) & 255, n & 255].map(x => f(x).toString(16).padStart(2, '0')).join(''); };
const volG = (id, c, d) => `<linearGradient id="${id}" x1="0" y1="0" x2="${d === 'v' ? 0 : 1}" y2="${d === 'v' || d === 'd' ? 1 : 0}"><stop offset="0" stop-color="${shd(c, .32)}"/><stop offset=".45" stop-color="${c}"/><stop offset="1" stop-color="${shd(c, -.5)}"/></linearGradient>`;
const metal = (id, c) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2=".3"><stop offset="0" stop-color="${shd(c, -.35)}"/><stop offset=".16" stop-color="${shd(c, .6)}"/><stop offset=".3" stop-color="${shd(c, .1)}"/><stop offset=".58" stop-color="${shd(c, -.3)}"/><stop offset=".76" stop-color="${shd(c, .3)}"/><stop offset="1" stop-color="${shd(c, -.55)}"/></linearGradient>`;
const ballG = (id, c) => `<radialGradient id="${id}" cx=".34" cy=".28" r=".85"><stop offset="0" stop-color="${shd(c, .65)}"/><stop offset=".22" stop-color="${shd(c, .18)}"/><stop offset=".68" stop-color="${c}"/><stop offset="1" stop-color="${shd(c, -.6)}"/></radialGradient>`;
const rivet = pts => pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.2" fill="#e9e6df" stroke="${OL}" stroke-width=".6"/>`).join('');
const fold = (d, o, w) => `<path d="${d}" fill="none" stroke="#000" stroke-opacity="${o || .3}" stroke-width="${w || 1.6}" stroke-linecap="round" stroke-linejoin="round"/>`;
const shn = (d, o, w) => `<path d="${d}" fill="none" stroke="#fff" stroke-opacity="${o || .55}" stroke-width="${w || 1.5}" stroke-linecap="round" stroke-linejoin="round"/>`;
// рука/нога «капсулой»: контур, цвет, блик сверху-слева и тень снизу-справа
function limb(pts, w, c) {
  const d = 'M' + pts.map(p => p.join(' ')).join(' L');
  const [x1, y1] = pts[0], [x2, y2] = pts[pts.length - 1], L = Math.hypot(x2 - x1, y2 - y1) || 1;
  let nx = -(y2 - y1) / L, ny = (x2 - x1) / L; if (ny > 0 || (Math.abs(ny) < .2 && nx > 0)) { nx = -nx; ny = -ny; }
  const off = (k) => 'M' + pts.map(([x, y]) => (x + nx * k).toFixed(1) + ' ' + (y + ny * k).toFixed(1)).join(' L');
  return `<path d="${d}" fill="none" stroke="${OL}" stroke-width="${w + 3}" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${off(w * .26)}" fill="none" stroke="${shd(c, .4)}" stroke-opacity=".7" stroke-width="${w * .22}" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${off(-w * .28)}" fill="none" stroke="${shd(c, -.5)}" stroke-opacity=".6" stroke-width="${w * .26}" stroke-linecap="round" stroke-linejoin="round"/>`;
}
const glove = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r || 4.2}" fill="${c || '#24252a'}" ${S2}/><path d="M${x - 2.5} ${y - 1.5} Q${x} ${y - 3} ${x + 2.5} ${y - 1.5}" stroke="#fff" stroke-opacity=".25" stroke-width="1" fill="none"/>`;
// ботинок: носок в сторону dir (1 вправо, -1 влево)
const boot = (x, y, dir, c) => { const d = dir || 1, k = c || '#2a2620';
  return `<path d="M${x - 5 * d} ${y - 8} L${x + 4 * d} ${y - 8} Q${x + 7 * d} ${y - 3} ${x + 11 * d} ${y - 2} Q${x + 13 * d} ${y} ${x + 12 * d} ${y + 2} L${x - 6 * d} ${y + 2} Z" fill="${k}" ${S2}/>
    <path d="M${x - 6 * d} ${y + .5} H${x + 12 * d}" stroke="#111" stroke-width="2"/><path d="M${x - 2 * d} ${y - 6} l${3 * d} 0 M${x - 2 * d} ${y - 3.5} l${3.5 * d} 0" stroke="#8a7a60" stroke-width=".9"/>`; };

/* --- спецназ --- */
V.dkgreat = [['#8d9097', '#4a2f2a', '#b08d57', 'bucket'], ['#5c5f66', '#2c2f3a', '#9a9aa2', 'sallet'], ['#7a6a55', '#3a3a2a', '#c9a36b', 'crown'], ['#3a3540', '#4a0d12', '#b3202c', 'dark'], ['#c4c7cc', '#24345a', '#e0c070', 'sallet']];
V.dkshield = [['#9a9ca3', '#5a2328', '#c9a36b', 'bucket'], ['#6b6f78', '#24333f', '#b8bcc4', 'sallet'], ['#8a7b62', '#3b3324', '#d4b06a', 'crown'], ['#3a3540', '#4a0d12', '#b3202c', 'dark']];
// 8 расцветок: [форма, разгрузка, шлем, подсумки, камуфляж, лицо]
V.ops = [['#b8a47c', '#8f7a55', '#a8956c', '#c2ae84', 'multi', 'bala'], ['#5b6b45', '#4a5638', '#56653f', '#6c7a52', 'wood', 'paint'], ['#2a2c30', '#1b1c20', '#25272b', '#3a3d44', 'none', 'bala'],
  ['#7d828a', '#4f545c', '#6a6f77', '#8a8f97', 'urban', 'skin2'], ['#e6eaee', '#c3cbd2', '#eef1f4', '#d0d7dd', 'snow', 'bala'], ['#c9b48a', '#a8946a', '#bca77c', '#d2bf96', 'digi', 'skin'],
  ['#34435e', '#243047', '#2f3c55', '#45557a', 'digiB', 'bala'], ['#6f7a3c', '#3f4a22', '#5d6833', '#7d8848', 'tiger', 'skin2']];
// камуфляж: узор поверх базового цвета (Денис 11:52: «разноцветные экипировки»)
function camoPat(id, t, c) {
  if (!t || t === 'none') return '';
  const a = shd(c, -.35), b = shd(c, -.6), l = shd(c, .3), blob = (x, y, rx, ry, r, f) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" transform="rotate(${r} ${x} ${y})" fill="${f}"/>`;
  let body = '';
  if (t === 'multi') body = blob(4, 5, 5, 3, 20, '#6e5a3a') + blob(16, 14, 6, 3.5, -30, '#7d8a5a') + blob(10, 21, 4, 2.5, 10, '#e2d2a8') + blob(21, 4, 3, 2, 40, '#4a3a26') + blob(2, 16, 2.5, 1.6, 0, '#4a3a26');
  else if (t === 'wood') body = blob(5, 6, 6, 3, 25, '#2f3a22') + blob(17, 15, 6, 3.5, -20, '#6b5636') + blob(9, 20, 4, 2.2, 5, '#151810') + blob(20, 4, 3.5, 2, 50, '#151810');
  else if (t === 'urban') body = blob(5, 6, 5, 3, 15, '#3c4047') + blob(17, 15, 5, 3, -35, '#b6bac0') + blob(9, 20, 4, 2.4, 0, '#1e2024');
  else if (t === 'snow') body = blob(5, 6, 4, 2.2, 15, '#aeb7bf') + blob(17, 15, 4.5, 2.4, -35, '#c7cfd6') + blob(12, 21, 2.5, 1.4, 0, '#7f8890');
  else if (t === 'tiger') body = [2, 8, 14, 20].map((y, i) => `<path d="M-2 ${y} Q6 ${y - 3} 12 ${y + 1} T26 ${y}" stroke="${i % 2 ? '#1c2210' : '#4a3a1a'}" stroke-width="2.4" fill="none"/>`).join('');
  else if (t === 'digi' || t === 'digiB') { const cs = t === 'digi' ? ['#8f7a52', '#e2d4ae', '#6b5a3a'] : ['#1b2436', '#5a6e92', '#101624']; for (let i = 0; i < 22; i++) { const x = (i * 7.3) % 24, y = (i * 5.1 + (i % 3) * 3) % 24; body += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${2 + i % 3}" height="2" fill="${cs[i % 3]}"/>`; } }
  return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="24" height="24" patternTransform="rotate(${t === 'tiger' ? -20 : 0})">${body}</pattern>`;
}
// конечность в камуфляже: базовый цвет, узор, потом свет и тень
function limbC(pts, w, c, pat) {
  if (!pat) return limb(pts, w, c);
  const L = limb(pts, w, c), d = 'M' + pts.map(p => p.join(' ')).join(' L'), i = L.indexOf('<path', L.indexOf('<path', 1) + 1);
  return L.slice(0, i) + `<path d="${d}" fill="none" stroke="url(#${pat})" stroke-width="${w - .5}" stroke-linecap="round" stroke-linejoin="round"/>` + L.slice(i);
}
// шлем сидит на голове: край над очками (y+7), бока закрывают уши до y+11, наушники и ремешок под подбородок
function opsHelm(x, y, h, ve, nvg, pat) {
  const g = G(), dome = `M${x - 14.5} ${y + 11} Q${x - 17} ${y - 10} ${x} ${y - 11} Q${x + 17} ${y - 10} ${x + 14.5} ${y + 11} L${x + 10.5} ${y + 11} Q${x + 10.5} ${y + 7} ${x + 6} ${y + 7} L${x - 6} ${y + 7} Q${x - 10.5} ${y + 7} ${x - 10.5} ${y + 11} Z`;
  return `<defs>${ballG(g, h)}</defs>
  <path d="M${x - 12} ${y + 14} Q${x - 9} ${y + 27} ${x} ${y + 29} Q${x + 9} ${y + 27} ${x + 12} ${y + 14}" stroke="#1d1d22" stroke-width="1.6" fill="none"/>
  <path d="${dome}" fill="url(#${g})" ${S2}/>
  ${pat ? `<path d="${dome}" fill="url(#${pat})" fill-opacity=".9"/><path d="${dome}" fill="url(#${g})" fill-opacity=".35"/>` : ''}
  <path d="M${x - 14} ${y + 3} L${x - 8} ${y + 3} M${x + 8} ${y + 3} L${x + 14} ${y + 3}" stroke="#1d1d22" stroke-width="2.4"/>
  <path d="M${x - 13} ${y + 3} v-.01 M${x - 11} ${y + 3} v-.01 M${x + 11} ${y + 3} v-.01" stroke="#999" stroke-width="1.1" stroke-linecap="round"/>
  <rect x="${x - 5.5}" y="${y - 9}" width="11" height="5" rx="1.5" fill="${shd(h, -.3)}" stroke="${OL}" stroke-width=".8"/>
  <path d="M${x - 10} ${y - 5} Q${x - 4} ${y - 10} ${x + 4} ${y - 9.5}" stroke="#fff" stroke-opacity=".35" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  <rect x="${x - 4}" y="${y + 1}" width="8" height="5.5" rx="1" fill="#1d1d22" ${S2}/><path d="M${x - 2.5} ${y + 3.5} h5" stroke="#555" stroke-width=".8"/>
  ${nvg === 'down' ? `<rect x="${x - 9.5}" y="${y + 6}" width="8.5" height="11" rx="2.5" fill="#26272c" ${S2}/><rect x="${x + 1}" y="${y + 6}" width="8.5" height="11" rx="2.5" fill="#26272c" ${S2}/>
    <circle class="ri-glow" cx="${x - 5.2}" cy="${y + 15}" r="2.9" fill="#7dff7a"/><circle class="ri-glow" cx="${x + 5.2}" cy="${y + 15}" r="2.9" fill="#7dff7a"/><circle cx="${x - 6.2}" cy="${y + 14}" r=".9" fill="#fff"/><circle cx="${x + 4.2}" cy="${y + 14}" r=".9" fill="#fff"/>`
    : `<path d="M${x - 9} ${y - 3} L${x + 9} ${y - 3} L${x + 8} ${y + 1} L${x - 8} ${y + 1} Z" fill="#1d1d22" ${S2}/><circle cx="${x - 4}" cy="${y - 1}" r="1.4" fill="#4a5160"/><circle cx="${x + 4}" cy="${y - 1}" r="1.4" fill="#4a5160"/>`}
  <ellipse cx="${x - 13.5}" cy="${y + 13}" rx="4.2" ry="5.5" fill="${shd(ve, -.35)}" ${S2}/><ellipse cx="${x - 14}" cy="${y + 12}" rx="1.8" ry="2.8" fill="#fff" fill-opacity=".18"/>
  <ellipse cx="${x + 13.5}" cy="${y + 13}" rx="3.6" ry="5" fill="${shd(ve, -.45)}" ${S2}/>
  <path d="M${x - 11} ${y + 18} Q${x - 7} ${y + 24} ${x - 2} ${y + 25}" stroke="#1d1d22" stroke-width="1.6" fill="none"/><circle cx="${x - 2}" cy="${y + 25}" r="1.5" fill="#1d1d22"/>`;
}
// лицо: bala — балаклава и очки, skin/skin2 — открытое лицо (светлая/смуглая кожа) с тактическими очками и щетиной, paint — с гримом
function opsHead(x, y, nvg, face) {
  const f = face || 'bala', sk = f === 'skin2' ? '#8a5a3c' : '#d9a37e', head = `M${x - 11} ${y + 6} Q${x - 12} ${y + 26} ${x} ${y + 29} Q${x + 12} ${y + 26} ${x + 11} ${y + 6} Z`;
  if (f === 'bala') return `<path d="${head}" fill="#26272c" ${S3}/>
  ${fold(`M${x - 6} ${y + 22} Q${x} ${y + 25} ${x + 6} ${y + 22}`, .5, 1.2)}
  ${nvg === 'down' ? '' : `<path d="M${x - 10} ${y + 10} Q${x} ${y + 7} ${x + 10} ${y + 10} L${x + 9} ${y + 16} Q${x} ${y + 18} ${x - 9} ${y + 16} Z" fill="#d6a27c" stroke="${OL}" stroke-width="1.2"/>
  <path d="M${x - 10} ${y + 9.5} Q${x} ${y + 6.5} ${x + 10} ${y + 9.5} L${x + 9.5} ${y + 15} Q${x} ${y + 16.5} ${x - 9.5} ${y + 15} Z" fill="#3a4a5a" fill-opacity=".85" stroke="#111" stroke-width="1.4"/>
  <path d="M${x - 7} ${y + 10.5} L${x - 3} ${y + 10}" stroke="#bfe0ff" stroke-width="1.2" stroke-linecap="round" opacity=".8"/><path d="M${x} ${y + 9} V${y + 15.5}" stroke="#111" stroke-width="1"/>`}`;
  const g = G();
  return `<defs>${ballG(g, sk)}</defs><path d="${head}" fill="url(#${g})" ${S3}/>
  <path d="M${x - 10} ${y + 19} Q${x - 8} ${y + 28} ${x} ${y + 29} Q${x + 8} ${y + 28} ${x + 10} ${y + 19} Q${x} ${y + 23} ${x - 10} ${y + 19} Z" fill="${f === 'skin2' ? '#2a1a12' : '#5a3a26'}" fill-opacity=".55"/>
  <path d="M${x - 3.5} ${y + 22.5} Q${x} ${y + 23.8} ${x + 3.5} ${y + 22.5}" stroke="#3a1d14" stroke-width="1.1" fill="none" stroke-linecap="round"/>
  <path d="M${x} ${y + 15} L${x - 1.5} ${y + 19} L${x + 1} ${y + 19.3}" stroke="${shd(sk, -.4)}" stroke-width=".9" fill="none"/>
  ${f === 'paint' ? `<path d="M${x - 10} ${y + 17} L${x - 3} ${y + 15.5} M${x + 3} ${y + 15.5} L${x + 10} ${y + 17} M${x - 9} ${y + 20} L${x - 4} ${y + 19}" stroke="#2f3a22" stroke-width="2.2" stroke-linecap="round" opacity=".85"/><path d="M${x + 4} ${y + 19.5} L${x + 9} ${y + 20.5}" stroke="#5b4a2a" stroke-width="2" stroke-linecap="round"/>` : ''}
  ${nvg === 'down' ? '' : `<path d="M${x - 10.5} ${y + 10} Q${x} ${y + 8.5} ${x + 10.5} ${y + 10} L${x + 9.5} ${y + 14.5} Q${x + 5} ${y + 16} ${x + .8} ${y + 13.6} L${x - .8} ${y + 13.6} Q${x - 5} ${y + 16} ${x - 9.5} ${y + 14.5} Z" fill="#20262e" stroke="#0c0c10" stroke-width="1.1"/>
  <path d="M${x - 8} ${y + 11} L${x - 4} ${y + 10.5}" stroke="#ffb56a" stroke-opacity=".8" stroke-width="1.1" stroke-linecap="round"/><path d="M${x + 3} ${y + 11} L${x + 7} ${y + 10.6}" stroke="#9fd8ff" stroke-opacity=".6" stroke-width="1" stroke-linecap="round"/>`}`;
}
function opsCarrier(x, y, w, h, ve, p) {
  const g = G(), m = [];
  for (let r = 0; r < 3; r++) m.push(`M${x + 4} ${y + 9 + r * 5} H${x + w - 4}`);
  const pw = (w - 8) / 3;
  return `<defs>${volG(g, ve)}</defs>
  <path d="M${x + 2} ${y - 4} L${x + 9} ${y - 4} L${x + 10} ${y + 2} L${x + w - 10} ${y + 2} L${x + w - 9} ${y - 4} L${x + w - 2} ${y - 4} L${x + w} ${y + h - 4} Q${x + w / 2} ${y + h + 2} ${x} ${y + h - 4} Z" fill="url(#${g})" ${S3}/>
  <path d="${m.join(' ')}" stroke="${shd(ve, -.45)}" stroke-width="1.4" stroke-dasharray="3 2"/>
  ${[0, 1, 2].map(i => { const px = x + 4 + i * pw; return `<rect x="${px + .5}" y="${y + h * .48}" width="${pw - 1.5}" height="${h * .42}" rx="2" fill="${p}" ${S2}/><rect x="${px + 1.5}" y="${y + h * .44}" width="${pw - 3.5}" height="4" rx="1.2" fill="#2a2b30"/>
    <path d="M${px + .5} ${y + h * .48 + 5} H${px + pw - 1}" stroke="${shd(p, -.4)}" stroke-width="1.2"/><rect x="${px + pw / 2 - 2.2}" y="${y + h * .48 + 3}" width="3.4" height="3" fill="${shd(p, -.3)}"/>`; }).join('')}
  <rect x="${x + w * .58}" y="${y + 3}" width="${w * .3}" height="7" rx="1.2" fill="${shd(ve, -.15)}" stroke="${OL}" stroke-width="1"/><path d="M${x + w * .6} ${y + 5} h${w * .26} M${x + w * .6} ${y + 7.5} h${w * .2}" stroke="#fff" stroke-opacity=".35" stroke-width=".8"/>
  <rect x="${x - 4}" y="${y + 8}" width="7" height="14" rx="1.5" fill="#2a2b30" ${S2}/><path d="M${x - 1} ${y + 8} L${x - 3} ${y - 14}" stroke="#1d1d22" stroke-width="1.6" stroke-linecap="round"/>
  ${shn(`M${x + 3} ${y + 1} Q${x + 2} ${y + h * .4} ${x + 3} ${y + h * .7}`, .3, 2)}`;
}
// винтовка: приклад (x1,y1) → дуло (x2,y2)
function opsGun(x1, y1, x2, y2, ve) {
  const a = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI, L = Math.hypot(x2 - x1, y2 - y1), g = G(), d = '#2b2c31';
  const slots = []; for (let i = 0; i < 4; i++) slots.push(`<rect x="${L * .52 + i * L * .07}" y="-1.6" width="${L * .04}" height="2" rx=".8" fill="#111"/>`);
  return `<defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a5c63"/><stop offset=".35" stop-color="${d}"/><stop offset="1" stop-color="#111214"/></linearGradient></defs>
  <g transform="translate(${x1} ${y1}) rotate(${a.toFixed(1)})">
  <path d="M${L * .06} 7 Q${L * .45} 22 ${L * .7} 4" fill="none" stroke="#3a3b30" stroke-width="1.6"/>
  <path d="M-2 -5 L5 -6 L16 -3.5 L16 4.5 L5 7.5 L-2 7.5 Z" fill="${ve}" ${S2}/><path d="M2 -3 V5 M6 -3.5 V5.5" stroke="${shd(ve, -.4)}" stroke-width="1"/>
  <path d="M${L * .27} 3 Q${L * .31} 15 ${L * .27} 18 L${L * .35} 19 Q${L * .38} 13 ${L * .36} 3 Z" fill="#202125" ${S2}/>
  <path d="M${L * .19} 3 L${L * .16} 13 L${L * .22} 13 L${L * .25} 3 Z" fill="#202125" ${S2}/><path d="M${L * .2} 4 Q${L * .23} 9 ${L * .27} 4" fill="none" stroke="#111" stroke-width="1"/>
  <rect x="14" y="-5" width="${L * .38}" height="9" rx="1.5" fill="url(#${g})" ${S2}/><path d="M${L * .2} -2 h${L * .08}" stroke="#666" stroke-width="1"/>
  <rect x="${L * .5}" y="-4" width="${L * .34}" height="7" rx="1.2" fill="url(#${g})" ${S2}/>${slots.join('')}
  <rect x="${L * .84}" y="-1.7" width="${L * .14}" height="3.4" fill="#151518" ${S2}/><rect x="${L * .96}" y="-2.6" width="${L * .07}" height="5.2" rx="1" fill="#2a2b30" ${S2}/>
  <rect x="${L * .58}" y="3" width="${L * .06}" height="5" rx="1" fill="#2a2b30" stroke="${OL}" stroke-width="1"/>
  <path d="M${L * .25} -5 V-7 H${L * .45} V-5" fill="#1b1c20" stroke="${OL}" stroke-width="1"/>
  <rect x="${L * .28}" y="-14" width="${L * .16}" height="8" rx="2" fill="#1b1c20" ${S2}/><rect x="${L * .42}" y="-13" width="2.5" height="6" fill="#6fb4ff" fill-opacity=".8"/><circle cx="${L * .36}" cy="-10" r="1.2" fill="#ff3b3b"/>
  ${shn(`M16 -3.5 H${L * .5}`, .35, 1)}${shn(`M${L * .5} -2.6 H${L * .83}`, .3, 1)}</g>`;
}


// стили рыцарских шлемов (Денис 11:52: «рыцари разные, с поднятым мечом — ещё тёмный вариант»).
// координаты под рыцаря с двуручником (центр x 62); для рыцаря со щитом сдвиг dx
function dkHelm(st, a, c, t, hb, orig, dx) {
  if (st === 'bucket' || !st) return orig;
  const T = (h) => `<g transform="translate(${dx || 0} 0)">${h}</g>`;
  if (st === 'sallet') return T(`<path d="M66 8 Q86 -6 96 6 Q86 2 78 10 Q90 6 94 16 Q84 10 74 16 Z" fill="${c}" ${S2}/><path d="M70 10 Q82 2 92 6" stroke="#fff" stroke-opacity=".3" stroke-width="1.2" fill="none"/>
    <path d="M47 32 Q47 6 62 6 Q78 6 79 28 Q86 34 82 38 L76 36 L74 46 Q62 51 50 46 L50 38 Q44 36 47 32 Z" fill="url(#${hb})" ${S3}/>
    <path d="M49 30 Q62 26 77 29 L76 33 Q62 31 50 34 Z" fill="#0b0b0e" stroke="${OL}" stroke-width="1"/>
    <path d="M50 38 Q62 35 75 38 L74 46 Q62 51 50 46 Z" fill="${shd(a, -.25)}" stroke="${OL}" stroke-width="1.4"/>${[0, 1, 2, 3].map(i => `<path d="M${55 + i * 4.5} 40 v4" stroke="#0b0b0e" stroke-width="1.1"/>`).join('')}
    ${rivet([[50, 36], [75, 36], [62, 12]])}${shn('M52 22 Q54 12 62 9', .7, 2)}`);
  if (st === 'crown') return T(orig + `<path d="M49 16 L52 6 L56 13 L59 2 L62 11 L65 2 L68 13 L72 6 L75 16 Q62 20 49 16 Z" fill="${t}" ${S2}/>
    <path d="M51 15 Q62 18 73 15" stroke="#fff" stroke-opacity=".5" stroke-width="1" fill="none"/>${[[52, 7], [59, 3], [65, 3], [72, 7]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.4" fill="#d43b4a" stroke="${OL}" stroke-width=".5"/>`).join('')}
    <path d="M62 34 V44 M57 39 H67" stroke="${t}" stroke-width="1.6"/>`);
  // dark: воронёный угловатый шлем, рога, светящаяся красная Т-щель
  return T(`<path d="M50 20 Q36 14 34 -2 Q40 8 50 12 Z" fill="#cfc4ab" ${S2}/><path d="M74 20 Q88 14 90 -2 Q84 8 74 12 Z" fill="#cfc4ab" ${S2}/>
    <path d="M38 6 Q42 11 48 13 M86 6 Q82 11 76 13" stroke="#8a7f66" stroke-width="1" fill="none"/>
    <path d="M48 24 L52 10 L62 2 L72 10 L76 24 L77 46 Q62 52 47 46 Z" fill="url(#${hb})" ${S3}/>
    <path d="M62 3 V48" stroke="${shd(a, .25)}" stroke-width="1.2"/><path d="M50 22 L62 16 L74 22" stroke="${OL}" stroke-width="1.4" fill="none"/>
    <path d="M51 28 H73 L71 32 H64 V42 H60 V32 H53 Z" fill="#ff2a3a" fill-opacity=".35" stroke="none" transform="translate(62 34) scale(1.25) translate(-62 -34)"/>
    <path d="M51 28 H73 L71 32 H64 V42 H60 V32 H53 Z" fill="#1a0507" stroke="${OL}" stroke-width="1"/>
    <path d="M53 29.3 H71 M61.2 31 V41" stroke="#ff3344" stroke-width="1.6"/><circle cx="57" cy="30" r="1.2" fill="#ffd0d4"/><circle cx="67" cy="30" r="1.2" fill="#ffd0d4"/>
    <path d="M52 12 L56 6 M72 12 L68 6" stroke="${t}" stroke-width="1.4"/>${shn('M52 22 Q55 12 61 6', .4, 1.6)}`);
}
const dkSpikes = (pts, a) => pts.map(([x, y, r]) => `<path d="M${x - 4} ${y} L${x} ${y - 11} L${x + 4} ${y} Z" transform="rotate(${r} ${x} ${y})" fill="${shd(a, .25)}" ${S2}/>`).join('');

Object.assign(ITEMS, {
  opsaim: Object.assign({}, ITEMS.opsaim, { nv: 8, svg(v) { const [u, ve, h, p, cm0, fc] = vv('ops', v), cp = cm0 && cm0 !== 'none' ? G() : '', cph = cp ? G() : '', cm = shd(u, -.25);
    return `<defs>${camoPat(cp, cm0, u)}${camoPat(cph, cm0, h)}</defs>${limbC([[52, 92], [45, 112], [39, 128]], 11, u, cp)}<path d="M41 108 q-3 4 -1 8" fill="none" stroke="${cm}" stroke-width="2.5"/>${boot(39, 134, -1)}
    ${limbC([[62, 92], [75, 110], [84, 126]], 11, u, cp)}<ellipse cx="75" cy="110" rx="6.5" ry="5" fill="#2a2b30" ${S2}/>${boot(85, 132, 1)}
    <path d="M44 50 L76 50 L77 96 L44 96 Z" fill="${u}" ${S3}/>${cp ? `<path d="M44 50 L76 50 L77 96 L44 96 Z" fill="url(#${cp})"/>` : ''}${opsCarrier(42, 54, 36, 34, ve, p)}
    <rect x="42" y="88" width="36" height="7" rx="2" fill="#1d1d22" ${S2}/><rect x="56" y="88.5" width="8" height="6" rx="1" fill="#6a6a6a" stroke="${OL}" stroke-width="1"/><rect x="70" y="86" width="7" height="11" rx="1.5" fill="${p}" stroke="${OL}" stroke-width="1"/>
    ${limbC([[47, 56], [52, 72], [64, 66]], 9, u, cp)}
    ${opsGun(55, 59, 127, 56, ve)}
    ${limbC([[73, 54], [84, 68], [95, 61]], 9, u, cp)}${glove(96, 60)}${glove(64, 65)}
    ${opsHead(59, 21, '', fc)}${opsHelm(59, 21, h, ve, 'up', cph)}`; } }),

  opsready: Object.assign({}, ITEMS.opsready, { nv: 8, svg(v) { const [u, ve, h, p, cm0, fc] = vv('ops', v), cp = cm0 && cm0 !== 'none' ? G() : '', cph = cp ? G() : '';
    return `<defs>${camoPat(cp, cm0, u)}${camoPat(cph, cm0, h)}</defs>${limbC([[44, 94], [42, 113], [42, 128]], 11, u, cp)}<ellipse cx="42" cy="113" rx="6.5" ry="5" fill="#2a2b30" ${S2}/>${boot(41, 134, -1)}
    ${limbC([[60, 94], [63, 113], [64, 128]], 11, u, cp)}<ellipse cx="63" cy="113" rx="6.5" ry="5" fill="#2a2b30" ${S2}/>${boot(65, 134, 1)}
    <rect x="66" y="98" width="9" height="13" rx="2" fill="${p}" ${S2}/><path d="M66 102 h9" stroke="${shd(p, -.4)}" stroke-width="1"/>
    <path d="M34 48 L70 48 L72 97 L32 97 Z" fill="${u}" ${S3}/>${cp ? `<path d="M34 48 L70 48 L72 97 L32 97 Z" fill="url(#${cp})"/>` : ''}${opsCarrier(31, 53, 42, 37, ve, p)}
    <rect x="31" y="90" width="42" height="7" rx="2" fill="#1d1d22" ${S2}/><rect x="48" y="90.5" width="8" height="6" rx="1" fill="#6a6a6a" stroke="${OL}" stroke-width="1"/>
    ${limbC([[35, 53], [24, 72], [37, 81]], 9, u, cp)}
    ${opsGun(20, 96, 88, 46, ve)}
    ${limbC([[69, 53], [79, 68], [66, 68]], 9, u, cp)}${glove(38, 81)}${glove(65, 68)}
    ${opsHead(52, 20, 'down', fc)}${opsHelm(52, 20, h, ve, 'down', cph)}`; } }),

  // на одном колене: левая нога впереди согнута, правое колено на земле, носок упирается
  opsknee: Object.assign({}, ITEMS.opsknee, { nv: 8, svg(v) { const [u, ve, h, p, cm0, fc] = vv('ops', v), cp = cm0 && cm0 !== 'none' ? G() : '', cph = cp ? G() : '';
    return `<defs>${camoPat(cp, cm0, u)}${camoPat(cph, cm0, h)}</defs>${limbC([[48, 76], [36, 101], [16, 103]], 11, u, cp)}<ellipse cx="36" cy="101" rx="6.5" ry="5.5" fill="#2a2b30" ${S2}/>
    <path d="M6 96 L16 98 L18 108 L4 108 Q2 102 6 96 Z" fill="#2a2620" ${S2}/><path d="M4 107 H18" stroke="#111" stroke-width="2"/>
    ${limbC([[56, 76], [75, 74], [78, 100]], 11, u, cp)}<ellipse cx="76" cy="75" rx="6.5" ry="5.5" fill="#2a2b30" ${S2}/>${boot(79, 108, 1)}
    <rect x="58" y="78" width="9" height="12" rx="2" fill="${p}" ${S2}/>
    <path d="M40 34 L66 34 L66 80 L40 80 Z" fill="${u}" ${S3}/>${cp ? `<path d="M40 34 L66 34 L66 80 L40 80 Z" fill="url(#${cp})"/>` : ''}${opsCarrier(37, 38, 32, 33, ve, p)}
    <rect x="37" y="72" width="32" height="7" rx="2" fill="#1d1d22" ${S2}/>
    ${limbC([[42, 40], [47, 56], [58, 50]], 9, u, cp)}
    ${opsGun(50, 43, 123, 41, ve)}
    ${limbC([[64, 39], [76, 52], [88, 46]], 9, u, cp)}${glove(88, 46)}${glove(58, 50)}
    ${opsHead(53, 7, '', fc)}${opsHelm(53, 7, h, ve, 'up', cph)}`; } }),

  /* --- тёмные рыцари --- */
  dkgreat: Object.assign({}, ITEMS.dkgreat, { nv: 5, svg(v) { const [a, c, t, st] = vv('dkgreat', v), m = G(), mg = G(), cg = G(), bl = G(), hb = G();
    return `<defs>${metal(m, a)}${ballG(mg, a)}${volG(cg, c, 'd')}<linearGradient id="${bl}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7c8089"/><stop offset=".45" stop-color="#f4f5f7"/><stop offset=".55" stop-color="#b9bdc4"/><stop offset="1" stop-color="#5d6068"/></linearGradient>${ballG(hb, a)}</defs>
    <g class="ri-cape"><path d="M40 46 L82 46 L92 126 L86 118 L82 130 L74 120 L68 134 L60 121 L52 132 L46 119 L38 128 L36 114 L30 124 Z" fill="url(#${cg})" ${S3}/>
      ${fold('M50 60 L46 118 M62 58 L64 124 M74 60 L80 118', .35)}<path d="M58 96 l3 5 l-4 2 Z M74 106 l3 4 l-3 2 Z" fill="#000" fill-opacity=".45"/></g>
    ${limb([[52, 96], [42, 116], [32, 132]], 12, shd(a, -.2))}<ellipse cx="42" cy="115" rx="7" ry="6" fill="url(#${mg})" ${S2}/>${rivet([[42, 115]])}
    ${limb([[68, 96], [82, 114], [96, 128]], 12, shd(a, -.2))}<ellipse cx="82" cy="114" rx="7" ry="6" fill="url(#${mg})" ${S2}/>${rivet([[82, 114]])}
    <path d="M24 132 L38 130 L42 138 L22 138 Z M90 126 L102 122 L108 130 L94 136 Z" fill="url(#${m})" ${S2}/>
    <path d="M46 88 L78 88 L82 104 L64 100 L42 104 Z" fill="${shd(a, -.35)}" ${S2}/>${[0, 1, 2, 3, 4, 5].map(i => `<path d="M${46 + i * 6} 92 q3 3 6 0" fill="none" stroke="${shd(a, .3)}" stroke-width="1"/><path d="M${44 + i * 6.5} 97 q3 3 6.5 0" fill="none" stroke="${shd(a, .25)}" stroke-width="1"/>`).join('')}
    <path d="M44 50 L80 50 L77 90 L47 90 Z" fill="url(#${m})" ${S3}/>
    <path d="M62 52 V88" stroke="${shd(a, -.45)}" stroke-width="1.4"/>${shn('M48 56 Q50 72 50 86', .5, 2)}
    <path d="M47 64 Q62 70 77 64 M48 76 Q62 82 76 76" fill="none" stroke="${OL}" stroke-width="1.5"/>${rivet([[50, 66], [74, 66], [51, 78], [73, 78]])}
    <path d="M52 58 l4 8 M70 70 l-3 6" stroke="#000" stroke-opacity=".45" stroke-width="1"/>
    <rect x="44" y="84" width="36" height="7" rx="2" fill="#3a2a1e" ${S2}/><rect x="58" y="83" width="9" height="9" rx="1.5" fill="${t}" ${S2}/><rect x="60.5" y="85.5" width="4" height="4" fill="#3a2a1e"/>
    <path d="M36 44 Q30 52 34 64 L50 58 L48 46 Z" fill="url(#${mg})" ${S3}/><path d="M35 52 L48 50 M36 58 L49 55" stroke="${OL}" stroke-width="1.2"/>
    <path d="M88 44 Q94 52 90 64 L74 58 L76 46 Z" fill="url(#${mg})" ${S3}/><path d="M89 52 L76 50 M88 58 L75 55" stroke="${OL}" stroke-width="1.2"/>${rivet([[40, 47], [84, 47]])}
    ${limb([[80, 56], [90, 44], [92, 34]], 9, shd(a, -.15))}${limb([[46, 58], [64, 44], [82, 34]], 9, shd(a, -.15))}
    <g transform="translate(88 30) rotate(-38)"><rect x="-3.5" y="-2" width="7" height="17" rx="2" fill="#3a2a1e" ${S2}/><path d="M-3.5 2 l7 2 M-3.5 6 l7 2 M-3.5 10 l7 2" stroke="#1d140d" stroke-width="1"/><circle cx="0" cy="17.5" r="3.8" fill="${t}" ${S2}/>
      <path d="M-16 -7 Q0 -3 16 -7 L15 -2 Q0 1 -15 -2 Z" fill="${t}" ${S2}/><path d="M-6 -6 L-5.5 -92 L0 -101 L5.5 -92 L6 -6 Z" fill="url(#${bl})" ${S3}/><path d="M0 -12 V-90" stroke="#6d7078" stroke-width="1.6"/>
      <path d="M-5 -40 l2 2 l-2 2 M5 -62 l-2 2 l2 2" stroke="${OL}" stroke-width="1" fill="none"/></g>
    ${glove(92, 34, 5, shd(a, -.3))}${glove(80, 36, 5, shd(a, -.3))}
    ${st === 'dark' ? dkSpikes([[36, 47, -30], [42, 44, -12], [88, 47, 30], [82, 44, 12]], a) : ''}${dkHelm(st, a, c, t, hb, `    <path d="M50 22 Q62 4 74 22 L76 46 Q62 52 48 46 Z" fill="url(#${hb})" ${S3}/>
    <path d="M62 8 V46" stroke="${shd(a, -.45)}" stroke-width="1.6"/><path d="M51 31 H73 L72 35 H52 Z" fill="#0b0b0e" stroke="${OL}" stroke-width="1"/>
    ${[0, 1, 2].map(i => `<circle cx="${57 + i * 5}" cy="41" r=".9" fill="#0b0b0e"/>`).join('')}${shn('M54 20 Q58 12 64 10', .7, 2)}
    <path d="M74 14 Q84 2 80 -4 Q78 6 70 12 Z" fill="${shd(a, -.3)}" ${S2}/>`, 0)}`; } }),

  dkshield: Object.assign({}, ITEMS.dkshield, { nv: 4, svg(v) { const [a, c, t, st] = vv('dkshield', v), m = G(), mg = G(), cg = G(), bl = G(), sg = G(), hb = G();
    return `<defs>${metal(m, a)}${ballG(mg, a)}${volG(cg, c, 'd')}<linearGradient id="${bl}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7c8089"/><stop offset=".45" stop-color="#f4f5f7"/><stop offset=".55" stop-color="#b9bdc4"/><stop offset="1" stop-color="#5d6068"/></linearGradient>${volG(sg, c, 'd')}${ballG(hb, a)}</defs>
    <g class="ri-cape"><path d="M50 46 L84 46 L96 116 L88 110 L82 124 L74 113 L66 126 L60 114 L52 122 L48 108 Z" fill="url(#${cg})" ${S3}/>${fold('M60 56 L58 116 M72 56 L76 118 M84 60 L90 112', .35)}</g>
    ${limb([[58, 94], [44, 110], [48, 128]], 12, shd(a, -.2))}<ellipse cx="45" cy="110" rx="7" ry="6" fill="url(#${mg})" ${S2}/>${rivet([[45, 110]])}
    ${limb([[76, 94], [96, 106], [98, 126]], 12, shd(a, -.2))}<ellipse cx="95" cy="106" rx="7" ry="6" fill="url(#${mg})" ${S2}/>${rivet([[95, 106]])}
    <path d="M40 126 L54 126 L58 134 L38 134 Z M90 124 L104 124 L110 132 L90 132 Z" fill="url(#${m})" ${S2}/>
    <path d="M54 50 L84 50 L82 96 L56 96 Z" fill="url(#${m})" ${S3}/>${shn('M58 56 Q60 74 60 90', .5, 2)}
    <path d="M56 66 Q69 72 83 66 M56 80 Q69 86 82 80" fill="none" stroke="${OL}" stroke-width="1.5"/>${rivet([[59, 68], [80, 68], [59, 82], [79, 82]])}
    <rect x="54" y="88" width="30" height="7" rx="2" fill="#3a2a1e" ${S2}/><rect x="65" y="87" width="8" height="9" rx="1.5" fill="${t}" ${S2}/>
    <path d="M80 44 Q90 48 90 60 L78 60 Z" fill="url(#${mg})" ${S3}/>
    ${limb([[84, 58], [100, 70], [108, 66]], 9, shd(a, -.15))}
    <g transform="translate(104 68) rotate(8)"><rect x="-3" y="-2" width="7" height="15" rx="2" fill="#3a2a1e" ${S2}/><path d="M-3 2 l7 2 M-3 6 l7 2" stroke="#1d140d" stroke-width="1"/><circle cx="0.5" cy="15" r="3.2" fill="${t}" ${S2}/>
      <path d="M-12 -7 Q.5 -3 13 -7 L12 -2 Q.5 1 -11 -2 Z" fill="${t}" ${S2}/><path d="M-4 -6 L-3.5 -58 L0.5 -65 L4.5 -58 L5 -6 Z" fill="url(#${bl})" ${S3}/><path d="M0.5 -10 V-56" stroke="#6d7078" stroke-width="1.3"/></g>
    ${glove(106, 67, 4.6, shd(a, -.3))}
    <path d="M8 44 L50 44 L50 82 Q48 110 29 124 Q10 110 8 82 Z" fill="url(#${m})" ${S3}/>
    <path d="M13 49 L45 49 L45 82 Q44 104 29 116 Q14 104 13 82 Z" fill="url(#${sg})" ${S2}/>
    <path d="M13 66 L29 82 L45 66 L45 74 L29 90 L13 74 Z" fill="${t}" stroke="${OL}" stroke-width="1.4"/>
    <circle cx="29" cy="60" r="6" fill="url(#${mg})" ${S2}/><circle cx="29" cy="60" r="2" fill="${shd(a, .5)}"/>
    ${rivet([[11, 47], [47, 47], [10, 70], [48, 70], [16, 100], [42, 100], [29, 120]])}
    <path d="M20 54 l4 6 M38 96 l-5 5 M34 56 l3 -3" stroke="#000" stroke-opacity=".5" stroke-width="1.2"/>${shn('M12 52 Q12 84 20 102', .45, 2.5)}
    ${st === 'dark' ? dkSpikes([[82, 46, 20], [88, 50, 40]], a) : ''}${dkHelm(st, a, c, t, hb, `    <path d="M56 20 Q68 4 80 20 L82 46 Q68 52 54 46 Z" fill="url(#${hb})" ${S3}/><path d="M68 6 V46" stroke="${shd(a, -.45)}" stroke-width="1.6"/>
    <path d="M57 29 H80 L79 33 H58 Z" fill="#0b0b0e" stroke="${OL}" stroke-width="1"/><path d="M62 37 h12 M62 41 h12" stroke="#0b0b0e" stroke-width="1.4"/>
    <path d="M68 6 Q66 -4 74 -6 Q70 0 72 6 Z" fill="${c}" ${S2}/>${shn('M60 20 Q64 10 70 9', .7, 2)}`, 6)}`; } }),

  dkwand: Object.assign({}, ITEMS.dkwand, { svg(v) { const [r, e, m] = vv('dkwand', v), s = G(), rg = G(), hg = G(), wd = G(), ey = G();
    return `<defs><linearGradient id="${s}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shd(m, .75)}"/><stop offset=".35" stop-color="${shd(m, .2)}"/><stop offset=".7" stop-color="${m}"/><stop offset="1" stop-color="${shd(m, -.55)}"/></linearGradient>
      ${volG(rg, shd(r, .06), 'd')}${ballG(hg, shd(r, .1))}${volG(wd, '#5a3f2a')}
      <radialGradient id="${ey}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${e}" stop-opacity=".85"/><stop offset="1" stop-color="${e}" stop-opacity="0"/></radialGradient></defs>
    <path d="M92 142 L84 18" stroke="${OL}" stroke-width="7.5" stroke-linecap="round"/><path d="M92 142 L84 18" stroke="url(#${wd})" stroke-width="5" stroke-linecap="round"/>
    <path d="M90.5 128 L89.5 112 M88 98 L87 86" stroke="#2a1a10" stroke-width="5.6"/><path d="M89.2 126 l1 -2 M88.8 120 l1 -2 M88.4 114 l1 -2" stroke="#7a5a3a" stroke-width="1"/>
    <path d="M84 18 Q50 0 16 22 Q32 18 44 20 Q62 22 72 32 L84 28 Z" fill="url(#${s})" ${S3}/>
    <path d="M18 21 Q50 4 82 19" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.3"/><path d="M40 13 l2 3 l-3 1 M58 12 l1 3 l-3 0" stroke="${OL}" stroke-width=".9" fill="none"/>
    <rect x="79" y="16" width="11" height="14" rx="2" fill="#2a2b30" ${S2}/><path d="M80 20 h9 M80 25 h9" stroke="#6a6c72" stroke-width="1"/><circle cx="84.5" cy="23" r="1.4" fill="${e}"/>
    <path d="M40 40 Q58 30 76 40 L92 132 Q86 138 80 132 L76 138 L70 131 L62 138 L56 130 L48 138 L42 130 L34 137 L28 130 L22 132 Z" fill="url(#${rg})" ${S3}/>
    ${fold('M46 60 L40 128 M56 62 L54 132 M68 60 L72 130 M78 64 L86 126', .4, 1.8)}${shn('M44 50 Q38 90 30 126', .14, 2.5)}
    <path d="M42 86 Q60 92 80 86" fill="none" stroke="#5a4630" stroke-width="3"/><path d="M42 86 Q60 92 80 86" fill="none" stroke="#8a7050" stroke-width="1" stroke-dasharray="2 2"/>
    <path d="M52 90 L50 102 M66 90 L68 104" stroke="#5a4630" stroke-width="1.6"/><circle cx="50" cy="104" r="3" fill="#d8ccb0" ${S2}/><circle cx="68" cy="106" r="2.6" fill="${e}" fill-opacity=".8" ${S2}/>
    <circle cx="49" cy="103.5" r=".7" fill="#222"/><circle cx="51" cy="103.5" r=".7" fill="#222"/>
    <path d="M72 50 L88 58 L91 69 L84 73 L70 64 Z" fill="url(#${rg})" ${S3}/>${fold('M76 56 L84 66', .4)}
    <path d="M84 67 q3 -2 6 0 l1 4 l-3 3 l-4 -1 Z" fill="#cdbfa6" ${S2}/><path d="M86 69 h4 M86 71 h4" stroke="#8a7a62" stroke-width=".8"/>
    <path d="M44 52 L58 74 L80 86 L84 80 L64 66 L52 48 Z" fill="url(#${rg})" ${S3}/>${fold('M54 64 L66 74', .4)}
    <path d="M82 80 q3 -2 6 0 l1 4 l-3 3 l-4 -1 Z" fill="#cdbfa6" ${S2}/><path d="M84 82 h4 M84 84 h4" stroke="#8a7a62" stroke-width=".8"/>
    <path d="M36 42 Q44 4 64 8 Q82 12 82 44 Q76 50 70 48 Q60 54 50 48 Q42 50 36 42 Z" fill="url(#${hg})" ${S3}/>
    ${fold('M44 20 Q40 32 42 42 M74 18 Q80 30 78 42', .35, 1.8)}
    <path d="M46 36 Q58 20 72 36 Q66 46 59 46 Q52 46 46 36 Z" fill="#050507"/>
    <ellipse cx="59" cy="35" rx="16" ry="10" fill="url(#${ey})" opacity=".5"/>
    <g class="ri-glow"><path d="M51 33 L57 35 L51 36.5 Z M67 33 L61 35 L67 36.5 Z" fill="${e}"/><circle cx="54" cy="34.6" r="3.2" fill="${e}" opacity=".35"/><circle cx="64" cy="34.6" r="3.2" fill="${e}" opacity=".35"/></g>
    ${shn('M44 30 Q48 16 58 12', .35, 2)}`; } }),

  /* --- рыцарь со световым мечом: плащ, туника, пояс с подсумками, сапоги; лицо прежнее (у тёмного — злое) --- */
  knight: Object.assign({}, ITEMS.knight, { svg(v) { const [robe, blade, tunic] = vv('knight', v), g = G(), h = G(), rg = G(), tg = G(), hg = G(), dark = robe === '#1d1b22';
    return `<defs>${grad(g, '#fff', blade)}<radialGradient id="${h}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${blade}" stop-opacity=".9"/><stop offset=".4" stop-color="${blade}" stop-opacity=".35"/><stop offset="1" stop-color="${blade}" stop-opacity="0"/></radialGradient>
      ${volG(rg, dark ? '#2e2b36' : robe, 'd')}${volG(tg, tunic)}${ballG(hg, dark ? '#2e2b36' : robe)}</defs>
    <g class="ri-blade"><ellipse class="ri-halo" cx="72" cy="40" rx="30" ry="44" fill="url(#${h})"/>
      <rect x="62" y="2" width="20" height="75" rx="10" fill="${blade}" opacity=".28"/><rect x="65" y="4.5" width="14" height="72.5" rx="7" fill="${blade}" opacity=".5"/>
      <rect x="67.5" y="7" width="9" height="70" rx="4.5" fill="${blade}" opacity=".75"/><rect x="69.6" y="9" width="4.8" height="68" rx="2.4" fill="#fff"/></g><!--/blade-->
    <path d="M24 40 Q16 84 14 128 L74 128 Q72 84 64 40 Z" fill="url(#${rg})" ${S3}/>${fold('M22 70 L18 124 M66 72 L70 124', .35, 1.8)}
    <path d="M33 56 L55 56 L59 124 L29 124 Z" fill="url(#${tg})" ${S3}/>
    <path d="M36 56 L44 72 L52 56" fill="none" stroke="${shd(tunic, -.45)}" stroke-width="2"/><path d="M38 56 L44 68 L50 56" fill="${shd(tunic, .35)}" opacity=".6"/>
    ${fold('M38 92 L36 122 M46 92 L46 122 M52 92 L54 122', .25, 1.4)}
    <rect x="31" y="82" width="27" height="7" rx="2" fill="#3a2716" ${S2}/><rect x="41.5" y="81.5" width="6" height="8" rx="1.2" fill="#b9a27a" stroke="${OL}" stroke-width="1"/>
    <rect x="32" y="88" width="6" height="7" rx="1.5" fill="#4a3220" stroke="${OL}" stroke-width="1"/><rect x="50" y="88" width="6" height="7" rx="1.5" fill="#4a3220" stroke="${OL}" stroke-width="1"/>
    <path d="M28 124 L40 124 L40 130 L26 130 Z M48 124 L60 124 L62 130 L48 130 Z" fill="#2a1d14" ${S2}/>${shn('M29 125 h8 M50 125 h8', .3, 1)}
    <rect x="67" y="72" width="10" height="20" rx="2" fill="#9a9aa6" ${S2}/><path d="M67 76 H77 M67 80 H77 M67 84 H77 M67 88 H77" stroke="${OL}" stroke-width="1.4"/><rect x="66" y="70" width="12" height="4" rx="1" fill="#c9c9d2" ${S2}/><circle cx="72" cy="94" r="2" fill="#555" ${S2}/>
    <path d="M58 56 Q70 66 76 82 L66 88 Q60 74 54 66 Z" fill="url(#${rg})" ${S3}/>${fold('M60 64 L68 80', .4)}<circle cx="72" cy="86" r="5" fill="#e8b996" ${S2}/>
    <path d="M30 56 Q20 70 14 86 L24 92 Q28 78 36 68 Z" fill="url(#${rg})" ${S3}/>${fold('M28 66 L20 84', .4)}<circle cx="19" cy="90" r="5" fill="#e8b996" ${S2}/>
    <path d="M26 30 Q44 4 62 30 L64 56 Q44 64 24 56 Z" fill="url(#${hg})" ${S3}/>${fold('M30 34 Q28 46 30 54 M58 34 Q60 46 58 54', .35, 1.6)}
    <path d="M32 33 Q44 22 56 33 L56 52 Q44 58 32 52 Z" fill="#000" fill-opacity=".45"/>
    ${dark ? `<path d="M34 34 Q44 26 54 34 L54 50 Q44 56 34 50 Z" fill="#b9b2a8" ${S2}/>
      <path d="M34 34 Q44 26 54 34 L54 41 Q44 36 34 41 Z" fill="#000" opacity=".45"/>
      <path d="M34 34 Q44 22 54 34 Q44 30 34 34 Z" fill="#2e2b36" ${S2}/>
      <path d="M36 38.5 L42.5 41.5 M52 38.5 L45.5 41.5" stroke="${OL}" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="40" cy="43.5" r="2.6" fill="#ffd23a" opacity=".45"/><circle cx="48" cy="43.5" r="2.6" fill="#ffd23a" opacity=".45"/>
      <path d="M38 43.2 L42 42.4 L41.4 44.6 Z M50 43.2 L46 42.4 L46.6 44.6 Z" fill="#ffcc1a" stroke="#c2410c" stroke-width=".6"/>
      <path d="M43 44 L42 47.5 L44 47.5" fill="none" stroke="#7d756b" stroke-width="1"/>
      <path d="M39.5 51 Q44 48 48.5 51" fill="none" stroke="${OL}" stroke-width="2"/><path d="M38 48 L36.5 46 M50 48 L51.5 46" stroke="#7d756b" stroke-width="1"/>`
    : `<path d="M34 34 Q44 26 54 34 L54 50 Q44 56 34 50 Z" fill="#e8b996" ${S2}/><path d="M50 36 Q54 44 50 52" stroke="#c48d6a" stroke-width="2" fill="none" opacity=".6"/>
      <path d="M34 34 Q44 22 54 34 Q44 30 34 34 Z" fill="${shd(robe, -.2)}" ${S2}/>
      <path d="M37.5 39 Q40 37.5 42.5 39 M45.5 39 Q48 37.5 50.5 39" stroke="#6b4a2e" stroke-width="1.2" fill="none"/>
      <circle cx="40" cy="42" r="2" fill="${OL}"/><circle cx="48" cy="42" r="2" fill="${OL}"/><circle cx="40.6" cy="41.4" r=".6" fill="#fff"/><circle cx="48.6" cy="41.4" r=".6" fill="#fff"/>
      <path d="M44 43 L43 46.5 L45 46.5" fill="none" stroke="#c48d6a" stroke-width="1"/><path d="M40 49 Q44 51 48 49" fill="none" stroke="${OL}" stroke-width="2"/>`}
    ${shn('M32 26 Q40 14 48 14', .35, 2.5)}`; } }),

  /* --- космодесантник: массивная силовая броня, наплечники-купола, рифлёные сочленения, орёл-эмблема без знаков --- */
  marine: Object.assign({}, ITEMS.marine, { svg(v) { const [a, t] = vv('marine', v), d = '#1d1d22', ag = G(), pg = G(), hg = G(), tg = G(), gg = G();
    return `<defs>${volG(ag, a, 'd')}${ballG(pg, a)}${ballG(hg, a)}${volG(tg, t, 'd')}<linearGradient id="${gg}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#55575e"/><stop offset=".4" stop-color="#26272c"/><stop offset="1" stop-color="#0d0d10"/></linearGradient></defs>
    ${limb([[44, 94], [40, 112], [38, 124]], 14, a)}${limb([[66, 94], [70, 112], [72, 124]], 14, a)}
    <ellipse cx="40" cy="110" rx="8" ry="7" fill="url(#${pg})" ${S2}/><ellipse cx="70" cy="110" rx="8" ry="7" fill="url(#${pg})" ${S2}/>
    <path d="M28 122 L50 122 L52 130 L26 130 Z M58 122 L80 122 L84 130 L58 130 Z" fill="url(#${ag})" ${S2}/><path d="M28 125 H50 M60 125 H82" stroke="${t}" stroke-width="2"/>
    <path d="M30 50 L80 50 L84 92 L26 92 Z" fill="url(#${ag})" ${S3}/>
    <path d="M38 54 L72 54 L68 80 L42 80 Z" fill="url(#${tg})" ${S2}/>
    <path d="M55 58 L55 78 M44 64 Q50 60 55 66 Q60 60 66 64 M46 70 Q50 68 55 72 Q60 68 64 70" fill="none" stroke="${OL}" stroke-width="1.8"/><circle cx="55" cy="61" r="2.4" fill="${shd(t, -.3)}" stroke="${OL}" stroke-width="1"/>
    ${shn('M40 56 L45 78', .5, 1.6)}
    <rect x="28" y="84" width="54" height="10" rx="3" fill="${d}" ${S2}/><circle cx="55" cy="89" r="5.5" fill="url(#${tg})" ${S2}/><circle cx="55" cy="89" r="2" fill="${shd(t, -.4)}"/>
    ${[34, 42, 68, 76].map(x => `<rect x="${x - 2.5}" y="86" width="5" height="6" rx="1" fill="#3a3b42" stroke="${OL}" stroke-width=".8"/>`).join('')}
    <path d="M32 92 L40 104 L48 94 M62 94 L70 104 L78 92" fill="url(#${ag})" ${S2}/>
    <path d="M6 46 Q8 24 30 26 L40 34 L38 62 Q20 68 8 60 Z" fill="url(#${pg})" ${S3}/>
    <path d="M104 46 Q102 24 80 26 L70 34 L72 62 Q90 68 102 60 Z" fill="url(#${pg})" ${S3}/>
    <path d="M9 48 Q22 41 37 45 M101 48 Q88 41 73 45" stroke="${t}" stroke-width="3.2" fill="none"/>
    <path d="M10 56 Q22 52 36 56 M100 56 Q88 52 74 56" stroke="#000" stroke-opacity=".3" stroke-width="1.4" fill="none"/>
    ${rivet([[14, 40], [22, 34], [96, 40], [88, 34]])}${shn('M12 38 Q18 30 28 30', .7, 2.2)}${shn('M98 38 Q94 32 88 31', .4, 2)}
    <g class="ri-gun" transform="translate(28 84) rotate(-12)"><path d="M0 -7 L70 -7 Q74 -7 74 -3 L74 5 Q74 9 70 9 L4 9 Q0 9 0 5 Z" fill="url(#${gg})" ${S3}/>
      <rect x="72" y="-4" width="12" height="9" rx="1.5" fill="#26272c" ${S2}/><rect x="83" y="-2.5" width="5" height="6" fill="#111" ${S2}/>
      <rect x="-8" y="-5" width="10" height="13" rx="2" fill="#26272c" ${S2}/><rect x="24" y="7" width="10" height="15" rx="1.5" fill="#26272c" ${S2}/><path d="M24 12 h10" stroke="#55575e" stroke-width="1"/>
      <rect x="40" y="-13" width="16" height="7" rx="1.5" fill="#26272c" ${S2}/><circle cx="54" cy="-9.5" r="1.4" fill="#ff3b3b"/><rect x="58" y="-10" width="9" height="4" rx="1" fill="${t}" stroke="${OL}" stroke-width="1"/>
      <path d="M6 -2 h56 M6 2 h44" stroke="#6a6c72" stroke-width="1"/>${shn('M4 -5 H70', .35, 1.2)}</g>
    ${limb([[18, 62], [22, 78], [36, 82]], 12, a)}<path d="M16 66 h10 M18 70 h10 M19 74 h10" stroke="#111" stroke-opacity=".5" stroke-width="1"/>${glove(37, 81, 6, shd(a, -.35))}
    ${limb([[92, 62], [90, 74], [80, 76]], 12, a)}${glove(79, 75, 6, shd(a, -.35))}
    <path d="M40 30 Q55 6 70 30 L71 46 Q55 55 39 46 Z" fill="url(#${hg})" ${S3}/>
    <path d="M55 19 V28" stroke="${shd(a, -.4)}" stroke-width="2.4"/>${shn('M46 27 Q50 21 54 20', .7, 2)}
    <path d="M43 31 L53 35.5 L43 38.5 Z M67 31 L57 35.5 L67 38.5 Z" fill="#ff3b3b" stroke="${OL}" stroke-width="1"/><path d="M44.5 32.5 L48 34" stroke="#fff" stroke-width=".9" opacity=".8"/>
    <g class="ri-say"><circle cx="48" cy="35" r="9" fill="#ff2a2a" opacity=".35"/><circle cx="62" cy="35" r="9" fill="#ff2a2a" opacity=".35"/><path d="M44 32 L53 36 L44 38 Z M66 32 L57 36 L66 38 Z" fill="#fff2d0"/></g>
    <path d="M48 40 L62 40 L60 50 L50 50 Z" fill="${d}" ${S2}/><path d="M52 42 V48 M55 42 V49 M58 42 V48" stroke="#8a8c92" stroke-width="1.2"/>
    <circle cx="43" cy="45" r="2" fill="#3a3b42" stroke="${OL}" stroke-width=".8"/><circle cx="67" cy="45" r="2" fill="#3a3b42" stroke="${OL}" stroke-width=".8"/>`; } })
});

/* ---------- детализированные шлемы и бюсты (Денис 07:07): рейнджер, силовая броня, ледяной король, орк ----------
   Точки свечения (glow3, eyes), классы ri-glow / ri-jaw / ri-eyeglow и размеры прежние. */
const hose = (x1, y1, cx, cy, x2, y2, w, c) => { let s = ''; const n = 9;
  for (let i = 0; i <= n; i++) { const t = i / n, x = (1 - t) * (1 - t) * x1 + 2 * t * (1 - t) * cx + t * t * x2, y = (1 - t) * (1 - t) * y1 + 2 * t * (1 - t) * cy + t * t * y2;
    s += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${w / 2}" ry="${w / 2.6}" fill="${i % 2 ? c : shd(c, .25)}" stroke="${OL}" stroke-width="1.2"/>`; }
  return s; };
const stitch = (d, c) => `<path d="${d}" fill="none" stroke="${c || '#c9b48a'}" stroke-width="1" stroke-dasharray="2 2" opacity=".8"/>`;

Object.assign(ITEMS, {
  ranger: Object.assign({}, ITEMS.ranger, { svg(v) { const [lens, rim] = vv('ranger', v), hg = G(), cg = G(), mg = G(), e = G(), rg = G(), fg = G();
    return `<defs>${ballG(hg, '#3b3833')}${volG(cg, '#5a4632', 'd')}${volG(mg, '#2e2a25', 'd')}${metal(rg, '#8a8478')}
      <radialGradient id="${e}" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#fff"/><stop offset=".22" stop-color="${lens}"/><stop offset=".85" stop-color="${shd(lens, -.75)}"/><stop offset="1" stop-color="#120404"/></radialGradient>
      <radialGradient id="${fg}" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#9a9488"/><stop offset=".6" stop-color="#5b554b"/><stop offset="1" stop-color="#2a2723"/></radialGradient></defs>
    <path d="M6 116 L16 86 Q52 72 88 86 L98 116 Z" fill="url(#${cg})" ${S3}/>
    <path d="M16 86 Q30 96 34 116 M88 86 Q74 96 70 116" fill="none" stroke="#2e241a" stroke-width="2.5"/>${stitch('M20 90 Q32 98 36 114 M84 90 Q72 98 68 114')}
    ${fold('M44 92 L42 114 M60 92 L62 114', .35)}<path d="M26 104 h10 v5 h-10 Z M68 104 h10 v5 h-10 Z" fill="#2a2018" stroke="${OL}" stroke-width="1"/><rect x="29" y="103" width="4" height="7" rx="1" fill="#a89a7a" stroke="${OL}" stroke-width=".8"/><rect x="71" y="103" width="4" height="7" rx="1" fill="#a89a7a" stroke="${OL}" stroke-width=".8"/>
    <path d="M22 80 Q52 96 82 80 L86 92 Q52 106 18 92 Z" fill="${shd('#5a4632', -.2)}" ${S2}/>${stitch('M24 86 Q52 100 80 86')}
    <path d="M16 58 Q14 8 52 7 Q90 8 88 58 L88 76 Q52 90 16 76 Z" fill="url(#${hg})" ${S3}/>
    ${[20, 30, 40].map(y => `<path d="M${22 - y / 12} ${y} Q52 ${y - 13} ${82 + y / 12} ${y}" stroke="#0a0a09" stroke-opacity=".6" stroke-width="2.2" fill="none"/><path d="M${22 - y / 12} ${y - 2} Q52 ${y - 15} ${82 + y / 12} ${y - 2}" stroke="#fff" stroke-opacity=".12" stroke-width="1.2" fill="none"/>`).join('')}
    <path d="M58 18 l6 8 l-2 4 M70 34 l5 3 M28 30 l4 -2" stroke="#8a8478" stroke-width="1.1" fill="none" opacity=".8"/>
    <path d="M16 62 Q52 54 88 62" stroke="#0a0a09" stroke-width="2" fill="none" opacity=".6"/>
    <path d="M24 44 Q52 34 80 44 L78 80 Q52 98 26 80 Z" fill="url(#${mg})" ${S2}/>${stitch('M28 48 Q52 40 76 48 M30 78 Q52 92 74 78', '#7a6a52')}
    ${fold('M34 72 Q40 80 46 82 M70 72 Q64 80 58 82', .4)}
    <circle cx="39" cy="56" r="13" fill="url(#${rg})" ${S2}/><circle cx="65" cy="56" r="13" fill="url(#${rg})" ${S2}/>
    ${rivet([[39, 44.5], [50.5, 56], [39, 67.5], [27.5, 56], [65, 44.5], [76.5, 56], [65, 67.5], [53.5, 56]])}
    <g class="ri-glow"><circle cx="39" cy="56" r="18" fill="${lens}" opacity=".2"/><circle cx="65" cy="56" r="18" fill="${lens}" opacity=".2"/><circle cx="39" cy="56" r="9" fill="url(#${e})"/><circle cx="65" cy="56" r="9" fill="url(#${e})"/></g>
    <circle cx="35.5" cy="52" r="2.4" fill="#fff" opacity=".85"/><circle cx="61.5" cy="52" r="2.4" fill="#fff" opacity=".85"/><path d="M33 60 Q36 63 40 63" stroke="#fff" stroke-opacity=".35" stroke-width="1" fill="none"/>
    ${hose(30, 80, 18, 90, 24, 102, 7, '#3a3631')}${hose(74, 80, 86, 90, 80, 102, 7, '#3a3631')}
    <path d="M44 70 L60 70 L60 88 L44 88 Z" fill="url(#${mg})" ${S2}/><path d="M46 74 H58 M46 78 H58 M46 82 H58" stroke="#0e0d0b" stroke-width="1.6"/>
    <circle cx="52" cy="95" r="10" fill="url(#${fg})" ${S2}/><circle cx="52" cy="95" r="6.5" fill="#24221f" stroke="${OL}" stroke-width="1"/>
    ${[0, 1, 2, 3, 4, 5].map(i => `<path d="M52 95 L${(52 + Math.cos(i * Math.PI / 3) * 6).toFixed(1)} ${(95 + Math.sin(i * Math.PI / 3) * 6).toFixed(1)}" stroke="#5b554b" stroke-width="1"/>`).join('')}<circle cx="52" cy="95" r="1.8" fill="#5b554b"/>
    ${shn('M26 30 Q34 15 50 12', .4, 2.5)}${shn('M45 88 q-1 4 2 6', .3, 1)}`; } }),

  power: Object.assign({}, ITEMS.power, { svg(v) { const [a, b, lamp] = vv('power', v), hg = G(), pg = G(), dg = G(), mg = G();
    return `<defs>${ballG(hg, a)}${volG(pg, a, 'd')}${volG(dg, '#2e3128', 'd')}${metal(mg, '#8c8f84')}</defs>
    <path d="M20 86 Q6 92 10 108 L106 108 Q110 92 96 86 Z" fill="url(#${dg})" ${S3}/>
    <path d="M24 92 h68" stroke="#14150f" stroke-width="2"/>${rivet([[18, 98], [30, 96], [86, 96], [98, 98]])}
    ${hose(26, 70, 10, 84, 24, 100, 8, '#3c3d38')}${hose(90, 70, 106, 84, 92, 100, 8, '#3c3d38')}
    <path d="M20 44 Q22 10 58 9 Q94 10 96 44 L100 84 Q58 102 16 84 Z" fill="url(#${hg})" ${S3}/>
    <path d="M20 44 Q22 10 58 9 L58 40 Q36 40 20 44 Z" fill="#fff" fill-opacity=".06"/>
    <path d="M24 40 Q58 30 92 40 M18 70 Q58 82 98 70" stroke="${OL}" stroke-width="1.6" fill="none"/>
    <path d="M48 10 L68 10 L66 42 L50 42 Z" fill="url(#${pg})" stroke="${OL}" stroke-width="2"/><path d="M52 13 L54 40" stroke="#fff" stroke-opacity=".3" stroke-width="2"/><path d="M58 14 V40" stroke="${OL}" stroke-width="1" opacity=".6"/>
    <path d="M22 54 Q14 60 18 74 L26 72 Q24 62 28 56 Z M94 54 Q102 60 98 74 L90 72 Q92 62 88 56 Z" fill="url(#${pg})" ${S2}/>
    <path d="M30 18 l8 -2 l-2 4 Z M78 46 l3 4 M40 30 q4 2 8 0 M84 30 l4 6" stroke="#d9d6c6" stroke-opacity=".6" stroke-width="1.3" fill="none"/>
    ${[[34, 26], [80, 22], [26, 36], [90, 40], [30, 64], [86, 64]].map(([x, y], i) => `<ellipse cx="${x}" cy="${y}" rx="${2 + i % 2}" ry="${1.4 + i % 2}" fill="${shd(a, .45)}" opacity=".7"/>`).join('')}
    <rect x="26" y="43" width="64" height="21" rx="8" fill="url(#${mg})" ${S2}/><rect x="29" y="45.5" width="58" height="16" rx="6.5" fill="#0f1012" stroke="${OL}" stroke-width="1"/>
    <g class="ri-glow"><circle cx="43" cy="53" r="6.8" fill="${lamp}"/><circle cx="73" cy="53" r="6.8" fill="${lamp}"/><circle cx="43" cy="53" r="11" fill="${lamp}" opacity=".3"/><circle cx="73" cy="53" r="11" fill="${lamp}" opacity=".3"/><ellipse cx="58" cy="53" rx="40" ry="16" fill="${lamp}" opacity=".12"/></g>
    <circle cx="40.5" cy="50.5" r="2" fill="#fff" opacity=".85"/><circle cx="70.5" cy="50.5" r="2" fill="#fff" opacity=".85"/><path d="M32 48 h52" stroke="#fff" stroke-opacity=".12" stroke-width="1.2"/>
    <path d="M42 66 L74 66 L69 92 L47 92 Z" fill="url(#${dg})" ${S2}/>${[51, 56, 61, 66].map(x => `<path d="M${x} 70 V88" stroke="#0a0b08" stroke-width="2.6"/><path d="M${x + 1.3} 70 V88" stroke="#fff" stroke-opacity=".15" stroke-width=".8"/>`).join('')}
    <circle cx="36" cy="80" r="5" fill="url(#${mg})" ${S2}/><circle cx="80" cy="80" r="5" fill="url(#${mg})" ${S2}/><circle cx="36" cy="80" r="1.6" fill="#222"/><circle cx="80" cy="80" r="1.6" fill="#222"/>
    <rect x="75" y="18" width="18" height="13" rx="2.5" fill="url(#${mg})" ${S2}/><circle cx="84" cy="24.5" r="4.6" fill="#2a2c28" stroke="${OL}" stroke-width="1"/><circle cx="84" cy="24.5" r="3.4" fill="#fffbe0" class="ri-glow"/>
    ${rivet([[24, 40], [92, 40], [22, 72], [94, 72], [36, 22], [80, 36], [50, 12], [66, 12], [51, 39], [65, 39]])}
    <path d="M24 82 L34 86 L30 90 Z M82 86 L92 82 L88 90 Z" fill="${lamp}" fill-opacity=".55" stroke="${OL}" stroke-width="1"/>
    ${shn('M28 34 Q34 17 48 13', .5, 2.5)}`; } }),

  iceking: Object.assign({}, ITEMS.iceking, { svg() { const st = G(), cr = G(), ic = G(), sk = G(), cl = G(), gm = G();
    return `<defs>${metal(st, '#5d7089')}<linearGradient id="${cr}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4fbff"/><stop offset=".35" stop-color="#a9d6f5"/><stop offset=".7" stop-color="#5e9cc8"/><stop offset="1" stop-color="#2b5378"/></linearGradient>
      <linearGradient id="${ic}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#bfe6ff"/><stop offset="1" stop-color="#5aa0d6"/></linearGradient>
      <radialGradient id="${sk}" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#eef6fb"/><stop offset=".6" stop-color="#c9dbe8"/><stop offset="1" stop-color="#8aa2b8"/></radialGradient>
      ${volG(cl, '#2c3a52', 'd')}<radialGradient id="${gm}" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#fff"/><stop offset=".4" stop-color="#7fe0ff"/><stop offset="1" stop-color="#1a5a8a"/></radialGradient></defs>
    <rect x="31" y="122" width="38" height="20" rx="2" fill="url(#${cl})" ${S3}/><path d="M33 128 H67" stroke="#7fa6c8" stroke-width="1" opacity=".6"/>
    <path d="M4 122 Q6 98 30 92 L50 100 L70 92 Q94 98 96 122 Z" fill="url(#${cl})" ${S3}/>
    ${fold('M20 104 Q26 112 24 122 M78 104 Q72 112 76 122', .4)}
    <path d="M2 108 Q4 92 22 88 L32 98 Q18 104 14 116 Z" fill="url(#${st})" ${S2}/><path d="M98 108 Q96 92 78 88 L68 98 Q82 104 86 116 Z" fill="url(#${st})" ${S2}/>
    <path d="M6 100 L10 82 L16 96 L20 80 L26 94 M94 100 L90 82 L84 96 L80 80 L74 94" fill="url(#${ic})" stroke="${OL}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M8 104 Q16 98 26 98 M92 104 Q84 98 74 98" stroke="#a9c4dc" stroke-width="1" fill="none"/>${rivet([[12, 106], [20, 100], [88, 106], [80, 100]])}
    <path d="M28 72 Q50 116 72 72 L68 98 Q50 120 32 98 Z" fill="#eef6fb" ${S2}/>
    ${[38, 44, 50, 56, 62].map((x, i) => `<path d="M${x} ${84 + (i % 2) * 2} Q${x + (i - 2) * .6} ${98 + (i % 2) * 3} ${x + (i - 2)} ${108 - Math.abs(i - 2) * 3}" stroke="#a9bfcf" stroke-width="1.3" fill="none"/>`).join('')}
    <path d="M30 44 Q30 24 50 24 Q70 24 70 44 L68 70 Q50 82 32 70 Z" fill="url(#${sk})" ${S3}/>
    <path d="M36 56 Q38 66 44 70 M64 56 Q62 66 56 70" stroke="#7b93aa" stroke-width="1.3" fill="none" opacity=".7"/><path d="M50 50 L48 60 Q50 62 53 60" stroke="#7b93aa" stroke-width="1.4" fill="none"/>
    <path d="M42 66 Q50 63 58 66" stroke="#4d6378" stroke-width="2" fill="none"/>
    <path d="M34 46 Q41 43 47 48 M66 46 Q59 43 53 48" stroke="#2c3a52" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    <path d="M36 50 Q41 47 46 50 Q41 53 36 50 Z M54 50 Q59 47 64 50 Q59 53 54 50 Z" fill="#0d1a2a"/>
    <g class="ri-glow"><circle cx="41" cy="50" r="3.2" fill="#9ff0ff"/><circle cx="59" cy="50" r="3.2" fill="#9ff0ff"/><circle cx="41" cy="50" r="8" fill="#7fe0ff" opacity=".3"/><circle cx="59" cy="50" r="8" fill="#7fe0ff" opacity=".3"/></g>
    <path d="M24 40 Q26 22 50 20 Q74 22 76 40 L76 50 L70 48 L68 38 Q50 32 32 38 L30 48 L24 50 Z" fill="url(#${st})" ${S3}/>
    <path d="M24 36 L18 20 L30 28 L34 8 L42 24 L50 0 L58 24 L66 8 L70 28 L82 20 L76 36 Q50 30 24 36 Z" fill="url(#${cr})" ${S3}/>
    <path d="M34 8 L38 26 M50 0 L50 24 M66 8 L62 26 M18 20 L28 32 M82 20 L72 32" stroke="#fff" stroke-opacity=".75" stroke-width="1.3"/>
    <path d="M26 38 Q50 30 74 38 L74 44 Q50 36 26 44 Z" fill="#22304a" ${S2}/>
    ${[30, 38, 46, 54, 62, 70].map(x => `<path d="M${x} ${40 - Math.abs(x - 50) * .05} l2 -2 l2 2 l-2 2 Z" fill="#7fa6c8" opacity=".8"/>`).join('')}
    <path d="M44 38 L50 31 L56 38 L50 45 Z" fill="url(#${gm})" ${S2}/><circle cx="50" cy="38" r="2.6" fill="#ffffff" class="ri-glow"/>
    <path d="M26 46 Q24 56 28 64 M74 46 Q76 56 72 64" stroke="#3d5070" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M26 46 Q24 56 28 64 M74 46 Q76 56 72 64" stroke="#a9c4dc" stroke-width="1" fill="none"/>
    ${shn('M30 30 Q36 22 46 20', .6, 2)}${shn('M10 116 Q14 104 26 98', .3, 2)}`; } }),

  orc: Object.assign({}, ITEMS.orc, { svg(v) { const [sk, dk] = vv('orc', v), g = G(), lg = G(), tg = G();
    return `<defs>${ballG(g, sk)}${volG(lg, '#5a4630', 'd')}<linearGradient id="${tg}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#c9bc98"/><stop offset=".6" stop-color="#efe6cf"/><stop offset="1" stop-color="#fffaf0"/></linearGradient></defs>
    <path d="M22 118 Q24 96 52 92 Q80 96 82 118 Z" fill="url(#${lg})" ${S3}/>${stitch('M28 106 Q52 98 76 106', '#a8895a')}
    <path d="M30 98 L26 88 L36 94 Z M74 98 L78 88 L68 94 Z M52 92 L52 82 L58 92 Z" fill="#8a8c92" stroke="${OL}" stroke-width="1.4"/>
    <rect x="44" y="104" width="16" height="9" rx="2" fill="#2a2018" stroke="${OL}" stroke-width="1"/><circle cx="52" cy="108.5" r="2.6" fill="#c9a03c" stroke="${OL}" stroke-width=".8"/>
    <path d="M46 4 Q54 -2 60 6 L57 24 L45 24 Z" fill="#1d1d1d" ${S2}/><path d="M47 8 Q53 6 58 9" stroke="#444" stroke-width="1.2" fill="none"/><path d="M46 13 H58" stroke="#c9a03c" stroke-width="3.2"/><path d="M46 13 H58" stroke="#fff3b0" stroke-width=".8" opacity=".7"/>
    <path d="M57 20 Q66 22 70 34 Q68 40 64 42" stroke="#1d1d1d" stroke-width="3" fill="none"/><circle cx="64" cy="43" r="2.2" fill="#c9a03c" stroke="${OL}" stroke-width=".8"/>
    <path d="M8 38 L28 46 L26 60 Q14 52 8 38 Z" fill="url(#${g})" ${S3}/><path d="M96 38 L76 46 L78 60 Q90 52 96 38 Z" fill="url(#${g})" ${S3}/>
    <path d="M14 42 L24 50 M90 42 L80 50" stroke="${dk}" stroke-width="1.4"/><circle cx="13" cy="45" r="3" fill="none" stroke="#c9a03c" stroke-width="2"/><circle cx="18" cy="49" r="2.4" fill="none" stroke="#c9a03c" stroke-width="1.6"/>
    <path d="M28 38 Q30 16 52 16 Q74 16 76 38 L78 70 Q70 94 52 96 Q34 94 26 70 Z" fill="url(#${g})" ${S3}/>
    ${fold('M36 30 Q44 26 50 30 M54 30 Q60 26 68 30 M40 64 Q36 70 38 76 M64 64 Q68 70 66 76', .35, 1.5)}
    <path d="M60 26 l7 12 M63 28 l-4 5 M66 32 l-4 4" stroke="${dk}" stroke-width="2"/><path d="M30 56 l6 6" stroke="#e0c3a8" stroke-width="1.2" opacity=".6"/>
    <path d="M30 44 L48 49 L46 53 Z M74 44 L56 49 L58 53 Z" fill="${shd(dk, -.25)}" ${S2}/>
    <path d="M34 52 Q40 49 46 53 Q40 58 34 52 Z M58 53 Q64 49 70 52 Q64 58 58 53 Z" fill="#1a1208"/>
    <circle cx="40" cy="53.5" r="3" fill="#ffd23f" class="ri-eyeglow"/><circle cx="64" cy="53.5" r="3" fill="#ffd23f" class="ri-eyeglow"/><circle cx="39" cy="52.5" r=".9" fill="#fff"/><circle cx="63" cy="52.5" r=".9" fill="#fff"/>
    <path d="M46 58 Q48 66 44 68 Q52 72 60 68 Q56 66 58 58" fill="${shd(sk, -.15)}" stroke="${OL}" stroke-width="1.4"/><circle cx="48" cy="66" r="1.4" fill="${OL}"/><circle cx="56" cy="66" r="1.4" fill="${OL}"/>
    <g class="ri-jaw"><path d="M32 74 Q52 92 72 74 L70 86 Q52 98 34 86 Z" fill="${shd(sk, -.3)}" ${S2}/><path d="M38 82 Q52 90 66 82" stroke="${OL}" stroke-width="1.2" fill="none" opacity=".5"/>
      <path d="M38 80 Q34 70 36 60 Q42 70 44 78 Z M66 80 Q70 70 68 60 Q62 70 60 78 Z" fill="url(#${tg})" ${S2}/><path d="M37 74 l2 -1 M67 74 l-2 -1" stroke="#a89a78" stroke-width="1"/></g>
    ${shn('M34 28 Q40 20 50 19', .5, 2.5)}`; } })

});
// мраморный гоплит: гравировка на шлеме, кромки нащёчников, держатель гребня, сколы мрамора
{ const old = ITEMS.hoplite.svg, sh = '#8f8675';
  ITEMS.hoplite = Object.assign({}, ITEMS.hoplite, { svg(v) { return old(v) + `
    <path d="M30 44 Q49 38 68 44" stroke="${sh}" stroke-width="1.2" fill="none"/>${[34, 40, 46, 52, 58, 64].map(x => `<path d="M${x} ${43 - Math.abs(x - 49) * .02} q1.5 -2.5 3 0" stroke="${sh}" stroke-width=".9" fill="none"/>`).join('')}
    <path d="M32 30 Q30 36 32 44 M66 30 Q68 36 66 44" stroke="#fff" stroke-opacity=".6" stroke-width="1.2" fill="none"/>
    <path d="M44 20 Q49 17 54 20 L53 24 Q49 22 45 24 Z" fill="#d9d2c3" stroke="${sh}" stroke-width="1"/>
    <path d="M39 30 q-2 3 0 6 M59 30 q2 3 0 6" stroke="${sh}" stroke-width="1" fill="none"/>
    <path d="M20 122 l3 -2 l1 3 Z M80 112 l2 -3 l2 2 Z M60 136 l3 -1 l0 3 Z" fill="#b8af9c" stroke="${sh}" stroke-width=".6"/>
    <path d="M36 70 Q34 76 37 80" stroke="#fff" stroke-opacity=".5" stroke-width="1.2" fill="none"/>`; } }); }
// композитор: мягкие амбушюры, провод, пряди и тени на мраморе — внутри качающейся головы
{ const old = ITEMS.composer.svg;
  ITEMS.composer = Object.assign({}, ITEMS.composer, { svg(v) { const r = old(v), c = vv('composer', v)[2], extra = `
    <rect x="18.5" y="46" width="6" height="16" rx="3" fill="${shd(c, .3)}" opacity=".7"/><rect x="67.5" y="46" width="6" height="16" rx="3" fill="${shd(c, -.3)}" opacity=".7"/>
    <path d="M22 50 Q20 16 46 14" stroke="#fff" stroke-opacity=".25" stroke-width="1.5" fill="none"/>
    <path d="M27 58 Q30 76 40 82" stroke="${OL}" stroke-width="1.6" fill="none"/>
    <path d="M28 20 q3 -4 6 0 q3 -4 6 0 M54 16 q3 -4 6 0 q3 -4 6 0" stroke="${shd(vv('composer', v)[1], -.3)}" stroke-width="1.2" fill="none"/>
    <path d="M30 56 Q34 66 40 70 M62 56 Q58 66 52 70" stroke="#000" stroke-opacity=".14" stroke-width="2" fill="none"/>`;
    const i = r.lastIndexOf('</g>'); return i < 0 ? r : r.slice(0, i) + extra + r.slice(i); } }); }
// тёмный рыцарь: воронёный клинок с красной кромкой
for (const k of ['dkgreat', 'dkshield']) { const f = ITEMS[k].svg; ITEMS[k].svg = function (v, ...r) { const m = f.call(this, v, ...r); return vv(k, v)[3] !== 'dark' ? m : m.replace('stop-color="#f4f5f7"', 'stop-color="#8a8290"').replace('stop-color="#b9bdc4"', 'stop-color="#4a4450"').replace(/stroke="#6d7078" stroke-width="(1\.[36])"/, 'stroke="#ff3344" stroke-width="$1"'); }; }
const ITEM_KEYS = Object.keys(ITEMS);
/* ================= движок: поверхности, физика, разбивание, звук, перетаскивание ================= */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const uid = () => Math.random().toString(36).slice(2, 9);
const E = s => (typeof esc === 'function' ? esc(s) : String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'));
const trR = s => { try { return typeof I18N !== 'undefined' && I18N.tr ? I18N.tr(s) : s; } catch (e) { return s; } };
const toastR = m => { if (typeof toast === 'function') toast(m); };
const lowfx = () => !!window.LOWFX || document.documentElement.classList.contains('lowfx');
// лимит только ради скорости: живых предметов (разбитые и упавшие не считаются) до 150 — это ~3 полные сцены;
// разбитых храним не больше 40 (для «Вернуть всё»), самые старые забываются
const MAXN = 150;
const alive = () => B.filter(b => b.st !== 'broken' && b.st !== 'floor').length;
// предмет не на полке/столе/тумбе/подоконнике (разбился или упал на пол) — его больше нет в сцене: возвращается в панель
function reap() {
  if (!B.some(b => b.st === 'broken' || b.st === 'floor')) return;
  for (const b of B) if (b.st === 'broken' || b.st === 'floor') { catOff(b); hide(b); if (b.fly) flyEnd(b); }
  B = B.filter(b => b.st !== 'broken' && b.st !== 'floor');
  persist(); panelSoon();
}
const pruneDead = reap;
const GRAV = 2600;           // px/с²
const FRICT = 1500;          // трение скольжения по полке, px/с²
const BREAK_V = { glass: 760, ceramic: 900, screen: 1350 };
const PERSP = 1500;
const CAT_ZONE = 100;        // место кота справа на верхней полке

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
    if (!hz || hz[0] < ALB_FRONT) {
      if (Array.isArray(s.albums)) { for (const a of s.albums) if (a && isFinite(a[0]) && isFinite(a[1])) out.push([a[0], a[1]]); } // свободная расстановка альбомов (room.js 13:12)
      else if (s.used > 22) out.push([s.x - 20, s.x + s.used + 4]);
    }
    // место кота справа больше не держим (Денис 16:10): кот сам ищет свободное место на полке (room-cat.js shelfFree)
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
  for (const o of (window.RoomObstacles || [])) if (o && o.surf === s.id && isFinite(o.x0) && isFinite(o.x1)) { if (hz && isFinite(o.z0) && isFinite(o.z1) && (hz[1] <= o.z0 || hz[0] >= o.z1)) continue; out.push([o.x0, o.x1]); } // QA: по глубине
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
    st: o.st === 'broken' || o.st === 'floor' ? o.st : 'rest', crack: !!o.crack, hs: o.hs || o.s, hx: isFinite(o.hx) ? +o.hx : +o.x, on: !!o.on, cs: o.cs > 0 ? Math.min(6, o.cs | 0) : 0, zs: typeof o.z === 'number' && isFinite(o.z) ? o.z : null, el: null, bounces: 0, settleA: 0, wob: 0, past: false, poke: 0 };
}
function bodyOut(b) { return { u: b.u, t: b.t, v: b.v, s: b.st === 'rest' ? b.s : b.hs, x: Math.round(b.st === 'rest' ? b.x : b.hx), st: b.st === 'broken' || b.st === 'floor' ? b.st : 'ok', crack: b.crack ? 1 : 0, hs: b.hs, hx: Math.round(b.hx), z: b.zs != null ? Math.round(b.zs) : undefined, on: b.on ? 1 : undefined, cs: b.cs || undefined }; }
let saveT = 0;
function persist() {
  if (!C || !C.state) return;
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    C.state.items3 = B.filter(b => (b.st !== 'drag' || b.s) && b.st !== 'broken' && b.st !== 'floor').map(bodyOut);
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
  // разбитые и упавшие на пол в сцене не существуют: чистим и старые сохранения («призраки» занимали лимит)
  B = arr.map(mkBody).filter(b => b && b.st !== 'broken' && b.st !== 'floor').slice(0, MAXN);
  if (B.length !== arr.length) persist();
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
// места нет совсем: ставим всё равно — спереди на самую свободную поверхность, без толкания с соседями (b.ovl),
// пока его не возьмут в руки. Ничего не пропадает и ничего не отказываем.
function placeAny(b, prefer) {
  if (autoPlace(b, prefer)) { b.ovl = false; return true; }
  let best = null;
  for (const s of surfList()) {
    if (s.id === 'ptop' || b.def.h > clearance(s) + 6) continue;
    const [za, zc] = zRange(s), z = zc, w = cw(b);
    const occ = blocks(s, z, dpOf(b)).sort((p, q) => p[0] - q[0]);
    let x0 = s.x, gaps = [];
    for (const [l, r] of occ) { if (l - x0 >= w + 4) gaps.push([x0, l]); x0 = Math.max(x0, r); }
    if (s.x + s.w - x0 >= w + 4) gaps.push([x0, s.x + s.w]);
    if (!gaps.length) continue;
    const n = B.filter(o => o !== b && o.s === s.id && o.st === 'rest').length, room = gaps.reduce((a, [l, r]) => a + r - l, 0) / (n + 1);
    if (!best || room > best.room) best = { s, z, gaps, room };
  }
  if (!best) return false;
  const [l, r] = best.gaps[Math.floor(Math.random() * best.gaps.length)], w = cw(b), s = best.s;
  b.s = s.id; b.x = rnd(l + w / 2 + 2, r - w / 2 - 2); b.y = s.y - b.def.h / 2; b.z = b.zs = best.z; b.a = 0; b.vx = b.vy = b.w = 0; b.st = 'rest'; b.hs = s.id; b.hx = b.x; b.ovl = true;
  return true;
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
      const nowK = performance.now(); if (o.kBy === b && nowK - o.kAt < 350) continue; o.kBy = b; o.kAt = nowK; // QA: один толчок за касание
      const dir = Math.sign(o.x - b.x) || 1, f = clamp(Math.hypot(b.vx, b.vy) * .45 * (b.def.mass || 1) / (o.def.mass || 1) * (b.offTop ? .25 : 1), 0, 700);
      o.vx = clamp(o.vx + dir * f, -700, 700); o.thrown = true; b.vx = -dir * Math.abs(b.vx) * .3 - dir * 60; b.w *= -.6;
      snd('knock', o.def, Math.min(1, f / 600));
    }
  }
  b.ft = (b.ft || 0) + dt;
  if (b.ft > 6 && b.y < 1180) { b.ft = 0; if (!placeAny(b)) { b.st = 'floor'; hide(b); } persist(); return; } // страховка: не висеть в падении вечно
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
    if (++b.bounces > 5) { b.hs = 'cab'; b.hx = b.x; if (!placeAny(b)) { b.st = 'floor'; hide(b); } persist(); }
    return;
  }
  if (b.offTop) { b.offTop = false; b.vx *= .12; } // соскочил с проигрывателя — рядом и остаётся
  const zl = clampZ(s, b.z), dp = dpOf(b);
  let free = !blocks(s, zl, dp).some(([a, c]) => b.x > a && b.x < c);
  if (!free) { // упал на занятое место: пробуем встать перед ним или за ним (перед проигрывателем на тумбе, перед альбомами на полке)
    const [za, zc] = zRange(s), p = s.id === 'cab' ? playerBox() : null;
    const cand = p ? [p.z + p.d + dp / 2 + 6, p.z - dp / 2 - 6] : [];
    { const sc = []; for (let z = za; z <= zc; z += 6) sc.push(z); sc.sort((u, v) => Math.abs(u - zl) - Math.abs(v - zl)); cand.push(...sc, zc); } // QA: ближайшая свободная глубина
    for (const z of cand) if (z >= za && z <= zc && !blocks(s, z, dp).some(([a, c]) => b.x > a && b.x < c)) { b.z = z; free = true; break; }
  } else b.z = zl;
  if (br && br !== 'screen' && v > BREAK_V[br] * (s.id === 'cab' ? .8 : 1)) { shatter(b, s); return; }
  if (br === 'screen' && v > BREAK_V.screen && !b.crack) { b.crack = true; snd('crack', b.def, 1); setCrack(b); }
  if (!free) { // ударился о занятое место (альбомы, тумба с проигрывателем): отскок и дальше вниз
    b.y = s.y - halfH(b) - 1; b.vy = -Math.abs(v) * .3; b.w = -b.w * .6 + rnd(-2, 2);
    { const bl = blocks(s, zl, dp).find(([a, c]) => b.x > a && b.x < c); if (bl) { let dir = b.x - (bl[0] + bl[1]) / 2 > 0 ? 1 : -1, bd = 1e9; for (const [l, r] of freeSpans(s, b, zl)) { if (r - l < cw(b) + 4) continue; const d = b.x < l ? l - b.x : b.x > r ? b.x - r : 0; if (d < bd) { bd = d; dir = (l + r) / 2 > b.x ? 1 : -1; } } b.vx = dir * Math.max(160, Math.abs(b.vx)); } } // QA: к свободному месту
    if (++b.bounces > 3) { b.hs = s.id; b.hx = b.x; if (!placeAny(b)) { b.st = 'floor'; hide(b); } persist(); }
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
  if (b.x < s.x || b.x > s.x + s.w) { if (b.thrown) tip(b, b.x < s.x ? -1 : 1); else { b.vx = 0; if (placeAny(b)) { if (b.el) { b.trs = ''; place(b); } } else { b.st = 'floor'; hide(b); } persist(); } }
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
      if ((a.ovl || c.ovl) && a.st !== 'drag' && c.st !== 'drag') continue; // поставлен «внахлёст», когда места не было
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
      const fitL = l - cw(b) >= s.x - 2, fitR = r + cw(b) <= s.x + s.w + 2; // с той стороны, где есть место на полке
      if ((toL < toR && fitL) || !fitR) { b.x -= toL; if (b.vx > 0) { if (b.vx > 160) snd('clink', b.def, Math.min(1, b.vx / 900)); b.vx = -b.vx * .2; } }
      else { b.x += toR; if (b.vx < 0) { if (b.vx < -160) snd('clink', b.def, Math.min(1, -b.vx / 900)); b.vx = -b.vx * .2; } }
    }
  }
  // не помещаются рядом (тесно): последнего тихо переносим на свободное место
  for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
    const a = arr[i], c = arr[j];
    if (a.st !== 'rest' || c.st !== 'rest' || a.ovl || c.ovl || !zHit(a, c)) continue;
    if (Math.abs(a.x - c.x) < (cw(a) + cw(c)) / 2 - 8) { const m = c.vx ? a : c; m.vx = 0; m.hs = null; if (placeAny(m)) { if (m.el) { m.trs = ''; place(m); } } else { m.st = 'floor'; hide(m); } persist(); }
  }
  // кого выдавили за край — падает
  for (const b of arr) if (b.st === 'rest' && (b.x < s.x || b.x > s.x + s.w)) {
    if (!b.thrown) { b.vx = 0; if (placeAny(b)) { if (b.el) { b.trs = ''; place(b); } } else { b.st = 'floor'; hide(b); } persist(); continue; } // выдавило без броска (полка/окно поменялись) — тихо на свободное место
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
    if (placeAny(b)) { if (b.el) { b.trs = ''; place(b); } else show(b); } else { b.st = 'floor'; hide(b); }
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
  SH.push({ el, col, glass, x, y, z, w: w, h: h, vx: rnd(-sp, sp), vy: rnd(-520, -160), vz: rnd(-60, 160), a: rnd(0, 6), va: rnd(-14, 14), rx: rnd(0, 80), t: 0, rest: false, s: s.id });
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
    if (G3) continue;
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
    } else if (kind === 'buzz') { // муха: тихое жужжание с «приближением»
      const o = ax.createOscillator(), l = ax.createOscillator(), lg = ax.createGain(), g = ax.createGain(), f = ax.createBiquadFilter(), d = 3.6;
      o.type = 'sawtooth'; o.frequency.setValueAtTime(190, t); l.frequency.value = 9; lg.gain.value = 22; l.connect(lg); lg.connect(o.frequency);
      f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1.2;
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.035 * V, t + .6); g.gain.setValueAtTime(.05 * V, t + d - .8); g.gain.exponentialRampToValueAtTime(.0001, t + d);
      o.connect(f); f.connect(g); g.connect(axOut); o.start(t); l.start(t); o.stop(t + d + .05); l.stop(t + d + .05);
    } else if (kind === 'solved') { // кубик собран: короткое арпеджио
      [523, 659, 784, 1047].forEach((fq, i) => { const o = ax.createOscillator(), g = ax.createGain(), t0 = t + i * .08; o.type = 'triangle'; o.frequency.value = fq; g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(.12 * V, t0 + .02); g.gain.exponentialRampToValueAtTime(.0001, t0 + .35); o.connect(g); g.connect(axOut); o.start(t0); o.stop(t0 + .4); });
    } else if (kind === 'gurgle') { // бонг булькает
      for (let i = 0; i < 9; i++) nz(t + i * .09 + Math.random() * .04, .05, 'bandpass', 300 + Math.random() * 500, 4, .22 * V, .005, .05);
    } else if (kind === 'shout') { // боевой клич: короткий рык-усилитель
      nz(t, .35, 'bandpass', 220, 2, .18 * V, .02, .3);
    } else if (kind === 'frost') { // иней: звон и шелест
      [1568, 2093, 2637].forEach((fq, i) => { const o = ax.createOscillator(), g = ax.createGain(), t0 = t + i * .06; o.type = 'sine'; o.frequency.value = fq; g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(.06 * V, t0 + .01); g.gain.exponentialRampToValueAtTime(.0001, t0 + .6); o.connect(g); g.connect(axOut); o.start(t0); o.stop(t0 + .65); });
      nz(t, .6, 'highpass', 5000, 1, .05 * V, .05, .5);
    } else if (kind === 'clash') { // фигурки дерутся: звонкий удар + шорох
      nz(t, .06, 'bandpass', 3200, 6, .28 * V, .001, .05); tone(t, 1900 + Math.random() * 600, 1500, .12, .07 * V); nz(t + .02, .12, 'lowpass', 600, 1, .12 * V, .005, .1);
    } else if (kind === 'snap') { // ловушка захлопнулась
      nz(t, .05, 'lowpass', 900, 1, .35 * V, .002, .04); nz(t + .01, .03, 'bandpass', 2400, 2, .12 * V, .001, .02);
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
const svgOf = (def, v, k, cls) => `<svg class="${cls || ''}" width="${def.w}" height="${def.h}" viewBox="0 0 ${def.w} ${def.h}" overflow="visible">${k || def.flat || lowfx() ? def.svg(k ? 1 : v, k) : detail(def.svg(v, k), def.w, def.h, def.det)}</svg>`;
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
// кубик-головоломка: cs — шаг сборки 0…CUBE_N (CUBE_N — собран). Каждая наклейка «встаёт на место» на своём шаге
const CUBE_N = 6;
function cubeCol(def, f, i, cs) {
  const cols = def.cols, h = ((f * 9 + i) * 37 % 23) / 23;
  return i === 4 || h < (cs || 0) / CUBE_N ? cols[f] : cols[(f * 3 + i * 7 + (i > 4 ? f : 0) + 1) % 6];
}
function cubeHtml(def, cs) {
  const S = def.w, face = (f) => `<div class="cb-g">${Array.from({ length: 9 }, (_, i) => `<i style="background:${cubeCol(def, f, i, cs)}"></i>`).join('')}</div>`;
  return `<div class="ri-cube" style="width:${S}px;height:${S}px;transform:translate3d(0,0,${-S / 2}px)">${box(S, S, S, { all: 'background:#141418', html: { front: face(0), top: face(1), left: face(2), right: face(3), back: face(4), bottom: face(5) } })}</div>`;
}
const htmlCache = {};
function bodyHtml(b) {
  const def = b.def, v = b.v % (def.nv || 1), key = def.t + ':' + v + (lowfx() ? ':l' : '') + (def.kind === 'cube' ? ':c' + (b.cs || 0) : '');
  if (htmlCache[key]) return htmlCache[key];
  const W = def.w, H = def.h, low = lowfx();
  let base = '', sw = '';
  const shadow = `<i class="ri-shd" style="width:${W * 1.1}px;left:${-W * .05}px;top:${H}px"></i>`;
  if (def.kind === 'fig' || def.kind === 'obj' || def.kind === 'dev') {
    if (def.base) { const p = def.base(v); base = `<div class="ri-base" style="transform:translate3d(${W / 2 - p.r}px,${H}px,${-p.r}px) rotateX(90deg)">${puck(p.r, p.h, p.top, p.side, low ? 8 : 14)}</div>`; }
    // толщина по контуру рисунка (у устройств — корпус), без прямоугольных граней
    const dev = def.kind === 'dev', n = low ? (dev ? 1 : 0) : dev ? Math.min(5, Math.round((def.d || 16) / 3.5)) : Math.min(3, def.layers ?? 3), step = dev ? 3.2 : 2.8, sid = n ? ensureSym(def, v) : '';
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
    sw = cubeHtml(def, b.cs);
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
  b.varsOn = false; b.eqEls = null; b.glo = undefined; b.gv = -1;
  const def = b.def, el = document.createElement('div');
  el.className = `ri-it k-${def.kind} t-${def.t}${def.anim ? ' a-' + def.anim : ''}${b.on ? ' on' : ''}${b.eat ? ' eat' : ''}`;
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
  const fo = (b.fo || 0) + (b.sx || 0), fr = b.fr || 0; lift += b.sy || 0;
  b.rY = b.y + lift; b.rA = b.a + wob + fr; b.rX = b.x + fo; // для WebGL-слоя
  if (G3) { b.trs = ''; return; }
  const tr = `translate3d(${(b.x + fo).toFixed(1)}px,${(b.y + lift).toFixed(1)}px,${b.z.toFixed(1)}px) rotateZ(${(b.a + wob + fr).toFixed(3)}rad)`;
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
/* ---------- спектр трека: свой анализатор на выходе плеера (window.mmOut) ----------
   16 логарифмических полос 45 Гц–14 кГц с автоусилением по каждой полосе, bass/mid/high и «удар» g (резкий бас).
   Экраны консолей рисуют эти полосы, мечи и светящиеся глаза/огни пульсируют от g. Без анализатора (телефон) — по FR. */
const SP = { an: null, src: null, buf: null, n: 16, bands: new Float32Array(16), mx: new Float32Array(16).fill(.3), bass: 0, mid: 0, high: 0, g: 0, avg: .2, on: 0, any: 0, t: 0 };
window.RoomSpec = SP;
function specHook() {
  const out = window.mmOut;
  if (!out || !out.context || out === SP.src) return;
  try { const an = out.context.createAnalyser(); an.fftSize = 1024; an.smoothingTimeConstant = .5; out.connect(an); SP.an = an; SP.src = out; SP.buf = new Uint8Array(an.frequencyBinCount); } catch (e) { SP.an = null; }
}
window.addEventListener('mm-audio', () => { SP.src = null; specHook(); });
function specStep(dt) {
  const pl = !!FR.playing, B_ = SP.bands, n = SP.n; let rb = 0;
  SP.t += dt; SP.on += ((pl ? 1 : 0) - SP.on) * Math.min(1, dt * 4);
  if (!pl) { const k = Math.exp(-dt * 6); for (let i = 0; i < n; i++) B_[i] *= k; SP.g *= k; SP.bass *= k; SP.mid *= k; SP.high *= k; }
  else {
    specHook();
    if (SP.an) {
      const an = SP.an, buf = SP.buf; an.getByteFrequencyData(buf);
      const hz = an.context.sampleRate / an.fftSize, dec = Math.exp(-dt * .3), rel = Math.exp(-dt * 9);
      for (let i = 0; i < n; i++) {
        const f0 = 45 * Math.pow(14000 / 45, i / n), f1 = 45 * Math.pow(14000 / 45, (i + 1) / n);
        const a = Math.max(1, Math.floor(f0 / hz)), b = Math.max(a, Math.min(buf.length - 1, Math.ceil(f1 / hz)));
        let s = 0; for (let j = a; j <= b; j++) s += buf[j]; const v = s / (b - a + 1) / 255;
        SP.mx[i] = Math.max(v, .22, SP.mx[i] * dec);
        const o = clamp(Math.pow(v / SP.mx[i], 1.6), 0, 1);
        B_[i] = o > B_[i] ? o : B_[i] * rel + o * (1 - rel);
        if (i < 4) rb += v / 4;
      }
    } else { // ровный пульс из общих данных уголка
      rb = FR.bass || 0;
      for (let i = 0; i < n; i++) { const w = .5 + .5 * Math.sin(SP.t * (2.1 + i * .37) + i * 1.7); B_[i] = clamp((i < 4 ? FR.bass || 0 : (FR.level || 0) * 1.5) * (.55 + .45 * w), 0, 1); }
    }
    const avg = (a, b) => { let s = 0; for (let i = a; i <= b; i++) s += B_[i]; return s / (b - a + 1); };
    SP.bass = avg(0, 3); SP.mid = avg(5, 9); SP.high = avg(11, 15);
    // удар: сырой бас против своего недавнего среднего (не автоусиленный, иначе всегда «1»)
    const hit = clamp((rb / (SP.avg + .03) - 1.08) * 1.6 + (FR.beat ? .45 : 0), 0, 1);
    SP.avg = SP.avg * Math.exp(-dt * 2.5) + rb * (1 - Math.exp(-dt * 2.5));
    SP.g = hit > SP.g ? hit : SP.g * Math.exp(-dt * 7);
  }
  SP.any = Math.max(SP.on, SP.g);
}
// уровень столбика j из N (0..1) по спектру
function eqAt(j, N) { const x = j * (SP.n - 1) / Math.max(1, N - 1), i = Math.floor(x), f = x - i; return SP.bands[i] * (1 - f) + (SP.bands[Math.min(SP.n - 1, i + 1)] || 0) * f; }
let eqAcc = 0, gAcc = 0;
function musicDom(dt) { // экраны и свечение в DOM-режиме
  eqAcc += dt; gAcc += dt;
  const doEq = eqAcc >= .033, doG = gAcc >= .05; if (!doEq && !doG) return;
  if (doEq) eqAcc = 0; if (doG) gAcc = 0;
  const live = SP.any > .01;
  for (const b of B) {
    if (!b.el || b.st !== 'rest') continue;
    if (doEq && b.def.anim === 'screen') {
      if (!b.eqEls) b.eqEls = [...b.el.querySelectorAll('.eqb')];
      const N = b.eqEls.length;
      b.eqEls.forEach((e, j) => { const v = live ? Math.round((.1 + .9 * eqAt(j, N)) * 50) / 50 : .12; if (e._v !== v) { e._v = v; e.style.transform = `scaleY(${v})`; } });
    }
    if (doG) {
      if (b.glo === undefined) b.glo = b.el.querySelector('.ri-glow, .ri-halo, .ri-fire') ? 1 : 0;
      if (b.glo) { const v = live ? Math.round(SP.g * SP.on * 20) / 20 : 0; if (b.gv !== v) { b.gv = v; b.el.style.setProperty('--g', v); } }
    }
  }
}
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
  specStep(dt);
  const amp = playing ? clamp(.35 + lvS * 1.6, 0, 1) : 0;
  swPh += dt * 1000 / period;
  const swing = Math.sin(swPh * Math.PI) * amp;
  if (G3) return; // WebGL рисует сам (r3d.js), DOM спрятан — стили не трогаем
  if (!lowfx()) musicDom(dt);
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
  wheelOn(B.find(x => x.u === it.dataset.u), e);
}
function wheelOn(b, e) {
  if (!b || !b.s || !(b.st === 'rest' || b.st === 'drag')) return;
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
  grab(b, e);
}
function grab(b, e) {
  e.preventDefault(); e.stopPropagation(); actx();
  if (drag) endDrag(); // прошлое перетаскивание не закрылось — закрываем, иначе новое не начнётся
  startDrag(b, e, false);
}
// аварийно завершить перетаскивание (потеря фокуса окна, уход из уголка, старый drag)
function endDrag() {
  if (!drag) return;
  window.removeEventListener('pointermove', onMove, true); window.removeEventListener('pointerup', onUp, true); window.removeEventListener('pointercancel', onUp, true);
  document.body.classList.remove('ri-dragging');
  const b = drag.b; drag = null;
  if (b.el) b.el.classList.remove('held', 'to-box');
  if (b.s && surf(b.s)) { b.st = 'rest'; b.vx = 0; } else if (!placeAny(b)) { b.st = 'floor'; hide(b); }
  if (b.el) { b.trs = ''; place(b); }
  persist();
}
window.addEventListener('blur', () => { if (drag) endDrag(); });
function startDrag(b, e, fromPan) {
  const [px, py] = ptr(e, b.z || 90);
  drag = { b, ox: fromPan ? 0 : px - b.x, oy: fromPan ? b.def.h * .2 : py - b.y, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: fromPan, vx: 0, vy: 0, lx: px, ly: py, lt: performance.now(), snapped: !fromPan && b.st === 'rest', fromPan, pid: e.pointerId };
  if (b.st === 'rest') catOff(b);
  b.st = 'drag'; b.vx = b.vy = 0; b.w = 0; b.ft = 0; b.drop = 0; b.ovl = false;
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
  if (e.pointerType === 'mouse' && e.buttons === 0) { onUp(e); return; } // отпускание мыши потерялось (за окном, другой слой) — не держим предмет
  const b = drag.b;
  if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
  drag.moved = true;
  const [px, py] = ptr(e, b.z || 90), now = performance.now(), dt = Math.max(1, now - drag.lt) / 1000;
  drag.vx = drag.vx * .6 + ((px - drag.lx) / dt) * .4; drag.vy = drag.vy * .6 + ((py - drag.ly) / dt) * .4;
  drag.lx = px; drag.ly = py; drag.lt = now;
  let tx = px - drag.ox, ty = py - drag.oy;
  // ищем поверхность под низом предмета — каждую на её глубине (QA: иначе предмет с передней части тумбы «проваливался» сквозь полки)
  let S = null, best = 1e9, below = null, bb = 1e9;
  for (const s of surfList()) {
    const zs = b.s === s.id ? b.z : clampZ(s, b.zs != null && b.hs === s.id ? b.zs : zOf(s)), [qx, qy] = ptr(e, zs);
    const sx = qx - drag.ox, sy = qy - drag.oy;
    if (sx < s.x - 6 || sx > s.x + s.w + 6) continue;
    const d = sy + b.def.h / 2 - s.y;
    if (b.def.h > clearance(s) + 6) continue;
    if (d >= -34 && d <= 46) { if (Math.abs(d) < best) { best = Math.abs(d); S = s; tx = sx; } }
    else if (d < -34 && -d < bb) { bb = -d; below = { zs, sx, sy }; }
  }
  if (!S && below) { b.z = below.zs; tx = below.sx; ty = below.sy; }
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
  nextVariant(B.find(x => x.u === it.dataset.u));
}
function remk(b) { const was = b.el; b.el = null; mkEl(b); if (was) was.replaceWith(b.el); b.trs = ''; place(b); }
function nextVariant(b) {
  if (!b || !b.def.nv) return;
  b.v = (b.v + 1) % b.def.nv; b.def = defOf(b.t, b.v); const was = b.el; b.el = null; mkEl(b); if (was) was.replaceWith(b.el); b.trs = ''; place(b);
  if (b.def.vn) toastR(trR(b.def.vn[b.v % b.def.nv]));
  snd('twist', b.def, .5); persist();
}
function poke(b) {
  const p = b.def.poke, el = b.el;
  if (p === 'squeak') { snd('squeak', b.def); if (el) { el.classList.remove('pk-sq'); void el.offsetWidth; el.classList.add('pk-sq'); } return; }
  if (p === 'shake') { snowStir(b, 1); snd('shake', b.def); if (el) { el.classList.remove('pk-sh'); void el.offsetWidth; el.classList.add('pk-sh'); setTimeout(() => el.classList.remove('pk-sh'), 4000); } return; }
  if (p === 'saber') { b.on = !b.on; if (el) el.classList.toggle('on', b.on); snd(b.on ? 'ignite' : 'retract', b.def, FR.playing ? .35 : 1); persist(); return; }
  if (p === 'fly') { summonFly(b); return; } // клик по мухоловке — прилетает муха
  if (p === 'flip') { snd('flip', b.def); if (el) el.classList.toggle('pk-fl'); return; }
  if (p === 'twist') { // каждый клик — ход к сборке; собранный кубик следующим кликом снова перемешивается
    const was = b.cs || 0; b.cs = was >= CUBE_N ? 0 : was + 1;
    snd('twist', b.def); if (b.cs === CUBE_N) setTimeout(() => snd('solved', b.def), 260);
    remk(b); if (b.el) b.el.classList.add(b.cs ? 'pk-tw' : 'pk-mix'); persist(); return;
  }
  if (p === 'color') { nextVariant(b); return; } // динозавр: цвет по левому клику
  if (p === 'say') { say(b); return; }
  if (p === 'bong') { bongHit(b); return; }
  // по умолчанию: подпрыгнуть
  if (b.st === 'rest') { b.st = 'fall'; b.vy = -380; b.w = rnd(-1.2, 1.2); b.bounces = 2; b.past = false; snd('tap', b.def, .4); }
}

/* ---------- эффекты поверх сцены: облачко с фразой, летящая шишка, растаман в окне, дым ----------
   Отдельный слой .ri-fx в мире уголка (не прячется в WebGL-режиме) и .ri-haze на весь вид. */
let fxEl = null;
function fxLayer() {
  if (fxEl && fxEl.isConnected) return fxEl;
  if (!C || !C.world) return null;
  fxEl = document.createElement('div'); fxEl.className = 'ri-fxl'; C.world.appendChild(fxEl); return fxEl;
}
const SAY = {
  marine: ['Сталь, вера и громкость!', 'Ересь не пройдёт на эту полку!', 'Кровь для баса! Черепа для трона звука!', 'Без страха. Без жалости. Без пропусков треков!', 'Сожги сомнения, сделай погромче!', 'В тёмном будущем есть только война… и плейлисты!'],
  iceking: ['Корона холодна, как долг перед отцом…', 'Отец, твой трон теперь мой.', 'Всё живое однажды замёрзнет.', 'Мой клинок голоден, а музыка — лёд.', 'Север помнит каждую клятву.', 'Склонись перед троном изо льда.']
};
function say(b) {
  const list = SAY[b.def.say]; if (!list) return;
  b.sayI = ((b.sayI == null ? Math.random() * list.length | 0 : b.sayI) + 1) % list.length;
  const text = trR(list[b.sayI]);
  b.say = true; clearTimeout(b.sayTm); b.sayTm = setTimeout(() => { b.say = false; if (b.el) b.el.classList.remove('say'); }, 3600);
  if (b.el) { b.el.classList.remove('say'); void b.el.offsetWidth; b.el.classList.add('say'); }
  const fx = fxLayer();
  if (fx) {
    if (b.bub && b.bub.isConnected) b.bub.remove();
    const el = document.createElement('div'); el.className = 'ri-bubble' + (b.def.frost ? ' ice' : '');
    el.style.transform = `translate3d(${b.x.toFixed(0)}px,${(b.y - b.def.h / 2 - 8).toFixed(0)}px,${Math.max(b.z + 20, 175).toFixed(0)}px)`; // перед полкой сверху
    el.innerHTML = `<span>${E(text)}</span>`; fx.appendChild(el); b.bub = el;
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 500); }, 3200);
  }
  if (FR.playing) return; // во время музыки молча
  snd(b.def.frost ? 'frost' : 'shout', b.def, .7);
  // голосом не говорим (Денис 12:58: «убери робо озвучку») — только облачко и звук
}
// бонг: от куста конопли к чаше летит шишка, бонг булькает, по комнате дым, экран зеленеет, в окне машет растаман
let bongBusy = 0;
function bongHit(b) {
  const hemp = B.filter(o => o.t === 'hemp' && o.st === 'rest').sort((p, q) => Math.abs(p.x - b.x) - Math.abs(q.x - b.x))[0];
  if (!hemp) { toastR(trR('Бонг пустой: поставь в уголок коноплю')); snd('tap', b.def, .4); return; }
  if (performance.now() < bongBusy) return;
  bongBusy = performance.now() + BONG_MS;
  const fx = fxLayer(); if (!fx) return;
  const [bx, by] = b.def.bowlV ? b.def.bowlV[(b.v || 0) % b.def.bowlV.length] : b.def.bowl, x1 = b.x - b.def.w / 2 + bx, y1 = b.y - b.def.h / 2 + by, z1 = b.z + 4;
  const x0 = hemp.x, y0 = hemp.y - hemp.def.h * .2, z0 = hemp.z + 6;
  const bud = document.createElement('i'); bud.className = 'ri-bud'; bud.innerHTML = '<svg width="22" height="22" viewBox="-11 -11 22 22"><path d="M0 -9 Q7 -3 4 6 Q0 10 -4 6 Q-7 -3 0 -9 Z" fill="#6fae3c" stroke="#2f5d1e" stroke-width="1.5"/><path d="M-3 -2 l6 3 M-3 3 l6 -2" stroke="#c48f3a" stroke-width="1.4"/></svg>';
  fx.appendChild(bud);
  const t0 = performance.now(), dur = 850, peak = Math.min(y0, y1) - 110;
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / dur), x = x0 + (x1 - x0) * k, y = (1 - k) * (1 - k) * y0 + 2 * k * (1 - k) * peak + k * k * y1, z = z0 + (z1 - z0) * k;
    bud.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${z.toFixed(1)}px) rotate(${(k * 540).toFixed(0)}deg)`;
    if (k < 1) requestAnimationFrame(step); else { bud.remove(); bongGo(b); }
  };
  requestAnimationFrame(step);
  snd('pick', hemp.def, .4);
}
const BONG_MS = 30000; // весь эффект ~30 с (Денис)
const LEAF = '<svg viewBox="-60 -110 120 120" width="100%" height="100%" overflow="visible">' + [-70, -42, -18, 0, 18, 42, 70].map((a, i) => { const L = [44, 70, 92, 104, 92, 70, 44][i]; return `<path transform="rotate(${a})" d="M0 0 Q${L * .12} ${-L * .45} 0 ${-L} Q${-L * .12} ${-L * .45} 0 0 Z" fill="#3f9a3a" stroke="#1f5a1c" stroke-width="2"/><path transform="rotate(${a})" d="M0 -4 V${-L + 6}" stroke="#8fd27a" stroke-width="1.4"/>`; }).join('') + '<path d="M0 0 V14" stroke="#2f6e28" stroke-width="4"/></svg>';
function bongGo(b) {
  // dur в мс (стол: часы «4:20»); on:true в начале, on:false в конце — кот краснеет глазами
  const bev = on => { try { window.dispatchEvent(new CustomEvent('room-bong', { detail: { on, dur: on ? BONG_MS : 0 } })); } catch (e) {} };
  bev(true); setTimeout(() => bev(false), BONG_MS);
  waterBoil(b, 3);
  if (!FR.playing) snd('gurgle', b.def, .8);
  if (b.el) { b.el.classList.remove('hit'); void b.el.offsetWidth; b.el.classList.add('hit'); setTimeout(() => b.el && b.el.classList.remove('hit'), 3500); }
  const fx = fxLayer(), root = C && C.root, view = root && root.querySelector('.rm-view'), low = lowfx();
  // дым из бонга: сначала клуб, потом струйки всё время эффекта
  const puff = (n, gap) => { if (!fx || !b.el) return; for (let i = 0; i < n; i++) {
    const s = document.createElement('i'); s.className = 'ri-smoke';
    s.style.cssText = `--dx:${(Math.random() * 180 - 90).toFixed(0)}px;--dy:${(-160 - Math.random() * 140).toFixed(0)}px;animation-delay:${(i * gap).toFixed(2)}s;transform:translate3d(${b.x.toFixed(0)}px,${(b.y - b.def.h / 2).toFixed(0)}px,${(b.z + 10).toFixed(0)}px)`;
    fx.appendChild(s); setTimeout(() => s.remove(), 6000 + i * gap * 1000);
  } };
  puff(low ? 3 : 7, .35);
  let k = 0; const tm = setInterval(() => { if (++k * 3000 > BONG_MS - 6000) { clearInterval(tm); return; } puff(low ? 1 : 2, .6); }, 3000);
  // туман, зелёный оттенок и рамка из листьев по краям экрана
  if (view) {
    const hz = document.createElement('div'); hz.className = 'ri-haze' + (low ? ' low' : '');
    let h = low ? '' : '<i></i><i></i><i></i><i></i>';
    const spots = low ? [[0, 0, 135], [100, 0, -135], [0, 100, 45], [100, 100, -45]]
      : [[0, 0, 135], [18, 0, 170], [42, 0, 185], [64, 0, 175], [84, 0, 195], [100, 0, -135], [100, 30, -100], [100, 62, -80], [100, 100, -45], [78, 100, -10], [52, 100, 5], [26, 100, 12], [0, 100, 45], [0, 66, 80], [0, 32, 100]];
    spots.forEach(([x, y, a], i) => { h += `<b class="ri-leaf" style="left:${x}%;top:${y}%;--a:${a}deg;--s:${(.8 + (i * 37 % 10) / 20).toFixed(2)};animation-delay:${(i * .12).toFixed(2)}s,${(1.4 + i * .12).toFixed(2)}s">${LEAF}</b>`; });
    hz.innerHTML = h;
    view.appendChild(hz); setTimeout(() => hz.classList.add('out'), BONG_MS - 2500); setTimeout(() => hz.remove(), BONG_MS);
  }
  // растаман выглядывает в окне только при самом первом бонге (Денис), дальше никогда
  const W = C && C.WIN, st = C && C.state || {}, win = C && C.root && C.root.querySelector('.rm-win');
  let seen = false; try { seen = localStorage.getItem('riRasta') === '1'; } catch (e) {}
  if (win && W && !seen && !st.riRasta && st.window !== false) {
    try { localStorage.setItem('riRasta', '1'); } catch (e) {}
    try { st.riRasta = 1; (C.save || (window.Room && Room.save) || (() => {}))(); } catch (e) {}
    const r = document.createElement('div'); r.className = 'ri-rasta';
    const H = W.h * .6, Ws = H * 2 / 3; // внутри окна, за нижней рамой: видны шапка, глаза и пальцы на раме
    r.style.cssText = `left:${W.w * .5}px;top:${W.h - 4 - H}px;width:${Ws}px;height:${H}px`;
    r.innerHTML = RASTA; win.insertBefore(r, win.querySelector('.win-glass') || null); setTimeout(() => r.remove(), BONG_MS);
  }
}
// растаман осторожно выглядывает из-за нижнего края окна: реалистичная светотень, вязаный берет, дреды, косяк в зубах
const RASTA = (() => {
  const dread = (x, y, l, b, w) => `<path d="M${x} ${y} q${b} ${l * .5} ${b * .4} ${l}" stroke="#2a1c12" stroke-width="${w}" fill="none" stroke-linecap="round"/><path d="M${x} ${y} q${b} ${l * .5} ${b * .4} ${l}" stroke="#4a3322" stroke-width="${w * .55}" fill="none" stroke-linecap="round" stroke-dasharray="2.5 2.2" opacity=".8"/>`;
  let dr = ''; [[62, 92, 70, -8, 9], [70, 100, 84, -4, 8], [56, 110, 64, -12, 8], [150, 96, 78, 10, 9], [158, 106, 70, 14, 8], [144, 112, 86, 6, 8], [76, 104, 96, 2, 7], [64, 122, 58, -6, 7]].forEach(a => dr += dread(...a));
  let st = ''; for (let i = 0; i < 70; i++) { const a = i * 2.4, r = 14 + (i * 7 % 13); st += `<path d="M${(108 + Math.cos(a) * r * 1.4).toFixed(1)} ${(176 + Math.abs(Math.sin(a)) * r * .9).toFixed(1)} l${(Math.cos(a) * .8).toFixed(1)} 2" stroke="#1b120b" stroke-width="1" opacity=".55"/>`; }
  let rib = ''; for (let i = 0; i < 26; i++) rib += `<path d="M${56 + i * 4.3} 96 l-1 10" stroke="#000" stroke-opacity=".22" stroke-width="1.2"/>`;
  return `<div class="rr"><svg viewBox="0 0 200 300" width="100%" height="100%" preserveAspectRatio="xMinYMax meet"><defs>
  <radialGradient id="rsk" cx=".42" cy=".38" r=".7"><stop offset="0" stop-color="#8a5a3a"/><stop offset=".55" stop-color="#6a4129"/><stop offset="1" stop-color="#3b2214"/></radialGradient>
  <linearGradient id="rhat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f6e35"/><stop offset=".33" stop-color="#2f6e35"/><stop offset=".33" stop-color="#d4a62a"/><stop offset=".64" stop-color="#d4a62a"/><stop offset=".64" stop-color="#a8282a"/><stop offset="1" stop-color="#7d1c1e"/></linearGradient>
  <radialGradient id="rsh" cx=".3" cy=".3" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient>
  <linearGradient id="rhd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a5a3c"/><stop offset="1" stop-color="#28321f"/></linearGradient></defs>
  <path d="M30 300 Q38 236 104 226 Q170 230 186 300 Z" fill="url(#rhd)"/><path d="M78 232 Q104 262 132 232" stroke="#1a2014" stroke-width="3" fill="none" opacity=".7"/>
  <path d="M60 300 Q66 262 84 246 M150 300 Q146 266 132 250" stroke="#1a2014" stroke-width="2.5" fill="none" opacity=".5"/>
  <path d="M80 176 Q78 214 84 236 Q108 250 132 236 Q138 214 136 176 Z" fill="url(#rsk)"/><path d="M84 214 Q108 232 132 214" stroke="#2b170d" stroke-width="5" fill="none" opacity=".35"/>
  ${dr}
  <path d="M66 118 Q62 70 108 64 Q156 66 154 120 Q156 170 132 196 Q118 210 106 210 Q90 210 78 196 Q62 172 66 118 Z" fill="url(#rsk)"/>
  <path d="M66 130 Q64 150 72 168" stroke="#2b170d" stroke-width="4" fill="none" opacity=".5"/>
  <path d="M148 128 Q152 150 142 176" stroke="#2b170d" stroke-width="5" fill="none" opacity=".45"/>
  <ellipse cx="62" cy="138" rx="7" ry="12" fill="#5c3722"/><ellipse cx="62" cy="138" rx="3.5" ry="7" fill="#3a2214"/>
  <path d="M80 122 Q92 114 102 120" stroke="#1b110b" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M118 120 Q130 113 142 120" stroke="#1b110b" stroke-width="4" fill="none" stroke-linecap="round"/>
  <path d="M82 134 Q92 128 102 134 Q92 138 82 134 Z" fill="#eee3d2"/><path d="M118 134 Q128 128 140 134 Q128 138 118 134 Z" fill="#eee3d2"/>
  <circle cx="93" cy="134" r="3.6" fill="#3a2213"/><circle cx="130" cy="134" r="3.6" fill="#3a2213"/><circle cx="93" cy="134" r="1.6" fill="#0d0805"/><circle cx="130" cy="134" r="1.6" fill="#0d0805"/>
  <circle cx="94.2" cy="132.8" r=".9" fill="#fff"/><circle cx="131.2" cy="132.8" r=".9" fill="#fff"/>
  <path d="M81 132 Q92 126 103 132" stroke="#3b2214" stroke-width="3.2" fill="none"/><path d="M117 132 Q128 126 141 132" stroke="#3b2214" stroke-width="3.2" fill="none"/>
  <path d="M84 139 Q93 142 101 139 M120 139 Q129 142 138 139" stroke="#c97e6e" stroke-opacity=".5" stroke-width="1.6" fill="none"/>
  <path d="M110 136 Q108 154 102 162 Q108 168 116 166 Q122 168 126 162 Q118 154 116 136" fill="#5a3520" opacity=".55"/>
  <path d="M102 162 Q109 158 114 163 Q120 158 126 162" stroke="#2b170d" stroke-width="2" fill="none"/><path d="M106 150 Q104 158 106 161" stroke="#9a6a48" stroke-width="2" fill="none" opacity=".7"/>
  <path d="M90 176 Q110 170 134 176 Q122 190 110 190 Q98 190 90 176 Z" fill="#5b2a24"/><path d="M92 177 Q110 184 132 177" stroke="#2b120e" stroke-width="2" fill="none"/>
  <path d="M96 178 Q111 186 128 178 Q112 182 96 178 Z" fill="#f0e6d6"/>
  <path d="M86 172 Q110 166 136 172 Q130 166 110 164 Q92 166 86 172 Z" fill="#1b120b" opacity=".75"/>
  ${st}
  <g transform="rotate(-12 132 182)"><rect x="128" y="178" width="34" height="5" rx="2.5" fill="#efe9dc"/><rect x="158" y="178" width="5" height="5" rx="2" fill="#e8742a"/><circle cx="163" cy="180.5" r="2" fill="#ffb347"/></g>
  <g class="rr-smoke"><circle cx="168" cy="166" r="6" fill="#e9eee6" opacity=".45"/><circle cx="174" cy="150" r="9" fill="#e9eee6" opacity=".3"/><circle cx="170" cy="130" r="12" fill="#e9eee6" opacity=".18"/></g>
  <path d="M58 104 Q52 60 104 40 Q160 34 168 92 Q170 106 156 108 Q108 92 62 110 Z" fill="url(#rhat)"/>
  <path d="M58 104 Q52 60 104 40 Q160 34 168 92 Q170 106 156 108 Q108 92 62 110 Z" fill="url(#rsh)"/>
  ${rib}<path d="M56 102 Q108 88 164 100 L164 110 Q108 96 58 112 Z" fill="#1d1a14" opacity=".55"/>
  <path d="M74 60 Q96 48 120 50" stroke="#fff" stroke-opacity=".18" stroke-width="5" fill="none" stroke-linecap="round"/>
  <g class="rr-arm"><path d="M40 160 L40 150 Q43 144 46 150 L46 160 Z" fill="url(#rsk)" stroke="#2b170d" stroke-width="1"/><path d="M41.5 149 Q43 147 44.5 149" stroke="#d9b08f" stroke-width="1.2" fill="none" opacity=".7"/><path d="M47 160 L47 150 Q50 144 53 150 L53 160 Z" fill="url(#rsk)" stroke="#2b170d" stroke-width="1"/><path d="M48.5 149 Q50 147 51.5 149" stroke="#d9b08f" stroke-width="1.2" fill="none" opacity=".7"/><path d="M54 160 L54 150 Q57 144 60 150 L60 160 Z" fill="url(#rsk)" stroke="#2b170d" stroke-width="1"/><path d="M55.5 149 Q57 147 58.5 149" stroke="#d9b08f" stroke-width="1.2" fill="none" opacity=".7"/><path d="M61 160 L61 150 Q64 144 67 150 L67 160 Z" fill="url(#rsk)" stroke="#2b170d" stroke-width="1"/><path d="M62.5 149 Q64 147 65.5 149" stroke="#d9b08f" stroke-width="1.2" fill="none" opacity=".7"/><path d="M134 160 L134 150 Q137 144 140 150 L140 160 Z" fill="url(#rsk)" stroke="#2b170d" stroke-width="1"/><path d="M135.5 149 Q137 147 138.5 149" stroke="#d9b08f" stroke-width="1.2" fill="none" opacity=".7"/><path d="M141 160 L141 150 Q144 144 147 150 L147 160 Z" fill="url(#rsk)" stroke="#2b170d" stroke-width="1"/><path d="M142.5 149 Q144 147 145.5 149" stroke="#d9b08f" stroke-width="1.2" fill="none" opacity=".7"/><path d="M148 160 L148 150 Q151 144 154 150 L154 160 Z" fill="url(#rsk)" stroke="#2b170d" stroke-width="1"/><path d="M149.5 149 Q151 147 152.5 149" stroke="#d9b08f" stroke-width="1.2" fill="none" opacity=".7"/><path d="M155 160 L155 150 Q158 144 161 150 L161 160 Z" fill="url(#rsk)" stroke="#2b170d" stroke-width="1"/><path d="M156.5 149 Q158 147 159.5 149" stroke="#d9b08f" stroke-width="1.2" fill="none" opacity=".7"/></g>
</svg></div>`;
})();


/* ---------- понарошку драки: две боевые фигурки рядом на одной поверхности ----------
   Раз в 1–2 мин (или вскоре после того, как их поставили рядом) короткая схватка ~3.6 с:
   сближаются, по очереди выпады с искрами, в конце один отлетает и покачивается. Смещение только визуальное (b.fo/b.fr). */
const FIGHTERS = new Set(['knight', 'dkgreat', 'dkshield', 'dkwand', 'marine', 'opsaim', 'opsready', 'opsknee', 'hero', 'dino', 'brick', 'robot']);
let FG = null, fightT = rnd(50, 110), nearAcc = 0; const NEAR = new Set();
function fightPairs() {
  const f = B.filter(b => FIGHTERS.has(b.t) && b.st === 'rest' && b.s && b.el), out = [];
  for (let i = 0; i < f.length; i++) for (let j = i + 1; j < f.length; j++) {
    const a = f[i], b = f[j];
    if (a.s === b.s && Math.abs(a.x - b.x) < (a.def.w + b.def.w) / 2 + 34 && Math.abs(a.z - b.z) < 50) out.push(a.x < b.x ? [a, b] : [b, a]);
  }
  return out;
}
function fightStart(a, b) {
  if (!a || !b || FG) return false;
  const hits = [], n = 4 + (Math.random() * 3 | 0); for (let i = 0; i < n; i++) hits.push(.55 + i * .42);
  FG = { a, b, t: 0, hits, done: 0, end: hits[n - 1] + 1.1, lose: Math.random() < .5 ? a : b, on: [a.on, b.on] };
  for (const x of [a, b]) if (x.def.poke === 'saber' && !x.on) { x.on = true; x.el && x.el.classList.add('on'); if (!FR.playing) snd('ignite', x.def, .4); }
  return true;
}
function fightStop() {
  if (!FG) return; const { a, b, on } = FG; FG = null;
  [a, b].forEach((x, i) => { x.fo = 0; x.fr = 0; if (x.def.poke === 'saber' && !on[i]) { x.on = false; x.el && x.el.classList.remove('on'); } if (x.el && x.st === 'rest') place(x); });
}
function spark(x, y, z, col) {
  const fx = fxLayer(); if (!fx) return;
  const e = document.createElement('i'); e.className = 'ri-clash'; e.style.cssText = `transform:translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${z.toFixed(1)}px);--c:${col}`;
  e.innerHTML = '<b></b><b></b><b></b><b></b>'; fx.appendChild(e); setTimeout(() => e.remove(), 450);
}
function fightStep(dt) {
  if (!FG) {
    nearAcc += dt;
    if (nearAcc > 1) { // новую пару только что поставили рядом — драка скоро
      nearAcc = 0; const pr = fightPairs(), now = new Set(pr.map(([a, b]) => a.u + '|' + b.u));
      for (const k of now) if (!NEAR.has(k)) fightT = Math.min(fightT, rnd(1.5, 4));
      NEAR.clear(); for (const k of now) NEAR.add(k);
    }
    fightT -= dt; if (fightT > 0) return;
    fightT = rnd(60, 130);
    if (lowfx() || drag) return;
    const pr = fightPairs(); if (pr.length) { const [a, b] = pr[Math.random() * pr.length | 0]; fightStart(a, b); }
    return;
  }
  const g = FG, { a, b } = g;
  if (!B.includes(a) || !B.includes(b) || a.st !== 'rest' || b.st !== 'rest') { fightStop(); return; }
  g.t += dt; const t = g.t;
  const lean = Math.min(1, t / .4) * (t > g.end - .5 ? Math.max(0, (g.end - t) / .5) : 1);
  let fa = 5 * lean, fb = -5 * lean, ra = .06 * lean, rb = -.06 * lean;
  g.hits.forEach((h, i) => {
    const p = t > h - .18 && t < h + .14 ? Math.sin(Math.PI * (t - h + .18) / .32) : 0; if (!p) return;
    if (i % 2 === 0) { fa += 12 * p; ra += .28 * p; fb += 3 * p; rb += .08 * p; } else { fb -= 12 * p; rb -= .28 * p; fa -= 3 * p; ra -= .08 * p; }
  });
  while (g.done < g.hits.length && t >= g.hits[g.done]) {
    const mx = (a.x + b.x) / 2 + (g.done % 2 ? -6 : 6), my = Math.min(a.y - a.def.h * .2, b.y - b.def.h * .2), sab = [a, b].find(x => x.def.poke === 'saber');
    spark(mx, my + (Math.random() - .5) * 20, Math.max(a.z, b.z) + 12, sab ? (vv(sab.t, sab.v)[1] || '#ffd34d') : '#ffd34d');
    if (!FR.playing) snd('clash', a.def, .5);
    g.done++;
  }
  const ko = g.hits[g.hits.length - 1] + .25; // в конце один отлетает
  if (t > ko) { const k = Math.min(1, (t - ko) / .2) * Math.max(0, 1 - (t - ko - .2) / .6), w = Math.sin((t - ko) * 18) * .05 * k; if (g.lose === a) { fa -= 14 * k; ra -= .3 * k + w; } else { fb += 14 * k; rb += .3 * k + w; } }
  a.fo = fa; a.fr = ra; b.fo = fb; b.fr = rb;
  place(a); place(b);
  if (t >= g.end) fightStop();
}

/* ---------- полки трясутся под металл (room.js шлёт 'room-shake' {i, dx, dy, rot, kick, w}) ----------
   Предметы на полке едут вместе с ней (наклон вокруг левого верхнего угла), на сильной доле подпрыгивают,
   при очень сильной тряске изредка съезжают вбок (могут и упасть). */
const SHK = [{ dx: 0, dy: 0, rot: 0, t: 0 }, { dx: 0, dy: 0, rot: 0, t: 0 }];
window.addEventListener('room-shake', e => {
  const d = e.detail || {}, k = SHK[d.i]; if (!k) return;
  k.dx = +d.dx || 0; k.dy = +d.dy || 0; k.rot = +d.rot || 0; k.t = performance.now();
  if (d.kick && !lowfx()) for (const b of B) if (b.st === 'rest' && b.s === 'shelf' + d.i) {
    b.hopV = Math.max(b.hopV || 0, (2 + Math.random() * 5) * (.4 + (+d.w || 0)));
    if ((+d.w || 0) > .85 && Math.random() < .02 && b !== (FG && FG.a) && b !== (FG && FG.b)) push(b, Math.random() < .5 ? -1 : 1, 120 + Math.random() * 120);
  }
});
function shakeStep(dt) {
  const now = performance.now(), sx0 = {};
  if (now - SHK[0].t > 600 && now - SHK[1].t > 600 && !B.some(b => b.hop || b.hopV || b.hopH || b.sx || b.sy)) return;
  for (const b of B) {
    if (b.st !== 'rest' || !b.s || b.s.slice(0, 5) !== 'shelf') { if (b.sx || b.sy) { b.sx = b.sy = 0; b.hop = b.hopV = b.hopH = 0; } continue; }
    const k = SHK[+b.s.slice(5)] || SHK[0], live = now - k.t < 250, sh = b.s in sx0 ? sx0[b.s] : (sx0[b.s] = surf(b.s));
    let sx = 0, sy = 0;
    if (live) { const r = k.rot * Math.PI / 180; sx = k.dx; sy = k.dy + (b.x - (sh ? sh.x : b.x)) * Math.sin(r); }
    if (b.hopV) { if (!b.hop) { b.hopH = Math.min(4, b.hopV); b.hopT = 0; } b.hopV = 0; } // прыжок-дуга ~0.2 с, во время прыжка новый не копим
    if (b.hopH) { b.hopT += dt; const q = b.hopT / .2; b.hop = q < 1 ? b.hopH * Math.sin(Math.PI * q) : 0; if (q >= 1) b.hopH = 0; }
    sy -= b.hop || 0;
    if (Math.abs(sx - (b.sx || 0)) > .05 || Math.abs(sy - (b.sy || 0)) > .05) { b.sx = sx; b.sy = sy; if (b.el) place(b); }
  }
}

/* ---------- вода в бонгах: свой слой-canvas поверх стекла ----------
   Уровень держится горизонтально при любом наклоне, поверхность — затухающий маятник: раскачивается от разгона,
   торможения и поворота сосуда (перетаскивание, толчки, падение), рябь от баса, бурление и пузыри при затяжке.
   CSS: <canvas class="ri-water"> в .ri-b; WebGL: та же canvas текстурой на отдельном квадрате (r3d water3). */
const WT = new Set();
function waterOf(b) { const w = b.def.water; return w ? w[(b.v || 0) % w.length] : (b.def.snow || null); }
function waterInit(b) {
  const q = waterOf(b); if (!q) return null;
  const k = 2, cv = document.createElement('canvas'); cv.width = b.def.w * k; cv.height = b.def.h * k; cv.className = 'ri-water';
  const clip = q.kind === 'snow' ? (() => { const p = new Path2D(); p.arc(q.cx, q.cy, q.r, 0, Math.PI * 2); return p; })() : new Path2D(q.clip);
  b.wt = { cv, ctx: cv.getContext('2d'), q, k, s: 0, sv: 0, amp: 0, ph: Math.random() * 6, boil: 0, lx: null, lvx: 0, la: null, lav: 0, drawn: '', clip, tex: null, mesh: null };
  if (q.kind === 'snow') { const F = []; for (let i = 0; i < q.n; i++) { const x = q.cx - q.r * .85 + Math.random() * q.r * 1.7; F.push({ x, y: snowFloor(q, x) - Math.random() * 1.5, vx: 0, vy: 0, r: .7 + Math.random() * 1.1, rest: true, ph: Math.random() * 6 }); } b.wt.F = F; b.wt.E = 0; }
  WT.add(b); return b.wt;
}
function waterDom(b) { // canvas в DOM-элемент предмета (после пересоздания элемента — заново)
  if (!(b.def.water || b.def.snow) || !b.el) return;
  if (b.wt && b.wt.q !== waterOf(b)) { b.wt.cv.remove(); if (G3) G3.waterOff(b.wt); b.wt = null; }
  const w = b.wt || waterInit(b); if (!w) return;
  const host = b.el.querySelector('.ri-b'); if (host && w.cv.parentNode !== host) host.appendChild(w.cv);
  w.drawn = '';
}
function waterStep(dt) {
  if (!WT.size && !B.some(b => b.def.water || b.def.snow)) return;
  for (const b of B) if ((b.def.water || b.def.snow) && b.el && (!b.wt || b.wt.q !== waterOf(b) || (!G3 && b.wt.cv.parentNode !== b.el.querySelector('.ri-b')))) waterDom(b);
  for (const b of [...WT]) {
    const w = b.wt;
    if (!B.includes(b) || !b.wt || b.st === 'broken' || b.st === 'floor' || !(b.def.water || b.def.snow) || b.wt.q !== waterOf(b)) { WT.delete(b); if (w) { w.cv.remove(); if (G3) G3.waterOff(w); } if (b.wt === w) b.wt = null; continue; }
    const x = b.rX != null ? b.rX : b.x, y = b.rY != null ? b.rY : b.y, a = b.rA != null ? b.rA : b.a;
    if (w.lx === null) { w.lx = x; w.la = a; }
    const vx = clamp((x - w.lx) / dt, -3000, 3000), av = clamp((a - w.la) / dt, -40, 40), dv = vx - w.lvx, da = av - (w.lav || 0);
    w.lx = x; w.lvx = vx; w.la = a; w.lav = av;
    if (w.q.kind === 'snow') { snowStep(b, w, dt, a, Math.abs(dv) * .0022 + Math.abs(da) * .12); if (G3 && G3.water) G3.water(b, w, x, y, a); continue; }
    // маятник поверхности: s — наклон относительно горизонта (рад); толчок = изменение скорости сосуда
    w.sv += -dv * .0019 - da * .06;
    w.sv += (-46 * w.s - 3.2 * w.sv) * dt; w.s = clamp(w.s + w.sv * dt, -.8, .8);
    if (SP.on > .1 && !lowfx()) w.amp = Math.max(w.amp, SP.g * 1.6 * SP.on);
    w.amp *= Math.exp(-dt * 2.6); w.ph += dt * (7 + w.amp * 3); w.boil = Math.max(0, w.boil - dt);
    const key = [w.s.toFixed(3), w.amp > .05 ? w.ph.toFixed(2) : 0, w.amp.toFixed(2), a.toFixed(3), w.boil > 0 ? w.ph.toFixed(2) : 0].join();
    if (key !== w.drawn) { w.drawn = key; waterDraw(b, w, a); if (w.tex) w.tex.needsUpdate = true; }
    if (G3 && G3.water) G3.water(b, w, x, y, a);
  }
}
function waterDraw(b, w, a) {
  const c = w.ctx, q = w.q, W = b.def.w, H = b.def.h, t = w.ph;
  c.setTransform(w.k, 0, 0, w.k, 0, 0); c.clearRect(0, 0, W, H);
  c.save(); c.clip(w.clip);
  c.translate(q.cx, q.lvl); c.rotate(-a + w.s);
  const wave = xx => Math.sin(xx * .16 + t) * w.amp + Math.sin(xx * .31 - t * 1.4) * w.amp * .45 + (w.boil > 0 ? Math.sin(xx * .7 + t * 4) * 1.2 * Math.min(1, w.boil) : 0);
  const g = c.createLinearGradient(0, -6, 0, 60); g.addColorStop(0, q.col + 'cc'); g.addColorStop(.25, q.col + '99'); g.addColorStop(1, q.col + 'd0');
  c.beginPath(); c.moveTo(-160, 400); for (let xx = -160; xx <= 160; xx += 6) c.lineTo(xx, wave(xx)); c.lineTo(160, 400); c.closePath();
  c.fillStyle = g; c.fill();
  c.beginPath(); for (let xx = -160; xx <= 160; xx += 6) c[xx === -160 ? 'moveTo' : 'lineTo'](xx, wave(xx)); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1.4; c.stroke();
  c.beginPath(); for (let xx = -160; xx <= 160; xx += 6) c[xx === -160 ? 'moveTo' : 'lineTo'](xx, wave(xx) + 2.2); c.strokeStyle = 'rgba(0,40,40,.25)'; c.lineWidth = 1; c.stroke();
  // пузырьки: всегда пара тихих, при затяжке — много
  const n = w.boil > 0 ? 14 : 3;
  c.fillStyle = 'rgba(255,255,255,.75)';
  for (let i = 0; i < n; i++) { const sp = 9 + (i * 7) % 11, life = 60 / sp, ph = ((t * .25 + i * .37) % life) / life, bx = -18 + (i * 13) % 36 + Math.sin(t + i) * 1.5, by = 40 - ph * 48;
    if (by < wave(bx) + 2) continue; c.beginPath(); c.arc(bx, by, .8 + (i % 3) * .5, 0, 7); c.fill(); }
  c.restore();
}
function snowFloor(q, x) { const u = (x - q.cx) / (q.r * .97); return q.cy + 18 - 4 * Math.max(0, 1 - u * u); }
function snowStir(b, k) {
  const w = b.wt; if (!w || !w.F) return;
  for (const f of w.F) { f.rest = false; f.vx += (Math.random() * 2 - 1) * 70 * k; f.vy -= (25 + Math.random() * 70) * k; }
  w.E = Math.max(w.E, k * 3);
}
function snowStep(b, w, dt, a, imp) {
  const q = w.q, F = w.F; w.age = (w.age || 0) + dt; if (imp > .06 && w.age > .8 && b.st === 'rest' || imp > .06 && b.st !== 'rest') snowStir(b, Math.min(1, imp));
  w.E = Math.max(0, w.E - dt); w.ph += dt;
  const gx = Math.sin(a) * 19, gy = Math.cos(a) * 19, R = q.r - 1.6, sw = Math.min(1, w.E) * 26;
  let moving = 0;
  for (const f of F) {
    if (f.rest) continue; moving++;
    f.ph += dt * 2;
    f.vx += (gx - f.vx * 1.5 + Math.sin(f.ph + f.y * .2) * sw + Math.sin(w.ph * .7) * 2) * dt;
    f.vy += (gy - f.vy * 1.5 + Math.cos(f.ph * 1.3 + f.x * .2) * sw * .6) * dt;
    f.x += f.vx * dt; f.y += f.vy * dt;
    const dx = f.x - q.cx, dy = f.y - q.cy, d = Math.hypot(dx, dy); // стенка шара
    if (d > R) { f.x = q.cx + dx / d * R; f.y = q.cy + dy / d * R; const vn = (f.vx * dx + f.vy * dy) / d; if (vn > 0) { f.vx -= vn * dx / d * 1.3; f.vy -= vn * dy / d * 1.3; } }
    const fy = snowFloor(q, f.x); // сугроб: при небольшом наклоне снежинка ложится
    if (f.y >= fy && Math.abs(a) < .5) { f.y = fy - Math.random() * 1.2; if (w.E < .05 && Math.hypot(f.vx, f.vy) < 18) { f.rest = true; f.vx = f.vy = 0; } else { f.vy = -Math.abs(f.vy) * .2; } }
  }
  const key = moving ? w.ph.toFixed(3) : 'rest' + a.toFixed(2);
  if (key !== w.drawn) { w.drawn = key; snowDraw(b, w); if (w.tex) w.tex.needsUpdate = true; }
}
function snowDraw(b, w) {
  const c = w.ctx; c.setTransform(w.k, 0, 0, w.k, 0, 0); c.clearRect(0, 0, b.def.w, b.def.h);
  c.save(); c.clip(w.clip);
  for (const f of w.F) { c.globalAlpha = f.rest ? .95 : .9; c.fillStyle = '#ffffff'; c.beginPath(); c.arc(f.x, f.y, f.r, 0, 7); c.fill(); if (!f.rest && f.r > 1.4) { c.globalAlpha = .25; c.beginPath(); c.arc(f.x, f.y, f.r * 2, 0, 7); c.fill(); } }
  c.restore(); c.globalAlpha = 1;
}
function waterBoil(b, s) { const w = b.wt; if (w) { w.boil = s || 3; w.amp = Math.max(w.amp, 1.6); } }
/* ---------- муха для мухоловки: раз в несколько минут или по клику ----------
   Прилетает по спирали, садится в главную ловушку, та захлопывается и «жуёт», через 7–10 с раскрывается.
   Во время музыки без звука. В кадре — одна точка (CSS: один элемент; WebGL: два квада). */
const FLIES = new Set();
function flyMouth(b) { const m = b.def.mouth; return [b.x - b.def.w / 2 + m[0], (b.rY != null ? b.rY : b.y) - b.def.h / 2 + m[1], b.z + 3]; }
function summonFly(b) {
  if (!b || !b.def.mouth || b.fly || b.eat || b.st !== 'rest') return false;
  const side = Math.random() < .5 ? -1 : 1;
  b.fly = { t: 0, ph: 'in', dur: rnd(3, 4.2), sx: side * rnd(170, 250), sy: -rnd(80, 160), sz: rnd(20, 80), a: rnd(0, 6), x: 0, y: 0, z: 0, el: null };
  FLIES.add(b);
  if (!FR.playing) snd('buzz', b.def, .6);
  return true;
}
function setEat(b, on) { b.eat = on; if (b.el) b.el.classList.toggle('eat', on); }
function flyEnd(b) { const f = b.fly; if (f && f.el) f.el.remove(); b.fly = null; FLIES.delete(b); }
function flyStep(dt) {
  for (const b of B) {
    if (!b.def.mouth) continue;
    if (b.eat) { b.eatT -= dt; if (b.eatT <= 0 || b.st !== 'rest') setEat(b, false); continue; }
    if (b.st !== 'rest' || b.fly) continue;
    if (b.flyT == null) b.flyT = rnd(60, 240);
    b.flyT -= dt; if (b.flyT <= 0) { b.flyT = rnd(150, 360); summonFly(b); }
  }
  for (const b of FLIES) {
    const f = b.fly;
    if (!f || b.st !== 'rest' || !b.el) { flyEnd(b); continue; }
    f.t += dt;
    const [mx, my, mz] = flyMouth(b);
    if (f.ph === 'in') {
      const k = Math.min(1, f.t / f.dur), r = (1 - k) * (1 - k), an = f.a + k * 10;
      f.x = mx + f.sx * r + Math.cos(an) * 46 * r; f.y = my + f.sy * r + Math.sin(an * 1.3) * 26 * r - Math.sin(k * Math.PI) * 8; f.z = mz + f.sz * r;
      if (k >= 1) { f.ph = 'sit'; f.t = 0; }
    } else {
      f.x = mx + Math.sin(f.t * 31) * .5; f.y = my - 1; f.z = mz;
      if (f.t > 1.4) { setEat(b, true); b.eatT = rnd(7, 10); if (!FR.playing) snd('snap', b.def, .7); flyEnd(b); continue; }
    }
    if (G3) continue; // WebGL рисует муху сам (r3d.js)
    if (!f.el) { f.el = document.createElement('i'); f.el.className = 'ri-fly'; f.el.innerHTML = '<b></b><b></b>'; layer && layer.appendChild(f.el); }
    f.el.classList.toggle('sit', f.ph !== 'in');
    f.el.style.transform = `translate3d(${f.x.toFixed(1)}px,${f.y.toFixed(1)}px,${f.z.toFixed(1)}px)`;
  }
}

/* ---------- добавление и удаление ---------- */
function addItem(t, v, e) {
  pruneDead();
  if (alive() >= MAXN) { toastR(trR('Больше предметов не помещается: убери что-нибудь')); return null; }
  const def = ITEMS[t]; if (!def) return null;
  const b = mkBody({ t, v: v || 0 });
  B.push(b);
  if (e) { // тянем прямо из панели
    const [px, py] = ptr(e, 90); b.x = px; b.y = py; b.z = 90; b.s = null; b.st = 'drag';
    show(b); startDrag(b, e, true);
    return b;
  }
  if (!placeAny(b)) { B.pop(); toastR(trR('Нет свободного места: подвинь альбомы или предметы')); return null; }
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
    if (placeAny(b, b.hs)) { b.drop = 1; b.wob = .6; b.settleA = .2; b.el = null; show(b); catOn(b); n++; } else fail++;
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
    ${B.length ? `<button class="pan-wide warn" data-act="clear">${E(trR('Убрать все предметы'))}</button>` : ''}`;
  const g = panEl.querySelector('.ri-grid'); if (g) g.scrollTop = keepScroll;
}
function bindPanel() {
  panEl.addEventListener('pointerdown', e => {
    const t = e.target.closest('.ri-tile'); if (!t || e.button !== 0) return;
    e.preventDefault(); actx();
    const sx = e.clientX, sy = e.clientY, tk = t.dataset.t;
    const mv = ev => { if (ev.pointerType === 'mouse' && ev.buttons === 0) { cleanup(); return; } if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) { cleanup(); addItem(tk, 0, ev); } };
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
  if (G3 && G3.root !== C.root) g3Off();
  if (window.Room3D && Room3D.ready) { if (G3) g3Cls(true); else g3Init(Room3D); }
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
  flyStep(dt);
  fightStep(dt);
  shakeStep(dt);
  waterStep(dt);
  reap();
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
window.addEventListener('room-hide', () => { for (const b of [...FLIES]) flyEnd(b); if (drag) { const b = drag.b; drag = null; if (b.s) b.st = 'rest'; else placeAny(b) || (b.st = 'floor'); } persist(); });
document.addEventListener('keydown', e => {
  if (!hover || !window.Room || !Room.visible) return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) { e.preventDefault(); removeBody(hover, true); hover = null; }
});
window.addEventListener('mymusic-lowfx', () => { for (const k in htmlCache) delete htmlCache[k]; });

window.RoomItems = {
  ITEMS, add: (t, v) => addItem(t, v), restore: restoreAll, sweep,
  knock(x, y, dir, force) { let best = null, bd = 140; for (const b of B) if (b.st === 'rest') { const d = Math.hypot(b.x - x, (b.y + b.def.h / 2) - y); if (d < bd) { bd = d; best = b; } } if (best) push(best, dir || 1, force || 500); return !!best; },
  list: () => B.map(bodyOut),
  _dbg: () => ({ B, SH, surf: surfList(), G3 }),
  fight(t1, t2) { const a = B.find(b => b.t === t1), b = B.find(b => b.t === t2 && b !== a); return a && b ? fightStart(a.x < b.x ? a : b, a.x < b.x ? b : a) : false; },
  _clear() { for (const x of B) { catOff(x); hide(x); } B = []; persist(); }
};
// модуль мог загрузиться после первой отрисовки уголка
if (window.Room && Room.visible) { try { Room.refresh(); Room.renderBar(); } catch (e) {} }
// room.js переставил альбомы на полках (свободная расстановка): отодвигаем предметы из-под альбомов
window.addEventListener('room-shelves', () => { try {
  for (const b of B) { if (b.st !== 'rest' || !/^shelf/.test(b.s || '')) continue; const sf = surf(b.s); if (!sf) continue; const L = b.x - cw(b) / 2, R = b.x + cw(b) / 2;
    if (blocks(sf, b.z, dpOf(b)).some(([l, r]) => R > l && L < r)) { b.hx = b.x; b.st = 'lift'; if (!placeAny(b, b.s)) b.st = 'rest'; if (b.el) { b.trs = ''; place(b); } } }
  solve('shelf0'); solve('shelf1'); for (const b of B) if (b.el && /^shelf/.test(b.s || '')) place(b); persist(); } catch (e) {} });

/* ================= WebGL-слой (Room3D, three.js) =================
   Когда уголок работает на WebGL (#room.r3d), предметы рисуются в сцене three, а DOM-слой .ri-layer прячется.
   Физика, состояние items3 и поведение — те же (core.js); здесь только отрисовка и клики.
   Всё одним атласом: рисунок каждого предмета (тот же SVG) растрируется один раз в общий canvas,
   плоскости-силуэты, слои толщины, листья — InstancedMesh из квадов; горшки и подставки — InstancedMesh
   цилиндров и коробок; свечение (меч, лампа гроубокса) — аддитивные квады; тени — прозрачные квады.
   Итого 5 вызовов отрисовки на все предметы и осколки. В кадре ничего не создаётся: только матрицы. */
var G3 = null; // var: room-render может прийти раньше этой строки
const SAB_RE = /<g class="ri-blade">[\s\S]*?<!--\/blade-->/;
const BUG_RE = /<g class="ri-beetle"[\s\S]*?<!--\/bug-->/;
const EQ_RE = /<rect class="eqb"[^>]*\/>/g; // столбики эквалайзера GL рисует сам, по спектру
function g3Init(R) {
  if (G3 || !R || !R.ready || !R.THREE) return;
  try { G3 = g3Make(R); } catch (e) { console.error('room-items: WebGL', e); G3 = null; return; }
  g3Cls(true);
}
function g3Cls(on) { try { const r = C && C.root; if (r) r.classList.toggle('ri3d', !!on); } catch (e) {} }
function g3Off() {
  if (!G3) return;
  try { for (const b of WT) if (b.wt) { G3.waterOff(b.wt); b.wt.drawn = ''; } } catch (e) {}
  try { G3.dispose(); for (const m of G3.meshes) { G3.R.remove(m); m.geometry.dispose(); } G3.tex.dispose(); } catch (e) {}
  G3 = null; g3Cls(false);
  varKey = ''; perKey = 0; // DOM снова главный: переписать переменные и позиции
  for (const b of B) { b.g3 = null; b.varsOn = false; if (b.el) { b.trs = ''; place(b); } }
}
window.addEventListener('room3d-ready', e => { if (C) g3Init(e.detail || window.Room3D); });
window.addEventListener('room3d-off', g3Off);

function g3Make(R) {
  const T = R.THREE, AT = lowfx() ? 2048 : Math.min(4096, (R.renderer && R.renderer.capabilities && R.renderer.capabilities.maxTextureSize) || 2048); // атлас 4096: много видов и вариантов (Денис 13:02: пустые серые карточки)
  const cv = document.createElement('canvas'); cv.width = cv.height = AT;
  const cx = cv.getContext('2d');
  // служебные плитки: белая (для однотонных квадов), мягкая тень, свечение
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, 16, 16);
  let g = cx.createRadialGradient(80, 32, 0, 80, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(.45, 'rgba(0,0,0,.2)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  cx.fillStyle = g; cx.fillRect(48, 0, 64, 64);
  g = cx.createRadialGradient(160, 32, 0, 160, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  cx.fillStyle = g; cx.fillRect(128, 0, 64, 64);
  const tex = R.texCanvas(cv);
  const uvOf = (x, y, w, h) => [x / AT, 1 - (y + h) / AT, w / AT, h / AT];
  const TILE = { none: uvOf(20, 4, 8, 8), white: uvOf(4, 4, 8, 8), shadow: uvOf(48, 0, 64, 64), glow: uvOf(128, 0, 64, 64) };
  const pack = { x: 200, y: 0, rowH: 70 }; // плитки рисунков идут после служебных
  const tiles = new Map();
  let agen = 0, lastPack = 0;
  function compact() {
    lastPack = performance.now(); agen++;
    tiles.clear(); pack.x = 200; pack.y = 0; pack.rowH = 70;
    cx.clearRect(200, 0, AT - 200, 72); cx.clearRect(0, 72, AT, AT - 72);
    texDirty = true; if (typeof aCache !== 'undefined') aCache.clear();
  }
  let texDirty = false;

  // сдвиг UV по экземпляру: один атлас на все предметы
  const patch = m => {
    m.onBeforeCompile = sh => {
      sh.vertexShader = 'attribute vec4 uvR;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv = vMapUv * uvR.zw + uvR.xy;\n#endif');
    };
    m.customProgramCacheKey = () => 'ri-uvR';
    return m;
  };
  const qGeo = new T.PlaneGeometry(1, 1);
  const pool = (geo, mat, n, uv) => {
    const g = geo.clone();
    if (uv) g.setAttribute('uvR', new T.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    const m = new T.InstancedMesh(g, mat, n);
    m.count = 0; m.frustumCulled = false;
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    m.setColorAt(0, new T.Color(1, 1, 1));
    m.boundingSphere = new T.Sphere(new T.Vector3(800, -450, 0), 4000);
    return { m, n, top: 0, free: [], owner: new Array(n), dirtyM: false, dirtyC: false, dirtyU: false };
  };
  const matQ = patch(new T.MeshLambertMaterial({ map: tex, alphaTest: .45, side: T.DoubleSide }));
  const matS = patch(new T.MeshBasicMaterial({ map: tex, color: 0x000000, transparent: true, depthWrite: false }));
  const matG = patch(new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
  const P = {
    q: pool(qGeo, matQ, 3072, true),
    s: pool(qGeo, matS, 128, true),
    g: pool(qGeo, matG, 192, true),
    c: pool(new T.CylinderGeometry(1, 1, 1, 20, 1), new T.MeshLambertMaterial(), 320, false),
    b: pool(new T.BoxGeometry(1, 1, 1), new T.MeshLambertMaterial(), 320, false)
  };
  P.s.m.renderOrder = 1; P.g.m.renderOrder = 2;
  // точный выбор (Денис 12:57: жмёт на грибок — срабатывает шлем): луч попадает в прямоугольный квад вместе с прозрачными
  // полями и отступом плитки, поэтому соседний предмет «перехватывал» клик. Здесь отбрасываем попадания в прозрачные пиксели
  // атласа (как alphaTest при рисовании) и в квады без хозяина (жуки, мухи, осколки) — и для своих кликов, и для Room3D.hitAt
  // (иначе наши квады закрывали шарик кота и чашку на столе).
  const aCache = new Map();
  const alphaAt = (px, py) => { const k = px + py * AT; let a = aCache.get(k); if (a === undefined) { try { a = cx.getImageData(px, py, 1, 1).data[3]; } catch (e) { a = 255; } if (aCache.size > 4096) aCache.clear(); aCache.set(k, a); } return a; };
  const rawQ = P.q.m.raycast.bind(P.q.m), tmpH = [];
  P.q.m.raycast = function (rc, out) {
    tmpH.length = 0; rawQ(rc, tmpH);
    const ua = P.q.m.geometry.attributes.uvR;
    for (const h of tmpH) {
      const i = h.instanceId; if (i == null || !P.q.owner[i] || !h.uv) continue;
      const u = ua.getX(i) + h.uv.x * ua.getZ(i), v = ua.getY(i) + h.uv.y * ua.getW(i);
      const px = Math.min(AT - 1, Math.max(0, Math.floor(u * AT))), py = Math.min(AT - 1, Math.max(0, Math.floor((1 - v) * AT)));
      if (alphaAt(px, py) >= 115) out.push(h);
    }
  };
  for (const k of ['c', 'b']) { const p = P[k], raw = p.m.raycast.bind(p.m), tmp = []; p.m.raycast = function (rc, out) { tmp.length = 0; raw(rc, tmp); for (const h of tmp) if (h.instanceId != null && p.owner[h.instanceId]) out.push(h); }; }
  for (const k of ['s', 'g']) P[k].m.raycast = () => {};
  const meshes = Object.values(P).map(p => p.m);
  for (const m of meshes) R.add(m);
  // клики по предметам: квады, цилиндры и коробки знают, чей это экземпляр
  for (const k of ['q', 'c', 'b']) R.pickable(P[k].m, {
    down(e, hit) { const b = P[k].owner[hit.instanceId]; if (b && b.def && e.button === 0 && !drag) grab(b, e); }
  });

  /* ---------- растр рисунка в атлас ---------- */
  function tile(key, w, h, markup) {
    let t = tiles.get(key); if (t) return t;
    const pad = Math.round(Math.max(w, h) * .1), sc = Math.min(2, 300 / Math.max(w + 2 * pad, h + 2 * pad));
    const pw = Math.ceil((w + 2 * pad) * sc), ph = Math.ceil((h + 2 * pad) * sc);
    if (pack.x + pw > AT) { pack.x = 0; pack.y += pack.rowH + 2; pack.rowH = 0; }
    if (pack.y + ph > AT) { // атлас полон: выбрасываем все плитки и перерисовываем только то, что сейчас стоит в уголке
      if (performance.now() - lastPack > 3000) { compact(); return tile(key, w, h, markup); }
      return { uv: TILE.none, pad, ok: false, full: true }; // не серая карточка, а пусто — до следующей уборки
    }
    const x = pack.x, y = pack.y; pack.x += pw + 2; pack.rowH = Math.max(pack.rowH, ph);
    t = { uv: uvOf(x, y, pw, ph), pad, ok: false };
    tiles.set(key, t);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${pw}" height="${ph}" viewBox="${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}" overflow="visible">${markup}</svg>`;
    const im = new Image();
    im.onload = () => { cx.clearRect(x, y, pw, ph); cx.drawImage(im, x, y, pw, ph); t.ok = true; texDirty = true; aCache.clear(); for (const b of B) if (b.g3) b.g3.k0 = ''; };
    im.onerror = () => { t.bad = true; };
    im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    return t;
  }
  function cubeFace(def, f, cs) {
    let s = `<rect x="0" y="0" width="${def.w}" height="${def.w}" rx="4" fill="#141418"/>`;
    const c = (def.w - 12) / 3;
    for (let i = 0; i < 9; i++) s += `<rect x="${3 + (i % 3) * (c + 3)}" y="${3 + ((i / 3) | 0) * (c + 3)}" width="${c}" height="${c}" rx="4" fill="${cubeCol(def, f, i, cs)}"/>`;
    return tile('cube:' + f + ':' + (cs || 0), def.w, def.w, s);
  }


  /* ---------- экземпляры ---------- */
  function alloc(p, owner) {
    let i = p.free.length ? p.free.pop() : (p.top < p.n ? p.top++ : -1);
    if (i < 0) return -1;
    p.owner[i] = owner; p.m.count = Math.max(p.m.count, p.top);
    return i;
  }
  const Z0 = new T.Matrix4().makeScale(0, 0, 0);
  function release(p, i) { p.m.setMatrixAt(i, Z0); p.owner[i] = null; p.free.push(i); p.dirtyM = true; }
  const col = new T.Color();
  function setCol(p, i, c, k) {
    if (typeof c === 'string' && c.startsWith('rgba')) { const m = c.match(/[\d.]+/g); col.setRGB(m[0] / 255, m[1] / 255, m[2] / 255, T.SRGBColorSpace); }
    else col.set(c);
    if (k !== undefined) col.multiplyScalar(k);
    p.m.setColorAt(i, col); p.dirtyC = true;
  }
  function setUV(p, i, uv) { const a = p.m.geometry.attributes.uvR; a.setXYZW(i, uv[0], uv[1], uv[2], uv[3]); p.dirtyU = true; }

  // локальная матрица детали в координатах предмета (центр предмета, CSS: y вниз)
  const tq = new T.Quaternion(), te = new T.Euler(), tv = new T.Vector3(), ts = new T.Vector3();
  function L(x, y, z, sx, sy, sz, rx, ry, rz) {
    te.set(rx || 0, ry || 0, rz || 0); tq.setFromEuler(te); tv.set(x, -y, z); ts.set(sx, sy, sz);
    return new T.Matrix4().compose(tv, tq, ts);
  }
  const hex = (s, i) => { const m = String(s || '').match(/#[0-9a-f]{6}|#[0-9a-f]{3}\b/gi); return m ? m[Math.min(m.length - 1, i || 0)] : '#777777'; };

  // какие детали у предмета
  function build(b) {
    const def = b.def, v = b.v % (def.nv || 1), W = def.w, H = def.h, low = lowfx(), parts = [];
    const add = (k, Lm, o) => { const p = P[k], i = alloc(p, b); if (i < 0) return null; const r = Object.assign({ p, i, L: Lm }, o || {}); parts.push(r); return r; };
    const quad = (t, Lm, c, o) => { const r = add('q', Lm, o); if (!r) return; setUV(P.q, r.i, t.uv); setCol(P.q, r.i, c || '#ffffff'); r.t = t; };
    const glow = (Lm, c, k, o) => { const r = add('g', Lm, o); if (!r) return; setUV(P.g, r.i, TILE.glow); setCol(P.g, r.i, c, k); r.gc = c; r.gk = k; return r; };
    const mus = r => { if (r) { r.mus = 1; hasMus = 1; } };
    let hasMus = 0;
    const cyl = (r_, h, x, y, z, c) => { const r = add('c', L(x, y, z, r_, h, r_)); if (r) setCol(P.c, r.i, c); };
    const bx = (w, h, d, x, y, z, c, o) => { const r = add('b', L(x, y, z, w, h, d), o); if (r) setCol(P.b, r.i, c); };
    // тень под предметом (только когда стоит)
    { const r = add('s', L(0, H / 2 - .5, 0, W * 1.15, 34, 1, -Math.PI / 2), { shadow: true }); if (r) setUV(P.s, r.i, TILE.shadow); }
    const sab = def.poke === 'saber';
    const eat = !!b.eat, front = k => { const m = def.svg(k ? 1 : v, k, eat).replace(EQ_RE, ''); return tile(def.t + ':' + v + ':' + (k ? 1 : 0) + (eat ? ':e' : ''), W, H, k || def.flat ? (sab ? m.replace(SAB_RE, '') : m).replace(BUG_RE, '') : detail((sab ? m.replace(SAB_RE, '') : m).replace(BUG_RE, ''), W, H, def.det)); };
    if (def.kind === 'cube') {
      const S = W, h = S / 2;
      const F = [[0, 0, h, 0, 0], [0, 0, -h, 0, Math.PI], [h, 0, 0, 0, Math.PI / 2], [-h, 0, 0, 0, -Math.PI / 2], [0, -h, 0, -Math.PI / 2, 0], [0, h, 0, Math.PI / 2, 0]];
      const FM = [0, 4, 3, 2, 1, 5]; F.forEach(([x, y, z, rx, ry], i) => { const t = cubeFace(def, FM[i], b.cs); quad(t, L(x, y, z, S + 2 * t.pad, S + 2 * t.pad, 1, rx, ry), '#ffffff', { cube: true }); });
      b.g3 = { parts, k0: '' }; return;
    }
    const t0 = front(0), pw = W + 2 * t0.pad, ph = H + 2 * t0.pad;
    if (def.kind === 'pot') {
      if (def.pot) { const p = def.pot; cyl(p.r, p.h, 0, H / 2 - p.h / 2, 0, hex(p.side, 1)); cyl(p.r - 3.5, 1.5, 0, H / 2 - p.h - .2, 0, '#3a281a'); }
      if (def.potBox) { const p = def.potBox; bx(p.w, p.h, p.d, 0, H / 2 - p.h / 2, 0, p.col); bx(p.w - 6, 1.5, p.d - 6, 0, H / 2 - p.h - .2, 0, '#3a281a'); }
      if (def.tent) { // гроубокс: стенки, рамка, лампа и розовый свет
        const tw = W + 14, th = H + 12, td = 92, cy = -6, top = cy - th / 2;
        bx(tw, th, 2, 0, cy, -td / 2, '#cfd4db'); bx(2, th, td, -tw / 2, cy, 0, '#8e959e'); bx(2, th, td, tw / 2, cy, 0, '#8e959e');
        bx(tw, 3, td, 0, top, 0, '#1c1c20');
        for (const [w, h, x, y] of [[tw, 4, 0, top + 2], [tw, 5, 0, cy + th / 2 - 2], [3, th, -tw / 2, cy], [3, th, tw / 2, cy]]) bx(w, h, 3, x, y, td / 2, '#141418');
        bx(tw * .68, 6, td * .4, 0, top + 17, -td * .2, '#1a1a1e');
        glow(L(0, top + 21, -td * .2, tw * .7, td * .45, 1, Math.PI / 2), '#d070ff', 1.2);
        if (!low) glow(L(0, top + th * .3, -td / 2 + 3, tw * 1.1, th * .8, 1), '#d070ff', .5);
      }
      quad(t0, L(0, 0, 0, pw, ph, 1), '#ffffff', { main: true });
      if (!low && def.cross) { const t1 = front(1), w1 = (W + 2 * t1.pad) * .6, h1 = H + 2 * t1.pad; quad(t1, L(0, 0, 0, w1, h1, 1, 0, -58 * Math.PI / 180), '#ffffff'); quad(t1, L(0, 0, 0, -w1, h1, 1, 0, 58 * Math.PI / 180), '#ffffff'); }
    } else {
      const dev = def.kind === 'dev', base = def.base ? def.base(v) : null, bh = base ? base.h : 0;
      const n = def.layers === 0 ? 0 : low ? 1 : dev ? Math.min(6, Math.round((def.d || 16) / 3)) : Math.max(3, Math.min(6, (def.layers || 3) + 1)), thick = dev ? Math.min(5, Math.round((def.d || 16) / 3.5)) * 3.2 : Math.min(3, def.layers || 3) * 2.8 + 1;
      const tilt = dev && def.stand ? 10 * Math.PI / 180 : 0;
      // наклон устройства на подставке: вокруг нижней кромки
      const tiltM = tilt ? new T.Matrix4().makeTranslation(0, -H / 2, 0).multiply(new T.Matrix4().makeRotationX(-tilt)).multiply(new T.Matrix4().makeTranslation(0, H / 2, 0)) : null;
      const TL = m => tiltM ? tiltM.clone().multiply(m) : m;
      for (let i = n; i >= 1; i--) quad(t0, TL(L(0, -bh, -i * thick / n, pw, ph, 1)), def.dark || '#262230', { layer: true });
      quad(t0, TL(L(0, -bh, 0, pw, ph, 1)), '#ffffff', { main: true });
      if (base) { cyl(base.r, base.h, 0, H / 2 - base.h / 2, 0, hex(base.side, 1)); cyl(base.r - 1.5, 1, 0, H / 2 - base.h - .2, 0, hex(base.top, 0)); }
      if (def.glow3) for (const q of [].concat(typeof def.glow3 === 'function' ? def.glow3(v) : def.glow3)) mus(glow(L(q.x - W / 2, q.y - H / 2 - bh, 3, q.w, q.h, 1), q.col, q.k));
      if (b.say && def.eyes) for (const [ex, ey] of def.eyes) { mus(glow(L(ex - W / 2, ey - H / 2 - bh, 4, 34, 34, 1), def.eyeCol, 1.4)); glow(L(ex - W / 2, ey - H / 2 - bh, 4.5, 10, 10, 1), '#ffffff', 1); }
      if (b.say && def.frost) glow(L(0, -bh, -6, W * 1.9, H * 1.4, 1), '#bfe9ff', .45);
      if (dev && def.stand) bx(W * .4, 5, 30, 0, H / 2 - 2.5, -11, '#9fb3c4');
      if (def.anim === 'screen') { // столбики спектра поверх экрана
        const bars = [...def.svg(v).matchAll(/<rect class="eqb" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="hsl\(([\d.]+) ([\d.]+)% ([\d.]+)%\)"/g)];
        bars.forEach((m, j) => {
          const [x, y, w, h, hu, sa, li] = m.slice(1).map(Number), c = '#' + new T.Color().setHSL((hu % 360) / 360, sa / 100, li / 100).getHexString();
          const r = add('q', L(x + w / 2 - W / 2, y + h / 2 - H / 2 - bh, .6, w, h, 1), { eq: j, en: bars.length, sy: y + h / 2 - H / 2 - bh, h, tm: tiltM });
          if (r) { setUV(P.q, r.i, TILE.white); setCol(P.q, r.i, c); hasMus = 1; }
        });
      }
      if (sab) { // световой меч: сердцевина, цветной клинок, ореол
        const blade = (V[def.t] && vv(def.t, v)[1]) || '#5ce1ff', sx = 72 - W / 2, sy = 42 - H / 2 - bh;
        quad({ uv: TILE.white }, L(sx, sy, 1.5, 4.6, 66, 1), '#ffffff', { saber: 1, sy, h: 66 });
        mus(glow(L(sx, sy, 2, 22, 92, 1), blade, 1.1, { saber: 1, sy, h: 92 }));
        mus(glow(L(sx, sy - 6, -4, 150, 190, 1), blade, .55, { saber: 1, sy: sy - 6, h: 190 }));
      }
    }
    b.g3 = { parts, k0: '', mus: hasMus };
  }
  function drop(b) { if (!b.g3) return; for (const r of b.g3.parts) release(r.p, r.i); b.g3 = null; }

  /* ---------- кадр ---------- */
  const MI = new T.Matrix4(), MW = new T.Matrix4(), MS = new T.Matrix4(), MP = new T.Matrix4(), MQ = new T.Matrix4();
  const had = new Set(), shIdx = new Map(), flyIdx = new Map(), bugIdx = new Map(), SEEN = new Set(), ALIVE = new Set();
  let t3 = 0;
  function sync(fr) {
    t3 += fr && fr.dt || .016;
    const playing = !!(fr && fr.playing) && !lowfx(), per = (period || 520) / 1000;
    const seen = SEEN; seen.clear();
    for (const b of B) {
      const vis = b.el && b.el.isConnected && b.st !== 'broken' && b.st !== 'floor';
      if (!vis) { if (b.g3) drop(b); continue; }
      seen.add(b);
      const key = agen + ':' + b.t + ':' + (b.v % (b.def.nv || 1)) + (lowfx() ? ':l' : '') + (b.eat ? ':e' : '') + (b.say ? ':s' : '') + (b.def.kind === 'cube' ? ':c' + (b.cs || 0) : '');
      if (!b.g3 || b.g3.key !== key) { drop(b); build(b); b.g3.key = key; }
      // покачивание под музыку — как CSS-анимации sway/float/bob
      const an = b.def.anim; let sw = 0, fy = 0;
      if (playing && b.st === 'rest') {
        const ph = t3 / per;
        if (an === 'sway') sw = Math.sin(ph * Math.PI) * 1.6 * Math.PI / 180;
        else if (an === 'float') fy = (Math.sin(ph * Math.PI) * .5 + .5) * 4;
        else if (an === 'bob') { const q = ph % 1; fy = 3 * Math.abs(Math.cos(q * Math.PI)); sw = Math.cos(q * Math.PI * 2) * 2 * Math.PI / 180; }
      }
      // меч выдвигается плавно
      let son = b.g3.son || 0; const st = b.on ? 1 : 0;
      if (b.def.poke === 'saber' && son !== st) { son += (st - son) * Math.min(1, (fr && fr.dt || .016) * 12); if (Math.abs(st - son) < .01) son = st; b.g3.son = son; }
      const x = b.rX != null && b.st === 'rest' ? b.rX : b.x, y = b.rY != null ? b.rY : b.y, a = b.rA != null ? b.rA : b.a, rest = b.st === 'rest';
      const k = `${x.toFixed(1)},${y.toFixed(1)},${b.z.toFixed(1)},${a.toFixed(3)},${sw.toFixed(4)},${fy.toFixed(2)},${son.toFixed(3)},${rest ? 1 : 0}`;
      const live = b.g3.mus && SP.any > .01 && !lowfx();
      if (k === b.g3.k0 && !live && !b.g3.wasLive) continue;
      b.g3.k0 = k; b.g3.wasLive = live;
      const gm = live ? 1 + SP.on * (-.4 + .9 * SP.g) : 1;
      MW.makeRotationZ(-a).setPosition(x, -y, b.z);
      if (sw || fy) { // качание вокруг низа предмета
        const hb = b.def.h / 2;
        MS.makeTranslation(0, -hb + fy, 0).multiply(MQ.makeRotationZ(-sw)).multiply(MP.makeTranslation(0, hb, 0));
        MW.multiply(MS);
      }
      for (const r of b.g3.parts) {
        if (r.shadow && !rest) { r.p.m.setMatrixAt(r.i, Z0); r.p.dirtyM = true; continue; }
        if (r.mus) setCol(P.g, r.i, r.gc, r.gk * gm);
        if (r.eq !== undefined) { // столбик спектра растёт от низа
          const s = live && rest ? .1 + .9 * eqAt(r.eq, r.en) : .12, bot = r.sy + r.h / 2;
          MI.copy(MW); if (r.tm) MI.multiply(r.tm);
          MI.multiply(MS.makeTranslation(0, -bot, 0).multiply(MQ.makeScale(1, Math.max(.02, s), 1)).multiply(MP.makeTranslation(0, bot, 0))).multiply(r.L);
          r.p.m.setMatrixAt(r.i, MI); r.p.dirtyM = true; continue;
        }
        if (r.saber) { // клинок растёт от рукояти (низ клинка)
          const s = Math.max(.001, son), bot = r.sy + r.h / 2;
          MI.copy(MW).multiply(MS.makeTranslation(0, -bot, 0).multiply(MQ.makeScale(1, s, 1)).multiply(MP.makeTranslation(0, bot, 0))).multiply(r.L);
        } else MI.multiplyMatrices(MW, r.L);
        r.p.m.setMatrixAt(r.i, MI); r.p.dirtyM = true;
      }
    }
    for (const b of had) if (!seen.has(b) && b.g3) drop(b);
    had.clear(); for (const b of seen) had.add(b);
    // жучки в террариумах (как CSS-анимация riCrawl: туда 45%, пауза, обратно)
    for (const b of B) {
      const q = b.def.bug; if (!q) continue;
      let i = bugIdx.get(b);
      if (!b.g3 || lowfx()) { if (i !== undefined) { release(P.q, i); bugIdx.delete(b); } continue; }
      if (i !== undefined && b._bg !== agen) { release(P.q, i); bugIdx.delete(b); i = undefined; }
      if (i === undefined) { i = alloc(P.q, null); if (i < 0) continue; bugIdx.set(b, i); b._bg = agen; const bm = (b.def.svg(b.v || 0).match(BUG_RE) || [''])[0].replace(/<g class="ri-beetle"[^>]*>/, '<g transform="translate(6 5)">').replace('<!--/bug-->', ''); const bt = tile('bug:' + b.def.t, 14, 10, bm || '<ellipse cx="7" cy="5" rx="4" ry="2.6" fill="#16301f"/>'); setUV(P.q, i, bt.uv); setCol(P.q, i, '#ffffff'); }
      const ph = (t3 % 16) / 16, k = ph < .45 ? ph / .45 : ph < .5 ? 1 : ph < .95 ? 1 - (ph - .5) / .45 : 0;
      const bx = b.x - b.def.w / 2 + q.x0 + (q.x1 - q.x0) * k, by = (b.rY != null ? b.rY : b.y) - b.def.h / 2 + q.y + k * 2;
      tq.identity(); tv.set(bx, -by, b.z + 6); ts.set(ph < .5 ? 16 : -16, 12, 1); MI.compose(tv, tq, ts); P.q.m.setMatrixAt(i, MI); P.q.dirtyM = true;
    }
    for (const [b, i] of bugIdx) if (!B.includes(b) || !b.g3) { release(P.q, i); bugIdx.delete(b); }
    // мухи у мухоловок: тельце + крылышки (машут, пока летит)
    for (const [b, ix] of flyIdx) if (!b.fly) { release(P.q, ix[0]); release(P.q, ix[1]); flyIdx.delete(b); }
    for (const b of FLIES) {
      const f = b.fly; if (!f) continue;
      let ix = flyIdx.get(b);
      if (!ix) { const i0 = alloc(P.q, null), i1 = alloc(P.q, null); if (i0 < 0 || i1 < 0) continue; ix = [i0, i1]; flyIdx.set(b, ix); setUV(P.q, i0, TILE.white); setCol(P.q, i0, '#141418'); setUV(P.q, i1, TILE.white); setCol(P.q, i1, '#c9d6ee'); }
      tq.identity(); tv.set(f.x, -f.y, f.z); ts.set(7, 5, 1); MI.compose(tv, tq, ts); P.q.m.setMatrixAt(ix[0], MI);
      const fl = f.ph === 'in' ? .3 + .7 * Math.abs(Math.sin(t3 * 90)) : .4;
      tv.set(f.x, -f.y + 3, f.z - .5); ts.set(12, 4 * fl, 1); MI.compose(tv, tq, ts); P.q.m.setMatrixAt(ix[1], MI);
      P.q.dirtyM = true;
    }
    // осколки
    const alive = ALIVE; alive.clear();
    for (const p of SH) {
      alive.add(p);
      let i = shIdx.get(p);
      if (i === undefined) { i = alloc(P.q, null); if (i < 0) continue; shIdx.set(p, i); setUV(P.q, i, TILE.white); setCol(P.q, i, p.col || '#dddddd', p.glass ? 1.1 : .9); }
      const life = 14, f = p.t > life - 1.5 ? Math.max(.001, (life - p.t) / 1.5) : 1;
      te.set(p.rx * Math.PI / 180, 0, -p.a); tq.setFromEuler(te); tv.set(p.x, -(p.y - p.h / 2), p.z); ts.set(p.w * f, p.h * f, 1);
      MI.compose(tv, tq, ts); P.q.m.setMatrixAt(i, MI); P.q.dirtyM = true;
    }
    for (const [p, i] of shIdx) if (!alive.has(p)) { release(P.q, i); shIdx.delete(p); }
    for (const p of Object.values(P)) {
      if (p.dirtyM) { p.m.instanceMatrix.needsUpdate = true; p.dirtyM = false; }
      if (p.dirtyC && p.m.instanceColor) { p.m.instanceColor.needsUpdate = true; p.dirtyC = false; }
      if (p.dirtyU) { p.m.geometry.attributes.uvR.needsUpdate = true; p.dirtyU = false; }
    }
    if (texDirty) { tex.needsUpdate = true; texDirty = false; }
  }
  const unFrame = R.onFrame(fr => { if (G3) sync(fr); });

  // правый клик и колесо по 3D-предметам (DOM спрятан, события приходят на сцену)
  const view = C.root && C.root.querySelector('.rm-view');
  const pickB = e => { const h = R.hitAt(e.clientX, e.clientY); if (!h || !h.hit) return null; for (const k of ['q', 'c', 'b']) if (h.hit.object === P[k].m) return P[k].owner[h.hit.instanceId] || null; return null; };
  // CSS-слои уголка (зоны полок, стена, альбомы) лежат поверх canvas и ловят события раньше Room3D.
  // Предметы стоят перед альбомами, поэтому если луч попал в предмет — событие наше,
  // кроме кота, проигрывателя и интерфейса (панели, кнопки).
  const NOT = '.rm-cat,.rm-pl,.rm-bar,.rm-pan,.rm-tip,button,input,select,textarea,a';
  const pickE = e => { const t = e.target; if (t && t.closest && t.closest(NOT)) return null; const b = pickB(e); return b && b.def && !drag ? b : null; };
  const onDown3 = e => { if (e.button !== 0) return; const b = pickE(e); if (b) grab(b, e); };
  const onCtx3 = e => { const b = pickE(e); if (b) { e.preventDefault(); e.stopPropagation(); nextVariant(b); } };
  const onWheel3 = e => { const b = drag ? drag.b : pickE(e); if (b) wheelOn(b, e); };
  if (view) { view.addEventListener('pointerdown', onDown3, true); view.addEventListener('contextmenu', onCtx3, true); view.addEventListener('wheel', onWheel3, { capture: true, passive: false }); }

  // вода бонгов: отдельный прозрачный квадрат с canvas-текстурой поверх стекла (рисует ui.js waterDraw)
  const MWW = new T.Matrix4(), MSW = new T.Matrix4();
  function water(b, w, x, y, a) {
    if (!w) return;
    if (!w.mesh) { w.tex = R.texCanvas(w.cv); w.mesh = new T.Mesh(qGeo, new T.MeshBasicMaterial({ map: w.tex, transparent: true, depthWrite: false })); w.mesh.matrixAutoUpdate = false; w.mesh.renderOrder = 3; w.mesh.frustumCulled = false; R.add(w.mesh); }
    w.mesh.visible = !!b.g3;
    MWW.makeRotationZ(-a).setPosition(x, -y, b.z + 1.2); MWW.multiply(MSW.makeScale(b.def.w, b.def.h, 1));
    w.mesh.matrix.copy(MWW); w.mesh.matrixWorldNeedsUpdate = true;
  }
  function waterOff(w) { if (w && w.mesh) { try { R.remove(w.mesh); w.mesh.material.dispose(); w.tex.dispose(); } catch (e) {} w.mesh = null; w.tex = null; } }
  return {
    R, root: C.root, meshes, tex, P, tiles, pickAt: (x, y) => pickB({ clientX: x, clientY: y }), water(b, w, x, y, a) { if (!w) waterOff(b.wt); else water(b, w, x, y, a); }, waterOff,
    stats: () => ({ calls: meshes.length, quads: P.q.top - P.q.free.length, cyl: P.c.top - P.c.free.length, box: P.b.top - P.b.free.length, glow: P.g.top - P.g.free.length, tiles: tiles.size, shards: shIdx.size }),
    dispose() { unFrame(); if (view) { view.removeEventListener('pointerdown', onDown3, true); view.removeEventListener('contextmenu', onCtx3, true); view.removeEventListener('wheel', onWheel3, { capture: true }); } }
  };
}

RoomItems.g3 = () => G3 ? G3.stats() : null;
if (C && window.Room3D && Room3D.ready) g3Init(Room3D);
})();
