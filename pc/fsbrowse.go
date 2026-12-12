package main

// Обзор папок для своего окна выбора папки в интерфейсе плеера:
// быстрые места (Музыка, Загрузки, Рабочий стол…), диски, список вложенных папок
// и создание новой папки. Доступно только с самого ПК.

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
)

type fsEntry struct {
	Name string `json:"name"`
	Path string `json:"path"`
	Kind string `json:"kind,omitempty"`
}

func fsPlaces() []fsEntry {
	home, _ := os.UserHomeDir()
	var out []fsEntry
	add := func(name, kind string, paths ...string) {
		for _, p := range paths {
			if st, err := os.Stat(p); err == nil && st.IsDir() {
				out = append(out, fsEntry{name, p, kind})
				return
			}
		}
	}
	if home != "" {
		add("Музыка", "music", filepath.Join(home, "Music"), filepath.Join(home, "OneDrive", "Music"))
		add("Загрузки", "downloads", filepath.Join(home, "Downloads"))
		add("Рабочий стол", "desktop", filepath.Join(home, "Desktop"), filepath.Join(home, "OneDrive", "Desktop"),
			filepath.Join(home, "OneDrive", "Рабочий стол"))
		add("Документы", "documents", filepath.Join(home, "Documents"), filepath.Join(home, "OneDrive", "Documents"),
			filepath.Join(home, "OneDrive", "Документы"))
		add("Папка пользователя", "home", home)
	}
	return out
}

func fsDrives() []fsEntry {
	var out []fsEntry
	if runtime.GOOS != "windows" {
		return []fsEntry{{"/", "/", "drive"}}
	}
	for _, r := range driveRoots() {
		out = append(out, fsEntry{"Диск " + strings.TrimSuffix(r, `:\`), r, "drive"})
	}
	return out
}

func fsSkip(name string) bool {
	l := strings.ToLower(name)
	return strings.HasPrefix(name, ".") || strings.HasPrefix(name, "$") || l == "system volume information" ||
		l == "recovery" || l == "config.msi" || l == "msocache" || l == "perflogs"
}

func fsList(dir string) (map[string]any, error) {
	dir = filepath.Clean(dir)
	ents, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	dirs := []fsEntry{}
	audio := 0
	for _, e := range ents {
		if fsSkip(e.Name()) {
			continue
		}
		p := filepath.Join(dir, e.Name())
		isDir := e.IsDir()
		if e.Type()&os.ModeSymlink != 0 {
			if st, err := os.Stat(p); err == nil {
				isDir = st.IsDir()
			}
		}
		if isDir {
			dirs = append(dirs, fsEntry{Name: e.Name(), Path: p})
		} else if _, ok := exts[strings.ToLower(filepath.Ext(e.Name()))]; ok {
			audio++
		}
	}
	sort.Slice(dirs, func(i, j int) bool { return strings.ToLower(dirs[i].Name) < strings.ToLower(dirs[j].Name) })
	parent := filepath.Dir(dir)
	if parent == dir {
		parent = ""
	}
	return map[string]any{"path": dir, "parent": parent, "dirs": dirs, "audio": audio}, nil
}

func fsHandler(w http.ResponseWriter, r *http.Request) {
	if !isLocal(r) {
		writeJSON(w, 403, map[string]string{"error": "выбирать папки можно только в программе на ПК"})
		return
	}
	switch {
	case r.Method == http.MethodGet && r.URL.Path == "/api/fs/list":
		dir := strings.TrimSpace(r.URL.Query().Get("path"))
		res := map[string]any{"places": fsPlaces(), "drives": fsDrives()}
		if dir == "" {
			res["path"] = ""
			writeJSON(w, 200, res)
			return
		}
		l, err := fsList(dir)
		if err != nil {
			writeJSON(w, 400, map[string]string{"error": "не удалось открыть папку"})
			return
		}
		for k, v := range l {
			res[k] = v
		}
		writeJSON(w, 200, res)
	case r.Method == http.MethodPost && r.URL.Path == "/api/fs/mkdir":
		var q struct{ Path, Name string }
		_ = json.NewDecoder(r.Body).Decode(&q)
		name := strings.TrimSpace(q.Name)
		if name == "" || strings.ContainsAny(name, `\/:*?"<>|`) || name == "." || name == ".." {
			writeJSON(w, 400, map[string]string{"error": "недопустимое имя папки"})
			return
		}
		p := filepath.Join(filepath.Clean(q.Path), name)
		if _, err := os.Stat(p); err == nil {
			writeJSON(w, 400, map[string]string{"error": "такая папка уже есть"})
			return
		}
		if err := os.Mkdir(p, 0o755); err != nil {
			writeJSON(w, 400, map[string]string{"error": "не удалось создать папку"})
			return
		}
		writeJSON(w, 200, map[string]string{"path": p})
	default:
		writeJSON(w, 404, map[string]string{"error": "не найдено"})
	}
}
