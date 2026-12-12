// Доступ с телефона вне дома: сопряжение по коду с экрана ПК и ключ на каждый запрос.
//
// Как это устроено:
//   - На ПК в настройках жмут «Подключить телефон» — появляется код из 6 цифр (живёт 5 минут).
//   - Телефон отправляет код на POST /api/pair и получает свой ключ (64 hex-символа).
//   - Дальше телефон ходит по адресам вида http://ПК:8090/k/<ключ>/api/tracks — ключ входит в
//     адрес, поэтому он сам попадает и в fetch, и в <img>, и в поток для MediaPlayer.
//   - На ПК хранится только SHA-256 ключа (remote.json). Телефон можно отвязать в настройках.
//
// Кого пускаем без ключа: только сам ПК (127.0.0.1, без заголовков прокси, с правильными Host
// и Origin — чтобы чужой сайт в браузере не мог дёргать плеер) и, пока не привязан ни один
// телефон, устройства из домашней сети (как было раньше). Напрямую из интернета (белый IP,
// проброс порта) не пускаем вообще: это без шифрования. Снаружи — через Tailscale/ZeroTier
// (их адреса 100.64.0.0/10 или частные) или через туннель с HTTPS, который приходит на 127.0.0.1.
package main

import (
	"compress/gzip"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math/big"
	"net"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/skip2/go-qrcode"
)

type remoteDevice struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Hash  string `json:"hash"` // sha256(ключ), сам ключ не храним
	Added int64  `json:"added"`
	Last  int64  `json:"last"`
	IP    string `json:"ip,omitempty"`
}

type remoteState struct {
	Devices []*remoteDevice `json:"devices"`
	Ext     []string        `json:"ext,omitempty"`     // свои внешние адреса (например, https-туннель)
	WanOff  bool            `json:"wan_off,omitempty"` // доступ из интернета выключен
	TunOff  bool            `json:"tun_off,omitempty"` // туннель Cloudflare выключен (tunnel.go)
	Port    int             `json:"port,omitempty"`    // внешний порт на роутере
	RV      string          `json:"rv,omitempty"`      // секрет канала, через который телефон узнаёт адрес ПК
}

var (
	remMu     sync.Mutex
	rem       remoteState
	pairCode  string
	pairExp   time.Time
	pairFails int
	remSaved  time.Time
)

const (
	pairTTL      = 5 * time.Minute
	pairMaxFails = 5
)

type ctxKey int

const devCtx ctxKey = 1

func loadRemote() {
	loadJSON("remote.json", &rem)
}

func saveRemoteLocked() {
	saveJSON("remote.json", rem)
	remSaved = time.Now()
}

func keyHash(key string) string {
	h := sha256.Sum256([]byte(key))
	return hex.EncodeToString(h[:])
}

func randHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// Телефон, который пришёл с этим запросом (через /k/<ключ>/…), или nil.
func reqDevice(r *http.Request) *remoteDevice {
	d, _ := r.Context().Value(devCtx).(*remoteDevice)
	return d
}

func clientIP(r *http.Request) net.IP {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	return net.ParseIP(host)
}

var cgnat = &net.IPNet{IP: net.IPv4(100, 64, 0, 0), Mask: net.CIDRMask(10, 32)}

// Адрес из оверлейной сети Tailscale (100.64.0.0/10).
func isOverlay(ip net.IP) bool { return ip != nil && cgnat.Contains(ip) }

// Запрос пришёл через прокси/туннель на этом же ПК.
func proxied(r *http.Request) bool {
	for _, h := range []string{"X-Forwarded-For", "Forwarded", "X-Real-Ip", "Cf-Connecting-Ip", "Tailscale-User-Login", "X-Forwarded-Host"} {
		if r.Header.Get(h) != "" {
			return true
		}
	}
	return false
}

func localHostName(h string) bool {
	if hh, _, err := net.SplitHostPort(h); err == nil {
		h = hh
	}
	h = strings.Trim(strings.ToLower(h), "[]")
	return h == "" || h == "localhost" || h == "127.0.0.1" || h == "::1"
}

