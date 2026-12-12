export interface OemBatteryGuide {
  id: 'hyperos' | 'oneui' | 'coloros' | 'funtouchos' | 'xos';
  brand: string;
  osName: string;
  steps: string[];
}

export const OEM_BATTERY_GUIDES: readonly OemBatteryGuide[] = [
  {
    id: 'hyperos',
    brand: 'Xiaomi / Redmi / POCO',
    osName: 'HyperOS',
    steps: [
      'Buka Pengaturan > Aplikasi > Kelola aplikasi > ReFourX.',
      'Aktifkan "Mulai otomatis di latar belakang" (Background Autostart).',
      'Ketuk "Baterai" / "Penghemat baterai" lalu pilih "Tidak ada pembatasan".',
      'Kunci kartu ReFourX di layar Recent Apps (tekan tahan > ikon gembok) agar sistem tidak memutus audio saat layar mati.',
    ],
  },
  {
    id: 'oneui',
    brand: 'Samsung',
    osName: 'OneUI',
    steps: [
      'Buka Pengaturan > Aplikasi > ReFourX > Baterai.',
      'Pilih "Tidak dibatasi" (Unrestricted).',
      'Buka Pengaturan > Perawatan perangkat > Baterai > Batas penggunaan latar belakang, lalu pastikan ReFourX tidak berada di daftar "Aplikasi tidur" maupun "Aplikasi tidur nyenyak".',
      'Tambahkan ReFourX ke daftar "Aplikasi yang tidak pernah tidur otomatis".',
    ],
  },
  {
    id: 'coloros',
    brand: 'OPPO / realme / OnePlus',
    osName: 'ColorOS',
    steps: [
      'Buka Pengaturan > Aplikasi > Manajemen aplikasi > ReFourX.',
      'Masuk ke "Penggunaan baterai" > aktifkan "Izinkan aktivitas latar belakang" dan "Izinkan mulai otomatis".',
      'Buka Pengaturan > Baterai > Pengaturan lainnya > Optimalkan penggunaan baterai > ReFourX > pilih "Jangan optimalkan".',
    ],
  },
  {
    id: 'funtouchos',
    brand: 'vivo / iQOO',
    osName: 'FuntouchOS',
    steps: [
      'Buka Pengaturan > Aplikasi > Lihat semua aplikasi > ReFourX > Baterai.',
      'Pilih "Tidak dibatasi" atau aktifkan "Penggunaan daya latar belakang tinggi".',
      'Buka aplikasi iManager > Pengelolaan aplikasi > Mulai otomatis > aktifkan ReFourX.',
    ],
  },
  {
    id: 'xos',
    brand: 'Infinix / TECNO / itel',
    osName: 'XOS / HiOS',
    steps: [
      'Buka Pengaturan > Baterai / Phone Master > Pengelolaan mulai otomatis > aktifkan ReFourX.',
      'Masuk ke Pengaturan > Aplikasi > ReFourX > Baterai > pilih "Tidak dibatasi".',
    ],
  },
];

export const IOS_SAFARI_BACKGROUND_NOTE =
  'Pada iPhone/iPad (Safari PWA), iOS membatasi eksekusi JavaScript saat layar mati. Transisi lagu otomatis bekerja paling stabil saat aplikasi tetap di latar depan atau menggunakan pemutar native.';
