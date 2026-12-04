# Kebijakan Privasi TAKT (v4 / 3.0.0)

**Ringkasnya**: TAKT tidak memiliki akun pengguna, tidak memiliki pelacak iklan, dan **tidak mengirim telemetri** apa pun.

## 1. Data yang Tetap 100% di Perangkat Anda
- Daftar putar (*playlist*), lagu disukai, riwayat dengar **Wrapped Lokal**, profil mood Psychology Engine, preferensi tema, pengaturan EQ, PIN Mode Anak (disimpan sebagai hash PBKDF2 + salt), dan berkas audio **Offline Deck** (IndexedDB / direktori privat Android).
- Cadangan (*backup*) yang Anda ekspor dienkripsi di perangkat menggunakan **AES-256-GCM + PBKDF2 (600.000 iterasi)** sebelum disimpan sebagai berkas.

## 2. Data yang Dikirim ke Server Saat Anda Menggunakan Fitur Online
Hanya saat Anda secara aktif mencari atau memutar musik daring:
1. **Kueri pencarian** (`/api/catalog/search`, `/api/suggest`, `/api/lyrics`) untuk mencari katalog.
2. **ID video (`videoId`)** (`/api/resolve-full-stream`) untuk memperoleh URL aliran audio penuh beserta token proxy tertanda tangan sementara.
3. **Sidik jari akustik atau potongan lirik TAKT Listen** (`/api/recognize/acoustid`, `/api/recognize/lyrics`, atau `/api/recognize/audio` bila AudD opsional diaktifkan).
4. **Sesi P2P Lingkar**: pesan hanya berisi ID lagu, posisi putar, dan catatan teks polos tanpa mengunggah riwayat pribadi Anda ke server pusat.

## 3. Penyimpanan Persisten & Hak Hapus
- Anda dapat menghapus seluruh data dengar Wrapped, Offline Deck, atau preferensi lokal kapan saja dari menu Pengaturan.
- Pada Android, `android:allowBackup="false"` dan `dataExtractionRules` memastikan data privat aplikasi tidak dicadangkan otomatis ke cloud tanpa izin Anda.
