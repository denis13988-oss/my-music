# Любимые треки: подключает pc/likes.go к main.go и recs.go. Повторный запуск ничего не дублирует.
# Запуск: python3 patch_go_likes.py <папка pc>
import sys, os
d = sys.argv[1]
def edit(name, pairs):
    p = os.path.join(d, name); s = open(p, encoding='utf-8').read(); o = s
    for marker, old, new in pairs:
        if marker in s: continue
        assert s.count(old) == 1, (name, old)
        s = s.replace(old, new)
    if s != o: open(p, 'w', encoding='utf-8', newline='').write(s); print('исправлен', name)
    else: print('уже', name)
edit('main.go', [
 ('likesHandler(w, r)', '\tcase recsHandler(w, r): // избранное', '\tcase likesHandler(w, r): // любимые треки: пачкой, папки, умный рандом (likes.go)\n\tcase recsHandler(w, r): // избранное'),
 ('loadFavDirs()', '\tloadRecs()\n', '\tloadRecs()\n\tloadFavDirs()\n'),
 ('applyFavDirsLocked()', '\t\t\tenrichLocked() // жанры для радио\n', '\t\t\tenrichLocked() // жанры для радио\n\t\t\t// новые треки привязанных папок — в любимые (likes.go)\n\t\t\tapplyFavDirsLocked()\n'),
])
edit('recs.go', [
 ('favDirMarkLocked(id, b.On)', '\t\tsaveJSON("favs.json", favs)\n\t\tmu.Unlock()\n\t\twriteJSON(w, 200, map[string]bool{"ok": true})', '\t\tfavDirMarkLocked(id, b.On) // likes.go: снятое ♥ в привязанной папке не вернётся\n\t\tsaveJSON("favs.json", favs)\n\t\tmu.Unlock()\n\t\twriteJSON(w, 200, map[string]bool{"ok": true})'),
])
# 2: любимые папки вне библиотеки тоже обходятся (likes.go: withFavDirs)
edit('library.go', [
 ('withFavDirs(', '''func libraryDirs() []string {
	if libraryMode() == libFolder {
		return []string{libraryFolder()}
	}
	mu.RLock()
	defer mu.RUnlock()
	return append([]string(nil), cfg.MusicDirs...)
}''', '''func libraryDirs() []string {
	var dirs []string
	if libraryMode() == libFolder {
		dirs = []string{libraryFolder()}
	} else {
		mu.RLock()
		dirs = append([]string(nil), cfg.MusicDirs...)
		mu.RUnlock()
	}
	return withFavDirs(dirs) // + привязанные любимые папки вне библиотеки (likes.go)
}'''),
])
