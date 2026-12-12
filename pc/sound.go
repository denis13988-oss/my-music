package main

// Выравнивание громкости (как «Нормализация громкости» в Spotify).
// Для каждого трека храним интегральную громкость в LUFS. Откуда она берётся:
//   - из тегов ReplayGain / R128, если они есть в файле (читаем здесь, на сервере);
//   - иначе окно на ПК само декодирует трек, считает LUFS по ITU-R BS.1770 и присылает сюда.
// Плеер по этим числам подбирает усиление так, чтобы все треки звучали одинаково громко.

import (
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/dhowden/tag"
)

type Loud struct {
	LUFS float64 `json:"lufs"`           // интегральная громкость
	Peak float64 `json:"peak,omitempty"` // пик сэмплов, 1.0 = 0 dBFS; 0 — неизвестен
	Src  string  `json:"src,omitempty"`  // "tag" — из тегов, "scan" — посчитано в окне ПК
	Err  int     `json:"err,omitempty"`  // разобрать не удалось
	Dur  float64 `json:"dur,omitempty"`  // настоящая длительность, с (браузер у VBR-mp3 ошибается)
}

var (
	loudMu     sync.Mutex
	louds      = map[string]*Loud{}
	loudNoTag  = map[string]bool{} // теги уже смотрели, громкости в них нет
	loudDirty  bool
	loudLoaded sync.Once
)

const loudFile = "loudness.json"

func loudInit() {
	loudLoaded.Do(func() {
		loudMu.Lock()
		loadJSON(loudFile, &louds)
		if louds == nil {
			louds = map[string]*Loud{}
		}
		loudMu.Unlock()
		go func() {
			for range time.Tick(15 * time.Second) {
				loudFlush()
			}
		}()
	})
}

func loudFlush() {
	loudMu.Lock()
	defer loudMu.Unlock()
	if loudDirty {
		saveJSON(loudFile, louds)
		loudDirty = false
	}
}

// Число из строки вида "-7.32 dB", "+1.5dB", "0.988".
func rgNum(s string) (float64, bool) {
	s = strings.ToLower(strings.TrimSpace(strings.Trim(strings.ReplaceAll(s, ",", "."), "\x00")))
	s = strings.TrimSpace(strings.TrimSuffix(s, "db"))
	v, err := strconv.ParseFloat(strings.TrimPrefix(s, "+"), 64)
	if err != nil || math.IsNaN(v) || math.IsInf(v, 0) {
		return 0, false
	}
	return v, true
}

// Громкость из «сырых» тегов (ID3 TXXX, Vorbis comments, MP4 ----).
func loudFromRaw(raw map[string]interface{}) (Loud, bool) {
	var gain, peak, r128 float64
	var hasGain, hasPeak, hasR128 bool
	for k, v := range raw {
		key, val := k, ""
		switch x := v.(type) {
		case *tag.Comm:
			key, val = x.Description, x.Text
		case string:
			val = x
		case []string:
			val = strings.Join(x, ";")
		default:
			continue
		}
		key = strings.ToLower(strings.TrimSpace(strings.Trim(key, "\x00")))
		val = strings.Trim(val, "\x00 ")
		if i := strings.LastIndex(key, ":"); i >= 0 { // ----:com.apple.iTunes:replaygain_track_gain
			key = key[i+1:]
		}
		val, _, _ = strings.Cut(val, ";")
		switch key {
		case "replaygain_track_gain":
			gain, hasGain = rgNum(val)
		case "replaygain_track_peak":
			peak, hasPeak = rgNum(val)
		case "r128_track_gain":
			if n, err := strconv.Atoi(strings.TrimSpace(val)); err == nil {
				r128, hasR128 = float64(n)/256, true
			}
		}
	}
	var l Loud
	switch {
	case hasGain: // ReplayGain 2: опорный уровень −18 LUFS
		l.LUFS = -18 - gain
	case hasR128: // Opus R128: опорный уровень −23 LUFS
		l.LUFS = -23 - r128
	default:
		return l, false
	}
	if l.LUFS < -70 || l.LUFS > 5 {
		return Loud{}, false
	}
	if hasPeak && peak > 0 && peak < 10 {
		l.Peak = peak
	}
	l.LUFS = math.Round(l.LUFS*100) / 100
	l.Src = "tag"
	return l, true
}

func loudFromFile(path string) (l Loud, ok bool) {
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()
	defer func() {
		if recover() != nil {
			ok = false
		}
	}()
	m, err := tag.ReadFrom(f)
	if err != nil {
		return
	}
	return loudFromRaw(m.Raw())
}

