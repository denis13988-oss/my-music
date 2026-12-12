// Своя обложка альбома: человек выбирает картинку с диска, перетаскивает её в окно,
// вставляет из буфера обмена или даёт ссылку. Хранится в %APPDATA%\MusicServer\covers\manual
// и важнее всех остальных источников. Альбом определяется по названию (как его группирует интерфейс).
package main

import (
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const maxCoverBytes = 20 << 20

var (
	manualMu  sync.Mutex
	manualIdx = map[string]string{} // loose(альбом) → имя файла в covers/manual
	mbMu      sync.Mutex            // поиск в MusicBrainz по одному запросу за раз
)

func manualDir() string { return filepath.Join(coversDir(), "manual") }

func manualLoad() {
	manualMu.Lock()
	defer manualMu.Unlock()
	if b, err := os.ReadFile(filepath.Join(manualDir(), "index.json")); err == nil {
		_ = json.Unmarshal(b, &manualIdx)
	}
	for k, f := range manualIdx {
		if _, err := os.Stat(filepath.Join(manualDir(), f)); err != nil {
			delete(manualIdx, k)
		}
	}
}

func manualSave() { // вызывать под manualMu
	_ = os.MkdirAll(manualDir(), 0o755)
	b, _ := json.Marshal(manualIdx)
	p := filepath.Join(manualDir(), "index.json")
	if os.WriteFile(p+".tmp", b, 0o644) == nil {
		_ = os.Rename(p+".tmp", p)
	}
}

func manualCoverFile(album string) string {
	k := loose(album)
	if k == "" {
		return ""
	}
	manualMu.Lock()
	f := manualIdx[k]
	manualMu.Unlock()
	if f == "" {
		return ""
	}
	return filepath.Join(manualDir(), f)
}

func hasManualCover(album string) bool { return manualCoverFile(album) != "" }

// Расширение по содержимому; "" — это не картинка, которую умеет показать браузер.
func imageExt(data []byte) string {
	switch http.DetectContentType(data) {
	case "image/jpeg":
		return ".jpg"
	case "image/png":
		return ".png"
	case "image/webp":
		return ".webp"
	case "image/gif":
		return ".gif"
	}
	return ""
}

func setManualCover(album string, data []byte) error {
	k := loose(album)
	if k == "" {
		return fmt.Errorf("у этих треков нет названия альбома")
	}
	ext := imageExt(data)
	if ext == "" {
		return fmt.Errorf("это не картинка (подходят JPG, PNG, WEBP, GIF)")
	}
	sum := sha1.Sum([]byte(k))
	name := hex.EncodeToString(sum[:10]) + ext
	if err := os.MkdirAll(manualDir(), 0o755); err != nil {
		return fmt.Errorf("не удалось сохранить обложку")
	}
	p := filepath.Join(manualDir(), name)
	if os.WriteFile(p+".tmp", data, 0o644) != nil || os.Rename(p+".tmp", p) != nil {
		return fmt.Errorf("не удалось сохранить обложку")
	}
	manualMu.Lock()
	if old := manualIdx[k]; old != "" && old != name {
		_ = os.Remove(filepath.Join(manualDir(), old)) // прежняя своя обложка в другом формате
	}
	manualIdx[k] = name
	manualSave()
	manualMu.Unlock()
	bumpCovers()
	return nil
}

func removeManualCover(album string) {
	k := loose(album)
	manualMu.Lock()
	if f := manualIdx[k]; f != "" {
		_ = os.Remove(filepath.Join(manualDir(), f))
		delete(manualIdx, k)
		manualSave()
	}
	manualMu.Unlock()
	bumpCovers()
}

func bumpCovers() {
	coverMu.Lock()
	coverGen++
	coverMu.Unlock()
}

func downloadImage(raw string) ([]byte, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return nil, fmt.Errorf("нужна ссылка вида https://…")
	}
	data, code, err := coverGet(u.String(), maxCoverBytes)
	if err != nil {
		return nil, fmt.Errorf("не удалось скачать картинку: нет связи с сайтом")
	}
	if code != 200 {
		return nil, fmt.Errorf("сайт ответил ошибкой %d", code)
	}
	if imageExt(data) == "" {
		return nil, fmt.Errorf("по ссылке не картинка: нужна прямая ссылка на изображение")
	}
	return data, nil
}

