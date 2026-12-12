//go:build windows

package main

import (
	"fmt"
	"syscall"
	"unsafe"
)

// SHFILEOPSTRUCTW (64-битная раскладка, без упаковки).
type shFileOp struct {
	hwnd    uintptr
	wFunc   uint32
	pFrom   *uint16
	pTo     *uint16
	fFlags  uint16
	aborted int32
	nameMap uintptr
	title   *uint16
}

var procSHFileOperationW = syscall.NewLazyDLL("shell32.dll").NewProc("SHFileOperationW")

// Отправляет файлы в Корзину Windows (их можно восстановить оттуда).
func trashPaths(paths []string) error {
	const (
		foDelete          = 3
		fofSilent         = 0x0004
		fofNoConfirmation = 0x0010
		fofAllowUndo      = 0x0040
		fofNoErrorUI      = 0x0400
		fofWantNukeWarn   = 0x4000 // если Корзины нет (сетевой диск) — спросить, а не удалить молча
	)
	var buf []uint16
	for _, p := range paths {
		u, err := syscall.UTF16FromString(p)
		if err != nil {
			return err
		}
		buf = append(buf, u...) // UTF16FromString уже добавил нулевой символ
	}
	buf = append(buf, 0) // список заканчивается двумя нулями
	op := shFileOp{wFunc: foDelete, pFrom: &buf[0], fFlags: fofAllowUndo | fofNoConfirmation | fofSilent | fofNoErrorUI | fofWantNukeWarn}
	r, _, _ := procSHFileOperationW.Call(uintptr(unsafe.Pointer(&op)))
	if r != 0 {
		return fmt.Errorf("Windows не дал удалить файлы (код %#x)", r)
	}
	if op.aborted != 0 {
		return fmt.Errorf("удаление отменено")
	}
	return nil
}