// Запрос сделан на самом ПК: окно плеера, мини-плеер, второй запуск программы.
func trueLocal(r *http.Request) bool {
	ip := clientIP(r)
	if ip == nil || !ip.IsLoopback() || proxied(r) || !localHostName(r.Host) {
		return false
	}
	if o := r.Header.Get("Origin"); o != "" {
		// страница чужого сайта в браузере может слать запросы на localhost — их не пускаем
		h := strings.TrimPrefix(strings.TrimPrefix(o, "http://"), "https://")
		if h == o || !localHostName(h) {
			return false
		}
	}
	return true
}

// Пускать ли запрос и под каким устройством. Возвращает новый запрос (без /k/<ключ> в пути).
func gate(w http.ResponseWriter, r *http.Request) (*http.Request, bool) {
	ip := clientIP(r)
	direct := ip != nil && !ip.IsLoopback() && !ip.IsPrivate() && !isOverlay(ip) && !ip.IsLinkLocalUnicast()
	if r.TLS != nil {
		direct = false // HTTPS-порт: шифрование есть, но пускаем только по ключу
	}
	deny := func(code int, msg string) (*http.Request, bool) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		writeJSON(w, code, map[string]any{"error": msg, "auth": true})
		return r, false
	}
	if direct {
		return deny(403, "прямой доступ из интернета закрыт: подключайся через Tailscale")
	}
	p := r.URL.Path
	if strings.HasPrefix(p, "/k/") {
		key, rest, _ := strings.Cut(strings.TrimPrefix(p, "/k/"), "/")
		d := deviceByKey(key, r)
		if d == nil {
			return deny(401, "ключ не подошёл: подключи телефон заново")
		}
		r2 := r.Clone(context.WithValue(r.Context(), devCtx, d))
		r2.URL.Path = "/" + rest
		r2.URL.RawPath = ""
		return r2, true
	}
	if r.Method == http.MethodOptions || p == "/api/pair" || p == "/api/hello" {
		return r, true
	}
	if r.TLS == nil && trueLocal(r) {
		return r, true
	}
	if r.TLS == nil && ip != nil && ip.IsPrivate() && !proxied(r) && devicesCount() == 0 {
		return r, true // как раньше: дома, пока ни один телефон не привязан
	}
	return deny(401, "нужен ключ: подключи телефон к ПК")
}

func devicesCount() int {
	remMu.Lock()
	defer remMu.Unlock()
	return len(rem.Devices)
}

func deviceByKey(key string, r *http.Request) *remoteDevice {
	if len(key) != 64 {
		return nil
	}
	h := []byte(keyHash(key))
	remMu.Lock()
	defer remMu.Unlock()
	var found *remoteDevice
	for _, d := range rem.Devices {
		if subtle.ConstantTimeCompare(h, []byte(d.Hash)) == 1 {
			found = d
		}
	}
	if found != nil {
		now := time.Now()
		ip := ""
		if c := clientIP(r); c != nil {
			ip = c.String()
		}
		changed := found.IP != ip
		found.Last, found.IP = now.Unix(), ip
		if changed || now.Sub(remSaved) > time.Minute {
			saveRemoteLocked()
		}
	}
	return found
}

// Адреса оверлейной сети этого ПК (Tailscale).
func overlayAddrs() []string {
	var out []string
	ifaces, _ := net.Interfaces()
	for _, ifc := range ifaces {
		if ifc.Flags&net.FlagUp == 0 || ifc.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := ifc.Addrs()
		for _, a := range addrs {
			if ipn, ok := a.(*net.IPNet); ok {
				if ip := ipn.IP.To4(); ip != nil && isOverlay(ip) {
					out = append(out, fmt.Sprintf("http://%s:%d", ip, httpPort))
				}
			}
		}
	}
	return out
}

// Все адреса, по которым телефон может найти ПК: сначала домашние, потом внешние.
func phoneAddrs() map[string][]string {
	remMu.Lock()
	ext := append([]string(nil), rem.Ext...)
	remMu.Unlock()
	remote := append(append([]string{}, overlayAddrs()...), ext...)
	if a := wanGet().Addr; a != "" {
		remote = append(remote, a)
	}
	if t := tunnelGet(); t.State == "ok" && t.URL != "" {
		remote = append(remote, t.URL)
	}
	return map[string][]string{"lan": append([]string{}, lanAddrs()...), "remote": remote}
}

func newPairCode() string {
	n, _ := rand.Int(rand.Reader, big.NewInt(1000000))
	return fmt.Sprintf("%06d", n.Int64())
}

