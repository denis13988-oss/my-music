package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// Структуры страниц повторяют живой Bandcamp (снято 12.12.2026 во встроенном браузере):
// autocomplete_elastic, li.searchresult, script[data-tralbum], #pagedata data-blob, statdownload.

const bcSearchJSON = `{"auto":{"results":[
{"type":"a","id":2102916935,"art_id":3902733909,"img_id":null,"name":"Мозги Не На Месте","band_id":3526244796,"band_name":"The Биты / The Baseball Bats","item_url_root":"https://bitytheband.bandcamp.com","item_url_path":"https://bitytheband.bandcamp.com/album/--18","img":"https://f4.bcbits.com/img/3902733909_3.jpg","tag_names":["Punk","pop punk"],"stat_params":"search_item_id=2102916935"},
{"type":"t","id":409816317,"art_id":3311743189,"img_id":null,"name":"Мозги","band_id":1033812242,"band_name":"Кассиопея","album_name":"Сердце отдаю детям","item_url_root":"https://kacciopeja.bandcamp.com","item_url_path":"https://kacciopeja.bandcamp.com/track/--41","img":"https://f4.bcbits.com/img/3311743189_3.jpg","album_id":3375251746},
{"type":"b","id":5,"art_id":null,"img_id":39858904,"name":"Кассиопея","item_url_root":"https://kacciopeja.bandcamp.com","item_url_path":"https://kacciopeja.bandcamp.com","img":"https://f4.bcbits.com/img/0039858904_3.jpg"},
{"type":"f","id":7,"name":"fan","item_url_path":"https://bandcamp.com/fan"}
]}}`

const bcSearchPageHTML = `<html><body><ul class="result-items">
<li class="searchresult data-search" data-search="{&quot;type&quot;:&quot;a&quot;,&quot;id&quot;:2102916935}">
    <a class="artcont" href="https://bitytheband.bandcamp.com/album/--18?from=search&amp;search_item_id=2102916935&amp;search_rank=1">
        <div class="art">
            <img src="https://f4.bcbits.com/img/a3902733909_7.jpg">
        </div>
    </a><div class="result-info">
        <div class="itemtype">
            ALBUM
        </div>
        <div class="heading">
            <a href="https://bitytheband.bandcamp.com/album/--18?from=search&amp;search_item_id=2102916935&amp;search_rank=1">
            Мозги Не На Месте
            </a>
        </div>
                <div class="subhead">
                    by The Биты / The Baseball Bats
                </div>
                <div class="length">
                    7 tracks,
                    20 minutes
                </div>
        <div class="tags data-search">
            tags:
            punk, pop punk
        </div>
    </div>
</li>
<li class="searchresult data-search" data-search="{}">
    <div class="result-info"><div class="itemtype">TRACK</div>
        <div class="heading"><a href="https://kacciopeja.bandcamp.com/track/--41?from=search">Мозги</a></div>
        <div class="subhead">from Сердце отдаю детям by Кассиопея</div>
    </div>
</li>
</ul></body></html>`

func tralbumPage(t map[string]any, extra string) string {
	b, _ := json.Marshal(t)
	return `<!DOCTYPE html><html><head><meta property="og:image" content="x"></head><body>
<script type="text/javascript" src="https://s4.bcbits.com/bundle.js" data-band-currency="EUR" data-embed="` +
		html.EscapeString(extra) + `" data-tralbum="` + html.EscapeString(string(b)) + `"></script></body></html>`
}

func albumNYP(free string) map[string]any {
	return map[string]any{
		"for the curious": "https://bandcamp.com/help/audio_basics#steal",
		"current": map[string]any{"title": "Мозги Не На Месте", "minimum_price": 0, "set_price": 9, "require_email": nil,
			"download_pref": 2, "release_date": "26 Jul 2013 00:00:00 GMT"},
		"art_id": 3902733909, "artist": "The Биты / The Baseball Bats", "item_type": "album", "id": 2102916935,
		"freeDownloadPage": free, "is_preorder": false,
		"trackinfo": []any{map[string]any{"title": "Гудбай", "track_num": 1, "is_downloadable": true}, map[string]any{"title": "Мозги не на месте", "track_num": 2}},
	}
}

