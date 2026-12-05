# KLYX Cam — Kamera HD + Lirik Mengambang + 12 Filter Lirik

Dokumen ini menjelaskan arsitektur, privasi, izin perangkat, dan batas teknis **KLYX Cam** di KLYX v7.0.

## 1. Privasi 100% di Perangkat (K32)

- **Tidak ada bingkai kamera, rekaman video, suara mikrofon, ataupun titik koordinat wajah yang pernah dikirim ke server KLYX atau pihak ketiga.**
- Semua komposisi video, 12 filter lirik mengambang, efek warna, dan pelacakan wajah (bila diaktifkan) diproses sepenuhnya secara lokal di perangkat Anda.
- Semua `MediaStreamTrack` kamera dan mikrofon segera dihentikan (`track.stop()`) saat KLYX Cam ditutup atau aplikasi berpindah ke latar belakang (`visibilitychange`).

## 2. Arsitektur Komposisi & Pengambilan Kamera

1. **Tangga resolusi kamera (K24)**:
   - Meminta `1080p @ 30fps` → fallback `720p @ 30fps` → fallback `default` jika kamera menolak batasan tinggi.
   - Label kualitas di layar selalu dibaca dari `videoTrack.getSettings()` yang sebenarnya (mis. `1080p · 30 fps` atau `720p · 30 fps`), tidak pernah memalsukan label resolusi.
   - Kontrol flash/torch dan fokus hanya ditampilkan bila `videoTrack.getCapabilities()` benar-benar mendukungnya.
2. **Satu jalur komposisi (K25)**:
   - Pratinjau langsung dan rekaman/ekspor video keduanya menggunakan fungsi `renderCamFrame()` yang identik pada rasio vertikal **9:16 (1080×1920)** dengan matematika *cover crop* agar tidak gepeng.
   - Kamera depan tampil cermin pada pratinjau agar natural, sementara opsi **"Cermin hasil"** bawaannya **MATI** supaya teks/latar hasil rekaman tidak terbalik kecuali pengguna memilihnya.
   - Tidak menggunakan `ctx.filter` sehingga hasil konsisten di Safari/iOS, Android WebView, dan Desktop.
3. **12 Filter Lirik Mengambang (K26)**:
   - *Melayang, Orbit, Neon, Gelembung, Karaoke Pantul, Glitch RGB, Tulisan Tangan, Kaca, Bayangan Panjang, Hujan Huruf, Dekat Mulut, Sorot Satu Kata*.
   - Semua lirik berada di dalam *safe area* (margin horizontal 6% + zona kontrol atas/bawah), dibungkus maksimal 3 baris (aman untuk kata panjang Jawa/Sunda), dan dilindungi kontras gelap/terang.
   - Filter **Dekat Mulut** otomatis dinonaktifkan dengan penjelasan ramah jika pelacakan wajah belum aktif atau wajah belum terdeteksi.
4. **Audio & Ekspor (K28)**:
   - Terhubung ke mesin `studioAudioSource` (v5) sebagai jam induk lirik dan `resolveLyrics` (v5.1) dengan lencana asal lirik (hanya di UI, tidak dibakar ke video).
   - Pilihan ekspor **Dengan lagu** atau **Tanpa lagu** — tidak pernah diam-diam mengekspor bisu saat "Dengan lagu" gagal (Strategi C selalu menampilkan dialog aksi).
   - Opsi **"Suara saya"** (campur mikrofon) bawaannya **MATI** dan menampilkan peringatan gema bila tidak memakai earphone.

## 3. Pelacakan Wajah Lokal (K27)

- Menggunakan API lokal browser (`FaceDetector`) secara opsional di perangkat dengan batas laju ≤15 Hz, pemulusan gerak (*adaptive smoothing*), dan transisi halus kembali ke titik statis aman jika wajah hilang >400 ms.
- KLYX **tidak** mengunduh model pelacakan wajah secara diam-diam dari CDN pihak ketiga. Bila browser/perangkat tidak menyediakan detektor lokal, seluruh 11 filter lainnya tetap berjalan normal di posisi statis aman.

## 4. Izin Lintas Platform (K29)

- **Web**: memerlukan konteks aman (`HTTPS` atau `localhost`).
- **Android APK**: `AndroidManifest.xml` memuat `CAMERA` + `RECORD_AUDIO`; `MainActivity.java` hanya mengizinkan `PermissionRequest` dari origin Capacitor aplikasi sendiri (`https://localhost` / `capacitor://localhost`).
- **Electron Desktop**: `setPermissionRequestHandler` hanya mengizinkan `media` untuk origin aplikasi sendiri (diverifikasi dengan `new URL(origin).origin`).
- **iOS PWA**: `[TODO-VERIFY]` di perangkat iOS fisik terkait kombinasi `getUserMedia` + `MediaRecorder` + audio WebAudio secara bersamaan (lihat `docs/QA_MANUAL.md`).
