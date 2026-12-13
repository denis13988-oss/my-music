package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

// Библиотека: 3 исполнителя по 2 альбома по 4 трека в /m/<Исп>/<Альбом>/NN.mp3
func lkSetup(t *testing.T) {
	t.Helper()
	dataDir = t.TempDir()
	mu.Lock()
	defer mu.Unlock()
	tracks = map[string]*Track{}
	favs = map[string]int64{}
	stats = map[string]*Stat{}
	favDirs = nil
	history = nil
	feats = map[string]*Feat{}
	for _, a := range []string{"Alpha", "Beta", "Gamma"} {
		for _, al := range []string{"One", "Two"} {
			for i := 1; i <= 4; i++ {
				id := fmt.Sprintf("%s-%s-%d", a, al, i)
				tracks[id] = &Track{ID: id, Artist: a, Album: al, Title: id, path: filepath.Join(string(filepath.Separator)+"m", a, al, fmt.Sprintf("%02d.mp3", i))}
			}
		}
	}
}

func lkPost(t *testing.T, path, body string) (int, map[string]any) {
	t.Helper()
	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
	r.RemoteAddr = "127.0.0.1:5000"
	r.Host = "localhost:8090"
	if !likesHandler(w, r) {
		t.Fatalf("handler не взял %s", path)
	}
	var m map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &m)
	return w.Code, m
}

func favCount() int {
	mu.RLock()
	defer mu.RUnlock()
	return len(favs)
}

func TestFavsBulk(t *testing.T) {
	lkSetup(t)
	code, m := lkPost(t, "/api/favs/bulk", `{"ids":["Alpha-One-1","Alpha-One-2","nope"],"on":true}`)
	if code != 200 || m["n"].(float64) != 2 || favCount() != 2 {
		t.Fatalf("bulk on: %d %v favs=%d", code, m, favCount())
	}
	// повторно — не дублирует
	_, m = lkPost(t, "/api/favs/bulk", `{"ids":["Alpha-One-1"],"on":true}`)
	if m["n"].(float64) != 0 {
		t.Fatalf("повтор: %v", m)
	}
	// порядок: первый трек альбома новее (выше в списке)
	if favs["Alpha-One-1"] <= favs["Alpha-One-2"] {
		t.Fatalf("порядок: %v", favs)
	}
	_, m = lkPost(t, "/api/favs/bulk", `{"ids":["Alpha-One-1","Alpha-One-2"],"on":false}`)
	if m["n"].(float64) != 2 || favCount() != 0 {
		t.Fatalf("bulk off: %v", m)
	}
	if code, _ := lkPost(t, "/api/favs/bulk", `nope`); code != 400 {
		t.Fatalf("плохой запрос: %d", code)
	}
}

func TestFavDirLinked(t *testing.T) {
	lkSetup(t)
	dir := filepath.Join(string(filepath.Separator)+"m", "Beta")
	code, m := lkPost(t, "/api/favdirs", fmt.Sprintf(`{"op":"add","dir":%q,"link":true}`, dir))
	if code != 200 || m["n"].(float64) != 8 || favCount() != 8 {
		t.Fatalf("add dir: %d %v", code, m)
	}
	// новый трек в папке после обхода — сам в любимых
	mu.Lock()
	tracks["Beta-Three-1"] = &Track{ID: "Beta-Three-1", Artist: "Beta", Album: "Three", path: filepath.Join(dir, "Three", "01.mp3")}
	tracks["Betamax-1"] = &Track{ID: "Betamax-1", Artist: "Betamax", path: filepath.Join(string(filepath.Separator)+"m", "Betamax", "01.mp3")}
	n := applyFavDirsLocked()
	mu.Unlock()
	if n != 1 || favs["Beta-Three-1"] == 0 || favs["Betamax-1"] != 0 {
		t.Fatalf("автодобавление: n=%d favs=%v", n, favs)
	}
	// сняли ♥ вручную — после обхода не возвращается
	mu.Lock()
	delete(favs, "Beta-One-1")
	favDirMarkLocked("Beta-One-1", false)
	applyFavDirsLocked()
	mu.Unlock()
	if favs["Beta-One-1"] != 0 {
		t.Fatal("снятый вручную трек вернулся")
	}
	// список папок
	l := favDirList()
	if len(l) != 1 || l[0].N != 9 || l[0].Fav != 8 || !l[0].Link || l[0].Name != "Beta" {
		t.Fatalf("список: %+v", l)
	}
	// отвязать и снять ♥
	_, m = lkPost(t, "/api/favdirs", fmt.Sprintf(`{"op":"remove","dir":%q,"unfav":true}`, dir))
	if m["n"].(float64) != 8 || len(m["ids"].([]any)) != 8 || favCount() != 0 || len(favDirList()) != 0 {
		t.Fatalf("remove: %v favs=%d", m, favCount())
	}
}

