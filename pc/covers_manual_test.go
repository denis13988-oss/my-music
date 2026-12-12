package main

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
)

func TestManualCover(t *testing.T) {
	oldData := dataDir
	dataDir = t.TempDir()
	defer func() { dataDir = oldData }()
	manualMu.Lock()
	oldIdx := manualIdx
	manualIdx = map[string]string{}
	manualMu.Unlock()
	defer func() { manualMu.Lock(); manualIdx = oldIdx; manualMu.Unlock() }()

	png := append([]byte("\x89PNG\r\n\x1a\n"), make([]byte, 200)...)
	jpg := append([]byte("\xff\xd8\xff\xe0\x00\x10JFIF\x00"), make([]byte, 200)...)
	music := t.TempDir()
	tr := &Track{ID: "x", Artist: "Кино", Album: "Группа крови", path: filepath.Join(music, "1.mp3")}
	mu.Lock()
	oldTracks := tracks
	tracks = map[string]*Track{"x": tr}
	mu.Unlock()
	defer func() { mu.Lock(); tracks = oldTracks; mu.Unlock() }()

	do := func(method, q, ct string, body []byte) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "/api/albumcover?album="+q, bytes.NewReader(body))
		r.RemoteAddr = "127.0.0.1:5000"
		r.Host = "localhost:8090" // запросы с самого ПК идут на localhost (см. trueLocal)
		if ct != "" {
			r.Header.Set("Content-Type", ct)
		}
		w := httptest.NewRecorder()
		handler(w, r)
		return w
	}
	if w := do("POST", "%D0%93%D1%80%D1%83%D0%BF%D0%BF%D0%B0%20%D0%BA%D1%80%D0%BE%D0%B2%D0%B8", "image/png", []byte("not an image")); w.Code != 400 {
		t.Fatalf("не картинку надо отклонять, код %d", w.Code)
	}
	if w := do("POST", "%D0%93%D1%80%D1%83%D0%BF%D0%BF%D0%B0%20%D0%BA%D1%80%D0%BE%D0%B2%D0%B8", "image/png", png); w.Code != 200 {
		t.Fatalf("сохранение: %d %s", w.Code, w.Body)
	}
	if !hasManualCover("ГРУППА КРОВИ") {
		t.Fatal("своя обложка должна находиться без учёта регистра")
	}
	for _, c := range trackList() {
		if c.ID == "x" && !c.Cover {
			t.Fatal("трек с своей обложкой должен быть отмечен cover")
		}
	}
	rec := httptest.NewRecorder()
	serveCover(rec, httptest.NewRequest("GET", "/cover/x", nil), tr)
	if rec.Code != 200 || rec.Header().Get("Content-Type") != "image/png" || rec.Header().Get("ETag") == "" {
		t.Fatalf("отдача: %d %q", rec.Code, rec.Header().Get("Content-Type"))
	}
	etag := rec.Header().Get("ETag")
	req := httptest.NewRequest("GET", "/cover/x", nil)
	req.Header.Set("If-None-Match", etag)
	rec = httptest.NewRecorder()
	serveCover(rec, req, tr)
	if rec.Code != 304 {
		t.Fatalf("повторный запрос должен дать 304, получили %d", rec.Code)
	}
	// замена на JPG: новый ETag, старый файл убран
	if w := do("POST", "%D0%B3%D1%80%D1%83%D0%BF%D0%BF%D0%B0%20%D0%BA%D1%80%D0%BE%D0%B2%D0%B8", "image/jpeg", jpg); w.Code != 200 {
		t.Fatalf("замена: %d", w.Code)
	}
	rec = httptest.NewRecorder()
	serveCover(rec, req, tr)
	if rec.Code != 200 || rec.Header().Get("Content-Type") != "image/jpeg" {
		t.Fatalf("после замены ждём новую картинку, получили %d %q", rec.Code, rec.Header().Get("Content-Type"))
	}
	if files, _ := filepath.Glob(filepath.Join(manualDir(), "*.png")); len(files) != 0 {
		t.Fatalf("старая обложка осталась: %v", files)
	}
	// чужой компьютер в сети менять не может
	r := httptest.NewRequest("DELETE", "/api/albumcover?album=x", nil)
	r.RemoteAddr = "192.168.1.5:5000"
	w := httptest.NewRecorder()
	handler(w, r)
	if w.Code != 403 {
		t.Fatalf("из сети ждём 403, получили %d", w.Code)
	}
	if w := do("DELETE", "%D0%93%D1%80%D1%83%D0%BF%D0%BF%D0%B0%20%D0%BA%D1%80%D0%BE%D0%B2%D0%B8", "", nil); w.Code != 200 || hasManualCover("Группа крови") {
		t.Fatalf("удаление: %d", w.Code)
	}
	if w := do("GET", "x", "", nil); !strings.Contains(w.Body.String(), `"manual":false`) {
		t.Fatalf("GET: %s", w.Body)
	}
}

func TestManualCoverByURL(t *testing.T) {
	oldData := dataDir
	dataDir = t.TempDir()
	defer func() { dataDir = oldData }()
	manualMu.Lock()
	oldIdx := manualIdx
	manualIdx = map[string]string{}
	manualMu.Unlock()
	defer func() { manualMu.Lock(); manualIdx = oldIdx; manualMu.Unlock() }()

	png := append([]byte("\x89PNG\r\n\x1a\n"), make([]byte, 200)...)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/a.png" {
			w.Write(png)
			return
		}
		w.Write([]byte("<html>страница</html>"))
	}))
	defer srv.Close()
	post := func(body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("POST", "/api/albumcover?album=Album", strings.NewReader(body))
		r.RemoteAddr = "127.0.0.1:1"
		r.Host = "localhost:8090" // запросы с самого ПК идут на localhost (см. trueLocal)
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		handler(w, r)
		return w
	}
	if w := post(`{"url":"` + srv.URL + `/page"}`); w.Code != 400 {
		t.Fatalf("страница вместо картинки: %d", w.Code)
	}
	if w := post(`{"url":"file:///etc/passwd"}`); w.Code != 400 {
		t.Fatalf("не http-ссылка: %d", w.Code)
	}
	if w := post(`{"url":"` + srv.URL + `/a.png"}`); w.Code != 200 || !hasManualCover("album") {
		t.Fatalf("по ссылке: %d %s", w.Code, w.Body)
	}
}