func trackPaid() map[string]any {
	return map[string]any{
		"current": map[string]any{"title": "Мозги", "minimum_price": 1, "set_price": 1.5, "require_email": nil, "download_pref": 2, "release_date": "21 Dec 2012 00:00:00 GMT"},
		"art_id":  3311743189, "artist": "Кассиопея", "item_type": "track", "id": 409816317, "freeDownloadPage": nil,
		"trackinfo": []any{map[string]any{"title": "Мозги"}},
	}
}

func downloadPage(id int64, typ string, urls map[string]string) string {
	dl := map[string]any{}
	for k, u := range urls {
		dl[k] = map[string]any{"size_mb": "1.2MB", "description": k, "encoding_name": k, "url": u}
	}
	blob, _ := json.Marshal(map[string]any{"recaptcha_public_key": "x", "download_difficulty": "easy",
		"digital_items": []any{map[string]any{"title": "Мозги Не На Месте", "artist": "The Биты / The Baseball Bats", "type": typ,
			"art_id": 3902733909, "item_id": id, "downloads": dl}}})
	return `<html><body><div id="pagedata" data-blob="` + html.EscapeString(string(blob)) + `"></div></body></html>`
}

func zipBytes(t *testing.T, files map[string]string) []byte {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for n, c := range files {
		w, err := zw.Create(n)
		if err != nil {
			t.Fatal(err)
		}
		io.WriteString(w, c)
	}
	zw.Close()
	return buf.Bytes()
}

type bcFake struct {
	mu       sync.Mutex
	routes   map[string]func(w http.ResponseWriter, r *http.Request)
	hits     []string
	scanned  []string
	emailReq url.Values
}

func setupBc(t *testing.T) (*bcFake, string) {
	t.Helper()
	f := &bcFake{routes: map[string]func(http.ResponseWriter, *http.Request){}}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key := r.Header.Get("X-Host") + r.URL.Path
		f.mu.Lock()
		f.hits = append(f.hits, key)
		h := f.routes[key]
		f.mu.Unlock()
		if h == nil {
			http.NotFound(w, r)
			return
		}
		h(w, r)
	}))
	t.Cleanup(srv.Close)
	u, _ := url.Parse(srv.URL)
	oldBase, oldC, oldD, oldScan, oldData := bcBase, bcClient, bcDLClient, bcScanLib, dataDir
	bcBase = "https://bandcamp.com"
	bcClient = &http.Client{Timeout: 5 * time.Second, Transport: bcRewriteRT{u}}
	bcDLClient = &http.Client{Timeout: 5 * time.Second, Transport: bcRewriteRT{u}}
	bcScanLib = func(dir string) { f.mu.Lock(); f.scanned = append(f.scanned, dir); f.mu.Unlock() }
	dataDir = t.TempDir()
	dir := t.TempDir()
	slsk.mu.Lock()
	oldDir := slsk.cfg.Dir
	slsk.cfg.Dir = dir
	slsk.mu.Unlock()
	bc.mu.Lock()
	bc.pages, bc.hosts, bc.jobs, bc.cfg = map[string]*bcPage{}, map[string]bool{}, nil, bcConfig{}
	bc.mu.Unlock()
	t.Cleanup(func() {
		bcBase, bcClient, bcDLClient, bcScanLib, dataDir = oldBase, oldC, oldD, oldScan, oldData
		slsk.mu.Lock()
		slsk.cfg.Dir = oldDir
		slsk.mu.Unlock()
	})
	return f, dir
}

func (f *bcFake) on(hostPath string, h func(w http.ResponseWriter, r *http.Request)) {
	f.mu.Lock()
	f.routes[hostPath] = h
	f.mu.Unlock()
}

func text(s string) func(http.ResponseWriter, *http.Request) {
	return func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, s) }
}

