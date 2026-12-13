package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Реальные случаи из библиотеки (YouTube: тег «исполнитель» = канал).
func TestFixArtistTitleYouTube(t *testing.T) {
	cases := []struct{ art, title, wantA, wantT string }{
		{"dragão ", "KNISTERT - FABITEKK (SLOWED REVERB BEST PART)", "KNISTERT", "FABITEKK (SLOWED REVERB BEST PART)"},
		{"ＴＲＡＳＨ 新 ドラゴン", "GHOSTEMANE - Mercury", "GHOSTEMANE", "Mercury"},
		{"ＴＲＡＳＨ 新 ドラゴン", "Y$57, Towa, Atash - PULP", "Y$57, Towa, Atash", "PULP"},
		{"Labrinth", "Labrinth - Mount Everest (Official Video)", "Labrinth", "Mount Everest"},
		{"Sabaton", "SABATON - The Unkillable Soldier (Official Lyric Video)", "Sabaton", "The Unkillable Soldier"},
		{"Rammstein Official", "Rammstein - Spiel Mit Mir (Philipshalle Düsseldorf 1997)", "Rammstein", "Spiel Mit Mir (Philipshalle Düsseldorf 1997)"},
		{"maestroguille", "Me He Caído Por Las Escaleras - maestroguille", "maestroguille", "Me He Caído Por Las Escaleras"},
		{"Risenz", "Godspeed You! Black Emperor - F# A# ∞ (Full Album) [1080p]", "Godspeed You! Black Emperor", "F# A# ∞ (Full Album)"},
		{"ZYMOTIC PRODUCTIONS", "ЛЕША ЗАКОН - Чё ты?! (official video) HQ", "ЛЕША ЗАКОН", "Чё ты?!"},
		{"stamina", `dvrst - Close eyes (amogus cover) (sped up) | original TikTok version | "I found amongus"`, "dvrst", "Close eyes (amogus cover) (sped up)"},
		{"SEMATARY", "SEMATARY -  SLAUGHTER HOUSE **OFFICIAL VIDEO**", "SEMATARY", "SLAUGHTER HOUSE"},
		{"Sunboy Live", "Пророк Санбой - Decadence (Disturbed cover | Need For Speed Most Wanted) #санбой #пророксанбой", "Пророк Санбой", "Decadence (Disturbed cover | Need For Speed Most Wanted)"},
		{"ProjectMoon Official", "[ LobotomyCorporation OST ] - Second Warning", "ProjectMoon", "[ LobotomyCorporation OST ] - Second Warning"},
		{"Korn - Topic", "Blind", "Korn", "Blind"},
		{"RammsteinVEVO", "Rammstein - Sonne (Official Video)", "Rammstein", "Sonne"},
		{"DRAGONMANE", "COWBELL GOTH", "DRAGONMANE", "COWBELL GOTH"},
		// версия справа от тире — не исполнитель
		{"Black Sabbath", "War Pigs - 2012 Remaster", "Black Sabbath", "War Pigs - 2012 Remaster"},
	}
	for _, c := range cases {
		a, ti := fixArtistTitle(c.art, c.title, true, "")
		if a != c.wantA || ti != c.wantT {
			t.Errorf("%q / %q → %q / %q, ждали %q / %q", c.art, c.title, a, ti, c.wantA, c.wantT)
		}
	}
}

func TestFixArtistTitleYouTubeMusicAuto(t *testing.T) {
	// автотрек YouTube Music: «Solitude - 2009 Remaster» не делим, исполнитель из тегов
	if a, ti := fixArtistTitle("Black Sabbath", "Solitude - 2009 Remaster", true, "Black Sabbath"); a != "Black Sabbath" || ti != "Solitude - 2009 Remaster" {
		t.Fatalf("%q %q", a, ti)
	}
	// нет исполнителя в тегах — берём из описания
	if a, _ := fixArtistTitle("", "Dalai Lama", true, "Rammstein"); a != "Rammstein" {
		t.Fatalf("auto: %q", a)
	}
}

func TestFixArtistTitleNotYouTube(t *testing.T) {
	// обычные файлы с тегами не трогаем
	if a, ti := fixArtistTitle("Slayer", "Raining Blood - Live", false, ""); a != "Slayer" || ti != "Raining Blood - Live" {
		t.Fatalf("%q %q", a, ti)
	}
	// номер вместо исполнителя
	if a, _ := fixArtistTitle("0055", "Solitude (2009 Remaster)", false, ""); a != "" {
		t.Fatalf("0055 остался: %q", a)
	}
	// без исполнителя, но с тире в названии
	if a, ti := fixArtistTitle("", "GHOSTEMANE - Mercury", false, ""); a != "GHOSTEMANE" || ti != "Mercury" {
		t.Fatalf("%q %q", a, ti)
	}
}

