//go:build !windows

package main

import "os/exec"

const canInstallFFmpeg = false

func hideCmd(c *exec.Cmd) {}

const ffmpegExe = "ffmpeg"
