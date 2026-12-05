# Rencana Uji QA Manual TAKT v4 (3.0.0) — 44 Langkah

Lingkungan CI/agen tidak memiliki perangkat fisik Android, iPhone, atau desktop GUI interaktif. Gunakan daftar periksa berikut sebelum menandai rilis stabil.

## A. Android APK (Perangkat Fisik — 12 Langkah)
1. Instal APK rilis tertanda tangan di atas versi lama (`id.my.ohternyatapedia.takt`) — pastikan pembaruan berhasil tanpa kehilangan playlist.
2. Buka aplikasi dan biarkan berjalan 2 menit — pastikan tidak ada crash atau ANR.
3. Putar lagu penuh, matikan layar selama ≥ 10 menit — pastikan audio tetap mengalir lancar tanpa putus.
4. Uji kontrol notifikasi & layar kunci (Play/Pause/Next/Prev) — pastikan tombol responsif dan durasi/seekbar bergerak akurat.
5. Tolak izin notifikasi (`POST_NOTIFICATIONS`) di Android 13+ — pastikan musik tetap berputar normal di latar belakang.
6. Cabut/pasang headset kabel & Bluetooth — pastikan audio jeda saat headset dicabut (audio becoming noisy).
7. Terima panggilan telepon masuk lalu akhiri — pastikan audio fokus jeda saat telepon dan lanjut/tenang setelah selesai.
8. Uji pada OEM agresif (Xiaomi/Samsung/Oppo/Vivo): ikuti panduan baterai di Pengaturan dan verifikasi putar layar mati.
9. Simpan 1 lagu ke Offline Deck, aktifkan Mode Pesawat, putar ulang — pastikan lagu berputar 100% offline.
10. Verifikasi tombol `Back` saat musik berputar meminimalkan aplikasi ke latar belakang (tidak mematikan lagu).
11. Uji TAKT Listen di APK dengan izin mikrofon diberikan dan saat ditolak — pastikan tidak crash dan jalur lirik LRCLIB tetap bekerja.
12. Jalankan `adb shell dumpsys package id.my.ohternyatapedia.takt | grep allowBackup` — pastikan `allowBackup=false`.

## B. Windows Desktop EXE / Portable ZIP (Mesin Bersih Tanpa Node.js — 10 Langkah)
13. Salin `TAKT-Setup-3.0.x.exe` atau `.zip` ke PC Windows bersih tanpa Node.js/Git.
14. Klik ganda installer / `TAKT.exe` — pastikan jendela terbuka mulus tanpa dialog error server lokal.
15. Verifikasi tidak ada peringatan firewall jaringan publik (server lokal hanya bind `127.0.0.1`).
16. Putar lagu dan tekan tombol media fisik keyboard (Play/Pause/Next/Prev) — pastikan Windows SMTC merespons.
17. Tutup jendela utama — pastikan aplikasi masuk ke System Tray dan musik tetap berputar.
18. Klik kanan ikon tray → Uji Putar/Jeda, Lagu Berikutnya, Buka TAKT, dan Keluar.
19. Verifikasi Electron Fuses aktif: jalankan `ELECTRON_RUN_AS_NODE=1 TAKT.exe -e "console.log(1)"` — HARUS gagal/mengabaikan flag Node.
20. Uji `TAKT.exe --smoke-test` — harus keluar dengan kode `0`.
21. Uji TAKT Listen di Windows (rekam suara + ketik penggalan lirik) — pastikan panel diagnostik tampil jujur.
22. Verifikasi logo baru Spectrum-T tampil tajam di taskbar (16px/24px), title bar, dan tray.

## C. iPhone Web App / PWA Safari (6 Langkah)
23. Buka URL produksi TAKT di Safari iPhone → Tambahkan ke Layar Utama (Add to Home Screen).
24. Putar lagu dari sumber legal penuh (Audius/Jamendo/Archive) — pastikan berputar penuh dan tetap hidup saat layar mati.
25. Putar lagu yang jatuh ke YouTube IFrame — pastikan pemutar TERLIHAT (tidak tersembunyi) dengan status "Menunggu ketukan".
26. Diamkan 35 detik pada status "Menunggu ketukan" — pastikan TIDAK terjadi timeout 30 detik.
27. Ketuk pemutar YouTube — pastikan pemutaran dimulai dan catatan "Di iPhone, YouTube hanya berputar saat layar menyala" tampil sekali lalu bisa ditutup.
28. Uji TAKT Listen di iPhone Safari — pastikan dialog izin `getUserMedia` jelas dan pencarian lirik bekerja.

