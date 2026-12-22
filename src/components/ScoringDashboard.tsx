import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Bookmark,
  Edit3,
  Pencil,
  RotateCcw,
  Undo2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  BallEvent,
  ExtraType,
  InningsSummary,
  Match,
  Player,
  Team,
  WicketType,
} from '../shared/types.ts';
import {
  ballLabel,
  computeInningsSummary,
  getPlayerName,
  getShortName,
} from '../shared/scoringEngine.ts';
import { ballToneClass } from './BroadcastScorebug.tsx';
import { AnalyticsCharts } from './AnalyticsCharts.tsx';

interface ScoringDashboardProps {
  match: Match;
  summary: InningsSummary;
  teamsById: Record<string, Team>;
  onRecordBall: (payload: {
    runsOffBat: number;
    extras?: number;
    extraType?: ExtraType;
    isWicket?: boolean;
    wicketType?: WicketType;
    dismissedPlayerId?: string;
    fielderName?: string;
    nextBatterId?: string;
  }) => Promise<void>;
  onUndo: () => Promise<void>;
  onAction: (action: string, data?: Record<string, unknown>) => Promise<void>;
  onEditBall: (ballId: string, patch: Partial<BallEvent>) => Promise<void>;
  onSavePlayer: (
    teamId: string,
    payload: { playerId?: string; name: string; role?: Player['role'] }
  ) => Promise<Player | null>;
  onMarkHighlight: () => Promise<void>;
  onOpenCamera: () => void;
  busy: boolean;
}

const WICKET_TYPES: WicketType[] = [
  'Bowled',
  'Caught',
  'LBW',
  'Run Out',
  'Stumped',
  'Hit Wicket',
];

