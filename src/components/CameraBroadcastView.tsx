import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Camera,
  CameraOff,
  CircleDot,
  Download,
  Mic,
  MicOff,
  Radio,
  RotateCcw,
  Square,
  SwitchCamera,
  X,
} from 'lucide-react';
import type {
  BroadcastGraphicEvent,
  ExtraType,
  InningsSummary,
  Match,
  StreamSession,
  Team,
} from '../shared/types.ts';
import { ballLabel, getShortName } from '../shared/scoringEngine.ts';
import { DEFAULT_THUMBNAILS } from '../shared/seedData.ts';
import { BroadcastGraphicOverlay, BroadcastScorebug } from './BroadcastScorebug.tsx';

interface CameraBroadcastViewProps {
  match: Match;
  summary: InningsSummary;
  teamsById: Record<string, Team>;
  streamSession: StreamSession;
  activeGraphic: BroadcastGraphicEvent | null;
  onQuickBall: (runsOffBat: number, extraType?: ExtraType) => Promise<void>;
  onMarkHighlight: (thumbnailDataUrl?: string, durationSec?: number) => Promise<void>;
  onToggleLive: () => Promise<void>;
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

  // Subtle bottom contrast scrim
  const scrim = ctx.createLinearGradient(0, h - 180, 0, h);
  scrim.addColorStop(0, 'rgba(0,0,0,0)');
  scrim.addColorStop(1, 'rgba(0,0,0,0.68)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, h - 180, w, 180);

  // Top-left live/rec badge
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

  // Lower third scorebug container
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

  // Accent bar on score block
  ctx.fillStyle = battingTeam?.accentColor ?? '#16A34A';
  ctx.fillRect(bx + 1, by + 1, 8, bh - 2);

  // Team & Score
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 13px "DM Sans", sans-serif';
  ctx.fillText(`${battingTeam?.shortName ?? 'BAT'} v ${bowlingTeam?.shortName ?? 'BWL'}`, bx + 26, by + 26);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 42px "Barlow Condensed", sans-serif';
  ctx.fillText(`${summary.totalRuns}/${summary.wickets}`, bx + 26, by + 64);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillText(summary.oversDisplay, bx + 150, by + 60);

  // Batters
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.moveTo(bx + 260, by + 14);
  ctx.lineTo(bx + 260, by + 74);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 17px "DM Sans", sans-serif';
  ctx.fillText(
    striker ? `${getShortName(striker.name)}*` : '—',
    bx + 280,
    by + 36
  );
  ctx.textAlign = 'right';
  ctx.font = 'bold 17px "JetBrains Mono", monospace';
  ctx.fillText(
    striker ? `${striker.runs}(${striker.balls})` : '0(0)',
    bx + 540,
    by + 36
  );

  ctx.textAlign = 'left';
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 16px "DM Sans", sans-serif';
  ctx.fillText(
    nonStriker ? getShortName(nonStriker.name) : '—',
    bx + 280,
    by + 62
  );
  ctx.textAlign = 'right';
  ctx.font = '500 16px "JetBrains Mono", monospace';
  ctx.fillText(
    nonStriker ? `${nonStriker.runs}(${nonStriker.balls})` : '0(0)',
    bx + 540,
    by + 62
  );

  // Bowler & CRR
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

  // Over balls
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

  // Target / RR info
  if (session.overlay.showTicker) {
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    const info =
      summary.target !== undefined
        ? `TARGET ${summary.target} · NEED ${summary.requiredRuns} OFF ${summary.remainingBalls} · RRR ${summary.requiredRunRate?.toFixed(2)}`
        : `CRR ${summary.runRate.toFixed(2)} · P'SHIP ${summary.currentPartnership.runs} (${summary.currentPartnership.balls})`;
    ctx.fillText(info, bx + 830, by + 79);
  }

  // Slam Graphic baked into recorded video
  if (graphic) {
    const isWicket = graphic.accent === 'crimson';
    const isAmber = graphic.accent === 'amber';
    ctx.fillStyle = isWicket ? '#DC2626' : isAmber ? '#F59E0B' : '#16A34A';
    ctx.beginPath();
    ctx.roundRect(w / 2 - 200, h / 2 - 80, 400, 126, 20);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = isAmber ? '#0A0D12' : '#FFFFFF';
    ctx.font = 'bold 58px "Barlow Condensed", sans-serif';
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
  onQuickBall,
  onMarkHighlight,
  onToggleLive,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackImgRef = useRef<HTMLImageElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [micMuted, setMicMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [replayUrl, setReplayUrl] = useState<string | null>(null);
  const [slowMo, setSlowMo] = useState(false);
  const [lastClipUrl, setLastClipUrl] = useState<string | null>(null);

  // Refs for compositor loop so it always renders latest match state
  const stateRef = useRef({ match, summary, teamsById, streamSession, activeGraphic });
  stateRef.current = { match, summary, teamsById, streamSession, activeGraphic };

  // Preload fallback stadium image for canvas compositor when camera is off
  useEffect(() => {
    const img = new Image();
    img.src = DEFAULT_THUMBNAILS.ground;
    img.onload = () => {
      fallbackImgRef.current = img;
    };
  }, []);

  const stopCamera = useCallback(() => {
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
  }, []);

  /**
   * CAMERA & MICROPHONE PERMISSION ENTRY POINT:
   * Requests rear camera by default on mobile (`facingMode: 'environment'`) + audio.
   * Requires HTTPS (or localhost) and user gesture on iOS Safari.
   */
  const startCamera = useCallback(
    async (mode: 'environment' | 'user' = facingMode) => {
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera access is not available in this browser context. Using stadium broadcast canvas.');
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

        // Live audio level meter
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
            requestAnimationFrame(tick);
          };
          tick();
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Permission denied';
        setCameraError(`Could not open camera (${msg}). Allow camera permission in browser settings, or continue with the broadcast canvas.`);
      }
    },
    [facingMode, stopCamera]
  );

  // Flip front/back camera
  const flipCamera = async () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (cameraActive) {
      await startCamera(next);
    }
  };

