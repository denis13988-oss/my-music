// Сжатие потока для мобильного интернета: /stream/{id}?br=128 отдаёт MP3 нужного битрейта.
// Нужен ffmpeg: ищем рядом с программой, в PATH и там, куда его ставит winget. Если его нет —
// отдаём оригинал, телефон просто играет как раньше. Сжатый файл пишется в кэш целиком, поэтому
// работают перемотка и докачка (Range), а кэш не растёт больше 1 ГБ.
package main

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"sync"
	"time"
)

var (
	ffMu      sync.Mutex
	ffPath    string
	ffChecked time.Time
	ffBusy    bool
	ffErr     string
	tcMu      sync.Mutex
	tcWait    = map[string]chan struct{}{}
)

var bitrates = map[int]bool{64: true, 96: true, 128: true, 192: true}

const tcCacheMax = 1 << 30

func ffmpegCandidates() []string {
	var c []string
	if p, err := exec.LookPath(ffmpegExe); err == nil {
		c = append(c, p)
	}
	if exe, err := os.Executable(); err == nil {
		c = append(c, filepath.Join(filepath.Dir(exe), ffmpegExe))
	}
	c = append(c, filepath.Join(dataDir, "ffmpeg", ffmpegExe))
	if la := os.Getenv("LOCALAPPDATA"); la != "" {
		c = append(c, filepath.Join(la, "Microsoft", "WinGet", "Links", ffmpegExe))
		m, _ := filepath.Glob(filepath.Join(la, "Microsoft", "WinGet", "Packages", "Gyan.FFmpeg*", "*", "bin", ffmpegExe))
		c = append(c, m...)
	}
	return c
}

// Путь к ffmpeg или "". Если не нашли, ищем снова не чаще раза в 15 секунд.
func ffmpegPath() string {
	if os.Getenv("MYMUSIC_NO_FFMPEG") != "" {
		return ""
	}
	ffMu.Lock()
	defer ffMu.Unlock()
	if ffPath != "" || time.Since(ffChecked) < 15*time.Second {
		return ffPath
	}
	ffChecked = time.Now()
	for _, p := range ffmpegCandidates() {
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			ffPath = p
			break
		}
	}
	return ffPath
}

func ffmpegStatus() (string, bool, string) {
	p := ffmpegPath()
	ffMu.Lock()
	defer ffMu.Unlock()
	return p, ffBusy, ffErr
}

// Ставит ffmpeg через winget (встроен в Windows 10/11, без прав администратора).
func ffmpegInstall() {
	ffMu.Lock()
	if ffBusy || !canInstallFFmpeg || ffPath != "" {
		ffMu.Unlock()
		return
	}
	ffBusy, ffErr = true, ""
	ffMu.Unlock()
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
		defer cancel()
		c := exec.CommandContext(ctx, "winget", "install", "-e", "--id", "Gyan.FFmpeg", "--silent",
			"--accept-source-agreements", "--accept-package-agreements", "--disable-interactivity")
		hideCmd(c)
		out, err := c.CombinedOutput()
		ffMu.Lock()
		ffBusy, ffChecked = false, time.Time{}
		if err != nil {
			ffErr = "не получилось установить ffmpeg"
			if len(out) > 0 {
				s := string(out)
				if len(s) > 300 {
					s = s[len(s)-300:]
				}
				ffErr += ": " + s
			}
		}
		ffMu.Unlock()
	}()
}

// Сжатая копия трека (готовит её при первом запросе). "" — сжать не получилось.
func transcoded(t *Track, br int) string {
	ff := ffmpegPath()
	if ff == "" || !bitrates[br] {
		return ""
	}
	dir := filepath.Join(dataDir, "transcode")
	st, err := os.Stat(t.path)
	if err != nil {
		return ""
	}
	out := filepath.Join(dir, fmt.Sprintf("%s-%d-%d.mp3", t.ID, br, st.ModTime().Unix()))
	for {
		if _, err := os.Stat(out); err == nil {
			now := time.Now()
			_ = os.Chtimes(out, now, now)
			return out
		}
		tcMu.Lock()
		ch, busy := tcWait[out]
		if !busy {
			ch = make(chan struct{})
			tcWait[out] = ch
		}
		tcMu.Unlock()
		if busy {
			<-ch
			if _, err := os.Stat(out); err != nil {
				return ""
			}
			continue
		}
		ok := runTranscode(ff, t.path, out, br)
		tcMu.Lock()
		delete(tcWait, out)
		close(ch)
		tcMu.Unlock()
		if !ok {
			return ""
		}
		go trimTranscodeCache(dir)
	}
}

func runTranscode(ff, in, out string, br int) bool {
	_ = os.MkdirAll(filepath.Dir(out), 0o755)
	tmp := out + ".part"
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	defer cancel()
	c := exec.CommandContext(ctx, ff, "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", in,
		"-map", "0:a:0", "-vn", "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", strconv.Itoa(br)+"k",
		"-ar", "44100", "-ac", "2", "-f", "mp3", tmp)
	hideCmd(c)
	if err := c.Run(); err != nil {
		_ = os.Remove(tmp)
		return false
	}
	return os.Rename(tmp, out) == nil
}

func trimTranscodeCache(dir string) {
	ents, _ := os.ReadDir(dir)
	type f struct {
		p string
		m time.Time
		n int64
	}
	var fs []f
	var total int64
	for _, e := range ents {
		if i, err := e.Info(); err == nil && !e.IsDir() {
			fs = append(fs, f{filepath.Join(dir, e.Name()), i.ModTime(), i.Size()})
			total += i.Size()
		}
	}
	sort.Slice(fs, func(i, j int) bool { return fs[i].m.Before(fs[j].m) })
	for _, x := range fs {
		if total <= tcCacheMax {
			break
		}
		if time.Since(x.m) < time.Minute {
			continue
		}
		if os.Remove(x.p) == nil {
			total -= x.n
		}
	}
}

// Отдаёт сжатую копию, если её попросили и это возможно. true — ответ уже отправлен.
func serveTranscoded(w http.ResponseWriter, r *http.Request, t *Track) bool {
	br, _ := strconv.Atoi(r.URL.Query().Get("br"))
	if br == 0 {
		return false
	}
	p := transcoded(t, br)
	if p == "" {
		return false
	}
	f, err := os.Open(p)
	if err != nil {
		return false
	}
	defer f.Close()
	st, _ := f.Stat()
	w.Header().Set("Content-Type", "audio/mpeg")
	w.Header().Set("X-MM-Br", strconv.Itoa(br))
	http.ServeContent(w, r, "", st.ModTime(), f)
	return true
}
