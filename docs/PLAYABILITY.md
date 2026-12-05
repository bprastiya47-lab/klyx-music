# Keterputaran Lagu TAKT (Playability Report — v5 / 6.1.0)

Tidak ada pemutar musik yang dapat menjamin 100% lagu di dunia selalu dapat diputar. TAKT v5 mengejar keterputaran setinggi mungkin melalui **tangga resolusi berlapis** (*fallback ladder*), **multi-kandidat otomatis hingga 8 versi**, **variasi kueri deterministik**, **diagnostik lagu transparan**, dan pengukuran berkala terhadap **124 kueri korpus global** (`scripts/playback-corpus.json`).

## 1. Tangga Sumber (*Fallback Chain*) & Resolusi Multi-Kandidat (v5)

1. **Cache Lokal** (IndexedDB Offline Deck + Resolve Cache, ditambah *negative cache* per-ID ≤ 60 detik agar ID yang baru gagal tidak diulang terus-menerus tanpa pernah memblokir kandidat saudara).
2. **Ekstraktor di Perangkat** (opsional, dapat dimatikan lewat Pengaturan → Lanjutan):
   - Android APK: **NewPipeExtractor** (`enableOnDeviceExtractor`).
   - Windows Desktop: **yt-dlp** terkemas ber-checksum SHA-256 (`enableYtdlp`).
3. **Piped / Invidious langsung dari perangkat** (klien dulu, tanpa membebani server).
4. **Sumber Pribadi** (opsional, bila dikonfigurasi pengguna mahir).
5. **Server Cadangan TAKT** (`/api/resolve-full-stream` dengan token proxy tertanda tangan).
6. **Katalog Legal Penuh**: Audius, Jamendo CC, Internet Archive, Radio Browser.
7. **YouTube IFrame Resmi** (terlihat di layar depan; di iPhone dengan overlay ketuk).
8. **Multi-Kandidat Otomatis (hingga 8 kandidat) + Variasi Kueri Deterministik (≤ 4 variasi)**:
   - Ambang durasi pencarian dilonggarkan dari 45 detik menjadi **15 detik – 7200 detik** (2 jam) di seluruh penyedia pencarian (`server/core.ts`, `piped.ts`, `invidious.ts`) sehingga lagu DJ pendek / edit TikTok (20–44 dtk) dan set remix panjang tidak lagi tersaring habis.
   - Bila kueri utama gagal atau hasil kandidat pertama tidak bisa diputar, TAKT otomatis mencoba variasi kueri deterministik (mis. tambah `full bass`, `remix`, `audio`, `lyrics`, atau versi bersih tanpa kata `"dj"`) dan hingga **8 kandidat berbeda** secara berurutan.
9. **Putar Versi Lain & Diagnostik Lagu**:
   - Tombol **"Putar versi lain"** mengingat seluruh `trackId` yang sudah gagal dalam sesi berjalan sehingga selalu memilih versi yang benar-benar berbeda.
   - Bila seluruh kandidat habis, muncul alasan galat terklasifikasi (`GEO_BLOCKED`, `AGE_RESTRICTED`, `REMOVED`, `ALL_SOURCES_DOWN`) beserta tombol **"Detail"** yang membuka modal **Diagnostik Lagu** (berisi kueri, kandidat yang dicoba, alasan per sumber, bebas token/rahasia, dan tombol **Salin**).

## 2. Korpus 124 Kueri (`scripts/playback-corpus.json`)

Mencakup 18 kategori, termasuk penambahan **22 kueri kategori `dj-remix-tiktok`** di v5 (seperti `"dj i will be fine"`, `"i will be fine dj slowed"`, `"dj campuran viral"`, edit jedag-jedug/slowed reverb):
- Indonesia Pop, Dangdut/Koplo/DJ, **DJ/Remix/TikTok (22 kueri baru)**, Jawa/Sunda, Global Pop, Global Rock, Metal, Hip-Hop, Jazz, Afrobeats, K-Pop, J-Pop, Latin, Arab, Bollywood/India, Klasik, Lo-Fi, Anak, Live Recording, dan Cover/Unofficial.

## 3. Cara Menjalankan Pengukuran & Diagnostik CLI

```bash
# Uji korpus penuh (memerlukan jaringan live)
npm run test:corpus

# Diagnostik satu kueri lagu tertentu (mode live atau stub offline)
node scripts/diagnose-track.mjs "dj i will be fine"
node scripts/diagnose-track.mjs "dj i will be fine" --offline-stub
```

Target penerimaan: **≥ 95%** kueri mendapatkan URL yang dapat diputar pada jaringan live, dan **100%** kegagalan menghasilkan alasan terklasifikasi + jejak diagnostik tersanitasi tanpa jalan buntu sunyi.
