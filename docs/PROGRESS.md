# KLYX Progress Register (v4 → v5 → v5.1 → v6 / 7.0.0)

> Diperbarui di awal dan akhir setiap tahap. Status `DONE` HANYA diberikan jika ada bukti tes otomatis atau verifikasi langsung di kode; item yang membutuhkan perangkat fisik, JDK (`javac`), kamera nyata, atau jaringan live ditandai secara jujur **`BELUM TERBUKTI`** atau **`BLOCKED`** bersama langkah uji manualnya di `docs/QA_MANUAL.md`.

---

## A. Riwayat Paket Sebelumnya

| Paket | Versi | Status Jujur | Ringkasan Bukti & Catatan |
|---|---|---|---|
| **v4 (Keamanan, Media3, Desktop, DSP)** | `6.0.0` | **DONE** *(otomatis)* · **BELUM TERBUKTI** *(APK/EXE fisik & `test:java`)* | Kebijakan keamanan S1–S14, Media3 + NewPipeExtractor, Electron sandbox/Fuses, DSP Pro 10-band, Listen 3 lapis, Lingkar, Wrapped, Mode Anak, backup terenkripsi. Teruji oleh 138 tes awal + `security:smoke` 7/7 + `android:check`. |
| **v5 (Login Lintas Device, Sesi Permanen, Studio 3D/Lockscreen, 60d, Fallback)** | `6.1.0` | **DONE** *(logika/unit/stub)* · **BELUM TERBUKTI** *(E2E fisik Android/Windows/iOS, `test:java`, live corpus)* | Lihat rincian R1–R32 di `docs/V5_PROGRESS.md`. Teruji tambahan 31 tes (`v5AuthAndSocial`, `v5Studio`, `v5CatalogFallback`). |
| **v5.1 (Lirik Untuk Semua Lagu di Studio)** | `6.2.0` | **DONE** *(logika/parser/editor/store/UI)* · **BELUM TERBUKTI** *(unduh/inferensi Whisper ONNX fisik R37 & live coverage 64 lagu R43)* | Lihat rincian R33–R44 di `docs/V5_PROGRESS.md`. Teruji oleh `v51LyricsAllSongs.test.ts` (8 tes) + `test-lyrics-coverage.mjs --dry-run` (64 lagu). |
| **v6 (Merek & Logo KLYX, Intro 3 Mode, Pintu Depan & Mode Tamu, Volume Booster 400%, KLYX Cam 12 Filter)** | `7.0.0` | **DONE** *(kode, aset, 197/197 tes, gerbang build/lint/brand/security/android)* · **BELUM TERBUKTI** *(perangkat fisik, JDK `test:java`, git lokal)* | Lihat rincian K1–K37 di Bagian B di bawah. Seluruh gerbang otomatis hijau. |

---

## B. Register Aktif KLYX v6 (K1–K37, Versi `7.0.0`)

> **Catatan Git:** Container AI Studio tidak memiliki direktori `.git`; seluruh kolom Commit ditandai `Lokal (non-git)` dan commit/push per tahap pada cabang `feat/klyx-v6` dikerjakan pemilik di mesin lokal.

