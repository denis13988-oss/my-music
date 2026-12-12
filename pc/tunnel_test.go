//go:build !windows

package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestTunnelFake(t *testing.T) {
	remoteReset(t)
	t.Setenv("MYMUSIC_CLOUDFLARED_URL", "http://127.0.0.1:1/none") // не качать настоящий
	dir := filepath.Join(dataDir, "cloudflared")
	_ = os.MkdirAll(dir, 0o755)
	// поддельный cloudflared: печатает адрес как настоящий и ждёт
	script := "#!/bin/sh\n#" + strings.Repeat("x", 1<<20+10) + "\n" +
		"echo \"$@\" > " + filepath.Join(dir, "args") + "\n" +
		"echo '2026 INF |  https://api.trycloudflare.com' >&2\n" +
		"echo '2026 INF |  https://quiet-fox-12.trycloudflare.com                    |' >&2\nsleep 30\n"
	_ = os.WriteFile(filepath.Join(dir, "cloudflared"), []byte(script), 0o755)
	go tunnelLoop()
	if tunnelGet().State != "off" {
		time.Sleep(100 * time.Millisecond)
	}
	pairForTest(t) // появился телефон — туннель включается
	deadline := time.Now().Add(5 * time.Second)
	for tunnelGet().State != "ok" && time.Now().Before(deadline) {
		time.Sleep(50 * time.Millisecond)
	}
	st := tunnelGet()
	if st.State != "ok" || st.URL != "https://quiet-fox-12.trycloudflare.com" {
		t.Fatalf("туннель: %+v", st)
	}
	args, _ := os.ReadFile(filepath.Join(dir, "args"))
	if !strings.Contains(string(args), "--url http://localhost:8090") {
		t.Fatalf("аргументы: %s", args)
	}
	if a := phoneAddrs()["remote"]; len(a) == 0 || a[len(a)-1] != st.URL {
		t.Fatalf("адрес туннеля не отдаётся телефону: %v", a)
	}
	// выключили в настройках — процесс останавливается
	call("POST", "/api/remote", "127.0.0.1:1", "localhost:8090", nil, `{"tunnel":false}`, false)
	deadline = time.Now().Add(5 * time.Second)
	for tunnelGet().State != "off" && time.Now().Before(deadline) {
		time.Sleep(50 * time.Millisecond)
	}
	if tunnelGet().State != "off" {
		t.Fatalf("не выключился: %+v", tunnelGet())
	}
}
