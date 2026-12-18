// Музыкальный сервер для ПК: раздаёт папку с музыкой плееру на телефоне и в окне на ПК.
package main

import (
	"crypto/sha1"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/dhowden/tag"
)

//go:embed web/index.html
var indexHTML []byte

const (
	httpPort = 8090
	udpPort  = 8091
)

var exts = map[string]string{
	".mp3": "audio/mpeg", ".flac": "audio/flac", ".m4a": "audio/mp4", ".aac": "audio/aac",
	".ogg": "audio/ogg", ".opus": "audio/ogg", ".wav": "audio/wav",
}

type Track struct {
	ID       string   `json:"id"`
	Artist   string   `json:"artist"`
	Album    string   `json:"album"`
	Title    string   `json:"title"`
	Ext      string   `json:"ext"`
	Cover    bool     `json:"cover"`
	No       int      `json:"no"`
	Plays    int      `json:"plays"`
	Last     int64    `json:"last"`
	Genres   []string `json:"genres,omitempty"` // жанры (ключи): из тегов или по исполнителю
	Year     int      `json:"year,omitempty"`
	Fav      bool     `json:"fav,omitempty"`
	Skips    int      `json:"skips,omitempty"`
	Feat     bool     `json:"feat,omitempty"` // звук уже проанализирован
	Orig     string   `json:"orig,omitempty"` // исполнитель из тегов, если объединён с другим (merge.go)
	OrigAlb  string   `json:"orig_album,omitempty"`
	rawArt   string
	rawAlb   string
	rawOK    bool
	rawGenre string
	tagGenre bool
	path     string
	file     string
}

type Stat struct {
	Plays    int   `json:"plays"`
	Last     int64 `json:"last"`
	Skips    int   `json:"skips,omitempty"`
	LastSkip int64 `json:"last_skip,omitempty"`
}

type Config struct {
	MusicDir  string   `json:"music_dir,omitempty"` // старый формат: одна папка
	MusicDirs []string `json:"music_dirs"`
	Library   string   `json:"library,omitempty"` // "folder" — только одна папка, иначе все папки
}

var (
	mu        sync.RWMutex
	tracks    = map[string]*Track{}
	stats     = map[string]*Stat{}
	cfg       Config
	scanning  bool
	scanAgain bool        // во время обхода попросили обойти ещё раз
	scanAbort atomic.Bool // прервать текущий обход: сменился источник библиотеки
	dataDir   string
)

// Фразы оператора: до 10 записей, каждая на своей клавише.
type Phrase struct {
	Title string `json:"title"`
	CType string `json:"ctype"`
	V     int64  `json:"v"`
}

var (
	phrases = map[string]*Phrase{}
	subsMu  sync.Mutex
	subs    = map[chan string]bool{}
)

func publish(msg string) {
	subsMu.Lock()
	defer subsMu.Unlock()
	for ch := range subs {
		select {
		case ch <- msg:
		default:
		}
	}
}

func phraseFile(n string) string { return filepath.Join(dataDir, "phrases", n) }

// Номер слота 1..10 из пути вида /api/phrase/3 или /api/phrase/3/title.
func slot(p, prefix string) (string, string) {
	rest := strings.TrimPrefix(p, prefix)
	n, tail, _ := strings.Cut(rest, "/")
	if i, err := strconv.Atoi(n); err != nil || i < 1 || i > 10 {
		return "", ""
	}
	return n, tail
}

func loadJSON(name string, v any) {
	b, err := os.ReadFile(filepath.Join(dataDir, name))
	if err == nil {
		_ = json.Unmarshal(b, v)
	}
}

func saveJSON(name string, v any) {
	b, _ := json.MarshalIndent(v, "", " ")
	tmp := filepath.Join(dataDir, name+".tmp")
	if os.WriteFile(tmp, b, 0o644) == nil {
		_ = os.Rename(tmp, filepath.Join(dataDir, name))
	}
}

type tagEntry struct {
	mod, size            int64
	artist, album, title string
	cover                bool
	no                   int
	genre                string // для жанров и радио
	year                 int
	yt                   bool   // скачан с YouTube (artistfix.go)
	ytAuto               string // исполнитель из автоописания YouTube Music
}

