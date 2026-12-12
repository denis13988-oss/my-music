package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestDiscover(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		switch {
		case p == "/search/artist":
			if strings.Contains(r.URL.Query().Get("q"), "Doors") {
				fmt.Fprint(w, `{"data":[{"id":9,"name":"The Doors Tribute","nb_fan":5},{"id":1,"name":"The Doors","nb_fan":100}]}`)
			} else {
				fmt.Fprint(w, `{"data":[]}`)
			}
		case p == "/artist/1/related":
			fmt.Fprint(w, `{"data":[{"id":2,"name":"Jefferson Airplane"},{"id":3,"name":"Led Zeppelin"}]}`)
		case p == "/artist/1/top":
			fmt.Fprint(w, `{"data":[{"title":"Riders on the Storm","preview":"http://p/1.mp3","artist":{"name":"The Doors"},"album":{"id":11,"title":"L.A. Woman"}},
				{"title":"Doors0","preview":"http://p/0.mp3","artist":{"name":"The Doors"},"album":{"id":11,"title":"X"}}]}`)
		case p == "/artist/2/top":
			fmt.Fprint(w, `{"data":[{"title":"Somebody to Love","preview":"http://p/2.mp3","artist":{"name":"Jefferson Airplane"},"album":{"id":12,"title":"Surrealistic Pillow","cover_medium":"http://c/2.jpg"}},
				{"title":"White Rabbit","preview":"http://p/3.mp3","artist":{"name":"Jefferson Airplane"},"album":{"id":12,"title":"Surrealistic Pillow"}},
				{"title":"Third","preview":"http://p/4.mp3","artist":{"name":"Jefferson Airplane"},"album":{"id":12,"title":"Surrealistic Pillow"}}]}`)
		case p == "/album/11":
			fmt.Fprint(w, `{"genres":{"data":[{"name":"Rock"}]}}`)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()
	dzBase = srv.URL
	fakeLib()
	for id, tr := range tracks { // в тестовой библиотеке нет жанров у The Doors
		if tr.Artist == "The Doors" {
			tracks[id].rawGenre = ""
		}
	}
	enrichLocked()
	info, err := dzArtist("The Doors")
	if err != nil || info.ID != 1 || len(info.RelIDs) != 2 || len(info.Genres) != 1 || info.Genres[0] != "rock" {
		t.Fatalf("%+v %v", info, err)
	}
	artInfo["doors"] = info
	enrichLocked()
	if g := tracks["doors0"].Genres; len(g) != 1 || g[0] != "rock" {
		t.Fatalf("genres from catalog: %v", g)
	}
	favs["doors0"] = 1
	list, err := discover(true)
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, d := range list {
		got = append(got, d.Artist+" — "+d.Title)
	}
	// Led Zeppelin уже в библиотеке, «doors song 0» тоже; у Jefferson Airplane не больше двух треков
	want := "Jefferson Airplane — Somebody to Love|The Doors — Riders on the Storm|Jefferson Airplane — White Rabbit"
	if strings.Join(got, "|") != want {
		t.Fatalf("got %v", got)
	}
}
