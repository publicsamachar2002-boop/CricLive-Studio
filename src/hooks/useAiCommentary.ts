import { useCallback, useEffect, useRef, useState } from 'react';
import {
  cancelBrowserSpeech,
  generateInstantCommentary,
  speakLinesWithBrowserVoice,
} from '../shared/localCommentary.ts';

export type CommentaryLanguage = 'hindi' | 'hinglish' | 'english';
export type CommentaryStyle = 'single' | 'duo';
export type CommentaryEngine = 'free' | 'ai_text_free_voice' | 'studio_tts';

export interface CommentaryLine {
  speaker: string;
  text: string;
}

export interface CommentaryContextPayload {
  matchTitle?: string;
  format?: string;
  battingTeam?: string;
  bowlingTeam?: string;
  score?: string;
  overs?: string;
  runRate?: string;
  target?: number;
  requiredRuns?: number;
  remainingBalls?: number;
  requiredRunRate?: string;
  partnership?: string;
  striker?: string;
  nonStriker?: string;
  bowler?: string;
  isBigMoment?: boolean;
  recentBalls?: string;
}

export interface CommentaryHistoryItem {
  id: string;
  eventLabel: string;
  lines: CommentaryLine[];
  text: string;
  audioBase64: string | null;
  language: CommentaryLanguage;
  style: CommentaryStyle;
  engine: CommentaryEngine;
  timestamp: string;
}

interface Prefs {
  enabled: boolean;
  language: CommentaryLanguage;
  style: CommentaryStyle;
  engine: CommentaryEngine;
  volume: number;
}

const PREFS_KEY = 'breaking24_ai_comm_prefs_v3';

function loadPrefs(): Prefs {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Prefs>;
      return {
        enabled: p.enabled !== undefined ? Boolean(p.enabled) : true,
        language:
          p.language === 'hindi' || p.language === 'english' ? p.language : 'hinglish',
        style: p.style === 'single' ? 'single' : 'duo',
        engine:
          p.engine === 'ai_text_free_voice' || p.engine === 'studio_tts'
            ? p.engine
            : 'free',
        volume: typeof p.volume === 'number' ? Math.max(0, Math.min(1, p.volume)) : 0.95,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    enabled: true,
    language: 'hinglish',
    style: 'duo',
    engine: 'free', // 100% Free Unlimited device voice by default — zero quota limit!
    volume: 0.95,
  };
}

