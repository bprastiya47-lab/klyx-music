# Panduan Instalasi TAKT di Windows

## 1. Memverifikasi Keaslian Berkas (SHA-256)

Setiap rilis TAKT menyertakan berkas `SHA256SUMS.txt` di halaman GitHub Releases. Sebelum menjalankan installer, cocokkan hash berkas yang kamu unduh lewat PowerShell:

```powershell
Get-FileHash .\TAKT-Setup-1.0.0.exe -Algorithm SHA256
```

Pastikan nilai hash cocok persis dengan baris pada `SHA256SUMS.txt`.

## 2. Jika Muncul Peringatan Windows SmartScreen

Pada rilis yang belum memiliki sertifikat tanda tangan kode komersial (atau sertifikat baru yang belum membangun reputasi unduhan), Windows SmartScreen dapat menampilkan **"Windows protected your PC"**.

Langkah jika hash SHA-256 sudah terverifikasi cocok:

1. Klik **More info** (*Info lainnya*).
2. Klik **Run anyway** (*Tetap jalankan*).

Atau hapus tanda *Mark of the Web* lewat PowerShell:

```powershell
Unblock-File -Path .\TAKT-Setup-1.0.0.exe
```

## 3. Jika Windows 11 Smart App Control Memblokir Total

Pada Windows 11 dengan **Smart App Control** aktif dalam mode *Enforced*, sistem memblokir aplikasi yang tidak ditandatangani dengan sertifikat tepercaya **tanpa** tombol "Run anyway".

- **Solusi jangka panjang (untuk pengembang):** menandatangani binary rilis menggunakan sertifikat tepercaya (lihat bagian 5).
- **Alternatif langsung untuk pengguna:** gunakan versi **PWA Web** (`https://takt-music.vercel.app`) lalu klik ikon *Install* di bilah alamat Edge/Chrome, atau gunakan arsip portabel `TAKT-Portable-*.zip` jika kebijakan perangkat mengizinkan.

## 4. Lokasi Log & Pemecahan Masalah

Jika TAKT gagal memulai server lokalnya, jendela aplikasi menampilkan tombol **Buka folder log**. Lokasi log berada di:

```
%APPDATA%\TAKT\logs\main.log
```

## 5. Opsi Penandatanganan Kode (Untuk Maintainer)

Workflow CI `.github/workflows/build-installers.yml` mendukung penandatanganan otomatis melalui GitHub Secrets `WIN_CSC_LINK` (base64 PFX) dan `WIN_CSC_KEY_PASSWORD`. Jika secret kosong, CI tetap membangun installer dengan peringatan `BUILD TIDAK DITANDATANGANI`.

Pilihan penyedia sertifikat yang terverifikasi:

| Penyedia | Biaya & Skema | Syarat Utama | Catatan SmartScreen |
|---|---|---|---|
| **Azure Artifact Signing** (dulu *Azure Trusted Signing*) | Basic **$9.99/bulan** (5.000 tanda tangan/bln); Premium **$99.99/bulan** | Akun individual dibatasi wilayah **AS & Kanada**; di luar wilayah tersebut memerlukan badan usaha terdaftar + verifikasi Microsoft Entra Verified ID. | Membangun reputasi secara bertahap (tidak instan bebas SmartScreen pada rilis pertama). |
| **SignPath Foundation** | **Gratis** untuk proyek Open Source yang memenuhi syarat | Lisensi OSI-approved tanpa *dual-licensing* komersial, tanpa kode proprietary, proyek aktif & sudah rilis, integrasi CI/CD langsung. | Sertifikat diterbitkan atas nama SignPath Foundation; wajib mematuhi Code of Conduct. |
| **Sertifikat OV / EV dari CA** (DigiCert, Sectigo, SSL.com, GlobalSign) | Berbayar tahunan (memerlukan HSM / USB token / cloud signing) | Validasi identitas organisasi (OV/EV). | OV membangun reputasi bertahap; EV umumnya lebih cepat dipercaya SmartScreen. |

### Pengajuan Analisis False-Positive Microsoft (Hanya Setelah Ditandatangani)

Jika berkas rilis sudah ditandatangani dan terbukti bersih tetapi masih ditandai Windows Defender, kirimkan sampel secara manual melalui portal resmi **Microsoft Security Intelligence — Submit a file for malware analysis** (`https://www.microsoft.com/en-us/wdsi/filesubmission`) sebagai *Software developer*. Jangan otomatiskan pengiriman ini.
