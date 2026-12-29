# Changelog

## [16.5.2] — Cross-Device Resilience & Leo AI Hardening

- **Penguatan Leo AI Lintas Perangkat (`leoLocalSlm.worker.ts`, `leoSlmClient.ts`, `voiceEngine.ts`, `voiceFeedback.ts`, `LeoLogo.tsx`, `VoiceOrbOverlay.tsx`, `leoKnowledgeGrounding.ts`, `App.tsx`)**: Fallback otomatis WebGPU → WASM + pembatasan ONNX WASM `numThreads = 1` saat `!crossOriginIsolated` (anti-crash `SharedArrayBuffer` di Safari/iOS/WebView), pemulihan worker crash tanpa hang, rekomendasi aman `SmolLM2 360M` di iOS, `apiUrl()` untuk `/api/leo/knowledge`, penghapusan deadlock `echoGuardUntilMs = MAX_SAFE_INTEGER`, jaminan un-duck audio 15%, watchdog 30 detik anti-macet, serta proteksi decoder & MediaSession pada `<video>` LeoLogo.
- **Perbaikan Kompatibilitas Lintas Perangkat (`index.css`, `SourceStatusView.tsx`, `usePWAInstall.ts`, `ProfileModal.tsx`, `ErrorBoundary.tsx`, `BeatReactiveVisuals.tsx`, `EntryGateScreen.tsx`, `LiquidGlassSurface.tsx`, `SearchView.tsx`, `SocialHubView.tsx`)**: Perbaikan `filter` `:root` yang merusak `position: fixed` saat Reduce Glare / Night Comfort, fallback `@supports not (overflow-x: clip)`, `apiUrl('/api/health')`, guard `matchMedia` & `MediaQueryList.addListener` Safari lama, penanganan promise clipboard, kontras tombol ErrorBoundary, serta perbaikan kelas shadow Tailwind.

## [16.5.0] — ReFourX Signature Blue Brand Overhaul, Anti-AI-Slop Modals & Immersive Deep-Blue Music Player

- **ReFourX Signature Blue System**: Migrasi menyeluruh identitas warna dari hijau/lime ke Cobalt Electric Blue (`#2563EB`), Sky Cyan (`#38BDF8` / `#60A5FA`), dan Midnight Blue (`#080D18` / `#0F172A`) di seluruh 106 file UI/CSS + regenerasi 24 aset ikon, favicon, PWA, Splash, dan Android Adaptive Icon.
- **Anti-AI-Slop Modals (`EntryGateScreen`, `WhatsNewV13Modal`)**: Menghapus kotak stiker logo FX/RX tempelan, beralih ke header tipografi editorial, permukaan kaca berlapis `rgba(12, 18, 30, 0.88)`, scroll-mask fade halus anti-terpotong, dan tombol aksi proporsional biru.
- **Immersive Full-Bleed Deep-Blue Music Player & Karaoke Strip**: Full-bleed artwork dengan multi-stop dissolve, floating `♪ Best Part` pill, strip lirik karaoke 1-baris sinkron kata-per-kata dengan cross-fade vertikal 60fps, scrubber gradien biru + toggle sisa waktu (`-3:09`), tombol Play biru bercahaya, serta batas maks. 1 lagu per artis per rak Beranda (`capTracksPerArtist`).

## [16.0.0] — ReFourX v16: Liquid Swipe Onboarding, Dark-Glass Login & Sonic Vault OTP, Signature Kinetic Transitions, Full-Length Artist Audio & Studio v16 Preset Overhaul

### ReFourX Studio v16 — Preset Sinema & Galeri Visual
- **Overhaul 10 Preset Canvas Studio (`src/services/studioViralPresets.ts`)**: Peningkatan detail visual 60fps pada seluruh preset (*Vinyl 3D* dengan alur mikro + dual specular sheen + tonearm artikulasi, *VHS 1998* dengan tracking RGB + CRT vignette + timecode SMPTE & indikator baterai, *Chat DM* dengan kartu lagu + waveform live + tanda baca `✓✓`, *Polaroid* berlapis 2 lembar + stempel tanggal analog, *Cyber Wave* dengan matahari terpotong + langit bintang + refleksi spektrum, *Majalah Swiss Issue 16* dengan bingkai hairline + VU meter, *iOS Notes* dengan kartu lagu tersemat, *Y2K CD* dengan engsel jewel case bergerigi + prisma difraksi ganda + LCD VU, *Struk Lagu* bergerigi kertas termal autentik + kolom waktu, dan *Terminal TUI* dengan window chrome + spektrum multi-band).
- **Galeri Preset Visual & Filter Kategori (`src/components/studio/StudioPresetGallery.tsx`, `src/components/KlyxStudioModal.tsx`)**: Mengganti strip teks polos & ikon generik menjadi kartu preset bertumbnail SVG kustom, swatch palet editorial nyata, filter kategori (`Semua`, `Editorial`, `Analog`, `Sosial`, `Kinetik`), serta pemetaan penuh 4 mode editorial (`Swiss Minimal`, `Film 35mm`, `Matte Dark`, `Alabaster Light`).

