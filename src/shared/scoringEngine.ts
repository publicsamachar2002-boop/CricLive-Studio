import type {
  BallEvent,
  BatterStats,
  BowlerStats,
  BroadcastGraphicEvent,
  CareerPlayerStat,
  FallOfWicket,
  InningsSummary,
  Match,
  OverSummary,
  Player,
  Team,
} from './types.ts';

export function formatOvers(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return `${completedOvers}.${balls}`;
}

export function ballLabel(ball: BallEvent): string {
  if (ball.isWicket) {
    if (ball.extraType === 'WD') return 'W+WD';
    if (ball.extraType === 'NB') return 'W+NB';
    return 'W';
  }
  if (ball.extraType === 'WD') return ball.extras > 1 ? `${ball.extras}WD` : 'WD';
  if (ball.extraType === 'NB') {
    const total = ball.runsOffBat + ball.extras;
    return total > 1 ? `${total}NB` : 'NB';
  }
  if (ball.extraType === 'B') return `${ball.extras}B`;
  if (ball.extraType === 'LB') return `${ball.extras}LB`;
  return String(ball.runsOffBat);
}

export function ballRunsTotal(ball: BallEvent): number {
  return ball.runsOffBat + ball.extras;
}

export function getPlayerName(team: Team | undefined, playerId: string): string {
  if (!team || !playerId) return 'TBD';
  return team.players.find((p) => p.id === playerId)?.name ?? 'Player';
}

export function getShortName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return fullName;
  return `${parts[0][0]}. ${parts.slice(1).join(' ')}`;
}

function buildDismissalText(
  ball: BallEvent,
  bowlerName: string
): string {
  const shortBowler = getShortName(bowlerName);
  switch (ball.wicketType) {
    case 'Bowled':
      return `b ${shortBowler}`;
    case 'Caught':
      return ball.fielderName
        ? `c ${getShortName(ball.fielderName)} b ${shortBowler}`
        : `c & b ${shortBowler}`;
    case 'LBW':
      return `lbw b ${shortBowler}`;
    case 'Stumped':
      return ball.fielderName
        ? `st ${getShortName(ball.fielderName)} b ${shortBowler}`
        : `st b ${shortBowler}`;
    case 'Run Out':
      return ball.fielderName
        ? `run out (${getShortName(ball.fielderName)})`
        : 'run out';
    case 'Hit Wicket':
      return `hit wkt b ${shortBowler}`;
    default:
      return `out b ${shortBowler}`;
  }
}

