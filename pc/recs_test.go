package main

import (
	"fmt"
	"reflect"
	"testing"
)

func TestNormGenres(t *testing.T) {
	cases := map[string][]string{
		"Hip-Hop/Rap":              {"hiphop"},
		"Rock; Alternative":        {"rock", "alternative"},
		"Alternative Rock":         {"alternative"},
		"Русский рок":              {"rusrock"},
		"Post-Punk":                {"postpunk"},
		"Drum & Bass":              {"dnb"},
		"Synth-pop":                {"synthwave"},
		"K-Pop":                    {"kpop"},
		"Other":                    nil,
		"(17)":                     nil,
		"Dubstep":                  {"dubstep"},
		"Soundtrack":               {"soundtrack"},
		"Shoegaze":                 {"indie"},
		"Вася-кор":                 {"x:вася-кор"},
		"Heavy Metal, Hard Rock":   {"metal", "rock"},
		"Phonk":                    {"phonk"},
		"R&B":                      {"rnb"},
		"Electronic/Dance/Ambient": {"electronic", "dance", "ambient"},
	}
	for in, want := range cases {
		if got := normGenres(in); !reflect.DeepEqual(got, want) {
			t.Errorf("%q: got %v want %v", in, got, want)
		}
	}
}

func TestMainArtist(t *testing.T) {
	for in, want := range map[string]string{"The Doors": "doors", "Eminem feat. Rihanna": "eminem", "Кино": "кино", "AC/DC": "ac dc"} {
		if got := artKey(in); got != want {
			t.Errorf("%q: %q want %q", in, got, want)
		}
	}
}

func TestKeySim(t *testing.T) {
	c := &Feat{Key: 0, KC: 1}               // до мажор
	am := &Feat{Key: 9, Minor: true, KC: 1} // ля минор — параллельный
	g := &Feat{Key: 7, KC: 1}               // соль мажор — соседний
	fs := &Feat{Key: 6, KC: 1}              // фа-диез — дальний
	if !(keySim(c, am) > .8 && keySim(c, g) > .7 && keySim(c, fs) < .2) {
		t.Fatal(keySim(c, am), keySim(c, g), keySim(c, fs))
	}
}

// Небольшая библиотека: рок, рэп, классика.
func fakeLib() {
	tracks = map[string]*Track{}
	stats = map[string]*Stat{}
	favs = map[string]int64{}
	feats = map[string]*Feat{}
	history = nil
	artInfo = map[string]*ArtInfo{}
	add := func(id, artist, genre string, bpm, db float64, year int) {
		tracks[id] = &Track{ID: id, Artist: artist, Album: artist + " LP", Title: id, rawGenre: genre, Year: year}
		feats[id] = &Feat{BPM: bpm, Pulse: .5, DB: db, Cen: 2000, Flat: .2, KC: .1}
	}
	for i := 0; i < 6; i++ {
		add(fmt.Sprintf("doors%d", i), "The Doors", "Rock", 120, -12, 1967)
		add(fmt.Sprintf("zep%d", i), "Led Zeppelin", "Hard Rock", 125, -11, 1971)
		add(fmt.Sprintf("flo%d", i), "Pink Floyd", "Progressive Rock", 100, -15, 1973)
		add(fmt.Sprintf("em%d", i), "Eminem", "Hip-Hop", 90, -7, 2002)
		add(fmt.Sprintf("kd%d", i), "Kendrick Lamar", "Hip-Hop/Rap", 95, -8, 2015)
		add(fmt.Sprintf("bach%d", i), "Bach", "Classical", 70, -24, 1720)
		add(fmt.Sprintf("dp%d", i), "Deep Purple", "Rock", 122, -11, 1972)
		add(fmt.Sprintf("kn%d", i), "Kanye West", "Rap", 92, -8, 2007)
		add(fmt.Sprintf("x%d", i), "Xzibit", "Hip Hop", 93, -7, 2000)
	}
	enrichLocked()
}

func fam(id string) string {
	switch id[0] {
	case 'd', 'z', 'f':
		return "rock"
	case 'e', 'k', 'x':
		return "rap"
	}
	return "classic"
}

func TestRadioFromTrack(t *testing.T) {
	for k := 0; k < 30; k++ {
		radioFromTrack(t)
	}
}

func radioFromTrack(t *testing.T) {
	fakeLib()
	ids := radio(RadioReq{Seed: "doors0", N: 10})
	if len(ids) != 10 {
		t.Fatal(ids)
	}
	rock := 0
	for i, id := range ids {
		if id == "doors0" {
			t.Fatal("seed repeated")
		}
		if fam(id) == "rock" {
			rock++
		}
		if i > 0 && tracks[id].Artist == tracks[ids[i-1]].Artist {
			t.Errorf("same artist twice in a row: %v", ids)
		}
	}
	if rock < 9 {
		t.Errorf("radio from The Doors went off genre: %v", ids)
	}
}

func TestRadioLearnsSkips(t *testing.T) {
	for k := 0; k < 30; k++ {
		radioLearnsSkips(t)
	}
}

func radioLearnsSkips(t *testing.T) {
	fakeLib()
	// пропускаем весь рок, дослушиваем рэп: радио должно сместиться
	sess := []SessItem{{"doors0", "done"}, {"zep0", "skip"}, {"flo0", "skip"}, {"doors1", "skip"}, {"em0", "like"}, {"kd0", "done"}}
	ids := radio(RadioReq{Seed: "doors0", Session: sess, N: 6})
	rap := 0
	for _, id := range ids {
		if fam(id) == "rap" {
			rap++
		}
	}
	if rap < 5 {
		t.Errorf("radio ignored skips: %v", ids)
	}
}

func TestGenreMix(t *testing.T) {
	fakeLib()
	ids := radio(RadioReq{Genre: "hiphop", N: 10})
	for _, id := range ids {
		if fam(id) != "rap" {
			t.Errorf("genre mix leaked: %v", ids)
		}
	}
	if len(ids) != 10 {
		t.Errorf("want 10 got %v", ids)
	}
	gl := genreList()
	if len(gl) == 0 {
		t.Fatal("no genres")
	}
}

func TestRelatedArtists(t *testing.T) {
	fakeLib()
	artInfo["doors"] = &ArtInfo{Name: "The Doors", Related: []string{"Pink Floyd", "Jefferson Airplane"}}
	s := similarArtists("The Doors")
	in := s["in"].([]string)
	if len(in) == 0 || in[0] != "Pink Floyd" {
		t.Errorf("similar: %v", s)
	}
	if out := s["out"].([]string); len(out) != 1 || out[0] != "Jefferson Airplane" {
		t.Errorf("out: %v", out)
	}
}
