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
