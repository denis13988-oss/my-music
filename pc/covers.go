// Обложки альбомов. Порядок поиска для трека:
//  1. картинка, встроенная в теги файла;
//  2. файл-картинка в папке альбома (cover.jpg, folder.jpg, front.png и т. п.);
//  3. обложка из открытых баз MusicBrainz и Cover Art Archive. Её ищет фоновый
//     обходчик (не чаще запроса в секунду, как просит MusicBrainz) и кладёт на диск
//     в %APPDATA%\MusicServer\covers, поэтому каждую обложку качаем один раз.
package main

import (
	"bytes"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/dhowden/tag"
)

// ---------- картинка в папке альбома ----------

var imgTypes = map[string]string{".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif"}

type dirCover struct {
	mod  int64
	file string
}

var (
	dirCoverMu sync.Mutex
	dirCovers  = map[string]dirCover{}
)

// Насколько имя файла похоже на обложку: 0 — не обложка. Чем больше, тем лучше.
// Произвольные картинки (фото, сканы буклета) не берём, чтобы в папке вроде «Загрузки»
// случайная фотография не стала обложкой всех треков.
func coverRank(name string) int {
	ext := strings.ToLower(filepath.Ext(name))
	if _, ok := imgTypes[ext]; !ok {
		return 0
	}
	stem := strings.ToLower(strings.TrimSuffix(name, filepath.Ext(name)))
	switch stem {
	case "cover", "folder", "front", "обложка":
		return 10
	case "albumart", "album", "artwork", "cover front", "front cover", "albumartlarge":
		return 8
	}
	for _, bad := range []string{"back", "inlay", "inside", "booklet", "tray", "disc", "cd", "small", "обратн"} {
		if strings.Contains(stem, bad) {
			return 0
		}
	}
	for _, good := range []string{"cover", "front", "folder", "albumart", "обложк"} {
		if strings.Contains(stem, good) {
			return 5
		}
	}
	return 0
}

// Путь к картинке-обложке в папке или "" если её нет. Результат кэшируется,
// пока папка не изменилась (добавили файл — у папки меняется время изменения).
func folderCover(dir string) string {
	st, err := os.Stat(dir)
	if err != nil {
		return ""
	}
	mod := st.ModTime().UnixNano()
	dirCoverMu.Lock()
	c, ok := dirCovers[dir]
	dirCoverMu.Unlock()
	if ok && c.mod == mod {
		return c.file
	}
	best, bestRank := "", 0
	if ents, err := os.ReadDir(dir); err == nil {
		for _, e := range ents {
			if e.IsDir() {
				continue
			}
			r := coverRank(e.Name())
			if r == 0 {
				continue
			}
			if fi, err := e.Info(); err != nil || fi.Size() == 0 || fi.Size() > 25<<20 {
				continue
			}
			if r > bestRank || (r == bestRank && strings.ToLower(e.Name()) < strings.ToLower(filepath.Base(best))) {
				best, bestRank = filepath.Join(dir, e.Name()), r
			}
		}
	}
	dirCoverMu.Lock()
	dirCovers[dir] = dirCover{mod, best}
	dirCoverMu.Unlock()
	return best
}

// ---------- отдача обложки ----------

func serveImageFile(w http.ResponseWriter, r *http.Request, path string) bool {
	f, err := os.Open(path)
	if err != nil {
		return false
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		return false
	}
	ct := imgTypes[strings.ToLower(filepath.Ext(path))]
	if ct == "" {
		ct = "image/jpeg"
	}
	w.Header().Set("Content-Type", ct)
	// no-cache + ETag: браузер каждый раз сверяется (ответ 304 без данных), поэтому
	// смена обложки видна сразу, а лишнего трафика нет
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("ETag", fmt.Sprintf(`"%x-%x-%x"`, sha1.Sum([]byte(path)), st.ModTime().UnixNano(), st.Size()))
	http.ServeContent(w, r, "", st.ModTime(), f)
	return true
}

func embeddedPicture(path string) (pic *tag.Picture) {
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer f.Close()
	defer func() {
		if recover() != nil { // битые теги не должны ронять сервер
			pic = nil
		}
	}()
	m, err := tag.ReadFrom(f)
	if err != nil {
		return nil
	}
	return m.Picture()
}

