// Похожие исполнители и жанры из открытого каталога Deezer: без ключей и регистрации.
// Если каталог недоступен, рекомендации работают по тегам, звуку и истории.
package main

import (
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strings"
	"time"
)

var dzBase = "https://api.deezer.com"

var dzClient = &http.Client{Timeout: 12 * time.Second}

func dzGet(path string, v any) error {
	time.Sleep(350 * time.Millisecond) // не чаще ~3 запросов в секунду
	resp, err := dzClient.Get(dzBase + path)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return fmt.Errorf("http %d", resp.StatusCode)
	}
	return json.NewDecoder(resp.Body).Decode(v)
}

type dzErr struct{ net bool }

func (e dzErr) Error() string { return "deezer" }

// Загружает сведения об одном исполнителе. Ошибка сети — вернуть dzErr{net:true}.
func dzArtist(name string) (*ArtInfo, error) {
	var s struct {
		Data []struct {
			ID   int    `json:"id"`
			Name string `json:"name"`
			Pic  string `json:"picture_medium"`
			Fans int    `json:"nb_fan"`
		} `json:"data"`
	}
	if err := dzGet("/search/artist?limit=8&q="+url.QueryEscape(name), &s); err != nil {
		return nil, dzErr{true}
	}
	info := &ArtInfo{Name: name, T: time.Now().Unix()}
	want := artKey(name)
	id, fans := 0, -1
	for _, a := range s.Data {
		if artKey(a.Name) == want && a.Fans > fans { // только точное совпадение имени, иначе не тот исполнитель
			id, fans, info.Pic = a.ID, a.Fans, a.Pic
		}
	}
	if id == 0 {
		return info, nil
	}
	info.ID = id
	var rel struct {
		Data []struct {
			ID   int    `json:"id"`
			Name string `json:"name"`
		} `json:"data"`
	}
	if err := dzGet(fmt.Sprintf("/artist/%d/related?limit=25", id), &rel); err != nil {
		return nil, dzErr{true}
	}
	for _, r := range rel.Data {
		info.Related = append(info.Related, r.Name)
		info.RelIDs = append(info.RelIDs, r.ID)
	}
	var top struct {
		Data []struct {
			Album struct {
				ID int `json:"id"`
			} `json:"album"`
		} `json:"data"`
	}
	if dzGet(fmt.Sprintf("/artist/%d/top?limit=10", id), &top) == nil {
		seen := map[int]bool{}
		cnt := map[string]int{}
		for _, t := range top.Data {
			if t.Album.ID == 0 || seen[t.Album.ID] || len(seen) >= 2 {
				continue
			}
			seen[t.Album.ID] = true
			var al struct {
				Genres struct {
					Data []struct {
						Name string `json:"name"`
					} `json:"data"`
				} `json:"genres"`
			}
			if dzGet(fmt.Sprintf("/album/%d", t.Album.ID), &al) != nil {
				continue
			}
			for _, g := range al.Genres.Data {
				for _, k := range normGenres(g.Name) {
					cnt[k]++
				}
			}
		}
		info.Genres = topKeys(cnt, 2)
	}
	return info, nil
}

func dzWorker() {
	if os.Getenv("MYMUSIC_NO_NET") != "" {
		return
	}
	if v := os.Getenv("MYMUSIC_DZ"); v != "" { // для проверки на тестовом каталоге
		dzBase = v
	} else {
		time.Sleep(20 * time.Second)
	}
	go discover(false) // заранее, чтобы раздел «Новое для тебя» открывался сразу
	for {
		// какие исполнители библиотеки ещё не разобраны (или давно)
		mu.RLock()
		now := time.Now().Unix()
		todo := map[string]string{}
		for _, t := range tracks {
			k := artKey(t.Artist)
			if k == "" || strings.Contains(k, "неизвестный") || strings.Contains(k, "unknown") || strings.Contains(k, "various") {
				continue
			}
			ai := artInfo[k]
			if ai == nil || (ai.Fail > 0 && now-ai.T > 86400) || now-ai.T > 45*86400 {
				todo[k] = primaryArtist(t.Artist)
			}
		}
		mu.RUnlock()
		if len(todo) == 0 { // всё разобрано или библиотека ещё сканируется
			time.Sleep(time.Minute)
			continue
		}
		done := 0
		for k, name := range todo {
			info, err := dzArtist(name)
			if err != nil {
				mu.Lock()
				if artInfo[k] == nil {
					artInfo[k] = &ArtInfo{Name: name}
				}
				artInfo[k].Fail++
				artInfo[k].T = time.Now().Unix()
				dirty["artists.json"] = true
				mu.Unlock()
				time.Sleep(30 * time.Minute) // нет сети или каталог недоступен
				break
			}
			mu.Lock()
			artInfo[k] = info
			dirty["artists.json"] = true
			done++
			if done%15 == 0 {
				enrichLocked()
			}
			mu.Unlock()
		}
		mu.Lock()
		enrichLocked()
		mu.Unlock()
		if done > 0 {
			_, _ = discover(true)
		}
	}
}

/* ---------- «Новое для тебя»: треки из интернета под твой вкус ---------- */

type DiscTrack struct {
	Artist  string  `json:"artist"`
	Title   string  `json:"title"`
	Album   string  `json:"album"`
	Cover   string  `json:"cover"`
	Preview string  `json:"preview"` // 30 секунд, mp3
	Link    string  `json:"link"`
	Why     string  `json:"why"`
	Key     string  `json:"key"`
	New     bool    `json:"new"` // исполнителя нет в библиотеке
	score   float64 // для сортировки
}

