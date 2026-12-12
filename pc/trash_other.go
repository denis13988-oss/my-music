//go:build !windows

package main

func trashPaths(paths []string) error { return errNoTrash }
