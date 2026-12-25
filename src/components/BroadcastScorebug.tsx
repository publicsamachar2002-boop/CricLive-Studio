import React from 'react';
import type {
  BallEvent,
  BroadcastGraphicEvent,
  InningsSummary,
  Match,
  StreamOverlaySettings,
  Team,
} from '../shared/types.ts';
import { ballLabel, getShortName } from '../shared/scoringEngine.ts';
import { getScorecardTheme } from '../shared/scorecardThemes.ts';
import { CountryFlag } from './CountryFlag.tsx';

interface BroadcastScorebugProps {
  match: Match;
  summary: InningsSummary;
  teamsById: Record<string, Team>;
  overlay: StreamOverlaySettings;
  compact?: boolean;
}

export function ballToneClass(ball: BallEvent): string {
  if (ball.isWicket) return 'bg-[#DC2626] text-white border-[#FCA5A5]/60';
  if (ball.runsOffBat === 6) return 'bg-[#F59E0B] text-[#0A0D12] border-[#FEF08A]/80';
  if (ball.runsOffBat === 4) return 'bg-[#16A34A] text-white border-[#86EFAC]/70';
  if (ball.extraType) return 'bg-[#334155] text-[#FDE68A] border-amber-400/40';
  if (ball.runsOffBat === 0) return 'bg-[#19212E] text-[#CBD5E1] border-white/15';
  return 'bg-[#253247] text-white border-white/20';
}

export function resolvePowerplayLabel(
  match: Match,
  summary: InningsSummary,
  explicit?: string
): string | null {
  if (explicit === 'OFF') return null;
  if (explicit) return explicit;
  const maxOvers = match.innings[summary.inningsIndex]?.maxOvers ?? match.oversPerInnings;
  const currentOver = Math.floor(summary.legalBalls / 6) + 1;
  if (maxOvers <= 20) {
    const ppEnd = Math.max(2, Math.round(maxOvers * 0.3));
    if (currentOver <= ppEnd) return 'PP';
    if (currentOver >= Math.max(ppEnd + 1, maxOvers - 4)) return 'DEATH';
    return null;
  }
  if (currentOver <= 10) return 'PP1';
  if (currentOver <= 40) return 'PP2';
  return 'PP3';
}

export function resolveThemeId(overlay: StreamOverlaySettings): string {
  if (overlay.scorecardThemeId) return overlay.scorecardThemeId;
  if (overlay.lowerThirdTheme === 'pitch') return 'pitch-emerald';
  if (overlay.lowerThirdTheme === 'classic') return 'star-obsidian';
  return 'hotstar-midnight';
}

