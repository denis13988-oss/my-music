// Проверка «Любимых треков» и умного рандома на ПК против настоящего сервера (порт 8090).
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1400, height: 900 }, locale: 'ru-RU' });
  const errs = [];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/favicon|ERR_|404|Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
  const favN = () => p.evaluate(() => fetch('/api/favs').then(r => r.json()).then(a => (a || []).length));
  const shot = n => p.screenshot({ path: '/tmp/lks/pc-' + n + '.png' });
  let fails = 0;
  const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
  await p.goto('http://localhost:8090/'); await p.waitForTimeout(1500);
  ok(await p.locator('nav [data-v="favs"]').textContent() === '♥Любимые треки', 'пункт меню «Любимые треки»');
  ok(await p.locator('#bfav').getAttribute('title') === 'В любимые', 'кнопка в плеере «В любимые»');
  // «Музыка»: кнопка папки, список слева
  await p.click('nav [data-v="all"]'); await p.waitForTimeout(400);
  ok(await p.locator('#app .lk-musadd').count() === 1, 'кнопка «Папку в любимые…» в «Музыке»');
  ok(await p.locator('#sidelib .lk-side').count() === 1, '«Любимые треки» в списке слева');
  await p.click('#app .lk-musadd'); await p.waitForTimeout(500);
  ok(await p.locator('#lkdlg .lk-chr').count() >= 10, 'из «Музыки» открывается список папок');
  await shot('0-music');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  // альбом
  await p.evaluate(() => { const items = allTracks.filter(t => t.artist === 'Alpha' && t.album === 'One'); openGroup({ name: 'One', items, kind: 'album', artist: 'Alpha' }); });
  await p.waitForTimeout(400);
  ok(await p.locator('#app .lk-gfav').count() === 1, 'кнопка ♡ на странице альбома');
  ok(await p.locator('#app [data-lksmart]').count() === 1, 'кнопка «Умный рандом» рядом с «Перемешать»');
  await shot('1-album');
  await p.click('#app .lk-gfav'); await p.waitForTimeout(600);
  ok(await favN() === 5, 'альбом целиком в любимых (5)');
  ok((await p.locator('#app .lk-gfav').textContent()).includes('В любимых'), 'кнопка стала «♥ В любимых»');
  ok((await p.locator('#toast').textContent()).includes('в любимых'), 'тост: ' + await p.locator('#toast').textContent());
  await p.click('#app .lk-gfav'); await p.waitForTimeout(600);
  ok(await favN() === 0, 'повторное нажатие убирает альбом');
  await p.click('#toast .mrg-undo'); await p.waitForTimeout(600);
  ok(await favN() === 5, '«Отменить» возвращает');
  // ⋯ у карточки исполнителя
  await p.click('nav [data-v="all"]'); await p.waitForTimeout(300);
  await p.evaluate(() => { mode = 'artists'; navArtist = null; navAlbum = null; render(); }); await p.waitForTimeout(300);
  const card = p.locator('#app .gc.artist', { hasText: 'Beta' }).first();
  await card.hover(); await card.locator('.cmore').click(); await p.waitForTimeout(200);
  ok(await p.locator('#mrgmenu [data-lkmm]').count() === 1, 'пункт «Все треки в любимые» в ⋯ исполнителя');
  await shot('2-artist-menu');
  await p.click('#mrgmenu [data-lkmm]'); await p.waitForTimeout(600);
  ok(await favN() === 15, 'исполнитель целиком (+10)');
  // меню трека → папку трека
  await p.evaluate(() => { const items = allTracks.filter(t => t.artist === 'Gamma'); openGroup({ name: 'Rain', items, kind: 'album', artist: 'Gamma' }); });
  await p.waitForTimeout(300);
  await p.locator('#app .row[data-id]').first().click({ button: 'right' }); await p.waitForTimeout(200);
  ok(await p.locator('#plmenu [data-lkdir]').count() === 1, 'пункт «Всю папку трека в любимые» в меню трека');
  await shot('3-track-menu');
  await p.click('#plmenu [data-lkdir]'); await p.waitForTimeout(800);
  ok(await favN() === 20, 'папка трека в любимых (+5)');
  const dirs = await p.evaluate(() => fetch('/api/favdirs').then(r => r.json()));
  ok(dirs.filter(d => !d.main).length === 1 && dirs.find(d => !d.main).name === 'Rain' && dirs[0].main, 'папка привязана: ' + JSON.stringify(dirs.map(d => [d.name, d.n, d.fav, d.link])));
  // страница любимых
  await p.click('nav [data-v="favs"]'); await p.waitForTimeout(800);
  ok(await p.locator('#app .hname').textContent() === 'Любимые треки', 'заголовок страницы');
  ok(await p.locator('#app .row[data-id]').count() === 20, 'треков на странице: ' + await p.locator('#app .row[data-id]').count());
  ok(await p.locator('#app .lk-dir').count() === 1, 'плашка папки');
  ok(await p.locator('#app .lk-main code').textContent() === '/tmp/lkt/Music/Любимая музыка', 'папка любимой музыки на диске: ' + await p.locator('#app .lk-main code').textContent());
  ok(require('fs').existsSync('/tmp/lkt/Music/Любимая музыка'), 'папка создана на диске');
  ok(await p.locator('#app [data-lkmainopen]').count() === 1 && await p.locator('#app [data-lkmainset]').count() === 1, 'кнопки «Открыть папку» и «Сменить…»');
  ok(await p.locator('#app [data-lkadddir]').count() === 1, 'кнопка «Добавить папку…»');
  await shot('4-favs');
  // поиск
  await p.fill('#app .lk-find', 'Sun'); await p.waitForTimeout(300);
  ok(await p.locator('#app .row[data-id]').count() === 5, 'поиск в любимых: ' + await p.locator('#app .row[data-id]').count());
  ok(await p.evaluate(() => document.activeElement && document.activeElement.classList.contains('lk-find')), 'фокус остаётся в поиске');
  await p.fill('#app .lk-find', ''); await p.waitForTimeout(300);
  // умный рандом
  await p.click('#app [data-lksmart]'); await p.waitForTimeout(1200);
  const q = await p.evaluate(() => ({ q: queue.map(id => ({ id, a: byId[id].artist, al: byId[id].album, fav: !!byId[id].fav, add: LK.isAdded(id) })) }));
  const favIn = q.q.filter(x => x.fav).length, added = q.q.filter(x => x.add);
  ok(favIn === 20, 'в очереди все 20 любимых: ' + favIn);
  ok(added.length >= 1 && added.every(x => !x.fav), 'подмешано похожих (не из любимых): ' + added.length + ' ' + added.map(x => x.a + '/' + x.al).join(','));
  let same = 0; for (let i = 1; i < q.q.length; i++) if (q.q[i].a === q.q[i - 1].a) same++;
  ok(same === 0, 'подряд один исполнитель: ' + same + ' раз; порядок: ' + q.q.map(x => x.a[0] + (x.add ? '✦' : '')).join(''));
  ok(new Set(q.q.map(x => x.id)).size === q.q.length, 'без повторов');
  // отметка ✦ в плеере для подмешанного
  await p.evaluate(id => { const i = queue.indexOf(id); playList(queue, i); }, added[0].id).catch(() => {});
  await p.waitForTimeout(1000);
  await p.evaluate(() => LK.paint());
  const markOk = await p.evaluate(() => LK.isAdded(st.id) === document.getElementById('ptitle').classList.contains('lk-add'));
  ok(markOk, 'отметка ✦ у названия в плеере согласована');
  // обычный playList сбрасывает отметки
  await p.evaluate(() => playList(allTracks.slice(0, 3).map(t => t.id), 0)); await p.waitForTimeout(300);
  ok(await p.evaluate(() => !LK.isAdded(queue[0]) && !document.querySelector('#ptitle.lk-add')), 'другой список — без отметок');
  // убрать папку и отменить
  await p.click('nav [data-v="favs"]'); await p.waitForTimeout(500);
  await p.click('#app [data-lkrmdir]'); await p.waitForTimeout(900);
  ok(await favN() === 15, 'папка убрана из любимых (−5)');
  ok(await p.locator('#app .lk-dir').count() === 0, 'плашки папки нет');
  ok(await p.locator('#app .lk-main').count() === 1, 'папка любимой музыки осталась');
  await p.click('#toast .mrg-undo'); await p.waitForTimeout(900);
  ok(await favN() === 20 && await p.locator('#app .lk-dir').count() === 1, 'отмена вернула папку и треки');
  // главная: плашка «Любимые треки», «Часто слушаешь»
  await p.click('nav [data-v="home"]'); await p.waitForTimeout(500);
  ok(await p.locator('#app .lk-q').count() === 1, 'плашка «Любимые треки» на главной');
  await shot('5-home');
  await p.click('#app .lk-q'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => view) === 'favs', 'плашка открывает любимые');
  // плейлист: ♡ всё в любимые
  await p.evaluate(() => fetch('/api/playlists', { method: 'POST', body: JSON.stringify({ op: 'create', cid: 'lktest' + Date.now().toString(36), name: 'Тест', ids: allTracks.filter(t => t.artist === 'Delta').map(t => t.id) }) }));
  await p.reload(); await p.waitForTimeout(1500);
  await p.evaluate(() => { const l = PL.list(); PL.open(l[l.length - 1].id); }); await p.waitForTimeout(600);
  ok(await p.locator('#app .lk-gfav').count() === 1, 'кнопка ♡ на странице плейлиста');
  await p.click('#app .lk-gfav'); await p.waitForTimeout(600);
  ok(await favN() === 30, 'плейлист целиком в любимых (+10): ' + await favN());
  // папка вне библиотеки через окно выбора папки
  await p.click('nav [data-v="favs"]'); await p.waitForTimeout(600);
  await p.click('#app [data-lkadddir]'); await p.waitForTimeout(600);
  ok(await p.locator('#lkdlg .lk-chr').count() >= 10, 'список папок библиотеки: ' + await p.locator('#lkdlg .lk-chr').count());
  await p.fill('#lkdlg .lk-chq', 'Alpha/Two'); await p.waitForTimeout(200);
  ok(await p.locator('#lkdlg .lk-chr').count() === 1, 'поиск папки');
  await shot('6b-chooser');
  await p.click('#lkdlg .lk-chr'); await p.waitForTimeout(900);
  ok(await favN() === 35, 'папка из списка в любимых (+5): ' + await favN());
  await p.click('#app [data-lkadddir]'); await p.waitForTimeout(600);
  await p.click('#lkdlg [data-lkpick]'); await p.waitForTimeout(800);
  ok(await p.evaluate(() => !!fp.res) && !(await p.locator('#lkdlg').count()), 'открылось окно выбора папки');
  await shot('7-picker');
  await p.evaluate(() => fpDone('/tmp/lkt/extra'));
  await p.waitForTimeout(500);
  ok((await p.locator('#toast').textContent()).includes('ищу в ней музыку'), 'тост: ' + await p.locator('#toast').textContent());
  await p.waitForTimeout(6000);
  ok(await favN() === 40, 'треки внешней папки в любимых (+5): ' + await favN());
  ok(await p.evaluate(() => allTracks.filter(t => t.artist === 'Epsilon').length) === 5, 'внешняя папка попала в библиотеку');
  ok((await p.locator('#toast').textContent()).includes('в любимых'), 'итоговый тост: ' + await p.locator('#toast').textContent());
  await shot('8-extra');
  // файлы, брошенные в папку любимой музыки, сами становятся любимыми
  require('child_process').execSync(`python3 -c "
import wave,os
d='/tmp/lkt/Music/Любимая музыка/Zeta/Best'; os.makedirs(d,exist_ok=True)
for i in range(1,4):
    w=wave.open(f'{d}/{i:02d} Zeta {i}.wav','wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000); w.writeframes(bytes(8000*10)); w.close()
"`);
  await p.evaluate(() => fetch('/api/rescan', { method: 'POST' }).catch(() => {}));
  let zn = 0;
  for (let k = 0; k < 30 && zn < 3; k++) { await p.waitForTimeout(1000); zn = await p.evaluate(() => fetch('/api/tracks').then(r => r.json()).then(a => a.filter(t => t.artist === 'Zeta' && t.fav).length)); }
  ok(zn === 3, 'файлы из папки любимой музыки в любимых: ' + zn);
  await p.click('nav [data-v="home"]'); await p.waitForTimeout(300); await p.click('nav [data-v="favs"]'); await p.waitForTimeout(800);
  await shot('9-main');
  // системное окно выбора папки (на Linux подменено MYMUSIC_FAVPICK_TEST)
  await p.route('**/api/info', async r => { const res = await r.fetch(); const j = await res.json(); j.can_pick = true; j.local = true; await r.fulfill({ json: j }); });
  await p.waitForTimeout(3000);
  await p.evaluate(async () => { info = await api('/api/info'); setView('favs'); render(); });
  await p.waitForTimeout(600);
  ok(await p.locator('#app [data-lklib]').count() === 1, 'кнопка «Из библиотеки…» рядом');
  const fb = await favN();
  await p.click('#app [data-lkadddir]'); await p.waitForTimeout(400);
  ok(await p.locator('#lkdlg').count() === 0, '«Добавить папку…» сразу открывает окно Windows, без списка');
  await p.waitForTimeout(5000);
  ok(await favN() === fb + 5, 'папка из окна Windows в любимых: ' + fb + '→' + await favN());
  await p.click('#app [data-lklib]'); await p.waitForTimeout(500);
  ok(await p.locator('#lkdlg .lk-chr').count() >= 5, '«Из библиотеки…» открывает список');
  await p.keyboard.press('Escape');
  // раскладка без связи с ПК: тоже без одного исполнителя подряд
  const loc = await p.evaluate(() => { let bad = 0; for (let k = 0; k < 30; k++) { const ids = LK.local(allTracks.filter(t => t.fav).map(t => t.id)); for (let i = 1; i < ids.length; i++) if (mainArt(byId[ids[i]].artist) === mainArt(byId[ids[i - 1]].artist)) bad++; } return bad; });
  ok(loc === 0, 'локальная раскладка без повторов исполнителя: ' + loc);
  // английский
  await p.evaluate(() => localStorage.setItem('lang', 'en')); await p.reload(); await p.waitForTimeout(1200);
  await p.click('nav [data-v="favs"]'); await p.waitForTimeout(800);
  const txt = await p.locator('#app').innerText();
  ok(/Smart shuffle/.test(txt) && /Favorites radio/.test(txt) && /Folders/.test(txt), 'перевод на английский');
  const cyr = (txt.match(/[А-Яа-яЁё][^\n]*/g) || []).filter(s => !/Rain|Sun|Moon|Alpha|Beta|Gamma|Delta|Любимая музыка/.test(s));
  ok(cyr.length === 0, 'нет русского на странице (en): ' + JSON.stringify(cyr.slice(0, 5)));
  await shot('6-favs-en');
  await p.evaluate(() => localStorage.setItem('lang', 'ru'));
  ok(errs.length === 0, 'ошибок JS нет ' + JSON.stringify(errs));
  console.log(fails ? 'ПРОВАЛОВ: ' + fails : 'ВСЁ ОК');
  await b.close();
  process.exit(fails ? 1 : 0);
})();
