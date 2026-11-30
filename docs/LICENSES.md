# Lisensi Pihak Ketiga & Catatan Ketentuan Layanan (TAKT)

Dokumen ini mencatat keputusan lisensi untuk komponen ekstraktor dan dependensi utama yang digunakan TAKT, serta catatan transparan mengenai Ketentuan Layanan sumber pihak ketiga.

## 1. Komponen Ekstraktor

| Komponen | Platform | Lisensi | Implikasi Distribusi |
|---|---|---|---|
| **NewPipeExtractor** (`com.github.TeamNewPipe:NewPipeExtractor:v0.27.1`) | Android APK | **GNU GPLv3** | Mengemas NewPipeExtractor ke dalam APK Android yang didistribusikan berarti distribusi APK tersebut tunduk pada kewajiban **GPLv3**: kode sumber aplikasi beserta instruksi bangunnya harus tersedia di bawah lisensi yang kompatibel dengan GPLv3. |
| **yt-dlp** | Windows Desktop (opsional, terbundel di `resources/bin/`) | **The Unlicense** (domain publik) | Dapat didistribusikan ulang secara bebas tanpa kewajiban *copyleft*. |
| **AndroidX Media3** (`1.11.1`) | Android APK | **Apache License 2.0** | Kompatibel dengan GPLv3. |
| **OkHttp** (`4.12.0`) | Android APK | **Apache License 2.0** | Kompatibel dengan GPLv3. |
| **Electron / React / Vite / Express** | Web & Desktop | **MIT** | Kompatibel dengan GPLv3. |

## 2. Catatan Ketentuan Layanan & Keandalan

- Mengekstrak aliran audio dari YouTube menggunakan ekstraktor pihak ketiga (*NewPipeExtractor*, *yt-dlp*, *Piped*, *Invidious*) **bertentangan dengan Ketentuan Layanan YouTube** dan dapat berhenti bekerja sewaktu-waktu ketika YouTube mengubah mekanisme tanda tangan atau pembatasan jaringannya.
- Tidak ada pemutar musik yang dapat menjamin 100% lagu di dunia selalu dapat diputar (blokir wilayah, video dihapus, batasan umur, atau perubahan server pihak ketiga).
- TAKT mempertahankan jalur resmi & legal (YouTube IFrame resmi di latar depan, Audius, Jamendo, Internet Archive, serta katalog lagu studio bawaan) sebagai cadangan permanen.
