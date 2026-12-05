# KLYX (sebelumnya TAKT) — READ ME FIRST

> Dokumen panduan ringkas bagi sesi pengembangan berikutnya. Seluruh isi diverifikasi langsung terhadap kode sumber repositori.

## 1. Apa Ini
**KLYX** (sebelumnya bernama tampilan **TAKT**) adalah pemutar musik berdurasi penuh lintas platform (**Web/PWA termasuk iPhone**, **Android APK native via Capacitor 6 + Media3 ExoPlayer**, dan **Windows Desktop via Electron + server in-process**) dengan prinsip **lokal-pertama / gratis tanpa wajib akun** (Mode Tamu sah dan menjalankan seluruh fitur lokal; akun hanya diperlukan untuk KLYX Sosial, DM, dan sinkronisasi awan opsional). Mulai versi **7.0.0**, seluruh teks tampilan merek bermigrasi ke **KLYX** melalui modul merek terpusat (`src/brand/brand.ts` & `src/brand/brand.json`), sementara seluruh **identitas internal** (`appId`, paket Android, skema bawaan `takt://auth`, awalan kunci penyimpanan, ID kanal notifikasi, proyek Vercel, dan `TAKT_API_BASE`) sengaja dipertahankan agar pembaruan pengguna lama dan login OAuth tidak putus.

---

## 2. Susunan Repo

| Jalur | Isi Terverifikasi |
|---|---|
| `src/brand/` | Modul merek terpusat (`brand.json`, `brand.ts`) + mesin state intro 3 mode (`introState.ts`) |
| `src/App.tsx` | Akar aplikasi React: gerbang Intro 3 mode → Pintu Depan / Mode Tamu → pemutar, navigasi 4 tab, modal fitur |
| `src/components/` | Komponen UI: `TaktLogo` (logo KLYX), `SplashIntro`, `EntryGateScreen`, `DynamicIslandPlayer`, `VolumeBoosterModal`, `KlyxCamModal`, `TaktStudioModal`, `StudioLyricsEditorModal`, `SocialHubView`, `SettingsModal`, `EqualizerModal`, dll. |
| `src/hooks/` | `useAudioPlayer.ts` (mesin WebAudio/DSP/Booster/IFrame/Native), `useDesktopMediaControls.ts`, `useOnlineStatus.ts`, `usePWAInstall.ts` |
| `src/player/` | `engine/nativeAndroid.ts`, `engine/types.ts`, `engineRouter.ts`, `eq.ts`, `dspPro.ts`, `volumeBooster.ts`, `fallbackChain.ts`, `queueController.ts`, `queueEditor.ts`, `iosPlayback.ts`, `session.ts` |
| `src/services/auth/` | `authState.ts` (`restoring \| signedIn \| signedOut`), `entryGate.ts` (`entryChoice`, cadangan tamu opt-in), `oauthManager.ts`, `tokenVault.ts` (WebCrypto IDB / Electron safeStorage / Android Keystore) |
| `src/services/lyrics/` | Mesin lirik v5.1: `match.ts`, `captions.ts`, `providers.ts`, `whisperPreprocess.ts`, `transcribeClient.ts`, `aligner.ts`, `lrcCodec.ts`, `lyricsStore.ts`, `types.ts` |
| `src/services/cam/` | Mesin KLYX Cam: `cameraCapture.ts` (tangga HD, constraints, FSM, performa), `camCompositor.ts` (kompositor 9:16 tanpa `ctx.filter`), `lyricFilters.ts` (12 filter lirik murni), `faceTracker.ts` (pelacakan wajah lokal opsional ≤15 Hz) |
| `src/services/sources/` | Tangga multi-sumber (`registry.ts`, `resolveCache.ts`, `timeout.ts`, `instanceHealth.ts`, `providers/*`) |
| `src/services/social/` | Klien Supabase custom (`supabaseClient.ts`), DM/streak (`dmAndStreak.ts`), Lingkar realtime (`lingkarRealtime.ts`) |
| `src/services/` | `musicEngine.ts`, `studioAudioSource.ts`, `studioVideoEngine.ts`, `studioRenderer.ts`, `listenEngine.ts`, `kidsMode.ts`, `secureBackup.ts`, `wrappedStore.ts`, `cloudSync.ts`, `lingkarProtocol.ts`, dll. |
| `src/workers/` | `transcribe.worker.ts` (Whisper ONNX via `@huggingface/transformers` di perangkat) |
| `server/` | `core.ts` (API katalog, lirik v1/v2, caption YouTube, proxy audio bertoken, CSP/rate-limit), `desktop.ts`, `mediaPolicy.ts`, `proxyToken.ts`, `limits.ts`, `ytdlpResolver.ts` |
| `electron/` | `main.cjs` (sandbox, Fuses, `userData` migrasi `%APPDATA%\TAKT`, protokol `takt://` + `klyx://`, izin media ketat per-origin, DPAPI vault, tray), `preload.cjs`, `security.cjs`, `error.html` |
| `native/android/` | Sumber Java Media3 + NewPipeExtractor (`MainActivity.java`, `TaktPlaybackService.java`, `TaktPlayerPlugin.java`, `TaktBoostMapper.java`, `TaktVaultPlugin.java`, `TaktStreamResolver.java`, `UriSecurityValidator.java`, dll.) + `test/TaktNativeLogicTest.java` + `res/` (termasuk adaptive icon XMLs) |
| `scripts/` | `patch-android.mjs` (idempoten + `--check`), `generate-brand.mjs`, `generate-ico.mjs`, `apply-brand.mjs`, `check-brand.mjs`, `security-smoke.mjs`, `run-java-tests.mjs`, `diagnose-track.mjs`, `test-corpus.mjs`, `test-lyrics-coverage.mjs`, `apply-electron-fuses.mjs` |
| `public/brand/` | Sumber vektor merek KLYX (`mark.svg`, `mark-mono.svg`, `mark-16.svg`, `wordmark.svg`, `lockup.svg`, `logo.svg`) |
| `docs/` | Dokumentasi produk, keamanan (`THREAT_MODEL.md`), `BRAND.md`, `AUTH.md`, `STUDIO.md`, `LYRICS.md`, `BOOSTER.md`, `CAM.md`, `FEATURES.md`, `QA_MANUAL.md`, `LICENSES.md`, `PROGRESS.md` |
| `.github/workflows/` | `build-installers.yml` (Windows `.exe`/`.zip` + Android `.apk` bertanda tangan + provenance), `codeql.yml`, `secret-scan.yml` |

