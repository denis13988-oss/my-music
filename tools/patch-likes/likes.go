package main

// «Любимые треки» (бывшее «Избранное») — сборка как Liked Songs в Spotify.
// Сами отметки ♥ лежат в favs (recs.go, favs.json). Здесь:
//   - пачкой: альбом, исполнитель, плейлист — POST /api/favs/bulk {ids, on};
//   - целой папкой: POST /api/favdirs {op:"add", dir | track, link} — все треки папки
//     в любимые; link — папка «привязана»: новые треки из неё попадают туда сами
//     (после каждого обхода библиотеки). Снятое ♥ у трека привязанной папки
//     запоминается (ex), чтобы трек не вернулся. {op:"remove", dir, unfav} — отвязать;
//     unfav — ещё и снять ♥ со всех треков папки. GET /api/favdirs — список.
//   - умный рандом: POST /api/smartshuffle {ids, first, add} — порядок без повторов
//     и без одного исполнителя/альбома подряд, с учётом ♥, прослушиваний и пропусков,
//     add — подмешать похожие треки из библиотеки (их id в added).

import (
	"encoding/json"
	"math"
	"math/rand"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"time"
)

type FavDir struct {
	Dir  string          `json:"dir"`
	T    int64           `json:"t"`
	Link bool            `json:"link"`
	Main bool            `json:"main,omitempty"` // «Папка любимой музыки» — настоящая папка на диске
	Ex   map[string]bool `json:"ex,omitempty"`   // треки, с которых сняли ♥ вручную
}

var favDirs []*FavDir // под mu

// Обход библиотеки после добавления папки (в тестах подменяется).
var favRescan = func() { scan(); publish("library") }

func loadFavDirs() {
	mu.Lock()
	loadJSON("favdirs.json", &favDirs)
	ensureMainFavDirLocked()
	mu.Unlock()
}

// Папка любимой музыки по умолчанию: Музыка\Любимая музыка.
func defaultMainDir() string {
	home, err := os.UserHomeDir()
	if err != nil || home == "" {
		return ""
	}
	return filepath.Join(home, "Music", "Любимая музыка")
}

// Есть главная папка любимой музыки и она существует на диске. mu захвачен.
func ensureMainFavDirLocked() {
	var m *FavDir
	for _, f := range favDirs {
		if f.Main {
			m = f
		}
	}
	if m == nil {
		d := defaultMainDir()
		if d == "" {
			return
		}
		if m = findFavDirLocked(d); m == nil {
			m = &FavDir{Dir: d, T: time.Now().Unix()}
			favDirs = append(favDirs, m)
		}
		m.Main, m.Link = true, true
		saveJSON("favdirs.json", favDirs)
	}
	_ = os.MkdirAll(m.Dir, 0o755)
}

// Системное окно выбора папки (Проводник). В тестах подменяется.
// MYMUSIC_FAVPICK_TEST — путь, который «выбирается» без окна (проверка интерфейса на Linux).
var favPick = func() string {
	if d := os.Getenv("MYMUSIC_FAVPICK_TEST"); d != "" {
		return d
	}
	return pickFolder()
}

// Открывает папку в Проводнике.
var openDir = func(d string) error {
	if runtime.GOOS == "windows" {
		return exec.Command("explorer", d).Start()
	}
	return exec.Command("xdg-open", d).Start()
}

func favCleanDir(d string) string {
	d = filepath.Clean(strings.TrimSpace(d))
	if d == "." {
		return ""
	}
	return d
}

func dirKey(d string) string {
	d = filepath.ToSlash(favCleanDir(d))
	if runtime.GOOS == "windows" {
		d = strings.ToLower(d)
	}
	return strings.TrimSuffix(d, "/")
}

// Папки библиотеки + привязанные любимые папки, которых в ней нет: любимая папка
// сама попадает в библиотеку и поиск (в режиме «моя папка» тоже). mu не захвачен.
func withFavDirs(dirs []string) []string {
	mu.RLock()
	defer mu.RUnlock()
	out := append([]string(nil), dirs...)
	for _, f := range favDirs {
		if !f.Link {
			continue
		}
		covered := false
		for _, d := range out {
			if dirKey(d) == dirKey(f.Dir) || inDir(f.Dir, d) {
				covered = true
				break
			}
		}
		if !covered {
			out = append(out, f.Dir)
		}
	}
	return out
}

