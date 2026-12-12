package main

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRoomDeskModule(t *testing.T) {
	for _, c := range []struct{ path, ct, has string }{
		{"/room-desk.js", "text/javascript", "RoomDesk"},
		{"/room-desk.css", "text/css", ".dk-root"},
	} {
		w := httptest.NewRecorder()
		if !roomHandler(w, httptest.NewRequest("GET", c.path, nil)) {
			t.Fatalf("%s: не обработан", c.path)
		}
		if w.Code != 200 || !strings.HasPrefix(w.Header().Get("Content-Type"), c.ct) || !strings.Contains(w.Body.String(), c.has) {
			t.Fatalf("%s: %d %q", c.path, w.Code, w.Header().Get("Content-Type"))
		}
	}
	w := httptest.NewRecorder()
	if roomHandler(w, httptest.NewRequest("GET", "/room-nope.js", nil)) {
		t.Fatal("чужой путь не должен обрабатываться")
	}
}
