package main

// Язык интерфейса программы на ПК (значок в трее). Сам плеер переводится в web/index.html;
// оттуда же приходит выбор языка: POST /api/lang {"lang":"en"}. Пустой язык — как в системе.

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

var langNames = []string{"ru", "uk", "en", "de", "es", "fr", "it", "pt", "pl", "tr", "zh", "ja"}

// Строки трея: Моя музыка, подсказка, Открыть плеер, Добавить папку, Обновить библиотеку, Выход.
var trayStrings = map[string][6]string{
	"ru": {"Моя музыка", "Моя музыка: сервер работает", "Открыть плеер", "Добавить папку с музыкой…", "Обновить библиотеку", "Выход"},
	"uk": {"Моя музика", "Моя музика: сервер працює", "Відкрити плеєр", "Додати папку з музикою…", "Оновити бібліотеку", "Вихід"},
	"en": {"My Music", "My Music: server is running", "Open player", "Add music folder…", "Refresh library", "Exit"},
	"de": {"Meine Musik", "Meine Musik: Server läuft", "Player öffnen", "Musikordner hinzufügen…", "Bibliothek aktualisieren", "Beenden"},
	"es": {"Mi música", "Mi música: el servidor está funcionando", "Abrir reproductor", "Añadir carpeta de música…", "Actualizar biblioteca", "Salir"},
	"fr": {"Ma musique", "Ma musique : le serveur fonctionne", "Ouvrir le lecteur", "Ajouter un dossier de musique…", "Actualiser la bibliothèque", "Quitter"},
	"it": {"La mia musica", "La mia musica: il server è attivo", "Apri il player", "Aggiungi cartella musicale…", "Aggiorna libreria", "Esci"},
	"pt": {"Minha música", "Minha música: servidor em execução", "Abrir player", "Adicionar pasta de música…", "Atualizar biblioteca", "Sair"},
	"pl": {"Moja muzyka", "Moja muzyka: serwer działa", "Otwórz odtwarzacz", "Dodaj folder z muzyką…", "Odśwież bibliotekę", "Zakończ"},
	"tr": {"Müziğim", "Müziğim: sunucu çalışıyor", "Oynatıcıyı aç", "Müzik klasörü ekle…", "Kitaplığı yenile", "Çıkış"},
	"zh": {"我的音乐", "我的音乐：服务器正在运行", "打开播放器", "添加音乐文件夹…", "刷新曲库", "退出"},
	"ja": {"マイミュージック", "マイミュージック：サーバー実行中", "プレーヤーを開く", "音楽フォルダーを追加…", "ライブラリを更新", "終了"},
}

var (
	langMu       sync.Mutex
	onLangChange func() // трей обновляет свои подписи (ui_windows.go)
)

// setLangHook: трей подписывается на смену языка.
func setLangHook(f func()) {
	langMu.Lock()
	onLangChange = f
	langMu.Unlock()
}

func validLang(l string) bool {
	for _, n := range langNames {
		if n == l {
			return true
		}
	}
	return false
}

// normLang: "uk-UA" → "uk"; белорусский, казахский и т.п. → русский; остальное без перевода → английский.
func normLang(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	if i := strings.IndexAny(s, "-_."); i >= 0 {
		s = s[:i]
	}
	switch {
	case s == "":
		return ""
	case validLang(s):
		return s
	case s == "be" || s == "kk" || s == "ky" || s == "uz" || s == "tg":
		return "ru"
	}
	return "en"
}

func langFile() string { return filepath.Join(dataDir, "lang.txt") }

// curLang: выбранный в плеере язык, иначе язык системы.
func curLang() string {
	langMu.Lock()
	defer langMu.Unlock()
	if b, err := os.ReadFile(langFile()); err == nil {
		if l := normLang(string(b)); l != "" {
			return l
		}
	}
	if l := normLang(sysLang()); l != "" {
		return l
	}
	return "ru"
}

func trayText(i int) string {
	s, ok := trayStrings[curLang()]
	if !ok {
		s = trayStrings["ru"]
	}
	return s[i]
}

// langHandler: GET /api/lang → {"lang":"…"}; POST {"lang":"en"} сохраняет выбор ("" — как в системе).
func langHandler(w http.ResponseWriter, r *http.Request) bool {
	if r.URL.Path != "/api/lang" {
		return false
	}
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, 200, map[string]string{"lang": curLang()})
	case http.MethodPost:
		var body struct {
			Lang string `json:"lang"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&body); err != nil {
			writeJSON(w, 400, map[string]string{"error": "неверный запрос"})
			return true
		}
		l := strings.ToLower(strings.TrimSpace(body.Lang))
		if l != "" && !validLang(l) {
			writeJSON(w, 400, map[string]string{"error": "неверный запрос"})
			return true
		}
		langMu.Lock()
		var err error
		if l == "" {
			err = os.Remove(langFile())
			if os.IsNotExist(err) {
				err = nil
			}
		} else {
			err = os.WriteFile(langFile(), []byte(l), 0o644)
		}
		langMu.Unlock()
		if err != nil {
			writeJSON(w, 500, map[string]string{"error": "не удалось сохранить"})
			return true
		}
		langMu.Lock()
		hook := onLangChange
		langMu.Unlock()
		if hook != nil {
			hook()
		}
		writeJSON(w, 200, map[string]string{"lang": curLang()})
	default:
		writeJSON(w, 405, map[string]string{"error": "нужен POST"})
	}
	return true
}
