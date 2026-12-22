import React, { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 rounded-lg bg-[#19212E] px-3 py-2 text-xs font-semibold text-[#F4F6F9] hover:bg-[#222C3C] transition-colors whitespace-nowrap shrink-0 cursor-pointer border border-white/10 min-h-[38px]"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#19212E] px-3 py-2 text-xs font-semibold text-[#F4F6F9] hover:bg-[#222C3C] transition-colors whitespace-nowrap shrink-0 cursor-pointer border border-white/10 min-h-[38px]"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Install</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#121720] border border-white/10 p-6 shadow-2xl">
              <div className="flex items-center justify-between gap-4">
                <h3 className="text-lg font-bold text-white">Install Breaking 24 Sports</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close"
                  className="p-2 rounded-lg text-[#8E9AAF] hover:text-white hover:bg-white/5 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#CBD5E1]">
                1. Tap the <span className="font-semibold text-white">Share</span> button in Safari.
                <br />
                2. Choose <span className="font-semibold text-white">Add to Home Screen</span> for full-screen scoring and camera access.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-xl bg-[#16A34A] py-3 text-sm font-semibold text-white hover:bg-[#15803D] transition-colors cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-xs z-50 flex items-center gap-2.5 rounded-xl bg-[#B45309] px-4 py-2.5 text-xs font-semibold text-white shadow-xl border border-amber-300/30">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Offline mode — scoring changes queue locally until back online.</span>
    </div>
  );
};
