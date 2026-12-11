import { useState } from 'react';
import { CheckCircle2, KeyRound, LogOut, Mail, Phone, RefreshCw, ShieldCheck, X } from 'lucide-react';

export interface AuthSessionState {
  authenticated: boolean;
  subscribed: boolean;
  identifier: string | null;
  userLabel: string | null;
}

interface AuthModalProps {
  open: boolean;
  session: AuthSessionState;
  onClose: () => void;
  onSessionUpdated: (next: AuthSessionState) => void;
}

export function AuthModal({ open, session, onClose, onSessionUpdated }: AuthModalProps) {
  const [authTab, setAuthTab] = useState<'otp' | 'cookie'>('otp');
  const [mode, setMode] = useState<'phone' | 'email'>('phone');
  const [step, setStep] = useState<'identifier' | 'otp'>('identifier');
  const [identifierInput, setIdentifierInput] = useState('');
  const [normalizedIdentifier, setNormalizedIdentifier] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [cookieInput, setCookieInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  if (!open) return null;

  const handleSendOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      const targetId = step === 'otp' && normalizedIdentifier ? normalizedIdentifier : identifierInput;
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ mode, identifier: targetId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        identifier?: string;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.message || 'Could not send OTP.');
        return;
      }
      setNormalizedIdentifier(data.identifier || targetId);
      setStep('otp');
      setInfoMsg(data.message || 'OTP sent. Check your SMS or email.');
    } catch {
      setErrorMsg('Network error while contacting Rabbithole.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          mode,
          identifier: normalizedIdentifier || identifierInput,
          otp: otpInput,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        authenticated?: boolean;
        subscribed?: boolean;
        identifier?: string | null;
        userLabel?: string | null;
        message?: string;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.message || 'Invalid or expired OTP.');
        return;
      }
      onSessionUpdated({
        authenticated: Boolean(data.authenticated),
        subscribed: Boolean(data.subscribed),
        identifier: data.identifier ?? null,
        userLabel: data.userLabel ?? null,
      });
      setOtpInput('');
      setStep('identifier');
      onClose();
    } catch {
      setErrorMsg('Network error while verifying OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleConnectCookie = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/cookie', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ cookieHeader: cookieInput }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        authenticated?: boolean;
        subscribed?: boolean;
        userLabel?: string | null;
        message?: string;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.message || 'Cookie session rejected by Rabbithole.');
        return;
      }
      onSessionUpdated({
        authenticated: true,
        subscribed: Boolean(data.subscribed),
        identifier: null,
        userLabel: data.userLabel ?? 'Rabbithole Member',
      });
      setCookieInput('');
      onClose();
    } catch {
      setErrorMsg('Could not verify session cookie.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
      onSessionUpdated({
        authenticated: false,
        subscribed: false,
        identifier: null,
        userLabel: null,
      });
      setStep('identifier');
      setOtpInput('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0d0f25] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f45e11]/15 text-[#f45e11]">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div>
              <h2 id="auth-modal-title" className="font-display text-base font-bold text-white">
                Rabbithole Account
              </h2>
              <p className="text-xs text-slate-400">
                Sign in with OTP to sign Channel 38 &amp; subscriber streams
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-[#161b38] text-slate-300 hover:border-slate-600 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          {session.authenticated ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 flex-none text-emerald-400" />
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-white">
                      Signed in as {session.userLabel || session.identifier || 'Rabbithole User'}
                    </p>
                    <p className="text-xs text-slate-300">
                      Access tier:{' '}
                      <span className="font-semibold text-emerald-300">
                        {session.subscribed ? 'Prime Member · Universal 1080p Access' : 'Free Member · Full 1080p Access Unlocked'}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-400">
                      All live match feeds, highlights, and drama series stream with full 1080p HD support on this site.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-700 bg-[#161b38] px-4 py-2 text-xs font-semibold text-white hover:border-slate-500"
                >
                  Continue Watching
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-[#161b38] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('otp');
                    setErrorMsg('');
                  }}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                    authTab === 'otp'
                      ? 'bg-[#f45e11] text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Phone / Email OTP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('cookie');
                    setErrorMsg('');
                  }}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                    authTab === 'cookie'
                      ? 'bg-[#f45e11] text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Browser Cookie
                </button>
              </div>

              {errorMsg && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {errorMsg}
                </div>
              )}

              {infoMsg && (
                <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                  {infoMsg}
                </div>
              )}

              {authTab === 'otp' ? (
                step === 'identifier' ? (
                  <form onSubmit={handleSendOtp} className="space-y-4">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setMode('phone')}
                        className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                          mode === 'phone'
                            ? 'border-[#f45e11] bg-[#f45e11]/15 text-white'
                            : 'border-slate-700 bg-[#161b38] text-slate-300'
                        }`}
                      >
                        <Phone className="h-3.5 w-3.5" />
                        <span>Mobile (+880)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode('email')}
                        className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                          mode === 'email'
                            ? 'border-[#f45e11] bg-[#f45e11]/15 text-white'
                            : 'border-slate-700 bg-[#161b38] text-slate-300'
                        }`}
                      >
                        <Mail className="h-3.5 w-3.5" />
                        <span>Email</span>
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="rh-identifier" className="block text-xs font-medium text-slate-300">
                        {mode === 'phone' ? 'Rabbithole Mobile Number' : 'Rabbithole Email Address'}
                      </label>
                      <input
                        id="rh-identifier"
                        type={mode === 'email' ? 'email' : 'tel'}
                        required
                        value={identifierInput}
                        onChange={(e) => setIdentifierInput(e.target.value)}
                        placeholder={
                          mode === 'phone' ? '017XXXXXXXX or +88017XXXXXXXX' : 'you@example.com'
                        }
                        className="w-full rounded-lg border border-slate-700 bg-[#161b38] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-[#f45e11] focus:outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#f45e11] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#f7671d] disabled:opacity-60"
                    >
                      {loading && <RefreshCw className="h-4 w-4 animate-spin" />}
                      <span>Send OTP</span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyOtp} className="space-y-4">
                    <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#161b38] px-3 py-2 text-xs">
                      <span className="truncate font-mono text-slate-200">{normalizedIdentifier}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setStep('identifier');
                          setErrorMsg('');
                          setInfoMsg('');
                        }}
                        className="ml-2 font-semibold text-[#f45e11] hover:underline"
                      >
                        Change
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="rh-otp" className="block text-xs font-medium text-slate-300">
                        Enter 6-Digit Verification OTP
                      </label>
                      <input
                        id="rh-otp"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={8}
                        required
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value)}
                        placeholder="123456"
                        className="w-full rounded-lg border border-slate-700 bg-[#161b38] px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.35em] text-white placeholder-slate-600 focus:border-[#f45e11] focus:outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#f45e11] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#f7671d] disabled:opacity-60"
                    >
                      {loading && <RefreshCw className="h-4 w-4 animate-spin" />}
                      <span>Verify &amp; Unlock Streams</span>
                    </button>

                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleSendOtp()}
                      className="w-full text-center text-xs font-medium text-slate-300 hover:text-[#f45e11]"
                    >
                      Didn&apos;t receive a code? Resend OTP
                    </button>
                  </form>
                )
              ) : (
                <form onSubmit={handleConnectCookie} className="space-y-3">
                  <div className="space-y-1.5">
                    <label htmlFor="rh-cookie-paste" className="block text-xs font-medium text-slate-300">
                      Rabbithole Cookie Header
                    </label>
                    <textarea
                      id="rh-cookie-paste"
                      rows={3}
                      required
                      value={cookieInput}
                      onChange={(e) => setCookieInput(e.target.value)}
                      placeholder="Paste your logged-in rabbitholebd.com Cookie header here..."
                      className="w-full rounded-lg border border-slate-700 bg-[#161b38] px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-[#f45e11] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#f45e11] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#f7671d] disabled:opacity-60"
                  >
                    <KeyRound className="h-4 w-4" />
                    <span>Connect Session Cookie</span>
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
