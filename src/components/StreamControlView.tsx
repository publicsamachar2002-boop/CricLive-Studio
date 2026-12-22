import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  Radio,
  Send,
  Sliders,
  Tv,
  Youtube,
} from 'lucide-react';
import { parseYouTubeUrl } from '../shared/youtube.ts';
import type {
  BroadcastGraphicEvent,
  InningsSummary,
  Match,
  StreamOverlaySettings,
  StreamSession,
  Team,
} from '../shared/types.ts';
import type { SocketConnectionState } from '../hooks/useMatchSocket.ts';
import { BroadcastScorebug } from './BroadcastScorebug.tsx';

interface StreamControlViewProps {
  match: Match;
  summary: InningsSummary;
  teamsById: Record<string, Team>;
  streamSession: StreamSession;
  socketStatus: SocketConnectionState;
  rtmpUrl: string;
  streamKey: string;
  onChangeRtmpUrl: (url: string) => void;
  onChangeStreamKey: (key: string) => void;
  onUpdateSession: (patch: {
    isLive?: boolean;
    platform?: StreamSession['platform'];
    destinationLabel?: string;
    hasStreamKey?: boolean;
    youtubeUrl?: string;
    rtmpStatus?: StreamSession['rtmpStatus'];
    rtmpError?: string;
    overlay?: Partial<StreamOverlaySettings>;
  }) => Promise<void>;
  onTriggerGraphic: (graphic: Omit<BroadcastGraphicEvent, 'id' | 'timestamp'>) => Promise<void>;
  onOpenViewer: () => void;
  onNavigateTab: (tab: 'score' | 'camera' | 'teams') => void;
}

const RTMP_PRESETS: Record<'youtube' | 'facebook' | 'rtmp', { label: string; url: string }> = {
  youtube: { label: 'YouTube Live', url: 'rtmps://a.rtmp.youtube.com/live2' },
  facebook: { label: 'Facebook Live', url: 'rtmps://live-api-s.facebook.com:443/rtmp/' },
  rtmp: { label: 'Custom RTMP', url: 'rtmp://your-ingest-server/live' },
};

