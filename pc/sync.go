// Синхронизация с телефоном (дома по Wi-Fi): что скачать на телефон и приём музыки с телефона.
//
//	GET  /api/sync/groups  — исполнители и альбомы с числом треков и размером (для выбора на телефоне)
//	POST /api/sync/plan    — {all, favs, artists[], albums[[исполнитель, альбом]]} → треки для телефона
//	POST /api/sync/have    — [{name, size, artist, title}] с телефона → какие из них на ПК ещё нет
//	PUT  /api/sync/upload?name=…&size=… — файл с телефона, кладётся в «С телефона» внутри библиотеки
//
// Доступ: телефон с ключом (см. remote.go) или сам ПК; загрузку файлов — только привязанный телефон.
package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
)

const phoneDirName = "С телефона"

var upMu sync.Mutex

func fileSize(path string) int64 {
	st, err := os.Stat(path)
	if err != nil {
		return 0
	}
	return st.Size()
}

type syncTrack struct {
	ID   string `json:"id"`
	Ext  string `json:"ext"`
	Size int64  `json:"size"`
}

type syncAlbum struct {
	Name  string `json:"name"`
	N     int    `json:"n"`
	Bytes int64  `json:"bytes"`
}

type syncArtist struct {
	Name   string       `json:"name"`
	N      int          `json:"n"`
	Bytes  int64        `json:"bytes"`
	Albums []*syncAlbum `json:"albums"`
}

func syncAllowed(r *http.Request) bool { return reqDevice(r) != nil || isLocal(r) }

// Снимок библиотеки: трек + путь (размеры читаем без захваченного mu).
func syncSnapshot() []Track {
	mu.RLock()
	defer mu.RUnlock()
	out := make([]Track, 0, len(tracks))
	for _, t := range tracks {
		c := *t
		c.Fav = favs[t.ID] != 0
		out = append(out, c)
	}
	return out
}

func syncHandler(w http.ResponseWriter, r *http.Request) bool {
	p := r.URL.Path
	if !strings.HasPrefix(p, "/api/sync/") {
		return false
	}
	if !syncAllowed(r) {
		writeJSON(w, 403, map[string]string{"error": "нужен привязанный телефон"})
		return true
	}
	switch {
	case r.Method == http.MethodGet && p == "/api/sync/groups":
		all := syncSnapshot()
		arts := map[string]*syncArtist{}
		var total, favBytes int64
		favN := 0
		plIn, plN, plBytes := plTrackSet(), 0, int64(0)
		for _, t := range all {
			sz := fileSize(t.path)
			total += sz
			if t.Fav {
				favN++
				favBytes += sz
			}
			if plIn[t.ID] {
				plN++
				plBytes += sz
			}
			a := arts[t.Artist]
			if a == nil {
				a = &syncArtist{Name: t.Artist}
				arts[t.Artist] = a
			}
			a.N++
			a.Bytes += sz
			var al *syncAlbum
			for _, x := range a.Albums {
				if x.Name == t.Album {
					al = x
				}
			}
			if al == nil {
				al = &syncAlbum{Name: t.Album}
				a.Albums = append(a.Albums, al)
			}
			al.N++
			al.Bytes += sz
		}
		list := make([]*syncArtist, 0, len(arts))
		for _, a := range arts {
			sort.Slice(a.Albums, func(i, j int) bool { return strings.ToLower(a.Albums[i].Name) < strings.ToLower(a.Albums[j].Name) })
			list = append(list, a)
		}
		sort.Slice(list, func(i, j int) bool { return strings.ToLower(list[i].Name) < strings.ToLower(list[j].Name) })
		writeJSONGz(w, r, map[string]any{"artists": list, "n": len(all), "bytes": total, "fav_n": favN, "fav_bytes": favBytes, "pl_n": plN, "pl_bytes": plBytes})
	case r.Method == http.MethodPost && p == "/api/sync/plan":
		var b struct {
			All     bool        `json:"all"`
			Favs    bool        `json:"favs"`
			Pls     bool        `json:"pls"` // треки из плейлистов
			Artists []string    `json:"artists"`
			Albums  [][2]string `json:"albums"`
		}
		if json.NewDecoder(io.LimitReader(r.Body, 4<<20)).Decode(&b) != nil {
			writeJSON(w, 400, map[string]string{"error": "неверный запрос"})
			return true
		}
		arts := map[string]bool{}
		for _, a := range b.Artists {
			arts[a] = true
		}
		albs := map[[2]string]bool{}
		for _, a := range b.Albums {
			albs[a] = true
		}
		var out []syncTrack
		var bytes int64
		pls := map[string]bool{}
		if b.Pls {
			pls = plTrackSet()
		}
		for _, t := range syncSnapshot() {
			if b.All || (b.Favs && t.Fav) || (b.Pls && pls[t.ID]) || arts[t.Artist] || albs[[2]string{t.Artist, t.Album}] {
				sz := fileSize(t.path)
				out = append(out, syncTrack{t.ID, t.Ext, sz})
				bytes += sz
			}
		}
		sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
		writeJSONGz(w, r, map[string]any{"tracks": out, "bytes": bytes})
	case r.Method == http.MethodPost && p == "/api/sync/have":
		var items []struct {
			Name   string `json:"name"`
			Size   int64  `json:"size"`
			Artist string `json:"artist"`
			Title  string `json:"title"`
		}
		if json.NewDecoder(io.LimitReader(r.Body, 8<<20)).Decode(&items) != nil {
			writeJSON(w, 400, map[string]string{"error": "неверный запрос"})
			return true
		}
		bySize := map[int64][]Track{}
		byTag := map[string]bool{}
		for _, t := range syncSnapshot() {
			bySize[fileSize(t.path)] = append(bySize[fileSize(t.path)], t)
			byTag[looseTag(t.Artist, t.Title)] = true
			if t.Orig != "" {
				byTag[looseTag(t.Orig, t.Title)] = true
			}
		}
		missing := []int{}
		for i, it := range items {
			if _, ok := exts[strings.ToLower(filepath.Ext(it.Name))]; !ok {
				continue // не музыка
			}
			dup := false
			for _, t := range bySize[it.Size] {
				if strings.EqualFold(t.file, filepath.Base(it.Name)) || looseTag(t.Artist, t.Title) == looseTag(it.Artist, it.Title) {
					dup = true
				}
			}
			if !dup && it.Title != "" && it.Artist != "" && byTag[looseTag(it.Artist, it.Title)] {
				dup = true // тот же трек в другом качестве — второй раз не нужен
			}
			if !dup && phoneFileExists(it.Name, it.Size) {
				dup = true // уже залит, но библиотека ещё не обновилась
			}
			if !dup {
				missing = append(missing, i)
			}
		}
		writeJSON(w, 200, map[string]any{"missing": missing})
	case (r.Method == http.MethodPut || r.Method == http.MethodPost) && p == "/api/sync/upload":
		if reqDevice(r) == nil {
			writeJSON(w, 403, map[string]string{"error": "только с привязанного телефона"})
			return true
		}
		name := phoneName(r.URL.Query().Get("name"))
		size, _ := strconv.ParseInt(r.URL.Query().Get("size"), 10, 64)
		if _, ok := exts[strings.ToLower(filepath.Ext(name))]; !ok || name == "" || size <= 0 || size > 2<<30 {
			writeJSON(w, 400, map[string]string{"error": "это не музыкальный файл"})
			return true
		}
		if phoneFileExists(name, size) {
			writeJSON(w, 200, map[string]any{"ok": true, "dup": true})
			return true
		}
		dir := phoneDir()
		if err := os.MkdirAll(dir, 0o755); err != nil {
			writeJSON(w, 500, map[string]string{"error": "не удалось создать папку"})
			return true
		}
		upMu.Lock()
		dst := freeName(dir, name)
		part := dst + ".part"
		f, err := os.Create(part)
		upMu.Unlock()
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": "не удалось сохранить"})
			return true
		}
		n, err := io.Copy(f, io.LimitReader(r.Body, size+1))
		f.Close()
		if err != nil || n != size {
			_ = os.Remove(part)
			writeJSON(w, 400, map[string]string{"error": fmt.Sprintf("файл пришёл не целиком (%d из %d)", n, size)})
			return true
		}
		if err := os.Rename(part, dst); err != nil {
			_ = os.Remove(part)
			writeJSON(w, 500, map[string]string{"error": "не удалось сохранить"})
			return true
		}
		writeJSON(w, 200, map[string]any{"ok": true, "file": filepath.Base(dst)})
	case r.Method == http.MethodPost && p == "/api/sync/done":
		go scan() // новые файлы с телефона — в библиотеку
		writeJSON(w, 200, map[string]bool{"ok": true})
	default:
		writeJSON(w, 404, map[string]string{"error": "не найдено"})
	}
	return true
}

