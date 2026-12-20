import React from 'react';
import { triggerHaptic } from '../../utils/appPreferences';

export const SettingsToggleSwitch: React.FC<{
  checked: boolean;
  onChange: () => void;
  label: string;
}> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => {
      triggerHaptic(6);
      onChange();
    }}
    className={`w-11 h-6 rounded-full p-0.5 transition-colors duration-150 shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C4F135] ${
      checked ? 'bg-[#C4F135]' : 'bg-white/15'
    }`}
  >
    <span
      className={`block w-5 h-5 rounded-full shadow transition-transform duration-150 ${
        checked ? 'translate-x-5 bg-[#0B0F0C]' : 'translate-x-0 bg-[#F4F7F4]'
      }`}
    />
  </button>
);