func TestFavDirByTrackAndRemote(t *testing.T) {
	lkSetup(t)
	code, m := lkPost(t, "/api/favdirs", `{"op":"add","track":"Gamma-Two-3"}`)
	if code != 200 || m["n"].(float64) != 4 || m["name"] != "Two" {
		t.Fatalf("папка трека: %d %v", code, m)
	}
	mu.RLock()
	link := favDirs[0].Link
	mu.RUnlock()
	if link {
		t.Fatal("без link папка не должна привязываться")
	}
	// несуществующая папка не добавляется
	if code, _ := lkPost(t, "/api/favdirs", `{"op":"add","dir":"/нет/такой"}`); code != 404 {
		t.Fatalf("пустая папка: %d", code)
	}
	if code, _ := lkPost(t, "/api/favdirs", `{"op":"zzz","dir":"/m"}`); code != 400 {
		t.Fatalf("неизвестный режим: %d", code)
	}
}

func TestInDir(t *testing.T) {
	sep := string(filepath.Separator)
	p := filepath.Join(sep+"m", "Beta", "One", "01.mp3")
	if !inDir(p, filepath.Join(sep+"m", "Beta")) || inDir(p, filepath.Join(sep+"m", "Bet")) || inDir(p, "") {
		t.Fatal("inDir")
	}
}

func TestSmartShuffle(t *testing.T) {
	lkSetup(t)
	var ids []string
	mu.RLock()
	for id := range tracks {
		if !strings.HasPrefix(id, "Gamma") {
			ids = append(ids, id)
		}
	}
	mu.RUnlock()
	for run := 0; run < 30; run++ {
		out, added := smartShuffle(SmartReq{IDs: ids, First: "Alpha-One-3"})
		if len(out) != len(ids) || len(added) != 0 {
			t.Fatalf("длина %d/%d added=%v", len(out), len(ids), added)
		}
		if out[0] != "Alpha-One-3" {
			t.Fatalf("первый: %s", out[0])
		}
		seen := map[string]bool{}
		for i, id := range out {
			if seen[id] {
				t.Fatalf("повтор %s", id)
			}
			seen[id] = true
			// 2 исполнителя по 8 треков: подряд один исполнитель быть не должен
			if i > 0 && strings.Split(id, "-")[0] == strings.Split(out[i-1], "-")[0] {
				t.Fatalf("подряд один исполнитель: %v", out)
			}
		}
	}
}

// Один исполнитель — половина списка: всё равно не подряд
func TestSmartShuffleBalanced(t *testing.T) {
	lkSetup(t)
	ids := []string{}
	mu.Lock()
	for i := 0; i < 10; i++ {
		id := fmt.Sprintf("Big-%d", i)
		tracks[id] = &Track{ID: id, Artist: "Big", Album: "B", path: "/m/Big/" + id}
		ids = append(ids, id)
	}
	mu.Unlock()
	ids = append(ids, "Alpha-One-1", "Alpha-One-2", "Beta-One-1", "Beta-Two-1", "Gamma-One-1", "Gamma-Two-2", "Alpha-Two-3", "Beta-One-4", "Gamma-One-3")
	for run := 0; run < 50; run++ {
		out, _ := smartShuffle(SmartReq{IDs: ids})
		for i := 1; i < len(out); i++ {
			if strings.HasPrefix(out[i], "Big") && strings.HasPrefix(out[i-1], "Big") {
				t.Fatalf("Big подряд: %v", out)
			}
		}
	}
}

