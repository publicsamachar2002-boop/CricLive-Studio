import React, { useMemo, useState } from 'react';
import { Check, Palette, Search } from 'lucide-react';
import {
  SCORECARD_THEMES,
  THEME_CATEGORIES,
  getScorecardTheme,
  type ThemeCategory,
} from '../shared/scorecardThemes.ts';
import type { ScorecardSize } from '../shared/types.ts';

interface ScorecardThemePickerProps {
  selectedThemeId?: string;
  selectedSize?: ScorecardSize;
  powerplayLabel?: string;
  onSelectTheme: (themeId: string) => void;
  onSelectSize?: (size: ScorecardSize) => void;
  onSelectPowerplay?: (label: string) => void;
  compact?: boolean;
}

const POWERPLAY_OPTIONS = [
  { value: '', label: 'Auto' },
  { value: 'PP1', label: 'PP1' },
  { value: 'PP2', label: 'PP2' },
  { value: 'PP3', label: 'PP3' },
  { value: 'DEATH', label: 'DEATH' },
  { value: 'OFF', label: 'OFF' },
];

export const ScorecardThemePicker: React.FC<ScorecardThemePickerProps> = ({
  selectedThemeId,
  selectedSize = 'lg',
  powerplayLabel = '',
  onSelectTheme,
  onSelectSize,
  onSelectPowerplay,
  compact = false,
}) => {
  const [category, setCategory] = useState<ThemeCategory>('all');
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(!compact);

  const activeTheme = getScorecardTheme(selectedThemeId);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SCORECARD_THEMES.filter((t) => {
      const catOk = category === 'all' || t.category === category;
      const qOk = !q || t.name.toLowerCase().includes(q) || t.category.includes(q);
      return catOk && qOk;
    });
  }, [category, query]);

  return (
    <div className="space-y-3">
      {/* Header + Quick Size & Powerplay Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-white">
          <Palette className="w-4 h-4 text-[#F5B742]" />
          <span>Scorecard Colors ({SCORECARD_THEMES.length})</span>
          <span
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#CBD5E1]"
          >
            <span
              className="w-2.5 h-2.5 rounded-full inline-block border border-white/30"
              style={{ backgroundColor: activeTheme.accent }}
            />
            {activeTheme.name}
          </span>
        </div>

        {compact && (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="px-2.5 py-1 rounded-lg bg-[#19212E] border border-white/12 text-[11px] font-bold text-[#FDE68A] cursor-pointer"
          >
            {showAll ? 'Hide Grid' : `View All ${SCORECARD_THEMES.length}`}
          </button>
        )}
      </div>

      {/* Letter Size + Powerplay Strip */}
      {(onSelectSize || onSelectPowerplay) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {onSelectSize && (
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0A0D12] border border-white/10">
              <span className="text-[10px] font-semibold text-[#8E9AAF] px-1.5">Size</span>
              {([
                ['md', 'Normal'],
                ['lg', 'Large'],
                ['xl', 'XL TV'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSelectSize(key)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                    selectedSize === key
                      ? 'bg-[#F5B742] text-[#0A0D12]'
                      : 'text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {onSelectPowerplay && (
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0A0D12] border border-white/10 overflow-x-auto">
              <span className="text-[10px] font-semibold text-[#8E9AAF] px-1.5 shrink-0">Phase</span>
              {POWERPLAY_OPTIONS.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => onSelectPowerplay(opt.value)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                    powerplayLabel === opt.value
                      ? 'bg-[#16A34A] text-white'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Horizontal Fast Swatch Strip (always accessible with 1 tap) */}
      {!showAll && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {SCORECARD_THEMES.map((theme) => {
            const active = theme.id === activeTheme.id;
            return (
              <button
                key={theme.id}
                type="button"
                title={theme.name}
                onClick={() => onSelectTheme(theme.id)}
                className={`shrink-0 rounded-xl px-2.5 py-1.5 border flex items-center gap-2 cursor-pointer transition-transform active:scale-95 ${
                  active
                    ? 'border-[#F5B742] ring-1 ring-[#F5B742]/70'
                    : 'border-white/12 hover:border-white/30'
                }`}
                style={{
                  background: `linear-gradient(135deg, ${theme.bgPrimary}, ${theme.bgSecondary})`,
                }}
              >
                <span
                  className="w-3.5 h-3.5 rounded-full border border-white/30 shrink-0"
                  style={{ backgroundColor: theme.accent }}
                />
                <span
                  className="text-[11px] font-bold whitespace-nowrap"
                  style={{ color: theme.scoreText }}
                >
                  {theme.name}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Full Searchable 50-Theme Gallery Grid */}
      {showAll && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search 50 colors (e.g. Blue, Gold, Red)..."
                className="w-full rounded-xl bg-[#0A0D12] border border-white/12 pl-8 pr-3 py-2 text-xs text-white placeholder-[#64748B] focus:outline-none focus:border-[#F5B742]"
              />
            </div>
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {THEME_CATEGORIES.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setCategory(c.key)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer border ${
                    category === c.key
                      ? 'bg-white text-[#0A0D12] border-white'
                      : 'bg-[#19212E] text-[#CBD5E1] border-white/10 hover:text-white'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 max-h-[260px] overflow-y-auto pr-1">
            {filtered.map((theme, idx) => {
              const active = theme.id === activeTheme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => onSelectTheme(theme.id)}
                  className={`relative rounded-xl border p-2 text-left cursor-pointer transition-transform active:scale-95 overflow-hidden ${
                    active ? 'ring-2 ring-[#F5B742]' : 'hover:border-white/40'
                  }`}
                  style={{
                    background: `linear-gradient(135deg, ${theme.bgPrimary}, ${theme.bgSecondary})`,
                    borderColor: active ? '#F5B742' : theme.borderColor,
                  }}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className="text-[10px] font-bold font-mono-num px-1.5 py-0.5 rounded"
                      style={{ backgroundColor: theme.accent, color: theme.accentText }}
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    {active && <Check className="w-3.5 h-3.5 text-[#F5B742] shrink-0" />}
                  </div>
                  <div
                    className="mt-1.5 font-display text-lg font-bold leading-none font-mono-num"
                    style={{ color: theme.scoreText }}
                  >
                    142/3
                  </div>
                  <div
                    className="mt-1 text-[10px] font-semibold truncate"
                    style={{ color: theme.metaText }}
                  >
                    {theme.name}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
