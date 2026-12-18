// Где программа хранит настройки, вход в Soulseek, статистику и плейлисты.
//
// Раньше это была %APPDATA%\MusicServer. Но если программу запускает приложение из пакета
// (MSIX, например Claude), Windows незаметно подменяет %APPDATA% его личной копией, и
// настройки расходятся: вход, сохранённый в одном запуске, не виден в другом. Папка
// %USERPROFILE%\.mymusic одна и та же при любом способе запуска.
package main

import (
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
)

func appDataDir() string {
	old := "MusicServer"
	if base, err := os.UserConfigDir(); err == nil {
		old = filepath.Join(base, "MusicServer")
	}
	if runtime.GOOS != "windows" {
		return old
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return old
	}
	return migrateDataDir(old, filepath.Join(home, ".mymusic"))
}

// migrateDataDir один раз копирует прежнюю папку в новую и возвращает ту, с которой работать.
// Прежняя папка остаётся на месте. Если скопировать не удалось, продолжаем работать со старой.
func migrateDataDir(old, dst string) string {
	if _, err := os.Stat(dst); err == nil {
		restoreMissing(old, dst)
		return dst
	}
	if _, err := os.Stat(old); err != nil { // переносить нечего: первый запуск
		return dst
	}
	// Копируем рядом и переименовываем в конце, чтобы не остаться с половиной настроек.
	tmp, err := os.MkdirTemp(filepath.Dir(dst), ".mymusic-")
	if err != nil {
		return old
	}
	if copyTree(old, tmp) != nil || os.Rename(tmp, dst) != nil {
		_ = os.RemoveAll(tmp)
		if _, err := os.Stat(dst); err == nil { // успел другой процесс
			return dst
		}
		return old
	}
	return dst
}

func copyTree(src, dst string) error {
	return filepath.WalkDir(src, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(src, p)
		if err != nil {
			return err
		}
		if d.IsDir() && rel == "webview2" { // данные окна остаются на старом месте (window_windows.go)
			return filepath.SkipDir
		}
		to := filepath.Join(dst, rel)
		if d.IsDir() {
			return os.MkdirAll(to, 0o700)
		}
		if !d.Type().IsRegular() {
			return nil
		}
		in, err := os.Open(p)
		if err != nil {
			return err
		}
		defer in.Close()
		out, err := os.OpenFile(to, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
		if err != nil {
			return err
		}
		if _, err := io.Copy(out, in); err != nil {
			out.Close()
			return err
		}
		return out.Close()
	})
}

// Файлы, без которых телефон «забывается» (привязка и сертификат HTTPS-порта). Если при
// переезде их не оказалось в новой папке (например, прежний запуск писал их в личную копию
// %APPDATA% другого приложения), а в прежней они есть — дотягиваем. Существующие не трогаем.
var restoreFiles = []string{"remote.json"}

func restoreMissing(old, dst string) {
	if filepath.Clean(old) == filepath.Clean(dst) {
		return
	}
	for _, name := range restoreFiles {
		to := filepath.Join(dst, name)
		if _, err := os.Stat(to); err == nil {
			continue
		}
		b, err := os.ReadFile(filepath.Join(old, name))
		if err != nil || len(b) == 0 {
			continue
		}
		_ = os.WriteFile(to, b, 0o600)
	}
}
