import React, { useMemo, useState } from 'react';
import {
  Check,
  Flag,
  Pencil,
  Plus,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  Match,
  MatchFormat,
  Player,
  PlayerRole,
  Team,
} from '../shared/types.ts';
import { computeCareerStats, computeInningsSummary } from '../shared/scoringEngine.ts';
import {
  CRICKET_COUNTRIES,
  findCountryByCodeOrName,
  resolveTeamCountry,
} from '../shared/countryFlags.ts';
import { CountryFlag } from './CountryFlag.tsx';

interface TeamsViewProps {
  teams: Team[];
  matches: Match[];
  activeMatchId: string | null;
  onSelectMatch: (matchId: string) => void;
  onCreateTeam: (payload: {
    name: string;
    shortName: string;
    accentColor: string;
    flag?: string;
    city?: string;
    players: Array<Omit<Player, 'id'>>;
  }) => Promise<Team | null>;
  onUpdateTeam: (teamId: string, patch: Partial<Team>) => Promise<void>;
  onCreateMatch: (payload: {
    title: string;
    venue: string;
    format: MatchFormat;
    oversPerInnings: number;
    inningsPerTeam: number;
    teamAId: string;
    teamBId: string;
    tossWinnerId: string;
    tossDecision: 'bat' | 'bowl';
  }) => Promise<void>;
  onDeleteMatch: (matchId: string) => Promise<void>;
}

const ACCENT_OPTIONS = ['#16A34A', '#F59E0B', '#3B82F6', '#DC2626', '#A855F7', '#14B8A6'];

