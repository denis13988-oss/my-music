package main

import (
	"bufio"
	"bytes"
	"compress/zlib"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"sync/atomic"
	"testing"
	"time"
)

func ipU32(ip net.IP) uint32 {
	v := ip.To4()
	return uint32(v[0])<<24 | uint32(v[1])<<16 | uint32(v[2])<<8 | uint32(v[3])
}

// Полный путь на поддельных сервере и пользователе: вход, поиск (через обратное соединение),
// очередь на загрузку, приём файла по отдельному соединению.
func TestSlskSearchAndDownload(t *testing.T) {
	tmp := t.TempDir()
	mu.Lock()
	dataDir = tmp
	cfg.MusicDirs = nil
	mu.Unlock()
	content := bytes.Repeat([]byte("музыка"), 50000)
	const remote = `@@abcde\Music\Artist\Album\01 - Song.flac`

	peerLn, _ := net.Listen("tcp4", "127.0.0.1:0")
	peerPort := peerLn.Addr().(*net.TCPAddr).Port
	srvLn, _ := net.Listen("tcp4", "127.0.0.1:0")

	var clientPortA atomic.Uint32
	// ---- поддельный сервер ----
	go func() {
		c, err := srvLn.Accept()
		if err != nil {
			return
		}
		br := bufio.NewReader(c)
		code, body, _ := readMsg(br, 1<<20)
		r := &rbuf{b: body}
		if code != 1 || r.str() != "denis" || r.str() != "secret" || r.u32() != slskMajorVersion {
			t.Errorf("bad login")
		}
		var ok wbuf
		ok.boolean(true)
		ok.str("hi")
		ok.u32(ipU32(net.ParseIP("127.0.0.1")))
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
				clientPortA.Store(r.u32())
			case 26: // поиск: пользователь отвечает через обратное соединение
				token := r.u32()
				go func() {
					// пользователь просит клиента подключиться к нему самого (как за NAT)
					sl, _ := net.Listen("tcp4", "127.0.0.1:0")
					defer sl.Close()
					var ctp wbuf
					ctp.str("peer1")
					ctp.str("P")
					ctp.u32(ipU32(net.ParseIP("127.0.0.1")))
					ctp.u32(uint32(sl.Addr().(*net.TCPAddr).Port))
					ctp.u32(4242)
					ctp.boolean(false)
					writeMsg(c, 18, ctp.Bytes())
					pc, err := sl.Accept()
					if err != nil {
						t.Errorf("accept pierce: %v", err)
						return
					}
					code, body, _ := readInit(pc)
					if code != 0 || (&rbuf{b: body}).u32() != 4242 {
						t.Errorf("bad pierce")
						return
					}
					var res wbuf
					res.str("peer1")
					res.u32(token)
					res.u32(2)
					for _, f := range []string{remote, `@@abcde\Music\Artist\Album\cover.jpg`} {
						res.u8(1)
						res.str(f)
						res.u64(uint64(len(content)))
						res.str("")
						res.u32(2)
						res.u32(1)
						res.u32(215)
						res.u32(4)
						res.u32(44100)
					}
					res.boolean(true)
					res.u32(1000000)
					res.u32(0)
					res.u32(0)
					res.u32(0)
					var z bytes.Buffer
					zw := zlib.NewWriter(&z)
					zw.Write(res.Bytes())
					zw.Close()
					writeMsg(pc, 9, z.Bytes())
					time.Sleep(200 * time.Millisecond)
					pc.Close()
				}()
			case 3:
				user := r.str()
				var a wbuf
				a.str(user)
				a.u32(ipU32(net.ParseIP("127.0.0.1")))
				a.u32(uint32(peerPort))
				a.u32(0)
				a.u32(0)
				writeMsg(c, 3, a.Bytes())
			}
		}
	}()
	// ---- поддельный пользователь, у которого лежит файл ----
	go func() {
		c, err := peerLn.Accept()
		if err != nil {
			return
		}
		code, body, _ := readInit(c)
		r := &rbuf{b: body}
		if code != 1 || r.str() != "denis" || r.str() != "P" {
			t.Errorf("bad peer init")
			return
		}
		br := bufio.NewReader(c)
		code2, body2, _ := readMsg(br, 1<<20)
		if code2 != 43 || (&rbuf{b: body2}).str() != remote {
			t.Errorf("expected QueueUpload, got %d", code2)
			return
		}
		var tr wbuf
		tr.u32(1)
		tr.u32(55)
		tr.str(remote)
		tr.u64(uint64(len(content)))
		writeMsg(c, 40, tr.Bytes())
		for {
			code, body, err := readMsg(br, 1<<20)
			if err != nil {
				return
			}
			if code == 41 {
				r := &rbuf{b: body}
				if r.u32() != 55 || !r.boolean() {
					t.Errorf("transfer rejected")
					return
				}
				break
			}
		}
		fc, err := net.Dial("tcp4", "127.0.0.1:"+strconv.Itoa(int(clientPortA.Load())))
		if err != nil {
			t.Errorf("dial F: %v", err)
			return
		}
		var in wbuf
		in.str("peer1")
		in.str("F")
		in.u32(0)
		writeInit(fc, 1, in.Bytes())
		var tok wbuf
		tok.u32(55)
		fc.Write(tok.Bytes())
		var off [8]byte
		if _, err := fc.Read(off[:]); err != nil {
			t.Errorf("no offset")
		}
		fc.Write(content)
		time.Sleep(time.Second)
		fc.Close()
	}()

	// клиент мог уже запуститься в другом тесте: тогда просто переподключаем его к этому серверу
	slsk.mu.Lock()
	slskServerAddr = srvLn.Addr().String()
	slsk.cfg = SlskConfig{Username: "denis", Password: "secret", Dir: filepath.Join(tmp, "dl"), Port: slsk.cfg.Port}
	saveJSON("soulseek.json", slsk.cfg)
	started := slsk.listener != nil
	slsk.mu.Unlock()
	if started {
		slsk.reconnect()
	} else {
		slskStart()
	}

	waitFor(t, "online", func() bool { return slsk.status()["state"] == "online" && clientPortA.Load() != 0 })
	id, err := slsk.search("artist song")
	if err != nil {
		t.Fatal(err)
	}
	var items []SlskResult
	waitFor(t, "results", func() bool {
		items = slsk.results(id, 0)["items"].([]SlskResult)
		return len(items) > 0
	})
	if len(items) != 1 || items[0].Name != "01 - Song.flac" || items[0].Folder != "Artist / Album" || items[0].Rate != 44100 {
		t.Fatalf("bad results %+v", items)
	}
	if _, err := slsk.download(items[0].User, items[0].Path, items[0].Size); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "download", func() bool {
		l := slsk.downloadList()
		if len(l) == 1 && l[0].State == "failed" {
			t.Fatalf("failed: %s", l[0].Error)
		}
		return len(l) == 1 && l[0].State == "done"
	})
	// после загрузки сервер сам добавляет папку в библиотеку и обновляет её; ждём, пока это закончится,
	// чтобы следующие тесты не пересекались с этой работой
	time.Sleep(2500 * time.Millisecond)
	waitFor(t, "library scan", func() bool { mu.RLock(); defer mu.RUnlock(); return !scanning })
	time.Sleep(300 * time.Millisecond)
	got, err := os.ReadFile(filepath.Join(tmp, "dl", "Album", "01 - Song.flac"))
	if err != nil || !bytes.Equal(got, content) {
		t.Fatalf("file mismatch: %v", err)
	}
	if len(cfg.MusicDirs) != 1 {
		t.Fatalf("download dir not added to library: %v", cfg.MusicDirs)
	}
}

func waitFor(t *testing.T, what string, f func() bool) {
	t.Helper()
	for i := 0; i < 150; i++ {
		if f() {
			return
		}
		time.Sleep(100 * time.Millisecond)
	}
	t.Fatalf("timeout waiting for %s", what)
}
