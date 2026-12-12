//go:build windows

package main

// Окно выбора папки. Сервер работает в отдельном процессе без окон, а окно плеера
// принадлежит другому процессу, поэтому Windows не даёт серверу вывести своё окно
// на передний план: диалог открывался позади плеера и казалось, что ничего не происходит.
// Здесь системный диалог проводника (IFileOpenDialog) открывается от имени невидимого
// окна «поверх всех», которое мы сами выводим на передний план, — диалог всегда сверху.

import (
	"runtime"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

var (
	fdOle32            = syscall.NewLazyDLL("ole32.dll")
	fdShell32          = syscall.NewLazyDLL("shell32.dll")
	fdUser32           = syscall.NewLazyDLL("user32.dll")
	fdKernel32         = syscall.NewLazyDLL("kernel32.dll")
	fdCoInit           = fdOle32.NewProc("CoInitializeEx")
	fdCoUninit         = fdOle32.NewProc("CoUninitialize")
	fdCoCreate         = fdOle32.NewProc("CoCreateInstance")
	fdCoTaskMemFree    = fdOle32.NewProc("CoTaskMemFree")
	fdItemFromPath     = fdShell32.NewProc("SHCreateItemFromParsingName")
	fdCreateWindow     = fdUser32.NewProc("CreateWindowExW")
	fdDestroyWindow    = fdUser32.NewProc("DestroyWindow")
	fdShowWindow       = fdUser32.NewProc("ShowWindow")
	fdSetForeground    = fdUser32.NewProc("SetForegroundWindow")
	fdGetForeground    = fdUser32.NewProc("GetForegroundWindow")
	fdBringToTop       = fdUser32.NewProc("BringWindowToTop")
	fdGetWindowTID     = fdUser32.NewProc("GetWindowThreadProcessId")
	fdAttachInput      = fdUser32.NewProc("AttachThreadInput")
	fdGetCursorPos     = fdUser32.NewProc("GetCursorPos")
	fdMonitorFromPoint = fdUser32.NewProc("MonitorFromPoint")
	fdGetMonitorInfo   = fdUser32.NewProc("GetMonitorInfoW")
	fdGetCurThreadID   = fdKernel32.NewProc("GetCurrentThreadId")
	fdEnumWindows      = fdUser32.NewProc("EnumWindows")
	fdGetWindow        = fdUser32.NewProc("GetWindow")
	fdGetWindowRect    = fdUser32.NewProc("GetWindowRect")
	fdSetWindowPos     = fdUser32.NewProc("SetWindowPos")
	fdIsVisible        = fdUser32.NewProc("IsWindowVisible")
	fdGetClassName     = fdUser32.NewProc("GetClassNameW")
)

type fdGUID struct {
	D1     uint32
	D2, D3 uint16
	D4     [8]byte
}

var (
	clsidFileOpenDialog = fdGUID{0xDC1C5A9C, 0xE88A, 0x4DDE, [8]byte{0xA5, 0xA1, 0x60, 0xF8, 0x2A, 0x20, 0xAE, 0xF7}}
	iidFileOpenDialog   = fdGUID{0xD57C7288, 0xD4AD, 0x4768, [8]byte{0xBE, 0x02, 0x9D, 0x96, 0x95, 0x32, 0xD9, 0x60}}
	iidShellItem        = fdGUID{0x43826D1E, 0xE718, 0x42EE, [8]byte{0xBC, 0x55, 0xA1, 0xE2, 0x61, 0xC3, 0x7B, 0xFE}}
)

const (
	fosPickFolders     = 0x20
	fosForceFileSystem = 0x40
	fosPathMustExist   = 0x800
	sigdnFileSysPath   = 0x80058000
	hrCancelled        = 0x800704C7
)

// Номера методов в таблицах COM-интерфейсов.
const (
	vRelease        = 2
	vShow           = 3
	vSetOptions     = 9
	vGetOptions     = 10
	vSetFolder      = 12
	vSetTitle       = 17
	vSetOkLabel     = 18
	vGetResult      = 20
	vGetDisplayName = 5
)

func comCall(obj uintptr, idx int, args ...uintptr) uintptr {
	vtbl := *(*uintptr)(fdPtr(obj))
	fn := *(*uintptr)(fdPtr(vtbl + uintptr(idx)*unsafe.Sizeof(uintptr(0))))
	r, _, _ := syscall.SyscallN(fn, append([]uintptr{obj}, args...)...)
	return r
}

func fdPtr(u uintptr) unsafe.Pointer { return *(*unsafe.Pointer)(unsafe.Pointer(&u)) }

func utf16z(s string) *uint16 {
	p, _ := syscall.UTF16PtrFromString(s)
	return p
}

var pickMu sync.Mutex

type fdRect struct{ L, T, R, B int32 }

var (
	centerOwner uintptr
	centerFound uintptr
	centerCB    = syscall.NewCallback(func(h, _ uintptr) uintptr {
		// диалог — видимое окно класса #32770 нашего процесса
		var pid uint32
		fdGetWindowTID.Call(h, uintptr(unsafe.Pointer(&pid)))
		if pid != centerPID {
			return 1
		}
		if v, _, _ := fdIsVisible.Call(h); v == 0 {
			return 1
		}
		var cls [64]uint16
		fdGetClassName.Call(h, uintptr(unsafe.Pointer(&cls[0])), 64)
		if syscall.UTF16ToString(cls[:]) == "#32770" {
			centerFound = h
			return 0
		}
		return 1
	})
	centerPID = uint32(syscall.Getpid())
)

// Ставит диалог по центру рабочей области: Windows кладёт его от угла окна-владельца.
func centerDialog(owner uintptr, wa fdRect, stop <-chan struct{}) {
	for i := 0; i < 150; i++ {
		select {
		case <-stop:
			return
		case <-time.After(20 * time.Millisecond):
		}
		centerOwner, centerFound = owner, 0

		fdEnumWindows.Call(centerCB, 0)
		if h := centerFound; h != 0 {
			var r fdRect
			fdGetWindowRect.Call(h, uintptr(unsafe.Pointer(&r)))
			w, ht := r.R-r.L, r.B-r.T
			if w <= 0 || ht <= 0 {
				continue
			}
			x, y := (wa.L+wa.R-w)/2, (wa.T+wa.B-ht)/2
			fdSetWindowPos.Call(h, 0, uintptr(int(x)), uintptr(int(y)), 0, 0, 0x0001|0x0004|0x0010) // NOSIZE|NOZORDER|NOACTIVATE
			return
		}
	}
}

// Невидимое окно-владелец поверх всех окон, на мониторе, где сейчас курсор.
func pickOwner() (uintptr, fdRect) {
	var pt struct{ X, Y int32 }
	fdGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	mon, _, _ := fdMonitorFromPoint.Call(uintptr(uint32(pt.X))|uintptr(uint32(pt.Y))<<32, 2)
	mi := struct {
		Size          uint32
		Monitor, Work fdRect
		Flags         uint32
	}{Size: 40}
	fdGetMonitorInfo.Call(mon, uintptr(unsafe.Pointer(&mi)))
	x := (mi.Work.L + mi.Work.R) / 2
	y := (mi.Work.T + mi.Work.B) / 2
	const wsExTopmost, wsExToolWindow, wsPopup = 0x8, 0x80, 0x80000000
	h, _, _ := fdCreateWindow.Call(wsExTopmost|wsExToolWindow, uintptr(unsafe.Pointer(utf16z("STATIC"))),
		uintptr(unsafe.Pointer(utf16z("Моя музыка"))), wsPopup, uintptr(int(x)), uintptr(int(y)), 1, 1, 0, 0, 0, 0)
	if h == 0 {
		return 0, mi.Work
	}
	fdShowWindow.Call(h, 4) // SW_SHOWNOACTIVATE
	// Windows разрешает сменить активное окно тому, кто подключён к потоку текущего активного окна.
	fg, _, _ := fdGetForeground.Call()
	me, _, _ := fdGetCurThreadID.Call()
	var other uintptr
	if fg != 0 {
		other, _, _ = fdGetWindowTID.Call(fg, 0)
	}
	if other != 0 && other != me {
		fdAttachInput.Call(me, other, 1)
	}
	fdSetForeground.Call(h)
	fdBringToTop.Call(h)
	if other != 0 && other != me {
		fdAttachInput.Call(me, other, 0)
	}
	return h, mi.Work
}

// pickFolderNative показывает диалог выбора папки. ok=false — диалог показать не удалось.
func pickFolderNative(title, start string) (dir string, ok bool) {
	if !pickMu.TryLock() { // окно уже открыто: второй раз не открываем
		return "", true
	}
	defer pickMu.Unlock()
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if fdCoInit.Find() != nil || fdCoCreate.Find() != nil {
		return "", false
	}
	hr, _, _ := fdCoInit.Call(0, 2) // COINIT_APARTMENTTHREADED
	if hr == 0 || hr == 1 {         // S_OK или S_FALSE
		defer fdCoUninit.Call()
	}
	var dlg uintptr
	hr, _, _ = fdCoCreate.Call(uintptr(unsafe.Pointer(&clsidFileOpenDialog)), 0, 1, // CLSCTX_INPROC_SERVER
		uintptr(unsafe.Pointer(&iidFileOpenDialog)), uintptr(unsafe.Pointer(&dlg)))
	if int32(hr) < 0 || dlg == 0 {
		return "", false
	}
	defer comCall(dlg, vRelease)
	var opts uint32
	comCall(dlg, vGetOptions, uintptr(unsafe.Pointer(&opts)))
	comCall(dlg, vSetOptions, uintptr(opts|fosPickFolders|fosForceFileSystem|fosPathMustExist))
	comCall(dlg, vSetTitle, uintptr(unsafe.Pointer(utf16z(title))))
	comCall(dlg, vSetOkLabel, uintptr(unsafe.Pointer(utf16z("Выбрать эту папку"))))
	if start != "" && fdItemFromPath.Find() == nil {
		var item uintptr
		r, _, _ := fdItemFromPath.Call(uintptr(unsafe.Pointer(utf16z(start))), 0,
			uintptr(unsafe.Pointer(&iidShellItem)), uintptr(unsafe.Pointer(&item)))
		if int32(r) >= 0 && item != 0 {
			comCall(dlg, vSetFolder, item)
			comCall(item, vRelease)
		}
	}
	owner, wa := pickOwner()
	if owner != 0 {
		defer fdDestroyWindow.Call(owner)
		stop := make(chan struct{})
		defer close(stop)
		go centerDialog(owner, wa, stop)
	}
	hr = comCall(dlg, vShow, owner)
	if uint32(hr) == hrCancelled {
		return "", true
	}
	if int32(hr) < 0 {
		return "", false
	}
	var res uintptr
	if int32(comCall(dlg, vGetResult, uintptr(unsafe.Pointer(&res)))) < 0 || res == 0 {
		return "", true
	}
	defer comCall(res, vRelease)
	var name uintptr
	if int32(comCall(res, vGetDisplayName, sigdnFileSysPath, uintptr(unsafe.Pointer(&name)))) < 0 || name == 0 {
		return "", true
	}
	defer fdCoTaskMemFree.Call(name)
	var buf []uint16
	for p := name; ; p += 2 {
		c := *(*uint16)(fdPtr(p))
		if c == 0 {
			break
		}
		buf = append(buf, c)
		if len(buf) > 32767 {
			break
		}
	}
	return syscall.UTF16ToString(buf), true
}
