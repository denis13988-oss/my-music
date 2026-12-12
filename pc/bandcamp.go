package main

// Bandcamp: поиск альбомов и треков рядом с Soulseek и скачивание бесплатных
// (и «плати сколько хочешь» за 0) через официальную бесплатную загрузку Bandcamp.
// Открытого API у Bandcamp нет: поиск идёт через тот же JSON, что и у строки поиска
// на сайте (запасной путь — страница результатов), цены и ссылки на загрузку
// берутся со страницы альбома (script[data-tralbum]) и страницы загрузки (#pagedata).
// Платное ничего не обходим: для него только ссылка «Открыть».

import (
	"archive/zip"
	"bytes"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"mime"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const bcUA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

var (
	bcBase   = "https://bandcamp.com" // в тестах подменяется
	bcClient = &http.Client{Timeout: 25 * time.Second}
	// скачивание архива может идти долго: общий тайм-аут не ставим, следим за простоем
	bcDLClient = &http.Client{}
	bcScanLib  = bcAddToLibrary
	bcOpen     = bcOpenURL
)

// Для проверки интерфейса без интернета: MYMUSIC_BC_FAKE=http://127.0.0.1:port — все запросы к Bandcamp идут туда.
type bcRewriteRT struct{ to *url.URL }

func (r bcRewriteRT) RoundTrip(req *http.Request) (*http.Response, error) {
	q := req.Clone(req.Context())
	q.Header.Set("X-Host", req.URL.Host)
	q.URL.Scheme, q.URL.Host, q.Host = r.to.Scheme, r.to.Host, r.to.Host
	return http.DefaultTransport.RoundTrip(q)
}

func init() {
	if v := os.Getenv("MYMUSIC_BC_FAKE"); v != "" {
		if u, err := url.Parse(v); err == nil && u.Host != "" {
			bcClient.Transport, bcDLClient.Transport = bcRewriteRT{u}, bcRewriteRT{u}
		}
	}
}

// Ошибка для пользователя, когда Bandcamp поменял сайт и разобрать его не получается.
var errBcChanged = errors.New("Bandcamp ответил непонятно (возможно, сайт изменился). Открой страницу в браузере")

/* ---------- настройки ---------- */

type bcConfig struct {
	Email string `json:"email,omitempty"` // для альбомов, где артист просит почту
	Fmt   string `json:"fmt,omitempty"`   // flac, mp3-320, mp3-v0, …
}

var bcFormats = []string{"flac", "mp3-320", "mp3-v0", "alac", "aac-hi", "vorbis", "wav", "aiff-lossless"}

/* ---------- результаты поиска ---------- */

type bcPrice struct {
	State string  `json:"state"` // free, nyp, email, paid, none, unknown
	Min   float64 `json:"min,omitempty"`
	Cur   string  `json:"cur,omitempty"`
}

type bcItem struct {
	Kind   string   `json:"kind"` // a (альбом), t (трек), b (исполнитель)
	ID     int64    `json:"id"`
	Title  string   `json:"title"`
	Artist string   `json:"artist"`
	Album  string   `json:"album,omitempty"`
	URL    string   `json:"url"`
	Img    string   `json:"img,omitempty"`
	Tags   []string `json:"tags,omitempty"`
	Price  *bcPrice `json:"price,omitempty"`
	Tracks int      `json:"tracks,omitempty"`
	Year   string   `json:"year,omitempty"`
}

// Страница альбома/трека в разобранном виде.
type bcPage struct {
	Kind      string // album / track
	ID        int64
	Title     string
	Artist    string
	Album     string
	ArtID     int64
	FreePage  string
	NeedEmail bool
	Price     bcPrice
	Tracks    int
	Year      string
	Root      string // https://band.bandcamp.com
	fetchedAt time.Time
}

type bcJob struct {
	ID     string  `json:"id"`
	URL    string  `json:"url"`
	Title  string  `json:"title"`
	Artist string  `json:"artist"`
	Img    string  `json:"img,omitempty"`
	Fmt    string  `json:"fmt,omitempty"`
	State  string  `json:"state"` // prepare, transfer, unpack, email, done, failed
	Got    int64   `json:"got"`
	Size   int64   `json:"size"`
	Speed  float64 `json:"speed,omitempty"`
	Error  string  `json:"error,omitempty"`
	Email  string  `json:"email,omitempty"`
	Dir    string  `json:"dir,omitempty"`
	Files  int     `json:"files,omitempty"`
	Track  string  `json:"track,omitempty"` // id первого трека для «▶»
	link   string
	cancel chan struct{}
}

type bandcamp struct {
	mu    sync.Mutex
	cfg   bcConfig
	pages map[string]*bcPage
	hosts map[string]bool // свои домены артистов, пришедшие из поиска
	jobs  []*bcJob
	seq   int
}

var bc = &bandcamp{pages: map[string]*bcPage{}, hosts: map[string]bool{}}
var bcLoadOnce sync.Once

func (b *bandcamp) load() {
	bcLoadOnce.Do(func() {
		b.mu.Lock()
		loadJSON("bandcamp.json", &b.cfg)
		b.mu.Unlock()
	})
}

/* ---------- сеть ---------- */

// Разрешаем ходить только на Bandcamp (и на домены артистов, что пришли из его же поиска).
func (b *bandcamp) allowed(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" {
		return false
	}
	if base, _ := url.Parse(bcBase); base != nil && base.Host == u.Host {
		return true
	}
	if u.Scheme != "https" {
		return false
	}
	h := strings.ToLower(u.Hostname())
	if h == "bandcamp.com" || strings.HasSuffix(h, ".bandcamp.com") || strings.HasSuffix(h, ".bcbits.com") {
		return true
	}
	b.mu.Lock()
	ok := b.hosts[h]
	b.mu.Unlock()
	return ok
}

