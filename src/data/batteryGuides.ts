export interface OemBatteryGuide {
  brand: string;
  osName: string;
  steps: string[];
}

export const OEM_BATTERY_GUIDES: readonly OemBatteryGuide[] = [
  {
    brand: 'Xiaomi / Redmi / POCO',
    osName: 'HyperOS / MIUI',
    steps: [
      'Buka Pengaturan > Aplikasi > Kelola aplikasi > TAKT.',
      'Aktifkan "Mulai otomatis di latar belakang" (Autostart).',
      'Ketuk "Penghemat baterai" lalu pilih "Tidak ada pembatasan".',
      'Opsional: kunci kartu TAKT di layar Recent Apps (tekan tahan > ikon gembok).',
    ],
  },
  {
    brand: 'OPPO / realme',
    osName: 'ColorOS / realme UI',
    steps: [
      'Buka Pengaturan > Aplikasi > Manajemen aplikasi > TAKT.',
      'Masuk ke "Penggunaan baterai" > aktifkan "Izinkan aktivitas latar belakang" dan "Izinkan mulai otomatis".',
      'Di Pengaturan > Baterai > Pengaturan lanjutan, pastikan TAKT tidak masuk daftar optimasi otomatis.',
    ],
  },
  {
    brand: 'vivo / iQOO',
    osName: 'Funtouch OS',
    steps: [
      'Buka Pengaturan > Aplikasi > TAKT > Baterai.',
      'Pilih "Penggunaan daya latar belakang tinggi" atau "Tidak dibatasi".',
      'Di iManager > Manajemen aplikasi > Mulai otomatis, aktifkan TAKT.',
    ],
  },
  {
    brand: 'Samsung',
    osName: 'One UI',
    steps: [
      'Buka Pengaturan > Aplikasi > TAKT > Baterai.',
      'Pilih "Tidak dibatasi" (Unrestricted).',
      'Pastikan TAKT tidak berada di Pengaturan > Perawatan perangkat > Baterai > Batas penggunaan latar belakang > Aplikasi tidur.',
    ],
  },
  {
    brand: 'Infinix / TECNO / itel',
    osName: 'XOS / HiOS',
    steps: [
      'Buka Pengaturan > Baterai / Phone Master > Pengelolaan mulai otomatis > aktifkan TAKT.',
      'Masuk ke Pengaturan > Aplikasi > TAKT > Baterai > pilih "Tidak dibatasi".',
    ],
  },
];

export const IOS_SAFARI_BACKGROUND_NOTE =
  'Pada iPhone/iPad (Safari PWA), iOS membatasi eksekusi JavaScript saat layar mati. Transisi lagu otomatis bekerja paling stabil saat aplikasi tetap di latar depan atau menggunakan pemutar native.';
