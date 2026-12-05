# Model Ancaman TAKT (Threat Model — v4 / 3.0.0)

Dokumen ini memetakan aset, pelaku ancaman, batas kepercayaan (*trust boundaries*), analisis STRIDE per komponen, serta register temuan keamanan terverifikasi (S1–S10 dan temuan tambahan hasil audit kode statis) untuk aplikasi musik lintas platform **TAKT** (`id.my.ohternyatapedia.takt`).

---

## 1. Aset yang Dilindungi

| ID | Aset | Lokasi / Bentuk | Dampak jika Kompromi |
|---|---|---|---|
| A1 | Origin Aplikasi & Konteks Eksekusi JS | `https://takt-music.vercel.app`, `http://127.0.0.1:<port>` (Electron), `https://localhost` (Capacitor) | XSS penuh, pencurian data lokal, akses jembatan `window.taktDesktop` / `TaktPlayer`, akses mikrofon |
| A2 | Kuota & Kunci API Server | `YOUTUBE_API_KEY`, `JAMENDO_CLIENT_ID`, `AUDD_API_TOKEN`, `ACOUSTID_API_KEY`, `PROXY_SIGNING_SECRET` di env Vercel | Kehabisan kuota harian, tagihan membengkak, penyalahgunaan relai bandwidth |
| A3 | Integritas Eksekusi Desktop (Electron) | Proses utama (`electron/main.cjs`), `app.asar`, biner opsional `yt-dlp.exe` | Eksekusi kode arbitrer (RCE) di mesin pengguna Windows |
| A4 | Berkas Privat & Media Aplikasi Android | `getFilesDir()`, direktori unduhan offline, `SharedPreferences`/IndexedDB | Eksfiltrasi berkas privat lewat ExoPlayer/WebView, penyadapan lalu lintas cleartext |
| A5 | Data Lokal Pengguna | Playlist, riwayat dengar Wrapped, preferensi tema, cadangan terenkripsi, PIN Mode Anak | Kebocoran kebiasaan dengar, bypass Mode Anak, korupsi data |
| A6 | Integritas Rantai Pasok & Rilis | GitHub Actions, `app-release.apk`, `TAKT-Setup-*.exe`, keystore rilis | Distribusi malware ke seluruh pengguna |
| A7 | Sesi P2P Lingkar (Berdua/Keluarga) | Kanal data WebRTC, pesan kontrol pemutaran, antrean bersama | XSS lewat metadata peer, SSRF/URL berbahaya, pengambilalihan ruang |

---

## 2. Pelaku Ancaman (*Threat Actors*)

1. **Penyerang Web / Pengunggah Konten Pihak Ketiga**: Mengunggah HTML/SVG/JS ke host yang masuk allowlist proxy (mis. `archive.org` atau node Piped/Invidious publik) untuk memicu XSS tercermin di origin TAKT.
2. **Penyalahguna Kuota / Bot Otomatis**: Membanjiri `/api/health/sources?fresh=1`, `/api/catalog/search`, `/api/recognize/audio`, atau `/api/media-proxy` dengan pemalsuan header IP (`x-real-ip`) untuk menguras kuota YouTube/AudD atau memakai Vercel sebagai relai bandwidth gratis.
3. **Situs Web Berbahaya di Browser Pengguna Desktop**: Mencoba DNS rebinding ke `127.0.0.1:<port>` atau memanfaatkan URL mirip origin (`http://127.0.0.1:PORT@evil.example/`) untuk mengakses server lokal desktop.
4. **Penyerang Lokal / Binary Planting (Windows)**: Menaruh `yt-dlp.exe` palsu di folder kerja (`process.cwd()`) atau `PATH`.
5. **Penyerang Jaringan (MitM / Domain Takeover)**: Mengambil alih domain sekunder tak terpakai (`takt.ohternyatapedia.my.id`) atau menyadap lalu lintas `http://` cleartext di Android.
6. **Peer P2P Jahat / Tidak Terpercaya**: Mengirim pesan berformat buruk, payload HTML, atau URL media sembarang ke ruang Lingkar.
7. **Kompromi Rantai Pasok CI**: Memodifikasi tag aksi GitHub (`@v4`) atau dependensi rentang longgar untuk mencuri secret rilis atau menyuntikkan kode ke artefak `.exe`/`.apk`.