// Трек лежит в папке d (или глубже).
func inDir(path, d string) bool {
	p, k := dirKey(path), dirKey(d)
	if k == "" {
		return false
	}
	if k == "/" || strings.HasSuffix(k, ":") { // корень диска
		return strings.HasPrefix(p, k+"/") || (k == "/" && strings.HasPrefix(p, "/"))
	}
	return strings.HasPrefix(p, k+"/")
}

func findFavDirLocked(d string) *FavDir {
	k := dirKey(d)
	for _, f := range favDirs {
		if dirKey(f.Dir) == k {
			return f
		}
	}
	return nil
}

// Добавляет в любимые треки привязанных папок (кроме снятых вручную). mu захвачен.
func applyFavDirsLocked() int {
	n := 0
	now := time.Now().Unix()
	for _, f := range favDirs {
		if !f.Link {
			continue
		}
		for id, t := range tracks {
			if favs[id] == 0 && !f.Ex[id] && inDir(t.path, f.Dir) {
				favs[id] = now
				n++
			}
		}
	}
	if n > 0 {
		saveJSON("favs.json", favs)
	}
	return n
}

// ♥ сняли или поставили вручную: для привязанных папок запоминаем исключение. mu захвачен.
func favDirMarkLocked(id string, on bool) {
	t := tracks[id]
	if t == nil {
		return
	}
	ch := false
	for _, f := range favDirs {
		if !inDir(t.path, f.Dir) {
			continue
		}
		if on && f.Ex[id] {
			delete(f.Ex, id)
			ch = true
		} else if !on && f.Link {
			if f.Ex == nil {
				f.Ex = map[string]bool{}
			}
			f.Ex[id] = true
			ch = true
		}
	}
	if ch {
		saveJSON("favdirs.json", favDirs)
	}
}

func setFavsLocked(ids []string, on bool) int {
	n := 0
	now := time.Now().Unix()
	for i, id := range ids {
		if tracks[id] == nil && favs[id] == 0 {
			continue
		}
		if on && favs[id] == 0 {
			favs[id] = now - int64(i) // порядок как в альбоме: первый трек — сверху
			n++
		} else if !on && favs[id] != 0 {
			delete(favs, id)
			n++
		}
		favDirMarkLocked(id, on)
	}
	if n > 0 {
		saveJSON("favs.json", favs)
	}
	return n
}

type favDirOut struct {
	Dir  string `json:"dir"`
	Name string `json:"name"`
	T    int64  `json:"t"`
	Link bool   `json:"link"`
	Main bool   `json:"main,omitempty"`
	N    int    `json:"n"`   // треков папки в библиотеке
	Fav  int    `json:"fav"` // из них в любимых
}

func favDirList() []favDirOut {
	mu.RLock()
	defer mu.RUnlock()
	out := []favDirOut{}
	for _, f := range favDirs {
		o := favDirOut{Dir: f.Dir, Name: filepath.Base(f.Dir), T: f.T, Link: f.Link, Main: f.Main}
		for id, t := range tracks {
			if inDir(t.path, f.Dir) {
				o.N++
				if favs[id] != 0 {
					o.Fav++
				}
			}
		}
		out = append(out, o)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Main != out[j].Main {
			return out[i].Main
		}
		return out[i].T > out[j].T
	})
	return out
}

// Папки библиотеки, которые можно добавить в любимые (выбор с телефона и ПК):
// каждая папка с треками и все папки над ней до корня библиотеки.
type favCand struct {
	Dir  string `json:"dir"`
	Name string `json:"name"`
	Rel  string `json:"rel"` // путь от корня библиотеки, для показа
	N    int    `json:"n"`
	Fav  int    `json:"fav"`
	In   bool   `json:"in"` // уже в любимых папках
}

func favCands() []favCand {
	roots := libraryDirs()
	mu.RLock()
	defer mu.RUnlock()
	m := map[string]*favCand{}
	for id, t := range tracks {
		if t.path == "" {
			continue
		}
		root := ""
		for _, r := range roots {
			if inDir(t.path, r) && len(r) > len(root) {
				root = r
			}
		}
		if root == "" {
			continue
		}
		for d := filepath.Dir(t.path); ; d = filepath.Dir(d) {
			k := dirKey(d)
			c := m[k]
			if c == nil {
				rel, _ := filepath.Rel(filepath.Dir(root), d)
				c = &favCand{Dir: d, Name: filepath.Base(d), Rel: filepath.ToSlash(rel), In: findFavDirLocked(d) != nil}
				m[k] = c
			}
			c.N++
			if favs[id] != 0 {
				c.Fav++
			}
			if dirKey(d) == dirKey(root) || filepath.Dir(d) == d {
				break
			}
		}
	}
	out := make([]favCand, 0, len(m))
	for _, c := range m {
		out = append(out, *c)
	}
	sort.Slice(out, func(i, j int) bool { return strings.ToLower(out[i].Rel) < strings.ToLower(out[j].Rel) })
	if len(out) > 5000 {
		out = out[:5000]
	}
	return out
}