function savePrefs(prefs: Prefs) {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

interface QueuedRequest {
  id: string;
  eventSummary: string;
  note?: string;
  context: CommentaryContextPayload;
}

interface AudioQueueItem {
  id: string;
  audioBase64: string | null;
  lines: CommentaryLine[];
  language: CommentaryLanguage;
}

export function useAiCommentary() {
  const initial = loadPrefs();
  const [enabled, setEnabledState] = useState(initial.enabled);
  const [language, setLanguageState] = useState<CommentaryLanguage>(initial.language);
  const [style, setStyleState] = useState<CommentaryStyle>(initial.style);
  const [engine, setEngineState] = useState<CommentaryEngine>(initial.engine);
  const [volume, setVolumeState] = useState(initial.volume);
  const [pendingNote, setPendingNote] = useState('');

  const [generating, setGenerating] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<CommentaryHistoryItem[]>([]);

  const genQueueRef = useRef<QueuedRequest[]>([]);
  const genRunningRef = useRef(false);
  const audioQueueRef = useRef<AudioQueueItem[]>([]);
  const audioPlayingRef = useRef(false);
  const activeAudioElRef = useRef<HTMLAudioElement | null>(null);
  const unlockCtxRef = useRef<AudioContext | null>(null);
  const prefsRef = useRef<Prefs>(initial);

  prefsRef.current = { enabled, language, style, engine, volume };

  const unlockAudio = useCallback(() => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        if (!unlockCtxRef.current || unlockCtxRef.current.state === 'closed') {
          unlockCtxRef.current = new AudioCtx();
        }
        if (unlockCtxRef.current.state === 'suspended') {
          void unlockCtxRef.current.resume().catch(() => {});
        }
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.getVoices();
      }
    } catch {
      // ignore
    }
  }, []);

  const syncQueueBadge = () => {
    setQueuedCount(genQueueRef.current.length + audioQueueRef.current.length);
  };

  const setEnabled = useCallback(
    (next: boolean) => {
      setEnabledState(next);
      savePrefs({ ...prefsRef.current, enabled: next });
      if (next) unlockAudio();
      else setError(null);
    },
    [unlockAudio]
  );

  const setLanguage = useCallback((next: CommentaryLanguage) => {
    setLanguageState(next);
    savePrefs({ ...prefsRef.current, language: next });
  }, []);

  const setStyle = useCallback((next: CommentaryStyle) => {
    setStyleState(next);
    savePrefs({ ...prefsRef.current, style: next });
  }, []);

  const setEngine = useCallback((next: CommentaryEngine) => {
    setEngineState(next);
    savePrefs({ ...prefsRef.current, engine: next });
    setError(null);
  }, []);

  const setVolume = useCallback((next: number) => {
    const clamped = Math.max(0, Math.min(1, next));
    setVolumeState(clamped);
    savePrefs({ ...prefsRef.current, volume: clamped });
    if (activeAudioElRef.current) {
      activeAudioElRef.current.volume = clamped;
    }
  }, []);

  const playNextAudio = useCallback(() => {
    if (audioPlayingRef.current) return;
    const next = audioQueueRef.current.shift();
    syncQueueBadge();
    if (!next) {
      setSpeaking(false);
      return;
    }
    audioPlayingRef.current = true;
    setSpeaking(true);

    const finish = () => {
      activeAudioElRef.current = null;
      audioPlayingRef.current = false;
      playNextAudio();
    };

    if (next.audioBase64) {
      try {
        const audio = new Audio(`data:audio/wav;base64,${next.audioBase64}`);
        audio.volume = prefsRef.current.volume;
        activeAudioElRef.current = audio;
        audio.onended = finish;
        audio.onerror = finish;
        audio.play().catch(finish);
      } catch {
        finish();
      }
      return;
    }

    // Free Unlimited Device Voice (zero API quota, instant playback!)
    speakLinesWithBrowserVoice(next.lines, {
      language: next.language,
      volume: prefsRef.current.volume,
      onDone: finish,
    });
  }, []);

  const processNextGeneration = useCallback(async () => {
    if (genRunningRef.current) return;
    const req = genQueueRef.current.shift();
    syncQueueBadge();
    if (!req) {
      setGenerating(false);
      return;
    }

    const activeEngine = prefsRef.current.engine;
    const activeLang = prefsRef.current.language;
    const activeStyle = prefsRef.current.style;

    // 1. FREE UNLIMITED MODE — 0 API calls, 0 limits, instant voice!
    if (activeEngine === 'free') {
      const lines = generateInstantCommentary(
        req.eventSummary,
        req.context,
        activeLang,
        activeStyle,
        req.note
      );
      const item: CommentaryHistoryItem = {
        id: req.id,
        eventLabel: req.eventSummary,
        lines,
        text: lines.map((l) => (activeStyle === 'duo' ? `${l.speaker}: ${l.text}` : l.text)).join(' '),
        audioBase64: null,
        language: activeLang,
        style: activeStyle,
        engine: 'free',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      };
      setError(null);
      setHistory((prev) => [item, ...prev].slice(0, 8));
      audioQueueRef.current.push({
        id: item.id,
        audioBase64: null,
        lines,
        language: activeLang,
      });
      syncQueueBadge();
      playNextAudio();
      void processNextGeneration();
      return;
    }

    // 2. AI TEXT + FREE VOICE OR 3. STUDIO AI VOICE (Gemini)
    genRunningRef.current = true;
    setGenerating(true);
    setError(null);

    const controller = new AbortController();
    const timeoutMs = activeEngine === 'studio_tts' ? 18_000 : 12_000;
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch('/api/ai/commentary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          language: activeLang,
          style: activeStyle,
          skipTts: activeEngine === 'ai_text_free_voice',
          eventSummary: req.eventSummary,
          note: req.note,
          context: req.context,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        lines?: CommentaryLine[];
        text?: string;
        audioBase64?: string | null;
        audioError?: string | null;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || 'Could not prepare commentary.');
      }
      const lines =
        data.lines && data.lines.length > 0
          ? data.lines
          : generateInstantCommentary(req.eventSummary, req.context, activeLang, activeStyle, req.note);
      const item: CommentaryHistoryItem = {
        id: req.id,
        eventLabel: req.eventSummary,
        lines,
        text: data.text ?? lines.map((l) => (activeStyle === 'duo' ? `${l.speaker}: ${l.text}` : l.text)).join(' '),
        audioBase64: activeEngine === 'studio_tts' ? (data.audioBase64 ?? null) : null,
        language: activeLang,
        style: activeStyle,
        engine: activeEngine,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      };
      setHistory((prev) => [item, ...prev].slice(0, 8));
      if (data.audioError && activeEngine === 'studio_tts') {
        setError('Studio voice busy — playing Instant Voice instead.');
      }
      // Always speak (uses WAV audio if available, otherwise seamless Free Unlimited device voice!)
      audioQueueRef.current.push({
        id: item.id,
        audioBase64: activeEngine === 'studio_tts' ? (data.audioBase64 ?? null) : null,
        lines,
        language: activeLang,
      });
      syncQueueBadge();
      playNextAudio();
    } catch {
      // Seamless zero-delay fallback to Free Unlimited commentary so live match audio never stops
      const fallbackLines = generateInstantCommentary(
        req.eventSummary,
        req.context,
        activeLang,
        activeStyle,
        req.note
      );
      const fallbackItem: CommentaryHistoryItem = {
        id: req.id,
        eventLabel: req.eventSummary,
        lines: fallbackLines,
        text: fallbackLines.map((l) => (activeStyle === 'duo' ? `${l.speaker}: ${l.text}` : l.text)).join(' '),
        audioBase64: null,
        language: activeLang,
        style: activeStyle,
        engine: 'free',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      };
      setError('Connection slow — switched automatically to Instant Voice.');
      setHistory((prev) => [fallbackItem, ...prev].slice(0, 8));
      audioQueueRef.current.push({
        id: fallbackItem.id,
        audioBase64: null,
        lines: fallbackLines,
        language: activeLang,
      });
      syncQueueBadge();
      playNextAudio();
    } finally {
      window.clearTimeout(timeoutId);
      genRunningRef.current = false;
      void processNextGeneration();
    }
  }, [playNextAudio]);

  const enqueueCommentary = useCallback(
    (
      eventSummary: string,
      context: CommentaryContextPayload,
      options?: { note?: string; force?: boolean }
    ) => {
      if (!options?.force && !prefsRef.current.enabled) return;
      unlockAudio();
      const finalNote = options?.note !== undefined ? options.note : pendingNote.trim();
      if (finalNote && options?.note === undefined) {
        setPendingNote('');
      }
      genQueueRef.current.push({
        id: `aic-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        eventSummary,
        note: finalNote || undefined,
        context,
      });
      syncQueueBadge();
      void processNextGeneration();
    },
    [pendingNote, processNextGeneration, unlockAudio]
  );

  const replayItem = useCallback(
    (item: CommentaryHistoryItem) => {
      unlockAudio();
      audioQueueRef.current.push({
        id: `${item.id}-re`,
        audioBase64: item.audioBase64,
        lines: item.lines,
        language: item.language,
      });
      syncQueueBadge();
      playNextAudio();
    },
    [playNextAudio, unlockAudio]
  );

  const skipCurrent = useCallback(() => {
    if (activeAudioElRef.current) {
      activeAudioElRef.current.pause();
      activeAudioElRef.current = null;
    }
    cancelBrowserSpeech();
    audioPlayingRef.current = false;
    playNextAudio();
  }, [playNextAudio]);

  const clearQueue = useCallback(() => {
    genQueueRef.current = [];
    audioQueueRef.current = [];
    if (activeAudioElRef.current) {
      activeAudioElRef.current.pause();
      activeAudioElRef.current = null;
    }
    cancelBrowserSpeech();
    audioPlayingRef.current = false;
    setSpeaking(false);
    setQueuedCount(0);
  }, []);

  useEffect(() => {
    return () => {
      if (activeAudioElRef.current) {
        activeAudioElRef.current.pause();
        activeAudioElRef.current = null;
      }
      cancelBrowserSpeech();
      if (unlockCtxRef.current) {
        unlockCtxRef.current.close().catch(() => {});
        unlockCtxRef.current = null;
      }
    };
  }, []);

  return {
    enabled,
    setEnabled,
    language,
    setLanguage,
    style,
    setStyle,
    engine,
    setEngine,
    volume,
    setVolume,
    pendingNote,
    setPendingNote,
    generating,
    speaking,
    queuedCount,
    error,
    history,
    unlockAudio,
    enqueueCommentary,
    replayItem,
    skipCurrent,
    clearQueue,
  };
}
