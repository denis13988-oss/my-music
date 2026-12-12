// Избранное, история прослушиваний, жанры, анализ звука и рекомендации (радио по треку, миксы).
package main

import (
	"encoding/json"
	"math"
	"math/rand"
	"net/http"
	"sort"
	"strings"
	"time"
	"unicode"
)

/* ---------- данные ---------- */

// Признаки звука, которые считает окно плеера на ПК (Web Audio) и присылает сюда.
type Feat struct {
	BPM   float64 `json:"bpm"`   // темп
	Pulse float64 `json:"pulse"` // насколько выражен ритм, 0..1
	DB    float64 `json:"db"`    // громкость (средний RMS, дБ)
	Dyn   float64 `json:"dyn"`   // разброс громкости, дБ
	Cen   float64 `json:"cen"`   // яркость: спектральный центроид, Гц
	Flat  float64 `json:"flat"`  // «шумность» спектра 0..1 (перегруз, дисторшн)
	Key   int     `json:"key"`   // тональность 0..11 (до..си)
	Minor bool    `json:"minor"`
	KC    float64 `json:"kc"`  // уверенность в тональности
	Dur   float64 `json:"dur"` // длительность, с
	Err   int     `json:"err,omitempty"`
}

type HistItem struct {
	ID string `json:"id"`
	T  int64  `json:"t"`
	K  string `json:"k"`           // play — дослушан, skip — пропущен
	D  int    `json:"d,omitempty"` // длительность трека, с (для статистики)
}

// Сведения об исполнителе из открытого каталога Deezer (без ключей и регистрации).
type ArtInfo struct {
	Name    string   `json:"name"`
	Related []string `json:"related,omitempty"`
	Genres  []string `json:"genres,omitempty"`
	Pic     string   `json:"pic,omitempty"`
	ID      int      `json:"id,omitempty"`      // номер в каталоге Deezer
	RelIDs  []int    `json:"rel_ids,omitempty"` // номера похожих исполнителей
	T       int64    `json:"t"`
	Fail    int      `json:"fail,omitempty"`
}

var (
	favs    = map[string]int64{}
	feats   = map[string]*Feat{}
	history []HistItem
	artInfo = map[string]*ArtInfo{} // ключ — artKey(основной исполнитель)
	dirty   = map[string]bool{}
)

func loadRecs() {
	loadJSON("favs.json", &favs)
	loadJSON("features.json", &feats)
	loadJSON("history.json", &history)
	loadJSON("artists.json", &artInfo)
	loadJSON("discover_no.json", &discNo)
	go func() { // редкие сохранения, чтобы не писать файл на каждый чих
		for range time.Tick(15 * time.Second) {
			flushRecs()
		}
	}()
}

func flushRecs() {
	mu.Lock()
	defer mu.Unlock()
	for name := range dirty {
		switch name {
		case "features.json":
			saveJSON(name, feats)
		case "artists.json":
			saveJSON(name, artInfo)
		case "history.json":
			saveJSON(name, history)
		}
		delete(dirty, name)
	}
}

func addHistory(id, kind string) { // mu должен быть захвачен
	history = append(history, HistItem{ID: id, T: time.Now().Unix(), K: kind})
	if len(history) > 60000 { // ~5 лет прослушиваний; нужна и для статистики
		history = append([]HistItem(nil), history[len(history)-50000:]...)
	}
	dirty["history.json"] = true
}

/* ---------- имена и жанры ---------- */

func normName(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	s = strings.ReplaceAll(s, "ё", "е")
	var b strings.Builder
	sp := false
	for _, r := range s {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
			sp = false
		} else if !sp && b.Len() > 0 {
			b.WriteByte(' ')
			sp = true
		}
	}
	return strings.TrimSpace(b.String())
}

// Основной исполнитель без «feat.» и соавторов.
func primaryArtist(a string) string {
	l := strings.ToLower(a)
	cut := len(a)
	for _, sep := range []string{" feat. ", " feat ", " ft. ", " ft ", " featuring ", ", ", "; ", " x ", " vs. ", " vs "} {
		if i := strings.Index(l, sep); i > 0 && i < cut {
			cut = i
		}
	}
	return strings.TrimSpace(a[:cut])
}

func artKey(a string) string {
	k := normName(primaryArtist(a))
	return strings.TrimPrefix(k, "the ")
}

type genreRule struct {
	pats     []string
	key, fam string
}

