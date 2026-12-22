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

interface BroadcastScorebugProps {
  match: Match;
  summary: InningsSummary;
  teamsById: Record<string, Team>;
  overlay: StreamOverlaySettings;
  compact?: boolean;
}

export function ballToneClass(ball: BallEvent): string {
  if (ball.isWicket) return 'bg-[#DC2626] text-white border-[#F87171]/40';
  if (ball.runsOffBat === 6) return 'bg-[#F59E0B] text-[#0A0D12] border-[#FCD34D]/60';
  if (ball.runsOffBat === 4) return 'bg-[#16A34A] text-white border-[#4ADE80]/50';
  if (ball.extraType) return 'bg-[#334155] text-[#FDE68A] border-amber-400/30';
  if (ball.runsOffBat === 0) return 'bg-[#19212E] text-[#94A3B8] border-white/10';
  return 'bg-[#222C3C] text-white border-white/15';
}

export const BroadcastScorebug: React.FC<BroadcastScorebugProps> = ({
  match,
  summary,
  teamsById,
  overlay,
  compact = false,
}) => {
  if (!overlay.showScorebug) return null;

  const battingTeam = teamsById[summary.battingTeamId];
  const bowlingTeam = teamsById[summary.bowlingTeamId];
  const inn = match.innings[summary.inningsIndex];
  const striker = summary.batters.find((b) => b.playerId === inn?.strikerId);
  const nonStriker = summary.batters.find((b) => b.playerId === inn?.nonStrikerId);
  const bowler = summary.bowlers.find((b) => b.playerId === inn?.currentBowlerId);

  const surfaceTheme =
    overlay.lowerThirdTheme === 'pitch'
      ? 'bg-[#071A10]/95 border-[#22C55E]/35'
      : overlay.lowerThirdTheme === 'classic'
        ? 'bg-[#0F172A]/95 border-[#F59E0B]/40'
        : 'bg-[#0A0D12]/94 border-white/15';

  return (
    <div className={`w-full border backdrop-blur-md shadow-2xl overflow-hidden ${surfaceTheme} ${compact ? 'rounded-xl' : 'rounded-2xl'}`}>
      <div className={`flex flex-wrap items-stretch ${compact ? 'text-[11px]' : 'text-xs sm:text-sm'}`}>
        {/* Primary Team & Score Block */}
        <div
          className={`flex items-center gap-3 px-3 sm:px-4 ${compact ? 'py-2' : 'py-2.5'} min-w-[155px] sm:min-w-[195px]`}
          style={{
            background: `linear-gradient(135deg, ${battingTeam?.accentColor ?? '#16A34A'}33, transparent 78%)`,
          }}
        >
          <div className="flex flex-col leading-none">
            <span className="text-[10px] font-semibold tracking-wider text-[#94A3B8]">
              {battingTeam?.shortName ?? 'BAT'} v {bowlingTeam?.shortName ?? 'BWL'}
            </span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className={`font-display font-bold tracking-tight text-white font-mono-num ${compact ? 'text-2xl leading-none' : 'text-3xl leading-none'}`}>
                {summary.totalRuns}/{summary.wickets}
              </span>
              <span className="font-mono-num text-[#CBD5E1] font-semibold">
                {summary.oversDisplay}
              </span>
            </div>
          </div>
        </div>

        {/* Active Batters */}
        <div className={`hidden sm:flex flex-1 flex-col justify-center px-3 border-l border-white/10 ${compact ? 'py-1.5' : 'py-2'} min-w-[160px]`}>
          <div className="flex items-center justify-between gap-2 text-white font-medium">
            <span className="truncate">
              {striker ? `${getShortName(striker.name)}*` : '—'}
            </span>
            <span className="font-mono-num font-bold shrink-0">
              {striker ? `${striker.runs}(${striker.balls})` : '0(0)'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-[#94A3B8]">
            <span className="truncate">
              {nonStriker ? getShortName(nonStriker.name) : '—'}
            </span>
            <span className="font-mono-num shrink-0">
              {nonStriker ? `${nonStriker.runs}(${nonStriker.balls})` : '0(0)'}
            </span>
          </div>
        </div>

        {/* Current Bowler & Run Rate */}
        <div className={`flex flex-1 sm:flex-none flex-col justify-center px-3 border-l border-white/10 ${compact ? 'py-1.5' : 'py-2'} min-w-[135px] sm:min-w-[155px]`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#CBD5E1] font-medium truncate">
              {bowler ? getShortName(bowler.name) : 'Bowler'}
            </span>
            <span className="font-mono-num font-bold text-[#FDE68A] shrink-0">
              {bowler ? `${bowler.wickets}-${bowler.runs}` : '0-0'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#94A3B8] font-mono-num">
            <span>{bowler ? `${bowler.oversDisplay} ov` : '0.0 ov'}</span>
            {overlay.showRunRateBadge && <span>CRR {summary.runRate.toFixed(2)}</span>}
          </div>
        </div>

        {/* Recent Balls */}
        {!compact && (
          <div className="hidden lg:flex items-center gap-1.5 px-3 border-l border-white/10">
            {summary.currentOverBalls.slice(-6).map((b) => (
              <span
                key={b.id}
                className={`w-7 h-7 rounded-md border flex items-center justify-center text-[11px] font-bold font-mono-num shrink-0 ${ballToneClass(b)}`}
              >
                {ballLabel(b)}
              </span>
            ))}
            {summary.currentOverBalls.length === 0 && (
              <span className="text-xs text-[#64748B]">New over</span>
            )}
          </div>
        )}
      </div>

      {/* Bottom Ticker Strip (Target / Partnership / Free Hit) */}
      {overlay.showTicker && (
        <div className="flex items-center justify-between gap-3 px-3 sm:px-4 py-1 bg-black/55 border-t border-white/10 text-[11px] text-[#CBD5E1]">
          <div className="truncate font-medium">
            {summary.freeHitActive ? (
              <span className="text-[#FBBF24] font-bold">FREE HIT NEXT DELIVERY</span>
            ) : summary.target !== undefined ? (
              <span className="font-mono-num">
                Target <strong className="text-white">{summary.target}</strong> · Need{' '}
                <strong className="text-[#4ADE80]">{summary.requiredRuns}</strong> off{' '}
                <strong className="text-white">{summary.remainingBalls}</strong> · RRR{' '}
                <strong className="text-[#FBBF24]">{summary.requiredRunRate?.toFixed(2)}</strong>
              </span>
            ) : (
              <span>
                {match.title} · {match.format === 'CUSTOM' ? `${match.oversPerInnings} ov` : match.format}
              </span>
            )}
          </div>
          {overlay.showPartnershipBar && (
            <div className="shrink-0 font-mono-num text-[#94A3B8] hidden sm:block">
              P&apos;ship <strong className="text-white">{summary.currentPartnership.runs}</strong> ({summary.currentPartnership.balls})
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface BroadcastGraphicOverlayProps {
  graphic: BroadcastGraphicEvent | null;
}

export const BroadcastGraphicOverlay: React.FC<BroadcastGraphicOverlayProps> = ({ graphic }) => {
  if (!graphic) return null;

  const isIntro = graphic.type === 'BATTER_INTRO' || graphic.type === 'BOWLER_INTRO';
  const accentColors = {
    crimson: 'from-[#991B1B] via-[#DC2626] to-[#7F1D1D] border-[#FCA5A5]/60',
    amber: 'from-[#B45309] via-[#F59E0B] to-[#92400E] border-[#FDE68A]/70',
    pitch: 'from-[#14532D] via-[#16A34A] to-[#052E16] border-[#86EFAC]/60',
    slate: 'from-[#1E293B] via-[#334155] to-[#0F172A] border-white/25',
  }[graphic.accent];

  const textTone = graphic.accent === 'amber' ? 'text-[#0A0D12]' : 'text-white';
  const subTone = graphic.accent === 'amber' ? 'text-[#1C1917]' : 'text-white/90';

  if (isIntro) {
    return (
      <div
        key={graphic.id}
        className="pointer-events-none absolute bottom-24 left-3 sm:left-5 z-20 animate-lower-third max-w-[85%]"
      >
        <div className={`rounded-xl bg-gradient-to-r ${accentColors} border px-4 py-2.5 shadow-2xl`}>
          <div className={`text-[10px] font-bold tracking-widest ${subTone}`}>
            {graphic.subline}
          </div>
          <div className={`font-display text-2xl sm:text-3xl font-bold leading-tight ${textTone}`}>
            {graphic.headline}
          </div>
          {graphic.meta && (
            <div className={`text-xs font-mono-num mt-0.5 ${subTone}`}>{graphic.meta}</div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      key={graphic.id}
      className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center p-4"
    >
      <div className={`animate-broadcast-slam rounded-2xl bg-gradient-to-br ${accentColors} border px-7 py-5 shadow-2xl text-center min-w-[210px] max-w-[90%]`}>
        <div className={`font-display text-5xl sm:text-6xl font-bold tracking-tight leading-none ${textTone}`}>
          {graphic.headline}
        </div>
        {graphic.subline && (
          <div className={`mt-1.5 text-sm sm:text-base font-semibold ${subTone}`}>
            {graphic.subline}
          </div>
        )}
        {graphic.meta && (
          <div className={`mt-1 text-xs font-mono-num opacity-90 ${subTone}`}>
            {graphic.meta}
          </div>
        )}
      </div>
    </div>
  );
};