---

## 3. Perintah & Gerbang Wajib Sebelum Commit

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Menjalankan server dev Express + Vite pada port 3000 (`tsx server.ts`) |
| `npm run lint` | Pengecekan tipe ketat (`tsc --noEmit`) |
| `npx vitest run` | Menjalankan seluruh suite tes unit & integrasi Vitest |
| `npm run security:smoke` | Pemeriksaan keamanan server loopback (7 cek: header, SSRF, proxy bertoken, MIME, videoId) |
| `npm run check:brand` | Memastikan nol string tampilan "TAKT" di luar daftar putih internal/riwayat |
| `npm run test:java` | Kompilasi & jalankan `TaktNativeLogicTest.java` (butuh JDK `javac`/`java`) |
| `npm run android:check` | Verifikasi kelengkapan sumber native & idempotensi `scripts/patch-android.mjs` |
| `npm run build` | Build produksi Vite + PWA (`dist/`) |
| `npm run build:server` | Bundle server in-process Electron (`electron/server.cjs`) |
| `npm run build:brand` | Bangkitkan aset PNG/ICO/adaptif/OG/splash dari SVG sumber KLYX |
| `npm run test:corpus` | Uji ketersediaan katalog (gunakan `--offline-stub` di sandbox; live di jaringan luar) |
| `npm run test:lyrics-coverage` | Uji cakupan lirik 64 lagu (`--dry-run` di sandbox; live di jaringan luar) |

**Gerbang wajib setiap tahap:** `npm run lint`, `npx vitest run`, `npm run security:smoke`, `npm run check:brand` (mulai Tahap 1), `npm run android:check`, `npm run build`, `npm run build:server` (plus `npm run test:java` bila JDK tersedia).

---

## 4. Variabel Lingkungan & Konfigurasi Dashboard Manual

> Hanya nama variabel (tanpa nilai/rahasia).