export function computeInningsSummary(
  match: Match,
  inningsIndex: number,
  teamsById: Record<string, Team>
): InningsSummary {
  const inn = match.innings[inningsIndex];
  const battingTeam = teamsById[inn?.battingTeamId ?? match.teamAId];
  const bowlingTeam = teamsById[inn?.bowlingTeamId ?? match.teamBId];
  const balls = match.balls
    .filter((b) => b.inningsIndex === inningsIndex)
    .sort((a, b) => a.sequence - b.sequence);

  const playerLookup: Record<string, Player> = {};
  for (const p of battingTeam?.players ?? []) playerLookup[p.id] = p;
  for (const p of bowlingTeam?.players ?? []) playerLookup[p.id] = p;

  let totalRuns = 0;
  let wickets = 0;
  let legalBalls = 0;
  const extrasBreakdown = { wides: 0, noBalls: 0, byes: 0, legByes: 0 };
  const boundaries = { fours: 0, sixes: 0, dots: 0, singles: 0, doubles: 0, triples: 0 };

  const batterMap = new Map<string, BatterStats>();
  const ensureBatter = (playerId: string) => {
    if (!playerId) return null;
    if (!batterMap.has(playerId)) {
      const p = playerLookup[playerId];
      batterMap.set(playerId, {
        playerId,
        name: p?.name ?? 'Batter',
        role: p?.role ?? 'Batter',
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false,
        dismissalText: 'not out',
        battingOrder: batterMap.size + 1,
      });
    }
    return batterMap.get(playerId)!;
  };

  if (inn?.strikerId) ensureBatter(inn.strikerId);
  if (inn?.nonStrikerId) ensureBatter(inn.nonStrikerId);

  const bowlerMap = new Map<string, {
    playerId: string;
    name: string;
    legalBalls: number;
    runs: number;
    wickets: number;
    wides: number;
    noBalls: number;
    dots: number;
    maidens: number;
  }>();

  const ensureBowler = (playerId: string) => {
    if (!playerId) return null;
    if (!bowlerMap.has(playerId)) {
      const p = playerLookup[playerId];
      bowlerMap.set(playerId, {
        playerId,
        name: p?.name ?? 'Bowler',
        legalBalls: 0,
        runs: 0,
        wickets: 0,
        wides: 0,
        noBalls: 0,
        dots: 0,
        maidens: 0,
      });
    }
    return bowlerMap.get(playerId)!;
  };

  const fallOfWickets: FallOfWicket[] = [];
  const overBuckets = new Map<number, BallEvent[]>();
  const bowlerOverRuns = new Map<string, { bowlerId: string; runs: number; legal: number }>();

  let partnershipRuns = 0;
  let partnershipBalls = 0;
  let freeHitActive = false;

  for (const ball of balls) {
    const runs = ballRunsTotal(ball);
    totalRuns += runs;

    const overIdx = Math.floor(legalBalls / 6);
    if (!overBuckets.has(overIdx)) overBuckets.set(overIdx, []);
    overBuckets.get(overIdx)!.push(ball);

    const boKey = `${overIdx}:${ball.bowlerId}`;
    if (!bowlerOverRuns.has(boKey)) {
      bowlerOverRuns.set(boKey, { bowlerId: ball.bowlerId, runs: 0, legal: 0 });
    }
    const bo = bowlerOverRuns.get(boKey)!;

    const bat = ensureBatter(ball.batterId);
    ensureBatter(ball.nonStrikerId);
    const bowl = ensureBowler(ball.bowlerId);

    // Track extras
    if (ball.extraType === 'WD') extrasBreakdown.wides += ball.extras;
    if (ball.extraType === 'NB') extrasBreakdown.noBalls += ball.extras;
    if (ball.extraType === 'B') extrasBreakdown.byes += ball.extras;
    if (ball.extraType === 'LB') extrasBreakdown.legByes += ball.extras;

    // Batter stats
    if (bat) {
      if (ball.extraType !== 'WD') {
        bat.balls += 1;
      }
      if (ball.runsOffBat > 0) {
        bat.runs += ball.runsOffBat;
        if (ball.runsOffBat === 4) bat.fours += 1;
        if (ball.runsOffBat === 6) bat.sixes += 1;
      }
    }

    // Boundary tally
    if (ball.runsOffBat === 4) boundaries.fours += 1;
    else if (ball.runsOffBat === 6) boundaries.sixes += 1;
    else if (runs === 0 && ball.isLegalDelivery) boundaries.dots += 1;
    else if (ball.runsOffBat === 1) boundaries.singles += 1;
    else if (ball.runsOffBat === 2) boundaries.doubles += 1;
    else if (ball.runsOffBat === 3) boundaries.triples += 1;

    // Bowler stats (byes & leg byes not charged to bowler)
    const bowlerRunsThisBall =
      ball.extraType === 'B' || ball.extraType === 'LB' ? 0 : runs;
    if (bowl) {
      bowl.runs += bowlerRunsThisBall;
      bo.runs += bowlerRunsThisBall;
      if (ball.extraType === 'WD') bowl.wides += 1;
      if (ball.extraType === 'NB') bowl.noBalls += 1;
      if (ball.isLegalDelivery) {
        bowl.legalBalls += 1;
        bo.legal += 1;
        if (runs === 0) bowl.dots += 1;
      }
    }

    if (ball.isLegalDelivery) {
      legalBalls += 1;
      partnershipBalls += 1;
    }
    partnershipRuns += runs;

    // Free hit carries after no-ball
    freeHitActive = ball.extraType === 'NB';

    if (ball.isWicket) {
      wickets += 1;
      const dismissedId = ball.dismissedPlayerId || ball.batterId;
      const dismissedBatter = ensureBatter(dismissedId);
      const bowlerName = playerLookup[ball.bowlerId]?.name ?? 'Bowler';
      const dismissalText = buildDismissalText(ball, bowlerName);
      if (dismissedBatter) {
        dismissedBatter.isOut = true;
        dismissedBatter.dismissalText = dismissalText;
      }
      if (bowl && ball.wicketType !== 'Run Out') {
        bowl.wickets += 1;
      }
      fallOfWickets.push({
        wicketNumber: wickets,
        score: totalRuns,
        oversDisplay: formatOvers(legalBalls),
        batterId: dismissedId,
        batterName: dismissedBatter?.name ?? 'Batter',
        dismissalText,
      });
      partnershipRuns = 0;
      partnershipBalls = 0;
    }
  }

  // Maidens calculation
  for (const bo of bowlerOverRuns.values()) {
    if (bo.legal === 6 && bo.runs === 0) {
      const b = bowlerMap.get(bo.bowlerId);
      if (b) b.maidens += 1;
    }
  }

  const batters: BatterStats[] = Array.from(batterMap.values())
    .sort((a, b) => a.battingOrder - b.battingOrder)
    .map((b) => ({
      ...b,
      strikeRate: b.balls > 0 ? Number(((b.runs / b.balls) * 100).toFixed(1)) : 0,
      onStrike: b.playerId === inn?.strikerId && !b.isOut,
      atCrease:
        !b.isOut && (b.playerId === inn?.strikerId || b.playerId === inn?.nonStrikerId),
    }));

  const bowlers: BowlerStats[] = Array.from(bowlerMap.values()).map((b) => ({
    playerId: b.playerId,
    name: b.name,
    oversDisplay: formatOvers(b.legalBalls),
    legalBalls: b.legalBalls,
    maidens: b.maidens,
    runs: b.runs,
    wickets: b.wickets,
    economy: b.legalBalls > 0 ? Number((b.runs / (b.legalBalls / 6)).toFixed(2)) : 0,
    wides: b.wides,
    noBalls: b.noBalls,
    dots: b.dots,
  }));

  const overSummaries: OverSummary[] = [];
  let running = 0;
  const maxOverIdx = Array.from(overBuckets.keys()).reduce((m, v) => Math.max(m, v), -1);
  for (let i = 0; i <= maxOverIdx; i++) {
    const oballs = overBuckets.get(i) ?? [];
    const oruns = oballs.reduce((s, b) => s + ballRunsTotal(b), 0);
    const owkts = oballs.filter((b) => b.isWicket).length;
    running += oruns;
    overSummaries.push({
      overNumber: i + 1,
      runs: oruns,
      wickets: owkts,
      cumulativeRuns: running,
      runRate: Number((running / (i + 1)).toFixed(2)),
      balls: oballs,
    });
  }

  const maxLegalBalls = (inn?.maxOvers ?? match.oversPerInnings) * 6;
  const runRate = legalBalls > 0 ? Number((totalRuns / (legalBalls / 6)).toFixed(2)) : 0;
  const target = inn?.target;
  const requiredRuns = target !== undefined ? Math.max(0, target - totalRuns) : undefined;
  const remainingBalls = Math.max(0, maxLegalBalls - legalBalls);
  const requiredRunRate =
    target !== undefined && requiredRuns !== undefined
      ? remainingBalls > 0
        ? Number((requiredRuns / (remainingBalls / 6)).toFixed(2))
        : requiredRuns > 0
          ? 99.9
          : 0
      : undefined;

  const extrasTotal =
    extrasBreakdown.wides +
    extrasBreakdown.noBalls +
    extrasBreakdown.byes +
    extrasBreakdown.legByes;

  const maxWickets = Math.max(1, (battingTeam?.players.length ?? 11) - 1);
  const isAllOut = wickets >= maxWickets;
  const isOversDone = legalBalls >= maxLegalBalls && maxLegalBalls > 0;
  const isTargetReached = target !== undefined && totalRuns >= target;
  const isInningsComplete = Boolean(
    inn?.declaredOrClosed || isAllOut || isOversDone || isTargetReached
  );

  // Current over balls
  const currentOverIdx =
    legalBalls > 0 && legalBalls % 6 === 0 && balls.length > 0
      ? Math.floor((legalBalls - 1) / 6)
      : Math.floor(legalBalls / 6);
  const currentOverBalls =
    isInningsComplete || (legalBalls > 0 && legalBalls % 6 === 0)
      ? overBuckets.get(Math.floor((legalBalls - 1) / 6)) ?? []
      : overBuckets.get(currentOverIdx) ?? [];

  const strikerStats = batters.find((b) => b.playerId === inn?.strikerId);
  const nonStrikerStats = batters.find((b) => b.playerId === inn?.nonStrikerId);
  const needsNextBatter =
    !isInningsComplete && (!inn?.strikerId || Boolean(strikerStats?.isOut) || !inn?.nonStrikerId || Boolean(nonStrikerStats?.isOut));

  const lastBall = balls[balls.length - 1];
  const needsNextBowler =
    !isInningsComplete &&
    balls.length > 0 &&
    legalBalls > 0 &&
    legalBalls % 6 === 0 &&
    lastBall?.isLegalDelivery &&
    lastBall.bowlerId === inn?.currentBowlerId;

  return {
    inningsIndex,
    battingTeamId: inn?.battingTeamId ?? match.teamAId,
    bowlingTeamId: inn?.bowlingTeamId ?? match.teamBId,
    totalRuns,
    wickets,
    legalBalls,
    oversDisplay: formatOvers(legalBalls),
    runRate,
    target,
    requiredRuns,
    remainingBalls,
    requiredRunRate,
    extrasTotal,
    extrasBreakdown,
    boundaries,
    batters,
    bowlers,
    fallOfWickets,
    currentPartnership: {
      runs: partnershipRuns,
      balls: partnershipBalls,
      batterAId: inn?.strikerId ?? '',
      batterAName: strikerStats?.name ?? 'Batter',
      batterARuns: strikerStats?.runs ?? 0,
      batterBId: inn?.nonStrikerId ?? '',
      batterBName: nonStrikerStats?.name ?? 'Batter',
      batterBRuns: nonStrikerStats?.runs ?? 0,
    },
    recentBalls: balls.slice(-12),
    currentOverBalls,
    overSummaries,
    freeHitActive,
    needsNextBatter,
    needsNextBowler,
    isInningsComplete,
  };
}

