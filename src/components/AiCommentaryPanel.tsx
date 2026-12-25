import React from 'react';
import {
  AudioLines,
  Loader2,
  Mic,
  Play,
  Radio,
  SkipForward,
  Trash2,
  User,
  Users,
  Volume2,
} from 'lucide-react';
import type {
  CommentaryEngine,
  CommentaryHistoryItem,
  CommentaryLanguage,
  CommentaryStyle,
} from '../hooks/useAiCommentary.ts';

interface AiCommentaryPanelProps {
  enabled: boolean;
  onToggleEnabled: (next: boolean) => void;
  engine: CommentaryEngine;
  onChangeEngine: (engine: CommentaryEngine) => void;
  language: CommentaryLanguage;
  onChangeLanguage: (lang: CommentaryLanguage) => void;
  style: CommentaryStyle;
  onChangeStyle: (style: CommentaryStyle) => void;
  volume: number;
  onChangeVolume: (vol: number) => void;
  pendingNote: string;
  onChangePendingNote: (note: string) => void;
  generating: boolean;
  speaking: boolean;
  queuedCount: number;
  error: string | null;
  history: CommentaryHistoryItem[];
  onSpeakNow: () => void;
  onReplay: (item: CommentaryHistoryItem) => void;
  onSkip: () => void;
  onClearQueue: () => void;
}

