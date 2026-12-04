# Lisensi Pihak Ketiga & Atribusi (TAKT v4 / 3.0.0)

Dokumen ini mencatat seluruh lisensi komponen sumber terbuka, model AI opsional, serta atribusi penyedia katalog yang digunakan TAKT.

## 1. Komponen Inti & Ekstraktor

| Komponen | Platform | Lisensi | Keterangan & Kewajiban |
|---|---|---|---|
| **NewPipeExtractor** (`v0.27.1`) | Android APK (opsional via bendera `enableOnDeviceExtractor`) | **GNU GPL-3.0** | Distribusi APK yang menyertakan NewPipeExtractor tunduk pada GPL-3.0; kode sumber dan skrip build (`scripts/patch-android.mjs`) tersedia terbuka. |
| **yt-dlp** | Windows Desktop (opsional via bendera `enableYtdlp`, verifikasi SHA-256) | **The Unlicense** | Domain publik; dipin checksum dari rilis resmi `SHA2-256SUMS`. |
| **AndroidX Media3** (`1.4.1`) | Android APK | **Apache License 2.0** | Mesin pemutar latar belakang & MediaSession. |
| **OkHttp** (`4.12.0`) | Android APK | **Apache License 2.0** | Klien HTTP TLS. |
| **React, Vite, Express 5, Zod, Tailwind CSS, Lucide, Motion** | Web / Desktop / APK | **MIT** | Pustaka antarmuka, server, dan validasi. |

## 2. TAKT Listen (Pengenalan Lagu)

| Komponen | Lisensi | Keterangan |
|---|---|---|
| **Chromaprint** (opsional WASM untuk AcoustID) | **GNU LGPL-2.1+** | Sidik jari akustik lokal (tidak mengunggah audio mentah). |
| **Whisper-tiny** (opsional ucapan→teks di perangkat) | **MIT** (OpenAI) / **Apache-2.0** (`@huggingface/transformers`) | Hanya diunduh ke Cache Storage jika pengguna menyetujui secara eksplisit. |
| **LRCLIB** (`lrclib.net`) | **MIT / API Terbuka** | Pencocokan lirik tersinkron gratis. |

## 3. Penyedia Katalog Legal & Terbuka

- **Audius** (Open Discovery API — audio penuh independen)
- **Jamendo** (Creative Commons Audio — atribusi artis dipertahankan)
- **Internet Archive** (`archive.org` — arsip audio publik & live recording)
- **Radio Browser** (`radio-browser.info` — direktori radio komunitas terbuka)
- **YouTube IFrame Player API** (jalur resmi latar depan)

## 4. Pernyataan Sumber Pihak Ketiga

TAKT adalah antarmuka pemutar audio lintas platform dan **tidak** meng-host lagu berhak cipta serta **tidak** mengklaim mengunduh konten dari YouTube. Ketersediaan aliran bergantung pada masing-masing penyedia pihak ketiga.