- **Server (`.env` / Vercel Env):** `PROXY_SIGNING_SECRET`, `PROXY_SIGNING_SECRET_PREV`, `ALLOWED_ORIGINS`, `YOUTUBE_API_KEY`, `YOUTUBE_DAILY_UNIT_BUDGET`, `JAMENDO_CLIENT_ID`, `ACOUSTID_API_KEY`, `AUDD_API_TOKEN`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `TAKT_API_BASE`.
- **Klien / Build (`VITE_*` — publik, bukan rahasia server):** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_GOOGLE_CLIENT_ID`, `VITE_SPOTIFY_CLIENT_ID`, `VITE_API_BASE_URL`.
- **CI / Android / Windows Release Secrets (GitHub Actions):** `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD`.
- **Konfigurasi Dashboard Manual oleh Pemilik:**
  - **Supabase Auth → URL Configuration:** Tambahkan `https://takt-music.vercel.app/`, `takt://auth`, dan (opsional setelah siap beralih) `klyx://auth` ke *Redirect URLs*.
  - **Supabase Auth → Providers:** Aktifkan Google, Spotify, dan Email OTP (6 digit).
  - **Vercel Environment Variables:** Isi variabel server & `VITE_*` pada project production.
  - **Situs Unduhan Terpisah (`takt-landing`):** Perbarui teks/logo/tautan unduhan KLYX secara terpisah.

---

## 5. Invarian yang TIDAK BOLEH Dilanggar

1. **Keamanan v4/v5 (S1–S15):** Proxy audio wajib bertoken HMAC & anti-SSRF; CSP ketat; Electron sandbox + Fuses + validasi `senderFrame` IPC; izin media (kamera/mikrofon) HANYA untuk origin sendiri dengan perbandingan `new URL().origin` (bukan `startsWith`); tidak ada unggahan frame/rekaman/wajah ke server.
2. **Token Vault (S15):** Token OAuth & PKCE verifier TIDAK PERNAH disimpan di `localStorage` atau `sessionStorage` — hanya di `TokenVault` (WebCrypto IndexedDB, Electron `safeStorage`, Android Keystore).
3. **Rahasia:** Tidak ada API key, anon key produksi, atau token di git maupun log/diagnostik (selalu disanitasi).
4. **Integritas Tes:** Jangan pernah menghapus atau melemahkan tes yang ada demi meloloskan perubahan.
5. **Tanpa `catch {}` Kosong & Tanpa Fallback Diam-Diam:** Kegagalan di jalur kritis tampil jelas dengan alasan Bahasa Indonesia dan tombol aksi. Ekspor "Dengan lagu" tidak boleh diam-diam menghasilkan video bisu.
6. **Hak Cipta Lirik:** Tidak ada lirik dibundel di repo atau disimpan permanen di server; hanya diambil saat runtime dan disimpan lokal di IndexedDB perangkat pengguna.
7. **Pemutar Native & Kontrol Notifikasi:** Media3 ExoPlayer (`TaktPlaybackService`), kontrol notifikasi layar kunci, dan `scripts/patch-android.mjs` (idempoten + fail-fast `--check`) harus selalu utuh.
8. **Identitas Internal Stabil:** Jangan mengganti `appId` (`id.my.ohternyatapedia.takt`), nama paket Android, skema bawaan `takt://auth`, awalan kunci penyimpanan `takt_*`, ID kanal notifikasi `takt_playback`, `TAKT_API_BASE`, maupun jalur `userData` Electron pengguna lama.

---

## 6. Jebakan yang Sudah Diketahui

- **Vite `base: './'` vs Redirect OAuth:** Jangan memakai `/auth/callback` di web/PWA; gunakan `${window.location.origin}/` agar aset relatif tetap termuat.
- **Klien Supabase Custom:** `src/services/social/supabaseClient.ts` adalah klien REST/Auth ringan buatan sendiri (bukan `@supabase/supabase-js`); setiap panggilan `/auth/v1/*` WAJIB mengirim header `apikey`.
- **YouTube IFrame Cross-Origin:** Audio dari pemutar YouTube IFrame tidak bisa masuk WebAudio (EQ, Volume Booster, maupun tangkapan Studio/Cam tidak berlaku pada sumber IFrame).
- **Mesin Native Android Tidak Lewat WebAudio:** Pemutaran di APK Android memakai Media3 ExoPlayer native — EQ memakai `android.media.audiofx.Equalizer` dan Volume Booster memakai `android.media.audiofx.LoudnessEnhancer`.
- **Keterbatasan iPhone / Safari:** `decodeAudioData` tidak mendukung semua kontainer/codec audio pada sebagian versi Safari; `ctx.filter` tidak konsisten di Safari Canvas 2D; perilaku `getUserMedia` di iOS PWA standalone wajib diuji manual (`TODO-VERIFY`).
- **Port Electron Acak:** Server lokal Electron memilih `port: 0` di `127.0.0.1`; origin harus selalu diverifikasi secara dinamis via `new URL(url).origin === serverOrigin`.
- **Perubahan `productName` Electron Menggeser `userData`:** Saat `productName` berubah dari `TAKT` ke `KLYX`, jalur bawaan `%APPDATA%\TAKT` berubah menjadi `%APPDATA%\KLYX` kecuali `app.setPath('userData', ...)` diarahkan eksplisit ke jalur lama sebelum `app.whenReady()`.
- **Origin Preview Vercel:** URL preview `*.vercel.app` tidak terdaftar di OAuth redirect; tampilkan pesan jelas agar memakai domain produksi atau Email OTP.
- **Lingkungan Container AI Studio:** Tidak tersedia `.git`, JDK (`javac`/`java`), Android SDK/emulator, GUI desktop/iPhone, maupun kamera fisik; jangan pernah memukul layanan eksternal produksi dari lingkungan kerja.