func waitJob(t *testing.T, id string, states ...string) bcJob {
	t.Helper()
	for i := 0; i < 200; i++ {
		for _, j := range bc.list() {
			if j.ID == id {
				for _, s := range states {
					if j.State == s {
						return j
					}
				}
			}
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("job %s never reached %v: %+v", id, states, bc.list())
	return bcJob{}
}

func TestBcSearchAPI(t *testing.T) {
	f, _ := setupBc(t)
	var got map[string]any
	f.on("bandcamp.com/api/bcsearch_public_api/1/autocomplete_elastic", func(w http.ResponseWriter, r *http.Request) {
		json.NewDecoder(r.Body).Decode(&got)
		io.WriteString(w, bcSearchJSON)
	})
	items, err := bcSearch("мозги", "auto")
	if err != nil {
		t.Fatal(err)
	}
	if got["search_text"] != "мозги" || got["search_filter"] != "" {
		t.Fatalf("bad request %v", got)
	}
	if len(items) != 3 {
		t.Fatalf("want 3 items (fan dropped), got %+v", items)
	}
	if items[0].Kind != "a" || items[0].Artist != "The Биты / The Baseball Bats" || items[0].Img != "https://f4.bcbits.com/img/a3902733909_7.jpg" {
		t.Fatalf("album: %+v", items[0])
	}
	if items[1].Album != "Сердце отдаю детям" || items[2].Kind != "b" || items[2].Artist != "Кассиопея" {
		t.Fatalf("track/band: %+v %+v", items[1], items[2])
	}
	if !bc.allowed("https://kacciopeja.bandcamp.com/x") {
		t.Fatal("artist host must be allowed")
	}
	tr, err := bcSearch("мозги", "track")
	if err != nil || len(tr) != 1 || tr[0].Kind != "t" || got["search_filter"] != "t" {
		t.Fatalf("track filter: %v %+v %v", err, tr, got)
	}
}

func TestBcSearchHTMLFallback(t *testing.T) {
	f, _ := setupBc(t)
	f.on("bandcamp.com/api/bcsearch_public_api/1/autocomplete_elastic", func(w http.ResponseWriter, r *http.Request) { http.Error(w, "x", 500) })
	f.on("bandcamp.com/search", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("q") != "мозги" {
			t.Errorf("q=%q", r.URL.Query().Get("q"))
		}
		io.WriteString(w, bcSearchPageHTML)
	})
	items, err := bcSearch("мозги", "auto")
	if err != nil || len(items) != 2 {
		t.Fatalf("%v %+v", err, items)
	}
	a := items[0]
	if a.Kind != "a" || a.Title != "Мозги Не На Месте" || a.Artist != "The Биты / The Baseball Bats" || a.URL != "https://bitytheband.bandcamp.com/album/--18" || a.Img == "" || len(a.Tags) != 2 {
		t.Fatalf("album %+v", a)
	}
	if items[1].Kind != "t" || items[1].Album != "Сердце отдаю детям" || items[1].Artist != "Кассиопея" {
		t.Fatalf("track %+v", items[1])
	}
}

func TestBcSearchChangedSite(t *testing.T) {
	f, _ := setupBc(t)
	f.on("bandcamp.com/api/bcsearch_public_api/1/autocomplete_elastic", text(`{"something":"else"}`))
	f.on("bandcamp.com/search", text(`<html>new design</html>`))
	_, err := bcSearch("x", "auto")
	if err == nil || !strings.Contains(err.Error(), "сайт изменился") {
		t.Fatalf("want understandable error, got %v", err)
	}
}

func TestBcParsePagePrices(t *testing.T) {
	p, err := parseBcPage([]byte(tralbumPage(albumNYP("https://bandcamp.com/download?id=1&type=album"), "{}")), "https://bitytheband.bandcamp.com/album/--18")
	if err != nil || p.Price.State != "nyp" || p.Tracks != 2 || p.Year != "2013" || p.Root != "https://bitytheband.bandcamp.com" {
		t.Fatalf("nyp: %v %+v", err, p)
	}
	free := albumNYP("https://bandcamp.com/download?id=1")
	free["current"].(map[string]any)["download_pref"] = 1
	if p, _ := parseBcPage([]byte(tralbumPage(free, "{}")), "https://a.bandcamp.com/album/x"); p.Price.State != "free" {
		t.Fatalf("free: %+v", p.Price)
	}
	em := albumNYP("")
	em["freeDownloadPage"] = nil
	em["current"].(map[string]any)["require_email"] = 1
	if p, _ := parseBcPage([]byte(tralbumPage(em, "{}")), "https://a.bandcamp.com/album/x"); p.Price.State != "email" || !p.NeedEmail {
		t.Fatalf("email: %+v", p)
	}
	tp, err := parseBcPage([]byte(tralbumPage(trackPaid(), `{"album_title":"Сердце отдаю детям","artist":"Кассиопея"}`)), "https://kacciopeja.bandcamp.com/track/--41")
	if err != nil || tp.Price.State != "paid" || tp.Price.Min != 1 || tp.Price.Cur != "EUR" || tp.Album != "Сердце отдаю детям" || tp.Kind != "track" {
		t.Fatalf("paid: %v %+v", err, tp)
	}
	if _, err := parseBcPage([]byte("<html>redesign</html>"), "https://a.bandcamp.com/album/x"); err != errBcChanged {
		t.Fatalf("changed: %v", err)
	}
}

func TestBcStat(t *testing.T) {
	dl, retry, err := parseBcStat([]byte(`if ( window.Downloads ) { Downloads.statResult( {"result":"err","retry_url":"https://popplers5.bandcamp.com/download/album?enc=flac&fsig=a&id=1&ts=2","errortype":"ExpiredFreeDownloadError"} ) };`))
	if err != nil || dl != "" || !strings.Contains(retry, "fsig=a") {
		t.Fatal(dl, retry, err)
	}
	dl, _, err = parseBcStat([]byte(`if ( window.Downloads ) { Downloads.statResult ( {"result":"ok","download_url":"https://p4.bcbits.com/download/album/x/flac/1?fsig=b"} ) };`))
	if err != nil || dl != "https://p4.bcbits.com/download/album/x/flac/1?fsig=b" {
		t.Fatal(dl, err)
	}
	if !strings.Contains(bcStatURL("https://popplers5.bandcamp.com/download/album?enc=flac&id=1"), "/statdownload/album?enc=flac&id=1&.vrs=1&.rand=") {
		t.Fatal(bcStatURL("https://popplers5.bandcamp.com/download/album?enc=flac&id=1"))
	}
}

func TestBcAllowed(t *testing.T) {
	setupBc(t)
	for _, u := range []string{"http://127.0.0.1:8090/api/x", "https://evil.com/download", "http://x.bandcamp.com/a", "file:///c:/x"} {
		if bc.allowed(u) {
			t.Errorf("%s must be refused", u)
		}
	}
	for _, u := range []string{"https://bandcamp.com/download?x", "https://a.bandcamp.com/album/b", "https://p4.bcbits.com/download/x"} {
		if !bc.allowed(u) {
			t.Errorf("%s must be allowed", u)
		}
	}
}

// Бесплатный альбом: страница → страница загрузки → statdownload (устарело, повтор) → zip → папка альбома.
func TestBcDownloadAlbumZip(t *testing.T) {
	f, dir := setupBc(t)
	const page = "https://bitytheband.bandcamp.com/album/--18"
	f.on("bitytheband.bandcamp.com/album/--18", text(tralbumPage(albumNYP("https://bandcamp.com/download?fsig=1&id=2102916935&type=album"), "{}")))
	f.on("bandcamp.com/download", text(downloadPage(2102916935, "album", map[string]string{
		"flac":    "https://popplers5.bandcamp.com/download/album?enc=flac&fsig=1&id=2102916935&ts=1",
		"mp3-320": "https://popplers5.bandcamp.com/download/album?enc=mp3-320&fsig=1&id=2102916935&ts=1"})))
	stats := 0
	f.on("popplers5.bandcamp.com/statdownload/album", func(w http.ResponseWriter, r *http.Request) {
		stats++
		if r.URL.Query().Get("enc") != "flac" {
			t.Errorf("format %q", r.URL.Query().Get("enc"))
		}
		if stats == 1 {
			io.WriteString(w, `if ( window.Downloads ) { Downloads.statResult( {"result":"err","retry_url":"https://popplers5.bandcamp.com/download/album?enc=flac&fsig=2&id=2102916935&ts=2","errortype":"ExpiredFreeDownloadError"} ) };`)
			return
		}
		io.WriteString(w, `if ( window.Downloads ) { Downloads.statResult ( {"result":"ok","download_url":"https://p4.bcbits.com/download/album/abc/flac/2102916935?fsig=3"} ) };`)
	})
	zb := zipBytes(t, map[string]string{
		"The Биты - Мозги Не На Месте - 01 Гудбай.flac":            "fLaC1",
		"The Биты - Мозги Не На Месте - 02 Мозги не на месте.flac": "fLaC2",
		"cover.jpg":       "\xff\xd8jpeg",
		"../../evil.flac": "zip-slip",
		"run.exe":         "MZ",
	})
	f.on("p4.bcbits.com/download/album/abc/flac/2102916935", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/zip")
		w.Header().Set("Content-Length", fmt.Sprint(len(zb)))
		w.Write(zb)
	})
	j, err := bc.start(page, "", "", "")
	if err != nil {
		t.Fatal(err)
	}
	if j.Fmt != "flac" {
		t.Fatalf("default fmt %q", j.Fmt)
	}
	done := waitJob(t, j.ID, "done", "failed")
	if done.State != "done" {
		t.Fatalf("failed: %+v hits=%v", done, f.hits)
	}
	album := filepath.Join(dir, "The Биты _ The Baseball Bats - Мозги Не На Месте")
	if done.Dir != album || done.Files != 3 || done.Track == "" {
		t.Fatalf("job %+v", done)
	}
	for _, n := range []string{"The Биты - Мозги Не На Месте - 01 Гудбай.flac", "The Биты - Мозги Не На Месте - 02 Мозги не на месте.flac", "cover.jpg", "evil.flac"} {
		if _, err := os.Stat(filepath.Join(album, n)); err != nil {
			t.Errorf("missing %s", n)
		}
	}
	if _, err := os.Stat(filepath.Join(album, "run.exe")); err == nil {
		t.Error("exe must be skipped")
	}
	if _, err := os.Stat(filepath.Join(dir, "..", "evil.flac")); err == nil {
		t.Error("zip-slip")
	}
	left, _ := filepath.Glob(filepath.Join(dir, "*.part"))
	if len(left) > 0 {
		t.Errorf("temp left: %v", left)
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.scanned) != 1 || f.scanned[0] != dir {
		t.Errorf("library not refreshed: %v", f.scanned)
	}
}

