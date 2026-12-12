//go:build !windows

package main

func windowMode() bool { return false }

func showMainWindow() {}

func closeWindows() {}