// Порядок важен: сначала узкие поджанры, потом общие.
var genreRules = []genreRule{
	{[]string{"drum and bass", "drum & bass", "drum n bass", "drum'n'bass", "drumnbass", "dnb", "d&b", "jungle", "liquid funk", "neurofunk"}, "dnb", "electronic"},
	{[]string{"dubstep", "brostep", "riddim"}, "dubstep", "electronic"},
	{[]string{"techno"}, "techno", "electronic"},
	{[]string{"trance"}, "trance", "electronic"},
	{[]string{"house"}, "house", "electronic"},
	{[]string{"synthwave", "retrowave", "outrun", "darksynth", "vaporwave", "synth-pop", "synthpop", "new wave"}, "synthwave", "electronic"},
	{[]string{"phonk", "фонк"}, "phonk", "hiphop"},
	{[]string{"trap", "трэп", "drill"}, "trap", "hiphop"},
	{[]string{"lo-fi", "lofi", "lo fi", "chillhop"}, "lofi", "electronic"},
	{[]string{"ambient", "downtempo", "chillout", "chill out", "chill", "эмбиент", "trip hop", "trip-hop", "new age"}, "ambient", "electronic"},
	{[]string{"hip hop", "hip-hop", "hiphop", "rap", "рэп", "реп", "хип-хоп", "хип хоп", "grime"}, "hiphop", "hiphop"},
	{[]string{"metalcore", "deathcore", "металкор", "post-hardcore", "post hardcore"}, "metalcore", "metal"},
	{[]string{"nu metal", "nu-metal", "ню-метал", "ню метал", "rapcore"}, "numetal", "metal"},
	{[]string{"metal", "метал", "thrash", "doom", "djent", "grindcore"}, "metal", "metal"},
	{[]string{"post-punk", "post punk", "постпанк", "пост-панк", "coldwave", "darkwave", "gothic"}, "postpunk", "rock"},
	{[]string{"punk", "панк", "hardcore"}, "punk", "punk"},
	{[]string{"emo", "эмо"}, "emo", "punk"},
	{[]string{"русский рок", "russian rock", "рок-н-ролл русский"}, "rusrock", "rock"},
	{[]string{"indie", "инди", "shoegaze", "dream pop", "math rock"}, "indie", "rock"},
	{[]string{"alternative", "альтернатив", "grunge", "гранж", "britpop"}, "alternative", "rock"},
	{[]string{"psychedelic", "психодел", "progressive rock", "prog rock", "art rock", "krautrock"}, "psyrock", "rock"},
	{[]string{"rock", "рок", "hard rock", "classic rock", "garage"}, "rock", "rock"},
	{[]string{"k-pop", "kpop", "j-pop", "jpop"}, "kpop", "pop"},
	{[]string{"disco", "диско", "italo", "eurodance", "dance", "танц", "club", "edm", "big room"}, "dance", "dance"},
	{[]string{"electro", "electronic", "электрон", "idm", "breakbeat", "breaks", "electronica", "industrial", "witch house", "hyperpop"}, "electronic", "electronic"},
	{[]string{"r&b", "rnb", "r'n'b", "r n b", "rhythm and blues", "soul", "соул", "funk", "фанк", "neo soul", "motown"}, "rnb", "rnb"},
	{[]string{"jazz", "джаз", "swing", "bossa", "bebop", "fusion"}, "jazz", "jazz"},
	{[]string{"blues", "блюз"}, "blues", "blues"},
	{[]string{"classical", "классик", "orchestra", "orchestral", "baroque", "opera", "опера", "symphon", "chamber", "neoclassical"}, "classical", "classical"},
	{[]string{"soundtrack", "ost", "score", "films", "film", "games", "game", "саундтрек", "anime", "musical"}, "soundtrack", "soundtrack"},
	{[]string{"шансон", "chanson", "бард", "авторская песня", "блатн"}, "chanson", "chanson"},
	{[]string{"folk", "фолк", "acoustic", "singer-songwriter", "singer songwriter", "акустик", "celtic"}, "folk", "folk"},
	{[]string{"country", "кантри", "bluegrass", "americana"}, "country", "country"},
	{[]string{"reggae", "ska", "dub", "dancehall", "регги", "ска"}, "reggae", "reggae"},
	{[]string{"latin", "reggaeton", "salsa", "latino", "bachata", "cumbia", "латин"}, "latin", "latin"},
	{[]string{"pop", "поп", "эстрада", "estrada", "schlager"}, "pop", "pop"},
	{[]string{"world", "ethnic", "этник", "african", "arabic"}, "world", "world"},
	{[]string{"instrumental", "инструментал", "piano", "фортепиано"}, "instrumental", "classical"},
}

var genreFam = map[string]string{}

func init() {
	for _, r := range genreRules {
		genreFam[r.key] = r.fam
	}
}