### Pintu Depan, Autentikasi, Pemutaran & Transisi Kinetik
- **First-Time Liquid Swipe Onboarding & Dark-Glass Login Portal (`LiquidOnboarding.tsx`, `EntryGateScreen.tsx`, `AuthPrompt.tsx`, `server/routes/authRoutes.ts`)**: Onboarding gelombang cair 4 slide dengan *seamless edge blend*, halaman login *smoked-glass monolith* full-bleed video ambient, serta verifikasi **Sonic Vault Gmail OTP 6-digit** (HMAC-SHA256 + `timingSafeEqual`).
- **Fix Bug Profil Artis 30 Detik & Zero-Lag Streaming (`previewStreamGuard.ts`, `artistHandler.ts`, `resolveCache.ts`, `playbackClockStore.ts`)**: Memprioritaskan stream penuh berdurasi asli pada lagu Profil Artis (`previewUrl` mutlak fallback terakhir), LRU cache `<1ms`, prefetch cerdas, serta isolasi clock pemutar agar UI mobile bebas kedip.
- **ReFourX Signature Kinetic Transitions (`RefourxPageTransition.tsx`, `src/index.css`)**: Transisi GPU-only lintas layar (*Optical Aperture Wipe*, *Login Shutter Reveal*, *Sonic Horizon Split*, *3D Perspective Prism Deck Glide*, *Curtain Elevation*, dan *Elastic Spring Morph*) dengan fallback `prefers-reduced-motion`.

## [15.1.0] — ReFourX v15.1: Leo AI Super Cerdas (Qwen2.5 Lokal + Direct Wake "Leo" + No Sleep), Lockscreen Lirik & Player Lengkap, Editorial Wrapped & Tema Festival Kalender Otomatis

### Leo AI v15.1 — Otak Lokal-Pertama, Mic Responsif & Mode No Sleep
- **Intro Leo AI + Video Reveal (`SplashIntro.tsx`, `LeoLogo.tsx`, `public/brand/leo-reveal.mp4`)**: Perbaikan intro ReFourX anti-macet, tambahan babak *Supported Leo AI*, dan orb video reveal tanpa bingkai pada tombol mengambang & drawer Leo AI.
- **Otak On-Device Qwen2.5 + Agentic Planner 100% Tanpa API Key (`leoLocalSlm.worker.ts`, `leoSlmClient.ts`, `leoAgentPlanner.ts`, `leoKnowledgeRoutes.ts`)**: Pemilih model ONNX 3-tier (`Qwen2.5 0.5B` default, `Qwen2.5 1.5B`, `SmolLM2 360M`) dengan live token streaming & barge-in instan, perencana aksi multi-langkah + Undo 1-langkah, grounding Wikipedia gratis, Deep Lyrics RAG, memori fakta jangka panjang, serta isolasi ketat `severe_distress`.
- **Direct Wake `"Leo"` + `"Leo No Sleep"` & Perbaikan Mic Lintas Platform (`intentParser.ts`, `voiceEngine.ts`, `nativeVoiceBridge.ts`, `MainActivity.java`, `TaktPlayerPlugin.java`, `ReFourXVoiceService.java`, `VoiceOrbOverlay.tsx`)**: Panggil langsung `"Leo"` (dengan guard anti salah picu), mode **Leo No Sleep** (Screen Wake Lock + tanpa backoff tidur di Web, Electron, & Android), auto-trigger langsung setelah izin `RECORD_AUDIO` diberikan, penanganan seluruh phase error anti dead-state `listening`, serta perbaikan tata letak drawer Leo AI mobile.

### Lockscreen Lirik Sinkron, Wrapped Editorial & Tema Festival Kalender Real-Time
- **Lockscreen Lirik 5 Baris + Media Player Lengkap (`ReFourXLockscreenLyricsActivity.java`, `TaktPlaybackService.java`)**: Lirik sinkron 5 baris real-time + fetcher LRCLIB native, tombol Media3 *"Lirik Layar Kunci"*, SeekBar, Shuffle/Repeat, `-10d`/`+10d`, dan pemicu cepat **Mic Leo**.
- **Wrapped 2026 Editorial & Dock Bawah Mobile Presisi (`Wrapped2026KineticDeck.tsx`, `Wrapped2026AltModels.tsx`, `MobileBottomNav.tsx`, `DynamicIslandPlayer.tsx`)**: Perombakan Wrapped bebas AI-slop dengan 4 edisi editorial Swiss/Analog/Darkroom serta perapatan celah dock bawah mobile.
- **Palet Warna Penuh 7 Tema Festival & Kalender Otomatis Real-Time (`src/index.css`, `festivalThemes.ts`, `FestivalLiveBackdrop.tsx`, `AppearancePrivacyTab.tsx`, `SettingsModal.tsx`)**: Palet CSS-native lengkap untuk 7 tema perayaan, aura statis anti-hilang saat animasi dijeda, pelacak pergantian hari real-time (`calendarDayKey`), jendela Isra Mi'raj + fallback algoritmik Hijriah/Imlek pasca-2030, serta strip status kalender langsung di Pengaturan.
- **Perbaikan Serverless Vercel Node 22 ESM & Weekly Stream Corpus Health (`api/index.ts`, `server/**/*.ts`, `scripts/test-corpus.mjs`, `.github/workflows/corpus-health.yml`)**: Mengatasi `HTTP 500 FUNCTION_INVOCATION_FAILED` (`ERR_MODULE_NOT_FOUND`) dengan ekstensi impor `.js` native-ESM + `ipKeyGenerator` (`express-rate-limit` v8), menyelaraskan kontrak `tracks` & fallback `youtube-iframe` pada probe korpus, serta menjalankan verifikasi native-ESM lokal terstratifikasi di GitHub Actions.

## [15.0.0] — ReFourX v15: Dark Editorial Industrial Wide UI, Wrapped 2026 Kinetic (4 Visual Models), Leo AI Acoustic Core & Full OWASP Security Hardening

