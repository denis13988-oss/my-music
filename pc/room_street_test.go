package main

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRoomStreetServed(t *testing.T) {
	for _, p := range []string{"/room-street.js", "/room-street.css"} {
		w := httptest.NewRecorder()
		if !roomHandler(w, httptest.NewRequest("GET", p, nil)) || w.Code != 200 || w.Body.Len() == 0 {
			t.Fatalf("%s не отдаётся: %d", p, w.Code)
		}
	}
	if !strings.Contains(string(roomStreetJS), "window.RoomStreet") {
		t.Fatal("room-street.js без RoomStreet")
	}
}
