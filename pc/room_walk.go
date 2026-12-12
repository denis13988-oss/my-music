package main

import _ "embed"

// «Комната» → монитор стола: прогулочные игры «Пляж» и «Лес» (бесконечная прогулка, упор на вид).
// Весь код в web/room-walk.js; room-desk.js подгружает его сам и зовёт RoomWalk[mode].draw.

//go:embed web/room-walk.js
var roomWalkJS []byte

func init() {
	roomModules["/room-walk.js"] = roomWalkJS
}
