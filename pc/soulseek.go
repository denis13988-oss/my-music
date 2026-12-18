// Встроенный клиент сети Soulseek: вход на сервер, поиск музыки у других пользователей
// и загрузка найденных файлов в папку, которая сразу попадает в библиотеку.
// Протокол: https://nicotine-plus.org/doc/SLSKPROTOCOL.md
package main

import (
	"bufio"
	"bytes"
	"compress/zlib"
	"crypto/md5"
	"crypto/sha1"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/rand"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	slskMajorVersion = 177 // номер для самостоятельных клиентов, чтобы не выдавать себя за чужой
	slskMinorVersion = 131
	slskMaxResults   = 3000
	slskSearchLife   = 10 * time.Minute
)

var slskServerAddr = "server.slsknet.org:2416"

var audioExts = map[string]bool{
	".mp3": true, ".flac": true, ".m4a": true, ".aac": true, ".ogg": true, ".opus": true,
	".wav": true, ".wma": true, ".ape": true, ".wv": true, ".aiff": true, ".aif": true, ".alac": true,
}

type SlskConfig struct {
	Username string `json:"username"`
	Password string `json:"password"`
	Dir      string `json:"dir"`
	Port     int    `json:"port"`
}

type SlskResult struct {
	ID       string `json:"id"`
	User     string `json:"user"`
	Path     string `json:"path"`
	Name     string `json:"name"`
	Folder   string `json:"folder"`
	Ext      string `json:"ext"`
	Size     int64  `json:"size"`
	Bitrate  int    `json:"bitrate"`
	Duration int    `json:"duration"`
	Rate     int    `json:"rate"`
	Depth    int    `json:"depth"`
	Free     bool   `json:"free"`
	Speed    int    `json:"speed"`
	Queue    int    `json:"queue"`
	Locked   bool   `json:"locked"`
}

type slskSearch struct {
	token   uint32
	query   string
	started time.Time
	items   []SlskResult
	seen    map[string]bool
	users   map[string]bool
}

type SlskDownload struct {
	ID      string  `json:"id"`
	User    string  `json:"user"`
	Path    string  `json:"path"`
	Name    string  `json:"name"`
	Folder  string  `json:"folder"`
	Size    int64   `json:"size"`
	Got     int64   `json:"got"`
	State   string  `json:"state"` // connecting, queued, transfer, done, failed
	Place   int     `json:"place"`
	Error   string  `json:"error"`
	Speed   float64 `json:"speed"`
	Local   string  `json:"local"`
	Track   string  `json:"track"` // id трека в библиотеке, когда файл скачан
	Added   int64   `json:"added"`
	token   uint32
	started time.Time
}

type pendingConn struct {
	user, ctype string
	ch          chan net.Conn
}

type addrReply struct {
	ip   net.IP
	port int
}

type peerConn struct {
	user string
	c    net.Conn
	wmu  sync.Mutex
	done chan struct{} // закрывается, когда соединение оборвалось
}

func newPeerConn(user string, c net.Conn) *peerConn {
	return &peerConn{user: user, c: c, done: make(chan struct{})}
}

func (p *peerConn) send(code uint32, body []byte) error {
	p.wmu.Lock()
	defer p.wmu.Unlock()
	_ = p.c.SetWriteDeadline(time.Now().Add(20 * time.Second))
	return writeMsg(p.c, code, body)
}

type Slsk struct {
	mu        sync.Mutex
	cfg       SlskConfig
	state     string // off, connecting, online, error
	errText   string
	server    net.Conn
	wmu       sync.Mutex
	gen       int // меняется при каждом переподключении
	token     uint32
	searches  map[string]*slskSearch
	byToken   map[uint32]*slskSearch
	downloads map[string]*SlskDownload
	byXfer    map[string]*SlskDownload // ключ: пользователь + номер передачи
	dialing   map[string]chan struct{}
	pending   map[uint32]*pendingConn
	addrWait  map[string][]chan addrReply
	peers     map[string]*peerConn
	listener  net.Listener
	listenErr string
}

var slsk = &Slsk{
	state:     "off",
	searches:  map[string]*slskSearch{},
	byToken:   map[uint32]*slskSearch{},
	downloads: map[string]*SlskDownload{},
	byXfer:    map[string]*SlskDownload{},
	dialing:   map[string]chan struct{}{},
	pending:   map[uint32]*pendingConn{},
	addrWait:  map[string][]chan addrReply{},
	peers:     map[string]*peerConn{},
}

/* ---------- упаковка сообщений ---------- */

type wbuf struct{ bytes.Buffer }

func (b *wbuf) u8(v uint8)   { b.WriteByte(v) }
func (b *wbuf) u32(v uint32) { _ = binary.Write(b, binary.LittleEndian, v) }
func (b *wbuf) u64(v uint64) { _ = binary.Write(b, binary.LittleEndian, v) }
func (b *wbuf) str(s string) { b.u32(uint32(len(s))); b.WriteString(s) }
func (b *wbuf) boolean(v bool) {
	if v {
		b.u8(1)
	} else {
		b.u8(0)
	}
}

type rbuf struct {
	b   []byte
	err error
}

var errShort = errors.New("короткое сообщение")

func (r *rbuf) take(n int) []byte {
	if r.err != nil || n < 0 || len(r.b) < n {
		r.err = errShort
		return make([]byte, max(n, 0))
	}
	v := r.b[:n]
	r.b = r.b[n:]
	return v
}
func (r *rbuf) u8() uint8     { return r.take(1)[0] }
func (r *rbuf) u32() uint32   { return binary.LittleEndian.Uint32(r.take(4)) }
func (r *rbuf) u64() uint64   { return binary.LittleEndian.Uint64(r.take(8)) }
func (r *rbuf) boolean() bool { return r.u8() != 0 }
func (r *rbuf) str() string {
	n := r.u32()
	if r.err != nil || n > 1<<20 {
		r.err = errShort
		return ""
	}
	return string(r.take(int(n)))
}