func TestSmartShuffleAdds(t *testing.T) {
	lkSetup(t)
	// Gamma похож на Alpha (связанные исполнители) — его и должно подмешать
	mu.Lock()
	artInfo = map[string]*ArtInfo{"alpha": {Related: []string{"Gamma"}}, "beta": {Related: []string{"Gamma"}}}
	mu.Unlock()
	defer func() { mu.Lock(); artInfo = map[string]*ArtInfo{}; mu.Unlock() }()
	var ids []string
	mu.RLock()
	for id := range tracks {
		if !strings.HasPrefix(id, "Gamma") {
			ids = append(ids, id)
		}
	}
	mu.RUnlock()
	out, added := smartShuffle(SmartReq{IDs: ids, Add: true})
	if len(added) == 0 || len(out) != len(ids)+len(added) {
		t.Fatalf("подмешано %d, всего %d", len(added), len(out))
	}
	seen := map[string]bool{}
	for _, id := range out {
		if seen[id] {
			t.Fatalf("повтор %s", id)
		}
		seen[id] = true
	}
	for _, id := range added {
		if !strings.HasPrefix(id, "Gamma") {
			t.Fatalf("подмешан не тот: %s", id)
		}
	}
	// через HTTP
	b, _ := json.Marshal(SmartReq{IDs: ids, Add: true})
	code, m := lkPost(t, "/api/smartshuffle", string(b))
	if code != 200 || len(m["ids"].([]any)) < len(ids) {
		t.Fatalf("http: %d %v", code, m)
	}
}

// Папка вне библиотеки: на ПК добавляется, входит в обход библиотеки, треки становятся любимыми.
func TestFavDirOutsideLibrary(t *testing.T) {
	lkSetup(t)
	rescans := make(chan bool, 4)
	favRescan = func() { rescans <- true }
	ext := t.TempDir()
	code, m := lkPost(t, "/api/favdirs", fmt.Sprintf(`{"op":"add","dir":%q}`, ext))
	if code != 200 || m["pending"] != true {
		t.Fatalf("внешняя папка: %d %v", code, m)
	}
	select {
	case <-rescans:
	case <-time.After(2 * time.Second):
		t.Fatal("обход не запущен")
	}
	dirs := withFavDirs([]string{"/m"})
	if len(dirs) != 2 || dirs[1] != ext {
		t.Fatalf("папка не попала в обход: %v", dirs)
	}
	// уже внутри библиотеки — не дублируем
	if d := withFavDirs([]string{filepath.Dir(ext)}); len(d) != 1 {
		t.Fatalf("дубль: %v", d)
	}
	// после обхода треки из неё — любимые
	mu.Lock()
	tracks["ext-1"] = &Track{ID: "ext-1", Artist: "X", path: filepath.Join(ext, "a.mp3")}
	n := applyFavDirsLocked()
	mu.Unlock()
	if n != 1 || favs["ext-1"] == 0 {
		t.Fatalf("после обхода: n=%d", n)
	}
	// с телефона чужой путь не принимаем
	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPost, "/api/favdirs", strings.NewReader(fmt.Sprintf(`{"op":"add","dir":%q}`, t.TempDir())))
	r.RemoteAddr = "192.168.1.50:4000"
	likesHandler(w, r)
	if w.Code != 404 {
		t.Fatalf("удалённый путь: %d", w.Code)
	}
}

