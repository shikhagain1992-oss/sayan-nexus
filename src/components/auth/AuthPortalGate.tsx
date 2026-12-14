import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  ShieldAlert,
  MailCheck,
  KeyRound,
  LogOut,
  RefreshCw,
  CheckCircle2,
  Lock,
  LogIn,
  Sun,
  Moon,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  auth,
  createUserWithEmailAndPassword,
  db,
  googleProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from '../../lib/firebase';
import { useNexus } from '../../context/NexusContext';
import { BrandLogo } from '../common/BrandLogo';
import { computeLoginCooldownSeconds, evaluatePasswordStrength } from '../../utils/nexusLogic';

interface AuthPortalGateProps {
  onBackToPortfolio: () => void;
}

export function AuthPortalGate({ onBackToPortfolio }: AuthPortalGateProps) {
  const { user, isAuthorized, myRegRequest, refreshAuthState, logout, theme, toggleTheme } = useNexus();

  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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

  const formatAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed') {
      return 'Email/Password sign-in is not yet toggled on in Firebase Console -> Authentication -> Sign-in method. Use "Continue with Google" now, or enable Email/Password in Firebase Console.';
    }
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Invalid email or password.';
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
      await signInWithPopup(auth, googleProvider);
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
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#060B18] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 rounded-2xl p-8">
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
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5]"
            >
              <RefreshCw className="w-4 h-4" />
              <span>I&apos;ve Verified My Email</span>
            </button>
            <button
              type="button"
              onClick={handleResendVerification}
              disabled={busy}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-[#0B1324] dark:text-white"
            >
              Resend Link
            </button>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm text-slate-600 dark:text-slate-400 hover:text-red-600"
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
      <div className="min-h-screen bg-[#F5F5F7] dark:bg-[#090D16] flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-lg w-full bg-white dark:bg-[#111827] border border-black/[0.08] dark:border-white/[0.1] rounded-2xl p-6 sm:p-8">
          <div className="flex items-center justify-between mb-6">
            <BrandLogo />
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:text-[#0071E3]"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Switch Account / Login</span>
            </button>
          </div>

          <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 flex items-start gap-3">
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
            <div className="mt-6 p-5 rounded-xl bg-slate-50 dark:bg-[#060B18] border border-slate-200 dark:border-slate-800">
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
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
                />
              </div>
              {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
              {info && <p className="text-sm text-emerald-700 dark:text-emerald-400">{info}</p>}
              <button
                type="submit"
                disabled={requestSubmitting}
                className="w-full py-2.5 rounded-lg bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5] disabled:opacity-50"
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

  // CASE C: Signed out -> Minimal Apple-style Login Screen
  return (
    <div className="min-h-screen bg-[#F5F5F7] dark:bg-[#090D16] flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="max-w-md w-full bg-white dark:bg-[#111827] border border-black/[0.07] dark:border-white/[0.1] rounded-2xl p-6 sm:p-8 shadow-xs">
        <div className="flex items-center justify-between mb-6">
          <BrandLogo />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="p-2 rounded-xl border border-black/[0.08] dark:border-white/[0.1] text-neutral-600 dark:text-neutral-300"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onBackToPortfolio}
              className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:text-[#0071E3] whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Portfolio</span>
            </button>
          </div>
        </div>

        <div className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            Portal Login
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            Sign in to access your private SAYAN NEXUS workspace.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={busy}
          className="w-full py-2.5 px-4 rounded-lg bg-[#0B1324] dark:bg-white text-white dark:text-[#0B1324] text-sm font-semibold hover:opacity-90 transition-opacity flex items-center justify-center gap-2.5 disabled:opacity-50"
        >
          <Lock className="w-4 h-4" />
          <span>Continue with Google</span>
        </button>

        <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
          <span>or Email &amp; Password</span>
          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#060B18] mb-5">
          {(
            [
              ['login', 'Sign In'],
              ['register', 'Register'],
              ['reset', 'Reset'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMode(id);
                setError('');
                setInfo('');
              }}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                mode === id
                  ? 'bg-white dark:bg-[#0D1528] text-[#0B1324] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleEmailAuth} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Full Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Sayan Gain"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
          </div>

          {mode !== 'reset' && (
            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
              />

              {mode === 'register' && password.length > 0 && (
                <div className="mt-2 space-y-1.5">
                  <div className="flex gap-1">
                    {[1, 2, 3, 4].map((bar) => (
                      <div
                        key={bar}
                        className={`h-1.5 flex-1 rounded-full ${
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
                    Strength: <span className="font-medium">{strength.label}</span>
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
            <p className="text-xs text-red-600 dark:text-red-400 leading-relaxed" role="alert">
              {error}
            </p>
          )}
          {info && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed" role="status">
              {info}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || cooldownLeft > 0}
            className="w-full py-2.5 px-4 rounded-lg bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5] disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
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
  );
}
