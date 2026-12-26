import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Facebook,
  Radio,
  Send,
  Share2,
  Sliders,
  Tv,
  Youtube,
} from 'lucide-react';
import {
  getLiveMatchShareUrl,
  getPublicShareBaseUrl,
  PUBLIC_APK_DOWNLOAD_URL,
  shareLinkNativeOrCopy,
} from '../shared/shareLinks.ts';
import {
  DEFAULT_FACEBOOK_RTMP_URL,
  DEFAULT_YOUTUBE_RTMP_URL,
  parseFacebookUrl,
  parseYouTubeUrl,
} from '../shared/youtube.ts';
import type {
  BroadcastGraphicEvent,
  InningsSummary,
  Match,
  StreamOverlaySettings,
  StreamSession,
  Team,
} from '../shared/types.ts';
import type { SocketConnectionState } from '../hooks/useMatchSocket.ts';
import { BroadcastScorebug, resolveThemeId } from './BroadcastScorebug.tsx';
import { ScorecardThemePicker } from './ScorecardThemePicker.tsx';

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
    facebookUrl?: string;
    rtmpStatus?: StreamSession['rtmpStatus'];
    rtmpError?: string;
    overlay?: Partial<StreamOverlaySettings>;
  }) => Promise<void>;
  onTriggerGraphic: (graphic: Omit<BroadcastGraphicEvent, 'id' | 'timestamp'>) => Promise<void>;
  onOpenViewer: () => void;
  onNavigateTab: (tab: 'score' | 'camera' | 'teams') => void;
}

