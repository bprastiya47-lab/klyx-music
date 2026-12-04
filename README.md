# TAKT v3.0.0 — Precision Audio Streaming, Offline Deck & Lingkar

**TAKT** adalah pemutar musik lintas platform (**Android APK**, **Windows Desktop**, dan **iPhone / Web App PWA**) yang **lokal-pertama** (tanpa akun, tanpa telemetri) dengan palet *Ruang Gelap Hangat + Spektrum Hidup*, tangga sumber audio berlapis, **TAKT Listen 3 lapis**, **Wrapped Lokal**, **Cadangan Terenkripsi AES-256-GCM**, serta **Lingkar (Berdua & Keluarga)** dengan **Mode Anak**.

## Fitur Utama
- **Tangga Sumber Berlapis**: Cache lokal → ekstraktor opsional di perangkat (NewPipeExtractor di Android / yt-dlp terpin SHA-256 di Windows) → Piped/Invidious dari perangkat → Sumber Pribadi opsional → server cadangan → katalog legal penuh (Audius, Jamendo CC, Internet Archive, Radio Browser) → YouTube IFrame resmi.
- **TAKT Listen (3 Lapis Gratis)**: Sidik jari akustik AcoustID, pencocokan lirik LRCLIB + Jaro-Winkler, dan AudD opsional — dilengkapi panel diagnostik jujur per lapis.
- **Editor Antrean & Offline Deck**: Undo/Redo 20 langkah, seret/urut, pilih banyak, hapus duplikat, riwayat terhapus, EQ 5-band, dan penyimpanan luring lokal.
- **Wrapped Lokal & Psikologi Musik**: Statistik dengar, streak harian, peta mood, dan lagu penyelamat — 100% dihitung di perangkat.
- **Lingkar & Mode Anak**: Dengar Bareng P2P tervalidasi skema ketat, Blend, Kirim Lagu, serta Mode Anak dengan PIN PBKDF2 dan batas waktu harian.

## Cara Mengunduh & Memasang (Gratis)
Buka halaman [**GitHub Releases**](../../releases) (sumber resmi beserta `SHA256SUMS.txt` dan atestasi build):
- **Windows**: Unduh `TAKT-Setup-3.0.x.exe` atau `TAKT-3.0.x-win.zip` (atau lewat `winget`, lihat [docs/WINGET.md](docs/WINGET.md)).
- **Android**: Unduh `TAKT-v3.0.x.apk` (id aplikasi tetap `id.my.ohternyatapedia.takt` sehingga dapat memperbarui versi lama). Mendukung pembaruan otomatis lewat **Obtainium** (`https://github.com/bprastiya47-lab/takt-music`) dan siap untuk **IzzyOnDroid** (lihat [docs/WINGET.md](docs/WINGET.md)).
- **iPhone / iPad**: Buka `https://takt-music.vercel.app` di Safari → tombol Bagikan → **Tambahkan ke Layar Utama** (Web App).

## Menjalankan & Menguji di Lokal
```bash
npm ci --legacy-peer-deps
npm run dev
```
Gerbang verifikasi:
```bash
npm run lint
npx vitest run
npm run security:smoke
npm run test:java
npm run android:check
npm run build
```

## Dokumentasi Keamanan, Privasi & Rilis
- [SECURITY.md](SECURITY.md) — Pelaporan kerentanan privat
- [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) — Model ancaman & analisis STRIDE
- [docs/AUDIT.md](docs/AUDIT.md) — Status penutupan temuan S1–S14 & F1–F4
- [docs/PRIVACY.md](docs/PRIVACY.md) — Kebijakan privasi lokal-pertama
- [docs/QA_MANUAL.md](docs/QA_MANUAL.md) — Rencana uji QA manual 44 langkah
- [docs/RELEASE.md](docs/RELEASE.md) — Panduan rilis & penguatan repo
- [docs/LICENSES.md](docs/LICENSES.md) — Lisensi GPL-3.0, LGPL, Unlicense, & atribusi

> **Pernyataan Sumber Pihak Ketiga**: TAKT adalah antarmuka pemutar audio dan **tidak** meng-host konten berhak cipta serta **tidak** mengklaim mengunduh konten dari YouTube. Ketersediaan aliran bergantung pada masing-masing penyedia pihak ketiga.