  // Toggle mic mute
  const toggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
    }
  };

  // Compositor render loop (renders video or stadium backdrop + live TV scorebug)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const renderFrame = () => {
      const w = canvas.width;
      const h = canvas.height;
      const video = videoRef.current;
      if (video && video.readyState >= 2 && streamRef.current) {
        // Cover-fit video into 16:9 canvas
        const vr = video.videoWidth / Math.max(1, video.videoHeight);
        const cr = w / h;
        let dw = w;
        let dh = h;
        let dx = 0;
        let dy = 0;
        if (vr > cr) {
          dw = h * vr;
          dx = (w - dw) / 2;
        } else {
          dh = w / vr;
          dy = (h - dh) / 2;
        }
        ctx.drawImage(video, dx, dy, dw, dh);
      } else if (fallbackImgRef.current) {
        ctx.drawImage(fallbackImgRef.current, 0, 0, w, h);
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
      rafRef.current = requestAnimationFrame(renderFrame);
    };

    rafRef.current = requestAnimationFrame(renderFrame);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      stopCamera();
    };
  }, [stopCamera]);

  // Recording timer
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
    // Mix microphone audio into the recorded WebM if camera mic is active
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((track) => {
        canvasStream.addTrack(track);
      });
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
        if (evt.data && evt.data.size > 0) {
          recordedChunksRef.current.push(evt.data);
        }
      };
      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        setLastClipUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
      };
      recorder.start(1000); // 1s buffer chunks for rolling instant replay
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
      // Take last ~10 seconds of chunks from rolling buffer
      const tail = recordedChunksRef.current.slice(-10);
      const blob = new Blob(tail, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      setReplayUrl(url);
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

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  return (
    <div className="space-y-4">
      {/* Hidden native video feed source */}
      <video ref={videoRef} playsInline muted className="hidden" />

      {/* Main Broadcast Viewport (Composited Canvas + Crisp DOM Overlay preview) */}
      <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-[#0A0D12] border border-white/15 shadow-2xl">
        <canvas ref={canvasRef} width={1280} height={720} className="w-full h-full object-cover block" />

        {/* Live Status Top Strip */}
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-20 pointer-events-none">
          <div className="flex items-center gap-2 pointer-events-auto">
            {streamSession.isLive && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-2.5 py-1 text-xs font-bold text-white shadow">
                <span className="w-2 h-2 rounded-full bg-white animate-live-pulse" />
                LIVE
              </span>
            )}
            {isRecording && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-black/75 border border-white/15 px-2.5 py-1 text-xs font-mono-num font-bold text-[#F87171]">
                <CircleDot className="w-3.5 h-3.5" />
                REC {formatTimer(recordSeconds)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 pointer-events-auto">
            <span className="rounded-lg bg-black/65 border border-white/10 px-2.5 py-1 text-[11px] font-medium text-[#CBD5E1]">
              {cameraActive ? `Camera (${facingMode === 'environment' ? 'Back' : 'Front'})` : 'Broadcast Preview'}
            </span>
          </div>
        </div>

        {/* Animated DOM Graphic Overlay for extra crisp preview */}
        <BroadcastGraphicOverlay graphic={activeGraphic} />

        {/* Fallback DOM scorebug when camera overlay preview needed on narrow phones */}
        <div className="hidden">
          <BroadcastScorebug
            match={match}
            summary={summary}
            teamsById={teamsById}
            overlay={streamSession.overlay}
            compact
          />
        </div>
      </div>

      {cameraError && (
        <div className="rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 px-4 py-2.5 text-xs text-[#FDE68A]">
          {cameraError}
        </div>
      )}

      {/* Primary Camera & Broadcast Controls */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <button
          type="button"
          onClick={() => (cameraActive ? stopCamera() : startCamera())}
          className={`flex items-center justify-center gap-2 rounded-xl py-3 px-3 text-xs font-bold border transition-colors cursor-pointer min-h-[48px] ${
            cameraActive
              ? 'bg-[#19212E] border-white/15 text-white hover:bg-[#222C3C]'
              : 'bg-[#16A34A] border-[#22C55E]/40 text-white hover:bg-[#15803D]'
          }`}
        >
          {cameraActive ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
          <span>{cameraActive ? 'Stop Camera' : 'Start Camera'}</span>
        </button>

        <button
          type="button"
          onClick={flipCamera}
          className="flex items-center justify-center gap-2 rounded-xl py-3 px-3 text-xs font-semibold bg-[#121720] border border-white/10 text-[#CBD5E1] hover:bg-[#19212E] hover:text-white cursor-pointer min-h-[48px]"
        >
          <SwitchCamera className="w-4 h-4" />
          <span>Flip</span>
        </button>

        <button
          type="button"
          onClick={toggleMic}
          className="flex items-center justify-center gap-2 rounded-xl py-3 px-3 text-xs font-semibold bg-[#121720] border border-white/10 text-[#CBD5E1] hover:bg-[#19212E] hover:text-white cursor-pointer min-h-[48px]"
        >
          {micMuted ? <MicOff className="w-4 h-4 text-[#F87171]" /> : <Mic className="w-4 h-4 text-[#4ADE80]" />}
          <span>{micMuted ? 'Muted' : 'Mic On'}</span>
        </button>

        <button
          type="button"
          onClick={() => (isRecording ? stopRecording() : startRecording())}
          className={`flex items-center justify-center gap-2 rounded-xl py-3 px-3 text-xs font-bold border cursor-pointer min-h-[48px] ${
            isRecording
              ? 'bg-[#DC2626] border-[#F87171]/50 text-white'
              : 'bg-[#121720] border-white/10 text-white hover:bg-[#19212E]'
          }`}
        >
          {isRecording ? <Square className="w-4 h-4" /> : <CircleDot className="w-4 h-4 text-[#F87171]" />}
          <span>{isRecording ? 'Stop Rec' : 'Record'}</span>
        </button>

        <button
          type="button"
          onClick={openInstantReplay}
          className="flex items-center justify-center gap-2 rounded-xl py-3 px-3 text-xs font-semibold bg-[#121720] border border-white/10 text-[#FDE68A] hover:bg-[#19212E] cursor-pointer min-h-[48px]"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Replay</span>
        </button>

        <button
          type="button"
          onClick={onToggleLive}
          className={`flex items-center justify-center gap-2 rounded-xl py-3 px-3 text-xs font-bold border cursor-pointer min-h-[48px] ${
            streamSession.isLive
              ? 'bg-[#DC2626] border-[#F87171]/60 text-white'
              : 'bg-[#F59E0B] border-[#FDE68A]/50 text-[#0A0D12]'
          }`}
        >
          <Radio className="w-4 h-4" />
          <span>{streamSession.isLive ? 'End Live' : 'Go Live'}</span>
        </button>
      </div>

      {/* Audio Level Bar + Quick On-Screen Scoring Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div className="lg:col-span-4 rounded-2xl bg-[#121720] border border-white/10 p-3.5 flex items-center gap-3">
          <span className="text-xs font-semibold text-[#8E9AAF] shrink-0">Audio</span>
          <div className="flex-1 h-2.5 rounded-full bg-[#19212E] overflow-hidden">
            <div
              className={`h-full transition-all duration-100 ${micMuted ? 'bg-[#475569]' : micLevel > 78 ? 'bg-[#EF4444]' : 'bg-[#22C55E]'}`}
              style={{ width: `${micMuted ? 0 : micLevel}%` }}
            />
          </div>
          <span className="text-xs font-mono-num text-[#CBD5E1] w-9 text-right">
            {micMuted ? 'OFF' : `${micLevel}%`}
          </span>
        </div>

        {/* One-tap quick score + highlight while filming */}
        <div className="lg:col-span-8 flex items-center gap-2 overflow-x-auto pb-0.5">
          {[0, 1, 2, 4, 6].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => onQuickBall(r)}
              className={`min-w-[52px] h-12 rounded-xl font-display text-2xl font-bold font-mono-num border cursor-pointer shrink-0 transition-transform active:scale-95 ${
                r === 4
                  ? 'bg-[#14532D] border-[#22C55E]/40 text-white'
                  : r === 6
                    ? 'bg-[#B45309] border-[#FBBF24]/50 text-white'
                    : 'bg-[#19212E] border-white/10 text-white'
              }`}
            >
              {r}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onQuickBall(0, 'WD')}
            className="min-w-[52px] h-12 rounded-xl bg-[#19212E] border border-white/10 text-[#FDE68A] text-xs font-bold cursor-pointer shrink-0"
          >
            WD
          </button>
          <button
            type="button"
            onClick={handleCaptureHighlight}
            className="px-4 h-12 rounded-xl bg-[#19212E] border border-[#F59E0B]/40 text-[#FBBF24] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Bookmark className="w-4 h-4" />
            <span>Mark Clip</span>
          </button>
          {lastClipUrl && (
            <a
              href={lastClipUrl}
              download={`criclive-${match.id}.webm`}
              className="px-4 h-12 rounded-xl bg-[#16A34A] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>Save Video</span>
            </a>
          )}
        </div>
      </div>

      {/* Instant Replay Modal */}
      {replayUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-[#121720] border border-white/15 overflow-hidden shadow-2xl">
            <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-display text-xl font-bold text-[#FBBF24]">INSTANT REPLAY</span>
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
                  Tap <strong>Record</strong> while filming to build your rolling instant replay buffer.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setReplayUrl(null);
                    startRecording();
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#DC2626] text-white text-sm font-bold cursor-pointer"
                >
                  Start Recording Buffer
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
                    {slowMo ? '0.5× Slow Motion ON' : '1× Normal Speed'}
                  </button>
                  <a
                    href={replayUrl}
                    download={`criclive-replay-${Date.now()}.webm`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-bold"
                  >
                    <Download className="w-4 h-4" />
                    Download Clip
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
