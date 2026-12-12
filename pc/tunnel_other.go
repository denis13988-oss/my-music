//go:build !windows

package main

import "os"

func bindToJob(p *os.Process) {}
