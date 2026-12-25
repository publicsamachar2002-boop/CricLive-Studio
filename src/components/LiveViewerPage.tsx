import React, { useMemo, useState } from 'react';
import { ArrowLeft, ExternalLink, Eye, Facebook, Youtube } from 'lucide-react';
import type {
  BroadcastGraphicEvent,
  HighlightClip,
  Match,
  StreamSession,
  Team,
} from '../shared/types.ts';
import { computeInningsSummary } from '../shared/scoringEngine.ts';
import { DEFAULT_THUMBNAILS } from '../shared/seedData.ts';
import { parseFacebookUrl, parseYouTubeUrl } from '../shared/youtube.ts';
import { useMatchSocket } from '../hooks/useMatchSocket.ts';
import { BroadcastGraphicOverlay, BroadcastScorebug } from './BroadcastScorebug.tsx';
import { AnalyticsCharts } from './AnalyticsCharts.tsx';

interface LiveViewerPageProps {
  matchId: string;
  onExit: () => void;
}

export const LiveViewerPage: React.FC<LiveViewerPageProps> = ({ matchId, onExit }) => {
  const [match, setMatch] = useState<Match | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [highlights, setHighlights] = useState<HighlightClip[]>([]);
  const [streamSession, setStreamSession] = useState<StreamSession | null>(null);
  const [graphic, setGraphic] = useState<BroadcastGraphicEvent | null>(null);
  const [viewerCount, setViewerCount] = useState(1);

  const { status } = useMatchSocket({
    matchId,
    role: 'viewer',
    onInitPayload: (payload) => {
      setMatch(payload.match);
      setTeams(payload.teams);
      setHighlights(payload.highlights);
      setStreamSession(payload.streamSession);
      setViewerCount(payload.streamSession.viewerCount || 1);
    },
    onMatchState: (m) => setMatch(m),
    onStreamStatus: (s) => setStreamSession(s),
    onHighlightCreated: (clip) =>
      setHighlights((prev) => (prev.some((h) => h.id === clip.id) ? prev : [clip, ...prev])),
    onViewerCount: (count) => setViewerCount(count),
    onGraphic: (g) => {
      setGraphic(g);
      window.setTimeout(() => {
        setGraphic((cur) => (cur?.id === g.id ? null : cur));
      }, 3300);
    },
  });

  const teamsById = useMemo(
    () => Object.fromEntries(teams.map((t) => [t.id, t])),
    [teams]
  );

  const summary = useMemo(
    () => (match ? computeInningsSummary(match, match.currentInningsIndex, teamsById) : null),
    [match, teamsById]
  );

  if (!match || !summary || !streamSession) {
    return (
      <div className="min-h-screen bg-[#0A0D12] text-white flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="font-display text-3xl font-bold">Connecting to live match...</div>
        <button
          type="button"
          onClick={onExit}
          className="px-4 py-2.5 rounded-xl bg-[#19212E] text-sm font-semibold text-white cursor-pointer"
        >
          Back to Studio
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0A0D12] text-[#F4F6F9]">
      <header className="sticky top-0 z-30 bg-[#070B18]/95 backdrop-blur-md border-b border-white/10 px-3 sm:px-6 pt-safe pb-2.5 min-h-[60px] flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#CBD5E1] hover:text-white cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Studio</span>
        </button>
        <div className="flex items-center gap-2 min-w-0">
          <img
            src="/assets/aistudio/Breaking24Sports_logo_9175c00e.png"
            alt="Breaking 24 Sports"
            className="w-8 h-8 rounded-lg object-contain bg-[#070B18] p-0.5 border border-amber-400/30 shrink-0"
          />
          <div className="font-display text-xl font-bold tracking-tight truncate">
            {match.title}
          </div>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs font-mono-num text-[#CBD5E1] shrink-0">
          <Eye className="w-3.5 h-3.5 text-[#4ADE80]" />
          <span>{viewerCount}</span>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
        {/* Broadcast Hero Frame (Embeds live YouTube stream when connected!) */}
        {(() => {
          const ytParsed = streamSession.youtubeUrl ? parseYouTubeUrl(streamSession.youtubeUrl) : null;
          const fbParsed = streamSession.facebookUrl ? parseFacebookUrl(streamSession.facebookUrl) : null;
          return (
            <div className="space-y-3">
              <div className="relative aspect-video rounded-2xl overflow-hidden border border-white/15 bg-[#0A0D12] shadow-2xl">
                {ytParsed?.embedUrl ? (
                  <iframe
                    src={ytParsed.embedUrl}
                    title={`${match.title} YouTube Live`}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                ) : (
                  <>
                    <img
                      src={DEFAULT_THUMBNAILS.ground}
                      alt={match.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/30" />
                    <div className="absolute top-3 left-3 flex items-center gap-2">
                      <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold text-white ${streamSession.isLive ? 'bg-[#DC2626]' : 'bg-black/65 border border-white/15'}`}>
                        {streamSession.isLive ? 'LIVE BROADCAST' : status === 'connected' ? 'LIVE SCORECARD' : 'SYNCING'}
                      </span>
                    </div>
                  </>
                )}
                <BroadcastGraphicOverlay graphic={graphic} />
                {!ytParsed?.embedUrl && (
                  <div className="absolute bottom-3 left-3 right-3">
                    <BroadcastScorebug
                      match={match}
                      summary={summary}
                      teamsById={teamsById}
                      overlay={streamSession.overlay}
                    />
                  </div>
                )}
              </div>

              {ytParsed?.embedUrl && (
                <BroadcastScorebug
                  match={match}
                  summary={summary}
                  teamsById={teamsById}
                  overlay={streamSession.overlay}
                />
              )}

              {(ytParsed || fbParsed) && (
                <div className="flex flex-wrap gap-2">
                  {ytParsed && (
                    <a
                      href={ytParsed.cleanUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl btn-3d btn-3d-sm btn-3d-youtube text-xs font-extrabold min-h-[44px]"
                    >
                      <Youtube className="w-4 h-4" />
                      <span>{ytParsed.isChannel ? 'Watch on YouTube Channel' : 'Open Stream on YouTube'}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {fbParsed && (
                    <a
                      href={fbParsed.cleanUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl btn-3d btn-3d-sm btn-3d-facebook text-xs font-extrabold min-h-[44px]"
                    >
                      <Facebook className="w-4 h-4" />
                      <span>Watch on Facebook Live</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Analytics */}
        <AnalyticsCharts match={match} teamsById={teamsById} activeSummary={summary} />

        {/* Live Highlights */}
        {highlights.length > 0 && (
          <div className="space-y-3">
            <h2 className="font-display text-2xl font-bold text-white">Key Moments</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {highlights.slice(0, 6).map((h) => (
                <div key={h.id} className="rounded-xl bg-[#121720] border border-white/10 overflow-hidden">
                  <div className="aspect-video relative">
                    <img src={h.thumbnailUrl} alt={h.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    <span className="absolute bottom-2 right-2 bg-black/75 px-1.5 py-0.5 rounded text-[10px] font-mono-num text-white">
                      {h.overLabel}
                    </span>
                  </div>
                  <div className="p-3">
                    <div className="text-xs font-bold text-white">{h.title}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
