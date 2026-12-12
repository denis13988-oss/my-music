package main

import (
	"bytes"
	"crypto/tls"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func remoteReset(t *testing.T) {
	t.Helper()
	old := dataDir
	dataDir = t.TempDir()
	t.Cleanup(func() { dataDir = old })
	remMu.Lock()
	rem = remoteState{}
	pairCode, pairFails = "", 0
	remMu.Unlock()
}

func call(method, path, remote, host string, hdr map[string]string, body string, viaTLS bool) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	r.RemoteAddr = remote
	r.Host = host
	for k, v := range hdr {
		r.Header.Set(k, v)
	}
	if viaTLS {
		r.TLS = &tls.ConnectionState{}
	}
	w := httptest.NewRecorder()
	serveHTTP(w, r)
	return w
}

func TestGateLocal(t *testing.T) {
	remoteReset(t)
	if w := call("GET", "/api/remote", "127.0.0.1:1", "localhost:8090", nil, "", false); w.Code != 200 {
		t.Fatalf("сам ПК должен иметь доступ: %d %s", w.Code, w.Body)
	}
	// чужой сайт в браузере на этом ПК
	if w := call("POST", "/api/remote", "127.0.0.1:1", "localhost:8090", map[string]string{"Origin": "https://evil.example"}, `{"pair":true}`, false); w.Code == 200 {
		t.Fatal("запрос с чужого сайта не должен считаться локальным")
	}
	// DNS rebinding: Host — чужой домен
	if w := call("GET", "/api/remote", "127.0.0.1:1", "evil.example:8090", nil, "", false); w.Code == 200 {
		t.Fatal("чужой Host не должен считаться локальным")
	}
	// туннель на этом же ПК (cloudflared и т.п.)
	if w := call("GET", "/api/tracks", "127.0.0.1:1", "localhost:8090", map[string]string{"X-Forwarded-For": "8.8.8.8"}, "", false); w.Code != 401 {
		t.Fatalf("запрос через прокси без ключа: %d", w.Code)
	}
}

