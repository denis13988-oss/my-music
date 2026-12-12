//go:build windows

package main

import (
	"errors"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

const miniTitle = "Мини-плеер · Моя музыка" // совпадает с <title> в web/mini.html

var (
	miniUser32        = syscall.NewLazyDLL("user32.dll")
	procEnumWindows   = miniUser32.NewProc("EnumWindows")
	procGetWindowText = miniUser32.NewProc("GetWindowTextW")
	procIsVisible     = miniUser32.NewProc("IsWindowVisible")
	procSetWindowPos  = miniUser32.NewProc("SetWindowPos")
	procSysParamInfo  = miniUser32.NewProc("SystemParametersInfoW")
	procSetForeground = miniUser32.NewProc("SetForegroundWindow")
	miniMu            sync.Mutex
	miniFound         uintptr
	miniEnumCB        = syscall.NewCallback(func(h, _ uintptr) uintptr {
		if v, _, _ := procIsVisible.Call(h); v == 0 {
			return 1
		}
		buf := make([]uint16, 256)
		n, _, _ := procGetWindowText.Call(h, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
		if n > 0 && strings.Contains(syscall.UTF16ToString(buf[:n]), miniTitle) {
			miniFound = h
			return 0
		}
		return 1
	})
)

// Ищет открытое окно мини-плеера.
func findMini() uintptr {
	miniMu.Lock()
	defer miniMu.Unlock()
	miniFound = 0
	procEnumWindows.Call(miniEnumCB, 0)
	return miniFound
}

// Ставит окно маленьким в правый нижний угол и закрепляет поверх всех окон.
func placeMini(h uintptr) {
	const w, ht, margin = 400, 118, 16
	var rc struct{ l, t, r, b int32 }
	procSysParamInfo.Call(0x30, 0, uintptr(unsafe.Pointer(&rc)), 0) // SPI_GETWORKAREA
	x, y := int(rc.r)-w-margin, int(rc.b)-ht-margin
	if rc.r == 0 {
		x, y = 100, 100
	}
	const hwndTopmost = ^uintptr(0)                                              // HWND_TOPMOST = -1
	procSetWindowPos.Call(h, hwndTopmost, uintptr(x), uintptr(y), w, ht, 0x0040) // SWP_SHOWWINDOW
}

func openMini() error {
	if focusWindow("mini") { // окно без рамки уже открыто
		return nil
	}
	if spawnWindow("mini", func() { _ = openMiniEdge() }) == nil {
		return nil
	}
	return openMiniEdge()
}

// Запасной вариант без WebView2: окно Edge, которое программа ставит поверх всех окон.
func openMiniEdge() error {
	if h := findMini(); h != 0 { // уже открыт: просто показываем
		placeMini(h)
		procSetForeground.Call(h)
		return nil
	}
	if hidden("cmd", "/c", "start", "", "msedge", "--app="+localURL()+"/mini").Run() != nil {
		return errors.New("не получилось открыть окно: нужен Microsoft Edge")
	}
	go func() {
		for i := 0; i < 60; i++ { // ждём окно до 9 секунд
			time.Sleep(150 * time.Millisecond)
			if h := findMini(); h != 0 {
				placeMini(h)
				time.Sleep(800 * time.Millisecond) // Edge иногда меняет размер после загрузки
				placeMini(h)
				return
			}
		}
	}()
	return nil
}