## D. Browser Desktop & Desain (6 Langkah)
29. Uji tata letak pada lebar layar 360px, 768px, 1280px, dan 1920px — pastikan tidak ada elemen bertumpuk atau scroll horizontal.
30. Ganti 4 mode tema (Hangat, AMOLED, Kontras Tinggi, Terang) + opsi Kurangi Silau — pastikan kontras teks ≥ 4.5:1.
31. Aktifkan `prefers-reduced-motion: reduce` di OS — pastikan `SpectrumBars` menjadi siluet statis tenang.
32. Uji navigasi keyboard (Tab, Enter, Space) dan screen reader (`aria-label` tombol ikon).
33. Uji Editor Antrean: seret/pindah urutan, hapus banyak, dedupe, acak sisa, Undo/Redo, pulihkan dari riwayat.
34. Uji Wrapped Lokal: putar 1 lagu ≥ 30 dtk, buka Wrapped, ekspor data, lalu uji tombol Hapus data dengar.

## E. Lingkar P2P, Mode Anak & Cadangan Terenkripsi (5 Langkah)
35. Ekspor cadangan terenkripsi dengan sandi ≥ 8 karakter, lalu coba impor dengan sandi salah (harus ditolak) dan sandi benar (berhasil).
36. Buat ruang Lingkar di 2 perangkat berbeda — verifikasi kode ruang berentropi tinggi dan uji Dengar Bareng + Kirim Lagu.
37. Uji Mode Anak: buat PIN 4–6 angka, aktifkan batas waktu harian dan filter konten — verifikasi lagu berlabel *Explicit* diblokir.
38. Coba matikan Mode Anak dengan PIN salah — harus ditolak; masukkan PIN benar — terbuka.
39. Uji mode *async* Blend / Kirim Lagu saat jaringan seluler memblokir WebRTC langsung.

## F. Skenario Uji Serangan Keamanan Lokal (Loopback — 5 Langkah)
40. Jalankan `npm run security:smoke` — semua 7 pemeriksaan asap harus PASS.
41. Akses `/api/media-proxy?url=https://rr1---sn-test.googlevideo.com/videoplayback` tanpa token `t` — harus ditolak `401`.
42. Akses `/api/media-proxy` dengan token `t` dimodifikasi atau `exp` kedaluwarsa — harus ditolak `403`.
43. Kirim permintaan ke server desktop lokal dengan header `Host: evil.example` — harus ditolak `403`.
44. Kirim 8 permintaan berturut-turut ke `/api/health/sources?fresh=1` dengan `X-Real-IP` berbeda-beda di luar Vercel — harus terkena `429` pada permintaan ke-7.

---

## G. Uji Manual TAKT v5 (6.1.0) — Login Semua Device, Studio 60d, & Resolusi Lagu DJ (16 Langkah)

