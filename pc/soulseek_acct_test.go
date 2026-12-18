package main

import (
	"net/http/httptest"
	"strings"
	"testing"
)

// Рабочий вход запоминается отдельно и возвращается, если настройки потерялись.
func TestSlskAccountsRemember(t *testing.T) {
	tmp := t.TempDir()
	mu.Lock()
	dataDir = tmp
	mu.Unlock()
	slskAccts.mu.Lock()
	slskAccts.list, slskAccts.read = nil, false
	slskAccts.mu.Unlock()

	acctRemember("TestUser", "pass1")
	acctRemember("other", "pass2")
	acctRemember("testuser", "pass3") // то же имя другим регистром — заменяет старую запись
	l := acctList()
	if len(l) != 2 || l[0].Username != "testuser" || l[0].Password != "pass3" {
		t.Fatalf("список: %+v", l)
	}
	// перечитывание с диска
	slskAccts.mu.Lock()
	slskAccts.list, slskAccts.read = nil, false
	slskAccts.mu.Unlock()
	var c SlskConfig
	acctFill(&c)
	if c.Username != "testuser" || c.Password != "pass3" {
		t.Fatalf("acctFill пустых настроек: %+v", c)
	}
	c = SlskConfig{Username: "2d", Password: "xx"}
	acctFill(&c)
	if c.Username != "2d" { // заполненные настройки не трогаем
		t.Fatalf("acctFill заменил чужие настройки: %+v", c)
	}
	acctForget("OTHER")
	if l := acctList(); len(l) != 1 {
		t.Fatalf("forget: %+v", l)
	}
	// снаружи (не с ПК) пароль не отдаётся
	req := httptest.NewRequest("GET", "/api/slsk/account", nil)
	req.RemoteAddr = "192.168.1.50:5555"
	w := httptest.NewRecorder()
	acctHandle(w, req, "")
	if w.Code != 403 || strings.Contains(w.Body.String(), "pass3") {
		t.Fatalf("доступ не с ПК: %d %s", w.Code, w.Body.String())
	}
	req = httptest.NewRequest("GET", "http://127.0.0.1:8090/api/slsk/account", nil)
	req.RemoteAddr = "127.0.0.1:5555"
	w = httptest.NewRecorder()
	acctHandle(w, req, "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), "pass3") {
		t.Fatalf("с ПК: %d %s", w.Code, w.Body.String())
	}
}
