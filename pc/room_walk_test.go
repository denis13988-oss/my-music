package main

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRoomWalkModule(t *testing.T) {
	w := httptest.NewRecorder()
	if !roomHandler(w, httptest.NewRequest("GET", "/room-walk.js", nil)) {
		t.Fatal("/room-walk.js: не обработан")
	}
	if w.Code != 200 || !strings.HasPrefix(w.Header().Get("Content-Type"), "text/javascript") || !strings.Contains(w.Body.String(), "RoomWalk") {
		t.Fatalf("/room-walk.js: %d %q", w.Code, w.Header().Get("Content-Type"))
	}
}
