package main

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRoomCatFiles(t *testing.T) {
	for p, want := range map[string]string{"/room-cat.js": "window.RoomCat", "/room-cat.css": ".rc-pick"} {
		w := httptest.NewRecorder()
		if !roomHandler(w, httptest.NewRequest("GET", p, nil)) || w.Code != 200 || !strings.Contains(w.Body.String(), want) {
			t.Fatalf("%s: %d", p, w.Code)
		}
	}
}
