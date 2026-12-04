# Fitur Unggulan TAKT v5.0 "SIGNATURE"

TAKT v5.0 menggabungkan kekuatan **lokal-pertama** (*local-first*) dengan fitur flagship eksklusif, studio kreatif on-device, DSP 10-band profesional, ekosistem sosial real-time Supabase, dan keamanan S1–S20.

## Fitur Eksklusif TAKT v5.0 "SIGNATURE"
- **TAKT Sonic Aura** (`src/services/sonicAura.ts`, `src/components/SonicAuraAvatar.tsx`): Cincin spektrum organik generatif berbasis data Wrapped & Psikologi Musik, termasuk *Blend Aura* untuk playlist mutual.
- **TAKT Mood Compass** (`src/components/MoodCompassModal.tsx`): Navigasi kompas 2D (*Tenang ↔ Energik* × *Melankolis ↔ Bahagia*) dan **Flow Sessions** (*Fokus 25m*, *Olahraga 45m*, *Tidur 30m*).
- **TAKT Time Capsule** (`src/services/timeCapsule.ts`, `src/components/TimeCapsuleModal.tsx`): Kunci lagu + pesan hingga tanggal buka di masa depan dengan hitung mundur & selebrasi.
- **TAKT Soundcheck & Ear-Safety Lab** (`src/components/SoundcheckModal.tsx`): Pengujian headphone/TWS bawaan (L/C/R, Sub-Bass 30–120Hz, Sweep 20Hz–20kHz) + *Safe Listening Guard*.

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
