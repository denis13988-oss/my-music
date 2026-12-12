package main

// Уменьшенные обложки для телефона: /cover/{id}?s=160 отдаёт JPEG не больше 160×160.
// Полноразмерные картинки из тегов (бывает 3000×3000 и несколько МБ) телефон декодирует
// долго, и прокрутка списков дёргается. Готовые миниатюры лежат в covers/thumbs.

import (
	"bytes"
	"crypto/sha1"
	"fmt"
	"image"
	"image/draw"
	_ "image/gif"
	"image/jpeg"
	_ "image/png"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

var (
	thumbMu  sync.Mutex
	thumbEmb = map[string]bool{} // ключ файла трека → есть картинка в тегах
	thumbSem = make(chan struct{}, 3)
)

func thumbsDir() string { return filepath.Join(coversDir(), "thumbs") }

// Размер миниатюры из ?s=; 0 — отдать оригинал.
func thumbSize(r *http.Request) int {
	n, err := strconv.Atoi(r.URL.Query().Get("s"))
	if err != nil || n < 32 {
		return 0
	}
	if n > 1200 {
		n = 1200
	}
	return n
}

func fileKey(prefix, path string) (string, bool) {
	st, err := os.Stat(path)
	if err != nil {
		return "", false
	}
	return fmt.Sprintf("%s%x-%x-%x", prefix, sha1.Sum([]byte(path)), st.ModTime().UnixNano(), st.Size()), true
}

// Откуда брать обложку трека — в том же порядке, что serveCover.
func thumbSource(t *Track) (key string, load func() []byte) {
	readFile := func(p string) func() []byte {
		return func() []byte { b, _ := os.ReadFile(p); return b }
	}
	if fc := manualCoverFile(t.Album); fc != "" {
		if k, ok := fileKey("m", fc); ok {
			return k, readFile(fc)
		}
	}
	if k, ok := fileKey("e", t.path); ok {
		thumbMu.Lock()
		has, known := thumbEmb[k]
		thumbMu.Unlock()
		if !known {
			pic := embeddedPicture(t.path)
			has = pic != nil && len(pic.Data) > 0
			thumbMu.Lock()
			thumbEmb[k] = has
			thumbMu.Unlock()
		}
		if has {
			p := t.path
			return k, func() []byte {
				if pic := embeddedPicture(p); pic != nil {
					return pic.Data
				}
				return nil
			}
		}
	}
	if fc := folderCover(filepath.Dir(t.path)); fc != "" {
		if k, ok := fileKey("f", fc); ok {
			return k, readFile(fc)
		}
	}
	if fc := onlineCoverFile(t.tagArt(), t.tagAlb()); fc != "" {
		if k, ok := fileKey("o", fc); ok {
			return k, readFile(fc)
		}
	}
	return "", nil
}

// Отдаёт миниатюру; false — не получилось, тогда вызывающий отдаёт оригинал.
func serveCoverThumb(w http.ResponseWriter, r *http.Request, t *Track, n int) bool {
	key, load := thumbSource(t)
	if key == "" {
		return false
	}
	etag := fmt.Sprintf(`"t%x-%d"`, sha1.Sum([]byte(key)), n)
	w.Header().Set("Cache-Control", "max-age=600")
	w.Header().Set("ETag", etag)
	if strings.Contains(r.Header.Get("If-None-Match"), etag) {
		w.WriteHeader(http.StatusNotModified)
		return true
	}
	fn := filepath.Join(thumbsDir(), strings.Trim(etag, `"`)+".jpg")
	data, err := os.ReadFile(fn)
	if err != nil {
		thumbSem <- struct{}{}
		data = makeThumb(load(), n)
		<-thumbSem
		if data == nil {
			return false
		}
		_ = os.MkdirAll(thumbsDir(), 0o755)
		tmp := fn + ".tmp"
		if os.WriteFile(tmp, data, 0o644) == nil {
			_ = os.Rename(tmp, fn)
		}
	}
	w.Header().Set("Content-Type", "image/jpeg")
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(data))
	return true
}

// Уменьшает картинку до n по длинной стороне (усреднение по площади) и кодирует в JPEG.
func makeThumb(src []byte, n int) (out []byte) {
	if len(src) == 0 {
		return nil
	}
	defer func() {
		if recover() != nil {
			out = nil
		}
	}()
	img, _, err := image.Decode(bytes.NewReader(src))
	if err != nil {
		return nil
	}
	b := img.Bounds()
	sw, sh := b.Dx(), b.Dy()
	if sw <= 0 || sh <= 0 {
		return nil
	}
	dw, dh := n, n
	if sw >= sh {
		dh = max(1, n*sh/sw)
	} else {
		dw = max(1, n*sw/sh)
	}
	if sw <= dw && sh <= dh { // и так маленькая: только перекодируем (PNG/огромный JPEG → лёгкий JPEG)
		dw, dh = sw, sh
	}
	rgba, ok := img.(*image.RGBA)
	if !ok || rgba.Rect.Min != (image.Point{}) {
		rgba = image.NewRGBA(image.Rect(0, 0, sw, sh))
		draw.Draw(rgba, rgba.Rect, img, b.Min, draw.Src)
	}
	dst := image.NewRGBA(image.Rect(0, 0, dw, dh))
	for y := 0; y < dh; y++ {
		y0, y1 := y*sh/dh, (y+1)*sh/dh
		if y1 <= y0 {
			y1 = y0 + 1
		}
		for x := 0; x < dw; x++ {
			x0, x1 := x*sw/dw, (x+1)*sw/dw
			if x1 <= x0 {
				x1 = x0 + 1
			}
			var r, g, bl, a, c uint32
			for yy := y0; yy < y1; yy++ {
				i := yy*rgba.Stride + x0*4
				for xx := x0; xx < x1; xx++ {
					p := rgba.Pix[i : i+4 : i+4]
					r += uint32(p[0])
					g += uint32(p[1])
					bl += uint32(p[2])
					a += uint32(p[3])
					c++
					i += 4
				}
			}
			j := y*dst.Stride + x*4
			dst.Pix[j], dst.Pix[j+1], dst.Pix[j+2], dst.Pix[j+3] = uint8(r/c), uint8(g/c), uint8(bl/c), uint8(a/c)
		}
	}
	var buf bytes.Buffer
	if jpeg.Encode(&buf, dst, &jpeg.Options{Quality: 85}) != nil {
		return nil
	}
	return buf.Bytes()
}