func cleanName(s string) string {
	s = strings.TrimSpace(s)
	if r := []rune(s); len(r) > 40 {
		s = string(r[:40])
	}
	if s == "" {
		s = "Телефон"
	}
	return s
}

// Нормализует внешний адрес: только http(s)://хост[:порт], без пути.
func cleanExt(s string) string {
	s = strings.TrimRight(strings.TrimSpace(s), "/")
	if s == "" {
		return ""
	}
	if !strings.HasPrefix(s, "http://") && !strings.HasPrefix(s, "https://") {
		s = "https://" + s
	}
	scheme, rest, _ := strings.Cut(s, "://")
	if rest == "" || strings.ContainsAny(rest, "/?#@ ") {
		return ""
	}
	return scheme + "://" + rest
}

// /api/pair, /api/hello, /api/remote.
func remoteHandler(w http.ResponseWriter, r *http.Request) bool {
	p := r.URL.Path
	switch {
	case p == "/api/hello":
		// телефон проверяет, что по адресу отвечает именно наша программа
		writeJSON(w, 200, map[string]any{"app": "mymusic", "paired": reqDevice(r) != nil, "need_key": devicesCount() > 0})
	case p == "/api/pair" && r.Method == http.MethodPost:
		var b struct {
			Code string `json:"code"`
			Name string `json:"name"`
		}
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&b)
		code := strings.Map(func(c rune) rune {
			if c >= '0' && c <= '9' {
				return c
			}
			return -1
		}, b.Code)
		remMu.Lock()
		if pairCode == "" || time.Now().After(pairExp) {
			pairCode = ""
			remMu.Unlock()
			writeJSON(w, 400, map[string]string{"error": "код не действует: на ПК нажми «Подключить телефон» ещё раз"})
			return true
		}
		if subtle.ConstantTimeCompare([]byte(code), []byte(pairCode)) != 1 {
			pairFails++
			left := pairMaxFails - pairFails
			if left <= 0 {
				pairCode = ""
			}
			remMu.Unlock()
			time.Sleep(700 * time.Millisecond) // против перебора
			msg := "неверный код"
			if left <= 0 {
				msg = "слишком много попыток: на ПК нажми «Подключить телефон» ещё раз"
			}
			writeJSON(w, 403, map[string]string{"error": msg})
			return true
		}
		key := randHex(32)
		d := &remoteDevice{ID: randHex(4), Name: cleanName(b.Name), Hash: keyHash(key), Added: time.Now().Unix(), Last: time.Now().Unix()}
		if ip := clientIP(r); ip != nil {
			d.IP = ip.String()
		}
		rem.Devices = append(rem.Devices, d)
		pairCode, pairFails = "", 0
		saveRemoteLocked()
		remMu.Unlock()
		kickWAN()
		kickTunnel()
		a := phoneAddrs()
		writeJSON(w, 200, map[string]any{"ok": true, "key": key, "id": d.ID, "lan": a["lan"], "remote": a["remote"],
			"pin": tlsPin, "rv": rvSecret(), "rv_base": rvBase(), "rv_topic": rvTopic(rvSecret()), "tls_port": tlsPort})
	case p == "/api/remote/qr":
		// QR для камеры телефона: код, адреса ПК и отпечаток сертификата
		remMu.Lock()
		code := ""
		if pairCode != "" && time.Now().Before(pairExp) {
			code = pairCode
		}
		remMu.Unlock()
		if !isLocal(r) || code == "" {
			http.NotFound(w, r)
			return true
		}
		png, err := qrcode.Encode(pairLink(code), qrcode.Low, 512)
		if err != nil {
			http.Error(w, err.Error(), 500)
			return true
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(png)
	case p == "/api/remote":
		if !isLocal(r) {
			// телефону — только его собственный статус и свежие адреса ПК
			if d := reqDevice(r); d != nil && r.Method == http.MethodGet {
				a := phoneAddrs()
				writeJSON(w, 200, map[string]any{"id": d.ID, "name": d.Name, "lan": a["lan"], "remote": a["remote"],
					"pin": tlsPin, "transcode": ffmpegPath() != ""})
				return true
			}
			writeJSON(w, 403, map[string]string{"error": "настраивается в программе на ПК"})
			return true
		}
		if r.Method == http.MethodPost {
			var b struct {
				Pair   bool     `json:"pair"`
				Wan    *bool    `json:"wan"`
				Tunnel *bool    `json:"tunnel"`
				Cancel bool     `json:"cancel"`
				Revoke string   `json:"revoke"`
				Ext    []string `json:"ext"`
				SetExt bool     `json:"set_ext"`
				FFmpeg string   `json:"ffmpeg"`
			}
			if json.NewDecoder(r.Body).Decode(&b) != nil {
				writeJSON(w, 400, map[string]string{"error": "неверный запрос"})
				return true
			}
			remMu.Lock()
			switch {
			case b.Wan != nil:
				rem.WanOff = !*b.Wan
				saveRemoteLocked()
			case b.Tunnel != nil:
				rem.TunOff = !*b.Tunnel
				saveRemoteLocked()
			case b.Pair:
				pairCode, pairExp, pairFails = newPairCode(), time.Now().Add(pairTTL), 0
			case b.Cancel:
				pairCode = ""
			case b.Revoke != "":
				out := rem.Devices[:0]
				for _, d := range rem.Devices {
					if d.ID != b.Revoke {
						out = append(out, d)
					}
				}
				rem.Devices = out
				saveRemoteLocked()
			case b.SetExt:
				rem.Ext = nil
				for _, e := range b.Ext {
					if e = cleanExt(e); e != "" {
						rem.Ext = append(rem.Ext, e)
					}
				}
				saveRemoteLocked()
			}
			remMu.Unlock()
			if b.Wan != nil || b.Revoke != "" || b.Tunnel != nil {
				kickWAN()
				kickTunnel()
			}
			if b.FFmpeg == "install" {
				ffmpegInstall()
			}
		}
		remMu.Lock()
		devs := make([]remoteDevice, 0, len(rem.Devices))
		for _, d := range rem.Devices {
			c := *d
			c.Hash = ""
			devs = append(devs, c)
		}
		sort.Slice(devs, func(i, j int) bool { return devs[i].Added < devs[j].Added })
		var pair map[string]any
		if pairCode != "" && time.Now().Before(pairExp) {
			pair = map[string]any{"code": pairCode, "left": int(time.Until(pairExp).Seconds())}
		}
		ext := append([]string{}, rem.Ext...)
		wanOn, tunOn := !rem.WanOff, !rem.TunOff
		remMu.Unlock()
		ff, ffBusy, ffErr := ffmpegStatus()
		writeJSON(w, 200, map[string]any{"devices": devs, "pair": pair, "lan": append([]string{}, lanAddrs()...), "overlay": append([]string{}, overlayAddrs()...),
			"ext": ext, "wan_on": wanOn, "wan": wanGet(), "tun_on": tunOn, "tunnel": tunnelGet(), "pin": tlsPin, "ffmpeg": ff != "", "ffmpeg_busy": ffBusy, "ffmpeg_err": ffErr, "can_install": canInstallFFmpeg})
	default:
		return false
	}
	return true
}

