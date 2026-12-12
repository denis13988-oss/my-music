package main

import _ "embed"

// Улица за окном музыкального уголка — отдельный модуль web/room-street.js и web/room-street.css.
// room.js сам подгружает /room-street.js (loadMods) и зовёт RoomStreet.draw в wxDraw; без модуля рисуется старая улица.

//go:embed web/room-street.js
var roomStreetJS []byte

//go:embed web/room-street.css
var roomStreetCSS []byte

func init() {
	roomModules["/room-street.js"] = roomStreetJS
	roomModules["/room-street.css"] = roomStreetCSS
}
