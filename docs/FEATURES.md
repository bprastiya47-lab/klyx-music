# Fitur Unggulan KLYX (v7.0.0)

**KLYX** (sebelumnya TAKT) menggabungkan kekuatan **lokal-pertama** (*local-first*, gratis tanpa wajib akun) dengan Pintu Depan & Mode Tamu, Volume Booster 400%, KLYX Cam (12 Filter Lirik Mengambang), KLYX Studio 1 menit + Lirik Untuk Semua Lagu, DSP 10-band profesional, ekosistem sosial real-time Supabase, serta keamanan S1–S20.

## Fitur Baru KLYX v6 / 7.0.0+
- **Satu Pintu, Satu Sesi (`src/services/auth/authState.ts`, `featureAccess.ts`, `AuthPrompt.tsx`)**: Satu sumber kebenaran sesi lintas seluruh layar bergerbang (Sosial, Sinkron, Impor Spotify, Pengaturan, Onboarding). Pengguna yang sudah masuk di Pintu Depan tidak pernah diminta masuk lagi; saat `restoring` tampil *skeleton*; kartu masuk hanya tampil untuk Tamu lewat satu komponen `AuthPrompt`; alasan keterbatasan fitur (`NOT_CONFIGURED`, `OFFLINE`, `TOKEN_REFRESHING`, `PROVIDER_LINK_NEEDED`) dijelaskan terang beserta **Diagnostik Login** per fitur tanpa kebocoran token.
- **Hub Impor Playlist (`PlaylistImportHubModal.tsx`, `src/services/importers/*`, `docs/IMPORT.md`)**: 4 jalur impor — **Berkas lokal 100% di perangkat** (CSV Exportify, JSON *Spotify Download your data* `Playlist1.json`, M3U/M3U8, TXT; batas ≤ 5 MB / 5.000 baris / 400 karakter), **Tempel Teks**, **Tautan Publik jujur** (tanpa pemotongan senyap 15 lagu, melapor `"N dari M lagu"`), dan **Spotify Mode Pribadi 2026** (`/me/playlists`, `/playlists/{id}/items`, token dari `tokenVault`, batas 5 pengguna jujur). Pencocokan bersifat **malas (lazy)** sehingga playlist 500 lagu tampil instan, dilengkapi skor kemiripan + ISRC, layar **Tinjau** (ambang 0,85 / 0,60), **Cari Manual**, anggaran kuota (konkurensi ≤ 3, QuotaGuard backoff, Jeda/Lanjut/Batal, persistensi IndexedDB), deduplikasi, dan penggabungan impor ulang tanpa duplikat.
- **Merek Terpusat KLYX, Logo Baru & Intro 3 Mode (`src/brand/`, `SplashIntro.tsx`)**: Identitas visual obsidian-hijau (`#0B0F0C`) & aksen lime kalem (`#C4F135`), lambang K spektrum SVG murni, dan intro tiga mode (*Penuh* 3,0 dtk · *Singkat* 1,2 dtk · *Mati*, hormat `prefers-reduced-motion`, tanpa kedipan putih). Lihat `docs/BRAND.md`.
- **Pintu Depan & Mode Tamu (`EntryGateScreen.tsx`, `src/services/auth/entryGate.ts`)**: Masuk lewat Google, Spotify, Email OTP 6 digit, atau langsung **Lanjut tanpa akun (Tamu)** secara sejajar. Semua fitur pemutar/offline/DSP/Studio/Cam berjalan penuh di Mode Tamu; ajakan masuk tampil kontekstual tanpa modal berulang; cadangan data tamu saat login bersifat opt-in satu kali.
- **Volume Booster 100–400% (`VolumeBoosterModal.tsx`, `src/player/volumeBooster.ts`, `TaktBoostMapper.java`)**: Penguat volume dengan limiter pelindung *clipping* (`DynamicsCompressorNode -3 dB / 20:1` di Web/Electron, `LoudnessEnhancer` ≤ +12 dB di Android), ramp 150 ms, gerbang keselamatan tahan-tombol di atas 200%, reset aman ke 100% saat buka ulang, memori per lagu opsional, serta penjelasan jujur + tombol ganti sumber saat memutar YouTube IFrame. Lihat `docs/BOOSTER.md`.
- **KLYX Cam — Kamera HD + 12 Filter Lirik Mengambang (`KlyxCamModal.tsx`, `src/services/cam/*`)**: Rekam video vertikal 9:16 langsung di perangkat (tangga resolusi 1080p→720p→bawaan + label kualitas nyata), 12 filter lirik deterministik (*Melayang*, *Orbit*, *Neon*, *Gelembung*, *Karaoke Pantul*, *Glitch RGB*, *Tulisan Tangan*, *Kaca*, *Bayangan Panjang*, *Hujan Huruf*, *Dekat Mulut*, *Sorot Satu Kata*), pelacakan wajah lokal opsional ≤ 15 Hz, serta ekspor 15d/30d/60d **Dengan lagu** atau **Tanpa lagu** terintegrasi mesin lirik v5.1. Lihat `docs/CAM.md`.