### Desain & Pengalaman Lintas Perangkat
- **Dark Editorial Industrial Full-Width Edge-to-Edge**: Penyelarasan 1:1 seluruh layar (Beranda, Eksplorasi, Now Playing, Pustaka, Sosial, Studio/Cam, EQ/Booster/Berkendara, Profil, dan 5 Tab Pengaturan) dengan palet `#0B0F0C` / `#121613` / `#C4F135` serta layout desktop lebar penuh tanpa pembatas sempit.
- **ReFourX Wrapped 2026 Kinetic + 4 Model Visual & Auto-Sync Real-Time**: 5 slide kinetic motion graphics dengan sinkronisasi langsung dari riwayat putar (`WRAPPED_UPDATED_EVENT` + `recentTracks`), 4 model visual yang dapat diganti (`Swiss Kinetic`, `Neon Vinyl Club`, `Majalah Analog / Zine`, `Sonic Aura 3D`), serta ekspor poster PNG 9:16.
- **Leo AI Acoustic Core**: Rombakan drawer asisten suara Leo dengan inti akustik beranimasi, kartu aksi cepat 2×2, gelembung percakapan kontras tinggi, dan bilah komposer terpadu.

### Keamanan, Database & Stabilitas CI
- **Fail-Closed Bearer JWT & Storage Hardening (`server/limits.ts`, `storageRoutes.ts`, `streamRoutes.ts`)**: Wajib `SUPABASE_JWT_SECRET` dengan allowlist ketat `HS256`, pemisahan cache stream tak bertanda tangan per sesi (`fullstream_v4_unsigned`), dan dialog passphrase backup pribadi minimal 10 karakter tanpa sandi statis.
- **Supabase RLS Self-Contained (`003_refourx_hardening.sql`, `004_refourx_rls_security_fix.sql`)**: Proteksi strict 2-pihak DM bebas rekursi, RPC atomik `create_direct_thread`, kualifikasi ketat `dm_messages.thread_id`, trigger kolom imutabel DM, serta upgrade otomatis tabel `lingkar_queue_votes`.
- **Isolasi Desktop & CI Security Gates (`server/desktop.ts`, `ipcHandlers.cjs`, `tokenVault.ts`, `.github/workflows/*`)**: Penghapusan wildcard `wss:` di CSP Electron, proteksi `/api/storage` dengan token desktop, cakupan `'discord'` di TokenVault/DPAPI, serta perluasan scan Gitleaks, CodeQL, dan `npm audit`.

## [13.0.0] — ReFourX v13: Sculptural Folded-Ribbon X, Linux First-Class, Asisten "Hai X", Lirik & Studio Generasi Baru, Virtualisasi 5.000+ Lagu & Audit Rilis Final

### Identitas Visual, Tema Editorial & Intro Baru (Sprint 6A)
- **Remake Logo Sculptural Folded-Ribbon X (`public/brand/*`, `src/components/KlyxLogo.tsx`, `scripts/generate-brand.mjs`, `scripts/generate-ico.mjs`)**: Satu sumber SVG pita lipat presisi untuk seluruh varian ikon Web/PWA, OG, Splash, 6-ukuran `build/icon.ico`, dan drawable monokrom Android.
- **Splash Intro Satu Kali & Chime Akustik (`SplashIntro.tsx`, `src/brand/introState.ts`, `src/audio/klyxChime.ts`)**: Animasi ~1,05 dtk, lewati 1-ketuk, otomatis nonaktif setelah kunjungan pertama, patuh `prefers-reduced-motion`, serta tombol *Putar Ulang Intro* di Pengaturan.
- **Sistem Tema Editorial & Kontras WCAG AA (`src/index.css`, `src/utils/contrastGuard.ts`)**: Penambahan tema **Light Editorial Matte** (`#F6F5F2`), layering tonal obsidian bersih tanpa glow neon berlebihan, dan jaminan kontras ≥ 4,5:1.

### Performa 5.000+ Lagu, Fokus, i18n, Demo Mode & Follow/Subscribe (Sprint 6B–6C)
- **Virtualisasi 60fps & CLS-0 (`VirtualTrackList.tsx`, `TrackArtwork.tsx`, `GeometricCover.tsx`)**: Windowing O(1) pada `PlaylistsView`, `SearchView`, `OfflineDeckView`, dan `QueueDrawer`, plus rasio aspek tetap dan gestur swipe di `DynamicIslandPlayer`.
- **Library Pinning, Ringkasan Pekan Ini & Smart Study Pomodoro (`libraryPinning.ts`, `listeningInsights.ts`, `WrappedStoryModal.tsx`, `SmartStudyPomodoroBar.tsx`)**: Sematkan hingga 6 album/playlist/artis, kartu statistik 7 hari (9:16 PNG) + lencana pencapaian lokal non-spam, dan sesi fokus Pomodoro 25/50 menit terhubung sintesis hujan/kafe.
- **Preset Onboarding, Kartu Rekomendasi & Multi-Bahasa (`onboardingPresets.ts`, `recommendationCard.ts`, `src/i18n/`)**: 4 profil cepat (Pelajar, Audiophile, Hemat Kuota, Kreator), ekspor Kartu Rekomendasi Lagu ReFourX di menu konteks, serta pemilih bahasa **Indonesia / English**.
- **Mode Demo (`?demo=1`), Apa yang Baru v13, Status Sumber (`/status`) & Ikuti/Subscribe (`demoAndRelease.ts`, `WhatsNewV13Modal.tsx`, `SourceStatusView.tsx`, `brand.json`)**: Katalog studio bebas royalti tanpa login wall, pemantau kesehatan node Piped/Invidious + `/api/health`, salin laporan bug non-personal ter-sanitasi, kartu **Ikuti & Subscribe** (YouTube, TikTok, Instagram terpusat di `brand.json`), dan kartu ekosistem **OHTERNYATA**.

