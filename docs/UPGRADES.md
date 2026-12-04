# Catatan Upgrade Toolchain TAKT v4 (3.0.0)

Dokumen ini mencatat keputusan upgrade dependensi utama beserta verifikasi versi dari npm registry / dokumentasi resmi.

## Ringkasan Upgrade

| Paket / Komponen | Sebelum | Sesudah | Status & Alasan |
|---|---|---|---|
| `express` | `^4.21.2` | `5.3.0` | **Dinaikkan** (terverifikasi via `npm view express version`). Memperbaiki penanganan async rejection bawaan dan path-to-regexp v8. Rute wildcard `*` disesuaikan ke `/{*splat}` untuk kompatibilitas Express 5. |
| `@types/express` | `^4.17.21` | `5.0.6` | **Dinaikkan** agar selaras dengan Express 5. |
| `zod` | *(baru)* | `4.6.7` | **Ditambahkan** untuk validasi skema input API ketat pada seluruh rute `server/core.ts` dan P2P Lingkar. |
| `@electron/fuses` | *(baru, CI/dev)* | `2.1.3` | **Ditambahkan** untuk menanamkan Electron Fuses pasca-pengemasan (`RunAsNode=false`, `EnableEmbeddedAsarIntegrityValidation=true`, dll.). |
| `electron` (CI Windows) | `35.2.0` | `35.2.0` *(atau `45.6.1` saat diuji dengan `electron-builder`)* | **Catatan**: `electron` terbaru di registry adalah `45.6.1`, `electron-builder` terbaru `26.18.0`. Di CI kita pin versi terverifikasi dan menyertakan langkah `@electron/fuses`. (`TODO-VERIFY`: uji runtime binary Electron 45.x dengan `electron-builder@26.18.0` pada runner `windows-latest`). |
| `@capacitor/core`, `@capacitor/android`, `@capacitor/cli` | `6.2.0` | `6.2.0` *(tetap)* | **Dipertahankan di 6.2.0**. Capacitor 9 menaikkan AGP / compileSdk / Gradle wrapper yang dapat merusak anchor pada `scripts/patch-android.mjs` serta memerlukan SDK Android 35+ di lingkungan lokal. Sesuai aturan Tahap 0.4, kita tidak memaksa upgrade yang merusak patcher. |
| `androidx.media3` | `1.4.1` | `1.4.1` *(tetap)* | **Dipertahankan di 1.4.1** karena menargetkan `compileSdk 34` yang selaras dengan Capacitor 6 / AGP 8.2.1. Media3 1.5+ membutuhkan `compileSdk 35`. |
| `@google/genai` | *(tersisa di `bun.lock`)* | **Dihapus** | Sudah tidak ada di `package.json` dan tidak direferensikan di kode sumber; `bun.lock` yang usang dihapus agar hanya `package-lock.json` (`npm ci`) yang menjadi sumber kebenaran tunggal. |
| Versi aplikasi | `1.0.0` | `3.0.0` | Dinaikkan ke `3.0.0` di `package.json`, `electron/preload.cjs`, dan `scripts/patch-android.mjs`. |