/* ---------- умный рандом ---------- */

type SmartReq struct {
	IDs   []string `json:"ids"`
	First string   `json:"first"`
	Add   bool     `json:"add"`
}

func smartWeight(r *rt, now int64) float64 {
	w := 1.0
	if r.fav {
		w += .6
	}
	w += math.Min(.6, math.Log1p(float64(r.plays))*.15)
	w -= math.Min(.6, float64(r.skips)/float64(r.plays+r.skips+1)*.8)
	if r.last > 0 && now-r.last < 2*3600 { // только что играл — подальше
		w *= .4
	}
	return math.Max(.15, w)
}

// Раскладывает так, чтобы один исполнитель (и альбом) не шёл подряд, по возможности
// и через один. Порядок внутри — уже случайный с весами.
func declump(in []*rt) []*rt {
	pool := append([]*rt(nil), in...)
	out := make([]*rt, 0, len(in))
	left := map[string]int{}
	for _, r := range pool {
		left[r.art]++
	}
	for len(pool) > 0 {
		best, bestScore := 0, -1
		// если один исполнитель занимает больше половины оставшегося — ставим его при
		// каждой возможности, иначе в конце он пойдёт подряд
		must := ""
		for a, n := range left {
			if n*2 >= len(pool)+1 && (len(out) == 0 || out[len(out)-1].art != a) {
				must = a
			}
		}
		look := len(pool)
		if look > 60 && must == "" {
			look = 60
		}
		for i := 0; i < look; i++ {
			r := pool[i]
			if must != "" {
				if r.art == must {
					best = i
					break
				}
				continue
			}
			s := 3
			if n := len(out); n > 0 {
				if out[n-1].art == r.art {
					s = 0
				} else if out[n-1].alb == r.alb {
					s = 1
				} else if n > 1 && out[n-2].art == r.art {
					s = 2
				}
			}
			if s > bestScore {
				best, bestScore = i, s
				if s == 3 {
					break
				}
			}
		}
		left[pool[best].art]--
		out = append(out, pool[best])
		pool = append(pool[:best], pool[best+1:]...)
	}
	return out
}

func smartShuffle(req SmartReq) (ids []string, added []string) {
	c := buildCtx()
	now := time.Now().Unix()
	rng := rand.New(rand.NewSource(time.Now().UnixNano()))
	seen := map[string]bool{}
	var list []*rt
	var first *rt
	for _, id := range req.IDs {
		r := c.byID[id]
		if r == nil || seen[id] {
			continue
		}
		seen[id] = true
		if id == req.First {
			first = r
			continue
		}
		list = append(list, r)
	}
	// взвешенная случайная перестановка (Efraimidis–Spirakis)
	keys := map[*rt]float64{}
	for _, r := range list {
		keys[r] = math.Pow(rng.Float64(), 1/smartWeight(r, now))
	}
	sort.SliceStable(list, func(i, j int) bool { return keys[list[i]] > keys[list[j]] })
	if first != nil {
		list = append([]*rt{first}, list...)
	}
	list = declump(list)
	if first != nil && list[0] != first { // первый трек — тот, что выбрали
		for i, r := range list {
			if r == first {
				list = append(list[:i], list[i+1:]...)
				break
			}
		}
		list = append([]*rt{first}, list...)
	}

	if req.Add && len(list) >= 3 {
		k := len(list) / 4
		if k < 1 {
			k = 1
		}
		if k > 40 {
			k = 40
		}
		// образец списка, с которым сравниваем кандидатов
		sample := append([]*rt(nil), list...)
		rng.Shuffle(len(sample), func(i, j int) { sample[i], sample[j] = sample[j], sample[i] })
		if len(sample) > 24 {
			sample = sample[:24]
		}
		type cand struct {
			r *rt
			s float64
		}
		var cs []cand
		for _, r := range c.items {
			if seen[r.t.ID] {
				continue
			}
			if r.skips > 2 && r.skips > r.plays { // явно не заходит
				continue
			}
			s := 0.0
			for _, x := range sample {
				s += c.sim(r, x)
			}
			s /= float64(len(sample))
			if s < .1 {
				continue
			}
			s += .08*c.affinity(r) + rng.Float64()*.06
			cs = append(cs, cand{r, s})
		}
		sort.Slice(cs, func(i, j int) bool { return cs[i].s > cs[j].s })
		perArt := map[string]int{}
		var pick []*rt
		for _, x := range cs {
			if len(pick) >= k {
				break
			}
			if perArt[x.r.art] >= 2 {
				continue
			}
			perArt[x.r.art]++
			pick = append(pick, x.r)
		}
		rng.Shuffle(len(pick), func(i, j int) { pick[i], pick[j] = pick[j], pick[i] })
		// вставляем примерно через каждые 3–4 трека, не рядом с тем же исполнителем
		var out []*rt
		pi := 0
		nextAt := 3 + rng.Intn(2)
		for i, r := range list {
			out = append(out, r)
			if pi >= len(pick) || i+1 < nextAt {
				continue
			}
			p := pick[pi]
			if r.art == p.art || (i+1 < len(list) && list[i+1].art == p.art) {
				continue // рядом тот же исполнитель — вставим чуть дальше
			}
			out = append(out, p)
			added = append(added, p.t.ID)
			pi++
			nextAt = i + 1 + 3 + rng.Intn(3)
		}
		list = out
	}
	for _, r := range list {
		ids = append(ids, r.t.ID)
	}
	return ids, added
}

