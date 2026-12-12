# Panduan Kontribusi ReFourX

Terima kasih telah membantu menyempurnakan **ReFourX**! Kami menjaga agar aplikasi tetap ringan, lokal-pertama, bebas iklan, dan ramah privasi di semua platform.

## Alur Kerja Pengembangan
1. Fork repositori ini dan buat cabang baru dari `main` (mis. `feat/nama-fitur` atau `fix/nama-bug`).
2. Pasang dependensi:
   ```bash
   npm ci --legacy-peer-deps
   npm run dev
   ```
3. Tulis perubahan yang bersih, modular, dan disertai tes unit pada `src/**/__tests__/`.
4. Pastikan seluruh gerbang kualitas lulus **0 error** sebelum membuat Pull Request:
   ```bash
   npm run build:brand
   npm run check:brand
   npm run check:arch
   npm run lint
   npm test
   npm run test:java
   npm run security:smoke
   npm run build
   ```

## Aturan Wajib Repositori
- **Jangan ubah identitas internal**: Pertahankan `id.my.ohternyatapedia.takt`, skema callback OAuth, dan kompatibilitas penyimpanan pengguna lama.
- **Jangan hapus/melemahkan tes**: Setiap perbaikan bug atau fitur baru wajib memiliki bukti tes.
- **Privasi & Keamanan**: Jangan menambahkan telemetri tersembunyi, pelacak iklan, atau menyimpan token rahasia di `localStorage`/git.
- **Merek Terpusat**: Perubahan teks merek atau tautan media sosial dilakukan melalui `src/brand/brand.json`.

## Pelaporan Kerentanan Keamanan
Untuk temuan keamanan, ikuti panduan privat di [SECURITY.md](SECURITY.md) — jangan membuka isu publik yang memaparkan celah aktif.
