# TAKT v5.1 — Arsitektur Lirik Untuk Semua Lagu (6.2.0)

Dokumen ini menjelaskan temuan awal sebelum v5.1, arsitektur tangga lirik multi-sumber di TAKT Studio, verifikasi penyedia & model Whisper, kebijakan hak cipta/cache, panduan penggunaan editor, serta laporan ketersediaan.

---

## 1. Temuan Awal Sebelum v5.1 (Tahap 1.1)
Sebelum pembaruan v5.1, rute `/api/lyrics` di `server/core.ts` dan klien memiliki keterbatasan berikut:
1. **Satu penyedia saja (LRCLIB)**: tidak ada cadangan teks polos berdokumen maupun caption YouTube bertimestamp.
2. **Pencarian cadangan lemah**: bila `/api/get` gagal, `/api/lyrics` di server hanya memanggil `/api/search?q=<cleanTitle>` dan mengambil item pertama yang punya `syncedLyrics` **tanpa skor kemiripan** judul, artis, maupun durasi.
3. **Tanpa cache per-lagu di perangkat**: hasil lirik maupun suntingan pengguna tidak disimpan di IndexedDB klien.
4. **Fallback diam-diam**: `distributeFallbackLyrics` membagi teks mentah rata ke durasi klip tanpa label asal yang jujur, dan tidak ada jalur transkripsi lokal, tempel+selaras, atau ketuk-sinkron untuk lagu daerah/remix/DJ.

---

## 2. Arsitektur Tangga Lirik (Multi-Tier Ladder)

Untuk **setiap** lagu yang dipilih di TAKT Studio, sistem selalu menyediakan jalan menuju lirik bertimestamp dengan label asal yang jujur:

| Tingkat | Sumber | Label UI Studio (Dock-Only) | Keyakinan | Keterangan |
|---|---|---|---|---|
| **0 (Tertinggi)** | Cache Suntingan Pengguna (IndexedDB) | `Manual` / label pilihan | Tinggi | Suntingan pengguna **selalu menang** atas semua sumber otomatis; tersedia tombol **Reset ke sumber**. |
| **1** | **LRCLIB** (`/api/lyrics/v2` + langsung `lrclib.net`) | `LRCLIB · tersinkron` | Tinggi / Sedang | Memakai `/api/get` (judul+artis+album+durasi) lalu `/api/search` berskor (`match.ts`: kemiripan judul, multi-artis, durasi ±3 dtk, maks 4 variasi deterministik). |
| **2** | **Caption YouTube** (`/api/lyrics/captions/:videoId`, Piped, Invidious) | `Caption YouTube` atau `Caption YouTube (otomatis)` | Sedang (manual) / Rendah (otomatis) | Memilih caption manual terlebih dulu dalam urutan bahasa `[lang, id, jv, en, ms]`; parser VTT/SRT/JSON3 menghapus tag HTML, `[Music]`, `♪`, dan duplikasi rolling otomatis. |
| **3** | **Teks Polos** (LRCLIB plain / **Lyrics.ovh**) | `Tidak tersinkron` | Sedang | Hanya teks tanpa timestamp; tidak pernah disamarkan sebagai lirik tersinkron resmi. |
| **4** | **Transkripsi di Perangkat (Whisper Web Worker)** | `Transkripsi otomatis (perkiraan)` | Perkiraan | Berjalan lokal di perangkat hanya pada jendela klip terpilih (`studioAudioSource`), membutuhkan persetujuan unduh model eksplisit. |
| **5 (Selalu Berhasil)** | **Tempel + Selaras (DP)** · **Ketuk-sinkron** · **Editor LRC** | `Tempel · selaras otomatis (perkiraan)` atau `Manual` | Perkiraan / Tinggi | Jalur manual (ketuk-sinkron + editor `.lrc`) tidak memerlukan model atau jaringan dan selalu berhasil. |

---

## 3. Verifikasi Penyedia Eksternal & Paket Whisper

### A. Penyedia Lirik
1. **LRCLIB (`https://lrclib.net`)**: API publik gratis & sumber terbuka, tanpa kunci API, CORS aktif, mewajibkan identifikasi `User-Agent` (server: `TAKT-Music/6.2.0 (https://takt-music.vercel.app)`) atau `Lrclib-Client` (browser).
2. **Lyrics.ovh (`https://api.lyrics.ovh/v1/{artist}/{title}`)**: API publik gratis terdokumentasi tanpa kunci API, hanya mengembalikan teks polos; dapat mengalami gangguan sesekali sehingga diberi anggaran waktu singkat (3,5 dtk) dan selalu berlabel `Tidak tersinkron`.
3. **Caption YouTube (via jalur Piped / Invidious / server yang sudah ada)**: Hanya mengonsumsi trek caption publik dengan validasi host ketat, batas ukuran ≤ 512 KB, dan sanitasi total tanpa `innerHTML`.
4. **Penyedia Eksperimental (`enableExperimentalLyricProviders`)**: Bawaan **MATI** (`false`), ditandai `TODO-VERIFY`. Tidak ada scraping situs yang melarangnya maupun API tidak resmi layanan musik besar yang diaktifkan.

