# Dokumentasi TAKT Studio v5 (6.1.0) — Klip 1 Menit, Audio Terpisah, Lockscreen & 3D Coding

> **Catatan Transparansi Referensi**: Tiga berkas video referensi (lockscreen/lirik 4:3, 3D coding 9:16, dan rekaman layar login gagal) tidak terlampir pada sesi pengerjaan ini. Seluruh desain visual Lockscreen dan 3D Coding pada rilis 6.1.0 dibangun mengikuti spesifikasi tertulis `<referensi_lockscreen>` dan `<referensi_3d_coding>` secara ketat, dengan catatan celah dan verifikasi manual tertulis di bawah.

---

## 1. Klip 15d / 30d / 1m & Ekspor Dengan/Tanpa Lagu (R13–R18)

- **Durasi Klip**: Pilihan **15d**, **30d**, dan **1m (60 detik)** dengan clamping otomatis pada lagu berdurasi < 60 detik (`clampClipWindow`) dan ekstraksi lirik tersinkron penuh sepanjang jendela klip (`extractClipLyrics`).
- **Mode Audio Eksplisit**:
  - **Dengan lagu** (`-audio`): Menyertakan trek audio dari pipeline independen `src/services/studioAudioSource.ts`.
  - **Tanpa lagu** (`-silent`): Video murni tanpa trek audio (0 `audioTracks`), siap diisi ulang audio langsung di TikTok/Reels.
  - Preferensi tersimpan secara lokal (`takt_studio_export_audio_mode`), ditambah opsi *Dengarkan audio saat merekam* (default mati).
- **Strategi Pipeline Audio (`studioAudioSource.ts`)**:
  - **Strategi A**: Unduh aliran audio dari URL teresolusi (otomatis melalui `mediaProxyUrl` jika lintas-asal, batas aman 64 MB dengan `AbortController`), dekode via `AudioContext.decodeAudioData`, jadwalkan `AudioBufferSourceNode.start(when, offset, duration)` ke `MediaStreamAudioDestinationNode` + `AnalyserNode`. Jam frame video diikat ke `AudioContext.currentTime`.
  - **Strategi B**: Fallback ke `getAudioCaptureStream()` WebAudio jika Strategi A gagal, dengan verifikasi energi `AnalyserNode` > ambang batas dalam 900 ms.
  - **Strategi C**: Tidak pernah diam-diam mengekspor video bisu saat mode **Dengan lagu** dipilih. Gagal audio menampilkan dialog galat terklasifikasi (`DECODE_UNSUPPORTED`, `FETCH_FAILED`, `TOO_LARGE`, `NATIVE_ENGINE_NO_CAPTURE`, `CORS`, `SILENT_CAPTURE`) dengan tiga tombol: **Lanjut tanpa lagu**, **Coba lagi**, dan **Batal**.
- **Stabilitas Ekspor 60 Detik**:
  - Bitrate adaptif (`selectAdaptiveBitrate`): 14 Mbps (15d), 12 Mbps (30d), 8,5 Mbps (60d), auto-downshift ke 5,5 Mbps di atas 150 MB; timeslice `MediaRecorder` 1 detik.
  - Screen Wake Lock (`navigator.wakeLock.request('screen')`) + peringatan layar jika tidak didukung.
  - Deteksi tab berpindah ke latar belakang (jeda rAF > 1,4 detik) + tombol **Batal** yang membuang seluruh potongan memori sementara.
- **Kesamaan Preview & Ekspor (R18)**: Preview dan ekspor memanggil `buildReelsConfig(...)` dan `renderReelsVideoFrame(canvas, config, elapsedMs)` yang sama persis dengan dimensi kanvas identik (`getVideoCanvasDimensions(videoAspect)`).

---

## 2. Tabel Celah Visual — Template Lockscreen → Split Lyrics (R11, R30)

| Elemen Spesifikasi | Implementasi di `studioVideoEngine.ts` | Status & Catatan |
|---|---|---|
| Rasio **4:3** (`1440×1080`) + 9:16, 1:1, 16:9 | `StudioVideoAspect` & `getVideoCanvasDimensions` | DONE (diuji unit) |
| Fase 1: Wallpaper swirl gelap, jam besar + tanggal, kartu Now Playing frosted + `elapsed/-remaining`, "Notification Center" + kartu WA/custom spring | `drawDarkSwirlWallpaper`, `renderLockscreenSplitLyrics` (layout landscape 4:3/16:9 & portrait 9:16/1:1), `easeOutBack` | DONE; uji visual di perangkat nyata perlu verifikasi manual (`TODO-VERIFY`) |
| Fase 2: Morph halus ke gradien warna dominan sampul dengan jaminan kontras ≥ 4,5:1 | `extractDominantColorRgb` + `ensureContrastColor` (binary-search darkening) | DONE (diuji pada 6 warna sampul ekstrem di `v5Studio.test.ts`) |
| Fase 3: Layout 2 kolom (4:3/16:9), cover art, 2 tombol bulat, progress bar `elapsed/-remaining`, 3 ikon transport, slider volume, lirik Apple Music blur & skala bertahap | `computeLyricVisualStyle`, `formatElapsedRemaining`, badge fallback *"Lirik tidak tersinkron"* | DONE |
| Notifikasi Dynamic Island pill turun dari atas saat Fase 3 | `drawNotificationCard(..., compactPill = true)` | DONE |
| Kustomisasi jam, tanggal, notifikasi, intro timing & `prefers-reduced-motion` | Kontrol pada tab Media `TaktStudioModal.tsx` + flag `reducedMotion` | DONE |

---

## 3. Tabel Celah Visual — Template 3D Coding Lyrics IDE (R12, R30)

| Elemen Spesifikasi | Implementasi di `studioVideoEngine.ts` | Status & Catatan |
|---|---|---|
| 1. Latar gelap + bokeh orbs ungu/pink + partikel + ledakan konfeti saat baris sukses selesai | `drawFloatingCodingParticles` + `confettiBurstProgress` | DONE |
| 2. Jendela VS Code miring 3D perspektif (`rotateY ±12–15°`, traffic lights, tab `*.js` badge kuning + `koplo.css`, breadcrumbs) | Proyeksi irisan perspektif di `renderCodingLyrics3D` | DONE; fidelitas tipografi & bayangan perlu inspeksi visual video ekspor (`TODO-VERIFY`) |
| 3. Font monospace besar (4–7 baris), indikator gutter hijau aktif, palet sintaks pink/hijau/kuning/biru-muda/putih/abu + bloom | `syntaxColor` & `shadowBlur` adaptif | DONE |
| 4. Ketikan per-karakter monoton terikat timestamp lirik, kursor berkedip, kotak sorot pink token aktif, IntelliSense 3 saran + tooltip tipe | `buildCodingTypingSchedule`, `activeTokenBox`, popup IntelliSense + kotak tooltip tipe | DONE (jadwal monoton diuji di `v5Studio.test.ts`) |
| 5. Diagnostik inline berwarna berbasis aturan kata kunci (`error`/`warning`/`success`/`info`/`ping`) | `evaluateLineDiagnostic` & `DEFAULT_CODING_DIAGNOSTIC_RULES` | DONE (diuji untuk 5 severitas) |
| 6. Kamera halus mengikuti kursor + depth-of-field vignette + pulse beat | `ideCamera` exponential damping + gradien DoF atas/bawah + rim glow | DONE |
| 7. Paginasi blok 60 detik dengan indikator elipsis `…` + adaptive preview throttling ≥ 30 FPS | `computeCodingPageWindow` + monitor delta frame rAF `lowPowerPreview` | DONE |