export function detectGraphicForBall(
  prevSummary: InningsSummary,
  nextSummary: InningsSummary,
  ball: BallEvent,
  teamsById: Record<string, Team>
): BroadcastGraphicEvent | null {
  const battingTeam = teamsById[nextSummary.battingTeamId];
  const bowlingTeam = teamsById[nextSummary.bowlingTeamId];
  const batterName = getPlayerName(battingTeam, ball.batterId);
  const bowlerName = getPlayerName(bowlingTeam, ball.bowlerId);
  const now = Date.now();

  if (ball.isWicket) {
    const dismissedName = getPlayerName(battingTeam, ball.dismissedPlayerId || ball.batterId);
    const prevRecent = prevSummary.recentBalls;
    const lastTwoWickets =
      prevRecent.length >= 2 &&
      prevRecent[prevRecent.length - 1]?.isWicket &&
      prevRecent[prevRecent.length - 2]?.isWicket &&
      prevRecent[prevRecent.length - 1]?.bowlerId === ball.bowlerId &&
      prevRecent[prevRecent.length - 2]?.bowlerId === ball.bowlerId;
    if (lastTwoWickets) {
      return {
        id: `gfx-${now}`,
        type: 'HAT_TRICK',
        headline: 'HAT-TRICK!',
        subline: `${getShortName(bowlerName)} takes 3 in 3!`,
        meta: `${dismissedName} · ${nextSummary.totalRuns}/${nextSummary.wickets}`,
        accent: 'crimson',
        timestamp: now,
      };
    }
    return {
      id: `gfx-${now}`,
      type: 'WICKET',
      headline: 'WICKET!',
      subline: `${dismissedName} · ${ball.wicketType ?? 'Out'}`,
      meta: `${nextSummary.totalRuns}/${nextSummary.wickets} (${nextSummary.oversDisplay})`,
      accent: 'crimson',
      timestamp: now,
    };
  }

  // Check milestone 100 / 50 for batter
  const prevBat = prevSummary.batters.find((b) => b.playerId === ball.batterId);
  const nextBat = nextSummary.batters.find((b) => b.playerId === ball.batterId);
  if (prevBat && nextBat) {
    if (prevBat.runs < 100 && nextBat.runs >= 100) {
      return {
        id: `gfx-${now}`,
        type: 'CENTURY',
        headline: 'CENTURY! 100',
        subline: `${batterName} reaches ${nextBat.runs}* (${nextBat.balls}b)`,
        meta: `${nextBat.fours} fours · ${nextBat.sixes} sixes`,
        accent: 'amber',
        timestamp: now,
      };
    }
    if (prevBat.runs < 50 && nextBat.runs >= 50) {
      return {
        id: `gfx-${now}`,
        type: 'FIFTY',
        headline: 'HALF CENTURY! 50',
        subline: `${batterName} reaches ${nextBat.runs}* (${nextBat.balls}b)`,
        meta: `SR ${nextBat.strikeRate}`,
        accent: 'amber',
        timestamp: now,
      };
    }
  }

  // Check SIX & FOUR before team milestone so big shots always celebrate loudly
  if (ball.runsOffBat === 6) {
    return {
      id: `gfx-${now}`,
      type: 'SIX',
      headline: 'SIX!',
      subline: `${batterName} smashes a MAXIMUM!`,
      meta: `Off ${getShortName(bowlerName)} · ${nextSummary.totalRuns}/${nextSummary.wickets} (${nextSummary.oversDisplay})`,
      accent: 'amber',
      timestamp: now,
    };
  }

  if (ball.runsOffBat === 4) {
    return {
      id: `gfx-${now}`,
      type: 'FOUR',
      headline: 'FOUR!',
      subline: `${batterName} cracks a boundary!`,
      meta: `Off ${getShortName(bowlerName)} · ${nextSummary.totalRuns}/${nextSummary.wickets} (${nextSummary.oversDisplay})`,
      accent: 'pitch',
      timestamp: now,
    };
  }

  // Team milestone celebrations (50, 100, 150, 200, 250, 300)
  for (const ms of [300, 250, 200, 150, 100, 50]) {
    if (prevSummary.totalRuns < ms && nextSummary.totalRuns >= ms) {
      return {
        id: `gfx-${now}`,
        type: 'MILESTONE',
        headline: `${battingTeam?.shortName ?? 'TEAM'} ${ms} UP!`,
        subline: `Team brings up ${ms} in ${nextSummary.oversDisplay} overs`,
        meta: `CRR ${nextSummary.runRate.toFixed(2)} · ${nextSummary.totalRuns}/${nextSummary.wickets}`,
        accent: 'amber',
        timestamp: now,
      };
    }
  }

  if (ball.extraType === 'NB') {
    return {
      id: `gfx-${now}`,
      type: 'FREE_HIT',
      headline: 'FREE HIT',
      subline: `No-ball by ${getShortName(bowlerName)}`,
      meta: 'Next delivery is a Free Hit',
      accent: 'amber',
      timestamp: now,
    };
  }

  if (
    ball.isLegalDelivery &&
    nextSummary.legalBalls > 0 &&
    nextSummary.legalBalls % 6 === 0 &&
    !nextSummary.isInningsComplete
  ) {
    const overNum = nextSummary.legalBalls / 6;
    const overSummary = nextSummary.overSummaries[overNum - 1];
    return {
      id: `gfx-${now}`,
      type: 'OVER_COMPLETE',
      headline: `END OF OVER ${overNum}`,
      subline: `${overSummary?.runs ?? 0} runs · ${overSummary?.wickets ?? 0} wkt`,
      meta: `${battingTeam?.shortName ?? ''} ${nextSummary.totalRuns}/${nextSummary.wickets} · CRR ${nextSummary.runRate}`,
      accent: 'slate',
      timestamp: now,
    };
  }

  return null;
}

