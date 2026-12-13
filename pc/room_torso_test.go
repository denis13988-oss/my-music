package main

import (
	"bytes"
	"testing"
)

func TestRoomTorsoModule(t *testing.T) {
	b := roomModules["/room-torso.js"]
	if len(b) < 50000 || !bytes.Contains(b, []byte("window.RoomTorso")) || !bytes.Contains(b, []byte("dispose()")) {
		t.Fatalf("room-torso.js не встроен или неполный (%d байт)", len(b))
	}
	for i := 1; i <= 4; i++ {
		k := "/room-store/torso-" + string(rune('0'+i)) + ".webp"
		if len(roomModules[k]) < 5000 {
			t.Fatalf("нет скриншота %s", k)
		}
	}
}
