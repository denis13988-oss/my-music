package main

import (
	_ "embed"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
)

// «Комната» → монитор стола: игра «Кубоостров» (кубическая песочница на three.js).
// Весь код в web/room-cube.js; room-desk.js подгружает его сам (хук внешних игр EXTG).
// Мир хранится отдельным файлом room/cube.json: зерно генерации + правки игрока + инвентарь.

//go:embed web/room-cube.js
var roomCubeJS []byte

const roomCubeMax = 16 << 20

func init() {
	roomModules["/room-cube.js"] = roomCubeJS
}

func roomCubeFile() string { return filepath.Join(dataDir, "room", "cube.json") }

// GET /api/room/cube — сохранённый мир (204, если мира ещё нет); POST — новый снимок мира (JSON), пустое тело — удалить.
func roomCubeHandler(w http.ResponseWriter, r *http.Request) bool {
	if r.URL.Path != "/api/room/cube" {
		return false
	}
	switch r.Method {
	case http.MethodGet, http.MethodHead:
		roomMu.Lock()
		b, err := os.ReadFile(roomCubeFile())
		roomMu.Unlock()
		w.Header().Set("Cache-Control", "no-cache")
		if err != nil || !json.Valid(b) {
			w.WriteHeader(http.StatusNoContent)
			return true
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(b)
	case http.MethodPost:
		b, err := io.ReadAll(io.LimitReader(r.Body, roomCubeMax+1))
		if err != nil || len(b) > roomCubeMax || (len(b) > 0 && !json.Valid(b)) {
			writeJSON(w, 400, map[string]string{"error": "мир не сохранён: нужен JSON до 16 МБ"})
			return true
		}
		roomMu.Lock()
		if len(b) == 0 {
			err = os.Remove(roomCubeFile())
			if os.IsNotExist(err) {
				err = nil
			}
		} else {
			_ = os.MkdirAll(filepath.Dir(roomCubeFile()), 0o755)
			err = writeFileAtomic(roomCubeFile(), b)
		}
		roomMu.Unlock()
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": "не удалось сохранить мир"})
			return true
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
	}
	return true
}
