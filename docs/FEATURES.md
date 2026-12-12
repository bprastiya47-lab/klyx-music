# Fitur Lengkap ReFourX v13.0.0

**ReFourX** adalah pemutar musik lokal-pertama (*local-first*, gratis tanpa iklan dan tanpa wajib akun) yang berjalan di **Web/PWA**, **Android APK (Media3 ExoPlayer)**, **Windows Desktop**, **Linux (AppImage/DEB/RPM + Wayland/MPRIS2)**, dan **iOS (Swift + WidgetKit)**.

## 1. Pemutar Inti, Audio DSP & Performa 60fps
- **Virtualisasi 5.000+ Lagu (`VirtualTrackList.tsx`)**: Windowing O(1) di pustaka, pencarian, offline deck, dan antrean dengan rasio aspek cover tetap (CLS=0).
- **DSP Pro 10-Band, AutoEQ & Volume Booster 400%**: Equalizer 10-band, kompresor pelindung clipping (`-3 dB / 20:1`), konfirmasi keselamatan >200%, serta integrasi native Android (`LoudnessEnhancer`) & iOS (`AVAudioUnitEQ`).
- **Gestur & Pemutar Adaptif**: Gestur geser kiri/kanan pada mini-player untuk ganti lagu, geser bawah pada layar penuh, serta mode Audio / Video adaptif.
- **Layar Sedang Diputar & Panel Lirik Samping Desktop**: Tampilan fullscreen sinematik, panel lirik samping kanan khusus layar lebar desktop, dan lembar akor gitar/piano tersinkron.

## 2. Asisten Suara "Hai X", Curhat Engine & Blocker
- **Perintah Berantai Bahasa Indonesia**: Mengerti ucapan majemuk sehari-hari (mis. atur volume lalu putar mood/artis), koreksi fonetik & fuzzy matching nama artis/lagu.
- **Mode Layar Mati Android & Curhat Engine**: Layanan suara native Android dengan tombol mengambang **X Siaga** dan pemblokiran lagu/artis yang tidak diinginkan.

## 3. Lirik Generasi Baru, ReFourX Studio & ReFourX Cam
- **Tangga Lirik Multi-Penyedia**: LRCLIB terskor → Caption YouTube → Lyrics.ovh → transkripsi Whisper ONNX di perangkat → Tempel + Penyelarasan DP → Editor `.lrc` ketuk-sinkron.
- **ReFourX Studio**: Preset **Aesthetic Video with Lyric** dari video pengguna, editor **Multi-Song Poster**, template Lockscreen 4:3 & 3D Coding 9:16, ekspor WebCodecs/MediaRecorder 100% di perangkat.
- **ReFourX Cam**: Kamera vertikal 9:16 HD adaptif dengan 12 filter lirik mengambang dan pelacakan wajah lokal opsional.

## 4. Pustaka Cerdas, Fokus & Personalisasi
- **Smart Dynamic Playlists, Radio Tuner & Speed Dial 3×3**: Aturan dinamis otomatis (tahun, belum diputar >30 hari, mood, offline-only), radio kurasi, dan akses cepat 3×3.
- **Library Pinning (Maks. 6 Item)**: Sematkan album, playlist, atau artis favorit di puncak pustaka secara persisten.
- **Ringkasan Pekan Ini & Lencana Lokal**: Statistik 7 hari terakhir + ekspor kartu 9:16 PNG dan lencana pencapaian tenang tanpa spam notifikasi.
- **Smart Study Session (Pomodoro 25/50m)**: Pengatur waktu fokus terhubung langsung ke sintesis hujan, kafe, atau white noise (`ambienceSynth.ts`).
- **Preset Onboarding Cepat & Bahasa ID/EN**: 4 profil sekali ketuk (Pelajar, Audiophile, Hemat Kuota, Kreator), Kartu Rekomendasi Lagu ReFourX (4:5 PNG), serta pengalih bahasa **Indonesia / English**.

## 5. Lintas Platform, Transparansi & Keamanan
- **Linux First-Class & Windows Desktop**: Wayland/X11 native, MPRIS2 D-Bus, output JSON Waybar, System Tray, auto-updater, Discord RPC opt-in, serta scrobbling Last.fm & ListenBrainz dengan antrean offline.
- **Mode Demo (`?demo=1`) & Status Sumber (`/status`)**: Jelajahi katalog studio bebas royalti tanpa login wall dan pantau status node Piped/Invidious serta `/api/health` secara langsung.
- **Sosial, Lingkar & Privasi Lokal-Pertama**: Dengar bareng real-time Lingkar, Sesi Privat (*Incognito*), brankas token terenkripsi (WebCrypto IDB / DPAPI / Android Keystore), cadangan `.klyx` PBKDF2 ≥ 310.000 iterasi, EXIF stripper, dan kebijakan keamanan S1–S20.