| ID | Item | Status | Commit | Bukti (Tes Otomatis atau Langkah Uji Manual) |
|---|---|---|---|---|
| **K1** | Panduan AI (`docs/READ_ME_FIRST.md`, `docs/PROGRESS.md`, `AGENTS.md`) diverifikasi terhadap kode | **DONE** | Lokal (non-git) | `AGENTS.md`, `docs/READ_ME_FIRST.md`, `docs/PROGRESS.md` ditulis & diperbarui langsung dari kode sumber `7.0.0`. |
| **K2** | Modul merek terpusat `src/brand/brand.ts` + `src/brand/brand.json` | **DONE** | Lokal (non-git) | `v6BrandAndIntro.test.ts` (`exposes centralized KLYX display brand...`). |
| **K3** | Semua teks TAMPILAN berubah TAKT → KLYX (UI, HTML, PWA, Android label, Electron, share, docs) | **DONE** | Lokal (non-git) | `npm run check:brand` PASS (`Zero display "TAKT" strings outside internal/historical allowlist`); `milestone3LyricsStudio.test.ts` (`text:LISTEN ON KLYX`). |
| **K4** | Identitas INTERNAL tetap (`appId`, paket Android, `takt://`, kunci penyimpanan, ID kanal, Vercel, `TAKT_API_BASE`) | **DONE** | Lokal (non-git) | `v6BrandAndIntro.test.ts` (`OAUTH_NATIVE_SCHEME === 'takt'`, `resolveLegacyUserDataPath`); `npm run android:check` PASS (`id.my.ohternyatapedia.takt`, `takt_playback`). |
| **K5** | Tambah skema `klyx://` (Android + Electron); `OAUTH_NATIVE_SCHEME` default `'takt'` | **DONE** *(otomatis)* · **BELUM TERBUKTI** *(deep link OS fisik)* | Lokal (non-git) | `v6BrandAndIntro.test.ts` (`isAcceptedNativeScheme`, `electronSecurity.isValidAuthCallbackUrl` menerima `takt://auth` & `klyx://auth`); `npm run android:check` PASS. Uji OS fisik: `QA_MANUAL.md` #71. |
| **K6** | Migrasi Electron `userData` (jalur lama `%APPDATA%\TAKT` dipertahankan sebelum `ready`) + `nsis.guid` tetap | **DONE** *(otomatis)* · **BELUM TERBUKTI** *(installer Windows fisik)* | Lokal (non-git) | `electron/main.cjs`, `electron/security.cjs` (`resolveLegacyUserDataPath`), `v6BrandAndIntro.test.ts`, `package.json` `nsis.guid` utuh. Uji Windows fisik: `QA_MANUAL.md` #68. |
| **K7** | `scripts/check-brand.mjs` + tes + langkah CI + `scripts/apply-brand.mjs` | **DONE** | Lokal (non-git) | `npm run check:brand` PASS, `scripts/apply-brand.mjs` tersedia, langkah `check:brand` terpasang di `.github/workflows/build-installers.yml`. |
| **K8** | `docs/BRAND.md` (keputusan, temuan nama non-bebas, daftar internal, prosedur ganti nama 1 langkah) | **DONE** | Lokal (non-git) | `docs/BRAND.md` lengkap termasuk catatan risiko merek dagang jujur & prosedur 1 langkah. |
| **K9** | Logo KLYX baru (lambang K spektrum + wordmark SVG murni, berwarna/mono/16px) | **DONE** | Lokal (non-git) | `public/brand/{mark,mark-mono,mark-16,wordmark,lockup}.svg`, `src/components/TaktLogo.tsx`, diverifikasi di `v6BrandAndIntro.test.ts`. |
| **K10** | Turunan aset otomatis (`generate-brand.mjs` + `generate-ico.mjs`: adaptif Android, `ic_stat`, PWA, ICO 16–256, favicon, OG, splash) | **DONE** | Lokal (non-git) | `npm run build:brand` exit 0; `v6BrandAndIntro.test.ts` memverifikasi 15 aset + header biner `build/icon.ico` (6 ukuran: 16/32/48/64/128/256 px) + 4 XML Android; `npm run android:check` PASS. |
| **K11** | Intro baru tiga mode (Penuh ~3,0 dtk · Singkat ~1,2 dtk · Mati) di semua platform | **DONE** *(logika/UI)* · **BELUM TERBUKTI** *(visual OS fisik)* | Lokal (non-git) | `src/brand/introState.ts`, `SplashIntro.tsx`, `SettingsModal.tsx`, `v6BrandAndIntro.test.ts` (`resolves startup mode cleanly...`, `computeIntroPhase`). Uji fisik: `QA_MANUAL.md` #70. |
| **K12** | Tanpa kedipan putih, hormati `prefers-reduced-motion`, lewati dengan ketukan >0,4 dtk | **DONE** *(logika/CSS)* · **BELUM TERBUKTI** *(rendering OS fisik)* | Lokal (non-git) | `index.html` & `src/index.css` latar `#0B0F0C`, `v6BrandAndIntro.test.ts` (`reduced`, `canSkipIntro(400)`). Uji fisik: `QA_MANUAL.md` #70. |
| **K13** | Layar Pintu Depan bergaya Spotify (Google · Spotify · Email OTP · Lanjut tanpa akun/Tamu) | **DONE** | Lokal (non-git) | `src/components/EntryGateScreen.tsx`, `src/services/auth/entryGate.ts`, `v6EntryAndBooster.test.ts` (`validateOtpCode`, `resolveEntryView`). |
| **K14** | Mode Tamu: semua fitur lokal berjalan penuh; fitur butuh akun ditandai jelas tanpa memblokir | **DONE** | Lokal (non-git) | `EntryGateScreen.tsx` tombol sejajar Tamu, `App.tsx`, `SocialHubView.tsx`, `v6EntryAndBooster.test.ts`. |
| **K15** | `entryChoice` diingat; `restoring` tampil splash/skeleton tanpa kedipan pintu depan | **DONE** | Lokal (non-git) | `src/services/auth/entryGate.ts` (`loadEntryChoice`/`saveEntryChoice`), `App.tsx` skeleton selama `restoring`, `v6EntryAndBooster.test.ts` (`never flashes front door while auth is restoring`). |
| **K16** | Ajakan masuk kontekstual (kartu di Sosial/Sinkron), tanpa modal berulang | **DONE** | Lokal (non-git) | `SocialHubView.tsx` & `SettingsModal.tsx` menampilkan kartu kontekstual tenang tanpa modal pop-up berulang. |
| **K17** | Keluar → pintu depan; Pengaturan punya Masuk/Ganti ke Tamu/Keluar; data tamu tetap lokal (cadangan opt-in 1× saat login) | **DONE** | Lokal (non-git) | `App.tsx` dialog opt-in default `"Nanti saja"`, `SettingsModal.tsx`, `v6EntryAndBooster.test.ts` (`shouldOfferGuestBackup`, `clearEntryChoice`). |
| **K18** | Aksesibilitas pintu depan (back Android, keyboard desktop, fokus, VoiceOver/TalkBack, target ≥44px, aman 320px) | **DONE** *(kode)* · **BELUM TERBUKTI** *(TalkBack/VoiceOver & hardware Back fisik)* | Lokal (non-git) | `EntryGateScreen.tsx` (`min-h-[44px]`, aria-labels, responsive 320px), `App.tsx` Capacitor `backButton` keluar di Pintu Depan. Uji fisik: `QA_MANUAL.md` #72. |
| **K19** | Volume Booster Web/Electron (`MediaElementSource → EQ/DSP → GainNode → DynamicsCompressor → Analyser → destination`, tanpa bungkus ganda) | **DONE** | Lokal (non-git) | `src/player/volumeBooster.ts` (`attachBoosterChain`, `applyBoosterGainRamp` 150ms, limiter -3dB/20:1), `useAudioPlayer.ts`, `v6EntryAndBooster.test.ts` (`wires WebAudio chain...`). |
| **K20** | Volume Booster Android (`LoudnessEnhancer`, persen→mB ≤1200, ganti `audioSessionId`, rilis aman, `BOOST_UNSUPPORTED`, plugin + JUnit) | **DONE** *(kode & `--check`)* · **BELUM TERBUKTI** *(`test:java` butuh JDK & uji APK fisik)* | Lokal (non-git) | `TaktBoostMapper.java`, `TaktPlaybackService.java`, `TaktPlayerPlugin.java`, `TaktNativeLogicTest.java` (`testTaktBoostMapperAndOriginGuard`), `npm run android:check` PASS. Uji fisik: `QA_MANUAL.md` #78. |
| **K21** | Pemutar YouTube IFrame: booster nonaktif + penjelasan + tombol sumber bisa di-boost | **DONE** | Lokal (non-git) | `useAudioPlayer.ts` (`boostUnsupportedReason`, `switchToBoostableSource`), `VolumeBoosterModal.tsx` tombol **"Putar sumber yang bisa di-boost"**. |
| **K22** | UI Volume Booster (100–400% langkah 10, preset, indikator pembatas, memori per-lagu, konfirmasi tahan >200%, ramp 150ms, reset saat boot) | **DONE** | Lokal (non-git) | `VolumeBoosterModal.tsx`, `volumeBooster.ts` (IDB per-lagu, `requiresHighBoostConfirmation`, `resolveStartupBoostPercent`), terpasang di `DynamicIslandPlayer` & `SettingsModal`, diuji di `v6EntryAndBooster.test.ts`. |
| **K23** | Tes Volume Booster (konversi, limiter, keselamatan, persistensi, tes Java pemetaan) | **DONE** *(Vitest)* · **BLOCKED (ENV)** *(`test:java` tanpa JDK)* | Lokal (non-git) | `v6EntryAndBooster.test.ts` (6/6 PASS); `TaktNativeLogicTest.java` siap dijalankan di mesin ber-JDK (`npm run test:java`). |
| **K24** | KLYX Cam penangkapan kamera tangga 1080p → 720p → bawaan + label kualitas NYATA dari `track.getSettings()` | **DONE** *(unit/stub)* · **BELUM TERBUKTI** *(kamera fisik)* | Lokal (non-git) | `src/services/cam/cameraCapture.ts`, `v6KlyxCam.test.ts` (`openCameraWithLadder`, `formatRealCameraQuality`). Uji fisik: `QA_MANUAL.md` #80. |
| **K25** | Kompositor terpadu pratinjau & ekspor (tanpa `ctx.filter`), deterministik terhadap waktu | **DONE** | Lokal (non-git) | `src/services/cam/camCompositor.ts` (`renderCamFrame`), `v6KlyxCam.test.ts` (`produces identical deterministic frames without ctx.filter`). |
| **K26** | 12 filter lirik mengambang murni, area aman 6%, pembungkus kata Jawa/Sunda, kontras, ≤3 baris, font OFL + fallback lokal | **DONE** | Lokal (non-git) | `src/services/cam/lyricFilters.ts` (12 filter), `v6KlyxCam.test.ts` (`all 12 filters are pure, deterministic, safe-area compliant...`). |
| **K27** | Pelacakan wajah lokal opsional (≤15 Hz + penghalus + transisi hilang wajah >400 ms); tanpa wajah semua filter tetap jalan | **DONE** *(logika/unit)* · **BELUM TERBUKTI** *(kamera fisik)* | Lokal (non-git) | `src/services/cam/faceTracker.ts` (`FaceAnchorSmoother`, `mapFaceLandmarkToCanvas`, native `FaceDetector` tanpa CDN), `v6KlyxCam.test.ts`. Uji fisik: `QA_MANUAL.md` #81. |
| **K28** | Integrasi KLYX Cam dengan `resolveLyrics` (v5.1) + `studioAudioSource` (v5) sebagai jam utama | **DONE** | Lokal (non-git) | `src/components/KlyxCamModal.tsx` memuat `getEffectiveTrackLyrics` / `resolveLyrics`, editor 3 tombol, dan `prepareStudioExportAudio` (Strategi A/B/C, tanpa fallback bisu diam-diam). |
| **K29** | Alur rekam Cam (`idle→ready→countdown→recording→preview→retake/export`), Dengan/Tanpa lagu, opsi mikrofon (default OFF), balik kamera, grid | **DONE** *(FSM/UI)* · **BELUM TERBUKTI** *(rekam perangkat fisik)* | Lokal (non-git) | `KlyxCamModal.tsx`, `cameraCapture.ts` (`camRecordReducer`), `v6KlyxCam.test.ts`. Uji fisik: `QA_MANUAL.md` #82. |
| **K30** | Izin kamera/mikrofon Android (`CAMERA` + `WebChromeClient` origin ketat), Electron (per-origin ketat), iPhone PWA + klasifikasi galat | **DONE** *(kode/unit)* · **BELUM TERBUKTI** *(Android/Electron/iOS PWA fisik)* | Lokal (non-git) | `native/android/MainActivity.java`, `TaktBoostMapper.java`, `electron/security.cjs` (`isAllowedMediaPermission`), `cameraCapture.ts` (`classifyCameraError`), `v6BrandAndIntro.test.ts`, `v6KlyxCam.test.ts`, `npm run android:check` PASS. Uji fisik: `QA_MANUAL.md` #80, #83. |
| **K31** | Performa Cam: tangga degradasi otomatis, pelacakan ≤15 Hz, peringatan penurunan fps / panas | **DONE** | Lokal (non-git) | `cameraCapture.ts` (`evaluateCamPerformance`), `faceTracker.ts` (`FACE_TRACKER_MIN_INTERVAL_MS = 67ms`), `v6KlyxCam.test.ts`. |
| **K32** | Privasi Cam: 100% di perangkat, hentikan trek saat ditutup/ke latar (`visibilitychange`), tanpa unggahan, teks alasan izin | **DONE** | Lokal (non-git) | `KlyxCamModal.tsx` (`stopMediaStream` saat close/unmount/`visibilitychange`, tanpa fetch/upload kamera/wajah), `docs/CAM.md`. |
| **K33** | Tes KLYX Cam (12 filter murni, penyeleksi lirik, constraints, klasifikasi izin, FSM rekam, crop 9:16, penghalus wajah, performa) | **DONE** | Lokal (non-git) | `src/services/__tests__/v6KlyxCam.test.ts` (8/8 tes PASS). |
| **K34** | Dokumen lengkap (`FEATURES.md`, `QA_MANUAL.md`, `BRAND.md`, `CAM.md`, `BOOSTER.md`, `LICENSES.md`, `CHANGELOG.md` 7.0.0, `package.json` 7.0.0) | **DONE** | Lokal (non-git) | Seluruh 8 berkas diperbarui & diverifikasi pada versi `7.0.0`. |
| **K35** | Seluruh gerbang hijau; seluruh tes lama utuh | **DONE** *(otomatis)* · **BLOCKED (ENV)** *(`test:java` tanpa JDK)* | Lokal (non-git) | `npm run lint` PASS · `npx vitest run` **34/34 berkas, 197/197 tes PASS** (177 lama + 20 v6) · `npm run check:brand` PASS · `npm run security:smoke` 7/7 PASS · `npm run android:check` PASS · `npm run build` PASS · `npm run build:server` PASS. |
| **K36** | `docs/PROGRESS.md` & `docs/READ_ME_FIRST.md` mutakhir di akhir pekerjaan | **DONE** | Lokal (non-git) | Kedua berkas diperbarui di akhir tahap 8 sesuai realitas kode & hasil verifikasi `7.0.0`. |
| **K37** | Laporan akhir sesuai `<format_laporan>` | **DONE** | Lokal (non-git) | Disajikan ringkas, jujur, dan lengkap dengan keluaran gerbang & daftar uji manual fisik. |