### Lintas Platform, Asisten Suara, Lirik, Studio, Backend & Keamanan (Sprint 1–5C)
- **Asisten Suara "Hai X", Curhat Engine & Blocker (`src/features/v10/voiceBot/`, `ReFourXVoiceService.java`)**: Perintah berantai bahasa Indonesia, koreksi fonetik/fuzzy matching, kontrol suara penuh, dan pemblokiran lagu/artis presisi.
- **Linux First-Class, Windows Desktop, Android Media3 & iOS Swift (`electron/`, `native/android/`, `ios/App/App/`)**: Dukungan Wayland/X11, MPRIS2 D-Bus, Waybar JSON, System Tray, scrobbling Last.fm/ListenBrainz + Discord RPC opt-in, floating Dynamic Island overlay Android, dan WidgetKit iOS.
- **Layar Sedang Diputar, Panel Lirik Desktop & Studio/Cam (`LyricsFullscreenView.tsx`, `src/components/studio/`, `KlyxStudioModal.tsx`, `KlyxCamModal.tsx`)**: Panel lirik samping kanan desktop, lembar akor gitar/piano, preset **Aesthetic Video with Lyric** dari video pengguna, dan **Multi-Song Poster Editor**.
- **Backend Modular, Smart Playlists & Keamanan Sosial (`server/routes/catalog/`, `smartPlaylists.ts`, `supabase/migrations/003_refourx_hardening.sql`)**: Endpoint `/api/artist/:id`, Smart Dynamic Playlists, Radio Tuner, Speed Dial 3×3, RLS hardening, Sesi Privat, PBKDF2 ≥ 310.000 iterasi, EXIF stripper, dan CSP ketat.
- **SEO, CI/CD & Audit Rilis Final (`index.html`, `public/robots.txt`, `public/sitemap.xml`, `.github/workflows/ci.yml`, `corpus-health.yml`, `lighthouserc.json`, `e2e/smoke.spec.ts`)**: JSON-LD `SoftwareApplication`, cold-start serverless ringan di `api/index.ts`, guard merek untuk UI + dokumentasi, serta seluruh gerbang kualitas otomatis.

## [7.2.0] — Pemisahan Profil & Pengaturan, Modularisasi Inti, Circuit Breaker, Offline Lyrics, WebCodecs & Paritas Lintas Platform (Tasks 3–6)

### Profil Pengguna & Pengaturan Aplikasi Terpisah (Task 3)
- **Modal Profil Khusus (`src/components/ProfileModal.tsx`)**: Identitas pengguna dengan `SonicAuraAvatar` (plus unggah foto galeri), Nama Tampilan, Bio/Status, lencana Wilayah (`ID`), statistik pribadi (Streak Api `dmAndStreak.ts`, total menit/putar `wrappedStore.ts`, pemicu langsung **Wrapped Story** & **Time Capsule**), formulir **Edit Profil Cepat** (nama, bio, preset Sonic Aura, visibilitas privasi), serta autentikasi & tautan akun (`AuthPrompt`, `useAuthState`, Spotify Web API, Google Drive).
- **Pengaturan Aplikasi & Audio Ramping (`src/components/SettingsModal.tsx`)**: Fokus penuh pada konfigurasi teknis (Kualitas Audio, Equalizer/DSP Pro, Penguat Volume, Crossfade, Mode Audio/Video bawaan, Sumber Streaming & Prioritas Fallback, Penyimpanan Offline & status model Whisper, Tema/Kontras/Mode Anak, Panduan Optimasi Baterai, dan Diagnostik).
- **Navigasi Bersih (`FloatingTopBar.tsx`, `HomeView.tsx`, `App.tsx`)**: Profile Pill (avatar + nama + wilayah `ID`) terpisah dari tombol Pengaturan (ikon gir) di pojok kanan atas dan bagian bawah sidebar kiri, tanpa duplikasi ikon gir di dekat logo KLYX.

### Modularisasi Hook Audio & Rute Backend (Task 4)
- **Sub-Hook Pemutar (`src/hooks/player/`)**: Memecah `useAudioPlayer.ts` ke `useMediaSessionSync.ts` (Media Session API, tombol media perangkat keras, siklus latar/depan), `useAudioGraph.ts` (DSP Pro 10-band, Volume Booster, limiter, crossfade, gapless prefetch), dan `useStreamResolver.ts` (retry, pembatalan, pencarian versi alternatif).
- **Rute Server Modular (`server/routes/`)**: Memecah `server/core.ts` (2.828 → 37 baris assembler) ke `shared.ts`, `catalogRoutes.ts`, `streamRoutes.ts`, dan `lyricsRoutes.ts` dengan seluruh tanda tangan ekspor dan kebijakan keamanan tetap utuh.

### Circuit Breaker, Lirik Offline Terpadu, Whisper/WebCodecs & Command Palette (Task 5)
- **Circuit Breaker & Keamanan Proxy (`instanceHealth.ts`, `fallbackChain.ts`, `server/proxyToken.ts`, `server/limits.ts`)**: Status `CLOSED` → `OPEN` → `HALF_OPEN` melewati endpoint mati secara instan tanpa menunggu timeout; token proxy singkat 30 menit terikat sidik sesi (`sid`) dan *rate limiter* dengan penalti eskalasi.
- **Bundel Audio + Lirik Offline (`offlineStore.ts`, `lyricsStore.ts`, `OfflineDeckView.tsx`)**: Menyimpan `.lrc` tersinkron & sampul secara otomatis bersama blob audio di IndexedDB agar lirik bekerja 100% offline, lengkap dengan lencana `Lirik .LRC` di Offline Deck.
- **Cache Persisten Whisper & Ekspor WebCodecs (`transcribe.worker.ts`, `studioVideoEngine.ts`)**: Meminta `navigator.storage.persist()` dan memilih bobot terkuantisasi `q4`/`q8` persisten di Cache API; menambahkan jalur ekspor akselerasi perangkat keras `VideoEncoder` / `AudioEncoder` (`exportStudioVideoSmart`) dengan fallback otomatis ke Canvas `MediaRecorder`.
- **Command Palette Global (`CommandPalette.tsx`, `App.tsx`)**: Navigasi keyboard penuh (`↑`/`↓`/`Enter`/`Esc`), pencarian lagu instan, dan pintasan cepat Mode Audio/Video (`V`), Lirik (`L`), Equalizer (`E`), Volume Booster (`B`), Profil (`P`), dan Pengaturan (`,`).

