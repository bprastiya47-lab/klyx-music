# Changelog

## [5.0.0] — TAKT v5.0 "SIGNATURE" Flagship Release

### Sprint 5 — Signature Original TAKT Features
- **TAKT Sonic Aura** (`src/services/sonicAura.ts`, `src/components/SonicAuraAvatar.tsx`): Identitas visual musik hidup (cincin spektrum organik SVG) dari data nyata Wrapped & Psikologi Musik, tampil di Profil Sosial & QR Add Friend, serta `blendSonicAuras` untuk Blend Playlist mutual.
- **TAKT Mood Compass** (`src/components/MoodCompassModal.tsx`): Navigasi perasaan 2D interaktif (*Tenang ↔ Energik* × *Melankolis ↔ Bahagia*) + **Flow Sessions** (*25 mnt Fokus*, *45 mnt Olahraga*, *30 mnt Tidur*) dengan kurva energi otomatis.
- **TAKT Time Capsule** (`src/services/timeCapsule.ts`, `src/components/TimeCapsuleModal.tsx`): Kunci lagu kenangan + pesan pribadi hingga tanggal buka di masa depan lengkap dengan hitung mundur & selebrasi pembukaan.
- **TAKT Soundcheck & Ear-Safety Lab** (`src/components/SoundcheckModal.tsx`): Uji headphone/TWS bawaan via Web Audio API (Stereo L/C/R, Sub-Bass 30–120Hz, Frequency Sweep 20Hz–20kHz) + **Safe Listening Guard**.

### Sprint 4 — Multi-Source Universal, Artist Universe, Cloud Locker & Offline Pro
- **Multi-Source Universal**: Tab pencarian **Semua · Musik · SoundCloud/Bandcamp · Podcast · Radio Live** (`radioAndPodcast.ts`, `SearchView.tsx`), parser RSS podcast + resume timestamp + kecepatan 2.5×, tombol 1-klik **Mode Audio ↔ Video** & **Ganti Sumber**.
- **Artist & Album Universe** (`ArtistProfileView.tsx`, `metadataEnricher.ts`): Halaman profil artis layar penuh ala Spotify (banner HD, Putar Acak, Lagu Populer, Album & Single, Artis Serupa).
- **Google Drive Auto-Sync & 5TB Cloud Locker** (`cloudSync.ts`, `OfflineDeckView.tsx`): Sinkronisasi lintas perangkat `appDataFolder`, unggah/stream audio pribadi `TAKT_Locker` (tervalidasi S16), serta tarik playlist YouTube Music & Spotify.
- **Offline Pro & Playlist Vault**: Tag Editor & Cover Art Replacer (`offlineStore.ts`), Smart Playlists otomatis, ekspor M3U8/CSV/JSON, dan **Playlist Vault PIN PBKDF2** (`playlistVault.ts`).

### Sprint 3 — TAKT DM Full-Screen, Mutualan, Streak Api & Lingkar 2.0 Discord Room
- **Koneksi Supabase Nyata** (`supabaseClient.ts`, `supabase/migrations/001_takt_social.sql`): Hapus seluruh data palsu, sambungkan REST + Realtime Broadcast/Presence + Strict RLS (S18).
- **TAKT Sosial & DM Full-Screen** (`SocialHubView.tsx`): Music Notes 24 jam, DM dengan Reply/Quote, Double-Tap ❤️, Emoji Reactions, Typing Indicator, Read Receipts, Kartu Lagu Play Inline, Voice Note S16, Mutualan QR, TAKT Quiz 5 detik, & Kalender Musik nyata.
- **Lingkar 2.0 Discord Stage Room** (`LingkarRoomView.tsx`, `lingkarRealtime.ts`): Sinkronisasi real-time NTP-like, grid avatar neon lime, Shared Queue + Upvote Voting, Floating Reactions, Voice Mic / Push-to-Talk dengan **auto-ducking -35%**, serta **Discord Rich Presence** lokal Windows (`electron/main.cjs`).

