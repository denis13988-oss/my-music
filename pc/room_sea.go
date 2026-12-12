package main

import _ "embed"

// «Комната» → монитор стола: игра «Лачуга у моря» (3D на three.js, вид от третьего лица).
// Весь код в web/room-sea.js; room-desk.js подгружает его сам и зовёт RoomSea.draw.

//go:embed web/room-sea.js
var roomSeaJS []byte

func init() {
	roomModules["/room-sea.js"] = roomSeaJS
}