// Отдаёт обложку трека: своя (заданная вручную), из тегов, из папки или скачанная из интернета.
func serveCover(w http.ResponseWriter, r *http.Request, t *Track) {
	if fc := manualCoverFile(t.Album); fc != "" && serveImageFile(w, r, fc) {
		return
	}
	if st, err := os.Stat(t.path); err == nil {
		etag := fmt.Sprintf(`"e%x-%x-%x"`, sha1.Sum([]byte(t.path)), st.ModTime().UnixNano(), st.Size())
		if pic := embeddedPicture(t.path); pic != nil && len(pic.Data) > 0 {
			ct := pic.MIMEType
			if !strings.HasPrefix(ct, "image/") {
				ct = http.DetectContentType(pic.Data)
			}
			w.Header().Set("Cache-Control", "no-cache")
			w.Header().Set("ETag", etag)
			if strings.Contains(r.Header.Get("If-None-Match"), etag) {
				w.WriteHeader(http.StatusNotModified)
				return
			}
			w.Header().Set("Content-Type", ct)
			_, _ = w.Write(pic.Data)
			return
		}
	}
	if fc := folderCover(filepath.Dir(t.path)); fc != "" && serveImageFile(w, r, fc) {
		return
	}
	if fc := onlineCoverFile(t.tagArt(), t.tagAlb()); fc != "" && serveImageFile(w, r, fc) {
		return
	}
	w.Header().Set("Cache-Control", "no-cache")
	http.NotFound(w, r)
}

// ---------- обложки из интернета ----------

type onlineEntry struct {
	File string `json:"file,omitempty"` // имя файла в папке covers; пусто — не нашли
	T    int64  `json:"t"`              // когда искали (unix)
}

type coverSettings struct {
	Online bool `json:"online"`
}

var (
	coverMu     sync.Mutex
	onlineIdx   = map[string]onlineEntry{} // ключ: albumKey(исполнитель, альбом)
	coverCfg    = coverSettings{Online: true}
	coverGen    int64 // растёт, когда появилась новая обложка, — интерфейс тогда перечитывает список
	coverQueue  int   // сколько альбомов ещё ждут поиска
	coverWake   = make(chan struct{}, 1)
	mbBase      = "https://musicbrainz.org/ws/2"
	caaBase     = "https://coverartarchive.org"
	coverClient = &http.Client{Timeout: 25 * time.Second}
	mbPause     = 1100 * time.Millisecond
)

const coverRetry = 30 * 24 * 3600 // не найденную обложку пробуем снова через 30 дней

func coversDir() string { return filepath.Join(dataDir, "covers") }

// Нижний регистр, только буквы и цифры через пробел: «AC/DC» и «ac-dc» совпадут.
func loose(s string) string {
	var b strings.Builder
	space := false
	for _, r := range strings.ToLower(s) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			if space && b.Len() > 0 {
				b.WriteByte(' ')
			}
			b.WriteRune(r)
			space = false
		} else {
			space = true
		}
	}
	return b.String()
}

// Название без хвостов вроде «(Deluxe Edition)» или «[Remastered 2011]».
func baseTitle(s string) string {
	out := []rune{}
	depth := 0
	for _, r := range s {
		switch r {
		case '(', '[', '{':
			depth++
		case ')', ']', '}':
			if depth > 0 {
				depth--
			}
		default:
			if depth == 0 {
				out = append(out, r)
			}
		}
	}
	if t := strings.TrimSpace(string(out)); t != "" {
		return t
	}
	return s
}

// Основной исполнитель без «feat.», «&», запятых.
func mainArtist(s string) string {
	l := strings.ToLower(s)
	cut := len(s)
	for _, sep := range []string{" feat.", " feat ", " ft.", " ft ", " featuring ", " & ", ", ", "; ", " x ", " vs. ", " vs "} {
		if i := strings.Index(l, sep); i > 0 && i < cut {
			cut = i
		}
	}
	return strings.TrimSpace(s[:cut])
}

func albumKey(artist, album string) string { return loose(artist) + "\x00" + loose(album) }

func onlineCoverFile(artist, album string) string {
	coverMu.Lock()
	e, ok := onlineIdx[albumKey(artist, album)]
	coverMu.Unlock()
	if !ok || e.File == "" {
		return ""
	}
	return filepath.Join(coversDir(), e.File)
}

func hasOnlineCover(artist, album string) bool {
	coverMu.Lock()
	defer coverMu.Unlock()
	e, ok := onlineIdx[albumKey(artist, album)]
	return ok && e.File != ""
}

func saveCoverIndex() { // вызывать под coverMu
	_ = os.MkdirAll(coversDir(), 0o755)
	b, _ := json.Marshal(onlineIdx)
	p := filepath.Join(coversDir(), "index.json")
	if os.WriteFile(p+".tmp", b, 0o644) == nil {
		_ = os.Rename(p+".tmp", p)
	}
}

