package main

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRoomStoreServed(t *testing.T) {
	for _, c := range []struct{ path, ct, want string }{
		{"/room-store.js", "text/javascript", "RoomStore"},
		{"/room-store.css", "text/css", ".st-root"},
	} {
		w := httptest.NewRecorder()
		if !roomHandler(w, httptest.NewRequest("GET", c.path, nil)) || w.Code != 200 || !strings.HasPrefix(w.Header().Get("Content-Type"), c.ct) || !strings.Contains(w.Body.String(), c.want) {
			t.Fatalf("%s: code %d type %q", c.path, w.Code, w.Header().Get("Content-Type"))
		}
	}
	n := 0
	for p, b := range roomModules {
		if !strings.HasPrefix(p, "/room-store/") {
			continue
		}
		n++
		w := httptest.NewRecorder()
		if !roomHandler(w, httptest.NewRequest("GET", p, nil)) || w.Code != 200 || w.Header().Get("Content-Type") != roomModType(p) || w.Body.Len() != len(b) {
			t.Fatalf("%s: code %d type %q", p, w.Code, w.Header().Get("Content-Type"))
		}
	}
	if n < 20 {
		t.Fatalf("скриншотов магазина мало: %d", n)
	}
	if roomModType("/x.js") != "" || roomModType("/a/B.WEBP") != "image/webp" {
		t.Fatal("roomModType")
	}
}
