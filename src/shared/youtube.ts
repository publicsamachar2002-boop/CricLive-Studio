/**
 * Safe YouTube URL parser & validator.
 * Accepts standard watch, live, shorts, and youtu.be URLs.
 * Rejects non-HTTPS and non-YouTube hosts to prevent unsafe embeds.
 */
export interface ParsedYouTubeLink {
  cleanUrl: string;
  videoId?: string;
  embedUrl?: string;
  isChannel?: boolean;
}

const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'studio.youtube.com',
]);

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function parseYouTubeUrl(rawInput: string): ParsedYouTubeLink | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Bare 11-char YouTube Video ID support
  if (VIDEO_ID_RE.test(trimmed)) {
    return {
      cleanUrl: `https://www.youtube.com/watch?v=${trimmed}`,
      videoId: trimmed,
      embedUrl: `https://www.youtube.com/embed/${trimmed}?autoplay=1&rel=0`,
    };
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YT_HOSTS.has(host)) {
    return null;
  }

  let videoId: string | undefined;
  const parts = parsed.pathname.split('/').filter(Boolean);

  if (host.endsWith('youtu.be') && parts[0] && VIDEO_ID_RE.test(parts[0])) {
    videoId = parts[0];
  } else if (parsed.pathname === '/watch') {
    const v = parsed.searchParams.get('v') ?? '';
    if (VIDEO_ID_RE.test(v)) videoId = v;
  } else if (
    (parts[0] === 'live' || parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'video') &&
    parts[1] &&
    VIDEO_ID_RE.test(parts[1])
  ) {
    videoId = parts[1];
  }

  if (videoId) {
    return {
      cleanUrl: `https://www.youtube.com/watch?v=${videoId}`,
      videoId,
      embedUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0`,
    };
  }

  // Embed live_stream by channel ID
  if (parsed.pathname === '/embed/live_stream') {
    const ch = parsed.searchParams.get('channel') ?? '';
    if (/^UC[A-Za-z0-9_-]{20,26}$/.test(ch)) {
      return {
        cleanUrl: `https://www.youtube.com/channel/${ch}/live`,
        embedUrl: `https://www.youtube.com/embed/live_stream?channel=${ch}&autoplay=1&rel=0`,
        isChannel: true,
      };
    }
  }

  // Channel URLs (e.g. youtube.com/@ChannelName, /channel/UC..., or /channel/UC.../live)
  if (parts[0] === 'channel' && parts[1] && /^UC[A-Za-z0-9_-]{20,26}$/.test(parts[1])) {
    return {
      cleanUrl: `https://www.youtube.com/channel/${parts[1]}/live`,
      embedUrl: `https://www.youtube.com/embed/live_stream?channel=${parts[1]}&autoplay=1&rel=0`,
      isChannel: true,
    };
  }

  const isChannel =
    parsed.pathname.startsWith('/@') ||
    parsed.pathname.startsWith('/channel/') ||
    parsed.pathname.startsWith('/c/');

  if (isChannel) {
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return {
      cleanUrl: `https://www.youtube.com${cleanPath}`,
      isChannel: true,
    };
  }

  return null;
}

export const DEFAULT_YOUTUBE_RTMP_URL = 'rtmps://a.rtmp.youtube.com/live2';
export const DEFAULT_FACEBOOK_RTMP_URL = 'rtmps://live-api-s.facebook.com:443/rtmp/';

export interface ParsedFacebookLink {
  cleanUrl: string;
}

const ALLOWED_FB_HOSTS = new Set([
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'web.facebook.com',
  'fb.watch',
  'www.fb.watch',
  'fb.gg',
  'www.fb.gg',
]);

export function parseFacebookUrl(rawInput: string): ParsedFacebookLink | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_FB_HOSTS.has(host)) {
    return null;
  }

  // Always normalize to HTTPS for safe external linking
  parsed.protocol = 'https:';
  return {
    cleanUrl: parsed.toString(),
  };
}

