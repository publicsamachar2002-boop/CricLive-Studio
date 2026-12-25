import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Polyfill CanvasRenderingContext2D.roundRect for older Android WebViews & browsers
if (
  typeof CanvasRenderingContext2D !== 'undefined' &&
  typeof CanvasRenderingContext2D.prototype.roundRect !== 'function'
) {
  CanvasRenderingContext2D.prototype.roundRect = function (
    x: number,
    y: number,
    w: number,
    h: number,
    radii?: number | DOMPointInit | Array<number | DOMPointInit>
  ) {
    const raw = Array.isArray(radii)
      ? typeof radii[0] === 'number'
        ? radii[0]
        : (radii[0]?.x ?? 0)
      : typeof radii === 'number'
        ? radii
        : (radii?.x ?? 0);
    const r = Math.max(0, Math.min(raw || 0, Math.abs(w) / 2, Math.abs(h) / 2));
    this.moveTo(x + r, y);
    this.lineTo(x + w - r, y);
    this.quadraticCurveTo(x + w, y, x + w, y + r);
    this.lineTo(x + w, y + h - r);
    this.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    this.lineTo(x + r, y + h);
    this.quadraticCurveTo(x, y + h, x, y + h - r);
    this.lineTo(x, y + r);
    this.quadraticCurveTo(x, y, x + r, y);
    this.closePath();
  };
}

// Polyfill structuredClone for older Android System WebViews (< Chrome 98)
if (typeof globalThis.structuredClone !== 'function') {
  globalThis.structuredClone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
}

async function clearCachesAndUnregisterSw() {
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch {
    // ignore
  }
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    }
  } catch {
    // ignore
  }
}

// In development/preview, clear stale dev service workers so updated modules never freeze on a blank screen
if (import.meta.env.DEV) {
  void (async () => {
    try {
      let hadStaleSw = false;
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        if (regs.length > 0) {
          hadStaleSw = true;
          await Promise.all(regs.map((r) => r.unregister()));
        }
      }
      if ('caches' in window) {
        const keys = await window.caches.keys();
        const staleKeys = keys.filter(
          (k) => k.includes('workbox') || k.includes('vite-pwa') || k.includes('precache')
        );
        if (staleKeys.length > 0) {
          hadStaleSw = true;
          await Promise.all(staleKeys.map((k) => window.caches.delete(k)));
        }
      }
      if (hadStaleSw) {
        const flag = 'breaking24_sw_cleaned_once';
        if (!window.sessionStorage.getItem(flag)) {
          window.sessionStorage.setItem(flag, '1');
          window.location.reload();
        }
      }
    } catch {
      // ignore storage/SW errors in restricted WebViews
    }
  })();
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<
  {children: React.ReactNode},
  ErrorBoundaryState
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false, message: ''};
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected app error',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Breaking 24 Sports runtime error:', error);
  }

  handleClearAndReload = async () => {
    await clearCachesAndUnregisterSw();
    window.location.reload();
  };

  handleResetAndReload = async () => {
    try {
      window.localStorage.clear();
      window.sessionStorage.clear();
    } catch {
      // ignore
    }
    await clearCachesAndUnregisterSw();
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }
    return (
      <div className="min-h-dvh bg-[#0A0D12] text-[#F4F6F9] flex items-center justify-center p-5">
        <div className="w-full max-w-sm rounded-2xl bg-[#111722] border border-white/10 p-6 text-center space-y-4 shadow-2xl">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 flex items-center justify-center text-[#FDE68A] font-black text-xl">
            !
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-extrabold text-white">Breaking 24 Sports</h1>
            <p className="text-xs text-[#CBD5E1] leading-relaxed">
              App load hone me problem aayi hai. Neeche button daba kar fresh reload karein.
            </p>
            {this.state.message && (
              <p className="text-[11px] font-mono text-[#FCA5A5] bg-[#0A0D12] border border-white/10 rounded-lg px-3 py-2 break-words">
                {this.state.message}
              </p>
            )}
          </div>
          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={this.handleClearAndReload}
              className="w-full py-3 rounded-xl bg-[#16A34A] hover:brightness-105 text-white text-sm font-extrabold cursor-pointer"
            >
              Reload &amp; Clear Cache
            </button>
            <button
              type="button"
              onClick={this.handleResetAndReload}
              className="w-full py-2.5 rounded-xl bg-[#19212E] hover:bg-[#222C3C] border border-white/10 text-xs font-bold text-[#CBD5E1] cursor-pointer"
            >
              Reset Saved Data &amp; Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  );
}
