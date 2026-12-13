package main

// Плейлисты пользователя: хранятся на ПК (%APPDATA%\MusicServer\playlists.json),
// телефон видит те же самые и без связи работает с копией (правки копит и досылает).
//
//	GET  /api/playlists — [{id, name, ids[], created, updated}]
//	POST /api/playlists — одна правка {op, ...} или пачка {ops:[...]} (так телефон досылает накопленное)
//	   op: create {name, ids?, cid?} · rename {id, name} · delete {id}
//	       add {id, ids} · remove {id, ids} · set {id, ids} (новый порядок)
//	   ответ: {ok, id?, added?, list}

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

type Playlist struct {
	ID      string   `json:"id"`
	Name    string   `json:"name"`
	IDs     []string `json:"ids"`
	Created int64    `json:"created"`
	Updated int64    `json:"updated"`
}

type plOp struct {
	Op   string   `json:"op"`
	ID   string   `json:"id"`
	CID  string   `json:"cid"`
	Name string   `json:"name"`
	IDs  []string `json:"ids"`
}

var (
	plMu      sync.Mutex
	playlists []*Playlist
	plIDRe    = regexp.MustCompile(`^[a-z0-9]{6,32}$`)
)

const plMaxTracks = 10000

func loadPlaylists() {
	plMu.Lock()
	defer plMu.Unlock()
	playlists = nil
	loadJSON("playlists.json", &playlists)
	out := playlists[:0]
	for _, p := range playlists {
		if p != nil && p.ID != "" {
			if p.IDs == nil {
				p.IDs = []string{}
			}
			out = append(out, p)
		}
	}
	playlists = out
}

func plFind(id string) *Playlist {
	for _, p := range playlists {
		if p.ID == id {
			return p
		}
	}
	return nil
}

func plNewID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return "p" + hex.EncodeToString(b)
}

func plName(s string) string {
	s = strings.Join(strings.Fields(s), " ")
	if utf8.RuneCountInString(s) > 100 {
		s = string([]rune(s)[:100])
	}
	return s
}

// Только похожие на номер трека строки, без повторов внутри одного запроса.
func plClean(ids []string) []string {
	out := make([]string, 0, len(ids))
	seen := map[string]bool{}
	for _, id := range ids {
		if id == "" || len(id) > 64 || seen[id] {
			continue
		}
		seen[id] = true
		out = append(out, id)
	}
	return out
}

// plApply выполняет одну правку. Вызывать под plMu.
func plApply(o plOp, now int64) (map[string]any, string) {
	res := map[string]any{}
	switch o.Op {
	case "create":
		name := plName(o.Name)
		if name == "" {
			return nil, "нужно название"
		}
		id := o.CID
		if id != "" && plFind(id) != nil { // повторная досылка того же создания
			res["id"] = id
			return res, ""
		}
		if !plIDRe.MatchString(id) {
			id = plNewID()
		}
		p := &Playlist{ID: id, Name: name, IDs: plClean(o.IDs), Created: now, Updated: now}
		if len(p.IDs) > plMaxTracks {
			p.IDs = p.IDs[:plMaxTracks]
		}
		playlists = append(playlists, p)
		res["id"] = id
		return res, ""
	}
	p := plFind(o.ID)
	if p == nil {
		if o.Op == "delete" {
			return res, "" // уже удалён
		}
		return nil, "нет такого плейлиста"
	}
	switch o.Op {
	case "rename":
		name := plName(o.Name)
		if name == "" {
			return nil, "нужно название"
		}
		p.Name = name
	case "delete":
		for i, x := range playlists {
			if x == p {
				playlists = append(playlists[:i], playlists[i+1:]...)
				break
			}
		}
		return res, ""
	case "add":
		have := map[string]bool{}
		for _, id := range p.IDs {
			have[id] = true
		}
		n := 0
		for _, id := range plClean(o.IDs) {
			if !have[id] && len(p.IDs) < plMaxTracks {
				p.IDs = append(p.IDs, id)
				have[id] = true
				n++
			}
		}
		res["added"] = n
	case "remove":
		del := map[string]bool{}
		for _, id := range o.IDs {
			del[id] = true
		}
		keep := p.IDs[:0]
		for _, id := range p.IDs {
			if !del[id] {
				keep = append(keep, id)
			}
		}
		p.IDs = keep
	case "set":
		// Новый порядок. Треки, которых нет в списке, но были в плейлисте, не теряем: они идут в конец
		// (их могли добавить с другого устройства, пока этот список был у телефона без связи).
		ids := plClean(o.IDs)
		was := map[string]bool{}
		for _, id := range p.IDs {
			was[id] = true
		}
		in := map[string]bool{}
		out := make([]string, 0, len(p.IDs))
		for _, id := range ids {
			if was[id] {
				out = append(out, id)
				in[id] = true
			}
		}
		for _, id := range p.IDs {
			if !in[id] {
				out = append(out, id)
			}
		}
		p.IDs = out
	default:
		return nil, "неизвестная правка"
	}
	p.Updated = now
	return res, ""
}

func plList() []*Playlist {
	out := make([]*Playlist, len(playlists))
	for i, p := range playlists {
		c := *p
		c.IDs = append([]string{}, p.IDs...)
		out[i] = &c
	}
	return out
}

// Треки во всех плейлистах (для синхронизации с телефоном).
func plTrackSet() map[string]bool {
	plMu.Lock()
	defer plMu.Unlock()
	m := map[string]bool{}
	for _, p := range playlists {
		for _, id := range p.IDs {
			m[id] = true
		}
	}
	return m
}

func playlistsHandler(w http.ResponseWriter, r *http.Request) bool {
	if r.URL.Path == "/api/playlists/folders" { // папки для окна «Добавить треки» (pl_folders.go)
		w.Header().Set("Access-Control-Allow-Origin", "*")
		plFoldersHandler(w, r)
		return true
	}
	if r.URL.Path != "/api/playlists" {
		return false
	}
	w.Header().Set("Access-Control-Allow-Origin", "*")
	switch r.Method {
	case http.MethodGet:
		plMu.Lock()
		list := plList()
		plMu.Unlock()
		writeJSON(w, 200, list)
	case http.MethodPost:
		body, _ := io.ReadAll(io.LimitReader(r.Body, 8<<20))
		var b struct {
			plOp
			Ops []plOp `json:"ops"`
		}
		if json.Unmarshal(body, &b) != nil {
			writeJSON(w, 400, map[string]string{"error": "неверный запрос"})
			return true
		}
		ops := b.Ops
		single := ops == nil
		if single {
			ops = []plOp{b.plOp}
		}
		now := time.Now().Unix()
		plMu.Lock()
		var res map[string]any
		var errs []string
		for _, o := range ops {
			x, e := plApply(o, now)
			if e != "" {
				errs = append(errs, e)
				continue
			}
			res = x
		}
		saveJSON("playlists.json", playlists)
		list := plList()
		plMu.Unlock()
		out := map[string]any{"ok": true, "list": list}
		if single {
			if len(errs) > 0 {
				writeJSON(w, 400, map[string]any{"error": errs[0], "list": list})
				return true
			}
			for k, v := range res {
				out[k] = v
			}
		} else if len(errs) > 0 {
			out["skipped"] = len(errs) // пачка: что не применилось (плейлист удалён на ПК и т.п.), просто пропускаем
		}
		writeJSON(w, 200, out)
	default:
		writeJSON(w, 405, map[string]string{"error": "метод не поддерживается"})
	}
	return true
}