func coversStart() {
	loadJSON("covers.json", &coverCfg)
	if b, err := os.ReadFile(filepath.Join(coversDir(), "index.json")); err == nil {
		_ = json.Unmarshal(b, &onlineIdx)
	}
	// файлы могли удалить руками — такие записи забываем
	for k, e := range onlineIdx {
		if e.File != "" {
			if _, err := os.Stat(filepath.Join(coversDir(), e.File)); err != nil {
				delete(onlineIdx, k)
			}
		}
	}
	manualLoad()
	go coverWorker()
}

func wakeCovers() {
	select {
	case coverWake <- struct{}{}:
	default:
	}
}

type albumWant struct{ artist, album string }

// Альбомы без обложки, которые ещё не искали (или искали давно).
func albumsWithoutCover() []albumWant {
	mu.RLock()
	type acc struct {
		has     bool
		artists map[string]int
		name    string
	}
	byAlbum := map[string]*acc{}
	for _, t := range tracks {
		la := loose(t.tagAlb())
		if la == "" {
			continue
		}
		a := byAlbum[la]
		if a == nil {
			a = &acc{artists: map[string]int{}, name: t.tagAlb()}
			byAlbum[la] = a
		}
		if t.Cover {
			a.has = true
		}
		if ta := t.tagArt(); ta != "" && ta != "Неизвестный исполнитель" {
			a.artists[ta]++
		}
	}
	mu.RUnlock()

	now := time.Now().Unix()
	var out []albumWant
	coverMu.Lock()
	for _, a := range byAlbum {
		if a.has || len(a.artists) == 0 || hasManualCover(a.name) {
			continue
		}
		best, n := "", 0
		for ar, c := range a.artists {
			if c > n || (c == n && ar < best) {
				best, n = ar, c
			}
		}
		e, ok := onlineIdx[albumKey(best, a.name)]
		if ok && (e.File != "" || now-e.T < coverRetry) {
			continue
		}
		out = append(out, albumWant{best, a.name})
	}
	coverMu.Unlock()
	sort.Slice(out, func(i, j int) bool { return out[i].artist+out[i].album < out[j].artist+out[j].album })
	return out
}

func coverWorker() {
	time.Sleep(10 * time.Second) // даём библиотеке отсканироваться
	for {
		coverMu.Lock()
		on := coverCfg.Online
		coverMu.Unlock()
		if on {
			fetchMissingCovers()
		}
		select {
		case <-coverWake:
		case <-time.After(3 * time.Minute):
		}
	}
}

func fetchMissingCovers() {
	want := albumsWithoutCover()
	coverMu.Lock()
	coverQueue = len(want)
	coverMu.Unlock()
	defer func() { coverMu.Lock(); coverQueue = 0; coverMu.Unlock() }()
	for i, w := range want {
		coverMu.Lock()
		on := coverCfg.Online
		coverQueue = len(want) - i
		coverMu.Unlock()
		if !on {
			return
		}
		mbMu.Lock()
		data, err := findOnlineCover(w.artist, w.album)
		mbMu.Unlock()
		if errors.Is(err, errNet) {
			return // нет интернета или сервис недоступен — попробуем в следующий раз
		}
		e := onlineEntry{T: time.Now().Unix()}
		if err == nil && len(data) > 0 {
			sum := sha1.Sum([]byte(albumKey(w.artist, w.album)))
			ext := ".jpg"
			switch http.DetectContentType(data) {
			case "image/png":
				ext = ".png"
			case "image/webp":
				ext = ".webp"
			}
			name := hex.EncodeToString(sum[:10]) + ext
			_ = os.MkdirAll(coversDir(), 0o755)
			if os.WriteFile(filepath.Join(coversDir(), name), data, 0o644) == nil {
				e.File = name
			}
		}
		coverMu.Lock()
		onlineIdx[albumKey(w.artist, w.album)] = e
		if e.File != "" {
			coverGen++
		}
		saveCoverIndex()
		coverMu.Unlock()
	}
}

var errNet = errors.New("сеть недоступна")

