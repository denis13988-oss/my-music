//go:build windows

package main

// Окно плеера и мини-плеера на встроенном WebView2 без системной рамки:
// свою тёмную верхнюю полосу с кнопками рисует страница, а это окно умеет
// перетаскиваться, сворачиваться, разворачиваться и уходить во весь экран.
// Каждое окно работает в отдельном процессе (этот же exe с ключом --window),
// поэтому сбой окна не трогает сервер. Если WebView2 нет, открывается Edge, как раньше.

import (
	"encoding/binary"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"sync/atomic"
	"syscall"
	"time"
	"unsafe"

	"github.com/jchv/go-webview2"
)

var (
	wUser32            = syscall.NewLazyDLL("user32.dll")
	wKernel32          = syscall.NewLazyDLL("kernel32.dll")
	pSetWindowLongPtr  = wUser32.NewProc("SetWindowLongPtrW")
	pGetWindowLongPtr  = wUser32.NewProc("GetWindowLongPtrW")
	pCallWindowProc    = wUser32.NewProc("CallWindowProcW")
	pShowWindow        = wUser32.NewProc("ShowWindow")
	pIsZoomed          = wUser32.NewProc("IsZoomed")
	pIsIconic          = wUser32.NewProc("IsIconic")
	pPostMessage       = wUser32.NewProc("PostMessageW")
	pSendMessage       = wUser32.NewProc("SendMessageW")
	pReleaseCapture    = wUser32.NewProc("ReleaseCapture")
	pGetCursorPos      = wUser32.NewProc("GetCursorPos")
	pGetDpiForWindow   = wUser32.NewProc("GetDpiForWindow")
	pSysMetricsForDpi  = wUser32.NewProc("GetSystemMetricsForDpi")
	pSetDpiContext     = wUser32.NewProc("SetProcessDpiAwarenessContext")
	pMonitorFromWindow = wUser32.NewProc("MonitorFromWindow")
	pGetMonitorInfo    = wUser32.NewProc("GetMonitorInfoW")
	pGetPlacement      = wUser32.NewProc("GetWindowPlacement")
	pSetPlacement      = wUser32.NewProc("SetWindowPlacement")
	pCreateIconFromRes = wUser32.NewProc("CreateIconFromResourceEx")
	pGetWindowPID      = wUser32.NewProc("GetWindowThreadProcessId")
	pAllowForeground   = wUser32.NewProc("AllowSetForegroundWindow")
	pSetWindowText     = wUser32.NewProc("SetWindowTextW")
	pSetWindowPos      = wUser32.NewProc("SetWindowPos")
	pSetForeground     = wUser32.NewProc("SetForegroundWindow")
	pEnumWindows       = wUser32.NewProc("EnumWindows")
	pIsWindowVisible   = wUser32.NewProc("IsWindowVisible")
	pGetClassName      = wUser32.NewProc("GetClassNameW")
	pSetHook           = wUser32.NewProc("SetWindowsHookExW")
	pUnhook            = wUser32.NewProc("UnhookWindowsHookEx")
	pCallNextHook      = wUser32.NewProc("CallNextHookEx")
	pGetThreadID       = wKernel32.NewProc("GetCurrentThreadId")
)

const (
	wmNcCalcSize  = 0x0083
	wmNcLButtonDn = 0x00A1
	wmClose       = 0x0010
	wmSetIcon     = 0x0080
	swHide        = 0
	swShow        = 5
	closeForce    = 0x4D4D // wParam у WM_CLOSE: закрыть по-настоящему (выход из программы)
	htCaption     = 2
	swMinimize    = 6
	swMaximize    = 3
	swRestore     = 9
	swpNoSize     = 0x0001
	swpNoMove     = 0x0002
	swpNoZOrder   = 0x0004
	swpFrameChg   = 0x0020
	swpShow       = 0x0040
	swpNoOwnerZ   = 0x0200
	wsCaption     = 0x00C00000
	wsThickFrame  = 0x00040000
	gwlStyle      = ^uintptr(15) // -16
	gwlExStyle    = ^uintptr(19) // -20
	wsExToolWin   = 0x00000080
	wsExAppWin    = 0x00040000
	gwlpWndProc   = ^uintptr(3)  // -4
	hwndTopmost   = ^uintptr(0)  // -1
	hwndTop       = 0
)

