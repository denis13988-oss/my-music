package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestCoverRank(t *testing.T) {
	cases := map[string]bool{
		"cover.jpg": true, "Folder.JPG": true, "front.png": true, "AlbumArt_{X}_Large.jpg": true,
		"Обложка.jpg": true, "back.jpg": false, "cd.jpg": false, "photo.jpg": false,
		"cover.txt": false, "AlbumArtSmall.jpg": false, "IMG_0001.jpg": false,
	}
	for name, want := range cases {
		if got := coverRank(name) > 0; got != want {
			t.Errorf("coverRank(%q) > 0 = %v, ожидали %v", name, got, want)
		}
	}
	if coverRank("cover.jpg") <= coverRank("my cover scan.jpg") {
		t.Error("cover.jpg должен быть важнее произвольного *cover*")
	}
}

func TestFolderCover(t *testing.T) {
	dir := t.TempDir()
	if folderCover(dir) != "" {
		t.Fatal("в пустой папке не должно быть обложки")
	}
	_ = os.WriteFile(filepath.Join(dir, "photo.jpg"), []byte("x"), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "back.jpg"), []byte("x"), 0o644)
	if f := folderCover(dir); f != "" {
		t.Fatalf("случайные картинки не обложка, а получили %q", f)
	}
	time.Sleep(20 * time.Millisecond)
	_ = os.WriteFile(filepath.Join(dir, "front cover small.png"), []byte("x"), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "Folder.jpg"), []byte("x"), 0o644)
	// время изменения папки могло не смениться на грубых ФС — сбрасываем кэш
	dirCoverMu.Lock()
	delete(dirCovers, dir)
	dirCoverMu.Unlock()
	if f := folderCover(dir); filepath.Base(f) != "Folder.jpg" {
		t.Fatalf("ожидали Folder.jpg, получили %q", f)
	}
}

func TestLooseAndTitles(t *testing.T) {
	if loose("AC/DC") != loose("ac-dc") || loose("  Кино ") != "кино" {
		t.Error("loose")
	}
	if baseTitle("Abbey Road (Remastered 2009) [Deluxe]") != "Abbey Road" {
		t.Errorf("baseTitle: %q", baseTitle("Abbey Road (Remastered 2009) [Deluxe]"))
	}
	if mainArtist("Daft Punk feat. Pharrell Williams") != "Daft Punk" || mainArtist("Simon & Garfunkel") != "Simon" {
		t.Error("mainArtist")
	}
	if !artistMatches("Simon & Garfunkel", []string{"Simon & Garfunkel"}) {
		t.Error("полное имя дуэта должно совпасть")
	}
	if !artistMatches("Daft Punk feat. Pharrell", []string{"Daft Punk"}) {
		t.Error("feat")
	}
	if artistMatches("Кино", []string{"Кинотеатр"}) {
		t.Error("ложное совпадение")
	}
}

func TestFindOnlineCover(t *testing.T) {
	img := append([]byte("\xff\xd8\xff\xe0\x00\x10JFIF\x00"), make([]byte, 300)...)
	var queries []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.HasPrefix(r.URL.Path, "/ws/2/release-group/"):
			queries = append(queries, r.URL.Query().Get("query"))
			if r.Header.Get("User-Agent") == "" {
				t.Error("нет User-Agent")
			}
			w.Write([]byte(`{"release-groups":[
				{"id":"wrong","score":100,"title":"Группа крови","artist-credit":[{"name":"Другая группа","artist":{"name":"Другая группа"}}]},
				{"id":"nocover","score":"95","title":"Группа крови","artist-credit":[{"name":"Кино","artist":{"name":"Кино"}}]},
				{"id":"good","score":90,"title":"Группа крови","artist-credit":[{"name":"Кино","artist":{"name":"Кино"}}]}]}`))
		case r.URL.Path == "/release-group/good/front-500":
			w.Write(img)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()
	oldMB, oldCAA, oldPause := mbBase, caaBase, mbPause
	mbBase, caaBase, mbPause = srv.URL+"/ws/2", srv.URL, 0
	defer func() { mbBase, caaBase, mbPause = oldMB, oldCAA, oldPause }()

	data, err := findOnlineCover("Кино", "Группа крови (Remastered)")
	if err != nil || string(data) != string(img) {
		t.Fatalf("ожидали картинку, получили %d байт, ошибка %v", len(data), err)
	}
	if len(queries) != 1 || !strings.Contains(queries[0], `"Группа крови"`) || !strings.Contains(queries[0], `artist:"Кино"`) {
		t.Fatalf("запрос: %v", queries)
	}
	data, err = findOnlineCover("Кино", "Нет такого")
	if err != nil || data != nil {
		t.Fatal("для несовпавшего названия обложки быть не должно")
	}
}

func TestFetchMissingAndServe(t *testing.T) {
	img := append([]byte("\x89PNG\r\n\x1a\n"), make([]byte, 300)...)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/ws/2/") {
			w.Write([]byte(`{"release-groups":[{"id":"x","score":100,"title":"Album","artist-credit":[{"name":"Artist"}]}]}`))
			return
		}
		w.Write(img)
	}))
	defer srv.Close()
	oldMB, oldCAA, oldPause, oldData := mbBase, caaBase, mbPause, dataDir
	mbBase, caaBase, mbPause, dataDir = srv.URL+"/ws/2", srv.URL, 0, t.TempDir()
	defer func() { mbBase, caaBase, mbPause, dataDir = oldMB, oldCAA, oldPause, oldData }()

	music := t.TempDir()
	mu.Lock()
	oldTracks := tracks
	tracks = map[string]*Track{
		"a": {ID: "a", Artist: "Artist", Album: "Album", path: filepath.Join(music, "1.mp3")},
		"b": {ID: "b", Artist: "Artist", Album: "", path: filepath.Join(music, "2.mp3")},
		"c": {ID: "c", Artist: "Other", Album: "Has", Cover: true, path: filepath.Join(music, "3.mp3")},
	}
	mu.Unlock()
	defer func() { mu.Lock(); tracks = oldTracks; mu.Unlock() }()
	coverMu.Lock()
	oldIdx := onlineIdx
	onlineIdx = map[string]onlineEntry{}
	coverMu.Unlock()
	defer func() { coverMu.Lock(); onlineIdx = oldIdx; coverMu.Unlock() }()

	if w := albumsWithoutCover(); len(w) != 1 || w[0].album != "Album" {
		t.Fatalf("ждём один альбом без обложки, получили %v", w)
	}
	fetchMissingCovers()
	if !hasOnlineCover("Artist", "Album") {
		t.Fatal("обложка не сохранилась")
	}
	if len(albumsWithoutCover()) != 0 {
		t.Fatal("повторно искать не нужно")
	}
	for _, tr := range trackList() {
		if tr.ID == "a" && !tr.Cover {
			t.Fatal("trackList должен отмечать трек с найденной обложкой")
		}
	}
	rec := httptest.NewRecorder()
	serveCover(rec, httptest.NewRequest("GET", "/cover/a", nil), tracks["a"])
	if rec.Code != 200 || rec.Body.Len() != len(img) || rec.Header().Get("Content-Type") != "image/jpeg" && !strings.HasPrefix(rec.Header().Get("Content-Type"), "image/") {
		t.Fatalf("отдача обложки: %d %q", rec.Code, rec.Header().Get("Content-Type"))
	}
	rec = httptest.NewRecorder()
	serveCover(rec, httptest.NewRequest("GET", "/cover/b", nil), tracks["b"])
	if rec.Code != 404 {
		t.Fatalf("без обложки ждём 404, получили %d", rec.Code)
	}
}