// Точка входа HTTP-сервера: проверка доступа, затем обычный обработчик.
func serveHTTP(w http.ResponseWriter, r *http.Request) {
	r, ok := gate(w, r)
	if !ok {
		return
	}
	handler(w, r)
}

// Ссылка для QR: mymusic://pair?c=код&l=домашние адреса&r=внешние&p=отпечаток сертификата.
func pairLink(code string) string {
	a := phoneAddrs()
	strip := func(xs []string) string {
		out := make([]string, 0, len(xs))
		for _, x := range xs {
			out = append(out, strings.TrimPrefix(x, "http://"))
		}
		return strings.Join(out, ",")
	}
	v := url.Values{}
	v.Set("c", code)
	v.Set("l", strip(a["lan"]))
	if len(a["remote"]) > 0 {
		v.Set("r", strings.Join(a["remote"], ","))
	}
	if tlsPin != "" {
		v.Set("p", tlsPin)
	}
	v.Set("t", strconv.Itoa(tlsPort))
	return "mymusic://pair?" + v.Encode()
}

// JSON со сжатием gzip, если клиент его понимает.
func writeJSONGz(w http.ResponseWriter, r *http.Request, v any) {
	if !strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
		writeJSON(w, 200, v)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Encoding", "gzip")
	w.Header().Set("Vary", "Accept-Encoding")
	gz := gzip.NewWriter(w)
	_ = json.NewEncoder(gz).Encode(v)
	_ = gz.Close()
}