func coverGet(u string, limit int64) ([]byte, int, error) {
	req, err := http.NewRequest(http.MethodGet, u, nil)
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("User-Agent", "MyMusic/1.3 ( local music player )")
	req.Header.Set("Accept", "application/json, image/*")
	resp, err := coverClient.Do(req)
	if err != nil {
		return nil, 0, fmt.Errorf("%w: %v", errNet, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == 503 || resp.StatusCode == 429 || resp.StatusCode >= 500 {
		return nil, resp.StatusCode, fmt.Errorf("%w: HTTP %d", errNet, resp.StatusCode)
	}
	if resp.StatusCode != 200 {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 1<<16))
		return nil, resp.StatusCode, nil
	}
	b, err := io.ReadAll(io.LimitReader(resp.Body, limit))
	if err != nil {
		return nil, 200, fmt.Errorf("%w: %v", errNet, err)
	}
	return b, 200, nil
}

// Число, которое MusicBrainz в разных версиях отдаёт то числом, то строкой.
type flexInt int

func (f *flexInt) UnmarshalJSON(b []byte) error {
	var n int
	if err := json.Unmarshal(bytes.Trim(b, `"`), &n); err != nil {
		*f = 0
		return nil
	}
	*f = flexInt(n)
	return nil
}

type mbResult struct {
	ReleaseGroups []struct {
		ID           string  `json:"id"`
		Score        flexInt `json:"score"`
		Title        string  `json:"title"`
		ArtistCredit []struct {
			Name   string `json:"name"`
			Artist struct {
				Name string `json:"name"`
			} `json:"artist"`
		} `json:"artist-credit"`
	} `json:"release-groups"`
}

func lucene(s string) string {
	r := strings.NewReplacer(`\`, `\\`, `"`, `\"`)
	return `"` + r.Replace(s) + `"`
}

func artistMatches(want string, credits []string) bool {
	w := loose(mainArtist(want))
	wFull := loose(want)
	for _, c := range credits {
		lc := loose(c)
		if lc == "" {
			continue
		}
		if lc == w || lc == wFull || strings.HasPrefix(wFull, lc+" ") || strings.HasPrefix(lc, w+" ") {
			return true
		}
	}
	return false
}

// Ищет альбом в MusicBrainz и скачивает переднюю обложку из Cover Art Archive.
// Берёт только уверенные совпадения по названию и исполнителю, чтобы не подставить чужую обложку.
func findOnlineCover(artist, album string) ([]byte, error) {
	title := baseTitle(album)
	q := "releasegroup:" + lucene(title) + " AND artist:" + lucene(mainArtist(artist))
	body, code, err := coverGet(mbBase+"/release-group/?fmt=json&limit=8&query="+url.QueryEscape(q), 2<<20)
	time.Sleep(mbPause)
	if err != nil {
		return nil, err
	}
	if code != 200 {
		return nil, nil
	}
	var res mbResult
	if json.Unmarshal(body, &res) != nil {
		return nil, nil
	}
	lt := loose(title)
	tried := 0
	for _, g := range res.ReleaseGroups {
		if g.Score < 85 || loose(baseTitle(g.Title)) != lt || g.ID == "" {
			continue
		}
		var credits []string
		for _, c := range g.ArtistCredit {
			credits = append(credits, c.Name, c.Artist.Name)
		}
		if !artistMatches(artist, credits) {
			continue
		}
		if tried++; tried > 3 {
			break
		}
		img, code, err := coverGet(caaBase+"/release-group/"+url.PathEscape(g.ID)+"/front-500", 12<<20)
		if err != nil {
			return nil, err
		}
		if code == 200 && len(img) > 100 && strings.HasPrefix(http.DetectContentType(img), "image/") {
			return img, nil
		}
	}
	return nil, nil
}

// /api/covers: состояние и переключатель поиска обложек в интернете.
func coversHandler(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet, http.MethodHead:
	case http.MethodPost:
		if !isLocal(r) {
			writeJSON(w, 403, map[string]string{"error": "менять можно только на самом ПК"})
			return
		}
		var b struct {
			Online *bool `json:"online"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&b)
		if b.Online != nil {
			coverMu.Lock()
			coverCfg.Online = *b.Online
			c := coverCfg
			coverMu.Unlock()
			saveJSON("covers.json", c)
			if c.Online {
				wakeCovers()
			}
		}
	default:
		writeJSON(w, 405, map[string]string{"error": "не поддерживается"})
		return
	}
	coverMu.Lock()
	found := 0
	for _, e := range onlineIdx {
		if e.File != "" {
			found++
		}
	}
	out := map[string]any{"online": coverCfg.Online, "gen": coverGen, "found": found, "queue": coverQueue}
	coverMu.Unlock()
	writeJSON(w, 200, out)
}
