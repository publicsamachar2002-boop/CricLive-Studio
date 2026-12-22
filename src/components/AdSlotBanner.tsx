import { useEffect, useRef } from 'react';
import { Megaphone } from 'lucide-react';

interface AdSlotBannerProps {
  variant?: 'sidebar' | 'banner';
  className?: string;
}

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

const ADSENSE_CLIENT_ID = (import.meta.env.VITE_ADSENSE_CLIENT_ID as string | undefined)?.trim() ?? '';
const ADSENSE_SLOT_ID = (import.meta.env.VITE_ADSENSE_SLOT_ID as string | undefined)?.trim() ?? '';

/**
 * Dedicated ad container ready for:
 * - Web / PWA: Google AdSense via VITE_ADSENSE_CLIENT_ID & VITE_ADSENSE_SLOT_ID (.env)
 * - Native Play Store APK (Capacitor): Swap or complement with @capacitor-community/admob
 *   using your approved AdMob App ID and Banner Ad Unit ID.
 */
export function AdSlotBanner({ variant = 'banner', className = '' }: AdSlotBannerProps) {
  const pushedRef = useRef(false);
  const isConfigured = Boolean(ADSENSE_CLIENT_ID && ADSENSE_SLOT_ID);

  useEffect(() => {
    if (!isConfigured || pushedRef.current) return;

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[data-criclive-adsense="true"]'
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.dataset.cricliveAdsense = 'true';
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(
        ADSENSE_CLIENT_ID
      )}`;
      document.head.appendChild(script);
    }

    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
      pushedRef.current = true;
    } catch {
      // Ad blocker or sandboxed iframe prevented script execution — fail silently.
    }
  }, [isConfigured]);

  const isSidebar = variant === 'sidebar';

  return (
    <aside
      aria-label="Sponsored advertisement slot"
      className={`rounded-2xl bg-[#0F141D] border border-white/10 overflow-hidden ${
        isSidebar ? 'p-3.5' : 'px-3.5 py-2.5'
      } ${className}`}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
          Ad · विज्ञापन
        </span>
        <span className="text-[10px] text-[#475569]">
          {isSidebar ? '300×250' : 'Banner'}
        </span>
      </div>

      {isConfigured ? (
        <div className={isSidebar ? 'min-h-[250px] flex items-center justify-center' : 'min-h-[60px] flex items-center justify-center'}>
          <ins
            className="adsbygoogle block w-full"
            data-ad-client={ADSENSE_CLIENT_ID}
            data-ad-slot={ADSENSE_SLOT_ID}
            data-ad-format={isSidebar ? 'rectangle' : 'horizontal'}
            data-full-width-responsive="true"
          />
        </div>
      ) : (
        <div
          className={`rounded-xl border border-dashed border-white/12 bg-[#0A0D12]/60 flex flex-col items-center justify-center text-center px-3 ${
            isSidebar ? 'min-h-[240px] gap-2.5' : 'min-h-[64px] py-2.5 gap-1'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[#94A3B8]">
            <Megaphone className="w-4 h-4 shrink-0 text-[#475569]" />
            <span className="text-xs font-semibold">Ad Slot Ready</span>
          </div>
          <p className="text-[11px] leading-snug text-[#64748B] max-w-[210px]">
            AdSense / AdMob प्लेसहोल्डर — अप्रूवल के बाद यहाँ विज्ञापन दिखेगा
          </p>
        </div>
      )}
    </aside>
  );
}
