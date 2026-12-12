package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestNormLang(t *testing.T) {
	for in, want := range map[string]string{"uk-UA": "uk", "en_US.UTF-8": "en", "be": "ru", "ko": "en", "": "", "ZH-cn": "zh", "ja": "ja"} {
		if got := normLang(in); got != want {
			t.Errorf("normLang(%q) = %q, want %q", in, got, want)
		}
	}
	for _, l := range langNames {
		if _, ok := trayStrings[l]; !ok {
			t.Errorf("нет строк трея для %s", l)
		}
	}
}

func TestLangHandler(t *testing.T) {
	old := dataDir
	dataDir = t.TempDir()
	defer func() { dataDir = old }()
	t.Setenv("LANG", "de_DE.UTF-8")
	called := 0
	onLangChange = func() { called++ }
	defer func() { onLangChange = nil }()
	do := func(method, body string) (int, string) {
		w := httptest.NewRecorder()
		r := httptest.NewRequest(method, "/api/lang", strings.NewReader(body))
		if !langHandler(w, r) {
			t.Fatal("not handled")
		}
		return w.Code, w.Body.String()
	}
	if c, b := do(http.MethodGet, ""); c != 200 || !strings.Contains(b, `"de"`) {
		t.Fatalf("GET: %d %s", c, b)
	}
	if c, b := do(http.MethodPost, `{"lang":"uk"}`); c != 200 || !strings.Contains(b, `"uk"`) {
		t.Fatalf("POST uk: %d %s", c, b)
	}
	if trayText(5) != "Вихід" {
		t.Fatalf("tray: %s", trayText(5))
	}
	if c, _ := do(http.MethodPost, `{"lang":"xx"}`); c != 400 {
		t.Fatalf("POST xx: %d", c)
	}
	if c, b := do(http.MethodPost, `{"lang":""}`); c != 200 || !strings.Contains(b, `"de"`) {
		t.Fatalf("POST auto: %d %s", c, b)
	}
	if _, err := os.Stat(langFile()); !os.IsNotExist(err) {
		t.Fatal("lang.txt not removed")
	}
	if called != 2 {
		t.Fatalf("onLangChange called %d", called)
	}
	w := httptest.NewRecorder()
	if langHandler(w, httptest.NewRequest("GET", "/api/other", nil)) {
		t.Fatal("handled other path")
	}
}
