package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func roomReq(method, path string, body []byte) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, bytes.NewReader(body))
	w := httptest.NewRecorder()
	if !roomHandler(w, r) {
		w.Code = -1
	}
	return w
}

func TestRoomStateAndFiles(t *testing.T) {
	old := dataDir
	dataDir = t.TempDir()
	defer func() { dataDir = old }()

	if w := roomReq("GET", "/api/room", nil); w.Code != 200 || strings.TrimSpace(w.Body.String()) != "{}" {
		t.Fatalf("пустая комната: %d %q", w.Code, w.Body.String())
	}
	st := []byte(`{"v":1,"wall":"brick","items":[{"u":"a","t":"cat"}]}`)
	if w := roomReq("POST", "/api/room", st); w.Code != 200 {
		t.Fatalf("сохранение: %d %s", w.Code, w.Body.String())
	}
	if w := roomReq("GET", "/api/room", nil); w.Body.String() != string(st) {
		t.Fatalf("комната не сохранилась: %s", w.Body.String())
	}
	if w := roomReq("POST", "/api/room", []byte("{битый")); w.Code != 400 {
		t.Fatalf("битый JSON принят: %d", w.Code)
	}
	if w := roomReq("GET", "/api/room", nil); w.Body.String() != string(st) {
		t.Fatal("битый JSON испортил комнату")
	}
	for _, p := range []string{"/room.js", "/room.css"} {
		if w := roomReq("GET", p, nil); w.Code != 200 || w.Body.Len() < 1000 {
			t.Fatalf("%s: %d, %d байт", p, w.Code, w.Body.Len())
		}
	}
	if w := roomReq("GET", "/api/other", nil); w.Code != -1 {
		t.Fatal("чужой путь перехвачен")
	}
}

func TestRoomPhoto(t *testing.T) {
	old := dataDir
	dataDir = t.TempDir()
	defer func() { dataDir = old }()

	png := []byte("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde")
	w := roomReq("POST", "/api/room/photo", png)
	var res struct{ URL, Error string }
	_ = json.Unmarshal(w.Body.Bytes(), &res)
	if w.Code != 200 || !strings.HasPrefix(res.URL, "/room/photo/") || !strings.HasSuffix(res.URL, ".png") {
		t.Fatalf("фото: %d %s", w.Code, w.Body.String())
	}
	if _, err := os.Stat(filepath.Join(dataDir, "room", "photos", strings.TrimPrefix(res.URL, "/room/photo/"))); err != nil {
		t.Fatal("файл фото не записан")
	}
	if w := roomReq("GET", res.URL, nil); w.Code != 200 || w.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("отдача фото: %d %s", w.Code, w.Header().Get("Content-Type"))
	}
	if w := roomReq("POST", "/api/room/photo", []byte("hello, not an image")); w.Code != 400 {
		t.Fatalf("не картинка принята: %d", w.Code)
	}
	for _, bad := range []string{"/room/photo/..%2f..%2froom.json", "/room/photo/x.exe", "/room/photo/"} {
		r := httptest.NewRequest("GET", "/", nil)
		r.URL.Path = strings.ReplaceAll(bad, "%2f", "/")
		w := httptest.NewRecorder()
		roomHandler(w, r)
		if w.Code != http.StatusNotFound {
			t.Fatalf("%s: ожидали 404, получили %d", bad, w.Code)
		}
	}
}
