package main

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestRoomPaintAPI(t *testing.T) {
	dataDir = t.TempDir()
	call := func(method string, body []byte) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		if !roomHandler(w, httptest.NewRequest(method, "/api/room/paint", bytes.NewReader(body))) {
			t.Fatal("не обработано")
		}
		return w
	}
	if w := call(http.MethodGet, nil); w.Code != 204 {
		t.Fatalf("пустая стена: %d", w.Code)
	}
	if w := call(http.MethodPost, []byte("not png")); w.Code != 400 {
		t.Fatalf("не PNG принят: %d", w.Code)
	}
	png := append([]byte("\x89PNG\r\n\x1a\n"), make([]byte, 100)...)
	if w := call(http.MethodPost, png); w.Code != 200 {
		t.Fatalf("PNG не сохранён: %d %s", w.Code, w.Body)
	}
	if w := call(http.MethodGet, nil); w.Code != 200 || !bytes.Equal(w.Body.Bytes(), png) || w.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("PNG не вернулся: %d", w.Code)
	}
	if w := call(http.MethodPost, nil); w.Code != 200 {
		t.Fatalf("стирание: %d", w.Code)
	}
	if w := call(http.MethodGet, nil); w.Code != 204 {
		t.Fatalf("после стирания: %d", w.Code)
	}
	w := httptest.NewRecorder()
	if !roomHandler(w, httptest.NewRequest(http.MethodGet, "/room-paint.js", nil)) || w.Code != 200 || w.Body.Len() < 1000 {
		t.Fatalf("модуль не отдаётся: %d", w.Code)
	}
}