export function computeCareerStats(
  teams: Team[],
  matches: Match[]
): CareerPlayerStat[] {
  const teamsById = Object.fromEntries(teams.map((t) => [t.id, t]));
  const map = new Map<string, {
    stat: CareerPlayerStat;
    matchIds: Set<string>;
    dismissals: number;
    bestW: number;
    bestR: number;
  }>();

  for (const team of teams) {
    for (const p of team.players) {
      map.set(p.id, {
        stat: {
          playerId: p.id,
          name: p.name,
          teamId: team.id,
          teamName: team.name,
          teamShort: team.shortName,
          role: p.role,
          matches: 0,
          inningsBatted: 0,
          runs: 0,
          ballsFaced: 0,
          highestScore: 0,
          fifties: 0,
          hundreds: 0,
          fours: 0,
          sixes: 0,
          battingAverage: 0,
          strikeRate: 0,
          wickets: 0,
          runsConceded: 0,
          ballsBowled: 0,
          bestBowling: '0/0',
          economy: 0,
        },
        matchIds: new Set(),
        dismissals: 0,
        bestW: -1,
        bestR: 9999,
      });
    }
  }

  for (const match of matches) {
    for (let i = 0; i < match.innings.length; i++) {
      const summary = computeInningsSummary(match, i, teamsById);
      for (const b of summary.batters) {
        const entry = map.get(b.playerId);
        if (!entry) continue;
        entry.matchIds.add(match.id);
        if (b.balls > 0 || b.isOut) entry.stat.inningsBatted += 1;
        entry.stat.runs += b.runs;
        entry.stat.ballsFaced += b.balls;
        entry.stat.fours += b.fours;
        entry.stat.sixes += b.sixes;
        if (b.runs > entry.stat.highestScore) entry.stat.highestScore = b.runs;
        if (b.runs >= 100) entry.stat.hundreds += 1;
        else if (b.runs >= 50) entry.stat.fifties += 1;
        if (b.isOut) entry.dismissals += 1;
      }

      for (const bw of summary.bowlers) {
        const entry = map.get(bw.playerId);
        if (!entry) continue;
        entry.matchIds.add(match.id);
        entry.stat.wickets += bw.wickets;
        entry.stat.runsConceded += bw.runs;
        entry.stat.ballsBowled += bw.legalBalls;
        if (
          bw.wickets > entry.bestW ||
          (bw.wickets === entry.bestW && bw.runs < entry.bestR)
        ) {
          entry.bestW = bw.wickets;
          entry.bestR = bw.runs;
          entry.stat.bestBowling = `${bw.wickets}/${bw.runs}`;
        }
      }
    }
  }

  return Array.from(map.values()).map(({ stat, matchIds, dismissals }) => ({
    ...stat,
    matches: matchIds.size,
    battingAverage:
      dismissals > 0
        ? Number((stat.runs / dismissals).toFixed(1))
        : stat.runs,
    strikeRate:
      stat.ballsFaced > 0
        ? Number(((stat.runs / stat.ballsFaced) * 100).toFixed(1))
        : 0,
    economy:
      stat.ballsBowled > 0
        ? Number((stat.runsConceded / (stat.ballsBowled / 6)).toFixed(2))
        : 0,
  }));
}