### G.1 Login Semua Device & Sesi Sosial Permanen (R1–R10)
45. **Android APK (Cold Start Deep Link)**: Login Google & Spotify melalui Custom Tabs; paksa tutup aplikasi di tengah alur OAuth lalu selesaikan di browser — pastikan redirect `takt://auth` membangunkan APK (`getLaunchUrl`), PKCE persisten sukses, dan tidak muncul `"No API key found in request"`.
46. **Android APK (Sesi Permanen & TAKT Sosial)**: Setelah masuk, tutup penuh aplikasi (*force swipe*) dan restart perangkat → buka kembali TAKT dan tab **TAKT Sosial** — harus tampil *skeleton* singkat lalu langsung masuk ke akun yang sama tanpa layar login ulang.
47. **Android APK (Brankas Keystore)**: Buka **Pengaturan → Diagnostik Login** — pastikan brankas tercatat `android-keystore` dan tidak ada token OAuth di `localStorage`.
48. **Windows Electron (Protokol `takt://auth` + Single Instance)**: Login Google & Spotify; pastikan browser mengembalikan fokus ke jendela TAKT yang sudah terbuka (bukan membuka dua jendela), tombol **Tempel URL callback manual** berfungsi bila protokol OS terblokir, lalu restart `TAKT.exe` dan verifikasi sesi tetap aktif (`electron-safe-storage`).
49. **iPhone PWA / Safari Standalone**: Tambahkan TAKT ke Layar Utama, uji **Masuk Email (Kode OTP 6 Digit)** langsung di dalam PWA tanpa meninggalkan aplikasi. Tutup PWA dan buka kembali setelah >1 jam / keesokan hari — sesi tetap aktif dari IndexedDB WebCrypto (`web-idb-crypto`).
50. **Keluar (Sign Out) & Refresh Token Revoked**: Klik **Keluar** — pastikan seluruh brankas lokal bersih, tab Sosial kembali ke status keluar, dan tidak ada data sesi tersisa di `localStorage` / `IndexedDB`.

### G.2 TAKT Studio — Klip 60 Detik, Audio Independen, Lockscreen & 3D Coding (R11–R19)
51. **Ekspor Dengan Lagu vs Tanpa Lagu (15d / 30d / 1m)**: Pilih klip **1m (60 detik)** dan aktifkan mode **Dengan lagu** → ekspor video dan putar berkas `.webm`/`.mp4` hasil di pemutar eksternal (VLC/Photos) — pastikan audio lagu hadir sinkron sepanjang 60 detik (bukan bisu) dan nama berkas sesuai. Ulangi dengan **Tanpa lagu** — pastikan video 100% hening dan mulus.
52. **Uji Fallback Audio Strategi C (Safari / Sumber CORS Terblokir)**: Uji ekspor **Dengan lagu** pada lagu YouTube IFrame atau Safari yang tidak mengizinkan `decodeAudioData` — pastikan muncul dialog pilihan eksplisit (**Ekspor Tanpa Lagu** / **Unduh dulu ke Offline Deck** / **Batal**), BUKAN diam-diam mengekspor video bisu.
53. **Stabilitas Ekspor 60 Detik & Tombol Batal**: Mulai ekspor 60 detik pada perangkat seluler/laptop, pastikan Wake Lock aktif (layar tidak meredup), indikator progres/estimasi ukuran tampil, dan tombol **Batal** menghentikan perekaman dengan bersih tanpa kebocoran audio.
54. **Template Lockscreen (4:3, 9:16, 16:9, 1:1)**: Bandingkan pratinjau dan hasil ekspor Lockscreen 4:3 — periksa wallpaper swirl gelap, gradien sampul kontras WCAG ≥ 4.5:1, jam & tanggal kustom, Dynamic Island pill, transisi lirik bergaya Apple Music (baris aktif terang/tajam, baris lain kabur/kecil), dan mode *Kurangi Gerakan*. *(Bandingkan langsung dengan video referensi 4:3 Anda karena berkas video tidak ikut terlampir di sesi agen).*
55. **Template 3D Coding IDE (9:16)**: Bandingkan pratinjau dan hasil ekspor 3D Coding 9:16 — periksa seluruh 7 elemen (latar IDE gelap, nomor baris, pengetikan karakter-demi-karakter, kotak pink token aktif, popup IntelliSense + tooltip tipe, diagnostik kata kunci, bokeh + ledakan confetti pada baris sukses, serta paginasi `…` untuk klip 60 detik). *(Bandingkan langsung dengan video referensi 9:16 Anda).*
56. **Keselarasan Pratinjau vs Ekspor**: Pastikan rasio aspek, potongan lirik, warna latar, dan posisi elemen antara pratinjau kanvas dan berkas ekspor 100% identik di keempat rasio (`9:16`, `4:3`, `16:9`, `1:1`).

