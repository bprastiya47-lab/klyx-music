# Arsitektur Autentikasi Lintas Perangkat & Sesi Permanen TAKT (v5 / 6.1.0)

Dokumen ini menjelaskan desain autentikasi TAKT yang menyatukan akun web, Android APK, Windows (Electron), dan iPhone PWA dengan satu sesi Supabase permanen tanpa menyimpan token di `localStorage` (Invarian S15).

---

## 1. Akar Masalah "No API key found in request" & Perbaikannya (R2)

1. **Penyebab**:
   - Pengguna/env kadang mengisi `VITE_SUPABASE_URL` dengan path tambahan seperti `/rest/v1` atau `/auth/v1`, sehingga konstruksi endpoint menghasilkan URL ganda (`/rest/v1/auth/v1/authorize`).
   - Permintaan ke `/auth/v1/authorize` dan REST tanpa parameter/header `apikey` ditolak oleh API Gateway Supabase dengan `{"message":"No API key found in request"}`.
2. **Perbaikan (`src/services/social/supabaseClient.ts`)**:
   - `normalizeSupabaseUrl(raw)` memvalidasi skema `https://` dan memangkas `/rest/v1`, `/auth/v1`, `/realtime/v1`, serta slash akhir.
   - `buildAuthorizeUrl(...)` selalu melampirkan parameter `apikey` (memakai `anon` key yang telah diklasifikasikan lewat `classifySupabaseKeyType`), menolak `service_role` key di klien, dan memverifikasi host sama dengan `VITE_SUPABASE_URL`.
   - `isAuthorizedSupabaseUrl(url)` memastikan tidak ada redirect ke host asing.

---

## 2. Brankas Token Aman per Platform (R5, Invarian S15)

Tidak ada `access_token`, `refresh_token`, atau PKCE `code_verifier` yang pernah ditulis ke `localStorage` atau `sessionStorage`.

| Platform | Backend Vault (`tokenVault.ts`) | Mekanisme Enkripsi & Persistensi |
|---|---|---|
| **Android APK** | `android-keystore` (`TaktVaultPlugin.java`) | Android Keystore (`AES/GCM/NoPadding`, kunci 256-bit non-extractable) + `SharedPreferences` privat (`MODE_PRIVATE`, `allowBackup="false"`), divalidasi `TaktVaultValidator` (allowlist provider + batas 16 KB). |
| **Windows (Electron)** | `electron-dpapi` (`electron/main.cjs`) | Electron `safeStorage.encryptString` (Windows DPAPI) disimpan di berkas privat `userData/takt-vault.bin` (`0600`). Jika `safeStorage` tidak tersedia, otomatis turun ke `web-idb-crypto` dengan catatan diagnostik eksplisit. |
| **Web / iPhone PWA** | `web-idb-crypto` (`tokenVault.ts`) | Kunci AES-256-GCM WebCrypto `extractable: false` disimpan di IndexedDB (`takt_token_vault_v2`); ciphertext + IV tersimpan per provider; memanggil `navigator.storage.persist()` untuk menekan risiko eviction Safari ITP. |
| **Fallback Uji / Tanpa IDB** | `memory` | Hanya dipakai di lingkungan non-browser (mis. unit test Node tanpa IndexedDB) dengan peringatan eksplisit di diagnostik. |

---

## 3. Siklus Hidup Sesi & Refresh Satu-Penerbang (R3, R4, R6, R9)

- **Penghapusan Fallback Token Google (L-C)**: `supabase.getAccessToken()` kini hanya mengembalikan token Supabase yang sah — tidak pernah lagi mencampur token OAuth Google.
- **Single-Flight Mutex (`refreshSession`)**: Pemanggilan paralel berbagi satu `Promise` agar tidak memicu race condition rotasi refresh token Supabase.
- **Simpan Sebelum Dipakai**: Token baru hasil refresh ditulis ke vault terenkripsi terlebih dahulu, baru kemudian memori & event auth diperbarui.
- **Jadwal Proaktif & Pemulihan**: Refresh dijadwalkan 60 detik sebelum `expires_at`, dan dipicu ulang saat event `online` atau `visibilitychange` (tab kembali aktif).
- **Penanganan Galat Tegas**:
  - `invalid_grant` / `refresh_token_already_used` → pembersihan sesi & vault bersih + pesan Bahasa Indonesia agar pengguna masuk ulang.
  - Galat jaringan / offline → sesi tersimpan dipertahankan (`offlineWithStoredSession = true`) agar pengguna tidak ditendang keluar saat sinyal terputus.
- **Mesin State Otoritatif (`src/services/auth/authState.ts`)**:
  - State: `restoring` (awal, timeout maks 8 detik) → `signedIn` | `signedOut`.
  - **TAKT Sosial (`SocialHubView.tsx`)** menampilkan skeleton saat `restoring` dan tidak pernah berkedip ke layar login jika sesi masih sah.
- **REST & Realtime**: Permintaan REST yang mendapat `401` otomatis memicu 1× refresh dan retry; koneksi WebSocket Realtime memperbarui token dan menyambung ulang setelah refresh.
- **Keluar (`signOutUser`)**: Menghapus sesi Supabase (revoke best-effort), membersihkan seluruh isi vault (`clearAllVaultTokens`), membersihkan profil UI & state in-memory.

