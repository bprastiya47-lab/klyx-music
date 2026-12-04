# Keterputaran Lagu TAKT (Playability Report — v4 / 3.0.0)

Tidak ada pemutar musik yang dapat menjamin 100% lagu di dunia selalu dapat diputar. TAKT mengejar keterputaran setinggi mungkin melalui **tangga resolusi berlapis** (*fallback ladder*) dan pengukuran berkala terhadap **102 kueri korpus global** (`scripts/playback-corpus.json`).

## 1. Tangga Sumber (*Fallback Chain*)

1. **Cache Lokal** (IndexedDB Offline Deck + Resolve Cache).
2. **Ekstraktor di Perangkat** (opsional, dapat dimatikan lewat Pengaturan → Lanjutan):
   - Android APK: **NewPipeExtractor** (`enableOnDeviceExtractor`).
   - Windows Desktop: **yt-dlp** terkemas ber-checksum SHA-256 (`enableYtdlp`).
3. **Piped / Invidious langsung dari perangkat** (klien dulu, tanpa membebani server).
4. **Sumber Pribadi** (opsional, bila dikonfigurasi pengguna mahir).
5. **Server Cadangan TAKT** (`/api/resolve-full-stream` dengan token proxy tertanda tangan).
6. **Katalog Legal Penuh**: Audius, Jamendo CC, Internet Archive, Radio Browser.
7. **YouTube IFrame Resmi** (terlihat di layar depan; di iPhone dengan overlay ketuk).
8. **Putar Versi Lain** → **Galat Jelas** terklasifikasi (`GEO_BLOCKED`, `AGE_RESTRICTED`, `REMOVED`, `ALL_SOURCES_DOWN`).

## 2. Korpus 102 Kueri (`scripts/playback-corpus.json`)

Mencakup 17 kategori:
- Indonesia Pop, Dangdut/Koplo/DJ, Jawa/Sunda, Global Pop, Global Rock, Metal, Hip-Hop, Jazz, Afrobeats, K-Pop, J-Pop, Latin, Arab, Bollywood/India, Klasik, Lo-Fi, Anak, Live Recording, dan Cover/Unofficial.

## 3. Cara Menjalankan Pengukuran

```bash
npm run test:corpus
```

Target penerimaan: **≥ 95%** kueri mendapatkan URL yang dapat diputar, dan setiap kegagalan memiliki alasan terklasifikasi (wilayah, batas umur, video dihapus, atau semua node sumber tidak aktif).