### Sprint 2 — Fitur Auvalys 100% Nyata
- **Lirik Karaoke & Chord Interaktif** (`LyricsFullscreenView.tsx`, `lyricsAndChords.ts`): Word-by-word glow, seek ketuk baris, pilih 1–5 baris ke Studio, terjemahan ID/EN, romanisasi, transpose + Capo, diagram jari gitar SVG interaktif, & Timed Moments.
- **TAKT Studio Nyata** (`TaktStudioModal.tsx`, `studioRenderer.ts`): 3 mode (Kartu Lirik, Poster 1–5 Lagu, Foto Depth Cutout 3-lapis nyata), 5 template premium, ekspor PNG HD, Video Story 15 detik WebM, & Web Share API.
- **DSP Pro 10-Band & Ambience Mixer Asli** (`EqualizerModal.tsx`, `useAudioPlayer.ts`, `ambienceSynth.ts`): 10 `BiquadFilterNode` nyata (`32Hz–16kHz`) + 8 AutoEQ headphone, Bass Boost, Reverb ConvolverNode, 8D LFO, Karaoke Vocal Remover, synthesizer suara latar prosedural nyata, A-B Loop aktif, & Sleep Timer fade-out 5 detik.

## [4.0.0] — TAKT v4.0 "OMEGA" Big Update

### Milestone 1 — Fix Kritis TAKT Listen, Jingle Prosedural & TAKT Hub
- Perbaikan total bug mikrofon `TAKT Listen` (`src/services/micCapture.ts`, `TaktListenModal.tsx`): tracker `peakDb` & durasi bebas stale-closure, fallback `getUserMedia` ke `{ audio: true }`, pemilih perangkat input mikrofon, cegah rebutan mic di Android WebView, izin `MODIFY_AUDIO_SETTINGS`, serta **Riwayat TAKT Listen** lokal (`listenHistory.ts`).
- **Signature Audio Jingle TAKT** prosedural via Web Audio API (`src/audio/taktChime.ts`) terintegrasi di `SplashIntro.tsx`.
- **TAKT Hub & Command Palette (`Ctrl+K`)** (`CommandPalette.tsx`), **Mode Berkendara** (`DrivingModeModal.tsx`), dan Electron Always-on-Top Mini Player IPC (`takt:set-always-on-top`).

### Milestone 2 — Multi-Source, Metadata Enricher, DSP Pro & Anti-Malware S16
- **S16 Anti-Malware Guard** (`src/services/security/mediaFileGuard.ts`): validasi magic bytes audio ketat (tolak EXE/ELF/Mach-O/HTML/SVG/JS polyglot), sanitasi metadata ID3/M3U/CSV.
- **Radio & Podcast Global/ID** (`radioAndPodcast.ts`), **Metadata Enricher & Smart Playlists** (`metadataEnricher.ts`), serta **DSP Pro** (`src/player/dspPro.ts`: 10-Band EQ + AutoEQ Headphone Database, Slowed+Reverb, Nightcore, 8D Spatial, Karaoke Vocal Ducking, Ambience Mixer, A-B Loop, ReplayGain).

### Milestone 3 — Next-Gen Lyrics, Chords & TAKT Studio (S19)
- Parser LRC karaoke per-kata + interpolasi halus, transpose chord (± semitone, slash chord, Capo helper, diagram jari gitar), dan **Timed Moments** (`lyricsAndChords.ts`).
- **TAKT Studio** (`TaktStudioModal.tsx`, `studioRenderer.ts`): desain poster 9:16 & 1:1 100% di perangkat (S19).

### Milestone 4 — Hybrid Auth, OAuth Token Vault (S15) & Cloud Sync
- **S15 OAuth Token Vault** (`tokenVault.ts` + Electron `safeStorage` DPAPI IPC): nol token mentah di `localStorage`.
- **OAuth 2.0 PKCE** (`oauthManager.ts`) untuk Google Drive (`appDataFolder` + `TAKT_Locker`), Spotify, YouTube Music, serta **Cloud Sync Union Merge & Deduplicator** (`cloudSync.ts`).

