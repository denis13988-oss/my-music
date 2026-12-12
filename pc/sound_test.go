package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestRGNum(t *testing.T) {
	for in, want := range map[string]float64{"-7.32 dB": -7.32, "+1.50 dB": 1.5, "0,988": 0.988, "-3.00 dB\x00": -3, " -3dB ": -3} {
		if v, ok := rgNum(in); !ok || v != want {
			t.Errorf("rgNum(%q) = %v %v", in, v, ok)
		}
	}
	if _, ok := rgNum("abc"); ok {
		t.Error("мусор распознан как число")
	}
}

func TestLoudFromRaw(t *testing.T) {
	l, ok := loudFromRaw(map[string]interface{}{"replaygain_track_gain": "-6.50 dB", "replaygain_track_peak": "0.98"})
	if !ok || l.LUFS != -11.5 || l.Peak != 0.98 || l.Src != "tag" {
		t.Fatalf("vorbis: %+v %v", l, ok)
	}
	l, ok = loudFromRaw(map[string]interface{}{"----:com.apple.iTunes:replaygain_track_gain": "+2.00 dB"})
	if !ok || l.LUFS != -20 {
		t.Fatalf("mp4: %+v %v", l, ok)
	}
	l, ok = loudFromRaw(map[string]interface{}{"R128_TRACK_GAIN": "-1280"}) // −5 дБ к −23 LUFS
	if !ok || l.LUFS != -18 {
		t.Fatalf("r128: %+v %v", l, ok)
	}
	if _, ok = loudFromRaw(map[string]interface{}{"TIT2": "песня"}); ok {
		t.Fatal("нашли громкость там, где её нет")
	}
}

// Минимальный mp3 с ID3v2.4 и кадрами TXXX.
func id3File(t *testing.T, dir string, txxx map[string]string) string {
	var frames []byte
	for k, v := range txxx {
		body := append([]byte{3}, []byte(k)...) // UTF-8
		body = append(body, 0)
		body = append(body, []byte(v)...)
		h := make([]byte, 10)
		copy(h, "TXXX")
		n := len(body)
		h[4], h[5], h[6], h[7] = byte(n>>21&0x7f), byte(n>>14&0x7f), byte(n>>7&0x7f), byte(n&0x7f)
		frames = append(frames, h...)
		frames = append(frames, body...)
	}
	n := len(frames)
	hdr := []byte{'I', 'D', '3', 4, 0, 0, byte(n >> 21 & 0x7f), byte(n >> 14 & 0x7f), byte(n >> 7 & 0x7f), byte(n & 0x7f)}
	data := append(hdr, frames...)
	data = append(data, make([]byte, 512)...)
	p := filepath.Join(dir, "a.mp3")
	if err := os.WriteFile(p, data, 0o644); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestSoundAPI(t *testing.T) {
	dir := t.TempDir()
	dataDir = dir
	mu.Lock()
	tracks = map[string]*Track{
		"tag":  {ID: "tag", path: id3File(t, dir, map[string]string{"REPLAYGAIN_TRACK_GAIN": "-4.00 dB", "REPLAYGAIN_TRACK_PEAK": "1.0"})},
		"none": {ID: "none", path: filepath.Join(dir, "нет.mp3")},
	}
	mu.Unlock()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !soundHandler(w, r) {
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()
	body := func(method, path, in string) string {
		req, _ := http.NewRequest(method, srv.URL+path, strings.NewReader(in))
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		b, _ := io.ReadAll(res.Body)
		return string(b)
	}
	if s := body("GET", "/api/loud/tag", ""); !strings.Contains(s, `"lufs":-14`) || !strings.Contains(s, `"src":"tag"`) {
		t.Fatalf("тег не прочитан: %s", s)
	}
	if s := body("GET", "/api/loud/todo", ""); !strings.Contains(s, `"ids":["none"]`) || !strings.Contains(s, `"done":1`) {
		t.Fatalf("todo: %s", s)
	}
	if s := body("POST", "/api/loud/none", `{"lufs":-9.123,"peak":0.99}`); !strings.Contains(s, "ok") {
		t.Fatalf("post: %s", s)
	}
	if s := body("POST", "/api/loud/tag", `{"lufs":-30,"dur":61.5}`); !strings.Contains(s, "ok") {
		t.Fatalf("post tag: %s", s)
	}
	if s := body("GET", "/api/loud?ids=tag,none,zzz", ""); !strings.Contains(s, `"lufs":-9.12`) || !strings.Contains(s, `"lufs":-14`) || !strings.Contains(s, `"dur":61.5`) || strings.Contains(s, "zzz") {
		t.Fatalf("пакетный запрос: %s", s)
	}
	if s := body("POST", "/api/loud/zzz", `{"lufs":-9}`); !strings.Contains(s, "нет такого") {
		t.Fatalf("чужой id: %s", s)
	}
	if s := body("GET", "/api/loud/todo", ""); !strings.Contains(s, `"ids":[]`) || !strings.Contains(s, `"done":2`) {
		t.Fatalf("todo после анализа: %s", s)
	}
	loudFlush()
	if b, err := os.ReadFile(filepath.Join(dir, loudFile)); err != nil || !strings.Contains(string(b), "scan") {
		t.Fatalf("не сохранилось: %s %v", b, err)
	}
	if soundHandler(httptest.NewRecorder(), httptest.NewRequest("GET", "/api/loudness", nil)) {
		t.Fatal("чужой путь")
	}
}
