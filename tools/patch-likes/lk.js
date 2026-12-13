/* ---------- «Любимые треки» и умный рандом (lk-js) ----------
   Любимые = треки с ♥ (favs на ПК). Добавлять можно пачкой: альбом, исполнитель, плейлист,
   целая папка (с привязкой: новые треки из неё тоже станут любимыми).
   Умный рандом: порядок от ПК (/api/smartshuffle) — без одного исполнителя/альбома подряд,
   с учётом ♥ и прослушиваний, плюс похожие треки из библиотеки (помечены ✦).
   Без связи с ПК — тот же порядок, но без подмешивания. */
(function () {
  if (window.LK) return;
  const LK = window.LK = {};
  const mobUI = () => document.documentElement.classList.contains('mob');
  const trk = n => plural(n, 'трек', 'трека', 'треков');
  const T = (s, ...a) => typeof tl === 'function' ? tl(s, ...a) : s.replace(/\{(\d)\}/g, (m, i) => a[i]);
  const say = (text, undo) => typeof mrgToast === 'function' ? mrgToast(text, undo) : toast(text);
  let smartOn = false; try { smartOn = localStorage.getItem('lkSmart') === '1'; } catch (e) {}
  let cur = null;      // { added:Set } — последняя раскладка умного рандома
  let inside = false;  // наш собственный вызов playList
  let dirs = null;     // папки в любимых (с ПК)

  /* ---------- умный рандом ---------- */
  function weight(t) {
    let w = 1;
    if (t.fav) w += .6;
    w += Math.min(.6, Math.log1p(t.plays || 0) * .15);
    w -= Math.min(.6, (t.skips || 0) / ((t.plays || 0) + (t.skips || 0) + 1) * .8);
    if (t.last && Date.now() / 1000 - t.last < 7200) w *= .4;
    return Math.max(.15, w);
  }
  const akey = t => (typeof mainArt === 'function' ? mainArt(t.artist || '') : (t.artist || '')).toLowerCase();
  function declump(arr) {
    const pool = arr.slice(), out = [], left = new Map();
    pool.forEach(t => left.set(akey(t), (left.get(akey(t)) || 0) + 1));
    while (pool.length) {
      let best = 0, bs = -1, must = '';
      const last = out.length ? akey(out[out.length - 1]) : null;
      // исполнитель, которого больше половины оставшегося, ставим при каждой возможности
      left.forEach((n, a) => { if (n * 2 >= pool.length + 1 && a !== last) must = a; });
      const look = must ? pool.length : Math.min(60, pool.length);
      for (let i = 0; i < look; i++) {
        const t = pool[i], n = out.length;
        if (must) { if (akey(t) === must) { best = i; break; } continue; }
        let s = 3;
        if (n) {
          if (akey(out[n - 1]) === akey(t)) s = 0;
          else if ((out[n - 1].album || '') === (t.album || '') && t.album) s = 1;
          else if (n > 1 && akey(out[n - 2]) === akey(t)) s = 2;
        }
        if (s > bs) { best = i; bs = s; if (s === 3) break; }
      }
      const t = pool.splice(best, 1)[0];
      left.set(akey(t), left.get(akey(t)) - 1);
      out.push(t);
    }
    return out;
  }
  // Раскладка без ПК (и как запасной вариант).
  function local(ids, first) {
    const seen = new Set();
    const list = [];
    let f = null;
    ids.forEach(id => { const t = byId[id]; if (!t || seen.has(id)) return; seen.add(id); if (id === first) f = t; else list.push(t); });
    const key = new Map(list.map(t => [t, Math.pow(Math.random(), 1 / weight(t))]));
    list.sort((a, b) => key.get(b) - key.get(a));
    if (f) list.unshift(f);
    const out = declump(list);
    if (f && out[0] !== f) { out.splice(out.indexOf(f), 1); out.unshift(f); }
    return out.map(t => t.id);
  }
  LK.local = local;
  // Порядок для умного рандома: Promise<ids>. Запоминает подмешанные треки.
  LK.order = async function (ids, first) {
    ids = (ids || []).filter(id => byId[id]);
    let out = null, added = [];
    const canAdd = !offline && !(typeof onlyDl !== 'undefined' && onlyDl) && !(NATIVE && !BASE);
    if (canAdd && ids.length > 1) {
      try {
        const r = await api('/api/smartshuffle', { method: 'POST', body: JSON.stringify({ ids, first: first || '', add: true }) });
        if (r && Array.isArray(r.ids) && r.ids.length) {
          out = r.ids.filter(id => byId[id]);
          added = (r.added || []).filter(id => byId[id]);
          if (out.length < ids.length * .9) out = null; // что-то пошло не так — раскладываем сами
        }
      } catch (e) {}
    }
    if (!out) { out = local(ids, first); added = []; }
    cur = { added: new Set(added) };
    if (added.length) toast(T('Умный рандом: {0} и ещё {1} похожих ✦', trk(ids.length), added.length));
    paint();
    return out;
  };
  LK.smart = () => smartOn;
  LK.setSmart = on => { smartOn = !!on; try { localStorage.setItem('lkSmart', on ? '1' : ''); } catch (e) {} paint(); };
  LK.isAdded = id => !!(cur && cur.added.has(id));
  // Кнопка перемешивания на телефоне: выкл → перемешать → умный рандом → выкл.
  LK.cycle = function (shuf, set) {
    if (!shuf) { LK.setSmart(false); return set(true); }
    if (!smartOn) { LK.setSmart(true); return set(true); }
    LK.setSmart(false); return set(false);
  };
  // ПК: «✦ Умный рандом» у списка.
  LK.play = async function (ids, first) {
    if (!ids || !ids.length) return;
    const arr = await LK.order(ids, first);
    const keep = cur;
    inside = true;
    try { playList(arr, 0); } finally { inside = false; }
    cur = keep; paint();
  };
  if (typeof playList === 'function') {
    const p0 = playList;
    playList = function () { if (!inside) { cur = null; } return p0.apply(this, arguments); };
  }
  function paint() {
    document.documentElement.classList.toggle('lk-smart', smartOn);
    if (window.MOB && MOB.state) { const sh = !!MOB.state().shuf; document.querySelectorAll('[data-mshuf], .m-fshuf').forEach(b => b.classList.toggle('on', sh)); }
    const id = st && st.id, add = !!(id && LK.isAdded(id));
    document.querySelectorAll('#ptitle, .m-mt, .m-ft').forEach(el => {
      el.classList.toggle('lk-add', add);
      if (add) el.title = T('Добавлено умным рандомом: похоже на остальные треки'); else if (el.title) el.removeAttribute('title');
    });
  }
  LK.paint = paint;
  setInterval(paint, 800);

  /* ---------- любимые пачкой ---------- */
  async function bulk(ids, on) {
    ids = ids.filter(id => byId[id]);
    const ch = ids.filter(id => !!byId[id].fav !== on);
    if (!ch.length) return 0;
    if (offline) { toast('Нет связи с ПК.'); return -1; }
    ch.forEach(id => { byId[id].fav = on; if (on) favTimes[id] = Date.now() / 1000; else delete favTimes[id]; });
    let ok = true;
    try { const r = await api('/api/favs/bulk', { method: 'POST', body: JSON.stringify({ ids: ch, on }) }); if (!r || r.error) ok = false; }
    catch (e) { ok = false; }
    if (!ok) { ch.forEach(id => { byId[id].fav = !on; }); toast('Не получилось: нет связи с ПК.'); return -1; }
    try { store.set('tracks', allTracks); } catch (e) {}
    if (typeof loadFavTimes === 'function') loadFavTimes();
    refresh();
    return ch.length;
  }
  LK.bulk = bulk;
  function refresh() {
    document.querySelectorAll('[data-fav]').forEach(b => { const t = byId[b.dataset.fav]; if (!t) return; b.classList.toggle('on', !!t.fav); if (b.textContent === '♥' || b.textContent === '♡') b.textContent = t.fav ? '♥' : '♡'; });
    if (typeof paintPlayerFav === 'function') paintPlayerFav();
    const y = window.scrollY;
    if (['favs', 'all', 'pl', 'home', 'mlib'].includes(view)) { render(); window.scrollTo(0, y); }
  }
  // Добавить / убрать группу целиком (с отменой).
  async function toggleGroup(ids, name) {
    ids = ids.filter(id => byId[id]);
    if (!ids.length) return;
    const all = ids.every(id => byId[id].fav);
    if (all) {
      const n = await bulk(ids, false);
      if (n > 0) say(T('Убрано из любимых: {0}', trk(n)), () => bulk(ids, true));
    } else {
      const was = ids.filter(id => !byId[id].fav);
      const n = await bulk(ids, true);
      if (n > 0) say(name ? T('«{0}» в любимых: +{1}', name, trk(n)) : T('В любимых: +{0}', trk(n)), () => bulk(was, false));
    }
  }
  LK.toggleGroup = toggleGroup;

  /* ---------- папки ---------- */
  async function loadDirs() {
    if (offline) return;
    try { const r = await api('/api/favdirs'); dirs = Array.isArray(r) ? r : []; } catch (e) { dirs = dirs || []; }
    if (view === 'favs') { const y = window.scrollY; render(); window.scrollTo(0, y); }
  }
  LK.dirs = () => dirs;
  async function addDir(body) {
    if (offline) return toast('Нет связи с ПК.');
    let r;
    try { r = await api('/api/favdirs', { method: 'POST', body: JSON.stringify(Object.assign({ op: 'add', link: true }, body)) }); }
    catch (e) { return toast('Сервер не отвечает.'); }
    if (!r || r.error) return toast(r && r.error === 'в этой папке нет треков из библиотеки'
      ? T('В этой папке нет треков из библиотеки.') : T('Не получилось: {0}', (r && r.error) || '?'));
    return afterAdd(r);
  }
  async function afterAdd(r, main) {
    if (main) {
      toast(T('Папка любимой музыки: {0}. Ищу в ней музыку…', r.name));
      for (let k = 0; k < 6; k++) { await new Promise(res => setTimeout(res, 1500)); try { await load(); } catch (e) {} }
      return reloadFavs();
    }
    const undo = async () => { await api('/api/favdirs', { method: 'POST', body: JSON.stringify({ op: 'remove', dir: r.dir, unfav: true }) }).catch(() => {}); await reloadFavs(); };
    if (r.pending) {
      // папки не было в библиотеке: ПК добавил её и ищет в ней музыку — ждём обход
      toast(T('Папка «{0}» добавлена, ищу в ней музыку…', r.name));
      for (let k = 0; k < 40; k++) {
        await new Promise(res => setTimeout(res, 1500));
        try { if (typeof load === 'function') await load(); } catch (e) {}
        await loadDirs();
        const d = (dirs || []).find(x => x.dir === r.dir);
        if (!d) return; // убрали
        if (d.n > 0 && k >= 1) { await reloadFavs(); return say(T('Папка «{0}» в любимых: {1}. Новые треки из неё тоже попадут сюда.', r.name, trk(d.fav)), undo); }
      }
      return toast(T('В папке «{0}» не нашлось музыки.', r.name));
    }
    await reloadFavs();
    say(T('Папка «{0}» в любимых: {1}. Новые треки из неё тоже попадут сюда.', r.name, trk(r.total)),
      undo);
  }
  LK.addDir = addDir;
  async function removeDir(d) {
    let r;
    try { r = await api('/api/favdirs', { method: 'POST', body: JSON.stringify({ op: 'remove', dir: d.dir, unfav: true }) }); }
    catch (e) { return toast('Сервер не отвечает.'); }
    if (!r || r.error) return toast(T('Не получилось: {0}', (r && r.error) || '?'));
    const ids = r.ids || [];
    await reloadFavs();
    say(T('Папка «{0}» убрана из любимых: {1}', d.name, trk(ids.length)),
      async () => { await api('/api/favdirs', { method: 'POST', body: JSON.stringify({ op: 'add', dir: d.dir, link: d.link }) }).catch(() => {}); await reloadFavs(); });
  }
  // свежие ♥ с ПК (после операций с папками)
  async function reloadFavs() {
    try {
      const r = await api('/api/favs');
      const on = new Set((r || []).map(x => x.id));
      favTimes = Object.fromEntries((r || []).map(x => [x.id, x.t]));
      allTracks.forEach(t => { t.fav = on.has(t.id); });
      try { store.set('tracks', allTracks); } catch (e) {}
    } catch (e) {}
    await loadDirs();
    refresh();
  }
  LK.reload = reloadFavs;

  /* ---------- выбор папки: папки библиотеки + (на ПК) любая папка на диске ---------- */
  let cands = [], candQ = '';
  function closeChooser() { const d = document.getElementById('lkdlg'); if (d) d.remove(); if (mobUI() && window.MOB && MOB.closeSheet && document.querySelector('.m-sin .lk-ch')) MOB.closeSheet(); }
  function candRows() {
    const q = candQ.trim().toLowerCase();
    const arr = cands.map((c, i) => [c, i]).filter(([c]) => !q || c.rel.toLowerCase().includes(q));
    if (!arr.length) return `<p class="lk-chn">${T(cands.length ? 'Ничего не найдено.' : 'Папок с музыкой не найдено.')}</p>`;
    return arr.slice(0, 300).map(([c, i]) => `<button class="lk-chr" data-lkcand="${i}"><span class="lk-chi">📁</span><span class="lk-cht"><b>${esc(c.name)}</b><small>${esc(c.rel)} · ${esc(trk(c.n))}</small></span>${c.in ? '<em>♥</em>' : ''}</button>`).join('');
  }
  async function chooser() {
    if (offline) return toast('Нет связи с ПК.');
    try { cands = await api('/api/favdirs/cands'); if (!Array.isArray(cands)) cands = []; } catch (e) { return toast('Сервер не отвечает.'); }
    candQ = '';
    const html = `<div class="lk-ch"><h3>${T('Добавить папку в любимые')}</h3><p class="lk-chh">${T('Все треки папки станут любимыми, новые из неё тоже')}</p>
      <input class="lk-chq" type="search" placeholder="${esc(T('Найти папку'))}"><div class="lk-chl">${candRows()}</div>
      ${canPick() ? `<button class="lk-chpick" data-lkpick="1">＋ ${T('Другая папка на диске…')}</button>` : ''}</div>`;
    if (mobUI() && window.MOB && MOB.openSheet) return MOB.openSheet(html);
    closeChooser();
    const d = document.createElement('div'); d.id = 'lkdlg'; d.innerHTML = html;
    d.addEventListener('click', e => { if (e.target === d) closeChooser(); });
    document.body.appendChild(d);
    const i = d.querySelector('.lk-chq'); if (i) i.focus();
  }
  LK.chooser = chooser;
  // Системное окно выбора папки Windows (Проводник). as: 'add' — папку в любимые, 'main' — сменить папку любимой музыки.
  const sysPick = () => !NATIVE && !offline && !!(typeof info === 'object' && info && info.local && info.can_pick);
  async function pickSys(as) {
    toast(T('Открылось окно выбора папки. Если его не видно, посмотри на панели задач.'));
    let r;
    try {
      const c = new AbortController();
      r = await fetch(BASE + '/api/favdirs', { method: 'POST', body: JSON.stringify({ op: 'pick', as }), signal: c.signal }).then(x => x.json());
    } catch (e) { return toast('Сервер не отвечает.'); }
    const t = document.getElementById('toast'); if (t) t.style.display = 'none';
    if (!r || r.cancel) return;
    if (r.error) return toast(T('Не получилось: {0}', r.error));
    return afterAdd(r, as === 'main');
  }
  LK.pickSys = pickSys;
  document.addEventListener('input', e => {
    if (!e.target.classList || !e.target.classList.contains('lk-chq')) return;
    candQ = e.target.value; const l = e.target.parentNode.querySelector('.lk-chl'); if (l) l.innerHTML = candRows();
  });
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && document.getElementById('lkdlg')) closeChooser(); });

  /* ---------- страница «Любимые треки» на ПК (и в классическом виде телефона) ---------- */
  let find = '';
  const durOf = a => a.reduce((s, t) => s + (t.dur || 0), 0);
  const durTxt = s => s >= 3600 ? T('{0} ч {1} мин', Math.floor(s / 3600), Math.round(s % 3600 / 60)) : T('{0} мин', Math.max(1, Math.round(s / 60)));
  // «Папка любимой музыки» — настоящая папка на диске: всё, что в ней лежит, — в любимых
  function mainHtml(cls) {
    const m = (dirs || []).find(d => d.main);
    if (!m) return '';
    const pc = canPick();
    return `<div class="lk-main ${cls || ''}"><div class="lk-mic">📁</div><div class="lk-mt"><b>${T('Папка любимой музыки')}</b>
      <code title="${esc(m.dir)}">${esc(m.dir)}</code><small>${T('Всё, что лежит в этой папке, сразу в любимых. Кидай туда файлы. Треки, которым ставишь ♥, тоже попадают в этот раздел.')}</small></div>
      ${pc ? `<div class="lk-mb"><button class="sw on" data-lkmainopen="1">${T('Открыть папку')}</button><button class="sw" data-lkmainset="1">${T('Сменить…')}</button></div>` : ''}</div>`;
  }
  LK.mainHtml = mainHtml;
  function dirsHtml(cls) {
    if (!dirs || !dirs.filter(d => !d.main).length) return '';
    return `<div class="lk-dirs ${cls || ''}"><span class="lk-dl">${T('Папки')}</span>${dirs.map((d, i) => d.main ? '' :
      `<span class="lk-dir" title="${esc(d.dir)}${d.link ? '\n' + esc(T('Новые треки из этой папки сами попадают в любимые')) : ''}"><b>📁 ${esc(d.name)}</b><i>${d.fav}/${d.n}</i>${d.link ? '<em>⟳</em>' : ''}<button data-lkrmdir="${i}" aria-label="${esc(T('Убрать папку из любимых'))}" title="${esc(T('Убрать папку из любимых'))}">✕</button></span>`).join('')}</div>`;
  }
  LK.dirsHtml = dirsHtml;
  const canPick = () => !NATIVE && !offline && typeof pickDir === 'function';
  renderFavs = async function () {
    if (dirs === null) loadDirs();
    const all = tracks().filter(t => t.fav).sort((a, b) => (favTimes[b.id] || 0) - (favTimes[a.id] || 0));
    const q = find.trim().toLowerCase();
    const arr = q ? all.filter(t => (t.title + ' ' + t.artist + ' ' + (t.album || '')).toLowerCase().includes(q)) : all;
    const d = durOf(all);
    let h = `<div class="hero" style="--h:340"><div class="hcover favcov">♥</div><div class="htxt"><div class="hlabel">${T('Плейлист')}</div><div class="hname">${T('Любимые треки')}</div>
      <div class="hsub">${trk(all.length)}${d ? ' · ' + durTxt(d) : ''}</div></div></div>`;
    h += mainHtml();
    h += `<div class="bar acts">${all.length ? `<button class="bigplay" data-all="all" aria-label="Слушать">▶</button><button class="sw" id="shuffle">Перемешать</button>` : ''}
      ${all.length ? `<button class="sw" data-mix="favs">◉ ${T('Радио по любимым')}</button>` : ''}
      ${!offline ? `<button class="sw" data-lkadddir="1" title="${esc(T('Все треки папки станут любимыми, новые из неё тоже'))}">＋ ${T('Добавить папку…')}</button>` : ''}
      ${!offline && sysPick() ? `<button class="sw" data-lklib="1">${T('Из библиотеки…')}</button>` : ''}
      ${all.length > 8 ? `<input class="lk-find" type="search" placeholder="${esc(T('Найти в любимых'))}" value="${esc(find)}">` : ''}</div>`;
    h += dirsHtml();
    if (!all.length) h += `<div class="empty">${T('Пока пусто.')}<br>${T('Нажимай ♡ у треков, в меню ⋯ у альбома и исполнителя или добавь целую папку.')}</div>`;
    else if (!arr.length) { lists.all = []; h += `<div class="empty">${T('Ничего не найдено.')}</div>`; }
    else h += trackRows('all', arr);
    app.innerHTML = h;
  };
  document.addEventListener('input', e => {
    if (!e.target.classList || !e.target.classList.contains('lk-find')) return;
    find = e.target.value; shown = 300; render();
    const i = app.querySelector('.lk-find'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  });

  /* ---------- кнопки на страницах (ПК и телефон) ---------- */
  function groupIds() {
    if (view === 'pl' && window.PL && PL.cur && PL.find) { const p = PL.find(PL.cur()); return p ? { ids: PL.tracksOf(p).map(t => t.id), name: p.name } : null; }
    if (view !== 'all' || typeof navAlbum === 'undefined') return null;
    if (navAlbum !== null && navAlbum !== undefined) {
      if (!mobUI() && lists.all && lists.all.length) return { ids: lists.all.slice(), name: navAlbum };
      const rows = [...app.querySelectorAll('.m-tracks [data-id]')].map(r => r.dataset.id);
      if (rows.length) return { ids: rows, name: navAlbum };
      return { ids: tracks().filter(t => (t.album || NOALB) === navAlbum && (navArtist === null || t.artist === navArtist)).map(t => t.id), name: navAlbum };
    }
    if (navArtist !== null && navArtist !== undefined) {
      if (!mobUI() && lists.all && lists.all.length) return { ids: lists.all.slice(), name: navArtist };
      return { ids: tracks().filter(t => t.artist === navArtist).map(t => t.id), name: navArtist };
    }
    return null;
  }
  LK.groupIds = groupIds;
  function decorate() {
    if (!app) return;
    // ♥ для альбома, исполнителя, плейлиста
    const g = offline ? null : groupIds();
    if (g && g.ids.length) {
      const all = g.ids.every(id => byId[id] && byId[id].fav);
      const label = all ? T('Убрать из любимых') : T('Все треки в любимые');
      if (mobUI()) {
        const a = app.querySelector('.m-acts');
        if (a) {
          let b = a.querySelector('.lk-gfav');
          if (!b) { b = document.createElement('button'); b.className = 'm-ib lk-gfav'; b.dataset.lkgrp = '1'; const sp = a.querySelector('.m-sp'); a.insertBefore(b, sp || null); }
          const ic = (window.MOB && MOB.I) ? MOB.I(all ? 'heartF' : 'heart') : (all ? '♥' : '♡');
          if (b.dataset.st !== String(all)) { b.innerHTML = ic; b.dataset.st = String(all); }
          b.classList.toggle('on', all); b.setAttribute('aria-label', label);
        }
      } else {
        const a = app.querySelector('.bar.acts');
        if (a) {
          let b = a.querySelector('.lk-gfav');
          if (!b) { b = document.createElement('button'); b.className = 'sw lk-gfav'; b.dataset.lkgrp = '1'; a.appendChild(b); }
          const txt = (all ? '♥ ' : '♡ ') + (all ? T('В любимых') : T('В любимые'));
          if (b.textContent !== txt) b.textContent = txt;
          b.classList.toggle('on', all); b.title = label;
        }
      }
    }
    // ✦ Умный рандом рядом с «Перемешать» (ПК и классический вид)
    if (!mobUI()) {
      const s = app.querySelector('#shuffle');
      if (s && !app.querySelector('[data-lksmart]')) s.insertAdjacentHTML('afterend', `<button class="sw lk-smartb" data-lksmart="1" title="${esc(T('Без повторов и без одного исполнителя подряд, с учётом ♥ и прослушиваний, плюс похожие треки из библиотеки (✦)'))}">✦ ${T('Умный рандом')}</button>`);
      // «Музыка»: добавить папку в любимые прямо отсюда
      if (view === 'all' && navAlbum === null && navArtist === null && !offline && !app.querySelector('.lk-musadd')) {
        const h1 = app.querySelector('h1');
        if (h1) h1.insertAdjacentHTML('afterend', `<div class="bar lk-musbar"><button class="sw lk-musadd" data-lkadddir="1" title="${esc(T('Все треки папки станут любимыми, новые из неё тоже'))}">♥ ${T('Папку в любимые…')}</button></div>`);
      }
      // плашка «Любимые треки» первой на главной
      if (view === 'home') {
        const q = app.querySelector('.quick');
        if (q && !q.querySelector('.lk-q')) {
          const n = tracks().filter(t => t.fav).length;
          if (n && q.children.length >= 8) q.lastElementChild.remove(); // сетка остаётся ровной
          if (n) q.insertAdjacentHTML('afterbegin', `<div class="row gc lk-q" data-lkopen="1"><div class="tile favcov lk-qc">♥</div><div class="meta"><div class="t">${T('Любимые треки')}</div><div class="a">${trk(n)}</div></div><button class="cplay" data-lkqplay="1" aria-label="Слушать">▶</button></div>`);
        }
      }
    } else if (view === 'favs') {
      // телефон: папки под кнопками
      if (dirs === null) loadDirs();
      const a = app.querySelector('.m-acts');
      if (!offline && !app.querySelector('[data-lkadddir]')) {
        const btn = `<button class="m-pill m-pillsm lk-addp" data-lkadddir="1">＋ ${T('Папка')}</button>`;
        if (a) { const sp = a.querySelector('.m-sp'); if (sp) sp.insertAdjacentHTML('beforebegin', btn); else a.insertAdjacentHTML('beforeend', btn); }
        else { const em = app.querySelector('.m-empty'); if (em) em.insertAdjacentHTML('beforebegin', `<div class="lk-addw">${btn}</div>`); }
      }
      if (dirs && dirs.length && !app.querySelector('.lk-main, .lk-dirs')) {
        const at = a || app.querySelector('.lk-addw');
        if (at) at.insertAdjacentHTML('afterend', mainHtml('m') + dirsHtml('m'));
      }
    }
    paint();
  }
  LK.decorate = decorate;
  let pend = false;
  const sched = () => { if (pend) return; pend = true; Promise.resolve().then(() => { pend = false; try { decorate(); } catch (e) {} }); };
  if (typeof app !== 'undefined' && app) new MutationObserver(sched).observe(app, { childList: true });
  sched();

  // «Любимые треки» первой строкой в списке слева (над плейлистами)
  if (typeof renderSide === 'function') {
    const side0 = renderSide;
    renderSide = function () {
      const r = side0.apply(this, arguments);
      const el = document.getElementById('sidelib');
      if (el && !mobUI() && !el.querySelector('.lk-side')) {
        const n = tracks().filter(t => t.fav).length;
        const head = el.querySelector('.plside');
        const html = `<button class="lk-side${view === 'favs' ? ' on' : ''}" data-lkopen="1"><span class="stile favcov lk-stile">♥</span><span><b>${T('Любимые треки')}</b><i>${trk(n)}</i></span></button>`;
        if (head) head.insertAdjacentHTML('afterend', html); else el.insertAdjacentHTML('afterbegin', html);
      }
      return r;
    };
    try { renderSide(); } catch (e) {}
  }

  // пункт «Папку трека в любимые» в меню трека (ПК: #plmenu, телефон: нижний лист)
  new MutationObserver(() => {
    const m = document.getElementById('plmenu');
    if (m && !m.querySelector('[data-lkdir]') && !offline) {
      const t = m.querySelector('[data-tid]');
      const sep = m.querySelector('.plsep');
      if (t && sep) sep.insertAdjacentHTML('afterend', `<button data-lkdir="${t.dataset.tid}">📁 ${T('Всю папку трека в любимые')}</button>`);
    }
    const s = document.querySelector('.m-sin');
    if (s && !offline && !s.querySelector('[data-lkdir]')) {
      const f = s.querySelector('[data-ms="fav"]');
      if (f) f.insertAdjacentHTML('afterend', `<button class="m-sit" data-lkdir="${f.dataset.id}"><svg class="mi" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2h8.4A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/><path d="M12 11.2c.9-1.1 2.9-.8 2.9.9 0 1.5-2.9 3.2-2.9 3.2s-2.9-1.7-2.9-3.2c0-1.7 2-2 2.9-.9z"/></svg><span>${T('Всю папку трека в любимые')}</span></button>`);
    }
  }).observe(document.body, { childList: true, subtree: true });

  // ⋯ у карточки альбома/исполнителя (ПК): «В любимые»
  if (typeof mrgMenu === 'function') {
    const m0 = mrgMenu;
    mrgMenu = function () {
      const r = m0.apply(this, arguments);
      const m = document.getElementById('mrgmenu');
      if (m && typeof mrgMenuG !== 'undefined' && mrgMenuG) {
        const g = mrgMenuG, all = g.items.length && g.items.every(t => t.fav);
        m.querySelector('.mh').insertAdjacentHTML('afterend', `<button data-lkmm="1">${all ? '♥ ' + T('Убрать из любимых') : '♡ ' + T('Все треки в любимые')}</button>`);
        m._lkg = g;
      }
      return r;
    };
  }

  /* ---------- нажатия ---------- */
  document.addEventListener('click', e => {
    const c = s => e.target.closest(s);
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    let b;
    if ((b = c('[data-lkgrp]'))) { stop(); const g = groupIds(); return g && toggleGroup(g.ids, g.name); }
    if ((b = c('[data-lkmm]'))) { stop(); const m = document.getElementById('mrgmenu'), g = m && m._lkg; if (typeof mrgMenuClose === 'function') mrgMenuClose(); return g && toggleGroup(g.items.map(t => t.id), g.name); }
    if ((b = c('[data-lksmart]'))) { stop(); return LK.play((lists.all || []).slice()); }
    if ((b = c('[data-lkadddir]'))) { stop(); return sysPick() ? pickSys('add') : chooser(); }
    if ((b = c('[data-lklib]'))) { stop(); return chooser(); }
    if ((b = c('[data-lkcand]'))) { stop(); const x = cands[+b.dataset.lkcand]; closeChooser(); return x && addDir({ dir: x.dir }); }
    if ((b = c('[data-lkpick]'))) {
      stop(); closeChooser();
      if (sysPick()) return pickSys('add');
      return pickDir(T('Папка в любимые'), '').then(d => { if (d) addDir({ dir: d }); });
    }
    if ((b = c('[data-lkdir]'))) {
      stop(); const id = b.dataset.lkdir;
      const m = document.getElementById('plmenu'); if (m) m.remove();
      if (window.MOB && MOB.closeSheet && c('.m-sin')) MOB.closeSheet();
      return addDir({ track: id });
    }
    if ((b = c('[data-lkmainopen]'))) {
      stop(); const m = (dirs || []).find(d => d.main); if (!m) return;
      return api('/api/favdirs', { method: 'POST', body: JSON.stringify({ op: 'open', dir: m.dir }) })
        .then(r => { if (r && r.error) toast(T('Не получилось: {0}', r.error)); }).catch(() => toast('Сервер не отвечает.'));
    }
    if ((b = c('[data-lkmainset]'))) {
      stop(); if (sysPick()) return pickSys('main');
      const m = (dirs || []).find(d => d.main);
      return pickDir(T('Папка любимой музыки'), m ? m.dir : '').then(async d => {
        if (!d) return;
        let r; try { r = await api('/api/favdirs', { method: 'POST', body: JSON.stringify({ op: 'main', dir: d }) }); } catch (e) { return toast('Сервер не отвечает.'); }
        if (!r || r.error) return toast(T('Не получилось: {0}', (r && r.error) || '?'));
        toast(T('Папка любимой музыки: {0}. Ищу в ней музыку…', r.name));
        for (let k = 0; k < 6; k++) { await new Promise(res => setTimeout(res, 1500)); try { await load(); } catch (e) {} }
        await reloadFavs();
      });
    }
    if ((b = c('[data-lkrmdir]'))) { stop(); const d = dirs && dirs[+b.dataset.lkrmdir]; return d && removeDir(d); }
    if ((b = c('[data-lkqplay]'))) { stop(); const ids = tracks().filter(t => t.fav).sort((a, x) => (favTimes[x.id] || 0) - (favTimes[a.id] || 0)).map(t => t.id); return playList(ids, 0); }
    if ((b = c('[data-lkopen]'))) { stop(); setView('favs'); window.scrollTo(0, 0); return render(); }
  }, true);

  if (view === 'favs') render();
})();