// IP в протоколе передаётся как uint32, где первый октет адреса лежит в старшем байте.
func (r *rbuf) ip() net.IP {
	v := r.u32()
	return net.IPv4(byte(v>>24), byte(v>>16), byte(v>>8), byte(v))
}

func writeMsg(w io.Writer, code uint32, body []byte) error {
	var b wbuf
	b.u32(uint32(len(body) + 4))
	b.u32(code)
	b.Write(body)
	_, err := w.Write(b.Bytes())
	return err
}

func readMsg(r io.Reader, limit uint32) (uint32, []byte, error) {
	var hdr [8]byte
	if _, err := io.ReadFull(r, hdr[:]); err != nil {
		return 0, nil, err
	}
	n := binary.LittleEndian.Uint32(hdr[:4])
	if n < 4 || n > limit {
		return 0, nil, fmt.Errorf("неверная длина сообщения %d", n)
	}
	body := make([]byte, n-4)
	if _, err := io.ReadFull(r, body); err != nil {
		return 0, nil, err
	}
	return binary.LittleEndian.Uint32(hdr[4:]), body, nil
}

// Init-сообщения соединений между пользователями: длина + код в один байт.
func writeInit(w io.Writer, code uint8, body []byte) error {
	var b wbuf
	b.u32(uint32(len(body) + 1))
	b.u8(code)
	b.Write(body)
	_, err := w.Write(b.Bytes())
	return err
}

func readInit(r io.Reader) (uint8, []byte, error) {
	var hdr [5]byte
	if _, err := io.ReadFull(r, hdr[:]); err != nil {
		return 0, nil, err
	}
	n := binary.LittleEndian.Uint32(hdr[:4])
	if n < 1 || n > 4096 {
		return 0, nil, fmt.Errorf("неверное приветствие")
	}
	body := make([]byte, n-1)
	if _, err := io.ReadFull(r, body); err != nil {
		return 0, nil, err
	}
	return hdr[4], body, nil
}

/* ---------- настройки ---------- */

func slskDefaultDir() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, "Music", "Soulseek")
}

func (s *Slsk) load() {
	loadJSON("soulseek.json", &s.cfg)
	acctFill(&s.cfg) // настройки потерялись — берём последний рабочий вход (soulseek_acct.go)
	if s.cfg.Dir == "" {
		s.cfg.Dir = slskDefaultDir()
	}
	if s.cfg.Port == 0 {
		s.cfg.Port = 2234 + rand.Intn(400)
	}
}

func (s *Slsk) nextToken() uint32 {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.token++
	return s.token
}

func xferKey(user string, token uint32) string { return fmt.Sprintf("%s\x00%d", user, token) }

func slskID(user, path string) string {
	sum := sha1.Sum([]byte(user + "\x00" + path))
	return hex.EncodeToString(sum[:])[:12]
}

/* ---------- подключение к серверу ---------- */

func slskStart() {
	if a := os.Getenv("MYMUSIC_SLSK_SERVER"); a != "" { // для проверки на тестовом сервере
		slskServerAddr = a
	}
	slsk.load()
	slsk.token = uint32(rand.Intn(1 << 24))
	share.start() // раздача своей музыки (soulseek_share.go)
	go slsk.listen()
	go slsk.loop()
}

// Держит связь с сервером: подключается и после обрыва переподключается.
func (s *Slsk) loop() {
	for {
		s.mu.Lock()
		cfg := s.cfg
		gen := s.gen
		s.mu.Unlock()
		if cfg.Username == "" || cfg.Password == "" {
			s.setState("off", "")
			s.waitChange(gen, time.Hour)
			continue
		}
		err := s.session(cfg, gen)
		s.mu.Lock()
		changed := s.gen != gen
		s.mu.Unlock()
		if changed {
			continue
		}
		wait := 30 * time.Second
		if err != nil {
			msg := err.Error()
			if strings.HasPrefix(msg, "!") { // вход отклонён: ждём новых настроек
				s.setState("error", msg[1:])
				s.waitChange(gen, 24*time.Hour)
				continue
			}
			s.setState("error", msg)
		}
		s.waitChange(gen, wait)
	}
}

func (s *Slsk) waitChange(gen int, d time.Duration) {
	end := time.Now().Add(d)
	for time.Now().Before(end) {
		time.Sleep(300 * time.Millisecond)
		s.mu.Lock()
		g := s.gen
		s.mu.Unlock()
		if g != gen {
			return
		}
	}
}

func (s *Slsk) setState(st, e string) {
	s.mu.Lock()
	s.state, s.errText = st, e
	s.mu.Unlock()
}

func (s *Slsk) sendServer(code uint32, body []byte) error {
	s.mu.Lock()
	c := s.server
	s.mu.Unlock()
	if c == nil {
		return errors.New("нет связи с сервером Soulseek")
	}
	s.wmu.Lock()
	defer s.wmu.Unlock()
	_ = c.SetWriteDeadline(time.Now().Add(20 * time.Second))
	return writeMsg(c, code, body)
}

