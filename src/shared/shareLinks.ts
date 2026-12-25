const DEFAULT_PUBLIC_APP_URL =
  'https://ais-pre-lfnlhrabg6etldmnxmcpxy-97836227275.asia-northeast1.run.app';

export const PUBLIC_APK_DOWNLOAD_URL =
  'https://github.com/publicsamachar2002-boop/CricLive-Studio/releases/latest/download/Breaking24Sports-latest.apk';

/**
 * Returns the real, publicly shareable URL for Breaking 24 Sports.
 * Never leaks "https://localhost" (Android APK) or private "ais-dev-" preview links.
 */
export function getPublicShareBaseUrl(): string {
  const configured = (import.meta.env.VITE_PUBLIC_APP_URL as string | undefined)?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location) {
    const { protocol, hostname, origin } = window.location;
    const isLocalOrApk =
      protocol === 'capacitor:' ||
      protocol === 'file:' ||
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname.startsWith('192.168.') ||
      hostname.startsWith('10.');
    const isPrivateDevPreview = hostname.includes('ais-dev-');
    if (!isLocalOrApk && !isPrivateDevPreview && origin.startsWith('http')) {
      return origin.replace(/\/+$/, '');
    }
  }
  return DEFAULT_PUBLIC_APP_URL;
}

export function getLiveMatchShareUrl(matchId: string): string {
  return `${getPublicShareBaseUrl()}/?live=${encodeURIComponent(matchId)}`;
}

export async function shareLinkNativeOrCopy(payload: {
  title: string;
  text: string;
  url: string;
}): Promise<'shared' | 'copied' | 'failed'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return 'shared';
    } catch (err) {
      // User dismissed share sheet — do not overwrite clipboard unexpectedly
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'shared';
      }
    }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(payload.url);
      return 'copied';
    } catch {
      // ignore and fall through
    }
  }
  return 'failed';
}
