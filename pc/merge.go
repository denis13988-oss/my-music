package main

// Ручное объединение исполнителей и альбомов, скрытие и удаление в Корзину.
//   merges.json        исполнитель из тегов → под каким исполнителем показывать
//   merges_album.json  альбом из тегов → под каким альбомом показывать
//   hidden.json        скрытые исполнители и альбомы (по показанному имени)
// Файлы и теги не трогаются (кроме «Удалить файлы», и то только в Корзину): имена меняются
// в памяти после обхода библиотеки, а скрытое убирается из tracks, поэтому всё это сразу видно
// везде — в альбомах, радио, рекомендациях и статистике.

import (
	"encoding/json"
	"errors"
	"net/http"
	"sort"
	"strings"
)

const noAlbum = "Без альбома" // так интерфейс называет треки без альбома (NOALB)

type hideSet struct {
	Artists []string `json:"artists"`
	Albums  []string `json:"albums"`
}

var (
	merges    = map[string]string{} // под защитой mu
	amerges   = map[string]string{}
	hiddenSet hideSet
	hiddenTr  = map[string]*Track{} // скрытые треки, вынутые из tracks
)

func loadMerges() {
	loadJSON("merges.json", &merges)
	loadJSON("merges_album.json", &amerges)
	loadJSON("hidden.json", &hiddenSet)
	if merges == nil {
		merges = map[string]string{}
	}
	if amerges == nil {
		amerges = map[string]string{}
	}
}

// Исполнитель и альбом из тегов (до объединения).
func (t *Track) tagArt() string {
	if t.rawOK {
		return t.rawArt
	}
	return t.Artist
}

func (t *Track) tagAlb() string {
	if t.rawOK {
		return t.rawAlb
	}
	return t.Album
}

// Под каким именем показывать. Цепочки (A→B, B→C) разворачиваются, петли обрываются.
func mergedIn(m map[string]string, a string) string {
	seen := map[string]bool{}
	for !seen[a] {
		seen[a] = true
		to, ok := m[a]
		if !ok || to == "" {
			break
		}
		a = to
	}
	return a
}

func mergedName(a string) string { return mergedIn(merges, a) }

func albName(a string) string {
	if a == "" {
		return noAlbum
	}
	return a
}

// Пересчитывает имена и скрытое у всех треков. Вызывать под mu.Lock.
func applyMergesLocked() {
	for id, t := range hiddenTr {
		tracks[id] = t
	}
	hiddenTr = map[string]*Track{}
	ha, hb := map[string]bool{}, map[string]bool{}
	for _, a := range hiddenSet.Artists {
		ha[a] = true
	}
	for _, a := range hiddenSet.Albums {
		hb[a] = true
	}
	for id, t := range tracks {
		art, alb := t.tagArt(), t.tagAlb()
		t.rawArt, t.rawAlb, t.rawOK = art, alb, true
		t.Artist, t.Album = mergedIn(merges, art), mergedIn(amerges, alb)
		t.Orig, t.OrigAlb = "", ""
		if t.Artist != art {
			t.Orig = art
		}
		if t.Album != alb {
			t.OrigAlb = albName(alb)
		}
		if ha[t.Artist] || hb[albName(t.Album)] {
			hiddenTr[id] = t
			delete(tracks, id)
		}
	}
}

func eachTrackLocked(f func(t *Track)) {
	for _, t := range tracks {
		f(t)
	}
	for _, t := range hiddenTr {
		f(t)
	}
}

type mergeKind struct {
	m    *map[string]string
	file string
	show func(t *Track) string
	tag  func(t *Track) string
}

var (
	kindArtist = mergeKind{&merges, "merges.json", func(t *Track) string { return t.Artist }, (*Track).tagArt}
	kindAlbum  = mergeKind{&amerges, "merges_album.json", func(t *Track) string { return t.Album }, (*Track).tagAlb}
)

