#!/bin/sh
# Кросс-сборка MyMusicServer.exe из Linux/macOS / Cross-build MyMusicServer.exe from Linux/macOS (Go 1.22+)
set -e
cd "$(dirname "$0")/pc"
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-H windowsgui -s -w" -o ../MyMusicServer.exe .
echo "OK: MyMusicServer.exe"