/* ---------- HTTP ---------- */

func likesHandler(w http.ResponseWriter, r *http.Request) bool {
	p := r.URL.Path
	get := r.Method == http.MethodGet
	post := r.Method == http.MethodPost
	switch {
	case post && p == "/api/favs/bulk":
		var b struct {
			IDs []string `json:"ids"`
			On  bool     `json:"on"`
		}
		if json.NewDecoder(r.Body).Decode(&b) != nil || len(b.IDs) > 100000 {
			writeJSON(w, 400, map[string]string{"error": "неверный запрос"})
			return true
		}
		mu.Lock()
		n := setFavsLocked(b.IDs, b.On)
		mu.Unlock()
		writeJSON(w, 200, map[string]any{"ok": true, "n": n})
	case get && p == "/api/favdirs":
		writeJSON(w, 200, favDirList())
	case get && p == "/api/favdirs/cands":
		writeJSON(w, 200, favCands())
	case post && p == "/api/favdirs":
		var b struct {
			Op    string `json:"op"`
			Dir   string `json:"dir"`
			Track string `json:"track"`
			Link  bool   `json:"link"`
			Unfav bool   `json:"unfav"`
			As    string `json:"as"` // для op "pick": "add" или "main"
		}
		if json.NewDecoder(r.Body).Decode(&b) != nil {
			writeJSON(w, 400, map[string]string{"error": "неверный запрос"})
			return true
		}
		if b.Op == "pick" { // системное окно выбора папки на ПК, потом как add/main
			if !isLocal(r) || (!canPickFolder && os.Getenv("MYMUSIC_FAVPICK_TEST") == "") {
				writeJSON(w, 403, map[string]string{"error": "выбрать папку можно только в программе на ПК"})
				return true
			}
			d := favPick()
			if d == "" {
				writeJSON(w, 200, map[string]any{"ok": true, "cancel": true})
				return true
			}
			b.Dir, b.Op, b.Link = d, "add", true
			if b.As == "main" {
				b.Op = "main"
			}
		}
		if b.Op == "main" || b.Op == "open" {
			if !isLocal(r) {
				writeJSON(w, 403, map[string]string{"error": "менять можно только на самом ПК"})
				return true
			}
			dir := favCleanDir(b.Dir)
			if dir == "" || !filepath.IsAbs(dir) {
				writeJSON(w, 400, map[string]string{"error": "папка не выбрана"})
				return true
			}
			if b.Op == "open" {
				mu.RLock()
				known := findFavDirLocked(dir) != nil
				mu.RUnlock()
				if !known {
					writeJSON(w, 404, map[string]string{"error": "папка не найдена"})
					return true
				}
				_ = os.MkdirAll(dir, 0o755)
				if err := openDir(dir); err != nil {
					writeJSON(w, 500, map[string]string{"error": err.Error()})
					return true
				}
				writeJSON(w, 200, map[string]any{"ok": true})
				return true
			}
			if err := os.MkdirAll(dir, 0o755); err != nil {
				writeJSON(w, 400, map[string]string{"error": "не удалось создать папку " + dir})
				return true
			}
			mu.Lock()
			for _, f := range favDirs {
				f.Main = false
			}
			f := findFavDirLocked(dir)
			if f == nil {
				f = &FavDir{Dir: dir, T: time.Now().Unix()}
				favDirs = append(favDirs, f)
			}
			f.Main, f.Link, f.Ex = true, true, nil
			n := 0
			var ids []string
			for id, t := range tracks {
				if inDir(t.path, dir) {
					ids = append(ids, id)
				}
			}
			n = setFavsLocked(ids, true)
			saveJSON("favdirs.json", favDirs)
			mu.Unlock()
			go favRescan()
			writeJSON(w, 200, map[string]any{"ok": true, "n": n, "dir": dir, "name": filepath.Base(dir), "pending": true})
			return true
		}
		mu.Lock()
		dir := favCleanDir(b.Dir)
		if b.Track != "" {
			t := tracks[b.Track]
			if t == nil {
				mu.Unlock()
				writeJSON(w, 404, map[string]string{"error": "нет такого трека"})
				return true
			}
			dir = filepath.Dir(t.path)
		}
		if dir == "" {
			mu.Unlock()
			writeJSON(w, 400, map[string]string{"error": "папка не выбрана"})
			return true
		}
		switch b.Op {
		case "add":
			var ids []string
			for id, t := range tracks {
				if inDir(t.path, dir) {
					ids = append(ids, id)
				}
			}
			sort.Slice(ids, func(i, j int) bool { // по порядку файлов
				a, c := tracks[ids[i]], tracks[ids[j]]
				if a.path != c.path {
					return strings.ToLower(a.path) < strings.ToLower(c.path)
				}
				return ids[i] < ids[j]
			})
			if len(ids) == 0 {
				// папки нет в библиотеке: на самом ПК добавляем её (она станет частью
				// библиотеки), а треки отметятся после обхода. С телефона — только папки
				// с треками из библиотеки: диск по чужому пути не читаем.
				st, err := os.Stat(dir)
				if !isLocal(r) || err != nil || !st.IsDir() {
					mu.Unlock()
					writeJSON(w, 404, map[string]string{"error": "в этой папке нет треков из библиотеки"})
					return true
				}
				f := findFavDirLocked(dir)
				if f == nil {
					f = &FavDir{Dir: dir}
					favDirs = append(favDirs, f)
				}
				f.T, f.Link, f.Ex = time.Now().Unix(), true, nil
				saveJSON("favdirs.json", favDirs)
				mu.Unlock()
				go favRescan()
				writeJSON(w, 200, map[string]any{"ok": true, "n": 0, "total": 0, "pending": true, "dir": dir, "name": filepath.Base(dir)})
				return true
			}
			f := findFavDirLocked(dir)
			if f == nil {
				f = &FavDir{Dir: dir}
				favDirs = append(favDirs, f)
			}
			f.T = time.Now().Unix()
			f.Link = f.Link || b.Link
			f.Ex = nil // добавили папку заново — значит, вся она любимая
			n := setFavsLocked(ids, true)
			saveJSON("favdirs.json", favDirs)
			mu.Unlock()
			writeJSON(w, 200, map[string]any{"ok": true, "n": n, "total": len(ids), "dir": dir, "name": filepath.Base(dir)})
		case "remove":
			if f := findFavDirLocked(dir); f != nil && f.Main {
				mu.Unlock()
				writeJSON(w, 400, map[string]string{"error": "это папка любимой музыки, её можно только сменить"})
				return true
			}
			k := dirKey(dir)
			kept := favDirs[:0]
			for _, f := range favDirs {
				if dirKey(f.Dir) != k {
					kept = append(kept, f)
				}
			}
			favDirs = kept
			removed := []string{} // чтобы телефон или ПК могли отменить
			if b.Unfav {
				for id, t := range tracks {
					if inDir(t.path, dir) && favs[id] != 0 {
						removed = append(removed, id)
					}
				}
				setFavsLocked(removed, false)
			}
			saveJSON("favdirs.json", favDirs)
			mu.Unlock()
			writeJSON(w, 200, map[string]any{"ok": true, "n": len(removed), "ids": removed})
		default:
			mu.Unlock()
			writeJSON(w, 400, map[string]string{"error": "неизвестный режим"})
		}
	case post && p == "/api/smartshuffle":
		var b SmartReq
		if json.NewDecoder(r.Body).Decode(&b) != nil || len(b.IDs) > 100000 {
			writeJSON(w, 400, map[string]string{"error": "неверный запрос"})
			return true
		}
		ids, added := smartShuffle(b)
		if ids == nil {
			ids = []string{}
		}
		if added == nil {
			added = []string{}
		}
		writeJSON(w, 200, map[string]any{"ids": ids, "added": added})
	default:
		return false
	}
	return true
}
