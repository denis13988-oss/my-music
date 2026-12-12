package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func mergeSetup(t *testing.T) {
	t.Helper()
	dataDir = t.TempDir()
	mu.Lock()
	merges, amerges, hiddenSet, hiddenTr = map[string]string{}, map[string]string{}, hideSet{}, map[string]*Track{}
	tracks = map[string]*Track{
		"a": {ID: "a", Artist: "Death Grips", Album: "Exmilitary"},
		"b": {ID: "b", Artist: "Death Grips feat. Lil Ugly Mane", Album: "Live"},
		"c": {ID: "c", Artist: "Death Grips feat. Mike", Album: "Single"},
		"d": {ID: "d", Artist: "The Doors", Album: "L.A. Woman"},
	}
	applyMergesLocked()
	mu.Unlock()
}

func mergePost(t *testing.T, body string) (int, map[string]any) {
	t.Helper()
	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPost, "/api/merges", strings.NewReader(body))
	if !mergeHandler(w, r) {
		t.Fatal("handler не взял /api/merges")
	}
	var m map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &m)
	return w.Code, m
}

func artistOf(id string) (string, string) {
	mu.RLock()
	defer mu.RUnlock()
	return tracks[id].Artist, tracks[id].Orig
}

func TestMergeSplit(t *testing.T) {
	mergeSetup(t)
	if c, _ := mergePost(t, `{"from":"Death Grips feat. Lil Ugly Mane","to":"Death Grips"}`); c != 200 {
		t.Fatalf("merge: %d", c)
	}
	if a, o := artistOf("b"); a != "Death Grips" || o != "Death Grips feat. Lil Ugly Mane" {
		t.Fatalf("b: %q %q", a, o)
	}
	if a, o := artistOf("a"); a != "Death Grips" || o != "" {
		t.Fatalf("a: %q %q", a, o)
	}
	// файл сохранён
	if b, err := os.ReadFile(dataDir + "/merges.json"); err != nil || !strings.Contains(string(b), "Lil Ugly Mane") {
		t.Fatalf("merges.json: %v %s", err, b)
	}
	// трек из списка тоже идёт под новым именем, обложка ищется по тегам
	for _, tr := range trackList() {
		if tr.ID == "b" && (tr.Artist != "Death Grips" || tr.Orig == "") {
			t.Fatalf("trackList: %+v", tr)
		}
	}
	// объединение группы целиком: Death Grips → The Doors, потом отделяем одного
	mergePost(t, `{"from":"Death Grips feat. Mike","to":"Death Grips"}`)
	mergePost(t, `{"from":"Death Grips","to":"The Doors"}`)
	for _, id := range []string{"a", "b", "c", "d"} {
		if a, _ := artistOf(id); a != "The Doors" {
			t.Fatalf("%s: %q", id, a)
		}
	}
	mergePost(t, `{"split":"Death Grips"}`)
	if a, _ := artistOf("a"); a != "Death Grips" {
		t.Fatalf("split a: %q", a)
	}
	if a, _ := artistOf("b"); a != "The Doors" {
		t.Fatalf("b остался у The Doors: %q", a)
	}
	// разъединить всех у The Doors
	if c, _ := mergePost(t, `{"split_all":"The Doors"}`); c != 200 {
		t.Fatalf("split_all: %d", c)
	}
	for id, want := range map[string]string{"a": "Death Grips", "b": "Death Grips feat. Lil Ugly Mane", "c": "Death Grips feat. Mike", "d": "The Doors"} {
		if a, o := artistOf(id); a != want || o != "" {
			t.Fatalf("%s: %q %q", id, a, o)
		}
	}
	// «Отменить»: вернуть прежний список целиком
	mergePost(t, `{"from":"Death Grips feat. Mike","to":"The Doors"}`)
	if c, _ := mergePost(t, `{"set":[]}`); c != 200 {
		t.Fatalf("set: %d", c)
	}
	if a, _ := artistOf("c"); a != "Death Grips feat. Mike" {
		t.Fatalf("set c: %q", a)
	}
	mergePost(t, `{"set":[{"from":"Death Grips feat. Mike","to":"Death Grips"}]}`)
	if a, _ := artistOf("c"); a != "Death Grips" {
		t.Fatalf("set2 c: %q", a)
	}
	mergePost(t, `{"split":"Death Grips feat. Mike"}`)
	// бессмысленные запросы
	if c, _ := mergePost(t, `{"from":"The Doors","to":"The Doors"}`); c != 400 {
		t.Fatalf("self merge: %d", c)
	}
	if c, _ := mergePost(t, `{"split":"нет такого"}`); c != 400 {
		t.Fatalf("split unknown: %d", c)
	}
}

func TestMergeLoop(t *testing.T) {
	mergeSetup(t)
	mu.Lock()
	merges = map[string]string{"Death Grips": "The Doors", "The Doors": "Death Grips"} // испорченный файл
	applyMergesLocked()
	mu.Unlock()
	a, _ := artistOf("a") // не зависли — уже хорошо
	if a == "" {
		t.Fatal("пустое имя")
	}
}

// После повторного обхода библиотеки объединение применяется заново.
func TestMergeRescan(t *testing.T) {
	mergeSetup(t)
	mergePost(t, `{"from":"Death Grips feat. Mike","to":"Death Grips"}`)
	mu.Lock()
	tracks = map[string]*Track{"c": {ID: "c", Artist: "Death Grips feat. Mike"}}
	applyMergesLocked()
	mu.Unlock()
	if a, o := artistOf("c"); a != "Death Grips" || o != "Death Grips feat. Mike" {
		t.Fatalf("rescan: %q %q", a, o)
	}
}