// Соседние семейства жанров: переход между ними на радио звучит естественно.
var famNear = map[[2]string]float64{
	{"rock", "metal"}: .45, {"rock", "punk"}: .5, {"metal", "punk"}: .4, {"rock", "blues"}: .35,
	{"rock", "pop"}: .2, {"rock", "folk"}: .25, {"pop", "dance"}: .45, {"dance", "electronic"}: .5,
	{"pop", "electronic"}: .25, {"hiphop", "rnb"}: .45, {"rnb", "pop"}: .35, {"rnb", "jazz"}: .3,
	{"jazz", "blues"}: .45, {"folk", "country"}: .45, {"classical", "soundtrack"}: .5,
	{"hiphop", "electronic"}: .2, {"reggae", "latin"}: .3, {"world", "folk"}: .35, {"chanson", "folk"}: .3,
	{"chanson", "pop"}: .25, {"latin", "pop"}: .3, {"country", "rock"}: .25, {"rnb", "electronic"}: .15,
}

func tokens(s string) map[string]bool {
	out := map[string]bool{}
	for _, f := range strings.FieldsFunc(s, func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) && r != '&' && r != '\'' }) {
		out[f] = true
	}
	return out
}

var junkGenre = map[string]bool{"other": true, "unknown": true, "genre": true, "misc": true, "default": true, "none": true,
	"various": true, "music": true, "музыка": true, "другое": true, "прочее": true, "": true}

// Разбирает строку жанра из тегов в набор ключей: "Rock; Alternative/Indie" -> rock, alternative, indie.
func normGenres(raw string) []string {
	raw = strings.ToLower(strings.ReplaceAll(raw, "ё", "е"))
	if raw == "" {
		return nil
	}
	seen := map[string]bool{}
	var out []string
	add := func(k string) {
		if !seen[k] {
			seen[k] = true
			out = append(out, k)
		}
	}
	for _, part := range strings.FieldsFunc(raw, func(r rune) bool { return r == ';' || r == ',' || r == '|' || r == '/' || r == '\\' || r == '\x00' }) {
		part = strings.TrimSpace(strings.Trim(part, "()[]"))
		if junkGenre[part] || strings.Trim(part, "0123456789") == "" {
			continue
		}
		tk := tokens(part)
		hit := false
		for _, r := range genreRules {
			for _, p := range r.pats {
				ok := false
				if len([]rune(p)) <= 3 {
					ok = tk[p]
				} else {
					ok = strings.Contains(part, p)
				}
				if ok {
					add(r.key)
					hit = true
					break
				}
			}
			if hit {
				break // одна часть — один жанр: «hip hop» не должен ещё раз совпасть с «pop»
			}
		}
		if !hit {
			add("x:" + part) // неизвестный жанр оставляем как есть
		}
	}
	if len(out) > 3 {
		out = out[:3]
	}
	return out
}

func genreSim(a, b string) float64 {
	if a == b {
		return 1
	}
	fa, fb := genreFam[a], genreFam[b]
	if fa == "" || fb == "" {
		return 0
	}
	if fa == fb {
		return .6
	}
	if v, ok := famNear[[2]string{fa, fb}]; ok {
		return v
	}
	return famNear[[2]string{fb, fa}]
}

// Мягкое сравнение наборов жанров: для каждого жанра лучшая пара из другого набора.
func genresSim(a, b []string) float64 {
	if len(a) == 0 || len(b) == 0 {
		return -1
	}
	best := func(x, y []string) float64 {
		s := 0.0
		for _, g := range x {
			m := 0.0
			for _, h := range y {
				m = math.Max(m, genreSim(g, h))
			}
			s += m
		}
		return s / float64(len(x))
	}
	return (best(a, b) + best(b, a)) / 2
}

// Жанры трека: из его тегов; если нет — жанры других треков исполнителя; если нет — из каталога.
func enrichLocked() {
	byArt := map[string]map[string]int{}
	for _, t := range tracks {
		t.Genres = normGenres(t.rawGenre)
		t.tagGenre = len(t.Genres) > 0
		if t.tagGenre {
			k := artKey(t.Artist)
			if byArt[k] == nil {
				byArt[k] = map[string]int{}
			}
			for _, g := range t.Genres {
				byArt[k][g]++
			}
		}
	}
	for _, t := range tracks {
		if t.tagGenre {
			continue
		}
		k := artKey(t.Artist)
		if m := byArt[k]; len(m) > 0 {
			t.Genres = topKeys(m, 2)
		} else if ai := artInfo[k]; ai != nil && len(ai.Genres) > 0 {
			t.Genres = ai.Genres
		}
	}
}

func topKeys(m map[string]int, n int) []string {
	var ks []string
	for k := range m {
		ks = append(ks, k)
	}
	sort.Slice(ks, func(i, j int) bool { return m[ks[i]] > m[ks[j]] || m[ks[i]] == m[ks[j]] && ks[i] < ks[j] })
	if len(ks) > n {
		ks = ks[:n]
	}
	return ks
}

/* ---------- похожесть треков ---------- */

// Всё, что нужно для подбора, собрано заранее, чтобы считать быстро.
type rt struct {
	t     *Track
	art   string
	alb   string
	f     *Feat
	plays int
	skips int
	last  int64
	lskip int64
	fav   bool
}