---

## 3. Batas Kepercayaan (*Trust Boundaries*)

```
[Pengguna / Perangkat]
  ├── Web / PWA (iPhone Safari, Browser Desktop) ──(HTTPS)──► [Vercel Serverless API]
  ├── Android WebView (Capacitor) ──(Bridge IPC)──► [TaktPlayerPlugin + TaktPlaybackService (Media3)]
  │        └──(OkHttp HTTPS)──► [NewPipe / Piped / API Server]
  ├── Electron Renderer (sandbox) ──(contextBridge IPC + X-Takt-Desktop-Token)──► [Electron Main + Localhost Server]
  │        └──(execFile terpin SHA-256)──► [yt-dlp.exe (opsional)]
  └── Ruang Lingkar (WebRTC DataChannel) ◄──(Pesan Tervalidasi Skema, E2E)──► [Peer Lain]
```

---

## 4. Analisis STRIDE per Komponen

| Komponen | S (Spoofing) | T (Tampering) | R (Repudiation) | I (Information Disclosure) | D (Denial of Service) | E (Elevation of Privilege) |
|---|---|---|---|---|---|---|
| **API Web / Serverless (`server/core.ts`)** | Pemalsuan `x-real-ip` / CORS origin Vercel (S2, S8) | Manipulasi parameter `url` proxy tanpa tanda tangan (S3) | Kurangnya log terstruktur atas penolakan | Bocornya pesan galat upstream/stack trace | Pengurasan kuota via `health?fresh=1` & pencarian unik (S2); streaming tak terbatas (S3) | XSS tercermin via `media-proxy` mengembalikan HTML/SVG (S1) |
| **Server Desktop Lokal (`server/desktop.ts`)** | DNS rebinding lewat header `Host` tak tervalidasi (S4) | Permintaan lintas situs lokal ke `/api/desktop/*` tanpa token | Log lokal tanpa batas/rotasi ketat | Respons error `yt-dlp` mentah bocor | Pemanggilan `yt-dlp` paralel tanpa batas (S6) | XSS + `window.taktDesktop` / `/api/desktop/resolve-ytdlp` (S1, S4) |
| **Electron (`electron/main.cjs`)** | Bypass cek origin `startsWith` dengan `@evil.example` atau `PORT0` (S4) | Modifikasi `app.asar` atau `NODE_OPTIONS` tanpa Fuses (S4) | — | Akses mikrofon dari origin palsu | — | IPC tanpa validasi `senderFrame`; `file://...error.html` lemah (S4, S12) |
| **Android WebView + Native (`native/android/*`)** | Domain API ganda `ohternyatapedia.my.id` vs Vercel (S5) | Lalu lintas cleartext `http://` & CA pengguna (S7, S9) | — | `allowBackup=true` & akses berkas WebView (S9) | — | `TaktPlayerPlugin` terima `file://`/`content://`/`http://` sembarang (S7, S11) |
| **P2P Lingkar (WebRTC)** | Peer menyamar sebagai host/admin | Manipulasi state antrean / pesan tak bertipe | — | Kebocoran metadata jika ruang berentropi rendah | Banjir pesan per peer | Peer kirim HTML (XSS) atau URL langsung (SSRF) |
| **CI / Rilis (`.github/workflows/*`)** | Tag aksi mutable (`@v4`) (S9) | Penggantian biner `yt-dlp` tanpa cek SHA-256 (S6) | Tidak ada atestasi provenance (S9) | Secret bocor ke log/git | — | `permissions: contents: write` di seluruh workflow (S9) |
| **Penyimpanan Lokal** | Bypass Mode Anak tanpa hash PIN kuat | Impor JSON cadangan dengan prototype pollution | — | Cadangan tidak terenkripsi | Korupsi skema saat migrasi | — |

---

## 5. Register Temuan Keamanan