func post(t *testing.T, path, body string) (int, map[string]any) {
	t.Helper()
	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
	r.RemoteAddr = "127.0.0.1:5555"
	r.Host = "localhost:8090"
	if !mergeHandler(w, r) {
		t.Fatalf("handler не взял %s", path)
	}
	var m map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &m)
	return w.Code, m
}

func albumOf(id string) (string, string) {
	mu.RLock()
	defer mu.RUnlock()
	return tracks[id].Album, tracks[id].OrigAlb
}

func TestMergeAlbums(t *testing.T) {
	mergeSetup(t)
	mu.Lock()
	tracks["e"] = &Track{ID: "e", Artist: "The Doors", Album: ""}
	applyMergesLocked()
	mu.Unlock()
	if c, _ := post(t, "/api/merges", `{"kind":"album","from":"Single","to":"Exmilitary"}`); c != 200 {
		t.Fatalf("album merge: %d", c)
	}
	if a, o := albumOf("c"); a != "Exmilitary" || o != "Single" {
		t.Fatalf("c: %q %q", a, o)
	}
	if a, _ := artistOf("c"); a != "Death Grips feat. Mike" {
		t.Fatalf("исполнитель не должен меняться: %q", a)
	}
	// с «Без альбома» объединять нельзя
	if c, _ := post(t, "/api/merges", `{"kind":"album","from":"Без альбома","to":"Live"}`); c != 400 {
		t.Fatalf("noalb: %d", c)
	}
	if c, _ := post(t, "/api/merges", `{"kind":"album","split":"Single"}`); c != 200 {
		t.Fatalf("album split: %d", c)
	}
	if a, o := albumOf("c"); a != "Single" || o != "" {
		t.Fatalf("c after split: %q %q", a, o)
	}
	// исполнительские объединения не задеты альбомными
	post(t, "/api/merges", `{"kind":"album","from":"Live","to":"Exmilitary"}`)
	_, m := post(t, "/api/merges", `{"kind":"album","set":[]}`)
	if l, _ := m["albums"].([]any); len(l) != 0 {
		t.Fatalf("undo album: %v", m)
	}
}

func TestHideAndTrash(t *testing.T) {
	mergeSetup(t)
	if c, _ := post(t, "/api/hidden", `{"name":"The Doors","on":true}`); c != 200 {
		t.Fatalf("hide: %d", c)
	}
	for _, tr := range trackList() {
		if tr.Artist == "The Doors" {
			t.Fatal("скрытый исполнитель в списке")
		}
	}
	// объединение со скрытым: присоединённый тоже скрывается
	post(t, "/api/merges", `{"from":"Death Grips feat. Mike","to":"The Doors"}`)
	mu.RLock()
	_, vis := tracks["c"]
	l := hiddenListLocked()
	mu.RUnlock()
	if vis || len(l["artists"]) != 1 || l["artists"][0].N != 2 {
		t.Fatalf("hidden list: %v vis=%v", l, vis)
	}
	post(t, "/api/hidden", `{"name":"The Doors","on":false}`)
	if a, _ := artistOf("d"); a != "The Doors" {
		t.Fatal("не вернулся")
	}
	if c, _ := post(t, "/api/hidden", `{"kind":"album","name":"Без альбома","on":true}`); c != 200 {
		t.Fatalf("hide noalb: %d", c)
	}
	if b, err := os.ReadFile(dataDir + "/hidden.json"); err != nil || !strings.Contains(string(b), "Без альбома") {
		t.Fatalf("hidden.json: %v %s", err, b)
	}
	// удаление в Корзину: подменяем, файлы не трогаем
	var got []string
	trashFiles = func(p []string) error { got = p; return nil }
	defer func() { trashFiles = trashPaths }()
	rescanLib = func() int { return 0 } // без фонового обхода: он гонялся бы с другими тестами
	defer func() { rescanLib = scan }()
	mu.Lock()
	tracks["a"].path = "/music/a.mp3"
	mu.Unlock()
	if c, m := post(t, "/api/trash", `{"kind":"album","name":"Exmilitary"}`); c != 200 || m["n"].(float64) != 1 {
		t.Fatalf("trash: %d %v", c, m)
	}
	mu.RLock()
	_, still := tracks["a"]
	mu.RUnlock()
	if still || len(got) != 1 || got[0] != "/music/a.mp3" {
		t.Fatalf("trash: still=%v got=%v", still, got)
	}
	// с телефона удалять нельзя
	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPost, "/api/trash", strings.NewReader(`{"name":"The Doors"}`))
	r.RemoteAddr = "192.168.1.5:5555"
	mergeHandler(w, r)
	if w.Code != 403 {
		t.Fatalf("remote trash: %d", w.Code)
	}
}

// Блок интерфейса не должен пропасть при чужих правках index.html.
func TestMergeUIPresent(t *testing.T) {
	s := string(indexHTML)
	for _, want := range []string{`<script id="mrg-js">`, `<style id="mrg-css">`, "mrgArtistTools(navArtist, src)", "mrgHint(gs)"} {
		if !strings.Contains(s, want) {
			t.Errorf("в index.html нет %q: перенакладывай _backup/патч-объединение/patch_ui.py", want)
		}
	}
}
