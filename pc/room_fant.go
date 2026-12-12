package main

import _ "embed"

// «Комната» → монитор стола: игра «Хлеб и сталь» (фэнтези-выживание в городке, мобилизация, война, тюрьма).
// Весь код в web/room-fant.js; room-desk.js подгружает его через реестр внешних игр (EXTG) и зовёт RoomFant.draw.

//go:embed web/room-fant.js
var roomFantJS []byte

func init() {
	roomModules["/room-fant.js"] = roomFantJS
}
