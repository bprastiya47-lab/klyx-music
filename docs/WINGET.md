# Distribusi Gratis ReFourX (GitHub Releases, winget, Portable ZIP, Linux, Obtainium)

## 1. Windows (`winget`, NSIS Installer & Portable `.zip`)
Setiap rilis tag `v*` pada `.github/workflows/build-installers.yml` secara otomatis membangun:
- **Installer NSIS (`.exe`)** dengan *delta auto-update* (`electron-updater` + `latest.yml`),
- **Arsip Portable (`.zip`)** siap ekstrak tanpa instalasi sistem,
- **Manifest WinGet siap PR (`Ohternyatapedia.TAKT.yaml`)** bersama `SHA256SUMS.txt`.

> **Kontinuitas Identitas Internal:** `PackageIdentifier` tetap `Ohternyatapedia.TAKT` agar pengguna lama yang memasang versi sebelumnya (termasuk rilis terdahulu dengan `PackageName: KLYX`) tetap menerima pembaruan otomatis tanpa konflik paket.

```yaml
PackageIdentifier: Ohternyatapedia.TAKT
PackageVersion: 12.1.0
PackageLocale: id-ID
Publisher: OHTERNYATAPEDIA
PackageName: ReFourX
License: GPL-3.0-or-later
ShortDescription: Pemutar musik lintas platform lokal-pertama, aman, hemat kuota, & Offline Deck.
PackageUrl: https://github.com/bprastiya47-lab/klyx-music
Installers:
  - Architecture: x64
    InstallerType: nullsoft
    InstallerUrl: https://github.com/bprastiya47-lab/klyx-music/releases/download/v12.1.0/ReFourX-Setup-12.1.0.exe
    InstallerSha256: <AUTO-FILLED-BY-RELEASE-WORKFLOW>
ManifestType: singleton
ManifestVersion: 1.6.0
```

## 2. Linux (AppImage, `.deb`, `.rpm`, AUR & Flatpak)
Workflow rilis juga menyertakan paket Linux (`.AppImage`, `.deb`, `.rpm`) beserta `SHA256SUMS-linux.txt`. Panduan lengkap Wayland/Hyprland/Waybar/AUR tersedia di `docs/INSTALL-LINUX.md` dan template di `packaging/linux/`.

## 3. Android (Obtainium & IzzyOnDroid)
- **Obtainium**: Tambahkan URL repo `https://github.com/bprastiya47-lab/klyx-music` di aplikasi Obtainium untuk pembaruan APK otomatis langsung dari GitHub Releases.
- **IzzyOnDroid**: Ajukan repositori dengan menyertakan tautan `docs/LICENSES.md` (GPL-3.0 untuk NewPipeExtractor) dan bukti *reproducible/signed APK* dari GitHub Actions.

## 4. iPhone / iOS & Web PWA
- **Web App / PWA**: Buka `https://refourx.vercel.app` dari Safari/Chrome → *Tambahkan ke Layar Utama*. Mendukung Web Share Target dan pembukaan file audio lokal (`.mp3`, `.flac`, `.wav`, `.ogg`).
- **Native Capacitor iOS Bridge**: Sumber Swift native tersedia di `ios/App/App/KlyxAudioEnginePlugin.swift` (`AVAudioEngine`, `MPNowPlayingInfoCenter`, `MPRemoteCommandCenter`) dan `KlyxBoostMapper.swift`.
