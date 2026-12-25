import React, { useRef } from 'react';
import {
  Eye,
  Image as ImageIcon,
  Mic,
  MicOff,
  Music,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Trash2,
  Upload,
  UserCheck,
  Volume2,
  Waves,
} from 'lucide-react';
import type { BroadcastMediaAssets, MediaSlotKey } from '../shared/broadcastMedia.ts';

export interface AudioDeviceOption {
  deviceId: string;
  label: string;
}

interface AudioAndMediaStudioProps {
  lang: 'en' | 'hi' | 'both';
  compact?: boolean;
  // Microphone / External Mic
  micDevices: AudioDeviceOption[];
  selectedMicId: string;
  onSelectMic: (deviceId: string) => void;
  onRefreshMics: () => void;
  micMuted: boolean;
  onToggleMic: () => void;
  micGain: number;
  onChangeMicGain: (gain: number) => void;
  micLevel: number;
  // Background Audio
  bgTrackName: string | null;
  bgPlaying: boolean;
  bgLoop: boolean;
  bgVolume: number;
  onUploadBgAudio: (file: File) => void;
  onToggleBgPlay: () => void;
  onToggleBgLoop: () => void;
  onChangeBgVolume: (vol: number) => void;
  onClearBgAudio: () => void;
  // Stadium Crowd Ambience
  crowdEnabled: boolean;
  crowdVolume: number;
  onToggleCrowd: () => void;
  onChangeCrowdVolume: (vol: number) => void;
  // Custom Event & Bowler Images
  mediaAssets: BroadcastMediaAssets;
  currentBowlerId?: string;
  currentBowlerName?: string;
  mediaError: string | null;
  onUploadMediaSlot: (slot: MediaSlotKey, file: File) => void;
  onRemoveMediaSlot: (slot: MediaSlotKey) => void;
  onUploadBowlerPhoto: (bowlerId: string, file: File) => void;
  onRemoveBowlerPhoto: (bowlerId: string) => void;
  onPreviewSlot: (slot: MediaSlotKey) => void;
  onShowBowlerCard: () => void;
}

function t(en: string, hi: string, lang: 'en' | 'hi' | 'both'): string {
  if (lang === 'en') return en;
  if (lang === 'hi') return hi;
  return `${en} · ${hi}`;
}

const SLOT_DEFS: Array<{
  key: MediaSlotKey;
  en: string;
  hi: string;
  accent: string;
}> = [
  { key: 'sixImage', en: 'SIX', hi: 'छक्का', accent: 'border-amber-400/50 text-[#FDE68A]' },
  { key: 'fourImage', en: 'FOUR', hi: 'चौका', accent: 'border-emerald-400/50 text-[#86EFAC]' },
  { key: 'catchOutImage', en: 'Catch Out', hi: 'कैच आउट', accent: 'border-red-400/50 text-[#FCA5A5]' },
  { key: 'lbwImage', en: 'LBW Out', hi: 'LBW', accent: 'border-rose-400/50 text-[#FDA4AF]' },
  { key: 'wicketImage', en: 'Wicket', hi: 'विकेट', accent: 'border-red-500/50 text-[#FCA5A5]' },
  { key: 'bowlerIntroImage', en: 'Bowler Card', hi: 'बॉलर एंट्री', accent: 'border-sky-400/50 text-[#BAE6FD]' },
];

