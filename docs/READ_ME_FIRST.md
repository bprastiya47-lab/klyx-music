# ReFourX v13 — READ ME FIRST

> Panduan ringkas arsitektur, perintah wajib, dan invarian teknis repositori **ReFourX** (identitas internal tetap `id.my.ohternyatapedia.takt` agar pembaruan pengguna lama dan OAuth tetap mulus).

## 1. Gambaran Produk
**ReFourX** adalah pemutar musik berdurasi penuh lintas platform (**Web/PWA**, **Android APK native via Capacitor 6 + Media3 ExoPlayer**, **Windows Desktop via Electron**, **Linux AppImage/DEB/RPM dengan Wayland/MPRIS2/Waybar**, dan **iOS Swift + WidgetKit**) berprinsip **lokal-pertama / gratis tanpa iklan dan tanpa wajib akun** (Mode Tamu sah dan menjalankan seluruh fitur lokal).

Seluruh identitas tampilan, palet editorial, dan tautan **Ikuti & Subscribe** (`socialLinks`: YouTube, TikTok, Instagram) dipusatkan di `src/brand/brand.json` & `src/brand/brand.ts`.

---

## 2. Susunan Repo

| Jalur | Isi Terverifikasi |
|---|---|
| `src/brand/` | Modul merek terpusat (`brand.json`, `brand.ts`, `introState.ts`) |
| `src/App.tsx` | Akar aplikasi React: Splash Intro 1× → Pintu Depan / Mode Tamu / `?demo=1` / `/status` → pemutar & modal |
| `src/components/` | UI utama (`KlyxLogo` = Sculptural Folded-Ribbon X, `SplashIntro`, `DynamicIslandPlayer`, `VirtualTrackList`, `LyricsFullscreenView`, `SettingsModal`, `WhatsNewV13Modal`, `SourceStatusView`, `KlyxStudioModal`, `KlyxCamModal`, dll.) |
| `src/i18n/` | Kamus multi-bahasa ringan (`id` / `en`) & hook `useI18n` |
| `src/player/` | `engine/nativeAndroid.ts`, `engineRouter.ts`, `eq.ts`, `dspPro.ts`, `volumeBooster.ts`, `fallbackChain.ts`, `queueEditor.ts`, `iosPlayback.ts` |
| `src/features/v10/` | Asisten suara **Hai X** (`voiceBot/`), Curhat Engine, dan Song Blocker |
| `src/services/` | `auth/` (TokenVault AES-GCM/DPAPI/Keystore), `lyrics/`, `cam/`, `sources/`, `social/modules/`, `importers/`, `smartPlaylists.ts`, `listeningInsights.ts`, `secureBackup.ts` |
| `server/` & `api/` | `api/index.ts` (singleton cold-start ringan), `server/core.ts`, `server/routes/catalog/*`, `server/routes/streamRoutes.ts`, `server/routes/lyricsRoutes.ts`, `server/desktop.ts`, `server/proxyToken.ts`, `server/mediaPolicy.ts` |
| `electron/` | `main.cjs` (sandbox, Fuses, Wayland/X11, MPRIS2, Waybar JSON, tray, migrasi `%APPDATA%\TAKT`, multi-skema `takt://`/`klyx://`/`refourx://`), `preload.cjs`, `security.cjs` |
| `native/android/` & `ios/` | Media3 ExoPlayer (`TaktPlaybackService`, `TaktPlayerPlugin`, `AudioDspBridge`, `ReFourXVoiceService`, `TaktVaultPlugin`) & Swift `AVAudioEngine` + WidgetKit |
| `scripts/` | `generate-brand.mjs`, `generate-ico.mjs`, `check-brand.mjs`, `check-arch.mjs`, `security-smoke.mjs`, `run-java-tests.mjs`, `patch-android.mjs`, `test-corpus.mjs` |
| `docs/` | `BRAND.md`, `FEATURES.md`, `THREAT_MODEL.md`, `AUDIT.md`, `QA_MANUAL.md`, `PRIVACY.md`, `INSTALL-LINUX.md`, `INSTALL-WINDOWS.md`, dan arsip riwayat sprint di `docs/archive/` |
| `.github/` | `workflows/ci.yml`, `workflows/corpus-health.yml`, `workflows/build-installers.yml`, `workflows/codeql.yml`, `workflows/secret-scan.yml`, `dependabot.yml`, `ISSUE_TEMPLATE/` |

