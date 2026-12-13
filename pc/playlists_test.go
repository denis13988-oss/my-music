package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func plSetup(t *testing.T) {
	t.Helper()
	dataDir = t.TempDir()
	plMu.Lock()
	playlists = nil
	plMu.Unlock()
}

type plResp struct {
	OK      bool        `json:"ok"`
	ID      string      `json:"id"`
	Added   int         `json:"added"`
	Error   string      `json:"error"`
	Skipped int         `json:"skipped"`
	List    []*Playlist `json:"list"`
}

func plPost(t *testing.T, body string) (int, plResp) {
	t.Helper()
	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPost, "/api/playlists", strings.NewReader(body))
	if !playlistsHandler(w, r) {
		t.Fatal("handler не взял /api/playlists")
	}
	var m plResp
	if err := json.Unmarshal(w.Body.Bytes(), &m); err != nil {
		t.Fatalf("ответ не JSON: %s", w.Body.String())
	}
	return w.Code, m
}

func plGet(t *testing.T) []*Playlist {
	t.Helper()
	w := httptest.NewRecorder()
	playlistsHandler(w, httptest.NewRequest(http.MethodGet, "/api/playlists", nil))
	var l []*Playlist
	if err := json.Unmarshal(w.Body.Bytes(), &l); err != nil {
		t.Fatalf("GET не JSON: %s", w.Body.String())
	}
	return l
}

func TestPlaylistsCRUD(t *testing.T) {
	plSetup(t)
	if l := plGet(t); len(l) != 0 {
		t.Fatalf("сначала пусто, а тут %d", len(l))
	}
	code, r := plPost(t, `{"op":"create","name":"  Дорога   домой ","ids":["a","b","a"]}`)
	if code != 200 || r.ID == "" {
		t.Fatalf("create: %d %+v", code, r)
	}
	id := r.ID
	p := plGet(t)[0]
	if p.Name != "Дорога домой" || !reflect.DeepEqual(p.IDs, []string{"a", "b"}) {
		t.Fatalf("create: %+v", p)
	}
	if _, r = plPost(t, `{"op":"add","id":"`+id+`","ids":["b","c","d"]}`); r.Added != 2 {
		t.Fatalf("add: повторы не добавляются, ждали 2, а %d", r.Added)
	}
	plPost(t, `{"op":"remove","id":"`+id+`","ids":["a"]}`)
	plPost(t, `{"op":"set","id":"`+id+`","ids":["d","b"]}`) // «c» не прислали — не теряется, уходит в конец
	if got := plGet(t)[0].IDs; !reflect.DeepEqual(got, []string{"d", "b", "c"}) {
		t.Fatalf("порядок: %v", got)
	}
	plPost(t, `{"op":"rename","id":"`+id+`","name":"Вечер"}`)
	if plGet(t)[0].Name != "Вечер" {
		t.Fatal("rename не сработал")
	}
	if code, r = plPost(t, `{"op":"rename","id":"`+id+`","name":"   "}`); code != 400 {
		t.Fatalf("пустое имя должно отклоняться: %d", code)
	}
	if code, _ = plPost(t, `{"op":"add","id":"nope","ids":["a"]}`); code != 400 {
		t.Fatalf("нет плейлиста: ждали 400, а %d", code)
	}
	// сохраняется на диск и читается заново
	if _, err := os.Stat(filepath.Join(dataDir, "playlists.json")); err != nil {
		t.Fatal("playlists.json не записан")
	}
	loadPlaylists()
	if l := plGet(t); len(l) != 1 || l[0].Name != "Вечер" {
		t.Fatalf("после перезагрузки: %+v", l)
	}
	plPost(t, `{"op":"delete","id":"`+id+`"}`)
	if code, _ = plPost(t, `{"op":"delete","id":"`+id+`"}`); code != 200 {
		t.Fatal("повторное удаление — не ошибка")
	}
	if l := plGet(t); len(l) != 0 {
		t.Fatalf("после удаления осталось %d", len(l))
	}
}

// Телефон без связи создаёт плейлист со своим номером (cid) и досылает правки пачкой, возможно дважды.
func TestPlaylistsOfflineBatch(t *testing.T) {
	plSetup(t)
	batch := `{"ops":[
		{"op":"create","cid":"loc1abc","name":"В машину","ids":["a"]},
		{"op":"add","id":"loc1abc","ids":["b"]},
		{"op":"add","id":"gone","ids":["c"]},
		{"op":"set","id":"loc1abc","ids":["b","a"]}]}`
	code, r := plPost(t, batch)
	if code != 200 || r.Skipped != 1 {
		t.Fatalf("пачка: %d %+v", code, r)
	}
	if _, r = plPost(t, batch); len(r.List) != 1 {
		t.Fatalf("повторная досылка не должна плодить плейлисты: %d", len(r.List))
	}
	p := r.List[0]
	if p.ID != "loc1abc" || !reflect.DeepEqual(p.IDs, []string{"b", "a"}) {
		t.Fatalf("после досылки: %+v", p)
	}
	// чужой мусор в номере — свой номер
	_, r = plPost(t, `{"op":"create","cid":"../../x","name":"x"}`)
	if r.ID == "../../x" || !plIDRe.MatchString(r.ID) {
		t.Fatalf("плохой cid принят: %q", r.ID)
	}
}

func TestPlaylistsSyncPlan(t *testing.T) {
	plSetup(t)
	plPost(t, `{"op":"create","name":"x","ids":["a","zz"]}`)
	m := plTrackSet()
	if !m["a"] || !m["zz"] || len(m) != 2 {
		t.Fatalf("plTrackSet: %v", m)
	}
}

func TestPlaylistsFolders(t *testing.T) {
	plSetup(t)
	root := t.TempDir()
	cfg.MusicDirs = []string{root}
	cfg.Library = ""
	mu.Lock()
	old := tracks
	tracks = map[string]*Track{
		"a": {ID: "a", path: filepath.Join(root, "Rock", "Album1", "02.mp3")},
		"b": {ID: "b", path: filepath.Join(root, "Rock", "Album1", "01.mp3")},
		"c": {ID: "c", path: filepath.Join(root, "Rock", "Album2", "01.mp3")},
		"d": {ID: "d", path: filepath.Join(root, "Pop", "x.mp3")},
		"e": {ID: "e", path: "/elsewhere/y.mp3"},
	}
	mu.Unlock()
	defer func() { mu.Lock(); tracks = old; mu.Unlock() }()
	w := httptest.NewRecorder()
	if !playlistsHandler(w, httptest.NewRequest(http.MethodGet, "/api/playlists/folders", nil)) {
		t.Fatal("handler не взял /api/playlists/folders")
	}
	var l []struct {
		Name string   `json:"name"`
		Rel  string   `json:"rel"`
		IDs  []string `json:"ids"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &l); err != nil {
		t.Fatalf("не JSON: %s", w.Body.String())
	}
	got := map[string][]string{}
	for _, f := range l {
		got[f.Name] = f.IDs
	}
	if !reflect.DeepEqual(got["Album1"], []string{"b", "a"}) || len(got["Rock"]) != 3 || len(got["Pop"]) != 1 || len(got[filepath.Base(root)]) != 4 {
		t.Fatalf("папки: %v", got)
	}
}
