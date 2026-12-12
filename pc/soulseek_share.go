// Раздача своей музыки в Soulseek: папки библиотеки становятся общими, программа
// отвечает на поиск других пользователей, показывает список папок и отдаёт файлы.
// Новая музыка попадает в раздачу сама после обновления библиотеки.
// Поиски приходят по «распределённой сети» Soulseek: сервер даёт адреса возможных
// «родителей», мы подключаемся к одному из них, и он пересылает нам чужие запросы.
package main

import (
	"bufio"
	"bytes"
	"compress/zlib"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode"
)

const (
	shareMaxResults = 50  // столько файлов максимум отдаём в ответ на один поиск
	shareMaxReplies = 12  // одновременных ответов на поиск, лишние запросы пропускаем
	shareKeepDone   = 100 // сколько завершённых отдач держать в списке
)

type ShareConfig struct {
	Enabled bool     `json:"enabled"`
	Exclude []string `json:"exclude"`  // папки библиотеки, которые не раздаём
	Slots   int      `json:"slots"`    // одновременных отдач
	LimitKB int      `json:"limit_kb"` // общий предел скорости, КБ/с; 0 — без предела
	PerUser int      `json:"per_user"` // сколько файлов один пользователь может поставить в очередь
	Speed   int      `json:"speed"`    // средняя скорость отдачи, байт/с (сообщаем в ответах на поиск)
}

type shFile struct {
	virt string // путь, который видят другие: «Папка\Исполнитель\Альбом\трек.mp3»
	real string
	dir  string // папка в виде virt
	name string
	ext  string
	size int64
}

type SlskUpload struct {
	ID     string  `json:"id"`
	User   string  `json:"user"`
	Path   string  `json:"path"`
	Name   string  `json:"name"`
	Folder string  `json:"folder"`
	Size   int64   `json:"size"`
	Sent   int64   `json:"sent"`
	State  string  `json:"state"` // queued, wait, transfer, done, failed
	Error  string  `json:"error,omitempty"`
	Speed  float64 `json:"speed"`
	Added  int64   `json:"added"`
	real   string
	token  uint32
	resp   chan shResp
	conn   net.Conn
}

type shResp struct {
	ok     bool
	reason string
}

type slskShare struct {
	mu      sync.Mutex
	cfg     ShareConfig
	ver     int // меняется при смене настроек, чтобы пересобрать список
	sig     string
	files   []*shFile
	byVirt  map[string]*shFile // ключ — путь в нижнем регистре
	dirs    map[string][]*shFile
	dirList []string
	words   map[string][]int32 // слово → номера файлов (по возрастанию)
	roots   []shRoot

	ups      []*SlskUpload
	byXfer   map[string]*SlskUpload
	active   int
	sentAll  int64
	doneAll  int
	searches int64 // сколько чужих поисков пришло
	answered int64 // на сколько ответили
	replying int32

	parent     net.Conn
	parentUser string
	parentAt   time.Time
	seeking    bool

	rateMu   sync.Mutex
	rateNext time.Time
	started  bool
}

type shRoot struct {
	dir, name string
	shared    bool
	files     int
}

var share = &slskShare{
	cfg:    ShareConfig{Enabled: true, Slots: 2, PerUser: 500},
	byVirt: map[string]*shFile{},
	dirs:   map[string][]*shFile{},
	words:  map[string][]int32{},
	byXfer: map[string]*SlskUpload{},
}

func (sh *slskShare) start() {
	sh.mu.Lock()
	if sh.started {
		sh.mu.Unlock()
		return
	}
	sh.started = true
	if _, err := os.Stat(filepath.Join(dataDir, "soulseek_share.json")); err == nil {
		loadJSON("soulseek_share.json", &sh.cfg)
	}
	if sh.cfg.Slots <= 0 {
		sh.cfg.Slots = 2
	}
	if sh.cfg.PerUser <= 0 {
		sh.cfg.PerUser = 500
	}
	sh.mu.Unlock()
	go func() { // список раздачи следует за библиотекой
		for {
			sh.rebuild(false)
			time.Sleep(10 * time.Second)
		}
	}()
	go sh.worker()
}