const RTMP_PRESETS: Record<'youtube' | 'facebook' | 'rtmp', { label: string; url: string }> = {
  youtube: { label: 'YouTube Live', url: DEFAULT_YOUTUBE_RTMP_URL },
  facebook: { label: 'Facebook Live', url: DEFAULT_FACEBOOK_RTMP_URL },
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
  const [appCopied, setAppCopied] = useState(false);
  const [apkCopied, setApkCopied] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [destLabel, setDestLabel] = useState(streamSession.destinationLabel);
  const [ytInput, setYtInput] = useState(streamSession.youtubeUrl ?? '');
  const [ytFeedback, setYtFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [fbInput, setFbInput] = useState(streamSession.facebookUrl ?? '');
  const [fbFeedback, setFbFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [customHeadline, setCustomHeadline] = useState('');
  const [customSubline, setCustomSubline] = useState('');

  useEffect(() => {
    setDestLabel(streamSession.destinationLabel);
  }, [streamSession.destinationLabel]);

  useEffect(() => {
    setYtInput(streamSession.youtubeUrl ?? '');
  }, [streamSession.youtubeUrl]);

  useEffect(() => {
    setFbInput(streamSession.facebookUrl ?? '');
  }, [streamSession.facebookUrl]);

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

  const publicAppUrl = getPublicShareBaseUrl();
  const liveShareUrl = getLiveMatchShareUrl(match.id);

  const copyLink = async () => {
    const result = await shareLinkNativeOrCopy({
      title: `Breaking 24 Sports · ${match.title}`,
      text: `Watch live score for ${match.title}:`,
      url: liveShareUrl,
    });
    if (result === 'copied') {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const shareAppLink = async () => {
    const result = await shareLinkNativeOrCopy({
      title: 'Breaking 24 Sports — Live Cricket Scoring & Streaming',
      text: 'Try Breaking 24 Sports for live cricket scoring, camera streaming & instant commentary:',
      url: publicAppUrl,
    });
    if (result === 'copied') {
      setAppCopied(true);
      window.setTimeout(() => setAppCopied(false), 1800);
    }
  };

  const shareApkLink = async () => {
    const result = await shareLinkNativeOrCopy({
      title: 'Download Breaking 24 Sports Android APK',
      text: 'Install the official Breaking 24 Sports Android app directly:',
      url: PUBLIC_APK_DOWNLOAD_URL,
    });
    if (result === 'copied') {
      setApkCopied(true);
      window.setTimeout(() => setApkCopied(false), 1800);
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
      {/* Editorial 4-Step Studio Bar */}
      <div className="studio-inset grid grid-cols-2 sm:grid-cols-4 gap-2 p-2 rounded-xl">
        {[
          { num: '01', step: 'Match', done: true, action: () => onNavigateTab('teams') },
          { num: '02', step: 'Teams', done: Object.keys(teamsById).length >= 2, action: () => onNavigateTab('teams') },
          { num: '03', step: 'Camera', done: false, action: () => onNavigateTab('camera') },
          { num: '04', step: 'Go Live', done: streamSession.isLive, action: () => onUpdateSession({ isLive: !streamSession.isLive }) },
        ].map((item) => (
          <button
            key={item.num}
            type="button"
            onClick={item.action}
            className={`px-3 py-2 rounded-lg text-left text-xs font-bold cursor-pointer min-h-[42px] flex items-center justify-between gap-2 btn-3d btn-3d-sm ${
              item.done
                ? 'btn-3d-green'
                : 'btn-3d-slate'
            }`}
          >
            <span className="truncate">
              <span className="font-mono-num opacity-75 mr-1.5">{item.num}</span>
              <span>{item.step}</span>
            </span>
            {item.done && <Check className="w-3.5 h-3.5 shrink-0" />}
          </button>
        ))}
      </div>

      {/* Go Live Hero Control */}
      <div className="studio-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold">
            {streamSession.isLive && (
              <span className="w-2 h-2 rounded-full bg-[#EF4444] animate-live-pulse shrink-0" />
            )}
            <span className={streamSession.isLive ? 'text-[#FCA5A5]' : 'text-[#94A3B8]'}>
              {streamSession.isLive
                ? `On Air · ${formatDuration(elapsedSec)}`
                : socketStatus === 'connected'
                  ? 'Ready to broadcast'
                  : 'Syncing studio...'}
            </span>
          </div>
          <h2 className="font-display text-3xl font-bold text-white leading-tight tracking-tight">
            {match.title}
          </h2>
          <p className="text-xs text-[#8E9AAF] flex items-center gap-2 font-mono-num">
            <Eye className="w-3.5 h-3.5" />
            <span>{streamSession.viewerCount} watching</span>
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
          className={`px-7 py-4 rounded-2xl font-display text-2xl font-black tracking-wide inline-flex items-center justify-center gap-2.5 cursor-pointer shrink-0 min-h-[58px] btn-3d ${
            streamSession.isLive
              ? 'btn-3d-red'
              : 'btn-3d-green'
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
              className="px-3.5 py-2.5 rounded-xl btn-3d btn-3d-sm btn-3d-green text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0 min-h-[42px]"
            >
              {copied ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
              <span>{copied ? 'Copied' : 'Share'}</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenViewer}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl btn-3d btn-3d-sm btn-3d-slate text-xs font-bold cursor-pointer min-h-[44px]"
            >
              <Tv className="w-4 h-4 text-[#4ADE80]" />
              <span>Preview Live Viewer</span>
            </button>
            <a
              href={liveShareUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl btn-3d btn-3d-sm btn-3d-dark text-xs font-bold min-h-[44px]"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Open New Tab</span>
            </a>
          </div>

          {/* Genuine App & Android APK Share Links for Friends */}
          <div className="pt-3 border-t border-white/10 space-y-2.5">
            <div>
              <h4 className="text-xs font-bold text-white">Share App &amp; APK with Friends</h4>
              <p className="text-[11px] text-[#8E9AAF] mt-0.5">
                Real public web link and direct Android APK download — works on any phone.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={shareAppLink}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl btn-3d btn-3d-sm btn-3d-blue text-xs font-extrabold cursor-pointer min-h-[42px]"
              >
                {appCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{appCopied ? 'App Link Copied!' : 'Share App Link'}</span>
              </button>
              <button
                type="button"
                onClick={shareApkLink}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl btn-3d btn-3d-sm btn-3d-gold text-xs font-extrabold cursor-pointer min-h-[42px]"
              >
                {apkCopied ? <Check className="w-4 h-4" /> : <Download className="w-4 h-4" />}
                <span>{apkCopied ? 'APK Link Copied!' : 'Share Android APK'}</span>
              </button>
            </div>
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

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                className={`py-2 px-2 rounded-xl text-[11px] font-extrabold cursor-pointer min-h-[42px] inline-flex items-center justify-center gap-1.5 btn-3d btn-3d-sm ${
                  streamSession.platform === key
                    ? key === 'facebook'
                      ? 'btn-3d-facebook'
                      : key === 'youtube'
                        ? 'btn-3d-youtube'
                        : key === 'rtmp'
                          ? 'btn-3d-indigo'
                          : 'btn-3d-green'
                    : key === 'facebook'
                      ? 'btn-3d-facebook opacity-80'
                      : key === 'youtube'
                        ? 'btn-3d-youtube opacity-80'
                        : 'btn-3d-dark'
                }`}
              >
                {key === 'youtube' && <Youtube className="w-3.5 h-3.5 shrink-0" />}
                {key === 'facebook' && <Facebook className="w-3.5 h-3.5 shrink-0" />}
                <span>{label}</span>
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
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                value={ytInput}
                onChange={(e) => setYtInput(e.target.value)}
                placeholder="https://youtube.com/live/... or @Channel"
                className="flex-1 rounded-xl bg-[#0A0D12] border border-[#EF4444]/35 px-3 py-2 text-sm text-white placeholder-[#64748B]"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl btn-3d btn-3d-sm btn-3d-youtube text-xs font-extrabold cursor-pointer min-h-[40px] shrink-0"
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

          <div className="block text-[11px] font-semibold text-[#8E9AAF] space-y-1">
            <span className="inline-flex items-center gap-1.5 text-[#93C5FD]">
              <Facebook className="w-3.5 h-3.5 text-[#1877F2]" />
              <span>Facebook Live / Page Link (Viewers watch here)</span>
            </span>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const trimmed = fbInput.trim();
                if (!trimmed) {
                  await onUpdateSession({ facebookUrl: '' });
                  setFbFeedback({ ok: true, text: 'Facebook link cleared.' });
                  return;
                }
                const parsed = parseFacebookUrl(trimmed);
                if (!parsed) {
                  setFbFeedback({
                    ok: false,
                    text: 'Please paste a valid Facebook link (e.g. facebook.com/YourPage/live or fb.watch/...).',
                  });
                  return;
                }
                await onUpdateSession({
                  facebookUrl: parsed.cleanUrl,
                  platform: 'facebook',
                  destinationLabel: 'Facebook Live',
                  hasStreamKey: Boolean(streamKey.trim()),
                });
                setFbFeedback({ ok: true, text: 'Facebook Live link connected! Spectators see a Watch on Facebook button on your Live Score Link.' });
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                value={fbInput}
                onChange={(e) => setFbInput(e.target.value)}
                placeholder="https://facebook.com/YourPage/live or fb.watch/..."
                className="flex-1 min-w-0 rounded-xl bg-[#0A0D12] border border-[#1877F2]/40 px-3 py-2 text-sm text-white placeholder-[#64748B]"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl btn-3d btn-3d-sm btn-3d-facebook text-xs font-extrabold cursor-pointer min-h-[40px] shrink-0"
              >
                Connect
              </button>
            </form>
            {fbFeedback && (
              <div className={`text-[11px] font-medium pt-0.5 ${fbFeedback.ok ? 'text-[#4ADE80]' : 'text-[#FCA5A5]'}`}>
                {fbFeedback.text}
              </div>
            )}
          </div>

          {streamSession.platform !== 'link' && (
            <div className="space-y-2.5 pt-1">
              <input
                type="text"
                value={rtmpUrl}
                onChange={(e) => onChangeRtmpUrl(e.target.value)}
                placeholder={
                  streamSession.platform === 'facebook'
                    ? DEFAULT_FACEBOOK_RTMP_URL
                    : DEFAULT_YOUTUBE_RTMP_URL
                }
                className="w-full rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2.5 text-xs font-mono text-white"
              />
              <input
                type="password"
                value={streamKey}
                onChange={(e) => onChangeStreamKey(e.target.value)}
                placeholder={
                  streamSession.platform === 'facebook'
                    ? 'Paste Facebook Stream Key (stays in memory only)'
                    : streamSession.platform === 'youtube'
                      ? 'Paste YouTube Stream Key (stays in memory only)'
                      : 'Paste RTMP Stream Key (stays in memory only)'
                }
                className="w-full rounded-xl bg-[#0A0D12] border border-amber-400/35 px-3 py-2.5 text-xs font-mono text-white"
              />
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="text-[11px] text-[#8E9AAF] leading-relaxed">
                  {streamSession.platform === 'facebook' ? (
                    <>
                      Get your key in <strong>Facebook Live Producer → Use Stream Key</strong>, paste it above, then open Camera Live to stream directly to Facebook.
                    </>
                  ) : (
                    <>
                      Paste your <strong>YouTube Studio → Go Live → Stream Key</strong> here, then open Camera Live to push live video + scorecard directly.
                    </>
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateTab('camera')}
                  className={`px-3.5 py-2 rounded-xl text-[11px] font-extrabold whitespace-nowrap cursor-pointer shrink-0 min-h-[40px] btn-3d btn-3d-sm ${
                    streamSession.platform === 'facebook'
                      ? 'btn-3d-facebook'
                      : 'btn-3d-youtube'
                  }`}
                >
                  Open {streamSession.platform === 'facebook' ? 'Facebook' : 'Camera'} Live →
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Broadcast Graphics Desk */}
      <div className="rounded-2xl bg-[#121720] border border-white/10 p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-white">Broadcast Overlay &amp; Graphics Desk</h3>
          <p className="text-xs text-[#8E9AAF]">Changes push live to the camera feed and every spectator screen.</p>
        </div>

        <ScorecardThemePicker
          compact
          selectedThemeId={resolveThemeId(streamSession.overlay)}
          selectedSize={streamSession.overlay.scorecardSize ?? 'lg'}
          powerplayLabel={streamSession.overlay.powerplayLabel ?? ''}
          onSelectTheme={(scorecardThemeId) =>
            onUpdateSession({ overlay: { scorecardThemeId } })
          }
          onSelectSize={(scorecardSize) =>
            onUpdateSession({ overlay: { scorecardSize } })
          }
          onSelectPowerplay={(powerplayLabel) =>
            onUpdateSession({ overlay: { powerplayLabel } })
          }
        />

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
