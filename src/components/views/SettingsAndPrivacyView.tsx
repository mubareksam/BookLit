'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CloudUpload,
  Database,
  Download,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useBooklit } from '@/context/BooklitContext';
import { ReadingGoalType } from '@/lib/types';
import { THEME_OPTIONS, applyThemePreference } from '@/lib/theme';
import { InstallAppButton, usePwaInstallState } from '@/components/InstallAppButton';
import { PageHeader } from '@/components/ui/Spread';

export function SettingsAndPrivacyView() {
  const {
    user,
    updateProfile,
    signOutAccount,
    exportUserData,
    deleteAccount,
    setSelectedReaderUsername,
    refreshSocialAndDuels,
    requestPasswordReset,
  } = useBooklit();
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState(user?.display_name ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [profileVisibility, setProfileVisibility] = useState<'public' | 'private'>(
    user?.profile_visibility ?? 'public'
  );
  const [goalType, setGoalType] = useState<ReadingGoalType>(
    user?.reading_goal_type ?? 'minutes_day'
  );
  const [goalTarget, setGoalTarget] = useState<number>(user?.reading_goal_target ?? 30);
  const [savedToast, setSavedToast] = useState(false);
  /** '' → nothing typed, 'armed' → the word is right, 'confirming' → second sheet open. */
  const [deleteStage, setDeleteStage] = useState<'idle' | 'armed' | 'confirming'>('idle');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const installState = usePwaInstallState();
  const [storageHealth, setStorageHealth] = useState<{
    backend?: string;
    layout?: string;
    database?: string | null;
    durable?: boolean;
    dataLossRisk?: boolean;
    writesBlocked?: boolean;
    blockedReason?: string | null;
    hint?: string | null;
    lastDurableWriteAt?: string | null;
    pendingChanges?: number;
    restoredAccounts?: number;
    lastSaveError?: string | null;
    note?: string | null;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.storage) setStorageHealth(data.storage);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const [confirmDeleteText, setConfirmDeleteText] = useState('');

  useEffect(() => {
    if (!user) return;
    setDisplayName(user.display_name);
    setBio(user.bio ?? '');
    setProfileVisibility(user.profile_visibility ?? 'public');
    setGoalType(user.reading_goal_type);
    setGoalTarget(user.reading_goal_target);
  }, [user]);

  if (!user) return null;

  const saveAccountGoals = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateProfile({
      display_name: displayName.trim() || user.display_name,
      bio: bio.trim().slice(0, 120),
      profile_visibility: profileVisibility,
      reading_goal_type: goalType,
      reading_goal_target: Math.max(1, Math.min(2000, goalTarget)),
    });
    await refreshSocialAndDuels();
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2000);
  };

  return (
    <div className="w-full space-y-5 pb-20 min-w-0 overflow-x-hidden">
      <PageHeader
        folio="11"
        kicker="You"
        title="Profile & Settings"
        lede="The account, the look, the verification rules and what leaves this device."
        actions={
          <button
            type="button"
            onClick={() => signOutAccount()}
            className="btn-ghost"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign out
          </button>
        }
      />

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <nav
          aria-label="Settings sections"
          className="lg:col-span-3 lg:sticky lg:top-[86px] -mx-4 px-4 lg:mx-0 lg:px-0 overflow-x-auto no-scrollbar"
        >
          <ul className="flex lg:flex-col gap-1 min-w-max lg:min-w-0 border-b lg:border-b-0 lg:border-l border-[color:var(--rule)] pb-2 lg:pb-0">
            {[
              ['account', 'Account & goal'],
              ['appearance', 'Appearance'],
              ['verification', 'Verification'],
              ['sign-in', 'Sign-in'],
              ['data', 'Data & durability'],
              ['danger', 'Danger zone'],
            ].map(([id, label]) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="block px-3 py-1.5 whitespace-nowrap font-mono text-[9.5px] uppercase tracking-[0.12em] text-[color:var(--ink-mute)] hover:text-[color:var(--ink)] hover:bg-[color:var(--sheet)] lg:border-l-2 lg:border-transparent lg:hover:border-[color:var(--accent)] lg:-ml-px rounded-[3px] lg:rounded-none"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="lg:col-span-9 space-y-5 min-w-0">

      {/* Account & Reading Goal */}
      <form
        id="account"
        onSubmit={saveAccountGoals}
        className="scroll-mt-24 rounded-[6px] card-paper p-4 sm:p-5 space-y-4 min-w-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-[4px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <UserCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{user.display_name}</div>
              <div className="text-xs text-zinc-500 truncate">
                @{user.username} · {user.email}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSelectedReaderUsername(user.username)}
            className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold shrink-0 hover:bg-emerald-500/20 transition"
          >
            View Public Card →
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="sm:col-span-2 min-w-0">
            <label className="label-ink" htmlFor="settings-bio">
              Short bio (optional, max 120 characters)
            </label>
            <input
              id="settings-bio"
              type="text"
              maxLength={120}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="e.g. Sci-fi & history reader · Nightly 30m sprints"
              className="field"
            />
          </div>

          <div className="min-w-0">
            <label className="label-ink" htmlFor="settings-visibility">
              Profile visibility
            </label>
            <select
              id="settings-visibility"
              value={profileVisibility}
              onChange={(e) => setProfileVisibility(e.target.value as 'public' | 'private')}
              className="field"
            >
              <option value="public">Public (@{user.username})</option>
              <option value="private">Tetherers Only</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="min-w-0">
            <label className="label-ink" htmlFor="settings-name">Display name</label>
            <input
              id="settings-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="field font-medium"
            />
          </div>

          <div className="min-w-0">
            <label className="label-ink" htmlFor="settings-goal-type">Goal type</label>
            <select
              id="settings-goal-type"
              value={goalType}
              onChange={(e) => setGoalType(e.target.value as ReadingGoalType)}
              className="field"
            >
              <option value="minutes_day">Minutes / Day</option>
              <option value="pages_day">Pages / Day</option>
              <option value="books_year">Books / Year</option>
            </select>
          </div>

          <div className="min-w-0">
            <label className="label-ink" htmlFor="settings-target">Target</label>
            <input
              id="settings-target"
              type="number"
              min={1}
              max={2000}
              value={goalTarget}
              onChange={(e) => setGoalTarget(Number(e.target.value) || 25)}
              className="field font-mono"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-[color:var(--ink-mute)]">
              Theme
            </span>
            {THEME_OPTIONS.map((option) => {
              const active = (user.settings_json.themePreference ?? 'system') === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    applyThemePreference(option.id);
                    updateProfile({ settingsPatch: { themePreference: option.id } });
                  }}
                  className={`px-2 py-1 text-[10.5px] font-medium border rounded-[3px] transition-colors ${
                    active
                      ? 'border-[color:var(--accent)] text-[color:var(--accent)] bg-[color:var(--accent-soft)]'
                      : 'border-[color:var(--rule)] text-[color:var(--ink-soft)] hover:border-[color:var(--rule-strong)]'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {savedToast && (
              <span className="inline-flex items-center gap-1 text-[11px] text-[color:var(--accent)] font-semibold">
                <Check className="w-3.5 h-3.5" aria-hidden="true" /> Saved
              </span>
            )}
            <button type="submit" className="btn-ink">
              Save changes
            </button>
          </div>
        </div>
      </form>

      {/* App & Appearance */}
      <div id="appearance" className="scroll-mt-24 rounded-[6px] card-paper p-4 sm:p-5 space-y-3 min-w-0">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Smartphone className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>App & Appearance</span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-medium">Install the app</div>
            <p className="text-[11px] text-zinc-500">
              {installState.isInstalled
                ? 'Booklit is installed on this device.'
                : 'Home-screen icon, full-screen reading, offline drafts.'}
            </p>
          </div>
          <InstallAppButton />
        </div>
      </div>

      {/* Verification & Privacy Toggles */}
      <div className="rounded-[6px] card-paper p-4 sm:p-5 space-y-4 min-w-0">
        <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Verification & Privacy</span>
        </div>

        <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {[
            {
              key: 'challengeMode' as const,
              title: 'Always-On Challenge Seal',
              desc: 'Require live camera start/end scans and voice checks on every session.',
              val: user.settings_json.challengeMode,
            },
            {
              key: 'whisperModeDefault' as const,
              title: 'Whisper Mode Default',
              desc: 'Use quiet cadence tolerances for late-night or library voice checks.',
              val: user.settings_json.whisperModeDefault,
            },
            {
              key: 'comprehensionOptIn' as const,
              title: 'Comprehension Checkpoints',
              desc: 'Include a 1-question passage check at the end of verified sessions.',
              val: user.settings_json.comprehensionOptIn,
            },
            {
              key: 'retainAudioForDebug' as const,
              title: 'Keep Voice Clip Metadata',
              desc: 'Off by default—live audio clips are discarded immediately after scoring.',
              val: user.settings_json.retainAudioForDebug,
            },
          ].map((item) => (
            <div
              key={item.key}
              className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-4 min-w-0"
            >
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {item.title}
                </div>
                <p className="text-[11px] text-zinc-500 mt-0.5 leading-snug">{item.desc}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={item.val}
                aria-label={item.title}
                onClick={() => updateProfile({ settingsPatch: { [item.key]: !item.val } })}
                className={`w-11 h-6 rounded-full transition relative shrink-0 border ${
                  item.val
                    ? 'bg-[color:var(--accent)] border-[color:var(--accent-deep)]'
                    : 'bg-[color:var(--sheet-2)] border-[color:var(--rule-strong)]'
                }`}
              >
                <span
                  className={`absolute top-[2px] w-[18px] h-[18px] rounded-full border transition-all ${
                    item.val
                      ? 'left-[22px] bg-[color:var(--on-accent)] border-[color:var(--accent-deep)]'
                      : 'left-[3px] bg-[color:var(--sheet)] border-[color:var(--rule-strong)]'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Sign-in & password */}
      <div id="sign-in" className="scroll-mt-24 rounded-[6px] card-paper p-4 sm:p-5 space-y-2 min-w-0">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <KeyRound className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Sign-in & Password</span>
          <span className="ml-auto text-[10px] font-semibold px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
            {user?.auth_provider === 'google' ? 'Google' : 'Email & password'}
          </span>
        </div>
        <p className="text-[11px] text-zinc-500 leading-relaxed">
          {user?.email} — {user?.auth_provider === 'google'
            ? 'you can keep using Google, or set a password for this email as a backup.'
            : 'your password is stored only as a salted hash on the server.'}
        </p>
        <button
          type="button"
          onClick={async () => {
            if (!user?.email) return;
            setPasswordNotice('Sending…');
            const res = await requestPasswordReset(user.email);
            if (!res.ok) {
              setPasswordNotice(res.error || 'Could not send the reset link.');
              return;
            }
            setPasswordNotice(
              res.delivery === 'email'
                ? `Reset link sent to ${user.email}. Check your inbox (and spam).`
                : res.delivery === 'failed'
                ? 'The server could not deliver the email. Try again shortly.'
                : 'Email delivery is not configured on this server (RESEND_API_KEY).'
            );
          }}
          disabled={!user?.email || passwordNotice === 'Sending…'}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] border border-zinc-200 dark:border-zinc-700 text-[11px] font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800 transition disabled:opacity-50"
        >
          <Mail className="w-3.5 h-3.5" /> Email me a reset link
        </button>
        {passwordNotice && passwordNotice !== 'Sending…' && (
          <p className="text-[10px] text-zinc-500 dark:text-zinc-400 break-words">{passwordNotice}</p>
        )}
      </div>

      {/* Data durability */}
      <span id="data" className="block scroll-mt-24" />
      <div className="rounded-[6px] card-paper p-4 sm:p-5 space-y-2 min-w-0">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Database className="w-4 h-4 text-spruce shrink-0" />
          <span>Account &amp; Data Storage</span>
          {storageHealth?.durable ? (
            <span className="ml-auto inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-spruce-soft text-spruce-deep">
              <CloudUpload className="w-3 h-3" /> On the database
            </span>
          ) : (
            <span className="ml-auto inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-signal-warn/15 text-signal-warn">
              <AlertTriangle className="w-3 h-3" /> Will be lost
            </span>
          )}
        </div>

        <p className="text-[11px] text-ink-mute leading-relaxed">
          {storageHealth?.writesBlocked
            ? 'The database cannot be reached from this server, so new reads are being served from the last copy and nothing is being written over it. Your account is safe; changes will save once the connection returns.'
            : storageHealth?.durable
            ? `Every account is its own row in ${
                storageHealth.layout === 'postgres'
                  ? 'Postgres'
                  : storageHealth.layout === 'supabase-rest'
                  ? 'your Supabase database'
                  : 'a persistent server disk'
              }, and every shelf is its own row too. A sync writes only the rows that changed, so one reader can never overwrite another.`
            : 'This deployment has no database: accounts live in this instance and will be erased when it restarts. Set BOOKLIT_DATABASE_URL (or SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) and accounts stop disappearing.'}
        </p>

        {storageHealth?.lastDurableWriteAt && (
          <p className="text-[10px] text-ink-mute font-mono break-words">
            Last database write: {new Date(storageHealth.lastDurableWriteAt).toLocaleString()}
            {storageHealth.pendingChanges ? ` · ${storageHealth.pendingChanges} row(s) queued` : ''}
          </p>
        )}
        {storageHealth?.restoredAccounts ? (
          <p className="text-[10px] text-spruce-deep break-words">
            {storageHealth.restoredAccounts} account deletion(s) refused by the data guard — that is
            the guard doing its job.
          </p>
        ) : null}
        {storageHealth?.hint && (
          <p className="text-[11px] text-signal-warn leading-relaxed break-words">
            {storageHealth.hint}
          </p>
        )}
        {(storageHealth?.lastSaveError || storageHealth?.blockedReason) && (
          <p className="text-[10px] text-ink-mute font-mono break-words">
            {storageHealth.blockedReason || storageHealth.lastSaveError}
          </p>
        )}
      </div>

      {/* Data Export */}
      <div className="rounded-[6px] card-paper p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Lock className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Export Reading Archive</span>
          </div>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            Download your books, sessions, and TBR history at any time.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportUserData('json')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[4px] bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            JSON
          </button>
          <button
            type="button"
            onClick={() => exportUserData('csv')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[4px] border border-zinc-200 dark:border-zinc-700 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>
      </div>

      {/* Danger Zone */}
      <span id="danger" className="block scroll-mt-24" />
      <div className="rounded-[6px] border border-rose-500/25 bg-rose-500/5 p-4 sm:p-5 space-y-3 min-w-0">
        <div className="text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
          <Trash2 className="w-4 h-4 shrink-0" />
          <span>Delete Account & Data</span>
        </div>
        <p className="text-[11px] text-ink-soft leading-relaxed">
          This erases your account, every verified session, your shelf and notes, tethers,
          sparks, challenges and your Honest Score history. It cannot be undone.
        </p>
        <div className="flex flex-col sm:flex-row gap-2 min-w-0 sm:items-center">
          <input
            type="text"
            value={confirmDeleteText}
            onChange={(e) => {
              const value = e.target.value;
              setConfirmDeleteText(value);
              setDeleteError(null);
              setDeleteStage(value.trim().toUpperCase() === 'DELETE' ? 'armed' : 'idle');
            }}
            placeholder="Type DELETE to unlock"
            aria-label="Type DELETE to unlock account deletion"
            spellCheck={false}
            autoComplete="off"
            className="flex-1 min-w-0 rounded-[4px] border border-signal-danger/40 bg-[color:var(--surface)] px-3 py-2 text-xs font-mono uppercase tracking-[0.18em] placeholder:normal-case placeholder:tracking-normal placeholder:text-ink-mute"
          />
          <button
            type="button"
            disabled={deleteStage === 'idle'}
            onClick={() => setDeleteStage('confirming')}
            aria-live="polite"
            className={
              deleteStage === 'idle'
                ? 'px-4 py-2 rounded-[4px] border border-signal-danger/30 text-signal-danger/60 text-xs font-semibold shrink-0 transition-colors'
                : 'btn-tear shrink-0'
            }
          >
            <Trash2 className="w-3.5 h-3.5" />
            {deleteStage === 'idle' ? 'Locked' : 'Tear out this page'}
          </button>
        </div>
        <p className="text-[10px] text-ink-mute">
          {deleteStage === 'idle'
            ? 'The button unlocks only when the word is typed exactly.'
            : 'Unlocked. You will see one more page before anything is removed.'}
        </p>
        {deleteError && (
          <p className="text-[11px] text-signal-danger leading-relaxed">{deleteError}</p>
        )}
      </div>

      {deleteStage === 'confirming' && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tear-page-title"
        >
          <button
            type="button"
            aria-label="Close"
            onClick={() => setDeleteStage('armed')}
            className="absolute inset-0 bg-[color:var(--ink)]/45 backdrop-blur-[2px]"
          />
          <div className="relative w-full max-w-md card-paper-lift p-5 sm:p-6 space-y-4 anim-rise">
            <div className="space-y-1.5">
              <h2 id="tear-page-title" className="font-display text-xl font-semibold">
                Tear out this page?
              </h2>
              <p className="hand text-base text-signal-danger">
                a torn page does not go back into the book
              </p>
            </div>
            <ul className="space-y-1.5 text-[12px] text-ink-soft">
              {[
                'Your account and its sign-in details',
                'Every verified session, streak and grace day',
                'Your shelf, TBR list and sticky-note board',
                'Tethers, sparks received and given',
                'Honest Score history and journey level',
              ].map((line) => (
                <li key={line} className="flex gap-2">
                  <span aria-hidden className="mt-[0.45em] h-1 w-1 rounded-full bg-signal-danger shrink-0" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-ink-mute leading-relaxed">
              Export first if you want a copy — Settings → Export Reading Archive.
            </p>
            <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
              <button
                type="button"
                onClick={() => setDeleteStage('armed')}
                className="btn-ghost justify-center"
              >
                Keep my account
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  setDeleteError(null);
                  try {
                    await deleteAccount();
                    setConfirmDeleteText('');
                    setDeleteStage('idle');
                  } catch (err) {
                    setDeleteError(
                      err instanceof Error
                        ? `Nothing was deleted: ${err.message}`
                        : 'Nothing was deleted. Try again in a moment.'
                    );
                    setDeleteStage('armed');
                  } finally {
                    setDeleting(false);
                  }
                }}
                className="btn-tear w-full sm:w-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? 'Tearing…' : 'Tear out the page'}
              </button>
            </div>
          </div>
        </div>
      )}
        </div>
      </div>
    </div>
  );
}
