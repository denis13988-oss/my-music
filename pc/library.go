package main

// Источник библиотеки: либо одна выбранная папка (та же, куда Soulseek складывает загрузки),
// либо все папки с музыкой, которые знает программа.

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"
)

const (
	libAll    = "all"    // все папки из списка «Папки с музыкой»
	libFolder = "folder" // только одна выбранная папка
)

func libraryMode() string {
	mu.RLock()
	defer mu.RUnlock()
	if cfg.Library == libFolder {
		return libFolder
	}
	return libAll
}

// Папка для режима «только моя папка». Её же использует Soulseek для загрузок.
func libraryFolder() string {
	slsk.mu.Lock()
	d := slsk.cfg.Dir
	slsk.mu.Unlock()
	if d == "" {
		d = slskDefaultDir()
	}
	return d
}

// Папки, из которых сейчас собирается библиотека. Вызывать без захваченного mu.
func libraryDirs() []string {
	var dirs []string
	if libraryMode() == libFolder {
		dirs = []string{libraryFolder()}
	} else {
		mu.RLock()
		dirs = append([]string(nil), cfg.MusicDirs...)
		mu.RUnlock()
	}
	return withFavDirs(dirs) // + привязанные любимые папки вне библиотеки (likes.go)
}

// Источник сменился: текущий обход (если идёт) бросаем, библиотеку собираем заново.
func rescanLibrary() {
	scanAbort.Store(true)
	scan()
	publish("library")
}

func setLibraryMode(mode string) {
	if mode != libFolder {
		mode = libAll
	}
	mu.Lock()
	changed := libraryModeLocked() != mode
	cfg.Library = mode
	saveJSON("config.json", cfg)
	mu.Unlock()
	if mode == libFolder {
		_ = os.MkdirAll(libraryFolder(), 0o755)
	}
	if changed {
		go rescanLibrary()
	}
}

func libraryModeLocked() string {
	if cfg.Library == libFolder {
		return libFolder
	}
	return libAll
}

// Делает папку «моей папкой»: в неё же пойдут загрузки Soulseek. Папка остаётся и в общем списке.
func setLibraryFolder(dir string) error {
	dir = cleanDir(dir)
	if dir == "" || dir == "." {
		return fmt.Errorf("папка не выбрана")
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return fmt.Errorf("не удалось создать папку %s", dir)
	}
	slsk.mu.Lock()
	slsk.cfg.Dir = dir
	saveJSON("soulseek.json", slsk.cfg)
	slsk.mu.Unlock()
	if libraryMode() == libFolder {
		scanAbort.Store(true) // старая папка больше не нужна
	}
	return addMusicDir(dir) // запускает обновление библиотеки
}

// Папка, которую человек сам добавил (кнопкой, перетаскиванием, путём): в режиме «моя папка»
// она становится этой папкой, иначе добавляется к общему списку.
func addUserDir(dir string) error {
	if libraryMode() == libFolder {
		return setLibraryFolder(dir)
	}
	return addMusicDir(dir)
}

// POST /api/library {"mode":"all"|"folder"} или {"pick":true} или {"dir":"D:\\Music"}
func libraryHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, 405, map[string]string{"error": "нужен POST"})
		return
	}
	if !isLocal(r) {
		writeJSON(w, 403, map[string]string{"error": "менять источник музыки можно только на самом ПК"})
		return
	}
	var c struct {
		Mode string `json:"mode"`
		Pick bool   `json:"pick"`
		Dir  string `json:"dir"`
	}
	if json.NewDecoder(r.Body).Decode(&c) != nil {
		writeJSON(w, 400, map[string]string{"error": "неверный запрос"})
		return
	}
	if c.Mode != "" {
		if c.Mode != libAll && c.Mode != libFolder {
			writeJSON(w, 400, map[string]string{"error": "неизвестный режим"})
			return
		}
		setLibraryMode(c.Mode)
	}
	dir := strings.TrimSpace(c.Dir)
	if c.Pick {
		if !canPickFolder {
			writeJSON(w, 403, map[string]string{"error": "выбрать папку можно только в программе на ПК"})
			return
		}
		if dir = pickFolder(); dir == "" {
			writeJSON(w, 200, map[string]any{"cancelled": true, "library": libraryMode(), "library_dir": libraryFolder()})
			return
		}
	}
	if dir != "" {
		if err := setLibraryFolder(dir); err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
	}
	writeJSON(w, 200, map[string]any{"ok": true, "library": libraryMode(), "library_dir": libraryFolder()})
}
