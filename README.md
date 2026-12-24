# ReFourX v16.0.0 — Musik Apa Pun, Gratis, di Semua Perangkat

**ReFourX** *(identitas internal tetap `id.my.ohternyatapedia.takt` agar pembaruan pengguna lama mulus tanpa kehilangan data)* adalah pemutar musik lokal-pertama lintas platform (**Web/PWA**, **Android APK**, **Windows Desktop**, **Linux AppImage/DEB/RPM**, dan **iOS**) dengan **Mode Tamu** penuh tanpa wajib akun, bebas iklan, dan kontrol audio kelas studio.

## Fitur Utama ReFourX v16
- **Pintu Depan Editorial & Transisi Kinetik 60fps**: First-Time **Liquid Swipe Onboarding** 4 slide, **Dark-Glass Login Portal** dengan OAuth Google/Discord & **Sonic Vault Gmail OTP 6-digit**, serta **Signature Kinetic Transitions** (Optical Aperture Wipe, Sonic Horizon Split, 3D Prism Deck Glide, Curtain Elevation, dan Elastic Spring Morph).
- **Pemutaran Penuh Tanpa Batas & Zero-Lag Streaming**: Prioritas penuh resolver stream berdurasi asli pada Profil Artis (preview 30 detik hanya fallback terakhir) dengan LRU cache `<1ms`, prefetch cerdas, dan isolasi clock 60fps bebas kedip di mobile.
- **Identitas Editorial & Performa 60fps**: Logo **Sculptural Folded-Ribbon X**, tema **Light Editorial Matte**, **Obsidian**, **AMOLED**, dan **Kontras Tinggi** dengan penjaga kontras WCAG AA, animasi pembuka satu kali, virtualisasi 5.000+ lagu (`VirtualTrackList`), serta sampul anti-loncatan (CLS=0).
- **Pemutar Lintas Platform & Native**: WebAudio DSP 10-band + AutoEQ + Volume Booster 400% berpengaman, **Android Media3 ExoPlayer** + floating overlay & layanan suara, **Linux First-Class** (Wayland/X11, MPRIS2 D-Bus, Waybar JSON, System Tray), **Windows SMTC** + auto-updater, dan **iOS Swift + WidgetKit**.
- **Asisten Suara Mini-AI "Leo" ("Halo Leo") & Curhat Engine**: Perintah suara berantai bahasa Indonesia sehari-hari, memori lokal & anaphora, kalkulator & kamus audio offline, otak AI 3 lapis (Instan / Qwen2.5 On-Device / BYOK Gemini), dukungan layar mati Android, dan pemblokir lagu cerdas.
- **Lirik Generasi Baru, Akor & Panel Samping Desktop**: Layar *Sedang Diputar* sinematik, panel lirik samping kanan di desktop, lembar akor gitar/piano, LRCLIB terskor, Caption YouTube, transkripsi Whisper di perangkat, serta editor `.lrc` ketuk-sinkron.
- **ReFourX Studio v16 & ReFourX Cam**: Galeri preset editorial bertumbnail visual + filter kategori (`Semua`, `Editorial`, `Analog`, `Sosial`, `Kinetik`), 14 preset visual kelas sinema (*Vinyl 3D*, *VHS 1998*, *Chat DM*, *Polaroid*, *Cyber Wave*, *Majalah Swiss Issue 16*, *iOS Notes*, *Y2K CD*, *Struk Termal*, *Terminal TUI*), preset **Aesthetic Video + Lirik**, editor **Multi-Song Poster**, dan ekspor klip 100% di perangkat.
- **Pustaka Cerdas, Fokus & Transparansi**: Smart Dynamic Playlists, Radio Tuner, Speed Dial 3×3, Library Pinning (maks. 6 favorit), Ringkasan Pekan Ini + lencana lokal, **Smart Study Pomodoro (25/50m)**, Preset Onboarding cepat, Kartu Rekomendasi Lagu, Bahasa Indonesia/English, **Mode Demo (`?demo=1`)**, dan halaman **Status Sumber (`/status`)**.
- **Sosial, Lingkar & Privasi Lokal-Pertama**: Dengar bareng real-time Lingkar, DM terenkripsi opsional, Sesi Privat (*Incognito*), brankas token terenkripsi (WebCrypto IDB / DPAPI / Android Keystore), cadangan `.klyx` PBKDF2 ≥ 310.000 iterasi, dan tanpa iklan.

## Cara Mengunduh & Memasang (Gratis)
Buka halaman [**GitHub Releases**](../../releases) (lengkap dengan `SHA256SUMS.txt` dan atestasi build):
- **Web / PWA / iPhone**: Buka `https://refourx.vercel.app` (atau coba instan via `https://refourx.vercel.app/?demo=1`) → tambahkan ke Layar Utama.
- **Android**: Unduh `ReFourX-16.0.0.apk` (`id.my.ohternyatapedia.takt` menimpa instalasi lama dengan aman).
- **Windows**: Unduh `ReFourX-Setup-16.0.0.exe` atau berkas `.zip` portabel.
- **Linux**: Unduh `.AppImage`, `.deb`, atau `.rpm` (lihat [docs/INSTALL-LINUX.md](docs/INSTALL-LINUX.md)).

## Ikuti & Subscribe
Dapatkan pembaruan rilis, demo fitur audio, dan panduan ReFourX Studio di kanal resmi OHTERNYATA (konfigurasi terpusat di `src/brand/brand.json`):
- **YouTube (Subscribe)**: `https://www.youtube.com/@ohternyata`
- **TikTok (Follow)**: `https://www.tiktok.com/@ohternyata`
- **Instagram (Follow)**: `https://www.instagram.com/ohternyata`

## Menjalankan & Menguji di Lokal
```bash
npm ci --legacy-peer-deps
npm run dev
```
Gerbang verifikasi rilis:
```bash
npm run build:brand
npm run check:brand
npm run check:arch
npm run lint
npm test
npm run test:java
npm run security:smoke
npm run build
```

## Dokumentasi
- [docs/READ_ME_FIRST.md](docs/READ_ME_FIRST.md) — Panduan arsitektur, invarian, & perintah
- [docs/BRAND.md](docs/BRAND.md) — Kebijakan merek ReFourX, logo Sculptural Folded-Ribbon X, & konfigurasi `brand.json`
- [docs/FEATURES.md](docs/FEATURES.md) — Daftar fitur lengkap ReFourX v13
- [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) — Model ancaman & keamanan S1–S20
- [docs/AUDIT.md](docs/AUDIT.md) — Laporan audit keamanan & fungsional
- [docs/QA_MANUAL.md](docs/QA_MANUAL.md) — Checklist uji QA manual (Android 1 jam, layar mati "Halo Leo", Windows, Linux Wayland/MPRIS2, iOS)
- [CHANGELOG.md](CHANGELOG.md) — Catatan perubahan per versi
- [CONTRIBUTING.md](CONTRIBUTING.md) — Panduan kontribusi & standar kualitas
- [SECURITY.md](SECURITY.md) — Pelaporan kerentanan privat

> **Pernyataan Sumber Pihak Ketiga**: ReFourX adalah antarmuka pemutar audio lokal-pertama dan **tidak** meng-host konten berhak cipta. Ketersediaan aliran audio dan lirik bergantung pada penyedia masing-masing saat runtime.