type wRect struct{ L, T, R, B int32 }

type wMonitorInfo struct {
	Size          uint32
	Monitor, Work wRect
	Flags         uint32
}

type wPlacement struct {
	Length, Flags, ShowCmd uint32
	MinPos, MaxPos         struct{ X, Y int32 }
	Normal                 wRect
	Device                 wRect
}

// ---------- процесс окна (exe --window main|mini) ----------

var (
	frameHwnd  uintptr
	frameOld   uintptr
	frameFull  bool
	frameStyle uintptr
	framePlace wPlacement
	frameMain  bool        // это главное окно (не мини-плеер)
	frameKeep  atomic.Bool // страница просит не закрывать окно: играет музыка или открыт мини-плеер
	frameOnHid func()      // сообщает странице, что окно спрятано
	frameOnMin func(bool)  // окно свернули / развернули: страница рисует анимации реже (bg-js)
	frameMinim bool
)

// windowMode запускает окно, если exe вызван с ключом --window. Возвращает true, если это был процесс окна.
func windowMode() bool {
	if len(os.Args) < 3 || os.Args[1] != "--window" {
		return false
	}
	runWindow(os.Args[2] == "mini")
	return true
}

func dpiOf(h uintptr) int {
	if pGetDpiForWindow.Find() == nil {
		if d, _, _ := pGetDpiForWindow.Call(h); d > 0 {
			return int(d)
		}
	}
	return 96
}

func workArea(h uintptr) wRect {
	mi := wMonitorInfo{Size: uint32(unsafe.Sizeof(wMonitorInfo{}))}
	m, _, _ := pMonitorFromWindow.Call(h, 2) // MONITOR_DEFAULTTONEAREST
	pGetMonitorInfo.Call(m, uintptr(unsafe.Pointer(&mi)))
	return mi.Work
}

func monitorRect(h uintptr) wRect {
	mi := wMonitorInfo{Size: uint32(unsafe.Sizeof(wMonitorInfo{}))}
	m, _, _ := pMonitorFromWindow.Call(h, 2)
	pGetMonitorInfo.Call(m, uintptr(unsafe.Pointer(&mi)))
	return mi.Monitor
}

// ptrOf превращает адрес из сообщения Windows в указатель (память принадлежит системе, не Go).
func ptrOf(u uintptr) unsafe.Pointer { return *(*unsafe.Pointer)(unsafe.Pointer(&u)) }

func zoomed(h uintptr) bool { r, _, _ := pIsZoomed.Call(h); return r != 0 }

// Убирает системный заголовок: клиентская область начинается с самого верха окна,
// а невидимые рамки слева, справа и снизу остаются для изменения размера.
func frameProc(h, msg, wp, lp uintptr) uintptr {
	// Крестик / Alt+F4 у главного окна, пока играет музыка или открыт мини-плеер: окно только прячется
	// (и пропадает с панели задач), а страница со звуком живёт дальше. Вернуть — ярлык, трей или мини-плеер.
	if msg == wmClose && frameMain && wp != closeForce && frameKeep.Load() {
		if frameFull {
			setFull(false)
		}
		pShowWindow.Call(h, swHide)
		if frameOnHid != nil {
			frameOnHid()
		}
		return 0
	}
	if msg == 0x0005 && frameMain && frameOnMin != nil { // WM_SIZE: 1 = свёрнуто, 0/2 = обычное/развёрнуто
		if wp == 1 && !frameMinim {
			frameMinim = true
			frameOnMin(true)
		} else if (wp == 0 || wp == 2) && frameMinim {
			frameMinim = false
			frameOnMin(false)
		}
	}
	if msg == wmNcCalcSize && wp != 0 {
		if frameFull {
			return 0
		}
		rc := (*wRect)(ptrOf(lp))
		top := rc.T
		r, _, _ := pCallWindowProc.Call(frameOld, h, msg, wp, lp)
		rc.T = top
		if zoomed(h) { // развёрнутое окно выходит за экран на толщину рамки
			d := uintptr(dpiOf(h))
			fy, _, _ := pSysMetricsForDpi.Call(33, d) // SM_CYFRAME
			pb, _, _ := pSysMetricsForDpi.Call(92, d) // SM_CXPADDEDBORDER
			rc.T += int32(fy + pb)
		}
		return r
	}
	r, _, _ := pCallWindowProc.Call(frameOld, h, msg, wp, lp)
	return r
}

