package main

import _ "embed"

// «Комната» → стол с монитором, аквариумом, плазменным шаром и лава-лампой.
// Весь интерфейс в web/room-desk.js и web/room-desk.css; room.js подгружает их сам.

//go:embed web/room-desk.js
var roomDeskJS []byte

//go:embed web/room-desk.css
var roomDeskCSS []byte

func init() {
	roomModules["/room-desk.js"] = roomDeskJS
	roomModules["/room-desk.css"] = roomDeskCSS
}