func TestFileArtistTitle(t *testing.T) {
	cases := []struct{ stem, a, ti string }{
		{"0055 - Solitude (2009 Remaster)", "", "Solitude (2009 Remaster)"},
		{"0071 - GHOSTEMANE - Mercury", "GHOSTEMANE", "Mercury"},
		{"1996 - Death Grips - I Break Mirrors With My Face in The United States", "Death Grips", "I Break Mirrors With My Face in The United States"},
		{"Death Grips - Guillotine", "Death Grips", "Guillotine"},
		{"12. Song", "", "Song"},
		{"1-01 Fake Plastic Trees", "", "1-01 Fake Plastic Trees"},
		{"1917", "", "1917"},
		{"99 Luftballons", "", "99 Luftballons"},
	}
	for _, c := range cases {
		if a, ti := fileArtistTitle(c.stem); a != c.a || ti != c.ti {
			t.Errorf("%q → %q / %q, ждали %q / %q", c.stem, a, ti, c.a, c.ti)
		}
	}
	for _, j := range []string{"0055", "0071", "12", " ", "-", "01.02"} {
		if !junkArtist(j) {
			t.Errorf("%q не считается номером", j)
		}
	}
	for _, ok := range []string{"2Pac", "50 Cent", "Blink-182", "1917"} {
		if ok != "1917" && junkArtist(ok) {
			t.Errorf("%q ошибочно считается номером", ok)
		}
	}
}

func TestYTDescArtist(t *testing.T) {
	d := "Provided to YouTube by Universal Music Group\n\nDalai Lama · Rammstein\n\nReise, Reise\n\n℗ 2004"
	if a := ytDescArtist(d); a != "Rammstein" {
		t.Fatalf("%q", a)
	}
	d = "Provided to YouTube by X\r\n\r\nSong · A · B\r\n"
	if a := ytDescArtist(d); a != "A, B" {
		t.Fatalf("%q", a)
	}
	if ytDescArtist("Music video by Rob Zombie") != "" {
		t.Fatal("лишний исполнитель")
	}
}