| ID | Tingkat | Berkas Penyebab | Ringkasan Celah | Status |
|---|---|---|---|---|
| **S1** | Sedang–Tinggi | `server/core.ts`, `src/lib/proxySecurity.ts` | `/api/media-proxy` menyalin `content-type` upstream apa adanya (memungkinkan HTML/SVG/JS berjalan di origin aplikasi), tanpa `CSP: sandbox`, tanpa batas ukuran. | Terbuka (Target: Tahap 1) |
| **S2** | Sedang | `server/core.ts`, `src/lib/proxySecurity.ts` | `health/sources?fresh=1` memanggil `searchViaYouTubeApi`; rate limiter hanya in-memory; `getClientIp` memercayai `x-real-ip` di luar Vercel; tanpa `QuotaGuard`. | Terbuka (Target: Tahap 1) |
| **S3** | Sedang | `server/core.ts` | `/api/media-proxy` jadi relai bandwidth gratis tanpa token HMAC tertanda tangan atau batas ukuran streaming. | Terbuka (Target: Tahap 1) |
| **S4** | Rendah–Sedang | `electron/main.cjs`, `server/desktop.ts` | Cek origin memakai `startsWith`, tanpa `setPermissionCheckHandler`, tanpa validasi pengirim IPC, tanpa Electron Fuses, tanpa validasi `Host`, CSP `unsafe-inline` & `connect-src https:`. | Terbuka (Target: Tahap 2) |
| **S5** | Sedang | `native/android/TaktStreamResolver.java`, `src/lib/api.ts` | Dua basis API berbeda (`takt.ohternyatapedia.my.id` vs `takt-music.vercel.app`). | Terbuka (Target: Tahap 1 & 3) |
| **S6** | Rendah–Sedang | `server/ytdlpResolver.ts` | `findYtdlpBinary()` mencari `process.cwd()` dan `PATH` (binary planting); tanpa verifikasi SHA-256; URL hasil tak divalidasi; tanpa batas konkurensi. | Terbuka (Target: Tahap 2) |
| **S7** | Rendah | `native/android/TaktPlayerPlugin.java` | `buildSingleMediaItem` menerima `file://`, `content://`, dan `http://` dari JS tanpa validasi direktori privat. | Terbuka (Target: Tahap 3) |
| **S8** | Rendah | `server/core.ts` | Regex CORS `^https://[a-z0-9-]+--takt-music\.vercel\.app$` terlalu longgar. | Terbuka (Target: Tahap 1) |
| **S9** | Rendah | `.github/workflows/build-installers.yml`, `scripts/patch-android.mjs` | Aksi GitHub tak dipin SHA, `contents: write` global, `npm install`, tanpa audit/CodeQL/gitleaks/provenance; manifest Android belum kunci `allowBackup=false`, `networkSecurityConfig`, dan pembatasan WebView. | Terbuka (Target: Tahap 3) |
| **S10** | Info | `src/lib/proxySecurity.ts` | Penjaga SSRF `isSafeMediaUrl` baik; perlu perluasan tes edge-case (IDN/punycode, trailing dot, IPv6, `@`, `%2f`, >2048). | Terbuka (Target: Tahap 1) |
| **S11** *(Baru)* | Rendah–Sedang | `native/android/TaktPlayerPlugin.java` (L1037) | Varian S7: rute unduh/caching native masih menerima skema `http://` cleartext selain `https://`. | Terbuka (Target: Tahap 3) |
| **S12** *(Baru)* | Rendah | `electron/main.cjs` (L273) | Pengecekan halaman error memakai `url.startsWith('file://') && url.endsWith('error.html')` yang bisa dilewati berkas lokal lain bernama `error.html`. | Terbuka (Target: Tahap 2) |
| **S13** *(Baru)* | Rendah–Sedang | `server/core.ts` (L1550, L1632) | `/api/import-playlist` memanggil `fetch` tanpa `redirect: 'manual'`, tanpa validasi ulang host redirect, dan tanpa batas ukuran respons HTML. | Terbuka (Target: Tahap 1) |
| **S14** *(Baru)* | Rendah | `dev-dist/` terlacak di git | Artefak service worker dev (`dev-dist/sw.js`, `dev-dist/workbox-*.js`) terlacak di git meski ada di `.gitignore`. | Ditutup (v4) |
| **S15** *(v5 / 6.1.0)* | Sedang–Tinggi | `src/services/auth/*`, `native/android/TaktVaultPlugin.java`, `electron/main.cjs`, `electron/security.cjs` | Invarian penyimpanan token & autentikasi lintas platform: tidak ada token OAuth/Supabase di `localStorage`/`sessionStorage`; brankas terenkripsi per platform; PKCE persisten satu-pakai; validasi protokol `takt://auth`; diagnostik tersanitasi. | **Diterapkan (v5 / 6.1.0)** |

