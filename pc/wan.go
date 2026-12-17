// Доступ из интернета без установки чего-либо: HTTPS-порт со своим сертификатом,
// автоматическое открытие порта на роутере (UPnP) и передача текущего адреса телефону
// через бесплатный публичный канал ntfy.sh (содержимое зашифровано, канал знает только телефон).
//
// Порт на роутере открывается только когда привязан хотя бы один телефон и доступ не выключен.
// Без ключа через этот порт ничего не отдаётся (см. gate в remote.go).
package main

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/huin/goupnp/dcps/internetgateway2"
)

const tlsPort = 8093 // HTTPS внутри сети; снаружи порт выбирается на роутере

type wanStatus struct {
	State    string `json:"state"`               // checking | ok | cgnat | noupnp | off | nophone | error
	PublicIP string `json:"public_ip,omitempty"` // какой IP видит интернет
	RouterIP string `json:"router_ip,omitempty"` // внешний IP по данным роутера
	Port     int    `json:"port,omitempty"`      // внешний порт
	Addr     string `json:"addr,omitempty"`      // https://ip:порт для телефона
	Reach    *bool  `json:"reach,omitempty"`     // удалось ли зайти на себя снаружи
	Err      string `json:"err,omitempty"`
	RV       string `json:"rv,omitempty"` // когда адрес последний раз отправлен телефону
	Checked  int64  `json:"checked,omitempty"`
}

var (
	wanMu     sync.Mutex
	wan       = wanStatus{State: "checking"}
	wanKick   = make(chan struct{}, 1)
	tlsCert   tls.Certificate
	tlsPin    string // sha256 сертификата (hex) — телефон проверяет его вместо удостоверяющего центра
	rvLastMsg string
	rvLastAt  time.Time
)

func kickWAN() {
	select {
	case wanKick <- struct{}{}:
	default:
	}
}

func wanGet() wanStatus {
	wanMu.Lock()
	defer wanMu.Unlock()
	return wan
}

func wanSet(f func(*wanStatus)) {
	wanMu.Lock()
	f(&wan)
	wanMu.Unlock()
}

// Свой сертификат: создаётся один раз и хранится в папке программы.
func loadCert() error {
	path := filepath.Join(dataDir, "remote-tls.pem")
	if b, err := os.ReadFile(path); err == nil {
		if c, err := tls.X509KeyPair(b, b); err == nil {
			tlsCert = c
			sum := sha256.Sum256(c.Certificate[0])
			tlsPin = hex.EncodeToString(sum[:])
			return nil
		}
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return err
	}
	serial, _ := rand.Int(rand.Reader, big.NewInt(1<<62))
	tpl := &x509.Certificate{
		SerialNumber: serial,
		Subject:      pkix.Name{CommonName: "Supernova"},
		NotBefore:    time.Now().Add(-24 * time.Hour),
		NotAfter:     time.Now().AddDate(30, 0, 0),
		KeyUsage:     x509.KeyUsageDigitalSignature,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		DNSNames:     []string{"mymusic.local"},
	}
	der, err := x509.CreateCertificate(rand.Reader, tpl, tpl, &key.PublicKey, key)
	if err != nil {
		return err
	}
	kb, _ := x509.MarshalECPrivateKey(key)
	var buf bytes.Buffer
	_ = pem.Encode(&buf, &pem.Block{Type: "CERTIFICATE", Bytes: der})
	_ = pem.Encode(&buf, &pem.Block{Type: "EC PRIVATE KEY", Bytes: kb})
	_ = os.WriteFile(path, buf.Bytes(), 0o600)
	tlsCert, err = tls.X509KeyPair(buf.Bytes(), buf.Bytes())
	if err != nil {
		return err
	}
	sum := sha256.Sum256(der)
	tlsPin = hex.EncodeToString(sum[:])
	return nil
}