var (
	tagMu    sync.Mutex
	tagCache = map[string]tagEntry{} // теги уже прочитанных файлов, чтобы повторный обход был быстрым
)

func readTags(path string) (artist, album, title string, cover bool, no int) {
	st, err := os.Stat(path)
	if err != nil {
		return
	}
	tagMu.Lock()
	c, ok := tagCache[path]
	tagMu.Unlock()
	if ok && c.mod == st.ModTime().UnixNano() && c.size == st.Size() {
		return c.artist, c.album, c.title, c.cover, c.no
	}
	var genre, ytAuto string
	var year int
	var yt bool
	artist, album, title, cover, no, genre, year, yt, ytAuto = readTagsFile(path)
	tagMu.Lock()
	tagCache[path] = tagEntry{st.ModTime().UnixNano(), st.Size(), artist, album, title, cover, no, genre, year, yt, ytAuto}
	tagMu.Unlock()
	return
}

// Скачан ли с YouTube и исполнитель из автоописания (кэш readTags).
func tagYT(path string) (bool, string) {
	tagMu.Lock()
	defer tagMu.Unlock()
	c := tagCache[path]
	return c.yt, c.ytAuto
}

// Жанр и год из кэша тегов (заполняется в readTags).
func tagExtra(path string) (string, int) {
	tagMu.Lock()
	defer tagMu.Unlock()
	c := tagCache[path]
	return c.genre, c.year
}

// Следит за папками: появились или пропали файлы (например, докачался альбом) — библиотека обновляется сама.
func watch() {
	last := ""
	for ; ; time.Sleep(20 * time.Second) {
		dirs := libraryDirs()
		n, newest := 0, int64(0)
		for _, dir := range dirs {
			_ = filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
				if err != nil || d.IsDir() {
					return nil
				}
				if _, ok := exts[strings.ToLower(filepath.Ext(path))]; ok {
					n++
					if fi, err := d.Info(); err == nil && fi.ModTime().UnixNano() > newest {
						newest = fi.ModTime().UnixNano()
					}
				}
				return nil
			})
		}
		sig := fmt.Sprintf("%d/%d/%s", n, newest, strings.Join(dirs, "|"))
		if last != "" && sig != last {
			scan()
			publish("library")
		}
		last = sig
	}
}

func readTagsFile(path string) (artist, album, title string, cover bool, no int, genre string, year int, yt bool, ytAuto string) {
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()
	defer func() { _ = recover() }() // битые теги не должны ронять сервер
	m, err := tag.ReadFrom(f)
	if err != nil {
		return
	}
	disc, _ := m.Disc()
	track, _ := m.Track()
	yt, ytAuto = ytMeta(m)
	return strings.TrimSpace(m.Artist()), strings.TrimSpace(m.Album()), strings.TrimSpace(m.Title()), m.Picture() != nil, disc*1000 + track,
		strings.TrimSpace(m.Genre()), m.Year(), yt, ytAuto
}

func scan() int {
	mu.Lock()
	if scanning {
		scanAgain = true // обход уже идёт: после него пройдём ещё раз, уже по свежим настройкам
		mu.Unlock()
		return -1
	}
	scanning = true
	mu.Unlock()
	for {
		scanAbort.Store(false)
		found := scanDirs(libraryDirs())
		mu.Lock()
		if found != nil && !scanAgain {
			tracks = found
			hiddenTr = map[string]*Track{}
			applyMergesLocked() // объединённые и скрытые исполнители и альбомы (merge.go)
			scanning = false
			enrichLocked() // жанры для радио
			// новые треки привязанных папок — в любимые (likes.go)
			applyFavDirsLocked()
			mu.Unlock()
			wakeCovers()
			return len(found)
		}
		scanAgain = false // результат устарел (сменились папки или источник) — обходим заново
		mu.Unlock()
	}
}