type recCtx struct {
	items   []*rt
	byID    map[string]*rt
	related map[string]map[string]float64 // исполнитель -> похожие исполнители с весом
	colist  map[[2]string]float64         // исполнители, которые слушаешь подряд
	recent  map[string]int64              // когда трек играл последний раз
}

func buildCtx() *recCtx {
	mu.RLock()
	defer mu.RUnlock()
	c := &recCtx{byID: map[string]*rt{}, related: map[string]map[string]float64{}, colist: map[[2]string]float64{}, recent: map[string]int64{}}
	for _, t := range tracks {
		r := &rt{t: t, art: artKey(t.Artist), alb: artKey(t.Artist) + "\x00" + normName(t.Album), fav: favs[t.ID] != 0}
		if f := feats[t.ID]; f != nil && f.Err == 0 {
			r.f = f
		}
		if s := stats[t.ID]; s != nil {
			r.plays, r.skips, r.last, r.lskip = s.Plays, s.Skips, s.Last, s.LastSkip
		}
		c.items = append(c.items, r)
		c.byID[t.ID] = r
	}
	sort.Slice(c.items, func(i, j int) bool { return c.items[i].t.ID < c.items[j].t.ID })
	link := func(a, b string, w float64) {
		if a == b {
			return
		}
		if c.related[a] == nil {
			c.related[a] = map[string]float64{}
		}
		if w > c.related[a][b] {
			c.related[a][b] = w
		}
	}
	for k, ai := range artInfo {
		for i, n := range ai.Related {
			w := math.Max(.35, .9-.025*float64(i))
			nk := artKey(n)
			link(k, nk, w)
			link(nk, k, w*.9)
		}
	}
	// Личная связь исполнителей: что дослушиваешь подряд (в пределах 40 минут).
	var prev *HistItem
	for i := range history {
		h := &history[i]
		c.recent[h.ID] = h.T
		if h.K != "play" {
			continue
		}
		if prev != nil && h.T-prev.T < 2400 {
			a, b := c.byID[prev.ID], c.byID[h.ID]
			if a != nil && b != nil && a.art != b.art {
				c.colist[[2]string{a.art, b.art}]++
				c.colist[[2]string{b.art, a.art}]++
			}
		}
		prev = h
	}
	return c
}

func (c *recCtx) artistSim(a, b string) float64 {
	if a == b {
		return 1
	}
	r := c.related[a][b]
	if n := c.colist[[2]string{a, b}]; n > 0 {
		r = math.Max(r, math.Min(.75, n/(n+4)*.9))
	}
	return r
}

// Камелот: совместимые тональности (та же, соседняя по квинте, параллельная).
func keySim(a, b *Feat) float64 {
	pos := func(k int, minor bool) int {
		if minor {
			k = (k + 3) % 12 // параллельный мажор
		}
		return (k * 7) % 12 // по кругу квинт
	}
	pa, pb := pos(a.Key, a.Minor), pos(b.Key, b.Minor)
	d := (pa - pb + 12) % 12
	if d > 6 {
		d = 12 - d
	}
	s := []float64{1, .8, .45, .2, .1, .05, 0}[d]
	if d == 0 && a.Minor != b.Minor {
		s = .85
	}
	conf := math.Min(1, math.Min(a.KC, b.KC)*4)
	return .5 + (s-.5)*conf // при неуверенности — нейтрально
}

func featSim(a, b *Feat) float64 {
	// темп с учётом двойного/половинного счёта
	d := math.Inf(1)
	if a.BPM > 0 && b.BPM > 0 {
		for _, k := range []float64{1, 2, .5} {
			d = math.Min(d, math.Abs(math.Log2(a.BPM*k/b.BPM)))
		}
	}
	ts := math.Exp(-d / .07)
	if math.IsInf(d, 1) {
		ts = .5
	}
	tw := .3 * math.Min(1, (a.Pulse+b.Pulse)/2*2.5)
	es := math.Exp(-math.Abs(a.DB-b.DB) / 3.5)
	bs := .5
	if a.Cen > 0 && b.Cen > 0 {
		bs = math.Exp(-math.Abs(math.Log2(a.Cen/b.Cen)) / .45)
	}
	fs := math.Exp(-math.Abs(a.Flat-b.Flat) / .08)
	ds := math.Exp(-math.Abs(a.Dyn-b.Dyn) / 3)
	ks := keySim(a, b)
	w := tw + .3 + .2 + .12 + .08 + .08
	return (tw*ts + .3*es + .2*bs + .12*fs + .08*ds + .08*ks) / w
}

