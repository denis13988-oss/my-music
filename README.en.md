<p align="center">
  <img src="docs/banner.svg" alt="Supernova" width="100%">
</p>

<p align="center">
  <a href="../../releases/latest"><img src="https://img.shields.io/badge/version-1.6.13-8a3dff?style=for-the-badge" alt="Version 1.6.13"></a>
  <img src="https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?style=for-the-badge&logo=windows&logoColor=white" alt="Windows 10/11">
  <img src="https://img.shields.io/badge/Android-8%2B-3DDC84?style=for-the-badge&logo=android&logoColor=white" alt="Android 8+">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-blue?style=for-the-badge" alt="GPL-3.0"></a>
</p>

<p align="center">
  <a href="README.md">Русский</a> · <b>English</b>
</p>

<p align="center">
  <a href="../../releases/latest"><img src="https://img.shields.io/badge/%E2%AC%87%20Download%20for%20Windows%20and%20Android-8a3dff?style=for-the-badge" alt="Download" height="44"></a>
</p>

**Supernova** («Сверхновая», formerly My Music) is a home music player that turns a folder of MP3s and FLACs into a beautiful streaming‑style service. Album art, a "My wave" radio, stats with awards, a full‑screen 3D vinyl and your own music corner. Your Android phone plays the same library over home Wi‑Fi, and a built‑in Soulseek client finds what your library is still missing.

No subscriptions, no ads, no cloud: your music and your data stay with you.

<p align="center">
  <img src="docs/screenshots/home-en.jpg" alt="Home" width="100%">
</p>

## 📸 Screenshots

| Now playing: vinyl | Now playing: cassette |
|---|---|
| ![Vinyl](docs/screenshots/np-vinyl-en.jpg) | ![Cassette](docs/screenshots/np-cassette-en.jpg) |
| **Music corner** | **Stats and awards** |
| ![Music corner](docs/screenshots/room-playing-en.jpg) | ![Stats](docs/screenshots/stats-en.jpg) |
| **Light theme** | **Black theme (AMOLED)** |
| ![Light theme](docs/screenshots/theme-light-en.jpg) | ![AMOLED](docs/screenshots/theme-amoled-en.jpg) |
| **Radio** | **Soulseek** |
| ![Radio](docs/screenshots/radio-en.jpg) | ![Soulseek](docs/screenshots/slsk-en.jpg) |

<p align="center">
  <img src="docs/screenshots/phone-np-en.jpg" alt="Phone: now playing" width="300"><br>
  <sub>Phone: now playing</sub>
</p>

<p align="center">
  <img src="docs/screenshots/room.gif" alt="The music corner comes alive with the music" width="640"><br>
  <sub>The music corner comes alive with the music</sub>
</p>

## ✨ Features

- 🎵 **A streaming‑style library.** Albums, artists, search, your own playlists (synced with the phone), «Favourite tracks» with smart shuffle. Covers come from tags, the album folder or online (MusicBrainz / Cover Art Archive), or set your own.
- 🛒 **Bandcamp.** Search albums next to Soulseek and download free releases through Bandcamp's official free download (PC and phone). Paid releases open on the site.
- 🔎 **Soulseek built in.** Search and download through the Soulseek network with your own account; downloads show up in the library right away. Your account is remembered on the «Account» tab.
- 📻 **Radio and recommendations.** "My wave" learns from likes and skips. Mixes by genre and artist, plus new tracks from the internet with 30‑second previews (Deezer).
- 💿 **Full‑screen now playing.** A 3D vinyl sleeve or cassette you can spin with the mouse, and an always‑on‑top mini player.
- 🛋️ **Music corner.** A turntable, shelves for favourite albums (vinyl, cassette or CD), a desk with mini‑games, wall painting, fairy lights, «Beach» and «Forest» walks, stickers, items, a cat and a living street outside the window. It all reacts to the music, and every bit of art is drawn in code ([docs/ROOM-ASSETS.txt](docs/ROOM-ASSETS.txt)).
- 🏆 **Stats and awards.** Plays per week, month, year and all time, top tracks (a play counts after 30 seconds). Each album earns an award by its most‑played track: 🥇 gold (5), platinum (15), multi‑platinum (25), 💎 diamond (40), 🌈 rainbow (55) and ✨ Supernova (75 plays).
- 🎚️ **Sound.** Crossfade, gapless playback, loudness normalization (ReplayGain / R128 or its own measurement), Juicy Audio equalizer with a per‑genre auto preset.
- 📱 **Phone and sync.** The Android app finds the PC on your home network by itself, plays in the background, syncs music both ways and can download your whole library to the phone. You can search Soulseek right from the phone: the PC does the searching and downloading.
- 🎨 **Themes and languages.** 10 accent colours, dark, black (AMOLED) and light themes, 12 UI languages.
- 🧩 **A tidy library.** Drag one artist card onto another to merge "X feat. Y" into "X". Unwanted files go to the Windows Recycle Bin.