---

## 7. Konvensi

- **Bahasa UI:** Bahasa Indonesia lugas, jujur, tanpa jargon teknis internal.
- **Git & Cabang:** Cabang fitur (`feat/klyx-v6`), satu commit per tahap, tanpa `--force`, tanpa merge langsung ke `main` (bila `.git` tidak ada, pemilik mengerjakan commit di mesin lokal).
- **Skema Data Berversi:** Kunci lokal diberi akhiran versi (`_v1`, dll.) dan migrasi aman tanpa memutus data pengguna lama.
- **Verifikasi Paket & Lisensi:** Jangan menebak nama paket/API; verifikasi paket & lisensi aset/font/model sebelum digunakan, atau tandai `TODO-VERIFY`.
- **Tanpa Pemindaian Layanan Eksternal:** Uji otomatis menggunakan stub `fetch` dan server loopback.

---

## 8. Cara Bekerja Tiap Sesi

1. Baca `docs/READ_ME_FIRST.md` dan `docs/PROGRESS.md`.
2. Pilih item `TODO` berikutnya pada tabel Register (`K1–K37`).
3. Terapkan pendekatan *test-first* (tulis/perluas tes dulu atau bersama modul murni).
4. Jalankan seluruh gerbang wajib (§3) dan pastikan semuanya hijau.
5. Commit per tahap (jika git tersedia) dan perbarui `docs/PROGRESS.md`.
6. Bila konteks hampir habis atau ragu: tulis status jujur di `docs/PROGRESS.md` bagian E, lalu berhenti dengan pesan `"LANJUTKAN DARI K<n>"`.

---

## 9. Log Keputusan

| Keputusan | Alasan |
|---|---|
| Rename **TAKT → KLYX** hanya untuk tampilan | Menjaga pembaruan APK/Windows, folder data lama, penyimpanan lokal, dan redirect OAuth `takt://auth` agar tidak putus pada pengguna lama. |
| Nama **KLYX** dipusatkan di `src/brand/brand.json` + `brand.ts` | Pengecekan menemukan filing merek KLYX lama (ditinggalkan 2021), pengajuan pending (Klyx Inc, 2026), dan app iOS bernama "klyx" (lihat `docs/BRAND.md`); sentralisasi membuat ganti nama di masa depan cukup 1 langkah. |
| Tambah `klyx://` sambil mempertahankan `takt://auth` sebagai default | Memastikan login Android/Electron langsung tetap berfungsi sebelum pemilik menambahkan `klyx://auth` ke Supabase Redirect URLs. |
| iPhone dilayani lewat Web App / PWA (bukan App Store) | Distribusi 100% gratis tanpa biaya Apple Developer Program; didukung Email OTP 6 digit dan panduan instalasi PWA. |
| Mode Tamu sejajar dengan tombol Login di Pintu Depan | Prinsip lokal-pertama tanpa *dark pattern*; seluruh fitur pemutar/Studio/Booster/Cam tetap dapat dipakai tanpa akun. |
| Pelacakan wajah KLYX Cam opsional & lokal saja | Privasi penuh di perangkat, menjaga performa pada ponsel lemah, dan memastikan seluruh filter tetap berfungsi dengan jangkar statis bila pelacakan nonaktif. |