// Отдельный трек: не zip, имя из Content-Disposition, обложка докачивается.
func TestBcDownloadTrack(t *testing.T) {
	f, dir := setupBc(t)
	tr := trackPaid()
	tr["current"].(map[string]any)["minimum_price"] = 0
	tr["current"].(map[string]any)["download_pref"] = 1
	tr["freeDownloadPage"] = "https://bandcamp.com/download?id=409816317&type=track"
	f.on("kacciopeja.bandcamp.com/track/--41", text(tralbumPage(tr, "{}")))
	f.on("bandcamp.com/download", text(downloadPage(409816317, "track", map[string]string{"mp3-320": "https://popplers5.bandcamp.com/download/track?enc=mp3-320&id=409816317"})))
	f.on("popplers5.bandcamp.com/statdownload/track", text(`Downloads.statResult({"result":"ok","download_url":"https://t4.bcbits.com/download/track/x"})`))
	f.on("t4.bcbits.com/download/track/x", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "audio/mpeg")
		w.Header().Set("Content-Disposition", `attachment; filename="track.mp3"; filename*=UTF-8''%D0%9A%D0%B0%D1%81%D1%81%D0%B8%D0%BE%D0%BF%D0%B5%D1%8F%20-%20%D0%9C%D0%BE%D0%B7%D0%B3%D0%B8.mp3`)
		io.WriteString(w, "ID3data")
	})
	f.on("f4.bcbits.com/img/a3902733909_10.jpg", text("\xff\xd8"+strings.Repeat("j", 600)))
	j, err := bc.start("https://kacciopeja.bandcamp.com/track/--41", "", "", "flac")
	if err != nil {
		t.Fatal(err)
	}
	done := waitJob(t, j.ID, "done", "failed")
	if done.State != "done" || done.Fmt != "mp3-320" {
		t.Fatalf("%+v", done)
	}
	folder := filepath.Join(dir, "Кассиопея - Мозги")
	if b, err := os.ReadFile(filepath.Join(folder, "Кассиопея - Мозги.mp3")); err != nil || string(b) != "ID3data" {
		t.Fatalf("track file: %v", err)
	}
	if _, err := os.Stat(filepath.Join(folder, "cover.jpg")); err != nil {
		t.Fatal("cover not saved")
	}
}

