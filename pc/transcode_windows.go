//go:build windows

package main

import (
	"os/exec"
	"syscall"
)

const canInstallFFmpeg = true

func hideCmd(c *exec.Cmd) {
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
}

const ffmpegExe = "ffmpeg.exe"