## ⬇️ Install

### Windows 10 / 11
1. Download `MyMusicServer.exe` from [Releases](../../releases/latest).
2. Run it. No installer needed; look for the tray icon.
3. Add your music folder in Settings, or just drop it onto the window.

### Android 8+
1. Download `MyMusic.apk` to your phone from [Releases](../../releases/latest).
2. Allow installs from unknown sources and install it.
3. Join the same Wi‑Fi as the PC: the PC app is found automatically.

## ❓ FAQ

<details>
<summary><b>Windows says "Windows protected your PC"</b></summary>

The exe isn't signed with a paid certificate, so SmartScreen doesn't know it. Click "More info" → "Run anyway". The source is open, so you can build the exe yourself.
</details>

<details>
<summary><b>The phone can't find the PC</b></summary>

Make sure both are on the same Wi‑Fi and the PC app is running. On first start Windows may ask about network access: allow it for private networks.
</details>

<details>
<summary><b>The APK won't install over the old version</b></summary>

The old app was signed with a different key. Uninstall it and install again.
</details>

<details>
<summary><b>Where are settings and stats kept? Does the app touch my music?</b></summary>

Everything is in `%APPDATA%\MusicServer`. The app deletes music files only when you ask, and only to the Recycle Bin. New files from Soulseek or the phone go into the folder you choose.
</details>

<details>
<summary><b>Do I need a Soulseek account?</b></summary>

Yes, your own. If the name is free, Soulseek creates it on first login. Everything else works without Soulseek.
</details>

## 🛠️ Build from source

```
pc/        Windows server and windows (Go); pc/web/ is the UI (HTML/JS) shared by PC and phone
android/   Android app (Java, WebView), built without Gradle
docs/      banner, screenshots, notes
```

**Windows (.exe)**, requires [Go](https://go.dev/dl/) 1.22+:

```powershell
.\build-exe.ps1          # on Windows
./build-exe.sh           # or cross-compile from Linux / macOS
cd pc; go test ./...     # tests
```

**Android (.apk)**, requires JDK 8+ and the Android SDK (build-tools 35.0.0, platform android-34):

```sh
ANDROID_SDK=/path/to/sdk ./android/build.sh
```

| Variable | Meaning |
|---|---|
| `MYMUSIC_KEYSTORE` | path to your keystore |
| `MYMUSIC_KEYSTORE_PASS` | keystore and key password |
| `MYMUSIC_KEY_ALIAS` | key alias (default `key`) |

Without them the script creates a local `android/debug.keystore`. Signing keys are never committed (`.gitignore`).

## 🔒 Network and privacy

The app runs locally. It only goes online for features you use: Soulseek (your account), covers (MusicBrainz, Cover Art Archive), recommendations and genres (Deezer API, no key or account), and remote access to the PC from the phone if you turn it on (Cloudflare Tunnel, ntfy.sh, public‑IP lookup services). The server on port 8090 is reachable from devices on your network; the phone connects after pairing.

## ⚖️ Soulseek and copyright

Supernova includes a client for the [Soulseek](https://www.slsknet.org/) peer‑to‑peer network. The app does not host, provide or distribute any music itself: files are transferred directly between network users. **You are solely responsible for what you download and share, and for complying with copyright law and the laws of your country.** Use your own Soulseek account and follow the server rules.

This project is not affiliated with Soulseek, Deezer, MusicBrainz or Microsoft.

## 🙏 Third‑party code

- [three.js](https://threejs.org/) (MIT) for the 3D mode of the music corner (on by default, the CSS version stays as an option), license: [pc/web/three.LICENSE.txt](pc/web/three.LICENSE.txt).
- Go libraries listed in [pc/go.mod](pc/go.mod): dhowden/tag, getlantern/systray, jchv/go-webview2, huin/goupnp, skip2/go-qrcode.

## 🤝 Contributing

The code is open: report bugs and ideas in [issues](../../issues/new/choose) and send code as pull requests. See [CONTRIBUTING.md](CONTRIBUTING.md). Report vulnerabilities privately: [SECURITY.md](SECURITY.md).

## 📄 License

[GNU GPL v3](LICENSE). You may use and modify the code, but any distributed version based on it must also be released under GPL v3 with its source code.

Copyright © 2026 denis13988-oss