// Обходит папки и собирает треки. nil — обход прерван: сменился источник библиотеки.
func scanDirs(dirs []string) map[string]*Track {
	found := map[string]*Track{}
	for _, dir := range dirs {
		_ = filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
			if scanAbort.Load() {
				return filepath.SkipAll
			}
			if err != nil || d.IsDir() {
				return nil
			}
			ext := strings.ToLower(filepath.Ext(path))
			if _, ok := exts[ext]; !ok {
				return nil
			}
			rel, _ := filepath.Rel(dir, path)
			rel = filepath.ToSlash(rel)
			sum := sha1.Sum([]byte(strings.ToLower(filepath.ToSlash(path))))
			name := filepath.Base(path)
			stem := strings.TrimSuffix(name, filepath.Ext(name))
			parts := strings.Split(rel, "/")
			album := ""
			artist, title := fileArtistTitle(stem) // "0055 - Исполнитель - Название" (artistfix.go)
			if len(parts) >= 3 { // Исполнитель/Альбом/трек
				if artist == "" && !junkArtist(parts[len(parts)-3]) {
					artist = parts[len(parts)-3]
				}
				album = parts[len(parts)-2]
			} else if len(parts) == 2 {
				album = parts[0]
			}
			ta, tal, tt, cover, no := readTags(path)
			if !cover { // нет картинки в тегах — ищем cover.jpg / folder.jpg в папке альбома
				cover = folderCover(filepath.Dir(path)) != ""
			}
			if ta != "" {
				artist = ta
			}
			if tal != "" {
				album = tal
			}
			if tt != "" {
				title = tt
			}
			yt, ytAuto := tagYT(path)
			artist, title = fixArtistTitle(artist, title, yt, ytAuto) // каналы YouTube, номера вместо имени
			id0 := hex.EncodeToString(sum[:])[:12]
			applyTrackFix(id0, &artist, &album, &title) // ручная правка пользователя важнее всего
			if title == "" {
				title = stem
			}
			if artist == "" {
				artist = "Неизвестный исполнитель"
			}
			id := hex.EncodeToString(sum[:])[:12]
			found[id] = &Track{ID: id, Artist: artist, Album: album, Title: title, Ext: ext, Cover: cover, No: no, path: path, file: name}
			found[id].rawGenre, found[id].Year = tagExtra(path)
			return nil
		})
	}
	if scanAbort.Load() {
		return nil
	}
	return found
}

func trackList() []Track {
	mu.RLock()
	defer mu.RUnlock()
	out := make([]Track, 0, len(tracks))
	for _, t := range tracks {
		c := *t
		if !c.Cover && (hasOnlineCover(c.tagArt(), c.tagAlb()) || hasManualCover(c.Album)) {
			c.Cover = true
		}
		if s := stats[t.ID]; s != nil {
			c.Plays, c.Last, c.Skips = s.Plays, s.Last, s.Skips
		}
		c.Fav = favs[t.ID] != 0
		c.Feat = feats[t.ID] != nil && feats[t.ID].Err == 0
		out = append(out, c)
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := out[i], out[j]
		if x, y := strings.ToLower(a.Artist), strings.ToLower(b.Artist); x != y {
			return x < y
		}
		if x, y := strings.ToLower(a.Album), strings.ToLower(b.Album); x != y {
			return x < y
		}
		if a.No != b.No {
			return a.No < b.No
		}
		return strings.ToLower(a.file) < strings.ToLower(b.file)
	})
	return out
}

func lanAddrs() []string {
	type addr struct {
		url     string
		virtual bool
	}
	var list []addr
	ifaces, _ := net.Interfaces()
	for _, ifc := range ifaces {
		if ifc.Flags&net.FlagUp == 0 || ifc.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := ifc.Addrs()
		for _, a := range addrs {
			if ipn, ok := a.(*net.IPNet); ok {
				if ip := ipn.IP.To4(); ip != nil && ip.IsPrivate() {
					list = append(list, addr{fmt.Sprintf("http://%s:%d", ip, httpPort), virtualLAN(ifc.Name, ip)})
				}
			}
		}
	}
	// Сначала настоящий Wi-Fi/Ethernet, адреса VirtualBox/WSL/Hyper-V — в конце:
	// телефон до них всё равно не достучится, а пробует адреса по порядку.
	sort.SliceStable(list, func(i, j int) bool { return !list[i].virtual && list[j].virtual })
	out := make([]string, 0, len(list))
	for _, a := range list {
		out = append(out, a.url)
	}
	return out
}

