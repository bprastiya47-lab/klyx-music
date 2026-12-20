# Panduan Instalasi ReFourX di Windows

## 1. Memverifikasi Keaslian Berkas (SHA-256)

Setiap rilis **ReFourX** menyertakan berkas `SHA256SUMS.txt` di halaman GitHub Releases. Sebelum menjalankan installer `ReFourX-Setup-*.exe`, cocokkan hash berkas yang kamu unduh lewat PowerShell:

```powershell
Get-FileHash .\ReFourX-Setup-*.exe -Algorithm SHA256
```

Pastikan nilai hash cocok persis dengan baris berkas yang sesuai pada `SHA256SUMS.txt`.

> **Catatan keamanan:** Installer ReFourX dikonfigurasi dengan `requestedExecutionLevel: "asInvoker"` dan `perMachine: false`, sehingga berjalan di ruang pengguna biasa tanpa meminta hak Administrator (UAC) yang tidak perlu, serta mempertahankan data musik lokal saat uninstall (`deleteAppDataOnUninstall: false`).

## 2. Mengapa Muncul Peringatan Windows SmartScreen?

Pada build open-source gratis yang belum ditandatangani dengan sertifikat kode komersial berbayar (OV/EV), Windows SmartScreen secara bawaan menampilkan **"Windows protected your PC"** untuk semua file `.exe` baru yang belum punya reputasi unduhan panjang. Peringatan ini **bukan** berarti berkas mengandung virus — melainkan penanda bahwa build diterbitkan tanpa sertifikat komersial berbayar.

Langkah aman jika hash SHA-256 sudah terverifikasi cocok:

1. Klik **More info** (*Info lainnya*).
2. Klik **Run anyway** (*Tetap jalankan*).

Atau hapus tanda *Mark of the Web* lewat PowerShell:

```powershell
Unblock-File -Path .\ReFourX-Setup-*.exe
```

## 3. Opsi Bebas SmartScreen: Install PWA & Windows 11 Smart App Control

Jika kamu ingin pengalaman aplikasi desktop instan dengan **0 peringatan SmartScreen** — atau jika Windows 11 **Smart App Control** aktif dalam mode *Enforced*:

- **Install PWA (Direkomendasikan, 0 SmartScreen):** Buka **`https://refourx.vercel.app`** di Microsoft Edge atau Google Chrome, lalu klik ikon **Install** di bilah alamat untuk memasang ReFourX sebagai aplikasi desktop mandiri lengkap dengan dukungan offline dan pembaruan otomatis.
- **Arsip Portabel:** Kamu juga dapat menggunakan arsip portabel `ReFourX.Music-*-win.zip` dari GitHub Releases jika kebijakan perangkat mengizinkan.

## 4. Lokasi Log & Pemecahan Masalah Jaringan Desktop

ReFourX Desktop secara otomatis mengikuti konfigurasi proxy jaringan sistem Windows dan menjalankan server lokal aman hanya di `127.0.0.1` dengan token sesi otomatis. Jika terjadi kendala jaringan atau boot server lokal, jendela aplikasi menyediakan tombol **Buka folder log**. Lokasi log berada di:

```
%APPDATA%\TAKT\logs\desktop.log
```

*(Direktori internal `%APPDATA%\TAKT` dipertahankan agar migrasi playlist, pengaturan, dan brankas terenkripsi pengguna lama tetap aman.)*

## 5. Opsi Penandatanganan Kode & Distribusi Microsoft Store (MSIX)

Workflow CI `.github/workflows/build-installers.yml` mendukung penandatanganan otomatis melalui GitHub Secrets `WIN_CSC_LINK` (base64 PFX) dan `WIN_CSC_KEY_PASSWORD`. Jika secret kosong, CI tetap membangun installer dengan peringatan `BUILD TIDAK DITANDATANGANI`.

Pilihan distribusi & penandatanganan tepercaya untuk rilis produksi:

| Jalur / Penyedia | Biaya & Skema | Syarat Utama | Catatan SmartScreen |
|---|---|---|---|
| **Microsoft Store (MSIX)** | Biaya registrasi developer satu kali (atau gratis via program tertentu) | Kemas build Desktop sebagai paket `.msix` dan ajukan ke Microsoft Partner Center. | **Ditandatangani otomatis oleh Microsoft** — bebas SmartScreen & lolos Windows 11 Smart App Control secara native. |
| **SignPath Foundation** | **Gratis** untuk proyek Open Source yang memenuhi syarat | Lisensi OSI-approved (GPL-3.0) tanpa kode proprietary, proyek aktif & sudah rilis, integrasi CI/CD langsung. | Sertifikat diterbitkan atas nama SignPath Foundation; wajib mematuhi Code of Conduct. |
| **Azure Artifact Signing** | Basic **\$9.99/bulan** (5.000 tanda tangan/bln); Premium **\$99.99/bulan** | Memerlukan verifikasi identitas organisasi/developer yang didukung Microsoft Entra Verified ID. | Membangun reputasi SmartScreen secara bertahap. |
| **Sertifikat OV / EV dari CA** (DigiCert, Sectigo, SSL.com, GlobalSign) | Berbayar tahunan (HSM / USB token / cloud signing) | Validasi identitas organisasi (OV/EV). | OV membangun reputasi bertahap; EV umumnya lebih cepat dipercaya SmartScreen. |

### Pengajuan Analisis False-Positive Microsoft (Hanya Setelah Ditandatangani)

Jika berkas rilis sudah ditandatangani dan terbukti bersih tetapi masih ditandai Windows Defender, kirimkan sampel secara manual melalui portal resmi **Microsoft Security Intelligence — Submit a file for malware analysis** (`https://www.microsoft.com/en-us/wdsi/filesubmission`) sebagai *Software developer*. Jangan otomatiskan pengiriman ini.
