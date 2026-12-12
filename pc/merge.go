package main

// Ручное объединение исполнителей: «Death Grips feat. …» → «Death Grips».
// Хранится в %APPDATA%\MusicServer\merges.json (исполнитель из тегов → под кем показывать).
// Файлы и теги не трогаются: имя меняется только в памяти после обхода библиотеки,
// поэтому объединение сразу видно везде — в альбомах, радио, рекомендациях и статистике.

import (
	"encoding/json"
	"net/http"
	"sort"
	"strings"
)

var merges = map[string]string{} // исполнитель из тегов → под каким исполнителем показывать (под защитой mu)

// Исполнитель из тегов (до объединения).
func (t *Track) tagArt() string {
	if t.rawArt != "" {
		return t.rawArt
	}
	return t.Artist
}

// Под каким именем показывать исполнителя. Цепочки (A→B, B→C) разворачиваются, петли обрываются.
func mergedName(a string) string {
	seen := map[string]bool{}
	for !seen[a] {
		seen[a] = true
		to, ok := merges[a]
		if !ok || to == "" {
			break
		}
		a = to
	}
	return a
}

// Пересчитывает имена исполнителей у всех треков. Вызывать под mu.Lock.
func applyMergesLocked() {
	for _, t := range tracks {
		base := t.tagArt()
		t.rawArt = base
		t.Artist = mergedName(base)
		t.Orig = ""
		if t.Artist != base {
			t.Orig = base
		}
	}
}

// Присоединяет показанного исполнителя from к исполнителю to. Под mu.Lock.
func mergeLocked(from, to string) bool {
	to = mergedName(to)
	if from == "" || to == "" || from == to {
		return false
	}
	// всё, что сейчас показывается как from, переезжает к to; храним без цепочек
	moved := false
	for k := range merges {
		if mergedName(k) == from {
			merges[k] = to
			moved = true
		}
	}
	for _, t := range tracks {
		if t.Artist == from {
			merges[t.tagArt()] = to
			moved = true
		}
	}
	if !moved {
		merges[from] = to
	}
	delete(merges, to) // цель не должна указывать сама на себя
	applyMergesLocked()
	return true
}

// Возвращает исполнителя из тегов на место. Под mu.Lock.
func splitLocked(orig string) bool {
	if _, ok := merges[orig]; !ok {
		return false
	}
	delete(merges, orig)
	applyMergesLocked()
	return true
}

// Отделяет всех, кто был присоединён к target. Под mu.Lock.
func splitAllLocked(target string) int {
	n := 0
	for k := range merges {
		if k != target && mergedName(k) == target {
			delete(merges, k)
			n++
		}
	}
	if n > 0 {
		applyMergesLocked()
	}
	return n
}

type mergeItem struct {
	From string `json:"from"`
	To   string `json:"to"`
}

func mergeListLocked() []mergeItem {
	out := []mergeItem{}
	for k := range merges {
		if to := mergedName(k); to != k {
			out = append(out, mergeItem{k, to})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].To != out[j].To {
			return strings.ToLower(out[i].To) < strings.ToLower(out[j].To)
		}
		return strings.ToLower(out[i].From) < strings.ToLower(out[j].From)
	})
	return out
}

// GET /api/merges — список; POST /api/merges {from,to} | {split} | {split_all} | {set:[…]} | {reset}.
func mergeHandler(w http.ResponseWriter, r *http.Request) bool {
	if r.URL.Path != "/api/merges" {
		return false
	}
	switch r.Method {
	case http.MethodGet:
		mu.RLock()
		l := mergeListLocked()
		mu.RUnlock()
		writeJSON(w, 200, map[string]any{"merges": l})
	case http.MethodPost:
		var b struct {
			From     string      `json:"from"`
			To       string      `json:"to"`
			Split    string      `json:"split"`
			SplitAll string      `json:"split_all"`
			Set      []mergeItem `json:"set"` // вернуть прежний список целиком (кнопка «Отменить»)
			Reset    bool        `json:"reset"`
		}
		if json.NewDecoder(r.Body).Decode(&b) != nil {
			writeJSON(w, 400, map[string]string{"error": "плохой запрос"})
			return true
		}
		mu.Lock()
		ok := false
		switch {
		case b.Set != nil || b.Reset:
			merges = map[string]string{}
			for _, m := range b.Set {
				if m.From != "" && m.To != "" && m.From != m.To {
					merges[m.From] = m.To
				}
			}
			applyMergesLocked()
			ok = true
		case b.Split != "":
			ok = splitLocked(b.Split)
		case b.SplitAll != "":
			ok = splitAllLocked(b.SplitAll) > 0
		default:
			ok = mergeLocked(b.From, b.To)
		}
		if ok {
			saveJSON("merges.json", merges)
			enrichLocked() // жанры считаются по исполнителю
		}
		l := mergeListLocked()
		mu.Unlock()
		if !ok {
			writeJSON(w, 400, map[string]any{"error": "нечего менять", "merges": l})
			return true
		}
		writeJSON(w, 200, map[string]any{"ok": true, "merges": l})
	default:
		writeJSON(w, 405, map[string]string{"error": "метод не поддерживается"})
	}
	return true
}