// Полный обход: файлы без тегов с номером в имени и ручная правка.
func TestScanWithFixes(t *testing.T) {
	dataDir = t.TempDir()
	dir := t.TempDir()
	pl := filepath.Join(dir, "Liked Music")
	_ = os.MkdirAll(pl, 0o755)
	for _, n := range []string{"0055 - Solitude (2009 Remaster).mp3", "0071 - GHOSTEMANE - Mercury.mp3"} {
		if err := os.WriteFile(filepath.Join(pl, n), []byte("not really mp3"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	mu.Lock()
	trackFixes = map[string]trackFix{}
	mu.Unlock()
	found := scanDirs([]string{dir})
	byTitle := map[string]*Track{}
	for _, tr := range found {
		byTitle[tr.Title] = tr
		if junkArtist(tr.Artist) {
			t.Errorf("исполнитель-номер: %q", tr.Artist)
		}
	}
	if tr := byTitle["Mercury"]; tr == nil || tr.Artist != "GHOSTEMANE" {
		t.Fatalf("Mercury: %+v", tr)
	}
	sol := byTitle["Solitude (2009 Remaster)"]
	if sol == nil || sol.Artist != "Неизвестный исполнитель" {
		t.Fatalf("Solitude: %+v", sol)
	}

	// ручная правка через API
	mu.Lock()
	tracks = found
	hiddenTr = map[string]*Track{}
	mu.Unlock()
	rescans := 0
	old := rescanFix
	rescanFix = func() { rescans++ }
	defer func() { rescanFix = old }()
	post := func(body string) int {
		w := httptest.NewRecorder()
		if !trackFixHandler(w, httptest.NewRequest(http.MethodPost, "/api/trackfix", strings.NewReader(body))) {
			t.Fatal("handler не взял запрос")
		}
		return w.Code
	}
	if c := post(`{"id":"` + sol.ID + `","artist":" Black Sabbath ","title":"Solitude"}`); c != 200 || rescans != 1 {
		t.Fatalf("post: %d %d", c, rescans)
	}
	if c := post(`{"id":"nope","artist":"X"}`); c != 404 {
		t.Fatalf("неизвестный id: %d", c)
	}
	b, err := os.ReadFile(filepath.Join(dataDir, "trackfix.json"))
	if err != nil || !strings.Contains(string(b), "Black Sabbath") {
		t.Fatalf("trackfix.json: %v %s", err, b)
	}
	found = scanDirs([]string{dir})
	if tr := found[sol.ID]; tr == nil || tr.Artist != "Black Sabbath" || tr.Title != "Solitude" {
		t.Fatalf("после правки: %+v", tr)
	}
	// загрузка с диска
	mu.Lock()
	trackFixes = nil
	mu.Unlock()
	loadTrackFixes()
	if trackFixes[sol.ID].Artist != "Black Sabbath" {
		t.Fatal("не загрузилось")
	}
	// сброс
	if c := post(`{"id":"` + sol.ID + `"}`); c != 200 {
		t.Fatalf("сброс: %d", c)
	}
	found = scanDirs([]string{dir})
	if tr := found[sol.ID]; tr.Artist != "Неизвестный исполнитель" {
		t.Fatalf("после сброса: %+v", tr)
	}
	// GET
	w := httptest.NewRecorder()
	trackFixHandler(w, httptest.NewRequest(http.MethodGet, "/api/trackfix", nil))
	if w.Code != 200 || !strings.Contains(w.Body.String(), "fixes") {
		t.Fatalf("GET: %d %s", w.Code, w.Body)
	}
}

func TestSuggest(t *testing.T) {
	old := mbSearch
	defer func() { mbSearch = old }()
	var queries []string
	mbSearch = func(q string) ([]byte, error) {
		queries = append(queries, q)
		if strings.Contains(q, "artist:") {
			return []byte(`{"recordings":[]}`), nil
		}
		return json.Marshal(map[string]any{"recordings": []any{
			map[string]any{"title": "Solitude", "score": 100, "artist-credit": []any{map[string]any{"name": "Black Sabbath"}},
				"releases": []any{map[string]any{"title": "Master of Reality", "date": "1971-07-21", "release-group": map[string]any{"primary-type": "Album"}}}},
			map[string]any{"title": "Solitude", "score": "95", "artist-credit": []any{map[string]any{"name": "Candlemass"}}},
			map[string]any{"title": "Solitude", "score": 90, "artist-credit": []any{map[string]any{"name": "Black Sabbath"}}}, // повтор
		}})
	}
	mu.Lock()
	tracks = map[string]*Track{"s": {ID: "s", Artist: "Неизвестный исполнитель", Title: "Solitude (2009 Remaster)"}}
	hiddenTr = map[string]*Track{}
	mu.Unlock()
	w := httptest.NewRecorder()
	trackFixHandler(w, httptest.NewRequest(http.MethodGet, "/api/trackfix/suggest?id=s", nil))
	var res struct{ List []mbSuggest }
	_ = json.Unmarshal(w.Body.Bytes(), &res)
	if w.Code != 200 || len(res.List) != 2 || res.List[0].Artist != "Black Sabbath" || res.List[0].Album != "Master of Reality" || res.List[0].Year != "1971" {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	if len(queries) != 1 || !strings.Contains(queries[0], `recording:"Solitude"`) {
		t.Fatalf("запросы: %q", queries)
	}
	// с исполнителем: сначала с ним, потом без
	queries = nil
	w = httptest.NewRecorder()
	trackFixHandler(w, httptest.NewRequest(http.MethodGet, "/api/trackfix/suggest?id=s&artist=Sabbath", nil))
	if len(queries) != 2 || !strings.Contains(queries[0], `artist:"Sabbath"`) {
		t.Fatalf("запросы: %q", queries)
	}
}

func TestCleanYTTitle(t *testing.T) {
	for in, want := range map[string]string{
		"Mount Everest (Official Video)":       "Mount Everest",
		"Hellrider (Live) (Audio)":             "Hellrider (Live)",
		"Weapon Of Choice [Official 4k Video]": "Weapon Of Choice",
		"Self Control (Official Music Video)":  "Self Control",
		"Inmate 4859 (Official Lyric Video)":   "Inmate 4859",
		"Мама говорила (Официальный клип)":     "Мама говорила",
		"(Official Video)":                     "(Official Video)",
		"Forward! (OFFICIAL)":                  "Forward!",
		"Solitude (2009 Remaster)":             "Solitude (2009 Remaster)",
		"The Love I Lost (Lyrics) \"i miss\"":  "The Love I Lost \"i miss\"",
	} {
		if got := cleanYTTitle(in); got != want {
			t.Errorf("%q → %q, ждали %q", in, got, want)
		}
	}
}

func TestFixArtistTitleMore(t *testing.T) {
	cases := []struct{ art, title, wantA, wantT string }{
		{"EminemMusic", "Eminem - Without Me (Official Music Video)", "Eminem", "Without Me"},
		{"BomfunkMCsVEVO", "Bomfunk MC's - Freestyler (Video Original Version)", "Bomfunk MC's", "Freestyler (Video Original Version)"},
		{"Wisp Music", "Wisp - Your face (Official Music Video)", "Wisp", "Your face"},
		{"LegoGuy Productions", "Macarena (Slowed + Reverb) | Gulf War ‘90 - ‘91", "LegoGuy Productions", "Macarena (Slowed + Reverb)"},
		{"GROOVE DEALERS", "Stick Em Up — Groove Dealers, Tom Skeemask, Memphis Cult", "Groove Dealers, Tom Skeemask, Memphis Cult", "Stick Em Up"},
		{"SAKHARXK", "Sweet phonk / / / NORTMIRAGE - DEATH EFFECT", "SAKHARXK", "Sweet phonk / / / NORTMIRAGE - DEATH EFFECT"},
		{"Tyler, The Creator", "Tyler, The Creator - Who Dat Boy", "Tyler, The Creator", "Who Dat Boy"},
		{"$uicideboy$", "$uicideBoy$ – ...And To Those I Love, Thanks For Sticking Around", "$uicideboy$", "...And To Those I Love, Thanks For Sticking Around"},
	}
	for _, c := range cases {
		a, ti := fixArtistTitle(c.art, c.title, true, "")
		if a != c.wantA || ti != c.wantT {
			t.Errorf("%q / %q → %q / %q, ждали %q / %q", c.art, c.title, a, ti, c.wantA, c.wantT)
		}
	}
}