var loginReasons = map[string]string{
	"INVALIDPASS":     "неверный пароль или это имя уже занято другим человеком",
	"INVALIDUSERNAME": "такое имя пользователя недопустимо",
	"EMPTYPASSWORD":   "пустой пароль",
	"INVALIDVERSION":  "сервер не принял версию клиента",
	"SVRFULL":         "сервер переполнен, попробуйте позже",
	"SVRPRIVATE":      "сервер закрыт",
}

func (s *Slsk) session(cfg SlskConfig, gen int) error {
	s.setState("connecting", "")
	s.mu.Lock()
	addr := slskServerAddr
	s.mu.Unlock()
	c, err := net.DialTimeout("tcp", addr, 15*time.Second)
	if err != nil {
		return fmt.Errorf("не удалось связаться с сервером Soulseek")
	}
	defer c.Close()
	if tc, ok := c.(*net.TCPConn); ok {
		_ = tc.SetKeepAlive(true)
		_ = tc.SetKeepAlivePeriod(60 * time.Second)
	}
	var b wbuf
	sum := md5.Sum([]byte(cfg.Username + cfg.Password))
	b.str(cfg.Username)
	b.str(cfg.Password)
	b.u32(slskMajorVersion)
	b.str(hex.EncodeToString(sum[:]))
	b.u32(slskMinorVersion)
	if err := writeMsg(c, 1, b.Bytes()); err != nil {
		return fmt.Errorf("обрыв связи при входе")
	}
	_ = c.SetReadDeadline(time.Now().Add(30 * time.Second))
	br := bufio.NewReaderSize(c, 64<<10)
	for {
		code, body, err := readMsg(br, 64<<20)
		if err != nil {
			return fmt.Errorf("сервер не ответил на вход")
		}
		if code != 1 {
			continue
		}
		r := &rbuf{b: body}
		if !r.boolean() {
			reason := r.str()
			if t, ok := loginReasons[reason]; ok {
				reason = t
			}
			return fmt.Errorf("!Вход отклонён: %s", reason)
		}
		break
	}
	_ = c.SetReadDeadline(time.Time{})

	s.mu.Lock()
	if s.gen != gen {
		s.mu.Unlock()
		return nil
	}
	s.server = c
	s.state, s.errText = "online", ""
	go acctRemember(cfg.Username, cfg.Password) // запомнить рабочий вход
	port := s.cfg.Port
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		if s.server == c {
			s.server = nil
		}
		s.mu.Unlock()
	}()

	var p wbuf
	p.u32(uint32(port))
	_ = s.sendServer(2, p.Bytes()) // SetWaitPort
	var st wbuf
	st.u32(2)
	_ = s.sendServer(28, st.Bytes()) // SetStatus: в сети
	share.announce()                 // SharedFoldersFiles: сколько папок и файлов раздаём
	var ac wbuf
	ac.boolean(false)
	_ = s.sendServer(100, ac.Bytes()) // AcceptChildren: дальше поиски не пересылаем
	var np wbuf
	np.boolean(true)
	_ = s.sendServer(71, np.Bytes()) // HaveNoParent
	defer share.dropParent()

	go func() { // ServerPing раз в несколько минут, чтобы связь не засыпала
		for {
			time.Sleep(4 * time.Minute)
			s.mu.Lock()
			alive := s.server == c
			s.mu.Unlock()
			if !alive || s.sendServer(32, nil) != nil {
				return
			}
		}
	}()

	for {
		code, body, err := readMsg(br, 64<<20)
		if err != nil {
			s.mu.Lock()
			changed := s.gen != gen
			s.mu.Unlock()
			if changed {
				return nil
			}
			return fmt.Errorf("связь с сервером Soulseek прервалась, переподключаюсь")
		}
		r := &rbuf{b: body}
		switch code {
		case 3: // GetPeerAddress
			user := r.str()
			ip := r.ip()
			port := int(r.u32())
			s.mu.Lock()
			ws := s.addrWait[user]
			delete(s.addrWait, user)
			s.mu.Unlock()
			for _, ch := range ws {
				ch <- addrReply{ip, port}
			}
		case 18: // ConnectToPeer: пользователь просит подключиться к нему самим
			user := r.str()
			ctype := r.str()
			ip := r.ip()
			port := int(r.u32())
			token := r.u32()
			if r.err == nil {
				go s.pierce(user, ctype, ip, port, token)
			}
		case 102: // NetInfo: возможные «родители» в распределённой сети, через них идут чужие поиски
			share.onNetInfo(body)
		case 26: // FileSearch: чужой поиск напрямую от сервера
			user := r.str()
			token := r.u32()
			q := r.str()
			if r.err == nil {
				share.onSearch(user, token, q)
			}
		case 93: // EmbeddedMessage: поиск для ветки распределённой сети
			if r.u8() == 3 {
				r.u32()
				user := r.str()
				token := r.u32()
				q := r.str()
				if r.err == nil {
					share.onSearch(user, token, q)
				}
			}
		case 130: // ResetDistributed
			share.dropParent()
		case 1001: // CantConnectToPeer
			token := r.u32()
			s.mu.Lock()
			pc := s.pending[token]
			s.mu.Unlock()
			if pc != nil {
				select {
				case pc.ch <- nil:
				default:
				}
			}
		case 41: // Relogged
			s.mu.Lock()
			s.gen++
			s.server = nil
			s.mu.Unlock()
			return fmt.Errorf("!Под этим именем вошли с другого компьютера или из SoulseekQt. Используйте отдельный аккаунт или нажмите «Подключиться».")
		}
	}
}