// HTTPS-сервер на tlsPort (тот же обработчик, что и обычный).
func startTLS() {
	go tunnelLoop() // туннель Cloudflare не зависит от HTTPS-порта (tunnel.go)
	if err := loadCert(); err != nil {
		wanSet(func(s *wanStatus) { s.State, s.Err = "error", "сертификат: "+err.Error() })
		return
	}
	ln, err := net.Listen("tcp4", fmt.Sprintf(":%d", tlsPort))
	if err != nil {
		wanSet(func(s *wanStatus) { s.State, s.Err = "error", "порт занят" })
		return
	}
	srv := &http.Server{Handler: http.HandlerFunc(serveHTTP), ReadHeaderTimeout: 20 * time.Second, IdleTimeout: 2 * time.Minute,
		TLSConfig: &tls.Config{Certificates: []tls.Certificate{tlsCert}, MinVersion: tls.VersionTLS12}}
	go func() { _ = srv.ServeTLS(ln, "", "") }()
	go wanLoop()
}

func wanEnabled() bool {
	remMu.Lock()
	defer remMu.Unlock()
	return !rem.WanOff && len(rem.Devices) > 0
}

// Каждые 20 минут (и сразу после привязки телефона): порт на роутере, внешний IP, адрес для телефона.
func wanLoop() {
	if os.Getenv("MYMUSIC_NO_NET") != "" {
		wanSet(func(s *wanStatus) { s.State = "off" })
		return
	}
	mapped := 0
	for {
		if !wanEnabled() {
			if mapped != 0 {
				upnpUnmap(mapped)
				mapped = 0
			}
			remMu.Lock()
			st := map[bool]string{true: "off", false: "nophone"}[rem.WanOff]
			remMu.Unlock()
			wanSet(func(s *wanStatus) { *s = wanStatus{State: st} })
		} else {
			mapped = wanCheck()
			rvPublishAll()
		}
		select {
		case <-wanKick:
		case <-time.After(20 * time.Minute):
		}
	}
}

// Один проход проверки. Возвращает открытый на роутере порт (0 — не открыт).
func wanCheck() int {
	wanSet(func(s *wanStatus) {
		if s.State != "ok" {
			s.State = "checking"
		}
	})
	pub := publicIP()
	routerIP, port, err := upnpMap()
	ns := wanStatus{PublicIP: pub, RouterIP: routerIP, Checked: time.Now().Unix()}
	switch {
	case err == errNoIGD:
		ns.State = "noupnp"
		// порт могли открыть на роутере руками: тогда он такой же, как внутренний
		if pub != "" && probeSelf(pub, tlsPort) {
			ns.State, ns.Port = "ok", tlsPort
		}
	case err != nil:
		ns.State, ns.Err = "error", err.Error()
	default:
		rip := net.ParseIP(routerIP)
		ns.Port = port
		if rip == nil || rip.IsPrivate() || isOverlay(rip) || (pub != "" && pub != routerIP) {
			ns.State = "cgnat" // роутер сам за NAT провайдера: снаружи до него не достучаться
		} else {
			ns.State = "ok"
			if pub == "" {
				pub = routerIP
				ns.PublicIP = pub
			}
		}
	}
	if ns.State == "ok" {
		ns.Addr = fmt.Sprintf("https://%s:%d", pub, ns.Port)
		r := probeSelf(pub, ns.Port)
		ns.Reach = &r
	}
	wanMu.Lock()
	ns.RV = wan.RV
	wan = ns
	wanMu.Unlock()
	if ns.State == "ok" || ns.State == "cgnat" {
		return port
	}
	return 0
}

var ipServices = []string{"https://api.ipify.org", "https://icanhazip.com", "https://ifconfig.me/ip"}

