# ReFourX — Panduan Merek, Logo & Identitas Terpusat (v13)

## 1. Sumber Kebenaran Tunggal (`src/brand/brand.json`)
Seluruh teks tampilan, palet warna, skema deep-link, tautan media sosial resmi (**YouTube Subscribe**, **TikTok Follow**, **Instagram Follow**), dan metadata internal **ReFourX** dipusatkan di:
- `src/brand/brand.json`
- `src/brand/brand.ts` (ekspor `BRAND`, `APP_VERSION`, `OAUTH_NATIVE_SCHEME`, `getFeatureName`, dan `getBrandSocialLinks`)

Nama fitur resmi di bawah merek **ReFourX**:
- **ReFourX Sosial** · **ReFourX Studio** · **ReFourX Listen** · **ReFourX Cam** · **ReFourX Hub** · **ReFourX Wrapped** · **ReFourX Connect** · **Lingkar** · Asisten suara **X** (*Hai X*).

## 2. Logo Sculptural Folded-Ribbon X (Konsep #1)
Seluruh aset logo di `public/brand/` (`logo.svg`, `mark.svg`, `mark-16.svg`, `mark-mono.svg`, `lockup.svg`, `wordmark.svg`), `public/icon.svg`, PNG PWA, OG `1200×630`, Splash `1080×1920`, Windows `build/icon.ico` (6 ukuran 16–256px), dan Android adaptive icon dibangkitkan dari satu sumber SVG presisi (`scripts/generate-brand.mjs` & `scripts/generate-ico.mjs`):
- **Geometri Pita Lipat**: Huruf **X** berfaset titanium (`#F4F7F4`, `#C8D0CA`, `#B4BEB7`, `#95A098`) dengan aksen bevel lime tajam (`#C4F135`) di atas latar gelap matte obsidian (`#0B0F0C`).
- **Monokrom Notifikasi Android**: `ic_stat_takt.xml` dijaga murni monokrom putih (`#FFFFFF`) sesuai spesifikasi Material Design.
- **Wordmark Terpadu**: Huruf geometris `ReFour` menyatu rapat dengan glif pita lipat `X`.

## 3. Sistem Tema Editorial & Kontras
- **Obsidian** (default `#0B0F0C`), **AMOLED** (`#000000`), **Kontras Tinggi**, dan **Light Editorial Matte** (`#F6F5F2` / `#ECEAE4` / `#18181B`).
- Seluruh kombinasi warna dijaga melewati ambang kontras WCAG AA (`>= 4.5:1`) melalui `src/utils/contrastGuard.ts`.

## 4. Kontinuitas Identitas Internal (Tidak Diubah)
Untuk memastikan pembaruan pengguna lama di Android, Windows, dan OAuth berjalan mulus tanpa kehilangan data, pengenal teknis internal berikut **sengaja dipertahankan**:
- Package / App ID: `id.my.ohternyatapedia.takt`
- Skema OAuth bawaan: `takt://auth` (dengan dukungan multi-skema `takt://`, `klyx://`, dan `refourx://`)
- Jalur migrasi desktop lama: `%APPDATA%\TAKT` dan `nsis.guid` tetap stabil
- ID kanal notifikasi: `takt_playback` dan bridge desktop `window.taktDesktop`

## 5. Pengamanan Kebersihan Merek (`npm run check:brand`)
Skrip `scripts/check-brand.mjs` dijalankan di CI pada setiap push/PR untuk memastikan:
1. Tidak ada kebocoran string tampilan lama di komponen UI (`src/components/**`, `src/App.tsx`, `index.html`) maupun dokumentasi pengguna aktif (`README.md`, `docs/*.md`, `CONTRIBUTING.md`).
2. `brand.json` mempertahankan `name: "ReFourX"`, `productionOrigin: "https://refourx.vercel.app"`, `appId: "id.my.ohternyatapedia.takt"`, dan blok `socialLinks` (`youtube`, `tiktok`, `instagram`).

## 6. Prosedur Pembaruan Merek atau Tautan Sosial
1. Ubah `socialLinks` atau properti merek pada `src/brand/brand.json`.
2. Jalankan `npm run build:brand && npm run check:brand`.
3. Jalankan `npm run lint && npm test && npm run build`.