// Подключение к пользователю по его просьбе (через сервер), когда он сам не может достучаться до нас.
func (s *Slsk) pierce(user, ctype string, ip net.IP, port int, token uint32) {
	c, err := net.DialTimeout("tcp", net.JoinHostPort(ip.String(), fmt.Sprint(port)), 10*time.Second)
	if err != nil {
		var b wbuf
		b.u32(token)
		b.str(user)
		_ = s.sendServer(1001, b.Bytes())
		return
	}
	var b wbuf
	b.u32(token)
	if writeInit(c, 0, b.Bytes()) != nil {
		c.Close()
		return
	}
	s.serveConn(c, user, ctype)
}

/* ---------- входящие соединения ---------- */

func (s *Slsk) listen() {
	s.mu.Lock()
	port := s.cfg.Port
	s.mu.Unlock()
	ln, err := net.Listen("tcp4", fmt.Sprintf(":%d", port))
	if err != nil {
		ln, err = net.Listen("tcp4", ":0")
		if err != nil {
			s.mu.Lock()
			s.listenErr = err.Error()
			s.mu.Unlock()
			return
		}
	}
	s.mu.Lock()
	s.listener = ln
	newPort := ln.Addr().(*net.TCPAddr).Port
	if newPort != s.cfg.Port {
		s.cfg.Port = newPort
		saveJSON("soulseek.json", s.cfg)
	}
	s.mu.Unlock()
	for {
		c, err := ln.Accept()
		if err != nil {
			return
		}
		go s.accept(c)
	}
}

func (s *Slsk) accept(c net.Conn) {
	_ = c.SetReadDeadline(time.Now().Add(30 * time.Second))
	code, body, err := readInit(c)
	if err != nil {
		c.Close()
		return
	}
	r := &rbuf{b: body}
	switch code {
	case 0: // PierceFireWall: ответ на наш запрос через сервер
		token := r.u32()
		s.mu.Lock()
		pc := s.pending[token]
		s.mu.Unlock()
		if pc == nil || r.err != nil {
			c.Close()
			return
		}
		select {
		case pc.ch <- c:
		default:
			c.Close()
		}
	case 1: // PeerInit: пользователь подключился к нам напрямую
		user := r.str()
		ctype := r.str()
		if r.err != nil {
			c.Close()
			return
		}
		s.serveConn(c, user, ctype)
	default:
		c.Close()
	}
}

func (s *Slsk) serveConn(c net.Conn, user, ctype string) {
	switch ctype {
	case "P":
		s.servePeer(newPeerConn(user, c))
	case "F":
		s.serveFile(c, user)
	default:
		c.Close()
	}
}

/* ---------- соединения с пользователями (P) ---------- */

// Возвращает соединение с пользователем: напрямую или через просьбу к серверу.
func (s *Slsk) peer(user string) (*peerConn, error) {
	for {
		s.mu.Lock()
		if p := s.peers[user]; p != nil {
			s.mu.Unlock()
			return p, nil
		}
		if wait := s.dialing[user]; wait != nil { // уже подключаемся к нему, ждём
			s.mu.Unlock()
			<-wait
			s.mu.Lock()
			p := s.peers[user]
			s.mu.Unlock()
			if p == nil {
				return nil, errors.New("пользователь недоступен")
			}
			return p, nil
		}
		done := make(chan struct{})
		s.dialing[user] = done
		s.mu.Unlock()
		c, err := s.connect(user, "P")
		var p *peerConn
		if err == nil {
			p = newPeerConn(user, c)
			s.mu.Lock()
			s.peers[user] = p
			s.mu.Unlock()
			go s.servePeer(p)
		}
		s.mu.Lock()
		delete(s.dialing, user)
		s.mu.Unlock()
		close(done)
		return p, err
	}
}

func (s *Slsk) connect(user, ctype string) (net.Conn, error) {
	token := s.nextToken()
	pc := &pendingConn{user: user, ctype: ctype, ch: make(chan net.Conn, 2)}
	addr := make(chan addrReply, 1)
	s.mu.Lock()
	s.pending[token] = pc
	s.addrWait[user] = append(s.addrWait[user], addr)
	me := s.cfg.Username
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		delete(s.pending, token)
		s.mu.Unlock()
	}()
	var b wbuf
	b.u32(token)
	b.str(user)
	b.str(ctype)
	if err := s.sendServer(18, b.Bytes()); err != nil {
		return nil, err
	}
	var a wbuf
	a.str(user)
	_ = s.sendServer(3, a.Bytes())

	direct := make(chan net.Conn, 1)
	go func() {
		select {
		case ar := <-addr:
			if ar.port == 0 || ar.ip.IsUnspecified() {
				direct <- nil
				return
			}
			c, err := net.DialTimeout("tcp", net.JoinHostPort(ar.ip.String(), fmt.Sprint(ar.port)), 8*time.Second)
			if err != nil {
				direct <- nil
				return
			}
			var b wbuf
			b.str(me)
			b.str(ctype)
			b.u32(0)
			if writeInit(c, 1, b.Bytes()) != nil {
				c.Close()
				direct <- nil
				return
			}
			direct <- c
		case <-time.After(20 * time.Second):
			direct <- nil
		}
	}()
	timeout := time.After(25 * time.Second)
	failed := 0
	for {
		select {
		case c := <-direct:
			if c != nil {
				return c, nil
			}
			failed++
		case c := <-pc.ch:
			if c != nil {
				go func() { // прямое соединение, если оно всё же установится, больше не нужно
					if d := <-direct; d != nil {
						d.Close()
					}
				}()
				return c, nil
			}
			failed++
		case <-timeout:
			return nil, errors.New("пользователь недоступен")
		}
		if failed >= 2 {
			return nil, errors.New("пользователь недоступен")
		}
	}
}

