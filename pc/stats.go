// Статистика прослушиваний и «награды» треков (золото, алмаз, радуга).
// Данные берутся из той же истории, что и для радио (history.json), и из общих счётчиков stats.json.
package main

import (
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
)

// Уровни наград, как музыкальные сертификации: число засчитанных прослушиваний трека.
var tierPlays = []int{5, 15, 30, 50, 75, 100}
var tierNames = []string{"gold", "platinum", "multiplatinum", "diamond", "rainbow", "supernova"}

// tierOf: 0 — нет награды, 1 золото 5+, 2 платина 15+, 3 мультиплатина 30+, 4 алмаз 50+, 5 радуга 75+, 6 сверхновая 100+.
func tierOf(plays int) int {
	n := 0
	for i, p := range tierPlays {
		if plays >= p {
			n = i + 1
		}
	}
	return n
}

type statCnt struct {
	Name   string `json:"name"`
	Artist string `json:"artist,omitempty"`
	Key    string `json:"key,omitempty"`
	ID     string `json:"id,omitempty"` // трек для обложки / сам трек
	N      int    `json:"n"`
	Sec    int    `json:"sec"`
}

type statBucket struct {
	T     int64 `json:"t"` // начало интервала, unix
	Plays int   `json:"plays"`
	Sec   int   `json:"sec"`
}

// durOf — длительность трека в секундах: из истории, из анализа звука или средняя.
func durOf(id string, d int, avg float64) float64 {
	if d > 0 {
		return float64(d)
	}
	if f := feats[id]; f != nil && f.Dur > 0 {
		return f.Dur
	}
	return avg
}

func dayStart(t time.Time) time.Time {
	y, m, d := t.Date()
	return time.Date(y, m, d, 0, 0, 0, 0, t.Location())
}

