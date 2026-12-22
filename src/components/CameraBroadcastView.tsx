import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bookmark,
  Camera,
  CameraOff,
  CircleDot,
  Download,
  Globe,
  Mic,
  MicOff,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Radio,
  RotateCcw,
  Send,
  Square,
  SwitchCamera,
  Undo2,
  UserPlus,
  X,
  Youtube,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  BallEvent,
  BroadcastGraphicEvent,
  ExtraType,
  InningsSummary,
  Match,
  Player,
  StreamOverlaySettings,
  StreamSession,
  Team,
  WicketType,
} from '../shared/types.ts';
import { ballLabel, getPlayerName, getShortName } from '../shared/scoringEngine.ts';
import { DEFAULT_THUMBNAILS } from '../shared/seedData.ts';
import { DEFAULT_YOUTUBE_RTMP_URL, parseYouTubeUrl } from '../shared/youtube.ts';
import { ballToneClass, BroadcastGraphicOverlay } from './BroadcastScorebug.tsx';

interface CameraBroadcastViewProps {
  match: Match;
  summary: InningsSummary;
  teamsById: Record<string, Team>;
  streamSession: StreamSession;
  activeGraphic: BroadcastGraphicEvent | null;
  busy: boolean;
  standaloneMode: boolean;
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
  onTriggerGraphic: (graphic: Omit<BroadcastGraphicEvent, 'id' | 'timestamp'>) => Promise<void>;
  onMarkHighlight: (thumbnailDataUrl?: string, durationSec?: number) => Promise<void>;
  onToggleLive: () => Promise<void>;
}

type LangMode = 'both' | 'hi' | 'en';

function label(en: string, hi: string, mode: LangMode): string {
  if (mode === 'en') return en;
  if (mode === 'hi') return hi;
  return `${en} / ${hi}`;
}

const WICKET_TYPES_BI: Array<{ value: WicketType; en: string; hi: string }> = [
  { value: 'Bowled', en: 'Bowled', hi: 'बोल्ड' },
  { value: 'Caught', en: 'Caught', hi: 'कैच' },
  { value: 'LBW', en: 'LBW', hi: 'एलबीडब्ल्यू' },
  { value: 'Run Out', en: 'Run Out', hi: 'रन आउट' },
  { value: 'Stumped', en: 'Stumped', hi: 'स्टंप' },
  { value: 'Hit Wicket', en: 'Hit Wicket', hi: 'हिट विकेट' },
];

const EXTRAS_BI: Array<{ code: ExtraType; en: string; hi: string }> = [
  { code: 'WD', en: 'Wide', hi: 'वाइड' },
  { code: 'NB', en: 'No Ball', hi: 'नो बॉल' },
  { code: 'B', en: 'Bye', hi: 'बाई' },
  { code: 'LB', en: 'Leg Bye', hi: 'लेग बाई' },
];

const RUN_SUB_HI: Record<number, { en: string; hi: string }> = {
  0: { en: 'Dot', hi: 'डॉट' },
  1: { en: 'Single', hi: 'एक' },
  2: { en: 'Double', hi: 'दो' },
  3: { en: 'Triple', hi: 'तीन' },
  4: { en: 'Four', hi: 'चौका' },
  5: { en: 'Five', hi: 'पाँच' },
  6: { en: 'Six', hi: 'छक्का' },
  7: { en: 'Seven', hi: 'सात' },
  8: { en: 'Eight', hi: 'आठ' },
  9: { en: 'Nine', hi: 'नौ' },
  10: { en: 'Ten', hi: 'दस' },
};

interface EditableKeyword {
  id: string;
  type: BroadcastGraphicEvent['type'];
  en: string;
  hi: string;
  accent: BroadcastGraphicEvent['accent'];
}

const TV_KEYWORDS_KEY = 'breaking24_tv_keywords_v2';

const DEFAULT_TV_KEYWORDS: EditableKeyword[] = [
  { id: 'kw-four', type: 'FOUR', en: 'FOUR', hi: 'चौका!', accent: 'pitch' },
  { id: 'kw-six', type: 'SIX', en: 'SIX', hi: 'छक्का!', accent: 'amber' },
  { id: 'kw-wicket', type: 'WICKET', en: 'WICKET', hi: 'आउट!', accent: 'crimson' },
  { id: 'kw-lbw', type: 'WICKET', en: 'LBW APPEAL', hi: 'एलबीडब्ल्यू अपील', accent: 'crimson' },
  { id: 'kw-freehit', type: 'FREE_HIT', en: 'FREE HIT', hi: 'फ्री हिट', accent: 'amber' },
  { id: 'kw-drinks', type: 'DRINKS', en: 'DRINKS', hi: 'ड्रिंक्स ब्रेक', accent: 'slate' },
  { id: 'kw-timeout', type: 'TIMEOUT', en: 'TIMEOUT', hi: 'टाइमआउट', accent: 'amber' },
];

function loadInitialTvKeywords(): EditableKeyword[] {
  try {
    const saved = window.localStorage.getItem(TV_KEYWORDS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (k): k is EditableKeyword =>
            Boolean(k && typeof k.id === 'string' && typeof k.en === 'string')
        );
      }
    }
    const legacyRaw = window.localStorage.getItem('breaking24_custom_keywords_v1');
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      if (Array.isArray(legacy)) {
        const migrated: EditableKeyword[] = legacy
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((text, idx) => ({
            id: `kw-legacy-${idx}-${Date.now()}`,
            type: 'PARTNERSHIP',
            en: text,
            hi: text,
            accent: 'amber',
          }));
        return [...migrated, ...DEFAULT_TV_KEYWORDS];
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_TV_KEYWORDS;
}

/**
 * Draws the broadcast lower-third scorecard onto the 1280×720 compositor canvas
 * so recorded WebM clips and RTMP streams bake the live TV graphics directly into video.
 */
function drawScorebugOnCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  match: Match,
  summary: InningsSummary,
  teamsById: Record<string, Team>,
  session: StreamSession,
  graphic: BroadcastGraphicEvent | null
) {
  if (!session.overlay.showScorebug) return;

  const battingTeam = teamsById[summary.battingTeamId];
  const bowlingTeam = teamsById[summary.bowlingTeamId];
  const inn = match.innings[summary.inningsIndex];
  const striker = summary.batters.find((b) => b.playerId === inn?.strikerId);
  const nonStriker = summary.batters.find((b) => b.playerId === inn?.nonStrikerId);
  const bowler = summary.bowlers.find((b) => b.playerId === inn?.currentBowlerId);

  const scrim = ctx.createLinearGradient(0, h - 180, 0, h);
  scrim.addColorStop(0, 'rgba(0,0,0,0)');
  scrim.addColorStop(1, 'rgba(0,0,0,0.68)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, h - 180, w, 180);

  if (session.isLive) {
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.roundRect(28, 24, 92, 34, 8);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 16px "DM Sans", sans-serif';
    ctx.fillText('LIVE', 56, 47);
    ctx.beginPath();
    ctx.arc(44, 41, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  const bx = 28;
  const by = h - 118;
  const bw = w - 56;
  const bh = 90;

  ctx.fillStyle = 'rgba(10, 13, 18, 0.92)';
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = battingTeam?.accentColor ?? '#16A34A';
  ctx.fillRect(bx + 1, by + 1, 8, bh - 2);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 13px "DM Sans", sans-serif';
  ctx.fillText(`${battingTeam?.shortName ?? 'BAT'} v ${bowlingTeam?.shortName ?? 'BWL'}`, bx + 26, by + 26);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 42px "Barlow Condensed", sans-serif';
  ctx.fillText(`${summary.totalRuns}/${summary.wickets}`, bx + 26, by + 64);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillText(summary.oversDisplay, bx + 150, by + 60);

  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.moveTo(bx + 260, by + 14);
  ctx.lineTo(bx + 260, by + 74);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 17px "DM Sans", sans-serif';
  ctx.fillText(striker ? `${getShortName(striker.name)}*` : '—', bx + 280, by + 36);
  ctx.textAlign = 'right';
  ctx.font = 'bold 17px "JetBrains Mono", monospace';
  ctx.fillText(striker ? `${striker.runs}(${striker.balls})` : '0(0)', bx + 540, by + 36);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 16px "DM Sans", sans-serif';
  ctx.fillText(nonStriker ? getShortName(nonStriker.name) : '—', bx + 280, by + 62);
  ctx.textAlign = 'right';
  ctx.font = '500 16px "JetBrains Mono", monospace';
  ctx.fillText(nonStriker ? `${nonStriker.runs}(${nonStriker.balls})` : '0(0)', bx + 540, by + 62);

  ctx.textAlign = 'left';
  ctx.beginPath();
  ctx.moveTo(bx + 566, by + 14);
  ctx.lineTo(bx + 566, by + 74);
  ctx.stroke();

  ctx.fillStyle = '#FDE68A';
  ctx.font = '600 17px "DM Sans", sans-serif';
  ctx.fillText(bowler ? getShortName(bowler.name) : 'Bowler', bx + 586, by + 36);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 17px "JetBrains Mono", monospace';
  ctx.fillText(
    bowler ? `${bowler.wickets}-${bowler.runs} (${bowler.oversDisplay})` : '0-0 (0.0)',
    bx + 586,
    by + 62
  );

  const recent = summary.currentOverBalls.slice(-6);
  recent.forEach((b, i) => {
    const px = bx + 830 + i * 42;
    const py = by + 26;
    ctx.fillStyle = b.isWicket
      ? '#DC2626'
      : b.runsOffBat === 6
        ? '#F59E0B'
        : b.runsOffBat === 4
          ? '#16A34A'
          : '#1E293B';
    ctx.beginPath();
    ctx.roundRect(px, py, 34, 34, 6);
    ctx.fill();
    ctx.fillStyle = b.runsOffBat === 6 ? '#0A0D12' : '#FFFFFF';
    ctx.font = 'bold 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(ballLabel(b), px + 17, py + 22);
  });
  ctx.textAlign = 'left';

  if (session.overlay.showTicker) {
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    const info =
      summary.target !== undefined
        ? `TARGET ${summary.target} · NEED ${summary.requiredRuns} OFF ${summary.remainingBalls} · RRR ${summary.requiredRunRate?.toFixed(2)}`
        : `CRR ${summary.runRate.toFixed(2)} · P'SHIP ${summary.currentPartnership.runs} (${summary.currentPartnership.balls})`;
    ctx.fillText(info, bx + 830, by + 79);
  }

  if (graphic) {
    const isWicket = graphic.accent === 'crimson';
    const isAmber = graphic.accent === 'amber';
    ctx.fillStyle = isWicket ? '#DC2626' : isAmber ? '#F59E0B' : '#16A34A';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 220, h / 2 - 80, 440, 126, 20);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = isAmber ? '#0A0D12' : '#FFFFFF';
    ctx.font = 'bold 52px "Barlow Condensed", sans-serif';
    ctx.fillText(graphic.headline, w / 2, h / 2 - 14);
    if (graphic.subline) {
      ctx.font = '600 18px "DM Sans", sans-serif';
      ctx.fillText(graphic.subline, w / 2, h / 2 + 24);
    }
    ctx.textAlign = 'left';
  }
}

export const CameraBroadcastView: React.FC<CameraBroadcastViewProps> = ({
  match,
  summary,
  teamsById,
  streamSession,
  activeGraphic,
  busy,
  standaloneMode,
  rtmpUrl,
  streamKey,
  onChangeRtmpUrl,
  onChangeStreamKey,
  onUpdateSession,
  onRecordBall,
  onUndo,
  onAction,
  onEditBall,
  onSavePlayer,
  onTriggerGraphic,
  onMarkHighlight,
  onToggleLive,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackImgRef = useRef<HTMLImageElement | null>(null);
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioRafRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const rtmpWsRef = useRef<WebSocket | null>(null);
  const rtmpRecorderRef = useRef<MediaRecorder | null>(null);

  // Camera & Recording state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraPinned, setCameraPinned] = useState(true);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [micMuted, setMicMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [replayUrl, setReplayUrl] = useState<string | null>(null);
  const [slowMo, setSlowMo] = useState(false);
  const [lastClipUrl, setLastClipUrl] = useState<string | null>(null);

  // YouTube Live RTMP relay state (stream key kept strictly in parent React memory)
  const [showYoutubePanel, setShowYoutubePanel] = useState(false);
  const [ytInput, setYtInput] = useState(streamSession.youtubeUrl ?? '');
  const [ytStatus, setYtStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [ytMessage, setYtMessage] = useState<string | null>(null);

  // Camera Zoom state (hardware optical zoom + seamless digital center-crop zoom)
  const [zoom, setZoom] = useState(1);
  const [maxZoom, setMaxZoom] = useState(5);
  const [hwZoomRange, setHwZoomRange] = useState<{ min: number; max: number; step: number } | null>(null);
  const zoomRef = useRef(1);
  const digitalZoomRef = useRef(1);
  const hwZoomRangeRef = useRef<{ min: number; max: number; step: number } | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef(1);

  // Language mode (Bilingual Hindi + English default)
  const [lang, setLang] = useState<LangMode>('both');

  // Full live scoring state inside Camera section
  const [selectedExtra, setSelectedExtra] = useState<ExtraType | null>(null);
  const [showWicketSheet, setShowWicketSheet] = useState(false);
  const [showBowlerSheet, setShowBowlerSheet] = useState(false);
  const [showBatterSheet, setShowBatterSheet] = useState<'striker' | 'nonStriker' | null>(null);
  const [editingBall, setEditingBall] = useState<BallEvent | null>(null);

  const [wicketType, setWicketType] = useState<WicketType>('LBW');
  const [dismissedId, setDismissedId] = useState('');
  const [fielderName, setFielderName] = useState('');
  const [nextBatterId, setNextBatterId] = useState('');
  const [newWicketBatterName, setNewWicketBatterName] = useState('');
  const [wicketRuns, setWicketRuns] = useState(0);

  const [editRuns, setEditRuns] = useState(0);
  const [editExtraType, setEditExtraType] = useState<ExtraType | ''>('');
  const [editIsWicket, setEditIsWicket] = useState(false);
  const [editCommentary, setEditCommentary] = useState('');
  const [editBatterId, setEditBatterId] = useState('');
  const [editBowlerId, setEditBowlerId] = useState('');

  // Quick inline Add / Rename player state
  const [newPlayerName, setNewPlayerName] = useState('');
  const [renamingPlayer, setRenamingPlayer] = useState<{ teamId: string; playerId: string; name: string } | null>(null);

  // Keyboard-friendly custom live TV text & 100% editable keywords (nothing fixed!)
  const [customHeadline, setCustomHeadline] = useState('');
  const [customSubline, setCustomSubline] = useState('');
  const [customRunsInput, setCustomRunsInput] = useState('');
  const [tvKeywords, setTvKeywords] = useState<EditableKeyword[]>(loadInitialTvKeywords);
  const [editingKeywordsMode, setEditingKeywordsMode] = useState(false);
  const [editingKeywordId, setEditingKeywordId] = useState<string | null>(null);
  const [editKwEn, setEditKwEn] = useState('');
  const [editKwHi, setEditKwHi] = useState('');

  // Quick Edit Match Info inside Camera section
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

  const stateRef = useRef({ match, summary, teamsById, streamSession, activeGraphic });
  stateRef.current = { match, summary, teamsById, streamSession, activeGraphic };

  useEffect(() => {
    const img = new Image();
    img.src = DEFAULT_THUMBNAILS.ground;
    img.onload = () => {
      fallbackImgRef.current = img;
    };
    const logo = new Image();
    logo.src = '/assets/aistudio/Breaking24Sports_logo_9175c00e.png';
    logo.onload = () => {
      logoImgRef.current = logo;
    };
  }, []);

  const stopCamera = useCallback(() => {
    if (audioRafRef.current !== null) {
      cancelAnimationFrame(audioRafRef.current);
      audioRafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setCameraActive(false);
    setMicLevel(0);
    setHwZoomRange(null);
    hwZoomRangeRef.current = null;
    setMaxZoom(5);
    setZoom(1);
    zoomRef.current = 1;
    digitalZoomRef.current = 1;
  }, []);

  const applyZoom = useCallback(async (rawZoom: number) => {
    const cap = hwZoomRangeRef.current;
    const upper = cap ? Math.max(5, cap.max) : 5;
    const clamped = Math.max(1, Math.min(upper, Math.round(rawZoom * 10) / 10));
    setZoom(clamped);
    zoomRef.current = clamped;

    const videoTrack = streamRef.current?.getVideoTracks()[0];
    if (videoTrack && cap) {
      const hwTarget = Math.max(cap.min, Math.min(cap.max, clamped));
      const step = cap.step > 0 ? cap.step : 0.1;
      const quantized = Math.round(hwTarget / step) * step;
      const clampedHw = Math.max(cap.min, Math.min(cap.max, quantized));
      try {
        await videoTrack.applyConstraints({
          advanced: [{ zoom: clampedHw } as MediaTrackConstraintSet],
        });
        digitalZoomRef.current = clampedHw > 0 ? Math.max(1, clamped / clampedHw) : clamped;
        return;
      } catch {
        // Device rejected hardware zoom constraint — fall back smoothly to digital canvas zoom.
      }
    }
    digitalZoomRef.current = clamped;
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user' = facingMode) => {
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          label(
            'Camera not available here. Using broadcast preview canvas.',
            'यहाँ कैमरा उपलब्ध नहीं है। ब्रॉडकास्ट प्रीव्यू कैनवास चल रहा है।',
            lang
          )
        );
        return;
      }
      stopCamera();
      try {
        const media = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
          },
        });
        streamRef.current = media;
        if (videoRef.current) {
          videoRef.current.srcObject = media;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);

        // Detect hardware optical/sensor zoom capability when available (e.g., Android Chrome / Capacitor WebView)
        const videoTrack = media.getVideoTracks()[0];
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          try {
            const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {
              zoom?: { min?: number; max?: number; step?: number };
            };
            if (caps.zoom && typeof caps.zoom.max === 'number' && caps.zoom.max > 1) {
              const range = {
                min: typeof caps.zoom.min === 'number' ? caps.zoom.min : 1,
                max: caps.zoom.max,
                step: typeof caps.zoom.step === 'number' ? caps.zoom.step : 0.1,
              };
              hwZoomRangeRef.current = range;
              setHwZoomRange(range);
              setMaxZoom(Math.max(5, Math.round(range.max * 10) / 10));
            }
          } catch {
            // Ignore capability inspection errors on unsupported devices.
          }
        }

        const audioTrack = media.getAudioTracks()[0];
        if (audioTrack) {
          const ctx = new AudioContext();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(media);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (!audioCtxRef.current) return;
            analyser.getByteFrequencyData(data);
            const avg = data.reduce((a, b) => a + b, 0) / data.length;
            setMicLevel(Math.min(100, Math.round((avg / 140) * 100)));
            audioRafRef.current = requestAnimationFrame(tick);
          };
          tick();
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Permission denied';
        setCameraError(`Camera error (${msg}). Allow camera permission in settings.`);
      }
    },
    [facingMode, stopCamera, lang]
  );

  const flipCamera = async () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (cameraActive) await startCamera(next);
  };

  const toggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const renderFrame = () => {
      const w = canvas.width;
      const h = canvas.height;
      const video = videoRef.current;
      const dZoom = Math.max(1, digitalZoomRef.current);
      if (video && video.readyState >= 2 && streamRef.current) {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const vr = vw / Math.max(1, vh);
        const cr = w / h;
        let baseSw = vw;
        let baseSh = vh;
        if (vr > cr) {
          baseSw = vh * cr;
        } else {
          baseSh = vw / cr;
        }
        const sw = baseSw / dZoom;
        const sh = baseSh / dZoom;
        const sx = (vw - sw) / 2;
        const sy = (vh - sh) / 2;
        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
      } else if (fallbackImgRef.current) {
        const img = fallbackImgRef.current;
        const iw = img.naturalWidth || w;
        const ih = img.naturalHeight || h;
        const ir = iw / Math.max(1, ih);
        const cr = w / h;
        let baseSw = iw;
        let baseSh = ih;
        if (ir > cr) {
          baseSw = ih * cr;
        } else {
          baseSh = iw / cr;
        }
        const sw = baseSw / dZoom;
        const sh = baseSh / dZoom;
        const sx = (iw - sw) / 2;
        const sy = (ih - sh) / 2;
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
      } else {
        ctx.fillStyle = '#0A0D12';
        ctx.fillRect(0, 0, w, h);
      }

      const s = stateRef.current;
      drawScorebugOnCanvas(
        ctx,
        w,
        h,
        s.match,
        s.summary,
        s.teamsById,
        s.streamSession,
        s.activeGraphic
      );
      if (logoImgRef.current) {
        const lw = 72;
        const lh = 61;
        const lx = w - lw - 24;
        const ly = 28;
        ctx.save();
        ctx.globalAlpha = 0.94;
        ctx.fillStyle = 'rgba(7, 11, 24, 0.78)';
        ctx.strokeStyle = 'rgba(245, 183, 66, 0.48)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(lx - 5, ly - 5, lw + 10, lh + 10, 10);
        ctx.fill();
        ctx.stroke();
        ctx.drawImage(logoImgRef.current, lx, ly, lw, lh);
        ctx.restore();
      }
      rafRef.current = requestAnimationFrame(renderFrame);
    };

    rafRef.current = requestAnimationFrame(renderFrame);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  const startRecording = () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') return;
    recordedChunksRef.current = [];
    setRecordSeconds(0);
    const canvasStream = canvas.captureStream(30);
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((track) => canvasStream.addTrack(track));
    }
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm')
        ? 'video/webm'
        : '';
    try {
      const recorder = mimeType
        ? new MediaRecorder(canvasStream, { mimeType, videoBitsPerSecond: 2_500_000 })
        : new MediaRecorder(canvasStream);
      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) recordedChunksRef.current.push(evt.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        setLastClipUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
      };
      recorder.start(1000);
      recorderRef.current = recorder;
      setIsRecording(true);
    } catch {
      setCameraError('Recording is not supported in this browser.');
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    recorderRef.current = null;
    setIsRecording(false);
  };

  const openInstantReplay = () => {
    if (recordedChunksRef.current.length > 0) {
      const tail = recordedChunksRef.current.slice(-10);
      const blob = new Blob(tail, { type: 'video/webm' });
      setReplayUrl(URL.createObjectURL(blob));
      setSlowMo(true);
    } else if (lastClipUrl) {
      setReplayUrl(lastClipUrl);
      setSlowMo(true);
    } else {
      setReplayUrl('empty');
    }
  };

  const handleCaptureHighlight = async () => {
    let thumbDataUrl: string | undefined;
    if (canvasRef.current) {
      try {
        thumbDataUrl = canvasRef.current.toDataURL('image/jpeg', 0.72);
      } catch {
        thumbDataUrl = undefined;
      }
    }
    await onMarkHighlight(thumbDataUrl, Math.max(8, Math.min(20, recordSeconds || 12)));
  };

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

  useEffect(() => {
    setYtInput(streamSession.youtubeUrl ?? '');
  }, [streamSession.youtubeUrl]);

  const stopYoutubeRelay = useCallback(() => {
    if (rtmpRecorderRef.current && rtmpRecorderRef.current.state !== 'inactive') {
      try {
        rtmpRecorderRef.current.stop();
      } catch {
        // ignore stop errors
      }
    }
    rtmpRecorderRef.current = null;
    if (rtmpWsRef.current) {
      try {
        if (rtmpWsRef.current.readyState === WebSocket.OPEN) {
          rtmpWsRef.current.send(JSON.stringify({ type: 'stop' }));
        }
        rtmpWsRef.current.close();
      } catch {
        // ignore close errors
      }
      rtmpWsRef.current = null;
    }
    setYtStatus('idle');
    setYtMessage(null);
  }, []);

  useEffect(() => {
    return () => {
      stopYoutubeRelay();
    };
  }, [stopYoutubeRelay]);

  const startYoutubeRelay = async () => {
    if (standaloneMode) {
      setYtStatus('error');
      setYtMessage(
        label(
          'Live RTMP push requires the web server relay. Save your YouTube link below or record & upload from this device.',
          'सीधे YouTube RTMP के लिए सर्वर कनेक्शन चाहिए। नीचे अपना YouTube लिंक सेव करें या वीडियो रिकॉर्ड करें।',
          lang
        )
      );
      return;
    }
    const cleanKey = streamKey.trim();
    if (!cleanKey) {
      setShowYoutubePanel(true);
      setYtStatus('error');
      setYtMessage(label('Enter your YouTube Stream Key first.', 'पहले अपनी YouTube Stream Key डालें।', lang));
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;

    setYtStatus('connecting');
    setYtMessage(label('Connecting to YouTube Live...', 'YouTube Live से कनेक्ट हो रहा है...', lang));

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/rtmp`);
    rtmpWsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'start',
          matchId: match.id,
          rtmpUrl: rtmpUrl.trim() || DEFAULT_YOUTUBE_RTMP_URL,
          streamKey: cleanKey,
        })
      );

      try {
        const videoStream = canvas.captureStream(30);
        const audioTracks = streamRef.current?.getAudioTracks() ?? [];
        const combined = new MediaStream([
          ...videoStream.getVideoTracks(),
          ...audioTracks,
        ]);
        const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
          ? 'video/webm;codecs=vp8,opus'
          : 'video/webm';
        const rec = new MediaRecorder(combined, {
          mimeType: mime,
          videoBitsPerSecond: 2_500_000,
        });
        rec.ondataavailable = (ev) => {
          if (ev.data.size > 0 && ws.readyState === WebSocket.OPEN) {
            ev.data.arrayBuffer().then((buf) => {
              if (ws.readyState === WebSocket.OPEN) ws.send(buf);
            });
          }
        };
        rec.start(500);
        rtmpRecorderRef.current = rec;
      } catch {
        setYtStatus('error');
        setYtMessage(label('Could not start video encoder on this browser.', 'इस ब्राउज़र में वीडियो एनकोडर शुरू नहीं हुआ।', lang));
        ws.close();
      }
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as { type?: string; message?: string };
        if (msg.type === 'status') {
          setYtStatus('live');
          setYtMessage(msg.message ?? label('LIVE on YouTube!', 'YouTube पर LIVE है!', lang));
        } else if (msg.type === 'error') {
          setYtStatus('error');
          setYtMessage(msg.message ?? label('YouTube connection error.', 'YouTube कनेक्शन में समस्या।', lang));
          if (rtmpRecorderRef.current && rtmpRecorderRef.current.state !== 'inactive') {
            rtmpRecorderRef.current.stop();
          }
        } else if (msg.type === 'stopped') {
          setYtStatus('idle');
          setYtMessage(null);
        }
      } catch {
        // ignore non-json frames
      }
    };

    ws.onerror = () => {
      setYtStatus('error');
      setYtMessage(label('Could not reach RTMP relay server.', 'RTMP सर्वर से कनेक्ट नहीं हो पाया।', lang));
    };

    ws.onclose = () => {
      if (rtmpRecorderRef.current && rtmpRecorderRef.current.state !== 'inactive') {
        try {
          rtmpRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      rtmpRecorderRef.current = null;
      rtmpWsRef.current = null;
      setYtStatus((cur) => (cur === 'live' || cur === 'connecting' ? 'idle' : cur));
    };
  };

  const handleSaveYoutubeLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = ytInput.trim();
    if (!trimmed) {
      await onUpdateSession({ youtubeUrl: '' });
      setYtMessage(label('YouTube link cleared.', 'YouTube लिंक हटा दिया गया।', lang));
      return;
    }
    const parsed = parseYouTubeUrl(trimmed);
    if (!parsed) {
      setYtStatus('error');
      setYtMessage(
        label(
          'Enter a valid YouTube link (e.g. youtube.com/live/... or youtu.be/...)',
          'सही YouTube लिंक डालें (जैसे youtube.com/live/... या youtu.be/...)',
          lang
        )
      );
      return;
    }
    await onUpdateSession({
      youtubeUrl: parsed.cleanUrl,
      platform: 'youtube',
      destinationLabel: 'YouTube Live',
      hasStreamKey: Boolean(streamKey.trim()),
    });
    setYtStatus('idle');
    setYtMessage(label('YouTube channel/live link saved for viewers!', 'YouTube लिंक लाइव दर्शकों के लिए सेव हो गया!', lang));
  };

  const openWicketModal = (presetType: WicketType = 'Caught') => {
    setDismissedId(inn?.strikerId ?? '');
    setWicketType(presetType);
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

  const saveTvKeywords = (next: EditableKeyword[]) => {
    setTvKeywords(next);
    try {
      window.localStorage.setItem(TV_KEYWORDS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const handleShowCustomGraphic = async (e?: React.FormEvent) => {
    e?.preventDefault();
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
  };

  const handleSaveCustomKeyword = () => {
    const enText = customHeadline.trim().slice(0, 36);
    if (!enText) return;
    const hiText = customSubline.trim().slice(0, 36) || enText;
    const nextItem: EditableKeyword = {
      id: `kw-${Date.now().toString(36)}`,
      type: 'PARTNERSHIP',
      en: enText,
      hi: hiText,
      accent: 'amber',
    };
    saveTvKeywords([nextItem, ...tvKeywords].slice(0, 24));
    setCustomHeadline('');
    setCustomSubline('');
  };

  const startEditKeyword = (kw: EditableKeyword) => {
    setEditingKeywordId(kw.id);
    setEditKwEn(kw.en);
    setEditKwHi(kw.hi);
  };

  const saveEditedKeyword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingKeywordId) return;
    const enVal = editKwEn.trim().slice(0, 36);
    const hiVal = editKwHi.trim().slice(0, 36);
    if (!enVal && !hiVal) return;
    saveTvKeywords(
      tvKeywords.map((kw) =>
        kw.id === editingKeywordId
          ? { ...kw, en: enVal || hiVal, hi: hiVal || enVal }
          : kw
      )
    );
    setEditingKeywordId(null);
  };

  const handleRemoveKeyword = (id: string) => {
    saveTvKeywords(tvKeywords.filter((item) => item.id !== id));
    if (editingKeywordId === id) setEditingKeywordId(null);
  };

  const handleResetDefaultKeywords = () => {
    saveTvKeywords(DEFAULT_TV_KEYWORDS);
    setEditingKeywordId(null);
  };

  const handleCustomRunsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Math.max(0, Math.min(10, Math.floor(Number(customRunsInput))));
    if (customRunsInput.trim() === '' || Number.isNaN(num)) return;
    await handleRunTap(num);
    setCustomRunsInput('');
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

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const getTouchDistance = (touches: React.TouchList) => {
    if (touches.length < 2) return 0;
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  const handleViewportTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      pinchStartDistRef.current = getTouchDistance(e.touches);
      pinchStartZoomRef.current = zoomRef.current;
    }
  };

  const handleViewportTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartDistRef.current && pinchStartDistRef.current > 0) {
      const dist = getTouchDistance(e.touches);
      const scale = dist / pinchStartDistRef.current;
      void applyZoom(pinchStartZoomRef.current * scale);
    }
  };

  const handleViewportTouchEnd = () => {
    pinchStartDistRef.current = null;
  };

  const zoomPresets = useMemo(() => {
    const base = [1, 1.5, 2, 3, 5];
    if (maxZoom > 5.5) return [1, 1.5, 2, 3, 5, Math.floor(maxZoom)];
    return base;
  }, [maxZoom]);

  return (
    <div className="space-y-4">
      <video ref={videoRef} playsInline muted className="hidden" />

      {/* PINNED LIVE CAMERA + BROADCAST SCOREBUG VIEWPORT (stays fixed on mobile while controls scroll underneath!) */}
      <div
        className={
          cameraPinned
            ? 'sticky top-[66px] md:top-[70px] z-20 -mx-3 sm:mx-0 px-3 sm:px-0 pt-1 pb-2 bg-[#0A0D12]/98 backdrop-blur-md shadow-[0_14px_30px_rgba(0,0,0,0.72)]'
            : ''
        }
      >
        <div
          onTouchStart={handleViewportTouchStart}
          onTouchMove={handleViewportTouchMove}
          onTouchEnd={handleViewportTouchEnd}
          onTouchCancel={handleViewportTouchEnd}
          className="relative w-full aspect-video rounded-2xl overflow-hidden bg-[#0A0D12] border border-white/15 shadow-2xl touch-pan-y select-none"
        >
          <canvas ref={canvasRef} width={1280} height={720} className="w-full h-full object-cover block" />

          <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-20 pointer-events-none">
            <div className="flex items-center gap-1.5 pointer-events-auto flex-wrap">
              {(streamSession.isLive || ytStatus === 'live') && (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-2.5 py-1 text-xs font-bold text-white shadow">
                  <span className="w-2 h-2 rounded-full bg-white animate-live-pulse" />
                  {ytStatus === 'live' ? label('YT LIVE', 'यूट्यूब लाइव', lang) : label('LIVE', 'लाइव', lang)}
                </span>
              )}
              {isRecording && (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-black/75 border border-white/15 px-2.5 py-1 text-xs font-mono-num font-bold text-[#F87171]">
                  <CircleDot className="w-3.5 h-3.5" />
                  REC {formatTimer(recordSeconds)}
                </span>
              )}
              {zoom > 1.01 && (
                <span className="inline-flex items-center rounded-lg bg-black/75 border border-[#22C55E]/40 px-2 py-1 text-xs font-mono-num font-bold text-[#4ADE80]">
                  {zoom.toFixed(1)}×
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 pointer-events-auto">
              <button
                type="button"
                onClick={() => setCameraPinned((p) => !p)}
                title={cameraPinned ? 'Unpin camera' : 'Pin camera to top'}
                className="inline-flex items-center gap-1 rounded-lg bg-black/75 border border-white/15 px-2 py-1 text-[10px] font-bold text-white hover:bg-black/90 cursor-pointer"
              >
                {cameraPinned ? <Pin className="w-3 h-3 text-[#4ADE80]" /> : <PinOff className="w-3 h-3 text-[#94A3B8]" />}
                <span>{cameraPinned ? label('Pinned', 'पिन', lang) : label('Pin', 'पिन करें', lang)}</span>
              </button>
              <span className="rounded-lg bg-black/65 border border-white/10 px-2 py-1 text-[10px] font-medium text-[#CBD5E1]">
                {cameraActive
                  ? facingMode === 'environment'
                    ? label('Back', 'पीछे', lang)
                    : label('Front', 'आगे', lang)
                  : label('Preview', 'प्रीव्यू', lang)}
              </span>
            </div>
          </div>

          <BroadcastGraphicOverlay graphic={activeGraphic} />
        </div>
      </div>

      {/* CAMERA ZOOM BAR (Optical + Digital Canvas Zoom · Pinch / Slider / Presets) */}
      <div className="rounded-2xl bg-[#121720] border border-white/10 px-3.5 py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#CBD5E1]">
            <ZoomIn className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
            <span>{label('Camera Zoom', 'कैमरा ज़ूम', lang)}</span>
            {hwZoomRange && cameraActive && (
              <span className="text-[10px] text-[#64748B]">
                · {label('Optical + Digital', 'ऑप्टिकल + डिजिटल', lang)}
              </span>
            )}
          </div>
          <span className="font-mono-num text-xs font-bold text-[#4ADE80]">{zoom.toFixed(1)}×</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => void applyZoom(zoom - 0.5)}
            disabled={zoom <= 1}
            className="w-10 h-10 rounded-xl bg-[#19212E] border border-white/10 flex items-center justify-center text-white hover:bg-[#222C3C] cursor-pointer disabled:opacity-35 shrink-0"
          >
            <ZoomOut className="w-4 h-4" />
          </button>

          <input
            type="range"
            aria-label={label('Camera zoom level', 'कैमरा ज़ूम स्तर', lang)}
            min={1}
            max={maxZoom}
            step={0.1}
            value={zoom}
            onChange={(e) => void applyZoom(Number(e.target.value))}
            className="flex-1 h-2 accent-[#22C55E] cursor-pointer"
          />

          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => void applyZoom(zoom + 0.5)}
            disabled={zoom >= maxZoom}
            className="w-10 h-10 rounded-xl bg-[#19212E] border border-white/10 flex items-center justify-center text-white hover:bg-[#222C3C] cursor-pointer disabled:opacity-35 shrink-0"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {zoomPresets.map((preset) => {
            const active = Math.abs(zoom - preset) < 0.08;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => void applyZoom(preset)}
                className={`flex-1 min-w-[48px] min-h-[36px] rounded-lg border text-xs font-mono-num font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#16A34A] border-[#22C55E]/60 text-white'
                    : 'bg-[#0A0D12] border-white/10 text-[#CBD5E1] hover:bg-[#19212E] hover:text-white'
                }`}
              >
                {preset}×
              </button>
            );
          })}
        </div>
      </div>

      {cameraError && (
        <div className="rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 px-4 py-2.5 text-xs text-[#FDE68A]">
          {cameraError}
        </div>
      )}

      {/* CAMERA & RECORDING CONTROLS */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        <button
          type="button"
          onClick={() => (cameraActive ? stopCamera() : startCamera())}
          className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-[11px] sm:text-xs font-bold border transition-colors cursor-pointer min-h-[48px] ${
            cameraActive
              ? 'bg-[#19212E] border-white/15 text-white hover:bg-[#222C3C]'
              : 'bg-[#16A34A] border-[#22C55E]/40 text-white hover:bg-[#15803D]'
          }`}
        >
          {cameraActive ? <CameraOff className="w-4 h-4 shrink-0" /> : <Camera className="w-4 h-4 shrink-0" />}
          <span className="truncate">{cameraActive ? label('Stop', 'बंद', lang) : label('Camera', 'कैमरा', lang)}</span>
        </button>

        <button
          type="button"
          onClick={flipCamera}
          className="flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-[11px] sm:text-xs font-semibold bg-[#121720] border border-white/10 text-[#CBD5E1] hover:bg-[#19212E] hover:text-white cursor-pointer min-h-[48px]"
        >
          <SwitchCamera className="w-4 h-4 shrink-0" />
          <span>{label('Flip', 'पलटें', lang)}</span>
        </button>

        <button
          type="button"
          onClick={toggleMic}
          className="flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-[11px] sm:text-xs font-semibold bg-[#121720] border border-white/10 text-[#CBD5E1] hover:bg-[#19212E] hover:text-white cursor-pointer min-h-[48px]"
        >
          {micMuted ? <MicOff className="w-4 h-4 text-[#F87171] shrink-0" /> : <Mic className="w-4 h-4 text-[#4ADE80] shrink-0" />}
          <span>{micMuted ? label('Muted', 'म्यूट', lang) : label('Mic', 'माइक', lang)}</span>
        </button>

        <button
          type="button"
          onClick={() => (isRecording ? stopRecording() : startRecording())}
          className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-[11px] sm:text-xs font-bold border cursor-pointer min-h-[48px] ${
            isRecording
              ? 'bg-[#DC2626] border-[#F87171]/50 text-white'
              : 'bg-[#121720] border-white/10 text-white hover:bg-[#19212E]'
          }`}
        >
          {isRecording ? <Square className="w-4 h-4 shrink-0" /> : <CircleDot className="w-4 h-4 text-[#F87171] shrink-0" />}
          <span>{isRecording ? label('Stop Rec', 'रोकें', lang) : label('Record', 'रिकॉर्ड', lang)}</span>
        </button>

        <button
          type="button"
          onClick={openInstantReplay}
          className="flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-[11px] sm:text-xs font-semibold bg-[#121720] border border-white/10 text-[#FDE68A] hover:bg-[#19212E] cursor-pointer min-h-[48px]"
        >
          <RotateCcw className="w-4 h-4 shrink-0" />
          <span>{label('Replay', 'रीप्ले', lang)}</span>
        </button>

        <button
          type="button"
          onClick={() => (ytStatus === 'live' ? stopYoutubeRelay() : setShowYoutubePanel((v) => !v))}
          className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-[11px] sm:text-xs font-bold border cursor-pointer min-h-[48px] ${
            ytStatus === 'live' || streamSession.isLive
              ? 'bg-[#DC2626] border-[#F87171]/60 text-white'
              : 'bg-[#FF0000]/15 border-[#FF0000]/45 text-[#FCA5A5] hover:bg-[#FF0000]/25'
          }`}
        >
          <Youtube className="w-4 h-4 shrink-0" />
          <span>{ytStatus === 'live' ? label('Stop YT', 'रोकें YT', lang) : label('YouTube', 'यूट्यूब', lang)}</span>
        </button>
      </div>

      {/* EXPANDABLE YOUTUBE LIVE CONNECT & DIRECT RTMP BROADCAST PANEL */}
      {(showYoutubePanel || ytStatus === 'live' || ytStatus === 'connecting') && (
        <div className="rounded-2xl bg-[#121720] border border-[#EF4444]/40 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Youtube className="w-4 h-4 text-[#EF4444]" />
              <span>{label('YouTube Live Connect', 'YouTube लाइव कनेक्ट करें', lang)}</span>
            </div>
            <button
              type="button"
              onClick={() => setShowYoutubePanel(false)}
              className="p-1 text-[#8E9AAF] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSaveYoutubeLink} className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={ytInput}
              onChange={(e) => setYtInput(e.target.value)}
              placeholder="https://youtube.com/live/... or https://youtube.com/@YourChannel"
              className="flex-1 rounded-xl bg-[#0A0D12] border border-white/12 px-3 py-2 text-sm text-white placeholder-[#64748B]"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#19212E] border border-white/12 text-xs font-bold text-white hover:bg-[#222C3C] cursor-pointer min-h-[42px] shrink-0"
            >
              {label('Save Link', 'लिंक सेव', lang)}
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={rtmpUrl}
              onChange={(e) => onChangeRtmpUrl(e.target.value)}
              placeholder="rtmps://a.rtmp.youtube.com/live2"
              className="rounded-xl bg-[#0A0D12] border border-white/12 px-3 py-2 text-xs font-mono text-white placeholder-[#64748B]"
            />
            <input
              type="password"
              value={streamKey}
              onChange={(e) => onChangeStreamKey(e.target.value)}
              placeholder={label('YouTube Stream Key (memory only)', 'YouTube Stream Key डालें', lang)}
              className="rounded-xl bg-[#0A0D12] border border-amber-400/35 px-3 py-2 text-xs font-mono text-white placeholder-[#64748B]"
            />
          </div>

          {ytMessage && (
            <div
              className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                ytStatus === 'live'
                  ? 'bg-[#14532D]/40 border border-[#22C55E]/40 text-[#86EFAC]'
                  : ytStatus === 'error'
                    ? 'bg-[#DC2626]/20 border border-[#EF4444]/40 text-[#FCA5A5]'
                    : 'bg-[#19212E] border border-white/10 text-[#FDE68A]'
              }`}
            >
              {ytMessage}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {ytStatus === 'live' || ytStatus === 'connecting' ? (
              <button
                type="button"
                onClick={stopYoutubeRelay}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer min-h-[44px]"
              >
                <Square className="w-3.5 h-3.5" />
                <span>{label('Stop YouTube Live', 'YouTube लाइव रोकें', lang)}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={startYoutubeRelay}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer min-h-[44px]"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>{label('Go Live to YouTube', 'YouTube पर लाइव शुरू करें', lang)}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleLive}
              className="py-2.5 px-4 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0A0D12] text-xs font-bold cursor-pointer min-h-[44px]"
            >
              {streamSession.isLive ? label('End Score Link', 'स्कोर लिंक बंद', lang) : label('Live Score Badge', 'लाइव बैज ON', lang)}
            </button>
          </div>
          <p className="text-[11px] text-[#8E9AAF] leading-relaxed">
            {label(
              'Stream Key stays in memory only (never saved to disk). You can get it in YouTube Studio → Go Live → Stream Key.',
              'आपकी Stream Key कहीं सेव नहीं होती (सिर्फ़ मेमोरी में रहती है)। YouTube Studio → Go Live से अपनी Key कॉपी करें।',
              lang
            )}
          </p>
        </div>
      )}

      {/* AUDIO LEVEL + LANGUAGE SWITCHER (Hindi + English) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#121720] border border-white/10 px-4 py-2.5">
        <div className="flex items-center gap-2.5 flex-1 min-w-[160px]">
          <span className="text-xs font-semibold text-[#8E9AAF] shrink-0">
            {label('Audio', 'आवाज़', lang)}
          </span>
          <div className="flex-1 h-2 rounded-full bg-[#19212E] overflow-hidden">
            <div
              className={`h-full transition-all duration-100 ${micMuted ? 'bg-[#475569]' : micLevel > 78 ? 'bg-[#EF4444]' : 'bg-[#22C55E]'}`}
              style={{ width: `${micMuted ? 0 : micLevel}%` }}
            />
          </div>
          <span className="text-xs font-mono-num text-[#CBD5E1] w-8 text-right">
            {micMuted ? 'OFF' : `${micLevel}%`}
          </span>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0A0D12] border border-white/10">
          <Globe className="w-3.5 h-3.5 text-[#8E9AAF] ml-1.5 mr-0.5" />
          {([
            ['both', 'EN + हिंदी'],
            ['hi', 'हिंदी'],
            ['en', 'EN'],
          ] as const).map(([key, text]) => (
            <button
              key={key}
              type="button"
              onClick={() => setLang(key)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                lang === key ? 'bg-[#16A34A] text-white' : 'text-[#8E9AAF] hover:text-white'
              }`}
            >
              {text}
            </button>
          ))}
        </div>
      </div>

      {/* ================================================================= */}
      {/* FULL LIVE SCORING CONSOLE (Matches Score Section + Hindi/EN + 1-10) */}
      {/* ================================================================= */}
      <div className="rounded-2xl bg-[#121720] border border-white/10 p-4 space-y-3.5">
        {/* Live Score Header + This Over */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div className="flex items-baseline gap-2.5">
            <span className="font-display text-4xl font-bold text-white font-mono-num leading-none">
              {summary.totalRuns}/{summary.wickets}
            </span>
            <span className="font-mono-num text-sm font-semibold text-[#CBD5E1]">
              ({summary.oversDisplay} / {inn?.maxOvers ?? match.oversPerInnings} ov)
            </span>
            {summary.freeHitActive && (
              <span className="text-xs font-bold text-[#FBBF24]">
                {label('FREE HIT', 'फ्री हिट', lang)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs font-mono-num text-[#8E9AAF]">
            <span>
              CRR <strong className="text-white">{summary.runRate.toFixed(2)}</strong>
              {summary.target !== undefined && (
                <span className="ml-2.5 text-[#4ADE80]">
                  {label('Need', 'चाहिए', lang)} <strong>{summary.requiredRuns}</strong> ({summary.remainingBalls})
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={openMatchEditModal}
              className="inline-flex items-center gap-1 rounded-lg bg-[#19212E] border border-white/10 px-2 py-1 text-[10px] font-sans font-semibold text-[#FDE68A] hover:bg-[#222C3C] cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
              <span>{label('Edit', 'बदलें', lang)}</span>
            </button>
          </div>
        </div>

        {/* This Over Balls (Tap to edit) + End Over control */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="text-[11px] font-semibold text-[#8E9AAF] mr-1 shrink-0">
              {label('Over', 'ओवर', lang)}{' '}
              {Math.max(1, Math.floor(summary.legalBalls / 6) + (summary.legalBalls % 6 === 0 && summary.legalBalls > 0 ? 0 : 1))}
            </span>
            {summary.currentOverBalls.length === 0 ? (
              <span className="text-xs text-[#64748B]">{label('New over', 'नया ओवर', lang)}</span>
            ) : (
              summary.currentOverBalls.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => openEditBall(b)}
                  className={`min-w-[30px] h-7 px-1.5 rounded-md border text-[11px] font-bold font-mono-num cursor-pointer shrink-0 ${ballToneClass(b)}`}
                >
                  {ballLabel(b)}
                </button>
              ))
            )}
          </div>
          <button
            type="button"
            disabled={busy || summary.isInningsComplete}
            onClick={() => onAction('end_current_over')}
            className="rounded-lg bg-[#19212E] border border-white/12 px-2.5 py-1 text-[10px] font-bold text-[#FDE68A] hover:bg-[#222C3C] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
          >
            {label('End Over', 'ओवर खत्म', lang)}
          </button>
        </div>

        {/* Innings Break Banner inside Camera */}
        {match.status === 'innings_break' && (
          <div className="rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 p-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#FDE68A]">
              {label(`Innings Complete · Target ${summary.totalRuns + 1}`, `पारी समाप्त · लक्ष्य ${summary.totalRuns + 1}`, lang)}
            </span>
            <button
              type="button"
              onClick={() => onAction('start_next_innings')}
              className="px-4 py-2 rounded-xl bg-[#F59E0B] text-[#0A0D12] text-xs font-bold cursor-pointer"
            >
              {label('Start 2nd Innings', 'दूसरी पारी शुरू', lang)}
            </button>
          </div>
        )}

        {/* Active Striker / Non-Striker / Bowler Strip (Tap to swap/select, Pencil to rename!) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="rounded-xl bg-[#19212E] border border-white/10 px-2.5 py-2 flex items-center gap-1.5 min-h-[52px]">
            <button
              type="button"
              onClick={() => setShowBatterSheet('striker')}
              className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[10px] font-semibold text-[#4ADE80]">
                  {label('Striker *', 'स्ट्राइकर *', lang)}
                </div>
                <div className="text-xs font-bold text-white truncate">
                  {striker?.name ?? getPlayerName(battingTeam, inn?.strikerId ?? '')}
                </div>
              </div>
              <span className="font-mono-num text-sm font-bold text-white shrink-0">
                {striker?.runs ?? 0}({striker?.balls ?? 0})
              </span>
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
                className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#FDE68A] hover:bg-white/10 cursor-pointer shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="rounded-xl bg-[#19212E] border border-white/10 px-2.5 py-2 flex items-center gap-1.5 min-h-[52px]">
            <button
              type="button"
              onClick={() => setShowBatterSheet('nonStriker')}
              className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[10px] font-semibold text-[#8E9AAF]">
                  {label('Non-Striker', 'नॉन-स्ट्राइकर', lang)}
                </div>
                <div className="text-xs font-semibold text-[#CBD5E1] truncate">
                  {nonStriker?.name ?? getPlayerName(battingTeam, inn?.nonStrikerId ?? '')}
                </div>
              </div>
              <span className="font-mono-num text-sm font-bold text-[#CBD5E1] shrink-0">
                {nonStriker?.runs ?? 0}({nonStriker?.balls ?? 0})
              </span>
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
                className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#FDE68A] hover:bg-white/10 cursor-pointer shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="rounded-xl bg-[#19212E] border border-white/10 px-2.5 py-2 flex items-center gap-1.5 min-h-[52px]">
            <button
              type="button"
              onClick={() => setShowBowlerSheet(true)}
              className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[10px] font-semibold text-[#FDE68A]">
                  {label('Bowler', 'बॉलर', lang)}
                </div>
                <div className="text-xs font-semibold text-white truncate">
                  {currentBowler?.name ?? getPlayerName(bowlingTeam, inn?.currentBowlerId ?? '')}
                </div>
              </div>
              <span className="font-mono-num text-xs font-bold text-[#FDE68A] shrink-0">
                {currentBowler ? `${currentBowler.wickets}-${currentBowler.runs} (${currentBowler.oversDisplay})` : '0-0'}
              </span>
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
                className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#FDE68A] hover:bg-white/10 cursor-pointer shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Selected Extra Banner */}
        {selectedExtra && (
          <div className="rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 px-3 py-2 flex items-center justify-between text-xs text-[#FDE68A] font-semibold">
            <span>
              {label('Extra', 'एक्स्ट्रा', lang)}: <strong>{selectedExtra}</strong> — {label('tap runs (1–10)', 'रन चुनें (1–10)', lang)}
            </span>
            <button type="button" onClick={() => setSelectedExtra(null)} className="text-white underline cursor-pointer">
              {label('Clear', 'हटाएं', lang)}
            </button>
          </div>
        )}

        {/* DOT + FULL GINTI / NUMBER PAD 1 2 3 4 5 6 7 8 9 10 */}
        <div className="space-y-2">
          <div className="text-[11px] font-semibold text-[#8E9AAF]">
            {label('Runs / Numbers (0–10)', 'रन / गिनती (0 से 10)', lang)}
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
              const sub = RUN_SUB_HI[num];
              const tone =
                num === 4
                  ? 'bg-[#14532D] hover:bg-[#166534] border-[#22C55E]/50 text-white'
                  : num === 6
                    ? 'bg-[#B45309] hover:bg-[#D97706] border-[#FBBF24]/50 text-white'
                    : 'bg-[#19212E] hover:bg-[#222C3C] border-white/10 text-white';
              return (
                <button
                  key={num}
                  type="button"
                  disabled={busy || summary.isInningsComplete}
                  onClick={() => handleRunTap(num)}
                  className={`rounded-xl border py-2.5 px-1 flex flex-col items-center justify-center transition-transform active:scale-95 cursor-pointer min-h-[58px] disabled:opacity-45 ${tone}`}
                >
                  <span className="font-display text-3xl font-bold leading-none font-mono-num">
                    {num}
                  </span>
                  <span className="text-[10px] opacity-85 mt-0.5 truncate max-w-full">
                    {lang === 'en' ? sub.en : lang === 'hi' ? sub.hi : `${sub.hi}`}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              disabled={busy || summary.isInningsComplete}
              onClick={() => openWicketModal('Caught')}
              className="rounded-xl border border-[#F87171]/60 bg-[#DC2626] hover:bg-[#B91C1C] text-white py-2.5 px-1 flex flex-col items-center justify-center active:scale-95 cursor-pointer min-h-[58px] disabled:opacity-45"
            >
              <span className="font-display text-2xl font-bold leading-none">OUT</span>
              <span className="text-[10px] mt-0.5">{label('Wicket', 'विकेट', lang)}</span>
            </button>
          </div>

          {/* Keyboard-friendly custom runs typing input */}
          <form onSubmit={handleCustomRunsSubmit} className="flex items-center gap-2 pt-1">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={10}
              value={customRunsInput}
              onChange={(e) => setCustomRunsInput(e.target.value)}
              placeholder={label('Type runs (0–10)...', 'रन टाइप करें (0–10)...', lang)}
              className="flex-1 rounded-xl bg-[#0A0D12] border border-white/12 px-3 py-2.5 text-sm font-mono-num text-white placeholder-[#64748B] focus:outline-none focus:border-[#F5B742]"
            />
            <button
              type="submit"
              disabled={busy || summary.isInningsComplete || customRunsInput.trim() === ''}
              className="px-4 py-2.5 rounded-xl bg-[#16A34A] text-white text-xs font-bold cursor-pointer disabled:opacity-40 min-h-[44px]"
            >
              {label('Add Run', 'रन जोड़ें', lang)}
            </button>
          </form>
        </div>

        {/* EXTRAS ROW (WD, NB, B, LB) */}
        <div className="grid grid-cols-4 gap-2">
          {EXTRAS_BI.map((ext) => {
            const active = selectedExtra === ext.code;
            return (
              <button
                key={ext.code}
                type="button"
                disabled={busy || summary.isInningsComplete}
                onClick={() => setSelectedExtra(active ? null : ext.code)}
                className={`rounded-xl border py-2.5 px-1 flex flex-col items-center justify-center cursor-pointer min-h-[50px] disabled:opacity-45 ${
                  active
                    ? 'bg-[#F59E0B] text-[#0A0D12] border-[#FDE68A]'
                    : 'bg-[#0A0D12] text-[#CBD5E1] border-white/10 hover:bg-[#19212E]'
                }`}
              >
                <span className="text-sm font-bold font-mono-num">{ext.code}</span>
                <span className="text-[10px] opacity-85 text-center leading-tight">
                  {label(ext.en, ext.hi, lang)}
                </span>
              </button>
            );
          })}
        </div>

        {/* QUICK WICKET TYPE KEYWORDS (LBW, Bowled, Caught, Run Out, Stumped, Hit Wicket) */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-[#F87171]">
            {label('Dismissal / Wicket Keywords', 'आउट / विकेट के प्रकार', lang)}
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
            {WICKET_TYPES_BI.map((wt) => (
              <button
                key={wt.value}
                type="button"
                disabled={busy || summary.isInningsComplete}
                onClick={() => openWicketModal(wt.value)}
                className="rounded-xl bg-[#7F1D1D]/45 hover:bg-[#DC2626] border border-[#F87171]/35 py-2.5 px-1.5 text-[11px] font-bold text-white cursor-pointer min-h-[44px] disabled:opacity-45 leading-tight"
              >
                {label(wt.en, wt.hi, lang)}
              </button>
            ))}
          </div>
        </div>

        {/* UTILITY ACTIONS (Swap Strike, Bowler, Batter, Undo, Highlight, Save Video) */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => onAction('swap_strike')}
            className="flex items-center justify-center gap-1 rounded-xl bg-[#19212E] border border-white/10 py-2.5 px-2 text-[11px] font-semibold text-[#CBD5E1] hover:text-white cursor-pointer min-h-[44px]"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{label('Swap', 'बदलें', lang)}</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setShowBowlerSheet(true)}
            className="flex items-center justify-center gap-1 rounded-xl bg-[#19212E] border border-white/10 py-2.5 px-2 text-[11px] font-semibold text-[#CBD5E1] hover:text-white cursor-pointer min-h-[44px]"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{label('Bowler', 'बॉलर', lang)}</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setShowBatterSheet('striker')}
            className="flex items-center justify-center gap-1 rounded-xl bg-[#19212E] border border-white/10 py-2.5 px-2 text-[11px] font-semibold text-[#CBD5E1] hover:text-white cursor-pointer min-h-[44px]"
          >
            <UserPlus className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{label('Batter', 'बैटर', lang)}</span>
          </button>
          <button
            type="button"
            disabled={busy || match.balls.length === 0}
            onClick={onUndo}
            className="flex items-center justify-center gap-1 rounded-xl bg-[#19212E] border border-white/10 py-2.5 px-2 text-[11px] font-semibold text-[#CBD5E1] hover:text-white cursor-pointer min-h-[44px] disabled:opacity-40"
          >
            <Undo2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{label('Undo', 'पूर्ववत', lang)}</span>
          </button>
          <button
            type="button"
            onClick={handleCaptureHighlight}
            className="flex items-center justify-center gap-1 rounded-xl bg-[#19212E] border border-[#F59E0B]/40 py-2.5 px-2 text-[11px] font-bold text-[#FBBF24] cursor-pointer min-h-[44px]"
          >
            <Bookmark className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{label('Highlight', 'क्लिप', lang)}</span>
          </button>
          {lastClipUrl ? (
            <a
              href={lastClipUrl}
              download={`criclive-${match.id}.webm`}
              className="flex items-center justify-center gap-1 rounded-xl bg-[#16A34A] py-2.5 px-2 text-[11px] font-bold text-white min-h-[44px]"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{label('Save', 'सेव', lang)}</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={() =>
                onTriggerGraphic({
                  type: 'PARTNERSHIP',
                  headline: `${summary.currentPartnership.runs} (${summary.currentPartnership.balls})`,
                  subline: label('PARTNERSHIP', 'साझेदारी', lang),
                  meta: `${summary.currentPartnership.batterAName} & ${summary.currentPartnership.batterBName}`,
                  accent: 'amber',
                })
              }
              className="flex items-center justify-center gap-1 rounded-xl bg-[#19212E] border border-white/10 py-2.5 px-2 text-[11px] font-semibold text-[#CBD5E1] cursor-pointer min-h-[44px]"
            >
              <span className="truncate">{label('Partner', 'साझेदारी', lang)}</span>
            </button>
          )}
        </div>

        {/* LIVE TV BROADCAST KEYWORDS + KEYBOARD CUSTOM TEXT COMPOSER (100% Editable) */}
        <div className="pt-2.5 border-t border-white/10 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-semibold text-[#FDE68A]">
              {label('Type Custom Text / Edit Any Keyword', 'अपना टेक्स्ट टाइप करें / कोई भी कीवर्ड बदलें', lang)}
            </div>
            <div className="flex items-center gap-1.5">
              {editingKeywordsMode && (
                <button
                  type="button"
                  onClick={handleResetDefaultKeywords}
                  className="px-2.5 py-1 rounded-lg bg-[#19212E] border border-white/10 text-[10px] font-semibold text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  {label('Reset', 'रीसेट', lang)}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setEditingKeywordsMode((v) => !v);
                  setEditingKeywordId(null);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                  editingKeywordsMode
                    ? 'bg-[#F59E0B] text-[#0A0D12] border-[#FBBF24]'
                    : 'bg-[#19212E] text-[#CBD5E1] border-white/12 hover:text-white'
                }`}
              >
                <Pencil className="w-3 h-3" />
                <span>{editingKeywordsMode ? label('Done', 'हो गया', lang) : label('Edit Keys', 'कीवर्ड बदलें', lang)}</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleShowCustomGraphic} className="space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                inputMode="text"
                enterKeyHint="send"
                maxLength={48}
                value={customHeadline}
                onChange={(e) => setCustomHeadline(e.target.value)}
                placeholder={label('Type headline (Hindi, English, Hinglish...)', 'कुछ भी टाइप करें (जैसे: शानदार छक्का!)', lang)}
                className="flex-1 rounded-xl bg-[#0A0D12] border border-amber-400/30 px-3 py-2.5 text-sm text-white placeholder-[#64748B] focus:outline-none focus:border-[#F5B742]"
              />
              <button
                type="submit"
                disabled={!customHeadline.trim()}
                className="px-3.5 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0A0D12] text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 min-h-[44px] shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{label('Show', 'दिखाएं', lang)}</span>
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                inputMode="text"
                maxLength={80}
                value={customSubline}
                onChange={(e) => setCustomSubline(e.target.value)}
                placeholder={label('Optional Hindi/subline label...', 'हिंदी या नीचे की लाइन (वैकल्पिक)...', lang)}
                className="flex-1 rounded-xl bg-[#0A0D12] border border-white/12 px-3 py-2 text-sm text-white placeholder-[#64748B] focus:outline-none focus:border-[#F5B742]"
              />
              <button
                type="button"
                onClick={handleSaveCustomKeyword}
                disabled={!customHeadline.trim()}
                className="px-3 py-2 rounded-xl bg-[#19212E] border border-white/12 text-xs font-semibold text-white inline-flex items-center gap-1 hover:bg-[#222C3C] cursor-pointer disabled:opacity-40 min-h-[42px] shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{label('Add Key', 'जोड़ें', lang)}</span>
              </button>
            </div>
          </form>

          {editingKeywordId && (
            <form
              onSubmit={saveEditedKeyword}
              className="rounded-xl bg-[#0A0D12] border border-amber-400/45 p-3 space-y-2"
            >
              <div className="text-[11px] font-semibold text-[#FDE68A]">
                {label('Rename Keyword (Type with keyboard)', 'कीवर्ड का नाम बदलें (कीबोर्ड से टाइप करें)', lang)}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  autoFocus
                  maxLength={36}
                  value={editKwEn}
                  onChange={(e) => setEditKwEn(e.target.value)}
                  placeholder="English text..."
                  className="rounded-lg bg-[#121720] border border-white/15 px-3 py-2 text-sm text-white"
                />
                <input
                  type="text"
                  maxLength={36}
                  value={editKwHi}
                  onChange={(e) => setEditKwHi(e.target.value)}
                  placeholder="हिंदी टेक्स्ट..."
                  className="rounded-lg bg-[#121720] border border-white/15 px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingKeywordId(null)}
                  className="px-3 py-1.5 rounded-lg bg-[#19212E] text-xs font-semibold text-[#CBD5E1] cursor-pointer"
                >
                  {label('Cancel', 'रद्द करें', lang)}
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg bg-[#16A34A] text-xs font-bold text-white cursor-pointer"
                >
                  {label('Save Name', 'सेव करें', lang)}
                </button>
              </div>
            </form>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            {tvKeywords.map((kw) => {
              const display =
                kw.en === kw.hi ? kw.en : label(kw.en, kw.hi, lang);
              return (
                <div
                  key={kw.id}
                  className={`inline-flex items-center rounded-lg border overflow-hidden ${
                    editingKeywordsMode
                      ? 'bg-[#19212E] border-amber-400/40'
                      : 'bg-[#0A0D12] border-white/12'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (editingKeywordsMode) {
                        startEditKeyword(kw);
                      } else {
                        void onTriggerGraphic({
                          type: kw.type,
                          headline:
                            kw.en === kw.hi
                              ? kw.en
                              : lang === 'hi'
                                ? kw.hi
                                : lang === 'en'
                                  ? kw.en
                                  : `${kw.en} · ${kw.hi}`,
                          subline: `${battingTeam?.shortName ?? ''} ${summary.totalRuns}/${summary.wickets} (${summary.oversDisplay})`,
                          accent: kw.accent,
                        });
                      }
                    }}
                    className="px-3 py-2 text-[11px] font-bold text-white hover:bg-[#19212E] whitespace-nowrap cursor-pointer min-h-[38px]"
                  >
                    {display}
                  </button>
                  {editingKeywordsMode && (
                    <>
                      <button
                        type="button"
                        aria-label={`Edit ${kw.en}`}
                        onClick={() => startEditKeyword(kw)}
                        className="px-2 py-2 text-[#FDE68A] hover:bg-white/10 cursor-pointer border-l border-white/10 min-h-[38px]"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${kw.en}`}
                        onClick={() => handleRemoveKeyword(kw.id)}
                        className="px-2 py-2 text-[#94A3B8] hover:text-[#F87171] hover:bg-white/10 cursor-pointer border-l border-white/10 min-h-[38px]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </>
                  )}
                </div>
              );
            })}
            {tvKeywords.length === 0 && (
              <p className="text-[11px] text-[#8E9AAF] py-1">
                {label('No keywords yet — type above and tap Add Key.', 'कोई कीवर्ड नहीं — ऊपर टाइप करके जोड़ें।', lang)}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* WICKET MODAL (Full Setup matching Score section) */}
      {showWicketSheet && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#121720] border border-white/10 p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-[#F87171]">
                {label('Record Wicket', 'विकेट दर्ज करें', lang)}
              </h3>
              <button
                type="button"
                onClick={() => setShowWicketSheet(false)}
                className="p-2 rounded-lg text-[#8E9AAF] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {WICKET_TYPES_BI.map((wt) => (
                <button
                  key={wt.value}
                  type="button"
                  onClick={() => setWicketType(wt.value)}
                  className={`py-2.5 px-2 rounded-xl text-xs font-semibold border cursor-pointer min-h-[44px] ${
                    wicketType === wt.value
                      ? 'bg-[#DC2626] text-white border-[#F87171]'
                      : 'bg-[#19212E] text-[#CBD5E1] border-white/10'
                  }`}
                >
                  {label(wt.en, wt.hi, lang)}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs text-[#8E9AAF] space-y-1">
                <span>{label('Batter Out', 'आउट बैटर', lang)}</span>
                <select
                  value={dismissedId}
                  onChange={(e) => setDismissedId(e.target.value)}
                  className="w-full rounded-xl bg-[#19212E] border border-white/10 px-3 py-2.5 text-sm text-white"
                >
                  {inn?.strikerId && (
                    <option value={inn.strikerId}>
                      {getPlayerName(battingTeam, inn.strikerId)} ({label('Striker', 'स्ट्राइकर', lang)})
                    </option>
                  )}
                  {inn?.nonStrikerId && (
                    <option value={inn.nonStrikerId}>
                      {getPlayerName(battingTeam, inn.nonStrikerId)} ({label('Non-striker', 'नॉन-स्ट्राइकर', lang)})
                    </option>
                  )}
                </select>
              </label>

              <label className="block text-xs text-[#8E9AAF] space-y-1">
                <span>{label('Runs', 'रन', lang)}</span>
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
                <span>{label('Fielder / Keeper (type or pick)', 'फील्डर / कीपर (टाइप करें या चुनें)', lang)}</span>
                <input
                  type="text"
                  list="cam-fielder-options"
                  value={fielderName}
                  onChange={(e) => setFielderName(e.target.value)}
                  placeholder={label('Type fielder name...', 'फील्डर का नाम टाइप करें...', lang)}
                  className="w-full rounded-xl bg-[#19212E] border border-white/10 px-3 py-2.5 text-sm text-white placeholder-[#64748B]"
                />
                <datalist id="cam-fielder-options">
                  {(bowlingTeam?.players ?? []).map((p) => (
                    <option key={p.id} value={p.name} />
                  ))}
                </datalist>
              </label>
            )}

            <label className="block text-xs text-[#8E9AAF] space-y-1">
              <span>{label('Next Batter (Pick or Type New)', 'अगला बैटर (चुनें या नया नाम लिखें)', lang)}</span>
              <select
                value={nextBatterId}
                onChange={(e) => setNextBatterId(e.target.value)}
                className="w-full rounded-xl bg-[#19212E] border border-white/10 px-3 py-2.5 text-sm text-white"
              >
                <option value="">{label('Choose later', 'बाद में चुनें', lang)}</option>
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
                placeholder={label('Or type new batter name...', 'या नया बैटर का नाम टाइप करें...', lang)}
                className="w-full rounded-xl bg-[#0A0D12] border border-amber-400/30 px-3 py-2 text-sm text-white placeholder-[#64748B]"
              />
            </label>

            <button
              type="button"
              onClick={confirmWicket}
              disabled={busy}
              className="w-full py-3.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-sm cursor-pointer min-h-[48px]"
            >
              {label('Confirm Wicket', 'विकेट कन्फर्म करें', lang)}
            </button>
          </div>
        </div>
      )}

      {/* BOWLER PICKER */}
      {showBowlerSheet && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#121720] border border-white/10 p-5 space-y-3 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-white">
                {label('Select Bowler', 'बॉलर चुनें', lang)}
              </h3>
              <button type="button" onClick={() => setShowBowlerSheet(false)} className="p-2 text-[#8E9AAF] hover:text-white cursor-pointer">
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
                placeholder={label('Type new bowler name...', 'नया बॉलर नाम टाइप करें...', lang)}
                className="flex-1 rounded-xl bg-[#0A0D12] border border-amber-400/30 px-3 py-2 text-sm text-white placeholder-[#64748B]"
              />
              <button
                type="submit"
                disabled={!newPlayerName.trim()}
                className="px-3 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 min-h-[40px]"
              >
                + {label('Add', 'जोड़ें', lang)}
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
                        <div className="text-[11px] text-[#8E9AAF]">{p.role}</div>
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
                {showBatterSheet === 'striker'
                  ? label('Select Striker', 'स्ट्राइकर चुनें', lang)
                  : label('Select Non-Striker', 'नॉन-स्ट्राइकर चुनें', lang)}
              </h3>
              <button type="button" onClick={() => setShowBatterSheet(null)} className="p-2 text-[#8E9AAF] hover:text-white cursor-pointer">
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
                placeholder={label('Type new batter name...', 'नया बैटर नाम टाइप करें...', lang)}
                className="flex-1 rounded-xl bg-[#0A0D12] border border-amber-400/30 px-3 py-2 text-sm text-white placeholder-[#64748B]"
              />
              <button
                type="submit"
                disabled={!newPlayerName.trim()}
                className="px-3 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0 min-h-[40px]"
              >
                + {label('Add', 'जोड़ें', lang)}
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
                          {stats ? `${stats.runs}(${stats.balls})` : label('Yet to bat', 'बाकी है', lang)}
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
              <h3 className="font-display text-2xl font-bold text-white">
                {label('Rename Player', 'खिलाड़ी का नाम बदलें', lang)}
              </h3>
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
              placeholder={label('Type player name (Hindi / English)...', 'खिलाड़ी का नाम टाइप करें...', lang)}
              className="w-full rounded-xl bg-[#0A0D12] border border-amber-400/35 px-3 py-2.5 text-sm text-white"
            />
            <div className="flex gap-2">
              <button type="button" onClick={() => setRenamingPlayer(null)} className="flex-1 py-3 rounded-xl bg-[#19212E] text-sm font-semibold text-[#CBD5E1] cursor-pointer">
                {label('Cancel', 'रद्द', lang)}
              </button>
              <button type="submit" className="flex-1 py-3 rounded-xl bg-[#16A34A] text-sm font-bold text-white cursor-pointer">
                {label('Save Name', 'सेव करें', lang)}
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
              <h3 className="font-display text-2xl font-bold text-white">
                {label('Edit Delivery', 'बॉल सुधारें', lang)}
              </h3>
              <button type="button" onClick={() => setEditingBall(null)} className="p-2 text-[#8E9AAF] hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setEditRuns(r)}
                  className={`py-2 rounded-lg text-sm font-bold font-mono-num cursor-pointer ${
                    editRuns === r ? 'bg-[#16A34A] text-white' : 'bg-[#19212E] text-[#CBD5E1]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <select
              value={editExtraType}
              onChange={(e) => setEditExtraType(e.target.value as ExtraType | '')}
              className="w-full rounded-xl bg-[#19212E] border border-white/10 px-3 py-2.5 text-sm text-white"
            >
              <option value="">{label('None (Legal ball)', 'कोई नहीं (सही बॉल)', lang)}</option>
              {EXTRAS_BI.map((ext) => (
                <option key={ext.code} value={ext.code}>
                  {ext.code} — {label(ext.en, ext.hi, lang)}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block text-xs text-[#8E9AAF] space-y-1">
                <span>{label('Batter', 'बैटर', lang)}</span>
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
                <span>{label('Bowler', 'बॉलर', lang)}</span>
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
              <span>{label('Commentary / Note', 'कमेंट्री / नोट', lang)}</span>
              <input
                type="text"
                maxLength={140}
                value={editCommentary}
                onChange={(e) => setEditCommentary(e.target.value)}
                placeholder={label('Type Hindi / English note...', 'हिंदी या इंग्लिश नोट लिखें...', lang)}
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
              <span>{label('Mark as wicket', 'विकेट मार्क करें', lang)}</span>
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setEditingBall(null)} className="flex-1 py-3 rounded-xl bg-[#19212E] text-[#CBD5E1] text-sm font-semibold cursor-pointer">
                {label('Cancel', 'रद्द', lang)}
              </button>
              <button type="button" onClick={saveEditBall} className="flex-1 py-3 rounded-xl bg-[#16A34A] text-white text-sm font-bold cursor-pointer">
                {label('Save', 'सेव करें', lang)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT MATCH INFO MODAL (inside Camera view too) */}
      {showMatchEdit && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
          <form
            onSubmit={saveMatchEdit}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-[#121720] border border-white/10 p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-white">
                {label('Edit Match Info', 'मैच जानकारी बदलें', lang)}
              </h3>
              <button type="button" onClick={() => setShowMatchEdit(false)} className="p-2 text-[#8E9AAF] hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="block text-xs text-[#8E9AAF] space-y-1">
              <span>{label('Match Title', 'मैच का नाम', lang)}</span>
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
              <span>{label('Ground / Venue', 'मैदान / जगह', lang)}</span>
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
              <span>{label('Overs per Innings', 'कुल ओवर', lang)}</span>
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
              <button type="button" onClick={() => setShowMatchEdit(false)} className="flex-1 py-3 rounded-xl bg-[#19212E] text-[#CBD5E1] text-sm font-semibold cursor-pointer">
                {label('Cancel', 'रद्द', lang)}
              </button>
              <button type="submit" className="flex-1 py-3 rounded-xl bg-[#16A34A] text-white text-sm font-bold cursor-pointer">
                {label('Save', 'सेव करें', lang)}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* INSTANT REPLAY MODAL */}
      {replayUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-[#121720] border border-white/15 overflow-hidden shadow-2xl">
            <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-display text-xl font-bold text-[#FBBF24]">
                  {label('INSTANT REPLAY', 'तुरंत रीप्ले', lang)}
                </span>
                <span className="text-xs text-[#8E9AAF] font-mono-num">
                  {summary.totalRuns}/{summary.wickets} ({summary.oversDisplay})
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (replayUrl !== 'empty' && replayUrl !== lastClipUrl) URL.revokeObjectURL(replayUrl);
                  setReplayUrl(null);
                }}
                className="p-2 rounded-lg text-[#8E9AAF] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {replayUrl === 'empty' ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm text-[#CBD5E1]">
                  {label('Tap Record to capture a replay buffer.', 'रीप्ले बफर बनाने के लिए रिकॉर्ड दबाएं।', lang)}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setReplayUrl(null);
                    startRecording();
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#DC2626] text-white text-sm font-bold cursor-pointer"
                >
                  {label('Start Recording', 'रिकॉर्डिंग शुरू करें', lang)}
                </button>
              </div>
            ) : (
              <div className="p-4 space-y-3">
                <video
                  src={replayUrl}
                  controls
                  autoPlay
                  loop
                  playsInline
                  ref={(el) => {
                    if (el) el.playbackRate = slowMo ? 0.5 : 1;
                  }}
                  className="w-full aspect-video rounded-xl bg-black"
                />
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setSlowMo((s) => !s)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      slowMo
                        ? 'bg-[#F59E0B] text-[#0A0D12] border-[#FDE68A]'
                        : 'bg-[#19212E] text-white border-white/10'
                    }`}
                  >
                    {slowMo ? label('0.5× Slow Mo ON', 'धीमी गति ON', lang) : label('1× Normal', 'सामान्य गति', lang)}
                  </button>
                  <a
                    href={replayUrl}
                    download={`criclive-replay-${Date.now()}.webm`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-bold"
                  >
                    <Download className="w-4 h-4" />
                    {label('Download', 'डाउनलोड', lang)}
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
