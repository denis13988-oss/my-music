package main

import (
	_ "embed"
	"net/http"
)

// Мини-плеер: маленькое окно поверх всех окон (страница /mini).
// Звук играет в главном окне, мини-окно управляет им через BroadcastChannel.

//go:embed web/mini.html
var miniHTML []byte

func miniHandler(w http.ResponseWriter, r *http.Request) bool {
	p := r.URL.Path
	switch {
	case p == "/mini" && (r.Method == http.MethodGet || r.Method == http.MethodHead):
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = w.Write(miniHTML)
		return true
	case p == "/api/winshow" && r.Method == http.MethodPost: // показать главное окно (второй запуск exe, кнопка в мини-плеере)
		if !isLocal(r) {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "только на ПК"})
			return true
		}
		showMainWindow()
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return true
	case p == "/api/mini" && r.Method == http.MethodPost:
		if !isLocal(r) {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "Мини-плеер открывается только на ПК."})
			return true
		}
		if err := openMini(); err != nil {
			writeJSON(w, http.StatusOK, map[string]string{"error": err.Error()})
			return true
		}
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return true
	}
	return false
}
