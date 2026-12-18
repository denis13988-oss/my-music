// Запомненные аккаунты Soulseek: каждый вход, который сервер принял, сохраняется отдельно
// от soulseek.json (%APPDATA%\MusicServer\soulseek_accounts.json). Если настройки собьются
// или окажутся пустыми, рабочий логин с паролем не теряется: его видно на вкладке «Аккаунт»,
// можно скопировать или войти под ним одной кнопкой. Пароль отдаётся только самому ПК.
package main

import (
	"encoding/json"
	"net/http"
	"sort"
	"strings"
	"sync"
	"time"
)

type slskAccount struct {
	Username string `json:"username"`
	Password string `json:"password"`
	OkAt     int64  `json:"ok_at"` // когда сервер последний раз принял вход
}

var slskAccts struct {
	mu   sync.Mutex
	list []slskAccount
	read bool
}

const slskAcctFile = "soulseek_accounts.json"

func acctLoadLocked() {
	if slskAccts.read {
		return
	}
	slskAccts.read = true
	loadJSON(slskAcctFile, &slskAccts.list)
}

// Сохраняет вход, который сервер только что принял (новые и свежие — сверху).
func acctRemember(user, pass string) {
	if user == "" || pass == "" {
		return
	}
	slskAccts.mu.Lock()
	defer slskAccts.mu.Unlock()
	acctLoadLocked()
	out := []slskAccount{{Username: user, Password: pass, OkAt: time.Now().Unix()}}
	for _, a := range slskAccts.list {
		if !strings.EqualFold(a.Username, user) {
			out = append(out, a)
		}
	}
	if len(out) > 10 {
		out = out[:10]
	}
	slskAccts.list = out
	saveJSON(slskAcctFile, slskAccts.list)
}

func acctList() []slskAccount {
	slskAccts.mu.Lock()
	defer slskAccts.mu.Unlock()
	acctLoadLocked()
	out := append([]slskAccount{}, slskAccts.list...)
	sort.SliceStable(out, func(i, j int) bool { return out[i].OkAt > out[j].OkAt })
	return out
}

func acctFind(user string) *slskAccount {
	for _, a := range acctList() {
		if strings.EqualFold(a.Username, user) {
			return &a
		}
	}
	return nil
}

// Если в soulseek.json пусто (настройки потерялись), берём последний рабочий вход.
func acctFill(c *SlskConfig) {
	if c.Username != "" && c.Password != "" {
		return
	}
	if l := acctList(); len(l) > 0 {
		if c.Username == "" || strings.EqualFold(c.Username, l[0].Username) {
			c.Username, c.Password = l[0].Username, l[0].Password
		}
	}
}

func acctForget(user string) {
	slskAccts.mu.Lock()
	defer slskAccts.mu.Unlock()
	acctLoadLocked()
	out := slskAccts.list[:0:0]
	for _, a := range slskAccts.list {
		if !strings.EqualFold(a.Username, user) {
			out = append(out, a)
		}
	}
	slskAccts.list = out
	saveJSON(slskAcctFile, slskAccts.list)
}

// /api/slsk/account[/use|/forget] — только с самого ПК: здесь виден пароль.
func acctHandle(w http.ResponseWriter, r *http.Request, sub string) {
	if !isLocal(r) {
		writeJSON(w, 403, map[string]string{"error": "аккаунт Soulseek виден только в программе на ПК"})
		return
	}
	var body struct{ Username string }
	if r.Method == http.MethodPost {
		_ = json.NewDecoder(r.Body).Decode(&body)
	}
	switch {
	case sub == "" && r.Method == http.MethodGet:
	case sub == "/use" && r.Method == http.MethodPost:
		a := acctFind(body.Username)
		if a == nil {
			writeJSON(w, 404, map[string]string{"error": "такого сохранённого аккаунта нет"})
			return
		}
		slsk.mu.Lock()
		dir := slsk.cfg.Dir
		slsk.mu.Unlock()
		if err := slsk.configure(a.Username, a.Password, dir); err != nil {
			writeJSON(w, 400, map[string]string{"error": err.Error()})
			return
		}
	case sub == "/forget" && r.Method == http.MethodPost:
		acctForget(body.Username)
	default:
		writeJSON(w, 404, map[string]string{"error": "нет такого действия"})
		return
	}
	slsk.mu.Lock()
	cur := map[string]any{"username": slsk.cfg.Username, "password": slsk.cfg.Password,
		"state": slsk.state, "error": slsk.errText}
	slsk.mu.Unlock()
	writeJSON(w, 200, map[string]any{"current": cur, "accounts": acctList()})
}
