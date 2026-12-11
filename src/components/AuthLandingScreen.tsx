'use client';

import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Camera,
  CheckCircle2,
  ChevronLeft,
  Feather,
  KeyRound,
  Mail,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useBooklit } from '@/context/BooklitContext';
import { findLocalUserByIdentifier } from '@/lib/db/dexie';
import { BooklitLogo } from './BooklitLogo';
import { ThemeToggle } from './ThemeToggle';
import { InstallAppButton } from './InstallAppButton';
import { BOOK_GENRES, BookGenre, GENRE_META, ReadingGoalType } from '@/lib/types';

function googleErrorMessage(code: string): string {
  switch (code) {
    case 'google_unconfigured':
      return 'Google sign-in is not switched on for this deployment yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET on the server, then try again.';
    case 'google_cancelled':
      return 'Google sign-in was cancelled.';
    case 'google_state_mismatch':
      return 'That Google sign-in attempt timed out. Please try again.';
    case 'too_many_attempts':
      return 'Too many attempts from this address. Try again in a few minutes.';
    case 'storage_unwritable':
      return 'Google verified you, but Booklit could not save the account durably. Configure a database (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY) or a persistent disk, then try again.';
    default:
      return 'Google sign-in could not be completed. Please try again.';
  }
}

function GoogleIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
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
  );
}

type AuthMode = 'signin' | 'signup' | 'forgot' | 'reset';
type ForgotTab = 'email' | 'code';

