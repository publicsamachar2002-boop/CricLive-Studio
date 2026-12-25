// Lightweight Web Audio API broadcast chime cues (zero external files required)
let sharedAudioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'triangle',
  volume = 0.14
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + startOffset + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.04);
}

export function playBroadcastCue(
  kind: 'SIX' | 'FOUR' | 'WICKET' | 'HAT_TRICK' | 'FIFTY' | 'CENTURY' | 'MILESTONE' | 'OTHER'
): void {
  const ctx = getCtx();
  if (!ctx) return;

  if (kind === 'SIX') {
    playTone(ctx, 523.25, 0, 0.18, 'triangle', 0.16);
    playTone(ctx, 659.25, 0.11, 0.2, 'triangle', 0.16);
    playTone(ctx, 783.99, 0.22, 0.26, 'triangle', 0.18);
    playTone(ctx, 1046.5, 0.34, 0.5, 'sine', 0.2);
  } else if (kind === 'FOUR') {
    playTone(ctx, 440, 0, 0.15, 'triangle', 0.13);
    playTone(ctx, 554.37, 0.1, 0.25, 'triangle', 0.15);
  } else if (kind === 'WICKET' || kind === 'HAT_TRICK') {
    playTone(ctx, 220, 0, 0.22, 'sawtooth', 0.1);
    playTone(ctx, 164.81, 0.14, 0.36, 'sawtooth', 0.11);
    if (kind === 'HAT_TRICK') {
      playTone(ctx, 130.81, 0.32, 0.5, 'sawtooth', 0.12);
    }
  } else if (kind === 'FIFTY' || kind === 'CENTURY' || kind === 'MILESTONE') {
    playTone(ctx, 392, 0, 0.15, 'triangle', 0.14);
    playTone(ctx, 523.25, 0.12, 0.15, 'triangle', 0.14);
    playTone(ctx, 659.25, 0.24, 0.18, 'triangle', 0.15);
    playTone(ctx, 783.99, 0.36, 0.42, 'sine', 0.18);
  } else {
    playTone(ctx, 587.33, 0, 0.12, 'sine', 0.08);
  }
}