func TestBcPaidRefused(t *testing.T) {
	f, _ := setupBc(t)
	f.on("kacciopeja.bandcamp.com/track/--41", text(tralbumPage(trackPaid(), "{}")))
	_, err := bc.start("https://kacciopeja.bandcamp.com/track/--41", "", "", "")
	if err == nil || !strings.Contains(err.Error(), "платный") {
		t.Fatalf("paid must be refused: %v", err)
	}
	for _, h := range f.hits {
		if strings.Contains(h, "download") {
			t.Fatalf("no download requests for paid items: %v", f.hits)
		}
	}
}

// Артист просит почту: без почты — need_email; с почтой — письмо; ссылка из письма — загрузка.
func TestBcEmailFlow(t *testing.T) {
	f, dir := setupBc(t)
	em := albumNYP("")
	em["freeDownloadPage"] = nil
	em["current"].(map[string]any)["require_email"] = 1
	f.on("bitytheband.bandcamp.com/album/--18", text(tralbumPage(em, "{}")))
	f.on("bitytheband.bandcamp.com/email_download", func(w http.ResponseWriter, r *http.Request) {
		r.ParseForm()
		f.mu.Lock()
		f.emailReq = r.PostForm
		f.mu.Unlock()
		io.WriteString(w, `{"ok":true}`)
	})
	if _, err := bc.start("https://bitytheband.bandcamp.com/album/--18", "", "", ""); err != errBcNeedEmail {
		t.Fatalf("want need_email, got %v", err)
	}
	if _, err := bc.start("https://bitytheband.bandcamp.com/album/--18", "", "bad", ""); err == nil || !strings.Contains(err.Error(), "почта") {
		t.Fatalf("bad email accepted: %v", err)
	}
	j, err := bc.start("https://bitytheband.bandcamp.com/album/--18", "", "me@example.com", "")
	if err != nil {
		t.Fatal(err)
	}
	if j.State != "email" || j.Email != "me@example.com" {
		t.Fatalf("%+v", j)
	}
	f.mu.Lock()
	form := f.emailReq
	f.mu.Unlock()
	if form.Get("address") != "me@example.com" || form.Get("item_id") != "2102916935" || form.Get("item_type") != "album" {
		t.Fatalf("form %v", form)
	}
	var saved bcConfig
	loadJSON("bandcamp.json", &saved)
	if saved.Email != "me@example.com" {
		t.Fatalf("email not remembered: %+v", saved)
	}
	// ссылка из письма
	f.on("bandcamp.com/download", text(downloadPage(2102916935, "album", map[string]string{"flac": "https://popplers5.bandcamp.com/download/album?enc=flac&id=2102916935"})))
	f.on("popplers5.bandcamp.com/statdownload/album", text(`Downloads.statResult({"result":"ok","download_url":"https://p4.bcbits.com/download/album/z"})`))
	zb := zipBytes(t, map[string]string{"01 a.flac": "fLaC"})
	f.on("p4.bcbits.com/download/album/z", func(w http.ResponseWriter, r *http.Request) { w.Write(zb) })
	if _, err := bc.start("", "https://evil.com/download?x", "", ""); err == nil {
		t.Fatal("foreign link accepted")
	}
	j2, err := bc.start("", "https://bandcamp.com/download?fsig=9&id=2102916935&type=album", "", "")
	if err != nil {
		t.Fatal(err)
	}
	if d := waitJob(t, j2.ID, "done", "failed"); d.State != "done" || d.Title != "Мозги Не На Месте" {
		t.Fatalf("%+v", d)
	}
	if _, err := os.Stat(filepath.Join(dir, "The Биты _ The Baseball Bats - Мозги Не На Месте", "01 a.flac")); err != nil {
		t.Fatal(err)
	}
}