// Похожесть двух треков 0..1: исполнитель, жанр, звук, эпоха.
func (c *recCtx) sim(a, b *rt) float64 {
	if a == b {
		return 1
	}
	as := c.artistSim(a.art, b.art)
	s, w := .32*as, .32
	if g := genresSim(a.t.Genres, b.t.Genres); g >= 0 {
		s += .26 * g
		w += .26
	}
	if a.f != nil && b.f != nil {
		s += .32 * featSim(a.f, b.f)
		w += .32
	}
	if a.t.Year > 1900 && b.t.Year > 1900 {
		dy := math.Abs(float64(a.t.Year - b.t.Year))
		s += .1 * math.Exp(-dy/8)
		w += .1
	}
	v := s / w
	// чем меньше знаем о паре, тем осторожнее оценка
	return v * (.55 + .45*w)
}

/* ---------- радио ---------- */

type SessItem struct {
	ID string `json:"id"`
	O  string `json:"o"` // done | skip | like
}

type RadioReq struct {
	Seed    string     `json:"seed"`
	Genre   string     `json:"genre"`
	Artist  string     `json:"artist"`
	Mix     string     `json:"mix"` // wave — «Моя волна», favs — по избранному, discover — незнакомое
	Session []SessItem `json:"session"`
	N       int        `json:"n"`
}

func (c *recCtx) affinity(r *rt) float64 { // насколько трек тебе «свой»
	a := 0.0
	if r.fav {
		a += .5
	}
	a += math.Min(.4, math.Log1p(float64(r.plays))*.12)
	a -= math.Min(.5, float64(r.skips)/float64(r.plays+r.skips+1)*.7)
	return a
}

