# TAKT v5.0.0 "SIGNATURE" — Precision Audio, Studio, Social & Signature Identity

**TAKT** adalah pemutar musik flagship lintas platform (**Android APK**, **Windows Desktop**, dan **iPhone / Web App PWA**) dengan DNA *Dark Luxury* (`#0C100D` + `#EDEBE3` + `#B8E04A`), keamanan **S1–S20** terverifikasi, serta fitur eksklusif orisinal **Sonic Aura**, **Mood Compass**, **Time Capsule**, dan **Soundcheck & Ear-Safety Lab**.

## Fitur Utama v5.0 "SIGNATURE"
- **Signature Original TAKT**: **TAKT Sonic Aura** (cincin spektrum organik generatif + Blend Aura mutual), **TAKT Mood Compass** (kompas perasaan 2D interaktif + Flow Sessions), **TAKT Time Capsule** (kapsul waktu lagu + catatan terkunci hingga tanggal spesial), dan **TAKT Soundcheck & Ear-Safety Lab** (tes stereo L/C/R, Sub-Bass 30–120Hz, Sweep 20Hz–20kHz, Safe Listening Guard).
- **Lirik Karaoke & Chord Interaktif**: Word-by-word karaoke, terjemahan ID/EN, romanisasi (JP/KR/AR/ZH), transpose chord + Capo, diagram jari gitar SVG interaktif, serta Timed Moments.
- **TAKT Studio (100% On-Device, S19)**: Kartu Lirik, Poster 1–5 Lagu, Foto Depth Cutout 3-lapis nyata, 5 template premium, ekspor PNG HD, Video Story 15 detik WebM, & Web Share API.
- **DSP Pro 10-Band & Ambience Mixer Bersuara Asli**: 10-Band Web Audio EQ (`32Hz–16kHz`) + 8 profil AutoEQ headphone, Bass Boost, Reverb ConvolverNode (Room/Hall/Studio), 8D Spatial LFO, Karaoke Vocal Remover, synthesizer suara latar prosedural (Hujan, Kafe, Api Unggun, Ombak, Brown/Pink Noise), A-B Loop aktif, dan Sleep Timer fade-out 5 detik.
- **TAKT Sosial, DM & Lingkar 2.0 (Supabase Live + S17/S18)**: Inbox DM layar penuh ala TikTok/IG, Music Notes 24 jam, Streak Api (`🔥/🔵/🟣/👑`) + Freeze, Voice Note S16, Ruang Dengar Bersama ala Discord Stage + Auto-Ducking -35%, Discord Rich Presence (Windows), TAKT Quiz 5 detik, & Kalender Musik nyata.
- **Multi-Source Universal, Artist Universe & Cloud Locker**: Pencarian Musik, SoundCloud/Bandcamp, Podcast (RSS + Resume + 2.5×), Radio Live Indonesia/Global, Halaman Artis & Album, Google Drive Auto-Sync + 5TB Cloud Locker, Pemindai Audio Lokal Anti-Malware (S16), Tag Editor, Smart Playlists, & Playlist Vault PIN PBKDF2.

## Cara Mengunduh & Memasang (Gratis)
Buka halaman [**GitHub Releases**](../../releases) (sumber resmi beserta `SHA256SUMS.txt` dan atestasi build):
- **Windows**: Unduh `TAKT-Setup-3.0.x.exe` atau `TAKT-3.0.x-win.zip` (atau lewat `winget`, lihat [docs/WINGET.md](docs/WINGET.md)).
- **Android**: Unduh `TAKT-v3.0.x.apk` (id aplikasi tetap `id.my.ohternyatapedia.takt` sehingga dapat memperbarui versi lama). Mendukung pembaruan otomatis lewat **Obtainium** (`https://github.com/bprastiya47-lab/takt-music`) dan siap untuk **IzzyOnDroid** (lihat [docs/WINGET.md](docs/WINGET.md)).
- **iPhone / iPad**: Buka `https://takt-music.vercel.app` di Safari → tombol Bagikan → **Tambahkan ke Layar Utama** (Web App).

## Menjalankan & Menguji di Lokal
```bash
npm ci --legacy-peer-deps
npm run dev
```
Gerbang verifikasi:
```bash
npm run lint
npx vitest run
npm run security:smoke
npm run test:java
npm run android:check
npm run build
```

## Dokumentasi Keamanan, Privasi & Rilis
- [SECURITY.md](SECURITY.md) — Pelaporan kerentanan privat
- [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) — Model ancaman & analisis STRIDE
- [docs/AUDIT.md](docs/AUDIT.md) — Status penutupan temuan S1–S14 & F1–F4
- [docs/PRIVACY.md](docs/PRIVACY.md) — Kebijakan privasi lokal-pertama
- [docs/QA_MANUAL.md](docs/QA_MANUAL.md) — Rencana uji QA manual 44 langkah
- [docs/RELEASE.md](docs/RELEASE.md) — Panduan rilis & penguatan repo
- [docs/LICENSES.md](docs/LICENSES.md) — Lisensi GPL-3.0, LGPL, Unlicense, & atribusi

> **Pernyataan Sumber Pihak Ketiga**: TAKT adalah antarmuka pemutar audio dan **tidak** meng-host konten berhak cipta serta **tidak** mengklaim mengunduh konten dari YouTube. Ketersediaan aliran bergantung pada masing-masing penyedia pihak ketiga.