// Громкость трека: из памяти или из тегов. nil — надо посчитать в окне ПК.
func loudOf(id string) *Loud {
	loudMu.Lock()
	if l := louds[id]; l != nil {
		loudMu.Unlock()
		return l
	}
	checked := loudNoTag[id]
	loudMu.Unlock()
	if checked {
		return nil
	}
	mu.RLock()
	t := tracks[id]
	path := ""
	if t != nil {
		path = t.path
	}
	mu.RUnlock()
	if path == "" {
		return nil
	}
	l, ok := loudFromFile(path)
	loudMu.Lock()
	defer loudMu.Unlock()
	if !ok {
		loudNoTag[id] = true
		return nil
	}
	louds[id] = &l
	loudDirty = true
	return &l
}

// Треки, громкость которых ещё не известна: сначала самые слушаемые.
func loudTodo(n int) (ids []string, done, total int) {
	type cand struct {
		id    string
		plays int
	}
	var cs []cand
	mu.RLock()
	total = len(tracks)
	for id, t := range tracks {
		p := t.Plays
		if s := stats[id]; s != nil {
			p = s.Plays
		}
		cs = append(cs, cand{id, p})
	}
	mu.RUnlock()
	sort.Slice(cs, func(i, j int) bool {
		if cs[i].plays != cs[j].plays {
			return cs[i].plays > cs[j].plays
		}
		return cs[i].id < cs[j].id
	})
	tagReads := 0
	for _, c := range cs {
		loudMu.Lock()
		l, noTag := louds[c.id], loudNoTag[c.id]
		loudMu.Unlock()
		if l != nil {
			done++
			continue
		}
		if !noTag && tagReads < 300 { // теги читаем порциями, чтобы ответ был быстрым
			tagReads++
			if loudOf(c.id) != nil {
				done++
				continue
			}
		}
		if len(ids) < n {
			ids = append(ids, c.id)
		}
	}
	return
}

// API громкости. Возвращает false, если путь не наш.
func soundHandler(w http.ResponseWriter, r *http.Request) bool {
	p := r.URL.Path
	if p != "/api/loud" && !strings.HasPrefix(p, "/api/loud/") {
		return false
	}
	loudInit()
	get := r.Method == http.MethodGet || r.Method == http.MethodHead
	post := r.Method == http.MethodPost
	switch {
	case get && p == "/api/loud/todo":
		ids, d, t := loudTodo(4)
		if ids == nil {
			ids = []string{}
		}
		writeJSON(w, 200, map[string]any{"ids": ids, "done": d, "total": t})
	case get && p == "/api/loud": // ?ids=a,b,c — сразу несколько (для очереди)
		out := map[string]*Loud{}
		for _, id := range strings.Split(r.URL.Query().Get("ids"), ",") {
			if id = strings.TrimSpace(id); id != "" && len(out) < 200 {
				if l := loudOf(id); l != nil {
					out[id] = l
				}
			}
		}
		writeJSON(w, 200, out)
	case get:
		id := strings.TrimPrefix(p, "/api/loud/")
		if l := loudOf(id); l != nil {
			writeJSON(w, 200, l)
		} else {
			writeJSON(w, 200, map[string]bool{"need": true})
		}
	case post:
		id := strings.TrimPrefix(p, "/api/loud/")
		var l Loud
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&l) != nil ||
			math.IsNaN(l.LUFS) || math.IsInf(l.LUFS, 0) || math.IsNaN(l.Peak) || math.IsInf(l.Peak, 0) {
			writeJSON(w, 400, map[string]string{"error": "неверный запрос"})
			return true
		}
		mu.RLock()
		ok := tracks[id] != nil
		mu.RUnlock()
		if !ok {
			writeJSON(w, 404, map[string]string{"error": "нет такого трека"})
			return true
		}
		if l.Err == 0 && (l.LUFS < -70 || l.LUFS > 5) {
			l = Loud{Err: 1} // тишина или мусор — не выравниваем
		}
		l.LUFS = math.Round(l.LUFS*100) / 100
		l.Peak = math.Round(l.Peak*10000) / 10000
		if math.IsNaN(l.Dur) || math.IsInf(l.Dur, 0) || l.Dur < 0 || l.Dur > 86400 {
			l.Dur = 0
		}
		l.Src = "scan"
		loudMu.Lock()
		if old := louds[id]; old == nil || old.Src != "tag" { // теги точнее нашего анализа
			louds[id] = &l
			loudDirty = true
		} else if l.Dur > 0 && old.Dur != l.Dur { // у трека с тегами запоминаем только длительность
			c := *old
			c.Dur = l.Dur
			louds[id] = &c
			loudDirty = true
		}
		loudMu.Unlock()
		writeJSON(w, 200, map[string]bool{"ok": true})
	default:
		writeJSON(w, 405, map[string]string{"error": fmt.Sprintf("метод %s не поддерживается", r.Method)})
	}
	return true
}
