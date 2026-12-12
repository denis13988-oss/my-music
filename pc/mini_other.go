//go:build !windows

package main

import "errors"

func openMini() error { return errors.New("мини-плеер есть только в Windows") }