export const TeamsView: React.FC<TeamsViewProps> = ({
  teams,
  matches,
  activeMatchId,
  onSelectMatch,
  onCreateTeam,
  onUpdateTeam,
  onCreateMatch,
  onDeleteMatch,
}) => {
  const [section, setSection] = useState<'matches' | 'teams' | 'stats'>('matches');
  const [statsMode, setStatsMode] = useState<'batting' | 'bowling'>('batting');
  const [showMatchModal, setShowMatchModal] = useState(false);
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(teams[0]?.id ?? null);

  // Create match form state
  const [matchTitle, setMatchTitle] = useState('');
  const [venue, setVenue] = useState('Local Turf Ground');
  const [format, setFormat] = useState<MatchFormat>('T20');
  const [overs, setOvers] = useState(20);
  const [teamAId, setTeamAId] = useState(teams[0]?.id ?? '');
  const [teamBId, setTeamBId] = useState(teams[1]?.id ?? '');
  const [tossWinnerId, setTossWinnerId] = useState(teams[0]?.id ?? '');
  const [tossDecision, setTossDecision] = useState<'bat' | 'bowl'>('bat');

  // Create team form state
  const [teamName, setTeamName] = useState('');
  const [teamShort, setTeamShort] = useState('');
  const [teamCity, setTeamCity] = useState('');
  const [teamFlag, setTeamFlag] = useState('');
  const [teamColor, setTeamColor] = useState('#16A34A');

  // Quick Country Flag VS Match Launcher state (India vs Pakistan etc. in 1 tap!)
  const [showCountryVs, setShowCountryVs] = useState(false);
  const [countrySlot, setCountrySlot] = useState<'A' | 'B'>('A');
  const [countryA, setCountryA] = useState('IND');
  const [countryB, setCountryB] = useState('PAK');
  const [countryOvers, setCountryOvers] = useState(20);
  const [countryLaunching, setCountryLaunching] = useState(false);

  // Add player to selected team
  const [playerName, setPlayerName] = useState('');
  const [playerRole, setPlayerRole] = useState<PlayerRole>('All-Rounder');
  const [playerJersey, setPlayerJersey] = useState('');
  const [playerPhoto, setPlayerPhoto] = useState<string | undefined>(undefined);

  // Edit existing team / player inline (nothing is fixed — tap to type & rename)
  const [editingTeam, setEditingTeam] = useState(false);
  const [editTeamName, setEditTeamName] = useState('');
  const [editTeamShort, setEditTeamShort] = useState('');
  const [editTeamCity, setEditTeamCity] = useState('');
  const [editTeamFlag, setEditTeamFlag] = useState('');

  const [editingPlayerId, setEditingPlayerId] = useState<string | null>(null);
  const [editPlayerName, setEditPlayerName] = useState('');
  const [editPlayerRole, setEditPlayerRole] = useState<PlayerRole>('Batter');
  const [editPlayerJersey, setEditPlayerJersey] = useState('');

  const handlePlayerPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.length < 250_000) {
        setPlayerPhoto(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const teamsById = useMemo(
    () => Object.fromEntries(teams.map((t) => [t.id, t])),
    [teams]
  );

  const careerStats = useMemo(
    () => computeCareerStats(teams, matches),
    [teams, matches]
  );

  const sortedStats = useMemo(() => {
    const copy = [...careerStats];
    if (statsMode === 'batting') {
      return copy.sort((a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate);
    }
    return copy.sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);
  }, [careerStats, statsMode]);

  const activeTeam = teams.find((t) => t.id === selectedTeamId) ?? teams[0];

  const handleFormatChange = (f: MatchFormat) => {
    setFormat(f);
    if (f === 'T20') setOvers(20);
    else if (f === 'ODI') setOvers(50);
    else if (f === 'TEST') setOvers(90);
    else setOvers(10);
  };

  const submitNewMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const a = teamAId || teams[0]?.id;
    const b = teamBId || teams[1]?.id;
    if (!a || !b || a === b) return;
    await onCreateMatch({
      title: matchTitle.trim() || `${teamsById[a]?.shortName ?? 'A'} vs ${teamsById[b]?.shortName ?? 'B'}`,
      venue: venue.trim() || 'Local Turf Ground',
      format,
      oversPerInnings: overs,
      inningsPerTeam: format === 'TEST' ? 2 : 1,
      teamAId: a,
      teamBId: b,
      tossWinnerId: tossWinnerId === b ? b : a,
      tossDecision,
    });
    setMatchTitle('');
    setShowMatchModal(false);
  };

  const submitNewTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName.trim()) return;
    await onCreateTeam({
      name: teamName.trim(),
      shortName: (teamShort.trim() || teamName.trim().slice(0, 3)).toUpperCase(),
      accentColor: teamColor,
      flag: teamFlag || undefined,
      city: teamCity.trim() || undefined,
      players: [
        { name: 'Captain', role: 'All-Rounder', jerseyNumber: 1 },
        { name: 'Opener 1', role: 'Batter', jerseyNumber: 7 },
        { name: 'Opener 2', role: 'Wicketkeeper', jerseyNumber: 12 },
        { name: 'Strike Bowler', role: 'Bowler', jerseyNumber: 9 },
      ],
    });
    setTeamName('');
    setTeamShort('');
    setTeamCity('');
    setTeamFlag('');
    setShowTeamModal(false);
  };

  const ensureCountryTeam = async (code: string): Promise<Team | null> => {
    const info = findCountryByCodeOrName(code);
    if (!info) return null;
    const existing = teams.find((t) => {
      const resolved = resolveTeamCountry(t);
      return resolved?.code === info.code;
    });
    if (existing) return existing;
    return await onCreateTeam({
      name: info.name,
      shortName: info.code,
      accentColor: info.accentColor,
      flag: info.code,
      city: `${info.name} National XI`,
      players: [
        { name: `${info.code} Opener 1`, role: 'Batter', jerseyNumber: 1 },
        { name: `${info.code} Opener 2`, role: 'Batter', jerseyNumber: 7 },
        { name: `${info.code} Captain`, role: 'All-Rounder', jerseyNumber: 18 },
        { name: `${info.code} Keeper`, role: 'Wicketkeeper', jerseyNumber: 12 },
        { name: `${info.code} Strike Bowler`, role: 'Bowler', jerseyNumber: 99 },
        { name: `${info.code} Spinner`, role: 'Bowler', jerseyNumber: 8 },
      ],
    });
  };

  const launchCountryVsMatch = async () => {
    if (!countryA || !countryB || countryA === countryB || countryLaunching) return;
    setCountryLaunching(true);
    try {
      const teamA = await ensureCountryTeam(countryA);
      const teamB = await ensureCountryTeam(countryB);
      if (!teamA || !teamB) return;
      const infoA = findCountryByCodeOrName(countryA);
      const infoB = findCountryByCodeOrName(countryB);
      const fmt: MatchFormat =
        countryOvers === 20 ? 'T20' : countryOvers === 50 ? 'ODI' : 'CUSTOM';
      await onCreateMatch({
        title: `${infoA?.name ?? teamA.name} vs ${infoB?.name ?? teamB.name}`,
        venue: 'International Stadium',
        format: fmt,
        oversPerInnings: countryOvers,
        inningsPerTeam: 1,
        teamAId: teamA.id,
        teamBId: teamB.id,
        tossWinnerId: teamA.id,
        tossDecision: 'bat',
      });
      setShowCountryVs(false);
    } finally {
      setCountryLaunching(false);
    }
  };

  const addPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam || !playerName.trim()) return;
    const nextPlayers: Player[] = [
      ...activeTeam.players,
      {
        id: `p-${Date.now()}`,
        name: playerName.trim(),
        role: playerRole,
        jerseyNumber: playerJersey ? Number(playerJersey) : activeTeam.players.length + 1,
        photoUrl: playerPhoto,
      },
    ];
    await onUpdateTeam(activeTeam.id, { players: nextPlayers });
    setPlayerName('');
    setPlayerJersey('');
    setPlayerPhoto(undefined);
  };

  const removePlayer = async (playerId: string) => {
    if (!activeTeam || activeTeam.players.length <= 2) return;
    await onUpdateTeam(activeTeam.id, {
      players: activeTeam.players.filter((p) => p.id !== playerId),
    });
  };

  const openEditTeam = () => {
    if (!activeTeam) return;
    setEditTeamName(activeTeam.name);
    setEditTeamShort(activeTeam.shortName);
    setEditTeamCity(activeTeam.city ?? '');
    setEditTeamFlag(activeTeam.flag ?? resolveTeamCountry(activeTeam)?.code ?? '');
    setEditingTeam(true);
  };

  const saveEditTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam || !editTeamName.trim()) return;
    await onUpdateTeam(activeTeam.id, {
      name: editTeamName.trim(),
      shortName: (editTeamShort.trim() || editTeamName.trim().slice(0, 3)).toUpperCase(),
      flag: editTeamFlag || undefined,
      city: editTeamCity.trim() || undefined,
    });
    setEditingTeam(false);
  };

  const startEditPlayer = (p: Player) => {
    setEditingPlayerId(p.id);
    setEditPlayerName(p.name);
    setEditPlayerRole(p.role);
    setEditPlayerJersey(p.jerseyNumber !== undefined ? String(p.jerseyNumber) : '');
  };

  const saveEditPlayer = async (playerId: string) => {
    if (!activeTeam || !editPlayerName.trim()) return;
    const nextPlayers = activeTeam.players.map((p) =>
      p.id === playerId
        ? {
            ...p,
            name: editPlayerName.trim(),
            role: editPlayerRole,
            jerseyNumber: editPlayerJersey.trim() ? Number(editPlayerJersey) : undefined,
          }
        : p
    );
    await onUpdateTeam(activeTeam.id, { players: nextPlayers });
    setEditingPlayerId(null);
  };

  return (
    <div className="space-y-4">
      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex gap-1.5 p-1.5 rounded-xl bg-[#0D121B] border border-white/10">
          {([
            ['matches', 'Matches'],
            ['teams', 'Teams'],
            ['stats', 'Career Stats'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSection(key)}
              className={`px-4 py-2 rounded-lg text-xs font-bold cursor-pointer min-h-[38px] btn-3d btn-3d-sm ${
                section === key ? 'btn-3d-blue' : 'btn-3d-dark'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCountryVs((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl btn-3d btn-3d-sm btn-3d-facebook text-xs font-extrabold cursor-pointer min-h-[42px]"
          >
            <Flag className="w-3.5 h-3.5 text-[#FDE047]" />
            <span>Country Flag VS</span>
          </button>
          <button
            type="button"
            onClick={() => setShowTeamModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl btn-3d btn-3d-sm btn-3d-indigo text-xs font-bold cursor-pointer min-h-[42px]"
          >
            <Users className="w-3.5 h-3.5" />
            <span>New Team</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTeamAId(teams[0]?.id ?? '');
              setTeamBId(teams[1]?.id ?? '');
              setTossWinnerId(teams[0]?.id ?? '');
              setShowMatchModal(true);
            }}
            disabled={teams.length < 2}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl btn-3d btn-3d-sm btn-3d-green text-xs font-extrabold cursor-pointer min-h-[42px] disabled:opacity-45"
          >
            <Plus className="w-4 h-4" />
            <span>New Match</span>
          </button>
        </div>
      </div>

      {/* 1-TAP COUNTRY FLAG VS MATCH BUILDER (ALL 24 CRICKET NATIONS) */}
      {showCountryVs && (
        <div className="rounded-2xl bg-[#101624] border border-[#60A5FA]/40 p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Flag className="w-4 h-4 text-[#F5B742]" />
                <span>Quick Country Flag VS Match</span>
              </h3>
              <p className="text-[11px] text-[#94A3B8] mt-0.5">
                Pick any 2 cricket countries — flags show automatically on Score, Camera &amp; Live Streams!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCountryVs(false)}
              className="p-1.5 text-[#94A3B8] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Big Flag A vs Flag B Selector Slots */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5">
            <button
              type="button"
              onClick={() => setCountrySlot('A')}
              className={`rounded-xl p-3 border-2 flex items-center justify-center gap-2.5 cursor-pointer transition-colors ${
                countrySlot === 'A'
                  ? 'bg-[#1E293B] border-[#F5B742] text-white'
                  : 'bg-[#0A0D12] border-white/10 text-[#CBD5E1]'
              }`}
            >
              <CountryFlag country={countryA} size="lg" />
              <div className="text-left leading-tight min-w-0">
                <div className="text-[10px] font-bold uppercase text-[#F5B742]">Team 1</div>
                <div className="text-sm font-black truncate">
                  {findCountryByCodeOrName(countryA)?.name ?? countryA}
                </div>
              </div>
            </button>

            <div className="font-display text-2xl font-black text-[#F5B742] px-1">VS</div>

            <button
              type="button"
              onClick={() => setCountrySlot('B')}
              className={`rounded-xl p-3 border-2 flex items-center justify-center gap-2.5 cursor-pointer transition-colors ${
                countrySlot === 'B'
                  ? 'bg-[#1E293B] border-[#F5B742] text-white'
                  : 'bg-[#0A0D12] border-white/10 text-[#CBD5E1]'
              }`}
            >
              <CountryFlag country={countryB} size="lg" />
              <div className="text-left leading-tight min-w-0">
                <div className="text-[10px] font-bold uppercase text-[#60A5FA]">Team 2</div>
                <div className="text-sm font-black truncate">
                  {findCountryByCodeOrName(countryB)?.name ?? countryB}
                </div>
              </div>
            </button>
          </div>

          {/* All 24 Cricket Nations Flag Grid */}
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
            {CRICKET_COUNTRIES.map((c) => {
              const isA = countryA === c.code;
              const isB = countryB === c.code;
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => {
                    if (countrySlot === 'A') {
                      setCountryA(c.code);
                      if (countryB === c.code) {
                        const alt = CRICKET_COUNTRIES.find((x) => x.code !== c.code);
                        if (alt) setCountryB(alt.code);
                      }
                      setCountrySlot('B');
                    } else {
                      setCountryB(c.code);
                      if (countryA === c.code) {
                        const alt = CRICKET_COUNTRIES.find((x) => x.code !== c.code);
                        if (alt) setCountryA(alt.code);
                      }
                    }
                  }}
                  className={`flex items-center gap-1.5 px-2 py-2 rounded-lg text-left cursor-pointer min-h-[40px] btn-3d btn-3d-sm ${
                    isA
                      ? 'btn-3d-gold'
                      : isB
                        ? 'btn-3d-facebook'
                        : 'btn-3d-slate'
                  }`}
                >
                  <CountryFlag country={c} size="sm" />
                  <span className="text-[11px] font-extrabold truncate">{c.code}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[#94A3B8] mr-1">Overs:</span>
              {[5, 10, 20, 50].map((ov) => (
                <button
                  key={ov}
                  type="button"
                  onClick={() => setCountryOvers(ov)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer btn-3d btn-3d-sm ${
                    countryOvers === ov
                      ? 'btn-3d-green'
                      : 'btn-3d-dark'
                  }`}
                >
                  {ov === 20 ? 'T20' : ov === 50 ? 'ODI' : `${ov} ov`}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={countryLaunching || countryA === countryB}
              onClick={() => void launchCountryVsMatch()}
              className="px-5 py-2.5 rounded-xl btn-3d btn-3d-green text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 min-h-[42px]"
            >
              <CountryFlag country={countryA} size="xs" />
              <span>{countryLaunching ? 'Starting...' : `Start ${countryA} vs ${countryB}`}</span>
              <CountryFlag country={countryB} size="xs" />
            </button>
          </div>
        </div>
      )}

      {/* MATCHES LIST */}
      {section === 'matches' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {matches.map((m) => {
            const isSelected = m.id === activeMatchId;
            const inn = computeInningsSummary(m, m.currentInningsIndex, teamsById);
            const tBat = teamsById[inn.battingTeamId];
            const tA = teamsById[m.teamAId];
            const tB = teamsById[m.teamBId];
            return (
              <div
                key={m.id}
                className={`rounded-2xl bg-[#121720] border p-4 space-y-3 transition-colors ${
                  isSelected ? 'border-[#22C55E]/60' : 'border-white/10'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold text-[#8E9AAF]">
                      {m.format === 'CUSTOM' ? `${m.oversPerInnings} ov` : m.format} · {m.venue}
                    </div>
                    <h3 className="text-base font-bold text-white mt-0.5">{m.title}</h3>
                  </div>
                  <span
                    className={`text-[11px] font-bold uppercase ${
                      m.status === 'live' ? 'text-[#4ADE80]' : m.status === 'completed' ? 'text-[#8E9AAF]' : 'text-[#FBBF24]'
                    }`}
                  >
                    {m.status === 'innings_break' ? 'Break' : m.status}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 py-2 border-y border-white/8 text-sm font-mono-num">
                  <span className="inline-flex items-center gap-1.5 font-bold text-white flex-wrap">
                    <CountryFlag team={tA} size="sm" />
                    <span>{tA?.shortName ?? 'A'}</span>
                    <span className="text-[11px] font-black text-[#F5B742]">VS</span>
                    <CountryFlag team={tB} size="sm" />
                    <span>{tB?.shortName ?? 'B'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#FDE68A] shrink-0">
                    <CountryFlag team={tBat} size="xs" />
                    <span>{tBat?.shortName} {inn.totalRuns}/{inn.wickets} ({inn.oversDisplay})</span>
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectMatch(m.id)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer min-h-[38px] ${
                      isSelected
                        ? 'bg-[#16A34A] text-white'
                        : 'bg-[#19212E] text-white hover:bg-[#222C3C]'
                    }`}
                  >
                    {isSelected ? 'Active Match' : 'Open Studio'}
                  </button>
                  {matches.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteMatch(m.id)}
                      aria-label="Delete match"
                      className="p-2 rounded-lg text-[#64748B] hover:text-[#F87171] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TEAMS & ROSTER */}
      {section === 'teams' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-4 space-y-2">
            {teams.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTeamId(t.id)}
                className={`w-full rounded-2xl border p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer ${
                  activeTeam?.id === t.id
                    ? 'bg-[#19212E] border-white/25'
                    : 'bg-[#121720] border-white/10 hover:bg-[#19212E]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-10 h-10 rounded-xl flex items-center justify-center font-display font-bold text-white text-lg shrink-0 overflow-hidden"
                    style={{ backgroundColor: t.accentColor }}
                  >
                    {resolveTeamCountry(t) ? (
                      <CountryFlag team={t} size="md" className="border-0 rounded-none w-full h-full" />
                    ) : (
                      t.shortName
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate flex items-center gap-1.5">
                      <span>{t.name}</span>
                      <span className="text-[10px] font-mono text-[#94A3B8]">{t.shortName}</span>
                    </div>
                    <div className="text-xs text-[#8E9AAF]">{t.players.length} players</div>
                  </div>
                </div>
              </button>
            ))}
          </div>

          {activeTeam && (
            <div className="lg:col-span-8 rounded-2xl bg-[#121720] border border-white/10 p-4 space-y-4">
              {editingTeam ? (
                <form onSubmit={saveEditTeam} className="space-y-2 rounded-xl bg-[#0A0D12] border border-amber-400/30 p-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      required
                      value={editTeamName}
                      onChange={(e) => setEditTeamName(e.target.value)}
                      placeholder="Team name"
                      className="sm:col-span-2 rounded-lg bg-[#121720] border border-white/12 px-3 py-2 text-sm text-white"
                    />
                    <input
                      type="text"
                      maxLength={4}
                      value={editTeamShort}
                      onChange={(e) => setEditTeamShort(e.target.value.toUpperCase())}
                      placeholder="Short"
                      className="rounded-lg bg-[#121720] border border-white/12 px-3 py-2 text-sm font-mono-num uppercase text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#94A3B8]">Country Flag (optional)</div>
                    <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto p-1 rounded-lg bg-[#121720] border border-white/10">
                      <button
                        type="button"
                        onClick={() => setEditTeamFlag('')}
                        className={`px-2 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                          !editTeamFlag ? 'bg-[#19212E] border-amber-400 text-white' : 'border-transparent text-[#94A3B8]'
                        }`}
                      >
                        None
                      </button>
                      {CRICKET_COUNTRIES.map((c) => (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => setEditTeamFlag(c.code)}
                          className={`inline-flex items-center gap-1 px-1.5 py-1 rounded text-[10px] font-bold border cursor-pointer ${
                            editTeamFlag === c.code
                              ? 'bg-[#F5B742]/20 border-[#F5B742] text-white'
                              : 'border-transparent text-[#CBD5E1] hover:bg-[#19212E]'
                          }`}
                        >
                          <CountryFlag country={c} size="xs" />
                          <span>{c.code}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={editTeamCity}
                      onChange={(e) => setEditTeamCity(e.target.value)}
                      placeholder="City / Ground"
                      className="flex-1 min-w-[140px] rounded-lg bg-[#121720] border border-white/12 px-3 py-2 text-sm text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setEditingTeam(false)}
                      className="px-3 py-2 rounded-lg bg-[#19212E] text-xs font-semibold text-[#CBD5E1] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-3.5 py-2 rounded-lg bg-[#16A34A] text-xs font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Save
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                      <CountryFlag team={activeTeam} size="md" />
                      <span>{activeTeam.name}</span>
                    </h3>
                    <p className="text-xs text-[#8E9AAF]">{activeTeam.city ?? 'Club squad'} · {activeTeam.players.length} registered players</p>
                  </div>
                  <button
                    type="button"
                    onClick={openEditTeam}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#19212E] border border-white/10 text-xs font-semibold text-[#FDE68A] hover:bg-[#222C3C] cursor-pointer min-h-[38px]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit Team</span>
                  </button>
                </div>
              )}

              <form onSubmit={addPlayer} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="Player name"
                  className="flex-1 min-w-[140px] rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2.5 text-sm text-white"
                />
                <select
                  value={playerRole}
                  onChange={(e) => setPlayerRole(e.target.value as PlayerRole)}
                  className="rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2.5 text-sm text-white"
                >
                  <option value="Batter">Batter</option>
                  <option value="Bowler">Bowler</option>
                  <option value="All-Rounder">All-Rounder</option>
                  <option value="Wicketkeeper">Wicketkeeper</option>
                </select>
                <input
                  type="number"
                  min={0}
                  max={999}
                  value={playerJersey}
                  onChange={(e) => setPlayerJersey(e.target.value)}
                  placeholder="#"
                  className="w-16 rounded-xl bg-[#0A0D12] border border-white/10 px-2.5 py-2.5 text-sm font-mono-num text-white"
                />
                <label className="px-3 py-2.5 rounded-xl bg-[#19212E] border border-white/10 text-xs font-semibold text-[#CBD5E1] hover:text-white cursor-pointer flex items-center">
                  <span>{playerPhoto ? 'Photo ✓' : 'Photo'}</span>
                  <input type="file" accept="image/*" onChange={handlePlayerPhoto} className="hidden" />
                </label>
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-[#16A34A] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Add</span>
                </button>
              </form>

              <div className="divide-y divide-white/8">
                {activeTeam.players.map((p) => {
                  const isEditing = editingPlayerId === p.id;
                  if (isEditing) {
                    return (
                      <div key={p.id} className="py-2.5 flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={editPlayerName}
                          onChange={(e) => setEditPlayerName(e.target.value)}
                          placeholder="Player name"
                          className="flex-1 min-w-[140px] rounded-lg bg-[#0A0D12] border border-amber-400/35 px-3 py-2 text-sm text-white"
                        />
                        <select
                          value={editPlayerRole}
                          onChange={(e) => setEditPlayerRole(e.target.value as PlayerRole)}
                          className="rounded-lg bg-[#0A0D12] border border-white/12 px-2.5 py-2 text-sm text-white"
                        >
                          <option value="Batter">Batter</option>
                          <option value="Bowler">Bowler</option>
                          <option value="All-Rounder">All-Rounder</option>
                          <option value="Wicketkeeper">Wicketkeeper</option>
                        </select>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={999}
                          value={editPlayerJersey}
                          onChange={(e) => setEditPlayerJersey(e.target.value)}
                          placeholder="#"
                          className="w-16 rounded-lg bg-[#0A0D12] border border-white/12 px-2.5 py-2 text-sm font-mono-num text-white"
                        />
                        <button
                          type="button"
                          onClick={() => saveEditPlayer(p.id)}
                          aria-label="Save player"
                          className="p-2 rounded-lg bg-[#16A34A] text-white cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPlayerId(null)}
                          aria-label="Cancel edit"
                          className="p-2 rounded-lg bg-[#19212E] text-[#CBD5E1] cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  }
                  return (
                    <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {p.photoUrl ? (
                          <img
                            src={p.photoUrl}
                            alt={p.name}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-full object-cover border border-white/15 shrink-0"
                          />
                        ) : (
                          <span className="w-9 h-9 rounded-full bg-[#19212E] border border-white/10 flex items-center justify-center text-xs font-bold font-mono-num text-[#CBD5E1] shrink-0">
                            {p.jerseyNumber ?? '—'}
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">{p.name}</div>
                          <div className="text-xs text-[#8E9AAF]">{p.role}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditPlayer(p)}
                          aria-label="Edit player"
                          className="p-2 rounded-lg text-[#94A3B8] hover:text-[#FDE68A] cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removePlayer(p.id)}
                          aria-label="Remove player"
                          className="p-2 rounded-lg text-[#64748B] hover:text-[#F87171] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* CAREER PLAYER STATS */}
      {section === 'stats' && (
        <div className="rounded-2xl bg-[#121720] border border-white/10 overflow-hidden">
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#FBBF24]" />
              <h3 className="text-sm font-semibold text-white">Career Leaderboard</h3>
            </div>
            <div className="inline-flex p-0.5 rounded-lg bg-[#0A0D12] border border-white/10">
              {(['batting', 'bowling'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setStatsMode(m)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold capitalize cursor-pointer ${
                    statsMode === m ? 'bg-[#222C3C] text-white' : 'text-[#8E9AAF]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            {statsMode === 'batting' ? (
              <table className="w-full text-xs sm:text-sm">
                <thead className="text-[11px] text-[#8E9AAF] bg-white/[0.02]">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold">Player</th>
                    <th className="text-right px-2.5 py-2.5 font-semibold">M</th>
                    <th className="text-right px-2.5 py-2.5 font-semibold">Runs</th>
                    <th className="text-right px-2.5 py-2.5 font-semibold">HS</th>
                    <th className="text-right px-2.5 py-2.5 font-semibold">Avg</th>
                    <th className="text-right px-4 py-2.5 font-semibold">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {sortedStats.slice(0, 14).map((p) => (
                    <tr key={p.playerId} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-white">{p.name}</div>
                        <div className="text-[11px] text-[#8E9AAF]">{p.teamShort} · {p.role}</div>
                      </td>
                      <td className="text-right px-2.5 py-2.5 font-mono-num text-[#CBD5E1]">{p.matches}</td>
                      <td className="text-right px-2.5 py-2.5 font-mono-num font-bold text-white">{p.runs}</td>
                      <td className="text-right px-2.5 py-2.5 font-mono-num text-[#CBD5E1]">{p.highestScore}</td>
                      <td className="text-right px-2.5 py-2.5 font-mono-num text-[#CBD5E1]">{p.battingAverage}</td>
                      <td className="text-right px-4 py-2.5 font-mono-num text-[#94A3B8]">{p.strikeRate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-xs sm:text-sm">
                <thead className="text-[11px] text-[#8E9AAF] bg-white/[0.02]">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold">Player</th>
                    <th className="text-right px-2.5 py-2.5 font-semibold">M</th>
                    <th className="text-right px-2.5 py-2.5 font-semibold">Wkts</th>
                    <th className="text-right px-2.5 py-2.5 font-semibold">Runs</th>
                    <th className="text-right px-2.5 py-2.5 font-semibold">Best</th>
                    <th className="text-right px-4 py-2.5 font-semibold">Econ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {sortedStats.slice(0, 14).map((p) => (
                    <tr key={p.playerId} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-white">{p.name}</div>
                        <div className="text-[11px] text-[#8E9AAF]">{p.teamShort} · {p.role}</div>
                      </td>
                      <td className="text-right px-2.5 py-2.5 font-mono-num text-[#CBD5E1]">{p.matches}</td>
                      <td className="text-right px-2.5 py-2.5 font-mono-num font-bold text-[#FDE68A]">{p.wickets}</td>
                      <td className="text-right px-2.5 py-2.5 font-mono-num text-[#CBD5E1]">{p.runsConceded}</td>
                      <td className="text-right px-2.5 py-2.5 font-mono-num text-[#CBD5E1]">{p.bestBowling}</td>
                      <td className="text-right px-4 py-2.5 font-mono-num text-[#94A3B8]">{p.economy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* CREATE MATCH MODAL */}
      {showMatchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <form
            onSubmit={submitNewMatch}
            className="w-full max-w-md rounded-2xl bg-[#121720] border border-white/15 p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-white">Create New Match</h3>
              <button
                type="button"
                onClick={() => setShowMatchModal(false)}
                className="p-2 text-[#8E9AAF] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              value={matchTitle}
              onChange={(e) => setMatchTitle(e.target.value)}
              placeholder="Match title (e.g., Sunday League Semi-Final)"
              className="w-full rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2.5 text-sm text-white"
            />
            <input
              type="text"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder="Ground / venue"
              className="w-full rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2.5 text-sm text-white"
            />
            <div className="grid grid-cols-4 gap-1.5">
              {(['T20', 'ODI', 'TEST', 'CUSTOM'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => handleFormatChange(f)}
                  className={`py-2 rounded-lg text-xs font-bold border cursor-pointer ${
                    format === f ? 'bg-[#16A34A] text-white border-[#22C55E]' : 'bg-[#19212E] text-[#CBD5E1] border-white/10'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-[#8E9AAF] space-y-1">
                <span>Overs / Innings</span>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={overs}
                  onChange={(e) => setOvers(Number(e.target.value))}
                  className="w-full rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2 text-sm font-mono-num text-white"
                />
              </label>
              <label className="text-xs text-[#8E9AAF] space-y-1">
                <span>Toss Decision</span>
                <select
                  value={tossDecision}
                  onChange={(e) => setTossDecision(e.target.value as 'bat' | 'bowl')}
                  className="w-full rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2 text-sm text-white"
                >
                  <option value="bat">Bat first</option>
                  <option value="bowl">Bowl first</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-[#8E9AAF] space-y-1">
                <span>Team A</span>
                <select
                  value={teamAId}
                  onChange={(e) => setTeamAId(e.target.value)}
                  className="w-full rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2 text-sm text-white"
                >
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-[#8E9AAF] space-y-1">
                <span>Team B</span>
                <select
                  value={teamBId}
                  onChange={(e) => setTeamBId(e.target.value)}
                  className="w-full rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2 text-sm text-white"
                >
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block text-xs text-[#8E9AAF] space-y-1">
              <span>Toss Winner</span>
              <select
                value={tossWinnerId}
                onChange={(e) => setTossWinnerId(e.target.value)}
                className="w-full rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2 text-sm text-white"
              >
                {teamAId && <option value={teamAId}>{teamsById[teamAId]?.name}</option>}
                {teamBId && <option value={teamBId}>{teamsById[teamBId]?.name}</option>}
              </select>
            </label>
            <button
              type="submit"
              className="w-full py-3.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-sm cursor-pointer"
            >
              Launch Match
            </button>
          </form>
        </div>
      )}

      {/* CREATE TEAM MODAL */}
      {showTeamModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <form
            onSubmit={submitNewTeam}
            className="w-full max-w-md rounded-2xl bg-[#121720] border border-white/15 p-5 space-y-3.5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                {teamFlag && <CountryFlag country={teamFlag} size="md" />}
                <span>Create Team</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowTeamModal(false)}
                className="p-2 text-[#8E9AAF] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[#94A3B8]">
                Quick Country Flag Pick (auto-fills Name, Code &amp; Color)
              </div>
              <div className="grid grid-cols-4 gap-1 max-h-36 overflow-y-auto p-1.5 rounded-xl bg-[#0A0D12] border border-white/10">
                {CRICKET_COUNTRIES.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => {
                      setTeamFlag(c.code);
                      setTeamName(c.name);
                      setTeamShort(c.code);
                      setTeamColor(c.accentColor);
                      setTeamCity(`${c.name} National XI`);
                    }}
                    className={`flex items-center gap-1 px-1.5 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer ${
                      teamFlag === c.code
                        ? 'bg-[#F5B742]/20 border-[#F5B742] text-white'
                        : 'border-transparent text-[#CBD5E1] hover:bg-[#19212E]'
                    }`}
                  >
                    <CountryFlag country={c} size="xs" />
                    <span className="truncate">{c.code}</span>
                  </button>
                ))}
              </div>
            </div>
            <input
              type="text"
              required
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder="Team name (e.g., India)"
              className="w-full rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2.5 text-sm text-white"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                maxLength={4}
                value={teamShort}
                onChange={(e) => setTeamShort(e.target.value.toUpperCase())}
                placeholder="Code (e.g. IND)"
                className="rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2.5 text-sm font-mono uppercase text-white"
              />
              <input
                type="text"
                value={teamCity}
                onChange={(e) => setTeamCity(e.target.value)}
                placeholder="Club / ground"
                className="rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2.5 text-sm text-white"
              />
            </div>
            <div className="flex items-center gap-2">
              {ACCENT_OPTIONS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setTeamColor(hex)}
                  aria-label={hex}
                  className={`w-8 h-8 rounded-lg cursor-pointer border-2 ${teamColor === hex ? 'border-white' : 'border-transparent'}`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-[#16A34A] text-white font-bold text-sm cursor-pointer"
            >
              Create Team
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
