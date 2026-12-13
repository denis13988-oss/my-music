package main

// Настоящий исполнитель вместо мусора из имён файлов и YouTube.
//
// Откуда берётся мусор:
//   - загрузчики плейлистов кладут номер в начало имени: «0055 - Solitude.mp3». Без тегов
//     обход принимал «0055» за исполнителя;
//   - у видео с YouTube в теге «исполнитель» стоит название канала («dragão», «ZYMOTIC
//     PRODUCTIONS», «Risenz»), а настоящий исполнитель — в названии: «KNISTERT - FABITEKK»;
//   - каналы вида «Korn - Topic», «RammsteinVEVO», «Rammstein Official».
//
// Правки только в памяти при обходе: файлы и теги на диске не трогаются. Ручные правки
// пользователя (trackfix.json, по id трека) важнее всего остального.
//   GET  /api/trackfix            → {fixes}
//   POST /api/trackfix            {id, artist, title, album} — пустые поля = как было; всё пустое = сброс
//   GET  /api/trackfix/suggest?id= → варианты из MusicBrainz по названию трека

import (
	"encoding/json"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/dhowden/tag"
)

type trackFix struct {
	Artist string `json:"artist,omitempty"`
	Title  string `json:"title,omitempty"`
	Album  string `json:"album,omitempty"`
}

var trackFixes = map[string]trackFix{} // под защитой mu

func loadTrackFixes() {
	mu.Lock()
	loadJSON("trackfix.json", &trackFixes)
	if trackFixes == nil {
		trackFixes = map[string]trackFix{}
	}
	mu.Unlock()
}

// ---------- сведения YouTube из тегов ----------

// ytMeta: файл скачан с YouTube (ссылка в комментарии/purl/описании) и, если это
// автоматический трек YouTube Music («Provided to YouTube by …»), исполнитель оттуда.
func ytMeta(m tag.Metadata) (yt bool, auto string) {
	var texts []string
	texts = append(texts, m.Comment())
	for _, v := range m.Raw() {
		switch x := v.(type) {
		case string:
			texts = append(texts, x)
		case *tag.Comm:
			texts = append(texts, x.Description, x.Text)
		case tag.Comm:
			texts = append(texts, x.Description, x.Text)
		case []string:
			texts = append(texts, x...)
		}
	}
	for _, s := range texts {
		l := strings.ToLower(s)
		if strings.Contains(l, "youtube.com/") || strings.Contains(l, "youtu.be/") || strings.Contains(l, "provided to youtube by") {
			yt = true
		}
		if a := ytDescArtist(s); a != "" && auto == "" {
			auto = a
		}
	}
	return
}

// Автоописание YouTube Music:
//
//	Provided to YouTube by Universal Music Group
//
//	Dalai Lama · Rammstein
//
// Первая строка с « · » после «Provided to YouTube by»: название · исполнитель · исполнитель…
func ytDescArtist(s string) string {
	i := strings.Index(strings.ToLower(s), "provided to youtube by")
	if i < 0 {
		return ""
	}
	lines := strings.Split(strings.ReplaceAll(s[i:], "\r", ""), "\n")
	for _, ln := range lines[1:] {
		ln = strings.TrimSpace(ln)
		if ln == "" {
			continue
		}
		parts := strings.Split(ln, " · ")
		if len(parts) < 2 {
			return ""
		}
		var arts []string
		for _, p := range parts[1:] {
			if p = strings.TrimSpace(p); p != "" {
				arts = append(arts, p)
			}
		}
		return strings.Join(arts, ", ")
	}
	return ""
}

// ---------- чистка ----------

var (
	reIndex     = regexp.MustCompile(`^\d{1,5}\s*[-–—.)]\s+`) // «0055 - », «12. », «7) »
	reJunkArt   = regexp.MustCompile(`^[\d\s.,_#\-–—]*$`)     // «0055», «12», «-»
	reVersion   = regexp.MustCompile(`(?i)^(\d{4}\s+)?((digital(ly)?\s+)?re-?master(ed)?|live|mono|stereo|single( version)?|radio edit|album version|bonus track|demo|instrumental|acoustic|edit|explicit|clean|original mix|extended mix|remix)(\s+(version|\d{4}))*$`)
	reTitleJunk = regexp.MustCompile(`(?i)\s*[(\[【]\s*(official\s*|officiel\s*|offizielles?\s*|hd\s*|hq\s*|4k\s*|1080p\s*|720p\s*|full\s*hd\s*|music\s*|lyrics?\s*|lyric\s*|visuali[sz]er\s*|audio\s*|video\s*|clip\s*|videoclip\s*|оф[иі]циальн\S*\s*|кл[иі]п\s*|премьера\s*|прем'?єра\s*)+[)\]】]`)
	reTitleTail = regexp.MustCompile(`(?i)(\s*\*\*official video\*\*|\s+\(?(hq|hd|4k)\)?)$`)
	reBars      = regexp.MustCompile(`\s+[|｜]\s+`)
	reSpaces    = regexp.MustCompile(`\s{2,}`)
	reHashtags  = regexp.MustCompile(`(\s+#\S+)+$`)
)