// Ищет обложку альбома в интернете заново, не дожидаясь фонового обходчика.
func refindCover(album string) (bool, error) {
	la := loose(album)
	if la == "" {
		return false, fmt.Errorf("у этих треков нет названия альбома")
	}
	artists := map[string]int{}
	mu.RLock()
	for _, t := range tracks {
		if ta := t.tagArt(); loose(t.Album) == la && ta != "" && ta != "Неизвестный исполнитель" {
			artists[ta]++
		}
	}
	mu.RUnlock()
	best, n := "", 0
	for a, c := range artists {
		if c > n || (c == n && a < best) {
			best, n = a, c
		}
	}
	if best == "" {
		return false, fmt.Errorf("неизвестен исполнитель — обложку не по чему искать")
	}
	mbMu.Lock()
	data, err := findOnlineCover(best, album)
	mbMu.Unlock()
	if err != nil {
		return false, fmt.Errorf("нет связи с MusicBrainz, попробуй позже")
	}
	key := albumKey(best, album)
	e := onlineEntry{T: time.Now().Unix()}
	if len(data) > 0 {
		ext := imageExt(data)
		if ext == "" {
			ext = ".jpg"
		}
		sum := sha1.Sum([]byte(key))
		name := hex.EncodeToString(sum[:10]) + ext
		_ = os.MkdirAll(coversDir(), 0o755)
		if os.WriteFile(filepath.Join(coversDir(), name), data, 0o644) == nil {
			e.File = name
		}
	}
	coverMu.Lock()
	if old := onlineIdx[key]; old.File != "" && old.File != e.File && e.File != "" {
		_ = os.Remove(filepath.Join(coversDir(), old.File))
	}
	if e.File != "" || onlineIdx[key].File == "" { // неудачный повтор не стирает уже найденную обложку
		onlineIdx[key] = e
	}
	if e.File != "" {
		coverGen++
	}
	saveCoverIndex()
	coverMu.Unlock()
	return e.File != "", nil
}

// /api/albumcover?album=…
//
//	GET            — {"manual": true|false}
//	POST картинка  — сделать её обложкой альбома
//	POST {"url":…} — скачать картинку по ссылке и сделать обложкой
//	POST {"refind":true} — поискать в интернете заново
//	DELETE         — убрать свою обложку
func albumCoverHandler(w http.ResponseWriter, r *http.Request) {
	album := r.URL.Query().Get("album")
	if r.Method == http.MethodGet || r.Method == http.MethodHead {
		writeJSON(w, 200, map[string]bool{"manual": hasManualCover(album)})
		return
	}
	if !isLocal(r) {
		writeJSON(w, 403, map[string]string{"error": "менять обложки можно только в программе на ПК"})
		return
	}
	if loose(album) == "" {
		writeJSON(w, 400, map[string]string{"error": "у этих треков нет названия альбома"})
		return
	}
	switch r.Method {
	case http.MethodDelete:
		removeManualCover(album)
		writeJSON(w, 200, map[string]bool{"ok": true})
	case http.MethodPost:
		data, err := io.ReadAll(io.LimitReader(r.Body, maxCoverBytes+1))
		if err != nil || len(data) == 0 {
			writeJSON(w, 400, map[string]string{"error": "пустой запрос"})
			return
		}
		if len(data) > maxCoverBytes {
			writeJSON(w, 400, map[string]string{"error": "картинка больше 20 МБ"})
			return
		}
		if strings.HasPrefix(strings.ToLower(r.Header.Get("Content-Type")), "application/json") {
			var b struct {
				URL    string `json:"url"`
				Refind bool   `json:"refind"`
			}
			_ = json.Unmarshal(data, &b)
			if b.Refind {
				found, err := refindCover(album)
				if err != nil {
					writeJSON(w, 200, map[string]any{"ok": false, "error": err.Error()})
					return
				}
				writeJSON(w, 200, map[string]any{"ok": true, "found": found, "manual": hasManualCover(album)})
				return
			}
			if data, err = downloadImage(b.URL); err != nil {
				writeJSON(w, 400, map[string]string{"error": err.Error()})
				return
			}
		}
		if err := setManualCover(album, data); err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, 200, map[string]bool{"ok": true})
	default:
		writeJSON(w, 405, map[string]string{"error": "не поддерживается"})
	}
}
