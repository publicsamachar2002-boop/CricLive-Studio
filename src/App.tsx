import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ClipboardList,
  Film,
  Radio,
  Share2,
  UserCircle,
  Users,
} from 'lucide-react';
import type {
  AppBootstrapPayload,
  AuthUser,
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
  StudioTab,
  Team,
  WicketType,
} from './shared/types.ts';
import { ballLabel, computeInningsSummary } from './shared/scoringEngine.ts';
import { getLiveMatchShareUrl, shareLinkNativeOrCopy } from './shared/shareLinks.ts';
import {
  applyLocalAction,
  applyLocalBall,
  applyLocalCreateMatch,
  applyLocalCreateTeam,
  applyLocalStreamPatch,
  applyLocalUndo,
  loadLocalDb,
  saveLocalDb,
} from './shared/localFallback.ts';
import type { DatabaseState } from './shared/seedData.ts';
import {
  getActiveLocalUser,
  localDeleteAccount,
  localLogin,
  localLogout,
  localSignUp,
} from './shared/localAuth.ts';
import { useMatchSocket } from './hooks/useMatchSocket.ts';
import { OfflineIndicator, PWAInstallButton } from './components/PWAWidgets.tsx';
import { BroadcastGraphicOverlay } from './components/BroadcastScorebug.tsx';
import { ScoringDashboard } from './components/ScoringDashboard.tsx';
import { CameraBroadcastView } from './components/CameraBroadcastView.tsx';
import { StreamControlView } from './components/StreamControlView.tsx';
import { HighlightsView } from './components/HighlightsView.tsx';
import { TeamsView } from './components/TeamsView.tsx';
import { LiveViewerPage } from './components/LiveViewerPage.tsx';
import { AdSlotBanner } from './components/AdSlotBanner.tsx';
import { AccountLegalModal, type AccountLegalTab } from './components/AccountLegalModal.tsx';
import { DEFAULT_YOUTUBE_RTMP_URL } from './shared/youtube.ts';
import { useAiCommentary, type CommentaryContextPayload } from './hooks/useAiCommentary.ts';
import { AiCommentaryPanel } from './components/AiCommentaryPanel.tsx';

const DEFAULT_OVERLAY: StreamOverlaySettings = {
  showScorebug: true,
  showTicker: true,
  showPartnershipBar: true,
  showRunRateBadge: true,
  lowerThirdTheme: 'obsidian',
  scorecardThemeId: 'hotstar-midnight',
  scorecardSize: 'lg',
};

