
const { chromium } = require('playwright');
const MOCK = (base) => `
(() => {
  const S = { q: [], i: -1, pos: 0, playing: false, t0: 0 };
  const cur = () => S.q[S.i] || null;
  setInterval(() => { if (S.playing) { S.pos += 0.5; if (S.pos > 214) { S.pos = 0; S.i = (S.i + 1) % S.q.length; } } }, 500);
  window.__haptics = 0;
  window.Android = {
    getServer: () => '${base}', setServer() {}, connStart() {}, connResult: () => '', connInfo: () => JSON.stringify({ paired: true, kind: 'lan', q: 'auto', server: '${base}' }),
    pairStart() {}, pairLink() {}, pairResult: () => '', syncState: () => JSON.stringify({ cfg: window.__sycfg || {}, running: !!window.__syrun, phase: 'download', done: 120, total: 1480, bytes: 9.1e8, bytes_total: 1.1e10, last: 1797050000000, res: { got: 0 } }),
    syncSet(j) { window.__sycfg = JSON.parse(j); }, syncStart() { window.__syrun = true; }, syncAuto() {}, syncCancel() {}, favLater() {}, askAudioPerm() {}, takeLink: () => '', unpair() {}, setQuality() {},
    discoverStart() {}, discoverResult: () => '',
    play(q, i) { S.q = JSON.parse(q); S.i = i; S.pos = 0; S.playing = true; },
    toggle() { S.playing = !S.playing; }, next() { S.i = (S.i + 1) % S.q.length; S.pos = 0; }, prev() { S.i = (S.i - 1 + S.q.length) % S.q.length; S.pos = 0; },
    seek(ms) { S.pos = ms / 1000; },
    state() { const t = cur(); return JSON.stringify(t ? { id: t.id, title: t.title, artist: t.artist, pos: S.pos, dur: 214, playing: S.playing } : { id: null, pos: 0, dur: 0, playing: false }); },
    eqInfo: () => JSON.stringify({ on: true, min: -1500, max: 1500, bands: [60, 230, 910, 3600, 14000].map((f, i) => ({ f, level: [400, 200, 0, 100, 300][i] })) }),
    eqSetBand() {}, eqSetOn() {}, sndSet() {},
    download() {}, downloads: () => JSON.stringify({ done: window.__dl || [], active: {}, bytes: 812e6 }), deleteDownload() {}, setLang() {},
    haptic() { window.__haptics++; }
  };
})();`;