### Paritas Lintas Platform — iOS Native & Electron Auto-Updater / WinGet (Task 6)
- **Bridge Audio Native iOS (`ios/App/App/KlyxAudioEnginePlugin.swift`, `KlyxBoostMapper.swift`, `KlyxAudioEnginePlugin.m`, `src/player/iosPlayback.ts`)**: Plugin Swift Capacitor menggunakan `AVAudioSession`, `AVAudioEngine` + `AVAudioUnitEQ` (EQ & Volume Boost hingga +12 dB), serta `MPNowPlayingInfoCenter` & `MPRemoteCommandCenter` untuk kontrol layar kunci.
- **Electron Auto-Updater & Otomasi WinGet (`electron/main.cjs`, `electron/preload.cjs`, `App.tsx`, `.github/workflows/build-installers.yml`, `docs/WINGET.md`)**: Integrasi `electron-updater` untuk pembaruan delta GitHub Releases dengan notifikasi dalam aplikasi + validasi & generasi manifest WinGet (`Ohternyatapedia.TAKT.yaml`) otomatis pada setiap tag rilis `v*`.

## [7.1.0] — Satu Pintu Satu Sesi & Hub Impor Playlist (Spotify 2026 & Berkas Lokal, I1–I22)

### Satu Pintu, Satu Sesi — Tidak Pernah Minta Login Lagi (I15–I22)
- **Satu Sumber Kebenaran & Mesin Keputusan (`src/services/auth/authState.ts`, `src/services/auth/featureAccess.ts`)**: Melacak `providers` (`google`, `spotify`, `email`), `supabaseConfigured`, `tokenRefreshing`, serta `standaloneSignedIn` dari brankas token. `useFeatureAccess(...)` menentukan akses seragam untuk Sosial, Sinkron, Impor Spotify, dan Pengaturan Akun.
- **Satu Komponen Masuk Tunggal (`src/components/AuthPrompt.tsx`)**: Seluruh tombol *"Masuk dengan Google/Spotify/Email"* disatukan di `AuthPrompt.tsx` (terkunci oleh tes statis CI). Saat `restoring` tampil *skeleton*; saat `signedIn` komponen otomatis mengembalikan `null` untuk semua fitur dalam aplikasi.
- **Penjelasan Jujur & Penautan 1 Ketukan**: Keadaan "sudah masuk tetapi fitur belum siap" menampilkan alasan eksplisit (`NOT_CONFIGURED`, `OFFLINE`, `TOKEN_REFRESHING` + tombol *Segarkan Sesi*, `PROVIDER_LINK_NEEDED` + tombol 1 ketukan **Hubungkan Spotify** — bukan login ulang). Panel **Diagnostik Login** di Pengaturan kini menampilkan `reason` keputusan per layar bergerbang tanpa token/rahasia.

### Hub Impor Playlist & Pencocokan Malas Hemat Kuota (I1–I14)
- **Hub 4 Jalur (`PlaylistImportHubModal.tsx`, `PlaylistsView.tsx`)**: **Berkas (CSV Exportify / JSON `Playlist1.json` / M3U / M3U8 / TXT)** 100% di perangkat · **Tempel Teks** · **Tautan Publik** · **Spotify Mode Pribadi**.
- **Parser Aman (`src/services/importers/parsers.ts`)**: Mendukung BOM, tanda kutip bertingkat, koma/baris baru dalam sel, auto-deteksi `,`/`;`/`\t`, melewati podcast/localTrack pada JSON Spotify, anti *prototype pollution*, penghapusan HTML/karakter kontrol, dan batas aman ≤ 5 MB / ≤ 5.000 baris / ≤ 400 karakter.
- **Tautan Publik Jujur (`/api/import-playlist`)**: Menghapus pemotongan senyap 15 lagu, melapor `fetchedCount` vs `totalAvailable` + tombol **Impor lengkap lewat berkas (CSV/JSON)**.
- **Klien Spotify Web API 2026 (`src/services/importers/spotifyApi.ts`)**: Memakai `GET /me/playlists` & `GET /playlists/{id}/items` (endpoint 2026), scope minimum `playlist-read-private playlist-read-collaborative`, token dari `tokenVault`, penandaan jujur playlist non-milik, dan galat terklasifikasi (`NOT_REGISTERED_USER`, `OWNER_NOT_PREMIUM`, `QUOTA_EXCEEDED` + `Retry-After`, `TOKEN_EXPIRED`, `NETWORK`).
- **Pencocokan Malas, Tinjau & Anggaran Kuota (`matcher.ts`, `matchScheduler.ts`)**: Playlist 500 lagu tampil instan (0 panggilan jaringan saat impor), resolusi saat diputar atau lewat **"Siapkan semua"** (klien dulu → server, konkurensi ≤ 3, pacing, backoff otomatis saat QuotaGuard aktif, Jeda/Lanjut/Batal, persistensi IndexedDB), skor kemiripan + ISRC (ambang `0,85` otomatis / `0,60` layar **Tinjau** / `< 0,60` **Cari Manual**), deduplikasi urutan asli, dan impor ulang menggabung tanpa menggandakan.
- **Hak Cipta, Privasi & Dokumen**: Hanya metadata (nol audio/DRM Spotify), dicatat di `docs/IMPORT.md`, `docs/QA_MANUAL.md` (§J), `docs/FEATURES.md`, dan *Pengaturan → Tentang*.

