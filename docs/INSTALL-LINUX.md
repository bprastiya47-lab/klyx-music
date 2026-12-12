# Panduan Instalasi ReFourX Desktop di Linux

ReFourX Desktop mendukung Linux sebagai platform kelas satu (**AppImage**, **`.deb`**, **`.rpm`**, **AUR `PKGBUILD`**, dan **Flatpak**) dengan dukungan **Wayland native**, akselerasi perangkat keras **VA-API**, **PipeWire / PulseAudio**, **MPRIS2 D-Bus**, serta integrasi **Waybar** & system tray.

---

## 1. Menjalankan AppImage (Universal — Semua Distro)

AppImage bekerja langsung di Arch Linux, Manjaro, Ubuntu, Fedora, Debian, EndeavourOS, dan distro Linux lainnya tanpa instalasi sistem:

```bash
chmod +x ReFourX-*.AppImage
./ReFourX-*.AppImage
```

> **Catatan Ubuntu 22.04 / 24.04+:** Jika AppImage membutuhkan FUSE2, pasang paket `libfuse2t64` (atau `libfuse2`), atau jalankan dengan flag `--appimage-extract-and-run`.

---

## 2. Instalasi Paket `.deb` (Ubuntu, Debian, Linux Mint, Pop!_OS)

```bash
sudo apt install ./ReFourX-*-x64.deb
```

Setelah terpasang, ReFourX muncul di launcher aplikasi di kategori **AudioVideo;Audio;Player;** dan juga bisa dijalankan melalui terminal dengan perintah `refourx-music`.

Untuk menghapus:

```bash
sudo apt remove klyx-music
```

---

## 3. Instalasi Paket `.rpm` (Fedora, openSUSE, RHEL/Rocky)

Di **Fedora / RHEL**:

```bash
sudo dnf install ./ReFourX-*-x64.rpm
```

Di **openSUSE**:

```bash
sudo zypper install ./ReFourX-*-x64.rpm
```

---

## 4. Arch Linux (AUR `PKGBUILD`) & Flatpak

Template paket tersedia di folder `packaging/linux/`:

- **Arch / Manjaro / EndeavourOS (`packaging/linux/PKGBUILD`):**
  ```bash
  cd packaging/linux
  makepkg -si
  ```
- **Flatpak (`packaging/linux/id.my.ohternyatapedia.takt.yml`):**
  Sudah menyertakan izin Wayland/X11, PipeWire/PulseAudio, VA-API DRI, `org.freedesktop.secrets`, dan bus MPRIS2 `org.mpris.MediaPlayer2.refourx`.
- **Desktop Entry (`packaging/linux/refourx.desktop`):**
  Kategori standar `AudioVideo;Audio;Player;` beserta aksi klik kanan cepat (*Putar/Jeda*, *Berikutnya*, *Sebelumnya*).

---

## 5. Wayland Native, PipeWire & MPRIS2 (Hyprland, Sway, KDE Plasma, GNOME)

Secara otomatis ReFourX mengaktifkan flag Chromium berikut saat berjalan di Linux:

- `--ozone-platform-hint=auto` — otomatis menggunakan **Wayland native** pada sesi **Hyprland**, **Sway**, **KDE Plasma (Wayland)**, dan **GNOME (Wayland)** tanpa buram XWayland, serta fallback mulus ke X11 pada sesi Xorg.
- `--enable-features=VaapiVideoDecodeLinuxGL,UseOzonePlatform,WebRTCPipeWireCapturer` — mengaktifkan decoding GPU **VA-API** dan kompatibilitas **PipeWire**.
- `--enable-gpu-rasterization` — menurunkan beban CPU dan memperhalus animasi UI.

Jika Anda ingin memaksa sesi X11 secara manual pada konfigurasi driver tertentu:

```bash
./ReFourX-*.AppImage --ozone-platform=x11
```

### Integrasi MPRIS2 & Waybar (Hyprland / Sway)

ReFourX mempublikasikan bus MPRIS2 (`org.mpris.MediaPlayer2.refourx`) dan selalu menulis status JSON ringan ke `~/.cache/refourx/now-playing.json` beserta soket kontrol `~/.cache/refourx/control.sock` sehingga langsung kompatibel dengan **Waybar**, **KDE Plasma Media Widget**, dan lockscreen:

```jsonc
// Contoh modul ~/.config/waybar/config.jsonc
"custom/refourx": {
  "exec": "cat ~/.cache/refourx/now-playing.json",
  "return-type": "json",
  "interval": 2,
  "format": "♪ {}",
  "on-click": "printf 'toggle\n' | nc -U ~/.cache/refourx/control.sock",
  "on-scroll-up": "printf 'next\n' | nc -U ~/.cache/refourx/control.sock",
  "on-scroll-down": "printf 'prev\n' | nc -U ~/.cache/refourx/control.sock"
}
```

```ini
# Contoh keybind ~/.config/hypr/hyprland.conf
bind = , XF86AudioPlay, exec, printf 'toggle\n' | nc -U ~/.cache/refourx/control.sock
bind = , XF86AudioNext, exec, printf 'next\n' | nc -U ~/.cache/refourx/control.sock
bind = , XF86AudioPrev, exec, printf 'prev\n' | nc -U ~/.cache/refourx/control.sock
```

### Tips System Tray

- **GNOME:** aktifkan ekstensi *AppIndicator and KStatusNotifierItem Support*.
- **Hyprland / Sway:** aktifkan modul `tray` di `waybar` agar ikon tray ReFourX tampil saat opsi *Minimize to Tray* aktif.

---

## 6. Build Paket Linux dari Source

```bash
npm ci
npm run electron:build:linux
```

Hasil build (`.AppImage`, `.deb`, `.rpm`) akan tersimpan di direktori output `release-win/`.
