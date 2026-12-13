package main

// Папки библиотеки с треками внутри — для окна «Добавить треки» в плейлисте.
//	GET /api/playlists/folders — [{dir, name, rel, ids[]}] (ids — все треки папки и вложенных папок)

import (
	"net/http"
	"path/filepath"
	"sort"
	"strings"
)

type plFolder struct {
	Dir  string   `json:"dir"`
	Name string   `json:"name"`
	Rel  string   `json:"rel"`
	IDs  []string `json:"ids"`
	key  string
	sub  []*Track
}

func plFolders() []*plFolder {
	roots := libraryDirs()
	mu.RLock()
	m := map[string]*plFolder{}
	for _, t := range tracks {
		if t.path == "" {
			continue
		}
		root := ""
		for _, r := range roots {
			if inDir(t.path, r) && len(r) > len(root) {
				root = r
			}
		}
		if root == "" {
			continue
		}
		for d := filepath.Dir(t.path); ; d = filepath.Dir(d) {
			k := dirKey(d)
			f := m[k]
			if f == nil {
				rel, _ := filepath.Rel(filepath.Dir(root), d)
				f = &plFolder{Dir: d, Name: filepath.Base(d), Rel: filepath.ToSlash(rel), key: k}
				m[k] = f
			}
			f.sub = append(f.sub, t)
			if k == dirKey(root) || filepath.Dir(d) == d {
				break
			}
		}
	}
	mu.RUnlock()
	out := make([]*plFolder, 0, len(m))
	for _, f := range m {
		// по порядку файлов на диске: так треки альбома идут как в папке
		sort.Slice(f.sub, func(i, j int) bool { return strings.ToLower(f.sub[i].path) < strings.ToLower(f.sub[j].path) })
		f.IDs = make([]string, len(f.sub))
		for i, t := range f.sub {
			f.IDs[i] = t.ID
		}
		f.sub = nil
		out = append(out, f)
	}
	sort.Slice(out, func(i, j int) bool { return strings.ToLower(out[i].Rel) < strings.ToLower(out[j].Rel) })
	if len(out) > 5000 {
		out = out[:5000]
	}
	return out
}

func plFoldersHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeJSON(w, 405, map[string]string{"error": "метод не поддерживается"})
		return
	}
	writeJSONGz(w, r, plFolders())
}