func bcGet(raw string) ([]byte, error) {
	if !bc.allowed(raw) {
		return nil, fmt.Errorf("это не ссылка Bandcamp")
	}
	req, err := http.NewRequest("GET", raw, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", bcUA)
	req.Header.Set("Accept-Language", "en-US,en;q=0.8")
	resp, err := bcClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("Bandcamp не отвечает: нет связи")
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return nil, fmt.Errorf("Bandcamp не отвечает: связь оборвалась")
	}
	if resp.StatusCode == 404 {
		return nil, fmt.Errorf("на Bandcamp такой страницы нет")
	}
	if resp.StatusCode == 429 {
		return nil, fmt.Errorf("Bandcamp просит подождать: слишком много запросов")
	}
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("Bandcamp ответил ошибкой %d", resp.StatusCode)
	}
	return body, nil
}

/* ---------- поиск ---------- */

type bcAuto struct {
	Auto struct {
		Results []struct {
			Type     string   `json:"type"`
			ID       int64    `json:"id"`
			ArtID    int64    `json:"art_id"`
			ImgID    int64    `json:"img_id"`
			Name     string   `json:"name"`
			BandName string   `json:"band_name"`
			Album    string   `json:"album_name"`
			Root     string   `json:"item_url_root"`
			Path     string   `json:"item_url_path"`
			Img      string   `json:"img"`
			Tags     []string `json:"tag_names"`
		} `json:"results"`
	} `json:"auto"`
}

// kind как у Soulseek: auto, artist, album, track.
func bcSearch(q, kind string) ([]bcItem, error) {
	q = strings.TrimSpace(q)
	if q == "" {
		return nil, fmt.Errorf("пустой запрос")
	}
	filter := map[string]string{"album": "a", "track": "t", "artist": "a"}[kind]
	items, err := bcSearchAPI(q, filter)
	if err != nil || items == nil {
		ty := map[string]string{"a": "a", "t": "t"}[filter]
		hItems, herr := bcSearchHTML(q, ty)
		if herr == nil && len(hItems) > 0 {
			items, err = hItems, nil
		} else if err == nil {
			err = herr
		}
	}
	if err != nil {
		return nil, err
	}
	if kind == "artist" { // сначала альбомы, где исполнитель похож на запрос
		lq := strings.ToLower(q)
		sort.SliceStable(items, func(i, j int) bool {
			return strings.Contains(strings.ToLower(items[i].Artist), lq) && !strings.Contains(strings.ToLower(items[j].Artist), lq)
		})
	}
	bc.mu.Lock()
	for _, it := range items {
		if u, e := url.Parse(it.URL); e == nil && u.Scheme == "https" {
			bc.hosts[strings.ToLower(u.Hostname())] = true
		}
	}
	bc.mu.Unlock()
	return items, nil
}

func bcSearchAPI(q, filter string) ([]bcItem, error) {
	body, _ := json.Marshal(map[string]any{"search_text": q, "search_filter": filter, "full_page": true, "fan_id": nil})
	req, err := http.NewRequest("POST", bcBase+"/api/bcsearch_public_api/1/autocomplete_elastic", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", bcUA)
	resp, err := bcClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("Bandcamp не отвечает: нет связи")
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("Bandcamp ответил ошибкой %d", resp.StatusCode)
	}
	var a bcAuto
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if json.Unmarshal(raw, &a) != nil || !bytes.Contains(raw, []byte(`"results"`)) {
		return nil, errBcChanged
	}
	out := []bcItem{}
	for _, r := range a.Auto.Results {
		if r.Path == "" || (r.Type != "a" && r.Type != "t" && r.Type != "b") {
			continue
		}
		if filter != "" && r.Type != filter {
			continue
		}
		it := bcItem{Kind: r.Type, ID: r.ID, Title: r.Name, Artist: r.BandName, Album: r.Album, URL: r.Path, Tags: r.Tags}
		if r.Type == "b" {
			it.Artist = r.Name
		}
		switch {
		case r.ArtID > 0:
			it.Img = fmt.Sprintf("https://f4.bcbits.com/img/a%010d_7.jpg", r.ArtID)
		case r.ImgID > 0:
			it.Img = fmt.Sprintf("https://f4.bcbits.com/img/%010d_7.jpg", r.ImgID)
		default:
			it.Img = r.Img
		}
		out = append(out, it)
	}
	return out, nil
}

var (
	reBcLi      = regexp.MustCompile(`(?s)<li class="searchresult[^"]*"[^>]*>(.*?)</li>`)
	reBcType    = regexp.MustCompile(`(?s)class="itemtype">\s*([A-Z]+)`)
	reBcHeading = regexp.MustCompile(`(?s)class="heading">\s*<a href="([^"]+)">\s*(.*?)\s*</a>`)
	reBcSub     = regexp.MustCompile(`(?s)class="subhead">\s*(.*?)\s*</div>`)
	reBcImg     = regexp.MustCompile(`<img src="([^"]+)"`)
	reBcTags    = regexp.MustCompile(`(?s)class="tags data-search">\s*tags:\s*(.*?)\s*</div>`)
	reBcSpace   = regexp.MustCompile(`\s+`)
)

