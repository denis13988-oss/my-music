package main

import _ "embed"

// Кот музыкального уголка — отдельный модуль web/room-cat.js и web/room-cat.css.
// room.js сам подгружает /room-cat.js и /room-cat.css (loadMods); без них работает старый встроенный кот.

//go:embed web/room-cat.js
var roomCatJS []byte

//go:embed web/room-cat.css
var roomCatCSS []byte

func init() {
	roomModules["/room-cat.js"] = roomCatJS
	roomModules["/room-cat.css"] = roomCatCSS
}