// Виртуальный сетевой адаптер (VirtualBox, WSL, Hyper-V, VMware, Docker): с телефона недоступен.
func virtualLAN(name string, ip net.IP) bool {
	n := strings.ToLower(name)
	for _, s := range []string{"virtualbox", "vbox", "vethernet", "wsl", "hyper-v", "vmware", "vmnet", "docker", "loopback", "npcap"} {
		if strings.Contains(n, s) {
			return true
		}
	}
	return ip[0] == 192 && ip[1] == 168 && ip[2] == 56 // сеть VirtualBox Host-Only по умолчанию
}

// Запрос сделан на самом ПК (а не телефоном и не чужим сайтом в браузере), см. remote.go.
func isLocal(r *http.Request) bool {
	return reqDevice(r) == nil && r.TLS == nil && trueLocal(r)
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func cleanDir(dir string) string {
	return filepath.Clean(strings.TrimSpace(strings.Trim(strings.TrimSpace(dir), `"`)))
}

// Добавляет папку с музыкой к библиотеке (уже добавленную не дублирует).
func addMusicDir(dir string) error {
	dir = cleanDir(dir)
	st, err := os.Stat(dir)
	if err != nil || !st.IsDir() {
		return fmt.Errorf("папка не найдена")
	}
	mu.Lock()
	have := false
	for _, d := range cfg.MusicDirs {
		if strings.EqualFold(d, dir) {
			have = true
		}
	}
	if !have {
		cfg.MusicDirs = append(cfg.MusicDirs, dir)
		saveJSON("config.json", cfg)
	}
	mu.Unlock()
	go scan()
	return nil
}

func removeMusicDir(dir string) {
	dir = cleanDir(dir)
	mu.Lock()
	var keep []string
	for _, d := range cfg.MusicDirs {
		if !strings.EqualFold(d, dir) {
			keep = append(keep, d)
		}
	}
	cfg.MusicDirs = keep
	saveJSON("config.json", cfg)
	mu.Unlock()
	go scan()
}

// Ищет на дисках папку, которую перетащили в окно: браузер сообщает только её имя и
// имена файлов внутри, поэтому сверяем и то и другое.
func findDropped(name string, files []string) string {
	if name == "" || strings.ContainsAny(name, `/\`) {
		return ""
	}
	deadline := time.Now().Add(6 * time.Second)
	matches := func(dir string) bool {
		for _, f := range files {
			if _, err := os.Stat(filepath.Join(dir, f)); err != nil {
				return false
			}
		}
		return true
	}
	skip := map[string]bool{"appdata": true, "windows": true, "program files": true, "program files (x86)": true,
		"programdata": true, "node_modules": true, "$recycle.bin": true, "system volume information": true}
	var found string
	var walk func(dir string, depth int)
	walk = func(dir string, depth int) {
		if found != "" || time.Now().After(deadline) {
			return
		}
		ents, err := os.ReadDir(dir)
		if err != nil {
			return
		}
		for _, e := range ents {
			if !e.IsDir() || strings.HasPrefix(e.Name(), ".") || skip[strings.ToLower(e.Name())] {
				continue
			}
			p := filepath.Join(dir, e.Name())
			if strings.EqualFold(e.Name(), name) && matches(p) {
				found = p
				return
			}
			if depth > 0 {
				walk(p, depth-1)
				if found != "" {
					return
				}
			}
		}
	}
	home, _ := os.UserHomeDir()
	if home != "" {
		walk(home, 5)
	}
	for _, root := range driveRoots() {
		walk(root, 4)
	}
	return found
}

func info(r *http.Request) map[string]any {
	lib, libDir := libraryMode(), libraryFolder()
	mu.RLock()
	defer mu.RUnlock()
	return map[string]any{"music_dirs": cfg.MusicDirs, "count": len(tracks), "scanning": scanning,
		"local": isLocal(r), "addrs": lanAddrs(), "can_pick": canPickFolder, "library": lib, "library_dir": libDir}
}

func handler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Range")
	w.Header().Set("Access-Control-Expose-Headers", "X-MM-Br")
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
	if r.Method == http.MethodOptions {
		w.WriteHeader(204)
		return
	}
	p := r.URL.Path
	get := r.Method == http.MethodGet || r.Method == http.MethodHead
	post := r.Method == http.MethodPost
	find := func(prefix string) *Track {
		mu.RLock()
		defer mu.RUnlock()
		return tracks[strings.TrimPrefix(p, prefix)]
	}
	switch {
	case get && (p == "/" || p == "/index.html"):
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = w.Write(indexHTML)
	case remoteHandler(w, r): // телефон вне дома: сопряжение и ключи (remote.go)
	case syncHandler(w, r): // синхронизация с телефоном (sync.go)
	case p == "/api/covers":
		coversHandler(w, r)
	case p == "/api/albumcover":
		albumCoverHandler(w, r)
	case likesHandler(w, r): // любимые треки: пачкой, папки, умный рандом (likes.go)
	case recsHandler(w, r): // избранное, радио, жанры (recs.go)
	case statsHandler(w, r): // статистика и награды треков (stats.go)
	case langHandler(w, r): // язык значка в трее (lang.go)
	case miniHandler(w, r): // мини-плеер поверх окон (mini.go)
	case roomHandler(w, r): // «Комната» (room.go)
	case soundHandler(w, r): // громкость треков для выравнивания (sound.go)
	case trackFixHandler(w, r): // ручная правка исполнителя и названия (artistfix.go)
	case mergeHandler(w, r): // объединение исполнителей (merge.go)
	case playlistsHandler(w, r): // плейлисты (playlists.go)
	case bandcampHandler(w, r): // Bandcamp: поиск и бесплатные загрузки (bandcamp.go)
	case strings.HasPrefix(p, "/api/fs/"):
		fsHandler(w, r)
	case strings.HasPrefix(p, "/api/slsk/"):
		slskHandler(w, r)
	case p == "/api/library":
		libraryHandler(w, r)
	case get && p == "/api/tracks":
		writeJSONGz(w, r, trackList()) // список большой: через мобильный интернет сжимаем
	case get && p == "/api/info":
		writeJSON(w, 200, info(r))
	case get && (strings.HasPrefix(p, "/stream/") || strings.HasPrefix(p, "/download/")):
		dl := strings.HasPrefix(p, "/download/")
		t := find(map[bool]string{true: "/download/", false: "/stream/"}[dl])
		if t == nil {
			writeJSON(w, 404, map[string]string{"error": "нет такого трека"})
			return
		}
		if !dl && serveTranscoded(w, r, t) { // сжатый поток для мобильного интернета (transcode.go)
			return
		}
		f, err := os.Open(t.path)
		if err != nil {
			writeJSON(w, 404, map[string]string{"error": "файл не найден"})
			return
		}
		defer f.Close()
		st, _ := f.Stat()
		w.Header().Set("Content-Type", exts[t.Ext])
		if dl {
			w.Header().Set("Content-Disposition", "attachment; filename*=UTF-8''"+url.PathEscape(t.file))
		}
		http.ServeContent(w, r, "", st.ModTime(), f)
	case get && strings.HasPrefix(p, "/cover/"):
		t := find("/cover/")
		if t == nil {
			http.NotFound(w, r)
			return
		}
		if n := thumbSize(r); n > 0 && serveCoverThumb(w, r, t, n) {
			return
		}
		serveCover(w, r, t)
	case post && strings.HasPrefix(p, "/api/play/"):
		t := find("/api/play/")
		if t == nil {
			writeJSON(w, 404, map[string]string{"error": "нет такого трека"})
			return
		}
		mu.Lock()
		s := stats[t.ID]
		if s == nil {
			s = &Stat{}
			stats[t.ID] = s
		}
		s.Plays++
		s.Last = time.Now().Unix()
		saveJSON("stats.json", stats)
		addHistory(t.ID, "play")
		if d := playDur(r); d > 0 {
			history[len(history)-1].D = d
		}
		n := s.Plays
		mu.Unlock()
		writeJSON(w, 200, map[string]any{"ok": true, "plays": n, "tier": tierOf(n)})
	case post && p == "/api/rescan":
		go scan()
		writeJSON(w, 200, map[string]bool{"ok": true})
	case post && p == "/api/config":
		if !isLocal(r) {
			writeJSON(w, 403, map[string]string{"error": "менять папку можно только на самом ПК"})
			return
		}
		var c struct {
			Add    string `json:"add"`
			Remove string `json:"remove"`
		}
		if json.NewDecoder(r.Body).Decode(&c) != nil {
			writeJSON(w, 400, map[string]string{"error": "неверный запрос"})
			return
		}
		if c.Remove != "" {
			removeMusicDir(c.Remove)
		}
		if c.Add != "" {
			if err := addUserDir(c.Add); err != nil {
				writeJSON(w, 400, map[string]string{"error": err.Error()})
				return
			}
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
	case post && p == "/api/dropfolder":
		if !isLocal(r) {
			writeJSON(w, 403, map[string]string{"error": "недоступно"})
			return
		}
		var d struct {
			Name  string   `json:"name"`
			Files []string `json:"files"`
		}
		_ = json.NewDecoder(r.Body).Decode(&d)
		if len(d.Files) > 12 {
			d.Files = d.Files[:12]
		}
		dir := findDropped(d.Name, d.Files)
		if dir == "" {
			writeJSON(w, 404, map[string]string{"error": "не нашёл эту папку на диске"})
			return
		}
		if err := addUserDir(dir); err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, map[string]any{"ok": true, "dir": dir, "library": libraryMode()})
	case post && p == "/api/pickfolder":
		if !isLocal(r) || !canPickFolder {
			writeJSON(w, 403, map[string]string{"error": "недоступно"})
			return
		}
		if dir := pickFolder(); dir != "" {
			if err := addUserDir(dir); err != nil {
				writeJSON(w, 400, map[string]string{"error": err.Error()})
				return
			}
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
	case get && p == "/api/phrases":
		mu.RLock()
		defer mu.RUnlock()
		writeJSON(w, 200, map[string]any{"phrases": phrases, "hotkeys": hotkeysOK})
	case get && strings.HasPrefix(p, "/phrase/"):
		n, _ := slot(p, "/phrase/")
		mu.RLock()
		ph := phrases[n]
		mu.RUnlock()
		if n == "" || ph == nil || ph.CType == "" {
			http.NotFound(w, r)
			return
		}
		f, err := os.Open(phraseFile(n))
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer f.Close()
		st, _ := f.Stat()
		w.Header().Set("Content-Type", ph.CType)
		w.Header().Set("Cache-Control", "no-cache")
		http.ServeContent(w, r, "", st.ModTime(), f)
	case get && p == "/api/events":
		// поток событий: нажатия глобальных горячих клавиш
		fl, ok := w.(http.Flusher)
		if !ok || !isLocal(r) {
			writeJSON(w, 403, map[string]string{"error": "недоступно"})
			return
		}
		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		ch := make(chan string, 8)
		subsMu.Lock()
		subs[ch] = true
		subsMu.Unlock()
		defer func() { subsMu.Lock(); delete(subs, ch); subsMu.Unlock() }()
		fmt.Fprint(w, ": ok\n\n")
		fl.Flush()
		ping := time.NewTicker(20 * time.Second)
		defer ping.Stop()
		for {
			select {
			case <-r.Context().Done():
				return
			case m := <-ch:
				fmt.Fprintf(w, "data: %s\n\n", m)
			case <-ping.C:
				fmt.Fprint(w, ": ping\n\n")
			}
			fl.Flush()
		}
	case (post || r.Method == http.MethodDelete) && strings.HasPrefix(p, "/api/phrase/"):
		n, tail := slot(p, "/api/phrase/")
		if n == "" || !isLocal(r) {
			writeJSON(w, 403, map[string]string{"error": "недоступно"})
			return
		}
		mu.Lock()
		defer mu.Unlock()
		ph := phrases[n]
		if ph == nil {
			ph = &Phrase{}
			phrases[n] = ph
		}
		switch {
		case r.Method == http.MethodDelete:
			_ = os.Remove(phraseFile(n))
			delete(phrases, n)
		case tail == "title":
			var b struct {
				Title string `json:"title"`
			}
			_ = json.NewDecoder(r.Body).Decode(&b)
			ph.Title = strings.TrimSpace(b.Title)
		case tail == "":
			data, err := io.ReadAll(io.LimitReader(r.Body, 30<<20))
			if err != nil || len(data) == 0 {
				writeJSON(w, 400, map[string]string{"error": "пустая запись"})
				return
			}
			_ = os.MkdirAll(filepath.Join(dataDir, "phrases"), 0o755)
			if os.WriteFile(phraseFile(n), data, 0o644) != nil {
				writeJSON(w, 500, map[string]string{"error": "не удалось сохранить"})
				return
			}
			ct := strings.Split(r.Header.Get("Content-Type"), ";")[0]
			if !strings.HasPrefix(ct, "audio/") && !strings.HasPrefix(ct, "video/") {
				ct = http.DetectContentType(data)
			}
			ph.CType, ph.V = ct, time.Now().UnixMilli()
		}
		saveJSON("phrases.json", phrases)
		writeJSON(w, 200, map[string]bool{"ok": true})
	case post && strings.HasPrefix(p, "/api/hotkey/"):
		if n, _ := slot(p, "/api/hotkey/"); n != "" && isLocal(r) {
			publish(n)
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
	default:
		writeJSON(w, 404, map[string]string{"error": "не найдено"})
	}
}

// Ответ на поиск сервера из приложения на телефоне.
func discovery() {
	pc, err := net.ListenPacket("udp4", fmt.Sprintf(":%d", udpPort))
	if err != nil {
		return
	}
	buf := make([]byte, 64)
	for {
		n, addr, err := pc.ReadFrom(buf)
		if err != nil {
			return
		}
		if strings.TrimSpace(string(buf[:n])) == "MUSICSRV?" {
			_, _ = pc.WriteTo([]byte(fmt.Sprintf("MUSICSRV:%d", httpPort)), addr)
		}
	}
}

func localURL() string { return fmt.Sprintf("http://localhost:%d", httpPort) }

func main() {
	if windowMode() { // процесс окна плеера (exe --window ...), см. window_windows.go
		return
	}
	dataDir = appDataDir() // datadir.go
	_ = os.MkdirAll(dataDir, 0o755)
	loadJSON("config.json", &cfg)
	loadJSON("stats.json", &stats)
	loadJSON("phrases.json", &phrases)
	loadRecs()
	loadFavDirs()
	loadTrackFixes() // ручные правки исполнителей и названий (artistfix.go)
	loadMerges() // объединения и скрытое (merge.go)
	loadPlaylists() // плейлисты (playlists.go)
	loadRemote()
	if cfg.MusicDir != "" && len(cfg.MusicDirs) == 0 {
		cfg.MusicDirs = []string{cfg.MusicDir}
	}
	cfg.MusicDir = ""
	if len(cfg.MusicDirs) == 0 {
		home, _ := os.UserHomeDir()
		cfg.MusicDirs = []string{filepath.Join(home, "Music")}
	}
	// Папку можно перетащить прямо на значок программы: она придёт сюда аргументом.
	var dropped []string
	for _, a := range os.Args[1:] {
		if st, err := os.Stat(a); err == nil && st.IsDir() {
			dropped = append(dropped, a)
		}
	}

	ln, err := net.Listen("tcp4", fmt.Sprintf(":%d", httpPort))
	if err != nil {
		// Уже запущен: передаём папки работающей программе и показываем окно плеера.
		for _, d := range dropped {
			b, _ := json.Marshal(map[string]string{"add": d})
			if resp, err := http.Post(localURL()+"/api/config", "application/json", strings.NewReader(string(b))); err == nil {
				resp.Body.Close()
			}
		}
		openPlayer()
		return
	}
	slskStart() // до первого обхода: в режиме «моя папка» нужна папка из настроек Soulseek
	coversStart()
	for _, d := range dropped {
		_ = addUserDir(d)
	}
	go scan()
	go watch()
	go discovery()
	go dzWorker()
	go func() { _ = http.Serve(ln, http.HandlerFunc(serveHTTP)) }() // serveHTTP: проверка ключа (remote.go)
	startTLS()                                                      // HTTPS для телефона вне дома (wan.go)
	runUI()
}