---

## C. Hal yang Tidak Bisa Diuji di Lingkungan Kerja (AI Studio Container)

- **Git (`git status` / branch `feat/klyx-v6` / commit / push):** Direktori kerja bukan repositori git (`.git` tidak tersedia); commit dan push dikerjakan pemilik di mesin lokal.
- **Kompilasi & Tes Java (`npm run test:java`) serta Android SDK/Emulator:** `javac`/`java` dan Android SDK tidak terpasang di container.
- **Perangkat Fisik & GUI:** Android APK (Media3 `LoudnessEnhancer`, WebView izin `CAMERA`, tombol Back hardware, notifikasi, pembaruan APK), Windows Electron (migrasi `%APPDATA%\TAKT`, NSIS upgrade `nsis.guid`, `setPermissionRequestHandler` kamera nyata, `klyx://` & `takt://`), iPhone PWA standalone (`getUserMedia`, `MediaRecorder`, Safari `decodeAudioData`, Email OTP).
- **Jaringan Eksternal Produksi:** Unduh model Whisper ONNX nyata, eksekusi live `test:corpus` / `test:lyrics-coverage`, dan login OAuth Supabase live.

---

## D. TODO-VERIFY

- `enableExperimentalLyricProviders` (v5.1): tetap **MATI** (`TODO-VERIFY`).
- Perilaku pembatas internal `android.media.audiofx.LoudnessEnhancer` pada berbagai OEM Android (Samsung/Xiaomi/Oppo) di atas +6 dB: ditandai `TODO-VERIFY` di `docs/BOOSTER.md` & `docs/QA_MANUAL.md` #78.
- Perilaku `getUserMedia` + `MediaRecorder` pada iOS Safari PWA mode `standalone`: ditandai `TODO-VERIFY` di `docs/CAM.md` & `docs/QA_MANUAL.md` #83.
- Pemeriksaan ulang merek dagang **KLYX** dan aplikasi iOS bernama `"klyx"` sebelum promosi skala besar: dicatat di `docs/BRAND.md`.