type dzTop struct {
	t    int64
	list []DiscTrack
}

var (
	dzTopCache = map[int]*dzTop{}
	discCache  []DiscTrack
	discAt     int64
	discNo     = map[string]int64{} // «не интересно»: ключ трека или "a:"+исполнитель
)

func discKey(artist, title string) string { return artKey(artist) + "\x00" + normName(title) }

func dzArtistTop(id int) []DiscTrack {
	mu.RLock()
	c := dzTopCache[id]
	mu.RUnlock()
	if c != nil && time.Now().Unix()-c.t < 86400 {
		return c.list
	}
	var top struct {
		Data []struct {
			Title   string `json:"title"`
			Link    string `json:"link"`
			Preview string `json:"preview"`
			Artist  struct {
				Name string `json:"name"`
			} `json:"artist"`
			Album struct {
				Title string `json:"title"`
				Cover string `json:"cover_medium"`
			} `json:"album"`
		} `json:"data"`
	}
	if dzGet(fmt.Sprintf("/artist/%d/top?limit=6", id), &top) != nil {
		return nil
	}
	var out []DiscTrack
	for _, d := range top.Data {
		out = append(out, DiscTrack{Artist: d.Artist.Name, Title: d.Title, Album: d.Album.Title, Cover: d.Album.Cover,
			Preview: d.Preview, Link: d.Link, Key: discKey(d.Artist.Name, d.Title)})
	}
	mu.Lock()
	dzTopCache[id] = &dzTop{time.Now().Unix(), out}
	mu.Unlock()
	return out
}

// Подбор: вкус по библиотеке (прослушивания, ♥, пропуски) -> похожие исполнители из каталога,
// которых у тебя нет -> их лучшие треки. Плюс новые для тебя треки любимых исполнителей.
func discover(force bool) ([]DiscTrack, error) {
	mu.RLock()
	if !force && discCache != nil && time.Now().Unix()-discAt < 6*3600 {
		out := discCache
		mu.RUnlock()
		return out, nil
	}
	taste := map[string]float64{}
	have := map[string]bool{}
	haveArt := map[string]bool{}
	names := map[string]string{}
	for id, t := range tracks {
		k := artKey(t.Artist)
		haveArt[k] = true
		have[discKey(primaryArtist(t.Artist), t.Title)] = true
		names[k] = primaryArtist(t.Artist)
		w := .15
		if s := stats[id]; s != nil {
			w += math.Log1p(float64(s.Plays)) - .6*float64(s.Skips)/float64(s.Plays+s.Skips+1)
		}
		if favs[id] != 0 {
			w += 2.5
		}
		taste[k] += w
	}
	type src struct {
		k string
		w float64
	}
	var srcs []src
	for k, w := range taste {
		if ai := artInfo[k]; ai != nil && ai.ID != 0 && w > 0 {
			srcs = append(srcs, src{k, w})
		}
	}
	sort.Slice(srcs, func(i, j int) bool { return srcs[i].w > srcs[j].w })
	if len(srcs) > 25 {
		srcs = srcs[:25]
	}
	type cand struct {
		id   int
		name string
		w    float64
		why  string
		bw   float64
		new  bool
	}
	cands := map[int]*cand{}
	for _, s := range srcs {
		ai := artInfo[s.k]
		for i, rid := range ai.RelIDs {
			if i >= len(ai.Related) {
				break
			}
			rk := artKey(ai.Related[i])
			if haveArt[rk] || discNo["a:"+rk] != 0 {
				continue
			}
			w := s.w * math.Max(.3, 1-.035*float64(i))
			c := cands[rid]
			if c == nil {
				c = &cand{id: rid, name: ai.Related[i], new: true}
				cands[rid] = c
			}
			c.w += w
			if w > c.bw {
				c.bw, c.why = w, "похоже на "+names[s.k]
			}
		}
	}
	// любимые исполнители: их известные треки, которых нет в библиотеке
	for i, s := range srcs {
		if i >= 8 {
			break
		}
		ai := artInfo[s.k]
		if cands[ai.ID] == nil {
			cands[ai.ID] = &cand{id: ai.ID, name: names[s.k], w: s.w * .5, why: "ещё у " + names[s.k]}
		}
	}
	mu.RUnlock()
	if len(srcs) == 0 {
		return nil, fmt.Errorf("каталог исполнителей ещё не загружен")
	}
	var cl []*cand
	for _, c := range cands {
		cl = append(cl, c)
	}
	sort.Slice(cl, func(i, j int) bool { return cl[i].w > cl[j].w })
	if len(cl) > 24 {
		cl = cl[:24]
	}
	var out []DiscTrack
	for _, c := range cl {
		n := 0
		for _, t := range dzArtistTop(c.id) {
			if have[t.Key] || discNo[t.Key] != 0 || t.Preview == "" {
				continue
			}
			t.Why, t.New = c.why, c.new
			t.score = c.w / float64(1+n) // у каждого исполнителя первые треки важнее
			out = append(out, t)
			n++
			if n == 2 {
				break
			}
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].score > out[j].score })
	if len(out) > 40 {
		out = out[:40]
	}
	// без двух треков одного исполнителя подряд
	for i := 1; i < len(out); i++ {
		if artKey(out[i].Artist) == artKey(out[i-1].Artist) {
			for j := i + 1; j < len(out); j++ {
				if artKey(out[j].Artist) != artKey(out[i].Artist) {
					out[i], out[j] = out[j], out[i]
					break
				}
			}
		}
	}
	mu.Lock()
	discCache, discAt = out, time.Now().Unix()
	mu.Unlock()
	return out, nil
}