func radio(req RadioReq) []string {
	c := buildCtx()
	if len(c.items) == 0 {
		return nil
	}
	n := req.N
	if n <= 0 || n > 60 {
		n = 15
	}
	now := time.Now().Unix()
	rng := rand.New(rand.NewSource(time.Now().UnixNano()))

	// Опорные треки: от чего строим подборку.
	type ref struct {
		r *rt
		w float64
	}
	var seeds []ref
	if s := c.byID[req.Seed]; s != nil {
		seeds = append(seeds, ref{s, 1})
	}
	artKeyReq := ""
	if req.Artist != "" {
		artKeyReq = artKey(req.Artist)
		for _, r := range c.items {
			if r.art == artKeyReq {
				seeds = append(seeds, ref{r, .4 + c.affinity(r)})
			}
		}
	}
	if req.Genre != "" {
		var cand []ref
		for _, r := range c.items {
			if g := genresSim([]string{req.Genre}, r.t.Genres); g >= .99 {
				cand = append(cand, ref{r, .3 + c.affinity(r) + rng.Float64()*.3})
			}
		}
		sort.Slice(cand, func(i, j int) bool { return cand[i].w > cand[j].w })
		if len(cand) > 8 {
			cand = cand[:8]
		}
		seeds = append(seeds, cand...)
	}
	if req.Mix == "wave" || req.Mix == "favs" || req.Mix == "discover" || len(seeds) == 0 {
		var cand []ref
		for _, r := range c.items {
			a := c.affinity(r)
			if req.Mix == "favs" && !r.fav {
				continue
			}
			// недавние любимые весят больше
			rec := 0.0
			if r.last > 0 {
				rec = math.Exp(-float64(now-r.last) / (86400 * 21))
			}
			cand = append(cand, ref{r, a + .3*rec + rng.Float64()*.25})
		}
		sort.Slice(cand, func(i, j int) bool { return cand[i].w > cand[j].w })
		if len(cand) > 12 {
			cand = cand[:12]
		}
		seeds = append(seeds, cand...)
	}

	// Сессия: что уже сыграло, что дослушал/лайкнул, что пропустил.
	inSess := map[string]bool{}
	var pos, neg []ref
	var lastPlayed []*rt
	artSkips := map[string]int{}
	for i, s := range req.Session {
		r := c.byID[s.ID]
		if r == nil {
			continue
		}
		inSess[s.ID] = true
		lastPlayed = append(lastPlayed, r)
		age := float64(len(req.Session) - i)
		w := math.Exp(-age / 6)
		switch s.O {
		case "skip":
			neg = append(neg, ref{r, w})
			artSkips[r.art]++
		case "like":
			pos = append(pos, ref{r, 2 * w})
		default:
			pos = append(pos, ref{r, w})
		}
	}
	if s := c.byID[req.Seed]; s != nil && !inSess[s.t.ID] {
		inSess[s.t.ID] = true
		lastPlayed = append(lastPlayed, s) // сид играет первым
	}

	var out []string
	for len(out) < n {
		prev := (*rt)(nil)
		if len(lastPlayed) > 0 {
			prev = lastPlayed[len(lastPlayed)-1]
		}
		recentArt := map[string]int{}
		for i := len(lastPlayed) - 1; i >= 0 && i >= len(lastPlayed)-10; i-- {
			recentArt[lastPlayed[i].art]++
		}
		recentAlb := map[string]int{}
		for i := len(lastPlayed) - 1; i >= 0 && i >= len(lastPlayed)-15; i-- {
			recentAlb[lastPlayed[i].alb]++
		}
		near := map[string]bool{}
		for i := len(lastPlayed) - 1; i >= 0 && i >= len(lastPlayed)-2; i-- {
			near[lastPlayed[i].art] = true
		}
		type sc struct {
			r *rt
			s float64
		}
		var scored []sc
		for _, r := range c.items {
			id := r.t.ID
			if inSess[id] || (prev != nil && r.art == prev.art && artKeyReq == "") {
				continue // один исполнитель два раза подряд — нет
			}
			if req.Mix == "discover" && r.plays > 0 {
				continue
			}
			// база: похожесть на опорные треки
			base, bw := 0.0, 0.0
			for _, s := range seeds {
				base += s.w * c.sim(s.r, r)
				bw += s.w
			}
			if bw > 0 {
				base /= bw
			}
			if req.Genre != "" {
				g := genresSim([]string{req.Genre}, r.t.Genres)
				if g < .55 {
					continue // жанровый микс не уходит далеко от жанра
				}
				base = .55*base + .45*g
			}
			if artKeyReq != "" {
				base = .6*base + .4*c.artistSim(artKeyReq, r.art)
			}
			score := base
			// куда сессия дрейфует: похожесть на дослушанное и лайкнутое
			if len(pos) > 0 {
				p, pw := 0.0, 0.0
				for _, x := range pos {
					p += x.w * c.sim(x.r, r)
					pw += x.w
				}
				d := math.Min(.55, .25+.06*float64(len(req.Session))) // чем дольше слушаешь, тем больше радио подстраивается
				score = (1-d)*score + d*p/pw
			}
			// и подальше от того, что пропускал
			for _, x := range neg {
				if s := c.sim(x.r, r); s > .4 {
					score -= .7 * x.w * (s - .4) / .6
				}
			}
			score -= .12 * float64(artSkips[r.art])
			// плавный переход от предыдущего трека (темп, тональность, громкость)
			if prev != nil && prev.f != nil && r.f != nil {
				score += .08 * (featSim(prev.f, r.f) - .5)
			}
			// личное: избранное, любимое, частые пропуски
			score += .1 * c.affinity(r)
			if r.plays == 0 {
				score += .03 // немного открытий
			}
			if t, ok := c.recent[id]; ok && now-t < 3*3600 {
				score -= .3 // только что играл
			} else if ok && now-t < 86400 {
				score -= .08
			}
			if r.lskip > 0 && now-r.lskip < 7*86400 {
				score -= .1
			}
			// разнообразие
			if near[r.art] {
				score -= .35
			}
			score -= .07 * float64(recentArt[r.art])
			if artKeyReq != "" && r.art == artKeyReq {
				score += .1*float64(recentArt[r.art]) - .05
			}
			score -= .08 * float64(recentAlb[r.alb])
			scored = append(scored, sc{r, score})
		}
		if len(scored) == 0 {
			break
		}
		sort.Slice(scored, func(i, j int) bool { return scored[i].s > scored[j].s })
		k := 0 // кандидаты: до 15 лучших и не сильно хуже лучшего
		for k < len(scored) && k < 15 && scored[k].s >= scored[0].s-.12 {
			k++
		}
		// выбор из лучших с небольшой случайностью: радио не повторяется дословно
		tot := 0.0
		ws := make([]float64, k)
		for i := 0; i < k; i++ {
			ws[i] = math.Exp((scored[i].s - scored[0].s) / .03)
			tot += ws[i]
		}
		x := rng.Float64() * tot
		pick := scored[0].r
		for i := 0; i < k; i++ {
			if x -= ws[i]; x <= 0 {
				pick = scored[i].r
				break
			}
		}
		out = append(out, pick.t.ID)
		inSess[pick.t.ID] = true
		lastPlayed = append(lastPlayed, pick)
	}
	return out
}

/* ---------- жанры для экрана ---------- */

var genreNames = map[string]string{
	"rock": "Рок", "metal": "Метал", "hiphop": "Хип-хоп", "pop": "Поп", "electronic": "Электроника", "dance": "Танцевальная",
	"house": "Хаус", "techno": "Техно", "trance": "Транс", "dnb": "Drum & Bass", "dubstep": "Дабстеп", "phonk": "Фонк",
	"trap": "Трэп", "lofi": "Lo-fi", "ambient": "Эмбиент и чилл", "synthwave": "Синтвейв", "metalcore": "Металкор",
	"numetal": "Ню-метал", "postpunk": "Пост-панк", "punk": "Панк", "emo": "Эмо", "indie": "Инди", "alternative": "Альтернатива",
	"rusrock": "Русский рок", "psyrock": "Психоделика и прог", "kpop": "K-pop и J-pop", "rnb": "R&B, соул, фанк", "jazz": "Джаз",
	"blues": "Блюз", "classical": "Классика", "soundtrack": "Саундтреки", "chanson": "Шансон и бардовская", "folk": "Фолк и акустика",
	"country": "Кантри", "reggae": "Регги и ска", "latin": "Латино", "world": "Музыка мира", "instrumental": "Инструментальная",
}

