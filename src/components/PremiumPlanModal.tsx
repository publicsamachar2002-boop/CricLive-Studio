import React from 'react';
import { Check, Crown, ShieldCheck, X } from 'lucide-react';

interface PremiumPlanModalProps {
  open: boolean;
  isPremium: boolean;
  onClose: () => void;
  onActivatePreview: () => void;
  onSwitchToFree: () => void;
}

export const PremiumPlanModal: React.FC<PremiumPlanModalProps> = ({
  open,
  isPremium,
  onClose,
  onActivatePreview,
  onSwitchToFree,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#101624] border border-amber-400/40 overflow-hidden shadow-2xl">
        <div className="px-5 py-4 bg-gradient-to-r from-[#78350F]/60 via-[#1E293B] to-[#0F172A] border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#F5B742] text-[#0A0D12] flex items-center justify-center shrink-0">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-white leading-tight">
                Breaking 24 Sports Premium
              </h3>
              <p className="text-[11px] font-semibold text-[#FDE68A]">
                {isPremium ? 'Premium Preview Active' : 'Remove Video Logo Watermark'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#CBD5E1] hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl bg-[#0A0D12] border border-white/10 p-3 space-y-2">
              <div className="font-extrabold text-[#CBD5E1]">Free Plan</div>
              <div className="font-display text-2xl font-black text-white">₹0</div>
              <ul className="space-y-1.5 text-[11px] text-[#94A3B8]">
                <li className="flex items-start gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#4ADE80] shrink-0 mt-0.5" />
                  <span>Full live scoring &amp; camera</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#4ADE80] shrink-0 mt-0.5" />
                  <span>50 scorecard color themes</span>
                </li>
                <li className="flex items-start gap-1.5 text-[#FDE68A]">
                  <span className="font-bold">•</span>
                  <span>Breaking 24 logo stays ON video</span>
                </li>
              </ul>
            </div>

            <div className="rounded-xl bg-gradient-to-b from-[#78350F]/35 to-[#0A0D12] border-2 border-[#F5B742]/65 p-3 space-y-2">
              <div className="font-extrabold text-[#FDE68A] flex items-center gap-1">
                <Crown className="w-3.5 h-3.5" />
                <span>Premium</span>
              </div>
              <div className="font-display text-2xl font-black text-white">
                ₹99<span className="text-xs font-sans font-semibold text-[#CBD5E1]">/mo</span>
              </div>
              <ul className="space-y-1.5 text-[11px] text-[#E2E8F0]">
                <li className="flex items-start gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#F5B742] shrink-0 mt-0.5" />
                  <span><strong>No logo watermark</strong> on live video</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#F5B742] shrink-0 mt-0.5" />
                  <span>Clean YouTube 16:9 exports</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#F5B742] shrink-0 mt-0.5" />
                  <span>Pro broadcast editing mode</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="rounded-xl bg-[#19212E] border border-white/10 px-3 py-2.5 flex items-start gap-2 text-[11px] text-[#CBD5E1] leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-[#4ADE80] shrink-0 mt-0.5" />
            <span>
              Real payment checkout connects to Google Play Billing on Play Store release. Use the preview toggle below to test logo removal right now.
            </span>
          </div>

          {isPremium ? (
            <button
              type="button"
              onClick={() => {
                onSwitchToFree();
                onClose();
              }}
              className="w-full py-3 rounded-xl bg-[#19212E] hover:bg-[#222C3C] border border-white/15 text-xs font-bold text-white cursor-pointer"
            >
              Switch to Free Plan (Show Breaking 24 Logo)
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onActivatePreview();
                onClose();
              }}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#F59E0B] to-[#FACC15] hover:brightness-105 text-[#0A0D12] text-sm font-black cursor-pointer shadow-lg"
            >
              Preview Premium (Remove Video Logo)
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
