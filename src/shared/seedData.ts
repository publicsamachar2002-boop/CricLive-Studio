import type { BallEvent, HighlightClip, Match, StreamSession, Team } from './types.ts';

const GROUND_IMG = '/src/assets/images/cricket_ground_feed_1797914257809.jpg';
const SIX_IMG = '/src/assets/images/cricket_six_moment_1797914257083.jpg';
const WICKET_IMG = '/src/assets/images/cricket_wicket_moment_1797914258100.jpg';

export const DEFAULT_THUMBNAILS = {
  ground: GROUND_IMG,
  six: SIX_IMG,
  wicket: WICKET_IMG,
};

export interface DatabaseState {
  teams: Team[];
  matches: Match[];
  highlights: HighlightClip[];
  streamSessions: Record<string, StreamSession>;
}

export function createSeedDatabase(): DatabaseState {
  const now = new Date().toISOString();

  const teams: Team[] = [
    {
      id: 'team-riverside',
      name: 'Riverside Strikers',
      shortName: 'RVS',
      accentColor: '#16A34A',
      city: 'East Park',
      createdAt: now,
      players: [
        { id: 'p-rvs-1', name: 'Aarav Mehta', role: 'Batter', jerseyNumber: 7, battingStyle: 'RHB' },
        { id: 'p-rvs-2', name: 'Liam Gallagher', role: 'Wicketkeeper', jerseyNumber: 12, battingStyle: 'LHB' },
        { id: 'p-rvs-3', name: 'Rohan Sharma', role: 'All-Rounder', jerseyNumber: 18, battingStyle: 'RHB', bowlingStyle: 'RM' },
        { id: 'p-rvs-4', name: 'Karan Patel', role: 'Batter', jerseyNumber: 45, battingStyle: 'RHB' },
        { id: 'p-rvs-5', name: 'Marcus Reid', role: 'All-Rounder', jerseyNumber: 33, battingStyle: 'LHB', bowlingStyle: 'LAO' },
        { id: 'p-rvs-6', name: 'Devon Brooks', role: 'Bowler', jerseyNumber: 9, bowlingStyle: 'RFM' },
        { id: 'p-rvs-7', name: 'Siddharth Rao', role: 'Bowler', jerseyNumber: 24, bowlingStyle: 'LB' },
        { id: 'p-rvs-8', name: 'Owen Carter', role: 'Bowler', jerseyNumber: 55, bowlingStyle: 'RF' },
      ],
    },
    {
      id: 'team-oakridge',
      name: 'Oakridge Royals',
      shortName: 'OKR',
      accentColor: '#F59E0B',
      city: 'West Oval',
      createdAt: now,
      players: [
        { id: 'p-okr-1', name: 'Vikram Singh', role: 'Batter', jerseyNumber: 10, battingStyle: 'RHB' },
        { id: 'p-okr-2', name: 'Noah Bennett', role: 'All-Rounder', jerseyNumber: 21, battingStyle: 'RHB', bowlingStyle: 'OB' },
        { id: 'p-okr-3', name: 'Tariq Hassan', role: 'Wicketkeeper', jerseyNumber: 1, battingStyle: 'LHB' },
        { id: 'p-okr-4', name: 'Priyansh Nair', role: 'Batter', jerseyNumber: 88, battingStyle: 'LHB' },
        { id: 'p-okr-5', name: 'Daniel Morales', role: 'All-Rounder', jerseyNumber: 14, battingStyle: 'RHB', bowlingStyle: 'RFM' },
        { id: 'p-okr-6', name: 'Harsh Verma', role: 'Bowler', jerseyNumber: 99, bowlingStyle: 'RF' },
        { id: 'p-okr-7', name: 'James Cooper', role: 'Bowler', jerseyNumber: 6, bowlingStyle: 'SLA' },
        { id: 'p-okr-8', name: 'Adil Khan', role: 'Bowler', jerseyNumber: 17, bowlingStyle: 'RFM' },
      ],
    },
  ];

  // Live T20 match — Innings 2 chase in progress (4.2 overs played after OKR set 148/6)
  const rawBalls: Array<Omit<BallEvent, 'id' | 'sequence' | 'timestamp'>> = [
    // Innings 1: Oakridge Royals (abbreviated 10-over highlight match for super clean charts)
    { inningsIndex: 0, batterId: 'p-okr-1', nonStrikerId: 'p-okr-2', bowlerId: 'p-rvs-6', runsOffBat: 4, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 0, batterId: 'p-okr-1', nonStrikerId: 'p-okr-2', bowlerId: 'p-rvs-6', runsOffBat: 1, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 0, batterId: 'p-okr-2', nonStrikerId: 'p-okr-1', bowlerId: 'p-rvs-6', runsOffBat: 0, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 0, batterId: 'p-okr-2', nonStrikerId: 'p-okr-1', bowlerId: 'p-rvs-6', runsOffBat: 6, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 0, batterId: 'p-okr-2', nonStrikerId: 'p-okr-1', bowlerId: 'p-rvs-6', runsOffBat: 1, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 0, batterId: 'p-okr-1', nonStrikerId: 'p-okr-2', bowlerId: 'p-rvs-6', runsOffBat: 2, extras: 0, isLegalDelivery: true, isWicket: false },

    { inningsIndex: 0, batterId: 'p-okr-2', nonStrikerId: 'p-okr-1', bowlerId: 'p-rvs-7', runsOffBat: 0, extras: 0, isLegalDelivery: true, isWicket: true, wicketType: 'Caught', dismissedPlayerId: 'p-okr-2', fielderName: 'Karan Patel' },
    { inningsIndex: 0, batterId: 'p-okr-3', nonStrikerId: 'p-okr-1', bowlerId: 'p-rvs-7', runsOffBat: 1, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 0, batterId: 'p-okr-1', nonStrikerId: 'p-okr-3', bowlerId: 'p-rvs-7', runsOffBat: 4, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 0, batterId: 'p-okr-1', nonStrikerId: 'p-okr-3', bowlerId: 'p-rvs-7', runsOffBat: 0, extras: 1, extraType: 'WD', isLegalDelivery: false, isWicket: false },
    { inningsIndex: 0, batterId: 'p-okr-1', nonStrikerId: 'p-okr-3', bowlerId: 'p-rvs-7', runsOffBat: 2, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 0, batterId: 'p-okr-1', nonStrikerId: 'p-okr-3', bowlerId: 'p-rvs-7', runsOffBat: 6, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 0, batterId: 'p-okr-1', nonStrikerId: 'p-okr-3', bowlerId: 'p-rvs-7', runsOffBat: 1, extras: 0, isLegalDelivery: true, isWicket: false },

    { inningsIndex: 0, batterId: 'p-okr-1', nonStrikerId: 'p-okr-3', bowlerId: 'p-rvs-8', runsOffBat: 4, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 0, batterId: 'p-okr-1', nonStrikerId: 'p-okr-3', bowlerId: 'p-rvs-8', runsOffBat: 1, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 0, batterId: 'p-okr-3', nonStrikerId: 'p-okr-1', bowlerId: 'p-rvs-8', runsOffBat: 4, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 0, batterId: 'p-okr-3', nonStrikerId: 'p-okr-1', bowlerId: 'p-rvs-8', runsOffBat: 0, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 0, batterId: 'p-okr-3', nonStrikerId: 'p-okr-1', bowlerId: 'p-rvs-8', runsOffBat: 6, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 0, batterId: 'p-okr-3', nonStrikerId: 'p-okr-1', bowlerId: 'p-rvs-8', runsOffBat: 0, extras: 0, isLegalDelivery: true, isWicket: true, wicketType: 'Bowled', dismissedPlayerId: 'p-okr-3' },

    // Innings 2: Riverside Strikers chasing 48 in 5 overs (or 10 ov custom) — currently 26/1 after 1.4 overs
    { inningsIndex: 1, batterId: 'p-rvs-1', nonStrikerId: 'p-rvs-2', bowlerId: 'p-okr-6', runsOffBat: 4, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 1, batterId: 'p-rvs-1', nonStrikerId: 'p-rvs-2', bowlerId: 'p-okr-6', runsOffBat: 6, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 1, batterId: 'p-rvs-1', nonStrikerId: 'p-rvs-2', bowlerId: 'p-okr-6', runsOffBat: 1, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 1, batterId: 'p-rvs-2', nonStrikerId: 'p-rvs-1', bowlerId: 'p-okr-6', runsOffBat: 0, extras: 0, isLegalDelivery: true, isWicket: true, wicketType: 'LBW', dismissedPlayerId: 'p-rvs-2' },
    { inningsIndex: 1, batterId: 'p-rvs-3', nonStrikerId: 'p-rvs-1', bowlerId: 'p-okr-6', runsOffBat: 2, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 1, batterId: 'p-rvs-3', nonStrikerId: 'p-rvs-1', bowlerId: 'p-okr-6', runsOffBat: 4, extras: 0, isLegalDelivery: true, isWicket: false },

    { inningsIndex: 1, batterId: 'p-rvs-1', nonStrikerId: 'p-rvs-3', bowlerId: 'p-okr-7', runsOffBat: 1, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 1, batterId: 'p-rvs-3', nonStrikerId: 'p-rvs-1', bowlerId: 'p-okr-7', runsOffBat: 0, extras: 1, extraType: 'WD', isLegalDelivery: false, isWicket: false },
    { inningsIndex: 1, batterId: 'p-rvs-3', nonStrikerId: 'p-rvs-1', bowlerId: 'p-okr-7', runsOffBat: 6, extras: 0, isLegalDelivery: true, isWicket: false },
    { inningsIndex: 1, batterId: 'p-rvs-3', nonStrikerId: 'p-rvs-1', bowlerId: 'p-okr-7', runsOffBat: 1, extras: 0, isLegalDelivery: true, isWicket: false },
  ];

  const baseTs = Date.now() - 1000 * 60 * 32;
  const balls: BallEvent[] = rawBalls.map((b, idx) => ({
    ...b,
    id: `ball-seed-${idx + 1}`,
    sequence: idx + 1,
    timestamp: new Date(baseTs + idx * 45_000).toISOString(),
  }));

  const liveMatch: Match = {
    id: 'match-friday-lights',
    title: 'Friday Floodlight Cup — Final',
    venue: 'East Park Turf Ground',
    format: 'CUSTOM',
    oversPerInnings: 5,
    inningsPerTeam: 1,
    teamAId: 'team-oakridge',
    teamBId: 'team-riverside',
    tossWinnerId: 'team-oakridge',
    tossDecision: 'bat',
    status: 'live',
    currentInningsIndex: 1,
    innings: [
      {
        battingTeamId: 'team-oakridge',
        bowlingTeamId: 'team-riverside',
        strikerId: 'p-okr-1',
        nonStrikerId: 'p-okr-4',
        currentBowlerId: 'p-rvs-8',
        declaredOrClosed: true,
        maxOvers: 5,
      },
      {
        battingTeamId: 'team-riverside',
        bowlingTeamId: 'team-oakridge',
        strikerId: 'p-rvs-1',
        nonStrikerId: 'p-rvs-3',
        currentBowlerId: 'p-okr-7',
        target: 45,
        maxOvers: 5,
      },
    ],
    balls,
    createdAt: new Date(baseTs).toISOString(),
    updatedAt: now,
  };

  const highlights: HighlightClip[] = [
    {
      id: 'hl-seed-1',
      matchId: liveMatch.id,
      title: 'Rohan Sharma launches a towering SIX',
      category: 'six',
      ballId: 'ball-seed-28',
      overLabel: '1.2 ov',
      scoreLabel: '25/1',
      durationSec: 12,
      trimStartSec: 2,
      trimEndSec: 10,
      thumbnailUrl: SIX_IMG,
      createdAt: new Date(baseTs + 28 * 45_000).toISOString(),
      notes: 'Clean lofted drive straight over mid-wicket under floodlights.',
    },
    {
      id: 'hl-seed-2',
      matchId: liveMatch.id,
      title: 'Harsh Verma traps Gallagher LBW',
      category: 'wicket',
      ballId: 'ball-seed-23',
      overLabel: '0.4 ov',
      scoreLabel: '11/1',
      durationSec: 10,
      trimStartSec: 1,
      trimEndSec: 9,
      thumbnailUrl: WICKET_IMG,
      createdAt: new Date(baseTs + 23 * 45_000).toISOString(),
      notes: 'Full yorker nipping back into the pads.',
    },
    {
      id: 'hl-seed-3',
      matchId: liveMatch.id,
      title: 'Owen Carter knocks over Hassan stumps',
      category: 'wicket',
      ballId: 'ball-seed-19',
      overLabel: '2.6 ov',
      scoreLabel: '44/2',
      durationSec: 11,
      trimStartSec: 0,
      trimEndSec: 11,
      thumbnailUrl: WICKET_IMG,
      createdAt: new Date(baseTs + 19 * 45_000).toISOString(),
      notes: 'Middle stump cartwheeling at the death of the first innings.',
    },
  ];

  const streamSessions: Record<string, StreamSession> = {
    [liveMatch.id]: {
      matchId: liveMatch.id,
      isLive: false,
      platform: 'link',
      destinationLabel: 'Live Score Link',
      rtmpConfigured: false,
      viewerCount: 0,
      overlay: {
        showScorebug: true,
        showTicker: true,
        showPartnershipBar: true,
        showRunRateBadge: true,
        lowerThirdTheme: 'obsidian',
      },
    },
  };

  return {
    teams,
    matches: [liveMatch],
    highlights,
    streamSessions,
  };
}