export const StreamControlView: React.FC<StreamControlViewProps> = ({
  match,
  summary,
  teamsById,
  streamSession,
  socketStatus,
  rtmpUrl,
  streamKey,
  onChangeRtmpUrl,
  onChangeStreamKey,
  onUpdateSession,
  onTriggerGraphic,
  onOpenViewer,
  onNavigateTab,
}) => {
  const [copied, setCopied] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [destLabel, setDestLabel] = useState(streamSession.destinationLabel);
  const [ytInput, setYtInput] = useState(streamSession.youtubeUrl ?? '');
  const [ytFeedback, setYtFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [customHeadline, setCustomHeadline] = useState('');
  const [customSubline, setCustomSubline] = useState('');

  useEffect(() => {
    setDestLabel(streamSession.destinationLabel);
  }, [streamSession.destinationLabel]);

  useEffect(() => {
    setYtInput(streamSession.youtubeUrl ?? '');
  }, [streamSession.youtubeUrl]);

  useEffect(() => {
    if (!streamSession.isLive || !streamSession.startedAt) {
      setElapsedSec(0);
      return;
    }
    const start = new Date(streamSession.startedAt).getTime();
    const tick = () => setElapsedSec(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [streamSession.isLive, streamSession.startedAt]);

  const liveShareUrl = `${window.location.origin}/?live=${encodeURIComponent(match.id)}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(liveShareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const formatDuration = (s: number) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60).toString().padStart(2, '0');
    const sec = (s % 60).toString().padStart(2, '0');
    return h > 0 ? `${h}:${m}:${sec}` : `${m}:${sec}`;
  };

  const battingTeam = teamsById[summary.battingTeamId];
  const inn = match.innings[summary.inningsIndex];
  const striker = summary.batters.find((b) => b.playerId === inn?.strikerId);
  const bowler = summary.bowlers.find((b) => b.playerId === inn?.currentBowlerId);

  return (
    <div className="space-y-5">
      {/* Simple 4-Step Studio Flow */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          { step: '1. Create Match', done: true, action: () => onNavigateTab('teams') },
          { step: '2. Set Teams', done: Object.keys(teamsById).length >= 2, action: () => onNavigateTab('teams') },
          { step: '3. Start Camera', done: false, action: () => onNavigateTab('camera') },
          { step: '4. Go Live', done: streamSession.isLive, action: () => onUpdateSession({ isLive: !streamSession.isLive }) },
        ].map((item) => (
          <button
            key={item.step}
            type="button"
            onClick={item.action}
            className={`px-3 py-2.5 rounded-xl border text-left text-xs font-semibold transition-colors cursor-pointer min-h-[44px] flex items-center justify-between gap-2 ${
              item.done
                ? 'bg-[#14532D]/40 border-[#22C55E]/40 text-[#86EFAC]'
                : 'bg-[#121720] border-white/10 text-[#CBD5E1] hover:bg-[#19212E]'
            }`}
          >
            <span className="truncate">{item.step}</span>
            {item.done && <Check className="w-3.5 h-3.5 shrink-0" />}
          </button>
        ))}
      </div>

      {/* Go Live Hero Control */}
      <div className="rounded-2xl bg-[#121720] border border-white/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 text-xs font-semibold">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                streamSession.isLive ? 'bg-[#EF4444] animate-live-pulse' : socketStatus === 'connected' ? 'bg-[#22C55E]' : 'bg-[#F59E0B]'
              }`}
            />
            <span className="text-white">
              {streamSession.isLive
                ? `ON AIR · ${formatDuration(elapsedSec)}`
                : socketStatus === 'connected'
                  ? 'Connected · Ready to Broadcast'
                  : 'Connecting to live sync...'}
            </span>
          </div>
          <h2 className="font-display text-3xl font-bold text-white leading-tight">
            {match.title}
          </h2>
          <p className="text-xs text-[#8E9AAF] flex items-center gap-2 font-mono-num">
            <Eye className="w-3.5 h-3.5" />
            <span>{streamSession.viewerCount} live viewer{streamSession.viewerCount === 1 ? '' : 's'}</span>
            <span aria-hidden="true">·</span>
            <span>{streamSession.destinationLabel}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            onUpdateSession({
              isLive: !streamSession.isLive,
              hasStreamKey: Boolean(streamKey.trim()),
            })
          }
          className={`px-7 py-4 rounded-2xl font-display text-2xl font-bold tracking-wide inline-flex items-center justify-center gap-2.5 cursor-pointer transition-all shrink-0 min-h-[58px] ${
            streamSession.isLive
              ? 'bg-[#DC2626] hover:bg-[#B91C1C] text-white'
              : 'bg-[#16A34A] hover:bg-[#15803D] text-white'
          }`}
        >
          <Radio className="w-5 h-5" />
          <span>{streamSession.isLive ? 'STOP LIVE' : 'GO LIVE'}</span>
        </button>
      </div>

      {/* Shareable Live Score Link + RTMP Config */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Live Score Viewer Link */}
        <div className="rounded-2xl bg-[#121720] border border-white/10 p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Live Score Link (Spectators)</h3>
            <p className="text-xs text-[#8E9AAF] mt-0.5">
              Share this URL so players, parents, and fans see every ball update instantly over WebSocket.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={liveShareUrl}
              className="flex-1 min-w-0 rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2.5 text-xs font-mono text-[#CBD5E1]"
            />
            <button
              type="button"
              onClick={copyLink}
              className="px-3.5 py-2.5 rounded-xl bg-[#19212E] border border-white/10 text-xs font-semibold text-white hover:bg-[#222C3C] inline-flex items-center gap-1.5 cursor-pointer shrink-0 min-h-[42px]"
            >
              {copied ? <Check className="w-4 h-4 text-[#4ADE80]" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenViewer}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#19212E] border border-white/10 text-xs font-semibold text-white hover:bg-[#222C3C] cursor-pointer min-h-[44px]"
            >
              <Tv className="w-4 h-4 text-[#4ADE80]" />
              <span>Preview Live Viewer</span>
            </button>
            <a
              href={liveShareUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#19212E] border border-white/10 text-xs font-semibold text-[#CBD5E1] hover:text-white min-h-[44px]"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Open New Tab</span>
            </a>
          </div>
        </div>

        {/* RTMP Destination Settings */}
        <div className="rounded-2xl bg-[#121720] border border-white/10 p-5 space-y-3.5">
          <div>
            <h3 className="text-sm font-semibold text-white">RTMP Destination</h3>
            <p className="text-xs text-[#8E9AAF] mt-0.5">
              Connect YouTube Live, Facebook Live, or a custom RTMP relay (stream keys stay in memory only).
            </p>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {([
              ['link', 'Web Link'],
              ['youtube', 'YouTube'],
              ['facebook', 'Facebook'],
              ['rtmp', 'Custom'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  if (key !== 'link') onChangeRtmpUrl(RTMP_PRESETS[key].url);
                  onUpdateSession({
                    platform: key,
                    destinationLabel: key === 'link' ? 'Live Score Link' : RTMP_PRESETS[key].label,
                  });
                }}
                className={`py-2 px-1 rounded-lg text-[11px] font-semibold border cursor-pointer min-h-[38px] ${
                  streamSession.platform === key
                    ? 'bg-[#16A34A] text-white border-[#22C55E]'
                    : 'bg-[#19212E] text-[#CBD5E1] border-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="block text-[11px] font-semibold text-[#8E9AAF] space-y-1">
            <span>Broadcast / Destination Label (Editable)</span>
            <div className="flex items-center gap-2">
              <input
                type="text"
                inputMode="text"
                maxLength={48}
                value={destLabel}
                onChange={(e) => setDestLabel(e.target.value)}
                placeholder="Type label (e.g. Final Match Live / YouTube)..."
                className="flex-1 rounded-xl bg-[#0A0D12] border border-white/12 px-3 py-2 text-sm text-white placeholder-[#64748B] focus:outline-none focus:border-[#F5B742]"
              />
              <button
                type="button"
                disabled={!destLabel.trim() || destLabel.trim() === streamSession.destinationLabel}
                onClick={() => onUpdateSession({ destinationLabel: destLabel.trim() })}
                className="px-3 py-2 rounded-xl bg-[#19212E] border border-white/12 text-xs font-bold text-white hover:bg-[#222C3C] disabled:opacity-40 cursor-pointer min-h-[40px] shrink-0"
              >
                Save
              </button>
            </div>
          </label>

          <div className="block text-[11px] font-semibold text-[#8E9AAF] space-y-1">
            <span className="inline-flex items-center gap-1.5 text-[#FCA5A5]">
              <Youtube className="w-3.5 h-3.5 text-[#EF4444]" />
              <span>YouTube Live / Channel Link (Viewers watch here)</span>
            </span>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const trimmed = ytInput.trim();
                if (!trimmed) {
                  await onUpdateSession({ youtubeUrl: '' });
                  setYtFeedback({ ok: true, text: 'YouTube link cleared.' });
                  return;
                }
                const parsed = parseYouTubeUrl(trimmed);
                if (!parsed) {
                  setYtFeedback({
                    ok: false,
                    text: 'Please paste a valid YouTube link (e.g. youtube.com/live/... or youtube.com/@Channel).',
                  });
                  return;
                }
                await onUpdateSession({
                  youtubeUrl: parsed.cleanUrl,
                  platform: 'youtube',
                  destinationLabel: 'YouTube Live',
                  hasStreamKey: Boolean(streamKey.trim()),
                });
                setYtFeedback({ ok: true, text: 'YouTube link connected! Spectators can watch right inside your Live Score Link.' });
              }}
              className="flex items-center gap-2"
            >
              <input
                type="url"
                value={ytInput}
                onChange={(e) => setYtInput(e.target.value)}
                placeholder="https://youtube.com/live/... or @Channel"
                className="flex-1 rounded-xl bg-[#0A0D12] border border-[#EF4444]/35 px-3 py-2 text-sm text-white placeholder-[#64748B]"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-xs font-bold text-white cursor-pointer min-h-[40px] shrink-0"
              >
                Connect
              </button>
            </form>
            {ytFeedback && (
              <div className={`text-[11px] font-medium pt-0.5 ${ytFeedback.ok ? 'text-[#4ADE80]' : 'text-[#FCA5A5]'}`}>
                {ytFeedback.text}
              </div>
            )}
          </div>

          {streamSession.platform !== 'link' && (
            <div className="space-y-2.5 pt-1">
              <input
                type="text"
                value={rtmpUrl}
                onChange={(e) => onChangeRtmpUrl(e.target.value)}
                placeholder="rtmps://a.rtmp.youtube.com/live2"
                className="w-full rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2.5 text-xs font-mono text-white"
              />
              <input
                type="password"
                value={streamKey}
                onChange={(e) => onChangeStreamKey(e.target.value)}
                placeholder="Paste YouTube Stream Key (stays in memory only)"
                className="w-full rounded-xl bg-[#0A0D12] border border-amber-400/35 px-3 py-2.5 text-xs font-mono text-white"
              />
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-[#8E9AAF] leading-relaxed">
                  Paste your YouTube Studio Stream Key here, then tap <strong>Start Camera Broadcast</strong> to push live video + scorecard directly to YouTube.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateTab('camera')}
                  className="px-3 py-2 rounded-xl bg-[#DC2626] text-white text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0"
                >
                  Open Camera Live →
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Broadcast Graphics Desk */}
      <div className="rounded-2xl bg-[#121720] border border-white/10 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">Broadcast Overlay &amp; Graphics Desk</h3>
            <p className="text-xs text-[#8E9AAF]">Changes push live to the camera feed and every spectator screen.</p>
          </div>
          <div className="flex items-center gap-1.5">
            {(['obsidian', 'pitch', 'classic'] as const).map((theme) => (
              <button
                key={theme}
                type="button"
                onClick={() => onUpdateSession({ overlay: { lowerThirdTheme: theme } })}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold capitalize border cursor-pointer ${
                  streamSession.overlay.lowerThirdTheme === theme
                    ? 'bg-white text-[#0A0D12] border-white'
                    : 'bg-[#19212E] text-[#CBD5E1] border-white/10'
                }`}
              >
                {theme}
              </button>
            ))}
          </div>
        </div>

        {/* Live Lower-Third Preview */}
        <BroadcastScorebug
          match={match}
          summary={summary}
          teamsById={teamsById}
          overlay={streamSession.overlay}
        />

        {/* Overlay Toggles */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {([
            ['showScorebug', 'Scorebug'],
            ['showTicker', 'Target Ticker'],
            ['showPartnershipBar', 'Partnership'],
            ['showRunRateBadge', 'Run Rate'],
          ] as const).map(([key, label]) => {
            const on = streamSession.overlay[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => onUpdateSession({ overlay: { [key]: !on } })}
                className={`px-3 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer min-h-[44px] ${
                  on
                    ? 'bg-[#14532D]/40 border-[#22C55E]/40 text-[#86EFAC]'
                    : 'bg-[#19212E] border-white/10 text-[#8E9AAF]'
                }`}
              >
                {label}: {on ? 'ON' : 'OFF'}
              </button>
            );
          })}
        </div>

        {/* One-Click TV Graphics Triggers + Custom Typing Box */}
        <div className="space-y-3">
          <div className="text-xs font-semibold text-[#8E9AAF] flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5" />
            <span>Push Live Graphic (Type Anything or Use Quick Buttons)</span>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const text = customHeadline.trim();
              if (!text) return;
              await onTriggerGraphic({
                type: 'PARTNERSHIP',
                headline: text.slice(0, 48),
                subline:
                  customSubline.trim().slice(0, 80) ||
                  `${battingTeam?.shortName ?? ''} ${summary.totalRuns}/${summary.wickets} (${summary.oversDisplay})`,
                accent: 'amber',
              });
              setCustomHeadline('');
              setCustomSubline('');
            }}
            className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2"
          >
            <input
              type="text"
              inputMode="text"
              maxLength={48}
              value={customHeadline}
              onChange={(e) => setCustomHeadline(e.target.value)}
              placeholder="Type headline (Hindi / English)..."
              className="rounded-xl bg-[#0A0D12] border border-amber-400/30 px-3 py-2.5 text-sm text-white placeholder-[#64748B] focus:outline-none focus:border-[#F5B742]"
            />
            <input
              type="text"
              inputMode="text"
              maxLength={80}
              value={customSubline}
              onChange={(e) => setCustomSubline(e.target.value)}
              placeholder="Optional subline text..."
              className="rounded-xl bg-[#0A0D12] border border-white/12 px-3 py-2.5 text-sm text-white placeholder-[#64748B] focus:outline-none focus:border-[#F5B742]"
            />
            <button
              type="submit"
              disabled={!customHeadline.trim()}
              className="px-4 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0A0D12] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 min-h-[44px]"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Live</span>
            </button>
          </form>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                onTriggerGraphic({
                  type: 'BATTER_INTRO',
                  headline: striker?.name ?? 'Batter',
                  subline: `AT THE CREASE · ${battingTeam?.shortName ?? ''}`,
                  meta: `${striker?.runs ?? 0} (${striker?.balls ?? 0}) · SR ${striker?.strikeRate ?? 0}`,
                  accent: 'pitch',
                })
              }
              className="px-3.5 py-2 rounded-xl bg-[#19212E] border border-white/10 text-xs font-semibold text-white hover:bg-[#222C3C] cursor-pointer min-h-[40px]"
            >
              Batter Card
            </button>
            <button
              type="button"
              onClick={() =>
                onTriggerGraphic({
                  type: 'BOWLER_INTRO',
                  headline: bowler?.name ?? 'Bowler',
                  subline: 'CURRENT BOWLER',
                  meta: bowler ? `${bowler.oversDisplay} ov · ${bowler.wickets}/${bowler.runs} · Econ ${bowler.economy}` : 'Opening spell',
                  accent: 'slate',
                })
              }
              className="px-3.5 py-2 rounded-xl bg-[#19212E] border border-white/10 text-xs font-semibold text-white hover:bg-[#222C3C] cursor-pointer min-h-[40px]"
            >
              Bowler Card
            </button>
            <button
              type="button"
              onClick={() =>
                onTriggerGraphic({
                  type: 'PARTNERSHIP',
                  headline: `${summary.currentPartnership.runs} (${summary.currentPartnership.balls})`,
                  subline: 'CURRENT PARTNERSHIP',
                  meta: `${summary.currentPartnership.batterAName} & ${summary.currentPartnership.batterBName}`,
                  accent: 'amber',
                })
              }
              className="px-3.5 py-2 rounded-xl bg-[#19212E] border border-white/10 text-xs font-semibold text-[#FDE68A] hover:bg-[#222C3C] cursor-pointer min-h-[40px]"
            >
              Partnership Banner
            </button>
            <button
              type="button"
              onClick={() =>
                onTriggerGraphic({
                  type: 'DRINKS',
                  headline: 'DRINKS BREAK',
                  subline: `${match.title}`,
                  meta: `${battingTeam?.shortName ?? ''} ${summary.totalRuns}/${summary.wickets} (${summary.oversDisplay})`,
                  accent: 'slate',
                })
              }
              className="px-3.5 py-2 rounded-xl bg-[#19212E] border border-white/10 text-xs font-semibold text-[#CBD5E1] hover:bg-[#222C3C] cursor-pointer min-h-[40px]"
            >
              Drinks Break
            </button>
            <button
              type="button"
              onClick={() =>
                onTriggerGraphic({
                  type: 'TIMEOUT',
                  headline: 'STRATEGIC TIMEOUT',
                  subline: 'Match resumes shortly',
                  meta: `CRR ${summary.runRate.toFixed(2)}`,
                  accent: 'amber',
                })
              }
              className="px-3.5 py-2 rounded-xl bg-[#19212E] border border-white/10 text-xs font-semibold text-[#CBD5E1] hover:bg-[#222C3C] cursor-pointer min-h-[40px]"
            >
              Timeout
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
