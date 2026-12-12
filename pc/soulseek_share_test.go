package main

import (
	"bufio"
	"bytes"
	"compress/zlib"
	"encoding/binary"
	"encoding/json"
	"io"
	"net"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// Библиотека из настоящих файлов во временной папке; возвращает папку библиотеки.
func shareLib(t *testing.T, files map[string][]byte) string {
	t.Helper()
	lib := filepath.Join(t.TempDir(), "Моя музыка")
	mu.Lock()
	tracks = map[string]*Track{}
	cfg.MusicDirs = []string{lib}
	cfg.Library = ""
	mu.Unlock()
	n := 0
	for rel, data := range files {
		p := filepath.Join(lib, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, data, 0o644); err != nil {
			t.Fatal(err)
		}
		n++
		mu.Lock()
		tracks[rel] = &Track{ID: rel, path: p}
		mu.Unlock()
	}
	share.mu.Lock()
	share.cfg = ShareConfig{Enabled: true, Slots: 2, PerUser: 500}
	share.mu.Unlock()
	share.rebuild(true)
	return lib
}

func TestShareIndexAndMatch(t *testing.T) {
	if dataDir == "" {
		dataDir = t.TempDir()
	}
	lib := shareLib(t, map[string][]byte{
		"The Doors/L.A. Woman/01 - The Changeling.mp3":       []byte("a"),
		"The Doors/L.A. Woman/10 - Riders on the Storm.mp3":  []byte("bb"),
		"The Doors/Morrison Hotel/01 - Roadhouse Blues.flac": []byte("ccc"),
		"Death Grips/Exmilitary/02 - Spread Eagle.mp3":       []byte("dddd"),
	})
	share.mu.Lock()
	nf, nd := len(share.files), len(share.dirList)
	r1 := share.match("riders storm", 50)
	r2 := share.match("doors -storm", 50)
	r3 := share.match("doors nothinglikethis", 50)
	r4 := share.match("-doors", 50)
	r5 := share.match("ROADHOUSE", 50)
	share.mu.Unlock()
	sl := share.sharedList()
	if nf != 4 || nd != 3 {
		t.Fatalf("files %d dirs %d", nf, nd)
	}
	if len(r1) != 1 || r1[0].virt != `Моя музыка\The Doors\L.A. Woman\10 - Riders on the Storm.mp3` || r1[0].size != 2 {
		t.Fatalf("r1 %+v", r1)
	}
	if strings.Contains(r1[0].virt, filepath.Dir(lib)) {
		t.Fatalf("real path leaked: %s", r1[0].virt)
	}
	if len(r2) != 2 || len(r3) != 0 || len(r4) != 0 || len(r5) != 1 || r5[0].ext != "flac" {
		t.Fatalf("r2 %d r3 %d r4 %d r5 %d", len(r2), len(r3), len(r4), len(r5))
	}
	zr, err := zlib.NewReader(bytes.NewReader(sl))
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := io.ReadAll(zr)
	r := &rbuf{b: raw}
	if n := r.u32(); n != 3 {
		t.Fatalf("share list dirs %d", n)
	}
	// папку можно убрать из раздачи
	if err := share.configure(strings.NewReader(`{"dir":` + jsonStr(lib) + `,"shared":false}`)); err != nil {
		t.Fatal(err)
	}
	info := share.info()
	if info["files"].(int) != 0 || info["folders"].([]map[string]any)[0]["shared"].(bool) {
		t.Fatalf("exclude failed: %v", info)
	}
	_ = share.configure(strings.NewReader(`{"dir":` + jsonStr(lib) + `,"shared":true,"slots":3,"limit_kb":0}`))
	if info := share.info(); info["files"].(int) != 4 || info["slots"].(int) != 3 {
		t.Fatalf("include failed: %v", info)
	}
}

func jsonStr(s string) string {
	b, _ := json.Marshal(s)
	return string(b)
}

// Весь путь раздачи на поддельных сервере, «родителе» и пользователе: чужой поиск приходит
// через родителя, мы отвечаем, пользователь смотрит список папок, ставит файл в очередь и получает его.
func TestShareSearchAndUpload(t *testing.T) {
	if dataDir == "" {
		dataDir = t.TempDir()
	}
	content := bytes.Repeat([]byte("песня"), 70000)
	shareLib(t, map[string][]byte{
		"The Doors/L.A. Woman/10 - Riders on the Storm.mp3": content,
		"The Doors/L.A. Woman/01 - The Changeling.mp3":      []byte("x"),
	})
	const virt = `Моя музыка\The Doors\L.A. Woman\10 - Riders on the Storm.mp3`

	srvLn, _ := net.Listen("tcp4", "127.0.0.1:0")
	parLn, _ := net.Listen("tcp4", "127.0.0.1:0")
	seekLn, _ := net.Listen("tcp4", "127.0.0.1:0")
	defer srvLn.Close()
	defer parLn.Close()
	defer seekLn.Close()
	port := func(l net.Listener) uint32 { return uint32(l.Addr().(*net.TCPAddr).Port) }
	lo := ipU32(net.ParseIP("127.0.0.1"))
	var gotParent, announced atomic.Bool
	var listPort atomic.Uint32

	// ---- сервер ----
	go func() {
		c, err := srvLn.Accept()
		if err != nil {
			return
		}
		defer c.Close()
		br := bufio.NewReader(c)
		readMsg(br, 1<<20)
		var ok wbuf
		ok.boolean(true)
		ok.str("hi")
		ok.u32(lo)
		ok.str("x")
		ok.boolean(false)
		writeMsg(c, 1, ok.Bytes())
		for {
			code, body, err := readMsg(br, 1<<20)
			if err != nil {
				return
			}
			r := &rbuf{b: body}
			switch code {
			case 2:
				listPort.Store(r.u32())
			case 35:
				if r.u32() == 1 && r.u32() == 2 {
					announced.Store(true)
				}
			case 71:
				if r.boolean() { // ищем родителя: даём одного кандидата
					var ni wbuf
					ni.u32(1)
					ni.str("parent1")
					ni.u32(lo)
					ni.u32(port(parLn))
					writeMsg(c, 102, ni.Bytes())
				} else {
					gotParent.Store(true)
				}
			case 3:
				user := r.str()
				var a wbuf
				a.str(user)
				a.u32(lo)
				if user == "seeker" {
					a.u32(port(seekLn))
				} else {
					a.u32(0)
				}
				a.u32(0)
				a.u32(0)
				writeMsg(c, 3, a.Bytes())
			}
		}
	}()
	// ---- родитель в распределённой сети: пересылает чужой поиск ----
	go func() {
		c, err := parLn.Accept()
		if err != nil {
			return
		}
		defer c.Close()
		code, body, _ := readInit(c)
		r := &rbuf{b: body}
		if code != 1 || r.str() != "denis" || r.str() != "D" {
			t.Errorf("bad D init")
			return
		}
		dmsg := func(code uint8, b []byte) {
			var h [5]byte
			binary.LittleEndian.PutUint32(h[:4], uint32(len(b)+1))
			h[4] = code
			c.Write(append(h[:], b...))
		}
		var bl wbuf
		bl.u32(0)
		dmsg(4, bl.Bytes())
		time.Sleep(300 * time.Millisecond)
		for _, q := range []string{"nothing here", "riders storm"} {
			var s wbuf
			s.u32(1)
			s.str("seeker")
			s.u32(77)
			s.str(q)
			dmsg(3, s.Bytes())
		}
		time.Sleep(20 * time.Second)
	}()
	// ---- пользователь, который ищет и качает ----
	done := make(chan []byte, 1)
	go func() {
		c, err := seekLn.Accept()
		if err != nil {
			return
		}
		defer c.Close()
		icode, body, _ := readInit(c)
		r := &rbuf{b: body}
		if icode != 1 || r.str() != "denis" || r.str() != "P" {
			t.Errorf("bad P init")
			return
		}
		br := bufio.NewReader(c)
		code, body, err := readMsg(br, 1<<20)
		if err != nil || code != 9 {
			t.Errorf("expected search response, got %d %v", code, err)
			return
		}
		zr, _ := zlib.NewReader(bytes.NewReader(body))
		raw, _ := io.ReadAll(zr)
		r = &rbuf{b: raw}
		if r.str() != "denis" || r.u32() != 77 || r.u32() != 1 {
			t.Errorf("bad search response header")
			return
		}
		r.u8()
		if p := r.str(); p != virt {
			t.Errorf("bad path %q", p)
		}
		if r.u64() != uint64(len(content)) || r.str() != "mp3" {
			t.Errorf("bad size/ext")
		}
		writeMsg(c, 4, nil) // список папок
		code, body, _ = readMsg(br, 1<<20)
		if code != 5 {
			t.Errorf("expected share list, got %d", code)
		}
		var q wbuf
		q.str(`моя МУЗЫКА\The Doors\L.A. Woman\10 - Riders on the Storm.mp3`) // регистр не важен
		writeMsg(c, 43, q.Bytes())
		var token uint32
		for {
			code, body, err := readMsg(br, 1<<20)
			if err != nil {
				t.Errorf("no transfer request: %v", err)
				return
			}
			if code == 40 {
				r := &rbuf{b: body}
				if r.u32() != 1 {
					t.Errorf("bad direction")
				}
				token = r.u32()
				if r.str() != virt || r.u64() != uint64(len(content)) {
					t.Errorf("bad transfer request")
				}
				break
			}
		}
		var tr wbuf
		tr.u32(token)
		tr.boolean(true)
		writeMsg(c, 41, tr.Bytes())
		fc, err := seekLn.Accept()
		if err != nil {
			return
		}
		defer fc.Close()
		icode, body, _ = readInit(fc)
		r = &rbuf{b: body}
		if icode != 1 || r.str() != "denis" || r.str() != "F" {
			t.Errorf("bad F init")
			return
		}
		var tb [4]byte
		io.ReadFull(fc, tb[:])
		if binary.LittleEndian.Uint32(tb[:]) != token {
			t.Errorf("bad F token")
		}
		var off [8]byte
		binary.LittleEndian.PutUint64(off[:], 1000) // докачка с середины
		fc.Write(off[:])
		got := make([]byte, len(content)-1000)
		if _, err := io.ReadFull(fc, got); err != nil {
			t.Errorf("read file: %v", err)
		}
		done <- got
	}()

	slsk.mu.Lock()
	slskServerAddr = srvLn.Addr().String()
	slsk.cfg.Username, slsk.cfg.Password = "denis", "secret"
	if slsk.cfg.Dir == "" {
		slsk.cfg.Dir = t.TempDir()
	}
	started := slsk.listener != nil
	slsk.mu.Unlock()
	if started {
		slsk.reconnect()
	} else {
		slskStart()
	}
	waitFor(t, "online", func() bool { return slsk.status()["state"] == "online" })
	select {
	case got := <-done:
		if !bytes.Equal(got, content[1000:]) {
			t.Fatalf("content mismatch")
		}
	case <-time.After(15 * time.Second):
		t.Fatalf("upload timeout")
	}
	waitFor(t, "upload done", func() bool {
		ups := share.info()["uploads"].([]SlskUpload)
		return len(ups) == 1 && ups[0].State == "done"
	})
	if !gotParent.Load() || !announced.Load() {
		t.Fatalf("parent %v announced %v", gotParent.Load(), announced.Load())
	}
	info := share.info()
	if info["answered"].(int64) < 1 || info["searches"].(int64) < 2 {
		t.Fatalf("searches %v answered %v", info["searches"], info["answered"])
	}
	// отключаемся, чтобы следующие тесты не зависели от этой связи
	slsk.mu.Lock()
	slsk.cfg.Password = ""
	slsk.mu.Unlock()
	slsk.reconnect()
}