// Папка для музыки с телефона: внутри библиотеки, чтобы файлы сразу попали в неё.
func phoneDir() string {
	dirs := libraryDirs()
	if len(dirs) == 0 {
		return filepath.Join(dataDir, phoneDirName)
	}
	return filepath.Join(dirs[0], phoneDirName)
}

func phoneFileExists(name string, size int64) bool {
	st, err := os.Stat(filepath.Join(phoneDir(), phoneName(name)))
	return err == nil && st.Size() == size
}

func looseTag(artist, title string) string {
	f := func(s string) string {
		return strings.Join(strings.Fields(strings.ToLower(s)), " ")
	}
	return f(artist) + "\x00" + f(title)
}

// Имя файла с телефона: без путей и запрещённых в Windows символов.
func phoneName(s string) string {
	s = filepath.Base(strings.ReplaceAll(s, "\\", "/"))
	s = strings.Map(func(c rune) rune {
		if c < 32 || strings.ContainsRune(`<>:"/\|?*`, c) {
			return '_'
		}
		return c
	}, s)
	s = strings.Trim(s, ". ")
	if r := []rune(s); len(r) > 150 {
		ext := filepath.Ext(s)
		s = string(r[:150-len([]rune(ext))]) + ext
	}
	if s == "" || s == "." || s == ".." {
		return ""
	}
	return s
}

// Свободное имя: «трек.mp3», «трек (2).mp3», …
func freeName(dir, name string) string {
	ext := filepath.Ext(name)
	base := strings.TrimSuffix(name, ext)
	p := filepath.Join(dir, name)
	for i := 2; ; i++ {
		if _, err := os.Stat(p); os.IsNotExist(err) {
			if _, err := os.Stat(p + ".part"); os.IsNotExist(err) {
				return p
			}
		}
		p = filepath.Join(dir, fmt.Sprintf("%s (%d)%s", base, i, ext))
	}
}