### G.3 Resolusi Lagu DJ / Remix / TikTok & Diagnostik Lagu (R20–R24)
57. **Uji Live `"DJ I Will Be Fine"`**: Cari `"dj i will be fine"` di TAKT pada koneksi jaringan live → putar hasil — pastikan lagu DJ pendek (15–44 dtk) maupun versi full dapat ditemukan dan diputar otomatis lewat multi-kandidat tanpa tersaring ambang 45 detik lama.
58. **Uji Tombol "Putar versi lain"**: Saat memutar atau saat satu versi gagal, ketuk **"Putar versi lain"** berkali-kali — pastikan tidak pernah mengulang ID yang sudah gagal di sesi tersebut.
59. **Uji Modal "Diagnostik Lagu"**: Simulasikan sumber gagal (mis. mode offline / ID dihapus) → pastikan muncul tombol **"Detail"** yang membuka modal **Diagnostik Lagu** dengan daftar kandidat, alasan per sumber, tombol **Salin**, dan tanpa token/kunci rahasia.
60. **Uji CLI Korpus & Diagnostik**: Jalankan `node scripts/diagnose-track.mjs "dj i will be fine"` dan `npm run test:corpus` di mesin dengan akses internet — verifikasi keterputaran korpus 124 kueri (termasuk 22 kueri `dj-remix-tiktok`) ≥ 95%.

---

## H. Uji Manual TAKT v5.1 (6.2.0) — Lirik Untuk Semua Lagu di TAKT Studio (7 Langkah)

61. **Lagu dengan LRCLIB Tersinkron**: Buka Studio pada lagu pop umum (mis. *Komang — Raim Laode*) → pastikan label dock menampilkan **`LRCLIB · tersinkron`** (dan tidak muncul di video ekspor) serta lirik mengikuti bagian klip yang dipilih (`startSec–endSec`).
62. **Lagu Tanpa LRCLIB tetapi Punya Caption YouTube**: Pilih video musik/cover yang tidak ada di LRCLIB tetapi memiliki subtitle YouTube → pastikan Studio mengambil caption dan memberi label **`Caption YouTube`** (manual) atau **`Caption YouTube (otomatis)`** tanpa tag HTML atau `[Music]`.
63. **Lagu Daerah / DJ Tanpa Keduanya → Transkripsi Whisper → Editor → Ekspor**: Pilih lagu daerah/remix tanpa LRCLIB & tanpa caption → verifikasi tampil **3 tombol** (**Transkripsi otomatis** · **Tempel lirik** · **Ketuk-sinkron**) → klik **Transkripsi otomatis** → pastikan dialog persetujuan unduh model (ukuran + Wi-Fi) muncul terlebih dahulu → setelah selesai, periksa peringatan *"Transkripsi otomatis — perkiraan"*, rapikan 1–2 baris di Editor, simpan, lalu ekspor video dan verifikasi lirik di video sinkron pada jendela klip terpilih.
64. **Tempel Lirik + Selaraskan Otomatis (DP)**: Tempel teks lirik lagu pada tab **Tempel lirik** → klik **Selaraskan Otomatis (DP)** → pastikan setiap baris mendapatkan timestamp monoton dan baris yang kurang cocok diberi penanda untuk diperiksa.
65. **Ketuk-Sinkron (Tanpa Model)**: Pada tab **Ketuk-sinkron**, uji tombol **Putar Klip**, **Kecepatan 0,75×**, **Mundur 3 dtk**, **Ulang baris**, dan tombol besar **Baris berikutnya** → pastikan hasil tersimpan sebagai **`Manual`**.
66. **Editor LRC, Impor/Ekspor `.lrc`, Prioritas Cache & Reset**: Uji geser global ±0,1 dtk, pisah/gabung baris, Undo/Redo, ekspor `.lrc`, lalu impor kembali `.lrc`. Tutup dan buka ulang Studio — pastikan suntingan pengguna menang atas sumber otomatis; klik **Reset ke sumber** dan pastikan kembali ke sumber otomatis.
67. **Pengaturan Cache & Ukur Ketersediaan Live**: Uji tombol **Hapus Model Transkripsi (Whisper)** di Pengaturan, periksa catatan hak cipta lirik di layar Tentang, lalu jalankan `node scripts/test-lyrics-coverage.mjs` di jaringan live dan catat hasil nyatanya ke `docs/LYRICS.md`.