export const ScoringDashboard: React.FC<ScoringDashboardProps> = ({
  match,
  summary,
  teamsById,
  onRecordBall,
  onUndo,
  onAction,
  onEditBall,
  onSavePlayer,
  onMarkHighlight,
  onOpenCamera,
  busy,
}) => {
  const [subTab, setSubTab] = useState<'keypad' | 'scorecard' | 'log' | 'charts'>('keypad');
  const [selectedExtra, setSelectedExtra] = useState<ExtraType | null>(null);
  const [showWicketSheet, setShowWicketSheet] = useState(false);
  const [showBowlerSheet, setShowBowlerSheet] = useState(false);
  const [showBatterSheet, setShowBatterSheet] = useState<'striker' | 'nonStriker' | null>(null);
  const [editingBall, setEditingBall] = useState<BallEvent | null>(null);

  // Wicket modal state
  const [wicketType, setWicketType] = useState<WicketType>('Caught');
  const [dismissedId, setDismissedId] = useState<string>('');
  const [fielderName, setFielderName] = useState('');
  const [nextBatterId, setNextBatterId] = useState('');
  const [wicketRuns, setWicketRuns] = useState(0);

  // Edit ball modal state
  const [editRuns, setEditRuns] = useState(0);
  const [editExtraType, setEditExtraType] = useState<ExtraType | ''>('');
  const [editIsWicket, setEditIsWicket] = useState(false);
  const [editCommentary, setEditCommentary] = useState('');
  const [editBatterId, setEditBatterId] = useState('');
  const [editBowlerId, setEditBowlerId] = useState('');

  // Quick inline Add / Rename player state
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newWicketBatterName, setNewWicketBatterName] = useState('');
  const [renamingPlayer, setRenamingPlayer] = useState<{ teamId: string; playerId: string; name: string } | null>(null);

  // Edit match info modal state (rename title, venue, overs anytime by typing)
  const [showMatchEdit, setShowMatchEdit] = useState(false);
  const [editMatchTitle, setEditMatchTitle] = useState('');
  const [editMatchVenue, setEditMatchVenue] = useState('');
  const [editMatchOvers, setEditMatchOvers] = useState(match.oversPerInnings);

  const battingTeam = teamsById[summary.battingTeamId];
  const bowlingTeam = teamsById[summary.bowlingTeamId];
  const inn = match.innings[summary.inningsIndex];

  const striker = summary.batters.find((b) => b.playerId === inn?.strikerId);
  const nonStriker = summary.batters.find((b) => b.playerId === inn?.nonStrikerId);
  const currentBowler = summary.bowlers.find((b) => b.playerId === inn?.currentBowlerId);

  const dismissedIds = useMemo(
    () => new Set(summary.batters.filter((b) => b.isOut).map((b) => b.playerId)),
    [summary.batters]
  );

  const availableNextBatters = useMemo(
    () =>
      (battingTeam?.players ?? []).filter(
        (p) =>
          !dismissedIds.has(p.id) &&
          p.id !== inn?.strikerId &&
          p.id !== inn?.nonStrikerId
      ),
    [battingTeam, dismissedIds, inn]
  );

  const allInningsSummaries = useMemo(
    () => match.innings.map((_, i) => computeInningsSummary(match, i, teamsById)),
    [match, teamsById]
  );

  const [scorecardInnIdx, setScorecardInnIdx] = useState(match.currentInningsIndex);
  const activeScorecardSummary =
    allInningsSummaries[Math.min(scorecardInnIdx, allInningsSummaries.length - 1)] ?? summary;

  const handleRunTap = async (runs: number) => {
    if (busy || summary.isInningsComplete) return;
    if (selectedExtra) {
      if (selectedExtra === 'B' || selectedExtra === 'LB') {
        await onRecordBall({ runsOffBat: 0, extraType: selectedExtra, extras: Math.max(1, runs) });
      } else if (selectedExtra === 'WD') {
        await onRecordBall({ runsOffBat: 0, extraType: 'WD', extras: 1 + runs });
      } else {
        await onRecordBall({ runsOffBat: runs, extraType: 'NB', extras: 1 });
      }
      setSelectedExtra(null);
      return;
    }
    await onRecordBall({ runsOffBat: runs });
  };

  const openWicketModal = () => {
    setDismissedId(inn?.strikerId ?? '');
    setWicketType('Caught');
    setFielderName('');
    setWicketRuns(0);
    setNewWicketBatterName('');
    setNextBatterId(availableNextBatters[0]?.id ?? '');
    setShowWicketSheet(true);
  };

  const confirmWicket = async () => {
    let resolvedNextBatterId = nextBatterId || undefined;
    if (newWicketBatterName.trim() && battingTeam) {
      const created = await onSavePlayer(battingTeam.id, {
        name: newWicketBatterName.trim(),
        role: 'Batter',
      });
      if (created) resolvedNextBatterId = created.id;
    }
    await onRecordBall({
      runsOffBat: wicketRuns,
      isWicket: true,
      wicketType,
      dismissedPlayerId: dismissedId || inn?.strikerId,
      fielderName: fielderName.trim() || undefined,
      nextBatterId: resolvedNextBatterId,
      extraType: selectedExtra ?? undefined,
      extras: selectedExtra ? 1 : 0,
    });
    setSelectedExtra(null);
    setNewWicketBatterName('');
    setShowWicketSheet(false);
  };

  const openEditBall = (ball: BallEvent) => {
    setEditingBall(ball);
    setEditRuns(ball.runsOffBat);
    setEditExtraType(ball.extraType ?? '');
    setEditIsWicket(ball.isWicket);
    setEditCommentary(ball.commentary ?? '');
    setEditBatterId(ball.batterId);
    setEditBowlerId(ball.bowlerId);
  };

  const saveEditBall = async () => {
    if (!editingBall) return;
    await onEditBall(editingBall.id, {
      runsOffBat: editRuns,
      extraType: editExtraType ? editExtraType : undefined,
      extras: editExtraType ? Math.max(1, editingBall.extras || 1) : 0,
      isLegalDelivery: editExtraType !== 'WD' && editExtraType !== 'NB',
      isWicket: editIsWicket,
      batterId: editBatterId || editingBall.batterId,
      bowlerId: editBowlerId || editingBall.bowlerId,
      commentary: editCommentary.trim() || undefined,
    });
    setEditingBall(null);
  };

  const openMatchEditModal = () => {
    setEditMatchTitle(match.title);
    setEditMatchVenue(match.venue);
    setEditMatchOvers(match.oversPerInnings);
    setShowMatchEdit(true);
  };

  const saveMatchEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAction('update_match_info', {
      title: editMatchTitle.trim(),
      venue: editMatchVenue.trim(),
      oversPerInnings: editMatchOvers,
    });
    setShowMatchEdit(false);
  };

  const inningsBalls = useMemo(
    () =>
      match.balls
        .filter((b) => b.inningsIndex === match.currentInningsIndex)
        .slice()
        .reverse(),
    [match.balls, match.currentInningsIndex]
  );

  return (
    <div className="space-y-4">
      {/* Compact Broadcast Score Summary Banner */}
      <div className="rounded-2xl bg-[#121720] border border-white/10 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#8E9AAF] flex-wrap">
              <span>{battingTeam?.name ?? 'Batting'}</span>
              <span aria-hidden="true">·</span>
              <span>Inn {match.currentInningsIndex + 1}</span>
              <button
                type="button"
                onClick={openMatchEditModal}
                className="inline-flex items-center gap-1 rounded-md bg-[#19212E] border border-white/10 px-2 py-0.5 text-[10px] font-semibold text-[#FDE68A] hover:bg-[#222C3C] cursor-pointer"
                title="Edit match name, venue or overs"
              >
                <Pencil className="w-3 h-3" />
                <span>Edit</span>
              </button>
              {summary.freeHitActive && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-bold text-[#FBBF24]">FREE HIT</span>
                </>
              )}
            </div>
            <div className="mt-1 flex items-baseline gap-3">
              <span className="font-display text-5xl sm:text-6xl font-bold leading-none text-white font-mono-num">
                {summary.totalRuns}/{summary.wickets}
              </span>
              <span className="font-mono-num text-lg font-semibold text-[#CBD5E1]">
                ({summary.oversDisplay} / {inn?.maxOvers ?? match.oversPerInnings})
              </span>
            </div>
          </div>

          <div className="flex flex-col items-end gap-1.5 text-right font-mono-num">
            <div className="text-xs text-[#8E9AAF]">
              CRR <strong className="text-white text-sm">{summary.runRate.toFixed(2)}</strong>
              {summary.requiredRunRate !== undefined && (
                <span className="ml-3">
                  RRR <strong className="text-[#FBBF24] text-sm">{summary.requiredRunRate.toFixed(2)}</strong>
                </span>
              )}
            </div>
            {summary.target !== undefined ? (
              <div className="text-xs text-[#4ADE80] font-semibold">
                Target {summary.target} · Need {summary.requiredRuns} off {summary.remainingBalls}
              </div>
            ) : (
              <div className="text-xs text-[#8E9AAF]">
                P&apos;ship {summary.currentPartnership.runs} ({summary.currentPartnership.balls})
              </div>
            )}
          </div>
        </div>

        {/* This Over Ball Strip */}
        <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="text-[11px] font-semibold text-[#8E9AAF] mr-1 shrink-0">
              Over {Math.max(1, Math.floor(summary.legalBalls / 6) + (summary.legalBalls % 6 === 0 && summary.legalBalls > 0 ? 0 : 1))}
            </span>
            {summary.currentOverBalls.length === 0 ? (
              <span className="text-xs text-[#64748B]">Waiting for first ball</span>
            ) : (
              summary.currentOverBalls.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => openEditBall(b)}
                  title="Tap to edit ball"
                  className={`min-w-[30px] h-7 px-1.5 rounded-md border text-[11px] font-bold font-mono-num cursor-pointer hover:opacity-90 shrink-0 ${ballToneClass(b)}`}
                >
                  {ballLabel(b)}
                </button>
              ))
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={busy || summary.isInningsComplete}
              onClick={() => onAction('end_current_over')}
              className="rounded-lg bg-[#19212E] border border-white/12 px-2.5 py-1 text-[11px] font-semibold text-[#FDE68A] hover:bg-[#222C3C] whitespace-nowrap cursor-pointer disabled:opacity-40"
            >
              End Over
            </button>
            <button
              type="button"
              onClick={onOpenCamera}
              className="text-xs font-semibold text-[#4ADE80] hover:text-[#86EFAC] transition-colors whitespace-nowrap cursor-pointer"
            >
              Live Camera →
            </button>
          </div>
        </div>

        {/* Innings Complete / Match Complete CTA */}
        {match.status === 'innings_break' && (
          <div className="mt-3 rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 p-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-[#FDE68A]">Innings complete — Target {summary.totalRuns + 1}</div>
              <div className="text-xs text-[#CBD5E1]">Start the chase when both teams are ready.</div>
            </div>
            <button
              type="button"
              onClick={() => onAction('start_next_innings')}
              className="px-4 py-2.5 rounded-xl bg-[#F59E0B] text-[#0A0D12] text-sm font-bold hover:bg-[#D97706] transition-colors cursor-pointer min-h-[44px]"
            >
              Start 2nd Innings
            </button>
          </div>
        )}
        {match.status === 'completed' && (
          <div className="mt-3 rounded-xl bg-[#16A34A]/15 border border-[#22C55E]/40 p-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-[#86EFAC]">Match Complete</div>
              <div className="text-xs text-white font-medium">{match.resultText}</div>
            </div>
          </div>
        )}
      </div>

      {/* Sub-navigation segmented bar */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#121720] border border-white/10">
        {([
          ['keypad', 'Score'],
          ['scorecard', 'Scorecard'],
          ['log', 'Ball Log'],
          ['charts', 'Charts'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer min-h-[40px] ${
              subTab === key
                ? 'bg-[#222C3C] text-white'
                : 'text-[#8E9AAF] hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* KEYPAD TAB */}
      {subTab === 'keypad' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Active Batters & Bowler */}
          <div className="lg:col-span-5 space-y-3">
            <div className="rounded-2xl bg-[#121720] border border-white/10 divide-y divide-white/8 overflow-hidden">
              {/* Striker */}
              <div className="flex items-center gap-2 px-4 py-3 hover:bg-white/[0.03] transition-colors min-h-[56px]">
                <button
                  type="button"
                  onClick={() => setShowBatterSheet('striker')}
                  className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white truncate">
                        {striker?.name ?? getPlayerName(battingTeam, inn?.strikerId ?? '')} *
                      </span>
                      <span className="text-[11px] text-[#4ADE80] font-semibold shrink-0">Striker</span>
                    </div>
                    <div className="text-xs text-[#8E9AAF] font-mono-num">
                      {striker?.fours ?? 0} fours · {striker?.sixes ?? 0} sixes · SR {striker?.strikeRate ?? 0}
                    </div>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <span className="text-xl font-bold text-white">{striker?.runs ?? 0}</span>
                    <span className="text-xs text-[#8E9AAF] ml-1">({striker?.balls ?? 0})</span>
                  </div>
                </button>
                {battingTeam && inn?.strikerId && (
                  <button
                    type="button"
                    aria-label="Rename striker"
                    onClick={() =>
                      setRenamingPlayer({
                        teamId: battingTeam.id,
                        playerId: inn.strikerId,
                        name: striker?.name ?? getPlayerName(battingTeam, inn.strikerId),
                      })
                    }
                    className="p-2 rounded-lg text-[#94A3B8] hover:text-[#FDE68A] hover:bg-white/5 cursor-pointer shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Non-Striker */}
              <div className="flex items-center gap-2 px-4 py-3 hover:bg-white/[0.03] transition-colors min-h-[56px]">
                <button
                  type="button"
                  onClick={() => setShowBatterSheet('nonStriker')}
                  className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#CBD5E1] truncate">
                      {nonStriker?.name ?? getPlayerName(battingTeam, inn?.nonStrikerId ?? '')}
                    </div>
                    <div className="text-xs text-[#8E9AAF] font-mono-num">
                      {nonStriker?.fours ?? 0} fours · {nonStriker?.sixes ?? 0} sixes · SR {nonStriker?.strikeRate ?? 0}
                    </div>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <span className="text-lg font-bold text-[#CBD5E1]">{nonStriker?.runs ?? 0}</span>
                    <span className="text-xs text-[#8E9AAF] ml-1">({nonStriker?.balls ?? 0})</span>
                  </div>
                </button>
                {battingTeam && inn?.nonStrikerId && (
                  <button
                    type="button"
                    aria-label="Rename non-striker"
                    onClick={() =>
                      setRenamingPlayer({
                        teamId: battingTeam.id,
                        playerId: inn.nonStrikerId,
                        name: nonStriker?.name ?? getPlayerName(battingTeam, inn.nonStrikerId),
                      })
                    }
                    className="p-2 rounded-lg text-[#94A3B8] hover:text-[#FDE68A] hover:bg-white/5 cursor-pointer shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Current Bowler */}
              <div className="flex items-center gap-2 px-4 py-3 bg-[#151C27] hover:bg-[#1C2533] transition-colors min-h-[56px]">
                <button
                  type="button"
                  onClick={() => setShowBowlerSheet(true)}
                  className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#FDE68A] truncate">
                        {currentBowler?.name ?? getPlayerName(bowlingTeam, inn?.currentBowlerId ?? '')}
                      </span>
                      <span className="text-[11px] text-[#8E9AAF] shrink-0">Bowler</span>
                    </div>
                    <div className="text-xs text-[#8E9AAF] font-mono-num">
                      Tap to change · Econ {currentBowler?.economy ?? 0}
                    </div>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <span className="text-lg font-bold text-white">
                      {currentBowler ? `${currentBowler.wickets}-${currentBowler.runs}` : '0-0'}
                    </span>
                    <span className="text-xs text-[#8E9AAF] ml-1">
                      ({currentBowler?.oversDisplay ?? '0.0'})
                    </span>
                  </div>
                </button>
                {bowlingTeam && inn?.currentBowlerId && (
                  <button
                    type="button"
                    aria-label="Rename bowler"
                    onClick={() =>
                      setRenamingPlayer({
                        teamId: bowlingTeam.id,
                        playerId: inn.currentBowlerId,
                        name: currentBowler?.name ?? getPlayerName(bowlingTeam, inn.currentBowlerId),
                      })
                    }
                    className="p-2 rounded-lg text-[#94A3B8] hover:text-[#FDE68A] hover:bg-white/5 cursor-pointer shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {summary.needsNextBowler && (
              <button
                type="button"
                onClick={() => setShowBowlerSheet(true)}
                className="w-full py-3 px-4 rounded-xl bg-[#F59E0B] text-[#0A0D12] text-sm font-bold hover:bg-[#D97706] transition-colors cursor-pointer min-h-[48px]"
              >
                Over Complete — Select Next Bowler
              </button>
            )}

            {/* Utility Controls */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onAction('swap_strike')}
                disabled={busy}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#121720] border border-white/10 py-3 px-2 text-xs font-semibold text-[#CBD5E1] hover:bg-[#19212E] hover:text-white transition-colors cursor-pointer min-h-[48px]"
              >
                <ArrowLeftRight className="w-4 h-4 shrink-0" />
                <span>Swap</span>
              </button>
              <button
                type="button"
                onClick={() => setShowBowlerSheet(true)}
                disabled={busy}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#121720] border border-white/10 py-3 px-2 text-xs font-semibold text-[#CBD5E1] hover:bg-[#19212E] hover:text-white transition-colors cursor-pointer min-h-[48px]"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Bowler</span>
              </button>
              <button
                type="button"
                onClick={() => setShowBatterSheet('striker')}
                disabled={busy}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#121720] border border-white/10 py-3 px-2 text-xs font-semibold text-[#CBD5E1] hover:bg-[#19212E] hover:text-white transition-colors cursor-pointer min-h-[48px]"
              >
                <UserPlus className="w-4 h-4 shrink-0" />
                <span>Batter</span>
              </button>
            </div>
          </div>

          {/* Big Outdoor Scoring Keypad */}
          <div className="lg:col-span-7 space-y-3">
            {selectedExtra && (
              <div className="rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 px-3.5 py-2 flex items-center justify-between text-xs text-[#FDE68A] font-semibold">
                <span>
                  Extra selected: <strong>{selectedExtra}</strong> — tap runs scored off this ball
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedExtra(null)}
                  className="text-white underline cursor-pointer ml-2"
                >
                  Clear
                </button>
              </div>
            )}

            {/* Primary Runs Grid */}
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { val: 0, label: '0', sub: 'Dot', tone: 'bg-[#19212E] hover:bg-[#222C3C] text-white border-white/10' },
                { val: 1, label: '1', sub: 'Single', tone: 'bg-[#19212E] hover:bg-[#222C3C] text-white border-white/10' },
                { val: 2, label: '2', sub: 'Double', tone: 'bg-[#19212E] hover:bg-[#222C3C] text-white border-white/10' },
                { val: 3, label: '3', sub: 'Triple', tone: 'bg-[#19212E] hover:bg-[#222C3C] text-white border-white/10' },
                { val: 4, label: '4', sub: 'Four', tone: 'bg-[#14532D] hover:bg-[#166534] text-white border-[#22C55E]/40' },
                { val: 6, label: '6', sub: 'Six', tone: 'bg-[#B45309] hover:bg-[#D97706] text-white border-[#FBBF24]/50' },
              ].map((btn) => (
                <button
                  key={btn.val}
                  type="button"
                  disabled={busy || summary.isInningsComplete}
                  onClick={() => handleRunTap(btn.val)}
                  className={`rounded-2xl border py-4 sm:py-5 flex flex-col items-center justify-center transition-transform active:scale-[0.97] disabled:opacity-45 cursor-pointer min-h-[76px] sm:min-h-[88px] ${btn.tone}`}
                >
                  <span className="font-display text-4xl sm:text-5xl font-bold leading-none font-mono-num">
                    {btn.label}
                  </span>
                  <span className="text-[11px] opacity-80 mt-1 font-medium">{btn.sub}</span>
                </button>
              ))}
            </div>

            {/* Extras Row */}
            <div className="grid grid-cols-4 gap-2">
              {([
                ['WD', 'Wide'],
                ['NB', 'No Ball'],
                ['B', 'Bye'],
                ['LB', 'Leg Bye'],
              ] as const).map(([code, label]) => {
                const active = selectedExtra === code;
                return (
                  <button
                    key={code}
                    type="button"
                    disabled={busy || summary.isInningsComplete}
                    onClick={() => setSelectedExtra(active ? null : code)}
                    className={`rounded-xl border py-3 flex flex-col items-center justify-center transition-colors cursor-pointer min-h-[54px] disabled:opacity-45 ${
                      active
                        ? 'bg-[#F59E0B] text-[#0A0D12] border-[#FDE68A]'
                        : 'bg-[#121720] text-[#CBD5E1] border-white/10 hover:bg-[#19212E] hover:text-white'
                    }`}
                  >
                    <span className="text-sm font-bold font-mono-num">{code}</span>
                    <span className="text-[10px] opacity-80">{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Primary Action Row: WICKET, Highlight, Undo */}
            <div className="grid grid-cols-12 gap-2.5">
              <button
                type="button"
                disabled={busy || summary.isInningsComplete}
                onClick={openWicketModal}
                className="col-span-6 rounded-2xl bg-[#DC2626] hover:bg-[#B91C1C] active:scale-[0.98] text-white font-display text-2xl font-bold tracking-wide py-4 transition-all cursor-pointer min-h-[60px] disabled:opacity-45"
              >
                WICKET
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onMarkHighlight}
                className="col-span-3 rounded-2xl bg-[#19212E] hover:bg-[#222C3C] border border-white/10 text-[#FBBF24] text-xs font-bold flex flex-col items-center justify-center gap-1 cursor-pointer min-h-[60px]"
              >
                <Bookmark className="w-4 h-4" />
                <span>Highlight</span>
              </button>
              <button
                type="button"
                disabled={busy || match.balls.length === 0}
                onClick={onUndo}
                className="col-span-3 rounded-2xl bg-[#19212E] hover:bg-[#222C3C] border border-white/10 text-[#CBD5E1] text-xs font-bold flex flex-col items-center justify-center gap-1 cursor-pointer min-h-[60px] disabled:opacity-40"
              >
                <Undo2 className="w-4 h-4" />
                <span>Undo</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FULL SCORECARD TAB */}
      {subTab === 'scorecard' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            {allInningsSummaries.map((s, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setScorecardInnIdx(idx)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer min-h-[40px] ${
                  scorecardInnIdx === idx
                    ? 'bg-[#16A34A] text-white'
                    : 'bg-[#121720] text-[#8E9AAF] border border-white/10 hover:text-white'
                }`}
              >
                {teamsById[s.battingTeamId]?.shortName ?? `Inn ${idx + 1}`} · {s.totalRuns}/{s.wickets}
              </button>
            ))}
          </div>

          {/* Batting Table */}
          <div className="rounded-2xl bg-[#121720] border border-white/10 overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                {teamsById[activeScorecardSummary.battingTeamId]?.name ?? 'Batting'} — Batting
              </h3>
              <span className="text-xs font-mono-num text-[#8E9AAF]">
                Extras {activeScorecardSummary.extrasTotal} (wd {activeScorecardSummary.extrasBreakdown.wides}, nb {activeScorecardSummary.extrasBreakdown.noBalls}, b {activeScorecardSummary.extrasBreakdown.byes}, lb {activeScorecardSummary.extrasBreakdown.legByes})
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm">
                <thead className="text-[11px] text-[#8E9AAF] bg-white/[0.02]">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold">Batter</th>
                    <th className="text-right px-2.5 py-2.5 font-semibold">R</th>
                    <th className="text-right px-2.5 py-2.5 font-semibold">B</th>
                    <th className="text-right px-2.5 py-2.5 font-semibold">4s</th>
                    <th className="text-right px-2.5 py-2.5 font-semibold">6s</th>
                    <th className="text-right px-4 py-2.5 font-semibold">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {activeScorecardSummary.batters.map((b) => (
                    <tr key={b.playerId} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-white">
                          {b.name}
                          {b.onStrike ? ' *' : ''}
                        </div>
                        <div className="text-[11px] text-[#8E9AAF]">{b.dismissalText}</div>
                      </td>
                      <td className="text-right px-2.5 py-2.5 font-mono-num font-bold text-white">{b.runs}</td>
                      <td className="text-right px-2.5 py-2.5 font-mono-num text-[#CBD5E1]">{b.balls}</td>
                      <td className="text-right px-2.5 py-2.5 font-mono-num text-[#CBD5E1]">{b.fours}</td>
                      <td className="text-right px-2.5 py-2.5 font-mono-num text-[#CBD5E1]">{b.sixes}</td>
                      <td className="text-right px-4 py-2.5 font-mono-num text-[#94A3B8]">{b.strikeRate.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bowling Table */}
          <div className="rounded-2xl bg-[#121720] border border-white/10 overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10">
              <h3 className="text-sm font-semibold text-white">
                {teamsById[activeScorecardSummary.bowlingTeamId]?.name ?? 'Bowling'} — Bowling
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm">
                <thead className="text-[11px] text-[#8E9AAF] bg-white/[0.02]">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold">Bowler</th>
                    <th className="text-right px-2.5 py-2.5 font-semibold">O</th>
                    <th className="text-right px-2.5 py-2.5 font-semibold">M</th>
                    <th className="text-right px-2.5 py-2.5 font-semibold">R</th>
                    <th className="text-right px-2.5 py-2.5 font-semibold">W</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Econ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {activeScorecardSummary.bowlers.map((bw) => (
                    <tr key={bw.playerId} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-2.5 font-semibold text-white">{bw.name}</td>
                      <td className="text-right px-2.5 py-2.5 font-mono-num text-[#CBD5E1]">{bw.oversDisplay}</td>
                      <td className="text-right px-2.5 py-2.5 font-mono-num text-[#CBD5E1]">{bw.maidens}</td>
                      <td className="text-right px-2.5 py-2.5 font-mono-num text-[#CBD5E1]">{bw.runs}</td>
                      <td className="text-right px-2.5 py-2.5 font-mono-num font-bold text-[#FDE68A]">{bw.wickets}</td>
                      <td className="text-right px-4 py-2.5 font-mono-num text-[#94A3B8]">{bw.economy.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Fall of Wickets */}
          {activeScorecardSummary.fallOfWickets.length > 0 && (
            <div className="rounded-2xl bg-[#121720] border border-white/10 p-4">
              <h3 className="text-sm font-semibold text-white mb-2.5">Fall of Wickets</h3>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#CBD5E1] font-mono-num">
                {activeScorecardSummary.fallOfWickets.map((f) => (
                  <span key={f.wicketNumber}>
                    <strong className="text-white">{f.score}-{f.wicketNumber}</strong>{' '}
                    ({getShortName(f.batterName)}, {f.oversDisplay} ov)
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* BALL LOG / EDIT TAB */}
      {subTab === 'log' && (
        <div className="rounded-2xl bg-[#121720] border border-white/10 overflow-hidden">
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Ball-by-Ball Log</h3>
              <p className="text-xs text-[#8E9AAF]">Tap any delivery to edit runs, extras, or wicket details</p>
            </div>
            <span className="text-xs font-mono-num text-[#8E9AAF]">{inningsBalls.length} balls</span>
          </div>
          {inningsBalls.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">No deliveries recorded in this innings yet.</div>
          ) : (
            <div className="divide-y divide-white/8 max-h-[460px] overflow-y-auto">
              {inningsBalls.map((ball) => (
                <button
                  key={ball.id}
                  type="button"
                  onClick={() => openEditBall(ball)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.03] text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`min-w-[38px] h-8 px-1.5 rounded-lg border text-xs font-bold font-mono-num flex items-center justify-center shrink-0 ${ballToneClass(ball)}`}>
                      {ballLabel(ball)}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-white truncate">
                        {getShortName(getPlayerName(bowlingTeam, ball.bowlerId))} to{' '}
                        {getShortName(getPlayerName(battingTeam, ball.batterId))}
                      </div>
                      <div className="text-xs text-[#8E9AAF] truncate">
                        {ball.isWicket ? `${ball.wicketType ?? 'Wicket'}` : `${ball.runsOffBat} off bat`}
                        {ball.extraType ? ` · ${ball.extraType} (+${ball.extras})` : ''}
                      </div>
                    </div>
                  </div>
                  <Edit3 className="w-4 h-4 text-[#64748B] shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CHARTS TAB */}
      {subTab === 'charts' && (
        <AnalyticsCharts match={match} teamsById={teamsById} activeSummary={summary} />
      )}

      {/* WICKET MODAL */}
      {showWicketSheet && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#121720] border border-white/10 p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-[#F87171]">Record Wicket</h3>
              <button
                type="button"
                onClick={() => setShowWicketSheet(false)}
                className="p-2 rounded-lg text-[#8E9AAF] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {WICKET_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setWicketType(type)}
                  className={`py-2.5 px-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer min-h-[44px] ${
                    wicketType === type
                      ? 'bg-[#DC2626] text-white border-[#F87171]'
                      : 'bg-[#19212E] text-[#CBD5E1] border-white/10'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs text-[#8E9AAF] space-y-1">
                <span>Batter Out</span>
                <select
                  value={dismissedId}
                  onChange={(e) => setDismissedId(e.target.value)}
                  className="w-full rounded-xl bg-[#19212E] border border-white/10 px-3 py-2.5 text-sm text-white"
                >
                  {inn?.strikerId && (
                    <option value={inn.strikerId}>
                      {getPlayerName(battingTeam, inn.strikerId)} (Striker)
                    </option>
                  )}
                  {inn?.nonStrikerId && (
                    <option value={inn.nonStrikerId}>
                      {getPlayerName(battingTeam, inn.nonStrikerId)} (Non-striker)
                    </option>
                  )}
                </select>
              </label>

              <label className="block text-xs text-[#8E9AAF] space-y-1">
                <span>Runs Completed</span>
                <select
                  value={wicketRuns}
                  onChange={(e) => setWicketRuns(Number(e.target.value))}
                  className="w-full rounded-xl bg-[#19212E] border border-white/10 px-3 py-2.5 text-sm text-white"
                >
                  {[0, 1, 2, 3].map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </label>
            </div>

            {(wicketType === 'Caught' || wicketType === 'Run Out' || wicketType === 'Stumped') && (
              <label className="block text-xs text-[#8E9AAF] space-y-1">
                <span>Fielder / Keeper (type or pick)</span>
                <input
                  type="text"
                  list="score-fielder-options"
                  value={fielderName}
                  onChange={(e) => setFielderName(e.target.value)}
                  placeholder="Type fielder name..."
                  className="w-full rounded-xl bg-[#19212E] border border-white/10 px-3 py-2.5 text-sm text-white placeholder-[#64748B]"
                />
                <datalist id="score-fielder-options">
                  {(bowlingTeam?.players ?? []).map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </label>
            )}

            <label className="block text-xs text-[#8E9AAF] space-y-1">
              <span>Next Batter In (Pick or Type New Name)</span>
              <select
                value={nextBatterId}
                onChange={(e) => setNextBatterId(e.target.value)}
                className="w-full rounded-xl bg-[#19212E] border border-white/10 px-3 py-2.5 text-sm text-white"
              >
                <option value="">Choose later</option>
                {availableNextBatters.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.role})
                  </option>
                ))}
              </select>
              <input
                type="text"
                inputMode="text"
                maxLength={40}
                value={newWicketBatterName}
                onChange={(e) => setNewWicketBatterName(e.target.value)}
                placeholder="Or type brand-new batter name..."
                className="w-full rounded-xl bg-[#0A0D12] border border-amber-400/30 px-3 py-2 text-sm text-white placeholder-[#64748B]"
              />
            </label>

            <button
              type="button"
              onClick={confirmWicket}
              disabled={busy}
              className="w-full py-3.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-sm cursor-pointer min-h-[48px]"
            >
              Confirm Wicket
            </button>
          </div>
        </div>
      )}

      {/* BOWLER PICKER */}
      {showBowlerSheet && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#121720] border border-white/10 p-5 space-y-3 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-white">Select Bowler</h3>
              <button
                type="button"
                onClick={() => setShowBowlerSheet(false)}
                className="p-2 rounded-lg text-[#8E9AAF] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!bowlingTeam || !newPlayerName.trim()) return;
                const created = await onSavePlayer(bowlingTeam.id, {
                  name: newPlayerName.trim(),
                  role: 'Bowler',
                });
                if (created) {
                  await onAction('change_bowler', { bowlerId: created.id });
                  setNewPlayerName('');
                  setShowBowlerSheet(false);
                }
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                inputMode="text"
                maxLength={40}
                value={newPlayerName}
                onChange={(e) => setNewPlayerName(e.target.value)}
                placeholder="Type new bowler name..."
                className="flex-1 rounded-xl bg-[#0A0D12] border border-amber-400/30 px-3 py-2 text-sm text-white placeholder-[#64748B]"
              />
              <button
                type="submit"
                disabled={!newPlayerName.trim()}
                className="px-3 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 min-h-[40px]"
              >
                + Add
              </button>
            </form>
            <div className="space-y-1.5">
              {(bowlingTeam?.players ?? []).map((p) => {
                const stats = summary.bowlers.find((b) => b.playerId === p.id);
                const isCurrent = p.id === inn?.currentBowlerId;
                return (
                  <div
                    key={p.id}
                    className={`flex items-center gap-1.5 rounded-xl border pr-2 ${
                      isCurrent
                        ? 'bg-[#16A34A]/20 border-[#22C55E]/50 text-white'
                        : 'bg-[#19212E] border-white/8 text-[#CBD5E1]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={async () => {
                        await onAction('change_bowler', { bowlerId: p.id });
                        setShowBowlerSheet(false);
                      }}
                      className="flex-1 flex items-center justify-between px-4 py-3 text-left cursor-pointer min-h-[52px]"
                    >
                      <div>
                        <div className="text-sm font-semibold">{p.name}</div>
                        <div className="text-[11px] text-[#8E9AAF]">{p.role}{p.bowlingStyle ? ` · ${p.bowlingStyle}` : ''}</div>
                      </div>
                      <div className="text-xs font-mono-num text-[#FDE68A]">
                        {stats ? `${stats.oversDisplay} ov · ${stats.wickets}-${stats.runs}` : '0.0 ov'}
                      </div>
                    </button>
                    {bowlingTeam && (
                      <button
                        type="button"
                        aria-label={`Rename ${p.name}`}
                        onClick={() =>
                          setRenamingPlayer({ teamId: bowlingTeam.id, playerId: p.id, name: p.name })
                        }
                        className="p-2 rounded-lg text-[#94A3B8] hover:text-[#FDE68A] hover:bg-white/10 cursor-pointer shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* BATTER PICKER */}
      {showBatterSheet && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#121720] border border-white/10 p-5 space-y-3 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-white">
                Select {showBatterSheet === 'striker' ? 'Striker' : 'Non-Striker'}
              </h3>
              <button
                type="button"
                onClick={() => setShowBatterSheet(null)}
                className="p-2 rounded-lg text-[#8E9AAF] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!battingTeam || !newPlayerName.trim()) return;
                const created = await onSavePlayer(battingTeam.id, {
                  name: newPlayerName.trim(),
                  role: 'Batter',
                });
                if (created) {
                  await onAction('select_batter', { slot: showBatterSheet, batterId: created.id });
                  setNewPlayerName('');
                  setShowBatterSheet(null);
                }
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                inputMode="text"
                maxLength={40}
                value={newPlayerName}
                onChange={(e) => setNewPlayerName(e.target.value)}
                placeholder="Type new batter name..."
                className="flex-1 rounded-xl bg-[#0A0D12] border border-amber-400/30 px-3 py-2 text-sm text-white placeholder-[#64748B]"
              />
              <button
                type="submit"
                disabled={!newPlayerName.trim()}
                className="px-3 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 min-h-[40px]"
              >
                + Add
              </button>
            </form>
            <div className="space-y-1.5">
              {(battingTeam?.players ?? [])
                .filter((p) => !dismissedIds.has(p.id))
                .map((p) => {
                  const stats = summary.batters.find((b) => b.playerId === p.id);
                  return (
                    <div
                      key={p.id}
                      className="flex items-center gap-1.5 rounded-xl bg-[#19212E] border border-white/8 pr-2"
                    >
                      <button
                        type="button"
                        onClick={async () => {
                          await onAction('select_batter', { slot: showBatterSheet, batterId: p.id });
                          setShowBatterSheet(null);
                        }}
                        className="flex-1 flex items-center justify-between px-4 py-3 text-left hover:bg-white/[0.03] cursor-pointer min-h-[52px]"
                      >
                        <div>
                          <div className="text-sm font-semibold text-white">{p.name}</div>
                          <div className="text-[11px] text-[#8E9AAF]">{p.role}</div>
                        </div>
                        <div className="text-xs font-mono-num text-[#CBD5E1]">
                          {stats ? `${stats.runs}(${stats.balls})` : 'Yet to bat'}
                        </div>
                      </button>
                      {battingTeam && (
                        <button
                          type="button"
                          aria-label={`Rename ${p.name}`}
                          onClick={() =>
                            setRenamingPlayer({ teamId: battingTeam.id, playerId: p.id, name: p.name })
                          }
                          className="p-2 rounded-lg text-[#94A3B8] hover:text-[#FDE68A] hover:bg-white/10 cursor-pointer shrink-0"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* INLINE PLAYER RENAME MODAL */}
      {renamingPlayer && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!renamingPlayer.name.trim()) return;
              await onSavePlayer(renamingPlayer.teamId, {
                playerId: renamingPlayer.playerId,
                name: renamingPlayer.name.trim(),
              });
              setRenamingPlayer(null);
            }}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-[#121720] border border-white/15 p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-white">Rename Player</h3>
              <button type="button" onClick={() => setRenamingPlayer(null)} className="p-2 text-[#8E9AAF] hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              autoFocus
              required
              maxLength={40}
              value={renamingPlayer.name}
              onChange={(e) => setRenamingPlayer({ ...renamingPlayer, name: e.target.value })}
              placeholder="Type player name (Hindi / English)..."
              className="w-full rounded-xl bg-[#0A0D12] border border-amber-400/35 px-3 py-2.5 text-sm text-white"
            />
            <div className="flex gap-2">
              <button type="button" onClick={() => setRenamingPlayer(null)} className="flex-1 py-3 rounded-xl bg-[#19212E] text-sm font-semibold text-[#CBD5E1] cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="flex-1 py-3 rounded-xl bg-[#16A34A] text-sm font-bold text-white cursor-pointer">
                Save Name
              </button>
            </div>
          </form>
        </div>
      )}

      {/* EDIT BALL MODAL */}
      {editingBall && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-[#121720] border border-white/10 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-white">Edit Delivery</h3>
              <button
                type="button"
                onClick={() => setEditingBall(null)}
                className="p-2 rounded-lg text-[#8E9AAF] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="block text-xs text-[#8E9AAF] space-y-1">
              <span>Runs Off Bat</span>
              <div className="grid grid-cols-7 gap-1.5">
                {[0, 1, 2, 3, 4, 5, 6].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setEditRuns(r)}
                    className={`py-2.5 rounded-lg text-sm font-bold font-mono-num cursor-pointer ${
                      editRuns === r ? 'bg-[#16A34A] text-white' : 'bg-[#19212E] text-[#CBD5E1]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </label>

            <label className="block text-xs text-[#8E9AAF] space-y-1">
              <span>Extra Type</span>
              <select
                value={editExtraType}
                onChange={(e) => setEditExtraType(e.target.value as ExtraType | '')}
                className="w-full rounded-xl bg-[#19212E] border border-white/10 px-3 py-2.5 text-sm text-white"
              >
                <option value="">None (Legal delivery)</option>
                <option value="WD">Wide (WD)</option>
                <option value="NB">No Ball (NB)</option>
                <option value="B">Bye (B)</option>
                <option value="LB">Leg Bye (LB)</option>
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block text-xs text-[#8E9AAF] space-y-1">
                <span>Batter</span>
                <select
                  value={editBatterId}
                  onChange={(e) => setEditBatterId(e.target.value)}
                  className="w-full rounded-xl bg-[#19212E] border border-white/10 px-2.5 py-2 text-xs text-white"
                >
                  {(battingTeam?.players ?? []).map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
              <label className="block text-xs text-[#8E9AAF] space-y-1">
                <span>Bowler</span>
                <select
                  value={editBowlerId}
                  onChange={(e) => setEditBowlerId(e.target.value)}
                  className="w-full rounded-xl bg-[#19212E] border border-white/10 px-2.5 py-2 text-xs text-white"
                >
                  {(bowlingTeam?.players ?? []).map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block text-xs text-[#8E9AAF] space-y-1">
              <span>Commentary / Note (optional)</span>
              <input
                type="text"
                maxLength={140}
                value={editCommentary}
                onChange={(e) => setEditCommentary(e.target.value)}
                placeholder="Type Hindi / English note..."
                className="w-full rounded-xl bg-[#19212E] border border-white/10 px-3 py-2.5 text-sm text-white placeholder-[#64748B]"
              />
            </label>

            <label className="flex items-center gap-2.5 text-sm text-white cursor-pointer">
              <input
                type="checkbox"
                checked={editIsWicket}
                onChange={(e) => setEditIsWicket(e.target.checked)}
                className="w-4 h-4 accent-[#DC2626]"
              />
              <span>Mark delivery as wicket</span>
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditingBall(null)}
                className="flex-1 py-3 rounded-xl bg-[#19212E] text-[#CBD5E1] text-sm font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveEditBall}
                className="flex-1 py-3 rounded-xl bg-[#16A34A] text-white text-sm font-bold cursor-pointer"
              >
                Save Ball
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT MATCH INFO MODAL (Nothing fixed — rename Title, Venue, Overs anytime) */}
      {showMatchEdit && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <form
            onSubmit={saveMatchEdit}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-[#121720] border border-white/10 p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-white">Edit Match Info</h3>
              <button
                type="button"
                onClick={() => setShowMatchEdit(false)}
                className="p-2 rounded-lg text-[#8E9AAF] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <label className="block text-xs text-[#8E9AAF] space-y-1">
              <span>Match Title</span>
              <input
                type="text"
                required
                maxLength={80}
                value={editMatchTitle}
                onChange={(e) => setEditMatchTitle(e.target.value)}
                className="w-full rounded-xl bg-[#19212E] border border-white/10 px-3 py-2.5 text-sm text-white"
              />
            </label>

            <label className="block text-xs text-[#8E9AAF] space-y-1">
              <span>Ground / Venue</span>
              <input
                type="text"
                required
                maxLength={80}
                value={editMatchVenue}
                onChange={(e) => setEditMatchVenue(e.target.value)}
                className="w-full rounded-xl bg-[#19212E] border border-white/10 px-3 py-2.5 text-sm text-white"
              />
            </label>

            <label className="block text-xs text-[#8E9AAF] space-y-1">
              <span>Overs per Innings</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={90}
                value={editMatchOvers}
                onChange={(e) => setEditMatchOvers(Number(e.target.value) || 20)}
                className="w-full rounded-xl bg-[#19212E] border border-white/10 px-3 py-2.5 text-sm font-mono-num text-white"
              />
            </label>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowMatchEdit(false)}
                className="flex-1 py-3 rounded-xl bg-[#19212E] text-[#CBD5E1] text-sm font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 py-3 rounded-xl bg-[#16A34A] text-white text-sm font-bold cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
