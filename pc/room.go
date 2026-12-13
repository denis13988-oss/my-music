package main

import (
	"crypto/sha1"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// «Комната»: своя музыкальная комната. Весь интерфейс в web/room.js и web/room.css,
// сервер только отдаёт эти файлы и хранит состояние комнаты и загруженные фото.

//go:embed web/room.js
var roomJS []byte

//go:embed web/room.css
var roomCSS []byte

var roomMu sync.Mutex

// Дополнительные модули уголка (стол, предметы, кот…): каждый регистрирует свои файлы
// в init() своего .go-файла, например roomModules["/room-desk.js"] = roomDeskJS.
var roomModules = map[string][]byte{}

const roomMax = 40 << 20 // состояние вместе с рисунками на стенах

var roomPhotoExt = map[string]string{
	"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif",
}

func roomFile() string     { return filepath.Join(dataDir, "room.json") }
func roomPhotoDir() string { return filepath.Join(dataDir, "room", "photos") }

func roomHandler(w http.ResponseWriter, r *http.Request) bool {
	p := r.URL.Path
	get := r.Method == http.MethodGet || r.Method == http.MethodHead
	post := r.Method == http.MethodPost
	switch {
	case get && roomModules[p] != nil:
		ct := "text/javascript; charset=utf-8"
		if strings.HasSuffix(p, ".css") {
			ct = "text/css; charset=utf-8"
		}
		if t := roomModType(p); t != "" { // картинки модулей (скриншоты магазина игр)
			ct = t
		}
		w.Header().Set("Content-Type", ct)
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = w.Write(roomModules[p])
	case get && (p == "/room.js" || p == "/room.css"):
		ct, b := "text/javascript; charset=utf-8", roomJS
		if p == "/room.css" {
			ct, b = "text/css; charset=utf-8", roomCSS
		}
		w.Header().Set("Content-Type", ct)
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = w.Write(b)
	case get && p == "/api/room":
		roomMu.Lock()
		b, err := os.ReadFile(roomFile())
		roomMu.Unlock()
		if err != nil || !json.Valid(b) {
			b = []byte("{}")
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = w.Write(b)
	case post && p == "/api/room":
		b, err := io.ReadAll(io.LimitReader(r.Body, roomMax+1))
		if err != nil || len(b) > roomMax || !json.Valid(b) {
			writeJSON(w, 400, map[string]string{"error": "комната не сохранена: неверные данные"})
			return true
		}
		roomMu.Lock()
		err = writeFileAtomic(roomFile(), b)
		roomMu.Unlock()
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": "не удалось сохранить комнату"})
			return true
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
	case post && p == "/api/room/photo":
		b, err := io.ReadAll(io.LimitReader(r.Body, 15<<20+1))
		if err != nil || len(b) == 0 || len(b) > 15<<20 {
			writeJSON(w, 400, map[string]string{"error": "картинка пустая или больше 15 МБ"})
			return true
		}
		ext := roomPhotoExt[http.DetectContentType(b)]
		if ext == "" {
			writeJSON(w, 400, map[string]string{"error": "это не картинка (нужен JPG, PNG, WebP или GIF)"})
			return true
		}
		sum := sha1.Sum(b)
		name := hex.EncodeToString(sum[:10]) + ext
		_ = os.MkdirAll(roomPhotoDir(), 0o755)
		if err := os.WriteFile(filepath.Join(roomPhotoDir(), name), b, 0o644); err != nil {
			writeJSON(w, 500, map[string]string{"error": "не удалось сохранить картинку"})
			return true
		}
		writeJSON(w, 200, map[string]string{"url": "/room/photo/" + name})
	case get && strings.HasPrefix(p, "/room/photo/"):
		name := strings.TrimPrefix(p, "/room/photo/")
		if name == "" || name != filepath.Base(name) || strings.ContainsAny(name, `\/:`) || roomExtType(filepath.Ext(name)) == "" {
			http.NotFound(w, r)
			return true
		}
		f, err := os.Open(filepath.Join(roomPhotoDir(), name))
		if err != nil {
			http.NotFound(w, r)
			return true
		}
		defer f.Close()
		w.Header().Set("Content-Type", roomExtType(filepath.Ext(name)))
		w.Header().Set("Cache-Control", "max-age=31536000, immutable")
		http.ServeContent(w, r, "", time.Time{}, f)
	case roomPaintHandler(w, r): // рисунок на стене (room_paint.go)
	case roomCubeHandler(w, r): // мир игры «Кубоостров» (room_cube.go)
	default:
		return false
	}
	return true
}

func roomExtType(ext string) string {
	for ct, e := range roomPhotoExt {
		if e == ext {
			return ct
		}
	}
	return ""
}

// Запись через временный файл: если программу закроют посреди записи, старая комната не пропадёт.
func writeFileAtomic(path string, b []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
