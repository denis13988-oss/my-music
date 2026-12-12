//go:build windows

package main

import (
	_ "embed"
	"net/http"
	"os"
	"os/exec"
	"strings"
	"syscall"

	"github.com/getlantern/systray"
)

//go:embed icon.ico
var iconICO []byte

const canPickFolder = true

func hidden(name string, args ...string) *exec.Cmd {
	c := exec.Command(name, args...)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return c
}

var uiOwner bool // true в процессе, который держит сервер и значок в трее

// Открывает плеер своим окном без системной рамки (WebView2), иначе в Edge или обычном браузере.
func openPlayer() {
	if uiOwner {
		showMainWindow()
		return
	}
	// Второй запуск exe: просим уже работающую программу показать окно.
	pAllowForeground.Call(^uintptr(0)) // ASFW_ANY
	if resp, err := http.Post(localURL()+"/api/winshow", "application/json", nil); err == nil {
		resp.Body.Close()
		if resp.StatusCode == http.StatusOK {
			return
		}
	}
	openEdge(localURL(), "1280,820")
}

// Системный диалог выбора папки: окно проводника поверх плеера (folder_windows.go),
// а если оно недоступно — старое окно через PowerShell.
func pickFolder() string {
	if dir, ok := pickFolderNative("Выберите папку", ""); ok {
		return dir
	}
	ps := `[Console]::OutputEncoding=[Text.Encoding]::UTF8;` +
		`Add-Type -AssemblyName System.Windows.Forms;` +
		`$f=New-Object System.Windows.Forms.FolderBrowserDialog;` +
		`$f.Description='Папка с музыкой';` +
		`$w=New-Object System.Windows.Forms.Form;$w.TopMost=$true;` +
		`if($f.ShowDialog($w) -eq 'OK'){Write-Output $f.SelectedPath}`
	out, err := hidden("powershell", "-NoProfile", "-STA", "-Command", ps).Output()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}

func runUI() {
	uiOwner = true
	systray.Run(func() {
		systray.SetIcon(iconICO)
		systray.SetTitle(trayText(0))
		systray.SetTooltip(trayText(1))
		mOpen := systray.AddMenuItem(trayText(2), "")
		mPick := systray.AddMenuItem(trayText(3), "")
		mScan := systray.AddMenuItem(trayText(4), "")
		systray.AddSeparator()
		mQuit := systray.AddMenuItem(trayText(5), "")
		setLangHook(func() { // язык сменили в плеере
			systray.SetTitle(trayText(0))
			systray.SetTooltip(trayText(1))
			mOpen.SetTitle(trayText(2))
			mPick.SetTitle(trayText(3))
			mScan.SetTitle(trayText(4))
			mQuit.SetTitle(trayText(5))
		})
		openPlayer()
		go func() {
			for {
				select {
				case <-mOpen.ClickedCh:
					openPlayer()
				case <-mPick.ClickedCh:
					if dir := pickFolder(); dir != "" {
						_ = addMusicDir(dir)
					}
				case <-mScan.ClickedCh:
					go scan()
				case <-mQuit.ClickedCh:
					systray.Quit()
					return
				}
			}
		}()
	}, closeWindows)
}

// Корни всех дисков: C:\, D:\ и так далее.
func driveRoots() []string {
	var out []string
	for c := 'A'; c <= 'Z'; c++ {
		root := string(c) + ":\\"
		if _, err := os.Stat(root); err == nil {
			out = append(out, root)
		}
	}
	return out
}
