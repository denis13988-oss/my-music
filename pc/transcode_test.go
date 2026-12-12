package main

import (
	"net/http/httptest"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestTranscodeStream(t *testing.T) {
	if _, err := exec.LookPath(ffmpegExe); err != nil {
		t.Skip("нет ffmpeg")
	}
	old := dataDir
	dataDir = t.TempDir()
	defer func() { dataDir = old }()
	src := filepath.Join(t.TempDir(), "a.wav")
	if err := exec.Command(ffmpegExe, "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=5", src).Run(); err != nil {
		t.Skip("ffmpeg не сгенерировал звук")
	}
	tr := &Track{ID: "abc123", Ext: ".wav", path: src, file: "a.wav"}
	mu.Lock()
	oldTracks := tracks
	tracks = map[string]*Track{tr.ID: tr}
	mu.Unlock()
	defer func() { mu.Lock(); tracks = oldTracks; mu.Unlock() }()

	get := func(q string, rng string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("GET", "/stream/abc123"+q, nil)
		if rng != "" {
			r.Header.Set("Range", rng)
		}
		w := httptest.NewRecorder()
		handler(w, r)
		return w
	}
	w := get("?br=64", "")
	if w.Code != 200 || w.Header().Get("Content-Type") != "audio/mpeg" || w.Header().Get("X-MM-Br") != "64" {
		t.Fatalf("сжатие: %d %v", w.Code, w.Header())
	}
	orig := get("", "")
	if w.Body.Len() >= orig.Body.Len()/4 {
		t.Fatalf("сжатый %d не меньше оригинала %d", w.Body.Len(), orig.Body.Len())
	}
	if p := get("?br=64", "bytes=100-199"); p.Code != 206 || p.Body.Len() != 100 {
		t.Fatalf("перемотка в сжатом: %d %d", p.Code, p.Body.Len())
	}
	if o := get("?br=77", ""); o.Header().Get("Content-Type") != "audio/wav" {
		t.Fatal("неизвестный битрейт — отдаём оригинал")
	}
	t.Setenv("MYMUSIC_NO_FFMPEG", "1")
	if o := get("?br=128", ""); o.Header().Get("Content-Type") != "audio/wav" {
		t.Fatal("без ffmpeg — оригинал")
	}
}