## [7.0.0] — KLYX v6: Pintu Depan & Mode Tamu, Volume Booster 400%, KLYX Cam (12 Filter Lirik), Rename & Intro Baru (K1–K37)

### Merek Terpusat KLYX, Logo Vektor & Intro 3 Mode (K1–K12)
- **Panduan Repo & Anti-Lupa**: Menambahkan `AGENTS.md`, `docs/READ_ME_FIRST.md`, `docs/PROGRESS.md`, dan `docs/BRAND.md`.
- **Modul Merek Terpusat (`src/brand/brand.json`, `src/brand/brand.ts`)**: Seluruh nama tampilan bermigrasi dari TAKT → **KLYX** di UI, HTML/OG/PWA, label Android, Electron, share footer, dan dokumen, sambil mempertahankan 100% identitas internal (`id.my.ohternyatapedia.takt`, paket Android, `takt_*` storage, `takt_playback`, `OAUTH_NATIVE_SCHEME = 'takt'`, `TAKT_API_BASE`, `takt-music.vercel.app`, jalur legacy `%APPDATA%\TAKT`, dan `nsis.guid`).
- **Dual Scheme (`takt://` + `klyx://`) & Verifikasi Otomatis**: Android Manifest + Electron `main.cjs`/`security.cjs` menerima `takt://auth` dan `klyx://auth`; skrip `scripts/check-brand.mjs` (terpasang di CI) dan `scripts/apply-brand.mjs` memastikan migrasi merek bersih.
- **Logo KLYX & Generator Aset (`public/brand/*`, `scripts/generate-brand.mjs`, `scripts/generate-ico.mjs`)**: Lambang K spektrum SVG murni (berwarna, monokrom, 16px, wordmark, lockup) + turunan otomatis PWA PNG, OG 1200×630, Splash 1080×1920, Windows `build/icon.ico` (6 ukuran 16–256px), serta Android adaptive icon XML (`foreground`, `background`, `monochrome`, `ic_stat_takt`).
- **Intro 3 Mode (`src/brand/introState.ts`, `SplashIntro.tsx`)**: Mode **Penuh** (~3,0 dtk pada pemasangan pertama/naik versi), **Singkat** (~1,2 dtk), **Mati** (0 dtk), serta hormat `prefers-reduced-motion` (0,6 dtk), tanpa kedipan putih, senyap default, dan lewati dengan ketukan setelah 0,4 dtk.

### Pintu Depan & Mode Tamu Tanpa Dark Pattern (K13–K18)
- **Layar Pintu Depan (`EntryGateScreen.tsx`, `src/services/auth/entryGate.ts`)**: Pilihan **Google**, **Spotify**, **Email (Kode OTP 6 digit)**, dan tombol sejajar **Lanjut tanpa akun (Tamu)** dengan target sentuh ≥ 44px, navigasi keyboard, aman 320px, dan tombol Back Android keluar aplikasi dari Pintu Depan.
- **Mode Tamu & Persistensi**: `entryChoice` tersimpan permanen; saat `authState === 'restoring'` tampil *skeleton* tanpa kedipan ke Pintu Depan; seluruh fitur lokal bekerja penuh di Mode Tamu; fitur Sosial/Sinkron menampilkan kartu kontekstual tanpa modal berulang; saat login pertama dari Tamu ditawarkan dialog opt-in cadangan 1× (default **"Nanti saja"**, tanpa unggah otomatis); tombol **Keluar** kembali ke Pintu Depan.

### Volume Booster 100–400% Lintas Platform (K19–K23)
- **Web & Electron (`src/player/volumeBooster.ts`, `useAudioPlayer.ts`)**: Rantai audio `MediaElementSource → EQ/DSP → GainNode → DynamicsCompressorNode (-3 dB, rasio 20:1) → AnalyserNode → destination` tanpa bungkus ganda, *gain ramp* halus 150 ms, serta indikator limiter aktif secara langsung.
- **Android Native (`TaktBoostMapper.java`, `TaktPlaybackService.java`, `TaktPlayerPlugin.java`)**: Pemetaan 100–400% → 0–1200 mB (+12 dB) ke `android.media.audiofx.LoudnessEnhancer`, pembaruan otomatis saat `audioSessionId` berubah, pelepasan aman saat berhenti, dan deteksi `BOOST_UNSUPPORTED`.
- **Keselamatan & YouTube IFrame (`VolumeBoosterModal.tsx`, `docs/BOOSTER.md`)**: Slider 100–400% langkah 10, preset cepat, konfirmasi tahan-tombol sekali per sesi di atas 200%, reset ke 100% saat buka ulang (kecuali *Ingat level boost* aktif), memori opsional per lagu (IndexedDB), serta nonaktif jujur pada YouTube IFrame lengkap dengan tombol **"Putar sumber yang bisa di-boost"**.