### B. Transkripsi di Perangkat (`@huggingface/transformers`)
- **Pustaka**: `@huggingface/transformers` (Lisensi **Apache 2.0**), dijalankan sepenuhnya di Web Worker (`src/workers/transcribe.worker.ts`).
- **Model ONNX terverifikasi (`onnx-community`, Lisensi MIT dari OpenAI Whisper)**:
  - `onnx-community/whisper-tiny_timestamped`: ~41 MB (kuantisasi q8), mendukung timestamp kata, cocok untuk ponsel RAM rendah (≤ 3 GB).
  - `onnx-community/whisper-base_timestamped`: ~77 MB (kuantisasi q8), mendukung timestamp kata, pilihan bawaan seimbang (≥ 4 GB RAM).
  - `onnx-community/whisper-small`: ~249 MB (kuantisasi q8), akurasi lebih tinggi untuk perangkat WebGPU + ≥ 8 GB RAM (disarankan Wi-Fi).
- **Kode bahasa**: Indonesia = `id`; Bahasa Jawa dipetakan ke kode tokenizer asli Whisper `jw` (`mapToWhisperLanguage('jv') === 'jw'`).
- **CSP minimal**: `connect-src` hanya menambahkan host eksplisit `https://api.lyrics.ovh` dan `https://cdn-lfs-us-1.hf.co` (selain `https://huggingface.co` & `https://cdn-lfs.hf.co` yang sudah ada) serta `worker-src 'self' blob:` untuk Web Worker lokal.
- **Batas akurasi yang jujur**: Whisper dilatih terutama pada tuturan percakapan. Pada vokal bernyanyi dengan musik latar keras (remix DJ/koplo) atau bahasa daerah (Jawa/Sunda/dll.), tingkat salah-dengar lebih tinggi. Karena itu, UI selalu menampilkan peringatan *"Transkripsi otomatis — perkiraan. Periksa dan perbaiki sebelum diekspor"* beserta tombol **Buka editor** dan opsi **Tempel lirik + Selaraskan otomatis (DP)**.

---

## 4. Kebijakan Hak Cipta & Cache
- **Tidak ada lirik berhak cipta yang dibundel di repositori** maupun disimpan secara permanen di database/disk server.
- Server `/api/lyrics/v2` dan `/api/lyrics/captions/:videoId` hanya memakai **cache memori sementara ber-TTL 15 menit** (awalan `takt:lyrics:`) untuk mencegah pemborosan kuota/rate limit upstream dan otomatis hilang saat proses restart.
- Penyimpanan persisten lirik & suntingan pengguna berada **100% lokal di perangkat pengguna** melalui IndexedDB (`src/services/lyrics/lyricsStore.ts`, kunci: `trackId` + pembulatan durasi 2 dtk), dan dapat dihapus kapan saja lewat **Pengaturan → Bersihkan Cache & Lirik Lokal**.

---

## 5. Cara Memakai Editor Lirik di TAKT Studio
1. Buka **TAKT Studio** dan pilih jendela klip (`15d`, `30d`, atau `1m`).
2. Periksa label asal di bawah waveform (`LRCLIB · tersinkron`, `Caption YouTube`, dll.). Label ini **hanya tampil di dock Studio** dan tidak pernah ikut terekspor ke berkas video.
3. Bila belum ada lirik bertimestamp, pilih salah satu dari 3 tombol:
   - **Transkripsi otomatis**: konfirmasi unduh model (sekali saja), pilih bahasa & ukuran model, lalu rapikan hasilnya di Editor.
   - **Tempel lirik**: tempel teks lirik, lalu pilih **Selaraskan Otomatis (DP)** atau **Lanjut ke Ketuk-sinkron**.
   - **Ketuk-sinkron**: putar klip (bisa 0,75×, mundur 3 dtk, ulang baris) lalu ketuk tombol besar **Baris berikutnya** mengikuti vokal.
4. Di tab **Editor**, sunting waktu `mm:ss.xx`, geser global/per-baris ±0,1 dtk, pisah/gabung baris, Undo/Redo, impor/ekspor `.lrc` (batas ≤ 256 KB, aman tanpa HTML), lalu klik **Simpan & Terapkan ke Studio**.

---

## 6. Pengukuran Ketersediaan Lirik (`scripts/test-lyrics-coverage.mjs`)

Korpus uji berisi **64 lagu nyata** lintas 9 kategori (`scripts/lyrics-corpus.json`: Indonesia Pop, Jawa/Sunda, Koplo/DJ/Remix, K-Pop, J-Pop, Latin, Arab, Barat, Cover/Remix).

- **Status pengukuran di lingkungan container ini**: Karena aturan kerja melarang memukul layanan pihak ketiga/produksi dari lingkungan container agen (`aturan_besi`), hanya mode validasi offline `--dry-run` yang dijalankan di sini (`node scripts/test-lyrics-coverage.mjs --dry-run` — PASS, 64 lagu terverifikasi strukturnya).
- **Cara menjalankan pengukuran nyata (jaringan live)**:
  ```bash
  node scripts/test-lyrics-coverage.mjs
  ```
- Angka persentase nyata Tingkat 1–3 wajib diisi dari keluaran perintah di atas pada mesin berjaringan live; Tingkat 4–5 (Transkripsi + Manual Ketuk-sinkron) selalu tersedia **100%** untuk setiap lagu.