---

## I. Uji Manual KLYX v6 (7.0.0) — Merek & Intro, Pintu Depan, Volume Booster, & KLYX Cam (16 Langkah)

### I.1 Merek KLYX, Pembaruan Pengguna Lama & Intro 3 Mode (K2–K12)
68. **Pembaruan Tanpa Kehilangan Data (Android & Windows)**: Instal KLYX 7.0.0 di atas TAKT 6.x — pastikan paket Android (`id.my.ohternyatapedia.takt`) dan installer Windows (`nsis.guid` + folder `%APPDATA%\TAKT`) menimpa versi lama dengan mulus serta mempertahankan playlist, riwayat dengar, preferensi, dan sesi login.
69. **Logo & Ikon Lintas OS**: Periksa ikon KLYX baru pada Home Screen Android (termasuk *themed icon* Android 13+ monokrom), notifikasi pemutar (`ic_stat_takt`), taskbar Windows 16px/24px/48px (`build/icon.ico`), PWA iPhone, serta tab browser — tajam dan tidak pecah.
70. **Intro 3 Mode & Nol Kedipan Putih**: Buka KLYX pertama kali pada 7.0.0 — pastikan latar gelap `#0B0F0C` tampil langsung tanpa kedipan putih, mode **Penuh** (~3,0 dtk) berputar mulus dan senyap default, ketukan setelah >0,4 dtk langsung melompati intro, buka ulang aplikasi → mode **Singkat** (~1,2 dtk), ubah ke **Mati** di Pengaturan → langsung masuk tanpa intro, dan uji `prefers-reduced-motion: reduce` → fade statis 0,6 dtk.
71. **Dual Scheme OAuth (`takt://auth` & `klyx://auth`)**: Uji login Google/Spotify di Android APK & Windows Electron (default `takt://auth`) dan uji tautan uji `klyx://auth?test=1` — pastikan keduanya membuka KLYX tanpa galat.

### I.2 Pintu Depan & Mode Tamu (K13–K18)
72. **Pintu Depan Pertama Kali & Aksesibilitas**: Bersihkan data aplikasi → buka KLYX — pastikan muncul **Layar Pintu Depan** bergaya Spotify dengan tombol Google, Spotify, Email OTP 6 digit, dan tombol sejajar **Lanjut tanpa akun (Tamu)**. Uji lebar 320px (tanpa terpotong), navigasi keyboard (`Tab`/`Enter`), target sentuh ≥ 44px, serta tombol **Back** hardware Android di Pintu Depan (harus keluar aplikasi).
73. **Mode Tamu Penuh & Tanpa Modal Berulang**: Pilih **Lanjut tanpa akun (Tamu)** → pastikan pemutar, pencarian, offline, EQ, Volume Booster, Studio, dan KLYX Cam berfungsi penuh; buka tab **Sosial** → pastikan hanya tampil kartu ajakan masuk kontekstual yang tenang (bukan modal pop-up berulang); tutup dan buka ulang aplikasi → langsung masuk ke pemutar (tidak kembali ke Pintu Depan).
74. **Pemulihan Sesi Tanpa Kedipan (`restoring`)**: Setelah login, tutup penuh aplikasi dan buka kembali — pastikan tampil *skeleton* singkat lalu langsung masuk akun tanpa berkedip ke Pintu Depan.
75. **Cadangan Opt-In Tamu → Akun & Keluar**: Buat 1 playlist lokal di Mode Tamu → masuk akun lewat Pengaturan/Sosial → pastikan dialog cadangan opt-in muncul **1 kali** dengan pilihan default **"Nanti saja"** (tidak mengunggah otomatis). Lalu klik **Keluar** di Pengaturan → pastikan kembali ke Pintu Depan dengan brankas sesi bersih.