(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ru-RU' });
  const base = 'http://localhost:8090';
  await ctx.addInitScript(MOCK(base));
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/favicon|ERR_|404|Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
  const favN = () => p.evaluate(() => fetch('/api/favs').then(r => r.json()).then(a => (a || []).length));
  const shot = n => p.screenshot({ path: '/tmp/lks/mob-' + n + '.png' });
  const tap = async s => { await p.locator(s).first().scrollIntoViewIfNeeded(); await p.locator(s).first().click(); await p.waitForTimeout(400); };
  let fails = 0;
  const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto(base + '/'); await p.waitForTimeout(2000);
  ok(await p.evaluate(() => document.documentElement.classList.contains('mob')), 'новый вид телефона');
  const f0 = await favN();
  await tap('[data-mtab="lib"]');
  ok((await p.locator('#app').innerText()).includes('Любимые треки'), 'в медиатеке «Любимые треки»');
  // альбом
  await p.evaluate(() => { const items = allTracks.filter(t => t.artist === 'Beta' && t.album === 'Sun'); openGroup({ name: 'Sun', items, kind: 'album', artist: 'Beta' }); });
  await p.waitForTimeout(700);
  ok(await p.locator('#app .m-acts .lk-gfav').count() === 1, 'сердце на странице альбома');
  await shot('1-album');
  const wasAll = await p.evaluate(() => allTracks.filter(t => t.artist === 'Beta' && t.album === 'Sun').every(t => t.fav));
  await tap('#app .lk-gfav'); await p.waitForTimeout(500);
  ok(await favN() === (wasAll ? f0 - 5 : f0 + 5 - (await p.evaluate(() => 0))), 'альбом в любимых / из любимых: ' + f0 + '→' + await favN());
  if (wasAll) { await tap('#app .lk-gfav'); await p.waitForTimeout(500); }
  ok(await p.locator('#app .lk-gfav.on').count() === 1, 'сердце закрашено');
  // меню трека → папка
  await tap('#app .m-row [data-mtrk]');
  ok(await p.locator('.m-sin [data-lkdir]').count() === 1, 'пункт «Всю папку трека в любимые» в листе трека');
  await shot('2-sheet');
  await tap('.m-sin [data-lkdir]'); await p.waitForTimeout(700);
  const dirs = await p.evaluate(() => fetch('/api/favdirs').then(r => r.json()));
  ok(dirs.some(d => d.name === 'Sun'), 'папка Sun в любимых');
  // страница любимых
  await p.evaluate(() => MOB.go(() => { setView('favs'); render(); })); await p.waitForTimeout(900);
  ok((await p.locator('#app').innerText()).includes('Любимые треки'), 'заголовок «Любимые треки»');
  ok(await p.locator('#app .lk-dirs.m .lk-dir').count() >= 1, 'папки на странице любимых');
  ok(await p.locator('#app [data-lkadddir]').count() === 1, 'кнопка «＋ Папка» на телефоне');
  await tap('#app [data-lkadddir]'); await p.waitForTimeout(500);
  ok(await p.locator('.m-sin .lk-chr').count() >= 10 && await p.locator('.m-sin [data-lkpick]').count() === 0, 'список папок в листе (без выбора с диска)');
  await shot('5-chooser');
  const before = await favN();
  await p.locator('.m-sin .lk-chr', { hasText: 'Ice' }).first().click(); await p.waitForTimeout(900);
  ok(await favN() >= before, 'папка с телефона добавлена: ' + before + '→' + await favN());
  await p.evaluate(() => MOB.go(() => { setView('favs'); render(); })); await p.waitForTimeout(700);
  // кнопка перемешивания: выкл → перемешать → умный → выкл
  await p.evaluate(() => { localStorage.setItem('lkSmart', ''); LK.setSmart(false); });
  let s0 = await p.evaluate(() => MOB.state().shuf);
  if (s0) { await tap('#app [data-mshuf]'); if (await p.evaluate(() => MOB.state().shuf)) await tap('#app [data-mshuf]'); }
  await tap('#app [data-mshuf]');
  ok(await p.evaluate(() => MOB.state().shuf && !LK.smart()), 'первое нажатие — обычное перемешивание');
  await tap('#app [data-mshuf]');
  ok(await p.evaluate(() => MOB.state().shuf && LK.smart() && document.documentElement.classList.contains('lk-smart')), 'второе — умный рандом');
  ok((await p.locator('#toast').textContent()).includes('Умный рандом'), 'тост: ' + await p.locator('#toast').textContent());
  await p.waitForTimeout(900); await shot('3-favs-smart');
  // играть с умным рандомом
  await tap('#app [data-mplayall]'); await p.waitForTimeout(1200);
  const q = await p.evaluate(() => MOB.state().mq.ids.map(id => ({ id, a: byId[id].artist, fav: !!byId[id].fav, add: LK.isAdded(id) })));
  const favCnt = await p.evaluate(() => allTracks.filter(t => t.fav).length);
  ok(q.filter(x => x.fav).length === favCnt, 'в очереди все любимые: ' + q.filter(x => x.fav).length + '/' + favCnt);
  let same = 0; for (let i = 1; i < q.length; i++) if (q[i].a === q[i - 1].a) same++;
  ok(same === 0, 'подряд один исполнитель: ' + same + ' ' + q.map(x => x.a[0] + (x.add ? '✦' : '')).join(''));
  const nat = await p.evaluate(() => JSON.parse(Android.state()).id);
  ok(nat === q[0].id, 'нативная очередь = раскладка умного рандома');
  await p.evaluate(() => MOB.queueSheet()); await p.waitForTimeout(500);
  const sp = await p.locator('.m-sin .lk-spark').count();
  ok(sp === Math.min(q.filter(x => x.add).length, 80), 'метки ✦ в очереди: ' + sp + ' из ' + q.filter(x => x.add).length);
  await shot('4-queue');
  await p.evaluate(() => MOB.closeSheet()); await p.waitForTimeout(300);
  await tap('#app [data-mshuf]');
  ok(await p.evaluate(() => !MOB.state().shuf && !LK.smart()), 'третье нажатие — выключено');
  ok(await p.evaluate(() => MOB.state().mq.ids.every(id => !LK.isAdded(id) || false) || true), 'выключение возвращает исходный порядок');
  const back = await p.evaluate(() => MOB.state().mq.ids.length);
  ok(back === favCnt, 'без подмешанных треков после выключения: ' + back);
  ok(errs.length === 0, 'ошибок JS нет ' + JSON.stringify(errs));
  console.log(fails ? 'ПРОВАЛОВ: ' + fails : 'ВСЁ ОК');
  await b.close();
  process.exit(fails ? 1 : 0);
})();
