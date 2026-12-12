//go:build !windows

package main

import "os/exec"

func bcOpenURL(u string) error {
	return exec.Command("xdg-open", u).Start()
}