export const BroadcastScorebug: React.FC<BroadcastScorebugProps> = ({
  match,
  summary,
  teamsById,
  overlay,
  compact = false,
}) => {
  if (!overlay.showScorebug) return null;

  const theme = getScorecardTheme(resolveThemeId(overlay));
  const size = overlay.scorecardSize ?? (compact ? 'md' : 'lg');

  const battingTeam = teamsById[summary.battingTeamId];
  const bowlingTeam = teamsById[summary.bowlingTeamId];
  const inn = match.innings[summary.inningsIndex];
  const striker = summary.batters.find((b) => b.playerId === inn?.strikerId);
  const nonStriker = summary.batters.find((b) => b.playerId === inn?.nonStrikerId);
  const bowler = summary.bowlers.find((b) => b.playerId === inn?.currentBowlerId);
  const maxOvers = inn?.maxOvers ?? match.oversPerInnings;
  const phase = resolvePowerplayLabel(match, summary, overlay.powerplayLabel);
  const projected =
    summary.legalBalls > 0 ? Math.round(summary.runRate * maxOvers) : null;

  // Extra-bold, big, crystal-clear JioHotstar-style typography scaling
  const scoreSizeClass =
    size === 'xl'
      ? 'text-[3.4rem] sm:text-[4.25rem]'
      : size === 'lg'
        ? 'text-[2.85rem] sm:text-[3.6rem]'
        : compact
          ? 'text-[2.35rem] sm:text-[2.6rem]'
          : 'text-[2.5rem] sm:text-[3.1rem]';

  const oversSizeClass =
    size === 'xl'
      ? 'text-xl sm:text-2xl'
      : size === 'lg'
        ? 'text-lg sm:text-xl'
        : 'text-sm sm:text-base';

  const playerSizeClass =
    size === 'xl'
      ? 'text-base sm:text-lg'
      : size === 'lg'
        ? 'text-sm sm:text-base'
        : 'text-xs sm:text-sm';

  const ballBoxClass =
    size === 'xl'
      ? 'w-10 h-10 text-base'
      : size === 'lg'
        ? 'w-9 h-9 text-sm'
        : 'w-8 h-8 text-xs';

  const scoreKey = `${summary.totalRuns}-${summary.wickets}`;

  return (
    <div
      className={`w-full border-2 backdrop-blur-md shadow-[0_14px_44px_rgba(0,0,0,0.85)] overflow-hidden transition-all duration-300 ${compact ? 'rounded-xl' : 'rounded-2xl'}`}
      style={{
        background: `linear-gradient(95deg, ${theme.bgPrimary} 0%, ${theme.bgSecondary} 58%, ${theme.bgPrimary} 100%)`,
        borderColor: theme.borderColor,
      }}
    >
      {/* Top Broadcast Accent Rule with Animated Shimmer Beam */}
      <div className="relative h-[5px] w-full overflow-hidden" style={{ backgroundColor: theme.accent }}>
        <div
          className="absolute inset-y-0 w-1/3 animate-broadcast-shimmer pointer-events-none"
          style={{
            background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.85), transparent)',
          }}
        />
      </div>

      <div className="flex flex-wrap items-stretch">
        {/* Left Wing: Giant Extra-Bold Team + Score + Overs */}
        <div
          className={`flex items-center gap-3 px-3.5 sm:px-5 ${compact ? 'py-2' : 'py-2.5'} min-w-[195px] sm:min-w-[260px]`}
          style={{
            background: `linear-gradient(135deg, ${theme.accent}44, rgba(0,0,0,0.18) 80%)`,
          }}
        >
          <div
            className="w-2 self-stretch rounded-full shrink-0 shadow"
            style={{ backgroundColor: battingTeam?.accentColor ?? theme.accent }}
          />
          <div className="leading-none">
            <div className="flex items-center gap-1.5 flex-wrap">
              <CountryFlag team={battingTeam} size="sm" />
              <span
                className="font-display text-xl sm:text-2xl font-black tracking-wide score-text-crisp"
                style={{ color: theme.scoreText }}
              >
                {battingTeam?.shortName ?? 'BAT'}
              </span>
              <span
                className="inline-flex items-center gap-1 text-xs sm:text-sm font-extrabold score-text-crisp"
                style={{ color: theme.metaText }}
              >
                <span>vs</span>
                <CountryFlag team={bowlingTeam} size="xs" />
                <span>{bowlingTeam?.shortName ?? 'BWL'}</span>
              </span>
              {phase && (
                <span
                  className="px-2 py-0.5 rounded text-[11px] font-black tracking-wider shadow"
                  style={{ backgroundColor: theme.badgeBg, color: theme.badgeText }}
                >
                  {phase}
                </span>
              )}
            </div>
            <div className="mt-1 flex items-baseline gap-2.5">
              <span
                key={scoreKey}
                className={`animate-score-pop font-display font-black tracking-tight leading-none font-mono-num score-text-crisp ${scoreSizeClass}`}
                style={{ color: theme.scoreText }}
              >
                {summary.totalRuns}/{summary.wickets}
              </span>
              <span
                className={`font-mono-num font-extrabold leading-none score-text-crisp ${oversSizeClass}`}
                style={{ color: theme.accent }}
              >
                ({summary.oversDisplay})
              </span>
            </div>
          </div>
        </div>

        {/* Center-Left: Big Extra-Bold Active Batters */}
        <div
          className={`hidden sm:flex flex-1 flex-col justify-center gap-1.5 px-4 border-l-2 ${compact ? 'py-1.5' : 'py-2'} min-w-[205px]`}
          style={{ borderColor: `${theme.borderColor}BB` }}
        >
          <div className={`flex items-center justify-between gap-2 font-extrabold score-text-crisp ${playerSizeClass}`} style={{ color: theme.scoreText }}>
            <span className="truncate">
              <span style={{ color: theme.accent }} className="mr-1.5">▸</span>
              {striker ? getShortName(striker.name) : '—'}
            </span>
            <span className="font-mono-num font-black shrink-0">
              {striker ? `${striker.runs}` : '0'}
              <span className="opacity-85 font-bold text-[0.84em] ml-0.5">
                ({striker ? striker.balls : 0})
              </span>
            </span>
          </div>
          <div className={`flex items-center justify-between gap-2 font-bold score-text-crisp ${playerSizeClass}`} style={{ color: theme.metaText }}>
            <span className="truncate pl-4">
              {nonStriker ? getShortName(nonStriker.name) : '—'}
            </span>
            <span className="font-mono-num font-extrabold shrink-0">
              {nonStriker ? `${nonStriker.runs}` : '0'}
              <span className="opacity-85 font-bold text-[0.84em] ml-0.5">
                ({nonStriker ? nonStriker.balls : 0})
              </span>
            </span>
          </div>
        </div>

        {/* Center-Right: Current Bowler & Run Rate */}
        <div
          className={`flex flex-1 sm:flex-none flex-col justify-center gap-1.5 px-3.5 sm:px-4 border-l-2 ${compact ? 'py-1.5' : 'py-2'} min-w-[160px] sm:min-w-[200px]`}
          style={{ borderColor: `${theme.borderColor}BB` }}
        >
          <div className={`flex items-center justify-between gap-2 font-extrabold score-text-crisp ${playerSizeClass}`} style={{ color: theme.scoreText }}>
            <span className="truncate">
              {bowler ? getShortName(bowler.name) : 'Bowler'}
            </span>
            <span className="font-mono-num font-black shrink-0" style={{ color: theme.accent }}>
              {bowler ? `${bowler.wickets}-${bowler.runs}` : '0-0'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-xs sm:text-sm font-mono-num font-extrabold score-text-crisp" style={{ color: theme.metaText }}>
            <span>{bowler ? `${bowler.oversDisplay} ov` : '0.0 ov'}</span>
            {overlay.showRunRateBadge && (
              <span>CRR {summary.runRate.toFixed(2)}</span>
            )}
          </div>
        </div>

        {/* Right Wing: Animated This Over Ball Strip */}
        {!compact && (
          <div
            className="hidden lg:flex items-center gap-2 px-4 border-l-2"
            style={{ borderColor: `${theme.borderColor}BB` }}
          >
            {summary.currentOverBalls.slice(-6).map((b) => (
              <span
                key={b.id}
                className={`${ballBoxClass} animate-ball-pop rounded-lg border-2 flex items-center justify-center font-black font-mono-num shrink-0 shadow-md ${ballToneClass(b)}`}
              >
                {ballLabel(b)}
              </span>
            ))}
            {summary.currentOverBalls.length === 0 && (
              <span className="text-xs sm:text-sm font-extrabold tracking-wide score-text-crisp" style={{ color: theme.metaText }}>
                NEW OVER
              </span>
            )}
          </div>
        )}
      </div>

      {/* Bottom Broadcast Ribbon (Free Hit / Target / Projected / Partnership) */}
      {overlay.showTicker && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-3.5 sm:px-5 py-2 border-t-2 text-xs sm:text-sm font-extrabold tracking-wide score-text-crisp"
          style={{
            backgroundColor: theme.stripBg,
            color: theme.stripText,
            borderColor: `${theme.borderColor}BB`,
          }}
        >
          <div className="truncate flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#EF4444] animate-live-pulse shrink-0" />
            {summary.freeHitActive ? (
              <span className="text-[#FBBF24] font-black tracking-wider">
                FREE HIT · NEXT DELIVERY
              </span>
            ) : summary.target !== undefined ? (
              <span className="font-mono-num">
                TARGET {summary.target} · NEED {summary.requiredRuns} OFF {summary.remainingBalls} · RRR{' '}
                {summary.requiredRunRate?.toFixed(2)}
              </span>
            ) : (
              <span className="font-mono-num">
                {match.title}
                {projected !== null ? ` · PROJ ${projected}` : ''}
              </span>
            )}
          </div>
          {overlay.showPartnershipBar && (
            <div className="shrink-0 font-mono-num font-black">
              P&apos;SHIP {summary.currentPartnership.runs} ({summary.currentPartnership.balls})
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface BroadcastGraphicOverlayProps {
  graphic: BroadcastGraphicEvent | null;
  imageUrl?: string | null;
}

export const BroadcastGraphicOverlay: React.FC<BroadcastGraphicOverlayProps> = ({
  graphic,
  imageUrl = null,
}) => {
  if (!graphic) return null;

  const isIntro = graphic.type === 'BATTER_INTRO' || graphic.type === 'BOWLER_INTRO';
  const isSix = graphic.type === 'SIX';
  const isFour = graphic.type === 'FOUR';
  const isWicket = graphic.type === 'WICKET' || graphic.type === 'HAT_TRICK';
  const isMilestone =
    graphic.type === 'FIFTY' ||
    graphic.type === 'CENTURY' ||
    graphic.type === 'MILESTONE';

  const accentColors = {
    crimson: 'from-[#991B1B] via-[#DC2626] to-[#450A0A] border-[#FCA5A5]/80',
    amber: 'from-[#D97706] via-[#F59E0B] to-[#92400E] border-[#FEF08A]/90',
    pitch: 'from-[#14532D] via-[#16A34A] to-[#052E16] border-[#86EFAC]/85',
    slate: 'from-[#1E293B] via-[#334155] to-[#0F172A] border-white/30',
  }[graphic.accent];

  const textTone = graphic.accent === 'amber' ? 'text-[#0A0D12]' : 'text-white';
  const subTone = graphic.accent === 'amber' ? 'text-[#1C1917]' : 'text-white/90';

  if (isIntro) {
    return (
      <div
        key={graphic.id}
        className="pointer-events-none absolute bottom-24 sm:bottom-28 left-3 sm:left-6 z-20 animate-lower-third max-w-[90%]"
      >
        <div
          className={`rounded-2xl bg-gradient-to-r ${accentColors} border-2 p-2.5 sm:px-4 sm:py-3 shadow-2xl flex items-center gap-3`}
        >
          {imageUrl && (
            <img
              src={imageUrl}
              alt={graphic.headline}
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border-2 border-white/40 shadow-lg shrink-0"
            />
          )}
          <div className="min-w-0 pr-2">
            <div className={`text-[10px] sm:text-xs font-extrabold tracking-widest uppercase ${subTone}`}>
              {graphic.subline}
            </div>
            <div className={`font-display text-2xl sm:text-4xl font-black leading-tight truncate ${textTone}`}>
              {graphic.headline}
            </div>
            {graphic.meta && (
              <div className={`text-xs sm:text-sm font-mono-num font-bold mt-0.5 ${subTone}`}>
                {graphic.meta}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const washColor = isSix
    ? 'radial-gradient(circle, rgba(251,191,36,0.65) 0%, rgba(245,158,11,0.28) 45%, transparent 78%)'
    : isFour
      ? 'radial-gradient(circle, rgba(34,197,94,0.58) 0%, rgba(22,163,74,0.22) 48%, transparent 78%)'
      : isWicket
        ? 'radial-gradient(circle, rgba(239,68,68,0.65) 0%, rgba(185,28,28,0.28) 45%, transparent 78%)'
        : isMilestone
          ? 'radial-gradient(circle, rgba(250,204,21,0.62) 0%, rgba(202,138,4,0.25) 48%, transparent 78%)'
          : 'none';

  return (
    <div
      key={graphic.id}
      className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center p-4 overflow-hidden"
    >
      {/* Full-frame dramatic color wash flash on big moments */}
      {(isSix || isFour || isWicket || isMilestone) && (
        <>
          <div
            className="absolute inset-0 animate-flash-wash"
            style={{ background: washColor }}
          />
          <div
            className="absolute w-72 h-72 sm:w-96 sm:h-96 rounded-full border-4 animate-six-burst"
            style={{
              borderColor: isWicket ? '#FCA5A5' : isFour ? '#86EFAC' : '#FEF08A',
            }}
          />
        </>
      )}

      {/* Main Broadcast Celebration Card (with optional custom uploaded image!) */}
      <div
        className={`relative animate-broadcast-slam rounded-3xl bg-gradient-to-br ${accentColors} border-2 ${
          imageUrl ? 'p-3 sm:p-4 flex items-center gap-4 sm:gap-5 text-left max-w-[92%]' : 'px-8 sm:px-12 py-5 sm:py-7 text-center min-w-[240px] max-w-[92%]'
        } shadow-[0_24px_60px_rgba(0,0,0,0.75)]`}
      >
        {imageUrl && (
          <img
            src={imageUrl}
            alt={graphic.headline}
            className="w-24 h-24 sm:w-36 sm:h-36 rounded-2xl object-cover border-2 border-white/50 shadow-xl shrink-0"
          />
        )}
        <div className={imageUrl ? 'pr-2 sm:pr-4' : ''}>
          {(isSix || isFour) && !imageUrl && (
            <div
              className={`font-display text-7xl sm:text-8xl font-bold leading-none mb-1 drop-shadow ${textTone}`}
            >
              {isSix ? '6' : '4'}
            </div>
          )}
          <div
            className={`font-display ${
              isSix || isFour ? 'text-4xl sm:text-5xl' : 'text-4xl sm:text-6xl'
            } font-black tracking-tight leading-none ${textTone}`}
          >
            {graphic.headline}
          </div>
          {graphic.subline && (
            <div className={`mt-1.5 text-sm sm:text-lg font-extrabold ${subTone}`}>
              {graphic.subline}
            </div>
          )}
          {graphic.meta && (
            <div className={`mt-1 text-xs sm:text-sm font-mono-num font-bold opacity-95 ${subTone}`}>
              {graphic.meta}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
