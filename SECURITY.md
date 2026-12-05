# Kebijakan Keamanan KLYX (Security Policy)

## Versi yang Didukung

| Versi | Didukung Pembaruan Keamanan |
|---|---|
| `7.0.x` (v6 KLYX) | ✅ Ya |
| `6.x` | ⚠️ Disarankan perbarui ke `7.0.x` |
| `< 6.0.0` | ❌ Tidak |

## Melaporkan Kerentanan secara Privat

**JANGAN membuka Issue publik** untuk laporan kerentanan keamanan.

Silakan laporkan secara privat melalui **GitHub Security Advisories**:
1. Buka repositori `bprastiya47-lab/takt-music`.
2. Pilih tab **Security** → **Advisories** → **Report a vulnerability**.
3. Sertakan informasi berikut:
   - Komponen terdampak (Web API, Electron Desktop, Android APK, KLYX Cam/izin media, P2P Lingkar, atau CI).
   - Langkah reproduksi yang jelas (minimal PoC di lingkungan lokal/loopback).
   - Dampak potensial dan saran mitigasi (bila ada).

## Target Waktu Respons

- **Konfirmasi penerimaan**: maksimal **48 jam**.
- **Triase & penilaian tingkat keparahan**: maksimal **5 hari kerja**.
- **Rilis perbaikan & pengungkapan terkoordinasi**:
  - Kritis / Tinggi: target **7–14 hari**.
  - Sedang / Rendah: target **30 hari**.

## Lingkup Pengujian Etis

Pengujian keamanan hanya diperbolehkan terhadap kode sumber repositori ini dan instance lokal (loopback). Dilarang keras memindai, membebani, atau menyerang deployment produksi maupun layanan pihak ketiga (YouTube, Piped, Invidious, Audius, Jamendo, LRCLIB, Lyrics.ovh, AudD, AcoustID).
