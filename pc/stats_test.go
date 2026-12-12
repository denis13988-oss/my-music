package main

import (
	"encoding/json"
	"net/http/httptest"
	"testing"
	"time"
)

func TestTierOf(t *testing.T) {
	for n, want := range map[int]int{0: 0, 4: 0, 5: 1, 14: 1, 15: 2, 29: 2, 30: 3, 49: 3, 50: 4, 74: 4, 75: 5, 99: 5, 100: 6, 5000: 6} {
		if got := tierOf(n); got != want {
			t.Errorf("%d: %d want %d", n, got, want)
		}
	}
}

func TestComputeStats(t *testing.T) {
	mu.Lock()
	oldT, oldS, oldH, oldF := tracks, stats, history, feats
	defer func() { tracks, stats, history, feats = oldT, oldS, oldH, oldF; mu.Unlock() }()
	tracks = map[string]*Track{
		"a": {ID: "a", Artist: "Кино", Album: "Группа крови", Title: "Звезда", Genres: []string{"rusrock"}, Cover: true},
		"b": {ID: "b", Artist: "Кино", Album: "Группа крови", Title: "Спокойная ночь", Genres: []string{"rusrock"}},
		"c": {ID: "c", Artist: "Daft Punk", Album: "Discovery", Title: "One More Time", Genres: []string{"electronic"}},
	}
	stats = map[string]*Stat{"a": {Plays: 120}, "b": {Plays: 49}, "c": {Plays: 210}}
	feats = map[string]*Feat{"c": {Dur: 320}}
	loc := time.Local
	now := time.Date(2026, 12, 11, 20, 0, 0, 0, loc)
	at := func(daysAgo, hour int) int64 { return time.Date(2026, 12, 11-daysAgo, hour, 10, 0, 0, loc).Unix() }
	history = []HistItem{
		{ID: "a", T: at(40, 12), K: "play", D: 200},
		{ID: "a", T: at(2, 23), K: "play", D: 200},
		{ID: "b", T: at(1, 23), K: "play", D: 100},
		{ID: "c", T: at(1, 9), K: "skip"},
		{ID: "c", T: at(0, 10), K: "play"},
		{ID: "a", T: at(0, 11), K: "play", D: 200},
		{ID: "gone", T: at(0, 12), K: "play"},
	}
	w := computeStats("week", now)
	if w["plays"] != 4 || w["skips"] != 1 || w["tracks"] != 2+1 {
		t.Fatalf("week totals: plays=%v skips=%v tracks=%v", w["plays"], w["skips"], w["tracks"])
	}
	if w["sec"] != 200+100+320+200 {
		t.Errorf("sec %v", w["sec"])
	}
	tt := w["top_tracks"].([]*statCnt)
	if tt[0].ID != "a" || tt[0].N != 2 {
		t.Errorf("top track %+v", tt[0])
	}
	ta := w["top_artists"].([]*statCnt)
	if ta[0].Name != "Кино" || ta[0].N != 3 || ta[0].ID != "a" {
		t.Errorf("top artist %+v", ta[0])
	}
	if w["streak"] != 3 || w["best_streak"] != 3 {
		t.Errorf("streak %v best %v", w["streak"], w["best_streak"])
	}
	if s := w["series"].([]statBucket); len(s) != 7 || s[6].Plays != 2 || s[5].Plays != 1 {
		t.Errorf("series %+v", s)
	}
	if h := w["hours"].([]int); h[23] != 2 {
		t.Errorf("hours %v", h)
	}
	if w["new_tracks"] != 2 { // b и c впервые на этой неделе, a слушали 40 дней назад
		t.Errorf("new %v", w["new_tracks"])
	}
	if w["skip_artist"] != "Daft Punk" {
		t.Errorf("skip artist %v", w["skip_artist"])
	}
	for name, want := range map[string]int{"multiplatinum": 1, "rainbow": 0, "supernova": 2} {
		if g := w[name].([]string); len(g) != want {
			t.Errorf("%s %v", name, g)
		}
	}
	// ближе всего к награде: b — до платины 1 прослушивание
	type near = struct {
		ID   string `json:"id"`
		N    int    `json:"n"`
		Need int    `json:"need"`
		Tier int    `json:"tier"`
	}
	js, _ := json.Marshal(w["next"])
	var nx []near
	_ = json.Unmarshal(js, &nx)
	if len(nx) == 0 || nx[0].ID != "b" || nx[0].Need != 1 || nx[0].Tier != 4 {
		t.Errorf("next %s", js)
	}

	all := computeStats("", now)
	if all["period"] != "all" || all["plays"] != 120+49+210 {
		t.Errorf("all plays %v", all["plays"])
	}
	if tt := all["top_tracks"].([]*statCnt); tt[0].ID != "c" || tt[0].N != 210 {
		t.Errorf("all top %+v", tt[0])
	}
	if s := all["series"].([]statBucket); len(s) < 6 {
		t.Errorf("all series %d", len(s))
	}
	if y := computeStats("year", now)["series"].([]statBucket); len(y) != 12 {
		t.Errorf("year series %d", len(y))
	}
}

func TestStatsHTTP(t *testing.T) {
	mu.Lock()
	oldS := stats
	stats = map[string]*Stat{"x": {Plays: 101}}
	mu.Unlock()
	defer func() { mu.Lock(); stats = oldS; mu.Unlock() }()
	rec := httptest.NewRecorder()
	if !statsHandler(rec, httptest.NewRequest("GET", "/api/plays/x", nil)) {
		t.Fatal("not handled")
	}
	var r struct{ Plays, Tier int }
	_ = json.Unmarshal(rec.Body.Bytes(), &r)
	if r.Plays != 101 || r.Tier != 6 {
		t.Errorf("%s", rec.Body.String())
	}
	if statsHandler(httptest.NewRecorder(), httptest.NewRequest("POST", "/api/stats", nil)) {
		t.Error("POST must not be handled")
	}
	if d := playDur(httptest.NewRequest("POST", "/api/play/x?d=212.6", nil)); d != 213 {
		t.Errorf("dur %d", d)
	}
}
