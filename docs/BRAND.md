# KLYX — Panduan Merek, Identitas & Migrasi Rename

## 1. Ringkasan Keputusan Merek

Mulai versi **7.0.0**, seluruh teks tampilan produk diganti dari **TAKT** menjadi **KLYX** melalui satu sumber kebenaran terpusat:
- `src/brand/brand.json` (dibaca aplikasi, skrip build, `apply-brand.mjs`, dan `check-brand.mjs`)
- `src/brand/brand.ts` (ekspor konstanta `BRAND`, `OAUTH_NATIVE_SCHEME`, dan helper nama fitur)

Nama fitur turunan mengikuti `BRAND.name`:
- **KLYX Sosial** (sebelumnya TAKT Sosial)
- **KLYX Studio** (sebelumnya TAKT Studio)
- **KLYX Listen** (sebelumnya TAKT Listen)
- **KLYX Cam** (fitur baru v6)
- **KLYX Hub** (sebelumnya TAKT Hub)
- **Lingkar** dan **Wrapped** sengaja dipertahankan.

---

## 2. Temuan Fakta Ketersediaan Nama "KLYX" (Bukan Nasihat Hukum)

> **Catatan penting:** Nama **"KLYX" TIDAK bebas merek** dan tidak diklaim aman atau terdaftar secara hukum.

Berdasarkan pengecekan awal yang dicatat pemilik proyek:
1. Terdapat pendaftaran merek lama **KLYX** (KLIXX LLC, kelas 9 dan 41) yang berstatus ditinggalkan (*abandoned*) pada 2021.
2. Terdapat pengajuan merek **KLYX** baru yang masih berstatus *pending* (Klyx Inc, 2026; kelas bisnis/teknologi/keuangan).
3. Terdapat sebuah aplikasi iOS bernama `"klyx"` yang isi dan kategorinya belum diverifikasi lebih lanjut.

Pemilik proyek tetap memilih nama **KLYX** untuk rilis ini. Karena itu seluruh referensi tampilan dipusatkan di `src/brand/brand.json` agar biaya pergantian nama di kemudian hari sangat rendah. **Periksa ulang ketersediaan nama dan merek secara resmi sebelum melakukan promosi besar atau pendaftaran toko aplikasi.**

---

## 3. Orisinalitas Logo KLYX

Lambang **KLYX** dibangun dari nol sebagai jalur SVG murni (`public/brand/mark.svg`, `mark-mono.svg`, `mark-16.svg`, `wordmark.svg`, `lockup.svg`):
- **Lambang "K" Spektrum:** Terdiri dari satu batang vertikal penuh sebagai tulang punggung di sisi kiri, serta dua lengan diagonal ke atas dan ke bawah yang tersusun dari bar-bar spektrum audio bertingkat (7 bar penuh; disederhanakan menjadi 5 bar jelas pada `mark-16.svg` agar terbaca tajam di 16 px).
- **Palet:** Aksen lime hangat teredam (`#C4F135`) di atas kanvas gelap obsidian kehijauan (`#0B0F0C`) untuk kontras tinggi (≥ 14:1) dengan versi monokrom murni (`#FFFFFF` / `currentColor`) untuk notifikasi Android dan ikon adaptif.
- **Wordmark KLYX:** Huruf geometris kustom sebagai jalur SVG murni (bukan font eksternal), dengan huruf **"X"** berbentuk dua goresan gelombang (*waveform strokes*) yang saling bersilang.
- **Alasan Orisinalitas:** Konstruksi kombinasi tulang punggung vertikal + lengan bar equalizer terpotong asimetris + "X" dua gelombang bersilang tidak meniru lambang platform streaming musik arus utama mana pun (seperti 3 busur melengkung Spotify, tombol play melingkar YouTube Music, not balok Apple Music, maupun garis pelangi Deezer).

---

## 4. Klasifikasi Kemunculan "TAKT" (TAMPILAN vs INTERNAL vs RIWAYAT)