export function computeResultText(
  match: Match,
  teamsById: Record<string, Team>
): string {
  if (match.innings.length < 2) return 'Match in progress';
  const inn1 = computeInningsSummary(match, 0, teamsById);
  const inn2 = computeInningsSummary(match, 1, teamsById);
  const t1 = teamsById[inn1.battingTeamId];
  const t2 = teamsById[inn2.battingTeamId];
  const maxWkts = Math.max(1, (t2?.players.length ?? 11) - 1);

  if (inn2.totalRuns > inn1.totalRuns) {
    const wktsLeft = Math.max(1, maxWkts - inn2.wickets);
    return `${t2?.name ?? 'Chasing Team'} won by ${wktsLeft} ${wktsLeft === 1 ? 'wicket' : 'wickets'}`;
  }
  if (inn2.isInningsComplete && inn2.totalRuns < inn1.totalRuns) {
    const diff = inn1.totalRuns - inn2.totalRuns;
    return `${t1?.name ?? 'Defending Team'} won by ${diff} ${diff === 1 ? 'run' : 'runs'}`;
  }
  if (inn2.isInningsComplete && inn2.totalRuns === inn1.totalRuns) {
    return 'Match Tied';
  }
  const req = Math.max(0, inn1.totalRuns + 1 - inn2.totalRuns);
  return `${t2?.shortName ?? 'BAT'} need ${req} runs in ${inn2.remainingBalls ?? 0} balls`;
}
