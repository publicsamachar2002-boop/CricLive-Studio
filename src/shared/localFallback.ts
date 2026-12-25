import type {
  BallEvent,
  BroadcastGraphicEvent,
  ExtraType,
  HighlightCategory,
  HighlightClip,
  Match,
  MatchFormat,
  Player,
  StreamOverlaySettings,
  StreamSession,
  Team,
  WicketType,
} from './types.ts';
import {
  computeInningsSummary,
  computeResultText,
  detectGraphicForBall,
  getPlayerName,
} from './scoringEngine.ts';
import { createSeedDatabase, DEFAULT_THUMBNAILS, type DatabaseState } from './seedData.ts';

const STORAGE_KEY = 'criclive_standalone_db_v1';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function loadLocalDb(): DatabaseState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DatabaseState;
      if (parsed && Array.isArray(parsed.teams) && Array.isArray(parsed.matches)) {
        return parsed;
      }
    }
  } catch {
    // ignore storage parse error
  }
  const seeded = createSeedDatabase();
  saveLocalDb(seeded);
  return seeded;
}

export function saveLocalDb(state: DatabaseState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function applyLocalBall(
  db: DatabaseState,
  matchId: string,
  payload: {
    runsOffBat: number;
    extras?: number;
    extraType?: ExtraType;
    isWicket?: boolean;
    wicketType?: WicketType;
    dismissedPlayerId?: string;
    fielderName?: string;
    nextBatterId?: string;
    commentary?: string;
  }
): {
  db: DatabaseState;
  match: Match;
  graphic: BroadcastGraphicEvent | null;
  autoHighlight: HighlightClip | null;
} | null {
  const nextDb = structuredClone(db) as DatabaseState;
  const match = nextDb.matches.find((m) => m.id === matchId);
  if (!match) return null;
  const inn = match.innings[match.currentInningsIndex];
  if (!inn) return null;

  const tMap = Object.fromEntries(nextDb.teams.map((t) => [t.id, t]));
  const prevSummary = computeInningsSummary(match, match.currentInningsIndex, tMap);
  const extraType = payload.extraType;
  const runsOffBat = Math.max(0, Math.min(10, payload.runsOffBat || 0));
  const extras = extraType ? Math.max(1, payload.extras || 1) : 0;
  const isLegalDelivery = extraType !== 'WD' && extraType !== 'NB';
  const isWicket = Boolean(payload.isWicket);

  const ball: BallEvent = {
    id: uid('ball'),
    inningsIndex: match.currentInningsIndex,
    sequence: match.balls.length + 1,
    batterId: inn.strikerId,
    nonStrikerId: inn.nonStrikerId,
    bowlerId: inn.currentBowlerId,
    runsOffBat,
    extras,
    extraType,
    isLegalDelivery,
    isWicket,
    wicketType: isWicket ? payload.wicketType || 'Bowled' : undefined,
    dismissedPlayerId: isWicket ? payload.dismissedPlayerId || inn.strikerId : undefined,
    fielderName: isWicket ? payload.fielderName : undefined,
    commentary: payload.commentary?.trim().slice(0, 140) || undefined,
    timestamp: new Date().toISOString(),
  };

  match.balls.push(ball);

  const rotRuns =
    extraType === 'B' || extraType === 'LB'
      ? extras
      : extraType === 'WD'
        ? Math.max(0, extras - 1)
        : runsOffBat;
  if (rotRuns % 2 === 1) {
    const tmp = inn.strikerId;
    inn.strikerId = inn.nonStrikerId;
    inn.nonStrikerId = tmp;
  }

  if (isWicket && payload.nextBatterId) {
    if (ball.dismissedPlayerId === inn.strikerId) inn.strikerId = payload.nextBatterId;
    else if (ball.dismissedPlayerId === inn.nonStrikerId) inn.nonStrikerId = payload.nextBatterId;
    else inn.strikerId = payload.nextBatterId;
  }

  const nextSummary = computeInningsSummary(match, match.currentInningsIndex, tMap);
  if (
    isLegalDelivery &&
    nextSummary.legalBalls > 0 &&
    nextSummary.legalBalls % 6 === 0 &&
    !nextSummary.isInningsComplete
  ) {
    const tmp = inn.strikerId;
    inn.strikerId = inn.nonStrikerId;
    inn.nonStrikerId = tmp;
  }

  if (nextSummary.isInningsComplete) {
    inn.declaredOrClosed = true;
    if (match.currentInningsIndex + 1 >= match.inningsPerTeam * 2) {
      match.status = 'completed';
      match.resultText = computeResultText(match, tMap);
    } else {
      match.status = 'innings_break';
    }
  } else {
    match.status = 'live';
  }
  match.updatedAt = new Date().toISOString();

  const graphic = detectGraphicForBall(prevSummary, nextSummary, ball, tMap);
  let autoHighlight: HighlightClip | null = null;
  if (isWicket || runsOffBat === 6 || graphic?.type === 'FIFTY' || graphic?.type === 'CENTURY') {
    const batterName = getPlayerName(tMap[inn.battingTeamId], ball.batterId);
    const category: HighlightCategory = isWicket
      ? 'wicket'
      : runsOffBat === 6
        ? 'six'
        : 'milestone';
    autoHighlight = {
      id: uid('hl'),
      matchId: match.id,
      title: isWicket
        ? `${payload.wicketType ?? 'Wicket'} — ${getPlayerName(tMap[inn.battingTeamId], ball.dismissedPlayerId || ball.batterId)}`
        : runsOffBat === 6
          ? `${batterName} hits a SIX`
          : `${batterName} reaches ${graphic?.headline ?? 'Milestone'}`,
      category,
      ballId: ball.id,
      overLabel: `${nextSummary.oversDisplay} ov`,
      scoreLabel: `${nextSummary.totalRuns}/${nextSummary.wickets}`,
      durationSec: 12,
      trimStartSec: 1,
      trimEndSec: 11,
      thumbnailUrl: isWicket ? DEFAULT_THUMBNAILS.wicket : DEFAULT_THUMBNAILS.six,
      createdAt: ball.timestamp,
      notes: graphic?.subline,
    };
    nextDb.highlights.unshift(autoHighlight);
  }

  saveLocalDb(nextDb);
  return { db: nextDb, match, graphic, autoHighlight };
}

export function applyLocalUndo(db: DatabaseState, matchId: string) {
  const nextDb = structuredClone(db) as DatabaseState;
  const match = nextDb.matches.find((m) => m.id === matchId);
  if (!match) return null;
  const lastBall = match.balls.pop();
  if (!lastBall) return null;
  const inn = match.innings[lastBall.inningsIndex];
  if (inn) {
    match.currentInningsIndex = lastBall.inningsIndex;
    inn.strikerId = lastBall.batterId;
    inn.nonStrikerId = lastBall.nonStrikerId;
    inn.currentBowlerId = lastBall.bowlerId;
    inn.declaredOrClosed = false;
  }
  match.status = 'live';
  match.resultText = undefined;
  match.updatedAt = new Date().toISOString();
  nextDb.highlights = nextDb.highlights.filter((h) => h.ballId !== lastBall.id);
  saveLocalDb(nextDb);
  return { db: nextDb, match, undoneBall: lastBall };
}

export function applyLocalAction(
  db: DatabaseState,
  matchId: string,
  action: string,
  data: Record<string, unknown> = {}
) {
  const nextDb = structuredClone(db) as DatabaseState;
  const match = nextDb.matches.find((m) => m.id === matchId);
  if (!match) return null;
  const inn = match.innings[match.currentInningsIndex];
  const tMap = Object.fromEntries(nextDb.teams.map((t) => [t.id, t]));
  let graphic: BroadcastGraphicEvent | null = null;

  if (action === 'swap_strike' && inn) {
    const tmp = inn.strikerId;
    inn.strikerId = inn.nonStrikerId;
    inn.nonStrikerId = tmp;
  } else if (action === 'change_bowler' && inn && typeof data.bowlerId === 'string') {
    inn.currentBowlerId = data.bowlerId;
  } else if (action === 'select_batter' && inn && typeof data.batterId === 'string') {
    if (data.slot === 'nonStriker') inn.nonStrikerId = data.batterId;
    else inn.strikerId = data.batterId;
  } else if (action === 'start_next_innings' && inn) {
    const prevSummary = computeInningsSummary(match, match.currentInningsIndex, tMap);
    inn.declaredOrClosed = true;
    const nextBat = tMap[inn.bowlingTeamId];
    const nextBowl = tMap[inn.battingTeamId];
    match.innings.push({
      battingTeamId: inn.bowlingTeamId,
      bowlingTeamId: inn.battingTeamId,
      strikerId: nextBat?.players[0]?.id ?? '',
      nonStrikerId: nextBat?.players[1]?.id ?? '',
      currentBowlerId: nextBowl?.players[nextBowl.players.length - 1]?.id ?? '',
      target: prevSummary.totalRuns + 1,
      maxOvers: match.oversPerInnings,
    });
    match.currentInningsIndex = match.innings.length - 1;
    match.status = 'live';
  } else if (action === 'update_match_info') {
    if (typeof data.title === 'string' && data.title.trim()) {
      match.title = data.title.trim().slice(0, 80);
    }
    if (typeof data.venue === 'string' && data.venue.trim()) {
      match.venue = data.venue.trim().slice(0, 80);
    }
    if (data.oversPerInnings !== undefined) {
      const nextOvers = Math.max(1, Math.min(90, Math.floor(Number(data.oversPerInnings) || match.oversPerInnings)));
      match.oversPerInnings = nextOvers;
      if (inn) inn.maxOvers = nextOvers;
    }
  } else if (action === 'end_current_over' && inn) {
    const curSummary = computeInningsSummary(match, match.currentInningsIndex, tMap);
    const rem = curSummary.legalBalls % 6;
    const padCount = rem === 0 ? 0 : 6 - rem;
    for (let i = 0; i < padCount; i += 1) {
      match.balls.push({
        id: uid('ball'),
        inningsIndex: match.currentInningsIndex,
        sequence: match.balls.length + 1,
        batterId: inn.strikerId,
        nonStrikerId: inn.nonStrikerId,
        bowlerId: inn.currentBowlerId,
        runsOffBat: 0,
        extras: 0,
        isLegalDelivery: true,
        isWicket: false,
        commentary: 'Over ended',
        timestamp: new Date().toISOString(),
      });
    }
    const tmp = inn.strikerId;
    inn.strikerId = inn.nonStrikerId;
    inn.nonStrikerId = tmp;
  } else if (action === 'trigger_graphic' && data.graphic && typeof data.graphic === 'object') {
    const g = data.graphic as Omit<BroadcastGraphicEvent, 'id' | 'timestamp'>;
    graphic = { ...g, id: uid('gfx'), timestamp: Date.now() };
  }

  match.updatedAt = new Date().toISOString();
  saveLocalDb(nextDb);
  return { db: nextDb, match, graphic };
}

export function applyLocalCreateTeam(
  db: DatabaseState,
  payload: {
    name: string;
    shortName: string;
    accentColor: string;
    flag?: string;
    city?: string;
    players: Array<Omit<Player, 'id'>>;
  }
) {
  const nextDb = structuredClone(db) as DatabaseState;
  const team: Team = {
    id: uid('team'),
    name: payload.name,
    shortName: payload.shortName,
    accentColor: payload.accentColor,
    flag: payload.flag || undefined,
    city: payload.city,
    players: payload.players.map((p) => ({ ...p, id: uid('p') })),
    createdAt: new Date().toISOString(),
  };
  nextDb.teams.unshift(team);
  saveLocalDb(nextDb);
  return { db: nextDb, team };
}

export function applyLocalCreateMatch(
  db: DatabaseState,
  payload: {
    title: string;
    venue: string;
    format: MatchFormat;
    oversPerInnings: number;
    inningsPerTeam: number;
    teamAId: string;
    teamBId: string;
    tossWinnerId: string;
    tossDecision: 'bat' | 'bowl';
  }
) {
  const nextDb = structuredClone(db) as DatabaseState;
  const batId =
    payload.tossDecision === 'bat'
      ? payload.tossWinnerId
      : payload.tossWinnerId === payload.teamAId
        ? payload.teamBId
        : payload.teamAId;
  const bowlId = batId === payload.teamAId ? payload.teamBId : payload.teamAId;
  const batTeam = nextDb.teams.find((t) => t.id === batId);
  const bowlTeam = nextDb.teams.find((t) => t.id === bowlId);
  const now = new Date().toISOString();
  const match: Match = {
    id: uid('match'),
    title: payload.title,
    venue: payload.venue,
    format: payload.format,
    oversPerInnings: payload.oversPerInnings,
    inningsPerTeam: payload.inningsPerTeam,
    teamAId: payload.teamAId,
    teamBId: payload.teamBId,
    tossWinnerId: payload.tossWinnerId,
    tossDecision: payload.tossDecision,
    status: 'live',
    currentInningsIndex: 0,
    innings: [
      {
        battingTeamId: batId,
        bowlingTeamId: bowlId,
        strikerId: batTeam?.players[0]?.id ?? '',
        nonStrikerId: batTeam?.players[1]?.id ?? '',
        currentBowlerId: bowlTeam?.players[bowlTeam.players.length - 1]?.id ?? '',
        maxOvers: payload.oversPerInnings,
      },
    ],
    balls: [],
    createdAt: now,
    updatedAt: now,
  };
  nextDb.matches.unshift(match);
  nextDb.streamSessions[match.id] = {
    matchId: match.id,
    isLive: false,
    platform: 'link',
    destinationLabel: 'Local Device',
    rtmpConfigured: false,
    viewerCount: 0,
    overlay: {
      showScorebug: true,
      showTicker: true,
      showPartnershipBar: true,
      showRunRateBadge: true,
      lowerThirdTheme: 'obsidian',
    },
  };
  saveLocalDb(nextDb);
  return { db: nextDb, match };
}

export function applyLocalStreamPatch(
  db: DatabaseState,
  matchId: string,
  patch: {
    isLive?: boolean;
    platform?: StreamSession['platform'];
    destinationLabel?: string;
    hasStreamKey?: boolean;
    youtubeUrl?: string;
    facebookUrl?: string;
    rtmpStatus?: StreamSession['rtmpStatus'];
    rtmpError?: string;
    overlay?: Partial<StreamOverlaySettings>;
  }
) {
  const nextDb = structuredClone(db) as DatabaseState;
  const cur: StreamSession = nextDb.streamSessions[matchId] ?? {
    matchId,
    isLive: false,
    platform: 'link',
    destinationLabel: 'Local Device',
    rtmpConfigured: false,
    viewerCount: 0,
    overlay: {
      showScorebug: true,
      showTicker: true,
      showPartnershipBar: true,
      showRunRateBadge: true,
      lowerThirdTheme: 'obsidian',
    },
  };
  const updated: StreamSession = {
    ...cur,
    ...(patch.platform ? { platform: patch.platform } : {}),
    ...(patch.destinationLabel ? { destinationLabel: patch.destinationLabel } : {}),
    ...(patch.hasStreamKey !== undefined ? { rtmpConfigured: patch.hasStreamKey } : {}),
    ...(patch.youtubeUrl !== undefined ? { youtubeUrl: patch.youtubeUrl || undefined } : {}),
    ...(patch.facebookUrl !== undefined ? { facebookUrl: patch.facebookUrl || undefined } : {}),
    ...(patch.rtmpStatus !== undefined ? { rtmpStatus: patch.rtmpStatus } : {}),
    ...(patch.rtmpError !== undefined ? { rtmpError: patch.rtmpError || undefined } : {}),
    ...(patch.isLive !== undefined
      ? {
          isLive: patch.isLive,
          startedAt: patch.isLive ? new Date().toISOString() : undefined,
        }
      : {}),
    overlay: { ...cur.overlay, ...(patch.overlay ?? {}) },
  };
  nextDb.streamSessions[matchId] = updated;
  saveLocalDb(nextDb);
  return { db: nextDb, session: updated };
}
