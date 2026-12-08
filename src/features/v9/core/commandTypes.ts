import type React from 'react';
import {
  Activity,
  Car,
  Disc3,
  FileText,
  Film,
  Flame,
  Gamepad2,
  Headphones,
  MessageCircle,
  Mic,
  Music2,
  Palette,
  Radio,
  Settings,
  Sliders,
  Sparkles,
  User,
  Volume2,
} from 'lucide-react';

export interface CommandAction {
  id: string;
  label: string;
  subtitle: string;
  category: 'Pemutar & Audio' | 'Studio & Lirik' | 'Sosial & Lingkar' | 'Pengaturan';
  shortcut?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

export const TAKT_HUB_ICONS = {
  Activity,
  Sliders,
  Sparkles,
  Music2,
  Headphones,
  Car,
  MessageCircle,
  Flame,
  Gamepad2,
  Mic,
  Radio,
  Disc3,
  Palette,
  Volume2,
  User,
  Settings,
  Film,
  FileText,
};