### Milestone 5 — Ekosistem Sosial (S17 & S18)
- Skema **Supabase Free Tier + Strict RLS (S18)** (`supabase/migrations/001_takt_social.sql`) + panduan setup (`docs/SOCIAL_SETUP.md`).
- **TAKT DM Zero-Trust (S17)** anti-XSS/anti-phishing + E2EE AES-GCM opsional, **Music Notes 24 Jam**, **Streak Api (🔥/🔵/🟣/👑) + Weekly Freeze**, **TAKT Quiz**, **Music Calendar**, dan `SocialHubView.tsx`.

## [3.0.0] — TAKT v4 ("Aman, Menawan, Semua Lagu, Berdua & Keluarga")

### Keamanan (S1–S14)
- **Media Proxy Hardening (S1, S3)**: Allowlist jenis konten ketat (`415 UNSUPPORTED_MEDIA_TYPE` untuk HTML/SVG/JS/XML), wajib `Content-Security-Policy: default-src 'none'; sandbox`, `nosniff`, `Content-Disposition: attachment`, strip `set-cookie`/`refresh`, batas ukuran streaming (256 MB audio / 8 MB gambar), serta token HMAC-SHA256 tertanda tangan (`server/proxyToken.ts`).
- **Rate Limit & Quota Guard (S2)**: Dukungan `RateLimitStore` memori & Upstash Redis REST, `getTrustedClientIp` anti pemalsuan `x-real-ip`, `QuotaGuard` dengan pemutus sirkuit 80%, dan `/api/health/sources` bebas panggilan API berkuota.
- **CORS & Basis API Tunggal (S5, S8)**: Hapus regex wildcard Vercel & domain ganda `takt.ohternyatapedia.my.id`; satu basis API `TAKT_API_BASE` di JS dan Android.
- **Electron & Desktop Hardening (S4, S6, S12)**: Validasi origin ketat (`new URL().origin`), `setPermissionCheckHandler`, tolak `will-attach-webview`, validasi pengirim IPC (`senderFrame`), proteksi DNS rebinding (`Host`), token sesi desktop 256-bit, CSP desktop ketat, Electron Fuses (`scripts/apply-electron-fuses.mjs`), serta `yt-dlp` terpin SHA-256 tanpa fallback `cwd`/`PATH`.
- **Android & Rantai Pasok CI (S7, S9, S11, S14)**: `UriSecurityValidator` (tolak `http://`, `../` traversal, symlink, `content://` asing), `allowBackup=false`, `networkSecurityConfig`, `dataExtractionRules`, WebView tanpa akses berkas; semua GitHub Actions dipin 40-char SHA, `npm ci`, `npm audit`, CodeQL, Gitleaks, Dependabot, `apksigner verify`, dan `attest-build-provenance`.

### Fungsional & Fitur Unggulan
- **Perbaikan iPhone Web App (F1)**: YouTube IFrame tetap terlihat dengan overlay ketuk, penahanan timeout saat `awaiting-tap`, prioritas sumber langsung iOS, dan catatan layar satu kali.
- **TAKT Listen 3 Lapis Gratis (F2)**: AcoustID gratis (`/api/recognize/acoustid`), pencocokan lirik LRCLIB + Jaro-Winkler top 3, AudD opsional, validasi sampel sunyi/pendek, dan panel diagnostik transparan.
- **Semua Lagu Dunia**: Korpus diperluas ke 102 kueri global (`scripts/playback-corpus.json`), Sumber Pribadi opsional (`HTTPS` only), dan bendera ekstraktor (`enableOnDeviceExtractor`, `enableYtdlp`).
- **Desain Baru & Logo Spectrum-T**: Palet *Ruang Gelap Hangat + Spektrum Hidup* (`--ink`, `--panel`, `--bone`, `--lime`, 4 tema + penjaga kontras WCAG ≥ 4.5:1), komponen `SpectrumBars`, dan logo baru `public/brand/logo.svg`.
- **Fitur Lokal-Pertama**: Editor Antrean (undo/redo 20 langkah, bulk delete, dedupe, riwayat), Wrapped Lokal, Cadangan Terenkripsi AES-256-GCM + PBKDF2 600k iterasi, Lingkar P2P tervalidasi skema + Blend, dan Mode Anak (PIN PBKDF2).
- **Toolchain**: Upgrade ke Express `5.3.0`, tambah Zod `4.6.7`, hapus `bun.lock` usang (`@google/genai`).
