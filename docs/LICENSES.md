# Lisensi Pihak Ketiga & Atribusi (KLYX 7.0.0)

Dokumen ini mencatat seluruh lisensi komponen sumber terbuka, tipografi, model on-device opsional, serta atribusi penyedia katalog yang digunakan **KLYX** (sebelumnya TAKT).

## 1. Komponen Inti & Ekstraktor

| Komponen | Platform | Lisensi | Keterangan & Kewajiban |
|---|---|---|---|
| **NewPipeExtractor** (`v0.27.1`) | Android APK (opsional via bendera `enableOnDeviceExtractor`) | **GNU GPL-3.0** | Distribusi APK yang menyertakan NewPipeExtractor tunduk pada GPL-3.0; kode sumber dan skrip build (`scripts/patch-android.mjs`) tersedia terbuka. |
| **yt-dlp** | Windows Desktop (opsional via bendera `enableYtdlp`, verifikasi SHA-256) | **The Unlicense** | Domain publik; dipin checksum dari rilis resmi `SHA2-256SUMS`. |
| **AndroidX Media3** (`1.4.1`) | Android APK | **Apache License 2.0** | Mesin pemutar latar belakang, MediaSession, dan `LoudnessEnhancer` audioSessionId. |
| **OkHttp** (`4.12.0`) | Android APK | **Apache License 2.0** | Klien HTTP TLS. |
| **React, Vite, Express 5, Zod, Tailwind CSS, Lucide, Motion** | Web / Desktop / APK | **MIT** | Pustaka antarmuka, server, dan validasi. |

## 2. KLYX Listen, Transkripsi Lirik Studio & KLYX Cam

| Komponen | Lisensi | Keterangan |
|---|---|---|
| **Chromaprint** (opsional WASM untuk AcoustID) | **GNU LGPL-2.1+** | Sidik jari akustik lokal (tidak mengunggah audio mentah). |
| **Whisper ONNX (`whisper-tiny` / `base` / `small`)** | **MIT** (OpenAI / `onnx-community`) & **Apache-2.0** (`@huggingface/transformers`) | Hanya diunduh ke Cache Storage perangkat jika pengguna menyetujui secara eksplisit (ukuran + peringatan Wi-Fi). |
| **LRCLIB** (`lrclib.net`) | **MIT / API Terbuka** | Pencocokan lirik tersinkron gratis saat runtime; tidak dibundel di repo. |
| **KLYX Cam — Pelacakan Wajah Lokal (`FaceDetector` Web API)** | **API Bawaan Browser / OS (Zero Bundled Model)** | Berjalan 100% lokal di perangkat tanpa unduhan CDN eksternal dan tanpa paket model pihak ketiga tambahan. Bila perangkat tidak menyediakan `FaceDetector`, semua filter berjalan dengan jangkar statis (kecuali *Dekat Mulut* yang nonaktif jujur). |

## 3. Tipografi & Aset Merek

| Aset / Font | Lisensi | Keterangan |
|---|---|---|
| **Plus Jakarta Sans** & **Outfit** (UI & Display) | **SIL Open Font License 1.1 (OFL-1.1)** | Dipakai bersama *system font fallback* (`system-ui`, `Segoe UI`, `Roboto`, `Georgia`, `ui-monospace`) agar pratinjau & ekspor KLYX Cam/Studio tidak pernah terblokir jaringan. |
| **JetBrains Mono** (Kode & Timestamp) | **SIL Open Font License 1.1 (OFL-1.1)** | Dipakai untuk penanda waktu, diagnostik, dan template 3D Coding. |
| **Logo KLYX (Lambang K Spektrum & Wordmark)** | **Karya Orisinal Proyek KLYX** | Dibuat sebagai SVG vektor murni di `public/brand/`; lihat catatan pemeriksaan merek dagang jujur di `docs/BRAND.md`. |

## 4. Penyedia Katalog Legal & Terbuka

- **Audius** (Open Discovery API — audio penuh independen)
- **Jamendo** (Creative Commons Audio — atribusi artis dipertahankan)
- **Internet Archive** (`archive.org` — arsip audio publik & live recording)
- **Radio Browser** (`radio-browser.info` — direktori radio komunitas terbuka)
- **YouTube IFrame Player API** (jalur resmi latar depan)

## 5. Pernyataan Sumber Pihak Ketiga

KLYX adalah antarmuka pemutar audio lintas platform dan **tidak** meng-host lagu berhak cipta, **tidak** membundel lirik berhak cipta di repositori, serta **tidak** mengklaim mengunduh konten dari YouTube. Ketersediaan aliran bergantung pada masing-masing penyedia pihak ketiga.