---

## 6. Penguatan Keamanan S15 — Autentikasi & Brankas Token (TAKT v5 / 6.1.0)

1. **Invarian Nol-Token di `localStorage` / `sessionStorage`**:
   - Seluruh `access_token`, `refresh_token`, `provider_token`, dan verifier PKCE dilarang disimpan di `localStorage` maupun `sessionStorage` (untuk mencegah pencurian instan lewat skrip sinkron dan memisahkan rahasia dari state UI biasa).
   - `TokenVault` (`src/services/auth/tokenVault.ts`) secara otomatis memigrasikan/menghapus kunci sesi lama dari `localStorage` bila masih ditemukan dari versi sebelumnya.
2. **Brankas Terenkripsi Per Platform**:
   - **Android APK (`TaktVaultPlugin.java` + `TaktVaultValidator.java`)**: Menyimpan pasangan kunci/nilai di `SharedPreferences` privat dengan enkripsi **AES-256-GCM** menggunakan kunci simetris di **Android Keystore** (`AndroidKeyStore`, `KEY_ALGORITHM_AES`, `BLOCK_MODE_GCM`, `ENCRYPTION_PADDING_NONE`). Kunci dan nilai divalidasi ketat (panjang maksimum, alfabet kunci aman, tanpa traversal).
   - **Windows Desktop / Electron (`electron/main.cjs` + `electron/security.cjs`)**: Menggunakan `safeStorage.encryptString` (Windows DPAPI) bila tersedia, dengan cadangan terenkripsi perangkat (AES-256-GCM) hanya bila DPAPI tidak tersedia di lingkungan terbatas, disimpan di direktori `userData` lokal dan hanya diakses melalui saluran IPC yang lolos `validateIpcSender`.
   - **Web Desktop & iPhone PWA (`src/services/auth/tokenVault.ts`)**: Menyimpan ciphertext di **IndexedDB** (`takt-auth-vault`) yang dienkripsi memakai kunci **WebCrypto AES-256-GCM `extractable: false`** sehingga kunci mentah tidak dapat diekspor oleh JS.
3. **PKCE Persisten & Anti-Replay**:
   - `code_verifier` dan `state` OAuth disimpan dalam `TokenVault` dengan **TTL 10 menit** dan langsung dihapus setelah ditukar (*single-use*). Tahan terhadap pematian aplikasi saat berpindah ke Custom Tabs / browser eksternal.
4. **Validasi Deep Link & Protokol `takt://auth`**:
   - `electron/security.cjs` (`isValidTaktAuthCallbackUrl`) dan `oauthManager.ts` hanya menerima skema `takt://auth` (atau origin HTTPS aplikasi) dan menolak parameter berbahaya / protokol arbitrer.
   - Electron memakai `app.requestSingleInstanceLock()` agar callback protokol selalu diteruskan ke jendela utama yang sah, bukan membuka proses baru yang tidak terverifikasi.
5. **Single-Flight Refresh & Pembersihan Sesi**:
   - `supabaseClient.ts` memastikan hanya ada satu panggilan `refresh_token` aktif pada satu waktu (*single-flight mutex*) dan menyimpan token rotasi baru ke brankas **sebelum** mengembalikannya ke pemanggil.
   - Galat `refresh_token_already_used` atau `invalid_grant` langsung membersihkan brankas lokal secara tuntas dan memicu status `signedOut` dengan pesan jelas tanpa loop tak berujung.
6. **Diagnostik Tersanitasi (`sanitizeDiagnosticText`)**:
   - Panel **Diagnostik Login** dan **Diagnostik Lagu** menyaring pola JWT (`eyJ...`), Bearer token, parameter `access_token`/`refresh_token`/`apikey`, dan hanya menampilkan host/status HTTP/kode galat agar aman disalin pengguna saat melapor masalah.
