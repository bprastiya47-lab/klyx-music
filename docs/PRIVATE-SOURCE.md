# Sumber Pribadi TAKT (Opsional — Pengguna Mahir)

Fitur **Sumber Pribadi** memungkinkan pengguna mahir menghubungkan TAKT ke server media pribadi milik sendiri (misalnya server rumah di balik Cloudflare Tunnel atau reverse proxy HTTPS) dengan token autentikasi pribadi.

## Persyaratan Keamanan

1. **Wajib HTTPS**: URL harus diawali `https://`. Koneksi `http://` ditolak keras.
2. **Bukan Host Privat/Loopback**: Alamat `127.0.0.1`, `localhost`, `192.168.x.x`, `10.x.x.x`, atau `.local` ditolak untuk mencegah SSRF/DNS rebinding.
3. **Token Pribadi**: Sertakan token bearer dengan entropi tinggi (minimal 32 karakter acak) yang hanya disimpan secara lokal di perangkat Anda.

## Peringatan Risiko

- Anda bertanggung jawab penuh atas keamanan, ketersediaan, serta kepatuhan hukum/ketentuan layanan dari server pribadi yang Anda operasikan sendiri.
- TAKT **tidak** menyediakan skrip untuk melanggar kebijakan penyedia pihak ketiga dan tidak pernah mengirimkan token Sumber Pribadi Anda ke server Vercel TAKT.