// Запасной путь: обычная страница результатов поиска.
func bcSearchHTML(q, ty string) ([]bcItem, error) {
	u := bcBase + "/search?q=" + url.QueryEscape(q)
	if ty != "" {
		u += "&item_type=" + ty
	}
	body, err := bcGet(u)
	if err != nil {
		return nil, err
	}
	if !bytes.Contains(body, []byte("searchresult")) {
		if bytes.Contains(body, []byte("result-items")) || bytes.Contains(body, []byte("No results")) {
			return []bcItem{}, nil
		}
		return nil, errBcChanged
	}
	out := []bcItem{}
	for _, m := range reBcLi.FindAllSubmatch(body, -1) {
		li := m[1]
		t := reBcType.FindSubmatch(li)
		h := reBcHeading.FindSubmatch(li)
		if t == nil || h == nil {
			continue
		}
		kind := map[string]string{"ALBUM": "a", "TRACK": "t", "ARTIST": "b"}[string(t[1])]
		if kind == "" {
			continue
		}
		link := html.UnescapeString(string(h[1]))
		if i := strings.Index(link, "?"); i > 0 {
			link = link[:i]
		}
		it := bcItem{Kind: kind, Title: bcText(h[2]), URL: link}
		if s := reBcSub.FindSubmatch(li); s != nil {
			sub := bcText(s[1])
			// «from Альбом by Исполнитель» или «by Исполнитель»
			if i := strings.LastIndex(sub, "by "); i >= 0 {
				it.Artist = strings.TrimSpace(sub[i+3:])
				sub = strings.TrimSpace(sub[:i])
			}
			if strings.HasPrefix(sub, "from ") {
				it.Album = strings.TrimSpace(sub[5:])
			}
		}
		if kind == "b" {
			it.Artist = it.Title
		}
		if im := reBcImg.FindSubmatch(li); im != nil {
			it.Img = html.UnescapeString(string(im[1]))
		}
		if tg := reBcTags.FindSubmatch(li); tg != nil {
			for _, x := range strings.Split(bcText(tg[1]), ",") {
				if x = strings.TrimSpace(x); x != "" {
					it.Tags = append(it.Tags, x)
				}
			}
		}
		out = append(out, it)
	}
	return out, nil
}

func bcText(b []byte) string {
	s := regexp.MustCompile(`<[^>]+>`).ReplaceAllString(string(b), " ")
	return strings.TrimSpace(reBcSpace.ReplaceAllString(html.UnescapeString(s), " "))
}

/* ---------- страница альбома ---------- */

var (
	reBcTralbum  = regexp.MustCompile(`data-tralbum="([^"]+)"`)
	reBcCurrency = regexp.MustCompile(`data-band-currency="([A-Z]{3})"`)
	reBcLdCur    = regexp.MustCompile(`"priceCurrency"\s*:\s*"([A-Z]{3})"`)
	reBcAlbTitle = regexp.MustCompile(`"album_title"\s*:\s*"((?:[^"\\]|\\.)*)"`)
)

type bcTralbum struct {
	Current struct {
		Title        string   `json:"title"`
		MinPrice     *float64 `json:"minimum_price"`
		RequireEmail any      `json:"require_email"`
		DownloadPref int      `json:"download_pref"`
		ReleaseDate  string   `json:"release_date"`
	} `json:"current"`
	ArtID      int64  `json:"art_id"`
	Artist     string `json:"artist"`
	ItemType   string `json:"item_type"`
	ID         int64  `json:"id"`
	FreePage   string `json:"freeDownloadPage"`
	IsPreorder any    `json:"is_preorder"`
	URL        string `json:"url"`
	TrackInfo  []struct {
		Title          string `json:"title"`
		IsDownloadable any    `json:"is_downloadable"`
	} `json:"trackinfo"`
	AlbumRelease string `json:"album_release_date"`
}

func truthy(v any) bool {
	switch x := v.(type) {
	case nil:
		return false
	case bool:
		return x
	case float64:
		return x != 0
	case string:
		return x != "" && x != "0" && x != "false"
	}
	return true
}

func parseBcPage(body []byte, pageURL string) (*bcPage, error) {
	m := reBcTralbum.FindSubmatch(body)
	if m == nil {
		return nil, errBcChanged
	}
	var t bcTralbum
	if err := json.Unmarshal([]byte(html.UnescapeString(string(m[1]))), &t); err != nil || t.Current.Title == "" {
		return nil, errBcChanged
	}
	p := &bcPage{Kind: t.ItemType, ID: t.ID, Title: t.Current.Title, Artist: t.Artist, ArtID: t.ArtID,
		FreePage: t.FreePage, NeedEmail: truthy(t.Current.RequireEmail), Tracks: len(t.TrackInfo), fetchedAt: time.Now()}
	if u, err := url.Parse(pageURL); err == nil {
		p.Root = u.Scheme + "://" + u.Host
	}
	if a := reBcAlbTitle.FindSubmatch([]byte(html.UnescapeString(string(body[:min(len(body), 400000)])))); a != nil && p.Kind == "track" {
		var s string
		if json.Unmarshal([]byte(`"`+string(a[1])+`"`), &s) == nil {
			p.Album = s
		}
	}
	if tm, err := time.Parse("02 Jan 2006 15:04:05 MST", firstNonEmpty(t.Current.ReleaseDate, t.AlbumRelease)); err == nil {
		p.Year = strconv.Itoa(tm.Year())
	}
	cur := ""
	if c := reBcCurrency.FindSubmatch(body); c != nil {
		cur = string(c[1])
	} else if c := reBcLdCur.FindSubmatch(body); c != nil {
		cur = string(c[1])
	}
	minP := -1.0
	if t.Current.MinPrice != nil {
		minP = *t.Current.MinPrice
	}
	switch {
	case p.FreePage != "" && t.Current.DownloadPref == 1:
		p.Price = bcPrice{State: "free"}
	case p.FreePage != "":
		p.Price = bcPrice{State: "nyp", Cur: cur}
	case p.NeedEmail && minP <= 0:
		p.Price = bcPrice{State: "email"}
	case minP > 0:
		p.Price = bcPrice{State: "paid", Min: minP, Cur: cur}
	case minP == 0 && t.Current.DownloadPref != 0:
		// бесплатно, но ссылки на загрузку нет (предзаказ или артист закрыл загрузку)
		p.Price = bcPrice{State: "none"}
	default:
		p.Price = bcPrice{State: "none"}
	}
	return p, nil
}

