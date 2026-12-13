package main

import _ "embed"

// «Комната» → монитор стола: демо «Торсо» (3D на three.js): меню, карточки героев,
// мир будущей игры и бесконечный забег по коридорам станции «Колыбель-9».
// Весь код в web/room-torso.js; стол/магазин подгружают его сами (хук внешних игр EXTG),
// скриншоты магазина — web/store/torso-1..4.webp (их встраивает room_store.go).

//go:embed web/room-torso.js
var roomTorsoJS []byte

func init() {
	roomModules["/room-torso.js"] = roomTorsoJS
}
