export type PlayerRole = 'Batter' | 'Bowler' | 'All-Rounder' | 'Wicketkeeper';

export type MatchFormat = 'T20' | 'ODI' | 'TEST' | 'CUSTOM';

export type ExtraType = 'WD' | 'NB' | 'B' | 'LB';

export type WicketType =
  | 'Bowled'
  | 'Caught'
  | 'LBW'
  | 'Run Out'
  | 'Stumped'
  | 'Hit Wicket';

export type MatchStatus = 'upcoming' | 'live' | 'innings_break' | 'completed';

export type BroadcastGraphicType =
  | 'FOUR'
  | 'SIX'
  | 'WICKET'
  | 'FIFTY'
  | 'CENTURY'
  | 'BATTER_INTRO'
  | 'BOWLER_INTRO'
  | 'PARTNERSHIP'
  | 'FREE_HIT'
  | 'OVER_COMPLETE'
  | 'DRINKS'
  | 'TIMEOUT'
  | 'INNINGS_BREAK'
  | 'DRS_REVIEW'
  | 'THIRD_UMPIRE'
  | 'HAT_TRICK'
  | 'SUPER_OVER'
  | 'RAIN_DELAY'
  | 'POWERPLAY'
  | 'MILESTONE';

export interface Player {
  id: string;
  name: string;
  role: PlayerRole;
  jerseyNumber?: number;
  battingStyle?: string;
  bowlingStyle?: string;
  photoUrl?: string;
}

export interface Team {
  id: string;
  name: string;
  shortName: string;
  accentColor: string;
  flag?: string;
  city?: string;
  players: Player[];
  createdAt: string;
}

export interface BallEvent {
  id: string;
  inningsIndex: number; // 0-based
  sequence: number;
  batterId: string;
  nonStrikerId: string;
  bowlerId: string;
  runsOffBat: number;
  extras: number;
  extraType?: ExtraType;
  isLegalDelivery: boolean;
  isWicket: boolean;
  wicketType?: WicketType;
  dismissedPlayerId?: string;
  fielderName?: string;
  commentary?: string;
  timestamp: string;
}

export interface InningsState {
  battingTeamId: string;
  bowlingTeamId: string;
  strikerId: string;
  nonStrikerId: string;
  currentBowlerId: string;
  declaredOrClosed?: boolean;
  target?: number;
  maxOvers: number;
}

export interface Match {
  id: string;
  title: string;
  venue: string;
  format: MatchFormat;
  oversPerInnings: number;
  inningsPerTeam: number;
  teamAId: string;
  teamBId: string;
  tossWinnerId: string;
  tossDecision: 'bat' | 'bowl';
  status: MatchStatus;
  currentInningsIndex: number;
  innings: InningsState[];
  balls: BallEvent[];
  resultText?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BroadcastGraphicEvent {
  id: string;
  type: BroadcastGraphicType;
  headline: string;
  subline?: string;
  meta?: string;
  accent: 'pitch' | 'amber' | 'crimson' | 'slate';
  timestamp: number;
}

export type ScorecardSize = 'md' | 'lg' | 'xl';

export interface StreamOverlaySettings {
  showScorebug: boolean;
  showTicker: boolean;
  showPartnershipBar: boolean;
  showRunRateBadge: boolean;
  lowerThirdTheme: 'obsidian' | 'pitch' | 'classic';
  scorecardThemeId?: string;
  scorecardSize?: ScorecardSize;
  powerplayLabel?: string;
}

export interface StreamSession {
  matchId: string;
  isLive: boolean;
  platform: 'link' | 'youtube' | 'facebook' | 'rtmp';
  destinationLabel: string;
  rtmpConfigured: boolean;
  youtubeUrl?: string;
  facebookUrl?: string;
  rtmpStatus?: 'idle' | 'connecting' | 'live' | 'error';
  rtmpError?: string;
  startedAt?: string;
  viewerCount: number;
  overlay: StreamOverlaySettings;
}

export type HighlightCategory = 'wicket' | 'six' | 'four' | 'milestone' | 'custom';

export interface HighlightClip {
  id: string;
  matchId: string;
  title: string;
  category: HighlightCategory;
  ballId?: string;
  overLabel: string;
  scoreLabel: string;
  durationSec: number;
  trimStartSec: number;
  trimEndSec: number;
  thumbnailUrl: string;
  createdAt: string;
  notes?: string;
}

export interface BatterStats {
  playerId: string;
  name: string;
  role: PlayerRole;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissalText: string;
  battingOrder: number;
  onStrike?: boolean;
  atCrease?: boolean;
}

export interface BowlerStats {
  playerId: string;
  name: string;
  oversDisplay: string;
  legalBalls: number;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
  dots: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  oversDisplay: string;
  batterId: string;
  batterName: string;
  dismissalText: string;
}

export interface OverSummary {
  overNumber: number;
  runs: number;
  wickets: number;
  cumulativeRuns: number;
  runRate: number;
  balls: BallEvent[];
}

export interface InningsSummary {
  inningsIndex: number;
  battingTeamId: string;
  bowlingTeamId: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  oversDisplay: string;
  runRate: number;
  target?: number;
  requiredRuns?: number;
  remainingBalls?: number;
  requiredRunRate?: number;
  extrasTotal: number;
  extrasBreakdown: {
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
  };
  boundaries: {
    fours: number;
    sixes: number;
    dots: number;
    singles: number;
    doubles: number;
    triples: number;
  };
  batters: BatterStats[];
  bowlers: BowlerStats[];
  fallOfWickets: FallOfWicket[];
  currentPartnership: {
    runs: number;
    balls: number;
    batterAId: string;
    batterAName: string;
    batterARuns: number;
    batterBId: string;
    batterBName: string;
    batterBRuns: number;
  };
  recentBalls: BallEvent[];
  currentOverBalls: BallEvent[];
  overSummaries: OverSummary[];
  freeHitActive: boolean;
  needsNextBatter: boolean;
  needsNextBowler: boolean;
  isInningsComplete: boolean;
}

export interface CareerPlayerStat {
  playerId: string;
  name: string;
  teamId: string;
  teamName: string;
  teamShort: string;
  role: PlayerRole;
  matches: number;
  inningsBatted: number;
  runs: number;
  ballsFaced: number;
  highestScore: number;
  fifties: number;
  hundreds: number;
  fours: number;
  sixes: number;
  battingAverage: number;
  strikeRate: number;
  wickets: number;
  runsConceded: number;
  ballsBowled: number;
  bestBowling: string;
  economy: number;
}

export interface AppBootstrapPayload {
  teams: Team[];
  matches: Match[];
  highlights: HighlightClip[];
  streamSessions: Record<string, StreamSession>;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  clubName?: string;
  createdAt: string;
}

export type StudioTab = 'score' | 'camera' | 'stream' | 'highlights' | 'teams';

