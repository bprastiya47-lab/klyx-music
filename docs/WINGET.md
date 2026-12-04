# Distribusi Gratis TAKT (GitHub Releases, winget, Obtainium, IzzyOnDroid)

## 1. Windows (`winget`)
Setelah rilis GitHub `v3.0.x` diterbitkan beserta `SHA256SUMS.txt`, kirim PR ke `microsoft/winget-pkgs` dengan manifest berikut (ganti `<VERSION>` dan `<SHA256>`):

```yaml
PackageIdentifier: Ohternyatapedia.TAKT
PackageVersion: 3.0.0
PackageLocale: id-ID
Publisher: OHTERNYATAPEDIA
PackageName: TAKT
License: GPL-3.0-or-later
ShortDescription: Pemutar musik lintas platform lokal-pertama, aman, hemat kuota, & Offline Deck.
PackageUrl: https://github.com/bprastiya47-lab/takt-music
Installers:
  - Architecture: x64
    InstallerType: nullsoft
    InstallerUrl: https://github.com/bprastiya47-lab/takt-music/releases/download/v3.0.0/TAKT-Setup-3.0.0.exe
    InstallerSha256: <TODO-VERIFY-SHA256-FROM-RELEASE>
ManifestType: singleton
ManifestVersion: 1.6.0
```

## 2. Android (Obtainium & IzzyOnDroid)
- **Obtainium**: Tambahkan URL repo `https://github.com/bprastiya47-lab/takt-music` di aplikasi Obtainium untuk pembaruan APK otomatis langsung dari GitHub Releases.
- **IzzyOnDroid**: Ajukan repositori dengan menyertakan tautan `docs/LICENSES.md` (GPL-3.0 untuk NewPipeExtractor) dan bukti *reproducible/signed APK* dari GitHub Actions.

## 3. iPhone / iOS
Gunakan **Web App / PWA** langsung dari Safari (`https://takt-music.vercel.app`) → Bagikan → *Tambahkan ke Layar Utama*.
