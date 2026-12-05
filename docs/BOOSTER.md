# KLYX Volume Booster (100% – 400%)

Dokumen ini menjelaskan arsitektur, batas keamanan, dan dukungan lintas platform fitur **Volume Booster** di KLYX v7.0.

## 1. Arsitektur Lintas Platform

| Platform | Mesin Audio | Mekanisme Penguatan | Proteksi Distorsi / Kliping |
| --- | --- | --- | --- |
| **Web & Electron Desktop** | `HTMLAudioElement` + Web Audio API | `MediaElementSource → (EQ 10-band & DSP) → GainNode (1.0x–4.0x) → DynamicsCompressorNode → AnalyserNode → destination` | `DynamicsCompressorNode` (`threshold: -3 dB`, `knee: 0`, `ratio: 20:1`, `attack: 3 ms`, `release: 100 ms`), ramp 150 ms (`linearRampToValueAtTime`) |
| **Android APK (Native)** | Media3 ExoPlayer (`TaktPlaybackService`) | `android.media.audiofx.LoudnessEnhancer` pada `audioSessionId` ExoPlayer | Konversi `gain_dB = 20 * log10(percent / 100)`, `mB = round(gain_dB * 100)`, dibatasi ketat maks **+12 dB (1200 mB)**; re-attach saat `onAudioSessionIdChanged`, rilis di `onDestroy()` |
| **Sumber YouTube IFrame** | `youtube-nocookie.com` iframe | **Tidak didukung** (batasan keamanan lintas-asal browser mencegah Web Audio mengakses audio iframe pihak ketiga) | Slider dinonaktifkan dengan penjelasan jelas + tombol **"Putar sumber yang bisa di-boost"** |

## 2. Pengamanan Pendengaran & Perangkat Keras

1. **Reset otomatis ke 100%** saat aplikasi dibuka kembali (kecuali pengguna secara sadar menyalakan opsi *"Ingat level saat aplikasi dibuka"* — bawaan **MATI**).
2. **Konfirmasi tahan tombol** untuk level di atas **200%** (sekali per sesi) untuk mencegah lonjakan volume tak disengaja pada earphone/headset.
3. **Limiter selalu aktif** di belakang `GainNode` pada Web/Electron sehingga sinyal puncak tertahan di -3 dBFS dan tidak memicu kliping keras.
4. **Ramp halus 150 ms** di setiap perubahan gain agar tidak muncul bunyi "klik/pop".
5. **Simpan per lagu (opsional)**: pengguna bisa menyimpan level booster khusus untuk rekaman pelan di IndexedDB lokal (`takt-boost-store`).

## 3. Catatan Perangkat Android

- Pada sebagian kecil perangkat Android OEM yang tidak menyediakan efek HAL `LoudnessEnhancer`, pemutar mengembalikan kode galat terklasifikasi `BOOST_UNSUPPORTED` dan menampilkan pesan ramah tanpa merusak pemutaran.
- Pengujian fisik di perangkat Android diperlukan untuk memverifikasi perilaku hardware `LoudnessEnhancer` (lihat `docs/QA_MANUAL.md`).