export const AudioAndMediaStudio: React.FC<AudioAndMediaStudioProps> = ({
  lang,
  compact = false,
  micDevices,
  selectedMicId,
  onSelectMic,
  onRefreshMics,
  micMuted,
  onToggleMic,
  micGain,
  onChangeMicGain,
  micLevel,
  bgTrackName,
  bgPlaying,
  bgLoop,
  bgVolume,
  onUploadBgAudio,
  onToggleBgPlay,
  onToggleBgLoop,
  onChangeBgVolume,
  onClearBgAudio,
  crowdEnabled,
  crowdVolume,
  onToggleCrowd,
  onChangeCrowdVolume,
  mediaAssets,
  currentBowlerId,
  currentBowlerName,
  mediaError,
  onUploadMediaSlot,
  onRemoveMediaSlot,
  onUploadBowlerPhoto,
  onRemoveBowlerPhoto,
  onPreviewSlot,
  onShowBowlerCard,
}) => {
  const bgFileRef = useRef<HTMLInputElement | null>(null);
  const bowlerPhotoRef = useRef<HTMLInputElement | null>(null);
  const slotInputRefs = useRef<Partial<Record<MediaSlotKey, HTMLInputElement | null>>>({});

  const currentBowlerPhoto = currentBowlerId ? mediaAssets.bowlerPhotos?.[currentBowlerId] : undefined;

  return (
    <div className={compact ? 'space-y-3' : 'grid grid-cols-1 lg:grid-cols-2 gap-3'}>
      {/* LEFT CARD: External Mic + Background Audio Mixer */}
      <div className="rounded-2xl bg-[#121720] border border-white/10 p-3.5 space-y-3.5">
        {/* 1. Microphone / Collar / Bluetooth Mic */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-white">
              <Mic className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
              <span>{t('Live Mic / External Mic', 'माइक / कॉलर माइक', lang)}</span>
            </div>
            <button
              type="button"
              onClick={onRefreshMics}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#19212E] border border-white/10 text-[10px] font-bold text-[#CBD5E1] hover:text-white cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>{t('Refresh', 'रिफ्रेश', lang)}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedMicId}
              onChange={(e) => onSelectMic(e.target.value)}
              className="flex-1 min-w-0 rounded-xl bg-[#0A0D12] border border-white/12 px-2.5 py-2 text-xs text-white"
            >
              <option value="">{t('Default Phone / System Mic', 'डिफ़ॉल्ट माइक', lang)}</option>
              {micDevices.map((d, idx) => (
                <option key={d.deviceId || idx} value={d.deviceId}>
                  {d.label || `Mic ${idx + 1}`}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onToggleMic}
              className={`px-3 py-2 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer shrink-0 ${
                micMuted
                  ? 'bg-[#DC2626]/20 border-[#EF4444]/50 text-[#FCA5A5]'
                  : 'bg-[#14532D]/45 border-[#22C55E]/50 text-[#86EFAC]'
              }`}
            >
              {micMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              <span>{micMuted ? 'OFF' : 'ON'}</span>
            </button>
          </div>

          {/* Live Mic Meter + Gain Slider */}
          <div className="space-y-1.5">
            <div className="h-2 w-full rounded-full bg-[#0A0D12] border border-white/10 overflow-hidden">
              <div
                className="h-full transition-all duration-75 rounded-full"
                style={{
                  width: `${micMuted ? 0 : micLevel}%`,
                  background:
                    micLevel > 80
                      ? 'linear-gradient(90deg, #22C55E, #F59E0B, #EF4444)'
                      : 'linear-gradient(90deg, #16A34A, #4ADE80)',
                }}
              />
            </div>
            <div className="flex items-center gap-2 text-[10px] font-bold text-[#94A3B8]">
              <Volume2 className="w-3 h-3 shrink-0" />
              <span>{t('Mic Gain', 'माइक वॉल्यूम', lang)}</span>
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={micGain}
                onChange={(e) => onChangeMicGain(Number(e.target.value))}
                className="flex-1 accent-[#22C55E]"
              />
              <span className="font-mono-num text-[#CBD5E1] w-9 text-right">
                {Math.round(micGain * 100)}%
              </span>
            </div>
          </div>
          <p className="text-[10px] text-[#64748B] leading-snug">
            {t(
              'Connect wired/Bluetooth/USB collar mic, tap Refresh, and pick it above.',
              'ब्लूटूथ/कॉलर माइक लगाकर Refresh दबाएं और ऊपर से चुनें।',
              lang
            )}
          </p>
        </div>

        <div className="h-px bg-white/10" />

        {/* 2. Background Audio Player & Mixer */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-white">
              <Music className="w-3.5 h-3.5 text-[#F5B742] shrink-0" />
              <span>{t('Background Audio', 'बैकग्राउंड ऑडियो', lang)}</span>
            </div>
            <button
              type="button"
              onClick={() => bgFileRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F5B742] text-[#0A0D12] text-[10px] font-black cursor-pointer"
            >
              <Upload className="w-3 h-3" />
              <span>{t('Choose MP3/Audio', 'ऑडियो चुनें', lang)}</span>
            </button>
            <input
              ref={bgFileRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadBgAudio(file);
                e.currentTarget.value = '';
              }}
            />
          </div>

          {bgTrackName ? (
            <div className="rounded-xl bg-[#0A0D12] border border-amber-400/30 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#FDE68A] truncate">{bgTrackName}</span>
                <button
                  type="button"
                  onClick={onClearBgAudio}
                  className="p-1 text-[#94A3B8] hover:text-[#F87171] cursor-pointer shrink-0"
                  aria-label="Remove background audio"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleBgPlay}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${
                    bgPlaying ? 'bg-[#16A34A] text-white' : 'bg-[#19212E] text-white border border-white/10'
                  }`}
                >
                  {bgPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{bgPlaying ? t('Pause', 'रोकें', lang) : t('Play', 'चलाएं', lang)}</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleBgLoop}
                  className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 border cursor-pointer ${
                    bgLoop
                      ? 'bg-[#F5B742]/20 border-[#F5B742]/50 text-[#FDE68A]'
                      : 'bg-[#19212E] border-white/10 text-[#94A3B8]'
                  }`}
                >
                  <Repeat className="w-3 h-3" />
                  <span>Loop</span>
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={bgVolume}
                  onChange={(e) => onChangeBgVolume(Number(e.target.value))}
                  className="flex-1 accent-[#F5B742]"
                />
                <span className="font-mono-num text-[10px] text-[#CBD5E1] w-8 text-right">
                  {Math.round(bgVolume * 100)}%
                </span>
              </div>
            </div>
          ) : (
            <p className="text-[10px] text-[#64748B]">
              {t(
                'Pick any song/commentary bed (MP3/WAV/M4A). It plays continuously & mixes into your live video.',
                'कोई भी MP3/ऑडियो चुनें — लाइव मैच के बैकग्राउंड में लगातार बजेगा और वीडियो में भी जुड़ेगा।',
                lang
              )}
            </p>
          )}

          {/* 1-Tap Stadium Crowd Ambience */}
          <div className="rounded-xl bg-[#0A0D12] border border-white/10 px-2.5 py-2 flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleCrowd}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold inline-flex items-center gap-1 border cursor-pointer shrink-0 ${
                crowdEnabled
                  ? 'bg-[#0284C7]/30 border-[#38BDF8]/60 text-[#BAE6FD]'
                  : 'bg-[#19212E] border-white/10 text-[#CBD5E1]'
              }`}
            >
              <Waves className="w-3 h-3" />
              <span>{crowdEnabled ? t('Crowd ON', 'भीड़ ON', lang) : t('Stadium Sound', 'स्टेडियम साउंड', lang)}</span>
            </button>
            <input
              type="range"
              min={0}
              max={0.6}
              step={0.02}
              value={crowdVolume}
              onChange={(e) => onChangeCrowdVolume(Number(e.target.value))}
              className="flex-1 accent-[#38BDF8]"
            />
            <span className="font-mono-num text-[10px] text-[#CBD5E1] w-8 text-right">
              {Math.round((crowdVolume / 0.6) * 100)}%
            </span>
          </div>
        </div>
      </div>

      {/* RIGHT CARD: Custom Event & Bowler Intro Images */}
      <div className="rounded-2xl bg-[#121720] border border-white/10 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-white">
            <ImageIcon className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
            <span>{t('Event & Bowler Images', 'छक्का / आउट / बॉलर फोटो', lang)}</span>
          </div>
          <button
            type="button"
            onClick={onShowBowlerCard}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0284C7]/25 border border-[#38BDF8]/50 text-[#BAE6FD] text-[10px] font-extrabold cursor-pointer"
          >
            <UserCheck className="w-3 h-3" />
            <span>{t('Show Bowler', 'बॉलर दिखाएं', lang)}</span>
          </button>
        </div>

        {mediaError && (
          <div className="rounded-lg bg-[#DC2626]/20 border border-[#EF4444]/40 px-2.5 py-1.5 text-[11px] font-semibold text-[#FCA5A5]">
            {mediaError}
          </div>
        )}

        {/* Current Bowler Personal Photo Quick Upload */}
        {currentBowlerId && (
          <div className="rounded-xl bg-[#0A0D12] border border-sky-400/25 p-2 flex items-center gap-2.5">
            {currentBowlerPhoto ? (
              <img
                src={currentBowlerPhoto}
                alt={currentBowlerName || 'Bowler'}
                className="w-11 h-11 rounded-lg object-cover border border-sky-400/40 shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-lg bg-[#19212E] border border-white/10 flex items-center justify-center text-[#64748B] shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="text-[11px] font-extrabold text-white truncate">
                {currentBowlerName || t('Current Bowler', 'मौजूदा बॉलर', lang)}
              </div>
              <div className="text-[10px] text-[#94A3B8]">
                {t('Shows when bowling starts', 'बॉलिंग शुरू होने पर दिखेगा', lang)}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => bowlerPhotoRef.current?.click()}
                className="px-2 py-1.5 rounded-lg bg-[#0284C7] text-white text-[10px] font-extrabold cursor-pointer"
              >
                {currentBowlerPhoto ? t('Change', 'बदलें', lang) : t('Add Photo', 'फोटो लगाएं', lang)}
              </button>
              {currentBowlerPhoto && (
                <button
                  type="button"
                  onClick={() => onRemoveBowlerPhoto(currentBowlerId)}
                  className="p-1.5 rounded-lg bg-[#19212E] text-[#94A3B8] hover:text-[#F87171] cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
            <input
              ref={bowlerPhotoRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file && currentBowlerId) onUploadBowlerPhoto(currentBowlerId, file);
                e.currentTarget.value = '';
              }}
            />
          </div>
        )}

        {/* 6 Event Image Slots */}
        <div className={`grid ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'} gap-2`}>
          {SLOT_DEFS.map((slot) => {
            const img = mediaAssets[slot.key];
            return (
              <div
                key={slot.key}
                className={`rounded-xl bg-[#0A0D12] border p-2 space-y-1.5 ${img ? slot.accent : 'border-white/10 text-[#CBD5E1]'}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-extrabold truncate">
                    {lang === 'hi' ? slot.hi : slot.en}
                  </span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onPreviewSlot(slot.key)}
                      title="Preview on video"
                      className="p-1 rounded hover:bg-white/10 text-[#CBD5E1] cursor-pointer"
                    >
                      <Eye className="w-3 h-3" />
                    </button>
                    {img && (
                      <button
                        type="button"
                        onClick={() => onRemoveMediaSlot(slot.key)}
                        title="Remove"
                        className="p-1 rounded hover:bg-white/10 text-[#94A3B8] hover:text-[#F87171] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => slotInputRefs.current[slot.key]?.click()}
                  className="w-full aspect-[16/10] rounded-lg bg-[#19212E] border border-dashed border-white/15 overflow-hidden flex items-center justify-center hover:border-white/35 cursor-pointer"
                >
                  {img ? (
                    <img src={img} alt={slot.en} className="w-full h-full object-cover" />
                  ) : (
                    <div className="flex flex-col items-center gap-0.5 text-[#64748B]">
                      <Upload className="w-3.5 h-3.5" />
                      <span className="text-[9px] font-bold">{t('Upload', 'लगाएं', lang)}</span>
                    </div>
                  )}
                </button>
                <input
                  ref={(el) => {
                    slotInputRefs.current[slot.key] = el;
                  }}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadMediaSlot(slot.key, file);
                    e.currentTarget.value = '';
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