func TestGateLanAndPairing(t *testing.T) {
	remoteReset(t)
	lan := "192.168.1.50:4000"
	if w := call("GET", "/api/tracks", lan, "192.168.1.2:8090", nil, "", false); w.Code != 200 {
		t.Fatalf("пока телефонов нет, дома пускаем как раньше: %d", w.Code)
	}
	if w := call("GET", "/api/tracks", "8.8.8.8:4000", "1.2.3.4:8090", nil, "", false); w.Code != 403 {
		t.Fatalf("напрямую из интернета без HTTPS — нельзя: %d", w.Code)
	}
	// код ещё не создан
	if w := call("POST", "/api/pair", lan, "x", nil, `{"code":"123456"}`, false); w.Code != 400 {
		t.Fatalf("без кода на ПК: %d", w.Code)
	}
	w := call("POST", "/api/remote", "127.0.0.1:1", "localhost:8090", nil, `{"pair":true}`, false)
	var st struct {
		Pair struct{ Code string } `json:"pair"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &st)
	if len(st.Pair.Code) != 6 {
		t.Fatalf("нет кода: %s", w.Body)
	}
	if w := call("GET", "/api/remote/qr", "127.0.0.1:1", "localhost:8090", nil, "", false); w.Code != 200 || !bytes.HasPrefix(w.Body.Bytes(), []byte("\x89PNG")) {
		t.Fatalf("QR: %d", w.Code)
	}
	if w := call("POST", "/api/pair", lan, "x", nil, `{"code":"000000x"}`, false); w.Code != 403 && st.Pair.Code != "000000" {
		t.Fatalf("неверный код: %d", w.Code)
	}
	w = call("POST", "/api/pair", lan, "x", nil, `{"code":"`+st.Pair.Code+`","name":"Pixel"}`, false)
	var pr struct {
		Key, Pin, Rv string
	}
	_ = json.Unmarshal(w.Body.Bytes(), &pr)
	if w.Code != 200 || len(pr.Key) != 64 || pr.Rv == "" {
		t.Fatalf("сопряжение: %d %s", w.Code, w.Body)
	}
	// код одноразовый
	if w := call("POST", "/api/pair", lan, "x", nil, `{"code":"`+st.Pair.Code+`"}`, false); w.Code == 200 {
		t.Fatal("код сработал второй раз")
	}
	// теперь дома без ключа — нельзя
	if w := call("GET", "/api/tracks", lan, "x", nil, "", false); w.Code != 401 {
		t.Fatalf("после привязки без ключа: %d", w.Code)
	}
	if w := call("GET", "/k/"+pr.Key+"/api/tracks", lan, "x", nil, "", false); w.Code != 200 {
		t.Fatalf("с ключом дома: %d", w.Code)
	}
	if w := call("GET", "/k/"+strings.Repeat("0", 64)+"/api/tracks", lan, "x", nil, "", false); w.Code != 401 {
		t.Fatalf("чужой ключ: %d", w.Code)
	}
	// из интернета по HTTPS с ключом — можно, без ключа — нет
	if w := call("GET", "/k/"+pr.Key+"/api/tracks", "8.8.8.8:1", "1.2.3.4:20000", nil, "", true); w.Code != 200 {
		t.Fatalf("через интернет с ключом: %d", w.Code)
	}
	if w := call("GET", "/api/tracks", "8.8.8.8:1", "1.2.3.4:20000", nil, "", true); w.Code != 401 {
		t.Fatalf("через интернет без ключа: %d", w.Code)
	}
	// телефон с ключом не получает прав «самого ПК», даже если пришёл с 127.0.0.1 через туннель
	if w := call("POST", "/k/"+pr.Key+"/api/remote", "127.0.0.1:1", "localhost:8090", nil, `{"pair":true}`, false); w.Code != 403 {
		t.Fatalf("телефон не должен управлять привязкой: %d", w.Code)
	}
	// HTTPS-порт с 127.0.0.1 тоже не «сам ПК»
	if w := call("GET", "/api/remote", "127.0.0.1:1", "localhost:8093", nil, "", true); w.Code != 401 {
		t.Fatalf("локальный HTTPS без ключа: %d", w.Code)
	}
	// отвязка
	remMu.Lock()
	id := rem.Devices[0].ID
	remMu.Unlock()
	call("POST", "/api/remote", "127.0.0.1:1", "localhost:8090", nil, `{"revoke":"`+id+`"}`, false)
	if w := call("GET", "/k/"+pr.Key+"/api/tracks", lan, "x", nil, "", false); w.Code != 401 {
		t.Fatalf("отвязанный ключ: %d", w.Code)
	}
	// ключ не хранится в открытом виде
	b, _ := os.ReadFile(dataDir + "/remote.json")
	if bytes.Contains(b, []byte(pr.Key)) {
		t.Fatal("ключ в файле открытым текстом")
	}
}

func TestPairBruteForce(t *testing.T) {
	remoteReset(t)
	call("POST", "/api/remote", "127.0.0.1:1", "localhost:8090", nil, `{"pair":true}`, false)
	remMu.Lock()
	code := pairCode
	remMu.Unlock()
	wrong := "000000"
	if code == wrong {
		wrong = "111111"
	}
	for i := 0; i < pairMaxFails; i++ {
		call("POST", "/api/pair", "192.168.1.5:1", "x", nil, `{"code":"`+wrong+`"}`, false)
	}
	if w := call("POST", "/api/pair", "192.168.1.5:1", "x", nil, `{"code":"`+code+`"}`, false); w.Code == 200 {
		t.Fatal("после 5 ошибок код должен сгореть")
	}
}

func TestRendezvous(t *testing.T) {
	remoteReset(t)
	var got string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		got = r.URL.Path + " " + string(b)
	}))
	defer srv.Close()
	t.Setenv("MYMUSIC_RV", srv.URL)
	rvLastMsg = ""
	if rvPublish([]string{"https://1.2.3.4:20000"}) == "" {
		t.Fatal("адрес не отправлен")
	}
	sec := rvSecret()
	path, msg, _ := strings.Cut(got, " ")
	if path != "/"+rvTopic(sec) || strings.Contains(msg, "1.2.3.4") {
		t.Fatalf("канал/шифрование: %q", got)
	}
	plain, err := rvOpen(sec, msg)
	if err != nil || !strings.Contains(string(plain), "https://1.2.3.4:20000") {
		t.Fatalf("расшифровка: %v %s", err, plain)
	}
	if _, err := rvOpen(strings.Repeat("a", 64), msg); err == nil {
		t.Fatal("чужой секрет расшифровал адрес")
	}
	if rvPublish([]string{"https://1.2.3.4:20000"}) != "" {
		t.Fatal("тот же адрес не надо слать повторно сразу")
	}
}

func TestCertAndTLS(t *testing.T) {
	remoteReset(t)
	if err := loadCert(); err != nil || len(tlsPin) != 64 {
		t.Fatal(err, tlsPin)
	}
	pin := tlsPin
	if err := loadCert(); err != nil || tlsPin != pin {
		t.Fatal("сертификат должен сохраняться")
	}
	srv := httptest.NewUnstartedServer(http.HandlerFunc(serveHTTP))
	srv.TLS = &tls.Config{Certificates: []tls.Certificate{tlsCert}}
	srv.StartTLS()
	defer srv.Close()
	host := strings.TrimPrefix(srv.URL, "https://127.0.0.1")
	if !probeSelf("127.0.0.1", atoi(host[1:])) {
		t.Fatal("проверка своего адреса по отпечатку")
	}
}

func atoi(s string) int {
	n := 0
	for _, c := range s {
		n = n*10 + int(c-'0')
	}
	return n
}

func TestCleanExtAndLink(t *testing.T) {
	if cleanExt("music.example.com") != "https://music.example.com" || cleanExt("http://a/b") != "" || cleanExt("https://a:1/") != "https://a:1" {
		t.Fatal("cleanExt")
	}
	l := pairLink("123456")
	if !strings.HasPrefix(l, "mymusic://pair?") || !strings.Contains(l, "c=123456") {
		t.Fatal(l)
	}
	_ = time.Now
}
