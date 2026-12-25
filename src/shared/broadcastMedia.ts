import type { BroadcastGraphicEvent } from './types.ts';

export type MediaSlotKey =
  | 'sixImage'
  | 'fourImage'
  | 'catchOutImage'
  | 'lbwImage'
  | 'wicketImage'
  | 'bowlerIntroImage';

export interface BroadcastMediaAssets {
  sixImage?: string;
  fourImage?: string;
  catchOutImage?: string;
  lbwImage?: string;
  wicketImage?: string;
  bowlerIntroImage?: string;
  bowlerPhotos?: Record<string, string>;
}

const STORAGE_KEY = 'breaking24_media_assets_v1';

export function loadBroadcastMedia(): BroadcastMediaAssets {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as BroadcastMediaAssets;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveBroadcastMedia(assets: BroadcastMediaAssets): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(assets));
    return true;
  } catch {
    // Storage quota exceeded — caller can notify user gracefully
    return false;
  }
}

/**
 * Compresses an uploaded image file to a compact JPEG/WebP data URL
 * so it loads instantaneously onto the broadcast canvas and fits safely in localStorage.
 */
export function resizeImageFileToDataUrl(
  file: File,
  maxDim = 560,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const scale = Math.min(1, maxDim / Math.max(1, iw, ih));
        const tw = Math.max(1, Math.round(iw * scale));
        const th = Math.max(1, Math.round(ih * scale));
        const canvas = document.createElement('canvas');
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, tw, th);
        try {
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          reject(new Error('Could not compress image'));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function resolveEventImageUrl(
  assets: BroadcastMediaAssets,
  graphic: BroadcastGraphicEvent | null,
  currentBowlerId?: string
): string | null {
  if (!graphic) return null;
  const hay = `${graphic.headline ?? ''} ${graphic.subline ?? ''} ${graphic.meta ?? ''}`.toLowerCase();

  if (graphic.type === 'SIX') {
    return assets.sixImage ?? null;
  }
  if (graphic.type === 'FOUR') {
    return assets.fourImage ?? null;
  }
  if (graphic.type === 'WICKET' || graphic.type === 'HAT_TRICK') {
    if (hay.includes('lbw')) return assets.lbwImage ?? assets.wicketImage ?? null;
    if (hay.includes('catch') || hay.includes('caught') || hay.includes('कैच')) {
      return assets.catchOutImage ?? assets.wicketImage ?? null;
    }
    return assets.wicketImage ?? assets.catchOutImage ?? assets.lbwImage ?? null;
  }
  if (graphic.type === 'BOWLER_INTRO') {
    if (currentBowlerId && assets.bowlerPhotos?.[currentBowlerId]) {
      return assets.bowlerPhotos[currentBowlerId];
    }
    return assets.bowlerIntroImage ?? null;
  }
  return null;
}
