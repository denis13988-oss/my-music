// Доступ из интернета без белого IP: бесплатный туннель Cloudflare (quick tunnel, без аккаунта).
// Программа сама скачивает cloudflared (один файл, ~60 МБ) в свою папку и запускает
// «cloudflared tunnel --url http://localhost:8090». Cloudflare выдаёт адрес https://….trycloudflare.com
// (он меняется при каждом запуске), его ПК отправляет телефону зашифрованным через ntfy.sh, как и адрес UPnP.
//
// Через туннель запрос приходит на 127.0.0.1, но с заголовками Cf-Connecting-Ip / X-Forwarded-For,
// поэтому gate (remote.go) пускает его только с ключом телефона. Шифрование до Cloudflare — HTTPS;
// внутри Cloudflare трафик расшифровывается (это цена работы без белого IP, сказано в интерфейсе).
package main

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"time"
)

type tunnelStatus struct {
	State string `json:"state"` // off | download | starting | ok | error
	URL   string `json:"url,omitempty"`
	Err   string `json:"err,omitempty"`
	Pct   int    `json:"pct,omitempty"` // скачивание cloudflared
}

var (
	tunMu   sync.Mutex
	tun     = tunnelStatus{State: "off"}
	tunKick = make(chan struct{}, 1)
	tunURL  = regexp.MustCompile(`https://[a-z0-9-]+\.trycloudflare\.com`)
)

func tunnelGet() tunnelStatus {
	tunMu.Lock()
	defer tunMu.Unlock()
	return tun
}

func tunnelSet(f func(*tunnelStatus)) {
	tunMu.Lock()
	f(&tun)
	tunMu.Unlock()
}

func kickTunnel() {
	select {
	case tunKick <- struct{}{}:
	default:
	}
}

func tunnelWanted() bool {
	remMu.Lock()
	defer remMu.Unlock()
	return !rem.WanOff && !rem.TunOff && len(rem.Devices) > 0
}

func cloudflaredName() string {
	if runtime.GOOS == "windows" {
		return "cloudflared.exe"
	}
	return "cloudflared"
}

func cloudflaredURL() string {
	if v := os.Getenv("MYMUSIC_CLOUDFLARED_URL"); v != "" {
		return v
	}
	name := "cloudflared-" + runtime.GOOS + "-" + runtime.GOARCH
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	return "https://github.com/cloudflare/cloudflared/releases/latest/download/" + name
}

// Путь к cloudflared: свой в папке программы или установленный в системе.
func cloudflaredPath() string {
	own := filepath.Join(dataDir, "cloudflared", cloudflaredName())
	if st, err := os.Stat(own); err == nil && st.Size() > 1<<20 {
		return own
	}
	if p, err := exec.LookPath(cloudflaredName()); err == nil {
		return p
	}
	return ""
}

func downloadCloudflared() (string, error) {
	dst := filepath.Join(dataDir, "cloudflared", cloudflaredName())
	_ = os.MkdirAll(filepath.Dir(dst), 0o755)
	resp, err := (&http.Client{Timeout: 10 * time.Minute}).Get(cloudflaredURL())
	if err != nil {
		return "", fmt.Errorf("не скачался cloudflared: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return "", fmt.Errorf("не скачался cloudflared: %s", resp.Status)
	}
	tmp := dst + ".part"
	f, err := os.Create(tmp)
	if err != nil {
		return "", err
	}
	total, got := resp.ContentLength, int64(0)
	buf := make([]byte, 256<<10)
	for {
		n, rerr := resp.Body.Read(buf)
		if n > 0 {
			if _, werr := f.Write(buf[:n]); werr != nil {
				f.Close()
				os.Remove(tmp)
				return "", werr
			}
			got += int64(n)
			if total > 0 {
				tunnelSet(func(s *tunnelStatus) { s.Pct = int(got * 100 / total) })
			}
		}
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			f.Close()
			os.Remove(tmp)
			return "", fmt.Errorf("обрыв при скачивании cloudflared")
		}
	}
	f.Close()
	if (total > 0 && got != total) || got < 1<<20 {
		os.Remove(tmp)
		return "", fmt.Errorf("cloudflared скачался не целиком")
	}
	_ = os.Chmod(tmp, 0o755)
	if err := os.Rename(tmp, dst); err != nil {
		return "", err
	}
	return dst, nil
}

// Держит туннель запущенным, пока он нужен; перезапускает при падении.
func tunnelLoop() {
	if os.Getenv("MYMUSIC_NO_NET") != "" && os.Getenv("MYMUSIC_CLOUDFLARED_URL") == "" {
		return
	}
	fails := 0
	for {
		if !tunnelWanted() {
			tunnelSet(func(s *tunnelStatus) { *s = tunnelStatus{State: "off"} })
			<-tunKick
			continue
		}
		path := cloudflaredPath()
		if path == "" {
			tunnelSet(func(s *tunnelStatus) { *s = tunnelStatus{State: "download"} })
			var err error
			if path, err = downloadCloudflared(); err != nil {
				tunnelSet(func(s *tunnelStatus) { *s = tunnelStatus{State: "error", Err: err.Error()} })
				tunnelWait(&fails)
				continue
			}
		}
		tunnelSet(func(s *tunnelStatus) { *s = tunnelStatus{State: "starting"} })
		start := time.Now()
		err := runTunnel(path)
		if !tunnelWanted() {
			continue // выключили в настройках или отвязали телефон
		}
		if time.Since(start) > 10*time.Minute {
			fails = 0
		}
		msg := "туннель остановился"
		if err != nil {
			msg = err.Error()
		}
		tunnelSet(func(s *tunnelStatus) { *s = tunnelStatus{State: "error", Err: msg} })
		kickWAN() // адрес пропал — телефону надо узнать об этом при следующей отправке
		tunnelWait(&fails)
	}
}

func tunnelWait(fails *int) {
	*fails++
	d := time.Duration(*fails*30) * time.Second
	if d > 10*time.Minute {
		d = 10 * time.Minute
	}
	select {
	case <-tunKick:
	case <-time.After(d):
	}
}

// Запускает cloudflared и ждёт его завершения (или выключения туннеля в настройках).
func runTunnel(path string) error {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	c := exec.CommandContext(ctx, path, "tunnel", "--no-autoupdate", "--url", fmt.Sprintf("http://localhost:%d", httpPort))
	hideCmd(c)
	out, err := c.StderrPipe()
	if err != nil {
		return err
	}
	c.Stdout = c.Stderr
	if err := c.Start(); err != nil {
		return fmt.Errorf("cloudflared не запустился: %v", err)
	}
	bindToJob(c.Process) // закроется вместе с программой (Windows)
	go func() {
		sc := bufio.NewScanner(out)
		for sc.Scan() {
			if u := tunURL.FindString(sc.Text()); u != "" && !strings.Contains(sc.Text(), "api.trycloudflare.com") {
				tunnelSet(func(s *tunnelStatus) { *s = tunnelStatus{State: "ok", URL: u} })
				kickWAN() // отправить новый адрес телефону
			}
		}
	}()
	done := make(chan error, 1)
	go func() { done <- c.Wait() }()
	for {
		select {
		case err := <-done:
			return err
		case <-tunKick:
			if !tunnelWanted() {
				cancel()
				<-done
				return nil
			}
		}
	}
}
