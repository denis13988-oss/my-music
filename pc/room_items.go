package main

import _ "embed"

// «Комната»: фигурки, консоли, растения и приколы на полках (web/room-items.js + .css).
// Отдаются через общий реестр модулей уголка roomModules (room.go).

//go:embed web/room-items.js
var roomItemsJS []byte

//go:embed web/room-items.css
var roomItemsCSS []byte

func init() {
	roomModules["/room-items.js"] = roomItemsJS
	roomModules["/room-items.css"] = roomItemsCSS
}
