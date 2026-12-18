package main

import (
	"net"
	"os"
	"path/filepath"
	"testing"
)

func TestMigrateDataDir(t *testing.T) {
	root := t.TempDir()
	old, dst := filepath.Join(root, "old"), filepath.Join(root, "new")
	if got := migrateDataDir(old, dst); got != dst {
		t.Fatalf("первый запуск: %s", got)
	}
	write := func(p, s string) {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write(filepath.Join(old, "soulseek.json"), "one")
	write(filepath.Join(old, "room", "photos", "a.png"), "img")
	write(filepath.Join(old, "webview2", "cache"), "x")
	if got := migrateDataDir(old, dst); got != dst {
		t.Fatalf("перенос: %s", got)
	}
	for name, want := range map[string]string{"soulseek.json": "one", "room/photos/a.png": "img"} {
		if b, err := os.ReadFile(filepath.Join(dst, name)); err != nil || string(b) != want {
			t.Fatalf("%s: %q %v", name, b, err)
		}
	}
	if _, err := os.Stat(filepath.Join(dst, "webview2")); err == nil {
		t.Fatal("данные окна не должны переноситься")
	}
	// Второй запуск не затирает новые настройки старыми.
	write(filepath.Join(dst, "soulseek.json"), "two")
	migrateDataDir(old, dst)
	if b, _ := os.ReadFile(filepath.Join(dst, "soulseek.json")); string(b) != "two" {
		t.Fatalf("настройки затёрты: %q", b)
	}
}

func TestRestoreMissingRemote(t *testing.T) {
	root := t.TempDir()
	old, dst := filepath.Join(root, "old"), filepath.Join(root, "new")
	_ = os.MkdirAll(old, 0o755)
	_ = os.MkdirAll(dst, 0o755)
	_ = os.WriteFile(filepath.Join(old, "remote.json"), []byte(`{"devices":[1]}`), 0o600)
	if got := migrateDataDir(old, dst); got != dst {
		t.Fatalf("папка: %s", got)
	}
	if b, _ := os.ReadFile(filepath.Join(dst, "remote.json")); string(b) != `{"devices":[1]}` {
		t.Fatalf("привязка не восстановлена: %q", b)
	}
	_ = os.WriteFile(filepath.Join(dst, "remote.json"), []byte(`{"devices":[]}`), 0o600)
	migrateDataDir(old, dst)
	if b, _ := os.ReadFile(filepath.Join(dst, "remote.json")); string(b) != `{"devices":[]}` {
		t.Fatalf("существующий файл затёрт: %q", b)
	}
}

func TestVirtualLANLast(t *testing.T) {
	if !virtualLAN("VirtualBox Host-Only Network", net.IPv4(192, 168, 56, 1).To4()) ||
		!virtualLAN("vEthernet (WSL)", net.IPv4(172, 20, 208, 1).To4()) ||
		virtualLAN("Беспроводная сеть", net.IPv4(192, 168, 0, 19).To4()) {
		t.Fatal("неверно определён виртуальный адаптер")
	}
}
