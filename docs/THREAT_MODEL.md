# Model Ancaman ReFourX v13 (Threat Model — S1–S20)

Dokumen ini memetakan aset, pelaku ancaman, batas kepercayaan (*trust boundaries*), analisis STRIDE, dan kontrol mitigasi terverifikasi untuk **ReFourX v13** (identitas paket internal `id.my.ohternyatapedia.takt`).

## 1. Aset yang Dilindungi
| ID | Aset | Lokasi / Bentuk | Dampak jika Kompromi |
|---|---|---|---|
| A1 | Origin & Konteks Eksekusi JS | `https://refourx.vercel.app`, `http://127.0.0.1:<port>` (Electron), `https://localhost` (Capacitor) | XSS, akses bridge desktop/native, pencurian sesi |
| A2 | Kuota & Kunci API Server | Env server (`YOUTUBE_API_KEY`, `PROXY_SIGNING_SECRET`, dll.) | Pengurasan kuota, penyalahgunaan relai bandwidth |
| A3 | Integritas Proses Desktop | `electron/main.cjs`, `app.asar`, biner opsional terpin SHA-256 | Eksekusi kode arbitrer (RCE) di Windows/Linux |
| A4 | Berkas Privat & Offline Android | `getFilesDir()`, cache audio/lirik offline, Keystore | Eksfiltrasi berkas lokal atau intersepsi cleartext |
| A5 | Data Lokal & Cadangan | Playlist, Wrapped, preferensi, cadangan terenkripsi `.klyx`, PIN Mode Anak | Kebocoran kebiasaan dengar, korupsi data |
| A6 | Integritas Rantai Pasok | GitHub Actions, installer Windows/Linux/APK | Distribusi artefak tidak sah |
| A7 | Ruang Lingkar & Sosial | Realtime Lingkar, DM, profil Supabase (RLS) | XSS metadata, spoofing host, kebocoran pesan privat |

## 2. Batas Kepercayaan
- **Web / PWA (`https://refourx.vercel.app`)** → HTTPS ketat → **Serverless API (`api/index.ts`, `server/core.ts`)** dengan token HMAC ber-`sid`, allowlist MIME ketat, anti-SSRF, dan rate limiter berlapis.
- **Desktop (Windows & Linux Electron)** → `contextBridge` + `sandbox` + Electron Fuses + token sesi 256-bit + cek `Host` anti-DNS-rebinding + izin media ketat per-origin.
- **Android Native (Capacitor + Media3)** → `UriSecurityValidator` (tolak `http://` cleartext & path traversal), `allowBackup=false`, dan `TaktVaultPlugin` berbasis Android Keystore AES-256-GCM.
- **Sosial & Lingkar** → Migrasi RLS ketat (`001`–`003_refourx_hardening.sql`), HMAC-SHA256 + rate limit per peer di `lingkarProtocol.ts`, batas panjang payload `CHECK`, dan Sesi Privat (*Incognito*).

## 3. Kontrol Keamanan Utama (S1–S20 + v13 Hardening)
1. **Media Proxy & Anti-SSRF (S1, S3, S10, S13)**: Allowlist MIME audio/gambar saja (`415` untuk HTML/SVG/JS), header `CSP: default-src 'none'; sandbox`, `nosniff`, token HMAC-SHA256 bertanda tangan, serta pemblokiran IP privat, punycode, `@` userinfo, dan redirect berbahaya.
2. **Kuota & Rate Limiting (S2, S8)**: `QuotaGuard` circuit breaker 80%, `getTrustedClientIp` kebal spoofing `x-real-ip` di luar Vercel, dan CORS berbasis daftar origin eksak.
3. **Hardening Desktop & Binary Integrity (S4, S6, S12)**: Validasi origin via `new URL().origin`, validasi `senderFrame`, Electron Fuses, dan pemblokiran pencarian `PATH`/`cwd` untuk biner eksternal.
4. **Hardening Android & Token Vault (S7, S11, S15)**: Nol token OAuth/PKCE di `localStorage`/`sessionStorage`; penyimpanan hanya di Android Keystore / Electron DPAPI / WebCrypto IndexedDB (`extractable: false`), plus PKCE S256 persisten sekali pakai.
5. **Privasi Media, Backup & Diagnostik (S16–S20, v13)**: Validasi magic bytes berkas audio, penghapusan metadata EXIF sisi klien (`mediaFileGuard.ts`), cadangan terenkripsi AES-256-GCM dengan PBKDF2 ≥ 310.000 iterasi, CSP tanpa wildcard `wss:` terbuka di `vercel.json`, dan sanitasi laporan bug non-personal (`buildNonPersonalBugReport`) yang otomatis menyensor email/token.
