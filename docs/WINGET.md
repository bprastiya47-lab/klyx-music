# Distribusi Gratis KLYX (GitHub Releases, winget, Obtainium, IzzyOnDroid)

## 1. Windows (`winget`)
Setiap rilis tag `v*` pada `.github/workflows/build-installers.yml` secara otomatis memvalidasi dan menghasilkan manifest WinGet siap PR (`Ohternyatapedia.TAKT.yaml`) bersama `SHA256SUMS.txt` serta `latest.yml` untuk *delta auto-update* (`electron-updater`).

> **Kontinuitas Identitas Internal:** `PackageIdentifier` tetap `Ohternyatapedia.TAKT` agar pengguna lama yang memasang versi sebelumnya tetap menerima pembaruan otomatis tanpa konflik paket.

```yaml
PackageIdentifier: Ohternyatapedia.TAKT
PackageVersion: 7.2.0
PackageLocale: id-ID
Publisher: OHTERNYATAPEDIA
PackageName: KLYX
License: GPL-3.0-or-later
ShortDescription: Pemutar musik lintas platform lokal-pertama, aman, hemat kuota, & Offline Deck.
PackageUrl: https://github.com/bprastiya47-lab/takt-music
Installers:
  - Architecture: x64
    InstallerType: nullsoft
    InstallerUrl: https://github.com/bprastiya47-lab/takt-music/releases/download/v7.2.0/KLYX-Setup-7.2.0.exe
    InstallerSha256: <AUTO-FILLED-BY-RELEASE-WORKFLOW>
ManifestType: singleton
ManifestVersion: 1.6.0
```

## 2. Android (Obtainium & IzzyOnDroid)
- **Obtainium**: Tambahkan URL repo `https://github.com/bprastiya47-lab/takt-music` di aplikasi Obtainium untuk pembaruan APK otomatis langsung dari GitHub Releases.
- **IzzyOnDroid**: Ajukan repositori dengan menyertakan tautan `docs/LICENSES.md` (GPL-3.0 untuk NewPipeExtractor) dan bukti *reproducible/signed APK* dari GitHub Actions.

## 3. iPhone / iOS
- **Web App / PWA**: Buka `https://takt-music.vercel.app` dari Safari → Bagikan → *Tambahkan ke Layar Utama*.
- **Native Capacitor iOS Bridge**: Sumber Swift native tersedia di `ios/App/App/KlyxAudioEnginePlugin.swift` (`AVAudioEngine`, `MPNowPlayingInfoCenter`, `MPRemoteCommandCenter`) dan `KlyxBoostMapper.swift`.
