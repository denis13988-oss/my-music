# «Любимые треки» + умный рандом: правит index.html (все копии) и исходник mob.js.
# Запуск: python3 apply_lk.py <lk.js> <lk.css> файл [файл ...]
#   index.html — переименования, точечные правки mob-js, блоки lk-css/lk-js перед </body>;
#   mob.js (исходник слоя телефона) — переименования и точечные правки.
# Повторный запуск ничего не дублирует (блоки lk-* заменяются свежими).
import sys, re

RENAME = [  # только после блока i18n (там ключи переводов)
 ('aria-label="В избранное" title="В избранное">♡</button>', 'aria-label="В любимые" title="В любимые">♡</button>'),
 ("'Убрать из избранного'", "'Убрать из любимых'"),
 ("'Добавить в избранное'", "'Добавить в любимые'"),
 ("'В избранное'", "'В любимые'"),
 ('aria-label="В избранное"', 'aria-label="В любимые"'),
 ('<span class="ic">♥</span>Избранное</button>', '<span class="ic">♥</span>Любимые треки</button>'),
 ("'По избранному'", "'По любимым'"),
 ('<span>Избранное</span></label>', '<span>Любимые треки</span></label>'),
 (">Избранное</button>", ">Любимые треки</button>"),
 ("<b>Избранное</b>", "<b>Любимые треки</b>"),
 ("name: 'Избранное'", "name: 'Любимые треки'"),
 ("v === 'favs' ? 'Избранное'", "v === 'favs' ? 'Любимые треки'"),
 ("['Играет из плейлиста', 'Избранное']", "['Играет из плейлиста', 'Любимые треки']"),
 ('<h2>Любимые треки <button data-all="often">', '<h2>Часто слушаешь <button data-all="often">'),
]

MOB = [  # (метка «уже сделано», старое, новое)
 ('LK.order(orig, orig[i])',
  "    if (shuf && !radioKeep && orig.length > 1) { arr = shuffled(orig, orig[i]); idx = 0; }\n",
  "    if (shuf && !radioKeep && orig.length > 1 && window.LK && LK.smart()) { // умный рандом (lk-js)\n"
  "      const ctx = ctxNext || mq.ctx; ctxNext = null;\n"
  "      return LK.order(orig, orig[i]).then(a => { mq = { ids: a, orig, ctx }; lastSt = a[0]; return playList0(a, 0); });\n"
  "    }\n"
  "    if (shuf && !radioKeep && orig.length > 1) { arr = shuffled(orig, orig[i]); idx = 0; }\n"),
 ("const sm = on && window.LK && LK.smart();",
  """    shuf = on; save('mShuf', on ? '1' : ''); haptic();
    toast(on ? 'Перемешивание включено' : 'Перемешивание выключено');
    // переставляем то, что играет сейчас, не прерывая трек
    if (st.id && mq.ids.length > 1 && !radio) {
      const cur = st.id, pos = st.pos;
      const arr = on ? shuffled(mq.orig.length ? mq.orig : mq.ids, cur) : (mq.orig.length ? mq.orig : mq.ids);
      const idx = Math.max(0, arr.indexOf(cur));
      mq.ids = arr; lastSt = cur; userSkipAt = Date.now();
      radioKeep = true; playList0(arr, idx); radioKeep = false;
      if (pos > 1) setTimeout(() => { try { Android.seek(Math.round(pos * 1000)); } catch (e) {} }, 350);
    }
    paintLive(true);""",
  """    shuf = on; save('mShuf', on ? '1' : ''); haptic();
    const sm = on && window.LK && LK.smart(); // умный рандом (lk-js)
    toast(sm ? 'Умный рандом включён' : on ? 'Перемешивание включено' : 'Перемешивание выключено');
    // переставляем то, что играет сейчас, не прерывая трек
    if (st.id && mq.ids.length > 1 && !radio) {
      const cur = st.id, pos = st.pos, base = mq.orig.length ? mq.orig : mq.ids;
      const go = arr => {
        if (st.id !== cur) return;
        const idx = Math.max(0, arr.indexOf(cur));
        mq.ids = arr; lastSt = cur; userSkipAt = Date.now();
        radioKeep = true; playList0(arr, idx); radioKeep = false;
        if (pos > 1) setTimeout(() => { try { Android.seek(Math.round(pos * 1000)); } catch (e) {} }, 350);
        paintLive(true);
      };
      if (sm) LK.order(base, cur).then(go); else go(on ? shuffled(base, cur) : base);
    }
    paintLive(true);"""),
 ("LK.cycle(shuf, setShuffle); } // [data-mshuf]",
  "    if (c('[data-mshuf]')) { stop(); return setShuffle(!shuf); }",
  "    if (c('[data-mshuf]')) { stop(); return window.LK ? LK.cycle(shuf, setShuffle) : setShuffle(!shuf); } // [data-mshuf]"),
 ("LK.cycle(shuf, setShuffle); // .m-fshuf",
  "    if (c('.m-fshuf')) return setShuffle(!shuf);",
  "    if (c('.m-fshuf')) return window.LK ? LK.cycle(shuf, setShuffle) : setShuffle(!shuf); // .m-fshuf"),
 ("LK.isAdded(id) ? '<span class=\"lk-spark\"",
  '<div class="m-rt"><span class="m-eqb"><i></i><i></i><i></i></span>${esc(t.title)}</div><div class="m-ra">${esc(t.artist)}</div></div></div>`; };',
  '<div class="m-rt"><span class="m-eqb"><i></i><i></i><i></i></span>${esc(t.title)}${window.LK && LK.isAdded(id) ? \'<span class="lk-spark">✦</span>\' : \'\'}</div><div class="m-ra">${esc(t.artist)}</div></div></div>`; };'),
]
# в mob-js исправленная строка click с [data-mshuf] уже содержит «LK.cycle(shuf, setShuffle) : setShuffle(!shuf); } // [data-mshuf]»
MOB[2] = ("// [data-mshuf]", MOB[2][1], MOB[2][2])
MOB[3] = ("// .m-fshuf", MOB[3][1], MOB[3][2])

def renames(s):
    for a, b in RENAME:
        s = s.replace(a, b)
    return s

def mob(s, name, need):
    for mark, old, new in MOB:
        if mark in s: continue
        n = s.count(old)
        if n != 1:
            msg = f'{name}: правка mob не применена ({n} совпадений): {old[:60]!r}'
            if need: raise SystemExit(msg)
            print('!!', msg); continue
        s = s.replace(old, new)
    return s

lkjs, lkcss = open(sys.argv[1], encoding='utf-8').read(), open(sys.argv[2], encoding='utf-8').read()
for path in sys.argv[3:]:
    s = open(path, encoding='utf-8').read(); o = s
    if path.endswith('.html'):
        i = s.find('<script id="i18n">')
        cut = s.index('</script>', i) + 9 if i >= 0 else 0
        s = s[:cut] + renames(s[cut:])
        if 'id="mob-js"' in s: s = mob(s, path, True)
        s = re.sub(r'<style id="lk-css">.*?</style>\n<script id="lk-js">.*?</script>\n', '', s, flags=re.S)
        blk = '<style id="lk-css">\n' + lkcss + '</style>\n<script id="lk-js">\n' + lkjs + '</script>\n'
        k = s.rindex('</body>')
        s = s[:k] + blk + s[k:]
    else:  # исходник mob.js
        s = mob(renames(s), path, True)
    if s != o:
        open(path, 'w', encoding='utf-8', newline='').write(s); print('исправлен', path)
    else:
        print('без изменений', path)
