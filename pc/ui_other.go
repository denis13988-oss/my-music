//go:build !windows

package main

import "fmt"

const canPickFolder = false

func openPlayer() {}

func pickFolder() string { return "" }

func runUI() {
	fmt.Println("Сервер работает:", localURL())
	for _, a := range lanAddrs() {
		fmt.Println("В сети:", a)
	}
	select {}
}

func driveRoots() []string { return []string{"/tmp/droptest"} }
