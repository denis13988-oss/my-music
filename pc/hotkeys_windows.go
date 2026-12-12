//go:build windows

package main

import (
	"runtime"
	"strconv"
	"syscall"
	"unsafe"
)

var hotkeysOK = true

// Глобальные клавиши: Ctrl+Alt+1…0 запускают фразы оператора, Ctrl+Alt+Backspace останавливает.
// Работают поверх любых окон.
func hotkeys() {
	runtime.LockOSThread()
	user32 := syscall.NewLazyDLL("user32.dll")
	register := user32.NewProc("RegisterHotKey")
	getMessage := user32.NewProc("GetMessageW")
	const modAlt, modCtrl, modNoRepeat, wmHotkey = 0x1, 0x2, 0x4000, 0x0312
	for i := 1; i <= 10; i++ {
		vk := uintptr(0x30 + i%10) // клавиши 1..9, затем 0 для десятого слота
		register.Call(0, uintptr(i), modAlt|modCtrl|modNoRepeat, vk)
	}
	register.Call(0, 11, modAlt|modCtrl|modNoRepeat, 0x08) // Ctrl+Alt+Backspace: остановить фразу
	var msg struct {
		hwnd    uintptr
		message uint32
		wParam  uintptr
		lParam  uintptr
		time    uint32
		x, y    int32
	}
	for {
		r, _, _ := getMessage.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
		if int32(r) <= 0 {
			return
		}
		if msg.message == wmHotkey {
			if msg.wParam == 11 {
				publish("stop")
			} else {
				publish(strconv.Itoa(int(msg.wParam)))
			}
		}
	}
}