// Присоединяет показанное имя from к to. Под mu.Lock.
func (k mergeKind) merge(from, to string) bool {
	m := *k.m
	to = mergedIn(m, to)
	if from == to {
		return false
	}
	// всё, что сейчас показывается как from, переезжает к to; храним без цепочек
	moved := false
	for x := range m {
		if mergedIn(m, x) == from {
			m[x] = to
			moved = true
		}
	}
	eachTrackLocked(func(t *Track) {
		if k.show(t) == from {
			m[k.tag(t)] = to
			moved = true
		}
	})
	if !moved {
		m[from] = to
	}
	delete(m, to) // цель не должна указывать сама на себя
	applyMergesLocked()
	return true
}

func (k mergeKind) split(orig string) bool {
	if _, ok := (*k.m)[orig]; !ok {
		return false
	}
	delete(*k.m, orig)
	applyMergesLocked()
	return true
}

func (k mergeKind) splitAll(target string) bool {
	m, n := *k.m, 0
	for x := range m {
		if x != target && mergedIn(m, x) == target {
			delete(m, x)
			n++
		}
	}
	if n > 0 {
		applyMergesLocked()
	}
	return n > 0
}

func (k mergeKind) set(l []mergeItem) {
	m := map[string]string{}
	for _, x := range l {
		if x.From != x.To && x.To != "" {
			m[x.From] = x.To
		}
	}
	*k.m = m
	applyMergesLocked()
}

type mergeItem struct {
	From string `json:"from"`
	To   string `json:"to"`
}

func (k mergeKind) list() []mergeItem {
	out := []mergeItem{}
	for x := range *k.m {
		if to := mergedIn(*k.m, x); to != x {
			out = append(out, mergeItem{x, to})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].To != out[j].To {
			return strings.ToLower(out[i].To) < strings.ToLower(out[j].To)
		}
		return strings.ToLower(out[i].From) < strings.ToLower(out[j].From)
	})
	return out
}

// Скрыть или вернуть исполнителя / альбом. Под mu.Lock.
func setHidden(album bool, name string, on bool) bool {
	l := &hiddenSet.Artists
	if album {
		l = &hiddenSet.Albums
	}
	out, had := []string{}, false
	for _, x := range *l {
		if x == name {
			had = true
		} else {
			out = append(out, x)
		}
	}
	if on {
		out = append(out, name)
	}
	if had == on {
		return false
	}
	*l = out
	applyMergesLocked()
	return true
}

type hiddenItem struct {
	Name string `json:"name"`
	N    int    `json:"n"` // треков
}

func hiddenListLocked() map[string][]hiddenItem {
	cnt := map[string]int{}
	for _, t := range hiddenTr {
		cnt["a\x00"+t.Artist]++
		cnt["b\x00"+albName(t.Album)]++
	}
	mk := func(names []string, p string) []hiddenItem {
		out := []hiddenItem{}
		for _, n := range names {
			out = append(out, hiddenItem{n, cnt[p+n]})
		}
		return out
	}
	return map[string][]hiddenItem{"artists": mk(hiddenSet.Artists, "a\x00"), "albums": mk(hiddenSet.Albums, "b\x00")}
}

// Отправляет файлы в Корзину (trash_windows.go); в тестах подменяется.
var trashFiles = trashPaths

var errNoTrash = errors.New("удалять файлы можно только в программе на ПК с Windows")

// Удаляет в Корзину файлы всех треков исполнителя или альбома (показанное имя). Без mu.
// artist (необязательно) сужает альбом до одного исполнителя — как на странице исполнителя.
func trashGroup(album bool, name, artist string) (int, error) {
	match := func(t *Track) bool {
		if album {
			return albName(t.Album) == name && (artist == "" || t.Artist == artist)
		}
		return t.Artist == name
	}
	mu.RLock()
	var paths []string
	ids := map[string]bool{}
	eachTrackLocked(func(t *Track) {
		if match(t) && t.path != "" {
			paths = append(paths, t.path)
			ids[t.ID] = true
		}
	})
	mu.RUnlock()
	if len(paths) == 0 {
		return 0, errors.New("нечего удалять")
	}
	if err := trashFiles(paths); err != nil {
		return 0, err
	}
	mu.Lock()
	for id := range ids {
		delete(tracks, id)
		delete(hiddenTr, id)
	}
	mu.Unlock()
	return len(paths), nil
}