// computeStats считает всё для экрана «Статистика». period: week | month | year | all. mu должен быть захвачен на чтение.
func computeStats(period string, now time.Time) map[string]any {
	days := map[string]int{"week": 7, "month": 30, "year": 365}[period]
	if days == 0 {
		period = "all"
	}
	today := dayStart(now)
	var from int64
	if days > 0 {
		from = today.AddDate(0, 0, -(days - 1)).Unix()
	}

	// средняя длительность известных треков
	avg, na := 0.0, 0
	for id := range tracks {
		if f := feats[id]; f != nil && f.Dur > 0 {
			avg += f.Dur
			na++
		}
	}
	for _, h := range history {
		if h.D > 0 {
			avg += float64(h.D)
			na++
		}
	}
	if na > 0 {
		avg /= float64(na)
	} else {
		avg = 210
	}

	trk := map[string]*statCnt{}
	skips := map[string]int{}
	hours := make([]int, 24)
	wdays := make([]int, 7)
	dayPlays := map[int64]int{}
	var hFirst int64
	plays, sec, nskip := 0, 0.0, 0
	firstSeen := map[string]int64{}
	for _, h := range history {
		if h.K == "play" {
			if _, ok := firstSeen[h.ID]; !ok {
				firstSeen[h.ID] = h.T
			}
		}
		if hFirst == 0 || h.T < hFirst {
			hFirst = h.T
		}
		if h.T < from {
			continue
		}
		t := tracks[h.ID]
		if t == nil {
			continue
		}
		if h.K == "skip" {
			skips[t.Artist]++
			nskip++
			continue
		}
		if h.K != "play" {
			continue
		}
		d := durOf(h.ID, h.D, avg)
		c := trk[h.ID]
		if c == nil {
			c = &statCnt{Name: t.Title, Artist: t.Artist, ID: h.ID}
			trk[h.ID] = c
		}
		c.N++
		c.Sec += int(d)
		plays++
		sec += d
		lt := time.Unix(h.T, 0).In(now.Location())
		hours[lt.Hour()]++
		wdays[(int(lt.Weekday())+6)%7]++
		dayPlays[dayStart(lt).Unix()]++
	}
	// За всё время берём общие счётчики: они старше истории.
	if period == "all" {
		plays, sec = 0, 0
		for id, s := range stats {
			t := tracks[id]
			if t == nil || s.Plays == 0 {
				continue
			}
			c := trk[id]
			if c == nil {
				c = &statCnt{Name: t.Title, Artist: t.Artist, ID: id}
				trk[id] = c
			}
			if s.Plays > c.N {
				c.Sec += int(float64(s.Plays-c.N) * durOf(id, 0, avg))
				c.N = s.Plays
			}
		}
		for _, c := range trk {
			plays += c.N
			sec += float64(c.Sec)
		}
	}

	arts := map[string]*statCnt{}
	albs := map[string]*statCnt{}
	gens := map[string]*statCnt{}
	add := func(m map[string]*statCnt, k string, mk func() *statCnt, c *statCnt) {
		x := m[k]
		if x == nil {
			x = mk()
			m[k] = x
		}
		x.N += c.N
		x.Sec += c.Sec
		if x.ID == "" || tracks[x.ID] == nil || (!tracks[x.ID].Cover && tracks[c.ID].Cover) {
			x.ID = c.ID
		}
	}
	for id, c := range trk {
		t := tracks[id]
		add(arts, t.Artist, func() *statCnt { return &statCnt{Name: t.Artist} }, c)
		if t.Album != "" {
			add(albs, t.Artist+"\x00"+t.Album, func() *statCnt { return &statCnt{Name: t.Album, Artist: t.Artist} }, c)
		}
		for _, g := range t.Genres {
			g := g
			add(gens, g, func() *statCnt { return &statCnt{Name: genreName(g), Key: g} }, c)
		}
	}
	top := func(m map[string]*statCnt, n int) []*statCnt {
		out := make([]*statCnt, 0, len(m))
		for _, c := range m {
			out = append(out, c)
		}
		sort.Slice(out, func(i, j int) bool {
			if out[i].N != out[j].N {
				return out[i].N > out[j].N
			}
			if out[i].Sec != out[j].Sec {
				return out[i].Sec > out[j].Sec
			}
			return out[i].Name < out[j].Name
		})
		if len(out) > n {
			out = out[:n]
		}
		return out
	}

	// График: по дням (неделя, месяц) или по месяцам (год, всё время).
	var series []statBucket
	if days > 0 && days <= 31 {
		for i := days - 1; i >= 0; i-- {
			series = append(series, statBucket{T: today.AddDate(0, 0, -i).Unix()})
		}
	} else {
		start := time.Date(today.Year(), today.Month(), 1, 0, 0, 0, 0, today.Location())
		n := 12
		if days == 0 {
			n = 1
			if hFirst > 0 {
				f := time.Unix(hFirst, 0).In(now.Location())
				n = (today.Year()-f.Year())*12 + int(today.Month()-f.Month()) + 1
			}
			n = max(6, min(n, 36))
		}
		for i := n - 1; i >= 0; i-- {
			series = append(series, statBucket{T: start.AddDate(0, -i, 0).Unix()})
		}
	}
	if len(series) > 0 {
		for _, h := range history {
			if h.K != "play" || h.T < series[0].T || tracks[h.ID] == nil {
				continue
			}
			i := sort.Search(len(series), func(i int) bool { return series[i].T > h.T }) - 1
			if i >= 0 {
				series[i].Plays++
				series[i].Sec += int(durOf(h.ID, h.D, avg))
			}
		}
	}

	// Серии дней подряд — по всей истории.
	allDays := map[int64]bool{}
	for _, h := range history {
		if h.K == "play" {
			allDays[dayStart(time.Unix(h.T, 0).In(now.Location())).Unix()] = true
		}
	}
	streak := 0
	d := today
	if !allDays[d.Unix()] { // сегодня ещё можно успеть — считаем со вчера
		d = d.AddDate(0, 0, -1)
	}
	for allDays[dayStart(d).Unix()] {
		streak++
		d = d.AddDate(0, 0, -1)
	}
	best := 0
	keys := make([]int64, 0, len(allDays))
	for k := range allDays {
		keys = append(keys, k)
	}
	sort.Slice(keys, func(i, j int) bool { return keys[i] < keys[j] })
	run := 0
	for i, k := range keys {
		if i > 0 && dayStart(time.Unix(keys[i-1], 0).In(now.Location()).AddDate(0, 0, 1)).Unix() == k {
			run++
		} else {
			run = 1
		}
		best = max(best, run)
	}
	var peakDay int64
	peakN := 0
	for d, n := range dayPlays {
		if n > peakN || (n == peakN && d > peakDay) {
			peakDay, peakN = d, n
		}
	}

	// Награды — по общим счётчикам.
	awards := make([][]string, len(tierPlays)+1)
	type near struct {
		ID   string `json:"id"`
		N    int    `json:"n"`
		Need int    `json:"need"`
		Tier int    `json:"tier"`
	}
	var nexts []near
	everPlayed := 0
	for id := range tracks {
		s := stats[id]
		if s == nil || s.Plays == 0 {
			continue
		}
		everPlayed++
		tr := tierOf(s.Plays)
		awards[tr] = append(awards[tr], id)
		if s.Plays >= 2 && tr < len(tierPlays) {
			nexts = append(nexts, near{id, s.Plays, tierPlays[tr] - s.Plays, tr + 1})
		}
	}
	for _, ids := range awards {
		sort.Slice(ids, func(i, j int) bool {
			if a, b := stats[ids[i]].Plays, stats[ids[j]].Plays; a != b {
				return a > b
			}
			return ids[i] < ids[j]
		})
	}
	sort.Slice(nexts, func(i, j int) bool {
		if nexts[i].Need != nexts[j].Need {
			return nexts[i].Need < nexts[j].Need
		}
		return nexts[i].ID < nexts[j].ID
	})
	if len(nexts) > 6 {
		nexts = nexts[:6]
	}

	newTracks := 0
	if from > 0 && hFirst > 0 && hFirst < from {
		for id, t0 := range firstSeen {
			if t0 >= from && tracks[id] != nil {
				newTracks++
			}
		}
	}
	skipArt, skipN := "", 0
	for a, n := range skips {
		if n > skipN || (n == skipN && a < skipArt) {
			skipArt, skipN = a, n
		}
	}

	out := map[string]any{
		"period":      period,
		"from":        from,
		"plays":       plays,
		"sec":         int(sec),
		"skips":       nskip,
		"tracks":      len(trk),
		"artists":     len(arts),
		"top_tracks":  top(trk, 25),
		"top_artists": top(arts, 12),
		"top_albums":  top(albs, 12),
		"top_genres":  top(gens, 10),
		"series":      series,
		"hours":       hours,
		"weekdays":    wdays,
		"streak":      streak,
		"best_streak": best,
		"peak_day":    peakDay,
		"peak_n":      peakN,
		"new_tracks":  newTracks,
		"skip_artist": skipArt,
		"skip_n":      skipN,
		"library":     len(tracks),
		"ever":        everPlayed,
		"since":       hFirst,
		"next":        nexts,
		"tiers":       tierPlays,
		"tier_names":  tierNames,
	}
	for i, name := range tierNames {
		out[name] = append([]string{}, awards[i+1]...)
	}
	return out
}

func statsHandler(w http.ResponseWriter, r *http.Request) bool {
	p := r.URL.Path
	if r.Method != http.MethodGet {
		return false
	}
	switch {
	case p == "/api/stats":
		mu.RLock()
		out := computeStats(r.URL.Query().Get("period"), time.Now())
		mu.RUnlock()
		writeJSON(w, 200, out)
	case strings.HasPrefix(p, "/api/plays/"): // счётчик одного трека (телефон узнаёт о новой награде)
		id := strings.TrimPrefix(p, "/api/plays/")
		mu.RLock()
		n := 0
		if s := stats[id]; s != nil {
			n = s.Plays
		}
		mu.RUnlock()
		writeJSON(w, 200, map[string]int{"plays": n, "tier": tierOf(n)})
	default:
		return false
	}
	return true
}

// playDur разбирает ?d= из запроса /api/play: длительность трека в секундах.
func playDur(r *http.Request) int {
	d, _ := strconv.ParseFloat(r.URL.Query().Get("d"), 64)
	if d <= 0 || d > 6*3600 {
		return 0
	}
	return int(d + .5)
}