## Fitur Unggulan KLYX Studio, Lirik & Signature (v5–v5.1)
- **KLYX Studio 1 Menit & Lirik Untuk Semua Lagu (`TaktStudioModal.tsx`, `StudioLyricsEditorModal.tsx`, `src/services/lyrics/*`)**: Template Lockscreen 4:3 & 3D Coding IDE 9:16, ekspor Dengan/Tanpa lagu, tangga lirik LRCLIB → Caption YouTube → Lyrics.ovh → Transkripsi Whisper di perangkat → Tempel+Selaras DP → Ketuk-sinkron. Lihat `docs/LYRICS.md`.
- **KLYX Sonic Aura** (`src/services/sonicAura.ts`, `src/components/SonicAuraAvatar.tsx`): Cincin spektrum organik generatif berbasis data Wrapped & Psikologi Musik, termasuk *Blend Aura* untuk playlist mutual.
- **KLYX Mood Compass** (`src/components/MoodCompassModal.tsx`): Navigasi kompas 2D (*Tenang ↔ Energik* × *Melankolis ↔ Bahagia*) dan **Flow Sessions** (*Fokus 25m*, *Olahraga 45m*, *Tidur 30m*).
- **KLYX Time Capsule** (`src/services/timeCapsule.ts`, `src/components/TimeCapsuleModal.tsx`): Kunci lagu + pesan hingga tanggal buka di masa depan dengan hitung mundur & selebrasi.
- **KLYX Soundcheck & Ear-Safety Lab** (`src/components/SoundcheckModal.tsx`): Pengujian headphone/TWS bawaan (L/C/R, Sub-Bass 30–120Hz, Sweep 20Hz–20kHz) + *Safe Listening Guard*.

## Fondasi Lokal-Pertama (v3–v4)

## 1. [P0] Editor Antrean (`src/player/queueEditor.ts`)
- Seret-untuk-urut + tombol naik/turun untuk keyboard & aksesibilitas.
- Pilih banyak (*bulk delete*), hapus duplikat (`dedupe`), acak sisa antrean (`shuffleRemaining`), *Putar Berikutnya*, *Tambah ke Akhir*.
- **Undo / Redo** hingga 20 langkah + riwayat lagu terhapus yang dapat dipulihkan.
- Tersinkron dengan metode native Android (`moveByMediaId`, `removeByMediaId`, `insertAfterCurrent`).

## 2. [P0] Wrapped Lokal (`src/services/wrappedStore.ts`, Skema v1)
- Menyimpan peristiwa dengar secara lokal; satu putaran dihitung hanya bila `≥ 30 detik` atau `≥ 50%` durasi.
- Ringkasan bulan / tahun / semua waktu: total menit, lagu/artis/genre teratas, histogram jam dengar (0–23), *streak* harian terpanjang, peta mood Psychology Engine, dan **Lagu Penyelamat** (paling sering diulang pukul 22.00–04.59).
- Dilengkapi tombol hapus & ekspor data dengar lokal; nol telemetri.

## 3. [P0] Kenyamanan Warna & Tema (`src/index.css`, `src/utils/contrastGuard.ts`)
- 4 mode tema: **Hangat** (default `#0C100D` / `#EDEBE3` / `#B8E04A`), **AMOLED**, **Kontras Tinggi**, dan **Terang**.
- Opsi kurangi silau (`reduceGlare`), kehangatan malam otomatis (`autoNightWarmth`), serta penjaga kontras WCAG ≥ 4.5:1 otomatis untuk tint sampul album.

## 4. [P0] Cadangan Aman Terenkripsi (`src/services/secureBackup.ts`, Skema v1)
- Enkripsi **AES-256-GCM** dengan kunci diturunkan via **PBKDF2-SHA256 (600.000 iterasi)**, salt acak 16 byte, dan IV acak 12 byte.
- Impor divalidasi skema Zod, batas ukuran maksimal 10 MB, dan parser JSON aman anti *prototype pollution*.

## 5. [P1] Lingkar (Berdua / Keluarga) & Mode Anak (`src/services/lingkarProtocol.ts`, `src/services/kidsMode.ts`)
- Kode ruang berentropi ≥ 128 bit (`generateLingkarRoomCode`).
- Validasi skema ketat untuk semua pesan P2P (nol HTML/XSS, nol URL stream mentah dari peer — hanya `videoId`/ID katalog yang diresolusi lokal), otorisasi peran (`admin` / `member` / `child`), estimasi offset jam ala NTP, Blend skor kecocokan, dan mode *async* (Kirim Lagu / Blend lewat kode) untuk jaringan seluler tanpa TURN.
- **Mode Anak**: PIN di-hash **PBKDF2-SHA256 + salt acak**, batas waktu harian, filter heuristik + opsi *Hanya Playlist Disetujui Orang Tua*. Keterbatasan filter dicatat jujur di UI.
