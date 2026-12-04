# Panduan Rilis & Penguatan Repositori (TAKT v4 / 3.0.0)

## 1. Pengaturan Keamanan Manual oleh Pemilik Repo (GitHub)
Aktifkan pengaturan berikut di `https://github.com/bprastiya47-lab/takt-music/settings`:
1. **Branch Protection (`main`)**:
   - Require a pull request before merging.
   - Require status checks to pass (`build-windows-exe`, `build-android-apk`, `Analyze`, `gitleaks`).
   - Do not allow force pushes or branch deletion.
2. **Security & Analysis**:
   - Aktifkan **Private vulnerability reporting** (selaras dengan `SECURITY.md`).
   - Aktifkan **Secret scanning** dan **Push protection**.
   - Aktifkan **Dependabot alerts** & **Dependabot security updates**.

## 2. Variabel Lingkungan Wajib (Vercel Production)
Atur di *Vercel Project Settings → Environment Variables*:
- `PROXY_SIGNING_SECRET` (**WAJIB**, minimal 32 byte acak base64url; tanpa ini proxy audio produksi menolak dengan 503).
- `PROXY_SIGNING_SECRET_PREV` (opsional, untuk rotasi kunci tanpa henti).
- `TAKT_API_BASE=https://takt-music.vercel.app`
- `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` (sangat disarankan agar rate limit & kuota terbagi antar instance serverless).
- Opsional: `YOUTUBE_API_KEY`, `YOUTUBE_DAILY_UNIT_BUDGET=6000`, `JAMENDO_CLIENT_ID`, `ACOUSTID_API_KEY`, `AUDD_API_TOKEN`.

## 3. GitHub Secrets untuk CI Rilis
- Android (**WAJIB**, CI gagal keras bila kosong — tidak pernah memakai debug keystore):
  - `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
- Windows (opsional untuk penandatanganan kode Authenticode):
  - `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD`.

## 4. Verifikasi Artefak Rilis
Setiap rilis GitHub otomatis menghasilkan:
- `TAKT-Setup-3.0.<run>.exe` & `TAKT-3.0.<run>-win.zip` (dengan Electron Fuses terpasang).
- `TAKT-v3.0.<run>.apk` (terverifikasi `apksigner verify --print-certs`).
- `SHA256SUMS.txt` dan **GitHub Build Provenance Attestation** (`gh attestation verify`).