// Номер из плейлиста в начале имени файла: «0055 - Solitude» → «Solitude».
func stripIndex(stem string) string {
	if loc := reIndex.FindStringIndex(stem); loc != nil && strings.TrimSpace(stem[loc[1]:]) != "" {
		return strings.TrimSpace(stem[loc[1]:])
	}
	return stem
}

// Исполнитель из одних цифр и знаков — это номер, а не имя.
func junkArtist(a string) bool { return reJunkArt.MatchString(a) }

// «Korn - Topic», «RammsteinVEVO», «Rammstein Official» → имя исполнителя.
func cleanChannel(a string) string {
	a = strings.TrimSpace(a)
	l := strings.ToLower(a)
	for _, suf := range []string{" - topic", " – topic", " official channel", " official", "vevo", " tv"} {
		if strings.HasSuffix(l, suf) && len(a) > len(suf)+1 {
			if suf == " tv" { // «Rammstein TV» — бывает и настоящее имя, режем только при сравнении
				continue
			}
			a = strings.TrimSpace(a[:len(a)-len(suf)])
			l = strings.ToLower(a)
		}
	}
	return a
}

// Сравнение имён без регистра, пробелов и знаков: «SABATON» = «Sabaton», «Rammstein Official» ≈ «Rammstein».
func looseName(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(s) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func sameArtist(a, b string) bool {
	x, y := looseName(cleanChannel(a)), looseName(cleanChannel(b))
	if x == "" || y == "" {
		return false
	}
	if x == y {
		return true
	}
	// «Rammstein» и «Rammstein Official TV»: одно начинается с другого, остаток — служебное слово
	for _, p := range [][2]string{{x, y}, {y, x}} {
		if strings.HasPrefix(p[1], p[0]) && utf8.RuneCountInString(p[0]) >= 3 {
			switch strings.TrimPrefix(p[1], p[0]) {
			case "official", "officialchannel", "tv", "music", "band", "vevo", "topic", "channel", "records":
				return true
			}
		}
	}
	return false
}

// Делит «Исполнитель - Название» по первому тире с пробелами.
func splitDash(s string) (string, string, bool) {
	best, sl := -1, 0
	for _, sep := range []string{" - ", " – ", " — "} {
		if i := strings.Index(s, sep); i > 0 && (best < 0 || i < best) {
			best, sl = i, len(sep)
		}
	}
	if best < 0 {
		return "", "", false
	}
	l, r := strings.TrimSpace(s[:best]), strings.TrimSpace(s[best+sl:])
	if l == "" || r == "" {
		return "", "", false
	}
	return l, r, true
}

// Похоже ли на имя исполнителя (а не на «[ OST ]», номер или целое предложение).
func plausibleArtist(s string) bool {
	if s == "" || junkArtist(s) || strings.ContainsAny(s[:1], "[(【«\"'/\\#*“‘") {
		return false
	}
	if strings.ContainsAny(s, "|｜()[]\"“”") || strings.Contains(s, "/ /") || strings.Contains(s, "//") {
		return false // «Macarena (Slowed + Reverb) | Gulf War», «Sweet phonk / / / X» — это не имя
	}
	return utf8.RuneCountInString(s) <= 60
}

// Убирает из названия видео «(Official Video)», «[1080p]», «| …», «#хэштеги».
func cleanYTTitle(t string) string {
	o := t
	for _, loc := range reBars.FindAllStringIndex(t, -1) { // « | …» вне скобок — хвост для поиска на YouTube
		if loc[0] > 0 && bracketDepth(t[:loc[0]]) == 0 {
			t = t[:loc[0]]
			break
		}
	}
	t = reHashtags.ReplaceAllString(t, "")
	for i := 0; i < 3; i++ {
		t = reTitleJunk.ReplaceAllString(t, "")
		t = reTitleTail.ReplaceAllString(t, "")
	}
	t = strings.TrimSpace(reSpaces.ReplaceAllString(t, " "))
	t = strings.Trim(t, " -–—|")
	if t == "" {
		return strings.TrimSpace(o)
	}
	return t
}

func bracketDepth(s string) int {
	d := 0
	for _, r := range s {
		switch r {
		case '(', '[', '【':
			d++
		case ')', ']', '】':
			if d > 0 {
				d--
			}
		}
	}
	return d
}

// fixArtistTitle решает, кто исполнитель и как называется трек.
//
//	artist, title — уже выбранные (теги важнее имени файла)
//	yt            — файл скачан с YouTube
//	auto          — исполнитель из автоописания YouTube Music (если есть)
func fixArtistTitle(artist, title string, yt bool, auto string) (string, string) {
	artist, title = strings.TrimSpace(artist), strings.TrimSpace(title)
	if junkArtist(artist) {
		artist = ""
	}
	if yt {
		if auto != "" { // YouTube Music: теги правильные, но если исполнителя нет — берём из описания
			if artist == "" {
				artist = auto
			}
			return cleanChannel(artist), cleanYTTitle(title)
		}
		raw := artist
		artist = cleanChannel(artist)
		if l, r, ok := splitDash(title); ok && !reVersion.MatchString(cleanYTTitle(r)) {
			switch {
			case sameArtist(l, artist):
				title = r
				if raw != artist || looseName(l) != looseName(artist) { // «EminemMusic», «BomfunkMCsVEVO» → как в названии
					artist = l
				}
			case artist != "" && sameArtist(r, artist):
				title = l // «Песня - автор»: название слева, справа сам канал-исполнитель
			case artist != "" && sameArtist(mainArtist(r), artist) && plausibleArtist(r):
				artist, title = r, l // «Stick Em Up — Groove Dealers, Tom Skeemask» у канала «GROOVE DEALERS»
			case plausibleArtist(l):
				artist, title = l, r // канал — не исполнитель: «KNISTERT - FABITEKK» у канала «dragão»
			}
		}
		return artist, cleanYTTitle(title)
	}
	if artist == "" { // нет исполнителя ни в тегах, ни в папках — может, он в названии
		if l, r, ok := splitDash(title); ok && plausibleArtist(l) && !reVersion.MatchString(r) {
			artist, title = l, r
		}
	}
	return artist, title
}

// Исполнитель и название из имени файла (без тегов): «0071 - GHOSTEMANE - Mercury».
func fileArtistTitle(stem string) (string, string) {
	s := stripIndex(stem)
	if l, r, ok := splitDash(s); ok && plausibleArtist(l) {
		return l, r
	}
	return "", s
}

// Ручные правки поверх всего (вызывается при обходе).
func applyTrackFix(id string, artist, album, title *string) {
	mu.RLock()
	f, ok := trackFixes[id]
	mu.RUnlock()
	if !ok {
		return
	}
	if f.Artist != "" {
		*artist = f.Artist
	}
	if f.Title != "" {
		*title = f.Title
	}
	if f.Album != "" {
		*album = f.Album
	}
}

// ---------- API ----------

type mbSuggest struct {
	Artist string `json:"artist"`
	Title  string `json:"title"`
	Album  string `json:"album,omitempty"`
	Year   string `json:"year,omitempty"`
	Score  int    `json:"score"`
}

// mbSearch ищет запись в MusicBrainz (в тестах подменяется).
var mbSearch = func(q string) ([]byte, error) {
	b, code, err := coverGet(mbBase+"/recording?fmt=json&limit=15&query="+url.QueryEscape(q), 1<<20)
	if err != nil {
		return nil, err
	}
	if code != 200 {
		return nil, errNet
	}
	return b, nil
}

// Название без «(2009 Remaster)», «(Live)» и т. п. — для поиска.
func searchTitle(t string) string {
	t = cleanYTTitle(t)
	out := []rune{}
	depth := 0
	for _, r := range t {
		switch r {
		case '(', '[':
			depth++
		case ')', ']':
			if depth > 0 {
				depth--
			}
		default:
			if depth == 0 {
				out = append(out, r)
			}
		}
	}
	if s := strings.TrimSpace(string(out)); s != "" {
		if l, r, ok := splitDash(s); ok && reVersion.MatchString(r) {
			return l
		}
		return s
	}
	return t
}

func mbQuote(s string) string {
	return `"` + strings.NewReplacer(`\`, `\\`, `"`, `\"`).Replace(s) + `"`
}

func suggestFor(artist, title string) ([]mbSuggest, error) {
	q := "recording:" + mbQuote(searchTitle(title))
	if artist != "" && artist != "Неизвестный исполнитель" {
		q += " AND artist:" + mbQuote(mainArtist(artist))
	}
	b, err := mbSearch(q)
	if err != nil {
		return nil, err
	}
	var res struct {
		Recordings []struct {
			Title  string  `json:"title"`
			Score  flexInt `json:"score"`
			Credit []struct {
				Name       string `json:"name"`
				JoinPhrase string `json:"joinphrase"`
			} `json:"artist-credit"`
			Releases []struct {
				Title string `json:"title"`
				Date  string `json:"date"`
				Group struct {
					Type string `json:"primary-type"`
				} `json:"release-group"`
			} `json:"releases"`
		} `json:"recordings"`
	}
	if json.Unmarshal(b, &res) != nil {
		return nil, errNet
	}
	seen := map[string]bool{}
	var out []mbSuggest
	for _, r := range res.Recordings {
		var a strings.Builder
		for _, c := range r.Credit {
			a.WriteString(c.Name + c.JoinPhrase)
		}
		s := mbSuggest{Artist: strings.TrimSpace(a.String()), Title: r.Title, Score: int(r.Score)}
		// альбом: самый ранний релиз-альбом, иначе любой
		for _, rel := range r.Releases {
			better := s.Album == "" || (rel.Group.Type == "Album" && rel.Date != "" && (s.Year == "" || rel.Date < s.Year))
			if better {
				s.Album, s.Year = rel.Title, rel.Date
			}
		}
		if len(s.Year) > 4 {
			s.Year = s.Year[:4]
		}
		k := looseName(s.Artist) + "\x00" + looseName(s.Title)
		if s.Artist == "" || seen[k] {
			continue
		}
		seen[k] = true
		out = append(out, s)
		if len(out) >= 8 {
			break
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Score > out[j].Score })
	return out, nil
}

// rescanFix перечитывает библиотеку после ручной правки (в тестах подменяется).
// Ждёт до 8 с, чтобы ответ пришёл уже с новыми именами; большой медленный диск — дочитает в фоне.
var rescanFix = func() {
	done := make(chan struct{})
	go func() { scan(); publish("library"); close(done) }()
	select {
	case <-done:
	case <-time.After(8 * time.Second):
	}
}

func trackFixHandler(w http.ResponseWriter, r *http.Request) bool {
	p := r.URL.Path
	if p != "/api/trackfix" && p != "/api/trackfix/suggest" {
		return false
	}
	if p == "/api/trackfix/suggest" {
		id := r.URL.Query().Get("id")
		mu.RLock()
		t := tracks[id]
		if t == nil {
			t = hiddenTr[id]
		}
		var art, title string
		if t != nil {
			art, title = t.tagArt(), t.Title
		}
		mu.RUnlock()
		if q := r.URL.Query().Get("title"); q != "" {
			title = q
		}
		if q, ok := r.URL.Query()["artist"]; ok {
			art = q[0]
		}
		if title == "" {
			writeJSON(w, 404, map[string]string{"error": "нет такого трека"})
			return true
		}
		list, err := suggestFor(art, title)
		if err == nil && len(list) == 0 && art != "" { // с исполнителем ничего — ищем по одному названию
			list, err = suggestFor("", title)
		}
		if err != nil {
			writeJSON(w, 502, map[string]string{"error": "сеть недоступна"})
			return true
		}
		writeJSON(w, 200, map[string]any{"list": list})
		return true
	}
	if r.Method == http.MethodGet {
		mu.RLock()
		res := map[string]any{"fixes": trackFixes}
		b, _ := json.Marshal(res)
		mu.RUnlock()
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_, _ = w.Write(b)
		return true
	}
	if r.Method != http.MethodPost {
		writeJSON(w, 405, map[string]string{"error": "метод не поддерживается"})
		return true
	}
	var b struct {
		ID string `json:"id"`
		trackFix
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&b) != nil || b.ID == "" {
		writeJSON(w, 400, map[string]string{"error": "плохой запрос"})
		return true
	}
	trim := func(s string) string {
		s = strings.TrimSpace(s)
		if utf8.RuneCountInString(s) > 200 {
			s = string([]rune(s)[:200])
		}
		return s
	}
	f := trackFix{Artist: trim(b.Artist), Title: trim(b.Title), Album: trim(b.Album)}
	mu.Lock()
	_, known := tracks[b.ID]
	if !known {
		_, known = hiddenTr[b.ID]
	}
	if !known && trackFixes[b.ID] == (trackFix{}) {
		mu.Unlock()
		writeJSON(w, 404, map[string]string{"error": "нет такого трека"})
		return true
	}
	if f == (trackFix{}) {
		delete(trackFixes, b.ID)
	} else {
		trackFixes[b.ID] = f
	}
	saveJSON("trackfix.json", trackFixes)
	mu.Unlock()
	rescanFix()
	writeJSON(w, 200, map[string]any{"ok": true})
	return true
}
