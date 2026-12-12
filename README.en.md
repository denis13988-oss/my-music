# My Music («Моя музыка»)

[Русская версия](README.md)

A home music player for Windows and Android. The PC app finds the music in your folders, presents it
like a streaming service and serves it to your phone over home Wi‑Fi. A built‑in Soulseek client helps
you find and download what your library is still missing.

![Home](docs/screenshots/home-en.png)

## Features

- **Library**: albums, artists, search; covers from tags, from the album folder or online (MusicBrainz / Cover Art Archive), or set your own.
- **Soulseek**: search and download through the Soulseek network with your own account; downloads land in the library right away.
- **Favorites and radio**: "My wave" learns from likes and skips, mixes by genre or artist, plus new tracks from the internet (Deezer, 30‑second previews).
- **Sound**: crossfade, gapless playback, loudness normalization (ReplayGain / R128 tags or its own measurement), Juicy Audio equalizer with a per‑genre auto preset.
- **Now playing**: a 3D vinyl sleeve or cassette you can spin with the mouse; a separate always‑on‑top mini player.
- **Stats and awards**: listening stats per week, month and year; each album earns an award by its most‑played track: gold (5 plays), platinum (15), multi‑platinum (25), diamond (40), rainbow (55) and Supernova (75).
- **Music corner (Room)**: your own room with a turntable, shelves for favourite albums (vinyl, cassette or CD), a desk, stickers, items, a cat and a street outside the window; it all reacts to the music. All art is drawn in code, see [docs/ROOM-ASSETS.txt](docs/ROOM-ASSETS.txt).
- **Phone and sync**: the Android app finds the PC on your home Wi‑Fi, plays in the background and syncs music both ways: what you download on the PC shows up on the phone and vice versa.
- **Themes and language**: 10 accent colours, dark, black (AMOLED) and light themes; 12 UI languages.
- **Artist merge**: drag one artist card onto another to merge "X feat. Y" into "X"; undo in one click.

| Radio | Room | Soulseek |
|---|---|---|
| ![](docs/screenshots/radio-en.png) | ![](docs/screenshots/room-en.png) | ![](docs/screenshots/slsk-en.png) |

| Now playing | Settings | Phone |
|---|---|---|
| ![](docs/screenshots/now-playing.png) | ![](docs/screenshots/set-en.png) | ![](docs/screenshots/phone.png) |

## Install

Get the files from [Releases](../../releases):

- **Windows 10/11**: download `MyMusicServer.exe` and run it, no installer needed. The player window uses WebView2 (built into Windows 11; without it the app opens in Microsoft Edge). Look for the tray icon.
- **Android 8+**: download `MyMusic.apk`, allow installs from unknown sources and install it. The phone and the PC must be on the same Wi‑Fi; the PC is found automatically.

App data lives in `%APPDATA%\MusicServer` (settings, stats, cover cache). The app deletes music files only when you ask, and only to the Windows Recycle Bin; new files (from Soulseek or the phone) go into the folder you choose.

## Build from source

Layout:

```
pc/        Windows server and windows (Go); pc/web/ is the UI (HTML/JS) shared by PC and phone
android/   Android app (Java, WebView), built without Gradle
docs/      screenshots and notes
```

### Windows (.exe)

Requires [Go](https://go.dev/dl/) 1.22 or newer.

```powershell
.\build-exe.ps1          # on Windows
./build-exe.sh           # or cross-compile from Linux / macOS
```

Tests: `cd pc && go test ./...`

### Android (.apk)

Requires JDK 8+ and the Android SDK (build-tools 35.0.0, platform android-34).

```sh
ANDROID_SDK=/path/to/sdk ./android/build.sh
```

Signing is configured with environment variables:

| Variable | Meaning |
|---|---|
| `MYMUSIC_KEYSTORE` | path to your keystore |
| `MYMUSIC_KEYSTORE_PASS` | keystore and key password |
| `MYMUSIC_KEY_ALIAS` | key alias (default `key`) |

Without them the script creates a local `android/debug.keystore`. Signing keys are never committed (`.gitignore`). An APK signed with a different key cannot be installed over an existing install: uninstall the old app first.

## Network and privacy

The app runs locally. It only goes online for features you use: Soulseek (your account), covers (MusicBrainz, Cover Art Archive), recommendations and genres (Deezer API, no key or account), and remote access to the PC from the phone if you turn it on (Cloudflare Tunnel, ntfy.sh, public‑IP lookup services). The server on port 8090 is reachable from devices on your network; the phone connects after pairing.

## Soulseek and copyright

My Music includes a client for the [Soulseek](https://www.slsknet.org/) peer‑to‑peer network. The app does not host, provide or distribute any music itself: files are transferred directly between network users. **You are solely responsible for what you download and share, and for complying with copyright law and the laws of your country.** Use your own Soulseek account and follow the server rules.

This project is not affiliated with Soulseek, Deezer, MusicBrainz or Microsoft.

## License

[GNU GPL v3](LICENSE). You may use and modify the code, but any distributed version based on it must also be released under GPL v3 with its source code.

Copyright © 2026 denis13988-oss
