package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Привязывает телефон и возвращает его ключ.
func pairForTest(t *testing.T) string {
	t.Helper()
	call("POST", "/api/remote", "127.0.0.1:1", "localhost:8090", nil, `{"pair":true}`, false)
	remMu.Lock()
	code := pairCode
	remMu.Unlock()
	w := call("POST", "/api/pair", "192.168.1.5:1", "x", nil, `{"code":"`+code+`"}`, false)
	var r struct{ Key string }
	_ = json.Unmarshal(w.Body.Bytes(), &r)
	if len(r.Key) != 64 {
		t.Fatal("не привязался", w.Body.String())
	}
	return r.Key
}

func TestSync(t *testing.T) {
	remoteReset(t)
	music := t.TempDir()
	mu.Lock()
	oldCfg, oldTracks, oldFavs := cfg, tracks, favs
	cfg = Config{MusicDirs: []string{music}}
	mk := func(id, artist, album, title, file string, size int) *Track {
		p := filepath.Join(music, file)
		_ = os.WriteFile(p, make([]byte, size), 0o644)
		return &Track{ID: id, Artist: artist, Album: album, Title: title, Ext: filepath.Ext(file), path: p, file: file}
	}
	tracks = map[string]*Track{
		"a1": mk("a1", "Кино", "Группа крови", "Звезда", "1.mp3", 100),
		"a2": mk("a2", "Кино", "Звезда по имени Солнце", "Апрельская", "2.mp3", 200),
		"b1": mk("b1", "ДДТ", "Это всё", "Осень", "3.flac", 400),
	}
	favs = map[string]int64{"b1": 1}
	mu.Unlock()
	defer func() { mu.Lock(); cfg, tracks, favs = oldCfg, oldTracks, oldFavs; mu.Unlock() }()

	if w := call("GET", "/api/sync/groups", "192.168.1.5:1", "x", nil, "", false); w.Code != 403 {
		t.Fatalf("синхронизация только для привязанного телефона: %d", w.Code)
	}
	key := pairForTest(t)
	k := "/k/" + key
	if w := call("GET", "/api/sync/groups", "192.168.1.5:1", "x", nil, "", false); w.Code != 401 {
		t.Fatalf("без ключа после привязки: %d", w.Code)
	}
	w := call("GET", k+"/api/sync/groups", "192.168.1.5:1", "x", nil, "", false)
	var g struct {
		Artists []syncArtist
		N       int
		Bytes   int64
		FavN    int   `json:"fav_n"`
		FavB    int64 `json:"fav_bytes"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &g)
	if g.N != 3 || g.Bytes != 700 || g.FavN != 1 || g.FavB != 400 || len(g.Artists) != 2 || g.Artists[1].Name != "Кино" || len(g.Artists[1].Albums) != 2 {
		t.Fatalf("группы: %s", w.Body)
	}
	plan := func(body string) (ids []string, bytes int64) {
		w := call("POST", k+"/api/sync/plan", "192.168.1.5:1", "x", nil, body, false)
		var p struct {
			Tracks []syncTrack
			Bytes  int64
		}
		_ = json.Unmarshal(w.Body.Bytes(), &p)
		for _, x := range p.Tracks {
			ids = append(ids, x.ID)
		}
		return ids, p.Bytes
	}
	if ids, b := plan(`{"favs":true,"albums":[["Кино","Группа крови"]]}`); strings.Join(ids, ",") != "a1,b1" || b != 500 {
		t.Fatalf("план избранное+альбом: %v %d", ids, b)
	}
	if ids, _ := plan(`{"artists":["Кино"]}`); strings.Join(ids, ",") != "a1,a2" {
		t.Fatalf("план исполнитель: %v", ids)
	}
	if ids, b := plan(`{"all":true}`); len(ids) != 3 || b != 700 {
		t.Fatalf("план всё: %v", ids)
	}
	// что с телефона уже есть на ПК
	w = call("POST", k+"/api/sync/have", "192.168.1.5:1", "x", nil, `[
		{"name":"1.mp3","size":100},
		{"name":"other.mp3","size":400,"artist":"ДДТ","title":"осень"},
		{"name":"new.mp3","size":50,"artist":"Новый","title":"Трек"},
		{"name":"photo.jpg","size":50}]`, false)
	if !strings.Contains(w.Body.String(), `"missing":[2]`) {
		t.Fatalf("have: %s", w.Body)
	}
	// заливка
	up := func(name string, body string, size int) int {
		return call("PUT", k+"/api/sync/upload?name="+name+"&size="+itoa(size), "192.168.1.5:1", "x", nil, body, false).Code
	}
	if c := up("new.mp3", "12345", 5); c != 200 {
		t.Fatalf("заливка: %d", c)
	}
	if _, err := os.Stat(filepath.Join(music, phoneDirName, "new.mp3")); err != nil {
		t.Fatal("файла нет в «С телефона»")
	}
	if c := up("new.mp3", "12345", 5); c != 200 {
		t.Fatal("повтор")
	}
	if m, _ := filepath.Glob(filepath.Join(music, phoneDirName, "*")); len(m) != 1 {
		t.Fatalf("дубль при повторной заливке: %v", m)
	}
	if c := up("..%2F..%2Fevil.mp3", "123", 3); c != 200 {
		t.Fatalf("имя с путём: %d", c)
	}
	if _, err := os.Stat(filepath.Join(music, phoneDirName, "evil.mp3")); err != nil {
		t.Fatal("файл с ../ должен лечь в «С телефона»")
	}
	if c := up("x.exe", "123", 3); c != 400 {
		t.Fatalf("не музыка: %d", c)
	}
	if c := up("short.mp3", "12", 5); c != 400 {
		t.Fatalf("оборванная заливка: %d", c)
	}
	if _, err := os.Stat(filepath.Join(music, phoneDirName, "short.mp3")); err == nil {
		t.Fatal("оборванный файл остался")
	}
	// с самого ПК заливать нельзя (только телефон), а смотреть — можно
	if w := call("PUT", "/api/sync/upload?name=a.mp3&size=1", "127.0.0.1:1", "localhost:8090", nil, "1", false); w.Code != 403 {
		t.Fatalf("заливка не с телефона: %d", w.Code)
	}
}

func itoa(n int) string { return strings.TrimSpace(strings.Repeat(" ", 0) + string(rune('0'+n))) }
