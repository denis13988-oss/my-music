# Сборка MyMusicServer.exe под Windows / Build MyMusicServer.exe on Windows (Go 1.22+)
$ErrorActionPreference = 'Stop'
Push-Location "$PSScriptRoot\pc"
$env:CGO_ENABLED = '0'; $env:GOOS = 'windows'; $env:GOARCH = 'amd64'
go build -trimpath -ldflags "-H windowsgui -s -w" -o ..\MyMusicServer.exe .
Pop-Location
Write-Host "OK: MyMusicServer.exe"
