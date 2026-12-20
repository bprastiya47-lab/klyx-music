import React from 'react';
import { Film } from 'lucide-react';
import {
  CAM_NATURAL_FILM_FILTERS,
  type CamNaturalFilmFilter,
} from '../../services/cam/camProControls';
import { triggerHaptic } from '../../utils/appPreferences';

export interface CamFilterPickerProps {
  activeFilmFilterId: string;
  onSelectFilmFilter: (filter: CamNaturalFilmFilter) => void;
}

/**
 * 6 curated natural film color filters for ReFourX Cam Pro.
 * Clean editorial palette — zero neon/gimmick filters.
 */
export const CamFilterPicker: React.FC<CamFilterPickerProps> = ({
  activeFilmFilterId,
  onSelectFilmFilter,
}) => {
  return (
    <div className="rounded-2xl bg-[#121713] border border-white/[0.08] p-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold text-white/85 inline-flex items-center gap-1.5">
          <Film className="w-3.5 h-3.5 text-[#C4F135]" />
          Filter Warna Film Alami (6)
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
        {CAM_NATURAL_FILM_FILTERS.map((filter) => {
          const active = activeFilmFilterId === filter.id;
          return (
            <button
              key={filter.id}
              type="button"
              onClick={() => {
                triggerHaptic(5);
                onSelectFilmFilter(filter);
              }}
              className={`px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                active
                  ? 'border-[#C4F135]/70 bg-[#C4F135]/14 text-white'
                  : 'border-white/10 bg-white/[0.03] text-white/75 hover:border-white/25'
              }`}
            >
              <div className="text-[11px] font-semibold truncate">{filter.label}</div>
              <div className="text-[9.5px] text-white/45 truncate">{filter.subtitle}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