export default function App() {
  const [viewerMatchId, setViewerMatchId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('live');
  });

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<StudioTab>('score');

  const [teams, setTeams] = useState<Team[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [highlights, setHighlights] = useState<HighlightClip[]>([]);
  const [streamSessions, setStreamSessions] = useState<Record<string, StreamSession>>({});
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [activeGraphic, setActiveGraphic] = useState<BroadcastGraphicEvent | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [standaloneMode, setStandaloneMode] = useState(false);
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<AccountLegalTab>('account');
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  // Kept strictly in memory — NEVER saved to localStorage or server JSON DB
  const [rtmpUrl, setRtmpUrl] = useState<string>(DEFAULT_YOUTUBE_RTMP_URL);
  const [streamKey, setStreamKey] = useState<string>('');
  const localDbRef = useRef<DatabaseState | null>(null);
  const aiComm = useAiCommentary();

  const openLegalModal = (target: AccountLegalTab) => {
    setLegalModalTab(target);
    setLegalModalOpen(true);
  };

  const graphicTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  const flashGraphic = useCallback((graphic: BroadcastGraphicEvent) => {
    setActiveGraphic(graphic);
    if (graphicTimerRef.current !== null) window.clearTimeout(graphicTimerRef.current);
    graphicTimerRef.current = window.setTimeout(() => {
      setActiveGraphic((cur) => (cur?.id === graphic.id ? null : cur));
    }, 3300);
  }, []);

  const hydrateFromState = useCallback((data: DatabaseState) => {
    setTeams(data.teams);
    setMatches(data.matches);
    setHighlights(data.highlights);
    setStreamSessions(data.streamSessions);
    setActiveMatchId((cur) =>
      cur && data.matches.some((m) => m.id === cur) ? cur : data.matches[0]?.id ?? null
    );
  }, []);

  const fetchBootstrap = useCallback(async () => {
    try {
      setLoadError(null);
      const res = await fetch('/api/bootstrap');
      const contentType = res.headers.get('content-type') ?? '';
      if (!res.ok || !contentType.includes('application/json')) {
        throw new Error('Standalone APK environment');
      }
      const data = (await res.json()) as AppBootstrapPayload;
      setStandaloneMode(false);
      hydrateFromState(data);
    } catch {
      // Inside a standalone Android APK or offline environment without the Express server,
      // seamlessly run against localStorage so every scoring & camera feature works immediately.
      const local = loadLocalDb();
      localDbRef.current = local;
      setStandaloneMode(true);
      setAuthUser(getActiveLocalUser());
      hydrateFromState(local);
    } finally {
      setLoading(false);
    }
  }, [hydrateFromState]);

  useEffect(() => {
    if (!viewerMatchId) {
      fetchBootstrap();
    }
  }, [viewerMatchId, fetchBootstrap]);

  const upsertMatch = useCallback((updated: Match) => {
    setMatches((prev) => {
      const idx = prev.findIndex((m) => m.id === updated.id);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  }, []);

  // Real WebSocket live sync for studio desk (disabled in standalone offline APK mode)
  const { status: socketStatus } = useMatchSocket({
    matchId: viewerMatchId || standaloneMode ? null : activeMatchId,
    role: 'studio',
    onInitPayload: (payload) => {
      setTeams(payload.teams);
      upsertMatch(payload.match);
    },
    onMatchState: upsertMatch,
    onGraphic: flashGraphic,
    onStreamStatus: (session) =>
      setStreamSessions((prev) => ({ ...prev, [session.matchId]: session })),
    onHighlightCreated: (clip) =>
      setHighlights((prev) => (prev.some((h) => h.id === clip.id) ? prev : [clip, ...prev])),
    onViewerCount: (count) => {
      if (!activeMatchId) return;
      setStreamSessions((prev) => ({
        ...prev,
        [activeMatchId]: {
          ...(prev[activeMatchId] ?? {
            matchId: activeMatchId,
            isLive: false,
            platform: 'link',
            destinationLabel: 'Live Score Link',
            rtmpConfigured: false,
            viewerCount: count,
            overlay: DEFAULT_OVERLAY,
          }),
          viewerCount: count,
        },
      }));
    },
  });

  const teamsById = useMemo(
    () => Object.fromEntries(teams.map((t) => [t.id, t])),
    [teams]
  );

  const activeMatch = useMemo(
    () => matches.find((m) => m.id === activeMatchId) ?? matches[0] ?? null,
    [matches, activeMatchId]
  );

  const summary = useMemo(
    () =>
      activeMatch
        ? computeInningsSummary(activeMatch, activeMatch.currentInningsIndex, teamsById)
        : null,
    [activeMatch, teamsById]
  );

  const activeStreamSession: StreamSession = useMemo(
    () =>
      (activeMatch && streamSessions[activeMatch.id]) || {
        matchId: activeMatch?.id ?? '',
        isLive: false,
        platform: 'link',
        destinationLabel: 'Live Score Link',
        rtmpConfigured: false,
        viewerCount: 0,
        overlay: DEFAULT_OVERLAY,
      },
    [activeMatch, streamSessions]
  );

  const activeHighlights = useMemo(
    () => highlights.filter((h) => h.matchId === activeMatch?.id),
    [highlights, activeMatch]
  );

  // If URL has ?live=<matchId>, render clean spectator Live Score Link page
  if (viewerMatchId) {
    return (
      <LiveViewerPage
        matchId={viewerMatchId}
        onExit={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('live');
          window.history.replaceState({}, '', url.pathname + url.search);
          setViewerMatchId(null);
        }}
      />
    );
  }

  const getLocalDb = (): DatabaseState => {
    const db = localDbRef.current ?? loadLocalDb();
    localDbRef.current = db;
    return db;
  };

  const buildCommentaryContext = useCallback(
    (m: Match): CommentaryContextPayload => {
      const s = computeInningsSummary(m, m.currentInningsIndex, teamsById);
      const inn = m.innings[m.currentInningsIndex];
      const batTeam = teamsById[s.battingTeamId];
      const bowlTeam = teamsById[s.bowlingTeamId];
      const striker = s.batters.find((b) => b.playerId === inn?.strikerId);
      const nonStriker = s.batters.find((b) => b.playerId === inn?.nonStrikerId);
      const bowler = s.bowlers.find((b) => b.playerId === inn?.currentBowlerId);
      return {
        matchTitle: m.title,
        format: m.format,
        battingTeam: batTeam?.name ?? 'Batting Team',
        bowlingTeam: bowlTeam?.name ?? 'Bowling Team',
        score: `${s.totalRuns}/${s.wickets}`,
        overs: s.oversDisplay,
        runRate: s.runRate.toFixed(2),
        target: s.target,
        requiredRuns: s.requiredRuns,
        remainingBalls: s.remainingBalls,
        requiredRunRate: s.requiredRunRate !== undefined ? s.requiredRunRate.toFixed(2) : undefined,
        partnership: `${s.currentPartnership.runs} (${s.currentPartnership.balls})`,
        striker: striker ? `${striker.name} ${striker.runs}*(${striker.balls})` : undefined,
        nonStriker: nonStriker ? `${nonStriker.name} ${nonStriker.runs}(${nonStriker.balls})` : undefined,
        bowler: bowler ? `${bowler.name} ${bowler.wickets}-${bowler.runs} (${bowler.oversDisplay})` : undefined,
        recentBalls: s.currentOverBalls.slice(-6).map(ballLabel).join(', '),
      };
    },
    [teamsById]
  );

  const enqueueBallCommentaryForMatch = useCallback(
    (
      updatedMatch: Match,
      payload: {
        runsOffBat: number;
        extras?: number;
        extraType?: ExtraType;
        isWicket?: boolean;
        wicketType?: WicketType;
        fielderName?: string;
      }
    ) => {
      if (!aiComm.enabled) return;
      const ctx = buildCommentaryContext(updatedMatch);
      const isBig = Boolean(payload.isWicket) || payload.runsOffBat === 6 || payload.runsOffBat === 4;
      ctx.isBigMoment = isBig;
      let eventLabel = '';
      if (payload.isWicket) {
        eventLabel = `WICKET (${payload.wicketType ?? 'Out'})${payload.fielderName ? ` by ${payload.fielderName}` : ''}`;
      } else if (payload.extraType) {
        eventLabel = `${payload.extraType}${payload.runsOffBat > 0 ? ` + ${payload.runsOffBat}` : ''} (${payload.extras ?? 1} extra)`;
      } else if (payload.runsOffBat === 6) {
        eventLabel = 'SIX! 6 runs';
      } else if (payload.runsOffBat === 4) {
        eventLabel = 'FOUR! 4 runs';
      } else if (payload.runsOffBat === 0) {
        eventLabel = 'Dot ball (0 runs)';
      } else {
        eventLabel = `${payload.runsOffBat} run${payload.runsOffBat > 1 ? 's' : ''}`;
      }
      aiComm.enqueueCommentary(eventLabel, ctx);
    },
    [aiComm, buildCommentaryContext]
  );

  // ---- API Mutation Handlers (auto-route to localStorage inside standalone APK) ----
  const handleRecordBall = async (payload: {
    runsOffBat: number;
    extras?: number;
    extraType?: ExtraType;
    isWicket?: boolean;
    wicketType?: WicketType;
    dismissedPlayerId?: string;
    fielderName?: string;
    nextBatterId?: string;
  }) => {
    if (!activeMatch) return;
    if (aiComm.enabled) aiComm.unlockAudio();
    setBusy(true);
    try {
      if (standaloneMode) {
        const res = applyLocalBall(getLocalDb(), activeMatch.id, payload);
        if (res) {
          localDbRef.current = res.db;
          upsertMatch(res.match);
          if (res.graphic) flashGraphic(res.graphic);
          if (res.autoHighlight) {
            setHighlights((prev) => [res.autoHighlight!, ...prev]);
          }
          enqueueBallCommentaryForMatch(res.match, payload);
        }
        return;
      }
      const res = await fetch(`/api/matches/${activeMatch.id}/ball`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('Failed to save ball');
      const data = await res.json();
      if (data.match) {
        upsertMatch(data.match);
        enqueueBallCommentaryForMatch(data.match, payload);
      }
      if (data.graphic) flashGraphic(data.graphic);
      if (data.autoHighlight) {
        setHighlights((prev) =>
          prev.some((h) => h.id === data.autoHighlight.id)
            ? prev
            : [data.autoHighlight, ...prev]
        );
      }
    } catch {
      showToast('Could not record delivery — check connection.');
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async () => {
    if (!activeMatch) return;
    setBusy(true);
    try {
      if (standaloneMode) {
        const res = applyLocalUndo(getLocalDb(), activeMatch.id);
        if (res) {
          localDbRef.current = res.db;
          upsertMatch(res.match);
          setHighlights((prev) => prev.filter((h) => h.ballId !== res.undoneBall.id));
          showToast('Last ball undone');
        }
        return;
      }
      const res = await fetch(`/api/matches/${activeMatch.id}/undo`, { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        if (data.match) upsertMatch(data.match);
        if (data.undoneBall) {
          setHighlights((prev) => prev.filter((h) => h.ballId !== data.undoneBall.id));
        }
        showToast('Last ball undone');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAction = async (action: string, data: Record<string, unknown> = {}) => {
    if (!activeMatch) return;
    setBusy(true);
    try {
      if (standaloneMode) {
        const res = applyLocalAction(getLocalDb(), activeMatch.id, action, data);
        if (res) {
          localDbRef.current = res.db;
          upsertMatch(res.match);
          if (res.graphic) flashGraphic(res.graphic);
        }
        return;
      }
      const res = await fetch(`/api/matches/${activeMatch.id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...data }),
      });
      if (res.ok) {
        const result = await res.json();
        if (result.match) upsertMatch(result.match);
        if (result.graphic) flashGraphic(result.graphic);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEditBall = async (ballId: string, patch: Partial<BallEvent>) => {
    if (!activeMatch) return;
    if (standaloneMode) {
      const nextDb = structuredClone(getLocalDb()) as DatabaseState;
      const m = nextDb.matches.find((x) => x.id === activeMatch.id);
      const b = m?.balls.find((x) => x.id === ballId);
      if (m && b) {
        Object.assign(b, patch);
        saveLocalDb(nextDb);
        localDbRef.current = nextDb;
        upsertMatch(m);
        showToast('Delivery updated');
      }
      return;
    }
    const res = await fetch(`/api/matches/${activeMatch.id}/ball/${ballId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.match) upsertMatch(data.match);
      showToast('Delivery updated');
    }
  };

  const handleCreateHighlight = async (payload: {
    title: string;
    category: HighlightCategory;
    durationSec?: number;
    thumbnailUrl?: string;
    notes?: string;
  }) => {
    if (!activeMatch) return;
    if (standaloneMode && summary) {
      const nextDb = structuredClone(getLocalDb()) as DatabaseState;
      const clip: HighlightClip = {
        id: `hl-${Date.now().toString(36)}`,
        matchId: activeMatch.id,
        title: payload.title,
        category: payload.category,
        overLabel: `${summary.oversDisplay} ov`,
        scoreLabel: `${summary.totalRuns}/${summary.wickets}`,
        durationSec: payload.durationSec ?? 12,
        trimStartSec: 0,
        trimEndSec: payload.durationSec ?? 12,
        thumbnailUrl: payload.thumbnailUrl ?? '/src/assets/images/cricket_ground_feed_1797914257809.jpg',
        createdAt: new Date().toISOString(),
        notes: payload.notes,
      };
      nextDb.highlights.unshift(clip);
      saveLocalDb(nextDb);
      localDbRef.current = nextDb;
      setHighlights((prev) => [clip, ...prev]);
      showToast('Highlight clip saved');
      return;
    }
    const res = await fetch(`/api/matches/${activeMatch.id}/highlights`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const clip = (await res.json()) as HighlightClip;
      setHighlights((prev) => (prev.some((h) => h.id === clip.id) ? prev : [clip, ...prev]));
      showToast('Highlight clip saved');
    }
  };

  const handleUpdateHighlight = async (id: string, patch: Partial<HighlightClip>) => {
    if (!activeMatch) return;
    if (standaloneMode) {
      const nextDb = structuredClone(getLocalDb()) as DatabaseState;
      const clip = nextDb.highlights.find((h) => h.id === id);
      if (clip) {
        Object.assign(clip, patch);
        saveLocalDb(nextDb);
        localDbRef.current = nextDb;
        setHighlights((prev) => prev.map((h) => (h.id === id ? { ...clip } : h)));
        showToast('Highlight clip trimmed');
      }
      return;
    }
    const res = await fetch(`/api/matches/${activeMatch.id}/highlights/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const updated = (await res.json()) as HighlightClip;
      setHighlights((prev) => prev.map((h) => (h.id === id ? updated : h)));
      showToast('Highlight clip trimmed');
    }
  };

  const handleDeleteHighlight = async (id: string) => {
    if (!activeMatch) return;
    if (standaloneMode) {
      const nextDb = structuredClone(getLocalDb()) as DatabaseState;
      nextDb.highlights = nextDb.highlights.filter((h) => h.id !== id);
      saveLocalDb(nextDb);
      localDbRef.current = nextDb;
      setHighlights((prev) => prev.filter((h) => h.id !== id));
      return;
    }
    const res = await fetch(`/api/matches/${activeMatch.id}/highlights/${id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setHighlights((prev) => prev.filter((h) => h.id !== id));
    }
  };

  const handleUpdateStreamSession = async (patch: {
    isLive?: boolean;
    platform?: StreamSession['platform'];
    destinationLabel?: string;
    hasStreamKey?: boolean;
    youtubeUrl?: string;
    facebookUrl?: string;
    rtmpStatus?: StreamSession['rtmpStatus'];
    rtmpError?: string;
    overlay?: Partial<StreamOverlaySettings>;
  }) => {
    if (!activeMatch) return;
    if (standaloneMode) {
      const res = applyLocalStreamPatch(getLocalDb(), activeMatch.id, patch);
      localDbRef.current = res.db;
      setStreamSessions((prev) => ({ ...prev, [activeMatch.id]: res.session }));
      if (patch.isLive === true) showToast('Broadcast overlay is LIVE');
      if (patch.isLive === false) showToast('Broadcast ended');
      return;
    }
    const res = await fetch('/api/stream/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matchId: activeMatch.id, ...patch }),
    });
    if (res.ok) {
      const updated = (await res.json()) as StreamSession;
      setStreamSessions((prev) => ({ ...prev, [activeMatch.id]: updated }));
      if (patch.isLive === true) showToast('Broadcast is now LIVE');
      if (patch.isLive === false) showToast('Broadcast ended');
    }
  };

  const handleCreateTeam = async (payload: {
    name: string;
    shortName: string;
    accentColor: string;
    flag?: string;
    city?: string;
    players: Array<Omit<Player, 'id'>>;
  }): Promise<Team | null> => {
    if (standaloneMode) {
      const res = applyLocalCreateTeam(getLocalDb(), payload);
      localDbRef.current = res.db;
      setTeams((prev) => [res.team, ...prev]);
      showToast(`Created ${res.team.name}`);
      return res.team;
    }
    const res = await fetch('/api/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const created = (await res.json()) as Team;
      setTeams((prev) => [created, ...prev]);
      showToast(`Created ${created.name}`);
      return created;
    }
    return null;
  };

  const handleUpdateTeam = async (teamId: string, patch: Partial<Team>) => {
    if (standaloneMode) {
      const nextDb = structuredClone(getLocalDb()) as DatabaseState;
      const t = nextDb.teams.find((x) => x.id === teamId);
      if (t) {
        Object.assign(t, patch);
        saveLocalDb(nextDb);
        localDbRef.current = nextDb;
        setTeams((prev) => prev.map((x) => (x.id === teamId ? { ...t } : x)));
      }
      return;
    }
    const res = await fetch(`/api/teams/${teamId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const updated = (await res.json()) as Team;
      setTeams((prev) => prev.map((t) => (t.id === teamId ? updated : t)));
    }
  };

  // Rename an existing player or add a new player on the fly from Score / Camera / Wicket modals
  const handleSavePlayer = async (
    teamId: string,
    payload: { playerId?: string; name: string; role?: Player['role'] }
  ): Promise<Player | null> => {
    const cleanName = payload.name.trim().slice(0, 40);
    if (!cleanName) return null;
    const team = teams.find((t) => t.id === teamId);
    if (!team) return null;

    let savedPlayer: Player;
    let nextPlayers: Player[];
    if (payload.playerId) {
      const existing = team.players.find((p) => p.id === payload.playerId);
      if (!existing) return null;
      savedPlayer = { ...existing, name: cleanName, role: payload.role ?? existing.role };
      nextPlayers = team.players.map((p) => (p.id === payload.playerId ? savedPlayer : p));
    } else {
      savedPlayer = {
        id: `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        role: payload.role ?? 'All-Rounder',
        jerseyNumber: team.players.length + 1,
      };
      nextPlayers = [...team.players, savedPlayer];
    }

    if (standaloneMode) {
      const nextDb = structuredClone(getLocalDb()) as DatabaseState;
      const t = nextDb.teams.find((x) => x.id === teamId);
      if (t) {
        t.players = nextPlayers;
        saveLocalDb(nextDb);
        localDbRef.current = nextDb;
        setTeams((prev) => prev.map((x) => (x.id === teamId ? { ...t } : x)));
      }
      showToast(payload.playerId ? `Updated: ${cleanName}` : `Added: ${cleanName}`);
      return savedPlayer;
    }

    const res = await fetch(`/api/teams/${teamId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ players: nextPlayers }),
    });
    if (res.ok) {
      const updated = (await res.json()) as Team;
      setTeams((prev) => prev.map((t) => (t.id === teamId ? updated : t)));
      showToast(payload.playerId ? `Updated: ${cleanName}` : `Added: ${cleanName}`);
      return updated.players.find((p) => p.id === savedPlayer.id) ?? savedPlayer;
    }
    return null;
  };

  const handleCreateMatch = async (payload: {
    title: string;
    venue: string;
    format: MatchFormat;
    oversPerInnings: number;
    inningsPerTeam: number;
    teamAId: string;
    teamBId: string;
    tossWinnerId: string;
    tossDecision: 'bat' | 'bowl';
  }) => {
    if (standaloneMode) {
      const res = applyLocalCreateMatch(getLocalDb(), payload);
      localDbRef.current = res.db;
      setMatches((prev) => [res.match, ...prev]);
      setActiveMatchId(res.match.id);
      setTab('score');
      showToast(`Match started: ${res.match.title}`);
      return;
    }
    const res = await fetch('/api/matches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const created = (await res.json()) as Match;
      setMatches((prev) => [created, ...prev]);
      setActiveMatchId(created.id);
      setTab('score');
      showToast(`Match started: ${created.title}`);
    }
  };

  const handleDeleteMatch = async (matchId: string) => {
    if (standaloneMode) {
      const nextDb = structuredClone(getLocalDb()) as DatabaseState;
      nextDb.matches = nextDb.matches.filter((m) => m.id !== matchId);
      nextDb.highlights = nextDb.highlights.filter((h) => h.matchId !== matchId);
      saveLocalDb(nextDb);
      localDbRef.current = nextDb;
      setMatches((prev) => {
        const next = prev.filter((m) => m.id !== matchId);
        if (activeMatchId === matchId) setActiveMatchId(next[0]?.id ?? null);
        return next;
      });
      setHighlights((prev) => prev.filter((h) => h.matchId !== matchId));
      return;
    }
    const res = await fetch(`/api/matches/${matchId}`, { method: 'DELETE' });
    if (res.ok) {
      setMatches((prev) => {
        const next = prev.filter((m) => m.id !== matchId);
        if (activeMatchId === matchId) setActiveMatchId(next[0]?.id ?? null);
        return next;
      });
      setHighlights((prev) => prev.filter((h) => h.matchId !== matchId));
    }
  };

  const handleSignUp = async (payload: {
    name: string;
    email: string;
    password: string;
    clubName?: string;
  }) => {
    if (standaloneMode) {
      const user = await localSignUp(payload);
      setAuthUser(user);
      showToast(`Welcome, ${user.name}!`);
      return;
    }
    const res = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not create account.');
    setAuthToken(data.token);
    setAuthUser(data.user);
    showToast(`Welcome, ${data.user.name}!`);
  };

  const handleLogin = async (payload: { email: string; password: string }) => {
    if (standaloneMode) {
      const user = await localLogin(payload);
      setAuthUser(user);
      showToast(`Signed in as ${user.name}`);
      return;
    }
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Invalid email or password.');
    setAuthToken(data.token);
    setAuthUser(data.user);
    showToast(`Signed in as ${data.user.name}`);
  };

  const handleLogout = async () => {
    if (standaloneMode) {
      localLogout();
    } else if (authToken) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    setAuthToken(null);
    setAuthUser(null);
    showToast('Signed out');
  };

  const handleDeleteAccount = async () => {
    if (!authUser) return;
    if (standaloneMode) {
      localDeleteAccount(authUser.id);
    } else if (authToken) {
      const res = await fetch('/api/auth/account', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        showToast('Could not delete account');
        return;
      }
    }
    setAuthToken(null);
    setAuthUser(null);
    showToast('Account deleted');
  };

  const copyQuickShareLink = async () => {
    if (!activeMatch) return;
    const url = getLiveMatchShareUrl(activeMatch.id);
    const result = await shareLinkNativeOrCopy({
      title: `Breaking 24 Sports · ${activeMatch.title}`,
      text: `Watch live cricket score for ${activeMatch.title} on Breaking 24 Sports:`,
      url,
    });
    if (result === 'copied') {
      showToast('Real Live Score Link copied');
    } else if (result === 'failed') {
      setTab('stream');
    }
  };

  const navItems: Array<{ key: StudioTab; label: string; icon: typeof Radio }> = [
    { key: 'score', label: 'Score', icon: ClipboardList },
    { key: 'camera', label: 'Camera', icon: Camera },
    { key: 'stream', label: 'Stream', icon: Radio },
    { key: 'highlights', label: 'Highlights', icon: Film },
    { key: 'teams', label: 'Teams', icon: Users },
  ];

  return (
    <div className="min-h-screen bg-[#090C12]/80 text-[#F3F5F8] flex flex-col overflow-x-clip">
      {/* Compact Sticky Top Bar (mobile safe-area padded so logo never clips at top) */}
      <header className="landscape-compact-header sticky top-0 z-30 min-h-[64px] bg-[#080C16]/90 backdrop-blur-lg border-b border-white/[0.08] pt-safe pb-2.5 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setTab('score')}
          className="flex items-center gap-2 shrink-0 cursor-pointer text-left mt-0.5"
        >
          <img
            src="/assets/aistudio/Breaking24Sports_logo_9175c00e.png"
            alt="Breaking 24 Sports"
            className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg object-contain bg-[#070B18] p-0.5 border border-amber-400/35 shrink-0"
          />
          <div className="leading-none">
            <div className="font-display text-[17px] sm:text-xl font-bold tracking-tight text-white whitespace-nowrap">
              BREAKING <span className="text-[#EF4444]">24</span>
            </div>
            <div className="text-[9px] sm:text-[10px] font-bold tracking-[0.2em] text-[#F5B742] whitespace-nowrap mt-0.5">
              SPORTS
            </div>
          </div>
        </button>

        {/* Tablet / Laptop / Desktop top nav mirrors bottom mobile tabs */}
        <nav className="hidden md:flex items-center gap-3 lg:gap-6 text-sm font-semibold text-[#94A3B8]">
          {navItems.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer py-1.5 px-1 ${
                tab === key
                  ? 'text-white border-b-2 border-[#F5B742]'
                  : 'hover:text-white border-b-2 border-transparent'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => openLegalModal('account')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer min-h-[38px] btn-3d btn-3d-sm ${
              authUser
                ? 'btn-3d-green'
                : 'btn-3d-slate text-[#FDE68A]'
            }`}
          >
            {authUser ? (
              <>
                <span className="w-5 h-5 rounded-md bg-white/20 text-[10px] font-bold flex items-center justify-center shrink-0">
                  {authUser.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden sm:inline max-w-[90px] truncate">
                  {authUser.name.split(' ')[0]}
                </span>
              </>
            ) : (
              <>
                <UserCircle className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Sign Up</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={copyQuickShareLink}
            className="inline-flex items-center gap-1.5 rounded-lg btn-3d btn-3d-sm btn-3d-green px-2.5 sm:px-3 py-2 text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
          >
            <Share2 className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Live Link</span>
          </button>
        </div>
      </header>

      {/* Main Studio Content + Side Ad Slot (Desktop rail / Mobile bottom strip) */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-4 pb-24 md:pb-8">
        <div className="flex flex-col lg:flex-row lg:items-start gap-5">
          <div className="flex-1 min-w-0">
        {loading ? (
          <div className="py-20 text-center text-sm text-[#8E9AAF]">Loading studio workspace...</div>
        ) : loadError ? (
          <div className="rounded-2xl bg-[#DC2626]/15 border border-[#DC2626]/40 p-6 text-center space-y-3">
            <div className="text-sm font-semibold text-white">Could not load match data ({loadError})</div>
            <button
              type="button"
              onClick={fetchBootstrap}
              className="px-4 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-bold cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : !activeMatch || !summary ? (
          <TeamsView
            teams={teams}
            matches={matches}
            activeMatchId={activeMatchId}
            onSelectMatch={(id) => {
              setActiveMatchId(id);
              setTab('score');
            }}
            onCreateTeam={handleCreateTeam}
            onUpdateTeam={handleUpdateTeam}
            onCreateMatch={handleCreateMatch}
            onDeleteMatch={handleDeleteMatch}
          />
        ) : (
          <>
            {tab === 'score' && (
              <>
                <ScoringDashboard
                  match={activeMatch}
                  summary={summary}
                  teamsById={teamsById}
                  onRecordBall={handleRecordBall}
                  onUndo={handleUndo}
                  onAction={handleAction}
                  onEditBall={handleEditBall}
                  onSavePlayer={handleSavePlayer}
                  onMarkHighlight={() =>
                    handleCreateHighlight({
                      title: `Highlight · ${summary.totalRuns}/${summary.wickets} (${summary.oversDisplay} ov)`,
                      category: 'custom',
                      durationSec: 12,
                    })
                  }
                  onOpenCamera={() => setTab('camera')}
                  busy={busy}
                />
                <div className="mt-4">
                  <AiCommentaryPanel
                    enabled={aiComm.enabled}
                    onToggleEnabled={aiComm.setEnabled}
                    engine={aiComm.engine}
                    onChangeEngine={aiComm.setEngine}
                    language={aiComm.language}
                    onChangeLanguage={aiComm.setLanguage}
                    style={aiComm.style}
                    onChangeStyle={aiComm.setStyle}
                    volume={aiComm.volume}
                    onChangeVolume={aiComm.setVolume}
                    pendingNote={aiComm.pendingNote}
                    onChangePendingNote={aiComm.setPendingNote}
                    generating={aiComm.generating}
                    speaking={aiComm.speaking}
                    queuedCount={aiComm.queuedCount}
                    error={aiComm.error}
                    history={aiComm.history}
                    onSpeakNow={() => {
                      const ctx = buildCommentaryContext(activeMatch);
                      aiComm.enqueueCommentary(
                        aiComm.pendingNote.trim() ? 'Live Shot Note' : 'Live Match Update',
                        ctx,
                        { force: true }
                      );
                    }}
                    onReplay={aiComm.replayItem}
                    onSkip={aiComm.skipCurrent}
                    onClearQueue={aiComm.clearQueue}
                  />
                </div>
              </>
            )}

            {tab === 'camera' && (
              <>
                <CameraBroadcastView
                  match={activeMatch}
                  summary={summary}
                  teamsById={teamsById}
                  streamSession={activeStreamSession}
                  activeGraphic={activeGraphic}
                  busy={busy}
                  standaloneMode={standaloneMode}
                  rtmpUrl={rtmpUrl}
                  streamKey={streamKey}
                  onChangeRtmpUrl={setRtmpUrl}
                  onChangeStreamKey={setStreamKey}
                  onUpdateSession={handleUpdateStreamSession}
                  onRecordBall={handleRecordBall}
                  onUndo={handleUndo}
                  onAction={handleAction}
                  onEditBall={handleEditBall}
                  onSavePlayer={handleSavePlayer}
                  onTriggerGraphic={(g) => handleAction('trigger_graphic', { graphic: g })}
                  onMarkHighlight={(thumb, dur) =>
                    handleCreateHighlight({
                      title: `Camera Clip · ${summary.totalRuns}/${summary.wickets} (${summary.oversDisplay} ov)`,
                      category: 'custom',
                      thumbnailUrl: thumb,
                      durationSec: dur ?? 12,
                    })
                  }
                  onToggleLive={() =>
                    handleUpdateStreamSession({ isLive: !activeStreamSession.isLive })
                  }
                />
                <div className="mt-4">
                  <AiCommentaryPanel
                    enabled={aiComm.enabled}
                    onToggleEnabled={aiComm.setEnabled}
                    engine={aiComm.engine}
                    onChangeEngine={aiComm.setEngine}
                    language={aiComm.language}
                    onChangeLanguage={aiComm.setLanguage}
                    style={aiComm.style}
                    onChangeStyle={aiComm.setStyle}
                    volume={aiComm.volume}
                    onChangeVolume={aiComm.setVolume}
                    pendingNote={aiComm.pendingNote}
                    onChangePendingNote={aiComm.setPendingNote}
                    generating={aiComm.generating}
                    speaking={aiComm.speaking}
                    queuedCount={aiComm.queuedCount}
                    error={aiComm.error}
                    history={aiComm.history}
                    onSpeakNow={() => {
                      const ctx = buildCommentaryContext(activeMatch);
                      aiComm.enqueueCommentary(
                        aiComm.pendingNote.trim() ? 'Live Shot Note' : 'Live Match Update',
                        ctx,
                        { force: true }
                      );
                    }}
                    onReplay={aiComm.replayItem}
                    onSkip={aiComm.skipCurrent}
                    onClearQueue={aiComm.clearQueue}
                  />
                </div>
              </>
            )}

            {tab === 'stream' && (
              <StreamControlView
                match={activeMatch}
                summary={summary}
                teamsById={teamsById}
                streamSession={activeStreamSession}
                socketStatus={socketStatus}
                rtmpUrl={rtmpUrl}
                streamKey={streamKey}
                onChangeRtmpUrl={setRtmpUrl}
                onChangeStreamKey={setStreamKey}
                onUpdateSession={handleUpdateStreamSession}
                onTriggerGraphic={(g) => handleAction('trigger_graphic', { graphic: g })}
                onOpenViewer={() => setViewerMatchId(activeMatch.id)}
                onNavigateTab={(t) => setTab(t)}
              />
            )}

            {tab === 'highlights' && (
              <HighlightsView
                highlights={activeHighlights}
                onCreateHighlight={handleCreateHighlight}
                onUpdateHighlight={handleUpdateHighlight}
                onDeleteHighlight={handleDeleteHighlight}
              />
            )}

            {tab === 'teams' && (
              <TeamsView
                teams={teams}
                matches={matches}
                activeMatchId={activeMatchId}
                onSelectMatch={(id) => {
                  setActiveMatchId(id);
                  setTab('score');
                }}
                onCreateTeam={handleCreateTeam}
                onUpdateTeam={handleUpdateTeam}
                onCreateMatch={handleCreateMatch}
                onDeleteMatch={handleDeleteMatch}
              />
            )}
          </>
        )}
          </div>

          {/* Dedicated Desktop Side Ad Slot (AdSense / AdMob ready) */}
          <div className="hidden lg:block w-[260px] shrink-0 sticky top-[72px]">
            <AdSlotBanner variant="sidebar" />
          </div>
        </div>

        {/* Dedicated Mobile Banner Ad Slot (sits cleanly below controls, never overlaps keypad or camera) */}
        <div className="lg:hidden mt-5">
          <AdSlotBanner variant="banner" />
        </div>

        {/* Play Store Compliance Footer */}
        <footer className="mt-6 pt-4 border-t border-white/8 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#64748B]">
          <div className="flex items-center gap-2">
            <img
              src="/assets/aistudio/Breaking24Sports_logo_9175c00e.png"
              alt="Breaking 24 Sports"
              className="w-5 h-5 rounded object-cover"
            />
            <span>© 2026 Breaking 24 Sports · v1.3.0</span>
          </div>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => openLegalModal('privacy')} className="hover:text-white cursor-pointer">
              Privacy Policy
            </button>
            <button type="button" onClick={() => openLegalModal('terms')} className="hover:text-white cursor-pointer">
              Terms &amp; Data
            </button>
            <button type="button" onClick={() => openLegalModal('about')} className="hover:text-white cursor-pointer">
              About
            </button>
          </div>
        </footer>
      </main>

      <AccountLegalModal
        open={legalModalOpen}
        initialTab={legalModalTab}
        onClose={() => setLegalModalOpen(false)}
        user={authUser}
        standaloneMode={standaloneMode}
        onSignUp={handleSignUp}
        onLogin={handleLogin}
        onLogout={handleLogout}
        onDeleteAccount={handleDeleteAccount}
      />

      {/* Global TV-style graphic overlay when triggered on Score tab */}
      {tab !== 'camera' && activeGraphic && (
        <div className="fixed inset-0 pointer-events-none z-40">
          <BroadcastGraphicOverlay graphic={activeGraphic} />
        </div>
      )}

      {/* Action feedback toast */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-xl bg-[#19212E] border border-white/15 px-4 py-2 text-xs font-semibold text-white shadow-2xl whitespace-nowrap">
          {toast}
        </div>
      )}

      <OfflineIndicator />

      {/* Mobile Fixed Bottom Navigation (Score | Camera | Stream | Highlights | Teams) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#080C16]/95 backdrop-blur-lg border-t border-white/[0.08] pb-safe">
        <div className="grid grid-cols-5 h-16">
          {navItems.map(({ key, label, icon: Icon }) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] cursor-pointer transition-colors ${
                  active ? 'text-[#22C55E]' : 'text-[#8E9AAF] hover:text-white'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 1.8} />
                <span className="text-[10px] font-semibold tracking-tight">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
