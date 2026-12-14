import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  ShieldAlert,
  MailCheck,
  KeyRound,
  LogOut,
  RefreshCw,
  CheckCircle2,
  LogIn,
  Sun,
  Moon,
  Eye,
  EyeOff,
  Mail,
  Lock,
  User as UserIcon,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  auth,
  createUserWithEmailAndPassword,
  db,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateProfile,
} from '../../lib/firebase';
import { signInPortalWithGoogle } from '../../lib/googleWorkspace';
import { useNexus } from '../../context/NexusContext';
import { BrandLogo } from '../common/BrandLogo';
import { LoginVfxCanvas } from './LoginVfxCanvas';
import { computeLoginCooldownSeconds, evaluatePasswordStrength } from '../../utils/nexusLogic';

interface AuthPortalGateProps {
  onBackToPortfolio: () => void;
}

const AUTH_MODES = [
  { id: 'login', label: 'Sign In' },
  { id: 'register', label: 'Register' },
  { id: 'reset', label: 'Reset' },
] as const;

export function AuthPortalGate({ onBackToPortfolio }: AuthPortalGateProps) {
  const { user, isAuthorized, myRegRequest, refreshAuthState, logout, theme, toggleTheme } = useNexus();

  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  // Login attempt rate limiter
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);

  const isCoolingDown = cooldownLeft > 0;
  useEffect(() => {
    if (!isCoolingDown) return;
    const t = window.setInterval(() => {
      setCooldownLeft((c) => Math.max(0, c - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [isCoolingDown]);

  // Registration request state for unauthorized authenticated users
  const [requestReason, setRequestReason] = useState('');
  const [requestSubmitting, setRequestSubmitting] = useState(false);

  const strength = evaluatePasswordStrength(password);
  const activeModeIndex = AUTH_MODES.findIndex((m) => m.id === mode);

  const formatAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed') {
      return 'Email/Password sign-in is not yet enabled in Firebase Console → Authentication → Sign-in method. Sign in with Google now, then enable Email/Password in Firebase Console.';
    }
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Invalid email or password. If you originally signed in with Google, sign in with Google once and use Account → Set Password.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Sign-in popup was closed before completing authentication.';
    }
    if (code === 'auth/email-already-in-use') {
      return 'An account with this email already exists. Try signing in instead.';
    }
    return err instanceof Error ? err.message : 'Authentication failed.';
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setInfo('');
    setBusy(true);
    try {
      await signInPortalWithGoogle();
      setFailedAttempts(0);
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldownLeft > 0) return;
    setError('');
    setInfo('');
    setBusy(true);

    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, email.trim());
        setInfo('Password reset email dispatched. Check your inbox and spam folder.');
        return;
      }

      if (mode === 'register') {
        if (strength.score < 2) {
          setError('Please choose a stronger password before registering.');
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (displayName.trim()) {
          await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 120) });
        }
        await sendEmailVerification(cred.user);
        setInfo('Account created! A verification email has been sent. Please verify your email before requesting access.');
        return;
      }

      await signInWithEmailAndPassword(auth, email.trim(), password);
      setFailedAttempts(0);
    } catch (err) {
      const nextAttempts = failedAttempts + 1;
      setFailedAttempts(nextAttempts);
      const waitSec = computeLoginCooldownSeconds(nextAttempts);
      if (waitSec > 0) setCooldownLeft(waitSec);
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    if (!user) return;
    setBusy(true);
    setError('');
    setInfo('');
    try {
      await sendEmailVerification(user);
      setInfo('Verification link resent to ' + user.email);
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRequestAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified) return;
    if (!requestReason.trim()) {
      setError('Please state your role or reason for requesting portal access.');
      return;
    }
    setRequestSubmitting(true);
    setError('');
    try {
      await setDoc(doc(db, 'registrationRequests', user.uid), {
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || user.email?.split('@')[0] || 'User',
        reason: requestReason.trim().slice(0, 500),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await refreshAuthState();
      setInfo('Access request submitted for Super Admin review.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setRequestSubmitting(false);
    }
  };

  // CASE A: Signed in, email NOT verified yet
  if (user && !user.emailVerified) {
    return (
      <div className="min-h-dvh relative overflow-hidden flex items-center justify-center p-5">
        <LoginVfxCanvas theme={theme} activeMode="reset" />
        <div className="relative z-10 max-w-md w-full bg-white dark:bg-[#0B1222] border border-[#E5E7EB] dark:border-[#1E293B] rounded-3xl p-7 shadow-xl view-enter-120">
          <MailCheck className="w-10 h-10 text-[#0071E3] dark:text-[#0A84FF] mb-4" />
          <h1 className="text-2xl font-bold text-[#0B1324] dark:text-white">
            Verify Your Email Address
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            SAYAN NEXUS enforces verified identity on every account. Open the verification link sent to{' '}
            <span className="font-mono text-[#0B1324] dark:text-white">{user.email}</span>, then refresh below.
          </p>
          {info && <p className="mt-4 text-sm text-emerald-700 dark:text-emerald-400">{info}</p>}
          {error && <p className="mt-4 text-sm text-red-600 dark:text-red-400">{error}</p>}
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={refreshAuthState}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5] press-120"
            >
              <RefreshCw className="w-4 h-4" />
              <span>I&apos;ve Verified My Email</span>
            </button>
            <button
              type="button"
              onClick={handleResendVerification}
              disabled={busy}
              className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium text-[#0B1324] dark:text-white press-120"
            >
              Resend Link
            </button>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm text-slate-600 dark:text-slate-400 hover:text-red-600 press-120"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // CASE B: Signed in & verified, but NOT authorized -> STRICT UNAUTHORIZED SCREEN
  if (user && !isAuthorized) {
    return (
      <div className="min-h-dvh relative overflow-hidden flex items-center justify-center p-4 sm:p-6">
        <LoginVfxCanvas theme={theme} activeMode="reset" />
        <div className="relative z-10 max-w-lg w-full bg-white dark:bg-[#0B1222] border border-[#E5E7EB] dark:border-[#1E293B] rounded-3xl p-6 sm:p-8 shadow-xl view-enter-120">
          <div className="flex items-center justify-between mb-6">
            <BrandLogo />
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:text-[#0071E3] press-120"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Switch Account / Login</span>
            </button>
          </div>

          <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-lg font-bold text-red-900 dark:text-red-200">
                UNAUTHORIZED ACCESS
              </h1>
              <p className="mt-1 text-sm text-red-800/90 dark:text-red-300/90 leading-relaxed">
                Signed in as <span className="font-mono">{user.email}</span>. This account is not currently authorized to view SAYAN NEXUS private business data.
              </p>
            </div>
          </div>

          {myRegRequest ? (
            <div className="mt-6 p-5 rounded-2xl bg-slate-50 dark:bg-[#060B18] border border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0B1324] dark:text-white">
                <CheckCircle2 className="w-4 h-4 text-[#0071E3]" />
                <span>Registration Request Status: {myRegRequest.status.toUpperCase()}</span>
              </div>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                Reason submitted: {myRegRequest.reason}
              </p>
              <button
                type="button"
                onClick={refreshAuthState}
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] hover:underline"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Check Authorization Status</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleRequestAccess} className="mt-6 space-y-4">
              <div>
                <label htmlFor="req-reason" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Request Super Admin Approval
                </label>
                <textarea
                  id="req-reason"
                  rows={3}
                  required
                  maxLength={500}
                  value={requestReason}
                  onChange={(e) => setRequestReason(e.target.value)}
                  placeholder="Explain your role or why you need access to SAYAN NEXUS..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
                />
              </div>
              {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
              {info && <p className="text-sm text-emerald-700 dark:text-emerald-400">{info}</p>}
              <button
                type="submit"
                disabled={requestSubmitting}
                className="w-full py-2.5 rounded-xl bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5] disabled:opacity-50 press-120"
              >
                {requestSubmitting ? 'Submitting...' : 'Submit Access Request'}
              </button>
            </form>
          )}

          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onBackToPortfolio}
              className="inline-flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 hover:text-[#0B1324] dark:hover:text-white"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Return to Public Portfolio</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // CASE C: Signed out -> Dynamic 120Hz Interactive VFX Login Gate
  return (
    <div className="min-h-dvh relative overflow-hidden flex flex-col justify-center items-center p-4 sm:p-6">
      <LoginVfxCanvas theme={theme} activeMode={mode} />

      {/* Top minimal utility bar */}
      <div className="relative z-10 w-full max-w-[440px] flex items-center justify-between mb-4 px-1">
        <button
          type="button"
          onClick={onBackToPortfolio}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#0D1528] border border-[#E5E7EB] dark:border-[#1E293B] text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:border-[#0071E3] press-120"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Portfolio</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle color theme"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-[#0D1528] border border-[#E5E7EB] dark:border-[#1E293B] text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:border-[#0071E3] press-120"
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-[#0071E3]" />}
          <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>
      </div>

      {/* 120Hz Animated Luminous Rim Shell (pure GPU transform spin, opaque inner card = 0 Android GPU static) */}
      <div className="relative z-10 max-w-[440px] w-full rounded-[26px] p-[2px] overflow-hidden shadow-2xl view-enter-120">
        <div
          aria-hidden="true"
          className="absolute -inset-[65%] vfx-rim-spin pointer-events-none"
          style={{
            background:
              mode === 'register'
                ? 'conic-gradient(from 0deg, transparent 0deg, #10B981 65deg, #38BDF8 120deg, transparent 190deg, #6366F1 275deg, transparent 340deg)'
                : mode === 'reset'
                  ? 'conic-gradient(from 0deg, transparent 0deg, #F59E0B 65deg, #3B82F6 125deg, transparent 195deg, #A855F7 280deg, transparent 340deg)'
                  : 'conic-gradient(from 0deg, transparent 0deg, #0A84FF 70deg, #38BDF8 125deg, transparent 195deg, #6366F1 275deg, transparent 340deg)',
          }}
        />

        <div className="relative rounded-[24px] bg-white dark:bg-[#0B1222] p-6 sm:p-8">
          <div className="flex items-center justify-between gap-3 mb-5">
            <BrandLogo />
          </div>

          <div className="mb-6">
            <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-neutral-900 dark:text-white leading-tight">
              {mode === 'login'
                ? 'Welcome back'
                : mode === 'register'
                  ? 'Create portal account'
                  : 'Reset your password'}
            </h1>
            <p className="mt-1.5 text-sm text-neutral-500 dark:text-neutral-400">
              {mode === 'login'
                ? 'Sign in with Google or your email and password.'
                : mode === 'register'
                  ? 'Register with a verified email to request portal access.'
                  : 'Enter your account email to receive a reset link.'}
            </p>
          </div>

          {/* Official Google Sign-In Button (also unlocks linked Google Workspace session seamlessly!) */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={busy}
            className="w-full py-3 px-4 rounded-xl bg-[#0B1324] dark:bg-white text-white dark:text-[#0B1324] text-sm font-semibold hover:opacity-95 flex items-center justify-center gap-2.5 disabled:opacity-50 press-120"
          >
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
            </svg>
            <span>{busy ? 'Authenticating...' : 'Continue with Google'}</span>
          </button>

          <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
            <div className="h-px flex-1 bg-[#E5E7EB] dark:bg-[#1E293B]" />
            <span>or Email &amp; Password</span>
            <div className="h-px flex-1 bg-[#E5E7EB] dark:bg-[#1E293B]" />
          </div>

          {/* 120Hz Sliding Segmented Mode Switcher */}
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="relative grid grid-cols-3 p-1 rounded-xl bg-[#F1F5F9] dark:bg-[#060B18] border border-[#E2E8F0] dark:border-[#1E293B] mb-5"
          >
            <div
              aria-hidden="true"
              className="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-lg bg-white dark:bg-[#16213A] shadow-xs slider-120 pointer-events-none"
              style={{ transform: `translate3d(${activeModeIndex * 100}%, 0, 0)` }}
            />
            {AUTH_MODES.map((item) => {
              const selected = mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    setMode(item.id);
                    setError('');
                    setInfo('');
                  }}
                  className={`relative z-10 py-2 text-xs font-semibold rounded-lg transition-colors ${
                    selected
                      ? 'text-[#0B1324] dark:text-white'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <form key={mode} onSubmit={handleEmailAuth} className="space-y-4 view-enter-120">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Sayan Gain"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#CBD5E1] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#060B18] text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0071E3] focus:border-transparent"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#CBD5E1] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#060B18] text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0071E3] focus:border-transparent"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-[#CBD5E1] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#060B18] text-sm text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0071E3] focus:border-transparent"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {mode === 'register' && password.length > 0 && (
                  <div className="mt-2 space-y-1.5">
                    <div className="flex gap-1">
                      {[1, 2, 3, 4].map((bar) => (
                        <div
                          key={bar}
                          className={`h-1.5 flex-1 rounded-full transition-colors ${
                            strength.score >= bar
                              ? strength.score >= 3
                                ? 'bg-emerald-500'
                                : 'bg-amber-500'
                              : 'bg-slate-200 dark:bg-slate-700'
                          }`}
                        />
                      ))}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Strength: <span className="font-semibold">{strength.label}</span>
                      {strength.feedback[0] ? ` · ${strength.feedback[0]}` : ''}
                    </p>
                  </div>
                )}
              </div>
            )}

            {cooldownLeft > 0 && (
              <p className="text-xs text-amber-700 dark:text-amber-400 font-mono">
                Rate-limited for security. Retry in {cooldownLeft}s.
              </p>
            )}
            {error && (
              <p className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300 leading-relaxed" role="alert">
                {error}
              </p>
            )}
            {info && (
              <p className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed" role="status">
                {info}
              </p>
            )}

            <button
              type="submit"
              disabled={busy || cooldownLeft > 0}
              className="w-full py-3 px-4 rounded-xl bg-[#0071E3] hover:bg-[#005BB5] text-white text-sm font-semibold disabled:opacity-50 press-120 flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {mode === 'login'
                  ? 'Sign In with Email'
                  : mode === 'register'
                    ? 'Create Account'
                    : 'Send Password Reset Email'}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