func firstNonEmpty(a ...string) string {
	for _, s := range a {
		if s != "" {
			return s
		}
	}
	return ""
}

func (b *bandcamp) page(u string, fresh bool) (*bcPage, error) {
	b.mu.Lock()
	p := b.pages[u]
	b.mu.Unlock()
	if p != nil && !fresh && time.Since(p.fetchedAt) < 30*time.Minute {
		return p, nil
	}
	body, err := bcGet(u)
	if err != nil {
		return nil, err
	}
	p, err = parseBcPage(body, u)
	if err != nil {
		return nil, err
	}
	b.mu.Lock()
	if len(b.pages) > 500 {
		b.pages = map[string]*bcPage{}
	}
	b.pages[u] = p
	b.mu.Unlock()
	return p, nil
}

// Цены есть только на страницах альбомов: подтягиваем первые n параллельно.
func (b *bandcamp) enrich(items []bcItem, n int) {
	var wg sync.WaitGroup
	sem := make(chan struct{}, 6)
	for i := range items {
		if i >= n || items[i].Kind == "b" {
			continue
		}
		wg.Add(1)
		go func(it *bcItem) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			p, err := b.page(it.URL, false)
			if err != nil {
				it.Price = &bcPrice{State: "unknown"}
				return
			}
			pr := p.Price
			it.Price = &pr
			it.Tracks, it.Year = p.Tracks, p.Year
			if it.Album == "" && p.Album != "" {
				it.Album = p.Album
			}
		}(&items[i])
	}
	wg.Wait()
}

/* ---------- загрузка ---------- */

var reBcPagedata = regexp.MustCompile(`id="pagedata"\s+data-blob="([^"]+)"`)

type bcBlob struct {
	DigitalItems []struct {
		Title     string `json:"title"`
		Artist    string `json:"artist"`
		Type      string `json:"type"`
		ArtID     int64  `json:"art_id"`
		Downloads map[string]struct {
			URL    string `json:"url"`
			SizeMB string `json:"size_mb"`
		} `json:"downloads"`
	} `json:"digital_items"`
}

type bcFile struct {
	Title, Artist, Type, URL, Fmt string
	ArtID                         int64
	Size                          int64
}

// Страница бесплатной загрузки (bandcamp.com/download?…): ссылка на архив нужного формата.
func parseBcDownload(body []byte, want string) (*bcFile, error) {
	m := reBcPagedata.FindSubmatch(body)
	if m == nil {
		if bytes.Contains(body, []byte("expired")) || bytes.Contains(body, []byte("Expired")) {
			return nil, fmt.Errorf("ссылка на загрузку устарела, запроси новую")
		}
		return nil, errBcChanged
	}
	var bl bcBlob
	if json.Unmarshal([]byte(html.UnescapeString(string(m[1]))), &bl) != nil {
		return nil, errBcChanged
	}
	if len(bl.DigitalItems) == 0 || len(bl.DigitalItems[0].Downloads) == 0 {
		return nil, fmt.Errorf("Bandcamp не дал ссылку на загрузку: открой страницу в браузере")
	}
	d := bl.DigitalItems[0]
	order := append([]string{want}, bcFormats...)
	for _, f := range order {
		if x, ok := d.Downloads[f]; ok && x.URL != "" {
			size := int64(0)
			if v, err := strconv.ParseFloat(strings.TrimSuffix(strings.TrimSpace(x.SizeMB), "MB"), 64); err == nil {
				size = int64(v * 1024 * 1024)
			}
			return &bcFile{Title: d.Title, Artist: d.Artist, Type: d.Type, URL: x.URL, Fmt: f, ArtID: d.ArtID, Size: size}, nil
		}
	}
	return nil, errBcChanged
}

// statdownload отвечает JS-обёрткой: Downloads.statResult({...}).
func parseBcStat(body []byte) (dl, retry string, err error) {
	if k := bytes.Index(body, []byte("statResult")); k >= 0 {
		body = body[k:]
	}
	i := bytes.IndexByte(body, '{')
	if i < 0 {
		return "", "", errBcChanged
	}
	var r struct {
		Result      string `json:"result"`
		DownloadURL string `json:"download_url"`
		RetryURL    string `json:"retry_url"`
		ErrorType   string `json:"errortype"`
	}
	if json.NewDecoder(bytes.NewReader(body[i:])).Decode(&r) != nil {
		return "", "", errBcChanged
	}
	if r.DownloadURL != "" {
		return r.DownloadURL, "", nil
	}
	if r.RetryURL != "" {
		return "", r.RetryURL, nil
	}
	return "", "", fmt.Errorf("Bandcamp не готов отдать файл (%s)", firstNonEmpty(r.ErrorType, r.Result))
}