func setFull(on bool) {
	h := frameHwnd
	if on == frameFull || h == 0 {
		return
	}
	if on {
		framePlace = wPlacement{Length: uint32(unsafe.Sizeof(wPlacement{}))}
		pGetPlacement.Call(h, uintptr(unsafe.Pointer(&framePlace)))
		frameStyle, _, _ = pGetWindowLongPtr.Call(h, gwlStyle)
		frameFull = true
		pSetWindowLongPtr.Call(h, gwlStyle, frameStyle&^(wsCaption|wsThickFrame))
		m := monitorRect(h)
		pSetWindowPos.Call(h, hwndTop, uintptr(m.L), uintptr(m.T), uintptr(m.R-m.L), uintptr(m.B-m.T), swpFrameChg|swpNoOwnerZ|swpShow)
		return
	}
	frameFull = false
	pSetWindowLongPtr.Call(h, gwlStyle, frameStyle)
	pSetPlacement.Call(h, uintptr(unsafe.Pointer(&framePlace)))
	pSetWindowPos.Call(h, 0, 0, 0, 0, 0, swpNoMove|swpNoSize|swpNoZOrder|swpNoOwnerZ|swpFrameChg)
}

// Значок окна из icon.ico (самая большая картинка в файле).
func setWindowIcon(h uintptr) {
	ico := iconICO
	if len(ico) < 6 {
		return
	}
	n := int(binary.LittleEndian.Uint16(ico[4:]))
	best, bestW := -1, -1
	for i := 0; i < n && 6+16*i+16 <= len(ico); i++ {
		e := ico[6+16*i:]
		w := int(e[0])
		if w == 0 {
			w = 256
		}
		if w > bestW {
			best, bestW = i, w
		}
	}
	if best < 0 {
		return
	}
	e := ico[6+16*best:]
	size, off := binary.LittleEndian.Uint32(e[8:]), binary.LittleEndian.Uint32(e[12:])
	if uint64(off)+uint64(size) > uint64(len(ico)) {
		return
	}
	img := ico[off : off+size]
	for _, kind := range []uintptr{0, 1} { // ICON_SMALL, ICON_BIG
		hi, _, _ := pCreateIconFromRes.Call(uintptr(unsafe.Pointer(&img[0])), uintptr(size), 1, 0x00030000, 0, 0, 0)
		if hi != 0 {
			pSendMessage.Call(h, wmSetIcon, kind, hi)
		}
	}
}

