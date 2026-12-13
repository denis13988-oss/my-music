package main

import (
	"embed"
	"io/fs"
	"path"
	"strings"
)

// «Комната» → монитор стола: магазин и библиотека игр «Игротека».
// Код в web/room-store.js + .css (стол подгружает их сам), скриншоты игр — web/store/*.webp → /room-store/<имя>.

//go:embed web/room-store.js
var roomStoreJS []byte

//go:embed web/room-store.css
var roomStoreCSS []byte

//go:embed web/store
var roomStoreShots embed.FS

func init() {
	roomModules["/room-store.js"] = roomStoreJS
	roomModules["/room-store.css"] = roomStoreCSS
	_ = fs.WalkDir(roomStoreShots, "web/store", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		if b, e := roomStoreShots.ReadFile(p); e == nil {
			roomModules["/room-store/"+path.Base(p)] = b
		}
		return nil
	})
}

// Content-Type картинок, которые модули уголка кладут в roomModules ("" — не картинка).
func roomModType(p string) string {
	switch strings.ToLower(path.Ext(p)) {
	case ".webp":
		return "image/webp"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".png":
		return "image/png"
	}
	return ""
}
