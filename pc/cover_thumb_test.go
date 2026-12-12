package main

import (
	"bytes"
	"image"
	"image/color"
	"image/jpeg"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestCoverThumb(t *testing.T) {
	old := dataDir
	dataDir = t.TempDir()
	defer func() { dataDir = old }()
	dir := t.TempDir()
	src := image.NewRGBA(image.Rect(0, 0, 2000, 1500))
	for y := 0; y < 1500; y++ {
		for x := 0; x < 2000; x++ {
			src.Set(x, y, color.RGBA{uint8(x / 8), uint8(y / 6), 90, 255})
		}
	}
	var buf bytes.Buffer
	_ = jpeg.Encode(&buf, src, &jpeg.Options{Quality: 90})
	_ = os.WriteFile(filepath.Join(dir, "cover.jpg"), buf.Bytes(), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "1.mp3"), []byte("not really mp3"), 0o644)
	tr := &Track{ID: "x", Artist: "A", Album: "B", Cover: true, path: filepath.Join(dir, "1.mp3")}

	rec := httptest.NewRecorder()
	if !serveCoverThumb(rec, httptest.NewRequest("GET", "/cover/x?s=160", nil), tr, 160) || rec.Code != 200 {
		t.Fatalf("миниатюра не отдалась: %d", rec.Code)
	}
	im, err := jpeg.Decode(bytes.NewReader(rec.Body.Bytes()))
	if err != nil || im.Bounds().Dx() != 160 || im.Bounds().Dy() != 120 {
		t.Fatalf("размер миниатюры %v %v", im.Bounds(), err)
	}
	if rec.Body.Len() > buf.Len()/5 {
		t.Fatalf("миниатюра слишком большая: %d из %d", rec.Body.Len(), buf.Len())
	}
	c := im.At(80, 60).(color.YCbCr)
	r, g, b := color.YCbCrToRGB(c.Y, c.Cb, c.Cr)
	if absd(int(r), 125) > 12 || absd(int(g), 125) > 12 || absd(int(b), 90) > 12 {
		t.Fatalf("цвет в центре %d %d %d", r, g, b)
	}
	files, _ := os.ReadDir(thumbsDir())
	if len(files) != 1 {
		t.Fatalf("миниатюра не сохранилась в кэш: %d", len(files))
	}
	etag := rec.Header().Get("ETag")
	req := httptest.NewRequest("GET", "/cover/x?s=160", nil)
	req.Header.Set("If-None-Match", etag)
	rec = httptest.NewRecorder()
	serveCoverThumb(rec, req, tr, 160)
	if rec.Code != 304 {
		t.Fatalf("ждём 304, получили %d", rec.Code)
	}
	// новая обложка — новый ETag
	_ = os.WriteFile(filepath.Join(dir, "cover.jpg"), append(buf.Bytes(), 0), 0o644)
	rec = httptest.NewRecorder()
	serveCoverThumb(rec, req, tr, 160)
	if rec.Code != 200 || rec.Header().Get("ETag") == etag {
		t.Fatalf("смена обложки не учтена: %d", rec.Code)
	}
	// без обложки — false (отдаст обычный обработчик)
	tr2 := &Track{ID: "y", path: filepath.Join(t.TempDir(), "2.mp3")}
	if serveCoverThumb(httptest.NewRecorder(), httptest.NewRequest("GET", "/cover/y?s=160", nil), tr2, 160) {
		t.Fatal("без обложки ждём false")
	}
	if thumbSize(httptest.NewRequest("GET", "/cover/x?s=5000", nil)) != 1200 || thumbSize(httptest.NewRequest("GET", "/cover/x", nil)) != 0 {
		t.Fatal("thumbSize")
	}
}

func absd(a, b int) int {
	if a > b {
		return a - b
	}
	return b - a
}