/* ---------- список общих файлов ---------- */

func shWords(s string) []string {
	return strings.FieldsFunc(strings.ToLower(s), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
}

func sameDir(a, b string) bool {
	a, b = filepath.Clean(a), filepath.Clean(b)
	if filepath.Separator == '\\' {
		return strings.EqualFold(a, b)
	}
	return a == b
}

// Пересобирает список, если изменилась библиотека или настройки.
func (sh *slskShare) rebuild(force bool) {
	dirs := libraryDirs()
	mu.RLock()
	paths := make([]string, 0, len(tracks))
	for _, t := range tracks {
		if t.path != "" {
			paths = append(paths, t.path)
		}
	}
	busy := scanning
	sig := fmt.Sprintf("%p/%d/%v", tracks, len(tracks), dirs)
	mu.RUnlock()
	if busy && !force {
		return // библиотека как раз обновляется — подождём
	}
	sh.mu.Lock()
	cfg := sh.cfg
	sig += fmt.Sprintf("/%d", sh.ver)
	if sig == sh.sig && !force {
		sh.mu.Unlock()
		return
	}
	sh.mu.Unlock()

	var roots []shRoot
	names := map[string]int{}
	for _, d := range dirs {
		if d == "" {
			continue
		}
		shared := cfg.Enabled
		for _, x := range cfg.Exclude {
			if sameDir(x, d) {
				shared = false
			}
		}
		name := filepath.Base(filepath.Clean(d))
		if name == "" || name == "." || name == string(filepath.Separator) || strings.HasSuffix(name, ":") || strings.HasSuffix(name, `\`) {
			name = "Music"
		}
		low := strings.ToLower(name)
		names[low]++
		if n := names[low]; n > 1 {
			name = fmt.Sprintf("%s (%d)", name, n)
		}
		roots = append(roots, shRoot{dir: d, name: name, shared: shared})
	}
	sort.Strings(paths)
	files := []*shFile{}
	for _, p := range paths {
		best, rel := -1, ""
		for i, r := range roots {
			rp, err := filepath.Rel(r.dir, p)
			if err != nil || rp == "." || strings.HasPrefix(rp, "..") || filepath.IsAbs(rp) {
				continue
			}
			if best < 0 || len(r.dir) > len(roots[best].dir) {
				best, rel = i, rp
			}
		}
		if best < 0 {
			continue
		}
		roots[best].files++
		if !roots[best].shared {
			continue
		}
		st, err := os.Stat(p)
		if err != nil || st.IsDir() {
			continue
		}
		virt := roots[best].name + `\` + strings.ReplaceAll(filepath.ToSlash(rel), "/", `\`)
		i := strings.LastIndex(virt, `\`)
		files = append(files, &shFile{virt: virt, real: p, dir: virt[:i], name: virt[i+1:],
			ext: strings.TrimPrefix(strings.ToLower(filepath.Ext(p)), "."), size: st.Size()})
	}
	byVirt := make(map[string]*shFile, len(files))
	dmap := map[string][]*shFile{}
	var dlist []string
	words := map[string][]int32{}
	for i, f := range files {
		byVirt[strings.ToLower(f.virt)] = f
		if dmap[f.dir] == nil {
			dlist = append(dlist, f.dir)
		}
		dmap[f.dir] = append(dmap[f.dir], f)
		seen := map[string]bool{}
		for _, w := range shWords(f.virt) {
			if !seen[w] {
				seen[w] = true
				words[w] = append(words[w], int32(i))
			}
		}
	}
	sh.mu.Lock()
	changed := len(files) != len(sh.files) || len(dlist) != len(sh.dirList)
	sh.files, sh.byVirt, sh.dirs, sh.dirList, sh.words, sh.roots, sh.sig = files, byVirt, dmap, dlist, words, roots, sig
	sh.mu.Unlock()
	if changed {
		sh.announce()
	}
}

// Сообщает серверу, сколько у нас общих папок и файлов.
func (sh *slskShare) announce() {
	sh.mu.Lock()
	nd, nf := len(sh.dirList), len(sh.files)
	sh.mu.Unlock()
	var b wbuf
	b.u32(uint32(nd))
	b.u32(uint32(nf))
	_ = slsk.sendServer(35, b.Bytes()) // SharedFoldersFiles
}

func shHas(list []int32, v int32) bool {
	i := sort.Search(len(list), func(j int) bool { return list[j] >= v })
	return i < len(list) && list[i] == v
}

// Ищет файлы по запросу Soulseek: все слова должны встретиться в пути, слова с «-» исключают.
func (sh *slskShare) match(q string, limit int) []*shFile {
	var inc, exc [][]int32
	for _, term := range strings.Fields(strings.ToLower(q)) {
		neg := strings.HasPrefix(term, "-")
		if neg || strings.HasPrefix(term, "*") {
			term = term[1:]
		}
		for _, w := range shWords(term) {
			if neg {
				exc = append(exc, sh.words[w])
				continue
			}
			l, ok := sh.words[w]
			if !ok {
				return nil
			}
			inc = append(inc, l)
		}
	}
	if len(inc) == 0 {
		return nil
	}
	sort.Slice(inc, func(i, j int) bool { return len(inc[i]) < len(inc[j]) })
	var out []*shFile
next:
	for _, idx := range inc[0] {
		for _, l := range inc[1:] {
			if !shHas(l, idx) {
				continue next
			}
		}
		for _, l := range exc {
			if shHas(l, idx) {
				continue next
			}
		}
		out = append(out, sh.files[idx])
		if len(out) >= limit {
			break
		}
	}
	return out
}

func shFileEntry(b *wbuf, name string, f *shFile) {
	b.u8(1)
	b.str(name)
	b.u64(uint64(f.size))
	b.str(f.ext)
	b.u32(0) // атрибутов (битрейт, длительность) не сообщаем
}

func zpack(b []byte) []byte {
	var z bytes.Buffer
	zw := zlib.NewWriter(&z)
	_, _ = zw.Write(b)
	_ = zw.Close()
	return z.Bytes()
}

/* ---------- чужие поиски ---------- */

func (sh *slskShare) onSearch(user string, token uint32, query string) {
	atomic.AddInt64(&sh.searches, 1)
	slsk.mu.Lock()
	me := slsk.cfg.Username
	slsk.mu.Unlock()
	if user == "" || user == me || len(query) < 2 {
		return
	}
	sh.mu.Lock()
	if !sh.cfg.Enabled || len(sh.files) == 0 {
		sh.mu.Unlock()
		return
	}
	res := sh.match(query, shareMaxResults)
	free := sh.active < sh.cfg.Slots
	queued := sh.queuedLocked()
	speed := sh.cfg.Speed
	sh.mu.Unlock()
	if len(res) == 0 {
		return
	}
	if atomic.AddInt32(&sh.replying, 1) > shareMaxReplies {
		atomic.AddInt32(&sh.replying, -1)
		return
	}
	go func() {
		defer atomic.AddInt32(&sh.replying, -1)
		var b wbuf
		b.str(me)
		b.u32(token)
		b.u32(uint32(len(res)))
		for _, f := range res {
			shFileEntry(&b, f.virt, f)
		}
		b.boolean(free)
		b.u32(uint32(speed))
		b.u32(uint32(queued))
		b.u32(0)
		p, err := slsk.peer(user)
		if err != nil {
			return
		}
		if p.send(9, zpack(b.Bytes())) == nil { // FileSearchResponse
			atomic.AddInt64(&sh.answered, 1)
		}
	}()
}

// Сервер предложил возможных «родителей» в распределённой сети.
func (sh *slskShare) onNetInfo(body []byte) {
	r := &rbuf{b: body}
	n := r.u32()
	type cand struct {
		user string
		ip   net.IP
		port int
	}
	var list []cand
	for i := uint32(0); i < n && i < 50 && r.err == nil; i++ {
		c := cand{user: r.str(), ip: r.ip(), port: int(r.u32())}
		if r.err == nil && c.port > 0 {
			list = append(list, c)
		}
	}
	sh.mu.Lock()
	if sh.parent != nil || sh.seeking || len(list) == 0 {
		sh.mu.Unlock()
		return
	}
	sh.seeking = true
	sh.mu.Unlock()
	go func() {
		defer func() {
			sh.mu.Lock()
			sh.seeking = false
			sh.mu.Unlock()
		}()
		for _, c := range list {
			conn, err := net.DialTimeout("tcp", net.JoinHostPort(c.ip.String(), fmt.Sprint(c.port)), 6*time.Second)
			if err != nil {
				continue
			}
			slsk.mu.Lock()
			me := slsk.cfg.Username
			slsk.mu.Unlock()
			var b wbuf
			b.str(me)
			b.str("D")
			b.u32(0)
			if writeInit(conn, 1, b.Bytes()) != nil {
				conn.Close()
				continue
			}
			sh.serveParent(conn, c.user)
			return
		}
	}()
}

// Принимает сообщения от «родителя»: пересланные поиски и сведения о ветке.
func (sh *slskShare) serveParent(c net.Conn, user string) {
	sh.mu.Lock()
	if sh.parent != nil {
		sh.mu.Unlock()
		c.Close()
		return
	}
	sh.parent, sh.parentUser, sh.parentAt = c, user, time.Now()
	sh.mu.Unlock()
	var nb wbuf
	nb.boolean(false)
	_ = slsk.sendServer(71, nb.Bytes()) // HaveNoParent: родитель есть
	defer func() {
		c.Close()
		sh.mu.Lock()
		if sh.parent == c {
			sh.parent, sh.parentUser = nil, ""
		}
		sh.mu.Unlock()
		var b wbuf
		b.boolean(true)
		_ = slsk.sendServer(71, b.Bytes()) // снова ищем родителя
	}()
	br := bufio.NewReaderSize(c, 64<<10)
	var hb [5]byte
	for {
		_ = c.SetReadDeadline(time.Now().Add(10 * time.Minute))
		if _, err := io.ReadFull(br, hb[:]); err != nil {
			return
		}
		n := binary.LittleEndian.Uint32(hb[:4])
		if n < 1 || n > 4<<20 {
			return
		}
		body := make([]byte, n-1)
		if _, err := io.ReadFull(br, body); err != nil {
			return
		}
		code := hb[4]
		if code == 93 && len(body) > 0 { // EmbeddedMessage: внутри обычное сообщение сети
			code, body = body[0], body[1:]
		}
		r := &rbuf{b: body}
		switch code {
		case 3: // DistribSearch
			r.u32()
			u := r.str()
			token := r.u32()
			q := r.str()
			if r.err == nil {
				sh.onSearch(u, token, q)
			}
		case 4: // BranchLevel
			lvl := r.u32()
			if r.err == nil {
				var b wbuf
				b.u32(lvl + 1)
				_ = slsk.sendServer(126, b.Bytes())
				if lvl == 0 {
					var rb wbuf
					rb.str(user)
					_ = slsk.sendServer(127, rb.Bytes())
				}
			}
		case 5: // BranchRoot
			root := r.str()
			if r.err == nil {
				var b wbuf
				b.str(root)
				_ = slsk.sendServer(127, b.Bytes())
			}
		}
	}
}

func (sh *slskShare) dropParent() {
	sh.mu.Lock()
	if sh.parent != nil {
		sh.parent.Close()
	}
	sh.mu.Unlock()
}

/* ---------- запросы пользователей ---------- */

func (sh *slskShare) sharedList() []byte {
	sh.mu.Lock()
	defer sh.mu.Unlock()
	var b wbuf
	b.u32(uint32(len(sh.dirList)))
	for _, d := range sh.dirList {
		b.str(d)
		fs := sh.dirs[d]
		b.u32(uint32(len(fs)))
		for _, f := range fs {
			shFileEntry(&b, f.name, f)
		}
	}
	b.u32(0)
	b.u32(0) // закрытых папок нет
	return zpack(b.Bytes())
}

func (sh *slskShare) folderContents(token uint32, folder string) []byte {
	sh.mu.Lock()
	defer sh.mu.Unlock()
	var b wbuf
	b.u32(token)
	b.str(folder)
	key := strings.TrimRight(folder, `\`)
	var fs []*shFile
	for _, d := range sh.dirList {
		if strings.EqualFold(d, key) {
			fs = sh.dirs[d]
			key = d
			break
		}
	}
	if fs == nil {
		b.u32(0)
		return zpack(b.Bytes())
	}
	b.u32(1)
	b.str(key)
	b.u32(uint32(len(fs)))
	for _, f := range fs {
		shFileEntry(&b, f.name, f)
	}
	return zpack(b.Bytes())
}

func (sh *slskShare) userInfo() []byte {
	sh.mu.Lock()
	defer sh.mu.Unlock()
	var b wbuf
	b.str("Моя музыка")
	b.boolean(false)
	b.u32(uint32(sh.cfg.Slots))
	b.u32(uint32(sh.queuedLocked()))
	b.boolean(sh.active < sh.cfg.Slots)
	b.u32(1) // качать могут все
	return b.Bytes()
}

func (sh *slskShare) queuedLocked() int {
	n := 0
	for _, u := range sh.ups {
		if u.State == "queued" {
			n++
		}
	}
	return n
}

// Место файла в нашей очереди (1 — следующий), 0 — такого нет.
func (sh *slskShare) place(user, path string) int {
	sh.mu.Lock()
	defer sh.mu.Unlock()
	n := 0
	for _, u := range sh.ups {
		if u.State == "queued" {
			n++
			if u.User == user && strings.EqualFold(u.Path, path) {
				return n
			}
		}
	}
	return 0
}

// Пользователь просит файл: ставим в очередь или объясняем, почему нельзя.
func (sh *slskShare) queueUpload(p *peerConn, path string) {
	deny := func(reason string) {
		var b wbuf
		b.str(path)
		b.str(reason)
		_ = p.send(50, b.Bytes()) // UploadDenied
	}
	sh.mu.Lock()
	f := sh.byVirt[strings.ToLower(path)]
	if !sh.cfg.Enabled || f == nil {
		sh.mu.Unlock()
		deny("File not shared.")
		return
	}
	mine := 0
	for _, u := range sh.ups {
		if u.User == p.user && (u.State == "queued" || u.State == "wait" || u.State == "transfer") {
			if strings.EqualFold(u.Path, path) {
				sh.mu.Unlock()
				return // уже в очереди
			}
			mine++
		}
	}
	if mine >= sh.cfg.PerUser {
		sh.mu.Unlock()
		deny("Too many files")
		return
	}
	// повтор после ошибки: убираем старую запись
	for i, u := range sh.ups {
		if u.User == p.user && strings.EqualFold(u.Path, path) {
			sh.ups = append(sh.ups[:i], sh.ups[i+1:]...)
			break
		}
	}
	u := &SlskUpload{ID: slskID(p.user, f.virt), User: p.user, Path: f.virt, Name: f.name, Folder: f.dir,
		Size: f.size, State: "queued", Added: time.Now().Unix(), real: f.real}
	sh.ups = append(sh.ups, u)
	sh.mu.Unlock()
	sh.kick()
}

var shareKick = make(chan struct{}, 1)

func (sh *slskShare) kick() {
	select {
	case shareKick <- struct{}{}:
	default:
	}
}

// Запускает отдачи по очереди, пока есть свободные места.
func (sh *slskShare) worker() {
	for {
		select {
		case <-shareKick:
		case <-time.After(2 * time.Second):
		}
		for {
			sh.mu.Lock()
			if sh.active >= sh.cfg.Slots {
				sh.mu.Unlock()
				break
			}
			busy := map[string]bool{}
			for _, u := range sh.ups {
				if u.State == "wait" || u.State == "transfer" {
					busy[u.User] = true
				}
			}
			var next *SlskUpload
			for _, u := range sh.ups { // по одному файлу на пользователя, чтобы никто не занял все места
				if u.State == "queued" && !busy[u.User] {
					next = u
					break
				}
			}
			if next == nil {
				sh.mu.Unlock()
				break
			}
			next.State = "wait"
			next.token = slsk.nextToken()
			next.resp = make(chan shResp, 1)
			sh.byXfer[xferKey(next.User, next.token)] = next
			sh.active++
			sh.mu.Unlock()
			go sh.upload(next)
		}
		sh.prune()
	}
}

func (sh *slskShare) prune() {
	sh.mu.Lock()
	defer sh.mu.Unlock()
	fin := 0
	for _, u := range sh.ups {
		if u.State == "done" || u.State == "failed" {
			fin++
		}
	}
	if fin <= shareKeepDone {
		return
	}
	out := sh.ups[:0]
	for _, u := range sh.ups {
		if (u.State == "done" || u.State == "failed") && fin > shareKeepDone {
			fin--
			continue
		}
		out = append(out, u)
	}
	sh.ups = out
}

func (sh *slskShare) onTransferResponse(user string, token uint32, ok bool, reason string) {
	sh.mu.Lock()
	u := sh.byXfer[xferKey(user, token)]
	sh.mu.Unlock()
	if u != nil {
		select {
		case u.resp <- shResp{ok, reason}:
		default:
		}
	}
}

// Старые клиенты просят файл через TransferRequest: ставим в очередь и отвечаем «в очереди».
func (sh *slskShare) legacyRequest(p *peerConn, token uint32, path string) {
	var b wbuf
	b.u32(token)
	b.boolean(false)
	b.str("Queued")
	_ = p.send(41, b.Bytes())
	sh.queueUpload(p, path)
}

// Ждёт своей очереди по общему пределу скорости.
func (sh *slskShare) throttle(n int) {
	sh.mu.Lock()
	lim := sh.cfg.LimitKB
	sh.mu.Unlock()
	if lim <= 0 {
		return
	}
	sh.rateMu.Lock()
	now := time.Now()
	if sh.rateNext.Before(now) {
		sh.rateNext = now
	}
	wait := sh.rateNext.Sub(now)
	sh.rateNext = sh.rateNext.Add(time.Duration(float64(n) / float64(lim*1024) * float64(time.Second)))
	sh.rateMu.Unlock()
	if wait > 0 {
		time.Sleep(wait)
	}
}

func (sh *slskShare) upload(u *SlskUpload) {
	var conn net.Conn
	finish := func(state, e string) {
		sh.mu.Lock()
		delete(sh.byXfer, xferKey(u.User, u.token))
		if u.State != "done" && u.State != "failed" {
			u.State, u.Error, u.Speed = state, e, 0
		}
		u.conn = nil
		sh.active--
		sh.mu.Unlock()
		if conn != nil {
			conn.Close()
		}
		sh.kick()
	}
	failPeer := func() { // сообщаем пользователю, что отдача сорвалась
		slsk.mu.Lock()
		p := slsk.peers[u.User]
		slsk.mu.Unlock()
		if p != nil {
			var b wbuf
			b.str(u.Path)
			_ = p.send(46, b.Bytes()) // UploadFailed
		}
	}
	gone := func() bool {
		sh.mu.Lock()
		defer sh.mu.Unlock()
		return u.State == "failed" || u.State == "done"
	}
	var resp shResp
	got := false
	for attempt := 0; attempt < 2 && !got; attempt++ {
		p, err := slsk.peer(u.User)
		if err != nil {
			finish("failed", "пользователь недоступен")
			return
		}
		var b wbuf
		b.u32(1)
		b.u32(u.token)
		b.str(u.Path)
		b.u64(uint64(u.Size))
		if p.send(40, b.Bytes()) != nil { // TransferRequest: готовы отдать
			continue
		}
		select {
		case resp = <-u.resp:
			got = true
		case <-p.done:
		case <-time.After(60 * time.Second):
			finish("failed", "пользователь не ответил")
			return
		}
	}
	if !got {
		finish("failed", "пользователь недоступен")
		return
	}
	if !resp.ok {
		e := denyText(resp.reason)
		if e == "" {
			e = "пользователь отказался"
		}
		finish("failed", e)
		return
	}
	if gone() {
		finish("failed", "отменено")
		failPeer()
		return
	}
	f, err := os.Open(u.real)
	if err != nil {
		finish("failed", "файл больше не найден")
		failPeer()
		return
	}
	defer f.Close()
	conn, err = slsk.connect(u.User, "F")
	if err != nil {
		finish("failed", "не удалось установить соединение для передачи")
		failPeer()
		return
	}
	sh.mu.Lock()
	u.conn = conn
	sh.mu.Unlock()
	var tb wbuf
	tb.u32(u.token)
	_ = conn.SetDeadline(time.Now().Add(60 * time.Second))
	if _, err := conn.Write(tb.Bytes()); err != nil {
		finish("failed", "передача прервалась")
		return
	}
	var ob [8]byte
	if _, err := io.ReadFull(conn, ob[:]); err != nil {
		finish("failed", "пользователь не начал приём")
		return
	}
	off := int64(binary.LittleEndian.Uint64(ob[:]))
	if off < 0 || off > u.Size {
		off = 0
	}
	if _, err := f.Seek(off, io.SeekStart); err != nil {
		finish("failed", "ошибка чтения файла")
		failPeer()
		return
	}
	sh.mu.Lock()
	u.State, u.Sent = "transfer", off
	sh.mu.Unlock()
	buf := make([]byte, 32<<10)
	start, lastT, lastN := time.Now(), time.Now(), off
	sent := off
	for sent < u.Size {
		n, rerr := f.Read(buf)
		if n > 0 {
			sh.throttle(n)
			_ = conn.SetWriteDeadline(time.Now().Add(90 * time.Second))
			if _, err := conn.Write(buf[:n]); err != nil {
				finish("failed", "передача прервалась")
				return
			}
			sent += int64(n)
			if dt := time.Since(lastT); dt > 700*time.Millisecond {
				sp := float64(sent-lastN) / dt.Seconds()
				lastT, lastN = time.Now(), sent
				sh.mu.Lock()
				u.Sent, u.Speed = sent, sp
				cancelled := u.State == "failed"
				sh.mu.Unlock()
				if cancelled {
					finish("failed", "отменено")
					return
				}
			}
		}
		if rerr != nil {
			break
		}
	}
	if sent < u.Size {
		finish("failed", "ошибка чтения файла")
		failPeer()
		return
	}
	// пользователь сам закрывает соединение, когда всё получил
	_ = conn.SetReadDeadline(time.Now().Add(30 * time.Second))
	_, _ = io.Copy(io.Discard, conn)
	speed := 0
	if d := time.Since(start).Seconds(); d > 0.5 {
		speed = int(float64(sent-off) / d)
	}
	sh.mu.Lock()
	u.Sent, u.State, u.Speed = sent, "done", 0
	sh.sentAll += sent - off
	sh.doneAll++
	if speed > 0 {
		if sh.cfg.Speed == 0 {
			sh.cfg.Speed = speed
		} else {
			sh.cfg.Speed = (sh.cfg.Speed*3 + speed) / 4
		}
		saveJSON("soulseek_share.json", sh.cfg)
	}
	avg := sh.cfg.Speed
	sh.mu.Unlock()
	finish("done", "")
	if avg > 0 {
		var b wbuf
		b.u32(uint32(avg))
		_ = slsk.sendServer(121, b.Bytes()) // SendUploadSpeed
	}
}

func (sh *slskShare) cancel(id string) {
	sh.mu.Lock()
	defer sh.mu.Unlock()
	for i, u := range sh.ups {
		if u.ID != id {
			continue
		}
		switch u.State {
		case "queued", "done", "failed":
			sh.ups = append(sh.ups[:i], sh.ups[i+1:]...)
		default:
			u.State, u.Error = "failed", "отменено"
			if u.conn != nil {
				u.conn.Close()
			}
		}
		return
	}
}

/* ---------- настройки и состояние для окна программы ---------- */

func (sh *slskShare) info() map[string]any {
	sh.mu.Lock()
	defer sh.mu.Unlock()
	folders := []map[string]any{}
	for _, r := range sh.roots {
		folders = append(folders, map[string]any{"dir": r.dir, "name": r.name, "shared": r.shared, "files": r.files})
	}
	ups := make([]SlskUpload, 0, len(sh.ups))
	for i := len(sh.ups) - 1; i >= 0; i-- {
		ups = append(ups, *sh.ups[i])
	}
	return map[string]any{"enabled": sh.cfg.Enabled, "slots": sh.cfg.Slots, "limit_kb": sh.cfg.LimitKB, "per_user": sh.cfg.PerUser,
		"files": len(sh.files), "dirs": len(sh.dirList), "folders": folders, "parent": sh.parent != nil,
		"searches": atomic.LoadInt64(&sh.searches), "answered": atomic.LoadInt64(&sh.answered),
		"active": sh.active, "queued": sh.queuedLocked(), "sent_total": sh.sentAll, "done_total": sh.doneAll, "uploads": ups}
}

func (sh *slskShare) configure(body io.Reader) error {
	var c struct {
		Enabled *bool
		Slots   *int
		LimitKB *int `json:"limit_kb"`
		Dir     string
		Shared  *bool
	}
	if json.NewDecoder(body).Decode(&c) != nil {
		return errors.New("неверный запрос")
	}
	sh.mu.Lock()
	if c.Enabled != nil {
		sh.cfg.Enabled = *c.Enabled
	}
	if c.Slots != nil {
		sh.cfg.Slots = min(max(*c.Slots, 1), 20)
	}
	if c.LimitKB != nil {
		sh.cfg.LimitKB = max(*c.LimitKB, 0)
	}
	if c.Dir != "" && c.Shared != nil {
		ex := []string{}
		for _, x := range sh.cfg.Exclude {
			if !sameDir(x, c.Dir) {
				ex = append(ex, x)
			}
		}
		if !*c.Shared {
			ex = append(ex, c.Dir)
		}
		sh.cfg.Exclude = ex
	}
	sh.ver++
	saveJSON("soulseek_share.json", sh.cfg)
	off := !sh.cfg.Enabled
	if off { // раздачу выключили: очередь больше не нужна
		out := sh.ups[:0]
		for _, u := range sh.ups {
			if u.State != "queued" {
				out = append(out, u)
			}
		}
		sh.ups = out
	}
	sh.mu.Unlock()
	sh.rebuild(true)
	sh.kick()
	return nil
}

func (sh *slskShare) handle(w http.ResponseWriter, r *http.Request, p string) {
	post := r.Method == http.MethodPost
	switch {
	case p == "" && !post:
		writeJSON(w, 200, sh.info())
	case p == "" && post:
		if !isLocal(r) {
			writeJSON(w, 403, map[string]string{"error": "настраивать раздачу можно только на самом ПК"})
			return
		}
		if err := sh.configure(r.Body); err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, sh.info())
	case post && strings.HasPrefix(p, "/cancel/"):
		sh.cancel(strings.TrimPrefix(p, "/cancel/"))
		writeJSON(w, 200, map[string]bool{"ok": true})
	case post && p == "/clear":
		sh.mu.Lock()
		out := sh.ups[:0]
		for _, u := range sh.ups {
			if u.State != "done" && u.State != "failed" {
				out = append(out, u)
			}
		}
		sh.ups = out
		sh.mu.Unlock()
		writeJSON(w, 200, map[string]bool{"ok": true})
	default:
		writeJSON(w, 404, map[string]string{"error": "не найдено"})
	}
}
