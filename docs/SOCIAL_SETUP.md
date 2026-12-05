# Panduan Setup Backend Sosial & Login Lintas Device TAKT (v5 / 6.1.0 — Supabase Free Tier)

TAKT tetap berjalan 100% dalam **Mode Tamu (Lokal-Pertama)** tanpa Supabase. Jika Anda ingin mengaktifkan **Login Permanen Semua Device (Google, Spotify, Email OTP)** serta fitur **TAKT Sosial (Mutualan, TAKT DM, Music Notes 24 Jam, Streak Api)** secara gratis:

## 1. Setup Proyek & Skema Database Supabase
1. Buat proyek gratis di [supabase.com](https://supabase.com) (Free Tier: 500 MB DB + Realtime + Auth).
2. Buka **SQL Editor** → tempel seluruh isi [supabase/migrations/001_takt_social.sql](../supabase/migrations/001_takt_social.sql) → klik **Run**.
   - Migrasi ini otomatis mengaktifkan **Row-Level Security (RLS) ketat (S18)** pada seluruh 9 tabel sosial.
3. Aktifkan **Realtime** untuk tabel `dm_messages` dan `music_notes` di **Database → Replication**.

## 2. Variabel Lingkungan (`.env` / Vercel / Build Desktop & APK)
Salin **Project URL** dan **anon public key** ke `.env` lokal atau **Vercel Environment Variables**:
```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key>
```
> **Peringatan Format URL (Anti-Galat `"No API key found in request"`):**
> `VITE_SUPABASE_URL` **HARUS** berupa URL dasar proyek (`https://<project-ref>.supabase.co`) — **JANGAN** menambahkan akhiran `/rest/v1`, `/auth/v1`, atau garis miring berlebih. `VITE_SUPABASE_ANON_KEY` harus kunci anon publik yang aktif (bukan kosong/spasi) dan akan selalu dikirimkan pada header `apikey` di setiap panggilan `/auth/v1/*` dan `/rest/v1/*`.

(Opsional) Tambahkan client ID untuk sinkronisasi Google Drive / integrasi Spotify langsung:
```env
VITE_GOOGLE_CLIENT_ID=<google-oauth-client-id>
VITE_SPOTIFY_CLIENT_ID=<spotify-client-id>
```

## 3. Daftar Periksa Supabase Dashboard → Authentication → URL Configuration
Agar login Google, Spotify, dan Email OTP berjalan di **Web Desktop, AI Studio Preview, Android APK, Windows Electron, dan iPhone PWA**, daftarkan seluruh konfigurasi berikut di **Authentication → URL Configuration**:

- **Site URL**: `https://takt-music.vercel.app`
- **Additional Redirect URLs** (tambahkan semuanya):
  - `https://takt-music.vercel.app/**`
  - `takt://auth`
  - `https://ais-dev-zt2utxxkd6bqi6c4ptwbf4-221577758628.asia-northeast1.run.app/`
  - `https://ais-pre-zt2utxxkd6bqi6c4ptwbf4-221577758628.asia-northeast1.run.app/`
  - `http://127.0.0.1:*/**`
  - `http://localhost:*/**`
- **PKCE Flow**: Pastikan **PKCE** aktif (bawaan Supabase Auth v2).

## 4. Daftar Periksa Provider (Google, Spotify & Email OTP iPhone PWA)
1. **Google (Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client ID)**:
   - Tambahkan **Authorized redirect URI**: `https://<project-ref>.supabase.co/auth/v1/callback`
   - Salin Client ID & Client Secret ke **Supabase → Authentication → Providers → Google** dan aktifkan.
2. **Spotify (Spotify Developer Dashboard)**:
   - Tambahkan **Redirect URI**: `https://<project-ref>.supabase.co/auth/v1/callback`
   - Salin Client ID & Client Secret ke **Supabase → Authentication → Providers → Spotify** dan aktifkan.
3. **Email OTP (Wajib untuk cadangan iPhone PWA / Safari Standalone)**:
   - Buka **Supabase → Authentication → Providers → Email**.
   - Aktifkan **Enable Email provider** dan pastikan template *Magic Link / OTP* menyertakan kode 6 digit (`{{ .Token }}`).
   - Di iPhone PWA, pengguna cukup memasukkan email lalu mengetik kode 6 digit langsung di dalam aplikasi tanpa harus berpindah ke Safari luar.

## 5. Verifikasi Cepat Setelah Setup
- Buka **Pengaturan → Diagnostik Login** di TAKT untuk memeriksa status konfigurasi URL Supabase, keberadaan kunci anon (tanpa menampilkan rahasia), jenis brankas token aktif (`android-keystore` / `electron-safe-storage` / `web-idb-crypto`), serta status sesi dan kedaluwarsa token.
- Lihat panduan arsitektur lengkap di [docs/AUTH.md](./AUTH.md).