func genreName(k string) string {
	if n, ok := genreNames[k]; ok {
		return n
	}
	k = strings.TrimPrefix(k, "x:")
	r := []rune(k)
	if len(r) > 0 {
		r[0] = unicode.ToUpper(r[0])
	}
	return string(r)
}

func genreList() []map[string]any {
	mu.RLock()
	defer mu.RUnlock()
	type g struct {
		n, plays int
		ids      []string
	}
	m := map[string]*g{}
	for _, t := range tracks {
		for _, k := range t.Genres {
			x := m[k]
			if x == nil {
				x = &g{}
				m[k] = x
			}
			x.n++
			if s := stats[t.ID]; s != nil {
				x.plays += s.Plays
			}
			if t.Cover && len(x.ids) < 40 {
				x.ids = append(x.ids, t.ID)
			}
		}
	}
	var out []map[string]any
	for k, x := range m {
		if x.n < 3 {
			continue
		}
		// обложки разных альбомов для коллажа
		var covs []string
		seen := map[string]bool{}
		for _, id := range x.ids {
			t := tracks[id]
			if a := t.Artist + t.Album; !seen[a] {
				seen[a] = true
				covs = append(covs, id)
			}
			if len(covs) == 4 {
				break
			}
		}
		out = append(out, map[string]any{"key": k, "name": genreName(k), "count": x.n, "plays": x.plays, "covers": covs})
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := out[i], out[j]
		sa := float64(a["count"].(int)) + 3*float64(a["plays"].(int))
		sb := float64(b["count"].(int)) + 3*float64(b["plays"].(int))
		return sa > sb
	})
	return out
}

/* ---------- анализ звука: какие треки ещё не разобраны ---------- */

func featTodo(n int) []string {
	mu.RLock()
	defer mu.RUnlock()
	type c struct {
		id string
		p  float64
	}
	var cs []c
	for id, t := range tracks {
		if feats[id] != nil {
			continue
		}
		p := 0.0
		if favs[id] != 0 {
			p += 10
		}
		if s := stats[id]; s != nil {
			p += math.Log1p(float64(s.Plays)) * 3
		}
		_ = t
		cs = append(cs, c{id, p})
	}
	sort.Slice(cs, func(i, j int) bool { return cs[i].p > cs[j].p || cs[i].p == cs[j].p && cs[i].id < cs[j].id })
	var out []string
	for i := 0; i < len(cs) && i < n; i++ {
		out = append(out, cs[i].id)
	}
	return out
}

func featProgress() (done, total int) {
	mu.RLock()
	defer mu.RUnlock()
	for id := range tracks {
		if feats[id] != nil {
			done++
		}
	}
	return done, len(tracks)
}

/* ---------- похожие исполнители для страницы исполнителя ---------- */

func similarArtists(name string) map[string]any {
	c := buildCtx()
	k := artKey(name)
	names := map[string]string{} // ключ -> имя как в библиотеке
	for _, r := range c.items {
		if _, ok := names[r.art]; !ok {
			names[r.art] = primaryArtist(r.t.Artist)
		}
	}
	type x struct {
		k string
		s float64
	}
	var in []x
	for ak := range names {
		if ak == k {
			continue
		}
		if s := c.artistSim(k, ak); s > 0 {
			in = append(in, x{ak, s})
		}
	}
	// если каталог недоступен, подбираем по жанрам и звучанию
	if len(in) < 6 {
		agg := map[string][]float64{}
		var mine []*rt
		for _, r := range c.items {
			if r.art == k {
				mine = append(mine, r)
			}
		}
		if len(mine) > 6 {
			mine = mine[:6]
		}
		for _, r := range c.items {
			if r.art == k || len(mine) == 0 {
				continue
			}
			s := 0.0
			for _, m := range mine {
				s += c.sim(m, r)
			}
			agg[r.art] = append(agg[r.art], s/float64(len(mine)))
		}
		have := map[string]bool{}
		for _, v := range in {
			have[v.k] = true
		}
		for ak, v := range agg {
			if have[ak] {
				continue
			}
			sort.Float64s(v)
			top := v[len(v)-1]
			if top > .45 {
				in = append(in, x{ak, top * .8})
			}
		}
	}
	sort.Slice(in, func(i, j int) bool { return in[i].s > in[j].s })
	var inNames []string
	for i := 0; i < len(in) && i < 14; i++ {
		inNames = append(inNames, names[in[i].k])
	}
	var out []string
	mu.RLock()
	if ai := artInfo[k]; ai != nil {
		for _, r := range ai.Related {
			if _, ok := names[artKey(r)]; !ok && len(out) < 14 {
				out = append(out, r)
			}
		}
	}
	mu.RUnlock()
	return map[string]any{"in": inNames, "out": out}
}