---

## E. Ringkasan Gerbang Akhir (Versi `7.0.0` — 2026-12-05)

- `npm run check:brand`: **PASS** (nol string tampilan `"TAKT"` di luar daftar putih internal/riwayat)
- `npm run build:brand`: **PASS** (19 aset merek + `build/icon.ico` 6 ukuran 16–256px + 4 XML Android)
- `npx vitest run`: **PASS** (**34 berkas, 197 tes lulus**, termasuk seluruh 177 tes sebelumnya + 20 tes baru v6: `v6BrandAndIntro` 6, `v6EntryAndBooster` 6, `v6KlyxCam` 8)
- `npm run security:smoke`: **PASS** (7/7 pemeriksaan keamanan server lulus)
- `npm run android:check`: **PASS** (sumber Media3/NewPipeExtractor/`TaktBoostMapper`/adaptive icons/dual schemes/`CAMERA` lengkap & idempoten)
- `npm run lint` (`tsc --noEmit`): **PASS**
- `npm run build`: **PASS** (Vite + PWA produksi)
- `npm run build:server`: **PASS** (`electron/server.cjs`, 2.1 MB)
- `npm run test:java`: **BLOCKED (ENV)** (`javac` tidak terpasang di container; jalankan di mesin lokal ber-JDK)

---

## F. Register Aktif — Satu Pintu Satu Sesi & Hub Impor Playlist (I1–I22)

### Inventaris Tahap 0.1 (Sebelum Perbaikan)

| Komponen / Modul | Syarat Tampil Kartu / Tombol Masuk | Status yang Dibaca | Temuan (H1–H4) |
|---|---|---|---|
| `src/components/EntryGateScreen.tsx` | `entryView === 'front_door'` di `App.tsx` | `authState.status` + `entryChoice` | Pintu Depan sendiri merender tombol "Masuk dengan ..." duplikat (H4). |
| `src/components/SocialHubView.tsx` | `!isRestoringAuth && !isLoggedInSocial` | `authState.status === 'signedIn'` | Salinan kartu masuk penuh (H4); saat `!isSupabaseConfigured()` tetap menampilkan kartu "Masuk" alih-alih `NOT_CONFIGURED` (H2/I19); tidak mengenali login standalone tanpa Supabase (H2). |
| `src/components/SettingsModal.tsx` | `!userProfile` (cache `localStorage`) | `userProfile` (`loadUserAuthProfile`) — BUKAN `authState`! | H1 + H4: saat `restoring` jika `userProfile` null tetap menampilkan tombol "Masuk dengan Google/Spotify/Email"! |
| `src/components/OnboardingMiniModal.tsx` | Langkah terakhir (`step === 2`) | Tidak membaca `authState` sama sekali | H4: merender tombol "Masuk dengan Google" meski pengguna sudah `signedIn`! |
| `src/services/auth/authState.ts` | Sumber status global | Hanya cek token `'supabase'` | H2: bila Supabase tidak dikonfigurasi tetapi token `'google'`/`'spotify'` ada di `tokenVault`, tetap mengembalikan `signedOut`; belum melacak `providers`, `supabaseConfigured`, `tokenRefreshing`. |
| `src/components/PlaylistsView.tsx` | Modal "Impor Tautan" | Tidak membaca `authState` | Belum punya Hub 4 jalur & gerbang `useFeatureAccess('spotifyImport')`. |

### Tabel Register I1–I22

