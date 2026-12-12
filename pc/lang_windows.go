//go:build windows

package main

import "syscall"

// sysLang: язык интерфейса Windows ("uk", "en", …) по GetUserDefaultUILanguage.
func sysLang() string {
	proc := syscall.NewLazyDLL("kernel32.dll").NewProc("GetUserDefaultUILanguage")
	if proc.Find() != nil {
		return ""
	}
	id, _, _ := proc.Call()
	switch id & 0x3ff { // основной язык из LANGID
	case 0x19:
		return "ru"
	case 0x22:
		return "uk"
	case 0x09:
		return "en"
	case 0x07:
		return "de"
	case 0x0a:
		return "es"
	case 0x0c:
		return "fr"
	case 0x10:
		return "it"
	case 0x16:
		return "pt"
	case 0x15:
		return "pl"
	case 0x1f:
		return "tr"
	case 0x04:
		return "zh"
	case 0x11:
		return "ja"
	case 0x23, 0x3f, 0x40, 0x43, 0x28:
		return "ru" // белорусский, казахский, киргизский, узбекский, таджикский
	}
	return "en"
}
