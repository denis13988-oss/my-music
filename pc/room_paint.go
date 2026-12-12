package main

import (
	_ "embed"
	"bytes"
	"io"
	"net/http"
	"os"
	"path/filepath"
)

// «Комната» → рисунок на стене и гирлянды. Интерфейс в web/room-paint.js и web/room-paint.css (room.js подгружает их сам).
// Рисунок хранится отдельным PNG, чтобы большой файл не пересылать с каждым сохранением room.json.

//go:embed web/room-paint.js
var roomPaintJS []byte

//go:embed web/room-paint.css
var roomPaintCSS []byte

const roomPaintMax = 30 << 20

func init() {
	roomModules["/room-paint.js"] = roomPaintJS
	roomModules["/room-paint.css"] = roomPaintCSS
}

func roomPaintFile() string { return filepath.Join(dataDir, "room", "paint.png") }

var pngSig = []byte("\x89PNG\r\n\x1a\n")

// GET /api/room/paint — PNG рисунка (204, если стена чистая: без ошибки в консоли); POST — новый PNG, пустое тело — стереть.
func roomPaintHandler(w http.ResponseWriter, r *http.Request) bool {
	if r.URL.Path != "/api/room/paint" {
		return false
	}
	switch r.Method {
	case http.MethodGet, http.MethodHead:
		roomMu.Lock()
		b, err := os.ReadFile(roomPaintFile())
		roomMu.Unlock()
		if err != nil || !bytes.HasPrefix(b, pngSig) {
			w.Header().Set("Cache-Control", "no-cache")
			w.WriteHeader(http.StatusNoContent)
			return true
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = w.Write(b)
	case http.MethodPost:
		b, err := io.ReadAll(io.LimitReader(r.Body, roomPaintMax+1))
		if err != nil || len(b) > roomPaintMax || (len(b) > 0 && !bytes.HasPrefix(b, pngSig)) {
			writeJSON(w, 400, map[string]string{"error": "рисунок не сохранён: нужен PNG до 30 МБ"})
			return true
		}
		roomMu.Lock()
		if len(b) == 0 {
			err = os.Remove(roomPaintFile())
			if os.IsNotExist(err) {
				err = nil
			}
		} else {
			_ = os.MkdirAll(filepath.Dir(roomPaintFile()), 0o755)
			err = writeFileAtomic(roomPaintFile(), b)
		}
		roomMu.Unlock()
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": "не удалось сохранить рисунок"})
			return true
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
	}
	return true
}