func bcStatURL(u string) string {
	s := strings.Replace(u, "/download/", "/statdownload/", 1)
	if strings.Contains(s, "?") {
		s += "&"
	} else {
		s += "?"
	}
	return s + ".vrs=1&.rand=" + strconv.FormatInt(time.Now().UnixNano()/1e6, 10)
}

func (b *bandcamp) resolve(f *bcFile) (string, error) {
	u := f.URL
	for i := 0; i < 6; i++ {
		body, err := bcGet(bcStatURL(u))
		if err != nil {
			return "", err
		}
		dl, retry, err := parseBcStat(body)
		if err != nil {
			return "", err
		}
		if dl != "" {
			return dl, nil
		}
		u = retry
		time.Sleep(time.Duration(i) * 700 * time.Millisecond)
	}
	return "", fmt.Errorf("Bandcamp долго готовит архив, попробуй ещё раз позже")
}

func (b *bandcamp) dir() string {
	slsk.mu.Lock()
	d := slsk.cfg.Dir
	slsk.mu.Unlock()
	if d == "" {
		d = slskDefaultDir()
	}
	return d
}

func (b *bandcamp) setJob(j *bcJob, f func()) {
	b.mu.Lock()
	f()
	b.mu.Unlock()
}

func (b *bandcamp) fail(j *bcJob, e error) {
	b.setJob(j, func() {
		if j.State != "done" {
			j.State, j.Error, j.Speed = "failed", e.Error(), 0
		}
	})
}

// Запускает загрузку: url альбома/трека, либо link — ссылка из письма.
func (b *bandcamp) start(pageURL, link, email, format string) (*bcJob, error) {
	b.load()
	if format == "" {
		b.mu.Lock()
		format = firstNonEmpty(b.cfg.Fmt, "flac")
		b.mu.Unlock()
	}
	if link != "" {
		if !strings.Contains(link, "/download") || !b.allowed(link) {
			return nil, fmt.Errorf("это не ссылка на загрузку Bandcamp из письма")
		}
	}
	var p *bcPage
	if pageURL != "" {
		var err error
		if p, err = b.page(pageURL, true); err != nil {
			return nil, err
		}
		if link == "" && p.FreePage == "" {
			if p.Price.State == "paid" {
				return nil, fmt.Errorf("этот релиз платный: купить можно на странице Bandcamp")
			}
			if !p.NeedEmail {
				return nil, fmt.Errorf("Bandcamp не даёт скачать этот релиз бесплатно")
			}
			if email = strings.TrimSpace(email); email == "" {
				return nil, errBcNeedEmail
			}
			// письмо шлём сразу, чтобы ошибка (например, в почте) пришла ответом на нажатие
			dl, err := b.sendEmail(p, email)
			if err != nil {
				return nil, err
			}
			if dl == "" {
				return b.addJob(pageURL, "", format, p, "email", email), nil
			}
			link = dl
		}
	}
	b.mu.Lock()
	for _, j := range b.jobs { // повторное нажатие на уже идущую загрузку
		if pageURL != "" && j.URL == pageURL && j.State != "failed" && j.State != "done" && j.State != "email" {
			b.mu.Unlock()
			return j, nil
		}
	}
	b.mu.Unlock()
	j := b.addJob(pageURL, link, format, p, "prepare", "")
	go b.run(j, p)
	return j, nil
}

func (b *bandcamp) addJob(pageURL, link, format string, p *bcPage, state, email string) *bcJob {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.seq++
	j := &bcJob{ID: "bc" + strconv.Itoa(b.seq), URL: pageURL, Fmt: format, State: state, Email: email, link: link, cancel: make(chan struct{})}
	if p != nil {
		j.Title, j.Artist = p.Title, p.Artist
		if p.ArtID > 0 {
			j.Img = fmt.Sprintf("https://f4.bcbits.com/img/a%010d_7.jpg", p.ArtID)
		}
	}
	b.jobs = append([]*bcJob{j}, b.jobs...)
	if len(b.jobs) > 100 {
		b.jobs = b.jobs[:100]
	}
	return j
}

var errBcNeedEmail = errors.New("need_email")

func (b *bandcamp) run(j *bcJob, p *bcPage) {
	link := j.link
	if link == "" && p != nil {
		link = p.FreePage
	}
	if link == "" {
		b.fail(j, fmt.Errorf("Bandcamp не даёт скачать этот релиз бесплатно"))
		return
	}
	body, err := bcGet(link)
	if err != nil {
		b.fail(j, err)
		return
	}
	b.mu.Lock()
	format := j.Fmt
	b.mu.Unlock()
	f, err := parseBcDownload(body, format)
	if err != nil {
		b.fail(j, err)
		return
	}
	b.setJob(j, func() {
		j.Fmt, j.Size = f.Fmt, f.Size
		if j.Title == "" {
			j.Title, j.Artist = f.Title, f.Artist
		}
		if j.Img == "" && f.ArtID > 0 {
			j.Img = fmt.Sprintf("https://f4.bcbits.com/img/a%010d_7.jpg", f.ArtID)
		}
	})
	dl, err := b.resolve(f)
	if err != nil {
		b.fail(j, err)
		return
	}
	if err := b.fetch(j, dl, f); err != nil {
		b.fail(j, err)
	}
}

