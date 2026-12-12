package main

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRoomCityModule(t *testing.T) {
	w := httptest.NewRecorder()
	if !roomHandler(w, httptest.NewRequest("GET", "/room-city.js", nil)) {
		t.Fatal("/room-city.js: не обработан")
	}
	if w.Code != 200 || !strings.HasPrefix(w.Header().Get("Content-Type"), "text/javascript") || !strings.Contains(w.Body.String(), "RoomCity") {
		t.Fatalf("/room-city.js: %d %q", w.Code, w.Header().Get("Content-Type"))
	}
}