---

## 3. Gerbang Verifikasi Wajib Sebelum Rilis

| Perintah | Fungsi |
|---|---|
| `npm run build:brand` | Bangkitkan aset SVG/PNG/ICO/OG/Splash dari satu sumber Sculptural Folded-Ribbon X |
| `npm run check:brand` | Memastikan nol kebocoran string tampilan lama di UI & dokumentasi pengguna |
| `npm run check:arch` | Memverifikasi batas arsitektur & kepatuhan modul |
| `npm run lint` | Pengecekan tipe ketat TypeScript (`tsc --noEmit`) |
| `npm test` | Menjalankan seluruh suite tes unit & integrasi Vitest |
| `npm run test:java` | Kompilasi & jalankan tes unit native Android Java (jika JDK tersedia) |
| `npm run security:smoke` | Pemeriksaan keamanan server loopback (header, SSRF, proxy bertoken, MIME) |
| `npm run build` | Build produksi Vite + PWA (`dist/`) |

---

## 4. Variabel Lingkungan (Nama Saja, Tanpa Rahasia)
- **Server / Vercel:** `PROXY_SIGNING_SECRET`, `PROXY_SIGNING_SECRET_PREV`, `ALLOWED_ORIGINS`, `YOUTUBE_API_KEY`, `YOUTUBE_DAILY_UNIT_BUDGET`, `JAMENDO_CLIENT_ID`, `ACOUSTID_API_KEY`, `AUDD_API_TOKEN`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `TAKT_API_BASE`.
- **Klien (`VITE_*`):** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_GOOGLE_CLIENT_ID`, `VITE_SPOTIFY_CLIENT_ID`, `VITE_API_BASE_URL`.
- **CI Release Secrets:** `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD`.

---

## 5. Invarian yang TIDAK BOLEH Dilanggar
1. **Keamanan S1–S20:** Proxy audio wajib bertoken HMAC & anti-SSRF; CSP ketat; Electron sandbox + Fuses + validasi `senderFrame` IPC; izin media hanya untuk origin sendiri (`new URL().origin`); nol unggahan frame/rekaman/wajah ke server.
2. **Token Vault (S15):** Token OAuth & PKCE verifier **tidak pernah** disimpan di `localStorage` atau `sessionStorage` — hanya di `TokenVault` terenkripsi.
3. **Nol Rahasia di Git/Log:** Tidak ada kunci produksi, token, atau data pribadi di git maupun laporan bug non-personal.
4. **Integritas Tes & Arsitektur:** Jangan melemahkan atau menghapus tes eksisting.
5. **Elemen UI Terkunci:** Pertahankan ornamen tema musiman pada tombol `Beranda`, tombol mengambang `X Siaga`, serta susunan sidebar kiri `STUDIO & AUDIO`.
6. **Hak Cipta Lirik:** Tidak ada lirik dibundel di repo atau disimpan permanen di server; hanya diambil saat runtime dan disimpan lokal di perangkat.
7. **Identitas Internal Stabil:** Pertahankan `id.my.ohternyatapedia.takt`, skema bawaan `takt://auth` (beserta `klyx://` dan `refourx://`), `takt_playback`, `TAKT_API_BASE`, serta migrasi `userData` lama Electron.
8. **Arsip Riwayat Sprint:** Catatan progres historis disimpan di `docs/archive/PROGRESS.md` dan `docs/archive/V5_PROGRESS.md`.