---

## 4. Alur Masuk per Platform (R1, R7, R8)

- **PKCE Persisten**: `code_verifier`, `state`, `provider`, dan `redirectUri` disimpan di vault (`pkce_pending`, TTL 10 menit, sekali pakai) sehingga tahan jika OS menutup aplikasi saat pengguna berpindah ke browser.
- **Android APK**: Membuka halaman OAuth di Custom Tabs (`@capacitor/browser`) dan menangani callback `takt://auth` baik pada `appUrlOpen` (warm) maupun `CapApp.getLaunchUrl()` (cold start).
- **Windows (Electron)**: Mendaftarkan protokol `takt://`, single-instance lock (`second-instance`), `open-url` (macOS), validasi ketat URL di `electron/security.cjs` (`isValidTaktAuthCallbackUrl`), IPC `takt:auth-callback`, serta kolom cadangan **"Tempel tautan callback"** di Pengaturan.
- **iPhone Web App / PWA**: Mendukung alur OAuth browser dengan cadangan utama **Masuk dengan Email (Kode OTP 6 digit)** via `/auth/v1/otp` + `/auth/v1/verify` yang berjalan penuh di dalam jendela PWA standalone tanpa kehilangan konteks.

---

## 5. Diagnostik Login Tersanitasi (R10)

Di **Pengaturan → Akun → Diagnostik Login**, pengguna dapat melihat dan menyalin status: platform, backend vault aktif, status persistensi penyimpanan, status konfigurasi URL/key (tanpa nilai mentah), status sesi (`restoring`/`signedIn`/`signedOut`), dan galat terakhir. Nol token, nol anon key, dan nol rahasia ditampilkan.

---

## 6. Email/Password & Verifikasi OTP 6 Digit Gmail (ReFourX Sonic Vault)

Pintu Login (`EntryGateScreen.tsx` + `AuthPrompt.tsx`) menyediakan jalur Email & Kata Sandi lengkap (**Masuk**, **Daftar Akun**, **Lupa Sandi**) serta jalur **OTP Gmail 6 Digit** dengan 6 kotak kaca terpisah (`one-time-code`, auto-advance, paste 6 digit, hitung mundur 60 detik) tanpa tooltip validasi bawaan browser (`noValidate`).

### A. Jalur Utama — Supabase Auth (Direkomendasikan untuk Produksi)
Atur variabel berikut di environment build frontend (`.env` / Vercel):
- `VITE_SUPABASE_URL` — URL proyek Supabase (`https://<ref>.supabase.co`)
- `VITE_SUPABASE_ANON_KEY` — Kunci publik anon / publishable Supabase

Agar email OTP Supabase mengirim **kode 6 digit** (bukan hanya magic link):
1. Buka **Supabase Dashboard → Authentication → Email Templates → Magic Link**.
2. Pastikan isi template menyertakan token `{{ .Token }}` (mis. `Kode verifikasi ReFourX kamu: <strong>{{ .Token }}</strong>`).
3. Untuk pengiriman skala produksi ke inbox Gmail tanpa terkena batas bawaan Supabase, hubungkan **Custom SMTP** (Gmail App Password atau Resend SMTP) di **Authentication → SMTP Settings**.

### B. Jalur Server Khusus — Express `/api/auth/otp/request` & `/api/auth/otp/verify`
Jika `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` tidak diatur, klien otomatis memanggil endpoint backend `server/routes/authRoutes.ts`:
- `POST /api/auth/otp/request`: validasi Zod, rate limit per IP & per email, cooldown 45 detik, kode 6 digit `crypto.randomInt`, disimpan hanya sebagai hash **HMAC-SHA256** (TTL 5 menit), dikirim langsung melalui **Gmail SMTP (`nodemailer`)** atau **Resend API**.
- `POST /api/auth/otp/verify`: verifikasi **timing-safe** (`crypto.timingSafeEqual`), batas 5 kali percobaan salah, sekali pakai (*single-use*), lalu mengembalikan sesi bertanda tangan yang disimpan di `tokenVault` terenkripsi (tidak pernah di `localStorage`).

Variabel environment server yang diperlukan (pilih salah satu penyedia email):
- **Opsi 1 — Gmail SMTP (`nodemailer`)**:
  - `SMTP_HOST=smtp.gmail.com`
  - `SMTP_PORT=465`
  - `SMTP_USER=akun-kamu@gmail.com`
  - `SMTP_PASS=<16-karakter Gmail App Password>`
  - `SMTP_FROM="ReFourX <akun-kamu@gmail.com>"`
- **Opsi 2 — Resend HTTPS API**:
  - `RESEND_API_KEY=re_...`
  - `SMTP_FROM="ReFourX <no-reply@domain-terverifikasi.com>"`
- **Keamanan Penandatanganan (Opsional, direkomendasikan di produksi)**:
  - `AUTH_OTP_SECRET=<minimal 32 karakter acak>`

