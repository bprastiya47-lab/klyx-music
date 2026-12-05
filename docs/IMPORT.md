# Panduan Hub Impor Playlist & Satu Pintu Satu Sesi — KLYX

Dokumen ini menjelaskan arsitektur **Satu Pintu, Satu Sesi (I15–I22)** dan **Hub Impor Playlist (I1–I14)** pada KLYX, termasuk format berkas yang didukung, kebijakan Spotify Web API 2026 secara jujur, batas keamanan, dan privasi.

---

## 1. Satu Pintu, Satu Sesi (Anti "Minta Login Lagi")

- **Satu Sumber Kebenaran (`src/services/auth/authState.ts`)**: Seluruh layar bergerbang (`SocialHubView`, `SettingsModal`, `OnboardingMiniModal`, `PlaylistImportHubModal`, dan `EntryGateScreen`) membaca snapshot status yang sama (`useAuthState()`): `restoring | signedIn | signedOut`, daftar provider aktif (`google`, `spotify`, `email`), status `supabaseConfigured`, dan `tokenRefreshing`.
- **Satu Mesin Keputusan (`src/services/auth/featureAccess.ts`)**: `useFeatureAccess(feature)` mengevaluasi akses setiap fitur (`social`, `sync`, `spotifyImport`, `settingsAccount`) dengan alasan eksplisit:
  - `OK`: siap dipakai.
  - `RESTORING`: tampil *skeleton* tenang — **tidak pernah** berkedip menampilkan kartu masuk.
  - `GUEST`: **satu-satunya** kondisi di mana `showAuthPrompt === true`, dan hanya dirender lewat **satu komponen tunggal `src/components/AuthPrompt.tsx`** (dijaga tes statis di CI).
  - `NOT_CONFIGURED`: pengguna sudah masuk, tetapi backend fitur (mis. Supabase untuk Sosial) belum dikonfigurasi pada build ini — dijelaskan terang tanpa tombol masuk ulang.
  - `OFFLINE`: pengguna sudah masuk dan sedang luring — memakai cache lokal hingga koneksi kembali.
  - `TOKEN_REFRESHING`: sesi sedang disegarkan — tersedia tombol **"Segarkan Sesi Sekarang"**.
  - `PROVIDER_LINK_NEEDED`: pengguna sudah masuk lewat Google/Email dan membuka Impor Spotify Pribadi — tampil tombol 1 ketukan **"Hubungkan Spotify"** (penautan akun, bukan login ulang).
- **Diagnostik Login**: Tersedia di *Pengaturan → Tentang & Bantuan → Diagnostik Lanjutan* menampilkan status `reason` setiap layar bergerbang, provider aktif, dan backend brankas **tanpa pernah mencetak token atau kunci rahasia**.

---

## 2. Empat Jalur di Hub Impor Playlist

Buka tab **Playlist → Impor Playlist** untuk memilih salah satu dari 4 jalur:

### A. Berkas Lokal — CSV / JSON / M3U / TXT (**Direkomendasikan**)
- **100% diproses di perangkat** (`src/services/importers/parsers.ts`) — berkas tidak pernah diunggah ke server.
- **CSV (Gaya Exportify)**:
  - Mendukung UTF-8 BOM, tanda kutip ganda bertingkat (`""`), koma/baris baru di dalam sel kutip, serta auto-deteksi pemisah `,`, `;`, dan Tab (`\t`).
  - Kolom resmi yang dikenali: `Track Name`, `Artist Name(s)`, `Album Name`, `Duration (ms)`, `ISRC`, `Track URI` (beserta alias umum `Title`, `Artist`, `Duration`, dll.).
- **JSON Unduhan Data Spotify (`Playlist1.json`)**:
  - Mendukung struktur resmi *Spotify Download your data* (`playlists[].items[].track.{trackName, artistName, albumName, trackUri}`) maupun objek playlist tunggal.
  - Otomatis melewati episode podcast (`episode`) dan berkas lokal perangkat lain (`localTrack`) dengan laporan peringatan yang jujur.
  - `TODO-VERIFY`: Redaksi tepat menu *Account → Privacy settings → Download your data* di web Spotify dapat berubah sewaktu-waktu; pengguna perlu memeriksa halaman akun Spotify terbaru.
- **M3U / M3U8 & Teks Bebas (`.txt`)**:
  - Membaca `#PLAYLIST:`, `#EXTINF:<detik>,<Artis> - <Judul>`, serta fallback nama berkas.
  - Menerima format `Artis - Judul`, `Judul — Artis`, `1. Artis - Judul`, dan mengabaikan baris kosong serta komentar (`#` / `//`). Mendukung penuh aksara Latin, Jawa, Arab, Jepang, Korea, dan Mandarin.

### B. Tempel Teks
- Tempel daftar lagu langsung di kotak teks (satu baris per lagu), diproses 100% di perangkat.

### C. Tautan Publik (YouTube / Spotify)
- Memakai rute `/api/import-playlist` dengan seluruh pelindung keamanan yang ada (allowlist host, batas redirect, batas ukuran 2 MB, timeout 5 dtk, batas laju).
- **Pelaporan Jujur (I6)**: Pemotongan senyap 15 lagu dihapus. Server melaporkan `fetchedCount`, `totalAvailable`, `truncated`, dan `sourceNote` (mis. *"100 dari 240 lagu terambil..."*) disertai tombol langsung **"Impor lengkap lewat berkas (CSV / JSON)"**.
- **Catatan Kerapuhan Embed (`TODO-VERIFY`)**: Struktur halaman embed publik Spotify (`__NEXT_DATA__`) dan halaman playlist YouTube dapat berubah atau dibatasi sewaktu-waktu oleh penyedia. Bila dibatasi/gagal, jalur **Berkas (CSV/JSON)** adalah jalur utama yang selalu andal.

