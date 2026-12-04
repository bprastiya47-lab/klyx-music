# Panduan Setup Backend Sosial Gratis TAKT (Supabase Free Tier)

TAKT tetap berjalan 100% dalam **Mode Tamu (Lokal-Pertama)** tanpa Supabase. Jika Anda ingin mengaktifkan fitur **Mutualan, TAKT DM, Music Notes 24 Jam, dan Streak Api (🔥)** gratis untuk komunitas/teman:

1. Buat proyek gratis di [supabase.com](https://supabase.com) (Free Tier: 500 MB DB + Realtime + Auth).
2. Buka **SQL Editor** → tempel seluruh isi [supabase/migrations/001_takt_social.sql](../supabase/migrations/001_takt_social.sql) → klik **Run**.
   - Migrasi ini otomatis mengaktifkan **Row-Level Security (RLS) ketat (S18)** pada seluruh 9 tabel sosial.
3. Aktifkan **Realtime** untuk tabel `dm_messages` dan `music_notes` di **Database → Replication**.
4. Salin **Project URL** dan **anon public key** ke `.env` lokal atau **Vercel Environment Variables**:
   ```env
   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon-key>
   ```
5. (Opsional) Tambahkan `VITE_GOOGLE_CLIENT_ID` dan `VITE_SPOTIFY_CLIENT_ID` untuk mengaktifkan Google Drive Sync & Spotify OAuth PKCE.