func TestFavCands(t *testing.T) {
	lkSetup(t)
	old := cfg
	defer func() { cfg = old }()
	cfg.Library = ""
	cfg.MusicDirs = []string{filepath.Join(string(filepath.Separator) + "m")}
	l := favCands()
	// корень m, 3 исполнителя, 6 альбомов
	if len(l) != 10 {
		t.Fatalf("кандидатов %d: %+v", len(l), l)
	}
	if l[0].Rel != "m" || l[0].N != 24 {
		t.Fatalf("корень: %+v", l[0])
	}
	w := httptest.NewRecorder()
	likesHandler(w, httptest.NewRequest(http.MethodGet, "/api/favdirs/cands", nil))
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"rel":"m/Alpha/One"`) {
		t.Fatalf("http: %d %s", w.Code, w.Body.String()[:200])
	}
}

func TestFavMainDir(t *testing.T) {
	lkSetup(t)
	favRescan = func() {}
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	mu.Lock()
	ensureMainFavDirLocked()
	mu.Unlock()
	want := filepath.Join(home, "Music", "Любимая музыка")
	if st, err := os.Stat(want); err != nil || !st.IsDir() {
		t.Fatalf("папка не создана: %v", err)
	}
	l := favDirList()
	if len(l) != 1 || !l[0].Main || !l[0].Link || l[0].Dir != want {
		t.Fatalf("главная папка: %+v", l)
	}
	// в обход библиотеки входит даже в режиме одной папки
	if d := withFavDirs([]string{"/m"}); len(d) != 2 || d[1] != want {
		t.Fatalf("обход: %v", d)
	}
	// удалить нельзя
	if code, _ := lkPost(t, "/api/favdirs", fmt.Sprintf(`{"op":"remove","dir":%q}`, want)); code != 400 {
		t.Fatalf("удаление главной: %d", code)
	}
	// сменить на папку исполнителя Alpha: её треки сразу любимые, старая перестаёт быть главной
	other := filepath.Join(string(filepath.Separator)+"m", "Alpha")
	if runtime.GOOS != "windows" {
		other = filepath.Join(t.TempDir(), "fav")
	}
	code, m := lkPost(t, "/api/favdirs", fmt.Sprintf(`{"op":"main","dir":%q}`, other))
	if code != 200 || m["ok"] != true {
		t.Fatalf("смена: %d %v", code, m)
	}
	l = favDirList()
	if !l[0].Main || l[0].Dir != other {
		t.Fatalf("после смены: %+v", l)
	}
	// открыть: только известные папки
	opened := ""
	openDir = func(d string) error { opened = d; return nil }
	if code, _ := lkPost(t, "/api/favdirs", fmt.Sprintf(`{"op":"open","dir":%q}`, other)); code != 200 || opened != other {
		t.Fatalf("открыть: %d %q", code, opened)
	}
	if code, _ := lkPost(t, "/api/favdirs", `{"op":"open","dir":"/etc"}`); code != 404 {
		t.Fatalf("чужая папка: %d", code)
	}
	// с телефона нельзя
	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPost, "/api/favdirs", strings.NewReader(fmt.Sprintf(`{"op":"main","dir":%q}`, other)))
	r.RemoteAddr = "192.168.1.50:4000"
	likesHandler(w, r)
	if w.Code != 403 {
		t.Fatalf("с телефона: %d", w.Code)
	}
}

func TestFavPick(t *testing.T) {
	lkSetup(t)
	favRescan = func() {}
	if !canPickFolder {
		code, _ := lkPost(t, "/api/favdirs", `{"op":"pick"}`)
		if code != 403 {
			t.Fatalf("без окна выбора: %d", code)
		}
		return
	}
	favPick = func() string { return "" }
	if _, m := lkPost(t, "/api/favdirs", `{"op":"pick"}`); m["cancel"] != true {
		t.Fatalf("отмена: %v", m)
	}
	d := filepath.Join(string(filepath.Separator)+"m", "Beta")
	favPick = func() string { return d }
	if _, m := lkPost(t, "/api/favdirs", `{"op":"pick","as":"add"}`); m["n"].(float64) != 8 {
		t.Fatalf("выбор: %v", m)
	}
}
