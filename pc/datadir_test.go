package main

import (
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