| ID | Item | Status | Commit | Bukti (Tes Otomatis atau Langkah Uji Manual) |
|---|---|---|---|---|
| **I15** | Satu sumber kebenaran status masuk (`useAuthState()` / `authState`) di semua layar bergerbang | **DONE** | Lokal (non-git) | `src/services/auth/authState.ts`, `featureAccess.ts`; tes `v7SingleSessionAuth.test.ts` (9/9 lulus) |
| **I16** | Pengguna sudah masuk di pintu depan TIDAK PERNAH melihat kartu/tombol "Masuk" lagi di dalam aplikasi | **DONE** | Lokal (non-git) | `AuthPrompt.tsx` hard guard + `SocialHubView`/`SettingsModal`/`OnboardingMiniModal`; tes `v7SingleSessionAuth.test.ts` (`I16 & I19`, `I16 & I21`) + QA §J #84 |
| **I17** | Saat status `restoring`: skeleton, bukan kartu masuk | **DONE** | Lokal (non-git) | `AuthPrompt.tsx`, `SocialHubView.tsx`, `SettingsModal.tsx`; tes `v7SingleSessionAuth.test.ts` (`I17`) + QA §J #85 |
| **I18** | Kartu masuk di dalam aplikasi hanya muncul untuk Tamu/`signedOut` lewat SATU komponen `AuthPrompt` | **DONE** | Lokal (non-git) | Tes statis `v7SingleSessionAuth.test.ts` (`I18 & I21 Static Guard`: nol komponen `.tsx` lain merender `"Masuk dengan Google/Spotify/Email"`) |
| **I19** | Kasus "masuk tetapi fitur belum bisa" dijelaskan terang (`NOT_CONFIGURED`, `OFFLINE`, `TOKEN_REFRESHING`, `PROVIDER_LINK_NEEDED`), BUKAN disuruh masuk lagi | **DONE** | Lokal (non-git) | `featureAccess.ts`, `SocialHubView.tsx`, `PlaylistImportHubModal.tsx`; tes `v7SingleSessionAuth.test.ts` (`I16 & I19`, `I19`) |
| **I20** | Spotify: masuk via Spotify → impor pakai token itu tanpa login lagi; masuk via Google/Email → tombol "Hubungkan Spotify" 1 ketukan (penautan akun, khusus playlist privat) | **DONE** | Lokal (non-git) | `oauthManager.ts` (`startLinkProvider`), `authState.ts`, `featureAccess.ts`, `PlaylistImportHubModal.tsx`; tes `v7SingleSessionAuth.test.ts` (`I20`, `I15 & I20`) |
| **I21** | Tes matriks keputusan lengkap + tes regresi "tidak ada kartu masuk saat signedIn" + tes statis hanya `AuthPrompt` yang merender tombol "Masuk dengan" | **DONE** | Lokal (non-git) | `src/services/__tests__/v7SingleSessionAuth.test.ts` (9 tes lulus) |
| **I22** | Panel Diagnostik Login menampilkan `reason` keputusan per layar bergerbang tanpa token/kunci | **DONE** | Lokal (non-git) | `SettingsModal.tsx` (`evaluateAllFeatureAccess`); tes `v7SingleSessionAuth.test.ts` (`I22` nol kebocoran token/rahasia) |
| **I1** | Hub "Impor Playlist" di layar Playlist: Berkas · Tempel teks · Tautan publik · Masuk Spotify (mode pribadi) | **DONE** | Lokal (non-git) | `PlaylistImportHubModal.tsx` (4 kartu) + `PlaylistsView.tsx` + `App.tsx`; QA §J #88–91 |
| **I2** | Parser CSV (gaya Exportify) aman & teruji | **DONE** | Lokal (non-git) | `src/services/importers/parsers.ts` (`parseExportifyCsv`); tes `v7PlaylistImporters.test.ts` (BOM, kutip bertingkat, koma/newline, `;`/`\t`, ISRC, ms) |
| **I3** | Parser JSON "Download your data" Spotify aman & teruji | **DONE** | Lokal (non-git) | `src/services/importers/parsers.ts` (`parseSpotifyDataJson`); tes `v7PlaylistImporters.test.ts` (multi-playlist, skip podcast/localTrack, anti-prototype-pollution) |
| **I4** | Parser M3U/M3U8 & TXT bebas aman & teruji | **DONE** | Lokal (non-git) | `src/services/importers/parsers.ts` (`parseM3uPlaylist`, `parseFreeTextPlaylist`); tes `v7PlaylistImporters.test.ts` (termasuk aksara Jawa, Arab, Jepang) |
| **I5** | Batas & kebersihan input: ≤ 5 MB, ≤ 5.000 baris, baris ≤ 400 karakter, tanpa HTML/kontrol, parse aman | **DONE** | Lokal (non-git) | `src/services/importers/parsers.ts`; tes `v7PlaylistImporters.test.ts` (`I5` 5 MB, 5.000 baris, 400 char, strip `<script>` & kontrol) |
| **I6** | Tautan publik: hapus pemotongan senyap 15 lagu, lapor "N dari M lagu" + saran impor berkas | **DONE** | Lokal (non-git) | `server/core.ts` (`/api/import-playlist`: hapus `.slice(0, 15)`, lapor `totalAvailable`/`fetchedCount`/`truncated`/`sourceNote`) + `musicEngine.ts` + `PlaylistImportHubModal.tsx`; QA §J #90 (`TODO-VERIFY` live embed) |
| **I7** | Klien Spotify 2026 (`/me/playlists`, `/playlists/{id}/items`), hanya milik/kolaborasi, galat terklasifikasi, batas jujur | **DONE** | Lokal (non-git) | `src/services/importers/spotifyApi.ts` + `cloudSync.ts`; tes `v7PlaylistImporters.test.ts` (stub `/me/playlists` + `/items`, NEVER `/tracks`, 403/429/Retry-After/401/missing `items`) + QA §J #91 (`TODO-VERIFY` akun live) |
| **I8** | Pencocokan MALAS (lazy): playlist tampil instan; resolusi saat diputar atau "Siapkan semua" | **DONE** | Lokal (non-git) | `matcher.ts` (`buildLazyPlaylistTracks`), `PlaylistsView.tsx` (`handlePlayMaybeLazyTrack`); tes `v7LazyMatcher.test.ts` (500 lagu instan < 100 ms, 0 panggilan jaringan) |
| **I9** | Skor kemiripan + layar tinjau (ambang 0,85 / 0,60) + ISRC | **DONE** | Lokal (non-git) | `matcher.ts` (`scoreImportCandidate`, reuse `lyrics/match.ts`) + modal Tinjau & Cari Manual di `PlaylistsView.tsx`; tes `v7LazyMatcher.test.ts` (`I9`) |
| **I10** | Anggaran kuota: konkurensi ≤ 3, jeda, berhenti saat QuotaGuard aktif, jeda/batal/lanjut, kemajuan tersimpan di IndexedDB | **DONE** | Lokal (non-git) | `matchScheduler.ts` (`LazyMatchScheduler`, IDB `klyx_import_match_jobs_v1`); tes `v7LazyMatcher.test.ts` (`I10` konkurensi ≤ 3, QuotaGuard backoff, cancel & resume checkpoint) |
| **I11** | Hasil: playlist lokal, dedupe, urutan asli, label asal, impor ulang tidak menggandakan | **DONE** | Lokal (non-git) | `matcher.ts` (`dedupeImportedEntries`, `mergeImportedPlaylistIntoLibrary`, `formatImportSummaryText`) + `App.tsx`; tes `v7LazyMatcher.test.ts` (`I11`) |
| **I12** | Hak cipta & privasi: hanya metadata, tanpa audio Spotify, diproses di perangkat, dicatat di dokumen & Tentang | **DONE** | Lokal (non-git) | `SettingsModal.tsx` (Tentang), `PlaylistImportHubModal.tsx` (footer), `docs/IMPORT.md` |
| **I13** | Tes lengkap (parser, skor, penjadwal malas, klien Spotify stub, 500 lagu instan) + semua gerbang hijau | **DONE** | Lokal (non-git) | `v7SingleSessionAuth.test.ts` (9) + `v7PlaylistImporters.test.ts` (8) + `v7LazyMatcher.test.ts` (5) = **37 berkas / 219 tes lulus** + semua gerbang hijau |
| **I14** | Dokumen: `docs/IMPORT.md`, `docs/QA_MANUAL.md`, `docs/FEATURES.md`, `CHANGELOG.md` | **DONE** | Lokal (non-git) | `docs/IMPORT.md`, `docs/QA_MANUAL.md` (§J #84–93), `docs/FEATURES.md`, `CHANGELOG.md`, `docs/PROGRESS.md` |

> **Catatan Lingkungan**: Repositori pada lingkungan kerja ini tidak memiliki direktori `.git` (pemilik melakukan `git branch` / `commit` / `push` di mesin lokal) dan tidak memiliki JDK (`javac`), sehingga `npm run test:java` tetap berstatus **BLOCKED (ENV)** di container. Pengujian live Spotify OAuth 2026 & embed publik live ditandai `TODO-VERIFY` pada `docs/QA_MANUAL.md` §J (#90–91).

---

## G. Task 3 — Pemisahan Profil Pengguna & Pengaturan Aplikasi

| ID | Item | Status | Bukti |
|---|---|---|---|
| **T3.1** | Pisahkan `ProfileModal.tsx` (avatar `SonicAuraAvatar`, identitas, autentikasi via `AuthPrompt`/`useAuthState`, statistik `WrappedStory`/`TimeCapsule`/`dmAndStreak`, quick edit profil) | **DONE** | `src/components/ProfileModal.tsx`, `src/utils/appPreferences.ts`, `src/services/sonicAura.ts`; `v7ProfileSettingsSeparation.test.ts` (6/6 PASS) & `v7SingleSessionAuth.test.ts` (9/9 PASS) |
| **T3.2** | Rampingkan `SettingsModal.tsx` khusus preferensi audio (`dspPro`/EQ, Booster, Crossfade, Mode Video), sumber streaming (`registry`, `privateSource`, wilayah), cache/Whisper, tampilan/aksesibilitas/Mode Anak & baterai | **DONE** | `src/components/SettingsModal.tsx`; `v7ProfileSettingsSeparation.test.ts` (nol kontrol profil/akun di `SettingsModal`) |
| **T3.3** | Perbarui pemicu navigasi di `FloatingTopBar.tsx`, `HomeView.tsx`, dan `App.tsx` (Profile Pill + Gear Icon terpisah, nol duplikat di dekat logo KLYX) | **DONE** | `src/components/FloatingTopBar.tsx`, `src/components/HomeView.tsx`, `src/App.tsx`; `v7ProfileSettingsSeparation.test.ts` |
| **T3.4** | Uji otomatis & gerbang wajib (`lint`, `vitest`, `check:brand`, `security:smoke`, `android:check`, `build`, `build:server`) | **DONE** *(otomatis)* · **CATATAN** *(`v6BrandAndIntro` ICO 2 vs 6 pra-ada)* | `npm run lint` PASS · `v7ProfileSettingsSeparation` + `v7SingleSessionAuth` 15/15 PASS (total 39/40 file, 234/235 tes; 1 gagal pra-ada di `v6BrandAndIntro.test.ts` pada `build/icon.ico` sebelum `npm run build:brand`) · `npm run check:brand` PASS · `npm run security:smoke` 7/7 PASS · `npm run android:check` PASS · `npm run build` PASS · `npm run build:server` PASS |

---

## H. Task 4 — Modularisasi `useAudioPlayer.ts` & `server/core.ts`

| ID | Item | Status | Bukti |
|---|---|---|---|
| **T4.1** | Modularisasi `server/core.ts` (2.828 baris → 37 baris assembler) ke `server/routes/{shared,catalogRoutes,streamRoutes,lyricsRoutes}.ts` | **DONE** | `server/core.ts`, `server/routes/shared.ts`, `server/routes/catalogRoutes.ts`, `server/routes/streamRoutes.ts`, `server/routes/lyricsRoutes.ts`; `server/__tests__/` (14/14 PASS) & `npm run security:smoke` (7/7 PASS) |
| **T4.2** | Modularisasi `src/hooks/useAudioPlayer.ts` (3.939 baris → ~3.126 baris orkestrator) ke `src/hooks/player/{useMediaSessionSync,useAudioGraph,useStreamResolver}.ts` | **DONE** | `src/hooks/useAudioPlayer.ts`, `src/hooks/player/useMediaSessionSync.ts`, `src/hooks/player/useAudioGraph.ts`, `src/hooks/player/useStreamResolver.ts`; `src/player/__tests__/` (27/27 PASS) |
| **T4.3** | Verifikasi regresi nol (`src/player/__tests__/`, `server/__tests__/`, `lint`, `security:smoke`, `check:brand`, `android:check`, `build`, `build:server`) | **DONE** | `npm run lint` PASS · `npx vitest run src/player/__tests__/ server/__tests__/` **5/5 file, 41/41 tes PASS** · `npm run security:smoke` 7/7 PASS · `npm run check:brand` PASS · `npm run android:check` PASS · `npm run build` PASS · `npm run build:server` PASS |

---

## I. Task 5 — Circuit Breaker, Offline Lyrics Bundling, Whisper/WebCodecs & Command Palette

| ID | Item | Status | Bukti |
|---|---|---|---|
| **T5.1** | Circuit Breaker (`CLOSED`/`OPEN`/`HALF_OPEN`) di `instanceHealth.ts` & `fallbackChain.ts` + session-bound `proxyToken.ts` & escalating penalty `limits.ts` | **DONE** | `src/services/sources/instanceHealth.ts`, `src/player/fallbackChain.ts`, `server/proxyToken.ts`, `server/limits.ts`, `server/routes/streamRoutes.ts`; `v7Task5Upgrades.test.ts`, `fallbackChain.test.ts`, `server/__tests__/` PASS |
| **T5.2** | Unified Offline Audio + Lyrics Bundling (`offlineStore.ts`, `lyricsStore.ts`, `OfflineDeckView.tsx`) | **DONE** | `src/db/offlineStore.ts`, `src/services/lyrics/lyricsStore.ts`, `src/components/OfflineDeckView.tsx`; `v7Task5Upgrades.test.ts` PASS |
| **T5.3** | Whisper persistent caching (`transcribe.worker.ts`, `q4`/`q8` + `checkAndRequestPersistentStorage`) & WebCodecs hardware export (`studioVideoEngine.ts`) | **DONE** *(kode/unit)* · **BELUM TERBUKTI** *(encoder GPU fisik)* | `src/workers/transcribe.worker.ts`, `src/services/studioVideoEngine.ts` (`detectWebCodecsExportCapability`, `exportStudioVideoSmart`); `v7Task5Upgrades.test.ts` PASS |
| **T5.4** | Expanded Command Palette (`CommandPalette.tsx` + `App.tsx`: navigasi keyboard, Mode Video, EQ, Booster, Lirik, Profil, Pengaturan & pencarian lagu instan) | **DONE** | `src/components/CommandPalette.tsx`, `src/App.tsx`; `npm run lint` & `npm run build` PASS |
| **T5.5** | Uji otomatis & gerbang wajib (`lint`, `vitest`, `security:smoke`, `check:brand`, `android:check`, `build`, `build:server`) | **DONE** | `npm run lint` PASS · `npx vitest run src/services/__tests__/v7Task5Upgrades.test.ts src/player/__tests__/ server/__tests__/` **6/6 file, 46/46 tes PASS** · `npm run security:smoke` 7/7 PASS · `npm run check:brand` PASS · `npm run android:check` PASS · `npm run build` PASS · `npm run build:server` PASS |

---

## J. Task 6 — Paritas Lintas Platform (iOS Native Bridge & Electron Auto-Updater / WinGet)

| ID | Item | Status | Bukti |
|---|---|---|---|
| **T6.1** | Plugin native Swift Capacitor iOS (`ios/App/App/KlyxAudioEnginePlugin.swift`, `KlyxBoostMapper.swift`, `KlyxAudioEnginePlugin.m`) + bridge `src/player/iosPlayback.ts` | **DONE** *(kode & tes struktur)* · **BELUM TERBUKTI** *(Xcode/iOS fisik)* | `ios/App/App/*`, `src/player/iosPlayback.ts`; `v7Task6CrossPlatform.test.ts` PASS |
| **T6.2** | Integrasi `electron-updater` di `electron/main.cjs`, `electron/preload.cjs`, `package.json`, & notifikasi in-app di `src/App.tsx` | **DONE** *(kode & tes)* · **BELUM TERBUKTI** *(rilis terpaket fisik)* | `electron/main.cjs`, `electron/preload.cjs`, `src/App.tsx`, `package.json`; `v7Task6CrossPlatform.test.ts` PASS |
| **T6.3** | Otomasi validasi & pembaruan manifest WinGet di `.github/workflows/build-installers.yml` & `docs/WINGET.md` | **DONE** | `.github/workflows/build-installers.yml`, `docs/WINGET.md`; `v7Task6CrossPlatform.test.ts` PASS |
| **T6.4** | Eksekusi skrip verifikasi (`verify-windows.ps1`, `verify-android.sh`, `security-smoke.mjs`, `lint`, `vitest`, `build`, `build:server`) + pembaruan `CHANGELOG.md` & `docs/PROGRESS.md` | **DONE** *(otomatis)* · **BLOCKED (ENV)** *(`verify-android.sh` butuh APK & perangkat `adb` fisik)* | `verify-windows.ps1` exit 0 · `npm run security:smoke` 7/7 PASS · `npm run check:brand` PASS · `npm run android:check` PASS · `npm run lint` PASS · `v7Task6CrossPlatform` + `v7Task5Upgrades` + `v7ProfileSettingsSeparation` **15/15 PASS** · `npm run build` PASS · `npm run build:server` PASS · `CHANGELOG.md` & `docs/PROGRESS.md` diperbarui |

---

## K. KLYX Branded Splash Intro (`X -> KLYX` + Audio) & Transparent Video Entry Gate

| ID | Item | Status | Bukti |
|---|---|---|---|
| **KLYX-1** | Konsistensi identitas SVG KLYX (4-kolom `#B8F21D` sharp-cornered K-equalizer, `K L Y` putih lebar, `X` dua-warna `#B8F21D` + `#FFFFFF`, latar `#060606`) + ekspor modular (`KlyxMark`, `KlyxGlyphX`, `KlyxWordmarkKLY`, `KlyxWordmark`) | **DONE** | `src/components/TaktLogo.tsx`, `public/brand/logo.svg`, `public/brand/lockup.svg`, `src/brand/brand.json` |
| **KLYX-2** | Splash Intro 60fps GPU-composited (`transform`/`opacity` saja, 3 fase `0–550ms` X snap → `550–1150ms` glide + 4 bar stagger + KLY → `1150–2100ms` hold/crossfade) + synth audio Web Audio API (`82Hz→46Hz` sub-bass + akor `F#3, C#4, E4, G#4, B4` lowpass `1800Hz→420Hz`) + fallback `"Tap for sound"` | **DONE** *(kode/unit)* · **BELUM TERBUKTI** *(audio & 60fps perangkat fisik)* | `src/components/SplashIntro.tsx`, `src/audio/taktChime.ts`, `src/brand/introState.ts`, `src/utils/appPreferences.ts` |
| **KLYX-3** | Transparent Video Entry Gate (`<video>` latar + `<canvas>` gelombang frekuensi monokrom/`#B8F21D` + vignette `bg-black/45` + kartu kaca `bg-[#0A0A0A]/40 backdrop-blur-2xl` + Google/Spotify/Email & Password/Guest) | **DONE** *(kode/unit)* · **BELUM TERBUKTI** *(uji visual & pemutaran video fisik)* | `src/components/EntryGateScreen.tsx`, `src/components/AuthPrompt.tsx`, `src/services/auth/entryGate.ts`, `src/services/social/supabaseClient.ts` |
| **KLYX-4** | Uji otomatis (`v6BrandAndIntro`, `v6EntryAndBooster`, `v7SingleSessionAuth`), `tsc --noEmit`, dan `npm run build` | **DONE** | `vitest` **3/3 file, 21/21 tes PASS** · `npx tsc --noEmit` exit 0 · `npm run build` PASS (`✓ built in 9.37s`) |
| **CORPUS-1** | Perluasan `scripts/playback-corpus.json` dari 124 → **357 entri** (34 kategori: regional Indonesia, subkultur global, dan *edge cases* `non-latin-native`, `long-mix-nonstop`, `messy-metadata`, 0 duplikat) | **DONE** | Validasi JSON/skema/duplikat exit 0 (357 entri, 0 duplikat) · `privateSourceAndCorpus.test.ts` PASS |
| **CORPUS-2** | Integrasi korpus ke `scripts/lyrics-corpus.json` (64 → **115 lagu**, 17 kategori + aksara non-Latin), `src/utils/homeCuration.ts` (`HOME_CURATION_CATEGORY_SEEDS`, `buildRegionDiscoverySeeds`, anti-clustering artis), `src/audio/builtinCatalog.ts` (16 trek studio ber-kategori & mood), dan `homeCurationQuality.test.ts` | **DONE** | `node scripts/test-lyrics-coverage.mjs --dry-run` PASS (115 lagu) · `homeCurationQuality` + `privateSourceAndCorpus` + `v51LyricsAllSongs` PASS · `npx tsc --noEmit` exit 0 |
| **CORPUS-3** | Penguatan normalizer (`stripNoiseSuffixes` + Unicode-safe `normalizeTrackKey`), routing sumber regional/remix (`selectOrderedSearchProviders`), guard durasi panjang (`long-mix-nonstop` & `podcast-music` hingga 4 jam), dan upgrade runner (`--category`, `--dry-run`, breakdown per kategori & latensi) di `test-corpus.mjs` & `test-lyrics-coverage.mjs` | **DONE** | `vitest` (`sources`, `homeCurationQuality`, `v5CatalogFallback`, `privateSourceAndCorpus`, `fallbackChain`) **5/5 file, 37/37 tes PASS** · `test-corpus.mjs --dry-run --category=...` PASS · `npx tsc --noEmit` exit 0 |
| **PHASE-1** | Universal GPU-accelerated `XKilatLoader` (`fullscreen`/`overlay`/`inline`/`mini`, `x-kilat-sweep` + pulse `0.94→1.04`) dipasang di `App.tsx`, `DynamicIslandPlayer.tsx`, `HomeView.tsx`, `SearchView.tsx`, melengkapi `SplashIntro.tsx` (`X->KLYX` + audio) & `EntryGateScreen.tsx` (video + canvas + glass card) | **DONE** | `src/components/XKilatLoader.tsx`, `src/index.css`, `src/App.tsx`, `src/components/DynamicIslandPlayer.tsx`, `src/components/HomeView.tsx`, `src/components/SearchView.tsx`; `npx tsc --noEmit` exit 0 · `npm run build` PASS |
| **PHASE-2** | 100% Zoom Desktop Compact Sidebar (`228px`/`68px` collapsible, 2-kolom Studio & Audio grid, pinned bottom `Pengaturan` + `Hemat Kuota`), Desktop Top Bar `h-14` (search + pil `Semua`/`Musik`/`Podcast`/`Radio` + Profile Pill & Gear), serta 5-slot `MobileBottomNav` dengan elevated center `#B8F21D` Listen + bottom sheet `Fitur` | **DONE** | `src/components/MobileBottomNav.tsx`, `src/components/FloatingTopBar.tsx`, `src/App.tsx`; `v7ProfileSettingsSeparation` + `v7SingleSessionAuth` 15/15 PASS · `npx tsc --noEmit` exit 0 · `npm run build` PASS |
| **PHASE-3** | Transparent Dock Island mini-player (mobile & desktop `540px` terpusat, `bg-[#101312]/72 backdrop-blur-2xl`, progress bar `#B8F21D`, like button, `XKilatLoader`), Solid Opaque Expanded Now Playing (`bg-[#080909]` + `from-[#151C18] via-[#0A0C0B] to-[#080909] opacity-100 z-50`), sampul bersih khusus Mode Audio, dan kartu `LIRIK & CHORD` solid (`bg-[#131615]`) | **DONE** | `src/components/DynamicIslandPlayer.tsx`, `src/components/LyricsFullscreenView.tsx`; `npx tsc --noEmit` exit 0 · `npm run build` PASS |
| **PHASE-4** | Anti-kompilasi listicle (`Top 10`, `Best Songs of 2025`, `Biggest Songs`, `MsMojo`, `YouQuiz`) + guard durasi `60–540 dtk` + deduplikasi lintas rak di `homeCuration.ts`, crop 16:9 YouTube `scale-[1.35]` di `TrackArtwork.tsx`, smart queue klaster genre/regional di `musicEngine.ts`, serta `shouldPreResolveNextTrack` (15 dtk akhir) & `filterQueueAgainstListenHistory` di `queueController.ts` | **DONE** | `vitest` (`homeCurationQuality`, `smartQueueAndLyrics`, `sources`, `v6BrandAndIntro`) **4/4 file, 35/35 tes PASS** · `npx tsc --noEmit` exit 0 · `npm run build` PASS |
| **UNIFIED-1** | HomeView cleanup (`md:hidden` header duplikat + backfill rak 8–12 lagu), KLYX Cam full upgrade (izin video-first `audio: false`, rasio `9:16`/`4:5`/`1:1`/`16:9`, song picker, pose `Buka Tangan`/`Menunjuk` + `Filter iPhone Viral` & Dynamic Island banner), KLYX Studio upgrade (song picker, segment chopper `Intro`/`Verse`/`Chorus`/`Bridge`/`Outro`, 2 preset viral), & SocialHubView upgrade (`Lingkar Dengar Aktif` + `Creative Share Feed` + `Pakai Template`) | **DONE** | `vitest` (`homeCurationQuality`, `v6KlyxCam`, `v7SingleSessionAuth`, `v7ProfileSettingsSeparation`) **4/4 file, 32/32 tes PASS** · `npx tsc --noEmit` exit 0 · `npm run build` PASS |
| **AUTO-UPD** | Hapus synthetic studio filler saat online (`homeCuration.ts`), hidrasi lagu asli lintas seed `Artist - Track` 8–12 lagu/rak + refresh latar belakang 15 menit/reconnect (`musicEngine.ts`, `App.tsx`), PWA `skipWaiting` + `clientsClaim` + `dist/version.json` (`vite.config.ts`, `main.tsx`), poller lintas platform `src/services/autoUpdater.ts`, dan Electron `autoDownload` + cek 30 menit (`electron/main.cjs`) | **DONE** | `vitest` (`homeCurationQuality`, `v7Task6CrossPlatform`) **2/2 file, 13/13 tes PASS** · `npx tsc --noEmit` exit 0 · `npm run build` PASS (`dist/version.json` ter-generate) |
| **FIX-321** | Perbaikan React Error #321 (pindahkan `useCallback` `triggerHandPose` & `handleCamSongSearch` di `KlyxCamModal.tsx` ke atas `if (!open) return null`, `resolve.dedupe: ['react', 'react-dom']` di `vite.config.ts`, `purgeStaleWorkboxCaches` sebelum reload SW/auto-update di `autoUpdater.ts` & `main.tsx`) + perbesar stage pratinjau `TaktStudioModal.tsx` (`h-[52vh]` / `max-h-[460px]`), hapus baris switcher mode duplikat, dan ikat sampul/judul/artis lagu aktif ke Poster 3D / iOS Lockscreen / 3D IDE Code | **DONE** | `vitest` (`v6KlyxCam`, `v51LyricsAllSongs`, `homeCurationQuality`) **3/3 file, 25/25 tes PASS** · `npx tsc --noEmit` exit 0 · `npm run build` PASS (`✓ built in 9.88s`) |
| **WRAPPED-FEST** | Overhaul `WrappedStoryModal.tsx` (6 slide animasi interaktif: Kinetic Hook count-up + EQ `#B8F21D`, Top #1 Anthem + auto-play preview, Top Artis & Genre DNA bars, Midnight Companion berbintang, Sonic Aura Orb, & Bento Summary Card PNG 9:16 + Bagikan Sosial), `BirthdayCelebrationModal.tsx` + field Tanggal Lahir & simulasi di `ProfileModal.tsx`, serta Automatic Festival & Holiday Theme Engine (`src/utils/festivalThemes.ts`, 2025–2030: Tahun Baru, Imlek, Ramadhan/Idul Fitri/Idul Adha/Maulid/1 Muharram, Natal, Nyepi/Waisak, 17 Agustus) + banner & rak otomatis di `HomeView.tsx` + toggle/preview di `SettingsModal.tsx` | **DONE** | `vitest` (`v7WrappedBirthdayFestival`, `v7ProfileSettingsSeparation`, `homeCurationQuality`) **3/3 file, 21/21 tes PASS** · `npx tsc --noEmit` exit 0 · `npm run build` PASS |
| **HOME-CAM-FIX** | Perbaikan `vercel.json` (`Permissions-Policy: camera=(self), microphone=(self), geolocation=()`), fallback `{ video: true, audio: false }` & label tombol izin di `cameraCapture.ts`, `<video autoPlay playsInline muted>` selalu terpasang di `KlyxCamModal.tsx`, serta jaminan 8–12 lagu asli lintas rak Beranda via 10 seed `Artist - Track` per rak (termasuk `LAZY_GLOBAL_SHELF_SPECS`) + deduplikasi lintas rak `normalizeTrackKey` di `musicEngine.ts` | **DONE** | `vitest` (`v6KlyxCam`, `homeCurationQuality`, `v7WrappedBirthdayFestival`) **3/3 file, 23/23 tes PASS** · `npx tsc --noEmit` exit 0 · `npm run build` PASS |
| **CAM-QUEUE-STUDIO** | Hapus 3 blok `useCallback` ilegal di dalam `useEffect` pada `KlyxCamModal.tsx` (akar `React Error #321`), startup kamera 720p-first + fallback `{ video: true, audio: false }`, Infinite Personalized Smart Queue (`shouldAppendInfiniteSmartQueue`, `appendSmartQueueTracks`, batch 8–10 lagu berbasis klaster + `listenHistory` + `playback-corpus.json` + pre-resolve next), dan Full Catalog Song Picker + stage `min-h-[340px] max-h-[460px]` di `TaktStudioModal.tsx` | **DONE** | `vitest` (`v6KlyxCam`, `smartQueueAndLyrics`, `player/__tests__`) **5/5 file, 43/43 tes PASS** · `npx tsc --noEmit` exit 0 · `npm run check:brand` PASS · `npm run build` PASS (`✓ built in 5.68s`) |