export function AuthLandingScreen({ onDismiss }: { onDismiss?: () => void } = {}) {
  const {
    enterGuestMode,
    signInAccount,
    registerAccount,
    recoverAccount,
    requestPasswordReset,
    resetPassword,
    recoverWithCode,
  } = useBooklit();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [forgotTab, setForgotTab] = useState<ForgotTab>('email');
  const [providers, setProviders] = useState<{
    google: boolean;
    emailDelivery: boolean;
    redirectUri: string | null;
  }>({ google: true, emailDelivery: true, redirectUri: null });
  const [providersLoaded, setProvidersLoaded] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [needsAccount, setNeedsAccount] = useState(false);
  const [recoverable, setRecoverable] = useState<{
    userId: string;
    username: string;
    email: string;
    displayName: string;
  } | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [recoverMsg, setRecoverMsg] = useState<string | null>(null);

  // Sign in
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Sign up
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [goalType, setGoalType] = useState<ReadingGoalType>('minutes_day');
  const [goalTarget, setGoalTarget] = useState<number>(30);
  const [selectedGenres, setSelectedGenres] = useState<BookGenre[]>([
    'general_nonfiction',
    'literary_fiction',
  ]);

  // Forgot / reset
  const [resetEmail, setResetEmail] = useState('');
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [resetDevLink, setResetDevLink] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState('');
  const [resetTarget, setResetTarget] = useState<{ username: string; email: string } | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Recovery code reset
  const [codeEmail, setCodeEmail] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [recoveryConfirm, setRecoveryConfirm] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/providers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setProviders({
          google: Boolean(data.google?.configured),
          emailDelivery: Boolean(data.passwordReset?.emailDelivery),
          redirectUri: data.google?.redirectUri ?? null,
        });
        setProvidersLoaded(true);
      })
      .catch(() => {});

    const params = new URLSearchParams(window.location.search);
    // The server-rendered hero links here with ?signup=1 / ?guest=1, so the page
    // still does the right thing when JavaScript is slow or absent.
    if (params.get('signup') === '1') setMode('signup');
    // The guest intent is handled once, in the shell's bootstrap, and only when
    // no account is signed in. Doing it here too would log a signed-in reader
    // out into a local shelf just because the landing flashed for a moment.
    const authError = params.get('auth_error');
    if (authError) {
      setErrorMsg(googleErrorMessage(authError));
      setErrorCode(authError);
      window.history.replaceState({}, '', window.location.pathname);
    }

    const token = params.get('reset');
    if (token) {
      setMode('reset');
      setResetToken(token);
      fetch(`/api/auth/password/verify?token=${encodeURIComponent(token)}`)
        .then(async (res) => {
          const data = await res.json().catch(() => ({}));
          if (cancelled) return;
          if (!res.ok) {
            setErrorMsg(data.error || 'This reset link is invalid or has expired.');
          } else {
            setResetTarget({ username: data.username, email: data.email });
          }
        })
        .catch(() => {
          if (!cancelled) setErrorMsg('Could not check this reset link. Try again.');
        });
    }

    return () => {
      cancelled = true;
    };
  }, []);

  const toggleGenre = (g: BookGenre) => {
    setSelectedGenres((prev) =>
      prev.includes(g) ? (prev.length > 1 ? prev.filter((x) => x !== g) : prev) : [...prev, g]
    );
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setErrorCode(null);
    setNeedsAccount(false);
    setBusy(true);
    const res = await signInAccount({ identifier, password: loginPassword });
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Unable to sign in');
      setErrorCode(res.code ?? null);
      setNeedsAccount(res.code === 'ACCOUNT_NOT_FOUND');

      if (res.code === 'ACCOUNT_NOT_FOUND') {
        const local = await findLocalUserByIdentifier(identifier).catch(() => null);
        setRecoverable(
          local
            ? {
                userId: local.id,
                username: local.username,
                email: local.email,
                displayName: local.display_name,
              }
            : null
        );
      } else {
        setRecoverable(null);
      }
    } else {
      setRecoverable(null);
    }
  };

  const handleRecover = async () => {
    if (!recoverable) return;
    setRecovering(true);
    setRecoverMsg(null);
    const res = await recoverAccount({
      userId: recoverable.userId,
      email: recoverable.email,
      username: recoverable.username,
      displayName: recoverable.displayName,
      password: loginPassword,
    });
    setRecovering(false);
    if (!res.ok) setRecoverMsg(res.error || 'Could not recover this account.');
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    const res = await registerAccount({
      email,
      username,
      displayName,
      password,
      goalType,
      goalTarget,
      preferredGenres: selectedGenres,
    });
    setBusy(false);
    if (!res.ok) setErrorMsg(res.error || 'Unable to create account');
  };

  const handleGoogle = async () => {
    setErrorMsg(null);

    let googleConfigured = providers.google;
    let redirectUri = providers.redirectUri;
    if (!providersLoaded) {
      try {
        const res = await fetch('/api/auth/providers');
        const data = await res.json();
        googleConfigured = Boolean(data.google?.configured);
        redirectUri = data.google?.redirectUri ?? null;
        setProviders((prev) => ({ ...prev, google: googleConfigured, redirectUri }));
        setProvidersLoaded(true);
      } catch {
        googleConfigured = true;
      }
    }

    if (!googleConfigured) {
      setErrorCode('google_unconfigured');
      setErrorMsg(
        `Google sign-in is not enabled on this deployment yet. In Google Cloud Console → Credentials → your OAuth client, add ${
          redirectUri ?? 'this site’s /api/auth/google/callback'
        } as an authorized redirect URI, then set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET on the server.`
      );
      return;
    }

    const next = window.location.pathname || '/';
    window.location.href = `/api/auth/google/start?next=${encodeURIComponent(next)}`;
  };

  const handleSendReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setResetNotice(null);
    setResetDevLink(null);
    setBusy(true);
    const res = await requestPasswordReset(resetEmail);
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not send the reset link.');
      return;
    }
    if (res.delivery === 'email') {
      setResetNotice(res.message ?? 'Check your inbox for the reset link.');
    } else {
      setResetNotice(
        res.delivery === 'failed'
          ? 'The reset link could not be delivered by the server’s email provider. Try again in a moment.'
          : 'This server has no email provider configured yet — use your recovery code below instead.'
      );
      if (res.delivery === 'unconfigured') setForgotTab('code');
    }
    if (res.devLink) setResetDevLink(res.devLink);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (newPassword !== confirmPassword) {
      setErrorMsg('Those passwords do not match.');
      return;
    }
    setBusy(true);
    const res = await resetPassword({ token: resetToken, password: newPassword });
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not reset the password.');
      return;
    }
    window.history.replaceState({}, '', window.location.pathname);
  };

  const handleRecoverWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (recoveryPassword !== recoveryConfirm) {
      setErrorMsg('Those passwords do not match.');
      return;
    }
    setBusy(true);
    const res = await recoverWithCode({
      email: codeEmail,
      code: recoveryCode,
      password: recoveryPassword,
    });
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not recover this account.');
      return;
    }
    window.history.replaceState({}, '', window.location.pathname);
  };

  const backToSignIn = () => {
    setMode('signin');
    setErrorMsg(null);
    setResetNotice(null);
    setResetDevLink(null);
    setNewPassword('');
    setConfirmPassword('');
    setRecoveryPassword('');
    setRecoveryConfirm('');
    if (window.location.search.includes('reset=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const showTabs = mode === 'signin' || mode === 'signup';

  return (
    <div className="min-h-[100dvh] w-full overflow-x-clip flex flex-col relative">
      <header className="w-full max-w-6xl mx-auto px-5 pt-[calc(env(safe-area-inset-top)+1.1rem)] pb-4 flex items-center justify-between gap-3">
        <BooklitLogo size="md" />
        <div className="flex items-center gap-2">
          {onDismiss && (
            <button type="button" onClick={onDismiss} className="btn-ghost">
              <ChevronLeft className="w-3.5 h-3.5" />
              Back to my shelf
            </button>
          )}
          <ThemeToggle compact />
          <InstallAppButton variant="icon" />
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setMode(mode === 'signup' ? 'signin' : 'signup');
            }}
            className="btn-ghost"
          >
            {mode === 'signup' ? 'Sign in' : 'Create account'}
          </button>
        </div>
      </header>

      <main className="w-full max-w-6xl mx-auto px-5 py-6 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start lg:items-center flex-1 min-w-0">
        {/* Editorial column: the reading desk */}
        <section className="lg:col-span-6 space-y-6">
          <div className="flex items-center gap-3">
            <span className="kicker">The reading ledger</span>
            <span className="h-px flex-1 bg-[color:var(--rule-strong)]" aria-hidden="true" />
            <span className="kicker !text-[color:var(--accent)]">Est. for honest readers</span>
          </div>

          <div className="space-y-3">
            <h1 className="page-title !text-[clamp(2.55rem,5vw,3.65rem)] !leading-[1.02] text-balance">
              Read for real.
              <br />
              <span className="marker">Prove it.</span>
            </h1>
            <p className="hand text-[21px] text-[color:var(--accent)] -rotate-[0.6deg]">
              no screenshots, no shortcuts — just pages turned
            </p>
          </div>

          <p className="text-sm sm:text-[15px] text-zinc-600 dark:text-zinc-400 max-w-lg leading-relaxed">
            Booklit is a desk, not a feed. Scan the page you are on, keep an honest streak, tether
            with readers who actually finish books, and race them in live challenges.
          </p>

          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setMode('signup');
                  document.getElementById('booklit-auth-card')?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'center',
                  });
                }}
                className="btn-primary w-full sm:w-auto"
              >
                <Feather className="w-4 h-4" />
                Start your honest shelf
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => enterGuestMode()}
                className="btn-ghost !px-3.5 !py-2 !text-[13px] border border-[color:var(--line)] justify-center"
              >
                Look around first — no account
              </button>
            </div>
            <p className="text-[11px] text-[color:var(--ink-mute)] leading-snug max-w-md">
              Free, no card. Keep a shelf, a TBR and reading sessions on this device before you
              sign up — the shelf moves onto your account when you make one. Tethers, sparks,
              challenges and the streak live with an account, because they need a name to be
              honest about.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-0 pt-2 border-t border-[color:var(--rule-strong)]">
            {[
              {
                icon: Camera,
                title: 'Live page scan',
                body: 'Camera only — no gallery uploads.',
              },
              {
                icon: Sparkles,
                title: 'Sparks & tethers',
                body: 'Endorse real progress from real readers.',
              },
              {
                icon: BookOpen,
                title: 'Honest score',
                body: 'A 1000-point rating you cannot buy.',
              },
            ].map((item, index) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="pt-3 sm:pr-4 sm:border-r sm:last:border-r-0 sm:last:pr-0 border-[color:var(--rule)] first:sm:pl-0"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[9px] text-[color:var(--ink-mute)]">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <Icon className="w-3.5 h-3.5 text-[color:var(--accent)]" aria-hidden="true" />
                  </div>
                  <div className="mt-1 text-[12px] font-semibold">{item.title}</div>
                  <p className="text-[11px] text-[color:var(--ink-mute)] leading-snug">{item.body}</p>
                </div>
              );
            })}
          </div>

          <p className="inline-flex items-start gap-2 text-[11px] text-[color:var(--ink-mute)] leading-snug max-w-md">
            <ShieldCheck className="w-3.5 h-3.5 mt-[1px] shrink-0 text-[color:var(--accent)]" />
            <span>
              Scans are read on your device and never uploaded or stored. Booklit keeps the page
              number and the evidence trail, not your photographs.
            </span>
          </p>
        </section>

        {/* Auth card */}
        <section id="booklit-auth-card" className="lg:col-span-6 w-full max-w-md mx-auto">
          <div className="card-paper-lift p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[color:var(--rule)]">
              <span className="kicker">Reader access</span>
              <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-[color:var(--ink-mute)]">
                Booklit / 01
              </span>
            </div>
            {(mode === 'forgot' || mode === 'reset') && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={backToSignIn}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 transition"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Back to sign in
                </button>
                <h2 className="text-xl font-semibold">
                  {mode === 'forgot' ? 'Get back into your desk' : 'Choose a new password'}
                </h2>
                <p className="text-[11px] text-zinc-500">
                  {mode === 'forgot'
                    ? 'Two ways in: an emailed link, or the recovery code you saved.'
                    : resetTarget
                    ? `For @${resetTarget.username} · ${resetTarget.email}`
                    : 'Checking this link…'}
                </p>
              </div>
            )}

            {showTabs && (
              <div className="grid grid-cols-2 border-b border-[color:var(--rule-strong)]">
                {[
                  { id: 'signin' as AuthMode, label: 'Sign in' },
                  { id: 'signup' as AuthMode, label: 'Create account' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={mode === tab.id}
                    onClick={() => {
                      setErrorMsg(null);
                      setMode(tab.id);
                    }}
                    className={`relative py-2 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors ${
                      mode === tab.id
                        ? 'text-[color:var(--ink)] font-semibold'
                        : 'text-[color:var(--ink-mute)] hover:text-[color:var(--ink-soft)]'
                    }`}
                  >
                    {tab.label}
                    {mode === tab.id && (
                      <span
                        className="absolute -bottom-px inset-x-3 h-[2px] bg-[color:var(--accent)]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                ))}
              </div>
            )}

            {showTabs && (
              <div className="space-y-3.5">
                <button type="button" onClick={handleGoogle} className="btn-ghost w-full !py-2.5">
                  <GoogleIcon className="w-4 h-4" />
                  {mode === 'signup' ? 'Sign up with Google' : 'Continue with Google'}
                </button>
                <div className="flex items-center gap-3">
                  <span className="divider-ink flex-1" />
                  <span className="text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                    or create an account with email
                  </span>
                  <span className="divider-ink flex-1" />
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-[4px] bg-rose-500/[0.08] border border-rose-500/25 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-400 space-y-2">
                <p className="leading-snug">{errorMsg}</p>
                {needsAccount && (
                  <button
                    type="button"
                    onClick={() => {
                      setEmail(identifier.includes('@') ? identifier.trim() : '');
                      setUsername(identifier.includes('@') ? '' : identifier.replace(/^@+/, ''));
                      setErrorMsg(null);
                      setNeedsAccount(false);
                      setMode('signup');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold"
                  >
                    Create that account →
                  </button>
                )}
                {errorCode === 'USE_GOOGLE' && (
                  <button
                    type="button"
                    onClick={handleGoogle}
                    className="px-2.5 py-1 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-[11px] font-semibold inline-flex items-center gap-1.5"
                  >
                    <GoogleIcon className="w-3 h-3" /> Continue with Google
                  </button>
                )}
                {recoverable && (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-normal">
                      This device still has your library for{' '}
                      <span className="font-mono">@{recoverable.username}</span>. Re-create the
                      account with the password above to keep all of it.
                    </p>
                    <button
                      type="button"
                      onClick={handleRecover}
                      disabled={recovering || loginPassword.length < 8}
                      className="btn-ink px-2.5 py-1 rounded-lg bg-emerald-600 text-[11px] font-semibold disabled:opacity-40"
                    >
                      {recovering ? 'Restoring…' : `Restore @${recoverable.username}`}
                    </button>
                    {recoverMsg && <p className="text-[11px] font-normal">{recoverMsg}</p>}
                  </div>
                )}
                {errorCode === 'WRONG_PASSWORD' && (
                  <p className="text-[11px] font-normal">
                    Passwords are case-sensitive and spaces count. You can also reset with your
                    recovery code — no email needed.
                  </p>
                )}
              </div>
            )}

            {mode === 'forgot' ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 rounded-[4px] bg-zinc-100 dark:bg-zinc-800/70 p-1 border border-zinc-200/70 dark:border-zinc-800">
                  {[
                    { id: 'email' as ForgotTab, label: 'Email link', icon: Mail },
                    { id: 'code' as ForgotTab, label: 'Recovery code', icon: KeyRound },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setForgotTab(tab.id);
                          setErrorMsg(null);
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition ${
                          forgotTab === tab.id
                            ? 'bg-zinc-50 dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                            : 'text-zinc-500'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {forgotTab === 'email' ? (
                  <form onSubmit={handleSendReset} className="space-y-3.5">
                    <div>
                      <label className="label-ink" htmlFor="reset-email">
                        Email on the account
                      </label>
                      <input
                        id="reset-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="field"
                      />
                    </div>

                    {resetNotice && (
                      <div className="rounded-[4px] bg-emerald-500/[0.08] border border-emerald-500/25 px-3.5 py-2.5 text-[11px] text-emerald-700 dark:text-emerald-400 space-y-2">
                        <p className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{resetNotice}</span>
                        </p>
                        {resetDevLink && (
                          <a
                            href={resetDevLink}
                            className="btn-ink inline-block px-2.5 py-1 rounded-lg bg-emerald-600 text-[11px] font-semibold"
                          >
                            Open reset link (dev)
                          </a>
                        )}
                      </div>
                    )}

                    <button type="submit" disabled={busy} className="btn-ink w-full">
                      <Mail className="w-4 h-4" />
                      {busy ? 'Sending…' : 'Email me a reset link'}
                    </button>

                    {!providers.emailDelivery && (
                      <p className="text-[10px] text-amber-600 dark:text-amber-400 text-center leading-snug">
                        Email delivery is not configured on this server yet — the recovery code tab
                        always works.
                      </p>
                    )}
                  </form>
                ) : (
                  <form onSubmit={handleRecoverWithCode} className="space-y-3.5">
                    <div>
                      <label className="label-ink" htmlFor="recover-email">
                        Email
                      </label>
                      <input
                        id="recover-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={codeEmail}
                        onChange={(e) => setCodeEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="field"
                      />
                    </div>
                    <div>
                      <label className="label-ink" htmlFor="recover-code">
                        Recovery code
                      </label>
                      <input
                        id="recover-code"
                        type="text"
                        required
                        autoComplete="one-time-code"
                        value={recoveryCode}
                        onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())}
                        placeholder="BLIT-XXXXX-XXXXX-XXXXX"
                        className="field font-mono tracking-[0.12em] uppercase"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="label-ink" htmlFor="recover-pass">
                          New password
                        </label>
                        <input
                          id="recover-pass"
                          type="password"
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={recoveryPassword}
                          onChange={(e) => setRecoveryPassword(e.target.value)}
                          placeholder="min 8 characters"
                          className="field"
                        />
                      </div>
                      <div>
                        <label className="label-ink" htmlFor="recover-pass-2">
                          Confirm
                        </label>
                        <input
                          id="recover-pass-2"
                          type="password"
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={recoveryConfirm}
                          onChange={(e) => setRecoveryConfirm(e.target.value)}
                          placeholder="repeat it"
                          className="field"
                        />
                      </div>
                    </div>
                    <button type="submit" disabled={busy} className="btn-ink w-full">
                      <KeyRound className="w-4 h-4" />
                      {busy ? 'Checking…' : 'Reset with recovery code'}
                    </button>
                    <p className="text-[10px] text-zinc-500 text-center leading-snug">
                      Lost the code? Sign in from this device — your library is still here and can be
                      restored.
                    </p>
                  </form>
                )}
              </div>
            ) : mode === 'reset' ? (
              <form onSubmit={handleResetPassword} className="space-y-4">
                <div>
                  <label className="label-ink" htmlFor="new-pass">
                    New password (min 8 characters)
                  </label>
                  <input
                    id="new-pass"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="field"
                  />
                </div>
                <div>
                  <label className="label-ink" htmlFor="new-pass-2">
                    Confirm password
                  </label>
                  <input
                    id="new-pass-2"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat it"
                    className="field"
                  />
                </div>
                <button type="submit" disabled={busy || !resetTarget} className="btn-ink w-full">
                  {busy ? 'Saving…' : 'Save password & sign in'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : mode === 'signin' ? (
              <form onSubmit={handleSignIn} className="space-y-4">
                <div>
                  <label className="label-ink" htmlFor="signin-id">
                    Email or @username
                  </label>
                  <input
                    id="signin-id"
                    type="text"
                    required
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="you@example.com"
                    className="field"
                  />
                </div>
                <div>
                  <label className="label-ink" htmlFor="signin-pass">
                    Password
                  </label>
                  <input
                    id="signin-pass"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="field"
                  />
                </div>

                <div className="flex justify-end -mt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setErrorMsg(null);
                      setResetEmail(identifier.includes('@') ? identifier.trim() : '');
                      setCodeEmail(identifier.includes('@') ? identifier.trim() : '');
                    }}
                    className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>

                <button type="submit" disabled={busy} className="btn-ink w-full">
                  {busy ? 'Signing in…' : 'Sign in'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleSignUp} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="label-ink" htmlFor="signup-name">
                      Full name
                    </label>
                    <input
                      id="signup-name"
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Samuel T."
                      className="field"
                    />
                  </div>
                  <div>
                    <label className="label-ink" htmlFor="signup-user">
                      Username
                    </label>
                    <input
                      id="signup-user"
                      type="text"
                      required
                      value={username}
                      onChange={(e) =>
                        setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase())
                      }
                      placeholder="sam_reads"
                      className="field font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="label-ink" htmlFor="signup-email">
                    Email — your account anchor
                  </label>
                  <input
                    id="signup-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="field"
                  />
                  <p className="mt-1 text-[10px] text-zinc-500 leading-snug">
                    Needed for password resets and account recovery. Never shown publicly.
                  </p>
                </div>

                <div>
                  <label className="label-ink" htmlFor="signup-pass">
                    Password (min 8 characters)
                  </label>
                  <input
                    id="signup-pass"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="field"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="label-ink" htmlFor="signup-goal">
                      Goal type
                    </label>
                    <select
                      id="signup-goal"
                      value={goalType}
                      onChange={(e) => {
                        const gt = e.target.value as ReadingGoalType;
                        setGoalType(gt);
                        setGoalTarget(gt === 'books_year' ? 24 : gt === 'pages_day' ? 20 : 30);
                      }}
                      className="field !py-2 text-xs"
                    >
                      <option value="minutes_day">Minutes / day</option>
                      <option value="pages_day">Pages / day</option>
                      <option value="books_year">Books / year</option>
                    </select>
                  </div>
                  <div>
                    <label className="label-ink" htmlFor="signup-target">
                      Target
                    </label>
                    <input
                      id="signup-target"
                      type="number"
                      min={1}
                      max={1000}
                      value={goalTarget}
                      onChange={(e) => setGoalTarget(Number(e.target.value) || 20)}
                      className="field font-mono"
                    />
                  </div>
                </div>

                <div>
                  <span className="label-ink">Favourite genres</span>
                  <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                    {BOOK_GENRES.slice(0, 8).map((g) => {
                      const active = selectedGenres.includes(g);
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => toggleGenre(g)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
                            active
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                          }`}
                        >
                          {GENRE_META[g].label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button type="submit" disabled={busy} className="btn-ink w-full">
                  {busy ? 'Creating your desk…' : 'Create account'}
                  <ArrowRight className="w-4 h-4" />
                </button>

                <p className="text-[10px] text-zinc-500 text-center leading-snug">
                  You will get a one-time recovery code — save it. It resets your password even
                  without email.
                </p>
              </form>
            )}
          </div>
        </section>
      </main>

      <footer className="w-full max-w-6xl mx-auto px-5 py-4 text-[11px] text-zinc-400 flex flex-wrap items-center justify-between gap-2">
        <span>Booklit · a desk for honest readers</span>
        <span className="hand text-sm">read slowly, prove it daily</span>
      </footer>
    </div>
  );
}
