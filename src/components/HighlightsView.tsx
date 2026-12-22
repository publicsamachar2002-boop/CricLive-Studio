import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Download,
  Film,
  Play,
  Scissors,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { HighlightCategory, HighlightClip } from '../shared/types.ts';

interface HighlightsViewProps {
  highlights: HighlightClip[];
  onCreateHighlight: (payload: {
    title: string;
    category: HighlightCategory;
    durationSec?: number;
    notes?: string;
  }) => Promise<void>;
  onUpdateHighlight: (id: string, patch: Partial<HighlightClip>) => Promise<void>;
  onDeleteHighlight: (id: string) => Promise<void>;
}

const CATEGORIES: Array<{ key: 'all' | HighlightCategory; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'wicket', label: 'Wickets' },
  { key: 'six', label: 'Sixes' },
  { key: 'four', label: 'Fours' },
  { key: 'milestone', label: 'Milestones' },
  { key: 'custom', label: 'Custom' },
];

export const HighlightsView: React.FC<HighlightsViewProps> = ({
  highlights,
  onCreateHighlight,
  onUpdateHighlight,
  onDeleteHighlight,
}) => {
  const [filter, setFilter] = useState<'all' | HighlightCategory>('all');
  const [editingClip, setEditingClip] = useState<HighlightClip | null>(null);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(12);
  const [clipTitle, setClipTitle] = useState('');
  const [clipNotes, setClipNotes] = useState('');
  const [clipCategory, setClipCategory] = useState<HighlightCategory>('custom');
  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);
  const [localVideoDuration, setLocalVideoDuration] = useState(0);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<HighlightCategory>('custom');
  const [showNewForm, setShowNewForm] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  const filtered = useMemo(
    () =>
      filter === 'all'
        ? highlights
        : highlights.filter((h) => h.category === filter),
    [highlights, filter]
  );

  const openTrimmer = (clip: HighlightClip) => {
    setEditingClip(clip);
    setTrimStart(clip.trimStartSec);
    setTrimEnd(clip.trimEndSec);
    setClipTitle(clip.title);
    setClipNotes(clip.notes ?? '');
    setClipCategory(clip.category);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    const url = URL.createObjectURL(file);
    setLocalVideoUrl(url);
  };

  useEffect(() => {
    return () => {
      if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    };
  }, [localVideoUrl]);

  const previewTrimmedRange = () => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = trimStart;
    v.play().catch(() => {});
  };

  const handleTimeUpdate = () => {
    const v = videoRef.current;
    if (!v) return;
    if (trimEnd > trimStart && v.currentTime >= trimEnd) {
      v.pause();
      v.currentTime = trimStart;
    }
  };

  const saveTrim = async () => {
    if (!editingClip) return;
    await onUpdateHighlight(editingClip.id, {
      title: clipTitle.trim() || editingClip.title,
      notes: clipNotes.trim() || undefined,
      category: clipCategory,
      trimStartSec: trimStart,
      trimEndSec: Math.max(trimStart + 1, trimEnd),
    });
    setEditingClip(null);
  };

  const createManual = async (e: React.FormEvent) => {
    e.preventDefault();
    await onCreateHighlight({
      title: newTitle.trim() || 'Marked Match Moment',
      category: newCategory,
      durationSec: 12,
    });
    setNewTitle('');
    setShowNewForm(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-3xl font-bold text-white leading-none">Highlights &amp; Clips</h2>
          <p className="text-xs text-[#8E9AAF] mt-1">
            Auto-captured on wickets, sixes, and milestones. Trim in-app without external software.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#19212E] border border-white/10 text-xs font-semibold text-white hover:bg-[#222C3C] cursor-pointer min-h-[42px]">
            <Upload className="w-3.5 h-3.5" />
            <span>Load Video</span>
            <input type="file" accept="video/*" onChange={handleFileUpload} className="hidden" />
          </label>
          <button
            type="button"
            onClick={() => setShowNewForm((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#F59E0B] text-[#0A0D12] text-xs font-bold hover:bg-[#D97706] cursor-pointer min-h-[42px]"
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>Mark Moment</span>
          </button>
        </div>
      </div>

      {/* Manual Clip Creator */}
      {showNewForm && (
        <form onSubmit={createManual} className="rounded-2xl bg-[#121720] border border-white/10 p-4 flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Describe this moment (e.g., Brilliant diving catch at cover)"
            className="flex-1 rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2.5 text-sm text-white"
          />
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as HighlightCategory)}
            className="rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2.5 text-sm text-white"
          >
            <option value="custom">Custom</option>
            <option value="wicket">Wicket</option>
            <option value="six">Six</option>
            <option value="four">Four</option>
            <option value="milestone">Milestone</option>
          </select>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#16A34A] text-white text-sm font-bold cursor-pointer"
          >
            Save
          </button>
        </form>
      )}

      {/* Optional Local Video Trimmer Workbench */}
      {localVideoUrl && (
        <div className="rounded-2xl bg-[#121720] border border-[#22C55E]/40 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Scissors className="w-4 h-4 text-[#4ADE80]" />
              <span>Loaded Video Trimmer</span>
            </div>
            <button
              type="button"
              onClick={() => {
                URL.revokeObjectURL(localVideoUrl);
                setLocalVideoUrl(null);
              }}
              className="text-xs text-[#8E9AAF] hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>
          <video
            ref={videoRef}
            src={localVideoUrl}
            controls
            onLoadedMetadata={(e) => {
              const dur = Math.max(1, Math.round(e.currentTarget.duration));
              setLocalVideoDuration(dur);
              setTrimStart(0);
              setTrimEnd(Math.min(dur, 15));
            }}
            onTimeUpdate={handleTimeUpdate}
            className="w-full max-h-[320px] rounded-xl bg-black"
          />
          {localVideoDuration > 0 && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-4 text-xs text-[#CBD5E1] font-mono-num">
                <label className="space-y-1">
                  <span>Start: {trimStart}s</span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, trimEnd - 1)}
                    value={trimStart}
                    onChange={(e) => setTrimStart(Number(e.target.value))}
                    className="w-full accent-[#16A34A]"
                  />
                </label>
                <label className="space-y-1">
                  <span>End: {trimEnd}s</span>
                  <input
                    type="range"
                    min={Math.min(localVideoDuration, trimStart + 1)}
                    max={localVideoDuration}
                    value={trimEnd}
                    onChange={(e) => setTrimEnd(Number(e.target.value))}
                    className="w-full accent-[#F59E0B]"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={previewTrimmedRange}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-bold cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Preview {trimEnd - trimStart}s Clip
                </button>
                <a
                  href={localVideoUrl}
                  download={`criclive-trim-${trimStart}s-${trimEnd}s.webm`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#19212E] border border-white/10 text-white text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Video
                </a>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.key}
            type="button"
            onClick={() => setFilter(cat.key)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer min-h-[38px] ${
              filter === cat.key
                ? 'bg-[#222C3C] text-white'
                : 'bg-[#121720] text-[#8E9AAF] hover:text-white border border-white/8'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Highlights Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#121720] border border-white/10 p-10 text-center space-y-2">
          <Film className="w-8 h-8 text-[#64748B] mx-auto" />
          <div className="text-sm font-semibold text-white">No highlight clips in this filter yet</div>
          <p className="text-xs text-[#8E9AAF]">Wickets, sixes, and fifties are marked automatically during scoring.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((clip) => (
            <div
              key={clip.id}
              className="rounded-2xl bg-[#121720] border border-white/10 overflow-hidden flex flex-col"
            >
              <div className="relative aspect-video bg-[#0A0D12] overflow-hidden">
                <img
                  src={clip.thumbnailUrl}
                  alt={clip.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2 text-xs text-white font-mono-num">
                  <span className="font-bold">
                    {clip.scoreLabel} · {clip.overLabel}
                  </span>
                  <span className="bg-black/70 px-2 py-0.5 rounded text-[11px]">
                    {clip.trimEndSec - clip.trimStartSec}s
                  </span>
                </div>
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#FBBF24]">
                    {clip.category}
                  </div>
                  <h3 className="text-sm font-bold text-white mt-0.5 leading-snug">
                    {clip.title}
                  </h3>
                  {clip.notes && (
                    <p className="text-xs text-[#8E9AAF] mt-1 line-clamp-2">{clip.notes}</p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/8">
                  <button
                    type="button"
                    onClick={() => openTrimmer(clip)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4ADE80] hover:text-[#86EFAC] cursor-pointer py-1.5"
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    <span>Trim &amp; Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteHighlight(clip.id)}
                    aria-label="Delete clip"
                    className="p-2 rounded-lg text-[#64748B] hover:text-[#F87171] hover:bg-white/5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Clip Metadata & Trim Modal */}
      {editingClip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#121720] border border-white/15 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-white">Trim Highlight Clip</h3>
              <button
                type="button"
                onClick={() => setEditingClip(null)}
                className="p-2 rounded-lg text-[#8E9AAF] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative aspect-video rounded-xl overflow-hidden bg-black">
              <img
                src={editingClip.thumbnailUrl}
                alt={editingClip.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute bottom-2 left-2 right-2 h-2 rounded-full bg-black/70 overflow-hidden">
                <div
                  className="h-full bg-[#F59E0B]"
                  style={{
                    marginLeft: `${(trimStart / editingClip.durationSec) * 100}%`,
                    width: `${((trimEnd - trimStart) / editingClip.durationSec) * 100}%`,
                  }}
                />
              </div>
            </div>

            <label className="block text-xs text-[#8E9AAF] space-y-1">
              <span>Clip Title</span>
              <input
                type="text"
                inputMode="text"
                value={clipTitle}
                onChange={(e) => setClipTitle(e.target.value)}
                className="w-full rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2.5 text-sm text-white"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs text-[#8E9AAF] space-y-1">
                <span>Category</span>
                <select
                  value={clipCategory}
                  onChange={(e) => setClipCategory(e.target.value as HighlightCategory)}
                  className="w-full rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2.5 text-sm text-white"
                >
                  <option value="custom">Custom</option>
                  <option value="wicket">Wicket</option>
                  <option value="six">Six</option>
                  <option value="four">Four</option>
                  <option value="milestone">Milestone</option>
                </select>
              </label>

              <label className="block text-xs text-[#8E9AAF] space-y-1">
                <span>Notes / Description</span>
                <input
                  type="text"
                  inputMode="text"
                  value={clipNotes}
                  onChange={(e) => setClipNotes(e.target.value)}
                  placeholder="Type commentary note..."
                  className="w-full rounded-xl bg-[#0A0D12] border border-white/10 px-3 py-2.5 text-sm text-white placeholder-[#64748B]"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs text-[#CBD5E1] font-mono-num">
              <label className="space-y-1">
                <span>Trim Start: {trimStart}s</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, trimEnd - 1)}
                  value={trimStart}
                  onChange={(e) => setTrimStart(Number(e.target.value))}
                  className="w-full accent-[#16A34A]"
                />
              </label>
              <label className="space-y-1">
                <span>Trim End: {trimEnd}s</span>
                <input
                  type="range"
                  min={Math.min(editingClip.durationSec, trimStart + 1)}
                  max={editingClip.durationSec}
                  value={trimEnd}
                  onChange={(e) => setTrimEnd(Number(e.target.value))}
                  className="w-full accent-[#F59E0B]"
                />
              </label>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditingClip(null)}
                className="flex-1 py-3 rounded-xl bg-[#19212E] text-sm font-semibold text-[#CBD5E1] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveTrim}
                className="flex-1 py-3 rounded-xl bg-[#16A34A] text-sm font-bold text-white cursor-pointer"
              >
                Save Trim ({trimEnd - trimStart}s)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