func (s *Slsk) servePeer(p *peerConn) {
	s.mu.Lock()
	s.peers[p.user] = p // новое соединение заменяет старое
	s.mu.Unlock()
	defer func() {
		p.c.Close()
		close(p.done)
		s.mu.Lock()
		if s.peers[p.user] == p {
			delete(s.peers, p.user)
		}
		s.mu.Unlock()
	}()
	br := bufio.NewReaderSize(p.c, 64<<10)
	for {
		_ = p.c.SetReadDeadline(time.Now().Add(3 * time.Minute))
		code, body, err := readMsg(br, 128<<20)
		if err != nil {
			return
		}
		r := &rbuf{b: body}
		switch code {
		case 9:
			s.onResults(body)
		case 40: // TransferRequest: пользователь готов отдать файл
			dir := r.u32()
			token := r.u32()
			path := r.str()
			var size int64 = -1
			if dir == 1 {
				size = int64(r.u64())
			}
			if r.err != nil {
				continue
			}
			s.onTransferRequest(p, dir, token, path, size)
		case 4: // GetShareFileList: список наших общих папок
			_ = p.send(5, share.sharedList())
		case 15: // UserInfoRequest
			_ = p.send(16, share.userInfo())
		case 36: // FolderContentsRequest
			token := r.u32()
			folder := r.str()
			if r.err == nil {
				_ = p.send(37, share.folderContents(token, folder))
			}
		case 41: // TransferResponse: ответ на наше предложение отдать файл
			token := r.u32()
			ok := r.boolean()
			reason := ""
			if !ok && len(r.b) >= 4 {
				reason = r.str()
			}
			if r.err == nil {
				share.onTransferResponse(p.user, token, ok, reason)
			}
		case 43: // QueueUpload: у нас просят файл из раздачи
			path := r.str()
			if r.err == nil {
				share.queueUpload(p, path)
			}
		case 51: // PlaceInQueueRequest
			path := r.str()
			if r.err == nil {
				var b wbuf
				b.str(path)
				b.u32(uint32(share.place(p.user, path)))
				_ = p.send(44, b.Bytes())
			}
		case 44: // PlaceInQueueResponse
			path := r.str()
			place := int(r.u32())
			s.update(p.user, path, func(d *SlskDownload) {
				if d.State == "queued" || d.State == "connecting" {
					d.State, d.Place = "queued", place
				}
			})
		case 46: // UploadFailed
			path := r.str()
			s.update(p.user, path, func(d *SlskDownload) {
				if d.State != "done" {
					d.State, d.Error = "failed", "передача прервалась"
				}
			})
		case 50: // UploadDenied
			path := r.str()
			reason := r.str()
			s.update(p.user, path, func(d *SlskDownload) {
				if d.State != "done" {
					d.State, d.Error = "failed", denyText(reason)
				}
			})
		}
	}
}

func denyText(r string) string {
	switch strings.TrimSuffix(r, ".") {
	case "File not shared", "Banned":
		return "файл недоступен"
	case "Too many files", "Too many megabytes":
		return "у пользователя очередь переполнена"
	case "Cancelled":
		return "отменено"
	case "Pending shutdown":
		return "пользователь выходит из сети"
	case "File read error":
		return "ошибка чтения файла у пользователя"
	}
	return r
}

func (s *Slsk) update(user, path string, f func(*SlskDownload)) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if d := s.downloads[slskID(user, path)]; d != nil {
		f(d)
	}
}

/* ---------- поиск ---------- */

func (s *Slsk) search(q string) (string, error) {
	q = strings.TrimSpace(q)
	if q == "" {
		return "", errors.New("пустой запрос")
	}
	s.mu.Lock()
	online := s.server != nil
	s.mu.Unlock()
	if !online {
		return "", errors.New(s.status()["error"].(string))
	}
	token := s.nextToken()
	var b wbuf
	b.u32(token)
	b.str(q)
	if err := s.sendServer(26, b.Bytes()); err != nil {
		return "", err
	}
	id := fmt.Sprint(token)
	sr := &slskSearch{token: token, query: q, started: time.Now(), seen: map[string]bool{}, users: map[string]bool{}}
	s.mu.Lock()
	for k, old := range s.searches { // старые поиски больше не нужны
		if time.Since(old.started) > slskSearchLife || len(s.searches) > 8 {
			delete(s.searches, k)
			delete(s.byToken, old.token)
		}
	}
	s.searches[id] = sr
	s.byToken[token] = sr
	s.mu.Unlock()
	return id, nil
}

func splitRemote(path string) (name, folder, ext string) {
	parts := strings.FieldsFunc(path, func(r rune) bool { return r == '\\' || r == '/' })
	if len(parts) == 0 {
		return path, "", ""
	}
	name = parts[len(parts)-1]
	dirs := parts[:len(parts)-1]
	if len(dirs) > 0 && strings.HasPrefix(dirs[0], "@@") {
		dirs = dirs[1:]
	}
	if len(dirs) > 2 {
		dirs = dirs[len(dirs)-2:]
	}
	return name, strings.Join(dirs, " / "), strings.ToLower(filepath.Ext(name))
}