| Kategori | Cakupan | Keputusan | Alasan |
|---|---|---|---|
| **TAMPILAN** | Seluruh komponen React (`src/components/*`, `src/App.tsx`), `index.html`, manifest PWA (`vite.config.ts`), `capacitor.config.json` (`appName`), `strings.xml` (`app_name`, `takt_channel_name`), Electron (`productName`, jendela, menu, tray, `error.html`, Discord RPC), teks bagikan, `README.md`, `SECURITY.md`, docs aktif | **DIGANTI → KLYX** | Konsistensi merek baru di seluruh permukaan pengguna. |
| **INTERNAL** | `appId` (`id.my.ohternyatapedia.takt`), nama paket Java Android, kelas Java (`TaktPlaybackService`, `TaktPlayerPlugin`, `TaktVaultPlugin`), ID kanal notifikasi (`takt_playback`), kunci penyimpanan lokal (`takt_*`), database IndexedDB (`takt-*`), header/IPC (`X-Takt-Desktop-Token`, `takt:*`), `window.taktDesktop`, skema OAuth bawaan `takt://auth`, `TAKT_API_BASE`, domain Vercel (`takt-music.vercel.app`), nama paket npm (`takt-music`), folder `userData` lama Electron (`%APPDATA%\TAKT`), `nsis.guid` | **TETAP** | Memastikan pembaruan APK Android & pemasang Windows NSIS menimpa instalasi lama dengan mulus, playlist/pengaturan/vault pengguna lama tidak hilang, dan login OAuth langsung berjalan tanpa memutus konfigurasi produksi. |
| **RIWAYAT** | `CHANGELOG.md` entri v1–v6.2.0, `docs/V5_PROGRESS.md`, `docs/AUDIT.md`, berkas tes regresi historis | **TETAP** | Menjaga catatan sejarah rilis dan integritas pengujian regresi yang ada. |

---

## 5. Skema Deep-Link & Migrasi Desktop

- **Skema Ganda (`takt://` dan `klyx://`):** Baik Android (`scripts/patch-android.mjs`) maupun Electron (`electron/main.cjs` + `electron/security.cjs`) mendaftarkan dan menerima callback `takt://auth` maupun `klyx://auth`.
- **Default Redirect OAuth:** Konstanta `OAUTH_NATIVE_SCHEME` di `src/brand/brand.ts` tetap bernilai `'takt'` (`takt://auth`) agar login langsung bekerja sebelum pemilik menambahkan `klyx://auth` ke *Redirect URLs* di dashboard Supabase.
- **Migrasi Folder `userData` Electron:** Electron menurunkan jalur bawaan `userData` dari `productName`. Karena `productName` berubah menjadi `"KLYX"`, `electron/main.cjs` memanggil `app.setPath('userData', resolveLegacyUserDataPath(app.getPath('appData'), 'TAKT'))` **sebelum `app.whenReady()`** agar profil, token DPAPI, dan preferensi pengguna lama di `%APPDATA%\TAKT` tetap terbaca otomatis.
- **Upgrade Windows NSIS:** `package.json` menetapkan `build.nsis.guid` yang stabil agar pemasang `KLYX-Setup-7.0.0.exe` memperbarui instalasi TAKT sebelumnya.
- **Situs Unduhan Terpisah:** Repositori situs unduhan terpisah (`takt-landing`) berada di luar repo ini dan perlu diperbarui secara terpisah oleh pemilik.

---

## 6. Prosedur Ganti Nama Lagi dalam Satu Langkah

Jika suatu saat ingin mengganti merek lagi:
1. Ubah `name`, `shortName`, `fullName`, `tagline`, `features`, dan `colors` di `src/brand/brand.json`.
2. Jalankan:
   ```bash
   node scripts/apply-brand.mjs
   ```
   Skrip ini akan menyinkronkan `index.html`, `capacitor.config.json`, `vite.config.ts`, `package.json` (bidang tampilan saja), `electron/error.html`, serta membangkitkan ulang seluruh ikon PNG, ICO, adaptif Android, OG, dan splash.
3. Jalankan gerbang verifikasi: `npm run check:brand && npm run lint && npx vitest run && npm run build`.
