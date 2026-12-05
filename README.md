# KLYX v7.0.0 — Musik Apa Pun, Gratis, di Semua Perangkat

**KLYX** *(sebelumnya tampil sebagai TAKT; identitas internal tetap `id.my.ohternyatapedia.takt` agar pembaruan pengguna lama mulus)* adalah pemutar musik lokal-pertama lintas platform (**Android APK**, **Windows Desktop**, dan **iPhone / Web App PWA**) dengan dukungan **Mode Tamu** penuh tanpa wajib akun, **Volume Booster** berpengaman, **KLYX Cam** (kamera HD + 12 filter lirik mengambang), **KLYX Studio**, dan **lirik untuk semua lagu**.

## Fitur Utama v7.0.0
- **Pintu Depan & Mode Tamu**: Masuk dengan Google, Spotify, Email OTP 6 digit, atau langsung tekan **Lanjut tanpa akun (Tamu)** — seluruh fitur pemutar, pencarian, playlist, offline, EQ, Volume Booster, Studio, dan KLYX Cam bekerja penuh tanpa akun.
- **Volume Booster (WebAudio + Android `LoudnessEnhancer`)**: Penguat volume 100%–400% dengan pembatas puncak (*limiter*), kenaikan bertahap 150 ms, konfirmasi keselamatan di atas 200%, serta pemberitahuan jujur bila sumber YouTube IFrame tidak bisa di-boost.
- **KLYX Cam**: Kamera HD adaptif (1080p → 720p → bawaan) dengan label resolusi & fps nyata, kompositor WebGL2 / Canvas 2D, **12 filter lirik mengambang** deterministik, pelacakan wajah lokal opsional, serta ekspor **Dengan lagu** atau **Tanpa lagu** (100% diproses di perangkat).
- **KLYX Studio & Lirik v5.1**: Pencocokan LRCLIB terskor, Caption YouTube, transkripsi Whisper di perangkat (dengan persetujuan unduh), tempel + penyelarasan otomatis, editor ketuk-sinkron, impor/ekspor `.lrc`, template Lockscreen 4:3 & 3D Coding 9:16, dan ekspor klip hingga 1 menit.
- **DSP Pro 10-Band, KLYX Sosial, Lingkar & Wrapped**: Equalizer 10-band + AutoEQ, Ambience Mixer, A-B Loop, Mode Anak, cadangan terenkripsi lokal, serta KLYX Sosial opsional bagi pengguna yang masuk akun.

## Cara Mengunduh & Memasang (Gratis)
Buka halaman [**GitHub Releases**](../../releases) (lengkap dengan `SHA256SUMS.txt` dan atestasi build):
- **Windows**: Unduh `KLYX-Setup-7.0.x.exe` atau `KLYX-7.0.x-win.zip` (pembaruan langsung menimpa instalasi lama dengan tetap menjaga data pengguna).
- **Android**: Unduh `KLYX-v7.0.x.apk` (id paket tetap `id.my.ohternyatapedia.takt` sehingga memperbarui instalasi lama tanpa menghapus data).
- **iPhone / iPad**: Buka `https://takt-music.vercel.app` di Safari → tombol Bagikan → **Tambahkan ke Layar Utama** (Web App / PWA).

## Menjalankan & Menguji di Lokal
```bash
npm ci --legacy-peer-deps
npm run dev
```
Gerbang verifikasi:
```bash
npm run check:brand
npm run lint
npx vitest run
npm run security:smoke
npm run test:java
npm run android:check
npm run build
npm run build:server
```

## Dokumentasi
- [docs/READ_ME_FIRST.md](docs/READ_ME_FIRST.md) — Panduan arsitektur, invarian, & perintah
- [docs/BRAND.md](docs/BRAND.md) — Kebijakan merek KLYX, temuan nama, & prosedur ganti nama
- [docs/BOOSTER.md](docs/BOOSTER.md) — Cara kerja, batas teknis, & keselamatan Volume Booster
- [docs/CAM.md](docs/CAM.md) — Arsitektur, izin, privasi, & 12 filter KLYX Cam
- [docs/LYRICS.md](docs/LYRICS.md) — Mesin lirik v5.1 & kebijakan hak cipta
- [docs/FEATURES.md](docs/FEATURES.md) — Daftar fitur lengkap
- [SECURITY.md](SECURITY.md) — Pelaporan kerentanan privat
- [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) — Model ancaman & keamanan S1–S15
- [docs/PRIVACY.md](docs/PRIVACY.md) — Kebijakan privasi lokal-pertama
- [docs/QA_MANUAL.md](docs/QA_MANUAL.md) — Checklist uji QA manual lintas platform
- [docs/LICENSES.md](docs/LICENSES.md) — Lisensi pustaka, font, & atribusi

> **Pernyataan Sumber Pihak Ketiga**: KLYX adalah antarmuka pemutar audio lokal-pertama dan **tidak** meng-host konten berhak cipta. Ketersediaan aliran dan lirik bergantung pada penyedia masing-masing saat runtime.