### KLYX Cam — Kamera HD + 12 Filter Lirik Mengambang (K24–K33)
- **Penangkapan Kamera & Privasi (`src/services/cam/cameraCapture.ts`, `KlyxCamModal.tsx`, `docs/CAM.md`)**: Tangga resolusi otomatis `1080p → 720p → bawaan` dengan label kualitas nyata dari `track.getSettings()`, balik kamera depan/belakang, lampu kilat (torch), grid pratinjau, penghentian trek ketat saat modal ditutup atau tab ke latar, izin kamera/mikrofon origin-ketat di Android (`MainActivity.java`) & Electron (`security.cjs`), serta 100% pemrosesan di perangkat.
- **Kompositor Terpadu & 12 Filter Lirik Murni (`camCompositor.ts`, `lyricFilters.ts`)**: Satu pipeline deterministik pratinjau = ekspor 9:16 tanpa `ctx.filter`, 12 filter (*Melayang*, *Orbit*, *Neon*, *Gelembung*, *Karaoke Pantul*, *Glitch RGB*, *Tulisan Tangan*, *Kaca*, *Bayangan Panjang*, *Hujan Huruf*, *Dekat Mulut*, *Sorot Satu Kata*) dengan area aman 6%, pembungkus kata Jawa/Sunda ≤ 3 baris, dan penjaga kontras.
- **Pelacakan Wajah Lokal Opsional (`faceTracker.ts`)**: Berjalan lokal ≤ 15 Hz menggunakan `FaceDetector` perangkat (tanpa unduh/unggah cloud), penghalus jangkar & transisi mulus > 400 ms saat wajah hilang; tanpa pelacakan semua filter tetap bekerja (`Dekat Mulut` nonaktif jujur dengan alasan jelas).
- **Integrasi Studio Audio (v5) & Lirik (v5.1)**: Klip 15d / 30d / 60d **Dengan lagu** atau **Tanpa lagu** (Strategi A/B/C tanpa fallback bisu diam-diam), opsi mikrofon (default MATI), serta integrasi penuh editor lirik (Transkripsi / Tempel / Ketuk-sinkron).

## [6.2.0] — TAKT v5.1: Lirik Untuk Semua Lagu (Khusus TAKT Studio, R33–R44)

### Pencocokan Berskor, Tangga Penyedia & Caption YouTube (R33–R36)
- **Pembersih Judul & Pencocokan Berskor (`src/services/lyrics/match.ts`)**: `cleanTitleVariants` (maks 4 variasi deterministik, membersihkan `(Official Video)`, `[Lirik]`, `DJ`, `Remix`, `Slowed`, `feat.`, emoji, kutip) dan `scoreCandidate` / `pickBestLrclibCandidate` (skor kemiripan judul + multi-artis + durasi ±3 dtk + preferensi `syncedLyrics` + ambang minimum + tie-breaker stabil).
- **Rute Server Baru (`/api/lyrics/v2`, `/api/lyrics/captions/:videoId`) & Upgrade `/api/lyrics`**: Validasi skema `zod`, batas laju, batas ukuran respons (256 KB JSON / 512 KB caption), timeout, `User-Agent` resmi LRCLIB, cache memori sementara 15 menit (tanpa penyimpanan lirik permanen di server), serta validasi host caption ketat.
- **Tangga Penyedia Terpadu (`src/services/lyrics/providers.ts`)**: LRCLIB → Caption YouTube (manual dulu, lalu otomatis berlabel `Caption YouTube (otomatis)`) → Lyrics.ovh (teks polos berlabel `Tidak tersinkron`) → bendera `enableExperimentalLyricProviders` (default MATI, `TODO-VERIFY`), lengkap dengan anggaran waktu dan laporan diagnostik per penyedia.
- **Parser Caption VTT/SRT/JSON3 (`src/services/lyrics/captions.ts`)**: Menghapus tag HTML, `[Music]`, `♪`, serta mendeduplikasi overlap *rolling* khas caption otomatis YouTube.

### Transkripsi di Perangkat, Tempel + Selaras, Ketuk-Sinkron, Editor LRC & Cache Lokal (R37–R42)
- **Transkripsi Whisper di Perangkat (`src/workers/transcribe.worker.ts`, `whisperPreprocess.ts`, `transcribeClient.ts`)**: Memakai `@huggingface/transformers` (Apache 2.0) dengan model ONNX `onnx-community/whisper-{tiny,base}_timestamped` & `small` (MIT), persetujuan unduh eksplisit (ukuran + Wi-Fi + hapus dari Pengaturan), pra-pemrosesan 16 kHz mono hanya pada jendela klip `studioAudioSource` (+ opsi penekanan vokal tengah), penyaring halusinasi, serta klasifikasi galat (`MODEL_DOWNLOAD_DECLINED`, `NO_WEBGPU_USING_WASM`, `OUT_OF_MEMORY`, `AUDIO_UNAVAILABLE`).
- **Tempel Lirik + Penyelarasan DP (`src/services/lyrics/aligner.ts`)**: Needleman-Wunsch berbasis Levenshtein kata toleran salah-dengar, baris hilang, dan baris ekstra dengan interpolasi waktu monoton.
- **Ketuk-Sinkron & Editor LRC (`src/services/lyrics/lrcCodec.ts`, `StudioLyricsEditorModal.tsx`)**: Ketuk baris saat klip berputar (kecepatan 0,75×, mundur 3 dtk, ulang baris), sunting `mm:ss.xx`, geser ±0,1 dtk global/baris, pisah/gabung, Undo/Redo, impor/ekspor `.lrc` aman (≤ 256 KB, tanpa HTML).
- **Cache Lokal IndexedDB (`src/services/lyrics/lyricsStore.ts`)**: Kunci `trackId` + pembulatan durasi; suntingan pengguna **selalu menang** atas sumber otomatis; tombol **Reset ke sumber**.
- **UI Studio Jujur (R41, R42)**: Label asal tampil di dock Studio saja (tidak ikut terekspor ke video), `resolveClipLyricsWithOrigin` tidak pernah menyembunyikan fallback secara diam-diam, keadaan kosong menampilkan 3 tombol (**Transkripsi otomatis** · **Tempel lirik** · **Ketuk-sinkron**), dan catatan hak cipta lirik ditambahkan di layar Tentang serta `docs/LYRICS.md`.
- **Pengukuran Ketersediaan & Korpus (R43, R44)**: `scripts/lyrics-corpus.json` (64 lagu nyata lintas 9 kategori) + `scripts/test-lyrics-coverage.mjs` + `docs/LYRICS.md` + `docs/QA_MANUAL.md` (§H).