func TestBcCaptchaPage(t *testing.T) {
	f, _ := setupBc(t)
	f.on("bitytheband.bandcamp.com/album/--18", text(tralbumPage(albumNYP("https://bandcamp.com/download?id=1"), "{}")))
	f.on("bandcamp.com/download", text(downloadPage(1, "album", map[string]string{"flac": "https://popplers5.bandcamp.com/download/album?enc=flac&id=1"})))
	f.on("popplers5.bandcamp.com/statdownload/album", text(`Downloads.statResult({"result":"ok","download_url":"https://p4.bcbits.com/download/album/c"})`))
	f.on("p4.bcbits.com/download/album/c", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		io.WriteString(w, "<html>captcha</html>")
	})
	j, _ := bc.start("https://bitytheband.bandcamp.com/album/--18", "", "", "")
	d := waitJob(t, j.ID, "done", "failed")
	if d.State != "failed" || !strings.Contains(d.Error, "открой страницу") {
		t.Fatalf("%+v", d)
	}
}

func TestBcHandlerSearch(t *testing.T) {
	f, _ := setupBc(t)
	f.on("bandcamp.com/api/bcsearch_public_api/1/autocomplete_elastic", text(bcSearchJSON))
	f.on("bitytheband.bandcamp.com/album/--18", text(tralbumPage(albumNYP("https://bandcamp.com/download?id=1"), "{}")))
	f.on("kacciopeja.bandcamp.com/track/--41", text(tralbumPage(trackPaid(), "{}")))
	rec := httptest.NewRecorder()
	if !bandcampHandler(rec, httptest.NewRequest("GET", "/api/bc/search?q="+url.QueryEscape("мозги")+"&kind=auto", nil)) {
		t.Fatal("not handled")
	}
	var out struct{ Items []bcItem }
	json.Unmarshal(rec.Body.Bytes(), &out)
	if len(out.Items) != 3 || out.Items[0].Price == nil || out.Items[0].Price.State != "nyp" || out.Items[1].Price.State != "paid" || out.Items[2].Price != nil {
		t.Fatalf("%s", rec.Body.String())
	}
	if bandcampHandler(httptest.NewRecorder(), httptest.NewRequest("GET", "/api/slsk/status", nil)) {
		t.Fatal("foreign path handled")
	}
	rec = httptest.NewRecorder()
	bandcampHandler(rec, httptest.NewRequest("POST", "/api/bc/download", strings.NewReader(`{"url":"https://kacciopeja.bandcamp.com/track/--41"}`)))
	if !strings.Contains(rec.Body.String(), "платный") {
		t.Fatal(rec.Body.String())
	}
}

