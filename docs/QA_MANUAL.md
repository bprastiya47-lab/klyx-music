# Checklist Uji QA Manual Rilis ReFourX v13.0.0

Lingkungan CI tidak memiliki perangkat fisik Android, iPhone, maupun desktop GUI interaktif. Jalankan daftar periksa ringkas berikut sebelum mempublikasikan tag rilis `v13.0.0`.

## 1. Android APK — Uji Baterai 1 Jam & Asisten Suara Layar Mati "Hai X"
1. **Upgrade Bersih (`id.my.ohternyatapedia.takt`)**: Pasang APK v13 di atas versi sebelumnya; pastikan playlist, pin pustaka, dan sesi login tetap utuh serta `allowBackup=false`.
2. **Uji Baterai & Putar Latar 1 Jam**: Putar daftar lagu penuh dengan layar mati selama **60 menit** pada jaringan Wi-Fi/seluler; catat konsumsi baterai, pastikan tidak ada *ANR*, tidak terputus OEM agresif (Xiaomi/Samsung/Oppo/Vivo), dan kontrol notifikasi monokrom (`ic_stat_takt`) responsif.
3. **Asisten Suara "Hai X" Saat Layar Mati**: Aktifkan opsi layar mati di Pengaturan, kunci layar perangkat, ucapkan *"Hai X, kecilkan volume lalu putar lagu santai"* — verifikasi perintah berantai diproses, koreksi fonetik bekerja, dan audio kembali lancar tanpa memutus sesi.
4. **Floating Dynamic Island Overlay & Booster**: Uji izin overlay sistem, pemutaran lagu offline di Mode Pesawat, cabut/pasang headset Bluetooth, serta Volume Booster `LoudnessEnhancer` (+12 dB) dengan konfirmasi >200%.

## 2. Windows Desktop (EXE / Portable ZIP — Tanpa Node.js)
5. **Instalasi & Migrasi Data**: Pasang `ReFourX-Setup-13.0.x.exe` pada PC bersih; pastikan jendela terbuka tanpa peringatan firewall publik (`127.0.0.1`), ikon 6-ukuran `build/icon.ico` tajam, dan data profil lama di `%APPDATA%\TAKT` terbaca otomatis.
6. **SMTC, System Tray & Auto-Updater**: Uji tombol media keyboard (Play/Pause/Next/Prev), tutup jendela ke System Tray (musik tetap berjalan), uji menu klik-kanan tray, dan pastikan `ELECTRON_RUN_AS_NODE=1` ditolak oleh Electron Fuses.
7. **Discord RPC & Scrobbling**: Aktifkan Discord Rich Presence (opt-in) serta antrean offline Last.fm/ListenBrainz di *Pengaturan → Tentang → Lanjutan*.

## 3. Linux First-Class (AppImage / DEB / RPM — Wayland & X11)
8. **Wayland & X11 Native**: Jalankan ReFourX di sesi Wayland (GNOME/KDE/Hyprland/Sway) dan X11; verifikasi render tajam tanpa glitch frame dan akselerasi GPU stabil.
9. **MPRIS2 D-Bus & Waybar JSON**: Jalankan `playerctl status` / `playerctl metadata` serta cek keluaran modul Waybar JSON; pastikan judul, artis, status putar, dan perintah `playerctl next/play-pause` sinkron real-time.
10. **System Tray & Integrasi Desktop**: Verifikasi ikon AppIndicator/SNI muncul di panel, berkas `.desktop` muncul di menu aplikasi kategori `AudioVideo;Audio;Player;`, dan skema deep-link `refourx://` bekerja.

## 4. Web / PWA, iOS & Fitur Inti v13
11. **iPhone Safari PWA & WidgetKit**: Tambahkan `https://refourx.vercel.app` ke Layar Utama iOS; uji pemutaran sumber langsung, catatan jujur YouTube IFrame, serta WidgetKit pada build native iOS.
12. **Layar Sedang Diputar, Panel Lirik Desktop & Studio/Cam**: Uji panel lirik samping kanan di desktop, lembar akor, preset **Aesthetic Video with Lyric** dari video lokal, **Multi-Song Poster**, dan 12 filter ReFourX Cam (pastikan kamera mati saat modal ditutup).
13. **Performa 5.000+ Lagu, Fokus & Transparansi**: Uji gulir pustaka besar (60fps, CLS=0), sematkan hingga 6 favorit, buka tab **Pekan Ini** + unduh kartu 9:16, jalankan **Smart Study Pomodoro (25/50m)**, ganti bahasa **Indonesia ↔ English**, buka `/?demo=1` dan `/status`, uji tombol **Lapor Bug / Masukan** (cek nol token/email), serta verifikasi kartu **Ikuti & Subscribe** (YouTube/TikTok/Instagram) & ekosistem **OHTERNYATA** di tab Tentang.
14. **Keamanan Loopback**: Jalankan `npm run security:smoke` dan pastikan seluruh cek lulus.
