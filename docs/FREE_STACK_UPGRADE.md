# Panduan Penguatan Infrastruktur Gratis Rp0 — ReFourX (Cloudflare R2 + Resend)

> **Prinsip Utama:** Penguatan ini bersifat **100% opsional dan aditif**. Express API (`api/index.ts` di Vercel) dan **Supabase** (Auth PKCE, Realtime DM, dan Ruang Lingkar) tetap dipertahankan sebagai tulang punggung utama. Jika variabel lingkungan di bawah dibiarkan kosong, **Mode Tamu lokal** dan **Supabase default** tetap berjalan normal tanpa error.

---

## Ringkasan Stack Rp0

| Lapisan | Layanan | Kuota Gratis | Peran di ReFourX |
|---|---|---|---|
| **Web & API** | Vercel + Express (`api/index.ts`) | Hobby Free | Hosting SPA/PWA + katalog, lirik, & proxy audio bertoken HMAC |
| **Auth & Realtime** | Supabase | Free Tier | Auth PKCE, Realtime DM, Ruang Lingkar, profil pengguna |
| **Media Besar (Opsional)** | **Cloudflare R2** | **10 GB storage, Rp0 egress** | Offload Song Clip Story, Avatar HD, dan cadangan terenkripsi `.klyx` |
| **Email OTP (Opsional)** | **Resend (Custom SMTP)** | **3.000 email/bulan** | Mengirim Email OTP / verifikasi Supabase Auth memakai domain sendiri |

---

## Bagian 1 — Mengaktifkan Cloudflare R2 (10 GB Gratis, Rp0 Egress)

Adapter opsional tersedia di `server/services/r2Storage.ts` dan terdaftar pada rute `server/routes/storageRoutes.ts` menggunakan penandatanganan **AWS Signature Version 4** bawaan (`node:crypto`, tanpa dependensi tambahan).

### Langkah 1: Buat Bucket R2
1. Masuk ke **Cloudflare Dashboard → R2 Object Storage → Create bucket**.
2. Beri nama bucket (huruf kecil, contoh: `refourx-media`), pilih lokasi terdekat (mis. `APAC`).
3. *(Opsional untuk Avatar & Story publik)* Aktifkan **Custom Domain** HTTPS pada bucket (contoh: `https://media.domainmu.com`) untuk nilai `R2_PUBLIC_BASE_URL`.
   - Catatan keamanan: objek di prefix `backups/` (cadangan terenkripsi `.klyx`) **selalu** memakai URL presigned privat berdurasi singkat, tidak pernah memakai URL publik.

### Langkah 2: Atur Kebijakan CORS Bucket
Di tab **Settings → CORS Policy** pada bucket R2, izinkan hanya origin resmi aplikasi:

```json
[
  {
    "AllowedOrigins": [
      "https://refourx.vercel.app",
      "http://localhost:3000"
    ],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

### Langkah 3: Buat S3 API Token
1. Buka **R2 → Manage R2 API Tokens → Create API Token**.
2. Permissions: **Object Read & Write** dan batasi **hanya ke bucket `refourx-media`** (prinsip *least privilege*).
3. Salin **Account ID**, **Access Key ID**, dan **Secret Access Key**.

### Langkah 4: Isi 5 Variabel Lingkungan di Vercel / `.env`
Jangan pernah commit rahasia ke Git. Tambahkan melalui **Vercel Project Settings → Environment Variables** (atau `.env` lokal):

```env
R2_ACCOUNT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
R2_ACCESS_KEY_ID=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
R2_SECRET_ACCESS_KEY=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
R2_BUCKET_NAME=refourx-media
R2_PUBLIC_BASE_URL=https://media.domainmu.com
```

### Langkah 5: Verifikasi Endpoint & Batas Keamanan
- Panggil `GET /api/storage/status` — saat aktif akan mengembalikan `"configured": true, "provider": "cloudflare-r2"` tanpa mengekspos kunci apa pun.
- Batas validasi keras yang diterapkan otomatis di `server/services/r2Storage.ts`:
  - **`story-clip`** (`stories/<userId>/...`): maks **25 MB**, hanya audio/video/gambar aman (`mp3`, `m4a`, `aac`, `ogg`, `mp4`, `webm`, `jpg`, `png`, `webp`).
  - **`avatar`** (`avatars/<userId>/...`): maks **4 MB**, hanya `jpg`, `png`, `webp`, `avif`.
  - **`backup-klyx`** (`backups/<userId>/...`): maks **20 MB**, hanya `.klyx`, `.json`, `.bin` + isolasi akses ketat khusus pemilik (`userId` dari JWT).
  - Menolak seluruh MIME berbahaya (`text/html`, `image/svg+xml`, `application/javascript`, executable) serta menolak pola path traversal (`..`, `\`, `%2e`, `%2f`, null byte).

---

## Bagian 2 — Mengaktifkan Resend (3.000 Email/Bulan sebagai Custom SMTP Supabase Auth)

Secara bawaan, SMTP gratis bawaan Supabase memiliki batas pengiriman rendah (~2–4 email/jam) dan sering masuk folder Spam. Menghubungkan **Resend** sebagai Custom SMTP menaikkan batas menjadi **3.000 email/bulan (100/hari) Rp0** dengan pengiriman cepat dari domain sendiri.

### Langkah 1: Verifikasi Domain di Resend
1. Daftar gratis di [resend.com](https://resend.com) lalu buka **Domains → Add Domain**.
2. Masukkan subdomain khusus pengiriman (disarankan: `mail.domainmu.com` atau `auth.domainmu.com` agar reputasi domain utama tetap bersih).
3. Tambahkan seluruh record DNS (**SPF / MX**, **DKIM**, dan **DMARC**) di panel DNS (mis. Cloudflare DNS dengan proxy **DNS Only / awan abu-abu**).
4. Klik **Verify DNS Records** hingga status menjadi **Verified**.

### Langkah 2: Buat API Key Resend
1. Buka **API Keys → Create API Key**.
2. Beri nama `refourx-supabase-smtp`, pilih izin **Sending access** khusus domain terverifikasi tadi.
3. Salin token (`re_...`) — simpan hanya di pengaturan Supabase Auth, jangan masukkan ke repositori.

### Langkah 3: Pasang di Supabase Auth Custom SMTP
1. Buka **Supabase Dashboard → Project Settings → Authentication → SMTP Settings**.
2. Aktifkan **Enable Custom SMTP** lalu isi:
   - **Sender email:** `noreply@mail.domainmu.com` (harus cocok dengan domain terverifikasi di Resend)
   - **Sender name:** `ReFourX`
   - **Host:** `smtp.resend.com`
   - **Port number:** `465` (SSL/TLS) atau `587` (STARTTLS)
   - **Minimum interval per user:** `60` detik (mencegah spam OTP)
   - **Username:** `resend`
   - **Password:** *(tempel API key Resend `re_...`)*
3. Klik **Save**.

### Langkah 4: Uji Pengiriman Email OTP
1. Buka halaman login ReFourX lalu kirim Email OTP ke alamat uji.
2. Cek **Resend Dashboard → Emails**: pastikan status **Delivered** dan email masuk Inbox utama dengan nama pengirim **ReFourX**.

---

## Mode Fallback Aman (Tanpa Konfigurasi)
- Jika 5 variabel `R2_*` dibiarkan kosong, `/api/storage/status` melapor `configured: false` dan `/api/storage/presign-*` mengembalikan `503` ber-kode `R2_NOT_CONFIGURED` sehingga klien otomatis tetap menggunakan penyimpanan lokal IndexedDB / Supabase default.
- Jika Resend belum diaktifkan, Supabase Auth tetap bekerja menggunakan SMTP default dan Mode Tamu lokal tidak memerlukan email sama sekali.