## [6.1.0] — TAKT v5: Login Semua Device, Sesi Sosial Permanen, Studio 1m & Diagnostik Lagu

### Autentikasi Lintas Perangkat & Sesi Sosial Permanen (R1–R10, R26)
- **Perbaikan "No API key found in request"**: Normalisasi `VITE_SUPABASE_URL` (menghapus suffix `/rest/v1`, `/auth/v1`, `/realtime/v1`) dan `buildAuthorizeUrl` selalu menyertakan parameter `apikey` serta memvalidasi origin/host Supabase.
- **Brankas Token Aman per Platform (Invarian S15 — nol token di `localStorage`)**:
  - **Android**: Plugin native baru `TaktVaultPlugin` (Android Keystore AES-256-GCM) + `TaktVaultValidator` terdaftar di `MainActivity`.
  - **Windows (Electron)**: `safeStorage` DPAPI dengan fallback otomatis ke WebCrypto + IndexedDB jika `safeStorage` tak tersedia.
  - **Web / PWA (termasuk iPhone Safari)**: IndexedDB + kunci AES-256-GCM WebCrypto non-extractable + permintaan `navigator.storage.persist()`.
- **Sesi Permanen & Satu-Penerbang**: Menghapus fallback token Google pada `getAccessToken` (L-C), mutex single-flight `refreshSession()`, simpan token baru sebelum dipakai, jadwal refresh proaktif 60 detik sebelum kedaluwarsa, pemulihan pada `online`/`visibilitychange`, auto-retry REST 401 satu kali, dan reconnect Realtime dengan token baru.
- **Mesin State Auth Terpadu (`authState.ts`)**: `restoring | signedIn | signedOut` dengan batas tunggu 8 detik dan dukungan sesi tersimpan saat offline; **TAKT Sosial** menampilkan skeleton selama `restoring` dan tidak pernah berkedip ke layar login.
- **Deep Link, PKCE Persisten & Cadangan iPhone PWA**: Verifier PKCE + `state` tersimpan persisten di vault (TTL 10 menit, sekali pakai); Android Custom Tabs (`@capacitor/browser`) + `getLaunchUrl()` cold start; Electron protokol `takt://auth` + single-instance + tempel tautan manual; cadangan **Masuk dengan Email (Kode OTP 6 digit)** untuk iPhone PWA; panel **Diagnostik Login** tersanitasi di Pengaturan.

### TAKT Studio: Klip 1 Menit, Ekspor Audio Terpisah, Lockscreen & 3D Coding (R11–R19, R30)
- **Klip 15d / 30d / 1m (60 detik)** dengan clamping akurat untuk lagu pendek (<60 detik) dan penjadwalan lirik tersinkron penuh.
- **Mode Ekspor Audio Eksplisit**: Pilihan **Dengan lagu** (`-audio`) atau **Tanpa lagu** (`-silent`) yang tersimpan sebagai preferensi + opsi *Dengarkan saat merekam* (default senyap).
- **Pipeline Audio Terpisah (`studioAudioSource.ts`)**: Strategi A (unduh via URL teresolusi / `mediaProxyUrl` maks 64 MB + `decodeAudioData` + `AudioBufferSourceNode` terikat jam `AudioContext`), Strategi B (tangkapan WebAudio terverifikasi energi `AnalyserNode`), dan Strategi C (tidak pernah diam-diam menjadi video bisu — tampilkan dialog galat terklasifikasi dengan tombol *Lanjut tanpa lagu* / *Coba lagi* / *Batal*).
- **Stabilitas Ekspor 60 Detik**: Bitrate adaptif (8,5 Mbps untuk 60d, 12–14 Mbps untuk 15–30d, auto-downshift >150 MB), Screen Wake Lock + peringatan fallback, deteksi freeze tab latar (>1,4d), tombol Batal, timeslice 1 detik, serta konfigurasi tunggal preview = ekspor.
- **Upgrade Template Lockscreen & 3D Coding**: Rasio **4:3** (`1440×1080`), wallpaper swirl gelap, palet warna sampul otomatis dengan jaminan kontras WCAG ≥ 4,5:1, lirik gaya Apple Music (blur & skala bertahap), `elapsed / -remaining`, notifikasi Dynamic Island pill, serta 3D Coding IDE lengkap (tab `*.js` + `koplo.css`, breadcrumbs, ketikan per-karakter monoton, kotak sorot pink, IntelliSense 3 saran + tooltip tipe, diagnostik warna berbasis kata kunci, bokeh + ledakan konfeti pada baris sukses, paginasi blok 60d dengan `…`, dan throttling adaptif preview).

### Resolusi Lagu, DJ/Remix/TikTok & Diagnostik Lagu (R20–R24)
- Relaksasi ambang durasi minimum dari 45d → **15 detik** (dan maksimum 7200d) pada seluruh pencarian server & browser sehingga klip DJ/TikTok pendek tidak terbuang.
- Variasi kueri deterministik (maks 4 varian), fallback multi-kandidat hingga **8 kandidat**, cache negatif per-trackId ≤ 60 detik yang tidak memblokir kandidat lain, dan *Putar versi lain* yang mengingat ID gagal sepanjang sesi.
- Modal **Diagnostik Lagu** ("Detail") tersanitasi pada galat pemutaran + tombol *Salin laporan*, skrip CLI `scripts/diagnose-track.mjs`, serta +22 kueri DJ/Remix/TikTok baru di `scripts/playback-corpus.json` (termasuk `"dj i will be fine"`).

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