func runWindow(mini bool) {
	if pSetDpiContext.Find() == nil {
		pSetDpiContext.Call(^uintptr(3)) // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4: чёткий текст на любом масштабе
	}
	base, err := os.UserConfigDir()
	if err != nil {
		base = "."
	}
	_ = os.Setenv("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "FF101014") // без белой вспышки при запуске
	title, url := "Сверхновая", localURL()+"/"
	if mini {
		title, url = miniTitle, localURL()+"/mini"
	}
	// Окно создаётся за пределами экрана, пока не готово, чтобы не мелькала системная рамка.
	hookCB := syscall.NewCallback(func(code, wp, lp uintptr) uintptr {
		if code == 3 { // HCBT_CREATEWND
			cs := *(**struct {
				Params, Inst, Menu, Parent uintptr
				Cy, Cx, Y, X               int32
			})(ptrOf(lp))
			if cs.Parent == 0 {
				cs.X, cs.Y = -32000, -32000
			}
		}
		r, _, _ := pCallNextHook.Call(0, code, wp, lp)
		return r
	})
	tid, _, _ := pGetThreadID.Call()
	hook, _, _ := pSetHook.Call(5, hookCB, 0, tid) // WH_CBT
	w := webview2.NewWithOptions(webview2.WebViewOptions{
		DataPath:      filepath.Join(base, "MusicServer", "webview2"),
		AutoFocus:     true,
		WindowOptions: webview2.WindowOptions{Title: title, Width: 1280, Height: 820},
	})
	if hook != 0 {
		pUnhook.Call(hook)
	}
	if w == nil {
		os.Exit(3) // нет WebView2: сервер откроет Edge
	}
	h := uintptr(w.Window())
	frameHwnd = h
	frameMain = !mini
	frameOnHid = func() { w.Dispatch(func() { w.Eval("window.mmBgSet&&window.mmBgSet('hide',true);window.mmOnHide&&window.mmOnHide()") }) }
	frameOnMin = func(on bool) {
		js := "window.mmBgSet&&window.mmBgSet('min',false)"
		if on {
			js = "window.mmBgSet&&window.mmBgSet('min',true)"
		}
		w.Dispatch(func() { w.Eval(js) })
	}
	setWindowIcon(h)
	frameOld, _, _ = pSetWindowLongPtr.Call(h, gwlpWndProc, syscall.NewCallback(frameProc))

	scale := func(v int) int { return v * dpiOf(h) / 96 }
	wa := workArea(h)
	if mini {
		ww, hh := scale(400), scale(112)
		w.SetSize(scale(260), scale(80), webview2.HintMin)
		// Виджет без кнопки на панели задач (и в Alt+Tab): играет музыка — внизу пусто.
		// Стиль меняем на спрятанном окне, иначе панель задач его не заметит.
		pShowWindow.Call(h, swHide)
		ex, _, _ := pGetWindowLongPtr.Call(h, gwlExStyle)
		pSetWindowLongPtr.Call(h, gwlExStyle, (ex|wsExToolWin)&^wsExAppWin)
		pSetWindowPos.Call(h, hwndTopmost, uintptr(int(wa.R)-ww-scale(16)), uintptr(int(wa.B)-hh-scale(16)), uintptr(ww), uintptr(hh), swpFrameChg|swpShow)
	} else {
		ww, hh := scale(1280), scale(820)
		if aw := int(wa.R - wa.L); ww > aw {
			ww = aw
		}
		if ah := int(wa.B - wa.T); hh > ah {
			hh = ah
		}
		w.SetSize(scale(420), scale(360), webview2.HintMin)
		x, y := int(wa.L)+(int(wa.R-wa.L)-ww)/2, int(wa.T)+(int(wa.B-wa.T)-hh)/2
		pSetWindowPos.Call(h, hwndTop, uintptr(x), uintptr(y), uintptr(ww), uintptr(hh), swpFrameChg|swpShow)
	}
	pSetForeground.Call(h)

	_ = w.Bind("mmWinDrag", func() {
		var pt struct{ X, Y int32 }
		pGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
		pReleaseCapture.Call()
		pPostMessage.Call(h, wmNcLButtonDn, htCaption, uintptr(uint16(pt.X))|uintptr(uint16(pt.Y))<<16)
	})
	_ = w.Bind("mmWinMin", func() { pShowWindow.Call(h, swMinimize) })
	_ = w.Bind("mmWinMax", func() bool {
		if frameFull {
			setFull(false)
		} else if zoomed(h) {
			pShowWindow.Call(h, swRestore)
		} else {
			pShowWindow.Call(h, swMaximize)
		}
		return zoomed(h)
	})
	_ = w.Bind("mmWinClose", func() { pPostMessage.Call(h, wmClose, 0, 0) })
	if !mini {
		_ = w.Bind("mmWinKeep", func(on bool) { frameKeep.Store(on) })
		_ = w.Bind("mmWinQuit", func() { pPostMessage.Call(h, wmClose, closeForce, 0) })
		_ = w.Bind("mmWinVisible", func() bool { r, _, _ := pIsWindowVisible.Call(h); return r != 0 })
	}
	_ = w.Bind("mmWinState", func() map[string]bool { return map[string]bool{"max": zoomed(h), "full": frameFull} })
	_ = w.Bind("mmWinFull", func(on bool) { setFull(on) })
	_ = w.Bind("mmWinTitle", func(t string) {
		if p, err := syscall.UTF16PtrFromString(t); err == nil {
			pSetWindowText.Call(h, uintptr(unsafe.Pointer(p)))
		}
	})
	w.Navigate(url)
	w.Run()
}

// ---------- сервер: запуск и поиск окон ----------

var (
	winMu    sync.Mutex
	winProcs = map[string]*os.Process{}
)

// Окно процесса pid с классом "webview". Обратный вызов создаётся один раз: их число в Go ограничено.
var (
	enumMu    sync.Mutex
	enumPID   uint32
	enumFound uintptr
	enumCB    = syscall.NewCallback(func(h, _ uintptr) uintptr {
		var p uint32
		pGetWindowPID.Call(h, uintptr(unsafe.Pointer(&p)))
		if p != enumPID {
			return 1
		}
		buf := make([]uint16, 64)
		n, _, _ := pGetClassName.Call(h, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
		if syscall.UTF16ToString(buf[:n]) == "webview" {
			enumFound = h
			return 0
		}
		return 1
	})
)

func windowOfPID(pid int) uintptr {
	enumMu.Lock()
	defer enumMu.Unlock()
	enumPID, enumFound = uint32(pid), 0
	pEnumWindows.Call(enumCB, 0)
	return enumFound
}

// Показывает уже открытое окно. false, если его нет.
func focusWindow(kind string) bool {
	winMu.Lock()
	p := winProcs[kind]
	winMu.Unlock()
	if p == nil {
		return false
	}
	h := windowOfPID(p.Pid)
	if h == 0 {
		return false
	}
	if r, _, _ := pIsWindowVisible.Call(h); r == 0 { // спрятано крестиком, пока играла музыка
		pShowWindow.Call(h, swShow)
	}
	if r, _, _ := pIsIconic.Call(h); r != 0 {
		pShowWindow.Call(h, swRestore)
	}
	pSetForeground.Call(h)
	return true
}

var errNoWebView = errors.New("окно WebView2 не запустилось")

// Запускает окно отдельным процессом. Если оно сразу упало (нет WebView2), вызывает fallback.
func spawnWindow(kind string, fallback func()) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	cmd := exec.Command(exe, "--window", kind)
	if err := cmd.Start(); err != nil {
		return err
	}
	pAllowForeground.Call(uintptr(cmd.Process.Pid))
	winMu.Lock()
	winProcs[kind] = cmd.Process
	winMu.Unlock()
	started := time.Now()
	go func() {
		err := cmd.Wait()
		winMu.Lock()
		if winProcs[kind] == cmd.Process {
			delete(winProcs, kind)
		}
		winMu.Unlock()
		if err != nil && time.Since(started) < 15*time.Second && fallback != nil {
			fallback()
		}
	}()
	return nil
}

func openEdge(url string, size string) {
	if hidden("cmd", "/c", "start", "", "msedge", "--app="+url, "--window-size="+size).Run() != nil {
		_ = hidden("rundll32", "url.dll,FileProtocolHandler", url).Start()
	}
}

// Открывает (или показывает) главное окно плеера.
func showMainWindow() {
	if focusWindow("main") {
		return
	}
	if spawnWindow("main", func() { openEdge(localURL(), "1280,820") }) != nil {
		openEdge(localURL(), "1280,820")
	}
}

// Закрывает окна при выходе из программы.
func closeWindows() {
	winMu.Lock()
	defer winMu.Unlock()
	for k, p := range winProcs {
		if h := windowOfPID(p.Pid); h != 0 {
			pPostMessage.Call(h, wmClose, closeForce, 0)
		}
		delete(winProcs, k)
	}
}