// Внешний IP, каким его видит интернет.
func publicIP() string {
	if v := os.Getenv("MYMUSIC_PUBIP"); v != "" {
		return v
	}
	cl := &http.Client{Timeout: 8 * time.Second}
	for _, u := range ipServices {
		resp, err := cl.Get(u)
		if err != nil {
			continue
		}
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 100))
		resp.Body.Close()
		if ip := net.ParseIP(strings.TrimSpace(string(b))); ip != nil && ip.To4() != nil {
			return ip.String()
		}
	}
	return ""
}

// Заходит на свой внешний адрес. Многие роутеры так умеют (hairpin); если нет — это не значит, что снаружи не работает.
func probeSelf(ip string, port int) bool {
	d := &net.Dialer{Timeout: 4 * time.Second}
	c, err := tls.DialWithDialer(d, "tcp4", net.JoinHostPort(ip, strconv.Itoa(port)), &tls.Config{InsecureSkipVerify: true}) //nolint:gosec // проверяем отпечаток ниже
	if err != nil {
		return false
	}
	defer c.Close()
	cs := c.ConnectionState()
	if len(cs.PeerCertificates) == 0 {
		return false
	}
	sum := sha256.Sum256(cs.PeerCertificates[0].Raw)
	return hex.EncodeToString(sum[:]) == tlsPin
}

/* ---------- UPnP ---------- */

var errNoIGD = errors.New("роутер не поддерживает UPnP или он выключен")

type igd interface {
	AddPortMappingCtx(ctx context.Context, NewRemoteHost string, NewExternalPort uint16, NewProtocol string, NewInternalPort uint16, NewInternalClient string, NewEnabled bool, NewPortMappingDescription string, NewLeaseDuration uint32) error
	DeletePortMappingCtx(ctx context.Context, NewRemoteHost string, NewExternalPort uint16, NewProtocol string) error
	GetExternalIPAddressCtx(ctx context.Context) (string, error)
}

type igdClient struct {
	igd
	host string // адрес роутера
}

func findIGD(ctx context.Context) []igdClient {
	var out []igdClient
	if c, _, err := internetgateway2.NewWANIPConnection2ClientsCtx(ctx); err == nil {
		for _, x := range c {
			out = append(out, igdClient{x, x.Location.Host})
		}
	}
	if c, _, err := internetgateway2.NewWANIPConnection1ClientsCtx(ctx); err == nil {
		for _, x := range c {
			out = append(out, igdClient{x, x.Location.Host})
		}
	}
	if c, _, err := internetgateway2.NewWANPPPConnection1ClientsCtx(ctx); err == nil {
		for _, x := range c {
			out = append(out, igdClient{x, x.Location.Host})
		}
	}
	return out
}

// IP этого ПК в той сети, где роутер.
func localIPFor(host string) string {
	h, _, err := net.SplitHostPort(host)
	if err != nil {
		h = host
	}
	c, err := net.Dial("udp4", net.JoinHostPort(h, "1900"))
	if err != nil {
		return ""
	}
	defer c.Close()
	return c.LocalAddr().(*net.UDPAddr).IP.String()
}

func extPort() int {
	remMu.Lock()
	defer remMu.Unlock()
	if rem.Port == 0 {
		n, _ := rand.Int(rand.Reader, big.NewInt(30000))
		rem.Port = 20000 + int(n.Int64())
		saveRemoteLocked()
	}
	return rem.Port
}

func upnpMap() (routerIP string, port int, err error) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	cls := findIGD(ctx)
	if len(cls) == 0 {
		return "", 0, errNoIGD
	}
	port = extPort()
	var last error
	for _, c := range cls {
		lip := localIPFor(c.host)
		if lip == "" {
			continue
		}
		for try := 0; try < 3; try++ {
			e := c.AddPortMappingCtx(ctx, "", uint16(port), "TCP", tlsPort, lip, true, "Supernova", 3600)
			if e != nil && strings.Contains(e.Error(), "725") { // роутер умеет только постоянные правила
				e = c.AddPortMappingCtx(ctx, "", uint16(port), "TCP", tlsPort, lip, true, "Supernova", 0)
			}
			if e == nil {
				ip, _ := c.GetExternalIPAddressCtx(ctx)
				return ip, port, nil
			}
			last = e
			if strings.Contains(e.Error(), "718") { // порт занят другим — берём другой
				remMu.Lock()
				rem.Port = 0
				remMu.Unlock()
				port = extPort()
				continue
			}
			break
		}
	}
	if last == nil {
		last = errNoIGD
	}
	return "", 0, fmt.Errorf("роутер не открыл порт: %v", last)
}

