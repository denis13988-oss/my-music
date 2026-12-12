package main

import _ "embed"

// WebGL-слой музыкального уголка: three.js (MIT, см. web/three.LICENSE.txt) лежит внутри exe,
// интернет не нужен. room.js грузит эти файлы только когда включён флаг room3d.

//go:embed web/three.min.js
var roomThreeJS []byte

//go:embed web/room3d.js
var room3dJS []byte

func init() {
	roomModules["/three.min.js"] = roomThreeJS
	roomModules["/room3d.js"] = room3dJS
}
