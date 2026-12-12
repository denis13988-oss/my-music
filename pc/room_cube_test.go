package main

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRoomCubeAPI(t *testing.T) {
	dataDir = t.TempDir()
	call := func(method string, body []byte) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		if !roomHandler(w, httptest.NewRequest(method, "/api/room/cube", bytes.NewReader(body))) {
			t.Fatal("/api/room/cube: не обработано")
		}
		return w
	}
	if w := call(http.MethodGet, nil); w.Code != 204 {
		t.Fatalf("мира ещё нет: %d", w.Code)
	}
	if w := call(http.MethodPost, []byte("{битый json")); w.Code != 400 {
		t.Fatalf("битый JSON принят: %d", w.Code)
	}
	world := []byte(`{"v":1,"seed":12345,"edits":[100,0,101,17],"inv":[[7,3,0]]}`)
	if w := call(http.MethodPost, world); w.Code != 200 {
		t.Fatalf("мир не сохранён: %d %s", w.Code, w.Body)
	}
	if w := call(http.MethodGet, nil); w.Code != 200 || !bytes.Equal(w.Body.Bytes(), world) || w.Header().Get("Content-Type") != "application/json" {
		t.Fatalf("мир не вернулся: %d %q", w.Code, w.Body)
	}
	if w := call(http.MethodPut, world); w.Code != http.StatusMethodNotAllowed {
		t.Fatalf("PUT: %d", w.Code)
	}
	if w := call(http.MethodPost, nil); w.Code != 200 {
		t.Fatalf("удаление: %d", w.Code)
	}
	if w := call(http.MethodGet, nil); w.Code != 204 {
		t.Fatalf("после удаления: %d", w.Code)
	}
	w := httptest.NewRecorder()
	if !roomHandler(w, httptest.NewRequest(http.MethodGet, "/room-cube.js", nil)) || w.Code != 200 || !strings.Contains(w.Body.String(), "RoomCube") || !strings.HasPrefix(w.Header().Get("Content-Type"), "text/javascript") {
		t.Fatalf("модуль не отдаётся: %d", w.Code)
	}
}