### I.3 Volume Booster 100–400% (K19–K23)
76. **Booster Web / Windows Electron & Limiter**: Putar lagu dari sumber Audio/Proxy (Audius/Jamendo/Archive/Offline) → buka **Booster** dari pemutar → geser 100% → 150% → 200% — pastikan transisi suara mulus (ramp 150 ms, tanpa bunyi *klik*) dan lencana **Limiter aktif** menyala pada puncak audio tanpa distorsi pecah.
77. **Gerbang Keselamatan >200% & Reset Startup**: Geser slider melewati 200% (mis. 300%) — pastikan muncul panel **Tahan tombol untuk konfirmasi** (1× per sesi). Tutup dan buka ulang aplikasi — pastikan level otomatis reset ke **100%** kecuali opsi *Ingat level boost* diaktifkan. Uji pula toggle **Simpan per lagu** dan berpindah ke lagu lain.
78. **Android Native `LoudnessEnhancer` (`TODO-VERIFY` OEM)**: Putar lagu di APK Android → naikkan Booster hingga 250%–400% → pastikan suara bertambah kencang (dibatasi aman +12 dB = 1200 mB), tetap konsisten saat berpindah lagu (`audioSessionId`), dan catat perilaku *limiter* OEM (Samsung/Xiaomi/Oppo) di atas +6 dB.
79. **YouTube IFrame Jujur**: Putar lagu yang jatuh ke pemutar YouTube IFrame → buka **Booster** — pastikan kontrol nonaktif dengan penjelasan jujur dan tombol **"Putar sumber yang bisa di-boost"** langsung mencari/memutar sumber audio yang dapat di-boost.

### I.4 KLYX Cam — Kamera HD + 12 Filter Lirik Mengambang (K24–K33)
80. **Izin Kamera, Kualitas Nyata & Penghentian Trek**: Buka **KLYX Cam** → verifikasi teks alasan izin → setujui kamera — pastikan label kualitas menampilkan resolusi & fps NYATA dari `track.getSettings()` (bukan label palsu "HD"), uji balik kamera depan/belakang, grid 3×3, dan lampu kilat (jika didukung perangkat). Pindah ke tab/aplikasi lain atau tutup KLYX Cam → pastikan lampu indikator kamera OS langsung mati.
81. **12 Filter Lirik & Pelacakan Wajah Lokal Opsional**: Uji seluruh 12 filter (*Melayang*, *Orbit*, *Neon*, *Gelembung*, *Karaoke Pantul*, *Glitch RGB*, *Tulisan Tangan*, *Kaca*, *Bayangan Panjang*, *Hujan Huruf*, *Dekat Mulut*, *Sorot Satu Kata*) pada lagu berlirik panjang (mis. Jawa/Sunda) — pastikan teks berada dalam area aman 6%, maksimal 3 baris, terbaca jelas, dan *Dekat Mulut* memberi alasan jelas jika pelacakan wajah belum aktif/tersedia.
82. **Rekam & Ekspor 15d / 30d / 60d (Dengan & Tanpa Lagu)**: Rekam klip 15 detik **Dengan lagu** (mikrofon mati default) → unduh berkas dan putar di pemutar eksternal (VLC/Galeri) — pastikan audio lagu hadir sinkron, pratinjau identik dengan hasil ekspor, dan lencana asal lirik tidak ikut terbakar ke video. Ulangi dengan **Tanpa lagu** dan dengan **Mikrofon aktif**.
83. **iPhone PWA Standalone (`TODO-VERIFY`)**: Buka KLYX Cam di iPhone Safari PWA (`Add to Home Screen`) — uji dialog izin `getUserMedia`, perekaman `MediaRecorder` (`video/mp4` / `video/webm`), dan fallback Strategi C bila audio lagu tidak bisa didekode di Safari.

---

## J. Uji Manual Satu Pintu Satu Sesi & Hub Impor Playlist (I1–I22, 10 Langkah)

