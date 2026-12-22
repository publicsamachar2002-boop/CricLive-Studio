import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  FileText,
  Info,
  LogOut,
  Mail,
  Shield,
  Trash2,
  UserCircle,
  X,
} from 'lucide-react';
import type { AuthUser } from '../shared/types.ts';

export type AccountLegalTab = 'account' | 'privacy' | 'terms' | 'about';

interface AccountLegalModalProps {
  open: boolean;
  initialTab?: AccountLegalTab;
  onClose: () => void;
  user: AuthUser | null;
  standaloneMode: boolean;
  onSignUp: (payload: {
    name: string;
    email: string;
    password: string;
    clubName?: string;
  }) => Promise<void>;
  onLogin: (payload: { email: string; password: string }) => Promise<void>;
  onLogout: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
}

const APP_VERSION = '1.3.0';
const PACKAGE_ID = 'com.breaking24sports.app';
const SUPPORT_EMAIL = 'publicsamachar2002@gmail.com';
const LOGO_SRC = '/assets/aistudio/Breaking24Sports_logo_9175c00e.png';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'B24';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const AccountLegalModal: React.FC<AccountLegalModalProps> = ({
  open,
  initialTab = 'account',
  onClose,
  user,
  standaloneMode,
  onSignUp,
  onLogin,
  onLogout,
  onDeleteAccount,
}) => {
  const [tab, setTab] = useState<AccountLegalTab>(initialTab);
  const [prevInitial, setPrevInitial] = useState<AccountLegalTab>(initialTab);
  const [authMode, setAuthMode] = useState<'signup' | 'login'>('signup');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [clubName, setClubName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [localCleared, setLocalCleared] = useState(false);

  if (initialTab !== prevInitial) {
    setPrevInitial(initialTab);
    setTab(initialTab);
  }

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      if (authMode === 'signup') {
        await onSignUp({ name, email, password, clubName });
      } else {
        await onLogin({ email, password });
      }
      setPassword('');
      setAuthError(null);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClearLocalData = () => {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (key && (key.toLowerCase().includes('criclive') || key.toLowerCase().includes('breaking24'))) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => window.localStorage.removeItem(k));
      setLocalCleared(true);
    } catch {
      setLocalCleared(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Breaking 24 Sports Account and Legal Information"
    >
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#0D1322] border border-white/15 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Branded Header */}
        <div className="px-5 pt-safe pb-3.5 sm:pt-4 bg-[#070B18] border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={LOGO_SRC}
              alt="Breaking 24 Sports"
              className="w-10 h-10 rounded-xl object-contain bg-[#070B18] p-0.5 border border-amber-400/35 shrink-0"
            />
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-bold tracking-tight text-white leading-none truncate">
                BREAKING <span className="text-[#EF4444]">24</span>{' '}
                <span className="text-[#F5B742]">SPORTS</span>
              </h2>
              <p className="text-[11px] text-[#94A3B8] mt-1 font-mono-num">
                v{APP_VERSION} · Broadcast Studio
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-2 rounded-xl text-[#94A3B8] hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Clean Underline Tab Bar */}
        <div className="grid grid-cols-4 border-b border-white/10 bg-[#0A0F1D]">
          {([
            { key: 'account', label: user ? 'Profile' : 'Sign Up', icon: UserCircle },
            { key: 'privacy', label: 'Privacy', icon: Shield },
            { key: 'terms', label: 'Terms', icon: FileText },
            { key: 'about', label: 'About', icon: Info },
          ] as const).map(({ key, label, icon: Icon }) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`flex flex-col sm:flex-row items-center justify-center gap-1 py-3 text-[11px] font-semibold transition-colors cursor-pointer border-b-2 min-h-[44px] ${
                  active
                    ? 'text-white border-[#F5B742]'
                    : 'text-[#8E9AAF] border-transparent hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-sm text-[#CBD5E1] leading-relaxed">
          {tab === 'account' && user && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-[#070B18] border border-amber-400/25 p-5 flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-[#16A34A] text-white font-display text-2xl font-bold flex items-center justify-center shrink-0">
                  {getInitials(user.name)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-2xl font-bold text-white truncate">
                    {user.name}
                  </div>
                  <div className="text-xs text-[#94A3B8] truncate">{user.email}</div>
                  {user.clubName && (
                    <div className="text-[11px] text-[#F5B742] font-semibold mt-0.5 truncate">
                      {user.clubName}
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-xl bg-[#12192B] border border-white/10 divide-y divide-white/8 text-xs">
                <div className="px-4 py-2.5 flex items-center justify-between">
                  <span className="text-[#8E9AAF]">Account Type</span>
                  <span className="font-semibold text-white">
                    {standaloneMode ? 'Device Account' : 'Breaking 24 Studio'}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between">
                  <span className="text-[#8E9AAF]">Member Since</span>
                  <span className="font-mono-num text-[#CBD5E1]">
                    {new Date(user.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={async () => {
                    setSubmitting(true);
                    try {
                      await onLogout();
                      setConfirmDelete(false);
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  disabled={submitting}
                  className="w-full py-3 rounded-xl bg-[#19212E] hover:bg-[#222C3C] border border-white/10 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer min-h-[46px]"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out / लॉग आउट</span>
                </button>

                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="w-full py-2.5 rounded-xl text-[#F87171] hover:bg-[#DC2626]/15 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer min-h-[40px]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Account</span>
                  </button>
                ) : (
                  <div className="rounded-xl bg-[#DC2626]/15 border border-[#F87171]/40 p-3.5 space-y-2.5">
                    <p className="text-xs text-white font-semibold">
                      Delete your account permanently? This cannot be undone.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="flex-1 py-2.5 rounded-lg bg-[#19212E] text-[#CBD5E1] text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={async () => {
                          setSubmitting(true);
                          try {
                            await onDeleteAccount();
                            setConfirmDelete(false);
                          } finally {
                            setSubmitting(false);
                          }
                        }}
                        className="flex-1 py-2.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold cursor-pointer"
                      >
                        Yes, Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'account' && !user && (
            <div className="space-y-4">
              {/* Toggle Sign Up vs Login */}
              <div className="grid grid-cols-2 p-1 rounded-xl bg-[#070B18] border border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup');
                    setAuthError(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer min-h-[38px] ${
                    authMode === 'signup'
                      ? 'bg-[#16A34A] text-white'
                      : 'text-[#8E9AAF] hover:text-white'
                  }`}
                >
                  Sign Up / साइन अप
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer min-h-[38px] ${
                    authMode === 'login'
                      ? 'bg-[#16A34A] text-white'
                      : 'text-[#8E9AAF] hover:text-white'
                  }`}
                >
                  Sign In / लॉग इन
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-3">
                {authMode === 'signup' && (
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#94A3B8]">
                      Full Name / पूरा नाम *
                    </span>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={60}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Rahul Sharma"
                      className="w-full rounded-xl bg-[#070B18] border border-white/12 px-3.5 py-3 text-sm text-white placeholder-[#475569] focus:outline-none focus:border-[#F5B742]"
                    />
                  </label>
                )}

                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-[#94A3B8]">
                    Email Address / ईमेल *
                  </span>
                  <input
                    type="email"
                    required
                    maxLength={120}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl bg-[#070B18] border border-white/12 px-3.5 py-3 text-sm text-white placeholder-[#475569] focus:outline-none focus:border-[#F5B742]"
                  />
                </label>

                {authMode === 'signup' && (
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-[#94A3B8]">
                      Club / Academy (Optional)
                    </span>
                    <input
                      type="text"
                      maxLength={80}
                      value={clubName}
                      onChange={(e) => setClubName(e.target.value)}
                      placeholder="e.g. Breaking 24 Cricket Club"
                      className="w-full rounded-xl bg-[#070B18] border border-white/12 px-3.5 py-3 text-sm text-white placeholder-[#475569] focus:outline-none focus:border-[#F5B742]"
                    />
                  </label>
                )}

                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-[#94A3B8]">
                    Password / पासवर्ड *
                  </span>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      maxLength={128}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full rounded-xl bg-[#070B18] border border-white/12 pl-3.5 pr-11 py-3 text-sm text-white placeholder-[#475569] focus:outline-none focus:border-[#F5B742]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#64748B] hover:text-white cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                {authError && (
                  <div className="rounded-xl bg-[#DC2626]/15 border border-[#F87171]/40 px-3.5 py-2.5 text-xs text-[#FCA5A5] font-medium">
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 min-h-[48px]"
                >
                  {submitting
                    ? 'Please wait...'
                    : authMode === 'signup'
                      ? 'Create Account / खाता बनाएं'
                      : 'Sign In / लॉग इन करें'}
                </button>
              </form>

              <p className="text-[11px] text-center text-[#64748B]">
                {standaloneMode
                  ? 'Account is stored securely on this device with salted password hashing.'
                  : 'Passwords are protected with salted scrypt hashing on the server.'}
              </p>
            </div>
          )}

          {tab === 'privacy' && (
            <div className="space-y-3 text-xs leading-relaxed">
              <h3 className="font-display text-xl font-bold text-white">Privacy Policy</h3>
              <p className="text-[#94A3B8]">Effective Date: December 2026 · Breaking 24 Sports</p>
              <p>
                <strong className="text-white">Camera &amp; Microphone:</strong> Breaking 24 Sports requests camera and microphone permissions solely so you can preview, record, and broadcast live cricket matches with scorecard overlays. Video and audio are processed locally on your device unless you actively stream to a destination you configure.
              </p>
              <p>
                <strong className="text-white">Accounts &amp; Security:</strong> Account passwords are always hashed with random per-user salts before storage. Plaintext passwords are never stored or shared with third parties.
              </p>
              <p>
                <strong className="text-white">Advertising:</strong> When approved, third-party advertising networks such as Google AdSense / AdMob may display non-intrusive ads in designated banner slots.
              </p>
              <p>
                <strong className="text-white">Children&apos;s Privacy:</strong> This app is intended for general audiences (13+) scoring grassroots and local cricket matches. We do not knowingly collect personal information from children under 13.
              </p>
              <p>
                <strong className="text-white">Contact:</strong> For privacy requests or data questions, email{' '}
                <a href={`mailto:${SUPPORT_EMAIL}`} className="text-[#F5B742] underline">
                  {SUPPORT_EMAIL}
                </a>
                .
              </p>
            </div>
          )}

          {tab === 'terms' && (
            <div className="space-y-3 text-xs leading-relaxed">
              <h3 className="font-display text-xl font-bold text-white">Terms of Service &amp; Data Deletion</h3>
              <p>
                By using Breaking 24 Sports, you agree to broadcast only content you have permission to record and share at your cricket venue, and to comply with YouTube, Facebook, or RTMP destination guidelines when live streaming.
              </p>
              <p>
                All scoring figures and broadcast overlays are provided as-is for grassroots match management. Users are responsible for backing up important recorded video clips before clearing app storage.
              </p>
              <div className="rounded-xl bg-[#12192B] border border-red-500/30 p-3.5 space-y-2.5">
                <div className="font-bold text-white flex items-center gap-1.5">
                  <Trash2 className="w-4 h-4 text-[#F87171]" />
                  Delete Local Match &amp; Team Data
                </div>
                <p className="text-[#94A3B8]">
                  In accordance with Google Play Data Safety guidelines, you can delete your account from the Profile tab or clear locally saved teams, matches, and cached data below.
                </p>
                {localCleared ? (
                  <p className="text-[#4ADE80] font-semibold">
                    Local cache cleared. Refresh the app to start fresh.
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={handleClearLocalData}
                    className="px-4 py-2 rounded-xl bg-[#DC2626]/20 hover:bg-[#DC2626] border border-[#F87171]/40 text-white font-bold text-xs cursor-pointer transition-colors min-h-[40px]"
                  >
                    Clear Local Data
                  </button>
                )}
              </div>
            </div>
          )}

          {tab === 'about' && (
            <div className="space-y-4 text-xs">
              <div className="flex flex-col items-center text-center gap-2 py-2">
                <img
                  src={LOGO_SRC}
                  alt="Breaking 24 Sports"
                  className="w-28 h-24 rounded-xl object-contain"
                />
                <div className="font-display text-2xl font-bold text-white">
                  BREAKING <span className="text-[#EF4444]">24</span>{' '}
                  <span className="text-[#F5B742]">SPORTS</span>
                </div>
                <p className="text-[#94A3B8] max-w-xs">
                  All-in-one mobile cricket scoring, live camera broadcasting, zoom, instant replay, and highlight studio.
                </p>
              </div>

              <div className="rounded-xl bg-[#12192B] border border-white/10 divide-y divide-white/8">
                <div className="px-4 py-2.5 flex items-center justify-between">
                  <span className="text-[#8E9AAF]">Version</span>
                  <span className="font-mono-num font-bold text-white">{APP_VERSION}</span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between">
                  <span className="text-[#8E9AAF]">Package ID</span>
                  <span className="font-mono-num text-[#CBD5E1]">{PACKAGE_ID}</span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between">
                  <span className="text-[#8E9AAF]">Publisher</span>
                  <span className="font-semibold text-white">Breaking 24 Sports</span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[#8E9AAF] shrink-0">Support</span>
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="inline-flex items-center gap-1 text-[#F5B742] hover:underline truncate"
                  >
                    <Mail className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{SUPPORT_EMAIL}</span>
                  </a>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