func (k mergeKind) save() { saveJSON(k.file, *k.m) }

// /api/merges  GET → {merges, albums}; POST {kind?, from,to | split | split_all | set | reset}
// /api/hidden  GET → {artists, albums}; POST {kind, name, on}
// /api/trash   POST {kind, name} — только на самом ПК
func mergeHandler(w http.ResponseWriter, r *http.Request) bool {
	p := r.URL.Path
	if p != "/api/merges" && p != "/api/hidden" && p != "/api/trash" {
		return false
	}
	var b struct {
		Kind     string      `json:"kind"` // "album" или исполнитель
		From     string      `json:"from"`
		To       string      `json:"to"`
		Split    string      `json:"split"`
		SplitAll string      `json:"split_all"`
		Set      []mergeItem `json:"set"` // вернуть прежний список целиком (кнопка «Отменить»)
		Reset    bool        `json:"reset"`
		Name     string      `json:"name"`
		Artist   string      `json:"artist"`
		On       bool        `json:"on"`
	}
	if r.Method == http.MethodPost {
		if json.NewDecoder(r.Body).Decode(&b) != nil {
			writeJSON(w, 400, map[string]string{"error": "плохой запрос"})
			return true
		}
	} else if r.Method != http.MethodGet {
		writeJSON(w, 405, map[string]string{"error": "метод не поддерживается"})
		return true
	}
	album := b.Kind == "album"
	post := r.Method == http.MethodPost
	switch p {
	case "/api/trash":
		if !post {
			writeJSON(w, 405, map[string]string{"error": "нужен POST"})
			return true
		}
		if !isLocal(r) {
			writeJSON(w, 403, map[string]string{"error": "удалять файлы можно только на самом ПК"})
			return true
		}
		n, err := trashGroup(album, b.Name, b.Artist)
		if err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return true
		}
		go rescanLib() // перечитать библиотеку: могли остаться пустые папки и обложки
		writeJSON(w, 200, map[string]any{"ok": true, "n": n})
		return true
	case "/api/hidden":
		if post && b.Name == "" {
			writeJSON(w, 400, map[string]string{"error": "нет имени"})
			return true
		}
		mu.Lock()
		ok := !post || setHidden(album, b.Name, b.On)
		if post && ok {
			saveJSON("hidden.json", hiddenSet)
		}
		l := hiddenListLocked()
		mu.Unlock()
		if !ok {
			writeJSON(w, 400, map[string]any{"error": "нечего менять", "hidden": l})
			return true
		}
		writeJSON(w, 200, map[string]any{"ok": true, "artists": l["artists"], "albums": l["albums"]})
		return true
	}
	k := kindArtist
	if album {
		k = kindAlbum
		// «Без альбома» — это пустое название в тегах; объединять с ним нельзя, отделять можно
		if b.Split == noAlbum {
			b.Split = ""
		}
		for i := range b.Set {
			if b.Set[i].From == noAlbum {
				b.Set[i].From = ""
			}
		}
	}
	mu.Lock()
	ok := true
	if post {
		switch {
		case b.Set != nil || b.Reset:
			k.set(b.Set)
		case b.Split != "" || (album && b.SplitAll == "" && b.From == "" && b.To == ""):
			ok = k.split(b.Split)
		case b.SplitAll != "":
			ok = k.splitAll(b.SplitAll)
		default:
			ok = b.From != "" && b.To != "" && !(album && (b.From == noAlbum || b.To == noAlbum)) && k.merge(b.From, b.To)
		}
		if ok {
			k.save()
			enrichLocked() // жанры считаются по исполнителю
		}
	}
	res := map[string]any{"ok": ok, "merges": kindArtist.list(), "albums": kindAlbum.list()}
	mu.Unlock()
	if !ok {
		res["error"] = "нечего менять"
		writeJSON(w, 400, res)
		return true
	}
	writeJSON(w, 200, res)
	return true
}

// rescanLib перечитывает библиотеку после удаления в Корзину (в тестах подменяется).
var rescanLib = scan