func (s *Slsk) onResults(body []byte) {
	zr, err := zlib.NewReader(bytes.NewReader(body))
	if err != nil {
		return
	}
	data, err := io.ReadAll(io.LimitReader(zr, 64<<20))
	if err != nil && len(data) == 0 {
		return
	}
	r := &rbuf{b: data}
	user := r.str()
	token := r.u32()
	if r.err != nil {
		return
	}
	s.mu.Lock()
	sr := s.byToken[token]
	s.mu.Unlock()
	if sr == nil {
		return
	}
	type file struct {
		path  string
		size  int64
		attrs map[uint32]int
	}
	readFiles := func() []file {
		n := r.u32()
		if n > 100000 {
			r.err = errShort
			return nil
		}
		var out []file
		for i := uint32(0); i < n && r.err == nil; i++ {
			r.u8()
			f := file{path: r.str(), size: int64(r.u64())}
			r.str()
			na := r.u32()
			if na > 100 {
				r.err = errShort
				break
			}
			f.attrs = map[uint32]int{}
			for j := uint32(0); j < na && r.err == nil; j++ {
				k := r.u32()
				f.attrs[k] = int(r.u32())
			}
			out = append(out, f)
		}
		return out
	}
	files := readFiles()
	if r.err != nil {
		return
	}
	free := r.boolean()
	speed := int(r.u32())
	queue := int(r.u32())
	var locked []file
	if r.err == nil && len(r.b) >= 4 {
		r.u32()
		if len(r.b) >= 4 {
			locked = readFiles()
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	add := func(fs []file, isLocked bool) {
		for _, f := range fs {
			if len(sr.items) >= slskMaxResults {
				return
			}
			name, folder, ext := splitRemote(f.path)
			if !audioExts[ext] {
				continue
			}
			id := slskID(user, f.path)
			if sr.seen[id] {
				continue
			}
			sr.seen[id] = true
			sr.users[user] = true
			sr.items = append(sr.items, SlskResult{ID: id, User: user, Path: f.path, Name: name, Folder: folder,
				Ext: strings.TrimPrefix(ext, "."), Size: f.size, Bitrate: f.attrs[0], Duration: f.attrs[1],
				Rate: f.attrs[4], Depth: f.attrs[5], Free: free, Speed: speed, Queue: queue, Locked: isLocked})
		}
	}
	add(files, false)
	add(locked, true)
}

func (s *Slsk) results(id string, from int) map[string]any {
	s.mu.Lock()
	defer s.mu.Unlock()
	sr := s.searches[id]
	if sr == nil {
		return nil
	}
	if from < 0 || from > len(sr.items) {
		from = 0
	}
	items := append([]SlskResult{}, sr.items[from:]...)
	return map[string]any{"id": id, "query": sr.query, "total": len(sr.items), "from": from,
		"users": len(sr.users), "age": int(time.Since(sr.started).Seconds()), "items": items}
}

/* ---------- загрузка ---------- */

func (s *Slsk) download(user, path string, size int64) (*SlskDownload, error) {
	if user == "" || path == "" {
		return nil, errors.New("не указан файл")
	}
	id := slskID(user, path)
	name, folder, _ := splitRemote(path)
	s.mu.Lock()
	d := s.downloads[id]
	if d != nil && d.State != "failed" {
		c := *d
		s.mu.Unlock()
		return &c, nil
	}
	if d == nil {
		d = &SlskDownload{ID: id, User: user, Path: path, Name: name, Folder: folder, Size: size, Added: time.Now().Unix()}
		s.downloads[id] = d
	}
	d.State, d.Error, d.Got, d.Place, d.Speed = "connecting", "", 0, 0, 0
	c := *d
	s.mu.Unlock()
	go s.queue(id)
	return &c, nil
}

func (s *Slsk) queue(id string) {
	s.mu.Lock()
	d := s.downloads[id]
	if d == nil {
		s.mu.Unlock()
		return
	}
	user, path := d.User, d.Path
	s.mu.Unlock()
	fail := func(e string) {
		s.mu.Lock()
		if d.State == "connecting" || d.State == "queued" {
			d.State, d.Error = "failed", e
		}
		s.mu.Unlock()
	}
	// Соединение, открытое пользователем для результатов поиска, он может вскоре закрыть,
	// поэтому если оно оборвалось сразу после запроса, просим ещё раз по новому.
	for attempt := 0; attempt < 3; attempt++ {
		p, err := s.peer(user)
		if err != nil {
			fail(err.Error())
			return
		}
		var b wbuf
		b.str(path)
		if p.send(43, b.Bytes()) != nil { // QueueUpload
			<-p.done
			continue
		}
		s.mu.Lock()
		if d.State == "connecting" {
			d.State = "queued"
		}
		s.mu.Unlock()
		_ = p.send(51, b.Bytes()) // PlaceInQueueRequest
		select {
		case <-p.done:
			s.mu.Lock()
			answered := d.State != "queued" || d.Place > 0
			if !answered {
				d.State = "connecting"
			}
			s.mu.Unlock()
			if answered {
				return
			}
		case <-time.After(5 * time.Second):
			return
		}
	}
	fail("пользователь недоступен")
}

func (s *Slsk) onTransferRequest(p *peerConn, dir, token uint32, path string, size int64) {
	var b wbuf
	b.u32(token)
	if dir != 1 { // старый способ попросить у нас файл
		share.legacyRequest(p, token, path)
		return
	}
	s.mu.Lock()
	d := s.downloads[slskID(p.user, path)]
	ok := d != nil && (d.State == "queued" || d.State == "connecting" || d.State == "transfer")
	if ok {
		d.token = token
		if size > 0 {
			d.Size = size
		}
		d.State, d.Place, d.Error = "transfer", 0, ""
		d.started = time.Now()
		s.byXfer[xferKey(p.user, token)] = d
	}
	s.mu.Unlock()
	if !ok {
		b.boolean(false)
		b.str("Cancelled")
		_ = p.send(41, b.Bytes())
		return
	}
	b.boolean(true)
	_ = p.send(41, b.Bytes())
	// Если пользователь не сможет подключиться к нам за минуту, попробуем подключиться к нему сами.
	go func() {
		time.Sleep(60 * time.Second)
		s.mu.Lock()
		waiting := s.byXfer[xferKey(p.user, token)] == d && d.Got == 0 && d.State == "transfer"
		s.mu.Unlock()
		if !waiting {
			return
		}
		c, err := s.connect(p.user, "F")
		if err != nil {
			s.mu.Lock()
			if d.State == "transfer" && d.Got == 0 {
				d.State, d.Error = "failed", "не удалось установить соединение для передачи"
			}
			s.mu.Unlock()
			return
		}
		s.serveFile(c, p.user)
	}()
}

var badName = strings.NewReplacer(`<`, "_", `>`, "_", `:`, "_", `"`, "_", `/`, "_", `\`, "_", `|`, "_", `?`, "_", `*`, "_")

func safeName(s string) string {
	s = strings.TrimRight(strings.TrimSpace(badName.Replace(s)), ". ")
	if s == "" {
		s = "_"
	}
	return s
}

// Соединение передачи файла: пользователь шлёт номер передачи, мы отвечаем смещением и принимаем данные.
func (s *Slsk) serveFile(c net.Conn, user string) {
	defer c.Close()
	_ = c.SetReadDeadline(time.Now().Add(60 * time.Second))
	var tb [4]byte
	if _, err := io.ReadFull(c, tb[:]); err != nil {
		return
	}
	token := binary.LittleEndian.Uint32(tb[:])
	s.mu.Lock()
	d := s.byXfer[xferKey(user, token)]
	if d == nil {
		s.mu.Unlock()
		return
	}
	delete(s.byXfer, xferKey(user, token))
	dir := s.cfg.Dir
	size := d.Size
	sub := ""
	if parts := strings.Split(d.Folder, " / "); len(parts) > 0 {
		sub = safeName(parts[len(parts)-1])
	}
	name := safeName(d.Name)
	s.mu.Unlock()

	fail := func(e string) {
		s.mu.Lock()
		if d.State != "done" {
			d.State, d.Error = "failed", e
		}
		s.mu.Unlock()
	}
	folder := filepath.Join(dir, sub)
	if err := os.MkdirAll(folder, 0o755); err != nil {
		fail("не удалось создать папку для загрузок")
		return
	}
	part := filepath.Join(folder, name+".part")
	f, err := os.Create(part)
	if err != nil {
		fail("не удалось создать файл")
		return
	}
	var ob [8]byte // начинаем с нуля
	if _, err := c.Write(ob[:]); err != nil {
		f.Close()
		os.Remove(part)
		fail("передача прервалась")
		return
	}
	buf := make([]byte, 128<<10)
	var got int64
	lastT, lastN := time.Now(), int64(0)
	for size <= 0 || got < size {
		_ = c.SetReadDeadline(time.Now().Add(90 * time.Second))
		n, err := c.Read(buf)
		if n > 0 {
			if size > 0 && got+int64(n) > size {
				n = int(size - got)
			}
			if _, werr := f.Write(buf[:n]); werr != nil {
				f.Close()
				os.Remove(part)
				fail("не удалось записать файл (нет места?)")
				return
			}
			got += int64(n)
			if dt := time.Since(lastT); dt > 700*time.Millisecond {
				sp := float64(got-lastN) / dt.Seconds()
				lastT, lastN = time.Now(), got
				s.mu.Lock()
				d.Got, d.Speed = got, sp
				gone := s.downloads[d.ID] != d
				s.mu.Unlock()
				if gone { // загрузку отменили
					f.Close()
					os.Remove(part)
					return
				}
			}
		}
		if err != nil {
			break
		}
	}
	f.Close()
	if got == 0 || (size > 0 && got < size) {
		os.Remove(part)
		fail("передача прервалась")
		return
	}
	final := filepath.Join(folder, name)
	ext := filepath.Ext(name)
	for i := 1; ; i++ {
		if _, err := os.Stat(final); err != nil {
			break
		}
		final = filepath.Join(folder, fmt.Sprintf("%s (%d)%s", strings.TrimSuffix(name, ext), i, ext))
	}
	if err := os.Rename(part, final); err != nil {
		fail("не удалось сохранить файл")
		return
	}
	s.mu.Lock()
	sum := sha1.Sum([]byte(strings.ToLower(filepath.ToSlash(final))))
	d.Got, d.Size, d.State, d.Local, d.Speed = got, got, "done", final, 0
	d.Track = hex.EncodeToString(sum[:])[:12]
	s.mu.Unlock()
	_ = addMusicDir(dir) // папка загрузок всегда в библиотеке; заодно запускает обновление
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

func (s *Slsk) cancel(id string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	d := s.downloads[id]
	if d == nil {
		return
	}
	if d.token != 0 {
		delete(s.byXfer, xferKey(d.User, d.token))
	}
	delete(s.downloads, id)
}

func (s *Slsk) downloadList() []SlskDownload {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]SlskDownload, 0, len(s.downloads))
	for _, d := range s.downloads {
		out = append(out, *d)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Added != out[j].Added {
			return out[i].Added > out[j].Added
		}
		return out[i].Name < out[j].Name
	})
	return out
}

func (s *Slsk) status() map[string]any {
	s.mu.Lock()
	defer s.mu.Unlock()
	e := s.errText
	if s.state == "off" {
		e = "Soulseek не настроен: укажите имя и пароль в настройках на ПК."
	} else if s.state == "connecting" && e == "" {
		e = "Подключаюсь к Soulseek…"
	}
	return map[string]any{"state": s.state, "error": e, "username": s.cfg.Username, "dir": s.cfg.Dir,
		"port": s.cfg.Port, "has_password": s.cfg.Password != "", "can_pick": canPickFolder}
}

func (s *Slsk) configure(user, pass, dir string) error {
	user = strings.TrimSpace(user)
	dir = cleanDir(dir)
	s.mu.Lock()
	if dir == "" || dir == "." {
		dir = s.cfg.Dir
	}
	s.mu.Unlock()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return fmt.Errorf("не удалось создать папку %s", dir)
	}
	s.mu.Lock()
	if pass == "" && user == s.cfg.Username {
		pass = s.cfg.Password // пароль не меняли
	}
	s.cfg.Username, s.cfg.Password, s.cfg.Dir = user, pass, dir
	s.gen++
	if user != "" && pass != "" {
		s.state, s.errText = "connecting", ""
	}
	if s.server != nil {
		s.server.Close()
		s.server = nil
	}
	saveJSON("soulseek.json", s.cfg)
	s.mu.Unlock()
	if user != "" {
		_ = addMusicDir(dir)
	}
	return nil
}

func (s *Slsk) reconnect() {
	s.mu.Lock()
	s.gen++
	if s.server != nil {
		s.server.Close()
		s.server = nil
	}
	s.mu.Unlock()
}

/* ---------- HTTP ---------- */

func slskHandler(w http.ResponseWriter, r *http.Request) {
	p := strings.TrimPrefix(r.URL.Path, "/api/slsk/")
	post := r.Method == http.MethodPost
	switch {
	case p == "status":
		writeJSON(w, 200, slsk.status())
	case p == "share" || strings.HasPrefix(p, "share/"): // раздача (soulseek_share.go)
		share.handle(w, r, strings.TrimPrefix(p, "share"))
	case post && p == "config":
		if !isLocal(r) {
			writeJSON(w, 403, map[string]string{"error": "настраивать Soulseek можно только на самом ПК"})
			return
		}
		var c struct{ Username, Password, Dir string }
		if json.NewDecoder(r.Body).Decode(&c) != nil {
			writeJSON(w, 400, map[string]string{"error": "неверный запрос"})
			return
		}
		if err := slsk.configure(c.Username, c.Password, c.Dir); err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, slsk.status())
	case post && p == "pickdir": // системное окно выбора папки для загрузок
		if !isLocal(r) || !canPickFolder {
			writeJSON(w, 403, map[string]string{"error": "выбрать папку можно только в программе на ПК"})
			return
		}
		dir := pickFolder()
		if dir == "" {
			writeJSON(w, 200, map[string]any{"cancelled": true})
			return
		}
		slsk.mu.Lock()
		user := slsk.cfg.Username
		slsk.mu.Unlock()
		if user != "" { // аккаунт уже есть: сразу сохраняем новую папку
			if err := slsk.configure(user, "", dir); err != nil {
				writeJSON(w, 400, map[string]string{"error": err.Error()})
				return
			}
		}
		writeJSON(w, 200, map[string]any{"dir": cleanDir(dir), "saved": user != ""})
	case p == "account" || strings.HasPrefix(p, "account/"): // сохранённые аккаунты (soulseek_acct.go)
		acctHandle(w, r, strings.TrimPrefix(p, "account"))
	case post && p == "reconnect":
		slsk.reconnect()
		writeJSON(w, 200, map[string]bool{"ok": true})
	case post && p == "search":
		var q struct{ Q string }
		_ = json.NewDecoder(r.Body).Decode(&q)
		id, err := slsk.search(q.Q)
		if err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, map[string]string{"id": id})
	case r.Method == http.MethodGet && strings.HasPrefix(p, "search/"):
		from := 0
		fmt.Sscan(r.URL.Query().Get("from"), &from)
		res := slsk.results(strings.TrimPrefix(p, "search/"), from)
		if res == nil {
			writeJSON(w, 404, map[string]string{"error": "поиск устарел, повторите"})
			return
		}
		writeJSON(w, 200, res)
	case post && p == "download":
		var q struct {
			Files []struct {
				User, Path string
				Size       int64
			}
		}
		_ = json.NewDecoder(r.Body).Decode(&q)
		n := 0
		for _, f := range q.Files {
			if _, err := slsk.download(f.User, f.Path, f.Size); err == nil {
				n++
			}
		}
		writeJSON(w, 200, map[string]int{"added": n})
	case r.Method == http.MethodGet && p == "downloads":
		writeJSON(w, 200, slsk.downloadList())
	case post && strings.HasPrefix(p, "retry/"):
		id := strings.TrimPrefix(p, "retry/")
		slsk.mu.Lock()
		d := slsk.downloads[id]
		var user, path string
		var size int64
		if d != nil {
			user, path, size = d.User, d.Path, d.Size
		}
		slsk.mu.Unlock()
		if d != nil {
			_, _ = slsk.download(user, path, size)
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
	case post && strings.HasPrefix(p, "cancel/"):
		slsk.cancel(strings.TrimPrefix(p, "cancel/"))
		writeJSON(w, 200, map[string]bool{"ok": true})
	case post && p == "clear":
		slsk.mu.Lock()
		for k, d := range slsk.downloads {
			if d.State == "done" || d.State == "failed" {
				delete(slsk.downloads, k)
			}
		}
		slsk.mu.Unlock()
		writeJSON(w, 200, map[string]bool{"ok": true})
	default:
		writeJSON(w, 404, map[string]string{"error": "не найдено"})
	}
}
