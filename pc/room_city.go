package main

import _ "embed"

// «Комната» → монитор стола: игра «Метеоград» (3D на three.js): город за окном,
// ракеты, метеориты и астероид, дома рушатся, потом город отстраивается.
// Весь код в web/room-city.js; room-desk.js подгружает его сам (хук внешних игр EXTG).

//go:embed web/room-city.js
var roomCityJS []byte

func init() {
	roomModules["/room-city.js"] = roomCityJS
}