84. **Masuk di Pintu Depan → Nol Kartu Login di Dalam Aplikasi (I15, I16)**: Masuk lewat Google, Spotify, atau Email OTP di Pintu Depan → buka tab **Sosial**, **Pengaturan → Akun**, dan **Playlist → Impor Playlist → Spotify**. Pastikan **tidak ada satu pun** kartu/tombol *"Masuk dengan Google/Spotify/Email"* yang muncul ulang.
85. **Restart Aplikasi Saat `restoring` (I17)**: Dalam kondisi sudah masuk, tutup penuh aplikasi lalu buka kembali (uji juga pada koneksi lambat / luring) — pastikan tampil *skeleton* "Memulihkan sesi tersimpan..." dan **tidak pernah** berkedip menampilkan kartu masuk.
86. **Mode Tamu vs `NOT_CONFIGURED` / `OFFLINE` (I18, I19)**: Masuk sebagai Tamu → buka **Sosial** dan **Impor Spotify** → pastikan muncul kartu `AuthPrompt` yang konsisten. Pada build tanpa konfigurasi Supabase, pastikan tampil alasan jelas *"belum dikonfigurasi"* (bukan tombol masuk yang rusak). Saat sudah masuk lalu mematikan jaringan, pastikan tab Sosial menjelaskan status **Offline** dan tetap memakai cache tanpa menyuruh login lagi.
87. **Penautan Spotify 1 Ketukan & Diagnostik Login (I20, I22)**: Masuk dengan Google/Email → buka **Impor Playlist → Spotify (Mode Pribadi)** → pastikan tampil tombol **"Hubungkan Spotify"** (penautan akun, bukan keluar/login ulang). Buka *Pengaturan → Tentang → Diagnostik Lanjutan → Diagnostik Login* → verifikasi alasan keputusan (`reason`) tampil untuk keempat fitur (`social`, `sync`, `spotifyImport`, `settingsAccount`) tanpa ada token atau kunci yang tercetak.
88. **Impor Berkas CSV Exportify & JSON `Playlist1.json` (I1–I5)**: Buka **Playlist → Impor Playlist → Berkas** → unggah berkas `.csv` dari Exportify (termasuk judul berkoma/kutip) dan berkas `Playlist1.json` dari *Spotify Download your data* (yang berisi podcast/local track). Pastikan impor selesai seketika, episode podcast dilewati dengan peringatan jujur, dan berkas >5 MB ditolak dengan pesan jelas.
89. **Impor Tempel Teks & M3U8 Unicode (I4, I5)**: Uji tab **Tempel Teks** dengan daftar beraneka aksara (Latin, Jawa, Arab, Jepang) + baris komentar `#` + tag `<script>` — pastikan tag HTML terbuang bersih dan urutan lagu terjaga.
90. **Impor Tautan Publik Jujur (I6)**: Uji tab **Tautan Publik** dengan URL playlist Spotify publik (>100 lagu) dan playlist YouTube publik — pastikan muncul laporan jujur `"N dari M lagu terambil"` dan tombol **"Impor lengkap lewat berkas (CSV / JSON)"** bila terpotong.
91. **Spotify Mode Pribadi 2026 (I7 — `TODO-VERIFY` Live Akun)**: Dengan akun uji terdaftar (maks. 5 pengguna, pemilik Premium), muat daftar playlist → pastikan playlist orang lain ditandai *"Isi tidak tersedia (bukan milikmu)"*, sedangkan playlist milik sendiri berhasil diimpor melalui `/playlists/{id}/items`. Uji akun non-terdaftar → pastikan muncul penjelasan batas 5 pengguna Development Mode.
92. **Pencocokan Malas 500 Lagu, Tinjau & Cari Manual (I8, I9, I10)**: Impor berkas CSV 500 lagu → pastikan daftar langsung tampil instan tanpa menunggu jaringan. Ketuk 1 lagu `pending` → cocokkan & putar langsung. Tekan **"Siapkan semua"** → uji tombol **Jeda**, **Lanjutkan**, dan **Batal**; tutup & buka ulang aplikasi → pastikan tidak mengulang lagu yang sudah cocok. Uji tombol **Tinjau** (*"Apakah ini lagunya?"*) dan **Cari Manual**.
93. **Impor Ulang Tanpa Duplikat & Catatan Privasi (I11, I12)**: Impor ulang berkas CSV yang sama (dengan 1–2 lagu baru) → pastikan playlist lama diperbarui/digabung tanpa menggandakan playlist maupun lagu yang sudah ada, label asal & ringkasan (`X siap · Y perlu tinjau · Z tidak ditemukan`) akurat, serta catatan hak cipta/privasi tampil di footer Hub Impor dan *Pengaturan → Tentang*.