func upnpUnmap(port int) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	for _, c := range findIGD(ctx) {
		_ = c.DeletePortMappingCtx(ctx, "", uint16(port), "TCP")
	}
}

/* ---------- адрес для телефона через ntfy.sh ---------- */

func rvBase() string {
	if v := os.Getenv("MYMUSIC_RV"); v != "" {
		return strings.TrimRight(v, "/")
	}
	return "https://ntfy.sh"
}

// Общий секрет для канала адреса (один на ПК, телефон получает его при привязке).
func rvSecret() string {
	remMu.Lock()
	defer remMu.Unlock()
	if rem.RV == "" {
		rem.RV = randHex(32)
		saveRemoteLocked()
	}
	return rem.RV
}

func rvTopic(secret string) string {
	h := sha256.Sum256([]byte("mymusic-topic:" + secret))
	return "mm" + hex.EncodeToString(h[:12])
}

func rvSeal(secret string, plain []byte) string {
	k := sha256.Sum256([]byte("mymusic-key:" + secret))
	blk, _ := aes.NewCipher(k[:])
	g, _ := cipher.NewGCM(blk)
	nonce := make([]byte, g.NonceSize())
	_, _ = rand.Read(nonce)
	return base64.StdEncoding.EncodeToString(g.Seal(nonce, nonce, plain, nil))
}

func rvOpen(secret, msg string) ([]byte, error) {
	b, err := base64.StdEncoding.DecodeString(strings.TrimSpace(msg))
	if err != nil {
		return nil, err
	}
	k := sha256.Sum256([]byte("mymusic-key:" + secret))
	blk, _ := aes.NewCipher(k[:])
	g, _ := cipher.NewGCM(blk)
	if len(b) < g.NonceSize() {
		return nil, errors.New("short")
	}
	return g.Open(nil, b[:g.NonceSize()], b[g.NonceSize():], nil)
}

// Все внешние адреса ПК (UPnP и туннель) — телефону.
func rvPublishAll() {
	var addrs []string
	if w := wanGet(); w.State == "ok" && w.Addr != "" {
		addrs = append(addrs, w.Addr)
	}
	if t := tunnelGet(); t.State == "ok" && t.URL != "" {
		addrs = append(addrs, t.URL)
	}
	if len(addrs) == 0 {
		return
	}
	if t := rvPublish(addrs); t != "" {
		wanSet(func(s *wanStatus) { s.RV = t })
	}
}

// Отправляет адреса, если они сменились или с прошлой отправки прошло 6 часов. Возвращает время отправки.
func rvPublish(addrs []string) string {
	key := strings.Join(addrs, " ")
	if key == rvLastMsg && time.Since(rvLastAt) < 6*time.Hour {
		return ""
	}
	sec := rvSecret()
	body, _ := json.Marshal(map[string]any{"a": addrs, "pin": tlsPin, "t": time.Now().Unix()})
	req, _ := http.NewRequest("POST", rvBase()+"/"+url.PathEscape(rvTopic(sec)), strings.NewReader(rvSeal(sec, body)))
	req.Header.Set("Cache", "yes")
	resp, err := (&http.Client{Timeout: 10 * time.Second}).Do(req)
	if err != nil {
		return ""
	}
	resp.Body.Close()
	if resp.StatusCode/100 != 2 {
		return ""
	}
	rvLastMsg, rvLastAt = key, time.Now()
	return rvLastAt.Format("15:04")
}
