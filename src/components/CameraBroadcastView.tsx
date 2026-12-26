import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bookmark,
  Camera,
  CameraOff,
  CircleDot,
  Crown,
  Download,
  Eye,
  Facebook,
  Globe,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Palette,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Radio,
  RotateCcw,
  RotateCw,
  Send,
  SlidersHorizontal,
  Square,
  SwitchCamera,
  Undo2,
  UserPlus,
  Volume2,
  VolumeX,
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
import {
  DEFAULT_FACEBOOK_RTMP_URL,
  DEFAULT_YOUTUBE_RTMP_URL,
  parseFacebookUrl,
  parseYouTubeUrl,
} from '../shared/youtube.ts';
import { getScorecardTheme } from '../shared/scorecardThemes.ts';
import { playBroadcastCue } from '../shared/broadcastAudio.ts';
import { getCountryFlagDataUrl, resolveTeamCountry } from '../shared/countryFlags.ts';
import {
  ballToneClass,
  BroadcastGraphicOverlay,
  resolvePowerplayLabel,
  resolveThemeId,
} from './BroadcastScorebug.tsx';
import { ScorecardThemePicker } from './ScorecardThemePicker.tsx';
import { PremiumPlanModal } from './PremiumPlanModal.tsx';
import {
  loadBroadcastMedia,
  resizeImageFileToDataUrl,
  resolveEventImageUrl,
  saveBroadcastMedia,
  type BroadcastMediaAssets,
  type MediaSlotKey,
} from '../shared/broadcastMedia.ts';
import {
  AudioAndMediaStudio,
  type AudioDeviceOption,
} from './AudioAndMediaStudio.tsx';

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
    facebookUrl?: string;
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
  graphic: BroadcastGraphicEvent | null,
  nowMs = 0,
  scorePopScale = 1,
  eventImg: HTMLImageElement | null = null,
  battingFlagImg: HTMLImageElement | null = null,
  bowlingFlagImg: HTMLImageElement | null = null
) {
  if (!session.overlay.showScorebug) return;

  const theme = getScorecardTheme(resolveThemeId(session.overlay));
  const size = session.overlay.scorecardSize ?? 'lg';
  const scale = size === 'xl' ? 1.18 : size === 'lg' ? 1.07 : 0.96;

  const battingTeam = teamsById[summary.battingTeamId];
  const bowlingTeam = teamsById[summary.bowlingTeamId];
  const inn = match.innings[summary.inningsIndex];
  const striker = summary.batters.find((b) => b.playerId === inn?.strikerId);
  const nonStriker = summary.batters.find((b) => b.playerId === inn?.nonStrikerId);
  const bowler = summary.bowlers.find((b) => b.playerId === inn?.currentBowlerId);
  const phase = resolvePowerplayLabel(match, summary, session.overlay.powerplayLabel);
  const maxOvers = inn?.maxOvers ?? match.oversPerInnings;
  const projected = summary.legalBalls > 0 ? Math.round(summary.runRate * maxOvers) : null;

  const scrim = ctx.createLinearGradient(0, h - 250, 0, h);
  scrim.addColorStop(0, 'rgba(0,0,0,0)');
  scrim.addColorStop(1, 'rgba(0,0,0,0.82)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, h - 250, w, 250);

  if (session.isLive || session.rtmpStatus === 'live') {
    ctx.save();
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.roundRect(24, 22, 114, 40, 10);
    ctx.fill();
    const pulseAlpha = 0.55 + 0.45 * Math.sin(nowMs / 260);
    ctx.fillStyle = `rgba(255,255,255,${pulseAlpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(44, 42, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 20px "DM Sans", sans-serif';
    ctx.fillText('LIVE', 59, 49);
    ctx.restore();
  }

  const bh = Math.round(118 * Math.min(1.12, scale));
  const stripH = session.overlay.showTicker ? 36 : 0;
  const bx = 20;
  const bw = w - 40;
  const by = h - bh - stripH - 14;

  // Main Ultra-Crisp JioHotstar-style Horizontal Bar
  const grad = ctx.createLinearGradient(bx, by, bx + bw, by);
  grad.addColorStop(0, theme.bgPrimary);
  grad.addColorStop(0.62, theme.bgSecondary);
  grad.addColorStop(1, theme.bgPrimary);
  ctx.save();
  ctx.fillStyle = grad;
  ctx.strokeStyle = theme.borderColor;
  ctx.lineWidth = 3;
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh + stripH, 16);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.stroke();
  ctx.restore();

  // Top accent ribbon with animated shimmer sweep
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, 7, [16, 16, 0, 0]);
  ctx.clip();
  ctx.fillStyle = theme.accent;
  ctx.fillRect(bx, by, bw, 7);
  const shimmerPos = ((nowMs / 10) % (bw + 320)) - 160;
  const shimGrad = ctx.createLinearGradient(bx + shimmerPos, by, bx + shimmerPos + 160, by);
  shimGrad.addColorStop(0, 'rgba(255,255,255,0)');
  shimGrad.addColorStop(0.5, 'rgba(255,255,255,0.85)');
  shimGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = shimGrad;
  ctx.fillRect(bx + shimmerPos, by, 160, 7);
  ctx.restore();

  // Left team jersey bar
  ctx.fillStyle = battingTeam?.accentColor ?? theme.accent;
  ctx.fillRect(bx + 2, by + 7, 12, bh - 7);

  // Subtle helper shadow for ultra-readable bold letters on bright camera grounds
  const setTextShadow = () => {
    ctx.shadowColor = 'rgba(0,0,0,0.94)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 2;
  };
  const clearTextShadow = () => {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  };

  setTextShadow();

  // Team Name + Country Flags + Phase badge
  let nameCursorX = bx + 28;
  if (battingFlagImg && battingFlagImg.complete && battingFlagImg.naturalWidth > 0) {
    clearTextShadow();
    try {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(nameCursorX, by + 16, 30, 20, 3);
      ctx.clip();
      ctx.drawImage(battingFlagImg, nameCursorX, by + 16, 30, 20);
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(nameCursorX, by + 16, 30, 20);
      nameCursorX += 36;
    } catch {
      // ignore flag draw error
    }
    setTextShadow();
  }
  const batText = `${battingTeam?.shortName ?? 'BAT'}`;
  ctx.fillStyle = theme.scoreText;
  ctx.font = `900 ${Math.round(24 * scale)}px "Barlow Condensed", sans-serif`;
  ctx.fillText(batText, nameCursorX, by + 34);
  nameCursorX += ctx.measureText(batText).width + 10;

  ctx.fillStyle = theme.metaText;
  ctx.font = `800 16px "DM Sans", sans-serif`;
  ctx.fillText('v', nameCursorX, by + 32);
  nameCursorX += 15;

  if (bowlingFlagImg && bowlingFlagImg.complete && bowlingFlagImg.naturalWidth > 0) {
    clearTextShadow();
    try {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(nameCursorX, by + 19, 22, 15, 2);
      ctx.clip();
      ctx.drawImage(bowlingFlagImg, nameCursorX, by + 19, 22, 15);
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(nameCursorX, by + 19, 22, 15);
      nameCursorX += 26;
    } catch {
      // ignore flag draw error
    }
    setTextShadow();
  }
  const bwlText = `${bowlingTeam?.shortName ?? 'BWL'}`;
  ctx.fillText(bwlText, nameCursorX, by + 32);
  nameCursorX += ctx.measureText(bwlText).width + 12;

  if (phase) {
    clearTextShadow();
    const phaseX = Math.max(bx + 178, nameCursorX);
    ctx.fillStyle = theme.badgeBg;
    ctx.beginPath();
    ctx.roundRect(phaseX, by + 13, 66, 24, 6);
    ctx.fill();
    ctx.fillStyle = theme.badgeText;
    ctx.font = '900 13px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(phase, phaseX + 33, by + 30);
    ctx.textAlign = 'left';
    setTextShadow();
  }

  // GIANT Extra-Bold Score with Pop Animation + Overs
  ctx.save();
  const scoreX = bx + 26;
  const scoreY = by + bh - 16;
  if (scorePopScale !== 1) {
    ctx.translate(scoreX + 75, scoreY - 22);
    ctx.scale(scorePopScale, scorePopScale);
    ctx.translate(-(scoreX + 75), -(scoreY - 22));
  }
  ctx.fillStyle = theme.scoreText;
  ctx.font = `900 ${Math.round(66 * scale)}px "Barlow Condensed", sans-serif`;
  ctx.fillText(`${summary.totalRuns}/${summary.wickets}`, scoreX, scoreY);
  ctx.restore();

  ctx.fillStyle = theme.accent;
  ctx.font = `800 ${Math.round(27 * scale)}px "JetBrains Mono", monospace`;
  ctx.fillText(`(${summary.oversDisplay})`, bx + 206, by + bh - 22);

  clearTextShadow();
  // Divider 1
  ctx.strokeStyle = theme.borderColor;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(bx + 326, by + 16);
  ctx.lineTo(bx + 326, by + bh - 14);
  ctx.stroke();

  setTextShadow();
  // Active Batters (Extra-Bold Big names & numbers)
  ctx.fillStyle = theme.accent;
  ctx.font = '900 22px "DM Sans", sans-serif';
  ctx.fillText('▸', bx + 340, by + 46);
  ctx.fillStyle = theme.scoreText;
  ctx.font = `800 ${Math.round(23 * scale)}px "DM Sans", sans-serif`;
  ctx.fillText(striker ? getShortName(striker.name) : '—', bx + 362, by + 46);
  ctx.textAlign = 'right';
  ctx.font = `800 ${Math.round(23 * scale)}px "JetBrains Mono", monospace`;
  ctx.fillText(striker ? `${striker.runs}(${striker.balls})` : '0(0)', bx + 640, by + 46);

  ctx.textAlign = 'left';
  ctx.fillStyle = theme.metaText;
  ctx.font = `700 ${Math.round(21 * scale)}px "DM Sans", sans-serif`;
  ctx.fillText(nonStriker ? getShortName(nonStriker.name) : '—', bx + 362, by + bh - 22);
  ctx.textAlign = 'right';
  ctx.font = `700 ${Math.round(21 * scale)}px "JetBrains Mono", monospace`;
  ctx.fillText(nonStriker ? `${nonStriker.runs}(${nonStriker.balls})` : '0(0)', bx + 640, by + bh - 22);

  clearTextShadow();
  // Divider 2
  ctx.textAlign = 'left';
  ctx.beginPath();
  ctx.moveTo(bx + 658, by + 16);
  ctx.lineTo(bx + 658, by + bh - 14);
  ctx.stroke();

  setTextShadow();
  // Current Bowler
  ctx.fillStyle = theme.scoreText;
  ctx.font = `800 ${Math.round(22 * scale)}px "DM Sans", sans-serif`;
  ctx.fillText(bowler ? getShortName(bowler.name) : 'Bowler', bx + 676, by + 46);
  ctx.fillStyle = theme.accent;
  ctx.font = `800 ${Math.round(23 * scale)}px "JetBrains Mono", monospace`;
  ctx.fillText(
    bowler ? `${bowler.wickets}-${bowler.runs} (${bowler.oversDisplay})` : '0-0 (0.0)',
    bx + 676,
    by + bh - 22
  );

  clearTextShadow();
  // Divider 3
  ctx.beginPath();
  ctx.moveTo(bx + 892, by + 16);
  ctx.lineTo(bx + 892, by + bh - 14);
  ctx.stroke();

  // This Over Balls (bigger, bolder, bordered)
  const recent = summary.currentOverBalls.slice(-6);
  recent.forEach((b, i) => {
    const px = bx + 908 + i * 54;
    const py = by + Math.round((bh - 48) / 2);
    ctx.fillStyle = b.isWicket
      ? '#DC2626'
      : b.runsOffBat === 6
        ? '#F59E0B'
        : b.runsOffBat === 4
          ? '#16A34A'
          : b.extraType
            ? '#334155'
            : '#1E293B';
    ctx.strokeStyle = b.runsOffBat === 6 ? '#FEF08A' : b.isWicket ? '#FCA5A5' : b.runsOffBat === 4 ? '#86EFAC' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(px, py, 46, 48, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = b.runsOffBat === 6 ? '#0A0D12' : '#FFFFFF';
    ctx.font = '900 19px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(ballLabel(b), px + 23, py + 31);
  });
  if (recent.length === 0) {
    setTextShadow();
    ctx.fillStyle = theme.metaText;
    ctx.font = '800 18px "DM Sans", sans-serif';
    ctx.fillText('NEW OVER', bx + 948, by + Math.round(bh / 2) + 7);
    clearTextShadow();
  }
  ctx.textAlign = 'left';

  // Bottom Ribbon Strip
  if (session.overlay.showTicker) {
    ctx.fillStyle = theme.stripBg;
    ctx.beginPath();
    ctx.roundRect(bx + 2, by + bh, bw - 4, stripH - 2, [0, 0, 14, 14]);
    ctx.fill();
    setTextShadow();
    const dotAlpha = 0.5 + 0.5 * Math.sin(nowMs / 280);
    ctx.fillStyle = `rgba(239,68,68,${dotAlpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(bx + 26, by + bh + 18, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = summary.freeHitActive ? '#FBBF24' : theme.stripText;
    ctx.font = '800 17px "JetBrains Mono", monospace';
    const leftText = summary.freeHitActive
      ? 'FREE HIT — NEXT DELIVERY'
      : summary.target !== undefined
        ? `TARGET ${summary.target} · NEED ${summary.requiredRuns} OFF ${summary.remainingBalls} · RRR ${summary.requiredRunRate?.toFixed(2)}`
        : `${match.title} · CRR ${summary.runRate.toFixed(2)}${projected !== null ? ` · PROJ ${projected}` : ''}`;
    ctx.fillText(leftText, bx + 42, by + bh + 24);
    if (session.overlay.showPartnershipBar) {
      ctx.textAlign = 'right';
      ctx.fillStyle = theme.stripText;
      ctx.fillText(
        `P'SHIP ${summary.currentPartnership.runs} (${summary.currentPartnership.balls})`,
        bx + bw - 26,
        by + bh + 24
      );
      ctx.textAlign = 'left';
    }
    clearTextShadow();
  }

  // Explosive Big-Moment Celebration Banner / Bowler Intro Card baked into video stream!
  if (graphic) {
    const isIntro = graphic.type === 'BOWLER_INTRO' || graphic.type === 'BATTER_INTRO';
    const isSix = graphic.type === 'SIX';
    const isFour = graphic.type === 'FOUR';
    const isWicket = graphic.accent === 'crimson';
    const isAmber = graphic.accent === 'amber';

    if (isIntro) {
      const cardW = eventImg ? 480 : 380;
      const cardH = 128;
      const cx = 36;
      const cy = h - 290;
      ctx.save();
      ctx.fillStyle = isWicket ? '#DC2626' : isAmber ? '#F59E0B' : '#0284C7';
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(cx, cy, cardW, cardH, 20);
      ctx.fill();
      ctx.stroke();

      let textX = cx + 22;
      if (eventImg && eventImg.complete && eventImg.naturalWidth > 0) {
        const imgSize = 100;
        const ix = cx + 14;
        const iy = cy + 14;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(ix, iy, imgSize, imgSize, 14);
        ctx.clip();
        ctx.drawImage(eventImg, ix, iy, imgSize, imgSize);
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(ix, iy, imgSize, imgSize, 14);
        ctx.stroke();
        textX = ix + imgSize + 18;
      }

      ctx.textAlign = 'left';
      ctx.fillStyle = isAmber ? '#1C1917' : 'rgba(255,255,255,0.88)';
      ctx.font = '800 18px "DM Sans", sans-serif';
      ctx.fillText((graphic.subline ?? 'NOW BOWLING').toUpperCase(), textX, cy + 40);
      ctx.fillStyle = isAmber ? '#0A0D12' : '#FFFFFF';
      ctx.font = '900 42px "Barlow Condensed", sans-serif';
      ctx.fillText(graphic.headline, textX, cy + 84);
      if (graphic.meta) {
        ctx.fillStyle = isAmber ? '#1C1917' : 'rgba(255,255,255,0.92)';
        ctx.font = '700 18px "JetBrains Mono", monospace';
        ctx.fillText(graphic.meta, textX, cy + 112);
      }
      ctx.restore();
      return;
    }

    if (isSix || isFour || isWicket) {
      ctx.save();
      const glow = ctx.createRadialGradient(w / 2, h / 2 - 20, 30, w / 2, h / 2 - 20, 420);
      glow.addColorStop(
        0,
        isWicket
          ? 'rgba(220,38,38,0.48)'
          : isFour
            ? 'rgba(22,163,74,0.42)'
            : 'rgba(245,158,11,0.52)'
      );
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    const hasImg = Boolean(eventImg && eventImg.complete && eventImg.naturalWidth > 0);
    const cw = hasImg ? 660 : isSix || isFour ? 520 : 500;
    const ch = hasImg ? 224 : isSix || isFour ? 190 : 148;
    const cx = w / 2 - cw / 2;
    const cy = h / 2 - ch / 2 - 36;

    ctx.fillStyle = isWicket ? '#DC2626' : isAmber ? '#F59E0B' : '#16A34A';
    ctx.strokeStyle = isWicket ? '#FCA5A5' : isAmber ? '#FEF08A' : '#86EFAC';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(cx, cy, cw, ch, 26);
    ctx.fill();
    ctx.stroke();

    if (hasImg && eventImg) {
      const imgSize = 184;
      const ix = cx + 20;
      const iy = cy + 20;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(ix, iy, imgSize, imgSize, 18);
      ctx.clip();
      ctx.drawImage(eventImg, ix, iy, imgSize, imgSize);
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(ix, iy, imgSize, imgSize, 18);
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = isAmber ? '#0A0D12' : '#FFFFFF';
      const tx = ix + imgSize + 28;
      ctx.font = '900 72px "Barlow Condensed", sans-serif';
      ctx.fillText(graphic.headline, tx, cy + 98);
      if (graphic.subline) {
        ctx.font = '800 28px "DM Sans", sans-serif';
        ctx.fillText(graphic.subline, tx, cy + 144);
      }
      if (graphic.meta) {
        ctx.font = '700 20px "JetBrains Mono", monospace';
        ctx.fillText(graphic.meta, tx, cy + 182);
      }
    } else {
      ctx.textAlign = 'center';
      ctx.fillStyle = isAmber ? '#0A0D12' : '#FFFFFF';
      if (isSix || isFour) {
        ctx.font = 'bold 92px "Barlow Condensed", sans-serif';
        ctx.fillText(isSix ? '6' : '4', w / 2, cy + 82);
        ctx.font = 'bold 46px "Barlow Condensed", sans-serif';
        ctx.fillText(graphic.headline, w / 2, cy + 128);
        if (graphic.subline) {
          ctx.font = 'bold 20px "DM Sans", sans-serif';
          ctx.fillText(graphic.subline, w / 2, cy + 162);
        }
      } else {
        ctx.font = 'bold 62px "Barlow Condensed", sans-serif';
        ctx.fillText(graphic.headline, w / 2, cy + 72);
        if (graphic.subline) {
          ctx.font = 'bold 22px "DM Sans", sans-serif';
          ctx.fillText(graphic.subline, w / 2, cy + 112);
        }
      }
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
  const mixerDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const micGainNodeRef = useRef<GainNode | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const bgAudioElRef = useRef<HTMLAudioElement | null>(null);
  const bgSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const bgGainNodeRef = useRef<GainNode | null>(null);
  const bgObjectUrlRef = useRef<string | null>(null);
  const crowdSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const crowdGainNodeRef = useRef<GainNode | null>(null);
  const eventImgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const flagImgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const cameraActiveRef = useRef(false);
  const lastBowlerIntroIdRef = useRef<string | null>(null);
  const audioRafRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const rtmpWsRef = useRef<WebSocket | null>(null);
  const rtmpRecorderRef = useRef<MediaRecorder | null>(null);

  // Camera & Recording state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraPinned, setCameraPinned] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPortrait, setIsPortrait] = useState(() => window.innerHeight > window.innerWidth);
  const [rotateAngle, setRotateAngle] = useState<90 | 270>(90);
  const [fsDrawerOpen, setFsDrawerOpen] = useState(false);
  const [fsTab, setFsTab] = useState<'score' | 'colors' | 'camera' | 'audio' | 'moments' | 'youtube'>('score');
  const [ytFitMode, setYtFitMode] = useState<'fit' | 'fill'>('fit');
  const [isPremium, setIsPremium] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('breaking24_premium_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [showPremiumModal, setShowPremiumModal] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [micMuted, setMicMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micDevices, setMicDevices] = useState<AudioDeviceOption[]>([]);
  const [selectedMicId, setSelectedMicId] = useState('');
  const [micGain, setMicGain] = useState(1);
  // Background audio & stadium crowd state
  const [bgTrackName, setBgTrackName] = useState<string | null>(null);
  const [bgPlaying, setBgPlaying] = useState(false);
  const [bgLoop, setBgLoop] = useState(true);
  const [bgVolume, setBgVolume] = useState(0.45);
  const [crowdEnabled, setCrowdEnabled] = useState(false);
  const [crowdVolume, setCrowdVolume] = useState(0.22);
  // Custom event & bowler images
  const [mediaAssets, setMediaAssets] = useState<BroadcastMediaAssets>(loadBroadcastMedia);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [replayUrl, setReplayUrl] = useState<string | null>(null);
  const [slowMo, setSlowMo] = useState(false);
  const [lastClipUrl, setLastClipUrl] = useState<string | null>(null);
  const viewportContainerRef = useRef<HTMLDivElement | null>(null);
  const lastCueGraphicIdRef = useRef<string | null>(null);
  const scorePopRef = useRef<{ key: string; startMs: number }>({ key: '', startMs: 0 });

  const setPremiumPlan = useCallback((next: boolean) => {
    setIsPremium(next);
    try {
      window.localStorage.setItem('breaking24_premium_v1', String(next));
    } catch {
      // ignore storage errors
    }
  }, []);

  // YouTube & Facebook Live RTMP relay state (stream key kept strictly in parent React memory)
  const [showYoutubePanel, setShowYoutubePanel] = useState(false);
  const [relayServerUrl, setRelayServerUrl] = useState('');
  const [ytInput, setYtInput] = useState(streamSession.youtubeUrl ?? '');
  const [fbInput, setFbInput] = useState(streamSession.facebookUrl ?? '');
  const [ytStatus, setYtStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [ytMessage, setYtMessage] = useState<string | null>(null);
  const isFacebookMode =
    streamSession.platform === 'facebook' ||
    rtmpUrl.toLowerCase().includes('facebook.com');
  const livePlatformName = isFacebookMode ? 'Facebook Live' : 'YouTube Live';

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

  const activeEventImageUrl = useMemo(
    () => resolveEventImageUrl(mediaAssets, activeGraphic, currentBowler?.playerId),
    [mediaAssets, activeGraphic, currentBowler?.playerId]
  );

  // Keep canvas image cache in sync with uploaded media assets
  useEffect(() => {
    const urls = [
      mediaAssets.sixImage,
      mediaAssets.fourImage,
      mediaAssets.catchOutImage,
      mediaAssets.lbwImage,
      mediaAssets.wicketImage,
      mediaAssets.bowlerIntroImage,
      ...Object.values(mediaAssets.bowlerPhotos ?? {}),
    ].filter((u): u is string => Boolean(u));
    urls.forEach((url) => {
      if (!eventImgCacheRef.current.has(url)) {
        const im = new Image();
        im.src = url;
        eventImgCacheRef.current.set(url, im);
      }
    });
  }, [mediaAssets]);

  const stateRef = useRef({
    match,
    summary,
    teamsById,
    streamSession,
    activeGraphic,
    isPremium,
    activeEventImageUrl,
  });
  stateRef.current = {
    match,
    summary,
    teamsById,
    streamSession,
    activeGraphic,
    isPremium,
    activeEventImageUrl,
  };
  cameraActiveRef.current = cameraActive;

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

  // Ensure shared Web Audio mixer context exists (mixes Mic + Background Audio + Crowd into live stream & recording)
  const ensureAudioMixer = useCallback(() => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        mixerDestRef.current = ctx.createMediaStreamDestination();
      }
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const connectMicToMixer = useCallback(
    (media: MediaStream) => {
      if (audioRafRef.current !== null) {
        cancelAnimationFrame(audioRafRef.current);
        audioRafRef.current = null;
      }
      try {
        micSourceRef.current?.disconnect();
        micGainNodeRef.current?.disconnect();
        micAnalyserRef.current?.disconnect();
      } catch {
        // ignore
      }
      micSourceRef.current = null;
      micGainNodeRef.current = null;
      micAnalyserRef.current = null;

      const audioTrack = media.getAudioTracks()[0];
      if (!audioTrack) {
        setMicLevel(0);
        return;
      }
      const ctx = ensureAudioMixer();
      if (!ctx) return;
      try {
        const micOnly = new MediaStream([audioTrack]);
        const src = ctx.createMediaStreamSource(micOnly);
        const gainNode = ctx.createGain();
        gainNode.gain.value = micMuted ? 0 : micGain;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;

        src.connect(gainNode);
        gainNode.connect(analyser);
        if (mixerDestRef.current) {
          gainNode.connect(mixerDestRef.current);
        }

        micSourceRef.current = src;
        micGainNodeRef.current = gainNode;
        micAnalyserRef.current = analyser;

        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (!micAnalyserRef.current) return;
          micAnalyserRef.current.getByteFrequencyData(data);
          const avg = data.reduce((a, b) => a + b, 0) / data.length;
          setMicLevel(Math.min(100, Math.round((avg / 140) * 100)));
          audioRafRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        // ignore WebAudio metering failure on restricted webviews
      }
    },
    [ensureAudioMixer, micGain, micMuted]
  );

  // Sync mic gain slider live
  useEffect(() => {
    if (micGainNodeRef.current) {
      micGainNodeRef.current.gain.value = micMuted ? 0 : micGain;
    }
  }, [micGain, micMuted]);

  // Sync background audio gain/loop live
  useEffect(() => {
    if (bgGainNodeRef.current) {
      bgGainNodeRef.current.gain.value = bgVolume;
    }
    if (bgAudioElRef.current) {
      bgAudioElRef.current.loop = bgLoop;
      bgAudioElRef.current.volume = bgGainNodeRef.current ? 1 : bgVolume;
    }
  }, [bgVolume, bgLoop]);

  // Sync crowd gain live
  useEffect(() => {
    if (crowdGainNodeRef.current) {
      crowdGainNodeRef.current.gain.value = crowdEnabled ? crowdVolume : 0;
    }
  }, [crowdEnabled, crowdVolume]);

  const refreshMicDevices = useCallback(async (askPermission = false) => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    if (askPermission && navigator.mediaDevices.getUserMedia) {
      try {
        const tmp = await navigator.mediaDevices.getUserMedia({ audio: true });
        tmp.getTracks().forEach((t) => t.stop());
      } catch {
        // continue enumerating even if rejected
      }
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${i + 1}`,
        }));
      setMicDevices(inputs);
    } catch {
      // ignore enumeration errors
    }
  }, []);

  useEffect(() => {
    void refreshMicDevices(false);
    const md = navigator.mediaDevices;
    if (!md?.addEventListener) return;
    const onChange = () => void refreshMicDevices(false);
    md.addEventListener('devicechange', onChange);
    return () => md.removeEventListener('devicechange', onChange);
  }, [refreshMicDevices]);

  const stopCamera = useCallback(() => {
    if (audioRafRef.current !== null) {
      cancelAnimationFrame(audioRafRef.current);
      audioRafRef.current = null;
    }
    if (micSourceRef.current) {
      try {
        micSourceRef.current.disconnect();
      } catch {
        // ignore
      }
      micSourceRef.current = null;
      micGainNodeRef.current = null;
      micAnalyserRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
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

  // Cleanup background audio + crowd + audioCtx on unmount
  useEffect(() => {
    return () => {
      try {
        bgAudioElRef.current?.pause();
        if (bgObjectUrlRef.current) URL.revokeObjectURL(bgObjectUrlRef.current);
        crowdSourceRef.current?.stop();
        audioCtxRef.current?.close().catch(() => {});
      } catch {
        // ignore
      }
    };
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
    async (mode: 'environment' | 'user' = facingMode, micDeviceId: string = selectedMicId) => {
      setCameraError(null);
      setCameraStarting(true);

      // Inside Android APK, proactively ask runtime camera/mic permissions
      const androidBridge = (window as unknown as {
        AndroidScreen?: { requestCameraPermission?: () => void };
      }).AndroidScreen;
      androidBridge?.requestCameraPermission?.();

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraStarting(false);
        setCameraError(
          label(
            'Camera blocked here (open HTTPS link in Chrome or allow Camera in App Settings).',
            'यहाँ कैमरा ब्लॉक है (HTTPS लिंक Chrome में खोलें या App Settings में Camera अनुमति दें)।',
            lang
          )
        );
        return;
      }

      stopCamera();

      const preferredAudio: MediaTrackConstraints = micDeviceId
        ? { deviceId: { ideal: micDeviceId }, echoCancellation: true, noiseSuppression: true }
        : { echoCancellation: true, noiseSuppression: true };

      // 5-tier fallback so camera ALWAYS opens even if mic/HD/facingMode is unsupported
      const attempts: MediaStreamConstraints[] = [
        {
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: preferredAudio,
        },
        {
          video: { facingMode: { ideal: mode } },
          audio: true,
        },
        {
          video: { facingMode: { ideal: mode } },
          audio: false,
        },
        {
          video: true,
          audio: false,
        },
      ];

      // 5th tier: enumerate explicit camera deviceIds (fixes tablets, WebViews & USB cams)
      try {
        const list = await navigator.mediaDevices.enumerateDevices?.();
        const cams = list?.filter((d) => d.kind === 'videoinput') ?? [];
        if (cams.length > 0) {
          const picked =
            mode === 'user'
              ? cams.find((c) => /front|user|selfie/i.test(c.label)) ?? cams[0]
              : cams.find((c) => /back|rear|environment/i.test(c.label)) ?? cams[cams.length - 1];
          if (picked?.deviceId) {
            attempts.push({
              video: { deviceId: { exact: picked.deviceId } },
              audio: false,
            });
          }
        }
      } catch {
        // ignore
      }

      let media: MediaStream | null = null;
      let lastErr: unknown = null;
      for (const constraints of attempts) {
        try {
          media = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (err) {
          lastErr = err;
        }
      }

      if (!media) {
        setCameraStarting(false);
        const errName = lastErr instanceof Error ? lastErr.name : '';
        const errMsg = lastErr instanceof Error ? lastErr.message : 'Permission denied';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          setCameraError(
            label(
              'Camera permission denied. Allow Camera & Mic in browser/app Settings and tap Retry.',
              'कैमरा की अनुमति बंद है। ब्राउज़र या ऐप सेटिंग में Camera Allow करें और Retry दबाएं।',
              lang
            )
          );
        } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          setCameraError(
            label(
              'No camera detected on this device. Open on mobile phone or connect a camera.',
              'इस डिवाइस में कैमरा नहीं मिला। मोबाइल फोन पर खोलें या कैमरा कनेक्ट करें।',
              lang
            )
          );
        } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
          setCameraError(
            label(
              'Camera is already in use by another app. Close other camera apps and tap Retry.',
              'कैमरा किसी दूसरे ऐप में चल रहा है। उसे बंद करके Retry दबाएं।',
              lang
            )
          );
        } else {
          setCameraError(
            label(
              `Camera could not start (${errMsg}). Tap Retry or open in Chrome/App.`,
              `कैमरा शुरू नहीं हुआ (${errMsg})। Retry दबाएं या Chrome / APK में खोलें।`,
              lang
            )
          );
        }
        return;
      }

      streamRef.current = media;
      if (videoRef.current) {
        videoRef.current.srcObject = media;
        videoRef.current.muted = true;
        await videoRef.current.play().catch(() => {});
      }
      setCameraActive(true);
      setCameraStarting(false);

      // Refresh mic device labels now that permission is granted
      void refreshMicDevices(false);

      // Detect hardware optical/sensor zoom capability when available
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

      // Connect microphone into the live audio mixer
      connectMicToMixer(media);
    },
    [facingMode, selectedMicId, stopCamera, lang, refreshMicDevices, connectMicToMixer]
  );

  // Hot-swap external mic (Bluetooth / Collar / USB) without restarting camera video
  const handleSelectMic = useCallback(
    async (deviceId: string) => {
      setSelectedMicId(deviceId);
      if (!navigator.mediaDevices?.getUserMedia) return;
      try {
        const audioMedia = await navigator.mediaDevices.getUserMedia({
          audio: deviceId
            ? { deviceId: { ideal: deviceId }, echoCancellation: true, noiseSuppression: true }
            : true,
          video: false,
        });
        const newTrack = audioMedia.getAudioTracks()[0];
        if (!newTrack) return;
        newTrack.enabled = !micMuted;
        if (streamRef.current) {
          streamRef.current.getAudioTracks().forEach((old) => {
            old.stop();
            streamRef.current?.removeTrack(old);
          });
          streamRef.current.addTrack(newTrack);
          connectMicToMixer(streamRef.current);
        } else {
          connectMicToMixer(audioMedia);
        }
        void refreshMicDevices(false);
      } catch {
        setCameraError(
          label(
            'Selected microphone could not be opened. Check permission or cable/Bluetooth.',
            'चुना हुआ माइक चालू नहीं हुआ। केबल/ब्लूटूथ या माइक अनुमति जांचें।',
            lang
          )
        );
      }
    },
    [micMuted, connectMicToMixer, refreshMicDevices, lang]
  );

  // Background audio file upload / play / pause / loop / clear (mixes straight into live stream!)
  const handleUploadBgAudio = useCallback(
    (file: File) => {
      if (bgObjectUrlRef.current) {
        URL.revokeObjectURL(bgObjectUrlRef.current);
        bgObjectUrlRef.current = null;
      }
      const url = URL.createObjectURL(file);
      bgObjectUrlRef.current = url;
      setBgTrackName(file.name);

      let el = bgAudioElRef.current;
      if (!el) {
        el = new Audio();
        el.crossOrigin = 'anonymous';
        bgAudioElRef.current = el;
      }
      el.src = url;
      el.loop = bgLoop;

      const ctx = ensureAudioMixer();
      if (ctx) {
        try {
          if (!bgSourceRef.current) {
            bgSourceRef.current = ctx.createMediaElementSource(el);
            bgGainNodeRef.current = ctx.createGain();
            bgSourceRef.current.connect(bgGainNodeRef.current);
            // Send background audio to BOTH local speakers (so broadcaster hears it) AND stream mixer!
            bgGainNodeRef.current.connect(ctx.destination);
            if (mixerDestRef.current) {
              bgGainNodeRef.current.connect(mixerDestRef.current);
            }
          }
          if (bgGainNodeRef.current) bgGainNodeRef.current.gain.value = bgVolume;
          el.volume = 1;
        } catch {
          el.volume = bgVolume;
        }
      } else {
        el.volume = bgVolume;
      }

      el.play()
        .then(() => setBgPlaying(true))
        .catch(() => setBgPlaying(false));
    },
    [bgLoop, bgVolume, ensureAudioMixer]
  );

  const handleToggleBgPlay = useCallback(() => {
    const el = bgAudioElRef.current;
    if (!el) return;
    ensureAudioMixer();
    if (el.paused) {
      el.play()
        .then(() => setBgPlaying(true))
        .catch(() => {});
    } else {
      el.pause();
      setBgPlaying(false);
    }
  }, [ensureAudioMixer]);

  const handleClearBgAudio = useCallback(() => {
    const el = bgAudioElRef.current;
    if (el) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    if (bgObjectUrlRef.current) {
      URL.revokeObjectURL(bgObjectUrlRef.current);
      bgObjectUrlRef.current = null;
    }
    setBgTrackName(null);
    setBgPlaying(false);
  }, []);

  // Built-in Stadium Crowd Ambience (pink-ish filtered noise via Web Audio, zero external file!)
  const handleToggleCrowd = useCallback(() => {
    if (crowdEnabled) {
      setCrowdEnabled(false);
      if (crowdGainNodeRef.current) crowdGainNodeRef.current.gain.value = 0;
      return;
    }
    const ctx = ensureAudioMixer();
    if (!ctx) return;
    if (!crowdSourceRef.current) {
      try {
        const bufferSize = ctx.sampleRate * 3;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.95 * b2 + white * 0.048;
          data[i] = (b0 + b1 + b2 + white * 0.015) * 0.55;
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 880;
        const gain = ctx.createGain();
        gain.gain.value = crowdVolume;
        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        if (mixerDestRef.current) gain.connect(mixerDestRef.current);
        src.start();
        crowdSourceRef.current = src;
        crowdGainNodeRef.current = gain;
      } catch {
        return;
      }
    } else if (crowdGainNodeRef.current) {
      crowdGainNodeRef.current.gain.value = crowdVolume;
    }
    setCrowdEnabled(true);
  }, [crowdEnabled, crowdVolume, ensureAudioMixer]);

  // Custom event & bowler image handlers
  const updateMediaAssets = useCallback((next: BroadcastMediaAssets) => {
    setMediaAssets(next);
    const saved = saveBroadcastMedia(next);
    if (!saved) {
      setMediaError('Storage full! Remove an old image or pick a smaller photo.');
    } else {
      setMediaError(null);
    }
  }, []);

  const handleUploadMediaSlot = useCallback(
    async (slot: MediaSlotKey, file: File) => {
      try {
        const dataUrl = await resizeImageFileToDataUrl(file, 520, 0.8);
        updateMediaAssets({ ...mediaAssets, [slot]: dataUrl });
      } catch {
        setMediaError('Could not process image. Try a JPG or PNG photo.');
      }
    },
    [mediaAssets, updateMediaAssets]
  );

  const handleRemoveMediaSlot = useCallback(
    (slot: MediaSlotKey) => {
      const next = { ...mediaAssets };
      delete next[slot];
      updateMediaAssets(next);
    },
    [mediaAssets, updateMediaAssets]
  );

  const handleUploadBowlerPhoto = useCallback(
    async (bowlerId: string, file: File) => {
      try {
        const dataUrl = await resizeImageFileToDataUrl(file, 420, 0.82);
        updateMediaAssets({
          ...mediaAssets,
          bowlerPhotos: { ...(mediaAssets.bowlerPhotos ?? {}), [bowlerId]: dataUrl },
        });
      } catch {
        setMediaError('Could not process bowler photo. Try a JPG or PNG.');
      }
    },
    [mediaAssets, updateMediaAssets]
  );

  const handleRemoveBowlerPhoto = useCallback(
    (bowlerId: string) => {
      const photos = { ...(mediaAssets.bowlerPhotos ?? {}) };
      delete photos[bowlerId];
      updateMediaAssets({ ...mediaAssets, bowlerPhotos: photos });
    },
    [mediaAssets, updateMediaAssets]
  );

  const triggerBowlerIntroCard = useCallback(() => {
    if (!currentBowler) return;
    void onTriggerGraphic({
      type: 'BOWLER_INTRO',
      headline: currentBowler.name,
      subline: 'NOW BOWLING',
      meta: `${currentBowler.wickets}-${currentBowler.runs} · ${currentBowler.oversDisplay} ov`,
      accent: 'slate',
    });
  }, [currentBowler, onTriggerGraphic]);

  const handlePreviewSlot = useCallback(
    (slot: MediaSlotKey) => {
      if (slot === 'sixImage') {
        void onTriggerGraphic({ type: 'SIX', headline: 'SIX!', subline: 'MASSIVE HIT', accent: 'amber' });
      } else if (slot === 'fourImage') {
        void onTriggerGraphic({ type: 'FOUR', headline: 'FOUR!', subline: 'BOUNDARY', accent: 'pitch' });
      } else if (slot === 'catchOutImage') {
        void onTriggerGraphic({ type: 'WICKET', headline: 'CATCH OUT!', subline: 'CAUGHT!', accent: 'crimson' });
      } else if (slot === 'lbwImage') {
        void onTriggerGraphic({ type: 'WICKET', headline: 'LBW OUT!', subline: 'LEG BEFORE WICKET', accent: 'crimson' });
      } else if (slot === 'wicketImage') {
        void onTriggerGraphic({ type: 'WICKET', headline: 'WICKET!', subline: 'BIG BREAKTHROUGH', accent: 'crimson' });
      } else {
        triggerBowlerIntroCard();
      }
    },
    [onTriggerGraphic, triggerBowlerIntroCard]
  );

  // Auto-show Bowler Intro card when a new bowler starts bowling (if image or bowler photo exists)
  useEffect(() => {
    const bId = currentBowler?.playerId;
    if (!bId) return;
    if (lastBowlerIntroIdRef.current === null) {
      lastBowlerIntroIdRef.current = bId;
      return;
    }
    if (lastBowlerIntroIdRef.current !== bId) {
      lastBowlerIntroIdRef.current = bId;
      if (mediaAssets.bowlerPhotos?.[bId] || mediaAssets.bowlerIntroImage) {
        triggerBowlerIntroCard();
      }
    }
  }, [currentBowler?.playerId, mediaAssets.bowlerIntroImage, mediaAssets.bowlerPhotos, triggerBowlerIntroCard]);

  // Helper to collect best audio tracks (mixed Mic + Background Audio + Crowd, fallback to raw mic)
  const getLiveAudioTracks = useCallback((): MediaStreamTrack[] => {
    const mixed = mixerDestRef.current?.stream.getAudioTracks().filter((t) => t.readyState === 'live') ?? [];
    if (mixed.length > 0 && (micSourceRef.current || bgSourceRef.current || crowdSourceRef.current)) {
      return mixed;
    }
    return streamRef.current?.getAudioTracks().filter((t) => t.readyState === 'live') ?? [];
  }, []);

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
      if (video && video.readyState >= 2 && video.videoWidth > 0 && streamRef.current) {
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
        try {
          ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
        } catch {
          // Keep canvas transparent so the hardware <video> underneath stays visible
          ctx.clearRect(0, 0, w, h);
        }
      } else if (cameraActiveRef.current) {
        // Keep canvas transparent while hardware <video> warms up so live camera shows directly!
        ctx.clearRect(0, 0, w, h);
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
        try {
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
        } catch {
          ctx.fillStyle = '#0A0D12';
          ctx.fillRect(0, 0, w, h);
        }
      } else {
        ctx.fillStyle = '#0A0D12';
        ctx.fillRect(0, 0, w, h);
      }

      const s = stateRef.current;
      const nowMs = performance.now();
      const scoreKey = `${s.summary.totalRuns}-${s.summary.wickets}`;
      if (scorePopRef.current.key !== scoreKey) {
        scorePopRef.current = { key: scoreKey, startMs: nowMs };
      }
      const elapsedPop = nowMs - scorePopRef.current.startMs;
      const scorePopScale =
        elapsedPop < 480
          ? 1 + 0.16 * Math.sin((elapsedPop / 480) * Math.PI)
          : 1;

      const eventImg = s.activeEventImageUrl
        ? eventImgCacheRef.current.get(s.activeEventImageUrl) ?? null
        : null;

      const getFlagImg = (team?: Team): HTMLImageElement | null => {
        const country = resolveTeamCountry(team);
        if (!country) return null;
        let img = flagImgCacheRef.current.get(country.code);
        if (!img) {
          const uri = getCountryFlagDataUrl(country);
          if (!uri) return null;
          img = new Image();
          img.src = uri;
          flagImgCacheRef.current.set(country.code, img);
        }
        return img.complete && img.naturalWidth > 0 ? img : null;
      };

      const battingFlagImg = getFlagImg(s.teamsById[s.summary.battingTeamId]);
      const bowlingFlagImg = getFlagImg(s.teamsById[s.summary.bowlingTeamId]);

      try {
        drawScorebugOnCanvas(
          ctx,
          w,
          h,
          s.match,
          s.summary,
          s.teamsById,
          s.streamSession,
          s.activeGraphic,
          nowMs,
          scorePopScale,
          eventImg,
          battingFlagImg,
          bowlingFlagImg
        );
      } catch {
        // Prevent any overlay glitch from stopping the camera loop
      }
      if (logoImgRef.current && !s.isPremium) {
        try {
          const lw = 76;
          const lh = 64;
          const lx = w - lw - 22;
          const ly = 22;
          ctx.save();
          ctx.globalAlpha = 0.94;
          ctx.fillStyle = 'rgba(7, 11, 24, 0.78)';
          ctx.strokeStyle = 'rgba(245, 183, 66, 0.55)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.roundRect(lx - 5, ly - 5, lw + 10, lh + 10, 10);
          ctx.fill();
          ctx.stroke();
          ctx.drawImage(logoImgRef.current, lx, ly, lw, lh);
          ctx.restore();
        } catch {
          // ignore logo draw errors
        }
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
    getLiveAudioTracks().forEach((track) => canvasStream.addTrack(track));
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

  useEffect(() => {
    setFbInput(streamSession.facebookUrl ?? '');
  }, [streamSession.facebookUrl]);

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

  // Play optional stadium cue chime when a big event hits (SIX / FOUR / WICKET / 50 / 100)
  useEffect(() => {
    if (!soundEnabled || !activeGraphic) return;
    if (lastCueGraphicIdRef.current === activeGraphic.id) return;
    lastCueGraphicIdRef.current = activeGraphic.id;
    const t = activeGraphic.type;
    if (t === 'SIX' || t === 'FOUR' || t === 'WICKET' || t === 'HAT_TRICK' || t === 'FIFTY' || t === 'CENTURY' || t === 'MILESTONE') {
      playBroadcastCue(t);
    } else {
      playBroadcastCue('OTHER');
    }
  }, [activeGraphic, soundEnabled]);

  // Track actual viewport orientation so we can apply guaranteed CSS 90-degree rotation when OS/browser blocks orientation.lock
  useEffect(() => {
    const updateOrientation = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    updateOrientation();
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, []);

  // Toggle true Full-Screen Landscape Broadcast Mode (works on APK, phones, iOS & iframes!)
  const toggleFullscreenRotate = useCallback(async () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    setFsDrawerOpen(false);
    const androidBridge = (window as unknown as {
      AndroidScreen?: { setOrientation?: (mode: string) => void };
    }).AndroidScreen;
    try {
      const orientationApi = screen.orientation as unknown as {
        lock?: (mode: string) => Promise<void>;
        unlock?: () => void;
      };
      if (next) {
        androidBridge?.setOrientation?.('landscape');
        if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
          await document.documentElement.requestFullscreen().catch(() => {});
        }
        if (orientationApi?.lock) {
          await orientationApi.lock('landscape').catch(() => {});
        }
      } else {
        androidBridge?.setOrientation?.('auto');
        if (orientationApi?.unlock) {
          orientationApi.unlock();
        }
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen().catch(() => {});
        }
      }
    } catch {
      // Browser/iframe restricted orientation.lock — CSS 90° rotated full-viewport fallback handles it immediately!
    }
  }, [isFullscreen]);

  useEffect(() => {
    const handleFsChange = () => {
      // Only exit if user pressed browser Escape out of real fullscreen
      if (!document.fullscreenElement && isFullscreen && !isPortrait) {
        const androidBridge = (window as unknown as {
          AndroidScreen?: { setOrientation?: (mode: string) => void };
        }).AndroidScreen;
        androidBridge?.setOrientation?.('auto');
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, [isFullscreen, isPortrait]);

  const resolveRelayWsUrl = (): string | null => {
    const custom = relayServerUrl.trim();
    if (custom) {
      try {
        const normalized = custom
          .replace(/^https:\/\//i, 'wss://')
          .replace(/^http:\/\//i, 'ws://');
        const withProto = /^wss?:\/\//i.test(normalized) ? normalized : `wss://${normalized}`;
        const parsed = new URL(withProto);
        const host = parsed.hostname.toLowerCase();
        const isLocal = host === 'localhost' || host === '127.0.0.1';
        if (!host || host === 'http' || host === 'https' || (!isLocal && !host.includes('.'))) {
          return null;
        }
        if (parsed.protocol === 'wss:' || (parsed.protocol === 'ws:' && isLocal)) {
          return `${parsed.protocol}//${parsed.host}/ws/rtmp`;
        }
        return null;
      } catch {
        return null;
      }
    }
    if (standaloneMode) return null;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws/rtmp`;
  };

  const resolvedRelayWsUrl = resolveRelayWsUrl();

  const startYoutubeRelay = async () => {
    if (
      rtmpWsRef.current &&
      (rtmpWsRef.current.readyState === WebSocket.OPEN ||
        rtmpWsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    const wsUrl = resolveRelayWsUrl();
    if (!wsUrl) {
      setShowYoutubePanel(true);
      setYtStatus('error');
      setYtMessage(
        relayServerUrl.trim()
          ? label(
              'Invalid Relay Server URL. Paste a valid https:// or wss:// server URL (e.g. https://your-app.run.app).',
              'Relay Server URL गलत है। सही https:// या wss:// सर्वर URL डालें (जैसे https://your-app.run.app)।',
              lang
            )
          : label(
              `Enter your live Web App Server URL below (or open the web app) to push direct RTMP to ${livePlatformName} from APK.`,
              `APK से सीधे ${livePlatformName} करने के लिए नीचे अपना वेब सर्वर URL डालें या ब्राउज़र ऐप खोलें।`,
              lang
            )
      );
      return;
    }
    const cleanKey = streamKey.trim();
    if (!cleanKey) {
      setShowYoutubePanel(true);
      setYtStatus('error');
      setYtMessage(
        label(
          `Enter your ${isFacebookMode ? 'Facebook' : 'YouTube'} Stream Key first.`,
          `पहले अपनी ${isFacebookMode ? 'Facebook' : 'YouTube'} Stream Key डालें।`,
          lang
        )
      );
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;

    setYtStatus('connecting');
    setYtMessage(label(`Connecting to ${livePlatformName}...`, `${livePlatformName} से कनेक्ट हो रहा है...`, lang));

    const ws = new WebSocket(wsUrl);
    rtmpWsRef.current = ws;

    ws.onopen = () => {
      const audioTracks = getLiveAudioTracks();
      const defaultUrl = isFacebookMode ? DEFAULT_FACEBOOK_RTMP_URL : DEFAULT_YOUTUBE_RTMP_URL;
      ws.send(
        JSON.stringify({
          type: 'start',
          matchId: match.id,
          rtmpUrl: rtmpUrl.trim() || defaultUrl,
          streamKey: cleanKey,
          hasAudio: audioTracks.length > 0,
        })
      );

      try {
        const videoStream = canvas.captureStream(30);
        const combined = new MediaStream([
          ...videoStream.getVideoTracks(),
          ...audioTracks,
        ]);
        const candidateMimes = [
          'video/webm;codecs=vp8,opus',
          'video/webm;codecs=h264,opus',
          'video/webm;codecs=vp8',
          'video/webm',
        ];
        const chosenMime = candidateMimes.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
        const rec = chosenMime
          ? new MediaRecorder(combined, { mimeType: chosenMime, videoBitsPerSecond: 2_500_000 })
          : new MediaRecorder(combined);
        rec.ondataavailable = (ev) => {
          if (ev.data.size > 0 && ws.readyState === WebSocket.OPEN) {
            ev.data.arrayBuffer().then((buf) => {
              if (ws.readyState === WebSocket.OPEN) ws.send(buf);
            });
          }
        };
        rec.start(400);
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
        if (msg.type === 'connecting') {
          setYtStatus('connecting');
          setYtMessage(msg.message ?? label(`Connecting to ${livePlatformName}...`, `${livePlatformName} से कनेक्ट हो रहा है...`, lang));
        } else if (msg.type === 'status') {
          setYtStatus('live');
          setYtMessage(msg.message ?? label(`LIVE on ${livePlatformName}!`, `${livePlatformName} पर LIVE है!`, lang));
        } else if (msg.type === 'error') {
          setYtStatus('error');
          setYtMessage(msg.message ?? label(`${livePlatformName} connection error.`, `${livePlatformName} कनेक्शन में समस्या।`, lang));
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
      setYtMessage(
        label(
          'Could not reach RTMP relay server. Make sure the server URL is published/running with FFmpeg, or Go Live from the web app in Chrome.',
          'RTMP सर्वर से कनेक्ट नहीं हो पाया। सही published सर्वर URL डालें (FFmpeg चालू हो), या Chrome में वेब ऐप से लाइव करें।',
          lang
        )
      );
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
      setYtStatus((cur) => {
        if (cur === 'connecting') {
          setYtMessage((prev) =>
            prev && /connecting|कनेक्ट हो रहा/i.test(prev)
              ? label(
                  'Connection closed before stream started. Check your server URL, internet, and Stream Key.',
                  'स्ट्रीम शुरू होने से पहले कनेक्शन बंद हो गया। सर्वर URL, इंटरनेट और Stream Key चेक करें।',
                  lang
                )
              : prev
          );
          return 'error';
        }
        return cur === 'live' ? 'idle' : cur;
      });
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

  const handleSaveFacebookLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = fbInput.trim();
    if (!trimmed) {
      await onUpdateSession({ facebookUrl: '' });
      setYtMessage(label('Facebook link cleared.', 'Facebook लिंक हटा दिया गया।', lang));
      return;
    }
    const parsed = parseFacebookUrl(trimmed);
    if (!parsed) {
      setYtStatus('error');
      setYtMessage(
        label(
          'Enter a valid Facebook link (e.g. facebook.com/YourPage/live or fb.watch/...)',
          'सही Facebook लिंक डालें (जैसे facebook.com/YourPage/live या fb.watch/...)',
          lang
        )
      );
      return;
    }
    await onUpdateSession({
      facebookUrl: parsed.cleanUrl,
      platform: 'facebook',
      destinationLabel: 'Facebook Live',
      hasStreamKey: Boolean(streamKey.trim()),
    });
    setYtStatus('idle');
    setYtMessage(label('Facebook Live link saved for viewers!', 'Facebook लिंक लाइव दर्शकों के लिए सेव हो गया!', lang));
  };

  const switchLivePlatform = (target: 'youtube' | 'facebook') => {
    if ((ytStatus === 'live' || ytStatus === 'connecting') && (target === 'facebook') !== isFacebookMode) {
      setShowYoutubePanel(true);
      setYtMessage(
        label(
          `Stop your active ${livePlatformName} stream before switching to ${target === 'facebook' ? 'Facebook' : 'YouTube'}.`,
          `प्लेटफ़ॉर्म बदलने से पहले चल रहा ${livePlatformName} रोकें।`,
          lang
        )
      );
      return;
    }
    onChangeRtmpUrl(target === 'facebook' ? DEFAULT_FACEBOOK_RTMP_URL : DEFAULT_YOUTUBE_RTMP_URL);
    setYtStatus((cur) => (cur === 'error' ? 'idle' : cur));
    setYtMessage(null);
    void onUpdateSession({
      platform: target,
      destinationLabel: target === 'facebook' ? 'Facebook Live' : 'YouTube Live',
    });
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

  const useCssLandscapeRotate = isFullscreen && isPortrait;

  return (
    <div className="space-y-4">
      {/* FULL-SCREEN / GUARANTEED 90°-ROTATED LANDSCAPE LIVE CAMERA + JIOHOTSTAR BROADCAST SCOREBUG */}
      <div
        ref={viewportContainerRef}
        style={
          useCssLandscapeRotate
            ? {
                position: 'fixed',
                top: '50%',
                left: '50%',
                width: '100dvh',
                height: '100dvw',
                transform: `translate(-50%, -50%) rotate(${rotateAngle}deg)`,
                transformOrigin: 'center center',
                zIndex: 60,
              }
            : undefined
        }
        className={
          useCssLandscapeRotate
            ? 'bg-black flex items-center justify-center overflow-hidden'
            : isFullscreen
              ? 'fixed inset-0 z-50 bg-black flex items-center justify-center'
              : cameraPinned
                ? 'sticky top-[66px] md:top-[70px] z-20 -mx-3 sm:mx-0 px-3 sm:px-0 pt-1 pb-2 bg-[#0A0D12]/98 backdrop-blur-md shadow-[0_14px_30px_rgba(0,0,0,0.72)]'
                : ''
        }
      >
        <div
          onTouchStart={handleViewportTouchStart}
          onTouchMove={handleViewportTouchMove}
          onTouchEnd={handleViewportTouchEnd}
          onTouchCancel={handleViewportTouchEnd}
          className={`relative bg-black overflow-hidden touch-pan-y select-none ${
            isFullscreen
              ? 'w-full h-full rounded-none border-0 flex items-center justify-center'
              : 'w-full aspect-video rounded-2xl border border-white/15 shadow-2xl'
          }`}
        >
          {/* Real full-size hardware video layer directly underneath canvas so Android WebView/iOS/Chrome NEVER throttle camera decoding! */}
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={(e) => {
              void e.currentTarget.play().catch(() => {});
            }}
            onCanPlay={(e) => {
              void e.currentTarget.play().catch(() => {});
            }}
            onPlaying={(e) => {
              if (e.currentTarget.videoWidth > 0) setCameraActive(true);
            }}
            className={`absolute inset-0 w-full h-full bg-black pointer-events-none ${
              ytFitMode === 'fit' ? 'object-contain' : 'object-cover'
            } ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
          />

          {/* Exact YouTube 16:9 (1280×720) broadcast video feed — 100% clean for viewers! */}
          <canvas
            ref={canvasRef}
            width={1280}
            height={720}
            className={
              isFullscreen
                ? ytFitMode === 'fill'
                  ? 'relative z-10 w-full h-full object-cover block'
                  : 'relative z-10 max-w-full max-h-full aspect-video w-full h-auto object-contain block'
                : 'relative z-10 w-full h-full object-cover block'
            }
          />

          {/* Normal view: ultra-minimal indicator ONLY when actually recording/live (ZERO clutter or popup over camera screen) */}
          {!isFullscreen && (isRecording || ytStatus === 'live') && (
            <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5 pointer-events-none">
              {ytStatus === 'live' && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#DC2626]/90 px-2 py-0.5 text-[10px] font-black text-white">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-live-pulse" />
                  LIVE
                </span>
              )}
              {isRecording && (
                <span className="inline-flex items-center gap-1 rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-mono-num font-bold text-[#FCA5A5]">
                  REC {formatTimer(recordSeconds)}
                </span>
              )}
            </div>
          )}

          {/* Rotated Full-Screen: SINGLE tiny translucent corner handle to open/close full Editing Studio (keeps screen 100% clean for viewers!) */}
          {isFullscreen && !fsDrawerOpen && (
            <button
              type="button"
              onClick={() => setFsDrawerOpen(true)}
              aria-label="Open Studio Editor"
              className="absolute top-3 left-3 z-30 inline-flex items-center gap-1.5 rounded-full bg-black/45 hover:bg-black/80 border border-white/20 px-3 py-1.5 text-[11px] font-bold text-white/90 backdrop-blur-sm cursor-pointer transition-opacity opacity-65 hover:opacity-100"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#F5B742]" />
              <span>{label('Edit', 'एडिट', lang)}</span>
            </button>
          )}

          {/* Rotated Full-Screen: FULL 5-Tab Broadcast Editing Studio Drawer */}
          {isFullscreen && fsDrawerOpen && (
            <div className="absolute inset-y-0 right-0 z-40 w-[330px] max-w-[92%] bg-[#0A0D12]/96 border-l border-white/15 backdrop-blur-md flex flex-col shadow-2xl">
              {/* Drawer Header */}
              <div className="px-3 py-2 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-white">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#F5B742]" />
                  <span>{label('Studio Editor', 'लाइव एडिट स्टूडियो', lang)}</span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setFsDrawerOpen(false)}
                    title="Clean Viewer Screen"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#19212E] text-[10px] font-bold text-[#CBD5E1] hover:text-white cursor-pointer"
                  >
                    <Eye className="w-3 h-3" />
                    <span>{label('Clean', 'साफ़', lang)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFsDrawerOpen(false);
                      void toggleFullscreenRotate();
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#DC2626]/20 border border-[#EF4444]/40 text-[10px] font-bold text-[#FCA5A5] cursor-pointer"
                  >
                    <Minimize2 className="w-3 h-3" />
                    <span>{label('Exit', 'बाहर', lang)}</span>
                  </button>
                </div>
              </div>

              {/* 6 Full-Feature Editing Tabs (incl. Mic/BG Audio & Event Images) */}
              <div className="grid grid-cols-6 gap-1.5 p-1.5 border-b border-white/10 bg-[#070B18] shrink-0">
                {([
                  ['score', label('Score', 'स्कोर', lang)],
                  ['colors', label('Colors', 'रंग', lang)],
                  ['camera', label('Cam', 'कैमरा', lang)],
                  ['audio', label('Audio', 'माइक', lang)],
                  ['moments', label('TV', 'टीवी', lang)],
                  ['youtube', label('Live', 'लाइव', lang)],
                ] as const).map(([key, text]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFsTab(key)}
                    className={`py-1.5 rounded-lg text-[10px] font-extrabold cursor-pointer truncate btn-3d btn-3d-sm ${
                      fsTab === key
                        ? key === 'youtube'
                          ? 'btn-3d-youtube'
                          : 'btn-3d-gold'
                        : 'btn-3d-dark text-[#CBD5E1]'
                    }`}
                  >
                    {text}
                  </button>
                ))}
              </div>

              {/* Scrollable Drawer Body */}
              <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
                {/* TAB 1: FULL SCORE & PLAYERS */}
                {fsTab === 'score' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between px-2.5 py-2 rounded-xl bg-[#121720] border border-white/10">
                      <span className="font-display text-2xl font-black text-white font-mono-num">
                        {summary.totalRuns}/{summary.wickets}
                      </span>
                      <span className="font-mono-num text-xs font-bold text-[#F5B742]">
                        ({summary.oversDisplay}) · CRR {summary.runRate.toFixed(2)}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                        <button
                          key={n}
                          type="button"
                          disabled={busy || summary.isInningsComplete}
                          onClick={() => void handleRunTap(n)}
                          className={`h-10 rounded-xl font-display text-2xl font-black cursor-pointer disabled:opacity-45 btn-3d btn-3d-sm ${
                            n === 6
                              ? 'btn-3d-gold'
                              : n === 4
                                ? 'btn-3d-green'
                                : n === 1
                                  ? 'btn-3d-blue'
                                  : n === 2
                                    ? 'btn-3d-teal'
                                    : n === 3
                                      ? 'btn-3d-orange'
                                      : 'btn-3d-slate'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                      <button
                        type="button"
                        disabled={busy || summary.isInningsComplete}
                        onClick={() => openWicketModal('Caught')}
                        className="h-10 rounded-xl btn-3d btn-3d-sm btn-3d-red text-xs font-black cursor-pointer"
                      >
                        OUT
                      </button>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {EXTRAS_BI.map((ext) => (
                        <button
                          key={ext.code}
                          type="button"
                          onClick={() => setSelectedExtra((cur) => (cur === ext.code ? null : ext.code))}
                          className={`py-2 rounded-lg text-[11px] font-black cursor-pointer btn-3d btn-3d-sm ${
                            selectedExtra === ext.code
                              ? 'btn-3d-gold'
                              : 'btn-3d-indigo'
                          }`}
                        >
                          {ext.code}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        disabled={busy || match.balls.length === 0}
                        onClick={onUndo}
                        className="py-2 rounded-lg btn-3d btn-3d-sm btn-3d-slate text-[11px] font-bold cursor-pointer"
                      >
                        Undo
                      </button>
                      <button
                        type="button"
                        onClick={() => void onAction('swap_strike')}
                        className="py-2 rounded-lg btn-3d btn-3d-sm btn-3d-slate text-[11px] font-bold cursor-pointer"
                      >
                        Swap
                      </button>
                      <button
                        type="button"
                        disabled={busy || summary.isInningsComplete}
                        onClick={() => void onAction('end_current_over')}
                        className="py-2 rounded-lg bg-[#19212E] border border-white/12 text-[11px] font-bold text-[#FDE68A] cursor-pointer"
                      >
                        End Over
                      </button>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowBatterSheet('striker')}
                        className="w-full px-2.5 py-2 rounded-lg bg-[#121720] border border-white/10 flex items-center justify-between text-left cursor-pointer"
                      >
                        <span className="truncate font-bold text-white">▸ {striker?.name ?? 'Striker'}</span>
                        <span className="font-mono-num text-[#4ADE80] font-bold">{striker?.runs ?? 0}({striker?.balls ?? 0})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowBatterSheet('nonStriker')}
                        className="w-full px-2.5 py-2 rounded-lg bg-[#121720] border border-white/10 flex items-center justify-between text-left cursor-pointer"
                      >
                        <span className="truncate font-semibold text-[#CBD5E1]">{nonStriker?.name ?? 'Non-Striker'}</span>
                        <span className="font-mono-num text-[#CBD5E1]">{nonStriker?.runs ?? 0}({nonStriker?.balls ?? 0})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowBowlerSheet(true)}
                        className="w-full px-2.5 py-2 rounded-lg bg-[#121720] border border-white/10 flex items-center justify-between text-left cursor-pointer"
                      >
                        <span className="truncate font-bold text-[#FDE68A]">{currentBowler?.name ?? 'Bowler'}</span>
                        <span className="font-mono-num text-[#FDE68A] font-bold">
                          {currentBowler ? `${currentBowler.wickets}-${currentBowler.runs}` : '0-0'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={openMatchEditModal}
                        className="w-full py-2 rounded-lg bg-[#19212E] border border-white/10 text-[11px] font-bold text-[#FDE68A] cursor-pointer"
                      >
                        Edit Match Title / Overs
                      </button>
                    </div>
                  </div>
                )}

                {/* TAB 2: 50 COLORS, LETTER SIZE, OVERLAYS & PREMIUM LOGO WATERMARK */}
                {fsTab === 'colors' && (
                  <div className="space-y-3">
                    <ScorecardThemePicker
                      selectedThemeId={streamSession.overlay.scorecardThemeId}
                      selectedSize={streamSession.overlay.scorecardSize}
                      powerplayLabel={streamSession.overlay.powerplayLabel ?? ''}
                      onSelectTheme={(id) => void onUpdateSession({ overlay: { scorecardThemeId: id } })}
                      onSelectSize={(sz) => void onUpdateSession({ overlay: { scorecardSize: sz } })}
                      onSelectPowerplay={(pp) => void onUpdateSession({ overlay: { powerplayLabel: pp } })}
                    />

                    <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-white/10">
                      {([
                        ['showScorebug', 'Scorebug'],
                        ['showTicker', 'Ticker'],
                        ['showPartnershipBar', 'Partnership'],
                        ['showRunRateBadge', 'Run Rate'],
                      ] as const).map(([key, name]) => {
                        const on = streamSession.overlay[key];
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => void onUpdateSession({ overlay: { [key]: !on } })}
                            className={`py-2 px-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                              on
                                ? 'bg-[#14532D]/45 border-[#22C55E]/45 text-[#86EFAC]'
                                : 'bg-[#121720] border-white/12 text-[#94A3B8]'
                            }`}
                          >
                            {name}: {on ? 'ON' : 'OFF'}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowPremiumModal(true)}
                      className={`w-full py-2.5 px-3 rounded-xl border text-xs font-extrabold flex items-center justify-between gap-2 cursor-pointer ${
                        isPremium
                          ? 'bg-[#14532D]/40 border-[#22C55E]/50 text-[#86EFAC]'
                          : 'bg-[#78350F]/35 border-amber-400/50 text-[#FDE68A]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Crown className="w-4 h-4" />
                        <span>Video Logo Watermark</span>
                      </span>
                      <span>{isPremium ? 'OFF (Pro)' : 'ON (Free)'}</span>
                    </button>
                  </div>
                )}

                {/* TAB 3: CAMERA, ZOOM, 16:9 YOUTUBE SIZE, RECORD, REPLAY */}
                {fsTab === 'camera' && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => (cameraActive ? stopCamera() : void startCamera())}
                        className={`py-2.5 rounded-xl font-bold text-xs cursor-pointer ${
                          cameraActive
                            ? 'bg-[#DC2626] text-white'
                            : 'bg-[#16A34A] text-white'
                        }`}
                      >
                        {cameraActive ? label('Stop Camera', 'कैमरा बंद', lang) : label('Open Camera', 'कैमरा चालू', lang)}
                      </button>
                      <button
                        type="button"
                        onClick={() => void flipCamera()}
                        className="py-2.5 rounded-xl bg-[#19212E] border border-white/12 font-bold text-xs text-white cursor-pointer"
                      >
                        {label('Flip Cam', 'कैमरा पलटें', lang)}
                      </button>
                    </div>

                    <div className="rounded-xl bg-[#121720] border border-white/10 p-2.5 space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-bold text-[#CBD5E1]">
                        <span>{label('Zoom', 'ज़ूम', lang)}</span>
                        <span className="text-[#4ADE80] font-mono-num">{zoom.toFixed(1)}×</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={maxZoom}
                        step={0.1}
                        value={zoom}
                        onChange={(e) => void applyZoom(Number(e.target.value))}
                        className="w-full accent-[#22C55E]"
                      />
                      <div className="grid grid-cols-5 gap-1">
                        {[1, 1.5, 2, 3, 5].map((z) => (
                          <button
                            key={z}
                            type="button"
                            onClick={() => void applyZoom(z)}
                            className={`py-1 rounded-md text-[11px] font-mono-num font-bold cursor-pointer ${
                              Math.abs(zoom - z) < 0.2 ? 'bg-[#16A34A] text-white' : 'bg-[#0A0D12] text-[#CBD5E1]'
                            }`}
                          >
                            {z}×
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setYtFitMode((m) => (m === 'fit' ? 'fill' : 'fit'))}
                        className="py-2 rounded-xl bg-[#121720] border border-white/12 font-bold text-[11px] text-[#FDE68A] cursor-pointer"
                      >
                        {ytFitMode === 'fit' ? 'YouTube 16:9 Fit' : 'Screen Fill'}
                      </button>
                      <button
                        type="button"
                        onClick={toggleMic}
                        className="py-2 rounded-xl bg-[#121720] border border-white/12 font-bold text-[11px] text-white cursor-pointer"
                      >
                        {micMuted ? 'Mic OFF' : 'Mic ON'}
                      </button>
                      <button
                        type="button"
                        onClick={() => (isRecording ? stopRecording() : startRecording())}
                        className={`py-2.5 rounded-xl font-bold text-xs cursor-pointer ${
                          isRecording ? 'bg-[#DC2626] text-white' : 'bg-[#19212E] border border-white/12 text-white'
                        }`}
                      >
                        {isRecording ? `Stop (${formatTimer(recordSeconds)})` : 'Record Video'}
                      </button>
                      <button
                        type="button"
                        onClick={openInstantReplay}
                        className="py-2.5 rounded-xl bg-[#19212E] border border-white/12 font-bold text-xs text-[#FDE68A] cursor-pointer"
                      >
                        Instant Replay
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCaptureHighlight()}
                        className="py-2 rounded-xl bg-[#19212E] border border-white/12 font-bold text-[11px] text-white cursor-pointer"
                      >
                        Save Highlight
                      </button>
                      <button
                        type="button"
                        onClick={() => setSoundEnabled((s) => !s)}
                        className="py-2 rounded-xl bg-[#19212E] border border-white/12 font-bold text-[11px] text-white cursor-pointer"
                      >
                        {soundEnabled ? 'Sound ON' : 'Sound OFF'}
                      </button>
                    </div>

                    {useCssLandscapeRotate && (
                      <button
                        type="button"
                        onClick={() => setRotateAngle((a) => (a === 90 ? 270 : 90))}
                        className="w-full py-2 rounded-xl bg-[#F5B742]/20 border border-[#F5B742]/45 text-[#FDE68A] font-bold text-xs cursor-pointer"
                      >
                        Rotate Screen 180°
                      </button>
                    )}
                  </div>
                )}

                {/* TAB 3B: EXTERNAL MIC, BACKGROUND AUDIO & EVENT IMAGES */}
                {fsTab === 'audio' && (
                  <AudioAndMediaStudio
                    compact
                    lang={lang}
                    micDevices={micDevices}
                    selectedMicId={selectedMicId}
                    onSelectMic={(id) => void handleSelectMic(id)}
                    onRefreshMics={() => void refreshMicDevices(true)}
                    micMuted={micMuted}
                    onToggleMic={toggleMic}
                    micGain={micGain}
                    onChangeMicGain={setMicGain}
                    micLevel={micLevel}
                    bgTrackName={bgTrackName}
                    bgPlaying={bgPlaying}
                    bgLoop={bgLoop}
                    bgVolume={bgVolume}
                    onUploadBgAudio={handleUploadBgAudio}
                    onToggleBgPlay={handleToggleBgPlay}
                    onToggleBgLoop={() => setBgLoop((l) => !l)}
                    onChangeBgVolume={setBgVolume}
                    onClearBgAudio={handleClearBgAudio}
                    crowdEnabled={crowdEnabled}
                    crowdVolume={crowdVolume}
                    onToggleCrowd={handleToggleCrowd}
                    onChangeCrowdVolume={setCrowdVolume}
                    mediaAssets={mediaAssets}
                    currentBowlerId={currentBowler?.playerId}
                    currentBowlerName={currentBowler?.name}
                    mediaError={mediaError}
                    onUploadMediaSlot={(slot, file) => void handleUploadMediaSlot(slot, file)}
                    onRemoveMediaSlot={handleRemoveMediaSlot}
                    onUploadBowlerPhoto={(bid, file) => void handleUploadBowlerPhoto(bid, file)}
                    onRemoveBowlerPhoto={handleRemoveBowlerPhoto}
                    onPreviewSlot={handlePreviewSlot}
                    onShowBowlerCard={triggerBowlerIntroCard}
                  />
                )}

                {/* TAB 4: LIVE TV MOMENTS & CUSTOM HINDI/ENGLISH TEXT */}
                {fsTab === 'moments' && (
                  <div className="space-y-2.5">
                    <form onSubmit={handleShowCustomGraphic} className="space-y-1.5">
                      <input
                        type="text"
                        value={customHeadline}
                        onChange={(e) => setCustomHeadline(e.target.value)}
                        placeholder={label('Type TV Headline (Hindi/EN)...', 'टीवी हेडलाइन लिखें...', lang)}
                        className="w-full rounded-xl bg-[#121720] border border-white/15 px-3 py-2 text-xs text-white placeholder-[#64748B]"
                      />
                      <input
                        type="text"
                        value={customSubline}
                        onChange={(e) => setCustomSubline(e.target.value)}
                        placeholder={label('Subline (optional)...', 'नीचे की लाइन...', lang)}
                        className="w-full rounded-xl bg-[#121720] border border-white/15 px-3 py-2 text-xs text-white placeholder-[#64748B]"
                      />
                      <button
                        type="submit"
                        className="w-full py-2 rounded-xl bg-[#F5B742] text-[#0A0D12] font-black text-xs cursor-pointer"
                      >
                        {label('Show on Video Screen', 'वीडियो पर दिखाएं', lang)}
                      </button>
                    </form>

                    <div className="grid grid-cols-2 gap-1.5">
                      {([
                        ['SIX', 'SIX!', 'MASSIVE HIT', 'amber'],
                        ['FOUR', 'FOUR!', 'BOUNDARY', 'pitch'],
                        ['WICKET', 'WICKET!', 'BIG BREAKTHROUGH', 'crimson'],
                        ['HAT_TRICK', 'HAT-TRICK!', '3 IN 3 BALLS', 'crimson'],
                        ['DRS_REVIEW', 'DRS REVIEW', 'DECISION PENDING', 'amber'],
                        ['THIRD_UMPIRE', '3RD UMPIRE', 'CHECKING REPLAY', 'slate'],
                        ['FREE_HIT', 'FREE HIT', 'NEXT DELIVERY', 'amber'],
                        ['POWERPLAY', 'POWERPLAY', 'FIELD RESTRICTED', 'pitch'],
                        ['SUPER_OVER', 'SUPER OVER', 'DECIDER', 'crimson'],
                        ['RAIN_DELAY', 'RAIN DELAY', 'MATCH STOPPED', 'slate'],
                        ['DRINKS', 'DRINKS BREAK', 'PLAY RESUMES SOON', 'slate'],
                        ['TIMEOUT', 'TIMEOUT', 'STRATEGIC BREAK', 'amber'],
                      ] as const).map(([type, headline, subline, accent]) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() => void onTriggerGraphic({ type, headline, subline, accent })}
                          className="py-2 px-2 rounded-lg bg-[#121720] border border-white/12 text-[11px] font-bold text-white hover:bg-[#19212E] cursor-pointer"
                        >
                          {headline}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* TAB 5: YOUTUBE & FACEBOOK LIVE DIRECT RTMP */}
                {fsTab === 'youtube' && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => switchLivePlatform('youtube')}
                        className={`py-2 px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer btn-3d btn-3d-sm ${
                          !isFacebookMode
                            ? 'btn-3d-youtube'
                            : 'btn-3d-dark text-[#FCA5A5]'
                        }`}
                      >
                        <Youtube className="w-3.5 h-3.5 shrink-0" />
                        <span>YouTube</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => switchLivePlatform('facebook')}
                        className={`py-2 px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer btn-3d btn-3d-sm ${
                          isFacebookMode
                            ? 'btn-3d-facebook'
                            : 'btn-3d-dark text-[#93C5FD]'
                        }`}
                      >
                        <Facebook className="w-3.5 h-3.5 shrink-0" />
                        <span>Facebook</span>
                      </button>
                    </div>
                    <form
                      onSubmit={isFacebookMode ? handleSaveFacebookLink : handleSaveYoutubeLink}
                      className="space-y-1.5"
                    >
                      <input
                        type="text"
                        inputMode="url"
                        autoCapitalize="none"
                        autoCorrect="off"
                        value={isFacebookMode ? fbInput : ytInput}
                        onChange={(e) => (isFacebookMode ? setFbInput(e.target.value) : setYtInput(e.target.value))}
                        placeholder={isFacebookMode ? 'https://facebook.com/YourPage/live' : 'https://youtube.com/live/...'}
                        className="w-full rounded-xl bg-[#121720] border border-white/15 px-3 py-2 text-xs text-white placeholder-[#64748B]"
                      />
                      <button
                        type="submit"
                        className="w-full py-2 rounded-lg btn-3d btn-3d-sm btn-3d-slate text-xs font-bold cursor-pointer"
                      >
                        {isFacebookMode ? 'Save Facebook Link' : 'Save YouTube Link'}
                      </button>
                    </form>
                    <input
                      type="text"
                      value={rtmpUrl}
                      onChange={(e) => onChangeRtmpUrl(e.target.value)}
                      placeholder={isFacebookMode ? DEFAULT_FACEBOOK_RTMP_URL : DEFAULT_YOUTUBE_RTMP_URL}
                      className="w-full rounded-xl bg-[#121720] border border-white/15 px-3 py-2 text-[11px] font-mono text-white"
                    />
                    <input
                      type="password"
                      value={streamKey}
                      onChange={(e) => onChangeStreamKey(e.target.value)}
                      placeholder={isFacebookMode ? 'Facebook Stream Key (memory only)' : 'YouTube Stream Key (memory only)'}
                      className="w-full rounded-xl bg-[#121720] border border-amber-400/40 px-3 py-2 text-[11px] font-mono text-white"
                    />
                    <button
                      type="button"
                      onClick={() => (ytStatus === 'live' || ytStatus === 'connecting' ? stopYoutubeRelay() : void startYoutubeRelay())}
                      className={`w-full py-2.5 rounded-xl text-xs font-black cursor-pointer btn-3d ${
                        isFacebookMode ? 'btn-3d-facebook' : 'btn-3d-youtube'
                      }`}
                    >
                      {ytStatus === 'live' || ytStatus === 'connecting'
                        ? `Stop ${livePlatformName}`
                        : `Go Live to ${isFacebookMode ? 'Facebook' : 'YouTube'}`}
                    </button>
                    <button
                      type="button"
                      onClick={onToggleLive}
                      className="w-full py-2 rounded-xl btn-3d btn-3d-sm btn-3d-gold text-xs font-black cursor-pointer"
                    >
                      {streamSession.isLive ? 'Live Badge: ON' : 'Turn Live Badge ON'}
                    </button>
                    {ytMessage && (
                      <div className="rounded-lg bg-[#19212E] border border-white/10 p-2 text-[11px] text-[#FDE68A]">
                        {ytMessage}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          <BroadcastGraphicOverlay graphic={activeGraphic} imageUrl={activeEventImageUrl} />
        </div>
      </div>

      {/* CLEAN STUDIO UTILITY BAR (Sits BELOW video so camera screen stays 100% pure for viewers!) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#121720] border border-white/10 px-3 py-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => (cameraActive ? stopCamera() : void startCamera())}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold cursor-pointer btn-3d btn-3d-sm ${
              cameraActive
                ? 'btn-3d-green'
                : 'btn-3d-teal'
            }`}
          >
            {cameraActive ? <CameraOff className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
            <span>
              {cameraStarting
                ? label('Opening...', 'खुल रहा है', lang)
                : cameraActive
                  ? label('Cam ON', 'कैमरा ON', lang)
                  : label('Open Camera', 'कैमरा चालू', lang)}
            </span>
          </button>
          <span className="px-2 py-1 rounded-lg bg-[#0A0D12] border border-white/10 text-[10px] font-mono-num font-bold text-[#94A3B8]">
            16:9 · 1280×720
          </span>
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className="inline-flex items-center gap-1 rounded-lg btn-3d btn-3d-sm btn-3d-slate px-2.5 py-1 text-[11px] font-bold cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-[#4ADE80]" /> : <VolumeX className="w-3.5 h-3.5 text-[#94A3B8]" />}
            <span>{soundEnabled ? 'Sound' : 'Muted'}</span>
          </button>
          <button
            type="button"
            onClick={() => setCameraPinned((p) => !p)}
            className="inline-flex items-center gap-1 rounded-lg btn-3d btn-3d-sm btn-3d-slate px-2.5 py-1 text-[11px] font-bold cursor-pointer"
          >
            {cameraPinned ? <Pin className="w-3.5 h-3.5 text-[#4ADE80]" /> : <PinOff className="w-3.5 h-3.5 text-[#94A3B8]" />}
            <span>{cameraPinned ? 'Pinned' : 'Pin'}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowPremiumModal(true)}
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-extrabold cursor-pointer btn-3d btn-3d-sm ${
            isPremium
              ? 'btn-3d-green'
              : 'btn-3d-gold'
          }`}
        >
          <Crown className="w-3.5 h-3.5" />
          <span>{isPremium ? 'Pro: Logo OFF' : 'Logo ON · Upgrade'}</span>
        </button>
      </div>

      {/* EXTERNAL MIC, BACKGROUND AUDIO, CROWD SOUND & CUSTOM EVENT/BOWLER IMAGES */}
      <AudioAndMediaStudio
        lang={lang}
        micDevices={micDevices}
        selectedMicId={selectedMicId}
        onSelectMic={(id) => void handleSelectMic(id)}
        onRefreshMics={() => void refreshMicDevices(true)}
        micMuted={micMuted}
        onToggleMic={toggleMic}
        micGain={micGain}
        onChangeMicGain={setMicGain}
        micLevel={micLevel}
        bgTrackName={bgTrackName}
        bgPlaying={bgPlaying}
        bgLoop={bgLoop}
        bgVolume={bgVolume}
        onUploadBgAudio={handleUploadBgAudio}
        onToggleBgPlay={handleToggleBgPlay}
        onToggleBgLoop={() => setBgLoop((l) => !l)}
        onChangeBgVolume={setBgVolume}
        onClearBgAudio={handleClearBgAudio}
        crowdEnabled={crowdEnabled}
        crowdVolume={crowdVolume}
        onToggleCrowd={handleToggleCrowd}
        onChangeCrowdVolume={setCrowdVolume}
        mediaAssets={mediaAssets}
        currentBowlerId={currentBowler?.playerId}
        currentBowlerName={currentBowler?.name}
        mediaError={mediaError}
        onUploadMediaSlot={(slot, file) => void handleUploadMediaSlot(slot, file)}
        onRemoveMediaSlot={handleRemoveMediaSlot}
        onUploadBowlerPhoto={(bid, file) => void handleUploadBowlerPhoto(bid, file)}
        onRemoveBowlerPhoto={handleRemoveBowlerPhoto}
        onPreviewSlot={handlePreviewSlot}
        onShowBowlerCard={triggerBowlerIntroCard}
      />

      {/* 50 SCORECARD COLOR THEMES + BIG LETTER SIZE + POWERPLAY PHASE */}
      <div className="rounded-2xl bg-[#121720] border border-white/10 p-3.5">
        <ScorecardThemePicker
          compact
          selectedThemeId={streamSession.overlay.scorecardThemeId}
          selectedSize={streamSession.overlay.scorecardSize}
          powerplayLabel={streamSession.overlay.powerplayLabel ?? ''}
          onSelectTheme={(id) => void onUpdateSession({ overlay: { scorecardThemeId: id } })}
          onSelectSize={(sz) => void onUpdateSession({ overlay: { scorecardSize: sz } })}
          onSelectPowerplay={(pp) => void onUpdateSession({ overlay: { powerplayLabel: pp } })}
        />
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
            className="w-10 h-10 rounded-xl btn-3d btn-3d-sm btn-3d-slate flex items-center justify-center cursor-pointer disabled:opacity-35 shrink-0"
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
            className="w-10 h-10 rounded-xl btn-3d btn-3d-sm btn-3d-slate flex items-center justify-center cursor-pointer disabled:opacity-35 shrink-0"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {zoomPresets.map((preset) => {
            const active = Math.abs(zoom - preset) < 0.08;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => void applyZoom(preset)}
                className={`flex-1 min-w-[48px] min-h-[36px] rounded-lg text-xs font-mono-num font-bold cursor-pointer whitespace-nowrap btn-3d btn-3d-sm ${
                  active
                    ? 'btn-3d-green'
                    : 'btn-3d-dark'
                }`}
              >
                {preset}×
              </button>
            );
          })}
        </div>
      </div>

      {cameraError && (
        <div className="rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#FDE68A]">
          <span>{cameraError}</span>
          <button
            type="button"
            onClick={() => void startCamera()}
            className="px-3 py-1.5 rounded-lg bg-[#16A34A] text-white text-xs font-bold cursor-pointer shrink-0"
          >
            {label('Retry Camera', 'फिर कोशिश करें', lang)}
          </button>
        </div>
      )}

      {/* CAMERA & RECORDING CONTROLS */}
      <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 pb-1">
        <button
          type="button"
          onClick={() => (cameraActive ? stopCamera() : startCamera())}
          className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-[11px] sm:text-xs font-bold cursor-pointer min-h-[50px] btn-3d btn-3d-sm ${
            cameraActive
              ? 'btn-3d-slate'
              : 'btn-3d-green'
          }`}
        >
          {cameraActive ? <CameraOff className="w-4 h-4 shrink-0" /> : <Camera className="w-4 h-4 shrink-0" />}
          <span className="truncate">
            {cameraStarting
              ? label('Opening...', 'खुल रहा है', lang)
              : cameraActive
                ? label('Stop', 'बंद', lang)
                : label('Camera', 'कैमरा', lang)}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void toggleFullscreenRotate()}
          className="flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-[11px] sm:text-xs font-extrabold btn-3d btn-3d-sm btn-3d-gold cursor-pointer min-h-[50px]"
        >
          <RotateCw className="w-4 h-4 shrink-0" />
          <span>{label('Rotate', 'रोटेट', lang)}</span>
        </button>

        <button
          type="button"
          onClick={flipCamera}
          className="flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-[11px] sm:text-xs font-bold btn-3d btn-3d-sm btn-3d-blue cursor-pointer min-h-[50px]"
        >
          <SwitchCamera className="w-4 h-4 shrink-0" />
          <span>{label('Flip', 'पलटें', lang)}</span>
        </button>

        <button
          type="button"
          onClick={toggleMic}
          className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-[11px] sm:text-xs font-bold btn-3d btn-3d-sm cursor-pointer min-h-[50px] ${
            micMuted ? 'btn-3d-slate text-[#FCA5A5]' : 'btn-3d-teal'
          }`}
        >
          {micMuted ? <MicOff className="w-4 h-4 shrink-0" /> : <Mic className="w-4 h-4 shrink-0" />}
          <span>{micMuted ? label('Muted', 'म्यूट', lang) : label('Mic', 'माइक', lang)}</span>
        </button>

        <button
          type="button"
          onClick={() => (isRecording ? stopRecording() : startRecording())}
          className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-[11px] sm:text-xs font-bold btn-3d btn-3d-sm cursor-pointer min-h-[50px] ${
            isRecording
              ? 'btn-3d-red'
              : 'btn-3d-orange'
          }`}
        >
          {isRecording ? <Square className="w-4 h-4 shrink-0" /> : <CircleDot className="w-4 h-4 shrink-0" />}
          <span>{isRecording ? label('Stop Rec', 'रोकें', lang) : label('Record', 'रिकॉर्ड', lang)}</span>
        </button>

        <button
          type="button"
          onClick={openInstantReplay}
          className="flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-[11px] sm:text-xs font-bold btn-3d btn-3d-sm btn-3d-indigo cursor-pointer min-h-[50px]"
        >
          <RotateCcw className="w-4 h-4 shrink-0" />
          <span>{label('Replay', 'रीप्ले', lang)}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if ((ytStatus === 'live' || ytStatus === 'connecting') && !isFacebookMode) {
              stopYoutubeRelay();
              return;
            }
            if (!isFacebookMode && showYoutubePanel) {
              setShowYoutubePanel(false);
            } else {
              switchLivePlatform('youtube');
              setShowYoutubePanel(true);
            }
          }}
          className="flex flex-col sm:flex-row items-center justify-center gap-1 rounded-xl py-2.5 px-1.5 text-[10px] sm:text-xs font-black btn-3d btn-3d-sm btn-3d-youtube cursor-pointer min-h-[50px]"
        >
          <Youtube className="w-4 h-4 shrink-0" />
          <span className="truncate">{(ytStatus === 'live' || ytStatus === 'connecting') && !isFacebookMode ? label('Stop YT', 'रोकें', lang) : label('YouTube', 'यूट्यूब', lang)}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if ((ytStatus === 'live' || ytStatus === 'connecting') && isFacebookMode) {
              stopYoutubeRelay();
              return;
            }
            if (isFacebookMode && showYoutubePanel) {
              setShowYoutubePanel(false);
            } else {
              switchLivePlatform('facebook');
              setShowYoutubePanel(true);
            }
          }}
          className="flex flex-col sm:flex-row items-center justify-center gap-1 rounded-xl py-2.5 px-1.5 text-[10px] sm:text-xs font-black btn-3d btn-3d-sm btn-3d-facebook cursor-pointer min-h-[50px]"
        >
          <Facebook className="w-4 h-4 shrink-0" />
          <span className="truncate">{(ytStatus === 'live' || ytStatus === 'connecting') && isFacebookMode ? label('Stop FB', 'रोकें', lang) : label('Facebook', 'फेसबुक', lang)}</span>
        </button>
      </div>

      {/* EXPANDABLE YOUTUBE & FACEBOOK LIVE CONNECT & DIRECT RTMP BROADCAST PANEL */}
      {(showYoutubePanel || ytStatus === 'live' || ytStatus === 'connecting') && (
        <div
          className={`rounded-2xl bg-[#121720] border p-4 space-y-3 ${
            isFacebookMode ? 'border-[#1877F2]/50' : 'border-[#EF4444]/40'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              {isFacebookMode ? (
                <Facebook className="w-4 h-4 text-[#1877F2]" />
              ) : (
                <Youtube className="w-4 h-4 text-[#EF4444]" />
              )}
              <span>
                {isFacebookMode
                  ? label('Facebook Live Connect', 'Facebook लाइव कनेक्ट करें', lang)
                  : label('YouTube Live Connect', 'YouTube लाइव कनेक्ट करें', lang)}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => switchLivePlatform('youtube')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 btn-3d btn-3d-sm ${
                  !isFacebookMode
                    ? 'btn-3d-youtube'
                    : 'btn-3d-dark text-[#FCA5A5]'
                }`}
              >
                <Youtube className="w-3.5 h-3.5" />
                <span>YouTube</span>
              </button>
              <button
                type="button"
                onClick={() => switchLivePlatform('facebook')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 btn-3d btn-3d-sm ${
                  isFacebookMode
                    ? 'btn-3d-facebook'
                    : 'btn-3d-dark text-[#93C5FD]'
                }`}
              >
                <Facebook className="w-3.5 h-3.5" />
                <span>Facebook</span>
              </button>
              <button
                type="button"
                onClick={() => setShowYoutubePanel(false)}
                className="p-1 text-[#8E9AAF] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <form
            onSubmit={isFacebookMode ? handleSaveFacebookLink : handleSaveYoutubeLink}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              value={isFacebookMode ? fbInput : ytInput}
              onChange={(e) => (isFacebookMode ? setFbInput(e.target.value) : setYtInput(e.target.value))}
              placeholder={
                isFacebookMode
                  ? 'https://facebook.com/YourPage/live or fb.watch/...'
                  : 'https://youtube.com/live/... or https://youtube.com/@YourChannel'
              }
              className="flex-1 min-w-0 rounded-xl bg-[#0A0D12] border border-white/12 px-3 py-2 text-sm text-white placeholder-[#64748B]"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl btn-3d btn-3d-sm btn-3d-slate text-xs font-extrabold cursor-pointer min-h-[42px] shrink-0"
            >
              {label('Save Link', 'लिंक सेव', lang)}
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={rtmpUrl}
              onChange={(e) => onChangeRtmpUrl(e.target.value)}
              placeholder={isFacebookMode ? DEFAULT_FACEBOOK_RTMP_URL : DEFAULT_YOUTUBE_RTMP_URL}
              className="rounded-xl bg-[#0A0D12] border border-white/12 px-3 py-2 text-xs font-mono text-white placeholder-[#64748B]"
            />
            <input
              type="password"
              value={streamKey}
              onChange={(e) => onChangeStreamKey(e.target.value)}
              placeholder={
                isFacebookMode
                  ? label('Facebook Stream Key (memory only)', 'Facebook Stream Key डालें', lang)
                  : label('YouTube Stream Key (memory only)', 'YouTube Stream Key डालें', lang)
              }
              className="rounded-xl bg-[#0A0D12] border border-amber-400/35 px-3 py-2 text-xs font-mono text-white placeholder-[#64748B]"
            />
          </div>

          {standaloneMode && (
            <input
              type="text"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              value={relayServerUrl}
              onChange={(e) => setRelayServerUrl(e.target.value)}
              placeholder="Relay Server URL for APK (e.g. https://your-app.run.app or wss://...)"
              className="w-full rounded-xl bg-[#0A0D12] border border-white/12 px-3 py-2 text-xs font-mono text-white placeholder-[#64748B]"
            />
          )}

          {/* Live Connection Readiness Checklist */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px] font-bold">
            <div className={`rounded-lg px-2 py-1.5 border ${cameraActive ? 'bg-[#14532D]/40 border-[#22C55E]/40 text-[#86EFAC]' : 'bg-[#0A0D12] border-white/10 text-[#94A3B8]'}`}>
              {cameraActive ? '✓ Camera ON' : '○ Camera Preview'}
            </div>
            <div
              className={`rounded-lg px-2 py-1.5 border ${
                (isFacebookMode ? streamSession.facebookUrl : streamSession.youtubeUrl)
                  ? 'bg-[#14532D]/40 border-[#22C55E]/40 text-[#86EFAC]'
                  : 'bg-[#0A0D12] border-white/10 text-[#94A3B8]'
              }`}
            >
              {isFacebookMode
                ? streamSession.facebookUrl
                  ? '✓ FB Link Saved'
                  : '○ Paste FB Link'
                : streamSession.youtubeUrl
                  ? '✓ YT Link Saved'
                  : '○ Paste YT Link'}
            </div>
            <div className={`rounded-lg px-2 py-1.5 border ${streamKey.trim() ? 'bg-[#14532D]/40 border-[#22C55E]/40 text-[#86EFAC]' : 'bg-[#0A0D12] border-white/10 text-[#94A3B8]'}`}>
              {streamKey.trim() ? '✓ Stream Key Set' : '○ Stream Key'}
            </div>
            <div className={`rounded-lg px-2 py-1.5 border ${resolvedRelayWsUrl ? 'bg-[#14532D]/40 border-[#22C55E]/40 text-[#86EFAC]' : 'bg-[#F59E0B]/15 border-[#F59E0B]/40 text-[#FDE68A]'}`}>
              {resolvedRelayWsUrl ? '✓ Relay Ready' : relayServerUrl.trim() ? '! Invalid URL' : '! Needs Server'}
            </div>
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

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {ytStatus === 'live' || ytStatus === 'connecting' ? (
              <button
                type="button"
                onClick={stopYoutubeRelay}
                className="flex-1 py-2.5 px-4 rounded-xl btn-3d btn-3d-red text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer min-h-[44px]"
              >
                <Square className="w-3.5 h-3.5" />
                <span>
                  {isFacebookMode
                    ? label('Stop Facebook Live', 'Facebook लाइव रोकें', lang)
                    : label('Stop YouTube Live', 'YouTube लाइव रोकें', lang)}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={startYoutubeRelay}
                className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer min-h-[44px] btn-3d ${
                  isFacebookMode ? 'btn-3d-facebook' : 'btn-3d-youtube'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                <span>
                  {isFacebookMode
                    ? label('Go Live to Facebook', 'Facebook पर लाइव शुरू करें', lang)
                    : label('Go Live to YouTube', 'YouTube पर लाइव शुरू करें', lang)}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleLive}
              className="py-2.5 px-4 rounded-xl btn-3d btn-3d-gold text-xs font-extrabold cursor-pointer min-h-[44px]"
            >
              {streamSession.isLive ? label('End Score Link', 'स्कोर लिंक बंद', lang) : label('Live Score Badge', 'लाइव बैज ON', lang)}
            </button>
          </div>
          <p className="text-[11px] text-[#8E9AAF] leading-relaxed">
            {isFacebookMode
              ? label(
                  'Stream Key stays in memory only (never saved). Even if mic is off, silent audio is auto-added so Facebook accepts the stream. Get key at Facebook Live Producer → Use Stream Key.',
                  'Stream Key कहीं सेव नहीं होती (सिर्फ़ मेमोरी में)। माइक बंद होने पर भी Facebook ऑडियो अपने-आप जुड़ जाता है। Key: Facebook Live Producer → Use Stream Key।',
                  lang
                )
              : label(
                  'Stream Key stays in memory only (never saved). Even if mic is off, silent audio is auto-added so YouTube accepts the stream. Get key at YouTube Studio → Go Live → Stream Key.',
                  'Stream Key कहीं सेव नहीं होती (सिर्फ़ मेमोरी में)। माइक बंद होने पर भी YouTube ऑडियो अपने-आप जुड़ जाता है। Key: YouTube Studio → Go Live → Stream Key।',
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
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2.5">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
              const sub = RUN_SUB_HI[num];
              const tone =
                num === 4
                  ? 'btn-3d btn-3d-green'
                  : num === 6
                    ? 'btn-3d btn-3d-gold'
                    : num === 1 || num === 7
                      ? 'btn-3d btn-3d-blue'
                      : num === 2 || num === 8
                        ? 'btn-3d btn-3d-teal'
                        : num === 3 || num === 9
                          ? 'btn-3d btn-3d-orange'
                          : num === 5 || num === 10
                            ? 'btn-3d btn-3d-indigo'
                            : 'btn-3d btn-3d-slate';
              return (
                <button
                  key={num}
                  type="button"
                  disabled={busy || summary.isInningsComplete}
                  onClick={() => handleRunTap(num)}
                  className={`rounded-xl py-2.5 px-1 flex flex-col items-center justify-center cursor-pointer min-h-[60px] disabled:opacity-45 ${tone}`}
                >
                  <span className="font-display text-3xl font-black leading-none font-mono-num">
                    {num}
                  </span>
                  <span className="text-[10px] opacity-90 font-bold mt-0.5 truncate max-w-full">
                    {lang === 'en' ? sub.en : lang === 'hi' ? sub.hi : `${sub.hi}`}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              disabled={busy || summary.isInningsComplete}
              onClick={() => openWicketModal('Caught')}
              className="rounded-xl btn-3d btn-3d-red py-2.5 px-1 flex flex-col items-center justify-center cursor-pointer min-h-[60px] disabled:opacity-45"
            >
              <span className="font-display text-2xl font-black leading-none">OUT</span>
              <span className="text-[10px] font-bold mt-0.5">{label('Wicket', 'विकेट', lang)}</span>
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
              className="px-4 py-2.5 rounded-xl btn-3d btn-3d-sm btn-3d-green text-xs font-extrabold cursor-pointer disabled:opacity-40 min-h-[44px]"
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
                className={`rounded-xl py-2.5 px-1 flex flex-col items-center justify-center cursor-pointer min-h-[52px] disabled:opacity-45 btn-3d btn-3d-sm ${
                  active
                    ? 'btn-3d-gold'
                    : 'btn-3d-indigo'
                }`}
              >
                <span className="text-sm font-black font-mono-num">{ext.code}</span>
                <span className="text-[10px] opacity-90 font-semibold text-center leading-tight">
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
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {WICKET_TYPES_BI.map((wt) => (
              <button
                key={wt.value}
                type="button"
                disabled={busy || summary.isInningsComplete}
                onClick={() => openWicketModal(wt.value)}
                className="rounded-xl btn-3d btn-3d-sm btn-3d-red py-2.5 px-1.5 text-[11px] font-extrabold cursor-pointer min-h-[44px] disabled:opacity-45 leading-tight"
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

        {/* LIVE CRICKET MATCH MOMENT GRAPHICS (DRS, 3rd Umpire, Hat-Trick, Super Over, Rain, Powerplay, Projected) */}
        <div className="pt-2.5 border-t border-white/10 space-y-2">
          <div className="text-[11px] font-semibold text-[#94A3B8]">
            {label('Match Broadcast Moments (1-Tap TV Highlights)', 'लाइव मैच पल (1-टैप टीवी हाइलाइट)', lang)}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {([
              { type: 'SIX', headline: 'SIX!', sub: label('MASSIVE MAXIMUM!', 'शानदार छक्का!', lang), accent: 'amber' },
              { type: 'FOUR', headline: 'FOUR!', sub: label('CRACKING BOUNDARY!', 'लाजवाब चौका!', lang), accent: 'pitch' },
              { type: 'WICKET', headline: 'WICKET!', sub: label('BIG BREAKTHROUGH!', 'बड़ा विकेट!', lang), accent: 'crimson' },
              { type: 'HAT_TRICK', headline: 'HAT-TRICK!', sub: label('3 IN 3 BALLS?', 'हैट-ट्रिक बॉल!', lang), accent: 'crimson' },
              { type: 'DRS_REVIEW', headline: 'DRS REVIEW', sub: label('PLAYER REVIEW', 'अंपायर रिव्यू', lang), accent: 'slate' },
              { type: 'THIRD_UMPIRE', headline: '3RD UMPIRE', sub: label('DECISION PENDING', 'तीसरा अंपायर', lang), accent: 'amber' },
              { type: 'FREE_HIT', headline: 'FREE HIT', sub: label('NEXT BALL FREE HIT', 'अगली बॉल फ्री हिट', lang), accent: 'amber' },
              { type: 'POWERPLAY', headline: 'POWERPLAY', sub: label('FIELD RESTRICTIONS', 'पावरप्ले शुरू', lang), accent: 'pitch' },
              { type: 'SUPER_OVER', headline: 'SUPER OVER', sub: label('MATCH TIED DECIDER', 'सुपर ओवर', lang), accent: 'crimson' },
              { type: 'RAIN_DELAY', headline: 'RAIN DELAY', sub: label('PLAY STOPPED', 'बारिश से रुका', lang), accent: 'slate' },
              { type: 'DRINKS', headline: 'DRINKS BREAK', sub: match.title, accent: 'slate' },
              { type: 'TIMEOUT', headline: 'TIMEOUT', sub: label('STRATEGIC TIMEOUT', 'टाइमआउट', lang), accent: 'amber' },
              {
                type: 'MILESTONE',
                headline: `PROJ ${Math.round(summary.runRate * (inn?.maxOvers ?? match.oversPerInnings))}`,
                sub: label(`AT CRR ${summary.runRate.toFixed(2)}`, `अनुमानित स्कोर`, lang),
                accent: 'pitch',
              },
            ] as const).map((item) => (
              <button
                key={item.headline}
                type="button"
                onClick={() =>
                  void onTriggerGraphic({
                    type: item.type,
                    headline: item.headline,
                    subline: item.sub,
                    meta: `${battingTeam?.shortName ?? ''} ${summary.totalRuns}/${summary.wickets} (${summary.oversDisplay})`,
                    accent: item.accent,
                  })
                }
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer whitespace-nowrap min-h-[34px] ${
                  item.accent === 'crimson'
                    ? 'bg-[#7F1D1D]/55 border-[#F87171]/40 text-white hover:bg-[#DC2626]'
                    : item.accent === 'amber'
                      ? 'bg-[#B45309]/40 border-[#FBBF24]/45 text-[#FEF08A] hover:bg-[#D97706] hover:text-[#0A0D12]'
                      : item.accent === 'pitch'
                        ? 'bg-[#14532D]/50 border-[#22C55E]/40 text-[#86EFAC] hover:bg-[#16A34A] hover:text-white'
                        : 'bg-[#19212E] border-white/15 text-[#CBD5E1] hover:bg-[#222C3C] hover:text-white'
                }`}
              >
                {item.headline}
              </button>
            ))}
          </div>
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
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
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
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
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
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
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
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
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
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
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
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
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
      <PremiumPlanModal
        open={showPremiumModal}
        isPremium={isPremium}
        onClose={() => setShowPremiumModal(false)}
        onActivatePreview={() => setPremiumPlan(true)}
        onSwitchToFree={() => setPremiumPlan(false)}
      />
    </div>
  );
};
