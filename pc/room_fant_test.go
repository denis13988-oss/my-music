package main

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRoomFantModule(t *testing.T) {
	w := httptest.NewRecorder()
	if !roomHandler(w, httptest.NewRequest("GET", "/room-fant.js", nil)) {
		t.Fatal("/room-fant.js: не обработан")
	}
	if w.Code != 200 || !strings.HasPrefix(w.Header().Get("Content-Type"), "text/javascript") || !strings.Contains(w.Body.String(), "RoomFant") {
		t.Fatalf("/room-fant.js: %d %q", w.Code, w.Header().Get("Content-Type"))
	}
}