export const AiCommentaryPanel: React.FC<AiCommentaryPanelProps> = ({
  enabled,
  onToggleEnabled,
  engine,
  onChangeEngine,
  language,
  onChangeLanguage,
  style,
  onChangeStyle,
  volume,
  onChangeVolume,
  pendingNote,
  onChangePendingNote,
  generating,
  speaking,
  queuedCount,
  error,
  history,
  onSpeakNow,
  onReplay,
  onSkip,
  onClearQueue,
}) => {
  const latest = history[0] ?? null;

  return (
    <div className="studio-card rounded-2xl p-4 space-y-3.5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#16A34A]/15 border border-[#22C55E]/30 flex items-center justify-center text-[#4ADE80] shrink-0">
            {engine === 'free' ? (
              <AudioLines className="w-4 h-4" />
            ) : (
              <Radio className="w-4 h-4 text-[#F5B742]" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold tracking-tight text-white leading-tight">
                Live Commentary Desk
              </h3>
              {(generating || speaking || queuedCount > 0) && (
                <span className="text-[11px] font-semibold text-[#4ADE80] inline-flex items-center gap-1">
                  {generating ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Volume2 className="w-3 h-3" />
                  )}
                  {speaking
                    ? 'On air'
                    : generating
                      ? 'Preparing'
                      : `${queuedCount} queued`}
                  {queuedCount > 0 && (speaking || generating) ? ` · +${queuedCount}` : ''}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#8E9AAF] truncate">
              {engine === 'free'
                ? 'Instant Voice · Unlimited · Works offline'
                : engine === 'ai_text_free_voice'
                  ? 'Smart Script · Dynamic match call with instant voice'
                  : 'Studio Voice · Dual broadcast commentary audio'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onToggleEnabled(!enabled)}
          className={`px-3.5 py-2 rounded-lg text-xs font-extrabold cursor-pointer shrink-0 min-h-[38px] btn-3d btn-3d-sm ${
            enabled
              ? 'btn-3d-green'
              : 'btn-3d-slate'
          }`}
        >
          {enabled ? 'Auto ON' : 'Auto OFF'}
        </button>
      </div>

      {/* Commentary Voice Selector */}
      <div className="studio-inset grid grid-cols-3 gap-1.5 p-1.5 rounded-xl">
        {(
          [
            ['free', 'Instant Voice'],
            ['ai_text_free_voice', 'Smart Script'],
            ['studio_tts', 'Studio Voice'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => onChangeEngine(key)}
            className={`py-2 px-1.5 rounded-lg text-[11px] font-bold cursor-pointer truncate min-h-[36px] btn-3d btn-3d-sm ${
              engine === key
                ? key === 'free'
                  ? 'btn-3d-green'
                  : 'btn-3d-gold'
                : 'btn-3d-dark'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Controls: Language + Commentator Style + Volume */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-xl bg-[#0A0D12] border border-white/10">
          {(
            [
              ['hindi', 'हिंदी'],
              ['hinglish', 'Hinglish'],
              ['english', 'English'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => onChangeLanguage(key)}
              className={`py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer btn-3d btn-3d-sm ${
                language === key
                  ? 'btn-3d-gold'
                  : 'btn-3d-dark'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-xl bg-[#0A0D12] border border-white/10">
          <button
            type="button"
            onClick={() => onChangeStyle('single')}
            className={`py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer btn-3d btn-3d-sm ${
              style === 'single'
                ? 'btn-3d-blue'
                : 'btn-3d-dark'
            }`}
          >
            <User className="w-3 h-3" />
            <span>1 Voice</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeStyle('duo')}
            className={`py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer btn-3d btn-3d-sm ${
              style === 'duo'
                ? 'btn-3d-blue'
                : 'btn-3d-dark'
            }`}
          >
            <Users className="w-3 h-3" />
            <span>2 TV Voices</span>
          </button>
        </div>

        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#0A0D12] border border-white/10">
          <Volume2 className="w-3.5 h-3.5 text-[#FDE68A] shrink-0" />
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => onChangeVolume(Number(e.target.value))}
            className="flex-1 accent-[#F5B742]"
          />
          <button
            type="button"
            onClick={onSkip}
            title="Skip current audio"
            className="p-1 rounded-md text-[#CBD5E1] hover:bg-white/10 cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClearQueue}
            title="Clear commentary queue"
            className="p-1 rounded-md text-[#94A3B8] hover:text-[#F87171] hover:bg-white/10 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Optional Short Note + Speak Match Update Now */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSpeakNow();
        }}
        className="flex flex-col sm:flex-row gap-2"
      >
        <input
          type="text"
          value={pendingNote}
          onChange={(e) => onChangePendingNote(e.target.value)}
          placeholder='Short note (e.g. "mid-off ke upar lamba chhakka" ya "badiya catch")...'
          className="flex-1 rounded-xl bg-[#0A0D12] border border-white/12 px-3 py-2 text-xs text-white placeholder-[#64748B]"
        />
        <button
          type="submit"
          disabled={generating}
          className="px-4 py-2.5 rounded-xl btn-3d btn-3d-sm btn-3d-gold text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 min-h-[40px]"
        >
          {generating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Mic className="w-3.5 h-3.5" />
          )}
          <span>{pendingNote.trim() ? 'Speak Note' : 'Call Match Update'}</span>
        </button>
      </form>

      {error && (
        <div className="rounded-xl bg-[#DC2626]/15 border border-[#EF4444]/40 px-3 py-2 text-[11px] font-semibold text-[#FCA5A5]">
          {error}
        </div>
      )}

      {/* Latest Live Transcript */}
      {latest && (
        <div className="rounded-xl bg-[#0A0D12] border border-white/10 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-[#94A3B8]">
            <span className="truncate text-[#FDE68A]">{latest.eventLabel}</span>
            <div className="flex items-center gap-2 shrink-0">
              <span>{latest.timestamp}</span>
              <button
                type="button"
                onClick={() => onReplay(latest)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#19212E] text-white hover:bg-[#222C3C] cursor-pointer"
              >
                <Play className="w-2.5 h-2.5" />
                <span>Replay</span>
              </button>
            </div>
          </div>
          <div className="space-y-1 text-xs leading-relaxed">
            {latest.lines.map((line, i) => (
              <div key={i} className="text-[#F1F5F9]">
                {latest.style === 'duo' && (
                  <span
                    className={`font-black mr-1.5 ${
                      i === 0 ? 'text-[#FDE68A]' : 'text-[#38BDF8]'
                    }`}
                  >
                    {line.speaker}:
                  </span>
                )}
                <span>{line.text}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Compact Recent History (Replay any previous ball) */}
      {history.length > 1 && (
        <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
          {history.slice(1, 5).map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-2 rounded-lg bg-[#0A0D12]/60 border border-white/5 px-2.5 py-1.5 text-[11px]"
            >
              <div className="min-w-0">
                <span className="font-bold text-[#FDE68A] mr-1.5">{item.eventLabel}</span>
                <span className="text-[#CBD5E1] line-clamp-1">{item.text}</span>
              </div>
              <button
                type="button"
                onClick={() => onReplay(item)}
                className="p-1 rounded bg-[#19212E] text-[#CBD5E1] hover:text-white cursor-pointer shrink-0"
                title="Replay"
              >
                <Play className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