// Почта для альбомов, где артист её просит: Bandcamp присылает ссылку письмом.
func (b *bandcamp) sendEmail(p *bcPage, email string) (string, error) {
	if !strings.Contains(email, "@") || strings.ContainsAny(email, " \r\n") {
		return "", fmt.Errorf("похоже, почта написана с ошибкой")
	}
	b.mu.Lock()
	if b.cfg.Email != email {
		b.cfg.Email = email
		saveJSON("bandcamp.json", b.cfg)
	}
	b.mu.Unlock()
	form := url.Values{"encoding_name": {"none"}, "item_id": {strconv.FormatInt(p.ID, 10)}, "item_type": {p.Kind},
		"address": {email}, "country": {"US"}, "postcode": {"0"}}
	target := p.Root + "/email_download"
	if !b.allowed(target) {
		return "", fmt.Errorf("это не ссылка Bandcamp")
	}
	req, _ := http.NewRequest("POST", target, strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", bcUA)
	req.Header.Set("X-Requested-With", "XMLHttpRequest")
	resp, err := bcClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("Bandcamp не отвечает: нет связи")
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	var r struct {
		OK          bool   `json:"ok"`
		DownloadURL string `json:"download_url"`
	}
	if resp.StatusCode != 200 || json.Unmarshal(raw, &r) != nil || !r.OK {
		return "", fmt.Errorf("Bandcamp не отправил письмо: открой страницу и запроси загрузку там")
	}
	if r.DownloadURL != "" && b.allowed(r.DownloadURL) {
		return r.DownloadURL, nil
	}
	return "", nil
}

type bcProgress struct {
	j     *bcJob
	b     *bandcamp
	got   int64
	last  time.Time
	lastN int64
}

func (w *bcProgress) Write(p []byte) (int, error) {
	select {
	case <-w.j.cancel:
		return 0, errBcCancelled
	default:
	}
	w.got += int64(len(p))
	if time.Since(w.last) > 500*time.Millisecond {
		sp := float64(w.got-w.lastN) / time.Since(w.last).Seconds()
		w.last, w.lastN = time.Now(), w.got
		w.b.setJob(w.j, func() { w.j.Got, w.j.Speed = w.got, sp })
	}
	return len(p), nil
}

var errBcCancelled = errors.New("отменено")

func (b *bandcamp) fetch(j *bcJob, dl string, f *bcFile) error {
	if !b.allowed(dl) {
		return fmt.Errorf("Bandcamp дал странную ссылку на файл")
	}
	req, _ := http.NewRequest("GET", dl, nil)
	req.Header.Set("User-Agent", bcUA)
	resp, err := bcDLClient.Do(req)
	if err != nil {
		return fmt.Errorf("Bandcamp не отвечает: нет связи")
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return fmt.Errorf("Bandcamp не отдал файл (ошибка %d)", resp.StatusCode)
	}
	if ct := resp.Header.Get("Content-Type"); strings.HasPrefix(ct, "text/html") {
		return fmt.Errorf("Bandcamp просит подтвердить загрузку на сайте: открой страницу в браузере")
	}
	root := b.dir()
	if err := os.MkdirAll(root, 0o755); err != nil {
		return fmt.Errorf("не удалось создать папку для загрузок")
	}
	tmp, err := os.CreateTemp(root, ".bandcamp-*.part")
	if err != nil {
		return fmt.Errorf("не удалось создать файл в папке загрузок")
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)
	b.setJob(j, func() {
		j.State, j.Got = "transfer", 0
		if resp.ContentLength > 0 {
			j.Size = resp.ContentLength
		}
	})
	pw := &bcProgress{j: j, b: b, last: time.Now()}
	// простой больше минуты — обрываем
	done := make(chan struct{})
	go func() {
		t := time.NewTicker(10 * time.Second)
		defer t.Stop()
		prev, idle := int64(-1), 0
		for {
			select {
			case <-done:
				return
			case <-j.cancel:
				resp.Body.Close()
				return
			case <-t.C:
				b.mu.Lock()
				g := j.Got
				b.mu.Unlock()
				if g == prev {
					idle++
				} else {
					idle = 0
				}
				prev = g
				if idle >= 6 {
					resp.Body.Close()
					return
				}
			}
		}
	}()
	_, err = io.Copy(io.MultiWriter(tmp, pw), resp.Body)
	close(done)
	tmp.Close()
	select {
	case <-j.cancel:
		return errBcCancelled
	default:
	}
	if err != nil {
		return fmt.Errorf("загрузка оборвалась, попробуй ещё раз")
	}
	b.setJob(j, func() { j.Got, j.State, j.Speed = pw.got, "unpack", 0 })

	b.mu.Lock()
	artist, title := firstNonEmpty(j.Artist, f.Artist), firstNonEmpty(j.Title, f.Title)
	b.mu.Unlock()
	folder := filepath.Join(root, safeName(bcFolderName(artist, title)))
	var files []string
	if isZip(tmpName) {
		files, err = bcUnzip(tmpName, folder)
	} else {
		name := bcFileName(resp.Header.Get("Content-Disposition"), artist, title, f.Fmt)
		files, err = bcPlace(tmpName, folder, name)
	}
	if err != nil {
		return err
	}
	if f.ArtID > 0 {
		bcSaveCover(folder, f.ArtID)
	}
	first, n := "", 0
	for _, p := range files {
		if audioExt[strings.ToLower(filepath.Ext(p))] {
			if n == 0 {
				sum := sha1.Sum([]byte(strings.ToLower(filepath.ToSlash(p))))
				first = hex.EncodeToString(sum[:])[:12]
			}
			n++
		}
	}
	bcScanLib(root)
	b.setJob(j, func() { j.State, j.Dir, j.Files, j.Track = "done", folder, n, first })
	return nil
}

func bcFolderName(artist, title string) string {
	if artist == "" {
		return title
	}
	return artist + " - " + title
}

var audioExt = map[string]bool{".mp3": true, ".flac": true, ".m4a": true, ".ogg": true, ".wav": true, ".aiff": true, ".aif": true, ".aac": true, ".opus": true, ".alac": true}
var keepExt = map[string]bool{".jpg": true, ".jpeg": true, ".png": true, ".gif": true, ".pdf": true, ".txt": true}

func isZip(p string) bool {
	f, err := os.Open(p)
	if err != nil {
		return false
	}
	defer f.Close()
	var h [4]byte
	_, _ = io.ReadFull(f, h[:])
	return string(h[:]) == "PK\x03\x04"
}

func uniquePath(p string) string {
	ext := filepath.Ext(p)
	base := strings.TrimSuffix(p, ext)
	out := p
	for i := 1; ; i++ {
		if _, err := os.Stat(out); err != nil {
			return out
		}
		out = fmt.Sprintf("%s (%d)%s", base, i, ext)
	}
}

// Распаковка архива Bandcamp: только музыка и картинки, без вложенных путей.
func bcUnzip(zipPath, folder string) ([]string, error) {
	zr, err := zip.OpenReader(zipPath)
	if err != nil {
		return nil, fmt.Errorf("архив от Bandcamp повреждён, попробуй ещё раз")
	}
	defer zr.Close()
	if err := os.MkdirAll(folder, 0o755); err != nil {
		return nil, fmt.Errorf("не удалось создать папку альбома")
	}
	var out []string
	for _, zf := range zr.File {
		if zf.FileInfo().IsDir() {
			continue
		}
		name := safeName(filepath.Base(strings.ReplaceAll(zf.Name, `\`, "/")))
		ext := strings.ToLower(filepath.Ext(name))
		if !audioExt[ext] && !keepExt[ext] {
			continue
		}
		dst := filepath.Join(folder, name)
		if keepExt[ext] {
			if _, err := os.Stat(dst); err == nil {
				continue // обложка уже есть
			}
		} else {
			dst = uniquePath(dst)
		}
		rc, err := zf.Open()
		if err != nil {
			return out, fmt.Errorf("архив от Bandcamp повреждён, попробуй ещё раз")
		}
		w, err := os.Create(dst)
		if err != nil {
			rc.Close()
			return out, fmt.Errorf("не удалось сохранить файл %s", name)
		}
		_, err = io.Copy(w, io.LimitReader(rc, 4<<30))
		rc.Close()
		w.Close()
		if err != nil {
			os.Remove(dst)
			return out, fmt.Errorf("архив от Bandcamp повреждён, попробуй ещё раз")
		}
		out = append(out, dst)
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("в архиве от Bandcamp нет музыки")
	}
	return out, nil
}

func bcPlace(tmp, folder, name string) ([]string, error) {
	if err := os.MkdirAll(folder, 0o755); err != nil {
		return nil, fmt.Errorf("не удалось создать папку")
	}
	dst := uniquePath(filepath.Join(folder, safeName(name)))
	in, err := os.Open(tmp)
	if err != nil {
		return nil, err
	}
	defer in.Close()
	w, err := os.Create(dst)
	if err != nil {
		return nil, fmt.Errorf("не удалось сохранить файл")
	}
	if _, err = io.Copy(w, in); err != nil {
		w.Close()
		os.Remove(dst)
		return nil, fmt.Errorf("не удалось сохранить файл")
	}
	w.Close()
	return []string{dst}, nil
}

var bcExtByFmt = map[string]string{"flac": ".flac", "mp3-320": ".mp3", "mp3-v0": ".mp3", "alac": ".m4a", "aac-hi": ".m4a", "vorbis": ".ogg", "wav": ".wav", "aiff-lossless": ".aiff"}

func bcFileName(cd, artist, title, format string) string {
	if _, params, err := mime.ParseMediaType(cd); err == nil {
		if fn := params["filename"]; fn != "" {
			fn = filepath.Base(strings.ReplaceAll(fn, `\`, "/"))
			if audioExt[strings.ToLower(filepath.Ext(fn))] {
				return fn
			}
		}
	}
	ext := bcExtByFmt[format]
	if ext == "" {
		ext = ".mp3"
	}
	return bcFolderName(artist, title) + ext
}

// Обложка рядом с музыкой (если в архиве её не было): плеер найдёт cover.jpg.
func bcSaveCover(folder string, art int64) {
	for _, n := range []string{"cover.jpg", "cover.png", "folder.jpg"} {
		if _, err := os.Stat(filepath.Join(folder, n)); err == nil {
			return
		}
	}
	body, err := bcGet(fmt.Sprintf("https://f4.bcbits.com/img/a%010d_10.jpg", art))
	if err != nil || len(body) < 500 || !bytes.HasPrefix(body, []byte{0xFF, 0xD8}) {
		return
	}
	_ = os.WriteFile(filepath.Join(folder, "cover.jpg"), body, 0o644)
}

func (b *bandcamp) list() []bcJob {
	b.mu.Lock()
	defer b.mu.Unlock()
	out := make([]bcJob, 0, len(b.jobs))
	for _, j := range b.jobs {
		out = append(out, *j)
	}
	return out
}

func (b *bandcamp) find(id string) *bcJob {
	for _, j := range b.jobs {
		if j.ID == id {
			return j
		}
	}
	return nil
}

/* ---------- HTTP ---------- */

func bandcampHandler(w http.ResponseWriter, r *http.Request) bool {
	p := r.URL.Path
	if !strings.HasPrefix(p, "/api/bc/") {
		return false
	}
	bc.load()
	p = strings.TrimPrefix(p, "/api/bc/")
	post := r.Method == http.MethodPost
	switch {
	case r.Method == http.MethodGet && p == "search":
		q := r.URL.Query()
		items, err := bcSearch(q.Get("q"), q.Get("kind"))
		if err != nil {
			writeJSON(w, 200, map[string]any{"error": err.Error(), "items": []bcItem{}})
			return true
		}
		if len(items) > 24 {
			items = items[:24]
		}
		bc.enrich(items, 16)
		writeJSON(w, 200, map[string]any{"items": items})
	case r.Method == http.MethodGet && p == "config":
		bc.mu.Lock()
		c := bc.cfg
		bc.mu.Unlock()
		writeJSON(w, 200, map[string]any{"email": c.Email, "fmt": firstNonEmpty(c.Fmt, "flac"), "formats": bcFormats, "dir": bc.dir()})
	case post && p == "config":
		var c bcConfig
		if json.NewDecoder(r.Body).Decode(&c) != nil {
			writeJSON(w, 400, map[string]string{"error": "неверный запрос"})
			return true
		}
		bc.mu.Lock()
		if c.Fmt != "" {
			for _, f := range bcFormats {
				if f == c.Fmt {
					bc.cfg.Fmt = c.Fmt
				}
			}
		}
		if c.Email != "" || r.URL.Query().Get("clear") == "email" {
			bc.cfg.Email = strings.TrimSpace(c.Email)
		}
		saveJSON("bandcamp.json", bc.cfg)
		bc.mu.Unlock()
		writeJSON(w, 200, map[string]bool{"ok": true})
	case post && p == "download":
		var q struct{ URL, Link, Email, Fmt string }
		_ = json.NewDecoder(r.Body).Decode(&q)
		if q.URL == "" && q.Link == "" {
			writeJSON(w, 400, map[string]string{"error": "нет ссылки"})
			return true
		}
		if q.Email == "" {
			bc.mu.Lock()
			q.Email = bc.cfg.Email
			bc.mu.Unlock()
		}
		j, err := bc.start(q.URL, strings.TrimSpace(q.Link), q.Email, q.Fmt)
		if err == errBcNeedEmail {
			writeJSON(w, 200, map[string]any{"need_email": true})
			return true
		}
		if err != nil {
			writeJSON(w, 200, map[string]string{"error": err.Error()})
			return true
		}
		bc.mu.Lock()
		out := *j
		bc.mu.Unlock()
		writeJSON(w, 200, out)
	case post && p == "open": // «Открыть»: страница Bandcamp в браузере на ПК
		var q struct{ URL string }
		_ = json.NewDecoder(r.Body).Decode(&q)
		if !bc.allowed(q.URL) || !strings.HasPrefix(q.URL, "https://") {
			writeJSON(w, 400, map[string]string{"error": "это не ссылка Bandcamp"})
			return true
		}
		if err := bcOpen(q.URL); err != nil {
			writeJSON(w, 500, map[string]string{"error": "не получилось открыть браузер"})
			return true
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
	case r.Method == http.MethodGet && p == "jobs":
		writeJSON(w, 200, bc.list())
	case post && strings.HasPrefix(p, "cancel/"):
		bc.mu.Lock()
		if j := bc.find(strings.TrimPrefix(p, "cancel/")); j != nil {
			if j.State != "done" && j.State != "failed" {
				close(j.cancel)
				j.State, j.Error = "failed", "отменено"
			}
			var keep []*bcJob
			for _, x := range bc.jobs {
				if x != j {
					keep = append(keep, x)
				}
			}
			bc.jobs = keep
		}
		bc.mu.Unlock()
		writeJSON(w, 200, map[string]bool{"ok": true})
	case post && strings.HasPrefix(p, "retry/"):
		bc.mu.Lock()
		j := bc.find(strings.TrimPrefix(p, "retry/"))
		var u, link, f string
		if j != nil {
			u, link, f = j.URL, j.link, j.Fmt
		}
		bc.mu.Unlock()
		if j == nil {
			writeJSON(w, 404, map[string]string{"error": "загрузка не найдена"})
			return true
		}
		bc.mu.Lock()
		email := bc.cfg.Email
		bc.mu.Unlock()
		nj, err := bc.start(u, link, email, f)
		if err != nil {
			msg := err.Error()
			if err == errBcNeedEmail {
				msg = "нужна почта"
			}
			writeJSON(w, 200, map[string]string{"error": msg})
			return true
		}
		bc.mu.Lock()
		if nj != j {
			var keep []*bcJob
			for _, x := range bc.jobs {
				if x != j {
					keep = append(keep, x)
				}
			}
			bc.jobs = keep
		}
		bc.mu.Unlock()
		writeJSON(w, 200, map[string]bool{"ok": true})
	case post && p == "clear":
		bc.mu.Lock()
		var keep []*bcJob
		for _, x := range bc.jobs {
			if x.State != "done" && x.State != "failed" {
				keep = append(keep, x)
			}
		}
		bc.jobs = keep
		bc.mu.Unlock()
		writeJSON(w, 200, map[string]bool{"ok": true})
	default:
		writeJSON(w, 404, map[string]string{"error": "нет такого действия"})
	}
	return true
}

// Папка загрузок всегда в библиотеке; после записи файлов библиотека перечитывается (как у Soulseek).
func bcAddToLibrary(dir string) {
	_ = addMusicDir(dir)
	go func() {
		time.Sleep(2 * time.Second)
		for i := 0; i < 50; i++ {
			mu.RLock()
			busy := scanning
			mu.RUnlock()
			if !busy {
				break
			}
			time.Sleep(300 * time.Millisecond)
		}
		scan()
		publish("library")
	}()
}