### D. Spotify Mode Pribadi (Kebijakan Spotify Web API 2026)
- **Kepatuhan API 2026 (`src/services/importers/spotifyApi.ts`)**:
  - Memakai `GET /v1/me/playlists` (berpaginasi `next`) dan `GET /v1/playlists/{id}/items` (endpoint 2026 — **bukan** `/tracks` yang sudah dihapus, dan **bukan** `/users/{id}/playlists`).
  - Scope minimum: `playlist-read-private playlist-read-collaborative`.
  - Token dibaca ketat dari `tokenVault` (`getOAuthToken('spotify')`) — tidak pernah di `localStorage`/`sessionStorage`.
  - Jika pengguna sudah masuk dengan Spotify di Pintu Depan, token langsung dipakai ulang tanpa login ulang.
- **Batas Resmi Kebijakan Spotify 2026 (Dijelaskan Jujur di UI)**:
  - Pada *Development Mode*, **pemilik aplikasi wajib berlangganan Spotify Premium aktif** dan jumlah pengguna uji dibatasi **maksimal 5 akun** terdaftar di Spotify Developer Dashboard.
  - Hanya isi playlist **milik sendiri** atau **playlist kolaborasi** yang dikembalikan oleh Spotify API; playlist publik milik orang lain akan ditandai *"Isi tidak tersedia (bukan milikmu)"*.
  - Galat diklasifikasikan jelas: `NOT_REGISTERED_USER` (HTTP 403), `OWNER_NOT_PREMIUM` (HTTP 403), `QUOTA_EXCEEDED` (HTTP 429 menghormati header `Retry-After`), `TOKEN_EXPIRED` (HTTP 401), dan `NETWORK`.

#### Daftar Periksa Pemilik Aplikasi (Spotify Developer Dashboard — Khusus Mode Pribadi)
1. Buka Spotify Developer Dashboard dengan akun **Spotify Premium** aktif.
2. Tambahkan maksimal 5 akun email penguji pada tab **User Management** (*Development Mode*).
3. Daftarkan Redirect URI yang sesuai (`https://<domain-web>/`, `takt://auth`, `klyx://auth`).
4. Setel `VITE_SPOTIFY_CLIENT_ID` (tanpa Client Secret di klien — memakai PKCE murni).

---

## 3. Pencocokan Malas (Lazy Matching), Layar Tinjau & Anggaran Kuota

- **Tampil Instan (I8)**: Saat impor selesai (termasuk playlist 500 lagu), semua entri langsung disimpan sebagai metadata lokal (`status: 'pending'`) dengan **0 panggilan jaringan**.
- **Resolusi Saat Diputar atau "Siapkan semua"**:
  - Ketuk lagu `pending` → KLYX mencocokkan sumber audionya secara langsung dan memutarnya.
  - Tekan **"Siapkan semua"** → `LazyMatchScheduler` (`src/services/importers/matchScheduler.ts`) mencocokkan secara bertahap dengan:
    - Pencarian **klien dulu** (Piped, Invidious, Audius, Archive) lalu server hanya bila belum mencapai ambang otomatis.
    - **Konkurensi ≤ 3** + jeda antar-permintaan (*pacing*).
    - **Penghormatan QuotaGuard**: bila server mengembalikan batas kuota (HTTP 429), panggilan server berhenti otomatis dan penjadwal melanjutkan memakai sumber klien saja.
    - Kontrol **Jeda / Lanjutkan / Batal**, dengan kemajuan tersimpan di IndexedDB (`klyx_import_match_jobs_v1`) sehingga menutup dan membuka ulang aplikasi melanjutkan dari sisa lagu tanpa mengulang lagu yang sudah cocok.
- **Skor Kemiripan & Ambang (I9)**:
  - Memakai pembersih judul & artis bersama dari `src/services/lyrics/match.ts` + kecocokan durasi + bonus eksak **ISRC**.
  - `≥ 0,85` → **Siap** (otomatis).
  - `0,60 – 0,85` → **Perlu Tinjau** (membuka layar *"Apakah ini lagunya?"* berisi kandidat teratas).
  - `< 0,60` → **Tidak Ditemukan** (menyediakan tombol **Cari Manual**).
- **Deduplikasi & Impor Ulang (I11)**: Mempertahankan urutan asli, menghapus duplikat berbasis normalisasi `judul + artis`, menampilkan label asal dan ringkasan (`X siap · Y perlu tinjau · Z tidak ditemukan`), serta **menggabungkan (merge)** saat playlist yang sama diimpor ulang tanpa menggandakan playlist maupun lagunya.

---

## 4. Keamanan, Hak Cipta & Privasi (I5, I12)

- **Batas Input**: Maksimal **5 MB** per berkas, maksimal **5.000 baris**, maksimal **400 karakter** per sel/baris, pembersihan tag HTML & karakter kontrol, serta parser JSON anti *prototype pollution* (tanpa `eval`, tanpa `dangerouslySetInnerHTML`).
- **Hanya Metadata**: Hub Impor Playlist hanya membaca daftar teks/metadata (judul, artis, album, durasi, ISRC). KLYX **tidak pernah** mengunduh, menyalin, atau menyimpan audio dari Spotify maupun mem-bypass DRM.
- **Privasi Lokal**: Berkas CSV/JSON/M3U/TXT diproses sepenuhnya di perangkat pengguna. Hanya kueri pencarian judul+artis yang dikirim saat mencocokkan lagu.