/* ---------- HTTP ---------- */

func recsHandler(w http.ResponseWriter, r *http.Request) bool {
	p := r.URL.Path
	get := r.Method == http.MethodGet
	post := r.Method == http.MethodPost
	switch {
	case post && strings.HasPrefix(p, "/api/fav/"):
		id := strings.TrimPrefix(p, "/api/fav/")
		var b struct {
			On bool `json:"on"`
		}
		_ = json.NewDecoder(r.Body).Decode(&b)
		mu.Lock()
		if tracks[id] == nil && favs[id] == 0 {
			mu.Unlock()
			writeJSON(w, 404, map[string]string{"error": "нет такого трека"})
			return true
		}
		if b.On {
			favs[id] = time.Now().Unix()
		} else {
			delete(favs, id)
		}
		favDirMarkLocked(id, b.On) // likes.go: снятое ♥ в привязанной папке не вернётся
		saveJSON("favs.json", favs)
		mu.Unlock()
		writeJSON(w, 200, map[string]bool{"ok": true})
	case get && p == "/api/favs":
		mu.RLock()
		type f struct {
			ID string `json:"id"`
			T  int64  `json:"t"`
		}
		var out []f
		for id, t := range favs {
			if tracks[id] != nil {
				out = append(out, f{id, t})
			}
		}
		mu.RUnlock()
		sort.Slice(out, func(i, j int) bool { return out[i].T > out[j].T })
		writeJSON(w, 200, out)
	case post && strings.HasPrefix(p, "/api/skip/"):
		id := strings.TrimPrefix(p, "/api/skip/")
		mu.Lock()
		if tracks[id] != nil {
			s := stats[id]
			if s == nil {
				s = &Stat{}
				stats[id] = s
			}
			s.Skips++
			s.LastSkip = time.Now().Unix()
			saveJSON("stats.json", stats)
			addHistory(id, "skip")
		}
		mu.Unlock()
		writeJSON(w, 200, map[string]bool{"ok": true})
	case post && p == "/api/radio":
		var q RadioReq
		_ = json.NewDecoder(r.Body).Decode(&q)
		writeJSON(w, 200, map[string]any{"ids": radio(q)})
	case get && p == "/api/discover":
		list, err := discover(r.URL.Query().Get("fresh") != "")
		if err != nil {
			writeJSON(w, 200, map[string]any{"items": []DiscTrack{}, "error": err.Error()})
			return true
		}
		writeJSON(w, 200, map[string]any{"items": list})
	case post && p == "/api/discover/no": // «не интересно»
		var b struct{ Artist, Title string }
		_ = json.NewDecoder(r.Body).Decode(&b)
		mu.Lock()
		k := discKey(b.Artist, b.Title)
		discNo[k] = time.Now().Unix()
		n := 0
		for x := range discNo {
			if strings.HasPrefix(x, artKey(b.Artist)+"\x00") {
				n++
			}
		}
		if n >= 2 { // два «не интересно» у исполнителя — убираем его целиком
			discNo["a:"+artKey(b.Artist)] = time.Now().Unix()
		}
		var keep []DiscTrack
		for _, t := range discCache {
			if t.Key != k && !(n >= 2 && artKey(t.Artist) == artKey(b.Artist)) {
				keep = append(keep, t)
			}
		}
		discCache = keep
		saveJSON("discover_no.json", discNo)
		mu.Unlock()
		writeJSON(w, 200, map[string]bool{"ok": true})
	case get && p == "/api/genres":
		writeJSON(w, 200, genreList())
	case get && p == "/api/similar":
		writeJSON(w, 200, similarArtists(r.URL.Query().Get("artist")))
	case get && p == "/api/feat/todo":
		d, t := featProgress()
		writeJSON(w, 200, map[string]any{"ids": featTodo(4), "done": d, "total": t})
	case post && strings.HasPrefix(p, "/api/feat/"):
		id := strings.TrimPrefix(p, "/api/feat/")
		var f Feat
		if json.NewDecoder(r.Body).Decode(&f) != nil {
			writeJSON(w, 400, map[string]string{"error": "неверный запрос"})
			return true
		}
		mu.Lock()
		if tracks[id] != nil {
			feats[id] = &f
			dirty["features.json"] = true
		}
		mu.Unlock()
		writeJSON(w, 200, map[string]bool{"ok": true})
	default:
		return false
	}
	return true
}