func TestBcOpen(t *testing.T) {
	setupBc(t)
	var opened []string
	old := bcOpen
	bcOpen = func(u string) error { opened = append(opened, u); return nil }
	defer func() { bcOpen = old }()
	for _, c := range []struct {
		body string
		code int
	}{
		{`{"url":"https://kacciopeja.bandcamp.com/track/--41"}`, 200},
		{`{"url":"https://evil.com/x"}`, 400},
		{`{"url":"file:///C:/Windows/system32/calc.exe"}`, 400},
		{`{"url":"http://a.bandcamp.com/x"}`, 400},
	} {
		rec := httptest.NewRecorder()
		bandcampHandler(rec, httptest.NewRequest("POST", "/api/bc/open", strings.NewReader(c.body)))
		if rec.Code != c.code {
			t.Errorf("%s → %d, want %d", c.body, rec.Code, c.code)
		}
	}
	if len(opened) != 1 {
		t.Fatalf("opened %v", opened)
	}
}

// Блок интерфейса Bandcamp не должен пропасть при чужих правках index.html.
func TestBandcampUIPresent(t *testing.T) {
	b, err := os.ReadFile("web/index.html")
	if err != nil {
		t.Skip("нет web/index.html")
	}
	for _, s := range []string{`<style id="bc-css">`, `<script id="bc-js">`, "/api/bc/search", "renderSlsk = function"} {
		if !bytes.Contains(b, []byte(s)) {
			t.Errorf("index.html: нет %q (блок Bandcamp затёрт, запусти _backup/патч-bandcamp/apply_bc.py)", s)
		}
	}
}
